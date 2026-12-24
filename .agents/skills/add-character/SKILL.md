---
name: add-character
description: >-
  End-to-end master playbook for adding a new playable fighter to TrioEvo from
  concept to shipped CI. Use whenever adding, renaming, migrating, or auditing
  a playable character across core types, migration & Co-Op allowlists,
  passives, 5–6 branch skill webs, Golden Rescue Map Keys, Mashimaro 16-bone
  skeletal rigs, procedural audio voices, HUD/Card/modal layouts, Starfall
  Summit kits, balance bots, Balance Eras, and verification gates.
---

# Add Character (End-to-End Playable Fighter Playbook)

> **Heroes are painted paper puppets now.** For art, face, personality and motion follow "Add a hero" in [docs/heroes.md](../../../docs/heroes.md) instead of the vector rig steps below (`parts`, `SPECIES_CODE`, `FaceRig`). The gameplay, passives, registry and test steps still apply.

## Core rule

```
NO PLAYABLE FIGHTER IS DONE UNTIL EVERY REGISTRY, MAP KEY, UNIQUE AUDIO VOICE,
BOT PILOT, /dev/rig-studio VISUAL AUDIT, BALANCE ERA RECORD, AND CI GATE PASSES.
```

Playable fighters touch every layer of TrioEvo—core types, migration whitelists, Cloudflare Workers Co-Op allowlists, combat rules, skill webs, road rescue keys, pure-code Mashimaro 2.5D skeletal rigs, procedural Tier B audio voices, Starfall Summit starter kits, headless balance bots, and mobile/desktop layouts. Every canonical roster union & runtime whitelist (`CharacterName`, `CANONICAL_FIGHTER_LIST`, `COOP_FIGHTER_NAMES`) derives from `src/utils/fighterRoster.ts`, and `src/coop/protocol.ts` forwards valid new fighter names on the wire.

### Companion skills (read alongside this playbook)

| Need | Skill |
|---|---|
| Concept art, canonical Mashimaro references, image models & 16-bone skeletal rig | [character-art-rig](../character-art-rig/SKILL.md) |
| `+/-` trade-off passives, 5–6 branch radial skill webs, 30-node synergy & bot balancing | [character-passives-synergy](../character-passives-synergy/SKILL.md) |
| Power rankings (`1.00×`), real-enemy gauntlets, PostHog blending & Balance Eras | [balance-analysis](../balance-analysis/SKILL.md) |
| Capturing & verifying any new fight FX, HUD pulse, or rig emote motion | [motion-loop](../motion-loop/SKILL.md) |

---

## 1. End-to-End Execution Order (8 Phases)

Execute phases in order so TypeScript exhaustiveness catches every downstream map cleanly:

