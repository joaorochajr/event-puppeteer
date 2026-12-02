import test from 'node:test';
import assert from 'node:assert/strict';
import { listAllUsersHandler, removeUserHandler, requireAuth } from './users.ts';
import { registerHandler } from './auth.ts';
import { registerVerified } from '../test-support.ts';
import { createInMemoryIO } from '../io/in-memory.ts';
import { createServer } from '../server.ts';
import type { UserAccountPage } from '../types/user.ts';

type IO = Awaited<ReturnType<typeof createInMemoryIO>>;

/** A request carrying `token` as the bearer session. */
function As(token: string, path = '/users'): Request {
  return new Request(`http://localhost${path}`, { headers: { authorization: `Bearer ${token}` } });
}

/**
 * Two Organizations with: a Superadmin, an Admin of org1, a verified Member of org2
 * ("José Silva"), a Member of org1 who never confirmed their email, and a removed Member.
 */
async function Setup() {
  const io = await createInMemoryIO();
  const now = new Date().toISOString();
  const org1 = await io.orgRepo.create({ name: 'Org 1', slug: 'org-1', shadowBanThreshold: 5, createdAt: now, updatedAt: now });
  const org2 = await io.orgRepo.create({ name: 'Org 2', slug: 'org-2', shadowBanThreshold: 5, createdAt: now, updatedAt: now });

  const superadmin = await registerVerified({ firstName: 'Ana', lastName: 'Super', email: 'super@a.com', password: 'password123' }, org1.id, io);
  await io.userRepo.update(superadmin.user.id, { role: 'Superadmin' });
  const admin = await registerVerified({ firstName: 'Bruno', lastName: 'Admin', email: 'admin@a.com', password: 'password123' }, org1.id, io);
  await io.userRepo.update(admin.user.id, { role: 'Admin' });
  const jose = await registerVerified({ firstName: 'José', lastName: 'Silva', email: 'jose@b.com', password: 'password123' }, org2.id, io);
  const pending = await registerHandler({ firstName: 'Carla', lastName: 'Pendente', email: 'carla@a.com', password: 'password123' }, org1.id, io);
  const removed = await registerVerified({ firstName: 'Davi', lastName: 'Removido', email: 'davi@a.com', password: 'password123' }, org1.id, io);
  await removeUserHandler(As(admin.token), org1.id, removed.user.id, io);

  return { io, org1, org2, superadmin, admin, jose, pending: pending.user };
}

/** The `lastSeenAt` the listing gives for `userId`. */
async function LastSeen(io: IO, superadminToken: string, userId: string): Promise<string | null> {
  const page = await listAllUsersHandler(As(superadminToken), { page: 1, pageSize: 10 }, io);
  const item = page.items.find((candidate) => candidate.id === userId);
  assert.ok(item);
  return item.lastSeenAt;
}

