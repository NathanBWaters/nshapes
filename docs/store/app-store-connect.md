# Apple App Store Connect Metadata — TrioEvo

Ready-to-paste metadata, verified character counts, privacy declarations, accessibility nutrition labels, EU DSA trader compliance, age rating answers, and App Review notes for submitting **TrioEvo** (`com.trioevo.app`, Store Version `1.0.0`) to the Apple App Store.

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
| **Copyright** | `2026-2027 PlayAid LLC` |
| **Content Rights** | Contains third-party content? **Yes** → Have all necessary rights? **Yes** *(Select UI/ability icons from Game-icons.net under CC BY 3.0 with attribution on `support.html`; all code, painted paper puppet character rigs, cosmetics, and procedural audio synthesis are original to PlayAid LLC.)* |

---

## 2. Store Listing Copy (Strictly Verified Character Counts)

### Promotional Text *(max 170 chars — editable anytime without a new binary)*
```text
Spot 3 cards, set off huge chains, and climb Summit Peak. 15 heroes, 36 weapons, 72 evolutions, 149 items, and co-op for up to 8. 100% free, no ads.
```
*(148 / 170 characters)*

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
• 36 weapons (each with 2 branching evolutions — 72 evolutions total) and 149 items & crafts. Every climb is a different build.
• After the win, keep going on endless floors and see how far your build can go.
• Stop whenever you like. Your climb is saved, and you start again at the beginning of the floor.

15 HEROES TO WIN WITH
• Three are ready from the start, each with their own power and starting weapons.
• Win with a hero to unlock a friend, a powerful signature item made for the hero you won with, and hats, shades, outfits, and capes to wear.

FOUR DIFFICULTIES
• Relaxed gives you twice the time against gentle foes. Then Standard, Challenging, and Big Brain, which adds one more card trait to every floor.

CLIMB WITH FRIENDS
• Up to 8 players fight the same foe online, joined by a 4-character room code. See who did what, and snap & share a team photo at the top.

