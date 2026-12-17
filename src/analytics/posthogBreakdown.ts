/**
 * Pure PostHog Game Breakdown, Point Attribution, In-Battle Scaling & HP/Time Budget engine.
 * Zero RN/MMKV/Expo imports — safe for pure Node CLI (`tsx`), Jest, and Expo/RN.
 */
import { LEVELS } from '@/adventure/data/levels';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { resolveParrySpec } from '@/adventure/data/parry';
import { ownerOfEvent } from '@/adventure/data/weaponGuide';
import { isBoardTraitMultItem, resolveDamageSourceMeta } from '@/adventure/engine/damageStory';
import { inflateAction, replayFight, type FightRecording } from '@/adventure/engine/replay';
import { createRun, runReducer, type RunAction } from '@/adventure/engine/run';
import type {
  AdventureSave, BiomeId, DimensionProfile, FightLogEntry, FightLogLine, LevelDef, LevelHazards,
  ParryPenalty, ParryRequirement, ParrySpec, RunEventType, RunState, ScalingTier, SummitRunScaling,
} from '@/adventure/types';
import type { IconName } from '@/components/Icon';
import { ascensionModifiers } from '@/spire/data/ascensions';
import { actThemeFor, expectedSpireEncounterBudget } from '@/spire/data/encounters';
import { SPIRE_FIGHT_FEATURES, buildSpireWeaponBuilds } from '@/spire/engine/bridge';
import { normalizeFighterName } from '@/utils/fighterMigration';
import { CURRENT_BALANCE_ERA_ID, getEraForVersion, type FightModeFilter } from './balanceEras';
import {
  asBool, asNum, asOptNum, asStringArray, asStringRecord, countOutcomes, firstStr, flattenEventProps,
  groupBy, median, mergeTimedFeedback, normalizeMode, normalizeOutcome, normalizeWeaponIds, optMedian,
  parseFunRating, parseJsonObject, parseOptBool, parseRawTs, pct3, percentile, recordLateRating,
  round1, round3, zeroRecord, type LateFunRating,
} from './normalizers';
import { filterFightEvents, type PostHogAuditLedger, type PostHogFilterOptions } from './posthogRules';

export const ATTRIBUTION_CATEGORY_LABELS = {
  base_cards: 'Base Set Cards', card_power: 'Card Power / Holo', slot_power: 'Board-Slot Power',
  weapons_flat: 'Weapons (Flat)', evolutions_flat: 'Evolutions (Flat)', skill_tree: 'Legacy Skill Nodes',
  fighter_passive: 'Fighter Passives', workshop: 'Workshop Upgrades', synergy_hooks: 'Synergy Hooks',
  other_flat: 'Other Set Flat', multipliers: 'Multipliers (Surge/Rainbow/Holo/Parry/Evos)',
  post_mult_extras: 'Post-Mult Extras', triggered_weapons: 'Triggered Weapons',
  triggered_evos: 'Triggered Evolutions', triggered_passives: 'Triggered Passives',
  triggered_fire_collateral: 'Burn & Collateral', triggered_other: 'Other Triggered',
} as const;
export type AttributionCategoryKey = keyof typeof ATTRIBUTION_CATEGORY_LABELS;
export const ATTRIBUTION_CATEGORY_ORDER = Object.keys(ATTRIBUTION_CATEGORY_LABELS) as readonly AttributionCategoryKey[];

export const ATTRIBUTION_PILLAR_LABELS = {
  passives: 'Fighter Passives', weapons: 'Weapons', evolutions: 'Evolutions', core_match: 'Core Match & Encounter',
} as const;
export type AttributionPillarKey = keyof typeof ATTRIBUTION_PILLAR_LABELS;
export const ATTRIBUTION_PILLAR_ORDER = Object.keys(ATTRIBUTION_PILLAR_LABELS) as readonly AttributionPillarKey[];

export const FOUR_PILLAR_LABELS = {
  passives: 'Passives (Base)', base_weapons: 'Base Weapons', base_evolutions: 'Base Evolutions',
  long_term_scaling: 'Long-Term Scaling', core_match: 'Core Match & Encounter',
} as const;
export type FourPillarKey = keyof typeof FOUR_PILLAR_LABELS;
export const FOUR_PILLAR_ORDER = Object.keys(FOUR_PILLAR_LABELS) as readonly FourPillarKey[];
export const FOUR_PILLAR_BUILD_ORDER = ['passives', 'base_weapons', 'base_evolutions', 'long_term_scaling'] as const;
export const FOUR_PILLAR_TARGETS_PCT = { passives: 10, base_weapons: 20, base_evolutions: 20, long_term_scaling: 50 } as const;

export const SCALING_ORIGIN_LABELS = {
  from_evolutions: 'Evolutions Scaling', from_weapons: 'Weapons Growth & Scaling',
  from_passives: 'Fighter Passives', from_summit: 'Starfall Summit Cross-Floor',
  from_board_other: 'Board & Other Scaling',
} as const;
export type ScalingOriginKey = keyof typeof SCALING_ORIGIN_LABELS;
export const SCALING_ORIGIN_ORDER = Object.keys(SCALING_ORIGIN_LABELS) as readonly ScalingOriginKey[];

export const CORE_MATCH_SUB_LABELS = {
  base_cards: 'Base Set Cards',
  encounter_mechanics: 'Encounter Mechanics (Weakness / Parry / Surge / Purity / Traps)',
  card_holo_slot_power: 'Card / Holo / Board-Slot Power',
  workshop: 'Workshop Upgrades', other_core: 'Other Baseline',
} as const;
export type CoreMatchSubKey = keyof typeof CORE_MATCH_SUB_LABELS;
export const CORE_MATCH_SUB_ORDER = Object.keys(CORE_MATCH_SUB_LABELS) as readonly CoreMatchSubKey[];

export type ReplayFidelity = 'exact' | 'close' | 'drifted' | 'telemetry_only';
export type PacingVerdict = 'CRUSHED' | 'COMFORTABLE' | 'TIGHT' | 'TIMEOUT_WALL' | 'LETHAL_WALL' | 'LOW_SAMPLE';

export interface InBattleSetPoint {
  setIndex: number; tMs: number; setDamage: number; turnDamage: number; baseBeforeMult: number;
  multiplier: number; compoundingMult: number; scalingDamage: number; scalingSharePct: number;
}
export interface InBattleScalingCurve {
  sets: InBattleSetPoint[]; setCount: number; firstSetDamage: number; lastSetDamage: number; peakSetDamage: number;
  q1AvgDamage: number; q4AvgDamage: number; q4ToQ1Ratio: number | null; peakToFirstRatio: number | null;
  startMult: number; endMult: number; peakMult: number; perSetGrowthFactor: number | null;
}
export interface AggregatedScalingPoint {
  setIndex: number; fights: number; medianDamage: number; p25Damage: number; p75Damage: number;
  medianMult: number; medianScalingSharePct: number;
}
export interface AggregatedScalingSlice {
  key: string; label: string; fights: number; medianQ4ToQ1: number | null; medianPeakToFirst: number | null;
  medianStartMult: number; medianEndMult: number; medianPeakMult: number; medianPerSetGrowth: number | null;
  points: AggregatedScalingPoint[];
}
export interface SummitFloorAscensionRow {
  floor: number; act: number; rowInAct: number; nodeKind: 'skirmish' | 'elite' | 'boss'; label: string;
  expected1pHp: number; expectedTimerSec: number; fights: number; soloFights: number;
  observedFoeHpMedian: number | null; requiredDpmMedian: number | null; playerDpmMedian: number | null;
  dmgPerSetMedian: number | null; peakHitMedian: number | null; peakHitP90: number | null;
  setsMedian: number | null; timeUsedPctMedian: number | null; q4ToQ1Median: number | null;
}
export interface EncounterBudget {
  mode: FightModeFilter; timeSlottedSec: number | null; movesSlotted: number | null;
  expected1pHp: number | null; requiredDpm: number | null; spireRow: number | null;
}
type SourceMeta = { id: string; name: string; kind: string; weaponId?: string };
type SourceDmgEntry = SourceMeta & { pillar: AttributionPillarKey; damage: number };
export interface FightAttributionResult {
  fidelity: ReplayFidelity; replayError?: string; recordedDamage: number; replayedDamage: number;
  replayDiffPct: number | null; replayedSets: number; replayedBiggestHit?: number; replayedMatches?: number;
  replayedEvolutions?: number; replayedStatus?: RunState['status'];
  pillarDamage: Record<AttributionPillarKey, number>; fourPillarDamage: Record<FourPillarKey, number>;
  scalingOriginDamage: Record<ScalingOriginKey, number>; inBattleCurve: InBattleScalingCurve;
  coreMatchBreakdown: Record<CoreMatchSubKey, number>; categoryDamage: Record<AttributionCategoryKey, number>;
  multBreakdown: Record<string, number>; sourceDamage: Record<string, SourceDmgEntry>;
}
export interface BreakdownFightRow {
  fightId: string; playerCode: string; timestampMs: number; timestampIso: string; env: string;
  appVersion: string | null; eraId: string; mode: FightModeFilter; isCoop: boolean; coopPairId: string | null;
  levelId: string; levelName: string; levelOrder: number; world: number; boss: boolean; practice: boolean;
  tailwindActive: boolean; spireAct: number | null; spireFloor: number | null;
  spireAscension: number | null; spireNodeKind: string | null; fighter: string; foe: string;
  outcome: 'won' | 'survived' | 'lost' | 'practice' | 'left'; stars: number; durationMs: number; durationSec: number;
  sets: number; mistakes: number; helpedSets: number; hintsUsed: number; medianFindMs: number | null; maxDroughtMs: number;
  damage: number; setHitDamage: number; triggeredDamage: number; triggeredDamageShare: number;
  biggestHit: number; biggestHitShare: number; peakBaseDamage: number | null; synergyScoreTotal: number | null;
  dpm: number; damagePerSet: number; foeMaxHp: number; foeHpLeft: number; foeHpPctLeft: number;
  timeSlottedSec: number | null; movesSlotted: number | null; timeUsedPct: number | null;
  requiredDpm: number | null; dpmRatio: number | null; damageToHpRatio: number | null; setsNeededEstimate: number | null;
  weapons: string[]; evolutionsForged: string[]; equippedEvolutions: Record<string, string>;
  spireWeaponLevels: Record<string, number>; funRating: 'up' | 'down' | null; funTags: string[];
  attribution: FightAttributionResult;
}
export interface CoopDuoPlayerSlice {
  fightId: string; playerCode: string; fighter: string; outcome: string; damage: number;
  sets: number; sharePct: number; dpm: number; durationSec: number; weapons: string[];
}
export interface CoopDuoSummary {
  pairId: string; timestampIso: string; appVersion: string | null; eraId: string; levelId: string;
  spireAct: number | null; spireFloor: number | null; spireNodeKind: string | null; foe: string;
  foeMaxHp: number; timeSlottedSec: number | null; requiredDpm: number | null; combinedDamage: number;
  combinedDpm: number; combinedDmgToHpRatio: number | null; dpmRatio: number | null; carrySkewRatio: number;
  players: [CoopDuoPlayerSlice, CoopDuoPlayerSlice];
}
export interface ModeSummaryRow {
  label: string; mode: FightModeFilter; partyMode: 'solo' | 'coop' | 'all';
  totalFights: number; decidedFights: number; wins: number; survived: number; losses: number; abandoned: number;
  koPct: number | null; timeoutPct: number | null; clearPct: number | null; abandonPct: number; uniquePlayers: number;
  medianDurationSec: number; medianDpm: number; medianFoeHp: number; medianDmgToHpRatio: number | null;
  medianTimeUsedPct: number | null; medianDpmRatio: number | null; funRated: number; funPct: number | null;
}
export interface EraSummaryRow {
  eraId: string; versions: string[]; modes: string[]; totalFights: number; decidedFights: number;
  wins: number; survived: number; losses: number; abandoned: number; koPct: number | null; timeoutPct: number | null;
  medianDpm: number; earliestIso: string; latestIso: string;
}
export interface TelemetryAttributionGroup {
  groupType: 'mode' | 'world_or_act' | 'fighter'; key: string; label: string; fights: number;
  totalDamage: number; setHitDamage: number; triggeredDamage: number; setHitSharePct: number; triggeredSharePct: number;
  avgBiggestHitSharePct: number; avgPeakBaseDamage: number | null; avgSynergyScore: number | null;
  avgEvosForged: number; avgDamagePerSet: number;
}
export interface ReplayAttributionSlice {
  key: string; label: string; fights: number; exactOrCloseFights: number;
  totalReplayedDamage: number; totalRecordedDamage: number;
  pillarTotals: Record<AttributionPillarKey, number>; pillarSharesPct: Record<AttributionPillarKey, number>;
  buildPillarSharesPct: { passives: number; weapons: number; evolutions: number };
  fourPillarTotals: Record<FourPillarKey, number>; fourPillarTotalSharesPct: Record<FourPillarKey, number>;
  fourPillarBuildSharesPct: { passives: number; base_weapons: number; base_evolutions: number; long_term_scaling: number };
  scalingOriginTotals: Record<ScalingOriginKey, number>; scalingOriginSharesPct: Record<ScalingOriginKey, number>;
  coreMatchTotals: Record<CoreMatchSubKey, number>; coreMatchSharesPct: Record<CoreMatchSubKey, number>;
  categoryTotals: Record<AttributionCategoryKey, number>; categorySharesPct: Record<AttributionCategoryKey, number>;
  multBreakdownTotals: Record<string, number>; multBreakdownSharesPct: Record<string, number>;
}
export interface SourceLeaderboardRow {
  id: string; name: string; kind: string; pillar: AttributionPillarKey; weaponId?: string;
  fightsAttributed: number; totalDamage: number; shareOfReplayedDmgPct: number; avgDamagePerFight: number;
}
export interface HpTimeBudgetGroupRow {
  key: string; label: string; mode: FightModeFilter; worldOrAct: number; levelOrder: number; nodeKind: string;
  partyMode: 'solo' | 'coop'; fights: number; decided: number; wins: number; survived: number; losses: number; abandoned: number;
  koPct: number | null; timeoutPct: number | null; lossPct: number | null; foeMaxHpMedian: number;
  timeSlottedSec: number | null; movesSlotted: number | null; durationSecMedian: number; timeUsedPctMedian: number | null;
  requiredDpmMedian: number | null; actualDpmMedian: number; dpmRatioMedian: number | null; playerDmgMedian: number;
  dmgToHpRatioMedian: number | null; foeHpLeftPctMedian: number; dmgPerSetMedian: number; setsMedian: number;
  setsNeededMedian: number | null; verdict: PacingVerdict; rawVerdictHint: PacingVerdict; funPct: number | null;
}
export interface PostHogBreakdownReport {
  generatedAt: string; currentEraId: string; eraScope: string; includeDev: boolean;
  inventory: {
    rawEvents: number; dedupedFights: number; ratedFolds: number; excludedBugOrEmpty: number;
    prodFights: number; devFights: number; uniquePlayers: number; replayedTotal: number;
    fidelityCounts: Record<ReplayFidelity, number>; earliestIso: string | null; latestIso: string | null;
  };
  auditAdventureCurrent: PostHogAuditLedger; auditAdventureAllEras: PostHogAuditLedger;
  auditSpireCurrent: PostHogAuditLedger; auditSpireAllEras: PostHogAuditLedger;
  modeSummaries: ModeSummaryRow[]; eraSummaries: EraSummaryRow[]; telemetryAttribution: TelemetryAttributionGroup[];
  replayAttribution: {
    overall: ReplayAttributionSlice; byMode: ReplayAttributionSlice[]; byWorldOrAct: ReplayAttributionSlice[];
    byFighter: ReplayAttributionSlice[]; topSources: SourceLeaderboardRow[]; topPassives: SourceLeaderboardRow[];
    topWeapons: SourceLeaderboardRow[]; topEvolutions: SourceLeaderboardRow[]; topSkillNodes: SourceLeaderboardRow[];
  };
  inBattleScaling: {
    overall: AggregatedScalingSlice; byMode: AggregatedScalingSlice[];
    byWorldOrAct: AggregatedScalingSlice[]; byFighter: AggregatedScalingSlice[];
  };
  summitAscensionCurve: SummitFloorAscensionRow[];
  hpTimeAdventure: HpTimeBudgetGroupRow[]; hpTimeAdventureByWorld: HpTimeBudgetGroupRow[];
  hpTimeSpire: HpTimeBudgetGroupRow[]; coopDuos: CoopDuoSummary[]; fights: BreakdownFightRow[];
}
export interface ReplaySpireFightParams {
  levelId: string; foe: string; foeMaxHp: number; maxHearts: number | null; baseMaxHearts?: number | null;
  spireAct: number | null; spireAscension?: number | null; spireNodeKind: string | null; timeSlottedSec: number | null;
  spireWeaponLevels: Record<string, number>; summitScaling?: SummitRunScaling;
  startingHearts?: number | null; startingHints?: number | null; boardSize?: number | null; shadingSurge?: boolean | null;
  dimensions?: DimensionProfile | null; hazards?: LevelHazards | null; parry?: ParrySpec | null;
  biome?: BiomeId | null; difficulty?: number | null; extraEvolutionDurationMs?: number; extraEvolutionChargeBonus?: number;
  save: AdventureSave; recording: FightRecording;
}
export interface BuildBreakdownOptions {
  eraScope?: 'all' | 'current' | string; includeDev?: boolean; includePractice?: boolean; replayFights?: boolean;
}

