# Bioglow NativeWatch — Lake & Cook County, IL

*Know your plants. Protect what's native.*

A Bioglow biodiversity app (web, mobile-first) that supports native plants in the local community. Anyone can photograph a
plant, identify it with Pl@ntNet, and check it against the community's Lake County invasive plant list. Signed-in members'
scans are saved and checked on the server. Currently serving Lake County, Illinois only.

React + TypeScript + Tailwind front end, Express server, **Supabase** (Postgres database + sign-in). Setup: `docs/SUPABASE_PLAN.md`.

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
(Vite proxies /api to port 8787). Requires Node 22.13+. Data lives in your Supabase project (set `DATABASE_URL`);
turn on its backups. `npm test` needs no Supabase: it starts a throwaway local Postgres (the `postgres` binaries must be on PATH).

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
- Stored in Postgres (`invasive_species`). On first start the server seeds it from `shared/lake-county-registry.json`. To load more plants later (Lake or Cook), see `docs/SEED_PLANTS.md`.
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


## Native apps (iPhone and Android)
The same React code runs as real iOS and Android apps through Capacitor. Admin tools are web-only; the apps carry the user flow.
Run `npm run native:doctor` first: it checks Xcode, CocoaPods, Java, adb, emulators and prints this Mac's Wi-Fi address.

| Goal | Command |
|---|---|
| iPhone Simulator | `npm run ios:sim` (`IOS_SIM_NAME="iPhone 17" npm run ios:sim` to pick another) |
| Physical iPhone (USB, same Wi-Fi) | `npm run ios:device` — set your Team once in Xcode (`npm run ios:open` > Signing) |
| Android emulator | `npm run android:emu` (`ANDROID_AVD=Pixel_10` to pick) |
| Physical Android phone (USB debugging on) | `npm run android:device` (uses `adb reverse`, no Wi-Fi needed) |
| Android file to install on any phone | `API_BASE=https://your-server npm run android:apk` → `release/NativeWatch-debug.apk` |
| Play Store bundle | `API_BASE=https://your-server npm run android:aab` → `release/*.aab` (signing: see below) |
| Open Xcode / Android Studio | `npm run ios:open` / `npm run android:open` |
| List devices | `npm run ios:targets` / `npm run android:targets` |
| Regenerate icons and splash | `npm run assets` (sources in `assets/`, logo in `assets/brand/`) |

Run the server first (`npm run dev:server`, port 8787) for the dev commands. Simulators reach it at `localhost`, the Android emulator at `10.0.2.2`, a USB Android phone through `adb reverse`, and a physical iPhone through this Mac's Wi-Fi address.
Store builds must use an **https** `API_BASE` and are built without the dev flag. The server allows the apps' origins through CORS (see `CORS_ORIGINS`); native sign-in uses a Bearer token instead of a cookie.

**One-time setup you must do with your own accounts**
- App id is `org.infiniterobotics96.nativewatch` (`APP_ID=` to override, then `npx cap sync`). It must match what you registered with Apple and Google.
- Google sign-in: create OAuth clients (Web, iOS, Android with your SHA-1) and set `VITE_GOOGLE_WEB_CLIENT_ID` and `VITE_GOOGLE_IOS_CLIENT_ID`. The iOS build scripts add the URL scheme to `Info.plist`. In Supabase > Google, list the web id first, then the iOS id.
- Apple sign-in: enable "Sign in with Apple" on the App ID; create a Services ID and key for the website. In Supabase > Apple, list the Services ID first, then the bundle id. Make the secret with `node scripts/apple-secret.mjs` and renew it every 6 months. Apple sign-in is hidden in the Android app.
- Android release signing: create a keystore and add a `signingConfigs` block in `android/app/build.gradle` before uploading the `.aab`.
- Camera/GPS permission texts are already in `Info.plist` and `AndroidManifest.xml`.

## Sponsor demo PIN
For sponsor demos only: set `DEMO_PIN_ENABLED=true` and `DEMO_PIN` (6+ characters) on the demo server. A "Sponsor demo access" link appears on the sign-in screen; the PIN signs in as a demo admin for 2 hours, rate-limited, web only, every use is logged. Leave it off everywhere else.

## Screenshots
Web screenshots of the current build are in `docs/screenshots/` (`phone-*` at 390×844, `web-*` desktop admin).
