/**
 * Public audio API: music arrangements, biome ambience + synthesized SFX.
 *
 *   music.play('woods')   — switches arrangement on the next bar line
 *   music.stop()
 *   sfx('coin')
 *
 * Everything is synthesized by the chip (src/audio/chip.ts) — no audio files.
 */
import { Platform } from 'react-native';
import { getIsAppActive, subscribeAppActive } from '@/utils/appLifecycle';
import { registerAudioInspector } from '@/utils/perfWatchdog';
import { ambience } from './ambience';
import {
  AUTO_BALANCE_PROFILES,
  measureAudioLoudness,
  runAutoBalance,
} from './autoBalance';
import { band, chordConsonantLadderDegree, CUE_NAMES } from './band';
import { chip, foldFreq, noteToFreq, type SfxTier, type Space } from './chip';
import {
  AudioConfigStore,
  deepClone,
  FACTORY_AUDIO_CONFIG,
  getActiveAudioConfig,
  SONG_CATALOG,
  SONG_IDS,
  useAudioConfig,
  withOfflineAudioConfigSync,
} from './config';
import type { FightMood } from './director';
import { FIGHTER_VOICE_IDS, FIGHTER_VOICE_META, type FighterCallKind, type FighterVoiceId } from './fighterVoices';
import { drum, note, type InstrumentId } from './instruments';
import { audioFlags } from './settings';
import {
  adaptCueInstrument,
  classifyWeaponRole,
  getSongPack,
  isSynthwaveSong,
  songChordVoicing,
  songSafeLadderDegree,
  SONG_PACKS,
  SYNTHWAVE_SONG_IDS,
  type SynthwaveSongId,
} from './songPacks';
import { ARRANGEMENTS } from './songs';
import { degreeToFreq } from './theory';
import type { BattlePhase, SongId, SongMetadata, SongPack, SongSfxPalette, WeaponRoleFamily } from './types';
import { WEAPON_VOICES } from './voices';

export const audioSupported = (): boolean => chip.available;

const setAudioSessionType = (type: 'playback' | 'ambient') => {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as unknown as { audioSession?: { type: string } };
  if (nav.audioSession && nav.audioSession.type !== type) {
    try { nav.audioSession.type = type; } catch { /* unsupported */ }
  }
};

const suspendIfSilent = () => {
  if (!audioFlags.music && !audioFlags.sfx) {
    band.halt();
    ambience.suspend();
    chip.suspend();
    unlockedLiveCtx = null;
    setAudioSessionType('ambient');
  } else {
    const ctx = chip.liveContext;
    if (!ctx || ctx.state !== 'running') {
      attachGestureListeners();
    }
    ambience.sync();
  }
};

export const setMusicEnabled = (on: boolean) => {
  const prev = audioFlags.music;
  audioFlags.music = on;
  if (!on) {
    band.halt();
    suspendIfSilent();
  } else if (prev && band.isPlaying) {
    notifyAudioUnlockListeners();
    return;
  } else if (band.current) {
    band.play(band.current);
  } else {
    ambience.sync();
  }
  notifyAudioUnlockListeners();
};
let sfxSetting = true;
let sfxOverride: boolean | null = null;
/** The player's sound-effects setting (Options menu). */
export const setSfxEnabled = (on: boolean) => {
  sfxSetting = on;
  audioFlags.sfx = sfxOverride ?? sfxSetting;
  suspendIfSilent();
};
/**
 * A screen with its own sound switch (Adventure's map button) decides for as
 * long as it is open; `null` hands the decision back to the player's setting.
 */
export const setSfxOverride = (on: boolean | null) => {
  sfxOverride = on;
  audioFlags.sfx = sfxOverride ?? sfxSetting;
  suspendIfSilent();
};

let unlockedLiveCtx: AudioContext | null = null;
let syncingPlayback = false;
const audioUnlockListeners = new Set<() => void>();
let gestureListenersAttached = false;
let lastDownUnlockMs = -Infinity;
let lastActivationUnlockMs = -Infinity;
const DOWN_GESTURE_EVENTS = ['pointerdown', 'touchstart', 'mousedown'] as const;
const ACTIVATION_GESTURE_EVENTS = ['touchend', 'pointerup', 'click', 'keydown'] as const;
const GESTURE_DEDUPE_WINDOW_MS = 48;

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

const detachGestureListeners = () => {
  if (!gestureListenersAttached) return;
  gestureListenersAttached = false;
  if (typeof document === 'undefined' || typeof document.removeEventListener !== 'function') return;
  for (const e of DOWN_GESTURE_EVENTS) {
    document.removeEventListener(e, downGestureUnlockHandler, { capture: true });
  }
  for (const e of ACTIVATION_GESTURE_EVENTS) {
    document.removeEventListener(e, activationGestureUnlockHandler, { capture: true });
  }
};

