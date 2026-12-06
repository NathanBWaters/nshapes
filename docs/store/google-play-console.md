# Google Play Console Metadata — NShapes

Ready-to-paste metadata, verified character counts, graphics manifest, Data Safety form answers, IARC content rating guide, Target Audience guidance, and Closed Testing playbook for publishing **NShapes** (`com.nshapes.app`, Store Version `1.0.0`) on Google Play.

---

## 1. App Details & Declarations

| Field | Value |
|---|---|
| **App Name** *(max 30 chars)* | `NShapes` *(7 / 30 chars)* |
| **Package Name** | `com.nshapes.app` |
| **Default Language** | English (United States) — `en-US` |
| **App or Game** | **Game** |
| **Category** | **Puzzle** |
| **Tags** *(select up to 5)* | `Puzzle`, `Card`, `Roguelike`, `Offline`, `Co-op` *(or `Single player`)* |
| **Free or Paid** | **Free** |
| **Contains Ads** | **No** *(zero ad SDKs, zero `AD_ID` permission)* |
| **In-App Purchases** | **No** *(all 58 Style Store cosmetics & all modes are 100% free)* |
| **App Access** | **All functionality is available without special access** *(zero login, zero accounts, zero paywalls)* |

---

## 2. Store Listing Copy (Strictly Verified Character Counts)

### Short Description *(max 80 chars)*
```text
Match 3-card trios, evolve 60 weapons & climb solo or 2-4P Co-Op! 100% free.
```
*(Verified: **76 / 80** characters)*

### Full Description *(max 4,000 chars)*
```text
Spot 3-card trios. Parry boss attacks. Build screen-clearing critter combos.

NShapes is a tactile, offline-first pattern-matching roguelike inspired by classic trio-matching card puzzles — packed with 14 playable animal fighters, 60 Armory weapons, 180 weapon evolutions, and a 30-node synergy web. 100% free with zero ads, zero paywalls, zero in-app purchases, and zero account required.

THREE COMPLETE WAYS TO PLAY
• Adventure Mode: Battle across 5 handcrafted worlds and 59 campaign stages from Sunny Meadow to Starfall Summit. Collect Golden Keys to rescue 13 caged animal friends, master real-time Counter-Parries, customize fighter Skill Webs, and awaken weapon evolutions at Camp.
• Starfall Summit (Solo & 2–4P Online Co-Op): Conquer a replayable roguelike gauntlet featuring branching maps, shops, campfires, 12 mystery events, 20 Ascension tiers, Endless scaling, and Daily Climbs with rotating mutators. Team up with 2–4 players via a 4-character room code for shared boss HP, Quick-Gifts, preset emotes, and survive-to-revive rescues.
• Free Play: Unwind with untimed Zen Endless across 4 difficulty tiers (2 to 5 card features) with streaks and Fastest 10-Set Sprints, or chase Starfall medals in the deterministic Daily 3-Minute Score Attack.

FREE STYLE STORE, RANKS & WATCHABLE REPLAYS
• Free Style Store: Customize all 14 critters with 58 hand-inked hats, shades, neckwear, outfits, capes, and props plus swappable eye styles and emotes — 100% free, zero microtransactions.
• Ranks & Replays: Optional zero-login Global and Friends leaderboards (Damage/Min, Fastest Win, Biggest Hit), 6-character Friend Codes, Copy Build, and live watchable fight replays.

DESIGNED FOR CLARITY, ACCESSIBILITY & GAME FEEL
• 6 live-synthesized adaptive soundtracks (plus an in-app Audio Studio & Mixer), procedural weapon and fighter voices, and crisp tactile haptics.
• Colorblind-friendly by default (Tangerine Orange, Electric Blue & Berry Pink with Circle, Triangle & Bolt shapes) plus Colorblind Mode (O / B / P and card-stock corner badges with a live 3-card preview), Normal/Large Text Size, and visual comfort toggles.
• Runs offline with instant local device saves, portable Save Backup Codes, edge-to-edge layout, and full Android back-button support.
```
*(Verified: **2,263 / 4,000** characters)*

### Contact & Legal URLs *(all verified HTTP 200 live on GitHub Pages)*
- **Privacy Policy URL:** `https://nathanbwaters.github.io/nshapes/privacy.html`
- **Website / Support URL:** `https://nathanbwaters.github.io/nshapes/support.html`
- **Developer Email:** Enter your Google Play Console developer support email in Play Console **Grow users → Store presence → Store settings**.

