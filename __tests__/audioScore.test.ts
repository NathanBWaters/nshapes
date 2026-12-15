/**
 * The adaptive score: theory, weapon voices, evolution themes, director, fight events → cues, and Wave 3 Audio Mastery.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Platform } from 'react-native';
import { EVENT_CUE, HIT_SIZES, JACKPOT_CHAIN, MAX_CHAIN, alertsOf, hitSize, moodOf, soundsFor, type FightSound } from '@/audio/fightAudio';
import { ambience, biomeToAmbienceKind } from '@/audio/ambience';
import {
  BAND_SCHEDULER_COMBAT_MS, BAND_SCHEDULER_OVERWORLD_MS,
  band, CUE_NAMES, CUE_TIER, IMMEDIATE_CUES, PAYOUT_TIER_GAIN,
} from '@/audio/band';
import {
  chip, foldFreq, IDLE_AUDIO_SUSPEND_MS, makeSoftClipCurve, MASTER_BUS, MAX_OSC_FREQ_HZ, MAX_VOICES,
  MOBILE_LIVE_HALL_SECONDS, REVERB_SECONDS, resolveSpace, SFX_BUS_GAIN, SFX_TIER_GAINS, SOFT_CLIP_CEILING,
} from '@/audio/chip';
import { DIRECTOR, NO_ALERTS, capAlerts, direct, resolveLeadMode, restingMix, worldTone, type FightMood } from '@/audio/director';
import { FIGHTER_VOICE_IDS, FIGHTER_VOICE_META } from '@/audio/fighterVoices';
import { DRUMS, INSTRUMENTS, subDrop } from '@/audio/instruments';
import { setMusicEnabled, setSfxEnabled, sfx } from '@/audio';
import { AudioConfigStore, resetAudioConfigForTests } from '@/audio/config';
import { audioFlags } from '@/audio/settings';
import * as songsMod from '@/audio/songs';
import { ARRANGEMENTS, INTRO_PICKUP, THEME, THEME_B, THEME_BATTLE_B } from '@/audio/songs';
import { EVOLUTION_IDS, themeOf } from '@/audio/themes';
import {
  BRIGHTNESS, MODES, PROGRESSIONS, chordRoot, degreeToMidi, degreeToSemis, hashOf, isMinor,
  ladderDegree, ladderRung, LADDER_TOP, midiToFreq, nextGridTime, parseNote, shade, strum,
} from '@/audio/theory';
import {
  WEAPON_VOICES, evolutionIdOf, evolutionTheme, hasWeaponVoice, recipeIdOf, riffNotes,
  stingOf, themeSignature, voiceSignature, weaponIdOf, weaponVoice,
} from '@/audio/voices';
import { WEAPON_EVOLUTIONS, evolutionsForWeapon } from '@/adventure/data/evolutions';
import { ownerOfEvent } from '@/adventure/data/weaponGuide';
import { BIOMES } from '@/adventure/data/biomes';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { createMaxedSave } from '@/adventure/progress';
import type { RunEvent, RunEventType } from '@/adventure/types';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import {
  __setHapticsModuleForTests, selectionHaptic, triggerHaptic, triggerHurtHaptic,
  triggerImpactHaptic, triggerKoHaptic, triggerParryHaptic, triggerStarStampHaptic,
} from '@/utils/haptics';
import { HapticsStorage } from '@/utils/hapticsStorage';
import { MusicStorage, SettingsStorage, SoundStorage, storage } from '@/utils/storage';
import { playSet, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';
import { createInspectableAudioContext, makeMockHaptics, makeMood, withAudioCtx } from './testUtils/audioFxTestHarness';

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

  it('shade walks the list and stops at the ends', () => {
    expect([shade('ionian', 1), shade('ionian', -1), shade('lydian', -3), shade('dorian', 5), isMinor('dorian'), isMinor('mixolydian')])
      .toEqual(['mixolydian', 'lydian', 'lydian', 'aeolian', true, false]);
  });

  it('degrees wrap by octaves in both directions', () => {
    expect([
      degreeToSemis('ionian', 0), degreeToSemis('ionian', 7), degreeToSemis('ionian', 9),
      degreeToSemis('ionian', -1), degreeToSemis('aeolian', 2), degreeToMidi('ionian', 0, 0, 4),
    ]).toEqual([0, 12, 16, -1, 3, 60]);
    expect(midiToFreq(69)).toBeCloseTo(440);
  });

  it('no chord of any loop is diminished: every root has a perfect fifth above it in its mode', () => {
    for (const mode of BRIGHTNESS) {
      expect([PROGRESSIONS[mode].length, chordRoot(mode, 0), chordRoot(mode, 4)]).toEqual([4, 0, chordRoot(mode, 0)]);
      for (let bar = 0; bar < 4; bar++) {
        const root = chordRoot(mode, bar);
        expect({ mode, bar, fifth: degreeToSemis(mode, root + 4) - degreeToSemis(mode, root) }).toEqual({ mode, bar, fifth: 7 });
      }
    }
  });

  it('the tune is written in notes the theory can read', () => {
    for (const tok of [...INTRO_PICKUP, ...THEME, ...THEME_B, ...THEME_BATTLE_B]) {
      if (tok !== '-' && tok !== '.') expect({ tok, parsed: parseNote(tok) !== null }).toEqual({ tok, parsed: true });
    }
    expect([INTRO_PICKUP.length, THEME.length, THEME_B.length, THEME_BATTLE_B.length]).toEqual([16, 128, 128, 128]);
    expect(parseNote('E5')).toEqual({ degree: 2, octave: 5 });
  });

  it('the streak ladder only ever climbs, and has no half-step in it', () => {
    for (const mode of BRIGHTNESS) {
      let last = -Infinity;
      for (let rung = 0; rung <= LADDER_TOP + 8; rung++) {
        const semis = degreeToSemis(mode, ladderDegree(mode, rung));
        expect(semis).toBeGreaterThan(last);
        if (last !== -Infinity) expect(semis - last).toBeGreaterThanOrEqual(2);
        last = semis;
      }
    }
    expect([ladderRung(1), ladderRung(4), ladderRung(99), ladderRung(0)]).toEqual([0, 3, LADDER_TOP, 0]);
  });

  it('a strum is the chord: root, third, fifth, octave', () => { expect(strum(3)).toEqual([3, 5, 7, 10]); });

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
  const armory = createMaxedSave().armory;
  it('every Armory weapon has a hand-written voice', () => {
    expect(armory.length).toBeGreaterThanOrEqual(69);
    for (const id of armory) expect({ id, voiced: hasWeaponVoice(id) }).toEqual({ id, voiced: true });
  });

  it('every voice belongs to a real weapon', () => {
    for (const id of Object.keys(WEAPON_VOICES)) expect({ id, real: getArmoryWeapon(id) !== undefined }).toEqual({ id, real: true });
  });

  it('every riff is one bar of notes, holds and rests that starts with a sound somewhere', () => {
    for (const [id, v] of Object.entries(WEAPON_VOICES)) {
      expect({ id, ok: /^[0-9.-]{16}$/.test(v.riff) && v.riff[0] !== '-' && riffNotes(v.riff).length > 0 }).toEqual({ id, ok: true });
      expect(Boolean(INSTRUMENTS[v.inst]) && v.octave >= 2 && v.octave <= 6 && Math.abs(v.pan) > 0.2 && v.why.length > 10).toBe(true);
      if (v.beat) expect(/^[xo.]{16}$/.test(v.beat) && Boolean(v.drum) && (!v.beat.includes('o') || Boolean(v.drum2))).toBe(true);
    }
  });

  it('no two weapons sound the same', () => {
    const seen = new Map<string, string>();
    for (const [id, v] of Object.entries(WEAPON_VOICES)) {
      const sig = voiceSignature(v);
      expect({ id, sameAs: seen.get(sig) }).toEqual({ id, sameAs: undefined });
      seen.set(sig, id);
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

  it('a weapon nobody wrote a voice for still gets a stable one', () => {
    const a = weaponVoice('some-future-weapon');
    expect(a === weaponVoice('some-future-weapon') && /^[0-9.-]{16}$/.test(a.riff) && riffNotes(a.riff).length > 0).toBe(true);
    expect(voiceSignature(a)).not.toBe(voiceSignature(weaponVoice('another-future-weapon')));
  });

  it('reads the weapon or evolution id out of a rule or anchor key', () => {
    expect([
      weaponIdOf('w2:war-drum#0'), weaponIdOf('w:pinata'), weaponIdOf('weapon:blast-powder'),
      weaponIdOf('evo:blast-powder:cluster-charge#0'), weaponIdOf('node:tabby-purr#0'),
      evolutionIdOf('evo:blast-powder:cluster-charge#0'), recipeIdOf('evo:blast-powder:cluster-charge#0'),
      recipeIdOf('evo:phoenix-pyre#1'), recipeIdOf('w2:war-drum#0'),
    ]).toEqual(['war-drum', 'pinata', 'blast-powder', null, null, 'blast-powder:cluster-charge', 'blast-powder:cluster-charge', 'phoenix-pyre', null]);
  });

  it('events with no rule behind them find the held weapon that caused them', () => {
    const held = ['mending-charm', 'blast-powder', 'magnet', 'greedy-chest'];
    expect([
      ownerOfEvent('blast', undefined, held), ownerOfEvent('heal', undefined, held), ownerOfEvent('rule', 'Magnet!', held),
      ownerOfEvent('rule', 'Greedy Chest!', held), ownerOfEvent('laser', undefined, held), ownerOfEvent('rule', 'Something else', held),
    ]).toEqual(['blast-powder', 'mending-charm', 'magnet', 'greedy-chest', null, null]);
  });
});

describe('evolution themes', () => {
  it('every one of the 180 per-weapon evolutions has a theme anchored to its owning weapon voice', () => {
    expect([WEAPON_EVOLUTIONS.length, EVOLUTION_IDS.length]).toEqual([207, 207]);
    for (const evo of WEAPON_EVOLUTIONS) {
      const t = themeOf(evo.id);
      expect([t.weaponId, t.variantIndex, t.weapons, hasWeaponVoice(t.weaponId), t.insts[0] !== t.insts[1]])
        .toEqual([evo.weaponId, evo.slotIndex, [evo.weaponId], true, true]);
      const last = t.fanfare[t.fanfare.length - 1];
      expect(t.fanfare.length >= 5 && t.lift >= 2 && t.lift <= 7 && t.brighten >= 1 && last >= 7 && last === Math.max(...t.fanfare)).toBe(true);
    }
    for (const weaponId of createMaxedSave().armory) {
      const variants = evolutionsForWeapon(weaponId);
      expect([variants.length, new Set(variants.map(v => themeOf(v.id).groove)).size, new Set(variants.map(v => themeOf(v.id).insts[1])).size]).toEqual([3, 3, 3]);
    }
  });

  it('no two evolutions across all 192 share the same theme signature', () => {
    const seen = new Map<string, string>();
    for (const evo of WEAPON_EVOLUTIONS) {
      const sig = themeSignature(themeOf(evo.id));
      expect({ id: evo.id, sameAs: seen.get(sig) }).toEqual({ id: evo.id, sameAs: undefined });
      seen.set(sig, evo.id);
    }
  });

  it('a theme is deterministic and an unknown evolution id still gets a valid fallback', () => {
    const evo = WEAPON_EVOLUTIONS[0];
    expect(evolutionTheme(evo.id, evo.weaponId, evo.slotIndex)).toEqual(themeOf(evo.id));
    expect(themeOf('not-a-recipe').fanfare.length).toBeGreaterThanOrEqual(5);
  });
});

describe('the director', () => {
  afterEach(() => { resetAudioConfigForTests(); });

  it('every world and every arrangement has a home key and mode', () => {
    for (const name of Object.keys(ARRANGEMENTS)) expect([Boolean(worldTone(name).mode), worldTone(name).key]).toEqual([true, worldTone('map').key]);
    for (const b of Object.values(BIOMES)) expect({ music: b.music, known: b.music in ARRANGEMENTS }).toEqual({ music: b.music, known: true });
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

  it('a streak speeds the band up, up to a cap', () => {
    expect(dir({ combo: 3 }).tempo).toBeGreaterThan(dir({ combo: 1 }).tempo);
    expect(dir({ combo: 50 }).tempo).toBeCloseTo(1 + DIRECTOR.comboTempoCap);
    expect(dir({ combo: 50, timeLeft: 3, hotStreak: true, evolutions: ['x'] }).tempo).toBeLessThanOrEqual(DIRECTOR.maxTempo);
  });

  it('the band thins out gradually when the player has not made a Set, flooring lead at 0.35 and filter at 9500 Hz ([AU-18])', () => {
    const atIdle = (idleMs: number) => dir({ foeHp: 0.6, idleMs, weapons: ['magnet', 'rust'] });
    const [active, early, thin, midFade, quiet] = [
      atIdle(0), atIdle(DIRECTOR.idleStartMs + 2000), atIdle(DIRECTOR.idleThinMs),
      atIdle((DIRECTOR.idleThinMs + DIRECTOR.idleQuietMs) / 2), atIdle(DIRECTOR.idleQuietMs),
    ];
    expect(quiet.intensity < midFade.intensity && midFade.intensity < thin.intensity && thin.intensity < early.intensity && early.intensity < active.intensity).toBe(true);
    expect(midFade.leadGain > DIRECTOR.idleLeadFloor && midFade.leadGain < thin.leadGain && midFade.filterHz < active.filterHz && quiet.level < active.level).toBe(true);
    expect([quiet.leadGain, quiet.filterHz, active.lead, thin.lead, quiet.lead, quiet.spotlights])
      .toEqual([DIRECTOR.idleLeadFloor, DIRECTOR.idleFilterFloorHz, true, true, true, 1]);
  });

  it('an evolution lifts the key by its theme, brightens the mode and drives the drums', () => {
    AudioConfigStore.setActiveSong('classic');
    const theme = () => ({ lift: 4, brighten: 1 });
    const [before, during, two] = [dir({ foeHp: 0.6 }, theme), dir({ foeHp: 0.6, evolutions: ['a'], evolutionEndsMs: 20000 }, theme), dir({ foeHp: 0.6, evolutions: ['a', 'b'], evolutionEndsMs: 20000 }, theme)];
    expect([before.lift, during.lift, two.lift, during.mode, during.drums, during.evolutionFading, during.tempo > before.tempo]).toEqual([0, 4, 5, 'lydian', 3, false, true]);
    expect(dir({ evolutions: ['a'], evolutionEndsMs: 3000 }).evolutionFading).toBe(true);
    expect(BRIGHTNESS.indexOf(dir({ hearts: 1, evolutions: ['a'], evolutionEndsMs: 20000 }).mode)).toBeLessThan(BRIGHTNESS.indexOf(dir({ hearts: 1 }).mode));
  });

  it('each wave is a semitone higher, up to two', () => {
    AudioConfigStore.setActiveSong('classic');
    expect([dir({ wave: 1, waves: 4 }).lift, dir({ wave: 3, waves: 4 }).lift]).toEqual([1, 2]);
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

describe('fight events → sounds', () => {
  const ev = (type: RunEventType, amount?: number, text?: string, source?: string): RunEvent => ({ id: 1, type, amount, text, source });
  const names = (sounds: FightSound[]) => sounds.map(s => (s.kind === 'cue' ? s.name : s.kind === 'sting' ? `sting:${s.weapon}` : `payout:${s.tier}`));

  it('every event has a row, catalyst_spawn is removed, and every row names a real cue', () => {
    for (const cue of Object.values(EVENT_CUE)) if (cue) expect(CUE_NAMES).toContain(cue);
    expect([Object.keys(EVENT_CUE).length, 'dimension_up' in EVENT_CUE, 'catalyst_spawn' in EVENT_CUE]).toEqual([124, true, false]);
    expect(EVENT_CUE).toMatchObject({
      card_revealed: 'cardReveal', evo_counter: null, monkey_crown: 'ricochet', last_stand: 'bigHit', evolution_ascend: 'evoCharge',
      shield_gained: 'shield', shield_blocked: 'shield', evo_almost: 'evoAlmost', evo_progress: 'evoProgress',
      evo_charge: 'evoCharge', holo_spawn: 'twinkle', marked: 'armed',
    });
    for (const evType of [
      'parry_skipped', 'board_wipe', 'wipe_cancelled', 'shrink', 'slot_empower', 'slot_drain',
      'sticky_applied', 'sticky_stripped', 'links_snapped', 'holo_drained', 'coins_spent', 'shading_on', 'shading_quenched', 'evo_ended_early',
    ] as const) expect(evType in EVENT_CUE).toBe(true);
  });

  it('rate-limits Tier C evo_progress to max 1 per Set, mutes it on evo_almost/evolution_start, and avoids stray weapon stings', () => {
    const multiTick = soundsFor(
      [ev('hit', 12), ev('evo_progress', 0.33, '1/3', 'weapon:blast-powder'), ev('evo_progress', 0.66, '2/3', 'weapon:war-drum'), ev('evo_progress', 0.5, '2/4', 'weapon:flint-spark')],
      { weapons: ['blast-powder', 'war-drum', 'flint-spark'], combo: 2 }
    );
    expect(names(multiTick)).toEqual(['payout:1', 'evoProgress']);
    expect(multiTick[1]).toMatchObject({ kind: 'cue', name: 'evoProgress', amount: 0.66 });
    expect(names(soundsFor([ev('hit', 12), ev('evo_progress', 0.5, '1/2', 'weapon:blast-powder'), ev('evo_almost', undefined, '1 LEFT!', 'weapon:war-drum')], { weapons: ['blast-powder', 'war-drum'], combo: 2 }))).toEqual(['payout:1', 'evoAlmost']);
    expect(soundsFor([ev('evolution_start', undefined, WEAPON_EVOLUTIONS[0].id, 'weapon:blast-powder'), ev('evo_progress', 0.5, '1/2', 'weapon:war-drum'), ev('evolution_end', undefined, WEAPON_EVOLUTIONS[0].name, 'weapon:blast-powder')], { weapons: ['blast-powder', 'war-drum'], combo: 2 })).toEqual([]);
    expect(names(soundsFor([ev('evo_charge', 1, 'Charge!', 'w0:catalyst-prism#0')], { weapons: ['catalyst-prism'], combo: 1 }))).toEqual(['evoCharge', 'sting:catalyst-prism']);
  });

  it("a Set's own hit is the payout, sized by everything the move dealt", () => {
    expect(names(soundsFor([ev('hit', 3)], { weapons: [], combo: 1 }))).toEqual(['payout:0']);
    expect(names(soundsFor([ev('hit', 6), ev('blast', 5)], { weapons: [], combo: 2 }))).toEqual(['payout:1', 'blast']);
    expect([hitSize(HIT_SIZES[0] - 1), hitSize(HIT_SIZES[1]), hitSize(HIT_SIZES[2] + 100)]).toEqual([0, 2, 3]);
    expect(soundsFor([ev('hit', 60)], { weapons: [], combo: 7 })[0]).toEqual({ kind: 'payout', combo: 7, tier: 3, rainbow: false });
  });

  it('a Rainbow Set rings through the payout instead of twice', () => {
    expect(soundsFor([ev('hit', 5), ev('rainbow', 12)], { weapons: [], combo: 1 })).toEqual([{ kind: 'payout', combo: 1, tier: 1, rainbow: true }]);
  });

  it('what a move sets off plays as a chain: each effect one slot later', () => {
    const sounds = soundsFor([ev('hit', 4), ev('coins', 3), ev('blast', 4), ev('heal', 1)], { weapons: [], combo: 1 });
    expect(names(sounds)).toEqual(['payout:0', 'coins', 'blast', 'heal']);
    expect(sounds.filter(s => s.kind === 'cue').map(s => (s.kind === 'cue' ? s.slot : -1))).toEqual([2, 3, 4]);
  });

  it('a weapon speaks for itself: a rule from a weapon plays its sting, once per move', () => {
    const sounds = soundsFor([ev('hit', 4), ev('rule', 3, 'Rally!', 'w1:rally-horn#0'), ev('hit', 3, 'Echo', 'w1:rally-horn#0'), ev('rule', 5, 'Magnet!')], { weapons: ['rally-horn', 'magnet'], combo: 1 });
    expect(names(sounds)).toEqual(['payout:0', 'sting:rally-horn', 'sting:magnet']);
  });

  it('a blast with Blast Powder held is the boom and then the weapon', () => {
    expect(names(soundsFor([ev('hit', 4), ev('blast', 6)], { weapons: ['blast-powder'], combo: 1 }))).toEqual(['payout:1', 'blast', 'sting:blast-powder']);
  });

  it('a long chain ends on the cash register, and a huge one is capped', () => {
    const mk = (n: number) => [ev('hit', 4), ...Array.from({ length: n }, (_, i) => ev('rule', 1, `Thing ${i}`))];
    expect(names(soundsFor(mk(JACKPOT_CHAIN), { weapons: [], combo: 1 })).pop()).toBe('register');
    expect(names(soundsFor(mk(JACKPOT_CHAIN - 1), { weapons: [], combo: 1 }))).not.toContain('register');
    expect(soundsFor(mk(40), { weapons: [], combo: 1 }).length).toBeLessThanOrEqual(MAX_CHAIN + 1);
  });

  it('a trick weapon going wrong sounds sour, not like a win, and its weapon stays quiet', () => {
    const held = ['tightrope', 'glass-sword', 'rust'];
    expect(names(soundsFor([ev('hit', 2), ev('rule', 0.5, 'Off the rope')], { weapons: held, combo: 1 }))).toEqual(['payout:0', 'sour']);
    expect(names(soundsFor([ev('rule', undefined, 'Glass Sword shattered (too slow)')], { weapons: held, combo: 0 }))).toEqual(['sour']);
    expect(names(soundsFor([ev('hit', 2), ev('rule', -3, 'Rust')], { weapons: held, combo: 1 }))).toEqual(['payout:0', 'sour']);
    expect(names(soundsFor([ev('hit', 2), ev('rule', 4, 'Tightrope')], { weapons: held, combo: 1 }))).toEqual(['payout:0', 'sting:tightrope']);
  });

  it('things that happen on their own (a foe move, a mistake) sound without a payout', () => {
    expect(names(soundsFor([ev('mistake'), ev('hurt', 1)], { weapons: [], combo: 0 }))).toEqual(['mistake', 'hurt']);
    expect(names(soundsFor([ev('shuffle')], { weapons: [], combo: 0 }))).toEqual(['foeShuffle']);
    expect(soundsFor([ev('combo', 3), ev('evolution_start', undefined, 'x')], { weapons: [], combo: 3 })).toEqual([]);
  });
});

describe('the fight the band hears', () => {
  it('reads the mood from a real fight', () => {
    const s = startFight();
    expect(moodOf(s, { arrangement: 'woods', paused: false, timeTotal: s.timeLeft })).toMatchObject({
      arrangement: 'woods', status: 'playing', foeHp: 1, combo: 0, evolutions: [], alerts: NO_ALERTS, weapons: s.weapons.map(w => w.id),
    });
    const [evoA, evoB] = [WEAPON_EVOLUTIONS[0], WEAPON_EVOLUTIONS[3]];
    const evolved = moodOf({
      ...s,
      weaponEvolutions: [
        { weaponId: evoA.weaponId, evoId: evoA.id, phase: 'charging' as const, progress: 2, target: 3, almostReady: true, activeRemainingMs: 0, durationMs: evoA.durationMs, cooldownRemainingMs: 0, triggersCount: 0 },
        { weaponId: evoB.weaponId, evoId: evoB.id, phase: 'active' as const, progress: 0, target: 3, almostReady: false, activeRemainingMs: 4200, durationMs: evoB.durationMs, cooldownRemainingMs: 0, triggersCount: 1 },
      ],
    }, { arrangement: 'woods', paused: false, timeTotal: s.timeLeft });
    expect([evolved.evolutions, evolved.evolutionEndsMs]).toEqual([[evoB.id], 4200]);
  });

  it('a Set raises the combo, lowers the foe and resets the idle clock', () => {
    let s = tick({ ...startFight(), foeHp: 200_000, foeMaxHp: 200_000 }, 6000);
    const before = moodOf(s, { arrangement: 'meadow', paused: false, timeTotal: s.timeLeft });
    s = playSet(s);
    const after = moodOf(s, { arrangement: 'meadow', paused: false, timeTotal: s.timeLeft });
    expect(before.idleMs > 4000 && after.idleMs < before.idleMs && after.combo > before.combo && after.foeHp < before.foeHp).toBe(true);
  });

  it('events carry the rule that caused them, so the band can name the weapon', () => {
    let s = withWeapons({ ...startFight(), foeHp: 500_000, foeMaxHp: 500_000 }, getArmoryWeapon('war-drum')!);
    for (let i = 0; i < 6; i++) s = playSet(s);
    const sourced = s.events.filter(e => e.source);
    expect(sourced.length > 0 && sourced.every(e => typeof e.source === 'string')).toBe(true);
  });

  it('hears what is on the board', () => {
    const s = startFight();
    const board = s.board.map((c, i) =>
      i === 0 ? { ...c, cursedUntil: s.elapsedMs + 5000, locked: true } : i === 1 ? { ...c, fuseHot: true, fuseAt: s.elapsedMs + 2000 } : i === 2 ? { ...c, thornAt: s.elapsedMs + 3000 } : c
    );
    expect(alertsOf({ ...s, board })).toMatchObject({ cursed: 1, fuseHot: 1, thornSoon: true, potatoSoon: false });
    expect(alertsOf({ ...s, board: s.board.map((c, i) => (i === 0 ? { ...c, thornAt: s.elapsedMs + 60000 } : c)) }).thornSoon).toBe(false);
  });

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

describe('[AU-01] AAC .m4a sound assets (zero .ogg remaining)', () => {
  const walkFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(ent => {
    const full = path.join(dir, ent.name);
    return ent.isDirectory() ? walkFiles(full) : [full];
  });

  it('contains zero .ogg or uncompressed .wav files anywhere under assets/sounds/', () => {
    const all = walkFiles(path.resolve(__dirname, '..', 'assets', 'sounds'));
    expect(all.filter(f => /\.(ogg|wav)$/i.test(f))).toEqual([]);
    const m4as = all.filter(f => f.toLowerCase().endsWith('.m4a'));
    expect(m4as.length).toBeGreaterThanOrEqual(26);
    for (const file of m4as) expect(fs.statSync(file).size).toBeGreaterThan(100);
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

  it('keeps all melodic/ladder notes <= 2,600 Hz and all FM modulators < 0.42 * sampleRate across combo 1..20 & all worlds', () => {
    AudioConfigStore.setActiveSong('classic');
    try {
      for (const sampleRate of [44100, 22050]) {
        withAudioCtx({ sampleRate, initialTime: 0 }, mock => {
          const variantEvos = [0, 1, 2].map(slot => WEAPON_EVOLUTIONS.find(e => e.slotIndex === slot)!);
          for (const [idx, arrangement] of Object.keys(ARRANGEMENTS).entries()) {
            band.renderScript(3, [{ at: 0, mood: mood({ arrangement, foeHp: 0.1, combo: 15, evolutions: [variantEvos[idx % 3].id], evolutionEndsMs: 20000, weapons: ['snowball', 'glass-sword', 'fortunes-favor', 'cascade-core'] }) }], 0.05);
          }
          for (let combo = 1; combo <= 20; combo++) band.payout({ combo, tier: 3, rainbow: combo === 20 });
          band.cue('coins', { amount: 12, slot: 8 });
          band.cue('ding', { slot: 12 });
          band.cue('star', { amount: 3 });
          band.cue('evoProgress', { amount: 0.9 });
          for (const c of ['killCamShatter', 'keyFound', 'friendRescued', 'boonGain', 'catalyst', 'evoAlmost', 'evoCharge', 'evoEnd'] as const) band.cue(c);

          expect(mock.oscs.filter(o => !o.targetIsParam).length).toBeGreaterThan(100);
          for (const m of mock.oscs.filter(o => o.targetIsParam && o.freq > 20)) expect(m.freq).toBeLessThan(sampleRate * 0.42);

          const [playSpy, toneSpy] = [jest.spyOn(chip, 'play'), jest.spyOn(chip, 'tone')];
          try {
            band.renderScript(2, [{ at: 0, mood: mood({ arrangement: 'peaks', foeHp: 0.1, combo: 15 }) }], 0.05);
            for (let combo = 1; combo <= 20; combo++) band.payout({ combo, tier: 3, rainbow: true });
            for (const [, opts] of playSpy.mock.calls) expect(opts.freq).toBeLessThanOrEqual(2600);
            for (const [opts] of toneSpy.mock.calls) expect(opts.freq).toBeLessThanOrEqual(2600);
          } finally { playSpy.mockRestore(); toneSpy.mockRestore(); }
        });
      }
    } finally { resetAudioConfigForTests(); }
  });

  it('enforces the 4,200 Hz emergency clamp, retunes sleigh <= 4,200 Hz, and skips high-frequency FM modulators', () => {
    withAudioCtx({ sampleRate: 44100, initialTime: 0 }, mock => {
      DRUMS.sleigh(0, 1, 'sfx');
      expect(mock.oscs.map(o => o.freq)).toEqual([3100, 3650, 4100]);
      expect(mock.oscs.every(o => o.freq <= MAX_OSC_FREQ_HZ)).toBe(true);
      mock.oscs.length = 0;
      chip.play(INSTRUMENTS.glock, { freq: 9000, at: 0, dur: 0.2, bus: 'sfx' });
      expect([mock.oscs.some(o => o.freq === MAX_OSC_FREQ_HZ), mock.oscs.filter(o => o.targetIsParam).length]).toEqual([true, 0]);
    });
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

  it('[AU-04] wires 4-tier SFX priority bus (S/A/B/C), SFX-to-SFX ducking, <=18 MEGA+Rainbow voices, and priority voice-stealing', () => {
    withAudioCtx({ sampleRate: 44100 }, () => {
      expect(chip.sfxBus?.gain.value).toBeCloseTo(SFX_BUS_GAIN, 4);
      for (const tier of ['S', 'A', 'B', 'C'] as const) expect(chip.sfxTiers[tier]?.gain.value).toBeCloseTo(SFX_TIER_GAINS[tier], 4);
      expect(chip.sfxDuckGain).not.toBeNull();
      for (const name of CUE_NAMES) expect(['S', 'A', 'B', 'C']).toContain(CUE_TIER[name]);
      expect(CUE_TIER).toMatchObject({ evoAlmost: 'A', evoCharge: 'B', boonGain: 'B', catalyst: 'B', evoProgress: 'C', evoEnd: 'C' });
      expect(PAYOUT_TIER_GAIN[0] < PAYOUT_TIER_GAIN[1] && PAYOUT_TIER_GAIN[1] < PAYOUT_TIER_GAIN[2] && PAYOUT_TIER_GAIN[2] < PAYOUT_TIER_GAIN[3]).toBe(true);

      const [duckSpy, duckSfxSpy] = [jest.spyOn(chip, 'duck'), jest.spyOn(chip, 'duckSfx')];
      for (const c of ['parryWarn', 'parry', 'foeStrike', 'blast', 'levelUp'] as const) band.cue(c);
      expect(duckSpy.mock.calls.length >= 5 && duckSfxSpy.mock.calls.length >= 5).toBe(true);
      duckSpy.mockRestore(); duckSfxSpy.mockRestore();

      const beforeMega = chip.voiceCount;
      band.payout({ combo: 12, tier: 3, rainbow: true });
      const megaVoices = chip.voiceCount - beforeMega;
      expect(megaVoices > 6 && megaVoices <= 18).toBe(true);

      const beforeSuppressed = chip.voiceCount;
      band.cue('multSlam', { amount: 3 });
      const suppressedVoices = chip.voiceCount - beforeSuppressed;
      band.atTime(5.0, () => {
        const beforeFull = chip.voiceCount;
        band.cue('multSlam', { amount: 3 });
        expect(suppressedVoices).toBeLessThan(chip.voiceCount - beforeFull);
      });

      withAudioCtx({ sampleRate: 44100 }, () => {
        for (let i = 0; i < MAX_VOICES; i++) chip.play(INSTRUMENTS.kalimba, { freq: 440, at: 1.0 + i * 0.0001, dur: 2.0, bus: 'sfx', tier: 'C', space: 'dry' });
        expect(chip.activeVoices).toBe(MAX_VOICES);
        const beforeS = chip.voiceCount;
        chip.play(INSTRUMENTS.brassStab, { freq: 220, at: 1.05, dur: 0.3, bus: 'sfx', tier: 'S' });
        expect([chip.voiceCount, chip.stolenVoices >= 1]).toEqual([beforeS + 1, true]);
      });
    });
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

  it('[AU-11] & [AU-13] fires all 24 reactive cues immediately (4ms lookahead), preserves fast multStep tallies, and removes premature setMood evolve/reelStop', () => {
    const expectedImmediate: (typeof CUE_NAMES)[number][] = [
      'tap', 'back', 'slowMoDefeat', 'star', 'starSwoosh', 'rankSeal', 'storyClimax', 'keyFound', 'friendRescued',
      'mistake', 'hurt', 'parryWarn', 'parry', 'perfectParry', 'foeStrike', 'hint',
      'multStep', 'multSlam', 'register', 'weaponGet', 'reelSpin', 'reelStop', 'killCamRiser', 'killCamShatter',
    ];
    for (const name of expectedImmediate) expect(IMMEDIATE_CUES.has(name)).toBe(true);
    expect(IMMEDIATE_CUES.size).toBe(24);

    withAudioCtx({ sampleRate: 44100 }, () => {
      const [playSpy, evolveSpy, cueSpy] = [jest.spyOn(chip, 'play'), jest.spyOn(band, 'evolve'), jest.spyOn(band, 'cue')];
      try {
        band.atTime(2.0, () => { band.cue('mistake'); expect(playSpy.mock.calls.length).toBeGreaterThan(0); expect(playSpy.mock.calls[0][1].at).toBeCloseTo(2.004, 3); });
        playSpy.mockClear();
        for (let step = 1; step <= 6; step++) band.atTime(3.0 + step * 0.012, () => { band.cue('multStep', { slot: 0, amount: step }); });
        expect(playSpy.mock.calls.length).toBeGreaterThanOrEqual(6);

        band.setMood(mood());
        band.setMood(mood({ evolutions: [WEAPON_EVOLUTIONS[0].id], status: 'intermission' }));
        expect(evolveSpy).not.toHaveBeenCalled();
        expect(cueSpy).not.toHaveBeenCalledWith('reelStop', expect.anything());

        band.playCutInEvolve(WEAPON_EVOLUTIONS[0].id);
        expect(evolveSpy).toHaveBeenCalledWith(WEAPON_EVOLUTIONS[0].id, { immediate: true, leadMs: 90 });

        cueSpy.mockClear();
        band.playWeaponPickReelStop();
        expect(cueSpy.mock.calls).toEqual([
          ['reelStop', { slot: 0, amount: 0, afterMs: 0 }],
          ['reelStop', { slot: 0, amount: 1, afterMs: 75 }],
          ['reelStop', { slot: 0, amount: 2, afterMs: 150 }],
        ]);
      } finally { playSpy.mockRestore(); evolveSpy.mockRestore(); cueSpy.mockRestore(); }
    });
  });

  it('[AU-16] configures Phone Sim 300-5kHz Mono & Low Vol -12 dB monitor modes, reports live diagnostics & ships audition checklist', () => {
    withAudioCtx({ sampleRate: 44100 }, mock => {
      chip.setMonitorMode('phone');
      expect(chip.monitorMode).toBe('phone');
      expect(mock.filters.some(f => f.type === 'highpass' && f.frequency.value === 300)).toBe(true);
      expect(mock.filters.some(f => f.type === 'lowpass' && f.frequency.value === 5000)).toBe(true);
      chip.setMonitorMode('lowVol');
      expect(chip.monitorMode).toBe('lowVol');
      chip.setMonitorMode('flat');
      const diag = chip.getDiagnostics();
      expect([diag.maxVoices, diag.monitorMode, diag.tiers.S.count >= 0]).toEqual([MAX_VOICES, 'flat', true]);
    });
  });

  it('[AU-17] [AU-18] [AU-19] [AU-20] cleans dead songs exports, ships 16-bar A-B + 136 BPM Summit + maxTempo 1.18 + Ionian hook + biome ambience', () => {
    expect(['CHORDS' in songsMod, 'JINGLES' in songsMod, DIRECTOR.maxTempo, ARRANGEMENTS.boss.bpm * DIRECTOR.maxTempo < 175, worldTone('summit').mode])
      .toEqual([false, false, 1.18, true, 'mixolydian']);
    expect(['meadow', 'woods', 'canyon', 'peaks', 'summit', 'boss'].map(k => ARRANGEMENTS[k].bpm)).toEqual([118, 122, 128, 124, 136, 148]);
    for (const k of ['meadow', 'woods', 'canyon', 'peaks', 'summit', 'boss']) expect([ARRANGEMENTS[k].useB, ARRANGEMENTS[k].sectionB]).toEqual([true, 'battle']);

    const summitRun = startFight({ level: testLevel({ id: '5-1', biome: 'summit', isBoss: false }) });
    expect(moodOf(summitRun, { arrangement: 'boss', paused: false, timeTotal: summitRun.timeLeft }).arrangement).toBe('summit');
    for (const bright of ['title', 'camp', 'map', 'meadow', 'canyon', 'peaks', 'summit']) {
      expect([resolveLeadMode(bright, 'mixolydian', false), resolveLeadMode(bright, 'lydian', false), resolveLeadMode(bright, 'dorian', true)]).toEqual(['ionian', 'ionian', 'dorian']);
    }
    expect([resolveLeadMode('woods', 'dorian', false), resolveLeadMode('boss', 'aeolian', false), resolveLeadMode('story', 'aeolian', false)]).toEqual(['dorian', 'aeolian', 'aeolian']);
    expect([
      ARRANGEMENTS.title.bpm, ARRANGEMENTS.story.bpm, ARRANGEMENTS.camp.bpm, restingMix('title').drums, restingMix('story').drums,
      biomeToAmbienceKind('camp'), biomeToAmbienceKind('summit'), biomeToAmbienceKind('woods'), biomeToAmbienceKind('meadow'),
    ]).toEqual([96, 88, 98, 0, 0, 'campfire', 'mountainWind', 'woodlandBreeze', 'meadowAir']);

    withAudioCtx({ sampleRate: 44100 }, () => {
      AudioConfigStore.setActiveSong('classic');
      try {
        const before = chip.voiceCount;
        band.renderPassage([{ arrangement: 'summit', bars: 16 }], 0.05);
        expect(chip.voiceCount - before).toBeGreaterThan(80);
        ambience.setBiome('camp');
        expect([ambience.isPlaying, ambience.activeKind]).toEqual([true, 'campfire']);
        setMusicEnabled(false); expect(ambience.isPlaying).toBe(true);
        __setAppActiveForTests(false); expect(ambience.isPlaying).toBe(false);
        __setAppActiveForTests(true); expect(ambience.isPlaying).toBe(true);
        setSfxEnabled(false); expect(ambience.isPlaying).toBe(false);
      } finally { resetAudioConfigForTests(); }
    });
  });

  it('[AU-21] gates scaled impact, parry, hurt, KO & star-stamp haptics by MMKV HapticsStorage and routes RoundFunPrompt cleanly', async () => {
    jest.useFakeTimers();
    const [origOs, mockHaptics] = [Platform.OS, makeMockHaptics()];
    try {
      Platform.OS = 'ios';
      __setHapticsModuleForTests(mockHaptics);
      expect(HapticsStorage.get()).toBe(true);
      const seen: boolean[] = [];
      const unsub = HapticsStorage.subscribe(v => seen.push(v));

      for (const tier of [0, 1, 2, 3] as const) await triggerImpactHaptic(tier);
      expect(mockHaptics.impactAsync.mock.calls.map(c => c[0])).toEqual(['L', 'M', 'H', 'H']);
      await triggerParryHaptic(false); await triggerParryHaptic(true); await triggerHurtHaptic();
      expect(mockHaptics.impactAsync).toHaveBeenLastCalledWith('M');
      expect(mockHaptics.notificationAsync.mock.calls.map(c => c[0])).toEqual(['S', 'E']);

      mockHaptics.impactAsync.mockClear(); mockHaptics.notificationAsync.mockClear();
      await triggerKoHaptic(true);
      expect(mockHaptics.impactAsync).toHaveBeenCalledWith('H');
      jest.advanceTimersByTime(100);
      expect(mockHaptics.notificationAsync).toHaveBeenCalledWith('S');

      mockHaptics.impactAsync.mockClear(); mockHaptics.notificationAsync.mockClear();
      for (const star of [0, 1, 2] as const) await triggerStarStampHaptic(star);
      jest.advanceTimersByTime(80);
      expect(mockHaptics.impactAsync.mock.calls.map(c => c[0])).toEqual(['M', 'M', 'H']);
      expect(mockHaptics.notificationAsync).toHaveBeenCalledWith('S');

      mockHaptics.impactAsync.mockClear(); mockHaptics.notificationAsync.mockClear(); mockHaptics.selectionAsync.mockClear();
      HapticsStorage.set(false);
      expect([seen, HapticsStorage.get()]).toEqual([[false], false]);
      await triggerHaptic('heavy'); await selectionHaptic(); await triggerImpactHaptic(3);
      await triggerParryHaptic(true); await triggerHurtHaptic(); await triggerKoHaptic(true); await triggerStarStampHaptic(2);
      jest.advanceTimersByTime(200);
      expect([mockHaptics.impactAsync.mock.calls.length, mockHaptics.notificationAsync.mock.calls.length, mockHaptics.selectionAsync.mock.calls.length]).toEqual([0, 0, 0]);
      unsub();

      const promptSrc = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'components', 'RoundFunPrompt.tsx'), 'utf8');
      expect(promptSrc).not.toContain("from 'expo-haptics'");
      expect(promptSrc).toContain("from '@/utils/haptics'");
    } finally { Platform.OS = origOs; jest.useRealTimers(); }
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
      expect(audioSession.type).toBe('playback');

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
