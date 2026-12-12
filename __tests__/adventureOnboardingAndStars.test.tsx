import React from 'react';
import { render, fireEvent, act, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import LevelResults, { resetRetryNudgeForTest } from '@/adventure/components/LevelResults';
import { MAIN_LEVELS, PRACTICE_LEVELS, getLevel } from '@/adventure/data/levels';
import { applyLevelResult, COACH_KEYS, createMaxedSave, createNewSave, createSaveBefore, equipCharm, isMapAndCampUnlocked } from '@/adventure/progress';
import { getFeaturesForLevel, isBareTutorialRun, startingLoadout } from '@/adventure/loadout';
import { baseCardReward, createRun, runReducer, computeStars } from '@/adventure/engine/run';
import { explainStarBreakdown } from '@/adventure/engine/challenges';
import {
  FIRST_MISMATCH_PAUSE_COACH_KEY,
  assistCardsFor,
  assistStepsFor,
  companionMapGreeting,
  companionResultsLine,
  companionVoice,
  computeLiveGuidance,
  describeSingleCardTraits,
  describeValidSetWhy,
  fightRemarks,
  evaluateTripleTraits,
  explainInvalidPick,
  predictThirdCard,
  shouldAllowDamageBarInspect,
  shouldShowDamageNumbers,
  shouldShowPassiveHud,
} from '@/adventure/coach';
import { ASSIST_RULES } from '@/adventure/data/rules';
import { MECHANICS } from '@/adventure/data/mechanics';
import { STORY } from '@/adventure/data/story';
import { FIGHTERS } from '@/adventure/data/fighters';
import { lessonsDueBefore, taughtOnPreview } from '@/adventure/lessons';
import LevelPreview from '@/adventure/components/LevelPreview';
import AdventureMap from '@/adventure/components/AdventureMap';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import Camp from '@/adventure/components/Camp';
import AdventureRun from '@/adventure/components/AdventureRun';
import MainMenu from '@/components/MainMenu';
import { writeAdventureSave } from '@/adventure/save';
import { starRewards, unlockablesOf } from '@/adventure/data/rewards';
import type { RunState } from '@/adventure/types';
import { allSets } from '@/adventure/engine/sets';
import type { Card } from '@/types';

const mockKvStore = new Map<string, string>();

jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockKvStore.get(key),
    set: (key: string, val: string) => {
      mockKvStore.set(key, val);
    },
    remove: (key: string) => {
      mockKvStore.delete(key);
    },
  },
  // The main menu asks whether a classic-mode game is waiting to be resumed: none here
  SavedGameStorage: { hasSavedGame: () => false, load: () => null },
}));

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: () => undefined, music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}` }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `weapon-avatar-${weapon?.name ?? 'weapon'}` }),
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) => ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const makeCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'] = 1,
  shading: Card['shading'] = 'solid'
): Card => ({
  id,
  shape,
  color,
  number,
  shading,
  selected: false,
});

/** The fight clock moves on by this many seconds with nothing matched. */
const wait = (run: RunState, seconds: number): RunState => {
  let next = run;
  for (let i = 0; i < seconds * 4; i++) next = runReducer(next, { type: 'TICK', ms: 250 });
  return next;
};

/** Make a Set and deal the next cards. */
const score = (run: RunState, cards: Card[]): RunState => {
  const scored = runReducer(run, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
  return runReducer(scored, { type: 'REPLACE', ids: cards.map(c => c.id) });
};

describe('Adventure first minutes: show, then say', () => {
  beforeEach(() => {
    mockKvStore.clear();
  });

  it('explains a Set and a wrong pick in the cards’ own words, trait by trait', () => {
    const sameColor = [makeCard('a', 'diamond', 'red'), makeCard('b', 'oval', 'red'), makeCard('c', 'squiggle', 'red')];
    expect(describeValidSetWhy(sameColor, ['shape', 'color'])).toBe('All orange, all different shapes.');
    expect(evaluateTripleTraits(sameColor, ['shape', 'color'])).toEqual([
      { attr: 'color', status: 'pass', label: 'Color: all orange', detail: 'all orange', brief: 'all orange' },
      { attr: 'shape', status: 'pass', label: 'Shape: all different', detail: 'all different', brief: 'all different' },
    ]);

    const allDiff = [makeCard('a', 'diamond', 'red'), makeCard('b', 'oval', 'green'), makeCard('c', 'squiggle', 'purple')];
    expect(describeValidSetWhy(allDiff, ['shape', 'color'])).toBe('All different colors and shapes.');

    // One trait wrong: named with the cards that were picked, and the trait that passed is shown too
    const badColor = [makeCard('a', 'diamond', 'red'), makeCard('b', 'oval', 'red'), makeCard('c', 'squiggle', 'green')];
    expect(explainInvalidPick(badColor, ['shape', 'color'], 'Orange Tabby')).toBe('Almost! Color was 2 orange + 1 blue.');
    expect(evaluateTripleTraits(badColor, ['shape', 'color'])).toEqual([
      { attr: 'color', status: 'fail', label: 'Color: 2 orange + 1 blue', detail: '2 orange + 1 blue', brief: '2 + 1' },
      { attr: 'shape', status: 'pass', label: 'Shape: all different', detail: 'all different', brief: 'all different' },
    ]);

    const badNumber = [makeCard('a', 'oval', 'purple', 2), makeCard('b', 'oval', 'purple', 2), makeCard('c', 'oval', 'purple', 3)];
    expect(explainInvalidPick(badNumber, ['shape', 'color', 'number'], 'Corgi')).toBe('Almost! Number was two 2s + one 3.');

    const badBoth = [makeCard('a', 'oval', 'red'), makeCard('b', 'oval', 'red'), makeCard('c', 'diamond', 'green')];
    expect(explainInvalidPick(badBoth, ['shape', 'color'])).toBe('Not a match: Color and Shape were 2 alike + 1 odd.');
  });

  it('every line the companion says in a fight fits a speech bubble', () => {
    const lines = [
      ...Object.values(MECHANICS).flatMap(m => (m.coach ? [m.coach] : [])),
      explainInvalidPick([makeCard('a', 'squiggle', 'purple', 2), makeCard('b', 'squiggle', 'purple', 2), makeCard('c', 'squiggle', 'purple', 3)], ['shape', 'color', 'number']),
      explainInvalidPick([makeCard('a', 'squiggle', 'purple'), makeCard('b', 'squiggle', 'purple'), makeCard('c', 'diamond', 'green')], ['shape', 'color']),
    ];
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(64);
    // Every World 1 level opens with a line of its own
    for (const level of MAIN_LEVELS.filter(l => l.biome === 'meadow').slice(1)) {
      expect(MECHANICS[level.introduces].coach).toBeTruthy();
    }
  });

  it('names the exact third card two picked cards need', () => {
    const c1 = makeCard('1', 'diamond', 'red', 1);
    const c2 = makeCard('2', 'oval', 'red', 2);
    const matchingThird = makeCard('3', 'squiggle', 'red', 3);
    const wrongThird = makeCard('4', 'oval', 'green', 3);

    const onBoard = predictThirdCard([c1, c2], ['shape', 'color'], [c1, c2, matchingThird]);
    expect(onBoard).not.toBeNull();
    expect(onBoard!.neededSummary).toBe('an orange bolt');
    expect(onBoard!.existsOnBoard).toBe(true);
    expect(onBoard!.cardId).toBe('3');
    expect(onBoard!.identicalPair).toBe(false);
    expect(onBoard!.pills).toEqual([
      { attr: 'color', status: 'hint', label: 'Color: same → orange', detail: 'orange (same)', brief: 'orange' },
      { attr: 'shape', status: 'hint', label: 'Shape: different → bolt', detail: 'bolt (different)', brief: 'bolt' },
    ]);

    const threeTrait = predictThirdCard([c1, c2], ['shape', 'color', 'number'], [c1, c2, wrongThird]);
    expect(threeTrait!.neededSummary).toBe('3 orange bolts');
    expect(threeTrait!.existsOnBoard).toBe(false);
    expect(threeTrait!.cardId).toBeNull();
    expect(threeTrait!.pills).toHaveLength(3);
  });

  it('walks 1-1 through guided 1-trait Color -> Shape -> Combine -> Blast Powder phases with 15s stuck rescue', () => {
    const level = getLevel('1-1');
    let run = createRun(level, createNewSave(), { seed: 42 });

    // Phase 1 opens on 1-trait Color Circles with free exploration (zero dimmed lock-in)
    expect(run.attributes).toEqual(['color']);
    expect(run.board.every(c => c.shape === 'oval')).toBe(true);
    const step1 = computeLiveGuidance(run)!;
    expect(step1.kind).toBe('lesson');
    expect(step1.glowIds).toHaveLength(0);
    expect(step1.dimIds).toHaveLength(0);
    expect(step1.message).toMatch(/all the same color, or all different/i);

    // Match 1 (all-same color): praise celebrates all-same color, nothing highlighted while leaving
    const sameColorSet = allSets(run.board, run.attributes).find(s => new Set(s.map(c => c.color)).size === 1)!;
    const landing = runReducer(run, { type: 'MATCH', cards: sameColorSet, rewards: sameColorSet.map(baseCardReward) });
    const praise = computeLiveGuidance(landing)!;
    expect(praise.message).toMatch(/all the same color/i);
    expect(praise.glowIds).toHaveLength(0);
    run = runReducer(landing, { type: 'REPLACE', ids: sameColorSet.map(c => c.id) });

    // After 14s quiet still no auto-highlight; at 15s rescue lights a 3-card match
    expect(computeLiveGuidance(wait(run, 14))!.glowIds).toHaveLength(0);
    const step2Rescue = computeLiveGuidance(wait(run, 15))!;
    expect(step2Rescue.kind).toBe('rescue');
    expect(step2Rescue.glowIds).toHaveLength(3);

    // Two cards held on 1-trait Color board: companion names the completing circle cleanly
    const triple = allSets(run.board, run.attributes)[0];
    const held = computeLiveGuidance(run, { selectedCount: 2, selectedCards: [triple[0], triple[1]] })!;
    expect(held.kind).toBe('pair');
    expect(held.message).toMatch(/^Find an? (orange|blue|pink) circle!$/);

    // A wrong pick (2 alike + 1 odd): explains why and lights a valid Set to try
    const pairSameColor = run.board.filter(c => c.color === run.board[0].color).slice(0, 2);
    const oddColor = run.board.find(c => c.color !== run.board[0].color)!;
    const wrong = [pairSameColor[0], pairSameColor[1], oddColor];
    const note = explainInvalidPick(wrong, run.attributes, run.fighter);
    const mistake = computeLiveGuidance(run, { mistakeNote: note, mistakeCards: wrong })!;
    expect(mistake.kind).toBe('mistake');
    expect(mistake.message).toBe(`${note} Try these!`);
    expect(mistake.glowIds).toHaveLength(3);
    expect(mistake.pills!.some(p => p.status === 'fail')).toBe(true);
  });

  it('helps beginners on 1-1..1-4 (15s on 1-1, max 2 assists on 1-4) and stops automatic stuck-hints from 1-5 onward', () => {
    expect(assistStepsFor(getLevel('1-1'))).toEqual(ASSIST_RULES.firstLevel);
    expect(ASSIST_RULES.firstLevel[0]).toBe(15);
    expect(assistStepsFor(getLevel('1-2'))).toEqual(ASSIST_RULES.twoTraits);
    expect(assistStepsFor(getLevel('1-4'))).toEqual(ASSIST_RULES.twoTraits);
    expect(assistStepsFor(getLevel('1-5'))).toEqual([]);
    expect(assistStepsFor(getLevel('2-1'))).toEqual([]);
    expect(assistStepsFor(getLevel('3-1'))).toEqual([]);
    expect(assistStepsFor(getLevel('3-2'))).toEqual([]);
    expect(assistStepsFor(PRACTICE_LEVELS[0])).toBeNull();
    expect(assistCardsFor(getLevel('1-1'), 14_000)).toBe(0);
    expect(assistCardsFor(getLevel('1-1'), 15_000)).toBe(1);
    expect(assistCardsFor(getLevel('1-2'), 9_000)).toBe(0);
    expect(assistCardsFor(getLevel('1-2'), 10_000)).toBe(1);
    expect(assistCardsFor(getLevel('1-2'), 22_000)).toBe(3);
    expect(assistCardsFor(getLevel('1-5'), 60_000)).toBe(0);
    expect(assistCardsFor(getLevel('2-1'), 600_000)).toBe(0);

    // 1-5 starts 1D Number (All Blue Bolts) on twelve cards: lights an example Set for Number with its feature pill, then stays hands-off after seenIntro
    const level = getLevel('1-5');
    const save = createSaveBefore('1-5');
    const run = createRun(level, save, { seed: 9 });
    const open15 = computeLiveGuidance(run)!;
    expect(open15.kind).toBe('lesson');
    expect(open15.message).toBe(MECHANICS[level.introduces].coach);
    expect(open15.pills).toHaveLength(1);
    expect(open15.pills![0].attr).toBe('number');

    const [twoT1, twoT2, twoT3] = ASSIST_RULES.twoTraits;
    let run13 = createRun(getLevel('1-3'), createSaveBefore('1-3'), { seed: 9 });
    expect(computeLiveGuidance(wait(run13, twoT1 - 1), { seenIntro: true })).toBeNull();
    run13 = wait(run13, twoT1);
    const one = computeLiveGuidance(run13, { seenIntro: true })!;
    expect(one.kind).toBe('rescue');
    expect(one.glowIds).toHaveLength(1);
    expect(one.message).toBe('Stuck? Start with this one.');
    run13 = wait(run13, twoT2 - twoT1);
    const two = computeLiveGuidance(run13, { seenIntro: true })!;
    expect(two.glowIds).toHaveLength(2);
    expect(two.glowIds).toContain(one.glowIds[0]);
    run13 = wait(run13, twoT3 - twoT2);
    const three = computeLiveGuidance(run13, { seenIntro: true })!;
    expect(three.glowIds).toHaveLength(3);
    // What is lit really is a Set
    const litCards = run13.board.filter(c => three.glowIds.includes(c.id));
    expect(allSets(litCards, run13.attributes)).toHaveLength(1);
    expect(three.pills!.every(p => p.status === 'pass')).toBe(true);

    // A foe that switches auto-hints off switches this off too
    expect(computeLiveGuidance(run13, { seenIntro: true, noAssist: true })).toBeNull();

    // Making a Set starts the count again
    run13 = score(run13, litCards);
    expect(computeLiveGuidance(run13, { seenIntro: true })).toBeNull();

    // 1-4 caps automatic stuck-hints at 2 per battle
    const quiet14 = wait(createRun(getLevel('1-4'), createSaveBefore('1-4'), { seed: 9 }), twoT1);
    expect(computeLiveGuidance(quiet14, { seenIntro: true, assistsUsed: 1 })!.kind).toBe('rescue');
    expect(computeLiveGuidance(quiet14, { seenIntro: true, assistsUsed: 2 })).toBeNull();
    // 1-5 keeps its Number intro lesson until matched, with no automatic rescue hints afterward
    expect(computeLiveGuidance(wait(run, 30), { seenIntro: true })!.kind).toBe('lesson');
  });

  it('points at a Set that helps the level’s ★★★ challenge when the board has one', () => {
    // 1-2 asks for all-red Sets
    const level = getLevel('1-2');
    const save = createSaveBefore('1-2');
    const base = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      .map(seed => createRun(level, save, { seed }))
      .find(r => allSets(r.board, r.attributes).some(s => s.every(c => c.color === 'red')))!;
    expect(base).toBeTruthy();
    const run = wait(base, ASSIST_RULES.twoTraits[2]);
    const help = computeLiveGuidance(run, { seenIntro: true })!;
    const cards = run.board.filter(c => help.glowIds.includes(c.id));
    expect(cards).toHaveLength(3);
    expect(cards.every(c => c.color === 'red')).toBe(true);
  });

  it('says so when the end is in sight, and makes a near miss a reason to try again', () => {
    const level = getLevel('1-3');
    const save = createSaveBefore('1-3');
    let run = createRun(level, save, { seed: 5 });
    run = score(run, allSets(run.board, run.attributes)[0]);

    // One plain Set from a knockout
    expect(computeLiveGuidance({ ...run, foeHp: 3 }, { seenIntro: true })!.message).toBe('Purr-fect! One more match does it!');
    // The last move, with the foe still standing
    const last = computeLiveGuidance({ ...run, foeHp: 12, movesLeft: 1 }, { seenIntro: true })!;
    expect(last.message).toBe('Last move. Make it count!');
    // Mid-fight, with moves in hand: nothing to add
    expect(computeLiveGuidance({ ...run, foeHp: 12, movesLeft: 5 }, { seenIntro: true })).toBeNull();

    // The foe survived on a sliver of health: the results line says how close it was
    const survived = { ...run, status: 'won' as const, endReason: 'survived' as const, foeHp: 4, movesLeft: 0 };
    expect(companionResultsLine(level, survived, computeStars(survived), false)).toBe(`So close! ${run.foeName} had just 4 HP left.`);
    // Nowhere near: the fighter's usual line (with {foe} filled in with the enemy's actual name)
    const far = { ...survived, foeHp: run.foeMaxHp - 3 };
    expect(companionResultsLine(level, far, computeStars(far), false)).toBe(
      companionVoice('Orange Tabby').win1.replace('{foe}', run.foeName)
    );
  });

  it('the fighter remarks on how the fight is going, most important first', () => {
    const level = getLevel('1-2');
    const run = createRun(level, createSaveBefore('1-2'), { seed: 5 });
    const keys = (r: RunState, met = false) => fightRemarks(r, met).map(x => x.key);
    const tabby = companionVoice('Orange Tabby');
    expect(keys(run)).toEqual([]);
    expect(fightRemarks({ ...run, foeHp: run.foeMaxHp / 2 }, false)).toEqual([{ key: 'half-0', text: tabby.halfway }]);
    expect(fightRemarks({ ...run, foeHp: 12 }, false)).toEqual([{ key: 'wobble-0', text: tabby.wobble.replace('{foe}', run.foeName) }]);
    // (one plain Set from the end, the "one more Set" line takes over instead)
    expect(keys({ ...run, foeHp: 5 })).toEqual(['half-0']);
    expect(keys({ ...run, combo: 3 })).toEqual(['roll']);
    // The last heart outranks everything; the goal being met comes next
    expect(keys({ ...run, hearts: 1, foeHp: 12, combo: 4 }, true)).toEqual(['last-heart', 'goal', 'wobble-0', 'roll']);
    // A second wave gets its own "halfway"
    expect(keys({ ...run, wave: 1, foeHp: run.foeMaxHp / 2 })).toEqual(['half-1']);
    // The walk-through level and practice have their own voice: no remarks there
    const first = createRun(getLevel('1-1'), createNewSave(), { seed: 1 });
    expect(keys({ ...first, foeHp: 6, combo: 3 })).toEqual([]);
    const dummy = createRun(PRACTICE_LEVELS[0], createSaveBefore('1-5'), { seed: 1 });
    expect(keys({ ...dummy, combo: 5 })).toEqual([]);
    for (const r of fightRemarks({ ...run, hearts: 1, foeHp: 12, combo: 4 }, true)) expect(r.text.length).toBeLessThanOrEqual(64);
  });

  it('gives every fighter a voice of their own and explains ★, ★★ and ★★★', () => {
    expect(companionVoice('Orange Tabby').hello).toBe('Meow!');
    expect(companionVoice('Corgi').hello).toBe('Woof!');
    expect(companionVoice('Emperor Penguin').cheer).toBe('Brr-illiant!');
    // Short enough to sit beside the stars on a results screen
    for (const name of ['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda', 'Corgi', 'Axolotl'] as const) {
      const v = companionVoice(name);
      for (const line of [v.win3, v.win2, v.win1, v.loss]) expect(line.length).toBeLessThanOrEqual(64);
    }

    const save = createNewSave();
    const lvl12 = getLevel('1-2');
    const base12 = createRun(lvl12, save, { seed: 7 });
    const run12OneStar = {
      ...base12,
      status: 'won' as const,
      endReason: 'defeated' as const,
      challengeMet: false,
      foeHp: 0,
      colorSets: { ...base12.colorSets, red: 1 },
      pinatasMatched: 0,
    };
    const stars12One = computeStars(run12OneStar);
    expect(stars12One).toBe(1);

    const rows12One = explainStarBreakdown(lvl12, run12OneStar, stars12One);
    expect(rows12One[0]).toMatchObject({ star: 1, earned: true, reason: 'Knocked out!' });
    expect(rows12One[1]).toMatchObject({ star: 2, earned: false, reason: '1/2 all-orange matches' });
    expect(rows12One[2]).toMatchObject({ star: 3, earned: false, reason: 'Best 0/4 in a row' });

    const run12TwoStar = {
      ...run12OneStar,
      colorSets: { ...base12.colorSets, red: 2 },
    };
    const stars12Two = computeStars(run12TwoStar);
    expect(stars12Two).toBe(2);
    expect(companionResultsLine(lvl12, run12TwoStar, stars12Two, false)).toBe(companionVoice('Orange Tabby').win2);

    const lvl13 = getLevel('1-3');
    const base13 = createRun(lvl13, save, { seed: 7 });
    const run13 = {
      ...base13,
      status: 'won' as const,
      endReason: 'defeated' as const,
      challengeMet: false,
      foeHp: 0,
      roundStats: { ...base13.roundStats, allDifferentMatches: 1 },
    };
    const stars13 = computeStars(run13);
    expect(stars13).toBe(2);
    expect(companionResultsLine(lvl13, run13, stars13, false)).toBe(companionVoice('Orange Tabby').win2);
    const rows13 = explainStarBreakdown(lvl13, run13, stars13);
    expect(rows13[0]).toMatchObject({ star: 1, earned: true, reason: 'Cleared!' });
    expect(rows13[1]).toMatchObject({ star: 2, earned: true, reason: 'Knocked out!' });
    expect(rows13[2]).toMatchObject({ star: 3, earned: false, reason: '1/2 All Unique Matches' });

    const lvl17 = getLevel('1-7');
    const run17 = {
      ...createRun(lvl17, save, { seed: 11 }),
      status: 'won' as const,
      endReason: 'survived' as const,
      movesLeft: 0,
      foeHp: 6,
      biggestHit: 14,
    };
    const rows17 = explainStarBreakdown(lvl17, run17, computeStars(run17));
    expect(rows17[0]).toMatchObject({ star: 1, earned: true, reason: 'Cleared!' });
    expect(rows17[1]).toMatchObject({ star: 2, earned: false, reason: `Knock out ${run17.foeName} (6 HP left)` });
    expect(rows17[2]).toMatchObject({ star: 3, earned: false, reason: `Best hit 14 — also knock out ${run17.foeName} for ★★★` });

    const run17Loss = {
      ...createRun(lvl17, save, { seed: 11 }),
      status: 'lost' as const,
      endReason: null,
      movesLeft: 0,
      foeHp: 18,
      biggestHit: 3,
    };
    const rowsLoss = explainStarBreakdown(lvl17, run17Loss, computeStars(run17Loss));
    expect(rowsLoss[0]).toMatchObject({ star: 1, earned: false, reason: 'Out of matches' });
    expect(rowsLoss[1]).toMatchObject({ star: 2, earned: false, reason: `Knock out ${run17Loss.foeName} (18 HP left)` });
    expect(rowsLoss[2]).toMatchObject({ star: 3, earned: false, reason: 'Best hit 3 (need 12+)' });
  });

  it('hides equation chrome on first-time bare 1-1, then shows damage numbers and passives as introduced', () => {
    const save = createNewSave();
    expect(shouldShowDamageNumbers(getLevel('1-1'), save)).toBe(false);
    expect(shouldShowDamageNumbers(getLevel('1-1'), { ...save, stars: { '1-1': 1 } })).toBe(true);
    expect(shouldShowDamageNumbers(getLevel('1-2'), save)).toBe(true);
    expect(shouldShowDamageNumbers(getLevel('1-3'), save)).toBe(true);
    expect(shouldShowDamageNumbers(getLevel('1-4'), save)).toBe(true);
    expect(shouldShowDamageNumbers(getLevel('1-7'), save)).toBe(true);

    expect(shouldShowPassiveHud(getLevel('1-1'), save)).toBe(false);
    expect(shouldShowPassiveHud(getLevel('1-2'), save)).toBe(false);
    expect(shouldShowPassiveHud(getLevel('1-5'), save)).toBe(true);

    // Damage Bar detail modal stays non-selectable on 1-1 through 1-4 for new players and unlocks at 1-5+
    expect(shouldAllowDamageBarInspect(getLevel('1-1'), save)).toBe(false);
    expect(shouldAllowDamageBarInspect(getLevel('1-2'), save)).toBe(false);
    expect(shouldAllowDamageBarInspect(getLevel('1-3'), save)).toBe(false);
    expect(shouldAllowDamageBarInspect(getLevel('1-4'), save)).toBe(false);
    expect(shouldAllowDamageBarInspect(getLevel('1-5'), save)).toBe(true);
    expect(shouldAllowDamageBarInspect(getLevel('1-6'), save)).toBe(true);
    expect(shouldAllowDamageBarInspect(getLevel('1-2'), { ...save, stars: { '1-4': 1 } })).toBe(true);
  });

  it('tells the story in three crisp plain-English beats and greets the map in one line', () => {
    expect(STORY.welcome.map(b => b.scene)).toEqual(['abduction', 'keys', 'hero']);
    for (const beat of STORY.welcome) {
      expect(beat.title.length).toBeLessThanOrEqual(45);
      expect(beat.body.length).toBeLessThanOrEqual(110);
      expect(beat.body).not.toMatch(/Star Shards/i);
    }
    const fresh = createNewSave();
    expect(companionMapGreeting(fresh, MAIN_LEVELS[0], 0)).toBe('Meow! Scout Bloop is blocking the road. Let’s go save our friends!');
    const after = createSaveBefore('1-2');
    expect(companionMapGreeting(after, getLevel('1-2'), 3)).toBe('Poko-Spike is next, with something new: Hearts.');
  });
});

describe('Adventure first minutes: the screens', () => {
  beforeEach(() => {
    mockKvStore.clear();
    jest.useFakeTimers();
  });
  afterEach(() => {
    act(() => {
      jest.clearAllTimers();
    });
    jest.useRealTimers();
  });

  const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;
  /** The foe has the first word (its taunt); a moment later the fighter takes the stage. */
  const letTheFoeFinish = () => act(() => {
    jest.advanceTimersByTime(2500);
  });

  it('a brand-new player sees the story, then is in the first fight: no map, no preview, no lesson card', () => {
    const screen = render(wrap(<AdventureMode onExit={() => {}} />));
    expect(screen.getByTestId('story-intro')).toBeTruthy();
    expect(screen.queryByTestId('map-guide-banner')).toBeNull();
    expect(screen.getByText(STORY.welcome[0].title)).toBeTruthy();

    fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText(STORY.welcome[1].title)).toBeTruthy();
    fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText(`“${STORY.welcome[2].title}”`)).toBeTruthy();
    fireEvent.press(screen.getByTestId('story-next'));

    // Straight onto the guided 1-trait Color board with Orange Tabby's board-first tutorial tooltip ([OB-15] suppresses 1-1 taunt!)
    expect(screen.queryByTestId('story-intro')).toBeNull();
    expect(screen.queryByTestId('lesson-modal')).toBeNull();
    expect(screen.queryByTestId('preview-play')).toBeNull();
    expect(screen.getByTestId('run-stage')).toBeTruthy();
    expect(screen.queryByTestId('run-foe-taunt')).toBeNull();
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();
    expect(screen.queryByTestId('set-examples-modal')).toBeNull();

    // Next -> Valid Color Matches modal -> Invalid Color Matches modal -> live board coach banner
    fireEvent.press(screen.getByTestId('tutorial-tooltip-next'));
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    expect(screen.getByTestId('run-coach-banner')).toBeTruthy();
    expect(screen.getByText('Pick 3 circles: all the same color, or all different!')).toBeTruthy();
  });

  it('Skip jumps from the story to the first fight', () => {
    const screen = render(wrap(<AdventureMode onExit={() => {}} />));
    fireEvent.press(screen.getByTestId('story-skip'));
    expect(screen.getByTestId('run-stage')).toBeTruthy();
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tutorial-tooltip-next'));
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    letTheFoeFinish();
    expect(screen.getByTestId('run-coach-banner')).toBeTruthy();
  });

  it('the story plays once: a player who has started is taken to the map', () => {
    const screen = render(wrap(<AdventureMode initialSave={createSaveBefore('1-2')} onExit={() => {}} />));
    expect(screen.queryByTestId('story-intro')).toBeNull();
    expect(screen.getByTestId('map-guide-banner')).toBeTruthy();
  });

  it('from the map, 1-1 still opens through its preview', () => {
    const screen = render(wrap(<AdventureMode coldOpen={false} onExit={() => {}} />));
    expect(screen.getByTestId('map-guide-banner')).toBeTruthy();
    fireEvent.press(screen.getByTestId('map-node-1-1'));
    expect(screen.getByTestId('preview-coach')).toBeTruthy();
    fireEvent.press(screen.getByTestId('preview-play'));
    expect(screen.queryByTestId('lesson-modal')).toBeNull();
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tutorial-tooltip-next'));
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    letTheFoeFinish();
    expect(screen.getByTestId('run-coach-banner')).toBeTruthy();
  });

  it('the preview IS the lesson: the new mechanic is shown there and Fight starts the fight', () => {
    const save = createSaveBefore('1-2');
    const level = getLevel('1-2');
    // The level's own mechanic is taught on the sheet
    const due = lessonsDueBefore(level, save);
    expect(due).toHaveLength(1);
    expect(taughtOnPreview(due[0], level)).toBe(true);

    const screen = render(wrap(<AdventureMode initialSave={save} onExit={() => {}} />));
    fireEvent.press(screen.getByTestId('map-node-1-2'));
    expect(screen.getByTestId('preview-lesson')).toBeTruthy();
    expect(screen.getByText(MECHANICS[level.introduces].tagline)).toBeTruthy();
    fireEvent.press(screen.getByTestId('preview-play'));
    expect(screen.queryByTestId('lesson-modal')).toBeNull();
    expect(screen.getByTestId('run-stage')).toBeTruthy();
    // ...and after the foe's taunt, the fight opens with the level's one-line reminder
    letTheFoeFinish();
    expect(screen.getByText(MECHANICS[level.introduces].coach!)).toBeTruthy();
  });

  it('a lesson that is used at Camp offers to go there before the fight (Big Hits / Armory on 1-7)', () => {
    const screen = render(wrap(<AdventureMode initialSave={createSaveBefore('1-7')} onExit={() => {}} />));
    fireEvent.press(screen.getByTestId('map-node-1-7'));
    expect(screen.getByTestId('preview-lesson')).toBeTruthy();
    fireEvent.press(screen.getByTestId('preview-lesson-camp'));
    // Straight to the Armory to tune the Weapon Belt for Big Hits
    expect(screen.queryByTestId('preview-play')).toBeNull();
    expect(screen.getByTestId('camp-charm-slots')).toBeTruthy();
    // Other lessons have nothing to do at Camp
    screen.unmount();
    mockKvStore.clear();
    const other = render(wrap(<AdventureMode initialSave={createSaveBefore('1-2')} onExit={() => {}} />));
    fireEvent.press(other.getByTestId('map-node-1-2'));
    expect(other.queryByTestId('preview-lesson-camp')).toBeNull();
  });

  it('keeps gear management off the preview until the player has choices to make (>3 weapons or extra fighters)', () => {
    const noop = () => {};
    const props = { onClose: noop, onPlay: noop, onSelectFighter: noop, onSelectCharm: noop, onShowMechanic: noop };
    // 1-2: 2 weapons (Blast Powder + Piñata from 1-1), nothing to choose yet — calm auto-equipped strip.
    const early = render(wrap(<LevelPreview {...props} level={getLevel('1-2')} save={createSaveBefore('1-2')} />));
    expect(early.getByTestId('preview-bringing')).toBeTruthy();
    expect(early.queryByTestId('preview-charm-slots')).toBeNull();
    expect(early.queryByTestId('preview-tab-loadout')).toBeNull();
    expect(early.queryByTestId('preview-passives')).toBeNull();
    early.unmount();
    // 1-3: 3 weapons (Blast Powder + Piñata + Prismatic Ray) fill all 3 slots automatically — still calm auto-equipped strip
    const threeWeapons = render(wrap(<LevelPreview {...props} level={getLevel('1-3')} save={createSaveBefore('1-3')} />));
    expect(threeWeapons.getByTestId('preview-bringing')).toBeTruthy();
    expect(threeWeapons.queryByTestId('preview-tab-loadout')).toBeNull();
    threeWeapons.unmount();
    // 1-4 (introduces Weapon Belt!): 4th weapon (Chaos Shard from 1-3) unlocks real choices — Weapon Belt tab & slots appear!
    const fourWeapons = render(wrap(<LevelPreview {...props} level={getLevel('1-4')} save={createSaveBefore('1-4')} />));
    expect(fourWeapons.getByTestId('preview-tab-loadout')).toBeTruthy();
    expect(fourWeapons.getByTestId('preview-charm-slots')).toBeTruthy();
    fourWeapons.unmount();
    // 1-5: Weapon Belt tab, slots, and passives appear
    const later = render(wrap(<LevelPreview {...props} level={getLevel('1-5')} save={createSaveBefore('1-5')} />));
    expect(later.getByTestId('preview-tab-loadout')).toBeTruthy();
    expect(later.getByTestId('preview-charm-slots')).toBeTruthy();
    expect(later.getByTestId('preview-passives')).toBeTruthy();
  });

  it('grants Blast Powder + Snowball on 1-1, Magnet on 1-2, disables gear/coins on first 1-1, restores gear on 1-1 replay, and cleans up LevelPreview pills', () => {
    const lvl11 = getLevel('1-1');
    const fresh = createNewSave();
    expect(fresh.coinsUnlocked).toBe(false);
    expect(isMapAndCampUnlocked(fresh)).toBe(false);

    // First-time 1-1: bare tutorial — no gear, no coins (even if coinsUnlocked were forced true)
    expect(isBareTutorialRun(lvl11, fresh)).toBe(true);
    const bareFeatures = getFeaturesForLevel(lvl11, { ...fresh, coinsUnlocked: true });
    expect(bareFeatures.has('gear')).toBe(false);
    expect(bareFeatures.has('coins')).toBe(false);
    expect(bareFeatures.has('evolutions')).toBe(false);

    // Clearing 1-1 ★1 grants BOTH Blast Powder (taught live in Phase 4) and Snowball (clean-play opener) and auto-equips both!
    const after11 = applyLevelResult(fresh, lvl11, 1, 0).save;
    expect(after11.armory).toEqual(expect.arrayContaining(['blast-powder', 'snowball']));
    expect(after11.charms).toEqual(expect.arrayContaining(['blast-powder', 'snowball']));
    expect(isMapAndCampUnlocked(after11)).toBe(false);

    // Going back to replay 1-1 after clearing it keeps ALL equipped weapons, passives, and skills!
    expect(isBareTutorialRun(lvl11, after11)).toBe(false);
    const replayLoadout = startingLoadout(lvl11, after11);
    expect(replayLoadout.features.has('gear')).toBe(true);
    expect(replayLoadout.weapons.map(w => w.id)).toEqual(expect.arrayContaining(['blast-powder', 'snowball']));
    expect(replayLoadout.passives.length).toBeGreaterThan(0);

    // Level 1-2 unlocks Magnet (simple hunt), 1-5 unlocks Field Stone (3 traits), 1-6 unlocks Rainbow Charm; every 1-1..1-10 unlocks a brand-new weapon!
    expect(getLevel('1-2').rewards.star2.weapons).toEqual(['magnet']);
    expect(getLevel('1-5').rewards.star2.weapons).toEqual(['field-stone']);
    expect(getLevel('1-6').rewards.star2.weapons).toEqual(['rainbow-charm']);
    const seen = new Set<string>();
    for (const id of ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10']) {
      const levelWeapons = starRewards(getLevel(id)).flatMap(r => r.weapons ?? []);
      const brandNew = levelWeapons.filter(w => !seen.has(w));
      expect(brandNew.length).toBeGreaterThanOrEqual(1);
      for (const w of levelWeapons) seen.add(w);
    }

    // LevelPreview Loadout tab removes Hunt/Luck pills, removes unequipped Echoes pill under Echo Stone, and hides Evolutions before unlocked
    const saveWithCoilAndEcho = {
      ...createSaveBefore('1-5'),
      armory: ['blast-powder', 'pinata', 'amplifier-coil', 'echo-stone'],
      charms: ['blast-powder', 'pinata', 'amplifier-coil'],
      unlockedWeaponEvolutions: [],
    };
    const noop = () => {};
    const preview = render(
      wrap(
        <LevelPreview
          level={getLevel('1-5')}
          save={saveWithCoilAndEcho}
          onClose={noop}
          onPlay={noop}
          onSelectFighter={noop}
          onSelectCharm={noop}
          onShowMechanic={noop}
        />
      )
    );
    fireEvent.press(preview.getByTestId('preview-tab-loadout'));
    expect(preview.queryByTestId('preview-synergy-echo-stone')).toBeNull();
    // Weapon carousel tiles no longer render "HUNT" / "LUCK" kindDot badges
    expect(within(preview.getByTestId('charm-blast-powder')).queryByText('LUCK')).toBeNull();
    expect(within(preview.getByTestId('charm-pinata')).queryByText('HUNT')).toBeNull();
    expect(within(preview.getByTestId('charm-echo-stone')).queryByText('Echoes')).toBeNull();
    expect(preview.queryByText(/EVOLUTIONS/i)).toBeNull();
    preview.unmount();
  });

  it('the fight shows its ★★★ goal as a strip that tracks progress', () => {
    const screen = render(wrap(<AdventureMode initialSave={createSaveBefore('1-2')} onExit={() => {}} />));
    fireEvent.press(screen.getByTestId('map-node-1-2'));
    fireEvent.press(screen.getByTestId('preview-play'));
    expect(screen.getByTestId('run-challenge').props.accessibilityLabel).toMatch(
      /^Two star goal: Make 2 all-orange matches.*Three star goal: Make 4 matches in a row without a mistake/
    );
    expect(screen.getByTestId('run-challenge-star2')).toBeTruthy();
    expect(screen.getByTestId('run-challenge-star3')).toBeTruthy();
    // (1-1 scores accuracy instead: no goal strip there)
    screen.unmount();
    mockKvStore.clear();
    const first = render(wrap(<AdventureMode onExit={() => {}} />));
    fireEvent.press(first.getByTestId('story-skip'));
    expect(first.queryByTestId('run-challenge')).toBeNull();
  });

  it('the map shows the road ahead: this world’s progress, the foes coming up, and where rewards still hide', () => {
    const save = createSaveBefore('1-3');
    const noop = () => {};
    const screen = render(wrap(<AdventureMap save={save} onSelectLevel={noop} onOpenCamp={noop} onOpenGuide={noop} onExit={noop} />));
    const meadow = MAIN_LEVELS.filter(l => l.biome === 'meadow');
    expect(screen.getByTestId('map-world-progress-meadow').props.accessibilityLabel).toBe(`6 of ${meadow.length * 3} stars in Sunny Meadow`);
    // A level whose stars still hide an unlock is tagged; one with nothing left to find is not
    for (const level of meadow) {
      const hides = starRewards(level).some((reward, i) => i >= (save.stars[level.id] ?? 0) && unlockablesOf(reward).length > 0);
      expect(!!screen.queryByTestId(`map-loot-${level.id}`)).toBe(hides);
    }
    expect(screen.queryByTestId('map-loot-1-1')).toBeNull();
    // The next levels down the road can still be opened to see what is waiting there
    expect(screen.getByTestId('map-node-1-4').props.accessibilityLabel).toContain('locked');
  });

  it('the main menu invites a new player to Play and takes a returning one back to their next foe', () => {
    const noop = () => {};
    const props = { onSelectAdventure: noop, onSelectOptions: noop };
    const fresh = render(wrap(<MainMenu {...props} />));
    expect(fresh.getByTestId('menu-adventure').props.accessibilityLabel).toBe('Adventure: Play');
    expect(fresh.getByText('Outsmart the alien joyride—match shapes & rescue your friends!')).toBeTruthy();
    fresh.unmount();

    const save = createSaveBefore('1-5');
    writeAdventureSave(save);
    const back = render(wrap(<MainMenu {...props} />));
    expect(back.getByTestId('menu-adventure').props.accessibilityLabel).toBe('Adventure: Continue');
    expect(back.getByText(/^Battle 5 · vs Tally-Pip\s+★ 12$/)).toBeTruthy();
  });

  it('the results screen keeps what to do next in reach, with the next foe on the button', () => {
    const lvl = getLevel('1-2');
    const save = createNewSave();
    const won = { ...createRun(lvl, save, { seed: 3 }), status: 'won' as const, endReason: 'defeated' as const, challengeMet: true, foeHp: 0 };
    const onNext = jest.fn();
    const screen = render(wrap(
      <LevelResults
        level={lvl}
        run={won}
        stars={3}
        result={applyLevelResult(save, lvl, 3, 0, won)}
        unlocksRevealed
        nextLevel={getLevel('1-3')}
        nextUnlocked
        onRetry={() => {}}
        onNext={onNext}
        onMap={() => {}}
        onCamp={() => {}}
      />
    ));
    expect(screen.getByTestId('results-companion-bubble')).toBeTruthy();
    expect(screen.getByTestId('results-star-breakdown')).toBeTruthy();
    expect(screen.getByTestId('results-shards').props.children).toBe('All 3 Stars won!');
    expect(screen.getByTestId('results-actions')).toBeTruthy();
    expect(screen.getByText('NEXT: Battle 3 · vs Gloop-Hop')).toBeTruthy();
    expect(screen.getByText(`New: ${MECHANICS[getLevel('1-3').introduces].title}`)).toBeTruthy();
    fireEvent.press(screen.getByTestId('results-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
    // Damage stats show from early battles without any legacy Power meter
    expect(screen.getByTestId('results-sets')).toBeTruthy();
    expect(screen.queryByTestId('results-power')).toBeNull();
  });

  it('describes a single held card trait-by-trait and protects incompatible pairs from stuck rescue', () => {
    const c = makeCard('s1', 'oval', 'purple', 2);
    expect(describeSingleCardTraits(c, ['shape', 'color', 'number'])).toEqual([
      { attr: 'color', status: 'info', label: 'Color: pink', detail: 'pink', brief: 'pink' },
      { attr: 'shape', status: 'info', label: 'Shape: circle', detail: 'circle', brief: 'circle' },
      { attr: 'number', status: 'info', label: 'Number: 2', detail: '2', brief: '2' },
    ]);

    const level = getLevel('1-3');
    const save = createSaveBefore('1-3');
    const board: Card[] = [
      makeCard('x1', 'oval', 'red'),
      makeCard('x2', 'oval', 'green'),
      makeCard('d1', 'diamond', 'red'),
      makeCard('d2', 'diamond', 'green'),
      makeCard('d3', 'diamond', 'purple'),
      makeCard('q1', 'squiggle', 'red'),
    ];
    const run = wait({ ...createRun(level, save, { seed: 4 }), board }, ASSIST_RULES.twoTraits[2]);
    const guidance = computeLiveGuidance(run, { selectedCount: 2, selectedCards: [board[0], board[1]], seenIntro: true })!;
    expect(guidance.kind).toBe('pair');
    expect(guidance.message).toMatch(/Swap one!/);
    expect(guidance.glowIds).toEqual([]);
  });

  it('allows immediate taunt dismissal on card tap and opens HudInspector from passive and challenge chips', () => {
    const save = createSaveBefore('1-7');
    const screen = render(wrap(
      <AdventureRun
        level={getLevel('1-7')}
        save={save}
        seed={12}
        onFinish={() => {}}
        onQuit={() => {}}
        onRestart={() => {}}
        onCoachMarkSeen={() => {}}
      />
    ));
    expect(screen.getByTestId('run-foe-taunt')).toBeTruthy();

    const firstCard = screen.getAllByTestId(/^card-(diamond|oval|squiggle)-/)[0];
    fireEvent.press(firstCard);
    expect(screen.queryByTestId('run-foe-taunt')).toBeNull();
    // Deselect card so the [UI-15] mid-Set portrait thumb-zone guard disarms before single-tap inspect
    fireEvent.press(firstCard);

    fireEvent.press(screen.getByTestId('run-passive-nine_lives'));
    expect(screen.getByTestId('hud-inspector-modal')).toBeTruthy();
    expect(screen.getByText('Nine Lives')).toBeTruthy();
    fireEvent.press(screen.getByTestId('hud-inspector-close'));
    expect(screen.queryByTestId('hud-inspector-modal')).toBeNull();

    fireEvent.press(screen.getByTestId('run-challenge'));
    expect(screen.getByTestId('hud-inspector-modal')).toBeTruthy();
    expect(screen.getByText('Star Goals')).toBeTruthy();
  });

  it('offers one-tap belt swap on UnlockReveal when charm slots are full', () => {
    jest.useFakeTimers();
    let save = createSaveBefore('1-4');
    // Ensure belt is full and pick a real unowned Armory weapon to unlock
    save = applyLevelResult(save, getLevel('1-3'), 3, 0).save;
    const fullSave = save.charms.length >= 2 ? save : equipCharm(save, save.armory[1]);
    const extraId = createMaxedSave().armory.find(id => !fullSave.armory.includes(id) && !fullSave.charms.includes(id))!;
    const onSwapCharm = jest.fn();

    const screen = render(wrap(
      <UnlockReveal
        unlocks={[{ kind: 'weapon', id: extraId, star: 3, firstWeapon: false }]}
        save={fullSave}
        onUseFighter={() => {}}
        onEquipCharm={() => {}}
        onSwapCharm={onSwapCharm}
        onDone={() => {}}
      />
    ));
    // The reward turns into view (UnlockReveal: about 0.8 s from the tap to the buttons)
    fireEvent.press(screen.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(screen.getByTestId('unlock-swap-box')).toBeTruthy();
    fireEvent.press(screen.getByTestId(`unlock-swap-${fullSave.charms[0]}`));
    expect(onSwapCharm).toHaveBeenCalledWith(fullSave.charms[0], extraId);
  });

  it('renders per-weapon evolutions and fighter trial nudge on LevelPreview, and Camp return bar', () => {
    const maxed = createMaxedSave();
    const armedSave = {
      ...maxed,
      charms: ['blast-powder'],
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
    };
    const onSelectEvolution = jest.fn();
    const noop = () => {};

    const evoPreview = render(wrap(
      <LevelPreview
        level={getLevel('2-2')}
        save={armedSave}
        onClose={noop}
        onPlay={noop}
        onSelectFighter={noop}
        onSelectCharm={noop}
        onSelectEvolution={onSelectEvolution}
        onShowMechanic={noop}
      />
    ));
    fireEvent.press(evoPreview.getByTestId('preview-tab-loadout'));
    expect(evoPreview.getByTestId('preview-evolutions')).toBeTruthy();
    expect(evoPreview.getByTestId('preview-evo-blast-powder:cluster-charge')).toBeTruthy();
    evoPreview.unmount();

    const trialLevel = getLevel('1-5F');
    const trialFighter = FIGHTERS.find(f => f.signature === trialLevel.introduces)!;
    const otherFighter = trialFighter.name === 'Orange Tabby' ? 'Sly Fox' : 'Orange Tabby';
    const onSelectFighter = jest.fn();
    const trialPreview = render(wrap(
      <LevelPreview
        level={trialLevel}
        save={{ ...maxed, selectedFighter: otherFighter }}
        onClose={noop}
        onPlay={noop}
        onSelectFighter={onSelectFighter}
        onSelectCharm={noop}
        onShowMechanic={noop}
      />
    ));
    expect(trialPreview.getByTestId('preview-trial-fighter-nudge')).toBeTruthy();
    fireEvent.press(trialPreview.getByTestId('preview-switch-trial-fighter'));
    expect(onSelectFighter).toHaveBeenCalledWith(trialFighter.name);
    trialPreview.unmount();

    const onReturnToLevel = jest.fn();
    const camp = render(wrap(
      <Camp
        save={maxed}
        returnLevel={getLevel('1-7')}
        onReturnToLevel={onReturnToLevel}
        onChange={noop}
        onClose={noop}
      />
    ));
    fireEvent.press(camp.getByTestId('camp-return-fight'));
    expect(onReturnToLevel).toHaveBeenCalledWith(getLevel('1-7'));
  });

  it('hides premature biome unlock banner on 1-4 and shows boss-clear celebration on 1-10 win', () => {
    const save14 = createSaveBefore('1-4');
    const lvl14 = getLevel('1-4');
    const run14 = { ...createRun(lvl14, save14, { seed: 3 }), status: 'won' as const, endReason: 'defeated' as const, challengeMet: true, foeHp: 0 };
    const res14 = applyLevelResult(save14, lvl14, 3, 0, run14);
    expect(res14.newlyOpenedBiomes).toContain('woods');
    const early = render(wrap(
      <LevelResults
        level={lvl14}
        run={run14}
        stars={3}
        result={res14}
        unlocksRevealed
        nextLevel={getLevel('1-5')}
        nextUnlocked
        onRetry={() => {}}
        onNext={() => {}}
        onMap={() => {}}
        onCamp={() => {}}
      />
    ));
    expect(early.queryByText(/New region unlocked/)).toBeNull();
    early.unmount();

    const save110 = createSaveBefore('1-10');
    const lvl110 = getLevel('1-10');
    const run110 = { ...createRun(lvl110, save110, { seed: 4 }), status: 'won' as const, endReason: 'defeated' as const, challengeMet: true, foeHp: 0 };
    const res110 = applyLevelResult(save110, lvl110, 3, 0, run110);
    const boss = render(wrap(
      <LevelResults
        level={lvl110}
        run={run110}
        stars={3}
        result={res110}
        unlocksRevealed
        nextLevel={getLevel('2-1')}
        nextUnlocked
        onRetry={() => {}}
        onNext={() => {}}
        onMap={() => {}}
        onCamp={() => {}}
      />
    ));
    expect(boss.getByTestId('results-boss-clear')).toBeTruthy();
    expect(boss.getByText(/New region unlocked/)).toBeTruthy();
  });

  it('suppresses results-retry-nudge on 1-1, clears it on Next, and registers FIRST_MISMATCH_PAUSE_COACH_KEY in COACH_KEYS', () => {
    expect(FIRST_MISMATCH_PAUSE_COACH_KEY).toBe(COACH_KEYS.firstMismatchPause);
    expect(createMaxedSave().seenCoachMarks).toContain(FIRST_MISMATCH_PAUSE_COACH_KEY);

    resetRetryNudgeForTest();

    // 1-1 (<3★) suppresses retry nudge so beginners flow smoothly into 1-2
    const save11 = createNewSave();
    const lvl11 = getLevel('1-1');
    const run11 = { ...createRun(lvl11, save11, { seed: 2 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
    const view11 = render(wrap(
      <LevelResults
        level={lvl11}
        run={run11}
        stars={2}
        result={applyLevelResult(save11, lvl11, 2, 0, run11)}
        unlocksRevealed
        nextLevel={getLevel('1-2')}
        nextUnlocked
        onRetry={() => {}}
        onNext={() => {}}
        onMap={() => {}}
        onCamp={() => {}}
      />
    ));
    expect(view11.queryByTestId('results-retry-nudge')).toBeNull();
    view11.unmount();

    // 1-2 (<3★) shows retry nudge once, and pressing Next permanently marks it seen
    const save12 = createSaveBefore('1-2');
    const lvl12 = getLevel('1-2');
    const run12 = { ...createRun(lvl12, save12, { seed: 3 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
    const onNext = jest.fn();
    const view12 = render(wrap(
      <LevelResults
        level={lvl12}
        run={run12}
        stars={2}
        result={applyLevelResult(save12, lvl12, 2, 0, run12)}
        unlocksRevealed
        nextLevel={getLevel('1-3')}
        nextUnlocked
        onRetry={() => {}}
        onNext={onNext}
        onMap={() => {}}
        onCamp={() => {}}
      />
    ));
    expect(view12.getByTestId('results-retry-nudge')).toBeTruthy();
    fireEvent.press(view12.getByTestId('results-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
    view12.unmount();

    // Subsequent 1-3 (<3★) win must NOT nag again after player dismissed via Next
    const save13 = createSaveBefore('1-3');
    const lvl13 = getLevel('1-3');
    const run13 = { ...createRun(lvl13, save13, { seed: 4 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
    const view13 = render(wrap(
      <LevelResults
        level={lvl13}
        run={run13}
        stars={2}
        result={applyLevelResult(save13, lvl13, 2, 0, run13)}
        unlocksRevealed
        nextLevel={getLevel('1-4')}
        nextUnlocked
        onRetry={() => {}}
        onNext={() => {}}
        onMap={() => {}}
        onCamp={() => {}}
      />
    ));
    expect(view13.queryByTestId('results-retry-nudge')).toBeNull();
    view13.unmount();
  });
});
