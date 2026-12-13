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
  buildReelCelebrationMood, createReelSoundtrackSession, pickReelEntranceStings,
  type ReelSoundtrackWeapon,
} from '@/spire/engine/reelSoundtrack';
import { MusicStorage, SoundStorage, storage } from '@/utils/storage';
import { createMockAudioContext as makeMockAudioContext } from './testUtils/mockPresets';

const SIX_WEAPONS: readonly ReelSoundtrackWeapon[] = [
  { id: 'blast-powder', level: 3, evolutionId: 'blast-powder:cluster-charge' },
  { id: 'rainbow-charm', level: 4 },
  { id: 'mending-charm', level: 2 },
  { id: 'amplifier-coil', level: 5, evolutionId: 'amplifier-coil:overclock-grid' },
  { id: 'hot-potato', level: 3 },
  { id: 'snowball', level: 1 },
];
const SIX_IDS = SIX_WEAPONS.map(w => w.id);

const makeMood = (over: Partial<FightMood> = {}): FightMood => ({
  arrangement: 'summit', boss: false, status: 'playing', paused: false,
  hearts: null, maxHearts: null, timeLeft: null, timeTotal: null, foeHp: 0.35,
  wave: 1, waves: 3, combo: 5, hotStreak: true, evolutions: [], evolutionEndsMs: Infinity,
  idleMs: 0, frozen: false, weapons: [], alerts: NO_ALERTS, battlePhase: 'battle',
  weaponLevels: {}, passives: [], boonCount: 1, ...over,
});

const patchSig = (patch: { osc: string; a: number; vol: number }) => `${patch.osc}|${patch.a}|${patch.vol}`;

function isolateWeaponsOnly(songId: SynthwaveSongId, ids: string[]) {
  AudioConfigStore.setActiveSong(songId);
  AudioConfigStore.update(d => {
    for (const k of ['pad', 'bass', 'subBass', 'arp', 'drums'] as const) d.musicLayers.layers[k].enabled = false;
  });
  const pack = SONG_PACKS[songId];
  const sigById = new Map(ids.map(id => [id, patchSig(instrumentsMod.getActiveInstrumentPatch(resolveWeaponInstrument(WEAPON_VOICES[id].inst, pack.weaponStyles[classifyWeaponRole(id)])))]));
  return { pack, sigById };
}

function runSteps(
  conductor: SynthwaveConductor, pack: (typeof SONG_PACKS)[SynthwaveSongId], mix: Mix,
  env: { intensity: number; lead: number; arp: number; counter: number; drums: number }, steps: number,
  opts: { startStep?: number; t0?: number; heat?: Map<string, number> } = {},
) {
  const sd = 60 / pack.meta.bpm / 4;
  for (let i = 0; i < steps; i++) {
    const step = (opts.startStep ?? 0) + i;
    conductor.playStep({ pack, step, t: (opts.t0 ?? 1) + step * sd, sd, mix, env, slowMo: 1, heat: opts.heat ?? new Map(), soloWeaponId: null });
  }
}

