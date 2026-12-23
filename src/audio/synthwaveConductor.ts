/**
 * Adaptive Synthwave Music Conductor driving all 5 TrioEvo soundtracks.
 */
import { chip, foldFreq, type Space } from './chip';
import { getActiveAudioConfig, type MusicLayerKey } from './config';
import type { Mix } from './director';
import { drum, getActiveInstrumentPatch, note } from './instruments';
import { classifyWeaponRole } from './songPacks';
import { themeOf } from './themes';
import { degreeToFreq, degreeToMidi, degreeToSemis, type ModeName } from './theory';
import type { DrumId, InstrumentId, SongId, SongPack, SongSoloVoice, SongWeaponStyle } from './types';
import { activeWeaponVoice, stingOf } from './voices';

export type DuelStatus = 'none' | 'solo' | 'duel-call-a' | 'duel-call-b' | 'duel-trade' | 'duel-climax';

export interface SynthwaveStepContext {
  pack: SongPack; step: number; t: number; sd: number; mix: Mix;
  env: { intensity: number; lead: number; arp: number; counter: number; drums: number };
  slowMo: number; heat: ReadonlyMap<string, number>; soloWeaponId: string | null;
  menuWeapons?: readonly string[];
}

export interface SynthwaveStingContext {
  pack: SongPack; weaponId: string; level: number; t: number; g: number;
  key: number; mode: ModeName; root: number; voicing?: readonly number[];
  gainScale: number; drumEnabled: boolean;
}

export interface SynthwaveConductorSnapshot {
  duelStatus: DuelStatus; lastSoloFreqA: number | null; lastSoloFreqB: number | null;
}

const BASS_STEP: Readonly<Record<string, number>> = { R: 0, '3': 2, '5': 4, '7': 6, '8': 7 };
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

export const parseSoloToken = (ch: string | undefined): number | null => {
  if (!ch || ch === '.' || ch === '-') return null;
  const code = ch.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 101) return 10 + (code - 97);
  if (code >= 65 && code <= 69) return 10 + (code - 65);
  return null;
};

export const synthwaveChordRoot = (pack: SongPack, bar: number): number => {
  const len = pack.chords.length || 16;
  return pack.chords[((bar % len) + len) % len] ?? 0;
};

export const resolveBassOctave = (mode: ModeName, key: number, root: number, baseOct: number): number => {
  let oct = baseOct;
  while (degreeToMidi(mode, key, root, oct) > 47 && oct > 1) oct -= 1;
  while (degreeToMidi(mode, key, root, oct) < 36 && oct < 3) oct += 1;
  return oct;
};

export const resolvePadOctave = (bassOct: number): number => bassOct + 1;

export const conformChordDegree = (
  mode: ModeName, root: number, voicing: readonly number[], deg: number, songId: SongId, preferUp = false
): number => {
  const rootSemis = degreeToSemis(mode, root);
  let hasMaj3 = false; let hasSus4 = false;
  for (let i = 0; i < voicing.length; i++) {
    const rel = ((degreeToSemis(mode, root + voicing[i]) - rootSemis) % 12 + 12) % 12;
    if (rel === 4) hasMaj3 = true;
    else if (rel === 5) hasSus4 = true;
  }
  const isClean = (d: number): boolean => {
    if (songId === 'cloudline-drift' && ((d % 7) + 7) % 7 === 5) return false;
    const rel = ((degreeToSemis(mode, d) - rootSemis) % 12 + 12) % 12;
    return rel !== 1 && !(hasMaj3 && rel === 5) && !(hasSus4 && rel === 4);
  };
  if (isClean(deg)) return deg;
  const rel0 = ((degreeToSemis(mode, deg) - rootSemis) % 12 + 12) % 12;
  const offsets = preferUp ? [1, 2, -1, 3, -2] : rel0 === 4 || rel0 === 5 ? [1, -1, 2, -2, 3] : [-1, 1, 2, -2, 3];
  for (const off of offsets) if (isClean(deg + off)) return deg + off;
  return root;
};

const maxPhraseDegree = (phrase: string): number => {
  let hi = 0;
  for (let i = 0; i < phrase.length; i++) {
    const tok = parseSoloToken(phrase[i]);
    if (tok !== null && tok > hi) hi = tok;
  }
  return hi;
};

const safePhraseOctave = (mode: ModeName, key: number, maxDeg: number, preferredOct: number, maxMidi = 96): number => {
  let oct = preferredOct;
  while (degreeToMidi(mode, key, maxDeg, oct) > maxMidi && oct > 2) oct -= 1;
  return oct;
};

const holdLen = (pattern: string, s16: number, maxStep = 16): number => {
  let len = 1;
  while (s16 + len < maxStep && pattern[s16 + len] === '-') len += 1;
  return len;
};

const countRiffNotes = (riff: string): number => {
  let n = 0;
  for (let i = 0; i < riff.length; i++) if (riff[i] >= '0' && riff[i] <= '9') n += 1;
  return n;
};

export const resolveWeaponInstrument = (weaponInst: InstrumentId, style: SongWeaponStyle): InstrumentId =>
  weaponInst === 'chip' || weaponInst === 'chipSoft' ? style.inst : weaponInst;

interface SynthVoiceOpts {
  vol?: number; pan?: number; space?: Space; lpHz?: number; detuneCents?: number;
  sidechain?: boolean; soft?: boolean; slideFrom?: number; slideDur?: number;
  minVibrato?: number; leanHarmonics?: boolean;
}

const playSynthVoice = (inst: InstrumentId, freq: number, at: number, dur: number, opts: SynthVoiceOpts) => {
  let patch = getActiveInstrumentPatch(inst);
  if (opts.leanHarmonics && (patch.partials || patch.vibrato)) patch = { ...patch, partials: undefined, vibrato: undefined };
  if (opts.minVibrato && (patch.vibrato ?? 0) < opts.minVibrato) patch = { ...patch, vibrato: opts.minVibrato };
  chip.play(patch, {
    freq, at, dur, vol: opts.vol, pan: opts.pan, space: opts.space, lpHz: opts.lpHz,
    detuneCents: opts.detuneCents, sidechain: opts.sidechain, soft: opts.soft,
    slideFrom: opts.slideFrom, slideDur: opts.slideDur,
  });
};

/** Shared combat status & board-alert telemetry layer for SynthwaveConductor. */
export const playSharedCombatAlerts = (
  mix: Mix, st: ReturnType<typeof getActiveAudioConfig>['statuses'],
  bar: number, s16: number, t: number, sd: number, root: number,
  f: (deg: number, oct: number) => number, scale = 1, foldCursed = false
): void => {
  const ag = (l: { enabled: boolean; gain: number }) => (l.enabled && l.gain > 0 ? l.gain * scale : 0);
  const al = mix.alerts;
  let g: number;
  if (mix.heartbeat && (s16 === 0 || s16 === 3 || s16 === 8 || s16 === 11) && (g = ag(st.heartbeat))) {
    drum('thud', t, (s16 % 8 === 0 ? 0.9 : 0.55) * g);
  }
  if (mix.clock === 1 && s16 % 4 === 0 && (g = ag(st.clockTick))) drum(s16 % 8 === 0 ? 'woodblock' : 'woodblockLo', t, 0.7 * g);
  if (mix.clock === 2 && s16 % 2 === 0 && (g = ag(st.clockRace))) drum(s16 % 4 === 0 ? 'woodblock' : 'woodblockLo', t, 0.9 * g);
  if (mix.finisher && (g = ag(st.finisherRoll))) {
    if (s16 === 0) drum('timpani', t, 0.8 * g);
    if (bar % 2 === 1 && s16 >= 8) drum('snare', t, (0.25 + ((s16 - 8) / 8) * 0.55) * g);
  }
  if (al.cursed > 0 && s16 === 0 && (g = ag(st.alerts.cursed))) {
    const rawFreq = f(root, 2) * 1.0595;
    chip.play(getActiveInstrumentPatch('choir'), { freq: foldCursed ? foldFreq(rawFreq, getActiveAudioConfig().buses.foldFreqHz) : rawFreq, at: t, dur: sd * 14, vol: 0.5 * g, soft: true });
  }
  if (al.potatoSoon && s16 % 2 === 0 && (g = ag(st.alerts.potatoSoon))) drum('cowbell', t, 0.45 * g, 'music', 0.5);
  if (al.fuseHot > 0 && s16 % 2 === 0 && (g = ag(st.alerts.fuseHot))) drum('shaker', t, 0.42 * g, 'music', -0.5, true);
  if (al.thornSoon && s16 % 4 === 3 && (g = ag(st.alerts.thornSoon))) drum('rim', t, 0.8 * g, 'music', 0.4);
  if (al.glassLow && (s16 === 6 || s16 === 14) && (g = ag(st.alerts.glassLow))) note('glass', f(7, 5), t, sd * 2, { vol: 0.6 * g, soft: true });
  if (al.bombSoon && s16 % 4 === 0 && (g = ag(st.alerts.bombSoon))) drum('tick', t, g);
};

