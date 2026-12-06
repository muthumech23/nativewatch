# Store release guide: Apple App Store and Google Play

Bundle / application id (must match both consoles exactly): `org.infiniterobotics96.nativewatch`

Nothing here has been run against the real stores yet. The builds compile locally, but `android:aab` and `ios:archive` were never executed end to end. Do a TestFlight / internal-testing round before submitting for review.

## 0. Before any store build

1. Host is live over **https** (Phase 9) and `API_BASE=https://<your-host>` works.
2. Supabase project is set up (docs/SUPABASE_PLAN.md) and you have `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Legal text reviewed by parent/counsel (src/data/legal.ts, then `npm run legal:pages`). The privacy URL must be public: the host serves `/privacy.html`, `/terms.html`, `/delete-account.html`.
4. Replace the "Powered by Pl@ntNet" text badge with the official logo once Pl@ntNet sends it.
5. Bump `version` in package.json for each upload. Android `VERSION_CODE` and iOS build number must increase every upload.

## 1. Apple (iOS)

### One-time setup (developer.apple.com)
1. Certificates, Identifiers & Profiles > Identifiers > **+** > App IDs > App. Bundle ID (explicit): `org.infiniterobotics96.nativewatch`.
2. Enable capability **Sign In with Apple** (the project already has the entitlement in ios/App/App/App.entitlements). Camera/location need no capability, only the usage strings already in Info.plist.
3. If using Google sign-in natively, add the reversed iOS client id as a URL scheme in Xcode (see README).
4. Note your **Team ID** (Membership page).

### App Store Connect (appstoreconnect.apple.com)
1. Apps > **+** > New App. Platform iOS, name `NativeWatch` (fallback: `Bioglow NativeWatch`; names are unique store-wide), primary language English (U.S.), bundle id from step above, SKU `nativewatch-ios`.
2. App Information: category Reference (secondary Education), content rights (you own or have licenses: Pl@ntNet attribution, CC photo credits), age rating questionnaire (see LISTING.md).
3. App Privacy: answer using the table in docs/store/LISTING.md. Privacy Policy URL required.
4. Pricing: Free. Availability: United States (add more later).
5. Version page: paste text from LISTING.md; upload screenshots from docs/store/screenshots/ios-6.9in-1320x2868 (6.9-inch is the required set; Apple scales it down for smaller phones).
6. **App Review Information**: because the sponsor PIN is web-only, create a reviewer account (email + password) in Supabase and put it in the sign-in fields; notes text is in LISTING.md.
7. Account deletion: in-app Account > Delete account (type DELETE). Mention the path in review notes (Apple requires it because accounts can be created).
8. Sign in with Apple is required because Google sign-in is offered.

### Build and upload
```
export PATH=$HOME/.nvm/versions/node/v26.1.0/bin:$PATH
export API_BASE=https://<your-host>
export VITE_SUPABASE_URL=...      VITE_SUPABASE_ANON_KEY=...
export VITE_GOOGLE_WEB_CLIENT_ID=... VITE_GOOGLE_IOS_CLIENT_ID=... VITE_APPLE_CLIENT_ID=...   # only the ones you use
export IOS_TEAM_ID=XXXXXXXXXX
npm run ios:archive
```
The script archives with Xcode and exports for upload. If upload fails from the script, open `npm run ios:open`, Product > Archive > Distribute App > App Store Connect. Then in App Store Connect > TestFlight, add yourself, install on a real iPhone, run the checklist below, and only then Submit for Review.

## 2. Google Play

### One-time setup (play.google.com/console)
1. Create app: name `NativeWatch`, default language English (US), App (not game), Free, accept declarations.
2. **Play App Signing**: enrol when uploading the first bundle (recommended). You sign uploads with your own *upload key*; Google holds the real signing key.
3. Create your upload key once: `npm run android:keystore`. This writes android/nativewatch-release.keystore and keystore.properties (both git-ignored). **Back both up somewhere safe plus the passwords.** Losing the upload key means a support request to Google to reset it.
4. Dashboard > "Set up your app" tasks:
   - Privacy policy URL: `https://<your-host>/privacy.html`
   - App access: choose "all or some functionality restricted", give the reviewer email + password (the PIN is web-only).
   - Ads: No.
   - Content rating (IARC questionnaire): see LISTING.md.
   - Target audience: **13 and older** (not primarily for children; avoids Families Policy). Note the project is a school/FLL project but the audience is the general public.
   - Data safety form: answers in LISTING.md.
   - Government apps: No. Financial features: None. Health: None.
   - **Account deletion**: Data safety > "Delete account URL" = `https://<your-host>/delete-account.html` (the page explains the in-app path and a support email).
   - Store listing: texts from LISTING.md, icon 512x512 (generate from assets/brand), feature graphic 1024x500 (still to be made), phone screenshots from docs/store/screenshots/android-phone-1080x2400.
5. Personal developer accounts created after Nov 2023 must run a **closed test with at least 12 testers for 14 days** before production access. Start that early: Testing > Closed testing > create track > add tester emails (Google group) > upload the .aab. Organization accounts are exempt.

### Build and upload
```
export API_BASE=https://<your-host>
export VITE_SUPABASE_URL=...  VITE_SUPABASE_ANON_KEY=...
export VERSION_CODE=1 VERSION_NAME=1.0.0
npm run android:aab
```
Output: `release/NativeWatch-1.0.0-1.aab`. Upload it to Internal testing first (instant, up to 100 testers), install via the opt-in link on a real phone, test, then promote to closed / production.

## 3. Device checklist before submitting (do on real phones)
- Fresh install opens, onboarding shows, no vertical scroll on any screen.
- Camera permission prompt, take a photo; photo-library pick works.
- GPS permission prompt; location appears in report.
- Sign up with email (confirmation mail arrives), sign in, sign out, reset password link opens the app/site correctly.
- Google and Apple sign-in (Supabase nonce setting: see SUPABASE_PLAN.md).
- Scan a known invasive (buckthorn) and a native plant; More info pages; counties.
- EDDMapS hand-off: prepare report, save photo, open in in-app browser, mark filed.
- Delete account removes the scan history (check Supabase).
- Airplane mode shows a friendly error, not a crash.
- Dark mode / large text: nothing clipped.

## 4. Common rejection reasons to pre-empt
| Store | Risk | Mitigation |
|---|---|---|
| Apple 4.8 | Third-party login without Apple login | Sign in with Apple is included |
| Apple 5.1.1(v) | No in-app account deletion | Account > Delete account |
| Apple 2.1 | Reviewer cannot sign in | Reviewer account in notes |
| Apple 5.1.2 | Privacy label mismatch | Use the LISTING.md table; PrivacyInfo.xcprivacy is in the project |
| Apple 4.2 | "Just a website wrapper" | Native camera, GPS, share, in-app browser; explain the educational purpose |
| Google | Missing delete-account URL | public/delete-account.html |
| Google | Data safety mismatch | Use LISTING.md answers |
| Both | Identification accuracy claims | Copy says "suggests", not "identifies with certainty"; app tells users to confirm before removal |
