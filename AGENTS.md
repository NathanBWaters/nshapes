# NShapes Workspace Rules

## Parallel Worktree Flow (CRITICAL)

Multiple chats and agents regularly run in parallel against this repository. Always isolate file edits in a Git worktree so parallel agents never clobber each other's working trees or git index:

- **Read-only conversations** (Q&A, code reading, audits, planning): stay in the current checkout; do not create a worktree.
- **Before making ANY file edit, check whether you are already in a linked worktree** (`[ -f .git ]` is true in a linked worktree; `[ -d .git ]` is true in the shared main checkout):
  - **Already in a linked worktree** (e.g., launched via Jetski "New Worktree" on a non-`main` branch): work there directly — do not create a nested/second worktree. Ensure `node_modules` and `.env*` exist, and if clean and behind `origin/main`, run `git fetch origin main && git rebase origin/main`.
  - **In the shared main checkout** (`[ -d .git ]`, e.g., `/Users/nathan/repo/nshapes`): **NEVER** edit, stage, commit, pull, checkout, reset, or clean files in the shared main checkout (even if it looks clean right now — another agent may be editing it concurrently). Create an isolated **sibling** worktree (never nested inside the repo root, or ESLint/Jest/Metro/TypeScript will scan and bundle it):
    ```bash
    git fetch origin main
    WT="../nshapes-wt-<short-slug>"
    git worktree add -b "wt/<short-slug>" "$WT" origin/main
    [ -d "$WT/node_modules" ] || cp -c -R node_modules "$WT/node_modules" 2>/dev/null || (cd "$WT" && npm ci)
    for f in .env .env.local; do [ -f "$f" ] && [ ! -f "$WT/$f" ] && cp "$f" "$WT/$f"; done
    ```
    If editing `workers/coop-room`, also clone `workers/coop-room/node_modules` (`cp -c -R`).
- **Keep all edits, tests, and servers isolated inside `$WT`:** use absolute paths inside `$WT` for file edits, run `npm`/`git` commands inside `$WT`, pass `-- --maxWorkers=4` to Jest when sharing the machine with parallel agents, and pick a non-default `--port` (`8101–8199`) for any dev/E2E server so ports don't collide.
- **Rebase, version-bump, and push from `$WT` to `origin/main`:**
  1. `git fetch origin main && git rebase origin/main` inside `$WT` before bumping `package.json` (`0.1.X` → `0.1.X+1` relative to latest `origin/main`, plus `balanceEras.json` if combat/balance changed).
  2. Run `npm run verify:guardrails && npm run test:fast` inside `$WT`, commit with `(v0.1.Y)` in the subject, and push directly via `git push origin HEAD:main` (never `--force` or `--force-with-lease`).
  3. If `git push` is rejected because another parallel agent shipped first, run `git fetch origin main && git rebase origin/main`, re-bump `package.json` to `origin/main` + 1 (updating the commit subject `(v0.1.Z)` and `balanceEras.json` if touched), re-verify if anything changed, and push again.
  4. Verify CI for the pushed commit: `PUSHED_SHA=$(git -C "$WT" rev-parse HEAD)`, wait via `schedule`, and check `npm run verify:ci -- "$PUSHED_SHA"`.
- **Clean up only worktrees you created:** once `PUSHED_SHA` is on `origin/main` and CI is green, remove the temporary worktree and branch (never delete a worktree that Jetski or the user explicitly opened for the conversation, and never touch the shared main checkout):
  ```bash
  git merge-base --is-ancestor "wt/<short-slug>" origin/main \
    && git worktree remove "$WT" \
    && git branch -D "wt/<short-slug>"
  ```

## Git Workflow: Always Commit, Push & Verify CI (CRITICAL)

- **Nothing in this repository is live in production.** The user iterates rapidly and expects completed changes to land on `origin/main` as soon as they are verified.
- **Always commit and push immediately** once local checks pass (`npm run verify:guardrails && npm run test:fast` — also enforced automatically on `git push` by `.githooks/pre-push`).
- **Never** leave finished work uncommitted in the working tree, and **never** stop to ask the user whether to commit or push.
- **Version bump on every commit:** Increment the patch version in `package.json` (`0.1.X` → `0.1.X+1` relative to `origin/main`) and include `(v0.1.Y)` in the commit subject.
- **Verify GitHub Actions before finishing:** After `git push` (or `git push origin HEAD:main` from a worktree), wait via the `schedule` tool (never shell `sleep`) and check `npm run verify:ci -- <pushed-sha>` until the workflow run completes with `success` across both `build` and `deploy` (enforced by `.agents/hooks.json`).
- **Always report the shipped version** at the end of your response:
  ```
  ✓ Pushed version X.Y.Z
  ```