interface StepFrame {
  pack: SongPack; bar: number; bar16: number; s16: number; t: number; sd: number;
  root: number; voicing: readonly number[]; tuningCents: number;
  mix: Mix; env: SynthwaveStepContext['env']; heat: ReadonlyMap<string, number>;
  soloWeaponId: string | null; menuWeapons?: readonly string[];
  phase: Mix['battlePhase']; sectionB: boolean; bassOct: number; padOct: number;
  stageFilterHz: number; songGain: number; soloActive: boolean; inZeroGAirPocket: boolean;
  cfg: ReturnType<typeof getActiveAudioConfig>;
  f: (deg: number, oct: number) => number;
  oct: (deg: number, preferred: number, maxMidi?: number) => number;
  lg: (k: MusicLayerKey) => number;
  conform: (deg: number, preferUp?: boolean) => number;
  voice: (inst: InstrumentId, deg: number, oct: number, dur: number, opts?: Omit<SynthVoiceOpts, 'detuneCents'>, atOffset?: number) => void;
}

export class SynthwaveConductor {
  duelStatus: DuelStatus = 'none';
  private lastSoloFreqA: number | null = null;
  private lastSoloFreqB: number | null = null;

  reset(): void { this.duelStatus = 'none'; this.lastSoloFreqA = null; this.lastSoloFreqB = null; }
  snapshot(): SynthwaveConductorSnapshot {
    return { duelStatus: this.duelStatus, lastSoloFreqA: this.lastSoloFreqA, lastSoloFreqB: this.lastSoloFreqB };
  }
  restore(snap: SynthwaveConductorSnapshot): void {
    this.duelStatus = snap.duelStatus; this.lastSoloFreqA = snap.lastSoloFreqA; this.lastSoloFreqB = snap.lastSoloFreqB;
  }

  private buildBarHarmonics(pack: SongPack, step: number, mix: Mix, slowMo: number, foldHz: number) {
    const bar = Math.floor(step / 16);
    const bar16 = ((bar % 16) + 16) % 16;
    const mode = pack.meta.mode;
    const rawKey = pack.key + mix.lift;
    const key = rawKey > 7 ? rawKey - 12 : rawKey;
    const root = synthwaveChordRoot(pack, bar16);
    const voicing = pack.voicings[bar16] ?? [0, 2, 4, 6];
    const pitchScale = slowMo < 0.99 ? 0.72 + 0.28 * slowMo : 1;
    const f = (deg: number, oct: number): number => foldFreq(degreeToFreq(mode, key, deg, oct) * pitchScale, foldHz);
    const bassOct = resolveBassOctave(mode, key, root, pack.bassOctave);
    return { bar, bar16, s16: step % 16, mode, key, root, voicing, f, bassOct, padOct: resolvePadOctave(bassOct) };
  }

