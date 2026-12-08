import { randomUUID } from 'node:crypto';
import type { AppIO } from '../io/index.ts';
import type { CreateEventInput, Event, EventAuthor, EventView, EditEventInput, EventContent, UpdateEventInput } from '../types/event.ts';
import { requireAuth } from './users.ts';
import { organizationOf, type User } from '../types/user.ts';
import { hasAtLeastRole } from '../utils/roles.ts';
import { isEventOver } from '../utils/schedule.ts';
import { imageViewFor } from './images.ts';
import { checkContent, reviewAfterChange } from './event-review.ts';

/** @throws BAD_REQUEST when a day has an end time without a start time, or only one coordinate is given. */
function assertValidContent(body: UpdateEventInput): void {
  if (body.schedule.some(entry => entry.endTime && !entry.startTime)) throw new Error('BAD_REQUEST');
  if ((body.latitude === undefined) !== (body.longitude === undefined)) throw new Error('BAD_REQUEST');
}

/** `body` as the stored content of Event `eventId`. */
function contentFor(eventId: string, body: UpdateEventInput): EventContent {
  return {
    title: body.title,
    description: body.description,
    location: body.location,
    coordinates: body.latitude !== undefined && body.longitude !== undefined ? { latitude: body.latitude, longitude: body.longitude } : null,
    schedule: body.schedule.map(entry => ({ eventId, ...entry })),
    tags: body.tags.map(tag => ({ eventId, ...tag })),
    links: body.links.map(link => ({ eventId, ...link }))
  };
}

/**
 * Creates an Event. Its text is read by the AI review before it is stored, so a flagged Event
 * is never public, not even for a moment: it waits In Review for the moderation.
 * @throws FORBIDDEN when the actor belongs to another Organization and is not a Superadmin.
 * @throws BAD_REQUEST when a day has an end time without a start time, or only one coordinate is given.
 */
export async function createEventHandler(request: Request, orgId: string, body: CreateEventInput, io: AppIO) {
  const actor = await requireAuth(request, io);
  if (organizationOf(actor) !== orgId && actor.role !== 'Superadmin') {
    throw new Error('FORBIDDEN');
  }

  assertValidContent(body);

  const id = randomUUID();
  const draft: Event = {
    id,
    title: body.title,
    description: body.description,
    location: body.location,
    creatorId: actor.id,
    organizationId: orgId,
    isHidden: body.isHidden,
    isDeleted: false,
    createdAt: new Date().toISOString(),
    reviewState: 'in_review',
    schedule: body.schedule.map(s => ({ eventId: id, ...s })),
    tags: body.tags.map(t => ({ eventId: id, ...t })),
    links: body.links.map(l => ({ eventId: id, ...l }))
  };

  if (body.latitude !== undefined) draft.latitude = body.latitude;
  if (body.longitude !== undefined) draft.longitude = body.longitude;

  const text = await checkContent(draft, undefined, io);
  const review = reviewAfterChange(null, text, null);
  const created = await io.eventRepo.create({ ...draft, reviewState: review.state });
  await io.eventRepo.setReview(created.id, review);
  return created;
}

/** The Event's author as everyone sees it, or undefined when the account no longer exists. */
function authorOf(creator: User | null): EventAuthor | undefined {
  if (!creator) return undefined;
  return { firstName: creator.firstName, lastName: creator.lastName, email: creator.email };
}

/**
 * The Event as `viewerId` sees it: its banner resolved for that viewer and its author.
 * `creator` saves a lookup when the caller already has it.
 */
export async function eventViewFor(event: Event, viewerId: string | null, io: AppIO, creator?: User | null): Promise<EventView> {
  const banner = await imageViewFor('event_banner', event.id, viewerId, io);
  const author = authorOf(creator === undefined ? await io.userRepo.getById(event.creatorId) : creator);
  return { ...event, ...(banner ? { banner } : {}), ...(author ? { author } : {}) };
}

/**
 * The public listing: Events that are neither deleted, hidden nor over (past their end time,
 * not only past their day), approved in Event Review, and not by a shadow-banned author. The
 * creator still sees their own shadow-banned or not yet approved Events. Free-form Tags are
 * left out.
 */
export async function listEventsHandler(request: Request, orgId: string, io: AppIO) {
  const allEvents = await io.eventRepo.listByOrganization(orgId);
  const viewerId = await io.auth.getSessionUserId(request);
  const now = Date.now();

  const views: EventView[] = [];
  for (const e of allEvents) {
    if (e.isDeleted || e.isHidden || isEventOver(e.schedule, now)) continue;

    const own = e.creatorId === viewerId;
    if (e.reviewState !== 'approved' && !own) continue;

    const creator = await io.userRepo.getById(e.creatorId);
    if (creator?.isShadowBanned && !own) continue;

    views.push(await eventViewFor({ ...e, tags: e.tags.filter(t => !t.isFreeForm) }, viewerId, io, creator));
  }
  return views;
}

