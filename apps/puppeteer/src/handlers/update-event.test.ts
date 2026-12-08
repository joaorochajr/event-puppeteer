import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventHandler, deleteEventHandler, getEventHandler, updateEventHandler } from './events.ts';
import { registerVerified } from '../test-support.ts';
import { createInMemoryIO } from '../io/in-memory.ts';
import type { EditEventInput } from '../types/event.ts';

/** An Organization with the creator of one Event (with coordinates), a colleague and a Superadmin. */
async function Setup() {
  const io = await createInMemoryIO();
  const now = new Date().toISOString();
  const org = await io.orgRepo.create({ name: 'Org', slug: 'org-1', shadowBanThreshold: 5, createdAt: now, updatedAt: now });
  const other = await io.orgRepo.create({ name: 'Outra', slug: 'org-2', shadowBanThreshold: 5, createdAt: now, updatedAt: now });
  const as = (token: string) => new Request('http://localhost/', { headers: { authorization: `Bearer ${token}` } });

  const creator = await registerVerified({ firstName: 'Ana', lastName: 'X', email: 'ana@a.com', password: 'password123' }, org.id, io);
  const colleague = await registerVerified({ firstName: 'Bia', lastName: 'X', email: 'bia@a.com', password: 'password123' }, org.id, io);
  const admin = await registerVerified({ firstName: 'Caio', lastName: 'X', email: 'caio@a.com', password: 'password123' }, org.id, io);
  await io.userRepo.update(admin.user.id, { role: 'Admin' });
  const superadmin = await registerVerified({ firstName: 'Super', lastName: 'X', email: 'super@a.com', password: 'password123' }, org.id, io);
  await io.userRepo.update(superadmin.user.id, { role: 'Superadmin' });

  const event = await createEventHandler(as(creator.token), org.id, {
    title: 'Feira', description: 'Original', location: 'Pavilhão', latitude: -12.2, longitude: -38.9, isHidden: false,
    schedule: [{ date: '2100-10-01', startTime: '09:00' }],
    tags: [{ tagId: 't1', isFreeForm: false }],
    links: [{ labelId: 'l1', url: 'https://example.org/a' }]
  }, io);

  return { io, org, other, event, as, creator, colleague, admin, superadmin };
}

/** A full edit without coordinates. */
const EDIT: EditEventInput = {
  title: 'Feira de Robótica',
  description: 'Nova descrição',
  location: 'Auditório',
  schedule: [{ date: '2100-10-02', startTime: '10:00', endTime: '12:00', description: 'Abertura' }, { date: '2100-10-03' }],
  tags: [{ tagId: 't2', isFreeForm: true }],
  links: [],
  expected: {
    title: 'Feira', description: 'Original', location: 'Pavilhão', latitude: -12.2, longitude: -38.9,
    schedule: [{ date: '2100-10-01', startTime: '09:00' }],
    tags: [{ tagId: 't1', isFreeForm: false }],
    links: [{ labelId: 'l1', url: 'https://example.org/a' }]
  }
};

