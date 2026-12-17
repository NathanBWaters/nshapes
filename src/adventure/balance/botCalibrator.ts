/**
 * PostHog -> BotProfile Behavioral Calibrator (Pure TypeScript, zero RN/fs deps).
 * Fits `calibrated_human` reaction floor, trait slope, lognormal search volatility,
 * mistake/parry rates, and Empirical-Bayes cognitive load without ever emitting PII.
 */
import { resolveLegacyWeapon } from '../data/armory';
import { LEVELS } from '../data/levels';
import { roleLabel, WEAPON_ROLES, weaponRole, type WeaponRole } from '../data/weaponRoles';
import { BOTS, type BotProfile } from '../engine/bot';
import { FOURTH_TRAIT_SCAN_RATIO } from '../engine/botProfiles';
import type { RecordedAction } from '../engine/replay';
import { mdTable, pct, signed } from './md';
import { clamp, invNormalCdf, mean, pushMap, quantile, roundN, sampleStdDev } from './stats';

export { invNormalCdf };

export interface CalibrationOptions {
  includeDev?: boolean; excludeE2eBots?: boolean; minSets?: number; minDurationMs?: number;
  excludeTutorial11?: boolean; maxHelpedSetRatio?: number; maxInterSetMs?: number;
  cognitivePriorM?: number; minWeaponFights?: number; minTimedFights?: number; source?: string;
}
export interface CalibrationAudit {
  totalRaw: number; deduped: number; kept: number; keptTimed: number;
  droppedByEvent: number; droppedByEnv: number; droppedByE2eBot: number; droppedByPractice: number;
  droppedByBug: number; droppedByTutorial: number; droppedByShort: number; droppedByCoached: number;
  recordingsParsed: number; unhintedSetsExtracted: number; afkGapsTrimmed: number;
}
export interface TraitBucketStats {
  traits: number; fights: number; sets: number; fightMedianFindSec: number; medianFindSec: number;
  meanFindSec: number; p90FindSec: number; p95FindSec: number; lognormalMu: number; lognormalSigma: number;
}
export interface CohortSummaryStats {
  fights: number; unhintedSets: number; fightMedianFindSec: number; fightMaxDroughtSec: number;
  fightDroughtRatioMedian: number; fightDroughtRatioP90: number;
  setP25Sec: number; setMedianSec: number; setMeanSec: number; setP90Sec: number; setP95Sec: number;
  lognormalMu: number; lognormalSigma: number; unforgivenMistakeRate: number; totalSlipRate: number; hintsPerSet: number;
}
export interface WeaponCognitiveLoadRow {
  weaponId: string; role: WeaponRole; fights: number; rawMult: number; shrunkMult: number;
  medianFindMs: number; droughtRatio: number; mistakeDelta: number; applied: boolean;
}
export interface RoleCognitiveLoadRow {
  role: WeaponRole; label: string; fights: number; rawMult: number; shrunkMult: number; droughtRatio: number;
}
export interface BotComparisonRow {
  name: string; secondsPerAttribute: number; baseReactionSec: number; findTimeSigma: number;
  think3TMedianSec: number; think3TMeanSec: number; think3TP95Sec: number; maxPaceMultiplier: number;
  mistakeRate: number; nearMissRate: number; hintEagerness: number; boldness: number; perfectParryWaitChance: number;
}
export interface CalibrationResult {
  generatedAt: string; source: string; audit: CalibrationAudit; profile: BotProfile;
  empirical: {
    sigmaMethod: 'recording' | 'order-statistic' | 'default';
    regressionMethod: 'linear' | 'floor-anchor' | 'default';
    allClean: CohortSummaryStats; timed: CohortSummaryStats | null;
    byTraitCount: TraitBucketStats[]; missingHighTraits: number[];
    unforgivenMistakeRate: number; totalSlipRate: number; nearMissRate: number; hintsPerSet: number;
    parries: number; perfectParries: number; perfectParryShare: number | null;
  };
  cognitiveLoad: { priorM: number; byWeapon: WeaponCognitiveLoadRow[]; byRole: RoleCognitiveLoadRow[] };
  comparison: BotComparisonRow[];
}
export interface ExtractedRecordingStats {
  unhintedInterSetMs: number[]; hintedInterSetMs: number[]; matchCount: number; invalidCount: number; hintCount: number;
}

// ─── Coercion, Parsing & Shared Cohort Stats ─────────────────────────────────

const LEVEL_META_MAP = new Map(
  LEVELS.map(l => [l.id, { traits: Math.max(1, l.rules.attributes.length), timed: typeof l.rules.timer === 'number' && l.rules.timer > 0 }])
);

const asNum = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v); if (Number.isFinite(n)) return n; }
  return null;
};
const asBool = (v: unknown): boolean =>
  typeof v === 'boolean' ? v : typeof v === 'number' ? v !== 0 : typeof v === 'string' && ['true', '1'].includes(v.trim().toLowerCase());
