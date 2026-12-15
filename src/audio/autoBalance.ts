/**
 * Algorithmic Perceptual Audio Auto-Balancer (ITU-R BS.1770-4 K-Weighted LUFS).
 * Offline-renders worlds, music stems, Armory weapon stings, and SFX priority tiers
 * through the real Web Audio synth and solves gain trims for balanced loudness.
 */
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { band, CUE_NAMES, type CueName, type CueOpts } from './band';
import { chip, type SfxTier } from './chip';
import {
  AudioConfigStore, deepClone, FACTORY_AUDIO_CONFIG, SONG_IDS, withOfflineAudioConfigSync,
  type AudioConfig, type MusicBalanceConfig, type MusicLayerKey,
} from './config';
import { NO_ALERTS, type FightMood } from './director';
import { audioFlags } from './settings';
import { classifyWeaponRole, SYNTHWAVE_SONG_IDS, type SynthwaveSongId } from './songPacks';
import { ARRANGEMENTS } from './songs';
import type { SongId, WeaponRoleFamily } from './types';
import { WEAPON_VOICES } from './voices';

// ─── Pure-DSP ITU-R BS.1770-4 K-Weighting & Loudness Meter ──────────────────

interface BiquadCoeffs { b0: number; b1: number; b2: number; a1: number; a2: number; }

const applyBiquad = (input: Float32Array, { b0, b1, b2, a1, a2 }: BiquadCoeffs): Float32Array => {
  const out = new Float32Array(input.length);
  let z1 = 0, z2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i], y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    out[i] = y;
  }
  return out;
};

const makeHighShelf = (sr: number, freqHz: number, gainDb: number, q: number): BiquadCoeffs => {
  const A = Math.pow(10, gainDb / 40), w0 = (2 * Math.PI * Math.min(freqHz, sr * 0.45)) / sr;
  const cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * q), sA = 2 * Math.sqrt(A) * alpha;
  const a0 = (A + 1) - (A - 1) * cos + sA;
  return {
    b0: (A * ((A + 1) + (A - 1) * cos + sA)) / a0, b1: (-2 * A * ((A - 1) + (A + 1) * cos)) / a0,
    b2: (A * ((A + 1) + (A - 1) * cos - sA)) / a0, a1: (2 * ((A - 1) - (A + 1) * cos)) / a0,
    a2: ((A + 1) - (A - 1) * cos - sA) / a0,
  };
};

const makeFilter = (sr: number, type: 'highpass' | 'lowpass', freqHz: number, q = 0.7071): BiquadCoeffs => {
  const w0 = (2 * Math.PI * Math.min(freqHz, sr * 0.45)) / sr, cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * q);
  const b0 = type === 'highpass' ? (1 + cos) / 2 : (1 - cos) / 2, b1 = type === 'highpass' ? -(1 + cos) : 1 - cos, a0 = 1 + alpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b0 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
};

export const applyKWeighting = (samples: Float32Array, sr: number): Float32Array =>
  applyBiquad(applyBiquad(samples, makeHighShelf(sr, 1681.974, 4.0, 0.707175)), makeFilter(sr, 'highpass', 38.135, 0.500327));

export const applyPresenceBand = (samples: Float32Array, sr: number): Float32Array =>
  applyBiquad(applyBiquad(samples, makeFilter(sr, 'highpass', 1800, 0.7071)), makeFilter(sr, 'lowpass', Math.min(5200, sr * 0.45), 0.7071));

export interface LoudnessMetrics {
  lufs: number; presenceLufs: number; harshnessDb: number; effectiveLufs: number; peakDb: number; crestDb: number;
}
const SILENT_METRICS: LoudnessMetrics = { lufs: -100, presenceLufs: -100, harshnessDb: 0, effectiveLufs: -100, peakDb: -100, crestDb: 0 };
const round2 = (v: number): number => Math.round(v * 100) / 100;
const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const dbRatio = (next: number, prev: number): number => (prev > 0 && next > 0 ? round2(20 * Math.log10(next / prev)) : 0);

const gatedLufsFromFiltered = (filteredChannels: Float32Array[], sr: number, shortSignal: boolean): number => {
  const len = filteredChannels[0]?.length ?? 0;
  if (len === 0) return -100;
  const blockSamples = Math.max(64, Math.round(sr * (shortSignal ? 0.04 : 0.4)));
  const hopSamples = Math.max(32, Math.round(blockSamples * (shortSignal ? 0.5 : 0.25)));
  const absGateLufs = shortSignal ? -56 : -70, blockEnergies: number[] = [];
  const meanEnergy = (start: number, count: number) => {
    let sumSq = 0;
    for (const ch of filteredChannels) { let s = 0; for (let i = start; i < start + count; i++) s += ch[i] * ch[i]; sumSq += s / count; }
    return sumSq;
  };
  if (len <= blockSamples) { const e = meanEnergy(0, len); if (e > 1e-12) blockEnergies.push(e); }
  else {
    for (let start = 0; start + blockSamples <= len; start += hopSamples) {
      const e = meanEnergy(start, blockSamples);
      if (e > 1e-12 && -0.691 + 10 * Math.log10(e) > absGateLufs) blockEnergies.push(e);
    }
  }
  if (!blockEnergies.length) return -100;
  const mean1 = blockEnergies.reduce((a, b) => a + b, 0) / blockEnergies.length;
  const relThreshold = mean1 * Math.pow(10, (shortSignal ? -8 : -10) / 10);
  let sum2 = 0, count2 = 0;
  for (const e of blockEnergies) if (e >= relThreshold) { sum2 += e; count2 += 1; }
  const finalEnergy = count2 > 0 ? sum2 / count2 : mean1;
  return finalEnergy > 1e-12 ? -0.691 + 10 * Math.log10(finalEnergy) : -100;
};

export const measureAudioLoudness = (channels: Float32Array[], sr: number, opts: { shortSignal?: boolean } = {}): LoudnessMetrics => {
  if (!channels.length || !channels[0]?.length) return SILENT_METRICS;
  let peak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
  if (peak < 1e-6) return SILENT_METRICS;
  const shortSignal = Boolean(opts.shortSignal), kChannels = channels.map((ch) => applyKWeighting(ch, sr));
  const lufs = gatedLufsFromFiltered(kChannels, sr, shortSignal);
  if (lufs <= -90) return SILENT_METRICS;
  const presenceLufs = gatedLufsFromFiltered(kChannels.map((ch) => applyPresenceBand(ch, sr)), sr, shortSignal);
  const harshnessDb = clamp(presenceLufs - lufs + 3.5, 0, 8), peakDb = 20 * Math.log10(peak);
  return {
    lufs: round2(lufs), presenceLufs: round2(presenceLufs), harshnessDb: round2(harshnessDb),
    effectiveLufs: round2(lufs + 0.35 * harshnessDb), peakDb: round2(peakDb), crestDb: round2(peakDb - lufs),
  };
};

// ─── Target Mix Profiles ────────────────────────────────────────────────────

