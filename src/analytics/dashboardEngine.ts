/** Pure game analytics & balance engine for `/dev/analytics` (local, PostHog JSON, simulated cohorts). */
import { LAB_WEAPONS, LAB_WEAPON_MAP, enemyForLabFloor } from '@/lab/catalog';
import { LAB_FINAL_FLOOR } from '@/lab/engine';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import { createMulberry32 } from '@/utils/prng';
import { normalizeFighterName } from '@/utils/fighterMigration';
import {
  CURRENT_BALANCE_ERA, CURRENT_BALANCE_ERA_ID, getEraById, getEraForVersion,
  getMinValidVersion, isVersionAtLeast, semverToNumeric, type FightModeFilter,
} from './balanceEras';
import {
  asBool, asNum as num, asOptNum as optNum, asStringArray, asStringRecord, firstStr,
  flattenEventProps, groupBy, incMap, isClear, isDecided, mergeTimedFeedback, normalizeMode,
  normalizeOutcome, parseFunRating, parseRawTs,
  parseSemverClean, recordLateRating, round1, round3, uniqueIds, type LateFunRating,
} from './normalizers';
import { FUN_TAG_LABELS, NEGATIVE_FUN_TAGS, POSITIVE_FUN_TAGS, type FunRating, type FunTag } from './fightEvent';
import type { JourneyStage, LocalAnalyticsEvent } from './posthog';
import type { BattleOutcome } from './ratingTypes';

export type FightMode = FightModeFilter;
export type DashboardBalanceEntity = 'weapon' | 'fighter' | 'evolution';
export type BalanceStatus = 'overpowered' | 'undertuned' | 'frustrating' | 'crowd_pleaser' | 'balanced' | 'low_sample';

export interface AnalyzeFightsOptions { eraScope?: 'all' | 'current' | string; modeFilter?: FightMode | 'all'; hygiene?: 'off' | 'prod_clean'; includeDev?: boolean; }
export interface DashboardFilterAudit {
  inputCount: number; keptCount: number; droppedByVersion: number; droppedByEnv: number; droppedByMode: number;
  droppedByPractice: number; droppedByTailwind: number; droppedByBug: number; droppedByShort: number; droppedByCoached: number;
  activeMinVersion: string | null; eraScope: string; hygiene: 'off' | 'prod_clean';
}
export interface NormalizedFightRow {
  fightId: string; distinctId: string; playerCode: string; sessionId: string; timestampMs: number; dayKey: string;
  appVersion?: string | null; balanceEra?: string | null; env?: string; practice?: boolean; tailwindActive?: boolean;
  mode: FightMode; levelId: string; levelName: string; levelOrder: number; world: number;
  spireAct?: number | null; spireFloor?: number | null; spireAscension?: number | null; spireNodeKind?: string | null;
  fighter: string; foe: string; outcome: BattleOutcome; stars: number; durationMs: number; damage: number; dpm: number; sets: number; mistakes: number;
  helpedSets?: number; hintsUsed?: number; biggestHitShare?: number; triggeredDamageShare: number;
  medianFindMs: number | null; maxDroughtMs: number; closeCall: boolean; diedWithHints: boolean;
  weapons: string[]; weaponsOffered: string[]; weaponsPicked: string[]; weaponsBought: string[]; evolutions: string[];
  equippedEvolutions?: Record<string, string>; peakBaseDamage?: number | null; synergyScoreTotal?: number | null;
  funRating: FunRating | null; funTags: FunTag[]; journeyStage?: JourneyStage;
}
export interface RetentionPoint { day: number; label: string; eligiblePlayers: number; retainedPlayers: number; rate: number; }
export interface FunnelRow {
  levelId: string; levelName: string; levelOrder: number; world: number; playersReached: number; playersCleared: number;
  funnelPct: number; nextLevelDropPct: number; attempts: number; wins: number; losses: number; abandons: number;
  winRate: number; abandonRate: number; attemptsPerClear: number | null; avgDurationMs: number; avgDpm: number;
  funRatedCount: number; funUpCount: number; funRate: number | null; diedWithHintsPct: number; closeCallPct: number;
  topNegativeTag: string | null; churnWallScore: number;
}
export interface BalanceRow {
  id: string; name: string; category: DashboardBalanceEntity; weaponId?: string; weaponName?: string;
  usedCount: number; decidedCount: number; wins: number; rawWinRate: number | null; expectedWinRate: number | null; adjustedWinDelta: number | null;
  offeredCount: number; pickedOrBoughtCount: number; pickRate: number | null; funRatedCount: number; funRate: number | null;
  avgDpm: number; avgTriggeredShare: number; lowSample: boolean; status: BalanceStatus;
}
export interface SegmentFunMetric { label: string; sample: number; funRate: number | null; }
export interface TagCountRow { tag: FunTag; label: string; polarity: 'up' | 'down'; count: number; sharePct: number; }
export interface PlayerJourneySummary {
  distinctId: string; playerCode: string; stage: JourneyStage; totalFights: number; wins: number; winRate: number | null;
  funRate: number | null; highestLevelOrder: number; highestLevelId: string; daysActive: number; lastPlayedMs: number; lastOutcome: BattleOutcome;
}
export interface AnalyticsDashboardReport {
  totalFights: number; adventureFights: number; spireFights: number; freePlayFights: number; classicFights: number; labFights: number;
  uniquePlayers: number; sessionsCount: number; avgFightsPerSession: number; overallWinRate: number | null; abandonRate: number;
  funRatedCount: number; funUpCount: number; funDownCount: number; overallFunRate: number | null; funConfidenceInterval: [number, number] | null;
  retention: RetentionPoint[]; journeyBreakdown: { stage: JourneyStage; players: number; fights: number; funRate: number | null }[];
  funnel: FunnelRow[]; balance: { weapons: BalanceRow[]; fighters: BalanceRow[]; evolutions: BalanceRow[] };
  enjoyment: {
    winFunRate: number | null; lossFunRate: number | null; closeCallFunRate: number | null; normalFunRate: number | null;
    fastBoardFunRate: number | null; droughtFunRate: number | null; diedWithHintsRate: number | null;
    segments: SegmentFunMetric[]; modeBreakdown: { mode: FightMode; fights: number; funRate: number | null; avgDurationMs: number }[]; tags: TagCountRow[];
  };
  players: PlayerJourneySummary[]; filterAudit: DashboardFilterAudit;
}

