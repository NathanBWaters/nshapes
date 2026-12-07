import * as audioMod from '@/audio';
import { band, classifyWeaponRole, setMusicEnabled, setSfxEnabled } from '@/audio';
import { chip, MAX_VOICES } from '@/audio/chip';
import { AudioConfigStore, resetAudioConfigForTests } from '@/audio/config';
import { direct, NO_ALERTS, restingMix, type FightMood, type Mix } from '@/audio/director';
import * as instrumentsMod from '@/audio/instruments';
import { SONG_PACKS, SYNTHWAVE_SONG_IDS, type SynthwaveSongId } from '@/audio/songPacks';
import { resolveWeaponInstrument, SynthwaveConductor } from '@/audio/synthwaveConductor';
import { WEAPON_VOICES } from '@/audio/voices';
import {
  buildReelCelebrationMood,
  createReelSoundtrackSession,
  pickReelEntranceStings,
  type ReelSoundtrackBeatInput,
  type ReelSoundtrackWeapon,
} from '@/spire/engine/reelSoundtrack';
import { MusicStorage, SoundStorage, storage } from '@/utils/storage';

const makeMockAudioContext = (sampleRate = 44100) => {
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

  const ctx = {
    sampleRate,
    currentTime: 1,
    state: 'running',
    destination: { channelCount: 2, connect: jest.fn() },
    createGain: jest.fn(() =>
      mkNode({
        gain: mkParam(1),
        channelCount: 2,
        channelCountMode: 'max',
        channelInterpretation: 'speakers',
      })
    ),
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
    createDelay: jest.fn(() => mkNode({ delayTime: mkParam(0) })),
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
  };
  return ctx as unknown as BaseAudioContext;
};

const SIX_DISTINCT_WEAPONS: readonly ReelSoundtrackWeapon[] = [
  { id: 'blast-powder', level: 3, evolutionId: 'blast-powder:cluster-charge' },
  { id: 'rainbow-charm', level: 4 },
  { id: 'mending-charm', level: 2 },
  { id: 'amplifier-coil', level: 5, evolutionId: 'amplifier-coil:overclock-grid' },
  { id: 'hot-potato', level: 3 },
  { id: 'snowball', level: 1 },
];

const makeMood = (over: Partial<FightMood> = {}): FightMood => ({
  arrangement: 'summit',
  boss: false,
  status: 'playing',
  paused: false,
  hearts: null,
  maxHearts: null,
  timeLeft: null,
  timeTotal: null,
  foeHp: 0.35,
  wave: 1,
  waves: 3,
  combo: 5,
  hotStreak: true,
  evolutions: [],
  evolutionEndsMs: Infinity,
  idleMs: 0,
  frozen: false,
  weapons: [],
  alerts: NO_ALERTS,
  battlePhase: 'battle',
  weaponLevels: {},
  passives: [],
  boonCount: 1,
  ...over,
});

const patchSignature = (patch: { osc: string; a: number; vol: number }) =>
  `${patch.osc}|${patch.a}|${patch.vol}`;