export type AutoBalanceProfileId = 'cardFocus' | 'arcade' | 'chill' | 'sfxPriority';
export interface AutoBalanceProfile {
  id: AutoBalanceProfileId; label: string; description: string;
  musicBusGain: number; sfxBusGain: number; ambienceBusGain: number;
  musicBalance: MusicBalanceConfig; worldLeadTargetLufs: number;
  stemTargetsLufs: Record<MusicLayerKey, number>; weaponStingTargetLufs: number; sfxTierTargetsLufs: Record<SfxTier, number>;
}

const makeProfile = (
  id: AutoBalanceProfileId, label: string, description: string, buses: [number, number, number],
  bal: [number, number, number, number, number, number], stems: [number, number, number, number, number, number, number, number, number, number],
  weaponStingTargetLufs: number, tiers: [number, number, number, number]
): AutoBalanceProfile => ({
  id, label, description, musicBusGain: buses[0], sfxBusGain: buses[1], ambienceBusGain: buses[2],
  musicBalance: { pocketHz: bal[0], pocketQ: bal[1], pocketGainDb: bal[2], chipLeadLpfHz: bal[3], chipLeadTame: bal[4], leadStackDuck: bal[5] },
  worldLeadTargetLufs: stems[0],
  stemTargetsLufs: {
    lead: stems[0], worldColour: stems[1], counter: stems[2], bass: stems[3], subBass: stems[4],
    arp: stems[5], pad: stems[6], drums: stems[7], weaponRiffs: stems[8], evolutionLayer: stems[9],
  },
  weaponStingTargetLufs, sfxTierTargetsLufs: { S: tiers[0], A: tiers[1], B: tiers[2], C: tiers[3] },
});

export const AUTO_BALANCE_PROFILES: Record<AutoBalanceProfileId, AutoBalanceProfile> = {
  cardFocus: makeProfile('cardFocus', 'Card-Focus Balanced', 'Tucks the lead melody comfortably behind rhythm & SFX so card scanning feels effortless while every biome & weapon sits at matched perceptual loudness.', [0.32, 0.6, 0.1], [2900, 1.0, -2.5, 4200, 0.72, 0.45], [-29.5, -35.5, -34.0, -25.5, -31.0, -35.0, -31.5, -25.5, -28.5, -27.5], -31.5, [-16.0, -17.5, -28.0, -36.5]),
  arcade: makeProfile('arcade', 'Balanced Arcade', 'Punchier classic-chiptune melody presence (+2.2 dB lead, brighter pulse filter) while keeping all 10 worlds & 64 weapons leveled without ear spikes.', [0.36, 0.6, 0.1], [3100, 1.0, -1.5, 6000, 0.45, 0.35], [-26.8, -32.5, -31.5, -24.0, -29.5, -33.0, -30.0, -24.0, -26.5, -25.5], -30.0, [-15.5, -17.0, -27.0, -35.5]),
  chill: makeProfile('chill', 'Chill / Low-Fatigue', 'Extra-warm lead filter (3.2 kHz), deeper midrange pocket (-3.5 dB), and relaxed lead level for long comfortable card sessions.', [0.28, 0.55, 0.11], [2700, 0.9, -3.5, 3200, 0.85, 0.55], [-32.5, -38.0, -36.5, -27.5, -32.5, -37.0, -33.0, -27.5, -31.0, -30.0], -33.5, [-18.0, -19.5, -30.0, -38.0]),
  sfxPriority: makeProfile('sfxPriority', 'SFX & Combat Priority', 'Steps the entire soundtrack back so card taps, parries, weapon stings, and hazard alerts command maximum clarity.', [0.25, 0.64, 0.08], [2800, 0.9, -3.5, 3800, 0.78, 0.5], [-33.0, -38.5, -37.0, -28.5, -33.5, -37.5, -34.0, -28.5, -31.5, -30.5], -30.5, [-15.0, -16.5, -26.5, -35.0]),
};
export const AUTO_BALANCE_PROFILE_IDS: readonly AutoBalanceProfileId[] = ['cardFocus', 'arcade', 'chill', 'sfxPriority'];

// ─── Pure Gain Solver & Offline Rendering Primitives ────────────────────────

export const solveLinearGain = (
  currentGain: number, measuredEffectiveLufs: number, targetLufs: number, minGain: number, maxGain: number, maxStepDb = 14
): { nextGain: number; deltaDb: number } => {
  if (measuredEffectiveLufs <= -85 || currentGain <= 0) return { nextGain: currentGain, deltaDb: 0 };
  const nextGain = round3(clamp(currentGain * Math.pow(10, clamp(targetLufs - measuredEffectiveLufs, -maxStepDb, maxStepDb) / 20), minGain, maxGain));
  return { nextGain, deltaDb: dbRatio(nextGain, currentGain) };
};

const CALIBRATION_SR = 22050;
const WORLD_KEYS = Object.keys(ARRANGEMENTS);
const STEM_KEYS: readonly MusicLayerKey[] = ['lead', 'worldColour', 'counter', 'bass', 'subBass', 'arp', 'pad', 'drums', 'weaponRiffs', 'evolutionLayer'];
const TIER_REFERENCE_CUES: Record<SfxTier, readonly CueName[]> = { S: ['perfectParry', 'hurt'], A: ['bigHit', 'blast'], B: ['coins', 'heal'], C: ['tap', 'armed'] };
const TIER_BOUNDS: Record<SfxTier, [number, number]> = { S: [0.75, 1.0], A: [0.6, 0.9], B: [0.42, 0.68], C: [0.28, 0.48] };

const yieldToUi = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });
const getOfflineCtor = (): (typeof OfflineAudioContext) | null => {
  const g = globalThis as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; window?: { OfflineAudioContext?: typeof OfflineAudioContext } };
  return g.OfflineAudioContext ?? g.window?.OfflineAudioContext ?? null;
};

const renderProbe = async (
  probeCfg: AudioConfig, seconds: number, schedule: (b: typeof band) => void, sr = CALIBRATION_SR, channels = 1
): Promise<Float32Array[] | null> => {
  const OfflineCtor = getOfflineCtor();
  if (!OfflineCtor) return null;
  const ctx = withOfflineAudioConfigSync(probeCfg, () => {
    const offlineCtx = new OfflineCtor(channels, Math.max(1024, Math.ceil((seconds + 0.35) * sr)), sr);
    const restore = chip.useContext(offlineCtx), was = { ...audioFlags };
    audioFlags.music = true; audioFlags.sfx = true;
    try { schedule(band); return offlineCtx; } finally { Object.assign(audioFlags, was); restore(); }
  });
  const rendered = await ctx.startRendering();
  return Array.from({ length: rendered.numberOfChannels }, (_, c) => rendered.getChannelData(c));
};

const muteMusicAndStatuses = (cfg: AudioConfig, keepLayer?: MusicLayerKey): AudioConfig => {
  for (const k of STEM_KEYS) cfg.musicLayers.layers[k].enabled = k === keepLayer;
  cfg.statuses.heartbeat.enabled = false; cfg.statuses.clockTick.enabled = false; cfg.statuses.clockRace.enabled = false;
  cfg.statuses.finisherRoll.enabled = false; cfg.statuses.frozen.enabled = false;
  for (const ak of Object.keys(cfg.statuses.alerts) as (keyof typeof cfg.statuses.alerts)[]) cfg.statuses.alerts[ak].enabled = false;
  return cfg;
};

