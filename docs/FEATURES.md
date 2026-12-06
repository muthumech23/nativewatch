> **Status (2026-12-06):** partly out of date. The current behaviour is in [README.md](../README.md); the roadmap is in [SPEC_AND_PLAN.md](SPEC_AND_PLAN.md). Docs are refreshed phase by phase.

# Feature Guide — Bioglow NativeWatch

Written for: field volunteers, community observers, and the project owner or admins who manage the app.

The Bioglow NativeWatch is a mobile-first web app for Buffalo Grove / Lake County, Illinois. A user photographs a plant, the app identifies it, checks it against a local invasive-species registry, and helps them report sightings to EDDMapS and suggest native replacements.

There is no app-store install: it runs in the phone's browser.

---

## 1. At a glance

The app opens on a welcome screen: **Sign In**, **Create Account**, or **Continue as Guest**. Guests and signed-in people get the same scanner. The Admin page appears only for admins.

| Area | Who uses it | Purpose |
|---|---|---|
| **Scanner** (tab) | Everyone | Photograph or upload a plant, get an identification and registry check |
| **Guide** (tab) | Everyone | How-it-works walkthrough, invasive-species registry, Pl@ntNet connection status. Admins also get an Admin page here. |
| **Field Log** (tab) | Everyone | Your scans and EDDMapS reports on this device; export or clear |
| **Account** (menu) | Signed-in people | Your name, email, sign out, change password |
| **Admin** (menu) | Owner and admins listed in `.env` | Manage Pl@ntNet API keys, view the activity log |

Scanning, reports and the Field Log work **without** the server. Admin features need the server (see [DEPLOYMENT.md](DEPLOYMENT.md)).

---

## 2. Scanner

### 2.1 Capturing a plant

The Scanner tab shows a viewfinder with a reticle and a GPS badge at the top.

- **Activate Live Camera** — opens the live camera (rear camera preferred). Tap the capture control to take the photo.
- **Take Photo** — opens the phone's own camera app. Works where live camera access is blocked.
- **Upload Photo** — pick an existing JPEG or PNG from the phone.
- **Field test specimens** — four reference specimens for training and demos (see 2.5).

Tips shown in the app: frame leaves, flowers or fruit inside the reticle.

Photos are resized to at most 1280 px on the longest side and compressed before sending, so cellular uploads stay small. A 160 px thumbnail is stored with the scan for the Field Log.

### 2.2 Location (GPS)

The app asks for location on load. The badge shows:

| Badge | Meaning |
|---|---|
| `GPS ±Xm` (green) | Device GPS lock, with accuracy in metres |
| `GPS …` (blinking) | Acquiring a fix |
| `MANUAL SITE` | You picked a preset site |
| `GPS OFF · DEFAULT` | Location denied or unavailable; using the default |

Preset sites: Buffalo Grove village centre (default), Buffalo Creek Forest Preserve, Mike Rylko Community Park, and the Aptakisic Creek corridor. Choose one from the location list if GPS is off or you are reporting from a known site.

### 2.3 Identification

After capture, the app runs two steps shown as phases:

1. **Identify** — the photo is sent for species identification by Pl@ntNet. The server holds the API key, so the phone never sees it.
2. **Registry** — the best species name is checked against the Lake County registry.

Results are shown in a **Diagnostic Report** with:

- The best match (common and scientific name, family) and confidence score.
- Up to three alternative matches with their scores.
- A **registry status**:
  - **Invasive** — listed in the registry, with its tier, origin, impact, identification clues, best timing, eradication and disposal guidance, and suggested native replacements.
  - **Native** — listed as a native plant, with its sun, soil, form and benefits.
  - **Unlisted** — not in the registry.
- For **invasive** results, up to three suggested native replacements (matched to sun, soil and wildlife value).
- **Submit EDDMapS Report →** appears for invasive results with confidence **75% or higher**. Below 75% the report is locked and the app asks you to retake a closer photo (leaves plus flowers or fruit).
- **New Scan** starts over.

### 2.4 Demo mode

If no Pl@ntNet key is configured, or the server can't reach Pl@ntNet, the app returns a **demo result**. Demo results:

- Are clearly labelled `DEMO` in the report, the Field Log and the EDDMapS receipt.
- Are chosen deterministically from the photo, so the same photo always gives the same demo answer.
- Are **not real identifications**. Do not treat them as field evidence.
- **Can still be reported.** Demo scores range from about 62% to 94%, so a demo result at or above 75% unlocks the EDDMapS button. The app marks the receipt `(DEMO)`, but it does not block submission. See [REVIEW.md](REVIEW.md).

