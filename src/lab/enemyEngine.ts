/**
 * Summit Peak Enemy Abilities, Peak Bosses & Difficulty-Gated Trap Engine (Master Plan v3 §7 & §8).
 *
 * 100% pure, deterministic TypeScript — zero React imports, ZERO Counters/Parries, ZERO banned words.
 *
 * Hard Invariants:
 *  - Standard difficulty ALWAYS has 0 traps (`bomb_trapper`, `spike_trapper`, and boss trap spawns excluded).
 *  - Challenging difficulty uses `trapDensity = 1`; Big Brain uses `trapDensity = 2` (+ paired Elite combos).
 *  - Calm trait-scaled timers pause during chain playback and give Sleepy Sloth +4s buffer.
 *  - Boss Phase Roars obey a hard max 1 Roar / 5s cooldown and skip caged Co-Op allies.
 *  - Frost-Locks, Board Shrinks, and Spikes strictly respect Board Occupancy (`Class U/P/M`) and Orchard Immunity.
 */
import type { AttributeName, CharacterName, Color } from '@/types';
import { allSets } from '@/utils/setMath';
import { LAB_ENEMY_ABILITY_MAP } from './catalog';
import { labDifficulty } from './difficulty';
import { HERO } from './heroRules';
import type {
  LabCard,
  LabDifficultyId,
  LabEnemyAbilityId,
  LabEnemyDef,
  LabFightState,
  LabRunState,
} from './types';

// ─── Constants & Types ───────────────────────────────────────────────────────

export const TRAP_ABILITY_IDS: ReadonlySet<LabEnemyAbilityId> = new Set<LabEnemyAbilityId>([
  'bomb_trapper',
  'spike_trapper',
]);

export const LAB_GRID_COLS = 3;
export const LAB_MIN_BOARD_SIZE = 6;
export const LAB_MAX_BOARD_SIZE = 18;
export const HYDRA_MIN_BOARD_SIZE = 9;

export const ROAR_COOLDOWN_MS = 5000;
export const PICKPOCKET_INTERVAL_MS = 10000;
export const PICKPOCKET_STEAL_AMOUNT = 8;
export const PICKPOCKET_KNOCKOUT_AMOUNT = 12;
export const PICKPOCKET_MAX_POT = 64;

export const THICK_SHELL_SMALL_HIT_THRESHOLD = 30;
export const THICK_SHELL_CRACK_THRESHOLD = 90;
export const THICK_SHELL_CRACK_SETS = 2;
export const THICK_SHELL_CRACK_BONUS_MULT = 1.25;

export const COLOR_TAX_PENALTY_MULT = 0.6;
export const COLOR_TAX_RAINBOW_BONUS_MULT = 1.2;
export const NO_REPEAT_MIMIC_PENALTY_MULT = 0.6;

export const CHRONO_CYCLE_MS = 22000;
export const CHRONO_FAST_MS = 14000;
export const CHRONO_FAST_CLOCK_SPEED = 1.5;
export const CHRONO_FAST_DMG_MULT = 1.4;
export const CHRONO_FREEZE_ICED_COUNT = 3;
export const CHRONO_FREEZE_BURST_PCT = 0.04;

export const FROST_THAW_POWER_BONUS = 15;
export const FROST_LOCK_SETS = 2;
export const CRYSTAL_LOCK_HITS = 3;
export const CRYSTAL_BOSS_BURST_PCT = 0.10;
export const CRYSTAL_FLOOR_BURST_PCT = 0.15;
export const CRYSTAL_BOSS_COINS = 15;
export const CRYSTAL_FLOOR_COINS = 10;
export const GLEAM_WARMUP_COINS = 10;

const HYDRA_HEAD_COLORS: readonly Color[] = ['red', 'green', 'purple'];
const ALL_FOUR_TRAITS: readonly AttributeName[] = ['shape', 'color', 'number', 'shading'];
const DRACONIS_TRIPLETS: readonly (readonly AttributeName[])[] = [
  ['shape', 'color', 'number'],
  ['shape', 'color', 'shading'],
  ['shape', 'number', 'shading'],
  ['color', 'number', 'shading'],
];

export type ColorPatternKey = 'orange' | 'blue' | 'purple' | 'rainbow' | 'mixed';

export interface ActiveBombTrap {
  slot: number;
  cardId: string;
  armedAtMs: number;
  fuseMs: number;
}

export interface ChronoPhaseState {
  phase: 'fast' | 'freeze';
  clockSpeedMult: number;
  damageMult: number;
  phaseElapsedMs: number;
  phaseRemainingMs: number;
}

export interface BossTrapConfig {
  spawnsBombs: boolean;
  bombCount: number;
  spawnsSpikes: boolean;
  spikeCount: number;
}

export interface BoardOccupancyLimits {
  maxU: number;
  maxP: number;
  maxUP: number;
  minM: number;
}

/** Deterministic per-fight enemy runtime state (JSON-serializable for saves/retries). */
export interface LabEnemyRuntimeState {
  activeAbilities: LabEnemyAbilityId[];
  /** Extra optional enemy modifiers (e.g. 'heavy_punisher', 'color_tax', 'no_repeat_mimic'). */
  modifiers: string[];
  pausedChainMs: number;
  lastTickMs: number;
  lastStallStrikeAtMs: number;
  lastShrinkAtMs: number;
  lastPickpocketAtMs: number;
  lastFrostAtMs: number;
  lastRoarAtMs: number;
  /** Thick Shell state: >0 means shell is cracked and takes +25% damage for that many Sets. */
  shellCrackedSetsLeft: number;
  shellCrackedThisSet: boolean;
  /** Optional Color Tax target color (also driven by Nebula Tri-Hydra active head). */
  colorTaxedColor: Color | null;
  /** Active Bomb traps (ALWAYS empty on Standard!). */
  activeBombs: ActiveBombTrap[];
  /** Nebula Tri-Hydra phase state (0=Orange, 1=Blue, 2=Purple). */
  hydraHeadIndex: 0 | 1 | 2;
  hydraPrismBarrierActive: boolean;
  hydraPrismBarrierBroken: boolean;
  hydraPhase2Triggered: boolean;
  /** All the Brains state. */
  lastPlayerColorPattern: ColorPatternKey | null;
  setsSinceBrainMatch: number;
  brainsPhase2Triggered: boolean;
  /** Viceroy Quill-Star state. */
  activeCrystalQuills: number;
  quillPhase2Triggered: boolean;
  quillSetsInPhase2: number;
  /** Void-Maw Omega stagger thresholds already crossed (75, 50, 25). */
  voidMawStaggersCrossed: number[];
  /** Arch-Psychic Draconis state. */
  draconisSetsSinceShift: number;
  draconisPhase2Triggered: boolean;
  /** Chrono-Architect Zero state. */
  chronoPhase: 'fast' | 'freeze';
  chronoBankedBursts: number;
  /** Gleam Warm-Up slot (Floor 1 Standard). */
  gleamSlot: number | null;
}

/** `LabFightState` optionally carrying `enemyRuntime` for seamless chaining. */
export type LabFightWithEnemyState = LabFightState & {
  enemyRuntime?: LabEnemyRuntimeState;
};

export interface EnemyEvent {
  type:
    | 'stall_strike'
    | 'board_shrink'
    | 'pickpocket_steal'
    | 'pickpocket_knockout'
    | 'pickpocket_spill'
    | 'frost_lock'
    | 'frost_thaw'
    | 'bomb_plant'
    | 'bomb_defuse'
    | 'bomb_explode'
    | 'spike_plant'
    | 'spike_hit'
    | 'clock_thief'
    | 'shell_block'
    | 'shell_crack'
    | 'crystal_hit'
    | 'crystal_shatter'
    | 'boss_roar'
    | 'boss_phase'
    | 'boss_stagger'
    | 'prism_barrier_shatter'
    | 'brain_zap'
    | 'chrono_shift'
    | 'gleam_bonus'
    | 'mistake_damage';
  message: string;
  heartsDelta?: number;
  coinsDelta?: number;
  damageDelta?: number;
  timeDeltaMs?: number;
  affectedSlots?: number[];
}

export interface EnemySetContext {
  matchedSlots: readonly number[];
  matchedCards: readonly LabCard[];
  activeAttributes: readonly AttributeName[];
  isRainbow: boolean;
  isAllUnique: boolean;
  isCrit?: boolean;
  isEcho?: boolean;
  isMirrorWave?: boolean;
  blastsTriggered?: number;
  firesTriggered?: number;
  wipesTriggered?: number;
  aoeHitSlots?: readonly number[];
  partySize?: number;
  foeDefeated?: boolean;
}

export interface ApplyHeartDamageOptions {
  pierceShields?: boolean;
  run?: LabRunState;
  skipIfCaged?: boolean;
  coopMode?: boolean;
  source?: string;
}

export interface ApplyHeartDamageResult {
  fight: LabFightWithEnemyState;
  run?: LabRunState;
  shieldsBroken: number;
  heartsLost: number;
  revivedBy: 'phoenix-feather' | 'nine-lives' | null;
  tardigradeTriggered: boolean;
  freeBlastsGranted: number;
  bonusDamagePctGranted: number;
  defeated: boolean;
  caged: boolean;
}

export interface EnemyTickOptions {
  isChainPlaying?: boolean;
  run?: LabRunState;
  partySize?: number;
  serverEpochMs?: number;
  coopMode?: boolean;
}

export interface EnemyTickResult {
  fight: LabFightWithEnemyState;
  run?: LabRunState;
  enemyRuntime: LabEnemyRuntimeState;
  chronoPhase: ChronoPhaseState | null;
  events: EnemyEvent[];
  heartsLost: number;
  shieldsBroken: number;
  coinsStolen: number;
}

export interface EnemyMistakeOptions {
  run?: LabRunState;
  partySize?: number;
  coopMode?: boolean;
  heavyPunisher?: boolean;
}

