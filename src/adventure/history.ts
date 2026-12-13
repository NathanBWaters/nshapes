/** Battle history: pure fight records, DPM, summaries, replay snapshots, and sanitizers. */
import { version as APP_VERSION } from '../../package.json';
import type { AttributeName, CharacterName, Weapon } from '@/types';
import type { FunRating, FunTag } from '@/analytics/ratingTypes';
import { normalizeFighterName } from '@/utils/fighterMigration';
import type { AdventureSave, FightLogEntry, LevelDef, ParryRequirement, PassiveId, RunState, RunStatus, SynergyCounters } from './types';
import { getArmoryWeapon, resolveLegacyWeapon, understudyOf } from './data/armory';
import { UNDERSTUDY_ID } from './data/adventureWeapons';
import { parryCounterMeta } from './data/parry';
import { getCauldronWager } from './data/relief';
import { growthStatBonus, type GrowthState } from './data/weaponGrowth';
import type { WeaponBuilds } from './data/weaponStats';
import { TIME_HEADROOM } from './engine/fight';

export interface FightMetricsSummary { rainbows: number; freezes: number; lasers: number; blasts: number; echoes: number; holoCards: number; }
export interface FightReplayData {
  appVersion?: string; fightId?: string; levelId: string; levelName?: string; foeName: string;
  foeBaseHp?: number; foeMaxHp?: number; fighter: CharacterName; status: RunStatus; endReason: RunState['endReason'];
  sandbox?: boolean; attributes?: AttributeName[]; boardSize?: number;
  startingTimer?: number | null; timeLeft?: number | null; startingMoves?: number | null; movesLeft?: number | null;
  shadingSurge?: boolean; cauldronWager?: number; tailwindActive?: boolean; foeHpScale?: number; parryWindupScale?: number;
  parryAttack?: string; parryCounter?: string; parriesLanded?: number; perfectParriesLanded?: number;
  evolutionLabTier?: number; bonusDamagePerMatch?: number; coinBonusPercent?: number;
  maxHearts: number | null; hearts?: number | null; totalDamage: number; biggestHit?: number; overkillDamage?: number;
  coins?: number; challengeMet?: boolean; elapsedMs: number; matches: number; mistakes: number;
  weapons: string[]; weaponBuilds: WeaponBuilds; growth?: GrowthState; passives?: PassiveId[];
  equippedEvolutions?: Record<string, string>; evosTriggered?: number; weaponEvosTriggered?: Record<string, number>;
  maxSimultaneousEvos?: number; peakBaseDamage?: number; synergy?: Partial<SynergyCounters>;
  synergyPeak?: Partial<SynergyCounters>; fightMetricsSummary?: FightMetricsSummary; power?: number; log: FightLogEntry[];
}
export type BattleOutcome = 'won' | 'survived' | 'lost' | 'practice' | 'left';
export interface BattleRecord {
  at: number; levelId: string; levelName: string; foe: string; fighter: CharacterName; outcome: BattleOutcome;
  stars: number; damage: number; dpm: number; biggestHit: number; sets: number; mistakes: number;
  durationMs: number; coins: number; evolutions: number; weapons: string[]; equippedEvolutions?: Record<string, string>;
  evosTriggered?: number; peakBaseDamage?: number; power?: number; fightId?: string;
  funRating?: FunRating; funTags?: FunTag[]; replay?: FightReplayData;
}
export interface FightDebugWeaponDetail { id: string; name: string; level: number; tuning: Record<string, number>; }
export interface FightDebugJson {
  appVersion: string; fightId?: string; level: string; levelName?: string; foe: string; fighter: CharacterName;
  status: RunStatus; endReason: RunState['endReason']; weapons: string[]; weaponDetails: FightDebugWeaponDetail[];
  passives: PassiveId[]; equippedEvolutions: Record<string, string>; evosTriggered: number;
  weaponEvosTriggered: Record<string, number>; maxSimultaneousEvos: number; peakBaseDamage: number; totalDamage: number;
  difficulty: {
    cauldronWager: number; wagerLabel: string; tailwindActive: boolean; foeHpScale: number; parryWindupScale: number;
    foeBaseHp: number | null; foeMaxHp: number | null; attributes: AttributeName[]; boardSize: number | null;
    timer: number | null; timeLeft: number | null; moves: number | null; movesLeft: number | null;
    shadingSurge: boolean; parry: { attack: string | null; counter: string | null } | null;
  };
  workshop: { evolutionLabTier: number; bonusDamagePerMatch: number; coinBonusPercent: number; upgrades?: Record<string, number>; };
  synergy: Partial<SynergyCounters>; synergyPeak: Partial<SynergyCounters>; growth?: GrowthState;
  summary: {
    elapsedMs: number; dpm: number; matches: number; mistakes: number; biggestHit: number; overkillDamage: number;
    coins: number; hearts: number | null; maxHearts: number | null; challengeMet: boolean | null;
    parries: number; perfectParries: number; metrics: FightMetricsSummary | null;
  };
  log: FightLogEntry[];
}
export interface HistorySummary { battles: number; wins: number; bestDpm: number; biggestHit: number; totalDamage: number; }