const attachGestureListeners = () => {
  if (gestureListenersAttached) return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (typeof document.addEventListener !== 'function') return;
  if (!chip.available) return;
  gestureListenersAttached = true;
  for (const e of DOWN_GESTURE_EVENTS) {
    document.addEventListener(e, downGestureUnlockHandler, { capture: true, passive: true });
  }
  for (const e of ACTIVATION_GESTURE_EVENTS) {
    document.addEventListener(e, activationGestureUnlockHandler, { capture: true, passive: true });
  }
};

const handleDedupedGestureUnlock = (isActivation: boolean) => {
  if (!getIsAppActive()) return;
  if (!audioFlags.music && !audioFlags.sfx) return;
  const ctx = chip.liveContext;
  if (ctx && unlockedLiveCtx === ctx && ctx.state === 'running') {
    detachGestureListeners();
    if (band.current && audioFlags.music && !band.isPlaying) {
      band.play(band.current);
    }
    return;
  }
  // Mobile browsers fire `pointerdown`+`touchstart`+`mousedown` and `touchend`+`pointerup`+`click`
  // back-to-back for a single tap. Dedupe each phase independently so iOS WebKit activation events
  // (`touchend`/`click`) are never suppressed by an earlier `touchstart`, while avoiding 3× work!
  const t = nowMs();
  if (isActivation) {
    if (ctx && t - lastActivationUnlockMs < GESTURE_DEDUPE_WINDOW_MS) return;
    lastActivationUnlockMs = t;
  } else {
    if (ctx && t - lastDownUnlockMs < GESTURE_DEDUPE_WINDOW_MS) return;
    lastDownUnlockMs = t;
  }
  unlockAudio();
};

function downGestureUnlockHandler() {
  handleDedupedGestureUnlock(false);
}

function activationGestureUnlockHandler() {
  handleDedupedGestureUnlock(true);
}

const notifyAudioUnlockListeners = () => {
  audioUnlockListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore subscriber errors */
    }
  });
};

/**
 * True on Web while music is enabled and the browser's autoplay policy is holding
 * Web Audio suspended until the player's first interaction.
 */
export const isAudioAwaitingGesture = (): boolean =>
  Platform.OS === 'web' && audioFlags.music && chip.isAwaitingUserGesture;

/** Subscribe to Web Audio autoplay-lock / unlock state changes (for subtle UI cues). */
export const subscribeAudioUnlock = (listener: () => void): (() => void) => {
  audioUnlockListeners.add(listener);
  return () => {
    audioUnlockListeners.delete(listener);
  };
};

const startPendingPlayback = (ctx: AudioContext, cushionSec = 2.2) => {
  if (syncingPlayback) return;
  if (!getIsAppActive() || ctx.state !== 'running') return;
  syncingPlayback = true;
  try {
    setAudioSessionType('playback');
    const alreadyUnlocked = unlockedLiveCtx === ctx;
    unlockedLiveCtx = ctx;
    detachGestureListeners();
    chip.markLiveRunning(ctx);
    if (band.current && audioFlags.music) {
      if (!band.isPlaying) band.play(band.current);
      else if (!alreadyUnlocked) band.cushion(cushionSec);
    }
    if (!alreadyUnlocked || !ambience.isPlaying) {
      ambience.sync();
    }
  } finally {
    syncingPlayback = false;
  }
  notifyAudioUnlockListeners();
};

/**
 * Probe whether Web Audio is allowed to run immediately on load (Chrome MEI,
 * installed PWA, Safari Allow Auto-Play) without calling `ctx.resume()` before a gesture.
 */
export const probeAutoplay = (): boolean => {
  if (!getIsAppActive()) return false;
  if (!audioFlags.music && !audioFlags.sfx) return false;
  if (!chip.ensure(false, false)) {
    notifyAudioUnlockListeners();
    return false;
  }
  const ctx = chip.liveContext;
  if (ctx && ctx.state === 'running') {
    startPendingPlayback(ctx, 2.2);
    return true;
  }
  return Platform.OS !== 'web';
};

/**
 * Unlock audio inside a real user gesture. iOS (Safari, Chrome, and installed
 * PWAs all use WebKit) only lets audio start from "activation" events such as
 * touchend or click, not touchstart. It also wants a sound actually played
 * inside that gesture.
 */
