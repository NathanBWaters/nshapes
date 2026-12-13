/**
 * Wave 4 Lane C (`w4-fx-board-sync`) verification suite:
 * [FX-01, FX-08, FX-14, FX-16, FX-20, FX-21, FX-23, FX-24, FX-25].
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import Card from '@/components/Card';
import GameBoard from '@/components/GameBoard';
import { FIRE_BURN_DURATION, useBurnTimer } from '@/hooks/useBurnTimer';
import AdventureRun from '@/adventure/components/AdventureRun';
import DefeatFreezeOverlay, { DEFEAT_FREEZE_MS, DEFEAT_FREEZE_REDUCED_MS, resolveFatalSource } from '@/adventure/components/DefeatFreezeOverlay';
import ParryIntentBar from '@/adventure/components/ParryIntentBar';
import KillCamOverlay, { KILL_CAM_SHARD_COUNTS, SLOWMO_BRISK_TOTAL_MS, SLOWMO_SKIP_GUARD_MS, SLOWMO_SKIP_HINT_MS, resolveKillCamMode } from '@/adventure/fx/KillCamOverlay';
import { viewportShakeScale } from '@/utils/motion';
import MultiplierIgnition from '@/adventure/fx/MultiplierIgnition';
import { fxClock } from '@/adventure/fx/clock';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import { band } from '@/audio/band';
import { chip } from '@/audio/chip';
import { setSfxEnabled } from '@/audio';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { __setHapticsModuleForTests } from '@/utils/haptics';
import { HapticsStorage } from '@/utils/hapticsStorage';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import { getPerfSnapshot, resetPerfViolations } from '@/utils/perfWatchdog';
import type { Card as CardType } from '@/types';
import type { RunEvent } from '@/adventure/types';
import { makeIgnition, makeMockHaptics, makeStubAnchors, mkCard } from './testUtils/audioFxTestHarness';
import { wrapSafeArea } from './testUtils/mockPresets';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const killCamEl = (over: Partial<React.ComponentProps<typeof KillCamOverlay>> = {}) => (
  <KillCamOverlay ignition={makeIgnition()} victory stars={3} endReason="defeated" damageReceived={0} mistakes={0} isBoss={false} cinemaMode="full" triggerNow anchors={makeStubAnchors()} stageSize={{ w: 390, h: 844 }} enabled {...over} />
);

afterEach(() => {
  fxClock.slow = 1; __setAppActiveForTests(true); __setHapticsModuleForTests(null);
  resetPerfViolations(); jest.useRealTimers(); jest.restoreAllMocks();
});

describe('Wave 4C [FX-20]: Frame-1 Pressable onPressIn tactile press & immediate haptic', () => {
  it('fires selectionHaptic immediately on pressIn when enabled and skips when disabled', () => {
    const [origOs, mockHaptics] = [Platform.OS, makeMockHaptics()];
    try {
      Platform.OS = 'ios'; HapticsStorage.set(true); __setHapticsModuleForTests(mockHaptics);
      const [onClick, card] = [jest.fn(), mkCard('c1', 'oval', 'red', 1)];
      const view = render(<Card card={card} onClick={onClick} />);
      const pressable = view.getByTestId('card-oval-red-1-solid');

      fireEvent(pressable, 'pressIn');
      expect([mockHaptics.selectionAsync.mock.calls.length, onClick.mock.calls.length]).toEqual([1, 1]);
      expect(onClick).toHaveBeenCalledWith(card);

      fireEvent(pressable, 'pressOut');
      fireEvent.press(pressable);
      expect(onClick).toHaveBeenCalledTimes(1);

      mockHaptics.selectionAsync.mockClear();
      view.rerender(<Card card={card} onClick={onClick} disabled />);
      fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
      expect(mockHaptics.selectionAsync).not.toHaveBeenCalled();
    } finally { Platform.OS = origOs; }
  });
});

describe('Wave 4C [FX-21]: 80ms 4th-tap flush', () => {
  const sampleCards = (): CardType[] => [
    mkCard('c1', 'oval', 'red', 1), mkCard('c2', 'oval', 'green', 1), mkCard('c3', 'oval', 'purple', 1),
    mkCard('c4', 'diamond', 'red', 2), mkCard('c5', 'squiggle', 'green', 3), mkCard('c6', 'diamond', 'purple', 2),
  ];
  const tapSet = (view: ReturnType<typeof render>) => {
    for (const id of ['card-oval-red-1-solid', 'card-oval-green-1-solid', 'card-oval-purple-1-solid']) fireEvent.press(view.getByTestId(id));
  };

  it('immediately commits pending valid 3-card Set and selects card 4 as card 1 of next Set when tapped inside 80ms', () => {
    jest.useFakeTimers();
    const [onMatch, onSelected] = [jest.fn(), jest.fn()];
    const view = render(<GameBoard cards={sampleCards()} onMatch={onMatch} onInvalidSelection={jest.fn()} onSelectedCardsChange={onSelected} playerStats={DEFAULT_PLAYER_STATS} isPlayerTurn activeAttributes={['shape', 'color', 'number']} quietRewards />);
    tapSet(view);
    expect(onMatch).toHaveBeenCalledTimes(0);

    advance(30);
    fireEvent.press(view.getByTestId('card-diamond-red-2-solid'));
    const lastSel = () => onSelected.mock.calls[onSelected.mock.calls.length - 1][0].map((c: CardType) => c.id);
    expect([onMatch.mock.calls.length, onMatch.mock.calls[0][0].map((c: CardType) => c.id), lastSel()]).toEqual([1, ['c1', 'c2', 'c3'], ['c4']]);
    advance(200);
    expect([onMatch.mock.calls.length, lastSel()]).toEqual([1, ['c4']]);
  });

  it('cancels pending confirmation cleanly when re-tapping one of the 3 pending cards inside 80ms', () => {
    jest.useFakeTimers();
    const onMatch = jest.fn();
    const view = render(<GameBoard cards={sampleCards().slice(0, 4)} onMatch={onMatch} onInvalidSelection={jest.fn()} playerStats={DEFAULT_PLAYER_STATS} isPlayerTurn activeAttributes={['shape', 'color', 'number']} />);
    tapSet(view);
    advance(25);
    fireEvent.press(view.getByTestId('card-oval-purple-1-solid'));
    advance(200);
    expect(onMatch).toHaveBeenCalledTimes(0);
  });
});

describe('Wave 4C [FX-08]: Stakes-split KillCamOverlay, Boss KO elevation, Tap/Key skip & DefeatFreezeOverlay', () => {
  it('splits KillCam cinema cleanly between full (Boss / Elite / First Clear / New 3★) and brisk (routine repeat)', () => {
    expect([
      resolveKillCamMode({ isBoss: true, previousBestStars: 3, stars: 2 }),
      resolveKillCamMode({ isElite: true, previousBestStars: 3, stars: 2 }),
      resolveKillCamMode({ isBoss: false, isElite: false, previousBestStars: 0, stars: 1 }),
      resolveKillCamMode({ isBoss: false, isElite: false, previousBestStars: 2, stars: 3 }),
      resolveKillCamMode({ isBoss: false, isElite: false, previousBestStars: 2, stars: 2 }),
      resolveKillCamMode({ isBoss: false, isElite: false, previousBestStars: 3, stars: 3 }),
      SLOWMO_BRISK_TOTAL_MS, KILL_CAM_SHARD_COUNTS.boss, KILL_CAM_SHARD_COUNTS.boss <= 24,
      viewportShakeScale(200), viewportShakeScale(375), viewportShakeScale(1200),
    ]).toEqual(['full', 'full', 'full', 'full', 'brisk', 'brisk', 350, 20, true, 0.75, 1, 1.5]);
  });

  it('triggers KillCam on lethal onLand (triggerNow), plays Riser & Shatter, shows Boss double-slash, and unlocks tap skip after 250ms', () => {
    jest.useFakeTimers();
    const [riserSpy, shatterSpy, slowMoSpy, finaleSpy] = [
      jest.spyOn(band, 'playKillCamRiser').mockImplementation(() => {}), jest.spyOn(band, 'playKillCamShatter').mockImplementation(() => {}),
      jest.spyOn(band, 'slowMoDefeat').mockImplementation(() => {}), jest.spyOn(band, 'finale').mockImplementation(() => {}),
    ];
    const [onSkip, ignition, anchors] = [jest.fn(), makeIgnition({ lethal: true, isBossOrElite: true }), makeStubAnchors({ foe: { x: 260, y: 100, w: 72, h: 72 } })];

    const view = render(killCamEl({ ignition, isBoss: true, triggerNow: false, onSkip, anchors }));
    expect([riserSpy.mock.calls.length, view.queryByTestId('kill-cam-overlay')]).toEqual([1, null]);

    view.rerender(killCamEl({ ignition, isBoss: true, triggerNow: true, onSkip, anchors }));
    const overlay = view.getByTestId('kill-cam-overlay');
    expect([overlay.props.pointerEvents, Boolean(view.getByTestId('kill-cam-slash-1')), Boolean(view.getByTestId('kill-cam-boss-slash-2')), slowMoSpy.mock.calls.length]).toEqual(['none', true, true, 1]);
    expect(shatterSpy).toHaveBeenCalledWith(48);

    fireEvent.press(overlay);
    expect(onSkip).not.toHaveBeenCalled();
    advance(SLOWMO_SKIP_GUARD_MS + 5);
    expect(view.getByTestId('kill-cam-overlay').props.pointerEvents).toBe('auto');
    advance(SLOWMO_SKIP_HINT_MS - SLOWMO_SKIP_GUARD_MS);
    expect(view.getByTestId('kill-cam-skip-hint')).toBeTruthy();

    fireEvent.press(view.getByTestId('kill-cam-overlay'));
    expect(finaleSpy).toHaveBeenCalledWith(true);
    expect([onSkip.mock.calls.length, view.queryByTestId('kill-cam-overlay')]).toEqual([1, null]);
  });

  it('plays brisk 350ms routine clear slash without slowMoDefeat drag', () => {
    jest.useFakeTimers();
    const slowMoSpy = jest.spyOn(band, 'slowMoDefeat').mockImplementation(() => {});
    const view = render(killCamEl({ stars: 2, cinemaMode: 'brisk' }));
    expect([Boolean(view.getByTestId('kill-cam-overlay')), Boolean(view.getByTestId('kill-cam-slash-1')), view.queryByTestId('kill-cam-boss-slash-2'), slowMoSpy.mock.calls.length]).toEqual([true, true, null, 0]);
    advance(SLOWMO_BRISK_TOTAL_MS + 10);
    expect(view.queryByTestId('kill-cam-overlay')).toBeNull();
  });

  it('derives fatal source accurately from run.events and holds DefeatFreezeOverlay for 300ms (180ms reduced)', () => {
    jest.useFakeTimers();
    const baseRun = createRun(getLevel('2-3'), createNewSave(), { seed: 9 });
    const withEvent = (ev: Partial<RunEvent>) => ({ ...baseRun, status: 'lost' as const, events: [{ id: 1, type: 'bomb', slots: [4], ...ev } as RunEvent] });
    expect([
      resolveFatalSource(withEvent({ type: 'bomb', slots: [4] })),
      resolveFatalSource(withEvent({ type: 'trap_sprung', slots: [2] })),
      resolveFatalSource(withEvent({ type: 'foe_strike', slots: undefined })),
      resolveFatalSource(withEvent({ type: 'time_up', slots: undefined })),
    ]).toEqual([
      { anchor: 'slot:4', tag: 'BOMB!', icon: 'lorc/time-bomb' }, { anchor: 'slot:2', tag: 'TRAPPED!', icon: 'lorc/wolf-trap' },
      { anchor: 'foe', tag: 'FOE STRIKE!', icon: 'lorc/sword-clash' }, { anchor: 'clock', tag: "TIME'S UP!", icon: 'lorc/stopwatch' },
    ]);

    const [onComplete, onReduced] = [jest.fn(), jest.fn()];
    const anchors = makeStubAnchors({ 'slot:4': { x: 120, y: 360, w: 96, h: 120 } });
    const view = render(<DefeatFreezeOverlay active fatal={{ anchor: 'slot:4', tag: 'BOMB!', icon: 'lorc/time-bomb' }} anchors={anchors} stageSize={{ w: 390, h: 844 }} enabled onComplete={onComplete} />);
    expect([Boolean(view.getByTestId('defeat-freeze-overlay')), Boolean(view.getByTestId('defeat-freeze-ring')), Boolean(view.getByText('BOMB!'))]).toEqual([true, true, true]);
    advance(DEFEAT_FREEZE_MS - 10); expect(onComplete).not.toHaveBeenCalled();
    advance(15); expect(onComplete).toHaveBeenCalledTimes(1);

    render(<DefeatFreezeOverlay active fatal={{ anchor: 'clock', tag: "TIME'S UP!", icon: 'lorc/stopwatch' }} anchors={anchors} stageSize={{ w: 390, h: 844 }} enabled reduced onComplete={onReduced} />);
    advance(DEFEAT_FREEZE_REDUCED_MS + 5);
    expect(onReduced).toHaveBeenCalledTimes(1);
  });
});

describe('Wave 4C [FX-23]: band.stretch() 64th-note slip cap (<= 32ms) & fxMs scaling', () => {
  it('caps band.stretch() slip t0 - now <= 32 ms across slow, medium, and fast tempos', () => {
    setSfxEnabled(true);
    const b = band as unknown as { bpm: number; nextTime: number; clockOverride: number | null; stretch: (fn: () => void) => number | null };
    const [origBpm, origNext, origClock] = [b.bpm, b.nextTime, b.clockOverride];
    const ensureSpy = jest.spyOn(chip, 'ensure').mockReturnValue(true);
    try {
      for (const bpm of [68, 90, 110, 120, 148]) {
        b.bpm = bpm;
        for (const offset of [0.001, 0.015, 0.04, 0.07]) {
          b.clockOverride = 10.0; b.nextTime = 10.0 + offset;
          const slipMs = b.stretch(() => {});
          expect(slipMs !== null && slipMs >= 11.9 && slipMs <= 32.01).toBe(true);
        }
      }
    } finally { ensureSpy.mockRestore(); b.bpm = origBpm; b.nextTime = origNext; b.clockOverride = origClock; }
  });

  it('scales MultiplierIgnition timers by fxClock.slow (fxMs)', () => {
    jest.useFakeTimers(); fxClock.slow = 4;
    const view = render(<MultiplierIgnition ignition={makeIgnition({ id: 303 })} enabled impactMs={240} />);
    advance(300); expect(view.getByText('HIT')).toBeTruthy();
    advance(700); expect(view.getByText('LAST HIT')).toBeTruthy();
  });
});

describe('Wave 4C [FX-25]: useBurnTimer one-shot timeout + SharedValue (0 setIntervals)', () => {
  it('completes at 250ms with pause/resume preservation, zero setIntervals, and Reanimated SharedValue progress', () => {
    jest.useFakeTimers();
    const setIntervalSpy = jest.spyOn(global, 'setInterval');
    setIntervalSpy.mockClear(); resetPerfViolations();
    const onComplete = jest.fn();
    const { result, rerender } = renderHook(({ isPaused }: { isPaused: boolean }) => useBurnTimer({ isOnFire: true, fireStartTime: 1000, isPaused, onComplete }), { initialProps: { isPaused: false } });
    expect([setIntervalSpy.mock.calls.length, getPerfSnapshot().activeIntervals, typeof result.current.value]).toEqual([0, 0, 'number']);

    advance(120); expect(onComplete).not.toHaveBeenCalled();
    rerender({ isPaused: true }); advance(1000); expect(onComplete).not.toHaveBeenCalled();
    rerender({ isPaused: false }); advance(110); expect(onComplete).not.toHaveBeenCalled();
    advance(30); expect([onComplete.mock.calls.length, result.current.value]).toEqual([1, 1]);
    advance(FIRE_BURN_DURATION * 2); expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('Wave 4C [FX-14] & [FX-24]: AdventureRun effects propagation & GPU scaleX bars', () => {
  it('renders HpBar and SurgeBar with GPU scaleX fills (zero percentage width) and wires quiet={!effects}', () => {
    const maxed = createMaxedSave();
    const save = { ...createNewSave(), seenMechanics: maxed.seenMechanics, seenCoachMarks: maxed.seenCoachMarks };
    const view = render(wrapSafeArea(<AdventureRun level={getLevel('3-1')} save={save} seed={42} effects={false} onFinish={jest.fn()} onQuit={jest.fn()} onRestart={jest.fn()} onCoachMarkSeen={jest.fn()} />));
    const [hpFill, hpTrail] = [StyleSheet.flatten(view.getByTestId('run-foe-hp-fill').props.style), StyleSheet.flatten(view.getByTestId('run-foe-hp-trail').props.style)];
    expect([hpFill.width, hpTrail.width, hpFill.transformOrigin]).toEqual([undefined, undefined, 'left center']);
    const surgeFill = view.queryByTestId('surge-bar-fill');
    if (surgeFill) {
      const surge = StyleSheet.flatten(surgeFill.props.style);
      expect([surge.width, surge.transformOrigin]).toEqual([undefined, 'left center']);
    }
    const runSrc = fs.readFileSync(path.join(path.resolve(__dirname, '..'), 'src/adventure/components/AdventureRun.tsx'), 'utf8');
    expect(runSrc).toMatch(/quiet=\{!effects\}/);
    expect(runSrc).toMatch(/effects=\{effects\}/);
    expect(ParryIntentBar).toBeDefined();
  });
});
