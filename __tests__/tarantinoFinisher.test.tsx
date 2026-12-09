/**
 * Tarantino 0.1× Battle-End Finisher Tests:
 * - Verifies `fxClock.bulletTime` snaps Canvas2D frame dt to true 0.1× slow-mo
 *   while keeping cinema hold/skip timers (`fxMs`) wall-clock exact.
 * - Verifies `<KillCamOverlay>` (Win) and `<DefeatFreezeOverlay>` (Loss) engage
 *   and leak-proof restore `fxClock.bulletTime` across normal release, tap-to-skip,
 *   prop resets, unmount, and reduced-motion bypass.
 * - Verifies `band.slowMoDefeat` keeps full tempo & never halts music while locking
 *   the underwater low-pass muffle (`260 Hz` win / `230 Hz` defeat), and that
 *   `band.finale(won)` / `band.unmuffleMusic()` blooms the filter back to `18 kHz`
 *   with zero dead silence as the Reward / Defeat screen mounts.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { band } from '@/audio';
import { chip } from '@/audio/chip';
import { NO_ALERTS } from '@/audio/director';
import {
  effectiveCanvasSlow,
  fxClock,
  fxMs,
  KillCamOverlay,
  sampleBulletTimeSlow,
  scriptFor,
  setBulletTime,
  SLOWMO_HOLD_MS,
  SLOWMO_RELEASE_MS,
  TARANTINO_BULLET_TIME_SLOW,
  type Anchors,
} from '@/adventure/fx';
import {
  SLOWMO_BANNER_DELAY_MS,
  SLOWMO_BOSS_EXTRA_HOLD_MS,
  SLOWMO_EASE_IN_MS,
  SLOWMO_SKIP_GUARD_MS,
  SLOWMO_SKIP_HINT_MS,
} from '@/adventure/fx/KillCamOverlay';
import { scaleCanvasFrameDtMs } from '@/adventure/fx/dopamineMax/DopamineCanvas.web';
import { buildDopamineBursts, cardLaunchScaleForDamage, effectiveVfxDamage } from '@/adventure/fx/dopamineMax';
import DefeatFreezeOverlay, {
  DEFEAT_BULLET_TIME_MS,
  DEFEAT_FREEZE_REDUCED_MS,
} from '@/adventure/components/DefeatFreezeOverlay';
import {
  FINISHER_BANNER_DELAY_OFF,
  FINISHER_DEFAULT_BANNER_DELAY_MS,
  FINISHER_DEFAULT_EASE_MS,
  FINISHER_DEFAULT_NORMAL_LEAD_MS,
  FINISHER_DEFEAT_BASE_HOLD_MS,
  FINISHER_SLOWMO_BASE_HOLD_MS,
  FINISHER_SLOWMO_DEFAULT_EXTRA_MS,
  FINISHER_SLOWMO_DEFAULT_HOLD_MS,
  FINISHER_SLOWMO_HOLD_MAX_MS,
  FINISHER_SLOWMO_HOLD_MIN_MS,
  FinisherBannerDelayMsStorage,
  FinisherBulletSpeedStorage,
  FinisherDamageMultStorage,
  FinisherNormalLeadMsStorage,
  FinisherSlowMoEaseMsStorage,
  FinisherSlowMoHoldMsStorage,
  resetFinisherTuningDefaults,
  resolveDefeatBulletTimeMs,
} from '@/utils/fxSettingsStorage';
import type { Rect } from '@/adventure/fx/types';
import type { SetIgnition } from '@/adventure/types';

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(RNText, { testID: `icon-${name}` }, name);
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, props, props?.children as React.ReactNode);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const makeStubAnchors = (rects: Record<string, Rect> = {}): Anchors => {
  const defaults: Record<string, Rect> = {
    foe: { x: 280, y: 80, w: 68, h: 68 },
    board: { x: 20, y: 220, w: 340, h: 360 },
    'slot:4': { x: 140, y: 310, w: 92, h: 88 },
    ...rects,
  };
  return {
    rootRef: () => {},
    ref: () => () => {},
    measure: () => {},
    rect: name => defaults[name] ?? null,
    bump: () => {},
    onBump: () => () => {},
  };
};

const makeIgnition = (overrides: Partial<SetIgnition> = {}): SetIgnition => ({
  id: 77,
  math: {
    cards: 14,
    baseCards: 6,
    collateral: {},
    flatBonus: 18,
    flatItems: [{ label: 'Blast Powder', amount: 18 }],
    multiplier: 5,
    multItems: [{ label: 'Rainbow Strike', amount: 5 }],
    rainbow: true,
    extra: 0,
    hit: 160,
    diffTraits: 4,
    graceUsed: false,
    sinceLastMs: 1200,
    combo: 4,
  },
  lethal: true,
  foeName: 'Sparring Dummy',
  isBossOrElite: false,
  turnDamage: 420,
  ...overrides,
});

describe('Tarantino 0.1× Battle-End Finisher', () => {
  beforeEach(() => {
    fxClock.slow = 1;
    setBulletTime(false);
    band.unmuffleMusic(0.05, 0.96);
  });

  afterEach(() => {
    fxClock.slow = 1;
    setBulletTime(false);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('scales Canvas2D frame dt to exact 0.1× via fxClock.bulletTime while keeping fxMs wall-clock accurate', () => {
    expect(fxClock.bulletTime).toBe(1);
    expect(effectiveCanvasSlow()).toBe(1);
    expect(scaleCanvasFrameDtMs(16, effectiveCanvasSlow())).toBeCloseTo(16, 4);

    setBulletTime(true);
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    expect(fxClock.slow).toBe(1);
    expect(fxMs(1000)).toBe(1000);
    expect(effectiveCanvasSlow()).toBe(10);
    expect(scaleCanvasFrameDtMs(16, effectiveCanvasSlow())).toBeCloseTo(1.6, 4);

    setBulletTime(false);
    expect(fxClock.bulletTime).toBe(1);
    expect(effectiveCanvasSlow()).toBe(1);
  });

  it('engages 0.1× bullet-time on KillCamOverlay impact and restores 1.0× cleanly on hold end, tap-skip, and unmount', () => {
    jest.useFakeTimers();
    jest.spyOn(band, 'slowMoDefeat').mockImplementation(() => {});
    jest.spyOn(band, 'playKillCamRiser').mockImplementation(() => {});
    jest.spyOn(band, 'playKillCamShatter').mockImplementation(() => {});
    const finaleSpy = jest.spyOn(band, 'finale').mockImplementation(() => {});
    const onSkip = jest.fn();

    const anchors = makeStubAnchors();
    const ignition = makeIgnition();
    const view = render(
      <KillCamOverlay
        ignition={ignition}
        victory
        stars={3}
        endReason="defeated"
        damageReceived={0}
        mistakes={0}
        isBoss={false}
        cinemaMode="full"
        triggerNow={false}
        onSkip={onSkip}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
      />
    );

    // Quick ninja strike runs at full 1.0× speed BEFORE lethal impact
    expect(fxClock.bulletTime).toBe(1);

    // On exact lethal impact -> snap into 0.1× Tarantino bullet-time!
    view.rerender(
      <KillCamOverlay
        ignition={ignition}
        victory
        stars={3}
        endReason="defeated"
        damageReceived={0}
        mistakes={0}
        isBoss={false}
        cinemaMode="full"
        triggerNow={true}
        onSkip={onSkip}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
      />
    );
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);

    // Still in 0.1× throughout the hold & release fade so particles never snap-accelerate before Results
    act(() => {
      jest.advanceTimersByTime(SLOWMO_HOLD_MS + SLOWMO_RELEASE_MS - 50);
    });
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);

    // Automatically restores 1.0× as the release fade completes
    act(() => {
      jest.advanceTimersByTime(60);
    });
    expect(fxClock.bulletTime).toBe(1);
    view.unmount();

    // Tap-to-skip on Boss KO also restores 1.0× immediately and fires band.finale(true)
    const bossView = render(
      <KillCamOverlay
        ignition={makeIgnition({ id: 88, isBossOrElite: true })}
        victory
        stars={3}
        endReason="defeated"
        damageReceived={0}
        mistakes={0}
        isBoss
        cinemaMode="full"
        triggerNow={true}
        onSkip={onSkip}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
      />
    );
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    act(() => {
      jest.advanceTimersByTime(SLOWMO_SKIP_GUARD_MS + 10);
    });
    fireEvent.press(bossView.getByTestId('kill-cam-overlay'));
    expect(fxClock.bulletTime).toBe(1);
    expect(finaleSpy).toHaveBeenCalledWith(true);
    expect(onSkip).toHaveBeenCalledTimes(1);
    bossView.unmount();

    // Unmount mid-hold restores 1.0× cleanly (zero leak!)
    const unmountView = render(
      <KillCamOverlay
        ignition={makeIgnition({ id: 99 })}
        victory
        stars={2}
        endReason="defeated"
        isBoss
        cinemaMode="full"
        triggerNow={true}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
      />
    );
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    act(() => {
      jest.advanceTimersByTime(SLOWMO_HOLD_MS + SLOWMO_BOSS_EXTRA_HOLD_MS - 100);
    });
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    unmountView.unmount();
    expect(fxClock.bulletTime).toBe(1);
  });

  it('engages 0.1× bullet-time + crimson letterbox + slash on Tarantino DefeatFreezeOverlay and supports tap-to-skip', () => {
    jest.useFakeTimers();
    const onComplete = jest.fn();
    const anchors = makeStubAnchors();
    const fatal = { anchor: 'slot:4' as const, tag: 'BOMB!', icon: 'lorc/time-bomb' as const };

    const view = render(
      <DefeatFreezeOverlay
        active
        fatal={fatal}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
        bulletTime
        durationMs={DEFEAT_BULLET_TIME_MS}
        onComplete={onComplete}
      />
    );

    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    expect(view.getByTestId('defeat-freeze-letterbox-top')).toBeTruthy();
    expect(view.getByTestId('defeat-freeze-letterbox-bottom')).toBeTruthy();
    expect(view.getByTestId('defeat-freeze-slash')).toBeTruthy();

    // Accidental tap before 250 ms guard does not skip
    fireEvent.press(view.getByTestId('defeat-freeze-overlay'));
    expect(onComplete).not.toHaveBeenCalled();
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);

    // After 350 ms skip hint appears and tap completes immediately, restoring 1.0×
    act(() => {
      jest.advanceTimersByTime(SLOWMO_SKIP_HINT_MS + 10);
    });
    expect(view.getByTestId('defeat-freeze-skip-hint')).toBeTruthy();
    fireEvent.press(view.getByTestId('defeat-freeze-overlay'));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(fxClock.bulletTime).toBe(1);
    view.unmount();

    // Reduced motion bypasses bulletTime cleanly and finishes in DEFEAT_FREEZE_REDUCED_MS
    const reducedDone = jest.fn();
    const reducedView = render(
      <DefeatFreezeOverlay
        active
        fatal={fatal}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
        reduced
        bulletTime
        durationMs={DEFEAT_BULLET_TIME_MS}
        onComplete={reducedDone}
      />
    );
    expect(fxClock.bulletTime).toBe(1);
    expect(reducedView.queryByTestId('defeat-freeze-letterbox-top')).toBeNull();
    act(() => {
      jest.advanceTimersByTime(DEFEAT_FREEZE_REDUCED_MS + 10);
    });
    expect(reducedDone).toHaveBeenCalledTimes(1);
    reducedView.unmount();
  });

  it('keeps battle music at full tempo and locks underwater low-pass muffle on slowMoDefeat, then blooms right back on finale', () => {
    const filterSpy = jest.spyOn(chip, 'setMusicFilter');
    const levelSpy = jest.spyOn(chip, 'setMusicLevel');
    const haltSpy = jest.spyOn(band, 'halt');

    // Simulate active fight music playing
    jest.spyOn(band, 'isPlaying', 'get').mockReturnValue(true);

    // 1. Win slow-mo: underwater 260 Hz muffle, full tempo, NEVER halts
    band.slowMoDefeat({ boss: false });
    expect(band.isMuffled).toBe(true);
    expect(haltSpy).not.toHaveBeenCalled();
    expect(filterSpy).toHaveBeenCalledWith(260, 0.09);
    expect(levelSpy).toHaveBeenCalledWith(0.62, 0.14);

    // Trailing setMood during slow-mo must NOT overwrite the muffle!
    filterSpy.mockClear();
    levelSpy.mockClear();
    band.setMood({
      arrangement: 'meadow',
      boss: false,
      status: 'won',
      paused: false,
      hearts: 3,
      maxHearts: 4,
      timeLeft: 30,
      timeTotal: 60,
      foeHp: 0,
      wave: 1,
      waves: 1,
      combo: 4,
      hotStreak: false,
      evolutions: [],
      evolutionEndsMs: Infinity,
      idleMs: 0,
      frozen: false,
      weapons: ['blast-powder'],
      alerts: NO_ALERTS,
    });
    expect(filterSpy).not.toHaveBeenCalled();
    expect(levelSpy).not.toHaveBeenCalled();
    expect(band.isMuffled).toBe(true);

    // 2. Reward screen / finale(true): instantly blooms filter wide open to 18 kHz without halting music!
    band.finale(true);
    expect(band.isMuffled).toBe(false);
    expect(haltSpy).not.toHaveBeenCalled();
    expect(filterSpy).toHaveBeenCalledWith(18000, 0.18);
    expect(levelSpy).toHaveBeenCalledWith(0.96, 0.22);

    // 3. Defeat slow-mo: deeper 230 Hz muffle -> finale(false) blooms open to 18 kHz without halting!
    filterSpy.mockClear();
    levelSpy.mockClear();
    band.slowMoDefeat({ defeat: true });
    expect(band.isMuffled).toBe(true);
    expect(filterSpy).toHaveBeenCalledWith(230, 0.09);
    expect(levelSpy).toHaveBeenCalledWith(0.56, 0.14);
    expect(haltSpy).not.toHaveBeenCalled();

    band.finale(false);
    expect(band.isMuffled).toBe(false);
    expect(filterSpy).toHaveBeenCalledWith(18000, 0.18);
    expect(levelSpy).toHaveBeenCalledWith(0.76, 0.22);
    expect(haltSpy).not.toHaveBeenCalled();
  });

  it('uses calibrated Finisher defaults (1.80s hold, 0.1× slow-mo, 5× weight, 80ms lead, 380ms ease, 1.8s screen delay) and persists live tuning', () => {
    resetFinisherTuningDefaults();

    // Default calibrated real-time slow-mo durations on both Win (1.80s) and Loss (1.57s) finishers
    expect(FINISHER_SLOWMO_DEFAULT_EXTRA_MS).toBe(520);
    expect(SLOWMO_HOLD_MS).toBe(FINISHER_SLOWMO_BASE_HOLD_MS + 520);
    expect(SLOWMO_HOLD_MS).toBe(1800);
    expect(FINISHER_SLOWMO_DEFAULT_HOLD_MS).toBe(1800);
    expect(DEFEAT_BULLET_TIME_MS).toBe(FINISHER_DEFEAT_BASE_HOLD_MS + 520);
    expect(DEFEAT_BULLET_TIME_MS).toBe(1570);

    // Hold duration storage clamps [600..10000], persists, and shifts defeat hold proportionally
    expect(FinisherSlowMoHoldMsStorage.get()).toBe(1800);
    FinisherSlowMoHoldMsStorage.set(6280);
    expect(FinisherSlowMoHoldMsStorage.get()).toBe(6280);
    expect(resolveDefeatBulletTimeMs(6280)).toBe(6050);
    FinisherSlowMoHoldMsStorage.set(100);
    expect(FinisherSlowMoHoldMsStorage.get()).toBe(FINISHER_SLOWMO_HOLD_MIN_MS);
    FinisherSlowMoHoldMsStorage.set(99999);
    expect(FinisherSlowMoHoldMsStorage.get()).toBe(FINISHER_SLOWMO_HOLD_MAX_MS);

    // Bullet-time speed storage drives setBulletTime(true) dynamically
    expect(FinisherBulletSpeedStorage.get()).toBe(0.1);
    FinisherBulletSpeedStorage.set(0.05);
    setBulletTime(true);
    expect(fxClock.bulletTime).toBeCloseTo(20, 5);
    FinisherBulletSpeedStorage.set(0.25);
    setBulletTime(true);
    expect(fxClock.bulletTime).toBeCloseTo(4, 5);
    setBulletTime(false);
    expect(fxClock.bulletTime).toBe(1);

    // Finishing VFX damage weight storage defaults to 5× and drives effectiveVfxDamage & cardLaunchScaleForDamage
    expect(FinisherDamageMultStorage.get()).toBe(5);
    expect(effectiveVfxDamage(100, true)).toBe(500);
    expect(effectiveVfxDamage(100, false)).toBe(100);
    FinisherDamageMultStorage.set(3);
    expect(effectiveVfxDamage(100, true)).toBe(300);
    expect(cardLaunchScaleForDamage(100, true, FinisherDamageMultStorage.get())).toBeCloseTo(
      cardLaunchScaleForDamage(300, false),
      5,
    );

    // Reset restores shipped defaults cleanly
    resetFinisherTuningDefaults();
    expect(FinisherSlowMoHoldMsStorage.get()).toBe(1800);
    expect(FinisherBulletSpeedStorage.get()).toBe(0.1);
    expect(FinisherDamageMultStorage.get()).toBe(5);
    expect(FinisherNormalLeadMsStorage.get()).toBe(80);
    expect(FinisherSlowMoEaseMsStorage.get()).toBe(380);
    expect(FinisherBannerDelayMsStorage.get()).toBe(1800);
  });

  it('honors live FinisherSlowMoHoldMsStorage changes in KillCamOverlay and DefeatFreezeOverlay', () => {
    jest.useFakeTimers();
    jest.spyOn(band, 'slowMoDefeat').mockImplementation(() => {});
    jest.spyOn(band, 'playKillCamRiser').mockImplementation(() => {});
    jest.spyOn(band, 'playKillCamShatter').mockImplementation(() => {});

    // Tune hold duration to 2,280 ms in Finisher Lab
    FinisherSlowMoHoldMsStorage.set(2280);
    const anchors = makeStubAnchors();
    const view = render(
      <KillCamOverlay
        ignition={makeIgnition({ id: 505 })}
        victory
        stars={3}
        endReason="defeated"
        isBoss={false}
        cinemaMode="full"
        triggerNow={true}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
      />,
    );
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);

    act(() => {
      jest.advanceTimersByTime(2280 + SLOWMO_RELEASE_MS - 40);
    });
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);

    act(() => {
      jest.advanceTimersByTime(60);
    });
    expect(fxClock.bulletTime).toBe(1);
    view.unmount();

    // DefeatFreezeOverlay defaults bullet-time hold to resolveDefeatBulletTimeMs(2280) === 2050 ms
    const onComplete = jest.fn();
    const defeatView = render(
      <DefeatFreezeOverlay
        active
        fatal={{ anchor: 'slot:4', tag: 'BOMB!', icon: 'lorc/time-bomb' }}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
        bulletTime
        onComplete={onComplete}
      />,
    );
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(onComplete).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(80);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    defeatView.unmount();

    resetFinisherTuningDefaults();
  });

  it('eases bullet-time smoothly over 380ms from 1× to 0.1×, pops finishing blows with 0ms explosion delay, and keeps KillCam unobstructed for 1.8s', () => {
    jest.useFakeTimers();
    resetFinisherTuningDefaults();
    expect(SLOWMO_BANNER_DELAY_MS).toBe(1800);
    expect(SLOWMO_EASE_IN_MS).toBe(380);
    expect(FinisherNormalLeadMsStorage.get()).toBe(80);
    expect(FinisherSlowMoEaseMsStorage.get()).toBe(380);
    expect(FinisherBannerDelayMsStorage.get()).toBe(1800);
    expect(FinisherNormalLeadMsStorage.get()).toBe(FINISHER_DEFAULT_NORMAL_LEAD_MS);
    expect(FinisherSlowMoEaseMsStorage.get()).toBe(FINISHER_DEFAULT_EASE_MS);
    expect(FinisherBannerDelayMsStorage.get()).toBe(FINISHER_DEFAULT_BANNER_DELAY_MS);

    // 1. Smooth cubic ease-out ramp in sampleBulletTimeSlow() over default 380ms
    const perfSpy = jest.spyOn(performance, 'now').mockReturnValue(1000);
    setBulletTime(true, 380);
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    expect(sampleBulletTimeSlow(1000)).toBeCloseTo(1, 3);
    const midSlow = sampleBulletTimeSlow(1190);
    expect(midSlow).toBeGreaterThan(1.5);
    expect(midSlow).toBeLessThan(TARANTINO_BULLET_TIME_SLOW);
    expect(sampleBulletTimeSlow(1380)).toBeCloseTo(TARANTINO_BULLET_TIME_SLOW, 4);
    perfSpy.mockRestore();
    setBulletTime(false);

    // 2. Finishing-blow weapon bursts erupt immediately (0 ms explosionDelayMs) right on Tap 3!
    const anchors = makeStubAnchors();
    const finScript = scriptFor(
      [{ id: 901, type: 'blast', amount: 30, slots: [4], source: 'weapon:blast-powder' }],
      { weapons: [{ id: 'blast-powder', name: 'Blast Powder' }], isFinishingBlow: true },
    );
    const finBeats = finScript.segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
    const { bursts } = buildDopamineBursts(finBeats, anchors);
    expect(bursts[0]?.explosionDelayMs).toBe(0);

    // 3. With Hold = 1.80s and Screen Delay = 1.80s, standard win stays 100% unobstructed through full hold!
    jest.spyOn(band, 'slowMoDefeat').mockImplementation(() => {});
    jest.spyOn(band, 'playKillCamRiser').mockImplementation(() => {});
    jest.spyOn(band, 'playKillCamShatter').mockImplementation(() => {});
    const defaultView = render(
      <KillCamOverlay
        ignition={makeIgnition({ id: 706 })}
        victory
        stars={3}
        endReason="defeated"
        damageReceived={0}
        mistakes={0}
        isBoss={false}
        cinemaMode="full"
        triggerNow={true}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
      />,
    );
    act(() => {
      jest.advanceTimersByTime(1750);
    });
    expect(defaultView.getByTestId('kill-cam-skip-hint')).toBeTruthy();
    expect(defaultView.queryByTestId('kill-cam-headline')).toBeNull();
    defaultView.unmount();

    // 3b. When hold extends past 1.8s (e.g. 3.3s), KillCam hides FLAWLESS VICTORY for 1.8s then reveals cleanly!
    const view = render(
      <KillCamOverlay
        ignition={makeIgnition({ id: 707 })}
        victory
        stars={3}
        endReason="defeated"
        damageReceived={0}
        mistakes={0}
        isBoss={false}
        holdMs={3300}
        cinemaMode="full"
        triggerNow={true}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
      />,
    );
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(view.getByTestId('kill-cam-skip-hint')).toBeTruthy();
    expect(view.queryByTestId('kill-cam-headline')).toBeNull();
    act(() => {
      jest.advanceTimersByTime(1200);
    });
    expect(view.queryByTestId('kill-cam-headline')).toBeNull();

    // Right after 1.8s (t = 1820ms): Victory Seal glides in cleanly!
    act(() => {
      jest.advanceTimersByTime(120);
    });
    expect(view.getByTestId('kill-cam-headline')).toHaveTextContent('FLAWLESS VICTORY!');
    view.unmount();

    // 4. When Screen Delay is set to Off (-1), mid-screen banner stays hidden for the entire hold!
    FinisherBannerDelayMsStorage.set(FINISHER_BANNER_DELAY_OFF);
    const offView = render(
      <KillCamOverlay
        ignition={makeIgnition({ id: 708 })}
        victory
        stars={3}
        endReason="defeated"
        damageReceived={0}
        mistakes={0}
        isBoss={false}
        holdMs={3300}
        cinemaMode="full"
        triggerNow={true}
        anchors={anchors}
        stageSize={{ w: 390, h: 844 }}
        enabled
      />,
    );
    act(() => {
      jest.advanceTimersByTime(2500);
    });
    expect(offView.queryByTestId('kill-cam-headline')).toBeNull();
    expect(offView.getByTestId('kill-cam-skip-hint')).toBeTruthy();
    offView.unmount();

    resetFinisherTuningDefaults();
  });
});