export interface EnemyMistakeResult {
  fight: LabFightWithEnemyState;
  run?: LabRunState;
  enemyRuntime: LabEnemyRuntimeState;
  heartsLost: number;
  shieldsBroken: number;
  timeLostMs: number;
  boardShrunkBy: number;
  revivedBy: 'phoenix-feather' | 'nine-lives' | null;
  tardigradeTriggered: boolean;
  defeated: boolean;
  caged: boolean;
  events: EnemyEvent[];
}

export interface EnemyDamageFilterResult {
  damage: number;
  rawDamage: number;
  enemyRuntime: LabEnemyRuntimeState;
  fight: LabFightWithEnemyState;
  shellBlocked: boolean;
  shellCrackedNow: boolean;
  shellBonusApplied: boolean;
  colorTaxApplied: boolean;
  rainbowBonusApplied: boolean;
  mimicPenaltyApplied: boolean;
  prismBarrierBlocked: boolean;
  prismBarrierShatteredNow: boolean;
  chronoBonusApplied: boolean;
  crystalReductionPct: number;
  notes: string[];
}

export interface EnemySetResolvedOptions {
  difficulty?: LabDifficultyId | null;
  run?: LabRunState;
  coopMode?: boolean;
  elapsedMs?: number;
}

export interface EnemySetResolvedResult {
  fight: LabFightWithEnemyState;
  run?: LabRunState;
  enemyRuntime: LabEnemyRuntimeState;
  bombsDefused: number;
  cardsThawed: number;
  pickpocketCoinsReturned: number;
  crystalBurstDamage: number;
  crystalCoinsEarned: number;
  chronoBurstDamage: number;
  boardRegrowRequested: number;
  gleamCoinsEarned: number;
  heartsLost: number;
  shieldsBroken: number;
  phaseShifted: boolean;
  events: EnemyEvent[];
}

// ─── Board Occupancy & Card Safety Helpers (§8.1) ────────────────────────────

export const getBoardOccupancyLimits = (boardSize: number): BoardOccupancyLimits => {
  if (boardSize <= 6) return { maxU: 1, maxP: 2, maxUP: 2, minM: 4 };
  if (boardSize <= 9) return { maxU: 3, maxP: 3, maxUP: 5, minM: 4 };
  if (boardSize <= 12) return { maxU: 5, maxP: 4, maxUP: 7, minM: 5 };
  if (boardSize <= 15) return { maxU: 6, maxP: 5, maxUP: 9, minM: 6 };
  return { maxU: 7, maxP: 5, maxUP: 11, minM: 7 };
};

export const isClassU = (card: LabCard): boolean =>
  Boolean(card.material === 'steel' || card.locked || (card.frozen ?? 0) > 0);

export const isClassP = (card: LabCard): boolean =>
  Boolean(card.goldenEgg || card.orchardKind === 'golden_egg' || card.orchardKind === 'piggy_nest');

export const isOrchardCard = (card: LabCard): boolean =>
  Boolean(card.goldenEgg || card.orchardKind || card.chest);

export const countBoardClasses = (
  board: readonly LabCard[]
): { uCount: number; pCount: number; mCount: number } => {
  let uCount = 0;
  let pCount = 0;
  let mCount = 0;
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (isClassU(c)) uCount += 1;
    else if (isClassP(c)) pCount += 1;
    else mCount += 1;
  }
  return { uCount, pCount, mCount };
};

const isProtectedTargetSlot = (fight: LabFightState, slot: number): boolean => {
  const card = fight.board[slot];
  if (!card) return true;
  if (isOrchardCard(card)) return true;
  if (card.isGoldenBall || card.isTrapBomb || card.isTrapSpike || card.isBrainCard || card.isCrystalLocked) {
    return true;
  }
  if (fight.cairnSlot === slot || fight.goldenBallSlot === slot || fight.hiddenChestSlot === slot) {
    return true;
  }
  return false;
};

const hasSolvableMatchableSet = (
  board: readonly LabCard[],
  activeAttributes: readonly AttributeName[],
  excludePredicate?: (card: LabCard) => boolean
): boolean => {
  const playable = board.map(c => {
    const blocked =
      Boolean(c.locked) ||
      c.material === 'steel' ||
      (excludePredicate ? excludePredicate(c) : false);
    return blocked ? { ...c, locked: true } : c;
  });
  return allSets(playable, activeAttributes).length > 0;
};

const areGridNeighbors = (slotA: number, slotB: number, cols = LAB_GRID_COLS): boolean => {
  if (slotA === slotB || slotA < 0 || slotB < 0) return false;
  const rA = Math.floor(slotA / cols);
  const cA = slotA % cols;
  const rB = Math.floor(slotB / cols);
  const cB = slotB % cols;
  return Math.abs(rA - rB) + Math.abs(cA - cB) === 1;
};

export const getColorPatternFromCards = (cards: readonly LabCard[]): ColorPatternKey => {
  if (cards.length !== 3) return 'mixed';
  const [a, b, c] = cards;
  if (a.color === b.color && b.color === c.color) {
    if (a.color === 'red') return 'orange';
    if (a.color === 'green') return 'blue';
    return 'purple';
  }
  if (a.color !== b.color && b.color !== c.color && a.color !== c.color) {
    return 'rainbow';
  }
  return 'mixed';
};

// ─── Difficulty Trap Gate & Trait-Scaled Timers ──────────────────────────────

/** Trap density: `0` on Standard (ZERO traps!), `1` on Challenging, `2` on Big Brain. */
export const getTrapDensity = (difficulty?: LabDifficultyId | null): 0 | 1 | 2 =>
  labDifficulty(difficulty).trapDensity;

/** Boss-specific trap spawning rules. Strictly disabled (all false / 0) on Standard! */
export const getBossTrapConfig = (
  bossAbilityId: LabEnemyAbilityId | undefined,
  difficulty?: LabDifficultyId | null
): BossTrapConfig => {
  const density = getTrapDensity(difficulty);
  if (density === 0) {
    return { spawnsBombs: false, bombCount: 0, spawnsSpikes: false, spikeCount: 0 };
  }
  if (bossAbilityId === 'boss_tri_hydra') {
    return { spawnsBombs: false, bombCount: 0, spawnsSpikes: true, spikeCount: density === 2 ? 3 : 2 };
  }
  if (bossAbilityId === 'boss_quill_star') {
    return { spawnsBombs: true, bombCount: density === 2 ? 2 : 1, spawnsSpikes: false, spikeCount: 0 };
  }
  if (bossAbilityId === 'boss_chrono_zero' && density === 2) {
    return { spawnsBombs: true, bombCount: 1, spawnsSpikes: false, spikeCount: 0 };
  }
  return { spawnsBombs: false, bombCount: 0, spawnsSpikes: false, spikeCount: 0 };
};

/**
 * Resolves all active enemy abilities for a fight under the given difficulty.
 * HARD INVARIANT: Standard difficulty ALWAYS filters out ALL trap abilities (`bomb_trapper`,
 * `spike_trapper`, and every boss trap spawn) — Standard ALWAYS has 0 traps!
 */
export const getActiveEnemyAbilities = (
  enemy: Pick<LabEnemyDef, 'abilityId' | 'ability' | 'isBoss' | 'isElite'> | null | undefined,
  difficulty?: LabDifficultyId | null
): LabEnemyAbilityId[] => {
  if (!enemy) return [];
  const diff = labDifficulty(difficulty);
  const primary = enemy.abilityId ?? enemy.ability?.id;
  const abilities: LabEnemyAbilityId[] = [];
  const pushUnique = (id: LabEnemyAbilityId | undefined) => {
    if (!id) return;
    if (!abilities.includes(id)) abilities.push(id);
  };

  pushUnique(primary);

  // Challenging & Big Brain Boss trap add-ons (§7.1)
  if (diff.trapsEnabled && enemy.isBoss) {
    const bossTraps = getBossTrapConfig(primary, diff.id);
    if (bossTraps.spawnsSpikes) pushUnique('spike_trapper');
    if (bossTraps.spawnsBombs) pushUnique('bomb_trapper');
  }

  // Big Brain Paired Elite Combos (§7.1: Bomb+Frost, Spike+Shell)
  if (diff.trapDensity === 2 && enemy.isElite && !enemy.isBoss) {
    if (primary === 'bomb_trapper') pushUnique('frost_locker');
    else if (primary === 'frost_locker') pushUnique('bomb_trapper');
    else if (primary === 'spike_trapper') pushUnique('thick_shell');
    else if (primary === 'thick_shell') pushUnique('spike_trapper');
  }

  // HARD INVARIANT: Standard ALWAYS returns 0 trap abilities!
  if (!diff.trapsEnabled || diff.trapDensity === 0) {
    return abilities.filter(id => !TRAP_ABILITY_IDS.has(id) && !LAB_ENEMY_ABILITY_MAP[id]?.isTrap);
  }
  return abilities;
};

/**
 * Calm trait-scaled Stall Strike timer in seconds:
 *  - Standard:    2T = 14s · 3T = 18s · 4T = 24s
 *  - Chal / BB:   2T = 12s · 3T = 15s · 4T = 20s
 *  - Sleepy Sloth: +4s buffer
 */
export const getStallStrikeSeconds = (
  activeTraitCount: number,
  difficulty?: LabDifficultyId | null,
  heroId?: CharacterName | null
): number => {
  const isStd = labDifficulty(difficulty).id === 'standard';
  const traits = Math.max(2, Math.min(4, Math.floor(activeTraitCount)));
  let base: number;
  if (isStd) {
    base = traits <= 2 ? 14 : traits === 3 ? 18 : 24;
  } else {
    base = traits <= 2 ? 12 : traits === 3 ? 15 : 20;
  }
  if (heroId === 'Sleepy Sloth') {
    base += HERO.slothStallBufferMs / 1000;
  }
  return base;
};

/** Trait-scaled Bomb Trap fuse duration (Challenging 14/18/24s · Big Brain 12/16/21s · Sloth +4s). */
export const getBombFuseSeconds = (
  activeTraitCount: number,
  difficulty?: LabDifficultyId | null,
  heroId?: CharacterName | null
): number => {
  const isBB = labDifficulty(difficulty).id === 'big_brain';
  const traits = Math.max(2, Math.min(4, Math.floor(activeTraitCount)));
  let base = isBB
    ? traits <= 2 ? 12 : traits === 3 ? 16 : 21
    : traits <= 2 ? 14 : traits === 3 ? 18 : 24;
  if (heroId === 'Sleepy Sloth') {
    base += HERO.slothStallBufferMs / 1000;
  }
  return base;
};

