# Supabase migration plan

Decision (2026-12-06): Supabase replaces the local SQLite file **and** the home-made sign-in. Express stays.

## Who does what

| Piece | Before | After |
|---|---|---|
| Database | SQLite file (`data/ir96.sqlite`) | Supabase Postgres, reached by Express over `DATABASE_URL` (service connection, never from the app) |
| Accounts, passwords, Google/Apple, reset email | Express + scrypt + cookies + our mailer | Supabase Auth (the app uses `supabase-js`) |
| Session | cookie (web) / Bearer token (native) | Supabase access token sent as `Authorization: Bearer` on both |
| Who is an admin | `OWNER_EMAIL` / `ADMIN_EMAILS` in `.env` | unchanged |
| Pl@ntNet proxy, Claude drafting, quotas, key vault, admin API | Express | unchanged (async now) |
| Demo PIN | server cookie session | server signs in a throwaway demo user through Supabase and hands back the session; ends after `DEMO_SESSION_HOURS` |

Why Express stays: the Pl@ntNet and Anthropic keys, the daily quotas and the admin tools must run server-side.

## Data
- Tables keep their shape; dates stay ISO text and flags stay 0/1 so the SQL barely changes.
- `users` becomes `profiles` (id = the Supabase auth user id). Removed: `sessions`, `tokens`, `applications`, `auth_identities`, password columns.
- Row Level Security is switched on for every table with **no policies**: the public Supabase API can read nothing. Only Express (service connection) touches data.
- The old SQLite file held 1 owner account, 1 API key and 12 log rows, and no scans. Nothing worth migrating. Start clean: the species lists re-seed from `shared/`, the Pl@ntNet key is re-entered in Admin.

## Steps
1. Schema (`supabase/migrations/0001_init.sql`), async DB layer, config, dependencies.
2. Server: verify Supabase tokens, profile on first request, demo PIN, account delete, owner reset; async conversion of registry, quota, LLM.
3. App: sign-in screens on `supabase-js` (email, Google, Apple, reset), token storage for web and phone, Bearer on every call.
4. Tests run against a throwaway local Postgres and a fake Supabase Auth, so they need no cloud project.
5. Seed tools for the Lake and Cook plant lists (`docs/SEED_PLANTS.md`).
6. Docs, README, deploy notes.

## You do (once, in the Supabase dashboard)
1. Create a project (free tier is fine to start; note Free projects pause after a week idle, so use Pro, about $25/month, for the real launch).
2. Run `supabase/migrations/0001_init.sql` in the SQL editor.
3. Authentication → Providers: enable Email, Google, Apple. Authentication → URL configuration: add your site URL and `capacitor://localhost`.
4. Authentication → SMTP: add your email provider (the built-in sender is rate-limited for testing only).
5. Put these in the server `.env`: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (also given to the app at build time), `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` (or leave it out to use the project's signing keys), `DATABASE_URL` (Settings → Database → connection string, pooler).