describe('SynthwaveConductor 5–6 Weapon Support', () => {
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

  it('plays all 6 distinct weapon instruments simultaneously in intro calm-preview mode with balanced stereo spread', () => {
    const sixIds = SIX_DISTINCT_WEAPONS.map(w => w.id);
    const levels = Object.fromEntries(SIX_DISTINCT_WEAPONS.map(w => [w.id, w.level]));

    for (const songId of SYNTHWAVE_SONG_IDS) {
      AudioConfigStore.setActiveSong(songId);
      AudioConfigStore.update(d => {
        d.musicLayers.layers.pad.enabled = false;
        d.musicLayers.layers.bass.enabled = false;
        d.musicLayers.layers.subBass.enabled = false;
        d.musicLayers.layers.arp.enabled = false;
        d.musicLayers.layers.drums.enabled = false;
      });

      const pack = SONG_PACKS[songId];
      const expectedSigs = new Map<string, string>();
      for (const id of sixIds) {
        const inst = resolveWeaponInstrument(
          WEAPON_VOICES[id].inst,
          pack.weaponStyles[classifyWeaponRole(id)]
        );
        expectedSigs.set(id, patchSignature(instrumentsMod.getActiveInstrumentPatch(inst)));
      }
      expect(new Set(expectedSigs.values()).size).toBe(6);

      const heardSigs = new Set<string>();
      const pansBySig = new Map<string, number>();
      const playSpy = jest.spyOn(chip, 'play').mockImplementation((patch, opts) => {
        const sig = patchSignature(patch);
        heardSigs.add(sig);
        if (!pansBySig.has(sig) && typeof opts.pan === 'number') {
          pansBySig.set(sig, opts.pan);
        }
      });

      const conductor = new SynthwaveConductor();
      const introMix: Mix = {
        ...restingMix('summit'),
        battlePhase: 'intro',
        weapons: sixIds,
        weaponLevels: levels,
        spotlights: 6,
      };
      const sd = 60 / pack.meta.bpm / 4;
      const env = { intensity: 0.5, lead: 1, arp: 0, counter: 0, drums: 2 };

      // Single bar (bar 0): all 6 weapons must sound without waiting for rotation
      for (let s16 = 0; s16 < 16; s16++) {
        conductor.playStep({
          pack,
          step: s16,
          t: 1 + s16 * sd,
          sd,
          mix: introMix,
          env,
          slowMo: 1,
          heat: new Map(),
          soloWeaponId: null,
        });
      }

      for (const [id, sig] of expectedSigs.entries()) {
        expect({ songId, id, heard: heardSigs.has(sig) }).toEqual({
          songId,
          id,
          heard: true,
        });
      }

      const spreadPans = [...expectedSigs.values()].map(sig => pansBySig.get(sig) ?? 0);
      const meanPan = spreadPans.reduce((a, b) => a + b, 0) / spreadPans.length;
      expect(Math.abs(meanPan)).toBeLessThan(0.05);
      expect(new Set(spreadPans).size).toBe(6);

      playSpy.mockRestore();
      resetAudioConfigForTests();
    }
  });

  it('alternates full trios every bar in 6-weapon battle mode (bar 0: slots 0,1,2; bar 1: slots 3,4,5) and honors hot overrides', () => {
    const sixIds = SIX_DISTINCT_WEAPONS.map(w => w.id);
    AudioConfigStore.setActiveSong('cloudline-drift');
    AudioConfigStore.update(d => {
      d.musicLayers.layers.pad.enabled = false;
      d.musicLayers.layers.bass.enabled = false;
      d.musicLayers.layers.subBass.enabled = false;
      d.musicLayers.layers.arp.enabled = false;
      d.musicLayers.layers.drums.enabled = false;
    });

    const pack = SONG_PACKS['cloudline-drift'];
    const sigById = new Map<string, string>();
    for (const id of sixIds) {
      const inst = resolveWeaponInstrument(
        WEAPON_VOICES[id].inst,
        pack.weaponStyles[classifyWeaponRole(id)]
      );
      sigById.set(id, patchSignature(instrumentsMod.getActiveInstrumentPatch(inst)));
    }

    const heardPerBar: [Set<string>, Set<string>] = [new Set(), new Set()];
    let curBar = 0;
    const playSpy = jest.spyOn(chip, 'play').mockImplementation(patch => {
      heardPerBar[curBar]?.add(patchSignature(patch));
    });

    const conductor = new SynthwaveConductor();
    // Level 2 & combo 0 so only primary weapon instruments fire (clean voice identification)
    const levels = Object.fromEntries(sixIds.map(id => [id, 2]));
    const battleMix = direct(
      makeMood({
        battlePhase: 'battle',
        combo: 0,
        hotStreak: false,
        boonCount: 0,
        weapons: sixIds,
        weaponLevels: levels,
      })
    );
    const sd = 60 / pack.meta.bpm / 4;
    const env = { intensity: 0.7, lead: 1, arp: 0, counter: 0, drums: 2 };

    for (let bar = 0; bar < 2; bar++) {
      curBar = bar;
      for (let s16 = 0; s16 < 16; s16++) {
        conductor.playStep({
          pack,
          step: bar * 16 + s16,
          t: 1 + (bar * 16 + s16) * sd,
          sd,
          mix: battleMix,
          env,
          slowMo: 1,
          heat: new Map(),
          soloWeaponId: null,
        });
      }
    }

    // Even bar (bar 0): trio 0, 1, 2 play; trio 3, 4, 5 rest
    expect(heardPerBar[0].has(sigById.get(sixIds[0])!)).toBe(true);
    expect(heardPerBar[0].has(sigById.get(sixIds[1])!)).toBe(true);
    expect(heardPerBar[0].has(sigById.get(sixIds[2])!)).toBe(true);
    expect(heardPerBar[0].has(sigById.get(sixIds[3])!)).toBe(false);
    expect(heardPerBar[0].has(sigById.get(sixIds[4])!)).toBe(false);
    expect(heardPerBar[0].has(sigById.get(sixIds[5])!)).toBe(false);

    // Odd bar (bar 1): trio 3, 4, 5 play; trio 0, 1, 2 rest
    expect(heardPerBar[1].has(sigById.get(sixIds[3])!)).toBe(true);
    expect(heardPerBar[1].has(sigById.get(sixIds[4])!)).toBe(true);
    expect(heardPerBar[1].has(sigById.get(sixIds[5])!)).toBe(true);
    expect(heardPerBar[1].has(sigById.get(sixIds[0])!)).toBe(false);
    expect(heardPerBar[1].has(sigById.get(sixIds[1])!)).toBe(false);
    expect(heardPerBar[1].has(sigById.get(sixIds[2])!)).toBe(false);

    // Hot override: heating slot 4 (hot-potato) brings it into bar 0 immediately!
    const hotBar0 = new Set<string>();
    playSpy.mockImplementation(patch => {
      hotBar0.add(patchSignature(patch));
    });
    const hotMap = new Map<string, number>([[sixIds[4], 0.8]]);
    for (let s16 = 0; s16 < 16; s16++) {
      conductor.playStep({
        pack,
        step: s16,
        t: 5 + s16 * sd,
        sd,
        mix: battleMix,
        env,
        slowMo: 1,
        heat: hotMap,
        soloWeaponId: null,
      });
    }
    expect(hotBar0.has(sigById.get(sixIds[4])!)).toBe(true);
    playSpy.mockRestore();
  });

  it('plays all 5 weapons across 2 bars in 5-weapon battle mode and stays safely within MAX_VOICES during 6-weapon Crew Finale overdrive', () => {
    const fiveIds = SIX_DISTINCT_WEAPONS.slice(0, 5).map(w => w.id);
    AudioConfigStore.setActiveSong('redline-interceptor');
    AudioConfigStore.update(d => {
      d.musicLayers.layers.pad.enabled = false;
      d.musicLayers.layers.bass.enabled = false;
      d.musicLayers.layers.subBass.enabled = false;
      d.musicLayers.layers.arp.enabled = false;
      d.musicLayers.layers.drums.enabled = false;
    });

    const pack = SONG_PACKS['redline-interceptor'];
    const sigById = new Map<string, string>();
    for (const id of fiveIds) {
      const inst = resolveWeaponInstrument(
        WEAPON_VOICES[id].inst,
        pack.weaponStyles[classifyWeaponRole(id)]
      );
      sigById.set(id, patchSignature(instrumentsMod.getActiveInstrumentPatch(inst)));
    }

    const heard = new Set<string>();
    const playSpy = jest.spyOn(chip, 'play').mockImplementation(patch => {
      heard.add(patchSignature(patch));
    });
    const conductor = new SynthwaveConductor();
    const mix5 = direct(
      makeMood({
        battlePhase: 'battle',
        combo: 0,
        hotStreak: false,
        boonCount: 0,
        weapons: fiveIds,
        weaponLevels: Object.fromEntries(fiveIds.map(id => [id, 2])),
      })
    );
    const sd = 60 / pack.meta.bpm / 4;
    const env = { intensity: 0.7, lead: 1, arp: 0, counter: 0, drums: 2 };
    for (let step = 0; step < 32; step++) {
      conductor.playStep({
        pack,
        step,
        t: 1 + step * sd,
        sd,
        mix: mix5,
        env,
        slowMo: 1,
        heat: new Map(),
        soloWeaponId: null,
      });
    }
    for (const id of fiveIds) {
      expect(heard.has(sigById.get(id)!)).toBe(true);
    }
    playSpy.mockRestore();

    // Full 6-weapon Crew Finale Overdrive voice budget check (all layers enabled!)
    resetAudioConfigForTests();
    for (const songId of SYNTHWAVE_SONG_IDS as readonly SynthwaveSongId[]) {
      AudioConfigStore.setActiveSong(songId);
      const finalePack = SONG_PACKS[songId];
      const finaleMood = buildReelCelebrationMood({
        kind: 'crew_finale',
        won: true,
        weapons: SIX_DISTINCT_WEAPONS,
        ensembleWeapons: SIX_DISTINCT_WEAPONS,
      });
      const finaleMix = direct(finaleMood);
      const finaleSd = 60 / finalePack.meta.bpm / 4;
      const finaleEnv = {
        intensity: finaleMix.intensity,
        lead: finaleMix.lead ? finaleMix.leadGain : 0,
        arp: finaleMix.arp ? 1 : 0,
        counter: finaleMix.counter ? 1 : 0,
        drums: finaleMix.drums,
      };
      const overdriveConductor = new SynthwaveConductor();
      const liveMockCtx = makeMockAudioContext(44100) as unknown as AudioContext & {
        currentTime: number;
      };
      liveMockCtx.currentTime = 1;
      const restoreOverdrive = chip.useContext(liveMockCtx);
      try {
        let peakActiveVoices = 0;
        let maxStepVoices = 0;
        const stolenStart = chip.stolenVoices;
        for (let step = 0; step < 32; step++) {
          const t = 1 + step * finaleSd;
          liveMockCtx.currentTime = t;
          chip.pruneFinishedVoices();
          const voicesBefore = chip.voiceCount;
          overdriveConductor.playStep({
            pack: finalePack,
            step,
            t,
            sd: finaleSd,
            mix: finaleMix,
            env: finaleEnv,
            slowMo: 1,
            heat: new Map([[SIX_DISTINCT_WEAPONS[4].id, 0.7]]),
            soloWeaponId: null,
          });
          const stepCalls = chip.voiceCount - voicesBefore;
          if (stepCalls > maxStepVoices) maxStepVoices = stepCalls;
          if (chip.activeVoices > peakActiveVoices) peakActiveVoices = chip.activeVoices;
        }
        expect(maxStepVoices).toBeLessThan(MAX_VOICES);
        expect(peakActiveVoices).toBeLessThanOrEqual(MAX_VOICES);
        expect(chip.stolenVoices - stolenStart).toBe(0);
      } finally {
        restoreOverdrive();
      }
    }
  });
});

