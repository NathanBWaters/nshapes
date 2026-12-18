import React from 'react';
import { render, fireEvent, act, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import LevelResults, { resetRetryNudgeForTest } from '@/adventure/components/LevelResults';
import { MAIN_LEVELS, PRACTICE_LEVELS, getLevel } from '@/adventure/data/levels';
import { applyLevelResult, COACH_KEYS, createMaxedSave, createNewSave, createSaveBefore, equipCharm, isMapAndCampUnlocked } from '@/adventure/progress';
import { getFeaturesForLevel, isBareTutorialRun, startingLoadout } from '@/adventure/loadout';
import { baseCardReward, createRun, runReducer, computeStars } from '@/adventure/engine/run';
import { explainRunOutcome } from '@/adventure/engine/challenges';
import {
  FIRST_MISMATCH_PAUSE_COACH_KEY, assistCardsFor, assistStepsFor, companionMapGreeting, companionResultsLine,
  companionVoice, computeLiveGuidance, describeSingleCardTraits, describeValidSetWhy, fightRemarks,
  evaluateTripleTraits, explainInvalidPick, predictThirdCard, shouldAllowDamageBarInspect, shouldShowDamageNumbers, shouldShowPassiveHud,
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
import type { AdventureSave, LevelDef, RunState } from '@/adventure/types';
import { allSets } from '@/adventure/engine/sets';
import type { Card } from '@/types';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockKvStore.get(key),
    set: (key: string, val: string) => { mockKvStore.set(key, val); },
    remove: (key: string) => { mockKvStore.delete(key); },
  },
  SavedGameStorage: { hasSavedGame: () => false, load: () => null },
}));
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const noop = () => {};
const makeCard = (id: string, shape: Card['shape'], color: Card['color'], number: Card['number'] = 1, shading: Card['shading'] = 'solid'): Card => ({ id, shape, color, number, shading, selected: false });
const wait = (run: RunState, seconds: number): RunState => {
  let next = run;
  for (let i = 0; i < seconds * 4; i++) next = runReducer(next, { type: 'TICK', ms: 250 });
  return next;
};
const score = (run: RunState, cards: Card[]): RunState =>
  runReducer(runReducer(run, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) }), { type: 'REPLACE', ids: cards.map(c => c.id) });

