/**
 * Verification suite for the Audio Studio & Unified AudioConfig system:
 * AudioConfigStore lifecycle, JSON export/import, live DSP integration,
 * SettingsSheet sliders, 7-tab AudioStudio UI, and K-weighted LUFS Auto-Balancer.
 */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import {
  AUTO_BALANCE_PROFILE_IDS, AUTO_BALANCE_PROFILES,
  applyAutoBalanceDspPreset, applyKWeighting, measureAudioLoudness, solveLinearGain,
} from '@/audio/autoBalance';
import { AudioConfigStore, FACTORY_AUDIO_CONFIG, resetAudioConfigForTests } from '@/audio/config';
import { biomeToAmbienceKind } from '@/audio/ambience';
import { band, CUE_NAMES } from '@/audio/band';
import { chip, MASTER_BUS, SFX_TIER_GAINS } from '@/audio/chip';
import { direct, NO_ALERTS } from '@/audio/director';
import { DRUM_IDS, drum, INSTRUMENT_IDS } from '@/audio/instruments';
import { ARRANGEMENTS, getActiveArrangement } from '@/audio/songs';
import { themeOf } from '@/audio/themes';
import { WEAPON_VOICES } from '@/audio/voices';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { SettingsSheet } from '@/components/SettingsSheet';
import { AudioStudio } from '@/components/audio-studio';
import { makeMood, withAudioCtx } from './testUtils/audioFxTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

beforeEach(() => resetAudioConfigForTests());
afterEach(() => { cleanup(); resetAudioConfigForTests(); });

