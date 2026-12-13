/** Machine-enforced PostHog telemetry analysis, stratification, Ridge debiasing & HogQL hygiene rules. */
import { MAIN_LEVELS } from '@/adventure/data/levels';
import { normalizeFighterName } from '@/utils/fighterMigration';
import {
  BALANCE_ERAS, CURRENT_BALANCE_ERA, CURRENT_BALANCE_ERA_ID, compareSemver, getEraById,
  getEraForVersion, getMinValidVersion, isVersionAtLeast, semverToNumeric,
  type BalanceCategory, type BalanceEra, type FightModeFilter,
} from './balanceEras';
import {
  asBool, asNum, asOptNum, asStringArray, asStringRecord, clamp, firstStr, flattenEventProps,
  incMap, isClear, isDecided, isKo, isTimeout, mergeTimedFeedback, normalizeMode, normalizeOutcome,
  normalizeWeaponBag, normalizeWeaponIds, parseFunRating, parseRawTs, parseSemverClean,
  recordLateRating, round1, round3, round4, type LateFunRating,
} from './normalizers';

export type CredibilityTier = 'sim_only' | 'exploratory' | 'emerging' | 'credible';

export interface PostHogFilterOptions {
  mode?: FightModeFilter | 'all'; includeDev?: boolean; eraId?: string | 'current' | 'all';
  minVersionOverride?: string | null; excludePractice?: boolean; excludeTailwind?: boolean;
  excludeBugTagged?: boolean; minSets?: number; minDurationMs?: number; excludeTutorial11?: boolean;
  maxHelpedSetRatio?: number; maxPlayerWeightShare?: number; usePerItemMinVersion?: boolean;
  soloTester?: boolean; eras?: readonly BalanceEra[];
}

export interface PostHogAuditLedger {
  totalRaw: number; deduped: number; ratedFolds: number; kept: number;
  droppedByVersion: number; droppedByEnv: number; droppedByMode: number; droppedByPractice: number;
  droppedByTailwind?: number; droppedByE2eBot: number; droppedByBug: number;
  droppedByShort: number; droppedByCoached: number; activeMinVersion: string; currentEraId: string;
}

export interface ValidatedFightRecord {
  fightId: string; distinctId: string; timestampMs: number; appVersion: string | null; eraId: string | null;
  env: string; mode: FightModeFilter; levelId: string; levelOrder: number; world: number; boss: boolean;
  practice: boolean; tailwindActive: boolean; cauldronWager: number;
  spireAct: number | null; spireFloor: number | null; spireAscension: number | null; spireNodeKind: string | null;
  fighter: string; outcome: 'won' | 'survived' | 'lost' | 'practice' | 'left';
  durationMs: number; damage: number; dpm: number; sets: number; mistakes: number;
  helpedSets: number; hintsUsed: number; medianFindMs: number | null; maxDroughtMs: number;
  evolutionsCount: number; weapons: string[]; weaponsOffered: string[]; weaponsPicked: string[];
  weaponsBought: string[]; evolutionsForged: string[]; equippedEvolutions?: Record<string, string>;
  peakBaseDamage?: number | null; synergyScoreTotal?: number | null;
  funRating: 'up' | 'down' | null; funTags: string[];
}

export interface LiveItemSignal {
  id: string; category: BalanceCategory; validSince: string;
  fights: number; effectiveN: number; uniquePlayers: number;
  koRate: number | null; expectedKoRate: number | null; adjustedKoDelta: number | null; ridgeKoDelta: number | null;
  clearRate: number | null; timeoutRate: number | null;
  winRate: number | null; expectedWinRate: number | null; adjustedWinDelta: number | null; ridgeWinDelta: number | null;
  logDpmDelta: number | null; ridgeLogDpmDelta: number | null;
  liveLogLift: number; liveLogLiftSE: number | null;
  pickRate: number | null; triggerRate?: number | null; funRate: number | null; funCount: number;
  credibility: CredibilityTier;
}

export interface PostHogBalanceSignals {
  audit: PostHogAuditLedger; mode: FightModeFilter | 'all'; soloTester?: boolean;
  weapons: Record<string, LiveItemSignal>; evolutions: Record<string, LiveItemSignal>; fighters: Record<string, LiveItemSignal>;
  ridgeUsed: boolean; decidedFights: number; evolutionCohortFights: number;
}

export const isLikelyE2eBotFight = (
  r: Pick<ValidatedFightRecord, 'env' | 'medianFindMs' | 'maxDroughtMs' | 'mistakes'>
): boolean =>
  r.env === 'dev' && r.medianFindMs !== null && r.medianFindMs > 0 && r.medianFindMs <= 1400 && r.maxDroughtMs <= 2000 && r.mistakes === 0;