const makeUnityClone = (cfg: AudioConfig): AudioConfig => {
  const copy = deepClone(cfg); copy.volumes = { master: 1, music: 1, sfx: 1, ambience: 1 }; copy.soundtrack.activeSong = 'classic'; return copy;
};
const soloMusicLayerConfig = (base: AudioConfig, soloKey: MusicLayerKey): AudioConfig => muteMusicAndStatuses(makeUnityClone(base), soloKey);
const makeFullSongConfig = (base: AudioConfig, songId: SongId): AudioConfig => {
  const copy = deepClone(base); copy.volumes = { master: 1, music: 1, sfx: 1, ambience: 0 }; copy.soundtrack.activeSong = songId; copy.ambience.enabled = false; return copy;
};
const makeIsolatedSfxConfig = (base: AudioConfig, songId: SongId): AudioConfig => {
  const copy = makeFullSongConfig(base, songId); copy.volumes.music = 0; return muteMusicAndStatuses(copy);
};
const makeSoloRiffConfig = (base: AudioConfig, songId: SongId): AudioConfig => muteMusicAndStatuses(makeFullSongConfig(base, songId), 'weaponRiffs');

const activeBattleMood = (arrangement: string, extra: Partial<FightMood> = {}): FightMood => ({
  arrangement, boss: arrangement === 'boss', status: 'playing', paused: false,
  hearts: 4, maxHearts: 4, timeLeft: 120, timeTotal: 120, foeHp: 0.4, wave: 0, waves: 2,
  combo: 5, hotStreak: true, evolutions: [], evolutionEndsMs: Infinity, idleMs: 0, frozen: false,
  weapons: ['blast-powder', 'rainbow-charm', 'mending-charm'], alerts: NO_ALERTS, ...extra,
});
const ISOLATED_MOOD = activeBattleMood('meadow', { battlePhase: 'battle', weapons: [], hotStreak: false, passives: [], boonCount: 0 });

type ScriptEntry = { at: number; mood?: FightMood; run?: (b: typeof band) => void };
const measureScript = async (
  cfg: AudioConfig, renderDur: number, scriptDur: number, script: ScriptEntry[],
  opts: { sr?: number; channels?: number; shortSignal?: boolean } = {}
): Promise<LoudnessMetrics> => {
  const sr = opts.sr ?? CALIBRATION_SR;
  const ch = await renderProbe(cfg, renderDur, (b) => { b.renderScript(scriptDur, script, 0.05); }, sr, opts.channels ?? 1);
  return ch ? measureAudioLoudness(ch, sr, { shortSignal: opts.shortSignal }) : SILENT_METRICS;
};
const measureWorldLead = async (probeCfg: AudioConfig, world: string, renderDur: number, scriptDur: number): Promise<LoudnessMetrics> => {
  const ch = await renderProbe(probeCfg, renderDur, (b) => {
    if (ARRANGEMENTS[world]?.style === 'battle') b.renderScript(scriptDur, [{ at: 0, mood: activeBattleMood(world, { weapons: [] }) }], 0.05);
    else b.renderPassage([{ arrangement: world, bars: 2 }], 0.05);
  });
  return ch ? measureAudioLoudness(ch, CALIBRATION_SR) : SILENT_METRICS;
};

// ─── Calibration Report Types & Mix Auto-Balance ────────────────────────────

export interface WorldBalanceRow { world: string; beforeLufs: number; beforeEffectiveLufs: number; afterEstimatedLufs: number; beforeLeadVol: number; afterLeadVol: number; deltaDb: number; }
export interface StemBalanceRow { stem: MusicLayerKey; beforeLufs: number; beforeEffectiveLufs: number; targetLufs: number; beforeGain: number; afterGain: number; deltaDb: number; }
export interface TierBalanceRow { tier: SfxTier; beforeLufs: number; targetLufs: number; beforeGain: number; afterGain: number; deltaDb: number; }
export interface WeaponBalanceRow { weaponId: string; beforeLufs: number; beforeEffectiveLufs: number; beforeGain: number; afterGain: number; deltaDb: number; }
export interface FullMixAudit { meadowLeadLufs: number; meadowBedLufs: number; meadowLeadToBedDb: number; battleFullLufs: number; battlePeakDb: number; battleHarshnessDb: number; worldLeadSpreadDb: number; }
export interface AutoBalanceProgress { stage: string; done: number; total: number; }
export interface AutoBalanceOptions { profile?: AutoBalanceProfileId; baseConfig?: AudioConfig; scope?: 'mix' | 'full'; onProgress?: (p: AutoBalanceProgress) => void; }
export interface AutoBalanceResult {
  ok: boolean; error?: string; profileId: AutoBalanceProfileId; scope: 'mix' | 'full'; config: AudioConfig;
  worlds: WorldBalanceRow[]; stems: StemBalanceRow[]; tiers: TierBalanceRow[]; weapons: WeaponBalanceRow[];
  beforeAudit: FullMixAudit; afterAudit: FullMixAudit; summaryText: string;
}

