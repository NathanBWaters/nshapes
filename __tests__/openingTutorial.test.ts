/**
 * End-to-end engine & coaching verification for the 4-phase guided World 1-1 opening:
 *   Phase 1 (`color`)   -> 1 feature (Color only, all Circles): MUST complete all-different AND each of the 3 all-same colors
 *   Phase 2 (`shape`)   -> 1 feature (Shape only, all Orange): MUST complete all-different AND each of the 3 all-same shapes
 *   Phase 3 (`combine`) -> 2 features (Color + Shape): >=5 matches + all 3 valid combos
 *   Phase 4 (`weapon`)  -> Damage Bar revealed, Lv 1 Blast Powder equipped live,
 *                          forced explosion on first match, Damage Bar breakdown inspection,
 *                          and clean 3★ KO with Piñata as the end-of-battle prize!
 */
import { createRun, runReducer, computeStars, baseCardReward } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import {
  ALL_TUTORIAL_COLORS,
  ALL_TUTORIAL_SHAPES,
  matchesTutorialPattern,
  OPENING_TUTORIAL_TARGETS,
  tutorialMissingPattern,
} from '@/adventure/engine/openingTutorial';
import { computeLiveGuidance } from '@/adventure/coach';
import { getLevel } from '@/adventure/data/levels';
import { applyLevelResult, createNewSave, equippedCharms } from '@/adventure/progress';
import { simulateRun, BOTS } from '@/adventure/engine/bot';
import type { Card } from '@/types';
import type { RunState } from '@/adventure/types';

const playSet = (
  run: RunState,
  picked: Card[],
  opts: { useEmptyUiEffects?: boolean; resolveWeapons?: boolean } = {}
): RunState => {
  const matched = runReducer(run, {
    type: 'MATCH',
    cards: picked,
    ...(opts.resolveWeapons
      ? { resolveWeapons: true }
      : {
          rewards: picked.map(baseCardReward),
          ...(opts.useEmptyUiEffects
            ? {
                effects: {
                  explosiveCards: [],
                  laserCards: [],
                  laserCount: 0,
                  fireCards: [],
                  ricochetCards: [],
                  ricochetCount: 0,
                  autoMatchedSets: [],
                  bonusPoints: 0,
                  bonusMoney: 0,
                  bonusHealing: 0,
                  bonusCoins: 0,
                  bonusTime: 0,
                  bonusHints: 0,
                  bonusGraces: 0,
                  boardGrowth: 0,
                  notifications: [],
                  timeGainTriggered: false,
                },
              }
            : {}),
        }),
  });
  const ids = matched.replacing.length > 0 ? matched.replacing : picked.map(c => c.id);
  return runReducer(matched, { type: 'REPLACE', ids });
};

