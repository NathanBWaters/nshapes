/**
 * The adaptive score: theory, weapon voices, evolution themes, director, fight events → cues, and Wave 3 Audio Mastery.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Platform } from 'react-native';
import { ambience } from '@/audio/ambience';
import {
BAND_SCHEDULER_COMBAT_MS,BAND_SCHEDULER_OVERWORLD_MS,
band,CUE_NAMES,CUE_TIER,IMMEDIATE_CUES
} from '@/audio/band';
import { chip,foldFreq,IDLE_AUDIO_SUSPEND_MS,makeSoftClipCurve,MASTER_BUS,MOBILE_LIVE_HALL_SECONDS,REVERB_SECONDS,resolveSpace,SOFT_CLIP_CEILING } from '@/audio/chip';
import { NO_ALERTS,WORLD_TONE,capAlerts,direct,restingMix,worldTone,type FightMood } from '@/audio/director';
import { FIGHTER_VOICE_IDS,FIGHTER_VOICE_META } from '@/audio/fighterVoices';
import { DRUMS,INSTRUMENTS,subDrop } from '@/audio/instruments';
import { setMusicEnabled,sfx } from '@/audio';
import { AudioConfigStore,resetAudioConfigForTests } from '@/audio/config';
import { audioFlags } from '@/audio/settings';
import { BRIGHTNESS,MODES,degreeToMidi,degreeToSemis,hashOf,midiToFreq,nextGridTime } from '@/audio/theory';
import { WEAPON_VOICES,riffNotes,stingOf } from '@/audio/voices';
import { BIOMES } from '@/utils/biomes';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { __setHapticsModuleForTests } from '@/utils/haptics';
import { MusicStorage,SettingsStorage,SoundStorage,storage } from '@/utils/storage';

import { createInspectableAudioContext,makeMood,withAudioCtx } from './testUtils/audioFxTestHarness';

const mood = (over: Partial<FightMood> = {}): FightMood => makeMood({ waves: 1, ...over });
const dir = (over: Partial<FightMood> = {}, theme?: Parameters<typeof direct>[1]) => direct(mood(over), theme);

describe('theory', () => {
  it('every mode is seven different notes inside one octave, starting on the tonic', () => {
    for (const mode of BRIGHTNESS) {
      const notes = MODES[mode];
      expect([notes.length, notes[0], notes[6] < 12]).toEqual([7, 0, true]);
      expect([...notes].sort((a, b) => a - b)).toEqual(notes);
    }
  });

  it('modes are ordered brightest to darkest: each one lowers notes of the last, never raises one', () => {
    for (let i = 1; i < BRIGHTNESS.length; i++) {
      const [brighter, darker] = [MODES[BRIGHTNESS[i - 1]], MODES[BRIGHTNESS[i]]];
      expect(darker.every((n, d) => n <= brighter[d]) && darker.some((n, d) => n < brighter[d])).toBe(true);
    }
  });

  it('degrees wrap by octaves in both directions', () => {
    expect([
      degreeToSemis('ionian', 0), degreeToSemis('ionian', 7), degreeToSemis('ionian', 9),
      degreeToSemis('ionian', -1), degreeToSemis('aeolian', 2), degreeToMidi('ionian', 0, 0, 4),
    ]).toEqual([0, 12, 16, -1, 3, 60]);
    expect(midiToFreq(69)).toBeCloseTo(440);
  });

  it('cues wait for the next grid line, never an earlier one', () => {
    expect(nextGridTime(1.01, 1, 0.1)).toBeCloseTo(1.1);
    expect(nextGridTime(1.0, 1, 0.1)).toBeCloseTo(1.0);
    expect(nextGridTime(0.73, 1, 0.1)).toBeCloseTo(0.8);
    expect(nextGridTime(5, 1, 0)).toBe(5);
  });

  it('the hash is stable', () => {
    expect(hashOf('blast-powder')).toBe(hashOf('blast-powder'));
    expect(hashOf('blast-powder')).not.toBe(hashOf('flint-spark'));
  });
});

describe('weapon voices', () => {

  it('every riff is one bar of notes, holds and rests that starts with a sound somewhere', () => {
    for (const [id, v] of Object.entries(WEAPON_VOICES)) {
      expect({ id, ok: /^[0-9.-]{16}$/.test(v.riff) && v.riff[0] !== '-' && riffNotes(v.riff).length > 0 }).toEqual({ id, ok: true });
      expect(Boolean(INSTRUMENTS[v.inst]) && v.octave >= 2 && v.octave <= 6 && Math.abs(v.pan) > 0.2 && v.why.length > 10).toBe(true);
      if (v.beat) expect(/^[xo.]{16}$/.test(v.beat) && Boolean(v.drum) && (!v.beat.includes('o') || Boolean(v.drum2))).toBe(true);
    }
  });

  it('riffs lean on the chord: most notes are the root, third, fifth or their octaves', () => {
    const chordTones = new Set([0, 2, 4, 7, 9]);
    for (const [id, v] of Object.entries(WEAPON_VOICES)) {
      const notes = riffNotes(v.riff);
      expect({ id, share: notes.filter(([s]) => chordTones.has(s)).length / notes.length >= 0.5 }).toEqual({ id, share: true });
    }
  });

  it('a sting is two to four notes from the riff', () => {
    for (const v of Object.values(WEAPON_VOICES)) {
      const sting = stingOf(v);
      expect(sting.length >= 2 && sting.length <= 4).toBe(true);
    }
    expect(stingOf(WEAPON_VOICES['prismatic-ray'])).toEqual([0, 2, 4, 7]);
  });
});

describe('the director', () => {
  afterEach(() => { resetAudioConfigForTests(); });

  it('every world and every biome has a home key and mode', () => {
    for (const name of Object.keys(WORLD_TONE)) expect([Boolean(worldTone(name).mode), worldTone(name).key]).toEqual([true, worldTone('map').key]);
    for (const b of Object.values(BIOMES)) expect({ music: b.music, known: b.music in WORLD_TONE }).toEqual({ music: b.music, known: true });
    expect(restingMix('map').lead).toBe(true);
  });

  it('losing hearts turns the tune darker, and the last heart adds a heartbeat and muffles the band', () => {
    const [full, half, last] = [dir(), dir({ hearts: 2 }), dir({ hearts: 1 })];
    expect([full.mode, half.mode, last.mode, full.heartbeat, half.heartbeat, last.heartbeat, last.filterHz < full.filterHz])
      .toEqual(['ionian', 'mixolydian', 'dorian', false, false, true, true]);
  });

  it('a level with no hearts, or a single heart from the start, never sounds like danger', () => {
    const noHearts = dir({ hearts: null, maxHearts: null });
    expect([noHearts.heartbeat, noHearts.mode, dir({ hearts: 1, maxHearts: 1 }).heartbeat]).toEqual([false, 'ionian', false]);
  });

  it('the clock ticks when time is short, races at the end, and speeds the band up', () => {
    const [plenty, short, racing] = [dir({ timeLeft: 100 }), dir({ timeLeft: 18 }), dir({ timeLeft: 5 })];
    expect([plenty.clock, short.clock, racing.clock, short.tempo > plenty.tempo, racing.tempo > short.tempo]).toEqual([0, 1, 2, true, true]);
    expect([dir({ timeLeft: null, timeTotal: null }).clock, dir({ timeLeft: 30, timeTotal: 30 }).clock]).toEqual([0, 0]);
  });

  it('the band fills in as the foe falls and the streak grows', () => {
    const [start, mid, end] = [dir({ weapons: ['magnet'] }), dir({ foeHp: 0.5, combo: 3, weapons: ['magnet'] }), dir({ foeHp: 0.1, combo: 6, weapons: ['magnet'] })];
    expect(mid.intensity > start.intensity && end.intensity > mid.intensity && end.drums >= mid.drums && mid.drums >= start.drums).toBe(true);
    expect([start.counter, end.counter, mid.finisher, end.finisher, dir({ foeHp: 0 }).finisher]).toEqual([false, true, false, true, false]);
  });

  it('an evolution brightens the mode, drives the drums, and lifts the key when Dynamic Pitch Shifts is ON', () => {
    const theme = () => ({ lift: 4, brighten: 1 });
    expect(dir({ foeHp: 0.6, evolutions: ['a'], evolutionEndsMs: 20000 }, theme).lift).toBe(0);

    AudioConfigStore.setDynamicPitchShift(true);
    const [before, during, two] = [dir({ foeHp: 0.6 }, theme), dir({ foeHp: 0.6, evolutions: ['a'], evolutionEndsMs: 20000 }, theme), dir({ foeHp: 0.6, evolutions: ['a', 'b'], evolutionEndsMs: 20000 }, theme)];
    expect([before.lift, during.lift, two.lift, during.mode, during.drums, during.evolutionFading, during.tempo > before.tempo]).toEqual([0, 2, 3, 'lydian', 3, false, true]);
    expect(dir({ evolutions: ['a'], evolutionEndsMs: 3000 }).evolutionFading).toBe(true);
    expect(BRIGHTNESS.indexOf(dir({ hearts: 1, evolutions: ['a'], evolutionEndsMs: 20000 }).mode)).toBeLessThan(BRIGHTNESS.indexOf(dir({ hearts: 1 }).mode));
  });

  it('high streak or hotStreak lifts the key by 1 semitone when Dynamic Pitch Shifts is ON', () => {
    AudioConfigStore.setDynamicPitchShift(true);
    expect([dir({ combo: 3, hotStreak: false }).lift, dir({ combo: 6, hotStreak: false }).lift, dir({ combo: 2, hotStreak: true }).lift]).toEqual([0, 1, 1]);
  });

  it('intermissions and pause slow and muffle the music; the warnings stop', () => {
    const alerts = { ...NO_ALERTS, cursed: 2, potatoSoon: true };
    const [playing, inter, paused] = [dir({ alerts, weapons: ['magnet'] }), dir({ status: 'intermission', alerts, weapons: ['magnet'], timeLeft: 3, hearts: 1 }), dir({ paused: true, alerts, weapons: ['magnet'] })];
    expect([playing.alerts.cursed, inter.lounge, inter.clock, inter.heartbeat, paused.drums]).toEqual([2, true, 0, false, 0]);
    expect(inter.tempo < 1 && inter.filterHz < playing.filterHz && paused.filterHz < inter.filterHz && paused.level < 1).toBe(true);
    expect(inter.alerts).toEqual(NO_ALERTS);
  });

  it('Deep Freeze stops the drums and the tune and slows everything down', () => {
    const frozen = dir({ frozen: true });
    expect([frozen.frozen, frozen.drums, frozen.lead, frozen.pad, frozen.tempo < 0.8]).toEqual([true, 0, false, true, true]);
  });

  it('weapon riffs take turns: nobody with no weapons, more of them as the fight heats up', () => {
    expect([dir().spotlights, dir({ weapons: ['magnet', 'rust', 'decoy'] }).spotlights, dir({ weapons: ['magnet', 'rust', 'decoy'], foeHp: 0.1, combo: 5 }).spotlights]).toEqual([0, 2, 3]);
  });
});

describe('the fight the band hears', () => {

  it('registers slow-mo defeat, Angry Birds star stamp, and damage story crescendo cues safely without Web Audio', () => {
    for (const c of ['slowMoDefeat', 'starSwoosh', 'star', 'rankSeal', 'storyClimax']) expect(CUE_NAMES).toContain(c);
    for (const fn of [
      () => band.slowMoDefeat({ boss: true, perfectParry: true }),
      () => band.storyBeat({ weaponId: 'war-drum', step: 0, totalSteps: 5 }),
      () => band.storyBeat({ step: 4, totalSteps: 5 }),
      () => band.finale(true),
    ]) expect(fn).not.toThrow();
  });
});

describe('[AU-01] Procedural synth audio (zero dead bundled sound files)', () => {
  const walkFiles = (dir: string): string[] =>
    fs.existsSync(dir)
      ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(ent => {
          const full = path.join(dir, ent.name);
          return ent.isDirectory() ? walkFiles(full) : [full];
        })
      : [];

  it('contains zero orphaned .m4a, .ogg, or uncompressed .wav files under assets/sounds/', () => {
    const all = walkFiles(path.resolve(__dirname, '..', 'assets', 'sounds'));
    expect(all.filter(f => /\.(m4a|ogg|wav|mp3)$/i.test(f))).toEqual([]);
  });
});

describe('[AU-03] native sound default true', () => {
  afterEach(() => { storage.clearAll(); });
  it('defaults SoundStorage and MusicStorage to true on native iOS/Android and honors explicit opt-out', () => {
    const origOs = Platform.OS;
    try {
      for (const os of ['ios', 'android', 'web'] as const) {
        Platform.OS = os;
        storage.clearAll();
        expect([SettingsStorage.getSoundEnabled(), SoundStorage.get(), MusicStorage.get()]).toEqual([true, true, true]);
      }
      Platform.OS = 'ios';
      SettingsStorage.setSoundEnabled(false);
      expect([SettingsStorage.getSoundEnabled(), MusicStorage.get()]).toEqual([false, false]);
    } finally { Platform.OS = origOs; }
  });
});

describe('[AU-14] & [AU-15] pitch folding, FM Nyquist safety & phone-speaker master bus', () => {
  it('octave-folds high frequencies cleanly without flat-clamping pitch class', () => {
    expect([foldFreq(440, 2600), foldFreq(2600, 2600)]).toEqual([440, 2600]);
    expect(foldFreq(4698.64, 2600)).toBeCloseTo(2349.32, 2);
    const folded = foldFreq(18795, 2600);
    expect(folded > 1300 && folded <= 2600).toBe(true);
    expect(18795 / folded).toBeCloseTo(8, 5);
  });

  it('wires the [AU-15] phone-speaker master chain (70 Hz HPF, 4 kHz -3 dB shelf, 10.5 kHz LPF, 20:1/1ms limiter, tanh soft-clipper)', () => {
    withAudioCtx({ sampleRate: 44100, initialTime: 0 }, mock => {
      expect(chip.master?.gain.value).toBeCloseTo(MASTER_BUS.gain, 4);
      const hpf = mock.filters.find(f => f.type === 'highpass');
      const presence = mock.filters.find(f => f.type === 'peaking');
      const lpf = mock.filters.find(f => f.type === 'lowpass' && f.frequency.value === MASTER_BUS.lpfHz);
      expect([hpf?.frequency.value, presence?.frequency.value, presence?.gain.value, lpf?.frequency.value]).toEqual([70, 4000, -3, 10500]);
      expect(hpf?.Q.value).toBeCloseTo(0.707, 3);
      expect(presence?.Q.value).toBeCloseTo(0.9, 3);

      expect([mock.compressors.length, mock.shapers.length]).toEqual([1, 1]);
      const comp = mock.compressors[0];
      expect([comp.threshold.value, comp.knee.value, comp.ratio.value, comp.attack.value, comp.release.value]).toEqual([-6, 2, 20, 0.001, 0.09]);

      const curve = mock.shapers[0].curve!;
      expect(curve).toHaveLength(4096);
      expect(curve[0]).toBeCloseTo(-SOFT_CLIP_CEILING, 4);
      expect(curve[curve.length - 1]).toBeCloseTo(SOFT_CLIP_CEILING, 4);
      expect(Math.abs(curve[Math.floor(curve.length / 2)])).toBeLessThan(0.002);
      const fresh = makeSoftClipCurve();
      expect(fresh[0]).toBeCloseTo(curve[0], 6);
      for (let i = 1; i < fresh.length; i++) {
        expect(fresh[i] >= fresh[i - 1] && Math.abs(fresh[i]) <= SOFT_CLIP_CEILING + 1e-6).toBe(true);
      }
    });
  });

  it('injects warm 2nd & 3rd bass harmonics on sub, kick, timpani, taiko, thud & subDrop and keeps mono fold-down pan safe', () => {
    expect(INSTRUMENTS.sub.partials).toEqual([[2, 0.32], [3, 0.14]]);
    withAudioCtx({ sampleRate: 44100, initialTime: 0 }, mock => {
      for (const [fn, fund] of [
        [() => DRUMS.kick(0, 1, 'music'), 155], [() => DRUMS.timpani(0, 1, 'sfx'), 98],
        [() => DRUMS.taiko(0, 1, 'sfx'), 120], [() => DRUMS.thud(0, 1, 'sfx'), 90], [() => subDrop(0, 1, 'sfx'), 110],
      ] as const) {
        mock.oscs.length = 0;
        fn();
        expect(mock.oscs.map(o => o.freq)).toEqual(expect.arrayContaining([fund, fund * 2, fund * 3]));
      }
    });
    expect(Object.values(WEAPON_VOICES).every(v => v.pan >= -1 && v.pan <= 1)).toBe(true);
  });
});

describe('Wave 3 Audio Mastery: 4-tier priority, transients, room split, immediate cues, 16-bar music, ambience & haptics', () => {
  afterEach(() => {
    ambience.stop(); band.stop(); chip.setMonitorMode('flat');
    __setAppActiveForTests(true); __setHapticsModuleForTests(null);
    audioFlags.music = true; audioFlags.sfx = true; storage.clearAll();
  });

  it('[AU-05] caps concurrent board alerts to top 2 threats (1 on lastHeart + racing clock) in lethality order', () => {
    const allSix = { cursed: 3, potatoSoon: true, fuseHot: 2, thornSoon: true, glassLow: true, bombSoon: true };
    expect(capAlerts(allSix, 2)).toEqual({ bombSoon: true, fuseHot: 2, potatoSoon: false, thornSoon: false, glassLow: false, cursed: 0 });
    expect(capAlerts({ ...allSix, bombSoon: false, fuseHot: 0 }, 2)).toEqual({ bombSoon: false, fuseHot: 0, potatoSoon: true, thornSoon: true, glassLow: false, cursed: 0 });
    const crisis = dir({ hearts: 1, maxHearts: 4, timeLeft: 5, timeTotal: 120, alerts: allSix });
    expect([crisis.heartbeat, crisis.clock, crisis.alerts]).toEqual([true, 2, { bombSoon: true, fuseHot: 0, potatoSoon: false, thornSoon: false, glassLow: false, cursed: 0 }]);
  });

  it('[AU-06] exposes Tier S immediate playKillCamRiser & playKillCamShatter with <=2600 Hz glock folding', () => {
    expect([CUE_TIER.killCamRiser, CUE_TIER.killCamShatter, IMMEDIATE_CUES.has('killCamRiser'), IMMEDIATE_CUES.has('killCamShatter')]).toEqual(['S', 'S', true, true]);
    withAudioCtx({ sampleRate: 44100 }, () => {
      const playSpy = jest.spyOn(chip, 'play');
      band.playKillCamRiser();
      band.playKillCamShatter();
      expect(playSpy.mock.calls.length).toBeGreaterThan(5);
      for (const [, opts] of playSpy.mock.calls) expect(opts.freq <= 2600 && opts.tier === 'S').toBe(true);
      playSpy.mockRestore();
    });
  });

  it('[AU-07] synthesizes 15 distinct scale-locked fighter voices <=2400 Hz with 1.8 s per-fighter cooldown', () => {
    expect([FIGHTER_VOICE_IDS.length, new Set(FIGHTER_VOICE_IDS.map(f => `${FIGHTER_VOICE_META[f].primaryInst}+${FIGHTER_VOICE_META[f].secondary}`)).size]).toEqual([15, 15]);
    withAudioCtx({ sampleRate: 44100 }, () => {
      const playSpy = jest.spyOn(chip, 'play');
      for (const fighter of FIGHTER_VOICE_IDS) {
        for (const call of ['signature', 'cheer', 'hurt'] as const) expect(band.fighterCall(fighter, call, { bypassCooldown: true })).toBe(true);
      }
      expect(playSpy.mock.calls.every(([, opts]) => opts.freq <= 2400 && opts.tier === 'B')).toBe(true);
      playSpy.mockRestore();

      band.atTime(10.0, () => {
        expect([band.fighterCall('Orange Tabby', 'signature'), band.fighterCall('Orange Tabby', 'cheer'), band.fighterCall('Sly Fox', 'signature')]).toEqual([true, false, true]);
      });
      band.atTime(12.0, () => { expect(band.fighterCall('Orange Tabby', 'cheer')).toBe(true); });
    });
  });

  it('[AU-08] [AU-09] [AU-10] delivers dry hitstop transients, brassStab 5ms attack, plucked o.dur decay, 0.35s SFX room & zero SFX echo', () => {
    expect([INSTRUMENTS.brassStab.a, INSTRUMENTS.brassStab.space, typeof DRUMS.impactCrack, typeof DRUMS.impactPunch]).toEqual([0.005, 'sfxRoom', 'function', 'function']);
    withAudioCtx({ sampleRate: 44100 }, mock => {
      expect([mock.convolvers.length, mock.delays.length, chip.reverbConfig.sfxEchoEnabled]).toEqual([2, 1, false]);
      expect(mock.convolvers.map(c => c.buffer?.length ?? 0).sort((a, b) => a - b))
        .toEqual([Math.floor(44100 * REVERB_SECONDS.sfxRoom), Math.floor(44100 * REVERB_SECONDS.hall)]);
      expect([
        resolveSpace('sfx', undefined, 'hall', 'B'), resolveSpace('sfx', undefined, 'echo', 'B'),
        resolveSpace('sfx', 'echo', 'echo', 'A'), resolveSpace('sfx', 'hall', 'hall', 'S'), resolveSpace('sfx', undefined, 'room', 'C'),
      ]).toEqual(['sfxRoom', 'sfxRoom', 'sfxRoom', 'hall', 'dry']);

      mock.oscs.length = 0;
      chip.play(INSTRUMENTS.bell, { freq: 880, at: 2.0, dur: 0.15, bus: 'sfx', tier: 'B' });
      const bellOscs = mock.oscs.filter(o => o.start.mock.calls.length > 0);
      expect(bellOscs.length > 0 && bellOscs.every(o => o.stopAt - o.startAt < 0.25)).toBe(true);

      mock.oscs.length = 0;
      DRUMS.impactCrack(3.0, 1, 'sfx', undefined, false, 'A');
      DRUMS.impactPunch(3.0, 1, 'sfx', undefined, false, 'A');
      const hitOscs = mock.oscs.filter(o => o.start.mock.calls.length > 0);
      expect(hitOscs.length >= 2 && hitOscs.every(o => o.stopAt - o.startAt < 0.09)).toBe(true);
    });
  });

  it('[PERF-AUDIO] auto-suspends idle live AudioContext after silence and auto-resumes seamlessly on next SFX without dropping voices', async () => {
    jest.useFakeTimers();
    const origOs = Platform.OS;
    const g = globalThis as unknown as { navigator?: Record<string, unknown> };
    const origNav = g.navigator;
    const chipPriv = chip as unknown as { live: AudioContext | null; wire: (ctx: BaseAudioContext, deferHeavy?: boolean) => void };
    const [origLive, origCtx, origMusic, origSfx] = [chipPriv.live, chip.ctx, audioFlags.music, audioFlags.sfx];

    const audioSession = { type: 'playback' };
    g.navigator = { ...(origNav ?? {}), audioSession };
    (Platform as { OS: string }).OS = 'web';

    const spy = createInspectableAudioContext({ initialTime: 1.0, state: 'running', autoResolveResume: false });
    try {
      audioFlags.music = false;
      audioFlags.sfx = true;
      band.stop();
      ambience.stop();

      chipPriv.live = spy.ctx;
      chipPriv.wire(spy.ctx, false);

      // Trigger one SFX on a silent SFX-only screen (no music, no ambience)
      sfx('click');
      const countAfterFirst = chip.voiceCount;
      expect(countAfterFirst).toBeGreaterThan(0);

      // Still running before idle silence window elapses
      jest.advanceTimersByTime(IDLE_AUDIO_SUSPEND_MS - 100);
      expect(spy.suspendMock).not.toHaveBeenCalled();

      // Advance clock past voice end + idle silence window -> auto-suspends & resets audioSession
      spy.currentTime = 5.0;
      jest.advanceTimersByTime(500);
      expect(spy.suspendMock).toHaveBeenCalledTimes(1);
      expect(spy.state).toBe('suspended');
      expect(chip.isIdleSuspended).toBe(true);
      expect(audioSession.type).toBe('ambient');

      // Back-to-back SFX while resume() is in flight must NOT drop voices and must dedupe resume()
      sfx('click');
      const countAfterSecond = chip.voiceCount;
      sfx('coin');
      const countAfterThird = chip.voiceCount;
      expect(countAfterSecond).toBeGreaterThan(countAfterFirst);
      expect(countAfterThird).toBeGreaterThan(countAfterSecond);
      expect(spy.resumeMock).toHaveBeenCalledTimes(1);
      expect(audioSession.type).toBe('ambient');

      // Resolve resume -> clears idleSuspended and re-arms next idle auto-suspend
      spy.resolveResume();
      await Promise.resolve();
      await Promise.resolve();
      expect(chip.isIdleSuspended).toBe(false);

      spy.currentTime = 9.0;
      jest.advanceTimersByTime(IDLE_AUDIO_SUSPEND_MS + 500);
      expect(spy.suspendMock).toHaveBeenCalledTimes(2);
      expect(chip.isIdleSuspended).toBe(true);
      expect(audioSession.type).toBe('ambient');
    } finally {
      chip.cancelIdleSuspend();
      band.stop();
      ambience.stop();
      audioFlags.music = origMusic;
      audioFlags.sfx = origSfx;
      chipPriv.live = origLive;
      chip.ctx = origCtx;
      (Platform as { OS: string }).OS = origOs;
      g.navigator = origNav;
      jest.useRealTimers();
    }
  });

  it('[PERF-AUDIO] adapts Band.scheduler cadence (250ms overworld <-> 125ms combat) and prunes unused DSP', () => {
    jest.useFakeTimers();
    const chipPriv = chip as unknown as { live: AudioContext | null; wire: (ctx: BaseAudioContext, deferHeavy?: boolean) => void };
    const [origLive, origCtx, origMusic, origSfx, origOs] = [chipPriv.live, chip.ctx, audioFlags.music, audioFlags.sfx, Platform.OS];
    const spy = createInspectableAudioContext({ initialTime: 1.0, state: 'running' });

    try {
      (Platform as { OS: string }).OS = 'ios';
      audioFlags.music = true;
      audioFlags.sfx = true;
      band.stop();
      ambience.stop();
      chip.setMonitorMode('flat');

      chipPriv.live = spy.ctx;
      chipPriv.wire(spy.ctx, false);

      // Lazy AnalyserNode: never instantiated until getDiagnostics() is called
      expect(spy.ctx.createAnalyser as jest.Mock).not.toHaveBeenCalled();
      // Flat monitor mode bypasses monitorHp/monitorLp Biquads (no 300/5000 Hz filters wired)
      expect(spy.filters.some(f => f.type === 'highpass' && f.frequency.value === 300)).toBe(false);
      // Mobile live hall IR is trimmed to 0.9s (~45% less convolver CPU vs offline 1.7s)
      const hallConv = spy.convolvers.find(c => c.buffer?.length === Math.floor(44100 * MOBILE_LIVE_HALL_SECONDS));
      expect(hallConv).toBeDefined();

      // Calling getDiagnostics() lazily attaches AnalyserNode once
      chip.getDiagnostics();
      expect(spy.ctx.createAnalyser as jest.Mock).toHaveBeenCalledTimes(1);
      chip.getDiagnostics();
      expect(spy.ctx.createAnalyser as jest.Mock).toHaveBeenCalledTimes(1);

      // Band.scheduler adapts cleanly: 250ms overworld -> 125ms combat -> 250ms overworld -> 0 stopped
      band.playScreenMusic('map');
      expect(band.schedulerIntervalMs).toBe(BAND_SCHEDULER_OVERWORLD_MS);
      expect(chip.isMusicDspActive).toBe(true);

      band.enterFight(mood({ arrangement: 'meadow' }));
      expect(band.schedulerIntervalMs).toBe(BAND_SCHEDULER_COMBAT_MS);

      band.leaveFight();
      expect(band.schedulerIntervalMs).toBe(BAND_SCHEDULER_OVERWORLD_MS);

      // Toggling Music OFF disconnects heavy music hall convolver & echo feedback loop
      setMusicEnabled(false);
      expect(band.schedulerIntervalMs).toBe(0);
      expect(chip.isMusicDspActive).toBe(false);
      expect((hallConv as unknown as { disconnect: jest.Mock }).disconnect).toHaveBeenCalled();
      expect((spy.delays[0] as unknown as { disconnect: jest.Mock }).disconnect).toHaveBeenCalled();

      // Re-enabling Music reconnects music DSP cleanly
      setMusicEnabled(true);
      expect(chip.isMusicDspActive).toBe(true);
      expect(band.schedulerIntervalMs).toBe(BAND_SCHEDULER_OVERWORLD_MS);

      // On Home/Title (not a biome), Music-OFF stops fallback ambience and auto-suspends CoreAudio
      band.playScreenMusic('title');
      setMusicEnabled(false);
      expect(ambience.isPlaying).toBe(false);
      spy.currentTime += 5.0;
      jest.advanceTimersByTime(IDLE_AUDIO_SUSPEND_MS + 1000);
      expect(chip.isIdleSuspended).toBe(true);
      expect(spy.state).toBe('suspended');
    } finally {
      chip.cancelIdleSuspend();
      band.stop();
      ambience.stop();
      audioFlags.music = origMusic;
      audioFlags.sfx = origSfx;
      chipPriv.live = origLive;
      chip.ctx = origCtx;
      (Platform as { OS: string }).OS = origOs;
      jest.useRealTimers();
    }
  });
});