// ─── Encounter Budgets & Source Classification ─────────────────────────────

const LEVEL_BY_ID = new Map<string, LevelDef>(LEVELS.map(l => [l.id, l]));
const LEVEL_BY_FOE = new Map<string, LevelDef>();
for (const lvl of LEVELS) {
  const name = lvl.foes[0]?.enemy ?? lvl.foes[0]?.name ?? lvl.name;
  if (name && !LEVEL_BY_FOE.has(name)) LEVEL_BY_FOE.set(name, lvl);
}
const parseSpireRow = (levelId: string, kind: string | null): number | null => {
  const m = /enc-a\d+-r(\d+)-/.exec(levelId);
  return m ? Number(m[1]) : kind === 'boss' ? 6 : null;
};

export const resolveEncounterBudget = (opts: {
  mode: FightModeFilter; levelId: string; foeMaxHp: number;
  spireAct?: number | null; spireAscension?: number | null; spireNodeKind?: string | null;
}): EncounterBudget => {
  const empty: EncounterBudget = { mode: opts.mode, timeSlottedSec: null, movesSlotted: null, expected1pHp: null, requiredDpm: null, spireRow: null };
  if (opts.mode === 'adventure') {
    const lvl = LEVEL_BY_ID.get(opts.levelId);
    if (!lvl) return empty;
    const t = lvl.rules.timer ?? null, hp = lvl.foes.reduce((s, f) => s + f.hp, 0);
    return { mode: opts.mode, timeSlottedSec: t, movesSlotted: lvl.rules.moves ?? null, expected1pHp: hp, requiredDpm: t && t > 0 ? round3((opts.foeMaxHp > 0 ? opts.foeMaxHp : hp) / (t / 60)) : null, spireRow: null };
  }
  if (opts.mode === 'spire') {
    const act = Math.max(1, opts.spireAct ?? 1);
    const kind = opts.spireNodeKind === 'boss' || opts.spireNodeKind === 'elite' ? opts.spireNodeKind : 'skirmish';
    const spireRow = parseSpireRow(opts.levelId, kind);
    const { hp, timer } = expectedSpireEncounterBudget({ act, row: spireRow ?? (kind === 'boss' ? 6 : 2), kind, ascension: opts.spireAscension ?? 0 });
    return { mode: opts.mode, timeSlottedSec: timer, movesSlotted: null, expected1pHp: hp, requiredDpm: round3((opts.foeMaxHp > 0 ? opts.foeMaxHp : hp) / (timer / 60)), spireRow };
  }
  return empty;
};

const EMPTY_CURVE = (): InBattleScalingCurve => ({
  sets: [], setCount: 0, firstSetDamage: 0, lastSetDamage: 0, peakSetDamage: 0, q1AvgDamage: 0, q4AvgDamage: 0,
  q4ToQ1Ratio: null, peakToFirstRatio: null, startMult: 1, endMult: 1, peakMult: 1, perSetGrowthFactor: null,
});

const emptyAttribution = (recordedDamage: number, replayError?: string): FightAttributionResult => ({
  fidelity: 'telemetry_only', ...(replayError ? { replayError } : {}),
  recordedDamage, replayedDamage: 0, replayDiffPct: null, replayedSets: 0,
  pillarDamage: zeroRecord(ATTRIBUTION_PILLAR_ORDER), fourPillarDamage: zeroRecord(FOUR_PILLAR_ORDER),
  scalingOriginDamage: zeroRecord(SCALING_ORIGIN_ORDER), inBattleCurve: EMPTY_CURVE(),
  coreMatchBreakdown: zeroRecord(CORE_MATCH_SUB_ORDER), categoryDamage: zeroRecord(ATTRIBUTION_CATEGORY_ORDER),
  multBreakdown: {}, sourceDamage: {},
});

const hasAny = (s: string, terms: readonly string[]): boolean => terms.some(t => s.includes(t));

const FIGHTER_PASSIVE_PREFIXES = [
  'scrappy', 'combo', 'hot streak', 'last stand', 'grudge', 'patience', 'big scoop', 'tidal counter', 'zoomies', 'nine lives',
  'fetch', 'turtle spot', 'turtle shatter', 'off-spot', 'monolith crash', 'cairn shatter', 'unanchored', 'white-hot ember', 'ember devour', 'ember burn', 'crucible blaze',
  'cold-bite', 'chromatic rung', 'prism apex', 'quadra apex', 'chromatic ladder', 'grand symphony', 'repeat note',
  'contraband set', 'counterfeit stamp', 'honest tax', '3rd-tap finale', 'blind 3rd finale', 'blind shell',
  'three-shell finale', 'plain tell', 'voltaic storm', 'supercell', 'voltaic arc', 'calm damper',
  'coiled ambush', 'twin fang', 'triple deathstrike', 'apex 4th fang',
  'slow stretch', 'double stretch', 'triple stretch', 'quad stretch',
  'third-card crown', '1st & 2nd card',
  'double-time beat', 'on-beat harmony', '4/4 pocket', 'peak coda', 'rushed', 'dragged',
] as const;

const isFighterPassiveLabel = (label: string, note?: string): boolean => {
  const low = label.replace(/!$/, '').trim().toLowerCase();
  return FIGHTER_PASSIVE_PREFIXES.some(p => low.startsWith(p)) || hasAny((note ?? '').toLowerCase(), ['passive', 'combo', 'missing heart']);
};

const resolvePillar = (
  sourceRef: string | undefined, causedByEvoId: string | undefined, label: string, note: string | undefined,
  metaId: string | undefined, metaKind: string | undefined, lastChargePillar?: AttributionPillarKey | null
): { pillar: AttributionPillarKey; coreSub?: CoreMatchSubKey } => {
  const ref = sourceRef ?? '', low = label.toLowerCase(), lowNote = (note ?? '').toLowerCase();
  if (ref.startsWith('upgrade:') || lowNote.includes('workshop') || low.includes('heavy hitter')) return { pillar: 'core_match', coreSub: 'workshop' };
  if (ref.startsWith('summit:')) return { pillar: 'core_match', coreSub: 'other_core' };
  if (ref.startsWith('evo:') || Boolean(causedByEvoId) || metaKind === 'evolution' || low.includes('active evo')) return { pillar: 'evolutions' };
  if (ref.startsWith('scaling_passive:') || ref.startsWith('passive:') || ref.startsWith('node:') || metaKind === 'skill') return { pillar: 'passives' };
  if (ref.startsWith('weapon:') || metaKind === 'weapon' || low.includes('time surge') || lowNote.includes('time conversion')) return { pillar: 'weapons' };
  if ((metaKind === 'passive' && !metaId?.startsWith('upgrade:')) || isFighterPassiveLabel(label, note)) return { pillar: 'passives' };
  if (low.includes('next-set') && lastChargePillar) return { pillar: lastChargePillar };
  if (hasAny(low, ['holo', 'board-slot power', 'slot power', 'card power'])) return { pillar: 'core_match', coreSub: 'card_holo_slot_power' };
  if (hasAny(low, ['weakness', 'surge', 'parry', 'counter', 'purity', 'bomb throw', 'trap']) || lowNote.includes('vulnerability') || metaId === 'fx:burn' || metaId === 'bonus:traps') {
    return { pillar: 'core_match', coreSub: 'encounter_mechanics' };
  }
  return { pillar: 'core_match', coreSub: 'other_core' };
};

const SCALING_LABEL_TERMS = [
  'board-slot power', '(slot)', 'slot power', 'battle scaling', 'summit resonance',
  'starforge', 'snowball', 'echo amplification', 'mark amplification', 'burn amplification',
] as const;

const inferScalingTier = (explicitTier: ScalingTier | undefined, sourceRef: string | undefined, label?: string, note?: string): ScalingTier => {
  if (explicitTier === 'scaling' || explicitTier === 'base') return explicitTier;
  const ref = sourceRef ?? '';
  if (ref.startsWith('scaling_passive:') || ref.startsWith('summit:') || ref === 'bonus:board_power' || ref === 'bonus:battle_scaling') return 'scaling';
  return hasAny((label ?? '').toLowerCase(), SCALING_LABEL_TERMS) || hasAny((note ?? '').toLowerCase(), ['fight-long', 'permanent', 'compounding', 'scaling'])
    ? 'scaling' : 'base';
};

const mapToFourPillar = (
  pillar: AttributionPillarKey, tier: ScalingTier, sourceRef?: string, causedByEvoId?: string
): { fourPillar: FourPillarKey; scalingOrigin?: ScalingOriginKey } => {
  if (tier === 'scaling') {
    const ref = sourceRef ?? '';
    const scalingOrigin: ScalingOriginKey = ref.startsWith('summit:') ? 'from_summit'
      : pillar === 'evolutions' || Boolean(causedByEvoId) || ref.startsWith('evo:') ? 'from_evolutions'
        : pillar === 'weapons' || ref.startsWith('weapon:') ? 'from_weapons'
          : pillar === 'passives' || ref.startsWith('scaling_passive:') || ref.startsWith('passive:') || ref.startsWith('node:') ? 'from_passives'
            : 'from_board_other';
    return { fourPillar: 'long_term_scaling', scalingOrigin };
  }
  return { fourPillar: pillar === 'passives' ? 'passives' : pillar === 'weapons' ? 'base_weapons' : pillar === 'evolutions' ? 'base_evolutions' : 'core_match' };
};

