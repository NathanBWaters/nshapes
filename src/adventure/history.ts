/**
 * Battle history: one record per fight, kept across sessions and shown at
 * Camp. Pure logic here (what a record holds, damage per minute, the bests);
 * reading and writing the list lives in save.ts.
 */
import { version as APP_VERSION } from '../../package.json';
import type { AttributeName, CharacterName, Weapon } from '@/types';
import type { FunRating, FunTag } from '@/analytics/ratingTypes';
import { migrateSkillNodeIdList, normalizeFighterName } from '@/utils/fighterMigration';
import type {
  AdventureSave,
  FightLogEntry,
  LevelDef,
  ParryRequirement,
  PassiveId,
  RunState,
  RunStatus,
  SynergyCounters,
} from './types';
import { getArmoryWeapon, resolveLegacyWeapon, understudyOf } from './data/armory';
import { UNDERSTUDY_ID } from './data/adventureWeapons';
import { parryCounterMeta } from './data/parry';
import { getCauldronWager } from './data/relief';
import { growthStatBonus, type GrowthState } from './data/weaponGrowth';
import type { WeaponBuilds } from './data/weaponStats';
import { TIME_HEADROOM } from './engine/fight';

/** Compact key combat counters stored on FightReplayData for self-contained debug exports. */
export interface FightMetricsSummary {
  rainbows: number;
  freezes: number;
  lasers: number;
  blasts: number;
  echoes: number;
  holoCards: number;
}

/** Snapshot of a finished fight used to render FightReplay after the RunState is gone (e.g. from Camp -> History). */
export interface FightReplayData {
  appVersion?: string;
  /** Stable fight ID matching PostHog `fight_ended.fight_id` for 1-tap ID sharing & analysis. */
  fightId?: string;
  levelId: string;
  levelName?: string;
  foeName: string;
  foeBaseHp?: number;
  foeMaxHp?: number;
  fighter: CharacterName;
  status: RunStatus;
  endReason: RunState['endReason'];
  sandbox?: boolean;
  attributes?: AttributeName[];
  boardSize?: number;
  startingTimer?: number | null;
  timeLeft?: number | null;
  startingMoves?: number | null;
  movesLeft?: number | null;
  shadingSurge?: boolean;
  cauldronWager?: number;
  tailwindActive?: boolean;
  foeHpScale?: number;
  parryWindupScale?: number;
  parryAttack?: string;
  parryCounter?: string;
  parriesLanded?: number;
  perfectParriesLanded?: number;
  evolutionLabTier?: number;
  bonusDamagePerMatch?: number;
  coinBonusPercent?: number;
  maxHearts: number | null;
  hearts?: number | null;
  totalDamage: number;
  biggestHit?: number;
  overkillDamage?: number;
  coins?: number;
  challengeMet?: boolean;
  elapsedMs: number;
  matches: number;
  mistakes: number;
  weapons: string[];
  weaponBuilds: WeaponBuilds;
  growth?: GrowthState;
  skillNodes: string[];
  passives?: PassiveId[];
  /** Equipped per-weapon evolution IDs active on the held weapons during this fight */
  equippedEvolutions?: Record<string, string>;
  /** Total per-weapon evolutions ignited during this fight */
  evosTriggered?: number;
  /** Per-weapon evolution trigger counts during this fight (non-zero only) */
  weaponEvosTriggered?: Record<string, number>;
  /** Peak simultaneously active per-weapon evolutions during this fight */
  maxSimultaneousEvos?: number;
  /** Peak pre-multiplier additive base damage hit in this fight */
  peakBaseDamage?: number;
  /** Non-zero end-of-fight Synergy Graph counters */
  synergy?: Partial<SynergyCounters>;
  /** Non-zero peak Synergy Graph counters */
  synergyPeak?: Partial<SynergyCounters>;
  /** Compact combat metrics summary */
  fightMetricsSummary?: FightMetricsSummary;
  /** @deprecated Legacy Power snapshot retained read-only for older stored replays */
  power?: number;
  log: FightLogEntry[];
}

/** How a battle ended. `left`: the player retreated or restarted partway through. */
export type BattleOutcome = 'won' | 'survived' | 'lost' | 'practice' | 'left';

