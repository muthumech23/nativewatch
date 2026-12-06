# Bioglow NativeWatch — Lake County, IL

*Know your plants. Protect what's native.*

A Bioglow biodiversity app (web, mobile-first) that supports native plants in the local community. Anyone can photograph a
plant, identify it with Pl@ntNet, and check it against the community's Lake County invasive plant list. Signed-in members'
scans are saved and checked on the server. Currently serving Lake County, Illinois only.

React + TypeScript + Tailwind front end, Express + SQLite server.

The app name, slogan, mission and service area live in `shared/brand.json` (used by both the app and the server's emails).

## Run
    npm install
    npm run dev        # local dev
    npm run build      # single-file build in dist/index.html

## Run with the server (admin features + Pl@ntNet proxy)
    cp .env.example .env      # fill in values (see comments)
    npm run build
    npm start        # loads .env automatically
Then open APP_URL. For development: `npm run dev:server` in one terminal and `npm run dev` in another
(Vite proxies /api to port 8787). Requires Node 22.13+. Data lives in `DATA_DIR` (SQLite) — keep it on
persistent storage and back it up.

## Who can do what
| | Guest (no account) | Member (signed in) | Admin / owner |
|---|---|---|---|
| Home, Guide, invasive list, About, Contact | ✓ | ✓ | ✓ |
| Scan and identify a plant, see native replacements | ✓ (10 live scans per hour per network) | ✓ | ✓ |
| Scans saved to account (server-checked against the list) | — | ✓ | ✓ |
| Field Log, exports, EDDMapS report sheet | — | ✓ | ✓ |
| Manage the invasive list, view community scans, API keys, activity | — | — | ✓ |

The app opens on **Home**; nobody is asked to sign in until they open a members-only feature or tap **Sign in**.
EDDMapS reports also need a **live** Pl@ntNet identification (demo and test-specimen results can't be reported).

## Invasive plant list
- Stored in SQLite (`invasive_species`). On first start the server seeds it from `shared/lake-county-registry.json`.
- Admins add, edit, pause or remove species in **Admin → Plants**. Paused species keep their details but scans aren't checked against them.
- The app loads the live list from `GET /api/registry` and falls back to the bundled JSON when the server is unreachable.
- Native replacement plants are fixed in `shared/lake-county-registry.json`; admins choose from them per species.

## Saved scans
- When a signed-in person scans, the server calls Pl@ntNet, checks the top match against the active list, and stores the
  species, confidence, list status and location in `scans`. Photos are not stored. Guest scans are not stored.
- Members see their total in the Field Log (`GET /api/scans`). Admins see the latest 100 in **Admin → Scans** (`GET /api/admin/scans`).

## Accounts and admin access
- **Sign in** — from the top bar, the menu, or any locked feature. Create Account emails a 72-hour setup link; the link sets
  the password and signs the person in.
- **Owner** — `OWNER_EMAIL` (required in production) is the owner account. On boot the server emails a one-time setup
  link to that address (also printed in the log), or uses `OWNER_PASSWORD` once if set.
- **Admins** — set in `.env` with `ADMIN_EMAILS` (comma-separated). Anyone who signs in with a listed address gets the
  Admin page; everyone else doesn't see it. Restart the server after changing the list.
- **Admin page** — manage the invasive list and review community scans; manage Pl@ntNet API keys: add (encrypted at rest with AES-256-GCM), activate, deactivate, delete, and
  see usage and an activity log. Keys are never sent back in full.
- The scanner sends photos to `/api/identify`; the server adds the active key, so phones never see it.

## Without the server
The static build still works (scanner and guide, with the bundled list) in offline demo mode; accounts, saved scans and the Field Log need the server. A key can be pasted in
the Guide tab, or baked in with `VITE_PLANTNET_API_KEY` — both expose the key to users, so prefer the server.

## Modules
- `shared/` — `brand.json` (name, slogan, region) and `lake-county-registry.json` (starting invasive list + native plants)
- `server/` — Express API: `index.js` routes, `registry.js` invasive list, `db.js` SQLite schema, `security.js` hashing/encryption,
  `mailer.js` SMTP + templates, `config.js` env settings
- `src/components/HomePage.tsx`, `AboutPage.tsx`, `ContactPage.tsx` — public pages (menu + Home tab)
- `src/components/AuthGate.tsx` — sign in, create account, setup; `LockedFeature.tsx` — members-only placeholder; `AccountPage.tsx` — account and password; `AdminConsole.tsx` + `AdminRegistry.tsx` — admin page (admins only)
- `src/services/adminApi.ts` — API client
- `src/components/ScannerView.tsx`, `WorkflowGuide.tsx`, `DiagnosticReport.tsx`, `EddmapsSheet.tsx`, `FieldLog.tsx`
- `src/data/lakeCountyDatabase.ts`, `src/services/plantnetService.ts`
