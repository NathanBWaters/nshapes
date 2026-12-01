/**
 * Comprehensive verification suite for the Audio Studio & Unified AudioConfig system:
 * - AudioConfigStore lifecycle (live draft, MMKV persistence, Save/Revert/Reset, A/B Compare)
 * - Full & partial JSON export/import round-trip, validation & safety clamping
 * - Live synth engine integration (chip volumes/EQ/reverb, director statuses, weapons, cues, evolutions, drums, ambience)
 * - SettingsSheet inline volume sliders & Audio Studio launcher + all 7 Audio Studio tabs
 */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import {
  AUTO_BALANCE_PROFILE_IDS,
  AUTO_BALANCE_PROFILES,
  applyAutoBalanceDspPreset,
  applyKWeighting,
  measureAudioLoudness,
  solveLinearGain,
} from '@/audio/autoBalance';
import { AudioConfigStore, FACTORY_AUDIO_CONFIG, resetAudioConfigForTests } from '@/audio/config';
import { biomeToAmbienceKind } from '@/audio/ambience';
import { band, CUE_NAMES } from '@/audio/band';
import { chip, MASTER_BUS, SFX_TIER_GAINS } from '@/audio/chip';
import { direct, NO_ALERTS, type FightMood } from '@/audio/director';
import { DRUM_IDS, drum, INSTRUMENT_IDS } from '@/audio/instruments';
import { ARRANGEMENTS, getActiveArrangement } from '@/audio/songs';
import { themeOf } from '@/audio/themes';
import { WEAPON_VOICES } from '@/audio/voices';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { SettingsSheet } from '@/components/SettingsSheet';
import { AudioStudio } from '@/components/audio-studio';
import { resetAllClassicStorage } from '@/utils/storage';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, props, props?.children);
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

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

const makeMood = (over: Partial<FightMood> = {}): FightMood => ({
  arrangement: 'meadow',
  boss: false,
  status: 'playing',
  paused: false,
  hearts: 4,
  maxHearts: 4,
  timeLeft: 120,
  timeTotal: 120,
  foeHp: 1,
  wave: 0,
  waves: 2,
  combo: 0,
  hotStreak: false,
  evolutions: [],
  evolutionEndsMs: Infinity,
  idleMs: 0,
  frozen: false,
  weapons: [],
  alerts: NO_ALERTS,
  ...over,
});

const makeMockAudioContext = () => {
  const mkParam = (val = 0) => ({
    value: val,
    setValueAtTime: jest.fn(),
    linearRampToValueAtTime: jest.fn(),
    exponentialRampToValueAtTime: jest.fn(),
    setTargetAtTime: jest.fn(),
    cancelScheduledValues: jest.fn(),
  });
  const mkNode = (extra: Record<string, unknown> = {}) => {
    const node = {
      connect: jest.fn((dest: unknown) => dest),
      disconnect: jest.fn(),
      ...extra,
    };
    return node;
  };
  return {
    sampleRate: 44100,
    currentTime: 1,
    destination: { channelCount: 2 },
    createGain: jest.fn(() => mkNode({ gain: mkParam(1) })),
    createBiquadFilter: jest.fn(() => mkNode({ type: 'lowpass', frequency: mkParam(1000), Q: mkParam(0.7), gain: mkParam(0) })),
    createDynamicsCompressor: jest.fn(() =>
      mkNode({
        threshold: mkParam(-6),
        knee: mkParam(2),
        ratio: mkParam(20),
        attack: mkParam(0.001),
        release: mkParam(0.09),
      })
    ),
    createWaveShaper: jest.fn(() => mkNode({ curve: null, oversample: 'none' })),
    createConvolver: jest.fn(() => mkNode({ buffer: null })),
    createDelay: jest.fn(() => mkNode({ delayTime: mkParam(0.28) })),
    createStereoPanner: jest.fn(() => mkNode({ pan: mkParam(0) })),
    createOscillator: jest.fn(() =>
      mkNode({
        type: 'sine',
        frequency: mkParam(440),
        detune: mkParam(0),
        setPeriodicWave: jest.fn(),
        start: jest.fn(),
        stop: jest.fn(),
      })
    ),
    createPeriodicWave: jest.fn(() => ({})),
    createBuffer: jest.fn((ch: number, len: number) => ({
      numberOfChannels: ch,
      length: len,
      sampleRate: 44100,
      getChannelData: jest.fn(() => new Float32Array(len)),
    })),
    createBufferSource: jest.fn(() =>
      mkNode({ buffer: null, loop: false, start: jest.fn(), stop: jest.fn() })
    ),
  } as unknown as BaseAudioContext;
};

