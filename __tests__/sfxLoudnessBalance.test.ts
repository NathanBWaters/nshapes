/**
 * Deterministic guardrail suite for the Audio Loudness Balance Pass across:
 *   - All 82 combat & UI event cues (`CUE_CALIBRATED_GAINS` / `FACTORY_AUDIO_CONFIG.cues`)
 *   - All 60 Armory weapon stings (`WEAPON_CALIBRATED_GAINS` / `FACTORY_AUDIO_CONFIG.weapons` / `WEAPON_VOICES`)
 *   - Strict monotonic `S > A > B > C` cue tier priority targets & bus gains
 *   - Stereo ITU-R BS.1770-4 pan-invariance & loudness summary helpers
 *   - Synthwave `playWeaponSting` loudness leveling, `songOverrides` decoupling, unison-collapse fix, and `SONG_PACKS` style balance
 */
import { createMaxedSave } from '@/adventure/progress';
import {
  AUTO_BALANCE_PROFILE_IDS,
  AUTO_BALANCE_PROFILES,
  DEFAULT_SFX_LOUDNESS_TARGETS,
  SFX_CUE_PROBE_SPECS,
  SFX_HYPER_CASCADE_WEAPONS,
  measureAudioLoudness,
  solveLinearGain,
  summarizeTierStats,
  summarizeWeaponSongStats,
} from '@/audio/autoBalance';
import { CUE_NAMES } from '@/audio/band';
import { chip } from '@/audio/chip';
import {
  AudioConfigStore,
  CUE_CALIBRATED_GAINS,
  DEFAULT_CUE_TIERS,
  FACTORY_AUDIO_CONFIG,
  WEAPON_CALIBRATED_GAINS,
  resetAudioConfigForTests,
} from '@/audio/config';
import * as instrumentsMod from '@/audio/instruments';
import { SONG_PACKS, SYNTHWAVE_SONG_IDS, classifyWeaponRole } from '@/audio/songPacks';
import { SynthwaveConductor } from '@/audio/synthwaveConductor';
import type { SfxTier, WeaponRoleFamily } from '@/audio/types';
import { WEAPON_VOICES } from '@/audio/voices';

const makeMockAudioContext = (sampleRate = 44100): BaseAudioContext => {
  const mkParam = (initial = 0) => {
    const p = {
      value: initial,
      setValueAtTime: jest.fn((v: number) => {
        p.value = v;
      }),
      linearRampToValueAtTime: jest.fn(),
      exponentialRampToValueAtTime: jest.fn(),
      setTargetAtTime: jest.fn(),
      cancelScheduledValues: jest.fn(),
    };
    return p;
  };
  const mkNode = (extra: Record<string, unknown> = {}) => ({
    connect: jest.fn((dest: unknown) => dest),
    disconnect: jest.fn(),
    ...extra,
  });
  return {
    sampleRate,
    currentTime: 1,
    state: 'running',
    destination: { channelCount: 2, connect: jest.fn() },
    createGain: jest.fn(() => mkNode({ gain: mkParam(1) })),
    createBiquadFilter: jest.fn(() =>
      mkNode({ type: 'lowpass', frequency: mkParam(1000), Q: mkParam(0.7), gain: mkParam(0) })
    ),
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
    createPeriodicWave: jest.fn(() => ({})),
    createBuffer: jest.fn((_ch: number, len: number) => ({
      length: len,
      getChannelData: () => new Float32Array(len),
    })),
    createBufferSource: jest.fn(() =>
      mkNode({ buffer: null, loop: false, start: jest.fn(), stop: jest.fn() })
    ),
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
  } as unknown as BaseAudioContext;
};

