/**
 * Algorithmic Perceptual Audio Auto-Balancer (ITU-R BS.1770-4 K-Weighted LUFS).
 *
 * Isolates and offline-renders every world arrangement lead, every music stem,
 * every Armory weapon sting, and representative SFX priority-tier cues through
 * the real Web Audio synth (`renderOffline`), measures K-weighted loudness +
 * 1.8–5.2 kHz harshness/presence energy, and solves exact gain trims to hit
 * a clean psychoacoustic target mix blueprint.
 *
 * Usable both interactively in the Audio Studio (`Mixer` tab) and from CLI
 * calibration scripts (`npm run audio:autobalance`).
 */
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { band, type CueName } from './band';
import { chip, type SfxTier } from './chip';
import {
  AudioConfigStore,
  deepClone,
  FACTORY_AUDIO_CONFIG,
  withOfflineAudioConfigSync,
  type AudioConfig,
  type MusicBalanceConfig,
  type MusicLayerKey,
} from './config';
import { NO_ALERTS, type FightMood } from './director';
import { audioFlags } from './settings';
import { ARRANGEMENTS } from './songs';
import { WEAPON_VOICES } from './voices';

// ─── Pure-DSP ITU-R BS.1770-4 K-Weighting & Loudness Meter ──────────────────

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

const applyBiquad = (input: Float32Array, c: BiquadCoeffs): Float32Array => {
  const out = new Float32Array(input.length);
  const { b0, b1, b2, a1, a2 } = c;
  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    out[i] = y;
  }
  return out;
};

/** RBJ cookbook 2nd-order High-Shelf biquad (used for BS.1770 Stage 1 +4 dB head-diffraction filter). */
const makeHighShelf = (sr: number, freqHz: number, gainDb: number, q: number): BiquadCoeffs => {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.min(freqHz, sr * 0.45)) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * q);
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
  const a0 = (A + 1) - (A - 1) * cos + twoSqrtAAlpha;
  return {
    b0: (A * ((A + 1) + (A - 1) * cos + twoSqrtAAlpha)) / a0,
    b1: (-2 * A * ((A - 1) + (A + 1) * cos)) / a0,
    b2: (A * ((A + 1) + (A - 1) * cos - twoSqrtAAlpha)) / a0,
    a1: (2 * ((A - 1) - (A + 1) * cos)) / a0,
    a2: ((A + 1) - (A - 1) * cos - twoSqrtAAlpha) / a0,
  };
};

/** RBJ cookbook 2nd-order High-Pass / Low-Pass biquad. */
const makeFilter = (
  sr: number,
  type: 'highpass' | 'lowpass',
  freqHz: number,
  q = 0.7071
): BiquadCoeffs => {
  const w0 = (2 * Math.PI * Math.min(freqHz, sr * 0.45)) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * q);
  const b0 = type === 'highpass' ? (1 + cos) / 2 : (1 - cos) / 2;
  const b1 = type === 'highpass' ? -(1 + cos) : 1 - cos;
  const b2 = b0;
  const a0 = 1 + alpha;
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
};

/**
 * ITU-R BS.1770-4 two-stage K-weighting cascade:
 *   Stage 1: +4.0 dB high-shelf @ 1681.97 Hz (Q = 0.7072)
 *   Stage 2: RLB high-pass @ 38.14 Hz (Q = 0.5003)
 */
export const applyKWeighting = (samples: Float32Array, sr: number): Float32Array => {
  const stage1 = applyBiquad(samples, makeHighShelf(sr, 1681.974, 4.0, 0.707175));
  return applyBiquad(stage1, makeFilter(sr, 'highpass', 38.135, 0.500327));
};

/** 1.8–5.2 kHz ear-sensitivity / presence band isolator (detects piercing square leads & bells). */
export const applyPresenceBand = (samples: Float32Array, sr: number): Float32Array => {
  const hp = applyBiquad(samples, makeFilter(sr, 'highpass', 1800, 0.7071));
  return applyBiquad(hp, makeFilter(sr, 'lowpass', Math.min(5200, sr * 0.45), 0.7071));
};

export interface LoudnessMetrics {
  /** Integrated ITU-R BS.1770 K-weighted loudness in LUFS (-100 when silent). */
  lufs: number;
  /** Loudness inside the 1.8–5.2 kHz ear-fatigue presence band (LUFS). */
  presenceLufs: number;
  /** Excess high-mid harshness penalty (dB >= 0) when presence band dominates broadband energy. */
  harshnessDb: number;
  /** Perceptually adjusted loudness = lufs + 0.35 * harshnessDb (used by solver). */
  effectiveLufs: number;
  /** Sample peak amplitude in dBFS. */
  peakDb: number;
  /** Peak-to-loudness crest ratio in dB. */
  crestDb: number;
}