  playStep(ctx: SynthwaveStepContext): void {
    const { pack, step, t, sd, mix, env, slowMo, heat, soloWeaponId } = ctx;
    const cfg = getActiveAudioConfig();
    const songGain = cfg.soundtrack.songOverrides[pack.meta.id]?.gain ?? 1;
    if (songGain <= 0.001) return;

    const layers = cfg.musicLayers.layers;
    const lg = (k: MusicLayerKey) => (layers[k].enabled && layers[k].gain > 0 ? layers[k].gain : 0);
    const foldHz = cfg.buses.foldFreqHz;
    const { bar, bar16, s16, mode, key, root, voicing, f, bassOct, padOct } = this.buildBarHarmonics(pack, step, mix, slowMo, foldHz);
    const phase = mix.battlePhase;
    const isBattle = phase === 'battle'; const isIntro = phase === 'intro'; const isOverworld = phase === 'overworld';
    const sectionB = isBattle && (bar16 >= 8 || env.intensity >= 0.65);

    const activeEvos = cfg.evolutions.enabled ? mix.evolutions.filter((id) => cfg.evolutions.overrides[id]?.enabled !== false) : [];
    const evoLayerEnabled = activeEvos.length > 0 && lg('evolutionLayer') > 0 && cfg.evolutions.layerGain > 0 && !mix.frozen;
    const inZeroGAirPocket = isBattle && !mix.frozen && pack.transitionStyle === 'zeroGPhaser' && (bar16 === 7 || bar16 === 15) && s16 >= 8;

    const drive = clamp01((env.intensity - 0.3) / 0.7 + (sectionB ? 0.16 : 0) + (mix.combo >= 5 ? 0.14 : 0) + (mix.hotStreak ? 0.1 : 0) + (activeEvos.length > 0 ? 0.24 : 0));
    const baseFilterHz = isOverworld ? pack.filterHz.overworld : isIntro ? pack.filterHz.intro + (bar % 4) * 35 : pack.filterHz.battle + (pack.filterHz.overdrive - pack.filterHz.battle) * drive;
    const stageFilterHz = mix.frozen ? Math.min(baseFilterHz, 1200) : mix.lounge ? Math.min(baseFilterHz, 1800) : baseFilterHz;

    const fr: StepFrame = {
      pack, bar, bar16, s16, t, sd, root, voicing, tuningCents: pack.tuningCents,
      mix, env, heat, soloWeaponId, menuWeapons: ctx.menuWeapons,
      phase, sectionB, bassOct, padOct, stageFilterHz, songGain, soloActive: evoLayerEnabled, inZeroGAirPocket, cfg, f, lg,
      oct: (deg, preferred, maxMidi = 96) => safePhraseOctave(mode, key, deg, preferred, maxMidi),
      conform: (deg, preferUp = false) => conformChordDegree(mode, root, voicing, deg, pack.meta.id, preferUp),
      voice: (inst, deg, oct, dur, opts = {}, atOffset = 0) =>
        playSynthVoice(inst, f(deg, oct), t + atOffset, dur, { detuneCents: pack.tuningCents, ...opts }),
    };

    // 1. Drums & sidechain
    const drumG = lg('drums');
    if (drumG > 0 && !mix.frozen && !(mix.drums === 0 && mix.filterHz <= 800)) this.playDrums(fr, drumG * songGain);

    const scMakeup = isBattle ? 1 + pack.sidechainDepth * 0.28 : isIntro ? 1 + pack.sidechainDepth * 0.1 : 1;
    const barSign = bar16 % 2 === 0 ? 1 : -1;

    // 2. Pads, chorus swell & boons
    const padG = lg('pad');
    if (padG > 0 && s16 === 0) {
      const owBreath = isOverworld ? 0.92 + 0.14 * (0.5 - 0.5 * Math.cos((bar16 / 8) * Math.PI)) : 1;
      const padGain = padG * songGain * scMakeup * (isOverworld ? 1.66 : isIntro ? 1.56 : sectionB ? 2.02 : 1.86);
      const padDur = sd * 15.6;
      const tones = voicing.length >= 5 ? [voicing[0], voicing[1], voicing[3], voicing[4]] : voicing.slice(0, 4);
      const padLpHz = isOverworld ? Math.round(pack.filterHz.overworld * owBreath) : stageFilterHz * (sectionB ? 1.0 : 0.9);
      const padPans = [0, -0.48 * barSign, 0.48 * barSign, 0.22 * barSign];
      tones.forEach((tone, i) => playSynthVoice(pack.padInst, f(root + tone, padOct), t, padDur, {
        vol: (i === 0 ? 0.58 : 0.5) * padGain, pan: tones.length <= 1 ? 0 : padPans[i] ?? 0,
        lpHz: padLpHz, detuneCents: pack.tuningCents + (i % 2 === 0 ? -4 : 4), sidechain: true, soft: true, leanHarmonics: i > 0,
      }));
      const chorusGain = padGain * (isOverworld ? 0.44 : isIntro ? 0.52 : sectionB ? 0.62 : 0.54);
      const pillars = isOverworld && voicing.length < 5 ? [voicing[0] ?? 0] : [voicing[0] ?? 0, voicing[2] ?? 4];
      pillars.forEach((p, i) => fr.voice(pack.chorusInst, root + p, padOct, padDur * 0.92, {
        vol: pillars.length === 2 && isOverworld ? chorusGain * 0.78 : chorusGain,
        pan: pillars.length === 1 ? 0 : (i === 0 ? -0.32 : 0.32) * barSign, lpHz: padLpHz * 0.92, sidechain: true, soft: true, leanHarmonics: true,
      }));
      if (mix.boonCount >= 1) {
        const b1 = fr.conform(root + 8, true);
        fr.voice('glass', b1, fr.oct(b1, padOct + 1), padDur * 0.85, { vol: 0.34 * songGain, pan: 0.44 * barSign, space: 'hall', lpHz: Math.min(5200, stageFilterHz * 1.4), sidechain: true, soft: true });
      }
      if (mix.boonCount >= 2) {
        const b2 = fr.conform(root + 10, true);
        fr.voice('celesta', b2, fr.oct(b2, padOct + 1), sd * 8, { vol: 0.3 * songGain, pan: -0.44 * barSign, space: 'hall', sidechain: true, soft: true });
      }
    }
    if (mix.boonCount >= 3 && s16 === 8 && padG > 0 && !mix.frozen) {
      const b3 = fr.conform(root + 14);
      fr.voice('glass', b3, fr.oct(b3, 4), sd * 7.2, { vol: 0.28 * songGain * padG, pan: bar16 % 2 === 0 ? 0.5 : -0.5, space: 'hall', sidechain: true, soft: true });
    }
    if (mix.frozen && cfg.statuses.frozen.enabled && cfg.statuses.frozen.gain > 0 && s16 % 4 === 0) {
      note('glass', f(fr.conform(root + [0, 4, 7, 9][(s16 / 4) % 4]), fr.oct(root + 9, 5)), t, sd * 4, {
        vol: 0.65 * cfg.statuses.frozen.gain * songGain, detuneCents: pack.tuningCents, soft: true,
      });
    }

    // 3. Synth bass & mono sub cushion
    if (!mix.frozen && !inZeroGAirPocket) {
      const bassPat = isOverworld ? pack.bassPatterns.overworld : isIntro ? pack.bassPatterns.intro : sectionB ? pack.bassPatterns.battleB : pack.bassPatterns.battleA;
      const bTok = bassPat[s16];
      if (bTok && bTok !== '.' && bTok !== '-') {
        const len = holdLen(bassPat, s16);
        const isOwTurn = isOverworld && (bar16 === 7 || bar16 === 15) && s16 === 12;
        const isOwTail = isOverworld && bar16 % 4 === 3 && s16 === 12;
        const rawOff = isOwTail ? (bar16 === 3 || bar16 === 11 ? (voicing[1] ?? 2) : (voicing[2] ?? 4)) : (BASS_STEP[bTok] ?? 0);
        const deg = !isOwTail && (bTok === 'R' || bTok === '8') ? root + rawOff : fr.conform(root + rawOff);
        const bassFreq = f(deg, bassOct);
        const bassG = lg('bass');
        if (bassG > 0) {
          const owContour = isOwTurn ? 0.76 : isOverworld && s16 === 12 ? 0.88 : 1;
          playSynthVoice(sectionB ? pack.bassInstB : pack.bassInstA, bassFreq, t, sd * len * (isOwTurn ? 0.74 : 0.88), {
            vol: bassG * songGain * (isOverworld ? 1.02 * owContour : scMakeup * (isIntro ? 1.12 : sectionB ? 1.64 : 1.5)),
            lpHz: isOverworld ? Math.min(640, pack.filterHz.overworld * 0.72) : isIntro ? Math.min(920, stageFilterHz * 0.78) : stageFilterHz * (sectionB ? 1.0 : 0.88),
            detuneCents: pack.tuningCents, sidechain: !isOverworld, soft: isOverworld || isIntro,
          });
        }
        const subG = lg('subBass');
        if (bTok === 'R' && subG > 0) {
          note('sub', foldFreq(bassFreq > 92 ? bassFreq / 2 : bassFreq, foldHz), t, sd * Math.min(len + 0.5, isOverworld ? 3 : 4), {
            vol: subG * songGain * (isOverworld ? 0.42 : isIntro ? 0.5 : sectionB ? 0.76 : 0.72), sidechain: isBattle, soft: true,
          });
        }
      }
    }

    // 4. Intro shimmer & battle arpeggio
    const arpG = lg('arp');
    if (!mix.frozen && arpG > 0 && !inZeroGAirPocket) {
      const arpScale = arpG * songGain * scMakeup * (evoLayerEnabled ? 0.74 : 1);
      if (isIntro && (s16 === 6 || s16 === 14)) {
        fr.voice(pack.arpInst, fr.conform(root + voicing[(s16 === 6 ? 1 : 2) % voicing.length]), fr.oct(root + (voicing[voicing.length - 1] ?? 8), 4), sd * 1.35, {
          vol: 0.28 * arpScale, pan: s16 === 6 ? -0.42 : 0.42, space: 'echo', lpHz: stageFilterHz * 0.92, sidechain: true, soft: true,
        });
      } else if (isBattle) {
        const dense = pack.signatureHook === 'cosmicArp' || sectionB || mix.hotStreak || mix.combo >= 3 || env.intensity >= 0.58;
        if (dense || s16 % 2 === 0) {
          const stepIdx = dense ? s16 : s16 / 2;
          const cycle = voicing.length >= 4 ? [voicing[0], voicing[1], voicing[2], voicing[3], voicing[2], voicing[1]] : voicing;
          const driveAmt = dense ? 0.48 * Math.max(0.72, Math.min(1.05, 0.72 + env.arp * 0.3)) : 0.48 * Math.max(0.68, Math.min(1, 0.68 + env.intensity * 0.35));
          fr.voice(pack.arpInst, fr.conform(root + cycle[stepIdx % cycle.length] + (dense && s16 % 8 >= 4 ? 7 : 0)), fr.oct(root + (voicing[3] ?? 6) + (dense ? 7 : 0), 4), sd * (dense ? 0.72 : 1.1), {
            vol: driveAmt * arpScale, pan: stepIdx % 2 === 0 ? -0.54 : 0.54, space: 'echo',
            lpHz: Math.min(6400, stageFilterHz * (dense ? 1.18 : 1.06)), sidechain: true, soft: true,
          });
        }
      }
    }

    // 4B–7. Intro spice, overworld droplets, fills, signature hooks, passives, weapons
    if (isIntro && !mix.frozen) this.playIntroSpice(fr);
    if (isOverworld && !mix.frozen && soloWeaponId === null) this.playOverworldLightNotes(fr);
    if (isBattle && !mix.frozen) {
      if (bar16 === 7 || bar16 === 15) this.playTransitionFill(fr);
      if (!inZeroGAirPocket) this.playSignatureHook(fr, songGain * (evoLayerEnabled ? 0.48 : 0.85));
    }
    if (!mix.frozen && !inZeroGAirPocket && !isOverworld) this.playPassivesAndHotStreak(fr);
    const riffG = lg('weaponRiffs');
    if (!mix.frozen && !inZeroGAirPocket && (!isOverworld || soloWeaponId !== null) && (soloWeaponId !== null || riffG > 0)) {
      this.playWeaponMelody(fr, (soloWeaponId !== null ? Math.max(0.85, layers.weaponRiffs.gain) : riffG) * songGain);
    }

    // 8. 1-Evo solo & 2-Evo stereo dueling solos
    if (!evoLayerEnabled) { this.duelStatus = 'none'; this.lastSoloFreqA = null; this.lastSoloFreqB = null; }
    else this.playEvolutionSolos(fr, activeEvos, lg('evolutionLayer') * cfg.evolutions.layerGain * songGain * 1.42, mix.evolutionFading && s16 % 8 >= 4);

    // 9. Combat telemetry alerts
    playSharedCombatAlerts(mix, cfg.statuses, bar, s16, t, sd, root, f, songGain, true);
  }

  playCatchupPad(ctx: SynthwaveStepContext, remainingSteps: number): void {
    const { pack, step, t, sd, mix, env, slowMo } = ctx;
    if (remainingSteps <= 2) return;
    const cfg = getActiveAudioConfig();
    const songGain = cfg.soundtrack.songOverrides[pack.meta.id]?.gain ?? 1;
    const padLayer = cfg.musicLayers.layers.pad;
    if (songGain <= 0.001 || !padLayer.enabled || padLayer.gain <= 0) return;
    const { bar16, root, voicing, f, padOct } = this.buildBarHarmonics(pack, step, mix, slowMo, cfg.buses.foldFreqHz);
    const phase = mix.battlePhase; const isOverworld = phase === 'overworld';
    const sectionB = phase === 'battle' && (bar16 >= 8 || env.intensity >= 0.65);
    const padLpHz = isOverworld ? pack.filterHz.overworld : phase === 'intro' ? pack.filterHz.intro
      : sectionB ? Math.round((pack.filterHz.battle + pack.filterHz.overdrive) * 0.5) : pack.filterHz.battle;
    const barSign = bar16 % 2 === 0 ? 1 : -1;
    const padGain = padLayer.gain * songGain * (isOverworld ? 1.4 : 1.55);
    const tones = voicing.length >= 5 ? [voicing[0], voicing[1], voicing[3]] : voicing.slice(0, 3);
    tones.forEach((tone, i) => playSynthVoice(pack.padInst, f(root + tone, padOct), t, sd * Math.max(2, remainingSteps - 0.35), {
      vol: (i === 0 ? 0.54 : 0.44) * padGain, pan: [0, -0.42 * barSign, 0.42 * barSign][i] ?? 0,
      lpHz: padLpHz, detuneCents: pack.tuningCents + (i % 2 === 0 ? -4 : 4), sidechain: true, soft: true, leanHarmonics: true,
    }));
  }