export const unlockAudio = () => {
  if (!getIsAppActive()) return;
  if (!audioFlags.music && !audioFlags.sfx) return;
  const existing = chip.liveContext;
  if (existing && unlockedLiveCtx === existing && existing.state === 'running') {
    detachGestureListeners();
    if (band.current && audioFlags.music && !band.isPlaying) {
      band.play(band.current);
    }
    return;
  }
  // Web Audio is "ambient" on iOS by default, so the ring/silent switch mutes
  // it. Mark this as playback audio while actively playing (Safari 16.4+).
  setAudioSessionType('playback');
  if (!chip.ensure(true, false)) return;
  const ctx = chip.liveContext;
  if (!ctx) return;
  const needsSilentNudge = unlockedLiveCtx !== ctx || ctx.state !== 'running';
  if (ctx.state !== 'running') {
    unlockedLiveCtx = null;
    void Promise.resolve(ctx.resume())
      .then(() => {
        if (getIsAppActive() && ctx.state === 'running') {
          startPendingPlayback(ctx, 2.2);
        }
      })
      .catch(() => undefined);
  } else {
    startPendingPlayback(ctx, 2.2);
  }
  if (needsSilentNudge) {
    try {
      // One silent sample — the classic iOS "unlock" nudge (only when context needs activation)
      const b = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(ctx.destination);
      src.start(0);
    } catch { /* ignore */ }
  }
};

const installGestureUnlock = () => {
  // React to async AudioContext statechange transitions (e.g. iOS WebKit resuming after gesture or interruption)
  chip.subscribeAutoplayState(() => {
    const ctx = chip.liveContext;
    if (ctx && ctx.state === 'running') {
      if (getIsAppActive() && (audioFlags.music || audioFlags.sfx)) {
        startPendingPlayback(ctx, 1.8);
      }
    } else if (ctx && ctx.state !== 'running') {
      unlockedLiveCtx = null;
      if (getIsAppActive() && (audioFlags.music || audioFlags.sfx)) {
        // iOS can interrupt Web Audio (calls, Siri, app switch); re-arm gesture unlock on demand
        attachGestureListeners();
      }
    }
    notifyAudioUnlockListeners();
  });

  // Always monitor app foreground/background lifecycle so backgrounded apps never
  // keep Web Audio DSP or Band sequencers running (even on iOS 'playback' audioSession).
  subscribeAppActive((active) => {
    if (!active) {
      band.halt();
      ambience.suspend();
      chip.suspend();
      unlockedLiveCtx = null;
      setAudioSessionType('ambient');
      return;
    }
    if (!audioFlags.music && !audioFlags.sfx) return;
    const ctx = chip.liveContext;
    if (ctx && ctx.state !== 'closed') {
      setAudioSessionType('playback');
      if (ctx.state === 'running') {
        startPendingPlayback(ctx, 1.6);
      } else {
        unlockedLiveCtx = null;
        // Re-arm gesture unlock until resume() succeeds so interrupted iOS contexts always recover
        attachGestureListeners();
        void Promise.resolve(ctx.resume())
          .then(() => {
            if (getIsAppActive() && ctx.state === 'running') {
              startPendingPlayback(ctx, 1.6);
            }
          })
          .catch(() => undefined);
      }
    } else {
      attachGestureListeners();
      if (chip.ctx) {
        ambience.sync();
      }
    }
  });

  registerAudioInspector(() => ({
    state: chip.liveContext?.state ?? 'uninitialized',
    voiceCount: chip.voiceCount,
  }));

  attachGestureListeners();
};

// ─── Music & Ambience ──────────────────────────────────────────────────────

/** The band plays the music (src/audio/band.ts). `music.play('woods')` switches arrangement on the next bar line. */
export const music = band;
export {
  adaptCueInstrument,
  ambience,
  AudioConfigStore,
  band,
  classifyWeaponRole,
  FACTORY_AUDIO_CONFIG,
  FIGHTER_VOICE_IDS,
  FIGHTER_VOICE_META,
  getSongPack,
  isSynthwaveSong,
  songChordVoicing,
  songSafeLadderDegree,
  SONG_CATALOG,
  SONG_IDS,
  SONG_PACKS,
  SYNTHWAVE_SONG_IDS,
  useAudioConfig,
};
export type { AudioConfig, AudioConfigSection, AudioConfigSnapshot } from './config';
export type { CueName, DuelStatus, LoadoutPreviewState } from './band';
export type { FightMood, Mix } from './director';
export type { AmbienceBiome, AmbienceKind } from './ambience';
export type { BattlePhase, FighterCallKind, FighterVoiceId, SongId, SongMetadata, SongPack, SongSfxPalette, SynthwaveSongId, WeaponRoleFamily };

// ─── SFX ───────────────────────────────────────────────────────────────────

