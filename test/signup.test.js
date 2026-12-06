import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, post } from './helpers.js';

let srv;
before(async () => {
  srv = await startServer();
});
after(() => srv?.stop());

test('signup without accepting the terms is rejected', async () => {
  const r = await post(`${srv.url}/api/auth/signup`, { name: 'Sam', email: 'sam@test.example' });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Terms of Use/);
});

test('signup with the terms accepted succeeds', async () => {
  const r = await post(`${srv.url}/api/auth/signup`, { name: 'Sam', email: 'sam@test.example', acceptedTerms: true, termsVersion: 'test' });
  assert.equal(r.status, 202);
});
