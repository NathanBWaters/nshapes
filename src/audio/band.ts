/**
 * The band: the live score of a fight.
 *
 * One sequencer plays the tune in 16-bar A-B form (plus 1-bar INTRO_PICKUP on
 * fight entry), layers (lead, bass, drums, arpeggio, pad, counter-melody), a
 * riff for each weapon you hold, a duet for each evolution, and capped warning
 * figures for what is on the board. The director (src/audio/director.ts) says
 * which layers play; this file plays them.
 *
 * Every effect ("cue") is music too, prioritized across 4 tiers (S / A / B / C):
 *   - Reactive, parry, hurt, tally & UI cues fire immediately (4 ms lookahead)
 *     while staying 100% scale-locked to the active bar.
 *   - Rhythmic Set cascades align to the 32nd-note grid inside band.stretch.
 *   - Hit cues open with dry <2 ms impactCrack + tight 40-58 ms impactPunch
 *     finishing inside visual hitstop.
 *
 * With music switched off the sequencer stops, cues still play (in the world's
 * home key), and quiet procedural biome ambience stays alive until SFX is also
 * muted or the app backgrounds.
 */
import { getIsAppActive } from '@/utils/appLifecycle';
import { registerInterval } from '@/utils/perfWatchdog';
import { ambience } from './ambience';
import { chip, foldFreq, type SfxTier, type Space } from './chip';
import { getActiveAudioConfig, registerAudioEngineSync, setActiveSong as setConfigActiveSong, type CueConfig } from './config';
import { DEFAULT_CUE_TIERS, DEFAULT_IMMEDIATE_CUE_SET, FACTORY_AUDIO_CONFIG } from './defaults';
import { direct, restingMix, worldTone, type FightMood, type Mix } from './director';
import { playFighterVoice, type FighterCallKind } from './fighterVoices';
import {
  DRUMS,
  downlifter,
  drum,
  getActiveInstrumentPatch,
  impactPunch,
  note,
  riser,
  subDrop,
  type DrumId,
  type InstrumentId,
} from './instruments';
import { audioFlags } from './settings';
import { adaptCueInstrument, classifyWeaponRole, getSongPack, isSynthwaveSong, songChordVoicing } from './songPacks';
import { ARRANGEMENTS, INTRO_PICKUP, getActiveArrangement, getActiveMelody, type Arrangement } from './songs';
import { SynthwaveConductor, synthwaveChordRoot, type DuelStatus } from './synthwaveConductor';
import { themeOf } from './themes';
import { chordRoot, degreeToFreq, degreeToSemis, isMinor, ladderDegree, ladderRung, nextGridTime, parseNote, type ModeName } from './theory';
import { activeWeaponVoice, riffNotes, stingOf, type EvolutionGroove, type WeaponVoice } from './voices';
import type { BattlePhase, CueName, SongId, SongPack } from './types';

export type { CueName, DuelStatus };

/** The instrument that doubles the tune in each world once the band fills in */
const WORLD_COLOUR: Record<string, InstrumentId> = {
  title: 'kalimba',
  story: 'celesta',
  camp: 'harp',
  map: 'celesta',
  meadow: 'glock',
  woods: 'flute',
  canyon: 'banjo',
  peaks: 'celesta',
  summit: 'celesta',
  boss: 'brass',
};

const BASS_STEP: Record<string, number> = { R: 0, '3': 2, '5': 4, '7': 6, '8': 7 };

/** Drum bars an evolution plays instead of the world's own: k kick · s snare · h hat · o open hat · c clap */
const GROOVES: Record<EvolutionGroove, string> = FACTORY_AUDIO_CONFIG.musicLayers.evolutionGrooves;
const LOUNGE_DRUMS = FACTORY_AUDIO_CONFIG.musicLayers.loungeDrums;

/** Monotonic gain scaling for Set payout tiers 0..3 (-5 dB, -2 dB, 0 dB, +1 dB). */
export const PAYOUT_TIER_GAIN = [0.56, 0.79, 1.0, 1.12] as const;

/** Dev builds only: when each fight sound will be heard, on the page's own clock. The motion capture times sound against the picture with it. */
interface CueLogEntry { name: string; t: number }
const CUE_LOG_MAX = 500;
const logCue = (name: string, at: number, now: number): void => {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || typeof window === 'undefined' || typeof performance === 'undefined') return;
  const w = window as unknown as { __nshapesCueLog?: CueLogEntry[] };
  const log = (w.__nshapesCueLog ??= []);
  log.push({ name, t: performance.now() + (at - now) * 1000 });
  if (log.length > CUE_LOG_MAX) log.splice(0, log.length - CUE_LOG_MAX);
};

/** Immediate reactive, parry, tally, kill-cam & UI cues (4 ms lookahead, scale-locked). */
export const IMMEDIATE_CUES: ReadonlySet<CueName> = DEFAULT_IMMEDIATE_CUE_SET;

/** Explicit 4-tier priority assignment for every cue. */
export const CUE_TIER: Record<CueName, SfxTier> = DEFAULT_CUE_TIERS;

export interface LoadoutPreviewState {
  phase: BattlePhase;
  weapons: readonly string[];
  weaponLevels?: Record<string, number>;
  /** Optional newly equipped/swapped weapon ID given a brief welcoming spotlight bloom. */
  highlightWeaponId?: string | null;
}

export interface CueOpts {
  /** How big the thing is (damage, coins, a count): scales the cue */
  amount?: number;
  /** Position in a chain of effects: later slots play later and higher */
  slot?: number;
  /** Heard this much later than its slot (ms): when its picture lands */
  afterMs?: number;
}

interface CueCtx {
  t: number;
  /** One 32nd note at the current tempo (scaled by per-cue speedScale) */
  g: number;
  mode: ModeName;
  key: number;
  /** Root step of the chord playing at `t` */
  root: number;
  /** Active Synthwave SongPack (null when frozen Classic NShapes is playing). */
  pack: SongPack | null;
  /** Bar index at `t` (used to pull exact chord voicings for card taps & Set matches). */
  barAt: number;
  amount: number;
  slot: number;
  tier: SfxTier;
  /** True when a heavy T2/T3 payout just landed within 120 ms (prevents double subDrop/impactCrack on multSlam) */
  suppressSlamSub?: boolean;
  /** True when a prior KO impact (foeDefeated / slowMoDefeat) landed within 250 ms (prevents triple Tier S stack) */
  suppressKoDup?: boolean;
  /** True when slowMoDefeat landed within 150 ms (prevents duplicate subDrop on killCamShatter) */
  suppressKoSub?: boolean;
  /** Live per-cue AudioConfig tuning overrides */
  gainScale: number;
  pitchMult: number;
  speedScale: number;
  spaceOverride?: Space;
  duckMusicScale: number;
  duckSfxScale: number;
}

const SFX = 'sfx' as const;
/** 50 ms scheduler cadence (20 Hz instead of 40 Hz) paired with >= 160 ms lookahead for identical timing & half the JS wakeups. */
const SCHEDULER_INTERVAL_MS = 50;
const MIN_LOOKAHEAD_SEC = 0.16;

class Band {
  /** Arrangement asked for (remembered while music is off) */
  current: string | null = null;
  private arr: Arrangement | null = null;
  private arrName = 'map';
  private pending: string | null = null;
  private step = 0;
  private introStepsLeft = 0;
  private nextTime = 0;
  private bpm = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  private stopIntervalTrack: (() => void) | null = null;
  private mix: Mix = restingMix('map');
  /** Smoothly eased per-layer energy envelopes (fast attack on match, slow multi-bar release when streak ends or idle) */
  private env = { intensity: 0.5, lead: 1, arp: 0, counter: 0, drums: 2 };
  private mood: FightMood | null = null;
  private heat = new Map<string, number>();
  private turn = 0;
  private spot: string[] = [];
  private soloWeaponId: string | null = null;
  private clockOverride: number | null = null;
  private lastCueAt: Partial<Record<string, number>> = {};
  private lastHeavyPayoutAt = -Infinity;
  private lastKoImpactAt = -Infinity;
  private lastSlowMoDefeatAt = -Infinity;
  private lastFighterCallAt = new Map<string, number>();
  private storyHeroMode = false;
  private freePlayMode = false;
  /** Legacy slow-mo tempo factor (kept at 1 during Tarantino muffled slow-mo so the beat never drags). */
  private slowMo = 1;
  private slowMoTimer: ReturnType<typeof setTimeout> | null = null;
  /** True while Tarantino battle-end underwater low-pass muffling is active (locks filterHz against trailing setMood). */
  private muffleLocked = false;
  /** Adaptive synthwave conductor (used whenever activeSong !== 'classic'). */
  private synthwave = new SynthwaveConductor();
  private playingSong: SongId = getActiveAudioConfig().soundtrack.activeSong;
  private pendingSong: SongId | null = null;
  private previewPhase: BattlePhase | null = null;
  private loadoutPreview: LoadoutPreviewState | null = null;
  /** Remembered equipped weapons for gentle overworld menu instrument coloring (cleared on stop()). */
  private rememberedWeapons: string[] = [];

  /** True while the music transport scheduler is actively running. */
  get isPlaying(): boolean {
    return this.timer !== null;
  }

  /** True while a fight is feeding the band its mood: the fight's own sounds belong to the band. */
  get inFight(): boolean {
    return this.mood !== null;
  }

  /** Active soundtrack song ID (reflects queued bar-line switch immediately for UI). */
  get activeSong(): SongId {
    if (this.timer !== null && this.clockOverride === null) {
      return this.pendingSong ?? this.playingSong;
    }
    return getActiveAudioConfig().soundtrack.activeSong;
  }

  /** Active 3-stage groove phase ('overworld' | 'intro' | 'battle'). */
  get battlePhase(): BattlePhase {
    return this.loadoutPreview?.phase ?? this.previewPhase ?? this.mix.battlePhase;
  }

  /** Live 1-Evo / 2-Evo stereo dueling solo status for Synthwave tracks (Audio Studio telemetry). */
  get duelStatus(): DuelStatus {
    return isSynthwaveSong(this.currentSong()) ? this.synthwave.duelStatus : 'none';
  }

  /** Switch soundtrack song cleanly (persists into AudioConfig and swaps on the next bar line when live). */
  setSong(songId: SongId, opts: { persist?: boolean } = {}) {
    setConfigActiveSong(songId, opts);
    if (this.timer !== null && this.clockOverride === null) {
      if (this.playingSong !== songId) this.pendingSong = songId;
      else this.pendingSong = null;
    } else {
      this.playingSong = songId;
      this.pendingSong = null;
      this.synthwave.reset();
    }
  }

  /** Optional groove phase preview override (e.g. pre-battle screen previews). Pass null to clear. */
  setPreviewPhase(phase: BattlePhase | null) {
    this.previewPhase = phase;
    if (phase) {
      this.mix = { ...this.mix, battlePhase: phase };
    } else {
      this.refreshLiveConfig();
    }
  }

  /**
   * Drive calm live loadout previews outside combat (Before Battle `LevelPreview`,
   * Starfall Summit `SpireEncounterPreview`, Camp Armory): shifts into `'intro'`
   * spice (at identical BPM!) and calmly repeats every equipped weapon's own
   * distinct instrument bar after bar as you change your loadout. Pass `null` to
   * return smoothly to calm Overworld.
   */
  setLoadoutPreview(preview: LoadoutPreviewState | null) {
    if (!preview) {
      this.loadoutPreview = null;
      if (!this.mood) {
        this.heat.clear();
        const base = restingMix(this.current ?? 'map');
        this.mix = this.previewPhase ? { ...base, battlePhase: this.previewPhase } : base;
        this.applyMixToChip(0.35);
      }
      return;
    }

    const weapons = [...new Set(preview.weapons)];
    this.rememberedWeapons = weapons;
    const weaponLevels: Record<string, number> = {};
    for (const id of weapons) {
      weaponLevels[id] = preview.weaponLevels?.[id] ?? 1;
    }
    this.loadoutPreview = {
      phase: preview.phase,
      weapons,
      weaponLevels,
      highlightWeaponId: preview.highlightWeaponId ?? null,
    };

    // Prune heat for removed weapons; softly highlight newly added/swapped weapon
    for (const id of [...this.heat.keys()]) {
      if (!weapons.includes(id)) this.heat.delete(id);
    }
    if (preview.highlightWeaponId && weapons.includes(preview.highlightWeaponId)) {
      this.heat.set(preview.highlightWeaponId, 0.72);
    }

    if (!this.mood) {
      this.mix = this.applyLoadoutPreviewToMix(restingMix(this.current ?? 'map'));
      this.applyMixToChip(0.25);
    }
  }

  private applyLoadoutPreviewToMix(base: Mix): Mix {
    const lp = this.loadoutPreview;
    if (!lp) return this.previewPhase ? { ...base, battlePhase: this.previewPhase } : base;
    return {
      ...base,
      battlePhase: lp.phase,
      tempo: 1, // Never speed up BPM on Before Battle / Loadout preview
      weapons: [...lp.weapons],
      weaponLevels: { ...(lp.weaponLevels ?? {}) },
      spotlights: Math.min(4, lp.weapons.length),
      arp: lp.phase === 'intro' ? true : base.arp,
    };
  }

  private currentSong(): SongId {
    if (this.timer !== null && this.clockOverride === null) {
      return this.playingSong;
    }
    return getActiveAudioConfig().soundtrack.activeSong;
  }

  private targetBpm(arr: Arrangement): number {
    const cfg = getActiveAudioConfig();
    const pack = getSongPack(this.currentSong());
    if (pack) {
      const bpmScale = cfg.soundtrack.songOverrides[pack.meta.id]?.bpmScale ?? 1;
      const synthTempo = Math.max(0.82, Math.min(1.12, 1 + (this.mix.tempo - 1) * 0.45));
      return pack.meta.bpm * bpmScale * synthTempo * this.slowMo;
    }
    return arr.bpm * this.mix.tempo * this.slowMo;
  }

  private get now(): number {
    return this.clockOverride ?? chip.now;
  }

  /** Execute `fn` with a temporary clock override (used by offline SFX reels in index.ts). */
  atTime(t: number, fn: () => void): void {
    const prevClock = this.clockOverride;
    const prevLastCueAt = this.lastCueAt;
    const prevLastFighterCallAt = this.lastFighterCallAt;
    const prevHeavy = this.lastHeavyPayoutAt;
    const prevKo = this.lastKoImpactAt;
    const prevSlowMo = this.lastSlowMoDefeatAt;
    this.clockOverride = t;
    this.lastCueAt = {};
    this.lastFighterCallAt = new Map();
    this.lastHeavyPayoutAt = -Infinity;
    this.lastKoImpactAt = -Infinity;
    this.lastSlowMoDefeatAt = -Infinity;
    try {
      fn();
    } finally {
      this.clockOverride = prevClock;
      this.lastCueAt = prevLastCueAt;
      this.lastFighterCallAt = prevLastFighterCallAt;
      this.lastHeavyPayoutAt = prevHeavy;
      this.lastKoImpactAt = prevKo;
      this.lastSlowMoDefeatAt = prevSlowMo;
    }
  }

  // ─── Transport ────────────────────────────────────────────────────────────