---

## 3. Store Graphics Checklist

All assets are pre-generated in the repository (reproducible via `npm run store:assets` & `npm run store:screenshots` — all opaque RGB PNGs, `colorType=2`, zero alpha, zero dev UI):

| Asset | Required Size | Repo Path |
|---|---|---|
| **App Icon** | `512 × 512` PNG (opaque, full-bleed square) | `store-assets/google-play/app-icon-512.png` |
| **Feature Graphic** | `1024 × 500` PNG (opaque) | `store-assets/google-play/feature-graphic.png` |
| **Phone Screenshots** | `1080 × 1920` (9:16 portrait, 6 scenes) | `store-assets/screenshots/android-phone/*.png` |
| **7-inch Tablet Screenshots** | `1200 × 1920` (portrait, 6 scenes) | `store-assets/screenshots/android-tablet-7/*.png` |
| **10-inch Tablet Screenshots** | `1600 × 2560` (portrait, 6 scenes) | `store-assets/screenshots/android-tablet-10/*.png` |

---

## 4. Data Safety Form Answers

100% consistent with `public/privacy.html` and Apple App Privacy (`docs/store/app-store-connect.md`):

### Overview Questions
| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** *(HTTPS/WSS to `us.i.posthog.com`, `nshapes-coop-room.nshapes-coop-room.workers.dev`, and `u.expo.dev`)* |
| Do you provide a way for users to request that their data is deleted? | **Yes** *(No account is created; users can opt out of analytics in **Settings → Gameplay Analytics**, delete Item Feedback via **Clear**, erase local saves via **Settings → Reset Game**, or request server-side deletion using their **Player ID** via `https://nathanbwaters.github.io/nshapes/support.html`.)* |
| Does your app allow users to create an account? | **No** *(zero login, zero passwords/emails)* |
| Advertising ID (`AD_ID`) permission declaration | **No** *(app does not use advertising ID or serve ads)* |

### Data Types Collected *(Select ONLY these 4 items; mark ALL as **Collected** and **NOT Shared**)*

| Google Play Category → Data Type | Collected / Shared | Processed Ephemerally? | Required or Optional? | Purpose(s) | Exact Code Flow |
|---|---|---|---|---|---|
| **App activity → App interactions** | **Collected** (Not shared) | No | **Optional** *(opt-out in Settings → Gameplay Analytics)* | **Analytics** | PostHog `app_opened`, `fight_ended`, and rare retrospective `fight_rated` balance telemetry (`us.i.posthog.com/batch/`). |
| **Device or other IDs → Device or other IDs** | **Collected** (Not shared) | No | **Optional** for analytics *(opt-out in Settings)*; functional when online for Ranks/Co-Op | **App functionality**, **Analytics** | Random anonymous `installId`, derived `player_code` (`NSH-...`), zero-login device `playerId` & 6-char `friendCode`, and transient Co-Op session ID. **Never Advertising ID / GAID.** |
| **App activity → Other actions** | **Collected** (Not shared) | No *(Co-Op rooms are ephemeral: purged after 30 min idle)* | **Optional** *(fails silently offline; Co-Op is strictly opt-in)* | **App functionality** | Ranked Adventure & Starfall Summit leaderboard scores, loadouts, and compact watchable replays (`POST /social/runs`), plus opt-in 2–4P Co-Op room sync. |
| **App activity → Other user-generated content** | **Collected** (Not shared) | No | **Optional** *(user chooses whether to edit display name or submit Item Feedback)* | **App functionality** | Optional editable leaderboard display name (≤24 chars, defaults to random 2-word critter name, profanity-filtered + Hide/Report) and optional private in-app Item Feedback notes (≤1,200 chars, deletable via **Clear**). |

---

## 5. Content Rating (IARC) & Target Audience

