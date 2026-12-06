# Bioglow NativeWatch — Review, Spec and Implementation Plan

Team: Infinite Robotics 96 (FLL team 66080) · Region: Lake County, IL · Review date: 2026-12-06

## 1. Where the app stands today

The project is a React + TypeScript + Tailwind web app with an Express + SQLite server (about 6,000 lines). It is further along than the brief assumes.

### Already built (matches the brief)
| Brief item | Status |
|---|---|
| Home page first, sign-in not forced | Done. App opens on Home; members-only tabs show a locked screen. |
| New name, slogan, mission, Lake County | Done. "Bioglow NativeWatch", *Know your plants. Protect what's native.*, in `shared/brand.json`. |
| About and Contact pages | Done. |
| Pl@ntNet identification via server proxy | Done. Key is held server-side, encrypted, admin-managed. |
| Check result against local invasive list | Done. `server/registry.js` `matchInvasive`, with synonyms. |
| Admin UI for the invasive list | Partly. Add, edit, pause, delete species (13 seeded). |
| Native replacements shown | Partly. 19 natives, fixed in JSON, not admin-editable. |
| Email/password accounts, roles, audit log | Done (scrypt, hashed sessions, CSRF header, rate limits). |
| Saved scans for members | Done. Photos are not stored. |
| Phone layout without vertical scroll | Done via `Pager`. |