describe('Adventure first minutes: show, then say', () => {
  beforeEach(() => mockKvStore.clear());

  it('explains a Set and a wrong pick in the cards’ own words, trait by trait', () => {
    const sameColor = [makeCard('a', 'diamond', 'red'), makeCard('b', 'oval', 'red'), makeCard('c', 'squiggle', 'red')];
    expect(describeValidSetWhy(sameColor, ['shape', 'color'])).toBe('All orange, all different shapes.');
    expect(evaluateTripleTraits(sameColor, ['shape', 'color'])).toEqual([
      { attr: 'color', status: 'pass', label: 'Color: all orange', detail: 'all orange', brief: 'all orange' },
      { attr: 'shape', status: 'pass', label: 'Shape: all different', detail: 'all different', brief: 'all different' },
    ]);

    expect(describeValidSetWhy([makeCard('a', 'diamond', 'red'), makeCard('b', 'oval', 'green'), makeCard('c', 'squiggle', 'purple')], ['shape', 'color'])).toBe('All different colors and shapes.');

    const badColor = [makeCard('a', 'diamond', 'red'), makeCard('b', 'oval', 'red'), makeCard('c', 'squiggle', 'green')];
    expect(explainInvalidPick(badColor, ['shape', 'color'], 'Orange Tabby')).toBe('Almost! Color was 2 orange + 1 blue.');
    expect(evaluateTripleTraits(badColor, ['shape', 'color'])).toEqual([
      { attr: 'color', status: 'fail', label: 'Color: 2 orange + 1 blue', detail: '2 orange + 1 blue', brief: '2 + 1' },
      { attr: 'shape', status: 'pass', label: 'Shape: all different', detail: 'all different', brief: 'all different' },
    ]);

    expect(explainInvalidPick([makeCard('a', 'oval', 'purple', 2), makeCard('b', 'oval', 'purple', 2), makeCard('c', 'oval', 'purple', 3)], ['shape', 'color', 'number'], 'Corgi')).toBe('Almost! Number was two 2s + one 3.');
    expect(explainInvalidPick([makeCard('a', 'oval', 'red'), makeCard('b', 'oval', 'red'), makeCard('c', 'diamond', 'green')], ['shape', 'color'])).toBe('Not a match: Color and Shape were 2 alike + 1 odd.');
  });

  it('every line the companion says in a fight fits a speech bubble', () => {
    const lines = [
      ...Object.values(MECHANICS).flatMap(m => (m.coach ? [m.coach] : [])),
      explainInvalidPick([makeCard('a', 'squiggle', 'purple', 2), makeCard('b', 'squiggle', 'purple', 2), makeCard('c', 'squiggle', 'purple', 3)], ['shape', 'color', 'number']),
      explainInvalidPick([makeCard('a', 'squiggle', 'purple'), makeCard('b', 'squiggle', 'purple'), makeCard('c', 'diamond', 'green')], ['shape', 'color']),
    ];
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(64);
    for (const level of MAIN_LEVELS.filter(l => l.biome === 'meadow').slice(1)) expect(MECHANICS[level.introduces].coach).toBeTruthy();
  });

  it('names the exact third card two picked cards need', () => {
    const c1 = makeCard('1', 'diamond', 'red', 1), c2 = makeCard('2', 'oval', 'red', 2);
    const onBoard = predictThirdCard([c1, c2], ['shape', 'color'], [c1, c2, makeCard('3', 'squiggle', 'red', 3)])!;
    expect(onBoard).toMatchObject({ neededSummary: 'an orange bolt', existsOnBoard: true, cardId: '3', identicalPair: false });
    expect(onBoard.pills).toEqual([
      { attr: 'color', status: 'hint', label: 'Color: same → orange', detail: 'orange (same)', brief: 'orange' },
      { attr: 'shape', status: 'hint', label: 'Shape: different → bolt', detail: 'bolt (different)', brief: 'bolt' },
    ]);
    const threeTrait = predictThirdCard([c1, c2], ['shape', 'color', 'number'], [c1, c2, makeCard('4', 'oval', 'green', 3)])!;
    expect(threeTrait).toMatchObject({ neededSummary: '3 orange bolts', existsOnBoard: false, cardId: null });
    expect(threeTrait.pills).toHaveLength(3);
  });

  it('walks 1-1 through guided 1-trait Color -> Shape -> Combine -> Blast Powder phases with 15s stuck rescue', () => {
    let run = createRun(getLevel('1-1'), createNewSave(), { seed: 42 });
    expect(run.attributes).toEqual(['color']);
    expect(run.board.every(c => c.shape === 'oval')).toBe(true);
    const step1 = computeLiveGuidance(run)!;
    expect(step1).toMatchObject({ kind: 'lesson', glowIds: [], dimIds: [] });
    expect(step1.message).toMatch(/all the same color, or all different/i);

    const sameColorSet = allSets(run.board, run.attributes).find(s => new Set(s.map(c => c.color)).size === 1)!;
    const landing = runReducer(run, { type: 'MATCH', cards: sameColorSet, rewards: sameColorSet.map(baseCardReward) });
    const praise = computeLiveGuidance(landing)!;
    expect(praise.message).toMatch(/all the same color/i);
    expect(praise.glowIds).toHaveLength(0);
    run = runReducer(landing, { type: 'REPLACE', ids: sameColorSet.map(c => c.id) });

    expect(computeLiveGuidance(wait(run, 14))!.glowIds).toHaveLength(0);
    const step2Rescue = computeLiveGuidance(wait(run, 15))!;
    expect(step2Rescue.kind).toBe('rescue');
    expect(step2Rescue.glowIds).toHaveLength(3);

    const triple = allSets(run.board, run.attributes)[0];
    const held = computeLiveGuidance(run, { selectedCount: 2, selectedCards: [triple[0], triple[1]] })!;
    expect(held.kind).toBe('pair');
    expect(held.message).toMatch(/^Find an? (orange|blue|purple) circle!$/);

    const wrong = [...run.board.filter(c => c.color === run.board[0].color).slice(0, 2), run.board.find(c => c.color !== run.board[0].color)!];
    const note = explainInvalidPick(wrong, run.attributes, run.fighter);
    const mistake = computeLiveGuidance(run, { mistakeNote: note, mistakeCards: wrong })!;
    expect(mistake).toMatchObject({ kind: 'mistake', message: `${note} Try these!` });
    expect(mistake.glowIds).toHaveLength(3);
    expect(mistake.pills!.some(p => p.status === 'fail')).toBe(true);
  });

  it('helps beginners on 1-1..1-4 (15s on 1-1, max 2 assists on 1-4) and stops automatic stuck-hints from 1-5 onward', () => {
    expect(assistStepsFor(getLevel('1-1'))).toEqual(ASSIST_RULES.firstLevel);
    expect(ASSIST_RULES.firstLevel[0]).toBe(15);
    for (const id of ['1-2', '1-4']) expect(assistStepsFor(getLevel(id))).toEqual(ASSIST_RULES.twoTraits);
    for (const id of ['1-5', '2-1', '3-1', '3-2']) expect(assistStepsFor(getLevel(id))).toEqual([]);
    expect(assistStepsFor(PRACTICE_LEVELS[0])).toBeNull();
    for (const [id, ms, n] of [['1-1', 14_000, 0], ['1-1', 15_000, 1], ['1-2', 9_000, 0], ['1-2', 10_000, 1], ['1-2', 22_000, 3], ['1-5', 60_000, 0], ['2-1', 600_000, 0]] as const) {
      expect(assistCardsFor(getLevel(id), ms)).toBe(n);
    }

    const level = getLevel('1-5');
    const run = createRun(level, createSaveBefore('1-5'), { seed: 9 });
    const open15 = computeLiveGuidance(run)!;
    expect(open15).toMatchObject({ kind: 'lesson', message: MECHANICS[level.introduces].coach });
    expect(open15.pills).toHaveLength(1);
    expect(open15.pills![0].attr).toBe('number');

    const [twoT1, twoT2, twoT3] = ASSIST_RULES.twoTraits;
    let run13 = createRun(getLevel('1-3'), createSaveBefore('1-3'), { seed: 9 });
    expect(computeLiveGuidance(wait(run13, twoT1 - 1), { seenIntro: true })).toBeNull();
    run13 = wait(run13, twoT1);
    const one = computeLiveGuidance(run13, { seenIntro: true })!;
    expect(one).toMatchObject({ kind: 'rescue', message: 'Stuck? Start with this one.' });
    expect(one.glowIds).toHaveLength(1);
    run13 = wait(run13, twoT2 - twoT1);
    const two = computeLiveGuidance(run13, { seenIntro: true })!;
    expect(two.glowIds).toHaveLength(2);
    expect(two.glowIds).toContain(one.glowIds[0]);
    run13 = wait(run13, twoT3 - twoT2);
    const three = computeLiveGuidance(run13, { seenIntro: true })!;
    expect(three.glowIds).toHaveLength(3);
    const litCards = run13.board.filter(c => three.glowIds.includes(c.id));
    expect(allSets(litCards, run13.attributes)).toHaveLength(1);
    expect(three.pills!.every(p => p.status === 'pass')).toBe(true);
    expect(computeLiveGuidance(run13, { seenIntro: true, noAssist: true })).toBeNull();
    expect(computeLiveGuidance(score(run13, litCards), { seenIntro: true })).toBeNull();

    const quiet14 = wait(createRun(getLevel('1-4'), createSaveBefore('1-4'), { seed: 9 }), twoT1);
    expect(computeLiveGuidance(quiet14, { seenIntro: true, assistsUsed: 1 })!.kind).toBe('rescue');
    expect(computeLiveGuidance(quiet14, { seenIntro: true, assistsUsed: 2 })).toBeNull();
    expect(computeLiveGuidance(wait(run, 30), { seenIntro: true })!.kind).toBe('lesson');
  });

  it('points at a Set that helps the level’s ★★★ challenge when the board has one', () => {
    const level = getLevel('1-2'), save = createSaveBefore('1-2');
    const base = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(seed => createRun(level, save, { seed })).find(r => allSets(r.board, r.attributes).some(s => s.every(c => c.color === 'red')))!;
    expect(base).toBeTruthy();
    const run = wait(base, ASSIST_RULES.twoTraits[2]);
    const cards = run.board.filter(c => computeLiveGuidance(run, { seenIntro: true })!.glowIds.includes(c.id));
    expect(cards).toHaveLength(3);
    expect(cards.every(c => c.color === 'red')).toBe(true);
  });

  it('says so when the end is in sight, and makes a near miss a reason to try again', () => {
    const level = getLevel('1-3');
    let run = createRun(level, createSaveBefore('1-3'), { seed: 5 });
    run = score(run, allSets(run.board, run.attributes)[0]);
    expect(computeLiveGuidance({ ...run, foeHp: 3 }, { seenIntro: true })!.message).toBe('Purr-fect! One more match does it!');
    expect(computeLiveGuidance({ ...run, foeHp: 12, movesLeft: 1 }, { seenIntro: true })!.message).toBe('Last move. Make it count!');
    expect(computeLiveGuidance({ ...run, foeHp: 12, movesLeft: 5 }, { seenIntro: true })).toBeNull();

    const survived = { ...run, status: 'won' as const, endReason: 'survived' as const, foeHp: 4, movesLeft: 0 };
    expect(companionResultsLine(level, survived, computeStars(survived), false)).toBe(`So close! ${run.foeName} had just 4 Health left.`);
    expect(companionResultsLine(level, { ...survived, foeHp: run.foeMaxHp - 3, hearts: 1 }, 0, false)).toBe(companionVoice('Orange Tabby').win1.replace('{foe}', run.foeName));
  });

  it('the fighter remarks on how the fight is going, most important first', () => {
    const run = createRun(getLevel('1-2'), createSaveBefore('1-2'), { seed: 5 });
    const keys = (r: RunState, met = false) => fightRemarks(r, met).map(x => x.key);
    const tabby = companionVoice('Orange Tabby');
    expect(keys(run)).toEqual([]);
    expect(fightRemarks({ ...run, foeHp: run.foeMaxHp / 2 }, false)).toEqual([{ key: 'half-0', text: tabby.halfway }]);
    expect(fightRemarks({ ...run, foeHp: 12 }, false)).toEqual([{ key: 'wobble-0', text: tabby.wobble.replace('{foe}', run.foeName) }]);
    expect(keys({ ...run, foeHp: 5 })).toEqual(['half-0']);
    expect(keys({ ...run, combo: 3 })).toEqual(['roll']);
    expect(keys({ ...run, hearts: 1, foeHp: 12, combo: 4 }, true)).toEqual(['last-heart', 'goal', 'wobble-0', 'roll']);
    expect(keys({ ...run, wave: 1, foeHp: run.foeMaxHp / 2 })).toEqual(['half-1']);
    expect(keys({ ...createRun(getLevel('1-1'), createNewSave(), { seed: 1 }), foeHp: 6, combo: 3 })).toEqual([]);
    expect(keys({ ...createRun(PRACTICE_LEVELS[0], createSaveBefore('1-5'), { seed: 1 }), combo: 5 })).toEqual([]);
    for (const r of fightRemarks({ ...run, hearts: 1, foeHp: 12, combo: 4 }, true)) expect(r.text.length).toBeLessThanOrEqual(64);
  });

  it('gives every fighter a voice of their own and explains ★, ★★ and ★★★', () => {
    expect(companionVoice('Orange Tabby').hello).toBe('Meow!');
    expect(companionVoice('Corgi').hello).toBe('Woof!');
    expect(companionVoice('Emperor Penguin').cheer).toBe('Brr-illiant!');
    for (const name of ['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda', 'Corgi', 'Axolotl'] as const) {
      const v = companionVoice(name);
      for (const line of [v.win3, v.win2, v.win1, v.loss]) expect(line.length).toBeLessThanOrEqual(64);
    }

    const save = createNewSave(), lvl12 = getLevel('1-2'), base12 = createRun(lvl12, save, { seed: 7 });
    const run12Zero = { ...base12, status: 'won' as const, endReason: 'defeated' as const, challengeMet: false, foeHp: 0, colorSets: { ...base12.colorSets, red: 1 }, bestStreak: 0, pinatasMatched: 0 };
    expect(computeStars(run12Zero)).toBe(0);
    expect(companionResultsLine(lvl12, run12Zero, 0, false)).toBe(companionVoice('Orange Tabby').win1.replace('{foe}', run12Zero.foeName));

    const run12One = { ...run12Zero, colorSets: { ...base12.colorSets, red: 2 } };
    expect(computeStars(run12One)).toBe(1);
    expect(companionResultsLine(lvl12, run12One, 1, false)).toBe(companionVoice('Orange Tabby').win2);

    const run12All = { ...run12One, roundStats: { ...run12One.roundStats, maxStreak: 4 } };
    expect(computeStars(run12All)).toBe(2);
    expect(companionResultsLine(lvl12, run12All, 2, false)).toBe(companionVoice('Orange Tabby').win3);

    const lvl13 = getLevel('1-3'), base13 = createRun(lvl13, save, { seed: 7 });
    const run13 = { ...base13, status: 'won' as const, endReason: 'defeated' as const, challengeMet: false, foeHp: 0, roundStats: { ...base13.roundStats, allDifferentMatches: 1 } };
    expect(computeStars(run13)).toBe(1);
    expect(companionResultsLine(lvl13, run13, 1, false)).toBe(companionVoice('Orange Tabby').win2);
    const rows13 = explainRunOutcome(lvl13, run13, []);
    expect(rows13.map(r => [r.kind, r.earned])).toEqual([['main', true], ['challenge', false], ['challenge', true]]);

    const lvl17 = getLevel('1-7');
    const rowsLoss = explainRunOutcome(lvl17, { ...createRun(lvl17, save, { seed: 11 }), status: 'lost', endReason: null, movesLeft: 0, foeHp: 18, biggestHit: 3 }, []);
    expect(rowsLoss[0]).toMatchObject({ kind: 'main', earned: false });
    expect(rowsLoss.slice(1).every(r => !r.earned)).toBe(true);
  });

  it('hides equation chrome on first-time bare 1-1, then shows damage numbers and passives as introduced', () => {
    const save = createNewSave();
    expect(shouldShowDamageNumbers(getLevel('1-1'), save)).toBe(false);
    expect(shouldShowDamageNumbers(getLevel('1-1'), { ...save, stars: { '1-1': 1 } })).toBe(true);
    for (const id of ['1-2', '1-3', '1-4', '1-7']) expect(shouldShowDamageNumbers(getLevel(id), save)).toBe(true);

    expect(shouldShowPassiveHud(getLevel('1-1'), save)).toBe(false);
    expect(shouldShowPassiveHud(getLevel('1-2'), save)).toBe(false);
    expect(shouldShowPassiveHud(getLevel('1-5'), save)).toBe(true);

    for (const id of ['1-1', '1-2', '1-3', '1-4']) expect(shouldAllowDamageBarInspect(getLevel(id), save)).toBe(false);
    for (const id of ['1-5', '1-6']) expect(shouldAllowDamageBarInspect(getLevel(id), save)).toBe(true);
    expect(shouldAllowDamageBarInspect(getLevel('1-2'), { ...save, stars: { '1-4': 1 } })).toBe(true);
  });

  it('tells the story in three crisp plain-English beats and greets the map in one line', () => {
    expect(STORY.welcome.map(b => b.scene)).toEqual(['abduction', 'keys', 'hero']);
    for (const beat of STORY.welcome) {
      expect(beat.title.length).toBeLessThanOrEqual(45);
      expect(beat.body.length).toBeLessThanOrEqual(110);
      expect(beat.body).not.toMatch(/Star Shards/i);
    }
    expect(companionMapGreeting(createNewSave(), MAIN_LEVELS[0], 0)).toBe('Meow! Scout Bloop is blocking the road. Let’s go save our friends!');
    expect(companionMapGreeting(createSaveBefore('1-2'), getLevel('1-2'), 3)).toBe('Poko-Spike is next, with something new: Hearts.');
  });
});

