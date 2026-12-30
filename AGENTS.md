# TrioEvo Workspace Rules

## Parallel Worktree Flow (CRITICAL)

Multiple chats and agents regularly run in parallel against this repository. Always isolate file edits in a Git worktree so parallel agents never clobber each other's working trees or git index:

- **Read-only conversations (Q&A, code reading, audits, planning):** stay in the current checkout (no worktree needed), **but NEVER assume local files are up to date.** `.agents/hooks.json` (`SessionStart`) automatically runs `scripts/sync-main-checkout.js --hook` to fast-forward a clean shared `main` checkout to `origin/main` and warn if behind. Before running any deep audit or reporting missing/stale code, verify `git fetch origin main && git rev-list --left-right --count HEAD...origin/main` returns `0` behind (or run `npm run sync:main`). If local `main` is dirty/diverged and behind, inspect `origin/main` directly (`git show origin/main:...`) or use a fresh read-only worktree — never audit stale code.
- **Before making ANY file edit, check whether you are already in a linked worktree** (`[ -f .git ]` is true in a linked worktree; `[ -d .git ]` is true in the shared main checkout):
  - **Already in a linked worktree** (e.g., launched via Jetski "New Worktree" on a non-`main` branch): work there directly — do not create a nested/second worktree. Ensure `node_modules` and `.env*` exist, and if clean and behind `origin/main`, run `git fetch origin main && git rebase origin/main`.
  - **In the shared main checkout** (`[ -d .git ]`, e.g., `/Users/nathan/repo/nshapes`): **NEVER** edit, stage, commit, switch branches, reset, or clean files in the shared main checkout (even if it looks clean right now — another agent may be editing it concurrently). The **only** permitted update to the shared main checkout is lock-guarded fast-forward sync via `npm run sync:main` (`scripts/sync-main-checkout.js`, which runs `git merge --ff-only origin/main` exclusively when clean on `main`, and runs automatically on `SessionStart` and after every `git push`). For any edits, create an isolated **sibling** worktree (never nested inside the repo root, or ESLint/Jest/Metro/TypeScript will scan and bundle it):
    ```bash
    git fetch origin main
    WT="../trioevo-wt-<short-slug>"
    git worktree add -b "wt/<short-slug>" "$WT" origin/main
    [ -d "$WT/node_modules" ] || cp -c -R node_modules "$WT/node_modules" 2>/dev/null || (cd "$WT" && npm ci)
    for f in .env .env.local; do [ -f "$f" ] && [ ! -f "$WT/$f" ] && cp "$f" "$WT/$f"; done
    ```
    If editing `workers/coop-room`, also clone `workers/coop-room/node_modules` (`cp -c -R`).
- **Keep all edits, tests, and servers isolated inside `$WT`:** use absolute paths inside `$WT` for file edits, run `npm`/`git` commands inside `$WT`, pass `-- --maxWorkers=4` to Jest when sharing the machine with parallel agents, and pick a non-default `--port` (`8101–8199`) for any dev/E2E server so ports don't collide.
- **Rebase, version-bump, and push from `$WT` to `origin/main`:**
  1. `git fetch origin main && git rebase origin/main` inside `$WT` before bumping `package.json` (`0.1.X` → `0.1.X+1` relative to latest `origin/main`, plus `balanceEras.json` if combat/balance changed).
  2. Run `npm run verify:guardrails && npm run test:fast` inside `$WT`, commit with `(v0.1.Y)` in the subject, and push directly via `git push origin HEAD:main` (never `--force` or `--force-with-lease`). `scripts/agy-ci-hook.js` automatically runs `sync-main-checkout.js` right after a successful push (you can also run `npm run sync:main`) so the shared main checkout stays in lockstep with `origin/main`.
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

- **Show, Don't Tell — The 3rd-Language / Super Smash Bros. Visual Clarity Standard (CORE TENET):** Design every weapon reveal, mechanic brief, trap cue, and defeat screen so a newcomer playing in their **3rd language** (or a 70-year-old parent who skips prose) understands it in `<= 2s` without reading paragraphs:
  - **Real boards over prose:** the demo and the guides use the actual `GameBoard` and `Card`. Never draw a second set of cards.
  - **At most two good lines and one bad one** on an item card (`src/lab/itemBullets.ts`).
  - **Steady cues:** nothing on the board pulses or strobes while the player is looking for a Set.
  - **Card colors** are always **Orange, Blue, Purple**, never "Pink", in words a player reads.