describe('SynthwaveConductor 5–6 Weapon Support', () => {
  let restoreCtx: (() => void) | null = null;
  beforeEach(() => { resetAudioConfigForTests(); restoreCtx = chip.useContext(makeMockAudioContext(44100)); });
  afterEach(() => { jest.restoreAllMocks(); band.stop(); restoreCtx?.(); restoreCtx = null; resetAudioConfigForTests(); storage.clearAll(); });

  it('plays all 6 distinct weapon instruments simultaneously in intro calm-preview mode with balanced stereo spread', () => {
    const levels = Object.fromEntries(SIX_WEAPONS.map(w => [w.id, w.level]));
    for (const songId of SYNTHWAVE_SONG_IDS) {
      const { pack, sigById } = isolateWeaponsOnly(songId, SIX_IDS);
      expect(new Set(sigById.values()).size).toBe(6);

      const heardSigs = new Set<string>();
      const pansBySig = new Map<string, number>();
      const playSpy = jest.spyOn(chip, 'play').mockImplementation((patch, opts) => {
        const sig = patchSig(patch);
        heardSigs.add(sig);
        if (!pansBySig.has(sig) && typeof opts.pan === 'number') pansBySig.set(sig, opts.pan);
      });

      const introMix: Mix = { ...restingMix('summit'), battlePhase: 'intro', weapons: SIX_IDS, weaponLevels: levels, spotlights: 6 };
      runSteps(new SynthwaveConductor(), pack, introMix, { intensity: 0.5, lead: 1, arp: 0, counter: 0, drums: 2 }, 16);

      for (const [id, sig] of sigById.entries()) expect({ songId, id, heard: heardSigs.has(sig) }).toEqual({ songId, id, heard: true });
      const spreadPans = [...sigById.values()].map(sig => pansBySig.get(sig) ?? 0);
      expect(Math.abs(spreadPans.reduce((a, b) => a + b, 0) / spreadPans.length)).toBeLessThan(0.05);
      expect(new Set(spreadPans).size).toBe(6);
      playSpy.mockRestore(); resetAudioConfigForTests();
    }
  });

  it('alternates full trios every bar in 6-weapon battle mode (bar 0: slots 0,1,2; bar 1: slots 3,4,5) and honors hot overrides', () => {
    const { pack, sigById } = isolateWeaponsOnly('cloudline-drift', SIX_IDS);
    const heardPerBar: [Set<string>, Set<string>] = [new Set(), new Set()];
    let curBar = 0;
    const playSpy = jest.spyOn(chip, 'play').mockImplementation(patch => { heardPerBar[curBar]?.add(patchSig(patch)); });

    const conductor = new SynthwaveConductor();
    const battleMix = direct(makeMood({ combo: 0, hotStreak: false, boonCount: 0, weapons: SIX_IDS, weaponLevels: Object.fromEntries(SIX_IDS.map(id => [id, 2])) }));
    const env = { intensity: 0.7, lead: 1, arp: 0, counter: 0, drums: 2 };
    for (let bar = 0; bar < 2; bar++) { curBar = bar; runSteps(conductor, pack, battleMix, env, 16, { startStep: bar * 16 }); }

    expect(SIX_IDS.map(id => heardPerBar[0].has(sigById.get(id)!))).toEqual([true, true, true, false, false, false]);
    expect(SIX_IDS.map(id => heardPerBar[1].has(sigById.get(id)!))).toEqual([false, false, false, true, true, true]);

    const hotBar0 = new Set<string>();
    playSpy.mockImplementation(patch => { hotBar0.add(patchSig(patch)); });
    runSteps(conductor, pack, battleMix, env, 16, { t0: 5, heat: new Map([[SIX_IDS[4], 0.8]]) });
    expect(hotBar0.has(sigById.get(SIX_IDS[4])!)).toBe(true);
    playSpy.mockRestore();
  });

  it('plays all 5 weapons across 2 bars in 5-weapon battle mode and stays safely within MAX_VOICES during 6-weapon Crew Finale overdrive', () => {
    const fiveIds = SIX_IDS.slice(0, 5);
    const { pack, sigById } = isolateWeaponsOnly('redline-interceptor', fiveIds);
    const heard = new Set<string>();
    const playSpy = jest.spyOn(chip, 'play').mockImplementation(patch => { heard.add(patchSig(patch)); });

    const mix5 = direct(makeMood({ combo: 0, hotStreak: false, boonCount: 0, weapons: fiveIds, weaponLevels: Object.fromEntries(fiveIds.map(id => [id, 2])) }));
    runSteps(new SynthwaveConductor(), pack, mix5, { intensity: 0.7, lead: 1, arp: 0, counter: 0, drums: 2 }, 32);
    for (const id of fiveIds) expect(heard.has(sigById.get(id)!)).toBe(true);
    playSpy.mockRestore();

    resetAudioConfigForTests();
    for (const songId of SYNTHWAVE_SONG_IDS as readonly SynthwaveSongId[]) {
      AudioConfigStore.setActiveSong(songId);
      const finalePack = SONG_PACKS[songId];
      const finaleMix = direct(buildReelCelebrationMood({ kind: 'crew_finale', won: true, weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS }));
      const finaleSd = 60 / finalePack.meta.bpm / 4;
      const finaleEnv = { intensity: finaleMix.intensity, lead: finaleMix.lead ? finaleMix.leadGain : 0, arp: finaleMix.arp ? 1 : 0, counter: finaleMix.counter ? 1 : 0, drums: finaleMix.drums };
      const conductor = new SynthwaveConductor();
      const liveMockCtx = makeMockAudioContext(44100) as unknown as AudioContext & { currentTime: number };
      liveMockCtx.currentTime = 1;
      const restoreOverdrive = chip.useContext(liveMockCtx);
      try {
        let peakActiveVoices = 0; let maxStepVoices = 0;
        const stolenStart = chip.stolenVoices;
        for (let step = 0; step < 32; step++) {
          const t = 1 + step * finaleSd;
          liveMockCtx.currentTime = t;
          chip.pruneFinishedVoices();
          const voicesBefore = chip.voiceCount;
          conductor.playStep({ pack: finalePack, step, t, sd: finaleSd, mix: finaleMix, env: finaleEnv, slowMo: 1, heat: new Map([[SIX_WEAPONS[4].id, 0.7]]), soloWeaponId: null });
          maxStepVoices = Math.max(maxStepVoices, chip.voiceCount - voicesBefore);
          peakActiveVoices = Math.max(peakActiveVoices, chip.activeVoices);
        }
        expect(maxStepVoices).toBeLessThan(MAX_VOICES);
        expect(peakActiveVoices).toBeLessThanOrEqual(MAX_VOICES);
        expect(chip.stolenVoices - stolenStart).toBe(0);
      } finally { restoreOverdrive(); }
    }
  });
});