describe('SFX Loudness Balance Guardrails (82 Cues, 60 Weapons, 6 Soundtracks)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    resetAudioConfigForTests();
  });

  it('calibrates every single one of the 82 DEFAULT_CUES within safe bounds [0.25, 1.95] with zero NaNs or uncalibrated flat-1 regression', () => {
    expect(CUE_NAMES).toHaveLength(82);
    expect(Object.keys(CUE_CALIBRATED_GAINS).sort()).toEqual([...CUE_NAMES].sort());
    expect(Object.keys(FACTORY_AUDIO_CONFIG.cues).sort()).toEqual([...CUE_NAMES].sort());

    let nonUnityCount = 0;
    for (const cue of CUE_NAMES) {
      const gain = CUE_CALIBRATED_GAINS[cue];
      expect({ cue, finite: Number.isFinite(gain) }).toEqual({ cue, finite: true });
      expect(gain).toBeGreaterThanOrEqual(0.25);
      expect(gain).toBeLessThanOrEqual(1.95);
      expect(FACTORY_AUDIO_CONFIG.cues[cue].gain).toBe(gain);
      expect(FACTORY_AUDIO_CONFIG.cues[cue].tier).toBe(DEFAULT_CUE_TIERS[cue]);
      if (Math.abs(gain - 1) > 0.02) nonUnityCount += 1;
    }

    // Confirm cues are genuinely calibrated rather than flat gain: 1
    expect(nonUnityCount).toBeGreaterThanOrEqual(70);

    // Alias integrity: catalyst delegates directly to boonGain so both must share identical calibration
    expect(CUE_CALIBRATED_GAINS.catalyst).toBe(CUE_CALIBRATED_GAINS.boonGain);

    // Loud hot-outlier cues that previously blasted Tier S/A/B must stay trimmed below unity
    for (const trimmedCue of ['killCamRiser', 'killCamShatter', 'foeStrike', 'slowMoDefeat', 'star', 'bigHit', 'wave', 'warDrum', 'multSlam', 'shield'] as const) {
      expect({ trimmedCue, gain: CUE_CALIBRATED_GAINS[trimmedCue] }).toEqual({
        trimmedCue,
        gain: expect.any(Number),
      });
      expect(CUE_CALIBRATED_GAINS[trimmedCue]).toBeLessThan(0.7);
    }

    // Previously buried cues must be lifted cleanly above unity
    for (const liftedCue of ['parryWarn', 'evoAlmost', 'coins', 'fire', 'tap', 'armed', 'mistake', 'levelUp'] as const) {
      expect(CUE_CALIBRATED_GAINS[liftedCue]).toBeGreaterThan(1.4);
    }
  });

  it('calibrates all 60 Armory weapons within [0.30, 1.95] with <= 4 rail-clamped weapons and 100% voices.ts consistency', () => {
    const armory = createMaxedSave().armory;
    const voiceIds = Object.keys(WEAPON_VOICES);
    expect(voiceIds).toHaveLength(60);
    expect(Object.keys(WEAPON_CALIBRATED_GAINS).sort()).toEqual([...voiceIds].sort());
    expect(Object.keys(FACTORY_AUDIO_CONFIG.weapons).sort()).toEqual([...voiceIds].sort());

    let railCount = 0;
    for (const id of armory) {
      const gain = WEAPON_CALIBRATED_GAINS[id];
      const def = FACTORY_AUDIO_CONFIG.weapons[id];
      const voice = WEAPON_VOICES[id];

      expect({ id, finite: Number.isFinite(gain) }).toEqual({ id, finite: true });
      expect(gain).toBeGreaterThanOrEqual(0.3);
      expect(gain).toBeLessThanOrEqual(1.95);
      expect(def.gain).toBe(gain);
      if (gain <= 0.301 || gain >= 1.949) railCount += 1;

      // Strict 100% structural sync between defaults.ts and voices.ts
      expect(def.inst).toBe(voice.inst);
      expect(def.octave).toBe(voice.octave);
      expect(def.riff).toBe(voice.riff);
      expect(def.drum || undefined).toBe(voice.drum);
      expect(def.drum2 || undefined).toBe(voice.drum2);
      expect(def.pan).toBeCloseTo(voice.pan, 2);
    }

    // Down from 14/60 weapons pinned to the old [0.45, 1.65] rails!
    expect(railCount).toBeLessThanOrEqual(4);
  });

  it('enforces strict monotonic S > A > B > C cue priority hierarchy across targets, bus tiers, and Auto-Balance profiles', () => {
    const tierOrder: readonly SfxTier[] = ['S', 'A', 'B', 'C'];

    // Bus tier gains: S > A > B > C
    const bg = FACTORY_AUDIO_CONFIG.buses.sfxTierGains;
    expect(bg.S).toBeGreaterThan(bg.A);
    expect(bg.A).toBeGreaterThan(bg.B);
    expect(bg.B).toBeGreaterThan(bg.C);

    // Stereo SFX calibration targets: S > A > B > C with >= 3 dB separation between adjacent tiers
    const ct = DEFAULT_SFX_LOUDNESS_TARGETS.cueTierLufs;
    for (let i = 1; i < tierOrder.length; i++) {
      const hi = ct[tierOrder[i - 1]];
      const lo = ct[tierOrder[i]];
      expect(hi - lo).toBeGreaterThanOrEqual(3.0);
    }

    // Synthwave weapon stings sit in Tier B (below Tier A impacts, above Tier C UI taps)
    expect(DEFAULT_SFX_LOUDNESS_TARGETS.weaponSynthwaveLufs).toBeLessThan(ct.A - 4.0);
    expect(DEFAULT_SFX_LOUDNESS_TARGETS.weaponSynthwaveLufs).toBeGreaterThan(ct.C + 3.0);

    // All 4 Auto-Balance profiles keep monotonic S > A > B > C targets
    for (const pid of AUTO_BALANCE_PROFILE_IDS) {
      const t = AUTO_BALANCE_PROFILES[pid].sfxTierTargetsLufs;
      expect(t.S).toBeGreaterThan(t.A);
      expect(t.A).toBeGreaterThan(t.B);
      expect(t.B).toBeGreaterThan(t.C);
    }
  });

  it('keeps Synthwave SONG_PACKS weaponStyles balanced across all 5 songs x 6 roles and validates probe fixtures', () => {
    const roles: readonly WeaponRoleFamily[] = ['heavy', 'kinetic', 'shimmer', 'funk', 'pad', 'trick'];
    for (const songId of SYNTHWAVE_SONG_IDS) {
      const pack = SONG_PACKS[songId];
      const vols: number[] = [];
      for (const role of roles) {
        const vol = pack.weaponStyles[role].vol;
        expect(Number.isFinite(vol)).toBe(true);
        expect(vol).toBeGreaterThanOrEqual(0.8);
        expect(vol).toBeLessThanOrEqual(0.92);
        vols.push(vol);
      }
      // Within every song, all 6 role style volumes sit inside a tight <= 0.10 corridor
      expect(Math.max(...vols) - Math.min(...vols)).toBeLessThanOrEqual(0.101);
    }

    // 8-weapon Hyper-Cascade fixture covers 8 unique real weapons across >= 4 distinct Synthwave roles
    expect(SFX_HYPER_CASCADE_WEAPONS).toHaveLength(8);
    expect(new Set(SFX_HYPER_CASCADE_WEAPONS).size).toBe(8);
    for (const wid of SFX_HYPER_CASCADE_WEAPONS) {
      expect(WEAPON_VOICES[wid]).toBeDefined();
    }
    const rolesCovered = new Set(SFX_HYPER_CASCADE_WEAPONS.map((w) => classifyWeaponRole(w)));
    expect(rolesCovered.size).toBeGreaterThanOrEqual(4);

    // Every custom cue probe spec names a valid cue with finite positive duration
    for (const [cue, spec] of Object.entries(SFX_CUE_PROBE_SPECS)) {
      expect(CUE_NAMES).toContain(cue);
      expect(spec!.dur).toBeGreaterThanOrEqual(0.5);
      expect(spec!.dur).toBeLessThanOrEqual(2.5);
    }
  });

  it('levels Synthwave playWeaponSting cleanly: honors calibrated gains, decouples songOverrides.gain, and fixes cursed-idol unison collapse on velvet-guillotine', () => {
    const restore = chip.useContext(makeMockAudioContext(44100));
    try {
      const conductor = new SynthwaveConductor();

      // 1. Decoupled from music-bed songOverrides.gain (varying 1.01 vs 1.24 must NOT skew SFX sting volume!)
      const measureStingVol = (songId: (typeof SYNTHWAVE_SONG_IDS)[number], gainOverride: number) => {
        AudioConfigStore.update((d) => {
          d.soundtrack.activeSong = songId;
          d.soundtrack.songOverrides[songId].gain = gainOverride;
        });
        const spy = jest.spyOn(instrumentsMod, 'note');
        conductor.playWeaponSting({
          pack: SONG_PACKS[songId],
          weaponId: 'rainbow-charm',
          level: 1,
          t: 2.0,
          g: 0.0625,
          key: SONG_PACKS[songId].key,
          mode: SONG_PACKS[songId].meta.mode,
          root: 0,
          voicing: SONG_PACKS[songId].voicings[0],
          gainScale: WEAPON_CALIBRATED_GAINS['rainbow-charm'],
          drumEnabled: true,
        });
        const vol = spy.mock.calls[0]?.[4]?.vol ?? 0;
        spy.mockRestore();
        return vol;
      };
      const volAt101 = measureStingVol('redline-interceptor', 1.01);
      const volAt124 = measureStingVol('redline-interceptor', 1.24);
      expect(volAt101).toBeGreaterThan(0.5);
      expect(volAt101).toBeCloseTo(volAt124, 6);

      // 2. Directly honors calibrated gainScale (quiet-patch weapon gain 1.64 > heavy-drum weapon gain 0.52)
      const stingVolFor = (weaponId: string) => {
        const spy = jest.spyOn(instrumentsMod, 'note');
        conductor.playWeaponSting({
          pack: SONG_PACKS['cloudline-drift'],
          weaponId,
          level: 1,
          t: 3.0,
          g: 0.068,
          key: SONG_PACKS['cloudline-drift'].key,
          mode: SONG_PACKS['cloudline-drift'].meta.mode,
          root: 0,
          voicing: SONG_PACKS['cloudline-drift'].voicings[0],
          gainScale: WEAPON_CALIBRATED_GAINS[weaponId],
          drumEnabled: true,
        });
        const vol = spy.mock.calls[0]?.[4]?.vol ?? 0;
        spy.mockRestore();
        return vol;
      };
      expect(stingVolFor('flint-spark')).toBeGreaterThan(stingVolFor('blast-powder') * 2.2);

      // 3. cursed-idol on velvet-guillotine Bar 0 (Gm7 [0,2,4,6]) resolves to TWO distinct consonant pitches (no unison phase cancellation!)
      const cursedSpy = jest.spyOn(instrumentsMod, 'note');
      conductor.playWeaponSting({
        pack: SONG_PACKS['velvet-guillotine'],
        weaponId: 'cursed-idol',
        level: 1,
        t: 4.0,
        g: 0.0694,
        key: SONG_PACKS['velvet-guillotine'].key,
        mode: SONG_PACKS['velvet-guillotine'].meta.mode,
        root: 0,
        voicing: SONG_PACKS['velvet-guillotine'].voicings[0],
        gainScale: WEAPON_CALIBRATED_GAINS['cursed-idol'],
        drumEnabled: true,
      });
      expect(cursedSpy.mock.calls.length).toBe(2);
      const [freq0, freq1] = cursedSpy.mock.calls.map((c) => c[1]);
      expect(freq0).not.toBeCloseTo(freq1, 1);
      expect(freq1).toBeGreaterThan(freq0);
      cursedSpy.mockRestore();
    } finally {
      restore();
    }
  });

  it('measures pan-invariant stereo ITU-R BS.1770-4 loudness and computes accurate tier & song summary statistics', () => {
    const sr = 22050;
    const len = Math.round(sr * 0.5);
    const mono = new Float32Array(len);
    for (let i = 0; i < len; i++) mono[i] = 0.25 * Math.sin((2 * Math.PI * 520 * i) / sr);

    // Equal-power panning (center vs hard-panned): L^2 + R^2 stays invariant -> identical stereo LUFS!
    const centerL = mono.map((x) => x * Math.SQRT1_2);
    const centerR = mono.map((x) => x * Math.SQRT1_2);
    const theta = ((0.65 + 1) * Math.PI) / 4;
    const pannedL = mono.map((x) => x * Math.cos(theta));
    const pannedR = mono.map((x) => x * Math.sin(theta));

    const mCenter = measureAudioLoudness([centerL, centerR], sr, { shortSignal: true });
    const mPanned = measureAudioLoudness([pannedL, pannedR], sr, { shortSignal: true });
    expect(Math.abs(mCenter.lufs - mPanned.lufs)).toBeLessThan(0.05);
    expect(mPanned.peakDb).toBeGreaterThan(mCenter.peakDb);

    // Pure summary helper verification
    const mk = (eff: number, peak = -6, harsh = 0) => ({
      lufs: eff - 0.35 * harsh,
      presenceLufs: eff - 5,
      harshnessDb: harsh,
      effectiveLufs: eff,
      peakDb: peak,
      crestDb: peak - eff,
    });
    const tierStats = summarizeTierStats([
      { tier: 'S', targetLufs: -13, metrics: mk(-12.5, -1.1) },
      { tier: 'S', targetLufs: -13, metrics: mk(-14.5, -2.0) },
      { tier: 'A', targetLufs: -16.5, metrics: mk(-16.5, -3.0) },
      { tier: 'B', targetLufs: -22.5, metrics: mk(-22.0, -6.0, 0.8) },
      { tier: 'C', targetLufs: -29.5, metrics: mk(-29.5, -18.0) },
    ]);
    expect(tierStats.map((t) => t.tier)).toEqual(['S', 'A', 'B', 'C']);
    expect(tierStats[0].spreadDb).toBeCloseTo(2.0, 2);
    expect(tierStats[0].meanEffLufs).toBeGreaterThan(tierStats[1].meanEffLufs);
    expect(tierStats[1].meanEffLufs).toBeGreaterThan(tierStats[2].meanEffLufs);
    expect(tierStats[2].meanEffLufs).toBeGreaterThan(tierStats[3].meanEffLufs);

    const wStats = summarizeWeaponSongStats('cloudline-drift', 1, [mk(-24.5, -8.5), mk(-22.0, -7.0, 0.3)]);
    expect(wStats.spreadDb).toBeCloseTo(2.5, 2);
    expect(wStats.meanEffLufs).toBeCloseTo(-23.25, 2);
    expect(wStats.maxPeakDb).toBe(-7.0);
    expect(wStats.maxHarshnessDb).toBe(0.3);

    // solveLinearGain respects widened [0.30, 1.95] weapon bounds cleanly
    expect(solveLinearGain(1, -35, -23.5, 0.3, 1.95).nextGain).toBe(1.95);
    expect(solveLinearGain(1, -10, -27.2, 0.3, 1.95).nextGain).toBe(0.3);
  });
});
