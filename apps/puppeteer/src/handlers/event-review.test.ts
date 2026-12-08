import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventHandler, updateEventHandler, listEventsHandler, listMyEventsHandler, getEventHandler } from './events.ts';
import { eventFeedHandler } from './feed.ts';
import { listEventReviewsHandler, approveEventHandler, rejectEventHandler } from './event-review.ts';
import { uploadEventBannerHandler, removeEventBannerHandler } from './images.ts';
import { listAuditTrailHandler } from './moderation.ts';
import { registerVerified, pictureFile } from '../test-support.ts';
import { createInMemoryIO } from '../io/in-memory.ts';
import type { CreateEventInput, EditEventInput, Event } from '../types/event.ts';

const anonymous = new Request('http://localhost/');
const as = (token: string) => new Request('http://localhost/', { headers: { authorization: `Bearer ${token}` } });

const BODY: CreateEventInput = {
  title: 'Feira de Ciências',
  description: 'Projetos dos alunos',
  location: 'Auditório',
  isHidden: false,
  schedule: [{ date: '2100-10-01', startTime: '14:00', endTime: '16:00' }],
  tags: [],
  links: [{ labelId: 'l1', url: 'https://example.com' }]
};

/** An edit of `event` that changes nothing but what `changes` says, opened from what it says now. */
function editOf(event: Event, changes: Partial<EditEventInput> = {}): EditEventInput {
  const expected = {
    title: event.title,
    description: event.description,
    location: event.location,
    ...(event.latitude !== undefined ? { latitude: event.latitude } : {}),
    ...(event.longitude !== undefined ? { longitude: event.longitude } : {}),
    schedule: event.schedule.map(({ eventId: _, ...entry }) => entry),
    tags: event.tags.map(({ eventId: _, ...tag }) => tag),
    links: event.links.map(({ eventId: _, ...link }) => link)
  };
  return { ...expected, ...changes, expected };
}

async function setup() {
  const io = await createInMemoryIO();
  const now = new Date().toISOString();
  const org = await io.orgRepo.create({ name: 'Org', slug: 'org-1', shadowBanThreshold: 5, createdAt: now, updatedAt: now });
  const creator = await registerVerified({ firstName: 'Ana', lastName: 'Lima', email: 'ana@a.com', password: 'password123' }, org.id, io);
  const mod = await registerVerified({ firstName: 'Mod', lastName: 'X', email: 'mod@a.com', password: 'password123' }, org.id, io);
  await io.userRepo.update(mod.user.id, { role: 'Moderator' });
  return { io, org, creator, mod };
}

