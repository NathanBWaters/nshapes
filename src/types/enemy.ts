/** Delta-based Enemy system type definitions and lifecycle hooks. */
import type { AttributeName, Card, Color, Shape, Weapon } from '../types';
import type { IconName } from '../components/Icon';

export interface EnemyOption {
  enemy: EnemyInstance;
  stretchGoalReward: Weapon;
  stretchGoalMoney: number;
}

export interface EnemyInstance {
  readonly name: string;
  readonly alienSlug?: string;
  readonly legacyName?: string;
  readonly icon: IconName;
  readonly tier: 1 | 2 | 3 | 4;
  readonly description: string;
  readonly defeatConditionText: string;

  onRoundStart(board: Card[], rng?: () => number): EnemyStartResult;
  onTick(deltaMs: number, board: Card[], rng?: () => number): EnemyTickResult;
  onValidMatch(matchedCards: Card[], board: Card[], rng?: () => number): EnemyMatchResult;
  onInvalidMatch(cards: Card[], board: Card[], rng?: () => number): EnemyMatchResult;
  onCardDraw(card: Card, rng?: () => number): Card;
  checkDefeatCondition(stats: RoundStats): boolean;
  onRoundEnd(): void;
  getUIModifiers(): EnemyUIModifiers;
  getStatModifiers(): EnemyStatModifiers;
}

export interface EnemyStartResult {
  cardModifications: { cardId: string; changes: Partial<Card> }[];
  events: EnemyEvent[];
}

export interface EnemyTickResult {
  scoreDelta: number;
  healthDelta: number;
  timeDelta: number;
  cardsToRemove: string[];
  cardModifications: { cardId: string; changes: Partial<Card> }[];
  cardsToFlip: string[];
  events: EnemyEvent[];
  instantDeath: boolean;
}

export interface EnemyMatchResult {
  timeDelta: number;
  pointsMultiplier: number;
  staggerMs?: number;
  cardsToRemove: string[];
  cardsToFlip: string[];
  cardModifications?: { cardId: string; changes: Partial<Card> }[];
  events: EnemyEvent[];
}

export interface EnemyBossPhaseBadge {
  label: string;
  tone: 'psychic' | 'hyper' | 'stasis' | 'hydra';
  detail?: string;
  progress?: string;
}

export interface EnemyUIModifiers {
  showInactivityBar?: { current: number; max: number; penalty: 'damage' | 'death' };
  showScoreDecay?: { rate: number };
  timerSpeedMultiplier?: number;
  stasisClockFreeze?: boolean;
  bossPhaseBadge?: EnemyBossPhaseBadge;
  synapseCardIds?: string[];
  disableAutoHint?: boolean;
  disableManualHint?: boolean;
  showCountdownCards?: { cardId: string; timeRemaining: number }[];
  showBombCards?: { cardId: string; timeRemaining: number }[];
  weaponCounters?: { type: string; reduction: number }[];
}

export interface EnemyStatModifiers {
  fireSpreadChanceReduction?: number;
  explosionChanceReduction?: number;
  laserChanceReduction?: number;
  hintGainChanceReduction?: number;
  timeGainChanceReduction?: number;
  healingChanceReduction?: number;
  damageMultiplier?: number;
  pointsMultiplier?: number;
}

export type EnemyEvent =
  | { type: 'card_became_dud'; cardId: string }
  | { type: 'card_became_facedown'; cardId: string }
  | { type: 'card_flipped'; cardId: string }
  | { type: 'attribute_changed'; cardIds: string[]; attribute: AttributeName }
  | { type: 'card_removed'; cardId: string; reason: string }
  | { type: 'positions_shuffled' }
  | { type: 'inactivity_warning'; secondsRemaining: number }
  | { type: 'inactivity_penalty'; penalty: 'damage' | 'death' }
  | { type: 'countdown_warning'; cardId: string; secondsRemaining: number }
  | { type: 'countdown_expired'; cardId: string }
  | { type: 'bomb_placed'; cardId: string; timer: number }
  | { type: 'bomb_exploded'; cardId: string }
  | { type: 'time_stolen'; amount: number }
  | { type: 'synapse_linked'; cardIds: string[] }
  | { type: 'synapse_overload'; multiplier: number; staggerMs: number }
  | { type: 'boss_phase_shift'; phase: 'hyper' | 'stasis'; detail?: string }
  | { type: 'time_shatter'; charges: number; multiplier: number };

export interface WeaponImpact {
  weaponId: string;
  weaponName: string;
  weaponIcon: string;
  pointsEarned: number;
  cardsDestroyed: number;
  moneyEarned: number;
  heartsEarned: number;
  timeGained: number;
  hintsEarned: number;
}

export interface RoundStats {
  totalMatches: number;
  currentStreak: number;
  maxStreak: number;
  invalidMatches: number;
  matchTimes: number[];
  timeRemaining: number;
  cardsRemaining: number;
  tripleCardsCleared: number;
  faceDownCardsMatched: number;
  bombsDefused: number;
  countdownCardsMatched: number;
  shapesMatched: Set<Shape>;
  colorsMatched: Set<Color>;
  colorMatchCounts: Map<Color, number>;
  allDifferentMatches: number;
  allSameColorMatches: number;
  squiggleMatches: number;
  hintsUsed: number;
  hintsRemaining: number;
  damageReceived: number;
  weaponEffectsTriggered: Set<string>;
  currentScore: number;
  targetScore: number;
  timeGainTriggersThisRound: number;
  timeGainTriggerCapBonus: number;
  consecutiveInvalidMatches: number;
  prismaticPerfectionTriggered: boolean;
  tabulaRasaTriggered: boolean;
  weaponImpacts?: Map<string, WeaponImpact>;
}

export interface EffectBehavior {
  onRoundStart?: (board: Card[], internalState: Record<string, unknown>, config: unknown, rng?: () => number) => Partial<EnemyStartResult>;
  onTick?: (deltaMs: number, board: Card[], internalState: Record<string, unknown>, config: unknown, rng?: () => number) => Partial<EnemyTickResult>;
  onValidMatch?: (cards: Card[], board: Card[], internalState: Record<string, unknown>, config: unknown, rng?: () => number) => Partial<EnemyMatchResult>;
  onInvalidMatch?: (cards: Card[], board: Card[], internalState: Record<string, unknown>, config: unknown, rng?: () => number) => Partial<EnemyMatchResult>;
  onCardDraw?: (card: Card, config: unknown, rng?: () => number) => Card;
  getStatModifiers?: (config: unknown) => Partial<EnemyStatModifiers>;
  getUIModifiers?: (internalState: Record<string, unknown>, config: unknown) => Partial<EnemyUIModifiers>;
}