test('Editing an Event', async (t) => {
  await t.test('its creator replaces everything they wrote; coordinates left out are removed', async () => {
    const { io, org, event, as, creator } = await Setup();
    const edited = await updateEventHandler(as(creator.token), org.id, event.id, EDIT, io);

    assert.equal(edited.id, event.id);
    assert.equal(edited.title, 'Feira de Robótica');
    assert.equal(edited.description, 'Nova descrição');
    assert.equal(edited.location, 'Auditório');
    assert.equal(edited.latitude, undefined);
    assert.equal(edited.longitude, undefined);
    assert.deepEqual(edited.schedule, [
      { eventId: event.id, date: '2100-10-02', startTime: '10:00', endTime: '12:00', description: 'Abertura' },
      { eventId: event.id, date: '2100-10-03' }
    ]);
    assert.deepEqual(edited.tags, [{ eventId: event.id, tagId: 't2', isFreeForm: true }]);
    assert.deepEqual(edited.links, []);
    assert.equal(edited.creatorId, event.creatorId);
    assert.equal(edited.createdAt, event.createdAt);
    assert.ok(edited.updatedAt);

    const read = await getEventHandler(as(creator.token), org.id, event.id, io);
    assert.equal(read.title, 'Feira de Robótica');
    assert.equal(read.latitude, undefined);
  });

  await t.test('new coordinates replace the old ones', async () => {
    const { io, org, event, as, creator } = await Setup();
    const edited = await updateEventHandler(as(creator.token), org.id, event.id, { ...EDIT, latitude: 1.5, longitude: 2.5 }, io);
    assert.equal(edited.latitude, 1.5);
    assert.equal(edited.longitude, 2.5);
  });

  await t.test('a Superadmin edits an Event they did not create', async () => {
    const { io, org, event, as, superadmin } = await Setup();
    const edited = await updateEventHandler(as(superadmin.token), org.id, event.id, EDIT, io);
    assert.equal(edited.title, 'Feira de Robótica');
    assert.equal(edited.creatorId, event.creatorId);
  });

  await t.test('another member and an Admin of the Organization may not edit it', async () => {
    const { io, org, event, as, colleague, admin } = await Setup();
    await assert.rejects(updateEventHandler(as(colleague.token), org.id, event.id, EDIT, io), /FORBIDDEN/);
    await assert.rejects(updateEventHandler(as(admin.token), org.id, event.id, EDIT, io), /FORBIDDEN/);
    assert.equal((await io.eventRepo.getById(event.id))?.title, 'Feira');
  });

  await t.test('without a session it is refused', async () => {
    const { io, org, event } = await Setup();
    await assert.rejects(updateEventHandler(new Request('http://localhost/'), org.id, event.id, EDIT, io), /UNAUTHORIZED/);
  });

  await t.test('a deleted Event, one of another Organization or an unknown id answer NOT_FOUND', async () => {
    const { io, org, other, event, as, creator } = await Setup();
    await assert.rejects(updateEventHandler(as(creator.token), other.id, event.id, EDIT, io), /NOT_FOUND/);
    await assert.rejects(updateEventHandler(as(creator.token), org.id, 'no-such-event', EDIT, io), /NOT_FOUND/);
    await deleteEventHandler(as(creator.token), org.id, event.id, io);
    await assert.rejects(updateEventHandler(as(creator.token), org.id, event.id, EDIT, io), /NOT_FOUND/);
  });

  await t.test('an end time without a start time or a single coordinate is refused', async () => {
    const { io, org, event, as, creator } = await Setup();
    await assert.rejects(updateEventHandler(as(creator.token), org.id, event.id, { ...EDIT, schedule: [{ date: '2100-10-02', endTime: '12:00' }] }, io), /BAD_REQUEST/);
    await assert.rejects(updateEventHandler(as(creator.token), org.id, event.id, { ...EDIT, latitude: 1 }, io), /BAD_REQUEST/);
    assert.equal((await io.eventRepo.getById(event.id))?.title, 'Feira');
  });

  await t.test('whether it is hidden is kept', async () => {
    const { io, org, event, as, creator } = await Setup();
    await io.eventRepo.update(event.id, { isHidden: true });
    const edited = await updateEventHandler(as(creator.token), org.id, event.id, EDIT, io);
    assert.equal(edited.isHidden, true);
  });

  await t.test('an edit that started from content someone replaced meanwhile is refused', async () => {
    const { io, org, event, as, creator, superadmin } = await Setup();
    await updateEventHandler(as(superadmin.token), org.id, event.id, { ...EDIT, title: 'Primeira edição' }, io);
    await assert.rejects(updateEventHandler(as(creator.token), org.id, event.id, EDIT, io), /EVENT_CHANGED/);
    assert.equal((await io.eventRepo.getById(event.id))?.title, 'Primeira edição');
  });

  await t.test('the repository does not edit a deleted Event', async () => {
    const { io, event } = await Setup();
    await io.eventRepo.softDelete(event.id);
    const content = { title: 'X', description: 'X', location: 'X', coordinates: null, schedule: [], tags: [], links: [] };
    const edit = { updatedAt: new Date().toISOString(), review: { state: 'approved' as const, text: null, banner: null } };
    assert.deepEqual(await io.eventRepo.replaceContent(event.id, content, content, edit), { ok: false, error: 'not-found' });
  });
});
