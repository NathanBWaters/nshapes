# CrazyGames Publishing Runbook — TrioEvo

Concise, end-to-end checklist to build, validate, QA-test, and ship **TrioEvo** from local repo to **CrazyGames Basic Launch** and **Full Launch**.

---

## Step 1: Build & Validate Locally (CLI)

Run these commands from the repository root before uploading anything to CrazyGames:

```bash
# 1. Build the subpath-safe, <1,500-file CrazyGames HTML5 package + flat submission ZIP
npm run crazygames:build

# 2. Validate ZIP structure (index.html at root, <=1,500 files, <=20 MB initial payload,
#    zero root-relative paths, SDK v3 script present) AND verify all 5 art assets
npm run crazygames:validate

# 3. (Optional) Regenerate the 3 covers + 2 muted 15-20s preview videos if art/UI changed:
#    Start a local web dev server on port 8162 in another terminal first for video capture:
#      npx expo start --web --port 8162
npm run crazygames:assets
```

*(Direct script entrypoints if needed: `node scripts/crazygames/build.mjs`, `node scripts/crazygames/validate.mjs --check-assets`, `node scripts/crazygames/generate-covers.mjs`, `node scripts/crazygames/generate-preview-videos.mjs`.)*

### Verify Backend Readiness (Online Co-Op)
- Confirm the latest `workers/coop-room` Cloudflare Worker with CrazyGames CORS origins (`*.game-files.crazygames.com`, `*.crazygames.com`, `app.crazygames.com`, `capacitor://app.crazygames.com`, `*.1001juegos.com`) is deployed before running Co-Op QA in the Preview Tool.

### Output Files Ready for Upload
- **Build ZIP:** `dist-crazygames-submission/trioevo-crazygames.zip`
- **3 Cover PNGs:** `store-assets/crazygames/cover-{landscape-1920x1080,portrait-800x1200,square-800x800}.png`
- **2 Preview MP4s:** `store-assets/crazygames/preview-{landscape-1920x1080,portrait-1080x1620}.mp4`

---

## Step 2: Create Developer Account & Complete Tipalti Billing/Tax (Mandatory Pre-Submission)

CrazyGames blocks game submission until Billing & Tax onboarding is complete.

