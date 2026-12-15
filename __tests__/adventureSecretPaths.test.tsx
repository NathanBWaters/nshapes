import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMap from '@/adventure/components/AdventureMap';
import AdventureMode from '@/adventure/AdventureMode';
import LevelPreview from '@/adventure/components/LevelPreview';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import { BRANCH_STAR_REQUIREMENT, LEVELS, MAIN_LEVELS, PRACTICE_LEVELS, SIDE_PATHS, branchStars, branchUnlockChallenge, branchUnlockChallengeId, getLevel, isPathHidden } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { describeSource, starRewards, unlockHint, unlockSource, unlockablesOf } from '@/adventure/data/rewards';
import { computeStars, createRun, runReducer } from '@/adventure/engine/run';
import { getFeaturesForLevel, startingLoadout } from '@/adventure/loadout';
import { COACH_KEYS, applyLevelResult, claimMapKey, createMaxedSave, createNewSave, freshPaths, getLockReason, markPathsRevealed, maxStars, openPaths, pathsSeenBeforeSecrets } from '@/adventure/progress';
import { loadAdventureSave } from '@/adventure/save';
import { storage } from '@/utils/storage';
import type { AdventureSave, RunState } from '@/adventure/types';
import { eventsOf, miss, playSet, tick } from './testUtils/adventureFight';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/utils/storage', () => ({ storage: { getString: jest.fn(() => undefined), set: jest.fn() } }));
jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});
let mockReducedMotion = false;
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('id'));
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconFallbackView());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;
const DUMMY = PRACTICE_LEVELS[0];
const PARENT = getLevel(DUMMY.branchOf!);

const clearedThrough = (lastId: string, stars = 1): AdventureSave => {
  let save = createNewSave();
  for (const l of MAIN_LEVELS.slice(0, MAIN_LEVELS.findIndex(x => x.id === lastId) + 1)) save = applyLevelResult(save, l, stars, 0).save;
  return save;
};

describe('the practice level', () => {
  it('hangs off 1-4, opens on any clear of it, and is not part of the campaign', () => {
    expect([DUMMY.branchOf, branchStars(DUMMY), DUMMY.rules.sandbox, DUMMY.rules.timer, DUMMY.rules.moves, getLevel(DUMMY.id)]).toEqual(['1-4', 0, true, undefined, undefined, DUMMY]);
    expect(LEVELS).not.toContain(DUMMY);
    expect(maxStars()).toBe(LEVELS.reduce((sum, l) => sum + (l.challenges ?? []).reduce((s, c) => s + c.stars, 0), 0));
    expect(starRewards(DUMMY).every(r => r.coins === 0 && unlockablesOf(r).length === 0)).toBe(true);
    expect(MECHANICS[DUMMY.introduces]).toBeDefined();
  });

  it('every side path hangs off a level that exists; practice opens on clear and every campaign secret area maps to a designated always-on challenge on its parent', () => {
    for (const path of SIDE_PATHS) {
      const parent = getLevel(path.branchOf!);
      expect(parent).toBeDefined();
      if (path.rules.sandbox) {
        expect(branchStars(path)).toBe(0);
        expect(branchUnlockChallengeId(path)).toBeUndefined();
      } else {
        expect(branchStars(path)).toBe(BRANCH_STAR_REQUIREMENT);
        const chId = branchUnlockChallengeId(path);
        const ch = branchUnlockChallenge(path);
        expect(chId).toBeTruthy();
        expect(ch).toBeDefined();
        expect(ch?.mode).toBe('always_on');
        expect(parent.challenges?.some(c => c.id === chId)).toBe(true);
      }
    }
  });
});

