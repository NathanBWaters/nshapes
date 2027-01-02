/**
 * What the foes of Summit Peak do: ten floor foes and six bosses. Pure and deterministic, no React.
 *
 * The one rule of this file: **a foe does what it says (`foeSays.ts`) and nothing more.** Every rule can be seen on the
 * board or on the foe's badge, and every rule has an answer the player can give. `__tests__/labFoeRules.test.ts` plays
 * real fights against each of them.
 *
 *  - Standard never has a Bomb or a Spike.
 *  - Timers stand still while a chain plays, and Sleepy Sloth gets 4 seconds more.
 *  - Ice, Spikes, Bombs and a shrinking board always leave a Set, and never touch the cards that grow.
 *  - The blow that wins costs nothing.
 */
import type { AttributeName, CharacterName } from '@/types';
import { LAB_ENEMY_ABILITY_MAP } from './catalog';
import {
  allValidSetsWithWilds,
  applyBoardShrinkRescue,
  boardSlotsFromArrays,
  boardSlotsToArrays,
  discardDeckCard,
  isCardUnmatchable,
  type LabDeckState,
  type ShrinkRelocation,
} from './deckEngine';
import { labDifficulty } from './difficulty';
import { HERO } from './heroRules';
import type {
  LabCard,
  LabDeckCard,
  LabDifficultyId,
  LabEnemyAbilityId,
  LabEnemyDef,
  LabEnemyMember,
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
/** Floor for enemy board-shrinking abilities (`board_shrinker` & `boss_void_maw`) so compact 9-card Panda boards never deadlock. */
export const BOARD_SHRINKER_MIN_SIZE = 8;
export const LAB_MAX_BOARD_SIZE = 18;

export const PICKPOCKET_INTERVAL_MS = 10000;
export const PICKPOCKET_STEAL_AMOUNT = 8;
export const PICKPOCKET_MAX_POT = 64;

/** A hit is small below this share of the foe's health (`getThickShellSize`). */
export const THICK_SHELL_SHARE = 0.012;
export const THICK_SHELL_MIN = 30;

/** Tri-Hydra: three heads, three colors. A Rainbow hits them all. */
export const HYDRA_RAINBOW_MULT = 1.3;
export const HYDRA_OTHER_MULT = 0.85;

/** Shared with the room server (`COOP_CHRONO_CYCLE_MS`): 14 seconds fast, then 8 seconds stopped. */
export const CHRONO_CYCLE_MS = 22000;
export const CHRONO_FAST_MS = 14000;
export const CHRONO_FAST_CLOCK_SPEED = 1.75;
export const CHRONO_FAST_DMG_MULT = 1.4;

export const FROST_THAW_POWER_BONUS = 15;
export const FROST_LOCK_SETS = 2;
export const FROST_EVERY_MS = 16000;
export const CRYSTAL_LOCK_HITS = 3;
export const CRYSTAL_BURST_PCT = 0.10;
export const QUILL_BLOCK_PCT = 20;

/** All the Brains: this many Brain cards are always on the board, and one is due every 3 Sets. */
export const BRAIN_CARDS = 2;
export const BRAIN_EVERY_SETS = 3;
export const DRACONIS_EVERY_SETS = 3;

const DRACONIS_TRIPLETS: readonly (readonly AttributeName[])[] = [
  ['shape', 'color', 'number'],
  ['shape', 'color', 'shading'],
  ['shape', 'number', 'shading'],
  ['color', 'number', 'shading'],
];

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

/** What a foe remembers during a fight (JSON, so a saved climb and a retry keep it). */
export interface LabEnemyRuntimeState {
  activeAbilities: LabEnemyAbilityId[];
  lastTickMs: number;
  lastStallStrikeAtMs: number;
  lastShrinkAtMs: number;
  lastPickpocketAtMs: number;
  lastFrostAtMs: number;
  /** Bombs on the board. Always empty on Standard. */
  activeBombs: ActiveBombTrap[];
  /** All the Brains: Sets since the last Brain. */
  setsSinceBrainMatch: number;
  /** Viceroy Quill-Star: crystals still on the board. */
  activeCrystalQuills: number;
  /** Void-Maw: the shares of its health (75, 50, 25) where it already gave 2 cards back. */
  voidMawStaggersCrossed: number[];
  /** Draconis: Sets since the traits last changed. */
  draconisSetsSinceShift: number;
  chronoPhase: 'fast' | 'freeze';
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
    | 'pickpocket_spill'
    | 'frost_lock'
    | 'frost_thaw'
    | 'bomb_plant'
    | 'bomb_defuse'
    | 'bomb_explode'
    | 'spike_plant'
    | 'spike_hit'
    | 'clock_thief'
    | 'crystal_hit'
    | 'crystal_shatter'
    | 'boss_phase'
    | 'boss_stagger'
    | 'brain_zap'
    | 'chrono_shift'
    | 'mistake_damage'
    | 'squad_member_ko';
  message: string;
  heartsDelta?: number;
  coinsDelta?: number;
  damageDelta?: number;
  timeDeltaMs?: number;
  affectedSlots?: number[];
  /** Which ability (and therefore which squad member on multi-foe waves) caused this event. */
  byAbility?: LabEnemyAbilityId;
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
  /** Optional card IDs matched / hit by AoE so gravity/sorting never desyncs Bomb, Frost, or Crystal resolution. */
  matchedCardIds?: readonly string[];
  aoeHitCardIds?: readonly string[];
  heroId?: CharacterName | null;
  partySize?: number;
  foeDefeated?: boolean;
  /** A Brain card was matched, by hand or by an Echo. */
  brainMatched?: boolean;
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
  /** Optional in-fight deck state so `shrinkBoardByOne` returns evicted cards to `discardPile` with 0 leaks. */
  deckState?: LabDeckState;
  /** Optional active Crimson Dare runtime so trap slots stay synced across board shrinks. */
  dareRuntime?: {
    lethalTrap?: { slot: number; cardId: string } | null;
    bombedChest?: { slot: number; cardId: string } | null;
  };
}

export interface EnemyTickResult {
  fight: LabFightWithEnemyState;
  run?: LabRunState;
  enemyRuntime: LabEnemyRuntimeState;
  deckState?: LabDeckState;
  relocations?: ShrinkRelocation[];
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
  deckState?: LabDeckState;
  dareRuntime?: {
    lethalTrap?: { slot: number; cardId: string } | null;
    bombedChest?: { slot: number; cardId: string } | null;
  };
}

export interface EnemyMistakeResult {
  fight: LabFightWithEnemyState;
  run?: LabRunState;
  enemyRuntime: LabEnemyRuntimeState;
  deckState?: LabDeckState;
  relocations?: ShrinkRelocation[];
  heartsLost: number;
  shieldsBroken: number;
  timeLostMs: number;
  revivedBy: 'phoenix-feather' | 'nine-lives' | null;
  defeated: boolean;
  caged: boolean;
  events: EnemyEvent[];
}

export interface EnemyDamageFilterResult {
  damage: number;
  /** What the foe did to this hit, in a few words, or null when it did nothing. */
  note: string | null;
  /** Which of its habits did it. */
  by?: LabEnemyAbilityId;
}

export interface EnemySetResolvedOptions {
  difficulty?: LabDifficultyId | null;
  run?: LabRunState;
  coopMode?: boolean;
  elapsedMs?: number;
  /** The trait the hero lives from: Draconis never takes that one away. */
  keepTrait?: AttributeName | null;
  /** Minimum `foeHp` preserved by surviving squad members behind the current front foe (1-KO-per-Set cap!). */
  squadFloor?: number;
  /** Ability ID of the current front foe so a mid-wave KO silences its death-blow punishments and spills Pickpocket coins. */
  currentTargetAbility?: LabEnemyAbilityId | null;
}

export interface EnemySetResolvedResult {
  fight: LabFightWithEnemyState;
  run?: LabRunState;
  enemyRuntime: LabEnemyRuntimeState;
  bombsDefused: number;
  cardsThawed: number;
  pickpocketCoinsReturned: number;
  crystalBurstDamage: number;
  boardRegrowRequested: number;
  heartsLost: number;
  shieldsBroken: number;
  /** Draconis: the traits that count from now on. The engine deals the board for them. */
  traitsNow: AttributeName[] | null;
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

export const isClassU = (card: LabCard): boolean => isCardUnmatchable(card);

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
  if (
    card.isGoldenBall ||
    card.isTrapBomb ||
    card.isTrapSpike ||
    card.isBombedChest ||
    card.isCursedChest ||
    card.isBrainCard ||
    card.isGleam ||
    card.isGleamCard ||
    card.isCrystalLocked ||
    // Mirror Splitter, Weapon Marks/Piñatas, Wilds, and stamped / Retrigger cards: a Frost lock or trap would hide their badge or trait.
    // Intentionally keep generic `stickyCharges` unprotected so full-board Sticky (`field-stone:B`) never starves enemy traps.
    card.marked ||
    card.magnet ||
    Boolean(card.bounty) ||
    card.isMirrorSplitter ||
    card.isWild ||
    Boolean(card.wildMask && Object.values(card.wildMask).some(Boolean)) ||
    Boolean(card.stamps && card.stamps.length > 0) ||
    (card.retriggerCount ?? 0) > 0
  ) {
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
      isClassU(c) ||
      (excludePredicate ? excludePredicate(c) : false);
    return blocked ? { ...c, locked: true } : c;
  });
  return allValidSetsWithWilds(playable, activeAttributes).length > 0;
};

