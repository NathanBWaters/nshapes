/**
 * 5-song adaptive Synthwave music system, frozen Classic soundtrack compatibility,
 * and soundtrack AudioConfig persistence verification suite.
 */
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { createMaxedSave } from '@/adventure/progress';
import { sfx } from '@/audio';
import { ambience } from '@/audio/ambience';
import { band, chordConsonantLadderDegree } from '@/audio/band';
import { chip, Chip, SOFT_CLIP_CEILING } from '@/audio/chip';
import { AudioConfigStore, FACTORY_AUDIO_CONFIG, SONG_CATALOG, SONG_IDS, resetAudioConfigForTests, sanitizeAudioConfig } from '@/audio/config';
import { direct, restingMix, type FightMood, type Mix } from '@/audio/director';
import { moodOf, soundsFor } from '@/audio/fightAudio';
import { FIGHTER_VOICE_IDS } from '@/audio/fighterVoices';
import * as instrumentsMod from '@/audio/instruments';
import { DRUM_IDS, INSTRUMENT_IDS } from '@/audio/instruments';
import { getActiveArrangement } from '@/audio/songs';
import {
  classifyWeaponRole, getSongPack, isSynthwaveSong, SONG_PACKS, songChordVoicing, songSafeLadderDegree,
  SYNTHWAVE_SONG_IDS, type SynthwaveSongId,
} from '@/audio/songPacks';
import {
  conformChordDegree, resolveBassOctave, resolvePadOctave, resolveWeaponInstrument,
  SynthwaveConductor, synthwaveChordRoot, type DuelStatus,
} from '@/audio/synthwaveConductor';
import { degreeToMidi, degreeToSemis } from '@/audio/theory';
import type { WeaponRoleFamily } from '@/audio/types';
import { WEAPON_VOICES } from '@/audio/voices';
import { storage } from '@/utils/storage';
import { playSet, startFight } from './testUtils/adventureFight';
import { createInspectableAudioContext, makeMood, muteMusicLayers, runConductorBars, withAudioCtx, withWebAudioEnv } from './testUtils/audioFxTestHarness';
import { createMockAudioContext } from './testUtils/mockPresets';

const mood = (over: Partial<FightMood> = {}) =>
  makeMood({ foeHp: 0.8, battlePhase: 'battle', weaponLevels: {}, passives: [], boonCount: 0, ...over });
const BAND_INTERNAL = () =>
  band as unknown as {
    step: number; nextTime: number; stepDur: () => number; schedule: () => void;
    rememberedWeapons: string[]; synthwave: SynthwaveConductor;
  };
const VALID_ROLES: readonly WeaponRoleFamily[] = ['heavy', 'kinetic', 'shimmer', 'funk', 'pad', 'trick'];
const INST_SET = new Set<string>(INSTRUMENT_IDS);
const DRUM_SET = new Set<string>(DRUM_IDS);
const EVO_A = WEAPON_EVOLUTIONS[0].id;
const EVO_B = WEAPON_EVOLUTIONS[3].id;

type ConductorCapture = {
  plays: { bar: number; s16: number; patch: Parameters<typeof chip.play>[0]; o: Parameters<typeof chip.play>[1] }[];
  drums: { bar: number; s16: number; id: string }[];
  pumps: { bar: number; s16: number }[];
  statuses: DuelStatus[];
  conductor: SynthwaveConductor;
};

function captureConductor(
  songId: SynthwaveSongId,
  mix: Mix,
  bars: number,
  opts: {
    conductor?: SynthwaveConductor;
    startBar?: number;
    env?: NonNullable<Parameters<typeof runConductorBars>[4]>['env'];
    menuWeapons?: string[];
    mute?: Parameters<typeof muteMusicLayers>;
  } = {}
): ConductorCapture {
  AudioConfigStore.setActiveSong(songId);
  if (opts.mute) muteMusicLayers(...opts.mute);
  const conductor = opts.conductor ?? new SynthwaveConductor();
  const plays: ConductorCapture['plays'] = [];
  const drums: ConductorCapture['drums'] = [];
  const pumps: ConductorCapture['pumps'] = [];
  const statuses: DuelStatus[] = [];
  let [curBar, curS16] = [0, 0];
  const playSpy = jest.spyOn(chip, 'play').mockImplementation((patch, o) => { plays.push({ bar: curBar, s16: curS16, patch, o }); });
  const drumSpy = jest.spyOn(instrumentsMod, 'drum').mockImplementation(id => { drums.push({ bar: curBar, s16: curS16, id }); });
  const pumpSpy = jest.spyOn(chip, 'sidechainPump').mockImplementation(() => { pumps.push({ bar: curBar, s16: curS16 }); });
  try {
    runConductorBars(conductor, songId, mix, bars, {
      startBar: opts.startBar,
      env: opts.env,
      menuWeapons: opts.menuWeapons,
      onBeforeStep: (b, s) => { curBar = b; curS16 = s; },
      onStep: b => { statuses[b] = conductor.duelStatus; },
    });
  } finally {
    playSpy.mockRestore();
    drumSpy.mockRestore();
    pumpSpy.mockRestore();
    if (opts.mute) resetAudioConfigForTests();
  }
  return { plays, drums, pumps, statuses, conductor };
}

function captureSpies<T>(fn: (s: {
  play: jest.SpyInstance; note: jest.SpyInstance; drum: jest.SpyInstance;
  tone: jest.SpyInstance; noise: jest.SpyInstance; subDrop: jest.SpyInstance;
}) => T): T {
  const s = {
    play: jest.spyOn(chip, 'play'), note: jest.spyOn(instrumentsMod, 'note'),
    drum: jest.spyOn(instrumentsMod, 'drum'), tone: jest.spyOn(chip, 'tone'),
    noise: jest.spyOn(chip, 'noise'), subDrop: jest.spyOn(instrumentsMod, 'subDrop'),
  };
  try { return fn(s); } finally { Object.values(s).forEach(sp => sp.mockRestore()); }
}