describe('buildReelCelebrationMood', () => {
  it('builds Cold Open mood with summit intro groove, up to 6 ensemble weapons, and zero evolutions', () => {
    const mood = buildReelCelebrationMood({
      kind: 'cold_open',
      won: true,
      weapons: [{ id: 'blast-powder', level: 2 }],
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
    });

    expect(mood.arrangement).toBe('summit');
    expect(mood.battlePhase).toBe('intro');
    expect(mood.foeHp).toBe(0.72);
    expect(mood.combo).toBe(3);
    expect(mood.hotStreak).toBe(false);
    expect(mood.boonCount).toBe(1);
    expect(mood.evolutions).toEqual([]);
    expect(mood.paused).toBe(false);
    expect(mood.weapons).toHaveLength(6);
    expect(Object.keys(mood.weaponLevels ?? {})).toHaveLength(6);
  });

  it('builds 1-weapon Hero Spotlight mood accurately', () => {
    const mood = buildReelCelebrationMood({
      kind: 'member_spotlight',
      won: true,
      fighter: 'maya',
      weapons: [{ id: 'mending-charm', level: 3 }],
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
      spotlightIndex: 0,
      spotlightTotal: 3,
    });

    expect(mood.arrangement).toBe('summit');
    expect(mood.battlePhase).toBe('battle');
    expect(mood.weapons).toEqual(['mending-charm']);
    expect(mood.weaponLevels).toEqual({ 'mending-charm': 3 });
    expect(mood.evolutions).toEqual([]);
    expect(mood.foeHp).toBe(0.35);
    expect(mood.combo).toBe(5);
    expect(mood.hotStreak).toBe(true);
    expect(mood.boonCount).toBe(1);
  });

  it('builds 6-weapon Hero Spotlight preserving all 6 weapons & levels, ordering evolved/highest-level first, and escalating combo with spotlightIndex', () => {
    const mood = buildReelCelebrationMood({
      kind: 'member_spotlight',
      won: true,
      fighter: 'leo',
      weapons: SIX_DISTINCT_WEAPONS,
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
      spotlightIndex: 2,
      spotlightTotal: 4,
    });

    expect(mood.battlePhase).toBe('battle');
    expect(mood.weapons).toHaveLength(6);
    // Evolved weapons come first (higher level evolved first), followed by remaining highest-level first
    expect(mood.weapons).toEqual([
      'amplifier-coil',
      'blast-powder',
      'rainbow-charm',
      'hot-potato',
      'mending-charm',
      'snowball',
    ]);
    expect(mood.weaponLevels).toEqual({
      'amplifier-coil': 5,
      'blast-powder': 3,
      'rainbow-charm': 4,
      'hot-potato': 3,
      'mending-charm': 2,
      snowball: 1,
    });
    expect(mood.evolutions).toEqual([
      'amplifier-coil:overclock-grid',
      'blast-powder:cluster-charge',
    ]);
    expect(mood.combo).toBe(7); // 5 + min(3, 2)
    expect(mood.hotStreak).toBe(true);
    expect(mood.boonCount).toBe(1);

    // Escalation caps at +3 (combo 8)
    const laterMood = buildReelCelebrationMood({
      kind: 'member_spotlight',
      won: true,
      weapons: SIX_DISTINCT_WEAPONS,
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
      spotlightIndex: 9,
    });
    expect(laterMood.combo).toBe(8);
  });

  it('builds Solo Greatest Hit mood in battle phase with hero weapons and evolutions', () => {
    const mood = buildReelCelebrationMood({
      kind: 'greatest_hit',
      won: true,
      fighter: 'koda',
      weapons: [
        { id: 'prismatic-ray', level: 4, evolutionId: 'prismatic-ray:solar-beam' },
        { id: 'flint-spark', level: 2 },
      ],
      ensembleWeapons: [],
      spotlightIndex: 1,
    });

    expect(mood.arrangement).toBe('summit');
    expect(mood.battlePhase).toBe('battle');
    expect(mood.weapons).toEqual(['prismatic-ray', 'flint-spark']);
    expect(mood.weaponLevels).toEqual({ 'prismatic-ray': 4, 'flint-spark': 2 });
    expect(mood.evolutions).toEqual(['prismatic-ray:solar-beam']);
    expect(mood.foeHp).toBe(0.35);
    expect(mood.combo).toBe(6);
    expect(mood.hotStreak).toBe(true);
  });

  it('builds Crew Finale peak overdrive mood (ensemble union up to 6 weapons, 2 evos, foeHp 0, combo 8, boonCount 3, zero finisher roll)', () => {
    const mood = buildReelCelebrationMood({
      kind: 'crew_finale',
      won: true,
      weapons: [
        { id: 'blast-powder', level: 5, evolutionId: 'blast-powder:cluster-charge' },
        { id: 'war-drum', level: 4, evolutionId: 'war-drum:titan-march' },
      ],
      ensembleWeapons: [
        { id: 'blast-powder', level: 2 },
        { id: 'rainbow-charm', level: 4 },
        { id: 'mending-charm', level: 3 },
        { id: 'amplifier-coil', level: 5, evolutionId: 'amplifier-coil:overclock-grid' },
        { id: 'hot-potato', level: 3 },
        { id: 'snowball', level: 2 },
      ],
    });

    expect(mood.arrangement).toBe('summit');
    expect(mood.battlePhase).toBe('battle');
    expect(mood.foeHp).toBe(0);
    expect(mood.combo).toBe(8);
    expect(mood.hotStreak).toBe(true);
    expect(mood.boonCount).toBe(3);
    expect(mood.weapons).toHaveLength(6);
    expect(mood.weaponLevels?.['blast-powder']).toBe(5); // Merged highest level from union
    expect(mood.evolutions).toHaveLength(2);

    const mix = direct(mood);
    expect(mix.finisher).toBe(false);
    expect(mix.drums).toBe(3);
    expect(mix.boonCount).toBe(3);
  });

  it('muffles smoothly via director when paused is true (filterHz 700, drums 0)', () => {
    const pausedMood = buildReelCelebrationMood({
      kind: 'crew_finale',
      won: true,
      weapons: SIX_DISTINCT_WEAPONS,
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
      paused: true,
    });

    expect(pausedMood.paused).toBe(true);
    const mix = direct(pausedMood);
    expect(mix.filterHz).toBe(700);
    expect(mix.drums).toBe(0);
    expect(mix.level).toBe(0.55);
  });
});