  private cancelRelease() {
    if (this.releaseTimer) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
    }
  }

  /**
   * Adaptive Web Audio lookahead horizon (seconds).
   * - Active combat buffers 0.55 s ahead (< 1 beat) so heavy Level 1-6 Rainbow cascades,
   *   Reanimated bursts, and Android/iOS GC pauses never starve the native audio thread.
   * - Calm overworld screens buffer 1.10 s ahead to ride smoothly through screen mounts.
   */
  private lookaheadSec(): number {
    if (this.mood) return Math.max(MIN_LOOKAHEAD_SEC, 0.55);
    if (this.loadoutPreview) return Math.max(MIN_LOOKAHEAD_SEC, 0.65);
    return Math.max(MIN_LOOKAHEAD_SEC, 1.1);
  }

  /**
   * Pre-fill the native Web Audio hardware queue ahead of a heavy UI route swap
   * (e.g. Main Menu → Adventure Map) so even a 2+ second Low Power Mode React mount
   * plays through on the native audio thread with zero dropout or skipped beats.
   */
  cushion(horizonSec = 3.2) {
    if (!this.timer || !this.arr || !chip.ctx || chip.isOffline) return;
    if (this.mood) return; // Keep active battle scheduling responsive
    if (chip.liveContext && chip.ctx === chip.liveContext && (!getIsAppActive() || chip.liveContext.state !== 'running')) {
      return;
    }
    const now = chip.now;
    const minLead = 0.015;
    if (this.nextTime < now + minLead) {
      this.schedule();
    }
    const target = now + Math.max(this.lookaheadSec(), Math.min(3.5, horizonSec));
    while (this.nextTime < target) this.advance();
  }

  private restingMixForCurrent(name: string): Mix {
    if (name === 'title' && this.freePlayMode) {
      return { ...restingMix('title'), level: 0.65, filterHz: 4200, lounge: true, battlePhase: 'overworld' };
    }
    if (name === 'story' && this.storyHeroMode) {
      return { ...restingMix('story'), mode: 'ionian', leadMode: 'ionian', level: 0.92, battlePhase: 'overworld' };
    }
    return this.applyLoadoutPreviewToMix(restingMix(name));
  }

  play(name: string) {
    this.cancelRelease();
    const known = ARRANGEMENTS[name] ? name : 'map';
    this.current = known;
    this.clearSlowMo();
    if (known !== 'title') this.freePlayMode = false;
    if (known !== 'story') this.storyHeroMode = false;
    if (!this.mood) this.mix = this.restingMixForCurrent(known);
    if (!audioFlags.music) {
      // Even when Music is OFF, keep quiet biome ambience alive if SFX is ON
      if (audioFlags.sfx && chip.ensure()) ambience.setBiome(known);
      else ambience.stop();
      return;
    }
    if (!chip.ensure()) return;
    ambience.setBiome(known);
    if (this.timer && this.arr) {
      if (isSynthwaveSong(this.currentSong())) {
        // Synthwave tracks run continuously across non-battle screens with zero mid-bar restart
        if (this.arrName !== known) this.setArrangement(known);
        this.pending = null;
      } else if (this.arrName !== known) {
        this.pending = known; // Classic swaps cleanly on the next bar line
      }
      this.applyMixToChip(0.35);
      // Immediately top up the lookahead buffer if transitioning onto a wider-horizon screen
      this.schedule();
      return;
    }
    this.setArrangement(known);
    this.pending = null;
    this.playingSong = getActiveAudioConfig().soundtrack.activeSong;
    this.pendingSong = null;
    this.synthwave.reset();
    this.bpm = this.arr ? this.targetBpm(this.arr) : ARRANGEMENTS[known].bpm;
    this.snapEnv(this.mix);
    this.nextTime = chip.now + 0.12;
    this.applied = { filterHz: -1, level: -1, echo: -1 };
    this.applyMixToChip(0.05);
    this.stopIntervalTrack?.();
    this.stopIntervalTrack = registerInterval('Band.scheduler');
    this.timer = setInterval(() => this.schedule(), SCHEDULER_INTERVAL_MS);
    // Synchronously pre-fill the hardware Web Audio lookahead queue BEFORE the first interval tick
    this.schedule();
  }

  /**
   * Defer stopping screen music across React route transitions (e.g. MainMenu → AdventureMap).
   * If the incoming screen calls `play`, `playScreenMusic`, or `enterFight` before `delayMs`,
   * playback continues seamlessly with zero silence gap, zero chord clash, and zero mid-bar jump.
   */
  releaseScreenMusic(screen?: string, delayMs = 150) {
    if (screen && this.current !== screen) return;
    this.cancelRelease();
    const expected = screen ?? this.current;
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = null;
      if (!expected || this.current === expected) {
        this.stop();
      }
    }, delayMs);
  }

  /**
   * Semantic helper for non-battle screens:
   *   - title: warm drumless kalimba/strings/vibes (96 BPM)
   *   - freeplay: gentle lounge continuation of title (level 0.65, 4.2 kHz filter)
   *   - story: dusk Aeolian strings + celesta + timpani (88 BPM)
   *   - storyHero: Beat 3 Hero brightening to Ionian
   *   - camp: cozy campfire vibes + harp + pizz + soft shaker (98 BPM)
   *   - map: adventure map theme (108 BPM)
   */
  playScreenMusic(screen: 'title' | 'freeplay' | 'story' | 'storyHero' | 'camp' | 'map') {
    this.mood = null;
    this.previewPhase = null;
    this.loadoutPreview = null;
    if (screen === 'freeplay') {
      this.storyHeroMode = false;
      this.freePlayMode = true;
      this.play('title');
      this.mix = this.restingMixForCurrent('title');
      this.applyMixToChip(0.45);
      return;
    }
    if (screen === 'storyHero') {
      this.freePlayMode = false;
      this.storyHeroMode = true;
      this.play('story');
      this.mix = this.restingMixForCurrent('story');
      this.applyMixToChip(0.45);
      return;
    }
    this.freePlayMode = false;
    this.storyHeroMode = false;
    this.play(screen);
  }

  /** Brighten the StoryIntro arrangement from dusk Aeolian to triumphant Ionian on Beat 3. */
  setStoryHeroMode(hero: boolean) {
    this.storyHeroMode = hero;
    if (this.current === 'story' && !this.mood) {
      const mode: ModeName = hero ? 'ionian' : 'aeolian';
      this.mix = { ...restingMix('story'), mode, leadMode: mode, level: hero ? 0.92 : 0.85 };
      this.applyMixToChip(0.45);
    }
  }

  /** Stop and forget the song (leaving a screen). */
  stop() {
    this.cancelRelease();
    this.halt();
    ambience.stop();
    this.current = null;
    this.step = 0;
    this.mood = null;
    this.previewPhase = null;
    this.loadoutPreview = null;
    this.rememberedWeapons = [];
    this.storyHeroMode = false;
    this.freePlayMode = false;
    this.introStepsLeft = 0;
    this.lastKoImpactAt = -Infinity;
    this.lastSlowMoDefeatAt = -Infinity;
    this.heat.clear();
  }

  /** Silence playback but remember the song (music toggled off, autoplay blocked). */
  halt() {
    this.cancelRelease();
    this.clearSlowMo();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.stopIntervalTrack?.();
    this.stopIntervalTrack = null;
    this.arr = null;
    this.pending = null;
    this.pendingSong = null;
    this.synthwave.reset();
    chip.fadeOutMusicVoices(0.035);
    ambience.sync();
  }

  private clearSlowMo() {
    if (this.slowMoTimer) clearTimeout(this.slowMoTimer);
    this.slowMoTimer = null;
    this.slowMo = 1;
    this.muffleLocked = false;
  }

  /** True when the music bus is currently muffled underwater during a Tarantino 0.1× finisher. */
  get isMuffled(): boolean {
    return this.muffleLocked;
  }

  /** Open the low-pass filter wide back up so crisp hi-fi music blooms immediately on the reward/results screen. */
  unmuffleMusic(glideSec = 0.18, level = 0.96) {
    this.clearSlowMo();
    chip.setMusicFilter(18000, glideSec);
    chip.setMusicLevel(level, Math.max(0.16, glideSec));
    this.applied = { filterHz: 18000, level, echo: this.applied.echo };
  }

  private snapEnv(m: Mix) {
    this.env = {
      intensity: m.intensity,
      lead: m.lead ? m.leadGain : 0,
      arp: m.arp ? 1 : 0,
      counter: m.counter ? 1 : 0,
      drums: m.drums,
    };
  }

  /** Asymmetric per-step envelope easing: crisp swell up (~0.4s), gentle multi-bar fade down (~4s). */
  private easeEnv(cur: number, target: number, up = 0.22, down = 0.032): number {
    const k = target >= cur ? up : down;
    const next = cur + (target - cur) * k;
    return Math.abs(target - next) < 0.004 ? target : next;
  }

  private setArrangement(name: string) {
    this.arrName = ARRANGEMENTS[name] ? name : 'map';
    this.arr = getActiveArrangement(this.arrName);
  }

  /** Solo a single weapon riff in the band spotlight (Audio Studio audition tool). Pass null to clear. */
  setSoloWeapon(weaponId: string | null) {
    this.soloWeaponId = weaponId;
    if (weaponId) this.spot = [weaponId];
  }

  get soloWeapon(): string | null {
    return this.soloWeaponId;
  }

  /** Re-sync live mix/arrangement parameters immediately when AudioConfig changes. */
  refreshLiveConfig() {
    const targetSong = getActiveAudioConfig().soundtrack.activeSong;
    if (this.timer !== null && this.clockOverride === null && this.arr) {
      if (this.playingSong !== targetSong) {
        this.pendingSong = targetSong;
      } else {
        this.pendingSong = null;
      }
    } else {
      this.playingSong = targetSong;
      this.pendingSong = null;
      this.synthwave.reset();
    }
    if (this.arrName) {
      this.arr = getActiveArrangement(this.arrName);
    }
    if (this.mood) {
      this.mix = direct(this.mood, id => themeOf(id));
    } else if (this.current) {
      this.mix = this.restingMixForCurrent(this.current);
    } else if (this.previewPhase) {
      this.mix = { ...this.mix, battlePhase: this.previewPhase };
    }
    this.applied = { filterHz: -1, level: -1, echo: -1 };
    this.applyMixToChip(0.1);
  }

  /** One 32nd note right now, in ms: the grid every cue lands on. The effects on screen step to the same grid. */
  get gridMs(): number {
    const running = this.timer !== null || this.clockOverride !== null;
    return ((running && this.bpm ? this.stepDur() : 60 / 120 / 4) / 2) * 1000;
  }

  private stepDur(): number {
    return 60 / (this.bpm || 120) / 4;
  }

  private schedule() {
    if (!chip.ctx || !this.arr || chip.isOffline) return;
    if (chip.liveContext && chip.ctx === chip.liveContext && (!getIsAppActive() || chip.liveContext.state !== 'running')) {
      return;
    }
    // Reclaim finished live voice graph edges promptly so native AudioGraphs stay lean
    chip.pruneFinishedVoices();
    const now = chip.now;
    const minLead = 0.015;
    let skippedBarDownbeat = false;
    if (this.nextTime < now + minLead) {
      // Main thread stalled longer than our lookahead horizon (or tab resumed from sleep):
      // NEVER fire notes in the past (which clump together) and NEVER shift nextTime off the beat grid!
      const sd = this.stepDur();
      const prevStep = this.step;
      const prevBar = Math.floor(prevStep / 16);
      const missed = Math.ceil((now + 0.045 - this.nextTime) / sd);
      if (missed > 32) {
        // Long sleep (> ~4 s): re-anchor cleanly on the next bar downbeat
        this.nextTime = now + 0.08;
        this.introStepsLeft = 0;
        this.step = Math.ceil(this.step / 16) * 16;
      } else if (missed > 0) {
        // Phase-locked forward skip: advance nextTime (and intro / step) by exact integer 16th-note multiples
        this.nextTime += missed * sd;
        if (this.introStepsLeft > 0) {
          if (missed <= this.introStepsLeft) {
            this.introStepsLeft -= missed;
          } else {
            const overflow = missed - this.introStepsLeft;
            this.introStepsLeft = 0;
            this.step += overflow;
            if (this.step % 16 > 0) {
              skippedBarDownbeat = true;
            }
          }
        } else {
          this.step += missed;
          if ((prevStep % 16 === 0 || Math.floor(this.step / 16) !== prevBar) && this.step % 16 > 0) {
            skippedBarDownbeat = true;
          }
        }
      }
    }
    if (skippedBarDownbeat) {
      this.applyPendingAtBarLine();
      this.startBar(Math.floor(this.step / 16));
      this.playCatchupPadForCurrentBar();
    }
    const horizon = now + this.lookaheadSec();
    while (this.nextTime < horizon) this.advance();
  }

  /** Softly re-enter the current bar's pad chord if a main-thread stall skipped over s16 === 0. */
  private playCatchupPadForCurrentBar() {
    const remaining = 16 - (this.step % 16);
    if (remaining <= 2) return;
    const pack = getSongPack(this.currentSong());
    if (pack) {
      const effectiveMix =
        !this.loadoutPreview && this.previewPhase ? { ...this.mix, battlePhase: this.previewPhase } : this.mix;
      this.synthwave.playCatchupPad(
        {
          pack,
          step: this.step,
          t: this.nextTime,
          sd: this.stepDur(),
          mix: effectiveMix,
          env: this.env,
          slowMo: this.slowMo,
          heat: this.heat,
          soloWeaponId: this.soloWeaponId,
        },
        remaining
      );
      return;
    }
    const cfg = getActiveAudioConfig();
    if (!this.mix.pad || !cfg.musicLayers.layers.pad.enabled || cfg.musicLayers.layers.pad.gain <= 0) return;
    const sd = this.stepDur();
    const { mode, key } = this.tone();
    const root = chordRoot(mode, Math.floor(this.step / 16));
    const foldHz = cfg.buses.foldFreqHz;
    for (const d of [0, 2, 4]) {
      note('strings', foldFreq(degreeToFreq(mode, key, root + d, 3), foldHz), this.nextTime, sd * (remaining - 0.5), {
        vol: 0.72 * cfg.musicLayers.layers.pad.gain,
        pan: d === 2 ? 0.3 : d === 4 ? -0.3 : 0,
        soft: true,
      });
    }
  }

  private applyPendingAtBarLine() {
    if (this.pending) {
      this.setArrangement(this.pending);
      this.pending = null;
    }
    if (this.pendingSong) {
      this.playingSong = this.pendingSong;
      this.pendingSong = null;
      this.introStepsLeft = 0;
      this.synthwave.reset();
      if (this.mood) this.mix = direct(this.mood, id => themeOf(id));
      else if (this.current) this.mix = this.restingMixForCurrent(this.current);
      else if (this.previewPhase) this.mix = { ...this.mix, battlePhase: this.previewPhase };
      const swappedPack = getSongPack(this.playingSong);
      if (swappedPack) {
        const bpmScale = getActiveAudioConfig().soundtrack.songOverrides[swappedPack.meta.id]?.bpmScale ?? 1;
        this.bpm = swappedPack.meta.bpm * bpmScale;
      }
      this.applied.echo = -1;
      this.applyMixToChip(0.15);
    }
  }

  private advance() {
    if (!this.arr) return;
    if (this.introStepsLeft > 0) {
      const liveArr = getActiveArrangement(this.arrName);
      this.arr = liveArr;
      const target = liveArr.bpm * this.mix.tempo;
      if (!this.bpm) this.bpm = target;
      const intro = getActiveMelody('introPickup');
      const introIdx = intro.length - this.introStepsLeft;
      if (liveArr.enabled) this.playIntroPickupStep(liveArr, introIdx, this.nextTime);
      this.nextTime += this.stepDur();
      this.introStepsLeft -= 1;
      return;
    }
    if (this.step % 16 === 0 && (this.pending || this.pendingSong)) {
      this.applyPendingAtBarLine();
    }
    const curArr = getActiveArrangement(this.arrName);
    this.arr = curArr;
    // Asymmetric tempo easing: builds momentum crisply on streaks, relaxes imperceptibly over ~3 bars when cooling down;
    // during an Expedition 33 slow-mo knockout, drags tempo sharply down like a tape-stop time dilation.
    const slow = this.slowMo < 0.99;
    const target = this.targetBpm(curArr);
    if (!this.bpm) this.bpm = target;
    else this.bpm += (target - this.bpm) * (slow ? 0.28 : target >= this.bpm ? 0.1 : 0.025);

    // Smooth per-layer envelopes so idle/streak-end fades out gradually instead of snapping layers off
    const targetLead = this.mix.lead ? this.mix.leadGain : 0;
    this.env.intensity = this.easeEnv(this.env.intensity, this.mix.intensity);
    this.env.lead = this.easeEnv(this.env.lead, targetLead, 0.25, 0.035);
    this.env.arp = this.easeEnv(this.env.arp, this.mix.arp ? 1 : 0, 0.22, 0.03);
    this.env.counter = this.easeEnv(this.env.counter, this.mix.counter ? 1 : 0, 0.2, 0.028);
    // Pause/freeze cuts drums promptly; cooling down from a streak or idle eases them back gradually
    const drumDown = this.mix.drums === 0 ? 0.35 : 0.03;
    this.env.drums = this.easeEnv(this.env.drums, this.mix.drums, 0.22, drumDown);

    if (isSynthwaveSong(this.currentSong()) || curArr.enabled) this.playStep(curArr, this.step, this.nextTime);
    this.nextTime += this.stepDur();
    this.step += 1;
  }

  /** Crisp 1-bar INTRO_PICKUP launching fresh battle entries straight into Bar 0. */
  private playIntroPickupStep(a: Arrangement, s16: number, t: number) {
    const cfg = getActiveAudioConfig();
    const layers = cfg.musicLayers.layers;
    const foldHz = cfg.buses.foldFreqHz;
    const intro = getActiveMelody('introPickup');
    const sd = this.stepDur();
    const { mode, key } = this.tone();
    const leadMode = this.mix.leadMode;
    const tok = intro[s16];
    const lead = tok && tok !== '-' && tok !== '.' ? parseNote(tok) : null;
    if (lead && layers.lead.enabled && layers.lead.gain > 0) {
      let len = 1;
      while (intro[s16 + len] === '-' && s16 + len < 16) len++;
      const semis = a.leadOctave / 12;
      const freq = foldFreq(degreeToFreq(leadMode, key, lead.degree, lead.octave + semis), foldHz);
      chip.tone({ voice: 'pulse1', freq, at: t, dur: sd * len * 0.92, vol: a.leadVol * 0.9 * layers.lead.gain, duty: a.leadDuty });
    }
    if ((s16 === 4 || s16 === 12) && layers.bass.enabled && layers.bass.gain > 0) {
      const bassF = foldFreq(degreeToFreq(mode, key, 4, a.bassOctave), foldHz);
      chip.tone({ voice: 'wave', freq: bassF, at: t, dur: sd * 2.5, vol: 0.5 * layers.bass.gain, decay: 0.5 });
    }
    if ((s16 === 8 || s16 === 10 || s16 >= 12) && layers.drums.enabled && layers.drums.gain > 0) {
      drum(s16 >= 12 ? 'snare' : 'tom', t, (0.45 + (s16 - 8) * 0.07) * layers.drums.gain);
    }
  }

  // ─── The fight ────────────────────────────────────────────────────────────

  /** Start following a fight. Plays a crisp 1-bar INTRO_PICKUP once before Bar 0 on Classic; synthwave transitions via battlePhase. */
  enterFight(mood: FightMood) {
    this.clearSlowMo();
    this.mood = null;
    this.previewPhase = null;
    this.loadoutPreview = null;
    if (mood.weapons.length > 0) this.rememberedWeapons = [...new Set(mood.weapons)];
    this.heat.clear();
    this.turn = 0;
    this.lastKoImpactAt = -Infinity;
    this.lastSlowMoDefeatAt = -Infinity;
    const active = getActiveAudioConfig().soundtrack.activeSong;
    // Preserve live beat grid when transitioning smoothly from Before Battle / Map on a running Synthwave track
    const keepLiveSynthwaveGrid = Boolean(this.timer && isSynthwaveSong(active) && isSynthwaveSong(this.playingSong));
    if (!keepLiveSynthwaveGrid) {
      this.step = 0;
    }
    this.introStepsLeft =
      !isSynthwaveSong(active) && ARRANGEMENTS[mood.arrangement]?.style === 'battle'
        ? INTRO_PICKUP.length
        : 0;
    this.setMood(mood);
    this.play(mood.arrangement);
  }

  /** Stop following the fight (results, quitting): the band goes back to a resting mix. */
  leaveFight() {
    this.clearSlowMo();
    this.mood = null;
    this.loadoutPreview = null;
    this.introStepsLeft = 0;
    this.heat.clear();
    this.mix = restingMix(this.current ?? 'map');
    this.applied = { filterHz: -1, level: -1, echo: -1 };
    this.applyMixToChip(0.6);
  }

  setMood(mood: FightMood) {
    const prev = this.mood;
    this.mood = mood;
    this.mix = direct(mood, id => themeOf(id));
    if (!prev) this.snapEnv(this.mix);
    // Cooling down (idle/streak drop) glides gently over 1.8s; waking up or pausing responds promptly
    const cooling = !mood.paused && this.applied.filterHz > 0 && (this.mix.filterHz < this.applied.filterHz || this.mix.level < this.applied.level);
    this.applyMixToChip(cooling ? 1.8 : 0.35);
    if (!prev) return;
    // Do NOT fire evolve or reelStop prematurely during React render in setMood;
    // EvolutionCutIn calls band.playCutInEvolve(id) and WeaponPick calls band.playWeaponPickReelStop() on mount!
    for (const id of prev.evolutions) if (!mood.evolutions.includes(id)) this.devolve();
    if (prev.combo >= 3 && mood.combo === 0 && mood.status === 'playing') this.cue('streakLost');
  }

  /** The mix the band is following right now (the sound studio shows it). */
  get currentMix(): Mix {
    return this.mix;
  }

  private applied = { filterHz: -1, level: -1, echo: -1 };
  private applyMixToChip(glide: number) {
    const a = this.applied;
    const echoSteps = getActiveAudioConfig().space.musicEchoSteps;
    const echo = Math.round(this.stepDur() * echoSteps * 100) / 100;
    const echoJump = a.echo < 0 || Math.abs(a.echo - echo) >= 0.015;
    if (!this.muffleLocked) {
      const filterJump =
        a.filterHz < 0 ||
        Math.abs(a.filterHz - this.mix.filterHz) >= 60 ||
        (this.mix.filterHz <= 4000 && a.filterHz !== this.mix.filterHz) ||
        (this.mix.filterHz >= 17500 && a.filterHz < 17500);
      const levelJump = a.level < 0 || Math.abs(a.level - this.mix.level) >= 0.015;
      if (filterJump) {
        chip.setMusicFilter(this.mix.filterHz, glide);
        a.filterHz = this.mix.filterHz;
      }
      if (levelJump) {
        chip.setMusicLevel(this.mix.level, glide);
        a.level = this.mix.level;
      }
    }
    if (echoJump) {
      chip.setEchoTime(echo);
      a.echo = echo;
    }
  }

  /** A weapon fired: play its Tier B sting and bring its riff forward for the next bars. */
  fire(weaponId: string, slot = 0, afterMs = 0, level?: number) {
    this.heat.set(weaponId, Math.min(1, (this.heat.get(weaponId) ?? 0) + 0.5));
    const v = activeWeaponVoice(weaponId);
    if (!v.enabled || !v.stingEnabled || v.gain <= 0) return;
    const c = this.cueCtx(slot, false, afterMs, 'B');
    if (!c) return;
    logCue(`sting:${weaponId}`, c.t, this.now);
    const pack = getSongPack(this.currentSong());
    if (pack) {
      const resolvedLevel = level ?? this.mood?.weaponLevels?.[weaponId] ?? this.mix.weaponLevels[weaponId] ?? 1;
      this.synthwave.playWeaponSting({
        pack,
        weaponId,
        level: resolvedLevel,
        t: c.t,
        g: c.g,
        key: c.key,
        mode: c.mode,
        root: c.root,
        voicing: songChordVoicing(pack, c.barAt),
        gainScale: v.gain,
        drumEnabled: v.drumEnabled,
      });
      return;
    }
    this.playSting(v, c, v.gain, v.drumEnabled);
  }

  /** How loud each held weapon's riff is right now, 0..1 (the sound studio draws it). */
  heatOf(weaponId: string): number {
    return this.heat.get(weaponId) ?? 0;
  }
  get spotlight(): readonly string[] {
    return this.spot;
  }

  private playSting(v: WeaponVoice, c: CueCtx, vol: number, drumEnabled = true) {
    const foldHz = getActiveAudioConfig().buses.foldFreqHz;
    const octave = Math.min(6, v.octave + (v.octave <= 3 ? 1 : 0));
    // Weapon stings live in Tier B (0.55 voice / 0.48 drum) so they accent without masking Tier S/A impacts
    stingOf(v).forEach((s, i) =>
      note(v.inst, foldFreq(degreeToFreq(c.mode, c.key, c.root + s, octave), foldHz), c.t + i * c.g, c.g * 3, {
        vol: 0.55 * vol,
        pan: v.pan,
        bus: SFX,
        tier: 'B',
      })
    );
    if (drumEnabled && v.drum) drum(v.drum, c.t, 0.48 * vol, SFX, v.pan, false, 'B');
  }

  /**
   * Play a fighter's short (60-130 ms) scale-locked Tier B signature voice.
   * Enforces per-fighter cooldown so rapid chains never spam vocal cues.
 */
  fighterCall(fighter: string, kind: FighterCallKind = 'signature', opts: { bypassCooldown?: boolean } = {}): boolean {
    if (!audioFlags.sfx) return false;
    const fcfg = getActiveAudioConfig().fighters;
    if (!fcfg.enabled) return false;
    const cooldownMs = fcfg.cooldownMs;
    const c = this.cueCtx(0, true, 0, 'B');
    if (!c) return false;
    const key = fighter.trim().toLowerCase();
    const prevSec = this.lastFighterCallAt.get(key) ?? -Infinity;
    if (!opts.bypassCooldown && c.t >= prevSec && c.t - prevSec < cooldownMs / 1000) return false;
    const played = playFighterVoice(fighter, kind, c);
    if (played) {
      this.lastFighterCallAt.set(key, c.t);
      logCue(`fighter:${fighter}:${kind}`, c.t, this.now);
    }
    return played;
  }

  // ─── One 16th note of the score ───────────────────────────────────────────

  private tone(): { mode: ModeName; leadMode: ModeName; key: number } {
    const pack = getSongPack(this.currentSong());
    if (pack) {
      const key = pack.key + this.mix.lift;
      const mode: ModeName = pack.meta.mode;
      return { mode, leadMode: mode, key: key > 7 ? key - 12 : key };
    }
    // A lift that would push the tune too high comes back down an octave: still a new key, never shrill
    const key = worldTone(this.arrName).key + this.mix.lift;
    const mode: ModeName = this.arrName === 'story' && this.storyHeroMode && !this.mood ? 'ionian' : this.mix.mode;
    const leadMode: ModeName = this.arrName === 'story' && this.storyHeroMode && !this.mood ? 'ionian' : this.mix.leadMode;
    return { mode, leadMode, key: key > 7 ? key - 12 : key };
  }

  private playStep(a: Arrangement, step: number, t: number) {
    const pack = getSongPack(this.currentSong());
    if (pack) {
      const bar = Math.floor(step / 16);
      const s16 = step % 16;
      if (s16 === 0) this.startBar(bar);
      const effectiveMix =
        !this.loadoutPreview && this.previewPhase ? { ...this.mix, battlePhase: this.previewPhase } : this.mix;
      this.synthwave.playStep({
        pack,
        step,
        t,
        sd: this.stepDur(),
        mix: effectiveMix,
        env: this.env,
        slowMo: this.slowMo,
        heat: this.heat,
        soloWeaponId: this.soloWeaponId,
        menuWeapons: !this.mood && effectiveMix.weapons.length === 0 ? this.rememberedWeapons : undefined,
      });
      return;
    }

    const cfg = getActiveAudioConfig();
    const layers = cfg.musicLayers.layers;
    const st = cfg.statuses;
    const foldHz = cfg.buses.foldFreqHz;
    const mix = this.mix;
    const sd = this.stepDur();
    const bar = Math.floor(step / 16);
    const s16 = step % 16;
    const { mode, leadMode, key } = this.tone();
    const root = chordRoot(mode, bar);
    // During slow-mo knockout, pitch-bend the music bed downward (~3.5 semitones) as time dilates
    const pitchScale = this.slowMo < 0.99 ? 0.72 + 0.28 * this.slowMo : 1;
    const f = (degree: number, octave: number, m: ModeName = mode) =>
      foldFreq(degreeToFreq(m, key, degree, octave) * pitchScale, foldHz);
    const evoId = mix.evolutions.length > 0 ? mix.evolutions[0] : null;
    const evo = evoId && cfg.evolutions.enabled ? themeOf(evoId) : null;
    const evoOv = evoId ? cfg.evolutions.overrides[evoId] : undefined;
    const evoLayerActive = Boolean(evo && layers.evolutionLayer.enabled && layers.evolutionLayer.gain > 0 && evoOv?.enabled !== false);
    const evoLayerScale = layers.evolutionLayer.gain * cfg.evolutions.layerGain * (evoOv?.gain ?? 1);
    const flicker = mix.evolutionFading && s16 % 8 >= 4;

    if (s16 === 0) this.startBar(bar);

    // Lead: 16-bar A-B form; canonical Ionian signature hook preserved across bright/neutral worlds
    const inB = Boolean(a.useB && bar % 16 >= 8);
    const section = inB
      ? getActiveMelody(a.sectionB === 'battle' ? 'themeBattleB' : 'themeB')
      : getActiveMelody('theme');
    const idx = (bar % 8) * 16 + s16;
    const tok = section[idx];
    const lead = tok && tok !== '-' && tok !== '.' ? parseNote(tok) : null;
    const leadEnv = this.env.lead;
    const colourEnv = Math.max(0, Math.min(1, (this.env.intensity - 0.38) / 0.22));
    const leadLayerGain = layers.lead.enabled ? layers.lead.gain : 0;
    const colourLayerGain = layers.worldColour.enabled ? layers.worldColour.gain : 0;
    const counterLayerGain = layers.counter.enabled ? layers.counter.gain : 0;
    const worldColourInst = cfg.arrangements[this.arrName]?.worldColour ?? WORLD_COLOUR[this.arrName] ?? 'glock';

    if (lead && leadEnv > 0.04) {
      let len = 1;
      while (section[idx + len] === '-' && s16 + len < 16) len++;
      const dur = sd * len * 0.95;
      const semis = a.leadOctave / 12;
      const isHookBar = !inB && bar % 8 < 2;
      const barInLoop = bar % 4;
      const needsChordToneConform =
        !isHookBar &&
        leadMode === 'ionian' &&
        ((mode === 'lydian' && barInLoop === 2 && lead.degree === 3) ||
          (mode === 'mixolydian' && barInLoop === 3 && lead.degree === 6));
      const activeLeadMode = needsChordToneConform ? mode : leadMode;
      const freq = f(lead.degree, lead.octave + semis, activeLeadMode);

      if (mix.lounge || a.style === 'camp') {
        const campScale = a.style === 'camp' ? a.leadVol / 0.44 : 1;
        if (leadLayerGain > 0) note('vibes', freq, t, dur, { vol: 0.9 * campScale * leadEnv * leadLayerGain });
      } else if (a.style === 'title') {
        const titleScale = a.leadVol / 0.42;
        if (leadLayerGain > 0) {
          note('kalimba', freq, t, dur, { vol: 0.85 * titleScale * leadEnv * leadLayerGain });
          if (s16 % 4 === 0) note('vibes', foldFreq(freq * 0.5, foldHz), t, dur * 1.4, { vol: 0.36 * titleScale * leadEnv * leadLayerGain, soft: true });
        }
      } else if (a.style === 'story') {
        const storyScale = a.leadVol / 0.4;
        if (leadLayerGain > 0) {
          note('celesta', freq, t, dur * 1.15, { vol: 0.72 * storyScale * leadEnv * leadLayerGain });
          note('strings', foldFreq(freq * 0.5, foldHz), t, dur * 1.3, { vol: 0.45 * storyScale * leadEnv * leadLayerGain, soft: true });
        }
      } else {
        if (leadLayerGain > 0) {
          // Dynamic lead stack compensation: gracefully dip pulse1 when worldColour, counter flute, or weapon riffs stack
          let stackWeight = 0;
          if (colourEnv > 0.05 && colourLayerGain > 0) stackWeight += 0.55 * colourEnv * Math.min(1.25, colourLayerGain);
          if (this.env.counter > 0.05 && counterLayerGain > 0) stackWeight += 0.45 * this.env.counter * Math.min(1.25, counterLayerGain);
          if (this.spot.length > 0 && layers.weaponRiffs.enabled && layers.weaponRiffs.gain > 0) {
            stackWeight += 0.45 * Math.min(1.25, layers.weaponRiffs.gain);
          }
          const stackComp = 1 / (1 + stackWeight * cfg.musicBalance.leadStackDuck);
          chip.tone({
            voice: 'pulse1',
            freq,
            at: t,
            dur,
            vol: a.leadVol * leadEnv * leadLayerGain * stackComp,
            duty: a.leadDuty,
            vibrato: len > 2 ? a.leadVibrato : 0,
          });
        }
        const colourMult = this.arrName === 'boss' ? 0.5 : freq > 1300 ? 1 : 2;
        if (colourEnv > 0.05 && colourLayerGain > 0) {
          note(worldColourInst, foldFreq(freq * colourMult, foldHz), t, dur, { vol: 0.45 * colourEnv * leadEnv * colourLayerGain, soft: true });
          if (this.arrName === 'summit' && colourEnv > 0.55) {
            note('brass', foldFreq(freq * 0.5, foldHz), t, dur, { vol: 0.34 * colourEnv * leadEnv * colourLayerGain, soft: true });
          }
        }
        if (this.env.counter > 0.05 && counterLayerGain > 0) {
          note('flute', f(lead.degree - 2, lead.octave + semis, mode), t, dur, { vol: 0.5 * this.env.counter * leadEnv * counterLayerGain, pan: -0.3, soft: true });
        }
      }
    }

    // Bass
    const b = mix.lounge ? 'R..5..8.R..5.3..'[s16] : a.bass[s16];
    const subEnv = Math.max(0, Math.min(1, (this.env.intensity - 0.48) / 0.2));
    if (b && b !== '-' && b !== '.' && !mix.frozen) {
      let len = 1;
      while (!mix.lounge && a.bass[s16 + len] === '-') len++;
      const freq = f(root + (BASS_STEP[b] ?? 0), a.bassOctave);
      if (layers.bass.enabled && layers.bass.gain > 0) {
        if (a.style === 'camp') {
          note('pizz', freq, t, sd * len * 0.9, { vol: 0.65 * layers.bass.gain, soft: true });
        } else if (a.style === 'title' || a.style === 'story') {
          note('strings', freq, t, sd * len * 0.95, { vol: 0.5 * layers.bass.gain, soft: true });
        } else {
          chip.tone({ voice: 'wave', freq, at: t, dur: sd * len * 0.9, vol: 0.55 * layers.bass.gain, decay: 0.5 });
        }
      }
      if (a.style !== 'camp' && a.style !== 'title' && a.style !== 'story' && subEnv > 0.05 && b === 'R' && layers.subBass.enabled && layers.subBass.gain > 0) {
        note('sub', freq / (freq > 90 ? 2 : 1), t, sd * 1.5, { vol: 0.5 * subEnv * layers.subBass.gain, soft: true });
      }
    }

    // Story low timpani swell on phrase downbeats
    if (a.style === 'story' && s16 === 0 && bar % 4 === 0 && !mix.frozen && layers.drums.enabled && layers.drums.gain > 0) {
      drum('timpani', t, 0.52 * layers.drums.gain, 'music', 0, true);
    }

    // Camp gentle harp roll
    if (a.style === 'camp' && s16 % 4 === 0 && !mix.frozen && layers.arp.enabled && layers.arp.gain > 0) {
      const harpStep = [0, 2, 4, 7][(s16 / 4) % 4];
      note('harp', f(root + harpStep, 4), t, sd * 3.5, { vol: 0.42 * layers.arp.gain, pan: s16 % 8 === 0 ? -0.3 : 0.3, soft: true });
    }

    // Arpeggio
    const arpGain = (a.arp ? Math.max(0.45, this.env.arp) : this.env.arp) * (layers.arp.enabled ? layers.arp.gain : 0);
    if (arpGain > 0.05 && s16 % 2 === 0 && !mix.frozen) {
      const tones = [0, 2, 4, 7];
      chip.tone({ voice: 'pulse2', freq: f(root + tones[(s16 / 2) % 4], 4), at: t, dur: sd * 0.8, vol: 0.18 * arpGain, duty: a.arpDuty, decay: 0.8, soft: true });
    }

    // Pad: the chord, held
    if (mix.pad && s16 === 0 && layers.pad.enabled && layers.pad.gain > 0) {
      for (const d of [0, 2, 4]) {
        note('strings', f(root + d, 3), t, sd * 15.5, { vol: (mix.frozen ? 1.2 : 0.8) * layers.pad.gain, pan: d === 2 ? 0.3 : d === 4 ? -0.3 : 0, soft: true });
      }
    }
    if (mix.frozen && st.frozen.enabled && st.frozen.gain > 0 && s16 % 4 === 0) {
      note('glass', f(root + [0, 4, 7, 9][(s16 / 4) % 4], 5), t, sd * 4, { vol: 0.7 * st.frozen.gain });
    }

    // Drums
    if (layers.drums.enabled && layers.drums.gain > 0) {
      const evoGroove = evoLayerActive && evo && !flicker ? (cfg.musicLayers.evolutionGrooves[evo.groove] ?? GROOVES[evo.groove]) : null;
      this.playDrums(a, s16, bar, t, evoGroove, layers.drums.gain, cfg.musicLayers.loungeDrums);
    }

    // What the fight is telling you (alerts capped by director.ts)
    if (mix.heartbeat && st.heartbeat.enabled && st.heartbeat.gain > 0 && (s16 === 0 || s16 === 3 || s16 === 8 || s16 === 11)) {
      drum('thud', t, (s16 % 8 === 0 ? 0.9 : 0.55) * st.heartbeat.gain);
    }
    if (mix.clock === 1 && st.clockTick.enabled && st.clockTick.gain > 0 && s16 % 4 === 0) {
      drum(s16 % 8 === 0 ? 'woodblock' : 'woodblockLo', t, 0.7 * st.clockTick.gain);
    }
    if (mix.clock === 2 && st.clockRace.enabled && st.clockRace.gain > 0 && s16 % 2 === 0) {
      drum(s16 % 4 === 0 ? 'woodblock' : 'woodblockLo', t, 0.9 * st.clockRace.gain);
    }
    if (mix.finisher && st.finisherRoll.enabled && st.finisherRoll.gain > 0) {
      if (s16 === 0) drum('timpani', t, 0.8 * st.finisherRoll.gain);
      if (bar % 2 === 1 && s16 >= 8) drum('snare', t, (0.25 + ((s16 - 8) / 8) * 0.55) * st.finisherRoll.gain);
    }
    const al = mix.alerts;
    if (al.cursed > 0 && st.alerts.cursed.enabled && st.alerts.cursed.gain > 0 && s16 === 0) {
      chip.play(getActiveInstrumentPatch('choir'), { freq: f(root, 2) * 1.0595, at: t, dur: sd * 14, vol: 0.5 * st.alerts.cursed.gain, soft: true });
    }
    if (al.potatoSoon && st.alerts.potatoSoon.enabled && st.alerts.potatoSoon.gain > 0 && s16 % 2 === 0) {
      drum('cowbell', t, 0.45 * st.alerts.potatoSoon.gain, 'music', 0.5);
    }
    if (al.fuseHot > 0 && st.alerts.fuseHot.enabled && st.alerts.fuseHot.gain > 0 && s16 % 2 === 0) {
      drum('shaker', t, 0.42 * st.alerts.fuseHot.gain, 'music', -0.5, true);
    }
    if (al.thornSoon && st.alerts.thornSoon.enabled && st.alerts.thornSoon.gain > 0 && s16 % 4 === 3) {
      drum('rim', t, 0.8 * st.alerts.thornSoon.gain, 'music', 0.4);
    }
    if (al.glassLow && st.alerts.glassLow.enabled && st.alerts.glassLow.gain > 0 && (s16 === 6 || s16 === 14)) {
      note('glass', f(7, 5), t, sd * 2, { vol: 0.6 * st.alerts.glassLow.gain, soft: true });
    }
    if (al.bombSoon && st.alerts.bombSoon.enabled && st.alerts.bombSoon.gain > 0 && s16 % 4 === 0) {
      drum('tick', t, 1 * st.alerts.bombSoon.gain);
    }

    // Your build: weapon riffs taking turns (or single soloed weapon in Audio Studio)
    if (layers.weaponRiffs.enabled && layers.weaponRiffs.gain > 0) {
      const activeSpots = this.soloWeaponId ? [this.soloWeaponId] : this.spot;
      const baseRiffVol = cfg.musicLayers.riffVol;
      const heatBoost = cfg.musicLayers.riffHeat;
      for (const id of activeSpots) {
        const wv = activeWeaponVoice(id);
        if (!wv.enabled || !wv.riffEnabled || wv.gain <= 0) continue;
        this.playRiff(
          wv,
          s16,
          t,
          sd,
          root,
          mode,
          key,
          (baseRiffVol + heatBoost * (this.heat.get(id) ?? 0)) * layers.weaponRiffs.gain * wv.gain,
          0,
          undefined,
          wv.drumEnabled
        );
      }
    }

    // An evolution: the weapon's own riff an octave up with its variant harmonic companion & groove shimmer
    if (evoLayerActive && evo && !flicker && evoLayerScale > 0) {
      const leadVoice = activeWeaponVoice(evo.weaponId);
      const baseRiffVol = cfg.musicLayers.riffVol;
      const heatBoost = cfg.musicLayers.riffHeat;
      this.playRiff(
        leadVoice,
        s16,
        t,
        sd,
        root,
        mode,
        key,
        (baseRiffVol + heatBoost) * evoLayerScale * leadVoice.gain,
        1,
        evo.insts[1],
        leadVoice.drumEnabled
      );
      if (evo.variantIndex === 0) {
        if (s16 % 2 === 0) note('glock', f(root + [0, 2, 4, 7, 9, 7, 4, 2][(s16 / 2) % 8], 6), t, sd, { vol: 0.38 * evoLayerScale, pan: s16 % 4 ? 0.5 : -0.5, soft: true });
        if (s16 % 4 === 2) for (const d of [0, 4, 7]) note('brass', f(root + d, 4), t, sd * 0.9, { vol: 0.42 * evoLayerScale, soft: true });
      } else if (evo.variantIndex === 1) {
        if (s16 % 2 === 1) note(evo.insts[1], f(root + [4, 7, 9, 11, 9, 7, 4, 2][Math.floor(s16 / 2) % 8], 5), t, sd * 1.4, { vol: 0.4 * evoLayerScale, pan: -leadVoice.pan, soft: true });
        if (s16 % 4 === 0) note('harp', f(root + (s16 % 8 === 0 ? 4 : 7), 4), t, sd * 1.8, { vol: 0.36 * evoLayerScale, pan: leadVoice.pan, soft: true });
      } else {
        if (s16 % 2 === 0) note(evo.insts[1], f(root + [0, 4, 7, 11, 7, 4, 9, 14][(s16 / 2) % 8], 5), t, sd * 0.95, { vol: 0.42 * evoLayerScale, pan: s16 % 4 ? -0.55 : 0.55, soft: true });
        if (s16 % 4 === 2) for (const d of [0, 2, 4]) note('saw', f(root + d, 4), t, sd * 0.9, { vol: 0.45 * evoLayerScale, soft: true });
      }
    }
  }

  private playRiff(
    v: WeaponVoice,
    s16: number,
    t: number,
    sd: number,
    root: number,
    mode: ModeName,
    key: number,
    vol: number,
    up: number,
    double?: InstrumentId,
    drumEnabled = true
  ) {
    const foldHz = getActiveAudioConfig().buses.foldFreqHz;
    const c = v.riff[s16];
    if (c >= '0' && c <= '9') {
      let len = 1;
      while (s16 + len < 16 && v.riff[s16 + len] === '-') len++;
      const freq = foldFreq(degreeToFreq(mode, key, root + (c.charCodeAt(0) - 48), Math.min(6, v.octave + up)), foldHz);
      note(v.inst, freq, t, sd * len * 0.92, { vol, pan: v.pan, soft: true });
      if (double) note(double, freq, t, sd * len * 0.92, { vol: vol * 0.55, pan: -v.pan, soft: true });
    }
    if (!drumEnabled) return;
    const d = v.beat?.[s16];
    if (d === 'x' && v.drum) drum(v.drum, t, vol * 0.75, 'music', v.pan, true);
    if (d === 'o' && v.drum2) drum(v.drum2, t, vol * 0.75, 'music', v.pan, true);
  }

  private playDrums(
    a: Arrangement,
    s16: number,
    bar: number,
    t: number,
    groove: string | null,
    layerGain = 1,
    loungeDrums = LOUNGE_DRUMS
  ) {
    const lvl = this.env.drums;
    if (lvl <= 0.08 || layerGain <= 0) return;
    if (a.style === 'camp' && !groove) {
      // Cozy camp uses only a soft brushed shaker
      if (a.drums[s16] === 'h') drum('shaker', t, 0.45 * Math.min(1, lvl) * layerGain, 'music', 0.2, true);
      return;
    }
    const d = groove ? groove[s16] : this.mix.lounge ? loungeDrums[s16] : a.drums[s16];
    // Smooth blends across drum tiers: 0→1 basic groove, 1→2 full hats/snare, 2→3 driving claps & off-beat hats
    const base = Math.min(1, lvl) * layerGain;
    const full = Math.max(0, Math.min(1, lvl - 1)) * layerGain;
    const drive = Math.max(0, Math.min(1, lvl - 2)) * layerGain;
    if (d === 'k') drum('kick', t, base * (0.7 + 0.3 * Math.min(1, Math.max(0, lvl - 1))));
    if (d === 's') {
      drum('snare', t, base * (0.5 + 0.4 * Math.min(1, Math.max(0, lvl - 1))));
      if (drive > 0.06) drum('clap', t, 0.5 * drive);
    }
    if (d === 'c') drum('clap', t, 0.8 * base);
    if (d === 'h' && (full > 0.06 || this.mix.lounge)) drum(this.mix.lounge ? 'ride' : 'hat', t, 0.9 * (this.mix.lounge ? base : full));
    if (d === 'o' && full > 0.06) drum('openHat', t, 0.9 * full);
    if (drive > 0.06 && s16 % 2 === 1 && d !== 'h') drum('hat', t, 0.45 * drive, 'music', 0.3, true);
    // A tom fill hands every fourth bar over to the next one
    if (full > 0.25 && !groove && bar % 4 === 3 && s16 >= 12) drum('tom', t, (0.5 + (s16 - 12) * 0.1) * full, 'music', (s16 - 13.5) * 0.3);
    if (full > 0.25 && bar % 8 === 0 && s16 === 0 && bar > 0) drum('crash', t, 0.45 * full);
  }

  /** Bar line: pick which weapons take this bar, and let old excitement fade. */
  private startBar(bar: number) {
    const held = this.mix.weapons.filter((id, i, all) => all.indexOf(id) === i);
    const evoWeapons: readonly string[] = this.mix.evolutions.length > 0 ? themeOf(this.mix.evolutions[0]).weapons : [];
    const free = held.filter(id => !evoWeapons.includes(id));
    const want = Math.min(this.mix.spotlights, free.length);
    const hot = free.filter(id => (this.heat.get(id) ?? 0) > 0.25).sort((x, y) => (this.heat.get(y) ?? 0) - (this.heat.get(x) ?? 0));
    const spot = hot.slice(0, want);
    // Everyone else takes turns, so you hear your whole build over a few bars
    for (let i = 0; spot.length < want && i < free.length; i++) {
      const id = free[(this.turn + i) % free.length];
      if (!spot.includes(id)) spot.push(id);
    }
    if (bar % 2 === 1) this.turn += 1;
    this.spot = spot;
    for (const [id, h] of this.heat) this.heat.set(id, h < 0.05 ? 0 : h * 0.72);
  }

  // ─── Cues ─────────────────────────────────────────────────────────────────

  /** Active harmonic context for Free Play & menu `sfx()` so every tone locks to the live bar's key, chord & tape tuning. */
  harmonicContext(atTime?: number): {
    mode: ModeName;
    key: number;
    root: number;
    barAt: number;
    voicing: readonly number[];
    pack: SongPack | null;
    tuningCents: number;
  } {
    const { mode, key } = this.tone();
    const pack = getSongPack(this.currentSong());
    const running = this.timer !== null || this.clockOverride !== null;
    const sd = running && this.bpm ? this.stepDur() : 60 / 120 / 4;
    const tRef = this.clockOverride !== null ? this.clockOverride + 0.012 : (atTime ?? this.now + 0.012);
    const stepAt = running ? Math.max(0, this.step + Math.floor((tRef - this.nextTime) / sd + 1e-6)) : 0;
    const barAt = Math.floor(stepAt / 16);
    const root = running ? (pack ? synthwaveChordRoot(pack, barAt) : chordRoot(mode, barAt)) : 0;
    const voicing = pack ? songChordVoicing(pack, barAt) : [0, 2, 4];
    return {
      mode,
      key,
      root,
      barAt,
      voicing,
      pack,
      tuningCents: pack?.tuningCents ?? 0,
    };
  }

  /** Live SFX preview playback pace (`0.1`..`4`, default `1`); scales SFX arpeggio/cue spacing without altering battle music BPM. */
  private _sfxPace = 1;

  get sfxPace(): number {
    return this._sfxPace;
  }

  setSfxPace(rate: number) {
    this._sfxPace = Number.isFinite(rate) && rate > 0 ? Math.max(0.1, Math.min(4, rate)) : 1;
  }

  /** When and in what harmony the next cue lands; null when effects are off or there is no audio. */
  private cueCtx(slot = 0, immediate = false, afterMs = 0, tier: SfxTier = 'B', cueCfg?: CueConfig): CueCtx | null {
    if (!audioFlags.sfx) return null;
    if (!chip.ensure()) return null;
    const { mode, key } = this.tone();
    const running = this.timer !== null || this.clockOverride !== null;
    const sd = running && this.bpm ? this.stepDur() : 60 / 120 / 4;
    const pace = this._sfxPace;
    const speedScale = (cueCfg?.speedScale ?? 1) * pace;
    // Clamp internal note grid to [0.25x..4x] so 0.1x slow-mo stretches arpeggios cleanly without turning chimes into drones
    const g = sd / 2 / Math.max(0.25, Math.min(4, speedScale));
    // 4 ms lookahead for immediate cues (down from 12 ms), 12 ms for rhythmic grid cascades
    const earliest = this.now + (immediate ? 0.004 : 0.012);
    // Inside a stretch of beats (`stretch`), every non-immediate cue counts from the note its pictures land on
    const t0 = !immediate && this.stretchT0 !== null ? this.stretchT0 : running && !immediate ? nextGridTime(earliest, this.nextTime, sd / 2) : earliest;
    const t = t0 + slot * (sd / 2) + Math.max(0, afterMs) / 1000;
    const stepAt = running ? Math.max(0, this.step + Math.floor((t - this.nextTime) / sd + 1e-6)) : 0;
    const pack = getSongPack(this.currentSong());
    const barAt = Math.floor(stepAt / 16);
    return {
      t,
      g,
      mode,
      key,
      root: running ? (pack ? synthwaveChordRoot(pack, barAt) : chordRoot(mode, barAt)) : 0,
      pack,
      barAt: running ? barAt : 0,
      amount: 0,
      slot,
      tier,
      gainScale: cueCfg?.gain ?? 1,
      pitchMult: cueCfg && cueCfg.pitchShift !== 0 ? Math.pow(2, cueCfg.pitchShift / 12) : 1,
      speedScale,
      spaceOverride: cueCfg && cueCfg.space !== 'default' ? cueCfg.space : undefined,
      duckMusicScale: cueCfg?.duckMusicScale ?? 1,
      duckSfxScale: cueCfg?.duckSfxScale ?? 1,
    };
  }

  private stretchT0: number | null = null;

  /**
   * A stretch of a fight's cascade. Every cue played inside `fn` counts its slot
   * from one note, the band's next 32nd, so the whole chain keeps its spacing.
   * Returns how long until that note (ms): the stage starts its picture that much
   * later, so each sound lands on the frame its picture does. Null when there is
   * no sound to wait for.
   */
  stretch(fn: () => void): number | null {
    if (!audioFlags.sfx || !chip.ensure()) {
      fn();
      return null;
    }
    const running = this.timer !== null || this.clockOverride !== null;
    const g = (running && this.bpm ? this.stepDur() : 60 / 120 / 4) / 2;
    const now = this.now;
    const earliest = now + 0.012;
    // Subdivide to 64th-note grid when a 32nd exceeds 32 ms and cap slip t0 - now <= 0.032 s
    const snap = g > 0.032 ? g / 2 : g;
    const snapped = running ? nextGridTime(earliest, this.nextTime, snap) : earliest;
    const t0 = Math.min(snapped, now + 0.032);
    this.stretchT0 = t0;
    try {
      fn();
    } finally {
      this.stretchT0 = null;
    }
    return (t0 - now) * 1000;
  }

  /** A card was tapped: dry Tier C chord tones matching the active song's palette & exact bar voicing. */
  select(count: number) {
    const c = this.cueCtx(0, true, 0, 'C');
    if (!c) return;
    const i = Math.max(0, Math.min(2, count - 1));
    if (c.pack) {
      const pal = c.pack.sfxPalette;
      const voicing = songChordVoicing(c.pack, c.barAt);
      const deg = c.root + (voicing[i] ?? i * 2);
      note(pal.tapInst, foldFreq(degreeToFreq(c.mode, c.key, deg, pal.tapOctave), 2600), c.t, 0.13, {
        vol: 0.42,
        bus: SFX,
        tier: 'C',
        space: 'dry',
        lpHz: pal.tapLpHz,
        detuneCents: c.pack.tuningCents,
      });
      drum(pal.tapDrum, c.t, 0.18, SFX, undefined, false, 'C', 'dry');
      return;
    }
    note('kalimba', foldFreq(degreeToFreq(c.mode, c.key, c.root + i * 2, 5), 2600), c.t, 0.14, { vol: 0.45, bus: SFX, tier: 'C', space: 'dry' });
    drum('tick', c.t, 0.22, SFX, undefined, false, 'C', 'dry');
  }

  deselect() {
    const c = this.cueCtx(0, true, 0, 'C');
    if (!c) return;
    if (c.pack) {
      const pal = c.pack.sfxPalette;
      const voicing = songChordVoicing(c.pack, c.barAt);
      const deg = c.root + (voicing[0] ?? 0);
      note(pal.tapInst, foldFreq(degreeToFreq(c.mode, c.key, deg, Math.max(3, pal.tapOctave - 1)), 2600), c.t, 0.11, {
        vol: 0.34,
        bus: SFX,
        tier: 'C',
        space: 'dry',
        lpHz: Math.round(pal.tapLpHz * 0.85),
        detuneCents: c.pack.tuningCents,
      });
      return;
    }
    note('kalimba', foldFreq(degreeToFreq(c.mode, c.key, c.root, 4), 2600), c.t, 0.12, { vol: 0.35, bus: SFX, tier: 'C', space: 'dry' });
  }

  /**
   * A Set landed (Tier A, monotonic T0..T3 gain, <=18 voices even on MEGA+Rainbow).
   * Opens with dry <2 ms impactCrack + tight 38-58 ms impactPunch finishing inside
   * hitstop, then blooms into song-matched harmonic chimes & stabs (using each
   * synthwave song's bespoke `sfxPalette`, active chord voicing & tape detuning,
   * while keeping Classic NShapes 100% frozen).
   */
  payout(o: { combo: number; tier: number; rainbow?: boolean; afterMs?: number }) {
    const payoutsCfg = getActiveAudioConfig().payouts;
    if (!payoutsCfg.enabled) return;
    const tier = Math.max(0, Math.min(3, Math.round(o.tier)));
    const scale = payoutsCfg.tierGains[tier] ?? PAYOUT_TIER_GAIN[tier];
    if (scale <= 0) return;
    const c = this.cueCtx(0, false, o.afterMs, 'A');
    if (!c) return;
    logCue('payout', c.t, this.now);
    const foldHz = getActiveAudioConfig().buses.foldFreqHz;
    const f = (degree: number, octave: number) => foldFreq(degreeToFreq(c.mode, c.key, degree, octave), foldHz);

    if (c.pack) {
      const pack = c.pack;
      const pal = pack.sfxPalette;
      const voicing = songChordVoicing(pack, c.barAt);
      const v0 = voicing[0] ?? 0;
      const v1 = voicing[1] ?? 2;
      const v2 = voicing[2] ?? 4;
      const isVelvet = pal.matchLpHz <= 3000;
      const NS = (inst: InstrumentId, degree: number, octave: number, dt: number, dur: number, vol = 1, pan?: number) =>
        note(inst, f(degree, octave), c.t + dt, dur, {
          vol: vol * scale,
          pan,
          bus: SFX,
          tier: 'A',
          space: 'sfxRoom',
          lpHz: pal.matchLpHz,
          detuneCents: pack.tuningCents,
        });

      // Layer 1: dry <2 ms impact crack + hitstop-bounded punch body (softened slightly on velvet cassette/space tracks)
      const punchDurMs = [38, 46, 52, 58][tier];
      drum('impactCrack', c.t, scale * (isVelvet ? 0.72 : 0.92), SFX, undefined, false, 'A', 'dry');
      impactPunch(c.t, scale * (isVelvet ? 0.84 : 0.96), { durMs: punchDurMs, bus: SFX, tier: 'A' });

      // Layer 2: chord bloom locked strictly to the active bar's chord voicing + song-native timbre
      const matchChord = o.rainbow ? [c.root + v0, c.root + v2] : [c.root + v0, c.root + v1, c.root + v2];
      matchChord.forEach((d, i) => NS(pal.chordInst, d, 4, 0.008 + i * c.g * 0.45, 0.34, 0.46, i === 0 ? -0.25 : i === 2 ? 0.25 : 0));

      const rung = ladderRung(o.combo);
      NS(pal.bellInst, chordConsonantLadderDegree(pack, c.barAt, c.root, rung), pal.chimeOctave, 0.006, 0.42, 0.58);
      if (o.combo >= 3 && !o.rainbow) {
        NS(pal.sparkleInst, chordConsonantLadderDegree(pack, c.barAt, c.root, rung + 2), pal.chimeOctave, c.g, 0.28, 0.46, 0.3);
      }
      if (o.combo >= 5 && !o.rainbow && tier < 3) {
        const hiOct = Math.min(5, pal.chimeOctave + 1);
        [1, 3].forEach((step, idx) =>
          NS(pal.sparkleInst, chordConsonantLadderDegree(pack, c.barAt, c.root, rung + step), hiOct, (idx + 1.5) * c.g, 0.24, 0.4, idx % 2 ? 0.5 : -0.5)
        );
      }
      if (o.combo >= 8 && tier < 2) {
        drum(pal.impactAccentDrum ?? 'crash', c.t, 0.38 * scale, SFX, undefined, false, 'A', 'sfxRoom');
      }

      // Layer 3: song-styled heavy impact stabs & swells (strictly <= 18 total voices including multi-voice drums on MEGA + Rainbow)
      const slamDrum: DrumId = pal.impactAccentDrum ?? 'crash';
      if (tier === 1) {
        for (const d of [v0, v2]) NS(pal.stabInst, c.root + d, 3, 0, c.g * 3.2, 0.78);
        chip.duck(0.24, c.t, 0.3);
        chip.duckSfx(0.26, c.t, 0.25);
      } else if (tier === 2) {
        this.lastHeavyPayoutAt = c.t;
        subDrop(c.t, 0.7 * scale, SFX, 'A');
        drum(slamDrum, c.t, 0.48 * scale, SFX, undefined, false, 'A', 'sfxRoom');
        for (const d of [v0, v2]) NS(pal.stabInst, c.root + d, 3, 0, c.g * 3.6, 0.84);
        chip.duck(0.42, c.t, 0.58);
        chip.duckSfx(0.35, c.t, 0.42);
      } else if (tier >= 3) {
        this.lastHeavyPayoutAt = c.t;
        subDrop(c.t, 0.86 * scale, SFX, 'A');
        drum(slamDrum, c.t, 0.56 * scale, SFX, undefined, false, 'A', 'sfxRoom');
        const tightVoiceBudget = Boolean(o.rainbow && (slamDrum === 'gatedSnare' || slamDrum === 'clap'));
        for (const d of tightVoiceBudget ? [v0, v2] : [v0, v1, v2]) NS(pal.stabInst, c.root + d, 3, 0, c.g * 5.8, 0.84);
        for (const d of tightVoiceBudget ? [v0] : [v0, v2]) NS(pal.swellInst, c.root + d, 4, 0.015, c.g * 7.5, 0.62);
        if (!o.rainbow) {
          const hiOct = Math.min(5, pal.chimeOctave + 1);
          [6, 4, 2].forEach((offset, idx) =>
            NS(pal.sparkleInst, chordConsonantLadderDegree(pack, c.barAt, c.root, rung + offset), hiOct, (idx + 1.5) * c.g, 0.26, 0.48, idx % 2 ? 0.55 : -0.55)
          );
        }
        chip.duck(0.6, c.t, 0.9);
        chip.duckSfx(0.42, c.t, 0.6);
      }

      // Compact 4-voice Rainbow shimmer locked to the song's voicing, tape tuning & filter warmth
      if (o.rainbow) {
        const hiOct = Math.min(5, pal.chimeOctave + 1);
        [v0, v2, v0 + 7].forEach((d, i) =>
          note(pal.sparkleInst, f(c.root + d, hiOct), c.t + (i + 1) * c.g * 0.6, 0.28, {
            vol: 0.54 * scale,
            bus: SFX,
            tier: 'A',
            space: 'sfxRoom',
            pan: -0.6 + i * 0.6,
            lpHz: pal.matchLpHz,
            detuneCents: pack.tuningCents,
          })
        );
        chip.noise({
          at: c.t,
          dur: 0.34,
          vol: (isVelvet ? 0.16 : 0.22) * scale,
          short: true,
          filter: isVelvet ? 2400 : 4200,
          sweepTo: isVelvet ? 4800 : 8200,
          bus: SFX,
          tier: 'A',
          space: 'sfxRoom',
        });
      }
      return;
    }

    const N = (inst: InstrumentId, degree: number, octave: number, dt: number, dur: number, vol = 1, pan?: number) =>
      note(inst, f(degree, octave), c.t + dt, dur, { vol: vol * scale, pan, bus: SFX, tier: 'A', space: 'sfxRoom' });

    // Layer 1: dry <2 ms impact crack + hitstop-bounded punch body (3 voices)
    const punchDurMs = [38, 46, 52, 58][tier];
    drum('impactCrack', c.t, scale, SFX, undefined, false, 'A', 'dry');
    impactPunch(c.t, scale, { durMs: punchDurMs, bus: SFX, tier: 'A' });

    // Layer 2: tucked musical reward chime (4-6 dB behind the dry transient so impact hits first)
    const harpChord = o.rainbow ? [c.root, c.root + 4] : [c.root, c.root + 2, c.root + 4];
    harpChord.forEach((d, i) => N('harp', d, 4, 0.008 + i * c.g * 0.45, 0.32, 0.46));

    const rung = ladderRung(o.combo);
    N('bell', ladderDegree(c.mode, rung), 5, 0.006, 0.45, 0.62);
    if (o.combo >= 3 && !o.rainbow) {
      N('glock', ladderDegree(c.mode, rung + 2), 5, c.g, 0.28, 0.48);
    }
    if (o.combo >= 5 && !o.rainbow && tier < 3) {
      [1, 3].forEach((step, idx) =>
        N('glock', ladderDegree(c.mode, rung + step), 6, (idx + 1.5) * c.g, 0.22, 0.42, idx % 2 ? 0.5 : -0.5)
      );
    }
    if (o.combo >= 8 && tier < 2) {
      drum('crash', c.t, 0.42 * scale, SFX, undefined, false, 'A', 'sfxRoom');
    }

    // Layer 3: fast 5 ms brassStab & sub/duck escalation by tier
    if (tier === 1) {
      for (const d of [0, 4]) N('brassStab', c.root + d, 3, 0, c.g * 3, 0.85);
      chip.duck(0.25, c.t, 0.3);
      chip.duckSfx(0.28, c.t, 0.25);
    } else if (tier === 2) {
      this.lastHeavyPayoutAt = c.t;
      subDrop(c.t, 0.72 * scale, SFX, 'A');
      drum('crash', c.t, 0.52 * scale, SFX, undefined, false, 'A', 'sfxRoom');
      for (const d of [0, 4]) N('brassStab', c.root + d, 3, 0, c.g * 3.5, 0.92);
      chip.duck(0.45, c.t, 0.6);
      chip.duckSfx(0.37, c.t, 0.45);
    } else if (tier >= 3) {
      this.lastHeavyPayoutAt = c.t;
      subDrop(c.t, 0.9 * scale, SFX, 'A');
      drum('crash', c.t, 0.62 * scale, SFX, undefined, false, 'A', 'sfxRoom');
      for (const d of [0, 2, 4]) N('brassStab', c.root + d, 3, 0, c.g * 6, 0.92);
      for (const d of [0, 4]) N('strings', c.root + d, 4, 0.015, c.g * 8, 0.65);
      if (!o.rainbow) {
        [6, 4, 2].forEach((offset, idx) =>
          N('glock', ladderDegree(c.mode, rung + offset), 6, (idx + 1.5) * c.g, 0.26, 0.52, idx % 2 ? 0.55 : -0.55)
        );
      }
      chip.duck(0.65, c.t, 0.95);
      chip.duckSfx(0.45, c.t, 0.65);
    }

    // Compact 4-voice Rainbow shimmer (keeps MEGA + Rainbow strictly <= 18 total voices)
    if (o.rainbow) {
      [0, 4, 7].forEach((d, i) =>
        note('glock', f(c.root + d, 5), c.t + (i + 1) * c.g * 0.6, 0.28, {
          vol: 0.58 * scale,
          bus: SFX,
          tier: 'A',
          space: 'sfxRoom',
          pan: -0.6 + i * 0.6,
        })
      );
      chip.noise({ at: c.t, dur: 0.34, vol: 0.22 * scale, short: true, filter: 5000, sweepTo: 9800, bus: SFX, tier: 'A', space: 'sfxRoom' });
    }
  }

  /** Play a named cue (honors live AudioConfig enable, tier, immediate, gain, pitch, speed, space, ducking). */
  cue(name: CueName, o: CueOpts = {}) {
    const cueCfg = getActiveAudioConfig().cues[name];
    if (cueCfg && (!cueCfg.enabled || cueCfg.gain <= 0)) return;
    const immediate = cueCfg ? cueCfg.immediate : IMMEDIATE_CUES.has(name);
    const tier = cueCfg ? cueCfg.tier : CUE_TIER[name];
    const c = this.cueCtx(o.slot ?? 0, immediate, o.afterMs, tier, cueCfg);
    if (!c) return;
    // Key multStep dedupe by step amount with 10 ms floor so rapid Balatro tallies never drop;
    // rate-limit Tier C evoProgress to at most one crisp pip per Set burst (80 ms window)
    const dedupeKey = name === 'multStep' ? `${name}:${Math.round(o.amount ?? 0)}` : name;
    const dedupeWindow = name === 'multStep' ? 0.01 : name === 'evoProgress' ? 0.08 : 0.02;
    const last = this.lastCueAt[dedupeKey];
    if (last !== undefined && Math.abs(c.t - last) < dedupeWindow && name !== 'reelStop' && name !== 'starSwoosh') return;
    this.lastCueAt[dedupeKey] = c.t;
    logCue(name, c.t, this.now);
    c.amount = o.amount ?? 0;
    if (name === 'multSlam') {
      c.suppressSlamSub = Math.abs(c.t - this.lastHeavyPayoutAt) < 0.12;
    } else if (name === 'foeDefeated') {
      this.lastKoImpactAt = c.t;
    } else if (name === 'slowMoDefeat') {
      c.suppressKoDup = Math.abs(c.t - this.lastKoImpactAt) < 0.25;
      this.lastSlowMoDefeatAt = c.t;
      this.lastKoImpactAt = c.t;
    } else if (name === 'killCamShatter') {
      c.suppressKoSub = Math.abs(c.t - this.lastSlowMoDefeatAt) < 0.15;
      c.suppressKoDup = Math.abs(c.t - this.lastKoImpactAt) < 0.25;
      this.lastKoImpactAt = c.t;
    }
    this.run(CUES[name], c);
  }

  private run(fn: (c: CueCtx) => void, c: CueCtx) {
    fn(c);
  }

  /**
   * An evolution begins (Tier S): a riser into the weapon evolution's own fanfare.
   * Pass `{ immediate: true, leadMs: 90 }` from EvolutionCutIn mount so the riser fills
   * 0-90 ms and crash + subDrop + weapon-anchored fanfare hit the exact 90 ms slash-flash frame.
 */
  evolve(evoId: string, opts: { immediate?: boolean; leadMs?: number } = {}) {
    const cfg = getActiveAudioConfig();
    const evCfg = cfg.evolutions;
    const ov = evCfg.overrides[evoId];
    const evoGain = evCfg.fanfareGain * (ov?.gain ?? 1);
    if (!evCfg.enabled || ov?.enabled === false || evoGain <= 0) return;
    const c = this.cueCtx(0, Boolean(opts.immediate), 0, 'S');
    if (!c) return;
    const foldHz = cfg.buses.foldFreqHz;
    const theme = themeOf(evoId);
    const lead = opts.leadMs !== undefined ? Math.max(0, opts.leadMs) / 1000 : c.g * 4;
    if (c.pack) {
      const pack = c.pack;
      const pal = pack.sfxPalette;
      const isVelvet = pal.matchLpHz <= 3000;
      const tuneOpt = { lpHz: pal.matchLpHz, detuneCents: pack.tuningCents };
      if (lead > 0.015) {
        synthRiser(c, lead, 0.8 * evoGain);
        const rollSteps = Math.max(2, Math.min(4, Math.round(lead / Math.max(0.022, c.g))));
        const rollDrum: DrumId = isVelvet ? pal.tapDrum : 'snare';
        for (let i = 0; i < rollSteps; i++) {
          drum(rollDrum, c.t + (i * lead) / rollSteps, (0.38 + i * 0.14) * evoGain, SFX, undefined, false, 'S');
        }
      }
      const t = c.t + lead;
      drum('impactCrack', t, (isVelvet ? 0.78 : 0.92) * evoGain, SFX, undefined, false, 'S', 'dry');
      drum(pal.impactAccentDrum ?? 'crash', t, (isVelvet ? 0.74 : 0.86) * evoGain, SFX, undefined, false, 'S', 'sfxRoom');
      subDrop(t, 0.82 * evoGain, SFX, 'S');
      chip.duck(0.55, t, 0.8);
      chip.duckSfx(0.65, t, 0.65);
      // Lock fanfare strictly to the active Synthwave song's key, live chord voicing, warmth & tape detuning (zero +theme.lift clash!)
      const leadInst0 = adaptCueInstrument(theme.insts[0], pack);
      const leadInst1 = adaptCueInstrument(theme.insts[1], pack);
      theme.fanfare.forEach((s, i) => {
        const last = i === theme.fanfare.length - 1;
        const deg = chordVoicingDegree(c, s);
        const freq = foldFreq(degreeToFreq(c.mode, c.key, deg, 4), foldHz);
        const dur = last ? c.g * 12 : c.g * 2.4;
        note(i < theme.fanfare.length / 2 ? leadInst0 : leadInst1, freq, t + i * c.g * 2, dur, {
          vol: 0.95 * evoGain,
          bus: SFX,
          tier: 'S',
          space: last ? 'hall' : 'sfxRoom',
          pan: i % 2 ? 0.3 : -0.3,
          ...tuneOpt,
        });
        note(pal.stabInst, freq, t + i * c.g * 2, dur, {
          vol: 0.68 * evoGain,
          bus: SFX,
          tier: 'S',
          space: 'sfxRoom',
          ...tuneOpt,
        });
        if (last) {
          for (const d of [2, 4]) {
            const harmDeg = chordVoicingDegree(c, d);
            note(pal.swellInst, foldFreq(degreeToFreq(c.mode, c.key, harmDeg, 4), foldHz), t + i * c.g * 2, dur, {
              vol: 0.8 * evoGain,
              bus: SFX,
              tier: 'S',
              space: 'hall',
              ...tuneOpt,
            });
          }
        }
      });
      return;
    }
    if (lead > 0.015) {
      riser(c.t, lead, 0.8 * evoGain, SFX, 'S');
      const rollSteps = Math.max(2, Math.min(4, Math.round(lead / Math.max(0.022, c.g))));
      for (let i = 0; i < rollSteps; i++) {
        drum('snare', c.t + (i * lead) / rollSteps, (0.4 + i * 0.15) * evoGain, SFX, undefined, false, 'S');
      }
    }
    const t = c.t + lead;
    drum('impactCrack', t, 0.95 * evoGain, SFX, undefined, false, 'S', 'dry');
    drum('crash', t, 0.9 * evoGain, SFX, undefined, false, 'S', 'sfxRoom');
    subDrop(t, 0.82 * evoGain, SFX, 'S');
    chip.duck(0.55, t, 0.8);
    chip.duckSfx(0.65, t, 0.65);
    const key = c.key + theme.lift;
    theme.fanfare.forEach((s, i) => {
      const last = i === theme.fanfare.length - 1;
      const freq = foldFreq(degreeToFreq(c.mode, key, s, 4), foldHz);
      const dur = last ? c.g * 12 : c.g * 2.4;
      note(theme.insts[i < theme.fanfare.length / 2 ? 0 : 1], freq, t + i * c.g * 2, dur, {
        vol: 1.0 * evoGain,
        bus: SFX,
        tier: 'S',
        space: last ? 'hall' : 'sfxRoom',
        pan: i % 2 ? 0.3 : -0.3,
      });
      note('brass', freq, t + i * c.g * 2, dur, { vol: 0.72 * evoGain, bus: SFX, tier: 'S', space: 'sfxRoom' });
      if (last) {
        for (const d of [2, 4]) {
          note('strings', foldFreq(degreeToFreq(c.mode, key, s - 7 + d, 4), foldHz), t + i * c.g * 2, dur, {
            vol: 0.85 * evoGain,
            bus: SFX,
            tier: 'S',
            space: 'hall',
          });
        }
      }
    });
  }

  /** Mount-synced EvolutionCutIn fanfare: 90 ms riser into slash-flash (0 ms when reducedMotion). */
  playCutInEvolve(evoId: string, opts: { reducedMotion?: boolean; leadMs?: number } = {}) {
    const leadMs = opts.leadMs ?? (opts.reducedMotion ? 0 : 90);
    this.evolve(evoId, { immediate: true, leadMs });
  }

  /** Mount-synced WeaponPick slot-reel stops at 0 / 75 / 150 ms. */
  playWeaponPickReelStop(count = 3, staggerMs = 75) {
    const n = Math.max(1, Math.min(6, Math.round(count)));
    for (let i = 0; i < n; i++) {
      this.cue('reelStop', { slot: 0, amount: i, afterMs: i * staggerMs });
    }
  }

  /** Kill-Cam anticipation riser for lethal card flight (Tier S, immediate). */
  playKillCamRiser(afterMs = 0) {
    this.cue('killCamRiser', { afterMs });
  }

  /** Kill-Cam golden slash shatter (+48 ms into boss/elite/perfect KO impact) (Tier S, immediate). */
  playKillCamShatter(afterMs = 0) {
    this.cue('killCamShatter', { afterMs });
  }

  /** The evolution ends: a gentle Tier C descending 2-note sigh so expiry stays clean and unobtrusive. */
  devolve() {
    this.cue('evoEnd');
  }

  /**
   * Tactile welcome chime when equipping/swapping a weapon on Before Battle / Armory.
   * On active Synthwave tracks, plays a clean scale-locked welcome sting while
   * `setLoadoutPreview` immediately locks the weapon's repeating instrument into the
   * live bar grid (no clashing out-of-phase 1-bar SFX copy). Falls back to `audition`
   * on Classic or when music is muted.
   */
  previewWeaponJoin(weaponId: string, level = 1) {
    if (audioFlags.music && isSynthwaveSong(this.activeSong) && this.loadoutPreview) {
      this.fire(weaponId, 0, 0, level);
      return;
    }
    this.audition(weaponId);
  }

  /** Audition a weapon outside a fight (Armory, unlock screen, Audio Studio): its riff for one bar. */
  audition(weaponId: string) {
    const v = activeWeaponVoice(weaponId);
    if (!v.enabled || v.gain <= 0) return;
    const c = this.cueCtx(0, true, 0, 'B');
    if (!c) return;
    const foldHz = getActiveAudioConfig().buses.foldFreqHz;
    const sd = c.g * 2;
    if (v.riffEnabled) {
      const inst: InstrumentId =
        c.pack && (v.inst === 'chip' || v.inst === 'chipSoft')
          ? c.pack.weaponStyles[classifyWeaponRole(weaponId)].inst
          : v.inst;
      const capHz = c.pack ? Math.min(2400, foldHz) : foldHz;
      const synthOpt = c.pack ? { lpHz: c.pack.sfxPalette.cueLpHz, detuneCents: c.pack.tuningCents } : {};
      for (const [s, at, len] of riffNotes(v.riff)) {
        const deg = c.pack ? chordVoicingDegree(c, s) : c.root + s;
        note(inst, foldFreq(degreeToFreq(c.mode, c.key, deg, v.octave), capHz), c.t + at * sd, sd * len * 0.92, {
          vol: 0.9 * v.gain,
          pan: v.pan,
          bus: SFX,
          tier: 'B',
          space: 'sfxRoom',
          ...synthOpt,
        });
      }
    }
    if (v.drumEnabled && v.beat) [...v.beat].forEach((ch, i) => {
      const id: DrumId | undefined = ch === 'x' ? v.drum : ch === 'o' ? v.drum2 : undefined;
      if (id) DRUMS[id](c.t + i * sd, 0.65 * v.gain, SFX, v.pan, false, 'B');
    });
  }

  /** Audition a weapon evolution's fanfare (WeaponExplainer, Field Guide, unlock screen). */
  auditionEvolution(evoId: string) {
    this.evolve(evoId, { immediate: true });
  }

  /**
   * One beat of the 3-second Battle Damage Story crescendo: plays the peaking weapon's
   * real instrument voice (or a rising harmonic chime for passives/Sets), climbing up
   * the scale and gaining energy as the cumulative damage graph races toward its climax.
   */
  storyBeat(opts: { weaponId?: string; step: number; totalSteps: number }) {
    const c = this.cueCtx(0, true, 0, 'B');
    if (!c) return;
    const total = Math.max(1, opts.totalSteps);
    const ratio = Math.max(0, Math.min(1, opts.step / Math.max(1, total - 1)));
    const deg = c.pack
      ? chordConsonantLadderDegree(c.pack, c.barAt, c.root, Math.min(10, opts.step))
      : ladderDegree(c.mode, Math.min(10, opts.step));
    const vol = 0.58 + ratio * 0.34;
    const pan = opts.step % 2 === 0 ? -0.35 : 0.35;
    logCue(opts.weaponId ? `story:${opts.weaponId}` : 'story:beat', c.t, this.now);
    const synthOpt = c.pack ? { lpHz: c.pack.sfxPalette.cueLpHz, detuneCents: c.pack.tuningCents } : {};
    const celestaInst: InstrumentId = c.pack ? adaptCueInstrument('celesta', c.pack) : 'celesta';
    const chimeOct = c.pack ? Math.min(5, c.pack.sfxPalette.chimeOctave + 1) : 6;

    if (opts.weaponId) {
      const v = activeWeaponVoice(opts.weaponId);
      const oct = Math.min(6, v.octave + (v.octave <= 3 ? 1 : 0));
      const motif = stingOf(v).slice(0, 2);
      const foldHz = getActiveAudioConfig().buses.foldFreqHz;
      const capHz = c.pack ? Math.min(2400, foldHz) : foldHz;
      const weaponInst: InstrumentId =
        c.pack && (v.inst === 'chip' || v.inst === 'chipSoft')
          ? c.pack.weaponStyles[classifyWeaponRole(opts.weaponId)].inst
          : v.inst;
      if (v.enabled && v.gain > 0) {
        motif.forEach((s, i) => {
          const motifDeg = c.pack
            ? chordVoicingDegree(c, s + Math.floor(opts.step / 2))
            : c.root + s + Math.floor(opts.step / 2);
          const freq = foldFreq(degreeToFreq(c.mode, c.key, motifDeg, oct), capHz);
          note(weaponInst, freq, c.t + i * c.g * 0.9, c.g * 2.8, {
            vol: vol * 0.85 * v.gain,
            pan: v.pan,
            bus: SFX,
            tier: 'B',
            ...synthOpt,
          });
        });
        if (v.drumEnabled && v.drum) drum(v.drum, c.t, (0.42 + ratio * 0.28) * v.gain, SFX, v.pan, false, 'B');
      }
      note(celestaInst, foldFreq(degreeToFreq(c.mode, c.key, deg, chimeOct), 2600), c.t + c.g * 0.5, 0.24, {
        vol: 0.35 + ratio * 0.22,
        pan,
        bus: SFX,
        tier: 'B',
        ...synthOpt,
      });
    } else {
      const malletInst: InstrumentId = c.pack ? adaptCueInstrument('marimba', c.pack) : 'marimba';
      const topDeg = c.pack
        ? chordConsonantLadderDegree(c.pack, c.barAt, c.root, Math.min(10, opts.step) + 2)
        : deg + 4;
      note(malletInst, foldFreq(degreeToFreq(c.mode, c.key, deg, c.pack ? c.pack.sfxPalette.tapOctave : 5), 2600), c.t, 0.22, {
        vol: vol * 0.8,
        pan,
        bus: SFX,
        tier: 'B',
        ...synthOpt,
      });
      note(celestaInst, foldFreq(degreeToFreq(c.mode, c.key, topDeg, chimeOct), 2600), c.t + c.g * 0.6, 0.26, {
        vol: 0.42 + ratio * 0.25,
        pan: -pan,
        bus: SFX,
        tier: 'B',
        ...synthOpt,
      });
      if (c.pack && c.pack.sfxPalette.matchLpHz <= 3000) {
        drum(c.pack.sfxPalette.tapDrum, c.t, 0.36 + ratio * 0.2, SFX, pan, false, 'B');
      } else {
        drum(ratio > 0.65 ? 'woodblock' : 'shaker', c.t, 0.4 + ratio * 0.25, SFX, pan, false, 'B');
      }
    }
  }

  /**
   * Tarantino 0.1× battle-end muffle: keeps the music pumping at 100% FULL TEMPO
   * (zero tempo slowdown, zero halt) while snapping a deep underwater low-pass filter
   * (`18 kHz → 260 Hz` in 90 ms) across the music bus so only the warm pulsing bass
   * heartbeat remains while razor-crisp unmuffled impact SFX slice cleanly over the top.
   * `finale(won)` / `unmuffleMusic()` snaps the filter wide open the instant Rewards open.
   */
  slowMoDefeat(opts: { boss?: boolean; perfectParry?: boolean; defeat?: boolean } = {}) {
    this.clearSlowMo();
    this.slowMo = 1;
    this.muffleLocked = true;
    const muffleHz = opts.defeat ? 230 : 260;
    const muffleLevel = opts.defeat ? 0.56 : 0.62;
    chip.setMusicFilter(muffleHz, 0.09);
    chip.setMusicLevel(muffleLevel, 0.14);
    this.applied = { filterHz: muffleHz, level: muffleLevel, echo: this.applied.echo };
    if (opts.defeat) {
      const c = this.cueCtx(0, true, 0, 'S');
      if (c) {
        subDrop(c.t, 0.9, SFX, 'S');
        drum('thud', c.t, 0.95, SFX, undefined, false, 'S', 'hall');
      }
      return;
    }
    const emphasis = opts.perfectParry ? 2 : opts.boss ? 1 : 0;
    this.cue('slowMoDefeat', { amount: emphasis });
  }

  /**
   * The fight is over (Tier S ceremonial hall opt-in): snaps the Tarantino muffle wide
   * open (`260 Hz → 18 kHz`) so the music blooms right back on the reward/defeat screen
   * without dead silence, while layering the celebratory victory (or defeat) cadence.
   */
  finale(won: boolean) {
    const c = this.cueCtx(0, true, 0, 'S');
    const wasPlaying = this.isPlaying;
    this.clearSlowMo();
    this.mood = null;
    this.introStepsLeft = 0;
    this.heat.clear();
    // Snap the low-pass filter wide open right as the reward/defeat screen appears!
    const targetLevel = won ? 0.96 : 0.76;
    chip.setMusicFilter(18000, 0.18);
    chip.setMusicLevel(targetLevel, 0.22);
    if (wasPlaying) {
      // Keep the live soundtrack pumping seamlessly into the reward screen (zero dead air!)
      this.mix = {
        ...this.mix,
        battlePhase: 'overworld',
        intensity: won ? 0.64 : 0.42,
        drums: won ? 2 : 1,
        lead: true,
        leadGain: won ? 0.9 : 0.65,
        heartbeat: false,
        clock: 0,
        finisher: false,
        lounge: false,
        frozen: false,
        filterHz: 18000,
        level: targetLevel,
      };
      this.applied = { filterHz: 18000, level: targetLevel, echo: this.applied.echo };
    } else {
      this.applied = { filterHz: -1, level: -1, echo: -1 };
    }
    if (!c) return;
    chip.duck(0.28, c.t, 0.72);
    chip.duckSfx(0.65, c.t, 0.9);
    const f = (degree: number, octave: number) => foldFreq(degreeToFreq(won ? c.mode : 'aeolian', c.key, degree, octave), 2600);
    const beat = c.g * 8;
    const pal = c.pack?.sfxPalette;
    const stabI: InstrumentId = pal ? pal.stabInst : 'brass';
    const swellI: InstrumentId = pal ? pal.swellInst : 'strings';
    const sparkleI: InstrumentId = pal ? pal.sparkleInst : 'glock';
    const tuneOpt = c.pack ? { lpHz: c.pack.sfxPalette.matchLpHz, detuneCents: c.pack.tuningCents } : {};
    if (won) {
      // V … I, then the top of the chord: "ta-da-daaa" (explicit ceremonial 'hall' opt-in)
      drum(pal?.impactAccentDrum ?? 'crash', c.t, 0.85, SFX, undefined, false, 'S', 'hall');
      drum('timpani', c.t, 0.9, SFX, undefined, false, 'S', 'hall');
      for (const d of [4, 6, 8]) note(stabI, f(d, 3), c.t, beat * 0.45, { vol: 0.95, bus: SFX, tier: 'S', space: 'hall', ...tuneOpt });
      for (const d of [0, 2, 4, 7]) {
        note(stabI, f(d, 3), c.t + beat * 0.5, beat * 2.4, { vol: 0.95, bus: SFX, tier: 'S', space: 'hall', ...tuneOpt });
        note(swellI, f(d, 4), c.t + beat * 0.5, beat * 2.6, { vol: 1.0, bus: SFX, tier: 'S', space: 'hall', ...tuneOpt });
      }
      drum('timpani', c.t + beat * 0.5, 0.9, SFX, undefined, false, 'S', 'hall');
      const arpDegs = c.pack
        ? [0, 1, 2, 3, 4, 5, 6].map(r => chordConsonantLadderDegree(c.pack!, 0, 0, r))
        : [0, 2, 4, 7, 9, 11, 14];
      arpDegs.forEach((d, i) =>
        note(sparkleI, f(d, c.pack ? pal!.chimeOctave : 5), c.t + beat * 0.5 + i * c.g, 0.48, {
          vol: 0.72,
          bus: SFX,
          tier: 'S',
          space: 'hall',
          pan: i % 2 ? 0.5 : -0.5,
          ...tuneOpt,
        })
      );
    } else {
      if (c.pack) {
        const downDur = beat * 1.5;
        const cap = Math.round(c.pack.sfxPalette.matchLpHz * 1.4);
        chip.noise({ at: c.t, dur: downDur, vol: 0.32, filter: Math.min(7000, cap), sweepTo: 250, bus: SFX, space: 'sfxRoom', tier: 'S' });
        note(c.pack.sfxPalette.swellInst, f(0, 4), c.t, downDur, {
          vol: 0.38,
          slideTo: f(0, 1),
          bus: SFX,
          tier: 'S',
          space: 'hall',
          ...tuneOpt,
        });
      } else {
        downlifter(c.t, beat * 1.5, 0.8, SFX, 'S');
      }
      [4, 3, 2, 0].forEach((d, i) =>
        note(stabI, f(d, 3), c.t + i * beat * 0.45, i === 3 ? beat * 2 : beat * 0.42, {
          vol: 0.95,
          bus: SFX,
          tier: 'S',
          space: 'hall',
          ...tuneOpt,
        })
      );
      drum('thud', c.t + beat * 1.35, 1, SFX, undefined, false, 'S', 'dry');
    }
  }

  // ─── Offline rendering (tests, previews, the sound studio's meters) ──────

  private snapshotLiveState() {
    return {
      arr: this.arr,
      arrName: this.arrName,
      mood: this.mood,
      mix: this.mix,
      env: { ...this.env },
      nextTime: this.nextTime,
      step: this.step,
      bpm: this.bpm,
      spot: [...this.spot],
      soloWeaponId: this.soloWeaponId,
      turn: this.turn,
      introStepsLeft: this.introStepsLeft,
      applied: { ...this.applied },
      heat: new Map(this.heat),
      clockOverride: this.clockOverride,
      playingSong: this.playingSong,
      pendingSong: this.pendingSong,
      previewPhase: this.previewPhase,
      loadoutPreview: this.loadoutPreview,
      rememberedWeapons: [...this.rememberedWeapons],
      lastCueAt: { ...this.lastCueAt },
      lastFighterCallAt: new Map(this.lastFighterCallAt),
      lastHeavyPayoutAt: this.lastHeavyPayoutAt,
      lastKoImpactAt: this.lastKoImpactAt,
      lastSlowMoDefeatAt: this.lastSlowMoDefeatAt,
      storyHeroMode: this.storyHeroMode,
      freePlayMode: this.freePlayMode,
      slowMo: this.slowMo,
      muffleLocked: this.muffleLocked,
      synthwave: this.synthwave.snapshot(),
    };
  }

  private restoreLiveState(prev: ReturnType<Band['snapshotLiveState']>) {
    this.arr = prev.arr;
    this.arrName = prev.arrName;
    this.mood = prev.mood;
    this.mix = prev.mix;
    this.env = prev.env;
    this.nextTime = prev.nextTime;
    this.step = prev.step;
    this.bpm = prev.bpm;
    this.spot = prev.spot;
    this.soloWeaponId = prev.soloWeaponId;
    this.turn = prev.turn;
    this.introStepsLeft = prev.introStepsLeft;
    this.applied = prev.applied;
    this.heat = prev.heat;
    this.clockOverride = prev.clockOverride;
    this.playingSong = prev.playingSong;
    this.pendingSong = prev.pendingSong;
    this.previewPhase = prev.previewPhase;
    this.loadoutPreview = prev.loadoutPreview;
    this.rememberedWeapons = prev.rememberedWeapons;
    this.lastCueAt = prev.lastCueAt;
    this.lastFighterCallAt = prev.lastFighterCallAt;
    this.lastHeavyPayoutAt = prev.lastHeavyPayoutAt;
    this.lastKoImpactAt = prev.lastKoImpactAt;
    this.lastSlowMoDefeatAt = prev.lastSlowMoDefeatAt;
    this.storyHeroMode = prev.storyHeroMode;
    this.freePlayMode = prev.freePlayMode;
    this.slowMo = prev.slowMo;
    this.muffleLocked = prev.muffleLocked;
    this.synthwave.restore(prev.synthwave);
  }

  /** Schedule a whole passage synchronously: arrangements back to back on bar lines. */
  renderPassage(plan: { arrangement: string; bars: number }[], t0: number): number {
    const prev = this.snapshotLiveState();
    this.nextTime = t0;
    this.step = 0;
    this.introStepsLeft = 0;
    this.mood = null;
    this.previewPhase = null;
    this.loadoutPreview = null;
    this.soloWeaponId = null;
    this.rememberedWeapons = [];
    this.spot = [];
    this.heat = new Map();
    this.lastCueAt = {};
    this.lastFighterCallAt = new Map();
    this.lastHeavyPayoutAt = -Infinity;
    this.lastKoImpactAt = -Infinity;
    this.lastSlowMoDefeatAt = -Infinity;
    this.storyHeroMode = false;
    this.freePlayMode = false;
    this.slowMo = 1;
    this.muffleLocked = false;
    this.playingSong = getActiveAudioConfig().soundtrack.activeSong;
    this.pendingSong = null;
    this.synthwave.reset();
    let endTime = t0;
    try {
      for (const part of plan) {
        this.setArrangement(part.arrangement);
        if (!this.mood) this.mix = restingMix(part.arrangement);
        this.snapEnv(this.mix);
        this.bpm = this.arr ? this.targetBpm(this.arr) : (ARRANGEMENTS[part.arrangement] ?? ARRANGEMENTS.map).bpm * this.mix.tempo;
        for (let i = 0; i < part.bars * 16; i++) this.advance();
      }
      endTime = this.nextTime;
    } finally {
      this.restoreLiveState(prev);
    }
    return endTime;
  }

  /**
   * Schedule a scripted fight synchronously: each entry runs when the score
   * reaches its time (a mood change, or any call on the band such as a cue).
   */
  renderScript(seconds: number, script: { at: number; mood?: FightMood; run?: (b: Band) => void }[], t0: number): number {
    const prev = this.snapshotLiveState();
    const queue = [...script].sort((x, y) => x.at - y.at);
    const first = queue.find(e => e.mood)?.mood;
    this.nextTime = t0;
    this.step = 0;
    this.introStepsLeft = 0;
    this.mood = null;
    this.previewPhase = null;
    this.loadoutPreview = null;
    this.soloWeaponId = null;
    this.rememberedWeapons = [];
    this.spot = [];
    this.heat = new Map();
    this.lastCueAt = {};
    this.lastFighterCallAt = new Map();
    this.lastHeavyPayoutAt = -Infinity;
    this.lastKoImpactAt = -Infinity;
    this.lastSlowMoDefeatAt = -Infinity;
    this.storyHeroMode = false;
    this.freePlayMode = false;
    this.slowMo = 1;
    this.muffleLocked = false;
    this.playingSong = getActiveAudioConfig().soundtrack.activeSong;
    this.pendingSong = null;
    this.synthwave.reset();
    this.applied = { filterHz: -1, level: -1, echo: -1 };
    this.setArrangement(first?.arrangement ?? 'meadow');
    this.bpm = this.arr ? this.targetBpm(this.arr) : 120;
    let endTime = t0;
    try {
      while (this.nextTime < t0 + seconds && this.arr) {
        while (queue.length && queue[0].at <= this.nextTime - t0) {
          const e = queue.shift()!;
          this.clockOverride = this.nextTime - 0.012;
          if (e.mood) this.setMood(e.mood);
          e.run?.(this);
        }
        this.clockOverride = this.nextTime;
        this.advance();
      }
      endTime = this.nextTime;
    } finally {
      this.restoreLiveState(prev);
    }
    return endTime;
  }
}