const DAMAGE_LINES = new Set<RunEventType>([
  'hit', 'rainbow', 'surge_hit', 'blast', 'laser', 'ricochet', 'hot_streak_hit',
  'grudge_release', 'patience', 'pinata_break', 'trap_defused', 'board_wipe', 'links_snapped', 'cairn_shatter',
]);
const SET_MATH_SKIP = new Set<RunEventType>(['rule', 'hot_streak_hit', 'grudge_release', 'patience', 'trap_defused']);
const FX_COLLATERAL = new Set(['fx:burn', 'fx:blast', 'fx:laser', 'fx:ricochet', 'fx:link', 'fx:board_wipe']);
const COLLATERAL_EVENT: Record<string, RunEventType> = { explosion: 'blast', laser: 'laser', ricochet: 'ricochet', fire: 'fire', connected: 'link_burst' };
const isMultRule = (l: FightLogLine) => l.type === 'rule' && Boolean(l.text?.includes('×'));

const classifyMultBucket = (label: string, sourceRef?: string, note?: string): string => {
  const low = label.toLowerCase(), lowNote = (note ?? '').toLowerCase();
  if (sourceRef?.startsWith('summit:') || low.includes('summit resonance')) return 'Starfall Summit Scaling';
  if (sourceRef?.startsWith('scaling_passive:')) return 'Scaling Passives';
  if (low.includes('weakness') || lowNote.includes('vulnerability')) return 'Foe Weakness (Mechanic)';
  if (low.includes('surge')) return 'Shading Surge';
  if (low.includes('holo')) return 'Holo Cards';
  if (low.includes('parry') || low.includes('counter')) return 'Counter Parry';
  if (low.includes('hot streak') || low.includes('next-set')) return 'Hot Streak / Next-Set';
  if (sourceRef?.startsWith('evo:') || low.includes('evo')) return 'Active Evolutions';
  if (low.includes('rainbow') || sourceRef === 'weapon:rainbow-charm') return 'Rainbow Multiplier';
  if (sourceRef?.startsWith('weapon:')) return 'Weapon Multipliers';
  if (sourceRef?.startsWith('node:') || sourceRef?.startsWith('passive:') || isFighterPassiveLabel(label, note)) return 'Fighter Passive Multipliers';
  return 'Other Multipliers';
};

const isSlotPowerItem = (item: { label: string; sourceRef?: string; note?: string }): boolean =>
  item.sourceRef === 'bonus:board_power' || item.sourceRef === 'summit:slot_mastery' ||
  hasAny(item.label.toLowerCase(), ['board-slot power', '(slot)', 'slot power']) ||
  hasAny((item.note ?? '').toLowerCase(), ['matched board slots', 'permanent slot power']);

const classifyFlatCategory = (sourceRef: string | undefined, label: string, note?: string): AttributionCategoryKey => {
  const low = label.toLowerCase(), lowNote = (note ?? '').toLowerCase();
  if (isSlotPowerItem({ label, sourceRef, note })) return 'slot_power';
  if (sourceRef?.startsWith('upgrade:') || lowNote.includes('workshop')) return 'workshop';
  if (sourceRef?.startsWith('weapon:') || low.includes('time surge')) return 'weapons_flat';
  if (sourceRef?.startsWith('evo:')) return 'evolutions_flat';
  if (sourceRef?.startsWith('node:')) return 'skill_tree';
  if (sourceRef?.startsWith('scaling_passive:') || sourceRef?.startsWith('passive:') || isFighterPassiveLabel(label, note)) return 'fighter_passive';
  return low.includes('synergy') || lowNote.includes('synergy') ? 'synergy_hooks' : 'other_flat';
};

const finalizeCurve = (sets: InBattleSetPoint[]): InBattleScalingCurve => {
  const n = sets.length;
  if (n === 0) return EMPTY_CURVE();
  const first = sets[0].turnDamage, last = sets[n - 1].turnDamage;
  let peakSetDamage = 0, peakMult = 1;
  for (const pt of sets) { if (pt.turnDamage > peakSetDamage) peakSetDamage = pt.turnDamage; if (pt.multiplier > peakMult) peakMult = pt.multiplier; }
  let q1 = first, q4 = last, q4ToQ1Ratio: number | null = null;
  if (n >= 4) {
    const q = Math.max(1, Math.floor(n / 4));
    q1 = sets.slice(0, q).reduce((s, p) => s + p.turnDamage, 0) / q;
    q4 = sets.slice(-q).reduce((s, p) => s + p.turnDamage, 0) / q;
    q4ToQ1Ratio = q1 > 0 ? round3(q4 / q1) : null;
  }
  let perSetGrowthFactor: number | null = null;
  const pos = sets.filter(p => p.turnDamage > 0);
  if (pos.length >= 2) {
    const mx = pos.reduce((s, p) => s + p.setIndex, 0) / pos.length;
    const my = pos.reduce((s, p) => s + Math.log(p.turnDamage), 0) / pos.length;
    let num = 0, den = 0;
    for (const p of pos) { const dx = p.setIndex - mx; num += dx * (Math.log(p.turnDamage) - my); den += dx * dx; }
    if (den > 0) perSetGrowthFactor = round3(Math.exp(num / den));
  }
  return {
    sets, setCount: n, firstSetDamage: round1(first), lastSetDamage: round1(last), peakSetDamage: round1(peakSetDamage),
    q1AvgDamage: round1(q1), q4AvgDamage: round1(q4), q4ToQ1Ratio,
    peakToFirstRatio: first > 0 ? round3(peakSetDamage / first) : null,
    startMult: round3(sets[0].multiplier), endMult: round3(sets[n - 1].multiplier), peakMult: round3(peakMult), perSetGrowthFactor,
  };
};

// ─── Exact Log Attribution Engine ──────────────────────────────────────────

