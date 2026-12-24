/**
 * Tarantino 0.1× Battle-End Finisher Tests: fxClock.bulletTime, KillCamOverlay,
 * DefeatFreezeOverlay, music muffle/bloom, and live Finisher Lab tuning persistence.
 */
import React from 'react';
import { act } from '@testing-library/react-native';
import { band } from '@/audio';
import { chip } from '@/audio/chip';
import { fxClock,setBulletTime } from '@/fx/clock';
import DefeatFreezeOverlay from '@/fx/DefeatFreezeOverlay';
import { makeMood,makeStubAnchors as stubAnchors } from './testUtils/audioFxTestHarness';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const makeAnchors = () => stubAnchors({ foe: { x: 280, y: 80, w: 68, h: 68 }, board: { x: 20, y: 220, w: 340, h: 360 }, 'slot:4': { x: 140, y: 310, w: 92, h: 88 } });
const defeatEl = (over: Partial<React.ComponentProps<typeof DefeatFreezeOverlay>> = {}) => (
  <DefeatFreezeOverlay active fatal={{ anchor: 'slot:4', tag: 'BOMB!', icon: 'lorc/time-bomb' }} anchors={makeAnchors()} stageSize={{ w: 390, h: 844 }} enabled bulletTime onComplete={jest.fn()} {...over} />
);
const silenceKillCamAudio = () => {
  for (const m of ['slowMoDefeat', 'playKillCamRiser', 'playKillCamShatter'] as const) jest.spyOn(band, m).mockImplementation(() => {});
};

describe('Tarantino 0.1× Battle-End Finisher', () => {
  beforeEach(() => { fxClock.slow = 1; setBulletTime(false); band.unmuffleMusic(0.05, 0.96); });
  afterEach(() => { fxClock.slow = 1; setBulletTime(false); jest.restoreAllMocks(); jest.useRealTimers(); });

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
});
