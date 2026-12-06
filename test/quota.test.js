import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { startServer } from './helpers.js';

// A fake Pl@ntNet so the test never uses the real quota.
let fake, fakeUrl, srv;
before(async () => {
  fake = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ results: [{ score: 0.9, species: { scientificNameWithoutAuthor: 'Rhamnus cathartica', commonNames: ['Common buckthorn'] } }] }));
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  fakeUrl = `http://127.0.0.1:${fake.address().port}`;
  srv = await startServer({ PLANTNET_API_KEY: 'test-key', PLANTNET_TEST_ENDPOINT: fakeUrl, GUEST_SCANS_PER_DAY: '3', PLANTNET_DAILY_LIMIT: '5', PLANTNET_GUEST_SHARE: '4' });
});
after(() => {
  srv?.stop();
  fake?.close();
});

const scan = (device) =>
  fetch(`${srv.url}/api/identify`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-ir96': '1', 'x-device-id': device }, body: Buffer.from('fakejpeg') });

test('a guest device gets its daily allowance, then is told to sign in', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await scan('device-A')).status, 200, `scan ${i + 1}`);
  const blocked = await scan('device-A');
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /Daily guest scan limit/);
});

test('another device is counted separately, until the guest share of the app total is used', async () => {
  assert.equal((await scan('device-B')).status, 200); // 4th guest scan in total = guest share 4
  const r = await scan('device-C');
  assert.equal(r.status, 429);
  assert.match((await r.json()).error, /Guest scans are full/);
});

test('security headers are set', async () => {
  const r = await fetch(`${srv.url}/api/health`);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});