| Phase | Scope | Key Outputs |
|---|---|---|
| **1. Design** | Core `+/-` trade-off passive, 5–6 branch radial skill web, species silhouette & icon | Concept signed off against [character-passives-synergy](../character-passives-synergy/SKILL.md); unused `IconName` verified in `src/components/Icon.tsx` |
| **2. Core Types & Allowlists** | `src/types.ts`, `fighterMigration.ts`, `coop/protocol.ts`, `gameDefinitions.ts`, `storage.ts`, `adventure/types.ts`, `loadout.ts` | Canonical `CharacterName`, `PassiveId`, `PassiveState`, `Card` fields, `RunEventType`, save & Co-Op allowlists |
| **3. Combat Engine & DSL** | `engine/{passives,run,sets,cardPredicates,surge,fight}.ts`, `rules/{types,engine}.ts`, `data/synergyAudit.ts`, `GameBoard.tsx` | Synchronous, pause-safe, deterministic passive hooks + rule primitives + Synergy Honesty mappings |
| **4. Roster, Skill Web & Keys** | `data/{fighters,passives,skillTrees,mapKeys,mechanics,story}.ts`, `coach.ts`, `SpotlightOverlay.tsx` | `FighterDef`, `PASSIVE_TUNING`, 24-node web (`scaleCosts` → `TREE_BUDGET`), 1:1 Golden Rescue Key, companion voice |
| **5. Art, Rig & Audio** | `src/rig/*`, `fighterRegistry.tsx`, `app/dev/rig-studio.tsx`, `src/audio/{fighterVoices,defaults,nativeBridge}.ts` | Pure-code Mashimaro 16-bone rig ([character-art-rig](../character-art-rig/SKILL.md)) + unique `<= 2400 Hz` Tier B vocal timbre |
| **6. HUD, Cards, FX & Modals** | `AdventureRun.tsx`, `Card.tsx`, `MultiplierIgnition.tsx`, `fx/catalog.ts`, `fightReplayText.ts`, `HighlightStageModal.tsx`, `SkillTree.tsx`, `UnlockReveal.tsx`, `HudInspector.tsx`, `StoryIntro.tsx`, `StoryEndingModal.tsx`, `StyleStoreModal.tsx` | Live `PassiveChip`, card visuals, exact Set breakdown math, zero-overflow scaling across mobile & desktop |
| **7. Spire, Bots & Balance** | `spire/data/encounters.ts`, `spire/engine/runState.ts`, `balance/redTeam.ts`, `engine/{bot,botBuilds}.ts` | Starter kit, fighter `wanted_tags`, signature synergies, competent AI pilot, `balance:power` parity |
| **8. Tests, Era & CI** | Unit/component tests, Playwright E2E, `/dev/rig-studio` visual check, `balance:era:record`, `package.json` patch bump | Green `verify:guardrails`, `test:fast`, E2E suites, and GitHub Actions `verify:ci` |

---

## 2. Master Registry & Touchpoint Checklist

Every file below must be checked or updated for every new playable fighter.

### 2.1 Core Types, Migrations & Network Allowlists

| File | Exact Symbol(s) | Requirement / Silent Failure Trap |
|---|---|---|
| `src/utils/fighterRoster.ts` | `CANONICAL_FIGHTER_LIST`, `LEGACY_FIGHTER_NAME_MAP` | **SINGLE SOURCE OF TRUTH:** Add canonical display name here. Automatically updates `CharacterName` (`src/types.ts`), `migrateCharacterName()` (`src/utils/fighterMigration.ts`), and `COOP_FIGHTER_NAMES` (`src/coop/protocol.ts`). Also register legacy aliases here if renaming a fighter. |
| `src/types.ts` | `CharacterName`, `Card` | `CharacterName` derives automatically from `CanonicalFighterName` in `src/utils/fighterRoster.ts`. Add optional per-card mechanic fields (`cairnTier`, `emberUntil`, `veiled`, etc.). **Never reuse `onFire` for lingering timers or `isFaceDown` for selectable cards.** |
| `src/coop/protocol.ts` | `COOP_FIGHTER_NAMES`, `parseWireFighterName` | `COOP_FIGHTER_NAMES` aliases `CANONICAL_FIGHTER_LIST` directly, and `parseWireFighterName` forwards valid fighter names. Redeploy `workers/coop-room` (`npm --prefix workers/coop-room run deploy`) when protocol logic changes, and run `npm run test:coop:worker`. |
| `src/utils/gameDefinitions.ts` | `CHARACTERS` | Add Free Play `Character` entry (`name`, `icon`, `description`, `color`, `ability`). Consumed by Free Play, `skeletalRig.test.tsx`, `fighters.test.tsx`, and `artAndSilhouettes.test.tsx`. |
| `src/utils/storage.ts` | `DEFAULT_UNLOCKED`, `LOCKED_ORDER` | Keep `DEFAULT_UNLOCKED` at `['Orange Tabby']`; append new fighters to `LOCKED_ORDER` for Classic/Free Play unlock order. |
| `src/adventure/types.ts` | `PassiveId`, `PassiveState`, `FighterDef`, `RunEventType` | Add new `PassiveId`(s) and per-fight `PassiveState` fields. Keep `FighterDef.passives` supporting both 1-root (`readonly [PassiveId]`) and legacy 2-root (`readonly [PassiveId, PassiveId]`) fighters. Register any new `RunEventType` entries for FX & replays. |
| `src/adventure/loadout.ts` | `fighterPassives()` | Must return `readonly PassiveId[]` / `FighterDef['passives']` cleanly for 1- or 2-passive fighters. |
| `src/components/Icon.tsx` | `ICON_REGISTRY` | Verify the fighter's `IconName` (and every skill-tree node icon) is registered and **zero playable fighters share an icon**. If adding an on-disk SVG from `assets/icons/`, add the 2-line import + key and run `npm run validate:icons`. |