/** Seconds a mistake costs against a Clock Thief. */
export const getClockThiefSeconds = (difficulty?: LabDifficultyId | null): number => (labDifficulty(difficulty).id === 'standard' ? 9 : 12);

/** Cards a Spike Trapper keeps spiked. */
export const getSpikeCount = (difficulty?: LabDifficultyId | null): number => (labDifficulty(difficulty).trapDensity === 2 ? 3 : 2);

/** Trait-scaled Board Shrink interval in seconds (Std 14/17/20s · Chal/BB 12/14/17s). */
export const getBoardShrinkIntervalSeconds = (
  activeTraitCount: number,
  difficulty?: LabDifficultyId | null
): number => {
  const isStd = labDifficulty(difficulty).id === 'standard';
  const traits = Math.max(2, Math.min(4, Math.floor(activeTraitCount)));
  if (isStd) {
    return traits <= 2 ? 14 : traits === 3 ? 17 : 20;
  }
  return traits <= 2 ? 12 : traits === 3 ? 14 : 17;
};

/**
 * Deterministic 22s Chrono-Architect Zero phase derived cleanly from elapsed/server epoch ms:
 *  - 0..13,999ms (14s): Fast Clock (1.5× speed, player deals +40% damage!)
 *  - 14,000..21,999ms (8s): Freeze (clock frozen, iced cards bank 4% bursts!)
 */
export const getChronoArchitectPhase = (epochMs: number): ChronoPhaseState => {
  const safe = Math.max(0, Math.floor(epochMs));
  const phaseElapsedMs = ((safe % CHRONO_CYCLE_MS) + CHRONO_CYCLE_MS) % CHRONO_CYCLE_MS;
  if (phaseElapsedMs < CHRONO_FAST_MS) {
    return {
      phase: 'fast',
      clockSpeedMult: CHRONO_FAST_CLOCK_SPEED,
      damageMult: CHRONO_FAST_DMG_MULT,
      phaseElapsedMs,
      phaseRemainingMs: CHRONO_FAST_MS - phaseElapsedMs,
    };
  }
  return {
    phase: 'freeze',
    clockSpeedMult: 0,
    damageMult: 1,
    phaseElapsedMs: phaseElapsedMs - CHRONO_FAST_MS,
    phaseRemainingMs: CHRONO_CYCLE_MS - phaseElapsedMs,
  };
};

// ─── Runtime State Initialization ────────────────────────────────────────────

export const createEnemyRuntimeState = (
  enemy: LabEnemyDef,
  difficulty?: LabDifficultyId | null,
  opts?: { modifiers?: readonly string[]; colorTaxedColor?: Color | null; boardLen?: number }
): LabEnemyRuntimeState => {
  const activeAbilities = getActiveEnemyAbilities(enemy, difficulty);
  const isHydra = activeAbilities.includes('boss_tri_hydra');
  const isQuill = activeAbilities.includes('boss_quill_star');
  const isGleam = activeAbilities.includes('gleam_warmup');
  const boardLen = opts?.boardLen ?? 12;

  return {
    activeAbilities,
    modifiers: opts?.modifiers ? [...opts.modifiers] : [],
    pausedChainMs: 0,
    lastTickMs: 0,
    lastStallStrikeAtMs: 0,
    lastShrinkAtMs: 0,
    lastPickpocketAtMs: 0,
    lastFrostAtMs: -999999,
    lastRoarAtMs: -ROAR_COOLDOWN_MS,
    shellCrackedSetsLeft: 0,
    shellCrackedThisSet: false,
    colorTaxedColor: opts?.colorTaxedColor ?? (isHydra ? HYDRA_HEAD_COLORS[0] : null),
    activeBombs: [],
    hydraHeadIndex: 0,
    hydraPrismBarrierActive: false,
    hydraPrismBarrierBroken: false,
    hydraPhase2Triggered: false,
    lastPlayerColorPattern: null,
    setsSinceBrainMatch: 0,
    brainsPhase2Triggered: false,
    activeCrystalQuills: isQuill ? 3 : 0,
    quillPhase2Triggered: false,
    quillSetsInPhase2: 0,
    voidMawStaggersCrossed: [],
    draconisSetsSinceShift: 0,
    draconisPhase2Triggered: false,
    chronoPhase: 'fast',
    chronoBankedBursts: 0,
    gleamSlot: isGleam && boardLen > 0 ? Math.min(4, boardLen - 1) : null,
  };
};

const ensureEnemyRuntime = (
  fight: LabFightWithEnemyState,
  difficulty?: LabDifficultyId | null
): LabEnemyRuntimeState => {
  if (fight.enemyRuntime) {
    // Re-enforce hard Standard 0-trap invariant even if a caller mutated runtime state!
    const diff = labDifficulty(difficulty);
    if (!diff.trapsEnabled) {
      const cleaned = fight.enemyRuntime.activeAbilities.filter(
        id => !TRAP_ABILITY_IDS.has(id) && !LAB_ENEMY_ABILITY_MAP[id]?.isTrap
      );
      return {
        ...fight.enemyRuntime,
        activeAbilities: cleaned,
        modifiers: [...fight.enemyRuntime.modifiers],
        activeBombs: [],
        voidMawStaggersCrossed: [...fight.enemyRuntime.voidMawStaggersCrossed],
      };
    }
    return {
      ...fight.enemyRuntime,
      activeAbilities: [...fight.enemyRuntime.activeAbilities],
      modifiers: [...fight.enemyRuntime.modifiers],
      activeBombs: fight.enemyRuntime.activeBombs.map(b => ({ ...b })),
      voidMawStaggersCrossed: [...fight.enemyRuntime.voidMawStaggersCrossed],
    };
  }
  return createEnemyRuntimeState(fight.enemy, difficulty, { boardLen: fight.board.length });
};

// ─── Unified Heart Damage & Revive Resolver ──────────────────────────────────

/**
 * Applies heart damage to the player cleanly:
 *  - Shields absorb 1 heart each first (unless `pierceShields: true`).
 *  - Tardigrade Ward triggers Bounce + Laser when a Shield blocks damage.
 *  - Phoenix Feather and Nine Lives revive cleanly at 1 heart once per floor.
 *  - In Co-Op mode, lethal damage cages only this player instead of wiping the party.
 */
export const applyLabHeartDamage = (
  fight: LabFightWithEnemyState,
  hearts: number,
  opts?: ApplyHeartDamageOptions
): ApplyHeartDamageResult => {
  const dmg = Math.max(0, Math.floor(hearts));
  const nextFight: LabFightWithEnemyState = { ...fight };
  let nextRun: LabRunState | undefined = opts?.run
    ? { ...opts.run, attrs: { ...opts.run.attrs } }
    : undefined;

  if (dmg <= 0 || nextFight.status !== 'playing' || (opts?.skipIfCaged && nextFight.caged)) {
    return {
      fight: nextFight,
      run: nextRun,
      shieldsBroken: 0,
      heartsLost: 0,
      revivedBy: null,
      tardigradeTriggered: false,
      freeBlastsGranted: 0,
      bonusDamagePctGranted: 0,
      defeated: false,
      caged: Boolean(nextFight.caged),
    };
  }

  let shieldsBroken = 0;
  let remaining = dmg;
  if (!opts?.pierceShields && nextFight.shields > 0) {
    shieldsBroken = Math.min(nextFight.shields, remaining);
    nextFight.shields -= shieldsBroken;
    remaining -= shieldsBroken;
  }

  const tardigradeTriggered = Boolean(
    shieldsBroken > 0 && nextRun?.relics.includes('tardigrade-shell')
  );

  if (remaining <= 0) {
    return {
      fight: nextFight,
      run: nextRun,
      shieldsBroken,
      heartsLost: 0,
      revivedBy: null,
      tardigradeTriggered,
      freeBlastsGranted: 0,
      bonusDamagePctGranted: 0,
      defeated: false,
      caged: Boolean(nextFight.caged),
    };
  }

  let revivedBy: 'phoenix-feather' | 'nine-lives' | null = null;
  let freeBlastsGranted = 0;
  let bonusDamagePctGranted = 0;
  let defeated = false;
  let caged = Boolean(nextFight.caged);

  if (nextRun) {
    const projected = nextRun.hearts - remaining;
    if (projected <= 0) {
      if (nextRun.relics.includes('phoenix-feather') && !nextFight.phoenixUsedThisFight) {
        nextRun.hearts = 1;
        nextFight.phoenixUsedThisFight = true;
        revivedBy = 'phoenix-feather';
        freeBlastsGranted = 1;
      } else if (nextRun.relics.includes('nine-lives') && !nextFight.nineLivesUsedThisFight) {
        nextRun.hearts = 1;
        nextFight.nineLivesUsedThisFight = true;
        nextRun.attrs.nineLives = (nextRun.attrs.nineLives ?? 0) + 1;
        revivedBy = 'nine-lives';
        bonusDamagePctGranted = 100;
      } else {
        nextRun.hearts = 0;
        if (opts?.coopMode) {
          nextFight.caged = true;
          caged = true;
        } else {
          nextFight.status = 'lost';
          defeated = true;
        }
      }
    } else {
      nextRun.hearts = projected;
    }
  }

  return {
    fight: nextFight,
    run: nextRun,
    shieldsBroken,
    heartsLost: remaining,
    revivedBy,
    tardigradeTriggered,
    freeBlastsGranted,
    bonusDamagePctGranted,
    defeated,
    caged,
  };
};

// ─── Safe Board Mutation Helpers (Shrink, Frost, Bomb, Spike) ────────────────