// ─── The cue book ───────────────────────────────────────────────────────────
//
// Every cue is written in steps above the chord root (or the tonic), so it is
// in tune with whatever the band is playing. `c.g` is one 32nd note.

/** True when scale degree `absDeg` is hexatonic-safe (zero deg-5 on Cloudline Drift) and has zero semitone clash against the active bar's chord voicing. */
const isConsonantOnBar = (pack: SongPack, barAt: number, root: number, absDeg: number): boolean => {
  if (pack.meta.id === 'cloudline-drift' && ((absDeg % 7) + 7) % 7 === 5) return false;
  const mode = pack.meta.mode;
  const voicing = songChordVoicing(pack, barAt);
  const pc = ((degreeToSemis(mode, absDeg) % 12) + 12) % 12;
  let clash = false;
  for (let i = 0; i < voicing.length; i++) {
    const cp = ((degreeToSemis(mode, root + voicing[i]) % 12) + 12) % 12;
    if (pc === cp) return true;
    const dist = (pc - cp + 12) % 12;
    if (dist === 1 || dist === 11) clash = true;
  }
  return !clash;
};

/** Snap any scale degree to the nearest chord-consonant, mode-safe degree on a Synthwave bar. */
export const snapConsonantDegree = (pack: SongPack, barAt: number, root: number, absDeg: number): number => {
  if (isConsonantOnBar(pack, barAt, root, absDeg)) return absDeg;
  for (const delta of [1, -1, 2, -2, 3, -3]) {
    if (isConsonantOnBar(pack, barAt, root, absDeg + delta)) return absDeg + delta;
  }
  const v0 = songChordVoicing(pack, barAt)[0] ?? 0;
  return root + v0 + Math.floor((absDeg - root) / 7) * 7;
};