### 2.2 Adventure Data, Skill Webs, Map Keys & Narrative

| File | Exact Symbol(s) | Requirement |
|---|---|---|
| `src/adventure/data/fighters.ts` | `FIGHTERS`, `FIGHTER_RESCUE_BADGES` | Add `FighterDef` (`name`, `icon`, `signature`, `blurb`, `passives`) + a crisp 1–2 word road rescue badge in `FIGHTER_RESCUE_BADGES` for every non-starting fighter. |
| `src/adventure/data/passives.ts` | `PASSIVE_TUNING`, `TEXT`, `META`, `PASSIVES` | All three maps are exhaustive `Record<PassiveId, ...>`. Put every tunable number in `PASSIVE_TUNING[pid]` (flat dot-keys like `'cairn.stepBounty'`) so skill nodes tweak them via `modifiers.passiveTuning` and `HudInspector.tsx` displays live values via `describePassive(pid, liveTuning)`. |
| `src/adventure/data/mechanics.ts` | `MECHANICS` (`fighter_<slug>`) | Add a `kind: 'fighter'` entry matching `FighterDef.signature` (used by `createMaxedSave()`, coach marks, and codex). |
| `src/adventure/data/skillTrees.ts` | `SLUG`, `TREES` | Add unique lowercase slug to `SLUG` and the 24-node radial web to `TREES` (see [character-passives-synergy](../character-passives-synergy/SKILL.md)). Use `cap-` key prefixes for capstones so `botBuilds.ts` discovers them. |
| `src/adventure/data/mapKeys.ts` | `MAP_KEYS` | Add exactly **1** Golden Rescue Key per new rescuable fighter (see Section 3 for placement law). |
| `src/adventure/data/story.ts` | `STORY_CAPTIVE_FRIENDS`, `STORY.welcome` | Keep intro/rescue copy honest about roster count (avoid hardcoding `"5 friends"` if roster grew) and check `StoryIntro.tsx` layout + `__tests__/wave3OnboardingStory.test.tsx`. |
| `src/adventure/coach.ts` | `COMPANION_VOICES` | Exhaustive `Record<CharacterName, CompanionVoice>` — add in-character encouragement/coaching lines. |
| `src/spotlight/SpotlightOverlay.tsx` | `SHORT_SPEAKER_NAME` | Add a short speaker label if the fighter's full name is long (`>= 14` chars). |

### 2.3 Mashimaro Skeletal Rig, Legacy Metadata & Procedural Audio