export interface BattleRecord {
  /** When it ended (ms since epoch) */
  at: number;
  levelId: string;
  /** Names as they were then: levels and foes can be renamed later */
  levelName: string;
  foe: string;
  fighter: CharacterName;
  outcome: BattleOutcome;
  /** Stars this battle earned (0 for a loss, practice, or leaving) */
  stars: number;
  damage: number;
  /** Damage per minute of fight clock */
  dpm: number;
  biggestHit: number;
  sets: number;
  mistakes: number;
  /** Fight clock in ms: the time the player had the board, not counting effects, pauses or menus */
  durationMs: number;
  /** Coins this battle put in the purse (drops, star rewards and bounties) */
  coins: number;
  evolutions: number;
  /** Ids of the weapons held when it ended */
  weapons: string[];
  /** Equipped per-weapon evolution IDs on held weapons during this fight */
  equippedEvolutions?: Record<string, string>;
  /** Total per-weapon evolutions triggered during this fight (mirrors `evolutions`) */
  evosTriggered?: number;
  /** Peak pre-multiplier additive base damage hit in this fight */
  peakBaseDamage?: number;
  /** @deprecated Legacy Power multiplier; read-compatible with older stored battles, never written on new ones */
  power?: number;
  /** Stable id pairing this record with its single PostHog fight_ended event */
  fightId?: string;
  /** Player enjoyment feedback captured on Results or Camp History */
  funRating?: FunRating;
  funTags?: FunTag[];
  /** Compact fight log & build snapshot for FightReplay (retained for the newest REPLAY_LIMIT fights) */
  replay?: FightReplayData;
}

/** The list keeps this many of the most recent battles. */
export const HISTORY_LIMIT = 500;
/** Full per-move replay logs are kept for this many of the most recent battles to keep storage compact. */
export const REPLAY_LIMIT = 50;

/**
 * Damage dealt per minute of fight clock. The clock stands still while effects
 * play and while the fight is paused, so this measures play, not waiting.
 */
export const damagePerMinute = (run: Pick<RunState, 'totalDamage' | 'elapsedMs'>): number => {
  if (!Number.isFinite(run.totalDamage) || !Number.isFinite(run.elapsedMs)) return 0;
  if (run.totalDamage <= 0 || run.elapsedMs < 0) return 0;
  return Math.round((run.totalDamage / Math.max(run.elapsedMs, 1000)) * 60000);
};

const outcomeOf = (level: LevelDef, run: RunState, left: boolean): BattleOutcome => {
  if (level.rules.sandbox) return 'practice';
  if (left) return 'left';
  if (run.status === 'lost') return 'lost';
  return run.endReason === 'defeated' ? 'won' : 'survived';
};

const heldEquippedEvolutions = (run: RunState): Record<string, string> => {
  const out: Record<string, string> = {};
  const map = run.equippedEvolutions;
  if (!map) return out;
  for (const w of run.weapons) {
    const evoId = map[w.id];
    if (typeof evoId === 'string' && evoId.length > 0) out[w.id] = evoId;
  }
  return out;
};

const roundTenth = (n: number): number => Math.round(n * 10) / 10;

const compactSynergy = (c?: SynergyCounters): Partial<SynergyCounters> | undefined => {
  if (!c) return undefined;
  const out: Partial<SynergyCounters> = {};
  let count = 0;
  for (const [k, v] of Object.entries(c)) {
    if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
      out[k as keyof SynergyCounters] = v;
      count++;
    }
  }
  return count > 0 ? out : undefined;
};

const compactNumberMap = (m?: Readonly<Record<string, number>>): Record<string, number> | undefined => {
  if (!m) return undefined;
  const out: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(m)) {
    if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
      out[k] = v;
      count++;
    }
  }
  return count > 0 ? out : undefined;
};

const serializeParryCounter = (req: ParryRequirement): string => {
  const meta = parryCounterMeta(req, false);
  switch (req.kind) {
    case 'color':
      return `color:${req.color} (${meta.label})`;
    case 'shape':
      return `shape:${req.shape} (${meta.label})`;
    case 'exact_same':
    case 'exact_diff':
      return `${req.kind}:${req.count} (${meta.label})`;
    default:
      return `${req.kind} (${meta.label})`;
  }
};