describe('buildReelCelebrationMood', () => {
  it('builds Cold Open mood with summit intro groove, up to 6 ensemble weapons, and zero evolutions', () => {
    const mood = buildReelCelebrationMood({ kind: 'cold_open', won: true, weapons: [{ id: 'blast-powder', level: 2 }], ensembleWeapons: SIX_WEAPONS });
    expect(mood).toMatchObject({ arrangement: 'summit', battlePhase: 'intro', foeHp: 0.72, combo: 3, hotStreak: false, boonCount: 1, evolutions: [], paused: false });
    expect(mood.weapons).toHaveLength(6);
    expect(Object.keys(mood.weaponLevels ?? {})).toHaveLength(6);
  });

  it('builds 1-weapon Hero Spotlight mood accurately', () => {
    expect(buildReelCelebrationMood({
      kind: 'member_spotlight', won: true, fighter: 'maya', weapons: [{ id: 'mending-charm', level: 3 }],
      ensembleWeapons: SIX_WEAPONS, spotlightIndex: 0, spotlightTotal: 3,
    })).toMatchObject({
      arrangement: 'summit', battlePhase: 'battle', weapons: ['mending-charm'],
      weaponLevels: { 'mending-charm': 3 }, evolutions: [], foeHp: 0.35, combo: 5, hotStreak: true, boonCount: 1,
    });
  });

  it('builds 6-weapon Hero Spotlight preserving all 6 weapons & levels, ordering evolved/highest-level first, and escalating combo with spotlightIndex', () => {
    expect(buildReelCelebrationMood({
      kind: 'member_spotlight', won: true, fighter: 'leo', weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS, spotlightIndex: 2, spotlightTotal: 4,
    })).toMatchObject({
      battlePhase: 'battle',
      weapons: ['amplifier-coil', 'blast-powder', 'rainbow-charm', 'hot-potato', 'mending-charm', 'snowball'],
      weaponLevels: { 'amplifier-coil': 5, 'blast-powder': 3, 'rainbow-charm': 4, 'hot-potato': 3, 'mending-charm': 2, snowball: 1 },
      evolutions: ['amplifier-coil:overclock-grid', 'blast-powder:cluster-charge'], combo: 7, hotStreak: true, boonCount: 1,
    });
    expect(buildReelCelebrationMood({ kind: 'member_spotlight', won: true, weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS, spotlightIndex: 9 }).combo).toBe(8);
  });

  it('builds Solo Greatest Hit mood in battle phase with hero weapons and evolutions', () => {
    expect(buildReelCelebrationMood({
      kind: 'greatest_hit', won: true, fighter: 'koda',
      weapons: [{ id: 'prismatic-ray', level: 4, evolutionId: 'prismatic-ray:solar-beam' }, { id: 'flint-spark', level: 2 }],
      ensembleWeapons: [], spotlightIndex: 1,
    })).toMatchObject({
      arrangement: 'summit', battlePhase: 'battle', weapons: ['prismatic-ray', 'flint-spark'],
      weaponLevels: { 'prismatic-ray': 4, 'flint-spark': 2 }, evolutions: ['prismatic-ray:solar-beam'], foeHp: 0.35, combo: 6, hotStreak: true,
    });
  });

  it('builds Crew Finale peak overdrive mood (ensemble union up to 6 weapons, 2 evos, foeHp 0, combo 8, boonCount 3, zero finisher roll)', () => {
    const mood = buildReelCelebrationMood({
      kind: 'crew_finale', won: true,
      weapons: [{ id: 'blast-powder', level: 5, evolutionId: 'blast-powder:cluster-charge' }, { id: 'war-drum', level: 4, evolutionId: 'war-drum:titan-march' }],
      ensembleWeapons: [
        { id: 'blast-powder', level: 2 }, { id: 'rainbow-charm', level: 4 }, { id: 'mending-charm', level: 3 },
        { id: 'amplifier-coil', level: 5, evolutionId: 'amplifier-coil:overclock-grid' }, { id: 'hot-potato', level: 3 }, { id: 'snowball', level: 2 },
      ],
    });
    expect(mood).toMatchObject({ arrangement: 'summit', battlePhase: 'battle', foeHp: 0, combo: 8, hotStreak: true, boonCount: 3 });
    expect([mood.weapons.length, mood.weaponLevels?.['blast-powder'], mood.evolutions.length]).toEqual([6, 5, 2]);
    expect(direct(mood)).toMatchObject({ finisher: false, drums: 3, boonCount: 3 });
  });

  it('muffles smoothly via director when paused is true (filterHz 700, drums 0)', () => {
    const pausedMood = buildReelCelebrationMood({ kind: 'crew_finale', won: true, weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS, paused: true });
    expect(pausedMood.paused).toBe(true);
    expect(direct(pausedMood)).toMatchObject({ filterHz: 700, drums: 0, level: 0.55 });
  });
});