const asStr = (v: unknown): string | null => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : null);
const tryJson = (v: unknown): unknown => {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  if (!t.startsWith('[') && !t.startsWith('{')) return null;
  try { return JSON.parse(t); } catch { return null; }
};
const asStrArray = (v: unknown): string[] => {
  const arr = Array.isArray(v) ? v : tryJson(v);
  return Array.isArray(arr) ? arr.map(x => (typeof x === 'string' ? x.trim() : '')).filter(Boolean) : [];
};
const asNumArray = (v: unknown): number[] =>
  Array.isArray(v) ? v.map(asNum).filter((x): x is number => x !== null && x > 0) : [];

export const extractRecordingFindTimes = (rawRecording: unknown): ExtractedRecordingStats | null => {
  const obj = rawRecording && typeof rawRecording === 'object' && !Array.isArray(rawRecording) ? rawRecording : tryJson(rawRecording);
  const actions = obj && typeof obj === 'object' && Array.isArray((obj as { actions?: unknown }).actions)
    ? ((obj as { actions: RecordedAction[] }).actions) : null;
  if (!actions?.length) return null;

  const unhintedInterSetMs: number[] = [], hintedInterSetMs: number[] = [];
  let matchCount = 0, invalidCount = 0, hintCount = 0, lastSetAt = 0;
  for (const item of actions) {
    if (!item || typeof item !== 'object' || !('a' in item) || !item.a || typeof item.a !== 'object') continue;
    const at = asNum(item.at), a = item.a as Record<string, unknown>, type = asStr(a.type);
    if (type === 'MATCH') {
      matchCount += 1;
      if (at !== null) {
        const dt = at - lastSetAt;
        lastSetAt = at;
        if (dt > 0) (a.hinted === true ? hintedInterSetMs : unhintedInterSetMs).push(dt);
      }
    } else if (type === 'INVALID') invalidCount += 1;
    else if (type === 'USE_HINT') hintCount += 1;
    else if (type === 'NEXT_WAVE' && at !== null) lastSetAt = at;
  }
  return { unhintedInterSetMs, hintedInterSetMs, matchCount, invalidCount, hintCount };
};

interface NormalizedFight {
  fightId: string; playerKey: string; mode: 'adventure' | 'spire' | 'classic' | 'free_play';
  levelId: string; traits: number; timed: boolean; sets: number; mistakes: number; helpedSets: number;
  hintsUsed: number; parries: number; perfectParries: number; durationMs: number;
  medianFindMs: number | null; maxDroughtMs: number | null; diedWithHints: boolean;
  weapons: string[]; unhintedInterSetMs: number[]; hadRecording: boolean;
}

const inferMode = (p: Record<string, unknown>, levelId: string): NormalizedFight['mode'] => {
  const m = asStr(p.mode)?.toLowerCase();
  if (m === 'spire' || m === 'adventure' || m === 'classic' || m === 'free_play') return m;
  if (levelId.startsWith('spire-') || asNum(p.spire_act) !== null) return 'spire';
  return levelId.startsWith('classic-') ? 'classic' : levelId.startsWith('freeplay-') ? 'free_play' : 'adventure';
};

const inferTraitsAndTimed = (mode: NormalizedFight['mode'], levelId: string, diff: string | null) => {
  if (mode === 'spire') return { traits: 3, timed: true };
  if (mode === 'adventure') return LEVEL_META_MAP.get(levelId) ?? { traits: 3, timed: (Number(levelId.split('-')[0]) || 1) >= 2 };
  const d = (diff ?? '').toLowerCase();
  return { traits: d === 'hard' ? 5 : d === 'medium' ? 4 : 3, timed: mode === 'classic' };
};

const fightMedianMs = (f: NormalizedFight): number | null =>
  f.unhintedInterSetMs.length > 0 ? quantile(f.unhintedInterSetMs, 0.5) : f.medianFindMs;

const lognormalDist = (xs: readonly number[], rawCount: number, fallbackMu: number, fallbackSigma: number) => {
  const logs = xs.map(x => Math.log(Math.max(0.25, x)));
  return {
    p25: roundN(quantile(xs, 0.25), 3), med: roundN(quantile(xs, 0.5), 3), avg: roundN(mean(xs), 3),
    p90: roundN(quantile(xs, 0.9), 3), p95: roundN(quantile(xs, 0.95), 3),
    mu: roundN(logs.length > 0 ? mean(logs) : fallbackMu, 4),
    sigma: roundN(rawCount >= 10 ? sampleStdDev(logs) : fallbackSigma, 4),
  };
};