export type SfxName =
  | 'click' | 'deselect' | 'match' | 'invalid' | 'grace' | 'heart' | 'hint' | 'graceGain' | 'coin'
  | 'explosion' | 'laser' | 'ricochet' | 'deal' | 'confirm' | 'back' | 'gameOver'
  | 'hit' | 'rainbow' | 'hurt' | 'levelup' | 'star1' | 'star2' | 'star3' | 'unlock'
  | 'foeDefeated' | 'wave' | 'tick' | 'victory' | 'whoosh' | 'freeze';

let lastPlayed: Partial<Record<SfxName, number>> = {};

export const sfx = (name: SfxName) => {
  if (!audioFlags.sfx) return;
  if (nowOverride === null && !getIsAppActive()) return;
  const sfxCfg = getActiveAudioConfig().legacySfx[name];
  if (sfxCfg && (!sfxCfg.enabled || sfxCfg.gain <= 0)) return;
  const gainScale = sfxCfg?.gain ?? 1;
  if (!chip.ensure()) return;
  const now = nowOverride ?? chip.now;
  // de-dupe very rapid repeats (e.g. 3 coin events from one match)
  const last = lastPlayed[name];
  if (last !== undefined && now >= last && now - last < 0.035) return;
  lastPlayed[name] = now;
  const t = now + 0.012;
  const T = (freq: number, at: number, dur: number, o: Partial<Parameters<typeof chip.tone>[0]> = {}) =>
    chip.tone({ voice: 'pulse1', freq, at, dur, duty: 0.25, bus: 'sfx', tier: 'B', ...o, vol: (o.vol ?? 0.5) * gainScale });

  const N = (o: Parameters<typeof chip.noise>[0]) =>
    chip.noise({ ...o, vol: (o.vol ?? 0.4) * gainScale });

  const I = (inst: InstrumentId, n: string, dt: number, dur: number, vol: number, tier: SfxTier = 'B', space?: Space) =>
    note(inst, noteToFreq(n), t + dt, dur, { vol: vol * gainScale, bus: 'sfx', tier, space });

  // Per-song adaptive Synthwave SFX: when any of the 5 synthwave tracks is active,
  // lock Free Play card matches, clicks, menus, coins, stars & effects to the active
  // song's exact key, mode, live chord voicing, tape tuning, warm filter & bespoke palette!
  // (Frozen Classic NShapes falls straight through to the original C-major chiptune SFX below.)
  const hc = band.harmonicContext(t);
  if (hc.pack) {
    const pack = hc.pack;
    const pal = pack.sfxPalette;
    const foldHz = getActiveAudioConfig().buses.foldFreqHz;
    const v0 = hc.voicing[0] ?? 0;
    const v1 = hc.voicing[1] ?? 2;
    const v2 = hc.voicing[2] ?? 4;
    const v3 = hc.voicing[3] ?? 7;
    const sf = (deg: number, oct: number) => foldFreq(degreeToFreq(hc.mode, hc.key, deg, oct), foldHz);
    const S = (
      inst: InstrumentId,
      deg: number,
      oct: number,
      dt: number,
      dur: number,
      vol: number,
      opts: { tier?: SfxTier; space?: Space; lpHz?: number; pan?: number; slideTo?: number } = {}
    ) =>
      note(inst, sf(deg, oct), t + dt, dur, {
        vol: vol * gainScale,
        bus: 'sfx',
        tier: opts.tier ?? 'B',
        space: opts.space ?? 'sfxRoom',
        lpHz: opts.lpHz ?? pal.cueLpHz,
        detuneCents: pack.tuningCents,
        pan: opts.pan,
        slideTo: opts.slideTo,
      });

    switch (name) {
      case 'click':
        S(pal.tapInst, hc.root + v2, pal.tapOctave, 0, 0.1, 0.4, { tier: 'C', space: 'dry', lpHz: pal.tapLpHz });
        return;
      case 'deselect':
        S(pal.tapInst, hc.root + v1, Math.max(3, pal.tapOctave - 1), 0, 0.1, 0.34, { tier: 'C', space: 'dry', lpHz: Math.round(pal.tapLpHz * 0.85) });
        return;
      case 'deal':
        N({ at: t, dur: 0.05, vol: 0.16, short: false, filter: Math.min(4400, pal.tapLpHz * 1.35), bus: 'sfx', tier: 'C', space: 'dry' });
        return;
      case 'match': {
        const chordSteps = [v0, v1, v2, v0 + 7];
        chordSteps.forEach((d, i) =>
          S(pal.chordInst, hc.root + d, 4, i * 0.038, 0.36, 0.64, {
            tier: 'A',
            space: 'sfxRoom',
            lpHz: pal.matchLpHz,
            pan: -0.35 + (i / 3) * 0.7,
          })
        );
        S(pal.bellInst, hc.root + v3, pal.chimeOctave, 0.008, 0.46, 0.66, { tier: 'A', space: 'sfxRoom', lpHz: pal.matchLpHz });
        return;
      }
      case 'invalid':
        S(pal.tapInst, hc.root, 3, 0, 0.12, 0.56, { tier: 'A', space: 'dry', lpHz: pal.tapLpHz, slideTo: sf(hc.root - 1, 3) });
        S(pal.tapInst, hc.root, 3, 0.09, 0.16, 0.52, { tier: 'A', space: 'dry', lpHz: Math.round(pal.tapLpHz * 0.8), slideTo: sf(hc.root - 2, 3) });
        drum(pal.tapDrum, t, 0.28 * gainScale, 'sfx', undefined, false, 'A', 'dry');
        return;
      case 'grace':
        S(pal.bellInst, hc.root + v2, pal.chimeOctave, 0, 0.11, 0.52, { lpHz: pal.cueLpHz });
        S(pal.bellInst, hc.root + v0, pal.chimeOctave, 0.06, 0.16, 0.48, { lpHz: pal.cueLpHz });
        return;
      case 'heart':
        [v0, v1, v2, v0 + 7].forEach((d, i) =>
          S(pal.chordInst, hc.root + d, 4, i * 0.048, 0.44, 0.7, { lpHz: pal.matchLpHz, pan: i % 2 ? 0.32 : -0.32 })
        );
        return;
      case 'hint':
        S(pal.sparkleInst, hc.root + v2, pal.chimeOctave, 0, 0.24, 0.68, { lpHz: pal.cueLpHz, pan: -0.25 });
        S(pal.sparkleInst, hc.root + v0 + 7, pal.chimeOctave, 0.07, 0.36, 0.7, { lpHz: pal.cueLpHz, pan: 0.25 });
        return;
      case 'graceGain':
        S(pal.sparkleInst, hc.root + v2, pal.chimeOctave, 0, 0.09, 0.52);
        S(pal.sparkleInst, hc.root + v0 + 7, pal.chimeOctave, 0.055, 0.14, 0.56);
        return;
      case 'coin':
        S(pal.sparkleInst, hc.root + v2, pal.chimeOctave, 0, 0.17, 0.58, { pan: -0.2 });
        S(pal.sparkleInst, hc.root + v0 + 7, pal.chimeOctave, 0.06, 0.26, 0.62, { pan: 0.2 });
        return;
      case 'explosion':
        N({ at: t, dur: 0.32, vol: 0.74, filter: Math.min(1800, pal.matchLpHz * 0.5), sweepTo: 120, bus: 'sfx', tier: 'A', space: 'sfxRoom' });
        return;
      case 'laser':
        S(pal.bellInst, hc.root + v0 + 7, Math.min(5, pal.chimeOctave + 1), 0, 0.18, 0.56, { slideTo: sf(hc.root, 3) });
        return;
      case 'ricochet':
        [v2, v3, v1].forEach((d, i) => S(pal.sparkleInst, hc.root + d, pal.chimeOctave, i * 0.05, 0.07, 0.42, { pan: -0.4 + i * 0.4 }));
        return;
      case 'confirm':
        S(pal.tapInst, hc.root + v0, pal.tapOctave, 0, 0.11, 0.5, { tier: 'C', space: 'dry', lpHz: pal.tapLpHz });
        S(pal.tapInst, hc.root + v2, pal.tapOctave, 0.058, 0.15, 0.52, { tier: 'C', space: 'dry', lpHz: pal.tapLpHz });
        return;
      case 'back':
        S(pal.tapInst, hc.root + v2, pal.tapOctave, 0, 0.11, 0.42, { tier: 'C', space: 'dry', lpHz: pal.tapLpHz });
        S(pal.tapInst, hc.root + v0, pal.tapOctave, 0.058, 0.13, 0.4, { tier: 'C', space: 'dry', lpHz: Math.round(pal.tapLpHz * 0.85) });
        return;
      case 'whoosh':
        N({ at: t, dur: 0.25, vol: 0.28, filter: 520, sweepTo: Math.min(4800, pal.matchLpHz * 1.1), bus: 'sfx', tier: 'B' });
        return;
      case 'hit':
        N({ at: t, dur: 0.12, vol: 0.52, filter: Math.min(1400, pal.tapLpHz * 0.5), sweepTo: 260, bus: 'sfx', tier: 'A', space: 'dry' });
        S(pal.stabInst, hc.root, 3, 0, 0.11, 0.46, { tier: 'A', space: 'dry', lpHz: pal.tapLpHz, slideTo: sf(hc.root - 7, 3) });
        return;
      case 'rainbow':
        [0, 1, 2, 3, 4, 5].forEach((r, i) =>
          S(pal.sparkleInst, chordConsonantLadderDegree(pack, hc.barAt, hc.root, r), pal.chimeOctave, i * 0.035, 0.14, 0.48, {
            lpHz: pal.matchLpHz,
            pan: -0.5 + (i / 5) * 1.0,
          })
        );
        N({ at: t, dur: 0.2, vol: 0.3, filter: Math.min(1800, pal.matchLpHz * 0.55), sweepTo: 220, bus: 'sfx', tier: 'B' });
        return;
      case 'hurt':
        S(pal.stabInst, hc.root, 2, 0, 0.24, 0.65, { tier: 'S', space: 'dry', lpHz: pal.tapLpHz, slideTo: sf(hc.root - 7, 2) });
        N({ at: t, dur: 0.2, vol: 0.38, filter: 480, bus: 'sfx', tier: 'S', space: 'dry' });
        return;
      case 'levelup': band.cue('levelUp'); return;
      case 'star1':
        S(pal.bellInst, hc.root + v0, pal.chimeOctave, 0, 0.55, 0.78, { tier: 'A', lpHz: pal.matchLpHz });
        return;
      case 'star2':
        S(pal.bellInst, hc.root + v2, pal.chimeOctave, 0, 0.55, 0.8, { tier: 'A', lpHz: pal.matchLpHz });
        return;
      case 'star3':
        S(pal.bellInst, hc.root + v0 + 7, pal.chimeOctave, 0, 0.85, 0.86, { tier: 'A', space: 'hall', lpHz: pal.matchLpHz });
        S(pal.swellInst, hc.root + v0, 4, 0, 0.85, 0.66, { tier: 'A', space: 'hall', lpHz: pal.matchLpHz });
        return;
      case 'unlock': band.cue('weaponGet'); return;
      case 'victory': band.finale(true); return;
      case 'gameOver': band.finale(false); return;
      case 'foeDefeated':
        N({ at: t, dur: 0.5, vol: 0.62, filter: Math.min(2400, pal.matchLpHz * 0.75), sweepTo: 90, bus: 'sfx', tier: 'S' });
        [v2, v1, v0, v0].forEach((d, i) =>
          S(pal.stabInst, hc.root + d, i === 3 ? 3 : 4, 0.05 + i * 0.07, 0.14, 0.5, { tier: 'S', lpHz: pal.matchLpHz })
        );
        return;
      case 'wave':
        [v0, v0, v2].forEach((d, i) => S(pal.stabInst, hc.root + d, 4, i * 0.1, 0.12, 0.54, { tier: 'A', lpHz: pal.matchLpHz }));
        return;
      case 'tick':
        drum(pal.tapDrum, t, 0.24 * gainScale, 'sfx', undefined, false, 'C', 'dry');
        return;
      case 'freeze':
        [5, 4, 2, 1, 0].forEach((r, i) =>
          S(pal.sparkleInst, chordConsonantLadderDegree(pack, hc.barAt, hc.root, r), pal.chimeOctave, i * 0.05, 0.26, 0.46, {
            lpHz: pal.cueLpHz,
            pan: i % 2 ? 0.35 : -0.35,
          })
        );
        N({ at: t, dur: 0.48, vol: 0.22, short: true, filter: Math.min(4800, pal.matchLpHz * 1.35), sweepTo: 1800, bus: 'sfx', tier: 'B' });
        return;
    }
  }

  switch (name) {
    // Menus are played dry in Tier C on the same instruments as the fights, in the map's key (C)
    case 'click': I('kalimba', 'G5', 0, 0.1, 0.42, 'C', 'dry'); break;
    case 'deselect': I('kalimba', 'E5', 0, 0.1, 0.36, 'C', 'dry'); break;
    case 'deal': N({ at: t, dur: 0.05, vol: 0.18, short: false, filter: 5000, bus: 'sfx', tier: 'C', space: 'dry' }); break;
    case 'match': ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => I('harp', n, i * 0.04, 0.38, 0.72, 'A')); I('bell', 'C6', 0, 0.5, 0.78, 'A'); break;
    case 'invalid': T(220, t, 0.12, { duty: 0.5, slideTo: 140, tier: 'A', space: 'dry' }); T(233, t + 0.1, 0.16, { duty: 0.5, slideTo: 110, tier: 'A', space: 'dry' }); break;
    case 'grace': T(noteToFreq('E6'), t, 0.06, { duty: 0.5 }); T(noteToFreq('B5'), t + 0.06, 0.12, { duty: 0.5 }); break;
    case 'heart': ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => I('harp', n, i * 0.05, 0.45, 0.8)); break;
    case 'hint': I('celesta', 'G5', 0, 0.25, 0.8); I('celesta', 'C6', 0.07, 0.4, 0.8); break;
    case 'graceGain': T(noteToFreq('G5'), t, 0.05); T(noteToFreq('D6'), t + 0.05, 0.1); break;
    case 'coin': I('glock', 'G6', 0, 0.18, 0.65); I('glock', 'C7', 0.06, 0.28, 0.65); break;
    case 'explosion': N({ at: t, dur: 0.32, vol: 0.78, filter: 1600, sweepTo: 140, bus: 'sfx', tier: 'A', space: 'sfxRoom' }); break;
    case 'laser': T(2200, t, 0.18, { duty: 0.125, slideTo: 300 }); break;
    case 'ricochet': [1800, 2400, 1600].forEach((f, i) => T(f, t + i * 0.05, 0.04, { duty: 0.125, vol: 0.3 })); break;
    case 'confirm': I('kalimba', 'C5', 0, 0.12, 0.55, 'C', 'dry'); I('kalimba', 'G5', 0.06, 0.16, 0.55, 'C', 'dry'); break;
    case 'back': I('kalimba', 'G5', 0, 0.12, 0.45, 'C', 'dry'); I('kalimba', 'C5', 0.06, 0.14, 0.45, 'C', 'dry'); break;
    case 'whoosh': N({ at: t, dur: 0.25, vol: 0.3, filter: 600, sweepTo: 5000, bus: 'sfx', tier: 'B' }); break;
    case 'hit':
      N({ at: t, dur: 0.12, vol: 0.55, filter: 1200, sweepTo: 300, bus: 'sfx', tier: 'A', space: 'dry' });
      T(330, t, 0.1, { duty: 0.5, slideTo: 110, voice: 'pulse2', vol: 0.4, tier: 'A', space: 'dry' });
      break;
    case 'rainbow':
      ['C6', 'D6', 'E6', 'G6', 'A6', 'C7'].forEach((n, i) => T(noteToFreq(n), t + i * 0.035, 0.08, { duty: 0.125, vol: 0.4 }));
      N({ at: t, dur: 0.2, vol: 0.4, filter: 1500, sweepTo: 200, bus: 'sfx', tier: 'B' });
      break;
    case 'hurt':
      T(180, t, 0.25, { duty: 0.5, slideTo: 60, vol: 0.6, tier: 'S', space: 'dry' });
      N({ at: t, dur: 0.2, vol: 0.4, filter: 500, bus: 'sfx', tier: 'S', space: 'dry' });
      break;
    // Legacy jingles consolidated into canonical band cues & finales
    case 'levelup': band.cue('levelUp'); break;
    case 'star1': I('bell', 'E6', 0, 0.6, 0.9, 'A'); break;
    case 'star2': I('bell', 'G6', 0, 0.6, 0.9, 'A'); break;
    case 'star3': I('bell', 'C7', 0, 0.9, 1, 'A', 'hall'); I('bell', 'C6', 0, 0.9, 0.8, 'A', 'hall'); break;
    case 'unlock': band.cue('weaponGet'); break;
    case 'victory': band.finale(true); break;
    case 'gameOver': band.finale(false); break;
    case 'foeDefeated':
      N({ at: t, dur: 0.5, vol: 0.7, filter: 2500, sweepTo: 80, bus: 'sfx', tier: 'S' });
      ['G5', 'E5', 'C5', 'G4'].forEach((n, i) => T(noteToFreq(n), t + 0.05 + i * 0.07, 0.1, { duty: 0.5, voice: 'pulse2', vol: 0.35, tier: 'S' }));
      break;
    case 'wave': ['C5', 'C5', 'G5'].forEach((n, i) => T(noteToFreq(n), t + i * 0.1, 0.08, { duty: 0.125, tier: 'A' })); break;
    case 'tick': T(1000, t, 0.02, { duty: 0.5, vol: 0.25, tier: 'C', space: 'dry' }); break;
    case 'freeze':
      ['B6', 'G6', 'E6', 'B5', 'G5'].forEach((n, i) => T(noteToFreq(n), t + i * 0.05, 0.25, { duty: 0.125, vol: 0.3, vibrato: 0.02 }));
      N({ at: t, dur: 0.5, vol: 0.25, short: true, filter: 9000, sweepTo: 3000, bus: 'sfx', tier: 'B' });
      break;
  }
};