describe('pickReelEntranceStings', () => {
  it('returns 1 immediate sting for a 1-weapon build', () => {
    expect(pickReelEntranceStings([{ id: 'blast-powder', level: 3 }])).toEqual([{ weaponId: 'blast-powder', slot: 0, afterMs: 0, level: 3 }]);
  });

  it('returns 3 staggered stings for a 3-weapon build ordered evolved/highest-level first', () => {
    const stings = pickReelEntranceStings([
      { id: 'snowball', level: 1 }, { id: 'rainbow-charm', level: 4 },
      { id: 'mending-charm', level: 2, evolutionId: 'mending-charm:seraph-bloom' },
    ]);
    expect(stings).toHaveLength(3);
    expect(stings.map(s => s.weaponId)).toEqual(['mending-charm', 'rainbow-charm', 'snowball']);
    expect(stings.map(s => s.slot)).toEqual([0, 1, 2]);
    expect(stings.map(s => s.afterMs)).toEqual([0, 160, 320]);
    expect(stings.map(s => s.level)).toEqual([2, 4, 1]);
  });

  it('returns 4 rhythmic stings for a 6-weapon build covering top signatures and second-trio/distinct-role weapons', () => {
    const stings = pickReelEntranceStings(SIX_WEAPONS);
    expect([stings.length, new Set(stings.map(s => s.weaponId)).size, stings[0].weaponId, stings[1].weaponId]).toEqual([4, 4, 'amplifier-coil', 'blast-powder']);
    expect(stings.map(s => s.slot)).toEqual([0, 1, 2, 3]);
    expect(stings.map(s => s.afterMs)).toEqual([0, 150, 300, 450]);
    expect(stings.slice(2).some(s => ['hot-potato', 'mending-charm', 'snowball'].includes(s.weaponId))).toBe(true);
  });

  it('returns empty array for empty weapons', () => { expect(pickReelEntranceStings([])).toEqual([]); });
});

