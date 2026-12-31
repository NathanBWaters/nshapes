# Summit Peak Balance Philosophy (North Star)

Restored and adapted from Adventure Mode's `balance-philosophy.md` (`81fec0e8~1`), tailored to Summit Peak's 6-floor roguelike climb.

## 0. The goals, and the one command that grades them

`npm run balance` (about 5 minutes) plays thousands of climbs as fifteen kinds of player, measures every item, evolution and hero, puts real PostHog fights beside them and grades the result against Nathan's goals of Dec 30 2026 (`goals.ts`). How it works: [the design](./plans/2026-12-30-balance-lab-design.md). The last report: [lab-report.md](./balance/lab-report.md). How close the simulated player is to real ones: [player-fit.md](./balance/player-fit.md).

**Standard is where people learn the game** (since v0.1.522, after a first-time player lost every fight to the clock). It has 40% more time than Challenging, and Relaxed has twice Standard's. Goals 1, 3 and 4 are for people who know the game, so they are graded on **Challenging**; goal 0 is graded on the two easier ones.

0. **Somebody new can win:** 75 to 97% of the climbs on Relaxed, 25 to 55% on Standard. A normal player clears Standard 65 to 85% of the time.
1. **Wins are close:** about 20% of the clock left.
2. **No hero is a dud** or a free win.
3. **The Shop matters most:** buying at random loses 60–70% of the climbs. A good shopper gets to the top four times in five.
4. **Slow people can win by playing the build better:** twice as slow with a good build loses about 40%.
5. **Total destruction is earned:** a great build, played fast and with the right Sets, may flatten the last boss in 3 Sets. A random build may not.
6. **Items are choices.** An item that is right for every build is a bug in the Shop, and so is one that does nothing. The answer to the first is a price on *another* stat (`src/lab/prices.ts`), so that it is bad for some builds and free for others.

## 1. The Core Experience Feel: Tension, Not Blowouts

A winning run should feel **earned, exciting, and tense** — never a 9-second delete with 90% of the clock still sitting on the bar, and never a hopeless math wall.

- **Baseline `~20%` Clock-Left North Star:** For a baseline focused human player (`calibrated_human` / `focused_expert` on Standard), winning Floors 3–6 should finish with roughly **`~20%` (`15%–38%`) of the clock remaining**, across **`7–11` Sets** per floor.
  - **Floor 1–2 (Warm-Up):** Welcoming ramp (`~20%–48%` clock left, `5–8` Sets) so builds come online cleanly.
  - **Floor 3–5 (Mid-Climb Tension):** Genuine clock pressure (`~15%–38%` clock left, `7–11` Sets).
  - **Floor 6 Peak Boss:** Epic climax (`~12%–36%` clock left, `7–12` Sets, `min >= 4` Sets even on veteran runs).
- **Zero Blowouts (`<= 10%` baseline, `<= 20%` veteran):** A "blowout" is killing a Floor 3–6 enemy in **`<= 3` Sets** OR finishing with **`> 65%` clock remaining**. The exception is the player who earned it: a build that fits together, played fast and with the right Sets. Watch `earned-blowouts` in the lab: common for the master, rare for random buys.
- **Nail-Biter Thrill:** At least **`25%+`** of winning mid/late fights should land in the thrilling close-call band (`<= 30%` clock left or `<= 2` Hearts left).

## 2. Number-Only Tuning (No Artificial Caps!)

- **Never solve imbalance by slapping hidden ceilings on chains, procs, or coins.** Keep uncapped synergies (`Powder Purse`, `Golden Catalyst`, `Coin Beam`, `Gilded Ember`, `Heavy Purse`, `Money Cannon`) genuinely uncapped — tune their **conversion rates, base proc values, relic multipliers, and floor HP/clocks** so explosive late-game runs scale from `~12 → ~100 → ~5,000–20,000` cleanly without snapping the curve into 200,000-damage 1-shots.
- **No hidden global multipliers:** Every boost must live on visible cards and hero passives.

## 3. Multi-Path, Multi-Skill & 15-Hero Parity

- **3 Viable Build Paths (`Pure1`, `Dual2`, `Looper`):** All three clear within `<= 12` percentage points of each other on Standard (`~68–84%`), Challenging (`~45–65%`), and Big Brain (`~38–58%`).
- **Blind Soup Control:** Unfocused picking with zero plan (`BlindSoupBot`) stays `< 25%` on Standard (`< 10%` Challenging, `< 5%` Big Brain).
- **Orthogonal Player Skill Spectrum:**
  - **`calibrated_human` (PostHog median):** `~20%–35%` clock left on Standard wins.
  - **`veteran_expert` (`VeteranEconBot` — Nathan's pace, ~1% mistakes, aggressive rerolling):** High clear rate on Standard (`~80–95%`) with **zero 2-Set Boss deletions**; genuine challenge on Challenging (`~55–75%`) & Big Brain (`~45–68%`).
  - **`slow_accurate` (Careful / Older player):** Still viable on Standard (`>= 45%` clear).
  - **`fast_sloppy` (Speed-clicker, high mistakes):** Heart-loss pressure makes survival & healing relics matter!
- **15-Hero Tight Band:** Weakest-to-strongest hero power spread `<= 1.40×`, every hero `>= 50%` Standard clear, and **zero** heroes auto-clearing `>= 95%` on both Standard and Challenging in `< 28s` average fights.

## 4. Tune Heroes for Real Players, Not the Best-Set Bot

The personas above pick the best-scoring Set they can see. Real players take the first Set they notice (`src/lab/balance/playerModel.ts`) and shop in their own way (`playerShop.ts`), both measured from recordings by `npm run balance:fit-player`. **When the simulator and real fights disagree, fix the player, never the foe:** no number may make up for a wrong model. On 142 real fights from Dec 28–29 2026 the best-Set bot predicted 91% wins; players won 67%.

1. **Before shipping hero or foe numbers:** `npm run balance:real-player -- --write --check`. It plays the median person. Every hero must clear Standard at least 40% of the time with Retries, within 20 points of the best hero (luck taken out), and win Floors 1–2 at least 85% of the time. A hero fails when luck cannot explain the miss (100 climbs are ±9 points).
2. **After people play the new version:** `npm run balance:real-player:compare`. It puts those predictions beside real fights. If a hero is far off, the player model is wrong about that hero: fix the model first, then the numbers.
3. **A hero must work when its trick is ignored.** Corgi's ball was picked no more than chance, and Orange Tabby players spent one heart over 3 climbs. A bonus nobody uses is not a bonus.

## 5. Guardrails Enforced Automatically

1. **Fast CI Canary (`__tests__/balanceCanary.test.ts` inside `npm run test:fast`):** Blocks any commit that creates Standard clock blowouts (`> 58%` left), 2-Set Veteran Boss deletions, timeout walls, or broken `BlindSoup`.
2. **Real-Player Canary (`__tests__/realPlayerBalance.test.ts` inside `npm run test:fast`):** Fails when a hero falls off a cliff for a real player.
3. **Comprehensive Audit (`npm run balance:summit-peak` / `--mode deep` / `--mode marathon`):** Benchmarks all 6 personas × 3 difficulties, 5 orthogonal player skill archetypes, all 15 Hero Red-Team shells, Cross-Lane Pair Epistasis, Evolutionary Combo Hunter, and both Nathan PostHog probes (`seed=66294` Penguin Big Brain & `seed=99740` Axolotl Standard).
4. **Balance Eras (`npm run balance:era:record`):** Every number change records a new Era so PostHog telemetry never mixes pre-patch and post-patch runs.