/** Pack the parts of RunState that FightReplay needs into a JSON-safe snapshot. */
export const fightReplayOf = (run: RunState, opts?: { fightId?: string }): FightReplayData => {
  const equippedEvos = heldEquippedEvolutions(run);
  const peakBaseDamage = run.fightMetrics?.maxBaseDamage ?? 0;
  const evosTriggered = run.evolutionsTriggered ?? 0;
  const foeBaseHp = run.level.foes.reduce((sum, f) => sum + f.hp, 0);
  const startingTimer =
    run.timeCap !== null
      ? Math.max(0, roundTenth(run.timeCap - TIME_HEADROOM))
      : (run.level.rules.timer ?? null);
  const timeLeft = run.timeLeft !== null ? roundTenth(run.timeLeft) : null;
  const baseMoves = run.level.rules.moves !== undefined ? run.level.rules.moves : null;
  const startingMoves =
    baseMoves !== null && startingTimer === null && run.relief?.timerScale && run.relief.timerScale !== 1
      ? Math.max(3, Math.round(baseMoves * run.relief.timerScale))
      : baseMoves;
  const synergy = compactSynergy(run.synergy);
  const synergyPeak = compactSynergy(run.synergyPeak);
  const weaponEvosTriggered = compactNumberMap(run.fightMetrics?.weaponEvos);
  const maxSimultaneousEvos = run.fightMetrics?.maxSimultaneousEvos ?? 0;
  const m = run.fightMetrics;
  const fightMetricsSummary: FightMetricsSummary | undefined = m
    ? {
        rainbows: m.rainbows,
        freezes: m.freezes,
        lasers: m.lasers,
        blasts: m.blasts,
        echoes: m.echoes,
        holoCards: m.holoCards,
      }
    : undefined;
  return {
    appVersion: APP_VERSION,
    ...(opts?.fightId ? { fightId: opts.fightId } : {}),
    levelId: run.level.id,
    levelName: run.level.name,
    foeName: run.foeName,
    foeBaseHp,
    foeMaxHp: run.foeMaxHp,
    fighter: run.fighter,
    status: run.status,
    endReason: run.endReason,
    ...(run.level.rules.sandbox ? { sandbox: true } : {}),
    attributes: [...run.attributes],
    boardSize: Math.max(run.fightMetrics?.maxBoardSize ?? 0, run.board.length),
    startingTimer,
    timeLeft,
    startingMoves,
    movesLeft: run.movesLeft,
    shadingSurge: Boolean(run.level.rules.shadingSurge),
    cauldronWager: run.cauldronWager ?? run.relief?.cauldronWager ?? 0,
    tailwindActive: Boolean(run.tailwindActive ?? run.relief?.tailwindActive),
    foeHpScale: run.relief?.foeHpScale ?? 1,
    parryWindupScale: run.relief?.parryWindupScale ?? 1,
    ...(run.parry
      ? {
          parryAttack: run.parry.spec.attackName,
          parryCounter: serializeParryCounter(run.parry.spec.counter),
        }
      : {}),
    parriesLanded: run.parriesLanded ?? 0,
    perfectParriesLanded: run.perfectParriesLanded ?? 0,
    evolutionLabTier: run.evolutionLabTier ?? 0,
    bonusDamagePerMatch: run.bonusDamagePerMatch ?? 0,
    coinBonusPercent: run.coinBonusPercent ?? 0,
    maxHearts: run.maxHearts,
    hearts: run.hearts,
    totalDamage: run.totalDamage,
    biggestHit: run.biggestHit,
    overkillDamage: run.overkillDamage,
    coins: run.coins,
    challengeMet: run.challengeMet,
    elapsedMs: run.elapsedMs,
    matches: run.matches,
    mistakes: run.mistakes,
    weapons: run.weapons.map(w => w.id),
    weaponBuilds: run.weaponBuilds,
    ...(Object.keys(run.growth ?? {}).length > 0 ? { growth: run.growth } : {}),
    skillNodes: run.skillNodes,
    ...(run.passives.length > 0 ? { passives: run.passives } : {}),
    ...(Object.keys(equippedEvos).length > 0 ? { equippedEvolutions: equippedEvos } : {}),
    ...(evosTriggered > 0 ? { evosTriggered } : {}),
    ...(weaponEvosTriggered ? { weaponEvosTriggered } : {}),
    ...(maxSimultaneousEvos > 0 ? { maxSimultaneousEvos } : {}),
    ...(peakBaseDamage > 0 ? { peakBaseDamage } : {}),
    ...(synergy ? { synergy } : {}),
    ...(synergyPeak ? { synergyPeak } : {}),
    ...(fightMetricsSummary ? { fightMetricsSummary } : {}),
    log: run.log,
  };
};

