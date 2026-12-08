import type { AppIO, ReviewContent } from '../io/index.ts';
import type { AiFinding, Event, EventReview, EventReviewItem, EventReviewState, EventView } from '../types/event.ts';
import { organizationOf, type User } from '../types/user.ts';
import { hasAtLeastRole } from '../utils/roles.ts';
import { requireAuth, assertCanManageOrg } from './users.ts';
import { logAudit } from './moderation.ts';
import { eventViewFor } from './events.ts';

/**
 * Event Review: every Event's text is read by the AI review (DeepSeek) when it is created or
 * edited, and so is every new banner together with the text. When the AI flags something, or
 * cannot conclude, the Event waits In Review: only its creator and the Organization's
 * moderation see it until a Moderator, Admin or Superadmin approves it. A rejected Event is
 * never shown publicly.
 */

/** What the AI review reads of an Event. */
type ReviewedEvent = Pick<Event, 'title' | 'description' | 'location' | 'tags' | 'links'> & {
  schedule: ReadonlyArray<Pick<Event['schedule'][number], 'date' | 'description'>>;
};

/** The Event's text as the AI review reads it, with Tag and Link Label names resolved. */
export async function contentOf(event: ReviewedEvent, io: AppIO): Promise<ReviewContent> {
  const tags: string[] = [];
  for (const { tagId } of event.tags) {
    const tag = await io.tagRepo.getById(tagId);
    if (tag) tags.push(tag.name);
  }
  const links: ReviewContent['links'] = [];
  for (const { labelId, url } of event.links) {
    const label = await io.linkLabelRepo.getById(labelId);
    links.push({ label: label ? label.name : null, url });
  }
  const days = event.schedule.flatMap(({ date, description }) => description !== undefined ? [{ date, description }] : []);
  return { title: event.title, description: event.description, location: event.location, days, tags, links };
}

/**
 * Asks the AI review about the Event's text (and `banner`, when given). A failure becomes a
 * finding marked as not screened, which sends the Event to a person: an Event is never
 * published unreviewed.
 */
export async function checkContent(
  event: ReviewedEvent,
  banner: Uint8Array<ArrayBuffer> | undefined,
  io: AppIO
): Promise<AiFinding> {
  const checkedAt = new Date().toISOString();
  const result = await io.contentReviewer.review(await contentOf(event, io), banner);
  if (!result.ok) return { flagged: true, notScreened: true, reason: result.error, categories: [], checkedAt };
  return {
    flagged: result.value.flagged,
    notScreened: false,
    categories: result.value.categories,
    ...(result.value.reason !== undefined ? { reason: result.value.reason } : {}),
    checkedAt
  };
}

/** Whether a finding asks for a person: flagged, or not screened. */
function needsPerson(finding: AiFinding | null): boolean {
  return finding !== null && (finding.flagged || finding.notScreened);
}

/**
 * The review after the creator changed the Event. An Event a person rejected goes back to
 * In Review (a person must look again); otherwise the AI's findings decide: any finding that
 * asks for a person keeps it In Review, none makes it Approved. A previous human decision
 * no longer applies to the changed content.
 */
export function reviewAfterChange(previous: EventReview | null, text: AiFinding | null, banner: AiFinding | null): EventReview {
  const state: EventReviewState = previous?.state === 'rejected' || needsPerson(text) || needsPerson(banner)
    ? 'in_review'
    : 'approved';
  return { state, text, banner };
}

/**
 * Records a new banner finding (or `null` when the banner was removed) and recomputes the
 * Event's review state.
 */
export async function recordBannerFinding(eventId: string, banner: AiFinding | null, io: AppIO): Promise<void> {
  const previous = await io.eventRepo.getReview(eventId);
  await io.eventRepo.setReview(eventId, reviewAfterChange(previous, previous?.text ?? null, banner));
}

/**
 * Whether `actor` may decide `event` in Event Review: never its own creator; a Superadmin,
 * or a Moderator+ of the Event's Organization.
 */
