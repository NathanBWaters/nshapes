import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Card } from '@/types';
import type { AdventureSave, RunState } from '@/adventure/types';
import {
  CAMP_TOUR_MIN_COINS,
  assistCapFor,
  assistCardsFor,
  assistStepsFor,
  campTourCoachKeyFor,
  computeLiveGuidance,
  diagnoseResultTip,
  diedWithUnusedHints,
  getForcedCampTourStatus,
  getHeartLossBreakdown,
  shouldSuggestWorkshopRespec,
  totalWorkshopSpend,
} from '@/adventure/coach';
import {
  FRIENDLY_TAILWIND,
  LOSS_STREAK_ASSIST_STEPS,
  resolveRunReliefOptions,
  shouldEnableLossStreakNudge,
} from '@/adventure/data/relief';
import { getLevel } from '@/adventure/data/levels';
import { getUpgrade } from '@/adventure/data/upgrades';
import { createRun } from '@/adventure/engine/run';
import {
  STARTER_EVOLUTION_ID,
  applyLevelResult,
  buyUpgrade,
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  markCoachMarkSeen,
  setTailwindActive,
} from '@/adventure/progress';
import AdventureMap from '@/adventure/components/AdventureMap';
import Camp, { formatTuningPowerUpBanner, formatWorkshopPowerUpBanner } from '@/adventure/components/Camp';
import DefeatOverlay from '@/adventure/components/DefeatOverlay';
import LevelResults, { resolveGrowingStrongerBadge } from '@/adventure/components/LevelResults';
import HintButton from '@/components/HintButton';
import * as SpotlightContextModule from '@/spotlight/SpotlightContext';
import type { SpotlightContextValue } from '@/spotlight/SpotlightContext';
import type { TriggerTourOptions } from '@/spotlight/types';
import { useCombatSpotlights } from '@/spotlight/useCombatSpotlights';
import type { Anchors } from '@/adventure/fx/anchors';

jest.mock('@/components/fighters', () => {
  const { Text: T } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => <T>{character}</T> };
});
jest.mock('@/components/enemies', () => {
  const { Text: T } = require('react-native');
  return { EnemyAvatar: ({ enemy }: { enemy: string | { name: string } }) => <T>{typeof enemy === 'string' ? enemy : enemy.name}</T> };
});
jest.mock('@/components/weapons', () => {
  const { Text: T } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <T>{weapon.name}</T> };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 44, bottom: 34, left: 0, right: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

const collectText = (node: unknown): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  if (typeof node === 'object' && 'children' in node) return collectText((node as { children?: unknown }).children);
  return '';
};

const makeMockSpotlight = (opts?: { seenIds?: string[] }) => {
  const seen = new Set<string>(opts?.seenIds ?? []);
  const registered = new Set<string>();
  const triggered: { id: string; opts?: TriggerTourOptions }[] = [];
  const ctx: SpotlightContextValue = {
    persisted: { version: 1, seenIds: [...seen], disabledAll: false },
    isActive: false,
    isBlockingActive: false,
    session: null,
    speaker: 'Orange Tabby',
    setSpeaker: jest.fn(),
    autoEnabled: true,
    setAutoEnabled: jest.fn(),
    triggerTour: jest.fn((tourId: string, triggerOpts?: TriggerTourOptions) => {
      if (!triggerOpts?.force && seen.has(tourId)) return false;
      triggered.push({ id: tourId, opts: triggerOpts });
      seen.add(tourId);
      return true;
    }),
    next: jest.fn(),
    back: jest.fn(),
    skip: jest.fn(),
    exitAllTutorials: jest.fn(),
    dismissTransient: jest.fn(),
    setGuidesDisabled: jest.fn(),
    resetAllGuides: jest.fn(),
    markSeen: jest.fn((id: string) => { seen.add(id); }),
    registerTarget: jest.fn(entry => { registered.add(entry.id); }),
    unregisterTarget: jest.fn((id: string) => { registered.delete(id); }),
    hasTarget: (id: string) => registered.has(id),
    notifyTargetActivated: jest.fn(),
    remeasure: jest.fn(),
    registerPortalHost: jest.fn(),
    unregisterPortalHost: jest.fn(),
    activePortalHostId: null,
    tourState: { status: 'idle' } as unknown as SpotlightContextValue['tourState'],
  };
  jest.spyOn(SpotlightContextModule, 'useSpotlightOptional').mockReturnValue(ctx);
  return { ctx, registered, triggered };
};