const VALID_TAGS = new Set<string>([...POSITIVE_FUN_TAGS.map(t => t.id), ...NEGATIVE_FUN_TAGS.map(t => t.id)]);
const validTags = (tags: readonly string[]): FunTag[] => tags.filter((t): t is FunTag => VALID_TAGS.has(t));
const FLOORS = Array.from({ length: LAB_FINAL_FLOOR }, (_, i) => ({ id: `lab-floor-${i + 1}`, order: i + 1, name: enemyForLabFloor(i + 1).title }));
const LEVEL_META = new Map(FLOORS.map(f => [f.id, f]));
const resolveWeaponName = (id: string): string => LAB_WEAPON_MAP.get(id)?.name ?? id;
/** Summit sends an evolved weapon as the weapon's own id; each weapon has one evolution. */
const resolveEvolutionName = (id: string): string => LAB_WEAPON_MAP.get(id)?.evoName ?? id;
const toDayKey = (ms: number): string => new Date(Number.isFinite(ms) ? ms : 0).toISOString().slice(0, 10);

export const wilsonCI = (successes: number, total: number): [number, number] | null => {
  if (total <= 0) return null;
  const z = 1.96, z2 = z * z, p = successes / total, den = 1 + z2 / total;
  const c = (p + z2 / (2 * total)) / den, h = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / den;
  return [Math.max(0, round3(c - h)), Math.min(1, round3(c + h))];
};