describe('a practice fight', () => {
  const start = (save: AdventureSave = clearedThrough(PARENT.id)): RunState => createRun(DUMMY, save, { seed: 7 });

  it('has no clock and no move limit, and the dummy cannot be knocked out', () => {
    let s = start();
    expect([s.timeLeft, s.movesLeft]).toEqual([null, null]);
    const hp = s.foeHp;
    for (let i = 0; i < 60; i++) s = playSet(s);
    expect([s.status, s.foeHp, s.matches]).toEqual(['playing', hp, 60]);
    expect(s.totalDamage).toBeGreaterThan(hp);
    expect(s.biggestHit).toBeGreaterThan(0);
    s = tick(s, 10 * 60 * 1000, 1000);
    expect([s.status, computeStars(s)]).toEqual(['playing', 0]);
  });

  it('refills the hearts instead of ending when they run out', () => {
    let s = start();
    const hearts = s.maxHearts!;
    expect(hearts).toBeGreaterThan(0);
    let misses = 0;
    while (eventsOf(s, 'breather').length === 0 && misses < hearts + 3) {
      s = miss(runReducer(s, { type: 'CLEAR_EVENTS', upTo: s.eventSeq }));
      misses += 1;
      expect(s.status).toBe('playing');
    }
    expect(misses).toBeGreaterThanOrEqual(hearts);
    expect(eventsOf(s, 'breather')).toEqual([expect.objectContaining({ amount: hearts })]);
    expect(s.hearts).toBe(hearts);

    let real = createRun(PARENT, clearedThrough(PARENT.id), { seed: 7 });
    for (let i = 0; i < (real.maxHearts ?? hearts) + 3 && real.status === 'playing'; i++) real = miss(real);
    expect(real.status).toBe('lost');
  });

  it('allows parallel per-weapon timed evolutions with no global evolution cap', () => {
    const base = clearedThrough(PARENT.id);
    const saveWithEvos = {
      ...base, armory: ['blast-powder', 'flint-spark'], charms: ['blast-powder', 'flint-spark'],
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge', 'flint-spark:cinder-trail'],
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge', 'flint-spark': 'flint-spark:cinder-trail' },
      seenMechanics: [...base.seenMechanics, 'evolutions'],
    };
    expect(Object.keys(startingLoadout(DUMMY, saveWithEvos).equippedEvolutions)).toHaveLength(2);
    expect(start(saveWithEvos).weaponEvolutions).toHaveLength(2);
  });

  it('switches on everything the player has learned, wherever that was taught', () => {
    const power = MAIN_LEVELS.find(l => MECHANICS[l.introduces].enables === 'power')!;
    const hints = MAIN_LEVELS.find(l => MECHANICS[l.introduces].enables === 'hints')!;
    const early = clearedThrough(PARENT.id);
    expect([getFeaturesForLevel(DUMMY, early).has('hearts'), getFeaturesForLevel(DUMMY, early).has('power'), getFeaturesForLevel(DUMMY, early).has('hints')]).toEqual([true, false, false]);
    expect(getFeaturesForLevel(DUMMY, clearedThrough(power.id)).has('power')).toBe(true);
    expect(getFeaturesForLevel(DUMMY, { ...early, seenMechanics: [hints.introduces] }).has('hints')).toBe(true);
    expect(getFeaturesForLevel(PARENT, clearedThrough(power.id)).has('power')).toBe(false);
  });

  it('keeps its log bounded however long it runs', () => {
    let s = start();
    for (let i = 0; i < 450; i++) s = playSet(s);
    expect(s.log.length).toBeLessThanOrEqual(400);
    expect([s.log[0].t, s.log[s.log.length - 1].kind]).toEqual([0, 'set']);
  });

  it('banks nothing: no stars, coins or bounty progress, only a play and the evolutions forged', () => {
    const save = { ...clearedThrough(PARENT.id), coinsUnlocked: true, bountiesUnlocked: true };
    let s = start(save);
    for (let i = 0; i < 20; i++) s = playSet(s);
    s = { ...s, forgedEvolutions: ['blast-powder:cluster-charge'] };
    const result = applyLevelResult(save, DUMMY, computeStars(s), s.coins, s);
    expect([result.save.coins, result.save.lifetimeCoins, result.save.plays[DUMMY.id], result.coinsBanked + result.starCoins + result.bountyCoins]).toEqual([save.coins, save.lifetimeCoins, 1, 0]);
    expect([result.save.stars, result.save.bountyStats, result.unlocks]).toEqual([save.stars, save.bountyStats, []]);
    expect(result.save.discoveredEvolutions).toContain('blast-powder:cluster-charge');
  });
});

