# Apple App Store Connect Metadata — TrioEvo

Ready-to-paste metadata, verified character counts, privacy declarations, age rating answers, and App Review notes for submitting **TrioEvo** (`com.trioevo.app`, Store Version `1.0.0`) to the Apple App Store.

---

## 1. App Information

| Field | Value |
|---|---|
| **Name** *(max 30 chars)* | `TrioEvo` *(7 / 30 chars)* |
| **Subtitle** *(max 30 chars)* | `Pattern-Matching Roguelike` *(26 / 30 chars)* |
| **Bundle ID** | `com.trioevo.app` |
| **SKU** | `com.trioevo.app` |
| **Primary Language** | English (U.S.) |
| **Primary Category** | Games — **Puzzle** |
| **Secondary Category** | Games — **Card** |
| **Made for Kids** | **No** (General Audience) |
| **Pricing & Availability** | **Free** (No In-App Purchases, No Ads) |
| **Copyright** | `2026 PlayAid LLC` |
| **Content Rights** | Contains third-party content? **Yes** → Have all necessary rights? **Yes** *(Select UI/ability icons from Game-icons.net under CC BY 3.0 with attribution on `support.html`; all code, 16-bone skeletal character rigs, cosmetics, and procedural audio synthesis are original to PlayAid LLC.)* |

---

## 2. Store Listing Copy (Strictly Verified Character Counts)

### Promotional Text *(max 170 chars — editable anytime without a new binary)*
```text
14 animal fighters, 60 relic weapons, 180 evolutions & 2-4P Co-Op! Match 3-card trios across a 5-world Adventure, Starfall Summit & Free Play — 100% free.
```
*(Verified: **154 / 170** characters)*

### Keywords *(max 100 chars — comma-separated, zero spaces, zero trademarks, zero duplication of Name/Subtitle)*
```text
puzzle,card,deckbuilder,trio,combo,coop,multiplayer,offline,brain,logic,indie,shapes,animals,tactics
```
*(Verified: **100 / 100** characters)*

### Description *(max 4,000 chars)*
```text
Spot 3-card trios. Parry boss attacks. Build screen-clearing critter combos.

TrioEvo is a fast, tactile pattern-matching roguelike inspired by classic trio-matching card puzzles — supercharged with 14 playable animal fighters, 60 Armory weapons, 180 weapon evolutions, and a 30-node synergy web. Play 100% free with zero ads, zero paywalls, zero in-app purchases, and zero accounts required.

THREE COMPLETE WAYS TO PLAY
• Adventure Mode — Journey across 5 handcrafted worlds and 59 campaign stages from Sunny Meadow to Starfall Summit. Collect Golden Keys to rescue 13 caged animal friends, land timed Counter-Parries to stagger bosses, invest in personal fighter Skill Webs, and awaken weapon evolutions at Camp.
• Starfall Summit (Solo & 2–4P Online Co-Op) — Climb a replayable roguelike gauntlet packed with branching routes, shops, campfires, 12 mystery events, 20 Ascension tiers, Endless scaling, and Daily Climbs with rotating mutators. Team up with 2–4 players via a 4-character room code for shared boss HP, Quick-Gifts, preset emotes, and survive-to-revive rescues.
• Free Play — Practice at your own pace in Zen Endless across 4 difficulty tiers (2 to 5 card features) with streaks and Fastest 10-Set Sprints, or chase Starfall medals in a deterministic Daily 3-Minute Score Attack.

FREE STYLE STORE, RANKS & WATCHABLE REPLAYS
• Free Style Store — Dress up all 14 critters with 58 hand-inked hats, shades, neckwear, outfits, capes, and props plus swappable eye styles and emotes — 100% free, zero microtransactions.
• Ranks & Replays — Optional zero-login Global and Friends leaderboards (Damage/Min, Fastest Win, Biggest Hit), 6-character Friend Codes, Copy Build, and live watchable fight replays.

BUILT FOR CLARITY, ACCESSIBILITY & GAME FEEL
• 6 live-synthesized adaptive soundtracks (plus an in-app Audio Studio & Mixer), procedural weapon and fighter voices, and crisp tactile haptics.
• Colorblind-friendly by default (high-contrast Tangerine Orange, Electric Blue & Berry Pink with Circle, Triangle & Bolt shapes), plus Colorblind Mode (O / B / P and card-stock corner badges with a live 3-card preview), Normal/Large Text Size, and Fight Effects, Screen Shake & Screen Flash toggles.
• Offline-first on iPhone and iPad with instant local saves and portable Save Backup Codes.
```
*(Verified: **2,298 / 4,000** characters)*