describe('createReelSoundtrackSession', () => {
  let restoreCtx: (() => void) | null = null;
  beforeEach(() => {
    resetAudioConfigForTests(); storage.clearAll();
    MusicStorage.set(true); SoundStorage.set(true); setMusicEnabled(true); setSfxEnabled(true);
    restoreCtx = chip.useContext(makeMockAudioContext(44100)); band.stop();
  });
  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); band.stop(); restoreCtx?.(); restoreCtx = null; resetAudioConfigForTests(); storage.clearAll(); });

  it('orchestrates Cold Open -> Hero Spotlight -> Crew Finale using band cues/fire/fighterCall and NEVER calls band.finale or sfx("victory")', () => {
    jest.useFakeTimers();
    const [enterFightSpy, setMoodSpy, fireSpy, fighterCallSpy, cueSpy, finaleSpy, sfxSpy] = [
      jest.spyOn(band, 'enterFight'), jest.spyOn(band, 'setMood'), jest.spyOn(band, 'fire'),
      jest.spyOn(band, 'fighterCall'), jest.spyOn(band, 'cue'), jest.spyOn(band, 'finale'), jest.spyOn(audioMod, 'sfx'),
    ];

    const session = createReelSoundtrackSession();
    session.syncBeat({ kind: 'cold_open', won: true, weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS });
    expect(enterFightSpy).toHaveBeenCalledTimes(1);
    expect(enterFightSpy.mock.calls[0][0].battlePhase).toBe('intro');
    expect(cueSpy).toHaveBeenCalledWith('warDrum');
    expect(cueSpy).toHaveBeenCalledWith('multStep', expect.objectContaining({ amount: 2 }));

    cueSpy.mockClear(); fireSpy.mockClear();
    session.syncBeat({ kind: 'member_spotlight', won: true, fighter: 'maya', weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS, spotlightIndex: 0, spotlightTotal: 3 });
    expect(enterFightSpy).toHaveBeenCalledTimes(1);
    expect(setMoodSpy).toHaveBeenCalled();
    expect(fireSpy).toHaveBeenCalledTimes(4);
    expect(fighterCallSpy).toHaveBeenCalledWith('maya', 'cheer', { bypassCooldown: true });
    expect(cueSpy).toHaveBeenCalledWith('boonGain', expect.objectContaining({ afterMs: 220 }));

    jest.advanceTimersByTime(1300);
    expect(fireSpy).toHaveBeenCalledTimes(6);

    cueSpy.mockClear(); fireSpy.mockClear();
    session.syncBeat({ kind: 'crew_finale', won: true, weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS });
    expect(cueSpy).toHaveBeenCalledWith('storyClimax');
    expect(cueSpy).toHaveBeenCalledWith('star', expect.objectContaining({ amount: 3 }));
    expect(fireSpy).toHaveBeenCalledTimes(4);

    const stopSpy = jest.spyOn(band, 'stop');
    session.setPaused(true);
    expect(band.currentMix).toMatchObject({ filterHz: 700, drums: 0 });
    expect(stopSpy).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2000);
    expect(fireSpy).toHaveBeenCalledTimes(4);

    session.setPaused(false);
    expect(band.currentMix.filterHz).toBe(18000);
    expect(finaleSpy).not.toHaveBeenCalled();
    expect(sfxSpy).not.toHaveBeenCalledWith('victory');
    session.dispose();
  });

  it('respects muted MusicStorage (no enterFight, band stays silent) while still cleaning up safely on dispose', () => {
    MusicStorage.set(false); SoundStorage.set(true);
    const [enterFightSpy, stopSpy] = [jest.spyOn(band, 'enterFight'), jest.spyOn(band, 'stop')];
    const session = createReelSoundtrackSession();
    session.syncBeat({ kind: 'member_spotlight', won: true, fighter: 'leo', weapons: [{ id: 'blast-powder', level: 2 }], ensembleWeapons: [{ id: 'blast-powder', level: 2 }] });
    expect(enterFightSpy).not.toHaveBeenCalled();
    expect(band.isPlaying).toBe(false);
    session.dispose();
    expect(stopSpy).toHaveBeenCalled();
  });

  it('restores prior screen music on dispose when music was playing before opening the reel', () => {
    band.playScreenMusic('map');
    expect(band).toMatchObject({ isPlaying: true, current: 'map' });

    const [leaveSpy, previewSpy, playSpy, stopSpy] = [jest.spyOn(band, 'leaveFight'), jest.spyOn(band, 'setLoadoutPreview'), jest.spyOn(band, 'play'), jest.spyOn(band, 'stop')];
    const session = createReelSoundtrackSession();
    session.syncBeat({ kind: 'cold_open', won: true, weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS });
    expect(band).toMatchObject({ current: 'summit', inFight: true });

    playSpy.mockClear();
    session.dispose();
    expect(leaveSpy).toHaveBeenCalled();
    expect(previewSpy).toHaveBeenCalledWith(null);
    expect(playSpy).toHaveBeenCalledWith('map');
    expect(stopSpy).not.toHaveBeenCalled();
    expect(band).toMatchObject({ current: 'map', inFight: false, isPlaying: true });
  });

  it('stops band cleanly on dispose when nothing was playing before (e.g. opened from Dev Studio) and supports prepareForVideoCapture', () => {
    expect([band.isPlaying, band.current]).toEqual([false, null]);
    const [unlockSpy, leaveSpy, previewSpy, stopSpy] = [jest.spyOn(audioMod, 'unlockAudio'), jest.spyOn(band, 'leaveFight'), jest.spyOn(band, 'setLoadoutPreview'), jest.spyOn(band, 'stop')];

    const session = createReelSoundtrackSession();
    session.syncBeat({ kind: 'member_spotlight', won: true, fighter: 'maya', weapons: [{ id: 'rainbow-charm', level: 3 }], ensembleWeapons: [{ id: 'rainbow-charm', level: 3 }] });
    expect(band.isPlaying).toBe(true);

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
    expect([band.isPlaying, band.current]).toEqual([false, null]);

    stopSpy.mockClear();
    session.dispose();
    expect(stopSpy).not.toHaveBeenCalled();
  });

  it('runs safely in headless environments without Web Audio context', () => {
    restoreCtx?.(); restoreCtx = null;
    const session = createReelSoundtrackSession();
    expect(() => {
      session.syncBeat({ kind: 'cold_open', won: true, weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS });
      session.syncBeat({ kind: 'crew_finale', won: false, weapons: SIX_WEAPONS, ensembleWeapons: SIX_WEAPONS });
      session.setPaused(true); session.setPaused(false); session.prepareForVideoCapture(); session.dispose();
    }).not.toThrow();
  });
});