const MAIN_LEVEL_META = new Map(
  MAIN_LEVELS.map((l, i) => [l.id, { order: i + 1, world: Number(l.id.split('-')[0]) || 1, boss: !!l.isBoss }])
);

const resolveActiveMinVersion = (options: PostHogFilterOptions, eras: readonly BalanceEra[]) => {
  const latest = eras[eras.length - 1] ?? CURRENT_BALANCE_ERA;
  if (options.minVersionOverride) {
    return { minVersion: options.minVersionOverride, eraId: getEraForVersion(options.minVersionOverride, eras)?.id ?? latest.id };
  }
  const eraOpt = options.eraId ?? 'current';
  if (eraOpt === 'all') return { minVersion: eras[0]?.minVersion ?? '0.1.119', eraId: 'all' };
  if (eraOpt === 'current') {
    const mode = options.mode && options.mode !== 'all' ? options.mode : undefined;
    return { minVersion: getMinValidVersion('all', undefined, mode, eras), eraId: latest.id };
  }
  const explicit = getEraById(eraOpt, eras);
  return { minVersion: (explicit ?? latest).minVersion, eraId: (explicit ?? latest).id };
};

export const filterFightEvents = (
  rawEvents: readonly Record<string, unknown>[],
  options: PostHogFilterOptions = {}
): { fights: ValidatedFightRecord[]; audit: PostHogAuditLedger } => {
  const eras = options.eras ?? BALANCE_ERAS;
  const modeFilter = options.mode ?? 'adventure';
  const includeDev = options.includeDev ?? false;
  const soloTester = options.soloTester ?? false;
  const minSets = options.minSets ?? 3;
  const minDurationMs = options.minDurationMs ?? 10_000;
  const maxHelpedSetRatio = options.maxHelpedSetRatio ?? 0.5;
  const { minVersion: activeMinVersion, eraId: activeEraId } = resolveActiveMinVersion(options, eras);

  const audit: PostHogAuditLedger = {
    totalRaw: rawEvents.length, deduped: 0, ratedFolds: 0, kept: 0,
    droppedByVersion: 0, droppedByEnv: 0, droppedByMode: 0, droppedByPractice: 0, droppedByTailwind: 0,
    droppedByE2eBot: 0, droppedByBug: 0, droppedByShort: 0, droppedByCoached: 0,
    activeMinVersion, currentEraId: activeEraId === 'all' ? CURRENT_BALANCE_ERA_ID : activeEraId,
  };

  const byFightId = new Map<string, ValidatedFightRecord>();
  const lateRatings = new Map<string, LateFunRating>();

  for (let i = 0; i < rawEvents.length; i++) {
    const raw = rawEvents[i];
    if (!raw || typeof raw !== 'object') continue;
    const p = flattenEventProps(raw);
    const ev = typeof raw.event === 'string' ? raw.event : 'fight_ended';
    const timestampMs = parseRawTs(raw, p, Date.now());
    if (ev === 'fight_rated') { recordLateRating(lateRatings, p, timestampMs, true); continue; }
    if (ev !== 'fight_ended') continue;

    const levelId = firstStr(p.level_id, p.levelId, p.level) ?? 'unknown';
    const meta = MAIN_LEVEL_META.get(levelId);
    const outcome = normalizeOutcome(p.outcome);
    const fightId = firstStr(p.fight_id, p.fightId, raw.uuid) ?? `${timestampMs}-${levelId}-${i}`;
    const appVersion = parseSemverClean(firstStr(p.app_version, p.$app_version, p.appVersion));
    const evolutionsForged = asStringArray(p.evolutions_forged ?? p.evolutionsForged ?? (Array.isArray(p.evolutions) ? p.evolutions : []));
    const equipped = asStringRecord(p.equipped_evolutions ?? p.equippedEvolutions);
    const peakBase = asOptNum(p.peak_base_damage ?? p.peakBaseDamage);
    const synScore = asOptNum(p.synergy_score_total ?? p.synergyScoreTotal);

    const record: ValidatedFightRecord = {
      fightId,
      distinctId: firstStr(raw.distinct_id, raw.distinctId, p.distinct_id) ?? 'anon',
      timestampMs,
      appVersion,
      eraId: getEraForVersion(appVersion, eras)?.id ?? null,
      env: typeof p.env === 'string' && p.env.trim() ? p.env.trim().toLowerCase() : 'unknown',
      mode: normalizeMode(p.mode, levelId),
      levelId,
      levelOrder: asNum(p.level_order ?? p.levelOrder, meta?.order ?? 0),
      world: asNum(p.world, meta?.world ?? (Number(levelId.split('-')[0]) || 0)),
      boss: asBool(p.boss) || (meta?.boss ?? false),
      practice: asBool(p.practice) || outcome === 'practice',
      tailwindActive: asBool(p.tailwindActive ?? p.tailwind_active),
      cauldronWager: Math.max(0, Math.round(asNum(p.cauldronWager ?? p.cauldron_wager, 0))),
      spireAct: asOptNum(p.spire_act ?? p.spireAct), spireFloor: asOptNum(p.spire_floor ?? p.spireFloor),
      spireAscension: asOptNum(p.spire_ascension ?? p.spireAscension), spireNodeKind: firstStr(p.spire_node_kind, p.spireNodeKind),
      fighter: typeof p.fighter === 'string' ? normalizeFighterName(p.fighter) : 'Unknown',
      outcome,
      durationMs: asNum(p.duration_ms ?? p.durationMs, 0), damage: asNum(p.damage, 0), dpm: asNum(p.dpm, 0),
      sets: asNum(p.sets, 0), mistakes: asNum(p.mistakes, 0),
      helpedSets: asNum(p.helped_sets ?? p.helpedSets, 0), hintsUsed: asNum(p.hints_used ?? p.hintsUsed, 0),
      medianFindMs: asOptNum(p.median_find_ms ?? p.medianFindMs), maxDroughtMs: asNum(p.max_drought_ms ?? p.maxDroughtMs, 0),
      evolutionsCount: typeof p.evolutions === 'number' ? p.evolutions : typeof p.evolutions === 'string' && /^\d+$/.test(p.evolutions) ? Number(p.evolutions) : evolutionsForged.length,
      weapons: normalizeWeaponIds(asStringArray(p.weapons)),
      weaponsOffered: normalizeWeaponBag(asStringArray(p.weapons_offered ?? p.weaponsOffered)),
      weaponsPicked: normalizeWeaponBag(asStringArray(p.weapons_picked ?? p.weaponsPicked)),
      weaponsBought: normalizeWeaponBag(asStringArray(p.weapons_bought ?? p.weaponsBought)),
      evolutionsForged: [...new Set(evolutionsForged)],
      ...(Object.keys(equipped).length > 0 ? { equippedEvolutions: equipped } : {}),
      ...(peakBase !== null ? { peakBaseDamage: peakBase } : {}),
      ...(synScore !== null ? { synergyScoreTotal: synScore } : {}),
      funRating: parseFunRating(p.fun_rating ?? p.funRating),
      funTags: asStringArray(p.fun_tags ?? p.funTags),
    };

    const existing = byFightId.get(fightId);
    if (existing) { audit.deduped += 1; byFightId.set(fightId, mergeTimedFeedback(existing, record)); }
    else byFightId.set(fightId, record);
  }

  for (const [fid, rating] of lateRatings) {
    const rec = byFightId.get(fid);
    if (!rec) continue;
    rec.funRating = rating.funRating;
    if (rating.hasExplicitTags || rating.funTags.length > 0) rec.funTags = rating.funTags;
    audit.ratedFolds += 1;
  }

  const fights: ValidatedFightRecord[] = [];
  for (const r of byFightId.values()) {
    if (!includeDev && r.env !== 'prod') { audit.droppedByEnv += 1; continue; }
    if (modeFilter !== 'all' && r.mode !== modeFilter) { audit.droppedByMode += 1; continue; }
    if ((options.excludePractice ?? true) && r.practice) { audit.droppedByPractice += 1; continue; }
    if ((options.excludeTailwind ?? true) && r.tailwindActive) { audit.droppedByTailwind = (audit.droppedByTailwind ?? 0) + 1; continue; }
    if (soloTester && includeDev && isLikelyE2eBotFight(r)) { audit.droppedByE2eBot += 1; continue; }
    if (!isVersionAtLeast(r.appVersion, activeMinVersion)) { audit.droppedByVersion += 1; continue; }
    if ((options.excludeBugTagged ?? true) && r.funTags.includes('bug_in_game')) { audit.droppedByBug += 1; continue; }
    if (r.outcome !== 'won' && (r.sets < minSets || r.durationMs < minDurationMs)) { audit.droppedByShort += 1; continue; }
    if (r.mode === 'adventure' && (((options.excludeTutorial11 ?? true) && r.levelId === '1-1') || (r.sets > 0 && r.helpedSets / r.sets > maxHelpedSetRatio))) {
      audit.droppedByCoached += 1; continue;
    }
    fights.push(r);
  }

  fights.sort((a, b) => a.timestampMs - b.timestampMs);
  audit.kept = fights.length;
  return { fights, audit };
};