  playWeaponSting(ctx: SynthwaveStingContext): void {
    const { pack, weaponId, level, t, g, key, mode, root, gainScale, drumEnabled } = ctx;
    const cfg = getActiveAudioConfig();
    const foldHz = Math.min(2400, cfg.buses.foldFreqHz);
    if ((cfg.soundtrack.songOverrides[pack.meta.id]?.gain ?? 1) <= 0.001 || gainScale <= 0) return;

    const v = activeWeaponVoice(weaponId);
    const style = pack.weaponStyles[classifyWeaponRole(weaponId)];
    const primaryInst = resolveWeaponInstrument(v.inst, style);
    const motif = stingOf(v);
    const lv = Math.max(1, Math.min(4, Math.round(level)));
    const allowBassOctave = v.octave <= 2 && (
      primaryInst === 'sub' || primaryInst === 'brass' || primaryInst === 'retroBrass'
      || primaryInst === 'fmBass' || primaryInst === 'synthBass' || primaryInst === 'fuzzBass'
    );
    const oct = Math.min(5, Math.max(allowBassOctave ? 2 : 3, v.octave));

    const maxStingLp = Math.round(pack.sfxPalette.matchLpHz * 1.15);
    const minStingLp = Math.min(Math.round(maxStingLp * 0.62), Math.round(style.baseLpHz * 1.1));
    const lpHz = Math.round(minStingLp + ((maxStingLp - minStingLp) * (lv - 1)) / 3);

    const calibratedGain = Math.max(0.25, Math.min(2.0, gainScale));
    const artComp = style.articulation === 'staccato' ? 1.18 : style.articulation === 'arp' ? 1.06 : style.articulation === 'stab' ? 1.04 : 0.95;
    const lpComp = Math.min(1.22, Math.max(0.94, Math.pow(2400 / Math.max(1200, lpHz), 0.28)));
    const pPatch = getActiveInstrumentPatch(primaryInst);
    const swapComp = primaryInst !== v.inst
      ? (pPatch.s >= 0.5 && pPatch.vol >= 0.2 && pPatch.osc !== 'pulse' ? 0.6 : pPatch.d >= 0.5 && pPatch.osc !== 'pulse' ? 0.82 : 1.0) : 1;
    const vol = calibratedGain * (oct <= 3 ? 0.96 : 1.02) * artComp * lpComp * (0.94 + (style.vol - 0.86) * 0.45) * swapComp * 1.46;
    const f = (deg: number) => foldFreq(degreeToFreq(mode, key, deg, oct), foldHz);
    const activeVoicing = ctx.voicing?.length ? ctx.voicing : (pack.voicings[pack.chords.indexOf(root)] ?? ([0, 2, 4] as const));
    const voicingPcs = activeVoicing.map((iv) => ((degreeToSemis(mode, root + iv) % 12) + 12) % 12);
    const isStingClean = (d: number): boolean => {
      if (pack.meta.id === 'cloudline-drift' && ((d % 7) + 7) % 7 === 5) return false;
      const pc = ((degreeToSemis(mode, d) % 12) + 12) % 12;
      return voicingPcs.includes(pc) || voicingPcs.every((cp) => { const dist = (pc - cp + 12) % 12; return dist !== 1 && dist !== 11; });
    };
    const safeDeg = (deg: number, preferUp = false): number => {
      if (isStingClean(deg)) return deg;
      for (const off of preferUp ? [1, -1, 2, -2, 3, -3, 4] : [-1, 1, -2, 2, -3, 3, 4]) if (isStingClean(deg + off)) return deg + off;
      return root;
    };

    const steps = lv === 1 ? motif.slice(0, 2) : motif;
    const durScale = style.articulation === 'staccato' ? 2.25 : style.articulation === 'stab' ? 2.6 : 3.2;
    const sn = (inst: InstrumentId, deg: number, at: number, dur: number, sVol: number, pan: number, lp = lpHz) =>
      note(inst, f(deg), at, dur, { vol: sVol * vol, pan, bus: 'sfx', tier: 'B', space: 'sfxRoom', lpHz: lp, detuneCents: pack.tuningCents });

    let prevBaseDeg: number | null = null;
    steps.forEach((step, i) => {
      const at = t + i * g * 0.9;
      let baseDeg = safeDeg(root + step);
      if (i > 0 && prevBaseDeg !== null && step !== steps[i - 1] && baseDeg === prevBaseDeg) {
        const up = step > steps[i - 1];
        const alt = safeDeg(root + step, up);
        baseDeg = alt !== prevBaseDeg ? alt : safeDeg(baseDeg + (up ? 2 : -2), up);
      }
      prevBaseDeg = baseDeg;
      sn(primaryInst, baseDeg, at, g * durScale, 0.64 + (lv - 1) * 0.05, v.pan);
      if (lv === 2 && i === steps.length - 1) sn(primaryInst, safeDeg(baseDeg + 4, true), at, g * durScale * 0.9, 0.34, -v.pan * 0.6);
      if (lv >= 3) sn(style.overdriveInst, safeDeg(baseDeg + (i % 2 === 0 ? 4 : 2), true), at + 0.006, g * durScale * 0.95, lv >= 4 ? 0.38 : 0.32, -v.pan * 0.8, Math.min(maxStingLp, Math.round(lpHz * 1.08)));
      if (lv >= 4 && i === steps.length - 1) sn(style.overdriveInst, safeDeg(baseDeg + 7, true), at + g * 0.35, g * 4.2, 0.36, v.pan * 0.5, maxStingLp);
    });

    const hitDrum: DrumId | undefined = drumEnabled ? (lv >= 3 ? style.accentDrum ?? v.drum : v.drum) : undefined;
    if (!hitDrum) return;
    const heavy = hitDrum === 'taiko' || hitDrum === 'timpani' || hitDrum === 'thud' || hitDrum === 'gatedSnare';
    const swapBright = pack.sfxPalette.matchLpHz <= 3000 && (hitDrum === 'crackle' || hitDrum === 'shaker' || hitDrum === 'tamb' || hitDrum === 'sleigh' || hitDrum === 'chain');
    const drumVol = (lv >= 4 ? 0.72 : lv >= 3 ? 0.62 : 0.64) * calibratedGain * (swapBright ? 0.65 : heavy ? 0.84 : 1.0);
    drum(swapBright ? pack.sfxPalette.tapDrum : hitDrum, t, drumVol, 'sfx', v.pan, false, 'B');
    if (weaponId === 'blast-powder') {
      drum('thud', t, Math.max(0.76, drumVol * 1.45), 'sfx', v.pan, false, 'B');
    }
  }

  // ─── Private Section Conductors ───────────────────────────────────────────

