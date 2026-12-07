/**
 * Adaptive Synthwave Music Conductor.
 *
 * Drives all 5 playlist-inspired synthwave soundtracks (Velvet Guillotine,
 * Cloudline Drift, Redline Interceptor, Sunset Boulevard, Orbital Drift)
 * while leaving Classic NShapes (`activeSong === 'classic'`) 100% frozen.
 *
 * Core musical architecture:
 *   - Zero annoying constant core melody: the bed is lush sidechained chords,
 *     rolling bass, 3-stage adaptive drums, and subtle genre hooks.
 *   - Equipped weapons ARE the melody: interlocking stereo call-and-response
 *     riffs styled uniquely per song and escalating from Level 1 → Level 4+.
 *   - 3-stage percussion & groove:
 *       overworld -> Gentle Beats 2 & 4 bass/pulse (+ optional light brush snare)
 *                    & very light instrument-aware breathing droplets across 48-bar arcs
 *       intro     -> Beats 1 & 3 tension kicks + subtle sidechain + rising filter
 *       battle    -> Full four-on-the-floor + kick-keyed sidechain pump + A/B lift
 *   - 1-Evo soaring portamento solo & 2-Evo stereo dueling solos (call/answer,
 *     rapid 2-beat trading, and harmonized twin-lead +3rd climax!).
 *   - Passives, Hot Streak, and Boons weave living harmonic storytelling layers.
 */
import { chip, foldFreq, type Space } from './chip';
import { getActiveAudioConfig } from './config';
import type { Mix } from './director';
import { drum, getActiveInstrumentPatch, note } from './instruments';
import { classifyWeaponRole } from './songPacks';
import { themeOf } from './themes';
import { degreeToFreq, degreeToMidi, degreeToSemis, type ModeName } from './theory';
import type { DrumId, InstrumentId, SongId, SongPack, SongSoloVoice, SongWeaponStyle } from './types';
import { activeWeaponVoice, stingOf } from './voices';

export type DuelStatus = 'none' | 'solo' | 'duel-call-a' | 'duel-call-b' | 'duel-trade' | 'duel-climax';

export interface SynthwaveStepContext {
  pack: SongPack;
  step: number;
  t: number;
  sd: number;
  mix: Mix;
  env: { intensity: number; lead: number; arp: number; counter: number; drums: number };
  slowMo: number;
  heat: ReadonlyMap<string, number>;
  soloWeaponId: string | null;
  /** Optional remembered equipped weapon IDs for very light overworld menu instrument coloring. */
  menuWeapons?: readonly string[];
}

export interface SynthwaveStingContext {
  pack: SongPack;
  weaponId: string;
  level: number;
  t: number;
  g: number;
  key: number;
  mode: ModeName;
  root: number;
  /** Live active bar chord voicing intervals so every sting tone avoids ±1 semitone chord clashes. */
  voicing?: readonly number[];
  gainScale: number;
  drumEnabled: boolean;
}

export interface SynthwaveConductorSnapshot {
  duelStatus: DuelStatus;
  lastSoloFreqA: number | null;
  lastSoloFreqB: number | null;
}

const BASS_STEP: Readonly<Record<string, number>> = {
  R: 0,
  '3': 2,
  '5': 4,
  '7': 6,
  '8': 7,
};

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** Parse a 16-step solo phrase token: '0'..'9' -> 0..9, 'a'..'e' -> 10..14, '.'/'-' -> null. */
export const parseSoloToken = (ch: string | undefined): number | null => {
  if (!ch || ch === '.' || ch === '-') return null;
  const code = ch.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48; // '0'..'9'
  if (code >= 97 && code <= 101) return 10 + (code - 97); // 'a'..'e'
  if (code >= 65 && code <= 69) return 10 + (code - 65); // 'A'..'E'
  return null;
};

/** Resolve the active chord root degree for `bar` inside a 16-bar Synthwave SongPack. */
export const synthwaveChordRoot = (pack: SongPack, bar: number): number => {
  const len = pack.chords.length || 16;
  const idx = ((bar % len) + len) % len;
  return pack.chords[idx] ?? 0;
};

/**
 * Wrap the chord root into the true punchy analog bass register (MIDI 36–47, C2–B2, 65–123 Hz)
 * so bass never climbs into 120–350 Hz pad unison mud.
 */
export const resolveBassOctave = (mode: ModeName, key: number, root: number, baseOct: number): number => {
  let oct = baseOct;
  while (degreeToMidi(mode, key, root, oct) > 47 && oct > 1) oct -= 1;
  while (degreeToMidi(mode, key, root, oct) < 36 && oct < 3) oct += 1;
  return oct;
};

/**
 * Place the pad root strictly 1 octave above the bass root (MIDI 48–59, C3–B3),
 * eliminating all bass-pad unison collisions and huge 9–10 semitone octave jumps.
 */
export const resolvePadOctave = (bassOct: number): number => bassOct + 1;

/**
 * Conform a melodic, harmonic, or color scale degree to the active bar's chord & song rules:
 * - Never clashes as a b9 (+1 semitone above chord root).
 * - Never clashes as a natural 11th (+5 semis) over a Major 3rd (+4 semis).
 * - Never clashes as a Major 3rd (+4 semis) over a sustained sus4 (+5 semis).
 * - Preserves Cloudline Drift's strict E-Minor hexatonic rule (zero scale degree 5 / C#).
 *
 * When `preferUp` is true (e.g. twin-lead +3rd harmony above Voice A), tries upward
 * resolutions first so harmony voices stay strictly above the lead.
 */
export const conformChordDegree = (
  mode: ModeName,
  root: number,
  voicing: readonly number[],
  deg: number,
  songId: SongId,
  preferUp = false
): number => {
  const rootSemis = degreeToSemis(mode, root);
  let hasMaj3 = false;
  let hasSus4 = false;
  for (let i = 0; i < voicing.length; i++) {
    const rel = ((degreeToSemis(mode, root + voicing[i]) - rootSemis) % 12 + 12) % 12;
    if (rel === 4) hasMaj3 = true;
    else if (rel === 5) hasSus4 = true;
  }

  const isClean = (d: number): boolean => {
    if (songId === 'cloudline-drift' && ((d % 7) + 7) % 7 === 5) return false;
    const rel = ((degreeToSemis(mode, d) - rootSemis) % 12 + 12) % 12;
    if (rel === 1) return false;
    if (hasMaj3 && rel === 5) return false;
    if (hasSus4 && rel === 4) return false;
    return true;
  };

  if (isClean(deg)) return deg;

  const rel0 = ((degreeToSemis(mode, deg) - rootSemis) % 12 + 12) % 12;
  const offsets = preferUp
    ? [1, 2, -1, 3, -2]
    : rel0 === 4 || rel0 === 5
      ? [1, -1, 2, -2, 3]
      : [-1, 1, 2, -2, 3];

  for (const off of offsets) {
    if (isClean(deg + off)) return deg + off;
  }
  return root;
};

/** Highest numeric/hex scale offset inside a 16-step solo phrase (0..14). */
const maxPhraseDegree = (phrase: string): number => {
  let hi = 0;
  for (let i = 0; i < phrase.length; i++) {
    const tok = parseSoloToken(phrase[i]);
    if (tok !== null && tok > hi) hi = tok;
  }
  return hi;
};

/**
 * Pick a bar-consistent octave so an entire arpeggio/phrase stays strictly below
 * `maxMidi` (96 = C7 = 2093 Hz, 99 = Eb7 = 2489 Hz <= 2600 Hz) and never inverts
 * downward mid-phrase via `foldFreq`.
 */
const safePhraseOctave = (
  mode: ModeName,
  key: number,
  maxDeg: number,
  preferredOct: number,
  maxMidi = 96
): number => {
  let oct = preferredOct;
  while (degreeToMidi(mode, key, maxDeg, oct) > maxMidi && oct > 2) oct -= 1;
  return oct;
};

/** Count sustained steps starting at `s16` across consecutive `'-'` tokens inside a 16-step pattern. */
const holdLen = (pattern: string, s16: number, maxStep = 16): number => {
  let len = 1;
  while (s16 + len < maxStep && pattern[s16 + len] === '-') len += 1;
  return len;
};

/** Count total note digits ('0'..'9') in a 16-step weapon riff. */
const countRiffNotes = (riff: string): number => {
  let n = 0;
  for (let i = 0; i < riff.length; i++) {
    const ch = riff[i];
    if (ch >= '0' && ch <= '9') n += 1;
  }
  return n;
};

/**
 * Resolve the weapon's primary instrument inside a Synthwave track:
 * preserves every weapon's OWN distinctive instrument from `WEAPON_VOICES`
 * (brass, harp, celesta, glock, banjo, clav, marimba, theremin, organ, flute,
 * vibes, steel, choir, accordion, etc.), while upgrading raw NES chiptune
 * voices (`chip` / `chipSoft`) to the active song's lush synth timbre.
 */
export const resolveWeaponInstrument = (
  weaponInst: InstrumentId,
  style: SongWeaponStyle
): InstrumentId => (weaponInst === 'chip' || weaponInst === 'chipSoft' ? style.inst : weaponInst);

/** Play an expressive synth voice with optional portamento, vibrato override, filter ceiling & sidechain. */
const playSynthVoice = (
  inst: InstrumentId,
  freq: number,
  at: number,
  dur: number,
  opts: {
    vol?: number;
    pan?: number;
    space?: Space;
    lpHz?: number;
    detuneCents?: number;
    sidechain?: boolean;
    soft?: boolean;
    slideFrom?: number;
    slideDur?: number;
    minVibrato?: number;
    /** Skip per-voice extra partials & LFO vibrato on inner chord tones to keep Beat-1 DSP light on mobile/Low Power Mode. */
    leanHarmonics?: boolean;
  }
) => {
  const basePatch = getActiveInstrumentPatch(inst);
  let patch = basePatch;
  if (opts.leanHarmonics && (patch.partials || patch.vibrato)) {
    patch = { ...patch, partials: undefined, vibrato: undefined };
  }
  if (opts.minVibrato && (patch.vibrato ?? 0) < opts.minVibrato) {
    patch = { ...patch, vibrato: opts.minVibrato };
  }
  chip.play(patch, {
    freq,
    at,
    dur,
    vol: opts.vol,
    pan: opts.pan,
    space: opts.space,
    lpHz: opts.lpHz,
    detuneCents: opts.detuneCents,
    sidechain: opts.sidechain,
    soft: opts.soft,
    slideFrom: opts.slideFrom,
    slideDur: opts.slideDur,
  });
};

export class SynthwaveConductor {
  duelStatus: DuelStatus = 'none';
  private lastSoloFreqA: number | null = null;
  private lastSoloFreqB: number | null = null;

  reset(): void {
    this.duelStatus = 'none';
    this.lastSoloFreqA = null;
    this.lastSoloFreqB = null;
  }

  snapshot(): SynthwaveConductorSnapshot {
    return {
      duelStatus: this.duelStatus,
      lastSoloFreqA: this.lastSoloFreqA,
      lastSoloFreqB: this.lastSoloFreqB,
    };
  }

  restore(snap: SynthwaveConductorSnapshot): void {
    this.duelStatus = snap.duelStatus;
    this.lastSoloFreqA = snap.lastSoloFreqA;
    this.lastSoloFreqB = snap.lastSoloFreqB;
  }

