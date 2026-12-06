# Feature guide: Bioglow NativeWatch

Written for: volunteers, team members and admins who want to know what the app does. Technical detail is in README.md; the roadmap is in SPEC_AND_PLAN.md.

Bioglow NativeWatch helps neighbors in **Lake and Cook Counties, Illinois** find invasive plants and bring native plants back. It is built by Infinite Robotics 96 (FLL Team 66080) and runs as a website plus iPhone and Android apps.

## 1. What people can do
| Area | Who | What it does |
|---|---|---|
| **Scanner** | Everyone | Take or choose a plant photo. Pl@ntNet suggests the species; the app checks it against the selected county's invasive list and shows INVASIVE (with tier), native, or not listed. |
| **More info** | Everyone | A paged report (no scrolling on a phone): about, how it spreads, why it matters, downsides, safe removal without major tools, disposal, native plants to plant instead, biodiversity benefits. |
| **Report to EDDMapS** | Everyone | EDDMapS has no public submit API, so the app prepares the sighting (species, place, date, text), helps save your own photo, opens EDDMapS (in-app browser or app link), then asks "Did you submit?" and records it in the Field Log. |
| **Field Log** | Everyone | Saved scans with thumbnail and location; export to CSV; shows which were reported. |
| **Guide** | Everyone | How it works, the invasive and native plant lists for the county. |
| **County picker** | Everyone | Switch between Lake and Cook lists (Cook is a starter list until reviewed). |
| **Account** | Signed-in | Name, email, change password, sign out, **delete account** (type DELETE). |
| **Admin** (web only) | Owner and listed admins | Manage invasive species, native plants and counties; review AI drafts; Pl@ntNet key; usage and AI spend; audit log. |

## 2. Accounts and limits
- Sign in with **email + password**, **Google** or **Apple** (Supabase Auth). Password reset is by email link. Accepting the Terms and Privacy Policy is required once.
- **Guests** get 10 scans a day per device. **Members** get more (100/day). Pl@ntNet's free plan allows 500 identifications a day in total, shared by everyone, and guests can use at most 300 of those, so the app stops politely when a limit is reached. Counters reset at midnight UTC.
- Admin access is decided by `OWNER_EMAIL` and `ADMIN_EMAILS` on the server, not by anything the user can edit.
- A **sponsor demo PIN** (off unless enabled on the server, web only) signs in as a temporary admin for 2 hours.

## 3. Content and AI
- Species content (origin, spread, impact, removal, disposal, replacements) is edited by admins. Seed text was written by Claude and **must be reviewed by the team** before launch.
- Admins can ask Claude (Haiku) for a first draft. Drafts are hidden from the public until an admin approves them, are cached per species and stop at a monthly spend cap (default $5).
- Bulk plant lists can be drafted with `scripts/seed-plants.mjs` (see SEED_PLANTS.md) and loaded as hidden drafts.

## 4. Privacy in short
Email, optional name, scan photos (only a small thumbnail is kept in your log), scan location, and a random device id for the guest limit. No ads, no tracking. Full text: `/privacy.html` in the app (draft; counsel review pending).

## 5. Known limits
- Identification is a suggestion; the app tells people to confirm before removing a plant.
- Not tested yet on real phones: camera, GPS, Google/Apple native sign-in, native share and in-app browser (final validation phase).
- The EDDMapS app-link address is unverified until EDDMapS replies.
- Pl@ntNet official logo not yet added (text badge for now).
