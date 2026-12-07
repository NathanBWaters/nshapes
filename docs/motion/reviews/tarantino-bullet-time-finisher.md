# Motion Review: Tarantino 0.1× Battle-End Finisher (Win & Loss)

## Goal (One Sentence)
Every live battle victory and defeat executes a full-speed `1.0×` ninja-strike impact beat (`~130–290 ms`) so Dopamine Max particles, torn card shards, and explosions fill the battlefield, then snaps into true `0.1×` Tarantino bullet-time (`fxClock.bulletTime = 10`) under widescreen letterbox framing and full-tempo underwater-muffled music (`260 Hz` win / `230 Hz` loss) that blooms back to `18 kHz` hi-fi the instant the Reward or Defeat screen opens.

## Shots Captured
- `tarantino-win` (`r1` → `r2` + `reduced2`) — `scripts/motion/shots/fx.mjs`
- `tarantino-boss-win` (`r1` → `r2`) — `scripts/motion/shots/fx.mjs`
- `tarantino-loss` (`r1` → `r2`) — `scripts/motion/shots/fx.mjs`

## Key Pose & Sound Timeline (16 ms/frame)
| Moment | Frame | Time | Visual & Audio State |
|---|---|---|---|
| Trigger / Lethal Launch | `f0` | `0 ms` | Full `1.0×` speed Hyper-Cascade / fatal bomb erupts; `killCamRiser` fires at `f0.3` (win). |
| Quick Strike Peak | `f5..f13` | `80..208 ms` | Card shards, beams, blasts, and homing trails saturate the board at `1.0×` velocity. |
| Lethal Impact Snap | `f14` (win) / `f9` (loss) | `224 ms` / `144 ms` | `setBulletTime(true)` (`fxClock.bulletTime = 10` → `0.1×` Canvas2D dt); `slowMoDefeat` locks full-tempo `260 Hz` / `230 Hz` muffle (`killCamShatter` at `f17` on Boss KO); Tarantino camera push-in (`1.06×`, `-0.9°` win) or recoil (`1.045×`, `+1.2°` loss); gold/crimson letterbox + katana slash. |
| Bullet-Time Hold | `f15..f95` (win) / `f14..f69` (loss) | `240..1520 ms` / `224..1104 ms` | Live particles & shards glide at silky 60 fps `0.1×` speed; skip unlocks at `250 ms`, `"Tap to continue"` whisper at `350 ms`. |
| Release & Music Bloom | `f96..f107` (win) / `f69..f74` (loss) | `1536..1712 ms` / `1104..1184 ms` | Letterbox bars & overlay ease out smoothly while particles stay `0.1×` until exit; `band.finale(won)` lifts muffle (`260/230 Hz → 18 kHz` in `180 ms`) with zero dead air as Results / Defeat opens. |

## Round 1 → Round 2 Findings & Fixes
1. **Victory Eyebrow Truncation (`tarantino-win/r1/f071`):** `★★★ · NO HEARTS LOST · ZERO MIST...` clipped on `390 px` mobile width. Widened `banner.maxWidth` (`340 → 356`), tightened `paddingHorizontal` (`22 → 18`) and `eyebrowText.letterSpacing` (`2.2 → 1.4`) → `r2/f029` reads `★★★ · NO HEARTS LOST · ZERO MISTAKES` completely untruncated.
2. **Pre-Transition Particle Snap (`KillCamOverlay`):** Restoring `setBulletTime(false)` at `holdMs` let particles jump back to `1.0×` during the `240 ms` release fade. Kept `0.1×` active through `holdMs + SLOWMO_RELEASE_MS` (and restored immediately on tap-skip / `!victory` / unmount) → smooth slow-motion all the way into Results.
3. **Defeat Exit Hard-Stop (`tarantino-loss/r1/f024, f074`):** `DefeatFreezeOverlay` retracted letterbox bars but left `backdropOp` and `ringOp` at full opacity until unmount. Added synchronized `exitMs(MS.quick)` exit fade on `backdropOp`, `ringOp`, and `barIn`, plus softened ring entrance (`120 ms` `EASE.enterSoft`) → clean release in `r2/f069..f074`.
4. **Reduced Motion Respect (`tarantino-win/reduced` → `reduced2`):** Wired `useReducedMotion()` into `/dev/fx` so OS Reduce Motion renders an instant opacity-only `FLAWLESS VICTORY!` card with zero letterbox, zero shake, zero camera tilt, and `fxClock.bulletTime === 1`.

## Rubric Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- **Before (v0.1.147 grayscale hold + music tempo drag/halt):** `8 / 8 / 8 / 8 / 8 / 9 / 8`
- **After (Round 2 Tarantino 0.1× Win/Boss/Loss + full-tempo underwater muffle):** `10 / 10 / 10 / 10 / 10 / 10 / 10`

## Final Numbers & Guardrails
- `TARANTINO_BULLET_TIME_SPEED = 0.1` (`TARANTINO_BULLET_TIME_SLOW = 10`, isolated in `fxClock.bulletTime` so wall-clock `fxMs` hold/skip timers stay exact).
- Win hold: `SLOWMO_HOLD_MS = 1280` (`+200 ms` Boss KO), release `240 ms`, skip guard `250 ms`.
- Loss quick-strike lead: `130 ms` (`0 ms` clock/moves timeout), hold `DEFEAT_BULLET_TIME_MS = 1050`, skip guard `250 ms`.
- Audio muffle: `slowMo = 1` (100% full tempo, zero `band.halt()`), `chip.setMusicFilter(260 | 230, 0.09)` + `muffleLocked = true`, blooming to `18000 Hz` in `180 ms` on `band.finale(won)` / `band.unmuffleMusic()`.
- Pure GPU `transform`/`opacity`, `cancelAnimation` + `setBulletTime(false)` leak-proof cleanup, `Balance Era: No` (zero engine/rules edits).