Use demo mode for training and for testing the workflow. Real sightings need a live key (see 2.6).

### 2.5 Field test specimens

Four built-in specimens let you try the whole workflow without a plant in front of you:

| Specimen | Role | Registry result |
|---|---|---|
| Common Buckthorn | Invasive | Invasive (Tier 1 in registry) |
| Garlic Mustard | Invasive | Invasive |
| Purple Loosestrife | Invasive | Invasive |
| Purple Coneflower | Native control | Native |

Specimen results are always reference responses, not live identifications.

### 2.6 Pl@ntNet key — how identification is configured

The app chooses the first option that works:

1. **Server-managed key (recommended).** An admin adds a key in the admin console. The server uses the active key for every scan.
2. **Build-time key** (`VITE_PLANTNET_API_KEY`). The key is bundled into the public app. Avoid this for production.
3. **Key pasted on the device.** Entered in *Guide → Pl@ntNet Connection → Add Pl@ntNet API Key*. Stored only in that browser's local storage.
4. **Demo mode** if none of the above is available.

The Guide tab's *Status* row shows which one is in use: `ADMIN-MANAGED KEY`, `SERVER ENV KEY`, `KEY ON DEVICE`, `KEY FROM ENV`, or `OFFLINE DEMO MODE` / `NO KEY · DEMO MODE`.

---

## 3. EDDMapS reporting

EDDMapS (Early Detection & Distribution Mapping System) is the online map where invasive plant sightings are recorded.

From a registry-listed (invasive) scan, tap **Report to EDDMapS**. The sheet is pre-filled from the scan and asks for:

| Field | Notes |
|---|---|
| Species | Filled from the scan (shown, not editable) |
| Observer name | **Required.** Your name. Saved on the device for next time. |
| Date / time observed | Defaults to the scan time |
| Latitude / longitude | Decimal degrees, editable. Defaults from the scan location. |
| County | Lake County by default |
| Infestation density | Single Plant · Scattered Patch · Dense Monoculture |
| Field notes (optional) | Anything useful: site, size, what you saw |

Submitting creates a **receipt** saved in the Field Log, with the confidence score and whether the identification was live or demo.

**Important:** the app does **not** submit the report to EDDMapS for you. A receipt means the report was recorded on your device. Export the Field Log (JSON or CSV) and submit each observation at eddmaps.org/report, or use the export as your record. Receipts from demo results are marked `(DEMO)`. Do not submit those as real sightings, even when the app allowed the report.

---

## 4. Field Log

The Field Log tab lists everything on the device:

- **Reports** — each EDDMapS receipt, with observer, species, date, location, density and confidence.
- **Scans** — the 25 most recent scans, with thumbnails. Tap one to reopen its report.

Actions:

- **Export JSON** — all reports with a timestamp and the app source.
- **Export CSV** — one row per report with the main fields.
- **Clear** — removes all reports and scans from this device. This cannot be undone.

Export uses the native download on a normal browser. Inside an embedded viewer that blocks downloads, the app copies the file contents to the clipboard instead.

The log lives only on this device. Clearing the browser's site data, or switching phones, loses it. Export regularly.

---

## 5. Guide

### 5.1 How it works

A five-step walkthrough, also shown on first launch: **Scan → Double-Check → Report → Native Plant Suggestions → Help the Community**. It can be reopened from the Guide tab.

### 5.2 Lake County Invasive Plant Registry

The registry lists 13 invasive species, grouped by priority:

| Tier | Meaning | Count |
|---|---|---|
| Tier 1 — Priority eradication | Remove as soon as found | 8 |
| Tier 2 — Contain & remove | Limit spread, remove where possible | 3 |
| Tier 3 — Monitor & replace | Watch and replace with natives | 2 |

Tap any species to see origin, identification clues, best timing for control, and disposal guidance. Disposal guidance follows Lake County practice, for example: bag seeds and berries for landfill, and do not place them in yard-waste or brush pickup.

The registry also includes a list of native plants for yard replacement, shown with each invasive result.

Registry revision: `IR96-LC-2026.11`. The source list is shown in the Guide tab.

The Guide tab reminds users: confirm herbicide plans with the Lake County Forest Preserves or a licensed applicator.

### 5.3 Pl@ntNet Connection