/** Resolve a canonical chord-relative step (0, 2, 4, 6, 7, 9, 11...) onto the active Synthwave bar's exact chord voicing. */
const chordVoicingDegree = (c: CueCtx, stepAboveRoot: number): number => {
  if (!c.pack) return c.root + stepAboveRoot;
  const v = songChordVoicing(c.pack, c.barAt);
  const oct = Math.floor(stepAboveRoot / 7);
  const rem = ((stepAboveRoot % 7) + 7) % 7;
  let mapped: number;
  if (rem === 0) mapped = c.root + (v[0] ?? 0) + oct * 7;
  else if (rem === 2) mapped = c.root + (v[1] ?? 2) + oct * 7;
  else if (rem === 4) mapped = c.root + (v[2] ?? 4) + oct * 7;
  else if (rem === 6) mapped = c.root + (v[3] ?? 6) + oct * 7;
  else mapped = c.root + stepAboveRoot;
  return snapConsonantDegree(c.pack, c.barAt, c.root, mapped);
};

/** Monotonically climbing 1-octave-wrapped ladder guaranteed consonant against the active Synthwave bar's chord & hexatonic constraints. */
export const chordConsonantLadderDegree = (pack: SongPack, barAt: number, root: number, rungIdx: number): number => {
  const safe = pack.sfxPalette.safeDegrees;
  const tones: number[] = [];
  for (let i = 0; i < safe.length; i++) {
    const d = ((safe[i] % 7) + 7) % 7;
    if (!tones.includes(d) && isConsonantOnBar(pack, barAt, root, d)) tones.push(d);
  }
  if (tones.length < 4) {
    const voicing = songChordVoicing(pack, barAt);
    for (let i = 0; i < voicing.length; i++) {
      const d = (((root + voicing[i]) % 7) + 7) % 7;
      if (!tones.includes(d) && !(pack.meta.id === 'cloudline-drift' && d === 5)) tones.push(d);
    }
  }
  tones.sort((a, b) => a - b);
  const n = Math.max(1, tones.length);
  const clamped = Math.max(0, Math.floor(rungIdx));
  return (tones[clamped % n] ?? 0) + 7 * Math.floor(clamped / n);
};