1. Sign up / sign in at **[developer.crazygames.com](https://developer.crazygames.com/)**.
2. Open **Account → Billing** and complete **Tipalti Steps 1–4**:
   - **Step 1 — Contact & Address:** Enter legal personal or company (PlayAid LLC) details.
   - **Step 2 — Payment Method:** Choose Wire Transfer, ACH / Direct Deposit, eCheck, PayPal — **OR select `"Hold Payments"`** if you want to unblock submission immediately and link a bank account later.
   - **Step 3 — Tax Forms:** Complete the guided Tipalti W-9 / W-8 tax wizard.
   - **Step 4 — Confirmation:** Verify billing status shows active/completed.
   - *(Payout reference: monthly self-billing invoices generated on the 15th for balances `≥ €10`; payouts disburse monthly once unpaid balance reaches `≥ €100`, NET 60 terms.)*

---

## Step 3: Create Game Listing & Upload Build + Art Assets

1. Go to **[developer.crazygames.com/games](https://developer.crazygames.com/games)** → **Add Game**.
2. Paste every field from **[`docs/store/crazygames-portal.md`](./crazygames-portal.md)**:
   - Title (`TrioEvo`), SEO Description, Controls / How to Play, Category (`Puzzle`), Tags, Language (`English`), PEGI 12 confirmation.
   - **Supported Devices:** Desktop, Mobile, Tablet.
   - **Supported Orientations:** Landscape & Portrait.
   - **Multiplayer Lobby Size:** `8`.
   - **Progress Save (CRITICAL):** Select **`Yes, using the Data Module from the CrazyGames SDK`**. *(If left disabled, `SDK.data` throws `dataModuleDisabled` at runtime.)*
3. **Upload Build:** Upload `dist-crazygames-submission/trioevo-crazygames.zip`.
4. **Upload All 5 Art Assets (Art Tab):**
   - Landscape Cover (`cover-landscape-1920x1080.png`)
   - Portrait Cover (`cover-portrait-800x1200.png`)
   - Square Cover (`cover-square-800x800.png`)
   - Landscape Hover Preview (`preview-landscape-1920x1080.mp4`)
   - Portrait Hover Preview (`preview-portrait-1080x1620.mp4`)

---

## Step 4: Mandatory QA in CrazyGames Preview Tool (`crazygames.com/preview`)

Launch the uploaded build inside **[https://crazygames.com/preview](https://crazygames.com/preview)** from your Developer Portal draft and verify EVERY item below before clicking Submit:

- [ ] **Boot, Subpath & Load Speed:** Game boots cleanly under the hosted subpath (`/.../index.html`) in `< 10s` with zero 404s, zero console errors, and all hero puppets, alien bosses, cards, and papercraft icons visible.
- [ ] **Cloud Progress Save (`SDK.data`):** Complete a floor or change a wardrobe item, reload the Preview page, and confirm progress persists with **zero `dataModuleDisabled` errors** in console.
- [ ] **SDK Audio Priority (`muteAudio`):** Toggle CrazyGames' platform mute (`?muteAudio=true` / Preview mute control) and verify **all** music & SFX silence immediately—even if you toggle TrioEvo's in-game mute button back on. Verify the quick-mute button works on the Main Menu and on a fight's pause page.
- [ ] **Gameplay Lifecycle:** Confirm Preview SDK log fires `loadingStop()` on boot, `gameplayStart()` when a live fight begins, `gameplayStop()` on menus/pause/Shop/end screen (and does **not** double-fire or trigger on browser tab blur), and `happytime()` on Boss KO / Summit Peak Victory.
- [ ] **Ads & Basic Launch Resilience (`adsDisabled` / AdBlock):** Verify defeated runs never freeze when ads return `adsDisabled` or `adblock`, and confirm the optional `"Watch Ad: +1 Retry"` button hides cleanly when ads are unavailable (zero dead buttons).
- [ ] **Viewport & Legibility (`800×450`, `1280×720`, Mobile Portrait):** Test `800×450` (minimum desktop iframe — confirm all critical text is `≥ 11px` and unclipped), `1280×720`, and portrait mobile (`390×844`).
- [ ] **Browser UX Guards:** Confirm `Space` / `Arrow` keys and mouse wheel never scroll the outer CrazyGames page, right-click `contextmenu` is suppressed, text cannot be accidentally highlighted (`user-select: none`), and zero `trioevo.com` / Discord / App Store links appear inside the game.
- [ ] **Co-Op & Invite Links:** Tap Play together, send the CrazyGames invite link, and verify that opening it in a second tab joins the team right away with CrazyGames username support.

---

## Step 5: Submit for Basic Launch → Graduate to Full Launch

> **New-Account Submission Guard:** New accounts may have **only 1 game awaiting review or in Basic Launch at a time** (until proven track record: `≥ 3` QA-reviewed games with `≥ 30%` acceptance). **3 consecutive QA rejections trigger a 14-day submission cooldown**—always complete Step 1 + Step 4 first!

1. Click **Submit for Review** on your TrioEvo draft.
2. **Basic Launch (Mandatory Soft Launch — 7 to 21 Days):**
   - Runs until TrioEvo reaches **≥ 7 days live AND ≥ 500 plays** (auto-ends at 21 days if `< 500` plays).
   - Ads are **disabled** during Basic Launch (`adsDisabled` — handled automatically by TrioEvo's SDK adapter).
   - If an early bug hurts metrics, you can use **Restart Basic Launch** once within the first 7 days.
   - **4 KPI Benchmarks CrazyGames Evaluates:**
     | KPI | Target Benchmark |
     |---|---|
     | **Average Playtime** | `10+ minutes` (strong) |
     | **Day 1 Retention** | `10–15%` (strong) |
     | **Gameplay Conversion** (`≥ 1 min` play) | `80%+` (`< 10s` load, `≤ 20 MB` initial payload) |
     | **Cover / Hover Preview CTR** | Top `20%` of Basic Launch games in Puzzle |
3. **Full Launch (Global Catalog & Monetization):**
   - Passing Basic Launch KPIs + Full QA unlocks permanent global placement, **CrazyGames SDK midgame + rewarded video monetization**, and Developer Portal **A/B artwork experiments** to keep optimizing CTR.