  private playDrums(fr: StepFrame, drumLayerGain: number): void {
    const { pack, phase, sectionB, bar, bar16, s16, t, mix, env, inZeroGAirPocket, cfg } = fr;
    if (phase === 'overworld') {
      const g = drumLayerGain * (mix.arrangement === 'title' || mix.arrangement === 'story' ? 0.72 : 0.86);
      const isTurn = s16 === 12 && (bar16 === 7 || bar16 === 15);
      const kickTok = pack.drumPatterns.overworldKick[s16];
      if (kickTok === 'k' || kickTok === 'K' || kickTok === 'C') {
        drum('synthKick', t, 0.34 * g * (isTurn ? 0.82 : 1), 'music', 0, true);
        chip.sidechainPump(t, pack.sidechainDepth * 0.22, pack.sidechainReleaseSec * 1.15);
      }
      if (cfg.soundtrack.overworldLightSnare) {
        const sn = pack.drumPatterns.overworldLightSnare[s16];
        if (sn === 'b') drum('brushSnare', t, 0.38 * g * (isTurn ? 0.76 : 1), 'music', s16 === 4 ? -0.12 : 0.12, true);
        else if (sn === 'h') drum('hat', t, 0.22 * g * (isTurn ? 0.76 : 1), 'music', 0.2, true);
      }
      return;
    }

    const isIntro = phase === 'intro';
    if (!isIntro && inZeroGAirPocket) return;
    const tok = isIntro ? pack.drumPatterns.intro[s16] : (sectionB ? pack.drumPatterns.battleB : pack.drumPatterns.battleA)[s16];
    const g = drumLayerGain * (isIntro ? 0.8 : Math.max(0.9, Math.min(1.16, 0.9 + Math.min(3, env.drums) * 0.085)));

    if (tok === 'k' || tok === 'K' || tok === 'C') {
      drum('synthKick', t, (isIntro ? 0.5 : 0.7) * g, 'music', isIntro ? 0 : undefined, isIntro);
      chip.sidechainPump(t, pack.sidechainDepth * (isIntro ? 0.36 : sectionB ? 1.08 : 0.95), pack.sidechainReleaseSec * (isIntro ? 1.15 : 1));
    }
    if (tok === 'K' || tok === 'C' || tok === 's') drum('gatedSnare', t, (isIntro ? 0.42 : sectionB ? 0.82 : 0.76) * g, 'music', isIntro ? 0 : undefined, isIntro);
    if (tok === 'C' || tok === 'c') drum('clap', t, (isIntro ? 0.34 : sectionB ? 0.64 : 0.54) * g, 'music', isIntro ? 0.15 : s16 % 8 === 4 ? -0.2 : 0.2, isIntro);
    if (tok === 'b') drum('brushSnare', t, (isIntro ? 0.48 : 0.62) * g, 'music', isIntro ? (s16 === 4 ? -0.1 : 0.1) : 0.1, true);
    if (tok === 'h') drum('hat', t, (isIntro ? 0.32 : sectionB ? 0.76 : 0.64) * g, 'music', s16 % 4 === 2 ? (isIntro ? 0.2 : 0.24) : (isIntro ? -0.16 : -0.14), true);
    if (tok === 'o') drum('openHat', t, (isIntro ? 0.36 : sectionB ? 0.78 : 0.66) * g, 'music', isIntro ? -0.2 : 0.28, true);

    if (!isIntro && s16 === 0 && bar > 0 && (bar16 === 0 || bar16 === 8)) {
      drum('crash', t, (pack.transitionStyle === 'zeroGPhaser' || pack.transitionStyle === 'blipCascade' ? 0.34 : 0.52) * g, 'music', 0, true);
    }
  }

  private playTransitionFill(fr: StepFrame): void {
    const { pack, bar16, s16, t, sd, root, voicing, stageFilterHz, songGain } = fr;
    const drumGain = fr.lg('drums') * songGain;
    const isFinalBar = bar16 === 15;
    switch (pack.transitionStyle) {
      case 'tomAndStutter':
        if (drumGain > 0 && (s16 === 10 || s16 === 12 || s16 === 13)) drum('synthTom', t, (0.68 + (s16 - 10) * 0.08) * drumGain, 'music', (s16 - 11.5) * 0.35);
        if (s16 === 14 || s16 === 15) {
          if (drumGain > 0) { drum('gatedSnare', t, 0.72 * drumGain, 'music', s16 === 14 ? -0.35 : 0.35); if (isFinalBar) drum('clap', t + sd * 0.5, 0.55 * drumGain, 'music', 0); }
          fr.voice(pack.chorusInst, fr.conform(root + (s16 === 14 ? 4 : 7)), 4, sd * 0.48, { vol: 0.44 * songGain, pan: s16 === 14 ? -0.45 : 0.45, lpHz: Math.min(7200, stageFilterHz * 1.4) });
        }
        return;
      case 'blipCascade':
        if (s16 >= 10) {
          const idx = s16 - 10;
          fr.voice(pack.arpInst, fr.conform(root + ([9, 7, 6, 4, 2, 0][idx] ?? 0)), fr.oct(root + 9, 5), sd * 0.85, {
            vol: (0.42 + (isFinalBar ? 0.1 : 0)) * songGain, pan: -0.6 + (idx / 5) * 1.2, space: 'echo', lpHz: Math.min(5400, stageFilterHz * 1.35), soft: true,
          });
        }
        if (drumGain > 0 && isFinalBar && (s16 === 13 || s16 === 15)) drum('brushSnare', t, 0.52 * drumGain, 'music', 0, true);
        return;
      case 'simmonsTom': {
        const start = isFinalBar ? 8 : 11;
        if (drumGain > 0 && s16 >= start) {
          const p = (s16 - start) / Math.max(1, 15 - start);
          drum('synthTom', t, (0.58 + p * 0.36) * drumGain, 'music', -0.65 + p * 1.3);
          if (isFinalBar && s16 === 15) drum('gatedSnare', t, 0.82 * drumGain, 'music');
        }
        return;
      }
      case 'funkTom':
        if (drumGain <= 0) return;
        if (s16 === 11 || s16 === 12 || s16 === 14) drum('synthTom', t, 0.72 * drumGain, 'music', s16 === 11 ? -0.45 : s16 === 12 ? 0 : 0.45);
        if (s16 === 15) { drum('clap', t, 0.78 * drumGain, 'music', 0.2); drum('openHat', t, 0.62 * drumGain, 'music', -0.25); }
        return;
      case 'zeroGPhaser':
        if (s16 === 8) chip.noise({ at: t, dur: sd * 7.8, vol: 0.24 * songGain, filter: 420, sweepTo: 3600, type: 'bandpass', attack: sd * 5.2, bus: 'music', space: 'hall', soft: true });
        if (s16 >= 8) {
          const idx = s16 - 8;
          fr.voice(pack.arpInst, fr.conform(root + ([0, voicing[1] ?? 2, 4, 6, 8, 10, 11, 14][idx] ?? 7)), fr.oct(root + 14, 4), sd * 1.25, {
            vol: (0.36 + idx * 0.03) * songGain, pan: -0.65 + (idx / 7) * 1.3, space: 'echo', lpHz: 1400 + idx * 420, soft: true,
          });
        }
        return;
    }
  }

  private playOverworldLightNotes(fr: StepFrame): void {
    const { pack, bar, bar16, s16, sd, root, voicing, mix, menuWeapons, heat, songGain } = fr;
    if (songGain <= 0.01) return;
    const phraseBar = bar16 % 4; const quarter = Math.floor(bar16 / 4) % 4; const cycle = Math.floor(bar / 16) % 3;
    const slotSteps = phraseBar === 0 ? (quarter === 2 ? [2, 6, 14] : [2, 10])
      : phraseBar === 1 ? (quarter === 1 ? [14] : [6, 14])
      : phraseBar === 2 ? (cycle === 2 ? [2, 14] : [2, 8, 14])
      : (bar16 === 7 || bar16 === 15 || cycle === 1 ? [] : [10]);
    const slotIdx = slotSteps.indexOf(s16);
    if (slotIdx < 0) return;

    const uniqueWeapons = [...new Set(mix.weapons.length > 0 ? mix.weapons : menuWeapons ?? [])];
    let inst: InstrumentId; let preferredOct: number; let motifSteps: readonly number[];
    let baseVol: number; let lpCap: number; let pan: number;

    if (uniqueWeapons.length > 0) {
      const wGain = fr.lg('weaponRiffs');
      if (wGain <= 0) return;
      let chosenId = uniqueWeapons[bar % uniqueWeapons.length]; let bestHeat = 0.1;
      for (const wid of uniqueWeapons) { const h = heat.get(wid) ?? 0; if (h > bestHeat) { bestHeat = h; chosenId = wid; } }
      const wv = activeWeaponVoice(chosenId);
      if (!wv.enabled || !wv.riffEnabled || wv.gain <= 0) return;
      inst = resolveWeaponInstrument(wv.inst, pack.weaponStyles[classifyWeaponRole(chosenId)]);
      preferredOct = Math.max(4, Math.min(5, wv.octave <= 3 ? 4 : wv.octave));
      motifSteps = stingOf(wv);
      baseVol = 0.34 * Math.min(1.15, wv.gain) * Math.min(1.1, wGain) * songGain * (bestHeat > 0.1 ? 1 + Math.min(0.28, bestHeat * 0.32) : 1);
      lpCap = Math.min(1850, Math.round(pack.filterHz.overworld * 2.5));
      pan = (slotIdx % 2 === 0 ? 1 : -1) * Math.max(0.22, Math.min(0.46, Math.abs(wv.pan) * 0.75));
    } else {
      const aGain = fr.lg('arp');
      if (aGain <= 0) return;
      const pal = pack.sfxPalette;
      const songInsts = [...new Set<InstrumentId>([pal.sparkleInst, pal.chordInst, pal.bellInst])];
      inst = songInsts[(Math.floor(bar / 2) + slotIdx) % songInsts.length];
      preferredOct = Math.max(4, Math.min(5, pal.chimeOctave));
      motifSteps = voicing;
      baseVol = 0.3 * Math.min(1.15, aGain * 0.65) * songGain;
      lpCap = Math.min(1900, Math.round(pack.filterHz.overworld * 2.6));
      pan = ((bar16 + slotIdx) % 2 === 0 ? -1 : 1) * 0.38;
    }

    const [v0 = 0, v1 = 2, v2 = 4, v3 = 6, v4 = 8] = voicing;
    const contour = ([[v1, v2, v3], [v2, v4, v1 + 7], [v3, v2, v0 + 7]] as const)[cycle];
    const motifPick = motifSteps[(slotIdx + bar16 + cycle) % Math.max(1, motifSteps.length)] ?? v2;
    const deg = fr.conform(root + (phraseBar === 1 ? contour[(2 - slotIdx + 3) % 3] : slotIdx === 0 ? motifPick : contour[slotIdx % 3]));
    const screenScale = mix.arrangement === 'title' || mix.arrangement === 'story' ? 0.86 : 1;
    fr.voice(inst, deg, fr.oct(deg, preferredOct, 93), sd * (phraseBar === 3 ? 2.6 : slotIdx === 2 ? 2.2 : 1.75), {
      vol: baseVol * screenScale * (slotIdx === 0 ? 1 : 0.86), pan, space: 'echo',
      lpHz: Math.min(2200, Math.round(lpCap * (bar16 === 5 || bar16 === 6 || bar16 === 14 ? 1.14 : 1))), sidechain: false, soft: true, leanHarmonics: true,
    });
  }