describe('side paths are secret until they open', () => {
  it('a new save has none open, and the dummy opens with clearing 1-4', () => {
    expect(openPaths(createNewSave())).toEqual([]);
    const before = clearedThrough(MAIN_LEVELS[MAIN_LEVELS.indexOf(PARENT) - 1].id);
    expect(isPathHidden(DUMMY, before)).toBe(true);
    expect(getLockReason(before, DUMMY)).toEqual({ kind: 'branch', parentId: PARENT.id, need: 0 });
    const result = applyLevelResult(before, PARENT, 1, 0);
    expect(result.unlocks.filter(u => u.kind === 'path')).toEqual([{ kind: 'path', levelId: DUMMY.id, star: 0 }]);
    expect([result.unlocks[result.unlocks.length - 1].kind, getLockReason(result.save, DUMMY)]).toEqual(['path', null]);
    expect(applyLevelResult(result.save, PARENT, 3, 0).unlocks.some(u => u.kind === 'path' && u.levelId === DUMMY.id)).toBe(false);
  });

  it('every campaign secret area (trials & elites) opens only via its parent level’s designated objective, never via fighter rescue elsewhere', () => {
    const trial = getLevel('2-5C');
    const trialParent = getLevel(trial.branchOf!);
    const trialReqId = branchUnlockChallengeId(trial)!;
    const trialOtherId = trialParent.challenges!.find(c => c.id !== trialReqId)!.id;
    const beforeTrialParent = clearedThrough(MAIN_LEVELS[MAIN_LEVELS.indexOf(trialParent) - 1].id);

    // Clearing 2-5 alone or completing a different challenge keeps 2-5C hidden
    const clearOnlyTrial = applyLevelResult(beforeTrialParent, trialParent, 0, 0, undefined, { cleared: true, completedChallengeIds: [] });
    expect(isPathHidden(trial, clearOnlyTrial.save)).toBe(true);
    const wrongChallengeTrial = applyLevelResult(clearOnlyTrial.save, trialParent, 0, 0, undefined, { cleared: true, completedChallengeIds: [trialOtherId] });
    expect(isPathHidden(trial, wrongChallengeTrial.save)).toBe(true);

    // Rescuing Corgi via 3-7's Golden Key does NOT open 2-5C
    const at37 = applyLevelResult({ ...wrongChallengeTrial.save, clearedLevels: [...(wrongChallengeTrial.save.clearedLevels ?? []), '3-7'] }, getLevel('3-7'), 0, 0, undefined, { cleared: true, completedChallengeIds: [] }).save;
    const rescuedCorgi = claimMapKey(at37, 'key-6', 'Corgi');
    expect(rescuedCorgi.unlockedFighters).toContain('Corgi');
    expect(isPathHidden(trial, rescuedCorgi)).toBe(true);

    // Completing 2-5's designated objective opens 2-5C even without owning Corgi
    const openedTrial = applyLevelResult(wrongChallengeTrial.save, trialParent, 0, 0, undefined, { cleared: true, completedChallengeIds: [trialReqId] });
    expect(openedTrial.save.unlockedFighters).not.toContain('Corgi');
    expect(openedTrial.unlocks).toContainEqual({ kind: 'path', levelId: trial.id, star: 1 });
    expect(isPathHidden(trial, openedTrial.save)).toBe(false);

    // Elite secret area follows the exact same parent-objective rule
    const elite = LEVELS.find(l => l.branchOf && MECHANICS[l.introduces]?.kind !== 'fighter' && MAIN_LEVELS.some(m => m.id === l.branchOf))!;
    const eliteParent = getLevel(elite.branchOf!);
    const eliteReqId = branchUnlockChallengeId(elite)!;
    const eliteOtherId = eliteParent.challenges!.find(c => c.id !== eliteReqId)!.id;
    const clearOnlyElite = applyLevelResult(clearedThrough(MAIN_LEVELS[MAIN_LEVELS.indexOf(eliteParent) - 1].id), eliteParent, 0, 0, undefined, { cleared: true, completedChallengeIds: [] });
    expect(isPathHidden(elite, clearOnlyElite.save)).toBe(true);
    const wrongChallengeElite = applyLevelResult(clearOnlyElite.save, eliteParent, 0, 0, undefined, { cleared: true, completedChallengeIds: [eliteOtherId] });
    expect(isPathHidden(elite, wrongChallengeElite.save)).toBe(true);
    const openedElite = applyLevelResult(wrongChallengeElite.save, eliteParent, 0, 0, undefined, { cleared: true, completedChallengeIds: [eliteReqId] });
    expect(openedElite.unlocks).toContainEqual({ kind: 'path', levelId: elite.id, star: 1 });
    expect(isPathHidden(elite, openedElite.save)).toBe(false);
  });

  it('a branch off a branch stays hidden until the branch before it has earned a challenge star', () => {
    const chained = LEVELS.find(l => l.branchOf && getLevel(l.branchOf).branchOf)!;
    const first = getLevel(chained.branchOf!);
    let save = createMaxedSave();
    const { [first.id]: _s, ...stars } = save.stars;
    const { [first.id]: _c, ...completedChallenges } = save.completedChallenges ?? {};
    save = { ...save, stars, completedChallenges, clearedLevels: [...(save.clearedLevels ?? []), first.id] };
    expect([isPathHidden(first, save), isPathHidden(chained, save)]).toEqual([false, true]);
    expect(openPaths(save)).not.toContain(chained);
  });

  it('remembers which arrivals have played; an older save has already seen its campaign branches, not the dummy', () => {
    const save = clearedThrough(MAIN_LEVELS[MAIN_LEVELS.length - 1].id, 3);
    expect(freshPaths(save).length).toBeGreaterThan(1);
    const seen = pathsSeenBeforeSecrets(save);
    expect(seen).not.toContain(DUMMY.id);
    expect(seen.length).toBeGreaterThan(0);
    const old = { ...save, revealedPaths: seen };
    expect(freshPaths(old)).toEqual([DUMMY]);
    expect(freshPaths(markPathsRevealed(old, [DUMMY.id]))).toEqual([]);
    expect(markPathsRevealed(old, seen)).toBe(old);
  });

  it('loading a save from before paths were secret keeps its branches quiet and the dummy a surprise', () => {
    const { revealedPaths: _none, ...old } = clearedThrough(MAIN_LEVELS[MAIN_LEVELS.length - 1].id, 3);
    (storage.getString as jest.Mock).mockReturnValueOnce(JSON.stringify(old));
    expect(freshPaths(loadAdventureSave())).toEqual([DUMMY]);
    (storage.getString as jest.Mock).mockReturnValueOnce(JSON.stringify({ ...old, revealedPaths: [] }));
    expect(freshPaths(loadAdventureSave()).length).toBeGreaterThan(1);
  });

  it('a hint never names a path that is still hidden', () => {
    const fresh = createNewSave(), maxed = createMaxedSave();
    const rewardPaths = SIDE_PATHS.filter(path => starRewards(path).some(r => unlockablesOf(r).length > 0));
    expect(rewardPaths.length).toBeGreaterThan(0);
    for (const path of rewardPaths) {
      const source = { via: 'star' as const, level: path, star: starRewards(path).findIndex(r => unlockablesOf(r).length > 0) + 1 };
      const closed = describeSource(source, fresh);
      expect(closed).not.toContain(path.name);
      expect(closed).toMatch(/secret path/i);
      expect(describeSource(source, maxed)).toContain(path.name);
      expect(describeSource(source)).toContain(path.name);
    }
    const hiddenSource = SIDE_PATHS.flatMap(path => starRewards(path).flatMap(unlockablesOf).map(u => ({ path, u })))
      .find(({ path, u }) => unlockSource(u)?.via === 'star' && (unlockSource(u) as { level: { id: string } }).level.id === path.id);
    if (hiddenSource) {
      const closed = unlockHint(hiddenSource.u, fresh)!;
      expect(closed).not.toContain(hiddenSource.path.name);
      expect(closed).toMatch(/secret path/i);
    }
  });
});