function mayReview(actor: User, event: Event): boolean {
  if (actor.id === event.creatorId) return false;
  if (actor.role === 'Superadmin') return true;
  return organizationOf(actor) === event.organizationId && hasAtLeastRole(actor.role, 'Moderator');
}

/**
 * The Organization's Events waiting in Event Review that the actor may decide, oldest first.
 * Moderators and Admins of the Organization, or Superadmins; the actor's own Events are left out.
 * @throws FORBIDDEN when the actor may not moderate the Organization.
 */
export async function listEventReviewsHandler(request: Request, orgId: string, io: AppIO): Promise<EventReviewItem[]> {
  const actor = await requireAuth(request, io);
  assertCanManageOrg(actor, orgId, 'Moderator');

  const items: EventReviewItem[] = [];
  for (const { event, review } of await io.eventRepo.listInReview(orgId)) {
    if (!mayReview(actor, event)) continue;
    const view: EventView = await eventViewFor(event, actor.id, io);
    const { latest } = await io.imageRepo.currentFor('event_banner', event.id);
    items.push({
      event: view,
      ...(review.text !== null ? { text: review.text } : {}),
      ...(review.banner !== null ? { banner: review.banner } : {}),
      ...(latest ? { bannerPreviewUrl: io.imageStore.signedUrl(latest.id), bannerImageState: latest.state } : {})
    });
  }
  return items;
}

/** The Event the actor wants to decide, after checking they may and that it is still In Review. */
async function reviewableEvent(request: Request, orgId: string, eventId: string, io: AppIO) {
  const actor = await requireAuth(request, io);
  assertCanManageOrg(actor, orgId, 'Moderator');
  const event = await io.eventRepo.getById(eventId);
  if (!event || event.organizationId !== orgId || event.isDeleted) throw new Error('NOT_FOUND');
  if (!mayReview(actor, event)) throw new Error('FORBIDDEN');
  const review = await io.eventRepo.getReview(eventId);
  if (!review) throw new Error('NOT_FOUND');
  if (review.state !== 'in_review') throw new Error('EVENT_ALREADY_DECIDED');
  return { actor, event, review };
}

/**
 * Approves an Event in Event Review: it becomes public (until its creator changes it again).
 * Recorded in the Audit Trail.
 * @throws NOT_FOUND for an unknown, deleted or other Organization's Event.
 * @throws FORBIDDEN for its creator, or a caller who may not moderate the Organization.
 * @throws EVENT_ALREADY_DECIDED when it is not In Review (any more).
 */
export async function approveEventHandler(request: Request, orgId: string, eventId: string, io: AppIO): Promise<Event> {
  const { actor, review } = await reviewableEvent(request, orgId, eventId, io);
  const updated = await io.eventRepo.setReview(eventId, { ...review, state: 'approved', decidedBy: actor.id, decidedAt: new Date().toISOString() });
  if (!updated) throw new Error('NOT_FOUND');
  await logAudit(io, actor.id, orgId, 'approve_event', 'event', eventId);
  return updated;
}

/**
 * Rejects an Event in Event Review: it is never shown publicly; its creator and the
 * moderation still see it. Recorded in the Audit Trail.
 * @throws NOT_FOUND for an unknown, deleted or other Organization's Event.
 * @throws FORBIDDEN for its creator, or a caller who may not moderate the Organization.
 * @throws EVENT_ALREADY_DECIDED when it is not In Review (any more).
 */
export async function rejectEventHandler(request: Request, orgId: string, eventId: string, io: AppIO): Promise<Event> {
  const { actor, review } = await reviewableEvent(request, orgId, eventId, io);
  const updated = await io.eventRepo.setReview(eventId, { ...review, state: 'rejected', decidedBy: actor.id, decidedAt: new Date().toISOString() });
  if (!updated) throw new Error('NOT_FOUND');
  await logAudit(io, actor.id, orgId, 'reject_event', 'event', eventId);
  return updated;
}
