/**
 * Comprehensive verification suite for the 5-song adaptive Synthwave music system,
 * frozen Classic NShapes soundtrack compatibility, and soundtrack AudioConfig persistence.
 */
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { createMaxedSave } from '@/adventure/progress';
import { ambience } from '@/audio/ambience';
import { band, chordConsonantLadderDegree } from '@/audio/band';
import { chip, Chip, SOFT_CLIP_CEILING } from '@/audio/chip';
import { sfx } from '@/audio';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  SONG_CATALOG,
  SONG_IDS,
  resetAudioConfigForTests,
  sanitizeAudioConfig,
} from '@/audio/config';
import { direct, NO_ALERTS, restingMix, type FightMood, type Mix } from '@/audio/director';
import { moodOf, soundsFor } from '@/audio/fightAudio';
import { FIGHTER_VOICE_IDS } from '@/audio/fighterVoices';
import * as instrumentsMod from '@/audio/instruments';
import { DRUM_IDS, INSTRUMENT_IDS } from '@/audio/instruments';
import { getActiveArrangement } from '@/audio/songs';
import {
  classifyWeaponRole,
  getSongPack,
  isSynthwaveSong,
  SONG_PACKS,
  songChordVoicing,
  songSafeLadderDegree,
  SYNTHWAVE_SONG_IDS,
  type SynthwaveSongId,
} from '@/audio/songPacks';
import {
  conformChordDegree,
  resolveBassOctave,
  resolvePadOctave,
  resolveWeaponInstrument,
  SynthwaveConductor,
  synthwaveChordRoot,
  type DuelStatus,
} from '@/audio/synthwaveConductor';
import { degreeToMidi, degreeToSemis } from '@/audio/theory';
import type { WeaponRoleFamily } from '@/audio/types';
import { WEAPON_VOICES } from '@/audio/voices';
import { storage } from '@/utils/storage';
import { playSet, startFight } from './testUtils/adventureFight';

