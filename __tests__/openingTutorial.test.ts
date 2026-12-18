/** End-to-end engine & coaching verification for the 4-phase guided World 1-1 opening tutorial. */
import { createRun, runReducer, computeStars, baseCardReward } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import {
  ALL_TUTORIAL_COLORS, ALL_TUTORIAL_SHAPES, PATTERN_NUDGE_THRESHOLD,
  advanceEarlyPatternTracker, createEarlyPatternTracker,
  matchesTutorialPattern, OPENING_TUTORIAL_TARGETS, tutorialMissingPattern,
} from '@/adventure/engine/openingTutorial';
import { computeLiveGuidance } from '@/adventure/coach';
import { getLevel } from '@/adventure/data/levels';
import { applyLevelResult, createNewSave, equippedCharms } from '@/adventure/progress';
import { simulateRun, BOTS } from '@/adventure/engine/bot';
import type { Card } from '@/types';
import type { RunState } from '@/adventure/types';

const EMPTY_FX = {
  explosiveCards: [], laserCards: [], laserCount: 0, fireCards: [], ricochetCards: [], ricochetCount: 0,
  autoMatchedSets: [], bonusPoints: 0, bonusMoney: 0, bonusHealing: 0, bonusCoins: 0, bonusTime: 0,
  bonusHints: 0, boardGrowth: 0, notifications: [], timeGainTriggered: false,
};
const playSet = (run: RunState, picked: Card[], opts: { useEmptyUiEffects?: boolean; resolveWeapons?: boolean } = {}): RunState => {
  const matched = runReducer(run, {
    type: 'MATCH', cards: picked,
    ...(opts.resolveWeapons ? { resolveWeapons: true } : { rewards: picked.map(baseCardReward), ...(opts.useEmptyUiEffects ? { effects: EMPTY_FX } : {}) }),
  });
  return runReducer(matched, { type: 'REPLACE', ids: matched.replacing.length > 0 ? matched.replacing : picked.map(c => c.id) });
};
const findPattern = (run: RunState, pat: Parameters<typeof matchesTutorialPattern>[2]) =>
  allSets(run.board, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, pat));