describe('AudioConfigStore & live engine integration', () => {
  beforeEach(() => {
    resetAudioConfigForTests();
  });

  afterEach(() => {
    cleanup();
    resetAudioConfigForTests();
  });

  it('covers every arrangement, weapon, cue, instrument, drum, and factory constant cleanly', () => {
    expect(FACTORY_AUDIO_CONFIG.schemaVersion).toBe(1);
    expect(FACTORY_AUDIO_CONFIG.master.gain).toBe(MASTER_BUS.gain);
    expect(FACTORY_AUDIO_CONFIG.buses.sfxTierGains).toEqual(SFX_TIER_GAINS);
    expect(Object.keys(FACTORY_AUDIO_CONFIG.arrangements).sort()).toEqual(Object.keys(ARRANGEMENTS).sort());
    expect(Object.keys(FACTORY_AUDIO_CONFIG.weapons).sort()).toEqual(Object.keys(WEAPON_VOICES).sort());
    expect(Object.keys(FACTORY_AUDIO_CONFIG.cues).sort()).toEqual([...CUE_NAMES].sort());
    expect(Object.keys(FACTORY_AUDIO_CONFIG.instruments).sort()).toEqual([...INSTRUMENT_IDS].sort());
    expect(Object.keys(FACTORY_AUDIO_CONFIG.drums.voices).sort()).toEqual([...DRUM_IDS].sort());
  });

  it('persists saved configs across reload & Reset Game, supports Revert, Section Reset, and A/B Compare', () => {
    AudioConfigStore.update((d) => {
      d.volumes.music = 0.55;
      d.arrangements.boss.bpm = 162;
    });
    expect(AudioConfigStore.isDirty()).toBe(true);
    expect(AudioConfigStore.getModifiedSections()).toEqual(expect.arrayContaining(['volumes', 'arrangements']));

    // A/B Compare swaps getActive() to factory without losing draft edits
    AudioConfigStore.setComparingFactory(true);
    expect(AudioConfigStore.getActive().volumes.music).toBe(1);
    expect(AudioConfigStore.getActive().arrangements.boss.bpm).toBe(148);
    expect(AudioConfigStore.getDraft().arrangements.boss.bpm).toBe(162);
    AudioConfigStore.setComparingFactory(false);
    expect(AudioConfigStore.getActive().arrangements.boss.bpm).toBe(162);

    // Save persists to MMKV and survives reload + resetAllClassicStorage
    AudioConfigStore.save();
    expect(AudioConfigStore.isDirty()).toBe(false);
    resetAllClassicStorage();
    AudioConfigStore.reload();
    expect(AudioConfigStore.getActive().volumes.music).toBe(0.55);
    expect(AudioConfigStore.getActive().arrangements.boss.bpm).toBe(162);

    // Unsaved edits revert cleanly to saved snapshot
    AudioConfigStore.update((d) => {
      d.volumes.sfx = 0.2;
    });
    expect(AudioConfigStore.isDirty()).toBe(true);
    AudioConfigStore.revert();
    expect(AudioConfigStore.isDirty()).toBe(false);
    expect(AudioConfigStore.getActive().volumes.sfx).toBe(1);
    expect(AudioConfigStore.getActive().volumes.music).toBe(0.55);

    // Per-section reset
    AudioConfigStore.resetSection('arrangements');
    expect(AudioConfigStore.getActive().arrangements.boss.bpm).toBe(148);
    expect(AudioConfigStore.getActive().volumes.music).toBe(0.55);
  });

  it('round-trips full JSON, accepts partial JSON, rejects malformed input, and clamps out-of-range values', () => {
    AudioConfigStore.update((d) => {
      d.volumes.master = 0.72;
      d.weapons['blast-powder'].enabled = false;
      d.weapons['blast-powder'].inst = 'celesta';
      d.cues.parry.pitchShift = 5;
      d.instruments.bell.vol = 0.45;
      d.drums.voices.kick.pitchStart = 180;
    });
    const exported = AudioConfigStore.exportJson(true);

    AudioConfigStore.reset({ save: true });
    expect(AudioConfigStore.getActive().volumes.master).toBe(1);

    const res = AudioConfigStore.importJson(exported, { save: true });
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('full');
    expect(AudioConfigStore.getActive().volumes.master).toBe(0.72);
    expect(AudioConfigStore.getActive().weapons['blast-powder'].enabled).toBe(false);
    expect(AudioConfigStore.getActive().weapons['blast-powder'].inst).toBe('celesta');
    expect(AudioConfigStore.getActive().cues.parry.pitchShift).toBe(5);
    expect(AudioConfigStore.getActive().instruments.bell.vol).toBe(0.45);
    expect(AudioConfigStore.getActive().drums.voices.kick.pitchStart).toBe(180);

    // Partial JSON merges cleanly and clamps unsafe values
    const partial = AudioConfigStore.importJson(
      JSON.stringify({
        volumes: { sfx: 99, music: -5 },
        arrangements: { meadow: { bpm: 999, mode: 'invalid-mode' } },
      })
    );
    expect(partial.ok).toBe(true);
    expect(partial.mode).toBe('partial');
    expect(AudioConfigStore.getActive().volumes.sfx).toBe(1);
    expect(AudioConfigStore.getActive().volumes.music).toBe(0);
    expect(AudioConfigStore.getActive().arrangements.meadow.bpm).toBe(240);
    expect(AudioConfigStore.getActive().arrangements.meadow.mode).toBe('ionian');
    // Previous non-overridden field stayed intact during partial import
    expect(AudioConfigStore.getActive().volumes.master).toBe(0.72);

    // Invalid inputs return clean errors
    expect(AudioConfigStore.importJson('').ok).toBe(false);
    expect(AudioConfigStore.importJson('{ bad json').ok).toBe(false);
    expect(AudioConfigStore.importJson('[]').ok).toBe(false);
    expect(AudioConfigStore.importJson('{"schemaVersion": 99}').ok).toBe(false);
    expect(AudioConfigStore.importJson('{"unknownKey": 1}').ok).toBe(false);
  });

  it('applies live config edits to chip DSP nodes, director statuses, weapons, cues, drums, evolutions & ambience', () => {
    const ctx = makeMockAudioContext();
    const restore = chip.useContext(ctx);
    try {
      // Volumes & bus live update
      AudioConfigStore.update((d) => {
        d.volumes.master = 0.5;
        d.volumes.sfx = 0.5;
        d.buses.sfxTierGains.S = 1.4;
      });
      expect(chip.master?.gain.value).toBeCloseTo(MASTER_BUS.gain * 0.5, 4);
      expect(chip.sfxBus?.gain.value).toBeCloseTo(0.6 * 0.5, 4);
      expect(chip.sfxTiers.S?.gain.value).toBeCloseTo(1.4, 4);

      // Disabling a weapon silences band.fire()
      const beforeFire = chip.voiceCount;
      AudioConfigStore.update((d) => {
        d.weapons['blast-powder'].stingEnabled = false;
      });
      band.fire('blast-powder');
      expect(chip.voiceCount).toBe(beforeFire);

      AudioConfigStore.update((d) => {
        d.weapons['blast-powder'].stingEnabled = true;
      });
      band.fire('blast-powder');
      expect(chip.voiceCount).toBeGreaterThan(beforeFire);

      // Disabling a cue silences band.cue()
      const beforeCue = chip.voiceCount;
      AudioConfigStore.update((d) => {
        d.cues.parry.enabled = false;
      });
      band.cue('parry');
      expect(chip.voiceCount).toBe(beforeCue);

      // Disabling a drum voice silences drum()
      const beforeDrum = chip.voiceCount;
      AudioConfigStore.update((d) => {
        d.drums.voices.kick.enabled = false;
      });
      drum('kick', 1.1, 1, 'sfx');
      expect(chip.voiceCount).toBe(beforeDrum);
    } finally {
      restore();
    }

    // Director statuses respect permanent enable/disable toggles
    const dangerMood = makeMood({
      hearts: 1,
      maxHearts: 4,
      timeLeft: 5,
      foeHp: 0.1,
      frozen: true,
      alerts: { ...NO_ALERTS, bombSoon: true, cursed: 2 },
    });
    AudioConfigStore.update((d) => {
      d.statuses.heartbeat.enabled = false;
      d.statuses.clockRace.enabled = false;
      d.statuses.clockTick.enabled = false;
      d.statuses.finisherRoll.enabled = false;
      d.statuses.frozen.enabled = false;
      d.statuses.alerts.bombSoon.enabled = false;
    });
    const mix = direct(dangerMood);
    expect(mix.heartbeat).toBe(false);
    expect(mix.clock).toBe(0);
    expect(mix.finisher).toBe(false);
    expect(mix.frozen).toBe(false);
    expect(mix.alerts.bombSoon).toBe(false);
    expect(mix.alerts.cursed).toBe(2);

    // Arrangement live update
    AudioConfigStore.update((d) => {
      d.arrangements.meadow.bpm = 142;
    });
    expect(getActiveArrangement('meadow').bpm).toBe(142);

    // Evolution override live update
    const evoId = WEAPON_EVOLUTIONS[0].id;
    AudioConfigStore.update((d) => {
      d.evolutions.overrides[evoId] = { lift: 9, groove: 'march', companionInst: 'organ' };
    });
    const t = themeOf(evoId);
    expect(t.lift).toBe(9);
    expect(t.groove).toBe('march');
    expect(t.insts[1]).toBe('organ');

    // Ambience biome map live update
    AudioConfigStore.update((d) => {
      d.ambience.biomeMap.meadow = 'campfire';
    });
    expect(biomeToAmbienceKind('meadow')).toBe('campfire');
  });
});