// ─── Stratification, Cholesky Ridge & Player Water-Filling ─────────────────

const stratumKeyOf = (r: ValidatedFightRecord): string => {
  const era = r.eraId ?? 'unknown';
  if (r.mode === 'spire') {
    const asc = r.spireAscension !== null ? Math.min(3, Math.floor(r.spireAscension / 2)) : 0;
    return `spire:${r.spireAct ?? r.world ?? 1}:${r.spireNodeKind ?? (r.boss ? 'boss' : 'skirmish')}:a${asc}:${era}`;
  }
  return `${r.mode}:${r.levelId}${r.cauldronWager > 0 ? `:w${r.cauldronWager}` : ''}:${era}`;
};
const fallbackStratumKeyOf = (r: ValidatedFightRecord): string =>
  r.mode === 'spire' ? `spire:act${r.spireAct ?? r.world ?? 1}` : `${r.mode}:w${r.world}:${r.boss ? 'boss' : 'std'}`;

interface StratumStats { decided: number; kos: number; dpmCount: number; logDpmSum: number; }

const buildStratumStats = (fights: readonly ValidatedFightRecord[]) => {
  const fine = new Map<string, StratumStats>();
  const coarse = new Map<string, StratumStats>();
  const global: StratumStats = { decided: 0, kos: 0, dpmCount: 0, logDpmSum: 0 };
  const addTo = (s: StratumStats, r: ValidatedFightRecord) => {
    if (isDecided(r.outcome)) { s.decided += 1; if (isKo(r.outcome)) s.kos += 1; }
    if (r.dpm > 0) { s.dpmCount += 1; s.logDpmSum += Math.log(r.dpm); }
  };
  const bump = (map: Map<string, StratumStats>, k: string, r: ValidatedFightRecord) => {
    let s = map.get(k);
    if (!s) { s = { decided: 0, kos: 0, dpmCount: 0, logDpmSum: 0 }; map.set(k, s); }
    addTo(s, r);
  };
  for (const r of fights) { bump(fine, stratumKeyOf(r), r); bump(coarse, fallbackStratumKeyOf(r), r); addTo(global, r); }

  const pick = (r: ValidatedFightRecord, loo: boolean, metric: 'ko' | 'logDpm'): number | null => {
    const evalS = (s: StratumStats | undefined, minN: number): number | null => {
      const n = metric === 'ko' ? s?.decided ?? 0 : s?.dpmCount ?? 0;
      if (!s || n < minN) return null;
      const tot = metric === 'ko' ? s.kos : s.logDpmSum;
      if (loo && (metric === 'ko' ? isDecided(r.outcome) : r.dpm > 0) && n > 1) {
        return (tot - (metric === 'ko' ? (isKo(r.outcome) ? 1 : 0) : Math.log(r.dpm))) / (n - 1);
      }
      return tot / n;
    };
    return evalS(fine.get(stratumKeyOf(r)), 5) ?? evalS(coarse.get(fallbackStratumKeyOf(r)), 5) ?? evalS(global, 1);
  };
  const expectedKoFor = (r: ValidatedFightRecord, loo: boolean) => pick(r, loo, 'ko');
  return { expectedKoFor, expectedWinFor: expectedKoFor, expectedLogDpmFor: (r: ValidatedFightRecord, loo: boolean) => pick(r, loo, 'logDpm') };
};