export interface FightDebugWeaponDetail {
  id: string;
  name: string;
  level: number;
  tuning: Record<string, number>;
}

export interface FightDebugJson {
  appVersion: string;
  fightId?: string;
  level: string;
  levelName?: string;
  foe: string;
  fighter: CharacterName;
  status: RunStatus;
  endReason: RunState['endReason'];
  weapons: string[];
  weaponDetails: FightDebugWeaponDetail[];
  passives: PassiveId[];
  skillNodes: string[];
  equippedEvolutions: Record<string, string>;
  evosTriggered: number;
  weaponEvosTriggered: Record<string, number>;
  maxSimultaneousEvos: number;
  peakBaseDamage: number;
  totalDamage: number;
  difficulty: {
    cauldronWager: number;
    wagerLabel: string;
    tailwindActive: boolean;
    foeHpScale: number;
    parryWindupScale: number;
    foeBaseHp: number | null;
    foeMaxHp: number | null;
    attributes: AttributeName[];
    boardSize: number | null;
    timer: number | null;
    timeLeft: number | null;
    moves: number | null;
    movesLeft: number | null;
    shadingSurge: boolean;
    parry: { attack: string | null; counter: string | null } | null;
  };
  workshop: {
    evolutionLabTier: number;
    bonusDamagePerMatch: number;
    coinBonusPercent: number;
    upgrades?: Record<string, number>;
  };
  synergy: Partial<SynergyCounters>;
  synergyPeak: Partial<SynergyCounters>;
  growth?: GrowthState;
  summary: {
    elapsedMs: number;
    dpm: number;
    matches: number;
    mistakes: number;
    biggestHit: number;
    overkillDamage: number;
    coins: number;
    hearts: number | null;
    maxHearts: number | null;
    challengeMet: boolean | null;
    parries: number;
    perfectParries: number;
    metrics: FightMetricsSummary | null;
  };
  log: FightLogEntry[];
}

/**
 * Build a self-contained debug JSON payload from a fight replay snapshot, held weapons,
 * and optional save data (used by FightReplay's "Copy log as JSON" button).
 */