| File | Exact Symbol(s) | Requirement |
|---|---|---|
| `src/rig/types.ts` | `RIG_CHARACTER_IDS`, `RigCharacterName`, `CHARACTER_NAME_TO_RIG_ID`, `RIG_ID_TO_CHARACTER_NAME`, `IdleQuirkKind` | Register canonical snake_case `RigCharacterId`, bidirectional name maps, and species idle quirk (see [character-art-rig](../character-art-rig/SKILL.md)). |
| `src/rig/mannequin.ts` | `DEFAULT_PERSONALITIES` | Add `PersonalityProfile` (`tempoScale`, `squashElasticity`, `secondaryStiffness`, `secondaryDamping`, `idleQuirk`, `defaultAdditiveTilt`). |
| `src/rig/characters/<id>.ts` & `index.ts` | `CHARACTERS`, `CHARACTERS_BY_ID` | Author pure-TS Phase-4 16-bone Mashimaro mochi rig passing `validateCharacterSockets`, zero default clothes, exported in `index.ts`. |
| `src/rig/SkeletalRigRenderer.tsx` | `SPECIES_CODE` + worklet idle-quirk branches | Assign next unique numeric `SPECIES_CODE` and add zero-allocation `'worklet'` idle flavor branch (keep frame callback allocation-free!). |
| `src/rig/wardrobeStore.ts` | `createDefaultWardrobeMap()` | Include the new `RigCharacterId` (or iterate `RIG_CHARACTER_IDS`) so Free Style Store persistence never returns `undefined`. |
| `app/dev/rig-studio.tsx` | `buildDocReferenceLook(charId)` | Add a showcase cosmetic look (or explicit bare plush look) so `/dev/rig-studio` Fit Matrix highlights the fighter cleanly. |
| `src/components/fighters/fighterRegistry.tsx` | `FIGHTER_CREATURES` | **STILL REQUIRED!** Even though `FighterAvatar.tsx` renders `SkeletalRigRenderer` at Priority 1, `getFighterPersonality(name)`, `getFighterMassClass(name)`, `FighterEffectsOverlay`, and `__tests__/fighters.test.tsx` still read `FIGHTER_CREATURES`. |
| `src/audio/fighterVoices.ts` | `FighterVoiceId`, `FIGHTER_VOICE_IDS`, `FIGHTER_VOICE_META`, `playFighterVoice()` | Add a **100% unique `${primaryInst}+${secondary}` pair**, `tier: 'B'`, `60–130 ms` cues (`signature`, `cheer`, `hurt`), strictly `<= 2400 Hz` via `foldFreq(..., 2400)` (enforced by `__tests__/audioScore.test.ts`!). |
| `src/audio/defaults.ts` | `FACTORY_AUDIO_CONFIG.fighters.voices` | Exhaustive `Record<FighterVoiceId, FighterVoiceConfig>` tuning defaults. |
| `src/audio/nativeBridge.ts` | Native sting fallback map | Register fallback native audio voice mapping for iOS/Android. |

### 2.4 Combat Engine, HUD, Cards, Starfall Summit & Balance Bots