A status panel showing where identification comes from (see 2.6). Users without the admin role can paste a personal key here; the key stays on the device.

---

## 6. Accounts and admin access

Accounts and admin features run on the IR96 server. If the app is not connected, the welcome screen says accounts are unavailable and the guest path keeps working.

### 6.1 Roles

Access is set in the server's `.env`, not in the app. It is checked on every request.

| Role | How it's granted | Can do |
|---|---|---|
| **Owner** | `OWNER_EMAIL` | Everything an admin can do, plus the email log. |
| **Admin** | Email listed in `ADMIN_EMAILS` (comma-separated) | Add, activate, deactivate and delete Pl@ntNet API keys; see key activity. |
| **Member** | Any account created in the app | Account page: sign out and change password. |
| **Guest** | Continue as Guest | Scan, report and use the Field Log on this device. No account. |

To make someone an admin, add their email to `ADMIN_EMAILS` and restart the server. Remove it and restart to take access away. Admin status is not stored in the database, so there is nothing to clean up.

### 6.2 Creating an account

1. Tap **Create Account** on the welcome screen, enter your name and email, and tap **Email Me a Link**.
2. Open the email (valid for 72 hours) on the same device or browser and set a password (at least 10 characters).
3. You are signed in. The link only works for the address it was sent to, and the app never shows the link on screen.

To sign in later, tap **Sign In** on the welcome screen, or **Sign In** in the menu. Choosing **Continue as Guest** is remembered on that device, so the welcome screen doesn't come back on every visit. **Sign Out** in the Account page returns you to the welcome screen.

Account creation is limited to 5 per hour per network address.

### 6.3 Managing Pl@ntNet keys (admins)

In the admin console, **API Keys**:

- **Scanner is using** — shows the active key (label and last four characters), or the server's environment key, or "no active key — offline demo mode".
- **Add a key** — enter a label (for example *Spring 2027 field season*), paste the full key, and choose whether to make it active now. Keys are encrypted at rest with AES-256-GCM. After saving, only the last four characters are displayed.
- **Activate / Deactivate / Delete** — only one key is active at a time. Deactivating the only key switches the app to the server's environment key if one is set, or to demo mode if not.
- **Usage** — each key shows when it was last used and how many scans it served.

### 6.4 Activity and email

- **Activity** — the last 100 audit events (sign-ins, key changes, new accounts). Admins see key events only.
- **Email log** (owner only) — the last 50 emails the server tried to send and whether each was delivered. If SMTP is not configured, the console says so and emails are written to the server log only.

### 6.5 Account security

- Passwords are hashed with scrypt. Minimum 10 characters.
- Sign-in sessions last 14 days and are stored as hashed tokens. Signing out ends the session.
- Sign-in is limited to 10 attempts per 15 minutes per address and email.
- Setup links expire after 72 hours and can be used once.
- Signing up with an email that already has an account sends a notice to that address instead of revealing the account.

---

## 7. Email messages sent by the app

| Trigger | Recipient | Content |
|---|---|---|
| New account created | New user | Setup link (72 h) |
| Sign-up again before setup is finished | Same address | Fresh setup link (72 h) |
| Sign-up for an existing account | Same address | Notice that the account exists; sign in instead |
| Owner setup (first start) | Owner | Setup link (72 h) |
| Contact form | Owner, and sender (confirmation) | Message, or confirmation |

Every email is also recorded in the owner's email log.

---

## 8. Offline and device behaviour

- The app has **no service worker**, so it needs a connection to load. After it has loaded, the scanner, reports and Field Log keep working without signal. Identification needs a connection; without one, the app returns a demo result.
- Scans and reports are saved on the device, not on a server. Nothing is uploaded except the photo sent for identification.
- Layout is designed for phones up to about 440 px wide and scales on larger screens.
- The app uses Google Fonts (IBM Plex Sans, JetBrains Mono), so the first load needs a connection to fonts.googleapis.com.

## 9. Limits and known behaviour

- **No automatic EDDMapS submission.** Reports are recorded on the device; you submit them yourself.
- **Demo results look like scans.** They are labelled, but they are not real identifications.
- **Field Log is per device.** There is no cloud sync.
- **Scan history keeps the latest 25 scans.** Older scans drop off; reports are kept until cleared.
- **Photo sizes**: uploads are compressed on the phone; very large files may take longer to process.
- **Registry coverage** is limited to the 13 species in the Lake County list. Other invasive species appear as *Unlisted*.