const areGridNeighbors = (slotA: number, slotB: number, cols = LAB_GRID_COLS): boolean => {
  if (slotA === slotB || slotA < 0 || slotB < 0) return false;
  const rA = Math.floor(slotA / cols);
  const cA = slotA % cols;
  const rB = Math.floor(slotB / cols);
  const cB = slotB % cols;
  return Math.abs(rA - rB) + Math.abs(cA - cB) === 1;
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
    return { spawnsBombs: true, bombCount: 1, spawnsSpikes: false, spikeCount: 0 };
  }
  if (bossAbilityId === 'boss_chrono_zero' && density === 2) {
    return { spawnsBombs: true, bombCount: 1, spawnsSpikes: false, spikeCount: 0 };
  }
  return { spawnsBombs: false, bombCount: 0, spawnsSpikes: false, spikeCount: 0 };
};

/**
 * Resolves all active enemy abilities for a fight under the given difficulty.
 *  - Multi-foe Endless waves (Floor 7+): runs EVERY squad member's ability simultaneously!
 *  - Single-foe Floors 1–6: adds Challenging/Big Brain boss traps & Big Brain paired elite combos.
 * HARD INVARIANT: Standard difficulty ALWAYS filters out ALL trap abilities (`bomb_trapper`,
 * `spike_trapper`, and every boss trap spawn) — Standard ALWAYS has 0 traps!
 */
