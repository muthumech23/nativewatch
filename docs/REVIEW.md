> **Status (2026-12-06):** partly out of date. The current behaviour is in [README.md](../README.md); the roadmap is in [SPEC_AND_PLAN.md](SPEC_AND_PLAN.md). Docs are refreshed phase by phase.

# Project Review — IR96 Invasive Plant Scanner

Review date: 2026-11-14. Scope: all source, server, configuration and docs in the project folder.

## Summary

The project is in good shape for a field pilot. It builds, lints with only two warnings, and the server starts and enforces its basic guards. The security basics are sound: scrypt password hashing, AES-256-GCM encryption for stored keys, hashed session and invite tokens, HttpOnly and SameSite=Strict cookies, a CSRF header check, rate limits, and keys that never reach the phone when the server is used.

Three issues should be fixed before the tool is used for real EDDMapS reporting or opened to outside admins:

1. Demo (fake) identifications can be filed as EDDMapS reports.
2. Active admins and the owner have no working password-reset path.
3. The owner account defaults to a hardcoded personal address.

## What was checked

| Check | Result |
|---|---|
| `npm ci` (lockfile) | OK — 168 packages, 0 vulnerabilities reported by npm |
| `npm run build` (tsc + vite singlefile) | OK — `dist/index.html` 359 kB (107 kB gzip) |
| `npm run lint` (oxlint) | 2 warnings, 0 errors (below) |
| `node --check server/*.js` | OK |
| Server boot with scratch `DATA_DIR` | OK — creates DB, owner account, prints setup link |
| `GET /api/health`, `/api/config`, SPA fallback, unknown `/api` route | As designed |
| `POST /api/auth/logout` without `x-ir96` header | 403 (CSRF guard works) |
| `POST /api/identify` with no key | 503 |
| Owner-only route when anonymous | 401/403 |
| Automated tests | **None exist** |
| Git repository | **Not a git repo** |

Lint warnings:

- `src/components/WorkflowGuide.tsx:13` — the file exports a constant alongside a component, which breaks fast refresh. Cosmetic.
- `src/App.tsx:58` — `locate()` is called from an effect and sets state synchronously. Harmless here, but it is the pattern the linter flags.

## Findings

Severity: **High** = fix before field use with real reports; **Medium** = fix before wider rollout; **Low** = hygiene.

### High

**H1. Demo results can be submitted to EDDMapS.**
Demo scores are generated in the range 0.62–0.94 (`src/services/plantnetService.ts:110-120`). The report gate only checks `confidence >= 0.75` and `registry.status === 'invasive'` (`src/components/DiagnosticReport.tsx:85`). A demo result that happens to score 75% or higher on an invasive species therefore unlocks **Submit EDDMapS Report**. The receipt is labelled `(DEMO)`, but submission is not blocked.
*Failure scenario:* a volunteer without a key scans a photo of a shrub; the demo returns Common Buckthorn at 81%; the report is logged and exported as a sighting.
*Fix:* in `canReport`, require `scan.identify.mode === 'live'`. Show a message such as "Demo result — a live identification is needed to report".

**H2. No working password recovery.**
- An active admin who forgets their password has no path back. `resend-invite` only works for status `invited` (`server/index.js:274`), and the admin portal text tells users to ask the owner to resend a setup link (`src/components/AdminPortal.tsx`, "Forgot your password?").
- The owner account has the same gap. `bootstrapOwner` only issues a setup link when there is **no** password (`server/index.js:384-415`). If the owner forgets the password, the only way back is to edit the database by hand.
*Fix:* add an owner-initiated "send password reset" endpoint for any non-disabled user (reusing `createSetupToken`), and an owner-only CLI command for the owner account. Update the portal text to match.

**H3. The owner account defaults to a hardcoded personal address.**
`server/config.js:33` falls back to a specific Gmail address when `OWNER_EMAIL` is unset. `.env.example` (lines 6, 19, 21) and `README.md:19` show the same address as real values. On first boot the server creates the owner account for that address, and every admin application and setup link goes there. Whoever controls that inbox can set the owner password and take over the account.
*Fix:* remove the default (fail fast when `OWNER_EMAIL` is missing in production), and replace the example values with placeholders such as `owner@your-org.example`.

### Medium

**M1. Owner and invite tokens are written to the log in plaintext.**
`bootstrapOwner` prints the one-time setup link to stdout (`server/index.js:413`), and the mailer prints the full email body when SMTP is off (`server/mailer.js:28`). Anyone who can read the logs can set the owner password before the real owner does. The DEPLOYMENT guide tells operators to read the log for the link, so this is a documented trade-off; restrict log access, or print only the first few characters and point to the outbox in the admin console.

**M2. Browser-side Pl@ntNet key is exposed.**
The "Paste Pl@ntNet API key" option (`src/components/GuideView.tsx:126`) stores the key in `localStorage`, and the browser sends it in the request URL (`src/services/plantnetService.ts:83`). Any script running on the page, and anyone with the phone, can read it; the URL form can also end up in proxy and server logs. The server-managed path avoids both problems.
*Fix:* remove the paste option from the public app, or label it clearly as a personal-use key for the device owner only.