const makeMockAudioContext = (sampleRate = 44100) => {
  const mkParam = (initial = 0) => {
    const p = {
      value: initial,
      setValueAtTime: jest.fn((v: number) => { p.value = v; }),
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

  const ctx = {
    sampleRate,
    currentTime: 1,
    state: 'running',
    destination: { channelCount: 2, connect: jest.fn() },
    createGain: jest.fn(() => mkNode({ gain: mkParam(1), channelCount: 2, channelCountMode: 'max', channelInterpretation: 'speakers' })),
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
    createDelay: jest.fn(() => mkNode({ delayTime: mkParam(0) })),
    createStereoPanner: jest.fn(() => mkNode({ pan: mkParam(0) })),
    createPeriodicWave: jest.fn(() => ({})),
    createBuffer: jest.fn((_ch: number, len: number) => ({ length: len, getChannelData: () => new Float32Array(len) })),
    createBufferSource: jest.fn(() => mkNode({ buffer: null, loop: false, start: jest.fn(), stop: jest.fn() })),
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
  };
  return ctx as unknown as BaseAudioContext;
};

const makeMood = (over: Partial<FightMood> = {}): FightMood => ({
  arrangement: 'meadow',
  boss: false,
  status: 'playing',
  paused: false,
  hearts: 4,
  maxHearts: 4,
  timeLeft: 120,
  timeTotal: 120,
  foeHp: 0.8,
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
  battlePhase: 'battle',
  weaponLevels: {},
  passives: [],
  boonCount: 0,
  ...over,
});

const runConductorBars = (
  conductor: SynthwaveConductor,
  songId: SynthwaveSongId,
  mix: Mix,
  bars: number,
  opts: { startBar?: number; heat?: ReadonlyMap<string, number>; soloWeaponId?: string | null; onStep?: (bar: number, s16: number) => void } = {}
) => {
  const pack = SONG_PACKS[songId];
  const sd = 60 / pack.meta.bpm / 4;
  const startBar = opts.startBar ?? 0;
  const env = {
    intensity: mix.intensity,
    lead: mix.lead ? mix.leadGain : 0,
    arp: mix.arp ? 1 : 0,
    counter: mix.counter ? 1 : 0,
    drums: mix.drums,
  };
  const heat = opts.heat ?? new Map<string, number>();
  for (let b = startBar; b < startBar + bars; b++) {
    for (let s16 = 0; s16 < 16; s16++) {
      const step = b * 16 + s16;
      const t = 1 + step * sd;
      conductor.playStep({
        pack,
        step,
        t,
        sd,
        mix,
        env,
        slowMo: 1,
        heat,
        soloWeaponId: opts.soloWeaponId ?? null,
      });
      opts.onStep?.(b, s16);
    }
  }
};

describe('5-Song Adaptive Synthwave Music System', () => {
  let restoreCtx: (() => void) | null = null;

  beforeEach(() => {
    resetAudioConfigForTests();
    restoreCtx = chip.useContext(makeMockAudioContext(44100));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    band.stop();
    restoreCtx?.();
    restoreCtx = null;
    resetAudioConfigForTests();
    storage.clearAll();
  });

  // ── 1. Song Catalog, SongPack Structural Integrity & Weapon Role Map ──────

  describe('SongCatalog, SongPacks & classifyWeaponRole', () => {
    const VALID_ROLES: readonly WeaponRoleFamily[] = ['heavy', 'kinetic', 'shimmer', 'funk', 'pad', 'trick'];
    const INST_SET = new Set<string>(INSTRUMENT_IDS);
    const DRUM_SET = new Set<string>(DRUM_IDS);

    it('registers all 5 synthwave tracks + frozen classic with distinct BPMs, keys & valid metadata', () => {
      expect(SYNTHWAVE_SONG_IDS).toEqual([
        'velvet-guillotine',
        'cloudline-drift',
        'redline-interceptor',
        'sunset-boulevard',
        'orbital-drift',
      ]);
      expect(SONG_IDS).toHaveLength(6);
      expect(new Set(SONG_IDS)).toEqual(new Set([...SYNTHWAVE_SONG_IDS, 'classic']));
      expect(FACTORY_AUDIO_CONFIG.soundtrack.activeSong).toBe('cloudline-drift');
      expect(FACTORY_AUDIO_CONFIG.soundtrack.dynamicPitchShift).toBe(false);
      expect(FACTORY_AUDIO_CONFIG.soundtrack.overworldLightSnare).toBe(true);

      // Frozen classic entry
      expect(SONG_CATALOG.classic.isClassic).toBe(true);
      expect(isSynthwaveSong('classic')).toBe(false);
      expect(getSongPack('classic')).toBeNull();

      // Distinct BPMs and distinct keys across all 5 synthwave packs
      const bpms = new Set<number>();
      const keys = new Set<number>();
      for (const id of SYNTHWAVE_SONG_IDS) {
        expect(isSynthwaveSong(id)).toBe(true);
        const pack = getSongPack(id);
        expect(pack).toBe(SONG_PACKS[id]);
        expect(pack).not.toBeNull();
        expect(SONG_CATALOG[id].id).toBe(id);
        expect(SONG_CATALOG[id].isClassic).toBeFalsy();
        bpms.add(pack!.meta.bpm);
        keys.add(pack!.key);
      }
      expect(bpms.size).toBe(5);
      expect(keys.size).toBe(5);
    });

    it('enforces 16 chords, 16 voicings, strict 16-char drum/bass/solo patterns, and valid instruments/drums across all 5 SongPacks', () => {
      for (const id of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[id];
        expect(pack.chords).toHaveLength(16);
        expect(pack.voicings).toHaveLength(16);
        for (let bar = 0; bar < 16; bar++) {
          expect(pack.chords[bar]).toBeGreaterThanOrEqual(0);
          expect(pack.chords[bar]).toBeLessThanOrEqual(6);
          expect(pack.voicings[bar].length).toBeGreaterThanOrEqual(4);
        }

        // Valid instruments
        for (const inst of [pack.padInst, pack.chorusInst, pack.arpInst, pack.bassInstA, pack.bassInstB, pack.soloVoiceA.inst, pack.soloVoiceB.inst]) {
          expect({ id, inst, valid: INST_SET.has(inst) }).toEqual({ id, inst, valid: true });
        }

        // Strict 16-char drum patterns & rhythmic invariants
        for (const [key, pat] of Object.entries(pack.drumPatterns)) {
          expect({ id, key, len: pat.length, ok: /^[kKCsbhoc.]{16}$/.test(pat) }).toEqual({
            id,
            key,
            len: 16,
            ok: true,
          });
        }
        expect(pack.drumPatterns.overworldKick).toBe('....k.......k...');
        expect(pack.drumPatterns.overworldLightSnare).toBe('....b.......b...');
        // Overworld bass stays OFF Beat 1 (steps 0..3 silent) and sits gently on Beats 2 & 4 (steps 4 & 12)
        expect(pack.bassPatterns.overworld.slice(0, 4)).toBe('....');
        expect(pack.bassPatterns.overworld[4]).not.toBe('.');
        expect(pack.bassPatterns.overworld[12]).not.toBe('.');

        // Intro kicks strictly on beats 1 & 3 (steps 0 and 8)
        const introKickSteps = [...pack.drumPatterns.intro]
          .map((ch, idx) => (ch === 'k' || ch === 'K' || ch === 'C' ? idx : -1))
          .filter((idx) => idx >= 0);
        expect({ id, introKickSteps }).toEqual({ id, introKickSteps: [0, 8] });

        // Battle A & B kicks on Four-on-the-Floor (steps 0, 4, 8, 12)
        for (const key of ['battleA', 'battleB'] as const) {
          const kickSteps = [...pack.drumPatterns[key]]
            .map((ch, idx) => (ch === 'k' || ch === 'K' || ch === 'C' ? idx : -1))
            .filter((idx) => idx >= 0);
          expect({ id, key, kickSteps }).toEqual({ id, key, kickSteps: [0, 4, 8, 12] });
        }

        // Strict 16-char bass patterns
        for (const [key, pat] of Object.entries(pack.bassPatterns)) {
          expect({ id, key, len: pat.length, ok: /^[R3578.\-]{16}$/.test(pat) }).toEqual({
            id,
            key,
            len: 16,
            ok: true,
          });
        }

        // Strict 16-char solo phrases & climax phrases
        for (const voice of [pack.soloVoiceA, pack.soloVoiceB]) {
          expect(voice.phrases.length).toBeGreaterThanOrEqual(4);
          for (const phrase of [...voice.phrases, voice.climaxPhrase]) {
            expect({ id, voice: voice.name, phrase, ok: /^[0-9a-eA-E.\-]{16}$/.test(phrase) }).toEqual({
              id,
              voice: voice.name,
              phrase,
              ok: true,
            });
          }
        }

        // All 6 weapon role styles valid
        for (const role of VALID_ROLES) {
          const style = pack.weaponStyles[role];
          expect(style).toBeDefined();
          expect(INST_SET.has(style.inst)).toBe(true);
          expect(INST_SET.has(style.overdriveInst)).toBe(true);
          if (style.accentDrum) expect(DRUM_SET.has(style.accentDrum)).toBe(true);
        }
      }
    });

    it('classifyWeaponRole covers every Armory weapon in WEAPON_VOICES across all 6 families + deterministic unknown fallback', () => {
      const armory = createMaxedSave().armory;
      const roleCounts = new Map<WeaponRoleFamily, number>();
      for (const id of Object.keys(WEAPON_VOICES)) {
        const role = classifyWeaponRole(id);
        expect(VALID_ROLES).toContain(role);
        roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
      }
      for (const id of armory) {
        expect(VALID_ROLES).toContain(classifyWeaponRole(id));
      }
      for (const role of VALID_ROLES) {
        expect(roleCounts.get(role) ?? 0).toBeGreaterThanOrEqual(6);
      }
      // Deterministic fallback for future/unknown weapons
      const fallbackA = classifyWeaponRole('quantum-banjo-999');
      expect(VALID_ROLES).toContain(fallbackA);
      expect(classifyWeaponRole('quantum-banjo-999')).toBe(fallbackA);
    });
  });

  // ── 2. 3-Stage Percussion & Groove ────────────────────────────────────────

  describe('3-Stage Percussion & Groove', () => {
    it('overworld plays gentle Beats 2 & 4 synthKick (steps 4 & 12, zero Beat 1 kick) + Beats 2 & 4 brushSnare when overworldLightSnare is true, and zero brushSnare when false', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        AudioConfigStore.setOverworldLightSnare(true);
        const drumHitsOn: { id: string; s16: number }[] = [];
        let currentS16 = 0;
        const drumSpy = jest.spyOn(instrumentsMod, 'drum').mockImplementation((id) => {
          drumHitsOn.push({ id, s16: currentS16 });
        });

        const conductor = new SynthwaveConductor();
        const owMix = restingMix('map');
        expect(owMix.battlePhase).toBe('overworld');
        const pack = SONG_PACKS[songId];
        const sd = 60 / pack.meta.bpm / 4;
        const env = { intensity: owMix.intensity, lead: 1, arp: 0, counter: 0, drums: owMix.drums };
        for (let s16 = 0; s16 < 16; s16++) {
          currentS16 = s16;
          conductor.playStep({ pack, step: s16, t: 1 + s16 * sd, sd, mix: owMix, env, slowMo: 1, heat: new Map(), soloWeaponId: null });
        }

        const kicks = drumHitsOn.filter((h) => h.id === 'synthKick').map((h) => h.s16);
        const brushes = drumHitsOn.filter((h) => h.id === 'brushSnare').map((h) => h.s16);
        expect({ songId, kicks }).toEqual({ songId, kicks: [4, 12] });
        expect({ songId, brushes }).toEqual({ songId, brushes: [4, 12] });

        // Toggle overworldLightSnare OFF -> zero brushSnare!
        AudioConfigStore.setOverworldLightSnare(false);
        drumHitsOn.length = 0;
        for (let s16 = 0; s16 < 16; s16++) {
          currentS16 = s16;
          conductor.playStep({ pack, step: s16, t: 1 + s16 * sd, sd, mix: owMix, env, slowMo: 1, heat: new Map(), soloWeaponId: null });
        }
        expect(drumHitsOn.filter((h) => h.id === 'synthKick').map((h) => h.s16)).toEqual([4, 12]);
        expect(drumHitsOn.filter((h) => h.id === 'brushSnare')).toEqual([]);
        drumSpy.mockRestore();
      }
    });

    it('intro fires synthKick strictly on Beats 1 & 3 (steps 0 & 8) across all 5 songs', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const kicks: number[] = [];
        let currentS16 = 0;
        const drumSpy = jest.spyOn(instrumentsMod, 'drum').mockImplementation((id) => {
          if (id === 'synthKick') kicks.push(currentS16);
        });

        const conductor = new SynthwaveConductor();
        const introMix = direct(makeMood({ battlePhase: 'intro', weapons: [] }));
        expect(introMix.battlePhase).toBe('intro');
        const pack = SONG_PACKS[songId];
        const sd = 60 / pack.meta.bpm / 4;
        const env = { intensity: introMix.intensity, lead: 1, arp: 0, counter: 0, drums: introMix.drums };
        for (let s16 = 0; s16 < 16; s16++) {
          currentS16 = s16;
          conductor.playStep({ pack, step: s16, t: 1 + s16 * sd, sd, mix: introMix, env, slowMo: 1, heat: new Map(), soloWeaponId: null });
        }

        expect({ songId, kicks }).toEqual({ songId, kicks: [0, 8] });
        drumSpy.mockRestore();
      }
    });

    it('battle fires Four-on-the-Floor synthKick on steps 0, 4, 8, 12 and triggers chip.sidechainPump on every kick', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const kicks: number[] = [];
        const pumps: number[] = [];
        let currentS16 = 0;
        const drumSpy = jest.spyOn(instrumentsMod, 'drum').mockImplementation((id) => {
          if (id === 'synthKick') kicks.push(currentS16);
        });
        const pumpSpy = jest.spyOn(chip, 'sidechainPump').mockImplementation(() => {
          pumps.push(currentS16);
        });

        const conductor = new SynthwaveConductor();
        const battleMix = direct(makeMood({ battlePhase: 'battle', foeHp: 0.6, combo: 2, weapons: [] }));
        const pack = SONG_PACKS[songId];
        const sd = 60 / pack.meta.bpm / 4;
        const env = { intensity: battleMix.intensity, lead: 1, arp: 1, counter: 0, drums: 2 };
        for (let s16 = 0; s16 < 16; s16++) {
          currentS16 = s16;
          conductor.playStep({ pack, step: s16, t: 1 + s16 * sd, sd, mix: battleMix, env, slowMo: 1, heat: new Map(), soloWeaponId: null });
        }

        expect({ songId, kicks }).toEqual({ songId, kicks: [0, 4, 8, 12] });
        expect({ songId, pumps }).toEqual({ songId, pumps: [0, 4, 8, 12] });
        drumSpy.mockRestore();
        pumpSpy.mockRestore();
      }
    });
  });

  // ── 3. Zero Constant Core Melody & Frequency Safety ───────────────────────

  describe('Zero constant core melody & frequency folding safety', () => {
    it('emits ZERO pulse1 core THEME notes across all 5 synthwave songs when weapons=[] & evolutions=[] and keeps all pitches <= 2600 Hz', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const toneSpy = jest.spyOn(chip, 'tone');
        const playSpy = jest.spyOn(chip, 'play');

        band.renderScript(
          6,
          [
            { at: 0, mood: makeMood({ battlePhase: 'overworld', arrangement: 'map', weapons: [], evolutions: [] }) },
            { at: 2, mood: makeMood({ battlePhase: 'intro', arrangement: 'meadow', weapons: [], evolutions: [] }) },
            { at: 4, mood: makeMood({ battlePhase: 'battle', arrangement: 'boss', foeHp: 0.3, combo: 4, weapons: [], evolutions: [] }) },
          ],
          0.05
        );

        const pulse1Calls = toneSpy.mock.calls.filter(([o]) => o.voice === 'pulse1');
        expect({ songId, pulse1Calls: pulse1Calls.length }).toEqual({ songId, pulse1Calls: 0 });
        expect(playSpy.mock.calls.length).toBeGreaterThan(20);
        for (const [, opts] of playSpy.mock.calls) {
          expect(opts.freq).toBeLessThanOrEqual(2600);
        }
        toneSpy.mockRestore();
        playSpy.mockRestore();
      }
    });
  });

  // ── 4. Weapons ARE the Melody (Per-Song Distinct, Stereo Interlock & Lv 1→4+) ──

  describe('Weapons ARE the melody (per-song distinct, stereo interlocking & Lv 1→4+)', () => {
    it('renders the same equipped weapon loadout with different instruments/timbres across different songs', () => {
      const loadout = ['blast-powder', 'prismatic-ray', 'amplifier-coil', 'rainbow-charm'];
      const signaturesBySong = new Map<SynthwaveSongId, string>();

      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        const roles = loadout.map((id) => classifyWeaponRole(id));
        const instSig = roles.map((r) => `${r}:${pack.weaponStyles[r].inst}/${pack.weaponStyles[r].overdriveInst}`).join('|');
        signaturesBySong.set(songId, instSig);

        // Also confirm actual rendered oscillator/filter signatures differ at runtime
        AudioConfigStore.setActiveSong(songId);
        AudioConfigStore.update((d) => {
          d.musicLayers.layers.pad.enabled = false;
          d.musicLayers.layers.bass.enabled = false;
          d.musicLayers.layers.subBass.enabled = false;
          d.musicLayers.layers.arp.enabled = false;
          d.musicLayers.layers.drums.enabled = false;
        });
        const playSpy = jest.spyOn(chip, 'play');
        const conductor = new SynthwaveConductor();
        const mix = direct(makeMood({
          battlePhase: 'battle',
          weapons: loadout,
          weaponLevels: { 'blast-powder': 3, 'prismatic-ray': 3, 'amplifier-coil': 3, 'rainbow-charm': 3 },
        }));
        runConductorBars(conductor, songId, mix, 2);
        expect(playSpy.mock.calls.length).toBeGreaterThan(8);
        playSpy.mockRestore();
        resetAudioConfigForTests();
      }

      // All 5 songs produce distinct instrument timbres for the exact same loadout
      expect(new Set(signaturesBySong.values()).size).toBe(5);
    });

    it('interlocks multiple equipped weapons in stereo call-and-response (distinct L/R panning & half-bar turn-taking)', () => {
      AudioConfigStore.setActiveSong('velvet-guillotine');
      AudioConfigStore.update((d) => {
        d.musicLayers.layers.pad.enabled = false;
        d.musicLayers.layers.bass.enabled = false;
        d.musicLayers.layers.subBass.enabled = false;
        d.musicLayers.layers.arp.enabled = false;
        d.musicLayers.layers.drums.enabled = false;
      });

      const firstHalfPans: number[] = [];
      const secondHalfPans: number[] = [];
      let currentS16 = 0;
      const playSpy = jest.spyOn(chip, 'play').mockImplementation((_patch, opts) => {
        if (typeof opts.pan === 'number') {
          if (currentS16 < 8) firstHalfPans.push(opts.pan);
          else secondHalfPans.push(opts.pan);
        }
      });

      const conductor = new SynthwaveConductor();
      // 2 weapons at Lv 2 (no opposite-pan Lv3 shadow yet) to observe clean stereo call & answer
      const mix = direct(makeMood({
        battlePhase: 'battle',
        weapons: ['blast-powder', 'prismatic-ray'],
        weaponLevels: { 'blast-powder': 2, 'prismatic-ray': 2 },
      }));
      const pack = SONG_PACKS['velvet-guillotine'];
      const sd = 60 / pack.meta.bpm / 4;
      const env = { intensity: 0.6, lead: 1, arp: 0, counter: 0, drums: 2 };
      // Bar 0: weapon 0 owns steps 0..7 on Left (-0.44), weapon 1 owns steps 8..15 on Right (+0.44)
      for (let s16 = 0; s16 < 16; s16++) {
        currentS16 = s16;
        conductor.playStep({ pack, step: s16, t: 1 + s16 * sd, sd, mix, env, slowMo: 1, heat: new Map(), soloWeaponId: null });
      }

      expect(firstHalfPans.length).toBeGreaterThan(0);
      expect(secondHalfPans.length).toBeGreaterThan(0);
      expect(firstHalfPans.every((p) => p < -0.2)).toBe(true);
      expect(secondHalfPans.every((p) => p > 0.2)).toBe(true);
      playSpy.mockRestore();
    });

    it('scales weapon riffs & band.fire() stings from Lv 1 → Lv 4+ (higher density, overdrive harmony, rising filter cutoff)', () => {
      AudioConfigStore.setActiveSong('redline-interceptor');
      AudioConfigStore.update((d) => {
        d.musicLayers.layers.pad.enabled = false;
        d.musicLayers.layers.bass.enabled = false;
        d.musicLayers.layers.subBass.enabled = false;
        d.musicLayers.layers.arp.enabled = false;
        d.musicLayers.layers.drums.enabled = false;
      });

      const riffStats = [1, 2, 3, 4].map((lv) => {
        const calls: { lpHz: number; pan: number; osc: string }[] = [];
        const playSpy = jest.spyOn(chip, 'play').mockImplementation((patch, opts) => {
          calls.push({ lpHz: opts.lpHz ?? 0, pan: opts.pan ?? 0, osc: patch.osc });
        });
        const conductor = new SynthwaveConductor();
        const mix = direct(makeMood({
          battlePhase: 'battle',
          combo: 0,
          weapons: ['prismatic-ray'],
          weaponLevels: { 'prismatic-ray': lv },
        }));
        // Use bar 1 (avoiding bar16===0 outrunBrass hook)
        runConductorBars(conductor, 'redline-interceptor', mix, 1, { startBar: 1 });
        playSpy.mockRestore();
        const maxLp = Math.max(...calls.map((c) => c.lpHz));
        const hasOppositePanHarmony = calls.some((c) => c.pan < 0) && calls.some((c) => c.pan > 0);
        return { lv, count: calls.length, maxLp, hasOppositePanHarmony };
      });

      // Rhythmic density & voice richness strictly grow Lv 1 < Lv 2 < Lv 3 <= Lv 4
      expect(riffStats[1].count).toBeGreaterThan(riffStats[0].count);
      expect(riffStats[2].count).toBeGreaterThan(riffStats[1].count);
      expect(riffStats[3].count).toBeGreaterThanOrEqual(riffStats[2].count);
      // Filter cutoff opens strictly monotonically from Lv 1 to Lv 4
      expect(riffStats[1].maxLp).toBeGreaterThan(riffStats[0].maxLp);
      expect(riffStats[2].maxLp).toBeGreaterThan(riffStats[1].maxLp);
      expect(riffStats[3].maxLp).toBeGreaterThan(riffStats[2].maxLp);
      // Overdrive opposite-pan harmony kicks in at Lv 3+
      expect(riffStats[0].hasOppositePanHarmony).toBe(false);
      expect(riffStats[1].hasOppositePanHarmony).toBe(false);
      expect(riffStats[2].hasOppositePanHarmony).toBe(true);
      expect(riffStats[3].hasOppositePanHarmony).toBe(true);

      // Verify band.fire(weaponId, slot, afterMs, level) stings enrich from Lv 1 -> Lv 4
      const stingStats = [1, 2, 3, 4].map((lv) => {
        const noteSpy = jest.spyOn(instrumentsMod, 'note');
        const drumSpy = jest.spyOn(instrumentsMod, 'drum');
        band.atTime(5 + lv, () => {
          band.fire('blast-powder', 0, 0, lv);
        });
        const noteCount = noteSpy.mock.calls.length;
        const maxLp = Math.max(...noteSpy.mock.calls.map(([, , , , o]) => o?.lpHz ?? 0));
        const drums = drumSpy.mock.calls.map(([d]) => d);
        noteSpy.mockRestore();
        drumSpy.mockRestore();
        return { lv, noteCount, maxLp, drums };
      });

      expect(stingStats[0].noteCount).toBe(2); // Lv 1: clean 2-note motif
      expect(stingStats[1].noteCount).toBeGreaterThan(stingStats[0].noteCount); // Lv 2: full motif + harmonic 5th
      expect(stingStats[2].noteCount).toBeGreaterThan(stingStats[1].noteCount); // Lv 3: dual-voice overdrive flare
      expect(stingStats[3].noteCount).toBeGreaterThan(stingStats[2].noteCount); // Lv 4: + upper-octave shimmer
      expect(stingStats[3].maxLp).toBeGreaterThan(stingStats[0].maxLp);
      expect(stingStats[2].drums.length).toBeGreaterThan(0);
    });
  });

  // ── 5. Passives & Boons Storytelling + moodOf Integration ─────────────────

  describe('Passives, Hot Streak & Boons musical storytelling', () => {
    it('hotStreak, passives, and boonCount each add measurable musical layers', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      const measureVoices = (patch: Partial<FightMood>) => {
        const playSpy = jest.spyOn(chip, 'play');
        const drumSpy = jest.spyOn(instrumentsMod, 'drum');
        const conductor = new SynthwaveConductor();
        const mix = direct(makeMood({ battlePhase: 'battle', weapons: [], ...patch }));
        runConductorBars(conductor, 'cloudline-drift', mix, 2);
        const total = playSpy.mock.calls.length + drumSpy.mock.calls.length;
        playSpy.mockRestore();
        drumSpy.mockRestore();
        return total;
      };

      const baseline = measureVoices({ hotStreak: false, passives: [], boonCount: 0 });
      const withHotStreak = measureVoices({ hotStreak: true, passives: [], boonCount: 0 });
      const withPassives = measureVoices({ hotStreak: false, passives: ['grudge', 'patience', 'thickHide'], boonCount: 0 });
      const withBoons = measureVoices({ hotStreak: false, passives: [], boonCount: 3 });

      expect(withHotStreak).toBeGreaterThan(baseline);
      expect(withPassives).toBeGreaterThan(baseline);
      expect(withBoons).toBeGreaterThan(baseline);
    });

    it('moodOf enters full battle phase immediately on fight start (even before first Set), drops to intro on intermission, and extracts weaponLevels/passives', () => {
      let run = startFight();
      const beforeMatch = moodOf(run, { arrangement: 'meadow', paused: false, timeTotal: run.timeLeft });
      expect(beforeMatch.battlePhase).toBe('battle');
      expect(Object.keys(beforeMatch.weaponLevels ?? {}).length).toBe(run.weapons.length);

      run = playSet({ ...run, foeHp: 200, foeMaxHp: 200 });
      const afterMatch = moodOf(run, { arrangement: 'meadow', paused: false, timeTotal: run.timeLeft });
      expect(afterMatch.battlePhase).toBe('battle');

      const intermission = moodOf({ ...run, status: 'intermission' }, { arrangement: 'meadow', paused: false, timeTotal: run.timeLeft });
      expect(intermission.battlePhase).toBe('intro');
    });
  });

  // ── 6. 1-Evo Soaring Solo & 2-Evo Stereo Dueling Solos ────────────────────

  describe('1-Evo Soaring Solo & 2-Evo Stereo Dueling Solos', () => {
    const evoA = WEAPON_EVOLUTIONS[0].id;
    const evoB = WEAPON_EVOLUTIONS[3].id;

    it('1 evolution activates duelStatus === "solo" with portamento glide (slideFrom) across all 5 songs', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const slideNotes: number[] = [];
        const playSpy = jest.spyOn(chip, 'play').mockImplementation((_patch, opts) => {
          if (typeof opts.slideFrom === 'number') slideNotes.push(opts.slideFrom);
        });

        const conductor = new SynthwaveConductor();
        const mix = direct(makeMood({ battlePhase: 'battle', evolutions: [evoA], evolutionEndsMs: 25000 }));
        runConductorBars(conductor, songId, mix, 2);

        expect(conductor.duelStatus).toBe('solo');
        expect(slideNotes.length).toBeGreaterThan(4);
        playSpy.mockRestore();
      }
    });

    it('2 evolutions traverse the full 8-bar stereo duel arc (duel-call-a -> duel-call-b -> duel-trade -> duel-climax twin-lead)', () => {
      AudioConfigStore.setActiveSong('redline-interceptor');
      // Isolate evolution layer so stereo panning & twin-lead harmony observations are 100% pure
      AudioConfigStore.update((d) => {
        d.musicLayers.layers.pad.enabled = false;
        d.musicLayers.layers.bass.enabled = false;
        d.musicLayers.layers.subBass.enabled = false;
        d.musicLayers.layers.arp.enabled = false;
        d.musicLayers.layers.drums.enabled = false;
        d.musicLayers.layers.weaponRiffs.enabled = false;
      });

      const barEvents: Record<number, { status: DuelStatus; notes: { s16: number; pan: number; freq: number; slideFrom?: number }[] }> = {};
      let curBar = 0;
      let curS16 = 0;
      const playSpy = jest.spyOn(chip, 'play').mockImplementation((_patch, opts) => {
        barEvents[curBar]?.notes.push({
          s16: curS16,
          pan: opts.pan ?? 0,
          freq: opts.freq,
          slideFrom: opts.slideFrom,
        });
      });

      const conductor = new SynthwaveConductor();
      const mix = direct(makeMood({
        battlePhase: 'battle',
        evolutions: [evoA, evoB],
        evolutionEndsMs: 30000,
      }));
      const pack = SONG_PACKS['redline-interceptor'];
      const sd = 60 / pack.meta.bpm / 4;
      const env = { intensity: 0.9, lead: 1, arp: 1, counter: 1, drums: 3 };

      for (let bar = 0; bar < 8; bar++) {
        curBar = bar;
        barEvents[bar] = { status: 'none', notes: [] };
        for (let s16 = 0; s16 < 16; s16++) {
          curS16 = s16;
          conductor.playStep({ pack, step: bar * 16 + s16, t: 1 + (bar * 16 + s16) * sd, sd, mix, env, slowMo: 1, heat: new Map(), soloWeaponId: null });
          barEvents[bar].status = conductor.duelStatus;
        }
      }

      // Status progression across the 8-bar arc
      expect(barEvents[0].status).toBe('duel-call-a');
      expect(barEvents[1].status).toBe('duel-call-a');
      expect(barEvents[2].status).toBe('duel-call-b');
      expect(barEvents[3].status).toBe('duel-call-b');
      expect(barEvents[4].status).toBe('duel-trade');
      expect(barEvents[5].status).toBe('duel-trade');
      expect(barEvents[6].status).toBe('duel-climax');
      expect(barEvents[7].status).toBe('duel-climax');

      // Bars 0-1: Soloist A rips on Left (-0.58) with gliding notes
      const bar1Left = barEvents[1].notes.filter((n) => n.pan <= -0.5);
      expect(bar1Left.length).toBeGreaterThan(4);

      // Bars 2-3: Soloist B answers on Right (+0.58)
      const bar2Right = barEvents[2].notes.filter((n) => n.pan >= 0.5);
      expect(bar2Right.length).toBeGreaterThan(3);

      // Bars 4-5: Rapid half-bar trading (steps 0..7 Left, steps 8..15 Right)
      const tradeFirstHalf = barEvents[4].notes.filter((n) => n.s16 < 8);
      const tradeSecondHalf = barEvents[4].notes.filter((n) => n.s16 >= 8);
      expect(tradeFirstHalf.length).toBeGreaterThan(0);
      expect(tradeSecondHalf.length).toBeGreaterThan(0);
      expect(tradeFirstHalf.every((n) => n.pan <= -0.5)).toBe(true);
      expect(tradeSecondHalf.every((n) => n.pan >= 0.5)).toBe(true);

      // Bars 6-7: Simultaneous twin-lead climax with Right harmonizing above Left (+3rd!)
      const climaxBar = barEvents[6].notes;
      const stepsWithBoth = new Set<number>();
      for (let s16 = 0; s16 < 16; s16++) {
        const left = climaxBar.find((n) => n.s16 === s16 && n.pan <= -0.5);
        const right = climaxBar.find((n) => n.s16 === s16 && n.pan >= 0.5);
        if (left && right) {
          stepsWithBoth.add(s16);
          expect(right.freq).toBeGreaterThan(left.freq);
        }
      }
      expect(stepsWithBoth.size).toBeGreaterThanOrEqual(4);
      playSpy.mockRestore();
    });
  });

  // ── 7. Dynamic Pitch Shifts Toggle ────────────────────────────────────────

  describe('Dynamic Pitch Shifts toggle', () => {
    const evoA = WEAPON_EVOLUTIONS[0].id;
    const evoB = WEAPON_EVOLUTIONS[3].id;

    it('keeps lift === 0 by default on all 5 synthwave songs even with high combo + 2 evolutions, and activates pitch lift when toggled ON', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        AudioConfigStore.setDynamicPitchShift(false);

        const highEnergy = makeMood({
          combo: 10,
          hotStreak: true,
          wave: 3,
          waves: 4,
          evolutions: [evoA, evoB],
          evolutionEndsMs: 25000,
        });
        expect(direct(highEnergy).lift).toBe(0);

        AudioConfigStore.setDynamicPitchShift(true);
        expect(direct(makeMood({ combo: 6, hotStreak: false, evolutions: [] })).lift).toBe(1);
        expect(direct(makeMood({ combo: 0, hotStreak: true, evolutions: [] })).lift).toBe(1);
        expect(direct(makeMood({ combo: 0, evolutions: [evoA], evolutionEndsMs: 25000 })).lift).toBe(2);
        expect(direct(highEnergy).lift).toBe(3);
      }
    });
  });

  // ── 8. Frozen Classic Score Preservation ──────────────────────────────────

  describe('Frozen Classic Score preservation', () => {
    it('switching to classic restores original pulse1 THEME lead, Classic wave/evo lift, and Classic weapon sting', () => {
      AudioConfigStore.setActiveSong('classic');
      expect(band.activeSong).toBe('classic');
      expect(band.duelStatus).toBe('none');

      // Classic lift formula intact even with dynamicPitchShift=false
      AudioConfigStore.setDynamicPitchShift(false);
      const evoMix = direct(
        makeMood({ wave: 2, waves: 4, evolutions: ['a', 'b'], evolutionEndsMs: 20000 }),
        () => ({ lift: 4, brighten: 1 })
      );
      expect(evoMix.lift).toBe(4 + 1 + 2);

      // Classic renders pulse1 THEME melody
      const toneSpy = jest.spyOn(chip, 'tone');
      band.renderPassage([{ arrangement: 'meadow', bars: 4 }], 0.05);
      expect(toneSpy.mock.calls.some(([o]) => o.voice === 'pulse1')).toBe(true);
      toneSpy.mockRestore();

      // Classic band.fire uses classic playSting (does not use synthwave playWeaponSting)
      const playSpy = jest.spyOn(chip, 'play');
      band.atTime(10, () => {
        band.fire('blast-powder', 0, 0, 4);
      });
      // Classic playSting plays weapon's base sting without Lv4 lpHz overrides
      expect(playSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(playSpy.mock.calls.every(([, o]) => o.lpHz === undefined)).toBe(true);
      playSpy.mockRestore();
    });
  });

  // ── 9. Config Persistence & JSON Round-Trip ───────────────────────────────

  describe('Soundtrack config persistence, JSON round-trip & sanitization', () => {
    it('round-trips full soundtrack settings through exportJson / importJson and MMKV save / reload', () => {
      AudioConfigStore.setActiveSong('sunset-boulevard');
      AudioConfigStore.setDynamicPitchShift(true);
      AudioConfigStore.setOverworldLightSnare(false);
      AudioConfigStore.update((d) => {
        d.soundtrack.sidechainDepth = 1.25;
        d.soundtrack.songOverrides['sunset-boulevard'] = { gain: 0.92, bpmScale: 1.05 };
        d.soundtrack.songOverrides['orbital-drift'] = { gain: 1.12, bpmScale: 0.95 };
      });
      AudioConfigStore.save();

      // Verify MMKV reload restores everything identically
      AudioConfigStore.reset();
      expect(AudioConfigStore.getDraft().soundtrack.activeSong).toBe('cloudline-drift');
      AudioConfigStore.reload();
      expect(AudioConfigStore.getDraft().soundtrack).toEqual({
        activeSong: 'sunset-boulevard',
        dynamicPitchShift: true,
        sidechainDepth: 1.25,
        overworldLightSnare: false,
        songOverrides: {
          ...FACTORY_AUDIO_CONFIG.soundtrack.songOverrides,
          'sunset-boulevard': { gain: 0.92, bpmScale: 1.05 },
          'orbital-drift': { gain: 1.12, bpmScale: 0.95 },
        },
      });

      // Full JSON export -> reset -> import round-trip
      const exported = AudioConfigStore.exportJson(true);
      resetAudioConfigForTests();
      const imported = AudioConfigStore.importJson(exported, { save: true });
      expect(imported.ok).toBe(true);
      expect(imported.mode).toBe('full');
      expect(AudioConfigStore.getDraft().soundtrack.activeSong).toBe('sunset-boulevard');
      expect(AudioConfigStore.getDraft().soundtrack.dynamicPitchShift).toBe(true);
      expect(AudioConfigStore.getDraft().soundtrack.overworldLightSnare).toBe(false);
      expect(AudioConfigStore.getDraft().soundtrack.sidechainDepth).toBe(1.25);
      expect(AudioConfigStore.getDraft().soundtrack.songOverrides['orbital-drift']).toEqual({ gain: 1.12, bpmScale: 0.95 });

      // Partial JSON import updates soundtrack cleanly without wiping unrelated fields
      const partial = AudioConfigStore.importJson(
        JSON.stringify({ soundtrack: { activeSong: 'redline-interceptor', dynamicPitchShift: false } })
      );
      expect(partial.ok).toBe(true);
      expect(partial.mode).toBe('partial');
      expect(AudioConfigStore.getDraft().soundtrack.activeSong).toBe('redline-interceptor');
      expect(AudioConfigStore.getDraft().soundtrack.dynamicPitchShift).toBe(false);
      expect(AudioConfigStore.getDraft().soundtrack.sidechainDepth).toBe(1.25);
    });

    it('sanitizeAudioConfig clamps out-of-range soundtrack fields and rejects unknown songIds safely', () => {
      const sanitized = sanitizeAudioConfig(
        {
          soundtrack: {
            activeSong: 'nonexistent-song-xyz',
            dynamicPitchShift: 'yes' as unknown as boolean,
            sidechainDepth: 99,
            overworldLightSnare: 123 as unknown as boolean,
            songOverrides: {
              'velvet-guillotine': { gain: -5, bpmScale: 9.9 },
              'cloudline-drift': { gain: 50, bpmScale: 0.1 },
            },
          },
        },
        FACTORY_AUDIO_CONFIG
      );

      expect(sanitized.soundtrack.activeSong).toBe(FACTORY_AUDIO_CONFIG.soundtrack.activeSong);
      expect(sanitized.soundtrack.dynamicPitchShift).toBe(false);
      expect(sanitized.soundtrack.sidechainDepth).toBe(1.5);
      expect(sanitized.soundtrack.overworldLightSnare).toBe(true);
      expect(sanitized.soundtrack.songOverrides['velvet-guillotine']).toEqual({ gain: 0, bpmScale: 1.35 });
      expect(sanitized.soundtrack.songOverrides['cloudline-drift']).toEqual({ gain: 2, bpmScale: 0.7 });
    });
  });

  // ── 10. Before Battle Spice & Repeating Distinct Per-Weapon Instruments ────

  describe('Before Battle intro spice & live repeating per-weapon loadout previews', () => {
    it('adds unmistakable spicy new layers on Before Battle (intro) with ZERO tempo change across all 5 songs', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const pack = SONG_PACKS[songId];

        const measure = (phase: 'overworld' | 'intro') => {
          const playSpy = jest.spyOn(chip, 'play');
          const drumSpy = jest.spyOn(instrumentsMod, 'drum');
          const conductor = new SynthwaveConductor();
          const mix = { ...restingMix('map'), battlePhase: phase, tempo: 1 };
          runConductorBars(conductor, songId, mix, 2);
          const voices = playSpy.mock.calls.length;
          const drums = drumSpy.mock.calls.length;
          const hats = drumSpy.mock.calls.filter(([id]) => id === 'hat' || id === 'openHat').length;
          playSpy.mockRestore();
          drumSpy.mockRestore();
          return { voices, drums, hats };
        };

        const ow = measure('overworld');
        const intro = measure('intro');
        expect({ songId, introVoices: intro.voices, owVoices: ow.voices }.introVoices).toBeGreaterThan(ow.voices);
        expect({ songId, introDrums: intro.drums, owDrums: ow.drums }.introDrums).toBeGreaterThan(ow.drums);
        expect({ songId, introHats: intro.hats }.introHats).toBeGreaterThan(0);

        // band.setLoadoutPreview keeps tempo locked at 1.0 (zero BPM jump!)
        band.playScreenMusic('map');
        band.setLoadoutPreview({ phase: 'intro', weapons: [] });
        expect(band.battlePhase).toBe('intro');
        expect(band.currentMix.tempo).toBe(1);
        expect(pack.meta.bpm).toBeGreaterThanOrEqual(102);
        band.setLoadoutPreview(null);
        expect(band.battlePhase).toBe('overworld');
        band.stop();
      }
    });

    it('gives every different weapon its OWN distinct instrument AND repeats sparse weapons like blast-powder every bar across all 5 songs', () => {
      const sampleWeapons = ['blast-powder', 'rainbow-charm', 'mending-charm', 'amplifier-coil', 'hot-potato', 'snowball'];

      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        // All 6 distinct sample weapons map to 6 distinct primary instruments (not collapsed to 6 coarse role buckets!)
        const resolvedInsts = sampleWeapons.map((id) =>
          resolveWeaponInstrument(WEAPON_VOICES[id].inst, pack.weaponStyles[classifyWeaponRole(id)])
        );
        expect({ songId, uniqueCount: new Set(resolvedInsts).size }).toEqual({ songId, uniqueCount: 6 });

        // Equipping Explosive Bombs (blast-powder) in Before Battle repeats brass + timpani on EVERY bar (0, 1, 2, 3)!
        AudioConfigStore.setActiveSong(songId);
        AudioConfigStore.update((d) => {
          d.musicLayers.layers.pad.enabled = false;
          d.musicLayers.layers.bass.enabled = false;
          d.musicLayers.layers.subBass.enabled = false;
          d.musicLayers.layers.arp.enabled = false;
        });
        const brassPatch = instrumentsMod.getActiveInstrumentPatch('brass');
        const brassBars = new Set<number>();
        const timpaniBars = new Set<number>();
        let curBar = 0;

        const playSpy = jest.spyOn(chip, 'play').mockImplementation((patch) => {
          if (patch.osc === brassPatch.osc && patch.a === brassPatch.a && patch.vol === brassPatch.vol) {
            brassBars.add(curBar);
          }
        });
        const drumSpy = jest.spyOn(instrumentsMod, 'drum').mockImplementation((id) => {
          if (id === 'timpani') timpaniBars.add(curBar);
        });

        const conductor = new SynthwaveConductor();
        const previewMix: Mix = {
          ...restingMix('map'),
          battlePhase: 'intro',
          weapons: ['blast-powder', 'rainbow-charm'],
          weaponLevels: { 'blast-powder': 1, 'rainbow-charm': 1 },
          spotlights: 2,
        };
        const sd = 60 / pack.meta.bpm / 4;
        const env = { intensity: 0.5, lead: 1, arp: 0, counter: 0, drums: 2 };
        for (let b = 0; b < 4; b++) {
          curBar = b;
          for (let s16 = 0; s16 < 16; s16++) {
            conductor.playStep({
              pack,
              step: b * 16 + s16,
              t: 1 + (b * 16 + s16) * sd,
              sd,
              mix: previewMix,
              env,
              slowMo: 1,
              heat: new Map(),
              soloWeaponId: null,
            });
          }
        }

        expect({ songId, brassBars: [...brassBars] }).toEqual({ songId, brassBars: [0, 1, 2, 3] });
        expect({ songId, timpaniBars: [...timpaniBars] }).toEqual({ songId, timpaniBars: [0, 1, 2, 3] });
        playSpy.mockRestore();
        drumSpy.mockRestore();
        resetAudioConfigForTests();
      }
    });

    it('preserves Before Battle loadout preview across live song switches and clears cleanly when leaving preview', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      band.playScreenMusic('map');
      band.setLoadoutPreview({
        phase: 'intro',
        weapons: ['blast-powder', 'mending-charm'],
        weaponLevels: { 'blast-powder': 2, 'mending-charm': 1 },
        highlightWeaponId: 'blast-powder',
      });

      expect(band.battlePhase).toBe('intro');
      expect(band.currentMix.weapons).toEqual(['blast-powder', 'mending-charm']);
      expect(band.heatOf('blast-powder')).toBeGreaterThan(0.5);

      // Switching songs live on Before Battle carries the exact preview phase & weapons into the new song!
      AudioConfigStore.setActiveSong('velvet-guillotine');
      expect(band.activeSong).toBe('velvet-guillotine');
      expect(band.battlePhase).toBe('intro');
      expect(band.currentMix.weapons).toEqual(['blast-powder', 'mending-charm']);
      expect(band.currentMix.tempo).toBe(1);

      // Swapping/removing a weapon immediately updates the repeating loadout & drops removed weapon heat
      band.setLoadoutPreview({
        phase: 'intro',
        weapons: ['mending-charm', 'snowball'],
        weaponLevels: { 'mending-charm': 1, snowball: 1 },
        highlightWeaponId: 'snowball',
      });
      expect(band.currentMix.weapons).toEqual(['mending-charm', 'snowball']);
      expect(band.heatOf('blast-powder')).toBe(0);
      expect(band.heatOf('snowball')).toBeGreaterThan(0.5);

      // Leaving Before Battle returns smoothly to calm Overworld with zero weapons
      band.setLoadoutPreview(null);
      expect(band.battlePhase).toBe('overworld');
      expect(band.currentMix.weapons).toEqual([]);
    });
  });

  // ── 11. Per-Song Adaptive SFX Palettes (Card Taps, Matches, Cues & Free Play) ──

  describe('Per-song adaptive SFX palettes (card taps, matches, combat cues & Free Play sfx)', () => {
    const INST_SET = new Set<string>(INSTRUMENT_IDS);
    const DRUM_SET = new Set<string>(DRUM_IDS);

    it('every synthwave SongPack defines a valid, distinct sfxPalette (with strict zero-6th hexatonic safeDegrees on Cloudline Drift)', () => {
      const signatures = new Set<string>();
      for (const id of SYNTHWAVE_SONG_IDS) {
        const pal = SONG_PACKS[id].sfxPalette;
        expect(INST_SET.has(pal.tapInst)).toBe(true);
        expect(DRUM_SET.has(pal.tapDrum)).toBe(true);
        expect(INST_SET.has(pal.chordInst)).toBe(true);
        expect(INST_SET.has(pal.bellInst)).toBe(true);
        expect(INST_SET.has(pal.sparkleInst)).toBe(true);
        expect(INST_SET.has(pal.stabInst)).toBe(true);
        expect(INST_SET.has(pal.swellInst)).toBe(true);
        if (pal.impactAccentDrum) expect(DRUM_SET.has(pal.impactAccentDrum)).toBe(true);
        expect(pal.safeDegrees.length).toBeGreaterThanOrEqual(5);
        signatures.add(`${pal.tapInst}|${pal.chordInst}|${pal.bellInst}|${pal.sparkleInst}|${pal.matchLpHz}`);
      }
      expect(signatures.size).toBe(5);
      // Cloudline Drift hexatonic safety: no degree 5 (C# in E Dorian)
      expect(SONG_PACKS['cloudline-drift'].sfxPalette.safeDegrees.every((d) => d % 7 !== 5)).toBe(true);
    });

    it('band.select() and band.payout() change timbre, warmth filter, and tape detuning per song while respecting <=18 voice budget & keeping Classic frozen', () => {
      const payoutSigs = new Set<string>();
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const pack = SONG_PACKS[songId];
        const noteSpy = jest.spyOn(instrumentsMod, 'note');
        const playSpy = jest.spyOn(chip, 'play');

        band.atTime(2, () => {
          band.select(1);
          band.select(2);
          band.select(3);
        });
        expect(noteSpy.mock.calls.every(([inst]) => inst === pack.sfxPalette.tapInst)).toBe(true);
        expect(noteSpy.mock.calls.every(([, , , , o]) => o?.lpHz === pack.sfxPalette.tapLpHz)).toBe(true);
        expect(noteSpy.mock.calls.every(([, , , , o]) => o?.detuneCents === pack.tuningCents)).toBe(true);

        noteSpy.mockClear();
        playSpy.mockClear();
        band.atTime(4, () => {
          band.payout({ combo: 12, tier: 3, rainbow: true });
        });
        const insts = noteSpy.mock.calls.map(([inst]) => inst);
        expect(insts).toContain(pack.sfxPalette.chordInst);
        expect(insts).toContain(pack.sfxPalette.bellInst);
        expect(insts).toContain(pack.sfxPalette.stabInst);
        expect(insts).toContain(pack.sfxPalette.sparkleInst);
        expect(noteSpy.mock.calls.every(([, , , , o]) => o?.lpHz === pack.sfxPalette.matchLpHz)).toBe(true);
        expect(noteSpy.mock.calls.every(([, , , , o]) => o?.detuneCents === pack.tuningCents)).toBe(true);
        expect(noteSpy.mock.calls.every(([, freq]) => freq <= 2600)).toBe(true);
        expect(playSpy.mock.calls.length).toBeLessThanOrEqual(18);

        payoutSigs.add(`${insts.join(',')}|${pack.sfxPalette.matchLpHz}`);
        noteSpy.mockRestore();
        playSpy.mockRestore();
      }
      expect(payoutSigs.size).toBe(5);

      // Frozen Classic still uses original kalimba / harp / bell / brassStab with no synthwave lpHz override
      AudioConfigStore.setActiveSong('classic');
      const classicSpy = jest.spyOn(instrumentsMod, 'note');
      band.atTime(6, () => {
        band.select(1);
        band.payout({ combo: 4, tier: 2, rainbow: false });
      });
      const classicInsts = classicSpy.mock.calls.map(([inst]) => inst);
      expect(classicInsts).toContain('kalimba');
      expect(classicInsts).toContain('harp');
      expect(classicInsts).toContain('bell');
      expect(classicInsts).toContain('brassStab');
      expect(classicSpy.mock.calls.every(([, , , , o]) => o?.lpHz === undefined)).toBe(true);
      classicSpy.mockRestore();
    });

    it('Free Play / menu sfx("match") & combat band.cue() adapt instruments, key, warmth & tape tuning per song (never hardcoding C-major clashes)', () => {
      const matchSignatures = new Set<string>();
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const pack = SONG_PACKS[songId];
        const noteSpy = jest.spyOn(instrumentsMod, 'note');
        const toneSpy = jest.spyOn(chip, 'tone');

        // Advance time safely past sfx() 35 ms de-dupe window across loop iterations
        band.atTime(10 + SYNTHWAVE_SONG_IDS.indexOf(songId), () => {
          band.cue('heal');
          band.cue('coins');
        });
        expect(noteSpy.mock.calls.length).toBeGreaterThan(2);
        expect(noteSpy.mock.calls.every(([, , , , o]) => o?.lpHz === pack.sfxPalette.cueLpHz)).toBe(true);
        expect(noteSpy.mock.calls.every(([, , , , o]) => o?.detuneCents === pack.tuningCents)).toBe(true);

        noteSpy.mockClear();
        toneSpy.mockClear();
        // Reset AudioContext time so sfx() dedupe passes cleanly for each song
        const mockCtx = makeMockAudioContext(44100);
        (mockCtx as unknown as { currentTime: number }).currentTime = 20 + SYNTHWAVE_SONG_IDS.indexOf(songId);
        const r = chip.useContext(mockCtx);
        try {
          sfx('match');
          sfx('click');
        } finally {
          r();
        }
        // Zero raw pulse1 clashes on synthwave match/click
        expect(toneSpy.mock.calls.length).toBe(0);
        const matchNotes = noteSpy.mock.calls.map(([inst, freq]) => `${inst}:${Math.round(freq)}`);
        expect(matchNotes.length).toBeGreaterThanOrEqual(5);
        expect(noteSpy.mock.calls.every(([, , , , o]) => o?.detuneCents === pack.tuningCents)).toBe(true);
        matchSignatures.add(matchNotes.join('|'));
        noteSpy.mockRestore();
        toneSpy.mockRestore();
      }
      // Every song produces a completely unique harmonic + timbral match sound!
      expect(matchSignatures.size).toBe(5);
    });
  });

  // ── 12. Startup Stutter Elimination, Seamless Handoff & Phase-Locked Recovery ──

  describe('Low Power Mode startup stutter elimination & seamless screen handoff', () => {
    it('synchronously pre-fills >= 1.0 s of calm overworld lookahead on play() with zero past-timestamp notes', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 2.0;
      const restore = chip.useContext(mockCtx);
      const playSpy = jest.spyOn(chip, 'play');
      const pumpSpy = jest.spyOn(chip, 'sidechainPump');
      try {
        band.stop();
        band.playScreenMusic('title');
        const internal = band as unknown as { step: number; nextTime: number };
        // Synchronously buffered >= 1.0 s ahead BEFORE the first setInterval tick even fires
        expect(internal.step).toBeGreaterThanOrEqual(8);
        expect(internal.nextTime - mockCtx.currentTime).toBeGreaterThanOrEqual(1.0);
        // Zero notes or sidechain pumps scheduled in the past
        expect(playSpy.mock.calls.length).toBeGreaterThan(0);
        expect(playSpy.mock.calls.every(([, o]) => o.at >= mockCtx.currentTime)).toBe(true);
        expect(pumpSpy.mock.calls.every(([at]) => at >= mockCtx.currentTime)).toBe(true);
      } finally {
        band.stop();
        playSpy.mockRestore();
        pumpSpy.mockRestore();
        restore();
      }
    });

    it('keeps playback 100% phase-locked with zero late notes after a simulated 1.8 s Low Power stall', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 1.0;
      const restore = chip.useContext(mockCtx);
      const playSpy = jest.spyOn(chip, 'play');
      const pumpSpy = jest.spyOn(chip, 'sidechainPump');
      try {
        band.stop();
        band.playScreenMusic('map');
        const internal = band as unknown as {
          step: number;
          nextTime: number;
          stepDur: () => number;
          schedule: () => void;
        };
        const sd = internal.stepDur();
        const anchorTime = internal.nextTime;
        const anchorStep = internal.step;

        playSpy.mockClear();
        pumpSpy.mockClear();

        // Simulate a heavy 1.8 s Low Power Mode main-thread freeze (past our 1.10 s lookahead!)
        mockCtx.currentTime = anchorTime + 0.7;
        internal.schedule();

        // Every recovered note & pump stays strictly in the future (NEVER clumped at ctx.currentTime!)
        expect(playSpy.mock.calls.length).toBeGreaterThan(0);
        expect(playSpy.mock.calls.every(([, o]) => o.at >= mockCtx.currentTime + 0.01)).toBe(true);
        expect(pumpSpy.mock.calls.every(([at]) => at >= mockCtx.currentTime + 0.01)).toBe(true);

        // Beat grid stays 100% phase-locked: (nextTime - anchorTime) === (step - anchorStep) * stepDur
        const deltaSteps = internal.step - anchorStep;
        expect(deltaSteps).toBeGreaterThan(0);
        expect(Math.abs((internal.nextTime - anchorTime) - deltaSteps * sd)).toBeLessThan(0.002);
      } finally {
        band.stop();
        playSpy.mockRestore();
        pumpSpy.mockRestore();
        restore();
      }
    });

    it('hands off Main Menu → Adventure Map via releaseScreenMusic() with zero stop gap, continuous step count & cushion()', () => {
      jest.useFakeTimers();
      AudioConfigStore.setActiveSong('cloudline-drift');
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 3.0;
      const restore = chip.useContext(mockCtx);
      const stopSpy = jest.spyOn(band, 'stop');
      try {
        band.stop();
        stopSpy.mockClear();

        band.playScreenMusic('title');
        expect(band.isPlaying).toBe(true);

        // Pre-transition cushion tops up the native Web Audio queue to ~3.2 s ahead!
        band.cushion(3.2);
        const internal = band as unknown as { step: number; nextTime: number };
        const stepAfterCushion = internal.step;
        expect(internal.nextTime - mockCtx.currentTime).toBeGreaterThanOrEqual(3.0);

        // Outgoing MainMenu releases music; incoming AdventureMap claims it in the same transition
        band.releaseScreenMusic('title', 150);
        band.playScreenMusic('map');

        // Advance timers well past the deferred release window — stop() must NEVER fire!
        jest.advanceTimersByTime(400);
        expect(stopSpy).not.toHaveBeenCalled();
        expect(band.isPlaying).toBe(true);
        expect(band.current).toBe('map');
        expect(internal.step).toBeGreaterThanOrEqual(stepAfterCushion);

        // If a screen releases with NO incoming claimant, deferred release cleanly stops and resets step = 0
        band.releaseScreenMusic('map', 150);
        jest.advanceTimersByTime(200);
        expect(stopSpy).toHaveBeenCalledTimes(1);
        expect(band.isPlaying).toBe(false);
        expect(internal.step).toBe(0);
      } finally {
        band.stop();
        stopSpy.mockRestore();
        restore();
        jest.useRealTimers();
      }
    });

    it('fadeOutMusicVoices() silences ringing music pads on stop() while preserving active SFX voices', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 5.0;
      const restore = chip.useContext(mockCtx);
      try {
        band.stop();
        band.playScreenMusic('title');
        // Play a long SFX voice alongside the ringing music pads
        const sfxPatch = instrumentsMod.getActiveInstrumentPatch('bell');
        chip.play(sfxPatch, { freq: 523.25, at: 5.02, dur: 1.5, bus: 'sfx', tier: 'A' });
        const voicesBefore = chip.activeVoices;
        expect(voicesBefore).toBeGreaterThan(2);

        band.stop();
        // Only the SFX voice remains active; all ringing music pads were cleanly faded & pruned!
        expect(chip.activeVoices).toBe(1);
      } finally {
        band.stop();
        restore();
      }
    });
  });

  // ── 13. Full Audio Mesh Polish Regression Guards ───────────────────────────

  describe('Audio mesh polish invariants (register separation, harmony, headroom, dedupe & handoffs)', () => {
    it('separates bass (MIDI 36-47) and pads (MIDI 48-59, strictly +12 semis above bass) with centered root pan across all 5 songs x 16 bars', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        for (let bar = 0; bar < 16; bar++) {
          const root = synthwaveChordRoot(pack, bar);
          const bassOct = resolveBassOctave(pack.meta.mode, pack.key, root, pack.bassOctave);
          const padOct = resolvePadOctave(bassOct);
          const bassMidi = degreeToMidi(pack.meta.mode, pack.key, root, bassOct);
          const padMidi = degreeToMidi(pack.meta.mode, pack.key, root, padOct);
          expect(bassMidi).toBeGreaterThanOrEqual(36);
          expect(bassMidi).toBeLessThanOrEqual(47);
          expect(padMidi - bassMidi).toBe(12);
        }

        // Overworld pad root is centered (pan === 0) to eliminate L/R tilt
        AudioConfigStore.setActiveSong(songId);
        AudioConfigStore.update((d) => {
          d.musicLayers.layers.bass.enabled = false;
          d.musicLayers.layers.subBass.enabled = false;
          d.musicLayers.layers.arp.enabled = false;
          d.musicLayers.layers.drums.enabled = false;
          d.musicLayers.layers.weaponRiffs.enabled = false;
        });
        const pans: number[] = [];
        const playSpy = jest.spyOn(chip, 'play').mockImplementation((_patch, opts) => {
          pans.push(opts.pan ?? 0);
        });
        const conductor = new SynthwaveConductor();
        runConductorBars(conductor, songId, restingMix('map'), 2);
        expect(pans[0]).toBe(0);
        const avgPan = pans.reduce((a, b) => a + b, 0) / Math.max(1, pans.length);
        expect(Math.abs(avgPan)).toBeLessThanOrEqual(0.15);
        playSpy.mockRestore();
        resetAudioConfigForTests();
      }
    });

    it('keeps safeDegrees strictly 1-octave (<7) & monotonic past rung 7, and eliminates b9 / nat11 / maj3-vs-sus4 / Cloudline C# clashes via conformChordDegree', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        expect(pack.sfxPalette.safeDegrees.length).toBeGreaterThanOrEqual(5);
        expect(pack.sfxPalette.safeDegrees.every((d) => d >= 0 && d < 7)).toBe(true);

        // Strictly monotonic climb across 16 rungs (no backward pitch drop at rung 7!)
        let prevLadder = -Infinity;
        for (let r = 0; r < 16; r++) {
          const deg = songSafeLadderDegree(pack, r);
          expect(deg).toBeGreaterThan(prevLadder);
          prevLadder = deg;
        }

        for (let bar = 0; bar < 16; bar++) {
          const root = synthwaveChordRoot(pack, bar);
          const voicing = songChordVoicing(pack, bar);
          const rootSemis = degreeToSemis(pack.meta.mode, root);
          const hasMaj3 = voicing.some((v) => ((degreeToSemis(pack.meta.mode, root + v) - rootSemis) % 12 + 12) % 12 === 4);
          const hasSus4 = voicing.some((v) => ((degreeToSemis(pack.meta.mode, root + v) - rootSemis) % 12 + 12) % 12 === 5);

          for (let testDeg = root; testDeg <= root + 15; testDeg++) {
            const safe = conformChordDegree(pack.meta.mode, root, voicing, testDeg, songId);
            const rel = ((degreeToSemis(pack.meta.mode, safe) - rootSemis) % 12 + 12) % 12;
            expect(rel).not.toBe(1); // never b9
            if (hasMaj3) expect(rel).not.toBe(5); // never nat11 vs maj3
            if (hasSus4) expect(rel).not.toBe(4); // never maj3 vs sus4
            if (songId === 'cloudline-drift') {
              expect(((safe % 7) + 7) % 7).not.toBe(5); // never C# on Cloudline Drift
            }
          }

          // chordConsonantLadderDegree also climbs monotonically without Cloudline deg-5
          let prevCons = -Infinity;
          for (let r = 0; r < 12; r++) {
            const cd = chordConsonantLadderDegree(pack, bar, root, r);
            expect(cd).toBeGreaterThan(prevCons);
            if (songId === 'cloudline-drift') {
              expect(((cd % 7) + 7) % 7).not.toBe(5);
            }
            prevCons = cd;
          }
        }
      }
    });

    it('never silences half-bar-only weapons in 4-weapon Battle loadouts and leaves Before Battle intro weapon riffs un-sidechained', () => {
      AudioConfigStore.setActiveSong('velvet-guillotine');
      AudioConfigStore.update((d) => {
        d.musicLayers.layers.pad.enabled = false;
        d.musicLayers.layers.bass.enabled = false;
        d.musicLayers.layers.subBass.enabled = false;
        d.musicLayers.layers.arp.enabled = false;
        d.musicLayers.layers.drums.enabled = false;
      });

      const halfBarLoadout = ['long-fuse', 'war-drum', 'chrono-shard', 'rust'];
      const notePans: number[] = [];
      const playSpy = jest.spyOn(chip, 'play').mockImplementation((_patch, opts) => {
        notePans.push(opts.pan ?? 0);
      });
      const conductor = new SynthwaveConductor();
      const mix = direct(makeMood({
        battlePhase: 'battle',
        weapons: halfBarLoadout,
        weaponLevels: { 'long-fuse': 2, 'war-drum': 2, 'chrono-shard': 2, rust: 2 },
      }));
      runConductorBars(conductor, 'velvet-guillotine', mix, 4);
      // Both left (idx 0, 2 -> long-fuse & chrono-shard) and right (idx 1, 3 -> war-drum & rust) fire notes across the 4 bars!
      expect(notePans.filter((p) => p < -0.3).length).toBeGreaterThan(4);
      expect(notePans.filter((p) => p > 0.3).length).toBeGreaterThan(4);
      playSpy.mockRestore();

      // Before Battle intro weapon riffs are NOT sidechained (so Beat 1 & 3 attacks punch through cleanly)
      const beat1Sidechains: boolean[] = [];
      let curS16 = 0;
      const introSpy = jest.spyOn(chip, 'play').mockImplementation((_patch, opts) => {
        // On Beat 1 (s16 === 0), blast-powder fires its primary riff while velvet's horrorOrgan only fires on 6/14/15
        if (curS16 === 0) beat1Sidechains.push(Boolean(opts.sidechain));
      });
      const introMix: Mix = {
        ...restingMix('map'),
        battlePhase: 'intro',
        weapons: ['blast-powder', 'prismatic-ray'],
        weaponLevels: { 'blast-powder': 1, 'prismatic-ray': 1 },
        spotlights: 2,
      };
      const introPack = SONG_PACKS['velvet-guillotine'];
      const introSd = 60 / introPack.meta.bpm / 4;
      const introEnv = { intensity: introMix.intensity, lead: 1, arp: 0, counter: 0, drums: introMix.drums };
      const introCond = new SynthwaveConductor();
      for (let b = 0; b < 2; b++) {
        for (let s16 = 0; s16 < 16; s16++) {
          curS16 = s16;
          introCond.playStep({
            pack: introPack,
            step: b * 16 + s16,
            t: 1 + (b * 16 + s16) * introSd,
            sd: introSd,
            mix: introMix,
            env: introEnv,
            slowMo: 1,
            heat: new Map(),
            soloWeaponId: null,
          });
        }
      }
      expect(beat1Sidechains.length).toBeGreaterThanOrEqual(2);
      expect(beat1Sidechains.every((sc) => sc === false)).toBe(true);
      introSpy.mockRestore();
    });

    it('enforces <= 18 TOTAL voices (chip.play + chip.noise) on MEGA + Rainbow payout and <= -0.45 dBFS soft-clip headroom across all 6 songs', () => {
      expect(SOFT_CLIP_CEILING).toBeLessThanOrEqual(Math.pow(10, -0.45 / 20) + 1e-6);

      for (const songId of SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const playSpy = jest.spyOn(chip, 'play');
        const noiseSpy = jest.spyOn(chip, 'noise');
        band.atTime(8 + SONG_IDS.indexOf(songId), () => {
          band.payout({ combo: 12, tier: 3, rainbow: true });
        });
        const totalVoices = playSpy.mock.calls.length + noiseSpy.mock.calls.length;
        expect({ songId, totalVoices }).toEqual({ songId, totalVoices: expect.any(Number) });
        expect(totalVoices).toBeLessThanOrEqual(18);
        playSpy.mockRestore();
        noiseSpy.mockRestore();
      }
    });

    it('keeps band.harmonicContext() locked to live bar 0 even after 1.1s lookahead + 3.2s cushion, and preserves live step on Synthwave enterFight()', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 2.0;
      const restore = chip.useContext(mockCtx);
      try {
        band.stop();
        band.play('map');
        const hcAfterPlay = band.harmonicContext();
        expect(hcAfterPlay.barAt).toBe(0);
        expect(hcAfterPlay.root).toBe(SONG_PACKS['cloudline-drift'].chords[0]);

        band.cushion(3.2);
        const hcAfterCushion = band.harmonicContext();
        expect(hcAfterCushion.barAt).toBe(0);
        expect(hcAfterCushion.root).toBe(SONG_PACKS['cloudline-drift'].chords[0]);

        // Transitioning into fight from running Synthwave keeps the live step counter (zero mid-bar step-0 jump!)
        const internal = band as unknown as { step: number };
        const stepBeforeFight = internal.step;
        expect(stepBeforeFight).toBeGreaterThan(8);
        band.enterFight(makeMood({ battlePhase: 'intro', weapons: ['blast-powder'] }));
        expect(internal.step).toBeGreaterThanOrEqual(stepBeforeFight);
      } finally {
        band.stop();
        restore();
      }
    });

    it('locks Synthwave evolve(), all 14 fighter voices, and Lv4 weapon stings to active bar chord consonance, warmth lpHz, tape detuneCents & <= 2400 Hz', () => {
      const checkBarConsonant = (songId: SynthwaveSongId, bar: number, hz: number, detuneCents: number) => {
        const pack = SONG_PACKS[songId];
        const root = synthwaveChordRoot(pack, bar);
        const voicing = songChordVoicing(pack, bar);
        const chordPcs = new Set(
          voicing.map((v) => ((pack.key + degreeToSemis(pack.meta.mode, root + v)) % 12 + 12) % 12)
        );
        const midi = Math.round(69 + 12 * Math.log2(hz / 440) + detuneCents / 100);
        const pc = ((midi % 12) + 12) % 12;
        if (chordPcs.has(pc)) return true;
        for (const cp of chordPcs) {
          const dist = (pc - cp + 12) % 12;
          if (dist === 1 || dist === 11) return false;
        }
        return true;
      };

      // 1. All 14 playable fighter voices on Cloudline Drift Bar 13 (A9sus4) & Orbital Drift Bar 15 (F9sus4)
      for (const [songId, bar] of [['cloudline-drift', 13], ['orbital-drift', 15]] as const) {
        AudioConfigStore.setActiveSong(songId);
        const pack = SONG_PACKS[songId];
        const barSec = (4 * 60) / pack.meta.bpm;
        const tAtBar = 0.05 + bar * barSec + 0.04;
        const noteSpy = jest.spyOn(instrumentsMod, 'note');
        let capturedCalls: Parameters<typeof instrumentsMod.note>[] = [];
        band.renderScript(
          (bar + 1) * barSec,
          [
            { at: 0, mood: makeMood({ battlePhase: 'battle' }) },
            {
              at: tAtBar - 0.05,
              run: () => {
                noteSpy.mockClear();
                for (const fighter of FIGHTER_VOICE_IDS) {
                  for (const kind of ['signature', 'cheer', 'hurt'] as const) {
                    band.fighterCall(fighter, kind, { bypassCooldown: true });
                  }
                }
                capturedCalls = [...noteSpy.mock.calls];
              },
            },
          ],
          0.05
        );
        expect(capturedCalls.length).toBeGreaterThan(FIGHTER_VOICE_IDS.length * 3);
        for (const [, freq, , , o] of capturedCalls) {
          expect(freq).toBeLessThanOrEqual(2400.1);
          expect(o?.lpHz).toBe(pack.sfxPalette.cueLpHz);
          expect(o?.detuneCents).toBe(pack.tuningCents);
          expect(checkBarConsonant(songId, bar, freq, 0)).toBe(true);
          if (typeof o?.slideTo === 'number') {
            expect(o.slideTo).toBeLessThanOrEqual(2400.1);
            expect(checkBarConsonant(songId, bar, o.slideTo, 0)).toBe(true);
          }
        }
        noteSpy.mockRestore();
      }

      // 2. Lv 4 weapon stings on sus4 / add9 bars (Redline Bar 0 D5add9, Orbital Bar 15 F9sus4, Cloudline Bar 13 A9sus4)
      const stingWeapons = ['rainbow-charm', 'flint-spark', 'prismatic-ray', 'echo-stone', 'blast-powder', 'war-drum'];
      for (const [songId, bar] of [['redline-interceptor', 0], ['orbital-drift', 15], ['cloudline-drift', 13]] as const) {
        AudioConfigStore.setActiveSong(songId);
        const pack = SONG_PACKS[songId];
        const maxLp = Math.round(pack.sfxPalette.matchLpHz * 1.15);
        const barSec = (4 * 60) / pack.meta.bpm;
        const noteSpy = jest.spyOn(instrumentsMod, 'note');
        let stingCalls: Parameters<typeof instrumentsMod.note>[] = [];
        band.renderScript(
          (bar + 1) * barSec,
          [
            { at: 0, mood: makeMood({ battlePhase: 'battle' }) },
            {
              at: bar * barSec + 0.04,
              run: (b) => {
                noteSpy.mockClear();
                for (const wid of stingWeapons) b.fire(wid, 0, 0, 4);
                stingCalls = [...noteSpy.mock.calls];
              },
            },
          ],
          0.05
        );
        expect(stingCalls.length).toBeGreaterThan(stingWeapons.length * 2);
        for (const [, freq, , , o] of stingCalls) {
          expect(freq).toBeLessThanOrEqual(2400.1);
          expect(o?.lpHz).toBeDefined();
          expect(o!.lpHz!).toBeLessThanOrEqual(maxLp);
          expect(o?.detuneCents).toBe(pack.tuningCents);
          expect(checkBarConsonant(songId, bar, freq, 0)).toBe(true);
        }
        noteSpy.mockRestore();
      }

      // 3. Synthwave evolve() stays in pack.key with matchLpHz & tuningCents (no +theme.lift clash)
      AudioConfigStore.setActiveSong('cloudline-drift');
      const cloudPack = SONG_PACKS['cloudline-drift'];
      const evoSpy = jest.spyOn(instrumentsMod, 'note');
      band.atTime(12, () => {
        band.evolve(WEAPON_EVOLUTIONS[0].id);
      });
      expect(evoSpy.mock.calls.length).toBeGreaterThan(5);
      for (const [, freq, , , o] of evoSpy.mock.calls) {
        expect(o?.lpHz).toBe(cloudPack.sfxPalette.matchLpHz);
        expect(o?.detuneCents).toBe(cloudPack.tuningCents);
        const pc = ((Math.round(69 + 12 * Math.log2(freq / 440)) % 12) + 12) % 12;
        // Never C# (pc 1) on Cloudline Drift!
        expect(pc).not.toBe(1);
      }
      evoSpy.mockRestore();
    });

    it('caps chip.play() filter envelope peak at <= o.lpHz * 1.45 on Synthwave while leaving Classic (no o.lpHz) uncapped', () => {
      const mockCtx = makeMockAudioContext(44100);
      const createdFilters: { frequency: { setValueAtTime: jest.Mock } }[] = [];
      const origCreate = mockCtx.createBiquadFilter as jest.Mock;
      mockCtx.createBiquadFilter = jest.fn(() => {
        const f = origCreate();
        createdFilters.push(f);
        return f;
      });
      const restore = chip.useContext(mockCtx);
      try {
        const pluck = instrumentsMod.getActiveInstrumentPatch('arpPluck');
        createdFilters.length = 0;
        chip.play(pluck, { freq: 440, at: 1.1, dur: 0.2, bus: 'sfx', tier: 'B', lpHz: 2100 });
        const voiceFilterSynth = createdFilters[createdFilters.length - 1];
        const envPeakSynth = voiceFilterSynth.frequency.setValueAtTime.mock.calls[0]?.[0] as number;
        expect(envPeakSynth).toBeLessThanOrEqual(2100 * 1.45 + 1);

        createdFilters.length = 0;
        chip.play(pluck, { freq: 440, at: 1.5, dur: 0.2, bus: 'sfx', tier: 'B' });
        const voiceFilterClassic = createdFilters[createdFilters.length - 1];
        const envPeakClassic = voiceFilterClassic.frequency.setValueAtTime.mock.calls[0]?.[0] as number;
        expect(envPeakClassic).toBeGreaterThan(2100 * 1.45);
      } finally {
        restore();
      }
    });

    it('deduplicates Rainbow Set extra rainbow cues, staggers paired weapon stings at slot+0.5, deduplicates Boss KO & multSlam impacts, and ramps ambience teardown smoothly', () => {
      // 1. soundsFor suppresses duplicate rainbow cue on Rainbow Set & staggers weapon sting at slot + 0.5
      const rainbowSounds = soundsFor(
        [
          { id: 1, type: 'hit', amount: 8 },
          { id: 2, type: 'rainbow', amount: 12 },
          { id: 3, type: 'purity_max', amount: 1 },
          { id: 4, type: 'blast', amount: 6 },
          { id: 5, type: 'coins', amount: 3 },
        ],
        { weapons: ['blast-powder'], combo: 3 }
      );
      expect(rainbowSounds.some((s) => s.kind === 'cue' && s.name === 'rainbow')).toBe(false);
      const blastCue = rainbowSounds.find((s) => s.kind === 'cue' && s.name === 'blast');
      const blastSting = rainbowSounds.find((s) => s.kind === 'sting' && s.weapon === 'blast-powder');
      const coinsCue = rainbowSounds.find((s) => s.kind === 'cue' && s.name === 'coins');
      expect(blastCue && blastSting && coinsCue).toBeTruthy();
      expect((blastSting as { slot: number }).slot).toBe((blastCue as { slot: number }).slot + 0.5);
      expect((coinsCue as { slot: number }).slot).toBe((blastCue as { slot: number }).slot + 1);

      // 2. Boss KO stack deduplicates impactCrack/timpani/subDrop within 150-250 ms
      AudioConfigStore.setActiveSong('velvet-guillotine');
      const drumSpy = jest.spyOn(instrumentsMod, 'drum');
      const subSpy = jest.spyOn(instrumentsMod, 'subDrop');
      band.atTime(20, () => {
        band.cue('foeDefeated');
        band.cue('slowMoDefeat', { amount: 2 });
        band.cue('killCamShatter');
      });
      const cracks = drumSpy.mock.calls.filter(([id]) => id === 'impactCrack').length;
      const timpanis = drumSpy.mock.calls.filter(([id]) => id === 'timpani').length;
      expect(cracks).toBe(1);
      expect(timpanis).toBe(1);
      expect(subSpy.mock.calls.length).toBeLessThanOrEqual(1);
      drumSpy.mockRestore();
      subSpy.mockRestore();

      // 3. multSlam suppresses duplicate impactCrack right after heavy payout
      const slamDrumSpy = jest.spyOn(instrumentsMod, 'drum');
      band.atTime(25, () => {
        band.payout({ combo: 6, tier: 3, rainbow: false });
        slamDrumSpy.mockClear();
        band.cue('multSlam', { amount: 3 });
      });
      expect(slamDrumSpy.mock.calls.some(([id]) => id === 'impactCrack')).toBe(false);
      slamDrumSpy.mockRestore();

      // 4. ambience.stop() linearly ramps outGain to 0 over 20 ms before stopping sources when AudioContext is running
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 4.0;
      const restore = chip.useContext(mockCtx);
      try {
        ambience.setBiome('meadow');
        const createdGains = (mockCtx.createGain as jest.Mock).mock.results.map((r) => r.value);
        ambience.stop();
        const rampedToZero = createdGains.some((g) =>
          (g.gain.linearRampToValueAtTime as jest.Mock).mock.calls.some(([v, t]) => v === 0 && t > 4.0)
        );
        expect(rampedToZero).toBe(true);
      } finally {
        ambience.stop();
        restore();
      }
    });

    it('keeps Before Battle (intro) closer to Map than Battle, makes Battle Opening (0 matches) immediately more exciting, and escalates further on active matches', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const pack = SONG_PACKS[songId];

        // 1. Perceptual (octave-scale) filter cutoff: intro sits strictly closer to overworld than to battle (18%..40%)
        const introFilterOctaveShare =
          Math.log2(pack.filterHz.intro / pack.filterHz.overworld) /
          Math.log2(pack.filterHz.battle / pack.filterHz.overworld);
        expect({ songId, introFilterOctaveShare }).toEqual({
          songId,
          introFilterOctaveShare: expect.any(Number),
        });
        expect(introFilterOctaveShare).toBeGreaterThan(0.18);
        expect(introFilterOctaveShare).toBeLessThan(0.4);

        // 2. Intro drums reserve gated snares, claps, and open hats strictly for Battle
        expect(pack.drumPatterns.intro).not.toMatch(/[KCsSo]/);

        // 3. Measure voice energy, brightness (mean lpHz), & drum intensity across Overworld -> Intro (3w) -> Battle Opening (combo=0, 3w) -> Battle Active (combo=5, hotStreak, 3w)
        const measureStage = (mix: Mix) => {
          const playSpy = jest.spyOn(chip, 'play');
          const drumSpy = jest.spyOn(instrumentsMod, 'drum');
          const conductor = new SynthwaveConductor();
          runConductorBars(conductor, songId, mix, 2);
          const voices = playSpy.mock.calls.length;
          const lpValues = playSpy.mock.calls
            .map(([, o]) => o.lpHz)
            .filter((hz): hz is number => typeof hz === 'number');
          const avgLpHz = lpValues.reduce((a, b) => a + b, 0) / Math.max(1, lpValues.length);
          const drums = drumSpy.mock.calls.length;
          const gatedOrOpen = drumSpy.mock.calls.filter(
            ([id]) => id === 'gatedSnare' || id === 'clap' || id === 'openHat'
          ).length;
          playSpy.mockRestore();
          drumSpy.mockRestore();
          return { voices, avgLpHz, drums, gatedOrOpen };
        };

        const sampleWeapons = ['blast-powder', 'prismatic-ray', 'mending-charm'];
        const lv1 = { 'blast-powder': 1, 'prismatic-ray': 1, 'mending-charm': 1 };
        const lv3 = { 'blast-powder': 3, 'prismatic-ray': 3, 'mending-charm': 3 };

        const ow = measureStage(restingMix('map'));
        const intro = measureStage({
          ...restingMix('map'),
          battlePhase: 'intro',
          weapons: sampleWeapons,
          weaponLevels: lv1,
          spotlights: 3,
        });
        const battleOpen = measureStage(
          direct(
            makeMood({
              arrangement: 'meadow',
              battlePhase: 'battle',
              foeHp: 1,
              combo: 0,
              hotStreak: false,
              weapons: sampleWeapons,
              weaponLevels: lv1,
            })
          )
        );
        const battleHot = measureStage(
          direct(
            makeMood({
              arrangement: 'meadow',
              battlePhase: 'battle',
              foeHp: 0.45,
              combo: 5,
              hotStreak: true,
              weapons: sampleWeapons,
              weaponLevels: lv3,
              passives: ['grudge', 'patience'],
            })
          )
        );

        // Strict escalation across Map -> Before Battle -> Battle Opening (0 matches) -> Active Battle (combos/matches)!
        expect(intro.drums).toBeGreaterThan(ow.drums);
        expect(intro.gatedOrOpen).toBe(0);
        expect(battleOpen.drums).toBeGreaterThan(intro.drums);
        expect(battleOpen.gatedOrOpen).toBeGreaterThan(0);
        expect(battleOpen.voices + battleOpen.drums).toBeGreaterThan(intro.voices + intro.drums);
        expect(battleOpen.avgLpHz).toBeGreaterThan(intro.avgLpHz * 1.35);
        expect(battleHot.voices).toBeGreaterThan(battleOpen.voices);
        expect(battleHot.avgLpHz).toBeGreaterThan(battleOpen.avgLpHz);
      }
    });
  });

  // ── 14. Overworld Menu Music Overhaul (Beats 2 & 4 Bass + Light Instrument Phrasing) ──

  describe('Overworld menu music overhaul (Beats 2 & 4 bass, light instrument phrasing & breathing)', () => {
    it('keeps overworld bass strictly off Beat 1 (steps 0..3) and gently on Beats 2 & 4 (steps 4 & 12) across all 5 synthwave songs', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        AudioConfigStore.update((d) => {
          d.musicLayers.layers.pad.enabled = false;
          d.musicLayers.layers.arp.enabled = false;
          d.musicLayers.layers.drums.enabled = false;
          d.musicLayers.layers.weaponRiffs.enabled = false;
        });

        const bassSteps: { s16: number; sidechain: boolean; vol: number }[] = [];
        let curS16 = 0;
        const playSpy = jest.spyOn(chip, 'play').mockImplementation((_patch, opts) => {
          bassSteps.push({ s16: curS16, sidechain: Boolean(opts.sidechain), vol: opts.vol ?? 1 });
        });

        const conductor = new SynthwaveConductor();
        const pack = SONG_PACKS[songId];
        const sd = 60 / pack.meta.bpm / 4;
        const owMix = restingMix('map');
        const env = { intensity: owMix.intensity, lead: 1, arp: 0, counter: 0, drums: owMix.drums };
        for (let bar = 0; bar < 4; bar++) {
          for (let s16 = 0; s16 < 16; s16++) {
            curS16 = s16;
            conductor.playStep({
              pack,
              step: bar * 16 + s16,
              t: 1 + (bar * 16 + s16) * sd,
              sd,
              mix: owMix,
              env,
              slowMo: 1,
              heat: new Map(),
              soloWeaponId: null,
            });
          }
        }

        // Zero bass hits anywhere in Beat 1 (steps 0..3)
        expect(bassSteps.filter((b) => b.s16 < 4)).toEqual([]);
        // Bass lands gently on Beats 2 & 4 (steps 4 & 12) and never self-sidechains
        expect(bassSteps.some((b) => b.s16 === 4)).toBe(true);
        expect(bassSteps.some((b) => b.s16 === 12)).toBe(true);
        expect(bassSteps.every((b) => b.sidechain === false)).toBe(true);
        playSpy.mockRestore();
        resetAudioConfigForTests();
      }
    });

    it('plays light, breathing instrument droplets across 48-bar phrases that adapt to equipped weapons and include silent breathing bars', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      AudioConfigStore.update((d) => {
        d.musicLayers.layers.pad.enabled = false;
        d.musicLayers.layers.bass.enabled = false;
        d.musicLayers.layers.subBass.enabled = false;
        d.musicLayers.layers.drums.enabled = false;
      });

      const pack = SONG_PACKS['cloudline-drift'];
      const sd = 60 / pack.meta.bpm / 4;
      const runDroplets = (bars: number, menuWeapons?: string[]) => {
        const events: { bar: number; s16: number; freq: number; lpHz: number; osc: string; a: number; vol: number }[] = [];
        let curBar = 0;
        let curS16 = 0;
        const playSpy = jest.spyOn(chip, 'play').mockImplementation((patch, opts) => {
          events.push({
            bar: curBar,
            s16: curS16,
            freq: opts.freq,
            lpHz: opts.lpHz ?? 0,
            osc: patch.osc,
            a: patch.a,
            vol: patch.vol,
          });
        });
        const conductor = new SynthwaveConductor();
        const owMix = restingMix('map');
        const env = { intensity: owMix.intensity, lead: 1, arp: 0, counter: 0, drums: owMix.drums };
        for (let b = 0; b < bars; b++) {
          curBar = b;
          for (let s16 = 0; s16 < 16; s16++) {
            curS16 = s16;
            conductor.playStep({
              pack,
              step: b * 16 + s16,
              t: 1 + (b * 16 + s16) * sd,
              sd,
              mix: owMix,
              menuWeapons,
              env,
              slowMo: 1,
              heat: new Map(),
              soloWeaponId: null,
            });
          }
        }
        playSpy.mockRestore();
        return events;
      };

      // 1. No weapons equipped -> falls back to active song's gentle palette across 48 bars with silent breathing bars 7 & 15
      const fallbackEvents = runDroplets(48);
      expect(fallbackEvents.length).toBeGreaterThan(30);
      expect(fallbackEvents.every((e) => e.freq <= 2400 && e.lpHz <= 2200)).toBe(true);
      // Breathing bars 7 & 15 (and 23, 31, 39, 47) are completely silent so the loop breathes
      expect(fallbackEvents.filter((e) => e.bar % 16 === 7 || e.bar % 16 === 15)).toEqual([]);
      // Cycle 0 (bars 0..15) and Cycle 1 (bars 16..31) vary rhythm/pitch so phrases don't repeat identically every 16 bars
      const cycle0Sig = fallbackEvents.filter((e) => e.bar < 16).map((e) => `${e.bar}:${e.s16}:${Math.round(e.freq)}`).join('|');
      const cycle1Sig = fallbackEvents.filter((e) => e.bar >= 16 && e.bar < 32).map((e) => `${e.bar - 16}:${e.s16}:${Math.round(e.freq)}`).join('|');
      expect(cycle1Sig).not.toBe(cycle0Sig);

      // 2. Equipped weapon instruments color the light overworld notes distinctly per weapon
      const brassEvents = runDroplets(8, ['blast-powder']);
      const bellEvents = runDroplets(8, ['mending-charm']);
      const brassPatch = instrumentsMod.getActiveInstrumentPatch(
        resolveWeaponInstrument(WEAPON_VOICES['blast-powder'].inst, pack.weaponStyles[classifyWeaponRole('blast-powder')])
      );
      const bellPatch = instrumentsMod.getActiveInstrumentPatch(
        resolveWeaponInstrument(WEAPON_VOICES['mending-charm'].inst, pack.weaponStyles[classifyWeaponRole('mending-charm')])
      );
      expect(brassEvents.length).toBeGreaterThan(6);
      expect(bellEvents.length).toBeGreaterThan(6);
      expect(brassEvents.every((e) => e.osc === brassPatch.osc && e.a === brassPatch.a && e.vol === brassPatch.vol)).toBe(true);
      expect(bellEvents.every((e) => e.osc === bellPatch.osc && e.a === bellPatch.a && e.vol === bellPatch.vol)).toBe(true);
      expect(brassEvents.every((e) => e.freq <= 2400 && e.lpHz <= 2200)).toBe(true);

      // 3. Band remembers the player's equipped weapons after leaving Before Battle preview without mutating currentMix.weapons
      band.playScreenMusic('map');
      band.setLoadoutPreview({ phase: 'intro', weapons: ['mending-charm'] });
      band.setLoadoutPreview(null);
      expect(band.battlePhase).toBe('overworld');
      expect(band.currentMix.weapons).toEqual([]);
      const remembered = (band as unknown as { rememberedWeapons: string[] }).rememberedWeapons;
      expect(remembered).toEqual(['mending-charm']);
      band.stop();
      expect((band as unknown as { rememberedWeapons: string[] }).rememberedWeapons).toEqual([]);
    });
  });

  // ── 15. Choppy Gameplay Music Prevention (Latency, Disconnects, Budgeting & Recovery) ──

  describe('Choppy gameplay music prevention (balanced latency, live voice disconnect, overlap budgeting & recovery)', () => {
    it('opens live AudioContext with latencyHint: "balanced" and disconnects finished live voice nodes on pruneFinishedVoices()', () => {
      const ctorOpts: unknown[] = [];
      const createdOutNodes: { disconnect: jest.Mock }[] = [];
      let liveCtxRef: (ReturnType<typeof makeMockAudioContext> & { currentTime: number }) | null = null;

      const FakeAudioContext = jest.fn((opts?: unknown) => {
        ctorOpts.push(opts);
        const ctx = makeMockAudioContext(44100) as ReturnType<typeof makeMockAudioContext> & {
          currentTime: number;
          suspend?: jest.Mock;
          resume?: jest.Mock;
        };
        ctx.currentTime = 1.0;
        ctx.suspend = jest.fn(() => Promise.resolve());
        ctx.resume = jest.fn(() => Promise.resolve());
        const origCreateGain = ctx.createGain as jest.Mock;
        ctx.createGain = jest.fn(() => {
          const g = origCreateGain();
          createdOutNodes.push(g);
          return g;
        });
        liveCtxRef = ctx;
        return ctx;
      });

      const win = globalThis as unknown as { window?: { AudioContext?: unknown } };
      const hadWindow = 'window' in win;
      const prevWindow = win.window;
      const prevCtor = prevWindow?.AudioContext;
      win.window = { ...(prevWindow ?? {}), AudioContext: FakeAudioContext };

      const isolatedChip = new Chip();
      try {
        expect(isolatedChip.ensure()).toBe(true);
        expect(ctorOpts[0]).toEqual({ latencyHint: 'balanced' });

        // Schedule 80 short combat notes on the live context
        const patch = instrumentsMod.getActiveInstrumentPatch('kalimba');
        const beforeNodes = createdOutNodes.length;
        for (let i = 0; i < 80; i++) {
          isolatedChip.play(patch, { freq: 330 + (i % 7) * 40, at: 1.02 + i * 0.01, dur: 0.08, bus: 'sfx', tier: 'B' });
        }
        const voiceNodes = createdOutNodes.slice(beforeNodes);
        expect(voiceNodes.length).toBeGreaterThanOrEqual(80);

        // Advance time past all finished notes and prune
        liveCtxRef!.currentTime = 4.0;
        isolatedChip.pruneFinishedVoices();
        expect(isolatedChip.activeVoices).toBe(0);
        // Every finished voice's terminal GainNode was explicitly disconnected to keep native AudioGraphs lean
        const disconnectedCount = voiceNodes.filter((n) => n.disconnect.mock.calls.length > 0).length;
        expect(disconnectedCount).toBeGreaterThanOrEqual(80);
      } finally {
        isolatedChip.suspend();
        if (hadWindow) {
          if (prevWindow) prevWindow.AudioContext = prevCtor;
          win.window = prevWindow;
        } else {
          delete win.window;
        }
      }
    });

    it('uses overlap-aware voice budgeting so immediate SFX bursts never steal future lookahead music notes or sustained pads first', () => {
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 2.0;
      const restore = chip.useContext(mockCtx);
      try {
        const padPatch = instrumentsMod.getActiveInstrumentPatch('junoPad');
        const pluckPatch = instrumentsMod.getActiveInstrumentPatch('kalimba');

        // Schedule 4 sustained pads right now + 12 future lookahead music notes across [2.25..2.85]
        for (let i = 0; i < 4; i++) {
          chip.play(padPatch, { freq: 220 + i * 55, at: 2.0, dur: 2.0, bus: 'music', soft: true });
        }
        for (let i = 0; i < 12; i++) {
          chip.play(pluckPatch, { freq: 440 + i * 20, at: 2.25 + i * 0.05, dur: 0.15, bus: 'music' });
        }

        const internalVoices = () =>
          (chip as unknown as { voices: { at: number; end: number; bus?: string }[] }).voices;
        const futureMusicBefore = internalVoices().filter((v) => v.bus === 'music' && v.at >= 2.25).length;
        expect(futureMusicBefore).toBe(12);

        // Now blast 62 simultaneous short Tier B SFX at t = 2.02 (exceeding maxVoices=56 at t=2.02)
        for (let i = 0; i < 62; i++) {
          chip.play(pluckPatch, { freq: 500 + (i % 8) * 30, at: 2.02, dur: 0.12, bus: 'sfx', tier: 'B' });
        }

        // All 12 future lookahead music notes remain untouched (zero future notes stolen!)
        const futureMusicAfter = internalVoices().filter((v) => v.bus === 'music' && v.at >= 2.25).length;
        expect(futureMusicAfter).toBe(12);
        // Sustained music pads (dur > 0.85) are protected behind short voices when stealing
        const padsRemaining = internalVoices().filter((v) => v.bus === 'music' && v.end - v.at > 0.85).length;
        expect(padsRemaining).toBe(4);
      } finally {
        restore();
      }
    });

    it('uses cancelAndHoldAtTime smoothly on sidechainPump & coalesces shallower combat ducks inside an active deeper duck', () => {
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 3.0;
      const origCreateGain = mockCtx.createGain as jest.Mock;
      const holdCalls: number[] = [];
      mockCtx.createGain = jest.fn(() => {
        const g = origCreateGain();
        g.gain.cancelAndHoldAtTime = jest.fn((t: number) => {
          holdCalls.push(t);
        });
        return g;
      });
      const restore = chip.useContext(mockCtx);
      try {
        // First sidechain pump primes cleanly with setValueAtTime(1, preAt), second relies on cancelAndHoldAtTime
        const scBus = (chip as unknown as { sidechainBus: { gain: { setValueAtTime: jest.Mock } } }).sidechainBus;
        chip.sidechainPump(3.1, 0.5, 0.18);
        expect(scBus.gain.setValueAtTime).toHaveBeenCalledTimes(1);
        chip.sidechainPump(3.6, 0.5, 0.18);
        expect(scBus.gain.setValueAtTime).toHaveBeenCalledTimes(1);
        expect(holdCalls.length).toBeGreaterThanOrEqual(2);

        // Deep Tier S duck at t=3.20 followed immediately by shallower Tier A duck at t=3.24 -> shallower duck coalesced!
        const duckGain = (chip as unknown as { duckGain: { gain: { setTargetAtTime: jest.Mock } } }).duckGain;
        duckGain.gain.setTargetAtTime.mockClear();
        chip.duck(0.6, 3.2, 0.5);
        expect(duckGain.gain.setTargetAtTime).toHaveBeenCalledTimes(2);
        chip.duck(0.22, 3.24, 0.3);
        expect(duckGain.gain.setTargetAtTime).toHaveBeenCalledTimes(2);
        // Stronger duck later or after window still applies cleanly
        chip.duck(0.4, 4.0, 0.4);
        expect(duckGain.gain.setTargetAtTime).toHaveBeenCalledTimes(4);
      } finally {
        restore();
      }
    });

    it('buffers >= 0.5s combat lookahead, restores a catch-up pad after skipping s16===0, caches getActiveArrangement(), and avoids filter spam on steady ticks', () => {
      // 1. WeakMap-cached getActiveArrangement returns identical object reference across steps
      const arr1 = getActiveArrangement('meadow');
      const arr2 = getActiveArrangement('meadow');
      expect(arr1).toBe(arr2);

      // 2. Combat lookahead >= 0.5s + catch-up pad when stall skips across a bar boundary
      AudioConfigStore.setActiveSong('cloudline-drift');
      const mockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      mockCtx.currentTime = 1.0;
      const restore = chip.useContext(mockCtx);
      const filterSpy = jest.spyOn(chip, 'setMusicFilter');
      const catchupSpy = jest.spyOn(
        (band as unknown as { synthwave: SynthwaveConductor }).synthwave,
        'playCatchupPad'
      );
      try {
        band.stop();
        const combatMood = makeMood({ battlePhase: 'battle', arrangement: 'meadow', combo: 2, foeHp: 0.7 });
        band.enterFight(combatMood);
        const internal = band as unknown as {
          step: number;
          nextTime: number;
          stepDur: () => number;
          schedule: () => void;
        };
        expect(internal.nextTime - mockCtx.currentTime).toBeGreaterThanOrEqual(0.5);

        // Steady 250ms TICK mood updates with tiny filter drift should NOT spam chip.setMusicFilter
        filterSpy.mockClear();
        for (let i = 0; i < 8; i++) {
          band.setMood({ ...combatMood, timeLeft: 0.85 - i * 0.005 });
        }
        expect(filterSpy.mock.calls.length).toBeLessThanOrEqual(1);

        // Simulate a main-thread stall that skips cleanly past the next bar's s16 === 0 downbeat
        const sd = internal.stepDur();
        const stepsToNextBarMid = (16 - (internal.step % 16)) + 5;
        mockCtx.currentTime = internal.nextTime + stepsToNextBarMid * sd;
        catchupSpy.mockClear();
        internal.schedule();
        expect(catchupSpy).toHaveBeenCalledTimes(1);
      } finally {
        band.stop();
        filterSpy.mockRestore();
        catchupSpy.mockRestore();
        restore();
      }
    });
  });
});