describe('SettingsSheet volume sliders & 7-tab AudioStudio UI', () => {
  beforeEach(() => {
    resetAudioConfigForTests();
  });

  afterEach(() => {
    cleanup();
    resetAudioConfigForTests();
  });

  it('renders inline volume sliders and Audio Studio launcher inside SettingsSheet', () => {
    const onClose = jest.fn();
    const { getByTestId, queryByTestId } = render(
      <SettingsSheet visible onClose={onClose} />
    );

    expect(getByTestId('options-volume-sliders')).toBeTruthy();
    expect(getByTestId('options-vol-master')).toBeTruthy();
    expect(getByTestId('options-vol-music')).toBeTruthy();
    expect(getByTestId('options-vol-sfx')).toBeTruthy();
    expect(getByTestId('options-vol-ambience')).toBeTruthy();

    // Decrement Master volume directly from SettingsSheet and verify it persists immediately
    fireEvent.press(getByTestId('options-vol-master-dec'));
    expect(AudioConfigStore.getActive().volumes.master).toBeLessThan(1);
    expect(AudioConfigStore.isDirty()).toBe(false);

    // Open full Audio Studio modal from SettingsSheet
    expect(queryByTestId('audio-studio-sheet')).toBeNull();
    fireEvent.press(getByTestId('options-audio-studio'));
    expect(getByTestId('audio-studio-sheet')).toBeTruthy();
    expect(getByTestId('audio-studio-root')).toBeTruthy();
  });

  it('navigates all 7 tabs, toggles A/B compare, copies JSON, and imports JSON cleanly', async () => {
    const { getByTestId, findByTestId } = render(<AudioStudio standalone={false} />);

    // Default tab is Mixer
    expect(getByTestId('studio-vol-master')).toBeTruthy();
    expect(getByTestId('studio-autobalance-run')).toBeTruthy();
    expect(getByTestId('studio-mb-pocket-hz')).toBeTruthy();
    expect(getByTestId('studio-check')).toBeTruthy();

    // Toggle A/B compare
    fireEvent.press(getByTestId('studio-ab-compare'));
    expect(AudioConfigStore.isComparingFactory()).toBe(true);
    fireEvent.press(getByTestId('studio-ab-compare'));
    expect(AudioConfigStore.isComparingFactory()).toBe(false);

    // Switch through all remaining 6 tabs
    fireEvent.press(getByTestId('studio-tab-stage'));
    expect(getByTestId('studio-mix')).toBeTruthy();
    expect(getByTestId('studio-status-heartbeat')).toBeTruthy();

    fireEvent.press(getByTestId('studio-tab-worlds'));
    expect(getByTestId('studio-arr-meadow-bpm')).toBeTruthy();

    fireEvent.press(getByTestId('studio-tab-weapons'));
    expect(getByTestId('studio-weapons-search')).toBeTruthy();
    expect(getByTestId('studio-weapon-blast-powder')).toBeTruthy();

    fireEvent.press(getByTestId('studio-tab-cues'));
    expect(getByTestId('studio-cues-search')).toBeTruthy();
    expect(getByTestId('studio-fighter-Orange Tabby')).toBeTruthy();
    expect(getByTestId('studio-cue-parry')).toBeTruthy();

    fireEvent.press(getByTestId('studio-tab-synth'));
    expect(getByTestId('studio-key-C4')).toBeTruthy();

    fireEvent.press(getByTestId('studio-tab-json'));
    fireEvent.press(getByTestId('studio-copy-json'));
    expect(await findByTestId('studio-json-preview')).toBeTruthy();

    // Import JSON via UI input
    fireEvent.changeText(
      getByTestId('studio-import-input'),
      JSON.stringify({ volumes: { ambience: 0.35 } })
    );
    fireEvent.press(getByTestId('studio-import-apply-save'));
    expect(AudioConfigStore.getActive().volumes.ambience).toBe(0.35);
    expect(AudioConfigStore.isDirty()).toBe(false);
  });
});