  private playIntroSpice(fr: StepFrame): void {
    const { pack, bar16, s16, sd, root, voicing, stageFilterHz, songGain } = fr;
    if (songGain <= 0.01) return;
    const lp115 = Math.min(2200, stageFilterHz * 1.15); const lp120 = Math.min(2200, stageFilterHz * 1.2);
    switch (pack.signatureHook) {
      case 'horrorOrgan':
        if (bar16 % 2 === 1 && s16 === 14) fr.voice('organ', fr.conform(root + (voicing[2] ?? 4)), 4, sd * 1.4, { vol: 0.24 * songGain, pan: 0.38, space: 'hall', lpHz: lp115, sidechain: true, soft: true });
        return;
      case 'starlightBlip':
        if (bar16 % 2 === 1 && s16 === 14) { const raw = root + (voicing[2] ?? 4); fr.voice('celesta', fr.conform(raw), fr.oct(raw, 5), sd * 1.6, { vol: 0.3 * songGain, pan: 0.42, space: 'echo', lpHz: lp120, sidechain: true, soft: true }); }
        return;
      case 'outrunBrass':
        if (bar16 % 4 === 2 && s16 === 0) fr.voice('retroBrass', fr.conform(root), 4, sd * 2.6, { vol: 0.22 * songGain, pan: -0.34, space: 'hall', lpHz: lp115, sidechain: true, soft: true });
        else if (bar16 % 2 === 1 && s16 === 14) fr.voice('cosmicLead', fr.conform(root + 4), 4, sd * 1.1, { vol: 0.2 * songGain, pan: 0.4, space: 'echo', lpHz: Math.min(2400, stageFilterHz * 1.15), soft: true });
        return;
      case 'vocalChop':
        if (bar16 % 2 === 1 && (s16 === 6 || s16 === 14)) fr.voice('funkGuitar', fr.conform(root + (voicing[s16 === 6 ? 1 : 2] ?? 2)), 4, sd * 0.72, { vol: 0.22 * songGain, pan: s16 === 6 ? -0.42 : 0.42, space: 'room', lpHz: lp115, sidechain: true, soft: true });
        return;
      case 'cosmicArp':
        if (bar16 % 2 === 1 && s16 === 10) fr.voice('glass', fr.conform(root + 7), fr.oct(root + 7, 5), sd * 2.0, { vol: 0.22 * songGain, pan: -0.44, space: 'echo', lpHz: lp120, sidechain: true, soft: true });
        return;
    }
  }

  private playSignatureHook(fr: StepFrame, gain: number): void {
    const { pack, bar16, s16, sd, root, voicing, stageFilterHz, sectionB } = fr;
    if (gain <= 0.01) return;
    switch (pack.signatureHook) {
      case 'horrorOrgan':
        if ((bar16 === 3 || bar16 === 11) && (s16 === 0 || s16 === 3 || s16 === 6)) {
          fr.voice('organ', fr.conform(root + (s16 === 0 ? 4 : s16 === 3 ? (voicing[1] ?? 2) : 0)), 4, sd * 1.8, {
            vol: 0.36 * gain, pan: s16 === 3 ? 0.38 : -0.38, lpHz: Math.min(4800, stageFilterHz * 1.15), sidechain: true, soft: true,
          });
        }
        return;
      case 'starlightBlip':
        if ((bar16 === 3 || bar16 === 5 || bar16 === 11) && (s16 === 12 || s16 === 14 || s16 === 15)) {
          fr.voice('celesta', fr.conform(root + (s16 === 12 ? 7 : s16 === 14 ? (voicing[1] ?? 2) + 7 : 11)), fr.oct(root + 11, 5), sd * 1.3, {
            vol: 0.32 * gain, pan: s16 === 14 ? 0.5 : -0.45, space: 'echo', soft: true,
          });
        }
        return;
      case 'outrunBrass':
        if ((bar16 === 0 || bar16 === 8 || bar16 === 12) && s16 === 0) {
          for (const d of [0, 4]) fr.voice('retroBrass', fr.conform(root + d), 4, sd * 3.2, { vol: (sectionB ? 0.42 : 0.32) * gain, pan: d === 0 ? -0.35 : 0.35, lpHz: Math.min(6200, stageFilterHz * 1.2), sidechain: true, soft: true });
        }
        return;
      case 'vocalChop':
        if (bar16 % 2 === 1 && (s16 === 2 || s16 === 6 || s16 === 11 || s16 === 14)) {
          const high = s16 === 2 || s16 === 11;
          const deg = fr.conform(root + (high ? (voicing[3] ?? 6) : (voicing[1] ?? 2)));
          fr.voice('vocalChop', deg, high ? fr.oct(deg, 5) : 4, sd * 1.1, {
            vol: (sectionB ? 0.44 : 0.34) * gain, pan: high ? 0.45 : -0.45, space: 'hall', lpHz: Math.min(5400, stageFilterHz * 1.25), sidechain: true, soft: true,
          });
        }
        return;
      case 'cosmicArp':
        if (bar16 % 4 === 2 && s16 % 4 === 2) {
          fr.voice('glass', fr.conform(root + ([4, 7, (voicing[1] ?? 2) + 7, 11][Math.floor(s16 / 4) % 4] ?? 7)), fr.oct(root + 11, 5), sd * 2.4, {
            vol: 0.28 * gain, pan: s16 % 8 === 2 ? -0.52 : 0.52, space: 'echo', soft: true,
          });
        }
        return;
    }
  }

  private playPassivesAndHotStreak(fr: StepFrame): void {
    const { pack, bassOct, bar16, s16, t, sd, root, voicing, mix, f, stageFilterHz, songGain, soloActive } = fr;
    const drumGain = fr.lg('drums') * songGain;
    if (mix.hotStreak) {
      if (drumGain > 0 && s16 % 2 === 1 && mix.battlePhase === 'battle') drum('hat', t, 0.34 * drumGain, 'music', s16 % 4 === 1 ? -0.46 : 0.46, true);
      if (s16 === 0) {
        const sA = fr.conform(root + 7); const sB = fr.conform(root + (voicing[1] ?? 2) + 7, true);
        const hiOct = fr.oct(Math.max(sA, sB), 5);
        fr.voice(pack.arpInst, sA, hiOct, sd * 1.6, { vol: 0.34 * songGain, pan: -0.42, space: 'echo', soft: true });
        fr.voice(pack.arpInst, sB, hiOct, sd * 1.6, { vol: 0.3 * songGain, pan: 0.42, space: 'echo', soft: true }, sd * 0.5);
      }
    }
    const pCount = mix.passives.length;
    if (pCount <= 0) return;
    if (s16 === 6 || s16 === 14) {
      fr.voice(pack.chorusInst, fr.conform(root + (s16 === 6 ? (voicing[1] ?? 2) : (voicing[2] ?? 4))), 4, sd * 1.25, {
        vol: (soloActive ? 0.22 : 0.34) * songGain, pan: s16 === 6 ? -0.36 : 0.36, lpHz: Math.min(4200, stageFilterHz * 0.88), sidechain: true, soft: true,
      });
    }
    if (pCount >= 2 && (s16 === 3 || s16 === 7 || s16 === 11 || s16 === 15)) {
      const idx = Math.floor(s16 / 4);
      fr.voice(pack.arpInst, fr.conform(root + ([4, 6, 8, 7][idx] ?? 4)), fr.oct(root + 9, 5), sd * 0.9, {
        vol: (soloActive ? 0.18 : 0.28) * songGain, pan: idx % 2 === 0 ? 0.54 : -0.54, space: 'echo', lpHz: Math.min(5600, stageFilterHz * 1.1), soft: true,
      });
    }
    if (pCount >= 3 && s16 === 0 && bar16 % 2 === 0) {
      note('sub', f(root, bassOct), t, sd * 4, { vol: 0.34 * songGain, sidechain: true, soft: true });
      fr.voice(pack.padInst, fr.conform(root + 4), 4, sd * 7.5, { vol: 0.28 * songGain, pan: 0, space: 'hall', lpHz: stageFilterHz, sidechain: true, soft: true });
    }
  }

