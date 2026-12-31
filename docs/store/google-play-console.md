# Google Play Console Metadata — TrioEvo

Ready-to-paste metadata, verified character counts, graphics manifest, Data Safety form answers, IARC content rating guide, Target Audience guidance, and Closed Testing playbook for publishing **TrioEvo** (`com.trioevo.app`, Store Version `1.0.0`) on Google Play.

---

## 1. App Details & Declarations

| Field | Value |
|---|---|
| **App Name** *(max 30 chars)* | `TrioEvo` *(7 / 30 chars)* |
| **Package Name** | `com.trioevo.app` |
| **Default Language** | English (United States) — `en-US` |
| **App or Game** | **Game** |
| **Category** | **Puzzle** |
| **Tags** *(select up to 5)* | `Puzzle`, `Card`, `Roguelike`, `Offline`, `Co-op` *(or `Single player`)* |
| **Free or Paid** | **Free** |
| **Contains Ads** | **No** *(zero ad SDKs, zero `AD_ID` permission)* |
| **In-App Purchases** | **No** *(every hero, item and style is 100% free)* |
| **App Access** | **All functionality is available without special access** *(zero login, zero accounts, zero paywalls)* |

---

## 2. Store Listing Copy (Strictly Verified Character Counts)

### Short Description *(max 80 chars)*
```text
Spot 3 cards, set off huge chains, and climb Summit Peak, solo or with friends.
```
*(79 / 80 characters)*

### Full Description *(max 4,000 chars)*
```text
Spot three cards. Start a chain. Climb Summit Peak.

TrioEvo is a fast pattern-matching roguelike. Find three cards that are all the same or all different, and your weapons and items go off: blasts, lasers, fire, echoes, and links that set each other off across the board. Then spend your coins in the Shop and build something even wilder. 100% free, with no ads, no in-app purchases, and no account.

ONE MOUNTAIN, SIX FLOORS
• Every floor has a foe, a clock, and a Shop after it. A boss waits at the top.
• 38 weapons, each with an evolution, and 153 items. Every climb is a different build.
• After the win, keep going on endless floors and see how far your build can go.
• Stop whenever you like. Your climb is saved, and you start again at the beginning of the floor.

15 HEROES TO WIN WITH
• Three are ready from the start, each with their own power and starting weapons.
• Win with a hero to unlock a friend, a powerful item made for the hero you won with, and hats, shades, outfits, and capes to wear.

FOUR DIFFICULTIES
• Relaxed gives you twice the time against gentle foes. Then Standard, Challenging, and Big Brain, which adds one more card trait to every floor.

CLIMB WITH FRIENDS
• Up to 8 players fight the same foe online, joined by a 4-character room code. See who did what, and take a team photo at the top.

MADE FOR EVERYONE
• New players learn in a short demo, one idea at a time.
• High-contrast orange, blue, and pink cards with circles, triangles, and bolts. Colorblind Mode adds letters to the cards.
• Larger text, and switches for effects, screen shake, and flashes.
• Solo climbs work offline.
```
*(1,622 / 4,000 characters)*

### Contact & Legal URLs *(all verified HTTP 200 live on Cloudflare Workers — `trioevo.com`)*
- **Privacy Policy URL:** `https://trioevo.com/privacy`
- **Website / About Publisher URL:** `https://trioevo.com/about` *(PlayAid LLC)*
- **Support URL:** `https://trioevo.com/support`
- **Developer Email:** `nathan@trioevo.com`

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

> **Review before submitting (2026-12-24).** The leaderboards, replays, friend codes and in-app item feedback described in this section were retired with the old modes. The answers below still declare them, so they claim more than the app sends today. `public/privacy.html` is in the same state. Change all three together.

100% consistent with `public/privacy.html` and Apple App Privacy (`docs/store/app-store-connect.md`):

### Overview Questions
| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** *(HTTPS/WSS to `us.i.posthog.com`, `api.trioevo.com`, and `u.expo.dev`)* |
| Do you provide a way for users to request that their data is deleted? | **Yes** *(No account is created; users can opt out of analytics in **Settings → Gameplay Analytics**, delete Item Feedback via **Clear**, erase local saves via **Settings → Reset Game**, or request server-side deletion using their **Player ID** via `https://trioevo.com/support` or `nathan@trioevo.com`.)* |
| Does your app allow users to create an account? | **No** *(zero login, zero passwords/emails)* |
| Advertising ID (`AD_ID`) permission declaration | **No** *(app does not use advertising ID or serve ads)* |

### Data Types Collected *(Select ONLY these 4 items; mark ALL as **Collected** and **NOT Shared**)*

