import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { post, startServer } from './helpers.js';

const DEMO = 'demo-admin@nativewatch.invalid';
let srv, fake;
before(async () => {
  fake = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ results: [{ score: 0.9, species: { scientificNameWithoutAuthor: 'Rhamnus cathartica', commonNames: ['Common buckthorn'] } }] }));
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  srv = await startServer({
    ADMIN_EMAILS: 'admin@test.example',
    DEMO_PIN_ENABLED: 'true',
    DEMO_PIN: '24681357',
    PLANTNET_API_KEY: 'k',
    PLANTNET_TEST_ENDPOINT: `http://127.0.0.1:${fake.address().port}`,
  });
});
after(() => {
  srv?.stop();
  fake?.close();
});

const get = (p, headers) => fetch(`${srv.url}${p}`, { headers });

test('admins can list API keys', async () => {
  const admin = srv.as('admin@test.example');
  assert.equal((await post(`${srv.url}/api/admin/keys`, { label: 'Main', value: 'abcdefgh1234' }, admin)).status, 201);
  const r = await get('/api/admin/keys', admin);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.keys.length, 1);
  assert.equal(body.keys[0].masked, '••••••••1234');
});

test('non-owner admins see key and species activity', async () => {
  const r = await get('/api/admin/audit', srv.as('admin@test.example'));
  assert.equal(r.status, 200);
  const { events } = await r.json();
  assert.ok(Array.isArray(events));
  assert.ok(events.some((e) => e.action === 'key.added'));
});

test('admins can list community scans', async () => {
  const member = srv.as('member@test.example');
  const scan = await fetch(`${srv.url}/api/identify`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-ir96': '1', ...member }, body: new Uint8Array([1, 2, 3]) });
  assert.equal(scan.status, 200);
  const r = await get('/api/admin/scans', srv.as('admin@test.example'));
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.scans.length, 1);
  assert.equal(body.counts.invasive, 1);
});

test('a demo PIN session signs in as a demo admin', async () => {
  const r = await post(`${srv.url}/api/auth/demo`, { pin: '24681357' });
  assert.equal(r.status, 200);
  const { session } = await r.json();
  const me = await (await get('/api/auth/me', { authorization: `Bearer ${session.access_token}` })).json();
  assert.equal(me.user?.email, DEMO);
  assert.equal(me.user?.role, 'admin');
});

test('a demo token for a session the server did not start (or that expired) is not signed in', async () => {
  const r = await get('/api/auth/me', srv.as(DEMO, { sessionId: 'not-a-real-demo-session' }));
  assert.deepEqual(await r.json(), { user: null });
});

test('an unverified sign-up with an admin address gets no admin access', async () => {
  const id = '11111111-2222-4333-8444-555555555555';
  const me = await (await get('/api/auth/me', srv.as('owner@test.example', { id, verified: false }))).json();
  assert.equal(me.user?.role, 'member');
  assert.equal((await get('/api/admin/usage', srv.as('owner@test.example', { id, verified: false }))).status, 403);
});

test('an unverified sign-up cannot take over the profile of an existing address', async () => {
  const member = srv.as('keeper@test.example');
  assert.equal((await (await get('/api/auth/me', member)).json()).user.email, 'keeper@test.example');
  const impostor = srv.as('keeper@test.example', { id: '99999999-2222-4333-8444-555555555555', verified: false });
  assert.deepEqual(await (await get('/api/auth/me', impostor)).json(), { user: null });
  assert.equal((await (await get('/api/auth/me', member)).json()).user.email, 'keeper@test.example');
});

// Keep last: it uses up this network's demo PIN attempts.
test('demo PIN attempts are rate limited, even for the right PIN', async () => {
  const tries = [];
  for (let i = 0; i < 5; i++) tries.push((await post(`${srv.url}/api/auth/demo`, { pin: '00000000' })).status);
  assert.ok(tries.every((s) => s === 401 || s === 429), tries.join(','));
  assert.equal((await post(`${srv.url}/api/auth/demo`, { pin: '24681357' })).status, 429);
});
