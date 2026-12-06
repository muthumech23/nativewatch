import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { startServer } from './helpers.js';

let srv, fake;
before(async () => {
  fake = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ results: [{ score: 0.93, species: { scientificNameWithoutAuthor: 'Rhamnus cathartica L.', commonNames: ['Common buckthorn'] } }] }));
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  srv = await startServer({ PLANTNET_API_KEY: 'k', PLANTNET_TEST_ENDPOINT: `http://127.0.0.1:${fake.address().port}` });
});
after(() => {
  srv?.stop();
  fake?.close();
});

const get = (p, headers = {}) => fetch(`${srv.url}${p}`, { headers }).then((r) => r.json());

test('Lake and Cook County lists are served, with native plants and the learning fields', async () => {
  const lake = await get('/api/registry');
  assert.equal(lake.county, 'lake-il');
  assert.deepEqual(lake.counties.map((c) => c.id), ['lake-il', 'cook-il']);
  assert.equal(lake.invasives.length, 13);
  assert.equal(lake.natives.length, 19);
  const b = lake.invasives.find((s) => s.id === 'rhamnus-cathartica');
  for (const f of ['spread', 'biodiversity']) assert.ok(b[f], f);
  assert.ok(b.cons.length && b.pros.length);
  assert.ok(lake.natives.find((n) => n.id === 'echinacea-purpurea').maintenance);

  const cook = await get('/api/registry?county=cook-il');
  assert.equal(cook.county, 'cook-il');
  assert.equal(cook.invasives.length, 13);
  assert.ok(cook.invasives[0].id.startsWith('cook-il-'));
  assert.equal(cook.counties.find((c) => c.id === 'cook-il').listStatus, 'starter');
  assert.equal((await get('/api/registry?county=nowhere')).county, 'lake-il');
});

async function admin() {
  const auth = srv.as('owner@test.example');
  return (path, method = 'GET', body) =>
    fetch(`${srv.url}${path}`, { method, headers: { 'content-type': 'application/json', 'x-ir96': '1', ...auth }, body: body ? JSON.stringify(body) : undefined });
}

test('an admin can add a species to one county only, with the new fields', async () => {
  const api = await admin();
  const body = { scientificName: 'Cirsium vulgare', commonName: 'Bull Thistle', tier: 2, spread: 'Wind-blown seed.', cons: ['Spiny'], pros: ['Goldfinches eat the seed'], biodiversity: 'Natives feed more insects.', replacements: ['echinacea-purpurea', 'not-real'] };
  const r = await api('/api/admin/species?county=cook-il', 'POST', body);
  assert.equal(r.status, 201);
  const { species } = await r.json();
  assert.equal(species.spread, 'Wind-blown seed.');
  assert.deepEqual(species.replacements, ['echinacea-purpurea']);
  assert.equal((await get('/api/registry?county=cook-il')).invasives.length, 14);
  assert.equal((await get('/api/registry?county=lake-il')).invasives.length, 13);
  assert.equal((await api('/api/admin/species?county=cook-il', 'POST', body)).status, 409);
});

test('an admin can add and change a native plant', async () => {
  const api = await admin();
  const r = await api('/api/admin/natives', 'POST', { scientificName: 'Zizia aurea', commonName: 'Golden Alexanders', form: 'Perennial', sun: 'Full sun', soil: 'Moist', benefits: 'Host plant for black swallowtail.', maintenance: 'Cut back in late winter.' });
  assert.equal(r.status, 201);
  const { native } = await r.json();
  assert.equal(native.id, 'zizia-aurea');
  const u = await api(`/api/admin/natives/${native.id}`, 'PUT', { ...native, maintenance: 'Leave stems over winter.' });
  assert.equal((await u.json()).native.maintenance, 'Leave stems over winter.');
  assert.ok((await get('/api/registry')).natives.some((n) => n.id === 'zizia-aurea'));
});

test('a member scan is checked against the chosen county list and saved with it', async () => {
  const r = await fetch(`${srv.url}/api/identify?county=cook-il&lat=41.9&lng=-87.7`, {
    method: 'POST',
    headers: { 'content-type': 'image/jpeg', 'x-ir96': '1', ...srv.as('owner@test.example') },
    body: Buffer.from('img'),
  });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.saved.registryStatus, 'invasive');
  assert.equal(data.saved.speciesId, 'cook-il-rhamnus-cathartica');
});

test('a species saved as a draft is hidden from the public until approved', async () => {
  const api = await admin();
  const body = { scientificName: 'Pueraria montana', commonName: 'Kudzu', tier: 1, contentStatus: 'draft' };
  const { species } = await (await api('/api/admin/species?county=lake-il', 'POST', body)).json();
  const has = async () => (await get('/api/registry?county=lake-il')).invasives.some((s) => s.scientificName === 'Pueraria montana');
  assert.equal(await has(), false);
  await api(`/api/admin/species/${species.id}`, 'PUT', { ...body, contentStatus: 'approved' });
  assert.equal(await has(), true);
});