describe('on the map', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });
  const pass = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
  const mapOf = (save: AdventureSave, onPathsRevealed: (ids: string[]) => void = noop) => {
    const view = render(wrap(<AdventureMap save={save} onSelectLevel={noop} onOpenCamp={noop} onOpenGuide={noop} onExit={noop} onPathsRevealed={onPathsRevealed} />));
    pass(50);
    return view;
  };
  const close = (view: ReturnType<typeof mapOf>) => { view.unmount(); pass(50); };

  it('draws no side path that has not opened, not even as a locked node', () => {
    const view = mapOf(clearedThrough(MAIN_LEVELS[MAIN_LEVELS.indexOf(PARENT) - 1].id));
    for (const path of SIDE_PATHS) expect(view.queryByTestId(`map-node-${path.id}`)).toBeNull();
    expect(view.queryByText('PRACTICE')).toBeNull();
    expect(view.queryByText(/ELITE|TRIAL/)).toBeNull();
    for (const main of MAIN_LEVELS) expect(view.getByTestId(`map-node-${main.id}`)).toBeTruthy();
    close(view);
  });

  it('shows the dummy once 1-4 is cleared, announces it, and reports the arrival once it has played', () => {
    const save = clearedThrough(PARENT.id), revealed = jest.fn();
    const view = mapOf(save, revealed);
    expect(view.getByTestId(`map-node-${DUMMY.id}`)).toBeTruthy();
    expect(view.getByText('Practice')).toBeTruthy();
    expect(view.getByText('SECRET PATH!')).toBeTruthy();
    for (const path of SIDE_PATHS.filter(p => p !== DUMMY)) expect(view.queryByTestId(`map-node-${path.id}`)).toBeNull();
    expect(revealed).not.toHaveBeenCalled();
    pass(6000);
    expect(revealed).toHaveBeenCalledWith([DUMMY.id]);
    close(view);

    const again = mapOf(markPathsRevealed(save, [DUMMY.id]), revealed);
    expect(again.getByTestId(`map-node-${DUMMY.id}`)).toBeTruthy();
    expect(again.queryByText('SECRET PATH!')).toBeNull();
    pass(6000);
    expect(revealed).toHaveBeenCalledTimes(1);
    close(again);
  });

  it('with reduced motion the path is simply there, tagged, and still counts as shown', () => {
    mockReducedMotion = true;
    try {
      const revealed = jest.fn();
      const view = mapOf(clearedThrough(PARENT.id), revealed);
      expect(view.getByTestId(`map-node-${DUMMY.id}`)).toBeTruthy();
      expect(view.getByText('SECRET PATH!')).toBeTruthy();
      pass(3000);
      expect(revealed).toHaveBeenCalledWith([DUMMY.id]);
      close(view);
    } finally { mockReducedMotion = false; }
  });

  it('a path left before its arrival finished plays again next time', () => {
    const revealed = jest.fn();
    const view = mapOf(clearedThrough(PARENT.id), revealed);
    pass(300);
    close(view);
    pass(6000);
    expect(revealed).not.toHaveBeenCalled();
  });
});