export const buildFightDebugJson = (
  data: FightReplayData,
  heldWeapons: readonly Weapon[],
  save?: Pick<AdventureSave, 'upgrades' | 'stars' | 'coins'>
): FightDebugJson => {
  const cauldronWager = data.cauldronWager ?? 0;
  const wagerDef = getCauldronWager(cauldronWager);
  const weaponDetails: FightDebugWeaponDetail[] = heldWeapons.map(w => {
    const build = data.weaponBuilds?.[w.id];
    return {
      id: w.id,
      name: w.name,
      level: build?.level ?? w.level ?? 1,
      tuning: compactNumberMap(build?.tuning) ?? {},
    };
  });
  const parry =
    data.parryAttack || data.parryCounter
      ? { attack: data.parryAttack ?? null, counter: data.parryCounter ?? null }
      : null;
  const upgrades = save ? (compactNumberMap(save.upgrades) ?? {}) : undefined;
  const lastEntry = data.log[data.log.length - 1];
  const inferredMaxHp = data.foeMaxHp ?? lastEntry?.foeMaxHp ?? data.log[0]?.foeMaxHp ?? null;
  const inferredBiggestHit =
    data.biggestHit ?? data.log.reduce((best, e) => Math.max(best, e.damage), 0);
  const inferredCoins = data.coins ?? data.log.reduce((sum, e) => sum + e.coins, 0);
  const inferredHearts = data.hearts !== undefined ? data.hearts : (lastEntry?.hearts ?? null);
  const hasGrowth = Boolean(data.growth && Object.keys(data.growth).length > 0);

  return {
    appVersion: data.appVersion ?? APP_VERSION,
    ...(data.fightId ? { fightId: data.fightId } : {}),
    level: data.levelId,
    ...(data.levelName !== undefined ? { levelName: data.levelName } : {}),
    foe: data.foeName,
    fighter: data.fighter,
    status: data.status,
    endReason: data.endReason,
    weapons: heldWeapons.map(w => w.name),
    weaponDetails,
    passives: data.passives ?? [],
    skillNodes: data.skillNodes,
    equippedEvolutions: data.equippedEvolutions ?? {},
    evosTriggered: data.evosTriggered ?? 0,
    weaponEvosTriggered: data.weaponEvosTriggered ?? {},
    maxSimultaneousEvos: data.maxSimultaneousEvos ?? 0,
    peakBaseDamage: data.peakBaseDamage ?? 0,
    totalDamage: data.totalDamage,
    difficulty: {
      cauldronWager,
      wagerLabel: wagerDef.label,
      tailwindActive: Boolean(data.tailwindActive),
      foeHpScale: data.foeHpScale ?? 1,
      parryWindupScale: data.parryWindupScale ?? 1,
      foeBaseHp: data.foeBaseHp ?? null,
      foeMaxHp: inferredMaxHp,
      attributes: data.attributes ?? [],
      boardSize: data.boardSize ?? null,
      timer: data.startingTimer ?? null,
      timeLeft: data.timeLeft ?? null,
      moves: data.startingMoves ?? null,
      movesLeft: data.movesLeft ?? null,
      shadingSurge: Boolean(data.shadingSurge),
      parry,
    },
    workshop: {
      evolutionLabTier: data.evolutionLabTier ?? save?.upgrades?.evolution_lab ?? 0,
      bonusDamagePerMatch: data.bonusDamagePerMatch ?? 0,
      coinBonusPercent: data.coinBonusPercent ?? 0,
      ...(upgrades !== undefined ? { upgrades } : {}),
    },
    synergy: data.synergy ?? {},
    synergyPeak: data.synergyPeak ?? {},
    ...(hasGrowth ? { growth: data.growth } : {}),
    summary: {
      elapsedMs: data.elapsedMs,
      dpm: damagePerMinute({ totalDamage: data.totalDamage, elapsedMs: data.elapsedMs }),
      matches: data.matches,
      mistakes: data.mistakes,
      biggestHit: inferredBiggestHit,
      overkillDamage: data.overkillDamage ?? 0,
      coins: inferredCoins,
      hearts: inferredHearts,
      maxHearts: data.maxHearts,
      challengeMet: data.challengeMet ?? null,
      parries: data.parriesLanded ?? 0,
      perfectParries: data.perfectParriesLanded ?? 0,
      metrics: data.fightMetricsSummary ?? null,
    },
    log: data.log,
  };
};

/** Reconstruct held Weapon objects from saved ids, Workshop builds, and in-fight growth. */
export const buildReplayWeapons = (
  ids: readonly string[],
  builds?: WeaponBuilds,
  growth?: GrowthState
): Weapon[] => {
  const seen = new Set<string>();
  const out: Weapon[] = [];
  for (let i = 0; i < ids.length; i++) {
    const resolved = getArmoryWeapon(ids[i]) ? { id: ids[i], tier: 0 } : resolveLegacyWeapon(ids[i]);
    if (!resolved || seen.has(resolved.id)) continue;
    seen.add(resolved.id);
    const grown = growth ? growthStatBonus(growth, resolved.id) : undefined;
    const effectiveBuilds = builds ?? (resolved.tier > 0 ? { [resolved.id]: { level: resolved.tier + 1, tuning: {} } } : undefined);
    const w = getArmoryWeapon(resolved.id, effectiveBuilds, grown);
    if (!w) continue;
    const leftId = out.length > 0 ? out[out.length - 1].id : undefined;
    out.push(resolved.id === UNDERSTUDY_ID ? understudyOf(w, leftId, effectiveBuilds) : w);
  }
  return out;
};

export const battleRecord = (
  level: LevelDef,
  run: RunState,
  o: { at: number; stars?: number; coins?: number; left?: boolean; fightId?: string }
): BattleRecord => {
  const equippedEvos = heldEquippedEvolutions(run);
  const peakBaseDamage = run.fightMetrics?.maxBaseDamage ?? 0;
  const evosTriggered = run.evolutionsTriggered ?? 0;
  return {
    at: o.at,
    levelId: level.id,
    levelName: level.name,
    foe: run.foeName,
    fighter: run.fighter,
    outcome: outcomeOf(level, run, !!o.left),
    stars: o.stars ?? 0,
    damage: run.totalDamage,
    dpm: damagePerMinute(run),
    biggestHit: run.biggestHit,
    sets: run.matches,
    mistakes: run.mistakes,
    durationMs: run.elapsedMs,
    coins: o.coins ?? 0,
    evolutions: evosTriggered,
    evosTriggered,
    peakBaseDamage,
    weapons: run.weapons.map(w => w.id),
    ...(Object.keys(equippedEvos).length > 0 ? { equippedEvolutions: equippedEvos } : {}),
    ...(o.fightId ? { fightId: o.fightId } : {}),
    ...(run.log.length > 1 ? { replay: fightReplayOf(run, { fightId: o.fightId }) } : {}),
  };
};