describe('pickReelEntranceStings', () => {
  it('returns 1 immediate sting for a 1-weapon build', () => {
    const stings = pickReelEntranceStings([{ id: 'blast-powder', level: 3 }]);
    expect(stings).toEqual([{ weaponId: 'blast-powder', slot: 0, afterMs: 0, level: 3 }]);
  });

  it('returns 3 staggered stings for a 3-weapon build ordered evolved/highest-level first', () => {
    const stings = pickReelEntranceStings([
      { id: 'snowball', level: 1 },
      { id: 'rainbow-charm', level: 4 },
      { id: 'mending-charm', level: 2, evolutionId: 'mending-charm:seraph-bloom' },
    ]);

    expect(stings).toHaveLength(3);
    expect(stings.map(s => s.weaponId)).toEqual([
      'mending-charm',
      'rainbow-charm',
      'snowball',
    ]);
    expect(stings.map(s => s.slot)).toEqual([0, 1, 2]);
    expect(stings.map(s => s.afterMs)).toEqual([0, 160, 320]);
    expect(stings.map(s => s.level)).toEqual([2, 4, 1]);
  });

  it('returns 4 rhythmic stings for a 6-weapon build covering top signatures and second-trio/distinct-role weapons', () => {
    const stings = pickReelEntranceStings(SIX_DISTINCT_WEAPONS);

    expect(stings).toHaveLength(4);
    expect(new Set(stings.map(s => s.weaponId)).size).toBe(4);
    // Top 2 evolved signatures are always slots 0 and 1
    expect(stings[0].weaponId).toBe('amplifier-coil');
    expect(stings[1].weaponId).toBe('blast-powder');
    // Staggered ~150 ms apart
    expect(stings.map(s => s.slot)).toEqual([0, 1, 2, 3]);
    expect(stings.map(s => s.afterMs)).toEqual([0, 150, 300, 450]);
    // Includes at least one weapon from the second battle trio (slots 3..5) so it heats up immediately
    const secondTrioIds = new Set(['hot-potato', 'mending-charm', 'snowball']);
    expect(stings.slice(2).some(s => secondTrioIds.has(s.weaponId))).toBe(true);
  });

  it('returns empty array for empty weapons', () => {
    expect(pickReelEntranceStings([])).toEqual([]);
  });
});