describe('Auto-Assist Removed After 1-4 & Strengthened Friendly Tailwind', () => {
  it('completely removes auto-assist after 1-4 (including World 3+ on loss streaks)', () => {
    expect(LOSS_STREAK_ASSIST_STEPS).toEqual([]);
    for (const id of ['1-5', '2-1', '2-4', '3-2', '4-2', '5-5']) {
      const lvl = getLevel(id);
      expect(assistStepsFor(lvl, 0)).toEqual([]);
      expect(assistStepsFor(lvl, 5)).toEqual([]);
      expect(assistCapFor(lvl, 5)).toBe(0);
      expect(assistCardsFor(lvl, 60_000, 5)).toBe(0);
      expect(shouldEnableLossStreakNudge(lvl, { consecutiveLosses: { [id]: 6 } })).toBe(false);
    }
    const lvl42 = getLevel('4-2');
    const quietRun = { ...createRun(lvl42, createMaxedSave(), { seed: 4 }), elapsedMs: 60_000, lastMatchAtMs: 0 };
    expect(computeLiveGuidance(quietRun, { seenIntro: true, consecutiveLosses: 5 })).toBeNull();
  });

  it('strengthens Friendly Tailwind to +2 Hearts, +35% time/moves, -25% foe HP (0.75), +25% parry windup', () => {
    expect(FRIENDLY_TAILWIND.extraHearts).toBe(2);
    expect(FRIENDLY_TAILWIND.timerScale).toBe(1.35);
    expect(FRIENDLY_TAILWIND.moveScale).toBe(1.35);
    expect(FRIENDLY_TAILWIND.foeHpScale).toBe(0.75);
    expect(FRIENDLY_TAILWIND.parryWindupScale).toBe(1.25);

    const lvl21 = getLevel('2-1');
    let save: AdventureSave = { ...createSaveBefore('2-1'), consecutiveLosses: { '2-1': 2 } };
    save = setTailwindActive(save, true);
    const relief = resolveRunReliefOptions(lvl21, save);
    expect(relief.tailwindActive).toBe(true);
    expect(relief.foeHpScale).toBe(0.75);
    expect(relief.timerScale).toBe(1.35);
    expect(relief.extraHearts).toBe(2);
    expect(relief.parryWindupScale).toBe(1.25);
  });
});