/** Safely shrinks the board by 1 card from the highest index, protecting Orchard, Cairn, Ball & Chests. */
const shrinkBoardByOne = (
  fight: LabFightWithEnemyState,
  minCards: number
): { fight: LabFightWithEnemyState; shrunk: boolean; removedSlot: number | null } => {
  if (fight.board.length <= minCards) {
    return { fight, shrunk: false, removedSlot: null };
  }
  const removedIdx = fight.board.length - 1;
  const board = fight.board.map(c => ({ ...c }));
  const slotPower = [...fight.slotPower];
  const removedCard = board[removedIdx];
  let hiddenChestSlot = fight.hiddenChestSlot;
  let goldenBallSlot = fight.goldenBallSlot;
  let goldenEggSlot = fight.goldenEggSlot;

  // Relocate protected special cards/chests from removedIdx to a safe lower slot (< removedIdx)
  const needsRelocate =
    isOrchardCard(removedCard) ||
    removedCard.isGoldenBall ||
    removedCard.isTrapBomb ||
    removedCard.isBrainCard ||
    hiddenChestSlot === removedIdx ||
    goldenBallSlot === removedIdx ||
    goldenEggSlot === removedIdx;

  if (needsRelocate) {
    let targetIdx = -1;
    for (let i = removedIdx - 1; i >= 0; i--) {
      if (!isProtectedTargetSlot({ ...fight, board }, i) && !isClassU(board[i])) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx >= 0) {
      const swap = board[targetIdx];
      board[targetIdx] = removedCard;
      board[removedIdx] = swap;
      if (hiddenChestSlot === removedIdx) hiddenChestSlot = targetIdx;
      if (goldenBallSlot === removedIdx) goldenBallSlot = targetIdx;
      if (goldenEggSlot === removedIdx) goldenEggSlot = targetIdx;
    }
  }

  // Transfer 50% Spot Power upward to `removedIdx - 3` (100% if Cairn Sanctuary)
  const lostPower = slotPower[removedIdx] ?? 0;
  if (lostPower > 0 && removedIdx >= LAB_GRID_COLS) {
    const dest = removedIdx - LAB_GRID_COLS;
    const transfer = fight.cairnSlot === removedIdx ? lostPower : Math.floor(lostPower * 0.5);
    slotPower[dest] = (slotPower[dest] ?? 0) + transfer;
  }

  board.pop();
  const nextConnections = fight.connections.filter(
    conn => conn.positionA < board.length && conn.positionB < board.length
  );
  const nextActiveTraps = (fight.activeTrapSlots ?? []).filter(s => s < board.length);

  return {
    fight: {
      ...fight,
      board,
      slotPower,
      connections: nextConnections,
      hiddenChestSlot,
      goldenBallSlot,
      goldenEggSlot,
      activeTrapSlots: nextActiveTraps,
    },
    shrunk: true,
    removedSlot: removedIdx,
  };
};

/** Stamps calm Frost-Lock onto outer non-protected cards while strictly obeying Class U cap. */
const applyFrostLocks = (
  fight: LabFightWithEnemyState,
  desiredCount: number
): { fight: LabFightWithEnemyState; lockedSlots: number[] } => {
  const board = fight.board.map(c => ({ ...c }));
  const limits = getBoardOccupancyLimits(board.length);
  const lockedSlots: number[] = [];

  let currentFrozen = board.filter(c => (c.frozen ?? 0) > 0).length;
  // Prefer outer slots (highest indices & left/right wings) first
  const candidates: number[] = [];
  for (let i = board.length - 1; i >= 0; i--) {
    const col = i % LAB_GRID_COLS;
    if (col === 0 || col === LAB_GRID_COLS - 1) candidates.push(i);
  }
  for (let i = board.length - 1; i >= 0; i--) {
    if (!candidates.includes(i)) candidates.push(i);
  }

  for (const idx of candidates) {
    if (currentFrozen >= desiredCount) break;
    const { uCount, pCount } = countBoardClasses(board);
    if (uCount >= limits.maxU || uCount + pCount >= limits.maxUP) break;
    if (isClassU(board[idx]) || isProtectedTargetSlot({ ...fight, board }, idx)) continue;

    const trialBoard = board.map((c, j) =>
      j === idx ? { ...c, locked: true, frozen: FROST_LOCK_SETS } : c
    );
    if (!hasSolvableMatchableSet(trialBoard, fight.activeAttributes)) continue;

    board[idx] = trialBoard[idx];
    lockedSlots.push(idx);
    currentFrozen += 1;
  }

  return {
    fight: lockedSlots.length > 0 ? { ...fight, board } : fight,
    lockedSlots,
  };
};

/** Plants Bomb Traps on Challenging / Big Brain ONLY! Guarantees a solvable Set includes the Bomb. */
const plantBombTraps = (
  fight: LabFightWithEnemyState,
  rt: LabEnemyRuntimeState,
  maxBombs: number,
  elapsedMs: number,
  difficulty: LabDifficultyId,
  heroId: CharacterName | null | undefined,
  rng: () => number
): { fight: LabFightWithEnemyState; rt: LabEnemyRuntimeState; plantedSlots: number[] } => {
  if (!labDifficulty(difficulty).trapsEnabled || maxBombs <= 0) {
    return { fight, rt, plantedSlots: [] };
  }

  const board = fight.board.map(c => ({ ...c }));
  const activeBombs = rt.activeBombs.filter(
    b => b.slot < board.length && board[b.slot]?.id === b.cardId && board[b.slot]?.isTrapBomb
  );
  const plantedSlots: number[] = [];

  if (activeBombs.length >= maxBombs) {
    return { fight, rt: { ...rt, activeBombs }, plantedSlots };
  }

  const sets = allSets(
    board.map(c => (c.material === 'steel' ? { ...c, locked: true } : c)),
    fight.activeAttributes
  );
  const solvableCardIds = new Set<string>();
  for (const s of sets) {
    for (const c of s) solvableCardIds.add(c.id);
  }

  const eligible: number[] = [];
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (isClassU(c) || isProtectedTargetSlot({ ...fight, board }, i)) continue;
    if (solvableCardIds.size > 0 && !solvableCardIds.has(c.id)) continue;
    eligible.push(i);
  }

  const fuseMs = getBombFuseSeconds(fight.activeAttributes.length, difficulty, heroId) * 1000;
  while (activeBombs.length < maxBombs && eligible.length > 0) {
    const pickIdx = Math.floor(rng() * eligible.length) % eligible.length;
    const slot = eligible.splice(pickIdx, 1)[0];
    board[slot] = { ...board[slot], isTrapBomb: true };
    activeBombs.push({ slot, cardId: board[slot].id, armedAtMs: elapsedMs, fuseMs });
    plantedSlots.push(slot);
  }

  const activeTrapSlots = board
    .map((c, i) => (c.isTrapBomb || c.isTrapSpike ? i : -1))
    .filter(i => i >= 0);

  return {
    fight: plantedSlots.length > 0 ? { ...fight, board, activeTrapSlots } : fight,
    rt: { ...rt, activeBombs },
    plantedSlots,
  };
};

/** Plants Spike Traps on Challenging / Big Brain ONLY! Strictly preserves >= 1 Spike-free valid Set! */
const plantSpikeTraps = (
  fight: LabFightWithEnemyState,
  desiredSpikes: number,
  difficulty: LabDifficultyId,
  rng: () => number
): { fight: LabFightWithEnemyState; plantedSlots: number[] } => {
  if (!labDifficulty(difficulty).trapsEnabled || desiredSpikes <= 0) {
    return { fight, plantedSlots: [] };
  }

  const board = fight.board.map(c => ({ ...c }));
  let currentSpikes = board.filter(c => c.isTrapSpike).length;
  const plantedSlots: number[] = [];
  if (currentSpikes >= desiredSpikes) return { fight, plantedSlots };

  const eligible: number[] = [];
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (isClassU(c) || isProtectedTargetSlot({ ...fight, board }, i)) continue;
    eligible.push(i);
  }

  while (currentSpikes < desiredSpikes && eligible.length > 0) {
    const pickIdx = Math.floor(rng() * eligible.length) % eligible.length;
    const slot = eligible.splice(pickIdx, 1)[0];
    const trialBoard = board.map((c, i) => (i === slot ? { ...c, isTrapSpike: true } : c));
    // Guarantee >= 1 Spike-free valid Set remains!
    if (!hasSolvableMatchableSet(trialBoard, fight.activeAttributes, c => Boolean(c.isTrapSpike))) {
      continue;
    }
    board[slot] = trialBoard[slot];
    plantedSlots.push(slot);
    currentSpikes += 1;
  }

  const activeTrapSlots = board
    .map((c, i) => (c.isTrapBomb || c.isTrapSpike ? i : -1))
    .filter(i => i >= 0);

  return {
    fight: plantedSlots.length > 0 ? { ...fight, board, activeTrapSlots } : fight,
    plantedSlots,
  };
};

// ─── Main Tick Resolver (`tickEnemyAbilities`) ───────────────────────────────

/**
 * Pure deterministic time-tick resolver for all 10 floor enemy abilities & 6 Peak Bosses.
 * Pauses stall, shrink, and bomb timers during chain playback (`opts.isChainPlaying`).
 * Strictly enforces 0 traps on Standard and max 1 Boss Roar / 5s cooldown.
 */