const solveWeightedRidge = (
  rows: { cols: number[]; vals: number[]; weight: number; target: number }[], numCols: number, lambda: number
): number[] | null => {
  if (rows.length === 0 || numCols <= 1) return null;
  const A = new Float64Array(numCols * numCols), b = new Float64Array(numCols);
  for (const { cols, vals, weight: w, target } of rows) {
    for (let i = 0; i < cols.length; i++) {
      const ci = cols[i], vi = vals[i], base = ci * numCols;
      b[ci] += w * vi * target;
      for (let j = i; j < cols.length; j++) {
        const cj = cols[j], prod = w * vi * vals[j];
        A[base + cj] += prod;
        if (i !== j) A[cj * numCols + ci] += prod;
      }
    }
  }
  A[0] += 1e-6;
  for (let c = 1; c < numCols; c++) A[c * numCols + c] += lambda;

  const L = new Float64Array(numCols * numCols);
  for (let i = 0; i < numCols; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = A[i * numCols + j];
      for (let k = 0; k < j; k++) sum -= L[i * numCols + k] * L[j * numCols + k];
      if (i === j) { if (sum <= 1e-12) return null; L[i * numCols + j] = Math.sqrt(sum); }
      else L[i * numCols + j] = sum / L[j * numCols + j];
    }
  }
  const z = new Float64Array(numCols);
  for (let i = 0; i < numCols; i++) {
    let sum = b[i]; for (let k = 0; k < i; k++) sum -= L[i * numCols + k] * z[k];
    z[i] = sum / L[i * numCols + i];
  }
  const beta = new Array<number>(numCols).fill(0);
  for (let i = numCols - 1; i >= 0; i--) {
    let sum = z[i]; for (let k = i + 1; k < numCols; k++) sum -= L[k * numCols + i] * beta[k];
    beta[i] = sum / L[i * numCols + i];
  }
  return beta;
};