**M3. Pl@ntNet server errors are hidden behind demo results.**
If the server proxy receives an error from Pl@ntNet (HTTP 429 quota exhaustion, 403 invalid key, 5xx), `identifyPlant` catches it and returns a demo result (`src/services/plantnetService.ts:157`). A volunteer will see scans succeed, and only the small label says "offline demo result". Quota or key problems should surface to the admins as an error, not a silent fallback.
*Fix:* treat server-reported errors other than "no plant found" as errors shown to the user, and have the admin console show a warning when the last identify call failed.

**M4. Admin console and applications leak account existence.**
`POST /api/admin/apply` returns different messages for "already has an admin account" and "already pending" (`server/index.js:166-168`). Anyone can use it to learn which emails are admins. The rate limit (5 per hour per IP) slows this but does not prevent it.
*Fix:* return the same generic response for all cases and handle duplicates in the owner's queue.

**M5. Security headers are missing.**
No `helmet` or equivalent is used. The app has no Content-Security-Policy, no `frame-ancestors` (clickjacking protection for the admin console), and no HSTS. The SameSite=Strict cookie reduces the clickjacking risk but does not remove it.
*Fix:* add `helmet` with a CSP that allows `self`, `fonts.googleapis.com` and `fonts.gstatic.com`, `frame-ancestors 'none'`, and HSTS when behind HTTPS.

**M6. Changing a password does not sign out other sessions.**
`POST /api/auth/password` updates the hash (`server/index.js:225`) but leaves existing sessions valid for up to 14 days. A stolen session stays usable after the owner changes the password.
*Fix:* delete all sessions for the user except the current one when the password changes.

**M7. `npm start` and `dev:server` do not load `.env`.**
`package.json` runs `node server/index.js` without `--env-file`. The README and DEPLOYMENT guide now say to load `.env` explicitly, but a plain `npm start` will start with no `KEY_ENCRYPTION_SECRET`, no `OWNER_EMAIL`, and the default `DATA_DIR`. In production this fails loudly (good), but in development it silently uses the wrong database location.
*Fix:* change the scripts to `node --env-file-if-exists=.env server/index.js` (Node 22.9+, within the engines requirement of 22.13).

**M8. No automated tests and no git history.**
There are no tests for the security-sensitive paths (login, setup links, key encryption round-trip, CSRF guard, owner-only routes). The folder is not a git repository, so there is no release history for rollback. The `.gitignore` is ready for one.
*Fix:* `git init` and commit before deployment; add a small API test suite using Node's built-in test runner against the Express app.

### Low

**L1. In-memory rate limiter never removes old entries.** `server/security.js:49-62` keeps one map entry per IP and key forever. Memory grows slowly under many distinct clients. Add a periodic sweep.

**L2. Applicant IP addresses and reasons are kept indefinitely.** `applications.ip` (`server/db.js`) and the reason text are never purged. Decide a retention period and document it.

**L3. Observer names and GPS locations are stored on the device.** This is expected for field reports, but the privacy notice (if one is published) should say that scans and the Field Log live in browser storage and are cleared with site data.

**L4. Google Fonts load from a third party on first visit.** Acceptable for this app; mention it if the field team has strict data policies.

**L5. Lint warnings** — see the lint section above. Neither affects behaviour.

**L6. `REPORT_THRESHOLD` (0.75) is a hard-coded constant** (`src/components/DiagnosticReport.tsx:9`). Make sure the field team agrees with the value; it is also the reason H1 matters.

**L7. Duplicated Pl@ntNet endpoint constant.** It is defined in both `server/index.js:22` and `src/services/plantnetService.ts:19`. Low risk; keep them in sync or share one module.

## Positive observations

- Passwords use scrypt with a per-user salt; comparisons use `timingSafeEqual`.
- Stored API keys are encrypted with AES-256-GCM and the IV and auth tag are stored per key. The admin API returns only the last four characters.
- Session and invite tokens are random 32-byte values; only SHA-256 hashes are stored.
- Login is rate-limited per IP and email. Applications have a honeypot field and a rate limit.
- Owner-only and admin-only routes are checked centrally, and `/api/*` never falls through to the front end.
- The audit log records sign-ins, key changes, application decisions and removals.
- The front end never receives the server Pl@ntNet key.
- The build is a single file with no runtime CDN dependency except Google Fonts.

## Recommended order of work

1. **H1** — gate reports on live identifications (small change, high value).
2. **H3** — remove the hardcoded owner default and the personal example values (small change).
3. **H2** — add owner-initiated password reset (medium change; decide the owner's recovery path first).
4. **M7** and **M1** — fix the scripts and the logging before the first deployment.
5. **M5** and **M6** — headers and session revocation before the admin console is opened to outside admins.
6. **M2** and **M3** — decide the policy for browser-side keys and error visibility.
7. **M8** — `git init`, commit, add tests for the security paths.
8. Low items as time allows.

These are recommendations only. No application code was changed during this review. The only changes are the new documents in `docs/`, the installed `node_modules/`, and the build output in `dist/`. The test server was run against a scratch data folder outside the project and has been stopped.
