/**
 * Pure PostHog Game Breakdown, Point Attribution, and Enemy HP / Time Slotted
 * vs. Player Damage analysis engine for NShapes.
 *
 * Designed to be zero-Node-dependency (safe for Jest, Node CLI, and Expo/RN)
 * while reusing the canonical combat engine (`replayFight`, `createRun`,
 * `runReducer`, `damageStory.ts`), balance-era filters (`balanceEras.ts`,
 * `posthogRules.ts`), and encounter budget definitions (`levels.ts`,
 * `ascensions.ts`).
 */
import { LEVELS } from '@/adventure/data/levels';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { ownerOfEvent } from '@/adventure/data/weaponGuide';
import { resolveDamageSourceMeta } from '@/adventure/engine/damageStory';
import { replayFight, type FightRecording } from '@/adventure/engine/replay';
import { createRun, runReducer, type RunAction } from '@/adventure/engine/run';
import type { AdventureSave, FightLogEntry, FightLogLine, LevelDef, RunEventType, RunState } from '@/adventure/types';
import { ascensionModifiers } from '@/spire/data/ascensions';
import { SPIRE_FIGHT_FEATURES, buildSpireWeaponBuilds } from '@/spire/engine/bridge';
import { normalizeFighterName } from '@/utils/fighterMigration';
import {
  CURRENT_BALANCE_ERA_ID,
  getEraForVersion,
  type FightModeFilter,
} from './balanceEras';
import {
  asBool,
  asNum,
  asOptNum,
  asStringArray,
  asStringRecord,
  flattenEventProps,
  normalizeMode,
  normalizeOutcome,
  normalizeWeaponIds,
  round3,
} from './normalizers';
import {
  filterFightEvents,
  type PostHogAuditLedger,
  type PostHogFilterOptions,
} from './posthogRules';

export type AttributionCategoryKey =
  | 'base_cards'
  | 'card_power'
  | 'slot_power'
  | 'weapons_flat'
  | 'evolutions_flat'
  | 'skill_tree'
  | 'fighter_passive'
  | 'workshop'
  | 'synergy_hooks'
  | 'other_flat'
  | 'multipliers'
  | 'post_mult_extras'
  | 'triggered_weapons'
  | 'triggered_evos'
  | 'triggered_passives'
  | 'triggered_fire_collateral'
  | 'triggered_other';

export const ATTRIBUTION_CATEGORY_LABELS: Record<AttributionCategoryKey, string> = {
  base_cards: 'Base Set Cards',
  card_power: 'Card Power / Holo',
  slot_power: 'Board-Slot Power',
  weapons_flat: 'Weapons (Flat)',
  evolutions_flat: 'Evolutions (Flat)',
  skill_tree: 'Skill Tree Nodes',
  fighter_passive: 'Fighter Passives',
  workshop: 'Workshop Upgrades',
  synergy_hooks: 'Synergy Hooks',
  other_flat: 'Other Set Flat',
  multipliers: 'Multipliers (Surge/Rainbow/Holo/Parry/Evos)',
  post_mult_extras: 'Post-Mult Extras',
  triggered_weapons: 'Triggered Weapons',
  triggered_evos: 'Triggered Evolutions',
  triggered_passives: 'Triggered Passives / Skills',
  triggered_fire_collateral: 'Burn & Collateral',
  triggered_other: 'Other Triggered',
};

export const ATTRIBUTION_CATEGORY_ORDER: readonly AttributionCategoryKey[] = [
  'base_cards',
  'card_power',
  'slot_power',
  'weapons_flat',
  'evolutions_flat',
  'skill_tree',
  'fighter_passive',
  'workshop',
  'synergy_hooks',
  'other_flat',
  'multipliers',
  'post_mult_extras',
  'triggered_weapons',
  'triggered_evos',
  'triggered_passives',
  'triggered_fire_collateral',
  'triggered_other',
];

export type AttributionPillarKey = 'passives' | 'weapons' | 'evolutions' | 'core_match';

export const ATTRIBUTION_PILLAR_ORDER: readonly AttributionPillarKey[] = [
  'passives',
  'weapons',
  'evolutions',
  'core_match',
];

export const ATTRIBUTION_PILLAR_LABELS: Record<AttributionPillarKey, string> = {
  passives: 'Passives & Skill Tree',
  weapons: 'Weapons',
  evolutions: 'Evolutions',
  core_match: 'Core Match & Encounter',
};

export type CoreMatchSubKey =
  | 'base_cards'
  | 'encounter_mechanics'
  | 'card_holo_slot_power'
  | 'workshop'
  | 'other_core';

export const CORE_MATCH_SUB_ORDER: readonly CoreMatchSubKey[] = [
  'base_cards',
  'encounter_mechanics',
  'card_holo_slot_power',
  'workshop',
  'other_core',
];

export const CORE_MATCH_SUB_LABELS: Record<CoreMatchSubKey, string> = {
  base_cards: 'Base Set Cards',
  encounter_mechanics: 'Encounter Mechanics (Weakness / Parry / Surge / Purity / Traps)',
  card_holo_slot_power: 'Card / Holo / Board-Slot Power',
  workshop: 'Workshop Upgrades',
  other_core: 'Other Baseline',
};

export type ReplayFidelity = 'exact' | 'close' | 'drifted' | 'telemetry_only';
export type PacingVerdict =
  | 'CRUSHED'
  | 'COMFORTABLE'
  | 'TIGHT'
  | 'TIMEOUT_WALL'
  | 'LETHAL_WALL'
  | 'LOW_SAMPLE';

export interface EncounterBudget {
  mode: FightModeFilter;
  timeSlottedSec: number | null;
  movesSlotted: number | null;
  expected1pHp: number | null;
  requiredDpm: number | null;
  spireRow: number | null;
}

export interface FightAttributionResult {
  fidelity: ReplayFidelity;
  replayError?: string;
  recordedDamage: number;
  replayedDamage: number;
  replayDiffPct: number | null;
  replayedSets: number;
  pillarDamage: Record<AttributionPillarKey, number>;
  coreMatchBreakdown: Record<CoreMatchSubKey, number>;
  categoryDamage: Record<AttributionCategoryKey, number>;
  multBreakdown: Record<string, number>;
  sourceDamage: Record<string, { id: string; name: string; kind: string; pillar: AttributionPillarKey; weaponId?: string; damage: number }>;
}

export interface BreakdownFightRow {
  fightId: string;
  playerCode: string;
  timestampMs: number;
  timestampIso: string;
  env: string;
  appVersion: string | null;
  eraId: string;
  mode: FightModeFilter;
  isCoop: boolean;
  coopPairId: string | null;
  levelId: string;
  levelName: string;
  levelOrder: number;
  world: number;
  boss: boolean;
  practice: boolean;
  tailwindActive: boolean;
  cauldronWager: number;
  spireAct: number | null;
  spireFloor: number | null;
  spireAscension: number | null;
  spireNodeKind: string | null;
  fighter: string;
  foe: string;
  outcome: 'won' | 'survived' | 'lost' | 'practice' | 'left';
  stars: number;
  durationMs: number;
  durationSec: number;
  sets: number;
  mistakes: number;
  helpedSets: number;
  hintsUsed: number;
  gracesUsed: number;
  medianFindMs: number | null;
  maxDroughtMs: number;
  damage: number;
  setHitDamage: number;
  triggeredDamage: number;
  triggeredDamageShare: number;
  biggestHit: number;
  biggestHitShare: number;
  peakBaseDamage: number | null;
  synergyScoreTotal: number | null;
  dpm: number;
  damagePerSet: number;
  foeMaxHp: number;
  foeHpLeft: number;
  foeHpPctLeft: number;
  timeSlottedSec: number | null;
  movesSlotted: number | null;
  timeUsedPct: number | null;
  requiredDpm: number | null;
  dpmRatio: number | null;
  damageToHpRatio: number | null;
  setsNeededEstimate: number | null;
  weapons: string[];
  evolutionsForged: string[];
  equippedEvolutions: Record<string, string>;
  spireWeaponLevels: Record<string, number>;
  funRating: 'up' | 'down' | null;
  funTags: string[];
  attribution: FightAttributionResult;
}

export interface CoopDuoPlayerSlice {
  fightId: string;
  playerCode: string;
  fighter: string;
  outcome: string;
  damage: number;
  sets: number;
  sharePct: number;
  dpm: number;
  durationSec: number;
  weapons: string[];
}

export interface CoopDuoSummary {
  pairId: string;
  timestampIso: string;
  appVersion: string | null;
  eraId: string;
  levelId: string;
  spireAct: number | null;
  spireFloor: number | null;
  spireNodeKind: string | null;
  foe: string;
  foeMaxHp: number;
  timeSlottedSec: number | null;
  requiredDpm: number | null;
  combinedDamage: number;
  combinedDpm: number;
  combinedDmgToHpRatio: number | null;
  dpmRatio: number | null;
  carrySkewRatio: number;
  players: [CoopDuoPlayerSlice, CoopDuoPlayerSlice];
}

export interface ModeSummaryRow {
  label: string;
  mode: FightModeFilter;
  partyMode: 'solo' | 'coop' | 'all';
  totalFights: number;
  decidedFights: number;
  wins: number;
  survived: number;
  losses: number;
  abandoned: number;
  koPct: number | null;
  timeoutPct: number | null;
  clearPct: number | null;
  abandonPct: number;
  uniquePlayers: number;
  medianDurationSec: number;
  medianDpm: number;
  medianFoeHp: number;
  medianDmgToHpRatio: number | null;
  medianTimeUsedPct: number | null;
  medianDpmRatio: number | null;
  funRated: number;
  funPct: number | null;
}

export interface EraSummaryRow {
  eraId: string;
  versions: string[];
  modes: string[];
  totalFights: number;
  decidedFights: number;
  wins: number;
  survived: number;
  losses: number;
  abandoned: number;
  koPct: number | null;
  timeoutPct: number | null;
  medianDpm: number;
  earliestIso: string;
  latestIso: string;
}

export interface TelemetryAttributionGroup {
  groupType: 'mode' | 'world_or_act' | 'fighter';
  key: string;
  label: string;
  fights: number;
  totalDamage: number;
  setHitDamage: number;
  triggeredDamage: number;
  setHitSharePct: number;
  triggeredSharePct: number;
  avgBiggestHitSharePct: number;
  avgPeakBaseDamage: number | null;
  avgSynergyScore: number | null;
  avgEvosForged: number;
  avgDamagePerSet: number;
}

export interface ReplayAttributionSlice {
  key: string;
  label: string;
  fights: number;
  exactOrCloseFights: number;
  totalReplayedDamage: number;
  totalRecordedDamage: number;
  pillarTotals: Record<AttributionPillarKey, number>;
  pillarSharesPct: Record<AttributionPillarKey, number>;
  buildPillarSharesPct: { passives: number; weapons: number; evolutions: number };
  coreMatchTotals: Record<CoreMatchSubKey, number>;
  coreMatchSharesPct: Record<CoreMatchSubKey, number>;
  categoryTotals: Record<AttributionCategoryKey, number>;
  categorySharesPct: Record<AttributionCategoryKey, number>;
  multBreakdownTotals: Record<string, number>;
  multBreakdownSharesPct: Record<string, number>;
}

export interface SourceLeaderboardRow {
  id: string;
  name: string;
  kind: string;
  pillar: AttributionPillarKey;
  weaponId?: string;
  fightsAttributed: number;
  totalDamage: number;
  shareOfReplayedDmgPct: number;
  avgDamagePerFight: number;
}

export interface HpTimeBudgetGroupRow {
  key: string;
  label: string;
  mode: FightModeFilter;
  worldOrAct: number;
  levelOrder: number;
  nodeKind: string;
  partyMode: 'solo' | 'coop';
  fights: number;
  decided: number;
  wins: number;
  survived: number;
  losses: number;
  abandoned: number;
  koPct: number | null;
  timeoutPct: number | null;
  lossPct: number | null;
  foeMaxHpMedian: number;
  timeSlottedSec: number | null;
  movesSlotted: number | null;
  durationSecMedian: number;
  timeUsedPctMedian: number | null;
  requiredDpmMedian: number | null;
  actualDpmMedian: number;
  dpmRatioMedian: number | null;
  playerDmgMedian: number;
  dmgToHpRatioMedian: number | null;
  foeHpLeftPctMedian: number;
  dmgPerSetMedian: number;
  setsMedian: number;
  setsNeededMedian: number | null;
  verdict: PacingVerdict;
  rawVerdictHint: PacingVerdict;
  funPct: number | null;
}