test('Event Review (AI review through the ContentReviewer)', async (t) => {
  await t.test('a clean Event is public at once, with its author and publication date', async () => {
    const { io, org, creator } = await setup();
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);
    assert.equal(event.reviewState, 'approved');
    assert.equal(io.contentReviewer.reviewed.length, 1);
    assert.equal(io.contentReviewer.reviewed[0]?.content.title, 'Feira de Ciências');

    const [listed] = await listEventsHandler(anonymous, org.id, io);
    assert.equal(listed?.id, event.id);
    assert.deepEqual(listed?.author, { firstName: 'Ana', lastName: 'Lima', email: 'ana@a.com' });
    assert.equal(listed?.createdAt, event.createdAt);
    assert.equal((await eventFeedHandler(org.id, io))[0]?.author?.email, 'ana@a.com');
  });

  await t.test('a flagged Event waits In Review: hidden from the public, visible to its creator and moderation', async () => {
    const { io, org, creator, mod } = await setup();
    io.contentReviewer.finding = { flagged: true, categories: ['golpe'], reason: 'Pede PIX antecipado' };
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);
    assert.equal(event.reviewState, 'in_review');

    assert.deepEqual(await listEventsHandler(anonymous, org.id, io), []);
    assert.deepEqual(await eventFeedHandler(org.id, io), []);
    await assert.rejects(getEventHandler(anonymous, org.id, event.id, io), /NOT_FOUND/);
    assert.equal((await listEventsHandler(as(creator.token), org.id, io)).length, 1);
    assert.equal((await listMyEventsHandler(as(creator.token), org.id, io))[0]?.reviewState, 'in_review');
    assert.equal((await getEventHandler(as(mod.token), org.id, event.id, io)).id, event.id);

    const [item] = await listEventReviewsHandler(as(mod.token), org.id, io);
    assert.equal(item?.event.id, event.id);
    assert.deepEqual(item?.text?.categories, ['golpe']);
    assert.equal(item?.text?.reason, 'Pede PIX antecipado');
    // The creator never reviews their own Event
    await assert.rejects(listEventReviewsHandler(as(creator.token), org.id, io), /FORBIDDEN/);
  });

  await t.test('when the AI cannot conclude, the Event goes to a person marked as not screened', async () => {
    const { io, org, creator, mod } = await setup();
    io.contentReviewer.failure = 'A IA (DeepSeek) respondeu com erro 402: Insufficient Balance';
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);
    assert.equal(event.reviewState, 'in_review');
    const [item] = await listEventReviewsHandler(as(mod.token), org.id, io);
    assert.equal(item?.text?.notScreened, true);
    assert.match(item?.text?.reason ?? '', /402/);
  });

  await t.test('approving publishes the Event; rejecting keeps it off the public pages; both are audited', async () => {
    const { io, org, creator, mod } = await setup();
    io.contentReviewer.finding = { flagged: true, categories: ['spam'] };
    const a = await createEventHandler(as(creator.token), org.id, { ...BODY, title: 'A' }, io);
    const b = await createEventHandler(as(creator.token), org.id, { ...BODY, title: 'B' }, io);

    await assert.rejects(approveEventHandler(as(creator.token), org.id, a.id, io), /FORBIDDEN/);
    assert.equal((await approveEventHandler(as(mod.token), org.id, a.id, io)).reviewState, 'approved');
    assert.equal((await rejectEventHandler(as(mod.token), org.id, b.id, io)).reviewState, 'rejected');
    await assert.rejects(approveEventHandler(as(mod.token), org.id, b.id, io), /EVENT_ALREADY_DECIDED/);

    assert.deepEqual((await listEventsHandler(anonymous, org.id, io)).map(e => e.title), ['A']);
    assert.deepEqual(await listEventReviewsHandler(as(mod.token), org.id, io), []);

    await io.userRepo.update(mod.user.id, { role: 'Admin' });
    const actions = (await listAuditTrailHandler(as(mod.token), org.id, io)).map(e => e.action).sort();
    assert.deepEqual(actions, ['approve_event', 'reject_event']);
  });

  await t.test('a new banner is read by the AI together with the text; removing it re-checks the state', async () => {
    const { io, org, creator } = await setup();
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);

    io.contentReviewer.finding = { flagged: true, categories: ['nudez'] };
    await uploadEventBannerHandler(as(creator.token), org.id, event.id, await pictureFile(960, 540), io);
    assert.ok(io.contentReviewer.reviewed.at(-1)?.banner instanceof Uint8Array);
    assert.equal((await io.eventRepo.getById(event.id))?.reviewState, 'in_review');

    await removeEventBannerHandler(as(creator.token), org.id, event.id, io);
    assert.equal((await io.eventRepo.getById(event.id))?.reviewState, 'approved');
  });
});

test('Editing an Event (AI review)', async (t) => {
  await t.test('the edit is stamped and its new text, day descriptions included, is read by the AI', async () => {
    const { io, org, creator } = await setup();
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);

    const edited = await updateEventHandler(as(creator.token), org.id, event.id, editOf(event, {
      title: 'Feira de Ciências 2100',
      schedule: [{ date: '2100-10-02', startTime: '09:00', description: 'Abertura com os alunos' }]
    }), io);

    assert.equal(edited.title, 'Feira de Ciências 2100');
    assert.equal(edited.reviewState, 'approved');
    assert.ok(edited.updatedAt);
    assert.equal(edited.createdAt, event.createdAt);
    const asked = io.contentReviewer.reviewed.at(-1)?.content;
    assert.equal(asked?.title, 'Feira de Ciências 2100');
    assert.deepEqual(asked?.days, [{ date: '2100-10-02', description: 'Abertura com os alunos' }]);
  });

  await t.test('an edit goes through the AI review again; a rejected Event goes back to a person', async () => {
    const { io, org, creator, mod } = await setup();
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);

    io.contentReviewer.finding = { flagged: true, categories: ['ofensa'] };
    const flagged = await updateEventHandler(as(creator.token), org.id, event.id, editOf(event), io);
    assert.equal(flagged.reviewState, 'in_review');
    await rejectEventHandler(as(mod.token), org.id, event.id, io);

    io.contentReviewer.finding = { flagged: false, categories: [] };
    assert.equal((await updateEventHandler(as(creator.token), org.id, event.id, editOf(flagged), io)).reviewState, 'in_review');
  });

  await t.test('an edit refused because the Event changed meanwhile keeps its review untouched', async () => {
    const { io, org, creator } = await setup();
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);
    await updateEventHandler(as(creator.token), org.id, event.id, editOf(event, { title: 'Primeira edição' }), io);

    io.contentReviewer.finding = { flagged: true, categories: ['ofensa'] };
    await assert.rejects(updateEventHandler(as(creator.token), org.id, event.id, editOf(event, { title: 'Segunda' }), io), /EVENT_CHANGED/);
    assert.equal((await io.eventRepo.getById(event.id))?.reviewState, 'approved');
  });
});
