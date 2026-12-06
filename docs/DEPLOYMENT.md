> **Status (2026-12-06):** partly out of date. The current behaviour is in [README.md](../README.md); the roadmap is in [SPEC_AND_PLAN.md](SPEC_AND_PLAN.md). Docs are refreshed phase by phase.

# Deployment Guide — Bioglow NativeWatch

Written for: the person or team who puts the app on a server and looks after it.

---

## 1. What you are deploying

One Node.js process does everything:

- Serves the built front end (`dist/index.html`, one file) for every non-API URL.
- Serves the API under `/api/*` (Express 5): scan proxy, accounts, Pl@ntNet keys, audit log, email outbox.
- Stores data in one **SQLite** file under `DATA_DIR` (`ir96.sqlite`, plus WAL files while running).
- Makes outbound calls to **Pl@ntNet** (`my-api.plantnet.org`) and, optionally, to your **SMTP** server.

There is no database server, no queue, and no separate front-end host.

```
Phone browser ──HTTPS──► reverse proxy ──► Node (server/index.js, port 8787)
                                             ├─ dist/index.html  (UI)
                                             ├─ /api/*           (API)
                                             ├─ data/ir96.sqlite (state)
                                             ├──► Pl@ntNet API
                                             └──► SMTP server (optional)
```

## 2. Requirements