export interface PostHogBreakdownReport {
  generatedAt: string;
  currentEraId: string;
  eraScope: string;
  includeDev: boolean;
  inventory: {
    rawEvents: number;
    dedupedFights: number;
    ratedFolds: number;
    excludedBugOrEmpty: number;
    prodFights: number;
    devFights: number;
    uniquePlayers: number;
    replayedTotal: number;
    fidelityCounts: Record<ReplayFidelity, number>;
    earliestIso: string | null;
    latestIso: string | null;
  };
  auditAdventureCurrent: PostHogAuditLedger;
  auditAdventureAllEras: PostHogAuditLedger;
  auditSpireCurrent: PostHogAuditLedger;
  auditSpireAllEras: PostHogAuditLedger;
  modeSummaries: ModeSummaryRow[];
  eraSummaries: EraSummaryRow[];
  telemetryAttribution: TelemetryAttributionGroup[];
  replayAttribution: {
    overall: ReplayAttributionSlice;
    byMode: ReplayAttributionSlice[];
    byWorldOrAct: ReplayAttributionSlice[];
    byFighter: ReplayAttributionSlice[];
    topSources: SourceLeaderboardRow[];
    topPassives: SourceLeaderboardRow[];
    topWeapons: SourceLeaderboardRow[];
    topEvolutions: SourceLeaderboardRow[];
    topSkillNodes: SourceLeaderboardRow[];
  };
  hpTimeAdventure: HpTimeBudgetGroupRow[];
  hpTimeAdventureByWorld: HpTimeBudgetGroupRow[];
  hpTimeSpire: HpTimeBudgetGroupRow[];
  coopDuos: CoopDuoSummary[];
  fights: BreakdownFightRow[];
}

const BASE_ACT_CURVE: Record<
  number,
  { start: number; end: number; eliteMult: number; boss: number; timer: number; skirmishTimer: number }
> = {
  1: { start: 94, end: 405, eliteMult: 1.22, boss: 690, timer: 108, skirmishTimer: 81 },
  2: { start: 455, end: 1120, eliteMult: 1.22, boss: 1680, timer: 118, skirmishTimer: 100 },
  3: { start: 1120, end: 2080, eliteMult: 1.22, boss: 2950, timer: 120, skirmishTimer: 108 },
};

const actCurveFor = (act: number) => {
  if (act <= 3) return BASE_ACT_CURVE[act] ?? BASE_ACT_CURVE[1];
  const endlessStep = act - 3;
  const scale = Math.pow(1.75, endlessStep);
  return {
    start: Math.round(BASE_ACT_CURVE[3].end * 0.95 * scale),
    end: Math.round(BASE_ACT_CURVE[3].boss * 1.2 * scale),
    eliteMult: 1.42,
    boss: Math.round(BASE_ACT_CURVE[3].boss * 1.65 * scale),
    timer: Math.max(85, 118 - endlessStep * 5),
    skirmishTimer: Math.max(80, 112 - endlessStep * 5),
  };
};

const LEVEL_BY_ID = new Map<string, LevelDef>(LEVELS.map(l => [l.id, l]));
const LEVEL_BY_FOE_NAME = new Map<string, LevelDef>();
for (const lvl of LEVELS) {
  const f = lvl.foes[0];
  const name = f?.enemy ?? f?.name ?? lvl.name;
  if (name && !LEVEL_BY_FOE_NAME.has(name)) {
    LEVEL_BY_FOE_NAME.set(name, lvl);
  }
}

const parseSpireRow = (levelId: string, kind: string | null): number | null => {
  const m = /enc-a\d+-r(\d+)-/.exec(levelId);
  if (m) return Number(m[1]);
  if (kind === 'boss') return 6;
  return null;
};

/**
 * Resolves the canonical time slotted (seconds), move limit, and expected 1P HP
 * for any Adventure or Starfall Summit fight.
 */
export const resolveEncounterBudget = (opts: {
  mode: FightModeFilter;
  levelId: string;
  foeMaxHp: number;
  spireAct?: number | null;
  spireAscension?: number | null;
  spireNodeKind?: string | null;
}): EncounterBudget => {
  if (opts.mode === 'adventure') {
    const lvl = LEVEL_BY_ID.get(opts.levelId);
    if (!lvl) {
      return {
        mode: opts.mode,
        timeSlottedSec: null,
        movesSlotted: null,
        expected1pHp: null,
        requiredDpm: null,
        spireRow: null,
      };
    }
    const timeSlottedSec = lvl.rules.timer ?? null;
    const movesSlotted = lvl.rules.moves ?? null;
    const expected1pHp = lvl.foes.reduce((sum, f) => sum + f.hp, 0);
    const hpRef = opts.foeMaxHp > 0 ? opts.foeMaxHp : expected1pHp;
    const requiredDpm =
      timeSlottedSec && timeSlottedSec > 0 ? round3(hpRef / (timeSlottedSec / 60)) : null;
    return {
      mode: opts.mode,
      timeSlottedSec,
      movesSlotted,
      expected1pHp,
      requiredDpm,
      spireRow: null,
    };
  }

  if (opts.mode === 'spire') {
    const act = Math.max(1, opts.spireAct ?? 1);
    const kind =
      opts.spireNodeKind === 'boss' || opts.spireNodeKind === 'elite' || opts.spireNodeKind === 'skirmish'
        ? opts.spireNodeKind
        : 'skirmish';
    const row = parseSpireRow(opts.levelId, kind);
    const curve = actCurveFor(act);
    const asc = ascensionModifiers(opts.spireAscension ?? 0);
    const effRow = row ?? (kind === 'boss' ? 6 : 2);
    const rowFrac = Math.max(0, Math.min(1, effRow / 5));
    let expected1pHp =
      kind === 'boss'
        ? curve.boss
        : Math.round((curve.start + (curve.end - curve.start) * rowFrac) * (kind === 'elite' ? curve.eliteMult : 1));
    expected1pHp = Math.round(expected1pHp * asc.foeHpScale * (kind === 'skirmish' ? 1 : asc.bossHpScale));

    const timerBase =
      kind === 'boss'
        ? curve.timer + 20
        : kind === 'elite'
          ? curve.timer + 10
          : curve.skirmishTimer + (act === 1 ? effRow * 3 : 0);
    const timeSlottedSec = Math.max(60, Math.round(timerBase * asc.timerScale));
    const hpRef = opts.foeMaxHp > 0 ? opts.foeMaxHp : expected1pHp;
    const requiredDpm = round3(hpRef / (timeSlottedSec / 60));

    return {
      mode: opts.mode,
      timeSlottedSec,
      movesSlotted: null,
      expected1pHp,
      requiredDpm,
      spireRow: row,
    };
  }

  return {
    mode: opts.mode,
    timeSlottedSec: null,
    movesSlotted: null,
    expected1pHp: null,
    requiredDpm: null,
    spireRow: null,
  };
};

const EMPTY_PILLARS = (): Record<AttributionPillarKey, number> => ({
  passives: 0,
  weapons: 0,
  evolutions: 0,
  core_match: 0,
});

const EMPTY_CORE_MATCH = (): Record<CoreMatchSubKey, number> => ({
  base_cards: 0,
  encounter_mechanics: 0,
  card_holo_slot_power: 0,
  workshop: 0,
  other_core: 0,
});

const FIGHTER_PASSIVE_PREFIXES: readonly string[] = [
  'scrappy',
  'combo',
  'hot streak',
  'grudge',
  'patience',
  'big scoop',
  'tidal counter',
  'zoomies',
  'nine lives',
  'fetch',
  'monolith crash',
  'cairn shatter',
  'unanchored',
  'white-hot ember',
  'ember devour',
  'crucible blaze',
  'cold-bite',
  'chromatic rung',
  'prism apex',
  'quadra apex',
  'chromatic ladder',
  'grand symphony',
  'repeat note',
  'contraband set',
  'counterfeit stamp',
  'honest tax',
  '3rd-tap finale',
  'blind 3rd finale',
  'blind shell',
  'three-shell finale',
  'plain tell',
  'voltaic storm',
  'supercell',
  'voltaic arc',
  'calm damper',
  'coiled ambush',
  'twin fang',
  'triple deathstrike',
  'apex 4th fang',
];

const isFighterPassiveLabel = (label: string, note?: string): boolean => {
  const low = label.replace(/!$/, '').trim().toLowerCase();
  const lowNote = (note ?? '').toLowerCase();
  if (FIGHTER_PASSIVE_PREFIXES.some(p => low.startsWith(p))) return true;
  if (lowNote.includes('passive') || lowNote.includes('combo') || lowNote.includes('missing heart')) return true;
  return false;
};

const resolvePillarForSource = (opts: {
  sourceRef?: string;
  label: string;
  note?: string;
  metaId?: string;
  metaKind?: string;
  lastChargePillar?: AttributionPillarKey | null;
}): { pillar: AttributionPillarKey; coreSub?: CoreMatchSubKey } => {
  const ref = opts.sourceRef ?? '';
  const low = opts.label.toLowerCase();
  const lowNote = (opts.note ?? '').toLowerCase();

  if (ref.startsWith('upgrade:') || lowNote.includes('workshop') || low.includes('heavy hitter')) {
    return { pillar: 'core_match', coreSub: 'workshop' };
  }
  if (ref.startsWith('evo:') || opts.metaKind === 'evolution' || low.includes('active evo')) {
    return { pillar: 'evolutions' };
  }
  if (ref.startsWith('weapon:') || opts.metaKind === 'weapon' || low.includes('time surge') || lowNote.includes('time conversion')) {
    return { pillar: 'weapons' };
  }
  if (
    ref.startsWith('passive:') ||
    ref.startsWith('node:') ||
    opts.metaKind === 'skill' ||
    (opts.metaKind === 'passive' && !opts.metaId?.startsWith('upgrade:')) ||
    isFighterPassiveLabel(opts.label, opts.note)
  ) {
    return { pillar: 'passives' };
  }
  if (low.includes('next-set') && opts.lastChargePillar) {
    return { pillar: opts.lastChargePillar };
  }
  if (low.includes('holo') || low.includes('board-slot power') || low.includes('slot power') || low.includes('card power')) {
    return { pillar: 'core_match', coreSub: 'card_holo_slot_power' };
  }
  if (
    low.includes('weakness') ||
    lowNote.includes('vulnerability') ||
    low.includes('surge') ||
    low.includes('parry') ||
    low.includes('stagger') ||
    low.includes('purity') ||
    low.includes('bomb throw') ||
    low.includes('trap') ||
    opts.metaId === 'fx:burn' ||
    opts.metaId === 'bonus:traps'
  ) {
    return { pillar: 'core_match', coreSub: 'encounter_mechanics' };
  }
  return { pillar: 'core_match', coreSub: 'other_core' };
};

const EMPTY_CATEGORIES = (): Record<AttributionCategoryKey, number> => ({
  base_cards: 0,
  card_power: 0,
  slot_power: 0,
  weapons_flat: 0,
  evolutions_flat: 0,
  skill_tree: 0,
  fighter_passive: 0,
  workshop: 0,
  synergy_hooks: 0,
  other_flat: 0,
  multipliers: 0,
  post_mult_extras: 0,
  triggered_weapons: 0,
  triggered_evos: 0,
  triggered_passives: 0,
  triggered_fire_collateral: 0,
  triggered_other: 0,
});

const DAMAGE_LINE_TYPES = new Set<RunEventType>([
  'hit',
  'rainbow',
  'surge_hit',
  'blast',
  'laser',
  'ricochet',
  'hot_streak_hit',
  'grudge_release',
  'patience',
  'pinata_break',
  'trap_defused',
  'board_wipe',
  'links_snapped',
]);

const isMultRuleLine = (l: FightLogLine): boolean => l.type === 'rule' && Boolean(l.text?.includes('×'));