export const getActiveEnemyAbilities = (
  enemy: Pick<LabEnemyDef, 'abilityId' | 'ability' | 'isBoss' | 'isElite' | 'squad'> | null | undefined,
  difficulty?: LabDifficultyId | null
): LabEnemyAbilityId[] => {
  if (!enemy) return [];
  const diff = labDifficulty(difficulty);
  const abilities: LabEnemyAbilityId[] = [];
  const pushUnique = (id: LabEnemyAbilityId | undefined) => {
    if (!id) return;
    if (!abilities.includes(id)) abilities.push(id);
  };

  if (enemy.squad && enemy.squad.length > 1) {
    for (const member of enemy.squad) {
      pushUnique(member.abilityId);
    }
  } else {
    const primary = enemy.abilityId ?? enemy.ability?.id;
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
  const isStd = !labDifficulty(difficulty).trapsEnabled;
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

/** Seconds to match the Bomb. It has to be that card, so there is more time than for any Set. */
export const getBombFuseSeconds = (
  activeTraitCount: number,
  difficulty?: LabDifficultyId | null,
  heroId?: CharacterName | null
): number => {
  const isBB = labDifficulty(difficulty).id === 'big_brain';
  const traits = Math.max(2, Math.min(4, Math.floor(activeTraitCount)));
  const base = isBB
    ? traits <= 2 ? 16 : traits === 3 ? 20 : 26
    : traits <= 2 ? 18 : traits === 3 ? 24 : 30;
  return base + (heroId === 'Sleepy Sloth' ? HERO.slothStallBufferMs / 1000 : 0);
};

/** Below this, a hit bounces off a thick shell: it grows with the foe, or it would mean nothing from floor 3 on. */
export const getThickShellSize = (enemy: Pick<LabEnemyDef, 'hp'>): number => {
  const raw = Math.max(THICK_SHELL_MIN, enemy.hp * THICK_SHELL_SHARE);
  const step = raw < 100 ? 5 : raw < 1000 ? 50 : 500;
  return Math.max(THICK_SHELL_MIN, Math.round(raw / step) * step);
};

/** What a card that thawed deals on top. */
export const getThawBonus = (floor: number): number => FROST_THAW_POWER_BONUS * Math.max(1, Math.min(6, Math.floor(floor)));

/** Seconds a mistake costs against a Clock Thief. */
export const getClockThiefSeconds = (difficulty?: LabDifficultyId | null): number => (labDifficulty(difficulty).trapsEnabled ? 8 : 6);

/** Cards a Spike Trapper keeps spiked. */
export const getSpikeCount = (difficulty?: LabDifficultyId | null): number => (labDifficulty(difficulty).trapDensity === 2 ? 3 : 2);

/** Trait-scaled Board Shrink interval in seconds (Std 14/17/20s · Chal/BB 12/14/17s). */
export const getBoardShrinkIntervalSeconds = (
  activeTraitCount: number,
  difficulty?: LabDifficultyId | null
): number => {
  const isStd = !labDifficulty(difficulty).trapsEnabled;
  const traits = Math.max(2, Math.min(4, Math.floor(activeTraitCount)));
  if (isStd) {
    return traits <= 2 ? 14 : traits === 3 ? 17 : 20;
  }
  return traits <= 2 ? 12 : traits === 3 ? 14 : 17;
};

/** Chrono-Architect Zero: 14 seconds of a clock that runs almost twice as fast (and +40% damage), then 8 seconds of no clock at all. */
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

// ─── Multi-Foe Sequential HP & Knockout Helpers ──────────────────────────────

/** Splits a wave's total HP across a multi-foe squad (Bosses get 1.5× share; exact sum === totalMaxHp). */
export const computeSquadMaxHps = (
  squad: readonly Pick<LabEnemyMember, 'isBoss'>[],
  totalMaxHp: number
): number[] => {
  const safeTotal = Math.max(1, Math.round(totalMaxHp));
  const count = squad.length;
  if (count <= 1) return [safeTotal];
  const weights = squad.map(m => (m.isBoss ? 1.5 : 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const step = safeTotal >= 5000 ? 50 : 1;
  const out: number[] = [];
  let allocated = 0;
  for (let i = 0; i < count - 1; i++) {
    const remainingSlots = count - 1 - i;
    const raw = (safeTotal * weights[i]) / totalWeight;
    const rounded = step > 1 ? Math.round(raw / step) * step : Math.round(raw);
    const maxAllowed = Math.max(1, safeTotal - allocated - remainingSlots);
    const hp = Math.max(1, Math.min(maxAllowed, rounded));
    out.push(hp);
    allocated += hp;
  }
  out.push(Math.max(1, safeTotal - allocated));
  return out;
};

/** Combined HP of all enemies standing behind `squadIndex` (the overkill floor for 1-KO-per-Set!). */
export const computeSquadBehindFloor = (
  fight: Pick<LabFightState, 'squadHps' | 'squadIndex'> & { foeHp?: number }
): number => {
  if (!fight.squadHps || fight.squadHps.length <= 1) return 0;
  const idx = Math.max(0, Math.min(fight.squadHps.length - 1, fight.squadIndex ?? 0));
  let sum = 0;
  for (let i = idx + 1; i < fight.squadHps.length; i++) {
    sum += Math.max(0, Math.round(fight.squadHps[i]));
  }
  return typeof fight.foeHp === 'number' && Number.isFinite(fight.foeHp)
    ? Math.min(Math.max(0, Math.round(fight.foeHp)), sum)
    : sum;
};

/**
 * Strips one knocked-out squad member's ability and lingering board-only hazards cleanly,
 * advancing `squadIndex` to the next surviving foe!
 */
export const knockOutSquadMember = (
  fight: LabFightWithEnemyState,
  memberIndex: number,
  deck?: readonly LabDeckCard[],
  difficulty?: LabDifficultyId | null
): {
  fight: LabFightWithEnemyState;
  enemyRuntime: LabEnemyRuntimeState;
  event: EnemyEvent | null;
  nextMember: LabEnemyMember | null;
} => {
  const squad = fight.enemy.squad;
  const rt = ensureEnemyRuntime(fight, difficulty ?? null);
  if (!squad || squad.length <= 1 || memberIndex < 0 || memberIndex >= squad.length - 1) {
    return { fight, enemyRuntime: rt, event: null, nextMember: null };
  }

  const defeated = squad[memberIndex];
  const nextIdx = memberIndex + 1;
  const nextMember = squad[nextIdx] ?? null;
  const survivingAbilities = new Set<LabEnemyAbilityId>(
    squad.slice(nextIdx).map(m => m.abilityId)
  );
  const removedAbility = defeated.abilityId;
  const nextActiveAbilities = rt.activeAbilities.filter(
    id => id !== removedAbility || survivingAbilities.has(id)
  );

  const deckSpikeIds = new Set<string>(
    (deck ?? []).filter(c => c.isTrapSpike).map(c => c.id)
  );

  let boardChanged = false;
  const nextBoard = fight.board.map(c => {
    let next = c;
    if (
      (removedAbility === 'crystal_locks' || removedAbility === 'boss_quill_star') &&
      !survivingAbilities.has('crystal_locks') &&
      !survivingAbilities.has('boss_quill_star') &&
      next.isCrystalLocked
    ) {
      next = { ...next, isCrystalLocked: false, crystalHitsLeft: 0, locked: (next.frozen ?? 0) > 0 };
      boardChanged = true;
    }
    if (removedAbility === 'bomb_trapper' && !survivingAbilities.has('bomb_trapper') && next.isTrapBomb) {
      next = { ...next, isTrapBomb: false };
      boardChanged = true;
    }
    if (
      removedAbility === 'spike_trapper' &&
      !survivingAbilities.has('spike_trapper') &&
      next.isTrapSpike &&
      !(next.deckCardId && deckSpikeIds.has(next.deckCardId))
    ) {
      next = { ...next, isTrapSpike: false };
      boardChanged = true;
    }
    if (removedAbility === 'boss_all_brains' && !survivingAbilities.has('boss_all_brains') && next.isBrainCard) {
      next = { ...next, isBrainCard: false };
      boardChanged = true;
    }
    return next;
  });

  const nextRt: LabEnemyRuntimeState = {
    ...rt,
    activeAbilities: nextActiveAbilities,
    ...(removedAbility === 'bomb_trapper' && !survivingAbilities.has('bomb_trapper')
      ? { activeBombs: [] }
      : {}),
    ...(removedAbility === 'boss_quill_star' && !survivingAbilities.has('boss_quill_star')
      ? { activeCrystalQuills: 0 }
      : {}),
    ...(removedAbility === 'boss_all_brains' && !survivingAbilities.has('boss_all_brains')
      ? { setsSinceBrainMatch: 0 }
      : {}),
    ...(removedAbility === 'boss_chrono_zero' && !survivingAbilities.has('boss_chrono_zero')
      ? { chronoPhase: 'fast' as const }
      : {}),
  };

  const finalBoard = boardChanged ? nextBoard : fight.board;
  const nextActiveTraps = finalBoard
    .map((c, i) => (c.isTrapBomb || c.isTrapSpike || c.isBombedChest ? i : -1))
    .filter(i => i >= 0);

  const nextSquadHps = fight.squadHps ? [...fight.squadHps] : undefined;
  if (nextSquadHps) nextSquadHps[memberIndex] = 0;

  const nextFight: LabFightWithEnemyState = {
    ...fight,
    board: finalBoard,
    activeTrapSlots: nextActiveTraps,
    squadIndex: nextIdx,
    ...(nextSquadHps ? { squadHps: nextSquadHps } : {}),
    enemyAbilityId: nextMember?.abilityId ?? fight.enemyAbilityId,
    enemyRuntime: nextRt,
  };

  const remaining = squad.length - nextIdx;
  const event: EnemyEvent = {
    type: 'squad_member_ko',
    message: `${defeated.name} KO! ${remaining} ${remaining === 1 ? 'foe' : 'foes'} left!`,
    byAbility: defeated.abilityId,
  };

  return { fight: nextFight, enemyRuntime: nextRt, event, nextMember };
};

/**
 * Reconciles `squadHps` / `squadIndex` / active abilities from an external total HP override
 * (Co-Op server HP sync, debug HP setter, or `/dev/lab?hp=1`).
 */
export const syncSquadHpFromTotal = (
  fight: LabFightWithEnemyState,
  nextTotalHp: number,
  nextTotalMaxHp?: number,
  deck?: readonly LabDeckCard[],
  difficulty?: LabDifficultyId | null
): { fight: LabFightWithEnemyState; knockedOut: LabEnemyMember[] } => {
  const squad = fight.enemy.squad;
  const safeMax = Math.max(1, Math.round(nextTotalMaxHp ?? fight.foeMaxHp));
  const safeTotal = Math.max(0, Math.min(safeMax, Math.round(nextTotalHp)));
  if (!squad || squad.length <= 1) {
    return {
      fight: { ...fight, foeHp: safeTotal, foeMaxHp: safeMax },
      knockedOut: [],
    };
  }

  const maxHps =
    fight.squadMaxHps && fight.squadMaxHps.length === squad.length && safeMax === fight.foeMaxHp
      ? [...fight.squadMaxHps]
      : computeSquadMaxHps(squad, safeMax);

  // Fill remaining HP from back to front so earlier members drain to 0 first!
  const nextHps = new Array<number>(squad.length).fill(0);
  let rem = safeTotal;
  for (let i = squad.length - 1; i >= 0; i--) {
    const take = Math.min(maxHps[i], rem);
    nextHps[i] = take;
    rem -= take;
  }

  const prevIdx = Math.max(0, Math.min(squad.length - 1, fight.squadIndex ?? 0));
  let nextIdx = nextHps.findIndex(hp => hp > 0);
  if (nextIdx < 0) nextIdx = squad.length - 1;

  let curFight: LabFightWithEnemyState = {
    ...fight,
    foeHp: safeTotal,
    foeMaxHp: safeMax,
    squadMaxHps: maxHps,
    squadHps: nextHps,
  };
  const knockedOut: LabEnemyMember[] = [];

  for (let i = prevIdx; i < nextIdx; i++) {
    knockedOut.push(squad[i]);
    const koRes = knockOutSquadMember(curFight, i, deck, difficulty);
    curFight = {
      ...koRes.fight,
      foeHp: safeTotal,
      foeMaxHp: safeMax,
      squadMaxHps: maxHps,
      squadHps: nextHps,
    };
  }

  curFight = {
    ...curFight,
    squadIndex: nextIdx,
    enemyAbilityId: squad[nextIdx]?.abilityId ?? curFight.enemyAbilityId,
  };

  return { fight: curFight, knockedOut };
};

// ─── Runtime State Initialization ────────────────────────────────────────────

export const createEnemyRuntimeState = (enemy: LabEnemyDef, difficulty?: LabDifficultyId | null): LabEnemyRuntimeState => {
  const activeAbilities = getActiveEnemyAbilities(enemy, difficulty);
  return {
    activeAbilities,
    lastTickMs: 0,
    lastStallStrikeAtMs: 0,
    lastShrinkAtMs: 0,
    lastPickpocketAtMs: 0,
    lastFrostAtMs: -999999,
    activeBombs: [],
    setsSinceBrainMatch: 0,
    activeCrystalQuills: activeAbilities.includes('boss_quill_star') ? 3 : 0,
    voidMawStaggersCrossed: [],
    draconisSetsSinceShift: 0,
    chronoPhase: 'fast',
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
        activeBombs: [],
        voidMawStaggersCrossed: [...fight.enemyRuntime.voidMawStaggersCrossed],
      };
    }
    return {
      ...fight.enemyRuntime,
      activeAbilities: [...fight.enemyRuntime.activeAbilities],
      activeBombs: fight.enemyRuntime.activeBombs.map(b => ({ ...b })),
      voidMawStaggersCrossed: [...fight.enemyRuntime.voidMawStaggersCrossed],
    };
  }
  return createEnemyRuntimeState(fight.enemy, difficulty);
};

/**
 * Bombs are followed by card, not by place: sorting, shrinking or refilling the board moves cards about, and a bomb left
 * behind would sit there for ever without a clock.
 */
const followBombs = (board: readonly LabCard[], bombs: readonly ActiveBombTrap[]): ActiveBombTrap[] =>
  bombs.flatMap(b => {
    const at = board.findIndex(c => c.id === b.cardId);
    if (at >= 0) return board[at].isTrapBomb ? [{ ...b, slot: at }] : [];
    // The same card under a new id (its look was changed so that a Set is there).
    return board[b.slot]?.isTrapBomb ? [{ ...b, cardId: board[b.slot].id }] : [];
  });

/** The card the foe is asking for. The board is always dealt so that a Set with it exists. */
export const foeTargetSlot = (fight: LabFightWithEnemyState): number | null => {
  const bomb = fight.board.findIndex(c => c.isTrapBomb && !isClassU(c));
  if (bomb >= 0) return bomb;
  const brain = fight.board.findIndex(c => c.isBrainCard && !isClassU(c));
  return brain >= 0 ? brain : null;
};

/** The foe's own cards (2 Brains, 1 shiny card) are always there: put back what was matched or burned, on cards that make a Set. */
export const keepFoeCards = (
  board: readonly LabCard[],
  abilities: readonly LabEnemyAbilityId[],
  fight: LabFightState,
  rng: () => number
): LabCard[] => {
  const out = board.map(c => ({ ...c }));
  const keep = (flag: 'isBrainCard' | 'isGleam', count: number) => {
    let missing = count - out.filter(c => c[flag]).length;
    if (missing <= 0) return;
    const inSet = new Set(allValidSetsWithWilds(out.map(c => (isClassU(c) ? { ...c, locked: true } : c)), fight.activeAttributes).flat().map(idx => out[idx].id));
    const free = out.map((_, i) => i).filter(i => !isClassU(out[i]) && !isProtectedTargetSlot({ ...fight, board: out }, i));
    const pool = [free.filter(i => inSet.has(out[i].id)), free.filter(i => !inSet.has(out[i].id))];
    for (const from of pool) while (missing > 0 && from.length > 0) {
      const at = from.splice(Math.floor(rng() * from.length) % from.length, 1)[0];
      out[at] = { ...out[at], [flag]: true };
      missing -= 1;
    }
  };
  if (abilities.includes('boss_all_brains')) keep('isBrainCard', BRAIN_CARDS);
  if (abilities.includes('gleam_warmup')) keep('isGleam', 1);
  return out;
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
      freeBlastsGranted: 0,
      bonusDamagePctGranted: 0,
      defeated: false,
      caged: Boolean(nextFight.caged),
    };
  }

  let shieldsBroken = 0;
  let remaining = dmg;
  const hasBulwarkBash = Boolean(nextRun?.relics.includes('bulwark-bash'));
  if (!opts?.pierceShields && nextFight.shields > 0) {
    if (hasBulwarkBash) {
      // Shield Bash con: getting hit removes ALL Shields (still absorbs up to `shieldsBroken` damage!).
      shieldsBroken = nextFight.shields;
      nextFight.shields = 0;
      remaining = Math.max(0, remaining - shieldsBroken);
    } else {
      shieldsBroken = Math.min(nextFight.shields, remaining);
      nextFight.shields -= shieldsBroken;
      remaining -= shieldsBroken;
    }
  } else if (hasBulwarkBash && nextFight.shields > 0) {
    shieldsBroken = nextFight.shields;
    nextFight.shields = 0;
  }

  if (remaining <= 0) {
    return {
      fight: nextFight,
      run: nextRun,
      shieldsBroken,
      heartsLost: 0,
      revivedBy: null,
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
    freeBlastsGranted,
    bonusDamagePctGranted,
    defeated,
    caged,
  };
};

// ─── Safe Board Mutation Helpers (Shrink, Frost, Bomb, Spike) ────────────────

/**
 * Safely shrinks the board by 1 card from the highest index via `applyBoardShrinkRescue`:
 *  - Protects & relocates Orchard, Cairn, Ball, Chests, Bombs, Spikes, Gleam, and Brain cards.
 *  - Deducts 50% flowed Spot Power from newly dormant slots (0 grow->shrink cloning).
 *  - Returns evicted cards to `deckState.discardPile` when `deckState` is supplied (0 deck leaks).
 *  - Keeps `activeBombs` and `dareRuntime` trap slots in lockstep with relocated cards!
 */
const shrinkBoardByOne = (
  fight: LabFightWithEnemyState,
  rt: LabEnemyRuntimeState,
  minCards: number,
  opts?: {
    deckState?: LabDeckState;
    dareRuntime?: {
      lethalTrap?: { slot: number; cardId: string } | null;
      bombedChest?: { slot: number; cardId: string } | null;
    };
  }
): {
  fight: LabFightWithEnemyState;
  rt: LabEnemyRuntimeState;
  deckState?: LabDeckState;
  relocations: ShrinkRelocation[];
  shrunk: boolean;
  removedSlot: number | null;
} => {
  if (fight.board.length <= minCards) {
    return { fight, rt, deckState: opts?.deckState, relocations: [], shrunk: false, removedSlot: null };
  }
  const removedIdx = fight.board.length - 1;
  const targetSize = Math.max(minCards, removedIdx);
  const slotsBefore = boardSlotsFromArrays(
    fight.slotPower,
    fight.boardSlotStamps,
    fight.board.length
  );
  const rescue = applyBoardShrinkRescue(
    fight.board,
    slotsBefore,
    fight.connections,
    targetSize,
    fight.cairnSlot
  );
  const board = rescue.board;
  const { slotPower, boardSlotStamps } = boardSlotsToArrays(rescue.boardSlots);
  const relocByFrom = new Map<number, number>(
    rescue.relocations.map(r => [r.fromSlot, r.toSlot])
  );

  // Sync card-attached fight pointers
  let hiddenChestSlot = fight.hiddenChestSlot;
  if (hiddenChestSlot !== undefined && hiddenChestSlot !== null) {
    if (relocByFrom.has(hiddenChestSlot)) {
      hiddenChestSlot = relocByFrom.get(hiddenChestSlot)!;
    } else if (hiddenChestSlot >= board.length) {
      hiddenChestSlot = board.length > 0 ? Math.max(0, board.length - 1) : null;
    }
  }
  const liveBallIdx = board.findIndex(
    c => Boolean(c.isGoldenBall) || (fight.goldenBallCardId ? c.id === fight.goldenBallCardId : false)
  );
  const goldenBallSlot =
    liveBallIdx >= 0
      ? liveBallIdx
      : fight.goldenBallSlot !== undefined && fight.goldenBallSlot !== null && fight.goldenBallSlot < board.length
        ? fight.goldenBallSlot
        : null;
  const liveEggIdx = board.findIndex(c => Boolean(c.goldenEgg || c.orchardKind === 'golden_egg'));
  const goldenEggSlot =
    liveEggIdx >= 0
      ? liveEggIdx
      : fight.goldenEggSlot !== undefined && fight.goldenEggSlot !== null && fight.goldenEggSlot < board.length
        ? fight.goldenEggSlot
        : null;

  // Sync enemyRuntime `activeBombs` & `activeCrystalQuills`
  const nextActiveBombs: ActiveBombTrap[] = [];
  for (const bomb of rt.activeBombs) {
    const byId = board.findIndex(c => c.id === bomb.cardId);
    if (byId >= 0) {
      nextActiveBombs.push({ ...bomb, slot: byId });
    } else if (relocByFrom.has(bomb.slot)) {
      const moved = relocByFrom.get(bomb.slot)!;
      if (moved < board.length) nextActiveBombs.push({ ...bomb, slot: moved });
    } else if (bomb.slot < board.length && board[bomb.slot]?.isTrapBomb) {
      nextActiveBombs.push(bomb);
    }
  }

  // Sync Crimson Dare trap slots when supplied
  const dareObj = opts?.dareRuntime;
  if (dareObj) {
    if (dareObj.lethalTrap) {
      const byId = board.findIndex(c => c.id === dareObj.lethalTrap!.cardId);
      if (byId >= 0) {
        dareObj.lethalTrap.slot = byId;
      } else if (relocByFrom.has(dareObj.lethalTrap.slot)) {
        dareObj.lethalTrap.slot = relocByFrom.get(dareObj.lethalTrap.slot)!;
      }
    }
    if (dareObj.bombedChest) {
      const byId = board.findIndex(c => c.id === dareObj.bombedChest!.cardId);
      if (byId >= 0) {
        dareObj.bombedChest.slot = byId;
      } else if (relocByFrom.has(dareObj.bombedChest.slot)) {
        dareObj.bombedChest.slot = relocByFrom.get(dareObj.bombedChest.slot)!;
      }
    }
  }

  // Return evicted cards cleanly to `deckState.discardPile` so 0 deck cards leak out of circulation!
  const activeDeckState =
    opts?.deckState ?? (fight as LabFightWithEnemyState & { deckState?: LabDeckState }).deckState;
  let nextDeckState = activeDeckState;
  if (nextDeckState) {
    for (const evicted of rescue.evictedCards) {
      nextDeckState = discardDeckCard(nextDeckState, evicted);
    }
  }

  const nextActiveTraps = board
    .map((c, i) => (c.isTrapBomb || c.isTrapSpike || c.isBombedChest ? i : -1))
    .filter(i => i >= 0);

  const nextRt: LabEnemyRuntimeState = {
    ...rt,
    activeBombs: nextActiveBombs,
    ...(rt.activeAbilities.includes('boss_quill_star')
      ? { activeCrystalQuills: board.filter(c => c.isCrystalLocked).length }
      : null),
  };

  const nextFight: LabFightWithEnemyState = {
    ...fight,
    board,
    slotPower,
    boardSlotStamps,
    cairnSlot: rescue.cairnSlot,
    connections: rescue.activeLinks,
    hiddenChestSlot,
    goldenBallSlot,
    goldenEggSlot,
    activeTrapSlots: nextActiveTraps,
    ...(nextDeckState && 'deckState' in fight ? { deckState: nextDeckState } : null),
  };

  return {
    fight: nextFight,
    rt: nextRt,
    deckState: nextDeckState,
    relocations: rescue.relocations,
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
  const activeBombs = followBombs(board, rt.activeBombs);
  const plantedSlots: number[] = [];

  if (activeBombs.length >= maxBombs) {
    return { fight, rt: { ...rt, activeBombs }, plantedSlots };
  }

  const sets = allValidSetsWithWilds(
    board.map(c => (isClassU(c) ? { ...c, locked: true } : c)),
    fight.activeAttributes
  );
  const solvableCardIds = new Set<string>();
  for (const s of sets) {
    for (const idx of s) solvableCardIds.add(board[idx].id);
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

/** One tick of the foe's clock: strikes, thefts, ice, bombs and spikes. */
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
  let curDeckState = opts?.deckState;
  const relocations: ShrinkRelocation[] = [];

  const deltaMs = Math.max(0, elapsedMs - rt.lastTickMs);
  rt.lastTickMs = elapsedMs;
  rt.activeBombs = followBombs(curFight.board, rt.activeBombs);

  // Pause timers cleanly during chain animation playback!
  if (opts?.isChainPlaying) {
    rt.lastStallStrikeAtMs += deltaMs;
    rt.lastShrinkAtMs += deltaMs;
    rt.lastPickpocketAtMs += deltaMs;
    if (rt.lastFrostAtMs > 0) rt.lastFrostAtMs += deltaMs;
    rt.activeBombs = rt.activeBombs.map(b => ({ ...b, armedAtMs: b.armedAtMs + deltaMs }));
    const chronoPhase = rt.activeAbilities.includes('boss_chrono_zero')
      ? getChronoArchitectPhase(opts?.serverEpochMs ?? elapsedMs)
      : null;
    curFight.enemyRuntime = rt;
    return {
      fight: curFight,
      run: curRun,
      enemyRuntime: rt,
      deckState: curDeckState,
      relocations,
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
      deckState: curDeckState,
      relocations,
      chronoPhase: null,
      events,
      heartsLost: 0,
      shieldsBroken: 0,
      coinsStolen: 0,
    };
  }

  const abilities = rt.activeAbilities;

  // 1. Chrono-Architect Zero: fast, then stopped
  let chronoPhase: ChronoPhaseState | null = null;
  if (abilities.includes('boss_chrono_zero')) {
    chronoPhase = getChronoArchitectPhase(opts?.serverEpochMs ?? elapsedMs);
    if (chronoPhase.phase !== rt.chronoPhase) {
      rt.chronoPhase = chronoPhase.phase;
      events.push({
        type: 'chrono_shift',
        message: chronoPhase.phase === 'fast'
          ? opts?.coopMode ? '+40% damage!' : 'Fast clock! +40% damage!'
          : opts?.coopMode ? 'The +40% is over!' : 'The clock stops!',
        byAbility: 'boss_chrono_zero',
      });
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
          hit.revivedBy === 'nine-lives'
            ? 'Nine Lives! Back on your feet at 1 heart!'
            : hit.revivedBy === 'phoenix-feather'
              ? 'Phoenix Feather! Back with 1 heart!'
              : hit.shieldsBroken > 0 && hit.heartsLost === 0
                ? 'Your Shield blocked it!'
                : hit.shieldsBroken > 0
                  ? `Shield blocked ${hit.shieldsBroken}, −${hit.heartsLost} heart${hit.heartsLost > 1 ? 's' : ''}!`
                  : `Too slow! −${hit.heartsLost} heart${hit.heartsLost > 1 ? 's' : ''}!`,
        heartsDelta: -hit.heartsLost,
        byAbility: abilities.includes('boss_void_maw') ? 'boss_void_maw' : 'stall_striker',
      });
    }
  }

  // 3. Board Shrinker and Void-Maw: a card less every few seconds, down to 8 (and never shrinking <=9-card boards below 2 valid Sets!)
  if (abilities.includes('board_shrinker') || abilities.includes('boss_void_maw')) {
    const intervalMs = getBoardShrinkIntervalSeconds(curFight.activeAttributes.length, diff.id) * 1000;
    if (elapsedMs - rt.lastShrinkAtMs >= intervalMs && curFight.board.length > BOARD_SHRINKER_MIN_SIZE) {
      const res = shrinkBoardByOne(curFight, rt, BOARD_SHRINKER_MIN_SIZE, {
        deckState: curDeckState,
        dareRuntime: opts?.dareRuntime,
      });
      // Prevent compact boards (e.g. Panda's 9-card Trash Compactor) from collapsing to a 1-Set drought!
      const setsAfter = res.shrunk
        ? allValidSetsWithWilds(
            res.fight.board.map(c => (isClassU(c) ? { ...c, locked: true } : c)),
            curFight.activeAttributes
          ).length
        : 0;
      const preservesCompactSolvability = !res.shrunk || res.fight.board.length > 9 || setsAfter >= 2;
      if (res.shrunk && preservesCompactSolvability) {
        curFight = res.fight;
        // Write `lastShrinkAtMs` onto `res.rt` (setting it before `rt = res.rt` previously clobbered it back to stale!)
        rt = { ...res.rt, lastShrinkAtMs: elapsedMs };
        curDeckState = res.deckState;
        if (res.relocations.length > 0) relocations.push(...res.relocations);
        const shrinkerName =
          curFight.enemy.squad?.find(m => m.abilityId === 'board_shrinker' || m.abilityId === 'boss_void_maw')?.name ??
          curFight.enemy.name;
        events.push({
          type: 'board_shrink',
          message: `${shrinkerName} ate a card! ${curFight.board.length} left`,
          affectedSlots: res.removedSlot !== null ? [res.removedSlot] : [],
          byAbility: abilities.includes('boss_void_maw') ? 'boss_void_maw' : 'board_shrinker',
        });
      } else {
        rt.lastShrinkAtMs = elapsedMs;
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
          message: `${stolen} coins stolen! Win to get double back!`,
          coinsDelta: -stolen,
          byAbility: 'coin_pickpocket',
        });
      }
    }
  }

  // 5. Frost-Locker (stamps calm ice frame on outer cards, obeying Class U cap)
  if (abilities.includes('frost_locker')) {
    const existingFrozen = curFight.board.filter(c => (c.frozen ?? 0) > 0).length;
    if (existingFrozen === 0 && elapsedMs - rt.lastFrostAtMs >= FROST_EVERY_MS) {
      const locked = applyFrostLocks(curFight, 2);
      curFight = locked.fight;
      rt.lastFrostAtMs = elapsedMs;
      if (locked.lockedSlots.length > 0) {
        events.push({
          type: 'frost_lock',
          message: `${locked.lockedSlots.length} card${locked.lockedSlots.length === 1 ? '' : 's'} froze solid!`,
          affectedSlots: locked.lockedSlots,
          byAbility: 'frost_locker',
        });
      }
    }
  }

  // 6. Bomb Trapper (CHALLENGING & BIG BRAIN ONLY! 0 traps on Standard!)
  if (diff.trapsEnabled && abilities.includes('bomb_trapper')) {
    const bossBombCount = curFight.enemy.isBoss
      ? getBossTrapConfig(curFight.enemy.abilityId, diff.id).bombCount
      : 0;
    const maxBombs = Math.max(1, bossBombCount);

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
            hit.revivedBy === 'nine-lives'
              ? 'Nine Lives! Back on your feet at 1 heart!'
              : hit.revivedBy === 'phoenix-feather'
                ? 'Phoenix Feather! Back with 1 heart!'
                : hit.shieldsBroken > 0 && hit.heartsLost === 0
                  ? 'Your Shield blocked the bomb!'
                  : 'Boom! −1 heart!',
          heartsDelta: -hit.heartsLost,
          affectedSlots: [bomb.slot],
          byAbility: 'bomb_trapper',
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
          message: 'A bomb! Match that card!',
          affectedSlots: planted.plantedSlots,
          byAbility: 'bomb_trapper',
        });
      }
    }
  }

  // 7. Spike Trapper (CHALLENGING & BIG BRAIN ONLY! 0 traps on Standard!)
  if (diff.trapsEnabled && abilities.includes('spike_trapper')) {
    const bossSpikeCount = curFight.enemy.isBoss
      ? getBossTrapConfig(curFight.enemy.abilityId, diff.id).spikeCount
      : 0;
    const desiredSpikes = Math.max(getSpikeCount(diff.id), bossSpikeCount);
    const planted = plantSpikeTraps(curFight, desiredSpikes, diff.id, rng);
    curFight = planted.fight;
    if (planted.plantedSlots.length > 0) {
      events.push({
        type: 'spike_plant',
        message: `${planted.plantedSlots.length} cards got spikes!`,
        affectedSlots: planted.plantedSlots,
        byAbility: 'spike_trapper',
      });
    }
  }

  curFight.enemyRuntime = rt;
  return {
    fight: curFight,
    run: curRun,
    enemyRuntime: rt,
    deckState: curDeckState,
    relocations,
    chronoPhase,
    events,
    heartsLost: totalHeartsLost,
    shieldsBroken: totalShieldsBroken,
    coinsStolen: totalCoinsStolen,
  };
};