const SILENT_METRICS: LoudnessMetrics = {
  lufs: -100,
  presenceLufs: -100,
  harshnessDb: 0,
  effectiveLufs: -100,
  peakDb: -100,
  crestDb: 0,
};

const gatedLufsFromFiltered = (
  filteredChannels: Float32Array[],
  sr: number,
  shortSignal: boolean
): number => {
  const len = filteredChannels[0]?.length ?? 0;
  if (len === 0) return -100;

  const blockSamples = Math.max(64, Math.round(sr * (shortSignal ? 0.04 : 0.4)));
  const hopSamples = Math.max(32, Math.round(blockSamples * (shortSignal ? 0.5 : 0.25)));
  const absGateLufs = shortSignal ? -56 : -70;

  const blockEnergies: number[] = [];
  if (len <= blockSamples) {
    let sumSq = 0;
    for (const ch of filteredChannels) {
      let chSum = 0;
      for (let i = 0; i < len; i++) chSum += ch[i] * ch[i];
      sumSq += chSum / len;
    }
    if (sumSq > 1e-12) blockEnergies.push(sumSq);
  } else {
    for (let start = 0; start + blockSamples <= len; start += hopSamples) {
      let sumSq = 0;
      for (const ch of filteredChannels) {
        let chSum = 0;
        for (let i = start; i < start + blockSamples; i++) chSum += ch[i] * ch[i];
        sumSq += chSum / blockSamples;
      }
      const blkLufs = sumSq > 1e-12 ? -0.691 + 10 * Math.log10(sumSq) : -100;
      if (blkLufs > absGateLufs) blockEnergies.push(sumSq);
    }
  }

  if (blockEnergies.length === 0) return -100;

  // Relative gate: -10 LU below ungated average (for short signals, -8 LU keeps focus on main transient/body)
  let mean1 = 0;
  for (let i = 0; i < blockEnergies.length; i++) mean1 += blockEnergies[i];
  mean1 /= blockEnergies.length;
  const relThreshold = mean1 * Math.pow(10, (shortSignal ? -8 : -10) / 10);

  let sum2 = 0;
  let count2 = 0;
  for (let i = 0; i < blockEnergies.length; i++) {
    if (blockEnergies[i] >= relThreshold) {
      sum2 += blockEnergies[i];
      count2 += 1;
    }
  }
  const finalEnergy = count2 > 0 ? sum2 / count2 : mean1;
  return finalEnergy > 1e-12 ? -0.691 + 10 * Math.log10(finalEnergy) : -100;
};

/** Measure ITU-R BS.1770 K-weighted LUFS, 1.8–5.2 kHz presence energy, harshness penalty, and peak dBFS. */
export const measureAudioLoudness = (
  channels: Float32Array[],
  sr: number,
  opts: { shortSignal?: boolean } = {}
): LoudnessMetrics => {
  if (!channels.length || !channels[0]?.length) return SILENT_METRICS;
  const shortSignal = Boolean(opts.shortSignal);

  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak < 1e-6) return SILENT_METRICS;

  const kChannels = channels.map((ch) => applyKWeighting(ch, sr));
  const pChannels = kChannels.map((ch) => applyPresenceBand(ch, sr));

  const lufs = gatedLufsFromFiltered(kChannels, sr, shortSignal);
  if (lufs <= -90) return SILENT_METRICS;

  const presenceLufs = gatedLufsFromFiltered(pChannels, sr, shortSignal);
  // Warm balanced music typically has presenceLufs ~ 5-8 dB below broadband LUFS.
  // When presence sits within 3.5 dB of broadband LUFS (e.g. bright square wave / harsh bell), add harshness penalty.
  const harshnessDb = Math.max(0, Math.min(8, presenceLufs - lufs + 3.5));
  const effectiveLufs = lufs + 0.35 * harshnessDb;
  const peakDb = 20 * Math.log10(peak);
  const crestDb = peakDb - lufs;

  return {
    lufs: Math.round(lufs * 100) / 100,
    presenceLufs: Math.round(presenceLufs * 100) / 100,
    harshnessDb: Math.round(harshnessDb * 100) / 100,
    effectiveLufs: Math.round(effectiveLufs * 100) / 100,
    peakDb: Math.round(peakDb * 100) / 100,
    crestDb: Math.round(crestDb * 100) / 100,
  };
};

// ─── Target Mix Profiles ────────────────────────────────────────────────────

export type AutoBalanceProfileId = 'cardFocus' | 'arcade' | 'chill' | 'sfxPriority';

export interface AutoBalanceProfile {
  id: AutoBalanceProfileId;
  label: string;
  description: string;
  musicBusGain: number;
  sfxBusGain: number;
  ambienceBusGain: number;
  musicBalance: MusicBalanceConfig;
  /** Target effective K-weighted LUFS for every world's solo lead melody. */
  worldLeadTargetLufs: number;
  /** Target effective K-weighted LUFS for each solo music stem in a full battle arrangement. */
  stemTargetsLufs: Record<MusicLayerKey, number>;
  /** Target effective K-weighted LUFS for every Armory weapon sting. */
  weaponStingTargetLufs: number;
  /** Target effective K-weighted LUFS for representative cues in each SFX priority tier. */
  sfxTierTargetsLufs: Record<SfxTier, number>;
}