export const normalizePostHogLikeEvent = (raw: Record<string, unknown>): NormalizedFightRow | null => {
  if (typeof raw.event === 'string' && raw.event !== 'fight_ended') return null;
  const p = flattenEventProps(raw);
  const ts = typeof raw.timestamp === 'string' ? Date.parse(raw.timestamp) : num(raw.timestamp, Date.now());
  const timestampMs = Number.isFinite(ts) ? ts : Date.now();
  const levelId = firstStr(p.level_id, p.levelId, p.level) ?? 'unknown', meta = LEVEL_META.get(levelId);
  const outcome = normalizeOutcome(p.outcome);
  const appVersion = parseSemverClean(firstStr(p.app_version, p.$app_version, p.appVersion));
  const equipped = asStringRecord(p.equipped_evolutions ?? p.equippedEvolutions);
  const peakBase = optNum(p.peak_base_damage ?? p.peakBaseDamage), synScore = optNum(p.synergy_score_total ?? p.synergyScoreTotal);
  const mode = normalizeMode(p.mode, levelId);
  const floorAttempt = num(p.lab_floor_attempt, 1);
  const rawWeaponsOffered = asStringArray(p.weapons_offered);
  const rawWeaponsBought = asStringArray(p.weapons_bought);
  const labWeaponOffers =
    mode === 'lab' && rawWeaponsOffered.length === 0 && floorAttempt <= 1
      ? asStringArray(p.lab_shop_offered_items).filter(id => LAB_WEAPON_MAP.has(id))
      : rawWeaponsOffered;
  const labWeaponBuys =
    mode === 'lab' && rawWeaponsBought.length === 0 && floorAttempt <= 1
      ? asStringArray(p.lab_shop_bought_items).filter(id => LAB_WEAPON_MAP.has(id))
      : rawWeaponsBought;
  return {
    fightId: firstStr(p.fight_id, p.fightId, raw.uuid) ?? `${timestampMs}-${levelId}`,
    distinctId: firstStr(raw.distinct_id, raw.distinctId, p.distinct_id) ?? 'anon',
    playerCode: firstStr(p.player_code) ?? 'ANON', sessionId: firstStr(p.$session_id) ?? `sess-${toDayKey(timestampMs)}`,
    timestampMs, dayKey: toDayKey(timestampMs), appVersion,
    balanceEra: typeof p.balance_era === 'string' && p.balance_era.trim() ? p.balance_era.trim() : (getEraForVersion(appVersion)?.id ?? null),
    env: typeof p.env === 'string' && p.env.trim() ? p.env.trim().toLowerCase() : undefined,
    practice: asBool(p.practice) || outcome === 'practice', tailwindActive: asBool(p.tailwindActive ?? p.tailwind_active),
    mode, levelId, levelName: firstStr(p.level_name) ?? meta?.name ?? levelId,
    levelOrder: num(p.level_order, meta?.order ?? 0), world: num(p.world, 1),
    spireAct: optNum(p.spire_act ?? p.spireAct), spireFloor: optNum(p.spire_floor ?? p.spireFloor),
    spireAscension: optNum(p.spire_ascension ?? p.spireAscension), spireNodeKind: firstStr(p.spire_node_kind, p.spireNodeKind),
    fighter: typeof p.fighter === 'string' ? normalizeFighterName(p.fighter) : 'Unknown', foe: firstStr(p.foe) ?? 'Unknown',
    outcome, stars: num(p.stars, 0), durationMs: num(p.duration_ms ?? p.durationMs, 0), damage: num(p.damage, 0),
    dpm: num(p.dpm, 0), sets: num(p.sets, 0), mistakes: num(p.mistakes, 0),
    helpedSets: num(p.helped_sets ?? p.helpedSets, 0), hintsUsed: num(p.hints_used ?? p.hintsUsed, 0),
    biggestHitShare: num(p.biggest_hit_share ?? p.biggestHitShare, 0), triggeredDamageShare: num(p.triggered_damage_share, 0),
    medianFindMs: optNum(p.median_find_ms), maxDroughtMs: num(p.max_drought_ms, num(p.duration_ms, 0)),
    closeCall: asBool(p.close_call ?? p.closeCall), diedWithHints: asBool(p.died_with_hints ?? p.diedWithHints),
    weapons: uniqueIds(asStringArray(p.weapons)), weaponsOffered: labWeaponOffers,
    weaponsPicked: asStringArray(p.weapons_picked), weaponsBought: labWeaponBuys,
    evolutions: asStringArray(p.evolutions ?? p.lab_evolved_weapons ?? p.evolutions_forged),
    ...(Object.keys(equipped).length > 0 ? { equippedEvolutions: equipped } : {}),
    ...(peakBase !== null ? { peakBaseDamage: peakBase } : {}), ...(synScore !== null ? { synergyScoreTotal: synScore } : {}),
    funRating: parseFunRating(p.fun_rating ?? p.funRating), funTags: validTags(asStringArray(p.fun_tags)),
    journeyStage: typeof p.journey_stage === 'string' ? (p.journey_stage as JourneyStage) : undefined,
  };
};

export const parseAnalyticsImportJson = (rawText: string): { rows: NormalizedFightRow[]; error?: string } => {
  const trimmed = rawText.trim();
  if (!trimmed) return { rows: [], error: 'Empty input.' };
  let list: unknown[] = [];
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) list = parsed;
    else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.columns) && obj.columns.every((c): c is string => typeof c === 'string') &&
          Array.isArray(obj.results) && obj.results.every(r => Array.isArray(r))) {
        list = (obj.results as unknown[][]).map(r => Object.fromEntries(
          (obj.columns as string[]).map((c, i) => [c, c === 'properties' && typeof r[i] === 'string' ? (() => { try { return JSON.parse(r[i] as string); } catch { return {}; } })() : r[i]])
        ));
      } else {
        const arr = obj.results ?? obj.events ?? obj.batch ?? obj.fights;
        if (Array.isArray(arr)) list = arr;
        else if (typeof obj.event === 'string' || typeof obj.fight_id === 'string') list = [obj];
      }
    }
  } catch (err) {
    const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return { rows: [], error: err instanceof Error ? err.message : 'Invalid JSON' };
    try { list = lines.map(l => JSON.parse(l)); } catch { return { rows: [], error: err instanceof Error ? err.message : 'Invalid JSON / NDJSON' }; }
  }
  if (list.length === 0) return { rows: [], error: 'No fight_ended events found in JSON.' };

  const byId = new Map<string, NormalizedFightRow>(), late = new Map<string, LateFunRating>();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (obj.event === 'fight_rated') { const flat = flattenEventProps(obj); recordLateRating(late, flat, parseRawTs(obj, flat), true); continue; }
    const row = normalizePostHogLikeEvent(obj);
    if (!row) continue;
    const prev = byId.get(row.fightId);
    byId.set(row.fightId, prev ? mergeTimedFeedback(prev, row) : row);
  }
  for (const [fid, lr] of late) {
    const cur = byId.get(fid);
    if (!cur) continue;
    cur.funRating = lr.funRating;
    if (lr.hasExplicitTags || lr.funTags.length > 0) cur.funTags = validTags(lr.funTags);
  }
  const rows = [...byId.values()].sort((a, b) => a.timestampMs - b.timestampMs);
  return rows.length > 0 ? { rows } : { rows: [], error: 'JSON parsed, but contained 0 fight_ended records.' };
};