  private playWeaponMelody(fr: StepFrame, weaponGainBase: number): void {
    const { pack, phase, bar, s16, mix, heat, soloWeaponId, soloActive, cfg } = fr;
    let activeIds: string[];
    if (soloWeaponId) activeIds = [soloWeaponId];
    else {
      const unique = [...new Set(mix.weapons)];
      if (unique.length === 0) return;
      if (unique.length <= 6) activeIds = unique;
      else {
        const hot = [...unique].sort((a, b) => (heat.get(b) ?? 0) - (heat.get(a) ?? 0)).filter((id) => (heat.get(id) ?? 0) > 0.2).slice(0, 2);
        const rest = unique.filter((id) => !hot.includes(id));
        const rot = Math.floor(bar / 2) % Math.max(1, rest.length);
        activeIds = [...hot, ...rest.slice(rot), ...rest.slice(0, rot)].slice(0, 6);
      }
    }

    const isCalm = phase === 'intro' || phase === 'overworld';
    const count = activeIds.length;
    const ensScale = isCalm ? 1 / Math.sqrt(Math.max(1, count)) : 1;
    const phaseGain = soloWeaponId ? 1.4 : phase === 'overworld' ? 0.72 * ensScale : phase === 'intro' ? 0.96 * ensScale
      : 1.68 * (mix.hotStreak ? 1.12 : mix.combo >= 3 ? 1.07 : 1);
    const evoDuck = soloActive && !soloWeaponId ? 0.72 : 1;
    const secondHalf = s16 >= 8; const oddBar = bar % 2 === 1; const swapHalves = Math.floor(bar / 2) % 2 === 1;
    const calmSpread5 = [-0.58, 0.58, -0.32, 0.32, 0]; const calmSpread6 = [-0.62, 0.62, -0.38, 0.38, -0.14, 0.14];
    const drumLayerEnabled = fr.lg('drums') > 0;

    for (let idx = 0; idx < count; idx++) {
      const id = activeIds[idx];
      const wv = activeWeaponVoice(id);
      if (!wv.enabled || !wv.riffEnabled || wv.gain <= 0) continue;
      const wHeat = heat.get(id) ?? 0;
      const hasFirst = /[0-9]/.test(wv.riff.slice(0, 8)) || Boolean(wv.beat && /[xo]/.test(wv.beat.slice(0, 8)));
      const hasSecond = /[0-9]/.test(wv.riff.slice(8, 16)) || Boolean(wv.beat && /[xo]/.test(wv.beat.slice(8, 16)));
      const ownHalf = (wantSecond: boolean) => (hasFirst && !hasSecond ? !secondHalf : !hasFirst && hasSecond ? secondHalf : wantSecond ? secondHalf : !secondHalf);

      let ownsSlot = false; let pan = wv.pan; let slotScale = 1;
      if (isCalm || count === 1) {
        ownsSlot = true;
        pan = isCalm && count >= 5 ? ((count === 5 ? calmSpread5 : calmSpread6)[idx] ?? Math.max(-0.56, Math.min(0.56, wv.pan * 0.85))) : Math.max(-0.56, Math.min(0.56, wv.pan * 0.85));
        if (isCalm && wHeat > 0.05) slotScale = 1 + Math.min(0.38, wHeat * 0.45);
      } else if (count === 2) {
        ownsSlot = ownHalf(!((idx === 0) !== swapHalves)); pan = idx === 0 ? -0.44 : 0.44;
      } else if (count === 3) {
        const leadA = bar % 3; const leadB = (bar + 1) % 3;
        if (idx === leadA) { ownsSlot = ownHalf(false); pan = -0.5; }
        else if (idx === leadB) { ownsSlot = ownHalf(true); pan = 0.5; }
        else if (wHeat >= 0.4 || s16 === 4 || s16 === 12) { ownsSlot = true; pan = 0; slotScale = 0.62; }
      } else if (count === 4) {
        const isLeft = idx % 2 === 0; const wantSecond = swapHalves ? isLeft : !isLeft;
        if (oddBar ? idx >= 2 : idx < 2) { ownsSlot = ownHalf(wantSecond); pan = isLeft ? -0.52 : 0.52; }
        else if (wHeat >= 0.45) { ownsSlot = ownHalf(wantSecond); pan = isLeft ? -0.34 : 0.34; slotScale = 0.68; }
      } else {
        const trioIdx = idx % 3; const groupSize = oddBar ? count - 3 : 3;
        if (oddBar ? idx >= 3 : idx < 3) {
          if (trioIdx === 2) { ownsSlot = true; pan = 0; slotScale = 0.72; }
          else { ownsSlot = ownHalf(trioIdx === 1 ? !swapHalves : swapHalves); pan = (trioIdx === 0 ? -1 : 1) * (groupSize === 2 ? 0.52 : 0.56); slotScale = groupSize === 2 ? 0.9 : 0.84; }
        } else if (wHeat >= 0.45) {
          ownsSlot = ownHalf(trioIdx === 1 ? !swapHalves : swapHalves); pan = trioIdx === 0 ? -0.34 : trioIdx === 1 ? 0.34 : 0; slotScale = 0.58;
        }
      }
      if (!ownsSlot) continue;

      const style = pack.weaponStyles[classifyWeaponRole(id)];
      const baseLv = Math.round(mix.weaponLevels[id] ?? 1);
      const perfLevel = isCalm ? Math.max(1, Math.min(2, baseLv)) : Math.max(1, Math.min(4, baseLv + (wHeat >= 0.65 ? 1 : 0) + (mix.combo >= 5 ? 1 : 0)));
      const vol = (cfg.musicLayers.riffVol + cfg.musicLayers.riffHeat * wHeat) * Math.min(1.15, style.vol) * Math.min(1.2, wv.gain) * weaponGainBase * phaseGain * evoDuck * slotScale;
      this.playWeaponRiffStep(fr, style, resolveWeaponInstrument(wv.inst, style), Math.max(2, Math.min(5, wv.octave)), wv.riff, wv.beat, wv.drum, wv.drum2, isCalm, perfLevel, pan, vol, drumLayerEnabled && wv.drumEnabled);
    }
  }