describe('Algorithmic K-Weighted LUFS Auto-Balancer & Music Balance DSP', () => {
  beforeEach(() => {
    resetAudioConfigForTests();
  });

  afterEach(() => {
    resetAudioConfigForTests();
  });

  const makeSine = (freqHz: number, sr: number, sec: number, amp = 0.5): Float32Array => {
    const n = Math.round(sr * sec);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sr);
    return out;
  };

  it('ITU-R BS.1770 K-weighting emphasizes ear-sensitive high-mids (+4 dB shelf) and cuts sub-40 Hz rumble', () => {
    const sr = 44100;
    const sub30 = measureAudioLoudness([makeSine(30, sr, 1.0, 0.4)], sr);
    const mid250 = measureAudioLoudness([makeSine(250, sr, 1.0, 0.4)], sr);
    const high3k = measureAudioLoudness([makeSine(3000, sr, 1.0, 0.4)], sr);

    // 3 kHz should read ~3.5-4.5 dB louder in K-weighted LUFS than 250 Hz of identical amplitude
    expect(high3k.lufs - mid250.lufs).toBeGreaterThan(3.0);
    expect(high3k.lufs - mid250.lufs).toBeLessThan(5.0);
    // 30 Hz sub rumble should be attenuated by RLB high-pass
    expect(sub30.lufs).toBeLessThan(mid250.lufs - 1.5);
    // 3 kHz pure tone triggers presence harshness penalty; 250 Hz does not
    expect(high3k.harshnessDb).toBeGreaterThan(2);
    expect(mid250.harshnessDb).toBe(0);
    expect(high3k.effectiveLufs).toBeGreaterThan(high3k.lufs);

    // Silence returns -100 LUFS cleanly
    const silent = measureAudioLoudness([new Float32Array(sr)], sr);
    expect(silent.lufs).toBe(-100);
    expect(applyKWeighting(new Float32Array(64), sr)).toHaveLength(64);
  });

  it('shortSignal gating ignores trailing silence so brief weapon stings measure accurately', () => {
    const sr = 22050;
    const burst = makeSine(880, sr, 0.2, 0.35);
    const padded = new Float32Array(sr * 1.2);
    padded.set(burst, Math.round(sr * 0.05));

    const continuous = measureAudioLoudness([burst], sr, { shortSignal: true });
    const withTail = measureAudioLoudness([padded], sr, { shortSignal: true });
    expect(Math.abs(continuous.lufs - withTail.lufs)).toBeLessThan(1.5);
  });

  it('solveLinearGain hits target LUFS accurately and enforces safe gain bounds', () => {
    const cut = solveLinearGain(1.0, -20.0, -26.0, 0.2, 2.0);
    expect(cut.nextGain).toBeCloseTo(0.501, 2);
    expect(cut.deltaDb).toBeCloseTo(-6.0, 1);

    const clampedHi = solveLinearGain(1.0, -45.0, -20.0, 0.4, 1.65);
    expect(clampedHi.nextGain).toBe(1.65);
    const clampedLo = solveLinearGain(1.0, -5.0, -35.0, 0.45, 1.65);
    expect(clampedLo.nextGain).toBe(0.45);
  });

  it('defines all 4 Auto-Balance profiles with monotonic SFX tiers and calibrated factory defaults', () => {
    expect(AUTO_BALANCE_PROFILE_IDS).toEqual(['cardFocus', 'arcade', 'chill', 'sfxPriority']);
    for (const id of AUTO_BALANCE_PROFILE_IDS) {
      const p = AUTO_BALANCE_PROFILES[id];
      expect(p.musicBalance.pocketGainDb).toBeLessThan(0);
      expect(p.sfxTierTargetsLufs.S).toBeGreaterThan(p.sfxTierTargetsLufs.A);
      expect(p.sfxTierTargetsLufs.A).toBeGreaterThan(p.sfxTierTargetsLufs.B);
      expect(p.sfxTierTargetsLufs.B).toBeGreaterThan(p.sfxTierTargetsLufs.C);
      const applied = applyAutoBalanceDspPreset(FACTORY_AUDIO_CONFIG, id);
      expect(applied.musicBalance).toEqual(p.musicBalance);
    }

    // Calibrated factory defaults keep meadow lead gentler than legacy 0.5 and keep all 10 arrangements synced
    expect(FACTORY_AUDIO_CONFIG.arrangements.meadow.leadVol).toBe(ARRANGEMENTS.meadow.leadVol);
    expect(FACTORY_AUDIO_CONFIG.arrangements.meadow.leadVol).toBeLessThan(0.42);
    expect(FACTORY_AUDIO_CONFIG.musicBalance.pocketGainDb).toBeLessThan(0);
    expect(FACTORY_AUDIO_CONFIG.musicBalance.chipLeadLpfHz).toBeLessThan(8000);
    expect(FACTORY_AUDIO_CONFIG.musicBalance.leadStackDuck).toBeGreaterThan(0);

    // Backward-compatible partial JSON import without musicBalance still succeeds cleanly
    const res = AudioConfigStore.importJson(JSON.stringify({ volumes: { music: 0.7 } }));
    expect(res.ok).toBe(true);
    expect(AudioConfigStore.getActive().musicBalance).toEqual(FACTORY_AUDIO_CONFIG.musicBalance);
  });

  it('wires musicPocket filter on musicBus and applies live musicBalance DSP updates cleanly', () => {
    const mockCtx = makeMockAudioContext();
    const restore = chip.useContext(mockCtx as unknown as AudioContext);
    try {
      const biquadMock = mockCtx.createBiquadFilter as unknown as jest.Mock;
      const filters = biquadMock.mock.results.map(
        (r: { value: unknown }) => r.value as { type: string; frequency: { value: number }; gain: { value: number } }
      );
      const peaking = filters.filter((f) => f.type === 'peaking');
      expect(peaking.length).toBeGreaterThanOrEqual(2);
      expect(peaking[0].frequency.value).toBe(4000);
      expect(peaking[1].frequency.value).toBe(FACTORY_AUDIO_CONFIG.musicBalance.pocketHz);
      expect(peaking[1].gain.value).toBe(FACTORY_AUDIO_CONFIG.musicBalance.pocketGainDb);

      AudioConfigStore.update((d) => {
        d.musicBalance.pocketHz = 3300;
        d.musicBalance.pocketGainDb = -4.0;
      });
      expect(peaking[1].frequency.value).toBe(3300);
      expect(peaking[1].gain.value).toBe(-4.0);
    } finally {
      restore();
    }
  });
});