/**
 * Render audio offline (no speakers needed) — used to verify the synth and to
 * export previews. `plan` plays arrangements back-to-back on bar lines, exactly
 * like a live transition; `script` plays a scripted fight (mood changes and
 * cues at given seconds); `sfxReel` plays effects one after another afterwards.
 */
export const renderOffline = async (opts: {
  plan?: { arrangement: string; bars: number }[];
  script?: { seconds: number; events: { at: number; mood?: FightMood; run?: (b: typeof band) => void }[] };
  sfxReel?: SfxName[];
  song?: SongId;
  sampleRate?: number;
  channels?: number;
}): Promise<AudioBuffer | null> => {
  if (typeof window === 'undefined') return null;
  const W = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext };
  if (!W.OfflineAudioContext) return null;
  const sr = opts.sampleRate ?? 22050;
  const cfg = getActiveAudioConfig();
  const songId: SongId = opts.song ?? cfg.soundtrack.activeSong;
  const pack = getSongPack(songId);
  const bpmScale = cfg.soundtrack.songOverrides[songId]?.bpmScale ?? 1;
  // estimate length using the active (or requested) song's BPM
  let seconds = 0.5;
  for (const p of opts.plan ?? []) {
    const arr = ARRANGEMENTS[p.arrangement] ?? ARRANGEMENTS.map;
    const bpm = pack ? pack.meta.bpm * bpmScale : arr.bpm;
    seconds += (p.bars * 16 * 60) / bpm / 4;
  }
  seconds += (opts.script?.seconds ?? 0) + (opts.script ? 2.5 : 0);
  seconds += (opts.sfxReel?.length ?? 0) * 0.7 + 0.5;

  // Schedule synchronously while restoring chip, audioFlags, and offlineOverrideConfig
  // BEFORE awaiting startRendering() so live ticks/mute toggles never race with offline bounces.
  const scheduleOffline = (): OfflineAudioContext => {
    const ctx = new W.OfflineAudioContext!(opts.channels ?? 1, Math.ceil(seconds * sr), sr);
    const restore = chip.useContext(ctx);
    const was = { ...audioFlags };
    audioFlags.sfx = true;
    audioFlags.music = true;
    try {
      let t = 0.05;
      if (opts.plan?.length) t = band.renderPassage(opts.plan, t) + 0.3;
      if (opts.script) t = band.renderScript(opts.script.seconds, opts.script.events, t) + 2.5;
      for (const name of opts.sfxReel ?? []) {
        withNow(t, () => sfx(name));
        t += 0.7;
      }
      return ctx as OfflineAudioContext;
    } finally {
      Object.assign(audioFlags, was);
      restore();
    }
  };

  let offlineCtx: OfflineAudioContext;
  if (opts.song !== undefined && opts.song !== cfg.soundtrack.activeSong) {
    const overrideCfg = deepClone(cfg);
    overrideCfg.soundtrack.activeSong = opts.song;
    offlineCtx = withOfflineAudioConfigSync(overrideCfg, scheduleOffline);
  } else {
    offlineCtx = scheduleOffline();
  }
  return offlineCtx.startRendering();
};