describe('Guided 4-phase World 1-1 opening tutorial', () => {
  it('blocks progression until all-different AND every all-same color/shape are completed, then runs Combine -> Blast Powder -> KO', () => {
    const lvl11 = getLevel('1-1');
    let run = createRun(lvl11, createNewSave(), { seed: 101 });

    // ── Phase 1: Color only (all Circles) ──
    expect(run.openingTutorial?.phase).toBe('color');
    expect(run.attributes).toEqual(['color']);
    expect(run.board).toHaveLength(9);
    expect(run.board.every(c => c.shape === 'oval')).toBe(true);
    expect(run.weapons).toHaveLength(0);
    expect(run.openingTutorial?.damageBarUnlocked).toBe(false);

    // Repeating Orange & Blue without Pink or All-Different must NEVER advance past Phase 1 (even past 6 matches!)
    for (let i = 0; i < 2; i++) {
      const sameOrange = allSets(run.board, run.attributes).find(s =>
        matchesTutorialPattern(s, run.attributes, 'same_color:red')
      );
      if (sameOrange) run = playSet(run, sameOrange);
    }
    const sameBlue = allSets(run.board, run.attributes).find(s =>
      matchesTutorialPattern(s, run.attributes, 'same_color:green')
    )!;
    expect(sameBlue).toBeDefined();
    run = playSet(run, sameBlue);
    expect(run.openingTutorial?.phase).toBe('color');
    expect(run.openingTutorial?.colorSame).toBe(true);
    expect(run.openingTutorial?.colorDiff).toBe(false);
    expect(computeLiveGuidance(run)!.message).toMatch(/all different colors/i);

    // Complete All-Different colors -> STILL stays in Color because all-same Pink (purple) is not done!
    const diffColor = allSets(run.board, run.attributes).find(s =>
      matchesTutorialPattern(s, run.attributes, 'diff')
    )!;
    expect(diffColor).toBeDefined();
    run = playSet(run, diffColor);
    expect(run.openingTutorial?.phase).toBe('color');
    expect(run.openingTutorial?.colorDiff).toBe(true);
    expect(tutorialMissingPattern(run.openingTutorial)).toBe('same_color:purple');
    expect(computeLiveGuidance(run)!.message).toMatch(/3\/4.*pink/i);

    // Complete the final all-same color (Pink / purple) -> transitions cleanly to Phase 2 (Shape)!
    const samePink = allSets(run.board, run.attributes).find(s =>
      matchesTutorialPattern(s, run.attributes, 'same_color:purple')
    )!;
    expect(samePink).toBeDefined();
    run = playSet(run, samePink);

    // ── Phase 2: Shape only (all Orange) ──
    expect(run.openingTutorial?.phase).toBe('shape');
    expect(run.attributes).toEqual(['shape']);
    expect(run.board).toHaveLength(9);
    expect(run.board.every(c => c.color === 'red')).toBe(true);
    expect(computeLiveGuidance(run)!.message).toMatch(/New trait \(Shape\)/i);

    // Complete All-Different shapes twice -> STILL stays in Shape until ALL 3 all-same shapes are done!
    for (let i = 0; i < 2; i++) {
      const diff = allSets(run.board, run.attributes).find(s =>
        matchesTutorialPattern(s, run.attributes, 'diff')
      )!;
      expect(diff).toBeDefined();
      run = playSet(run, diff);
    }
    expect(run.openingTutorial?.phase).toBe('shape');
    expect(tutorialMissingPattern(run.openingTutorial)).toBe('same_shape:oval');
    expect(computeLiveGuidance(run)!.message).toMatch(/1\/4.*circles/i);

    // Complete all 3 individual all-same shapes: Circles (oval), Triangles (diamond), Bolts (squiggle)
    for (let idx = 0; idx < ALL_TUTORIAL_SHAPES.length; idx++) {
      const shp = ALL_TUTORIAL_SHAPES[idx];
      const target = allSets(run.board, run.attributes).find(s =>
        matchesTutorialPattern(s, run.attributes, `same_shape:${shp}`)
      )!;
      expect(target).toBeDefined();
      run = playSet(run, target);
      if (idx < ALL_TUTORIAL_SHAPES.length - 1) {
        expect(run.openingTutorial?.phase).toBe('shape');
      }
    }

    // ── Phase 3: Color + Shape combined (all 9 unique cards initially, >=5 matches + all 3 combos) ──
    expect(run.openingTutorial?.phase).toBe('combine');
    expect(run.attributes).toEqual(['shape', 'color']);
    expect(new Set(run.board.map(c => `${c.shape}|${c.color}`)).size).toBe(9);
    expect(computeLiveGuidance(run)!.message).toMatch(/Combine both/i);

    // Play 3 same-color matches -> coach nudges missing all-different combo!
    for (let i = 0; i < 3; i++) {
      const set = allSets(run.board, run.attributes).find(s =>
        matchesTutorialPattern(s, run.attributes, 'same_color')
      )!;
      expect(set).toBeDefined();
      run = playSet(run, set);
    }
    expect(run.openingTutorial?.phase).toBe('combine');
    expect(computeLiveGuidance(run)!.message).toMatch(/all different colors AND shapes/i);

    // Play 1 same-shape match, then 1 all-different match -> hits 5 matches + all 3 combos -> Phase 4!
    const comboSameShape = allSets(run.board, run.attributes).find(s =>
      matchesTutorialPattern(s, run.attributes, 'same_shape')
    )!;
    expect(comboSameShape).toBeDefined();
    run = playSet(run, comboSameShape);
    expect(run.openingTutorial?.phase).toBe('combine');

    const comboAllDiff = allSets(run.board, run.attributes).find(s =>
      matchesTutorialPattern(s, run.attributes, 'all_diff')
    )!;
    expect(comboAllDiff).toBeDefined();
    run = playSet(run, comboAllDiff);

    // ── Phase 4: Blast Powder equipped live + Damage Bar revealed + forced first explosion! ──
    expect(run.openingTutorial?.phase).toBe('weapon');
    expect(run.openingTutorial?.weaponGiven).toBe(true);
    expect(run.openingTutorial?.damageBarUnlocked).toBe(true);
    expect(run.openingTutorial?.forceNextBlast).toBe(true);
    expect(run.weapons.map(w => w.id)).toEqual(['blast-powder']);
    expect(run.stats.explosionChance).toBe(20); // Honest stat — never inflated on UI!
    expect(run.foeHp).toBeGreaterThanOrEqual(Math.round(run.foeMaxHp * OPENING_TUTORIAL_TARGETS.combineHpFloorPct));

    // Even when UI passes empty explosiveCards (simulating a 20% RNG miss), the FIRST Phase 4 match FORCES Blast Powder to explode!
    const firstWeaponSet = allSets(run.board, run.attributes)[0];
    run = playSet(run, firstWeaponSet, { useEmptyUiEffects: true });
    expect(run.openingTutorial?.forceNextBlast).toBe(false);
    expect(run.openingTutorial?.firstBlastLanded).toBe(true);
    expect(run.explosionsTriggered).toBeGreaterThanOrEqual(1);
    expect(run.lastSetIgnition?.turnDamage).toBeGreaterThan(6);
    expect(run.lastSetIgnition?.followUps?.some(f => f.sourceRef === 'weapon:blast-powder')).toBe(true);
    expect(run.status).toBe('playing'); // Dozy Bunny survives so player sees Damage Bar & plays more!
    // Never asks beginners to tap the Damage Bar or open the busy breakdown modal during 1-1!
    expect(computeLiveGuidance(run)!.message).not.toMatch(/Tap the damage bar/i);
    expect(computeLiveGuidance(run)!.message).toMatch(/knock out Scout Bloop/i);

    // Back-compat reducer action still works cleanly if dispatched
    run = runReducer(run, { type: 'TUTORIAL_MARK_INSPECTED' });
    expect(run.openingTutorial?.breakdownInspected).toBe(true);

    // Finish off Dozy Bunny in a handful of matches!
    let guard = 0;
    while (run.status === 'playing' && guard++ < 20) {
      run = playSet(run, allSets(run.board, run.attributes)[0], { resolveWeapons: true });
    }
    expect(run.status).toBe('won');
    expect(run.matches).toBeGreaterThanOrEqual(16);
    expect(run.matches).toBeLessThanOrEqual(26);
    expect(computeStars(run)).toBe(1);

    // Blast Powder is kept in save & equipped, while UnlockReveal celebrates ONLY Snowball!
    const res = applyLevelResult(createNewSave(), lvl11, computeStars(run), run.coins, run);
    expect(res.save.stars['1-1']).toBe(1);
    expect(res.save.armory).toEqual(['blast-powder', 'snowball']);
    expect(equippedCharms(res.save)).toEqual(['blast-powder', 'snowball']);
    expect(res.unlocks.filter(u => u.kind === 'weapon').map(u => u.id)).toEqual(['snowball']);
  });

  it('never softlocks Phase 1 or Phase 2 regardless of match order (guarantees missing color/shape after refill)', () => {
    const lvl11 = getLevel('1-1');
    for (const seed of [3, 19, 77]) {
      let run = createRun(lvl11, createNewSave(), { seed });

      // Complete Phase 1 starting with all-different, then each color in reverse order
      const diffC = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'diff'))!;
      run = playSet(run, diffC);
      for (const col of [...ALL_TUTORIAL_COLORS].reverse()) {
        // Keep matching the missing pattern (always guaranteed on board after refill!)
        const missing = tutorialMissingPattern(run.openingTutorial)!;
        const set = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, missing));
        expect(set).toBeDefined();
        const preferCol = allSets(run.board, run.attributes).find(s =>
          matchesTutorialPattern(s, run.attributes, `same_color:${col}`)
        );
        run = playSet(run, preferCol ?? set!);
      }
      while (run.openingTutorial?.phase === 'color') {
        const missing = tutorialMissingPattern(run.openingTutorial)!;
        const set = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, missing))!;
        expect(set).toBeDefined();
        run = playSet(run, set);
      }
      expect(run.openingTutorial?.phase).toBe('shape');

      // Complete Phase 2 by doing 7 repeated all-different matches first -> must NOT advance early!
      for (let i = 0; i < 7; i++) {
        const diffS = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'diff'));
        if (diffS) run = playSet(run, diffS);
      }
      expect(run.openingTutorial?.phase).toBe('shape');

      // Now finish each required all-same shape -> guaranteed present after refill!
      let guard = 0;
      while (run.openingTutorial?.phase === 'shape' && guard++ < 6) {
        const missing = tutorialMissingPattern(run.openingTutorial)!;
        const set = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, missing))!;
        expect(set).toBeDefined();
        run = playSet(run, set);
      }
      expect(run.openingTutorial?.phase).toBe('combine');
    }
  });

  it('allows headless balance bots to complete fresh 1-1 cleanly in ~16-25 matches across seeds', () => {
    const lvl11 = getLevel('1-1');
    for (const seed of [1, 7, 42, 99]) {
      const out = simulateRun(lvl11, createNewSave(), BOTS.average, seed);
      expect(out.state.status).toBe('won');
      expect(out.stars).toBe(1);
      expect(out.state.matches).toBeGreaterThanOrEqual(16);
      expect(out.state.matches).toBeLessThanOrEqual(25);
    }
  });

  it('always awards 1-1’s 1★ Optional Challenge even if a beginner makes mistakes while learning', () => {
    const lvl11 = getLevel('1-1');
    const run = createRun(lvl11, createNewSave(), { seed: 5 });
    const wonWithMistakes: RunState = { ...run, status: 'won', endReason: 'defeated', mistakes: 6 };
    expect(computeStars(wonWithMistakes)).toBe(1);
    expect(tutorialMissingPattern(run.openingTutorial)).toBe('diff');
  });
});