const summarizeCohort = (fights: readonly NormalizedFight[], maxInterSetMs: number, fallbackSigma: number): CohortSummaryStats => {
  const fightMedSecs: number[] = [], fightDroughtSecs: number[] = [], droughtRatios: number[] = [], allUnhintedSecs: number[] = [];
  let totalSets = 0, totalMistakes = 0, totalHints = 0;

  for (const f of fights) {
    totalSets += f.sets; totalMistakes += f.mistakes; totalHints += f.hintsUsed;
    const clean = f.unhintedInterSetMs.filter(ms => ms >= 250 && ms <= maxInterSetMs);
    for (const ms of clean) allUnhintedSecs.push(ms / 1000);
    const medMs = clean.length > 0 ? quantile(clean, 0.5) : f.medianFindMs;
    if (medMs !== null && medMs > 0 && medMs <= maxInterSetMs) {
      fightMedSecs.push(medMs / 1000);
      if (f.maxDroughtMs !== null && f.maxDroughtMs > 0) {
        fightDroughtSecs.push(f.maxDroughtMs / 1000);
        droughtRatios.push(f.maxDroughtMs / medMs);
      }
    }
  }
  const d = lognormalDist(allUnhintedSecs.length > 0 ? allUnhintedSecs : fightMedSecs, allUnhintedSecs.length, Math.log(3.5), fallbackSigma);
  const slip = roundN(totalMistakes / Math.max(1, totalSets + totalMistakes), 4);
  return {
    fights: fights.length, unhintedSets: allUnhintedSecs.length,
    fightMedianFindSec: roundN(quantile(fightMedSecs, 0.5), 3), fightMaxDroughtSec: roundN(quantile(fightDroughtSecs, 0.5), 3),
    fightDroughtRatioMedian: roundN(quantile(droughtRatios, 0.5), 3), fightDroughtRatioP90: roundN(quantile(droughtRatios, 0.9), 3),
    setP25Sec: d.p25, setMedianSec: d.med, setMeanSec: d.avg, setP90Sec: d.p90, setP95Sec: d.p95,
    lognormalMu: d.mu, lognormalSigma: d.sigma, unforgivenMistakeRate: slip, totalSlipRate: slip,
    hintsPerSet: roundN(totalHints / Math.max(1, totalSets), 4),
  };
};

const botMetricsRow = (bot: BotProfile): BotComparisonRow => {
  const base = bot.baseReactionSec ?? 0, med3 = base + bot.secondsPerAttribute * 3;
  const sigma = bot.findTimeSigma && bot.findTimeSigma > 0 ? bot.findTimeSigma : 0;
  const maxPace = sigma > 0 ? (bot.maxPaceMultiplier ?? 5.0) : 1.4;
  let mean3 = med3, p95 = med3 * 1.36;
  if (sigma > 0) {
    let sumMult = 0;
    for (let i = 0; i < 200; i++) sumMult += clamp(Math.exp(invNormalCdf((i + 0.5) / 200) * sigma), 0.3, maxPace);
    mean3 = med3 * (sumMult / 200);
    p95 = med3 * clamp(Math.exp(1.6448536269514722 * sigma), 0.3, maxPace);
  }
  return {
    name: bot.name, secondsPerAttribute: roundN(bot.secondsPerAttribute, 3), baseReactionSec: roundN(base, 3),
    findTimeSigma: roundN(sigma, 3), think3TMedianSec: roundN(med3, 2), think3TMeanSec: roundN(mean3, 2),
    think3TP95Sec: roundN(p95, 2), maxPaceMultiplier: roundN(maxPace, 2), mistakeRate: roundN(bot.mistakeRate, 4),
    nearMissRate: roundN(bot.nearMissRate, 3), hintEagerness: roundN(bot.hintEagerness, 3), boldness: roundN(bot.boldness, 3),
    perfectParryWaitChance: roundN(bot.perfectParryWaitChance ?? (bot.name === 'expert' ? 0.4 : 0), 3),
  };
};

interface CogAccum { fights: number; logRatios: number[]; findMs: number[]; droughtRatios: number[]; mistakeDeltas: number[] }
const recordCog = <K>(map: Map<K, CogAccum>, key: K, logRatio: number, medMs: number, dr: number | undefined, misDelta: number) => {
  let acc = map.get(key);
  if (!acc) { acc = { fights: 0, logRatios: [], findMs: [], droughtRatios: [], mistakeDeltas: [] }; map.set(key, acc); }
  acc.fights += 1; acc.logRatios.push(logRatio); acc.findMs.push(medMs);
  if (dr !== undefined) acc.droughtRatios.push(dr);
  acc.mistakeDeltas.push(misDelta);
};
const shrinkCog = (acc: CogAccum, priorM: number) => {
  const rawLog = mean(acc.logRatios);
  return {
    rawMult: Math.exp(rawLog),
    shrunkMult: clamp(Math.exp((acc.fights / (acc.fights + priorM)) * rawLog), 1.0, 1.35),
    droughtRatio: roundN(acc.droughtRatios.length ? quantile(acc.droughtRatios, 0.5) : 1, 2),
  };
};

// ─── Main Public Calibration Function ────────────────────────────────────────