export const AUTO_BALANCE_PROFILES: Record<AutoBalanceProfileId, AutoBalanceProfile> = {
  cardFocus: {
    id: 'cardFocus',
    label: 'Card-Focus Balanced',
    description:
      'Tucks the lead melody comfortably behind rhythm & SFX so card scanning feels effortless while every biome & weapon sits at matched perceptual loudness.',
    musicBusGain: 0.32,
    sfxBusGain: 0.6,
    ambienceBusGain: 0.1,
    musicBalance: {
      pocketHz: 2900,
      pocketQ: 1.0,
      pocketGainDb: -2.5,
      chipLeadLpfHz: 4200,
      chipLeadTame: 0.72,
      leadStackDuck: 0.45,
    },
    worldLeadTargetLufs: -29.5,
    stemTargetsLufs: {
      lead: -29.5,
      worldColour: -35.5,
      counter: -34.0,
      bass: -25.5,
      subBass: -31.0,
      arp: -35.0,
      pad: -31.5,
      drums: -25.5,
      weaponRiffs: -28.5,
      evolutionLayer: -27.5,
    },
    weaponStingTargetLufs: -31.5,
    sfxTierTargetsLufs: {
      S: -16.0,
      A: -17.5,
      B: -28.0,
      C: -36.5,
    },
  },
  arcade: {
    id: 'arcade',
    label: 'Balanced Arcade',
    description:
      'Punchier classic-chiptune melody presence (+2.2 dB lead, brighter pulse filter) while keeping all 10 worlds & 64 weapons leveled without ear spikes.',
    musicBusGain: 0.36,
    sfxBusGain: 0.6,
    ambienceBusGain: 0.1,
    musicBalance: {
      pocketHz: 3100,
      pocketQ: 1.0,
      pocketGainDb: -1.5,
      chipLeadLpfHz: 6000,
      chipLeadTame: 0.45,
      leadStackDuck: 0.35,
    },
    worldLeadTargetLufs: -26.8,
    stemTargetsLufs: {
      lead: -26.8,
      worldColour: -32.5,
      counter: -31.5,
      bass: -24.0,
      subBass: -29.5,
      arp: -33.0,
      pad: -30.0,
      drums: -24.0,
      weaponRiffs: -26.5,
      evolutionLayer: -25.5,
    },
    weaponStingTargetLufs: -30.0,
    sfxTierTargetsLufs: {
      S: -15.5,
      A: -17.0,
      B: -27.0,
      C: -35.5,
    },
  },
  chill: {
    id: 'chill',
    label: 'Chill / Low-Fatigue',
    description:
      'Extra-warm lead filter (3.2 kHz), deeper midrange pocket (-3.5 dB), and relaxed lead level for long comfortable card sessions.',
    musicBusGain: 0.28,
    sfxBusGain: 0.55,
    ambienceBusGain: 0.11,
    musicBalance: {
      pocketHz: 2700,
      pocketQ: 0.9,
      pocketGainDb: -3.5,
      chipLeadLpfHz: 3200,
      chipLeadTame: 0.85,
      leadStackDuck: 0.55,
    },
    worldLeadTargetLufs: -32.5,
    stemTargetsLufs: {
      lead: -32.5,
      worldColour: -38.0,
      counter: -36.5,
      bass: -27.5,
      subBass: -32.5,
      arp: -37.0,
      pad: -33.0,
      drums: -27.5,
      weaponRiffs: -31.0,
      evolutionLayer: -30.0,
    },
    weaponStingTargetLufs: -33.5,
    sfxTierTargetsLufs: {
      S: -18.0,
      A: -19.5,
      B: -30.0,
      C: -38.0,
    },
  },
  sfxPriority: {
    id: 'sfxPriority',
    label: 'SFX & Combat Priority',
    description:
      'Steps the entire soundtrack back so card taps, parries, weapon stings, and hazard alerts command maximum clarity.',
    musicBusGain: 0.25,
    sfxBusGain: 0.64,
    ambienceBusGain: 0.08,
    musicBalance: {
      pocketHz: 2800,
      pocketQ: 0.9,
      pocketGainDb: -3.5,
      chipLeadLpfHz: 3800,
      chipLeadTame: 0.78,
      leadStackDuck: 0.5,
    },
    worldLeadTargetLufs: -33.0,
    stemTargetsLufs: {
      lead: -33.0,
      worldColour: -38.5,
      counter: -37.0,
      bass: -28.5,
      subBass: -33.5,
      arp: -37.5,
      pad: -34.0,
      drums: -28.5,
      weaponRiffs: -31.5,
      evolutionLayer: -30.5,
    },
    weaponStingTargetLufs: -30.5,
    sfxTierTargetsLufs: {
      S: -15.0,
      A: -16.5,
      B: -26.5,
      C: -35.0,
    },
  },
};