export const HISTORY_LIMIT = 500;
export const REPLAY_LIMIT = 50;

export const damagePerMinute = (run: Pick<RunState, 'totalDamage' | 'elapsedMs'>): number =>
  !Number.isFinite(run.totalDamage) || !Number.isFinite(run.elapsedMs) || run.totalDamage <= 0 || run.elapsedMs < 0
    ? 0 : Math.round((run.totalDamage / Math.max(run.elapsedMs, 1000)) * 60000);

const outcomeOf = (level: LevelDef, run: RunState, left: boolean): BattleOutcome =>
  level.rules.sandbox ? 'practice' : left ? 'left' : run.status === 'lost' ? 'lost' : run.endReason === 'defeated' ? 'won' : 'survived';

const heldEquippedEvolutions = (run: RunState): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const w of run.weapons) {
    const evoId = run.equippedEvolutions?.[w.id];
    if (typeof evoId === 'string' && evoId) out[w.id] = evoId;
  }
  return out;
};

const roundTenth = (n: number): number => Math.round(n * 10) / 10;
const compactNonZero = <T extends Record<string, number>>(m?: Readonly<Partial<T>>): Partial<T> | undefined => {
  if (!m) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(m)) if (typeof v === 'number' && Number.isFinite(v) && v !== 0) out[k] = v;
  return Object.keys(out).length > 0 ? (out as Partial<T>) : undefined;
};

const serializeParryCounter = (req: ParryRequirement): string => {
  const { label } = parryCounterMeta(req, false);
  if (req.kind === 'color') return `color:${req.color} (${label})`;
  if (req.kind === 'shape') return `shape:${req.shape} (${label})`;
  if (req.kind === 'exact_same' || req.kind === 'exact_diff') return `${req.kind}:${req.count} (${label})`;
  return `${req.kind} (${label})`;
};