export const calibrateBotFromPostHog = (
  rawEvents: readonly Record<string, unknown>[],
  opts: CalibrationOptions = {}
): CalibrationResult => {
  const {
    includeDev = false, excludeE2eBots = true, minSets = 3, minDurationMs = 10_000, excludeTutorial11 = true,
    maxHelpedSetRatio = 0.5, maxInterSetMs = 30_000, cognitivePriorM: priorM = 10, minWeaponFights = 3, minTimedFights = 8,
  } = opts;

  const audit: CalibrationAudit = {
    totalRaw: rawEvents.length, deduped: 0, kept: 0, keptTimed: 0,
    droppedByEvent: 0, droppedByEnv: 0, droppedByE2eBot: 0, droppedByPractice: 0,
    droppedByBug: 0, droppedByTutorial: 0, droppedByShort: 0, droppedByCoached: 0,
    recordingsParsed: 0, unhintedSetsExtracted: 0, afkGapsTrimmed: 0,
  };

  // 1. Deduplicate by fight_id (preferring rows with recording attached)
  const byFightId = new Map<string, { props: Record<string, unknown>; playerKey: string }>();
  let anonIdx = 0;
  for (const raw of rawEvents) {
    if (!raw || typeof raw !== 'object') continue;
    const evName = asStr(raw.event);
    if (evName && evName !== 'fight_ended') { audit.droppedByEvent += 1; continue; }
    const props = raw.properties && typeof raw.properties === 'object' && !Array.isArray(raw.properties)
      ? (raw.properties as Record<string, unknown>) : raw;
    const playerKey = asStr(raw.distinct_id) ?? asStr(props.distinct_id) ?? 'anon';
    const fightId = asStr(props.fight_id) ?? `anon-${++anonIdx}`;
    const prev = byFightId.get(fightId);
    if (prev) { audit.deduped += 1; if (!prev.props.recording && props.recording) byFightId.set(fightId, { props, playerKey }); }
    else byFightId.set(fightId, { props, playerKey });
  }

  // 2. Era-independent human behavioral hygiene filtering
  const keptFights: NormalizedFight[] = [];
  for (const [fightId, { props: p, playerKey }] of byFightId.entries()) {
    const env = (asStr(p.env) ?? 'prod').toLowerCase();
    if (!includeDev && env !== 'prod') { audit.droppedByEnv += 1; continue; }
    const levelId = asStr(p.level_id) ?? '', mode = inferMode(p, levelId);
    if (asBool(p.practice) || asStr(p.outcome)?.toLowerCase() === 'practice') { audit.droppedByPractice += 1; continue; }
    if (asStrArray(p.fun_tags).includes('bug_in_game')) { audit.droppedByBug += 1; continue; }
    if (excludeTutorial11 && mode === 'adventure' && levelId === '1-1') { audit.droppedByTutorial += 1; continue; }

    const sets = Math.max(0, Math.round(asNum(p.sets) ?? 0));
    const mistakes = Math.max(0, Math.round(asNum(p.mistakes) ?? 0));
    const durationMs = Math.max(0, asNum(p.duration_ms) ?? 0);
    const medianFindMs = asNum(p.median_find_ms), maxDroughtMs = asNum(p.max_drought_ms);
    const helpedSets = Math.max(0, Math.round(asNum(p.helped_sets) ?? 0));
    const isE2e = env === 'dev' && medianFindMs !== null && maxDroughtMs !== null && medianFindMs <= 1400 && maxDroughtMs <= 2000 && mistakes === 0;
    if (excludeE2eBots && isE2e) { audit.droppedByE2eBot += 1; continue; }
    if (sets < minSets || durationMs < minDurationMs) { audit.droppedByShort += 1; continue; }
    if (mode === 'adventure' && sets > 0 && helpedSets / sets > maxHelpedSetRatio) { audit.droppedByCoached += 1; continue; }

    const { traits, timed } = inferTraitsAndTimed(mode, levelId, asStr(p.difficulty));
    const recStats = extractRecordingFindTimes(p.recording);
    const preIntervals = asNumArray(p.unhintedInterSetMs);
    const rawIntervals = recStats ? recStats.unhintedInterSetMs : preIntervals;
    const hadRecording = !!recStats || preIntervals.length > 0;
    if (hadRecording) audit.recordingsParsed += 1;

    const cleanIntervals: number[] = [];
    for (const ms of rawIntervals) {
      if (ms > maxInterSetMs) audit.afkGapsTrimmed += 1;
      else if (ms >= 250) cleanIntervals.push(ms);
    }
    audit.unhintedSetsExtracted += cleanIntervals.length;
    const weapons = [...new Set(asStrArray(p.weapons).map(id => resolveLegacyWeapon(id)?.id ?? id).filter(Boolean))];

    keptFights.push({
      fightId, playerKey, mode, levelId, traits, timed, sets, mistakes, helpedSets,
      hintsUsed: Math.max(0, Math.round(asNum(p.hints_used) ?? recStats?.hintCount ?? 0)),
      parries: Math.max(0, Math.round(asNum(p.parries) ?? 0)),
      perfectParries: Math.max(0, Math.round(asNum(p.perfect_parries) ?? 0)),
      durationMs, medianFindMs, maxDroughtMs, diedWithHints: asBool(p.died_with_hints),
      weapons, unhintedInterSetMs: cleanIntervals, hadRecording,
    });
  }

  audit.kept = keptFights.length;
  const timedFights = keptFights.filter(f => f.timed);
  audit.keptTimed = timedFights.length;
  const pacePool = timedFights.length >= minTimedFights ? timedFights : keptFights;

  // 3. Per-trait buckets & linear reaction/slope regression
  const byTraitsMap = new Map<number, { fights: NormalizedFight[]; intervalsSec: number[]; fightMedSec: number[] }>();
  for (const f of keptFights) {
    const b = byTraitsMap.get(f.traits) ?? { fights: [], intervalsSec: [], fightMedSec: [] };
    b.fights.push(f);
    for (const ms of f.unhintedInterSetMs) b.intervalsSec.push(ms / 1000);
    const fMed = fightMedianMs(f);
    if (fMed !== null && fMed > 0 && fMed <= maxInterSetMs) b.fightMedSec.push(fMed / 1000);
    byTraitsMap.set(f.traits, b);
  }

  const byTraitCount: TraitBucketStats[] = [...byTraitsMap.entries()].sort(([a], [b]) => a - b).map(([traits, b]) => {
    const xs = b.intervalsSec.length >= 5 ? b.intervalsSec : b.fightMedSec;
    const d = lognormalDist(xs, b.intervalsSec.length, 0, 0);
    return {
      traits, fights: b.fights.length,
      sets: b.intervalsSec.length > 0 ? b.intervalsSec.length : b.fights.reduce((s, f) => s + f.sets, 0),
      fightMedianFindSec: roundN(b.fightMedSec.length > 0 ? quantile(b.fightMedSec, 0.5) : quantile(xs, 0.5), 3),
      medianFindSec: d.med, meanFindSec: d.avg, p90FindSec: d.p90, p95FindSec: d.p95, lognormalMu: d.mu, lognormalSigma: d.sigma,
    };
  });

  const regBuckets = byTraitCount.filter(b => b.traits <= 3 && b.fights >= 3 && b.fightMedianFindSec > 0);
  let baseReactionSec = 0.8, secondsPerAttribute = BOTS.average.secondsPerAttribute;
  let regressionMethod: 'linear' | 'floor-anchor' | 'default' = 'default';
  const anchorCandidates = byTraitCount.filter(b => b.traits <= 3);
  const anchorBucket = (anchorCandidates.length ? anchorCandidates : byTraitCount).length
    ? [...(anchorCandidates.length ? anchorCandidates : byTraitCount)].sort((a, b) => b.fights - a.fights)[0]
    : null;
  const timedAnchor = anchorBucket ? pacePool.filter(f => f.traits === anchorBucket.traits) : [];
  const timedMeds = timedAnchor.length >= minTimedFights
    ? timedAnchor.map(fightMedianMs).filter((x): x is number => x !== null && x > 0 && x <= maxInterSetMs).map(ms => ms / 1000) : [];
  const paceAnchorMedianSec = timedMeds.length > 0 ? quantile(timedMeds, 0.5) : anchorBucket?.fightMedianFindSec ?? null;

  if (regBuckets.length >= 2) {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const b of regBuckets) {
      sw += b.fights; sx += b.fights * b.traits; sy += b.fights * b.fightMedianFindSec;
      sxx += b.fights * b.traits * b.traits; sxy += b.fights * b.traits * b.fightMedianFindSec;
    }
    const denom = sw * sxx - sx * sx;
    if (denom > 1e-9) {
      const rawSlope = (sw * sxy - sx * sy) / denom, rawIntercept = (sy - rawSlope * sx) / sw;
      if (rawSlope >= 0.35) {
        const anchor = [...regBuckets].sort((a, b) => b.fights - a.fights)[0];
        baseReactionSec = clamp(rawIntercept, 0.4, 1.35);
        secondsPerAttribute = clamp(((paceAnchorMedianSec ?? anchor.fightMedianFindSec) - baseReactionSec) / anchor.traits, 0.65, 3.5);
        regressionMethod = 'linear';
      }
    }
  }
  if (regressionMethod === 'default' && anchorBucket && paceAnchorMedianSec && paceAnchorMedianSec > 0) {
    baseReactionSec = 0.8;
    secondsPerAttribute = clamp((paceAnchorMedianSec - baseReactionSec) / anchorBucket.traits, 0.65, 3.5);
    regressionMethod = 'floor-anchor';
  }

  const missingHighTraits = [4, 5].filter(t => (byTraitsMap.get(t)?.fights.length ?? 0) < 3);
  const think3Sec = baseReactionSec + secondsPerAttribute * 3;
  const bucket4 = byTraitCount.find(b => b.traits === 4 && b.fights >= 3 && b.fightMedianFindSec > 0);
  const convex4ExtraSec = Math.max(think3Sec * (FOURTH_TRAIT_SCAN_RATIO - 1), secondsPerAttribute * 6.5, 7.2);
  const highTraitSecondsPerAttribute =
    bucket4 !== undefined
      ? roundN(Math.max(convex4ExtraSec, bucket4.fightMedianFindSec - think3Sec), 3)
      : missingHighTraits.length
        ? roundN(convex4ExtraSec, 3)
        : undefined;

  // 4. Lognormal findTimeSigma (recording residuals -> order-statistic fallback)
  const traitLogMeans = new Map(byTraitCount.filter(b => b.sets > 0).map(b => [b.traits, b.lognormalMu]));
  const residuals: number[] = [];
  for (const f of pacePool) {
    const m = traitLogMeans.get(f.traits);
    if (m !== undefined) for (const ms of f.unhintedInterSetMs) residuals.push(Math.log(ms / 1000) - m);
  }
  let findTimeSigma = 0.75;
  let sigmaMethod: 'recording' | 'order-statistic' | 'default' = 'default';
  if (residuals.length >= 15) {
    findTimeSigma = clamp(sampleStdDev(residuals), 0.25, 1.25);
    sigmaMethod = 'recording';
  } else if (keptFights.length > 0) {
    const sigmas = pacePool.flatMap(f => {
      if (f.sets < 3 || !f.medianFindMs || f.medianFindMs <= 0 || !f.maxDroughtMs || f.maxDroughtMs <= f.medianFindMs || f.maxDroughtMs > maxInterSetMs) return [];
      const zMax = invNormalCdf(1 - 0.5 / f.sets);
      return zMax > 0.2 ? [Math.log(f.maxDroughtMs / f.medianFindMs) / zMax] : [];
    });
    if (sigmas.length > 0) { findTimeSigma = clamp(quantile(sigmas, 0.5), 0.25, 1.25); sigmaMethod = 'order-statistic'; }
  }

  // 5. Mistakes, hints, boldness, parries
  const poolSets = pacePool.reduce((s, f) => s + f.sets, 0), poolMistakes = pacePool.reduce((s, f) => s + f.mistakes, 0);
  const unforgivenMistakeRate = keptFights.length > 0 ? poolMistakes / Math.max(1, poolSets + poolMistakes) : BOTS.expert.mistakeRate;
  const totalSlipRate = unforgivenMistakeRate, nearMissRate = 0.78;
  const hintPool = pacePool.filter(f => f.timed || f.hintsUsed > 0 || f.diedWithHints);
  const hintPoolSets = hintPool.reduce((s, f) => s + f.sets, 0);
  const hintsPerSet = hintPoolSets > 0 ? hintPool.reduce((s, f) => s + f.hintsUsed, 0) / hintPoolSets : 0;
  const hintEagerness = keptFights.length > 0 ? clamp(hintsPerSet / 0.45, 0.08, 0.8) : 0.25;
  const boldness = keptFights.length > 0 ? clamp(totalSlipRate * 3.0, 0.12, 0.35) : 0.2;
  const totalParries = keptFights.reduce((s, f) => s + f.parries, 0), totalPerfectParries = keptFights.reduce((s, f) => s + f.perfectParries, 0);
  const perfectParryShare = totalParries > 0 ? totalPerfectParries / totalParries : null;
  const perfectParryWaitChance = totalParries >= 15 && perfectParryShare !== null ? clamp(perfectParryShare, 0.02, 0.35) : 0.05;

  // 6. Stratified Empirical-Bayes Cognitive Load
  const fightStats = new Map<string, { medMs: number; misRate: number; dr?: number; key: string; pKey: string }>();
  const stratumLog = new Map<string, number[]>(), playerLog = new Map<string, number[]>(), stratumMis = new Map<string, number[]>();
  for (const f of keptFights) {
    const medMs = fightMedianMs(f);
    if (medMs === null || medMs <= 0 || medMs > maxInterSetMs) continue;
    const misRate = f.mistakes / Math.max(1, f.sets + f.mistakes), key = `${f.mode}:${f.traits}T`, pKey = `${f.playerKey}|${key}`;
    fightStats.set(f.fightId, { medMs, misRate, dr: f.maxDroughtMs && f.maxDroughtMs > 0 ? f.maxDroughtMs / medMs : undefined, key, pKey });
    const logMed = Math.log(medMs);
    pushMap(stratumLog, key, logMed); pushMap(playerLog, pKey, logMed); pushMap(stratumMis, key, misRate);
  }
  const sBaseLog = new Map([...stratumLog].map(([k, v]) => [k, mean(v)]));
  const pBaseLog = new Map([...playerLog].filter(([, v]) => v.length >= 5).map(([k, v]) => [k, mean(v)]));
  const sBaseMis = new Map([...stratumMis].map(([k, v]) => [k, mean(v)]));

  const weaponAcc = new Map<string, CogAccum>(), roleAcc = new Map<WeaponRole, CogAccum>();
  for (const f of keptFights) {
    const fs = fightStats.get(f.fightId);
    if (!fs) continue;
    const baseLog = pBaseLog.get(fs.pKey) ?? sBaseLog.get(fs.key);
    if (baseLog === undefined) continue;
    const logRatio = Math.log(fs.medMs) - baseLog, misDelta = fs.misRate - (sBaseMis.get(fs.key) ?? 0);
    const seenRoles = new Set<WeaponRole>();
    for (const wid of f.weapons) {
      recordCog(weaponAcc, wid, logRatio, fs.medMs, fs.dr, misDelta);
      const role = weaponRole(wid);
      if (!seenRoles.has(role)) { seenRoles.add(role); recordCog(roleAcc, role, logRatio, fs.medMs, fs.dr, misDelta); }
    }
  }

  const cognitiveLoadByWeapon: Record<string, number> = {};
  const byWeapon: WeaponCognitiveLoadRow[] = [...weaponAcc.entries()].map(([weaponId, acc]) => {
    const { rawMult, shrunkMult, droughtRatio } = shrinkCog(acc, priorM);
    const applied = acc.fights >= minWeaponFights && shrunkMult >= 1.01;
    if (applied) cognitiveLoadByWeapon[weaponId] = roundN(shrunkMult, 3);
    return {
      weaponId, role: weaponRole(weaponId), fights: acc.fights, rawMult: roundN(rawMult, 3), shrunkMult: roundN(shrunkMult, 3),
      medianFindMs: Math.round(quantile(acc.findMs, 0.5)), droughtRatio, mistakeDelta: roundN(mean(acc.mistakeDeltas), 4), applied,
    };
  }).sort((a, b) => b.shrunkMult - a.shrunkMult || b.fights - a.fights || a.weaponId.localeCompare(b.weaponId));

  const cognitiveLoadByRole: Partial<Record<WeaponRole, number>> = {};
  const byRole: RoleCognitiveLoadRow[] = WEAPON_ROLES.flatMap(roleDef => {
    const acc = roleAcc.get(roleDef.id);
    if (!acc?.fights) return [];
    const { rawMult, shrunkMult, droughtRatio } = shrinkCog(acc, priorM);
    if (acc.fights >= minWeaponFights && shrunkMult >= 1.005) cognitiveLoadByRole[roleDef.id] = roundN(shrunkMult, 3);
    return [{ role: roleDef.id, label: roleLabel(roleDef.id), fights: acc.fights, rawMult: roundN(rawMult, 3), shrunkMult: roundN(shrunkMult, 3), droughtRatio }];
  }).sort((a, b) => b.shrunkMult - a.shrunkMult || b.fights - a.fights);

  const profile: BotProfile = {
    name: 'calibrated_human', secondsPerAttribute: roundN(secondsPerAttribute, 3), baseReactionSec: roundN(baseReactionSec, 3),
    ...(highTraitSecondsPerAttribute !== undefined ? { highTraitSecondsPerAttribute } : {}),
    findTimeSigma: roundN(findTimeSigma, 3), maxPaceMultiplier: 5.0, mistakeRate: roundN(clamp(totalSlipRate, 0.015, 0.25), 4),
    huntsRainbows: true, hintEagerness: roundN(hintEagerness, 3), nearMissRate: roundN(nearMissRate, 3),
    boldness: roundN(boldness, 3), perfectParryWaitChance: roundN(perfectParryWaitChance, 3), searchCare: 0.35, parryFocus: 0.7,
    ...(Object.keys(cognitiveLoadByWeapon).length ? { cognitiveLoadByWeapon } : {}),
    ...(Object.keys(cognitiveLoadByRole).length ? { cognitiveLoadByRole } : {}),
  };

  return {
    generatedAt: new Date().toISOString(), source: opts.source ?? 'posthog', audit, profile,
    empirical: {
      sigmaMethod, regressionMethod,
      allClean: summarizeCohort(keptFights, maxInterSetMs, findTimeSigma),
      timed: timedFights.length ? summarizeCohort(timedFights, maxInterSetMs, findTimeSigma) : null,
      byTraitCount, missingHighTraits,
      unforgivenMistakeRate: roundN(unforgivenMistakeRate, 4), totalSlipRate: roundN(totalSlipRate, 4),
      nearMissRate: roundN(nearMissRate, 3), hintsPerSet: roundN(hintsPerSet, 4),
      parries: totalParries, perfectParries: totalPerfectParries,
      perfectParryShare: perfectParryShare !== null ? roundN(perfectParryShare, 4) : null,
    },
    cognitiveLoad: { priorM, byWeapon, byRole },
    comparison: [BOTS.novice, BOTS.average, BOTS.expert, profile].map(botMetricsRow),
  };
};

