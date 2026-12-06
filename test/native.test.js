import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, post } from './helpers.js';

let srv;
before(async () => {
  srv = await startServer({ OWNER_PASSWORD: 'Correct-Horse-9' });
});
after(() => srv?.stop());

test('CORS preflight allows the iOS app origin and refuses unknown origins', async () => {
  const ok = await fetch(`${srv.url}/api/auth/login`, { method: 'OPTIONS', headers: { origin: 'capacitor://localhost', 'access-control-request-method': 'POST' } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  const bad = await fetch(`${srv.url}/api/auth/login`, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('native sign-in returns a session token that works as a Bearer header', async () => {
  const r = await fetch(`${srv.url}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-ir96': '1', 'x-client': 'native' },
    body: JSON.stringify({ email: 'owner@test.example', password: 'Correct-Horse-9' }),
  });
  assert.equal(r.status, 200);
  const { sessionToken } = await r.json();
  assert.ok(sessionToken);
  const me = await (await fetch(`${srv.url}/api/auth/me`, { headers: { authorization: `Bearer ${sessionToken}` } })).json();
  assert.equal(me.user.email, 'owner@test.example');
  // Logging out with the token ends the session.
  await fetch(`${srv.url}/api/auth/logout`, { method: 'POST', headers: { 'x-ir96': '1', authorization: `Bearer ${sessionToken}` } });
  const after = await (await fetch(`${srv.url}/api/auth/me`, { headers: { authorization: `Bearer ${sessionToken}` } })).json();
  assert.equal(after.user, null);
});

test('web sign-in does not expose the session token in the body', async () => {
  const r = await post(`${srv.url}/api/auth/login`, { email: 'owner@test.example', password: 'Correct-Horse-9' });
  assert.equal((await r.json()).sessionToken, undefined);
});

test('health reports the service name the app checks for', async () => {
  assert.equal((await (await fetch(`${srv.url}/api/health`)).json()).service, 'nativewatch');
});

test('forgot-password answers the same for unknown and known emails', async () => {
  const a = await post(`${srv.url}/api/auth/forgot`, { email: 'nobody@test.example' });
  const b = await post(`${srv.url}/api/auth/forgot`, { email: 'owner@test.example' });
  assert.equal(a.status, 202);
  assert.equal(b.status, 202);
});

test('changing the password signs out other sessions', async () => {
  const login = async () =>
    (await (await fetch(`${srv.url}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ir96': '1', 'x-client': 'native' }, body: JSON.stringify({ email: 'owner@test.example', password: 'Correct-Horse-9' }) })).json()).sessionToken;
  const t1 = await login();
  const t2 = await login();
  const r = await fetch(`${srv.url}/api/auth/password`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ir96': '1', authorization: `Bearer ${t1}` }, body: JSON.stringify({ current: 'Correct-Horse-9', next: 'Another-Horse-77' }) });
  assert.equal(r.status, 200);
  const me = (t) => fetch(`${srv.url}/api/auth/me`, { headers: { authorization: `Bearer ${t}` } }).then((x) => x.json());
  assert.ok((await me(t1)).user);
  assert.equal((await me(t2)).user, null);
});