export const AUTO_BALANCE_PROFILE_IDS: readonly AutoBalanceProfileId[] = [
  'cardFocus',
  'arcade',
  'chill',
  'sfxPriority',
];

// ─── Pure Gain Solver Helper ────────────────────────────────────────────────

export const solveLinearGain = (
  currentGain: number,
  measuredEffectiveLufs: number,
  targetLufs: number,
  minGain: number,
  maxGain: number,
  maxStepDb = 14
): { nextGain: number; deltaDb: number } => {
  if (measuredEffectiveLufs <= -85 || currentGain <= 0) {
    return { nextGain: currentGain, deltaDb: 0 };
  }
  const rawDeltaDb = Math.max(-maxStepDb, Math.min(maxStepDb, targetLufs - measuredEffectiveLufs));
  const nextRaw = currentGain * Math.pow(10, rawDeltaDb / 20);
  const nextGain = Math.round(Math.max(minGain, Math.min(maxGain, nextRaw)) * 1000) / 1000;
  const appliedDb = currentGain > 0 && nextGain > 0 ? 20 * Math.log10(nextGain / currentGain) : 0;
  return {
    nextGain,
    deltaDb: Math.round(appliedDb * 100) / 100,
  };
};

// ─── Offline Rendering Primitives ───────────────────────────────────────────

const CALIBRATION_SR = 22050;
const WORLD_KEYS = Object.keys(ARRANGEMENTS);
const STEM_KEYS: readonly MusicLayerKey[] = [
  'lead',
  'worldColour',
  'counter',
  'bass',
  'subBass',
  'arp',
  'pad',
  'drums',
  'weaponRiffs',
  'evolutionLayer',
];

const TIER_REFERENCE_CUES: Record<SfxTier, readonly CueName[]> = {
  S: ['perfectParry', 'hurt'],
  A: ['bigHit', 'blast'],
  B: ['coins', 'heal'],
  C: ['tap', 'armed'],
};

const yieldToUi = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const getOfflineCtor = (): (typeof OfflineAudioContext) | null => {
  const g = globalThis as unknown as {
    OfflineAudioContext?: typeof OfflineAudioContext;
    window?: { OfflineAudioContext?: typeof OfflineAudioContext };
  };
  return g.OfflineAudioContext ?? g.window?.OfflineAudioContext ?? null;
};

const extractChannels = (buf: AudioBuffer): Float32Array[] => {
  const out: Float32Array[] = [];
  for (let c = 0; c < buf.numberOfChannels; c++) {
    out.push(buf.getChannelData(c));
  }
  return out;
};

/** Render an arbitrary scripted schedule offline under `probeCfg` (isolated from live UI & hardware AudioContext). */
const renderProbe = async (
  probeCfg: AudioConfig,
  seconds: number,
  schedule: (b: typeof band) => void,
  sr = CALIBRATION_SR
): Promise<Float32Array[] | null> => {
  const OfflineCtor = getOfflineCtor();
  if (!OfflineCtor) return null;

  const ctx = withOfflineAudioConfigSync(probeCfg, () => {
    const offlineCtx = new OfflineCtor(1, Math.max(1024, Math.ceil((seconds + 0.35) * sr)), sr);
    const restore = chip.useContext(offlineCtx);
    const was = { ...audioFlags };
    audioFlags.music = true;
    audioFlags.sfx = true;
    try {
      schedule(band);
      return offlineCtx;
    } finally {
      Object.assign(audioFlags, was);
      restore();
    }
  });
  const rendered = await ctx.startRendering();
  return extractChannels(rendered);
};

const makeUnityClone = (cfg: AudioConfig): AudioConfig => {
  const copy = deepClone(cfg);
  copy.volumes = { master: 1, music: 1, sfx: 1, ambience: 1 };
  // Calibrate the 10 classic world arrangements, stems, and weapon stings cleanly against the frozen classic score
  copy.soundtrack.activeSong = 'classic';
  return copy;
};

const soloMusicLayerConfig = (base: AudioConfig, soloKey: MusicLayerKey): AudioConfig => {
  const copy = makeUnityClone(base);
  for (const k of STEM_KEYS) {
    copy.musicLayers.layers[k].enabled = k === soloKey;
  }
  // Mute status/alert overlays (heartbeat, clock ticks, finisher timpani roll, frozen shimmer) so solo stem probes are 100% pure
  copy.statuses.heartbeat.enabled = false;
  copy.statuses.clockTick.enabled = false;
  copy.statuses.clockRace.enabled = false;
  copy.statuses.finisherRoll.enabled = false;
  copy.statuses.frozen.enabled = false;
  for (const ak of Object.keys(copy.statuses.alerts) as (keyof typeof copy.statuses.alerts)[]) {
    copy.statuses.alerts[ak].enabled = false;
  }
  return copy;
};