const fq = (c: CueCtx, degree: number, octave: number) => {
  const foldHz = getActiveAudioConfig().buses.foldFreqHz;
  return foldFreq(degreeToFreq(c.mode, c.key, degree, octave) * c.pitchMult, foldHz);
};
const durS = (c: CueCtx, dur: number) => dur / Math.max(0.25, c.speedScale);
const dtS = (c: CueCtx, dt: number) => dt / Math.max(0.25, c.speedScale);
const noteC = (
  c: CueCtx,
  inst: InstrumentId,
  freq: number,
  dt: number,
  dur: number,
  opts: { vol?: number; pan?: number; space?: Space; slideTo?: number; tier?: SfxTier; lpHz?: number } = {}
) => {
  const resolvedInst = c.pack ? adaptCueInstrument(inst, c.pack) : inst;
  note(resolvedInst, freq, c.t + dtS(c, dt), durS(c, dur), {
    vol: (opts.vol ?? 1) * c.gainScale,
    pan: opts.pan,
    bus: SFX,
    tier: opts.tier ?? c.tier,
    space: c.spaceOverride ?? opts.space,
    slideTo: opts.slideTo,
    ...(c.pack ? { lpHz: opts.lpHz ?? c.pack.sfxPalette.cueLpHz, detuneCents: c.pack.tuningCents } : {}),
  });
};
const noiseC = (
  c: CueCtx,
  opts: { dt?: number; dur: number; vol: number; short?: boolean; filter: number; sweepTo?: number; attack?: number; space?: Space }
) => {
  const maxHz = c.pack ? Math.round(c.pack.sfxPalette.matchLpHz * 1.4) : 16000;
  chip.noise({
    at: c.t + dtS(c, opts.dt ?? 0),
    dur: durS(c, opts.dur),
    vol: opts.vol * c.gainScale,
    short: opts.short,
    filter: Math.min(opts.filter, maxHz),
    sweepTo: opts.sweepTo !== undefined ? Math.min(opts.sweepTo, maxHz) : undefined,
    attack: opts.attack !== undefined ? durS(c, opts.attack) : undefined,
    bus: SFX,
    tier: c.tier,
    space: c.spaceOverride ?? opts.space,
  });
};
/** Synthwave key-locked riser replacing hardcoded 110->880 Hz saw sweeps on Synthwave tracks. */
const synthRiser = (c: CueCtx, dur: number, vol: number) => {
  const pack = c.pack;
  if (!pack) {
    riser(c.t, dur, vol, SFX, c.tier);
    return;
  }
  const os = getActiveAudioConfig().drums.oneShots.riser;
  if (!os.enabled || os.gain <= 0) return;
  const g = vol * os.gain;
  const cap = Math.round(pack.sfxPalette.matchLpHz * 1.4);
  chip.noise({
    at: c.t,
    dur: dur + 0.04,
    vol: 0.45 * g,
    filter: Math.min(500, cap),
    sweepTo: Math.min(9000, cap),
    attack: dur,
    bus: SFX,
    space: 'sfxRoom',
    tier: c.tier,
  });
  note(pack.sfxPalette.swellInst, fq(c, c.root, 2), c.t, dur, {
    vol: 0.48 * g,
    slideTo: fq(c, c.root + 7, 4),
    bus: SFX,
    space: 'sfxRoom',
    tier: c.tier,
    lpHz: pack.sfxPalette.matchLpHz,
    detuneCents: pack.tuningCents,
  });
};
const duckM = (c: CueCtx, depth: number, release: number) => {
  if (c.duckMusicScale > 0) chip.duck(depth * c.duckMusicScale, c.t, release);
};
const duckS = (c: CueCtx, depth: number, release: number) => {
  if (c.duckSfxScale > 0) chip.duckSfx(depth * c.duckSfxScale, c.t, release);
};
/** A note `degree` steps above the chord root (conformed to active Synthwave chord voicing & hexatonic rules). */
const N = (c: CueCtx, inst: InstrumentId, degree: number, octave: number, dt = 0, dur = 0.3, vol = 1, pan?: number, space?: Space) => {
  const deg = c.pack ? chordVoicingDegree(c, degree) : c.root + degree;
  note(c.pack ? adaptCueInstrument(inst, c.pack) : inst, fq(c, deg, octave), c.t + dt, durS(c, dur), {
    vol: vol * c.gainScale,
    pan,
    bus: SFX,
    tier: c.tier,
    space: c.spaceOverride ?? space,
    ...(c.pack ? { lpHz: c.pack.sfxPalette.cueLpHz, detuneCents: c.pack.tuningCents } : {}),
  });
};
/** The same, pushed `semis` semitones out of the scale: a note that is wrong on purpose */
const X = (c: CueCtx, inst: InstrumentId, degree: number, octave: number, semis: number, dt = 0, dur = 0.3, vol = 1, space?: Space) =>
  note(
    c.pack ? adaptCueInstrument(inst, c.pack) : inst,
    foldFreq(fq(c, c.root + degree, octave) * Math.pow(2, semis / 12), getActiveAudioConfig().buses.foldFreqHz),
    c.t + dt,
    durS(c, dur),
    {
      vol: vol * c.gainScale,
      bus: SFX,
      tier: c.tier,
      space: c.spaceOverride ?? space,
      ...(c.pack ? { lpHz: c.pack.sfxPalette.cueLpHz, detuneCents: c.pack.tuningCents } : {}),
    }
  );
