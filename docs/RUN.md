> **Status (2026-12-06):** partly out of date. The current behaviour is in [README.md](../README.md); the roadmap is in [SPEC_AND_PLAN.md](SPEC_AND_PLAN.md). Docs are refreshed phase by phase.

# Run Guide — Bioglow NativeWatch

Written for: developers and field-team members running the app on a laptop for development or testing.

This guide covers running the app locally in three modes:

| Mode | What you get | Use it for |
| --- | --- | --- |
| **A. Static build only** | Scanner, reports, Field Log, Guide. No admin features. Scans use demo results unless a key is pasted in the Guide tab. | Quick look at the UI |
| **B. Dev servers** (`npm run dev` + `npm run dev:server`) | Hot-reloading UI plus the API. Admin features work. | Day-to-day development |
| **C. Production-style server** (`npm run build` + `node --env-file=.env server/index.js`) | One process serves the built UI and the API. | Testing the deployment locally |

For hosting on a server, see [DEPLOYMENT.md](DEPLOYMENT.md).

---

## 1. Prerequisites

- **Node.js 22.13 or newer** (`node -v`). The server uses the built-in `node:sqlite` module. The project was verified on Node v26.1.0 with npm 12.0.1.
- **npm** (ships with Node).
- A modern mobile or desktop browser. Camera features need a secure context: `http://localhost` counts as one, but a plain `http://` LAN address does not.
- Optional: a Pl@ntNet API key from my.plantnet.org. Without one, scans return labelled demo results.

## 2. First-time setup

```bash
cd Scanner
npm ci                 # installs exactly the versions in package-lock.json
```

Use `npm ci`, not `npm install`, so the lockfile is respected.

npm may print a warning that the `fsevents` install script was blocked. This is harmless on macOS for this project and can be ignored.

## 3. Mode A — static build only (no server)

```bash
npm run build          # type-checks, then writes a single file to dist/index.html
npm run preview        # serves the build at http://localhost:4173
```

Or open `dist/index.html` through any static file host. The app runs fully in the browser:

- The Guide tab shows **Pl@ntNet Connection: OFFLINE DEMO MODE** unless a key is pasted.
- The welcome screen shows **ACCOUNTS UNAVAILABLE**, because there is no API to talk to. Continue as a guest.

## 4. Mode B — development servers

Open two terminals in the project folder.

**Terminal 1 — API server (port 8787):**

```bash
npm run dev:server
```

This runs `node --watch server/index.js`, so the server restarts when you edit files in `server/`.

**Terminal 2 — UI (Vite, port 5173):**

```bash
npm run dev
```

Open http://localhost:5173. Vite forwards every `/api/...` request to `http://localhost:8787` (see `vite.config.ts`).

### Environment in development

`dev:server` does **not** read `.env` automatically. Choose one of these:

- Export variables in the shell before starting:

  ```bash
  export KEY_ENCRYPTION_SECRET=$(openssl rand -hex 32)
  export DATA_DIR=./data
  npm run dev:server
  ```
- Or start the server directly with a file:

  ```bash
  node --watch --env-file-if-exists=.env server/index.js
  ```

  `--env-file-if-exists` is available on Node 22.9+.

If `KEY_ENCRYPTION_SECRET` is not set outside production, the server generates a development secret and saves it to `data/.dev-encryption-secret`. You will see a warning in the log. That is fine for development, but **do not reuse dev data in production** — stored API keys are encrypted with this secret.

### What happens on first start

1. The server creates `data/ir96.sqlite` (and the `data/` folder) if they don't exist.
2. It creates the owner account for `OWNER_EMAIL`.
3. Because SMTP is usually not configured in development, the owner **setup link is printed to the terminal**, like this:

   ```
   [owner] Setup link for <OWNER_EMAIL>:
     http://localhost:8787/?invite=...
   ```

   Open that link in the browser within 72 hours to set the owner password. Note that the link opens on port 8787. You can use it directly, or change the port to 5173 — both work.

Emails that would have been sent are printed to the terminal as `[mail:console]` blocks.

## 5. Mode C — production-style local run

```bash
cp .env.example .env                 # then edit .env (see below)
npm run build                        # builds dist/index.html — the server serves it
node --env-file=.env server/index.js
```