### What's New in Version 1.0.0 *(max 4,000 chars)*
```text
Welcome to TrioEvo v1.0!
• Full 5-World Adventure Campaign (59 stages) with 14 playable animal fighters, Golden Key rescues, Skill Webs, and Camp
• 60 Armory weapons, 180 weapon evolutions, real-time Counter-Parries, and a 30-node Synergy Graph
• Starfall Summit Roguelike Climb with 20 Ascension tiers, Daily Climbs, Endless Mode, and 2–4 Player Online Co-Op
• Free Play Zen Endless (4 difficulties) and Daily 3-Minute Score Attack
• 100% Free Style Store (58 cosmetics), zero-login Ranks & Watchable Replays, 6 adaptive soundtracks, Colorblind Mode, and offline-first local saves
```
*(Verified: **581 / 4,000** characters)*

### URLs *(all verified HTTP 200 live on Cloudflare Workers — `trioevo.com`)*
- **Support URL:** `https://trioevo.com/support`
- **Marketing URL:** `https://trioevo.com/`
- **About / Publisher URL:** `https://trioevo.com/about`
- **Privacy Policy URL:** `https://trioevo.com/privacy`
- **Developer Contact Email:** `nathan@trioevo.com` *(PlayAid LLC corporate: `nathan@playaid.app`)*

---

## 3. Screenshots & Device Assets

Generated reproducibly via `npm run store:assets` and `npm run store:screenshots` (all opaque RGB PNGs, `colorType=2`, zero alpha channel, zero dev/debug UI):

| Asset Class | Required Dimensions | Repo Path |
|---|---|---|
| **App Icon** *(bundled in `.ipa`)* | `1024 × 1024` opaque RGB PNG | `assets/icon.png` |
| **iPhone 6.9" Display** | `1320 × 2868` (6 scenes) | `store-assets/screenshots/ios-iphone-6.9/*.png` |
| **iPhone 6.5" Display** | `1284 × 2778` (6 scenes) | `store-assets/screenshots/ios-iphone-6.5/*.png` |
| **iPad Pro 13" Display** *(REQUIRED — `supportsTablet: true`)* | `2064 × 2752` (6 scenes) | `store-assets/screenshots/ios-ipad-13/*.png` |

---

## 4. App Privacy ("Privacy Nutrition Label")

Must stay 100% aligned with `ios.privacyManifests` in `app.config.js` (`PrivacyInfo.xcprivacy`) and `public/privacy.html`:

- **Do you or your third-party partners collect data from this app?** → **Yes**
- **Data Types Collected** *(ALL are **Not Linked to Identity** and **Not Used for Tracking**)*:

| Apple App Privacy Data Type | `PrivacyInfo.xcprivacy` Constant | Purpose(s) | Linked to Identity? | Used for Tracking? | Exact Code Flow |
|---|---|---|---|---|---|
| **Usage Data → Product Interaction** | `NSPrivacyCollectedDataTypeProductInteraction` | **Analytics** | **No** | **No** | Anonymous PostHog balance telemetry (`app_opened`, `fight_ended`, rare `fight_rated` via `us.i.posthog.com/batch/`); opt-out anytime via **Settings → Gameplay Analytics → OFF**. |
| **Identifiers → User ID** | `NSPrivacyCollectedDataTypeUserID` | **App Functionality**, **Analytics** | **No** | **No** | Random anonymous `installId`, derived `player_code` (`TRIO-...`), zero-login device `playerId` & 6-char `friendCode`, and transient Co-Op session ID (never linked to real name, email, or Apple ID). |
| **User Content → Gameplay Content** | `NSPrivacyCollectedDataTypeGameplayContent` | **App Functionality** | **No** | **No** | Automatic background ranked run scores, equipped builds, and compact watchable replays uploaded to SocialHub (`api.trioevo.com`), plus opt-in online Co-Op combat sync (auto-purged after 30 min idle). |
| **User Content → Other User Content** | `NSPrivacyCollectedDataTypeOtherUserContent` | **App Functionality** | **No** | **No** | Optional custom leaderboard display name (≤24 chars, defaults to random 2-word critter name, profanity-filtered) and optional private in-app Item Feedback notes (≤1,200 chars, deletable via **Clear**). |

- **Tracking / ATT:** `NSPrivacyTracking: false`, zero IDFA, zero third-party ad SDKs, zero cross-app tracking → **App Tracking Transparency (ATT) prompt is NOT required**.
- **Privacy Policy URL:** `https://trioevo.com/privacy`

---

## 5. Age Rating Questionnaire (Updated 2025/2026 Apple 5-Tier System)

Apple's updated age rating scale uses **4+**, **9+**, **13+**, **16+**, and **18+** alongside expanded capability & in-app control disclosures:

| Questionnaire Section / Item | Answer | Notes |
|---|---|---|
| **Cartoon or Fantasy Violence** | **Infrequent/Mild** | Whimsical cartoon animal fighters & abstract card-combo damage numbers; zero blood, gore, or realistic harm. |
| **Realistic Violence** | None | — |
| **Prolonged Graphic or Sadistic Realistic Violence** | None | — |
| **Profanity or Crude Humor** | None | — |
| **Mature/Suggestive Themes** | None | — |
| **Horror/Fear Themes** | None | — |
| **Medical/Treatment Information / Wellness** | None | — |
| **Alcohol, Tobacco, or Drug Use or References** | None | — |
| **Simulated Gambling** | None | No real money, casino betting, or loot boxes. |
| **Sexual Content and Nudity / Graphic Sexual Content** | None | — |
| **Contests / Loot Boxes** | **No** | All 58 Style Store cosmetics are 100% free and non-randomized. |
| **Unrestricted Web Access** | **No** | No in-app web browser; external links (`Privacy Policy`, `Support`, `Guide`, `Discord`) open in Safari via `Linking.openURL`. |
| **Advertising** | **No** | Zero ads or ad networks. |
| **Messaging / Chat** | **No** | Co-Op uses 6 preset reaction emotes only — zero free-text chat or voice chat. |
| **User-Generated Content (UGC)** | **Yes** *(if prompted for public display names)* / **Limited** | Players may optionally edit a 24-char leaderboard display name (client-side profanity filter + per-row **Hide / Report** control in **Ranks**). If Apple's questionnaire separates "Unrestricted UGC" vs "Moderated/Limited", select the option reflecting moderated display names with reporting & blocking. |
| **AI Assistants / Chatbots** | **No** | — |
| **Shared Location** | **No** | Zero location access or sharing. |
| **Dating and Relationships** | **No** | — |
| **Made for Kids** | **No** | General audience (strategy roguelike); do NOT opt into the Kids Category. |

*(Expected calculated rating: **9+** or **13+** depending on Apple's mild cartoon violence / leaderboard display-name threshold. You may also leave Apple's calculated rating as-is or set a manual minimum age of **13+** if desired for alignment with `privacy.html`.)*

---

## 6. Export Compliance

- `ITSAppUsesNonExemptEncryption` is set to `false` in `app.config.js` (`Info.plist`), so App Store Connect skips manual encryption questionnaires on every upload.
- TrioEvo uses only standard OS HTTPS/WSS (TLS) for anonymous gameplay analytics, optional leaderboards/replays, optional Co-Op rooms, optional feedback submissions, and Expo OTA updates (all standard exempt encryption).

---

## 7. App Review Information & Notes

- **Sign-In Required:** **No** (leave unchecked — zero accounts or login anywhere in the app).
- **Contact Information:** Enter PlayAid LLC's contact phone number and `nathan@trioevo.com` in the App Store Connect form.
- **Notes for Reviewer:**

```text
TrioEvo is a 100% free, offline-first pattern-matching roguelike puzzle game with no accounts, no ads, and no in-app purchases.

Quick test path (no sign-in required):
1. Main Menu -> Tap "Play" to enter Adventure Mode. World 1-1 walks through the 3-card trio-matching rules interactively (for each active card feature, select 3 cards that are all the same or all different).
2. Main Menu -> Tap "Starfall Summit" to explore the Solo & Daily roguelike climb (branching map, shops, campfires, events, Ascension tiers).
3. Main Menu -> Tap "Free Play" to try Zen Endless (4 difficulty presets) and the Daily 3-Minute Score Attack.
4. Main Menu -> Tap "Style" (top bar) to verify the 100% free cosmetic wardrobe (58 hats, shades, neckwear, outfits, capes, and props plus eye styles and emotes — zero IAPs or external payment links).
5. Main Menu -> Tap "Ranks" (top bar) to inspect zero-login Global & Friends leaderboards, watchable fight replays, profanity-filtered display names, and per-row Hide / Report moderation controls.
6. Main Menu -> Tap "Settings" (top bar) to verify Music/SFX/Haptics, 6 adaptive soundtracks, Audio Studio & Mixer, Colorblind Mode (with live 3-card preview), Text Size, Save Backup Codes, in-app Feedback, Gameplay Analytics opt-out, Privacy Policy, Support & FAQ, and Reset Game.

Testing Starfall Summit 2-4P Online Co-Op:
- Open Starfall Summit -> switch to "Co-Op" -> tap "Create Co-Op Room" to generate a 4-character room code (works solo up to the waiting lobby, or join from a second device with the 4-character code to start a party climb).
- Co-Op uses 6 preset reaction emotes only (no free-text chat, no voice chat, no custom room username prompt). Room state expires automatically after 30 minutes of inactivity.

Note on iOS audio:
- All music and sound effects are synthesized live on-device (no bundled audio files) and respect the physical iPhone Ring/Silent switch via AVAudioSession ambient category.
```