## Project Guardrails

- **Single weapon explainer (`WeaponExplainer.tsx`):** Every weapon description UI must reuse `src/adventure/components/WeaponExplainer.tsx`. Never build a second weapon description card. Register new Armory weapons in `src/adventure/data/weaponGuide.ts`, `src/adventure/data/weaponRoles.ts`, and `src/audio/voices.ts`.
- **One wide event per game (`fight_ended`):** Normal gameplay sends only `app_opened` (on session launch) and **one wide `fight_ended` event per finished round/fight** (staged on finish so `👍`/`👎` enjoyment ratings, feedback tags, and replay opens merge in place before commit/flush). Never emit per-move, per-card, or per-modal PostHog events.
- **Balance analysis, Comprehensive Pipeline & Balance Eras (`balance-analysis` skill, `balanceEras.json`):** Whenever weapons, evolutions, or combat scaling change to a non-trivial degree, run `npm run balance:comprehensive -- --write --live` (2–3 min parallel multi-lens audit across all 56 weapons, 168 evolutions, 15 fighters, Human Gauntlet, Red-Team, Combo Hunter, Epistasis, and Endless scaling — **zero weapon/evolution soft caps**; balance via trigger cadence, escalation steps, and `5%` intervals). For deep ~90–115 min State-of-Balance audits across all 1,540 weapon pairs, 8 player styles, evolutionary 4/6-weapon × 168-evo belt discovery, 8 enemy/hazard buckets, organic Summit climbs, and all 61 Campaign levels, run `npm run balance:marathon` (resumable via `--resume`). Power rankings (`npm run balance:power`, `1.00×` multipliers), PostHog balance analysis, dashboard sync, and Balance Era version invalidation follow `.agents/skills/balance-analysis/SKILL.md`. Any mechanical change to combat engine rules, weapons, evolutions, fighters, campaign levels, or Starfall Summit scaling must be recorded in `src/analytics/balanceEras.json` via `npm run balance:era:record -- --summary "<change>" --version <next-version>` (or `--bump`) so stale pre-rebalance PostHog telemetry is automatically excluded. Pure cosmetic/copy/UI/audio/motion edits do not trip the check. Enforced by `npm run validate:balance-eras` (included in `verify:guardrails`, `.githooks/pre-push`, and CI); see [docs/posthog-analysis-rules.md](./docs/posthog-analysis-rules.md).
- **Icons (`ICON_REGISTRY`):** Only use registered `IconName` keys defined in `src/components/Icon.tsx`. Verify with `npm run typecheck && npm run validate:icons`.
- **Data-driven Adventure Mode:** Content, levels, weapons, skills, and evolutions belong in `src/adventure/data/*.ts`, not hardcoded in the engine.
- **Weapon, evolution & passive craft (`weapon-craft` skill):** Follow [.agents/skills/weapon-craft/SKILL.md](./.agents/skills/weapon-craft/SKILL.md) whenever designing, auditing, rewriting, or reviewing any Armory weapon, evolution, growth track, scaling passive, fighter passive, or `WeaponExplainer.tsx` card (1–2 bold things in 70-year-old-Mom-readable plain English, zero banned math-soup/jargon — including banning `"dimension"`/`"dimensions"`/`"1D–5D"`/`"/dim"` in player-facing copy when representing card traits; always use `"trait"`/`"traits"` — effort-correlated exponential scaling, clean `5%` intervals, and no stale countdown badges on permanent evolutions).
- **28-Node Synergy Graph & Evolution Craft (`validate:synergies`):** Follow [docs/build-and-evolution-philosophy.md](./docs/build-and-evolution-philosophy.md) for all weapon/evolution designs (zero universal stat-stick chassis, `<= 10` workhorse evolutions, 1-sentence `<= 155` char taglines, clean `5%` intervals, Card Power vs. Permanent Board-Slot Power separation, and every one of the 28 granular nodes meeting `>= 8` bridges / `>= 6` base weapons / `>= 4` enablers / `>= 4` payoffs / `>= 2` anti edges). Enforced by `npm run validate:synergies` (included in `verify:guardrails`).
- **Fast Consequence Resolution (`FX_BUDGET` & synchronous Fire):** Every consequence of a match — including Fire ignition/spread/burn waves and multi-weapon cascades — must resolve synchronously inside the reducer action (zero cards ever left `onFire` or waiting on staggered UI timers). Visual cascades must settle and unlock all board cards within `<= 450 ms` (`FX_BUDGET.maxBoardSettleMs`) and complete the full non-cutIn cascade hold within `<= 650 ms` (`FX_BUDGET.maxCascadeMs`), compressing step stride while keeping audio frame-locked to visual beats. Enforced by Jest guardrails in `__tests__/adventureRules.test.ts` and `__tests__/fightFx.test.tsx`.
- **Performance & Battery Guardrails:**
  - **React Compiler** is enabled for both Metro and Jest (`app.config.js` & `babel.config.js`).
  - **Frame loops (`useGuardedFrameCallback`):** Never import Reanimated's `useFrameCallback` directly. Use `src/hooks/useGuardedFrameCallback.ts` with a leading `'worklet';` directive and zero object/array/closure allocations inside the callback.
  - **Infinite Reanimated loops (`withRepeat(..., -1)`):** Only animate GPU-composited `transform`/`opacity`, gate on `useAppActive()`, and clean up with `cancelAnimation(...)`.
  - **Single lifecycle & audio gateways:** Never subscribe to `AppState`, `visibilitychange`, or `new AudioContext` outside `src/utils/appLifecycle.ts` and `src/audio/chip.ts`. Pair recurring `setInterval` timers with `useAppActive()` and `registerInterval(...)` from `src/utils/perfWatchdog.ts`.
  - **Verification gates:** Run `npm run verify:guardrails`, `npm run test:e2e:battery`, and `npm run test:e2e:layout`.