### Gaps against the brief
| # | Requirement | Current state |
|---|---|---|
| G1 | Terms of Use and Privacy statement | **Missing.** No text anywhere in `src/`. Highest legal priority. |
| G2 | Team credit (Infinite Robotics 96, 66080) | **Missing.** Not in `brand.json`, About or footer. |
| G3 | 10 free scans per **day** for guests | Currently 10 per **hour** per IP, held in memory (`server/index.js:155`). Resets on restart. |
| G4 | Google and Apple sign-in | **Missing.** Email/password only. |
| G5 | Demo PIN login for sponsor demos, behind an env flag | **Missing.** |
| G6 | Admin fields: impacts/cons, how it spreads, native maintenance, biodiversity benefit | Partly. Entry has origin, impact, identification, eradication, disposal, safety, replacements. **No** spread, cons, maintenance or biodiversity text. |
| G7 | Admin-managed native plants | Natives are fixed in JSON (`NATIVE_IDS`). |
| G8 | More info screen with safe removal steps, replacements, biodiversity | Partly. Data exists for removal and replacements; no "why natives help" content. |
| G9 | Live LLM search to enrich species, stored for reuse | **Missing.** |
| G10 | EDDMapS hand-off (in-app browser, app link, user's own photo) | Currently a local form + receipt. Nothing opens EDDMapS, and the original photo is discarded. |
| G11 | App Store and Google Play builds | **Missing.** Web only. No Capacitor project. |
| G12 | More counties later | **Not supported.** Schema has no county. |
| G13 | Google Fonts, Pl@ntNet attribution, account deletion | Not handled. Account deletion is required by Apple. |
| G14 | EDDMapS email thread | **Received.** Direct API submit is not viable; hand-off design in 2.4. |
| G15 | "Powered by Pl@ntNet" logo | **Missing.** Required by Pl@ntNet's non-profit plan. |
| G16 | Global daily Pl@ntNet budget (500/day) | **Missing.** Only per-IP limits exist, so a few heavy users can exhaust the shared quota. |

### Carry-over defects (from `docs/REVIEW.md`, re-checked)
- **Demo results can be reported to EDDMapS** (H1). Fix in `DiagnosticReport.tsx`.
- **Owner email still defaults to a personal Gmail** (`server/config.js:33`) (H3). A takeover risk on a public deploy.
- No password reset for active users (H2); no security headers (M5); sessions survive password change (M6).
- **No tests and no git repo.** `.env` exists and `.gitignore` must exclude it before the first commit.
- `docs/FEATURES.md` and `docs/DEPLOYMENT.md` are stale (they say "IR96 Scanner", Buffalo Grove, a Guest welcome screen).

## 2. Product spec (delta only)

### 2.1 User flow (happy path)
1. **Guest scans.** Camera or upload, then `POST /api/identify`. Server allows 10 scans per UTC day per guest (key: device ID + IP hash). Past 10, show "Sign in to keep scanning".
2. **Identify.** Pl@ntNet returns the top match and alternatives.
3. **Cross-check.** Server matches against the active invasive list for the user's county.
4. **Result.**
   - Invasive: a red alert, then **More info**.
   - Native: a green result.
   - Unlisted: a neutral result.
5. **More info** (Pager pages, no vertical scroll on phones):
   1. What it is: origin, how it spreads, impacts and cons.
   2. How to remove it safely with no special tools: steps, timing, safety, disposal.
   3. Native replacements: sun and soil match, plus maintenance.
   4. Why natives help biodiversity.
   5. Report to EDDMapS.
6. **Report.** Opens EDDMapS login/register/report in the in-app browser (see 2.4). Members only.
7. **Enrichment.** If a species has no admin-approved detail, the server drafts it with an LLM (see 2.5).

### 2.2 Access matrix
| Feature | Guest | Member | Admin |
|---|---|---|---|
| Home, About, Terms, Privacy, Contact, invasive list | ✓ | ✓ | ✓ |
| Scan (10 per day) | ✓ | unlimited (fair-use cap, e.g. 100/day) | ✓ |
| Saved scans, Field Log, exports | — | ✓ | ✓ |
| EDDMapS report | — | ✓ | ✓ |
| Admin console | — | — | ✓ |

### 2.3 Authentication
- Email/password (exists).
- **Google** and **Apple**: OIDC ID-token verification on the server (`jose` plus each provider's JWKS). Link by verified email. Apple is **required** by App Store rule 4.8 once Google is offered.
- **Demo PIN** (sponsor demos): `DEMO_PIN_ENABLED=true` and `DEMO_PIN` (6+ digits) in env. The button is hidden unless the server reports it enabled. Signs in as a dedicated `demo-admin` user, with a short 2-hour session, and all actions go to the audit log. Server rate-limits it (5 tries per 15 min per IP) and compares with `timingSafeEqual`. Never enable in the store builds: set the flag only on the demo deployment. Production startup logs a loud warning if it is on.
- **Account deletion** in Account (required by Apple 5.1.1(v) and Google Play).

### 2.4 EDDMapS reporting: hand-off, not direct submit (confirmed by Bugwood, "Debby")
What EDDMapS told us:
- Reports are tied to a user's **email address**. A second report under the same email forces full account registration with a password, and they **cannot expose sign-in/registration through the API**. A direct API submit from our app would therefore work once per user.
- Reports need the user's **own photo**. Stock or reference photos can't be verified.
- Their suggestion: focus on identification and photo collection, then route users to the **EDDMapS app** to self-report.

Decision: **do not integrate the EDDMapS submit API.** Use a hand-off:
1. **Keep the user's photo.** Today the app resizes the photo and keeps only a 160 px thumbnail. Change this: on an invasive result, offer **Save photo to my phone** (native gallery via Capacitor Filesystem/Media, or a download on web) so the user can attach the original in EDDMapS. Photos stay on the device and are not uploaded to our server. Never substitute a specimen or reference photo.
2. **Report-ready summary** screen: species, GPS, date, density, notes, with **Copy details** and **Share**. Say plainly: "Attach your own photo of this plant."
3. **Open EDDMapS.** Primary button opens the EDDMapS report/login/register page in the in-app browser (`@capacitor/browser`: SFSafariViewController / Chrome Custom Tabs; `window.open` on web). Secondary: **Get the EDDMapS app** with store links. Confirm the exact current app and report URLs with Bugwood before launch and keep them in `counties.eddmaps_url` / config, not hard-coded.
4. **Confirm.** On return ask "Did you submit?" and log a local receipt marked *user-confirmed*. We never claim we submitted anything.
5. Copy to show: "EDDMapS needs a free account. Your first report can use a name and email; later reports need a password."
6. Still block demo and test-specimen results from this flow (REVIEW H1), since those have no real plant photo.
7. Credit Bugwood / EDDMapS and avoid implying endorsement. Ask them whether their name and logo may appear, and whether they'd like a link back.

Optional later: use the EDDMapS API **read** endpoints to show existing nearby reports, if their docs allow. Not in scope for launch.

### 2.5 LLM enrichment (cost-optimized)
- Trigger: admin presses **Draft details** on a species, or a scan hits a species with missing fields (queued, not live-blocking).
- Model: `claude-haiku-5-5` with a strict JSON schema. A species costs a fraction of a cent. Estimated total for 100 species is well under a dollar.
- **Store as draft, not publish.** Fields: spread, pros, cons, removal steps, native maintenance, biodiversity benefit, `sources`, `model`, `generated_at`, `status = draft|approved`. Users only see approved text, labelled "AI-assisted, reviewed by Infinite Robotics 96". This is also a legal safeguard.
- Cache by species ID. Never call the LLM twice for the same species unless an admin asks.
- Guard rails: monthly spend cap in env (`LLM_MONTHLY_USD_CAP`), per-day call cap, API key server-side only, prompt says "return unknown rather than guess", and herbicide advice is excluded (the brief asks for no major tools).

### 2.6 Data model changes
- `counties` (id, name, state, active, eddmaps_url, plantnet_project).
- `invasive_species`: add `county_id`; move to explicit columns or keep the JSON blob but extend with the new fields (spread, cons, pros, maintenance, biodiversity, sources, `content_status`).
- `native_plants`: new table, admin-editable, joined to species through `replacements`.
- `scan_quota` (device_hash, day, count) in SQLite instead of memory.
- `auth_identities` (user_id, provider, subject) for Google and Apple.
- `legal_acceptance` (user_id, doc, version, accepted_at).
- `llm_usage` (at, model, tokens_in, tokens_out, est_cost).

### 2.7 Legal content
Terms of Use and Privacy Policy as in-app pages, linked in the footer, sign-up and store listings. Both are drafted by us and **must be reviewed by a lawyer or school counsel before launch**. They are not legal advice.
- **Terms:** identification is informational and can be wrong; not a substitute for professional botanical or land-management advice; follow local laws; handle plants and herbicides at your own risk (allergens, poison ivy lookalikes); no warranty; limitation of liability; indemnity; child users need a parent or guardian (COPPA-aware); third-party services (Pl@ntNet, EDDMapS, Google, Apple) have their own terms; governing law Illinois.
- **Privacy:** what is collected (account, scan results, GPS, device ID for quotas), photos sent to Pl@ntNet and not stored by us, retention, deletion, no sale of data, third parties, children, contact. Include Pl@ntNet attribution. Self-host fonts so the page does not send visitors' IPs to Google.

### 2.9 Pl@ntNet terms and quota (confirmed by Pl@ntNet email)
- Free plan: **500 identifications per day** for the whole app, not per user.
- Non-profit quota increase: request it later, based on real usage. Pl@ntNet requires (a) a **demo video** of the app showing Pl@ntNet in use and (b) the **"Powered by Pl@ntNet" logo visible** in the app. Get the official logo from my.plantnet.org and check its usage terms.
- Build consequences:
  - Show the logo on the scan screen, result screen, About and store screenshots.
  - Add a **global daily counter** in SQLite (`plantnet_usage`: day, count). Reserve a share for members, e.g. guests stop at 300 of 500, so signed-in users can still scan. At the cap, show "Daily identification limit reached, try tomorrow" instead of a silent demo result (also fixes REVIEW M3).
  - Admin console shows today's usage against 500 and warns at 80%.
  - Guest limit 10/day means at most about 30 guests can use the guest share a day (300/10). Fine for a pilot. Request more quota before any school or community push.
  - Record the demo video as part of Phase 8.

### 2.8 Branding
"Bioglow NativeWatch", built by **Infinite Robotics 96 · FLL Team 66080**, for Lake County, IL. Put the credit in the About page, footer, splash and store listing. Verify that the "Bioglow" name is the team's theme and not a third party's mark before using it in a store listing.

## 3. Architecture and cost

| Layer | Choice | Why |
|---|---|---|
| Web | Existing Vite build, served by Express | Already works |
| Mobile | **Capacitor** wrapping the same React app, plus native camera, Geolocation, Browser, and Sign in with Apple plugins | One codebase; avoids Apple's 4.2 "web wrapper" rejection through native camera and location |
| Server | Existing Express + `node:sqlite` | Keep. Move to Postgres only if traffic grows. |
| Hosting | One small host with a persistent disk (Fly.io or Render, about $5–7 per month) | Cheap. SQLite needs a disk and nightly backup. |
| Email | Free-tier SMTP (Brevo or Resend) | Free up to a few hundred per day |
| Identify | Pl@ntNet free plan: 500 identifications per day (confirmed by Pl@ntNet) | Enough for launch. Request more later under the non-profit plan. |
| LLM | Haiku 5.5 for enrichment, with spend cap | See 2.5 |
| Fixed fees | Apple Developer $99 per year, Google Play $25 once | Needed to publish. Ask the sponsor or look for a nonprofit/school fee waiver. |

## 4. Implementation plan

Order is by risk and value. Each phase is shippable on its own.

| Phase | Work | Model to use | Done when |
|---|---|---|---|
| **0. Hygiene** (0.5 day) | `git init`, `.env` ignored, remove hardcoded owner email, `npm start` loads env, refresh README/FEATURES/DEPLOYMENT | Haiku | Clean repo, builds, no personal data in the code |
| **1. Legal and brand** (1 day) | Terms, Privacy, footer links, consent checkbox at sign-up, team credit, About update, Pl@ntNet logo | Sonnet drafts, human review | Pages live, acceptance logged |
| **2. Quota and fixes** (1 day) | Daily 10-scan guest limit and global 500/day Pl@ntNet counter in SQLite; gate EDDMapS on live results (H1); security headers; revoke sessions on password change; password reset | Sonnet | Tests pass for each |
| **3. Content model and admin UI** (3 days) | New fields, native plants table, admin editor with Pager-friendly forms, county column, More-info flow pages | Sonnet | Admin can enter a full species; users see all five info pages |
| **4. Auth** (3 days) | Google + Apple verification, linking, account deletion, demo PIN behind env flag | Sonnet (security-sensitive) | Sign in works on web; PIN hidden when flag is off |
| **5. LLM enrichment** (2 days) | Draft endpoint, approval workflow, cap and usage table | Haiku at runtime; Sonnet to build | Draft appears in admin; users see only approved |
| **6. EDDMapS hand-off** (1.5 days) | Keep and save the user's own photo, summary + copy/share, in-app browser, EDDMapS app link, confirm step | Sonnet | Works on web and in Capacitor |
| **7. Mobile builds** (4 days) | Capacitor, icons, splash, permissions strings, deep links, TestFlight and Play internal testing | Sonnet | Installable test builds on both stores |
| **8. Release** (3 days) | Store listings, privacy labels, screenshots, review notes, sponsor demo script, Pl@ntNet demo video and quota request | Haiku for copy | Submitted |
| **9. Tests and ops** (continuous) | Node test runner for auth, quota, admin, CSRF; backup job; uptime check | Haiku | CI green |

**Model budgeting for the build itself:** use Haiku 5.5 for mechanical work (docs, copy, boilerplate, tests), Sonnet 5.5 for security-sensitive and multi-file work (auth, quota, schema migrations), and a stronger model only for a final security review. Start a fresh session per phase and keep each prompt scoped to the files it needs.

## 5. Decisions I need from you
1. **Hosting budget**: is about $6 per month acceptable, or must it be free (limits SQLite and uptime)?
2. **Store fees**: who pays the $99 Apple and $25 Google fees?
3. **Counties**: confirm Lake County, IL only for launch, with the data model ready for more.
4. **EDDMapS**: may we reply to Debby to confirm the report/app links, and ask permission to use their name and a link back?
5. **Legal review**: can a parent or counsel read the Terms and Privacy text before launch?
6. **Guest-limit identity**: IP + device ID is easy to bypass (clear storage). Accept that for a free tier?
