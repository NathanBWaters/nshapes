/**
 * Tarantino 0.1× Battle-End Finisher Tests: fxClock.bulletTime, KillCamOverlay,
 * DefeatFreezeOverlay, music muffle/bloom, and live Finisher Lab tuning persistence.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { band } from '@/audio';
import { chip } from '@/audio/chip';
import {
  effectiveCanvasSlow, fxClock, fxMs, KillCamOverlay, sampleBulletTimeSlow, scriptFor,
  setBulletTime, SLOWMO_HOLD_MS, SLOWMO_RELEASE_MS, TARANTINO_BULLET_TIME_SLOW,
} from '@/adventure/fx';
import { SLOWMO_BANNER_DELAY_MS, SLOWMO_BOSS_EXTRA_HOLD_MS, SLOWMO_EASE_IN_MS, SLOWMO_SKIP_GUARD_MS, SLOWMO_SKIP_HINT_MS } from '@/adventure/fx/KillCamOverlay';
import { scaleCanvasFrameDtMs } from '@/adventure/fx/dopamineMax/DopamineCanvas.web';
import { buildDopamineBursts, cardLaunchScaleForDamage, effectiveVfxDamage } from '@/adventure/fx/dopamineMax';
import DefeatFreezeOverlay, { DEFEAT_BULLET_TIME_MS, DEFEAT_FREEZE_REDUCED_MS } from '@/adventure/components/DefeatFreezeOverlay';
import {
  FINISHER_BANNER_DELAY_OFF, FINISHER_DEFAULT_BANNER_DELAY_MS, FINISHER_DEFAULT_EASE_MS, FINISHER_DEFAULT_NORMAL_LEAD_MS,
  FINISHER_DEFEAT_BASE_HOLD_MS, FINISHER_SLOWMO_BASE_HOLD_MS, FINISHER_SLOWMO_DEFAULT_EXTRA_MS, FINISHER_SLOWMO_DEFAULT_HOLD_MS,
  FINISHER_SLOWMO_HOLD_MAX_MS, FINISHER_SLOWMO_HOLD_MIN_MS, FinisherBannerDelayMsStorage, FinisherBulletSpeedStorage,
  FinisherDamageMultStorage, FinisherNormalLeadMsStorage, FinisherSlowMoEaseMsStorage, FinisherSlowMoHoldMsStorage,
  resetFinisherTuningDefaults, resolveDefeatBulletTimeMs,
} from '@/utils/fxSettingsStorage';
import type { SetIgnition } from '@/adventure/types';
import { makeIgnition as baseIgnition, makeMood, makeStubAnchors as stubAnchors } from './testUtils/audioFxTestHarness';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const makeAnchors = () => stubAnchors({ foe: { x: 280, y: 80, w: 68, h: 68 }, board: { x: 20, y: 220, w: 340, h: 360 }, 'slot:4': { x: 140, y: 310, w: 92, h: 88 } });
const makeIgnition = (over: Partial<SetIgnition> = {}) => baseIgnition({ foeName: 'Sparring Dummy', turnDamage: 420, ...over });
const killCamEl = (over: Partial<React.ComponentProps<typeof KillCamOverlay>> = {}) => (
  <KillCamOverlay ignition={makeIgnition()} victory stars={3} endReason="defeated" damageReceived={0} mistakes={0} isBoss={false} cinemaMode="full" triggerNow anchors={makeAnchors()} stageSize={{ w: 390, h: 844 }} enabled {...over} />
);
const defeatEl = (over: Partial<React.ComponentProps<typeof DefeatFreezeOverlay>> = {}) => (
  <DefeatFreezeOverlay active fatal={{ anchor: 'slot:4', tag: 'BOMB!', icon: 'lorc/time-bomb' }} anchors={makeAnchors()} stageSize={{ w: 390, h: 844 }} enabled bulletTime onComplete={jest.fn()} {...over} />
);
const silenceKillCamAudio = () => {
  for (const m of ['slowMoDefeat', 'playKillCamRiser', 'playKillCamShatter'] as const) jest.spyOn(band, m).mockImplementation(() => {});
};

describe('Tarantino 0.1× Battle-End Finisher', () => {
  beforeEach(() => { fxClock.slow = 1; setBulletTime(false); band.unmuffleMusic(0.05, 0.96); });
  afterEach(() => { fxClock.slow = 1; setBulletTime(false); jest.restoreAllMocks(); jest.useRealTimers(); });

  it('scales Canvas2D frame dt to exact 0.1× via fxClock.bulletTime while keeping fxMs wall-clock accurate', () => {
    expect([fxClock.bulletTime, effectiveCanvasSlow()]).toEqual([1, 1]);
    expect(scaleCanvasFrameDtMs(16, effectiveCanvasSlow())).toBeCloseTo(16, 4);
    setBulletTime(true);
    expect([fxClock.bulletTime, fxClock.slow, fxMs(1000), effectiveCanvasSlow()]).toEqual([TARANTINO_BULLET_TIME_SLOW, 1, 1000, 10]);
    expect(scaleCanvasFrameDtMs(16, effectiveCanvasSlow())).toBeCloseTo(1.6, 4);
    setBulletTime(false);
    expect([fxClock.bulletTime, effectiveCanvasSlow()]).toEqual([1, 1]);
  });

  it('engages 0.1× bullet-time on KillCamOverlay impact and restores 1.0× cleanly on hold end, tap-skip, and unmount', () => {
    jest.useFakeTimers(); silenceKillCamAudio();
    const [finaleSpy, onSkip, ignition] = [jest.spyOn(band, 'finale').mockImplementation(() => {}), jest.fn(), makeIgnition()];
    const view = render(killCamEl({ ignition, triggerNow: false, onSkip }));
    expect(fxClock.bulletTime).toBe(1);
    view.rerender(killCamEl({ ignition, triggerNow: true, onSkip }));
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    advance(SLOWMO_HOLD_MS + SLOWMO_RELEASE_MS - 50); expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    advance(60); expect(fxClock.bulletTime).toBe(1);
    view.unmount();

    const bossView = render(killCamEl({ ignition: makeIgnition({ id: 88, isBossOrElite: true }), isBoss: true, onSkip }));
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    advance(SLOWMO_SKIP_GUARD_MS + 10);
    fireEvent.press(bossView.getByTestId('kill-cam-overlay'));
    expect([fxClock.bulletTime, onSkip.mock.calls.length]).toEqual([1, 1]);
    expect(finaleSpy).toHaveBeenCalledWith(true);
    bossView.unmount();

    const unmountView = render(killCamEl({ ignition: makeIgnition({ id: 99 }), stars: 2, isBoss: true }));
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    advance(SLOWMO_HOLD_MS + SLOWMO_BOSS_EXTRA_HOLD_MS - 100);
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    unmountView.unmount();
    expect(fxClock.bulletTime).toBe(1);
  });

  it('engages 0.1× bullet-time + crimson letterbox + slash on Tarantino DefeatFreezeOverlay and supports tap-to-skip', () => {
    jest.useFakeTimers();
    const [onComplete, reducedDone] = [jest.fn(), jest.fn()];
    const view = render(defeatEl({ durationMs: DEFEAT_BULLET_TIME_MS, onComplete }));
    expect([fxClock.bulletTime, Boolean(view.getByTestId('defeat-freeze-letterbox-top')), Boolean(view.getByTestId('defeat-freeze-letterbox-bottom')), Boolean(view.getByTestId('defeat-freeze-slash'))]).toEqual([TARANTINO_BULLET_TIME_SLOW, true, true, true]);
    fireEvent.press(view.getByTestId('defeat-freeze-overlay'));
    expect([onComplete.mock.calls.length, fxClock.bulletTime]).toEqual([0, TARANTINO_BULLET_TIME_SLOW]);

    advance(SLOWMO_SKIP_HINT_MS + 10);
    expect(view.getByTestId('defeat-freeze-skip-hint')).toBeTruthy();
    fireEvent.press(view.getByTestId('defeat-freeze-overlay'));
    expect([onComplete.mock.calls.length, fxClock.bulletTime]).toEqual([1, 1]);
    view.unmount();

    const reducedView = render(defeatEl({ reduced: true, durationMs: DEFEAT_BULLET_TIME_MS, onComplete: reducedDone }));
    expect([fxClock.bulletTime, reducedView.queryByTestId('defeat-freeze-letterbox-top')]).toEqual([1, null]);
    advance(DEFEAT_FREEZE_REDUCED_MS + 10);
    expect(reducedDone).toHaveBeenCalledTimes(1);
    reducedView.unmount();
  });

  it('keeps battle music at full tempo and locks underwater low-pass muffle on slowMoDefeat, then blooms right back on finale', () => {
    const [filterSpy, levelSpy, haltSpy] = [jest.spyOn(chip, 'setMusicFilter'), jest.spyOn(chip, 'setMusicLevel'), jest.spyOn(band, 'halt')];
    jest.spyOn(band, 'isPlaying', 'get').mockReturnValue(true);

    band.slowMoDefeat({ boss: false });
    expect([band.isMuffled, haltSpy.mock.calls.length]).toEqual([true, 0]);
    expect(filterSpy).toHaveBeenCalledWith(260, 0.09);
    expect(levelSpy).toHaveBeenCalledWith(0.62, 0.14);

    filterSpy.mockClear(); levelSpy.mockClear();
    band.setMood(makeMood({ status: 'won', hearts: 3, timeLeft: 30, timeTotal: 60, foeHp: 0, wave: 1, waves: 1, combo: 4, weapons: ['blast-powder'] }));
    expect([filterSpy.mock.calls.length, levelSpy.mock.calls.length, band.isMuffled]).toEqual([0, 0, true]);

    band.finale(true);
    expect([band.isMuffled, haltSpy.mock.calls.length]).toEqual([false, 0]);
    expect(filterSpy).toHaveBeenCalledWith(18000, 0.18);
    expect(levelSpy).toHaveBeenCalledWith(0.96, 0.22);

    filterSpy.mockClear(); levelSpy.mockClear();
    band.slowMoDefeat({ defeat: true });
    expect([band.isMuffled, haltSpy.mock.calls.length]).toEqual([true, 0]);
    expect(filterSpy).toHaveBeenCalledWith(230, 0.09);
    expect(levelSpy).toHaveBeenCalledWith(0.56, 0.14);

    band.finale(false);
    expect([band.isMuffled, haltSpy.mock.calls.length]).toEqual([false, 0]);
    expect(filterSpy).toHaveBeenCalledWith(18000, 0.18);
    expect(levelSpy).toHaveBeenCalledWith(0.76, 0.22);
  });

  it('uses calibrated Finisher defaults (1.80s hold, 0.1× slow-mo, 5× weight, 80ms lead, 380ms ease, 1.8s screen delay) and persists live tuning', () => {
    resetFinisherTuningDefaults();
    expect([FINISHER_SLOWMO_DEFAULT_EXTRA_MS, SLOWMO_HOLD_MS, FINISHER_SLOWMO_DEFAULT_HOLD_MS, DEFEAT_BULLET_TIME_MS, FinisherSlowMoHoldMsStorage.get()]).toEqual([520, FINISHER_SLOWMO_BASE_HOLD_MS + 520, 1800, FINISHER_DEFEAT_BASE_HOLD_MS + 520, 1800]);
    expect([SLOWMO_HOLD_MS, DEFEAT_BULLET_TIME_MS]).toEqual([1800, 1570]);

    for (const [setVal, getExp] of [[6280, 6280], [100, FINISHER_SLOWMO_HOLD_MIN_MS], [99999, FINISHER_SLOWMO_HOLD_MAX_MS]] as const) {
      FinisherSlowMoHoldMsStorage.set(setVal);
      expect(FinisherSlowMoHoldMsStorage.get()).toBe(getExp);
    }
    expect([resolveDefeatBulletTimeMs(6280), FinisherBulletSpeedStorage.get()]).toEqual([6050, 0.1]);

    for (const [spd, expected] of [[0.05, 20], [0.25, 4]] as const) {
      FinisherBulletSpeedStorage.set(spd); setBulletTime(true);
      expect(fxClock.bulletTime).toBeCloseTo(expected, 5);
    }
    setBulletTime(false);
    expect([fxClock.bulletTime, FinisherDamageMultStorage.get(), effectiveVfxDamage(100, true), effectiveVfxDamage(100, false)]).toEqual([1, 5, 500, 100]);
    FinisherDamageMultStorage.set(3);
    expect(effectiveVfxDamage(100, true)).toBe(300);
    expect(cardLaunchScaleForDamage(100, true, FinisherDamageMultStorage.get())).toBeCloseTo(cardLaunchScaleForDamage(300, false), 5);

    resetFinisherTuningDefaults();
    expect([FinisherSlowMoHoldMsStorage.get(), FinisherBulletSpeedStorage.get(), FinisherDamageMultStorage.get(), FinisherNormalLeadMsStorage.get(), FinisherSlowMoEaseMsStorage.get(), FinisherBannerDelayMsStorage.get()]).toEqual([1800, 0.1, 5, 80, 380, 800]);
  });

  it('honors live FinisherSlowMoHoldMsStorage changes in KillCamOverlay and DefeatFreezeOverlay', () => {
    jest.useFakeTimers(); silenceKillCamAudio();
    FinisherSlowMoHoldMsStorage.set(2280);
    const view = render(killCamEl({ ignition: makeIgnition({ id: 505 }) }));
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    advance(2280 + SLOWMO_RELEASE_MS - 40); expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    advance(60); expect(fxClock.bulletTime).toBe(1);
    view.unmount();

    const onComplete = jest.fn();
    const defeatView = render(defeatEl({ onComplete }));
    advance(2000); expect(onComplete).not.toHaveBeenCalled();
    advance(80); expect(onComplete).toHaveBeenCalledTimes(1);
    defeatView.unmount(); resetFinisherTuningDefaults();
  });

  it('eases bullet-time smoothly over 380ms from 1× to 0.1×, pops finishing blows with 0ms explosion delay, and mounts KillCam banner cleanly on default wins', () => {
    jest.useFakeTimers(); resetFinisherTuningDefaults();
    expect([SLOWMO_BANNER_DELAY_MS, SLOWMO_EASE_IN_MS, FinisherNormalLeadMsStorage.get(), FinisherSlowMoEaseMsStorage.get(), FinisherBannerDelayMsStorage.get()]).toEqual([800, 380, FINISHER_DEFAULT_NORMAL_LEAD_MS, FINISHER_DEFAULT_EASE_MS, FINISHER_DEFAULT_BANNER_DELAY_MS]);

    const perfSpy = jest.spyOn(performance, 'now').mockReturnValue(1000);
    setBulletTime(true, 380);
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW);
    expect(sampleBulletTimeSlow(1000)).toBeCloseTo(1, 3);
    const mid = sampleBulletTimeSlow(1190);
    expect(mid > 1.5 && mid < TARANTINO_BULLET_TIME_SLOW).toBe(true);
    expect(sampleBulletTimeSlow(1380)).toBeCloseTo(TARANTINO_BULLET_TIME_SLOW, 4);
    perfSpy.mockRestore(); setBulletTime(false);

    const finBeats = scriptFor([{ id: 901, type: 'blast', amount: 30, slots: [4], source: 'weapon:blast-powder' }], { weapons: [{ id: 'blast-powder', name: 'Blast Powder' }], isFinishingBlow: true }).segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
    expect(buildDopamineBursts(finBeats, makeAnchors()).bursts[0]?.explosionDelayMs).toBe(0);

    silenceKillCamAudio();
    // Standard non-boss win (1800ms hold): unobstructed for first 750ms, then headline mounts at 800ms!
    const defaultView = render(killCamEl({ ignition: makeIgnition({ id: 706 }) }));
    advance(750);
    expect([Boolean(defaultView.getByTestId('kill-cam-skip-hint')), defaultView.queryByTestId('kill-cam-headline')]).toEqual([true, null]);
    advance(100);
    expect(defaultView.getByTestId('kill-cam-headline')).toHaveTextContent('FLAWLESS VICTORY!');
    defaultView.unmount();

    const view = render(killCamEl({ ignition: makeIgnition({ id: 707 }), holdMs: 3300 }));
    advance(500); expect([Boolean(view.getByTestId('kill-cam-skip-hint')), view.queryByTestId('kill-cam-headline')]).toEqual([true, null]);
    advance(350); expect(view.getByTestId('kill-cam-headline')).toHaveTextContent('FLAWLESS VICTORY!');
    view.unmount();

    FinisherBannerDelayMsStorage.set(FINISHER_BANNER_DELAY_OFF);
    const offView = render(killCamEl({ ignition: makeIgnition({ id: 708 }), holdMs: 3300 }));
    advance(2500);
    expect([offView.queryByTestId('kill-cam-headline'), Boolean(offView.getByTestId('kill-cam-skip-hint'))]).toEqual([null, true]);
    offView.unmount(); resetFinisherTuningDefaults();
  });
});
