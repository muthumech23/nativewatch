# Run guide: Bioglow NativeWatch on your laptop

Written for: developers and team members running the app locally. To put it online see DEPLOYMENT.md; for phone builds see the README "Native apps" section and STORE_RELEASE.md.

## 1. Prerequisites
- Node.js 22.13 or newer (`node -v`). On this Mac: `export PATH=$HOME/.nvm/versions/node/v26.1.0/bin:$PATH`.
- A Supabase project (free), set up with docs/SUPABASE_PLAN.md. The server needs it for data and sign-in. (Tests do not: they start their own throwaway Postgres.)
- Optional: a Pl@ntNet key. Without one, real identification will not work.

## 2. First-time setup
```
npm ci
cp .env.example .env      # skip if you already have .env
```
Fill in section 1 of `.env`: `DATABASE_URL`, the Supabase URL and keys (including the two `VITE_` copies), `OWNER_EMAIL` and `PLANTNET_API_KEY`. That one file serves both the server and the web app; restart both after changing it.

## 3. Modes
| Mode | Commands | Use it for |
|---|---|---|
| Dev (hot reload) | terminal 1: `npm run dev:server` (port 8787); terminal 2: `npm run dev` (port 5173, proxies `/api`) | daily work |
| Production-style | `npm run build` then `npm start` (set `NODE_ENV=production` values or use `npm run server` for relaxed checks) | trying the single-process deploy |
| Tests | `npm test` (17 tests, needs `initdb`/`pg_ctl` from a local Postgres install) | before every commit |

On start the server applies any new files in `supabase/migrations/` (in number order, each once — recorded in the `schema_migrations` table) and on first start seeds the Lake list and a Cook starter list (Cook needs real review). Sign up in the app with the `OWNER_EMAIL` address to get the Admin console.

## 4. Useful commands
| Task | Command |
|---|---|
| Lint | `npm run lint` |
| Rebuild legal pages | `npm run legal:pages` (also runs before every build) |
| Backup database | `npm run backup` |
| Draft plant lists with Claude | `node scripts/seed-plants.mjs` (docs/SEED_PLANTS.md) |
| Phone apps | `npm run native:doctor`, `ios:sim`, `android:emu`, etc. (README) |

## 5. Troubleshooting
| Symptom | Cause / fix |
|---|---|
| Server exits: `DATABASE_URL` | Missing in `.env`. Use the Supabase *transaction pooler* string. |
| Sign-in screen says server offline | `npm run dev:server` not running, or wrong port. |
| Sign-up works but no email | Supabase built-in email is rate limited; set SMTP in the Supabase dashboard. |
| Camera does not open on a phone browser | Needs https (or localhost). Use the deployed site or the native app. |
| Scan says limit reached | 10 guest scans a day per device; sign in for more. Counters reset at midnight UTC. |
| `npm test` fails at "initdb" | Install Postgres locally (`brew install postgresql@17`) and make sure its `bin` is on PATH. |