export const tickEnemyAbilities = (
  fight: LabFightWithEnemyState,
  elapsedMs: number,
  difficulty: LabDifficultyId = 'standard',
  heroId?: CharacterName | null,
  rng: () => number = () => 0.5,
  opts?: EnemyTickOptions
): EnemyTickResult => {
  const diff = labDifficulty(difficulty);
  let rt = ensureEnemyRuntime(fight, diff.id);
  let curFight: LabFightWithEnemyState = { ...fight, elapsedMs };
  let curRun: LabRunState | undefined = opts?.run
    ? { ...opts.run, attrs: { ...opts.run.attrs } }
    : undefined;
  const events: EnemyEvent[] = [];
  let totalHeartsLost = 0;
  let totalShieldsBroken = 0;
  let totalCoinsStolen = 0;

  const deltaMs = Math.max(0, elapsedMs - rt.lastTickMs);
  rt.lastTickMs = elapsedMs;

  // Pause timers cleanly during chain animation playback!
  if (opts?.isChainPlaying) {
    rt.pausedChainMs += deltaMs;
    rt.lastStallStrikeAtMs += deltaMs;
    rt.lastShrinkAtMs += deltaMs;
    rt.lastPickpocketAtMs += deltaMs;
    rt.activeBombs = rt.activeBombs.map(b => ({ ...b, armedAtMs: b.armedAtMs + deltaMs }));
    const chronoPhase = rt.activeAbilities.includes('boss_chrono_zero')
      ? getChronoArchitectPhase(opts.serverEpochMs ?? elapsedMs)
      : null;
    curFight.enemyRuntime = rt;
    return {
      fight: curFight,
      run: curRun,
      enemyRuntime: rt,
      chronoPhase,
      events,
      heartsLost: 0,
      shieldsBroken: 0,
      coinsStolen: 0,
    };
  }

  if (curFight.status !== 'playing') {
    curFight.enemyRuntime = rt;
    return {
      fight: curFight,
      run: curRun,
      enemyRuntime: rt,
      chronoPhase: null,
      events,
      heartsLost: 0,
      shieldsBroken: 0,
      coinsStolen: 0,
    };
  }

  const abilities = rt.activeAbilities;

  // 1. Chrono-Architect Zero 22s Fast/Freeze cycle (derived cleanly from server/elapsed epoch!)
  let chronoPhase: ChronoPhaseState | null = null;
  if (abilities.includes('boss_chrono_zero')) {
    chronoPhase = getChronoArchitectPhase(opts?.serverEpochMs ?? elapsedMs);
    if (chronoPhase.phase !== rt.chronoPhase) {
      rt.chronoPhase = chronoPhase.phase;
      events.push({
        type: 'chrono_shift',
        message:
          chronoPhase.phase === 'fast'
            ? 'Fast Clock! Your Sets deal +40% damage!'
            : 'Chrono Freeze! Clock paused — 3 cards iced!',
      });
      if (chronoPhase.phase === 'freeze') {
        const frozen = applyFrostLocks(curFight, CHRONO_FREEZE_ICED_COUNT);
        curFight = frozen.fight;
        if (frozen.lockedSlots.length > 0) {
          rt.chronoBankedBursts += frozen.lockedSlots.length;
        }
      }
    }
  }

  // 2. Stall Striker (14/18/24s Std · 12/15/20s Chal/BB · +4s Sleepy Sloth) & Void-Maw 2♥ Slam
  if (abilities.includes('stall_striker') || abilities.includes('boss_void_maw')) {
    const stallMs =
      getStallStrikeSeconds(curFight.activeAttributes.length, diff.id, heroId) * 1000;
    const referenceMs = Math.max(curFight.lastMatchAtMs, rt.lastStallStrikeAtMs);
    if (elapsedMs - referenceMs >= stallMs) {
      const strikeHearts = abilities.includes('boss_void_maw') ? 2 : 1;
      const hit = applyLabHeartDamage(curFight, strikeHearts, {
        run: curRun,
        coopMode: opts?.coopMode,
        skipIfCaged: true,
        source: 'stall_striker',
      });
      curFight = hit.fight;
      curRun = hit.run;
      totalHeartsLost += hit.heartsLost;
      totalShieldsBroken += hit.shieldsBroken;
      rt.lastStallStrikeAtMs = elapsedMs;
      events.push({
        type: 'stall_strike',
        message:
          hit.shieldsBroken > 0
            ? 'Shield blocked the Stall Strike!'
            : `Stall Strike hit for ${strikeHearts} heart${strikeHearts > 1 ? 's' : ''}!`,
        heartsDelta: -hit.heartsLost,
      });
    }
  }

  // 3. Board Shrinker (min 6 cards; Hydra min 9 cards)
  if (
    abilities.includes('board_shrinker') ||
    abilities.includes('boss_tri_hydra') ||
    abilities.includes('boss_void_maw')
  ) {
    const intervalSec = abilities.includes('boss_tri_hydra')
      ? 15
      : getBoardShrinkIntervalSeconds(curFight.activeAttributes.length, diff.id);
    const minCards = abilities.includes('boss_tri_hydra') ? HYDRA_MIN_BOARD_SIZE : LAB_MIN_BOARD_SIZE;
    if (elapsedMs - rt.lastShrinkAtMs >= intervalSec * 1000 && curFight.board.length > minCards) {
      const res = shrinkBoardByOne(curFight, minCards);
      curFight = res.fight;
      rt.lastShrinkAtMs = elapsedMs;
      if (res.shrunk) {
        events.push({
          type: 'board_shrink',
          message: `Board shrank to ${curFight.board.length} cards!`,
          affectedSlots: res.removedSlot !== null ? [res.removedSlot] : [],
        });
      }
    }
  }

  // 4. Coin Pickpocket (8¢ every 10s into stolenCoinsPot; spills 2× on KO!)
  if (abilities.includes('coin_pickpocket')) {
    while (elapsedMs - rt.lastPickpocketAtMs >= PICKPOCKET_INTERVAL_MS) {
      rt.lastPickpocketAtMs += PICKPOCKET_INTERVAL_MS;
      const potNow = curFight.stolenCoinsPot ?? 0;
      const room = Math.max(0, PICKPOCKET_MAX_POT - potNow);
      const available = curRun ? Math.min(curRun.coins, PICKPOCKET_STEAL_AMOUNT) : PICKPOCKET_STEAL_AMOUNT;
      const stolen = Math.min(room, available);
      if (stolen > 0) {
        curFight.stolenCoinsPot = potNow + stolen;
        if (curRun) curRun.coins -= stolen;
        totalCoinsStolen += stolen;
        events.push({
          type: 'pickpocket_steal',
          message: `Pickpocket grabbed ${stolen} coins (win to take back double)!`,
          coinsDelta: -stolen,
        });
      }
    }
  }

  // 5. Frost-Locker (stamps calm ice frame on outer cards, obeying Class U cap)
  if (abilities.includes('frost_locker')) {
    const existingFrozen = curFight.board.filter(c => (c.frozen ?? 0) > 0).length;
    if (existingFrozen === 0 && elapsedMs - rt.lastFrostAtMs >= 16000) {
      const locked = applyFrostLocks(curFight, 2);
      curFight = locked.fight;
      rt.lastFrostAtMs = elapsedMs;
      if (locked.lockedSlots.length > 0) {
        events.push({
          type: 'frost_lock',
          message: `${locked.lockedSlots.length} card${locked.lockedSlots.length === 1 ? '' : 's'} froze solid!`,
          affectedSlots: locked.lockedSlots,
        });
      }
    }
  }

  // 6. Bomb Trapper (CHALLENGING & BIG BRAIN ONLY! 0 traps on Standard!)
  if (diff.trapsEnabled && abilities.includes('bomb_trapper')) {
    const maxBombs = curFight.enemy.isBoss
      ? getBossTrapConfig(curFight.enemy.abilityId, diff.id).bombCount
      : diff.trapDensity;

    // Tick existing armed bombs first
    const survivingBombs: ActiveBombTrap[] = [];
    const board = curFight.board.map(c => ({ ...c }));
    for (const bomb of rt.activeBombs) {
      if (elapsedMs - bomb.armedAtMs >= bomb.fuseMs) {
        if (board[bomb.slot]?.id === bomb.cardId) {
          board[bomb.slot] = { ...board[bomb.slot], isTrapBomb: false };
        }
        const hit = applyLabHeartDamage(
          { ...curFight, board },
          1,
          { run: curRun, coopMode: opts?.coopMode, skipIfCaged: true, source: 'bomb_trap' }
        );
        curFight = hit.fight;
        curRun = hit.run;
        totalHeartsLost += hit.heartsLost;
        totalShieldsBroken += hit.shieldsBroken;
        events.push({
          type: 'bomb_explode',
          message:
            hit.shieldsBroken > 0
              ? 'Shield blocked the Bomb explosion!'
              : 'Bomb trap exploded for 1 heart!',
          heartsDelta: -hit.heartsLost,
          affectedSlots: [bomb.slot],
        });
      } else {
        survivingBombs.push(bomb);
      }
    }
    rt.activeBombs = survivingBombs;
    curFight = {
      ...curFight,
      board,
      activeTrapSlots: board.map((c, i) => (c.isTrapBomb || c.isTrapSpike ? i : -1)).filter(i => i >= 0),
    };

    // Plant fresh bombs up to trapDensity (when fight still active)
    if (curFight.status === 'playing' && rt.activeBombs.length < maxBombs) {
      const planted = plantBombTraps(curFight, rt, maxBombs, elapsedMs, diff.id, heroId, rng);
      curFight = planted.fight;
      rt = planted.rt;
      if (planted.plantedSlots.length > 0) {
        events.push({
          type: 'bomb_plant',
          message: `Planted ${planted.plantedSlots.length} Bomb trap! Match a Set to defuse.`,
          affectedSlots: planted.plantedSlots,
        });
      }
    }
  }

  // 7. Spike Trapper (CHALLENGING & BIG BRAIN ONLY! 0 traps on Standard!)
  if (diff.trapsEnabled && abilities.includes('spike_trapper')) {
    const desiredSpikes = curFight.enemy.isBoss
      ? getBossTrapConfig(curFight.enemy.abilityId, diff.id).spikeCount
      : getSpikeCount(diff.id);
    const planted = plantSpikeTraps(curFight, desiredSpikes, diff.id, rng);
    curFight = planted.fight;
    if (planted.plantedSlots.length > 0) {
      events.push({
        type: 'spike_plant',
        message: `Spiked ${planted.plantedSlots.length} cards — steer around them!`,
        affectedSlots: planted.plantedSlots,
      });
    }
  }

  // 8. Boss Phase Roar check (max 1 Roar / 5s cooldown, skips caged Co-Op allies!)
  const hpPct = curFight.foeHp / Math.max(1, curFight.foeMaxHp);
  if (
    curFight.status === 'playing' &&
    hpPct <= 0.5 &&
    elapsedMs - rt.lastRoarAtMs >= ROAR_COOLDOWN_MS &&
    ((abilities.includes('boss_tri_hydra') && !rt.hydraPhase2Triggered) ||
      (abilities.includes('boss_quill_star') && !rt.quillPhase2Triggered))
  ) {
    if (abilities.includes('boss_tri_hydra')) {
      rt.hydraPhase2Triggered = true;
      if (!rt.hydraPrismBarrierBroken) rt.hydraPrismBarrierActive = true;
    }
    if (abilities.includes('boss_quill_star')) {
      rt.quillPhase2Triggered = true;
    }
    rt.lastRoarAtMs = elapsedMs;
    const roarHit = applyLabHeartDamage(curFight, 1, {
      run: curRun,
      coopMode: opts?.coopMode,
      skipIfCaged: true,
      source: 'boss_roar',
    });
    curFight = roarHit.fight;
    curRun = roarHit.run;
    totalHeartsLost += roarHit.heartsLost;
    totalShieldsBroken += roarHit.shieldsBroken;
    events.push({
      type: 'boss_roar',
      message: 'Boss Phase Roar! 4-Trait Surge begins!',
      heartsDelta: -roarHit.heartsLost,
    });
  }

  curFight.enemyRuntime = rt;
  return {
    fight: curFight,
    run: curRun,
    enemyRuntime: rt,
    chronoPhase,
    events,
    heartsLost: totalHeartsLost,
    shieldsBroken: totalShieldsBroken,
    coinsStolen: totalCoinsStolen,
  };
};