const D = (c: CueCtx, id: DrumId, dt = 0, vol = 1, pan?: number, space?: Space) => {
  // Keep velvet cassette/space tracks silky below ~3.6 kHz on bright noise percussion (shaker / tamb / crackle)
  if (c.pack && c.pack.sfxPalette.matchLpHz <= 3000) {
    if (id === 'shaker' || id === 'tamb') {
      noiseC(c, {
        dt,
        dur: id === 'tamb' ? 0.085 : 0.055,
        vol: vol * (id === 'tamb' ? 0.42 : 0.34),
        short: false,
        filter: Math.round(c.pack.sfxPalette.matchLpHz * 1.12),
        attack: 0.008,
        space: space ?? 'sfxRoom',
      });
      return;
    }
    if (id === 'crackle') {
      const cap = Math.round(c.pack.sfxPalette.matchLpHz * 1.2);
      for (let i = 0; i < 3; i++) {
        noiseC(c, {
          dt: dt + i * 0.028,
          dur: 0.022,
          vol: vol * 0.38,
          short: true,
          filter: Math.min(cap, 1800 + i * 700),
          space: space ?? 'sfxRoom',
        });
      }
      return;
    }
  }
  drum(id, c.t + dt, vol * c.gainScale, SFX, pan, false, c.tier, c.spaceOverride ?? space);
};
const runUp = (c: CueCtx, inst: InstrumentId, degrees: number[], octave: number, gap = 1, dur = 0.3, vol = 1, space?: Space) =>
  degrees.forEach((d, i) => N(c, inst, d, octave, i * c.g * gap, dur, vol, i % 2 ? 0.4 : -0.4, space));
