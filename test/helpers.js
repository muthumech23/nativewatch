import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const JWT_SECRET = 'test-jwt-secret-test-jwt-secret-1234';
const PG_ENV = { ...process.env, LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

const stableId = (email) => {
  const h = createHash('sha256').update(email).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

/** A Supabase-style access token, signed with the test secret. */
export function mintToken(supabaseUrl, { email, id = stableId(email), name, sessionId = randomUUID() }) {
  const body = { iss: `${supabaseUrl}/auth/v1`, aud: 'authenticated', sub: id, email, session_id: sessionId, user_metadata: name ? { name } : {}, exp: Math.floor(Date.now() / 1000) + 3600 };
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(body)}`;
  return { token: `${head}.${createHmac('sha256', JWT_SECRET).update(head).digest('base64url')}`, id, sessionId };
}

/** A throwaway local Postgres, so tests need no Supabase project. */
export async function startPostgres() {
  const dir = mkdtempSync(path.join(tmpdir(), 'nw-pg-'));
  const port = 30000 + Math.floor(Math.random() * 20000);
  const init = spawnSync('initdb', ['-D', dir, '-U', 'nw', '--auth=trust', '-E', 'UTF8'], { encoding: 'utf8', env: PG_ENV });
  if (init.status !== 0) throw new Error(`initdb failed: ${init.stderr}`);
  const start = spawnSync('pg_ctl', ['-D', dir, '-o', `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off`, '-w', '-l', path.join(dir, 'log.txt'), 'start'], { encoding: 'utf8', env: PG_ENV });
  if (start.status !== 0) throw new Error(`pg_ctl failed: ${start.stderr}`);
  spawnSync('createdb', ['-h', '127.0.0.1', '-p', String(port), '-U', 'nw', 'nwtest'], { env: PG_ENV });
  return {
    url: `postgres://nw@127.0.0.1:${port}/nwtest`,
    stop: () => {
      spawnSync('pg_ctl', ['-D', dir, '-m', 'immediate', 'stop'], { env: PG_ENV });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** A tiny fake of the parts of Supabase Auth the server calls (admin users, password sign-in, recover). */
export async function startFakeAuth(port = 0) {
  const users = new Map();
  const calls = [];
  const srv = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      const url = new URL(req.url, 'http://x');
      calls.push(`${req.method} ${url.pathname}`);
      res.setHeader('content-type', 'application/json');
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-headers', '*');
      res.setHeader('access-control-allow-methods', '*');
      const send = (code, o) => {
        res.statusCode = code;
        res.end(JSON.stringify(o));
      };
      if (req.method === 'OPTIONS') return send(204, {});
      if (url.pathname === '/auth/v1/settings') return send(200, { external: { email: true, google: true, apple: false } });
      if (req.method === 'GET' && url.pathname === '/auth/v1/user') {
        const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
        try {
          const c = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString());
          return send(200, { id: c.sub, email: c.email, aud: 'authenticated', role: 'authenticated', user_metadata: c.user_metadata ?? {}, app_metadata: {}, created_at: new Date().toISOString() });
        } catch {
          return send(401, { error: 'bad token' });
        }
      }
      if (req.method === 'POST' && url.pathname === '/auth/v1/signup') {
        const u = { id: stableId(body.email), email: body.email, password: body.password };
        users.set(u.id, u);
        const { token } = mintToken(fakeUrl.value, { email: u.email, id: u.id, name: body.data?.name });
        return send(200, { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: u.id, email: u.email, aud: 'authenticated', user_metadata: body.data ?? {} } });
      }
      if (req.method === 'POST' && url.pathname === '/auth/v1/admin/users') {
        const u = { id: randomUUID(), email: body.email, password: body.password, verified: body.email_confirm === true };
        users.set(u.id, u);
        return send(200, { id: u.id, email: u.email });
      }
      const m = /^\/auth\/v1\/admin\/users\/([^/]+)$/.exec(url.pathname);
      if (m && req.method === 'GET') {
        const u = users.get(m[1]);
        if (!u) return send(404, { code: 404, msg: 'User not found' });
        return send(200, { id: u.id, email: u.email, aud: 'authenticated', email_confirmed_at: u.verified ? new Date().toISOString() : null, user_metadata: {}, app_metadata: {} });
      }
      if (m && req.method === 'PUT') {
        const u = users.get(m[1]);
        if (u && body.password) u.password = body.password;
        return send(200, { id: m[1] });
      }
      if (m && req.method === 'DELETE') {
        users.delete(m[1]);
        return send(200, {});
      }
      if (url.pathname === '/auth/v1/token') {
        const u = [...users.values()].find((x) => x.email === body.email && x.password === body.password);
        if (!u) return send(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        const { token } = mintToken(fakeUrl.value, { email: u.email, id: u.id });
        return send(200, { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: { id: u.id, email: u.email } });
      }
      if (url.pathname === '/auth/v1/recover') return send(200, {});
      send(404, { error: 'not found' });
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  const fakeUrl = { value: `http://127.0.0.1:${srv.address().port}` };
  return { url: fakeUrl.value, users, calls, stop: () => srv.close() };
}

/** Start the real server on a free port with a scratch Postgres and a fake Supabase Auth. */
export async function startServer(extraEnv = {}) {
  const pg = await startPostgres();
  const auth = await startFakeAuth();
  const port = 20000 + Math.floor(Math.random() * 10000);
  const proc = spawn(process.execPath, ['server/index.js'], {
    env: {
      PATH: process.env.PATH,
      PORT: String(port),
      DATA_DIR: mkdtempSync(path.join(tmpdir(), 'nw-')),
      DATABASE_URL: pg.url,
      SUPABASE_URL: auth.url,
      SUPABASE_ANON_KEY: 'anon-test',
      SUPABASE_SERVICE_ROLE_KEY: 'service-test',
      SUPABASE_JWT_SECRET: JWT_SECRET,
      OWNER_EMAIL: 'owner@test.example',
      DIST_DIR: path.resolve('test/no-dist'),
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));
  const url = `http://127.0.0.1:${port}`;
  const stop = () => {
    proc.kill();
    auth.stop();
    setTimeout(pg.stop, 300);
  };
  for (let i = 0; i < 200; i++) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) {
        return {
          url,
          stop,
          auth,
          /**
           * Authorization headers for a signed-in person (the server creates their profile on first use). The person is
           * also registered with the fake Supabase Auth, with a verified email unless `verified: false`.
           */
          as: (email, { verified = true, ...opts } = {}) => {
            const t = mintToken(auth.url, { email, ...opts });
            if (!auth.users.has(t.id)) auth.users.set(t.id, { id: t.id, email, verified });
            return { authorization: `Bearer ${t.token}` };
          },
        };
      }
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  proc.kill();
  auth.stop();
  pg.stop();
  throw new Error('server did not start:\n' + log);
}

export const post = (url, body, headers = {}) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ir96': '1', ...headers }, body: JSON.stringify(body) });
