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
 *       overworld -> Beat 1 deep kick (+ optional light beat 2 & 4 brush snare)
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
import { degreeToFreq, degreeToMidi, type ModeName } from './theory';
import type { DrumId, InstrumentId, SongPack, SongSoloVoice, SongWeaponStyle } from './types';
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
        ? pack.filterHz.intro + (bar % 4) * 140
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

    // Automatic sidechain loudness makeup so deep 9 dB pumping songs stay glued in LUFS with calmer siblings
    const scMakeup = isBattle
      ? 1 + pack.sidechainDepth * 0.45
      : isIntro
        ? 1 + pack.sidechainDepth * 0.2
        : 1;

    // ── 2. Lush Sidechained Synth Pads, Chorus Swell & Boon Shimmer ─────────
    if (layers.pad.enabled && layers.pad.gain > 0 && s16 === 0) {
      const padGain =
        layers.pad.gain *
        songGain *
        scMakeup *
        (isOverworld ? 1.82 : isIntro ? 1.66 : sectionB ? 1.98 : 1.88);
      const padDur = sd * 15.6;
      // 4 crisp chord tones (root, 3rd/9th, 5th, 7th) with root keeping sub-octave partial and inner voices using clean dual-detune chorus
      const tones = voicing.slice(0, 4);
      const count = tones.length;
      const padLpHz = isOverworld ? pack.filterHz.overworld : stageFilterHz * (sectionB ? 1.0 : 0.9);
      const rootMidi3 = degreeToMidi(mode, key, root, 3);
      const padOct = rootMidi3 > 60 ? 2 : rootMidi3 < 48 ? 4 : 3;

      for (let i = 0; i < count; i++) {
        const deg = root + tones[i];
        const pan = count <= 1 ? 0 : -0.54 + (i / (count - 1)) * 1.08;
        playSynthVoice(pack.padInst, f(deg, padOct), t, padDur, {
          vol: (i === 0 ? 0.66 : 0.48) * padGain,
          pan,
          lpHz: padLpHz,
          detuneCents: tuningCents + (i % 2 === 0 ? -4 : 4),
          sidechain: true,
          soft: true,
          leanHarmonics: i > 0,
        });
      }

      // Secondary chorus / brass body bloom on chord pillars (1 lush root bloom in calm overworld, twin pillars in intro/battle)
      const chorusGain = padGain * (isOverworld ? 0.56 : isIntro ? 0.54 : sectionB ? 0.68 : 0.56);
      const pillarSteps = isOverworld ? [tones[0] ?? 0] : [tones[0] ?? 0, tones[2] ?? 4];
      for (let i = 0; i < pillarSteps.length; i++) {
        playSynthVoice(pack.chorusInst, f(root + pillarSteps[i], padOct), t, padDur * 0.92, {
          vol: chorusGain,
          pan: pillarSteps.length === 1 ? 0 : i === 0 ? -0.32 : 0.32,
          lpHz: padLpHz * 0.92,
          detuneCents: tuningCents,
          sidechain: true,
          soft: true,
          leanHarmonics: true,
        });
      }

      // Boons layer (Tier 1: celestial 9th; Tier 2: radiant 11th)
      if (mix.boonCount >= 1) {
        playSynthVoice('glass', f(root + 8, padOct + 1), t, padDur * 0.85, {
          vol: 0.34 * songGain,
          pan: 0.44,
          space: 'hall',
          lpHz: Math.min(5200, stageFilterHz * 1.4),
          detuneCents: tuningCents,
          sidechain: true,
          soft: true,
        });
      }
      if (mix.boonCount >= 2) {
        playSynthVoice('celesta', f(root + 10, padOct + 1), t, sd * 8, {
          vol: 0.3 * songGain,
          pan: -0.44,
          space: 'hall',
          detuneCents: tuningCents,
          sidechain: true,
          soft: true,
        });
      }
    }

    // Boons Tier 3 celestial upper-octave halo breathing on Beat 3
    if (mix.boonCount >= 3 && s16 === 8 && layers.pad.enabled && layers.pad.gain > 0 && !mix.frozen) {
      playSynthVoice('glass', f(root + 14, 4), t, sd * 7.2, {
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
      note('glass', f(root + [0, 4, 7, 9][(s16 / 4) % 4], 5), t, sd * 4, {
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
        const deg = root + (BASS_STEP[bTok] ?? 0);
        const bassFreq = f(deg, pack.bassOctave);
        const bassInst = sectionB ? pack.bassInstB : pack.bassInstA;
        const bassLpHz = isOverworld
          ? Math.min(680, pack.filterHz.overworld * 0.65)
          : isIntro
            ? Math.min(1400, stageFilterHz * 0.8)
            : stageFilterHz * (sectionB ? 1.05 : 0.88);

        if (layers.bass.enabled && layers.bass.gain > 0) {
          const bassVol =
            layers.bass.gain *
            songGain *
            (isOverworld ? 1.24 : scMakeup * (isIntro ? 1.42 : sectionB ? 1.72 : 1.66));
          playSynthVoice(bassInst, bassFreq, t, sd * len * 0.88, {
            vol: bassVol,
            lpHz: bassLpHz,
            detuneCents: tuningCents,
            sidechain: !isOverworld,
            soft: isOverworld,
          });
        }

        if (bTok === 'R' && layers.subBass.enabled && layers.subBass.gain > 0) {
          const subFreq = bassFreq > 92 ? bassFreq / 2 : bassFreq;
          const subVol =
            layers.subBass.gain *
            songGain *
            (isOverworld ? 0.54 : isIntro ? 0.62 : sectionB ? 0.8 : 0.74);
          note('sub', foldFreq(subFreq, foldHz), t, sd * Math.min(len + 0.5, 4), {
            vol: subVol,
            sidechain: isBattle,
            soft: true,
          });
        }
      }
    }

    // ── 4. Anticipatory Intro Arp & Texture Battle Arpeggio ─────────────────
    if (!mix.frozen && layers.arp.enabled && layers.arp.gain > 0 && !inZeroGAirPocket) {
      const arpScale = layers.arp.gain * songGain * scMakeup * (soloActive ? 0.62 : 1);
      if (isIntro && s16 % 2 === 0) {
        const toneIdx = (s16 / 2) % voicing.length;
        const arpDeg = root + voicing[toneIdx];
        playSynthVoice(pack.arpInst, f(arpDeg, 4), t, sd * 1.45, {
          vol: 0.56 * arpScale,
          pan: s16 % 4 === 0 ? -0.48 : 0.48,
          space: 'echo',
          lpHz: stageFilterHz * 0.96,
          detuneCents: tuningCents,
          sidechain: true,
          soft: true,
        });
      } else if (isBattle && (env.arp > 0.12 || sectionB || pack.signatureHook === 'cosmicArp')) {
        const denseArp = pack.signatureHook === 'cosmicArp' || (sectionB && env.intensity >= 0.72);
        if (denseArp || s16 % 2 === 0) {
          const stepIdx = denseArp ? s16 : s16 / 2;
          const cycle = voicing.length >= 4 ? [voicing[0], voicing[1], voicing[2], voicing[3], voicing[2], voicing[1]] : voicing;
          const arpDeg = root + cycle[stepIdx % cycle.length] + (denseArp && s16 % 8 >= 4 ? 7 : 0);
          playSynthVoice(pack.arpInst, f(arpDeg, 4), t, sd * (denseArp ? 0.72 : 1.1), {
            vol: (denseArp ? 0.46 : 0.54) * Math.max(0.45, env.arp) * arpScale,
            pan: stepIdx % 2 === 0 ? -0.54 : 0.54,
            space: 'echo',
            lpHz: Math.min(6400, stageFilterHz * 1.15),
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

    // ── 5. Bar 8 & Bar 16 Signature Transitions + Genre Ear-Candy Hooks ─────
    if (isBattle && !mix.frozen) {
      if (bar16 === 7 || bar16 === 15) {
        this.playTransitionFill({
          pack,
          bar16,
          s16,
          t,
          sd,
          root,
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
    if (!mix.frozen && !inZeroGAirPocket && (soloWeaponId !== null || (layers.weaponRiffs.enabled && layers.weaponRiffs.gain > 0))) {
      const weaponGainBase = (soloWeaponId !== null ? Math.max(0.85, layers.weaponRiffs.gain) : layers.weaponRiffs.gain) * songGain;
      this.playWeaponMelody({
        pack,
        phase,
        bar,
        bar16,
        s16,
        t,
        sd,
        root,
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
      const evoScale = layers.evolutionLayer.gain * cfg.evolutions.layerGain * songGain * 1.56;
      this.playEvolutionSolos({
        pack,
        activeEvos,
        bar,
        bar16,
        s16,
        t,
        sd,
        root,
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

  /** Level-aware, song-matched Tier B weapon sting when a weapon fires in combat. */
  playWeaponSting(ctx: SynthwaveStingContext): void {
    const { pack, weaponId, level, t, g, key, mode, root, gainScale, drumEnabled } = ctx;
    const cfg = getActiveAudioConfig();
    const foldHz = cfg.buses.foldFreqHz;
    const songGain = cfg.soundtrack.songOverrides[pack.meta.id]?.gain ?? 1;
    if (songGain <= 0.001 || gainScale <= 0) return;

    const v = activeWeaponVoice(weaponId);
    const role = classifyWeaponRole(weaponId);
    const style = pack.weaponStyles[role];
    const primaryInst = resolveWeaponInstrument(v.inst, style);
    const motif = stingOf(v);
    const lv = Math.max(1, Math.min(4, Math.round(level)));
    const oct = Math.min(5, Math.max(3, v.octave));
    const lpHz = Math.min(11000, style.baseLpHz * (1.25 + (lv - 1) * 0.45));
    const vol = gainScale * Math.min(1.2, style.vol * 0.78) * songGain;
    const f = (deg: number, o = oct) => foldFreq(degreeToFreq(mode, key, deg, o), foldHz);

    // Lv 1: clean 2-note motif in the weapon's OWN distinctive instrument; Lv 2+: full motif
    const steps = lv === 1 ? motif.slice(0, 2) : motif;
    const durScale = style.articulation === 'staccato' ? 2.1 : style.articulation === 'stab' ? 2.6 : 3.2;

    steps.forEach((step, i) => {
      const at = t + i * g * 0.9;
      note(primaryInst, f(root + step), at, g * durScale, {
        vol: (0.48 + lv * 0.055) * vol,
        pan: v.pan,
        bus: 'sfx',
        tier: 'B',
        space: 'sfxRoom',
        lpHz,
        detuneCents: pack.tuningCents,
      });

      // Lv 2: harmonic 5th accent on peak note
      if (lv === 2 && i === steps.length - 1) {
        note(primaryInst, f(root + step + 4), at, g * durScale * 0.9, {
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
        note(style.overdriveInst, f(root + step + harm), at + 0.006, g * durScale * 0.95, {
          vol: (lv >= 4 ? 0.46 : 0.36) * vol,
          pan: -v.pan * 0.8,
          bus: 'sfx',
          tier: 'B',
          space: 'sfxRoom',
          lpHz: Math.min(12000, lpHz * 1.25),
          detuneCents: pack.tuningCents,
        });
      }

      // Lv 4+: full overdrive chordal shimmer + upper octave peak glint
      if (lv >= 4 && i === steps.length - 1) {
        note(style.overdriveInst, f(root + step + 7), at + g * 0.35, g * 4.2, {
          vol: 0.42 * vol,
          pan: v.pan * 0.5,
          bus: 'sfx',
          tier: 'B',
          space: 'sfxRoom',
          detuneCents: pack.tuningCents,
        });
      }
    });

    // Lv 3+: percussive song-matched accentDrum (or weapon's own drum)
    if (drumEnabled && lv >= 3) {
      const hitDrum: DrumId | undefined = style.accentDrum ?? v.drum;
      if (hitDrum) {
        drum(hitDrum, t, (lv >= 4 ? 0.52 : 0.42) * gainScale, 'sfx', v.pan, false, 'B');
      }
    } else if (drumEnabled && v.drum) {
      drum(v.drum, t, 0.34 * gainScale, 'sfx', v.pan, false, 'B');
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
      const calmScale = mix.arrangement === 'title' || mix.arrangement === 'story' ? 0.74 : 0.88;
      const g = drumLayerGain * calmScale;
      const kickTok = pack.drumPatterns.overworldKick[s16];
      if (kickTok === 'k' || kickTok === 'K' || kickTok === 'C') {
        drum('synthKick', t, 0.46 * g, 'music', 0, true);
        // Gentle breathing sidechain even on overworld Beat 1
        chip.sidechainPump(t, pack.sidechainDepth * 0.28, pack.sidechainReleaseSec * 1.25);
      }
      if (overworldLightSnare) {
        const snareTok = pack.drumPatterns.overworldLightSnare[s16];
        if (snareTok === 'b') drum('brushSnare', t, 0.46 * g, 'music', 0.1, true);
        else if (snareTok === 'h') drum('hat', t, 0.25 * g, 'music', 0.2, true);
      }
      return;
    }

    if (phase === 'intro') {
      const g = drumLayerGain * 0.94;
      const tok = pack.drumPatterns.intro[s16];
      if (tok === 'k' || tok === 'K' || tok === 'C') {
        drum('synthKick', t, 0.6 * g, 'music');
        chip.sidechainPump(t, pack.sidechainDepth * 0.56, pack.sidechainReleaseSec);
      }
      if (tok === 'K' || tok === 'C' || tok === 's') drum('gatedSnare', t, 0.54 * g, 'music', 0, true);
      if (tok === 'C' || tok === 'c') drum('clap', t, 0.44 * g, 'music', 0.15, true);
      if (tok === 'b') drum('brushSnare', t, 0.56 * g, 'music', -0.1, true);
      if (tok === 'h') drum('hat', t, 0.54 * g, 'music', s16 % 4 === 2 ? 0.24 : -0.18, true);
      if (tok === 'o') drum('openHat', t, 0.5 * g, 'music', -0.22, true);
      return;
    }

    // Full Battle phase (Four-on-the-Floor + Sidechain Pump)
    if (inZeroGAirPocket) return;

    const pattern = sectionB ? pack.drumPatterns.battleB : pack.drumPatterns.battleA;
    const tok = pattern[s16];
    const lvlScale = Math.max(0.55, Math.min(1.12, 0.72 + Math.min(3, envDrums) * 0.12));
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
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    stageFilterHz: number;
    songGain: number;
    drumEnabled: boolean;
    drumGain: number;
  }): void {
    const { pack, bar16, s16, t, sd, root, f, tuningCents, stageFilterHz, songGain, drumEnabled, drumGain } = opts;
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
          playSynthVoice(pack.chorusInst, f(root + (s16 === 14 ? 4 : 7), 4), t, sd * 0.48, {
            vol: 0.44 * songGain,
            pan: s16 === 14 ? -0.45 : 0.45,
            lpHz: Math.min(7200, stageFilterHz * 1.4),
            detuneCents: tuningCents,
          });
        }
        return;
      }
      case 'blipCascade': {
        // Emil Rottmayer cascading descending resonant synth-blip turnaround
        if (s16 >= 10) {
          const descent = [9, 7, 6, 4, 2, 0][s16 - 10] ?? 0;
          const pan = -0.6 + ((s16 - 10) / 5) * 1.2;
          playSynthVoice(pack.arpInst, f(root + descent, 5), t, sd * 0.85, {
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
          const starDeg = [0, 2, 4, 6, 8, 10, 11, 14][idx] ?? 7;
          const pan = -0.65 + (idx / 7) * 1.3;
          playSynthVoice(pack.arpInst, f(root + starDeg, 4), t, sd * 1.25, {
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
   * Before-Battle "Intro Spice" layer: introduces a fresh, genre-authentic
   * anticipation instrument across all 5 songs the moment the player enters
   * Before Battle (same BPM, noticeably spicier than calm Overworld).
   */
  private playIntroSpice(opts: {
    pack: SongPack;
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
    const { pack, bar16, s16, t, sd, root, voicing, f, tuningCents, stageFilterHz, songGain } = opts;
    if (songGain <= 0.01) return;

    switch (pack.signatureHook) {
      case 'horrorOrgan': {
        // Velvet Guillotine: ominous off-beat darksynth organ/brass anticipation stabs
        if (s16 === 6 || s16 === 14) {
          const deg = s16 === 6 ? (voicing[1] ?? 2) : (voicing[2] ?? 4);
          playSynthVoice('organ', f(root + deg, 4), t, sd * 1.4, {
            vol: 0.36 * songGain,
            pan: s16 === 6 ? -0.44 : 0.44,
            space: 'hall',
            lpHz: Math.min(3400, stageFilterHz * 1.25),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        } else if (bar16 % 2 === 1 && s16 === 15) {
          playSynthVoice('retroBrass', f(root + 6, 3), t, sd * 0.9, {
            vol: 0.32 * songGain,
            pan: 0.36,
            lpHz: Math.min(3600, stageFilterHz * 1.3),
            detuneCents: tuningCents,
            soft: true,
          });
        }
        return;
      }
      case 'starlightBlip': {
        // Cloudline Drift: shimmering cassette sunset chord echoes & dreamy offbeat celesta glint
        if (s16 === 6 || s16 === 14) {
          const deg = s16 === 6 ? (voicing[3] ?? 6) : (voicing[2] ?? 4);
          playSynthVoice('celesta', f(root + deg, 5), t, sd * 1.8, {
            vol: 0.32 * songGain,
            pan: s16 === 6 ? -0.48 : 0.48,
            space: 'echo',
            lpHz: Math.min(3200, stageFilterHz * 1.35),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        } else if (bar16 % 2 === 1 && (s16 === 12 || s16 === 15)) {
          playSynthVoice('junoPad', f(root + (s16 === 12 ? 8 : 7), 4), t, sd * 2.2, {
            vol: 0.3 * songGain,
            pan: s16 === 12 ? 0.42 : -0.42,
            space: 'hall',
            lpHz: Math.min(2800, stageFilterHz * 1.2),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        return;
      }
      case 'outrunBrass': {
        // Redline Interceptor: heroic pulsing retroBrass swell + stereo radar blip on beat 4
        if (bar16 % 2 === 0 && s16 === 0) {
          for (const d of [0, 4]) {
            playSynthVoice('retroBrass', f(root + d, 4), t, sd * 3.0, {
              vol: 0.32 * songGain,
              pan: d === 0 ? -0.42 : 0.42,
              space: 'hall',
              lpHz: Math.min(3800, stageFilterHz * 1.3),
              detuneCents: tuningCents,
              sidechain: true,
              soft: true,
            });
          }
        } else if (s16 === 10 || s16 === 12) {
          playSynthVoice('cosmicLead', f(root + (s16 === 10 ? 4 : 7), 4), t, sd * 1.2, {
            vol: 0.28 * songGain,
            pan: s16 === 10 ? -0.5 : 0.5,
            space: 'echo',
            lpHz: Math.min(4000, stageFilterHz * 1.25),
            detuneCents: tuningCents,
            soft: true,
          });
        }
        return;
      }
      case 'vocalChop': {
        // Sunset Boulevard: muted syncopated funkGuitar scratch chops + breezy vocalChop answer
        if (s16 === 2 || s16 === 6 || s16 === 10 || s16 === 14) {
          const deg = voicing[(s16 / 2) % voicing.length] ?? 2;
          playSynthVoice('funkGuitar', f(root + deg, 4), t, sd * 0.72, {
            vol: 0.34 * songGain,
            pan: s16 % 8 === 2 ? -0.5 : 0.5,
            space: 'room',
            lpHz: Math.min(3800, stageFilterHz * 1.25),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        if (bar16 % 2 === 1 && (s16 === 6 || s16 === 14)) {
          playSynthVoice('vocalChop', f(root + (s16 === 6 ? 6 : 4), 4), t, sd * 1.1, {
            vol: 0.3 * songGain,
            pan: s16 === 6 ? 0.46 : -0.46,
            space: 'hall',
            lpHz: Math.min(3800, stageFilterHz * 1.25),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        }
        return;
      }
      case 'cosmicArp': {
        // Orbital Drift: floating stereo glass harmonics + twinkling bar-end starlight shimmer
        if (s16 === 4 || s16 === 10 || s16 === 14) {
          const deg = s16 === 4 ? 4 : s16 === 10 ? 7 : 9;
          playSynthVoice('glass', f(root + deg, 5), t, sd * 2.2, {
            vol: 0.3 * songGain,
            pan: s16 === 10 ? -0.52 : 0.52,
            space: 'echo',
            lpHz: Math.min(3200, stageFilterHz * 1.35),
            detuneCents: tuningCents,
            sidechain: true,
            soft: true,
          });
        } else if (bar16 % 2 === 1 && (s16 === 13 || s16 === 15)) {
          playSynthVoice('arpPluck', f(root + (s16 === 13 ? 8 : 11), 4), t, sd * 1.0, {
            vol: 0.28 * songGain,
            pan: s16 === 13 ? -0.42 : 0.42,
            space: 'echo',
            lpHz: Math.min(3000, stageFilterHz * 1.3),
            detuneCents: tuningCents,
            soft: true,
          });
        }
        return;
      }
    }
  }

  private playSignatureHook(opts: {
    pack: SongPack;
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
    const { pack, bar16, s16, t, sd, root, voicing, f, tuningCents, stageFilterHz, songGain, sectionB } = opts;
    if (songGain <= 0.01) return;

    switch (pack.signatureHook) {
      case 'horrorOrgan': {
        if ((bar16 === 3 || bar16 === 11) && (s16 === 0 || s16 === 3 || s16 === 6)) {
          const deg = s16 === 0 ? 4 : s16 === 3 ? 2 : 0;
          playSynthVoice('organ', f(root + deg, 4), t, sd * 1.8, {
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
          const deg = s16 === 12 ? 7 : s16 === 14 ? 9 : 11;
          playSynthVoice('celesta', f(root + deg, 5), t, sd * 1.3, {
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
            playSynthVoice('retroBrass', f(root + d, 4), t, sd * 3.2, {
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
          const deg = high ? (voicing[3] ?? 6) : (voicing[1] ?? 2);
          playSynthVoice('vocalChop', f(root + deg, high ? 5 : 4), t, sd * 1.1, {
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
          const deg = [4, 7, 9, 11][Math.floor(s16 / 4) % 4] ?? 7;
          playSynthVoice('glass', f(root + deg, 5), t, sd * 2.4, {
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
    const { pack, bar16, s16, t, sd, root, voicing, mix, f, tuningCents, stageFilterHz, songGain, soloActive, drumGain } = opts;

    // Hot Streak: electric 16th offbeat shimmer hat + bar-downbeat chordal sparkle!
    if (mix.hotStreak) {
      if (drumGain > 0 && s16 % 2 === 1 && mix.battlePhase === 'battle') {
        drum('hat', t, 0.34 * drumGain, 'music', s16 % 4 === 1 ? -0.46 : 0.46, true);
      }
      if (s16 === 0) {
        playSynthVoice(pack.arpInst, f(root + 7, 5), t, sd * 1.6, {
          vol: 0.34 * songGain,
          pan: -0.42,
          space: 'echo',
          detuneCents: tuningCents,
          soft: true,
        });
        playSynthVoice(pack.arpInst, f(root + 9, 5), t + sd * 0.5, sd * 1.6, {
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
      const compDeg = root + (s16 === 6 ? (voicing[1] ?? 2) : (voicing[2] ?? 4));
      playSynthVoice(pack.chorusInst, f(compDeg, 4), t, sd * 1.25, {
        vol: (soloActive ? 0.22 : 0.34) * songGain,
        pan: s16 === 6 ? -0.36 : 0.36,
        lpHz: Math.min(4200, stageFilterHz * 0.88),
        detuneCents: tuningCents,
        sidechain: true,
        soft: true,
      });
    }

    // Tier 2 passives (2+): shimmering harmonic counter-arpeggios on off-16ths
    if (pCount >= 2 && (s16 === 3 || s16 === 7 || s16 === 11 || s16 === 15)) {
      const idx = Math.floor(s16 / 4);
      const stepDeg = [4, 6, 8, 7][idx] ?? 4;
      playSynthVoice(pack.arpInst, f(root + stepDeg, 5), t, sd * 0.9, {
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
      note('sub', f(root, 2), t, sd * 4, {
        vol: 0.36 * songGain,
        sidechain: true,
        soft: true,
      });
      playSynthVoice(pack.padInst, f(root + 4, 4), t, sd * 7.5, {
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
    phase: Mix['battlePhase'];
    bar: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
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
      phase,
      bar,
      s16,
      t,
      sd,
      root,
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

    // Collect up to 4 unique equipped weapons (or the single soloed weapon in Audio Studio)
    let activeIds: string[];
    if (soloWeaponId) {
      activeIds = [soloWeaponId];
    } else {
      const unique: string[] = [];
      for (const id of mix.weapons) {
        if (!unique.includes(id)) unique.push(id);
      }
      if (unique.length === 0) return;
      if (unique.length <= 4) {
        activeIds = unique;
      } else {
        // Prioritize hot weapons while rotating the rest over bars
        const sorted = [...unique].sort((a, b) => (heat.get(b) ?? 0) - (heat.get(a) ?? 0));
        const hot = sorted.filter(id => (heat.get(id) ?? 0) > 0.2).slice(0, 2);
        const rest = unique.filter(id => !hot.includes(id));
        const rot = Math.floor(bar / 2) % Math.max(1, rest.length);
        const rotated = [...rest.slice(rot), ...rest.slice(0, rot)];
        activeIds = [...hot, ...rotated].slice(0, 4);
      }
    }

    const isCalmPreview = phase === 'intro' || phase === 'overworld';
    const count = activeIds.length;
    const ensembleScale = isCalmPreview ? 1 / Math.sqrt(Math.max(1, count)) : 1;
    const phaseGain = soloWeaponId
      ? 1.4
      : phase === 'overworld'
        ? 0.72 * ensembleScale
        : phase === 'intro'
          ? 1.06 * ensembleScale
          : 1.66;
    const evoDuck = soloActive && !soloWeaponId ? 0.58 : 1;
    const secondHalf = s16 >= 8;
    const oddBar = bar % 2 === 1;

    for (let idx = 0; idx < count; idx++) {
      const id = activeIds[idx];
      const wv = activeWeaponVoice(id);
      if (!wv.enabled || !wv.riffEnabled || wv.gain <= 0) continue;

      const wHeat = heat.get(id) ?? 0;

      // In Before Battle (`intro`) / Camp Armory (`overworld`) loadout previews,
      // EVERY equipped weapon repeats its complete riff calmly on every bar so
      // swapping any weapon adds/removes a distinct, continuous repeating instrument.
      // In Active Battle, multiple weapons interlock in stereo call-and-response
      // (while protecting riffs whose notes live solely in one half of the bar).
      let ownsSlot = false;
      let pan = wv.pan;
      let slotScale = 1;

      if (isCalmPreview || count === 1) {
        ownsSlot = true;
        pan = Math.max(-0.56, Math.min(0.56, wv.pan * 0.85));
        // Newly added weapon gets a gentle welcoming spotlight bloom
        if (isCalmPreview && wHeat > 0.05) {
          slotScale = 1 + Math.min(0.38, wHeat * 0.45);
        }
      } else if (count === 2) {
        const swap = Math.floor(bar / 2) % 2 === 1;
        const isCallOwner = (idx === 0) !== swap;
        const hasNotesFirstHalf = /[0-9]/.test(wv.riff.slice(0, 8));
        const hasNotesSecondHalf = /[0-9]/.test(wv.riff.slice(8, 16));
        if (hasNotesFirstHalf && !hasNotesSecondHalf) {
          ownsSlot = !secondHalf;
        } else if (!hasNotesFirstHalf && hasNotesSecondHalf) {
          ownsSlot = secondHalf;
        } else {
          ownsSlot = isCallOwner ? !secondHalf : secondHalf;
        }
        pan = idx === 0 ? -0.44 : 0.44;
      } else if (count === 3) {
        const leadA = bar % 3;
        const leadB = (bar + 1) % 3;
        if (idx === leadA) {
          ownsSlot = !secondHalf;
          pan = -0.5;
        } else if (idx === leadB) {
          ownsSlot = secondHalf;
          pan = 0.5;
        } else if (wHeat >= 0.4 || s16 === 4 || s16 === 12) {
          ownsSlot = true;
          pan = 0;
          slotScale = 0.62;
        }
      } else {
        // 4 weapons: Pair (0,1) trades on even bars; Pair (2,3) trades on odd bars
        const inActivePair = oddBar ? idx >= 2 : idx < 2;
        if (inActivePair) {
          const isLeft = idx % 2 === 0;
          ownsSlot = isLeft ? !secondHalf : secondHalf;
          pan = isLeft ? -0.52 : 0.52;
        } else if (wHeat >= 0.45) {
          const isLeft = idx % 2 === 0;
          ownsSlot = isLeft ? !secondHalf : secondHalf;
          pan = isLeft ? -0.34 : 0.34;
          slotScale = 0.68;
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
    perfLevel: number;
    pan: number;
    vol: number;
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    soloActive: boolean;
    drumAllowed: boolean;
  }): void {
    const {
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
    // and softly inside calm Before Battle loadout previews!
    if (drumAllowed && beat) {
      const bCh = beat[s16];
      const drumScale = calmPreview ? 0.48 : [0.5, 0.62, 0.74, 0.85][perfLevel - 1] ?? 0.65;
      if (bCh === 'x' && drum1) {
        drum(drum1, t, Math.min(0.68, vol * drumScale), 'music', pan, calmPreview || perfLevel <= 2);
      } else if (bCh === 'o' && drum2) {
        drum(drum2, t, Math.min(0.62, vol * drumScale * 0.92), 'music', pan, calmPreview || perfLevel <= 2);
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
          playSynthVoice(style.overdriveInst, f(root + deg + 2, Math.min(5, style.octave)), t, sd * 0.65, {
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
    const len = holdLen(riff, s16);
    const dur =
      style.articulation === 'staccato'
        ? sd * Math.min(len, 1.5) * 0.56
        : style.articulation === 'stab'
          ? sd * Math.min(len, 2) * 0.72
          : style.articulation === 'arp'
            ? sd * Math.min(len, 1.5) * 0.84
            : sd * len * 1.04;

    const levelScale = calmPreview ? 0.86 : [0.8, 0.95, 1.06, 1.15][perfLevel - 1] ?? 1;
    const lpScale = calmPreview ? 0.92 : [1.0, 1.45, 2.0, 2.8][perfLevel - 1] ?? 1;
    const lpHz = Math.min(12000, style.baseLpHz * lpScale);

    // Primary voice: the weapon's OWN distinctive instrument wrapped in the active song's filter, space & tape tuning!
    playSynthVoice(primaryInst, f(root + stepDeg, primaryOctave), t, dur, {
      vol: vol * levelScale,
      pan,
      space: style.space,
      lpHz,
      detuneCents: tuningCents,
      sidechain: calmPreview,
      soft: calmPreview || perfLevel <= 2,
    });

    // Lv 3+ (Active Battle): harmonized 3rd/5th shadow in the active song's signature overdriveInst
    if (!calmPreview && perfLevel >= 3) {
      const harmonyInterval = stepDeg % 4 === 0 ? 4 : 2;
      playSynthVoice(style.overdriveInst, f(root + stepDeg + harmonyInterval, style.octave), t, dur * 0.92, {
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
      playSynthVoice(style.overdriveInst, f(root + stepDeg + 7, Math.min(5, style.octave)), t + sd * 0.08, dur * 1.15, {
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
    activeEvos: readonly string[];
    bar: number;
    bar16: number;
    s16: number;
    t: number;
    sd: number;
    root: number;
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    evoScale: number;
    flicker: boolean;
    overrides: Record<string, { gain?: number }>;
  }): void {
    const { pack, activeEvos, bar, s16, t, sd, root, f, tuningCents, evoScale, flicker, overrides } = opts;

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
        voice: voiceA,
        phrase,
        s16,
        t,
        sd,
        root,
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
          voice: voiceA,
          phrase: phraseA,
          s16,
          t,
          sd,
          root,
          harmonyOffset: 0,
          pan: PAN_LEFT,
          volScale: gainA,
          slot: 'A',
          f,
          tuningCents,
        });
      }
      if (gainB > 0 && (s16 === 0 || s16 === 6 || s16 === 12)) {
        const compDeg = s16 === 6 ? 4 : 0;
        playSynthVoice(voiceB.inst, f(root + compDeg, Math.max(3, voiceB.octave - 1)), t, sd * 1.4, {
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
          voice: voiceB,
          phrase: phraseB,
          s16,
          t,
          sd,
          root,
          harmonyOffset: 0,
          pan: PAN_RIGHT,
          volScale: gainB,
          slot: 'B',
          f,
          tuningCents,
        });
      }
      if (gainA > 0 && (s16 === 0 || s16 === 6 || s16 === 12)) {
        const compDeg = s16 === 6 ? 4 : 0;
        playSynthVoice(voiceA.inst, f(root + compDeg, Math.max(3, voiceA.octave - 1)), t, sd * 1.4, {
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
          voice: voiceA,
          phrase: phraseA,
          s16,
          t,
          sd,
          root,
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
          voice: voiceB,
          phrase: phraseB,
          s16,
          t,
          sd,
          root,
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

    // Bars 6-7: TWIN-LEAD HARMONIZED CLIMAX! Both blaze climaxPhrase together (+2 diatonic 3rd on B!)
    const sharedClimax = duelBar === 6 ? voiceA.climaxPhrase : voiceB.climaxPhrase;
    if (gainA > 0) {
      this.playSoloPhraseStep({
        voice: voiceA,
        phrase: sharedClimax,
        s16,
        t,
        sd,
        root,
        harmonyOffset: 0,
        pan: PAN_LEFT,
        volScale: gainA * 1.06,
        slot: 'A',
        f,
        tuningCents,
      });
    }
    if (gainB > 0) {
      this.playSoloPhraseStep({
        voice: voiceB,
        phrase: sharedClimax,
        s16,
        t,
        sd,
        root,
        harmonyOffset: 2, // Diatonic 3rd twin-lead stadium harmony!
        pan: PAN_RIGHT,
        volScale: gainB * 1.0,
        slot: 'B',
        f,
        tuningCents,
      });
    }
  }

  private playSoloPhraseStep(opts: {
    voice: SongSoloVoice;
    phrase: string;
    s16: number;
    t: number;
    sd: number;
    root: number;
    harmonyOffset: number;
    pan: number;
    volScale: number;
    slot: 'A' | 'B';
    f: (deg: number, oct: number) => number;
    tuningCents: number;
    maxStep?: number;
    companionInst?: InstrumentId;
  }): void {
    const { voice, phrase, s16, t, sd, root, harmonyOffset, pan, volScale, slot, f, tuningCents, maxStep = 16, companionInst } = opts;
    const stepDeg = parseSoloToken(phrase[s16]);
    if (stepDeg === null) return;

    const len = holdLen(phrase, s16, maxStep);
    const dur = sd * len * 0.96;
    const freq = f(root + stepDeg + harmonyOffset, voice.octave);
    const prevFreq = slot === 'A' ? this.lastSoloFreqA : this.lastSoloFreqB;

    playSynthVoice(voice.inst, freq, t, dur, {
      vol: voice.vol * volScale,
      pan,
      space: voice.space,
      lpHz: voice.lpHz,
      detuneCents: tuningCents,
      slideFrom: prevFreq ?? undefined,
      slideDur: voice.glideSec,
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