/** This device's own finished floors, one row per fight (the newest copy of an event wins, a rating is never lost). */
export const localAnalyticsRows = (localEvents: readonly LocalAnalyticsEvent[]): NormalizedFightRow[] => {
  const byId = new Map<string, NormalizedFightRow>();
  for (const ev of localEvents) {
    if (ev.event !== 'fight_ended') continue;
    const row = normalizePostHogLikeEvent(ev as unknown as Record<string, unknown>);
    if (!row) continue;
    const prev = byId.get(row.fightId);
    byId.set(row.fightId, { ...row, funRating: row.funRating ?? prev?.funRating ?? null, funTags: row.funTags.length > 0 ? row.funTags : prev?.funTags ?? [] });
  }
  return [...byId.values()].sort((a, b) => a.timestampMs - b.timestampMs);
};

const stageOfPlayer = (maxOrd: number, cleared: number, adv: number, fp: number): JourneyStage =>
  cleared >= 12 || maxOrd >= 20 ? 'veteran' : maxOrd >= 15 ? 'late_adventure' : maxOrd >= 7 ? 'mid_adventure'
    : adv > 0 && cleared >= 1 ? 'early_adventure' : fp >= 2 && adv === 0 ? 'free_play_explorer' : adv + fp > 0 ? 'onboarding' : 'new_player';

const STAGE_ORDER: JourneyStage[] = ['new_player', 'onboarding', 'free_play_explorer', 'early_adventure', 'mid_adventure', 'late_adventure', 'veteran'];

