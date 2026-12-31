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
Spot 3 cards, set off huge chains, and climb Summit Peak. 15 heroes, 38 weapons, 153 items, and co-op for up to 8. 100% free, no ads.
```
*(133 / 170 characters)*

### Keywords *(max 100 chars — comma-separated, zero spaces, zero trademarks, zero duplication of Name/Subtitle)*
```text
puzzle,card,deckbuilder,trio,combo,coop,multiplayer,offline,brain,logic,indie,shapes,animals,tactics
```
*(Verified: **100 / 100** characters)*

### Description *(max 4,000 chars)*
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

### What's New in Version 1.0.0 *(max 4,000 chars)*
```text
Welcome to TrioEvo!
• Climb Summit Peak: six floors, a Shop after each, a boss at the top, and endless floors after that
• 38 weapons, 153 items, and 15 heroes
• Four difficulties: Relaxed, Standard, Challenging, and Big Brain
• Win to unlock heroes, powerful items, and styles
• Online co-op for up to 8 players, with a team photo at the top
```
*(342 / 4,000 characters)*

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

> **Review before submitting (2026-12-24).** The leaderboards, replays, friend codes and in-app item feedback described in this section were retired with the old modes. The answers below still declare them, so they claim more than the app sends today. `public/privacy.html` is in the same state. Change all three together.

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
| **Contests / Loot Boxes** | **No** | All styles are 100% free. After a win the player picks one of three on show. |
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
1. Main Menu -> Tap "START HERE". A new player goes straight into a short demo that teaches the 3-card rule one idea at a time. It cannot be lost.
2. After the demo, pick a hero and a difficulty to climb Summit Peak: six floors with a Shop after each. The climb is saved on the device; "Resume" on the main menu goes back to the start of the current floor.
3. Main Menu -> Tap the style button (top bar) for the free wardrobe. Styles are earned by playing; there are no IAPs or external payments.
4. Main Menu -> Settings: sound, colorblind mode, text size, effects, "Play the Demo", analytics opt-out, and "Move Your Game" (a backup code).

Testing online co-op (2-8 players):
- Main Menu -> "Climb with friends" -> "Create Co-Op Room" makes a 4-character room code. A second device joins with that code.
- Co-Op uses 6 preset reaction emotes only (no free-text chat, no voice chat, no custom room username prompt). Room state expires automatically after 30 minutes of inactivity.

Note on iOS audio:
- All music and sound effects are synthesized live on-device (no bundled audio files) and respect the physical iPhone Ring/Silent switch via AVAudioSession ambient category.
```