- **Motion loop (`motion-loop` skill):** Any animation, transition or fight-effect change follows `.agents/skills/motion-loop/SKILL.md`: capture frames before and after with `npm run motion:capture -- <shot> --label <before|r1>`, take numbers from `src/utils/motion.ts`, add a shot in `scripts/motion/shots/<area>.mjs` for any new animation, and record the review in `docs/motion/`. Never report a motion change as better without the before and after sheets. Sweeping many surfaces with sub-agents: `.agents/skills/motion-sweep/SKILL.md`.
- **Nano Banana 3 UI & asset craft (`nb3-ui-craft` skill):** Follow `.agents/skills/nb3-ui-craft/SKILL.md` whenever building or overhauling papercraft UI screens, biome environments, battle stage backdrops, 9-slice plates, or weapon/passive stickers in NShapes: use `gemini-nano-banana-3` (`v1beta/interactions`) with native RGBA / multi-layer decomposition / `4×3` 2K sticker grids, QA on dark checkerboard sheets via `.agents/skills/nb3-ui-craft/scripts/nb3_pack.py`, pack into `assets/papercraft/*.webp`, register via `src/components/papercraft/nb3*Assets.ts` + `NineSlicePlate.tsx` (`<WeaponArtIcon>` / `<PassiveArtIcon>` keeping `ICON_REGISTRY` SVG fallbacks), always set explicit `width`/`height` on RN Web `<Image>`, and keep Set card shapes, dynamic map trails, and fighter/enemy rigs on their dedicated vector/skeletal/Omni pipelines.
- **Playable character creation (`add-character`, `character-art-rig`, `character-passives-synergy` skills):** Adding or overhauling a playable fighter follows `.agents/skills/add-character/SKILL.md` (full registry, `CANONICAL_FIGHTER_NAMES`, `COOP_FIGHTER_NAMES`, 1:1 Golden Rescue Map Key, unique `<= 2400 Hz` Tier B audio voice, bot pilot & CI gates), `.agents/skills/character-art-rig/SKILL.md` (current `gemini-nano-banana-2.1` / `gemini-3-pro-image` models + committed Mashimaro bare-roster reference sheets + pure-code 16-bone `src/rig/characters/` rig + `/dev/rig-studio` visual audit), and `.agents/skills/character-passives-synergy/SKILL.md` (Brotato `+/-` passives, 5–6 branch 30-node synergy skill webs, `bot.ts` piloting & Balance Era recording).
- **Reference docs:** See [Claude.md](./Claude.md), [README.md](./README.md), [style_guide.md](./style_guide.md), and [docs/adventure-design.md](./docs/adventure-design.md) for full system specifications.