- **One item card (`LabItemCard.tsx`):** every weapon and item is shown with it. Never build a second one.
- **One wide event per game (`fight_ended`):** Normal gameplay sends only `app_opened` (on session launch) and **one wide `fight_ended` event per finished round/fight** (staged on finish so `👍`/`👎` enjoyment ratings, feedback tags, and replay opens merge in place before commit/flush). Never emit per-move, per-card, or per-modal PostHog events.
- **Balance and balance eras (`balance-analysis` skill):** after changing engine rules, items, heroes or difficulty, run `npm run balance:summit-peak` and `npm run balance:real-player -- --write --check` (tune heroes on the second one: it plays like real people), then record the change with `npm run balance:era:record -- --summary "<change>" --version <next-version>` so older telemetry is left out. Looks, words, sound and motion need none. Enforced by `npm run validate:balance-eras`; see [docs/posthog-analysis-rules.md](./docs/posthog-analysis-rules.md).
- **Icons (`ICON_REGISTRY`):** Only use registered `IconName` keys defined in `src/components/Icon.tsx`. Verify with `npm run typecheck && npm run validate:icons`.
- **Items are data:** weapons, items and heroes' passives belong in `src/lab/catalog.ts`. `npm run validate:summit-peak` checks them.
- **Weapon, evolution & passive craft (`weapon-craft` skill):** Follow [.agents/skills/weapon-craft/SKILL.md](./.agents/skills/weapon-craft/SKILL.md) whenever designing, rewriting or reviewing any weapon, item, evolution or hero passive (1–2 bold things in 70-year-old-Mom-readable plain English, zero banned math-soup/jargon — including banning `"dimension"`/`"dimensions"`/`"1D–5D"`/`"/dim"` in player-facing copy when representing card traits; always use `"trait"`/`"traits"` — effort-correlated exponential scaling, clean `5%` intervals, and no stale countdown badges on permanent evolutions).
- **Consequences resolve at once:** everything a Set causes is worked out inside `resolveLabMatch`. The chain only shows it; nothing on the board waits for a timer.
- **Performance & Battery Guardrails:**
  - **React Compiler** is enabled for both Metro and Jest (`app.config.js` & `babel.config.js`).
  - **Frame loops (`useGuardedFrameCallback`):** Never import Reanimated's `useFrameCallback` directly. Use `src/hooks/useGuardedFrameCallback.ts` with a leading `'worklet';` directive and zero object/array/closure allocations inside the callback.
  - **Infinite Reanimated loops (`withRepeat(..., -1)`):** Only animate GPU-composited `transform`/`opacity`, gate on `useAppActive()`, and clean up with `cancelAnimation(...)`.
  - **Single lifecycle & audio gateways:** Never subscribe to `AppState`, `visibilitychange`, or `new AudioContext` outside `src/utils/appLifecycle.ts` and `src/audio/chip.ts`. Pair recurring `setInterval` timers with `useAppActive()` and `registerInterval(...)` from `src/utils/perfWatchdog.ts`.
  - **Verification gates:** Run `npm run verify:guardrails`, `npm run test:e2e:battery`, and `npm run test:e2e:layout`.
- **Motion loop (`motion-loop` skill):** Any animation, transition or fight-effect change follows `.agents/skills/motion-loop/SKILL.md`: capture frames before and after with `npm run motion:capture -- <shot> --label <before|r1>`, take numbers from `src/utils/motion.ts`, add a shot in `scripts/motion/shots/<area>.mjs` for any new animation, and record the review in `docs/motion/`. Never report a motion change as better without the before and after sheets. Sweeping many surfaces with sub-agents: `.agents/skills/motion-sweep/SKILL.md`.
- **Nano Banana 3 UI & asset craft (`nb3-ui-craft` skill):** Follow `.agents/skills/nb3-ui-craft/SKILL.md` whenever building or overhauling papercraft UI screens, biome environments, battle stage backdrops, 9-slice plates, or weapon/passive stickers in TrioEvo: use `gemini-nano-banana-3` (`v1beta/interactions`) with native RGBA / multi-layer decomposition / `4×3` 2K sticker grids, QA on dark checkerboard sheets via `.agents/skills/nb3-ui-craft/scripts/nb3_pack.py`, pack into `assets/papercraft/*.webp`, register via `src/components/papercraft/nb3*Assets.ts` + `NineSlicePlate.tsx` (`<WeaponArtIcon>` / `<PassiveArtIcon>` keeping `ICON_REGISTRY` SVG fallbacks), always set explicit `width`/`height` on RN Web `<Image>`, and keep Set card shapes, dynamic map trails, and fighter/enemy rigs on their dedicated vector/skeletal/Omni pipelines.
- **Playable character creation (`add-character`, `character-art-rig` skills):** Adding or overhauling a playable fighter follows `.agents/skills/add-character/SKILL.md` (full registry, `CANONICAL_FIGHTER_NAMES`, `COOP_FIGHTER_NAMES`, unique `<= 2400 Hz` Tier B audio voice, bot pilot & CI gates), `.agents/skills/character-art-rig/SKILL.md` (current `gemini-nano-banana-2.1` / `gemini-3-pro-image` models + committed Mashimaro bare-roster reference sheets + pure-code 16-bone `src/rig/characters/` rig + `/dev/rig-studio` visual audit), and `.agents/skills/character-passives-synergy/SKILL.md` (`+/-` trade-off passives, 5–6 branch 30-node synergy skill webs, `bot.ts` piloting & Balance Era recording).
- **Reference docs:** See [Claude.md](./Claude.md), [README.md](./README.md), and [style_guide.md](./style_guide.md).