describe('5-Song Adaptive Synthwave Music System', () => {
  let restoreCtx: (() => void) | null = null;
  beforeEach(() => { resetAudioConfigForTests(); restoreCtx = chip.useContext(createMockAudioContext(44100)); });
  afterEach(() => { jest.restoreAllMocks(); band.stop(); restoreCtx?.(); restoreCtx = null; resetAudioConfigForTests(); storage.clearAll(); });

  describe('SongCatalog, SongPacks & classifyWeaponRole', () => {
    it('registers all 5 synthwave tracks + frozen classic with distinct BPMs, keys & valid metadata', () => {
      expect(SYNTHWAVE_SONG_IDS).toEqual(['velvet-guillotine', 'cloudline-drift', 'redline-interceptor', 'sunset-boulevard', 'orbital-drift']);
      expect(SONG_IDS).toHaveLength(6);
      expect(new Set(SONG_IDS)).toEqual(new Set([...SYNTHWAVE_SONG_IDS, 'classic']));
      expect(FACTORY_AUDIO_CONFIG.soundtrack).toMatchObject({ activeSong: 'cloudline-drift', dynamicPitchShift: false, overworldLightSnare: true });
      expect([SONG_CATALOG.classic.isClassic, isSynthwaveSong('classic'), getSongPack('classic')]).toEqual([true, false, null]);

      const [bpms, keys] = [new Set<number>(), new Set<number>()];
      for (const id of SYNTHWAVE_SONG_IDS) {
        const pack = getSongPack(id);
        expect([isSynthwaveSong(id), pack === SONG_PACKS[id], SONG_CATALOG[id].id, Boolean(SONG_CATALOG[id].isClassic)]).toEqual([true, true, id, false]);
        bpms.add(pack!.meta.bpm);
        keys.add(pack!.key);
      }
      expect([bpms.size, keys.size]).toEqual([5, 5]);
    });

    it('enforces 16 chords, 16 voicings, strict 16-char drum/bass/solo patterns, and valid instruments/drums across all 5 SongPacks', () => {
      const kickIdx = (pat: string) => [...pat].map((ch, i) => ('kKC'.includes(ch) ? i : -1)).filter(i => i >= 0);
      for (const id of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[id];
        expect([pack.chords.length, pack.voicings.length]).toEqual([16, 16]);
        for (let bar = 0; bar < 16; bar++) {
          expect(pack.chords[bar] >= 0 && pack.chords[bar] <= 6 && pack.voicings[bar].length >= 4).toBe(true);
        }
        for (const inst of [pack.padInst, pack.chorusInst, pack.arpInst, pack.bassInstA, pack.bassInstB, pack.soloVoiceA.inst, pack.soloVoiceB.inst]) {
          expect({ id, inst, valid: INST_SET.has(inst) }).toEqual({ id, inst, valid: true });
        }
        for (const [key, pat] of Object.entries(pack.drumPatterns)) {
          expect({ id, key, ok: /^[kKCsbhoc.]{16}$/.test(pat) }).toEqual({ id, key, ok: true });
        }
        expect([pack.drumPatterns.overworldKick, pack.drumPatterns.overworldLightSnare, pack.bassPatterns.overworld.slice(0, 4)])
          .toEqual(['....k.......k...', '....b.......b...', '....']);
        expect(pack.bassPatterns.overworld[4] !== '.' && pack.bassPatterns.overworld[12] !== '.').toBe(true);
        expect({ id, introKickSteps: kickIdx(pack.drumPatterns.intro) }).toEqual({ id, introKickSteps: [0, 8] });
        for (const key of ['battleA', 'battleB'] as const) expect({ id, key, kickSteps: kickIdx(pack.drumPatterns[key]) }).toEqual({ id, key, kickSteps: [0, 4, 8, 12] });
        for (const [key, pat] of Object.entries(pack.bassPatterns)) expect({ id, key, ok: /^[R3578.\-]{16}$/.test(pat) }).toEqual({ id, key, ok: true });
        for (const voice of [pack.soloVoiceA, pack.soloVoiceB]) {
          expect(voice.phrases.length).toBeGreaterThanOrEqual(4);
          for (const phrase of [...voice.phrases, voice.climaxPhrase]) expect({ id, voice: voice.name, ok: /^[0-9a-eA-E.\-]{16}$/.test(phrase) }).toEqual({ id, voice: voice.name, ok: true });
        }
        for (const role of VALID_ROLES) {
          const style = pack.weaponStyles[role];
          expect(Boolean(style) && INST_SET.has(style.inst) && INST_SET.has(style.overdriveInst)).toBe(true);
          if (style.accentDrum) expect(DRUM_SET.has(style.accentDrum)).toBe(true);
        }
      }
    });

    it('classifyWeaponRole covers every Armory weapon in WEAPON_VOICES across all 6 families + deterministic unknown fallback', () => {
      const counts = new Map<WeaponRoleFamily, number>();
      for (const id of Object.keys(WEAPON_VOICES)) {
        const role = classifyWeaponRole(id);
        expect(VALID_ROLES).toContain(role);
        counts.set(role, (counts.get(role) ?? 0) + 1);
      }
      for (const id of createMaxedSave().armory) expect(VALID_ROLES).toContain(classifyWeaponRole(id));
      for (const role of VALID_ROLES) expect(counts.get(role) ?? 0).toBeGreaterThanOrEqual(6);
      const fallback = classifyWeaponRole('quantum-banjo-999');
      expect(VALID_ROLES).toContain(fallback);
      expect(classifyWeaponRole('quantum-banjo-999')).toBe(fallback);
    });
  });

  describe('3-Stage Percussion & Groove', () => {
    it('overworld plays gentle Beats 2 & 4 synthKick (steps 4 & 12, zero Beat 1 kick) + Beats 2 & 4 brushSnare when overworldLightSnare is true, and zero brushSnare when false', () => {
      const owMix = restingMix('map');
      expect(owMix.battlePhase).toBe('overworld');
      const env = { lead: 1, arp: 0, counter: 0 };
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setOverworldLightSnare(true);
        const on = captureConductor(songId, owMix, 1, { env });
        expect({ songId, kicks: on.drums.filter(h => h.id === 'synthKick').map(h => h.s16) }).toEqual({ songId, kicks: [4, 12] });
        expect({ songId, brushes: on.drums.filter(h => h.id === 'brushSnare').map(h => h.s16) }).toEqual({ songId, brushes: [4, 12] });

        AudioConfigStore.setOverworldLightSnare(false);
        const off = captureConductor(songId, owMix, 1, { conductor: on.conductor, env });
        expect(off.drums.filter(h => h.id === 'synthKick').map(h => h.s16)).toEqual([4, 12]);
        expect(off.drums.filter(h => h.id === 'brushSnare')).toEqual([]);
      }
    });

    it('intro fires synthKick strictly on Beats 1 & 3 (steps 0 & 8) across all 5 songs', () => {
      const introMix = direct(mood({ battlePhase: 'intro', weapons: [] }));
      expect(introMix.battlePhase).toBe('intro');
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const cap = captureConductor(songId, introMix, 1, { env: { lead: 1, arp: 0, counter: 0 } });
        expect({ songId, kicks: cap.drums.filter(d => d.id === 'synthKick').map(d => d.s16) }).toEqual({ songId, kicks: [0, 8] });
      }
    });

    it('battle fires Four-on-the-Floor synthKick on steps 0, 4, 8, 12 and triggers chip.sidechainPump on every kick', () => {
      const battleMix = direct(mood({ battlePhase: 'battle', foeHp: 0.6, combo: 2, weapons: [] }));
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const cap = captureConductor(songId, battleMix, 1, { env: { lead: 1, arp: 1, counter: 0, drums: 2 } });
        expect({ songId, kicks: cap.drums.filter(d => d.id === 'synthKick').map(d => d.s16) }).toEqual({ songId, kicks: [0, 4, 8, 12] });
        expect({ songId, pumps: cap.pumps.map(p => p.s16) }).toEqual({ songId, pumps: [0, 4, 8, 12] });
      }
    });
  });

  describe('Zero constant core melody & frequency folding safety', () => {
    it('emits ZERO pulse1 core THEME notes across all 5 synthwave songs when weapons=[] & evolutions=[] and keeps all pitches <= 2600 Hz', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        captureSpies(({ tone, play }) => {
          band.renderScript(6, [
            { at: 0, mood: mood({ battlePhase: 'overworld', arrangement: 'map', weapons: [], evolutions: [] }) },
            { at: 2, mood: mood({ battlePhase: 'intro', arrangement: 'meadow', weapons: [], evolutions: [] }) },
            { at: 4, mood: mood({ battlePhase: 'battle', arrangement: 'boss', foeHp: 0.3, combo: 4, weapons: [], evolutions: [] }) },
          ], 0.05);
          expect({ songId, pulse1Calls: tone.mock.calls.filter(([o]) => o.voice === 'pulse1').length }).toEqual({ songId, pulse1Calls: 0 });
          expect(play.mock.calls.length).toBeGreaterThan(20);
          for (const [, opts] of play.mock.calls) expect(opts.freq).toBeLessThanOrEqual(2600);
        });
      }
    });
  });

  describe('Weapons ARE the melody (per-song distinct, stereo interlocking & Lv 1→4+)', () => {
    it('renders the same equipped weapon loadout with different instruments/timbres across different songs', () => {
      const loadout = ['blast-powder', 'prismatic-ray', 'amplifier-coil', 'rainbow-charm'];
      const weaponLevels = { 'blast-powder': 3, 'prismatic-ray': 3, 'amplifier-coil': 3, 'rainbow-charm': 3 };
      const sigs = new Set<string>();
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        sigs.add(loadout.map(classifyWeaponRole).map(r => `${r}:${pack.weaponStyles[r].inst}/${pack.weaponStyles[r].overdriveInst}`).join('|'));
        const cap = captureConductor(songId, direct(mood({ weapons: loadout, weaponLevels })), 2, { mute: ['pad', 'bass', 'subBass', 'arp', 'drums'] });
        expect(cap.plays.length).toBeGreaterThan(8);
      }
      expect(sigs.size).toBe(5);
    });

    it('interlocks multiple equipped weapons in stereo call-and-response (distinct L/R panning & half-bar turn-taking)', () => {
      const mix = direct(mood({ weapons: ['blast-powder', 'prismatic-ray'], weaponLevels: { 'blast-powder': 2, 'prismatic-ray': 2 } }));
      const cap = captureConductor('velvet-guillotine', mix, 1, {
        mute: ['pad', 'bass', 'subBass', 'arp', 'drums'],
        env: { intensity: 0.6, lead: 1, arp: 0, counter: 0, drums: 2 },
      });
      const firstHalf = cap.plays.filter(p => p.s16 < 8 && typeof p.o.pan === 'number').map(p => p.o.pan!);
      const secondHalf = cap.plays.filter(p => p.s16 >= 8 && typeof p.o.pan === 'number').map(p => p.o.pan!);
      expect(firstHalf.length > 0 && secondHalf.length > 0).toBe(true);
      expect(firstHalf.every(p => p < -0.2) && secondHalf.every(p => p > 0.2)).toBe(true);
    });

    it('scales weapon riffs & band.fire() stings from Lv 1 → Lv 4+ (higher density, overdrive harmony, rising filter cutoff)', () => {
      const riffStats = [1, 2, 3, 4].map(lv => {
        const cap = captureConductor('redline-interceptor', direct(mood({ combo: 0, weapons: ['prismatic-ray'], weaponLevels: { 'prismatic-ray': lv } })), 1, {
          startBar: 1, mute: ['pad', 'bass', 'subBass', 'arp', 'drums'],
        });
        return {
          count: cap.plays.length,
          maxLp: Math.max(...cap.plays.map(c => c.o.lpHz ?? 0)),
          hasOppositePan: cap.plays.some(c => (c.o.pan ?? 0) < 0) && cap.plays.some(c => (c.o.pan ?? 0) > 0),
        };
      });
      expect(riffStats[1].count).toBeGreaterThan(riffStats[0].count);
      expect(riffStats[2].count).toBeGreaterThan(riffStats[1].count);
      expect(riffStats[3].count).toBeGreaterThanOrEqual(riffStats[2].count);
      expect(riffStats[1].maxLp > riffStats[0].maxLp && riffStats[2].maxLp > riffStats[1].maxLp && riffStats[3].maxLp > riffStats[2].maxLp).toBe(true);
      expect(riffStats.map(s => s.hasOppositePan)).toEqual([false, false, true, true]);

      AudioConfigStore.setActiveSong('redline-interceptor');
      const stingStats = [1, 2, 3, 4].map(lv =>
        captureSpies(({ note, drum }) => {
          band.atTime(5 + lv, () => band.fire('blast-powder', 0, 0, lv));
          return { noteCount: note.mock.calls.length, maxLp: Math.max(...note.mock.calls.map(([, , , , o]) => o?.lpHz ?? 0)), drums: drum.mock.calls.length };
        })
      );
      expect(stingStats[0].noteCount).toBe(2);
      expect(stingStats[1].noteCount > stingStats[0].noteCount && stingStats[2].noteCount > stingStats[1].noteCount && stingStats[3].noteCount > stingStats[2].noteCount).toBe(true);
      expect(stingStats[3].maxLp).toBeGreaterThan(stingStats[0].maxLp);
      expect(stingStats[2].drums).toBeGreaterThan(0);
    });
  });

  describe('Passives, Hot Streak & Boons musical storytelling', () => {
    it('hotStreak, passives, and boonCount each add measurable musical layers', () => {
      const measure = (patch: Partial<FightMood>) => {
        const cap = captureConductor('cloudline-drift', direct(mood({ weapons: [], ...patch })), 2);
        return cap.plays.length + cap.drums.length;
      };
      const base = measure({ hotStreak: false, passives: [], boonCount: 0 });
      expect(measure({ hotStreak: true })).toBeGreaterThan(base);
      expect(measure({ passives: ['grudge', 'patience', 'thickHide'] })).toBeGreaterThan(base);
      expect(measure({ boonCount: 3 })).toBeGreaterThan(base);
    });

    it('moodOf enters full battle phase immediately on fight start (even before first Set), drops to intro on intermission, and extracts weaponLevels/passives', () => {
      let run = startFight();
      const beforeMatch = moodOf(run, { arrangement: 'meadow', paused: false, timeTotal: run.timeLeft });
      expect([beforeMatch.battlePhase, Object.keys(beforeMatch.weaponLevels ?? {}).length]).toEqual(['battle', run.weapons.length]);
      run = playSet({ ...run, foeHp: 200, foeMaxHp: 200 });
      expect(moodOf(run, { arrangement: 'meadow', paused: false, timeTotal: run.timeLeft }).battlePhase).toBe('battle');
      expect(moodOf({ ...run, status: 'intermission' }, { arrangement: 'meadow', paused: false, timeTotal: run.timeLeft }).battlePhase).toBe('intro');
    });
  });

  describe('1-Evo Soaring Solo & 2-Evo Stereo Dueling Solos', () => {
    it('1 evolution activates duelStatus === "solo" with portamento glide (slideFrom) across all 5 songs', () => {
      const soloMix = direct(mood({ evolutions: [EVO_A], evolutionEndsMs: 25000 }));
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const cap = captureConductor(songId, soloMix, 2);
        expect(cap.conductor.duelStatus).toBe('solo');
        expect(cap.plays.filter(p => typeof p.o.slideFrom === 'number').length).toBeGreaterThan(4);
      }
    });

    it('2 evolutions traverse the full 8-bar stereo duel arc (duel-call-a -> duel-call-b -> duel-trade -> duel-climax twin-lead)', () => {
      const cap = captureConductor('redline-interceptor', direct(mood({ evolutions: [EVO_A, EVO_B], evolutionEndsMs: 30000 })), 8, {
        mute: ['pad', 'bass', 'subBass', 'arp', 'drums', 'weaponRiffs'],
        env: { intensity: 0.9, lead: 1, arp: 1, counter: 1, drums: 3 },
      });
      expect(cap.statuses).toEqual(['duel-call-a', 'duel-call-a', 'duel-call-b', 'duel-call-b', 'duel-trade', 'duel-trade', 'duel-climax', 'duel-climax']);
      const barNotes = (b: number) => cap.plays.filter(p => p.bar === b);
      expect(barNotes(1).filter(n => (n.o.pan ?? 0) <= -0.5).length).toBeGreaterThan(4);
      expect(barNotes(2).filter(n => (n.o.pan ?? 0) >= 0.5).length).toBeGreaterThan(3);

      const [tradeFirst, tradeSecond] = [barNotes(4).filter(n => n.s16 < 8), barNotes(4).filter(n => n.s16 >= 8)];
      expect(tradeFirst.length > 0 && tradeSecond.length > 0).toBe(true);
      expect(tradeFirst.every(n => (n.o.pan ?? 0) <= -0.5) && tradeSecond.every(n => (n.o.pan ?? 0) >= 0.5)).toBe(true);

      let twinSteps = 0;
      for (let s16 = 0; s16 < 16; s16++) {
        const left = barNotes(6).find(n => n.s16 === s16 && (n.o.pan ?? 0) <= -0.5);
        const right = barNotes(6).find(n => n.s16 === s16 && (n.o.pan ?? 0) >= 0.5);
        if (left && right) { twinSteps++; expect(right.o.freq).toBeGreaterThan(left.o.freq); }
      }
      expect(twinSteps).toBeGreaterThanOrEqual(4);
    });
  });

  describe('Dynamic Pitch Shifts toggle', () => {
    it('keeps lift === 0 by default on all 5 synthwave songs even with high combo + 2 evolutions, and activates pitch lift when toggled ON', () => {
      const highEnergy = mood({ combo: 10, hotStreak: true, wave: 3, waves: 4, evolutions: [EVO_A, EVO_B], evolutionEndsMs: 25000 });
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        AudioConfigStore.setDynamicPitchShift(false);
        expect(direct(highEnergy).lift).toBe(0);

        AudioConfigStore.setDynamicPitchShift(true);
        expect([
          direct(mood({ combo: 6, hotStreak: false, evolutions: [] })).lift,
          direct(mood({ combo: 0, hotStreak: true, evolutions: [] })).lift,
          direct(mood({ combo: 0, evolutions: [EVO_A], evolutionEndsMs: 25000 })).lift,
          direct(highEnergy).lift,
        ]).toEqual([1, 1, 2, 3]);
      }
    });
  });

  describe('Frozen Classic Score preservation', () => {
    it('switching to classic restores original pulse1 THEME lead, Classic wave/evo lift, and Classic weapon sting', () => {
      AudioConfigStore.setActiveSong('classic');
      AudioConfigStore.setDynamicPitchShift(false);
      expect([band.activeSong, band.duelStatus]).toEqual(['classic', 'none']);
      expect(direct(mood({ wave: 2, waves: 4, evolutions: ['a', 'b'], evolutionEndsMs: 20000 }), () => ({ lift: 4, brighten: 1 })).lift).toBe(7);

      captureSpies(({ tone, play }) => {
        band.renderPassage([{ arrangement: 'meadow', bars: 4 }], 0.05);
        expect(tone.mock.calls.some(([o]) => o.voice === 'pulse1')).toBe(true);
        play.mockClear();
        band.atTime(10, () => band.fire('blast-powder', 0, 0, 4));
        expect(play.mock.calls.length).toBeGreaterThanOrEqual(2);
        expect(play.mock.calls.every(([, o]) => o.lpHz === undefined)).toBe(true);
      });
    });
  });

  describe('Soundtrack config persistence, JSON round-trip & sanitization', () => {
    it('round-trips full soundtrack settings through exportJson / importJson and MMKV save / reload', () => {
      AudioConfigStore.setActiveSong('sunset-boulevard');
      AudioConfigStore.setDynamicPitchShift(true);
      AudioConfigStore.setOverworldLightSnare(false);
      AudioConfigStore.update(d => {
        d.soundtrack.sidechainDepth = 1.25;
        d.soundtrack.songOverrides['sunset-boulevard'] = { gain: 0.92, bpmScale: 1.05 };
        d.soundtrack.songOverrides['orbital-drift'] = { gain: 1.12, bpmScale: 0.95 };
      });
      AudioConfigStore.save();
      AudioConfigStore.reset();
      expect(AudioConfigStore.getDraft().soundtrack.activeSong).toBe('cloudline-drift');
      AudioConfigStore.reload();
      expect(AudioConfigStore.getDraft().soundtrack).toEqual({
        activeSong: 'sunset-boulevard', dynamicPitchShift: true, sidechainDepth: 1.25, overworldLightSnare: false,
        songOverrides: {
          ...FACTORY_AUDIO_CONFIG.soundtrack.songOverrides,
          'sunset-boulevard': { gain: 0.92, bpmScale: 1.05 },
          'orbital-drift': { gain: 1.12, bpmScale: 0.95 },
        },
      });

      const exported = AudioConfigStore.exportJson(true);
      resetAudioConfigForTests();
      expect(AudioConfigStore.importJson(exported, { save: true })).toMatchObject({ ok: true, mode: 'full' });
      expect(AudioConfigStore.getDraft().soundtrack).toMatchObject({ activeSong: 'sunset-boulevard', dynamicPitchShift: true, overworldLightSnare: false, sidechainDepth: 1.25 });
      expect(AudioConfigStore.getDraft().soundtrack.songOverrides['orbital-drift']).toEqual({ gain: 1.12, bpmScale: 0.95 });

      expect(AudioConfigStore.importJson(JSON.stringify({ soundtrack: { activeSong: 'redline-interceptor', dynamicPitchShift: false } }))).toMatchObject({ ok: true, mode: 'partial' });
      expect(AudioConfigStore.getDraft().soundtrack).toMatchObject({ activeSong: 'redline-interceptor', dynamicPitchShift: false, sidechainDepth: 1.25 });
    });

    it('sanitizeAudioConfig clamps out-of-range soundtrack fields and rejects unknown songIds safely', () => {
      const sanitized = sanitizeAudioConfig({
        soundtrack: {
          activeSong: 'nonexistent-song-xyz', dynamicPitchShift: 'yes' as unknown as boolean,
          sidechainDepth: 99, overworldLightSnare: 123 as unknown as boolean,
          songOverrides: { 'velvet-guillotine': { gain: -5, bpmScale: 9.9 }, 'cloudline-drift': { gain: 50, bpmScale: 0.1 } },
        },
      }, FACTORY_AUDIO_CONFIG);
      expect(sanitized.soundtrack).toMatchObject({
        activeSong: FACTORY_AUDIO_CONFIG.soundtrack.activeSong, dynamicPitchShift: false, sidechainDepth: 1.5, overworldLightSnare: true,
      });
      expect(sanitized.soundtrack.songOverrides['velvet-guillotine']).toEqual({ gain: 0, bpmScale: 1.35 });
      expect(sanitized.soundtrack.songOverrides['cloudline-drift']).toEqual({ gain: 2, bpmScale: 0.7 });
    });
  });

  describe('Before Battle intro spice & live repeating per-weapon loadout previews', () => {
    it('adds unmistakable spicy new layers on Before Battle (intro) with ZERO tempo change across all 5 songs', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const ow = captureConductor(songId, { ...restingMix('map'), battlePhase: 'overworld', tempo: 1 }, 2);
        const intro = captureConductor(songId, { ...restingMix('map'), battlePhase: 'intro', tempo: 1 }, 2);
        expect(intro.plays.length).toBeGreaterThan(ow.plays.length);
        expect(intro.drums.length).toBeGreaterThan(ow.drums.length);
        expect(intro.drums.filter(d => d.id === 'hat' || d.id === 'openHat').length).toBeGreaterThan(0);

        band.playScreenMusic('map');
        band.setLoadoutPreview({ phase: 'intro', weapons: [] });
        expect([band.battlePhase, band.currentMix.tempo]).toEqual(['intro', 1]);
        expect(SONG_PACKS[songId].meta.bpm).toBeGreaterThanOrEqual(102);
        band.setLoadoutPreview(null);
        expect(band.battlePhase).toBe('overworld');
        band.stop();
      }
    });

    it('gives every different weapon its OWN distinct instrument AND repeats sparse weapons like blast-powder every bar across all 5 songs', () => {
      const sampleWeapons = ['blast-powder', 'rainbow-charm', 'mending-charm', 'amplifier-coil', 'hot-potato', 'snowball'];
      const brass = instrumentsMod.getActiveInstrumentPatch('brass');
      const previewMix: Mix = {
        ...restingMix('map'), battlePhase: 'intro', weapons: ['blast-powder', 'rainbow-charm'],
        weaponLevels: { 'blast-powder': 1, 'rainbow-charm': 1 }, spotlights: 2,
      };
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        expect({ songId, uniqueCount: new Set(sampleWeapons.map(id => resolveWeaponInstrument(WEAPON_VOICES[id].inst, pack.weaponStyles[classifyWeaponRole(id)]))).size })
          .toEqual({ songId, uniqueCount: 6 });

        const cap = captureConductor(songId, previewMix, 4, {
          mute: ['pad', 'bass', 'subBass', 'arp'], env: { intensity: 0.5, lead: 1, arp: 0, counter: 0, drums: 2 },
        });
        const brassBars = [...new Set(cap.plays.filter(p => p.patch.osc === brass.osc && p.patch.a === brass.a && p.patch.vol === brass.vol).map(p => p.bar))];
        const timpaniBars = [...new Set(cap.drums.filter(d => d.id === 'timpani').map(d => d.bar))];
        expect({ songId, brassBars }).toEqual({ songId, brassBars: [0, 1, 2, 3] });
        expect({ songId, timpaniBars }).toEqual({ songId, timpaniBars: [0, 1, 2, 3] });
      }
    });

    it('preserves Before Battle loadout preview across live song switches and clears cleanly when leaving preview', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      band.playScreenMusic('map');
      band.setLoadoutPreview({ phase: 'intro', weapons: ['blast-powder', 'mending-charm'], weaponLevels: { 'blast-powder': 2, 'mending-charm': 1 }, highlightWeaponId: 'blast-powder' });
      expect([band.battlePhase, band.currentMix.weapons]).toEqual(['intro', ['blast-powder', 'mending-charm']]);
      expect(band.heatOf('blast-powder')).toBeGreaterThan(0.5);

      AudioConfigStore.setActiveSong('velvet-guillotine');
      expect([band.activeSong, band.battlePhase, band.currentMix.weapons, band.currentMix.tempo]).toEqual(['velvet-guillotine', 'intro', ['blast-powder', 'mending-charm'], 1]);

      band.setLoadoutPreview({ phase: 'intro', weapons: ['mending-charm', 'snowball'], weaponLevels: { 'mending-charm': 1, snowball: 1 }, highlightWeaponId: 'snowball' });
      expect([band.currentMix.weapons, band.heatOf('blast-powder')]).toEqual([['mending-charm', 'snowball'], 0]);
      expect(band.heatOf('snowball')).toBeGreaterThan(0.5);

      band.setLoadoutPreview(null);
      expect([band.battlePhase, band.currentMix.weapons]).toEqual(['overworld', []]);
    });
  });

  describe('Per-song adaptive SFX palettes (card taps, matches, combat cues & Free Play sfx)', () => {
    it('every synthwave SongPack defines a valid, distinct sfxPalette (with strict zero-6th hexatonic safeDegrees on Cloudline Drift)', () => {
      const sigs = new Set<string>();
      for (const id of SYNTHWAVE_SONG_IDS) {
        const pal = SONG_PACKS[id].sfxPalette;
        for (const inst of [pal.tapInst, pal.chordInst, pal.bellInst, pal.sparkleInst, pal.stabInst, pal.swellInst]) expect(INST_SET.has(inst)).toBe(true);
        expect(DRUM_SET.has(pal.tapDrum)).toBe(true);
        if (pal.impactAccentDrum) expect(DRUM_SET.has(pal.impactAccentDrum)).toBe(true);
        expect(pal.safeDegrees.length).toBeGreaterThanOrEqual(5);
        sigs.add(`${pal.tapInst}|${pal.chordInst}|${pal.bellInst}|${pal.sparkleInst}|${pal.matchLpHz}`);
      }
      expect(sigs.size).toBe(5);
      expect(SONG_PACKS['cloudline-drift'].sfxPalette.safeDegrees.every(d => d % 7 !== 5)).toBe(true);
    });

    it('band.select() and band.payout() change timbre, warmth filter, and tape detuning per song while respecting <=18 voice budget & keeping Classic frozen', () => {
      const payoutSigs = new Set<string>();
      for (const songId of SYNTHWAVE_SONG_IDS) {
        AudioConfigStore.setActiveSong(songId);
        const pack = SONG_PACKS[songId];
        captureSpies(({ note, play }) => {
          band.atTime(2, () => { band.select(1); band.select(2); band.select(3); });
          expect(note.mock.calls.every(([inst, , , , o]) => inst === pack.sfxPalette.tapInst && o?.lpHz === pack.sfxPalette.tapLpHz && o?.detuneCents === pack.tuningCents)).toBe(true);
          note.mockClear();
          play.mockClear();
          band.atTime(4, () => band.payout({ combo: 12, tier: 3, rainbow: true }));
          const insts = note.mock.calls.map(([inst]) => inst);
          expect(insts).toEqual(expect.arrayContaining([pack.sfxPalette.chordInst, pack.sfxPalette.bellInst, pack.sfxPalette.stabInst, pack.sfxPalette.sparkleInst]));
          expect(note.mock.calls.every(([, freq, , , o]) => o?.lpHz === pack.sfxPalette.matchLpHz && o?.detuneCents === pack.tuningCents && freq <= 2600)).toBe(true);
          expect(play.mock.calls.length).toBeLessThanOrEqual(18);
          payoutSigs.add(`${insts.join(',')}|${pack.sfxPalette.matchLpHz}`);
        });
      }
      expect(payoutSigs.size).toBe(5);

      AudioConfigStore.setActiveSong('classic');
      captureSpies(({ note }) => {
        band.atTime(6, () => { band.select(1); band.payout({ combo: 4, tier: 2, rainbow: false }); });
        expect(note.mock.calls.map(([inst]) => inst)).toEqual(expect.arrayContaining(['kalimba', 'harp', 'bell', 'brassStab']));
        expect(note.mock.calls.every(([, , , , o]) => o?.lpHz === undefined)).toBe(true);
      });
    });

    it('Free Play / menu sfx("match") & combat band.cue() adapt instruments, key, warmth & tape tuning per song (never hardcoding C-major clashes)', () => {
      const matchSigs = new Set<string>();
      SYNTHWAVE_SONG_IDS.forEach((songId, idx) => {
        AudioConfigStore.setActiveSong(songId);
        const pack = SONG_PACKS[songId];
        captureSpies(({ note, tone }) => {
          band.atTime(10 + idx, () => { band.cue('heal'); band.cue('coins'); });
          expect(note.mock.calls.length).toBeGreaterThan(2);
          expect(note.mock.calls.every(([, , , , o]) => o?.lpHz === pack.sfxPalette.cueLpHz && o?.detuneCents === pack.tuningCents)).toBe(true);
          note.mockClear();
          tone.mockClear();
          withAudioCtx({ initialTime: 20 + idx }, () => { sfx('match'); sfx('click'); });
          expect(tone.mock.calls.length).toBe(0);
          const notes = note.mock.calls.map(([inst, freq]) => `${inst}:${Math.round(freq)}`);
          expect(notes.length).toBeGreaterThanOrEqual(5);
          expect(note.mock.calls.every(([, , , , o]) => o?.detuneCents === pack.tuningCents)).toBe(true);
          matchSigs.add(notes.join('|'));
        });
      });
      expect(matchSigs.size).toBe(5);
    });
  });

  describe('Low Power Mode startup stutter elimination & seamless screen handoff', () => {
    it('synchronously pre-fills >= 1.0 s of calm overworld lookahead on play() with zero past-timestamp notes', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      withAudioCtx({ initialTime: 2.0 }, mock => {
        const [playSpy, pumpSpy] = [jest.spyOn(chip, 'play'), jest.spyOn(chip, 'sidechainPump')];
        band.stop();
        band.playScreenMusic('title');
        const b = BAND_INTERNAL();
        expect(b.step).toBeGreaterThanOrEqual(8);
        expect(b.nextTime - mock.currentTime).toBeGreaterThanOrEqual(1.0);
        expect(playSpy.mock.calls.length).toBeGreaterThan(0);
        expect(playSpy.mock.calls.every(([, o]) => o.at >= mock.currentTime)).toBe(true);
        expect(pumpSpy.mock.calls.every(([at]) => at >= mock.currentTime)).toBe(true);
        band.stop();
      });
    });

    it('keeps playback 100% phase-locked with zero late notes after a simulated 1.8 s Low Power stall', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      withAudioCtx({ initialTime: 1.0 }, mock => {
        const [playSpy, pumpSpy] = [jest.spyOn(chip, 'play'), jest.spyOn(chip, 'sidechainPump')];
        band.stop();
        band.playScreenMusic('map');
        const b = BAND_INTERNAL();
        const [sd, anchorTime, anchorStep] = [b.stepDur(), b.nextTime, b.step];
        playSpy.mockClear();
        pumpSpy.mockClear();

        mock.currentTime = anchorTime + 0.7;
        b.schedule();
        expect(playSpy.mock.calls.length).toBeGreaterThan(0);
        expect(playSpy.mock.calls.every(([, o]) => o.at >= mock.currentTime + 0.01)).toBe(true);
        expect(pumpSpy.mock.calls.every(([at]) => at >= mock.currentTime + 0.01)).toBe(true);
        const deltaSteps = b.step - anchorStep;
        expect(deltaSteps > 0 && Math.abs(b.nextTime - anchorTime - deltaSteps * sd) < 0.002).toBe(true);
        band.stop();
      });
    });

    it('hands off Main Menu → Adventure Map via releaseScreenMusic() with zero stop gap, continuous step count & cushion()', () => {
      jest.useFakeTimers();
      AudioConfigStore.setActiveSong('cloudline-drift');
      try {
        withAudioCtx({ initialTime: 3.0 }, mock => {
          const stopSpy = jest.spyOn(band, 'stop');
          band.stop();
          stopSpy.mockClear();
          band.playScreenMusic('title');
          expect(band.isPlaying).toBe(true);
          band.cushion(3.2);
          const b = BAND_INTERNAL();
          const stepAfterCushion = b.step;
          expect(b.nextTime - mock.currentTime).toBeGreaterThanOrEqual(3.0);

          band.releaseScreenMusic('title', 150);
          band.playScreenMusic('map');
          jest.advanceTimersByTime(400);
          expect([stopSpy.mock.calls.length, band.isPlaying, band.current]).toEqual([0, true, 'map']);
          expect(b.step).toBeGreaterThanOrEqual(stepAfterCushion);

          band.releaseScreenMusic('map', 150);
          jest.advanceTimersByTime(200);
          expect([stopSpy.mock.calls.length, band.isPlaying, b.step]).toEqual([1, false, 0]);
          band.stop();
        });
      } finally { jest.useRealTimers(); }
    });

    it('fadeOutMusicVoices() silences ringing music pads on stop() while preserving active SFX voices', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      withAudioCtx({ initialTime: 5.0 }, () => {
        band.stop();
        band.playScreenMusic('title');
        chip.play(instrumentsMod.getActiveInstrumentPatch('bell'), { freq: 523.25, at: 5.02, dur: 1.5, bus: 'sfx', tier: 'A' });
        expect(chip.activeVoices).toBeGreaterThan(2);
        band.stop();
        expect(chip.activeVoices).toBe(1);
      });
    });
  });

  describe('Audio mesh polish invariants (register separation, harmony, headroom, dedupe & handoffs)', () => {
    it('separates bass (MIDI 36-47) and pads (MIDI 48-59, strictly +12 semis above bass) with centered root pan across all 5 songs x 16 bars', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        for (let bar = 0; bar < 16; bar++) {
          const root = synthwaveChordRoot(pack, bar);
          const bassOct = resolveBassOctave(pack.meta.mode, pack.key, root, pack.bassOctave);
          const bassMidi = degreeToMidi(pack.meta.mode, pack.key, root, bassOct);
          const padMidi = degreeToMidi(pack.meta.mode, pack.key, root, resolvePadOctave(bassOct));
          expect(bassMidi >= 36 && bassMidi <= 47 && padMidi - bassMidi === 12).toBe(true);
        }
        const cap = captureConductor(songId, restingMix('map'), 2, { mute: ['bass', 'subBass', 'arp', 'drums', 'weaponRiffs'] });
        const pans = cap.plays.map(p => p.o.pan ?? 0);
        expect(pans[0]).toBe(0);
        expect(Math.abs(pans.reduce((a, b) => a + b, 0) / Math.max(1, pans.length))).toBeLessThanOrEqual(0.15);
      }
    });

    it('keeps safeDegrees strictly 1-octave (<7) & monotonic past rung 7, and eliminates b9 / nat11 / maj3-vs-sus4 / Cloudline C# clashes via conformChordDegree', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        expect(pack.sfxPalette.safeDegrees.length >= 5 && pack.sfxPalette.safeDegrees.every(d => d >= 0 && d < 7)).toBe(true);
        let prevLadder = -Infinity;
        for (let r = 0; r < 16; r++) {
          const deg = songSafeLadderDegree(pack, r);
          expect(deg).toBeGreaterThan(prevLadder);
          prevLadder = deg;
        }
        for (let bar = 0; bar < 16; bar++) {
          const [root, voicing] = [synthwaveChordRoot(pack, bar), songChordVoicing(pack, bar)];
          const rootSemis = degreeToSemis(pack.meta.mode, root);
          const hasRel = (semi: number) => voicing.some(v => (((degreeToSemis(pack.meta.mode, root + v) - rootSemis) % 12) + 12) % 12 === semi);
          const [hasMaj3, hasSus4] = [hasRel(4), hasRel(5)];
          for (let testDeg = root; testDeg <= root + 15; testDeg++) {
            const safe = conformChordDegree(pack.meta.mode, root, voicing, testDeg, songId);
            const rel = (((degreeToSemis(pack.meta.mode, safe) - rootSemis) % 12) + 12) % 12;
            expect(rel).not.toBe(1);
            if (hasMaj3) expect(rel).not.toBe(5);
            if (hasSus4) expect(rel).not.toBe(4);
            if (songId === 'cloudline-drift') expect(((safe % 7) + 7) % 7).not.toBe(5);
          }
          let prevCons = -Infinity;
          for (let r = 0; r < 12; r++) {
            const cd = chordConsonantLadderDegree(pack, bar, root, r);
            expect(cd).toBeGreaterThan(prevCons);
            if (songId === 'cloudline-drift') expect(((cd % 7) + 7) % 7).not.toBe(5);
            prevCons = cd;
          }
        }
      }
    });

    it('never silences half-bar-only weapons in 4-weapon Battle loadouts and leaves Before Battle intro weapon riffs un-sidechained', () => {
      const battleCap = captureConductor('velvet-guillotine', direct(mood({
        weapons: ['long-fuse', 'war-drum', 'chrono-shard', 'rust'],
        weaponLevels: { 'long-fuse': 2, 'war-drum': 2, 'chrono-shard': 2, rust: 2 },
      })), 4, { mute: ['pad', 'bass', 'subBass', 'arp', 'drums'] });
      expect(battleCap.plays.filter(p => (p.o.pan ?? 0) < -0.3).length).toBeGreaterThan(4);
      expect(battleCap.plays.filter(p => (p.o.pan ?? 0) > 0.3).length).toBeGreaterThan(4);

      const introCap = captureConductor('velvet-guillotine', {
        ...restingMix('map'), battlePhase: 'intro', weapons: ['blast-powder', 'prismatic-ray'],
        weaponLevels: { 'blast-powder': 1, 'prismatic-ray': 1 }, spotlights: 2,
      }, 2, { mute: ['pad', 'bass', 'subBass', 'arp', 'drums'], env: { lead: 1, arp: 0, counter: 0 } });
      const beat1 = introCap.plays.filter(p => p.s16 === 0);
      expect(beat1.length).toBeGreaterThanOrEqual(2);
      expect(beat1.every(p => !p.o.sidechain)).toBe(true);
    });

    it('enforces <= 18 TOTAL voices (chip.play + chip.noise) on MEGA + Rainbow payout and <= -0.45 dBFS soft-clip headroom across all 6 songs', () => {
      expect(SOFT_CLIP_CEILING).toBeLessThanOrEqual(Math.pow(10, -0.45 / 20) + 1e-6);
      SONG_IDS.forEach((songId, idx) => {
        AudioConfigStore.setActiveSong(songId);
        captureSpies(({ play, noise }) => {
          band.atTime(8 + idx, () => band.payout({ combo: 12, tier: 3, rainbow: true }));
          expect(play.mock.calls.length + noise.mock.calls.length).toBeLessThanOrEqual(18);
        });
      });
    });

    it('keeps band.harmonicContext() locked to live bar 0 even after 1.1s lookahead + 3.2s cushion, and preserves live step on Synthwave enterFight()', () => {
      AudioConfigStore.setActiveSong('cloudline-drift');
      withAudioCtx({ initialTime: 2.0 }, () => {
        band.stop();
        band.play('map');
        const expected = { barAt: 0, root: SONG_PACKS['cloudline-drift'].chords[0] };
        expect(band.harmonicContext()).toMatchObject(expected);
        band.cushion(3.2);
        expect(band.harmonicContext()).toMatchObject(expected);

        const stepBefore = BAND_INTERNAL().step;
        expect(stepBefore).toBeGreaterThan(8);
        band.enterFight(mood({ battlePhase: 'intro', weapons: ['blast-powder'] }));
        expect(BAND_INTERNAL().step).toBeGreaterThanOrEqual(stepBefore);
        band.stop();
      });
    });

    it('locks Synthwave evolve(), all 14 fighter voices, and Lv4 weapon stings to active bar chord consonance, warmth lpHz, tape detuneCents & <= 2400 Hz', () => {
      const isBarConsonant = (songId: SynthwaveSongId, bar: number, hz: number) => {
        const pack = SONG_PACKS[songId];
        const root = synthwaveChordRoot(pack, bar);
        const chordPcs = new Set(songChordVoicing(pack, bar).map(v => (((pack.key + degreeToSemis(pack.meta.mode, root + v)) % 12) + 12) % 12));
        const pc = ((Math.round(69 + 12 * Math.log2(hz / 440)) % 12) + 12) % 12;
        return chordPcs.has(pc) || ![...chordPcs].some(cp => (pc - cp + 12) % 12 === 1 || (pc - cp + 12) % 12 === 11);
      };
      const captureAtBar = (songId: SynthwaveSongId, bar: number, action: (b: typeof band) => void) => {
        AudioConfigStore.setActiveSong(songId);
        const barSec = (4 * 60) / SONG_PACKS[songId].meta.bpm;
        let calls: Parameters<typeof instrumentsMod.note>[] = [];
        captureSpies(({ note }) => {
          band.renderScript((bar + 1) * barSec, [
            { at: 0, mood: mood({ battlePhase: 'battle' }) },
            { at: bar * barSec + 0.04, run: b => { note.mockClear(); action(b); calls = [...note.mock.calls]; } },
          ], 0.05);
        });
        return calls;
      };

      for (const [songId, bar] of [['cloudline-drift', 13], ['orbital-drift', 15]] as const) {
        const pack = SONG_PACKS[songId];
        const calls = captureAtBar(songId, bar, () => {
          for (const f of FIGHTER_VOICE_IDS) for (const k of ['signature', 'cheer', 'hurt'] as const) band.fighterCall(f, k, { bypassCooldown: true });
        });
        expect(calls.length).toBeGreaterThan(FIGHTER_VOICE_IDS.length * 3);
        for (const [, freq, , , o] of calls) {
          expect(freq <= 2400.1 && o?.lpHz === pack.sfxPalette.cueLpHz && o?.detuneCents === pack.tuningCents && isBarConsonant(songId, bar, freq)).toBe(true);
          if (typeof o?.slideTo === 'number') expect(o.slideTo <= 2400.1 && isBarConsonant(songId, bar, o.slideTo)).toBe(true);
        }
      }

      const stingWeapons = ['rainbow-charm', 'flint-spark', 'prismatic-ray', 'echo-stone', 'blast-powder', 'war-drum'];
      for (const [songId, bar] of [['redline-interceptor', 0], ['orbital-drift', 15], ['cloudline-drift', 13]] as const) {
        const pack = SONG_PACKS[songId];
        const maxLp = Math.round(pack.sfxPalette.matchLpHz * 1.15);
        const calls = captureAtBar(songId, bar, b => { for (const wid of stingWeapons) b.fire(wid, 0, 0, 4); });
        expect(calls.length).toBeGreaterThan(stingWeapons.length * 2);
        for (const [, freq, , , o] of calls) {
          expect(freq <= 2400.1 && (o?.lpHz ?? Infinity) <= maxLp && o?.detuneCents === pack.tuningCents && isBarConsonant(songId, bar, freq)).toBe(true);
        }
      }

      AudioConfigStore.setActiveSong('cloudline-drift');
      const cloudPack = SONG_PACKS['cloudline-drift'];
      captureSpies(({ note }) => {
        band.atTime(12, () => band.evolve(EVO_A));
        expect(note.mock.calls.length).toBeGreaterThan(5);
        for (const [, freq, , , o] of note.mock.calls) {
          expect([o?.lpHz, o?.detuneCents]).toEqual([cloudPack.sfxPalette.matchLpHz, cloudPack.tuningCents]);
          expect(((Math.round(69 + 12 * Math.log2(freq / 440)) % 12) + 12) % 12).not.toBe(1);
        }
      });
    });

    it('caps chip.play() filter envelope peak at <= o.lpHz * 1.45 on Synthwave while leaving Classic (no o.lpHz) uncapped', () => {
      withAudioCtx({}, mock => {
        const pluck = instrumentsMod.getActiveInstrumentPatch('arpPluck');
        mock.filters.length = 0;
        chip.play(pluck, { freq: 440, at: 1.1, dur: 0.2, bus: 'sfx', tier: 'B', lpHz: 2100 });
        expect(mock.filters.at(-1)!.frequency.setValueAtTime.mock.calls[0]?.[0]).toBeLessThanOrEqual(2100 * 1.45 + 1);
        mock.filters.length = 0;
        chip.play(pluck, { freq: 440, at: 1.5, dur: 0.2, bus: 'sfx', tier: 'B' });
        expect(mock.filters.at(-1)!.frequency.setValueAtTime.mock.calls[0]?.[0]).toBeGreaterThan(2100 * 1.45);
      });
    });

    it('deduplicates Rainbow Set extra rainbow cues, staggers paired weapon stings at slot+0.5, deduplicates Boss KO & multSlam impacts, and ramps ambience teardown smoothly', () => {
      const rainbowSounds = soundsFor([
        { id: 1, type: 'hit', amount: 8 }, { id: 2, type: 'rainbow', amount: 12 },
        { id: 3, type: 'purity_max', amount: 1 }, { id: 4, type: 'blast', amount: 6 }, { id: 5, type: 'coins', amount: 3 },
      ], { weapons: ['blast-powder'], combo: 3 });
      expect(rainbowSounds.some(s => s.kind === 'cue' && s.name === 'rainbow')).toBe(false);
      const blastCue = rainbowSounds.find(s => s.kind === 'cue' && s.name === 'blast') as { slot: number };
      const blastSting = rainbowSounds.find(s => s.kind === 'sting' && s.weapon === 'blast-powder') as { slot: number };
      const coinsCue = rainbowSounds.find(s => s.kind === 'cue' && s.name === 'coins') as { slot: number };
      expect([Boolean(blastCue && blastSting && coinsCue), blastSting.slot, coinsCue.slot]).toEqual([true, blastCue.slot + 0.5, blastCue.slot + 1]);

      AudioConfigStore.setActiveSong('velvet-guillotine');
      captureSpies(({ drum, subDrop }) => {
        band.atTime(20, () => { band.cue('foeDefeated'); band.cue('slowMoDefeat', { amount: 2 }); band.cue('killCamShatter'); });
        expect(drum.mock.calls.filter(([id]) => id === 'impactCrack')).toHaveLength(1);
        expect(drum.mock.calls.filter(([id]) => id === 'timpani')).toHaveLength(1);
        expect(subDrop.mock.calls.length).toBeLessThanOrEqual(1);
        band.atTime(25, () => { band.payout({ combo: 6, tier: 3, rainbow: false }); drum.mockClear(); band.cue('multSlam', { amount: 3 }); });
        expect(drum.mock.calls.some(([id]) => id === 'impactCrack')).toBe(false);
      });

      withAudioCtx({ initialTime: 4.0 }, mock => {
        try {
          ambience.setBiome('meadow');
          ambience.stop();
          expect(mock.gains.some(g => g.gain.linearRampToValueAtTime.mock.calls.some(([v, t]) => v === 0 && t > 4.0))).toBe(true);
        } finally { ambience.stop(); }
      });
    });

    it('keeps Before Battle (intro) closer to Map than Battle, makes Battle Opening (0 matches) immediately more exciting, and escalates further on active matches', () => {
      const sampleWeapons = ['blast-powder', 'prismatic-ray', 'mending-charm'];
      const lv1 = { 'blast-powder': 1, 'prismatic-ray': 1, 'mending-charm': 1 };
      const lv3 = { 'blast-powder': 3, 'prismatic-ray': 3, 'mending-charm': 3 };

      for (const songId of SYNTHWAVE_SONG_IDS) {
        const pack = SONG_PACKS[songId];
        const share = Math.log2(pack.filterHz.intro / pack.filterHz.overworld) / Math.log2(pack.filterHz.battle / pack.filterHz.overworld);
        expect(share > 0.18 && share < 0.4).toBe(true);
        expect(pack.drumPatterns.intro).not.toMatch(/[KCsSo]/);

        const measure = (mix: Mix) => {
          const cap = captureConductor(songId, mix, 2);
          const lps = cap.plays.map(p => p.o.lpHz).filter((hz): hz is number => typeof hz === 'number');
          return {
            voices: cap.plays.length,
            avgLpHz: lps.reduce((a, b) => a + b, 0) / Math.max(1, lps.length),
            drums: cap.drums.length,
            gatedOrOpen: cap.drums.filter(d => d.id === 'gatedSnare' || d.id === 'clap' || d.id === 'openHat').length,
          };
        };
        const ow = measure(restingMix('map'));
        const intro = measure({ ...restingMix('map'), battlePhase: 'intro', weapons: sampleWeapons, weaponLevels: lv1, spotlights: 3 });
        const battleOpen = measure(direct(mood({ foeHp: 1, combo: 0, hotStreak: false, weapons: sampleWeapons, weaponLevels: lv1 })));
        const battleHot = measure(direct(mood({ foeHp: 0.45, combo: 5, hotStreak: true, weapons: sampleWeapons, weaponLevels: lv3, passives: ['grudge', 'patience'] })));

        expect(intro.drums > ow.drums && intro.gatedOrOpen === 0).toBe(true);
        expect(battleOpen.drums > intro.drums && battleOpen.gatedOrOpen > 0).toBe(true);
        expect(battleOpen.voices + battleOpen.drums).toBeGreaterThan(intro.voices + intro.drums);
        expect(battleOpen.avgLpHz).toBeGreaterThan(intro.avgLpHz * 1.35);
        expect(battleHot.voices > battleOpen.voices && battleHot.avgLpHz > battleOpen.avgLpHz).toBe(true);
      }
    });
  });

  describe('Overworld menu music overhaul (Beats 2 & 4 bass, light instrument phrasing & breathing)', () => {
    it('keeps overworld bass strictly off Beat 1 (steps 0..3) and gently on Beats 2 & 4 (steps 4 & 12) across all 5 synthwave songs', () => {
      for (const songId of SYNTHWAVE_SONG_IDS) {
        const cap = captureConductor(songId, restingMix('map'), 4, {
          mute: ['pad', 'arp', 'drums', 'weaponRiffs'], env: { lead: 1, arp: 0, counter: 0 },
        });
        expect(cap.plays.filter(b => b.s16 < 4)).toEqual([]);
        expect(cap.plays.some(b => b.s16 === 4) && cap.plays.some(b => b.s16 === 12)).toBe(true);
        expect(cap.plays.every(b => !b.o.sidechain)).toBe(true);
      }
    });

    it('plays light, breathing instrument droplets across 48-bar phrases that adapt to equipped weapons and include silent breathing bars', () => {
      const pack = SONG_PACKS['cloudline-drift'];
      const runDroplets = (bars: number, menuWeapons?: string[]) =>
        captureConductor('cloudline-drift', restingMix('map'), bars, {
          mute: ['pad', 'bass', 'subBass', 'drums'], menuWeapons, env: { lead: 1, arp: 0, counter: 0 },
        }).plays;

      const fallback = runDroplets(48);
      expect(fallback.length).toBeGreaterThan(30);
      expect(fallback.every(e => e.o.freq <= 2400 && (e.o.lpHz ?? 0) <= 2200)).toBe(true);
      expect(fallback.filter(e => e.bar % 16 === 7 || e.bar % 16 === 15)).toEqual([]);
      const sig = (from: number, to: number) => fallback.filter(e => e.bar >= from && e.bar < to).map(e => `${e.bar - from}:${e.s16}:${Math.round(e.o.freq)}`).join('|');
      expect(sig(16, 32)).not.toBe(sig(0, 16));

      for (const wid of ['blast-powder', 'mending-charm'] as const) {
        const events = runDroplets(8, [wid]);
        const expected = instrumentsMod.getActiveInstrumentPatch(resolveWeaponInstrument(WEAPON_VOICES[wid].inst, pack.weaponStyles[classifyWeaponRole(wid)]));
        expect(events.length).toBeGreaterThan(6);
        expect(events.every(e => e.patch.osc === expected.osc && e.patch.a === expected.a && e.patch.vol === expected.vol && e.o.freq <= 2400 && (e.o.lpHz ?? 0) <= 2200)).toBe(true);
      }

      AudioConfigStore.setActiveSong('cloudline-drift');
      band.playScreenMusic('map');
      band.setLoadoutPreview({ phase: 'intro', weapons: ['mending-charm'] });
      band.setLoadoutPreview(null);
      expect([band.battlePhase, band.currentMix.weapons, BAND_INTERNAL().rememberedWeapons]).toEqual(['overworld', [], ['mending-charm']]);
      band.stop();
      expect(BAND_INTERNAL().rememberedWeapons).toEqual([]);
    });
  });

  describe('Choppy gameplay music prevention (balanced latency, live voice disconnect, overlap budgeting & recovery)', () => {
    it('opens live AudioContext with latencyHint: "balanced" and disconnects finished live voice nodes on pruneFinishedVoices()', async () => {
      const ctorOpts: unknown[] = [];
      let liveRef!: ReturnType<typeof createInspectableAudioContext>;
      const FakeAudioContext = jest.fn((opts?: unknown) => {
        ctorOpts.push(opts);
        liveRef = createInspectableAudioContext({ initialTime: 1.0 });
        return liveRef.ctx;
      });
      await withWebAudioEnv({ AudioContextCtor: FakeAudioContext, resetChip: false }, () => {
        const isolatedChip = new Chip();
        try {
          expect(isolatedChip.ensure()).toBe(true);
          expect(ctorOpts[0]).toEqual({ latencyHint: 'balanced' });
          const patch = instrumentsMod.getActiveInstrumentPatch('kalimba');
          const beforeNodes = liveRef.gains.length;
          for (let i = 0; i < 80; i++) isolatedChip.play(patch, { freq: 330 + (i % 7) * 40, at: 1.02 + i * 0.01, dur: 0.08, bus: 'sfx', tier: 'B' });
          const voiceNodes = liveRef.gains.slice(beforeNodes);
          expect(voiceNodes.length).toBeGreaterThanOrEqual(80);
          liveRef.currentTime = 4.0;
          isolatedChip.pruneFinishedVoices();
          expect(isolatedChip.activeVoices).toBe(0);
          expect(voiceNodes.filter(n => n.disconnect.mock.calls.length > 0).length).toBeGreaterThanOrEqual(80);
        } finally { isolatedChip.suspend(); }
      });
    });

    it('uses overlap-aware voice budgeting so immediate SFX bursts never steal future lookahead music notes or sustained pads first', () => {
      withAudioCtx({ initialTime: 2.0 }, () => {
        const [padPatch, pluckPatch] = [instrumentsMod.getActiveInstrumentPatch('junoPad'), instrumentsMod.getActiveInstrumentPatch('kalimba')];
        for (let i = 0; i < 4; i++) chip.play(padPatch, { freq: 220 + i * 55, at: 2.0, dur: 2.0, bus: 'music', soft: true });
        for (let i = 0; i < 12; i++) chip.play(pluckPatch, { freq: 440 + i * 20, at: 2.25 + i * 0.05, dur: 0.15, bus: 'music' });

        const voices = () => (chip as unknown as { voices: { at: number; end: number; bus?: string }[] }).voices;
        expect(voices().filter(v => v.bus === 'music' && v.at >= 2.25)).toHaveLength(12);
        for (let i = 0; i < 62; i++) chip.play(pluckPatch, { freq: 500 + (i % 8) * 30, at: 2.02, dur: 0.12, bus: 'sfx', tier: 'B' });
        expect(voices().filter(v => v.bus === 'music' && v.at >= 2.25)).toHaveLength(12);
        expect(voices().filter(v => v.bus === 'music' && v.end - v.at > 0.85)).toHaveLength(4);
      });
    });

    it('uses cancelAndHoldAtTime smoothly on sidechainPump & coalesces shallower combat ducks inside an active deeper duck', () => {
      withAudioCtx({ initialTime: 3.0, withCancelAndHold: true }, mock => {
        const scBus = (chip as unknown as { sidechainBus: { gain: { setValueAtTime: jest.Mock } } }).sidechainBus;
        chip.sidechainPump(3.1, 0.5, 0.18);
        expect(scBus.gain.setValueAtTime).toHaveBeenCalledTimes(1);
        chip.sidechainPump(3.6, 0.5, 0.18);
        expect(scBus.gain.setValueAtTime).toHaveBeenCalledTimes(1);
        expect(mock.gains.reduce((n, g) => n + (g.gain.cancelAndHoldAtTime?.mock.calls.length ?? 0), 0)).toBeGreaterThanOrEqual(2);

        const duckGain = (chip as unknown as { duckGain: { gain: { setTargetAtTime: jest.Mock } } }).duckGain;
        duckGain.gain.setTargetAtTime.mockClear();
        chip.duck(0.6, 3.2, 0.5);
        expect(duckGain.gain.setTargetAtTime).toHaveBeenCalledTimes(2);
        chip.duck(0.22, 3.24, 0.3);
        expect(duckGain.gain.setTargetAtTime).toHaveBeenCalledTimes(2);
        chip.duck(0.4, 4.0, 0.4);
        expect(duckGain.gain.setTargetAtTime).toHaveBeenCalledTimes(4);
      });
    });

    it('buffers >= 0.5s combat lookahead, restores a catch-up pad after skipping s16===0, caches getActiveArrangement(), and avoids filter spam on steady ticks', () => {
      expect(getActiveArrangement('meadow')).toBe(getActiveArrangement('meadow'));
      AudioConfigStore.setActiveSong('cloudline-drift');
      withAudioCtx({ initialTime: 1.0 }, mock => {
        const b = BAND_INTERNAL();
        const [filterSpy, catchupSpy] = [jest.spyOn(chip, 'setMusicFilter'), jest.spyOn(b.synthwave, 'playCatchupPad')];
        band.stop();
        const combatMood = mood({ arrangement: 'meadow', combo: 2, foeHp: 0.7 });
        band.enterFight(combatMood);
        expect(b.nextTime - mock.currentTime).toBeGreaterThanOrEqual(0.5);
        filterSpy.mockClear();
        for (let i = 0; i < 8; i++) band.setMood({ ...combatMood, timeLeft: 0.85 - i * 0.005 });
        expect(filterSpy.mock.calls.length).toBeLessThanOrEqual(1);
        mock.currentTime = b.nextTime + (16 - (b.step % 16) + 5) * b.stepDur();
        catchupSpy.mockClear();
        b.schedule();
        expect(catchupSpy).toHaveBeenCalledTimes(1);
        band.stop();
      });
    });
  });
});