Open the `APP_URL` you set (default `http://localhost:8787`).

Minimum `.env` for local testing:

```bash
PORT=8787
APP_URL=http://localhost:8787
OWNER_EMAIL=you@example.com           # the owner's address — use a real inbox you control
OWNER_NAME=NativeWatch Owner
KEY_ENCRYPTION_SECRET=<output of: openssl rand -hex 32>
DATA_DIR=./data
# Leave SMTP_* empty to print emails to the terminal instead of sending them.
```

Setting `NODE_ENV=production` makes the server refuse to start without a proper `KEY_ENCRYPTION_SECRET`. To test that behaviour locally:

```bash
NODE_ENV=production node --env-file=.env server/index.js
```

> `npm start` runs `NODE_ENV=production node server/index.js` **without** loading `.env`. Export your variables first, or use the `node --env-file=.env` form above.

## 6. Verify the install

With the server running:

```bash
curl http://localhost:8787/api/health
# {"ok":true,"service":"ir96-scanner"}

curl http://localhost:8787/api/config
# {"plantnet":{"active":false,"source":"none"}}   <- no key configured yet
```

Quality checks:

```bash
npm run build      # TypeScript check + production bundle — must finish without errors
npm run lint       # oxlint — currently 2 warnings, 0 errors
node --check server/index.js   # syntax check for the server (repeat for other server/*.js files)
```

There is **no automated test suite** yet. Testing is manual; see the checklist below.

## 7. Manual test checklist

1. **Scanner** — tap *Upload Photo* with a plant photo. Expect a result card and a Lake County registry check. Without a key, the result is labelled *demo*.
2. **Field test specimens** — tap one of the four specimens (Common Buckthorn, Garlic Mustard, Purple Loosestrife — all invasive — and Purple Coneflower, a native control). These always show reference results.
3. **Report** — from a result, open the EDDMapS sheet, fill it in, submit. The receipt should appear in **Field Log**.
4. **Field Log** — export JSON and CSV; clear the log.
5. **Guide** — expand a registry species; confirm the Pl@ntNet status panel.
6. **Admin** (requires running server):
   - Sign in as the owner using the setup link from the terminal.
   - In a second browser, tap **Create Account** with an email. Check the terminal for the `[mail:console]` output and open the printed setup link.
   - To test admin access, put that email in `ADMIN_EMAILS` in `.env`, restart the server, and sign in. The **Admin** item appears in the menu.
   - Add a test Pl@ntNet key under *API Keys* and confirm the Guide tab changes to **ADMIN-MANAGED KEY**.
7. **Phone width** — check the layout at 375 px width in browser dev tools.

## 8. Resetting local data

Stop the server, then delete the data folder:

```bash
rm -rf data
```

This removes all accounts, applications, stored API keys and the audit log. The next start recreates the owner account and prints a new setup link.

Phone-side data (scans and Field Log) lives in the browser's `localStorage`. Clear it from the browser's site settings, or use *Clear* in the Field Log tab.

## 9. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `KEY_ENCRYPTION_SECRET (32+ characters) must be set in production.` | You started with `NODE_ENV=production` and no secret. Set one (`openssl rand -hex 32`). |
| Welcome screen says *ACCOUNTS UNAVAILABLE* | The UI can't reach `/api/health`. Run `npm run dev:server` (dev) or start the server (prod). |
| Guide shows *OFFLINE DEMO MODE* after you added a key | Check the key is **active** in the admin console. Check `curl /api/config`. |
| `[api]` errors in the log after you changed `.env` | The encryption secret changed. Stored keys can no longer be decrypted. Restore the old secret, or delete the key in the admin console and add it again. |
| Camera does not start | Use `localhost`, or HTTPS. Use *Take Photo* as a fallback. |
| `Too many attempts. Wait 15 minutes.` | Login rate limit (10 tries per 15 minutes per IP and email). Wait, or restart the server to clear the in-memory counters. |
| `Too many scans — wait a minute.` | Identify rate limit (20 per minute per IP). |
| Port 8787 already in use | Change `PORT` in `.env`. If you change it, change the proxy target in `vite.config.ts` too. |
| Setup link does not work | Links expire after 72 hours and can be used once. Ask the owner to resend (applicants) or restart the owner setup by deleting `data/` in development. |