// ─── Markdown Renderer ───────────────────────────────────────────────────────

export const renderCalibrationMarkdown = (res: CalibrationResult): string => {
  const { audit: a, empirical: e, profile: p } = res;
  const out: string[] = [
    '# Human Bot Calibration Report (`calibrated_human`)', '',
    `- **Source:** \`${res.source}\` | **Generated:** \`${res.generatedAt}\``,
    `- **Clean Human Fights:** **${a.kept}** kept (${a.keptTimed} timed) / ${a.totalRaw} raw ` +
      `(dropped: ${a.droppedByEnv} dev-env, ${a.droppedByE2eBot} E2E-bot, ${a.droppedByTutorial} tutorial-1-1, ${a.droppedByShort} short, ${a.droppedByCoached} coached, ${a.droppedByPractice} practice, ${a.droppedByBug} bug; ${a.deduped} deduped; ${a.recordingsParsed} recordings parsed, ${a.unhintedSetsExtracted} unhinted Sets, ${a.afkGapsTrimmed} >30s AFK gaps trimmed)`,
    `- **Fit Methods:** think-time=\`${e.regressionMethod}\` (\`${p.baseReactionSec ?? 0}s + ${p.secondsPerAttribute}s × traits\`${p.highTraitSecondsPerAttribute ? `, 4T/5T guard \`+${p.highTraitSecondsPerAttribute}s/extra-trait\` for missing ${e.missingHighTraits.map(t => `${t}T`).join('/')} samples` : ''}), ` +
      `volatility=\`${e.sigmaMethod}\` (\`σ = ${p.findTimeSigma ?? 0}\`), slipRate=\`${pct(e.totalSlipRate, 1)}\` (unforgiven \`${pct(e.unforgivenMistakeRate, 1)}\`, nearMiss \`${pct(e.nearMissRate)}\`), ` +
      `perfectParryWait=\`${pct(p.perfectParryWaitChance ?? 0)}\` (${e.perfectParries}/${e.parries} parries), cognitiveLoad floor \`>= 1.00×\``,
    '', '## Calibrated Human vs `BOTS` (`novice` / `average` / `expert`)', '',
    ...mdTable(
      ['Bot', 'Base + s/Attr', 'Lognormal σ', '3T Median', '3T Mean', '3T p95', 'Max Pace', 'Slip Rate', 'Near-Miss', 'Hint Eager', 'Perfect Parry Wait'],
      res.comparison.map(r => [
        r.name === 'calibrated_human' ? '**calibrated_human**' : `\`${r.name}\``,
        `${r.baseReactionSec.toFixed(2)}s + ${r.secondsPerAttribute.toFixed(2)}s`,
        r.findTimeSigma > 0 ? r.findTimeSigma.toFixed(2) : '0 (Uniform)',
        `${r.think3TMedianSec.toFixed(2)}s`, `${r.think3TMeanSec.toFixed(2)}s`, `${r.think3TP95Sec.toFixed(2)}s`,
        `${r.maxPaceMultiplier.toFixed(1)}×`, pct(r.mistakeRate, 1), pct(r.nearMissRate), r.hintEagerness.toFixed(2), pct(r.perfectParryWaitChance),
      ])
    ), '',
  ];
  if (e.byTraitCount.length) {
    out.push('## Empirical Find-Time Distribution by Trait Count', '', ...mdTable(
      ['Traits', 'Fights', 'Sets', 'Fight Median', 'Set Median', 'Set Mean', 'p90', 'p95', 'Lognormal (μ, σ)'],
      e.byTraitCount.map(b => [
        `${b.traits}T`, b.fights, b.sets, `${b.fightMedianFindSec.toFixed(2)}s`, `${b.medianFindSec.toFixed(2)}s`,
        `${b.meanFindSec.toFixed(2)}s`, `${b.p90FindSec.toFixed(2)}s`, `${b.p95FindSec.toFixed(2)}s`, `${b.lognormalMu.toFixed(2)}, ${b.lognormalSigma.toFixed(2)}`,
      ])
    ), '');
  }
  const appliedWeapons = res.cognitiveLoad.byWeapon.filter(w => w.applied);
  if (appliedWeapons.length || res.cognitiveLoad.byRole.length) {
    out.push(`## Stratified Cognitive Load (Empirical Bayes, prior m = ${res.cognitiveLoad.priorM})`, '');
    if (res.cognitiveLoad.byRole.length) {
      out.push(...mdTable(['Role', 'Fights', 'Raw Mult', 'Shrunk Mult', 'Median Drought/Med'],
        res.cognitiveLoad.byRole.map(r => [r.label, r.fights, `${r.rawMult.toFixed(3)}×`, `**${r.shrunkMult.toFixed(3)}×**`, `${r.droughtRatio.toFixed(2)}×`])), '');
    }
    if (appliedWeapons.length) {
      out.push(...mdTable(['Weapon', 'Role', 'Fights', 'Raw Mult', 'Shrunk Mult', 'Med Find', 'Drought/Med', 'Mistake Δ'],
        appliedWeapons.map(w => [`\`${w.weaponId}\``, w.role, w.fights, `${w.rawMult.toFixed(3)}×`, `**${w.shrunkMult.toFixed(3)}×**`, `${w.medianFindMs}ms`, `${w.droughtRatio.toFixed(2)}×`, signed(w.mistakeDelta * 100, 1, '%')])), '');
    }
  }
  return out.join('\n');
};
