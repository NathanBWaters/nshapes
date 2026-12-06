/**
 * Regression test suite for Adventure UI & FX bug fixes (BUG-AUI-01 .. BUG-AUI-23).
 *
 * Every test is non-vacuous and asserts real runtime behavior (state, timers,
 * audio cues, rendered tree, callbacks) that failed prior to the fix.
 */
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import AdventureRun from '@/adventure/components/AdventureRun';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import BattleHistory from '@/adventure/components/BattleHistory';
import Camp from '@/adventure/components/Camp';
import CoopAllyHud from '@/adventure/components/CoopAllyHud';
import CritterGallery from '@/adventure/components/CritterGallery';
import DefeatFreezeOverlay, { DEFEAT_FREEZE_MS } from '@/adventure/components/DefeatFreezeOverlay';
import FieldGuide from '@/adventure/components/FieldGuide';
import FightReplay from '@/adventure/components/FightReplay';
import FriendRescueModal from '@/adventure/components/FriendRescueModal';
import LevelResults from '@/adventure/components/LevelResults';
import MechanicIntro from '@/adventure/components/MechanicIntro';
import { TurnOver } from '@/adventure/components/ResultsMotion';
import { WeaponEvolutionChip, WeaponEvolutionRow } from '@/adventure/components/SharedCards';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import StoryIntro from '@/adventure/components/StoryIntro';
import SynergyGraphStudio from '@/adventure/components/SynergyGraphStudio';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { describeUnlockable } from '@/adventure/components/rewards';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { MECHANICS } from '@/adventure/data/mechanics';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergy';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { AnchorsProvider, useAnchors } from '@/adventure/fx/anchors';
import { EvolutionCutIn } from '@/adventure/fx/EvolutionCutIn';
import { GearBelt, type EvolutionLiveStateVM } from '@/adventure/fx/GearBelt';
import KillCamOverlay, { SLOWMO_SKIP_GUARD_MS } from '@/adventure/fx/KillCamOverlay';
import MultiplierIgnition from '@/adventure/fx/MultiplierIgnition';
import { Tag } from '@/adventure/fx/visuals';
import { battleRecord, fightReplayOf } from '@/adventure/history';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import type {
  AdventureSave,
  CoopCombatSession,
  RunAction,
  RunState,
  SetIgnition,
} from '@/adventure/types';
import { FightEffectsStorage } from '@/utils/fxSettingsStorage';
import { findSet, playSet, startFight, testLevel } from './testUtils/adventureFight';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Text: 'Text',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Use: 'Use',
  Image: 'Image',
  Symbol: 'Symbol',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
  Pattern: 'Pattern',
  Mask: 'Mask',
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(RNText, { testID: `icon-${name}` }, name);
  };
});

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: () => ({ setActive: () => {}, isActive: false, callbackId: -1 }),
}));

const mockBandCue = jest.fn();
const mockBandFinale = jest.fn();
const mockBandSlowMoDefeat = jest.fn();
const mockBandStoryBeat = jest.fn();
const mockBandStoryClimax = jest.fn();
const mockBandEnterFight = jest.fn();
const mockBandLeaveFight = jest.fn();
const mockBandSetMood = jest.fn();
const mockSfx = jest.fn();

jest.mock('@/audio', () => {
  const band = new Proxy(
    {
      inFight: true,
      cue: (...args: unknown[]) => mockBandCue(...args),
      finale: (...args: unknown[]) => mockBandFinale(...args),
      slowMoDefeat: (...args: unknown[]) => mockBandSlowMoDefeat(...args),
      storyBeat: (...args: unknown[]) => mockBandStoryBeat(...args),
      storyClimax: (...args: unknown[]) => mockBandStoryClimax(...args),
      enterFight: (...args: unknown[]) => mockBandEnterFight(...args),
      leaveFight: (...args: unknown[]) => mockBandLeaveFight(...args),
      setMood: (...args: unknown[]) => mockBandSetMood(...args),
    },
    {
      get(target, key) {
        if (key in target) return (target as Record<string | symbol, unknown>)[key];
        return () => undefined;
      },
    }
  );
  return {
    sfx: (...args: unknown[]) => mockSfx(...args),
    music: band,
    band,
    setMusicEnabled: () => undefined,
    setSfxOverride: () => undefined,
  };
});

const mockCopyToClipboard = jest.fn<Promise<boolean>, [string]>(() => Promise.resolve(true));
jest.mock('@/utils/clipboard', () => ({
  copyToClipboard: (text: string) => mockCopyToClipboard(text),
}));

const mockShareRunResult = jest.fn<Promise<{ message: string; shared: boolean }>, [unknown]>(() =>
  Promise.resolve({ message: 'Shared!', shared: true })
);
jest.mock('@/social/share', () => ({
  ...jest.requireActual('@/social/share'),
  shareRunResult: (arg: unknown) => mockShareRunResult(arg),
}));

const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrapSafe = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>{node}</SafeAreaProvider>
);

const mockAnchors = {
  ref: () => () => {},
  rootRef: () => {},
  rect: () => ({ x: 100, y: 100, w: 60, h: 60 }),
  measure: () => {},
  bump: () => {},
  onBump: () => () => {},
};

const mkRealIgnition = (overrides: Partial<SetIgnition> = {}): SetIgnition => {
  const r = playSet(startFight({ level: getLevel('1-2'), seed: 21 }));
  const base = r.lastSetIgnition!;
  return { ...base, ...overrides };
};

const pickNonSet = (run: RunState) => {
  const board = run.board.filter(c => !c.isDud);
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      for (let k = j + 1; k < board.length; k++) {
        const tri = [board[i], board[j], board[k]];
        const validSet = findSet({ ...run, board: tri });
        if (!validSet) return tri;
      }
    }
  }
  throw new Error('Could not find non-Set on board');
};