describe('Visual Heart-Loss Breakdown, Top-Right Hint Diagram, Out-of-Time Respec & Defeat Coaching', () => {
  it('renders visual heart-loss chips sorted by top killer with Uno-Reverse counter tip on DefeatOverlay', () => {
    const lvl = getLevel('2-4');
    const save: AdventureSave = { ...createSaveBefore('2-4'), workshopUnlocked: true, coins: 450, consecutiveLosses: { '2-4': 2 } };
    const base = createRun(lvl, save, { seed: 7 });
    const run: RunState = {
      ...base,
      status: 'lost',
      endReason: 'hearts',
      hearts: 0,
      foeHp: 200,
      foeMaxHp: 1000,
      fightMetrics: {
        ...base.fightMetrics,
        heartLossesBySource: { time_bomb: 2, snare: 1, mistake: 1 },
      } as RunState['fightMetrics'],
    };

    const bd = getHeartLossBreakdown(run);
    expect(bd.entries.map(e => [e.source, e.count])).toEqual([
      ['time_bomb', 2],
      ['snare', 1],
      ['mistake', 1],
    ]);
    expect(bd.topKiller?.tip).toMatch(/3×3 Uno-Reverse blast!/i);

    const onRetryWithTailwind = jest.fn();
    const onCamp = jest.fn();
    const res = applyLevelResult(save, lvl, 0, 0, run);
    const view = render(
      wrap(
        <DefeatOverlay
          level={lvl}
          run={run}
          result={res}
          onRetry={noop}
          onRetryWithTailwind={onRetryWithTailwind}
          onFullBreakdown={noop}
          onCamp={onCamp}
          onMap={noop}
          onToggleTailwind={noop}
        />
      )
    );

    expect(view.getByTestId('defeat-heart-loss-strip')).toBeTruthy();
    expect(view.getByTestId('defeat-loss-chip-time_bomb')).toBeTruthy();
    expect(view.getByTestId('defeat-loss-chip-snare')).toBeTruthy();
    expect(view.getByTestId('defeat-loss-chip-mistake')).toBeTruthy();
    expect(collectText(view.getByTestId('defeat-loss-counter-tip').props)).toMatch(/3×3 Uno-Reverse blast!/i);

    // Unspent Workshop CTA right in footer
    const campCta = view.getByTestId('defeat-power-up-camp');
    fireEvent.press(campCta);
    expect(onCamp).toHaveBeenCalledWith('workshop');

    // Prominent non-stigmatized Retry with Tailwind button
    const allText = collectText(view.toJSON());
    expect(allText).not.toMatch(/Easier mode/i);
    expect(allText).toMatch(/Retry with Tailwind/i);
    fireEvent.press(view.getByTestId('defeat-retry-tailwind'));
    expect(onRetryWithTailwind).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('shows Top-Right Hint visual diagram when dying with free hints after >=15s drought', () => {
    const lvl = getLevel('2-4');
    const save = createSaveBefore('2-4');
    const base = createRun(lvl, save, { seed: 8 });
    const run: RunState = {
      ...base,
      features: new Set([...base.features, 'hints']),
      stats: { ...base.stats, hints: 3 },
      elapsedMs: 28_000,
      lastMatchAtMs: 10_000,
      status: 'lost',
      endReason: 'hearts',
      hearts: 0,
    };
    expect(diedWithUnusedHints(run)).toBe(true);
    const view = render(
      wrap(
        <DefeatOverlay
          level={lvl}
          run={run}
          result={applyLevelResult(save, lvl, 0, 0, run)}
          onRetry={noop}
          onFullBreakdown={noop}
          onCamp={noop}
          onMap={noop}
        />
      )
    );
    expect(view.getByTestId('defeat-hint-diagram')).toBeTruthy();
    expect(collectText(view.toJSON())).toMatch(/3 free Hints in the top right/i);
    view.unmount();
  });

  it('shows 0:00 + unused hearts and Swap in Workshop CTA when out of time with Tough Hide >= 2', () => {
    const lvl = getLevel('2-1');
    const save: AdventureSave = {
      ...createSaveBefore('2-1'),
      workshopUnlocked: true,
      upgrades: { tough_hide: 2 },
    };
    const base = createRun(lvl, save, { seed: 9 });
    const run: RunState = {
      ...base,
      status: 'lost',
      endReason: 'survived',
      timeLeft: 0,
      hearts: 4,
      maxHearts: 5,
    };
    expect(shouldSuggestWorkshopRespec(run, save)).toBe(true);
    const onCamp = jest.fn();
    const view = render(
      wrap(
        <DefeatOverlay
          level={lvl}
          run={run}
          result={applyLevelResult(save, lvl, 0, 0, run)}
          onRetry={noop}
          onFullBreakdown={noop}
          onCamp={onCamp}
          onMap={noop}
        />
      )
    );
    expect(view.getByTestId('defeat-timeout-strip')).toBeTruthy();
    expect(view.getByTestId('defeat-unused-hearts')).toBeTruthy();
    fireEvent.press(view.getByTestId('defeat-respec-workshop'));
    expect(onCamp).toHaveBeenCalledWith('workshop');
    view.unmount();
  });

  it('never lets 0 Evolutions triggered override unspent Workshop coins on 2-1', () => {
    const lvl21 = getLevel('2-1');
    const save21: AdventureSave = {
      ...createSaveBefore('2-1'),
      workshopUnlocked: true,
      coins: 500,
      upgrades: {},
      weaponTuning: {},
      unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID],
      equippedEvolutions: { 'blast-powder': STARTER_EVOLUTION_ID },
    };
    const run21: RunState = {
      ...createRun(lvl21, save21, { seed: 21 }),
      status: 'lost',
      endReason: 'survived',
      timeLeft: 0,
      hearts: 3,
      mistakes: 0,
      evolutionsTriggered: 0,
    };
    const tip = diagnoseResultTip(lvl21, run21, 0, save21);
    expect(tip?.quickAction?.kind).toBe('open_workshop');
    expect(tip?.text).toMatch(/unspent coins|Workshop/i);
    expect(tip?.text).not.toMatch(/Evolution/i);
  });
});

describe('Forced Camp -> Workshop Spotlight Tour + 3-Level Re-Force', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); jest.restoreAllMocks(); });

  it('forces initial Camp tour after 1-3, suppresses for 1-2 levels, re-forces at +3 levels, and stops once any upgrade is bought', () => {
    let save: AdventureSave = {
      ...createSaveBefore('1-4'),
      workshopUnlocked: true,
      coinsUnlocked: true,
      coins: 450,
      upgrades: {},
      weaponTuning: {},
      seenCoachMarks: [],
      plays: { '1-1': 1, '1-2': 1, '1-3': 1 },
    };
    expect(totalWorkshopSpend(save)).toBe(0);
    expect(getForcedCampTourStatus(save)).toEqual({ shouldForce: true, reason: 'initial', coins: 450 });

    // Record initial forced trigger
    save = markCoachMarkSeen(save, campTourCoachKeyFor(save));
    expect(getForcedCampTourStatus(save).shouldForce).toBe(false);

    // 2 levels later without spending -> still quiet
    save = { ...save, clearedLevels: [...(save.clearedLevels ?? []), '1-4', '1-5'], plays: { ...save.plays, '1-4': 1, '1-5': 1 } };
    expect(getForcedCampTourStatus(save).shouldForce).toBe(false);

    // 3rd level later without spending -> RE-FORCE triggers!
    save = { ...save, clearedLevels: [...(save.clearedLevels ?? []), '1-6'], plays: { ...save.plays, '1-6': 1 } };
    expect(getForcedCampTourStatus(save)).toEqual({ shouldForce: true, reason: 'reforce', coins: 450 });

    // Once player buys ANY upgrade -> never forces again!
    const bought = buyUpgrade(save, 'heavy_hitter');
    expect(totalWorkshopSpend(bought)).toBeGreaterThan(0);
    expect(getForcedCampTourStatus(bought).shouldForce).toBe(false);
  });

  it('AdventureMap locks forced spotlight onto map:camp-btn and routes into forced Workshop tour', () => {
    const { triggered } = makeMockSpotlight({ seenIds: ['adv_map_intro'] });
    const save: AdventureSave = {
      ...createSaveBefore('1-4'),
      workshopUnlocked: true,
      coinsUnlocked: true,
      coins: 420,
      upgrades: {},
      weaponTuning: {},
      seenCoachMarks: [],
    };
    const onForcedShown = jest.fn();
    const onOpenCampFromForcedTour = jest.fn();
    const view = render(
      wrap(
        <AdventureMap
          save={save}
          onSelectLevel={noop}
          onOpenCamp={noop}
          onOpenCampFromForcedTour={onOpenCampFromForcedTour}
          onForcedCampTourShown={onForcedShown}
          onOpenGuide={noop}
          onExit={noop}
        />
      )
    );
    act(() => { jest.advanceTimersByTime(400); });
    expect(triggered.map(t => t.id)).toContain('adv_camp_forced_map');
    expect(onForcedShown).toHaveBeenCalledWith(campTourCoachKeyFor(save));

    fireEvent.press(view.getByTestId('map-dock-camp'));
    expect(onOpenCampFromForcedTour).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('Camp forcedWorkshopTour spotlights Workshop tab then Heavy Hitter upgrade button', () => {
    const { triggered } = makeMockSpotlight({ seenIds: ['adv_camp_hub', 'adv_workshop_upgrades'] });
    const save: AdventureSave = {
      ...createSaveBefore('1-4'),
      workshopUnlocked: true,
      coinsUnlocked: true,
      coins: 450,
      upgrades: {},
      weaponTuning: {},
    };
    const view = render(wrap(<Camp save={save} forcedWorkshopTour onChange={noop} onClose={noop} />));
    act(() => { jest.advanceTimersByTime(400); });
    expect(triggered.map(t => t.id)).toContain('adv_camp_forced_hub');

    fireEvent.press(view.getByTestId('camp-tab-workshop'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(triggered.map(t => t.id)).toContain('adv_camp_forced_workshop');
    view.unmount();
  });

  it('LevelResults hides confusing optional Camp button during forced Camp-on-Map handoff', () => {
    const lvl13 = getLevel('1-3');
    const save = { ...createSaveBefore('1-4'), workshopUnlocked: true, coins: 450 };
    const run = { ...createRun(lvl13, save, { seed: 3 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, matches: 5, mistakes: 0 };
    const res = applyLevelResult(save, lvl13, 1, 20, run, { cleared: true });
    const view = render(
      wrap(
        <LevelResults
          level={lvl13}
          run={run}
          stars={1}
          result={res}
          unlocksRevealed
          mapUnlocked
          campUnlocked
          forceCampTourReason="initial"
          nextLevel={getLevel('1-4')}
          nextUnlocked
          onRetry={noop}
          onNext={noop}
          onMap={noop}
          onCamp={noop}
        />
      )
    );
    expect(view.queryByTestId('results-camp')).toBeNull();
    expect(collectText(view.toJSON())).toMatch(/GO TO MAP → VISIT CAMP!/i);
    view.unmount();
  });
});

describe('Drought Hint Callout & You Got Stronger! Positive Feedback', () => {
  it('HintButton renders steady Stuck? drought callout when droughtCallout=true and hides on cooldown', () => {
    const view = render(
      <HintButton testID="run-hint" hints={3} disabled={false} cooldownMs={0} droughtCallout onPress={noop} />
    );
    expect(view.getByTestId('run-hint-drought-callout')).toBeTruthy();
    expect(view.getByText('Stuck?')).toBeTruthy();
    view.unmount();

    const cooling = render(
      <HintButton testID="run-hint" hints={3} disabled cooldownMs={4000} droughtCallout onPress={noop} />
    );
    expect(cooling.queryByTestId('run-hint-drought-callout')).toBeNull();
    cooling.unmount();
  });

  it('Camp displays celebratory You Got Stronger! before->after banner when purchasing Workshop upgrades', () => {
    expect(formatWorkshopPowerUpBanner(getUpgrade('heavy_hitter'), 0, 1).detail).toBe('Match Damage: 6 → 8 (+33%!)');
    expect(formatWorkshopPowerUpBanner(getUpgrade('hourglass'), 0, 1).detail).toMatch(/\+8s/);
    expect(formatTuningPowerUpBanner('Blast Powder', 'Blast Damage', 'dmg', 6, 8).detail).toBe('Blast Powder Blast Damage: +6 → +8!');

    const save: AdventureSave = {
      ...createSaveBefore('1-4'),
      workshopUnlocked: true,
      coinsUnlocked: true,
      coins: 500,
      upgrades: {},
    };
    const onChange = jest.fn();
    const view = render(wrap(<Camp save={save} initialTab="workshop" onChange={onChange} onClose={noop} />));
    fireEvent.press(view.getByTestId('camp-buy-upgrade-heavy_hitter'));
    expect(view.getByTestId('camp-powerup-banner')).toBeTruthy();
    expect(collectText(view.toJSON())).toContain('You Got Stronger!');
    expect(collectText(view.toJSON())).toContain('Match Damage: 6 → 8 (+33%!)');
    expect(onChange).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('LevelResults resolves and renders cheerful Growing Stronger praise badges', () => {
    const lvl = getLevel('2-4');
    const base = createRun(lvl, createSaveBefore('2-4'), { seed: 4 });
    expect(resolveGrowingStrongerBadge({ won: true, practice: false, run: { ...base, trapsDefused: 2 } })?.label).toBe('TRAP REVERSE!');
    expect(resolveGrowingStrongerBadge({ won: true, practice: false, run: { ...base, trapsDefused: 0, mistakes: 0, matches: 5 } })?.label).toBe('100% CLEAN!');
    expect(resolveGrowingStrongerBadge({ won: true, practice: false, run: { ...base, trapsDefused: 0, mistakes: 1, biggestHit: 120 }, prevBestHit: 80 })?.label).toBe('NEW BEST HIT!');
    expect(resolveGrowingStrongerBadge({ won: true, practice: false, run: { ...base, trapsDefused: 0, mistakes: 1, biggestHit: 20 }, newBest: true, prevBestHit: 80 })?.label).toBe('FASTEST CLEAR!');

    const wonRun: RunState = { ...base, status: 'won', endReason: 'defeated', foeHp: 0, trapsDefused: 1, matches: 6, mistakes: 0 };
    const save = createSaveBefore('2-4');
    const view = render(
      wrap(
        <LevelResults
          level={lvl}
          run={wonRun}
          stars={1}
          result={applyLevelResult(save, lvl, 1, 10, wonRun, { cleared: true })}
          unlocksRevealed
          nextLevel={getLevel('2-5')}
          nextUnlocked
          onRetry={noop}
          onNext={noop}
          onMap={noop}
          onCamp={noop}
        />
      )
    );
    expect(view.getByTestId('results-growing-stronger-badge')).toBeTruthy();
    expect(collectText(view.toJSON())).toContain('TRAP REVERSE!');
    view.unmount();
  });

  it('AdventureMap re-forces Camp tour with live coin count 3 levels later when totalWorkshopSpend stays 0', () => {
    jest.useFakeTimers();
    try {
      const { triggered } = makeMockSpotlight({ seenIds: ['adv_map_intro', 'adv_camp_forced_map'] });
      const baseSave: AdventureSave = {
        ...createSaveBefore('1-4'),
        workshopUnlocked: true,
        coinsUnlocked: true,
        coins: 620,
        upgrades: {},
        weaponTuning: {},
        seenCoachMarks: [],
        plays: { '1-1': 1, '1-2': 1, '1-3': 1 },
      };
      const marked = markCoachMarkSeen(baseSave, campTourCoachKeyFor(baseSave));
      const threeLater: AdventureSave = {
        ...marked,
        clearedLevels: [...(marked.clearedLevels ?? []), '1-4', '1-5', '1-6'],
        plays: { ...marked.plays, '1-4': 1, '1-5': 1, '1-6': 1 },
      };
      const view = render(
        wrap(
          <AdventureMap
            save={threeLater}
            onSelectLevel={noop}
            onOpenCamp={noop}
            onOpenCampFromForcedTour={noop}
            onForcedCampTourShown={noop}
            onOpenGuide={noop}
            onExit={noop}
          />
        )
      );
      act(() => { jest.advanceTimersByTime(400); });
      const reforceCall = triggered.find(t => t.id === 'adv_camp_forced_reforce');
      expect(reforceCall).toBeTruthy();
      expect(String(reforceCall?.opts?.bodyOverride ?? '')).toMatch(/620 coins.*Camp/i);
      view.unmount();
    } finally {
      act(() => { jest.clearAllTimers(); });
      jest.useRealTimers();
      jest.restoreAllMocks();
    }
  });

  it('useCombatSpotlights triggers combat_hints at 10s quiet on Hints debut stage (2-3)', () => {
    const { triggered } = makeMockSpotlight({ seenIds: ['combat_snare_card', 'combat_marked_cards', 'combat_pinata_card'] });
    const lvl23 = { ...getLevel('2-3'), introduces: 'hints' };
    const save = createSaveBefore('2-3');
    const baseRun = createRun(lvl23, save, { seed: 23 });
    const run: RunState = {
      ...baseRun,
      board: baseRun.board.map(c => ({ ...c, snare: undefined, marked: undefined, bounty: undefined })),
      features: new Set([...baseRun.features, 'hints']),
      stats: { ...baseRun.stats, hints: 3 },
      matches: 0,
    };
    const mockAnchors: Anchors = {
      rootRef: () => {},
      ref: () => () => {},
      rect: () => ({ x: 20, y: 20, w: 60, h: 32 }),
      measure: () => {},
      bump: () => {},
      onBump: () => () => {},
    };
    const stageOriginRef = { current: null };
    const Harness: React.FC<{ quietMs: number }> = ({ quietMs }) => {
      useCombatSpotlights({
        run,
        level: lvl23,
        anchors: mockAnchors,
        stageOriginRef,
        isCoop: false,
        practice: false,
        ended: false,
        opening: false,
        fxBusy: false,
        blockedByModal: false,
        showPassivesHud: false,
        quietMs,
      });
      return null;
    };

    const view = render(<Harness quietMs={5_000} />);
    expect(triggered.map(t => t.id)).not.toContain('combat_hints');
    view.rerender(<Harness quietMs={10_500} />);
    expect(triggered.map(t => t.id)).toContain('combat_hints');
    view.unmount();
  });

  it('ensure CAMP_TOUR_MIN_COINS threshold matches 200', () => {
    expect(CAMP_TOUR_MIN_COINS).toBe(200);
    const emptySave: AdventureSave = { ...createNewSave(), workshopUnlocked: true, coins: 199 };
    expect(getForcedCampTourStatus(emptySave).shouldForce).toBe(false);
    const dummyCard: Card = { id: 'c1', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false };
    expect(dummyCard.id).toBe('c1');
  });
});