export const fightReplayOf = (run: RunState, opts?: { fightId?: string }): FightReplayData => {
  const equippedEvos = heldEquippedEvolutions(run);
  const peakBaseDamage = run.fightMetrics?.maxBaseDamage ?? 0;
  const evosTriggered = run.evolutionsTriggered ?? 0;
  const startingTimer = run.timeCap !== null ? Math.max(0, roundTenth(run.timeCap - TIME_HEADROOM)) : (run.level.rules.timer ?? null);
  const baseMoves = run.level.rules.moves ?? null;
  const startingMoves = baseMoves !== null && startingTimer === null && run.relief?.timerScale && run.relief.timerScale !== 1
    ? Math.max(3, Math.round(baseMoves * run.relief.timerScale)) : baseMoves;
  const synergy = compactNonZero<SynergyCounters>(run.synergy);
  const synergyPeak = compactNonZero<SynergyCounters>(run.synergyPeak);
  const weaponEvosTriggered = compactNonZero(run.fightMetrics?.weaponEvos) as Record<string, number> | undefined;
  const maxSimultaneousEvos = run.fightMetrics?.maxSimultaneousEvos ?? 0;
  const m = run.fightMetrics;
  const fightMetricsSummary = m ? { rainbows: m.rainbows, freezes: m.freezes, lasers: m.lasers, blasts: m.blasts, echoes: m.echoes, holoCards: m.holoCards } : undefined;
  return {
    appVersion: APP_VERSION, ...(opts?.fightId ? { fightId: opts.fightId } : {}),
    levelId: run.level.id, levelName: run.level.name, foeName: run.foeName,
    foeBaseHp: run.level.foes.reduce((s, f) => s + f.hp, 0), foeMaxHp: run.foeMaxHp,
    fighter: run.fighter, status: run.status, endReason: run.endReason,
    ...(run.level.rules.sandbox ? { sandbox: true } : {}),
    attributes: [...run.attributes], boardSize: Math.max(m?.maxBoardSize ?? 0, run.board.length),
    startingTimer, timeLeft: run.timeLeft !== null ? roundTenth(run.timeLeft) : null, startingMoves, movesLeft: run.movesLeft,
    shadingSurge: Boolean(run.level.rules.shadingSurge), cauldronWager: run.cauldronWager ?? run.relief?.cauldronWager ?? 0,
    tailwindActive: Boolean(run.tailwindActive ?? run.relief?.tailwindActive),
    foeHpScale: run.relief?.foeHpScale ?? 1, parryWindupScale: run.relief?.parryWindupScale ?? 1,
    ...(run.parry ? { parryAttack: run.parry.spec.attackName, parryCounter: serializeParryCounter(run.parry.spec.counter) } : {}),
    parriesLanded: run.parriesLanded ?? 0, perfectParriesLanded: run.perfectParriesLanded ?? 0,
    evolutionLabTier: run.evolutionLabTier ?? 0, bonusDamagePerMatch: run.bonusDamagePerMatch ?? 0,
    coinBonusPercent: run.coinBonusPercent ?? 0, maxHearts: run.maxHearts, hearts: run.hearts,
    totalDamage: run.totalDamage, biggestHit: run.biggestHit, overkillDamage: run.overkillDamage,
    coins: run.coins, challengeMet: run.challengeMet, elapsedMs: run.elapsedMs, matches: run.matches, mistakes: run.mistakes,
    weapons: run.weapons.map(w => w.id), weaponBuilds: run.weaponBuilds,
    ...(Object.keys(run.growth ?? {}).length > 0 ? { growth: run.growth } : {}),
    ...(run.passives.length > 0 ? { passives: run.passives } : {}),
    ...(Object.keys(equippedEvos).length > 0 ? { equippedEvolutions: equippedEvos } : {}),
    ...(evosTriggered > 0 ? { evosTriggered } : {}), ...(weaponEvosTriggered ? { weaponEvosTriggered } : {}),
    ...(maxSimultaneousEvos > 0 ? { maxSimultaneousEvos } : {}), ...(peakBaseDamage > 0 ? { peakBaseDamage } : {}),
    ...(synergy ? { synergy } : {}), ...(synergyPeak ? { synergyPeak } : {}),
    ...(fightMetricsSummary ? { fightMetricsSummary } : {}), log: run.log,
  };
};

export const buildFightDebugJson = (
  data: FightReplayData, heldWeapons: readonly Weapon[], save?: Pick<AdventureSave, 'upgrades' | 'stars' | 'coins'>
): FightDebugJson => {
  const cauldronWager = data.cauldronWager ?? 0;
  const lastEntry = data.log[data.log.length - 1];
  const upgrades = save ? ((compactNonZero(save.upgrades) as Record<string, number> | undefined) ?? {}) : undefined;
  return {
    appVersion: data.appVersion ?? APP_VERSION, ...(data.fightId ? { fightId: data.fightId } : {}),
    level: data.levelId, ...(data.levelName !== undefined ? { levelName: data.levelName } : {}),
    foe: data.foeName, fighter: data.fighter, status: data.status, endReason: data.endReason,
    weapons: heldWeapons.map(w => w.name),
    weaponDetails: heldWeapons.map(w => {
      const build = data.weaponBuilds?.[w.id];
      return { id: w.id, name: w.name, level: build?.level ?? w.level ?? 1, tuning: (compactNonZero(build?.tuning) as Record<string, number> | undefined) ?? {} };
    }),
    passives: data.passives ?? [], equippedEvolutions: data.equippedEvolutions ?? {},
    evosTriggered: data.evosTriggered ?? 0, weaponEvosTriggered: data.weaponEvosTriggered ?? {},
    maxSimultaneousEvos: data.maxSimultaneousEvos ?? 0, peakBaseDamage: data.peakBaseDamage ?? 0, totalDamage: data.totalDamage,
    difficulty: {
      cauldronWager, wagerLabel: getCauldronWager(cauldronWager).label, tailwindActive: Boolean(data.tailwindActive),
      foeHpScale: data.foeHpScale ?? 1, parryWindupScale: data.parryWindupScale ?? 1,
      foeBaseHp: data.foeBaseHp ?? null, foeMaxHp: data.foeMaxHp ?? lastEntry?.foeMaxHp ?? data.log[0]?.foeMaxHp ?? null,
      attributes: data.attributes ?? [], boardSize: data.boardSize ?? null,
      timer: data.startingTimer ?? null, timeLeft: data.timeLeft ?? null,
      moves: data.startingMoves ?? null, movesLeft: data.movesLeft ?? null, shadingSurge: Boolean(data.shadingSurge),
      parry: data.parryAttack || data.parryCounter ? { attack: data.parryAttack ?? null, counter: data.parryCounter ?? null } : null,
    },
    workshop: {
      evolutionLabTier: data.evolutionLabTier ?? save?.upgrades?.evolution_lab ?? 0,
      bonusDamagePerMatch: data.bonusDamagePerMatch ?? 0, coinBonusPercent: data.coinBonusPercent ?? 0,
      ...(upgrades !== undefined ? { upgrades } : {}),
    },
    synergy: data.synergy ?? {}, synergyPeak: data.synergyPeak ?? {},
    ...(data.growth && Object.keys(data.growth).length > 0 ? { growth: data.growth } : {}),
    summary: {
      elapsedMs: data.elapsedMs, dpm: damagePerMinute({ totalDamage: data.totalDamage, elapsedMs: data.elapsedMs }),
      matches: data.matches, mistakes: data.mistakes,
      biggestHit: data.biggestHit ?? data.log.reduce((best, e) => Math.max(best, e.damage), 0),
      overkillDamage: data.overkillDamage ?? 0, coins: data.coins ?? data.log.reduce((sum, e) => sum + e.coins, 0),
      hearts: data.hearts !== undefined ? data.hearts : (lastEntry?.hearts ?? null), maxHearts: data.maxHearts,
      challengeMet: data.challengeMet ?? null, parries: data.parriesLanded ?? 0,
      perfectParries: data.perfectParriesLanded ?? 0, metrics: data.fightMetricsSummary ?? null,
    },
    log: data.log,
  };
};