const SILENT_AUDIT: FullMixAudit = { meadowLeadLufs: -100, meadowBedLufs: -100, meadowLeadToBedDb: 0, battleFullLufs: -100, battlePeakDb: -100, battleHarshnessDb: 0, worldLeadSpreadDb: 0 };
const fmtDb = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`;

const measureFullMixAudit = async (cfg: AudioConfig): Promise<FullMixAudit> => {
  const unity = makeUnityClone(cfg), leadSoloCfg = soloMusicLayerConfig(unity, 'lead'), bedOnlyCfg = makeUnityClone(cfg);
  bedOnlyCfg.musicLayers.layers.lead.enabled = false;
  const leadM = await measureScript(leadSoloCfg, 3.6, 3.4, [{ at: 0, mood: activeBattleMood('meadow') }]);
  const bedM = await measureScript(bedOnlyCfg, 3.6, 3.4, [{ at: 0, mood: activeBattleMood('meadow') }]);
  const fullM = await measureScript(unity, 4.2, 4.0, [
    { at: 0, mood: activeBattleMood('meadow') },
    { at: 1.5, run: (bn) => bn.payout({ combo: 4, tier: 1 }) },
    { at: 2.6, run: (bn) => bn.cue('bigHit', { slot: 2 }) },
  ]);
  const worldEffs: number[] = [];
  for (const w of WORLD_KEYS) { const m = await measureWorldLead(leadSoloCfg, w, 3.0, 2.8); if (m.effectiveLufs > -80) worldEffs.push(m.effectiveLufs); }
  return {
    meadowLeadLufs: leadM.effectiveLufs, meadowBedLufs: bedM.effectiveLufs, meadowLeadToBedDb: round2(leadM.effectiveLufs - bedM.effectiveLufs),
    battleFullLufs: fullM.lufs, battlePeakDb: fullM.peakDb, battleHarshnessDb: fullM.harshnessDb,
    worldLeadSpreadDb: round2(worldEffs.length >= 2 ? Math.max(...worldEffs) - Math.min(...worldEffs) : 0),
  };
};

export const applyAutoBalanceDspPreset = (base: AudioConfig = FACTORY_AUDIO_CONFIG, profileId: AutoBalanceProfileId = 'cardFocus'): AudioConfig => {
  const p = AUTO_BALANCE_PROFILES[profileId], next = deepClone(base);
  next.buses.musicBusGain = p.musicBusGain; next.buses.sfxBusGain = p.sfxBusGain;
  next.buses.ambienceBusGain = p.ambienceBusGain; next.musicBalance = deepClone(p.musicBalance);
  return next;
};

export const runAutoBalance = async (opts: AutoBalanceOptions = {}): Promise<AutoBalanceResult> => {
  const profileId: AutoBalanceProfileId = opts.profile ?? 'cardFocus', scope: 'mix' | 'full' = opts.scope ?? 'mix';
  const profile = AUTO_BALANCE_PROFILES[profileId], base = deepClone(opts.baseConfig ?? AudioConfigStore.getDraft());
  const preservedVolumes = deepClone(base.volumes);

  if (!getOfflineCtor()) {
    return {
      ok: false, error: 'OfflineAudioContext is unavailable in this environment (run in a browser or Web build).',
      profileId, scope, config: base, worlds: [], stems: [], tiers: [], weapons: [],
      beforeAudit: { ...SILENT_AUDIT }, afterAudit: { ...SILENT_AUDIT }, summaryText: 'OfflineAudioContext unavailable.',
    };
  }

  const weaponIds = scope === 'full' ? Object.keys(WEAPON_VOICES) : [];
  const totalSteps = 1 + WORLD_KEYS.length + (STEM_KEYS.length - 1) + 4 + weaponIds.length + 1;
  let done = 0;
  const tickProgress = (stage: string) => { done += 1; opts.onProgress?.({ stage, done, total: totalSteps }); };

  opts.onProgress?.({ stage: 'Measuring current mix baseline…', done: 0, total: totalSteps });
  const beforeAudit = await measureFullMixAudit(base);
  tickProgress('Measured current mix baseline');

  const next = applyAutoBalanceDspPreset(base, profileId);
  next.musicLayers.layers.lead.gain = 1;

  const worlds: WorldBalanceRow[] = [];
  for (const world of WORLD_KEYS) {
    const arrCfg = next.arrangements[world];
    if (!arrCfg) continue;
    const m = await measureWorldLead(soloMusicLayerConfig(next, 'lead'), world, 3.6, 3.4);
    const { nextGain, deltaDb } = solveLinearGain(arrCfg.leadVol, m.effectiveLufs, profile.worldLeadTargetLufs, 0.1, 0.95);
    worlds.push({ world, beforeLufs: m.lufs, beforeEffectiveLufs: m.effectiveLufs, afterEstimatedLufs: round2(m.effectiveLufs + deltaDb), beforeLeadVol: arrCfg.leadVol, afterLeadVol: nextGain, deltaDb });
    arrCfg.leadVol = nextGain;
    tickProgress(`Calibrated world lead: ${world}`);
    if (done % 3 === 0) await yieldToUi();
  }

  const tiers: TierBalanceRow[] = [];
  for (const tier of ['S', 'A', 'B', 'C'] as const) {
    const probeCfg = muteMusicAndStatuses(makeUnityClone(next)), effs: number[] = [];
    for (const cueName of TIER_REFERENCE_CUES[tier]) {
      const m = await measureScript(probeCfg, 1.0, 0.9, [{ at: 0, mood: activeBattleMood('meadow'), run: (bn) => bn.cue(cueName, { slot: 2, amount: 4 }) }], { shortSignal: true });
      if (m.effectiveLufs > -80) effs.push(m.effectiveLufs);
    }
    const avgEff = effs.length ? effs.reduce((a, b) => a + b, 0) / effs.length : -100, target = profile.sfxTierTargetsLufs[tier];
    const curGain = next.buses.sfxTierGains[tier], [minG, maxG] = TIER_BOUNDS[tier];
    const { nextGain, deltaDb } = solveLinearGain(curGain, avgEff, target, minG, maxG);
    tiers.push({ tier, beforeLufs: round2(avgEff), targetLufs: target, beforeGain: curGain, afterGain: nextGain, deltaDb });
    next.buses.sfxTierGains[tier] = nextGain;
    tickProgress(`Calibrated SFX Tier ${tier}`);
  }
  next.buses.sfxTierGains.A = Math.min(next.buses.sfxTierGains.A, round3(next.buses.sfxTierGains.S - 0.05));
  next.buses.sfxTierGains.B = Math.min(next.buses.sfxTierGains.B, round3(next.buses.sfxTierGains.A - 0.1));
  next.buses.sfxTierGains.C = Math.min(next.buses.sfxTierGains.C, round3(next.buses.sfxTierGains.B - 0.1));
  await yieldToUi();

  const weapons: WeaponBalanceRow[] = [];
  if (scope === 'full') {
    const weaponProbeBase = muteMusicAndStatuses(makeUnityClone(next));
    for (let i = 0; i < weaponIds.length; i++) {
      const id = weaponIds[i], wCfg = next.weapons[id];
      if (!wCfg || !wCfg.enabled) { tickProgress(`Skipped muted weapon: ${id}`); continue; }
      weaponProbeBase.weapons[id] = deepClone(wCfg);
      const m = await measureScript(weaponProbeBase, 0.95, 0.85, [{ at: 0, mood: activeBattleMood('meadow'), run: (bn) => bn.fire(id, 2) }], { shortSignal: true });
      const { nextGain, deltaDb } = solveLinearGain(wCfg.gain, m.effectiveLufs, profile.weaponStingTargetLufs, 0.3, 1.95, 10);
      weapons.push({ weaponId: id, beforeLufs: m.lufs, beforeEffectiveLufs: m.effectiveLufs, beforeGain: wCfg.gain, afterGain: nextGain, deltaDb });
      wCfg.gain = nextGain;
      tickProgress(`Calibrated weapon (${i + 1}/${weaponIds.length}): ${id}`);
      if (i % 4 === 3) await yieldToUi();
    }
  }

  const meadowW = worlds.find((w) => w.world === 'meadow');
  const stems: StemBalanceRow[] = [{
    stem: 'lead', beforeLufs: meadowW?.beforeLufs ?? -100, beforeEffectiveLufs: meadowW?.beforeEffectiveLufs ?? -100,
    targetLufs: profile.stemTargetsLufs.lead, beforeGain: base.musicLayers.layers.lead.gain, afterGain: 1, deltaDb: 0,
  }];
  const firstEvoId = WEAPON_EVOLUTIONS[0].id;
  for (const stem of STEM_KEYS) {
    if (stem === 'lead') continue;
    const layer = next.musicLayers.layers[stem];
    const moodExtra: Partial<FightMood> = stem === 'evolutionLayer' ? { evolutions: [firstEvoId], evolutionEndsMs: 25000, foeHp: 0.25, combo: 8 }
      : stem === 'counter' ? { foeHp: 0.12, combo: 8, hotStreak: true, boss: true } : stem === 'pad' ? { foeHp: 0.4, combo: 6, hearts: 3 } : { foeHp: 0.35, combo: 6 };
    const m = await measureScript(soloMusicLayerConfig(next, stem), 3.6, 3.4, [{
      at: 0, mood: activeBattleMood('meadow', moodExtra),
      run: stem === 'weaponRiffs' ? (bn) => { bn.fire('blast-powder', 0); bn.fire('rainbow-charm', 1); } : undefined,
    }]);
    const target = profile.stemTargetsLufs[stem], { nextGain, deltaDb } = solveLinearGain(layer.gain, m.effectiveLufs, target, 0.25, 1.75);
    stems.push({ stem, beforeLufs: m.lufs, beforeEffectiveLufs: m.effectiveLufs, targetLufs: target, beforeGain: layer.gain, afterGain: nextGain, deltaDb });
    layer.gain = nextGain;
    tickProgress(`Calibrated music stem: ${stem}`);
    if (done % 3 === 0) await yieldToUi();
  }

  next.volumes = preservedVolumes;
  const afterAudit = await measureFullMixAudit(next);
  tickProgress('Completed post-balance verification');

  const topLeadTrim = [...worlds].sort((a, b) => a.deltaDb - b.deltaDb).slice(0, 3);
  const summaryLines = [
    `AUTO-BALANCE COMPLETE — ${profile.label.toUpperCase()} (${scope === 'full' ? 'Worlds + Stems + Tiers + 64 Weapons' : 'Worlds + Stems + Tiers'})`,
    `Lead vs Rhythm Bed (Meadow): ${fmtDb(beforeAudit.meadowLeadToBedDb)} → ${fmtDb(afterAudit.meadowLeadToBedDb)}`,
    `World Lead Spread (all 10 worlds): ${beforeAudit.worldLeadSpreadDb.toFixed(1)} dB → ${afterAudit.worldLeadSpreadDb.toFixed(1)} dB`,
    `Battle Mix: ${afterAudit.battleFullLufs.toFixed(1)} LUFS · Peak ${afterAudit.battlePeakDb.toFixed(1)} dBFS · Harshness ${beforeAudit.battleHarshnessDb.toFixed(1)} → ${afterAudit.battleHarshnessDb.toFixed(1)} dB`,
    `Music Pocket: ${next.musicBalance.pocketHz} Hz (${next.musicBalance.pocketGainDb} dB) · Pulse LPF ${next.musicBalance.chipLeadLpfHz} Hz · Stack Duck ${Math.round(next.musicBalance.leadStackDuck * 100)}%`,
    `Largest Lead Trims: ${topLeadTrim.map((w) => `${w.world} ${fmtDb(w.deltaDb)} (${w.afterLeadVol.toFixed(2)})`).join(' · ')}`,
  ];
  if (weapons.length > 0) summaryLines.push(`Weapons Normalized: ${weapons.length} measured (${weapons.filter((w) => Math.abs(w.deltaDb) >= 1.0).length} adjusted ≥1 dB)`);
  return { ok: true, profileId, scope, config: next, worlds, stems, tiers, weapons, beforeAudit, afterAudit, summaryText: summaryLines.join('\n') };
};

// ─── Comprehensive SFX Loudness Balance (All Cues, 60 Weapons, 6 Songs) ─────

const probeSpec = (dur: number, slot = 0, amount = 0) => ({ opts: { slot, amount }, dur });
export const SFX_CUE_PROBE_SPECS: Readonly<Partial<Record<CueName, { opts: CueOpts; dur: number }>>> = {
  coins: probeSpec(1.0, 2, 4), coinRoll: probeSpec(1.45, 0, 8), star: probeSpec(1.35, 0, 2),
  starSwoosh: probeSpec(0.9, 0, 2), multStep: probeSpec(0.85, 0, 4), multSlam: probeSpec(1.2, 0, 2),
  slowMoDefeat: probeSpec(1.5, 0, 1), purity: probeSpec(1.0, 1, 3), evoProgress: probeSpec(0.8, 0, 0.5),
  reelStop: probeSpec(0.8, 0, 1), reelSpin: probeSpec(1.3), friendRescued: probeSpec(1.7),
  levelUp: probeSpec(1.45), foeDefeated: probeSpec(1.4), killCamShatter: probeSpec(1.35),
  killCamRiser: probeSpec(1.0), toll: probeSpec(1.5), rainbow: probeSpec(1.3), burn: probeSpec(1.2),
  wave: probeSpec(1.25), perfectParry: probeSpec(1.2), foeStrike: probeSpec(1.1), hurt: probeSpec(1.1),
};
export const SFX_HYPER_CASCADE_WEAPONS: readonly string[] = [
  'blast-powder', 'war-drum', 'prismatic-ray', 'rainbow-charm', 'flint-spark', 'amplifier-coil', 'glass-sword', 'chaos-shard',
];
export const DEFAULT_SFX_LOUDNESS_TARGETS = {
  weaponClassicLufs: -27.2, weaponSynthwaveLufs: -23.5,
  cueTierLufs: { S: -13.0, A: -16.5, B: -22.5, C: -29.5 } as Record<SfxTier, number>,
};

interface BaseSummaryStats {
  count: number; minEffLufs: number; maxEffLufs: number; meanEffLufs: number; spreadDb: number; maxHarshnessDb: number; maxPeakDb: number;
}
export interface CueBalanceRow {
  cue: CueName; tier: SfxTier; beforeGain: number; afterGain: number; deltaDb: number; targetLufs: number;
  classicMetrics: LoudnessMetrics; synthwaveMetrics: LoudnessMetrics; brightSynthwaveMetrics: LoudnessMetrics;
  combinedEffectiveLufs: number; afterClassicMetrics?: LoudnessMetrics; afterSynthwaveMetrics?: LoudnessMetrics; afterBrightSynthwaveMetrics?: LoudnessMetrics;
}
export interface WeaponSfxBalanceRow {
  weaponId: string; role: WeaponRoleFamily; inst: string; drum: string; beforeGain: number; afterGain: number; deltaDb: number;
  classicSting: LoudnessMetrics; synthwaveStingsLv1: Record<SynthwaveSongId, LoudnessMetrics>; synthwaveStingLv3: LoudnessMetrics;
  classicRiff?: LoudnessMetrics; synthwaveRiff?: LoudnessMetrics;
  afterClassicSting?: LoudnessMetrics; afterSynthwaveStingsLv1?: Record<SynthwaveSongId, LoudnessMetrics>; afterSynthwaveStingLv3?: LoudnessMetrics;
}
export interface SongBedAudit { songId: SongId; bedOnly: LoudnessMetrics; battleWithWeapons: LoudnessMetrics; }
export interface HyperCascadeAudit { songId: SongId; metrics: LoudnessMetrics; clipped: boolean; }
export interface VariantCueAudit { label: string; classic: LoudnessMetrics; synthwave: LoudnessMetrics; }
export interface TierSummaryStats extends BaseSummaryStats { tier: SfxTier; targetLufs: number; }
export interface WeaponSongSummaryStats extends BaseSummaryStats { songId: SongId; level: number; }
export interface SfxLoudnessBalanceOptions {
  mode?: 'audit' | 'solve'; baseConfig?: AudioConfig; includeRiffs?: boolean;
  cueSynthwaveSong?: SynthwaveSongId; brightSynthwaveSong?: SynthwaveSongId;
  targets?: { weaponClassicLufs?: number; weaponSynthwaveLufs?: number; cueTierLufs?: Partial<Record<SfxTier, number>> };
  bounds?: { weaponMinGain?: number; weaponMaxGain?: number; cueMinGain?: number; cueMaxGain?: number; cuePeakCeilingDb?: number };
  onProgress?: (p: AutoBalanceProgress) => void;
}
export interface SfxLoudnessBalanceResult {
  ok: boolean; error?: string; mode: 'audit' | 'solve'; config: AudioConfig;
  songBeds: SongBedAudit[]; cues: CueBalanceRow[]; weapons: WeaponSfxBalanceRow[]; variantAudits: VariantCueAudit[];
  hyperCascadeBefore: HyperCascadeAudit[]; hyperCascadeAfter?: HyperCascadeAudit[];
  beforeCueTierStatsClassic: TierSummaryStats[]; beforeCueTierStatsSynthwave: TierSummaryStats[];
  afterCueTierStatsClassic?: TierSummaryStats[]; afterCueTierStatsSynthwave?: TierSummaryStats[];
  beforeWeaponSongStats: WeaponSongSummaryStats[]; afterWeaponSongStats?: WeaponSongSummaryStats[];
  calibratedCueGains: Record<CueName, number>; calibratedWeaponGains: Record<string, number>;
}

const computeGroupStats = (metricsList: readonly LoudnessMetrics[]): BaseSummaryStats => {
  const valid = metricsList.filter((m) => m.effectiveLufs > -85);
  if (!valid.length) return { count: 0, minEffLufs: -100, maxEffLufs: -100, meanEffLufs: -100, spreadDb: 0, maxHarshnessDb: 0, maxPeakDb: -100 };
  const effs = valid.map((m) => m.effectiveLufs), minEff = Math.min(...effs), maxEff = Math.max(...effs);
  return {
    count: valid.length, minEffLufs: round2(minEff), maxEffLufs: round2(maxEff),
    meanEffLufs: round2(effs.reduce((a, b) => a + b, 0) / effs.length), spreadDb: round2(maxEff - minEff),
    maxHarshnessDb: round2(Math.max(...valid.map((m) => m.harshnessDb))), maxPeakDb: round2(Math.max(...valid.map((m) => m.peakDb))),
  };
};

export const summarizeTierStats = (rows: readonly { tier: SfxTier; targetLufs: number; metrics: LoudnessMetrics }[]): TierSummaryStats[] =>
  (['S', 'A', 'B', 'C'] as const).map((tier) => {
    const group = rows.filter((r) => r.tier === tier && r.metrics.effectiveLufs > -85);
    return { tier, targetLufs: group[0]?.targetLufs ?? DEFAULT_SFX_LOUDNESS_TARGETS.cueTierLufs[tier], ...computeGroupStats(group.map((g) => g.metrics)) };
  });
export const summarizeWeaponSongStats = (songId: SongId, level: number, metricsList: readonly LoudnessMetrics[]): WeaponSongSummaryStats =>
  ({ songId, level, ...computeGroupStats(metricsList) });

const probeSingleCue = (cfg: AudioConfig, songId: SongId, cueName: CueName, overrideOpts?: CueOpts, overrideDur?: number): Promise<LoudnessMetrics> => {
  const spec = SFX_CUE_PROBE_SPECS[cueName], dur = overrideDur ?? spec?.dur ?? 1.0;
  return measureScript(makeIsolatedSfxConfig(cfg, songId), dur, Math.max(0.5, dur - 0.1), [{ at: 0, mood: ISOLATED_MOOD, run: (bn) => bn.cue(cueName, overrideOpts ?? spec?.opts ?? { slot: 2, amount: 4 }) }], { channels: 2, shortSignal: true });
};

const probeCueTriple = async (cfg: AudioConfig, cueName: CueName, cueSong: SynthwaveSongId, brightSong: SynthwaveSongId) => {
  const classic = await probeSingleCue(cfg, 'classic', cueName), synth = await probeSingleCue(cfg, cueSong, cueName), bright = await probeSingleCue(cfg, brightSong, cueName);
  const synthAvg = synth.effectiveLufs > -85 && bright.effectiveLufs > -85 ? (synth.effectiveLufs + bright.effectiveLufs) / 2 : synth.effectiveLufs > -85 ? synth.effectiveLufs : bright.effectiveLufs;
  const combined = classic.effectiveLufs > -85 && synthAvg > -85 ? round2(classic.effectiveLufs * 0.45 + synthAvg * 0.55) : classic.effectiveLufs > -85 ? classic.effectiveLufs : synthAvg;
  return { classic, synth, bright, combined, maxPeak: Math.max(classic.peakDb, synth.peakDb, bright.peakDb) };
};

const solvePeakCappedCueGain = (curGain: number, combined: number, target: number, maxPeak: number, minG: number, maxG: number, ceilingDb: number, maxStepDb: number, onlyBoost: boolean) => {
  const solved = solveLinearGain(curGain, combined, target, minG, maxG, maxStepDb);
  let nextG = round2(solved.nextGain);
  const stepDb = curGain > 0 && nextG > 0 ? 20 * Math.log10(nextG / curGain) : 0;
  const deltaForCheck = onlyBoost ? stepDb : solved.deltaDb;
  if ((!onlyBoost || stepDb > 0) && maxPeak > -60 && maxPeak + deltaForCheck > ceilingDb) {
    const allowDb = onlyBoost ? Math.max(0, ceilingDb - maxPeak) : ceilingDb - maxPeak;
    nextG = round2(clamp(curGain * Math.pow(10, allowDb / 20), minG, maxG));
  }
  return nextG;
};

const probeSingleWeaponSting = (cfg: AudioConfig, songId: SongId, weaponId: string, level = 1): Promise<LoudnessMetrics> =>
  measureScript(makeIsolatedSfxConfig(cfg, songId), 1.0, 0.85, [{ at: 0, mood: ISOLATED_MOOD, run: (bn) => bn.fire(weaponId, 2, 0, level) }], { channels: 2, shortSignal: true });

const probeWeaponAllSongs = async (cfg: AudioConfig, weaponId: string, cueSong: SynthwaveSongId) => {
  const classicSting = await probeSingleWeaponSting(cfg, 'classic', weaponId, 1);
  const synthwaveStingsLv1 = {} as Record<SynthwaveSongId, LoudnessMetrics>;
  for (const sid of SYNTHWAVE_SONG_IDS) synthwaveStingsLv1[sid] = await probeSingleWeaponSting(cfg, sid, weaponId, 1);
  return { classicSting, synthwaveStingsLv1, synthwaveStingLv3: await probeSingleWeaponSting(cfg, cueSong, weaponId, 3) };
};

const probeSingleWeaponRiff = (cfg: AudioConfig, songId: SongId, weaponId: string): Promise<LoudnessMetrics> =>
  measureScript(makeSoloRiffConfig(cfg, songId), 3.6, 3.4, [{
    at: 0, mood: activeBattleMood('meadow', { battlePhase: 'battle', weapons: [weaponId], weaponLevels: { [weaponId]: 2 }, hotStreak: false, passives: [], boonCount: 0, combo: 2 }),
    run: (bn) => bn.setSoloWeapon(weaponId),
  }], { channels: 2 });

const probeHyperCascade = async (cfg: AudioConfig, songId: SongId): Promise<HyperCascadeAudit> => {
  const metrics = await measureScript(makeFullSongConfig(cfg, songId), 3.4, 3.2, [
    { at: 0, mood: activeBattleMood('meadow', { battlePhase: 'battle', foeHp: 0.25, combo: 8, hotStreak: true, weapons: ['blast-powder', 'rainbow-charm', 'prismatic-ray', 'amplifier-coil'], weaponLevels: { 'blast-powder': 3, 'rainbow-charm': 3, 'prismatic-ray': 3, 'amplifier-coil': 3 } }) },
    {
      at: 0.85,
      run: (bn) => bn.stretch(() => {
        bn.payout({ combo: 8, tier: 3, rainbow: true });
        SFX_HYPER_CASCADE_WEAPONS.forEach((wid, idx) => bn.fire(wid, idx + 1, 0, idx % 2 === 0 ? 3 : 4));
        bn.cue('blast', { slot: 1, amount: 18 }); bn.cue('fire', { slot: 2, amount: 8 }); bn.cue('ricochet', { slot: 3, amount: 10 });
        bn.cue('coins', { slot: 4, amount: 6 }); bn.cue('multSlam', { slot: 6, amount: 3 }); bn.cue('register', { slot: 8, amount: 1 });
      }),
    },
  ], { sr: 44100, channels: 2 });
  return { songId, metrics, clipped: metrics.peakDb >= -0.8 };
};

const buildWeaponSongStats = (weapons: readonly WeaponSfxBalanceRow[], cueSong: SynthwaveSongId, useAfter: boolean): WeaponSongSummaryStats[] => [
  summarizeWeaponSongStats('classic', 1, weapons.map((w) => (useAfter ? (w.afterClassicSting ?? w.classicSting) : w.classicSting))),
  ...SYNTHWAVE_SONG_IDS.map((sid) => summarizeWeaponSongStats(sid, 1, weapons.map((w) => (useAfter ? (w.afterSynthwaveStingsLv1?.[sid] ?? w.synthwaveStingsLv1[sid]) : w.synthwaveStingsLv1[sid])))),
  summarizeWeaponSongStats(cueSong, 3, weapons.map((w) => (useAfter ? (w.afterSynthwaveStingLv3 ?? w.synthwaveStingLv3) : w.synthwaveStingLv3))),
];
const buildCueStats = (cues: readonly CueBalanceRow[], pick: (c: CueBalanceRow) => LoudnessMetrics) =>
  summarizeTierStats(cues.map((c) => ({ tier: c.tier, targetLufs: c.targetLufs, metrics: pick(c) })));

export const runSfxLoudnessBalance = async (opts: SfxLoudnessBalanceOptions = {}): Promise<SfxLoudnessBalanceResult> => {
  const mode = opts.mode ?? 'audit', base = deepClone(opts.baseConfig ?? FACTORY_AUDIO_CONFIG), includeRiffs = opts.includeRiffs ?? true;
  const cueSong: SynthwaveSongId = opts.cueSynthwaveSong ?? 'cloudline-drift', brightSong: SynthwaveSongId = opts.brightSynthwaveSong ?? 'velvet-guillotine';
  const weaponClassicTarget = opts.targets?.weaponClassicLufs ?? DEFAULT_SFX_LOUDNESS_TARGETS.weaponClassicLufs;
  const weaponSynthwaveTarget = opts.targets?.weaponSynthwaveLufs ?? DEFAULT_SFX_LOUDNESS_TARGETS.weaponSynthwaveLufs;
  const cueTargets: Record<SfxTier, number> = { ...DEFAULT_SFX_LOUDNESS_TARGETS.cueTierLufs, ...(opts.targets?.cueTierLufs ?? {}) };
  const weaponMinGain = opts.bounds?.weaponMinGain ?? 0.3, weaponMaxGain = opts.bounds?.weaponMaxGain ?? 1.95;
  const cueMinGain = opts.bounds?.cueMinGain ?? 0.25, cueMaxGain = opts.bounds?.cueMaxGain ?? 1.95, cuePeakCeilingDb = opts.bounds?.cuePeakCeilingDb ?? -1.2;

  if (!getOfflineCtor()) {
    return {
      ok: false, error: 'OfflineAudioContext is unavailable in this environment.', mode, config: base,
      songBeds: [], cues: [], weapons: [], variantAudits: [], hyperCascadeBefore: [],
      beforeCueTierStatsClassic: [], beforeCueTierStatsSynthwave: [], beforeWeaponSongStats: [],
      calibratedCueGains: Object.fromEntries(CUE_NAMES.map((c) => [c, base.cues[c]?.gain ?? 1])) as Record<CueName, number>,
      calibratedWeaponGains: Object.fromEntries(Object.keys(WEAPON_VOICES).map((w) => [w, base.weapons[w]?.gain ?? 1])),
    };
  }

  const weaponIds = Object.keys(WEAPON_VOICES);
  const totalSteps = SONG_IDS.length * 2 + CUE_NAMES.length + weaponIds.length + (mode === 'solve' ? CUE_NAMES.length + weaponIds.length + SONG_IDS.length : 0);
  let done = 0;
  const tick = (stage: string) => { done += 1; opts.onProgress?.({ stage, done, total: totalSteps }); };

  const songBeds: SongBedAudit[] = [];
  for (const songId of SONG_IDS) {
    const cfg = makeFullSongConfig(base, songId);
    const bedMood = activeBattleMood('meadow', { battlePhase: 'battle', foeHp: 0.45, combo: 4, hotStreak: false, weapons: [] });
    const withWepMood = activeBattleMood('meadow', { battlePhase: 'battle', foeHp: 0.45, combo: 4, hotStreak: false, weapons: ['blast-powder', 'rainbow-charm', 'mending-charm'], weaponLevels: { 'blast-powder': 2, 'rainbow-charm': 2, 'mending-charm': 2 } });
    songBeds.push({ songId, bedOnly: await measureScript(cfg, 6.8, 6.5, [{ at: 0, mood: bedMood }], { channels: 2 }), battleWithWeapons: await measureScript(cfg, 6.8, 6.5, [{ at: 0, mood: withWepMood }], { channels: 2 }) });
    tick(`Measured song bed: ${songId}`);
  }

  const next = deepClone(base), cues: CueBalanceRow[] = [];
  for (let i = 0; i < CUE_NAMES.length; i++) {
    const cueName = CUE_NAMES[i], cueCfg = base.cues[cueName], tier = cueCfg?.tier ?? 'B', curGain = cueCfg?.gain ?? 1, targetLufs = cueTargets[tier];
    const p = await probeCueTriple(base, cueName, cueSong, brightSong);
    const afterGain = mode === 'solve' ? solvePeakCappedCueGain(curGain, p.combined, targetLufs, p.maxPeak, cueMinGain, cueMaxGain, cuePeakCeilingDb, 12, false) : curGain;
    const deltaDb = mode === 'solve' ? dbRatio(afterGain, curGain) : 0;
    if (mode === 'solve' && next.cues[cueName]) next.cues[cueName].gain = afterGain;
    cues.push({ cue: cueName, tier, beforeGain: curGain, afterGain, deltaDb, targetLufs, classicMetrics: p.classic, synthwaveMetrics: p.synth, brightSynthwaveMetrics: p.bright, combinedEffectiveLufs: p.combined });
    tick(`Probed cue (${i + 1}/${CUE_NAMES.length}): ${cueName}`);
    if (i % 8 === 7) await yieldToUi();
  }

  const weapons: WeaponSfxBalanceRow[] = [];
  for (let i = 0; i < weaponIds.length; i++) {
    const id = weaponIds[i], wCfg = base.weapons[id], curGain = wCfg?.gain ?? 1;
    const stings = await probeWeaponAllSongs(base, id, cueSong);
    const classicRiff = includeRiffs ? await probeSingleWeaponRiff(base, 'classic', id) : undefined;
    const synthwaveRiff = includeRiffs ? await probeSingleWeaponRiff(base, cueSong, id) : undefined;
    let afterGain = curGain, deltaDb = 0;
    if (mode === 'solve') {
      const synthEffs = SYNTHWAVE_SONG_IDS.map((sid) => stings.synthwaveStingsLv1[sid].effectiveLufs).filter((v) => v > -85);
      const synthMeanEff = synthEffs.length ? synthEffs.reduce((a, b) => a + b, 0) / synthEffs.length : -100;
      const classicErr = stings.classicSting.effectiveLufs > -85 ? weaponClassicTarget - stings.classicSting.effectiveLufs : 0;
      const synthErr = synthMeanEff > -85 ? weaponSynthwaveTarget - synthMeanEff : classicErr;
      afterGain = round2(clamp(curGain * Math.pow(10, clamp(classicErr * 0.45 + synthErr * 0.55, -12, 12) / 20), weaponMinGain, weaponMaxGain));
      deltaDb = dbRatio(afterGain, curGain);
      if (next.weapons[id]) next.weapons[id].gain = afterGain;
    }
    weapons.push({ weaponId: id, role: classifyWeaponRole(id), inst: wCfg?.inst ?? WEAPON_VOICES[id].inst, drum: wCfg?.drum ?? WEAPON_VOICES[id].drum ?? '', beforeGain: curGain, afterGain, deltaDb, ...stings, classicRiff, synthwaveRiff });
    tick(`Probed weapon (${i + 1}/${weaponIds.length}): ${id}`);
    if (i % 4 === 3) await yieldToUi();
  }

  const variantAudits: VariantCueAudit[] = [];
  for (const [cue, dur] of [['star', 1.6], ['multSlam', 1.3]] as const) {
    for (const amt of [1, 2, 3]) {
      variantAudits.push({ label: `${cue}@${amt}`, classic: await probeSingleCue(base, 'classic', cue, { slot: 0, amount: amt }, dur), synthwave: await probeSingleCue(base, cueSong, cue, { slot: 0, amount: amt }, dur) });
    }
  }
  for (const tier of [0, 1, 2, 3]) {
    const runPayout = (songId: SongId) => measureScript(makeIsolatedSfxConfig(base, songId), 1.2, 1.0, [{ at: 0, mood: ISOLATED_MOOD, run: (bn) => bn.payout({ combo: tier * 3 + 1, tier, rainbow: tier === 3 }) }], { channels: 2, shortSignal: true });
    variantAudits.push({ label: `payout@T${tier}${tier === 3 ? '+rainbow' : ''}`, classic: await runPayout('classic'), synthwave: await runPayout(cueSong) });
  }

  const hyperCascadeBefore: HyperCascadeAudit[] = [];
  for (const songId of SONG_IDS) { hyperCascadeBefore.push(await probeHyperCascade(base, songId)); tick(`Probed Hyper-Cascade (before): ${songId}`); }
  const beforeCueTierStatsClassic = buildCueStats(cues, (c) => c.classicMetrics);
  const beforeCueTierStatsSynthwave = buildCueStats(cues, (c) => c.synthwaveMetrics);
  const beforeWeaponSongStats = buildWeaponSongStats(weapons, cueSong, false);

  let hyperCascadeAfter: HyperCascadeAudit[] | undefined, afterCueTierStatsClassic: TierSummaryStats[] | undefined;
  let afterCueTierStatsSynthwave: TierSummaryStats[] | undefined, afterWeaponSongStats: WeaponSongSummaryStats[] | undefined;

  if (mode === 'solve') {
    for (let i = 0; i < cues.length; i++) {
      const row = cues[i];
      let p = await probeCueTriple(next, row.cue, cueSong, brightSong);
      if (Math.abs(p.combined - row.targetLufs) >= 0.6) {
        const nextG = solvePeakCappedCueGain(row.afterGain, p.combined, row.targetLufs, p.maxPeak, cueMinGain, cueMaxGain, cuePeakCeilingDb, 8, true);
        if (Math.abs(nextG - row.afterGain) >= 0.01 && next.cues[row.cue]) {
          row.afterGain = nextG; row.deltaDb = dbRatio(nextG, row.beforeGain); next.cues[row.cue].gain = nextG;
          p = await probeCueTriple(next, row.cue, cueSong, brightSong);
        }
      }
      row.afterClassicMetrics = p.classic; row.afterSynthwaveMetrics = p.synth; row.afterBrightSynthwaveMetrics = p.bright;
      tick(`Verified cue (${i + 1}/${cues.length}): ${row.cue}`);
      if (i % 8 === 7) await yieldToUi();
    }
    for (let i = 0; i < weapons.length; i++) {
      const row = weapons[i], after = await probeWeaponAllSongs(next, row.weaponId, cueSong);
      row.afterClassicSting = after.classicSting; row.afterSynthwaveStingsLv1 = after.synthwaveStingsLv1; row.afterSynthwaveStingLv3 = after.synthwaveStingLv3;
      tick(`Verified weapon (${i + 1}/${weapons.length}): ${row.weaponId}`);
      if (i % 4 === 3) await yieldToUi();
    }
    hyperCascadeAfter = [];
    for (const songId of SONG_IDS) { hyperCascadeAfter.push(await probeHyperCascade(next, songId)); tick(`Verified Hyper-Cascade (after): ${songId}`); }
    afterCueTierStatsClassic = buildCueStats(cues, (c) => c.afterClassicMetrics ?? c.classicMetrics);
    afterCueTierStatsSynthwave = buildCueStats(cues, (c) => c.afterSynthwaveMetrics ?? c.synthwaveMetrics);
    afterWeaponSongStats = buildWeaponSongStats(weapons, cueSong, true);
  }

  return {
    ok: true, mode, config: next, songBeds, cues, weapons, variantAudits, hyperCascadeBefore, hyperCascadeAfter,
    beforeCueTierStatsClassic, beforeCueTierStatsSynthwave, afterCueTierStatsClassic, afterCueTierStatsSynthwave,
    beforeWeaponSongStats, afterWeaponSongStats,
    calibratedCueGains: Object.fromEntries(cues.map((c) => [c.cue, c.afterGain])) as Record<CueName, number>,
    calibratedWeaponGains: Object.fromEntries(weapons.map((w) => [w.weaponId, w.afterGain])),
  };
};

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__trioevoSfxBalance = { runSfxLoudnessBalance, measureAudioLoudness, solveLinearGain, FACTORY_AUDIO_CONFIG };
}