const whoosh = (c: CueCtx, up: boolean, dur = 0.25, vol = 0.5, space: Space = 'sfxRoom') =>
  noiseC(c, { dur, vol, filter: up ? 600 : 5000, sweepTo: up ? 5000 : 500, space });
/** A rung of the streak ladder, consonant against the live Synthwave bar or Classic tonic mode */
const rung = (c: CueCtx, r: number, octave: number, dt = 0, dur = 0.22, vol = 0.6, pan?: number) => {
  const inst: InstrumentId = c.pack ? c.pack.sfxPalette.sparkleInst : 'glock';
  const deg = c.pack ? chordConsonantLadderDegree(c.pack, c.barAt, c.root, r) : ladderDegree(c.mode, r);
  const oct = c.pack ? Math.min(octave, c.pack.sfxPalette.chimeOctave + 1) : octave;
  note(inst, fq(c, deg, oct), c.t + dt, durS(c, dur), {
    vol: vol * c.gainScale,
    pan,
    bus: SFX,
    tier: c.tier,
    space: c.spaceOverride ?? 'sfxRoom',
    ...(c.pack ? { lpHz: c.pack.sfxPalette.cueLpHz, detuneCents: c.pack.tuningCents } : {}),
  });
};
/** The foe's voice: low brass leaning on a note a tritone away, then landing. You learn to dread it. */
const foe = (c: CueCtx, vol = 0.85) => {
  X(c, 'brassStab', 0, 2, 6, 0, c.g * 3, vol);
  N(c, 'brassStab', 0, 2, c.g * 4, c.g * 5, vol);
};
const bigHit = (c: CueCtx) => {
  D(c, 'impactCrack', 0, 1, undefined, 'dry');
  impactPunch(c.t, 0.95 * c.gainScale, { durMs: 52, bus: SFX, tier: c.tier });
  subDrop(c.t, 0.8 * c.gainScale, SFX, c.tier);
  D(c, 'crash', 0, 0.55);
  for (const d of [0, 4, 7]) N(c, 'brassStab', d, 3, 0, c.g * 5, 0.9);
  duckM(c, 0.5, 0.65);
  duckS(c, 0.37, 0.45);
};