| File | Exact Symbol(s) | Requirement / Bug Trap |
|---|---|---|
| `src/adventure/engine/passives.ts` | `restingPassiveState()`, `initPassives`, `onMatchPassives`, `onHurtPassives`, `onWavePassives`, `tickPassives` | Implement passive transitions deterministically using `d.elapsedMs` / `d.realElapsedMs` / `dtMs` (**NEVER `Date.now()`**). Always clean timers & mutated `d.attributes` on `NEXT_WAVE` / wave KO. |
| `src/adventure/engine/run.ts`, `sets.ts`, `cardPredicates.ts`, `surge.ts`, `fight.ts` | Reducer call sites & predicates | Enforce **synchronous Fire** (`afterMatch.board.some(c => c.onFire) === false`), keep selectable blind cards off `isFaceDown`, guarantee `>= 1` valid Set after any board mutation, and ensure fight replay snapshots serialize all new `PassiveState` fields cleanly. |
| `src/adventure/rules/{types,engine}.ts` & `data/synergyAudit.ts` | `Trigger`, `Condition`, `Effect`, `Scale` | Any new declarative rule primitive added to `rules/types.ts` MUST also be mapped in `src/adventure/data/synergyAudit.ts` so `npm run validate:synergies` stays mechanically honest. |
| `src/adventure/components/AdventureRun.tsx` | `PassiveChip` | Add a compact, mobile-safe live status chip showing passive state (counters, timers, target `diffCount`, beat pocket, etc.). Gate any continuous pulse animation on `useAppActive()`, GPU `transform`/`opacity` only, and `useReducedMotion()`. |
| `src/components/Card.tsx` & `GameBoard.tsx` | Card state badges & tap/near-miss routing | Render new card visuals (e.g., Cairn, Ember, Veiled Shell) respecting `MAX_VISIBLE_STATE_CHIPS = 2`, colorblind legibility, and 0% hue wash over center shapes. Wire custom near-miss/tap-order hooks in `GameBoard.tsx` if needed. |
| `src/adventure/fx/MultiplierIgnition.tsx`, `fx/catalog.ts`, `fightReplayText.ts` | `buildBalatroBreakdown()`, FX catalog, replay strings | Mirror every flat/mult passive contribution in `buildBalatroBreakdown()` so live Set math preview matches actual damage; register FX & plain-English replay lines for new `RunEventType`s. |
| `src/adventure/components/HighlightStageModal.tsx` | `restingPassiveState()` | **BUG TRAP:** Never construct a literal `PassiveState` object in replay/highlight mocks — always call `restingPassiveState()` so future `PassiveState` fields never break TypeScript or replays! |
| `src/adventure/components/{SkillTree,UnlockReveal,HudInspector}.tsx` | Singular/plural passive copy & layout | Ensure 1-passive fighters render singular copy (`"your passive"` / `"Fighter Passive"`, not `"two passives"` / `"either passive"`). |
| `src/adventure/components/{StoryIntro,StoryEndingModal}.tsx` & `src/components/wardrobe/StyleStoreModal.tsx` | **UI Overflow Checks** | Audit as roster grows: `StoryIntro.tsx` captive rows must not clip or misstate count; `StoryEndingModal.tsx` `ReunionScene` must use dynamic `${unlockedCount} Rescued Friends` and wrap into staggered rows instead of clipping a fixed-width single row; `StyleStoreModal.tsx` `wideCharBar` must wrap (`flexWrap: 'wrap'`) or scroll horizontally so desktop/mobile pills never squeeze the hero stage! Also check `Camp.tsx`, `FriendRescueModal.tsx`, `SpireSetup.tsx`, and `SpireCoopLobby.tsx` at `375×667`. |
| `src/spire/data/encounters.ts` | `STARTER_KITS` | Exhaustive `Record<CharacterName, FighterStarterKit>`: 2 thematic starter Armory weapons, `maxHearts`, `startingCoins`, `startingHints`, `tagline`. |
| `src/spire/engine/runState.ts` | `FIGHTER_WANTED_TAGS` | Exhaustive `Record<CharacterName, readonly SynergyAttrId[]>` (2–3 tags driving the invisible 5% `wanted_tags` draft weighting). |
| `src/adventure/balance/redTeam.ts` | `FIGHTER_SIGNATURE_SYNERGIES` | Exhaustive `Record<CharacterName, readonly SynergyAttrId[]>` (3 signature synergy tags for hill-climbing synergy belt search). |
| `src/adventure/engine/bot.ts` & `botBuilds.ts` | `chooseSet()`, `submit()`, `simulateRun()`, `buildPlan()` | **MANDATORY BEFORE BALANCING:** Teach the headless bot to actively pilot the fighter's core passive (target cards, tap order, near-misses, timers, rhythm windows). Otherwise `balance:power` will drastically under-report fighter strength! |

---

## 3. Golden Rescue Map Key Placement Rules (`src/adventure/data/mapKeys.ts`)

Enforced automatically by `__tests__/mapRescueKeys.test.tsx`:

1. **Exact 1:1 parity with `RESCUABLE_FIGHTERS`:**
   - `MAP_KEYS.length === RESCUABLE_FIGHTERS.length` (where `RESCUABLE_FIGHTERS = FIGHTERS.filter(f => !STARTING_FIGHTERS.includes(f.name))`).
   - **Zero fixed fighter rewards on `levels.ts`** (`fixedCharacterRewards === 0`). Players always pick *which* caged friend to free at any reached Golden Key.
2. **Strict road geometry invariant:**
   - Every key MUST sit between two **consecutive `MAIN_LEVELS`** (`bIdx === aIdx + 1`) in the **SAME `biome`** (`MAIN_LEVELS[aIdx].biome === MAIN_LEVELS[bIdx].biome`), so keys never collide with biome header banners.
   - `AdventureMap.tsx` renders keys automatically at the midpoint between `afterLevel` and `beforeLevel`—no manual pixel coordinates needed.