/** Strip full replay logs from battles older than the newest `keep` replays so storage stays small. */
export const trimReplays = (records: readonly BattleRecord[], keep = REPLAY_LIMIT): BattleRecord[] => {
  let kept = 0;
  const out = new Array<BattleRecord>(records.length);
  for (let i = records.length - 1; i >= 0; i--) {
    const b = records[i];
    if (b.replay) {
      if (kept < keep) {
        kept++;
        out[i] = b;
      } else {
        const { replay: _drop, ...rest } = b;
        out[i] = rest;
      }
    } else {
      out[i] = b;
    }
  }
  return out;
};

/** A fight the player walked away from before making a move is not a battle. */
export const wasFought = (run: Pick<RunState, 'matches' | 'mistakes'>): boolean => run.matches + run.mistakes > 0;

/** Newest last. Drops the oldest once the list is full, and caps stored replays at REPLAY_LIMIT. */
export const withBattle = (history: readonly BattleRecord[], record: BattleRecord): BattleRecord[] =>
  trimReplays([...history, record].slice(-HISTORY_LIMIT), REPLAY_LIMIT);

/** Updates fun rating & optional reason tags on a stored battle record. */
export const withBattleFeedback = (
  history: readonly BattleRecord[],
  match: { fightId?: string; at: number; levelId: string },
  feedback: { funRating: FunRating | null; funTags: FunTag[] }
): BattleRecord[] => {
  let changed = false;
  const next = history.map(b => {
    const matched = match.fightId && b.fightId ? b.fightId === match.fightId : b.at === match.at && b.levelId === match.levelId;
    if (!matched) return b;
    changed = true;
    const { funRating: _r, funTags: _t, ...rest } = b;
    return {
      ...rest,
      ...(feedback.funRating ? { funRating: feedback.funRating } : {}),
      ...(feedback.funRating && feedback.funTags.length > 0 ? { funTags: feedback.funTags } : {}),
    };
  });
  return changed ? next : [...history];
};

const safeNonNeg = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0;

/** The best damage per minute on this level so far, or null if it has not been fought. */
export const bestDpmOn = (history: readonly BattleRecord[], levelId: string): number | null => {
  const scores = history.filter(b => b.levelId === levelId && b.outcome !== 'left').map(b => safeNonNeg(b.dpm));
  return scores.length > 0 ? Math.max(...scores) : null;
};

export interface HistorySummary {
  battles: number;
  /** Battles that knocked out the foe */
  wins: number;
  bestDpm: number;
  biggestHit: number;
  totalDamage: number;
}