const fitBuildRidge = (
  fights: readonly ValidatedFightRecord[], extractFeatures: (r: ValidatedFightRecord) => string[],
  targetOf: (r: ValidatedFightRecord) => number | null, minFights: number, lambda: number
): Map<string, number> => {
  const out = new Map<string, number>();
  const validRows: { r: ValidatedFightRecord; feats: string[]; y: number }[] = [];
  const featCounts = new Map<string, number>(), playerCounts = new Map<string, number>();
  for (const r of fights) {
    const y = targetOf(r);
    if (y === null || !Number.isFinite(y)) continue;
    const feats = extractFeatures(r);
    validRows.push({ r, feats, y });
    incMap(playerCounts, r.distinctId);
    for (const f of feats) incMap(featCounts, f);
  }
  if (validRows.length < minFights) return out;
  const active = [...featCounts.entries()].filter(([, c]) => c >= 2).map(([f]) => f).sort();
  if (active.length === 0) return out;

  const colIdx = new Map(active.map((f, i) => [f, i + 3]));
  const meanW = validRows.reduce((s, x) => s + x.r.weapons.length, 0) / Math.max(1, validRows.length);
  const findLogs = validRows.map(x => (x.r.medianFindMs && x.r.medianFindMs > 0 ? Math.log(x.r.medianFindMs) : null)).filter((v): v is number => v !== null);
  const meanFind = findLogs.length > 0 ? findLogs.reduce((a, b) => a + b, 0) / findLogs.length : Math.log(5000);

  const beta = solveWeightedRidge(validRows.map(({ r, feats, y }) => {
    const cols = [0, 1, 2];
    const vals = [1, (r.weapons.length - meanW) / 3, r.medianFindMs && r.medianFindMs > 0 ? clamp(Math.log(r.medianFindMs) - meanFind, -2, 2) : 0];
    for (const f of feats) { const idx = colIdx.get(f); if (idx !== undefined) { cols.push(idx); vals.push(1); } }
    return { cols, vals, weight: 1 / Math.sqrt(playerCounts.get(r.distinctId) ?? 1), target: y };
  }), active.length + 3, lambda);
  if (beta) active.forEach((f, i) => out.set(f, beta[i + 3]));
  return out;
};

export const classifyCredibility = (effectiveN: number, uniquePlayers: number, soloTester = false): CredibilityTier => {
  if (effectiveN <= 0) return 'sim_only';
  if (soloTester) return effectiveN >= 10 ? 'credible' : effectiveN >= 3 ? 'emerging' : 'exploratory';
  return effectiveN >= 50 && uniquePlayers >= 10 ? 'credible' : effectiveN >= 15 && uniquePlayers >= 5 ? 'emerging' : 'exploratory';
};

const computePlayerCappedWeights = (records: readonly ValidatedFightRecord[], maxShare: number) => {
  if (records.length === 0) return { weights: [] as number[], effectiveN: 0, uniquePlayers: 0 };
  const perPlayer = new Map<string, number>();
  for (const r of records) incMap(perPlayer, r.distinctId);
  const uniquePlayers = perPlayer.size;
  const rawW = records.map(r => 1 / Math.sqrt(perPlayer.get(r.distinctId) ?? 1));
  const pTot = new Map<string, number>();
  records.forEach((r, i) => incMap(pTot, r.distinctId, rawW[i]));

  let weights = rawW;
  if (maxShare > 0 && maxShare < 1 && uniquePlayers * maxShare >= 1 - 1e-9) {
    const capped = new Set<string>();
    let equalFallback = false, finalWCap = 0;
    for (let it = 0; it <= uniquePlayers; it++) {
      const denom = 1 - capped.size * maxShare;
      let uncapped = 0;
      for (const [pid, pw] of pTot) if (!capped.has(pid)) uncapped += pw;
      if (denom <= 1e-9 || uncapped <= 0) { equalFallback = true; break; }
      const wCap = (maxShare * uncapped) / denom;
      let added = false;
      for (const [pid, pw] of pTot) if (!capped.has(pid) && pw > wCap + 1e-12) { capped.add(pid); added = true; }
      if (!added) { finalWCap = wCap; break; }
    }
    if (equalFallback || capped.size > 0) {
      const scale = new Map<string, number>();
      for (const [pid, pw] of pTot) scale.set(pid, pw > 0 ? (equalFallback ? 1 / pw : capped.has(pid) ? finalWCap / pw : 1) : 1);
      weights = records.map((r, i) => rawW[i] * (scale.get(r.distinctId) ?? 1));
    }
  }
  let sumW = 0, sumW2 = 0;
  for (const w of weights) { sumW += w; sumW2 += w * w; }
  return { weights, effectiveN: Math.min(records.length, round1(sumW2 > 0 ? (sumW * sumW) / sumW2 : 0)), uniquePlayers };
};