describe('AudioConfigStore & live engine integration', () => {
  it('covers every arrangement, weapon, cue, instrument, drum, and factory constant cleanly', () => {
    expect([
      FACTORY_AUDIO_CONFIG.schemaVersion, FACTORY_AUDIO_CONFIG.master.gain, FACTORY_AUDIO_CONFIG.buses.sfxTierGains,
      Object.keys(FACTORY_AUDIO_CONFIG.arrangements).sort(), Object.keys(FACTORY_AUDIO_CONFIG.weapons).sort(),
      Object.keys(FACTORY_AUDIO_CONFIG.cues).sort(), Object.keys(FACTORY_AUDIO_CONFIG.instruments).sort(),
      Object.keys(FACTORY_AUDIO_CONFIG.drums.voices).sort(),
    ]).toEqual([
      1, MASTER_BUS.gain, SFX_TIER_GAINS, Object.keys(ARRANGEMENTS).sort(), Object.keys(WEAPON_VOICES).sort(),
      [...CUE_NAMES].sort(), [...INSTRUMENT_IDS].sort(), [...DRUM_IDS].sort(),
    ]);
  });

  it('persists saved configs across reload & Reset Game, supports Revert, Section Reset, and A/B Compare', () => {
    AudioConfigStore.update(d => { d.volumes.music = 0.55; d.arrangements.boss.bpm = 162; });
    expect(AudioConfigStore.isDirty()).toBe(true);
    expect(AudioConfigStore.getModifiedSections()).toEqual(expect.arrayContaining(['volumes', 'arrangements']));

    AudioConfigStore.setComparingFactory(true);
    expect([AudioConfigStore.getActive().volumes.music, AudioConfigStore.getActive().arrangements.boss.bpm, AudioConfigStore.getDraft().arrangements.boss.bpm]).toEqual([1, 148, 162]);
    AudioConfigStore.setComparingFactory(false);
    expect(AudioConfigStore.getActive().arrangements.boss.bpm).toBe(162);

    AudioConfigStore.save();
    expect(AudioConfigStore.isDirty()).toBe(false);
    AudioConfigStore.reload();
    expect([AudioConfigStore.getActive().volumes.music, AudioConfigStore.getActive().arrangements.boss.bpm]).toEqual([0.55, 162]);

    AudioConfigStore.update(d => { d.volumes.sfx = 0.2; });
    expect(AudioConfigStore.isDirty()).toBe(true);
    AudioConfigStore.revert();
    expect([AudioConfigStore.isDirty(), AudioConfigStore.getActive().volumes.sfx, AudioConfigStore.getActive().volumes.music]).toEqual([false, 1, 0.55]);

    AudioConfigStore.resetSection('arrangements');
    expect([AudioConfigStore.getActive().arrangements.boss.bpm, AudioConfigStore.getActive().volumes.music]).toEqual([148, 0.55]);
  });

  it('round-trips full JSON, accepts partial JSON, rejects malformed input, and clamps out-of-range values', () => {
    AudioConfigStore.update(d => {
      d.volumes.master = 0.72; d.weapons['blast-powder'].enabled = false; d.weapons['blast-powder'].inst = 'celesta';
      d.cues.parry.pitchShift = 5; d.instruments.bell.vol = 0.45; d.drums.voices.kick.pitchStart = 180;
    });
    const exported = AudioConfigStore.exportJson(true);
    AudioConfigStore.reset({ save: true });
    expect(AudioConfigStore.getActive().volumes.master).toBe(1);

    expect(AudioConfigStore.importJson(exported, { save: true })).toMatchObject({ ok: true, mode: 'full' });
    const active = AudioConfigStore.getActive();
    expect(active.weapons['blast-powder']).toMatchObject({ enabled: false, inst: 'celesta' });
    expect([active.volumes.master, active.cues.parry.pitchShift, active.instruments.bell.vol, active.drums.voices.kick.pitchStart]).toEqual([0.72, 5, 0.45, 180]);

    const partial = AudioConfigStore.importJson(JSON.stringify({ volumes: { sfx: 99, music: -5 }, arrangements: { meadow: { bpm: 999, mode: 'invalid-mode' } } }));
    expect(partial).toMatchObject({ ok: true, mode: 'partial' });
    expect(AudioConfigStore.getActive().volumes).toMatchObject({ sfx: 1, music: 0, master: 0.72 });
    expect(AudioConfigStore.getActive().arrangements.meadow).toMatchObject({ bpm: 240, mode: 'ionian' });
    for (const bad of ['', '{ bad json', '[]', '{"schemaVersion": 99}', '{"unknownKey": 1}']) expect(AudioConfigStore.importJson(bad).ok).toBe(false);
  });

  it('applies live config edits to chip DSP nodes, director statuses, weapons, cues, drums, evolutions & ambience', () => {
    withAudioCtx({}, () => {
      AudioConfigStore.update(d => { d.volumes.master = 0.5; d.volumes.sfx = 0.5; d.buses.sfxTierGains.S = 1.4; });
      expect(chip.master?.gain.value).toBeCloseTo(MASTER_BUS.gain * 0.5, 4);
      expect(chip.sfxBus?.gain.value).toBeCloseTo(0.6 * 0.5, 4);
      expect(chip.sfxTiers.S?.gain.value).toBeCloseTo(1.4, 4);

      const beforeFire = chip.voiceCount;
      AudioConfigStore.update(d => { d.weapons['blast-powder'].stingEnabled = false; });
      band.fire('blast-powder');
      expect(chip.voiceCount).toBe(beforeFire);
      AudioConfigStore.update(d => { d.weapons['blast-powder'].stingEnabled = true; });
      band.fire('blast-powder');
      expect(chip.voiceCount).toBeGreaterThan(beforeFire);

      const beforeCue = chip.voiceCount;
      AudioConfigStore.update(d => { d.cues.parry.enabled = false; });
      band.cue('parry');
      expect(chip.voiceCount).toBe(beforeCue);

      const beforeDrum = chip.voiceCount;
      AudioConfigStore.update(d => { d.drums.voices.kick.enabled = false; });
      drum('kick', 1.1, 1, 'sfx');
      expect(chip.voiceCount).toBe(beforeDrum);
    });

    const dangerMood = makeMood({ hearts: 1, maxHearts: 4, timeLeft: 5, foeHp: 0.1, frozen: true, alerts: { ...NO_ALERTS, bombSoon: true, cursed: 2 } });
    AudioConfigStore.update(d => {
      d.statuses.heartbeat.enabled = false; d.statuses.clockRace.enabled = false; d.statuses.clockTick.enabled = false;
      d.statuses.finisherRoll.enabled = false; d.statuses.frozen.enabled = false; d.statuses.alerts.bombSoon.enabled = false;
      d.arrangements.meadow.bpm = 142;
      d.evolutions.overrides[WEAPON_EVOLUTIONS[0].id] = { lift: 9, groove: 'march', companionInst: 'organ' };
      d.ambience.biomeMap.meadow = 'campfire';
    });
    expect(direct(dangerMood)).toMatchObject({ heartbeat: false, clock: 0, finisher: false, frozen: false, alerts: { bombSoon: false, cursed: 2 } });
    expect(themeOf(WEAPON_EVOLUTIONS[0].id)).toMatchObject({ lift: 9, groove: 'march' });
    expect([getActiveArrangement('meadow').bpm, themeOf(WEAPON_EVOLUTIONS[0].id).insts[1], biomeToAmbienceKind('meadow')]).toEqual([142, 'organ', 'campfire']);
  });
});