test('GET /users: every User of the system', async (t) => {
  await t.test('a Superadmin sees every User, Superadmins included, of every Organization, by name, without removed ones', async () => {
    const { io, org1, org2, superadmin } = await Setup();
    const page = await listAllUsersHandler(As(superadmin.token), { page: 1, pageSize: 10 }, io);

    assert.equal(page.total, 4);
    assert.deepEqual(page.items.map((item) => item.email), ['super@a.com', 'admin@a.com', 'carla@a.com', 'jose@b.com']);
    const [ana, bruno, carla, jose] = page.items;
    assert.equal(ana?.role, 'Superadmin');
    assert.ok(ana && !('organizationId' in ana));
    assert.ok(bruno?.role === 'Admin' && bruno.organizationId === org1.id);
    assert.ok(jose?.role === 'Member' && jose.organizationId === org2.id);
    assert.equal(carla?.emailVerified, false);
    assert.equal(jose?.emailVerified, true);
    assert.ok(page.items.every((item) => !Number.isNaN(Date.parse(item.createdAt))));
  });

  await t.test('pages split the ordered list and keep the total', async () => {
    const { io, superadmin } = await Setup();
    const first = await listAllUsersHandler(As(superadmin.token), { page: 1, pageSize: 3 }, io);
    const second = await listAllUsersHandler(As(superadmin.token), { page: 2, pageSize: 3 }, io);
    const beyond = await listAllUsersHandler(As(superadmin.token), { page: 3, pageSize: 3 }, io);

    assert.deepEqual(first.items.map((item) => item.email), ['super@a.com', 'admin@a.com', 'carla@a.com']);
    assert.deepEqual(second.items.map((item) => item.email), ['jose@b.com']);
    assert.deepEqual(beyond.items, []);
    assert.deepEqual([first.total, second.total, beyond.total], [4, 4, 4]);
    assert.deepEqual([second.page, second.pageSize], [2, 3]);
  });

  await t.test('filters by role', async () => {
    const { io, superadmin } = await Setup();
    const supers = await listAllUsersHandler(As(superadmin.token), { page: 1, pageSize: 10, role: 'Superadmin' }, io);
    const members = await listAllUsersHandler(As(superadmin.token), { page: 1, pageSize: 10, role: 'Member' }, io);

    assert.deepEqual(supers.items.map((item) => item.email), ['super@a.com']);
    assert.equal(supers.total, 1);
    assert.deepEqual(members.items.map((item) => item.email), ['carla@a.com', 'jose@b.com']);
  });

  await t.test('searches the name ignoring accents and case, or the email; blank means no search', async () => {
    const { io, superadmin } = await Setup();
    const search = async (text: string) =>
      (await listAllUsersHandler(As(superadmin.token), { page: 1, pageSize: 10, search: text }, io)).items.map((item) => item.email);

    assert.deepEqual(await search('JOSÉ'), ['jose@b.com']);
    assert.deepEqual(await search('jose'), ['jose@b.com']);
    assert.deepEqual(await search('@b.com'), ['jose@b.com']);
    assert.deepEqual(await search('100%'), []);
    assert.equal((await search('   ')).length, 4);
    assert.deepEqual(
      (await listAllUsersHandler(As(superadmin.token), { page: 1, pageSize: 10, search: 'a', role: 'Admin' }, io)).items.map((item) => item.email),
      ['admin@a.com']
    );
  });

  await t.test('only a Superadmin may list', async () => {
    const { io, admin, jose } = await Setup();
    await assert.rejects(listAllUsersHandler(As(admin.token), { page: 1, pageSize: 10 }, io), /FORBIDDEN/);
    await assert.rejects(listAllUsersHandler(As(jose.token), { page: 1, pageSize: 10 }, io), /FORBIDDEN/);
    await assert.rejects(listAllUsersHandler(new Request('http://localhost/users'), { page: 1, pageSize: 10 }, io), /UNAUTHORIZED/);
  });
});

test('last access', async (t) => {
  await t.test('an authenticated request records it; a User who never made one has none', async () => {
    const { io, superadmin, jose, pending } = await Setup();
    assert.equal(await LastSeen(io, superadmin.token, jose.user.id), null);
    const before = Date.now();
    await requireAuth(As(jose.token), io);

    const seen = await LastSeen(io, superadmin.token, jose.user.id);
    assert.ok(seen !== null && Date.parse(seen) >= before - 1000);
    assert.equal(await LastSeen(io, superadmin.token, pending.id), null);
  });

  await t.test('is written again only once it is an hour old', async () => {
    const { io, org2, superadmin, jose } = await Setup();
    const other = await registerVerified({ firstName: 'Eva', lastName: 'Nova', email: 'eva@b.com', password: 'password123' }, org2.id, io);
    const recent = new Date(Date.now() - 30 * 60 * 1000);
    await io.userRepo.recordSeen(jose.user.id, recent);
    await requireAuth(As(jose.token), io);
    assert.equal(await LastSeen(io, superadmin.token, jose.user.id), recent.toISOString());

    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await io.userRepo.recordSeen(other.user.id, old);
    assert.equal(await LastSeen(io, superadmin.token, other.user.id), old.toISOString());
    await requireAuth(As(other.token), io);
    const updated = await LastSeen(io, superadmin.token, other.user.id);
    assert.ok(updated !== null && Date.parse(updated) > Date.now() - 60 * 1000);
  });
});

test('A last access that cannot be written does not refuse the request', async () => {
  const { io, admin } = await Setup();
  io.userRepo.recordSeen = async () => ({ ok: false, error: 'write refused' });
  assert.equal((await requireAuth(As(admin.token), io)).id, admin.user.id);
});

test('GET /users over HTTP', async (t) => {
  await t.test('answers the page in the documented shape and checks the query', async () => {
    const { io, superadmin, admin } = await Setup();
    const app = createServer(io);
    const get = async (path: string, token: string) => {
      const res = await app.handle(As(token, path));
      return { status: res.status, body: (await res.json()) as UserAccountPage };
    };

    const ok = await get('/users?page=1&pageSize=2&role=Member', superadmin.token);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.total, 2);
    assert.equal(ok.body.items.length, 2);
    assert.equal(ok.body.items[0]?.emailVerified, false);

    assert.equal((await get('/users?page=1&pageSize=2', admin.token)).status, 403);
    assert.equal((await get('/users?page=0&pageSize=2', superadmin.token)).status, 422);
    assert.equal((await get('/users?page=1&pageSize=101', superadmin.token)).status, 422);
    assert.equal((await get('/users?page=1', superadmin.token)).status, 422);
    assert.equal((await get('/users?page=1&pageSize=2&role=Root', superadmin.token)).status, 422);
  });
});