// ─── Mistake Resolver (`applyEnemyOnMistake`) ────────────────────────────────

/**
 * Pure mistake handler:
 *  - Heavy Punisher (`2♥`) vs normal (`1♥`) via unified `applyLabHeartDamage` (Shield blocks first!).
 *  - Clock Thief (`-9s` Std / `-12s` Chal & BB; Chrono-Architect Zero always `-12s`; Shield blocks!).
 *  - Board Shrinker (`-1` card down to min 6, protecting Orchard/Cairn/Ball/Chests!).
 */
export const applyEnemyOnMistake = (
  fight: LabFightWithEnemyState,
  difficulty: LabDifficultyId = 'standard',
  opts?: EnemyMistakeOptions
): EnemyMistakeResult => {
  const diff = labDifficulty(difficulty);
  const rt = ensureEnemyRuntime(fight, diff.id);
  let curFight: LabFightWithEnemyState = {
    ...fight,
    mistakes: fight.mistakes + 1,
  };
  let curRun: LabRunState | undefined = opts?.run
    ? { ...opts.run, attrs: { ...opts.run.attrs } }
    : undefined;
  const events: EnemyEvent[] = [];

  const abilities = rt.activeAbilities;
  const isHeavyPunisher = Boolean(
    opts?.heavyPunisher || rt.modifiers.includes('heavy_punisher')
  );
  const mistakeHearts = isHeavyPunisher ? 2 : 1;

  const dmgRes = applyLabHeartDamage(curFight, mistakeHearts, {
    run: curRun,
    coopMode: opts?.coopMode,
    skipIfCaged: true,
    source: isHeavyPunisher ? 'heavy_punisher' : 'mistake',
  });
  curFight = dmgRes.fight;
  curRun = dmgRes.run;

  events.push({
    type: 'mistake_damage',
    message:
      dmgRes.shieldsBroken > 0
        ? 'Shield absorbed the mistake!'
        : isHeavyPunisher
          ? 'Heavy Punisher struck for 2 hearts!'
          : 'Wrong Set cost 1 heart.',
    heartsDelta: -dmgRes.heartsLost,
  });

  // Clock Thief (-9s Std / -12s Chal & BB; Chrono-Architect Zero -12s; Shield blocks!)
  let timeLostMs = 0;
  if (abilities.includes('clock_thief') || abilities.includes('boss_chrono_zero')) {
    if (dmgRes.shieldsBroken === 0) {
      const baseSec = abilities.includes('boss_chrono_zero')
        ? 12
        : getClockThiefSeconds(diff.id);
      const partyDiv = Math.max(1, opts?.partySize ?? 1);
      timeLostMs = Math.round((baseSec * 1000) / partyDiv);
      curFight.timeLeftMs = Math.max(0, curFight.timeLeftMs - timeLostMs);
      events.push({
        type: 'clock_thief',
        message: `Clock Thief stole ${Math.round(timeLostMs / 1000)} seconds!`,
        timeDeltaMs: -timeLostMs,
      });
    }
  }

  // Board Shrinker (-1 card on mistake, min 6!)
  let boardShrunkBy = 0;
  if (abilities.includes('board_shrinker') || abilities.includes('boss_void_maw')) {
    const shrunk = shrinkBoardByOne(curFight, LAB_MIN_BOARD_SIZE);
    curFight = shrunk.fight;
    if (shrunk.shrunk) {
      boardShrunkBy = 1;
      events.push({
        type: 'board_shrink',
        message: `Board shrank to ${curFight.board.length} cards!`,
        affectedSlots: shrunk.removedSlot !== null ? [shrunk.removedSlot] : [],
      });
    }
  }

  curFight.enemyRuntime = rt;
  return {
    fight: curFight,
    run: curRun,
    enemyRuntime: rt,
    heartsLost: dmgRes.heartsLost,
    shieldsBroken: dmgRes.shieldsBroken,
    timeLostMs,
    boardShrunkBy,
    revivedBy: dmgRes.revivedBy,
    tardigradeTriggered: dmgRes.tardigradeTriggered,
    defeated: dmgRes.defeated,
    caged: dmgRes.caged,
    events,
  };
};

// ─── Damage Filter (`applyEnemyDamageFilter`) ────────────────────────────────

/**
 * Pure damage step filter handling:
 *  - Thick Shell: halves steps <30 (Crits smash through!) until a >=90 hit cracks shell for 2 Sets at +25%!
 *  - Color Tax & Nebula Tri-Hydra Heads: ×0.6 on taxed mono-color, +20% on Rainbow!
 *  - Nebula Tri-Hydra Prism Barrier: ×0.5 until shattered by All-Different or Rainbow!
 *  - No-Repeat Mimic (All the Brains): ×0.6 on back-to-back repeated color pattern!
 *  - Viceroy Quill-Star Crystal Quills: -20% damage per intact Quill!
 *  - Chrono-Architect Zero Fast Phase: +40% player damage!
 */
export const applyEnemyDamageFilter = (
  stepDmg: number,
  fight: LabFightWithEnemyState,
  setContext: EnemySetContext
): EnemyDamageFilterResult => {
  const rt = ensureEnemyRuntime(fight);
  const rawDamage = Math.max(0, Math.round(stepDmg));
  let dmg = rawDamage;
  const notes: string[] = [];

  let shellBlocked = false;
  let shellCrackedNow = false;
  let shellBonusApplied = false;
  let colorTaxApplied = false;
  let rainbowBonusApplied = false;
  let mimicPenaltyApplied = false;
  let prismBarrierBlocked = false;
  let prismBarrierShatteredNow = false;
  let chronoBonusApplied = false;
  let crystalReductionPct = 0;

  if (dmg === 0) {
    return {
      damage: 0,
      rawDamage: 0,
      enemyRuntime: rt,
      fight: { ...fight, enemyRuntime: rt },
      shellBlocked,
      shellCrackedNow,
      shellBonusApplied,
      colorTaxApplied,
      rainbowBonusApplied,
      mimicPenaltyApplied,
      prismBarrierBlocked,
      prismBarrierShatteredNow,
      chronoBonusApplied,
      crystalReductionPct,
      notes,
    };
  }

  const abilities = rt.activeAbilities;
  const hasThickShell =
    abilities.includes('thick_shell') || abilities.includes('boss_tri_hydra');

  // 1. Thick Shell (halves <30 unless Crit; >=90 cracks shell for 2 Sets at +25%!)
  if (hasThickShell) {
    if (rt.shellCrackedSetsLeft > 0) {
      dmg = Math.round(dmg * THICK_SHELL_CRACK_BONUS_MULT);
      shellBonusApplied = true;
      notes.push('Cracked Shell +25%');
    } else if (rawDamage >= THICK_SHELL_CRACK_THRESHOLD) {
      rt.shellCrackedSetsLeft = THICK_SHELL_CRACK_SETS;
      rt.shellCrackedThisSet = true;
      shellCrackedNow = true;
      notes.push('Shell Cracked! +25% for 2 Sets');
    } else if (rawDamage < THICK_SHELL_SMALL_HIT_THRESHOLD && !setContext.isCrit) {
      dmg = Math.max(1, Math.round(dmg * 0.5));
      shellBlocked = true;
      notes.push('Thick Shell halved small hit');
    }
  }

  // 2. Color Tax & Nebula Tri-Hydra active head color (×0.6 mono-color tax; +20% Rainbow!)
  const taxedColor =
    rt.colorTaxedColor ??
    (abilities.includes('boss_tri_hydra') ? HYDRA_HEAD_COLORS[rt.hydraHeadIndex] : null);
  if (taxedColor && setContext.matchedCards.length === 3) {
    const allTaxed = setContext.matchedCards.every(c => c.color === taxedColor);
    if (setContext.isRainbow) {
      dmg = Math.round(dmg * COLOR_TAX_RAINBOW_BONUS_MULT);
      rainbowBonusApplied = true;
      notes.push('Rainbow beats Color Tax +20%');
    } else if (allTaxed) {
      dmg = Math.max(1, Math.round(dmg * COLOR_TAX_PENALTY_MULT));
      colorTaxApplied = true;
      notes.push('Color Tax ×0.6');
    }
  }

  // 3. No-Repeat Mimic (All the Brains or modifier: ×0.6 on repeated color pattern)
  const hasMimic =
    abilities.includes('boss_all_brains') || rt.modifiers.includes('no_repeat_mimic');
  if (hasMimic && !setContext.isEcho && setContext.matchedCards.length === 3) {
    const pattern = getColorPatternFromCards(setContext.matchedCards);
    if (rt.lastPlayerColorPattern !== null && pattern !== 'mixed' && pattern === rt.lastPlayerColorPattern) {
      dmg = Math.max(1, Math.round(dmg * NO_REPEAT_MIMIC_PENALTY_MULT));
      mimicPenaltyApplied = true;
      notes.push('Repeat color pattern ×0.6');
    }
  }

  // 4. Nebula Tri-Hydra Prism Barrier (shattered by All-Different or Rainbow!)
  if (abilities.includes('boss_tri_hydra') && rt.hydraPrismBarrierActive && !rt.hydraPrismBarrierBroken) {
    if (setContext.isAllUnique || setContext.isRainbow) {
      rt.hydraPrismBarrierActive = false;
      rt.hydraPrismBarrierBroken = true;
      prismBarrierShatteredNow = true;
      dmg = Math.round(dmg * 1.25);
      notes.push('Prism Barrier shattered! +25%');
    } else {
      dmg = Math.max(1, Math.round(dmg * 0.5));
      prismBarrierBlocked = true;
      notes.push('Prism Barrier ×0.5 (use Rainbow or All-Different)');
    }
  }

  // 5. Viceroy Quill-Star Crystal Quills (-20% per intact Quill)
  if (abilities.includes('boss_quill_star') && rt.activeCrystalQuills > 0) {
    crystalReductionPct = Math.min(60, rt.activeCrystalQuills * 20);
    dmg = Math.max(1, Math.round(dmg * (1 - crystalReductionPct / 100)));
    notes.push(`Crystal Quills −${crystalReductionPct}%`);
  }

  // 6. Chrono-Architect Zero Fast Phase (+40% damage!)
  if (abilities.includes('boss_chrono_zero') && rt.chronoPhase === 'fast') {
    dmg = Math.round(dmg * CHRONO_FAST_DMG_MULT);
    chronoBonusApplied = true;
    notes.push('Fast Clock +40%');
  }

  const nextFight: LabFightWithEnemyState = { ...fight, enemyRuntime: rt };
  return {
    damage: dmg,
    rawDamage,
    enemyRuntime: rt,
    fight: nextFight,
    shellBlocked,
    shellCrackedNow,
    shellBonusApplied,
    colorTaxApplied,
    rainbowBonusApplied,
    mimicPenaltyApplied,
    prismBarrierBlocked,
    prismBarrierShatteredNow,
    chronoBonusApplied,
    crystalReductionPct,
    notes,
  };
};