### Target Audience & Google Play Families Policy (CRITICAL)
- **Target Age Group:** Check **13–15, 16–17, and 18 and over** ONLY.
- **Do NOT check any age band under 13** (Under 5, 6–8, 9–12).
  - *Why:* Including under-13 age bands automatically opts NShapes into the **Google Play Families Policy**, which enforces strict restrictions on third-party analytics SDKs (PostHog is not on Google's Families Self-Certified Ads/Analytics SDK list), external community links (Discord), and user-editable public leaderboard display names — causing automatic review rejection.
- **"Could your store listing unintentionally appeal to children?":** Select **No**.
  - *If Google Play questions the cute animal art style during review:* Point out that NShapes is a deep strategic roguelike deckbuilder / pattern-logic puzzle game (60 weapons, 180 evolutions, 30-node synergy web, 20 Ascension tiers) designed for teen and adult strategy/roguelike players, with zero children-oriented marketing copy or kids-focused onboarding.

### IARC Content Rating Questionnaire
- **Category:** Game
- **Violence:** **Yes → Mild / Cartoon or Fantasy Violence** *(whimsical cartoon animal mascots, abstract damage numbers, zero blood/gore or realistic injury)*.
- **Users Interact Online:** **Yes** — specify accurately:
  - 2–4P online Co-Op uses **preset reaction emotes only** (zero free-text chat, zero voice chat).
  - Global & Friends leaderboards show optional user-editable display names (≤24 chars) protected by a client-side profanity filter and per-row **Hide / Report** moderation controls.
- **Fear / Sexuality / Language / Controlled Substances / Gambling / Shares Location / Digital Purchases (IAPs) / Unrestricted Internet Access:** **No** for all.

---

## 6. Android Permissions & Native Compliance Audit

Verified via `CI=1 npx expo prebuild --clean --no-install` (`app.config.js` & merged `AndroidManifest.xml`):
- **Active permissions (only 3):**
  - `android.permission.INTERNET` — anonymous gameplay analytics, optional Ranks/Leaderboards/Replays, optional 2–4P Co-Op rooms, optional Feedback, and EAS OTA updates.
  - `android.permission.ACCESS_NETWORK_STATE` — standard OS network reachability checks so offline gameplay degrades cleanly.
  - `android.permission.VIBRATE` — tactile haptic feedback (`expo-haptics`, toggleable in Settings).
- **Explicitly blocked/excluded permissions:** `com.google.android.gms.permission.AD_ID`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW` (all in `android.blockedPermissions`), plus `FOREGROUND_SERVICE` excluded via `react-native-audio-api` plugin config.
- **Android 15/16 & Google Play 2025–2026 requirements:** `edgeToEdgeEnabled: true`, `android:appCategory="game"` on `<application>` (Android 16 / targetSdk 36 large-screen portrait-lock exemption), adaptive + monochrome themed icons configured, `targetSdkVersion` API 35+, and 16 KB memory page-size compliance verified across native dependencies.

---

## 7. Personal Developer Account Closed Testing Requirement (12 Testers × 14 Days)

Google Play requires all **personal (individual) developer accounts created on or after November 13, 2023** to complete a Closed Test before the **Production** release track unlocks:

1. **First `.aab` Upload (Manual Once):**
   - Download the signed `.aab` from EAS Build (`npm run mobile:build:android`) and upload it manually once in Play Console under **Test and release → Testing → Internal testing** (or directly to **Closed testing**) to initialize `com.nshapes.app` and enable Google Play App Signing.
   - All subsequent uploads can use `npm run mobile:submit:android` (which targets the `internal` track as `draft` in `eas.json`) once `google-service-account.json` is configured.
2. **Create & Launch a Closed Testing Track:**
   - Go to **Test and release → Testing → Closed testing**, create a release with your verified `.aab`, and send it for Google review.
   - Add testers via an **email list** or **Google Group**, then copy your Play Console **Join on the web** opt-in link.
3. **12 Continuously Opted-In Testers for 14 Days:**
   - The **14-day clock starts ONLY AFTER** your Closed Testing release is reviewed/approved by Google **AND** at least **12 distinct testers** have opted in via your link.
   - **Pro tip:** Recruit **15–18 testers** (friends, family, Discord community) so if 1–2 testers opt out or uninstall early, your active count never drops below 12 and resets the 14-day timer.
   - Encourage testers to actually launch NShapes, play a few levels, and share feedback (pushing at least one real polish update during the 14 days strengthens your Production Access review).
4. **Apply for Production Access:**
   - After 14 continuous days with ≥12 opted-in testers, click **Apply for production** on your Play Console dashboard.
   - Answer Google's **Production Access Questionnaire** thoroughly (how you recruited testers, what devices/modes were tested, concrete feedback collected, and fixes shipped).
   - Google typically reviews Production Access requests within **≤7 days**. Once approved, promote your verified `.aab` to **Production**!