describe('Adventure first minutes: the screens', () => {
  beforeEach(() => { mockKvStore.clear(); jest.useFakeTimers(); });
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); });

  const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;
  const letTheFoeFinish = () => act(() => { jest.advanceTimersByTime(2500); });
  const dismiss11Tooltip = (screen: ReturnType<typeof render>) => {
    fireEvent.press(screen.getByTestId('tutorial-tooltip-next'));
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    fireEvent.press(screen.getByTestId('set-examples-cta'));
  };
  const renderPreview = (level: LevelDef, save: AdventureSave, over: Partial<React.ComponentProps<typeof LevelPreview>> = {}) =>
    render(wrap(<LevelPreview level={level} save={save} onClose={noop} onPlay={noop} onSelectFighter={noop} onSelectCharm={noop} onShowMechanic={noop} {...over} />));
  const renderResults = (level: LevelDef, run: RunState, stars: 0 | 1 | 2 | 3, save: AdventureSave, over: Partial<React.ComponentProps<typeof LevelResults>> = {}) =>
    render(wrap(<LevelResults level={level} run={run} stars={stars} result={applyLevelResult(save, level, stars, 0, run)} unlocksRevealed nextLevel={null} nextUnlocked onRetry={noop} onNext={noop} onMap={noop} onCamp={noop} {...over} />));

  it('a brand-new player sees the story, then is in the first fight: no map, no preview, no lesson card', () => {
    const screen = render(wrap(<AdventureMode onExit={noop} />));
    expect(screen.getByTestId('story-intro')).toBeTruthy();
    expect(screen.queryByTestId('map-guide-banner')).toBeNull();
    expect(screen.getByText(STORY.welcome[0].title)).toBeTruthy();

    fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText(STORY.welcome[1].title)).toBeTruthy();
    fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText(`“${STORY.welcome[2].title}”`)).toBeTruthy();
    fireEvent.press(screen.getByTestId('story-next'));

    for (const id of ['story-intro', 'lesson-modal', 'preview-play', 'run-foe-taunt', 'set-examples-modal']) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.getByTestId('run-stage')).toBeTruthy();
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();

    dismiss11Tooltip(screen);
    expect(screen.getByTestId('run-coach-banner')).toBeTruthy();
    expect(screen.getByText('Pick 3 circles anywhere: all the same color, or all different!')).toBeTruthy();
  });

  it('Skip jumps from the story to the first fight', () => {
    const screen = render(wrap(<AdventureMode onExit={noop} />));
    fireEvent.press(screen.getByTestId('story-skip'));
    expect(screen.getByTestId('run-stage')).toBeTruthy();
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();
    dismiss11Tooltip(screen);
    letTheFoeFinish();
    expect(screen.getByTestId('run-coach-banner')).toBeTruthy();
  });

  it('the story plays once: a player who has started is taken to the map', () => {
    const screen = render(wrap(<AdventureMode initialSave={createSaveBefore('1-2')} onExit={noop} />));
    expect(screen.queryByTestId('story-intro')).toBeNull();
    expect(screen.getByTestId('map-guide-banner')).toBeTruthy();
  });

  it('from the map, 1-1 still opens through its preview', () => {
    const screen = render(wrap(<AdventureMode coldOpen={false} onExit={noop} />));
    expect(screen.getByTestId('map-guide-banner')).toBeTruthy();
    fireEvent.press(screen.getByTestId('map-node-1-1'));
    expect(screen.getByTestId('preview-coach')).toBeTruthy();
    fireEvent.press(screen.getByTestId('preview-play'));
    expect(screen.queryByTestId('lesson-modal')).toBeNull();
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();
    dismiss11Tooltip(screen);
    letTheFoeFinish();
    expect(screen.getByTestId('run-coach-banner')).toBeTruthy();
  });

  it('the preview IS the lesson: the new mechanic is shown there and Fight starts the fight', () => {
    const save = createSaveBefore('1-2'), level = getLevel('1-2');
    const due = lessonsDueBefore(level, save);
    expect(due).toHaveLength(1);
    expect(taughtOnPreview(due[0], level)).toBe(true);

    const screen = render(wrap(<AdventureMode initialSave={save} onExit={noop} />));
    fireEvent.press(screen.getByTestId('map-node-1-2'));
    expect(screen.getByTestId('preview-lesson')).toBeTruthy();
    expect(screen.getByText(MECHANICS[level.introduces].tagline)).toBeTruthy();
    fireEvent.press(screen.getByTestId('preview-play'));
    expect(screen.queryByTestId('lesson-modal')).toBeNull();
    expect(screen.getByTestId('run-stage')).toBeTruthy();
    letTheFoeFinish();
    expect(screen.getByText(MECHANICS[level.introduces].coach!)).toBeTruthy();
  });

  it('a lesson that is used at Camp offers to go there before the fight (Big Hits / Armory on 1-7)', () => {
    const screen = render(wrap(<AdventureMode initialSave={createSaveBefore('1-7')} onExit={noop} />));
    fireEvent.press(screen.getByTestId('map-node-1-7'));
    expect(screen.getByTestId('preview-lesson')).toBeTruthy();
    fireEvent.press(screen.getByTestId('preview-lesson-camp'));
    expect(screen.queryByTestId('preview-play')).toBeNull();
    expect(screen.getByTestId('camp-charm-slots')).toBeTruthy();
    screen.unmount();

    mockKvStore.clear();
    const other = render(wrap(<AdventureMode initialSave={createSaveBefore('1-2')} onExit={noop} />));
    fireEvent.press(other.getByTestId('map-node-1-2'));
    expect(other.queryByTestId('preview-lesson-camp')).toBeNull();
  });

  it('shows Briefing, Enemy, and Weapon Belt tabs once the player owns gear (hiding Weapon Belt on bare 1-1)', () => {
    const bare = renderPreview(getLevel('1-1'), createNewSave());
    expect(bare.getByTestId('preview-tab-briefing')).toBeTruthy();
    expect(bare.getByTestId('preview-tab-enemy')).toBeTruthy();
    expect(bare.queryByTestId('preview-tab-loadout')).toBeNull();
    bare.unmount();

    const early = renderPreview(getLevel('1-2'), createSaveBefore('1-2'));
    for (const id of ['preview-tab-briefing', 'preview-tab-enemy', 'preview-tab-loadout']) expect(early.getByTestId(id)).toBeTruthy();
    early.unmount();

    const later = renderPreview(getLevel('1-5'), createSaveBefore('1-5'));
    fireEvent.press(later.getByTestId('preview-tab-loadout'));
    expect(later.getByTestId('preview-charm-slots')).toBeTruthy();
    expect(later.getByTestId('preview-passives')).toBeTruthy();
  });

  it('grants Blast Powder + Snowball on 1-1, Magnet on 1-2, disables gear/coins on first 1-1, restores gear on 1-1 replay, and cleans up LevelPreview pills', () => {
    const lvl11 = getLevel('1-1'), fresh = createNewSave();
    expect(fresh.coinsUnlocked).toBe(false);
    expect(isMapAndCampUnlocked(fresh)).toBe(false);
    expect(isBareTutorialRun(lvl11, fresh)).toBe(true);
    const bareFeatures = getFeaturesForLevel(lvl11, { ...fresh, coinsUnlocked: true });
    for (const f of ['gear', 'coins', 'evolutions'] as const) expect(bareFeatures.has(f)).toBe(false);

    const after11 = applyLevelResult(fresh, lvl11, 1, 0).save;
    expect(after11.armory).toEqual(expect.arrayContaining(['blast-powder', 'snowball']));
    expect(after11.charms).toEqual(expect.arrayContaining(['blast-powder', 'snowball']));
    expect(isMapAndCampUnlocked(after11)).toBe(false);

    expect(isBareTutorialRun(lvl11, after11)).toBe(false);
    const replayLoadout = startingLoadout(lvl11, after11);
    expect(replayLoadout.features.has('gear')).toBe(true);
    expect(replayLoadout.weapons.map(w => w.id)).toEqual(expect.arrayContaining(['blast-powder', 'snowball']));
    expect(replayLoadout.passives.length).toBeGreaterThan(0);

    expect(getLevel('1-2').rewards.star2.weapons).toEqual(['magnet']);
    expect(getLevel('1-5').rewards.star2.weapons).toEqual(['rainbow-charm']);
    expect(getLevel('1-6').rewards.star2.weapons).toEqual(['field-stone']);
    const seen = new Set<string>();
    for (const id of ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10']) {
      const levelWeapons = starRewards(getLevel(id)).flatMap(r => r.weapons ?? []);
      expect(levelWeapons.filter(w => !seen.has(w)).length).toBeGreaterThanOrEqual(1);
      for (const w of levelWeapons) seen.add(w);
    }

    const preview = renderPreview(getLevel('1-5'), {
      ...createSaveBefore('1-5'), armory: ['blast-powder', 'pinata', 'amplifier-coil', 'echo-stone'],
      charms: ['blast-powder', 'pinata', 'amplifier-coil'], unlockedWeaponEvolutions: [],
    });
    fireEvent.press(preview.getByTestId('preview-tab-loadout'));
    expect(preview.queryByTestId('preview-synergy-echo-stone')).toBeNull();
    expect(within(preview.getByTestId('charm-blast-powder')).queryByText('LUCK')).toBeNull();
    expect(within(preview.getByTestId('charm-pinata')).queryByText('HUNT')).toBeNull();
    expect(within(preview.getByTestId('charm-echo-stone')).queryByText('Echoes')).toBeNull();
    expect(preview.queryByText(/EVOLUTIONS/i)).toBeNull();
    preview.unmount();
  });

  it('the fight shows its ★★★ goal as a strip that tracks progress', () => {
    const screen = render(wrap(<AdventureMode initialSave={createSaveBefore('1-2')} onExit={noop} />));
    fireEvent.press(screen.getByTestId('map-node-1-2'));
    fireEvent.press(screen.getByTestId('preview-play'));
    expect(screen.getByTestId('run-challenge').props.accessibilityLabel).toMatch(/^Optional challenge \(\+1★\): Make 2 all-orange matches.*Optional challenge \(\+1★\): Make 4 matches in a row without a mistake/);
    expect(screen.getByTestId('run-challenge-star2')).toBeTruthy();
    expect(screen.getByTestId('run-challenge-star3')).toBeTruthy();
    screen.unmount();

    mockKvStore.clear();
    const first = render(wrap(<AdventureMode onExit={noop} />));
    fireEvent.press(first.getByTestId('story-skip'));
    expect(first.queryByTestId('run-challenge')).toBeNull();
  });

  it('the map shows the road ahead: this world’s progress, the foes coming up, and where rewards still hide', () => {
    const save = createSaveBefore('1-3');
    const screen = render(wrap(<AdventureMap save={save} onSelectLevel={noop} onOpenCamp={noop} onOpenGuide={noop} onExit={noop} />));
    const meadow = MAIN_LEVELS.filter(l => l.biome === 'meadow');
    const meadowMax = meadow.reduce((sum, l) => sum + (l.challenges ?? []).reduce((s, c) => s + c.stars, 0), 0);
    expect(screen.getByTestId('map-world-progress-meadow').props.accessibilityLabel).toBe(`3 of ${meadowMax} stars in Sunny Meadow`);
    for (const level of meadow) {
      const [clearRew, bonusRew] = starRewards(level);
      const clearedLvl = (save.clearedLevels ?? []).includes(level.id) || (save.stars[level.id] ?? 0) >= 1;
      const hides = (!clearedLvl && Boolean(clearRew) && unlockablesOf(clearRew).length > 0) || ((save.stars[level.id] ?? 0) < 1 && Boolean(bonusRew) && unlockablesOf(bonusRew).length > 0);
      expect(!!screen.queryByTestId(`map-loot-${level.id}`)).toBe(hides);
    }
    expect(screen.queryByTestId('map-loot-1-1')).toBeNull();
    expect(screen.getByTestId('map-node-1-4').props.accessibilityLabel).toContain('locked');
  });

  it('the main menu invites a new player to Play and takes a returning one back to their next foe', () => {
    const props = { onSelectAdventure: noop, onSelectOptions: noop };
    const fresh = render(wrap(<MainMenu {...props} />));
    expect(fresh.getByTestId('menu-adventure').props.accessibilityLabel).toBe('Adventure: Play');
    expect(fresh.getByText('Outsmart the alien joyride—match shapes & rescue your friends!')).toBeTruthy();
    fresh.unmount();

    writeAdventureSave(createSaveBefore('1-5'));
    const back = render(wrap(<MainMenu {...props} />));
    expect(back.getByTestId('menu-adventure').props.accessibilityLabel).toBe('Adventure: Continue');
    expect(back.getByText(/^Battle 5 · vs Tally-Pip\s+★ 7$/)).toBeTruthy();
  });

  it('the results screen keeps what to do next in reach, with the next foe on the button', () => {
    const lvl = getLevel('1-2'), save = createNewSave(), baseWon = createRun(lvl, save, { seed: 3 });
    const won = { ...baseWon, status: 'won' as const, endReason: 'defeated' as const, challengeMet: true, foeHp: 0, colorSets: { red: 2, green: 0, purple: 0 }, roundStats: { ...baseWon.roundStats, maxStreak: 4 } };
    const onNext = jest.fn();
    const screen = renderResults(lvl, won, 2, save, { nextLevel: getLevel('1-3'), onNext });
    for (const id of ['results-companion-bubble', 'results-star-breakdown', 'results-actions', 'results-sets']) expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.getByTestId('results-shards').props.children).toBe('All 2 ★ mastered!');
    expect(screen.getByText('NEXT: Battle 3 · vs Gloop-Hop')).toBeTruthy();
    expect(screen.getByText(`New: ${MECHANICS[getLevel('1-3').introduces].title}`)).toBeTruthy();
    fireEvent.press(screen.getByTestId('results-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('results-power')).toBeNull();
  });

  it('describes a single held card trait-by-trait and protects incompatible pairs from stuck rescue', () => {
    expect(describeSingleCardTraits(makeCard('s1', 'oval', 'purple', 2), ['shape', 'color', 'number'])).toEqual([
      { attr: 'color', status: 'info', label: 'Color: purple', detail: 'purple', brief: 'purple' },
      { attr: 'shape', status: 'info', label: 'Shape: circle', detail: 'circle', brief: 'circle' },
      { attr: 'number', status: 'info', label: 'Number: 2', detail: '2', brief: '2' },
    ]);
    const board: Card[] = [
      makeCard('x1', 'oval', 'red'), makeCard('x2', 'oval', 'green'),
      makeCard('d1', 'diamond', 'red'), makeCard('d2', 'diamond', 'green'), makeCard('d3', 'diamond', 'purple'), makeCard('q1', 'squiggle', 'red'),
    ];
    const run = wait({ ...createRun(getLevel('1-3'), createSaveBefore('1-3'), { seed: 4 }), board }, ASSIST_RULES.twoTraits[2]);
    const guidance = computeLiveGuidance(run, { selectedCount: 2, selectedCards: [board[0], board[1]], seenIntro: true })!;
    expect(guidance).toMatchObject({ kind: 'pair', glowIds: [] });
    expect(guidance.message).toMatch(/Swap one!/);
  });

  it('allows immediate taunt dismissal on card tap and opens HudInspector from passive and challenge chips', () => {
    const screen = render(wrap(<AdventureRun level={getLevel('1-7')} save={createSaveBefore('1-7')} seed={12} onFinish={noop} onQuit={noop} onRestart={noop} onCoachMarkSeen={noop} />));
    expect(screen.getByTestId('run-foe-taunt')).toBeTruthy();
    const firstCard = screen.getAllByTestId(/^card-(diamond|oval|squiggle)-/)[0];
    fireEvent.press(firstCard);
    expect(screen.queryByTestId('run-foe-taunt')).toBeNull();
    fireEvent.press(firstCard);

    fireEvent.press(screen.getByTestId('run-passive-nine_lives'));
    expect(screen.getByTestId('hud-inspector-modal')).toBeTruthy();
    expect(screen.getByText('Nine Lives')).toBeTruthy();
    fireEvent.press(screen.getByTestId('hud-inspector-close'));
    expect(screen.queryByTestId('hud-inspector-modal')).toBeNull();

    fireEvent.press(screen.getByTestId('run-challenge'));
    expect(screen.getByTestId('hud-inspector-modal')).toBeTruthy();
    expect(screen.getByText('Main Objective & Challenges')).toBeTruthy();
  });

  it('offers one-tap belt swap on UnlockReveal when charm slots are full', () => {
    jest.useFakeTimers();
    const save = applyLevelResult(createSaveBefore('1-4'), getLevel('1-3'), 3, 0).save;
    const fullSave = save.charms.length >= 2 ? save : equipCharm(save, save.armory[1]);
    const extraId = createMaxedSave().armory.find(id => !fullSave.armory.includes(id) && !fullSave.charms.includes(id))!;
    const onSwapCharm = jest.fn();
    const screen = render(wrap(<UnlockReveal unlocks={[{ kind: 'weapon', id: extraId, star: 3, firstWeapon: false }]} save={fullSave} onUseFighter={noop} onEquipCharm={noop} onSwapCharm={onSwapCharm} onDone={noop} />));
    fireEvent.press(screen.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(screen.getByTestId('unlock-swap-box')).toBeTruthy();
    fireEvent.press(screen.getByTestId(`unlock-swap-${fullSave.charms[0]}`));
    expect(onSwapCharm).toHaveBeenCalledWith(fullSave.charms[0], extraId);
  });

  it('renders per-weapon evolutions and fighter trial nudge on LevelPreview, and Camp return bar', () => {
    const maxed = createMaxedSave();
    const evoPreview = renderPreview(getLevel('2-2'), { ...maxed, charms: ['blast-powder'], equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' } }, { onSelectEvolution: jest.fn() });
    fireEvent.press(evoPreview.getByTestId('preview-tab-loadout'));
    expect(evoPreview.getByTestId('preview-evolutions')).toBeTruthy();
    expect(evoPreview.getByTestId('preview-evo-blast-powder:cluster-charge')).toBeTruthy();
    evoPreview.unmount();

    const trialLevel = getLevel('1-5F');
    const trialFighter = FIGHTERS.find(f => f.signature === trialLevel.introduces)!;
    const onSelectFighter = jest.fn();
    const trialPreview = renderPreview(trialLevel, { ...maxed, selectedFighter: trialFighter.name === 'Orange Tabby' ? 'Sly Fox' : 'Orange Tabby' }, { onSelectFighter });
    expect(trialPreview.getByTestId('preview-trial-fighter-nudge')).toBeTruthy();
    fireEvent.press(trialPreview.getByTestId('preview-switch-trial-fighter'));
    expect(onSelectFighter).toHaveBeenCalledWith(trialFighter.name);
    trialPreview.unmount();

    const onReturnToLevel = jest.fn();
    const camp = render(wrap(<Camp save={maxed} returnLevel={getLevel('1-7')} onReturnToLevel={onReturnToLevel} onChange={noop} onClose={noop} />));
    fireEvent.press(camp.getByTestId('camp-return-fight'));
    expect(onReturnToLevel).toHaveBeenCalledWith(getLevel('1-7'));
  });

  it('hides premature biome unlock banner on 1-5 and shows boss-clear celebration on 1-10 win', () => {
    const save15 = createSaveBefore('1-5'), lvl15 = getLevel('1-5');
    const run15 = { ...createRun(lvl15, save15, { seed: 3 }), status: 'won' as const, endReason: 'defeated' as const, challengeMet: true, foeHp: 0, completedChallengeIds: (lvl15.challenges ?? []).map(c => c.id) };
    const res15 = applyLevelResult(save15, lvl15, 2, 0, run15);
    expect(res15.newlyOpenedBiomes).toContain('woods');
    const early = renderResults(lvl15, run15, 2, save15, { result: res15, nextLevel: getLevel('1-6') });
    expect(early.queryByText(/New region unlocked/)).toBeNull();
    early.unmount();

    const save110 = createSaveBefore('1-10'), lvl110 = getLevel('1-10');
    const run110 = { ...createRun(lvl110, save110, { seed: 4 }), status: 'won' as const, endReason: 'defeated' as const, challengeMet: true, foeHp: 0 };
    const boss = renderResults(lvl110, run110, 3, save110, { nextLevel: getLevel('2-1') });
    expect(boss.getByTestId('results-boss-clear')).toBeTruthy();
    expect(boss.getByText(/New region unlocked/)).toBeTruthy();
  });

  it('suppresses results-retry-nudge on 1-1, clears it on Next, and registers FIRST_MISMATCH_PAUSE_COACH_KEY in COACH_KEYS', () => {
    expect(FIRST_MISMATCH_PAUSE_COACH_KEY).toBe(COACH_KEYS.firstMismatchPause);
    expect(createMaxedSave().seenCoachMarks).toContain(FIRST_MISMATCH_PAUSE_COACH_KEY);
    resetRetryNudgeForTest();

    const showWin = (id: string, nextId: string, save: AdventureSave, seed: number, onNext: () => void = noop) => {
      const lvl = getLevel(id);
      const run = { ...createRun(lvl, save, { seed }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
      return renderResults(lvl, run, 2, save, { nextLevel: getLevel(nextId), onNext });
    };

    const view11 = showWin('1-1', '1-2', createNewSave(), 2);
    expect(view11.queryByTestId('results-retry-nudge')).toBeNull();
    view11.unmount();

    const onNext = jest.fn();
    const view12 = showWin('1-2', '1-3', createSaveBefore('1-2'), 3, onNext);
    expect(view12.getByTestId('results-retry-nudge')).toBeTruthy();
    fireEvent.press(view12.getByTestId('results-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
    view12.unmount();

    const view13 = showWin('1-3', '1-4', createSaveBefore('1-3'), 4);
    expect(view13.queryByTestId('results-retry-nudge')).toBeNull();
    view13.unmount();
  });
});
