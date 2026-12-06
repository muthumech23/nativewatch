import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Start the real server on a free port with a scratch data folder. Returns { url, stop }. */
export async function startServer(extraEnv = {}) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const proc = spawn(process.execPath, ['server/index.js'], {
    env: {
      PATH: process.env.PATH,
      PORT: String(port),
      DATA_DIR: mkdtempSync(path.join(tmpdir(), 'nw-')),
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
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) return { url, stop: () => proc.kill() };
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  proc.kill();
  throw new Error('server did not start:\n' + log);
}

export const post = (url, body) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ir96': '1' }, body: JSON.stringify(body) });
