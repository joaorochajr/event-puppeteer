import test from 'node:test';
import assert from 'node:assert/strict';
import { registerVerified, verificationTokenFor, pictureFile } from './test-support.ts';
import { createInMemoryIO } from './io/in-memory.ts';
import { createServer } from './server.ts';
import { loginHandler } from './handlers/auth.ts';
import { seedSuperadminHandler } from './handlers/seed.ts';

/** One Command of every type, in the shape the API accepts; `update` in both of its payload forms. */
const everyCommandType = (orgId: string) => [
  { type: 'restart' },
  { type: 'shutdown' },
  { type: 'open_ssh' },
  { type: 'custom', payload: { script: 'x' } },
  { type: 'request_telemetry' },
  { type: 'update', payload: { url: 'https://example.com/puppet', sha256: 'a'.repeat(64) } },
  { type: 'update', payload: { blobPathname: `puppet-updates/${orgId}/puppet`, sha256: 'a'.repeat(64) } }
];

// Handler tests bypass Elysia; these go through the HTTP layer so response
// schema validation (and the OpenAPI plugin) is exercised too.
async function setup() {
  const io = await createInMemoryIO();
  const app = createServer(io);
  const org = await io.orgRepo.create({ name: 'Org', slug: 'org', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), shadowBanThreshold: 5 });
  const { token: adminToken, user: admin } = await registerVerified({ firstName: 'A', lastName: 'X', email: 'a@a.com', password: 'password123' }, org.id, io);
  await io.userRepo.update(admin.id, { role: 'Admin' });

  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await app.handle(new Request(`http://localhost${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    }));
    return { status: res.status, body: await res.json() as any };
  };

  return { io, app, orgId: org.id, adminToken, call };
}

test('HTTP layer', async (t) => {
  await t.test('device receives a command issued without payload', async () => {
    const { orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-1', organizationId: orgId });
    const { device, token } = connected.body;
    assert.equal(device.tokenHash, undefined);

    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    const issued = await call('POST', `/organizations/${orgId}/devices/${device.id}/commands`, adminToken, { type: 'request_telemetry' });
    assert.equal(issued.status, 200);

    const pulled = await call('GET', `/devices/${device.id}/commands/pending`, token);
    assert.equal(pulled.status, 200);
    assert.equal(pulled.body.length, 1);
    assert.equal(pulled.body[0].type, 'request_telemetry');
    assert.equal(pulled.body[0].status, 'sent');
    assert.equal('payload' in pulled.body[0], false);

    const acked = await call('POST', `/devices/${device.id}/commands/${issued.body.id}/ack`, token);
    assert.equal(acked.status, 200);

    const listed = await call('GET', `/organizations/${orgId}/devices/${device.id}/commands`, adminToken);
    assert.equal(listed.status, 200);
    assert.equal(listed.body[0].status, 'acknowledged');
  });

  await t.test('heartbeat answer reports commandsWaiting while a Command is pending or sent, and only for the calling Device', async () => {
    const { orgId, adminToken, call } = await setup();
    const connect = async (identifier: string) => {
      const connected = await call('POST', '/devices/connect', undefined, { identifier, organizationId: orgId });
      const { device, token } = connected.body;
      await call('POST', `/devices/${device.id}/approve`, adminToken, { name: identifier, location: 'L1' });
      return { id: device.id as string, token: token as string };
    };
    const first = await connect('mac-1');
    const second = await connect('mac-2');
    const heartbeat = async (device: { id: string; token: string }) => {
      const res = await call('POST', `/devices/${device.id}/heartbeat`, device.token, { status: 'ok' });
      assert.equal(res.status, 200);
      return res.body;
    };
    const issue = async (device: { id: string }) => {
      const res = await call('POST', `/organizations/${orgId}/devices/${device.id}/commands`, adminToken, { type: 'restart' });
      assert.equal(res.status, 200);
      return res.body.id as string;
    };

    assert.deepEqual(await heartbeat(first), { success: true, commandsWaiting: false });

    const pendingId = await issue(first);
    assert.deepEqual(await heartbeat(first), { success: true, commandsWaiting: true });
    assert.deepEqual(await heartbeat(second), { success: true, commandsWaiting: false });

    const pulled = await call('GET', `/devices/${first.id}/commands/pending`, first.token);
    assert.equal(pulled.body[0].status, 'sent');
    assert.deepEqual(await heartbeat(first), { success: true, commandsWaiting: true });

    await call('POST', `/devices/${first.id}/commands/${pendingId}/ack`, first.token);
    assert.deepEqual(await heartbeat(first), { success: true, commandsWaiting: false });

    const completedId = await issue(first);
    await call('POST', `/devices/${first.id}/commands/${completedId}/complete`, first.token, { success: true });
    assert.deepEqual(await heartbeat(first), { success: true, commandsWaiting: false });

    const failedId = await issue(first);
    await call('POST', `/devices/${first.id}/commands/${failedId}/complete`, first.token, { success: false });
    assert.deepEqual(await heartbeat(first), { success: true, commandsWaiting: false });
  });

  await t.test('issuing any Command type publishes an empty QoS 1, non-retained Wake-up to the Device-id/Organization-id topic and reports it sent', async () => {
    const { io, orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-wakeup', organizationId: orgId });
    const { device } = connected.body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    const path = `/organizations/${orgId}/devices/${device.id}/commands`;

    const bodies = everyCommandType(orgId);
    for (const body of bodies) {
      const res = await call('POST', path, adminToken, body);
      assert.equal(res.status, 200, body.type);
      assert.deepEqual(res.body.wakeup, { sent: true }, body.type);
    }
    const viaTelemetry = await call('POST', `/organizations/${orgId}/devices/${device.id}/telemetry/request`, adminToken);
    assert.equal(viaTelemetry.status, 200);
    assert.deepEqual(viaTelemetry.body.wakeup, { sent: true });

    assert.equal(io.wakeupPublisher.published.length, bodies.length + 1);
    for (const published of io.wakeupPublisher.published) {
      assert.deepEqual(published, { topic: `${device.id}/${orgId}`, payload: '', qos: 1, retain: false });
    }
  });

  await t.test('a failing Wake-up leaves the Command stored and the request successful, reporting why', async () => {
    const { io, orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-wakeup-fail', organizationId: orgId });
    const { device } = connected.body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    io.wakeupPublisher.failure = 'broker unreachable';

    const path = `/organizations/${orgId}/devices/${device.id}/commands`;
    const bodies = everyCommandType(orgId);

    const issuedIds: string[] = [];
    for (const body of bodies) {
      const issued = await call('POST', path, adminToken, body);
      assert.equal(issued.status, 200, body.type);
      assert.deepEqual(issued.body.wakeup, { sent: false, reason: 'broker unreachable' }, body.type);
      assert.equal(issued.body.status, 'pending', body.type);
      issuedIds.push(issued.body.id);
    }

    const listed = await call('GET', path, adminToken);
    assert.deepEqual(listed.body.map((command: { id: string }) => command.id).sort(), [...issuedIds].sort());
    assert.deepEqual(io.wakeupPublisher.published, []);
  });

  await t.test('the publish log line names ids, outcome and duration, and carries no token or Command content', async () => {
    const { io, orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-log', organizationId: orgId });
    const { device, token } = connected.body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    io.wakeupPublisher.failure = 'broker unreachable';

    const lines: string[] = [];
    const original = console.log;
    console.log = (line: unknown) => { lines.push(String(line)); };
    let issued;
    try {
      issued = await call('POST', `/organizations/${orgId}/devices/${device.id}/commands`, adminToken, { type: 'custom', payload: { secret: 'command-content' } });
    } finally {
      console.log = original;
    }

    const entries = lines.map((line) => JSON.parse(line) as Record<string, unknown>).filter((entry) => entry.event === 'wakeup.publish');
    assert.equal(entries.length, 1);
    const entry = entries[0]!;
    assert.equal(entry.deviceId, device.id);
    assert.equal(entry.organizationId, orgId);
    assert.equal(entry.commandId, issued.body.id);
    assert.equal(entry.sent, false);
    assert.equal(entry.reason, 'broker unreachable');
    assert.equal(typeof entry.durationMs, 'number');
    const text = lines.join('\n');
    for (const secret of [token, adminToken, 'command-content']) assert.equal(text.includes(secret), false);
  });

  await t.test('a Command is stored before its Wake-up is published', async () => {
    const { io, orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-order', organizationId: orgId });
    const { device } = connected.body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    let storedWhenPublished: number | null = null;
    const publish = io.wakeupPublisher.publish.bind(io.wakeupPublisher);
    io.wakeupPublisher.publish = async (topic: string) => {
      storedWhenPublished = (await io.commandRepo.listByDevice(device.id)).length;
      return await publish(topic);
    };

    await call('POST', `/organizations/${orgId}/devices/${device.id}/commands`, adminToken, { type: 'restart' });
    assert.equal(storedWhenPublished, 1);
  });

  await t.test('an Admin sends the Wake-up again for a pending or sent Command and gets the outcome as a value', async () => {
    const { io, orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-resend', organizationId: orgId });
    const { device, token } = connected.body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    const base = `/organizations/${orgId}/devices/${device.id}/commands`;

    const pending = await call('POST', base, adminToken, { type: 'restart' });
    const sent = await call('POST', base, adminToken, { type: 'request_telemetry' });
    await call('GET', `/devices/${device.id}/commands/pending`, token);
    io.wakeupPublisher.published.length = 0;

    for (const id of [pending.body.id, sent.body.id]) {
      const again = await call('POST', `${base}/${id}/wakeup`, adminToken);
      assert.equal(again.status, 200);
      assert.deepEqual(again.body, { sent: true });
    }
    assert.deepEqual(io.wakeupPublisher.published, [
      { topic: `${device.id}/${orgId}`, payload: '', qos: 1, retain: false },
      { topic: `${device.id}/${orgId}`, payload: '', qos: 1, retain: false }
    ]);

    io.wakeupPublisher.failure = 'broker unreachable';
    const failed = await call('POST', `${base}/${pending.body.id}/wakeup`, adminToken);
    assert.equal(failed.status, 200);
    assert.deepEqual(failed.body, { sent: false, reason: 'broker unreachable' });
  });

  await t.test('sending the Wake-up again is rejected with a clear error for acknowledged, completed and failed Commands', async () => {
    const { io, orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-resend-final', organizationId: orgId });
    const { device } = connected.body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    const base = `/organizations/${orgId}/devices/${device.id}/commands`;
    io.wakeupPublisher.published.length = 0;

    for (const status of ['acknowledged', 'completed', 'failed'] as const) {
      const issued = await call('POST', base, adminToken, { type: 'restart' });
      await io.commandRepo.updateStatus(issued.body.id, status);
      io.wakeupPublisher.published.length = 0;

      const again = await call('POST', `${base}/${issued.body.id}/wakeup`, adminToken);
      assert.equal(again.status, 409, status);
      assert.match(again.body.error, /pending or sent/, status);
      assert.deepEqual(io.wakeupPublisher.published, [], status);
    }
  });

  await t.test('only an Admin of the Device’s Organization or a Superadmin may send the Wake-up again', async () => {
    const { io, orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-resend-auth', organizationId: orgId });
    const { device } = connected.body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    const base = `/organizations/${orgId}/devices/${device.id}/commands`;
    const issued = await call('POST', base, adminToken, { type: 'restart' });
    io.wakeupPublisher.published.length = 0;

    const otherOrg = await io.orgRepo.create({ name: 'Other', slug: 'other', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), shadowBanThreshold: 5 });
    const { token: otherToken, user: otherAdmin } = await registerVerified({ firstName: 'B', lastName: 'Y', email: 'b@b.com', password: 'password123' }, otherOrg.id, io);
    await io.userRepo.update(otherAdmin.id, { role: 'Admin' });

    assert.equal((await call('POST', `${base}/${issued.body.id}/wakeup`)).status, 401);
    assert.equal((await call('POST', `${base}/${issued.body.id}/wakeup`, otherToken)).status, 403);
    assert.equal((await call('POST', `/organizations/${otherOrg.id}/devices/${device.id}/commands/${issued.body.id}/wakeup`, otherToken)).status, 404);
    assert.equal((await call('POST', `${base}/no-such-command/wakeup`, adminToken)).status, 404);
    assert.deepEqual(io.wakeupPublisher.published, []);

    await seedSuperadminHandler({ email: 'root@a.com', password: 'secret-123', firstName: 'S', lastName: 'A' }, io);
    const { token: superToken } = await loginHandler({ email: 'root@a.com', password: 'secret-123' }, io);
    const bySuperadmin = await call('POST', `${base}/${issued.body.id}/wakeup`, superToken);
    assert.equal(bySuperadmin.status, 200);
    assert.deepEqual(bySuperadmin.body, { sent: true });
  });

  await t.test('every request asks the Wake-up publisher to warm up, whatever the route', async () => {
    const { io, call } = await setup();
    const before = io.wakeupPublisher.warmUps;

    await call('GET', '/health');
    await call('GET', '/no-such-route');

    assert.equal(io.wakeupPublisher.warmUps, before + 2);
  });

  await t.test('GET device telemetry answers JSON before and after the device sends any', async () => {
    const { orgId, adminToken, call } = await setup();
    const connected = await call('POST', '/devices/connect', undefined, { identifier: 'mac-telemetry', organizationId: orgId });
    const { device, token } = connected.body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    const path = `/organizations/${orgId}/devices/${device.id}/telemetry`;

    const before = await call('GET', path, adminToken);
    assert.equal(before.status, 200);
    assert.deepEqual(before.body, { telemetry: null });

    assert.equal((await call('POST', `/devices/${device.id}/telemetry`, token, { cpuTemp: 50, uptime: 10 })).status, 200);
    const after = await call('GET', path, adminToken);
    assert.equal(after.status, 200);
    assert.deepEqual(after.body, { telemetry: { cpuTemp: 50, uptime: 10 } });
  });

  await t.test('update command requires a url and a sha256 digest', async () => {
    const { orgId, adminToken, call } = await setup();
    const { device } = (await call('POST', '/devices/connect', undefined, { identifier: 'mac-1', organizationId: orgId })).body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });
    const send = (payload?: unknown) => call('POST', `/organizations/${orgId}/devices/${device.id}/commands`, adminToken,
      payload === undefined ? { type: 'update' } : { type: 'update', payload });
    const sha256 = 'a'.repeat(64);

    assert.equal((await send()).status, 422);
    assert.equal((await send({ url: '/releases/puppet' })).status, 422);
    assert.equal((await send({ url: '/releases/puppet', sha256: 'abc' })).status, 422);
    assert.equal((await send({ url: 'ftp://host/puppet', sha256 })).status, 422);

    const relative = await send({ url: '/releases/puppet', sha256, version: '1.2.0' });
    assert.equal(relative.status, 200);
    assert.deepEqual(relative.body.payload, { url: '/releases/puppet', sha256, version: '1.2.0' });
    assert.equal((await send({ url: 'https://cdn.example.com/puppet', sha256 })).status, 200);

    // Other command types keep a free-form, optional payload
    assert.equal((await call('POST', `/organizations/${orgId}/devices/${device.id}/commands`, adminToken, { type: 'custom', payload: { anything: 1 } })).status, 200);
  });

  await t.test('a new account logs in only after opening the emailed link', async () => {
    const { io, orgId, call } = await setup();
    const account = { firstName: 'N', lastName: 'U', email: 'new@a.com', password: 'password123' };

    const registered = await call('POST', `/auth/register?orgId=${orgId}`, undefined, account);
    assert.equal(registered.status, 200);
    assert.equal(registered.body.token, undefined);
    assert.equal((await call('POST', '/auth/register', undefined, { ...account, email: 'short@a.com', password: '1234567' })).status, 422);

    const blocked = await call('POST', '/auth/login', undefined, { email: account.email, password: account.password });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error, 'Email not verified');

    const app = createServer(io, { appUrl: 'https://app.example.com/' });
    const invalid = await app.handle(new Request('http://localhost/auth/verify-email?token=nope'));
    assert.equal(invalid.headers.get('location'), 'https://app.example.com/login?emailVerified=0');

    const token = encodeURIComponent(verificationTokenFor(io, account.email));
    const verified = await app.handle(new Request(`http://localhost/auth/verify-email?token=${token}`));
    assert.equal(verified.status, 302);
    assert.equal(verified.headers.get('location'), 'https://app.example.com/login?emailVerified=1');

    const login = await call('POST', '/auth/login', undefined, { email: account.email, password: account.password });
    assert.equal(login.status, 200);
    assert.ok(login.body.token);
    assert.equal((await call('POST', '/auth/login', undefined, { email: account.email, password: 'wrong-password' })).status, 401);
  });

  await t.test('POST /auth/verify-email answers JSON: 200 for a valid link, 400 for an invalid one', async () => {
    const { io, orgId, call } = await setup();
    const account = { firstName: 'Vera', lastName: 'Link', email: 'vera@a.com', password: 'secret-123' };
    assert.equal((await call('POST', `/auth/register?orgId=${orgId}`, undefined, account)).status, 200);

    const invalid = await call('POST', '/auth/verify-email', undefined, { token: 'nope' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error, 'Invalid or expired verification link');
    assert.equal((await call('POST', '/auth/login', undefined, { email: account.email, password: account.password })).status, 403);

    const verified = await call('POST', '/auth/verify-email', undefined, { token: verificationTokenFor(io, account.email) });
    assert.equal(verified.status, 200);
    assert.deepEqual(verified.body, { success: true });
    assert.equal((await call('POST', '/auth/login', undefined, { email: account.email, password: account.password })).status, 200);
  });

  await t.test('GET /auth/me returns each User variant', async () => {
    const { io, orgId, adminToken, call } = await setup();
    await seedSuperadminHandler({ email: 'root@a.com', password: 'secret-123', firstName: 'S', lastName: 'A' }, io);
    const { token } = await loginHandler({ email: 'root@a.com', password: 'secret-123' }, io);

    const superadmin = await call('GET', '/auth/me', token);
    assert.equal(superadmin.status, 200);
    assert.equal(superadmin.body.role, 'Superadmin');
    assert.equal('organizationId' in superadmin.body, false);

    const admin = await call('GET', '/auth/me', adminToken);
    assert.equal(admin.status, 200);
    assert.equal(admin.body.role, 'Admin');
    assert.equal(admin.body.organizationId, orgId);
  });

  await t.test('GET /organizations/:id/feed answers the weighted events with voteCount and weight', async () => {
    const { orgId, adminToken, call } = await setup();
    const created = await call('POST', `/organizations/${orgId}/events/`, adminToken, {
      title: 'Feed event',
      description: 'd',
      location: 'l',
      isHidden: false,
      schedule: [{ date: '2100-01-01' }],
      tags: [],
      links: []
    });
    assert.equal(created.status, 200);
    assert.equal((await call('POST', `/organizations/${orgId}/events/${created.body.id}/vote`, adminToken)).status, 200);

    const feed = await call('GET', `/organizations/${orgId}/feed`);
    assert.equal(feed.status, 200);
    assert.equal(feed.body.length, 1);
    assert.equal(feed.body[0].id, created.body.id);
    assert.equal(feed.body[0].voteCount, 1);
    assert.equal(typeof feed.body[0].weight, 'number');
  });

  await t.test('GET an Event answers its voteCount, and GET .../report tells whether the viewer reported it', async () => {
    const { orgId, adminToken, call } = await setup();
    const created = await call('POST', `/organizations/${orgId}/events/`, adminToken, {
      title: 'Detail event', description: 'd', location: 'l', isHidden: false,
      schedule: [{ date: '2100-01-01' }], tags: [], links: []
    });
    const eventPath = `/organizations/${orgId}/events/${created.body.id}`;
    assert.equal((await call('POST', `${eventPath}/vote`, adminToken)).status, 200);

    const detail = await call('GET', eventPath);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.voteCount, 1);

    assert.deepEqual((await call('GET', `${eventPath}/report`, adminToken)).body, { reported: false });
    assert.equal((await call('POST', `${eventPath}/report`, adminToken, { reason: 'spam' })).status, 200);
    assert.deepEqual((await call('GET', `${eventPath}/report`, adminToken)).body, { reported: true });
  });

  await t.test('POST /tags lets a Member create a free-form Tag and answers 409 for a duplicate name', async () => {
    const { io, orgId, call } = await setup();
    const { token } = await registerVerified({ firstName: 'M', lastName: 'Y', email: 'm@a.com', password: 'password123' }, orgId, io);

    const created = await call('POST', '/tags/', token, { name: ' Jazz ', isSystemDefined: false });
    assert.equal(created.status, 200);
    assert.equal(created.body.name, 'Jazz');

    const duplicate = await call('POST', '/tags/', token, { name: 'JAZZ', isSystemDefined: false });
    assert.equal(duplicate.status, 409);
    assert.deepEqual(duplicate.body, { error: 'Tag already exists' });

    assert.equal((await call('POST', '/tags/', token, { name: 'Rock', isSystemDefined: true })).status, 403);
    assert.equal((await call('POST', '/tags/', token, { name: '  ', isSystemDefined: false })).status, 400);
  });

  await t.test('GET /organizations/:id/events/mine answers the caller\'s own events, hidden ones included', async () => {
    const { orgId, adminToken, call } = await setup();
    const created = await call('POST', `/organizations/${orgId}/events/`, adminToken, {
      title: 'Mine',
      description: 'd',
      location: 'l',
      isHidden: true,
      schedule: [{ date: '2100-01-01' }],
      tags: [{ tagId: 'free', isFreeForm: true }],
      links: []
    });
    assert.equal(created.status, 200);

    const mine = await call('GET', `/organizations/${orgId}/events/mine`, adminToken);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.length, 1);
    assert.equal(mine.body[0].id, created.body.id);
    assert.deepEqual(mine.body[0].tags, created.body.tags);
    assert.equal((await call('GET', `/organizations/${orgId}/events/mine`)).status, 401);
  });

  await t.test('DELETE /organizations/:id/users/:userId deactivates a User who has events, votes and reports', async () => {
    const { io, orgId, adminToken, call } = await setup();
    const { token, user } = await registerVerified({ firstName: 'T', lastName: 'Y', email: 't@a.com', password: 'password123' }, orgId, io);
    const event = await call('POST', `/organizations/${orgId}/events/`, token, {
      title: 'Theirs', description: 'd', location: 'l', isHidden: false,
      schedule: [{ date: '2100-01-01' }], tags: [], links: []
    });
    assert.equal(event.status, 200);
    assert.equal((await call('POST', `/organizations/${orgId}/events/${event.body.id}/vote`, token)).status, 200);
    assert.equal((await call('POST', `/organizations/${orgId}/events/${event.body.id}/report`, token, { reason: 'spam' })).status, 200);

    const removed = await call('DELETE', `/organizations/${orgId}/users/${user.id}`, adminToken);
    assert.equal(removed.status, 200);
    assert.deepEqual(removed.body, { success: true });

    const users = await call('GET', `/organizations/${orgId}/users/`, adminToken);
    assert.equal(users.status, 200);
    assert.equal(users.body.length, 1);
    assert.deepEqual((await call('GET', `/organizations/${orgId}/feed`)).body, []);
    assert.equal((await call('GET', '/auth/me', token)).status, 401);
    assert.equal((await call('POST', '/auth/login', undefined, { email: 't@a.com', password: 'password123' })).status, 401);
    assert.equal((await call('DELETE', `/organizations/${orgId}/users/${user.id}`, adminToken)).status, 404);
  });

  await t.test('password reset over HTTP: request always succeeds, the emailed token sets a new password once', async () => {
    const { io, call } = await setup();
    assert.deepEqual((await call('POST', '/auth/request-password-reset', undefined, { email: 'nobody@a.com' })).body, { success: true });
    assert.deepEqual((await call('POST', '/auth/request-password-reset', undefined, { email: 'a@a.com' })).body, { success: true });

    const message = io.emailSender.sent.findLast(m => m.subject === 'Redefinir sua senha');
    const token = decodeURIComponent(message?.text.match(/redefinir-senha\?token=(\S+)/)?.[1] ?? '');
    assert.notEqual(token, '');

    assert.equal((await call('POST', '/auth/reset-password', undefined, { token, password: 'short' })).status, 422);
    assert.deepEqual(await call('POST', '/auth/reset-password', undefined, { token, password: 'new-password-1' }), { status: 200, body: { success: true } });
    assert.deepEqual(await call('POST', '/auth/reset-password', undefined, { token, password: 'new-password-2' }), { status: 400, body: { error: 'Invalid or expired reset link' } });
    assert.equal((await call('POST', '/auth/login', undefined, { email: 'a@a.com', password: 'new-password-1' })).status, 200);
  });

  await t.test('every route except the public ones rejects anonymous requests', async () => {
    const { call } = await setup();
    // Public by decision: event listing (list, feed, details), what the TV display and the
    // event page read, plus the entry points that cannot require a login
    const isPublic = new Set([
      'GET /health',
      'POST /auth/register',
      'POST /auth/login',
      'GET /auth/verify-email',
      'POST /auth/verify-email',
      'POST /auth/resend-verification',
      'POST /auth/request-password-reset',
      'POST /auth/reset-password',
      'POST /devices/connect',
      'GET /organizations/{id}',
      'GET /organizations/{id}/feed',
      'GET /organizations/{id}/events/',
      'GET /organizations/{id}/events/{eventId}',
      'GET /tags/',
      'GET /link-labels/'
    ]);
    const spec = (await call('GET', '/openapi/json')).body;
    const exposed: string[] = [];
    for (const [path, methods] of Object.entries(spec.paths) as [string, Record<string, any>][]) {
      for (const [method, op] of Object.entries(methods)) {
        const route = `${method.toUpperCase()} ${path}`;
        if (isPublic.has(route)) continue;
        const res = await call(method.toUpperCase(), path.replace(/\{[^}]+\}/g, 'some-id'));
        /** Body and query validation run before the handler, so these routes may answer 422 first. */
        const requiredQuery = Array.isArray(op.parameters)
          && op.parameters.some((parameter: { in: string; required?: boolean }) => parameter.in === 'query' && parameter.required === true);
        const rejected = res.status === 401 || (res.status === 422 && (op.requestBody || requiredQuery));
        if (!rejected) exposed.push(`${route} → ${res.status}`);
      }
    }
    assert.deepEqual(exposed, []);
  });

  await t.test('OpenAPI spec documents every route', async () => {
    const { call } = await setup();
    const spec = await call('GET', '/openapi/json');
    assert.equal(spec.status, 200);
    const operations = Object.values(spec.body.paths).flatMap((methods: any) => Object.values(methods)) as any[];
    assert.ok(operations.length > 0);
    assert.deepEqual(operations.filter(op => !op.tags?.length || !op.summary), []);
  });

  await t.test('Images over HTTP: Screening Policy, multipart upload, refusals with a code, Image Review', async () => {
    const { io, app, orgId, adminToken, call } = await setup();
    await seedSuperadminHandler({ email: 'root@a.com', password: 'secret-123', firstName: 'R', lastName: 'A' }, io);
    const rootToken = (await loginHandler({ email: 'root@a.com', password: 'secret-123' }, io)).token;
    const { token: modToken, user: mod } = await registerVerified({ firstName: 'M', lastName: 'X', email: 'm@a.com', password: 'password123' }, orgId, io);
    await io.userRepo.update(mod.id, { role: 'Moderator' });
    const cutOffs = { lower: 0.3, upper: 0.8 };
    const policy = { nudity: cutOffs, gore: cutOffs, violence: cutOffs, weapons: cutOffs, hate: cutOffs, offensive_gesture: cutOffs, offensive_text: cutOffs };
    const upload = async (path: string, file: File) => {
      const form = new FormData();
      form.set('file', file);
      const res = await app.handle(new Request(`http://localhost${path}`, { method: 'PUT', headers: { authorization: `Bearer ${adminToken}` }, body: form }));
      return { status: res.status, body: await res.json() as Record<string, unknown> };
    };

    assert.deepEqual((await call('GET', '/screening-policy', rootToken)).body, { policy: null });
    assert.equal((await call('PUT', '/screening-policy', rootToken, { ...policy, nudity: { lower: 0.9, upper: 0.1 } })).body.code, 'SCREENING_POLICY_INVALID');
    assert.equal((await call('PUT', '/screening-policy', rootToken, policy)).status, 200);
    assert.deepEqual((await call('GET', '/screening-policy', rootToken)).body, { policy });
    assert.equal((await call('GET', '/screening-policy', adminToken)).status, 403);

    const event = (await call('POST', `/organizations/${orgId}/events`, adminToken, {
      title: 'Ev', description: 'D', location: 'L', isHidden: false, schedule: [{ date: '2100-01-01' }], tags: [], links: []
    })).body;
    const uploaded = await upload(`/organizations/${orgId}/events/${event.id}/banner`, await pictureFile(1920, 1080));
    assert.equal(uploaded.status, 200);
    assert.equal(typeof uploaded.body.thumbhash, 'string');
    const seen = await call('GET', `/organizations/${orgId}/events/${event.id}`, modToken);
    assert.equal(seen.status, 200);
    assert.match(seen.body.banner.url, /^memory:\/\/public\//);
    assert.equal((await call('GET', `/organizations/${orgId}/events`)).body[0].banner.thumbhash, uploaded.body.thumbhash);
    assert.equal((await call('GET', `/organizations/${orgId}/feed`)).status, 200);

    const refused = await upload(`/organizations/${orgId}/events/${event.id}/banner`, await pictureFile(1000, 1000));
    assert.equal(refused.status, 400);
    assert.equal(refused.body.code, 'IMAGE_WRONG_PROPORTION');

    io.imageScreener.scores = { ...io.imageScreener.scores, weapons: 0.5 };
    assert.equal((await upload(`/organizations/${orgId}/logo`, await pictureFile(512, 512))).status, 200);
    assert.deepEqual(Object.keys((await call('GET', `/organizations/${orgId}`)).body.logo), ['thumbhash']);
    const queue = await call('GET', `/organizations/${orgId}/image-reviews`, modToken);
    assert.equal(queue.status, 200);
    assert.equal(queue.body.length, 1);
    assert.equal((await call('POST', `/image-reviews/${queue.body[0].id}/approve`, modToken)).status, 200);
    assert.equal((await call('POST', `/image-reviews/${queue.body[0].id}/reject`, modToken)).status, 409);
    assert.match((await call('GET', `/organizations/${orgId}`)).body.logo.url, /^memory:\/\/public\//);
    assert.deepEqual((await call('GET', '/image-reviews/escalated', rootToken)).body, []);
    assert.equal((await call('DELETE', `/organizations/${orgId}/logo`, adminToken)).status, 200);
    assert.equal((await call('GET', `/organizations/${orgId}`)).body.logo, undefined);
  });

  await t.test('an uploaded update reaches the device as a short path that redirects to a signed URL', async () => {
    const { orgId, adminToken, call, app } = await setup();
    const { device, token } = (await call('POST', '/devices/connect', undefined, { identifier: 'mac-1', organizationId: orgId })).body;
    await call('POST', `/devices/${device.id}/approve`, adminToken, { name: 'D1', location: 'L1' });

    const grant = await call('POST', `/organizations/${orgId}/devices/update-uploads`, adminToken, { sizeBytes: 1000 });
    assert.equal(grant.status, 200);
    assert.equal(grant.body.contentType, 'application/octet-stream');
    const sha256 = 'c'.repeat(64);
    const sent = await call('POST', `/organizations/${orgId}/devices/${device.id}/commands`, adminToken, { type: 'update', payload: { blobPathname: grant.body.pathname, sha256 } });
    assert.equal(sent.status, 200);

    const pulled = await call('GET', `/devices/${device.id}/commands/pending`, token);
    const url: string = pulled.body[0].payload.url;
    assert.equal(url, `/devices/${device.id}/commands/${sent.body.id}/binary`);

    const download = await app.handle(new Request(`http://localhost${url}`, { headers: { authorization: `Bearer ${token}` } }));
    assert.equal(download.status, 302);
    assert.match(download.headers.get('location') ?? '', /^memory:\/\/signed\/puppet-updates\//);
    assert.equal((await app.handle(new Request(`http://localhost${url}`))).status, 401);
  });
});