export const analyzeFights = (rawRows: readonly NormalizedFightRow[], options: AnalyzeFightsOptions = {}): AnalyticsDashboardReport => {
  const eraScope = options.eraScope ?? 'all', modeFilter = options.modeFilter ?? 'all', hygiene = options.hygiene ?? 'off';
  const activeMinVersion = eraScope === 'current' ? getMinValidVersion('all', undefined, modeFilter === 'all' ? undefined : modeFilter)
    : eraScope !== 'all' ? (getEraById(eraScope)?.minVersion ?? (semverToNumeric(eraScope) !== null ? eraScope : null)) : null;

  const filterAudit: DashboardFilterAudit = {
    inputCount: rawRows.length, keptCount: 0, droppedByVersion: 0, droppedByEnv: 0, droppedByMode: 0,
    droppedByPractice: 0, droppedByTailwind: 0, droppedByBug: 0, droppedByShort: 0, droppedByCoached: 0,
    activeMinVersion, eraScope, hygiene,
  };
  const rows: NormalizedFightRow[] = [];
  for (const r of rawRows) {
    if (modeFilter !== 'all' && r.mode !== modeFilter) { filterAudit.droppedByMode += 1; continue; }
    if (activeMinVersion !== null && !isVersionAtLeast(r.appVersion, activeMinVersion)) { filterAudit.droppedByVersion += 1; continue; }
    if (hygiene === 'prod_clean') {
      if (!(options.includeDev ?? false) && r.env !== 'prod') { filterAudit.droppedByEnv += 1; continue; }
      if (r.practice || r.outcome === 'practice') { filterAudit.droppedByPractice += 1; continue; }
      if (r.tailwindActive) { filterAudit.droppedByTailwind += 1; continue; }
      if (r.funTags.includes('bug_in_game')) { filterAudit.droppedByBug += 1; continue; }
      if (r.outcome !== 'won' && (r.sets < 3 || r.durationMs < 10_000)) { filterAudit.droppedByShort += 1; continue; }
      if (r.levelId === 'lab-demo') { filterAudit.droppedByCoached += 1; continue; }
    }
    rows.push(r);
  }
  rows.sort((a, b) => a.timestampMs - b.timestampMs);
  filterAudit.keptCount = rows.length;

  const climbRows = rows.filter(r => r.mode === 'lab' && r.levelOrder > 0);
  const uniquePlayers = new Set(rows.map(r => r.distinctId)).size, sessionsCount = new Set(rows.map(r => r.sessionId)).size;
  const decidedAll = rows.filter(r => isDecided(r.outcome)), winsAll = decidedAll.filter(r => isClear(r.outcome));
  const ratedAll = rows.filter(r => r.funRating !== null);
  const funUpCount = ratedAll.filter(r => r.funRating === 'up').length, funDownCount = ratedAll.filter(r => r.funRating === 'down').length;

  const byPlayer = groupBy(rows, r => r.distinctId);
  const maxTs = rows.reduce((m, r) => Math.max(m, r.timestampMs), 0);
  const retStats = [0, 1, 3, 7, 14, 30].map(day => ({ day, eligible: 0, retained: 0 }));
  const players: PlayerJourneySummary[] = [], playerMaxOrder = new Map<string, number>();
  const stageMap = new Map<JourneyStage, { players: number; fights: number; up: number; rated: number }>();

  for (const [did, pRows] of byPlayer) {
    const firstMs = pRows[0].timestampMs, last = pRows[pRows.length - 1];
    const offsets = new Set(pRows.map(r => Math.floor((r.timestampMs - firstMs) / 86_400_000)));
    const span = Math.floor((maxTs - firstMs) / 86_400_000);
    for (const s of retStats) { if (span >= s.day) { s.eligible += 1; if (s.day === 0 || offsets.has(s.day) || offsets.has(s.day + 1)) s.retained += 1; } }

    const pDec = pRows.filter(r => isDecided(r.outcome)), pWins = pDec.filter(r => isClear(r.outcome));
    const pRated = pRows.filter(r => r.funRating !== null), pUp = pRated.filter(r => r.funRating === 'up').length;
    const cleared = new Set(pRows.filter(r => r.mode === 'lab' && isClear(r.outcome)).map(r => r.levelId));
    let maxOrd = 0, hiId = pRows[0].levelId, advMax = 0;
    for (const r of pRows) {
      if (r.levelOrder >= maxOrd) { maxOrd = r.levelOrder; hiId = r.levelId; }
      if (r.mode === 'lab' && r.levelOrder > advMax) advMax = r.levelOrder;
    }
    playerMaxOrder.set(did, advMax);
    const stage = last.journeyStage ?? stageOfPlayer(maxOrd, cleared.size, pRows.filter(r => r.mode === 'adventure').length, pRows.filter(r => r.mode === 'free_play').length);
    const st = stageMap.get(stage) ?? { players: 0, fights: 0, up: 0, rated: 0 };
    stageMap.set(stage, { players: st.players + 1, fights: st.fights + pRows.length, up: st.up + pUp, rated: st.rated + pRated.length });
    players.push({
      distinctId: did, playerCode: last.playerCode, stage, totalFights: pRows.length, wins: pWins.length,
      winRate: pDec.length > 0 ? pWins.length / pDec.length : null, funRate: pRated.length > 0 ? pUp / pRated.length : null,
      highestLevelOrder: maxOrd, highestLevelId: hiId, daysActive: new Set(pRows.map(r => r.dayKey)).size,
      lastPlayedMs: last.timestampMs, lastOutcome: last.outcome,
    });
  }
  players.sort((a, b) => b.totalFights - a.totalFights);

  const stratumKey = (r: NormalizedFightRow) =>
    r.mode === 'spire' ? `spire:${r.spireAct ?? r.world}:${r.spireNodeKind ?? 'std'}` : `${r.mode}:${r.levelId}`;
  const sBuckets = new Map<string, { wins: number; dec: number }>();
  for (const r of rows) {
    if (r.practice || r.outcome === 'practice' || !isDecided(r.outcome)) continue;
    const k = stratumKey(r), b = sBuckets.get(k) ?? { wins: 0, dec: 0 };
    b.dec += 1; if (isClear(r.outcome)) b.wins += 1; sBuckets.set(k, b);
  }
  const sBase = new Map([...sBuckets.entries()].filter(([, b]) => b.dec > 0).map(([k, b]) => [k, b.wins / b.dec]));

  const orderedLvls = [...groupBy(climbRows, r => r.levelId).entries()].sort((a, b) => (a[1][0]?.levelOrder ?? 0) - (b[1][0]?.levelOrder ?? 0) || a[0].localeCompare(b[0]));
  const topFunnel = Math.max(1, orderedLvls.length > 0 ? new Set(orderedLvls[0][1].map(r => r.distinctId)).size : uniquePlayers);
  const funnel: FunnelRow[] = orderedLvls.map(([levelId, lRows]) => {
    const s0 = lRows[0], pIds = new Set(lRows.map(r => r.distinctId)), cIds = new Set(lRows.filter(r => isClear(r.outcome)).map(r => r.distinctId));
    const dropped = [...pIds].filter(d => (playerMaxOrder.get(d) ?? 0) <= s0.levelOrder && !cIds.has(d)).length;
    const dec = lRows.filter(r => isDecided(r.outcome)), wins = dec.filter(r => isClear(r.outcome)).length;
    const losses = lRows.filter(r => r.outcome === 'lost').length, abandons = lRows.filter(r => r.outcome === 'left').length;
    const rated = lRows.filter(r => r.funRating !== null), funUp = rated.filter(r => r.funRating === 'up').length;
    const negCounts = new Map<FunTag, number>();
    for (const r of rated) if (r.funRating === 'down') for (const t of r.funTags) incMap(negCounts, t);
    let topNegativeTag: string | null = null, bestC = 0;
    for (const [t, c] of negCounts) if (c > bestC) { bestC = c; topNegativeTag = FUN_TAG_LABELS[t]; }
    const winRate = dec.length > 0 ? wins / dec.length : 1, abandonRate = lRows.length > 0 ? abandons / lRows.length : 0;
    const funRate = rated.length > 0 ? funUp / rated.length : null, nextLevelDropPct = pIds.size > 0 ? dropped / pIds.size : 0;
    return {
      levelId, levelName: s0.levelName, levelOrder: s0.levelOrder, world: s0.world,
      playersReached: pIds.size, playersCleared: cIds.size, funnelPct: Math.min(1, pIds.size / topFunnel), nextLevelDropPct,
      attempts: lRows.length, wins, losses, abandons, winRate, abandonRate,
      attemptsPerClear: cIds.size > 0 ? Math.round((lRows.length / cIds.size) * 100) / 100 : null,
      avgDurationMs: Math.round(lRows.reduce((s, r) => s + r.durationMs, 0) / Math.max(1, lRows.length)),
      avgDpm: Math.round(lRows.reduce((s, r) => s + r.dpm, 0) / Math.max(1, lRows.length)),
      funRatedCount: rated.length, funUpCount: funUp, funRate,
      diedWithHintsPct: losses > 0 ? lRows.filter(r => r.outcome === 'lost' && r.diedWithHints).length / losses : 0,
      closeCallPct: lRows.length > 0 ? lRows.filter(r => r.closeCall).length / lRows.length : 0,
      topNegativeTag,
      churnWallScore: lRows.length >= 3 ? Math.round(Math.min(100, (nextLevelDropPct * 0.4 + (1 - winRate) * 0.25 + abandonRate * 0.2 + (funRate !== null ? (1 - funRate) * 0.15 : 0)) * 100)) : 0,
    };
  });

  const buildBal = (category: DashboardBalanceEntity, idsOf: (r: NormalizedFightRow) => string[], nameOf: (id: string) => string): BalanceRow[] => {
    const map = new Map<string, { used: number; dec: number; wins: number; exp: number; dpm: number; trig: number; fR: number; fU: number; off: number; pick: number }>();
    const get = (id: string) => { let a = map.get(id); if (!a) { a = { used: 0, dec: 0, wins: 0, exp: 0, dpm: 0, trig: 0, fR: 0, fU: 0, off: 0, pick: 0 }; map.set(id, a); } return a; };
    for (const r of rows) {
      if (r.practice || r.outcome === 'practice' || r.mode === 'free_play') continue;
      if (category === 'weapon') { for (const id of r.weaponsOffered) get(id).off += 1; for (const id of [...r.weaponsPicked, ...r.weaponsBought]) get(id).pick += 1; }
      const bw = sBase.get(stratumKey(r)), dec = isDecided(r.outcome) && bw !== undefined, won = isClear(r.outcome);
      for (const id of new Set(idsOf(r))) {
        const a = get(id); a.used += 1; a.dpm += r.dpm; a.trig += r.triggeredDamageShare;
        if (r.funRating !== null) { a.fR += 1; if (r.funRating === 'up') a.fU += 1; }
        if (dec) { a.dec += 1; if (won) a.wins += 1; a.exp += bw!; }
      }
    }
    return [...map.entries()].map(([id, a]): BalanceRow => {
      const rawWinRate = a.dec > 0 ? a.wins / a.dec : null, expectedWinRate = a.dec > 0 ? a.exp / a.dec : null;
      const adjustedWinDelta = rawWinRate !== null && expectedWinRate !== null ? round3(rawWinRate - expectedWinRate) : null;
      const funRate = a.fR > 0 ? a.fU / a.fR : null, lowSample = a.used < 5;
      const status: BalanceStatus = lowSample ? 'low_sample' : adjustedWinDelta !== null && adjustedWinDelta >= 0.08 && a.used >= 8 ? 'overpowered'
        : adjustedWinDelta !== null && adjustedWinDelta <= -0.08 && a.used >= 8 ? 'undertuned'
          : funRate !== null && funRate < 0.58 && a.fR >= 5 ? 'frustrating'
            : funRate !== null && funRate >= 0.8 && (adjustedWinDelta ?? 0) >= -0.04 ? 'crowd_pleaser' : 'balanced';
      return {
        id, name: nameOf(id), category, ...(category === 'evolution' ? { weaponId: id, weaponName: resolveWeaponName(id) } : {}),
        usedCount: a.used, decidedCount: a.dec, wins: a.wins, rawWinRate, expectedWinRate, adjustedWinDelta,
        offeredCount: a.off, pickedOrBoughtCount: a.pick, pickRate: a.off > 0 ? a.pick / a.off : null,
        funRatedCount: a.fR, funRate, avgDpm: a.used > 0 ? Math.round(a.dpm / a.used) : 0,
        avgTriggeredShare: a.used > 0 ? round3(a.trig / a.used) : 0, lowSample, status,
      };
    }).sort((a, b) => b.usedCount - a.usedCount);
  };

  const weapons = buildBal('weapon', r => r.weapons, resolveWeaponName);
  const fighters = buildBal('fighter', r => (r.fighter && r.fighter !== 'Unknown' ? [r.fighter] : []), id => id);
  const evolutions = buildBal('evolution', r => r.evolutions, resolveEvolutionName);

  const funRateOf = (sub: readonly NormalizedFightRow[]) => { const r = sub.filter(x => x.funRating !== null); return r.length > 0 ? r.filter(x => x.funRating === 'up').length / r.length : null; };
  const winR = rows.filter(r => isClear(r.outcome)), lossR = rows.filter(r => r.outcome === 'lost');
  const closeR = rows.filter(r => r.closeCall), fastR = rows.filter(r => r.maxDroughtMs <= 12_000), droughtR = rows.filter(r => r.maxDroughtMs > 18_000);
  const tagCounts = new Map<FunTag, number>();
  let totalTags = 0;
  for (const r of ratedAll) for (const t of r.funTags) { incMap(tagCounts, t); totalTags += 1; }
  const seg = (label: string, sub: readonly NormalizedFightRow[]): SegmentFunMetric => ({ label, sample: sub.filter(r => r.funRating !== null).length, funRate: funRateOf(sub) });

  return {
    totalFights: rows.length, adventureFights: rows.filter(r => r.mode === 'adventure').length, spireFights: rows.filter(r => r.mode === 'spire').length,
    freePlayFights: rows.filter(r => r.mode === 'free_play').length, classicFights: rows.filter(r => r.mode === 'classic').length, labFights: rows.filter(r => r.mode === 'lab').length,
    uniquePlayers, sessionsCount, avgFightsPerSession: sessionsCount > 0 ? round1(rows.length / sessionsCount) : 0,
    overallWinRate: decidedAll.length > 0 ? winsAll.length / decidedAll.length : null,
    abandonRate: rows.length > 0 ? rows.filter(r => r.outcome === 'left').length / rows.length : 0,
    funRatedCount: ratedAll.length, funUpCount, funDownCount,
    overallFunRate: ratedAll.length > 0 ? funUpCount / ratedAll.length : null,
    funConfidenceInterval: wilsonCI(funUpCount, ratedAll.length),
    retention: retStats.map(s => ({ day: s.day, label: `D${s.day}`, eligiblePlayers: s.eligible, retainedPlayers: s.retained, rate: s.eligible > 0 ? round3(s.retained / s.eligible) : 0 })),
    journeyBreakdown: STAGE_ORDER.filter(s => stageMap.has(s)).map(stage => { const s = stageMap.get(stage)!; return { stage, players: s.players, fights: s.fights, funRate: s.rated > 0 ? s.up / s.rated : null }; }),
    funnel,
    balance: { weapons, fighters, evolutions },
    enjoyment: {
      winFunRate: funRateOf(winR), lossFunRate: funRateOf(lossR), closeCallFunRate: funRateOf(closeR),
      normalFunRate: funRateOf(rows.filter(r => !r.closeCall)), fastBoardFunRate: funRateOf(fastR), droughtFunRate: funRateOf(droughtR),
      diedWithHintsRate: lossR.length > 0 ? lossR.filter(r => r.diedWithHints).length / lossR.length : null,
      segments: [seg('Wins / Survived', winR), seg('Losses', lossR), seg('Close Calls', closeR), seg('Fast Boards (<=12s drought)', fastR), seg('Board Drought (>18s)', droughtR)],
      modeBreakdown: (['adventure', 'spire', 'free_play', 'classic', 'lab'] as FightMode[]).map(mode => {
        const sub = rows.filter(r => r.mode === mode);
        return { mode, fights: sub.length, funRate: funRateOf(sub), avgDurationMs: sub.length > 0 ? Math.round(sub.reduce((s, r) => s + r.durationMs, 0) / sub.length) : 0 };
      }),
      tags: [...POSITIVE_FUN_TAGS.map(t => ({ ...t, polarity: 'up' as const })), ...NEGATIVE_FUN_TAGS.map(t => ({ ...t, polarity: 'down' as const }))]
        .map(t => { const c = tagCounts.get(t.id) ?? 0; return { tag: t.id, label: t.label, polarity: t.polarity, count: c, sharePct: totalTags > 0 ? round3(c / totalTags) : 0 }; })
        .filter(t => t.count > 0).sort((a, b) => b.count - a.count),
    },
    players, filterAudit,
  };
};