describe('createReelSoundtrackSession', () => {
  let restoreCtx: (() => void) | null = null;

  beforeEach(() => {
    resetAudioConfigForTests();
    storage.clearAll();
    MusicStorage.set(true);
    SoundStorage.set(true);
    setMusicEnabled(true);
    setSfxEnabled(true);
    restoreCtx = chip.useContext(makeMockAudioContext(44100));
    band.stop();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    band.stop();
    restoreCtx?.();
    restoreCtx = null;
    resetAudioConfigForTests();
    storage.clearAll();
  });

  it('orchestrates Cold Open -> Hero Spotlight -> Crew Finale using band cues/fire/fighterCall and NEVER calls band.finale or sfx("victory")', () => {
    jest.useFakeTimers();

    const enterFightSpy = jest.spyOn(band, 'enterFight');
    const setMoodSpy = jest.spyOn(band, 'setMood');
    const fireSpy = jest.spyOn(band, 'fire');
    const fighterCallSpy = jest.spyOn(band, 'fighterCall');
    const cueSpy = jest.spyOn(band, 'cue');
    const finaleSpy = jest.spyOn(band, 'finale');
    const sfxSpy = jest.spyOn(audioMod, 'sfx');

    const session = createReelSoundtrackSession();

    // Act 1: Cold Open
    const coldOpen: ReelSoundtrackBeatInput = {
      kind: 'cold_open',
      won: true,
      weapons: SIX_DISTINCT_WEAPONS,
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
    };
    session.syncBeat(coldOpen);
    expect(enterFightSpy).toHaveBeenCalledTimes(1);
    expect(enterFightSpy.mock.calls[0][0].battlePhase).toBe('intro');
    expect(cueSpy).toHaveBeenCalledWith('warDrum');
    expect(cueSpy).toHaveBeenCalledWith('multStep', expect.objectContaining({ amount: 2 }));

    // Act 2: Hero Spotlight (6 weapons + evolution + fighter cheer)
    cueSpy.mockClear();
    fireSpy.mockClear();
    session.syncBeat({
      kind: 'member_spotlight',
      won: true,
      fighter: 'maya',
      weapons: SIX_DISTINCT_WEAPONS,
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
      spotlightIndex: 0,
      spotlightTotal: 3,
    });
    expect(enterFightSpy).toHaveBeenCalledTimes(1); // Never re-enters fight mid-reel
    expect(setMoodSpy).toHaveBeenCalled();
    expect(fireSpy).toHaveBeenCalledTimes(4);
    expect(fighterCallSpy).toHaveBeenCalledWith('maya', 'cheer', { bypassCooldown: true });
    expect(cueSpy).toHaveBeenCalledWith('boonGain', expect.objectContaining({ afterMs: 220 }));

    // Mid-beat follow-up timer fires the remaining 2 weapons (#5 and #6)
    jest.advanceTimersByTime(1300);
    expect(fireSpy).toHaveBeenCalledTimes(6);

    // Act 3: Crew Finale (peak overdrive, non-halting celebration cues)
    cueSpy.mockClear();
    fireSpy.mockClear();
    session.syncBeat({
      kind: 'crew_finale',
      won: true,
      weapons: SIX_DISTINCT_WEAPONS,
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
    });
    expect(cueSpy).toHaveBeenCalledWith('storyClimax');
    expect(cueSpy).toHaveBeenCalledWith('star', expect.objectContaining({ amount: 3 }));
    expect(fireSpy).toHaveBeenCalledTimes(4);

    // Pause muffles smoothly without killing music
    const stopSpy = jest.spyOn(band, 'stop');
    session.setPaused(true);
    expect(band.currentMix.filterHz).toBe(700);
    expect(band.currentMix.drums).toBe(0);
    expect(stopSpy).not.toHaveBeenCalled();

    // Advance timers while paused: follow-up sting timers were cancelled!
    jest.advanceTimersByTime(2000);
    expect(fireSpy).toHaveBeenCalledTimes(4);

    // Resume opens the filter back up
    session.setPaused(false);
    expect(band.currentMix.filterHz).toBe(18000);

    // NEVER kills music with band.finale or sfx('victory')!
    expect(finaleSpy).not.toHaveBeenCalled();
    expect(sfxSpy).not.toHaveBeenCalledWith('victory');

    session.dispose();
  });

  it('respects muted MusicStorage (no enterFight, band stays silent) while still cleaning up safely on dispose', () => {
    MusicStorage.set(false);
    SoundStorage.set(true);

    const enterFightSpy = jest.spyOn(band, 'enterFight');
    const stopSpy = jest.spyOn(band, 'stop');
    const session = createReelSoundtrackSession();

    session.syncBeat({
      kind: 'member_spotlight',
      won: true,
      fighter: 'leo',
      weapons: [{ id: 'blast-powder', level: 2 }],
      ensembleWeapons: [{ id: 'blast-powder', level: 2 }],
    });

    expect(enterFightSpy).not.toHaveBeenCalled();
    expect(band.isPlaying).toBe(false);

    session.dispose();
    expect(stopSpy).toHaveBeenCalled();
  });

  it('restores prior screen music on dispose when music was playing before opening the reel', () => {
    band.playScreenMusic('map');
    expect(band.isPlaying).toBe(true);
    expect(band.current).toBe('map');

    const leaveSpy = jest.spyOn(band, 'leaveFight');
    const previewSpy = jest.spyOn(band, 'setLoadoutPreview');
    const playSpy = jest.spyOn(band, 'play');
    const stopSpy = jest.spyOn(band, 'stop');

    const session = createReelSoundtrackSession();
    session.syncBeat({
      kind: 'cold_open',
      won: true,
      weapons: SIX_DISTINCT_WEAPONS,
      ensembleWeapons: SIX_DISTINCT_WEAPONS,
    });
    expect(band.current).toBe('summit');
    expect(band.inFight).toBe(true);

    playSpy.mockClear();
    session.dispose();

    expect(leaveSpy).toHaveBeenCalled();
    expect(previewSpy).toHaveBeenCalledWith(null);
    expect(playSpy).toHaveBeenCalledWith('map');
    expect(stopSpy).not.toHaveBeenCalled();
    expect(band.current).toBe('map');
    expect(band.inFight).toBe(false);
    expect(band.isPlaying).toBe(true);
  });

  it('stops band cleanly on dispose when nothing was playing before (e.g. opened from Dev Studio) and supports prepareForVideoCapture', () => {
    expect(band.isPlaying).toBe(false);
    expect(band.current).toBeNull();

    const unlockSpy = jest.spyOn(audioMod, 'unlockAudio');
    const leaveSpy = jest.spyOn(band, 'leaveFight');
    const previewSpy = jest.spyOn(band, 'setLoadoutPreview');
    const stopSpy = jest.spyOn(band, 'stop');

    const session = createReelSoundtrackSession();
    session.syncBeat({
      kind: 'member_spotlight',
      won: true,
      fighter: 'maya',
      weapons: [{ id: 'rainbow-charm', level: 3 }],
      ensembleWeapons: [{ id: 'rainbow-charm', level: 3 }],
    });
    expect(band.isPlaying).toBe(true);

    // Simulate autoplay halt before Save Video gesture
    band.halt();
    expect(band.isPlaying).toBe(false);

    unlockSpy.mockClear();
    session.prepareForVideoCapture();
    expect(unlockSpy).toHaveBeenCalled();
    expect(band.isPlaying).toBe(true);

    session.dispose();
    expect(leaveSpy).toHaveBeenCalled();
    expect(previewSpy).toHaveBeenCalledWith(null);
    expect(stopSpy).toHaveBeenCalled();
    expect(band.isPlaying).toBe(false);
    expect(band.current).toBeNull();

    // Idempotent second dispose
    stopSpy.mockClear();
    session.dispose();
    expect(stopSpy).not.toHaveBeenCalled();
  });

  it('runs safely in headless environments without Web Audio context', () => {
    restoreCtx?.();
    restoreCtx = null;

    const session = createReelSoundtrackSession();
    expect(() => {
      session.syncBeat({
        kind: 'cold_open',
        won: true,
        weapons: SIX_DISTINCT_WEAPONS,
        ensembleWeapons: SIX_DISTINCT_WEAPONS,
      });
      session.syncBeat({
        kind: 'crew_finale',
        won: false,
        weapons: SIX_DISTINCT_WEAPONS,
        ensembleWeapons: SIX_DISTINCT_WEAPONS,
      });
      session.setPaused(true);
      session.setPaused(false);
      session.prepareForVideoCapture();
      session.dispose();
    }).not.toThrow();
  });
});
