/**
 * The band: live adaptive Synthwave sequencer + 4-tier (S / A / B / C) scale-locked cue book.
 */
import { getIsAppActive } from '@/utils/appLifecycle';
import { registerInterval } from '@/utils/perfWatchdog';
import { ambience } from './ambience';
import { chip, foldFreq, type SfxTier, type Space } from './chip';
import { getActiveAudioConfig, registerAudioEngineSync, setActiveSong as setConfigActiveSong, type CueConfig } from './config';
import { DEFAULT_CUE_TIERS, DEFAULT_IMMEDIATE_CUE_SET } from './defaults';
import { direct, restingMix, WORLD_TONE, type FightMood, type Mix } from './director';
import { playFighterVoice, type FighterCallKind } from './fighterVoices';
import { DRUMS, drum, impactPunch, note, subDrop, type DrumId, type InstrumentId } from './instruments';
import { audioFlags } from './settings';
import {
  adaptCueInstrument, chordConsonantLadderDegree, classifyWeaponRole, getSongPack,
  resolveSongChordDegree, snapConsonantDegree, songChordVoicing,
} from './songPacks';
import { resolveWeaponInstrument, SynthwaveConductor, synthwaveChordRoot, type DuelStatus } from './synthwaveConductor';
import { themeOf } from './themes';
import { degreeToFreq, ladderRung, nextGridTime, type ModeName } from './theory';
import { activeWeaponVoice, riffNotes, stingOf } from './voices';
import type { BattlePhase, CueName, SongId, SongPack } from './types';

export type { CueName, DuelStatus };
export { snapConsonantDegree, chordConsonantLadderDegree };

export const PAYOUT_TIER_GAIN = [0.56, 0.79, 1.0, 1.12] as const;
export const IMMEDIATE_CUES: ReadonlySet<CueName> = DEFAULT_IMMEDIATE_CUE_SET;
export const CUE_TIER: Record<CueName, SfxTier> = DEFAULT_CUE_TIERS;

const logCue = (name: string, at: number, now: number): void => {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || typeof window === 'undefined' || typeof performance === 'undefined') return;
  const w = window as unknown as { __trioevoCueLog?: { name: string; t: number }[] };
  const log = (w.__trioevoCueLog ??= []);
  log.push({ name, t: performance.now() + (at - now) * 1000 });
  if (log.length > 500) log.splice(0, log.length - 500);
};

export interface LoadoutPreviewState {
  phase: BattlePhase; weapons: readonly string[]; weaponLevels?: Record<string, number>; highlightWeaponId?: string | null;
}
export interface CueOpts {
  amount?: number;
  slot?: number;
  afterMs?: number;
  popDelaysMs?: readonly number[];
  popSlots?: readonly number[];
}
interface CueCtx {
  t: number; g: number; mode: ModeName; key: number; root: number; pack: SongPack; barAt: number;
  amount: number; slot: number; tier: SfxTier;
  popDelaysMs?: readonly number[]; popSlots?: readonly number[];
  suppressSlamSub?: boolean; suppressKoDup?: boolean; suppressKoSub?: boolean;
  gainScale: number; pitchMult: number; speedScale: number; spaceOverride?: Space;
  duckMusicScale: number; duckSfxScale: number;
}

const SFX = 'sfx' as const;
/** Adaptive scheduler polling intervals (ms), comfortably inside lookaheadSec() (550 ms combat / 1100 ms overworld). */
export const BAND_SCHEDULER_COMBAT_MS = 125;
export const BAND_SCHEDULER_OVERWORLD_MS = 250;
const MIN_LOOKAHEAD_SEC = 0.16;
const BAND_SCALAR_KEYS = [
  'arrName', 'mood', 'mix', 'nextTime', 'step', 'bpm', 'soloWeaponId', 'turn',
  'clockOverride', 'playingSong', 'pendingSong', 'previewPhase', 'loadoutPreview', 'lastHeavyPayoutAt',
  'lastKoImpactAt', 'lastSlowMoDefeatAt', 'storyHeroMode', 'freePlayMode', 'slowMo', 'muffleLocked',
] as const;

const packTune = (pack: SongPack, lpHz?: number): { lpHz: number; detuneCents: number } =>
  ({ lpHz: lpHz ?? pack.sfxPalette.cueLpHz, detuneCents: pack.tuningCents });

class Band {
  current: string | null = null;
  private arrName = 'map';
  private step = 0;
  private nextTime = 0;
  private bpm = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private timerIntervalMs = 0;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  private stopIntervalTrack: (() => void) | null = null;
  private mix: Mix = restingMix('map');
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
  private slowMo = 1;
  private slowMoTimer: ReturnType<typeof setTimeout> | null = null;
  private muffleLocked = false;
  private synthwave = new SynthwaveConductor();
  private playingSong: SongId = getActiveAudioConfig().soundtrack.activeSong;
  private pendingSong: SongId | null = null;
  private previewPhase: BattlePhase | null = null;
  private loadoutPreview: LoadoutPreviewState | null = null;
  private rememberedWeapons: string[] = [];
  private applied = { filterHz: -1, level: -1, echo: -1 };
  private _sfxPace = 1;
  private stretchT0: number | null = null;

  get isPlaying(): boolean { return this.timer !== null; }
  /** Active scheduler interval in milliseconds (0 when stopped). */
  get schedulerIntervalMs(): number { return this.timer ? this.timerIntervalMs : 0; }
  get inFight(): boolean { return this.mood !== null; }
  get activeSong(): SongId {
    return this.timer !== null && this.clockOverride === null
      ? (this.pendingSong ?? this.playingSong) : getActiveAudioConfig().soundtrack.activeSong;
  }
  get battlePhase(): BattlePhase { return this.loadoutPreview?.phase ?? this.previewPhase ?? this.mix.battlePhase; }
  get duelStatus(): DuelStatus { return this.synthwave.duelStatus; }
  get isMuffled(): boolean { return this.muffleLocked; }
  get soloWeapon(): string | null { return this.soloWeaponId; }
  get currentMix(): Mix { return this.mix; }
  get spotlight(): readonly string[] { return this.spot; }
  get sfxPace(): number { return this._sfxPace; }
  get gridMs(): number {
    const running = this.timer !== null || this.clockOverride !== null;
    return ((running && this.bpm ? this.stepDur() : 60 / 120 / 4) / 2) * 1000;
  }
  private get now(): number { return this.clockOverride ?? chip.now; }
  private stepDur(): number { return 60 / (this.bpm || 120) / 4; }
  private currentSong(): SongId {
    return this.timer !== null && this.clockOverride === null ? this.playingSong : getActiveAudioConfig().soundtrack.activeSong;
  }

  private syncPendingSong(songId: SongId) {
    if (this.timer !== null && this.clockOverride === null) {
      this.pendingSong = this.playingSong !== songId ? songId : null;
    } else {
      this.playingSong = songId;
      this.pendingSong = null;
      this.synthwave.reset();
    }
  }

  setSong(songId: SongId, opts: { persist?: boolean } = {}) {
    setConfigActiveSong(songId, opts);
    this.syncPendingSong(getActiveAudioConfig().soundtrack.activeSong);
  }