describe('the screens around it', () => {
  it('the preview of the practice level shows no goals or rewards', () => {
    const prevProps = { save: clearedThrough(PARENT.id), onClose: noop, onPlay: noop, onSelectFighter: noop, onSelectCharm: noop, onShowMechanic: noop };
    const view = render(wrap(<LevelPreview level={DUMMY} {...prevProps} />));
    expect(view.getByTestId('preview-practice')).toBeTruthy();
    expect(view.queryByText('OPTIONAL CHALLENGES')).toBeNull();
    for (const t of ['NO STARS · NO CLOCK · NO PRESSURE', 'No clock', 'Practice']) expect(view.getByText(t)).toBeTruthy();
    view.rerender(wrap(<LevelPreview level={PARENT} {...prevProps} />));
    fireEvent.press(view.getByTestId('preview-tab-objectives'));
    expect(view.getByText('MAIN OBJECTIVE')).toBeTruthy();
    expect(view.getByText('OPTIONAL CHALLENGES')).toBeTruthy();
    expect(view.queryByTestId('preview-practice')).toBeNull();
  });

  it('opening a secret path is revealed, and the reveal leads to the map', () => {
    jest.useFakeTimers();
    const shown = jest.fn(), done = jest.fn();
    const view = render(<UnlockReveal unlocks={[{ kind: 'path', levelId: DUMMY.id, star: 1 }]} save={clearedThrough(PARENT.id)} onUseFighter={noop} onEquipCharm={noop} onShowPath={shown} onDone={done} />);
    expect(view.getByText('You found a secret path!')).toBeTruthy();
    expect(view.queryByText(DUMMY.name)).toBeNull();
    fireEvent.press(view.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(view.getByText(DUMMY.name)).toBeTruthy();
    expect(view.getByText(MECHANICS[DUMMY.introduces].body[0])).toBeTruthy();
    fireEvent.press(view.getByTestId('unlock-primary'));
    expect(done).toHaveBeenCalled();
    expect(shown).toHaveBeenCalledWith(DUMMY.id);
    jest.useRealTimers();
  });

  it('a practice fight is entered from the map and left with Done: no stars, no coins', () => {
    jest.useFakeTimers();
    const save: AdventureSave = {
      ...clearedThrough(PARENT.id),
      seenMechanics: [...MAIN_LEVELS.map(l => l.introduces), DUMMY.introduces],
      seenCoachMarks: [COACH_KEYS.fightStart(DUMMY.introduces), COACH_KEYS.passives('Orange Tabby')],
      revealedPaths: [DUMMY.id],
    };
    const view = render(wrap(<AdventureMode initialSave={save} onExit={noop} />));
    fireEvent.press(view.getByTestId(`map-node-${DUMMY.id}`));
    fireEvent.press(view.getByTestId(`map-node-${DUMMY.id}`));
    fireEvent.press(view.getByTestId('preview-play'));
    act(() => { jest.advanceTimersByTime(500); });

    expect(view.getByTestId('run-foe-hp').props.accessibilityLabel).toBe('Foe health: endless');
    expect(view.getByTestId('run-no-clock')).toBeTruthy();
    expect(view.queryByTestId('run-clock')).toBeNull();
    expect(view.queryByText('★★★')).toBeNull();
    act(() => { jest.advanceTimersByTime(20_000); });
    expect(view.queryByTestId('results-map')).toBeNull();

    fireEvent.press(view.getByTestId('run-done'));
    expect(view.getByText('PRACTICE OVER')).toBeTruthy();
    expect(view.queryByText('DEFEATED')).toBeNull();
    expect(view.getByText('Practice again')).toBeTruthy();
    fireEvent.press(view.getByTestId('results-map'));
    expect(view.getByTestId(`map-node-${DUMMY.id}`)).toBeTruthy();
    act(() => { jest.runOnlyPendingTimers(); });
    view.unmount();
    jest.useRealTimers();
  });
});