describe('Guided 4-phase World 1-1 opening tutorial', () => {
  it('blocks progression until all-different AND every all-same color/shape are completed, then runs Combine -> Blast Powder -> KO', () => {
    const lvl11 = getLevel('1-1');
    let run = createRun(lvl11, createNewSave(), { seed: 101 });

    expect(run.openingTutorial).toMatchObject({ phase: 'color', damageBarUnlocked: false });
    expect(run.attributes).toEqual(['color']);
    expect(run.board).toHaveLength(9);
    expect(run.board.every(c => c.shape === 'oval')).toBe(true);
    expect(run.weapons).toHaveLength(0);

    for (let i = 0; i < 2; i++) {
      const sameOrange = findPattern(run, 'same_color:red');
      if (sameOrange) run = playSet(run, sameOrange);
    }
    const sameBlue = findPattern(run, 'same_color:green')!;
    expect(sameBlue).toBeDefined();
    run = playSet(run, sameBlue);
    expect(run.openingTutorial).toMatchObject({ phase: 'color', colorSame: true, colorDiff: false });
    expect(computeLiveGuidance(run)!.message).toMatch(/all different colors/i);

    const diffColor = findPattern(run, 'diff')!;
    expect(diffColor).toBeDefined();
    run = playSet(run, diffColor);
    expect(run.openingTutorial).toMatchObject({ phase: 'color', colorDiff: true });
    expect(tutorialMissingPattern(run.openingTutorial)).toBe('same_color:purple');
    expect(computeLiveGuidance(run)!.message).toMatch(/3\/4.*purple/i);

    const samePink = findPattern(run, 'same_color:purple')!;
    expect(samePink).toBeDefined();
    run = playSet(run, samePink);

    expect(run.openingTutorial?.phase).toBe('shape');
    expect(run.attributes).toEqual(['shape']);
    expect(run.board).toHaveLength(9);
    expect(run.board.every(c => c.color === 'red')).toBe(true);
    expect(computeLiveGuidance(run)!.message).toMatch(/New trait \(Shape\)/i);

    for (let i = 0; i < 2; i++) {
      const diff = findPattern(run, 'diff')!;
      expect(diff).toBeDefined();
      run = playSet(run, diff);
    }
    expect(run.openingTutorial?.phase).toBe('shape');
    expect(tutorialMissingPattern(run.openingTutorial)).toBe('same_shape:oval');
    expect(computeLiveGuidance(run)!.message).toMatch(/1\/4.*circles/i);

    for (let idx = 0; idx < ALL_TUTORIAL_SHAPES.length; idx++) {
      const target = findPattern(run, `same_shape:${ALL_TUTORIAL_SHAPES[idx]}`)!;
      expect(target).toBeDefined();
      run = playSet(run, target);
      if (idx < ALL_TUTORIAL_SHAPES.length - 1) expect(run.openingTutorial?.phase).toBe('shape');
    }

    expect(run.openingTutorial?.phase).toBe('combine');
    expect(run.attributes).toEqual(['shape', 'color']);
    expect(new Set(run.board.map(c => `${c.shape}|${c.color}`)).size).toBe(9);
    expect(computeLiveGuidance(run)!.message).toMatch(/Combine both/i);

    for (let i = 0; i < 3; i++) {
      const set = findPattern(run, 'same_color')!;
      expect(set).toBeDefined();
      run = playSet(run, set);
    }
    expect(run.openingTutorial?.phase).toBe('combine');
    expect(computeLiveGuidance(run)!.message).toMatch(/all different colors AND shapes/i);

    const comboSameShape = findPattern(run, 'same_shape')!;
    expect(comboSameShape).toBeDefined();
    run = playSet(run, comboSameShape);
    expect(run.openingTutorial?.phase).toBe('combine');

    const comboAllDiff = findPattern(run, 'all_diff')!;
    expect(comboAllDiff).toBeDefined();
    run = playSet(run, comboAllDiff);

    expect(run.openingTutorial).toMatchObject({ phase: 'weapon', weaponGiven: true, damageBarUnlocked: true, forceNextBlast: true });
    expect(run.weapons.map(w => w.id)).toEqual(['blast-powder']);
    expect(run.stats.explosionChance).toBe(70);
    expect(run.foeHp).toBeGreaterThanOrEqual(Math.round(run.foeMaxHp * OPENING_TUTORIAL_TARGETS.combineHpFloorPct));

    // Phase 4 guarantees an all-Circle Set on board; non-Circle Sets do not consume the first blast
    const nonCircleSet = allSets(run.board, run.attributes).find(s => !s.every(c => c.shape === 'oval'));
    if (nonCircleSet) {
      run = playSet(run, nonCircleSet, { useEmptyUiEffects: true });
      expect(run.openingTutorial).toMatchObject({ forceNextBlast: true, firstBlastLanded: false });
      expect(run.explosionsTriggered).toBe(0);
    }

    const circleSet = findPattern(run, 'same_shape:oval')!;
    expect(circleSet).toBeDefined();
    run = playSet(run, circleSet, { useEmptyUiEffects: true });
    expect(run.openingTutorial).toMatchObject({ forceNextBlast: false, firstBlastLanded: true });
    expect(run.explosionsTriggered).toBeGreaterThanOrEqual(1);
    expect(run.lastSetIgnition?.turnDamage).toBeGreaterThan(6);
    expect(run.lastSetIgnition?.followUps?.some(f => f.sourceRef === 'weapon:blast-powder')).toBe(true);
    expect(run.status).toBe('playing');
    expect(computeLiveGuidance(run)!.message).not.toMatch(/Tap the damage bar/i);
    expect(computeLiveGuidance(run)!.message).toMatch(/knock out Scout Bloop/i);

    run = runReducer(run, { type: 'TUTORIAL_MARK_INSPECTED' });
    expect(run.openingTutorial?.breakdownInspected).toBe(true);

    for (let guard = 0; run.status === 'playing' && guard < 20; guard++) {
      run = playSet(run, allSets(run.board, run.attributes)[0], { resolveWeapons: true });
    }
    expect(run.status).toBe('won');
    expect(run.matches).toBeGreaterThanOrEqual(16);
    expect(run.matches).toBeLessThanOrEqual(26);
    expect(computeStars(run)).toBe(1);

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
      run = playSet(run, findPattern(run, 'diff')!);
      for (const col of [...ALL_TUTORIAL_COLORS].reverse()) {
        const set = findPattern(run, tutorialMissingPattern(run.openingTutorial)!);
        expect(set).toBeDefined();
        run = playSet(run, findPattern(run, `same_color:${col}`) ?? set!);
      }
      while (run.openingTutorial?.phase === 'color') {
        const set = findPattern(run, tutorialMissingPattern(run.openingTutorial)!)!;
        expect(set).toBeDefined();
        run = playSet(run, set);
      }
      expect(run.openingTutorial?.phase).toBe('shape');

      for (let i = 0; i < 7; i++) {
        const diffS = findPattern(run, 'diff');
        if (diffS) run = playSet(run, diffS);
      }
      expect(run.openingTutorial?.phase).toBe('shape');

      for (let guard = 0; run.openingTutorial?.phase === 'shape' && guard < 6; guard++) {
        const set = findPattern(run, tutorialMissingPattern(run.openingTutorial)!)!;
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

  it('evaluates 1-1’s First Boom (1+ explosion) Optional Challenge honestly even if a beginner makes mistakes while learning', () => {
    const run = createRun(getLevel('1-1'), createNewSave(), { seed: 5 });
    expect(computeStars({ ...run, status: 'won', endReason: 'defeated', mistakes: 6, fightMetrics: { ...run.fightMetrics, blasts: 0 } })).toBe(0);
    expect(computeStars({ ...run, status: 'won', endReason: 'defeated', mistakes: 6, fightMetrics: { ...run.fightMetrics, blasts: 1 } })).toBe(1);
    expect(tutorialMissingPattern(run.openingTutorial)).toBe('diff');
  });

  it('triggers PatternNudge once after >3 consecutive all-same (or all-different) matches when the opposite is still needed', () => {
    expect(PATTERN_NUDGE_THRESHOLD).toBe(4);
    const lvl11 = getLevel('1-1');
    let run = createRun(lvl11, createNewSave(), { seed: 101 });

    // 3 consecutive all-same color matches -> NO nudge yet (must be strictly > 3, i.e. 4th!)
    for (let i = 0; i < 3; i++) {
      const sameSet = allSets(run.board, run.attributes).find(s => s[0].color === s[1].color)!;
      expect(sameSet).toBeDefined();
      run = playSet(run, sameSet);
      expect(run.openingTutorial?.pendingPatternNudge ?? null).toBeNull();
      expect(run.openingTutorial?.consecutiveSameCount).toBe(i + 1);
    }

    // 4th consecutive all-same color match while colorDiff is still false -> triggers 'try_diff' once!
    const fourthSame = allSets(run.board, run.attributes).find(s => s[0].color === s[1].color)!;
    expect(fourthSame).toBeDefined();
    run = playSet(run, fourthSame);
    expect(run.openingTutorial?.pendingPatternNudge).toBe('try_diff');
    expect(run.openingTutorial?.patternNudgeShown?.diff).toBe(true);

    // 5th consecutive all-same color match does NOT fire again (shown once per direction)
    const fifthSame = allSets(run.board, run.attributes).find(s => s[0].color === s[1].color)!;
    expect(fifthSame).toBeDefined();
    run = playSet(run, fifthSame);
    expect(run.openingTutorial?.pendingPatternNudge).toBeNull();

    // Standalone 1-1..1-3 early pattern tracker mirrors the exact >3 rule for both directions
    const sameCards: Card[] = [
      { id: 's1', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 's2', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 's3', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
    ];
    const diffCards: Card[] = [
      { id: 'd1', shape: 'diamond', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 'd2', shape: 'oval', color: 'green', number: 1, shading: 'solid', selected: false },
      { id: 'd3', shape: 'squiggle', color: 'purple', number: 1, shading: 'solid', selected: false },
    ];

    let tracker = createEarlyPatternTracker();
    for (let i = 0; i < 3; i++) {
      const step = advanceEarlyPatternTracker(tracker, sameCards, ['shape', 'color']);
      tracker = step.next;
      expect(step.nudge).toBeNull();
    }
    const fourth = advanceEarlyPatternTracker(tracker, sameCards, ['shape', 'color']);
    expect(fourth.nudge).toBe('try_diff');
    const fifth = advanceEarlyPatternTracker(fourth.next, sameCards, ['shape', 'color']);
    expect(fifth.nudge).toBeNull();

    // Reverse direction (all-different streak when all-same has never been played)
    let diffTracker = createEarlyPatternTracker();
    for (let i = 0; i < 3; i++) {
      const step = advanceEarlyPatternTracker(diffTracker, diffCards, ['shape', 'color']);
      diffTracker = step.next;
      expect(step.nudge).toBeNull();
    }
    const fourthDiff = advanceEarlyPatternTracker(diffTracker, diffCards, ['shape', 'color']);
    expect(fourthDiff.nudge).toBe('try_same');
    expect(advanceEarlyPatternTracker(fourthDiff.next, diffCards, ['shape', 'color']).nudge).toBeNull();
  });
});