const activeBattleMood = (arrangement: string, extra: Partial<FightMood> = {}): FightMood => ({
  arrangement,
  boss: arrangement === 'boss',
  status: 'playing',
  paused: false,
  hearts: 4,
  maxHearts: 4,
  timeLeft: 120,
  timeTotal: 120,
  foeHp: 0.4,
  wave: 0,
  waves: 2,
  combo: 5,
  hotStreak: true,
  evolutions: [],
  evolutionEndsMs: Infinity,
  idleMs: 0,
  frozen: false,
  weapons: ['blast-powder', 'rainbow-charm', 'mending-charm'],
  alerts: NO_ALERTS,
  ...extra,
});

// ─── Calibration Report Types ───────────────────────────────────────────────

export interface WorldBalanceRow {
  world: string;
  beforeLufs: number;
  beforeEffectiveLufs: number;
  afterEstimatedLufs: number;
  beforeLeadVol: number;
  afterLeadVol: number;
  deltaDb: number;
}

export interface StemBalanceRow {
  stem: MusicLayerKey;
  beforeLufs: number;
  beforeEffectiveLufs: number;
  targetLufs: number;
  beforeGain: number;
  afterGain: number;
  deltaDb: number;
}

export interface TierBalanceRow {
  tier: SfxTier;
  beforeLufs: number;
  targetLufs: number;
  beforeGain: number;
  afterGain: number;
  deltaDb: number;
}

export interface WeaponBalanceRow {
  weaponId: string;
  beforeLufs: number;
  beforeEffectiveLufs: number;
  beforeGain: number;
  afterGain: number;
  deltaDb: number;
}

export interface FullMixAudit {
  meadowLeadLufs: number;
  meadowBedLufs: number;
  meadowLeadToBedDb: number;
  battleFullLufs: number;
  battlePeakDb: number;
  battleHarshnessDb: number;
  worldLeadSpreadDb: number;
}

export interface AutoBalanceProgress {
  stage: string;
  done: number;
  total: number;
}

export interface AutoBalanceOptions {
  profile?: AutoBalanceProfileId;
  /** Starting configuration to calibrate (defaults to active draft). */
  baseConfig?: AudioConfig;
  /** 'mix' calibrates worlds + stems + SFX tiers (~1.5s); 'full' also calibrates all 60 Armory weapons (~3.5s). */
  scope?: 'mix' | 'full';
  /** Optional progress callback for Studio UI meter. */
  onProgress?: (p: AutoBalanceProgress) => void;
}

export interface AutoBalanceResult {
  ok: boolean;
  error?: string;
  profileId: AutoBalanceProfileId;
  scope: 'mix' | 'full';
  config: AudioConfig;
  worlds: WorldBalanceRow[];
  stems: StemBalanceRow[];
  tiers: TierBalanceRow[];
  weapons: WeaponBalanceRow[];
  beforeAudit: FullMixAudit;
  afterAudit: FullMixAudit;
  summaryText: string;
}