const COLLATERAL_EVENT: Record<string, RunEventType> = {
  explosion: 'blast',
  laser: 'laser',
  ricochet: 'ricochet',
  fire: 'fire',
  connected: 'link_burst',
};

const classifyMultBucket = (label: string, sourceRef?: string, note?: string): string => {
  const low = label.toLowerCase();
  const lowNote = (note ?? '').toLowerCase();
  if (low.includes('weakness') || lowNote.includes('vulnerability')) return 'Foe Weakness (Mechanic)';
  if (low.includes('surge')) return 'Shading Surge';
  if (low.includes('holo')) return 'Holo Cards';
  if (low.includes('parry') || low.includes('stagger')) return 'Set-Parry / Stagger';
  if (low.includes('hot streak') || low.includes('next-set')) return 'Hot Streak / Next-Set';
  if (sourceRef?.startsWith('evo:') || low.includes('evo')) return 'Active Evolutions';
  if (low.includes('rainbow') || sourceRef === 'weapon:rainbow-charm') return 'Rainbow Multiplier';
  if (sourceRef?.startsWith('weapon:')) return 'Weapon Multipliers';
  if (sourceRef?.startsWith('node:') || sourceRef?.startsWith('passive:')) return 'Fighter / Skill Multipliers';
  return 'Other Multipliers';
};

const classifyFlatCategory = (
  sourceRef: string | undefined,
  label: string,
  note?: string
): AttributionCategoryKey => {
  const lowLabel = label.toLowerCase();
  const lowNote = (note ?? '').toLowerCase();
  if (lowLabel.includes('board-slot power') || lowLabel.includes('slot power')) return 'slot_power';
  if (sourceRef?.startsWith('upgrade:') || lowNote.includes('workshop')) return 'workshop';
  if (sourceRef?.startsWith('weapon:') || lowLabel.includes('time surge')) return 'weapons_flat';
  if (sourceRef?.startsWith('evo:')) return 'evolutions_flat';
  if (sourceRef?.startsWith('node:')) return 'skill_tree';
  if (sourceRef?.startsWith('passive:') || isFighterPassiveLabel(label, note)) return 'fighter_passive';
  if (lowLabel.includes('synergy') || lowNote.includes('synergy')) return 'synergy_hooks';
  return 'other_flat';
};

/**
 * Attributes every point of damage in `RunState.log` across unified owner pillars
 * (`passives`, `weapons`, `evolutions`, `core_match`), additive categories, and
 * per-item sources, conserving exact `replayedDamage`.
 */
