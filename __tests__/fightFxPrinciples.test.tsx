/**
 * Animation-principle & accessibility guardrails for Fight FX, Cards, Combat HUD,
 * and Feedback components (Wave 2 Lane 1: fix-fight-fx).
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { band } from '@/audio';
import * as fightAudio from '@/audio/fightAudio';
import * as screenTransition from '@/components/ScreenTransition';
import * as reducedMotionHook from '@/hooks/useReducedMotion';
import {
  claimChiaroscuroFlashSlot,
  resetChiaroscuroFlashLimiterForTest,
} from '@/adventure/fx/ChiaroscuroFlash';
import { fxClock, KillCamOverlay, scriptFor, scriptHoldMs, setBulletTime } from '@/adventure/fx';
import { useReplayStageController } from '@/adventure/fx/useReplayStageController';
import { BOARD_CUE_TOTAL_MS, BoardCueFlash } from '@/adventure/components/BoardOverlays';
import CoopCageOverlay from '@/adventure/components/CoopCageOverlay';
import DefeatFreezeOverlay, { DEFEAT_FREEZE_REDUCED_MS } from '@/adventure/components/DefeatFreezeOverlay';
import StageBubble from '@/adventure/components/StageBubble';
import { ItemFeedbackModal } from '@/feedback/components/ItemFeedbackModal';
import { ACCESSIBLE, MS, exitMs } from '@/utils/motion';
import type { RunEvent } from '@/adventure/types';
import { makeIgnition, makeStubAnchors } from './testUtils/audioFxTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/components/weapons', () => {
  const { Text: RNText } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <RNText>{weapon.name}</RNText> };
});

describe('Fight FX & Combat HUD 12-Principles Guardrails', () => {
  beforeEach(() => {
    resetChiaroscuroFlashLimiterForTest();
    fxClock.slow = 1;
    setBulletTime(false);
  });

  afterEach(() => {
    resetChiaroscuroFlashLimiterForTest();
    fxClock.slow = 1;
    setBulletTime(false);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('enforces WCAG 2.3.1 rolling <= 3 flashes/s limit in ChiaroscuroFlash', () => {
    const t0 = 10_000;
    expect(ACCESSIBLE.maxFlashesPerSec).toBe(3);
    expect(claimChiaroscuroFlashSlot(t0)).toBe(true);
    expect(claimChiaroscuroFlashSlot(t0 + 250)).toBe(true);
    expect(claimChiaroscuroFlashSlot(t0 + 500)).toBe(true);
    // 4th flash inside rolling 1000ms window must be suppressed
    expect(claimChiaroscuroFlashSlot(t0 + 900)).toBe(false);
    // Once oldest flash drops out of rolling 1000ms window, next slot is admitted
    expect(claimChiaroscuroFlashSlot(t0 + 1001)).toBe(true);
  });

  it('assigns non-overlapping quiet lanes while keeping effects-off cascades instant (at=0, land=0, total=0)', () => {
    const events: RunEvent[] = [
      { id: 1, type: 'hit', amount: 24, slots: [0, 4, 8] },
      { id: 2, type: 'blast', amount: 18, slots: [1, 3, 5], source: 'weapon:blast-powder' },
      { id: 3, type: 'laser', amount: 22, slots: [6, 7, 8], source: 'weapon:prismatic-ray' },
      { id: 4, type: 'ricochet', amount: 16, slots: [2, 9, 10], source: 'weapon:chaos-shard' },
    ];
    const script = scriptFor(events, {
      weapons: [
        { id: 'blast-powder', name: 'Blast Powder' },
        { id: 'prismatic-ray', name: 'Prismatic Ray' },
        { id: 'chaos-shard', name: 'Chaos Shard' },
      ],
      reduced: true,
    });
    expect(scriptHoldMs(script)).toBe(0);
    const beats = script.segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
    expect(beats.length).toBe(4);
    for (const beat of beats) {
      expect(beat.quiet).toBe(true);
      expect(beat.at).toBe(0);
      expect(beat.land).toBe(0);
    }
    const followUpLanes = beats.filter(b => !b.lead).map(b => b.lane);
    expect(new Set(followUpLanes).size).toBe(followUpLanes.length);
  });

  it('exposes BoardCueFlash total lifecycle token (exit < enter) and renders cleanly under reduced motion', () => {
    expect(BOARD_CUE_TOTAL_MS).toBe(MS.feedback + 140 + exitMs(MS.feedback));
    expect(exitMs(MS.feedback)).toBeLessThan(MS.feedback);

    const view = render(
      <BoardCueFlash kind="board_wipe" label="BOARD WIPE!" effects reduced />,
    );
    expect(view.getByText('BOARD WIPE!')).toBeTruthy();
  });

  it('honors internal OS useReducedMotion inside KillCamOverlay and DefeatFreezeOverlay even when reduced prop is false', () => {
    jest.useFakeTimers();
    jest.spyOn(reducedMotionHook, 'useReducedMotion').mockReturnValue(true);
    for (const m of ['slowMoDefeat', 'playKillCamRiser', 'playKillCamShatter'] as const) {
      jest.spyOn(band, m).mockImplementation(() => {});
    }
    const anchors = makeStubAnchors({
      foe: { x: 260, y: 70, w: 68, h: 68 },
      board: { x: 20, y: 210, w: 340, h: 360 },
      'slot:4': { x: 140, y: 310, w: 92, h: 88 },
    });

    const kc = render(
      <KillCamOverlay
        ignition={makeIgnition({ foeName: 'Sparring Dummy', turnDamage: 400 })}
        victory
        stars={3}
        endReason="defeated"
        damageReceived={0}
        mistakes={0}
        isBoss={false}
        cinemaMode="full"
        triggerNow
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
        reduced={false}
      />,
    );
    act(() => { jest.advanceTimersByTime(100); });
    // OS reduced motion must prevent bullet-time engagement even when reduced={false}
    expect(fxClock.bulletTime).toBe(1);
    kc.unmount();

    const onComplete = jest.fn();
    const df = render(
      <DefeatFreezeOverlay
        active
        fatal={{ anchor: 'slot:4', tag: 'BOMB!', icon: 'lorc/time-bomb' }}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
        reduced={false}
        bulletTime
        onComplete={onComplete}
      />,
    );
    expect(fxClock.bulletTime).toBe(1);
    act(() => { jest.advanceTimersByTime(DEFEAT_FREEZE_REDUCED_MS + 40); });
    expect(onComplete).toHaveBeenCalledTimes(1);
    df.unmount();
  });

  it('mounts and unmounts CoopCageOverlay and ItemFeedbackModal cleanly via useModalMotion', () => {
    const cage = render(<CoopCageOverlay visible allyName="Mochi" />);
    expect(cage.getByTestId('coop-cage-overlay')).toBeTruthy();
    cage.rerender(<CoopCageOverlay visible={false} allyName="Mochi" />);
    expect(cage.queryByTestId('coop-cage-overlay')).toBeNull();

    const safeMetrics = {
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
    };
    const modal = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <ItemFeedbackModal
          request={{ targetType: 'weapon', targetId: 'blast-powder' }}
          onClose={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    expect(modal.getByTestId('item-feedback-modal')).toBeTruthy();
    modal.rerender(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <ItemFeedbackModal request={null} onClose={jest.fn()} />
      </SafeAreaProvider>,
    );
    expect(modal.queryByTestId('item-feedback-modal')).toBeNull();
  });

  it('syncs band.setSfxPace and forwards replay speed to playSounds in useReplayStageController', () => {
    const setPaceSpy = jest.spyOn(band, 'setSfxPace').mockImplementation(() => {});
    const playSoundsSpy = jest.spyOn(fightAudio, 'playSounds').mockReturnValue(0);

    const { result, rerender, unmount } = renderHook(
      ({ active, speed }: { active: boolean; speed: number }) =>
        useReplayStageController({ active, speed, audioEnabled: true, weaponIds: ['blast-powder'] }),
      { initialProps: { active: true, speed: 0.5 } },
    );

    expect(setPaceSpy).toHaveBeenCalledWith(0.5);

    act(() => {
      result.current.playEvents(
        [{ id: 99, type: 'hit', amount: 30, slots: [0, 4, 8] }],
        { weapons: [], speed: 0.5 },
      );
    });
    expect(playSoundsSpy).toHaveBeenCalled();
    const lastCall = playSoundsSpy.mock.calls[playSoundsSpy.mock.calls.length - 1];
    expect(lastCall[2]).toBe(0.5);

    rerender({ active: false, speed: 0.5 });
    expect(setPaceSpy).toHaveBeenLastCalledWith(1);
    unmount();
  });

  it('retains StageBubble testID & disables pointerEvents across swap-fade and visible={false} exit', () => {
    jest.useFakeTimers();
    const onPress = jest.fn();
    const view = render(
      <StageBubble
        visible
        instant={false}
        testID="run-foe-taunt"
        speaker="Buzz-Fuzz"
        text="Bzz-tick-bzz!"
        kind="foe"
        tail="right"
      />,
    );
    expect(view.getByTestId('run-foe-taunt')).toBeTruthy();

    // Swapping to fighter coach keeps the outgoing foe testID until swap-out fade completes
    view.rerender(
      <StageBubble
        visible
        instant={false}
        testID="run-coach-banner"
        speaker="Mochi"
        text="Find 3 matching cards!"
        kind="lesson"
        tail="left"
        onPress={onPress}
      />,
    );
    expect(view.getByTestId('run-foe-taunt')).toBeTruthy();
    expect(view.queryByTestId('run-coach-banner')).toBeNull();

    act(() => { jest.advanceTimersByTime(exitMs(MS.feedback) + 10); });
    expect(view.getByTestId('run-coach-banner')).toBeTruthy();
    expect(view.queryByTestId('run-foe-taunt')).toBeNull();

    // Exiting via visible={false} keeps bubble mounted with pointerEvents="none" until exit settles
    view.rerender(
      <StageBubble
        visible={false}
        instant={false}
        testID="run-coach-banner"
        speaker="Mochi"
        text="Find 3 matching cards!"
        kind="lesson"
        tail="left"
        onPress={onPress}
      />,
    );
    expect(view.getByTestId('run-coach-banner')).toBeTruthy();
    fireEvent.press(view.getByTestId('run-coach-banner'));
    expect(onPress).not.toHaveBeenCalled();

    act(() => { jest.advanceTimersByTime(exitMs(MS.feedback) + 40); });
    expect(view.queryByTestId('run-coach-banner')).toBeNull();
    view.unmount();
  });

  it('drops pointerEvents and blocks Cheer taps while CoopCageOverlay is closing', () => {
    jest.spyOn(screenTransition, 'useModalMotion').mockReturnValue({
      rendered: true,
      closing: true,
      backdropStyle: { opacity: 0.5 },
      panelStyle: { opacity: 0.5, transform: [{ translateY: 4 }, { scale: 0.96 }] },
      contentStyle: { opacity: 0.5, transform: [{ translateY: 2 }] },
    });
    const onCheer = jest.fn();
    const cage = render(<CoopCageOverlay visible={false} allyName="Mochi" onCheer={onCheer} />);
    expect(cage.getByTestId('coop-cage-overlay').props.pointerEvents).toBe('none');
    fireEvent.press(cage.getByTestId('coop-cage-cheer-btn'));
    expect(onCheer).not.toHaveBeenCalled();
    cage.unmount();
  });
});