| Item | Requirement |
|---|---|
| Runtime | Node.js **22.13 or newer** (uses built-in `node:sqlite`). Verified on Node v26.1.0. |
| Build machine | Node + npm, same version range. Can be your laptop or CI. |
| Disk | Persistent disk for `DATA_DIR`. Do not use an ephemeral container filesystem without a volume. |
| TLS | **Required.** Phone cameras only work in a secure context, and the session cookie is marked `Secure` on HTTPS. |
| Domain | A public hostname, such as `scanner.your-org.example`. Set it as `APP_URL`. |
| Reverse proxy | Strongly recommended (Caddy, nginx, or your host's load balancer). Exactly **one** proxy hop; see section 5. |
| SMTP | Optional but recommended. Without it, application and setup emails are printed to the server log. |
| Pl@ntNet API key | Optional at deploy time. Add it later in the admin console. |

## 3. Configuration

All settings are environment variables. Copy `.env.example` to `.env` on the server for local-style runs, or set them in your host's secret/environment settings. **Never commit `.env`** (it is in `.gitignore`).

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `NODE_ENV` | Yes in production | — | Set to `production`. Makes the server refuse to start without `KEY_ENCRYPTION_SECRET`, and marks cookies `Secure`. |
| `PORT` | No | `8787` | Port Node listens on. Keep it on localhost behind the proxy. |
| `APP_URL` | **Yes** | `http://localhost:8787` | Public URL, for example `https://scanner.your-org.example`. Used in email links and cookie security. |
| `KEY_ENCRYPTION_SECRET` | **Yes** | — | 32+ random characters. Encrypts stored Pl@ntNet keys. Generate with `openssl rand -hex 32`. **Never change it after keys are saved**; they cannot be decrypted again. |
| `OWNER_EMAIL` | **Yes** | a hardcoded default (see review) | Address of the owner account. Always an admin. Set it explicitly. |
| `ADMIN_EMAILS` | No | — | Comma-separated emails with admin access. Anyone who signs in with one of these sees the Admin page. Restart after changing. |
| `OWNER_NAME` | No | `NativeWatch Owner` | Display name for the owner. |
| `OWNER_PASSWORD` | No | — | Sets the owner password on first boot without an email step. **Remove it once the owner is active.** |
| `DATA_DIR` | No | `./data` | Folder for the SQLite database. Use an absolute path on persistent storage, e.g. `/var/lib/ir96/data`. |
| `DIST_DIR` | No | `./dist` | Folder with the built front end. |
| `PLANTNET_API_KEY` | No | — | Fallback Pl@ntNet key, used only when no admin-managed key is active. Server-side only. |
| `SMTP_HOST` | Recommended | — | SMTP server. Leave empty to print emails to the log instead. |
| `SMTP_PORT` | No | `587` | `465` uses implicit TLS; other ports use STARTTLS. |
| `SMTP_SECURE` | No | auto | `true` forces implicit TLS. Automatically `true` on port 465. |
| `SMTP_USER` / `SMTP_PASS` | If your SMTP needs login | — | Credentials. For Gmail, use an App Password, not the account password. |
| `MAIL_FROM` | No | `SMTP_USER` | From address, for example `Bioglow NativeWatch <no-reply@your-org.example>`. |

Do **not** set `VITE_PLANTNET_API_KEY` for production builds. Anything prefixed `VITE_` is bundled into the public front end.

### Example production `.env`

```bash
NODE_ENV=production
PORT=8787
APP_URL=https://scanner.your-org.example
DATA_DIR=/var/lib/ir96/data

OWNER_EMAIL=owner@your-org.example
OWNER_NAME=NativeWatch Owner

KEY_ENCRYPTION_SECRET=replace-with-output-of-openssl-rand-hex-32

SMTP_HOST=smtp.your-provider.example
SMTP_PORT=465
SMTP_USER=no-reply@your-org.example
SMTP_PASS=replace-me
MAIL_FROM="Bioglow NativeWatch <no-reply@your-org.example>"
```

Protect the file: `chmod 600 .env` and owned by the service user.

## 4. Build and run

### 4.1 Build

On the build machine (or the server itself):

```bash
npm ci                 # exact versions from package-lock.json
npm run build          # type-check + produce dist/index.html
```

The build must finish with no errors. `dist/` is a build output and is not committed.

### 4.2 Start

Node does not read `.env` by itself under `npm start`, so load it explicitly:

```bash
NODE_ENV=production node --env-file=.env server/index.js
```

Or export the variables from your service manager and run `node server/index.js`.

On first start the log shows the owner status (see section 6). The server then prints:

```
NativeWatch server on https://scanner.your-org.example (port 8787) — email via SMTP
```

### 4.3 Run as a service (systemd example)

Create `/etc/systemd/system/ir96.service`:

```ini
[Unit]
Description=Bioglow NativeWatch
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=ir96
WorkingDirectory=/opt/ir96
EnvironmentFile=/etc/ir96/ir96.env
ExecStart=/usr/bin/node server/index.js
Restart=on-failure
RestartSec=5

# Hardening
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/ir96
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

Here `/etc/ir96/ir96.env` holds the variables from section 3, one `KEY=value` per line with no `export`. Values containing spaces can be wrapped in double quotes, as `MAIL_FROM` is in the example. Then:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now ir96
journalctl -u ir96 -f          # follow logs; the owner setup link appears here if email is not set up
```

Check that `ReadWritePaths` matches your `DATA_DIR`.

## 5. Reverse proxy and HTTPS

Run Node on `localhost:8787` and put a TLS proxy in front. Caddy example (`Caddyfile`):

```
scanner.your-org.example {
    encode gzip
    reverse_proxy 127.0.0.1:8787
    request_body {
        max_size 10MB
    }
}
```

nginx equivalent (essentials only):

```nginx
server {
    listen 443 ssl http2;
    server_name scanner.your-org.example;
    # ssl_certificate / ssl_certificate_key ...

    client_max_body_size 10m;   # photos up to 8 MB are accepted by the server

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;   # overwrite, do not append
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

**Important — one proxy hop only.** The server sets `trust proxy` to `1`, so it believes the *last* `X-Forwarded-For` address added by one proxy. Rate limits (applications, sign-in, scans) use that address. If you put a CDN or a second proxy in front, configure the proxy to set the header correctly, or the rate limits can be bypassed. Tell the team if the topology changes.

Do not expose port 8787 publicly. Open 443 (and 80 only for redirects).

## 6. First-time setup (owner)

1. **Set `OWNER_EMAIL`** to an inbox you control before the first start.
2. Start the server.
3. The owner account is created. Choose one of these paths:
   - **Email link (default):** if SMTP works, the owner receives *"set up your owner account"*. The link is valid for **72 hours** and works once. If SMTP is not set, the link is printed in the server log — read it with `journalctl -u ir96`.
   - **Password from environment:** set `OWNER_PASSWORD` (10+ characters) for the first boot. The server activates the account and logs `activated with OWNER_PASSWORD`. **Remove `OWNER_PASSWORD` from the environment and restart.**
4. Open the setup link (or sign in from the welcome screen after setup), and set the owner password.
5. Test: sign in, open the admin console, confirm the Activity log shows `owner.created` and `auth.password_set`.

If the setup link has expired and the owner has not set a password, restart the server: a new link is generated and sent.

## 7. Post-deploy checks

```bash
curl -s https://scanner.your-org.example/api/health
# {"ok":true,"service":"ir96-scanner"}

curl -s https://scanner.your-org.example/api/config
# {"plantnet":{"active":false,"source":"none"}}  — until a key is added

curl -s -o /dev/null -w "%{http_code}\n" -X POST https://scanner.your-org.example/api/auth/logout
# 403 — the CSRF guard requires the x-ir96 header on state-changing requests
```

Then:

- Open the site on a phone over HTTPS. Allow location and camera. Run an upload scan.
- Sign in as the owner. Add a Pl@ntNet key (*API Keys*). Confirm `/api/config` now shows `"active": true, "source": "admin"`.
- Create an account from a second browser and confirm the setup email arrives (or the log shows the `[mail]` entry).
- Open the owner's **Email log** in the admin console: it should say delivered, not "SMTP isn't configured".

## 8. Data, backups and restore

Everything stateful is in `DATA_DIR`:

| File | Contents |
|---|---|
| `ir96.sqlite` | Accounts (hashed passwords), applications, sessions, tokens, encrypted keys, audit, email outbox |
| `ir96.sqlite-wal`, `ir96.sqlite-shm` | Write-ahead log while the server is running |
| `.dev-encryption-secret` | Only created when `NODE_ENV` is not `production` and no secret is set. Do not use it in production. |

**Backup** (safe while running, because the database uses WAL mode):

```bash
sqlite3 /var/lib/ir96/data/ir96.sqlite ".backup '/var/backups/ir96/ir96-$(date +%F).sqlite'"
```

If `sqlite3` is not installed, stop the service, copy the `data/` folder, and start again.

Back up the **`KEY_ENCRYPTION_SECRET`** separately, in your password manager or secrets store. A backup of the database without the secret cannot decrypt stored Pl@ntNet keys.

Keep at least one daily backup for 30 days and test a restore once: copy the file to a new `DATA_DIR`, start the server, and sign in.

**Restore:** stop the service, replace `ir96.sqlite` (remove the `-wal` and `-shm` files that belong to the old database), restore the same `KEY_ENCRYPTION_SECRET`, and start.

The phone-side data (scans and Field Log) lives in each user's browser and is **not** on the server. Tell field users to export their Field Log regularly.

## 9. Upgrades

```bash
cd /opt/ir96
sudo systemctl stop ir96        # optional: a short pause is safest
# bring in the new code (git pull, or copy the release folder)
npm ci
npm run build
sudo systemctl start ir96
curl -s https://scanner.your-org.example/api/health
```

- The schema is created with `CREATE TABLE IF NOT EXISTS`. There are **no migration scripts**. A future release that changes the schema needs a manual migration; take a backup first.
- Rolling back: restore the previous code, `npm ci && npm run build`, restart. If the database was changed, restore the backup taken before the upgrade.
- Do not change `KEY_ENCRYPTION_SECRET` during an upgrade.

## 10. Security checklist

Before go-live, confirm:

- [ ] `NODE_ENV=production` is set.
- [ ] `KEY_ENCRYPTION_SECRET` is a fresh 32+ character random value, stored in the secrets manager and in a backup.
- [ ] `OWNER_EMAIL` is set explicitly to an address you control (do not rely on the default).
- [ ] (old) `OWNER_PASSWORD` has been removed from the environment after first boot.
- [ ] The site is only reachable over HTTPS; port 8787 is not exposed publicly.
- [ ] The reverse proxy sets `X-Forwarded-For` for exactly one hop (section 5).
- [ ] `.env` is `chmod 600`, owned by the service user, and not in version control.
- [ ] `VITE_PLANTNET_API_KEY` is **not** set at build time.
- [ ] Pl@ntNet keys are added through the admin console, not pasted into a phone.
- [ ] Backups are running and one restore has been tested.
- [ ] The service runs as a non-root user.
- [ ] Logs are retained somewhere you can read them (setup links and email fallbacks appear there).

Known security and operations issues found in review are listed in [REVIEW.md](REVIEW.md). Read them before go-live, especially the items on password recovery and the owner default email.

## 11. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Process exits: `KEY_ENCRYPTION_SECRET (32+ characters) must be set in production.` | Secret missing or shorter than 32 characters. Set it. |
| Process exits: `OWNER_PASSWORD: Password must be at least 10 characters.` | Set a password of 10–200 characters, or remove the variable. |
| Site loads but scans say *demo result* | No active key. Add one in the admin console; check `/api/config`. |
| Scans fail with *Pl@ntNet unreachable* on the server | Outbound HTTPS to `my-api.plantnet.org` is blocked. Allow egress on 443. |
| Scans fall back to demo after a config change; log shows `could not decrypt active key` | `KEY_ENCRYPTION_SECRET` changed. Restore the original value. If it is lost, delete the stored keys in the admin console and add them again. |
| Emails not arriving | Check the admin console **Notifications** list (delivery error text), the SMTP settings, and for Gmail that an App Password is used. |
| Owner setup link expired | Restart the service to send a new one, or check the log for the current link. |
| Camera does not start on the phone | The page is not served over HTTPS. Fix the certificate or proxy. |
| `Too many attempts` / `Too many applications` | Rate limits are in memory and reset on restart. The limits are per client address; check the proxy setup (section 5). |
| `EADDRINUSE` on start | Another process holds the port. Change `PORT` and the proxy target. |

## 12. Rollback to the previous build

1. Stop the service.
2. Put back the previous release folder (or `git checkout <previous-tag>`).
3. `npm ci && npm run build`.
4. If the database changed in an incompatible way, restore the backup taken before the upgrade.
5. Start the service and run the post-deploy checks (section 7).