MADE FOR EVERYONE
• New players learn in a short interactive demo, one idea at a time.
• High-contrast orange, blue, and purple cards with circles, triangles, and bolts. Colorblind Mode adds O / B / P letters to every card and rule check.
• Larger text, 100% playable muted, and switches for effects, screen shake, and flashes.
• Solo climbs work completely offline.
```
*(1,704 / 4,000 characters)*

### What's New in Version 1.0.0 *(max 4,000 chars)*
```text
Welcome to TrioEvo!
• Climb Summit Peak: six floors, a Shop after each, a boss at the top, and endless floors after that
• 36 weapons with 72 branching evolutions, 149 items & crafts, and 15 heroes
• Four difficulties: Relaxed, Standard, Challenging, and Big Brain
• Win to unlock heroes, signature items, and 191 free wardrobe styles
• Online co-op for up to 8 players, with a shareable team photo at the top
```
*(402 / 4,000 characters)*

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
| **iPhone 6.9" Display** *(REQUIRED)* | `1320 × 2868` (6 scenes) | `store-assets/screenshots/ios-iphone-6.9/*.png` |
| **iPhone 6.5" Display** *(optional fallback)* | `1284 × 2778` (6 scenes) | `store-assets/screenshots/ios-iphone-6.5/*.png` |
| **iPad Pro 13" Display** *(REQUIRED — `supportsTablet: true`)* | `2064 × 2752` (6 scenes) | `store-assets/screenshots/ios-ipad-13/*.png` |

---

## 4. App Privacy ("Privacy Nutrition Label")

100% aligned with `ios.privacyManifests` in `app.config.js` (`PrivacyInfo.xcprivacy`) and `public/privacy.html`:

- **Do you or your third-party partners collect data from this app?** → **Yes**
- **Data Types Collected** *(ALL 6 are **Not Linked to Identity** and **Not Used for Tracking**)*:

| Apple App Privacy Data Type | `PrivacyInfo.xcprivacy` Constant | Purpose(s) | Linked to Identity? | Used for Tracking? | Exact Code Flow |
|---|---|---|---|---|---|
| **Usage Data → Product Interaction** | `NSPrivacyCollectedDataTypeProductInteraction` | **Analytics** | **No** | **No** | Anonymous PostHog balance telemetry (`app_opened`, `fight_ended` via `us.i.posthog.com/batch/` with `$geoip_disable: true` and `$ip: null`); opt-out anytime via **Settings → Gameplay Analytics → OFF**. |
| **Identifiers → User ID** | `NSPrivacyCollectedDataTypeUserID` | **App Functionality**, **Analytics** | **No** | **No** | Random anonymous `installId`, derived non-PII `player_code` (`TRIO-...`), and transient Co-Op session ID (never linked to real name, email, or Apple ID). |
| **Identifiers → Device ID** | `NSPrivacyCollectedDataTypeDeviceID` | **App Functionality**, **Analytics** | **No** | **No** | Persistent random `EAS-Client-ID` sent by `expo-updates` (`u.expo.dev`) for OTA delivery and random install UUID for balance analytics (never IDFA). |
| **Diagnostics → Crash Data** | `NSPrivacyCollectedDataTypeCrashData` | **App Functionality** | **No** | **No** | Compact `Expo-Fatal-Error` recovery header sent by `expo-updates` (`u.expo.dev`) only if the app recovered from a prior fatal crash, strictly for OTA rollback safety. |
| **User Content → Gameplay Content** | `NSPrivacyCollectedDataTypeGameplayContent` | **App Functionality** | **No** | **No** | Opt-in 2–8P private invite-only online Co-Op team sync (`api.trioevo.com`: hero selection, wardrobe loadout, shared combat state, preset cheers — automatically purged after 30 min idle). |
| **User Content → Other User Content** | `NSPrivacyCollectedDataTypeOtherUserContent` | **App Functionality** | **No** | **No** | Optional ≤12-character local friend nickname entered when joining a private 4-char-code Co-Op team (defaults to hero name, client + server profanity-filtered, never stored in a persistent server profile, purged with the room after 30 min idle). |

- **Not Collected:** Zero Location (Precise or Coarse — PostHog GeoIP & client IP are disabled), zero Contacts, zero Financial Info, zero Advertising Data.
- **Tracking / ATT:** `NSPrivacyTracking: false`, zero IDFA, zero third-party ad SDKs, zero cross-app tracking → **App Tracking Transparency (ATT) prompt is NOT required**.
- **Privacy Policy URL:** `https://trioevo.com/privacy`

---

## 5. Accessibility Nutrition Labels (App Store Connect)

Set per device (**iPhone** and **iPad**) under **App Information → Accessibility** in App Store Connect. Only check labels verified across common tasks:

| Accessibility Feature | Claim in App Store Connect? | Verification Evidence |
|---|---|---|
| **Reduced Motion** | **YES** (iPhone & iPad) | `useReducedMotion` syncs natively with iOS Reduce Motion across 50+ animated components (`Card`, `LabMode`, `DopamineCanvas`, `KillCamOverlay`, `DefeatFreezeOverlay`, `PaperHero`, `AlienStandeeRig`, `ScreenTransition`, `SpotlightOverlay`), plus in-app Fight Effects, Shake, and Flash switches. |
| **Differentiate Without Color Alone** | **YES** (iPhone & iPad) | Distinct Circle / Triangle / Bolt shapes, solid/striped/open shadings, checkmark selection, plus **Colorblind Mode** adding `O` / `B` / `P` letters on every playable card, rule check (`LabSetCheck`), and demo coach (`LabDemoCoach`). |
| **Sufficient Contrast** | **YES** (iPhone & iPad) | High-contrast ink-on-cream paper (`12.9:1`), WCAG AA ≥ `4.5:1` across HUD HP bar, modals, labels, and Colorblind Mode card colors. |
| **VoiceOver** | *Leave unchecked for 1.0* | Core buttons/cards/volume sliders have ARIA labels & actions, but real-time combat chains are not yet fully narrated via `announceForAccessibility`. |
| **Voice Control** | *Leave unchecked for 1.0* | — |
| **Larger Text (≥ 200% Dynamic Type)** | *Leave unchecked for 1.0* | In-app `Large` text toggle + capped Dynamic Type scaling prevent clipping, though fixed-geometry card grid doesn't scale ≥ 200%. |
| **Dark Interface** | *Leave unchecked* | Intentional light papercraft theme (`userInterfaceStyle: "light"`). |
| **Captions / Audio Descriptions** | *N/A — leave unchecked* | No spoken dialogue or video cutscenes (100% playable muted). |

---

## 6. Age Rating Questionnaire (Apple 5-Tier System: 4+, 9+, 13+, 16+, 18+)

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
| **Messaging / Chat** | **No** | Private invite-only Co-Op uses preset cheers/emotes only — zero free-text chat and zero voice chat. |
| **User-Generated Content (UGC)** | **No** *(or **Limited** if prompted for private invite-only nicknames)* | Zero public matchmaking or public UGC. Friends joining a private 4-character invite code may optionally set a ≤12-char local nickname (client + server profanity-filtered; leader can remove any member; safety reporting on `support.html`). |
| **AI Assistants / Chatbots** | **No** | — |
| **Shared Location** | **No** | Zero location access or sharing. |
| **Dating and Relationships** | **No** | — |
| **Made for Kids** | **No** | General audience (strategy roguelike); do NOT opt into the Kids Category. |

*(Expected calculated rating: **9+**. You may leave Apple's calculated rating as-is or set a manual minimum of **13+** if desired for alignment with `privacy.html`.)*

---

## 7. EU Digital Services Act (DSA) Trader Status (Required for EU Distribution)

Because **PlayAid LLC** is enrolled in the Apple Developer Program as a US Organization (`D-U-N-S: 150143418`):
1. In App Store Connect → **Business → Agreements / Compliance → Digital Services Act**, complete the **Trader Status Declaration** before submitting (required to distribute in the 27 EU member states).
2. Select **Trader** (standard for an LLC publishing apps), review the D-U-N-S business address pulled automatically by Apple, and verify your public business phone number and email (`nathan@trioevo.com` or `nathan@playaid.app`) via 2FA.
3. **Privacy note:** Apple publicly displays that D-U-N-S address, verified phone, and email on the EU App Store product page only (not US). If you prefer not to publish that address in the EU, you can still submit the declaration and exclude the 27 EU territories under **Pricing and Availability**.

---

## 8. Export Compliance

- `ITSAppUsesNonExemptEncryption` is set to `false` in `app.config.js` (`Info.plist`), so App Store Connect skips manual encryption questionnaires on every upload.
- TrioEvo uses only standard OS HTTPS/WSS (TLS) for optional Co-Op rooms, anonymous balance analytics, and Expo OTA updates (all standard exempt encryption).

---

## 9. App Review Information & Notes

- **Sign-In Required:** **No** (leave unchecked — zero accounts or login anywhere in the app).
- **Contact Information:** Enter PlayAid LLC's contact phone number and `nathan@trioevo.com` in the App Store Connect form.
- **Notes for Reviewer:**

```text
TrioEvo is a 100% free, offline-first pattern-matching roguelike puzzle game with no accounts, no ads, no in-app purchases, and no user-generated text or chat.

Quick test path (no sign-in required):
1. Main Menu -> Tap "Start" (under the "START HERE!" callout). A new player goes straight into a short interactive demo that teaches the 3-card Set rule one idea at a time. It cannot be lost and finishes in ~2 minutes.
2. After the demo, pick a hero and a difficulty (Relaxed, Standard, Challenging, or Big Brain) to climb Summit Peak: six floors with a Shop after each. Progress saves automatically on-device; "Resume" on the Main Menu returns to the start of the current floor.
3. Main Menu -> Tap the Style button (top bar) for the free wardrobe. All 191 styles are earned by playing; there are no IAPs or external payments.
4. Main Menu -> Settings (gear icon): audio mixer & soundtrack picker, Colorblind Mode (with live preview), Text Size, Fight Effects / Shake / Flash switches, "Play the Demo", "Move Your Game" (on-device backup code), Gameplay Analytics opt-out, Privacy Policy, Support & FAQ, and Reset Game.

Testing online co-op (2-8 players):
- Note: "Climb with friends" appears on the Main Menu right after completing the short initial demo.
- Tap "Climb with friends" -> "Invite friends" to generate a private 4-character invite code and open the native iOS Share Sheet. A second device taps "I have a code" and enters those 4 characters.
- Co-Op is private invite-only (zero public matchmaking, zero free-text chat, zero voice chat, preset cheer phrases only). Players default to their hero's name (e.g., Orange Tabby) or may tap "You" to set an optional <=12-char local nickname (profanity-filtered on both client and server; the team leader can remove any member). Room state expires automatically after 30 minutes of inactivity.
- At the end of a climb, "Take a photo" captures the summit crew card and opens the native iOS Share Sheet (allowing players to share or Save Image without needing photo library write permission).

Note on iOS audio:
- All music and sound effects are synthesized live on-device (no bundled audio files) and respect the physical iPhone Ring/Silent switch via AVAudioSession ambient category with mixWithOthers.
```