  setPreviewPhase(phase: BattlePhase | null) {
    this.previewPhase = phase;
    if (phase) this.mix = { ...this.mix, battlePhase: phase };
    else this.refreshLiveConfig();
  }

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
    const weaponLevels = Object.fromEntries(weapons.map(id => [id, preview.weaponLevels?.[id] ?? 1]));
    this.loadoutPreview = { phase: preview.phase, weapons, weaponLevels, highlightWeaponId: preview.highlightWeaponId ?? null };
    for (const id of [...this.heat.keys()]) if (!weapons.includes(id)) this.heat.delete(id);
    if (preview.highlightWeaponId && weapons.includes(preview.highlightWeaponId)) this.heat.set(preview.highlightWeaponId, 0.72);
    if (!this.mood) { this.mix = this.applyLoadoutPreviewToMix(restingMix(this.current ?? 'map')); this.applyMixToChip(0.25); }
  }

  private applyLoadoutPreviewToMix(base: Mix): Mix {
    const lp = this.loadoutPreview;
    if (!lp) return this.previewPhase ? { ...base, battlePhase: this.previewPhase } : base;
    return {
      ...base, battlePhase: lp.phase, tempo: 1, weapons: [...lp.weapons], weaponLevels: { ...(lp.weaponLevels ?? {}) },
      spotlights: Math.min(4, lp.weapons.length), arp: lp.phase === 'intro' ? true : base.arp,
    };
  }

  private targetBpm(): number {
    const pack = getSongPack(this.currentSong());
    const bpmScale = getActiveAudioConfig().soundtrack.songOverrides[pack.meta.id]?.bpmScale ?? 1;
    return pack.meta.bpm * bpmScale * Math.max(0.82, Math.min(1.12, 1 + (this.mix.tempo - 1) * 0.45)) * this.slowMo;
  }

  atTime(t: number, fn: () => void): void {
    const prev = { clock: this.clockOverride, cue: this.lastCueAt, fc: this.lastFighterCallAt, heavy: this.lastHeavyPayoutAt, ko: this.lastKoImpactAt, slowMo: this.lastSlowMoDefeatAt };
    this.clockOverride = t; this.lastCueAt = {}; this.lastFighterCallAt = new Map();
    this.lastHeavyPayoutAt = -Infinity; this.lastKoImpactAt = -Infinity; this.lastSlowMoDefeatAt = -Infinity;
    try { fn(); } finally {
      this.clockOverride = prev.clock; this.lastCueAt = prev.cue; this.lastFighterCallAt = prev.fc;
      this.lastHeavyPayoutAt = prev.heavy; this.lastKoImpactAt = prev.ko; this.lastSlowMoDefeatAt = prev.slowMo;
    }
  }

  // ─── Transport ────────────────────────────────────────────────────────────

  private cancelRelease() { if (this.releaseTimer) { clearTimeout(this.releaseTimer); this.releaseTimer = null; } }
  private lookaheadSec(): number { return Math.max(MIN_LOOKAHEAD_SEC, this.mood ? 0.55 : this.loadoutPreview ? 0.65 : 1.1); }

  cushion(horizonSec = 3.2) {
    if (!this.timer || !chip.ctx || chip.isOffline || this.mood) return;
    if (chip.liveContext && chip.ctx === chip.liveContext && (!getIsAppActive() || chip.liveContext.state !== 'running')) return;
    const now = chip.now;
    if (this.nextTime < now + 0.015) this.schedule();
    const target = now + Math.max(this.lookaheadSec(), Math.min(3.5, horizonSec));
    while (this.nextTime < target) this.advance();
  }

  private restingMixForCurrent(name: string): Mix {
    if (name === 'title' && this.freePlayMode) return { ...restingMix('title'), level: 0.65, filterHz: 4200, lounge: true, battlePhase: 'overworld' };
    if (name === 'story' && this.storyHeroMode) return { ...restingMix('story'), mode: 'ionian', leadMode: 'ionian', level: 0.92, battlePhase: 'overworld' };
    return this.applyLoadoutPreviewToMix(restingMix(name));
  }

  private targetSchedulerIntervalMs(): number {
    return this.mood ? BAND_SCHEDULER_COMBAT_MS : BAND_SCHEDULER_OVERWORLD_MS;
  }

  private startSchedulerInterval(intervalMs: number): void {
    if (this.timer && this.timerIntervalMs === intervalMs) return;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (!this.stopIntervalTrack) this.stopIntervalTrack = registerInterval('Band.scheduler');
    this.timerIntervalMs = intervalMs;
    this.timer = setInterval(() => this.schedule(), intervalMs);
  }

  private syncSchedulerCadence(): void {
    if (!this.timer) return;
    const desired = this.targetSchedulerIntervalMs();
    if (this.timerIntervalMs !== desired) this.startSchedulerInterval(desired);
  }

  play(name: string) {
    this.cancelRelease();
    const known = name in WORLD_TONE ? name : 'map';
    this.current = known;
    this.clearSlowMo();
    if (known !== 'title') this.freePlayMode = false;
    if (known !== 'story') this.storyHeroMode = false;
    if (!this.mood) this.mix = this.restingMixForCurrent(known);
    if (!audioFlags.music) {
      chip.setMusicDspActive(false);
      // Title/Home isn't an in-world biome: stop fallback meadow ambience when Music is OFF
      // so idle CoreAudio auto-suspends cleanly, while real biomes preserve [AU-20] ambience.
      if (audioFlags.sfx && known !== 'title' && chip.ensure()) ambience.setBiome(known); else ambience.stop();
      if (!ambience.isPlaying) chip.scheduleIdleSuspend();
      return;
    }
    if (!chip.ensure()) return;
    chip.cancelIdleSuspend();
    chip.setMusicDspActive(true);
    ambience.setBiome(known);
    if (this.timer) {
      if (this.arrName !== known) this.setArrangement(known);
      this.applyMixToChip(0.35);
      this.syncSchedulerCadence();
      this.schedule();
      return;
    }
    this.setArrangement(known);
    this.playingSong = getActiveAudioConfig().soundtrack.activeSong;
    this.pendingSong = null;
    this.synthwave.reset();
    this.bpm = this.targetBpm();
    this.snapEnv(this.mix);
    this.nextTime = chip.now + 0.12;
    this.applied = { filterHz: -1, level: -1, echo: -1 };
    this.applyMixToChip(0.05);
    this.startSchedulerInterval(this.targetSchedulerIntervalMs());
    this.schedule();
  }

  releaseScreenMusic(screen?: string, delayMs = 150) {
    const resolved = screen === 'freeplay' ? 'title' : screen === 'storyHero' ? 'story' : screen;
    if (screen === 'freeplay' && (this.current !== 'title' || !this.freePlayMode)) return;
    if (screen === 'storyHero' && (this.current !== 'story' || !this.storyHeroMode)) return;
    if (resolved && this.current !== resolved) return;
    this.cancelRelease();
    const expected = resolved ?? this.current;
    this.releaseTimer = setTimeout(() => { this.releaseTimer = null; if (!expected || this.current === expected) this.stop(); }, delayMs);
  }

  playScreenMusic(screen: 'title' | 'freeplay' | 'story' | 'storyHero' | 'camp' | 'map') {
    this.mood = null; this.previewPhase = null; this.loadoutPreview = null;
    this.freePlayMode = screen === 'freeplay'; this.storyHeroMode = screen === 'storyHero';
    const arr = screen === 'freeplay' ? 'title' : screen === 'storyHero' ? 'story' : screen;
    this.play(arr);
    if (screen === 'freeplay' || screen === 'storyHero') { this.mix = this.restingMixForCurrent(arr); this.applyMixToChip(0.45); }
  }

  setStoryHeroMode(hero: boolean) {
    this.storyHeroMode = hero;
    if (this.current === 'story' && !this.mood) {
      const mode: ModeName = hero ? 'ionian' : 'aeolian';
      this.mix = { ...restingMix('story'), mode, leadMode: mode, level: hero ? 0.92 : 0.85 };
      this.applyMixToChip(0.45);
    }
  }

  private clearCombatSession(keepRemembered = false) {
    this.mood = null; this.previewPhase = null; this.loadoutPreview = null;
    this.lastKoImpactAt = -Infinity; this.lastSlowMoDefeatAt = -Infinity;
    this.heat.clear();
    if (!keepRemembered) this.rememberedWeapons = [];
  }

  stop() {
    this.cancelRelease(); this.halt(); ambience.stop();
    this.current = null; this.step = 0; this.storyHeroMode = false; this.freePlayMode = false;
    this.clearCombatSession(false);
  }

  halt() {
    this.cancelRelease(); this.clearSlowMo();
    if (this.timer) clearInterval(this.timer);
    this.timer = null; this.timerIntervalMs = 0; this.stopIntervalTrack?.(); this.stopIntervalTrack = null;
    this.pendingSong = null;
    this.synthwave.reset(); chip.fadeOutMusicVoices(0.035); chip.setMusicDspActive(false); ambience.sync(); chip.scheduleIdleSuspend();
  }

  private clearSlowMo() {
    if (this.slowMoTimer) clearTimeout(this.slowMoTimer);
    this.slowMoTimer = null; this.slowMo = 1; this.muffleLocked = false;
  }

  unmuffleMusic(glideSec = 0.18, level = 0.96) {
    this.clearSlowMo();
    chip.setMusicFilter(18000, glideSec);
    chip.setMusicLevel(level, Math.max(0.16, glideSec));
    this.applied = { filterHz: 18000, level, echo: this.applied.echo };
  }

  private snapEnv(m: Mix) { this.env = { intensity: m.intensity, lead: m.lead ? m.leadGain : 0, arp: m.arp ? 1 : 0, counter: m.counter ? 1 : 0, drums: m.drums }; }
  private easeEnv(cur: number, target: number, up = 0.22, down = 0.032): number {
    const next = cur + (target - cur) * (target >= cur ? up : down);
    return Math.abs(target - next) < 0.004 ? target : next;
  }
  private setArrangement(name: string) { this.arrName = name in WORLD_TONE ? name : 'map'; }
  setSoloWeapon(weaponId: string | null) { this.soloWeaponId = weaponId; if (weaponId) this.spot = [weaponId]; }

  refreshLiveConfig() {
    this.syncPendingSong(getActiveAudioConfig().soundtrack.activeSong);
    if (this.mood) this.mix = direct(this.mood, id => themeOf(id));
    else if (this.current) this.mix = this.restingMixForCurrent(this.current);
    else if (this.previewPhase) this.mix = { ...this.mix, battlePhase: this.previewPhase };
    this.applied = { filterHz: -1, level: -1, echo: -1 };
    this.applyMixToChip(0.1);
  }

  private schedule() {
    if (!chip.ctx || !this.timer || chip.isOffline) return;
    if (chip.liveContext && chip.ctx === chip.liveContext && (!getIsAppActive() || chip.liveContext.state !== 'running')) return;
    chip.pruneFinishedVoices();
    const now = chip.now;
    let skippedBarDownbeat = false;
    if (this.nextTime < now + 0.015) {
      const sd = this.stepDur(), prevStep = this.step, prevBar = Math.floor(prevStep / 16);
      const missed = Math.ceil((now + 0.045 - this.nextTime) / sd);
      if (missed > 32) {
        this.nextTime = now + 0.08; this.step = Math.ceil(this.step / 16) * 16;
      } else if (missed > 0) {
        this.nextTime += missed * sd;
        this.step += missed;
        if ((prevStep % 16 === 0 || Math.floor(this.step / 16) !== prevBar) && this.step % 16 > 0) skippedBarDownbeat = true;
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

  private synthStepCtx(pack: SongPack, step: number, t: number, withMenu = false) {
    const effectiveMix = !this.loadoutPreview && this.previewPhase ? { ...this.mix, battlePhase: this.previewPhase } : this.mix;
    return {
      pack, step, t, sd: this.stepDur(), mix: effectiveMix, env: this.env, slowMo: this.slowMo,
      heat: this.heat, soloWeaponId: this.soloWeaponId,
      ...(withMenu && !this.mood && effectiveMix.weapons.length === 0 ? { menuWeapons: this.rememberedWeapons } : {}),
    };
  }

  private playCatchupPadForCurrentBar() {
    const remaining = 16 - (this.step % 16);
    if (remaining <= 2) return;
    const pack = getSongPack(this.currentSong());
    this.synthwave.playCatchupPad(this.synthStepCtx(pack, this.step, this.nextTime), remaining);
  }

  private applyPendingAtBarLine() {
    if (!this.pendingSong) return;
    this.playingSong = this.pendingSong; this.pendingSong = null; this.synthwave.reset();
    if (this.mood) this.mix = direct(this.mood, id => themeOf(id));
    else if (this.current) this.mix = this.restingMixForCurrent(this.current);
    else if (this.previewPhase) this.mix = { ...this.mix, battlePhase: this.previewPhase };
    const swappedPack = getSongPack(this.playingSong);
    this.bpm = swappedPack.meta.bpm * (getActiveAudioConfig().soundtrack.songOverrides[swappedPack.meta.id]?.bpmScale ?? 1);
    this.applied.echo = -1;
    this.applyMixToChip(0.15);
  }

  private advance() {
    if (this.step % 16 === 0 && this.pendingSong) this.applyPendingAtBarLine();
    const target = this.targetBpm();
    if (!this.bpm) this.bpm = target;
    else this.bpm += (target - this.bpm) * (this.slowMo < 0.99 ? 0.28 : target >= this.bpm ? 0.1 : 0.025);

    this.env.intensity = this.easeEnv(this.env.intensity, this.mix.intensity);
    this.env.lead = this.easeEnv(this.env.lead, this.mix.lead ? this.mix.leadGain : 0, 0.25, 0.035);
    this.env.arp = this.easeEnv(this.env.arp, this.mix.arp ? 1 : 0, 0.22, 0.03);
    this.env.counter = this.easeEnv(this.env.counter, this.mix.counter ? 1 : 0, 0.2, 0.028);
    this.env.drums = this.easeEnv(this.env.drums, this.mix.drums, 0.22, this.mix.drums === 0 ? 0.35 : 0.03);

    this.playStep(this.step, this.nextTime);
    this.nextTime += this.stepDur(); this.step += 1;
  }

  // ─── The fight ────────────────────────────────────────────────────────────

  enterFight(mood: FightMood) {
    this.clearSlowMo();
    this.clearCombatSession(true);
    if (mood.weapons.length > 0) this.rememberedWeapons = [...new Set(mood.weapons)];
    this.turn = 0;
    if (!this.timer) this.step = 0;
    this.setMood(mood);
    this.play(mood.arrangement);
  }

  leaveFight() {
    this.clearSlowMo(); this.mood = null; this.loadoutPreview = null; this.heat.clear();
    this.mix = restingMix(this.current ?? 'map');
    this.applied = { filterHz: -1, level: -1, echo: -1 };
    this.applyMixToChip(0.6);
    this.syncSchedulerCadence();
  }

  setMood(mood: FightMood) {
    const prev = this.mood;
    this.mood = mood;
    this.mix = direct(mood, id => themeOf(id));
    this.syncSchedulerCadence();
    if (!prev) this.snapEnv(this.mix);
    const cooling = !mood.paused && this.applied.filterHz > 0 && (this.mix.filterHz < this.applied.filterHz || this.mix.level < this.applied.level);
    this.applyMixToChip(cooling ? 1.8 : 0.35);
    if (!prev) return;
    for (const id of prev.evolutions) if (!mood.evolutions.includes(id)) this.devolve();
    if (prev.combo >= 3 && mood.combo === 0 && mood.status === 'playing') this.cue('streakLost');
  }

  private applyMixToChip(glide: number) {
    const a = this.applied, echo = Math.round(this.stepDur() * getActiveAudioConfig().space.musicEchoSteps * 100) / 100;
    if (!this.muffleLocked) {
      if (a.filterHz < 0 || Math.abs(a.filterHz - this.mix.filterHz) >= 60 || (this.mix.filterHz <= 4000 && a.filterHz !== this.mix.filterHz) || (this.mix.filterHz >= 17500 && a.filterHz < 17500)) {
        chip.setMusicFilter(this.mix.filterHz, glide); a.filterHz = this.mix.filterHz;
      }
      if (a.level < 0 || Math.abs(a.level - this.mix.level) >= 0.015) { chip.setMusicLevel(this.mix.level, glide); a.level = this.mix.level; }
    }
    if (a.echo < 0 || Math.abs(a.echo - echo) >= 0.015) { chip.setEchoTime(echo); a.echo = echo; }
  }

  fire(weaponId: string, slot = 0, afterMs = 0, level?: number) {
    this.heat.set(weaponId, Math.min(1, (this.heat.get(weaponId) ?? 0) + 0.5));
    const v = activeWeaponVoice(weaponId);
    if (!v.enabled || !v.stingEnabled || v.gain <= 0) return;
    const c = this.cueCtx(slot, false, afterMs, 'B');
    if (!c) return;
    logCue(`sting:${weaponId}`, c.t, this.now);
    const pack = getSongPack(this.currentSong());
    this.synthwave.playWeaponSting({
      pack, weaponId, level: level ?? this.mood?.weaponLevels?.[weaponId] ?? this.mix.weaponLevels[weaponId] ?? 1,
      t: c.t, g: c.g, key: c.key, mode: c.mode, root: c.root, voicing: songChordVoicing(pack, c.barAt),
      gainScale: v.gain, drumEnabled: v.drumEnabled,
    });
  }

  heatOf(weaponId: string): number { return this.heat.get(weaponId) ?? 0; }

  fighterCall(fighter: string, kind: FighterCallKind = 'signature', opts: { bypassCooldown?: boolean } = {}): boolean {
    const fcfg = getActiveAudioConfig().fighters;
    if (!audioFlags.sfx || !fcfg.enabled) return false;
    const c = this.cueCtx(0, true, 0, 'B');
    if (!c) return false;
    const key = fighter.trim().toLowerCase(), prevSec = this.lastFighterCallAt.get(key) ?? -Infinity;
    if (!opts.bypassCooldown && c.t >= prevSec && c.t - prevSec < fcfg.cooldownMs / 1000) return false;
    const played = playFighterVoice(fighter, kind, c);
    if (played) { this.lastFighterCallAt.set(key, c.t); logCue(`fighter:${fighter}:${kind}`, c.t, this.now); }
    return played;
  }

  // ─── One 16th note of the score ───────────────────────────────────────────

  private tone(): { mode: ModeName; leadMode: ModeName; key: number } {
    const pack = getSongPack(this.currentSong());
    const k = pack.key + this.mix.lift;
    return { mode: pack.meta.mode, leadMode: pack.meta.mode, key: k > 7 ? k - 12 : k };
  }

  private playStep(step: number, t: number) {
    const bar = Math.floor(step / 16), s16 = step % 16, pack = getSongPack(this.currentSong());
    if (s16 === 0) this.startBar(bar);
    this.synthwave.playStep(this.synthStepCtx(pack, step, t, true));
  }

  private startBar(bar: number) {
    const held = this.mix.weapons.filter((id, i, all) => all.indexOf(id) === i);
    const evoWeapons: readonly string[] = this.mix.evolutions.length > 0 ? themeOf(this.mix.evolutions[0]).weapons : [];
    const free = held.filter(id => !evoWeapons.includes(id)), want = Math.min(this.mix.spotlights, free.length);
    const spot = free.filter(id => (this.heat.get(id) ?? 0) > 0.25).sort((x, y) => (this.heat.get(y) ?? 0) - (this.heat.get(x) ?? 0)).slice(0, want);
    for (let i = 0; spot.length < want && i < free.length; i++) {
      const id = free[(this.turn + i) % free.length];
      if (!spot.includes(id)) spot.push(id);
    }
    if (bar % 2 === 1) this.turn += 1;
    this.spot = spot;
    for (const [id, h] of this.heat) this.heat.set(id, h < 0.05 ? 0 : h * 0.72);
  }

  // ─── Cues ─────────────────────────────────────────────────────────────────

  harmonicContext(atTime?: number) {
    const { mode, key } = this.tone(), pack = getSongPack(this.currentSong());
    const running = this.timer !== null || this.clockOverride !== null;
    const sd = running && this.bpm ? this.stepDur() : 60 / 120 / 4;
    const tRef = this.clockOverride !== null ? this.clockOverride + 0.012 : (atTime ?? this.now + 0.012);
    const barAt = Math.floor((running ? Math.max(0, this.step + Math.floor((tRef - this.nextTime) / sd + 1e-6)) : 0) / 16);
    return {
      mode, key, barAt, pack,
      root: running ? synthwaveChordRoot(pack, barAt) : 0,
      voicing: songChordVoicing(pack, barAt),
      tuningCents: pack.tuningCents,
    };
  }

  setSfxPace(rate: number) { this._sfxPace = Number.isFinite(rate) && rate > 0 ? Math.max(0.1, Math.min(4, rate)) : 1; }

  private cueCtx(slot = 0, immediate = false, afterMs = 0, tier: SfxTier = 'B', cueCfg?: CueConfig): CueCtx | null {
    if (!audioFlags.sfx || !chip.ensure()) return null;
    const { mode, key } = this.tone(), running = this.timer !== null || this.clockOverride !== null;
    const sd = running && this.bpm ? this.stepDur() : 60 / 120 / 4;
    const speedScale = (cueCfg?.speedScale ?? 1) * this._sfxPace;
    const earliest = this.now + (immediate ? 0.004 : 0.012);
    const t0 = !immediate && this.stretchT0 !== null ? this.stretchT0 : running && !immediate ? nextGridTime(earliest, this.nextTime, sd / 2) : earliest;
    const t = t0 + slot * (sd / 2) + Math.max(0, afterMs) / 1000;
    const pack = getSongPack(this.currentSong());
    const barAt = running ? Math.floor(Math.max(0, this.step + Math.floor((t - this.nextTime) / sd + 1e-6)) / 16) : 0;
    return {
      t, g: sd / 2 / Math.max(0.25, Math.min(4, speedScale)), mode, key, pack, barAt,
      root: running ? synthwaveChordRoot(pack, barAt) : 0,
      amount: 0, slot, tier, gainScale: cueCfg?.gain ?? 1,
      pitchMult: cueCfg && cueCfg.pitchShift !== 0 ? Math.pow(2, cueCfg.pitchShift / 12) : 1, speedScale,
      spaceOverride: cueCfg && cueCfg.space !== 'default' ? cueCfg.space : undefined,
      duckMusicScale: cueCfg?.duckMusicScale ?? 1, duckSfxScale: cueCfg?.duckSfxScale ?? 1,
    };
  }

  stretch(fn: () => void): number | null {
    if (!audioFlags.sfx || !chip.ensure()) { fn(); return null; }
    const running = this.timer !== null || this.clockOverride !== null;
    const g = (running && this.bpm ? this.stepDur() : 60 / 120 / 4) / 2, now = this.now, earliest = now + 0.016;
    this.stretchT0 = Math.min(running ? nextGridTime(earliest, this.nextTime, g > 0.032 ? g / 2 : g) : earliest, now + 0.032);
    try { fn(); return (this.stretchT0 - now) * 1000; } finally { this.stretchT0 = null; }
  }

  private tapCard(idx: number, deselect: boolean) {
    const c = this.cueCtx(0, true, 0, 'C');
    if (!c) return;
    const pal = c.pack.sfxPalette;
    const deg = c.root + (songChordVoicing(c.pack, c.barAt)[idx] ?? idx * 2);
    const oct = deselect ? Math.max(3, pal.tapOctave - 1) : pal.tapOctave;
    const lp = deselect ? Math.round(pal.tapLpHz * 0.85) : pal.tapLpHz;
    note(pal.tapInst, foldFreq(degreeToFreq(c.mode, c.key, deg, oct), 2600), c.t, deselect ? 0.11 : 0.13, {
      vol: deselect ? 0.34 : 0.42, bus: SFX, tier: 'C', space: 'dry', ...packTune(c.pack, lp),
    });
    if (!deselect) drum(pal.tapDrum, c.t, 0.18, SFX, undefined, false, 'C', 'dry');
  }
  select(count: number) { this.tapCard(Math.max(0, Math.min(2, count - 1)), false); }
  deselect() { this.tapCard(0, true); }

  payout(o: { combo: number; tier: number; rainbow?: boolean; afterMs?: number }) {
    const payoutsCfg = getActiveAudioConfig().payouts;
    if (!payoutsCfg.enabled) return;
    const tier = Math.max(0, Math.min(3, Math.round(o.tier))), scale = payoutsCfg.tierGains[tier] ?? PAYOUT_TIER_GAIN[tier];
    if (scale <= 0) return;
    const c = this.cueCtx(0, false, o.afterMs, 'A');
    if (!c) return;
    logCue('payout', c.t, this.now);

    const foldHz = getActiveAudioConfig().buses.foldFreqHz, pack = c.pack, pal = pack.sfxPalette;
    const isVelvet = pal.matchLpHz <= 3000, voicing = songChordVoicing(pack, c.barAt);
    const [v0, v1, v2] = [voicing[0] ?? 0, voicing[1] ?? 2, voicing[2] ?? 4];
    const f = (deg: number, oct: number) => foldFreq(degreeToFreq(c.mode, c.key, deg, oct), foldHz);
    const tuneOpt = packTune(pack, pal.matchLpHz);
    const P = (inst: InstrumentId, deg: number, oct: number, dt: number, dur: number, vol = 1, pan?: number) =>
      note(inst, f(deg, oct), c.t + dt, dur, { vol: vol * scale, pan, bus: SFX, tier: 'A', space: 'sfxRoom', ...tuneOpt });
    const ladder = (r: number) => chordConsonantLadderDegree(pack, c.barAt, c.root, r);
    const sparkleInst = pal.sparkleInst, stabInst = pal.stabInst, slamDrum: DrumId = pal.impactAccentDrum ?? 'crash';
    const chimeOct = pal.chimeOctave, hiOct = Math.min(5, chimeOct + 1);

    drum('impactCrack', c.t, scale * (isVelvet ? 0.72 : 0.92), SFX, undefined, false, 'A', 'dry');
    impactPunch(c.t, scale * (isVelvet ? 0.84 : 0.96), { durMs: [38, 46, 52, 58][tier], bus: SFX, tier: 'A' });

    const matchChord = o.rainbow ? [c.root + v0, c.root + v2] : [c.root + v0, c.root + v1, c.root + v2];
    matchChord.forEach((d, i) => P(pal.chordInst, d, 4, 0.008 + i * c.g * 0.45, 0.34, 0.46, i === 0 ? -0.25 : i === 2 ? 0.25 : 0));
    const rung = ladderRung(o.combo);
    P(pal.bellInst, ladder(rung), chimeOct, 0.006, 0.42, 0.58);
    if (o.combo >= 3 && !o.rainbow) P(sparkleInst, ladder(rung + 2), chimeOct, c.g, 0.28, 0.46, 0.3);
    if (o.combo >= 5 && !o.rainbow && tier < 3) [1, 3].forEach((step, idx) => P(sparkleInst, ladder(rung + step), hiOct, (idx + 1.5) * c.g, 0.24, 0.4, idx % 2 ? 0.5 : -0.5));
    if (o.combo >= 8 && tier < 2) drum(slamDrum, c.t, 0.38 * scale, SFX, undefined, false, 'A', 'sfxRoom');

    if (tier >= 1) {
      const i = tier - 1;
      if (tier >= 2) {
        this.lastHeavyPayoutAt = c.t;
        subDrop(c.t, [0.7, 0.86][tier - 2] * scale, SFX, 'A');
        drum(slamDrum, c.t, [0.48, 0.56][tier - 2] * scale, SFX, undefined, false, 'A', 'sfxRoom');
      }
      const tight = Boolean(tier >= 3 && o.rainbow && (slamDrum === 'gatedSnare' || slamDrum === 'clap'));
      const stabDegs = tier >= 3 && !tight ? [v0, v1, v2] : [v0, v2];
      const stabDur = c.g * [3.2, 3.6, 5.8][i];
      const stabVol = [0.78, 0.84, 0.84][i];
      for (const d of stabDegs) P(stabInst, c.root + d, 3, 0, stabDur, stabVol);
      if (tier >= 3) {
        for (const d of tight ? [v0] : [v0, v2]) P(pal.swellInst, c.root + d, 4, 0.015, c.g * 7.5, 0.62);
        if (!o.rainbow) [6, 4, 2].forEach((off, idx) => P(sparkleInst, ladder(rung + off), hiOct, (idx + 1.5) * c.g, 0.26, 0.48, idx % 2 ? 0.55 : -0.55));
      }
      chip.duck([0.24, 0.42, 0.6][i], c.t, [0.3, 0.58, 0.9][i]);
      chip.duckSfx([0.26, 0.35, 0.42][i], c.t, [0.25, 0.42, 0.6][i]);
    }
    if (o.rainbow) {
      [v0, v2, v0 + 7].forEach((d, i) => P(sparkleInst, c.root + d, hiOct, (i + 1) * c.g * 0.6, 0.28, 0.54, -0.6 + i * 0.6));
      chip.noise({ at: c.t, dur: 0.34, vol: (isVelvet ? 0.16 : 0.22) * scale, short: true, filter: isVelvet ? 2400 : 4200, sweepTo: isVelvet ? 4800 : 8200, bus: SFX, tier: 'A', space: 'sfxRoom' });
    }
  }

  cue(name: CueName, o: CueOpts = {}) {
    const cueCfg = getActiveAudioConfig().cues[name];
    if (cueCfg && (!cueCfg.enabled || cueCfg.gain <= 0)) return;
    const c = this.cueCtx(o.slot ?? 0, cueCfg ? cueCfg.immediate : IMMEDIATE_CUES.has(name), o.afterMs, cueCfg ? cueCfg.tier : CUE_TIER[name], cueCfg);
    if (!c) return;
    const dedupeKey = name === 'multStep' ? `${name}:${Math.round(o.amount ?? 0)}` : name;
    const last = this.lastCueAt[dedupeKey];
    const dedupeSec = name === 'multStep' ? 0.01 : name === 'evoProgress' ? 0.08 : name === 'coins' ? 0.12 : 0.02;
    if (last !== undefined && Math.abs(c.t - last) < dedupeSec && name !== 'reelStop' && name !== 'starSwoosh') return;
    this.lastCueAt[dedupeKey] = c.t;
    logCue(name, c.t, this.now);
    c.amount = o.amount ?? 0;
    if (o.popDelaysMs && o.popDelaysMs.length > 0) {
      c.popDelaysMs = o.popDelaysMs;
      c.popSlots = o.popSlots;
      if (name === 'blast') {
        for (let i = 1; i < o.popDelaysMs.length; i++) {
          const ms = o.popDelaysMs[i];
          if (Number.isFinite(ms) && ms >= 0) logCue('blastPop', c.t + dtS(c, ms / 1000), this.now);
        }
      } else if (name === 'fire') {
        for (let i = 1; i < o.popDelaysMs.length; i++) {
          const ms = o.popDelaysMs[i];
          if (Number.isFinite(ms) && ms >= 0) logCue('fireLick', c.t + dtS(c, ms / 1000), this.now);
        }
      }
    }
    if (name === 'multSlam') c.suppressSlamSub = Math.abs(c.t - this.lastHeavyPayoutAt) < 0.12;
    else if (name === 'foeDefeated') this.lastKoImpactAt = c.t;
    else if (name === 'slowMoDefeat') { c.suppressKoDup = Math.abs(c.t - this.lastKoImpactAt) < 0.25; this.lastSlowMoDefeatAt = c.t; this.lastKoImpactAt = c.t; }
    else if (name === 'killCamShatter') { c.suppressKoSub = Math.abs(c.t - this.lastSlowMoDefeatAt) < 0.15; c.suppressKoDup = Math.abs(c.t - this.lastKoImpactAt) < 0.25; this.lastKoImpactAt = c.t; }
    CUES[name](c);
  }

  evolve(evoId: string, opts: { immediate?: boolean; leadMs?: number } = {}) {
    const cfg = getActiveAudioConfig(), evCfg = cfg.evolutions, ov = evCfg.overrides[evoId];
    const evoGain = evCfg.fanfareGain * (ov?.gain ?? 1);
    if (!evCfg.enabled || ov?.enabled === false || evoGain <= 0) return;
    const c = this.cueCtx(0, Boolean(opts.immediate), 0, 'S');
    if (!c) return;
    const foldHz = cfg.buses.foldFreqHz, theme = themeOf(evoId), pack = c.pack, pal = pack.sfxPalette;
    const lead = opts.leadMs !== undefined ? Math.max(0, opts.leadMs) / 1000 : c.g * 4;
    const isVelvet = pal.matchLpHz <= 3000, tuneOpt = packTune(pack, pal.matchLpHz);

    if (lead > 0.015) {
      synthRiser(c, lead, 0.8 * evoGain);
      const rollSteps = Math.max(2, Math.min(4, Math.round(lead / Math.max(0.022, c.g))));
      for (let i = 0; i < rollSteps; i++) drum(isVelvet ? pal.tapDrum : 'snare', c.t + (i * lead) / rollSteps, (0.38 + i * 0.14) * evoGain, SFX, undefined, false, 'S');
    }
    const t = c.t + lead;
    drum('impactCrack', t, (isVelvet ? 0.78 : 0.92) * evoGain, SFX, undefined, false, 'S', 'dry');
    drum(pal.impactAccentDrum ?? 'crash', t, (isVelvet ? 0.74 : 0.86) * evoGain, SFX, undefined, false, 'S', 'sfxRoom');
    subDrop(t, 0.82 * evoGain, SFX, 'S'); chip.duck(0.55, t, 0.8); chip.duckSfx(0.65, t, 0.65);

    const lead0 = adaptCueInstrument(theme.insts[0], pack);
    const lead1 = adaptCueInstrument(theme.insts[1], pack);
    const key = c.key;
    theme.fanfare.forEach((s, i) => {
      const last = i === theme.fanfare.length - 1, freq = foldFreq(degreeToFreq(c.mode, key, chordVoicingDegree(c, s), 4), foldHz);
      const dur = last ? c.g * 12 : c.g * 2.4, at = t + i * c.g * 2;
      note(i < theme.fanfare.length / 2 ? lead0 : lead1, freq, at, dur, { vol: 0.95 * evoGain, bus: SFX, tier: 'S', space: last ? 'hall' : 'sfxRoom', pan: i % 2 ? 0.3 : -0.3, ...tuneOpt });
      note(pal.stabInst, freq, at, dur, { vol: 0.68 * evoGain, bus: SFX, tier: 'S', space: 'sfxRoom', ...tuneOpt });
      if (last) for (const d of [2, 4]) note(pal.swellInst, foldFreq(degreeToFreq(c.mode, key, chordVoicingDegree(c, d), 4), foldHz), at, dur, { vol: 0.8 * evoGain, bus: SFX, tier: 'S', space: 'hall', ...tuneOpt });
    });
  }

  playCutInEvolve(evoId: string, opts: { reducedMotion?: boolean; leadMs?: number } = {}) { this.evolve(evoId, { immediate: true, leadMs: opts.leadMs ?? (opts.reducedMotion ? 0 : 90) }); }
  playWeaponPickReelStop(count = 3, staggerMs = 75) { for (let i = 0, n = Math.max(1, Math.min(6, Math.round(count))); i < n; i++) this.cue('reelStop', { slot: 0, amount: i, afterMs: i * staggerMs }); }
  playKillCamRiser(afterMs = 0) { this.cue('killCamRiser', { afterMs }); }
  playKillCamShatter(afterMs = 0) { this.cue('killCamShatter', { afterMs }); }
  /** Muted hollow wood-bonk warning when the player taps a Snared card as pick #1 or #2 (before committing #3). */
  playSnareTapWarning() {
    const c = this.cueCtx(0, true, 0, 'B');
    if (!c) return;
    logCue('snareTapWarning', c.t, this.now);
    D(c, 'woodblockLo', 0, 0.75, undefined, 'dry');
    D(c, 'thud', 0, 0.45, undefined, 'dry');
    X(c, 'pizz', 0, 3, 1, 0, 0.11, 0.65, 'dry');
    N(c, 'marimba', 0, 3, c.g * 0.6, 0.12, 0.58, undefined, 'dry');
  }
  devolve() { this.cue('evoEnd'); }
  auditionEvolution(evoId: string) { this.evolve(evoId, { immediate: true }); }
  previewWeaponJoin(weaponId: string, level = 1) { if (audioFlags.music && this.loadoutPreview) this.fire(weaponId, 0, 0, level); else this.audition(weaponId); }

  audition(weaponId: string) {
    const v = activeWeaponVoice(weaponId);
    if (!v.enabled || v.gain <= 0) return;
    const c = this.cueCtx(0, true, 0, 'B');
    if (!c) return;
    const foldHz = getActiveAudioConfig().buses.foldFreqHz, sd = c.g * 2;
    if (v.riffEnabled) {
      const inst = resolveWeaponInstrument(v.inst, c.pack.weaponStyles[classifyWeaponRole(weaponId)]);
      const capHz = Math.min(2400, foldHz), synthOpt = packTune(c.pack);
      for (const [s, at, len] of riffNotes(v.riff)) {
        note(inst, foldFreq(degreeToFreq(c.mode, c.key, chordVoicingDegree(c, s), v.octave), capHz), c.t + at * sd, sd * len * 0.92, { vol: 0.9 * v.gain, pan: v.pan, bus: SFX, tier: 'B', space: 'sfxRoom', ...synthOpt });
      }
    }
    if (v.drumEnabled && v.beat) [...v.beat].forEach((ch, i) => { const id: DrumId | undefined = ch === 'x' ? v.drum : ch === 'o' ? v.drum2 : undefined; if (id) DRUMS[id](c.t + i * sd, 0.65 * v.gain, SFX, v.pan, false, 'B'); });
  }

  storyBeat(opts: { weaponId?: string; step: number; totalSteps: number }) {
    const c = this.cueCtx(0, true, 0, 'B');
    if (!c) return;
    const ratio = Math.max(0, Math.min(1, opts.step / Math.max(1, Math.max(1, opts.totalSteps) - 1)));
    const deg = chordConsonantLadderDegree(c.pack, c.barAt, c.root, Math.min(10, opts.step));
    const vol = 0.58 + ratio * 0.34, pan = opts.step % 2 === 0 ? -0.35 : 0.35, synthOpt = packTune(c.pack);
    const celestaInst = adaptCueInstrument('celesta', c.pack), chimeOct = Math.min(5, c.pack.sfxPalette.chimeOctave + 1);
    logCue(opts.weaponId ? `story:${opts.weaponId}` : 'story:beat', c.t, this.now);

    if (opts.weaponId) {
      const v = activeWeaponVoice(opts.weaponId), oct = Math.min(6, v.octave + (v.octave <= 3 ? 1 : 0));
      const capHz = Math.min(2400, getActiveAudioConfig().buses.foldFreqHz);
      const weaponInst = resolveWeaponInstrument(v.inst, c.pack.weaponStyles[classifyWeaponRole(opts.weaponId)]);
      if (v.enabled && v.gain > 0) {
        stingOf(v).slice(0, 2).forEach((s, i) => note(weaponInst, foldFreq(degreeToFreq(c.mode, c.key, chordVoicingDegree(c, s + Math.floor(opts.step / 2)), oct), capHz), c.t + i * c.g * 0.9, c.g * 2.8, { vol: vol * 0.85 * v.gain, pan: v.pan, bus: SFX, tier: 'B', ...synthOpt }));
        if (v.drumEnabled && v.drum) drum(v.drum, c.t, (0.42 + ratio * 0.28) * v.gain, SFX, v.pan, false, 'B');
      }
      note(celestaInst, foldFreq(degreeToFreq(c.mode, c.key, deg, chimeOct), 2600), c.t + c.g * 0.5, 0.24, { vol: 0.35 + ratio * 0.22, pan, bus: SFX, tier: 'B', ...synthOpt });
    } else {
      const topDeg = chordConsonantLadderDegree(c.pack, c.barAt, c.root, Math.min(10, opts.step) + 2);
      note(adaptCueInstrument('marimba', c.pack), foldFreq(degreeToFreq(c.mode, c.key, deg, c.pack.sfxPalette.tapOctave), 2600), c.t, 0.22, { vol: vol * 0.8, pan, bus: SFX, tier: 'B', ...synthOpt });
      note(celestaInst, foldFreq(degreeToFreq(c.mode, c.key, topDeg, chimeOct), 2600), c.t + c.g * 0.6, 0.26, { vol: 0.42 + ratio * 0.25, pan: -pan, bus: SFX, tier: 'B', ...synthOpt });
      const isVelvet = c.pack.sfxPalette.matchLpHz <= 3000;
      const dId: DrumId = isVelvet ? c.pack.sfxPalette.tapDrum : ratio > 0.65 ? 'woodblock' : 'shaker';
      drum(dId, c.t, (isVelvet ? 0.36 + ratio * 0.2 : 0.4 + ratio * 0.25), SFX, pan, false, 'B');
    }
  }

  slowMoDefeat(opts: { boss?: boolean; perfectParry?: boolean; defeat?: boolean } = {}) {
    this.clearSlowMo(); this.slowMo = 1; this.muffleLocked = true;
    const hz = opts.defeat ? 230 : 260, lvl = opts.defeat ? 0.56 : 0.62;
    chip.setMusicFilter(hz, 0.09); chip.setMusicLevel(lvl, 0.14);
    this.applied = { filterHz: hz, level: lvl, echo: this.applied.echo };
    if (opts.defeat) {
      const c = this.cueCtx(0, true, 0, 'S');
      if (c) { subDrop(c.t, 0.9, SFX, 'S'); drum('thud', c.t, 0.95, SFX, undefined, false, 'S', 'hall'); }
      return;
    }
    this.cue('slowMoDefeat', { amount: opts.perfectParry ? 2 : opts.boss ? 1 : 0 });
  }

  finale(won: boolean) {
    const c = this.cueCtx(0, true, 0, 'S'), wasPlaying = this.isPlaying;
    this.clearSlowMo(); this.mood = null; this.heat.clear();
    this.syncSchedulerCadence();
    const targetLevel = won ? 0.96 : 0.76;
    chip.setMusicFilter(18000, 0.18); chip.setMusicLevel(targetLevel, 0.22);
    if (wasPlaying) {
      this.mix = {
        ...this.mix, battlePhase: 'overworld', intensity: won ? 0.64 : 0.42, drums: won ? 2 : 1,
        lead: true, leadGain: won ? 0.9 : 0.65, heartbeat: false, clock: 0, finisher: false,
        lounge: false, frozen: false, filterHz: 18000, level: targetLevel,
      };
      this.applied = { filterHz: 18000, level: targetLevel, echo: this.applied.echo };
    } else this.applied = { filterHz: -1, level: -1, echo: -1 };
    if (!c) return;
    chip.duck(0.28, c.t, 0.72); chip.duckSfx(0.65, c.t, 0.9);
    const f = (deg: number, oct: number) => foldFreq(degreeToFreq(won ? c.mode : 'aeolian', c.key, deg, oct), 2600);
    const beat = c.g * 8, pal = c.pack.sfxPalette, tuneOpt = packTune(c.pack, pal.matchLpHz);
    const stabI = pal.stabInst, swellI = pal.swellInst;
    const H = (inst: InstrumentId, deg: number, oct: number, dt: number, dur: number, vol: number, pan?: number, slideTo?: number) =>
      note(inst, f(deg, oct), c.t + dt, dur, { vol, pan, slideTo, bus: SFX, tier: 'S', space: 'hall', ...tuneOpt });
    if (won) {
      drum(pal.impactAccentDrum ?? 'crash', c.t, 0.85, SFX, undefined, false, 'S', 'hall');
      drum('timpani', c.t, 0.9, SFX, undefined, false, 'S', 'hall');
      for (const d of [4, 6, 8]) H(stabI, d, 3, 0, beat * 0.45, 0.95);
      for (const d of [0, 2, 4, 7]) { H(stabI, d, 3, beat * 0.5, beat * 2.4, 0.95); H(swellI, d, 4, beat * 0.5, beat * 2.6, 1.0); }
      drum('timpani', c.t + beat * 0.5, 0.9, SFX, undefined, false, 'S', 'hall');
      const arpDegs = [0, 1, 2, 3, 4, 5, 6].map(r => chordConsonantLadderDegree(c.pack, 0, 0, r));
      arpDegs.forEach((d, i) => H(pal.sparkleInst, d, pal.chimeOctave, beat * 0.5 + i * c.g, 0.48, 0.72, i % 2 ? 0.5 : -0.5));
    } else {
      chip.noise({ at: c.t, dur: beat * 1.5, vol: 0.32, filter: Math.min(7000, Math.round(pal.matchLpHz * 1.4)), sweepTo: 250, bus: SFX, space: 'sfxRoom', tier: 'S' });
      H(swellI, 0, 4, 0, beat * 1.5, 0.38, undefined, f(0, 1));
      [4, 3, 2, 0].forEach((d, i) => H(stabI, d, 3, i * beat * 0.45, i === 3 ? beat * 2 : beat * 0.42, 0.95));
      drum('thud', c.t + beat * 1.35, 1, SFX, undefined, false, 'S', 'dry');
    }
  }

  // ─── Offline rendering ───────────────────────────────────────────────────

  private snapshotLiveState() {
    const scalars = {} as Record<(typeof BAND_SCALAR_KEYS)[number], unknown>, self = this as unknown as Record<string, unknown>;
    for (const k of BAND_SCALAR_KEYS) scalars[k] = self[k];
    return {
      scalars, env: { ...this.env }, spot: [...this.spot], applied: { ...this.applied }, heat: new Map(this.heat),
      rememberedWeapons: [...this.rememberedWeapons], lastCueAt: { ...this.lastCueAt },
      lastFighterCallAt: new Map(this.lastFighterCallAt), synthwave: this.synthwave.snapshot(),
    };
  }

  private restoreLiveState(prev: ReturnType<Band['snapshotLiveState']>) {
    const self = this as unknown as Record<string, unknown>;
    for (const k of BAND_SCALAR_KEYS) self[k] = prev.scalars[k];
    this.env = prev.env; this.spot = prev.spot; this.applied = prev.applied; this.heat = prev.heat;
    this.rememberedWeapons = prev.rememberedWeapons; this.lastCueAt = prev.lastCueAt;
    this.lastFighterCallAt = prev.lastFighterCallAt; this.synthwave.restore(prev.synthwave);
  }

  private resetOfflineState(t0: number) {
    this.clearCombatSession(false);
    this.nextTime = t0; this.step = 0; this.soloWeaponId = null; this.spot = []; this.heat = new Map();
    this.lastCueAt = {}; this.lastFighterCallAt = new Map(); this.lastHeavyPayoutAt = -Infinity;
    this.storyHeroMode = false; this.freePlayMode = false; this.slowMo = 1; this.muffleLocked = false;
    this.playingSong = getActiveAudioConfig().soundtrack.activeSong; this.pendingSong = null; this.synthwave.reset();
  }

  renderPassage(plan: { arrangement: string; bars: number }[], t0: number): number {
    const prev = this.snapshotLiveState();
    this.resetOfflineState(t0);
    try {
      for (const part of plan) {
        this.setArrangement(part.arrangement);
        if (!this.mood) this.mix = restingMix(part.arrangement);
        this.snapEnv(this.mix);
        this.bpm = this.targetBpm();
        for (let i = 0; i < part.bars * 16; i++) this.advance();
      }
      return this.nextTime;
    } finally { this.restoreLiveState(prev); }
  }

  renderScript(seconds: number, script: { at: number; mood?: FightMood; run?: (b: Band) => void }[], t0: number): number {
    const prev = this.snapshotLiveState(), queue = [...script].sort((x, y) => x.at - y.at);
    this.resetOfflineState(t0);
    this.applied = { filterHz: -1, level: -1, echo: -1 };
    this.setArrangement(queue.find(e => e.mood)?.mood?.arrangement ?? 'meadow');
    this.bpm = this.targetBpm();
    try {
      while (this.nextTime < t0 + seconds) {
        while (queue.length && queue[0].at <= this.nextTime - t0) {
          const e = queue.shift()!;
          this.clockOverride = this.nextTime - 0.012;
          if (e.mood) this.setMood(e.mood);
          e.run?.(this);
        }
        this.clockOverride = this.nextTime; this.advance();
      }
      return this.nextTime;
    } finally { this.restoreLiveState(prev); }
  }
}

// ─── The cue book ───────────────────────────────────────────────────────────

const chordVoicingDegree = (c: CueCtx, stepAboveRoot: number): number =>
  resolveSongChordDegree(c.pack, c.barAt, c.root, stepAboveRoot);
const tonicOrChord = (c: CueCtx, deg: number): number => chordVoicingDegree(c, deg);
const fq = (c: CueCtx, degree: number, octave: number) =>
  foldFreq(degreeToFreq(c.mode, c.key, degree, octave) * c.pitchMult, getActiveAudioConfig().buses.foldFreqHz);
const durS = (c: CueCtx, dur: number) => dur / Math.max(0.25, c.speedScale);
const dtS = (c: CueCtx, dt: number) => dt / Math.max(0.25, c.speedScale);

const noteC = (
  c: CueCtx, inst: InstrumentId, freq: number, dt: number, dur: number,
  opts: { vol?: number; pan?: number; space?: Space; slideTo?: number; tier?: SfxTier; lpHz?: number } = {}
) => note(adaptCueInstrument(inst, c.pack), freq, c.t + dtS(c, dt), durS(c, dur), {
  vol: (opts.vol ?? 1) * c.gainScale, pan: opts.pan, bus: SFX, tier: opts.tier ?? c.tier,
  space: c.spaceOverride ?? opts.space, slideTo: opts.slideTo, ...packTune(c.pack, opts.lpHz),
});

const noiseAt = (c: CueCtx, dtScaled: number, opts: { dur: number; vol: number; short?: boolean; filter: number; sweepTo?: number; attack?: number; space?: Space; pan?: number }) => {
  const maxHz = Math.round(c.pack.sfxPalette.matchLpHz * 1.4);
  chip.noise({
    at: c.t + dtScaled, dur: durS(c, opts.dur), vol: opts.vol * c.gainScale, short: opts.short,
    filter: Math.min(opts.filter, maxHz), sweepTo: opts.sweepTo !== undefined ? Math.min(opts.sweepTo, maxHz) : undefined,
    attack: opts.attack !== undefined ? durS(c, opts.attack) : undefined, pan: opts.pan, bus: SFX, tier: c.tier, space: c.spaceOverride ?? opts.space,
  });
};

const noiseC = (c: CueCtx, opts: { dt?: number; dur: number; vol: number; short?: boolean; filter: number; sweepTo?: number; attack?: number; space?: Space; pan?: number }) =>
  noiseAt(c, dtS(c, opts.dt ?? 0), opts);

const selectDominoIndices = (n: number, maxSteps = 5): number[] => {
  if (n <= maxSteps) return Array.from({ length: n }, (_, i) => i);
  const out: number[] = [];
  for (let k = 0; k < maxSteps; k++) {
    const idx = Math.round((k * (n - 1)) / (maxSteps - 1));
    if (out[out.length - 1] !== idx) out.push(idx);
  }
  return out;
};

const safeDelaySec = (pops: readonly number[], idx: number): number => {
  const ms = pops[idx];
  return Number.isFinite(ms) && ms > 0 ? ms / 1000 : 0;
};

const synthRiser = (c: CueCtx, dur: number, vol: number) => {
  const os = getActiveAudioConfig().drums.oneShots.riser;
  if (!os.enabled || os.gain <= 0) return;
  const g = vol * os.gain, cap = Math.round(c.pack.sfxPalette.matchLpHz * 1.4);
  chip.noise({ at: c.t, dur: dur + 0.04, vol: 0.45 * g, filter: Math.min(500, cap), sweepTo: Math.min(9000, cap), attack: dur, bus: SFX, space: 'sfxRoom', tier: c.tier });
  note(c.pack.sfxPalette.swellInst, fq(c, c.root, 2), c.t, dur, { vol: 0.48 * g, slideTo: fq(c, c.root + 7, 4), bus: SFX, space: 'sfxRoom', tier: c.tier, ...packTune(c.pack, c.pack.sfxPalette.matchLpHz) });
};

const duckM = (c: CueCtx, depth: number, release: number) => { if (c.duckMusicScale > 0) chip.duck(depth * c.duckMusicScale, c.t, release); };
const duckS = (c: CueCtx, depth: number, release: number) => { if (c.duckSfxScale > 0) chip.duckSfx(depth * c.duckSfxScale, c.t, release); };
const duckBoth = (c: CueCtx, mD: number, mR: number, sD: number, sR: number) => { duckM(c, mD, mR); duckS(c, sD, sR); };

const N = (c: CueCtx, inst: InstrumentId, degree: number, octave: number, dt = 0, dur = 0.3, vol = 1, pan?: number, space?: Space) =>
  note(adaptCueInstrument(inst, c.pack), fq(c, chordVoicingDegree(c, degree), octave), c.t + dt, durS(c, dur), {
    vol: vol * c.gainScale, pan, bus: SFX, tier: c.tier, space: c.spaceOverride ?? space, ...packTune(c.pack),
  });

const X = (c: CueCtx, inst: InstrumentId, degree: number, octave: number, semis: number, dt = 0, dur = 0.3, vol = 1, space?: Space) =>
  note(adaptCueInstrument(inst, c.pack), foldFreq(fq(c, c.root + degree, octave) * Math.pow(2, semis / 12), getActiveAudioConfig().buses.foldFreqHz), c.t + dt, durS(c, dur), {
    vol: vol * c.gainScale, bus: SFX, tier: c.tier, space: c.spaceOverride ?? space, ...packTune(c.pack),
  });

const D = (c: CueCtx, id: DrumId, dt = 0, vol = 1, pan?: number, space?: Space) => {
  if (c.pack.sfxPalette.matchLpHz <= 3000) {
    if (id === 'shaker' || id === 'tamb') {
      noiseAt(c, dt, { dur: id === 'tamb' ? 0.085 : 0.055, vol: vol * (id === 'tamb' ? 0.42 : 0.34), short: false, filter: Math.round(c.pack.sfxPalette.matchLpHz * 1.12), attack: 0.008, pan, space: space ?? 'sfxRoom' });
      return;
    }
    if (id === 'crackle') {
      const cap = Math.round(c.pack.sfxPalette.matchLpHz * 1.2);
      for (let i = 0; i < 3; i++) noiseAt(c, dt + dtS(c, i * 0.028), { dur: 0.022, vol: vol * 0.38, short: true, filter: Math.min(cap, 1800 + i * 700), pan, space: space ?? 'sfxRoom' });
      return;
    }
  }
  drum(id, c.t + dt, vol * c.gainScale, SFX, pan, false, c.tier, c.spaceOverride ?? space);
};

const impact = (c: CueCtx, crackVol: number, punchVol: number, durMs: number) => {
  D(c, 'impactCrack', 0, crackVol, undefined, 'dry');
  impactPunch(c.t, punchVol * c.gainScale, { durMs, bus: SFX, tier: c.tier });
};
const chord = (c: CueCtx, inst: InstrumentId, degs: readonly number[], oct: number, dt: number, dur: number, vol: number, space?: Space) => {
  for (const d of degs) N(c, inst, d, oct, dt, dur, vol, undefined, space);
};
const runUp = (c: CueCtx, inst: InstrumentId, degrees: number[], octave: number, gap = 1, dur = 0.3, vol = 1, space?: Space) =>
  degrees.forEach((d, i) => N(c, inst, d, octave, i * c.g * gap, dur, vol, i % 2 ? 0.4 : -0.4, space));
const tonicRun = (c: CueCtx, inst: InstrumentId, degs: readonly number[], oct: number, dt0: number, step: number, dur: number, vol: number, space: Space, panAmp = 0) =>
  degs.forEach((d, i) => noteC(c, inst, fq(c, tonicOrChord(c, d), oct), dt0 + i * step, dur, { vol, space, pan: panAmp ? (i % 2 ? panAmp : -panAmp) : undefined }));
const whoosh = (c: CueCtx, up: boolean, dur = 0.25, vol = 0.5, space: Space = 'sfxRoom') =>
  noiseC(c, { dur, vol, filter: up ? 600 : 5000, sweepTo: up ? 5000 : 500, space });
const rung = (c: CueCtx, r: number, octave: number, dt = 0, dur = 0.22, vol = 0.6, pan?: number) => {
  const deg = chordConsonantLadderDegree(c.pack, c.barAt, c.root, r);
  note(c.pack.sfxPalette.sparkleInst, fq(c, deg, Math.min(octave, c.pack.sfxPalette.chimeOctave + 1)), c.t + dt, durS(c, dur), {
    vol: vol * c.gainScale, pan, bus: SFX, tier: c.tier, space: c.spaceOverride ?? 'sfxRoom', ...packTune(c.pack),
  });
};
const foe = (c: CueCtx, vol = 0.85) => { X(c, 'brassStab', 0, 2, 6, 0, c.g * 3, vol); N(c, 'brassStab', 0, 2, c.g * 4, c.g * 5, vol); };
const bigHit = (c: CueCtx) => {
  impact(c, 1, 0.95, 52); subDrop(c.t, 0.8 * c.gainScale, SFX, c.tier); D(c, 'crash', 0, 0.55);
  chord(c, 'brassStab', [0, 4, 7], 3, 0, c.g * 5, 0.9); duckBoth(c, 0.5, 0.65, 0.37, 0.45);
};

const CUES: Record<CueName, (c: CueCtx) => void> = {
  // Hearts
  heal: c => runUp(c, 'harp', [0, 2, 4, 7, 9], 4, 1, 0.5, 0.8),
  hurt: c => { impact(c, 0.9, 0.95, 54); D(c, 'thud'); N(c, 'brassStab', 0, 2, 0, 0.28, 1); X(c, 'brassStab', 0, 2, 1, 0, 0.28, 1); duckBoth(c, 0.6, 0.9, 0.65, 0.65); },
  mistake: c => { N(c, 'clav', 0, 3, 0, 0.14, 0.95, undefined, 'dry'); X(c, 'clav', 0, 3, 1, 0, 0.14, 0.95, 'dry'); D(c, 'rim', 0, 0.85, undefined, 'dry'); duckBoth(c, 0.3, 0.4, 0.37, 0.28); },
  phew: c => { N(c, 'whistle', 4, 5, 0, c.g * 2, 0.65); N(c, 'whistle', 2, 5, c.g * 2, c.g * 3, 0.65); },
  nineLives: c => { noteC(c, 'theremin', fq(c, c.root, 4), 0, 0.35, { vol: 0.85, slideTo: fq(c, c.root + 7, 4) }); runUp(c, 'harp', [0, 2, 4, 7, 9, 11], 4, 1, 0.45, 0.72); },
  shield: c => { D(c, 'thud', 0, 0.6); N(c, 'steel', 4, 5, 0, 0.32, 0.82); },

  // Money
  coins: c => { for (let i = 0, n = Math.max(1, Math.min(6, Math.ceil(c.amount / 2))); i < n; i++) rung(c, c.slot + i, 6, i * c.g, 0.18, 0.58, i % 2 ? 0.5 : -0.5); },
  overkill: c => { for (let i = 0; i < 6; i++) rung(c, i, 6, i * c.g * 0.5, 0.18, 0.58, i % 2 ? 0.6 : -0.6); CUES.register({ ...c, t: c.t + c.g * 3 }); },
  register: c => {
    const lift = Math.max(0, Math.min(4, Math.round(c.amount) - 1));
    const [d0, d1] = ([[4, 7], [7, 9], [9, 11], [11, 14], [14, 16]] as const)[lift];
    D(c, 'tick', 0, 0.85);
    D(c, 'anvil', c.g, 0.45);
    N(c, 'bell', d0, 6, c.g, 0.36, 0.75);
    N(c, 'bell', d1, 6, c.g * 2, 0.55, 0.78);
  },
  coinRoll: c => {
    const n = Math.max(4, Math.min(14, c.amount));
    for (let i = 0; i < n; i++) {
      const step = Math.floor((i / n) * 14), tOff = dtS(c, i * 0.045);
      rung(c, step, 6, tOff, 0.11, 0.54, i % 2 ? 0.45 : -0.45);
      if (i % 2 === 0) {
        noteC(c, 'bell', fq(c, chordConsonantLadderDegree(c.pack, c.barAt, c.root, step + 2), Math.min(6, c.pack.sfxPalette.chimeOctave + 1)), i * 0.045 + 0.008, 0.08, { vol: 0.32, pan: i % 4 ? 0.3 : -0.3, space: 'sfxRoom' });
      }
    }
    const end = dtS(c, n * 0.045);
    D(c, 'tick', end, 0.85); D(c, 'thud', end, 0.48);
    N(c, 'bell', 4, 6, end, 0.35, 0.78, -0.25); N(c, 'bell', 7, 6, end + dtS(c, 0.055), 0.65, 0.9, 0.25); N(c, 'bell', 11, 6, end + dtS(c, 0.09), 0.55, 0.58);
  },
  fetch: c => { N(c, 'pizz', 4, 4, 0, 0.14, 0.78); N(c, 'pizz', 7, 4, c.g * 2, 0.14, 0.78); rung(c, 4, 6, c.g * 3, 0.18, 0.58); },

  // Growing
  levelUp: c => {
    tonicRun(c, 'brass', [0, 2, 4, 7], 4, 0, c.g * 2 * c.speedScale, c.g * 2.2 * c.speedScale, 0.95, 'sfxRoom');
    tonicRun(c, 'bell', [0, 2, 4, 7], 5, 0, c.g * 2 * c.speedScale, 0.42, 0.68, 'sfxRoom');
    for (const d of [7, 9, 11]) noteC(c, 'brass', fq(c, tonicOrChord(c, d), 4), c.g * 8 * c.speedScale, c.g * 9 * c.speedScale, { vol: 0.9, space: 'sfxRoom' });
    D(c, 'crash', c.g * 8, 0.65, undefined, 'sfxRoom'); duckBoth(c, 0.45, 0.7, 0.37, 0.55);
  },
  weaponGet: c => { runUp(c, 'celesta', [0, 2, 4, 7], 5, 1, 0.34, 0.78); D(c, 'tamb', c.g * 4, 0.68); },
  reelStop: c => { D(c, 'woodblockLo', 0, 0.85, undefined, 'dry'); N(c, 'marimba', [0, 2, 4][Math.max(0, Math.round(c.amount || c.slot)) % 3], 4, 0, 0.18, 0.72, undefined, 'dry'); },
  reelSpin: c => {
    for (let i = 0; i < 10; i++) D(c, i % 2 ? 'woodblock' : 'woodblockLo', dtS(c, i * 0.048), 0.32 + i * 0.025, undefined, 'dry');
    [0, 2, 4].forEach((d, i) => N(c, 'marimba', d, 4, dtS(c, 0.5 + i * 0.11), 0.2, 0.78, undefined, 'dry'));
  },
  starSwoosh: c => {
    const step = Math.max(1, Math.min(3, Math.round(c.amount) || 1)), baseHz = 440 + (step - 1) * 140, startDeg = [0, 2, 4][step - 1];
    noiseC(c, { dur: 0.19, vol: 0.34 + step * 0.05, filter: baseHz, sweepTo: baseHz * 6.5, attack: 0.09, space: 'sfxRoom' });
    noteC(c, 'whistle', fq(c, tonicOrChord(c, startDeg), 5), 0, 0.16, { vol: 0.28, space: 'sfxRoom', slideTo: fq(c, tonicOrChord(c, startDeg + 4), 5) });
  },
  star: c => {
    const top = Math.max(1, Math.min(3, Math.round(c.amount) || 1)), deg = [0, 2, 4][top - 1], sp: Space = top >= 3 ? 'hall' : 'sfxRoom';
    D(c, 'impactCrack', 0, 0.75 + (top - 1) * 0.12, undefined, 'dry'); D(c, 'taiko', 0, 0.75 + (top - 1) * 0.12);
    D(c, 'thud', 0, 0.65 + (top - 1) * 0.16); D(c, 'woodblock', 0, 0.68);
    N(c, 'bell', deg, 6, 0, top >= 3 ? 1.0 : 0.65, 0.95, undefined, sp); N(c, 'glock', deg, 6, dtS(c, 0.014), 0.42, 0.8, undefined, sp); N(c, 'brassStab', deg, 4, 0, 0.34, 0.88, undefined, sp);
    duckBoth(c, 0.35, 0.55, 0.37, 0.45);
    if (top === 1) runUp(c, 'celesta', [0, 4], 6, 0.7, 0.28, 0.52);
    else if (top === 2) { runUp(c, 'celesta', [2, 4, 7], 6, 0.65, 0.32, 0.62); D(c, 'tamb', dtS(c, 0.02), 0.48); }
    else {
      subDrop(c.t, 0.9 * c.gainScale, SFX, c.tier); D(c, 'crash', 0, 0.78, undefined, 'hall'); D(c, 'timpani', dtS(c, 0.01), 0.9, undefined, 'hall');
      N(c, 'bell', 7, 6, dtS(c, 0.02), 1.15, 1.0, undefined, 'hall');
      chord(c, 'brass', [0, 2, 4, 7], 4, 0, 0.85, 0.82, 'hall'); chord(c, 'strings', [0, 2, 4, 7], 4, dtS(c, 0.02), 1.4, 1.0, 'hall'); chord(c, 'choir', [0, 2, 4, 7], 4, dtS(c, 0.05), 1.3, 0.68, 'hall');
      tonicRun(c, 'harp', [0, 2, 4, 7, 9, 11], 5, 0.03, 0.038, 0.62, 0.72, 'hall', 0.55);
    }
  },
  rankSeal: c => { D(c, 'impactCrack', 0, 0.72, undefined, 'dry'); D(c, 'woodblockLo', 0, 0.85, undefined, 'dry'); D(c, 'thud', 0, 0.7, undefined, 'dry'); N(c, 'bell', 7, 5, dtS(c, 0.01), 0.55, 0.75); duckS(c, 0.37, 0.3); },

  // The foe
  foeDefeated: c => {
    impact(c, 1, 1, 56); D(c, 'crash', 0, 0.9); D(c, 'timpani', 0, 1); whoosh(c, false, 0.5, 0.55);
    const beat = c.g * 8;
    for (const d of [4, 6, 8]) noteC(c, 'brassStab', fq(c, tonicOrChord(c, d), 3), 0, beat * 0.45 * c.speedScale, { vol: 0.95, space: 'sfxRoom' });
    for (const d of [0, 2, 4, 7]) noteC(c, 'brass', fq(c, tonicOrChord(c, d), 3), beat * 0.5 * c.speedScale, beat * 1.2 * c.speedScale, { vol: 0.95, space: 'sfxRoom' });
    duckBoth(c, 0.6, 0.9, 0.65, 0.7);
  },
  wave: c => { D(c, 'taiko', 0, 1); D(c, 'taiko', c.g * 4, 0.8); D(c, 'taiko', c.g * 6, 1); N(c, 'horn', 4, 3, 0, c.g * 4, 0.95); N(c, 'horn', 7, 3, c.g * 4, c.g * 8, 0.95); },
  foeRegen: c => { N(c, 'horn', 0, 2, 0, c.g * 3, 0.85); N(c, 'horn', 2, 2, c.g * 3, c.g * 4, 0.85); },
  foeMove: c => foe(c),
  foeDud: c => { foe(c, 0.8); D(c, 'thud', c.g * 4, 0.75); },
  foeHide: c => { foe(c, 0.8); whoosh(c, false, 0.28, 0.38); },
  foeFuse: c => {
    foe(c, 0.78);
    noiseC(c, { dt: 0, dur: 0.12, vol: 0.34, short: true, filter: 2200, sweepTo: 4200, space: 'dry' });
    N(c, 'bell', 7, 5, 0, 0.16, 0.72, -0.2, 'sfxRoom');
    N(c, 'bell', 4, 5, c.g * 1.5, 0.2, 0.76, 0.2, 'sfxRoom');
    for (let i = 0; i < 4; i++) D(c, i % 2 === 0 ? 'woodblock' : 'tick', i * c.g * (0.95 - i * 0.1), 0.85, undefined, 'dry');
  },
  foeShuffle: c => { foe(c, 0.8); whoosh(c, true, 0.28, 0.45); for (let i = 0; i < 4; i++) D(c, 'shaker', i * c.g, 0.72); },
  foeSteal: c => { foe(c, 0.8); runUp(c, 'toy', [7, 5, 4, 2], 5, 1, 0.12, 0.8); for (let i = 0; i < 4; i++) D(c, 'woodblock', i * c.g, 0.55); },
  foeGrowl: c => { X(c, 'brassStab', 0, 1, 6, 0, c.g * 10, 0.9); X(c, 'brassStab', 0, 2, 0, 0, c.g * 10, 0.55); },
  toll: c => { noteC(c, 'bell', fq(c, c.root, 3), 0, 1.1, { vol: 1.0, space: 'sfxRoom' }); noteC(c, 'bell', fq(c, c.root, 2), 0, 1.1, { vol: 0.9, space: 'sfxRoom' }); },

  // Fighters
  hotStreak: c => { runUp(c, 'brassStab', [0, 2, 4], 4, 2, c.g * 2.6, 0.9); for (let i = 0; i < 5; i++) D(c, 'shaker', i * c.g, 0.5 + i * 0.08); },
  bigHit,
  grudge: c => N(c, 'saw', 0, 2, 0, 0.26, 0.78, undefined, 'sfxRoom'),
  patience: c => [0, 2, 4].forEach((d, i) => N(c, 'celesta', d, 5, i * c.g * 0.5, 0.5, 0.65)),
  freeze: c => { runUp(c, 'celesta', [9, 7, 4, 2, 0], 6, 1, 0.42, 0.75); noiseC(c, { dur: 0.45, vol: 0.22, short: true, filter: 9000, sweepTo: 3000, space: 'sfxRoom' }); },
  redeal: c => { whoosh(c, true, 0.28, 0.45); runUp(c, 'marimba', [0, 2, 4, 7, 9, 11, 14], 4, 0.5, 0.14, 0.8); },
  scoop: c => { noteC(c, 'sub', fq(c, c.root + 7, 3), 0, 0.18, { vol: 0.85, slideTo: fq(c, c.root, 3) }); N(c, 'marimba', 7, 4, c.g * 3, 0.18, 0.85); },
  twinkle: c => N(c, 'celesta', 7, 6, 0, 0.22, 0.5, undefined, 'dry'),

  // Weapons
  fire: c => {
    const pops = c.popDelaysMs;
    if (pops && pops.length >= 2) {
      const n = pops.length;
      const steps = selectDominoIndices(n, 5);
      const panFor = (idx: number): number => {
        const s = c.popSlots?.[idx];
        return s !== undefined ? ((s % 3) - 1) * 0.44 : (idx % 2 ? 0.36 : -0.36);
      };
      const FIRE_LICK_DEGREES = [0, 2, 4, 7, 9, 11, 14] as const;
      // Card 0: crisp flint strike + warm rising flame ignition whoosh (all filters <= 2200 Hz)
      D(c, 'crackle', 0, 0.82, panFor(0), 'dry');
      noiseC(c, { dt: 0, dur: 0.13, vol: 0.42, filter: 420, sweepTo: 1750, pan: panFor(0), space: 'dry' });
      N(c, 'banjo', FIRE_LICK_DEGREES[0], 5, 0, 0.11, 0.46, panFor(0));
      // Sampled domino licks (<= 5 total steps so large wildfires stay voice-budgeted <= 16 voices)
      for (let k = 1; k < steps.length; k++) {
        const idx = steps[k];
        const sec = safeDelaySec(pops, idx);
        const dt = dtS(c, sec);
        const pan = panFor(idx);
        const isLast = k === steps.length - 1;
        const frac = k / (steps.length - 1);
        noiseC(c, {
          dt: sec,
          dur: isLast ? 0.24 : 0.085,
          vol: isLast ? 0.5 : 0.32 + frac * 0.12,
          filter: Math.round(520 + frac * 480),
          sweepTo: isLast ? 280 : Math.round(1500 + frac * 620),
          pan,
          space: isLast ? 'sfxRoom' : 'dry',
        });
        N(c, 'banjo', FIRE_LICK_DEGREES[k % FIRE_LICK_DEGREES.length], 5, dt, isLast ? 0.16 : 0.1, isLast ? 0.56 : 0.36 + frac * 0.16, pan);
      }
      // Finale wildfire roar bloom: warm fifth horn glow + soft ducking
      const lastDt = dtS(c, safeDelaySec(pops, n - 1));
      N(c, 'horn', 0, 3, lastDt, 0.22, 0.58, undefined, 'sfxRoom');
      N(c, 'horn', 4, 3, lastDt + dtS(c, 0.012), 0.2, 0.48, undefined, 'sfxRoom');
      duckBoth(c, 0.28, 0.34, 0.32, 0.28);
      return;
    }
    D(c, 'crackle', 0, 0.85, undefined, 'dry');
    noiseC(c, { dt: 0, dur: 0.14, vol: 0.38, filter: 450, sweepTo: 1680, space: 'sfxRoom' });
    N(c, 'banjo', 4, 5, 0, 0.13, 0.56);
  },
  hint: c => { N(c, 'celesta', 4, 5, 0, 0.25, 0.8); N(c, 'celesta', 7, 5, c.g * 2, 0.36, 0.82); },
  timeGain: c => { runUp(c, 'toy', [0, 2, 4, 7], 5, 1, 0.12, 0.8); D(c, 'woodblockLo', 0, 0.7); D(c, 'woodblock', c.g * 2, 0.7); },
  ding: c => rung(c, c.slot, 6, 0, 0.22, 0.55),
  blast: c => {
    const pops = c.popDelaysMs;
    if (pops && pops.length >= 2) {
      const n = pops.length;
      const steps = selectDominoIndices(n, 5);
      const panFor = (idx: number): number => {
        const s = c.popSlots?.[idx];
        return s !== undefined ? ((s % 3) - 1) * 0.42 : (idx % 2 ? 0.35 : -0.35);
      };
      // Card 0 sub-bass ignition punch + deep domino sub/rumble chain + finale sub-drop boom (<= 14 voices even unbaked)
      D(c, 'timpani', 0, 0.9, panFor(0), 'sfxRoom');
      N(c, 'sub', 0, 2, 0, 0.34, 0.95, undefined, 'dry');
      for (let k = 1; k < steps.length - 1; k++) {
        const idx = steps[k];
        const sec = safeDelaySec(pops, idx);
        const dt = dtS(c, sec);
        const pan = panFor(idx);
        const frac = k / (steps.length - 1);
        N(c, 'sub', 0, 2, dt, 0.16, 0.72 + frac * 0.18, pan, 'dry');
        noiseC(c, {
          dt: sec,
          dur: 0.095,
          vol: 0.44 + frac * 0.14,
          filter: 560 + Math.round(frac * 320),
          sweepTo: 95,
          pan,
          space: 'dry',
        });
      }
      const lastIdx = n - 1;
      const lastSec = safeDelaySec(pops, lastIdx);
      const lastDt = dtS(c, lastSec);
      const lastPan = panFor(lastIdx);
      D(c, 'impactCrack', lastDt, 0.82, lastPan, 'dry');
      subDrop(c.t + lastDt, 0.96, SFX, c.tier);
      noiseC(c, { dt: lastSec, dur: 0.28, vol: 0.64, filter: 1050, sweepTo: 85, pan: lastPan, space: 'sfxRoom' });
      N(c, 'brassStab', 0, 2, lastDt + dtS(c, 0.01), 0.24, 0.88, undefined, 'sfxRoom');
      duckBoth(c, 0.35, 0.42, 0.37, 0.32);
      return;
    }
    impact(c, 1, 0.95, 55);
    subDrop(c.t, 0.88, SFX, c.tier);
    N(c, 'sub', 0, 2, 0, 0.36, 0.92, undefined, 'dry');
    N(c, 'brassStab', 0, 2, dtS(c, 0.014), 0.24, 0.92, undefined, 'sfxRoom');
    noiseC(c, { dt: 0.014, dur: 0.34, vol: 0.72, filter: 840, sweepTo: 85, space: 'sfxRoom' });
    duckBoth(c, 0.35, 0.4, 0.37, 0.32);
  },
  laser: c => { noteC(c, 'saw', fq(c, c.root + 7, 5), 0, 0.22, { vol: 0.85, space: 'sfxRoom', slideTo: fq(c, c.root, 3) }); noiseC(c, { dur: 0.1, vol: 0.2, short: true, filter: 7000, space: 'dry' }); },
  ricochet: c => [7, 4, 9].forEach((d, i) => N(c, 'steel', d, 5, i * c.g, 0.22, 0.78, [-0.7, 0.7, -0.3][i])),
  doubled: c => { N(c, 'bell', 4, 5, 0, 0.24, 0.78); N(c, 'bell', 4, 6, c.g, 0.42, 0.82); },
  armed: c => N(c, 'clav', 4, 4, 0, 0.08, 0.5, undefined, 'dry'),
  charged: c => { runUp(c, 'saw', [0, 4, 7], 4, 1, 0.18, 0.85, 'sfxRoom'); noiseC(c, { dur: 0.26, vol: 0.2, short: true, filter: 4000, sweepTo: 9000, space: 'sfxRoom' }); },
  warDrum: c => { D(c, 'taiko', 0, 0.9); D(c, 'taiko', c.g * 2, 0.72); D(c, 'taiko', c.g * 3, 0.9); N(c, 'horn', 0, 3, 0, c.g * 3, 0.8); N(c, 'horn', 4, 3, c.g * 3, c.g * 5, 0.8); },
  clarity: c => { runUp(c, 'bell', [9, 7, 4], 5, 2, 0.45, 0.72); whoosh(c, true, 0.28, 0.28); },
  clarityEnd: c => runUp(c, 'bell', [4, 2], 5, 2, 0.32, 0.48),
  pinata: c => { for (let i = 0; i < 3; i++) D(c, 'shaker', i * c.g, 0.78); N(c, 'toy', 4, 5, c.g * 3, 0.18, 0.8); },
  pinataBreak: c => { D(c, 'impactCrack', 0, 0.85, undefined, 'dry'); noiseC(c, { dur: 0.08, vol: 0.72, filter: 2500, space: 'sfxRoom' }); for (let i = 0; i < 4; i++) rung(c, i, 6, (i + 1) * c.g * 0.65, 0.18, 0.62, i % 2 ? 0.6 : -0.6); },
  link: c => { N(c, 'pizz', 0, 5, 0, 0.14, 0.78); N(c, 'pizz', 4, 5, c.g, 0.14, 0.78); },
  linkBurst: c => {
    D(c, 'chain', 0, 0.72);
    N(c, 'pizz', 4, 5, 0, 0.14, 0.8);
    N(c, 'steel', 7, 5, c.g, 0.22, 0.78);
    if (c.amount >= 2) N(c, 'steel', 9, 5, c.g * 2, 0.24, 0.72);
  },
  linksSnapped: c => {
    D(c, 'impactCrack', 0, 0.84, undefined, 'dry');
    D(c, 'chain', 0, 0.86);
    N(c, 'sub', 0, 2, 0, 0.24, 0.75, undefined, 'dry');
    N(c, 'clav', 7, 5, 0, 0.12, 0.74);
    N(c, 'bell', 4, 5, c.g, 0.26, 0.78);
    N(c, 'bell', 0, 5, c.g * 2, 0.3, 0.76);
  },
  purity: c => { for (let i = 0, n = Math.max(2, Math.min(4, Math.round(c.amount) || 2)); i < n; i++) N(c, 'organ', i * 2, 4, i * c.g, 0.34, 0.78); },
  rainbow: c => {
    for (let i = 0; i < 8; i++) noteC(c, 'glock', fq(c, chordConsonantLadderDegree(c.pack, c.barAt, c.root, i), c.pack.sfxPalette.chimeOctave), i * c.g * 0.5 * c.speedScale, 0.26, { vol: 0.65, space: 'sfxRoom', pan: -0.7 + (i / 7) * 1.4 });
    noiseC(c, { dur: 0.42, vol: 0.22, short: true, filter: 5000, sweepTo: 10000, space: 'sfxRoom' });
    chord(c, 'strings', [0, 2, 4, 7], 4, c.g * 5, c.g * 8, 0.7);
  },
  boonGain: c => {
    const oct = Math.min(5, c.pack.sfxPalette.chimeOctave + 1);
    noteC(c, 'bell', fq(c, chordVoicingDegree(c, 4), oct), 0, 0.42, { vol: 0.75, space: 'sfxRoom' });
    noteC(c, 'bell', fq(c, chordVoicingDegree(c, 7), oct), c.g * 3 * c.speedScale, 0.65, { vol: 0.82, space: 'sfxRoom' });
    noteC(c, 'celesta', fq(c, chordVoicingDegree(c, 9), oct), c.g * 4 * c.speedScale, 0.34, { vol: 0.56, space: 'sfxRoom' });
    noteC(c, 'sub', fq(c, c.root, 2), 0, 0.36, { vol: 0.68, space: 'dry' });
  },
  catalyst: c => CUES.boonGain(c),

  // Evolution telemetry & board traps
  evoAlmost: c => {
    N(c, 'celesta', 4, 5, 0, 0.16, 0.84, -0.35, 'sfxRoom'); N(c, 'glass', 7, 5, 0, 0.14, 0.46, 0.25, 'sfxRoom');
    N(c, 'celesta', 9, 5, c.g * 1.5, 0.26, 0.92, 0.35, 'sfxRoom'); N(c, 'bell', 7, 6, c.g * 1.5, 0.3, 0.64, -0.2, 'sfxRoom');
    duckBoth(c, 0.22, 0.24, 0.28, 0.22);
  },
  evoProgress: c => {
    const semis = c.amount > 0 && c.amount <= 1 ? Math.round(c.amount * 10) : Math.max(0, Math.min(10, Math.round(c.amount)));
    D(c, 'woodblock', 0, 0.24, undefined, 'dry');
    const f1 = fq(c, chordConsonantLadderDegree(c.pack, c.barAt, c.root, semis), c.pack.sfxPalette.tapOctave);
    const f2 = fq(c, chordConsonantLadderDegree(c.pack, c.barAt, c.root, semis + 2), c.pack.sfxPalette.chimeOctave);
    noteC(c, 'kalimba', f1, 0, 0.09, { vol: 0.44, space: 'dry' }); noteC(c, 'celesta', f2, 0.012, 0.11, { vol: 0.34, space: 'dry' });
  },
  evoCharge: c => { runUp(c, 'celesta', [2, 4, 7], 5, 0.8, 0.22, 0.68, 'sfxRoom'); N(c, 'harp', 7, 5, c.g * 1.5, 0.28, 0.52, undefined, 'sfxRoom'); },
  evoEnd: c => { noteC(c, 'vibes', fq(c, chordVoicingDegree(c, 4), 5), 0, 0.22, { vol: 0.48, space: 'dry' }); noteC(c, 'vibes', fq(c, chordVoicingDegree(c, 0), 5), c.g * 2.5 * c.speedScale, 0.36, { vol: 0.4, space: 'dry' }); },
  trapSet: c => {
    // Crisp spider-web twang: taut downward pitch-bend pluck + dissonant string snap
    noteC(c, 'pizz', fq(c, c.root + 2, 4), 0, 0.16, { vol: 0.85, slideTo: fq(c, c.root, 3), space: 'dry' });
    X(c, 'pizz', 4, 4, 1, c.g * 0.8, 0.14, 0.78, 'dry');
    D(c, 'rim', 0, 0.58, undefined, 'dry');
    D(c, 'tick', c.g * 1.2, 0.72, undefined, 'dry');
  },
  trapDefused: c => {
    // Heroic Uno-Reverse counter fanfare: snap impact + anvil ring + rising triumph triad + bright bell flourish
    impact(c, 0.78, 0.82, 42);
    D(c, 'anvil', 0, 0.65, undefined, 'sfxRoom');
    runUp(c, 'brassStab', [0, 4, 7], 4, 0.85, 0.26, 0.82, 'sfxRoom');
    N(c, 'bell', 7, 5, c.g * 1.5, 0.38, 0.88, -0.25, 'sfxRoom');
    N(c, 'celesta', 11, 5, c.g * 2.5, 0.44, 0.85, 0.25, 'sfxRoom');
    duckBoth(c, 0.28, 0.32, 0.3, 0.24);
  },
  trapSprung: c => {
    impact(c, 0.92, 0.92, 50);
    D(c, 'snare', 0, 0.92);
    D(c, 'thud', 0, 0.88, undefined, 'dry');
    X(c, 'brassStab', 0, 2, 1, 0, 0.28, 0.94);
    N(c, 'brassStab', 0, 2, 0, 0.28, 0.92);
    duckBoth(c, 0.45, 0.55, 0.5, 0.45);
  },
  burn: c => { whoosh(c, true, 0.42, 0.55); D(c, 'crackle', dtS(c, 0.1), 0.82); chord(c, 'choir', [0, 2, 4], 4, 0, c.g * 8, 0.72); },
  streakLost: c => { noteC(c, 'vibes', fq(c, chordVoicingDegree(c, 2), 4), 0, 0.28, { vol: 0.42, space: 'sfxRoom' }); noteC(c, 'vibes', fq(c, tonicOrChord(c, 0), 4), c.g * 3 * c.speedScale, 0.5, { vol: 0.36, space: 'sfxRoom' }); },
  sour: c => { X(c, 'pizz', 2, 4, -1, 0, 0.16, 0.8); N(c, 'pizz', 0, 4, c.g * 2, 0.2, 0.8); D(c, 'rim', 0, 0.48); },

  // Set-Parrying
  parryWarn: c => { D(c, 'rim', 0, 0.82, undefined, 'dry'); N(c, 'steel', 7, 5, 0, 0.16, 0.82); N(c, 'bell', 7, 6, c.g, 0.22, 0.68); duckBoth(c, 0.3, 0.25, 0.65, 0.25); },
  parry: c => { impact(c, 0.9, 0.82, 44); D(c, 'anvil', 0, 0.9); N(c, 'steel', 4, 5, 0, 0.22, 0.92); N(c, 'bell', 7, 5, c.g, 0.38, 0.9); duckBoth(c, 0.35, 0.3, 0.37, 0.28); },
  perfectParry: c => { impact(c, 1, 0.95, 50); D(c, 'anvil', 0, 1); D(c, 'crash', 0, 0.72); N(c, 'bell', 7, 6, 0, 0.65, 1); N(c, 'bell', 11, 6, c.g, 0.58, 0.9); chord(c, 'brassStab', [0, 4, 7], 4, c.g * 1.5, 0.38, 0.95); duckBoth(c, 0.55, 0.45, 0.65, 0.4); },
  foeStrike: c => { impact(c, 0.95, 1, 56); D(c, 'timpani', 0, 0.95); D(c, 'thud', c.g, 0.95); X(c, 'brassStab', 0, 2, 1, 0, 0.28, 1); N(c, 'brassStab', 0, 2, 0, 0.28, 0.95); duckBoth(c, 0.55, 0.6, 0.65, 0.5); },

  // Multiplier Ignition & Kill-Cam
  multStep: c => {
    const step = Math.min(12, Math.max(0, Math.round(c.amount || c.slot))), hot = step >= 4;
    noteC(c, hot ? 'bell' : 'celesta', fq(c, chordConsonantLadderDegree(c.pack, c.barAt, c.root, step), Math.min(hot ? 6 : 5, c.pack.sfxPalette.chimeOctave + (hot ? 1 : 0))), 0, 0.18, { vol: 0.68, space: 'sfxRoom' });
    D(c, hot ? 'tick' : 'woodblock', 0, 0.36, undefined, 'dry');
  },
  multSlam: c => {
    const tier = Math.max(0, Math.min(3, Math.round(c.amount)));
    if (!c.suppressSlamSub) D(c, 'impactCrack', 0, 0.75 + tier * 0.08, undefined, 'dry');
    D(c, tier >= 2 ? 'timpani' : 'kick', 0, 0.8 + tier * 0.05);
    if (tier >= 2 && !c.suppressSlamSub) subDrop(c.t, 0.8 * c.gainScale, SFX, c.tier);
    if (tier >= 2) chord(c, 'brassStab', [0, 4, 7], 4, 0, 0.34, c.suppressSlamSub ? 0.55 : 0.85);
    if (tier >= 3) { if (!c.suppressSlamSub) D(c, 'crash', 0, 0.65); runUp(c, 'bell', [4, 7, 9, 11], 6, 0.5, 0.36, 0.8); }
    else N(c, 'bell', 7, 5, 0, 0.3, 0.8);
    if (tier >= 1 && !c.suppressSlamSub) duckM(c, 0.3, 0.35);
  },
  killCamRiser: c => { for (let i = 0; i < 6; i++) D(c, 'timpani', dtS(c, i * 0.048), 0.45 + i * 0.09); synthRiser(c, durS(c, 0.32), 0.55 * c.gainScale); duckBoth(c, 0.55, 0.38, 0.65, 0.38); },
  killCamShatter: c => {
    if (!c.suppressKoDup) D(c, 'impactCrack', 0, 1, undefined, 'dry');
    D(c, 'crash', 0, 1, undefined, 'hall'); D(c, 'anvil', 0, 0.85, undefined, 'sfxRoom');
    if (!c.suppressKoSub) subDrop(c.t, 1 * c.gainScale, SFX, c.tier);
    runUp(c, 'glock', [0, 2, 4, 7, 9, 11, 14], 5, 0.5, 0.38, 0.88, 'sfxRoom'); duckBoth(c, 0.65, 0.75, 0.65, 0.65);
  },
  slowMoDefeat: c => {
    const emphasis = Math.max(0, Math.min(2, Math.round(c.amount)));
    if (!c.suppressKoDup) D(c, 'impactCrack', 0, 1, undefined, 'dry');
    chip.play(
      { osc: 'sine', partials: [[2, 0.3], [3, 0.14]], lp: { hz: 520 }, a: 0.002, d: durS(c, 0.95), s: 0, r: 0.08, vol: 0.95 },
      { freq: 122, slideTo: 26, at: c.t, dur: durS(c, 0.95), vol: c.gainScale, bus: SFX, tier: c.tier, space: c.spaceOverride ?? 'dry', ...packTune(c.pack, 520) }
    );
    D(c, 'taiko', 0, 1.0, undefined, 'hall');
    if (!c.suppressKoDup) D(c, 'timpani', dtS(c, 0.015), 0.9, undefined, 'hall');
    if (emphasis >= 1) D(c, 'anvil', 0, emphasis >= 2 ? 0.95 : 0.72, undefined, 'hall');
    noiseC(c, { dur: 0.72, vol: 0.52, filter: 5600, sweepTo: 180, space: 'hall' });
    const bellF = fq(c, tonicOrChord(c, 7), 5), hornF = fq(c, tonicOrChord(c, 0), 3), glassF = fq(c, tonicOrChord(c, 4), 6);
    noteC(c, 'bell', bellF, 0, 0.68, { vol: 0.92, space: 'hall', slideTo: bellF * 0.84 });
    noteC(c, 'horn', hornF, 0.01, 0.75, { vol: 0.88, space: 'hall', slideTo: hornF * 0.84 });
    noteC(c, 'glass', glassF, 0.02, 0.82, { vol: 0.65, space: 'hall', slideTo: glassF * 0.89 });
    duckS(c, 0.65, 0.85);
  },
  storyClimax: c => {
    D(c, 'taiko', 0, 0.72); D(c, 'tamb', dtS(c, 0.02), 0.55); N(c, 'bell', 7, 6, 0, 0.75, 0.88);
    chord(c, 'strings', [0, 2, 4, 7], 4, 0, 0.9, 0.68); tonicRun(c, 'glock', [0, 2, 4, 7], 6, 0, 0.032, 0.34, 0.58, 'sfxRoom', 0.45);
  },
  keyFound: c => { D(c, 'tick', 0, 0.7); D(c, 'anvil', dtS(c, 0.015), 0.48); tonicRun(c, 'celesta', [0, 4, 7, 11], 6, 0, 0.042, 0.3, 0.74, 'sfxRoom', 0.35); N(c, 'bell', 7, 6, dtS(c, 0.09), 0.52, 0.82); },
  friendRescued: c => {
    D(c, 'impactCrack', 0, 0.88, undefined, 'dry'); D(c, 'anvil', 0, 0.88, undefined, 'hall'); D(c, 'taiko', dtS(c, 0.015), 0.85, undefined, 'hall'); D(c, 'crash', dtS(c, 0.04), 0.65, undefined, 'hall');
    [0, 2, 4, 7].forEach((d, i) => {
      const deg = tonicOrChord(c, d);
      noteC(c, 'brass', fq(c, deg, 4), 0.03 + i * 0.068, i === 3 ? 0.85 : 0.2, { vol: 0.86, space: 'hall' });
      noteC(c, 'bell', fq(c, deg, 6), 0.03 + i * 0.068, 0.55, { vol: 0.75, space: 'hall', pan: i % 2 ? 0.45 : -0.45 });
    });
    tonicRun(c, 'harp', [0, 2, 4, 7, 9, 11], 5, 0.12, 0.04, 0.68, 0.68, 'hall', -0.5);
    chord(c, 'strings', [0, 2, 4, 7], 4, dtS(c, 0.24), 1.05, 0.74, 'hall'); duckBoth(c, 0.5, 0.8, 0.37, 0.65);
  },
  cardReveal: c => {
    whoosh(c, true, 0.08, 0.24, 'dry'); D(c, 'woodblock', 0, 0.34, undefined, 'dry');
    ([[2, 0, 0.14, 0.78], [4, 0.082, 0.14, 0.86], [7, 0.168, 0.38, 0.96]] as const).forEach(([d, at, dur, vol], i) => {
      const deg = tonicOrChord(c, d), pan = i === 0 ? -0.22 : i === 1 ? 0.12 : 0.28;
      noteC(c, 'marimba', fq(c, deg, 5), dtS(c, at), dur, { vol, space: 'sfxRoom', pan });
      noteC(c, 'celesta', fq(c, deg, 6), dtS(c, at), dur * 1.15, { vol: vol * 0.72, space: 'sfxRoom', pan: -pan });
    });
    noteC(c, 'bell', fq(c, tonicOrChord(c, 7), 6), dtS(c, 0.168), 0.44, { vol: 0.68, space: 'sfxRoom' }); D(c, 'tamb', dtS(c, 0.172), 0.36);
  },

  // Menus
  tap: c => noteC(c, 'kalimba', fq(c, tonicOrChord(c, 4), c.pack.sfxPalette.tapOctave), 0, 0.1, { vol: 0.42, space: 'dry', lpHz: c.pack.sfxPalette.tapLpHz }),
  back: c => {
    const oct = c.pack.sfxPalette.tapOctave;
    noteC(c, 'kalimba', fq(c, tonicOrChord(c, 4), oct), 0, 0.1, { vol: 0.42, space: 'dry', lpHz: c.pack.sfxPalette.tapLpHz });
    noteC(c, 'kalimba', fq(c, tonicOrChord(c, 0), oct), 0.06, 0.12, { vol: 0.42, space: 'dry', lpHz: Math.round(c.pack.sfxPalette.tapLpHz * 0.85) });
  },
};

export const CUE_NAMES = Object.keys(CUES) as CueName[];
export const band = new Band();
export type { Band };
registerAudioEngineSync(() => { band.refreshLiveConfig(); });