3. **Unique `defaultFighter` + `FIGHTER_RESCUE_BADGES`:**
   - Every key's `defaultFighter` must be unique, exist in `FIGHTERS`, not be in `STARTING_FIGHTERS`, and have a matching badge in `FIGHTER_RESCUE_BADGES` (`src/adventure/data/fighters.ts`).
4. **Campaign pacing (Worlds 1–2 untouched; space new keys cleanly across Worlds 3–5):**
   - Preserve early onboarding keys in Worlds 1–2 (`key-1`: `1-4↔1-5`, `key-2`: `1-9↔1-10`, `key-3`: `2-5↔2-6`, `key-4`: `2-9↔2-10`) and mid-W3 (`key-5`: `3-5↔3-6`).
   - Place new keys along open same-biome consecutive `MAIN_LEVELS` pairs in **World 3 (`canyon`: `3-6..3-10`)**, **World 4 (`peaks`: `4-1..4-11`)**, and **World 5 (`summit`: `5-1..5-5`)**, avoiding side-branch clutter where possible and making every fighter unlockable before the World 5 finale (`5-5`).
   - Save reconciliation (`claimMapKey`, `reconcileUnlocks`, `createMaxedSave` in `src/adventure/progress.ts`) iterates `MAP_KEYS` dynamically, so existing players who cleared Worlds 3–5 immediately see new keys glowing on the map.

---

## 4. Audio Voice Contract (`src/audio/fighterVoices.ts`)