const WIN_TO_LOG_LIFT_SCALE = 1.6;

export const analyzePostHogForBalance = (
  rawEvents: readonly Record<string, unknown>[], options: PostHogFilterOptions = {}
): PostHogBalanceSignals => {
  const eras = options.eras ?? BALANCE_ERAS;
  const modeFilter = options.mode ?? 'adventure';
  const modeArg: FightModeFilter | undefined = modeFilter === 'all' ? undefined : modeFilter;
  const usePerItemMinVersion = options.usePerItemMinVersion ?? ((options.eraId === undefined || options.eraId === 'current') && !options.minVersionOverride);
  const maxShare = options.maxPlayerWeightShare ?? 0.25;
  const soloTester = options.soloTester ?? false;

  const { fights, audit } = filterFightEvents(rawEvents, options);
  const decidedFights = fights.filter(f => isDecided(f.outcome));
  const evoCohort = fights.filter(f => f.evolutionsCount > 0 || f.evolutionsForged.length > 0);
  const mainStrata = buildStratumStats(fights);
  const evoStrata = buildStratumStats(evoCohort);

  const itemFloor = (cat: Exclude<BalanceCategory, 'levels'>, id: string): string => {
    if (!usePerItemMinVersion) return audit.activeMinVersion;
    const f = getMinValidVersion(cat, id, modeArg, eras);
    return compareSemver(f, audit.activeMinVersion) > 0 ? f : audit.activeMinVersion;
  };
  const ridgeTag = (cat: Exclude<BalanceCategory, 'levels'>, id: string, ver: string | null) =>
    !usePerItemMinVersion || isVersionAtLeast(ver, itemFloor(cat, id)) ? `${cat}:${id}` : `${cat}:${id}@pre`;

  const wOffered = new Map<string, number>(), wChosen = new Map<string, number>();
  const evoEq = new Map<string, number>(), evoTrig = new Map<string, number>();
  for (const r of fights) {
    for (const id of r.weaponsOffered) if (isVersionAtLeast(r.appVersion, itemFloor('weapons', id))) incMap(wOffered, id);
    for (const id of [...r.weaponsPicked, ...r.weaponsBought]) if (isVersionAtLeast(r.appVersion, itemFloor('weapons', id))) incMap(wChosen, id);
    if (r.equippedEvolutions) {
      const forged = new Set(r.evolutionsForged);
      for (const evoId of Object.values(r.equippedEvolutions)) {
        if (!isVersionAtLeast(r.appVersion, itemFloor('evolutions', evoId))) continue;
        incMap(evoEq, evoId);
        if (forged.has(evoId)) incMap(evoTrig, evoId);
      }
    }
  }

  const fitPair = (
    decPool: readonly ValidatedFightRecord[], allPool: readonly ValidatedFightRecord[],
    strata: ReturnType<typeof buildStratumStats>, extract: (r: ValidatedFightRecord) => string[], minN: number, lam: number
  ) => ({
    win: fitBuildRidge(decPool, extract, r => { const e = strata.expectedKoFor(r, true); return e === null ? null : (isKo(r.outcome) ? 1 : 0) - e; }, minN, lam),
    dpm: fitBuildRidge(allPool.filter(f => f.dpm > 0), extract, r => { const e = r.dpm > 0 ? strata.expectedLogDpmFor(r, true) : null; return e === null ? null : Math.log(r.dpm) - e; }, minN, lam),
  });

  const mainRidge = fitPair(decidedFights, fights, mainStrata, r => [
    ...r.weapons.map(id => ridgeTag('weapons', id, r.appVersion)),
    ...(r.fighter && r.fighter !== 'Unknown' ? [ridgeTag('fighters', r.fighter, r.appVersion)] : []),
  ], 80, 8);
  const evoRidge = fitPair(evoCohort.filter(f => isDecided(f.outcome)), evoCohort, evoStrata,
    r => r.evolutionsForged.map(id => ridgeTag('evolutions', id, r.appVersion)), 40, 6);

  const buildSignals = (
    category: Exclude<BalanceCategory, 'levels'>, pool: readonly ValidatedFightRecord[],
    strata: ReturnType<typeof buildStratumStats>, ridge: { win: Map<string, number>; dpm: Map<string, number> },
    extractIds: (r: ValidatedFightRecord) => string[]
  ): Record<string, LiveItemSignal> => {
    const grouped = new Map<string, ValidatedFightRecord[]>(), floorMap = new Map<string, string>();
    for (const r of pool) {
      for (const id of new Set(extractIds(r))) {
        const fl = floorMap.get(id) ?? itemFloor(category, id);
        floorMap.set(id, fl);
        if (!isVersionAtLeast(r.appVersion, fl)) continue;
        const list = grouped.get(id);
        if (list) list.push(r); else grouped.set(id, [r]);
      }
    }

    const result: Record<string, LiveItemSignal> = {};
    for (const [id, itemFights] of grouped) {
      const { weights, effectiveN, uniquePlayers } = soloTester
        ? { weights: itemFights.map(() => 1), effectiveN: itemFights.length, uniquePlayers: new Set(itemFights.map(r => r.distinctId)).size }
        : computePlayerCappedWeights(itemFights, maxShare);

      let wDec = 0, wKos = 0, wClears = 0, wTo = 0, wExpKo = 0, wDpm = 0, wLogDpm = 0, wLogDpmSq = 0, funCount = 0, funUp = 0;
      for (let i = 0; i < itemFights.length; i++) {
        const r = itemFights[i], w = weights[i];
        if (isDecided(r.outcome)) {
          const expKo = strata.expectedKoFor(r, true);
          if (expKo !== null) {
            wDec += w; wExpKo += w * expKo;
            if (isKo(r.outcome)) wKos += w;
            if (isClear(r.outcome)) wClears += w;
            if (isTimeout(r.outcome)) wTo += w;
          }
        }
        if (r.dpm > 0) {
          const expD = strata.expectedLogDpmFor(r, true);
          if (expD !== null) { const d = clamp(Math.log(r.dpm) - expD, -1.5, 1.5); wDpm += w; wLogDpm += w * d; wLogDpmSq += w * d * d; }
        }
        if (r.funRating !== null) { funCount += 1; if (r.funRating === 'up') funUp += 1; }
      }

      const koRate = wDec > 0 ? round4(wKos / wDec) : null;
      const expectedKoRate = wDec > 0 ? round4(wExpKo / wDec) : null;
      const adjustedKoDelta = koRate !== null && expectedKoRate !== null ? round4(koRate - expectedKoRate) : null;
      const logDpmDelta = wDpm > 0 ? round4(wLogDpm / wDpm) : null;
      const fKey = `${category}:${id}`;
      const rKo = ridge.win.get(fKey), rDpm = ridge.dpm.get(fKey);
      const ridgeKoDelta = rKo !== undefined && itemFights.length >= 10 ? round4(rKo) : null;
      const ridgeLogDpmDelta = rDpm !== undefined && itemFights.length >= 10 ? round4(rDpm) : null;
      const bestKo = ridgeKoDelta ?? adjustedKoDelta, bestDpm = ridgeLogDpmDelta ?? logDpmDelta;
      const bound = soloTester && itemFights.length < 10 ? 0.5 : 0.8;
      const liveLogLift = clamp(
        bestKo !== null && bestDpm !== null ? 0.6 * WIN_TO_LOG_LIFT_SCALE * bestKo + 0.4 * clamp(bestDpm, -0.75, 0.75)
          : bestKo !== null ? WIN_TO_LOG_LIFT_SCALE * bestKo
            : bestDpm !== null ? 0.65 * clamp(bestDpm, -0.75, 0.75) : 0,
        -bound, bound
      );

      let liveLogLiftSE: number | null = null;
      if (effectiveN > 0) {
        const pHat = koRate ?? 0.5, den = Math.max(1, effectiveN);
        const wSE = wDec > 0 ? WIN_TO_LOG_LIFT_SCALE * Math.sqrt(Math.max(0.04, pHat * (1 - pHat)) / den) : null;
        const dSE = wDpm > 0 && logDpmDelta !== null ? Math.sqrt(Math.max(0.04, wLogDpmSq / wDpm - logDpmDelta * logDpmDelta) / den) : null;
        const rawSE = wSE !== null && dSE !== null ? Math.sqrt(0.36 * wSE * wSE + 0.16 * dSE * dSE) : wSE ?? (dSE !== null ? 0.65 * dSE : null);
        if (rawSE !== null) liveLogLiftSE = round4(Math.max(0.02, rawSE));
      }

      const off = category === 'weapons' ? (wOffered.get(id) ?? 0) : 0;
      const eq = category === 'evolutions' ? (evoEq.get(id) ?? 0) : 0;
      const triggerRate = eq > 0 ? round4((evoTrig.get(id) ?? 0) / eq) : null;

      result[id] = {
        id, category, validSince: floorMap.get(id) ?? audit.activeMinVersion,
        fights: itemFights.length, effectiveN, uniquePlayers,
        koRate, expectedKoRate, adjustedKoDelta, ridgeKoDelta,
        clearRate: wDec > 0 ? round4(wClears / wDec) : null, timeoutRate: wDec > 0 ? round4(wTo / wDec) : null,
        winRate: koRate, expectedWinRate: expectedKoRate, adjustedWinDelta: adjustedKoDelta, ridgeWinDelta: ridgeKoDelta,
        logDpmDelta, ridgeLogDpmDelta, liveLogLift: round4(liveLogLift), liveLogLiftSE,
        pickRate: off > 0 ? round4((wChosen.get(id) ?? 0) / off) : null,
        ...(triggerRate !== null ? { triggerRate } : {}),
        funRate: funCount > 0 ? round4(funUp / funCount) : null, funCount,
        credibility: classifyCredibility(effectiveN, uniquePlayers, soloTester),
      };
    }
    return result;
  };

  return {
    audit, mode: modeFilter, ...(soloTester ? { soloTester: true } : {}),
    weapons: buildSignals('weapons', fights, mainStrata, mainRidge, r => r.weapons),
    evolutions: buildSignals('evolutions', evoCohort, evoStrata, evoRidge, r => r.evolutionsForged),
    fighters: buildSignals('fighters', fights, mainStrata, mainRidge, r => (r.fighter && r.fighter !== 'Unknown' ? [r.fighter] : [])),
    ridgeUsed: mainRidge.win.size > 0 || mainRidge.dpm.size > 0,
    decidedFights: decidedFights.length, evolutionCohortFights: evoCohort.length,
  };
};

