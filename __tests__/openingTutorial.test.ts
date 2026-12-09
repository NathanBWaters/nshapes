/**
 * End-to-end engine & coaching verification for the 4-phase guided World 1-1 opening:
 *   Phase 1 (`color`)   -> 1 feature (Color only, all Circles), >=3 matches + same & diff
 *   Phase 2 (`shape`)   -> 1 feature (Shape only, all Orange), >=3 matches + same & diff
 *   Phase 3 (`combine`) -> 2 features (Color + Shape), >=7 matches + all 3 valid combos
 *   Phase 4 (`weapon`)  -> Damage Bar revealed, Lv 1 Blast Powder equipped live,
 *                          forced explosion on first match, Damage Bar breakdown inspection,
 *                          and clean 3★ KO with Piñata as the end-of-battle prize!
 */
import { createRun, runReducer, computeStars, baseCardReward } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import {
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
  it('progresses cleanly through Color -> Shape -> Combine -> Blast Powder -> forced first explosion -> KO in ~18-22 matches', () => {
    const lvl11 = getLevel('1-1');
    let run = createRun(lvl11, createNewSave(), { seed: 101 });

    // ── Phase 1: Color only (all Circles) ──
    expect(run.openingTutorial?.phase).toBe('color');
    expect(run.attributes).toEqual(['color']);
    expect(run.board).toHaveLength(9);
    expect(run.board.every(c => c.shape === 'oval')).toBe(true);
    expect(run.weapons).toHaveLength(0);
    expect(run.openingTutorial?.damageBarUnlocked).toBe(false);

    // Do 2 all-same-color matches first -> coach should nudge all-different colors!
    for (let i = 0; i < 2; i++) {
      const same = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'same'))!;
      expect(same).toBeDefined();
      run = playSet(run, same);
    }
    expect(run.openingTutorial?.phase).toBe('color');
    expect(run.openingTutorial?.colorSame).toBe(true);
    expect(run.openingTutorial?.colorDiff).toBe(false);
    expect(computeLiveGuidance(run)!.message).toMatch(/all different colors/i);

    // Match 3: all-different colors -> transitions cleanly to Phase 2 (Shape)!
    const diffColor = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'diff'))!;
    expect(diffColor).toBeDefined();
    run = playSet(run, diffColor);

    // ── Phase 2: Shape only (all Orange) ──
    expect(run.openingTutorial?.phase).toBe('shape');
    expect(run.attributes).toEqual(['shape']);
    expect(run.board).toHaveLength(9);
    expect(run.board.every(c => c.color === 'red')).toBe(true);
    expect(computeLiveGuidance(run)!.message).toMatch(/Shape/i);

    // Do 2 all-different-shape matches -> coach nudges all-same shape!
    for (let i = 0; i < 2; i++) {
      const diff = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'diff'))!;
      expect(diff).toBeDefined();
      run = playSet(run, diff);
    }
    expect(run.openingTutorial?.phase).toBe('shape');
    expect(computeLiveGuidance(run)!.message).toMatch(/all the same shape/i);

    // Match 3: all-same shape -> transitions cleanly to Phase 3 (Combine)!
    const sameShape = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'same'))!;
    expect(sameShape).toBeDefined();
    run = playSet(run, sameShape);

    // ── Phase 3: Color + Shape combined (all 9 unique cards initially, >=7 matches + all 3 combos) ──
    expect(run.openingTutorial?.phase).toBe('combine');
    expect(run.attributes).toEqual(['shape', 'color']);
    expect(new Set(run.board.map(c => `${c.shape}|${c.color}`)).size).toBe(9);
    expect(computeLiveGuidance(run)!.message).toMatch(/Combine both/i);

    // Play 5 same-color matches -> coach nudges missing all-different combo!
    for (let i = 0; i < 5; i++) {
      const set = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'same_color'))!;
      expect(set).toBeDefined();
      run = playSet(run, set);
    }
    expect(run.openingTutorial?.phase).toBe('combine');
    expect(computeLiveGuidance(run)!.message).toMatch(/all different colors AND shapes/i);

    // Play 1 same-shape match, then 1 all-different match -> hits 7 matches + all 3 combos -> Phase 4!
    const comboSameShape = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'same_shape'))!;
    expect(comboSameShape).toBeDefined();
    run = playSet(run, comboSameShape);
    expect(run.openingTutorial?.phase).toBe('combine');

    const comboAllDiff = allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, 'all_diff'))!;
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
    expect(run.status).toBe('playing'); // Dozy Bunny survives so player inspects Damage Bar & plays more!
    expect(computeLiveGuidance(run)!.message).toMatch(/Tap the damage bar/i);

    // Player taps Damage Bar to open breakdown
    run = runReducer(run, { type: 'TUTORIAL_MARK_INSPECTED' });
    expect(run.openingTutorial?.breakdownInspected).toBe(true);
    expect(computeLiveGuidance(run)!.message).toMatch(/knock out Dozy Bunny/i);

    // Finish off Dozy Bunny in a handful of matches!
    let guard = 0;
    while (run.status === 'playing' && guard++ < 20) {
      run = playSet(run, allSets(run.board, run.attributes)[0], { resolveWeapons: true });
    }
    expect(run.status).toBe('won');
    expect(run.matches).toBeGreaterThanOrEqual(16);
    expect(run.matches).toBeLessThanOrEqual(24);
    expect(computeStars(run)).toBe(3);

    // Option A: Blast Powder is kept in save & equipped, while UnlockReveal celebrates ONLY Piñata!
    const res = applyLevelResult(createNewSave(), lvl11, computeStars(run), run.coins, run);
    expect(res.save.stars['1-1']).toBe(3);
    expect(res.save.armory).toEqual(['blast-powder', 'pinata']);
    expect(equippedCharms(res.save)).toEqual(['blast-powder', 'pinata']);
    expect(res.unlocks.filter(u => u.kind === 'weapon').map(u => u.id)).toEqual(['pinata']);
  });

  it('allows headless balance bots to complete fresh 1-1 cleanly in ~18-22 matches across seeds', () => {
    const lvl11 = getLevel('1-1');
    for (const seed of [1, 7, 42, 99]) {
      const out = simulateRun(lvl11, createNewSave(), BOTS.average, seed);
      expect(out.state.status).toBe('won');
      expect(out.stars).toBe(3);
      expect(out.state.matches).toBeGreaterThanOrEqual(16);
      expect(out.state.matches).toBeLessThanOrEqual(25);
    }
  });

  it('always awards 3★ on 1-1 even if a beginner makes mistakes while learning', () => {
    const lvl11 = getLevel('1-1');
    const run = createRun(lvl11, createNewSave(), { seed: 5 });
    const wonWithMistakes: RunState = { ...run, status: 'won', endReason: 'defeated', mistakes: 6 };
    expect(computeStars(wonWithMistakes)).toBe(3);
    expect(tutorialMissingPattern(run.openingTutorial)).toBe('diff');
  });
});