export const summarize = (history: readonly BattleRecord[]): HistorySummary => ({
  battles: history.length,
  wins: history.filter(b => b.outcome === 'won').length,
  bestDpm: history.reduce((best, b) => (b.outcome === 'left' ? best : Math.max(best, safeNonNeg(b.dpm))), 0),
  biggestHit: history.reduce((best, b) => Math.max(best, safeNonNeg(b.biggestHit)), 0),
  totalDamage: history.reduce((sum, b) => sum + safeNonNeg(b.damage), 0),
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

/** "Today 14:05", "Yesterday 09:30", "12 Nov" (with the year once it is not this one). */
export const formatWhen = (at: number, now: number): string => {
  if (!Number.isFinite(at) || !Number.isFinite(now)) return '—';
  const d = new Date(at);
  const today = new Date(now);
  if (Number.isNaN(d.getTime()) || Number.isNaN(today.getTime())) return '—';
  const dayOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dDay = dayOf(d);
  const tDay = dayOf(today);
  if (!Number.isFinite(dDay) || !Number.isFinite(tDay)) return '—';
  const days = Math.round((tDay - dDay) / 86_400_000);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  const date = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === today.getFullYear() ? date : `${date} ${d.getFullYear()}`;
};

/** "1:05" */
export const formatDuration = (ms: number): string => {
  const s = Number.isFinite(ms) ? Math.max(0, Math.round(ms / 1000)) : 0;
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
};

const VALID_OUTCOMES: ReadonlySet<string> = new Set<BattleOutcome>(['won', 'survived', 'lost', 'practice', 'left']);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const isFightLogEntryLike = (v: unknown): boolean =>
  isObj(v) && typeof v.t === 'number' && Number.isFinite(v.t) && typeof v.kind === 'string' && typeof v.damage === 'number' && Number.isFinite(v.damage) && Array.isArray(v.lines);

const isFightReplayShell = (v: unknown): v is FightReplayData => {
  if (!isObj(v)) return false;
  return (
    typeof v.levelId === 'string' && typeof v.foeName === 'string' && typeof v.fighter === 'string' &&
    typeof v.totalDamage === 'number' && Number.isFinite(v.totalDamage) &&
    typeof v.elapsedMs === 'number' && Number.isFinite(v.elapsedMs) &&
    typeof v.matches === 'number' && Number.isFinite(v.matches) &&
    typeof v.mistakes === 'number' && Number.isFinite(v.mistakes) &&
    Array.isArray(v.weapons) && v.weapons.every(w => typeof w === 'string') &&
    isObj(v.weaponBuilds) && Array.isArray(v.skillNodes) &&
    Array.isArray(v.log) && v.log.every(isFightLogEntryLike)
  );
};

export const isFightReplayData = (v: unknown): v is FightReplayData => {
  if (!isFightReplayShell(v)) return false;
  return (
    v.totalDamage >= 0 &&
    v.elapsedMs >= 0 &&
    v.matches >= 0 &&
    v.mistakes >= 0 &&
    v.skillNodes.every(s => typeof s === 'string')
  );
};

const REPLAY_OPTIONAL_NONNEG_FIELDS = [
  'foeBaseHp',
  'foeMaxHp',
  'boardSize',
  'cauldronWager',
  'foeHpScale',
  'parryWindupScale',
  'parriesLanded',
  'perfectParriesLanded',
  'evolutionLabTier',
  'bonusDamagePerMatch',
  'coinBonusPercent',
  'biggestHit',
  'overkillDamage',
  'coins',
  'evosTriggered',
  'maxSimultaneousEvos',
  'peakBaseDamage',
  'power',
] as const;

const REPLAY_NULLABLE_NONNEG_FIELDS = [
  'startingTimer',
  'timeLeft',
  'startingMoves',
  'movesLeft',
  'hearts',
] as const;

const sanitizeFightReplayData = (replay: FightReplayData): FightReplayData => {
  const out: Record<string, unknown> = {
    ...replay,
    fighter: normalizeFighterName(replay.fighter) as CharacterName,
    maxHearts: replay.maxHearts === null ? null : Math.floor(safeNonNeg(replay.maxHearts)),
    totalDamage: safeNonNeg(replay.totalDamage),
    elapsedMs: safeNonNeg(replay.elapsedMs),
    matches: Math.floor(safeNonNeg(replay.matches)),
    mistakes: Math.floor(safeNonNeg(replay.mistakes)),
    skillNodes: migrateSkillNodeIdList(
      replay.skillNodes.filter((s): s is string => typeof s === 'string')
    ),
  };
  for (const key of REPLAY_OPTIONAL_NONNEG_FIELDS) {
    if (!(key in out) || out[key] === undefined) continue;
    const val = out[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = Math.max(0, val);
    } else {
      delete out[key];
    }
  }
  for (const key of REPLAY_NULLABLE_NONNEG_FIELDS) {
    if (!(key in out) || out[key] === undefined || out[key] === null) continue;
    const val = out[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = Math.max(0, val);
    } else {
      out[key] = null;
    }
  }
  if ('fightId' in out && (typeof out.fightId !== 'string' || !out.fightId.trim())) {
    delete out.fightId;
  }
  return out as unknown as FightReplayData;
};

const isCoreRecord = (v: unknown): v is BattleRecord => {
  if (!isObj(v)) return false;
  return (
    typeof v.at === 'number' && Number.isFinite(v.at) &&
    typeof v.levelId === 'string' && typeof v.levelName === 'string' &&
    typeof v.fighter === 'string' &&
    typeof v.outcome === 'string' && VALID_OUTCOMES.has(v.outcome) &&
    typeof v.damage === 'number' && Number.isFinite(v.damage) &&
    typeof v.dpm === 'number' && Number.isFinite(v.dpm) &&
    typeof v.durationMs === 'number' && Number.isFinite(v.durationMs) &&
    Array.isArray(v.weapons)
  );
};

/** A stored value that has the shape of a record (older or damaged entries are dropped on load). */
export const isBattleRecord = (v: unknown): v is BattleRecord =>
  isCoreRecord(v) && (v.replay === undefined || isFightReplayData(v.replay));

const sanitizeStringMap = (raw: unknown): Record<string, string> | undefined => {
  if (!isObj(raw)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, val] of Object.entries(raw)) {
    if (typeof k === 'string' && k.length > 0 && typeof val === 'string' && val.length > 0) {
      out[k] = val;
      count++;
    }
  }
  return count > 0 ? out : undefined;
};

/** Validate a stored record, stripping any corrupted `replay` snapshot without losing the summary entry. */
export const sanitizeBattleRecord = (v: unknown): BattleRecord | null => {
  if (!isCoreRecord(v)) return null;
  const rec = v as BattleRecord;
  let clean: BattleRecord = {
    ...rec,
    foe: typeof rec.foe === 'string' ? rec.foe : '',
    fighter: normalizeFighterName(rec.fighter) as CharacterName,
    stars: Math.min(3, Math.floor(safeNonNeg(rec.stars))),
    damage: safeNonNeg(rec.damage),
    dpm: safeNonNeg(rec.dpm),
    biggestHit: safeNonNeg(rec.biggestHit),
    sets: Math.floor(safeNonNeg(rec.sets)),
    mistakes: Math.floor(safeNonNeg(rec.mistakes)),
    durationMs: safeNonNeg(rec.durationMs),
    coins: Math.floor(safeNonNeg(rec.coins)),
    evolutions: Math.floor(safeNonNeg(rec.evolutions)),
    weapons: rec.weapons.filter((w): w is string => typeof w === 'string' && w.length > 0),
  };
  if (rec.replay !== undefined) {
    if (!isFightReplayShell(rec.replay)) {
      const { replay: _drop, ...rest } = clean;
      clean = rest;
    } else {
      const sanitizedReplay = sanitizeFightReplayData(rec.replay);
      if (isFightReplayData(sanitizedReplay)) {
        clean = { ...clean, replay: sanitizedReplay };
      } else {
        const { replay: _drop, ...rest } = clean;
        clean = rest;
      }
    }
  }
  const raw = clean as unknown as Record<string, unknown>;
  if (raw.funRating !== undefined && raw.funRating !== 'up' && raw.funRating !== 'down') {
    const { funRating: _dropFun, ...rest } = clean;
    clean = rest;
  }
  if (raw.funTags !== undefined && (!Array.isArray(raw.funTags) || !raw.funTags.every(t => typeof t === 'string'))) {
    const { funTags: _dropTags, ...rest } = clean;
    clean = rest;
  }
  if (raw.fightId !== undefined && typeof raw.fightId !== 'string') {
    const { fightId: _dropId, ...rest } = clean;
    clean = rest;
  }
  if (raw.equippedEvolutions !== undefined) {
    const cleanedEvos = sanitizeStringMap(raw.equippedEvolutions);
    const { equippedEvolutions: _dropEvos, ...rest } = clean;
    clean = cleanedEvos ? { ...rest, equippedEvolutions: cleanedEvos } : rest;
  }
  if (raw.evosTriggered !== undefined) {
    if (typeof raw.evosTriggered === 'number' && Number.isFinite(raw.evosTriggered)) {
      clean = { ...clean, evosTriggered: Math.floor(safeNonNeg(raw.evosTriggered)) };
    } else {
      const { evosTriggered: _dropCount, ...rest } = clean;
      clean = rest;
    }
  }
  if (raw.peakBaseDamage !== undefined) {
    if (typeof raw.peakBaseDamage === 'number' && Number.isFinite(raw.peakBaseDamage)) {
      clean = { ...clean, peakBaseDamage: safeNonNeg(raw.peakBaseDamage) };
    } else {
      const { peakBaseDamage: _dropBase, ...rest } = clean;
      clean = rest;
    }
  }
  return clean;
};