/**
 * Lists the logged-in User's own Events in an Organization, for their dashboard.
 * Unlike the public listing it includes hidden, expired, in review and rejected Events and
 * keeps free-form Tags (they belong to the creator); deleted Events are left out.
 * Newest first.
 * @throws UNAUTHORIZED without a valid session.
 * @throws FORBIDDEN when the actor belongs to another Organization and is not a Superadmin.
 */
export async function listMyEventsHandler(request: Request, orgId: string, io: AppIO): Promise<EventView[]> {
  const actor = await requireAuth(request, io);
  if (actor.role !== 'Superadmin' && organizationOf(actor) !== orgId) throw new Error('FORBIDDEN');

  const events = await io.eventRepo.listByCreator(orgId, actor.id);
  return await Promise.all(events.filter(e => !e.isDeleted).map(e => eventViewFor(e, actor.id, io, actor)));
}

/**
 * Gets one Event of an Organization, with its Vote count.
 *
 * Everyone sees an Event that is approved in Event Review, not hidden and not authored by a
 * shadow-banned User. Its creator always sees it (a shadow-banned author must not notice the
 * ban), and so do Moderators+ of the Organization and Superadmins, who moderate hidden and
 * in review Events and shadow-banned authors.
 * @throws NOT_FOUND when the Event doesn't exist, belongs to another Organization, is
 * deleted, or is not visible to the viewer.
 */
export async function getEventHandler(request: Request, orgId: string, eventId: string, io: AppIO) {
  const event = await io.eventRepo.getById(eventId);
  if (!event || event.organizationId !== orgId || event.isDeleted) {
    throw new Error('NOT_FOUND');
  }

  const viewerId = await io.auth.getSessionUserId(request);
  const viewer = viewerId ? await io.userRepo.getById(viewerId) : null;
  const privileged = viewer !== null && (viewer.id === event.creatorId || canModerate(viewer, orgId));

  const creator = await io.userRepo.getById(event.creatorId);
  if (!privileged) {
    if (event.isHidden || event.reviewState !== 'approved' || !creator || creator.isShadowBanned) {
      throw new Error('NOT_FOUND');
    }
  }

  return { ...await eventViewFor(event, viewerId, io, creator), voteCount: await io.voteRepo.countByEvent(event.id) };
}

/** Whether `user` moderates `orgId`: a Moderator+ of it, or a Superadmin. */
function canModerate(user: User, orgId: string): boolean {
  return user.role === 'Superadmin' || (organizationOf(user) === orgId && hasAtLeastRole(user.role, 'Moderator'));
}

export async function deleteEventHandler(request: Request, orgId: string, eventId: string, io: AppIO) {
  const actor = await requireAuth(request, io);
  const event = await io.eventRepo.getById(eventId);
  
  if (!event || event.organizationId !== orgId) {
    throw new Error('NOT_FOUND');
  }

  // only creator or Superadmin can soft-delete
  if (event.creatorId !== actor.id && actor.role !== 'Superadmin') {
    throw new Error('FORBIDDEN');
  }

  const deletedEvent = await io.eventRepo.softDelete(eventId);
  if (!deletedEvent) throw new Error('NOT_FOUND');
  return deletedEvent;
}

/**
 * Replaces what an Event says (title, description, place, coordinates, schedule,
 * Tags and links) with `body`. Its creator and Superadmins may edit it; whether
 * it is hidden, its banner, Votes and Reports are kept. The new text goes through the AI
 * review again, so an edit can send the Event back to Event Review (a rejected Event always
 * goes back to it); the review is stored together with the new content.
 * @throws UNAUTHORIZED without a valid session.
 * @throws NOT_FOUND when the Event doesn't exist, belongs to another Organization or is deleted.
 * @throws FORBIDDEN when the actor is neither its creator nor a Superadmin.
 * @throws EVENT_CHANGED when the Event no longer says `body.expected` (someone edited it meanwhile).
 * @throws BAD_REQUEST when a day has an end time without a start time, or only one coordinate is given.
 */
export async function updateEventHandler(request: Request, orgId: string, eventId: string, body: EditEventInput, io: AppIO): Promise<Event> {
  const actor = await requireAuth(request, io);
  const current = await io.eventRepo.getById(eventId);
  if (!current || current.organizationId !== orgId || current.isDeleted) throw new Error('NOT_FOUND');
  if (current.creatorId !== actor.id && actor.role !== 'Superadmin') throw new Error('FORBIDDEN');

  assertValidContent(body);

  const content = contentFor(eventId, body);
  const text = await checkContent(content, undefined, io);
  const previous = await io.eventRepo.getReview(eventId);
  const review = reviewAfterChange(previous, text, previous?.banner ?? null);
  const edited = await io.eventRepo.replaceContent(eventId, contentFor(eventId, body.expected), content, { updatedAt: new Date().toISOString(), review });
  if (!edited.ok) throw new Error(edited.error === 'changed' ? 'EVENT_CHANGED' : 'NOT_FOUND');
  return edited.value;
}