  /** Execute one 16th-note step of the active Synthwave SongPack. */
  playStep(ctx: SynthwaveStepContext): void {
    const { pack, step, t, sd, mix, env, slowMo, heat, soloWeaponId } = ctx;
    const cfg = getActiveAudioConfig();
    const songGain = cfg.soundtrack.songOverrides[pack.meta.id]?.gain ?? 1;
    if (songGain <= 0.001) return;

    const layers = cfg.musicLayers.layers;
    const st = cfg.statuses;
    const foldHz = cfg.buses.foldFreqHz;
    const bar = Math.floor(step / 16);
    const s16 = step % 16;
    const bar16 = ((bar % 16) + 16) % 16;

    const mode: ModeName = pack.meta.mode;
    const rawKey = pack.key + mix.lift;
    const key = rawKey > 7 ? rawKey - 12 : rawKey;
    const root = synthwaveChordRoot(pack, bar16);
    const voicing = pack.voicings[bar16] ?? [0, 2, 4, 6];
    const tuningCents = pack.tuningCents;

    const pitchScale = slowMo < 0.99 ? 0.72 + 0.28 * slowMo : 1;
    const f = (degree: number, octave: number): number =>
      foldFreq(degreeToFreq(mode, key, degree, octave) * pitchScale, foldHz);

    const phase = mix.battlePhase;
    const isBattle = phase === 'battle';
    const isIntro = phase === 'intro';
    const isOverworld = phase === 'overworld';
    const sectionB = isBattle && (bar16 >= 8 || env.intensity >= 0.65);

    const activeEvos = cfg.evolutions.enabled
      ? mix.evolutions.filter(id => cfg.evolutions.overrides[id]?.enabled !== false)
      : [];
    const evoLayerEnabled =
      activeEvos.length > 0 &&
      layers.evolutionLayer.enabled &&
      layers.evolutionLayer.gain > 0 &&
      cfg.evolutions.layerGain > 0 &&
      !mix.frozen;
    const soloActive = evoLayerEnabled;
    const flicker = mix.evolutionFading && s16 % 8 >= 4;

    // Orbital Drift true zero-G beat-drop air pocket on beats 3-4 of Bars 8 & 16
    const inZeroGAirPocket =
      isBattle &&
      !mix.frozen &&
      pack.transitionStyle === 'zeroGPhaser' &&
      (bar16 === 7 || bar16 === 15) &&
      s16 >= 8;

    // Smooth dynamic low-pass filter target sculpted by phase, section, combo & evolutions
    const driveProgress = clamp01(
      (env.intensity - 0.3) / 0.7 +
        (sectionB ? 0.16 : 0) +
        (mix.combo >= 5 ? 0.14 : 0) +
        (mix.hotStreak ? 0.1 : 0) +
        (activeEvos.length > 0 ? 0.24 : 0)
    );
    const baseFilterHz = isOverworld
      ? pack.filterHz.overworld
      : isIntro
        ? pack.filterHz.intro + (bar % 4) * 35
        : pack.filterHz.battle + (pack.filterHz.overdrive - pack.filterHz.battle) * driveProgress;
    const stageFilterHz = mix.frozen
      ? Math.min(baseFilterHz, 1200)
      : mix.lounge
        ? Math.min(baseFilterHz, 1800)
        : baseFilterHz;

    // ── 1. 3-Stage Drums & Kick-Triggered Sidechain Pump ────────────────────
    const pausedQuiet = mix.drums === 0 && mix.filterHz <= 800;
    if (layers.drums.enabled && layers.drums.gain > 0 && !mix.frozen && !pausedQuiet) {
      this.playDrums({
        pack,
        phase,
        sectionB,
        bar,
        bar16,
        s16,
        t,
        sd,
        mix,
        envDrums: env.drums,
        drumLayerGain: layers.drums.gain * songGain,
        inZeroGAirPocket,
        overworldLightSnare: cfg.soundtrack.overworldLightSnare,
      });
    }

    // Automatic sidechain loudness makeup (gently calibrated so deep pumping tracks stay in LUFS corridor)
    const scMakeup = isBattle
      ? 1 + pack.sidechainDepth * 0.28
      : isIntro
        ? 1 + pack.sidechainDepth * 0.1
        : 1;

    // Dedicated register separation: bass locked to MIDI 36–47, pads strictly 1 octave above (MIDI 48–59)
    const bassOct = resolveBassOctave(mode, key, root, pack.bassOctave);
    const padOct = resolvePadOctave(bassOct);
    const barSign = bar16 % 2 === 0 ? 1 : -1;

    // ── 2. Lush Sidechained Synth Pads, Chorus Swell & Boon Shimmer ─────────
    if (layers.pad.enabled && layers.pad.gain > 0 && s16 === 0) {
      const owBreath = isOverworld ? 0.92 + 0.14 * (0.5 - 0.5 * Math.cos((bar16 / 8) * Math.PI)) : 1;
      const padGain =
        layers.pad.gain *
        songGain *
        scMakeup *
        (isOverworld ? 1.66 : isIntro ? 1.56 : sectionB ? 2.02 : 1.86);
      const padDur = sd * 15.6;
      // Preserve rich 9th/11th color tones (index 4) on 5-note voicings while keeping 4 crisp pad voices
      // (chorusInst reinforces root + 5th below so all 5 chord tones bloom cleanly).
      const tones =
        voicing.length >= 5
          ? [voicing[0], voicing[1], voicing[3], voicing[4]]
          : voicing.slice(0, 4);
      const count = tones.length;
      const padLpHz = isOverworld
        ? Math.round(pack.filterHz.overworld * owBreath)
        : stageFilterHz * (sectionB ? 1.0 : 0.9);
      // Center root (pan = 0) & spread upper chord tones symmetrically (alternating L/R tilt per bar -> |LR| <= 0.15 dB)
      const padPans = [0, -0.48 * barSign, 0.48 * barSign, 0.22 * barSign];

      for (let i = 0; i < count; i++) {
        const deg = root + tones[i];
        const pan = count <= 1 ? 0 : (padPans[i] ?? 0);
        playSynthVoice(pack.padInst, f(deg, padOct), t, padDur, {
          vol: (i === 0 ? 0.58 : 0.5) * padGain,
          pan,
          lpHz: padLpHz,
          detuneCents: tuningCents + (i % 2 === 0 ? -4 : 4),
          sidechain: true,
          soft: true,
          leanHarmonics: i > 0,
        });
      }

      // Secondary chorus / brass body bloom on chord pillars (reinforcing root + 5th so 5-note chords keep full warmth)
      const chorusGain = padGain * (isOverworld ? 0.44 : isIntro ? 0.52 : sectionB ? 0.62 : 0.54);
      const pillarSteps =
        isOverworld && voicing.length < 5
          ? [voicing[0] ?? 0]
          : [voicing[0] ?? 0, voicing[2] ?? 4];
      for (let i = 0; i < pillarSteps.length; i++) {
        playSynthVoice(pack.chorusInst, f(root + pillarSteps[i], padOct), t, padDur * 0.92, {
          vol: pillarSteps.length === 2 && isOverworld ? chorusGain * 0.78 : chorusGain,
          pan: pillarSteps.length === 1 ? 0 : i === 0 ? -0.32 * barSign : 0.32 * barSign,
          lpHz: padLpHz * 0.92,
          detuneCents: tuningCents,
          sidechain: true,
          soft: true,
          leanHarmonics: true,
        });
      }

      // Boons layer (Tier 1: chord-conformed 9th; Tier 2: chord-conformed 11th/color shimmer)
      if (mix.boonCount >= 1) {
        const b1Deg = conformChordDegree(mode, root, voicing, root + 8, pack.meta.id, true);
        const b1Oct = safePhraseOctave(mode, key, b1Deg, padOct + 1, 96);
        playSynthVoice('glass', f(b1Deg, b1Oct), t, padDur * 0.85, {
          vol: 0.34 * songGain,
          pan: 0.44 * barSign,
          space: 'hall',
          lpHz: Math.min(5200, stageFilterHz * 1.4),
          detuneCents: tuningCents,
          sidechain: true,
          soft: true,
        });
      }
      if (mix.boonCount >= 2) {
        const b2Deg = conformChordDegree(mode, root, voicing, root + 10, pack.meta.id, true);
        const b2Oct = safePhraseOctave(mode, key, b2Deg, padOct + 1, 96);
        playSynthVoice('celesta', f(b2Deg, b2Oct), t, sd * 8, {
          vol: 0.3 * songGain,
          pan: -0.44 * barSign,
          space: 'hall',
          detuneCents: tuningCents,
          sidechain: true,
          soft: true,
        });
      }
    }

    // Boons Tier 3 celestial upper-octave halo breathing on Beat 3
    if (mix.boonCount >= 3 && s16 === 8 && layers.pad.enabled && layers.pad.gain > 0 && !mix.frozen) {
      const b3Deg = conformChordDegree(mode, root, voicing, root + 14, pack.meta.id);
      const b3Oct = safePhraseOctave(mode, key, b3Deg, 4, 96);
      playSynthVoice('glass', f(b3Deg, b3Oct), t, sd * 7.2, {
        vol: 0.28 * songGain * layers.pad.gain,
        pan: bar16 % 2 === 0 ? 0.5 : -0.5,
        space: 'hall',
        detuneCents: tuningCents,
        sidechain: true,
        soft: true,
      });
    }

    // Frozen crystal chime shimmer
    if (mix.frozen && st.frozen.enabled && st.frozen.gain > 0 && s16 % 4 === 0) {
      const frDeg = conformChordDegree(mode, root, voicing, root + [0, 4, 7, 9][(s16 / 4) % 4], pack.meta.id);
      const frOct = safePhraseOctave(mode, key, root + 9, 5, 96);
      note('glass', f(frDeg, frOct), t, sd * 4, {
        vol: 0.65 * st.frozen.gain * songGain,
        detuneCents: tuningCents,
        soft: true,
      });
    }

    // ── 3. Rolling / Funk / Plush Synth Bass & Mono Sub Cushion ─────────────
    if (!mix.frozen && !inZeroGAirPocket) {
      const bassPattern = isOverworld
        ? pack.bassPatterns.overworld
        : isIntro
          ? pack.bassPatterns.intro
          : sectionB
            ? pack.bassPatterns.battleB
            : pack.bassPatterns.battleA;
      const bTok = bassPattern[s16];
      if (bTok && bTok !== '.' && bTok !== '-') {
        const len = holdLen(bassPattern, s16);
        const isOwTurnaround = isOverworld && (bar16 === 7 || bar16 === 15) && s16 === 12;
        const isOwPhraseTail = isOverworld && bar16 % 4 === 3 && s16 === 12;
        const rawOffset = isOwPhraseTail
          ? (bar16 === 3 || bar16 === 11 ? (voicing[1] ?? 2) : (voicing[2] ?? 4))
          : (BASS_STEP[bTok] ?? 0);
        const rawDeg = root + rawOffset;
        const deg =
          !isOwPhraseTail && (bTok === 'R' || bTok === '8')
            ? rawDeg
            : conformChordDegree(mode, root, voicing, rawDeg, pack.meta.id);
        const bassFreq = f(deg, bassOct);
        const bassInst = sectionB ? pack.bassInstB : pack.bassInstA;
        const bassLpHz = isOverworld
          ? Math.min(640, pack.filterHz.overworld * 0.72)
          : isIntro
            ? Math.min(920, stageFilterHz * 0.78)
            : stageFilterHz * (sectionB ? 1.0 : 0.88);

        if (layers.bass.enabled && layers.bass.gain > 0) {
          const owContour = isOwTurnaround ? 0.76 : isOverworld && s16 === 12 ? 0.88 : 1;
          const bassVol =
            layers.bass.gain *
            songGain *
            (isOverworld ? 1.02 * owContour : scMakeup * (isIntro ? 1.12 : sectionB ? 1.64 : 1.5));
          const durScale = isOwTurnaround ? 0.74 : 0.88;
          playSynthVoice(bassInst, bassFreq, t, sd * len * durScale, {
            vol: bassVol,
            lpHz: bassLpHz,
            detuneCents: tuningCents,
            sidechain: !isOverworld,
            soft: isOverworld || isIntro,
          });
        }

        if (bTok === 'R' && layers.subBass.enabled && layers.subBass.gain > 0) {
          const subFreq = bassFreq > 92 ? bassFreq / 2 : bassFreq;
          const subVol =
            layers.subBass.gain *
            songGain *
            (isOverworld ? 0.42 : isIntro ? 0.5 : sectionB ? 0.76 : 0.72);
          note('sub', foldFreq(subFreq, foldHz), t, sd * Math.min(len + 0.5, isOverworld ? 3 : 4), {
            vol: subVol,
            sidechain: isBattle,
            soft: true,
          });
        }
      }
    }

    // ── 4. Subtle Intro Shimmer & Driving Battle Arpeggio ───────────────────
    if (!mix.frozen && layers.arp.enabled && layers.arp.gain > 0 && !inZeroGAirPocket) {
      const arpScale = layers.arp.gain * songGain * scMakeup * (soloActive ? 0.74 : 1);
      if (isIntro && (s16 === 6 || s16 === 14)) {
        // Before Battle: delicate sparse echo shimmer (2 pulses/bar) — keeps Intro closer to Map
        // so launching into Battle's driving 8th/16th Synthwave arp hits with unmistakable lift!
        const toneIdx = s16 === 6 ? 1 % voicing.length : 2 % voicing.length;
        const arpDeg = conformChordDegree(mode, root, voicing, root + voicing[toneIdx], pack.meta.id);
        const arpOct = safePhraseOctave(mode, key, root + (voicing[voicing.length - 1] ?? 8), 4, 96);
        playSynthVoice(pack.arpInst, f(arpDeg, arpOct), t, sd * 1.35, {
          vol: 0.28 * arpScale,
          pan: s16 === 6 ? -0.42 : 0.42,
          space: 'echo',
          lpHz: stageFilterHz * 0.92,
          detuneCents: tuningCents,
          sidechain: true,
          soft: true,
        });
      } else if (isBattle) {
        // Battle Opening (even at 0 matches / combo 0!): driving 8th-note stereo arp launches immediately,
        // escalating to 16th-note double-time as matches, combos, Hot Streak, or Section B ignite!
        const denseArp =
          pack.signatureHook === 'cosmicArp' ||
          sectionB ||
          mix.hotStreak ||
          mix.combo >= 3 ||
          env.intensity >= 0.58;
        if (denseArp || s16 % 2 === 0) {
          const stepIdx = denseArp ? s16 : s16 / 2;
          const cycle = voicing.length >= 4 ? [voicing[0], voicing[1], voicing[2], voicing[3], voicing[2], voicing[1]] : voicing;
          const rawArpDeg = root + cycle[stepIdx % cycle.length] + (denseArp && s16 % 8 >= 4 ? 7 : 0);
          const arpDeg = conformChordDegree(mode, root, voicing, rawArpDeg, pack.meta.id);
          const maxArp = root + (voicing[3] ?? 6) + (denseArp ? 7 : 0);
          const arpOct = safePhraseOctave(mode, key, maxArp, 4, 96);
          const arpDrive = denseArp
            ? 0.48 * Math.max(0.72, Math.min(1.05, 0.72 + env.arp * 0.3))
            : 0.48 * Math.max(0.68, Math.min(1, 0.68 + env.intensity * 0.35));
          playSynthVoice(pack.arpInst, f(arpDeg, arpOct), t, sd * (denseArp ? 0.72 : 1.1), {
            vol: arpDrive * arpScale,
            pan: stepIdx % 2 === 0 ? -0.54 : 0.54,
            space: 'echo',
            lpHz: Math.min(6400, stageFilterHz * (denseArp ? 1.18 : 1.06)),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
      }
    }

    // ── 4B. Before-Battle "Intro Spice" Layer (new rhythmic/harmonic lift across all 5 songs, same BPM) ──
    if (isIntro && !mix.frozen) {
      this.playIntroSpice({
        pack,
        mode,
        key,
        bar16,
        s16,
        t,
        sd,
        root,
        voicing,
        f,
        tuningCents,
        stageFilterHz,
        songGain,
      });
    }

    // ── 4C. Overworld Light Instrument Droplets (48-bar breathing phrases, zero repetition) ──
    if (isOverworld && !mix.frozen && soloWeaponId === null) {
      this.playOverworldLightNotes({
        pack,
        mode,
        key,
        bar,
        bar16,
        s16,
        t,
        sd,
        root,
        voicing,
        mix,
        menuWeapons: ctx.menuWeapons,
        heat,
        f,
        tuningCents,
        songGain,
        arpLayerGain: layers.arp.enabled ? layers.arp.gain : 0,
        weaponLayerGain: layers.weaponRiffs.enabled ? layers.weaponRiffs.gain : 0,
      });
    }

    // ── 5. Bar 8 & Bar 16 Signature Transitions + Genre Ear-Candy Hooks ─────
    if (isBattle && !mix.frozen) {
      if (bar16 === 7 || bar16 === 15) {
        this.playTransitionFill({
          pack,
          mode,
          key,
          bar16,
          s16,
          t,
          sd,
          root,
          voicing,
          f,
          tuningCents,
          stageFilterHz,
          songGain,
          drumEnabled: layers.drums.enabled && layers.drums.gain > 0,
          drumGain: layers.drums.gain * songGain,
        });
      }

      if (!inZeroGAirPocket) {
        this.playSignatureHook({
          pack,
          mode,
          key,
          bar16,
          s16,
          t,
          sd,
          root,
          voicing,
          f,
          tuningCents,
          stageFilterHz,
          songGain: songGain * (soloActive ? 0.48 : 0.85),
          sectionB,
        });
      }
    }

    // ── 6. Passives & Hot-Streak Musical Storytelling Layers ────────────────
    if (!mix.frozen && !inZeroGAirPocket && !isOverworld) {
      this.playPassivesAndHotStreak({
        pack,
        mode,
        key,
        bassOct,
        bar16,
        s16,
        t,
        sd,
        root,
        voicing,
        mix,
        f,
        tuningCents,
        stageFilterHz,
        songGain,
        soloActive,
        drumGain: layers.drums.enabled ? layers.drums.gain * songGain : 0,
      });
    }

    // ── 7. Weapons ARE the Melody (Stereo Call-and-Response + Lv 1→4+) ──────
    // In calm overworld menus (unless soloing a weapon in Audio Studio), equipped weapons
    // speak gently through `playOverworldLightNotes` above instead of repeating dense combat riffs.
    if (
      !mix.frozen &&
      !inZeroGAirPocket &&
      (!isOverworld || soloWeaponId !== null) &&
      (soloWeaponId !== null || (layers.weaponRiffs.enabled && layers.weaponRiffs.gain > 0))
    ) {
      const weaponGainBase = (soloWeaponId !== null ? Math.max(0.85, layers.weaponRiffs.gain) : layers.weaponRiffs.gain) * songGain;
      this.playWeaponMelody({
        pack,
        mode,
        key,
        phase,
        bar,
        bar16,
        s16,
        t,
        sd,
        root,
        voicing,
        mix,
        heat,
        soloWeaponId,
        f,
        tuningCents,
        stageFilterHz,
        weaponGainBase,
        riffVol: cfg.musicLayers.riffVol,
        riffHeat: cfg.musicLayers.riffHeat,
        soloActive,
        drumLayerEnabled: layers.drums.enabled && layers.drums.gain > 0,
      });
    }

    // ── 8. 1-Evo Soaring Solo & 2-Evo Stereo Dueling Solos ──────────────────
    if (!evoLayerEnabled) {
      this.duelStatus = 'none';
      this.lastSoloFreqA = null;
      this.lastSoloFreqB = null;
    } else {
      const evoScale = layers.evolutionLayer.gain * cfg.evolutions.layerGain * songGain * 1.42;
      this.playEvolutionSolos({
        pack,
        mode,
        key,
        activeEvos,
        bar,
        bar16,
        s16,
        t,
        sd,
        root,
        voicing,
        f,
        tuningCents,
        evoScale,
        flicker,
        overrides: cfg.evolutions.overrides,
      });
    }

    // ── 9. Crisp Combat Telemetry Alerts (always readable on top) ───────────
    this.playCombatAlerts({ mix, st, bar, s16, t, sd, root, f, songGain });
  }

  /**
   * Softly restore the current bar's pad chord after a main-thread stall skips past `s16 === 0`
   * so combat or menu harmony never drops out for an entire bar.
   */
  playCatchupPad(ctx: SynthwaveStepContext, remainingSteps: number): void {
    const { pack, step, t, sd, mix, env, slowMo } = ctx;
    if (remainingSteps <= 2) return;
    const cfg = getActiveAudioConfig();
    const songGain = cfg.soundtrack.songOverrides[pack.meta.id]?.gain ?? 1;
    const layers = cfg.musicLayers.layers;
    if (songGain <= 0.001 || !layers.pad.enabled || layers.pad.gain <= 0) return;

    const bar = Math.floor(step / 16);
    const bar16 = ((bar % 16) + 16) % 16;
    const mode: ModeName = pack.meta.mode;
    const rawKey = pack.key + mix.lift;
    const key = rawKey > 7 ? rawKey - 12 : rawKey;
    const root = synthwaveChordRoot(pack, bar16);
    const voicing = pack.voicings[bar16] ?? [0, 2, 4, 6];
    const pitchScale = slowMo < 0.99 ? 0.72 + 0.28 * slowMo : 1;
    const foldHz = cfg.buses.foldFreqHz;
    const f = (degree: number, octave: number): number =>
      foldFreq(degreeToFreq(mode, key, degree, octave) * pitchScale, foldHz);

    const phase = mix.battlePhase;
    const isOverworld = phase === 'overworld';
    const isIntro = phase === 'intro';
    const sectionB = phase === 'battle' && (bar16 >= 8 || env.intensity >= 0.65);
    const padLpHz = isOverworld
      ? pack.filterHz.overworld
      : isIntro
        ? pack.filterHz.intro
        : sectionB
          ? Math.round((pack.filterHz.battle + pack.filterHz.overdrive) * 0.5)
          : pack.filterHz.battle;
    const bassOct = resolveBassOctave(mode, key, root, pack.bassOctave);
    const padOct = resolvePadOctave(bassOct);
    const barSign = bar16 % 2 === 0 ? 1 : -1;
    const padDur = sd * Math.max(2, remainingSteps - 0.35);
    const padGain = layers.pad.gain * songGain * (isOverworld ? 1.4 : 1.55);
    const tones = voicing.length >= 5 ? [voicing[0], voicing[1], voicing[3]] : voicing.slice(0, 3);
    const pans = [0, -0.42 * barSign, 0.42 * barSign];

    for (let i = 0; i < tones.length; i++) {
      playSynthVoice(pack.padInst, f(root + tones[i], padOct), t, padDur, {
        vol: (i === 0 ? 0.54 : 0.44) * padGain,
        pan: pans[i] ?? 0,
        lpHz: padLpHz,
        detuneCents: pack.tuningCents + (i % 2 === 0 ? -4 : 4),
        sidechain: true,
        soft: true,
        leanHarmonics: true,
      });
    }
  }

  /** Level-aware, song-matched Tier B weapon sting when a weapon fires in combat. */
  playWeaponSting(ctx: SynthwaveStingContext): void {
    const { pack, weaponId, level, t, g, key, mode, root, gainScale, drumEnabled } = ctx;
    const cfg = getActiveAudioConfig();
    // Strict Tier B phone-speaker ceiling <= 2400 Hz
    const foldHz = Math.min(2400, cfg.buses.foldFreqHz);
    const songGain = cfg.soundtrack.songOverrides[pack.meta.id]?.gain ?? 1;
    if (songGain <= 0.001 || gainScale <= 0) return;

    const v = activeWeaponVoice(weaponId);
    const role = classifyWeaponRole(weaponId);
    const style = pack.weaponStyles[role];
    const primaryInst = resolveWeaponInstrument(v.inst, style);
    const motif = stingOf(v);
    const lv = Math.max(1, Math.min(4, Math.round(level)));
    const oct = Math.min(5, Math.max(3, v.octave));

    // Monotonic Lv 1 -> Lv 4 low-pass ceiling locked to the active song's warm palette (<= matchLpHz * 1.15)
    const maxStingLp = Math.round(pack.sfxPalette.matchLpHz * 1.15);
    const minStingLp = Math.min(Math.round(maxStingLp * 0.62), Math.round(style.baseLpHz * 1.1));
    const lpHz = Math.round(minStingLp + ((maxStingLp - minStingLp) * (lv - 1)) / 3);

    // Honor calibrated per-weapon gain directly (no compression undoing low-drum trims or quiet-pluck boosts),
    // decouple SFX stings from music-bed songOverrides gain, and apply gentle warmth-LPF, articulation &
    // substituted-timbre makeup so Lv 1..4 stings cut clearly above all 5 Synthwave battle songs (-16.4..-14.0 LUFS).
    const calibratedGain = Math.max(0.25, Math.min(2.0, gainScale));
    const registerComp = oct <= 3 ? 0.96 : 1.02;
    const artComp =
      style.articulation === 'staccato'
        ? 1.18
        : style.articulation === 'arp'
          ? 1.06
          : style.articulation === 'stab'
            ? 1.04
            : 0.95;
    const lpComp = Math.min(1.22, Math.max(0.94, Math.pow(2400 / Math.max(1200, lpHz), 0.28)));
    const styleNorm = 0.94 + (style.vol - 0.86) * 0.45;
    // Compensate when short plucked chip/chipSoft voices swap into a song's sustained synth/flute timbre
    const primaryPatch = getActiveInstrumentPatch(primaryInst);
    const swapComp =
      primaryInst !== v.inst
        ? primaryPatch.s >= 0.5 && primaryPatch.vol >= 0.2 && primaryPatch.osc !== 'pulse'
          ? 0.6
          : primaryPatch.d >= 0.5 && primaryPatch.osc !== 'pulse'
            ? 0.82
            : 1.0
        : 1;
    const vol = calibratedGain * registerComp * artComp * lpComp * styleNorm * swapComp * 1.46;
    const f = (deg: number, o = oct) => foldFreq(degreeToFreq(mode, key, deg, o), foldHz);
    const activeVoicing =
      ctx.voicing && ctx.voicing.length > 0
        ? ctx.voicing
        : (() => {
            const idx = pack.chords.indexOf(root);
            return idx >= 0 && pack.voicings[idx] ? pack.voicings[idx] : ([0, 2, 4] as const);
          })();
    const voicingPcs = activeVoicing.map((iv) => ((degreeToSemis(mode, root + iv) % 12) + 12) % 12);
    const isStingClean = (d: number): boolean => {
      if (pack.meta.id === 'cloudline-drift' && ((d % 7) + 7) % 7 === 5) return false;
      const pc = ((degreeToSemis(mode, d) % 12) + 12) % 12;
      if (voicingPcs.includes(pc)) return true;
      for (let i = 0; i < voicingPcs.length; i++) {
        const dist = (pc - voicingPcs[i] + 12) % 12;
        if (dist === 1 || dist === 11) return false;
      }
      return true;
    };
    const safeDeg = (deg: number, preferUp = false): number => {
      if (isStingClean(deg)) return deg;
      const offsets = preferUp ? [1, -1, 2, -2, 3, -3, 4] : [-1, 1, -2, 2, -3, 3, 4];
      for (const off of offsets) {
        if (isStingClean(deg + off)) return deg + off;
      }
      return root;
    };

    // Lv 1: clean 2-note motif in the weapon's OWN distinctive instrument; Lv 2+: full motif
    const steps = lv === 1 ? motif.slice(0, 2) : motif;
    const durScale = style.articulation === 'staccato' ? 2.25 : style.articulation === 'stab' ? 2.6 : 3.2;

    let prevBaseDeg: number | null = null;
    steps.forEach((step, i) => {
      const at = t + i * g * 0.9;
      let baseDeg = safeDeg(root + step);
      // Avoid accidental unison collapse + phase cancellation when a distinct step snaps onto the previous note
      if (i > 0 && prevBaseDeg !== null && step !== steps[i - 1] && baseDeg === prevBaseDeg) {
        const preferUp = step > steps[i - 1];
        const alt = safeDeg(root + step, preferUp);
        baseDeg = alt !== prevBaseDeg ? alt : safeDeg(baseDeg + (preferUp ? 2 : -2), preferUp);
      }
      prevBaseDeg = baseDeg;
      note(primaryInst, f(baseDeg), at, g * durScale, {
        vol: (0.64 + (lv - 1) * 0.05) * vol,
        pan: v.pan,
        bus: 'sfx',
        tier: 'B',
        space: 'sfxRoom',
        lpHz,
        detuneCents: pack.tuningCents,
      });

      // Lv 2: harmonic 5th accent on peak note
      if (lv === 2 && i === steps.length - 1) {
        note(primaryInst, f(safeDeg(baseDeg + 4, true)), at, g * durScale * 0.9, {
          vol: 0.34 * vol,
          pan: -v.pan * 0.6,
          bus: 'sfx',
          tier: 'B',
          space: 'sfxRoom',
          lpHz,
          detuneCents: pack.tuningCents,
        });
      }

      // Lv 3+: dual-voice stereo flare with song's overdriveInst harmonized a 3rd/5th up
      if (lv >= 3) {
        const harm = i % 2 === 0 ? 4 : 2;
        note(style.overdriveInst, f(safeDeg(baseDeg + harm, true)), at + 0.006, g * durScale * 0.95, {
          vol: (lv >= 4 ? 0.38 : 0.32) * vol,
          pan: -v.pan * 0.8,
          bus: 'sfx',
          tier: 'B',
          space: 'sfxRoom',
          lpHz: Math.min(maxStingLp, Math.round(lpHz * 1.08)),
          detuneCents: pack.tuningCents,
        });
      }

      // Lv 4+: full overdrive chordal shimmer + upper octave peak glint (explicitly filtered <= maxStingLp)
      if (lv >= 4 && i === steps.length - 1) {
        note(style.overdriveInst, f(safeDeg(baseDeg + 7, true)), at + g * 0.35, g * 4.2, {
          vol: 0.36 * vol,
          pan: v.pan * 0.5,
          bus: 'sfx',
          tier: 'B',
          space: 'sfxRoom',
          lpHz: maxStingLp,
          detuneCents: pack.tuningCents,
        });
      }
    });

    // Lv 3+: percussive song-matched accentDrum (or weapon's own drum), softened on velvet tracks (<= 3000 Hz)
    const isVelvetTrack = pack.sfxPalette.matchLpHz <= 3000;
    const resolveStingDrum = (d: DrumId): { id: DrumId; gainMult: number } => {
      const heavyDrum = d === 'taiko' || d === 'timpani' || d === 'thud' || d === 'gatedSnare';
      const baseMult = heavyDrum ? 0.84 : 1.0;
      if (!isVelvetTrack) return { id: d, gainMult: baseMult };
      if (d === 'crackle' || d === 'shaker' || d === 'tamb' || d === 'sleigh' || d === 'chain') {
        return { id: pack.sfxPalette.tapDrum, gainMult: 0.65 };
      }
      return { id: d, gainMult: baseMult };
    };
    if (drumEnabled && lv >= 3) {
      const hitDrum: DrumId | undefined = style.accentDrum ?? v.drum;
      if (hitDrum) {
        const resolved = resolveStingDrum(hitDrum);
        drum(resolved.id, t, (lv >= 4 ? 0.72 : 0.62) * calibratedGain * resolved.gainMult, 'sfx', v.pan, false, 'B');
      }
    } else if (drumEnabled && v.drum) {
      const resolved = resolveStingDrum(v.drum);
      drum(resolved.id, t, 0.64 * calibratedGain * resolved.gainMult, 'sfx', v.pan, false, 'B');
    }
  }

  // ─── Private Section Conductors ───────────────────────────────────────────

  private playDrums(opts: {
    pack: SongPack;
    phase: Mix['battlePhase'];
    sectionB: boolean;
    bar: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    mix: Mix;
    envDrums: number;
    drumLayerGain: number;
    inZeroGAirPocket: boolean;
    overworldLightSnare: boolean;
  }): void {
    const { pack, phase, sectionB, bar, bar16, s16, t, mix, envDrums, drumLayerGain, inZeroGAirPocket, overworldLightSnare } = opts;

    if (phase === 'overworld') {
      const calmScale = mix.arrangement === 'title' || mix.arrangement === 'story' ? 0.72 : 0.86;
      const g = drumLayerGain * calmScale;
      const kickTok = pack.drumPatterns.overworldKick[s16];
      if (kickTok === 'k' || kickTok === 'K' || kickTok === 'C') {
        const beatScale = s16 === 12 && (bar16 === 7 || bar16 === 15) ? 0.82 : 1;
        drum('synthKick', t, 0.34 * g * beatScale, 'music', 0, true);
        // Gentle cushion breathing sidechain on Beats 2 & 4 (zero pounding Beat 1!)
        chip.sidechainPump(t, pack.sidechainDepth * 0.22, pack.sidechainReleaseSec * 1.15);
      }
      if (overworldLightSnare) {
        const snareTok = pack.drumPatterns.overworldLightSnare[s16];
        const phraseSoft = s16 === 12 && (bar16 === 7 || bar16 === 15) ? 0.76 : 1;
        if (snareTok === 'b') drum('brushSnare', t, 0.38 * g * phraseSoft, 'music', s16 === 4 ? -0.12 : 0.12, true);
        else if (snareTok === 'h') drum('hat', t, 0.22 * g * phraseSoft, 'music', 0.2, true);
      }
      return;
    }

    if (phase === 'intro') {
      // Closer to Map than Battle: steady Beats 1 & 3 kicks + soft brushes + light tension hats
      // (reserving gated snares, claps, 16th hats, and open hats for full Battle punch!)
      const g = drumLayerGain * 0.8;
      const tok = pack.drumPatterns.intro[s16];
      if (tok === 'k' || tok === 'K' || tok === 'C') {
        drum('synthKick', t, 0.5 * g, 'music', 0, true);
        chip.sidechainPump(t, pack.sidechainDepth * 0.36, pack.sidechainReleaseSec * 1.15);
      }
      if (tok === 'K' || tok === 'C' || tok === 's') drum('gatedSnare', t, 0.42 * g, 'music', 0, true);
      if (tok === 'C' || tok === 'c') drum('clap', t, 0.34 * g, 'music', 0.15, true);
      if (tok === 'b') drum('brushSnare', t, 0.48 * g, 'music', s16 === 4 ? -0.1 : 0.1, true);
      if (tok === 'h') drum('hat', t, 0.32 * g, 'music', s16 % 4 === 2 ? 0.2 : -0.16, true);
      if (tok === 'o') drum('openHat', t, 0.36 * g, 'music', -0.2, true);
      return;
    }

    // Full Battle phase (Four-on-the-Floor + Sidechain Pump — hits exciting immediately at combo 0!)
    if (inZeroGAirPocket) return;

    const pattern = sectionB ? pack.drumPatterns.battleB : pack.drumPatterns.battleA;
    const tok = pattern[s16];
    const lvlScale = Math.max(0.9, Math.min(1.16, 0.9 + Math.min(3, envDrums) * 0.085));
    const g = drumLayerGain * lvlScale;

    if (tok === 'k' || tok === 'K' || tok === 'C') {
      drum('synthKick', t, 0.7 * g, 'music');
      chip.sidechainPump(t, pack.sidechainDepth * (sectionB ? 1.08 : 0.95), pack.sidechainReleaseSec);
    }
    if (tok === 'K' || tok === 'C' || tok === 's') {
      drum('gatedSnare', t, (sectionB ? 0.82 : 0.76) * g, 'music');
    }
    if (tok === 'C' || tok === 'c') {
      drum('clap', t, (sectionB ? 0.64 : 0.54) * g, 'music', s16 % 8 === 4 ? -0.2 : 0.2);
    }
    if (tok === 'b') drum('brushSnare', t, 0.62 * g, 'music', 0.1, true);
    if (tok === 'h') drum('hat', t, (sectionB ? 0.76 : 0.64) * g, 'music', s16 % 4 === 2 ? 0.24 : -0.14, true);
    if (tok === 'o') drum('openHat', t, (sectionB ? 0.78 : 0.66) * g, 'music', 0.28, true);

    // Major 8-bar section boundary crash
    if (s16 === 0 && bar > 0 && (bar16 === 0 || bar16 === 8)) {
      const crashVol = pack.transitionStyle === 'zeroGPhaser' || pack.transitionStyle === 'blipCascade' ? 0.34 : 0.52;
      drum('crash', t, crashVol * g, 'music', 0, true);
    }
  }

  private playTransitionFill(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    stageFilterHz: number;
    songGain: number;
    drumEnabled: boolean;
    drumGain: number;
  }): void {
    const { pack, mode, key, bar16, s16, t, sd, root, voicing, f, tuningCents, stageFilterHz, songGain, drumEnabled, drumGain } = opts;
    const isFinalBar = bar16 === 15;

    switch (pack.transitionStyle) {
      case 'tomAndStutter': {
        // Carpenter Brut Simmons tom slam + razor 16th glitch stutter on steps 14-15
        if (drumEnabled && (s16 === 10 || s16 === 12 || s16 === 13)) {
          drum('synthTom', t, (0.68 + (s16 - 10) * 0.08) * drumGain, 'music', (s16 - 11.5) * 0.35);
        }
        if (s16 === 14 || s16 === 15) {
          if (drumEnabled) {
            drum('gatedSnare', t, 0.72 * drumGain, 'music', s16 === 14 ? -0.35 : 0.35);
            if (isFinalBar) drum('clap', t + sd * 0.5, 0.55 * drumGain, 'music', 0);
          }
          const stabDeg = conformChordDegree(mode, root, voicing, root + (s16 === 14 ? 4 : 7), pack.meta.id);
          playSynthVoice(pack.chorusInst, f(stabDeg, 4), t, sd * 0.48, {
            vol: 0.44 * songGain,
            pan: s16 === 14 ? -0.45 : 0.45,
            lpHz: Math.min(7200, stageFilterHz * 1.4),
            detuneCents: tuningCents,
          });
        }
        return;
      }
      case 'blipCascade': {
        // Emil Rottmayer cascading descending resonant synth-blip turnaround (chord-conformed & fold-safe!)
        if (s16 >= 10) {
          const descent = [9, 7, 6, 4, 2, 0][s16 - 10] ?? 0;
          const deg = conformChordDegree(mode, root, voicing, root + descent, pack.meta.id);
          const hiOct = safePhraseOctave(mode, key, root + 9, 5, 96);
          const pan = -0.6 + ((s16 - 10) / 5) * 1.2;
          playSynthVoice(pack.arpInst, f(deg, hiOct), t, sd * 0.85, {
            vol: (0.42 + (isFinalBar ? 0.1 : 0)) * songGain,
            pan,
            space: 'echo',
            lpHz: Math.min(5400, stageFilterHz * 1.35),
            detuneCents: tuningCents,
            soft: true,
          });
        }
        if (drumEnabled && isFinalBar && (s16 === 13 || s16 === 15)) {
          drum('brushSnare', t, 0.52 * drumGain, 'music', 0, true);
        }
        return;
      }
      case 'simmonsTom': {
        // Quixotic Highway Violence sweeping stereo Simmons tom cascade
        const startStep = isFinalBar ? 8 : 11;
        if (drumEnabled && s16 >= startStep) {
          const progress = (s16 - startStep) / Math.max(1, 15 - startStep);
          drum('synthTom', t, (0.58 + progress * 0.36) * drumGain, 'music', -0.65 + progress * 1.3);
          if (isFinalBar && s16 === 15) {
            drum('gatedSnare', t, 0.82 * drumGain, 'music');
          }
        }
        return;
      }
      case 'funkTom': {
        // Miami boogie syncopated gated tom + handclap turnaround
        if (drumEnabled) {
          if (s16 === 11 || s16 === 12 || s16 === 14) {
            drum('synthTom', t, 0.72 * drumGain, 'music', s16 === 11 ? -0.45 : s16 === 12 ? 0 : 0.45);
          }
          if (s16 === 15) {
            drum('clap', t, 0.78 * drumGain, 'music', 0.2);
            drum('openHat', t, 0.62 * drumGain, 'music', -0.25);
          }
        }
        return;
      }
      case 'zeroGPhaser': {
        // Voyager Intelestellar zero-G air pocket: beats 3-4 beatless starlight phaser bloom
        if (s16 === 8) {
          chip.noise({
            at: t,
            dur: sd * 7.8,
            vol: 0.24 * songGain,
            filter: 420,
            sweepTo: 3600,
            type: 'bandpass',
            attack: sd * 5.2,
            bus: 'music',
            space: 'hall',
            soft: true,
          });
        }
        if (s16 >= 8) {
          const idx = s16 - 8;
          const chordThirdOrSus = voicing[1] ?? 2;
          const starDeg = [0, chordThirdOrSus, 4, 6, 8, 10, 11, 14][idx] ?? 7;
          const deg = conformChordDegree(mode, root, voicing, root + starDeg, pack.meta.id);
          const phaserOct = safePhraseOctave(mode, key, root + 14, 4, 96);
          const pan = -0.65 + (idx / 7) * 1.3;
          playSynthVoice(pack.arpInst, f(deg, phaserOct), t, sd * 1.25, {
            vol: (0.36 + idx * 0.03) * songGain,
            pan,
            space: 'echo',
            lpHz: 1400 + idx * 420,
            detuneCents: tuningCents,
            soft: true,
          });
        }
        return;
      }
    }
  }

  /**
   * Gentle, sparse, non-repetitive menu/overworld melodic droplets.
   *
   * Plays very light off-beat notes that float in the open air between Beats 2 & 4,
   * colored by whichever weapon instrument(s) the player currently has equipped (or
   * the active song's own gentle signature instruments before weapons are equipped),
   * unfolding across a 48-bar (3×16) breathing phrase arc with deliberate silent bars.
   */
  private playOverworldLightNotes(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    bar: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    mix: Mix;
    menuWeapons?: readonly string[];
    heat: ReadonlyMap<string, number>;
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    songGain: number;
    arpLayerGain: number;
    weaponLayerGain: number;
  }): void {
    const {
      pack,
      mode,
      key,
      bar,
      bar16,
      s16,
      t,
      sd,
      root,
      voicing,
      mix,
      menuWeapons,
      heat,
      f,
      tuningCents,
      songGain,
      arpLayerGain,
      weaponLayerGain,
    } = opts;
    if (songGain <= 0.01) return;

    // 48-bar (3×16) breathing rhythm map: open off-beat notes with deliberate silent bars (7, 15, and cycle-1 3/11)
    const phraseBar = bar16 % 4;
    const quarter = Math.floor(bar16 / 4) % 4;
    const cycle = Math.floor(bar / 16) % 3;

    let slotIdx = -1;
    if (phraseBar === 0) {
      if (quarter === 2) {
        slotIdx = s16 === 2 ? 0 : s16 === 6 ? 1 : s16 === 14 ? 2 : -1;
      } else {
        slotIdx = s16 === 2 ? 0 : s16 === 10 ? 1 : -1;
      }
    } else if (phraseBar === 1) {
      if (quarter === 1) {
        // Bar 5: quiet single-note pickup setting up the Bar-6 sunset lift
        slotIdx = s16 === 14 ? 0 : -1;
      } else {
        slotIdx = s16 === 6 ? 0 : s16 === 14 ? 1 : -1;
      }
    } else if (phraseBar === 2) {
      if (cycle === 2) {
        slotIdx = s16 === 2 ? 0 : s16 === 14 ? 1 : -1;
      } else {
        slotIdx = s16 === 2 ? 0 : s16 === 8 ? 1 : s16 === 14 ? 2 : -1;
      }
    } else {
      // Bars 7 & 15: complete breathing silence in the upper layer; Bars 3 & 11: optional single trailing breath
      if (bar16 === 7 || bar16 === 15 || cycle === 1) return;
      slotIdx = s16 === 10 ? 0 : -1;
    }
    if (slotIdx < 0) return;

    // Resolve active instrument(s): player's equipped weapons first, else the active song's gentle palette
    const activeWeaponList = mix.weapons.length > 0 ? mix.weapons : menuWeapons ?? [];
    const uniqueWeapons: string[] = [];
    for (let i = 0; i < activeWeaponList.length; i++) {
      const id = activeWeaponList[i];
      if (!uniqueWeapons.includes(id)) uniqueWeapons.push(id);
    }

    let inst: InstrumentId;
    let preferredOct: number;
    let motifSteps: readonly number[];
    let baseVol: number;
    let lpCap: number;
    let pan: number;

    if (uniqueWeapons.length > 0) {
      if (weaponLayerGain <= 0) return;
      // Prioritize a newly equipped/swapped weapon immediately; otherwise rotate calmly across equipped weapons
      let chosenId = uniqueWeapons[bar % uniqueWeapons.length];
      let bestHeat = 0.1;
      for (let i = 0; i < uniqueWeapons.length; i++) {
        const wid = uniqueWeapons[i];
        const h = heat.get(wid) ?? 0;
        if (h > bestHeat) {
          bestHeat = h;
          chosenId = wid;
        }
      }
      const wv = activeWeaponVoice(chosenId);
      if (!wv.enabled || !wv.riffEnabled || wv.gain <= 0) return;
      const role = classifyWeaponRole(chosenId);
      const style = pack.weaponStyles[role];
      inst = resolveWeaponInstrument(wv.inst, style);
      // Keep low-register weapons (octave 2–3 like brass/horn/sub) lifted to gentle mid-register (4) so they stay light
      preferredOct = Math.max(4, Math.min(5, wv.octave <= 3 ? 4 : wv.octave));
      motifSteps = stingOf(wv);
      const hotBoost = bestHeat > 0.1 ? 1 + Math.min(0.28, bestHeat * 0.32) : 1;
      baseVol = 0.34 * Math.min(1.15, wv.gain) * Math.min(1.1, weaponLayerGain) * songGain * hotBoost;
      lpCap = Math.min(1850, Math.round(pack.filterHz.overworld * 2.5));
      pan = (slotIdx % 2 === 0 ? 1 : -1) * Math.max(0.22, Math.min(0.46, Math.abs(wv.pan) * 0.75));
    } else {
      if (arpLayerGain <= 0) return;
      const pal = pack.sfxPalette;
      const songInsts: InstrumentId[] = [pal.sparkleInst];
      if (!songInsts.includes(pal.chordInst)) songInsts.push(pal.chordInst);
      if (!songInsts.includes(pal.bellInst)) songInsts.push(pal.bellInst);
      inst = songInsts[(Math.floor(bar / 2) + slotIdx) % songInsts.length];
      preferredOct = Math.max(4, Math.min(5, pal.chimeOctave));
      motifSteps = voicing;
      baseVol = 0.3 * Math.min(1.15, arpLayerGain * 0.65) * songGain;
      lpCap = Math.min(1900, Math.round(pack.filterHz.overworld * 2.6));
      pan = ((bar16 + slotIdx) % 2 === 0 ? -1 : 1) * 0.38;
    }

    // Vary melodic contour across the 3 16-bar cycles so phrases stay fresh across 48 bars
    const v0 = voicing[0] ?? 0;
    const v1 = voicing[1] ?? 2;
    const v2 = voicing[2] ?? 4;
    const v3 = voicing[3] ?? 6;
    const v4 = voicing[4] ?? 8;
    const contourSets: readonly (readonly number[])[] = [
      [v1, v2, v3],
      [v2, v4, v1 + 7],
      [v3, v2, v0 + 7],
    ];
    const contour = contourSets[cycle];
    const motifPick = motifSteps[(slotIdx + bar16 + cycle) % Math.max(1, motifSteps.length)] ?? v2;
    const chosenOffset = phraseBar === 1 ? contour[(2 - slotIdx + 3) % 3] : (slotIdx === 0 ? motifPick : contour[slotIdx % 3]);
    const deg = conformChordDegree(mode, root, voicing, root + chosenOffset, pack.meta.id);
    const oct = safePhraseOctave(mode, key, deg, preferredOct, 93);

    // Gentle sunrise bloom on Bar 6 / Bar 14; slightly softer inner notes on title/story screens
    const screenScale = mix.arrangement === 'title' || mix.arrangement === 'story' ? 0.86 : 1;
    const liftBright = bar16 === 5 || bar16 === 6 || bar16 === 14 ? 1.14 : 1;
    const dur = sd * (phraseBar === 3 ? 2.6 : slotIdx === 2 ? 2.2 : 1.75);

    playSynthVoice(inst, f(deg, oct), t, dur, {
      vol: baseVol * screenScale * (slotIdx === 0 ? 1 : 0.86),
      pan,
      space: 'echo',
      lpHz: Math.min(2200, Math.round(lpCap * liftBright)),
      detuneCents: tuningCents,
      sidechain: false,
      soft: true,
      leanHarmonics: true,
    });
  }

  /**
   * Before-Battle "Intro Spice" layer: introduces a fresh, genre-authentic
   * anticipation instrument across all 5 songs the moment the player enters
   * Before Battle (same BPM, noticeably spicier than calm Overworld).
   */
  private playIntroSpice(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    stageFilterHz: number;
    songGain: number;
  }): void {
    const { pack, mode, key, bar16, s16, t, sd, root, voicing, f, tuningCents, stageFilterHz, songGain } = opts;
    if (songGain <= 0.01) return;

    switch (pack.signatureHook) {
      case 'horrorOrgan': {
        // Velvet Guillotine: restrained ominous darksynth organ whisper on odd bars
        if (bar16 % 2 === 1 && s16 === 14) {
          const raw = root + (voicing[2] ?? 4);
          const deg = conformChordDegree(mode, root, voicing, raw, pack.meta.id);
          playSynthVoice('organ', f(deg, 4), t, sd * 1.4, {
            vol: 0.24 * songGain,
            pan: 0.38,
            space: 'hall',
            lpHz: Math.min(2200, stageFilterHz * 1.15),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        return;
      }
      case 'starlightBlip': {
        // Cloudline Drift: single gentle dreamy cassette celesta glint on odd bars
        if (bar16 % 2 === 1 && s16 === 14) {
          const raw = root + (voicing[2] ?? 4);
          const deg = conformChordDegree(mode, root, voicing, raw, pack.meta.id);
          const hiOct = safePhraseOctave(mode, key, root + (voicing[2] ?? 4), 5, 96);
          playSynthVoice('celesta', f(deg, hiOct), t, sd * 1.6, {
            vol: 0.3 * songGain,
            pan: 0.42,
            space: 'echo',
            lpHz: Math.min(2200, stageFilterHz * 1.2),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        return;
      }
      case 'outrunBrass': {
        // Redline Interceptor: distant horizon brass whisper every 4th bar + subtle odd-bar radar glint
        if (bar16 % 4 === 2 && s16 === 0) {
          const deg = conformChordDegree(mode, root, voicing, root, pack.meta.id);
          playSynthVoice('retroBrass', f(deg, 4), t, sd * 2.6, {
            vol: 0.22 * songGain,
            pan: -0.34,
            space: 'hall',
            lpHz: Math.min(2200, stageFilterHz * 1.15),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        } else if (bar16 % 2 === 1 && s16 === 14) {
          const deg = conformChordDegree(mode, root, voicing, root + 4, pack.meta.id);
          playSynthVoice('cosmicLead', f(deg, 4), t, sd * 1.1, {
            vol: 0.2 * songGain,
            pan: 0.4,
            space: 'echo',
            lpHz: Math.min(2400, stageFilterHz * 1.15),
            detuneCents: tuningCents,
            soft: true,
          });
        }
        return;
      }
      case 'vocalChop': {
        // Sunset Boulevard: light muted funkGuitar offbeat pulse on odd bars (reserving full chops for Battle!)
        if (bar16 % 2 === 1 && (s16 === 6 || s16 === 14)) {
          const raw = root + (voicing[s16 === 6 ? 1 : 2] ?? 2);
          const deg = conformChordDegree(mode, root, voicing, raw, pack.meta.id);
          playSynthVoice('funkGuitar', f(deg, 4), t, sd * 0.72, {
            vol: 0.22 * songGain,
            pan: s16 === 6 ? -0.42 : 0.42,
            space: 'room',
            lpHz: Math.min(2200, stageFilterHz * 1.15),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        return;
      }
      case 'cosmicArp': {
        // Orbital Drift: single floating stereo glass harmonic on odd bars
        if (bar16 % 2 === 1 && s16 === 10) {
          const raw = root + 7;
          const deg = conformChordDegree(mode, root, voicing, raw, pack.meta.id);
          const hiOct = safePhraseOctave(mode, key, root + 7, 5, 96);
          playSynthVoice('glass', f(deg, hiOct), t, sd * 2.0, {
            vol: 0.22 * songGain,
            pan: -0.44,
            space: 'echo',
            lpHz: Math.min(2200, stageFilterHz * 1.2),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        return;
      }
    }
  }

  private playSignatureHook(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    stageFilterHz: number;
    songGain: number;
    sectionB: boolean;
  }): void {
    const { pack, mode, key, bar16, s16, t, sd, root, voicing, f, tuningCents, stageFilterHz, songGain, sectionB } = opts;
    if (songGain <= 0.01) return;

    switch (pack.signatureHook) {
      case 'horrorOrgan': {
        if ((bar16 === 3 || bar16 === 11) && (s16 === 0 || s16 === 3 || s16 === 6)) {
          const raw = root + (s16 === 0 ? 4 : s16 === 3 ? (voicing[1] ?? 2) : 0);
          const deg = conformChordDegree(mode, root, voicing, raw, pack.meta.id);
          playSynthVoice('organ', f(deg, 4), t, sd * 1.8, {
            vol: 0.36 * songGain,
            pan: s16 === 3 ? 0.38 : -0.38,
            lpHz: Math.min(4800, stageFilterHz * 1.15),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        return;
      }
      case 'starlightBlip': {
        if ((bar16 === 3 || bar16 === 5 || bar16 === 11) && (s16 === 12 || s16 === 14 || s16 === 15)) {
          const raw = root + (s16 === 12 ? 7 : s16 === 14 ? (voicing[1] ?? 2) + 7 : 11);
          const deg = conformChordDegree(mode, root, voicing, raw, pack.meta.id);
          const hiOct = safePhraseOctave(mode, key, root + 11, 5, 96);
          playSynthVoice('celesta', f(deg, hiOct), t, sd * 1.3, {
            vol: 0.32 * songGain,
            pan: s16 === 14 ? 0.5 : -0.45,
            space: 'echo',
            detuneCents: tuningCents,
            soft: true,
          });
        }
        return;
      }
      case 'outrunBrass': {
        if ((bar16 === 0 || bar16 === 8 || bar16 === 12) && s16 === 0) {
          for (const d of [0, 4]) {
            const deg = conformChordDegree(mode, root, voicing, root + d, pack.meta.id);
            playSynthVoice('retroBrass', f(deg, 4), t, sd * 3.2, {
              vol: (sectionB ? 0.42 : 0.32) * songGain,
              pan: d === 0 ? -0.35 : 0.35,
              lpHz: Math.min(6200, stageFilterHz * 1.2),
              detuneCents: tuningCents,
              sidechain: true,
              soft: true,
            });
          }
        }
        return;
      }
      case 'vocalChop': {
        if (bar16 % 2 === 1 && (s16 === 2 || s16 === 6 || s16 === 11 || s16 === 14)) {
          const high = s16 === 2 || s16 === 11;
          const raw = root + (high ? (voicing[3] ?? 6) : (voicing[1] ?? 2));
          const deg = conformChordDegree(mode, root, voicing, raw, pack.meta.id);
          const oct = high ? safePhraseOctave(mode, key, deg, 5, 96) : 4;
          playSynthVoice('vocalChop', f(deg, oct), t, sd * 1.1, {
            vol: (sectionB ? 0.44 : 0.34) * songGain,
            pan: high ? 0.45 : -0.45,
            space: 'hall',
            lpHz: Math.min(5400, stageFilterHz * 1.25),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        return;
      }
      case 'cosmicArp': {
        if (bar16 % 4 === 2 && s16 % 4 === 2) {
          const upperTone = (voicing[1] ?? 2) + 7;
          const raw = root + ([4, 7, upperTone, 11][Math.floor(s16 / 4) % 4] ?? 7);
          const deg = conformChordDegree(mode, root, voicing, raw, pack.meta.id);
          const hiOct = safePhraseOctave(mode, key, root + 11, 5, 96);
          playSynthVoice('glass', f(deg, hiOct), t, sd * 2.4, {
            vol: 0.28 * songGain,
            pan: s16 % 8 === 2 ? -0.52 : 0.52,
            space: 'echo',
            detuneCents: tuningCents,
            soft: true,
          });
        }
        return;
      }
    }
  }

  private playPassivesAndHotStreak(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    bassOct: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    mix: Mix;
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    stageFilterHz: number;
    songGain: number;
    soloActive: boolean;
    drumGain: number;
  }): void {
    const { pack, mode, key, bassOct, bar16, s16, t, sd, root, voicing, mix, f, tuningCents, stageFilterHz, songGain, soloActive, drumGain } = opts;

    // Hot Streak: electric 16th offbeat shimmer hat + bar-downbeat voicing-locked chordal sparkle!
    if (mix.hotStreak) {
      if (drumGain > 0 && s16 % 2 === 1 && mix.battlePhase === 'battle') {
        drum('hat', t, 0.34 * drumGain, 'music', s16 % 4 === 1 ? -0.46 : 0.46, true);
      }
      if (s16 === 0) {
        const sparkA = conformChordDegree(mode, root, voicing, root + 7, pack.meta.id);
        const sparkB = conformChordDegree(mode, root, voicing, root + (voicing[1] ?? 2) + 7, pack.meta.id, true);
        const hiOct = safePhraseOctave(mode, key, Math.max(sparkA, sparkB), 5, 96);
        playSynthVoice(pack.arpInst, f(sparkA, hiOct), t, sd * 1.6, {
          vol: 0.34 * songGain,
          pan: -0.42,
          space: 'echo',
          detuneCents: tuningCents,
          soft: true,
        });
        playSynthVoice(pack.arpInst, f(sparkB, hiOct), t + sd * 0.5, sd * 1.6, {
          vol: 0.3 * songGain,
          pan: 0.42,
          space: 'echo',
          detuneCents: tuningCents,
          soft: true,
        });
      }
    }

    const pCount = mix.passives.length;
    if (pCount <= 0) return;

    // Tier 1 passive (1+): warm off-beat chorusInst rhythmic comping on 2& and 4&
    if (s16 === 6 || s16 === 14) {
      const rawComp = root + (s16 === 6 ? (voicing[1] ?? 2) : (voicing[2] ?? 4));
      const compDeg = conformChordDegree(mode, root, voicing, rawComp, pack.meta.id);
      playSynthVoice(pack.chorusInst, f(compDeg, 4), t, sd * 1.25, {
        vol: (soloActive ? 0.22 : 0.34) * songGain,
        pan: s16 === 6 ? -0.36 : 0.36,
        lpHz: Math.min(4200, stageFilterHz * 0.88),
        detuneCents: tuningCents,
        sidechain: true,
        soft: true,
      });
    }

    // Tier 2 passives (2+): shimmering harmonic counter-arpeggios on off-16ths (chord-conformed & fold-safe!)
    if (pCount >= 2 && (s16 === 3 || s16 === 7 || s16 === 11 || s16 === 15)) {
      const idx = Math.floor(s16 / 4);
      const stepDeg = [4, 6, 8, 7][idx] ?? 4;
      const deg = conformChordDegree(mode, root, voicing, root + stepDeg, pack.meta.id);
      const hiOct = safePhraseOctave(mode, key, root + 9, 5, 96);
      playSynthVoice(pack.arpInst, f(deg, hiOct), t, sd * 0.9, {
        vol: (soloActive ? 0.18 : 0.28) * songGain,
        pan: idx % 2 === 0 ? 0.54 : -0.54,
        space: 'echo',
        lpHz: Math.min(5600, stageFilterHz * 1.1),
        detuneCents: tuningCents,
        soft: true,
      });
    }

    // Tier 3 passives (3+): triumphant octave sub-bloom on even bar downbeats
    if (pCount >= 3 && s16 === 0 && bar16 % 2 === 0) {
      note('sub', f(root, bassOct), t, sd * 4, {
        vol: 0.34 * songGain,
        sidechain: true,
        soft: true,
      });
      const bloomDeg = conformChordDegree(mode, root, voicing, root + 4, pack.meta.id);
      playSynthVoice(pack.padInst, f(bloomDeg, 4), t, sd * 7.5, {
        vol: 0.28 * songGain,
        pan: 0,
        space: 'hall',
        lpHz: stageFilterHz,
        detuneCents: tuningCents,
        sidechain: true,
        soft: true,
      });
    }
  }

  private playWeaponMelody(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    phase: Mix['battlePhase'];
    bar: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    mix: Mix;
    heat: ReadonlyMap<string, number>;
    soloWeaponId: string | null;
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    stageFilterHz: number;
    weaponGainBase: number;
    riffVol: number;
    riffHeat: number;
    soloActive: boolean;
    drumLayerEnabled: boolean;
  }): void {
    const {
      pack,
      mode,
      key,
      phase,
      bar,
      s16,
      t,
      sd,
      root,
      voicing,
      mix,
      heat,
      soloWeaponId,
      f,
      tuningCents,
      weaponGainBase,
      riffVol,
      riffHeat,
      soloActive,
      drumLayerEnabled,
    } = opts;

    // Collect up to 6 unique equipped weapons (or the single soloed weapon in Audio Studio)
    let activeIds: string[];
    if (soloWeaponId) {
      activeIds = [soloWeaponId];
    } else {
      const unique: string[] = [];
      for (const id of mix.weapons) {
        if (!unique.includes(id)) unique.push(id);
      }
      if (unique.length === 0) return;
      if (unique.length <= 6) {
        activeIds = unique;
      } else {
        // Prioritize hot weapons while rotating any overflow beyond 6 across bars
        const sorted = [...unique].sort((a, b) => (heat.get(b) ?? 0) - (heat.get(a) ?? 0));
        const hot = sorted.filter(id => (heat.get(id) ?? 0) > 0.2).slice(0, 2);
        const rest = unique.filter(id => !hot.includes(id));
        const rot = Math.floor(bar / 2) % Math.max(1, rest.length);
        const rotated = [...rest.slice(rot), ...rest.slice(0, rot)];
        activeIds = [...hot, ...rotated].slice(0, 6);
      }
    }

    const isCalmPreview = phase === 'intro' || phase === 'overworld';
    const count = activeIds.length;
    const ensembleScale = isCalmPreview ? 1 / Math.sqrt(Math.max(1, count)) : 1;
    const comboBoost =
      phase === 'battle'
        ? mix.hotStreak
          ? 1.12
          : mix.combo >= 3
            ? 1.07
            : 1
        : 1;
    const phaseGain = soloWeaponId
      ? 1.4
      : phase === 'overworld'
        ? 0.72 * ensembleScale
        : phase === 'intro'
          ? 0.96 * ensembleScale
          : 1.68 * comboBoost;
    const evoDuck = soloActive && !soloWeaponId ? 0.72 : 1;
    const secondHalf = s16 >= 8;
    const oddBar = bar % 2 === 1;
    const swapHalves = Math.floor(bar / 2) % 2 === 1;
    const calmSpread5 = [-0.58, 0.58, -0.32, 0.32, 0] as const;
    const calmSpread6 = [-0.62, 0.62, -0.38, 0.38, -0.14, 0.14] as const;

    for (let idx = 0; idx < count; idx++) {
      const id = activeIds[idx];
      const wv = activeWeaponVoice(id);
      if (!wv.enabled || !wv.riffEnabled || wv.gain <= 0) continue;

      const wHeat = heat.get(id) ?? 0;
      const hasNotesFirstHalf =
        /[0-9]/.test(wv.riff.slice(0, 8)) || Boolean(wv.beat && /[xo]/.test(wv.beat.slice(0, 8)));
      const hasNotesSecondHalf =
        /[0-9]/.test(wv.riff.slice(8, 16)) || Boolean(wv.beat && /[xo]/.test(wv.beat.slice(8, 16)));
      const resolveHalfOwnership = (assignedSecondHalf: boolean): boolean => {
        if (hasNotesFirstHalf && !hasNotesSecondHalf) return !secondHalf;
        if (!hasNotesFirstHalf && hasNotesSecondHalf) return secondHalf;
        return assignedSecondHalf ? secondHalf : !secondHalf;
      };

      // In Before Battle (`intro`) / Camp Armory (`overworld`) loadout previews,
      // EVERY equipped weapon (1-6) repeats its complete riff calmly on every bar so
      // swapping any weapon adds/removes a distinct, continuous repeating instrument.
      // In Active Battle, multiple weapons interlock in stereo call-and-response
      // while protecting half-bar-only riffs across 2, 3, 4, 5, AND 6-weapon loadouts!
      let ownsSlot = false;
      let pan = wv.pan;
      let slotScale = 1;

      if (isCalmPreview || count === 1) {
        ownsSlot = true;
        if (isCalmPreview && count >= 5) {
          const spread = count === 5 ? calmSpread5 : calmSpread6;
          pan = spread[idx] ?? Math.max(-0.56, Math.min(0.56, wv.pan * 0.85));
        } else {
          pan = Math.max(-0.56, Math.min(0.56, wv.pan * 0.85));
        }
        // Newly added weapon gets a gentle welcoming spotlight bloom
        if (isCalmPreview && wHeat > 0.05) {
          slotScale = 1 + Math.min(0.38, wHeat * 0.45);
        }
      } else if (count === 2) {
        const isCallOwner = (idx === 0) !== swapHalves;
        ownsSlot = resolveHalfOwnership(!isCallOwner);
        pan = idx === 0 ? -0.44 : 0.44;
      } else if (count === 3) {
        const leadA = bar % 3;
        const leadB = (bar + 1) % 3;
        if (idx === leadA) {
          ownsSlot = resolveHalfOwnership(false);
          pan = -0.5;
        } else if (idx === leadB) {
          ownsSlot = resolveHalfOwnership(true);
          pan = 0.5;
        } else if (wHeat >= 0.4 || s16 === 4 || s16 === 12) {
          ownsSlot = true;
          pan = 0;
          slotScale = 0.62;
        }
      } else if (count === 4) {
        // 4 weapons: Pair (0,1) trades on even bars; Pair (2,3) trades on odd bars,
        // alternating halves every 2 bars and preserving all half-bar-only riffs.
        const inActivePair = oddBar ? idx >= 2 : idx < 2;
        const isLeft = idx % 2 === 0;
        const assignedSecondHalf = swapHalves ? isLeft : !isLeft;
        if (inActivePair) {
          ownsSlot = resolveHalfOwnership(assignedSecondHalf);
          pan = isLeft ? -0.52 : 0.52;
        } else if (wHeat >= 0.45) {
          ownsSlot = resolveHalfOwnership(assignedSecondHalf);
          pan = isLeft ? -0.34 : 0.34;
          slotScale = 0.68;
        }
      } else {
        // 5-6 weapons: alternate full trios every bar (even bars: slots 0,1,2; odd bars: slots 3,4,5)
        // with balanced L/R/Center stereo staging + hot override so all 6 distinct weapon instruments
        // shine inside a single ~3.2s spotlight beat while staying safely within MAX_VOICES (56).
        const inActiveTrio = oddBar ? idx >= 3 : idx < 3;
        const trioIdx = idx % 3;
        const activeGroupSize = oddBar ? count - 3 : 3;
        if (inActiveTrio) {
          if (trioIdx === 0) {
            ownsSlot = resolveHalfOwnership(swapHalves);
            pan = activeGroupSize === 2 ? -0.52 : -0.56;
            slotScale = activeGroupSize === 2 ? 0.9 : 0.84;
          } else if (trioIdx === 1) {
            ownsSlot = resolveHalfOwnership(!swapHalves);
            pan = activeGroupSize === 2 ? 0.52 : 0.56;
            slotScale = activeGroupSize === 2 ? 0.9 : 0.84;
          } else {
            ownsSlot = true;
            pan = 0;
            slotScale = 0.72;
          }
        } else if (wHeat >= 0.45) {
          ownsSlot = resolveHalfOwnership(trioIdx === 1 ? !swapHalves : swapHalves);
          pan = trioIdx === 0 ? -0.34 : trioIdx === 1 ? 0.34 : 0;
          slotScale = 0.58;
        }
      }

      if (!ownsSlot) continue;

      const role = classifyWeaponRole(id);
      const style = pack.weaponStyles[role];
      const primaryInst = resolveWeaponInstrument(wv.inst, style);
      const primaryOctave = Math.max(2, Math.min(5, wv.octave));
      const baseLv = mix.weaponLevels[id] ?? 1;
      const perfLevel = isCalmPreview
        ? Math.max(1, Math.min(2, Math.round(baseLv)))
        : Math.max(
            1,
            Math.min(4, Math.round(baseLv) + (wHeat >= 0.65 ? 1 : 0) + (mix.combo >= 5 ? 1 : 0))
          );

      this.playWeaponRiffStep({
        pack,
        mode,
        key,
        phase,
        style,
        primaryInst,
        primaryOctave,
        riff: wv.riff,
        beat: wv.beat,
        drum1: wv.drum,
        drum2: wv.drum2,
        calmPreview: isCalmPreview,
        s16,
        t,
        sd,
        root,
        voicing,
        perfLevel,
        pan,
        vol:
          (riffVol + riffHeat * wHeat) *
          Math.min(1.15, style.vol) *
          Math.min(1.2, wv.gain) *
          weaponGainBase *
          phaseGain *
          evoDuck *
          slotScale,
        f,
        tuningCents,
        soloActive,
        drumAllowed: drumLayerEnabled && wv.drumEnabled,
      });
    }
  }

  private playWeaponRiffStep(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    phase: Mix['battlePhase'];
    style: SongWeaponStyle;
    primaryInst: InstrumentId;
    primaryOctave: number;
    riff: string;
    beat?: string;
    drum1?: DrumId;
    drum2?: DrumId;
    calmPreview: boolean;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    perfLevel: number;
    pan: number;
    vol: number;
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    soloActive: boolean;
    drumAllowed: boolean;
  }): void {
    const {
      pack,
      mode,
      key,
      phase,
      style,
      primaryInst,
      primaryOctave,
      riff,
      beat,
      drum1,
      drum2,
      calmPreview,
      s16,
      t,
      sd,
      root,
      voicing,
      perfLevel,
      pan,
      vol,
      f,
      tuningCents,
      soloActive,
      drumAllowed,
    } = opts;
    if (vol <= 0.005) return;

    // Weapon's OWN signature percussion pattern (e.g. Blast Powder timpani, War Drum taiko,
    // Snowball sleigh, Flint Spark crackle, Pinata shaker) repeats cleanly across all levels
    // and clearly inside Before Battle loadout previews!
    if (drumAllowed && beat) {
      const bCh = beat[s16];
      const drumScale =
        phase === 'overworld'
          ? 0.38
          : phase === 'intro'
            ? 0.4
            : [0.58, 0.68, 0.78, 0.88][perfLevel - 1] ?? 0.68;
      if (bCh === 'x' && drum1) {
        drum(drum1, t, Math.min(0.68, vol * drumScale), 'music', pan, phase === 'overworld' || perfLevel <= 2);
      } else if (bCh === 'o' && drum2) {
        drum(drum2, t, Math.min(0.62, vol * drumScale * 0.92), 'music', pan, phase === 'overworld' || perfLevel <= 2);
      }
    }

    const ch = riff[s16];
    const isNote = ch !== undefined && ch >= '0' && ch <= '9';
    if (!isNote) {
      // Lv 4 Overdrive: tasteful passing-tone grace flourish on open gap right after a strong note
      if (!calmPreview && perfLevel >= 4 && !soloActive && s16 > 0 && s16 % 4 === 1 && ch === '.') {
        const prev = riff[s16 - 1];
        if (prev >= '0' && prev <= '9') {
          const deg = prev.charCodeAt(0) - 48;
          const passDeg = conformChordDegree(mode, root, voicing, root + deg + 2, pack.meta.id, true);
          const passOct = safePhraseOctave(mode, key, passDeg, Math.min(5, style.octave), 96);
          playSynthVoice(style.overdriveInst, f(passDeg, passOct), t, sd * 0.65, {
            vol: vol * 0.42,
            pan: -pan * 0.7,
            space: 'echo',
            lpHz: Math.min(9500, style.baseLpHz * 2.4),
            detuneCents: tuningCents,
            soft: true,
          });
        }
      }
      return;
    }

    // Sparse-safe Lv 1 thinning: only thin dense riffs (>= 6 hits/bar) during battle Lv 1;
    // sparse weapons (like Blast Powder's 3 hits) and Before Battle previews ALWAYS play their full motif!
    if (!calmPreview && perfLevel === 1 && countRiffNotes(riff) >= 6) {
      let noteOrdinal = 0;
      for (let i = 0; i < s16; i++) {
        const prevCh = riff[i];
        if (prevCh >= '0' && prevCh <= '9') noteOrdinal += 1;
      }
      if (noteOrdinal % 2 === 1) return;
    }

    const stepDeg = ch.charCodeAt(0) - 48;
    const primaryDeg = conformChordDegree(mode, root, voicing, root + stepDeg, pack.meta.id);
    const riffOct = safePhraseOctave(mode, key, primaryDeg, primaryOctave, 96);
    const len = holdLen(riff, s16);
    const dur =
      style.articulation === 'staccato'
        ? sd * Math.min(len, 1.5) * 0.56
        : style.articulation === 'stab'
          ? sd * Math.min(len, 2) * 0.72
          : style.articulation === 'arp'
            ? sd * Math.min(len, 1.5) * 0.84
            : sd * len * 1.04;

    const levelScale =
      phase === 'overworld'
        ? 0.74
        : phase === 'intro'
          ? 0.78
          : [0.92, 1.02, 1.12, 1.2][perfLevel - 1] ?? 1;
    const lpScale =
      phase === 'overworld'
        ? 0.85
        : phase === 'intro'
          ? 0.92
          : [1.35, 1.7, 2.15, 2.8][perfLevel - 1] ?? 1;
    const lpHz = Math.min(12000, style.baseLpHz * lpScale);

    // Primary voice: the weapon's OWN distinctive instrument wrapped in the active song's filter, space & tape tuning!
    // Only sidechain in calm Overworld so Before Battle (`intro`) Beat-1/3 weapon attacks punch through cleanly!
    playSynthVoice(primaryInst, f(primaryDeg, riffOct), t, dur, {
      vol: vol * levelScale,
      pan,
      space: style.space,
      lpHz,
      detuneCents: tuningCents,
      sidechain: phase === 'overworld',
      soft: phase === 'overworld' || (!calmPreview && perfLevel <= 2),
    });

    // Lv 3+ (Active Battle): harmonized 3rd/5th shadow in the active song's signature overdriveInst
    if (!calmPreview && perfLevel >= 3) {
      const harmonyInterval = stepDeg % 4 === 0 ? 4 : 2;
      const harmDeg = conformChordDegree(mode, root, voicing, primaryDeg + harmonyInterval, pack.meta.id, true);
      const harmOct = safePhraseOctave(mode, key, harmDeg, style.octave, 96);
      playSynthVoice(style.overdriveInst, f(harmDeg, harmOct), t, dur * 0.92, {
        vol: vol * (perfLevel >= 4 ? 0.56 : 0.44),
        pan: Math.max(-0.85, Math.min(0.85, -pan * 0.65)),
        space: perfLevel >= 4 ? 'echo' : style.space,
        lpHz: Math.min(12500, lpHz * 1.12),
        detuneCents: tuningCents,
        soft: true,
      });

      // Song-specific accent drum punctuation on primary downbeats when distinct from weapon's own drum
      if (drumAllowed && (s16 === 0 || s16 === 8) && style.accentDrum && style.accentDrum !== drum1) {
        drum(style.accentDrum, t, Math.min(0.62, vol * 0.6), 'music', pan, true);
      }
    }

    // Lv 4+ (Active Battle): soaring upper-octave shimmer with echo tail on accented beats
    if (!calmPreview && perfLevel >= 4 && !soloActive && s16 % 4 === 0) {
      const shimmerDeg = conformChordDegree(mode, root, voicing, primaryDeg + 7, pack.meta.id, true);
      const shimmerOct = safePhraseOctave(mode, key, shimmerDeg, Math.min(5, style.octave), 96);
      playSynthVoice(style.overdriveInst, f(shimmerDeg, shimmerOct), t + sd * 0.08, dur * 1.15, {
        vol: vol * 0.42,
        pan: pan * 0.55,
        space: 'echo',
        lpHz: Math.min(13000, lpHz * 1.2),
        detuneCents: tuningCents,
        soft: true,
      });
    }
  }

  private playEvolutionSolos(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    activeEvos: readonly string[];
    bar: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    evoScale: number;
    flicker: boolean;
    overrides: Record<string, { gain?: number }>;
  }): void {
    const { pack, mode, key, activeEvos, bar, s16, t, sd, root, voicing, f, tuningCents, evoScale, flicker, overrides } = opts;

    const evoIdA = activeEvos[0];
    const evoA = themeOf(evoIdA);
    const wvA = activeWeaponVoice(evoA.weaponId);
    const gainA = evoScale * (overrides[evoIdA]?.gain ?? 1);

    // ── 1 Evolution Active: Soaring Portamento Soloist A ────────────────────
    if (activeEvos.length === 1) {
      this.duelStatus = 'solo';
      this.lastSoloFreqB = null;
      if (flicker || gainA <= 0) return;

      const voiceA = pack.soloVoiceA;
      const phrase =
        bar % 4 === 3
          ? voiceA.climaxPhrase
          : voiceA.phrases[(bar + evoA.variantIndex) % voiceA.phrases.length];
      const panA = Math.max(-0.4, Math.min(0.4, wvA.pan * 0.35));

      this.playSoloPhraseStep({
        pack,
        mode,
        key,
        voice: voiceA,
        phrase,
        s16,
        t,
        sd,
        root,
        voicing,
        harmonyOffset: 0,
        pan: panA,
        volScale: gainA,
        slot: 'A',
        f,
        tuningCents,
        companionInst: evoA.insts[1],
      });
      return;
    }

    // ── 2+ Evolutions Active: 8-Bar Stereo Dueling Solos! ───────────────────
    const evoIdB = activeEvos[1];
    const evoB = themeOf(evoIdB);
    const gainB = evoScale * (overrides[evoIdB]?.gain ?? 1);
    const duelBar = ((bar % 8) + 8) % 8;
    const voiceA = pack.soloVoiceA;
    const voiceB = pack.soloVoiceB;

    if (duelBar <= 1) {
      this.duelStatus = 'duel-call-a';
    } else if (duelBar <= 3) {
      this.duelStatus = 'duel-call-b';
    } else if (duelBar <= 5) {
      this.duelStatus = 'duel-trade';
    } else {
      this.duelStatus = 'duel-climax';
    }

    if (flicker) return;

    const PAN_LEFT = -0.58;
    const PAN_RIGHT = 0.58;

    if (duelBar <= 1) {
      // Bars 0-1: Soloist A rips Left, Soloist B plays low supportive stabs Right
      if (gainA > 0) {
        const phraseA = voiceA.phrases[(duelBar + evoA.variantIndex) % voiceA.phrases.length];
        this.playSoloPhraseStep({
          pack,
          mode,
          key,
          voice: voiceA,
          phrase: phraseA,
          s16,
          t,
          sd,
          root,
          voicing,
          harmonyOffset: 0,
          pan: PAN_LEFT,
          volScale: gainA,
          slot: 'A',
          f,
          tuningCents,
        });
      }
      if (gainB > 0 && (s16 === 0 || s16 === 6 || s16 === 12)) {
        const compDeg = conformChordDegree(mode, root, voicing, root + (s16 === 6 ? 4 : 0), pack.meta.id);
        playSynthVoice(voiceB.inst, f(compDeg, Math.max(3, voiceB.octave - 1)), t, sd * 1.4, {
          vol: voiceB.vol * 0.36 * gainB,
          pan: PAN_RIGHT,
          space: voiceB.space,
          lpHz: Math.min(3400, voiceB.lpHz * 0.72),
          detuneCents: tuningCents,
          soft: true,
        });
      }
      return;
    }

    if (duelBar <= 3) {
      // Bars 2-3: Soloist B answers Right, Soloist A comps quietly Left
      if (gainB > 0) {
        const phraseB = voiceB.phrases[(duelBar + evoB.variantIndex) % voiceB.phrases.length];
        this.playSoloPhraseStep({
          pack,
          mode,
          key,
          voice: voiceB,
          phrase: phraseB,
          s16,
          t,
          sd,
          root,
          voicing,
          harmonyOffset: 0,
          pan: PAN_RIGHT,
          volScale: gainB,
          slot: 'B',
          f,
          tuningCents,
        });
      }
      if (gainA > 0 && (s16 === 0 || s16 === 6 || s16 === 12)) {
        const compDeg = conformChordDegree(mode, root, voicing, root + (s16 === 6 ? 4 : 0), pack.meta.id);
        playSynthVoice(voiceA.inst, f(compDeg, Math.max(3, voiceA.octave - 1)), t, sd * 1.4, {
          vol: voiceA.vol * 0.36 * gainA,
          pan: PAN_LEFT,
          space: voiceA.space,
          lpHz: Math.min(3400, voiceA.lpHz * 0.72),
          detuneCents: tuningCents,
          soft: true,
        });
      }
      return;
    }

    if (duelBar <= 5) {
      // Bars 4-5: Rapid half-bar trading (steps 0..7 A Left, steps 8..15 B Right!)
      if (s16 < 8 && gainA > 0) {
        const phraseA = voiceA.phrases[(duelBar - 2 + evoA.variantIndex) % voiceA.phrases.length];
        this.playSoloPhraseStep({
          pack,
          mode,
          key,
          voice: voiceA,
          phrase: phraseA,
          s16,
          t,
          sd,
          root,
          voicing,
          harmonyOffset: 0,
          pan: PAN_LEFT,
          volScale: gainA * 1.04,
          slot: 'A',
          f,
          tuningCents,
          maxStep: 8,
        });
      } else if (s16 >= 8 && gainB > 0) {
        const phraseB = voiceB.phrases[(duelBar - 2 + evoB.variantIndex) % voiceB.phrases.length];
        this.playSoloPhraseStep({
          pack,
          mode,
          key,
          voice: voiceB,
          phrase: phraseB,
          s16,
          t,
          sd,
          root,
          voicing,
          harmonyOffset: 0,
          pan: PAN_RIGHT,
          volScale: gainB * 1.04,
          slot: 'B',
          f,
          tuningCents,
          maxStep: 16,
        });
      }
      return;
    }

    // Bars 6-7: TWIN-LEAD HARMONIZED CLIMAX! Both share exact bar-consistent octave with zero clashes or folding.
    const sharedClimax = duelBar === 6 ? voiceA.climaxPhrase : voiceB.climaxPhrase;
    const climaxPeak = root + maxPhraseDegree(sharedClimax) + 3;
    const climaxOctave = safePhraseOctave(mode, key, climaxPeak, voiceA.octave, 99);
    const rawStep = parseSoloToken(sharedClimax[s16]);
    const conformedLeadDeg =
      rawStep !== null ? conformChordDegree(mode, root, voicing, root + rawStep, pack.meta.id, false) : undefined;
    if (gainA > 0) {
      this.playSoloPhraseStep({
        pack,
        mode,
        key,
        voice: voiceA,
        phrase: sharedClimax,
        s16,
        t,
        sd,
        root,
        voicing,
        harmonyOffset: 0,
        pan: PAN_LEFT,
        volScale: gainA * 1.04,
        slot: 'A',
        f,
        tuningCents,
        octaveOverride: climaxOctave,
        degreeOverride: conformedLeadDeg,
      });
    }
    if (gainB > 0) {
      const harmonyDeg =
        conformedLeadDeg !== undefined
          ? conformChordDegree(mode, root, voicing, conformedLeadDeg + 2, pack.meta.id, true)
          : undefined;
      this.playSoloPhraseStep({
        pack,
        mode,
        key,
        voice: voiceB,
        phrase: sharedClimax,
        s16,
        t,
        sd,
        root,
        voicing,
        harmonyOffset: 2, // Diatonic 3rd twin-lead stadium harmony!
        pan: PAN_RIGHT,
        volScale: gainB * 0.98,
        slot: 'B',
        f,
        tuningCents,
        octaveOverride: climaxOctave,
        degreeOverride: harmonyDeg,
      });
    }
  }

  private playSoloPhraseStep(opts: {
    pack: SongPack;
    mode: ModeName;
    key: number;
    voice: SongSoloVoice;
    phrase: string;
    s16: number;
    t: number;
    sd: number;
    root: number;
    voicing: readonly number[];
    harmonyOffset: number;
    pan: number;
    volScale: number;
    slot: 'A' | 'B';
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    maxStep?: number;
    companionInst?: InstrumentId;
    octaveOverride?: number;
    degreeOverride?: number;
  }): void {
    const {
      pack,
      mode,
      key,
      voice,
      phrase,
      s16,
      t,
      sd,
      root,
      voicing,
      harmonyOffset,
      pan,
      volScale,
      slot,
      f,
      tuningCents,
      maxStep = 16,
      companionInst,
      octaveOverride,
      degreeOverride,
    } = opts;
    const stepDeg = parseSoloToken(phrase[s16]);
    if (stepDeg === null) return;

    const len = holdLen(phrase, s16, maxStep);
    const dur = sd * len * 0.96;
    const resolvedDeg =
      degreeOverride ??
      conformChordDegree(mode, root, voicing, root + stepDeg + harmonyOffset, pack.meta.id, harmonyOffset > 0);
    const soloOct =
      octaveOverride ??
      safePhraseOctave(mode, key, root + maxPhraseDegree(phrase) + harmonyOffset + 1, voice.octave, 99);
    const freq = f(resolvedDeg, soloOct);
    const prevFreq = slot === 'A' ? this.lastSoloFreqA : this.lastSoloFreqB;

    playSynthVoice(voice.inst, freq, t, dur, {
      vol: voice.vol * volScale,
      pan,
      space: voice.space,
      lpHz: voice.lpHz,
      detuneCents: tuningCents,
      slideFrom: prevFreq ?? undefined,
      // Cap portamento glide to 35% of note duration so 16th-note runs stay razor-clean without smearing
      slideDur: Math.min(voice.glideSec, dur * 0.35),
      minVibrato: len >= 2 ? 0.018 : undefined,
    });

    if (companionInst && stepDeg >= 7 && len >= 2) {
      playSynthVoice(companionInst, freq, t, dur * 0.85, {
        vol: voice.vol * 0.24 * volScale,
        pan: -pan,
        space: 'echo',
        detuneCents: tuningCents,
        soft: true,
      });
    }

    if (slot === 'A') this.lastSoloFreqA = freq;
    else this.lastSoloFreqB = freq;
  }

  private playCombatAlerts(opts: {
    mix: Mix;
    st: ReturnType<typeof getActiveAudioConfig>['statuses'];
    bar: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    f: (deg: number, oct: number) => number;
    songGain: number;
  }): void {
    const { mix, st, bar, s16, t, sd, root, f, songGain } = opts;
    if (mix.heartbeat && st.heartbeat.enabled && st.heartbeat.gain > 0 && (s16 === 0 || s16 === 3 || s16 === 8 || s16 === 11)) {
      drum('thud', t, (s16 % 8 === 0 ? 0.9 : 0.55) * st.heartbeat.gain * songGain);
    }
    if (mix.clock === 1 && st.clockTick.enabled && st.clockTick.gain > 0 && s16 % 4 === 0) {
      drum(s16 % 8 === 0 ? 'woodblock' : 'woodblockLo', t, 0.7 * st.clockTick.gain * songGain);
    }
    if (mix.clock === 2 && st.clockRace.enabled && st.clockRace.gain > 0 && s16 % 2 === 0) {
      drum(s16 % 4 === 0 ? 'woodblock' : 'woodblockLo', t, 0.9 * st.clockRace.gain * songGain);
    }
    if (mix.finisher && st.finisherRoll.enabled && st.finisherRoll.gain > 0) {
      if (s16 === 0) drum('timpani', t, 0.8 * st.finisherRoll.gain * songGain);
      if (bar % 2 === 1 && s16 >= 8) drum('snare', t, (0.25 + ((s16 - 8) / 8) * 0.55) * st.finisherRoll.gain * songGain);
    }
    const al = mix.alerts;
    if (al.cursed > 0 && st.alerts.cursed.enabled && st.alerts.cursed.gain > 0 && s16 === 0) {
      chip.play(getActiveInstrumentPatch('choir'), {
        freq: foldFreq(f(root, 2) * 1.0595, getActiveAudioConfig().buses.foldFreqHz),
        at: t,
        dur: sd * 14,
        vol: 0.5 * st.alerts.cursed.gain * songGain,
        soft: true,
      });
    }
    if (al.potatoSoon && st.alerts.potatoSoon.enabled && st.alerts.potatoSoon.gain > 0 && s16 % 2 === 0) {
      drum('cowbell', t, 0.45 * st.alerts.potatoSoon.gain * songGain, 'music', 0.5);
    }
    if (al.fuseHot > 0 && st.alerts.fuseHot.enabled && st.alerts.fuseHot.gain > 0 && s16 % 2 === 0) {
      drum('shaker', t, 0.42 * st.alerts.fuseHot.gain * songGain, 'music', -0.5, true);
    }
    if (al.thornSoon && st.alerts.thornSoon.enabled && st.alerts.thornSoon.gain > 0 && s16 % 4 === 3) {
      drum('rim', t, 0.8 * st.alerts.thornSoon.gain * songGain, 'music', 0.4);
    }
    if (al.glassLow && st.alerts.glassLow.enabled && st.alerts.glassLow.gain > 0 && (s16 === 6 || s16 === 14)) {
      note('glass', f(7, 5), t, sd * 2, { vol: 0.6 * st.alerts.glassLow.gain * songGain, soft: true });
    }
    if (al.bombSoon && st.alerts.bombSoon.enabled && st.alerts.bombSoon.gain > 0 && s16 % 4 === 0) {
      drum('tick', t, 1 * st.alerts.bombSoon.gain * songGain);
    }
  }
}