// ─── Mistake Resolver (`applyEnemyOnMistake`) ────────────────────────────────

/** Three cards that are not a Set cost a heart, and against a Clock Thief some time too. A Shield stops both. */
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
  const dmgRes = applyLabHeartDamage(curFight, 1, {
    run: curRun,
    coopMode: opts?.coopMode,
    skipIfCaged: true,
    source: 'mistake',
  });
  curFight = dmgRes.fight;
  curRun = dmgRes.run;

  events.push({
    type: 'mistake_damage',
    message: dmgRes.shieldsBroken > 0 ? 'Your Shield blocked it!' : 'Not a Match! −1 heart!',
    heartsDelta: -dmgRes.heartsLost,
  });

  let timeLostMs = 0;
  if (abilities.includes('clock_thief') && dmgRes.shieldsBroken === 0) {
    timeLostMs = getClockThiefSeconds(diff.id) * 1000;
    curFight.timeLeftMs = Math.max(0, curFight.timeLeftMs - timeLostMs);
    events.push({
      type: 'clock_thief',
      message: `${timeLostMs / 1000} seconds stolen!`,
      timeDeltaMs: -timeLostMs,
      byAbility: 'clock_thief',
    });
  }

  curFight.enemyRuntime = rt;
  return {
    fight: curFight,
    run: curRun,
    enemyRuntime: rt,
    deckState: opts?.deckState,
    relocations: [],
    heartsLost: dmgRes.heartsLost,
    shieldsBroken: dmgRes.shieldsBroken,
    timeLostMs,
    revivedBy: dmgRes.revivedBy,
    defeated: dmgRes.defeated,
    caged: dmgRes.caged,
    events,
  };
};