  private playWeaponRiffStep(
    fr: StepFrame, style: SongWeaponStyle, primaryInst: InstrumentId, primaryOctave: number,
    riff: string, beat: string | undefined, drum1: DrumId | undefined, drum2: DrumId | undefined,
    calmPreview: boolean, perfLevel: number, pan: number, vol: number, drumAllowed: boolean
  ): void {
    if (vol <= 0.005) return;
    const { phase, s16, t, sd, root, soloActive } = fr;
    if (drumAllowed && beat) {
      const bCh = beat[s16];
      const dScale = phase === 'overworld' ? 0.38 : phase === 'intro' ? 0.4 : ([0.58, 0.68, 0.78, 0.88][perfLevel - 1] ?? 0.68);
      if (bCh === 'x' && drum1) drum(drum1, t, Math.min(0.68, vol * dScale), 'music', pan, phase === 'overworld' || perfLevel <= 2);
      else if (bCh === 'o' && drum2) drum(drum2, t, Math.min(0.62, vol * dScale * 0.92), 'music', pan, phase === 'overworld' || perfLevel <= 2);
    }

    const ch = riff[s16];
    if (ch === undefined || ch < '0' || ch > '9') {
      if (!calmPreview && perfLevel >= 4 && !soloActive && s16 > 0 && s16 % 4 === 1 && ch === '.') {
        const prev = riff[s16 - 1];
        if (prev >= '0' && prev <= '9') {
          const passDeg = fr.conform(root + (prev.charCodeAt(0) - 48) + 2, true);
          fr.voice(style.overdriveInst, passDeg, fr.oct(passDeg, Math.min(5, style.octave)), sd * 0.65, {
            vol: vol * 0.42, pan: -pan * 0.7, space: 'echo', lpHz: Math.min(9500, style.baseLpHz * 2.4), soft: true,
          });
        }
      }
      return;
    }

    if (!calmPreview && perfLevel === 1 && countRiffNotes(riff) >= 6) {
      let ord = 0;
      for (let i = 0; i < s16; i++) if (riff[i] >= '0' && riff[i] <= '9') ord += 1;
      if (ord % 2 === 1) return;
    }

    const stepDeg = ch.charCodeAt(0) - 48;
    const primaryDeg = fr.conform(root + stepDeg);
    const len = holdLen(riff, s16);
    const dur = style.articulation === 'staccato' ? sd * Math.min(len, 1.5) * 0.56
      : style.articulation === 'stab' ? sd * Math.min(len, 2) * 0.72
      : style.articulation === 'arp' ? sd * Math.min(len, 1.5) * 0.84 : sd * len * 1.04;
    const levelScale = phase === 'overworld' ? 0.74 : phase === 'intro' ? 0.78 : ([0.92, 1.02, 1.12, 1.2][perfLevel - 1] ?? 1);
    const lpHz = Math.min(12000, style.baseLpHz * (phase === 'overworld' ? 0.85 : phase === 'intro' ? 0.92 : ([1.35, 1.7, 2.15, 2.8][perfLevel - 1] ?? 1)));

    fr.voice(primaryInst, primaryDeg, fr.oct(primaryDeg, primaryOctave), dur, {
      vol: vol * levelScale, pan, space: style.space, lpHz, sidechain: phase === 'overworld', soft: phase === 'overworld' || (!calmPreview && perfLevel <= 2),
    });

    if (!calmPreview && perfLevel >= 3) {
      const harmDeg = fr.conform(primaryDeg + (stepDeg % 4 === 0 ? 4 : 2), true);
      fr.voice(style.overdriveInst, harmDeg, fr.oct(harmDeg, style.octave), dur * 0.92, {
        vol: vol * (perfLevel >= 4 ? 0.56 : 0.44), pan: Math.max(-0.85, Math.min(0.85, -pan * 0.65)),
        space: perfLevel >= 4 ? 'echo' : style.space, lpHz: Math.min(12500, lpHz * 1.12), soft: true,
      });
      if (drumAllowed && (s16 === 0 || s16 === 8) && style.accentDrum && style.accentDrum !== drum1) drum(style.accentDrum, t, Math.min(0.62, vol * 0.6), 'music', pan, true);
    }
    if (!calmPreview && perfLevel >= 4 && !soloActive && s16 % 4 === 0) {
      const shimDeg = fr.conform(primaryDeg + 7, true);
      fr.voice(style.overdriveInst, shimDeg, fr.oct(shimDeg, Math.min(5, style.octave)), dur * 1.15, {
        vol: vol * 0.42, pan: pan * 0.55, space: 'echo', lpHz: Math.min(13000, lpHz * 1.2), soft: true,
      }, sd * 0.08);
    }
  }

  private playEvolutionSolos(fr: StepFrame, activeEvos: readonly string[], evoScale: number, flicker: boolean): void {
    const { pack, bar, s16, sd, root, cfg } = fr;
    const overrides = cfg.evolutions.overrides;
    const evoA = themeOf(activeEvos[0]);
    const gainA = evoScale * (overrides[activeEvos[0]]?.gain ?? 1);
    const voiceA = pack.soloVoiceA;

    if (activeEvos.length === 1) {
      this.duelStatus = 'solo'; this.lastSoloFreqB = null;
      if (flicker || gainA <= 0) return;
      const phrase = bar % 4 === 3 ? voiceA.climaxPhrase : voiceA.phrases[(bar + evoA.variantIndex) % voiceA.phrases.length];
      this.playSoloPhraseStep(fr, voiceA, phrase, 0, Math.max(-0.4, Math.min(0.4, activeWeaponVoice(evoA.weaponId).pan * 0.35)), gainA, 'A', { companionInst: evoA.insts[1] });
      return;
    }

    const evoB = themeOf(activeEvos[1]);
    const gainB = evoScale * (overrides[activeEvos[1]]?.gain ?? 1);
    const duelBar = ((bar % 8) + 8) % 8;
    const voiceB = pack.soloVoiceB;
    this.duelStatus = duelBar <= 1 ? 'duel-call-a' : duelBar <= 3 ? 'duel-call-b' : duelBar <= 5 ? 'duel-trade' : 'duel-climax';
    if (flicker) return;

    const PAN_L = -0.58; const PAN_R = 0.58;
    if (duelBar <= 3) {
      const aLeads = duelBar <= 1;
      const [leadV, leadEvo, leadG, leadPan, leadSlot] = aLeads ? [voiceA, evoA, gainA, PAN_L, 'A' as const] : [voiceB, evoB, gainB, PAN_R, 'B' as const];
      const [compV, compG, compPan] = aLeads ? [voiceB, gainB, PAN_R] : [voiceA, gainA, PAN_L];
      if (leadG > 0) this.playSoloPhraseStep(fr, leadV, leadV.phrases[(duelBar + leadEvo.variantIndex) % leadV.phrases.length], 0, leadPan, leadG, leadSlot);
      if (compG > 0 && (s16 === 0 || s16 === 6 || s16 === 12)) {
        fr.voice(compV.inst, fr.conform(root + (s16 === 6 ? 4 : 0)), Math.max(3, compV.octave - 1), sd * 1.4, {
          vol: compV.vol * 0.36 * compG, pan: compPan, space: compV.space, lpHz: Math.min(3400, compV.lpHz * 0.72), soft: true,
        });
      }
      return;
    }
    if (duelBar <= 5) {
      if (s16 < 8 && gainA > 0) this.playSoloPhraseStep(fr, voiceA, voiceA.phrases[(duelBar - 2 + evoA.variantIndex) % voiceA.phrases.length], 0, PAN_L, gainA * 1.04, 'A', { maxStep: 8 });
      else if (s16 >= 8 && gainB > 0) this.playSoloPhraseStep(fr, voiceB, voiceB.phrases[(duelBar - 2 + evoB.variantIndex) % voiceB.phrases.length], 0, PAN_R, gainB * 1.04, 'B', { maxStep: 16 });
      return;
    }

    const sharedClimax = duelBar === 6 ? voiceA.climaxPhrase : voiceB.climaxPhrase;
    const climaxOct = fr.oct(root + maxPhraseDegree(sharedClimax) + 3, voiceA.octave, 99);
    const rawStep = parseSoloToken(sharedClimax[s16]);
    const leadDeg = rawStep !== null ? fr.conform(root + rawStep) : undefined;
    if (gainA > 0) this.playSoloPhraseStep(fr, voiceA, sharedClimax, 0, PAN_L, gainA * 1.04, 'A', { octaveOverride: climaxOct, degreeOverride: leadDeg });
    if (gainB > 0) this.playSoloPhraseStep(fr, voiceB, sharedClimax, 2, PAN_R, gainB * 0.98, 'B', { octaveOverride: climaxOct, degreeOverride: leadDeg !== undefined ? fr.conform(leadDeg + 2, true) : undefined });
  }

  private playSoloPhraseStep(
    fr: StepFrame, voice: SongSoloVoice, phrase: string, harmonyOffset: number, pan: number, volScale: number, slot: 'A' | 'B',
    extra: { maxStep?: number; companionInst?: InstrumentId; octaveOverride?: number; degreeOverride?: number } = {}
  ): void {
    const stepDeg = parseSoloToken(phrase[fr.s16]);
    if (stepDeg === null) return;
    const len = holdLen(phrase, fr.s16, extra.maxStep ?? 16);
    const dur = fr.sd * len * 0.96;
    const deg = extra.degreeOverride ?? fr.conform(fr.root + stepDeg + harmonyOffset, harmonyOffset > 0);
    const oct = extra.octaveOverride ?? fr.oct(fr.root + maxPhraseDegree(phrase) + harmonyOffset + 1, voice.octave, 99);
    const freq = fr.f(deg, oct);
    const prevFreq = slot === 'A' ? this.lastSoloFreqA : this.lastSoloFreqB;
    playSynthVoice(voice.inst, freq, fr.t, dur, {
      vol: voice.vol * volScale, pan, space: voice.space, lpHz: voice.lpHz, detuneCents: fr.tuningCents,
      slideFrom: prevFreq ?? undefined, slideDur: Math.min(voice.glideSec, dur * 0.35), minVibrato: len >= 2 ? 0.018 : undefined,
    });
    if (extra.companionInst && stepDeg >= 7 && len >= 2) {
      playSynthVoice(extra.companionInst, freq, fr.t, dur * 0.85, { vol: voice.vol * 0.24 * volScale, pan: -pan, space: 'echo', detuneCents: fr.tuningCents, soft: true });
    }
    if (slot === 'A') this.lastSoloFreqA = freq; else this.lastSoloFreqB = freq;
  }
}