export const attributeRunLog = (
  log: readonly FightLogEntry[],
  heldWeapons: readonly string[]
): {
  replayedDamage: number;
  replayedSets: number;
  pillarDamage: Record<AttributionPillarKey, number>;
  coreMatchBreakdown: Record<CoreMatchSubKey, number>;
  categoryDamage: Record<AttributionCategoryKey, number>;
  multBreakdown: Record<string, number>;
  sourceDamage: Record<string, { id: string; name: string; kind: string; pillar: AttributionPillarKey; weaponId?: string; damage: number }>;
} => {
  const pillarDamage = EMPTY_PILLARS();
  const coreMatchBreakdown = EMPTY_CORE_MATCH();
  const categoryDamage = EMPTY_CATEGORIES();
  const multBreakdown: Record<string, number> = {};
  const sourceDamage: Record<string, { id: string; name: string; kind: string; pillar: AttributionPillarKey; weaponId?: string; damage: number }> = {};

  let replayedDamage = 0;
  let replayedSets = 0;
  let lastChargePillar: AttributionPillarKey | null = null;

  const creditSource = (
    meta: { id: string; name: string; kind: string; weaponId?: string },
    pillar: AttributionPillarKey,
    amt: number
  ) => {
    if (!Number.isFinite(amt) || amt <= 0) return;
    const prev = sourceDamage[meta.id];
    if (prev) {
      prev.damage += amt;
    } else {
      sourceDamage[meta.id] = {
        id: meta.id,
        name: meta.name,
        kind: meta.kind,
        pillar,
        ...(meta.weaponId ? { weaponId: meta.weaponId } : {}),
        damage: amt,
      };
    }
  };

  for (const e of log) {
    if (e.kind === 'set') replayedSets += 1;

    let nextChargePillar: AttributionPillarKey | null = lastChargePillar;
    for (const l of e.lines) {
      if (l.type === 'charged') {
        const cMeta = resolveDamageSourceMeta({
          sourceRef: l.sourceRef,
          label: l.source ?? l.text,
          line: l,
          held: heldWeapons,
        });
        const resolved = resolvePillarForSource({
          sourceRef: l.sourceRef ?? cMeta.id,
          label: l.source ?? l.text ?? cMeta.name,
          metaId: cMeta.id,
          metaKind: cMeta.kind,
        });
        nextChargePillar = resolved.pillar === 'core_match' ? null : resolved.pillar;
      }
    }

    if (e.damage <= 0) {
      lastChargePillar = nextChargePillar;
      continue;
    }
    replayedDamage += e.damage;

    // 1. Attribute Set's own hit (`e.setDamage`)
    if (e.kind === 'set' && e.set && e.setDamage > 0) {
      const m = e.set;
      const setCats: Partial<Record<AttributionCategoryKey, number>> = {};
      const setSources: { meta: { id: string; name: string; kind: string; weaponId?: string }; pillar: AttributionPillarKey; coreSub?: CoreMatchSubKey; amt: number }[] = [];
      const setMults: { bucket: string; amt: number }[] = [];

      const addSetCat = (cat: AttributionCategoryKey, amt: number) => {
        if (!Number.isFinite(amt) || amt <= 0) return;
        setCats[cat] = (setCats[cat] ?? 0) + amt;
      };

      const baseCards = m.baseCards ?? Math.min(m.cards, (m.cardCount ?? 3) * 2);
      const cardBonus = m.cardBonus ?? Math.max(0, m.cards - baseCards);
      addSetCat('base_cards', baseCards);
      setSources.push({
        meta: { id: 'system:base_cards', name: 'Base Set Cards', kind: 'set' },
        pillar: 'core_match',
        coreSub: 'base_cards',
        amt: baseCards,
      });
      if (cardBonus > 0) {
        addSetCat('card_power', cardBonus);
        setSources.push({
          meta: { id: 'system:card_power', name: 'Card Power / Holo', kind: 'bonus' },
          pillar: 'core_match',
          coreSub: 'card_holo_slot_power',
          amt: cardBonus,
        });
      }

      let collateralSum = 0;
      for (const [kind, pts] of Object.entries(m.collateral ?? {})) {
        if (!pts || pts <= 0) continue;
        collateralSum += pts;
        const evType = COLLATERAL_EVENT[kind];
        const meta = resolveDamageSourceMeta({
          line: evType ? { type: evType, amount: pts } : undefined,
          label: kind,
          held: heldWeapons,
        });
        const cat: AttributionCategoryKey =
          meta.kind === 'weapon' ? 'weapons_flat' : 'other_flat';
        addSetCat(cat, pts);
        const owner = resolvePillarForSource({
          sourceRef: meta.id,
          label: meta.name,
          metaId: meta.id,
          metaKind: meta.kind,
        });
        setSources.push({ meta, pillar: owner.pillar, coreSub: owner.coreSub, amt: pts });
      }

      const surgeInMult = (m.multItems ?? []).some(it => it.label.toLowerCase().includes('surge'));
      const surgeMult = m.surgeMultiplier ?? 1;
      const preSurge = !surgeInMult && surgeMult > 1 ? surgeMult : 1;
      if (preSurge > 1) {
        const surgeLift = (m.cards + collateralSum) * (preSurge - 1);
        addSetCat('multipliers', surgeLift);
        setMults.push({ bucket: 'Shading Surge', amt: surgeLift });
        setSources.push({
          meta: { id: 'mult:shading_surge', name: 'Shading Surge', kind: 'mult' },
          pillar: 'core_match',
          coreSub: 'encounter_mechanics',
          amt: surgeLift,
        });
      }

      let flatSum = 0;
      let hasBoardPowerItem = false;
      for (const item of m.flatItems ?? []) {
        if (item.amount <= 0) continue;
        if (item.label.toLowerCase().includes('board-slot power')) hasBoardPowerItem = true;
        flatSum += item.amount;
        const cat = classifyFlatCategory(item.sourceRef, item.label, item.note);
        addSetCat(cat, item.amount);
        const meta =
          cat === 'slot_power'
            ? { id: 'system:slot_power', name: 'Board-Slot Power', kind: 'bonus' }
            : cat === 'workshop'
              ? { id: 'upgrade:heavy_hitter', name: item.label || 'Workshop Upgrade', kind: 'passive' }
              : resolveDamageSourceMeta({ sourceRef: item.sourceRef, label: item.label, held: heldWeapons });
        const owner = resolvePillarForSource({
          sourceRef: item.sourceRef,
          label: item.label,
          note: item.note,
          metaId: meta.id,
          metaKind: meta.kind,
        });
        setSources.push({ meta, pillar: owner.pillar, coreSub: owner.coreSub, amt: item.amount });
      }

      if ((m.slotBonus ?? 0) > 0 && !hasBoardPowerItem) {
        const sb = m.slotBonus ?? 0;
        flatSum += sb;
        addSetCat('slot_power', sb);
        setSources.push({
          meta: { id: 'system:slot_power', name: 'Board-Slot Power', kind: 'bonus' },
          pillar: 'core_match',
          coreSub: 'card_holo_slot_power',
          amt: sb,
        });
      }

      const flatRem = m.flatBonus - flatSum;
      if (flatRem > 0.05) {
        const synAmt = m.synergyBonus && m.synergyBonus > 0 ? Math.min(flatRem, m.synergyBonus) : 0;
        if (synAmt > 0.05) {
          addSetCat('synergy_hooks', synAmt);
          setSources.push({
            meta: { id: 'system:synergy_hooks', name: 'Synergy Hooks', kind: 'bonus' },
            pillar: 'weapons',
            amt: synAmt,
          });
        }
        const remAfterSyn = flatRem - synAmt;
        if (remAfterSyn > 0.05) {
          addSetCat('other_flat', remAfterSyn);
          setSources.push({
            meta: { id: 'system:other_flat', name: 'Other Set Flat', kind: 'bonus' },
            pillar: 'core_match',
            coreSub: 'other_core',
            amt: remAfterSyn,
          });
        }
      }

      const preMult = Math.max(0, (m.cards + collateralSum) * preSurge + Math.max(0, m.flatBonus));
      const mult = Math.max(1, m.multiplier);
      const multLift = preMult * (mult - 1);
      if (multLift > 0.05) {
        addSetCat('multipliers', multLift);
        const posMults = (m.multItems ?? []).filter(it => it.amount > 1);
        if (posMults.length > 0) {
          const weightSum = posMults.reduce((s, it) => s + Math.log(it.amount), 0) || posMults.length;
          for (const it of posMults) {
            const share = weightSum > 0 ? Math.log(it.amount) / weightSum : 1 / posMults.length;
            const partAmt = multLift * share;
            const bucket = classifyMultBucket(it.label, it.sourceRef, it.note);
            setMults.push({ bucket, amt: partAmt });
            const meta = it.sourceRef
              ? resolveDamageSourceMeta({ sourceRef: it.sourceRef, label: it.label, held: heldWeapons })
              : { id: `mult:${bucket.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, name: bucket, kind: 'mult' };
            const owner = resolvePillarForSource({
              sourceRef: it.sourceRef,
              label: it.label,
              note: it.note,
              metaId: meta.id,
              metaKind: meta.kind,
              lastChargePillar,
            });
            setSources.push({ meta, pillar: owner.pillar, coreSub: owner.coreSub, amt: partAmt });
          }
        } else {
          const bucket = m.rainbow ? 'Rainbow Multiplier' : 'Other Multipliers';
          setMults.push({ bucket, amt: multLift });
          setSources.push({
            meta: { id: m.rainbow ? 'mult:rainbow' : 'mult:other', name: bucket, kind: 'mult' },
            pillar: m.rainbow && heldWeapons.includes('rainbow-charm') ? 'weapons' : 'core_match',
            coreSub: 'other_core',
            amt: multLift,
          });
        }
      }

      let extraSum = 0;
      for (const it of m.extraItems ?? []) {
        if (it.amount <= 0) continue;
        extraSum += it.amount;
        addSetCat('post_mult_extras', it.amount);
        const meta = resolveDamageSourceMeta({ sourceRef: it.sourceRef, label: it.label, held: heldWeapons });
        const owner = resolvePillarForSource({
          sourceRef: it.sourceRef,
          label: it.label,
          note: it.note,
          metaId: meta.id,
          metaKind: meta.kind,
        });
        setSources.push({ meta, pillar: owner.pillar, coreSub: owner.coreSub, amt: it.amount });
      }
      if ((m.extra ?? 0) - extraSum > 0.05) {
        const remExtra = (m.extra ?? 0) - extraSum;
        addSetCat('post_mult_extras', remExtra);
        setSources.push({
          meta: { id: 'system:extras', name: 'Purity & Trap Extras', kind: 'bonus' },
          pillar: 'core_match',
          coreSub: 'encounter_mechanics',
          amt: remExtra,
        });
      }

      const rawSetSum = Object.values(setCats).reduce((s, v) => s + (v ?? 0), 0);
      if (rawSetSum > 0) {
        const scale = e.setDamage / rawSetSum;
        for (const [k, v] of Object.entries(setCats)) {
          categoryDamage[k as AttributionCategoryKey] += (v ?? 0) * scale;
        }
        for (const mb of setMults) {
          multBreakdown[mb.bucket] = (multBreakdown[mb.bucket] ?? 0) + mb.amt * scale;
        }
        for (const sr of setSources) {
          const scaledAmt = sr.amt * scale;
          pillarDamage[sr.pillar] += scaledAmt;
          if (sr.pillar === 'core_match') {
            coreMatchBreakdown[sr.coreSub ?? 'other_core'] += scaledAmt;
          }
          creditSource(sr.meta, sr.pillar, scaledAmt);
        }
      } else {
        categoryDamage.base_cards += e.setDamage;
        pillarDamage.core_match += e.setDamage;
        coreMatchBreakdown.base_cards += e.setDamage;
        creditSource({ id: 'system:base_cards', name: 'Base Set Cards', kind: 'set' }, 'core_match', e.setDamage);
      }
    } else if (e.setDamage > 0) {
      categoryDamage.base_cards += e.setDamage;
      pillarDamage.core_match += e.setDamage;
      coreMatchBreakdown.base_cards += e.setDamage;
      creditSource({ id: 'system:base_cards', name: 'Base Set Cards', kind: 'set' }, 'core_match', e.setDamage);
    }

    // 2. Attribute Triggered / Follow-up / Burn damage (`e.damage - e.setDamage`)
    const triggered = Math.max(0, e.damage - e.setDamage);
    if (triggered > 0) {
      const hasSetMath = e.kind === 'set' && Boolean(e.set);
      const trigItems: {
        cat: AttributionCategoryKey;
        meta: { id: string; name: string; kind: string; weaponId?: string };
        pillar: AttributionPillarKey;
        coreSub?: CoreMatchSubKey;
        amt: number;
      }[] = [];

      for (const l of e.lines) {
        const amt = l.amount ?? 0;
        if (amt <= 0 || !Number.isFinite(amt)) continue;
        if ((l.type === 'hit' && !l.text) || l.type === 'rainbow' || l.type === 'surge_hit') continue;
        if (
          hasSetMath &&
          (l.type === 'rule' ||
            l.type === 'hot_streak_hit' ||
            l.type === 'grudge_release' ||
            l.type === 'patience' ||
            l.type === 'trap_defused')
        ) {
          continue;
        }
        const isDmg = DAMAGE_LINE_TYPES.has(l.type) || (l.type === 'rule' && !isMultRuleLine(l)) || l.type === 'fire';
        if (!isDmg) continue;

        let meta = resolveDamageSourceMeta({
          sourceRef: l.sourceRef,
          label: l.source ?? l.text,
          line: l,
          held: heldWeapons,
        });

        if (meta.id === 'fx:burn') {
          const fireOwner = ownerOfEvent('fire', undefined, heldWeapons);
          if (fireOwner) {
            const fw = getArmoryWeapon(fireOwner);
            meta = {
              id: `weapon:${fireOwner}`,
              name: fw?.name ?? fireOwner,
              kind: 'weapon',
              weaponId: fireOwner,
              icon: (fw?.icon as typeof meta.icon) ?? 'lorc/candle-flame',
            };
          }
        }

        let cat: AttributionCategoryKey = 'triggered_other';
        if (
          meta.id === 'fx:burn' ||
          meta.id === 'fx:blast' ||
          meta.id === 'fx:laser' ||
          meta.id === 'fx:ricochet' ||
          meta.id === 'fx:link' ||
          meta.id === 'fx:board_wipe' ||
          l.type === 'fire'
        ) {
          cat = 'triggered_fire_collateral';
        } else if (meta.kind === 'weapon') {
          cat = 'triggered_weapons';
        } else if (meta.kind === 'evolution') {
          cat = 'triggered_evos';
        } else if (meta.kind === 'passive' || meta.kind === 'skill') {
          cat = 'triggered_passives';
        }

        const owner = resolvePillarForSource({
          sourceRef: l.sourceRef ?? meta.id,
          label: meta.name,
          metaId: meta.id,
          metaKind: meta.kind,
        });
        trigItems.push({ cat, meta, pillar: owner.pillar, coreSub: owner.coreSub, amt });
      }

      const rawTrigSum = trigItems.reduce((s, it) => s + it.amt, 0);
      if (rawTrigSum > 0) {
        const scale = triggered / rawTrigSum;
        for (const it of trigItems) {
          const scaledAmt = it.amt * scale;
          categoryDamage[it.cat] += scaledAmt;
          pillarDamage[it.pillar] += scaledAmt;
          if (it.pillar === 'core_match') {
            coreMatchBreakdown[it.coreSub ?? 'other_core'] += scaledAmt;
          }
          creditSource(it.meta, it.pillar, scaledAmt);
        }
      } else {
        const fireOwner = e.kind === 'burn' ? ownerOfEvent('fire', undefined, heldWeapons) : null;
        if (fireOwner) {
          const fw = getArmoryWeapon(fireOwner);
          const meta = { id: `weapon:${fireOwner}`, name: fw?.name ?? fireOwner, kind: 'weapon', weaponId: fireOwner };
          categoryDamage.triggered_weapons += triggered;
          pillarDamage.weapons += triggered;
          creditSource(meta, 'weapons', triggered);
        } else {
          const cat: AttributionCategoryKey =
            e.kind === 'burn' ? 'triggered_fire_collateral' : 'triggered_other';
          const meta =
            e.kind === 'burn'
              ? { id: 'fx:burn', name: 'Burn Damage', kind: 'bonus' }
              : { id: 'fx:triggered', name: 'Triggered Effects', kind: 'bonus' };
          const coreSub: CoreMatchSubKey = e.kind === 'burn' ? 'encounter_mechanics' : 'other_core';
          categoryDamage[cat] += triggered;
          pillarDamage.core_match += triggered;
          coreMatchBreakdown[coreSub] += triggered;
          creditSource(meta, 'core_match', triggered);
        }
      }
    }

    if (e.kind === 'set' && e.set) {
      lastChargePillar = nextChargePillar === lastChargePillar ? null : nextChargePillar;
    } else {
      lastChargePillar = nextChargePillar;
    }
  }

  return {
    replayedDamage,
    replayedSets,
    pillarDamage,
    coreMatchBreakdown,
    categoryDamage,
    multBreakdown,
    sourceDamage,
  };
};

const cardAt = (s: Pick<RunState, 'board' | 'deck'>, place: string) =>
  place[0] === 'b' ? s.board[Number(place.slice(1))] : place[0] === 'd' ? s.deck[Number(place.slice(1))] : undefined;

const inflateAction = (v: unknown, s: Pick<RunState, 'board' | 'deck'>): unknown => {
  if (typeof v === 'string') return v.startsWith('@') ? cardAt(s, v.slice(1))?.id ?? v : v;
  if (Array.isArray(v)) return v.map(x => inflateAction(x, s));
  if (typeof v === 'object' && v !== null) {
    const o = v as Record<string, unknown>;
    if (typeof o.$c === 'string') return cardAt(s, o.$c);
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) if (k !== '$id') out[k] = inflateAction(x, s);
    if (typeof o.$id === 'string') out.id = cardAt(s, o.$id)?.id ?? o.$id;
    return out;
  }
  return v;
};

const replaySpireFight = (params: {
  levelId: string;
  foe: string;
  foeMaxHp: number;
  maxHearts: number | null;
  spireAct: number | null;
  spireNodeKind: string | null;
  timeSlottedSec: number | null;
  spireWeaponLevels: Record<string, number>;
  save: AdventureSave;
  recording: FightRecording;
}): RunState => {
  const act = Math.max(1, params.spireAct ?? 1);
  const kind = params.spireNodeKind ?? 'skirmish';
  const srcLevel = LEVEL_BY_FOE_NAME.get(params.foe);
  const srcFoe = srcLevel?.foes[0] ?? {
    name: params.foe || 'Summit Foe',
    icon: 'lorc/daemon-skull',
    hp: Math.max(1, params.foeMaxHp || 100),
    taunt: '',
  };
  const level: LevelDef = {
    id: params.levelId,
    biome: srcLevel?.biome ?? 'meadow',
    name: params.foe || params.levelId,
    introduces: 'timer',
    rules: {
      attributes: ['shape', 'color', 'number'],
      boardSize: act >= 2 || kind !== 'skirmish' ? 15 : 12,
      timer: params.timeSlottedSec ?? 120,
      hearts: Math.max(10, params.maxHearts ?? 10),
      shadingSurge: act >= 3 || (act === 2 && kind === 'boss'),
      ...(srcLevel?.rules?.hazards ? { hazards: srcLevel.rules.hazards } : {}),
    },
    foes: [{ ...srcFoe, hp: Math.max(1, Math.round(params.foeMaxHp || srcFoe.hp)) }],
    challenge: { kind: 'noMistakes' },
    coinMultiplier: 1,
    difficulty: 3,
    rewards: { star1: { coins: 0 }, star2: { coins: 0 }, star3: { coins: 0 } },
    isBoss: kind === 'boss',
    ...(kind === 'elite' ? { isElite: true } : {}),
  };

  let s = createRun(level, params.save, {
    seed: params.recording.seed,
    features: new Set(SPIRE_FIGHT_FEATURES),
    overrides: {
      uncappedCharms: true,
      weaponBuilds: buildSpireWeaponBuilds({ weaponLevels: params.spireWeaponLevels }),
    },
  });
  for (const entry of params.recording.actions) {
    if ('type' in entry) {
      for (let i = 0; i < entry.n; i++) s = runReducer(s, { type: 'TICK', ms: entry.ms });
    } else {
      s = runReducer(s, inflateAction(entry.a, s) as RunAction);
    }
  }
  return s;
};

/**
 * Deterministically replays a PostHog fight (when `save` + `recording` are present)
 * and computes exact Point Attribution across systems and items.
 */
export const replayAndAttributeFight = (params: {
  mode: FightModeFilter;
  levelId: string;
  foe: string;
  foeMaxHp: number;
  maxHearts: number | null;
  spireAct: number | null;
  spireNodeKind: string | null;
  timeSlottedSec: number | null;
  spireWeaponLevels: Record<string, number>;
  recordedDamage: number;
  weapons: string[];
  save: AdventureSave | null;
  recording: FightRecording | null;
}): FightAttributionResult => {
  const { recordedDamage } = params;
  if (!params.save || !params.recording || !Array.isArray(params.recording.actions)) {
    return {
      fidelity: 'telemetry_only',
      recordedDamage,
      replayedDamage: 0,
      replayDiffPct: null,
      replayedSets: 0,
      pillarDamage: EMPTY_PILLARS(),
      coreMatchBreakdown: EMPTY_CORE_MATCH(),
      categoryDamage: EMPTY_CATEGORIES(),
      multBreakdown: {},
      sourceDamage: {},
    };
  }

  try {
    let finalState: RunState;
    if (params.mode === 'adventure') {
      const level = LEVEL_BY_ID.get(params.levelId);
      if (!level) {
        return {
          fidelity: 'telemetry_only',
          replayError: `Unknown legacy level_id "${params.levelId}"`,
          recordedDamage,
          replayedDamage: 0,
          replayDiffPct: null,
          replayedSets: 0,
          pillarDamage: EMPTY_PILLARS(),
          coreMatchBreakdown: EMPTY_CORE_MATCH(),
          categoryDamage: EMPTY_CATEGORIES(),
          multBreakdown: {},
          sourceDamage: {},
        };
      }
      finalState = replayFight(level, params.save, params.recording);
    } else if (params.mode === 'spire') {
      finalState = replaySpireFight({
        levelId: params.levelId,
        foe: params.foe,
        foeMaxHp: params.foeMaxHp,
        maxHearts: params.maxHearts,
        spireAct: params.spireAct,
        spireNodeKind: params.spireNodeKind,
        timeSlottedSec: params.timeSlottedSec,
        spireWeaponLevels: params.spireWeaponLevels,
        save: params.save,
        recording: params.recording,
      });
    } else {
      return {
        fidelity: 'telemetry_only',
        recordedDamage,
        replayedDamage: 0,
        replayDiffPct: null,
        replayedSets: 0,
        pillarDamage: EMPTY_PILLARS(),
        coreMatchBreakdown: EMPTY_CORE_MATCH(),
        categoryDamage: EMPTY_CATEGORIES(),
        multBreakdown: {},
        sourceDamage: {},
      };
    }

    const held = finalState.weapons.length > 0 ? finalState.weapons.map(w => w.id) : params.weapons;
    const attr = attributeRunLog(finalState.log, held);
    const diffPct =
      recordedDamage > 0
        ? (attr.replayedDamage - recordedDamage) / recordedDamage
        : attr.replayedDamage === 0
          ? 0
          : null;
    const absDiff = diffPct !== null ? Math.abs(diffPct) : 1;
    const fidelity: ReplayFidelity =
      absDiff <= 0.05 ? 'exact' : absDiff <= 0.2 ? 'close' : 'drifted';

    return {
      fidelity,
      recordedDamage,
      replayedDamage: Math.round(attr.replayedDamage * 10) / 10,
      replayDiffPct: diffPct !== null ? round3(diffPct) : null,
      replayedSets: attr.replayedSets,
      pillarDamage: attr.pillarDamage,
      coreMatchBreakdown: attr.coreMatchBreakdown,
      categoryDamage: attr.categoryDamage,
      multBreakdown: attr.multBreakdown,
      sourceDamage: attr.sourceDamage,
    };
  } catch (err) {
    return {
      fidelity: 'telemetry_only',
      replayError: err instanceof Error ? err.message : String(err),
      recordedDamage,
      replayedDamage: 0,
      replayDiffPct: null,
      replayedSets: 0,
      pillarDamage: EMPTY_PILLARS(),
      coreMatchBreakdown: EMPTY_CORE_MATCH(),
      categoryDamage: EMPTY_CATEGORIES(),
      multBreakdown: {},
      sourceDamage: {},
    };
  }
};

const hasCoopActions = (rec: FightRecording | null): boolean => {
  if (!rec || !Array.isArray(rec.actions)) return false;
  return rec.actions.some(
    a =>
      'a' in a &&
      typeof a.a?.type === 'string' &&
      (a.a.type === 'COOP_SYNC_BOSS' || a.a.type === 'COOP_SYNC_SYNERGY')
  );
};

/**
 * Detects 2P Co-Op Starfall Summit fights (via `COOP_SYNC_*` recording actions or
 * same `level_id` + `foe_max_hp` within ±30s across two distinct players) and
 * pairs them into `CoopDuoSummary[]`.
 */
export const detectAndPairCoopFights = (
  fights: BreakdownFightRow[],
  rawRecordingsByFightId: Map<string, FightRecording | null>
): CoopDuoSummary[] => {
  for (const f of fights) {
    if (f.mode === 'spire' && hasCoopActions(rawRecordingsByFightId.get(f.fightId) ?? null)) {
      f.isCoop = true;
    }
  }

  const spireFights = fights
    .filter(f => f.mode === 'spire')
    .slice()
    .sort((a, b) => a.timestampMs - b.timestampMs);

  const used = new Set<string>();
  const duos: CoopDuoSummary[] = [];

  for (let i = 0; i < spireFights.length; i++) {
    const a = spireFights[i];
    if (used.has(a.fightId)) continue;
    let match: BreakdownFightRow | null = null;
    for (let j = i + 1; j < spireFights.length; j++) {
      const b = spireFights[j];
      if (used.has(b.fightId)) continue;
      if (Math.abs(b.timestampMs - a.timestampMs) > 35_000) break;
      if (
        b.playerCode !== a.playerCode &&
        b.levelId === a.levelId &&
        Math.round(b.foeMaxHp) === Math.round(a.foeMaxHp)
      ) {
        match = b;
        break;
      }
    }
    if (!match) continue;

    used.add(a.fightId);
    used.add(match.fightId);
    a.isCoop = true;
    match.isCoop = true;

    const pairId = `coop-${duos.length + 1}`;
    a.coopPairId = pairId;
    match.coopPairId = pairId;

    const combinedDamage = a.damage + match.damage;
    const maxDurSec = Math.max(a.durationSec, match.durationSec, 1);
    const combinedDpm = round3(combinedDamage / (maxDurSec / 60));
    const foeMaxHp = Math.max(a.foeMaxHp, match.foeMaxHp);
    const timeSlottedSec = a.timeSlottedSec ?? match.timeSlottedSec;
    const requiredDpm =
      timeSlottedSec && timeSlottedSec > 0 && foeMaxHp > 0
        ? round3(foeMaxHp / (timeSlottedSec / 60))
        : null;
    const shareA = combinedDamage > 0 ? round3((a.damage / combinedDamage) * 100) : 50;
    const shareB = combinedDamage > 0 ? round3((match.damage / combinedDamage) * 100) : 50;
    const minDmg = Math.max(1, Math.min(a.damage, match.damage));
    const maxDmg = Math.max(a.damage, match.damage);

    const ordered = [a, match].sort((x, y) => y.damage - x.damage);
    duos.push({
      pairId,
      timestampIso: a.timestampIso,
      appVersion: a.appVersion,
      eraId: a.eraId,
      levelId: a.levelId,
      spireAct: a.spireAct,
      spireFloor: a.spireFloor,
      spireNodeKind: a.spireNodeKind,
      foe: a.foe,
      foeMaxHp,
      timeSlottedSec,
      requiredDpm,
      combinedDamage,
      combinedDpm,
      combinedDmgToHpRatio: foeMaxHp > 0 ? round3(combinedDamage / foeMaxHp) : null,
      dpmRatio: requiredDpm && requiredDpm > 0 ? round3(combinedDpm / requiredDpm) : null,
      carrySkewRatio: round3(maxDmg / minDmg),
      players: [
        {
          fightId: ordered[0].fightId,
          playerCode: ordered[0].playerCode,
          fighter: ordered[0].fighter,
          outcome: ordered[0].outcome,
          damage: ordered[0].damage,
          sets: ordered[0].sets,
          sharePct: ordered[0].fightId === a.fightId ? shareA : shareB,
          dpm: ordered[0].dpm,
          durationSec: ordered[0].durationSec,
          weapons: ordered[0].weapons,
        },
        {
          fightId: ordered[1].fightId,
          playerCode: ordered[1].playerCode,
          fighter: ordered[1].fighter,
          outcome: ordered[1].outcome,
          damage: ordered[1].damage,
          sets: ordered[1].sets,
          sharePct: ordered[1].fightId === a.fightId ? shareA : shareB,
          dpm: ordered[1].dpm,
          durationSec: ordered[1].durationSec,
          weapons: ordered[1].weapons,
        },
      ],
    });
  }

  return duos;
};

const median = (vals: readonly number[]): number => {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const optMedian = (vals: readonly (number | null)[]): number | null => {
  const clean = vals.filter((v): v is number => v !== null && Number.isFinite(v));
  return clean.length > 0 ? median(clean) : null;
};

const classifyPacingVerdict = (opts: {
  decided: number;
  koRate: number | null;
  timeoutRate: number | null;
  lossRate: number | null;
  dpmRatioMedian: number | null;
  timeUsedPctMedian: number | null;
}): { verdict: PacingVerdict; rawHint: PacingVerdict } => {
  const ko = opts.koRate ?? 0;
  const to = opts.timeoutRate ?? 0;
  const loss = opts.lossRate ?? 0;
  const ratio = opts.dpmRatioMedian;
  const used = opts.timeUsedPctMedian;

  let rawHint: PacingVerdict = 'TIGHT';
  if (loss >= 0.4) rawHint = 'LETHAL_WALL';
  else if (to >= 0.35 || (ratio !== null && ratio < 0.9 && loss < 0.4)) rawHint = 'TIMEOUT_WALL';
  else if (ko >= 0.8 && ((ratio !== null && ratio >= 1.75) || (used !== null && used <= 0.5))) rawHint = 'CRUSHED';
  else if (ko >= 0.6 && (ratio === null || ratio >= 1.15)) rawHint = 'COMFORTABLE';
  else rawHint = 'TIGHT';

  return {
    verdict: opts.decided < 2 ? 'LOW_SAMPLE' : rawHint,
    rawHint,
  };
};

const buildHpBudgetRow = (
  meta: {
    key: string;
    label: string;
    mode: FightModeFilter;
    worldOrAct: number;
    levelOrder: number;
    nodeKind: string;
    partyMode: 'solo' | 'coop';
  },
  rows: readonly BreakdownFightRow[]
): HpTimeBudgetGroupRow => {
  const decidedRows = rows.filter(r => r.outcome === 'won' || r.outcome === 'survived' || r.outcome === 'lost');
  const wins = decidedRows.filter(r => r.outcome === 'won').length;
  const survived = decidedRows.filter(r => r.outcome === 'survived').length;
  const losses = decidedRows.filter(r => r.outcome === 'lost').length;
  const abandoned = rows.filter(r => r.outcome === 'left').length;
  const decided = decidedRows.length;

  const koRate = decided > 0 ? wins / decided : null;
  const timeoutRate = decided > 0 ? survived / decided : null;
  const lossRate = decided > 0 ? losses / decided : null;

  const dpmRatioMedian = optMedian(rows.map(r => r.dpmRatio));
  const timeUsedPctMedian = optMedian(rows.map(r => r.timeUsedPct));
  const { verdict, rawHint } = classifyPacingVerdict({
    decided,
    koRate,
    timeoutRate,
    lossRate,
    dpmRatioMedian,
    timeUsedPctMedian,
  });

  const rated = rows.filter(r => r.funRating !== null);
  const funUp = rated.filter(r => r.funRating === 'up').length;

  return {
    key: meta.key,
    label: meta.label,
    mode: meta.mode,
    worldOrAct: meta.worldOrAct,
    levelOrder: meta.levelOrder,
    nodeKind: meta.nodeKind,
    partyMode: meta.partyMode,
    fights: rows.length,
    decided,
    wins,
    survived,
    losses,
    abandoned,
    koPct: koRate !== null ? round3(koRate * 100) : null,
    timeoutPct: timeoutRate !== null ? round3(timeoutRate * 100) : null,
    lossPct: lossRate !== null ? round3(lossRate * 100) : null,
    foeMaxHpMedian: Math.round(median(rows.map(r => r.foeMaxHp))),
    timeSlottedSec: optMedian(rows.map(r => r.timeSlottedSec)),
    movesSlotted: optMedian(rows.map(r => r.movesSlotted)),
    durationSecMedian: round3(median(rows.map(r => r.durationSec))),
    timeUsedPctMedian: timeUsedPctMedian !== null ? round3(timeUsedPctMedian * 100) : null,
    requiredDpmMedian: optMedian(rows.map(r => r.requiredDpm)),
    actualDpmMedian: Math.round(median(rows.map(r => r.dpm))),
    dpmRatioMedian: dpmRatioMedian !== null ? round3(dpmRatioMedian) : null,
    playerDmgMedian: Math.round(median(rows.map(r => r.damage))),
    dmgToHpRatioMedian: optMedian(rows.map(r => r.damageToHpRatio)) !== null
      ? round3(optMedian(rows.map(r => r.damageToHpRatio))!)
      : null,
    foeHpLeftPctMedian: round3(median(rows.map(r => r.foeHpPctLeft)) * 100),
    dmgPerSetMedian: round3(median(rows.map(r => r.damagePerSet))),
    setsMedian: round3(median(rows.map(r => r.sets))),
    setsNeededMedian: optMedian(rows.map(r => r.setsNeededEstimate)) !== null
      ? round3(optMedian(rows.map(r => r.setsNeededEstimate))!)
      : null,
    verdict,
    rawVerdictHint: rawHint,
    funPct: rated.length > 0 ? round3((funUp / rated.length) * 100) : null,
  };
};

const summarizeModeSlice = (
  label: string,
  mode: FightModeFilter,
  partyMode: 'solo' | 'coop' | 'all',
  rows: readonly BreakdownFightRow[]
): ModeSummaryRow => {
  const decided = rows.filter(r => r.outcome === 'won' || r.outcome === 'survived' || r.outcome === 'lost');
  const wins = decided.filter(r => r.outcome === 'won').length;
  const survived = decided.filter(r => r.outcome === 'survived').length;
  const losses = decided.filter(r => r.outcome === 'lost').length;
  const abandoned = rows.filter(r => r.outcome === 'left').length;
  const rated = rows.filter(r => r.funRating !== null);
  const funUp = rated.filter(r => r.funRating === 'up').length;
  return {
    label,
    mode,
    partyMode,
    totalFights: rows.length,
    decidedFights: decided.length,
    wins,
    survived,
    losses,
    abandoned,
    koPct: decided.length > 0 ? round3((wins / decided.length) * 100) : null,
    timeoutPct: decided.length > 0 ? round3((survived / decided.length) * 100) : null,
    clearPct: decided.length > 0 ? round3(((wins + survived) / decided.length) * 100) : null,
    abandonPct: rows.length > 0 ? round3((abandoned / rows.length) * 100) : 0,
    uniquePlayers: new Set(rows.map(r => r.playerCode)).size,
    medianDurationSec: round3(median(rows.map(r => r.durationSec))),
    medianDpm: Math.round(median(rows.map(r => r.dpm))),
    medianFoeHp: Math.round(median(rows.map(r => r.foeMaxHp))),
    medianDmgToHpRatio: optMedian(rows.map(r => r.damageToHpRatio)) !== null
      ? round3(optMedian(rows.map(r => r.damageToHpRatio))!)
      : null,
    medianTimeUsedPct: optMedian(rows.map(r => r.timeUsedPct)) !== null
      ? round3(optMedian(rows.map(r => r.timeUsedPct))! * 100)
      : null,
    medianDpmRatio: optMedian(rows.map(r => r.dpmRatio)) !== null
      ? round3(optMedian(rows.map(r => r.dpmRatio))!)
      : null,
    funRated: rated.length,
    funPct: rated.length > 0 ? round3((funUp / rated.length) * 100) : null,
  };
};

const summarizeTelemetryGroup = (
  groupType: TelemetryAttributionGroup['groupType'],
  key: string,
  label: string,
  rows: readonly BreakdownFightRow[]
): TelemetryAttributionGroup => {
  const totalDamage = rows.reduce((s, r) => s + r.damage, 0);
  const triggeredDamage = rows.reduce((s, r) => s + r.triggeredDamage, 0);
  const setHitDamage = Math.max(0, totalDamage - triggeredDamage);
  const peakVals = rows.map(r => r.peakBaseDamage).filter((v): v is number => v !== null && v > 0);
  const synVals = rows.map(r => r.synergyScoreTotal).filter((v): v is number => v !== null && v >= 0);
  const totalSets = rows.reduce((s, r) => s + r.sets, 0);
  const totalEvos = rows.reduce((s, r) => s + r.evolutionsForged.length, 0);
  return {
    groupType,
    key,
    label,
    fights: rows.length,
    totalDamage: Math.round(totalDamage),
    setHitDamage: Math.round(setHitDamage),
    triggeredDamage: Math.round(triggeredDamage),
    setHitSharePct: totalDamage > 0 ? round3((setHitDamage / totalDamage) * 100) : 0,
    triggeredSharePct: totalDamage > 0 ? round3((triggeredDamage / totalDamage) * 100) : 0,
    avgBiggestHitSharePct: rows.length > 0 ? round3((rows.reduce((s, r) => s + r.biggestHitShare, 0) / rows.length) * 100) : 0,
    avgPeakBaseDamage: peakVals.length > 0 ? round3(peakVals.reduce((s, v) => s + v, 0) / peakVals.length) : null,
    avgSynergyScore: synVals.length > 0 ? round3(synVals.reduce((s, v) => s + v, 0) / synVals.length) : null,
    avgEvosForged: rows.length > 0 ? round3(totalEvos / rows.length) : 0,
    avgDamagePerSet: totalSets > 0 ? round3(totalDamage / totalSets) : 0,
  };
};

const aggregateReplaySlice = (
  key: string,
  label: string,
  rows: readonly BreakdownFightRow[]
): ReplayAttributionSlice => {
  const valid = rows.filter(
    r => r.attribution.fidelity === 'exact' || r.attribution.fidelity === 'close'
  );
  const sourceRows = valid.length > 0 ? valid : rows.filter(r => r.attribution.replayedDamage > 0);
  const pillarTotals = EMPTY_PILLARS();
  const coreMatchTotals = EMPTY_CORE_MATCH();
  const categoryTotals = EMPTY_CATEGORIES();
  const multBreakdownTotals: Record<string, number> = {};
  let totalReplayedDamage = 0;
  let totalRecordedDamage = 0;

  for (const r of sourceRows) {
    totalReplayedDamage += r.attribution.replayedDamage;
    totalRecordedDamage += r.damage;
    for (const p of ATTRIBUTION_PILLAR_ORDER) {
      pillarTotals[p] += r.attribution.pillarDamage[p] ?? 0;
    }
    for (const c of CORE_MATCH_SUB_ORDER) {
      coreMatchTotals[c] += r.attribution.coreMatchBreakdown[c] ?? 0;
    }
    for (const cat of ATTRIBUTION_CATEGORY_ORDER) {
      categoryTotals[cat] += r.attribution.categoryDamage[cat] ?? 0;
    }
    for (const [mKey, mAmt] of Object.entries(r.attribution.multBreakdown)) {
      multBreakdownTotals[mKey] = (multBreakdownTotals[mKey] ?? 0) + mAmt;
    }
  }

  const pillarSharesPct = EMPTY_PILLARS();
  for (const p of ATTRIBUTION_PILLAR_ORDER) {
    pillarTotals[p] = Math.round(pillarTotals[p] * 10) / 10;
    pillarSharesPct[p] =
      totalReplayedDamage > 0 ? round3((pillarTotals[p] / totalReplayedDamage) * 100) : 0;
  }

  const buildTotal = pillarTotals.passives + pillarTotals.weapons + pillarTotals.evolutions;
  const buildPillarSharesPct = {
    passives: buildTotal > 0 ? round3((pillarTotals.passives / buildTotal) * 100) : 0,
    weapons: buildTotal > 0 ? round3((pillarTotals.weapons / buildTotal) * 100) : 0,
    evolutions: buildTotal > 0 ? round3((pillarTotals.evolutions / buildTotal) * 100) : 0,
  };

  const coreMatchSharesPct = EMPTY_CORE_MATCH();
  for (const c of CORE_MATCH_SUB_ORDER) {
    coreMatchTotals[c] = Math.round(coreMatchTotals[c] * 10) / 10;
    coreMatchSharesPct[c] =
      totalReplayedDamage > 0 ? round3((coreMatchTotals[c] / totalReplayedDamage) * 100) : 0;
  }

  const categorySharesPct = EMPTY_CATEGORIES();
  for (const cat of ATTRIBUTION_CATEGORY_ORDER) {
    categoryTotals[cat] = Math.round(categoryTotals[cat] * 10) / 10;
    categorySharesPct[cat] =
      totalReplayedDamage > 0 ? round3((categoryTotals[cat] / totalReplayedDamage) * 100) : 0;
  }

  const multBreakdownSharesPct: Record<string, number> = {};
  const multTotal = Object.values(multBreakdownTotals).reduce((s, v) => s + v, 0);
  for (const [mKey, mAmt] of Object.entries(multBreakdownTotals)) {
    multBreakdownTotals[mKey] = Math.round(mAmt * 10) / 10;
    multBreakdownSharesPct[mKey] = multTotal > 0 ? round3((mAmt / multTotal) * 100) : 0;
  }

  return {
    key,
    label,
    fights: rows.length,
    exactOrCloseFights: valid.length,
    totalReplayedDamage: Math.round(totalReplayedDamage * 10) / 10,
    totalRecordedDamage: Math.round(totalRecordedDamage),
    pillarTotals,
    pillarSharesPct,
    buildPillarSharesPct,
    coreMatchTotals,
    coreMatchSharesPct,
    categoryTotals,
    categorySharesPct,
    multBreakdownTotals,
    multBreakdownSharesPct,
  };
};

export interface BuildBreakdownOptions {
  eraScope?: 'all' | 'current' | string;
  includeDev?: boolean;
  includePractice?: boolean;
  replayFights?: boolean;
}

/**
 * Master entry point: transforms raw PostHog `fight_ended` + `fight_rated` events
 * into a complete breakdown of games, Point Attribution, and Enemy HP / Time Slotted
 * vs. Player Damage.
 */
export const buildPostHogBalanceBreakdown = (
  rawEvents: readonly Record<string, unknown>[],
  opts: BuildBreakdownOptions = {}
): PostHogBreakdownReport => {
  const eraScope = opts.eraScope ?? 'all';
  const includeDev = Boolean(opts.includeDev);
  const includePractice = Boolean(opts.includePractice);
  const replayFights = opts.replayFights ?? true;

  // 1. Fold fight_rated and dedup by fight_id (mirroring posthogRules.ts)
  const ratedMap = new Map<string, { funRating: 'up' | 'down' | null; funTags: string[] }>();
  const fightEvents: Record<string, unknown>[] = [];

  for (const raw of rawEvents) {
    const flat = flattenEventProps(raw);
    const eventName = typeof flat.event === 'string' ? flat.event : 'fight_ended';
    if (eventName === 'fight_rated') {
      const fid = typeof flat.fight_id === 'string' ? flat.fight_id : '';
      if (!fid) continue;
      const fr = flat.fun_rating === 'up' || flat.fun_rating === 'down' ? flat.fun_rating : null;
      ratedMap.set(fid, { funRating: fr, funTags: asStringArray(flat.fun_tags) });
      continue;
    }
    if (eventName === 'fight_ended') {
      fightEvents.push(raw);
    }
  }

  const seenIds = new Set<string>();
  const dedupedRaw: Record<string, unknown>[] = [];
  let ratedFolds = 0;

  for (const raw of fightEvents) {
    const flat = flattenEventProps(raw);
    const fightId =
      typeof flat.fight_id === 'string' && flat.fight_id.length > 0
        ? flat.fight_id
        : `${flat.timestamp ?? ''}-${flat.distinct_id ?? ''}-${dedupedRaw.length}`;
    if (seenIds.has(fightId)) {
      continue;
    }
    seenIds.add(fightId);
    const folded = ratedMap.get(fightId);
    if (folded) ratedFolds += 1;
    dedupedRaw.push(raw);
  }

  // Anonymize distinct_id -> deterministic P01, P02... (or saved player_code)
  const playerAliasMap = new Map<string, string>();
  const aliasFor = (distinctId: string, playerCode: unknown): string => {
    if (typeof playerCode === 'string' && playerCode.trim().length > 0) {
      return playerCode.trim();
    }
    const existing = playerAliasMap.get(distinctId);
    if (existing) return existing;
    const code = `P${String(playerAliasMap.size + 1).padStart(2, '0')}`;
    playerAliasMap.set(distinctId, code);
    return code;
  };

  let prodFights = 0;
  let devFights = 0;
  let excludedBugOrEmpty = 0;
  const rawRecordingsByFightId = new Map<string, FightRecording | null>();
  const rows: BreakdownFightRow[] = [];

  for (const raw of dedupedRaw) {
    const flat = flattenEventProps(raw);
    const env = typeof flat.env === 'string' && flat.env.length > 0 ? flat.env : 'unknown';
    if (env === 'prod') prodFights += 1;
    else devFights += 1;

    if (!includeDev && env !== 'prod') continue;

    const levelId = typeof flat.level_id === 'string' ? flat.level_id : '';
    const mode = normalizeMode(flat.mode, levelId);
    const practice = asBool(flat.practice) || flat.outcome === 'practice';
    if (!includePractice && practice) continue;

    const appVersion =
      typeof flat.app_version === 'string' && flat.app_version.trim().length > 0
        ? flat.app_version.trim()
        : null;
    const explicitEra =
      typeof flat.balance_era === 'string' && flat.balance_era.trim().length > 0
        ? flat.balance_era.trim()
        : null;
    const eraId = explicitEra ?? getEraForVersion(appVersion)?.id ?? 'pre-E0';

    if (eraScope === 'current' && eraId !== CURRENT_BALANCE_ERA_ID) continue;
    if (eraScope !== 'all' && eraScope !== 'current' && eraId !== eraScope) continue;

    const fightId =
      typeof flat.fight_id === 'string' && flat.fight_id.length > 0
        ? flat.fight_id
        : `${flat.timestamp ?? ''}-${rows.length}`;
    const distinctId = typeof flat.distinct_id === 'string' ? flat.distinct_id : 'anon';
    const playerCode = aliasFor(distinctId, flat.player_code);
    const timestampIso = typeof flat.timestamp === 'string' ? flat.timestamp : '';
    const timestampMs = timestampIso ? Date.parse(timestampIso) : 0;

    const folded = ratedMap.get(fightId);
    const rawFun = folded?.funRating ?? (flat.fun_rating === 'up' || flat.fun_rating === 'down' ? flat.fun_rating : null);
    const funTags = folded?.funTags.length ? folded.funTags : asStringArray(flat.fun_tags);

    const outcome = normalizeOutcome(flat.outcome);
    const durationMs = asNum(flat.duration_ms, 0);
    const durationSec = round3(durationMs / 1000);
    const damage = asNum(flat.damage, 0);
    const sets = asNum(flat.sets, 0);
    if (funTags.includes('bug_in_game') || (sets === 0 && durationMs === 0 && damage === 0)) {
      excludedBugOrEmpty += 1;
      continue;
    }
    const dpm = asNum(flat.dpm, durationMs > 0 ? Math.round((damage / durationMs) * 60_000) : 0);
    const triggeredDamage = asNum(flat.triggered_damage, 0);
    const triggeredDamageShare = asNum(
      flat.triggered_damage_share,
      damage > 0 ? round3(triggeredDamage / damage) : 0
    );
    const setHitDamage = Math.max(0, damage - triggeredDamage);
    const biggestHit = asNum(flat.biggest_hit, 0);
    const biggestHitShare = asNum(
      flat.biggest_hit_share,
      damage > 0 ? round3(biggestHit / damage) : 0
    );

    const lvlDef = LEVEL_BY_ID.get(levelId);
    const foeMaxHp = asNum(flat.foe_max_hp, lvlDef?.foes.reduce((s, f) => s + f.hp, 0) ?? 0);
    const foeHpLeft = asNum(flat.foe_hp_left, 0);
    const foeHpPctLeft = asNum(
      flat.foe_hp_pct_left,
      foeMaxHp > 0 ? round3(Math.max(0, foeHpLeft) / foeMaxHp) : 0
    );

    const spireAct = asOptNum(flat.spire_act);
    const spireFloor = asOptNum(flat.spire_floor);
    const spireAscension = asOptNum(flat.spire_ascension);
    const spireNodeKind =
      typeof flat.spire_node_kind === 'string' && flat.spire_node_kind.length > 0
        ? flat.spire_node_kind
        : null;

    const budget = resolveEncounterBudget({
      mode,
      levelId,
      foeMaxHp,
      spireAct,
      spireAscension,
      spireNodeKind,
    });

    const timeUsedPct =
      budget.timeSlottedSec && budget.timeSlottedSec > 0
        ? round3(durationSec / budget.timeSlottedSec)
        : null;
    const dpmRatio =
      budget.requiredDpm && budget.requiredDpm > 0 ? round3(dpm / budget.requiredDpm) : null;
    const damageToHpRatio = foeMaxHp > 0 ? round3(damage / foeMaxHp) : null;
    const damagePerSet = sets > 0 ? round3(damage / sets) : 0;
    const setsNeededEstimate =
      damagePerSet > 0 && foeMaxHp > 0 ? round3(foeMaxHp / damagePerSet) : null;

    const weapons = normalizeWeaponIds(asStringArray(flat.weapons));
    const evolutionsForged = asStringArray(flat.evolutions_forged);
    const equippedEvolutions = asStringRecord(flat.equipped_evolutions);

    const rawWl = flat.spire_weapon_levels;
    const spireWeaponLevels: Record<string, number> = {};
    if (rawWl && typeof rawWl === 'object' && !Array.isArray(rawWl)) {
      for (const [k, v] of Object.entries(rawWl as Record<string, unknown>)) {
        const n = asOptNum(v);
        if (n !== null) spireWeaponLevels[k] = n;
      }
    }

    const recObj =
      flat.recording && typeof flat.recording === 'object' && !Array.isArray(flat.recording)
        ? (flat.recording as FightRecording)
        : null;
    const saveObj =
      flat.save && typeof flat.save === 'object' && !Array.isArray(flat.save)
        ? (flat.save as AdventureSave)
        : null;

    rawRecordingsByFightId.set(fightId, recObj);

    const foeName =
      typeof flat.foe === 'string' && flat.foe.length > 0
        ? flat.foe
        : lvlDef?.foes[0]?.enemy ?? lvlDef?.foes[0]?.name ?? lvlDef?.name ?? levelId;

    const attribution = replayFights
      ? replayAndAttributeFight({
          mode,
          levelId,
          foe: foeName,
          foeMaxHp,
          maxHearts: asOptNum(flat.max_hearts),
          spireAct,
          spireNodeKind,
          timeSlottedSec: budget.timeSlottedSec,
          spireWeaponLevels,
          recordedDamage: damage,
          weapons,
          save: saveObj,
          recording: recObj,
        })
      : {
          fidelity: 'telemetry_only' as const,
          recordedDamage: damage,
          replayedDamage: 0,
          replayDiffPct: null,
          replayedSets: 0,
          pillarDamage: EMPTY_PILLARS(),
          coreMatchBreakdown: EMPTY_CORE_MATCH(),
          categoryDamage: EMPTY_CATEGORIES(),
          multBreakdown: {},
          sourceDamage: {},
        };

    rows.push({
      fightId,
      playerCode,
      timestampMs: Number.isFinite(timestampMs) ? timestampMs : 0,
      timestampIso,
      env,
      appVersion,
      eraId,
      mode,
      isCoop: false,
      coopPairId: null,
      levelId,
      levelName:
        typeof flat.level_name === 'string' && flat.level_name.length > 0
          ? flat.level_name
          : lvlDef?.name ?? levelId,
      levelOrder: asNum(flat.level_order, spireFloor ?? 0),
      world: asNum(flat.world, spireAct ?? (Number(levelId.split('-')[0]) || 1)),
      boss: asBool(flat.boss),
      practice,
      tailwindActive: asBool(flat.tailwindActive) || asBool(flat.tailwind_active),
      cauldronWager: asNum(flat.cauldronWager ?? flat.cauldron_wager, 0),
      spireAct,
      spireFloor,
      spireAscension,
      spireNodeKind,
      fighter: normalizeFighterName(typeof flat.fighter === 'string' ? flat.fighter : 'Unknown'),
      foe: foeName,
      outcome,
      stars: asNum(flat.stars, 0),
      durationMs,
      durationSec,
      sets,
      mistakes: asNum(flat.mistakes, 0),
      helpedSets: asNum(flat.helped_sets, 0),
      hintsUsed: asNum(flat.hints_used, 0),
      gracesUsed: asNum(flat.graces_used, 0),
      medianFindMs: asOptNum(flat.median_find_ms),
      maxDroughtMs: asNum(flat.max_drought_ms, 0),
      damage,
      setHitDamage,
      triggeredDamage,
      triggeredDamageShare,
      biggestHit,
      biggestHitShare,
      peakBaseDamage: asOptNum(flat.peak_base_damage),
      synergyScoreTotal: asOptNum(flat.synergy_score_total),
      dpm,
      damagePerSet,
      foeMaxHp,
      foeHpLeft,
      foeHpPctLeft,
      timeSlottedSec: budget.timeSlottedSec,
      movesSlotted: budget.movesSlotted,
      timeUsedPct,
      requiredDpm: budget.requiredDpm,
      dpmRatio,
      damageToHpRatio,
      setsNeededEstimate,
      weapons,
      evolutionsForged,
      equippedEvolutions,
      spireWeaponLevels,
      funRating: rawFun,
      funTags,
      attribution,
    });
  }

  rows.sort((a, b) => b.timestampMs - a.timestampMs);

  // 2. Pair 2P Co-Op Summit fights and scale individual requiredDpm to 50% share of duo HP
  const coopDuos = detectAndPairCoopFights(rows, rawRecordingsByFightId);
  for (const r of rows) {
    if (r.isCoop && r.requiredDpm && r.requiredDpm > 0) {
      r.requiredDpm = round3(r.requiredDpm / 2);
      r.dpmRatio = r.requiredDpm > 0 ? round3(r.dpm / r.requiredDpm) : null;
    }
  }

  // 3. Official posthogRules audit ledgers (current vs all eras)
  const baseAuditOpts: Omit<PostHogFilterOptions, 'mode' | 'eraId'> = {
    includeDev,
    soloTester: true,
  };
  const auditAdventureCurrent = filterFightEvents(rawEvents, { ...baseAuditOpts, mode: 'adventure', eraId: 'current' }).audit;
  const auditAdventureAllEras = filterFightEvents(rawEvents, { ...baseAuditOpts, mode: 'adventure', eraId: 'all' }).audit;
  const auditSpireCurrent = filterFightEvents(rawEvents, { ...baseAuditOpts, mode: 'spire', eraId: 'current' }).audit;
  const auditSpireAllEras = filterFightEvents(rawEvents, { ...baseAuditOpts, mode: 'spire', eraId: 'all' }).audit;

  // 4. Inventory & Fidelity counts
  const fidelityCounts: Record<ReplayFidelity, number> = {
    exact: 0,
    close: 0,
    drifted: 0,
    telemetry_only: 0,
  };
  for (const r of rows) {
    fidelityCounts[r.attribution.fidelity] += 1;
  }

  const tsRows = rows.filter(r => r.timestampIso).map(r => r.timestampIso).sort();

  // 5. Mode summaries
  const modeSummaries: ModeSummaryRow[] = [];
  const advRows = rows.filter(r => r.mode === 'adventure');
  const spSoloRows = rows.filter(r => r.mode === 'spire' && !r.isCoop);
  const spCoopRows = rows.filter(r => r.mode === 'spire' && r.isCoop);
  const fpRows = rows.filter(r => r.mode === 'free_play');
  if (advRows.length > 0) modeSummaries.push(summarizeModeSlice('Adventure Campaign', 'adventure', 'solo', advRows));
  if (spSoloRows.length > 0) modeSummaries.push(summarizeModeSlice('Starfall Summit (1P Solo)', 'spire', 'solo', spSoloRows));
  if (spCoopRows.length > 0) modeSummaries.push(summarizeModeSlice('Starfall Summit (2P Co-Op Duo)', 'spire', 'coop', spCoopRows));
  if (fpRows.length > 0) modeSummaries.push(summarizeModeSlice('Free Play', 'free_play', 'all', fpRows));

  // 6. Era summaries
  const byEra = new Map<string, BreakdownFightRow[]>();
  for (const r of rows) {
    const arr = byEra.get(r.eraId) ?? [];
    arr.push(r);
    byEra.set(r.eraId, arr);
  }
  const eraSummaries: EraSummaryRow[] = [...byEra.entries()]
    .map(([eraId, eRows]) => {
      const decided = eRows.filter(r => r.outcome === 'won' || r.outcome === 'survived' || r.outcome === 'lost');
      const wins = decided.filter(r => r.outcome === 'won').length;
      const survived = decided.filter(r => r.outcome === 'survived').length;
      const losses = decided.filter(r => r.outcome === 'lost').length;
      const abandoned = eRows.filter(r => r.outcome === 'left').length;
      const eTs = eRows.map(r => r.timestampIso).filter(Boolean).sort();
      return {
        eraId,
        versions: [...new Set(eRows.map(r => r.appVersion).filter((v): v is string => Boolean(v)))].sort(),
        modes: [...new Set(eRows.map(r => r.mode))].sort(),
        totalFights: eRows.length,
        decidedFights: decided.length,
        wins,
        survived,
        losses,
        abandoned,
        koPct: decided.length > 0 ? round3((wins / decided.length) * 100) : null,
        timeoutPct: decided.length > 0 ? round3((survived / decided.length) * 100) : null,
        medianDpm: Math.round(median(eRows.map(r => r.dpm))),
        earliestIso: eTs[0] ?? '',
        latestIso: eTs[eTs.length - 1] ?? '',
      };
    })
    .sort((a, b) => b.latestIso.localeCompare(a.latestIso));

  // 7. Telemetry Attribution Groups (100% coverage)
  const telemetryAttribution: TelemetryAttributionGroup[] = [];
  if (advRows.length > 0) telemetryAttribution.push(summarizeTelemetryGroup('mode', 'adventure', 'Adventure Campaign', advRows));
  if (spSoloRows.length > 0) telemetryAttribution.push(summarizeTelemetryGroup('mode', 'spire-1p', 'Starfall Summit (1P)', spSoloRows));
  if (spCoopRows.length > 0) telemetryAttribution.push(summarizeTelemetryGroup('mode', 'spire-2p', 'Starfall Summit (2P Co-Op)', spCoopRows));

  const worlds = [...new Set(advRows.map(r => r.world))].sort((a, b) => a - b);
  for (const w of worlds) {
    telemetryAttribution.push(
      summarizeTelemetryGroup('world_or_act', `adv-w${w}`, `Adventure World ${w}`, advRows.filter(r => r.world === w))
    );
  }
  const acts = [...new Set(rows.filter(r => r.mode === 'spire').map(r => r.spireAct ?? 1))].sort((a, b) => a - b);
  for (const act of acts) {
    telemetryAttribution.push(
      summarizeTelemetryGroup('world_or_act', `spire-a${act}`, `Summit Act ${act}`, rows.filter(r => r.mode === 'spire' && (r.spireAct ?? 1) === act))
    );
  }
  const fighters = [...new Set(rows.map(r => r.fighter))].sort();
  for (const f of fighters) {
    telemetryAttribution.push(
      summarizeTelemetryGroup('fighter', f, f, rows.filter(r => r.fighter === f))
    );
  }

  // 8. Replay Attribution Aggregation & Source Leaderboards
  const attrSourceRows = rows.filter(
    r => r.attribution.fidelity === 'exact' || r.attribution.fidelity === 'close'
  );
  const cohortPool =
    attrSourceRows.length > 0 ? attrSourceRows : rows.filter(r => r.attribution.replayedDamage > 0);
  const cohortAdvRows = cohortPool.filter(r => r.mode === 'adventure');
  const cohortSpSoloRows = cohortPool.filter(r => r.mode === 'spire' && !r.isCoop);
  const cohortSpCoopRows = cohortPool.filter(r => r.mode === 'spire' && r.isCoop);

  const overallReplay = aggregateReplaySlice('all', 'All Replayed Fights', cohortPool);
  const byModeReplay: ReplayAttributionSlice[] = [];
  if (cohortAdvRows.length > 0) {
    byModeReplay.push(aggregateReplaySlice('adventure', 'Adventure', cohortAdvRows));
  }
  if (cohortSpSoloRows.length > 0) {
    byModeReplay.push(aggregateReplaySlice('spire-1p', 'Summit 1P', cohortSpSoloRows));
  }
  if (cohortSpCoopRows.length > 0) {
    byModeReplay.push(aggregateReplaySlice('spire-2p', 'Summit 2P Co-Op', cohortSpCoopRows));
  }

  const byWorldOrActReplay: ReplayAttributionSlice[] = [];
  for (const w of worlds) {
    const sl = aggregateReplaySlice(
      `adv-w${w}`,
      `Adventure World ${w}`,
      cohortAdvRows.filter(r => r.world === w)
    );
    if (sl.totalReplayedDamage > 0) byWorldOrActReplay.push(sl);
  }
  for (const act of acts) {
    const sl = aggregateReplaySlice(
      `spire-a${act}`,
      `Summit Act ${act}`,
      cohortPool.filter(r => r.mode === 'spire' && (r.spireAct ?? 1) === act)
    );
    if (sl.totalReplayedDamage > 0) byWorldOrActReplay.push(sl);
  }

  const byFighterReplay = fighters
    .map(f => aggregateReplaySlice(f, f, cohortPool.filter(r => r.fighter === f)))
    .filter(s => s.totalReplayedDamage > 0)
    .sort((a, b) => b.totalReplayedDamage - a.totalReplayedDamage);

  const sourceAcc = new Map<
    string,
    { id: string; name: string; kind: string; pillar: AttributionPillarKey; weaponId?: string; fights: number; totalDamage: number }
  >();
  const sourcePool = cohortPool;
  const sourceDenom = sourcePool.reduce((s, r) => s + r.attribution.replayedDamage, 0);

  for (const r of sourcePool) {
    for (const s of Object.values(r.attribution.sourceDamage)) {
      const prev = sourceAcc.get(s.id) ?? {
        id: s.id,
        name: s.name,
        kind: s.kind,
        pillar: s.pillar,
        ...(s.weaponId ? { weaponId: s.weaponId } : {}),
        fights: 0,
        totalDamage: 0,
      };
      prev.fights += 1;
      prev.totalDamage += s.damage;
      sourceAcc.set(s.id, prev);
    }
  }

  const toLeaderboard = (items: typeof sourceAcc extends Map<string, infer V> ? V[] : never): SourceLeaderboardRow[] =>
    items
      .map(it => ({
        id: it.id,
        name: it.name,
        kind: it.kind,
        pillar: it.pillar,
        ...(it.weaponId ? { weaponId: it.weaponId } : {}),
        fightsAttributed: it.fights,
        totalDamage: Math.round(it.totalDamage * 10) / 10,
        shareOfReplayedDmgPct: sourceDenom > 0 ? round3((it.totalDamage / sourceDenom) * 100) : 0,
        avgDamagePerFight: it.fights > 0 ? round3(it.totalDamage / it.fights) : 0,
      }))
      .sort((a, b) => b.totalDamage - a.totalDamage);

  const allSourceVals = [...sourceAcc.values()];
  const topSources = toLeaderboard(allSourceVals).slice(0, 30);
  const topPassives = toLeaderboard(allSourceVals.filter(s => s.pillar === 'passives')).slice(0, 25);
  const topWeapons = toLeaderboard(
    allSourceVals
      .filter(s => s.pillar === 'weapons')
      .map(s => ({ ...s, name: s.id.startsWith('weapon:') ? (getArmoryWeapon(s.id.slice(7))?.name ?? s.name) : s.name }))
  ).slice(0, 25);
  const topEvolutions = toLeaderboard(
    allSourceVals
      .filter(s => s.pillar === 'evolutions')
      .map(s => ({ ...s, name: s.id.startsWith('evo:') ? (getWeaponEvolution(s.id.slice(4))?.name ?? s.name) : s.name }))
  ).slice(0, 20);
  const topSkillNodes = toLeaderboard(allSourceVals.filter(s => s.kind === 'skill' || s.kind === 'passive')).slice(0, 20);

  // 9. Enemy HP / Time Slotted vs Player Damage Rollups
  const byAdvLevel = new Map<string, BreakdownFightRow[]>();
  for (const r of advRows) {
    const arr = byAdvLevel.get(r.levelId) ?? [];
    arr.push(r);
    byAdvLevel.set(r.levelId, arr);
  }
  const hpTimeAdventure: HpTimeBudgetGroupRow[] = [...byAdvLevel.entries()]
    .map(([levelId, lRows]) => {
      const sample = lRows[0];
      return buildHpBudgetRow(
        {
          key: levelId,
          label: `${levelId} · ${sample.levelName}`,
          mode: 'adventure',
          worldOrAct: sample.world,
          levelOrder: sample.levelOrder,
          nodeKind: sample.boss ? 'boss' : 'level',
          partyMode: 'solo',
        },
        lRows
      );
    })
    .sort((a, b) => a.levelOrder - b.levelOrder || a.key.localeCompare(b.key));

  const hpTimeAdventureByWorld: HpTimeBudgetGroupRow[] = worlds.map(w => {
    const wRows = advRows.filter(r => r.world === w);
    return buildHpBudgetRow(
      {
        key: `adv-w${w}`,
        label: `Adventure World ${w}`,
        mode: 'adventure',
        worldOrAct: w,
        levelOrder: w,
        nodeKind: 'world',
        partyMode: 'solo',
      },
      wRows
    );
  });

  const bySpireBucket = new Map<string, BreakdownFightRow[]>();
  for (const r of rows.filter(x => x.mode === 'spire')) {
    const act = r.spireAct ?? 1;
    const nk = r.spireNodeKind ?? 'skirmish';
    const pm: 'solo' | 'coop' = r.isCoop ? 'coop' : 'solo';
    const k = `act${act}-${nk}-${pm}`;
    const arr = bySpireBucket.get(k) ?? [];
    arr.push(r);
    bySpireBucket.set(k, arr);
  }
  const kindOrder: Record<string, number> = { skirmish: 1, elite: 2, boss: 3 };
  const hpTimeSpire: HpTimeBudgetGroupRow[] = [...bySpireBucket.entries()]
    .map(([key, sRows]) => {
      const sample = sRows[0];
      const act = sample.spireAct ?? 1;
      const nk = sample.spireNodeKind ?? 'skirmish';
      const pm: 'solo' | 'coop' = sample.isCoop ? 'coop' : 'solo';
      return buildHpBudgetRow(
        {
          key,
          label: `Act ${act} · ${nk.toUpperCase()} (${pm === 'coop' ? '2P Duo' : '1P Solo'})`,
          mode: 'spire',
          worldOrAct: act,
          levelOrder: act * 10 + (kindOrder[nk] ?? 0),
          nodeKind: nk,
          partyMode: pm,
        },
        sRows
      );
    })
    .sort((a, b) => a.levelOrder - b.levelOrder || a.partyMode.localeCompare(b.partyMode));

  return {
    generatedAt: new Date().toISOString(),
    currentEraId: CURRENT_BALANCE_ERA_ID,
    eraScope,
    includeDev,
    inventory: {
      rawEvents: rawEvents.length,
      dedupedFights: dedupedRaw.length,
      ratedFolds,
      excludedBugOrEmpty,
      prodFights,
      devFights,
      uniquePlayers: new Set(rows.map(r => r.playerCode)).size,
      replayedTotal: rows.filter(r => r.attribution.fidelity !== 'telemetry_only').length,
      fidelityCounts,
      earliestIso: tsRows[0] ?? null,
      latestIso: tsRows[tsRows.length - 1] ?? null,
    },
    auditAdventureCurrent,
    auditAdventureAllEras,
    auditSpireCurrent,
    auditSpireAllEras,
    modeSummaries,
    eraSummaries,
    telemetryAttribution,
    replayAttribution: {
      overall: overallReplay,
      byMode: byModeReplay,
      byWorldOrAct: byWorldOrActReplay,
      byFighter: byFighterReplay,
      topSources,
      topPassives,
      topWeapons,
      topEvolutions,
      topSkillNodes,
    },
    hpTimeAdventure,
    hpTimeAdventureByWorld,
    hpTimeSpire,
    coopDuos,
    fights: rows,
  };
};