// ─── Post-Set Resolver (`applyEnemyOnSetResolved`) ───────────────────────────

/**
 * Pure post-Set resolver for enemy abilities & Peak Bosses:
 *  - Defuses Bomb Traps (Challenging/BB), applies Spike hits if a Spiked card was manually matched.
 *  - Thaws Frost-Lock neighbors / AoE hits and awards +15 Card Power on thaw.
 *  - Knocks 12¢ out of Coin Pickpocket on Crits/Blasts; spills 2× pot on KO.
 *  - Chips/cracks 3-hit Crystal Locks & Viceroy Crystal Quills (bursting 10% Boss / 15% Floor HP ÷ partySize).
 *  - Advances Hydra 3-head phases, All-the-Brains counters, Void-Maw staggers, Quill-Star & Draconis phases.
 */
export const applyEnemyOnSetResolved = (
  fight: LabFightWithEnemyState,
  setContext: EnemySetContext,
  rng: () => number = () => 0.5,
  opts?: EnemySetResolvedOptions
): EnemySetResolvedResult => {
  const diff = labDifficulty(opts?.difficulty);
  let rt = ensureEnemyRuntime(fight, diff.id);
  let curFight: LabFightWithEnemyState = {
    ...fight,
    board: fight.board.map(c => ({ ...c })),
  };
  let curRun: LabRunState | undefined = opts?.run
    ? { ...opts.run, attrs: { ...opts.run.attrs } }
    : undefined;
  const events: EnemyEvent[] = [];

  const abilities = rt.activeAbilities;
  const partySize = Math.max(1, setContext.partySize ?? 1);
  const nowMs = opts?.elapsedMs ?? curFight.elapsedMs;
  const foeDead = Boolean(setContext.foeDefeated || curFight.foeHp <= 0);

  let bombsDefused = 0;
  let cardsThawed = 0;
  let pickpocketCoinsReturned = 0;
  let crystalBurstDamage = 0;
  let crystalCoinsEarned = 0;
  let chronoBurstDamage = 0;
  let boardRegrowRequested = 0;
  let gleamCoinsEarned = 0;
  let heartsLost = 0;
  let shieldsBroken = 0;
  let phaseShifted = false;

  // 1. Gleam Warm-Up (+10¢ when matching the glowing card)
  if (
    abilities.includes('gleam_warmup') &&
    rt.gleamSlot !== null &&
    setContext.matchedSlots.includes(rt.gleamSlot)
  ) {
    gleamCoinsEarned = GLEAM_WARMUP_COINS;
    if (curRun) curRun.coins += gleamCoinsEarned;
    // Move gleam to a fresh slot
    rt.gleamSlot = curFight.board.length > 0 ? Math.floor(rng() * curFight.board.length) : null;
    events.push({
      type: 'gleam_bonus',
      message: `Gleam card matched! +${gleamCoinsEarned} coins!`,
      coinsDelta: gleamCoinsEarned,
    });
  }

  // 2. Defuse matched or active Bomb Traps (Challenging/BB ONLY)
  if (diff.trapsEnabled && rt.activeBombs.length > 0) {
    const matchedSlotSet = new Set(setContext.matchedSlots);
    const remainingBombs: ActiveBombTrap[] = [];
    let defusedOneAnySet = false;
    for (const bomb of rt.activeBombs) {
      const directlyMatched = matchedSlotSet.has(bomb.slot);
      if (directlyMatched || !defusedOneAnySet) {
        if (curFight.board[bomb.slot]) {
          curFight.board[bomb.slot] = { ...curFight.board[bomb.slot], isTrapBomb: false };
        }
        bombsDefused += 1;
        defusedOneAnySet = true;
        events.push({
          type: 'bomb_defuse',
          message: 'Bomb Trap defused!',
          affectedSlots: [bomb.slot],
        });
      } else {
        remainingBombs.push(bomb);
      }
    }
    rt.activeBombs = remainingBombs;
  }

  // 3. Spike Trap hit on manual match (Challenging/BB ONLY; Echoes/Mirrors safe!)
  if (diff.trapsEnabled && !setContext.isEcho && !setContext.isMirrorWave) {
    const spikedHits = setContext.matchedCards.filter(c => c.isTrapSpike).length;
    if (spikedHits > 0) {
      const hit = applyLabHeartDamage(curFight, spikedHits, {
        run: curRun,
        coopMode: opts?.coopMode,
        skipIfCaged: true,
        source: 'spike_trap',
      });
      curFight = hit.fight;
      curRun = hit.run;
      heartsLost += hit.heartsLost;
      shieldsBroken += hit.shieldsBroken;
      events.push({
        type: 'spike_hit',
        message:
          hit.shieldsBroken > 0
            ? 'Shield blocked the Spike Trap!'
            : `Spiked card cost ${spikedHits} heart${spikedHits > 1 ? 's' : ''}!`,
        heartsDelta: -hit.heartsLost,
      });
    }
  }

  // 4. Clear Frost-Lock neighbors, Fire/Blast thaws, and countdown frozen Sets (+15 Power on thaw!)
  const aoeSet = new Set(setContext.aoeHitSlots ?? []);
  const thawImmediateByElement =
    (setContext.firesTriggered ?? 0) > 0 || (setContext.blastsTriggered ?? 0) > 0;
  for (let i = 0; i < curFight.board.length; i++) {
    const c = curFight.board[i];
    if ((c.frozen ?? 0) <= 0) continue;
    const neighborMatched = setContext.matchedSlots.some(ms => areGridNeighbors(ms, i));
    const hitByAoE = aoeSet.has(i) && thawImmediateByElement;
    const wiped = (setContext.wipesTriggered ?? 0) > 0;
    const nextFrozen = neighborMatched || hitByAoE || wiped ? 0 : (c.frozen ?? 1) - 1;
    if (nextFrozen <= 0) {
      curFight.board[i] = {
        ...c,
        frozen: 0,
        locked: false,
        thawed: true,
        bonusPoints: (c.bonusPoints ?? 0) + FROST_THAW_POWER_BONUS,
      };
      cardsThawed += 1;
      if (abilities.includes('boss_chrono_zero') && rt.chronoBankedBursts > 0) {
        rt.chronoBankedBursts -= 1;
        const burst = Math.round((CHRONO_FREEZE_BURST_PCT * curFight.foeMaxHp) / partySize);
        chronoBurstDamage += burst;
        curFight.foeHp = Math.max(0, curFight.foeHp - burst);
      }
      events.push({
        type: 'frost_thaw',
        message: `Thawed! That card deals +${FROST_THAW_POWER_BONUS} damage!`,
        affectedSlots: [i],
      });
    } else {
      curFight.board[i] = { ...c, frozen: nextFrozen };
    }
  }

  // 5. Crystal Locks & Viceroy Quill-Star 3-hit cracking
  const hasCrystals =
    abilities.includes('crystal_locks') || abilities.includes('boss_quill_star');
  if (hasCrystals) {
    const isBossQuill = abilities.includes('boss_quill_star');
    const wiped = (setContext.wipesTriggered ?? 0) > 0;
    for (let i = 0; i < curFight.board.length; i++) {
      const c = curFight.board[i];
      if (!c.isCrystalLocked) continue;
      const touched =
        setContext.matchedSlots.includes(i) ||
        setContext.matchedSlots.some(ms => areGridNeighbors(ms, i)) ||
        aoeSet.has(i) ||
        wiped;
      if (!touched) continue;

      const hitsBefore = c.crystalHitsLeft ?? CRYSTAL_LOCK_HITS;
      const nextHits = wiped ? 0 : Math.max(0, hitsBefore - 1);
      if (nextHits <= 0) {
        curFight.board[i] = { ...c, isCrystalLocked: false, crystalHitsLeft: 0, locked: false };
        if (isBossQuill && rt.activeCrystalQuills > 0) {
          rt.activeCrystalQuills -= 1;
        }
        const pct = isBossQuill ? CRYSTAL_BOSS_BURST_PCT : CRYSTAL_FLOOR_BURST_PCT;
        const burst = Math.round((pct * curFight.foeMaxHp) / partySize);
        const coins = isBossQuill ? CRYSTAL_BOSS_COINS : CRYSTAL_FLOOR_COINS;
        crystalBurstDamage += burst;
        crystalCoinsEarned += coins;
        curFight.foeHp = Math.max(0, curFight.foeHp - burst);
        if (curRun) curRun.coins += coins;
        events.push({
          type: 'crystal_shatter',
          message: `Crystal shattered for ${burst} damage and +${coins} coins!`,
          damageDelta: burst,
          coinsDelta: coins,
          affectedSlots: [i],
        });
      } else {
        curFight.board[i] = { ...c, crystalHitsLeft: nextHits };
        events.push({
          type: 'crystal_hit',
          message: `Crystal cracked (${nextHits} hit${nextHits > 1 ? 's' : ''} left)!`,
          affectedSlots: [i],
        });
      }
    }
  }

  // 6. Coin Pickpocket: Crits/Blasts knock 12¢ out; KO spills 2× remaining pot!
  if (abilities.includes('coin_pickpocket')) {
    let pot = curFight.stolenCoinsPot ?? 0;
    if (pot > 0 && (setContext.isCrit || (setContext.blastsTriggered ?? 0) > 0)) {
      const knocked = Math.min(pot, PICKPOCKET_KNOCKOUT_AMOUNT);
      pot -= knocked;
      curFight.stolenCoinsPot = pot;
      pickpocketCoinsReturned += knocked;
      if (curRun) curRun.coins += knocked;
      events.push({
        type: 'pickpocket_knockout',
        message: `Knocked ${knocked} coins loose from Pickpocket!`,
        coinsDelta: knocked,
      });
    }
    if ((foeDead || curFight.foeHp <= 0) && pot > 0) {
      const spill = pot * 2;
      curFight.stolenCoinsPot = 0;
      pickpocketCoinsReturned += spill;
      if (curRun) curRun.coins += spill;
      events.push({
        type: 'pickpocket_spill',
        message: `Pickpocket defeated! Spilled double (${spill} coins)!`,
        coinsDelta: spill,
      });
    }
  }

  // 7. Thick Shell crack countdown (decrement on subsequent manual Sets!)
  if (rt.shellCrackedThisSet) {
    rt.shellCrackedThisSet = false;
  } else if (rt.shellCrackedSetsLeft > 0 && !setContext.isEcho) {
    rt.shellCrackedSetsLeft = Math.max(0, rt.shellCrackedSetsLeft - 1);
  }

  // 8. Record player's color pattern for No-Repeat Mimic / All the Brains
  if (!setContext.isEcho && setContext.matchedCards.length === 3) {
    const pattern = getColorPatternFromCards(setContext.matchedCards);
    if (pattern !== 'mixed') {
      rt.lastPlayerColorPattern = pattern;
    }
  }

  // 9. Boss Phase Threshold Advancements
  const hpPct = curFight.foeHp / Math.max(1, curFight.foeMaxHp);
  const stillAlive = curFight.foeHp > 0 && curFight.status === 'playing';

  // 9a. Nebula Tri-Hydra: 3-Head rotation (Orange / Blue / Purple) + 50% Prism Barrier & 4T Surge
  if (abilities.includes('boss_tri_hydra') && stillAlive) {
    const nextHead: 0 | 1 | 2 = hpPct > 0.66 ? 0 : hpPct > 0.33 ? 1 : 2;
    if (nextHead !== rt.hydraHeadIndex) {
      rt.hydraHeadIndex = nextHead;
      rt.colorTaxedColor = HYDRA_HEAD_COLORS[nextHead];
      phaseShifted = true;
      const headLabel = nextHead === 0 ? 'Orange' : nextHead === 1 ? 'Blue' : 'Purple';
      events.push({
        type: 'boss_phase',
        message: `Tri-Hydra shifted to ${headLabel} Head!`,
      });
    }
    if (hpPct <= 0.5 && !rt.hydraPhase2Triggered) {
      rt.hydraPhase2Triggered = true;
      if (!rt.hydraPrismBarrierBroken) rt.hydraPrismBarrierActive = true;
      curFight.activeAttributes = [...ALL_FOUR_TRAITS];
      curFight.traitShifted = true;
      phaseShifted = true;
      events.push({
        type: 'boss_phase',
        message: 'Prism Barrier raised! Match Rainbow or All-Different to shatter it!',
      });
    }
  }

  // 9b. All the Brains: match 1 Brain card every 3 Sets to stop 1♥ zap; <45% 4T Surge
  if (abilities.includes('boss_all_brains') && stillAlive && !setContext.isEcho) {
    const matchedBrain = setContext.matchedCards.some(c => c.isBrainCard);
    if (matchedBrain) {
      rt.setsSinceBrainMatch = 0;
    } else {
      rt.setsSinceBrainMatch += 1;
      if (rt.setsSinceBrainMatch >= 3) {
        rt.setsSinceBrainMatch = 0;
        const zap = applyLabHeartDamage(curFight, 1, {
          run: curRun,
          coopMode: opts?.coopMode,
          skipIfCaged: true,
          source: 'boss_all_brains',
        });
        curFight = zap.fight;
        curRun = zap.run;
        heartsLost += zap.heartsLost;
        shieldsBroken += zap.shieldsBroken;
        events.push({
          type: 'brain_zap',
          message:
            zap.shieldsBroken > 0
              ? 'Shield blocked the Brain Zap!'
              : 'Missed a Brain card for 3 Sets — zapped for 1 heart!',
          heartsDelta: -zap.heartsLost,
        });
      }
    }
    if (hpPct < 0.45 && !rt.brainsPhase2Triggered) {
      rt.brainsPhase2Triggered = true;
      curFight.activeAttributes = [...ALL_FOUR_TRAITS];
      curFight.traitShifted = true;
      phaseShifted = true;
      events.push({
        type: 'boss_phase',
        message: 'All the Brains unlocked all 4 traits!',
      });
    }
  }

  // 9c. Void-Maw Omega: 75% / 50% / 25% stagger & regrow +2 cards
  if (abilities.includes('boss_void_maw') && stillAlive) {
    const thresholds = [75, 50, 25];
    for (const t of thresholds) {
      if (hpPct * 100 <= t && !rt.voidMawStaggersCrossed.includes(t)) {
        rt.voidMawStaggersCrossed.push(t);
        rt.lastStallStrikeAtMs = nowMs;
        boardRegrowRequested += 2;
        phaseShifted = true;
        events.push({
          type: 'boss_stagger',
          message: `Void-Maw staggered at ${t}% health! Regrow +2 cards!`,
        });
      }
    }
  }

  // 9d. Viceroy Quill-Star: 50% 4T Surge + (Chal/BB ONLY) Bomb every 4 Sets in P2
  if (abilities.includes('boss_quill_star') && stillAlive) {
    if (hpPct <= 0.5 && !rt.quillPhase2Triggered) {
      rt.quillPhase2Triggered = true;
      curFight.activeAttributes = [...ALL_FOUR_TRAITS];
      curFight.traitShifted = true;
      phaseShifted = true;
      events.push({
        type: 'boss_phase',
        message: 'Viceroy Quill-Star unleashed the 4-Trait Surge!',
      });
    }
    if (rt.quillPhase2Triggered && !setContext.isEcho && diff.trapsEnabled) {
      rt.quillSetsInPhase2 += 1;
      if (rt.quillSetsInPhase2 % 4 === 0) {
        const cfg = getBossTrapConfig('boss_quill_star', diff.id);
        const planted = plantBombTraps(curFight, rt, cfg.bombCount, nowMs, diff.id, null, rng);
        curFight = planted.fight;
        rt = planted.rt;
        if (planted.plantedSlots.length > 0) {
          events.push({
            type: 'bomb_plant',
            message: 'Viceroy Quill-Star planted a Bomb trap!',
            affectedSlots: planted.plantedSlots,
          });
        }
      }
    }
  }

  // 9e. Arch-Psychic Draconis: shifts 3-trait triplet every 3 Sets before 50% 4T Surge
  if (abilities.includes('boss_draconis') && stillAlive && !setContext.isEcho) {
    if (hpPct <= 0.5 && !rt.draconisPhase2Triggered) {
      rt.draconisPhase2Triggered = true;
      curFight.activeAttributes = [...ALL_FOUR_TRAITS];
      curFight.traitShifted = true;
      phaseShifted = true;
      events.push({
        type: 'boss_phase',
        message: 'Arch-Psychic Draconis unleashed all 4 traits!',
      });
    } else if (!rt.draconisPhase2Triggered) {
      rt.draconisSetsSinceShift += 1;
      if (rt.draconisSetsSinceShift >= 3) {
        rt.draconisSetsSinceShift = 0;
        const curKey = [...curFight.activeAttributes].sort().join('+');
        const options = DRACONIS_TRIPLETS.filter(t => [...t].sort().join('+') !== curKey);
        const nextTriplet = options[Math.floor(rng() * options.length) % options.length] ?? DRACONIS_TRIPLETS[0];
        curFight.activeAttributes = [...nextTriplet];
        phaseShifted = true;
        events.push({
          type: 'boss_phase',
          message: 'Arch-Psychic Draconis twisted the active traits!',
        });
      }
    }
  }

  curFight.activeTrapSlots = curFight.board
    .map((c, i) => (c.isTrapBomb || c.isTrapSpike ? i : -1))
    .filter(i => i >= 0);
  curFight.enemyRuntime = rt;

  return {
    fight: curFight,
    run: curRun,
    enemyRuntime: rt,
    bombsDefused,
    cardsThawed,
    pickpocketCoinsReturned,
    crystalBurstDamage,
    crystalCoinsEarned,
    chronoBurstDamage,
    boardRegrowRequested,
    gleamCoinsEarned,
    heartsLost,
    shieldsBroken,
    phaseShifted,
    events,
  };
};