// ─── Deterministic Cohort Simulator ────────────────────────────────────────

const pickOne = <T>(arr: readonly T[], rng: () => number): T => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

/** A made-up group of players climbing Summit Peak, the same every time, for looking at the page without real data. */
export const generateSimulatedCohort = (seed = 20261115, playerCount = 60): NormalizedFightRow[] => {
  const rng = createMulberry32(seed), rows: NormalizedFightRow[] = [];
  const startEpoch = Date.UTC(2026, 9, 25, 16, 0, 0), weaponIds = LAB_WEAPONS.map(w => w.id);
  const [strong, weak] = weaponIds;
  let seq = 0;

  for (let p = 0; p < playerCount; p++) {
    const code = String(p + 1).padStart(3, '0'), distinctId = `sim-player-${code}`;
    const skill = (rng() - 0.48) * 0.24, installDay = Math.floor(rng() * 14), maxDays = 1 + Math.floor(rng() * 8);
    let churned = false;
    for (let d = 0; d < maxDays && !churned; d++) {
      if (d > 0 && rng() > (d === 1 ? 0.56 : 0.42)) continue;
      const dayTs = startEpoch + (installDay + d) * 86_400_000 + Math.floor(rng() * 28_800_000);
      const fighter = pickOne(CANONICAL_FIGHTER_LIST, rng), weapons: string[] = [], evolutions: string[] = [];
      for (const [i, floor] of FLOORS.entries()) {
        const offered = [...new Set([pickOne(weaponIds, rng), pickOne(weaponIds, rng), pickOne(weaponIds, rng)])], bought = pickOne(offered, rng);
        if (!weapons.includes(bought)) weapons.push(bought);
        if (i >= 2 && rng() < 0.5) { const w = pickOne(weapons, rng); if (!evolutions.includes(w)) evolutions.push(w); }
        const winProb = Math.max(0.1, Math.min(0.97, 0.95 - i * 0.07 + skill + (weapons.includes(strong) ? 0.12 : 0) - (weapons.includes(weak) ? 0.1 : 0)));
        const roll = rng(), outcome: BattleOutcome = roll < 0.05 ? 'left' : roll < 0.05 + 0.95 * winProb ? 'won' : 'lost';
        const maxDroughtMs = Math.round((outcome === 'won' ? 6_500 : 11_000) + rng() * 14_000);
        const closeCall = outcome !== 'left' && rng() < 0.32;
        const fun = (outcome === 'left' ? 0.2 : outcome === 'lost' ? 0.4 : 0.86) + (closeCall && outcome === 'won' ? 0.1 : 0) - (maxDroughtMs > 18_000 ? 0.2 : 0);
        const funRating: FunRating | null = rng() < 0.68 ? (rng() < fun ? 'up' : 'down') : null;
        const ts = dayTs + i * 150_000;
        rows.push({
          fightId: `sim-${++seq}`, distinctId, playerCode: `TRIO-SIM${code}`, sessionId: `${distinctId}-s${d + 1}`, timestampMs: ts, dayKey: toDayKey(ts),
          appVersion: CURRENT_BALANCE_ERA.minVersion, balanceEra: CURRENT_BALANCE_ERA_ID, env: 'prod', practice: false,
          mode: 'lab', levelId: floor.id, levelName: floor.name, levelOrder: floor.order, world: 1,
          fighter, foe: enemyForLabFloor(floor.order).name, outcome, stars: outcome === 'won' ? 1 + Math.floor(rng() * 3) : 0,
          durationMs: Math.round(45_000 + rng() * 60_000), damage: Math.round((200 + i * 400) * (0.7 + rng())), dpm: Math.round((180 + i * 260) * (0.7 + rng())),
          sets: 6 + Math.floor(rng() * 14), mistakes: Math.floor(rng() * (outcome === 'lost' ? 5 : 2)), triggeredDamageShare: round3(0.15 + rng() * 0.45),
          medianFindMs: Math.round(3200 + rng() * 3500), maxDroughtMs, closeCall, diedWithHints: outcome === 'lost' && rng() < 0.5,
          weapons: [...weapons], weaponsOffered: offered, weaponsPicked: [], weaponsBought: [bought], evolutions: [...evolutions],
          funRating, funTags: funRating === null ? [] : [funRating === 'up' ? (closeCall ? 'close_call' : 'satisfying_combos') : (maxDroughtMs > 18_000 ? 'too_slow' : 'too_hard')],
        });
        if (outcome === 'left' && rng() < 0.45) churned = true;
        if (outcome !== 'won') break;
      }
    }
  }
  return rows;
};