let nowOverride: number | null = null;
const withNow = (t: number, fn: () => void) => {
  const prevNow = nowOverride;
  const prevLastPlayed = lastPlayed;
  nowOverride = t;
  lastPlayed = {};
  try {
    band.atTime(t, fn);
  } finally {
    nowOverride = prevNow;
    lastPlayed = prevLastPlayed;
  }
};

installGestureUnlock();

export {
  AUTO_BALANCE_PROFILE_IDS,
  AUTO_BALANCE_PROFILES,
  applyAutoBalanceDspPreset,
  measureAudioLoudness,
  runAutoBalance,
  type AutoBalanceOptions,
  type AutoBalanceProfile,
  type AutoBalanceProfileId,
  type AutoBalanceProgress,
  type AutoBalanceResult,
  type FullMixAudit,
  type LoudnessMetrics,
} from './autoBalance';

// Dev handle for poking the synth from the browser console: __nshapesAudio.sfx('rainbow')
if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__nshapesAudio = {
    chip,
    music,
    band,
    ambience,
    sfx,
    renderOffline,
    measureAudioLoudness,
    runAutoBalance,
    AUTO_BALANCE_PROFILES,
    AudioConfigStore,
    FACTORY_AUDIO_CONFIG,
    setSfxEnabled,
    setSfxOverride,
    setMusicEnabled,
    audioFlags,
    CUE_NAMES,
    WEAPON_VOICES,
    FIGHTER_VOICE_IDS,
    SONG_IDS,
    SONG_CATALOG,
    SONG_PACKS,
  };
}