const CUES: Record<CueName, (c: CueCtx) => void> = {
  // Hearts
  heal: c => runUp(c, 'harp', [0, 2, 4, 7, 9], 4, 1, 0.5, 0.8),
  hurt: c => {
    D(c, 'impactCrack', 0, 0.9, undefined, 'dry');
    impactPunch(c.t, 0.95 * c.gainScale, { durMs: 54, bus: SFX, tier: c.tier });
    D(c, 'thud');
    N(c, 'brassStab', 0, 2, 0, 0.28, 1);
    X(c, 'brassStab', 0, 2, 1, 0, 0.28, 1);
    duckM(c, 0.6, 0.9);
    duckS(c, 0.65, 0.65);
  },
  mistake: c => {
    N(c, 'clav', 0, 3, 0, 0.14, 0.95, undefined, 'dry');
    X(c, 'clav', 0, 3, 1, 0, 0.14, 0.95, 'dry');
    D(c, 'rim', 0, 0.85, undefined, 'dry');
    duckM(c, 0.3, 0.4);
    duckS(c, 0.37, 0.28);
  },
  // The near miss: a note that starts a semitone flat and is pulled up into the chord
  graceSave: c => {
    X(c, 'vibes', 2, 5, -1, 0, 0.14, 0.8);
    N(c, 'vibes', 2, 5, c.g * 2, 0.45, 0.88);
    D(c, 'tamb', c.g * 2, 0.38);
  },
  phew: c => {
    N(c, 'whistle', 4, 5, 0, c.g * 2, 0.65);
    N(c, 'whistle', 2, 5, c.g * 2, c.g * 3, 0.65);
  },
  nineLives: c => {
    noteC(c, 'theremin', fq(c, c.root, 4), 0, 0.35, { vol: 0.85, slideTo: fq(c, c.root + 7, 4) });
    runUp(c, 'harp', [0, 2, 4, 7, 9, 11], 4, 1, 0.45, 0.72);
  },
  shield: c => {
    D(c, 'thud', 0, 0.6);
    N(c, 'steel', 4, 5, 0, 0.32, 0.82);
  },

  // Money (Tier B: controlled gain so coins never mask hits)
  coins: c => {
    const n = Math.max(1, Math.min(6, Math.ceil(c.amount / 2)));
    for (let i = 0; i < n; i++) rung(c, c.slot + i, 6, i * c.g, 0.18, 0.58, i % 2 ? 0.5 : -0.5);
  },
  overkill: c => {
    for (let i = 0; i < 6; i++) rung(c, i, 6, i * c.g * 0.5, 0.18, 0.58, i % 2 ? 0.6 : -0.6);
    CUES.register({ ...c, t: c.t + c.g * 3 });
  },
  register: c => {
    D(c, 'tick', 0, 0.85);
    D(c, 'anvil', c.g, 0.45);
    N(c, 'bell', 4, 6, c.g, 0.36, 0.75);
    N(c, 'bell', 7, 6, c.g * 2, 0.55, 0.78);
  },
  coinRoll: c => {
    const n = Math.max(4, Math.min(20, c.amount));
    for (let i = 0; i < n; i++) {
      const step = Math.floor((i / n) * 14);
      const tOff = dtS(c, i * 0.045);
      rung(c, step, 6, tOff, 0.11, 0.54, i % 2 ? 0.45 : -0.45);
      // Subtle crisp metallic coin clink harmonic every other tick
      if (i % 2 === 0) {
        if (c.pack) {
          const clinkDeg = chordConsonantLadderDegree(c.pack, c.barAt, c.root, step + 2);
          noteC(c, 'bell', fq(c, clinkDeg, Math.min(6, c.pack.sfxPalette.chimeOctave + 1)), i * 0.045 + 0.008, 0.08, {
            vol: 0.32,
            pan: i % 4 ? 0.3 : -0.3,
            space: 'sfxRoom',
          });
        } else {
          N(c, 'bell', step % 7, 7, tOff + dtS(c, 0.008), 0.08, 0.32, i % 4 ? 0.3 : -0.3);
        }
      }
    }
    // Triumphant register ka-ching! closing double-bell + warm coin-bag thud
    const end = dtS(c, n * 0.045);
    D(c, 'tick', end, 0.85);
    D(c, 'thud', end, 0.48);
    N(c, 'bell', 4, 6, end, 0.35, 0.78, -0.25);
    N(c, 'bell', 7, 6, end + dtS(c, 0.055), 0.65, 0.9, 0.25);
    N(c, 'bell', 11, 6, end + dtS(c, 0.09), 0.55, 0.58);
  },
  fetch: c => {
    N(c, 'pizz', 4, 4, 0, 0.14, 0.78);
    N(c, 'pizz', 7, 4, c.g * 2, 0.14, 0.78);
    rung(c, 4, 6, c.g * 3, 0.18, 0.58);
  },

  // Growing
  levelUp: c => {
    [0, 2, 4, 7].forEach((d, i) => {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      noteC(c, 'brass', fq(c, deg, 4), i * c.g * 2 * c.speedScale, c.g * 2.2 * c.speedScale, { vol: 0.95, space: 'sfxRoom' });
      noteC(c, 'bell', fq(c, deg, 5), i * c.g * 2 * c.speedScale, 0.42, { vol: 0.68, space: 'sfxRoom' });
    });
    for (const d of [7, 9, 11]) {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      noteC(c, 'brass', fq(c, deg, 4), c.g * 8 * c.speedScale, c.g * 9 * c.speedScale, { vol: 0.9, space: 'sfxRoom' });
    }
    D(c, 'crash', c.g * 8, 0.65, undefined, 'sfxRoom');
    duckM(c, 0.45, 0.7);
    duckS(c, 0.37, 0.55);
  },
  weaponGet: c => {
    runUp(c, 'celesta', [0, 2, 4, 7], 5, 1, 0.34, 0.78);
    D(c, 'tamb', c.g * 4, 0.68);
  },
  reelStop: c => {
    const idx = Math.max(0, Math.round(c.amount || c.slot));
    D(c, 'woodblockLo', 0, 0.85, undefined, 'dry');
    N(c, 'marimba', [0, 2, 4][idx % 3], 4, 0, 0.18, 0.72, undefined, 'dry');
  },
  reelSpin: c => {
    for (let i = 0; i < 10; i++) D(c, i % 2 ? 'woodblock' : 'woodblockLo', dtS(c, i * 0.048), 0.32 + i * 0.025, undefined, 'dry');
    [0, 2, 4].forEach((d, i) => N(c, 'marimba', d, 4, dtS(c, 0.5 + i * 0.11), 0.2, 0.78, undefined, 'dry'));
  },
  // Angry Birds–inspired flying star swoosh: brisk rising air sweep + subtle glint before the stamp
  starSwoosh: c => {
    const step = Math.max(1, Math.min(3, Math.round(c.amount) || 1));
    const baseHz = 440 + (step - 1) * 140;
    noiseC(c, { dur: 0.19, vol: 0.34 + step * 0.05, filter: baseHz, sweepTo: baseHz * 6.5, attack: 0.09, space: 'sfxRoom' });
    const startDeg = [0, 2, 4][step - 1];
    const fromDeg = c.pack ? chordVoicingDegree(c, startDeg) : startDeg;
    const toDeg = c.pack ? chordVoicingDegree(c, startDeg + 4) : startDeg + 4;
    noteC(c, 'whistle', fq(c, fromDeg, 5), 0, 0.16, { vol: 0.28, space: 'sfxRoom', slideTo: fq(c, toDeg, 5) });
  },
  // Angry Birds–inspired giant star stamp: heavy physical thwack + ascending triad chime + 3★ ceremonial hall climax
  star: c => {
    const top = Math.max(1, Math.min(3, Math.round(c.amount) || 1));
    D(c, 'impactCrack', 0, 0.75 + (top - 1) * 0.12, undefined, 'dry');
    D(c, 'taiko', 0, 0.75 + (top - 1) * 0.12);
    D(c, 'thud', 0, 0.65 + (top - 1) * 0.16);
    D(c, 'woodblock', 0, 0.68);
    const deg = [0, 2, 4][top - 1];
    const space: Space = top >= 3 ? 'hall' : 'sfxRoom';
    N(c, 'bell', deg, 6, 0, top >= 3 ? 1.0 : 0.65, 0.95, undefined, space);
    N(c, 'glock', deg, 6, dtS(c, 0.014), 0.42, 0.8, undefined, space);
    N(c, 'brassStab', deg, 4, 0, 0.34, 0.88, undefined, space);
    duckM(c, 0.35, 0.55);
    duckS(c, 0.37, 0.45);
    if (top === 1) {
      runUp(c, 'celesta', [0, 4], 6, 0.7, 0.28, 0.52);
    } else if (top === 2) {
      runUp(c, 'celesta', [2, 4, 7], 6, 0.65, 0.32, 0.62);
      D(c, 'tamb', dtS(c, 0.02), 0.48);
    } else {
      // Ceremonial 3★ climax explicitly opts into 1.7 s hall
      subDrop(c.t, 0.9 * c.gainScale, SFX, c.tier);
      D(c, 'crash', 0, 0.78, undefined, 'hall');
      D(c, 'timpani', dtS(c, 0.01), 0.9, undefined, 'hall');
      N(c, 'bell', 7, 6, dtS(c, 0.02), 1.15, 1.0, undefined, 'hall');
      for (const d of [0, 2, 4, 7]) {
        N(c, 'brass', d, 4, 0, 0.85, 0.82, undefined, 'hall');
        N(c, 'strings', d, 4, dtS(c, 0.02), 1.4, 1.0, undefined, 'hall');
        N(c, 'choir', d, 4, dtS(c, 0.05), 1.3, 0.68, undefined, 'hall');
      }
      [0, 2, 4, 7, 9, 11].forEach((d, i) => {
        const harpDeg = c.pack ? chordVoicingDegree(c, d) : d;
        noteC(c, 'harp', fq(c, harpDeg, 5), 0.03 + i * 0.038, 0.62, { vol: 0.72, space: 'hall', pan: i % 2 ? 0.55 : -0.55 });
      });
    }
  },
  // Performance seal wax-stamp impact on the Victory Card
  rankSeal: c => {
    D(c, 'impactCrack', 0, 0.72, undefined, 'dry');
    D(c, 'woodblockLo', 0, 0.85, undefined, 'dry');
    D(c, 'thud', 0, 0.7, undefined, 'dry');
    N(c, 'bell', 7, 5, dtS(c, 0.01), 0.55, 0.75);
    duckS(c, 0.37, 0.3);
  },

  // The foe
  foeDefeated: c => {
    D(c, 'impactCrack', 0, 1, undefined, 'dry');
    impactPunch(c.t, 1 * c.gainScale, { durMs: 56, bus: SFX, tier: c.tier });
    D(c, 'crash', 0, 0.9);
    D(c, 'timpani', 0, 1);
    whoosh(c, false, 0.5, 0.55);
    const beat = c.g * 8;
    for (const d of [4, 6, 8]) {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      noteC(c, 'brassStab', fq(c, deg, 3), 0, beat * 0.45 * c.speedScale, { vol: 0.95, space: 'sfxRoom' });
    }
    for (const d of [0, 2, 4, 7]) {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      noteC(c, 'brass', fq(c, deg, 3), beat * 0.5 * c.speedScale, beat * 1.2 * c.speedScale, { vol: 0.95, space: 'sfxRoom' });
    }
    duckM(c, 0.6, 0.9);
    duckS(c, 0.65, 0.7);
  },
  wave: c => {
    D(c, 'taiko', 0, 1);
    D(c, 'taiko', c.g * 4, 0.8);
    D(c, 'taiko', c.g * 6, 1);
    N(c, 'horn', 4, 3, 0, c.g * 4, 0.95);
    N(c, 'horn', 7, 3, c.g * 4, c.g * 8, 0.95);
  },
  foeRegen: c => {
    N(c, 'horn', 0, 2, 0, c.g * 3, 0.85);
    N(c, 'horn', 2, 2, c.g * 3, c.g * 4, 0.85);
  },
  foeMove: c => foe(c),
  foeDud: c => {
    foe(c, 0.8);
    D(c, 'thud', c.g * 4, 0.75);
  },
  foeHide: c => {
    foe(c, 0.8);
    whoosh(c, false, 0.28, 0.38);
  },
  foeFuse: c => {
    foe(c, 0.8);
    for (let i = 0; i < 4; i++) D(c, 'tick', i * c.g * (1 - i * 0.15), 0.82);
  },
  foeShuffle: c => {
    foe(c, 0.8);
    whoosh(c, true, 0.28, 0.45);
    for (let i = 0; i < 4; i++) D(c, 'shaker', i * c.g, 0.72);
  },
  foeSteal: c => {
    foe(c, 0.8);
    runUp(c, 'toy', [7, 5, 4, 2], 5, 1, 0.12, 0.8);
    for (let i = 0; i < 4; i++) D(c, 'woodblock', i * c.g, 0.55);
  },
  foeGrowl: c => {
    X(c, 'brassStab', 0, 1, 6, 0, c.g * 10, 0.9);
    X(c, 'brassStab', 0, 2, 0, 0, c.g * 10, 0.55);
  },
  toll: c => {
    const deg = c.pack ? c.root : 0;
    noteC(c, 'bell', fq(c, deg, 3), 0, 1.1, { vol: 1.0, space: 'sfxRoom' });
    noteC(c, 'bell', fq(c, deg, 2), 0, 1.1, { vol: 0.9, space: 'sfxRoom' });
  },

  // Fighters (Tier B calibrated per)
  hotStreak: c => {
    runUp(c, 'brassStab', [0, 2, 4], 4, 2, c.g * 2.6, 0.9);
    for (let i = 0; i < 5; i++) D(c, 'shaker', i * c.g, 0.5 + i * 0.08);
  },
  bigHit,
  grudge: c => N(c, 'saw', 0, 2, 0, 0.26, 0.78, undefined, 'sfxRoom'),
  patience: c => [0, 2, 4].forEach((d, i) => N(c, 'celesta', d, 5, i * c.g * 0.5, 0.5, 0.65)),
  freeze: c => {
    runUp(c, 'celesta', [9, 7, 4, 2, 0], 6, 1, 0.42, 0.75);
    noiseC(c, { dur: 0.45, vol: 0.22, short: true, filter: 9000, sweepTo: 3000, space: 'sfxRoom' });
  },
  redeal: c => {
    whoosh(c, true, 0.28, 0.45);
    runUp(c, 'marimba', [0, 2, 4, 7, 9, 11, 14], 4, 0.5, 0.14, 0.8);
  },
  scoop: c => {
    noteC(c, 'sub', fq(c, c.root + 7, 3), 0, 0.18, { vol: 0.85, slideTo: fq(c, c.root, 3) });
    N(c, 'marimba', 7, 4, c.g * 3, 0.18, 0.85);
  },
  twinkle: c => N(c, 'celesta', 7, 6, 0, 0.22, 0.5, undefined, 'dry'),

  // Weapons
  fire: c => {
    D(c, 'crackle', 0, 0.8);
    N(c, 'banjo', 4, 5, 0, 0.12, 0.55);
  },
  hint: c => {
    N(c, 'celesta', 4, 5, 0, 0.25, 0.8);
    N(c, 'celesta', 7, 5, c.g * 2, 0.36, 0.82);
  },
  timeGain: c => {
    runUp(c, 'toy', [0, 2, 4, 7], 5, 1, 0.12, 0.8);
    D(c, 'woodblockLo', 0, 0.7);
    D(c, 'woodblock', c.g * 2, 0.7);
  },
  ding: c => rung(c, c.slot, 6, 0, 0.22, 0.55),
  // 2-stage detonation — dry flash-onset crack+punch at t=0, brassStab + tight low-mid rumble at +14 ms
  blast: c => {
    D(c, 'impactCrack', 0, 1, undefined, 'dry');
    impactPunch(c.t, 0.95 * c.gainScale, { durMs: 55, bus: SFX, tier: c.tier });
    N(c, 'brassStab', 0, 2, dtS(c, 0.014), 0.22, 0.92, undefined, 'sfxRoom');
    noiseC(c, { dt: 0.014, dur: 0.28, vol: 0.65, filter: 1600, sweepTo: 140, space: 'sfxRoom' });
    duckM(c, 0.35, 0.4);
    duckS(c, 0.37, 0.32);
  },
  // laser calibrated to 0.85 Tier B and routed to sfxRoom (zero echo bounce!)
  laser: c => {
    noteC(c, 'saw', fq(c, c.root + 7, 5), 0, 0.22, { vol: 0.85, space: 'sfxRoom', slideTo: fq(c, c.root, 3) });
    noiseC(c, { dur: 0.1, vol: 0.2, short: true, filter: 7000, space: 'dry' });
  },
  ricochet: c => [7, 4, 9].forEach((d, i) => N(c, 'steel', d, 5, i * c.g, 0.22, 0.78, [-0.7, 0.7, -0.3][i])),
  doubled: c => {
    N(c, 'bell', 4, 5, 0, 0.24, 0.78);
    N(c, 'bell', 4, 6, c.g, 0.42, 0.82);
  },
  armed: c => N(c, 'clav', 4, 4, 0, 0.08, 0.5, undefined, 'dry'),
  charged: c => {
    runUp(c, 'saw', [0, 4, 7], 4, 1, 0.18, 0.85, 'sfxRoom');
    noiseC(c, { dur: 0.26, vol: 0.2, short: true, filter: 4000, sweepTo: 9000, space: 'sfxRoom' });
  },
  warDrum: c => {
    D(c, 'taiko', 0, 0.9);
    D(c, 'taiko', c.g * 2, 0.72);
    D(c, 'taiko', c.g * 3, 0.9);
    N(c, 'horn', 0, 3, 0, c.g * 3, 0.8);
    N(c, 'horn', 4, 3, c.g * 3, c.g * 5, 0.8);
  },
  clarity: c => {
    runUp(c, 'bell', [9, 7, 4], 5, 2, 0.45, 0.72);
    whoosh(c, true, 0.28, 0.28);
  },
  clarityEnd: c => runUp(c, 'bell', [4, 2], 5, 2, 0.32, 0.48),
  pinata: c => {
    for (let i = 0; i < 3; i++) D(c, 'shaker', i * c.g, 0.78);
    N(c, 'toy', 4, 5, c.g * 3, 0.18, 0.8);
  },
  pinataBreak: c => {
    D(c, 'impactCrack', 0, 0.85, undefined, 'dry');
    noiseC(c, { dur: 0.08, vol: 0.72, filter: 2500, space: 'sfxRoom' });
    for (let i = 0; i < 6; i++) rung(c, i, 6, (i + 1) * c.g * 0.5, 0.18, 0.6, i % 2 ? 0.6 : -0.6);
  },
  link: c => {
    N(c, 'pizz', 0, 5, 0, 0.14, 0.78);
    N(c, 'pizz', 4, 5, c.g, 0.14, 0.78);
  },
  purity: c => {
    const n = Math.max(2, Math.min(4, Math.round(c.amount) || 2));
    for (let i = 0; i < n; i++) N(c, 'organ', i * 2, 4, i * c.g, 0.34, 0.78);
  },
  rainbow: c => {
    for (let i = 0; i < 8; i++) {
      const deg = c.pack ? chordConsonantLadderDegree(c.pack, c.barAt, c.root, i) : i;
      const oct = c.pack ? c.pack.sfxPalette.chimeOctave : 5;
      noteC(c, 'glock', fq(c, deg, oct), i * c.g * 0.5 * c.speedScale, 0.26, { vol: 0.65, space: 'sfxRoom', pan: -0.7 + (i / 7) * 1.4 });
    }
    noiseC(c, { dur: 0.42, vol: 0.22, short: true, filter: 5000, sweepTo: 10000, space: 'sfxRoom' });
    for (const d of [0, 2, 4, 7]) N(c, 'strings', d, 4, c.g * 5, c.g * 8, 0.7);
  },
  // Starfall Summit bold discovery / boon pickup: sparkling tritone resolution (Classic) / chord 5th->8va->9th bloom (Synthwave)
  boonGain: c => {
    if (c.pack) {
      const oct = Math.min(5, c.pack.sfxPalette.chimeOctave + 1);
      noteC(c, 'bell', fq(c, chordVoicingDegree(c, 4), oct), 0, 0.42, { vol: 0.75, space: 'sfxRoom' });
      noteC(c, 'bell', fq(c, chordVoicingDegree(c, 7), oct), c.g * 3 * c.speedScale, 0.65, { vol: 0.82, space: 'sfxRoom' });
      noteC(c, 'celesta', fq(c, chordVoicingDegree(c, 9), oct), c.g * 4 * c.speedScale, 0.34, { vol: 0.56, space: 'sfxRoom' });
      noteC(c, 'sub', fq(c, c.root, 2), 0, 0.36, { vol: 0.68, space: 'dry' });
      return;
    }
    noteC(c, 'bell', foldFreq(fq(c, 0, 6) * Math.pow(2, 6 / 12), getActiveAudioConfig().buses.foldFreqHz), 0, 0.42, { vol: 0.75, space: 'sfxRoom' });
    noteC(c, 'bell', fq(c, 4, 6), c.g * 3 * c.speedScale, 0.65, { vol: 0.82, space: 'sfxRoom' });
    noteC(c, 'celesta', fq(c, 7, 6), c.g * 4 * c.speedScale, 0.34, { vol: 0.56, space: 'sfxRoom' });
    noteC(c, 'sub', fq(c, 0, 2), 0, 0.36, { vol: 0.68, space: 'dry' });
  },
  /** Legacy alias kept for call sites that play `'catalyst'`. */
  catalyst: c => CUES.boonGain(c),

  // Per-weapon evolution telemetry cues (Sakurai Ep. #032 / #165 priority hierarchy)
  evoAlmost: c => {
    N(c, 'celesta', 4, 5, 0, 0.16, 0.84, -0.35, 'sfxRoom');
    N(c, 'glass', 7, 5, 0, 0.14, 0.46, 0.25, 'sfxRoom');
    N(c, 'celesta', 9, 5, c.g * 1.5, 0.26, 0.92, 0.35, 'sfxRoom');
    N(c, 'bell', 7, 6, c.g * 1.5, 0.3, 0.64, -0.2, 'sfxRoom');
    duckM(c, 0.22, 0.24);
    duckS(c, 0.28, 0.22);
  },
  evoProgress: c => {
    const semis =
      c.amount > 0 && c.amount <= 1
        ? Math.round(c.amount * 10)
        : Math.max(0, Math.min(10, Math.round(c.amount)));
    D(c, 'woodblock', 0, 0.24, undefined, 'dry');
    if (c.pack) {
      const baseDeg = chordConsonantLadderDegree(c.pack, c.barAt, c.root, semis);
      const highDeg = chordConsonantLadderDegree(c.pack, c.barAt, c.root, semis + 2);
      noteC(c, 'kalimba', fq(c, baseDeg, c.pack.sfxPalette.tapOctave), 0, 0.09, { vol: 0.44, space: 'dry' });
      noteC(c, 'celesta', fq(c, highDeg, c.pack.sfxPalette.chimeOctave), 0.012, 0.11, { vol: 0.34, space: 'dry' });
      return;
    }
    const mult = Math.pow(2, semis / 12);
    const foldHz = getActiveAudioConfig().buses.foldFreqHz;
    const baseHz = foldFreq(fq(c, c.root + 2, 5) * mult, foldHz);
    const highHz = foldFreq(fq(c, c.root + 6, 5) * mult, foldHz);
    noteC(c, 'kalimba', baseHz, 0, 0.09, { vol: 0.44, space: 'dry' });
    noteC(c, 'celesta', highHz, 0.012, 0.11, { vol: 0.34, space: 'dry' });
  },
  evoCharge: c => {
    runUp(c, 'celesta', [2, 4, 7], 5, 0.8, 0.22, 0.68, 'sfxRoom');
    N(c, 'harp', 7, 5, c.g * 1.5, 0.28, 0.52, undefined, 'sfxRoom');
  },
  evoEnd: c => {
    const hiDeg = c.pack ? chordVoicingDegree(c, 4) : c.root + 4;
    const loDeg = c.pack ? chordVoicingDegree(c, 0) : c.root;
    noteC(c, 'vibes', fq(c, hiDeg, 5), 0, 0.22, { vol: 0.48, space: 'dry' });
    noteC(c, 'vibes', fq(c, loDeg, 5), c.g * 2.5 * c.speedScale, 0.36, { vol: 0.4, space: 'dry' });
  },
  trapSet: c => {
    X(c, 'pizz', 0, 3, 1, 0, 0.14, 0.8);
    D(c, 'tick', c.g, 0.72);
  },
  trapDefused: c => {
    D(c, 'rim', 0, 0.82);
    N(c, 'celesta', 0, 5, c.g, 0.25, 0.8);
    N(c, 'celesta', 2, 5, c.g * 3, 0.4, 0.82);
  },
  trapSprung: c => {
    D(c, 'impactCrack', 0, 0.88, undefined, 'dry');
    D(c, 'snare', 0, 0.95);
    X(c, 'brassStab', 0, 2, 1, 0, 0.24, 0.9);
    N(c, 'brassStab', 0, 2, 0, 0.24, 0.9);
  },
  burn: c => {
    whoosh(c, true, 0.42, 0.55);
    D(c, 'crackle', dtS(c, 0.1), 0.82);
    for (const d of [0, 2, 4]) N(c, 'choir', d, 4, 0, c.g * 8, 0.72);
  },

  // The streak ends: a gentle, warm two-note exhale so cooling down never feels jarring
  streakLost: c => {
    const hiDeg = c.pack ? chordVoicingDegree(c, 2) : isMinor(c.mode) ? 3 : 2;
    const loDeg = c.pack ? chordVoicingDegree(c, 0) : 0;
    noteC(c, 'vibes', fq(c, hiDeg, 4), 0, 0.28, { vol: 0.42, space: 'sfxRoom' });
    noteC(c, 'vibes', fq(c, loDeg, 4), c.g * 3 * c.speedScale, 0.5, { vol: 0.36, space: 'sfxRoom' });
  },

  // Your own gear went wrong: a plucked note with its sour neighbour, falling
  sour: c => {
    X(c, 'pizz', 2, 4, -1, 0, 0.16, 0.8);
    N(c, 'pizz', 0, 4, c.g * 2, 0.2, 0.8);
    D(c, 'rim', 0, 0.48);
  },

  // Set-Parrying (Tier S warn / perfectParry / foeStrike; Tier A parry)
  parryWarn: c => {
    D(c, 'rim', 0, 0.82, undefined, 'dry');
    N(c, 'steel', 7, 5, 0, 0.16, 0.82);
    N(c, 'bell', 7, 6, c.g, 0.22, 0.68);
    duckM(c, 0.3, 0.25);
    duckS(c, 0.65, 0.25);
  },
  parry: c => {
    D(c, 'impactCrack', 0, 0.9, undefined, 'dry');
    impactPunch(c.t, 0.82 * c.gainScale, { durMs: 44, bus: SFX, tier: c.tier });
    D(c, 'anvil', 0, 0.9);
    N(c, 'steel', 4, 5, 0, 0.22, 0.92);
    N(c, 'bell', 7, 5, c.g, 0.38, 0.9);
    duckM(c, 0.35, 0.3);
    duckS(c, 0.37, 0.28);
  },
  perfectParry: c => {
    D(c, 'impactCrack', 0, 1, undefined, 'dry');
    impactPunch(c.t, 0.95 * c.gainScale, { durMs: 50, bus: SFX, tier: c.tier });
    D(c, 'anvil', 0, 1);
    D(c, 'crash', 0, 0.72);
    N(c, 'bell', 7, 6, 0, 0.65, 1);
    N(c, 'bell', 11, 6, c.g, 0.58, 0.9);
    for (const d of [0, 4, 7]) N(c, 'brassStab', d, 4, c.g * 1.5, 0.38, 0.95);
    duckM(c, 0.55, 0.45);
    duckS(c, 0.65, 0.4);
  },
  foeStrike: c => {
    D(c, 'impactCrack', 0, 0.95, undefined, 'dry');
    impactPunch(c.t, 1 * c.gainScale, { durMs: 56, bus: SFX, tier: c.tier });
    D(c, 'timpani', 0, 0.95);
    D(c, 'thud', c.g, 0.95);
    X(c, 'brassStab', 0, 2, 1, 0, 0.28, 1);
    N(c, 'brassStab', 0, 2, 0, 0.28, 0.95);
    duckM(c, 0.55, 0.6);
    duckS(c, 0.65, 0.5);
  },

  // Live Multiplier Ignition & Lethal Kill-Cam
  multStep: c => {
    const step = Math.min(12, Math.max(0, Math.round(c.amount || c.slot)));
    const hot = step >= 4;
    if (c.pack) {
      const deg = chordConsonantLadderDegree(c.pack, c.barAt, c.root, step);
      const oct = Math.min(hot ? 6 : 5, c.pack.sfxPalette.chimeOctave + (hot ? 1 : 0));
      noteC(c, hot ? 'bell' : 'celesta', fq(c, deg, oct), 0, 0.18, { vol: 0.68, space: 'sfxRoom' });
    } else {
      N(c, hot ? 'bell' : 'celesta', step, hot ? 6 : 5, 0, 0.18, 0.68);
    }
    D(c, hot ? 'tick' : 'woodblock', 0, 0.36, undefined, 'dry');
  },
  multSlam: c => {
    const tier = Math.max(0, Math.min(3, Math.round(c.amount)));
    if (!c.suppressSlamSub) {
      D(c, 'impactCrack', 0, 0.75 + tier * 0.08, undefined, 'dry');
    }
    D(c, tier >= 2 ? 'timpani' : 'kick', 0, 0.8 + tier * 0.05);
    if (tier >= 2 && !c.suppressSlamSub) {
      subDrop(c.t, 0.8 * c.gainScale, SFX, c.tier);
    }
    if (tier >= 2) {
      const stabVol = c.suppressSlamSub ? 0.55 : 0.85;
      for (const d of [0, 4, 7]) N(c, 'brassStab', d, 4, 0, 0.34, stabVol);
    }
    if (tier >= 3) {
      if (!c.suppressSlamSub) D(c, 'crash', 0, 0.65);
      runUp(c, 'bell', [4, 7, 9, 11], 6, 0.5, 0.36, 0.8);
    } else {
      N(c, 'bell', 7, 5, 0, 0.3, 0.8);
    }
    if (tier >= 1 && !c.suppressSlamSub) {
      duckM(c, 0.3, 0.35);
    }
  },
  killCamRiser: c => {
    for (let i = 0; i < 6; i++) D(c, 'timpani', dtS(c, i * 0.048), 0.45 + i * 0.09);
    if (c.pack) {
      synthRiser(c, durS(c, 0.32), 0.55 * c.gainScale);
    } else {
      riser(c.t, durS(c, 0.32), 0.55 * c.gainScale, SFX, c.tier);
    }
    duckM(c, 0.55, 0.38);
    duckS(c, 0.65, 0.38);
  },
  killCamShatter: c => {
    if (!c.suppressKoDup) {
      D(c, 'impactCrack', 0, 1, undefined, 'dry');
    }
    D(c, 'crash', 0, 1, undefined, 'hall');
    D(c, 'anvil', 0, 0.85, undefined, 'sfxRoom');
    if (!c.suppressKoSub) {
      subDrop(c.t, 1 * c.gainScale, SFX, c.tier);
    }
    runUp(c, 'glock', [0, 2, 4, 7, 9, 11, 14], 5, 0.5, 0.38, 0.88, 'sfxRoom');
    duckM(c, 0.65, 0.75);
    duckS(c, 0.65, 0.65);
  },
  slowMoDefeat: c => {
    const emphasis = Math.max(0, Math.min(2, Math.round(c.amount)));
    if (!c.suppressKoDup) {
      D(c, 'impactCrack', 0, 1, undefined, 'dry');
    }
    chip.play(
      { osc: 'sine', partials: [[2, 0.3], [3, 0.14]], lp: { hz: 520 }, a: 0.002, d: durS(c, 0.95), s: 0, r: 0.08, vol: 0.95 },
      {
        freq: 122,
        slideTo: 26,
        at: c.t,
        dur: durS(c, 0.95),
        vol: 1.0 * c.gainScale,
        bus: SFX,
        tier: c.tier,
        space: c.spaceOverride ?? 'dry',
        ...(c.pack ? { lpHz: 520, detuneCents: c.pack.tuningCents } : {}),
      }
    );
    D(c, 'taiko', 0, 1.0, undefined, 'hall');
    if (!c.suppressKoDup) {
      D(c, 'timpani', dtS(c, 0.015), 0.9, undefined, 'hall');
    }
    if (emphasis >= 1) D(c, 'anvil', 0, emphasis >= 2 ? 0.95 : 0.72, undefined, 'hall');
    noiseC(c, { dur: 0.72, vol: 0.52, filter: 5600, sweepTo: 180, space: 'hall' });
    const sag = 0.84;
    const bellF = fq(c, c.pack ? chordVoicingDegree(c, 7) : 7, 5);
    const hornF = fq(c, c.pack ? chordVoicingDegree(c, 0) : 0, 3);
    const glassF = fq(c, c.pack ? chordVoicingDegree(c, 4) : 4, 6);
    noteC(c, 'bell', bellF, 0, 0.68, { vol: 0.92, space: 'hall', slideTo: bellF * sag });
    noteC(c, 'horn', hornF, 0.01, 0.75, { vol: 0.88, space: 'hall', slideTo: hornF * sag });
    noteC(c, 'glass', glassF, 0.02, 0.82, { vol: 0.65, space: 'hall', slideTo: glassF * 0.89 });
    duckS(c, 0.65, 0.85);
  },
  storyClimax: c => {
    D(c, 'taiko', 0, 0.72);
    D(c, 'tamb', dtS(c, 0.02), 0.55);
    N(c, 'bell', 7, 6, 0, 0.75, 0.88);
    for (const d of [0, 2, 4, 7]) N(c, 'strings', d, 4, 0, 0.9, 0.68);
    [0, 2, 4, 7].forEach((d, i) => {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      noteC(c, 'glock', fq(c, deg, 6), i * 0.032, 0.34, { vol: 0.58, space: 'sfxRoom', pan: i % 2 ? 0.45 : -0.45 });
    });
  },

  keyFound: c => {
    D(c, 'tick', 0, 0.7);
    D(c, 'anvil', dtS(c, 0.015), 0.48);
    [0, 4, 7, 11].forEach((d, i) => {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      noteC(c, 'celesta', fq(c, deg, 6), i * 0.042, 0.3, { vol: 0.74, space: 'sfxRoom', pan: i % 2 ? 0.35 : -0.35 });
    });
    N(c, 'bell', 7, 6, dtS(c, 0.09), 0.52, 0.82);
  },

  friendRescued: c => {
    D(c, 'impactCrack', 0, 0.88, undefined, 'dry');
    D(c, 'anvil', 0, 0.88, undefined, 'hall');
    D(c, 'taiko', dtS(c, 0.015), 0.85, undefined, 'hall');
    D(c, 'crash', dtS(c, 0.04), 0.65, undefined, 'hall');
    [0, 2, 4, 7].forEach((d, i) => {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      noteC(c, 'brass', fq(c, deg, 4), 0.03 + i * 0.068, i === 3 ? 0.85 : 0.2, { vol: 0.86, space: 'hall' });
      noteC(c, 'bell', fq(c, deg, 6), 0.03 + i * 0.068, 0.55, { vol: 0.75, space: 'hall', pan: i % 2 ? 0.45 : -0.45 });
    });
    [0, 2, 4, 7, 9, 11].forEach((d, i) => {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      noteC(c, 'harp', fq(c, deg, 5), 0.12 + i * 0.04, 0.68, { vol: 0.68, space: 'hall', pan: i % 2 ? -0.5 : 0.5 });
    });
    for (const d of [0, 2, 4, 7]) N(c, 'strings', d, 4, dtS(c, 0.24), 1.05, 0.74, undefined, 'hall');
    duckM(c, 0.5, 0.8);
    duckS(c, 0.37, 0.65);
  },

  cardReveal: c => {
    // Crisp card-flip snap followed by a joyful ascending 3-note "da — da — DAAA!" chime
    whoosh(c, true, 0.08, 0.24, 'dry');
    D(c, 'woodblock', 0, 0.34, undefined, 'dry');
    const steps: readonly [number, number, number, number][] = [
      [2, 0.0, 0.14, 0.78],
      [4, 0.082, 0.14, 0.86],
      [7, 0.168, 0.38, 0.96],
    ];
    steps.forEach(([d, at, dur, vol], i) => {
      const deg = c.pack ? chordVoicingDegree(c, d) : d;
      const pan = i === 0 ? -0.22 : i === 1 ? 0.12 : 0.28;
      noteC(c, 'marimba', fq(c, deg, 5), dtS(c, at), dur, { vol, space: 'sfxRoom', pan });
      noteC(c, 'celesta', fq(c, deg, 6), dtS(c, at), dur * 1.15, { vol: vol * 0.72, space: 'sfxRoom', pan: -pan });
    });
    const topDeg = c.pack ? chordVoicingDegree(c, 7) : 7;
    noteC(c, 'bell', fq(c, topDeg, 6), dtS(c, 0.168), 0.44, { vol: 0.68, space: 'sfxRoom' });
    D(c, 'tamb', dtS(c, 0.172), 0.36);
  },

  // Menus (Tier C, dry, low-level UI feedback)
  tap: c => {
    const deg = c.pack ? chordVoicingDegree(c, 4) : 4;
    const oct = c.pack ? c.pack.sfxPalette.tapOctave : 5;
    noteC(c, 'kalimba', fq(c, deg, oct), 0, 0.1, { vol: 0.42, space: 'dry', lpHz: c.pack?.sfxPalette.tapLpHz });
  },
  back: c => {
    const hiDeg = c.pack ? chordVoicingDegree(c, 4) : 4;
    const loDeg = c.pack ? chordVoicingDegree(c, 0) : 0;
    const oct = c.pack ? c.pack.sfxPalette.tapOctave : 5;
    noteC(c, 'kalimba', fq(c, hiDeg, oct), 0, 0.1, { vol: 0.42, space: 'dry', lpHz: c.pack?.sfxPalette.tapLpHz });
    noteC(c, 'kalimba', fq(c, loDeg, oct), 0.06, 0.12, { vol: 0.42, space: 'dry', lpHz: c.pack ? Math.round(c.pack.sfxPalette.tapLpHz * 0.85) : undefined });
  },
};

export const CUE_NAMES = Object.keys(CUES) as CueName[];

export const band = new Band();
export type { Band };

registerAudioEngineSync(() => {
  band.refreshLiveConfig();
});
