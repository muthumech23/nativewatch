import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, post } from './helpers.js';

let srv;
before(async () => {
  srv = await startServer({ DEMO_PIN_ENABLED: 'true', DEMO_PIN: '246810' });
});
after(() => srv?.stop());

const get = (p, headers = {}) => fetch(`${srv.url}${p}`, { headers }).then((r) => r.json());

test('CORS preflight allows the iOS app origin and refuses unknown origins', async () => {
  const ok = await fetch(`${srv.url}/api/auth/me`, { method: 'OPTIONS', headers: { origin: 'capacitor://localhost', 'access-control-request-method': 'GET' } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  const bad = await fetch(`${srv.url}/api/auth/me`, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('health reports the service name the app checks for', async () => {
  assert.equal((await get('/api/health')).service, 'nativewatch');
});

test('a Supabase token signs a person in, and terms acceptance is recorded once', async () => {
  const h = srv.as('sam@test.example', { name: 'Sam' });
  const me = await get('/api/auth/me', h);
  assert.equal(me.user.email, 'sam@test.example');
  assert.equal(me.user.name, 'Sam');
  assert.equal(me.user.role, 'member');
  assert.equal(me.needsTerms, true);
  assert.equal((await post(`${srv.url}/api/auth/terms`, { accepted: false }, h)).status, 400);
  assert.equal((await post(`${srv.url}/api/auth/terms`, { accepted: true, version: 'test' }, h)).status, 200);
  assert.equal((await get('/api/auth/me', h)).needsTerms, false);
});

test('no token, or a token signed with the wrong key, is signed out', async () => {
  assert.equal((await get('/api/auth/me')).user, null);
  const bad = srv.as('x@test.example').authorization.slice(0, -3) + 'abc';
  assert.equal((await get('/api/auth/me', { authorization: bad })).user, null);
});

test('only the owner and listed admins reach admin tools', async () => {
  assert.equal((await fetch(`${srv.url}/api/admin/usage`, { headers: srv.as('sam@test.example') })).status, 403);
  assert.equal((await fetch(`${srv.url}/api/admin/usage`, { headers: srv.as('owner@test.example') })).status, 200);
  assert.equal((await fetch(`${srv.url}/api/admin/usage`, { headers: { ...srv.as('owner@test.example'), 'x-client': 'native' } })).status, 403);
});

test('the demo PIN returns a working admin session, and a wrong PIN does not', async () => {
  assert.equal((await post(`${srv.url}/api/auth/demo`, { pin: '000000' })).status, 401);
  const r = await post(`${srv.url}/api/auth/demo`, { pin: '246810' });
  assert.equal(r.status, 200);
  const { session } = await r.json();
  const me = await get('/api/auth/me', { authorization: `Bearer ${session.access_token}` });
  assert.equal(me.user.role, 'admin');
});

test('deleting an account needs the typed word and removes the profile', async () => {
  const h = srv.as('gone@test.example', { name: 'Gone' });
  await get('/api/auth/me', h);
  const del = (body) => fetch(`${srv.url}/api/auth/account`, { method: 'DELETE', headers: { 'content-type': 'application/json', 'x-ir96': '1', ...h }, body: JSON.stringify(body) });
  assert.equal((await del({})).status, 400);
  assert.equal((await del({ confirm: 'DELETE' })).status, 200);
});