// ─── Shared HogQL Clause Builders ──────────────────────────────────────────

export const buildHogqlVersionClause = (minVersion: string, fieldExpr = 'properties.app_version'): string => {
  const numeric = semverToNumeric(minVersion);
  if (numeric === null) throw new Error(`Invalid minVersion "${minVersion}" for HogQL version clause`);
  const clean = `replaceRegexpOne(coalesce(toString(${fieldExpr}), '0.0.0'), '^v', '')`;
  return `(toInt64OrZero(arrayElement(splitByChar('.', ${clean}), 1)) * 1000000 + toInt64OrZero(arrayElement(splitByChar('.', ${clean}), 2)) * 1000 + toInt64OrZero(arrayElement(splitByChar('.', ${clean}), 3))) >= ${numeric}`;
};

export interface HogqlBalanceHygieneOptions {
  minVersion?: string; mode?: FightModeFilter | 'all'; includeDev?: boolean;
  excludePractice?: boolean; excludeTailwind?: boolean; excludeBugTagged?: boolean;
  minSets?: number; minDurationMs?: number; excludeTutorial11?: boolean;
  maxHelpedSetRatio?: number; decidedOnly?: boolean;
}

export const buildHogqlBalanceHygieneWhere = (opts: HogqlBalanceHygieneOptions = {}): string => {
  const mode = opts.mode ?? 'adventure';
  const minVersion = opts.minVersion ?? getMinValidVersion('all', undefined, mode === 'all' ? undefined : mode);
  const minSets = opts.minSets ?? 3, minDurationMs = opts.minDurationMs ?? 10_000, maxHelped = opts.maxHelpedSetRatio ?? 0.5;
  const isAdv = mode === 'adventure' || mode === 'all';
  const clauses = [`event = 'fight_ended'`, buildHogqlVersionClause(minVersion)];
  if (!(opts.includeDev ?? false)) clauses.push(`coalesce(toString(properties.env), '') = 'prod'`);
  if (mode !== 'all') clauses.push(`coalesce(toString(properties.mode), 'adventure') = '${mode}'`);
  if (opts.excludePractice ?? true) {
    clauses.push(`lower(coalesce(toString(properties.practice), 'false')) NOT IN ('true', '1')`);
    clauses.push(`coalesce(toString(properties.outcome), '') != 'practice'`);
  }
  if (opts.excludeTailwind ?? true) clauses.push(`lower(coalesce(toString(properties.tailwindActive), toString(properties.tailwind_active), 'false')) NOT IN ('true', '1')`);
  if (opts.excludeBugTagged ?? true) clauses.push(`NOT has(JSONExtractArrayRaw(coalesce(toString(properties.fun_tags), '[]')), '"bug_in_game"')`);
  if (minSets > 0 || minDurationMs > 0) {
    const parts = [
      ...(minSets > 0 ? [`toIntOrZero(toString(properties.sets)) >= ${Math.floor(minSets)}`] : []),
      ...(minDurationMs > 0 ? [`toFloat64OrZero(toString(properties.duration_ms)) >= ${Math.floor(minDurationMs)}`] : []),
    ];
    clauses.push(`(coalesce(toString(properties.outcome), '') = 'won' OR (${parts.join(' AND ')}))`);
  }
  if ((opts.excludeTutorial11 ?? true) && isAdv) clauses.push(`coalesce(toString(properties.level_id), '') != '1-1'`);
  if (maxHelped < 1 && isAdv) clauses.push(`(toFloat64OrZero(toString(properties.helped_sets)) / greatest(toFloat64OrZero(toString(properties.sets)), 1)) <= ${round3(maxHelped)}`);
  if (opts.decidedOnly ?? false) clauses.push(`properties.outcome IN ('won', 'survived', 'lost')`);
  return clauses.join('\n  AND ');
};