const fmtDb = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`;

const measureFullMixAudit = async (cfg: AudioConfig): Promise<FullMixAudit> => {
  const unity = makeUnityClone(cfg);

  // Measure meadow lead solo vs meadow non-lead bed
  const leadSoloCfg = soloMusicLayerConfig(unity, 'lead');
  const bedOnlyCfg = makeUnityClone(cfg);
  bedOnlyCfg.musicLayers.layers.lead.enabled = false;

  const leadCh = await renderProbe(leadSoloCfg, 3.6, (b) => {
    b.renderScript(3.4, [{ at: 0, mood: activeBattleMood('meadow') }], 0.05);
  });
  const bedCh = await renderProbe(bedOnlyCfg, 3.6, (b) => {
    b.renderScript(3.4, [{ at: 0, mood: activeBattleMood('meadow') }], 0.05);
  });
  const fullCh = await renderProbe(unity, 4.2, (b) => {
    b.renderScript(
      4.0,
      [
        { at: 0, mood: activeBattleMood('meadow') },
        { at: 1.5, run: (bn) => bn.payout({ combo: 4, tier: 1 }) },
        { at: 2.6, run: (bn) => bn.cue('bigHit', { slot: 2 }) },
      ],
      0.05
    );
  });

  // Measure min/max spread across all 10 world arrangements
  const worldEffs: number[] = [];
  for (const w of WORLD_KEYS) {
    const ch = await renderProbe(leadSoloCfg, 3.0, (b) => {
      if (ARRANGEMENTS[w]?.style === 'battle') {
        b.renderScript(2.8, [{ at: 0, mood: activeBattleMood(w, { weapons: [] }) }], 0.05);
      } else {
        b.renderPassage([{ arrangement: w, bars: 2 }], 0.05);
      }
    });
    if (ch) {
      const m = measureAudioLoudness(ch, CALIBRATION_SR);
      if (m.effectiveLufs > -80) worldEffs.push(m.effectiveLufs);
    }
  }

  const leadM = leadCh ? measureAudioLoudness(leadCh, CALIBRATION_SR) : SILENT_METRICS;
  const bedM = bedCh ? measureAudioLoudness(bedCh, CALIBRATION_SR) : SILENT_METRICS;
  const fullM = fullCh ? measureAudioLoudness(fullCh, CALIBRATION_SR) : SILENT_METRICS;
  const spread =
    worldEffs.length >= 2 ? Math.max(...worldEffs) - Math.min(...worldEffs) : 0;

  return {
    meadowLeadLufs: leadM.effectiveLufs,
    meadowBedLufs: bedM.effectiveLufs,
    meadowLeadToBedDb: Math.round((leadM.effectiveLufs - bedM.effectiveLufs) * 100) / 100,
    battleFullLufs: fullM.lufs,
    battlePeakDb: fullM.peakDb,
    battleHarshnessDb: fullM.harshnessDb,
    worldLeadSpreadDb: Math.round(spread * 100) / 100,
  };
};

/**
 * Run the full ITU-R BS.1770 K-weighted perceptual auto-balance solver offline.
 * Preserves the user's player volume sliders (`volumes.*`) untouched.
 */
export const runAutoBalance = async (
  opts: AutoBalanceOptions = {}
): Promise<AutoBalanceResult> => {
  const profileId: AutoBalanceProfileId = opts.profile ?? 'cardFocus';
  const scope: 'mix' | 'full' = opts.scope ?? 'mix';
  const profile = AUTO_BALANCE_PROFILES[profileId];
  const base = deepClone(opts.baseConfig ?? AudioConfigStore.getDraft());
  const preservedVolumes = deepClone(base.volumes);

  if (!getOfflineCtor()) {
    return {
      ok: false,
      error: 'OfflineAudioContext is unavailable in this environment (run in a browser or Web build).',
      profileId,
      scope,
      config: base,
      worlds: [],
      stems: [],
      tiers: [],
      weapons: [],
      beforeAudit: {
        meadowLeadLufs: -100,
        meadowBedLufs: -100,
        meadowLeadToBedDb: 0,
        battleFullLufs: -100,
        battlePeakDb: -100,
        battleHarshnessDb: 0,
        worldLeadSpreadDb: 0,
      },
      afterAudit: {
        meadowLeadLufs: -100,
        meadowBedLufs: -100,
        meadowLeadToBedDb: 0,
        battleFullLufs: -100,
        battlePeakDb: -100,
        battleHarshnessDb: 0,
        worldLeadSpreadDb: 0,
      },
      summaryText: 'OfflineAudioContext unavailable.',
    };
  }

  const weaponIds = scope === 'full' ? Object.keys(WEAPON_VOICES) : [];
  const totalSteps =
    1 + // before audit
    WORLD_KEYS.length +
    (STEM_KEYS.length - 1) + // lead stem anchored at 1.0 (calibrated per-world via leadVol)
    4 + // SFX tiers
    weaponIds.length +
    1; // after audit
  let done = 0;
  const tickProgress = (stage: string) => {
    done += 1;
    opts.onProgress?.({ stage, done, total: totalSteps });
  };

  // 0. Measure BEFORE audit on the user's current config
  opts.onProgress?.({ stage: 'Measuring current mix baseline…', done: 0, total: totalSteps });
  const beforeAudit = await measureFullMixAudit(base);
  tickProgress('Measured current mix baseline');

  // Working candidate config starts from base with the profile's bus gains & psychoacoustic DSP settings
  const next = deepClone(base);
  next.buses.musicBusGain = profile.musicBusGain;
  next.buses.sfxBusGain = profile.sfxBusGain;
  next.buses.ambienceBusGain = profile.ambienceBusGain;
  next.musicBalance = deepClone(profile.musicBalance);
  // Anchor lead stem gain at 1.0 so every world's lead is equalized via arrangements[w].leadVol
  next.musicLayers.layers.lead.gain = 1;

  // 1. Calibrate all 10 World Arrangements' leads to matched perceptual LUFS
  const worlds: WorldBalanceRow[] = [];
  for (const world of WORLD_KEYS) {
    const arrCfg = next.arrangements[world];
    if (!arrCfg) continue;
    const probeCfg = soloMusicLayerConfig(next, 'lead');
    const isBattle = arrCfg.style === 'battle';
    const ch = await renderProbe(probeCfg, 3.6, (b) => {
      if (isBattle) {
        b.renderScript(3.4, [{ at: 0, mood: activeBattleMood(world, { weapons: [] }) }], 0.05);
      } else {
        b.renderPassage([{ arrangement: world, bars: 2 }], 0.05);
      }
    });
    const m = ch ? measureAudioLoudness(ch, CALIBRATION_SR) : SILENT_METRICS;
    const { nextGain, deltaDb } = solveLinearGain(
      arrCfg.leadVol,
      m.effectiveLufs,
      profile.worldLeadTargetLufs,
      0.1,
      0.95
    );
    worlds.push({
      world,
      beforeLufs: m.lufs,
      beforeEffectiveLufs: m.effectiveLufs,
      afterEstimatedLufs: Math.round((m.effectiveLufs + deltaDb) * 100) / 100,
      beforeLeadVol: arrCfg.leadVol,
      afterLeadVol: nextGain,
      deltaDb,
    });
    arrCfg.leadVol = nextGain;
    tickProgress(`Calibrated world lead: ${world}`);
    if (done % 3 === 0) await yieldToUi();
  }

  // 2. Calibrate SFX Priority Tiers (S / A / B / C) & optional 64 Weapons BEFORE weaponRiffs/evolutionLayer stems
  const TIER_BOUNDS: Record<SfxTier, [number, number]> = {
    S: [0.75, 1.0],
    A: [0.6, 0.9],
    B: [0.42, 0.68],
    C: [0.28, 0.48],
  };
  const tiers: TierBalanceRow[] = [];
  for (const tier of ['S', 'A', 'B', 'C'] as const) {
    const cues = TIER_REFERENCE_CUES[tier];
    const probeCfg = makeUnityClone(next);
    // Mute music & status overlays so we measure pure SFX tier loudness
    for (const k of STEM_KEYS) probeCfg.musicLayers.layers[k].enabled = false;
    probeCfg.statuses.finisherRoll.enabled = false;
    probeCfg.statuses.heartbeat.enabled = false;
    const effs: number[] = [];
    for (const cueName of cues) {
      const ch = await renderProbe(probeCfg, 1.0, (b) => {
        b.renderScript(
          0.9,
          [
            {
              at: 0,
              mood: activeBattleMood('meadow'),
              run: (bn) => bn.cue(cueName, { slot: 2, amount: 4 }),
            },
          ],
          0.05
        );
      });
      if (ch) {
        const m = measureAudioLoudness(ch, CALIBRATION_SR, { shortSignal: true });
        if (m.effectiveLufs > -80) effs.push(m.effectiveLufs);
      }
    }
    const avgEff = effs.length ? effs.reduce((a, b) => a + b, 0) / effs.length : -100;
    const target = profile.sfxTierTargetsLufs[tier];
    const curGain = next.buses.sfxTierGains[tier];
    const [minG, maxG] = TIER_BOUNDS[tier];
    const { nextGain, deltaDb } = solveLinearGain(curGain, avgEff, target, minG, maxG);
    tiers.push({
      tier,
      beforeLufs: Math.round(avgEff * 100) / 100,
      targetLufs: target,
      beforeGain: curGain,
      afterGain: nextGain,
      deltaDb,
    });
    next.buses.sfxTierGains[tier] = nextGain;
    tickProgress(`Calibrated SFX Tier ${tier}`);
  }
  // Enforce strict monotonic SFX tier hierarchy (S > A > B > C)
  next.buses.sfxTierGains.A = Math.min(next.buses.sfxTierGains.A, Math.round((next.buses.sfxTierGains.S - 0.05) * 1000) / 1000);
  next.buses.sfxTierGains.B = Math.min(next.buses.sfxTierGains.B, Math.round((next.buses.sfxTierGains.A - 0.1) * 1000) / 1000);
  next.buses.sfxTierGains.C = Math.min(next.buses.sfxTierGains.C, Math.round((next.buses.sfxTierGains.B - 0.1) * 1000) / 1000);
  await yieldToUi();

  // 3. Optional full pass: perceptually normalize all 64 Armory weapon stings (before weaponRiffs stem calibration)
  const weapons: WeaponBalanceRow[] = [];
  if (scope === 'full') {
    const weaponProbeBase = makeUnityClone(next);
    for (const k of STEM_KEYS) weaponProbeBase.musicLayers.layers[k].enabled = false;
    weaponProbeBase.statuses.finisherRoll.enabled = false;
    weaponProbeBase.statuses.heartbeat.enabled = false;

    for (let i = 0; i < weaponIds.length; i++) {
      const id = weaponIds[i];
      const wCfg = next.weapons[id];
      if (!wCfg || !wCfg.enabled) {
        tickProgress(`Skipped muted weapon: ${id}`);
        continue;
      }
      weaponProbeBase.weapons[id] = deepClone(wCfg);
      const ch = await renderProbe(weaponProbeBase, 0.95, (b) => {
        b.renderScript(
          0.85,
          [
            {
              at: 0,
              mood: activeBattleMood('meadow'),
              run: (bn) => bn.fire(id, 2),
            },
          ],
          0.05
        );
      });
      const m = ch ? measureAudioLoudness(ch, CALIBRATION_SR, { shortSignal: true }) : SILENT_METRICS;
      const { nextGain, deltaDb } = solveLinearGain(
        wCfg.gain,
        m.effectiveLufs,
        profile.weaponStingTargetLufs,
        0.45,
        1.65,
        10
      );
      weapons.push({
        weaponId: id,
        beforeLufs: m.lufs,
        beforeEffectiveLufs: m.effectiveLufs,
        beforeGain: wCfg.gain,
        afterGain: nextGain,
        deltaDb,
      });
      wCfg.gain = nextGain;
      tickProgress(`Calibrated weapon (${i + 1}/${weaponIds.length}): ${id}`);
      if (i % 4 === 3) await yieldToUi();
    }
  }

  // 4. Calibrate all non-lead music stems solo on reference high-energy battle state (using calibrated weapon gains)
  const stems: StemBalanceRow[] = [
    {
      stem: 'lead',
      beforeLufs: worlds.find((w) => w.world === 'meadow')?.beforeLufs ?? -100,
      beforeEffectiveLufs: worlds.find((w) => w.world === 'meadow')?.beforeEffectiveLufs ?? -100,
      targetLufs: profile.stemTargetsLufs.lead,
      beforeGain: base.musicLayers.layers.lead.gain,
      afterGain: 1,
      deltaDb: 0,
    },
  ];

  const firstEvoId = WEAPON_EVOLUTIONS[0].id;
  for (const stem of STEM_KEYS) {
    if (stem === 'lead') continue;
    const layer = next.musicLayers.layers[stem];
    const probeCfg = soloMusicLayerConfig(next, stem);
    const moodExtra: Partial<FightMood> =
      stem === 'evolutionLayer'
        ? { evolutions: [firstEvoId], evolutionEndsMs: 25000, foeHp: 0.25, combo: 8 }
        : stem === 'counter'
          ? { foeHp: 0.12, combo: 8, hotStreak: true, boss: true }
          : stem === 'pad'
            ? { foeHp: 0.4, combo: 6, hearts: 3 }
            : { foeHp: 0.35, combo: 6 };

    const ch = await renderProbe(probeCfg, 3.6, (b) => {
      b.renderScript(
        3.4,
        [
          {
            at: 0,
            mood: activeBattleMood('meadow', moodExtra),
            run:
              stem === 'weaponRiffs'
                ? (bn) => {
                    bn.fire('blast-powder', 0);
                    bn.fire('rainbow-charm', 1);
                  }
                : undefined,
          },
        ],
        0.05
      );
    });
    const m = ch ? measureAudioLoudness(ch, CALIBRATION_SR) : SILENT_METRICS;
    const target = profile.stemTargetsLufs[stem];
    const { nextGain, deltaDb } = solveLinearGain(layer.gain, m.effectiveLufs, target, 0.25, 1.75);
    stems.push({
      stem,
      beforeLufs: m.lufs,
      beforeEffectiveLufs: m.effectiveLufs,
      targetLufs: target,
      beforeGain: layer.gain,
      afterGain: nextGain,
      deltaDb,
    });
    layer.gain = nextGain;
    tickProgress(`Calibrated music stem: ${stem}`);
    if (done % 3 === 0) await yieldToUi();
  }

  // Restore player's original volume sliders untouched
  next.volumes = preservedVolumes;

  // 5. Measure AFTER verification audit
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
  if (weapons.length > 0) {
    const trimmed = weapons.filter((w) => Math.abs(w.deltaDb) >= 1.0).length;
    summaryLines.push(`Weapons Normalized: ${weapons.length} measured (${trimmed} adjusted ≥1 dB)`);
  }

  return {
    ok: true,
    profileId,
    scope,
    config: next,
    worlds,
    stems,
    tiers,
    weapons,
    beforeAudit,
    afterAudit,
    summaryText: summaryLines.join('\n'),
  };
};

/**
 * Pure synchronous profile-only DSP preset preview (zero OfflineAudioContext required)
 * useful for instant tests or platforms without OfflineAudioContext.
 */
export const applyAutoBalanceDspPreset = (
  base: AudioConfig = FACTORY_AUDIO_CONFIG,
  profileId: AutoBalanceProfileId = 'cardFocus'
): AudioConfig => {
  const p = AUTO_BALANCE_PROFILES[profileId];
  const next = deepClone(base);
  next.buses.musicBusGain = p.musicBusGain;
  next.buses.sfxBusGain = p.sfxBusGain;
  next.buses.ambienceBusGain = p.ambienceBusGain;
  next.musicBalance = deepClone(p.musicBalance);
  return next;
};