// ─── Damage Filter (`applyEnemyDamageFilter`) ────────────────────────────────

/** What the foe makes of one hit: a thick shell, Hydra's heads, Quill-Star's crystals, Zero's fast clock. */
export const applyEnemyDamageFilter = (
  stepDmg: number,
  fight: LabFightWithEnemyState,
  setContext: EnemySetContext
): EnemyDamageFilterResult => {
  const raw = Math.max(0, Math.round(stepDmg));
  const rt = fight.enemyRuntime;
  if (raw === 0 || !rt) return { damage: raw, note: null };
  const abilities = rt.activeAbilities;
  let mult = 1;
  let note: string | null = null;
  let by: LabEnemyAbilityId | undefined;

  if (abilities.includes('thick_shell') && raw < getThickShellSize(fight.enemy) && !setContext.isCrit) {
    mult *= 0.5;
    note = 'Small hit: half damage';
    by = 'thick_shell';
  }
  if (abilities.includes('boss_tri_hydra') && setContext.activeAttributes.includes('color')) {
    mult *= setContext.isRainbow ? HYDRA_RAINBOW_MULT : HYDRA_OTHER_MULT;
    note = setContext.isRainbow ? 'Rainbow: all 3 heads!' : 'Not a Rainbow: less damage';
    by = 'boss_tri_hydra';
  }
  if (abilities.includes('boss_quill_star') && rt.activeCrystalQuills > 0) {
    const blocked = rt.activeCrystalQuills * QUILL_BLOCK_PCT;
    mult *= 1 - blocked / 100;
    note = `Crystals block ${blocked}%`;
    by = 'boss_quill_star';
  }
  if (abilities.includes('boss_chrono_zero') && rt.chronoPhase === 'fast') {
    mult *= CHRONO_FAST_DMG_MULT;
    note = 'Fast clock +40%';
    by = 'boss_chrono_zero';
  }
  return { damage: mult === 1 ? raw : Math.max(1, Math.round(raw * mult)), note, ...(by ? { by } : {}) };
};