export const buildReplayWeapons = (ids: readonly string[], builds?: WeaponBuilds, growth?: GrowthState): Weapon[] => {
  const seen = new Set<string>();
  const out: Weapon[] = [];
  for (const rawId of ids) {
    const resolved = getArmoryWeapon(rawId) ? { id: rawId, tier: 0 } : resolveLegacyWeapon(rawId);
    if (!resolved || seen.has(resolved.id)) continue;
    seen.add(resolved.id);
    const effectiveBuilds = builds ?? (resolved.tier > 0 ? { [resolved.id]: { level: resolved.tier + 1, tuning: {} } } : undefined);
    const w = getArmoryWeapon(resolved.id, effectiveBuilds, growth ? growthStatBonus(growth, resolved.id) : undefined);
    if (w) out.push(resolved.id === UNDERSTUDY_ID ? understudyOf(w, out[out.length - 1]?.id, effectiveBuilds) : w);
  }
  return out;
};

export const battleRecord = (
  level: LevelDef, run: RunState, o: { at: number; stars?: number; coins?: number; left?: boolean; fightId?: string }
): BattleRecord => {
  const equippedEvos = heldEquippedEvolutions(run);
  const evosTriggered = run.evolutionsTriggered ?? 0;
  return {
    at: o.at, levelId: level.id, levelName: level.name, foe: run.foeName, fighter: run.fighter,
    outcome: outcomeOf(level, run, !!o.left), stars: o.stars ?? 0, damage: run.totalDamage, dpm: damagePerMinute(run),
    biggestHit: run.biggestHit, sets: run.matches, mistakes: run.mistakes, durationMs: run.elapsedMs,
    coins: o.coins ?? 0, evolutions: evosTriggered, evosTriggered,
    peakBaseDamage: run.fightMetrics?.maxBaseDamage ?? 0, weapons: run.weapons.map(w => w.id),
    ...(Object.keys(equippedEvos).length > 0 ? { equippedEvolutions: equippedEvos } : {}),
    ...(o.fightId ? { fightId: o.fightId } : {}),
    ...(run.log.length > 1 ? { replay: fightReplayOf(run, { fightId: o.fightId }) } : {}),
  };
};

export const trimReplays = (records: readonly BattleRecord[], keep = REPLAY_LIMIT): BattleRecord[] => {
  let kept = 0;
  const out = new Array<BattleRecord>(records.length);
  for (let i = records.length - 1; i >= 0; i--) {
    const b = records[i];
    if (b.replay && kept >= keep) { const { replay: _drop, ...rest } = b; out[i] = rest; }
    else { if (b.replay) kept++; out[i] = b; }
  }
  return out;
};

