# NShapes Workspace Rules

## Git Workflow: Always Commit, Push & Verify CI (CRITICAL)

- **Nothing in this repository is live in production.** The user iterates rapidly and expects completed changes to land on `origin/main` as soon as they are verified.
- **Always commit and push immediately** once local checks pass (`npm run verify:guardrails && npm run test:fast` — also enforced automatically on `git push` by `.githooks/pre-push`).
- **Never** leave finished work uncommitted in the working tree, and **never** stop to ask the user whether to commit or push.
- **Version bump on every commit:** Increment the patch version in `package.json` (`0.1.X` → `0.1.X+1`) and include `(v0.1.Y)` in the commit subject.
- **Verify GitHub Actions before finishing:** After `git push`, wait via the `schedule` tool (never shell `sleep`) and check `npm run verify:ci` until the workflow run for `HEAD` completes with `success` across both `build` and `deploy` (enforced by `.agents/hooks.json`).
- **Always report the shipped version** at the end of your response:
  ```
  ✓ Pushed version X.Y.Z
  ```

## Project Guardrails

- **Single weapon explainer (`WeaponExplainer.tsx`):** Every weapon description UI must reuse `src/adventure/components/WeaponExplainer.tsx`. Never build a second weapon description card. Register new Armory weapons in `src/adventure/data/weaponGuide.ts`, `src/adventure/data/weaponRoles.ts`, and `src/audio/voices.ts`.
- **One wide event per game (`fight_ended`):** Normal gameplay sends only `app_opened` (on session launch) and **one wide `fight_ended` event per finished round/fight** (staged on finish so `👍`/`👎` enjoyment ratings, feedback tags, and replay opens merge in place before commit/flush). Never emit per-move, per-card, or per-modal PostHog events.
- **Balance analysis & Balance Eras (`balance-analysis` skill, `balanceEras.json`):** Power rankings (`npm run balance:power`, `1.00×` multipliers), PostHog balance analysis, dashboard sync, and Balance Era version invalidation follow `.agents/skills/balance-analysis/SKILL.md`. Any mechanical change to combat engine rules, weapons, evolutions, fighters, campaign levels, or Starfall Summit scaling must be recorded in `src/analytics/balanceEras.json` via `npm run balance:era:record -- --summary "<change>" --version <next-version>` (or `--bump`) so stale pre-rebalance PostHog telemetry is automatically excluded. Pure cosmetic/copy/UI/audio/motion edits do not trip the check. Enforced by `npm run validate:balance-eras` (included in `verify:guardrails`, `.githooks/pre-push`, and CI); see [docs/posthog-analysis-rules.md](./docs/posthog-analysis-rules.md).
- **Icons (`ICON_REGISTRY`):** Only use registered `IconName` keys defined in `src/components/Icon.tsx`. Verify with `npm run typecheck && npm run validate:icons`.
- **Data-driven Adventure Mode:** Content, levels, weapons, skills, and evolutions belong in `src/adventure/data/*.ts`, not hardcoded in the engine.
- **28-Node Synergy Graph & Evolution Craft (`validate:synergies`):** Follow [docs/build-and-evolution-philosophy.md](./docs/build-and-evolution-philosophy.md) for all weapon/evolution designs (zero universal stat-stick chassis, `<= 10` workhorse evolutions, 1-sentence `<= 155` char taglines, clean `5%` intervals, Card Power vs. Permanent Board-Slot Power separation, and every one of the 28 granular nodes meeting `>= 8` bridges / `>= 6` base weapons / `>= 4` enablers / `>= 4` payoffs / `>= 2` anti edges). Enforced by `npm run validate:synergies` (included in `verify:guardrails`).
- **Fast Consequence Resolution (`FX_BUDGET` & synchronous Fire):** Every consequence of a match — including Fire ignition/spread/burn waves and multi-weapon cascades — must resolve synchronously inside the reducer action (zero cards ever left `onFire` or waiting on staggered UI timers). Visual cascades must settle and unlock all board cards within `<= 450 ms` (`FX_BUDGET.maxBoardSettleMs`) and complete the full non-cutIn cascade hold within `<= 650 ms` (`FX_BUDGET.maxCascadeMs`), compressing step stride while keeping audio frame-locked to visual beats. Enforced by Jest guardrails in `__tests__/adventureRules.test.ts` and `__tests__/fightFx.test.tsx`.
- **Performance & Battery Guardrails:**
  - **React Compiler** is enabled for both Metro and Jest (`app.config.js` & `babel.config.js`).
  - **Frame loops (`useGuardedFrameCallback`):** Never import Reanimated's `useFrameCallback` directly. Use `src/hooks/useGuardedFrameCallback.ts` with a leading `'worklet';` directive and zero object/array/closure allocations inside the callback.
  - **Infinite Reanimated loops (`withRepeat(..., -1)`):** Only animate GPU-composited `transform`/`opacity`, gate on `useAppActive()`, and clean up with `cancelAnimation(...)`.
  - **Single lifecycle & audio gateways:** Never subscribe to `AppState`, `visibilitychange`, or `new AudioContext` outside `src/utils/appLifecycle.ts` and `src/audio/chip.ts`. Pair recurring `setInterval` timers with `useAppActive()` and `registerInterval(...)` from `src/utils/perfWatchdog.ts`.
  - **Verification gates:** Run `npm run verify:guardrails`, `npm run test:e2e:battery`, and `npm run test:e2e:layout`.
- **Motion loop (`motion-loop` skill):** Any animation, transition or fight-effect change follows `.agents/skills/motion-loop/SKILL.md`: capture frames before and after with `npm run motion:capture -- <shot> --label <before|r1>`, take numbers from `src/utils/motion.ts`, add a shot in `scripts/motion/shots/<area>.mjs` for any new animation, and record the review in `docs/motion/`. Never report a motion change as better without the before and after sheets. Sweeping many surfaces with sub-agents: `.agents/skills/motion-sweep/SKILL.md`.
- **Reference docs:** See [Claude.md](./Claude.md), [README.md](./README.md), [style_guide.md](./style_guide.md), and [docs/adventure-design.md](./docs/adventure-design.md) for full system specifications.