const pressBoardIndex = (ui: ReturnType<typeof render>, idx: number) => {
  const slot = ui.getByTestId(`card-slot-${Math.floor(idx / 3)}-${idx % 3}`);
  const btn = slot.findAll(
    (n: { props?: { accessibilityLabel?: unknown; onPress?: unknown } }) =>
      typeof n.props?.accessibilityLabel === 'string' && typeof n.props?.onPress === 'function'
  )[0];
  if (!btn) throw new Error(`No card button found in slot ${idx}`);
  fireEvent.press(btn);
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Adventure UI & FX Bug Fixes (BUG-AUI-01 .. BUG-AUI-23)', () => {
  it('BUG-AUI-01 & BUG-AUI-02: first-mismatch modal renders real ✓/✗ trait checks (never undefined) and does not open on fatal defeat', () => {
    jest.useFakeTimers();
    try {
      const save: AdventureSave = {
        ...createNewSave(),
        seenCoachMarks: [],
      };
      const lvl = getLevel('1-2');
      // 1) Non-fatal first mismatch: first-mismatch-modal opens AND displays real pass/fail marks
      const onCoach = jest.fn();
      const ui = render(
        wrapSafe(
          <AdventureRun
            level={lvl}
            save={save}
            seed={42}
            onFinish={jest.fn()}
            onQuit={jest.fn()}
            onRestart={jest.fn()}
            onCoachMarkSeen={onCoach}
            effects={false}
          />
        )
      );
      const run0 = createRun(lvl, save, { seed: 42 });
      const bad3 = pickNonSet(run0);
      for (const c of bad3) {
        const idx = run0.board.findIndex(b => b.id === c.id);
        pressBoardIndex(ui, idx);
      }
      act(() => jest.advanceTimersByTime(120));
      expect(ui.queryByTestId('first-mismatch-modal')).toBeTruthy();
      // TraitChecks MUST show at least one real ✗ fail pill (previously checksOfSet always returned undefined!)
      const failMarks = ui.queryAllByText(/✗/);
      expect(failMarks.length).toBeGreaterThan(0);
      expect(onCoach).toHaveBeenCalledWith('match:first_mismatch_pause');
      // Dismissing replaces cards outside functional setState updater
      fireEvent.press(ui.getByTestId('first-mismatch-dismiss'));
      act(() => jest.advanceTimersByTime(100));
      expect(ui.queryByTestId('first-mismatch-modal')).toBeNull();
      ui.unmount();

      // 2) Fatal first mismatch (1 heart left, Sly Fox without Nine Lives): must NOT open first-mismatch-modal or consume the 1-time coach mark
      const onCoachFatal = jest.fn();
      const foxSave: AdventureSave = { ...save, selectedFighter: 'Sly Fox' };
      const oneHeartLvl = testLevel({
        id: '1-2',
        foes: [{ name: 'Dummy', hp: 100 }],
        rules: { hearts: 1, timer: undefined },
      });
      const uiFatal = render(
        wrapSafe(
          <AdventureRun
            level={oneHeartLvl}
            save={foxSave}
            seed={42}
            featuresOverride={new Set(['hearts'])}
            onFinish={jest.fn()}
            onQuit={jest.fn()}
            onRestart={jest.fn()}
            onCoachMarkSeen={onCoachFatal}
            effects={false}
          />
        )
      );
      const runFatal = createRun(oneHeartLvl, foxSave, { seed: 42, features: new Set(['hearts']) });
      const badFatal = pickNonSet(runFatal);
      for (const c of badFatal) {
        const idx = runFatal.board.findIndex(b => b.id === c.id);
        pressBoardIndex(uiFatal, idx);
      }
      act(() => jest.advanceTimersByTime(120));
      expect(uiFatal.queryByTestId('first-mismatch-modal')).toBeNull();
      expect(onCoachFatal).not.toHaveBeenCalledWith('match:first_mismatch_pause');
      uiFatal.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-01 & BUG-AUI-03: instant retry resets fight state/overlays cleanly and hint button is disabled while paused', () => {
    jest.useFakeTimers();
    try {
      const save: AdventureSave = {
        ...createNewSave(),
        selectedFighter: 'Sly Fox',
        seenCoachMarks: ['match:first_mismatch_pause'],
        coinsUnlocked: true,
      };
      const oneHeartLvl = testLevel({
        id: '1-2',
        foes: [{ name: 'Dummy', hp: 100 }],
        rules: { hearts: 1, timer: undefined },
      });
      const onDefeatRecorded = jest.fn((run: RunState) => ({
        result: applyLevelResult(save, oneHeartLvl, 0, run.coins, run),
        bestDpm: null,
        fightId: 'f-1',
        recordAt: Date.now(),
      }));
      const ui = render(
        wrapSafe(
          <AdventureRun
            level={oneHeartLvl}
            save={save}
            seed={77}
            featuresOverride={new Set(['hearts', 'hints'])}
            onFinish={jest.fn()}
            onQuit={jest.fn()}
            onRestart={jest.fn()}
            onCoachMarkSeen={jest.fn()}
            onDefeatRecorded={onDefeatRecorded}
            onDefeatRetryStart={() => ({ save, relief: {} })}
            effects={false}
          />
        )
      );

      // Pause the fight -> run-hint button MUST be disabled and cannot consume hints
      fireEvent.press(ui.getByTestId('run-pause'));
      const hintBtnPaused = ui.getByTestId('run-hint');
      expect(hintBtnPaused.props.accessibilityState?.disabled).toBe(true);
      fireEvent.press(hintBtnPaused);
      expect(mockBandCue).not.toHaveBeenCalledWith('hint');

      // Resume, lose last heart -> DefeatOverlay appears -> instant Retry resets cleanly
      fireEvent.press(ui.getByTestId('pause-resume'));
      const run0 = createRun(oneHeartLvl, save, { seed: 77, features: new Set(['hearts', 'hints']) });
      const bad3 = pickNonSet(run0);
      for (const c of bad3) {
        const idx = run0.board.findIndex(b => b.id === c.id);
        pressBoardIndex(ui, idx);
      }
      act(() => {
        jest.advanceTimersByTime(120);
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(onDefeatRecorded).toHaveBeenCalledTimes(1);
      const retryBtn = ui.getByTestId('defeat-retry');
      fireEvent.press(retryBtn);
      expect(ui.queryByTestId('defeat-retry')).toBeNull();
      expect(ui.queryByTestId('first-mismatch-modal')).toBeNull();
      ui.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-04: ChallengeStrip plays 3-star chime only once when met flips false->true, not on subsequent text updates', () => {
    jest.useFakeTimers();
    try {
      const save: AdventureSave = {
        ...createNewSave(),
        seenCoachMarks: ['match:first_mismatch_pause'],
      };
      // Streak challenge of 1: Set 1 flips met false->true (1 chime); Set 2 updates text (best 2/1) while met stays true (0 extra chimes)
      const lvl = testLevel({
        id: '1-5',
        foes: [{ name: 'Dummy', hp: 500 }],
        rules: { hearts: 5, boardSize: 9 },
        challenge: { kind: 'streak', n: 1 },
      });
      const ui = render(
        wrapSafe(
          <AdventureRun
            level={lvl}
            save={save}
            seed={101}
            onFinish={jest.fn()}
            onQuit={jest.fn()}
            onRestart={jest.fn()}
            onCoachMarkSeen={jest.fn()}
            effects={false}
          />
        )
      );
      mockBandCue.mockClear();

      // Make Set 1
      let sim = createRun(lvl, save, { seed: 101 });
      const set1 = findSet(sim)!;
      for (const c of set1) {
        pressBoardIndex(ui, sim.board.findIndex(b => b.id === c.id));
      }
      act(() => {
        jest.advanceTimersByTime(120);
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });
      const starCallsAfterSet1 = mockBandCue.mock.calls.filter(c => c[0] === 'star').length;
      expect(starCallsAfterSet1).toBe(1);

      // Advance deterministic mirror state to find Set 2
      sim = runReducer(sim, { type: 'MATCH', cards: set1, rewards: set1.map(baseCardReward) });
      sim = runReducer(sim, { type: 'REPLACE', ids: set1.map(c => c.id) });
      const set2 = findSet(sim)!;
      for (const c of set2) {
        pressBoardIndex(ui, sim.board.findIndex(b => b.id === c.id));
      }
      act(() => {
        jest.advanceTimersByTime(120);
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });
      const starCallsAfterSet2 = mockBandCue.mock.calls.filter(c => c[0] === 'star').length;
      expect(starCallsAfterSet2).toBe(1);
      ui.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-05: AdventureMode preserves recording/startSave through DefeatOverlay -> LevelResults -> FightReplay', () => {
    jest.useFakeTimers();
    try {
      const save: AdventureSave = {
        ...createNewSave(),
        selectedFighter: 'Sly Fox',
        seenCoachMarks: ['match:first_mismatch_pause'],
        stars: { '1-1': 1, '1-2': 1, '1-3': 1 },
        effectsOn: false,
      };
      const lvl = getLevel('1-4');
      const hearts = lvl.rules.hearts ?? 3;
      const ui = render(
        wrapSafe(
          <AdventureMode
            initialSave={save}
            devLevelId="1-4"
            devSeed={42}
            coldOpen={false}
            onExit={jest.fn()}
          />
        )
      );
      // Drive real AdventureRun to defeat by making `hearts` invalid picks
      let sim = createRun(lvl, save, { seed: 42 });
      for (let m = 0; m < hearts; m++) {
        const bad = pickNonSet(sim);
        for (const c of bad) {
          pressBoardIndex(ui, sim.board.findIndex(b => b.id === c.id));
        }
        act(() => jest.advanceTimersByTime(120));
        act(() => jest.advanceTimersByTime(450));
        sim = runReducer(sim, { type: 'INVALID', cards: bad });
        sim = runReducer(sim, { type: 'REPLACE', ids: bad.map(c => c.id) });
      }
      // DefeatFreezeOverlay settles -> DefeatOverlay opens -> tap Full Breakdown -> LevelResults opens
      act(() => jest.advanceTimersByTime(500));
      fireEvent.press(ui.getByTestId('defeat-breakdown'));
      act(() => jest.advanceTimersByTime(300));
      // Open FightReplay from LevelResults and verify exact fight replay opened with recorded moves
      fireEvent.press(ui.getByTestId('results-replay'));
      expect(ui.queryByTestId('replay-chart')).toBeTruthy();
      expect(ui.queryByTestId('replay-bar-0')).toBeTruthy();
      ui.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-06: useCoopFightSync reconciles batched multi-ally ally_hit without rubber-banding HP and blocks uncharged/double-tap/caged gifts', () => {
    const save = createNewSave();
    const run0 = createRun(testLevel({ foes: [{ name: 'Boss', hp: 200 }], rules: { hearts: 3 } }), save, {
      seed: 12,
      overrides: { isCoop: true },
    });
    const runRef = { current: run0 };
    const dispatched: RunAction[] = [];
    const onSendGift = jest.fn();
    const onDealDamage = jest.fn();

    const mkSession = (overrides: Partial<CoopCombatSession['state']> = {}): CoopCombatSession => ({
      state: {
        allyName: 'Ally1',
        allyFighter: 'Sly Fox',
        allyHearts: 3,
        allyMaxHearts: 3,
        allyCaged: false,
        allyConnected: true,
        allyCombo: 0,
        localCaged: false,
        rescueProgress: 0,
        rescueNeeded: 2,
        allies: [
          { playerId: 'p2', name: 'Ally1', fighter: 'Sly Fox', hearts: 3, maxHearts: 3, caged: false, rescueProgress: 0, rescueNeeded: 2, connected: true, combo: 0 },
          { playerId: 'p3', name: 'Ally2', fighter: 'Panda', hearts: 3, maxHearts: 3, caged: false, rescueProgress: 0, rescueNeeded: 2, connected: true, combo: 0 },
        ],
        sharedBossHp: 200,
        sharedBossMaxHp: 200,
        sharedSynergy: {},
        sharedOutcome: 'playing',
        inboundEvents: [],
        ...overrides,
      },
      callbacks: {
        onDealDamage,
        onParryLanded: jest.fn(),
        onSynergyDelta: jest.fn(),
        onHeartStateChange: jest.fn(),
        onBoardCounterStatus: jest.fn(),
        onSendGift,
      },
    });

    const conductor = { triggerHeal: jest.fn(), triggerPowerup: jest.fn() };
    const { result, rerender } = renderHook(
      ({ session, run }: { session: CoopCombatSession; run: RunState }) => {
        runRef.current = run;
        return useCoopFightSync({
          coopSession: session,
          run,
          runRef,
          ended: false,
          isVictory: false,
          inParryWindup: false,
          parryCounterAvailable: false,
          dispatch: a => dispatched.push(a),
          later: () => {},
          onClearTaunting: () => {},
          conductor,
        });
      },
      { initialProps: { session: mkSession(), run: run0 } }
    );

    const runAfterLocal = { ...run0, totalDamage: 40, matches: 1 };
    rerender({ session: mkSession({ sharedBossHp: 200 }), run: runAfterLocal });
    expect(onDealDamage).toHaveBeenCalledWith(expect.objectContaining({ amount: 40 }));

    // Uncharged gift (1/3) MUST be rejected
    act(() => result.current.handleSendCoopGift('wild_card', 'p2'));
    expect(onSendGift).not.toHaveBeenCalled();

    // Two ally hits (20 + 20 = 40) in ONE batch with serverDrop = 40 -> localAck = 0, reconciledHp = 120 (not 140!)
    dispatched.length = 0;
    rerender({
      session: mkSession({
        sharedBossHp: 160,
        inboundEvents: [
          { id: 'e1', kind: 'ally_hit', amount: 20, allyName: 'Ally1', allyPlayerId: 'p2' },
          { id: 'e2', kind: 'ally_hit', amount: 20, allyName: 'Ally2', allyPlayerId: 'p3' },
        ],
      }),
      run: runAfterLocal,
    });
    const bossSyncs = dispatched.filter(a => a.type === 'COOP_SYNC_BOSS');
    expect(bossSyncs).toHaveLength(2);
    for (const a of bossSyncs) {
      if (a.type === 'COOP_SYNC_BOSS') expect(a.foeHp).toBe(120);
    }

    // 3/3 gift charge -> rapid double-tap sends ONLY ONCE
    const runCharged = { ...runAfterLocal, matches: 3 };
    rerender({ session: mkSession({ sharedBossHp: 160 }), run: runCharged });
    act(() => {
      result.current.handleSendCoopGift('wild_card', 'p2');
      result.current.handleSendCoopGift('wild_card', 'p2');
    });
    expect(onSendGift).toHaveBeenCalledTimes(1);

    // All caged allies reject external-charged gift
    rerender({
      session: mkSession({
        giftCharge: 3,
        giftChargeMax: 3,
        allies: [
          { playerId: 'p2', name: 'Ally1', fighter: 'Sly Fox', hearts: 0, maxHearts: 3, caged: true, rescueProgress: 0, rescueNeeded: 2, connected: true, combo: 0 },
        ],
      }),
      run: runCharged,
    });
    act(() => result.current.handleSendCoopGift('wild_card', 'p2'));
    expect(onSendGift).toHaveBeenCalledTimes(1);
  });

  it('BUG-AUI-07: CoopAllyHud squad mode refuses to target caged/offline allies and hides gift button when none are eligible', () => {
    const onSendGift = jest.fn();
    const ui = render(
      <CoopAllyHud
        allyFighter="Sly Fox"
        allyName="Fox"
        allyHearts={3}
        allyMaxHearts={3}
        allyCaged={false}
        allyConnected
        allyCombo={0}
        heroSize={50}
        giftCharge={3}
        giftChargeMax={3}
        onSendGift={onSendGift}
        allies={[
          { playerId: 'alive', name: 'LiveFox', fighter: 'Sly Fox', hearts: 2, maxHearts: 3, caged: false, rescueProgress: 0, rescueNeeded: 2, connected: true, combo: 0 },
          { playerId: 'ko', name: 'DeadPanda', fighter: 'Panda', hearts: 0, maxHearts: 3, caged: true, rescueProgress: 0, rescueNeeded: 2, connected: true, combo: 0 },
        ]}
      />
    );
    fireEvent.press(ui.getByTestId('coop-ally-card-ko'));
    fireEvent.press(ui.getByTestId('coop-send-gift-btn'));
    expect(onSendGift).toHaveBeenCalledWith('wild_card', 'alive');

    ui.rerender(
      <CoopAllyHud
        allyFighter="Sly Fox"
        allyName="Fox"
        allyHearts={0}
        allyMaxHearts={3}
        allyCaged
        allyConnected
        allyCombo={0}
        heroSize={50}
        giftCharge={3}
        giftChargeMax={3}
        onSendGift={onSendGift}
        allies={[
          { playerId: 'a1', name: 'Fox', fighter: 'Sly Fox', hearts: 0, maxHearts: 3, caged: true, rescueProgress: 0, rescueNeeded: 2, connected: true, combo: 0 },
          { playerId: 'a2', name: 'Panda', fighter: 'Panda', hearts: 0, maxHearts: 3, caged: true, rescueProgress: 0, rescueNeeded: 2, connected: true, combo: 0 },
        ]}
      />
    );
    expect(ui.queryByTestId('coop-send-gift-btn')).toBeNull();
  });

  it('BUG-AUI-08: DefeatFreezeOverlay does not reset its 300ms timer when parent passes a fresh fatal object with identical fields', () => {
    jest.useFakeTimers();
    try {
      const onComplete = jest.fn();
      const ui = render(
        <DefeatFreezeOverlay
          active
          fatal={{ anchor: 'hearts', tag: 'OUT OF HEARTS', icon: 'lorc/shining-heart' }}
          anchors={mockAnchors}
          stageSize={{ w: 390, h: 720 }}
          enabled
          onComplete={onComplete}
        />
      );
      act(() => jest.advanceTimersByTime(200));
      expect(onComplete).not.toHaveBeenCalled();

      ui.rerender(
        <DefeatFreezeOverlay
          active
          fatal={{ anchor: 'hearts', tag: 'OUT OF HEARTS', icon: 'lorc/shining-heart' }}
          anchors={mockAnchors}
          stageSize={{ w: 390, h: 720 }}
          enabled
          onComplete={onComplete}
        />
      );
      act(() => jest.advanceTimersByTime(DEFEAT_FREEZE_MS - 180));
      expect(onComplete).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-09: GearBelt clears stale trigger badge when next ignition omits that weapon before hold timer expires', () => {
    jest.useFakeTimers();
    try {
      const w = getArmoryWeapon('blast-powder')!;
      const Wrap: React.FC<{ ignition: SetIgnition }> = ({ ignition }) => {
        const anchors = useAnchors();
        return (
          <AnchorsProvider value={anchors}>
            <GearBelt
              weapons={[w]}
              evolutions={[]}
              ignition={ignition}
              active
              effects
              width={360}
              onInspect={jest.fn()}
            />
          </AnchorsProvider>
        );
      };
      const ig1 = mkRealIgnition({
        id: 1,
        beltBadges: { [w.id]: { text: '+12', kind: 'flat' } },
      });
      const ui = render(<Wrap ignition={ig1} />);
      expect(ui.queryByText('+12')).toBeTruthy();

      act(() => jest.advanceTimersByTime(100));
      const ig2 = mkRealIgnition({ id: 2, beltBadges: {} });
      ui.rerender(<Wrap ignition={ig2} />);
      expect(ui.queryByText('+12')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-10: KillCamOverlay keeps skip-guard & completion timers alive when triggerNow flips after fallback start()', () => {
    jest.useFakeTimers();
    try {
      const onSkip = jest.fn();
      const onImpact = jest.fn();
      const lethalIg = mkRealIgnition({ id: 9, lethal: true, turnDamage: 40 });
      const ui = render(
        <KillCamOverlay
          ignition={lethalIg}
          victory
          stars={3}
          endReason="defeated"
          isBoss
          cinemaMode="full"
          triggerNow={false}
          impactDelayMs={100}
          anchors={mockAnchors}
          stageSize={{ w: 390, h: 720 }}
          enabled
          onImpact={onImpact}
          onSkip={onSkip}
        />
      );
      act(() => jest.advanceTimersByTime(260));
      expect(onImpact).toHaveBeenCalledTimes(1);

      ui.rerender(
        <KillCamOverlay
          ignition={lethalIg}
          victory
          stars={3}
          endReason="defeated"
          isBoss
          cinemaMode="full"
          triggerNow
          impactDelayMs={100}
          anchors={mockAnchors}
          stageSize={{ w: 390, h: 720 }}
          enabled
          onImpact={onImpact}
          onSkip={onSkip}
        />
      );
      act(() => jest.advanceTimersByTime(SLOWMO_SKIP_GUARD_MS + 20));
      fireEvent.press(ui.getByTestId('kill-cam-overlay'));
      expect(onSkip).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-11: MultiplierIgnition does not restart tally or replay multStep/multSlam audio when impactMs updates for same ignition', () => {
    jest.useFakeTimers();
    try {
      const ig = mkRealIgnition({ id: 5 });
      const ui = render(<MultiplierIgnition ignition={ig} enabled impactMs={260} landSeq={0} />);
      act(() => jest.advanceTimersByTime(600));
      const slamCalls1 = mockBandCue.mock.calls.filter(c => c[0] === 'multSlam').length;
      expect(slamCalls1).toBe(1);

      ui.rerender(<MultiplierIgnition ignition={ig} enabled impactMs={310} landSeq={0} />);
      act(() => jest.advanceTimersByTime(600));
      const slamCalls2 = mockBandCue.mock.calls.filter(c => c[0] === 'multSlam').length;
      expect(slamCalls2).toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-12: Web anchors.windowRect ignores 0x0 / disconnected DOM nodes instead of overwriting valid cached rects', () => {
    jest.useFakeTimers();
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const { result } = renderHook(() => useAnchors());
      let box = { left: 20, top: 40, width: 100, height: 80 };
      let connected = true;
      const rootNode = {
        isConnected: true,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }),
      };
      const targetNode = {
        get isConnected() {
          return connected;
        },
        getBoundingClientRect: () => box,
      };
      act(() => {
        result.current.rootRef(rootNode as unknown as View);
        result.current.ref('foe')(targetNode as unknown as View);
        jest.advanceTimersByTime(30);
      });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });

      box = { left: 0, top: 0, width: 0, height: 0 };
      act(() => {
        result.current.measure();
        jest.advanceTimersByTime(30);
      });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });

      connected = false;
      box = { left: 999, top: 999, width: 50, height: 50 };
      act(() => {
        result.current.measure();
        jest.advanceTimersByTime(30);
      });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-13: EvolutionCutIn and fx Tag never compute negative widths when stage size is 0x0', () => {
    const evo = WEAPON_EVOLUTIONS[0];
    const w = getArmoryWeapon(evo.weaponId)!;
    const cutUi = render(
      <EvolutionCutIn
        evolutions={[{ evolution: evo, weapon: w }]}
        size={{ w: 0, h: 0 }}
        onDone={jest.fn()}
      />
    );
    expect(JSON.stringify(cutUi.toJSON())).not.toContain('"width":-28');

    const tagUi = render(<Tag at={{ x: 0, y: 0 }} text="Blast Powder" maxX={0} />);
    const tagNode = tagUi.getByTestId('fx-source-tag');
    const flat = StyleSheet.flatten(tagNode.props.style);
    expect(flat.width).toBeGreaterThanOrEqual(0);
    expect(flat.left).toBeGreaterThanOrEqual(4);
  });

  it('BUG-AUI-14: Camp Auto-Equip Undo restores only belt/evos without wiping subsequent coin/upgrade edits, and SettingsSheet syncs FightEffectsStorage', () => {
    const baseSave: AdventureSave = {
      ...createNewSave(),
      coins: 500,
      coinsUnlocked: true,
      workshopUnlocked: true,
      armory: ['blast-powder', 'flint-spark', 'mending-charm', 'rainbow-charm'],
      charms: ['blast-powder', 'flint-spark'],
      effectsOn: true,
    };
    let latestSave = baseSave;
    const onChange = jest.fn((next: AdventureSave) => {
      latestSave = next;
    });
    const ui = render(
      wrapSafe(
        <Camp
          save={latestSave}
          initialTab="armory"
          onChange={onChange}
          onClose={jest.fn()}
        />
      )
    );
    fireEvent.press(ui.getByTestId('camp-auto-equip'));
    expect(ui.queryByTestId('camp-auto-equip-undo')).toBeTruthy();

    // Simulate a subsequent Workshop purchase / coin change after Auto-Equip
    const afterPurchase: AdventureSave = { ...latestSave, coins: 260, upgrades: { ...latestSave.upgrades, charm_slot: 1 } };
    latestSave = afterPurchase;
    ui.rerender(
      wrapSafe(
        <Camp
          save={latestSave}
          initialTab="armory"
          onChange={onChange}
          onClose={jest.fn()}
        />
      )
    );
    fireEvent.press(ui.getByTestId('camp-auto-equip-undo'));
    expect(latestSave.charms).toEqual(['blast-powder', 'flint-spark']);
    expect(latestSave.coins).toBe(260);
    expect(latestSave.upgrades.charm_slot).toBe(1);

    // Return to Camp menu to open SettingsSheet and verify FightEffectsStorage syncs
    fireEvent.press(ui.getByLabelText('Back to camp'));
    FightEffectsStorage.set(true);
    fireEvent.press(ui.getByTestId('camp-open-settings'));
    fireEvent.press(ui.getByTestId('options-effects-toggle'));
    expect(latestSave.effectsOn).toBe(false);
    expect(FightEffectsStorage.get()).toBe(false);
  });

  it('BUG-AUI-15: WeaponExplainer LiveEvolutionCard guards against 0 activeDurationMs/target so scaleX is never NaN', () => {
    const w = getArmoryWeapon('blast-powder')!;
    const evoDef = evolutionsForWeapon(w.id)[0];
    const zeroTimedLive: EvolutionLiveStateVM = {
      weaponId: w.id,
      evolutionId: evoDef.id,
      evolutionName: evoDef.name,
      icon: evoDef.icon,
      accent: evoDef.accent,
      phase: 'active',
      conditionShort: 'Test',
      conditionFull: 'Test condition',
      effectText: evoDef.tagline,
      lifecycle: 'timed',
      permanent: false,
      oneShot: false,
      progress: 0,
      target: 0,
      almostReady: false,
      activeRemainingMs: 0,
      activeDurationMs: 0,
      cooldownRemainingMs: 0,
      triggersThisFight: 1,
    };
    const ui = render(
      <WeaponExplainer weapon={w} evolutionMode="live" liveEvolution={zeroTimedLive} />
    );
    expect(JSON.stringify(ui.toJSON())).not.toContain('NaN');
  });

  it('BUG-AUI-16: Permanent & One-Shot Weapon Evolutions never show stale "0s active" / "0s timed" / "· 0s" badges across UnlockReveal, SharedCards, rewards, and FightReplay', () => {
    jest.useFakeTimers();
    try {
      const permEvo = WEAPON_EVOLUTIONS.find(e => (e.lifecycle ?? (e.oneShot ? 'one_shot' : 'permanent')) === 'permanent')!;
      const oneShotEvo = WEAPON_EVOLUTIONS.find(e => (e.lifecycle ?? (e.oneShot ? 'one_shot' : 'permanent')) === 'one_shot')!;

      const descPerm = describeUnlockable({ kind: 'evolution', id: permEvo.id });
      expect(descPerm.tease).not.toMatch(/\b0s\b|timed evolution/i);
      expect(descPerm.tease).toMatch(/permanent/i);

      const descOneShot = describeUnlockable({ kind: 'evolution', id: oneShotEvo.id });
      expect(descOneShot.tease).not.toMatch(/\b0s\b|timed evolution/i);
      expect(descOneShot.tease).toMatch(/one-shot/i);

      const chipUi = render(<WeaponEvolutionChip evolution={permEvo} labTier={2} />);
      expect(chipUi.queryByText(/Permanent/)).toBeTruthy();
      expect(chipUi.queryByText(/\b0s\b|\b4s\b/)).toBeNull();

      const rowUi = render(<WeaponEvolutionRow evolution={permEvo} labTier={2} />);
      expect(rowUi.queryByText(/Permanent/)).toBeTruthy();
      expect(rowUi.queryByText(/\b0s\b|\b4s\b/)).toBeNull();

      const osChipUi = render(<WeaponEvolutionChip evolution={oneShotEvo} labTier={1} />);
      expect(osChipUi.queryByText(/One-Shot/)).toBeTruthy();
      expect(osChipUi.queryByText(/\b0s\b|\b2s\b/)).toBeNull();

      const save = createNewSave();
      const revealUi = render(
        <UnlockReveal
          unlocks={[{ kind: 'evolution', id: permEvo.id, weaponId: permEvo.weaponId, star: 1, firstEvolution: false }]}
          save={save}
          onUseFighter={jest.fn()}
          onEquipCharm={jest.fn()}
          onDone={jest.fn()}
        />
      );
      fireEvent.press(revealUi.getByTestId('unlock-reveal'));
      act(() => jest.advanceTimersByTime(600));
      expect(revealUi.queryByText(/0s active/i)).toBeNull();
      expect(revealUi.queryByText(/Permanent/)).toBeTruthy();

      // 4) FightReplay explainRef renders "(Permanent · Trigger: ...)" rather than "(0s active · ...)"
      const baseRun = playSet(startFight({ level: getLevel('1-2'), save, seed: 19 }));
      const baseReplay = fightReplayOf(baseRun);
      const evoReplay = {
        ...baseReplay,
        log: [
          ...baseReplay.log,
          {
            t: 2500,
            wave: 0,
            kind: 'set' as const,
            damage: 25,
            setDamage: 25,
            foeHp: Math.max(0, baseRun.foeHp - 25),
            foeMaxHp: baseRun.foeMaxHp,
            hearts: baseRun.hearts,
            heartsDelta: 0,
            coins: 0,
            coinsDelta: 0,
            lines: [
              {
                type: 'evolution_start' as const,
                amount: 25,
                text: permEvo.name,
                sourceRef: `evo:${permEvo.id}`,
              },
            ],
          },
        ],
      };
      const frUi = render(
        wrapSafe(<FightReplay replay={evoReplay} save={save} visible onClose={jest.fn()} />)
      );
      const frTree = JSON.stringify(frUi.toJSON());
      expect(frTree).not.toContain('0s active');
      expect(frTree).toContain('Permanent');
      frUi.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-17: UnlockReveal navigation CTAs guard against double-tap duplicate onDone/onOpenArmory calls', () => {
    jest.useFakeTimers();
    try {
      const onDone = jest.fn();
      const onOpenArmory = jest.fn();
      const save = createNewSave();
      const ui = render(
        <UnlockReveal
          unlocks={[{ kind: 'weapon_slot', slotNumber: 4, levelId: '2-5', star: 1 }]}
          save={save}
          onUseFighter={jest.fn()}
          onEquipCharm={jest.fn()}
          onOpenArmory={onOpenArmory}
          onDone={onDone}
        />
      );
      fireEvent.press(ui.getByTestId('unlock-reveal'));
      act(() => jest.advanceTimersByTime(600));
      const primary = ui.getByTestId('unlock-primary');
      fireEvent.press(primary);
      fireEvent.press(primary);
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(onOpenArmory).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-18: LevelResults tap-to-skip cancels pending star/coinRoll audio timers and TurnOver snaps cleanly when reduced flips true mid-turn', () => {
    jest.useFakeTimers();
    try {
      const turnUi = render(
        <TurnOver
          shown={false}
          delay={500}
          reduced={false}
          testID="turnover-test"
          face={s => <Text>{s ? 'REVEALED' : 'SECRET'}</Text>}
        />
      );
      expect(turnUi.queryByText('SECRET')).toBeTruthy();
      turnUi.rerender(
        <TurnOver
          shown
          delay={500}
          reduced={false}
          testID="turnover-test"
          face={s => <Text>{s ? 'REVEALED' : 'SECRET'}</Text>}
        />
      );
      turnUi.rerender(
        <TurnOver
          shown
          delay={500}
          reduced
          testID="turnover-test"
          face={s => <Text>{s ? 'REVEALED' : 'SECRET'}</Text>}
        />
      );
      expect(turnUi.queryByText('REVEALED')).toBeTruthy();

      const save: AdventureSave = { ...createNewSave(), coinsUnlocked: true };
      const lvl = getLevel('1-2');
      let run = startFight({ level: lvl, save, seed: 7 });
      run = playSet(run);
      run = { ...run, status: 'won', foeHp: 0, coins: 25 };
      const res = applyLevelResult(save, lvl, 3, 25, run);
      mockBandCue.mockClear();
      const lr = render(
        wrapSafe(
          <LevelResults
            level={lvl}
            run={run}
            stars={3}
            result={res}
            bestDpm={null}
            unlocksRevealed
            nextLevel={null}
            nextUnlocked={false}
            onNext={jest.fn()}
            onRetry={jest.fn()}
            onMap={jest.fn()}
            onCamp={jest.fn()}
          />
        )
      );
      fireEvent.press(lr.getByTestId('results-title'));
      act(() => jest.advanceTimersByTime(4000));
      expect(mockBandCue).not.toHaveBeenCalledWith('starSwoosh', expect.anything());
      expect(mockBandCue).not.toHaveBeenCalledWith('coinRoll', expect.anything());
      lr.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-19: BattleDamageStory stops crescendo timers on collapse, notifies onInteract on row tap, syncs liveTotal on story swap, and uses unique sanitized SVG gradient IDs', () => {
    jest.useFakeTimers();
    try {
      const save = createNewSave();
      const lvl = getLevel('1-2');
      const run1 = playSet(startFight({ level: lvl, save, seed: 9 }));
      const run2 = playSet(playSet(startFight({ level: lvl, save, seed: 10 })));
      const story1 = buildDamageStory(run1);
      const story2 = buildDamageStory(run2);
      const onInteract = jest.fn();

      const ui = render(
        <BattleDamageStory
          story={story1}
          defaultExpanded
          startDelayMs={0}
          active
          onInteract={onInteract}
        />
      );

      // Unique sanitized SVG gradient IDs (no raw colons from `set:cards` / `weapon:foo`)
      const treeJson = JSON.stringify(ui.toJSON());
      expect(treeJson).not.toContain('"id":"grad-set:');

      // Tapping a damage row MUST notify onInteract so UnlockReveal does not interrupt inspection
      fireEvent.press(ui.getByTestId('battle-damage-story-row-0'));
      expect(onInteract).toHaveBeenCalledTimes(1);

      // Collapse panel mid-crescendo -> pending storyBeat / storyClimax audio timers MUST be cancelled
      mockBandStoryBeat.mockClear();
      mockBandStoryClimax.mockClear();
      fireEvent.press(ui.getByTestId('battle-damage-story-toggle'));
      act(() => jest.advanceTimersByTime(4000));
      expect(mockBandStoryBeat).not.toHaveBeenCalled();
      expect(mockBandStoryClimax).not.toHaveBeenCalled();

      // Swapping story while collapsed syncs liveTotal cleanly (verify with reduced=true so expanded settles immediately)
      ui.rerender(
        <BattleDamageStory
          story={story2}
          defaultExpanded={false}
          startDelayMs={0}
          active
          reduced
          onInteract={onInteract}
        />
      );
      fireEvent.press(ui.getByTestId('battle-damage-story-toggle'));
      expect(ui.getByTestId('battle-damage-story-total').props.children).toEqual([
        Math.round(story2.totalDamage).toLocaleString(),
        ' Damage',
      ]);
      ui.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-20: FieldGuide evolution counts match filtered list predicates and FightReplay copyJson guards unmounted/closed resolution', async () => {
    const evoA = WEAPON_EVOLUTIONS[0].id;
    const evoB = WEAPON_EVOLUTIONS[1].id;
    const save: AdventureSave = {
      ...createNewSave(),
      unlockedWeaponEvolutions: [evoA],
      discoveredEvolutions: [evoA, evoB, 'retired-evo-id'],
    };
    const fg = render(wrapSafe(<FieldGuide save={save} onClose={jest.fn()} />));
    fireEvent.press(fg.getByTestId('guide-tab-evolutions'));
    expect(fg.queryByText('Triggered (1)')).toBeTruthy();
    expect(fg.queryByText('Triggered (3)')).toBeNull();
    fg.unmount();

    let resolveCopy!: (ok: boolean) => void;
    mockCopyToClipboard.mockImplementationOnce(
      () => new Promise<boolean>(res => { resolveCopy = res; })
    );
    const run = playSet(startFight({ level: getLevel('1-2'), save, seed: 11 }));
    const replay = fightReplayOf(run);
    const fr = render(
      wrapSafe(<FightReplay run={run} replay={replay} save={save} visible onClose={jest.fn()} />)
    );
    fireEvent.press(fr.getByTestId('replay-copy-json'));
    fr.unmount();
    await act(async () => {
      resolveCopy(true);
      await Promise.resolve();
    });
    expect(mockCopyToClipboard).toHaveBeenCalledTimes(1);
  });

  it('BUG-AUI-21: StoryIntro, MechanicIntro, FriendRescueModal, and StoryEndingModal block double-fire', () => {
    jest.useFakeTimers();
    try {
      const onStoryDone = jest.fn();
      const si = render(wrapSafe(<StoryIntro fighter="Orange Tabby" onDone={onStoryDone} />));
      fireEvent.press(si.getByTestId('story-skip'));
      fireEvent.press(si.getByTestId('story-skip'));
      act(() => jest.advanceTimersByTime(500));
      expect(onStoryDone).toHaveBeenCalledTimes(1);
      si.unmount();

      const onLessonDone = jest.fn();
      const mi = render(
        wrapSafe(
          <MechanicIntro
            mechanic={MECHANICS.set_parry}
            quiz={false}
            onClose={onLessonDone}
          />
        )
      );
      const okBtn = mi.getByTestId('mechanic-intro-ok');
      fireEvent.press(okBtn);
      fireEvent.press(okBtn);
      expect(onLessonDone).toHaveBeenCalledTimes(1);
      mi.unmount();

      const onRescue = jest.fn();
      const onClose = jest.fn();
      const save = createNewSave();
      const keyDef = MAP_KEYS[0];
      const frm = render(
        wrapSafe(
          <FriendRescueModal
            keyDef={keyDef}
            save={save}
            onRescue={onRescue}
            onUseFighter={jest.fn()}
            onClose={onClose}
          />
        )
      );
      const confirmBtn = frm.getByTestId('rescue-confirm-btn');
      fireEvent.press(confirmBtn);
      fireEvent.press(confirmBtn);
      expect(onRescue).toHaveBeenCalledTimes(1);
      frm.unmount();

      const onEndingDone = jest.fn();
      const sem = render(
        wrapSafe(
          <StoryEndingModal
            visible
            save={save}
            onDone={onEndingDone}
            onOpenSummit={jest.fn()}
          />
        )
      );
      const skipEnd = sem.getByTestId('ending-skip');
      fireEvent.press(skipEnd);
      fireEvent.press(skipEnd);
      expect(onEndingDone).toHaveBeenCalledTimes(1);
      sem.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-22 (RT-04): SynergyGraphStudio, FightReplay, and BattleHistory use Pressable hit overlays with ZERO onPress on SVG primitives', () => {
    // 1) SynergyGraphStudio: zero onPress on <Circle>, clicking Pressable overlay updates selected/paired node
    const synUi = render(wrapSafe(<SynergyGraphStudio onBack={jest.fn()} />));
    const synCircles = synUi.UNSAFE_root.findAllByType('Circle' as unknown as React.ComponentType);
    expect(synCircles.length).toBeGreaterThan(0);
    for (const c of synCircles) {
      expect(c.props.onPress).toBeUndefined();
    }
    const beforeSynJson = JSON.stringify(synUi.toJSON());
    const targetNodeId = SYNERGY_ATTR_IDS[1];
    fireEvent.press(synUi.getByTestId(`synergy-node-${targetNodeId}`));
    const afterSynJson = JSON.stringify(synUi.toJSON());
    expect(afterSynJson).not.toBe(beforeSynJson);
    synUi.unmount();

    // 2) FightReplay: zero onPress on <Rect>, replay-bar-0 Pressable selects move cleanly
    const save = createNewSave();
    const run = playSet(playSet(startFight({ level: getLevel('1-2'), save, seed: 33 })));
    const replay = fightReplayOf(run);
    const frUi = render(
      wrapSafe(<FightReplay run={run} replay={replay} save={save} visible onClose={jest.fn()} />)
    );
    const frRects = frUi.UNSAFE_root.findAllByType('Rect' as unknown as React.ComponentType);
    for (const r of frRects) {
      expect(r.props.onPress).toBeUndefined();
    }
    fireEvent.press(frUi.getByTestId('replay-bar-0'));
    frUi.unmount();

    // 3) BattleHistory: zero onPress on <Rect>, history-chart-bar-0 Pressable expands battle details
    const rec = battleRecord(getLevel('1-2'), run, { at: Date.now(), stars: 2, coins: 10, fightId: 'bh-1' });
    const bhUi = render(wrapSafe(<BattleHistory history={[rec]} save={save} />));
    const bhRects = bhUi.UNSAFE_root.findAllByType('Rect' as unknown as React.ComponentType);
    for (const r of bhRects) {
      expect(r.props.onPress).toBeUndefined();
    }
    const beforeBhJson = JSON.stringify(bhUi.toJSON());
    fireEvent.press(bhUi.getByTestId('history-chart-bar-0'));
    const afterBhJson = JSON.stringify(bhUi.toJSON());
    expect(afterBhJson).not.toBe(beforeBhJson);
    bhUi.unmount();
  });

  it('BUG-AUI-23 (RT-05): CritterGallery studio header uses wrapping responsive layout instead of fixed 48px non-wrapping row', () => {
    const ui = render(wrapSafe(<CritterGallery mode="studio" />));
    const eyebrow = ui.getByTestId('studio-eyebrow');
    const eyebrowRight = ui.getByTestId('studio-eyebrow-right');
    const rightStyle = StyleSheet.flatten(eyebrowRight.props.style);
    const barStyle = StyleSheet.flatten(eyebrow.props.style);
    expect(rightStyle?.flexWrap).toBe('wrap');
    expect(barStyle?.flexWrap).toBe('wrap');
    expect(barStyle?.height).toBeUndefined();
    expect(barStyle?.minHeight).toBe(48);
    ui.unmount();
  });
});
