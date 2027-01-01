# TrioEvo Mobile Store Release Guide (Apple App Store & Google Play)

End-to-end, zero-ambiguity submission playbook for shipping **TrioEvo** (`com.trioevo.app`, Store Version `1.0.0`) from freshly approved **Apple Developer Program** and **Google Play Console** accounts using **Expo Application Services (EAS Build, EAS Submit, and EAS Update)** with Continuous Native Generation (CNG — `ios/` and `android/` are never committed).

---

## Phase 0: Verify Approved Accounts & Create Store App Records

Before running EAS commands, create the bare app records once in each console:

1. **Expo / EAS Account:** Sign up or sign in at [expo.dev](https://expo.dev) (free tier supports EAS Build, Submit, and Update).
2. **Apple Developer & App Store Connect:**
   - Confirm membership is active at [developer.apple.com](https://developer.apple.com).
   - Register App ID **`com.trioevo.app`** under **Certificates, Identifiers & Profiles → Identifiers** (default capabilities only — no Push, HealthKit, or iCloud needed).
   - Open [appstoreconnect.apple.com](https://appstoreconnect.apple.com) → **Apps → + → New App**:
     - Platforms: **iOS** *(supports iPhone & iPad)*
     - Name: **`TrioEvo`**
     - Primary Language: **English (U.S.)**
     - Bundle ID: **`com.trioevo.app`**
     - SKU: **`com.trioevo.app`**
3. **Google Play Console:**
   - Open [play.google.com/console](https://play.google.com/console) → **All apps → Create app**:
     - App name: **`TrioEvo`**
     - Default language: **English (United States)**
     - App or game: **Game**
     - Free or paid: **Free**
   - *(Google Play locks package name `com.trioevo.app` automatically on your very first `.aab` upload.)*

---

## Phase 1: One-Time EAS Project Linking (`EAS_PROJECT_ID`)

Run these once locally in the repository root:

```bash
# 1. Authenticate with Expo
npx eas-cli login

# 2. Initialize & link this repository to your Expo account (creates an EAS project UUID)
npx eas-cli init

# 3. Inspect the generated Project ID
npx eas-cli project:info
```

Then wire **`EAS_PROJECT_ID`** so `app.config.js` configures `extra.eas.projectId` and `updates.url` (`https://u.expo.dev/<EAS_PROJECT_ID>`).

> **Important (EAS Cloud Build Guard):** `app.config.js` enforces a fail-fast guard when `EAS_BUILD=true` so `expo-updates` is never silently disabled on EAS cloud workers. A local shell `export EAS_PROJECT_ID=...` or GitHub Actions `vars.EAS_PROJECT_ID` alone is **not** inherited by EAS cloud build workers.

Configure it in **one** of these two ways (Option A recommended):

- **Option A (Recommended — works everywhere automatically):** Paste your public EAS project UUID into `DEFAULT_EAS_PROJECT_ID` in `app.config.js` and commit it (EAS project IDs are public identifiers, not secrets).
- **Option B (EAS Environment Variables):** Register it on EAS cloud workers for each environment, plus set locally:
  ```bash
  npx eas-cli env:create --name EAS_PROJECT_ID --value "<your-eas-project-uuid>" --environment production --visibility plaintext
  npx eas-cli env:create --name EAS_PROJECT_ID --value "<your-eas-project-uuid>" --environment preview --visibility plaintext
  export EAS_PROJECT_ID="<your-eas-project-uuid>"
  ```

### Optional: Enable GitHub Actions One-Click Mobile Releases (`.github/workflows/mobile-release.yml`)
1. Create an Expo access token at **expo.dev → Account Settings → Access Tokens**.
2. In GitHub **Repo Settings → Secrets and variables → Actions**, add:
   - **Secret** `EXPO_TOKEN`: your Expo access token
   - **Variable** `EAS_PROJECT_ID`: your EAS project UUID from `eas init`
3. Trigger builds, submissions, or OTA updates anytime from **GitHub Actions → Mobile Release (EAS)**.

---

## Phase 2: Pre-Release Local Verification

Run the full verification gate on `main` before cutting store binaries:

```bash
# 1. Code, lint, icons, synergies, balance eras, store readiness & perf guardrails
npm run verify:guardrails

# 2. Unit & integration tests
npm run test:fast

# 3. Verify Expo SDK 54 native compatibility
npm run mobile:doctor

# 4. Verify clean native iOS & Android prebuild generation (cleans up ios/ and android/)
npm run mobile:prebuild:check

# 5. Confirm live legal & support pages return HTTP 200
curl -sI https://trioevo.com/privacy | head -n 1
curl -sI https://trioevo.com/support | head -n 1
```

If UI visuals changed since the last capture, refresh store icons, Play feature graphic, and all 6 screenshot classes:

```bash
npm run store:assets        # assets/icon.png, adaptive/monochrome icons, splash, Play 512px icon & 1024x500 feature graphic
npm run store:screenshots   # needs `npm run web` running; iPhone 6.9", iPhone 6.5", iPad 13", Android Phone, Android 7" & 10" Tablets
```

---

## Phase 3: Real-Device Smoke Test (Preview Builds)

Always test a real production-bundled Preview build on hardware before submitting:

```bash
# Builds sideloadable Android .apk + iOS internal ad-hoc .ipa
npm run mobile:build:preview

# Or iOS Simulator build (no Apple device UDID registration needed):
npx eas-cli build --platform ios --profile preview-simulator
```

### Real-Device QA Checklist
- [ ] **Audio & Silent Switch:** Live synthesized music & weapon SFX play cleanly; flipping the iPhone Silent/Ring switch mutes game audio (`AVAudioSession` ambient); backgrounding suspends audio immediately and returning resumes cleanly.
- [ ] **Safe Area & Layout:** No notch, Dynamic Island, Home Indicator, or Android edge-to-edge nav-bar overlap on phones or tablets.
- [ ] **Android Hardware Back Button:** Goes back cleanly from the climb, the Shop, the wardrobe and Settings without unexpected exits.
- [ ] **Offline:** Turn on Airplane Mode and play the demo, a solo climb and the wardrobe. Quit in the middle of a floor and check that Resume goes back to the start of it.
- [ ] **Online:** Turn the network back on and play one floor of co-op on two devices (4-character room code).
- [ ] **Settings & Privacy Controls:** Verify Colorblind Mode live 3-card preview, Text Size (`Normal`/`Large`), Move Your Game backup code export/restore, **Gameplay Analytics** ON/OFF toggle, **Privacy Policy** & **Support & FAQ** links opening live HTTPS pages, and **Reset Game**.
- [ ] **Group Photo on iOS:** Finish a climb, tap **Take a photo**, press the camera shutter, and verify the native iOS Share Sheet opens with the captured Summit Peak photo PNG (including **Save Image**).
- [ ] **Production Cleanliness:** Confirm zero `/dev/*` routes, debug overlays, or "Web-only" placeholders appear anywhere.

---

## Phase 4: Build Production Binaries (`eas build`)

`eas.json` has `cli.appVersionSource: "remote"` and `build.production.autoIncrement: true`, so EAS automatically increments iOS `CFBundleVersion` and Android `versionCode` on every production build while keeping marketing version `1.0.0`.

```bash
# Build iOS App Store .ipa (EAS prompts once to generate & store Distribution Cert + Provisioning Profile)
npm run mobile:build:ios

# Build Android Google Play .aab (EAS prompts once to generate & store Upload Keystore)
npm run mobile:build:android

# Or build both platforms together:
npm run mobile:build:prod
```

---

## Phase 5: Submit to Apple App Store (TestFlight → App Review → Release)

### 5.1 Upload `.ipa` to TestFlight via EAS Submit
```bash
npm run mobile:submit:ios
```
- On your first run, EAS walks you through authenticating with your Apple ID (or generating an **App Store Connect API Key** — recommended for automated CI submits; for unattended GitHub Actions `build-and-submit`, also add your numeric `ascAppId` to `eas.json` under `submit.production.ios` and upload the API key via `npx eas-cli credentials`) and uploads the latest production `.ipa` straight to TestFlight.
- Wait ~5–15 minutes for Apple processing, then install on your physical iPhone/iPad via the **TestFlight** app for a final sanity check.

### Pre-Flight Apple Organization & 2026/2027 SDK Compliance
- **Xcode 26 / iOS 26 SDK:** `eas.json` pins `ios.image: "sdk-54"` on both `preview` and `production` profiles so EAS Build compiles with Xcode 26 and the iOS 26 SDK (mandatory for App Store Connect uploads).
- **EU Digital Services Act (DSA) Trader Status:** Because **PlayAid LLC** is a US LLC Organization (`D-U-N-S 150143418`), complete **App Store Connect → Business → Digital Services Act (Trader Status)** before submitting if distributing in the 27 EU territories (see Section 7 of [`docs/store/app-store-connect.md`](./app-store-connect.md)).
- **PostHog Project Setting:** TrioEvo sets `$geoip_disable: true` and `$ip: null` on every event client-side; also toggle **Discard client IP data** ON in PostHog Project Settings (`738615`) so zero IP/Coarse Location data is ever stored.
- **Optional iOS 26 Liquid Glass Icon:** `assets/icon.png` (`1024×1024` opaque RGB) works out of the box on iOS 26 (Apple applies automatic glass treatment); to ship a custom multi-layer Liquid Glass icon later, author `assets/app.icon` in Apple's Icon Composer and set `ios.icon: "./assets/app.icon"` in `app.config.js`.

### 5.2 Complete App Store Connect & Submit for Review
Open your **TrioEvo** app record in [App Store Connect](https://appstoreconnect.apple.com):
1. **App Information & Version 1.0.0:** Paste Name, Subtitle, Promotional Text, Keywords, Description, What's New, Copyright (`2026-2027 PlayAid LLC`), and URLs from [`docs/store/app-store-connect.md`](./app-store-connect.md).
2. **Screenshots:** Upload all 6 opaque RGB screenshots for each required device class:
   - iPhone 6.9" Display: `store-assets/screenshots/ios-iphone-6.9/*.png`
   - iPhone 6.5" Display: `store-assets/screenshots/ios-iphone-6.5/*.png`
   - iPad Pro 13" Display *(required because `supportsTablet: true`)*: `store-assets/screenshots/ios-ipad-13/*.png`
3. **App Privacy:** Fill out the Privacy Nutrition Label using Section 4 of [`docs/store/app-store-connect.md`](./app-store-connect.md) (6 unlinked, non-tracking data types matching `PrivacyInfo.xcprivacy` and `privacy.html` — zero Location).
4. **Accessibility Nutrition Labels:** Check **Reduced Motion**, **Differentiate Without Color Alone**, and **Sufficient Contrast** for both iPhone & iPad using Section 5 of [`docs/store/app-store-connect.md`](./app-store-connect.md).
5. **Age Rating:** Complete Apple's 5-tier questionnaire (including **Shared Location = No** and **Dating and Relationships = No**) using Section 6 of [`docs/store/app-store-connect.md`](./app-store-connect.md).
6. **Pricing & Availability:** Set to **Free** (`$0.00`).
7. **Build & App Review Information:** Attach the processed TestFlight build (`ITSAppUsesNonExemptEncryption: false` auto-handles Export Compliance), leave **Sign-in required** unchecked, paste Reviewer Notes from Section 9 of [`docs/store/app-store-connect.md`](./app-store-connect.md), and click **Add for Review → Submit to App Review**.

---

## Phase 6: Submit to Google Play Store (Internal → Closed 12×14 → Production)

### 6.1 First `.aab` Upload (One-Time Manual Upload Required by Google)
Google Play requires uploading the very first `.aab` manually in the web console to register `com.trioevo.app` and initialize Play App Signing:
1. Download the `.aab` from the EAS build URL printed by `npm run mobile:build:android`.
2. In [Google Play Console](https://play.google.com/console), open **TrioEvo → Test and release → Testing → Internal testing** (or **Closed testing**) → **Create new release**.
3. Opt into **Google Play App Signing** (default/recommended), upload the `.aab`, add release notes, and save/roll out.

### 6.2 Optional: Enable Automated `eas submit` for All Future Android Releases
1. In **Google Cloud Console**, create a Service Account in a project linked to Play Console, enable the **Google Play Android Developer API**, and download its JSON key to `google-service-account.json` in the repo root *(already `.gitignore`d — NEVER commit this file)*.
2. In **Play Console → Users and permissions → Invite new users**, grant that Service Account **Release Manager** (or Internal/Closed/Production release) permissions on TrioEvo.
3. For every subsequent release, run:
   ```bash
   npm run mobile:submit:android
   ```
   *(Uploads to the `internal` track as a `draft` release per `eas.json`.)*

### 6.3 Complete Play Console Store Listing & App Content Declarations
Use [`docs/store/google-play-console.md`](./google-play-console.md) to complete every Play Console dashboard task:
- **Main store listing:** App Name, Short Description, Full Description, App Icon (`store-assets/google-play/app-icon-512.png`), Feature Graphic (`store-assets/google-play/feature-graphic.png`), Phone screenshots (`android-phone/`), 7" Tablet (`android-tablet-7/`), and 10" Tablet (`android-tablet-10/`).
- **App content checklist:**
  - Privacy Policy URL (`https://trioevo.com/privacy`)
  - App Access (**All functionality available without special access**)
  - Ads (**No**)
  - Content Rating (**IARC** questionnaire answers in Section 5)
  - Target Audience (**13–15, 16–17, 18 and over** ONLY — do NOT check under-13 / Families Policy)
  - Data Safety (Section 4 — 4 collected, non-shared data types; encrypted in transit; no `AD_ID`)

### 6.4 Personal Account Gate: Closed Testing (12 Testers × 14 Continuous Days)
If your Google Play account is a **personal account created on or after November 13, 2023**:
1. Promote your Internal Testing `.aab` (or create a release) in **Test and release → Testing → Closed testing**, and send the Closed Testing track for Google review.
2. Add at least **15–18 tester emails** (buffer above the 12-tester minimum) or a Google Group, and share your **Join on the web** opt-in link.
3. Once Closed Testing is approved AND **≥12 testers** have opted in, maintain ≥12 active opted-in testers continuously for **14 consecutive days** (ship at least one small polish update if testers report feedback).
4. Once Play Console unlocks **Apply for production**, submit the Production Access questionnaire (normally reviewed in ≤7 days), then roll out to **Production**!

---

## Phase 7: Post-Launch Updates (`eas update` vs. Native Binaries)

### Instant Over-The-Air JS Updates (No Store Re-Review)
For JavaScript bug fixes, copy edits, or balance updates that do **not** change native modules or marketing version (`1.0.0`):

```bash
npm run mobile:update:prod -- --message "Balance & bug fix update"
```
*(Because `app.config.js` sets `runtimeVersion: { policy: "appVersion" }`, OTA updates automatically target every installed `1.0.0` binary safely.)*

### Native Dependency Changes or Marketing Version Bumps (`1.0.0` → `1.1.0`)
Whenever you add/upgrade native Expo/RN packages, change permissions/icons, or bump the store marketing version:
1. Update `STORE_VERSION` in `app.config.js` and `src/utils/storeUrls.ts`.
2. Run `npm run verify:guardrails && npm run test:fast && npm run mobile:prebuild:check`.
3. Cut fresh production binaries (`npm run mobile:build:prod`) and submit via `npm run mobile:submit:ios` and `npm run mobile:submit:android`.