| Google Play Category → Data Type | Collected / Shared | Processed Ephemerally? | Required or Optional? | Purpose(s) | Exact Code Flow |
|---|---|---|---|---|---|
| **App activity → App interactions** | **Collected** (Not shared) | No | **Optional** *(opt-out in Settings → Gameplay Analytics)* | **Analytics** | PostHog `app_opened`, `fight_ended`, and rare retrospective `fight_rated` balance telemetry (`us.i.posthog.com/batch/`). |
| **Device or other IDs → Device or other IDs** | **Collected** (Not shared) | No | **Optional** for analytics *(opt-out in Settings)*; functional when online for Ranks/Co-Op | **App functionality**, **Analytics** | Random anonymous `installId`, derived `player_code` (`TRIO-...`), zero-login device `playerId` & 6-char `friendCode`, and transient Co-Op session ID. **Never Advertising ID / GAID.** |
| **App activity → Other actions** | **Collected** (Not shared) | No *(Co-Op rooms are ephemeral: purged after 30 min idle)* | **Optional** *(fails silently offline; Co-Op is strictly opt-in)* | **App functionality** | Ranked Adventure & Starfall Summit leaderboard scores, loadouts, and compact watchable replays (`POST /social/runs`), plus opt-in 2–8P Co-Op room sync. |
| **App activity → Other user-generated content** | **Collected** (Not shared) | No | **Optional** *(user chooses whether to edit display name or submit Item Feedback)* | **App functionality** | Optional editable leaderboard display name (≤24 chars, defaults to random 2-word critter name, profanity-filtered + Hide/Report) and optional private in-app Item Feedback notes (≤1,200 chars, deletable via **Clear**). |

---

## 5. Content Rating (IARC) & Target Audience

### Target Audience & Google Play Families Policy (CRITICAL)
- **Target Age Group:** Check **13–15, 16–17, and 18 and over** ONLY.
- **Do NOT check any age band under 13** (Under 5, 6–8, 9–12).
  - *Why:* Including under-13 age bands automatically opts TrioEvo into the **Google Play Families Policy**, which enforces strict restrictions on third-party analytics SDKs (PostHog is not on Google's Families Self-Certified Ads/Analytics SDK list), external community links (Discord), and user-editable public leaderboard display names — causing automatic review rejection.
- **"Could your store listing unintentionally appeal to children?":** Select **No**.
  - *If Google Play questions the cute animal art style during review:* Point out that TrioEvo is a deep strategic roguelike deckbuilder / pattern-logic puzzle game (38 weapons, 153 items, four difficulties) designed for teen and adult strategy/roguelike players, with zero children-oriented marketing copy or kids-focused onboarding.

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
  - `android.permission.INTERNET` — anonymous gameplay analytics, optional Ranks/Leaderboards/Replays, optional 2–8P Co-Op rooms, optional Feedback, and EAS OTA updates.
  - `android.permission.ACCESS_NETWORK_STATE` — standard OS network reachability checks so offline gameplay degrades cleanly.
  - `android.permission.VIBRATE` — tactile haptic feedback (`expo-haptics`, toggleable in Settings).
- **Explicitly blocked/excluded permissions:** `com.google.android.gms.permission.AD_ID`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW` (all in `android.blockedPermissions`), plus `FOREGROUND_SERVICE` excluded via `react-native-audio-api` plugin config.
- **Android 15/16 & Google Play 2025–2026 requirements:** `edgeToEdgeEnabled: true`, `android:appCategory="game"` on `<application>` (Android 16 / targetSdk 36 large-screen portrait-lock exemption), adaptive + monochrome themed icons configured, `targetSdkVersion` API 35+, and 16 KB memory page-size compliance verified across native dependencies.

---

## 7. Personal Developer Account Closed Testing Requirement (12 Testers × 14 Days)

Google Play requires all **personal (individual) developer accounts created on or after November 13, 2023** to complete a Closed Test before the **Production** release track unlocks:

1. **First `.aab` Upload (Manual Once):**
   - Download the signed `.aab` from EAS Build (`npm run mobile:build:android`) and upload it manually once in Play Console under **Test and release → Testing → Internal testing** (or directly to **Closed testing**) to initialize `com.trioevo.app` and enable Google Play App Signing.
   - All subsequent uploads can use `npm run mobile:submit:android` (which targets the `internal` track as `draft` in `eas.json`) once `google-service-account.json` is configured.
2. **Create & Launch a Closed Testing Track:**
   - Go to **Test and release → Testing → Closed testing**, create a release with your verified `.aab`, and send it for Google review.
   - Add testers via an **email list** or **Google Group**, then copy your Play Console **Join on the web** opt-in link.
3. **12 Continuously Opted-In Testers for 14 Days:**
   - The **14-day clock starts ONLY AFTER** your Closed Testing release is reviewed/approved by Google **AND** at least **12 distinct testers** have opted in via your link.
   - **Pro tip:** Recruit **15–18 testers** (friends, family, Discord community) so if 1–2 testers opt out or uninstall early, your active count never drops below 12 and resets the 14-day timer.
   - Encourage testers to actually launch TrioEvo, play a few levels, and share feedback (pushing at least one real polish update during the 14 days strengthens your Production Access review).
4. **Apply for Production Access:**
   - After 14 continuous days with ≥12 opted-in testers, click **Apply for production** on your Play Console dashboard.
   - Answer Google's **Production Access Questionnaire** thoroughly (how you recruited testers, what devices/modes were tested, concrete feedback collected, and fixes shipped).
   - Google typically reviews Production Access requests within **≤7 days**. Once approved, promote your verified `.aab` to **Production**!
