import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { startServer } from './helpers.js';

// A slow fake Pl@ntNet (so simultaneous scans overlap) that can be told to fail.
let fake, srv;
let upstreamStatus = 200;
before(async () => {
  fake = createServer((_req, res) => {
    setTimeout(() => {
      res.statusCode = upstreamStatus;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(upstreamStatus === 200 ? { results: [{ score: 0.9, species: { scientificNameWithoutAuthor: 'Rhamnus cathartica' } }] } : { message: 'down' }));
    }, 100);
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  srv = await startServer({
    PLANTNET_API_KEY: 'test-key',
    PLANTNET_TEST_ENDPOINT: `http://127.0.0.1:${fake.address().port}`,
    GUEST_SCANS_PER_DAY: '3',
    PLANTNET_DAILY_LIMIT: '50',
    PLANTNET_GUEST_SHARE: '50',
  });
});
after(() => {
  srv?.stop();
  fake?.close();
});

const scan = (device) =>
  fetch(`${srv.url}/api/identify`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-ir96': '1', 'x-device-id': device }, body: Buffer.from('fakejpeg') });
const remaining = async (device) => (await (await fetch(`${srv.url}/api/config`, { headers: { 'x-device-id': device } })).json()).guest.remaining;

test('simultaneous scans cannot go past the daily allowance', async () => {
  const statuses = (await Promise.all(Array.from({ length: 10 }, () => scan('burst')))).map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 200).length, 3, statuses.join(','));
  assert.equal(statuses.filter((s) => s === 429).length, 7);
});

test('a scan Pl@ntNet fails to answer does not use up the allowance', async () => {
  upstreamStatus = 503;
  assert.equal((await scan('unlucky')).status, 502);
  upstreamStatus = 200;
  assert.equal(await remaining('unlucky'), 3);
  assert.equal((await scan('unlucky')).status, 200);
  assert.equal(await remaining('unlucky'), 2);
});