// ─── Post-Set Resolver (`applyEnemyOnSetResolved`) ───────────────────────────

/** What the foe does after a Set: bombs, spikes, ice, crystals, stolen coins, and what each boss counts. */
export const applyEnemyOnSetResolved = (
  fight: LabFightWithEnemyState,
  setContext: EnemySetContext,
  rng: () => number = () => 0.5,
  opts?: EnemySetResolvedOptions
): EnemySetResolvedResult => {
  const diff = labDifficulty(opts?.difficulty);
  const rt = ensureEnemyRuntime(fight, diff.id);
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
  const squadFloor = Math.max(0, Math.round(opts?.squadFloor ?? 0));
  const targetAbility = opts?.currentTargetAbility ?? null;
  const foeDead = Boolean(setContext.foeDefeated || curFight.foeHp <= 0);
  const isTargetDead = () => foeDead || curFight.foeHp <= squadFloor;

  let bombsDefused = 0;
  let cardsThawed = 0;
  let pickpocketCoinsReturned = 0;
  let crystalBurstDamage = 0;
  let boardRegrowRequested = 0;
  let heartsLost = 0;
  let shieldsBroken = 0;
  let traitsNow: AttributeName[] | null = null;

  // Resolve matched & AoE slots cleanly by card IDs when supplied (gravity-safe)
  const matchedIdSet = new Set<string>([
    ...setContext.matchedCards.map(c => c.id),
    ...(setContext.matchedCardIds ?? []),
  ]);
  const resolvedMatchedSlots = new Set<number>(setContext.matchedSlots);
  for (let i = 0; i < curFight.board.length; i++) {
    if (matchedIdSet.has(curFight.board[i].id)) resolvedMatchedSlots.add(i);
  }
  const resolvedMatchedSlotList = [...resolvedMatchedSlots];

  // 2. A bomb that was matched (or cleared away) is gone
  if (diff.trapsEnabled && rt.activeBombs.length > 0) {
    const before = rt.activeBombs;
    rt.activeBombs = followBombs(curFight.board, before).filter(b => !matchedIdSet.has(b.cardId));
    for (const b of before) if (matchedIdSet.has(b.cardId) && curFight.board[b.slot]?.id === b.cardId) {
      curFight.board[b.slot] = { ...curFight.board[b.slot], isTrapBomb: false };
    }
    bombsDefused = before.length - rt.activeBombs.length;
    if (bombsDefused > 0) events.push({ type: 'bomb_defuse', message: 'Bomb gone!', affectedSlots: before.map(b => b.slot) });
  }

  // 3. Spike Trap hit on manual match (Echoes/Mirrors safe; the blow that KO's the Spike Trapper costs nothing!)
  if (!foeDead && !(isTargetDead() && targetAbility === 'spike_trapper') && !setContext.isEcho && !setContext.isMirrorWave) {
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
          hit.revivedBy === 'nine-lives'
            ? 'Nine Lives! Back on your feet at 1 heart!'
            : hit.revivedBy === 'phoenix-feather'
              ? 'Phoenix Feather! Back with 1 heart!'
              : hit.shieldsBroken > 0 && hit.heartsLost === 0
                ? 'Your Shield blocked the spikes!'
                : hit.shieldsBroken > 0
                  ? `Shield blocked ${hit.shieldsBroken}, −${hit.heartsLost} heart${hit.heartsLost > 1 ? 's' : ''}!`
                  : `Spikes! −${hit.heartsLost} heart${hit.heartsLost > 1 ? 's' : ''}!`,
        heartsDelta: -hit.heartsLost,
        byAbility: 'spike_trapper',
      });
    }
  }

  // 4. Clear Frost-Lock neighbors, Fire/Blast thaws, and countdown frozen Sets (+15 Power on thaw!)
  const aoeSet = new Set(setContext.aoeHitSlots ?? []);
  const aoeCardIdSet = new Set(setContext.aoeHitCardIds ?? []);
  for (let i = 0; i < curFight.board.length; i++) {
    if (aoeCardIdSet.has(curFight.board[i].id)) aoeSet.add(i);
  }
  const thawImmediateByElement =
    (setContext.firesTriggered ?? 0) > 0 || (setContext.blastsTriggered ?? 0) > 0;
  for (let i = 0; i < curFight.board.length; i++) {
    const c = curFight.board[i];
    if ((c.frozen ?? 0) <= 0) continue;
    const neighborMatched = resolvedMatchedSlotList.some(ms => areGridNeighbors(ms, i));
    const hitByAoE = (aoeSet.has(i) || aoeCardIdSet.has(c.id)) && thawImmediateByElement;
    const wiped = (setContext.wipesTriggered ?? 0) > 0;
    const nextFrozen = neighborMatched || hitByAoE || wiped ? 0 : (c.frozen ?? 1) - 1;
    if (nextFrozen <= 0) {
      curFight.board[i] = {
        ...c,
        frozen: 0,
        locked: false,
        thawed: true,
        bonusPoints: (c.bonusPoints ?? 0) + getThawBonus(curFight.floor),
      };
      cardsThawed += 1;
      events.push({
        type: 'frost_thaw',
        message: `Thawed! That card deals +${getThawBonus(curFight.floor)} damage!`,
        affectedSlots: [i],
        byAbility: 'frost_locker',
      });
    } else {
      curFight.board[i] = { ...c, frozen: nextFrozen };
    }
  }

  // 5. Crystal Locks & Viceroy Quill-Star 3-hit cracking
  const hasCrystals =
    abilities.includes('crystal_locks') || abilities.includes('boss_quill_star');
  if (hasCrystals) {
    const wiped = (setContext.wipesTriggered ?? 0) > 0;
    for (let i = 0; i < curFight.board.length; i++) {
      const c = curFight.board[i];
      if (!c.isCrystalLocked) continue;
      const touched =
        resolvedMatchedSlots.has(i) ||
        resolvedMatchedSlotList.some(ms => areGridNeighbors(ms, i)) ||
        aoeSet.has(i) ||
        aoeCardIdSet.has(c.id) ||
        wiped;
      if (!touched) continue;

      const hitsBefore = c.crystalHitsLeft ?? CRYSTAL_LOCK_HITS;
      const nextHits = wiped ? 0 : Math.max(0, hitsBefore - 1);
      if (nextHits <= 0) {
        curFight.board[i] = { ...c, isCrystalLocked: false, crystalHitsLeft: 0, locked: false };
        const burst = Math.round((CRYSTAL_BURST_PCT * curFight.foeMaxHp) / partySize);
        crystalBurstDamage += burst;
        curFight.foeHp = Math.max(squadFloor, curFight.foeHp - burst);
        events.push({
          type: 'crystal_shatter',
          message: `Crystal broken! ${burst} damage!`,
          damageDelta: burst,
          affectedSlots: [i],
          byAbility: abilities.includes('boss_quill_star') ? 'boss_quill_star' : 'crystal_locks',
        });
      } else {
        curFight.board[i] = { ...c, crystalHitsLeft: nextHits };
        events.push({
          type: 'crystal_hit',
          message: `Crystal cracked (${nextHits} hit${nextHits > 1 ? 's' : ''} left)!`,
          affectedSlots: [i],
          byAbility: abilities.includes('boss_quill_star') ? 'boss_quill_star' : 'crystal_locks',
        });
      }
    }
    // Asked of the board, so a crystal that a wipe swept away stops blocking too.
    if (abilities.includes('boss_quill_star')) rt.activeCrystalQuills = curFight.board.filter(c => c.isCrystalLocked).length;
  }

  // 6. Coin Pickpocket: beaten (wave win OR its own mid-wave KO!), it pays double
  if (abilities.includes('coin_pickpocket')) {
    const pot = curFight.stolenCoinsPot ?? 0;
    const pickpocketDefeated = foeDead || curFight.foeHp <= 0 || (isTargetDead() && targetAbility === 'coin_pickpocket');
    if (pickpocketDefeated && pot > 0) {
      const spill = pot * 2;
      curFight.stolenCoinsPot = 0;
      pickpocketCoinsReturned += spill;
      if (curRun) curRun.coins += spill;
      events.push({
        type: 'pickpocket_spill',
        message: `Double back! +${spill} coins!`,
        coinsDelta: spill,
        byAbility: 'coin_pickpocket',
      });
    }
  }

  const hpPct = curFight.foeHp / Math.max(1, curFight.foeMaxHp);
  const stillAlive = curFight.foeHp > 0 && curFight.status === 'playing';

  // 7. All the Brains: a Brain every 3 Sets, or a heart (skip if this Set just KO'd All the Brains!)
  if (abilities.includes('boss_all_brains') && stillAlive && !(isTargetDead() && targetAbility === 'boss_all_brains') && !setContext.isEcho) {
    const matchedBrain = setContext.brainMatched ?? setContext.matchedCards.some(c => c.isBrainCard);
    if (matchedBrain) {
      rt.setsSinceBrainMatch = 0;
    } else {
      rt.setsSinceBrainMatch += 1;
      if (rt.setsSinceBrainMatch >= BRAIN_EVERY_SETS) {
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
              ? 'Your Shield blocked the zap!'
              : 'No Brain in 3 Matches! −1 heart!',
          heartsDelta: -zap.heartsLost,
          byAbility: 'boss_all_brains',
        });
      }
    }
  }

  // 8. Void-Maw gives 2 cards back at 75%, 50% and 25%
  if (abilities.includes('boss_void_maw') && stillAlive) {
    const thresholds = [75, 50, 25];
    for (const t of thresholds) {
      if (hpPct * 100 <= t && !rt.voidMawStaggersCrossed.includes(t)) {
        rt.voidMawStaggersCrossed.push(t);
        rt.lastStallStrikeAtMs = nowMs;
        rt.lastShrinkAtMs = nowMs;
        boardRegrowRequested += 2;
        events.push({
          type: 'boss_stagger',
          message: 'Void-Maw staggered! +2 cards back!',
          byAbility: 'boss_void_maw',
        });
      }
    }
  }

  // 9. Draconis: other traits count. What a Set is worth stays the same (`baseAttributes`), like with the Clarity Lens.
  if (abilities.includes('boss_draconis') && stillAlive && !(isTargetDead() && targetAbility === 'boss_draconis') && !setContext.isEcho) {
    rt.draconisSetsSinceShift += 1;
    if (rt.draconisSetsSinceShift >= DRACONIS_EVERY_SETS) {
      rt.draconisSetsSinceShift = 0;
      const key = (a: readonly AttributeName[]) => [...a].sort().join('+');
      const mustKeepColor = abilities.includes('boss_tri_hydra');
      const baseOthers = DRACONIS_TRIPLETS.filter(
        a => key(a) !== key(curFight.activeAttributes) && (!opts?.keepTrait || a.includes(opts.keepTrait))
      );
      const colorAware = mustKeepColor ? baseOthers.filter(a => a.includes('color')) : baseOthers;
      const others = colorAware.length > 0 ? colorAware : baseOthers;
      traitsNow = [...others[Math.floor(rng() * others.length) % others.length]];
      events.push({ type: 'boss_phase', message: 'The traits changed!', byAbility: 'boss_draconis' });
    }
  }

  if (stillAlive) {
    const keepAbilities = isTargetDead() && targetAbility
      ? abilities.filter(id => id !== targetAbility)
      : abilities;
    curFight.board = keepFoeCards(curFight.board, keepAbilities, curFight, rng);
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
    boardRegrowRequested,
    heartsLost,
    shieldsBroken,
    traitsNow,
    events,
  };
};