Enforced by `__tests__/audioScore.test.ts` (`[AU-07]`, Sakurai Ep. #107):

- **Unique timbre pair:** Every fighter MUST have a unique `${primaryInst}+${secondary}` signature across `FIGHTER_VOICE_META` (no duplicates!).
  - Original 6 taken pairs: `flute+whistle` (Tabby), `clav+banjo` (Fox), `horn+brassStab` (Panda), `celesta+glass` (Penguin), `marimba+woodblock` (Corgi), `vibes+woodblockLo` (Axolotl).
  - Inspect `src/audio/instruments.ts` (`InstrumentId` & `DRUM_IDS`) and `src/audio/fighterVoices.ts` before picking a new pair.
- **Frequency ceiling & mix tier:** Every synthesized note MUST pass through `foldFreq(..., 2400)` (`freq <= 2400 Hz`) and use `tier: 'B'` so character calls never pierce phone speakers or mask Tier S/A combat impacts.
- **Timing:** `60–130 ms` cues across `signature`, `cheer`, and `hurt`; respects `FIGHTER_CALL_COOLDOWN_MS = 1800` automatically.

---

## 5. Hardcoded Test & E2E Audit Checklist

When expanding the roster count `N`, inspect and update these known count-sensitive tests:

| Test File | What Breaks When Roster Grows | Fix Pattern |
|---|---|---|
| `__tests__/adventureProgressionSystems.test.ts` | `SLUGS` map, node count (`22..26`), and legacy `${slug}-0-1..10`/`1-1..10` key check | Export/import `SLUG` or add new slugs; scope `0-1..10`/`1-1..10` strictly to legacy 2-root fighters while verifying radial web invariants (`unique cells`, `0..6` cols, symmetric links, `edges + rootLinks > nodes.length + 2`, `TREE_BUDGET`, `SEALED_AT`) for all fighters. |
| `__tests__/adventureRules.test.ts` | `[GP-13]` checks `0` `'laser'` effects in ALL skill trees and `excl.length === 4` (2 exclusive capstone pairs) per fighter | Give every fighter 2 exclusive capstone pairs (`4` nodes) and zero `'laser'` effects in skill trees. |
| `__tests__/adventureLevelsAndRelief.test.tsx` | Hardcoded `Object.keys(FIGHTER_RESCUE_BADGES)` count | Assert `RESCUABLE_FIGHTERS.length`. |
| `__tests__/mapRescueKeys.test.tsx` | Hardcoded `lockedFighters(save)` count & manual `key-1..key-5` claims | Assert `RESCUABLE_FIGHTERS.length` and loop over `MAP_KEYS` dynamically. |
| `__tests__/skeletalRig.test.tsx` | Hardcoded `CHARACTERS` length & `RIG_CHARACTER_IDS` list | Update expected count & list to match `RIG_CHARACTER_IDS`. |
| `__tests__/artAndSilhouettes.test.tsx` | Legacy `FIGHTER_SPRITE_ATLASES[char.name]` loop over `CHARACTERS` | Scope legacy WebP atlas checks strictly to the legacy atlas keys while verifying `SkeletalRigRenderer`, unique rig signatures, and `#121212` silhouette flattening across ALL `CHARACTERS`. |
| `__tests__/audioScore.test.ts` | Hardcoded `FIGHTER_VOICE_IDS` length & `signatures.size` | Match `FIGHTER_VOICE_IDS.length` and assert `signatures.size === FIGHTER_VOICE_IDS.length` + `<= 2400 Hz` + `tier: 'B'`. |
| `__tests__/wave3OnboardingStory.test.tsx` | Hardcoded `STORY_CAPTIVE_FRIENDS` length / `"5 friends"` regex | Align with updated `story.ts` copy & captive presentation. |
| `__tests__/fighters.test.tsx` | Loops over `CHARACTERS` asserting `getFighterPersonality(name)` | Passes once registered in `fighterRegistry.tsx` + `src/rig/characters/`. |
| `__tests__/balanceEraManifest.test.ts` | Live `balanceFingerprints` vs `balanceEras.json` | Run `npm run balance:era:record` (Section 6). |
| New dedicated fighter tests | Passive `+`/`-` mechanics, untimed/2–5 trait edge cases, anti-softlock valves, skill-web nodes | Add unit & reducer integration tests covering every new fighter's positive, negative, wave-end cleanup, and zero-`onFire` / selectable-card invariants! |

---

## 6. Full Verification, Balance Era & Ship Matrix

Run every gate before committing and pushing:

```bash
# 1. Visual rig audit (MANDATORY — inspect Bare Roster + guides, Fit Matrix, 23 Emotions, 8 Emotes & #121212 Silhouette!)
#    Start dev server (`npx expo start --web --port 8099`) and inspect:
#    http://localhost:8099/dev/rig-studio?tab=bare_roster
#    http://localhost:8099/dev/rig-studio?tab=fit_matrix
#    http://localhost:8099/dev/rig-studio?tab=emotions
#    http://localhost:8099/dev/rig-studio?tab=emotes_silhouette

# 2. Balance simulation & parity check (after bot.ts piloting is wired!)
npm run balance:report
npm run balance:atlas
npm run balance:gauntlet -- --write
npm run balance:power -- --category fighters --format md
npm run balance:power -- --category fighters --lens gauntletHuman --format md
npm run balance:power -- --category fighters --lens gauntletSpire --format md

# 3. Record new Balance Era (auto-bumps or syncs with next package.json patch version)
npm run balance:era:record -- --summary "Add <Fighter Name(s)> with +/- trade-off passive, 6-branch skill web & map key" --bump
npm run balance:power -- --write      # refresh docs/power-rankings.{md,json}
npm run analytics:export              # refresh docs/posthog-dashboards.json

# 4. Core guardrails & unit/component suite (typecheck, lint, icons, synergies, balance-eras, store, perf, audio <=2400Hz)
npm run verify:guardrails
npm run test:fast
npm run test:coop:worker              # verifies Cloudflare Workers Co-Op allowlist!

# 5. Playwright E2E gates (battery drain, 375x667 text/overflow layout, Spire setup, Co-Op lobby)
npm run test:e2e:battery
npm run test:e2e:layout
npm run test:e2e:spire
npm run test:e2e:coop
```

After committing with `(v0.1.Y)` in the commit message and pushing to `origin/main`, verify GitHub Actions with `npm run verify:ci` via the `schedule` tool until both `build` and `deploy` succeed.