describe('SettingsSheet volume sliders & 7-tab AudioStudio UI', () => {
  it('renders inline volume sliders and Audio Studio launcher inside SettingsSheet', () => {
    const { getByTestId, queryByTestId } = render(<SettingsSheet visible onClose={jest.fn()} />);
    for (const id of ['options-volume-sliders', 'options-vol-master', 'options-vol-music', 'options-vol-sfx', 'options-vol-ambience']) expect(getByTestId(id)).toBeTruthy();
    fireEvent.press(getByTestId('options-vol-master-dec'));
    expect([AudioConfigStore.getActive().volumes.master < 1, AudioConfigStore.isDirty(), queryByTestId('audio-studio-sheet')]).toEqual([true, false, null]);
    fireEvent.press(getByTestId('options-audio-studio'));
    expect([Boolean(getByTestId('audio-studio-sheet')), Boolean(getByTestId('audio-studio-root'))]).toEqual([true, true]);
  });

  it('navigates all 7 tabs, toggles A/B compare, copies JSON, and imports JSON cleanly', async () => {
    const { getByTestId, findByTestId } = render(<AudioStudio standalone={false} />);
    for (const id of ['studio-vol-master', 'studio-autobalance-run', 'studio-mb-pocket-hz', 'studio-check']) expect(getByTestId(id)).toBeTruthy();
    for (const expected of [true, false]) {
      fireEvent.press(getByTestId('studio-ab-compare'));
      expect(AudioConfigStore.isComparingFactory()).toBe(expected);
    }

    const tabs: [string, string[]][] = [
      ['studio-tab-stage', ['studio-mix', 'studio-status-heartbeat']],
      ['studio-tab-worlds', ['studio-arr-meadow-bpm']],
      ['studio-tab-weapons', ['studio-weapons-search', 'studio-weapon-blast-powder']],
      ['studio-tab-cues', ['studio-cues-search', 'studio-fighter-Orange Tabby', 'studio-cue-parry']],
      ['studio-tab-synth', ['studio-key-C4']],
    ];
    for (const [tabId, expected] of tabs) {
      fireEvent.press(getByTestId(tabId));
      for (const id of expected) expect(getByTestId(id)).toBeTruthy();
    }

    fireEvent.press(getByTestId('studio-tab-json'));
    fireEvent.press(getByTestId('studio-copy-json'));
    expect(await findByTestId('studio-json-preview')).toBeTruthy();
    fireEvent.changeText(getByTestId('studio-import-input'), JSON.stringify({ volumes: { ambience: 0.35 } }));
    fireEvent.press(getByTestId('studio-import-apply-save'));
    expect([AudioConfigStore.getActive().volumes.ambience, AudioConfigStore.isDirty()]).toEqual([0.35, false]);
  });
});

