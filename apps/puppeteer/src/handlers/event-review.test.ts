import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventHandler, updateEventHandler, listEventsHandler, listMyEventsHandler, getEventHandler } from './events.ts';
import { eventFeedHandler } from './feed.ts';
import { listEventReviewsHandler, approveEventHandler, rejectEventHandler } from './event-review.ts';
import { uploadEventBannerHandler, removeEventBannerHandler } from './images.ts';
import { listAuditTrailHandler } from './moderation.ts';
import { listAllUsersHandler, removeUserHandler } from './users.ts';
import { seedSuperadminHandler } from './seed.ts';
import { loginHandler } from './auth.ts';
import { registerVerified, pictureFile } from '../test-support.ts';
import { createInMemoryIO } from '../io/in-memory.ts';
import type { CreateEventInput } from '../types/event.ts';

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

test('Editing an Event', async (t) => {
  await t.test('the creator replaces the content; the moderation hide is kept; coordinates can be cleared', async () => {
    const { io, org, creator } = await setup();
    const event = await createEventHandler(as(creator.token), org.id, { ...BODY, latitude: 1, longitude: 2 }, io);
    await io.eventRepo.update(event.id, { isHidden: true });

    const edited = await updateEventHandler(as(creator.token), org.id, event.id, {
      ...BODY,
      title: 'Feira de Ciências 2100',
      isHidden: false,
      schedule: [{ date: '2100-10-02', startTime: '09:00' }],
      links: []
    }, io);

    assert.equal(edited.title, 'Feira de Ciências 2100');
    assert.equal(edited.isHidden, true);
    assert.equal(edited.latitude, undefined);
    assert.equal(edited.schedule[0]?.eventId, event.id);
    assert.equal(edited.schedule[0]?.date, '2100-10-02');
    assert.deepEqual(edited.links, []);
    assert.ok(edited.updatedAt);
    assert.equal(edited.createdAt, event.createdAt);
  });

  await t.test('only the creator or a Superadmin may edit, and a bad schedule is refused', async () => {
    const { io, org, creator, mod } = await setup();
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);
    await assert.rejects(updateEventHandler(as(mod.token), org.id, event.id, BODY, io), /FORBIDDEN/);
    await assert.rejects(updateEventHandler(as(creator.token), org.id, 'nope', BODY, io), /NOT_FOUND/);
    await assert.rejects(updateEventHandler(as(creator.token), org.id, event.id, { ...BODY, schedule: [{ date: '2100-10-01', endTime: '10:00' }] }, io), /BAD_REQUEST/);

    await seedSuperadminHandler({ email: 'root@a.com', password: 'secret-123', firstName: 'R', lastName: 'A' }, io);
    const root = (await loginHandler({ email: 'root@a.com', password: 'secret-123' }, io)).token;
    assert.equal((await updateEventHandler(as(root), org.id, event.id, { ...BODY, title: 'Pelo Superadmin' }, io)).title, 'Pelo Superadmin');
  });

  await t.test('an edit goes through the AI review again; a rejected Event goes back to a person', async () => {
    const { io, org, creator, mod } = await setup();
    const event = await createEventHandler(as(creator.token), org.id, BODY, io);

    io.contentReviewer.finding = { flagged: true, categories: ['ofensa'] };
    assert.equal((await updateEventHandler(as(creator.token), org.id, event.id, BODY, io)).reviewState, 'in_review');
    await rejectEventHandler(as(mod.token), org.id, event.id, io);

    io.contentReviewer.finding = { flagged: false, categories: [] };
    assert.equal((await updateEventHandler(as(creator.token), org.id, event.id, BODY, io)).reviewState, 'in_review');
  });
});

test('Global user list', async (t) => {
  await t.test('Superadmin only; lists every account with its Organization, and filters those outside any', async () => {
    const { io, org, creator, mod } = await setup();
    await assert.rejects(listAllUsersHandler(as(creator.token), 'all', io), /FORBIDDEN/);

    await seedSuperadminHandler({ email: 'root@a.com', password: 'secret-123', firstName: 'R', lastName: 'A' }, io);
    const root = (await loginHandler({ email: 'root@a.com', password: 'secret-123' }, io)).token;
    await io.userRepo.update(mod.user.id, { role: 'Admin' });
    await removeUserHandler(as(mod.token), org.id, creator.user.id, io);

    const all = await listAllUsersHandler(as(root), 'all', io);
    assert.deepEqual(all.map(u => u.email).sort(), ['ana@a.com', 'mod@a.com', 'root@a.com']);
    const admin = all.find(u => u.email === 'mod@a.com');
    assert.equal(admin?.organizationName, 'Org');
    assert.equal(admin?.inOrganization, true);

    const outside = await listAllUsersHandler(as(root), 'without_organization', io);
    assert.deepEqual(outside.map(u => u.email).sort(), ['ana@a.com', 'root@a.com']);
    assert.ok(outside.find(u => u.email === 'ana@a.com')?.removedAt);
    assert.equal(outside.find(u => u.email === 'ana@a.com')?.organizationName, 'Org');
  });
});