export const wasFought = (run: Pick<RunState, 'matches' | 'mistakes'>): boolean => run.matches + run.mistakes > 0;
export const withBattle = (history: readonly BattleRecord[], record: BattleRecord): BattleRecord[] =>
  trimReplays([...history, record].slice(-HISTORY_LIMIT), REPLAY_LIMIT);

export const withBattleFeedback = (
  history: readonly BattleRecord[], match: { fightId?: string; at: number; levelId: string },
  feedback: { funRating: FunRating | null; funTags: FunTag[] }
): BattleRecord[] => {
  let changed = false;
  const next = history.map(b => {
    if (!(match.fightId && b.fightId ? b.fightId === match.fightId : b.at === match.at && b.levelId === match.levelId)) return b;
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

const safeNonNeg = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0);
export const bestDpmOn = (history: readonly BattleRecord[], levelId: string): number | null => {
  const scores = history.filter(b => b.levelId === levelId && b.outcome !== 'left').map(b => safeNonNeg(b.dpm));
  return scores.length > 0 ? Math.max(...scores) : null;
};
export const summarize = (history: readonly BattleRecord[]): HistorySummary => ({
  battles: history.length,
  wins: history.filter(b => b.outcome === 'won').length,
  bestDpm: history.reduce((best, b) => (b.outcome === 'left' ? best : Math.max(best, safeNonNeg(b.dpm))), 0),
  biggestHit: history.reduce((best, b) => Math.max(best, safeNonNeg(b.biggestHit)), 0),
  totalDamage: history.reduce((sum, b) => sum + safeNonNeg(b.damage), 0),
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

export const formatWhen = (at: number, now: number): string => {
  if (!Number.isFinite(at) || !Number.isFinite(now)) return '—';
  const [d, today] = [new Date(at), new Date(now)];
  if (Number.isNaN(d.getTime()) || Number.isNaN(today.getTime())) return '—';
  const dayOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const [dDay, tDay] = [dayOf(d), dayOf(today)];
  if (!Number.isFinite(dDay) || !Number.isFinite(tDay)) return '—';
  const days = Math.round((tDay - dDay) / 86_400_000);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  const date = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === today.getFullYear() ? date : `${date} ${d.getFullYear()}`;
};

export const formatDuration = (ms: number): string => {
  const s = Number.isFinite(ms) ? Math.max(0, Math.round(ms / 1000)) : 0;
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
};

const VALID_OUTCOMES: ReadonlySet<string> = new Set<BattleOutcome>(['won', 'survived', 'lost', 'practice', 'left']);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isFightLogEntryLike = (v: unknown): boolean =>
  isObj(v) && isFiniteNum(v.t) && typeof v.kind === 'string' && isFiniteNum(v.damage) && Array.isArray(v.lines);
const isFightReplayShell = (v: unknown): v is FightReplayData =>
  isObj(v) && typeof v.levelId === 'string' && typeof v.foeName === 'string' && typeof v.fighter === 'string' &&
  isFiniteNum(v.totalDamage) && isFiniteNum(v.elapsedMs) && isFiniteNum(v.matches) && isFiniteNum(v.mistakes) &&
  Array.isArray(v.weapons) && v.weapons.every(w => typeof w === 'string') &&
  isObj(v.weaponBuilds) && Array.isArray(v.log) && v.log.every(isFightLogEntryLike);
export const isFightReplayData = (v: unknown): v is FightReplayData =>
  isFightReplayShell(v) && v.totalDamage >= 0 && v.elapsedMs >= 0 && v.matches >= 0 && v.mistakes >= 0;

const REPLAY_OPT_NONNEG = [
  'foeBaseHp', 'foeMaxHp', 'boardSize', 'cauldronWager', 'foeHpScale', 'parryWindupScale',
  'parriesLanded', 'perfectParriesLanded', 'evolutionLabTier', 'bonusDamagePerMatch', 'coinBonusPercent',
  'biggestHit', 'overkillDamage', 'coins', 'evosTriggered', 'maxSimultaneousEvos', 'peakBaseDamage', 'power',
] as const;
const REPLAY_NULLABLE_NONNEG = ['startingTimer', 'timeLeft', 'startingMoves', 'movesLeft', 'hearts'] as const;

const sanitizeFightReplayData = (replay: FightReplayData): FightReplayData => {
  const out: Record<string, unknown> = {
    ...replay, fighter: normalizeFighterName(replay.fighter) as CharacterName,
    maxHearts: replay.maxHearts === null ? null : Math.floor(safeNonNeg(replay.maxHearts)),
    totalDamage: safeNonNeg(replay.totalDamage), elapsedMs: safeNonNeg(replay.elapsedMs),
    matches: Math.floor(safeNonNeg(replay.matches)), mistakes: Math.floor(safeNonNeg(replay.mistakes)),
  };
  delete out.skillNodes;
  for (const key of REPLAY_OPT_NONNEG) {
    if (out[key] === undefined) continue;
    if (isFiniteNum(out[key])) out[key] = Math.max(0, out[key]);
    else delete out[key];
  }
  for (const key of REPLAY_NULLABLE_NONNEG) {
    if (out[key] !== undefined && out[key] !== null) out[key] = isFiniteNum(out[key]) ? Math.max(0, out[key]) : null;
  }
  if ('fightId' in out && (typeof out.fightId !== 'string' || !out.fightId.trim())) delete out.fightId;
  return out as unknown as FightReplayData;
};

const isCoreRecord = (v: unknown): v is BattleRecord =>
  isObj(v) && isFiniteNum(v.at) && typeof v.levelId === 'string' && typeof v.levelName === 'string' &&
  typeof v.fighter === 'string' && typeof v.outcome === 'string' && VALID_OUTCOMES.has(v.outcome) &&
  isFiniteNum(v.damage) && isFiniteNum(v.dpm) && isFiniteNum(v.durationMs) && Array.isArray(v.weapons);

export const isBattleRecord = (v: unknown): v is BattleRecord =>
  isCoreRecord(v) && (v.replay === undefined || isFightReplayData(v.replay));

const sanitizeStringMap = (raw: unknown): Record<string, string> | undefined => {
  if (!isObj(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(raw)) if (k && typeof val === 'string' && val) out[k] = val;
  return Object.keys(out).length > 0 ? out : undefined;
};

export const sanitizeBattleRecord = (v: unknown): BattleRecord | null => {
  if (!isCoreRecord(v)) return null;
  const out: Record<string, unknown> = {
    ...v, foe: typeof v.foe === 'string' ? v.foe : '',
    fighter: normalizeFighterName(v.fighter) as CharacterName,
    stars: Math.min(3, Math.floor(safeNonNeg(v.stars))),
    damage: safeNonNeg(v.damage), dpm: safeNonNeg(v.dpm), biggestHit: safeNonNeg(v.biggestHit),
    sets: Math.floor(safeNonNeg(v.sets)), mistakes: Math.floor(safeNonNeg(v.mistakes)),
    durationMs: safeNonNeg(v.durationMs), coins: Math.floor(safeNonNeg(v.coins)),
    evolutions: Math.floor(safeNonNeg(v.evolutions)),
    weapons: v.weapons.filter((w): w is string => typeof w === 'string' && w.length > 0),
  };
  if (v.replay !== undefined) {
    const sanitized = isFightReplayShell(v.replay) ? sanitizeFightReplayData(v.replay) : null;
    if (sanitized && isFightReplayData(sanitized)) out.replay = sanitized;
    else delete out.replay;
  }
  if (out.funRating !== undefined && out.funRating !== 'up' && out.funRating !== 'down') delete out.funRating;
  if (out.funTags !== undefined && (!Array.isArray(out.funTags) || !out.funTags.every(t => typeof t === 'string'))) delete out.funTags;
  if (out.fightId !== undefined && typeof out.fightId !== 'string') delete out.fightId;
  if (out.equippedEvolutions !== undefined) {
    const cleanedEvos = sanitizeStringMap(out.equippedEvolutions);
    if (cleanedEvos) out.equippedEvolutions = cleanedEvos; else delete out.equippedEvolutions;
  }
  if (out.evosTriggered !== undefined) {
    if (isFiniteNum(out.evosTriggered)) out.evosTriggered = Math.floor(safeNonNeg(out.evosTriggered)); else delete out.evosTriggered;
  }
  if (out.peakBaseDamage !== undefined) {
    if (isFiniteNum(out.peakBaseDamage)) out.peakBaseDamage = safeNonNeg(out.peakBaseDamage); else delete out.peakBaseDamage;
  }
  return out as unknown as BattleRecord;
};
