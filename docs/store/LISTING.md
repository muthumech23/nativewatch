# Store listing copy (paste into App Store Connect and Play Console)

Everything here is a draft for the team and a parent/counsel to review.

## Basics
| Field | Value |
|---|---|
| App name | NativeWatch (30 chars max both stores; fallback "Bioglow NativeWatch") |
| Apple subtitle (30) | Spot invasive plants nearby |
| Google short description (80) | Scan a plant, learn if it is invasive in Lake or Cook County, and what to plant instead. |
| Category | Apple: Reference (secondary: Education). Google: Education (or Tools > none; pick Education) |
| Price | Free, no ads, no in-app purchases |
| Support URL | https://nativewatch.onrender.com/ (About page has the team contact) |
| Privacy policy URL | https://nativewatch.onrender.com/privacy.html |
| Terms URL | https://nativewatch.onrender.com/terms.html |
| Delete-account URL | https://nativewatch.onrender.com/delete-account.html |
| Support email | team email to be decided (use a team address, not a personal one) |
| Copyright | 2026 Infinite Robotics 96 (FLL Team 66080) |

## Apple keywords (100 chars)
`invasive,native,biodiversity,buckthorn,garlic mustard,Illinois,Lake County,Cook County,identify`

## Promotional text (Apple, 170)
Point your camera at a plant. NativeWatch checks it against the Lake and Cook County, Illinois invasive list and suggests safe removal and native replacements.

## Full description (both stores, about 1,500 chars)
Know your plants. Protect what's native.

NativeWatch helps neighbors in Lake and Cook Counties, Illinois find invasive plants and bring native plants back to our community. It was built by Infinite Robotics 96, FIRST LEGO League Team 66080.

HOW IT WORKS
- Take or choose a photo of a plant.
- The app suggests what it might be using Pl@ntNet plant recognition, then checks the name against the county invasive species list.
- If it is on the list, tap "More info" for a short step-by-step guide: where it came from, how it spreads, why it matters, how to remove it safely without major tools, how to dispose of it, and native plants to grow instead.
- Want to tell the experts? The app prepares your sighting and walks you through reporting it to EDDMapS, the regional invasive species mapping system.

FEATURES
- County invasive lists for Lake and Cook Counties (more can be added)
- Safe removal and disposal advice for homeowners and volunteers
- Native replacement plants with sun and moisture needs
- A field log of your scans, with location
- Free to use: guests get 10 scans a day; a free account gives more
- No ads, no tracking

IMPORTANT
This is a student project for education only, not professional advice. It is independent and not sponsored or endorsed by FIRST, the LEGO Group, Pl@ntNet, EDDMapS or any county. Plant identification is a suggestion, not a certainty. Always confirm before removing a plant, and check with your county forest preserve district for large infestations or protected areas. Plant data is powered by Pl@ntNet. Invasive lists are maintained by our team from public county sources and may not be complete.

## What's new (1.0.1)
First release.

## Age rating
- Apple: 4+ (no objectionable content; user accounts do not create public content). Answer "None" to everything.
- Google IARC: Reference/Education category, no violence, no sexual content, no gambling, no user-to-user interaction, shares location with the developer only for the app's feature: answer **Everyone** (target audience 13+ per STORE_RELEASE.md).

## Privacy: Apple "App Privacy" labels
Data used to **track** you: none. Answer "No" to tracking.

| Data type | Collected | Linked to user | Purpose |
|---|---|---|---|
| Email address | Yes | Yes | App functionality (account) |
| Name | Yes (optional display name) | Yes | App functionality |
| Precise location | Yes (when you scan or report) | Yes | App functionality (sighting location) |
| Photos | Yes (sent to Pl@ntNet for recognition; never stored on our server, log thumbnails stay on the phone) | No | App functionality |
| Device ID | Yes (random per-install id for the guest scan limit) | No | App functionality, abuse prevention |
| Crash / diagnostics | No | | |

PrivacyInfo.xcprivacy in the project matches this (UserDefaults reason CA92.1).

## Privacy: Google "Data safety"
- Does the app collect or share user data? **Collects: yes. Shares: no** except with service providers acting on our behalf (Supabase hosting/auth, Pl@ntNet recognition). Those count as "service providers", not "sharing", under Google's definition; photo goes to Pl@ntNet to get the result: declare as shared with the identification provider if you prefer the conservative answer.
- Data collected: Email address, Name, Approximate and Precise location, Photos, Device or other IDs.
- Encrypted in transit: Yes. Users can request deletion: Yes (in app and via web URL).
- Is collection required? Email: required only if the user creates an account (guests can scan). Location and photos: optional.
- Purposes: App functionality; Account management. Not used for advertising, analytics or personalization.

## Reviewer notes (paste into App Review Information / App access)
```
NativeWatch lets people scan a plant photo and check it against the Lake/Cook County, Illinois invasive plant list.

Sign in: use the reviewer account
  Email: <create in Supabase before submission>
  Password: <set before submission>
(Guests can also try 10 scans a day without an account.)

To test: Scanner tab > choose a photo of common buckthorn (Rhamnus cathartica) or garlic mustard. Result shows the invasive banner; tap "More info" to page through removal and native-plant advice; "Report to EDDMapS" opens the hand-off.
Account deletion: Menu > Account > Delete account (type DELETE).
Camera/photos: used to take or choose the plant picture. Location: attached to the sighting only when you scan.
Sign in with Apple is offered alongside Google and email.
The app is free, has no ads or purchases, and is built by a student robotics team as a community project.
```
Tip: also attach 1-2 photos of buckthorn in the review notes so the reviewer can test without finding the plant.

## Screenshots
Located in docs/store/screenshots/:
- `ios-6.9in-1320x2868/` (App Store 6.9-inch, 8 images)
- `android-phone-1080x2400/` (Play phone, 8 images)

Order: 01 home, 02 scanner, 03 invasive result, 04 what to know, 05 impact, 06 safe removal, 07 native replacements, 08 plant guide. They come from the web build with a stubbed identification service and the bundled CC-licensed buckthorn photo. Re-take from the real app on a simulator/emulator during final validation if you want the real status bar.

Play feature graphic (`play-feature-1024x500.png`) and icon (`play-icon-512.png`) are in docs/store/. Optional: 6.5-inch and iPad sets (iPad is not needed: the app is built for iPhone only).

## Demo video for Pl@ntNet (non-profit quota)
Target: 45-60 second screen recording, no voice needed, captions fine.
1. (0-5s) Title card: "NativeWatch by Infinite Robotics 96 (FLL 66080) - helping Lake & Cook County find invasive plants".
2. (5-15s) Home > Scanner; take or pick a buckthorn photo.
3. (15-25s) Result: show **"Powered by Pl@ntNet"** badge and confidence bar.
4. (25-40s) More info pages: spread, removal, native replacements.
5. (40-50s) Report to EDDMapS hand-off.
6. (50-60s) Closing: free, educational, no ads; mention daily cap and that guests are limited to protect the shared quota.
Record on the iOS simulator (Cmd+R in QuickTime/`xcrun simctl io booted recordVideo demo.mov`) once the full mobile validation pass is done.