describe('Algorithmic K-Weighted LUFS Auto-Balancer & Music Balance DSP', () => {
  const makeSine = (freqHz: number, sr: number, sec: number, amp = 0.5) => {
    const out = new Float32Array(Math.round(sr * sec));
    for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sr);
    return out;
  };

  it('ITU-R BS.1770 K-weighting emphasizes ear-sensitive high-mids (+4 dB shelf) and cuts sub-40 Hz rumble', () => {
    const sr = 44100;
    const [sub30, mid250, high3k] = [30, 250, 3000].map(hz => measureAudioLoudness([makeSine(hz, sr, 1.0, 0.4)], sr));
    expect([
      high3k.lufs - mid250.lufs > 3.0 && high3k.lufs - mid250.lufs < 5.0,
      sub30.lufs < mid250.lufs - 1.5, high3k.harshnessDb > 2, mid250.harshnessDb,
      high3k.effectiveLufs > high3k.lufs, measureAudioLoudness([new Float32Array(sr)], sr).lufs, applyKWeighting(new Float32Array(64), sr).length,
    ]).toEqual([true, true, true, 0, true, -100, 64]);
  });

  it('shortSignal gating ignores trailing silence so brief weapon stings measure accurately', () => {
    const sr = 22050;
    const burst = makeSine(880, sr, 0.2, 0.35);
    const padded = new Float32Array(sr * 1.2);
    padded.set(burst, Math.round(sr * 0.05));
    expect(Math.abs(measureAudioLoudness([burst], sr, { shortSignal: true }).lufs - measureAudioLoudness([padded], sr, { shortSignal: true }).lufs)).toBeLessThan(1.5);
  });

  it('solveLinearGain hits target LUFS accurately and enforces safe gain bounds', () => {
    const cut = solveLinearGain(1.0, -20.0, -26.0, 0.2, 2.0);
    expect(cut.nextGain).toBeCloseTo(0.501, 2);
    expect(cut.deltaDb).toBeCloseTo(-6.0, 1);
    expect([solveLinearGain(1.0, -45.0, -20.0, 0.4, 1.65).nextGain, solveLinearGain(1.0, -5.0, -35.0, 0.45, 1.65).nextGain]).toEqual([1.65, 0.45]);
  });

  it('defines all 4 Auto-Balance profiles with monotonic SFX tiers and calibrated factory defaults', () => {
    expect(AUTO_BALANCE_PROFILE_IDS).toEqual(['cardFocus', 'arcade', 'chill', 'sfxPriority']);
    for (const id of AUTO_BALANCE_PROFILE_IDS) {
      const p = AUTO_BALANCE_PROFILES[id];
      const t = p.sfxTierTargetsLufs;
      expect([p.musicBalance.pocketGainDb < 0, t.S > t.A && t.A > t.B && t.B > t.C, applyAutoBalanceDspPreset(FACTORY_AUDIO_CONFIG, id).musicBalance]).toEqual([true, true, p.musicBalance]);
    }
    expect([
      FACTORY_AUDIO_CONFIG.arrangements.meadow.leadVol, FACTORY_AUDIO_CONFIG.arrangements.meadow.leadVol < 0.42,
      FACTORY_AUDIO_CONFIG.musicBalance.pocketGainDb < 0, FACTORY_AUDIO_CONFIG.musicBalance.chipLeadLpfHz < 8000,
      FACTORY_AUDIO_CONFIG.musicBalance.leadStackDuck > 0, AudioConfigStore.importJson(JSON.stringify({ volumes: { music: 0.7 } })).ok,
      AudioConfigStore.getActive().musicBalance,
    ]).toEqual([ARRANGEMENTS.meadow.leadVol, true, true, true, true, true, FACTORY_AUDIO_CONFIG.musicBalance]);
  });

  it('wires musicPocket filter on musicBus and applies live musicBalance DSP updates cleanly', () => {
    withAudioCtx({}, mock => {
      const peaking = mock.filters.filter(f => f.type === 'peaking');
      expect([peaking.length >= 2, peaking[0].frequency.value, peaking[1].frequency.value, peaking[1].gain.value]).toEqual([true, 4000, FACTORY_AUDIO_CONFIG.musicBalance.pocketHz, FACTORY_AUDIO_CONFIG.musicBalance.pocketGainDb]);
      AudioConfigStore.update(d => { d.musicBalance.pocketHz = 3300; d.musicBalance.pocketGainDb = -4.0; });
      expect([peaking[1].frequency.value, peaking[1].gain.value]).toEqual([3300, -4.0]);
    });
  });
});