export const attributeRunLog = (log: readonly FightLogEntry[], heldWeapons: readonly string[]) => {
  const pillarDamage = zeroRecord(ATTRIBUTION_PILLAR_ORDER);
  const fourPillarDamage = zeroRecord(FOUR_PILLAR_ORDER);
  const scalingOriginDamage = zeroRecord(SCALING_ORIGIN_ORDER);
  const coreMatchBreakdown = zeroRecord(CORE_MATCH_SUB_ORDER);
  const categoryDamage = zeroRecord(ATTRIBUTION_CATEGORY_ORDER);
  const multBreakdown: Record<string, number> = {};
  const sourceDamage: Record<string, SourceDmgEntry> = {};
  const setPoints: InBattleSetPoint[] = [];
  let replayedDamage = 0, replayedSets = 0;
  let lastChargePillar: AttributionPillarKey | null = null;

  const creditFour = (fp: FourPillarKey, origin: ScalingOriginKey | undefined, amt: number) => {
    if (!Number.isFinite(amt) || amt <= 0) return;
    fourPillarDamage[fp] += amt;
    if (fp === 'long_term_scaling') scalingOriginDamage[origin ?? 'from_board_other'] += amt;
  };
  const creditSource = (meta: SourceMeta, pillar: AttributionPillarKey, amt: number) => {
    if (!Number.isFinite(amt) || amt <= 0) return;
    const prev = sourceDamage[meta.id];
    if (prev) prev.damage += amt;
    else sourceDamage[meta.id] = { id: meta.id, name: meta.name, kind: meta.kind, pillar, ...(meta.weaponId ? { weaponId: meta.weaponId } : {}), damage: amt };
  };
  const creditDefaultSet = (amt: number) => {
    categoryDamage.base_cards += amt; pillarDamage.core_match += amt;
    creditFour('core_match', undefined, amt); coreMatchBreakdown.base_cards += amt;
    creditSource({ id: 'system:base_cards', name: 'Base Set Cards', kind: 'set' }, 'core_match', amt);
  };

  for (const e of log) {
    if (e.kind === 'set') replayedSets += 1;
    let nextCharge: AttributionPillarKey | null = lastChargePillar;
    for (const l of e.lines) {
      if (l.type !== 'charged') continue;
      const m = resolveDamageSourceMeta({ sourceRef: l.sourceRef, label: l.source ?? l.text, line: l, held: heldWeapons });
      const res = resolvePillar(l.sourceRef ?? m.id, l.causedByEvoId, l.source ?? l.text ?? m.name, undefined, m.id, m.kind);
      nextCharge = res.pillar === 'core_match' ? null : res.pillar;
    }

    if (e.damage <= 0) {
      if (e.kind === 'set') {
        setPoints.push({
          setIndex: replayedSets, tMs: e.t, setDamage: 0, turnDamage: 0,
          baseBeforeMult: round1(e.set?.baseDamageBeforeMult ?? 0),
          multiplier: round3(Math.max(1, e.set?.multiplier ?? 1)),
          compoundingMult: round3(Math.max(1, e.set?.compoundingMult ?? 1)),
          scalingDamage: 0, scalingSharePct: 0,
        });
      }
      lastChargePillar = nextCharge;
      continue;
    }

    const scalingBefore = fourPillarDamage.long_term_scaling;
    replayedDamage += e.damage;

    if (e.kind === 'set' && e.set && e.setDamage > 0) {
      const m = e.set;
      const setCats: Partial<Record<AttributionCategoryKey, number>> = {};
      const setSources: { meta: SourceMeta; pillar: AttributionPillarKey; coreSub?: CoreMatchSubKey; fourPillar: FourPillarKey; scalingOrigin?: ScalingOriginKey; amt: number }[] = [];
      const setMults: { bucket: string; amt: number }[] = [];
      const addCat = (c: AttributionCategoryKey, a: number) => { if (Number.isFinite(a) && a > 0) setCats[c] = (setCats[c] ?? 0) + a; };
      const pushCore = (id: string, name: string, kind: string, coreSub: CoreMatchSubKey, amt: number, fp: FourPillarKey = 'core_match', scalingOrigin?: ScalingOriginKey) => {
        if (Number.isFinite(amt) && amt > 0) setSources.push({ meta: { id, name, kind }, pillar: 'core_match', coreSub, fourPillar: fp, scalingOrigin, amt });
      };
      const attrItem = (
        it: { label: string; amount: number; sourceRef?: string; causedByEvoId?: string; note?: string; scalingTier?: ScalingTier },
        opts: { cat?: AttributionCategoryKey; meta?: SourceMeta; owner?: { pillar: AttributionPillarKey; coreSub?: CoreMatchSubKey }; defTier?: ScalingTier; defRef?: string; useCharge?: boolean; amt?: number } = {}
      ) => {
        const amt = opts.amt ?? it.amount;
        const meta = opts.meta ?? resolveDamageSourceMeta({ sourceRef: it.sourceRef, label: it.label, held: heldWeapons });
        const owner = opts.owner ?? resolvePillar(it.sourceRef, it.causedByEvoId, it.label, it.note, meta.id, meta.kind, opts.useCharge ? lastChargePillar : undefined);
        if (opts.cat) addCat(opts.cat, amt);
        if (Number.isFinite(amt) && amt > 0) {
          const ref = it.sourceRef ?? opts.defRef ?? meta.id;
          const tier = inferScalingTier(it.scalingTier ?? opts.defTier, ref, it.label || meta.name, it.note);
          setSources.push({ meta, pillar: owner.pillar, coreSub: owner.coreSub, ...mapToFourPillar(owner.pillar, tier, ref, it.causedByEvoId), amt });
        }
        return owner;
      };

      const baseCards = m.baseCards ?? Math.min(m.cards, (m.cardCount ?? 3) * 2);
      const cardBonus = m.cardBonus ?? Math.max(0, m.cards - baseCards);
      addCat('base_cards', baseCards);
      pushCore('system:base_cards', 'Base Set Cards', 'set', 'base_cards', baseCards);

      if (cardBonus > 0) {
        let cpSum = 0;
        const cpItems = (m.cardPowerItems ?? []).filter(it => it.amount > 0);
        for (const it of cpItems) {
          cpSum += it.amount;
          const isSys = !it.sourceRef || it.sourceRef === 'set:card_bonus' || it.sourceRef === 'bonus:holo';
          attrItem(it, {
            cat: 'card_power',
            ...(isSys ? { meta: { id: it.sourceRef ?? 'system:card_power', name: it.label || 'Card Power / Holo', kind: 'bonus' }, owner: { pillar: 'core_match', coreSub: 'card_holo_slot_power' } } : {}),
          });
        }
        const cpRem = cpItems.length > 0 ? cardBonus - cpSum : cardBonus;
        if (cpRem > 0.05) { addCat('card_power', cpRem); pushCore('system:card_power', 'Card Power / Holo', 'bonus', 'card_holo_slot_power', cpRem); }
      }

      let collSum = 0;
      const collItems = (m.collateralItems ?? []).filter(it => it.amount > 0);
      if (collItems.length > 0) {
        for (const it of collItems) {
          collSum += it.amount;
          const { pillar } = attrItem(it);
          addCat(pillar === 'evolutions' ? 'evolutions_flat' : pillar === 'weapons' ? 'weapons_flat' : pillar === 'passives' ? 'fighter_passive' : 'other_flat', it.amount);
        }
        const rem = Object.values(m.collateral ?? {}).reduce((s, v) => s + (v && v > 0 ? v : 0), 0) - collSum;
        if (rem > 0.05) { collSum += rem; addCat('other_flat', rem); pushCore('fx:collateral', 'Collateral Cards', 'bonus', 'other_core', rem); }
      } else {
        for (const [kind, pts] of Object.entries(m.collateral ?? {})) {
          if (!pts || pts <= 0) continue;
          collSum += pts;
          const evType = COLLATERAL_EVENT[kind];
          const meta = resolveDamageSourceMeta({ line: evType ? { type: evType, amount: pts } : undefined, label: kind, held: heldWeapons });
          attrItem({ label: meta.name, amount: pts, sourceRef: meta.id }, { cat: meta.kind === 'weapon' ? 'weapons_flat' : 'other_flat', meta });
        }
      }

      const preSurge = !(m.multItems ?? []).some(it => it.label.toLowerCase().includes('surge')) && (m.surgeMultiplier ?? 1) > 1 ? m.surgeMultiplier! : 1;
      if (preSurge > 1) {
        const surgeLift = (m.cards + collSum) * (preSurge - 1);
        addCat('multipliers', surgeLift); setMults.push({ bucket: 'Shading Surge', amt: surgeLift });
        pushCore('mult:shading_surge', 'Shading Surge', 'mult', 'encounter_mechanics', surgeLift);
      }

      let flatSum = 0, hasSlot = false;
      for (const item of m.flatItems ?? []) {
        if (item.amount <= 0) continue;
        const isSlot = isSlotPowerItem(item);
        if (isSlot) hasSlot = true;
        flatSum += item.amount;
        const cat = classifyFlatCategory(item.sourceRef, item.label, item.note);
        const meta = cat === 'slot_power' && !(isSlot && item.sourceRef && item.sourceRef !== 'bonus:board_power')
          ? { id: 'system:slot_power', name: 'Board-Slot Power', kind: 'bonus' }
          : cat === 'workshop' ? { id: 'upgrade:heavy_hitter', name: item.label || 'Workshop Upgrade', kind: 'passive' } : undefined;
        attrItem(item, { cat, meta });
      }
      if (!hasSlot) {
        let sbSum = 0;
        for (const it of (m.slotBonusItems ?? []).filter(x => x.amount > 0)) {
          sbSum += it.amount; flatSum += it.amount;
          attrItem(it, {
            cat: 'slot_power',
            meta: it.sourceRef && it.sourceRef !== 'bonus:board_power' ? undefined : { id: 'system:slot_power', name: 'Board-Slot Power', kind: 'bonus' },
            defTier: 'scaling', defRef: 'bonus:board_power',
          });
        }
        const sbRem = (m.slotBonus ?? 0) - sbSum;
        if (sbRem > 0.05) {
          flatSum += sbRem; addCat('slot_power', sbRem);
          pushCore('system:slot_power', 'Board-Slot Power', 'bonus', 'card_holo_slot_power', sbRem, 'long_term_scaling', 'from_board_other');
        }
      }
      const flatRem = m.flatBonus - flatSum;
      if (flatRem > 0.05) {
        const syn = m.synergyBonus && m.synergyBonus > 0 ? Math.min(flatRem, m.synergyBonus) : 0;
        if (syn > 0.05) { addCat('synergy_hooks', syn); setSources.push({ meta: { id: 'system:synergy_hooks', name: 'Synergy Hooks', kind: 'bonus' }, pillar: 'weapons', fourPillar: 'base_weapons', amt: syn }); }
        if (flatRem - syn > 0.05) { addCat('other_flat', flatRem - syn); pushCore('system:other_flat', 'Other Set Flat', 'bonus', 'other_core', flatRem - syn); }
      }

      const preMult = Math.max(0, (m.cards + collSum) * preSurge + Math.max(0, m.flatBonus));
      const allMults = (m.multItems ?? []).filter(it => Number.isFinite(it.amount) && it.amount > 0);
      const traitMult = Math.max(1, Number.isFinite(m.dimensionMultiplier) && (m.dimensionMultiplier ?? 1) > 1
        ? m.dimensionMultiplier! : allMults.filter(it => isBoardTraitMultItem(it) && it.amount > 1).reduce((p, it) => p * it.amount, 1));
      const nonTrait = allMults.filter(it => !isBoardTraitMultItem(it));
      const nonTraitPos = nonTrait.filter(it => it.amount > 1);
      const negProd = nonTrait.filter(it => it.amount < 1).reduce((p, it) => p * it.amount, 1);
      const baseScale = traitMult * negProd;
      if (baseScale !== 1) {
        for (const k of Object.keys(setCats) as AttributionCategoryKey[]) setCats[k] = setCats[k]! * baseScale;
        for (const sr of setSources) sr.amt *= baseScale;
        for (const mb of setMults) mb.amt *= baseScale;
      }

      const rawMult = Number.isFinite(m.multiplier) && m.multiplier > 0 ? m.multiplier : 1;
      const impliedPos = (rawMult / traitMult) / Math.max(0.01, negProd);
      const multLift = impliedPos > 1.005 ? preMult * baseScale * (impliedPos - 1) : 0;
      if (multLift > 0.05) {
        if (nonTraitPos.length > 0) {
          addCat('multipliers', multLift);
          const wSum = nonTraitPos.reduce((s, it) => s + Math.log(it.amount), 0) || nonTraitPos.length;
          for (const it of nonTraitPos) {
            const part = multLift * (wSum > 0 ? Math.log(it.amount) / wSum : 1 / nonTraitPos.length);
            const bucket = classifyMultBucket(it.label, it.sourceRef, it.note);
            setMults.push({ bucket, amt: part });
            attrItem(it, { amt: part, useCharge: true, meta: it.sourceRef ? undefined : { id: `mult:${bucket.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, name: bucket, kind: 'mult' } });
          }
        } else if (impliedPos > 1.01) {
          addCat('multipliers', multLift);
          const bucket = m.rainbow ? 'Rainbow Multiplier' : 'Other Multipliers';
          const isRw = m.rainbow && heldWeapons.includes('rainbow-charm');
          setMults.push({ bucket, amt: multLift });
          setSources.push({
            meta: { id: m.rainbow ? 'mult:rainbow' : 'mult:other', name: bucket, kind: 'mult' },
            pillar: isRw ? 'weapons' : 'core_match', coreSub: 'other_core', fourPillar: isRw ? 'base_weapons' : 'core_match', amt: multLift,
          });
        }
      }

      let extraSum = 0;
      for (const it of m.extraItems ?? []) if (it.amount > 0) { extraSum += it.amount; attrItem(it, { cat: 'post_mult_extras' }); }
      if ((m.extra ?? 0) - extraSum > 0.05) {
        addCat('post_mult_extras', (m.extra ?? 0) - extraSum);
        pushCore('system:extras', 'Purity & Trap Extras', 'bonus', 'encounter_mechanics', (m.extra ?? 0) - extraSum);
      }

      const rawSetSum = Object.values(setCats).reduce((s, v) => s + (v ?? 0), 0);
      if (rawSetSum > 0) {
        const scale = e.setDamage / rawSetSum;
        for (const [k, v] of Object.entries(setCats)) categoryDamage[k as AttributionCategoryKey] += (v ?? 0) * scale;
        for (const mb of setMults) multBreakdown[mb.bucket] = (multBreakdown[mb.bucket] ?? 0) + mb.amt * scale;
        for (const sr of setSources) {
          const amt = sr.amt * scale;
          pillarDamage[sr.pillar] += amt; creditFour(sr.fourPillar, sr.scalingOrigin, amt);
          if (sr.pillar === 'core_match') coreMatchBreakdown[sr.coreSub ?? 'other_core'] += amt;
          creditSource(sr.meta, sr.pillar, amt);
        }
      } else creditDefaultSet(e.setDamage);
    } else if (e.setDamage > 0) creditDefaultSet(e.setDamage);

    const triggered = Math.max(0, e.damage - e.setDamage);
    if (triggered > 0) {
      const hasSetMath = e.kind === 'set' && Boolean(e.set);
      const compMult = hasSetMath ? Math.max(1, e.set?.compoundingMult ?? 1) : 1;
      const originW: Partial<Record<ScalingOriginKey, number>> = {};
      let originTot = 0;
      if (compMult > 1.005 && e.set?.multItems) {
        for (const it of e.set.multItems) {
          if (it.amount <= 1 || inferScalingTier(it.scalingTier, it.sourceRef, it.label, it.note) !== 'scaling') continue;
          const mMeta = it.sourceRef ? resolveDamageSourceMeta({ sourceRef: it.sourceRef, label: it.label, held: heldWeapons }) : undefined;
          const mOwner = resolvePillar(it.sourceRef, it.causedByEvoId, it.label, it.note, mMeta?.id, mMeta?.kind, lastChargePillar);
          const orig = mapToFourPillar(mOwner.pillar, 'scaling', it.sourceRef ?? mMeta?.id, it.causedByEvoId).scalingOrigin ?? 'from_board_other';
          const w = Math.log(it.amount);
          originW[orig] = (originW[orig] ?? 0) + w; originTot += w;
        }
      }

      const creditTrigFour = (fp: FourPillarKey, orig: ScalingOriginKey | undefined, tier: ScalingTier, amt: number) => {
        if (compMult > 1.005 && tier === 'base') {
          const basePart = amt / compMult, scalePart = amt - basePart;
          creditFour(fp, orig, basePart);
          if (originTot > 0) {
            for (const [o, w] of Object.entries(originW)) if (w && w > 0) creditFour('long_term_scaling', o as ScalingOriginKey, scalePart * (w / originTot));
          } else creditFour('long_term_scaling', 'from_board_other', scalePart);
          return;
        }
        creditFour(fp, orig, amt);
      };

      const trigItems: { cat: AttributionCategoryKey; meta: SourceMeta; pillar: AttributionPillarKey; coreSub?: CoreMatchSubKey; fourPillar: FourPillarKey; scalingOrigin?: ScalingOriginKey; tier: ScalingTier; amt: number }[] = [];
      for (const l of e.lines) {
        const amt = l.amount ?? 0;
        if (amt <= 0 || !Number.isFinite(amt) || (l.type === 'hit' && !l.text) || l.type === 'rainbow' || l.type === 'surge_hit') continue;
        if (hasSetMath && SET_MATH_SKIP.has(l.type)) continue;
        if (!(DAMAGE_LINES.has(l.type) || (l.type === 'rule' && !isMultRule(l)) || l.type === 'fire')) continue;

        let meta: SourceMeta = resolveDamageSourceMeta({ sourceRef: l.sourceRef, label: l.source ?? l.text, line: l, held: heldWeapons });
        if (meta.id === 'fx:burn') {
          const fireOwner = ownerOfEvent('fire', undefined, heldWeapons);
          if (fireOwner) meta = { id: `weapon:${fireOwner}`, name: getArmoryWeapon(fireOwner)?.name ?? fireOwner, kind: 'weapon', weaponId: fireOwner };
        }
        const cat: AttributionCategoryKey = FX_COLLATERAL.has(meta.id) || l.type === 'fire' ? 'triggered_fire_collateral'
          : meta.kind === 'weapon' ? 'triggered_weapons' : meta.kind === 'evolution' ? 'triggered_evos'
            : meta.kind === 'passive' || meta.kind === 'skill' ? 'triggered_passives' : 'triggered_other';
        const ref = l.sourceRef ?? meta.id;
        const owner = resolvePillar(ref, l.causedByEvoId, meta.name, undefined, meta.id, meta.kind);
        const tier = inferScalingTier(l.scalingTier, ref, l.source ?? l.text ?? meta.name);
        trigItems.push({ cat, meta, pillar: owner.pillar, coreSub: owner.coreSub, ...mapToFourPillar(owner.pillar, tier, ref, l.causedByEvoId), tier, amt });
      }

      const rawTrigSum = trigItems.reduce((s, it) => s + it.amt, 0);
      if (rawTrigSum > 0) {
        const scale = triggered / rawTrigSum;
        for (const it of trigItems) {
          const amt = it.amt * scale;
          categoryDamage[it.cat] += amt; pillarDamage[it.pillar] += amt;
          creditTrigFour(it.fourPillar, it.scalingOrigin, it.tier, amt);
          if (it.pillar === 'core_match') coreMatchBreakdown[it.coreSub ?? 'other_core'] += amt;
          creditSource(it.meta, it.pillar, amt);
        }
      } else {
        const fireOwner = e.kind === 'burn' ? ownerOfEvent('fire', undefined, heldWeapons) : null;
        if (fireOwner) {
          categoryDamage.triggered_weapons += triggered; pillarDamage.weapons += triggered;
          creditTrigFour('base_weapons', undefined, 'base', triggered);
          creditSource({ id: `weapon:${fireOwner}`, name: getArmoryWeapon(fireOwner)?.name ?? fireOwner, kind: 'weapon', weaponId: fireOwner }, 'weapons', triggered);
        } else {
          const isBurn = e.kind === 'burn';
          categoryDamage[isBurn ? 'triggered_fire_collateral' : 'triggered_other'] += triggered;
          pillarDamage.core_match += triggered; creditTrigFour('core_match', undefined, 'base', triggered);
          coreMatchBreakdown[isBurn ? 'encounter_mechanics' : 'other_core'] += triggered;
          creditSource(isBurn ? { id: 'fx:burn', name: 'Burn Damage', kind: 'bonus' } : { id: 'fx:triggered', name: 'Triggered Effects', kind: 'bonus' }, 'core_match', triggered);
        }
      }
    }

    if (e.kind === 'set') {
      const entryScaling = Math.max(0, fourPillarDamage.long_term_scaling - scalingBefore);
      setPoints.push({
        setIndex: replayedSets, tMs: e.t, setDamage: round1(e.setDamage), turnDamage: round1(e.damage),
        baseBeforeMult: round1(e.set?.baseDamageBeforeMult ?? e.setDamage),
        multiplier: round3(Math.max(1, e.set?.multiplier ?? 1)), compoundingMult: round3(Math.max(1, e.set?.compoundingMult ?? 1)),
        scalingDamage: round1(entryScaling), scalingSharePct: e.damage > 0 ? round3((entryScaling / e.damage) * 100) : 0,
      });
    }
    lastChargePillar = e.kind === 'set' && e.set && nextCharge === lastChargePillar ? null : nextCharge;
  }

  return {
    replayedDamage, replayedSets, pillarDamage, fourPillarDamage, scalingOriginDamage,
    inBattleCurve: finalizeCurve(setPoints), coreMatchBreakdown, categoryDamage, multBreakdown, sourceDamage,
  };
};

export const computeInBattleScalingCurve = (log: readonly FightLogEntry[], heldWeapons: readonly string[] = []): InBattleScalingCurve =>
  attributeRunLog(log, heldWeapons).inBattleCurve;

// ─── Spire Telemetry Parsers & Deterministic Replay ────────────────────────

const VALID_BIOMES = new Set(['meadow', 'woods', 'canyon', 'peaks', 'summit']);
const parseBiome = (v: unknown): BiomeId | null => (typeof v === 'string' && VALID_BIOMES.has(v) ? (v as BiomeId) : null);

const parseLevelHazards = (raw: unknown): LevelHazards | undefined => {
  const obj = parseJsonObject(raw);
  if (!obj) return undefined;
  const out: LevelHazards = {};
  const tb = parseJsonObject(obj.timeBombs), sn = parseJsonObject(obj.snares);
  const tbEv = asOptNum(tb?.every), tbSec = asOptNum(tb?.seconds), snEv = asOptNum(sn?.every);
  if (tbEv && tbEv > 0 && tbSec && tbSec > 0) out.timeBombs = { every: tbEv, seconds: tbSec };
  if (snEv && snEv > 0) out.snares = { every: snEv };
  return out.timeBombs || out.snares ? out : undefined;
};

const parseParryRequirement = (raw: unknown): ParryRequirement | null => {
  const cObj = parseJsonObject(raw);
  if (!cObj) return null;
  const k = cObj.kind;
  return k === 'any' || k === 'all_different' || k === 'same_number' || k === 'diff_number' ? { kind: k }
    : k === 'color' && (cObj.color === 'red' || cObj.color === 'green' || cObj.color === 'purple') ? { kind: 'color', color: cObj.color }
      : k === 'shape' && (cObj.shape === 'oval' || cObj.shape === 'squiggle' || cObj.shape === 'diamond') ? { kind: 'shape', shape: cObj.shape }
        : (k === 'exact_same' || k === 'exact_diff') && asOptNum(cObj.count) === 2 ? { kind: k, count: 2 } : null;
};

const parseParrySpec = (raw: unknown): ParrySpec | undefined => {
  const obj = parseJsonObject(raw);
  if (!obj) return undefined;
  const counter = parseParryRequirement(obj.counter);
  const cooldownMs = asOptNum(obj.cooldownMs), windupMs = asOptNum(obj.windupMs), perfectWindowMs = asOptNum(obj.perfectWindowMs);
  if (!counter || cooldownMs === null || windupMs === null || perfectWindowMs === null) return undefined;
  const penaltyAmount = asOptNum(obj.penaltyAmount), bossEnrageDeltaMs = asOptNum(obj.bossEnrageDeltaMs);
  const alternateCounter = parseParryRequirement(obj.alternateCounter);
  const perfectParryTimeStealSec = asOptNum(obj.perfectParryTimeStealSec);
  return {
    attackName: firstStr(obj.attackName) ?? 'Wild Lunge',
    icon: (firstStr(obj.icon) ?? 'lorc/sword-clash') as IconName,
    counter, cooldownMs, windupMs, perfectWindowMs,
    penalty: (obj.penalty === 'time' || obj.penalty === 'glancing' || obj.penalty === 'heart' ? obj.penalty : 'heart') as ParryPenalty,
    ...(penaltyAmount !== null ? { penaltyAmount } : {}),
    ...(bossEnrageDeltaMs !== null ? { bossEnrageDeltaMs } : {}),
    ...(alternateCounter ? { alternateCounter } : {}),
    ...(perfectParryTimeStealSec !== null ? { perfectParryTimeStealSec } : {}),
  };
};

export const parseSummitScaling = (raw: unknown): SummitRunScaling | undefined => {
  const obj = parseJsonObject(raw);
  if (!obj) return undefined;
  const rate = asOptNum(obj.scalingRateMult), res = asOptNum(obj.resonanceMult);
  const slot = asOptNum(obj.startingSlotPower), evo = asOptNum(obj.evoMasteryMult);
  const sf: Record<string, number> = {};
  const rawSf = parseJsonObject(obj.weaponStarforge);
  if (rawSf) for (const [w, v] of Object.entries(rawSf)) { const n = asOptNum(v); if (n !== null && n > 0) sf[w] = Math.floor(n); }
  const out: SummitRunScaling = {
    ...(rate !== null && rate > 1 ? { scalingRateMult: rate } : {}),
    ...(res !== null && res > 1 ? { resonanceMult: res } : {}),
    ...(slot !== null && slot > 0 ? { startingSlotPower: Math.round(slot) } : {}),
    ...(evo !== null && evo > 1 ? { evoMasteryMult: evo } : {}),
    ...(Object.keys(sf).length > 0 ? { weaponStarforge: sf } : {}),
  };
  return Object.keys(out).length > 0 ? out : undefined;
};

const parseNumRec = (raw: unknown): Record<string, number> => {
  const obj = parseJsonObject(raw), out: Record<string, number> = {};
  if (obj) for (const [k, v] of Object.entries(obj)) { const n = asOptNum(v); if (n !== null) out[k] = n; }
  return out;
};

const extractSpireFields = (
  flat: Record<string, unknown>, budget: EncounterBudget, levelId: string, foe: string, foeMaxHp: number,
  spireAct: number | null, spireAscension: number | null, spireNodeKind: string | null, spireWeaponLevels: Record<string, number>
): Omit<ReplaySpireFightParams, 'save' | 'recording'> => {
  const biome = parseBiome(flat.spire_biome), baseMaxHearts = asOptNum(flat.spire_base_max_hearts);
  const shadingSurge = parseOptBool(flat.spire_shading_surge);
  const dim = parseJsonObject(flat.spire_dimensions) as Partial<DimensionProfile> | null;
  const dimensions = dim && typeof dim === 'object' && Array.isArray(dim.start) && Array.isArray(dim.steps) ? (dim as DimensionProfile) : null;
  const hasSchema = biome !== null || baseMaxHearts !== null || shadingSurge !== null || dimensions !== null;
  const parsedHazards = parseLevelHazards(flat.spire_hazards), parsedParry = parseParrySpec(flat.spire_parry);
  return {
    levelId, foe, foeMaxHp, maxHearts: asOptNum(flat.max_hearts), baseMaxHearts,
    spireAct, spireAscension, spireNodeKind, timeSlottedSec: asOptNum(flat.spire_timer_sec) ?? budget.timeSlottedSec,
    spireWeaponLevels, summitScaling: parseSummitScaling(flat.spire_summit_scaling),
    startingHearts: asOptNum(flat.spire_starting_hearts), startingHints: asOptNum(flat.spire_starting_hints),
    boardSize: asOptNum(flat.spire_board_size), shadingSurge, dimensions,
    hazards: parsedHazards !== undefined ? parsedHazards : hasSchema ? null : undefined,
    parry: parsedParry !== undefined ? parsedParry : hasSchema && flat.spire_parry === null ? null : undefined,
    biome, difficulty: asOptNum(flat.spire_difficulty),
    extraEvolutionDurationMs: asNum(flat.spire_extra_evo_duration_ms, 0),
    extraEvolutionChargeBonus: asNum(flat.spire_extra_evo_charge_bonus, 0),
  };
};

export const replaySpireFight = (params: ReplaySpireFightParams): RunState => {
  const act = Math.max(1, params.spireAct ?? 1), kind = params.spireNodeKind ?? 'skirmish';
  const row = parseSpireRow(params.levelId, kind), srcLevel = LEVEL_BY_FOE.get(params.foe);
  const srcFoe = srcLevel?.foes[0] ?? { name: params.foe || 'Summit Foe', icon: 'lorc/daemon-skull', hp: Math.max(1, params.foeMaxHp || 100), taunt: '' };

  let hazards: LevelHazards | undefined = params.hazards !== undefined
    ? (params.hazards ?? undefined)
    : (srcLevel?.rules?.hazards ? { ...srcLevel.rules.hazards } : undefined);
  if (params.hazards === undefined && !hazards && kind !== 'skirmish' && params.spireAscension != null && ascensionModifiers(params.spireAscension).extraHazards) {
    hazards = { timeBombs: { every: 11, seconds: 16 } };
  }

  let parry: ParrySpec | null | undefined = params.parry;
  if (parry === undefined && srcLevel) {
    const srcParry = resolveParrySpec(srcLevel, srcFoe);
    if (srcParry) {
      const asc = ascensionModifiers(params.spireAscension ?? 0);
      const earlyAny = act === 1 && kind === 'skirmish' && row !== null && row <= 2 && !asc.earlySpecificCounters;
      parry = {
        ...srcParry, counter: earlyAny ? { kind: 'any' } : srcParry.counter,
        cooldownMs: Math.max(8000, Math.round(srcParry.cooldownMs * asc.parrySpeedScale)),
        windupMs: Math.max(10500, Math.round(srcParry.windupMs * asc.parrySpeedScale)),
        penalty: srcParry.penalty === 'time' ? 'time' : 'heart',
      };
    }
  }

  const level: LevelDef = {
    id: params.levelId, biome: params.biome ?? actThemeFor(act).biome, name: params.foe || params.levelId, introduces: 'timer',
    rules: {
      attributes: ['shape', 'color', 'number'],
      boardSize: params.boardSize != null && params.boardSize > 0 ? Math.round(params.boardSize) : act >= 2 || (row !== null && row >= 5) || kind !== 'skirmish' ? 15 : 12,
      timer: params.timeSlottedSec != null && params.timeSlottedSec > 0 ? Math.max(45, params.timeSlottedSec) : 120,
      hearts: params.baseMaxHearts != null && params.baseMaxHearts > 0 ? Math.round(params.baseMaxHearts) : params.maxHearts !== null && params.maxHearts > 0 ? Math.round(params.maxHearts) : 10,
      ...(params.startingHints != null ? { startingHints: params.startingHints } : {}),
      shadingSurge: params.shadingSurge ?? (act >= 3 || (act === 2 && kind === 'boss')),
      ...(params.dimensions ? { dimensions: params.dimensions } : {}), ...(hazards ? { hazards } : {}),
      ...(params.extraEvolutionDurationMs && params.extraEvolutionDurationMs > 0 ? { extraEvolutionDurationMs: params.extraEvolutionDurationMs } : {}),
      ...(params.extraEvolutionChargeBonus && params.extraEvolutionChargeBonus > 0 ? { extraEvolutionChargeBonus: params.extraEvolutionChargeBonus } : {}),
    },
    foes: [{ ...srcFoe, dimensions: undefined, hydraPhase: undefined, hp: Math.max(1, Math.round(params.foeMaxHp || srcFoe.hp)), ...(parry !== undefined ? { parry } : {}) }],
    challenge: { kind: 'noMistakes' }, coinMultiplier: 1 + act * 0.35,
    difficulty: (params.difficulty != null && params.difficulty >= 1 && params.difficulty <= 5
      ? Math.round(params.difficulty)
      : Math.min(5, Math.max(1, act + (kind === 'boss' ? 2 : kind === 'elite' || (row !== null && row >= 5) ? 1 : 0)))) as 1 | 2 | 3 | 4 | 5,
    rewards: { star1: { coins: 0 }, star2: { coins: 0 }, star3: { coins: 0 } },
    isBoss: kind === 'boss', ...(kind === 'elite' ? { isElite: true } : {}),
  };

  let s = createRun(level, params.save, {
    seed: params.recording.seed, features: new Set(SPIRE_FIGHT_FEATURES),
    overrides: {
      uncappedCharms: true, weaponBuilds: buildSpireWeaponBuilds({ weaponLevels: params.spireWeaponLevels }),
      ...(params.startingHearts != null ? { startingHearts: params.startingHearts } : {}),
      ...(params.summitScaling ? { summitScaling: params.summitScaling } : {}),
    },
  });
  for (const entry of params.recording.actions) {
    if ('type' in entry) {
      if (!Number.isFinite(entry.ms) || entry.ms <= 0 || !Number.isFinite(entry.n)) continue;
      const ticks = Math.max(0, Math.min(4000, Math.floor(entry.n)));
      for (let i = 0; i < ticks; i++) s = runReducer(s, { type: 'TICK', ms: entry.ms });
    } else s = runReducer(s, inflateAction(entry.a, s) as RunAction);
  }
  return s;
};

export const spireReplayParamsFromEvent = (rawEvent: Record<string, unknown>): ReplaySpireFightParams | null => {
  const flat = flattenEventProps(rawEvent);
  const recording = parseJsonObject(flat.recording) as FightRecording | null;
  const save = parseJsonObject(flat.save) as AdventureSave | null;
  if (!recording || !Array.isArray(recording.actions) || !save) return null;
  const levelId = firstStr(flat.level_id) ?? '', lvlDef = LEVEL_BY_ID.get(levelId);
  const foeMaxHp = asNum(flat.foe_max_hp, lvlDef?.foes.reduce((s, f) => s + f.hp, 0) ?? 0);
  const spireAct = asOptNum(flat.spire_act), spireAscension = asOptNum(flat.spire_ascension), spireNodeKind = firstStr(flat.spire_node_kind);
  const budget = resolveEncounterBudget({ mode: 'spire', levelId, foeMaxHp, spireAct, spireAscension, spireNodeKind });
  const foeName = firstStr(flat.foe) ?? lvlDef?.foes[0]?.enemy ?? lvlDef?.foes[0]?.name ?? lvlDef?.name ?? levelId;
  return { ...extractSpireFields(flat, budget, levelId, foeName, foeMaxHp, spireAct, spireAscension, spireNodeKind, parseNumRec(flat.spire_weapon_levels)), save, recording };
};

export const replayAndAttributeFight = (
  params: Omit<ReplaySpireFightParams, 'save' | 'recording'> & {
    mode: FightModeFilter; recordedDamage: number; weapons: string[]; save: AdventureSave | null; recording: FightRecording | null;
  }
): FightAttributionResult => {
  const { recordedDamage, save, recording } = params;
  if (!save || !recording || !Array.isArray(recording.actions)) return emptyAttribution(recordedDamage);
  try {
    let finalState: RunState;
    if (params.mode === 'adventure') {
      const lvl = LEVEL_BY_ID.get(params.levelId);
      if (!lvl) return emptyAttribution(recordedDamage, `Unknown legacy level_id "${params.levelId}"`);
      finalState = replayFight(lvl, save, recording);
    } else if (params.mode === 'spire') finalState = replaySpireFight({ ...params, save, recording });
    else return emptyAttribution(recordedDamage);

    const attr = attributeRunLog(finalState.log, finalState.weapons.length > 0 ? finalState.weapons.map(w => w.id) : params.weapons);
    const diffPct = recordedDamage > 0 ? (attr.replayedDamage - recordedDamage) / recordedDamage : attr.replayedDamage === 0 ? 0 : null;
    const abs = diffPct !== null ? Math.abs(diffPct) : 1;
    return {
      fidelity: abs <= 0.05 ? 'exact' : abs <= 0.2 ? 'close' : 'drifted',
      recordedDamage, replayedDamage: round1(attr.replayedDamage), replayDiffPct: diffPct !== null ? round3(diffPct) : null,
      replayedSets: attr.replayedSets, replayedBiggestHit: finalState.biggestHit, replayedMatches: finalState.matches,
      replayedEvolutions: finalState.evolutionsTriggered, replayedStatus: finalState.status,
      pillarDamage: attr.pillarDamage, fourPillarDamage: attr.fourPillarDamage, scalingOriginDamage: attr.scalingOriginDamage,
      inBattleCurve: attr.inBattleCurve, coreMatchBreakdown: attr.coreMatchBreakdown, categoryDamage: attr.categoryDamage,
      multBreakdown: attr.multBreakdown, sourceDamage: attr.sourceDamage,
    };
  } catch (err) {
    return emptyAttribution(recordedDamage, err instanceof Error ? err.message : String(err));
  }
};

// ─── Co-Op Pairing & Rollup Aggregators ────────────────────────────────────

export const detectAndPairCoopFights = (
  fights: BreakdownFightRow[], rawRecs: Map<string, FightRecording | null>
): CoopDuoSummary[] => {
  for (const f of fights) {
    if (f.mode === 'spire' && rawRecs.get(f.fightId)?.actions?.some(a => 'a' in a && (a.a?.type === 'COOP_SYNC_BOSS' || a.a?.type === 'COOP_SYNC_SYNERGY'))) {
      f.isCoop = true;
    }
  }
  const spire = fights.filter(f => f.mode === 'spire').sort((a, b) => a.timestampMs - b.timestampMs);
  const used = new Set<string>(), duos: CoopDuoSummary[] = [];

  for (let i = 0; i < spire.length; i++) {
    const a = spire[i];
    if (used.has(a.fightId)) continue;
    let b: BreakdownFightRow | null = null;
    for (let j = i + 1; j < spire.length; j++) {
      const cand = spire[j];
      if (used.has(cand.fightId)) continue;
      if (Math.abs(cand.timestampMs - a.timestampMs) > 35_000) break;
      if (cand.playerCode !== a.playerCode && cand.levelId === a.levelId && Math.round(cand.foeMaxHp) === Math.round(a.foeMaxHp)) { b = cand; break; }
    }
    if (!b) continue;
    used.add(a.fightId); used.add(b.fightId);
    const pairId = `coop-${duos.length + 1}`;
    a.isCoop = b.isCoop = true; a.coopPairId = b.coopPairId = pairId;

    const combinedDamage = a.damage + b.damage;
    const combinedDpm = round3(combinedDamage / (Math.max(a.durationSec, b.durationSec, 1) / 60));
    const foeMaxHp = Math.max(a.foeMaxHp, b.foeMaxHp), timeSlottedSec = a.timeSlottedSec ?? b.timeSlottedSec;
    const requiredDpm = timeSlottedSec && timeSlottedSec > 0 && foeMaxHp > 0 ? round3(foeMaxHp / (timeSlottedSec / 60)) : null;
    const ordered = [a, b].sort((x, y) => y.damage - x.damage);
    const toSlice = (r: BreakdownFightRow): CoopDuoPlayerSlice => ({
      fightId: r.fightId, playerCode: r.playerCode, fighter: r.fighter, outcome: r.outcome, damage: r.damage, sets: r.sets,
      sharePct: combinedDamage > 0 ? round3((r.damage / combinedDamage) * 100) : 50, dpm: r.dpm, durationSec: r.durationSec, weapons: r.weapons,
    });
    duos.push({
      pairId, timestampIso: a.timestampIso, appVersion: a.appVersion, eraId: a.eraId, levelId: a.levelId,
      spireAct: a.spireAct, spireFloor: a.spireFloor, spireNodeKind: a.spireNodeKind, foe: a.foe, foeMaxHp,
      timeSlottedSec, requiredDpm, combinedDamage, combinedDpm,
      combinedDmgToHpRatio: foeMaxHp > 0 ? round3(combinedDamage / foeMaxHp) : null,
      dpmRatio: requiredDpm && requiredDpm > 0 ? round3(combinedDpm / requiredDpm) : null,
      carrySkewRatio: round3(Math.max(a.damage, b.damage) / Math.max(1, Math.min(a.damage, b.damage))),
      players: [toSlice(ordered[0]), toSlice(ordered[1])],
    });
  }
  return duos;
};

const optMedScaled = (vals: readonly (number | null)[], mult = 1): number | null => {
  const m = optMedian(vals);
  return m !== null ? round3(m * mult) : null;
};

const buildHpBudgetRow = (
  meta: Pick<HpTimeBudgetGroupRow, 'key' | 'label' | 'mode' | 'worldOrAct' | 'levelOrder' | 'nodeKind' | 'partyMode'>,
  rows: readonly BreakdownFightRow[]
): HpTimeBudgetGroupRow => {
  const { decided, wins, survived, losses, abandoned } = countOutcomes(rows);
  const ko = decided > 0 ? wins / decided : 0, to = decided > 0 ? survived / decided : 0, loss = decided > 0 ? losses / decided : 0;
  const ratio = optMedian(rows.map(r => r.dpmRatio)), used = optMedian(rows.map(r => r.timeUsedPct));
  const rawHint: PacingVerdict = loss >= 0.4 ? 'LETHAL_WALL'
    : to >= 0.35 || (ratio !== null && ratio < 0.9 && loss < 0.4) ? 'TIMEOUT_WALL'
      : ko >= 0.8 && ((ratio !== null && ratio >= 1.75) || (used !== null && used <= 0.5)) ? 'CRUSHED'
        : ko >= 0.6 && (ratio === null || ratio >= 1.15) ? 'COMFORTABLE' : 'TIGHT';
  const rated = rows.filter(r => r.funRating !== null);
  return {
    ...meta, fights: rows.length, decided, wins, survived, losses, abandoned,
    koPct: pct3(wins, decided), timeoutPct: pct3(survived, decided), lossPct: pct3(losses, decided),
    foeMaxHpMedian: Math.round(median(rows.map(r => r.foeMaxHp))),
    timeSlottedSec: optMedian(rows.map(r => r.timeSlottedSec)), movesSlotted: optMedian(rows.map(r => r.movesSlotted)),
    durationSecMedian: round3(median(rows.map(r => r.durationSec))),
    timeUsedPctMedian: used !== null ? round3(used * 100) : null,
    requiredDpmMedian: optMedian(rows.map(r => r.requiredDpm)),
    actualDpmMedian: Math.round(median(rows.map(r => r.dpm))),
    dpmRatioMedian: ratio !== null ? round3(ratio) : null,
    playerDmgMedian: Math.round(median(rows.map(r => r.damage))),
    dmgToHpRatioMedian: optMedScaled(rows.map(r => r.damageToHpRatio)),
    foeHpLeftPctMedian: round3(median(rows.map(r => r.foeHpPctLeft)) * 100),
    dmgPerSetMedian: round3(median(rows.map(r => r.damagePerSet))),
    setsMedian: round3(median(rows.map(r => r.sets))),
    setsNeededMedian: optMedScaled(rows.map(r => r.setsNeededEstimate)),
    verdict: decided < 2 ? 'LOW_SAMPLE' : rawHint, rawVerdictHint: rawHint,
    funPct: pct3(rated.filter(r => r.funRating === 'up').length, rated.length),
  };
};

const summarizeModeSlice = (label: string, mode: FightModeFilter, partyMode: 'solo' | 'coop' | 'all', rows: readonly BreakdownFightRow[]): ModeSummaryRow => {
  const { decided, wins, survived, losses, abandoned } = countOutcomes(rows);
  const rated = rows.filter(r => r.funRating !== null);
  return {
    label, mode, partyMode, totalFights: rows.length, decidedFights: decided, wins, survived, losses, abandoned,
    koPct: pct3(wins, decided), timeoutPct: pct3(survived, decided), clearPct: pct3(wins + survived, decided),
    abandonPct: pct3(abandoned, rows.length) ?? 0, uniquePlayers: new Set(rows.map(r => r.playerCode)).size,
    medianDurationSec: round3(median(rows.map(r => r.durationSec))),
    medianDpm: Math.round(median(rows.map(r => r.dpm))), medianFoeHp: Math.round(median(rows.map(r => r.foeMaxHp))),
    medianDmgToHpRatio: optMedScaled(rows.map(r => r.damageToHpRatio)),
    medianTimeUsedPct: optMedScaled(rows.map(r => r.timeUsedPct), 100),
    medianDpmRatio: optMedScaled(rows.map(r => r.dpmRatio)),
    funRated: rated.length, funPct: pct3(rated.filter(r => r.funRating === 'up').length, rated.length),
  };
};

const summarizeTelemetryGroup = (
  groupType: TelemetryAttributionGroup['groupType'], key: string, label: string, rows: readonly BreakdownFightRow[]
): TelemetryAttributionGroup => {
  const totalDamage = rows.reduce((s, r) => s + r.damage, 0);
  const triggeredDamage = rows.reduce((s, r) => s + r.triggeredDamage, 0);
  const setHitDamage = Math.max(0, totalDamage - triggeredDamage);
  const peaks = rows.map(r => r.peakBaseDamage).filter((v): v is number => v !== null && v > 0);
  const syns = rows.map(r => r.synergyScoreTotal).filter((v): v is number => v !== null && v >= 0);
  const totalSets = rows.reduce((s, r) => s + r.sets, 0);
  return {
    groupType, key, label, fights: rows.length,
    totalDamage: Math.round(totalDamage), setHitDamage: Math.round(setHitDamage), triggeredDamage: Math.round(triggeredDamage),
    setHitSharePct: pct3(setHitDamage, totalDamage) ?? 0, triggeredSharePct: pct3(triggeredDamage, totalDamage) ?? 0,
    avgBiggestHitSharePct: rows.length > 0 ? round3((rows.reduce((s, r) => s + r.biggestHitShare, 0) / rows.length) * 100) : 0,
    avgPeakBaseDamage: peaks.length > 0 ? round3(peaks.reduce((s, v) => s + v, 0) / peaks.length) : null,
    avgSynergyScore: syns.length > 0 ? round3(syns.reduce((s, v) => s + v, 0) / syns.length) : null,
    avgEvosForged: rows.length > 0 ? round3(rows.reduce((s, r) => s + r.evolutionsForged.length, 0) / rows.length) : 0,
    avgDamagePerSet: totalSets > 0 ? round3(totalDamage / totalSets) : 0,
  };
};

const sumAndShare = <K extends string>(
  keys: readonly K[], rows: readonly BreakdownFightRow[],
  pick: (r: BreakdownFightRow) => Partial<Record<K, number>> | undefined, denomOverride?: number
) => {
  const totals = zeroRecord(keys), sharesPct = zeroRecord(keys);
  for (const r of rows) { const rec = pick(r); if (rec) for (const k of keys) totals[k] += rec[k] ?? 0; }
  const denom = denomOverride ?? Object.values<number>(totals).reduce((s, v) => s + v, 0);
  for (const k of keys) { totals[k] = round1(totals[k]); sharesPct[k] = pct3(totals[k], denom) ?? 0; }
  return { totals, sharesPct };
};

const aggregateReplaySlice = (key: string, label: string, rows: readonly BreakdownFightRow[]): ReplayAttributionSlice => {
  const valid = rows.filter(r => r.attribution.fidelity === 'exact' || r.attribution.fidelity === 'close');
  const src = valid.length > 0 ? valid : rows.filter(r => r.attribution.replayedDamage > 0);
  const totalRep = src.reduce((s, r) => s + r.attribution.replayedDamage, 0);
  const pillars = sumAndShare(ATTRIBUTION_PILLAR_ORDER, src, r => r.attribution.pillarDamage, totalRep);
  const four = sumAndShare(FOUR_PILLAR_ORDER, src, r => r.attribution.fourPillarDamage, totalRep);
  const scaling = sumAndShare(SCALING_ORIGIN_ORDER, src, r => r.attribution.scalingOriginDamage);
  const core = sumAndShare(CORE_MATCH_SUB_ORDER, src, r => r.attribution.coreMatchBreakdown, totalRep);
  const cats = sumAndShare(ATTRIBUTION_CATEGORY_ORDER, src, r => r.attribution.categoryDamage, totalRep);
  const multTotals: Record<string, number> = {}, multShares: Record<string, number> = {};
  for (const r of src) for (const [k, v] of Object.entries(r.attribution.multBreakdown)) multTotals[k] = (multTotals[k] ?? 0) + v;
  const multDen = Object.values(multTotals).reduce((s, v) => s + v, 0);
  for (const [k, v] of Object.entries(multTotals)) { multTotals[k] = round1(v); multShares[k] = pct3(v, multDen) ?? 0; }

  const pT = pillars.totals, bDen = pT.passives + pT.weapons + pT.evolutions;
  const fT = four.totals, fbDen = fT.passives + fT.base_weapons + fT.base_evolutions + fT.long_term_scaling;
  return {
    key, label, fights: rows.length, exactOrCloseFights: valid.length,
    totalReplayedDamage: round1(totalRep), totalRecordedDamage: Math.round(src.reduce((s, r) => s + r.damage, 0)),
    pillarTotals: pT, pillarSharesPct: pillars.sharesPct,
    buildPillarSharesPct: { passives: pct3(pT.passives, bDen) ?? 0, weapons: pct3(pT.weapons, bDen) ?? 0, evolutions: pct3(pT.evolutions, bDen) ?? 0 },
    fourPillarTotals: fT, fourPillarTotalSharesPct: four.sharesPct,
    fourPillarBuildSharesPct: {
      passives: pct3(fT.passives, fbDen) ?? 0, base_weapons: pct3(fT.base_weapons, fbDen) ?? 0,
      base_evolutions: pct3(fT.base_evolutions, fbDen) ?? 0, long_term_scaling: pct3(fT.long_term_scaling, fbDen) ?? 0,
    },
    scalingOriginTotals: scaling.totals, scalingOriginSharesPct: scaling.sharesPct,
    coreMatchTotals: core.totals, coreMatchSharesPct: core.sharesPct,
    categoryTotals: cats.totals, categorySharesPct: cats.sharesPct,
    multBreakdownTotals: multTotals, multBreakdownSharesPct: multShares,
  };
};

const aggregateScalingSlice = (key: string, label: string, rows: readonly BreakdownFightRow[]): AggregatedScalingSlice => {
  const curves = rows.map(r => r.attribution.inBattleCurve).filter((c): c is InBattleScalingCurve => Boolean(c && c.setCount > 0));
  if (curves.length === 0) {
    return { key, label, fights: 0, medianQ4ToQ1: null, medianPeakToFirst: null, medianStartMult: 1, medianEndMult: 1, medianPeakMult: 1, medianPerSetGrowth: null, points: [] };
  }
  const points: AggregatedScalingPoint[] = [];
  for (let s = 1; s <= Math.min(40, Math.max(...curves.map(c => c.setCount))); s++) {
    const pts = curves.map(c => c.sets[s - 1]).filter((pt): pt is InBattleSetPoint => Boolean(pt));
    if (pts.length === 0) continue;
    const dmgs = pts.map(p => p.turnDamage);
    points.push({
      setIndex: s, fights: dmgs.length, medianDamage: round1(median(dmgs)), p25Damage: round1(percentile(dmgs, 0.25)),
      p75Damage: round1(percentile(dmgs, 0.75)), medianMult: round3(median(pts.map(p => p.multiplier))),
      medianScalingSharePct: round3(median(pts.map(p => p.scalingSharePct))),
    });
  }
  return {
    key, label, fights: curves.length,
    medianQ4ToQ1: optMedian(curves.map(c => c.q4ToQ1Ratio)), medianPeakToFirst: optMedian(curves.map(c => c.peakToFirstRatio)),
    medianStartMult: round3(median(curves.map(c => c.startMult))), medianEndMult: round3(median(curves.map(c => c.endMult))),
    medianPeakMult: round3(median(curves.map(c => c.peakMult))), medianPerSetGrowth: optMedian(curves.map(c => c.perSetGrowthFactor)),
    points,
  };
};

const buildSummitAscensionCurve = (rows: readonly BreakdownFightRow[]): SummitFloorAscensionRow[] => {
  const byFloor = new Map<number, BreakdownFightRow[]>();
  let maxFloor = 21;
  for (const r of rows) {
    if (r.mode !== 'spire') continue;
    const f = r.spireFloor !== null && r.spireFloor >= 1 ? Math.round(r.spireFloor)
      : r.spireAct !== null && r.spireAct >= 1
        ? (r.spireAct - 1) * 7 + (parseSpireRow(r.levelId, r.spireNodeKind) !== null ? Math.max(0, Math.min(6, parseSpireRow(r.levelId, r.spireNodeKind)!)) : r.spireNodeKind === 'boss' ? 6 : r.spireNodeKind === 'elite' ? 4 : 2) + 1
        : null;
    if (f === null || f < 1) continue;
    if (f > maxFloor) maxFloor = f;
    const arr = byFloor.get(f);
    if (arr) arr.push(r); else byFloor.set(f, [r]);
  }
  const floors = new Set<number>(Array.from({ length: 21 }, (_, i) => i + 1));
  for (const f of byFloor.keys()) if (f > 21 && f <= Math.min(maxFloor, 70)) floors.add(f);

  return [...floors].sort((a, b) => a - b).map(floor => {
    const act = Math.floor((floor - 1) / 7) + 1, rowInAct = (floor - 1) % 7;
    const nodeKind = rowInAct === 6 ? 'boss' : rowInAct === 4 ? 'elite' : 'skirmish';
    const budget = expectedSpireEncounterBudget({ act, row: rowInAct, kind: nodeKind, ascension: 0 });
    const fRows = byFloor.get(floor) ?? [], solo = fRows.filter(r => !r.isCoop), mRows = solo.length > 0 ? solo : fRows;
    const peaks = mRows.map(r => r.biggestHit).filter(v => v > 0);
    return {
      floor, act, rowInAct, nodeKind,
      label: `F${floor} · ${act <= 3 ? `A${act}` : `A${act} Endless`} ${nodeKind === 'boss' ? 'Boss' : nodeKind === 'elite' ? 'Elite' : 'Skirmish'}`,
      expected1pHp: budget.hp, expectedTimerSec: budget.timer, fights: fRows.length, soloFights: solo.length,
      observedFoeHpMedian: mRows.length > 0 ? Math.round(median(mRows.map(r => r.foeMaxHp))) : null,
      requiredDpmMedian: optMedian(mRows.map(r => r.requiredDpm)),
      playerDpmMedian: mRows.length > 0 ? Math.round(median(mRows.map(r => r.dpm))) : null,
      dmgPerSetMedian: mRows.length > 0 ? round3(median(mRows.map(r => r.damagePerSet))) : null,
      peakHitMedian: peaks.length > 0 ? Math.round(median(peaks)) : null,
      peakHitP90: peaks.length > 0 ? Math.round(percentile(peaks, 0.9)) : null,
      setsMedian: mRows.length > 0 ? round3(median(mRows.map(r => r.sets))) : null,
      timeUsedPctMedian: optMedScaled(mRows.map(r => r.timeUsedPct), 100),
      q4ToQ1Median: optMedian(mRows.map(r => r.attribution.inBattleCurve?.q4ToQ1Ratio ?? null)),
    };
  });
};

// ─── Master Breakdown Pipeline ─────────────────────────────────────────────

export const buildPostHogBalanceBreakdown = (
  rawEvents: readonly Record<string, unknown>[], opts: BuildBreakdownOptions = {}
): PostHogBreakdownReport => {
  const eraScope = opts.eraScope ?? 'all', includeDev = Boolean(opts.includeDev);
  const includePractice = Boolean(opts.includePractice), replayFights = opts.replayFights ?? true;

  const ratedMap = new Map<string, LateFunRating>();
  const fightEvents: Record<string, unknown>[] = [];
  for (const raw of rawEvents) {
    if (!raw || typeof raw !== 'object') continue;
    const flat = flattenEventProps(raw), ev = typeof flat.event === 'string' ? flat.event : 'fight_ended';
    if (ev === 'fight_rated') recordLateRating(ratedMap, flat, parseRawTs(flat));
    else if (ev === 'fight_ended') fightEvents.push(raw);
  }

  const deduped = new Map<string, { raw: Record<string, unknown>; timestampMs: number; funRating: 'up' | 'down' | null; funTags: string[] }>();
  let ratedFolds = 0;
  for (const raw of fightEvents) {
    const flat = flattenEventProps(raw);
    const fid = firstStr(flat.fight_id) ?? `${flat.timestamp ?? ''}-${flat.distinct_id ?? ''}-${deduped.size}`;
    const entry = { raw, timestampMs: parseRawTs(flat), funRating: parseFunRating(flat.fun_rating ?? flat.funRating), funTags: asStringArray(flat.fun_tags ?? flat.funTags) };
    const prev = deduped.get(fid);
    if (prev) deduped.set(fid, mergeTimedFeedback(prev, entry));
    else { if (ratedMap.has(fid)) ratedFolds += 1; deduped.set(fid, entry); }
  }

  const aliasMap = new Map<string, string>();
  const aliasFor = (did: string, pc: unknown): string => {
    if (typeof pc === 'string' && pc.trim()) return pc.trim();
    let code = aliasMap.get(did);
    if (!code) { code = `P${String(aliasMap.size + 1).padStart(2, '0')}`; aliasMap.set(did, code); }
    return code;
  };

  let prodFights = 0, devFights = 0, excludedBugOrEmpty = 0;
  const rawRecs = new Map<string, FightRecording | null>();
  const rows: BreakdownFightRow[] = [];

  for (const { raw, funRating: fbRating, funTags: fbTags } of deduped.values()) {
    const flat = flattenEventProps(raw), env = firstStr(flat.env) ?? 'unknown';
    if (env === 'prod') prodFights += 1; else devFights += 1;
    if (!includeDev && env !== 'prod') continue;

    const levelId = firstStr(flat.level_id) ?? '', mode = normalizeMode(flat.mode, levelId);
    const practice = asBool(flat.practice) || flat.outcome === 'practice';
    if (!includePractice && practice) continue;

    const appVersion = typeof flat.app_version === 'string' && flat.app_version.trim() ? flat.app_version.trim().replace(/^v/, '') : null;
    const eraId = (typeof flat.balance_era === 'string' && flat.balance_era.trim() ? flat.balance_era.trim() : null) ?? getEraForVersion(appVersion)?.id ?? 'pre-E0';
    if ((eraScope === 'current' && eraId !== CURRENT_BALANCE_ERA_ID) || (eraScope !== 'all' && eraScope !== 'current' && eraId !== eraScope)) continue;

    const fightId = firstStr(flat.fight_id) ?? `${flat.timestamp ?? ''}-${rows.length}`;
    const folded = ratedMap.get(fightId);
    const funRating = folded?.funRating ?? fbRating;
    const funTags = folded ? (folded.hasExplicitTags || folded.funTags.length > 0 ? folded.funTags : fbTags) : fbTags;
    const durationMs = asNum(flat.duration_ms, 0), damage = asNum(flat.damage, 0), sets = asNum(flat.sets, 0);
    if (funTags.includes('bug_in_game') || (sets === 0 && durationMs === 0 && damage === 0)) { excludedBugOrEmpty += 1; continue; }

    const durationSec = round3(durationMs / 1000);
    const dpm = asNum(flat.dpm, durationMs > 0 ? Math.round((damage / durationMs) * 60_000) : 0);
    const triggeredDamage = asNum(flat.triggered_damage, 0), biggestHit = asNum(flat.biggest_hit, 0);
    const lvlDef = LEVEL_BY_ID.get(levelId);
    const foeMaxHp = asNum(flat.foe_max_hp, lvlDef?.foes.reduce((s, f) => s + f.hp, 0) ?? 0);
    const foeHpLeft = asNum(flat.foe_hp_left, 0);
    const spireAct = asOptNum(flat.spire_act), spireFloor = asOptNum(flat.spire_floor), spireAscension = asOptNum(flat.spire_ascension);
    const spireNodeKind = firstStr(flat.spire_node_kind);
    const budget = resolveEncounterBudget({ mode, levelId, foeMaxHp, spireAct, spireAscension, spireNodeKind });
    const damagePerSet = sets > 0 ? round3(damage / sets) : 0;
    const weapons = normalizeWeaponIds(asStringArray(flat.weapons));
    const spireWeaponLevels = parseNumRec(flat.spire_weapon_levels);
    const recObj = parseJsonObject(flat.recording) as FightRecording | null;
    const saveObj = parseJsonObject(flat.save) as AdventureSave | null;
    rawRecs.set(fightId, recObj);
    const foeName = firstStr(flat.foe) ?? lvlDef?.foes[0]?.enemy ?? lvlDef?.foes[0]?.name ?? lvlDef?.name ?? levelId;
    const timestampIso = typeof flat.timestamp === 'string' ? flat.timestamp : '';
    const ts = timestampIso ? Date.parse(timestampIso) : 0;
    const spireFields = extractSpireFields(flat, budget, levelId, foeName, foeMaxHp, spireAct, spireAscension, spireNodeKind, spireWeaponLevels);

    rows.push({
      fightId, playerCode: aliasFor(typeof flat.distinct_id === 'string' ? flat.distinct_id : 'anon', flat.player_code),
      timestampMs: Number.isFinite(ts) ? ts : 0, timestampIso, env, appVersion, eraId, mode, isCoop: false, coopPairId: null,
      levelId, levelName: firstStr(flat.level_name) ?? lvlDef?.name ?? levelId,
      levelOrder: asNum(flat.level_order, spireFloor ?? 0), world: asNum(flat.world, spireAct ?? (Number(levelId.split('-')[0]) || 1)),
      boss: asBool(flat.boss), practice, tailwindActive: asBool(flat.tailwindActive) || asBool(flat.tailwind_active),
      spireAct, spireFloor, spireAscension, spireNodeKind,
      fighter: normalizeFighterName(typeof flat.fighter === 'string' ? flat.fighter : 'Unknown'), foe: foeName,
      outcome: normalizeOutcome(flat.outcome), stars: asNum(flat.stars, 0), durationMs, durationSec, sets,
      mistakes: asNum(flat.mistakes, 0), helpedSets: asNum(flat.helped_sets, 0), hintsUsed: asNum(flat.hints_used, 0),
      medianFindMs: asOptNum(flat.median_find_ms), maxDroughtMs: asNum(flat.max_drought_ms, 0),
      damage, setHitDamage: Math.max(0, damage - triggeredDamage), triggeredDamage,
      triggeredDamageShare: asNum(flat.triggered_damage_share, damage > 0 ? round3(triggeredDamage / damage) : 0),
      biggestHit, biggestHitShare: asNum(flat.biggest_hit_share, damage > 0 ? round3(biggestHit / damage) : 0),
      peakBaseDamage: asOptNum(flat.peak_base_damage), synergyScoreTotal: asOptNum(flat.synergy_score_total),
      dpm, damagePerSet, foeMaxHp, foeHpLeft,
      foeHpPctLeft: asNum(flat.foe_hp_pct_left, foeMaxHp > 0 ? round3(Math.max(0, foeHpLeft) / foeMaxHp) : 0),
      timeSlottedSec: budget.timeSlottedSec, movesSlotted: budget.movesSlotted,
      timeUsedPct: budget.timeSlottedSec && budget.timeSlottedSec > 0 ? round3(durationSec / budget.timeSlottedSec) : null,
      requiredDpm: budget.requiredDpm, dpmRatio: budget.requiredDpm && budget.requiredDpm > 0 ? round3(dpm / budget.requiredDpm) : null,
      damageToHpRatio: foeMaxHp > 0 ? round3(damage / foeMaxHp) : null,
      setsNeededEstimate: damagePerSet > 0 && foeMaxHp > 0 ? round3(foeMaxHp / damagePerSet) : null,
      weapons, evolutionsForged: asStringArray(flat.evolutions_forged), equippedEvolutions: asStringRecord(flat.equipped_evolutions),
      spireWeaponLevels, funRating, funTags,
      attribution: replayFights
        ? replayAndAttributeFight({ ...spireFields, mode, recordedDamage: damage, weapons, save: saveObj, recording: recObj })
        : emptyAttribution(damage),
    });
  }

  rows.sort((a, b) => b.timestampMs - a.timestampMs);
  const coopDuos = detectAndPairCoopFights(rows, rawRecs);
  for (const r of rows) {
    if (r.isCoop && r.requiredDpm && r.requiredDpm > 0) {
      r.requiredDpm = round3(r.requiredDpm / 2);
      r.dpmRatio = r.requiredDpm > 0 ? round3(r.dpm / r.requiredDpm) : null;
    }
  }

  const aOpts: Omit<PostHogFilterOptions, 'mode' | 'eraId'> = { includeDev, soloTester: true };
  const fidelityCounts: Record<ReplayFidelity, number> = { exact: 0, close: 0, drifted: 0, telemetry_only: 0 };
  for (const r of rows) fidelityCounts[r.attribution.fidelity] += 1;
  const tsRows = rows.map(r => r.timestampIso).filter(Boolean).sort();

  const advRows = rows.filter(r => r.mode === 'adventure'), spireRows = rows.filter(r => r.mode === 'spire');
  const spSolo = spireRows.filter(r => !r.isCoop), spCoop = spireRows.filter(r => r.isCoop), fpRows = rows.filter(r => r.mode === 'free_play');
  const worlds = [...new Set(advRows.map(r => r.world))].sort((a, b) => a - b);
  const acts = [...new Set(spireRows.map(r => r.spireAct ?? 1))].sort((a, b) => a - b);
  const fighters = [...new Set(rows.map(r => r.fighter))].sort();

  const exactOrClose = rows.filter(r => r.attribution.fidelity === 'exact' || r.attribution.fidelity === 'close');
  const cohortPool = exactOrClose.length > 0 ? exactOrClose : rows.filter(r => r.attribution.replayedDamage > 0);
  const cAdv = cohortPool.filter(r => r.mode === 'adventure');
  const modeSpecs = [
    ['adventure', 'Adventure', cAdv],
    ['spire-1p', 'Summit 1P', cohortPool.filter(r => r.mode === 'spire' && !r.isCoop)],
    ['spire-2p', 'Summit 2P Co-Op', cohortPool.filter(r => r.mode === 'spire' && r.isCoop)],
  ] as const;
  const waSpecs: [string, string, BreakdownFightRow[]][] = [
    ...worlds.map(w => [`adv-w${w}`, `Adventure World ${w}`, cAdv.filter(r => r.world === w)] as [string, string, BreakdownFightRow[]]),
    ...acts.map(a => [`spire-a${a}`, `Summit Act ${a}`, cohortPool.filter(r => r.mode === 'spire' && (r.spireAct ?? 1) === a)] as [string, string, BreakdownFightRow[]]),
  ];
  const buildCohort = <T>(agg: (k: string, l: string, s: readonly BreakdownFightRow[]) => T, keep: (x: T) => boolean, sortF: (a: T, b: T) => number) => ({
    overall: agg('all', 'All Replayed Fights', cohortPool),
    byMode: modeSpecs.filter(([, , s]) => s.length > 0).map(([k, l, s]) => agg(k, l, s)),
    byWorldOrAct: waSpecs.map(([k, l, s]) => agg(k, l, s)).filter(keep),
    byFighter: fighters.map(f => agg(f, f, cohortPool.filter(r => r.fighter === f))).filter(keep).sort(sortF),
  });

  const srcAcc = new Map<string, SourceMeta & { pillar: AttributionPillarKey; fights: number; totalDamage: number }>();
  const srcDenom = cohortPool.reduce((s, r) => s + r.attribution.replayedDamage, 0);
  for (const r of cohortPool) {
    for (const s of Object.values(r.attribution.sourceDamage)) {
      const p = srcAcc.get(s.id) ?? { id: s.id, name: s.name, kind: s.kind, pillar: s.pillar, ...(s.weaponId ? { weaponId: s.weaponId } : {}), fights: 0, totalDamage: 0 };
      p.fights += 1; p.totalDamage += s.damage; srcAcc.set(s.id, p);
    }
  }
  const toBoard = (items: (SourceMeta & { pillar: AttributionPillarKey; fights: number; totalDamage: number })[]): SourceLeaderboardRow[] =>
    items.map(it => ({
      id: it.id, name: it.name, kind: it.kind, pillar: it.pillar, ...(it.weaponId ? { weaponId: it.weaponId } : {}),
      fightsAttributed: it.fights, totalDamage: round1(it.totalDamage),
      shareOfReplayedDmgPct: pct3(it.totalDamage, srcDenom) ?? 0, avgDamagePerFight: it.fights > 0 ? round3(it.totalDamage / it.fights) : 0,
    })).sort((a, b) => b.totalDamage - a.totalDamage);
  const allSrc = [...srcAcc.values()];
  const kindOrd: Record<string, number> = { skirmish: 1, elite: 2, boss: 3 };

  return {
    generatedAt: new Date().toISOString(), currentEraId: CURRENT_BALANCE_ERA_ID, eraScope, includeDev,
    inventory: {
      rawEvents: rawEvents.length, dedupedFights: deduped.size, ratedFolds, excludedBugOrEmpty, prodFights, devFights,
      uniquePlayers: new Set(rows.map(r => r.playerCode)).size,
      replayedTotal: rows.filter(r => r.attribution.fidelity !== 'telemetry_only').length,
      fidelityCounts, earliestIso: tsRows[0] ?? null, latestIso: tsRows[tsRows.length - 1] ?? null,
    },
    auditAdventureCurrent: filterFightEvents(rawEvents, { ...aOpts, mode: 'adventure', eraId: 'current' }).audit,
    auditAdventureAllEras: filterFightEvents(rawEvents, { ...aOpts, mode: 'adventure', eraId: 'all' }).audit,
    auditSpireCurrent: filterFightEvents(rawEvents, { ...aOpts, mode: 'spire', eraId: 'current' }).audit,
    auditSpireAllEras: filterFightEvents(rawEvents, { ...aOpts, mode: 'spire', eraId: 'all' }).audit,
    modeSummaries: (
      [
        ['Adventure Campaign', 'adventure', 'solo', advRows],
        ['Starfall Summit (1P Solo)', 'spire', 'solo', spSolo],
        ['Starfall Summit (2P Co-Op Duo)', 'spire', 'coop', spCoop],
        ['Free Play', 'free_play', 'all', fpRows],
      ] as const
    ).filter(([, , , s]) => s.length > 0).map(([l, m, p, s]) => summarizeModeSlice(l, m, p, s)),
    eraSummaries: [...groupBy(rows, r => r.eraId).entries()].map(([eraId, eRows]) => {
      const { decided, wins, survived, losses, abandoned } = countOutcomes(eRows);
      const eTs = eRows.map(r => r.timestampIso).filter(Boolean).sort();
      return {
        eraId, versions: [...new Set(eRows.map(r => r.appVersion).filter((v): v is string => Boolean(v)))].sort(),
        modes: [...new Set(eRows.map(r => r.mode))].sort(), totalFights: eRows.length, decidedFights: decided,
        wins, survived, losses, abandoned, koPct: pct3(wins, decided), timeoutPct: pct3(survived, decided),
        medianDpm: Math.round(median(eRows.map(r => r.dpm))), earliestIso: eTs[0] ?? '', latestIso: eTs[eTs.length - 1] ?? '',
      };
    }).sort((a, b) => b.latestIso.localeCompare(a.latestIso)),
    telemetryAttribution: [
      ...(advRows.length > 0 ? [summarizeTelemetryGroup('mode', 'adventure', 'Adventure Campaign', advRows)] : []),
      ...(spSolo.length > 0 ? [summarizeTelemetryGroup('mode', 'spire-1p', 'Starfall Summit (1P)', spSolo)] : []),
      ...(spCoop.length > 0 ? [summarizeTelemetryGroup('mode', 'spire-2p', 'Starfall Summit (2P Co-Op)', spCoop)] : []),
      ...worlds.map(w => summarizeTelemetryGroup('world_or_act', `adv-w${w}`, `Adventure World ${w}`, advRows.filter(r => r.world === w))),
      ...acts.map(a => summarizeTelemetryGroup('world_or_act', `spire-a${a}`, `Summit Act ${a}`, spireRows.filter(r => (r.spireAct ?? 1) === a))),
      ...fighters.map(f => summarizeTelemetryGroup('fighter', f, f, rows.filter(r => r.fighter === f))),
    ],
    replayAttribution: {
      ...buildCohort(aggregateReplaySlice, s => s.totalReplayedDamage > 0, (a, b) => b.totalReplayedDamage - a.totalReplayedDamage),
      topSources: toBoard(allSrc).slice(0, 30),
      topPassives: toBoard(allSrc.filter(s => s.pillar === 'passives')).slice(0, 25),
      topWeapons: toBoard(allSrc.filter(s => s.pillar === 'weapons').map(s => ({ ...s, name: s.id.startsWith('weapon:') ? (getArmoryWeapon(s.id.slice(7))?.name ?? s.name) : s.name }))).slice(0, 25),
      topEvolutions: toBoard(allSrc.filter(s => s.pillar === 'evolutions').map(s => ({ ...s, name: s.id.startsWith('evo:') ? (getWeaponEvolution(s.id.slice(4))?.name ?? s.name) : s.name }))).slice(0, 20),
      topSkillNodes: toBoard(allSrc.filter(s => s.kind === 'skill' || s.kind === 'passive')).slice(0, 20),
    },
    inBattleScaling: buildCohort(aggregateScalingSlice, s => s.fights > 0, (a, b) => b.fights - a.fights),
    summitAscensionCurve: buildSummitAscensionCurve(rows),
    hpTimeAdventure: [...groupBy(advRows, r => r.levelId).entries()].map(([id, lRows]) => buildHpBudgetRow({
      key: id, label: `${id} · ${lRows[0].levelName}`, mode: 'adventure', worldOrAct: lRows[0].world,
      levelOrder: lRows[0].levelOrder, nodeKind: lRows[0].boss ? 'boss' : 'level', partyMode: 'solo',
    }, lRows)).sort((a, b) => a.levelOrder - b.levelOrder || a.key.localeCompare(b.key)),
    hpTimeAdventureByWorld: worlds.map(w => buildHpBudgetRow({
      key: `adv-w${w}`, label: `Adventure World ${w}`, mode: 'adventure', worldOrAct: w, levelOrder: w, nodeKind: 'world', partyMode: 'solo',
    }, advRows.filter(r => r.world === w))),
    hpTimeSpire: [...groupBy(spireRows, r => `act${r.spireAct ?? 1}-${r.spireNodeKind ?? 'skirmish'}-${r.isCoop ? 'coop' : 'solo'}`).entries()].map(([key, sRows]) => {
      const s0 = sRows[0], act = s0.spireAct ?? 1, nk = s0.spireNodeKind ?? 'skirmish', pm = s0.isCoop ? 'coop' : 'solo';
      return buildHpBudgetRow({
        key, label: `Act ${act} · ${nk.toUpperCase()} (${pm === 'coop' ? '2P Duo' : '1P Solo'})`, mode: 'spire',
        worldOrAct: act, levelOrder: act * 10 + (kindOrd[nk] ?? 0), nodeKind: nk, partyMode: pm,
      }, sRows);
    }).sort((a, b) => a.levelOrder - b.levelOrder || a.partyMode.localeCompare(b.partyMode)),
    coopDuos, fights: rows,
  };
};
