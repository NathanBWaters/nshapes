/**
 * Reusable Effect Behaviors for Enemy System
 *
 * These effects can be composed to create complex enemy behaviors.
 * Each effect is independent and can be combined with others using composeEffects().
 */

import type { Card, PlayerStats } from '@/types';
import { ATTRIBUTE_VALUES } from './gameUtils';
import type {
  EnemyInstance,
  EnemyStartResult,
  EnemyTickResult,
  EnemyMatchResult,
  EnemyStatModifiers,
  EnemyUIModifiers,
  EnemyEvent,
  EffectBehavior,
  RoundStats,
} from '@/types/enemy';

/**
 * Unbiased Fisher-Yates shuffle using an injected RNG (falls back to Math.random when omitted).
 */
export function shuffleWithRng<T>(items: readonly T[], rng?: () => number): T[] {
  const out = [...items];
  const nextRand = () => (rng ? rng() : Math.random());
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const nextRandom = (rng?: () => number): number => (rng ? rng() : Math.random());

/**
 * Create a no-op enemy for testing.
 * All hooks return empty/neutral deltas.
 * checkDefeatCondition always returns true (always "defeated").
 */
export function createDummyEnemy(): EnemyInstance {
  return {
    name: 'Dummy',
    icon: 'lorc/uncertainty',
    tier: 1,
    description: 'No effect',
    defeatConditionText: 'Always defeated',

    onRoundStart: (_board: Card[]): EnemyStartResult => ({
      cardModifications: [],
      events: [],
    }),

    onTick: (_deltaMs: number, _board: Card[]): EnemyTickResult => ({
      scoreDelta: 0,
      healthDelta: 0,
      timeDelta: 0,
      cardsToRemove: [],
      cardModifications: [],
      cardsToFlip: [],
      events: [],
      instantDeath: false,
    }),

    onValidMatch: (_matchedCards: Card[], _board: Card[]): EnemyMatchResult => ({
      timeDelta: 0,
      pointsMultiplier: 1,
      cardsToRemove: [],
      cardsToFlip: [],
      events: [],
    }),

    onInvalidMatch: (_cards: Card[], _board: Card[]): EnemyMatchResult => ({
      timeDelta: 0,
      pointsMultiplier: 1,
      cardsToRemove: [],
      cardsToFlip: [],
      events: [],
    }),

    onCardDraw: (card: Card): Card => card,

    checkDefeatCondition: (_stats: RoundStats): boolean => true,

    onRoundEnd: (): void => {},

    getUIModifiers: (): EnemyUIModifiers => ({}),

    getStatModifiers: (): EnemyStatModifiers => ({}),
  };
}

/**
 * DudCardEffect - Creates dud cards that cannot be selected or matched
 * Config: { chance: number } - percentage chance (0-100) to create dud on card draw
 */
export const DudCardEffect: EffectBehavior = {
  onCardDraw: (card: Card, config: unknown, rng?: () => number): Card => {
    const { chance } = config as { chance: number };
    if (nextRandom(rng) * 100 < chance) {
      return { ...card, isDud: true };
    }
    return card;
  },
};

/**
 * InactivityEffect - Penalizes player for not matching quickly
 * Config: { maxMs: number, penalty: 'damage' | 'death' }
 */
export const InactivityEffect: EffectBehavior = {
  onTick: (
    deltaMs: number,
    _board: Card[],
    internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyTickResult> => {
    const { maxMs, penalty } = config as { maxMs: number; penalty: 'damage' | 'death' };
    const state = internalState as { timeSinceMatch: number };
    state.timeSinceMatch = (state.timeSinceMatch || 0) + deltaMs;

    if (state.timeSinceMatch >= maxMs) {
      state.timeSinceMatch = 0; // Reset after penalty
      return {
        healthDelta: penalty === 'damage' ? -1 : 0,
        instantDeath: penalty === 'death',
        events: [{ type: 'inactivity_penalty', penalty }],
      };
    }

    // Warning at 5 seconds remaining
    const remaining = (maxMs - state.timeSinceMatch) / 1000;
    if (remaining <= 5 && remaining > 4) {
      return {
        events: [{ type: 'inactivity_warning', secondsRemaining: Math.ceil(remaining) }],
      };
    }

    return {};
  },

  getUIModifiers: (
    internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyUIModifiers> => {
    const { maxMs, penalty } = config as { maxMs: number; penalty: 'damage' | 'death' };
    const state = internalState as { timeSinceMatch: number };
    return {
      showInactivityBar: {
        current: state.timeSinceMatch || 0,
        max: maxMs,
        penalty,
      },
    };
  },
};

/**
 * ScoreDecayEffect - Reduces score over time
 * Config: { ratePerSecond: number } - points to decay per second
 */
export const ScoreDecayEffect: EffectBehavior = {
  onTick: (
    deltaMs: number,
    _board: Card[],
    _internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyTickResult> => {
    const { ratePerSecond } = config as { ratePerSecond: number };
    const decay = (deltaMs / 1000) * ratePerSecond;
    return { scoreDelta: -decay };
  },

  getUIModifiers: (
    _internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyUIModifiers> => {
    const { ratePerSecond } = config as { ratePerSecond: number };
    return {
      showScoreDecay: { rate: ratePerSecond },
    };
  },
};

/**
 * FaceDownEffect - Creates face-down cards and handles flip mechanics
 * Config: { chance: number, flipChance: number }
 */
export const FaceDownEffect: EffectBehavior = {
  onCardDraw: (card: Card, config: unknown, rng?: () => number): Card => {
    const { chance } = config as { chance: number; flipChance: number };
    if (nextRandom(rng) * 100 < chance) {
      return { ...card, isFaceDown: true };
    }
    return card;
  },

  onValidMatch: (
    _cards: Card[],
    board: Card[],
    _internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyMatchResult> => {
    const { flipChance } = config as { chance: number; flipChance: number };
    // Any match triggers flip chance for ALL face-down cards on board
    const faceDownCards = board.filter((c) => c.isFaceDown);
    const cardsToFlip: string[] = [];

    for (const card of faceDownCards) {
      if (nextRandom(rng) * 100 < flipChance) {
        cardsToFlip.push(card.id);
      }
    }

    return {
      cardsToFlip,
      events: cardsToFlip.map((id) => ({ type: 'card_flipped' as const, cardId: id })),
    };
  },
};

/**
 * CardRemovalEffect - Removes cards from the board at intervals
 * Config: { intervalMs: number, minBoardSize: number }
 */
export const CardRemovalEffect: EffectBehavior = {
  onTick: (
    deltaMs: number,
    board: Card[],
    internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyTickResult> => {
    const { intervalMs, minBoardSize } = config as { intervalMs: number; minBoardSize: number };
    const state = internalState as { timeSinceRemoval: number };
    state.timeSinceRemoval = (state.timeSinceRemoval || 0) + deltaMs;

    if (state.timeSinceRemoval >= intervalMs && board.length > minBoardSize) {
      state.timeSinceRemoval = 0;

      // Pick random card to remove (not duds)
      const validCards = board.filter((c) => !c.isDud);
      if (validCards.length > 0) {
        const target = validCards[Math.floor(nextRandom(rng) * validCards.length)];
        return {
          cardsToRemove: [target.id],
          events: [{ type: 'card_removed', cardId: target.id, reason: 'enemy_effect' }],
        };
      }
    }

    return {};
  },
};

/**
 * TimerSpeedEffect - Speeds up the game timer
 * Config: { multiplier: number } - e.g., 1.2 = 20% faster
 */
export const TimerSpeedEffect: EffectBehavior = {
  getUIModifiers: (
    _internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyUIModifiers> => {
    const { multiplier } = config as { multiplier: number };
    return {
      timerSpeedMultiplier: multiplier,
    };
  },
};

/**
 * The weapon effects an enemy can counter: which modifier the enemy reports,
 * which player stat it weakens, and how the stat is named to the player.
 */
export const WEAPON_COUNTERS = {
  fire: { modifier: 'fireSpreadChanceReduction', stat: 'fireSpreadChance', label: 'Fire Spread' },
  explosion: { modifier: 'explosionChanceReduction', stat: 'explosionChance', label: 'Explosion' },
  laser: { modifier: 'laserChanceReduction', stat: 'laserChance', label: 'Laser' },
  hint: { modifier: 'hintGainChanceReduction', stat: 'hintGainChance', label: 'Hint Gain' },
  time: { modifier: 'timeGainChanceReduction', stat: 'timeGainChance', label: 'Time Gain' },
  healing: { modifier: 'healingChanceReduction', stat: 'healingChance', label: 'Healing' },
} as const satisfies Record<string, { modifier: keyof EnemyStatModifiers; stat: keyof PlayerStats; label: string }>;

/**
 * Reduce a weapon stat by the enemy's configured reduction percentage (`15`–`60` = `-15%` to `-60%`,
 * clamped to `0%..95%`). Falls back to keeping one third (`-67%`) only when no reduction is provided.
 */
export const applyWeaponCounter = (statValue: number, reduction?: number): number => {
  if (statValue <= 0) return 0;
  if (reduction === undefined || !Number.isFinite(reduction)) {
    return Math.round(statValue / 3);
  }
  const pct = reduction > 0 && reduction <= 1 ? reduction * 100 : reduction;
  const clampedPct = Math.max(0, Math.min(95, pct));
  return Math.max(0, Math.round(statValue * (1 - clampedPct / 100)));
};

/**
 * WeaponCounterEffect - Reduces effectiveness of player weapons
 * Config: { type: keyof typeof WEAPON_COUNTERS, reduction: number }
 */
export const WeaponCounterEffect: EffectBehavior = {
  getStatModifiers: (config: unknown): Partial<EnemyStatModifiers> => {
    const { type, reduction } = config as { type: string; reduction: number };
    const counter = WEAPON_COUNTERS[type as keyof typeof WEAPON_COUNTERS];
    return counter ? { [counter.modifier]: reduction } : {};
  },

  getUIModifiers: (
    _internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyUIModifiers> => {
    const { type, reduction } = config as { type: string; reduction: number };
    return {
      weaponCounters: [{ type, reduction }],
    };
  },
};

/**
 * TimeStealEffect - Steals time from player on valid match
 * Config: { amount: number } - seconds to steal (negative)
 */
export const TimeStealEffect: EffectBehavior = {
  onValidMatch: (
    _cards: Card[],
    _board: Card[],
    _internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyMatchResult> => {
    const { amount } = config as { amount: number };
    return {
      timeDelta: -Math.abs(amount),
      events: [{ type: 'time_stolen', amount: Math.abs(amount) }],
    };
  },
};

/**
 * DamageMultiplierEffect - Increases damage taken by player
 * Config: { multiplier: number } - e.g., 2.0 = double damage
 */
export const DamageMultiplierEffect: EffectBehavior = {
  getStatModifiers: (config: unknown): Partial<EnemyStatModifiers> => {
    const { multiplier } = config as { multiplier: number };
    return {
      damageMultiplier: multiplier,
    };
  },
};

/**
 * PointsMultiplierEffect - Modifies points earned on match
 * Config: { multiplier: number } - e.g., 2.0 = double points
 */
export const PointsMultiplierEffect: EffectBehavior = {
  onValidMatch: (
    _cards: Card[],
    _board: Card[],
    _internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyMatchResult> => {
    const { multiplier } = config as { multiplier: number };
    return {
      pointsMultiplier: multiplier,
    };
  },

  getStatModifiers: (config: unknown): Partial<EnemyStatModifiers> => {
    const { multiplier } = config as { multiplier: number };
    return {
      pointsMultiplier: multiplier,
    };
  },
};

/**
 * HintDisableEffect - Disables hints for the player
 * Config: { disableAuto?: boolean, disableManual?: boolean }
 */
export const HintDisableEffect: EffectBehavior = {
  getUIModifiers: (
    _internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyUIModifiers> => {
    const { disableAuto, disableManual } = config as {
      disableAuto?: boolean;
      disableManual?: boolean;
    };
    return {
      disableAutoHint: disableAuto,
      disableManualHint: disableManual,
    };
  },
};

/**
 * PositionShuffleEffect - Shuffles card positions at intervals
 * Config: { intervalMs: number }
 */
export const PositionShuffleEffect: EffectBehavior = {
  onTick: (
    deltaMs: number,
    _board: Card[],
    internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyTickResult> => {
    const { intervalMs } = config as { intervalMs: number };
    const state = internalState as { timeSinceShuffle: number };
    state.timeSinceShuffle = (state.timeSinceShuffle || 0) + deltaMs;

    if (state.timeSinceShuffle >= intervalMs) {
      state.timeSinceShuffle = 0;
      return {
        events: [{ type: 'positions_shuffled' }],
      };
    }

    return {};
  },
};

/**
 * ExtraCardRemovalOnMatchEffect - Removes extra cards when player matches
 * Config: { count: number, minBoardSize: number }
 */
export const ExtraCardRemovalOnMatchEffect: EffectBehavior = {
  onValidMatch: (
    matchedCards: Card[],
    board: Card[],
    _internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyMatchResult> => {
    const { count, minBoardSize } = config as { count: number; minBoardSize: number };

    // Exclude already-matched cards and duds so the extra removal is never wasted on cards already leaving
    const matchedIds = new Set(matchedCards.map((c) => c.id));
    const validCards = board.filter((c) => !c.isDud && !matchedIds.has(c.id));

    // Don't remove if we'd go below minimum
    const maxToRemove = Math.max(0, board.length - minBoardSize);
    const actualRemove = Math.min(count, maxToRemove, validCards.length);

    if (actualRemove <= 0) return {};

    // Pick random cards to remove via unbiased Fisher-Yates shuffle
    const shuffled = shuffleWithRng(validCards, rng);
    const toRemove = shuffled.slice(0, actualRemove);

    return {
      cardsToRemove: toRemove.map((c) => c.id),
      events: toRemove.map((c) => ({
        type: 'card_removed' as const,
        cardId: c.id,
        reason: 'enemy_match_penalty',
      })),
    };
  },
};

/**
 * ExtraCardRemovalOnInvalidEffect - Removes extra cards on invalid match
 * Config: { count: number, minBoardSize: number }
 */
export const ExtraCardRemovalOnInvalidEffect: EffectBehavior = {
  onInvalidMatch: (
    _cards: Card[],
    board: Card[],
    _internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyMatchResult> => {
    const { count, minBoardSize } = config as { count: number; minBoardSize: number };

    // Don't remove if we'd go below minimum
    const maxToRemove = Math.max(0, board.length - minBoardSize);
    const actualRemove = Math.min(count, maxToRemove);

    if (actualRemove <= 0) return {};

    // Pick random cards to remove (not duds) via unbiased Fisher-Yates shuffle
    const validCards = board.filter((c) => !c.isDud);
    const shuffled = shuffleWithRng(validCards, rng);
    const toRemove = shuffled.slice(0, actualRemove);

    return {
      cardsToRemove: toRemove.map((c) => c.id),
      events: toRemove.map((c) => ({
        type: 'card_removed' as const,
        cardId: c.id,
        reason: 'enemy_invalid_penalty',
      })),
    };
  },
};

/**
 * AttributeChangeEffect - Changes random card attributes at intervals
 * Config: { intervalMs: number }
 */
export const AttributeChangeEffect: EffectBehavior = {
  onTick: (
    deltaMs: number,
    board: Card[],
    internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyTickResult> => {
    const { intervalMs, allowedAttributes } = config as {
      intervalMs: number;
      allowedAttributes?: readonly ('shape' | 'color' | 'number' | 'shading')[];
    };
    const state = internalState as { timeSinceAttributeChange: number };
    state.timeSinceAttributeChange = (state.timeSinceAttributeChange || 0) + deltaMs;

    if (state.timeSinceAttributeChange >= intervalMs) {
      state.timeSinceAttributeChange = 0;

      // Pick a random non-dud, non-face-down, non-locked card
      const validCards = board.filter((c) => !c.isDud && !c.isFaceDown && !c.locked);
      if (validCards.length === 0) return {};

      const target = validCards[Math.floor(nextRandom(rng) * validCards.length)];

      // Pick a random attribute to change (constrained to allowedAttributes when provided)
      const defaultAttributes = ['shape', 'color', 'number', 'shading'] as const;
      const attributes =
        allowedAttributes && allowedAttributes.length > 0 ? allowedAttributes : defaultAttributes;
      const attribute = attributes[Math.floor(nextRandom(rng) * attributes.length)];

      // Pick a different value than current
      const currentValue = target[attribute];
      const values: readonly (string | number)[] = ATTRIBUTE_VALUES[attribute];
      const possibleValues = values.filter((v) => v !== currentValue);
      const newValue = possibleValues[Math.floor(nextRandom(rng) * possibleValues.length)];

      return {
        cardModifications: [
          {
            cardId: target.id,
            changes: { [attribute]: newValue } as Partial<Card>,
          },
        ],
        events: [
          {
            type: 'attribute_changed',
            cardIds: [target.id],
            attribute: attribute as import('@/types').AttributeName,
          },
        ],
      };
    }

    return {};
  },
};

/**
 * BombEffect - Places bombs on cards that explode if not matched in time
 * Config: { bombChance: number, bombTimerMs: number, minBoardSize: number }
 */
export const BombEffect: EffectBehavior = {
  onCardDraw: (card: Card, config: unknown, rng?: () => number): Card => {
    const { bombChance, bombTimerMs } = config as {
      bombChance: number;
      bombTimerMs: number;
      minBoardSize: number;
    };
    if (nextRandom(rng) * 100 < bombChance) {
      return { ...card, hasBomb: true, bombTimer: Math.max(0, bombTimerMs / 1000) };
    }
    return card;
  },

  onTick: (
    deltaMs: number,
    board: Card[],
    internalState: Record<string, unknown>,
    config: unknown
  ): Partial<EnemyTickResult> => {
    const { minBoardSize, bombTimerMs } = config as {
      bombChance: number;
      bombTimerMs: number;
      minBoardSize: number;
    };

    // Track bomb timers in internal state (in milliseconds; Card.bombTimer is canonical seconds)
    const bombTimers = (internalState.bombTimers as Record<string, number>) || {};
    internalState.bombTimers = bombTimers;

    // Initialize timers for new bomb cards
    const fallbackSec = (bombTimerMs ?? 10000) / 1000;
    for (const card of board) {
      if (card.hasBomb && bombTimers[card.id] === undefined) {
        const rawSec = card.bombTimer ?? fallbackSec;
        bombTimers[card.id] = rawSec * 1000;
      }
    }

    // Clean up timers for cards no longer on board
    for (const cardId of Object.keys(bombTimers)) {
      if (!board.find((c) => c.id === cardId)) {
        delete bombTimers[cardId];
      }
    }

    const cardsToRemove: string[] = [];
    const events: EnemyEvent[] = [];
    const cardModifications: { cardId: string; changes: Partial<Card> }[] = [];

    // Decrement bomb timers and write remaining seconds to Card.bombTimer
    for (const cardId of Object.keys(bombTimers)) {
      bombTimers[cardId] -= deltaMs;
      const card = board.find((c) => c.id === cardId);

      // Explode when timer reaches 0 (account for bombs already exploding this tick so minBoardSize holds)
      if (bombTimers[cardId] <= 0) {
        if (board.length - cardsToRemove.length > minBoardSize) {
          if (card) {
            cardModifications.push({
              cardId,
              changes: { bombTimer: 0 },
            });
          }
          cardsToRemove.push(cardId);
          events.push({ type: 'bomb_exploded', cardId });
          delete bombTimers[cardId];
        } else {
          // Board is at or below minBoardSize: disarm the expired bomb cleanly instead of leaving a 0s zombie
          delete bombTimers[cardId];
          if (card) {
            cardModifications.push({
              cardId,
              changes: { hasBomb: false, bombTimer: undefined },
            });
          }
        }
      } else if (card) {
        // Update card's bomb timer (in seconds) for UI display & audio alerts
        cardModifications.push({
          cardId,
          changes: { bombTimer: Math.max(0, bombTimers[cardId] / 1000) },
        });
      }
    }

    return { cardsToRemove, cardModifications, events };
  },

  getUIModifiers: (
    internalState: Record<string, unknown>,
    _config: unknown
  ): Partial<EnemyUIModifiers> => {
    const bombTimers = (internalState.bombTimers as Record<string, number>) || {};
    const showBombCards = Object.entries(bombTimers).map(([cardId, timer]) => ({
      cardId,
      timeRemaining: Math.max(0, timer / 1000),
    }));
    return showBombCards.length > 0 ? { showBombCards } : {};
  },
};

/**
 * CountdownEffect - Places countdown timer on one card; damages player on expiry
 * Config: { countdownMs: number }
 */
export const CountdownEffect: EffectBehavior = {
  onRoundStart: (
    board: Card[],
    internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyStartResult> => {
    const { countdownMs } = config as { countdownMs: number };

    // Pick a random card for countdown
    const validCards = board.filter((c) => !c.isDud && !c.isFaceDown);
    if (validCards.length === 0) {
      internalState.countdownCardId = undefined;
      internalState.countdownTimer = undefined;
      internalState.countdownNeedsTarget = true;
      return {};
    }

    const target = validCards[Math.floor(nextRandom(rng) * validCards.length)];
    internalState.countdownCardId = target.id;
    internalState.countdownTimer = countdownMs;
    internalState.countdownNeedsTarget = false;

    return {
      cardModifications: [
        {
          cardId: target.id,
          changes: { hasCountdown: true, countdownTimer: Math.max(0, countdownMs / 1000) },
        },
      ],
      events: [],
    };
  },

  onTick: (
    deltaMs: number,
    board: Card[],
    internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyTickResult> => {
    const { countdownMs } = config as { countdownMs: number };
    const countdownCardId = internalState.countdownCardId as string | undefined;

    if (!countdownCardId) {
      if (!internalState.countdownNeedsTarget) return {};
      const validCards = board.filter((c) => !c.isDud && !c.isFaceDown && !c.hasCountdown);
      if (validCards.length === 0) return {};
      const newTarget = validCards[Math.floor(nextRandom(rng) * validCards.length)];
      internalState.countdownCardId = newTarget.id;
      internalState.countdownTimer = countdownMs;
      internalState.countdownNeedsTarget = false;
      return {
        cardModifications: [
          {
            cardId: newTarget.id,
            changes: { hasCountdown: true, countdownTimer: Math.max(0, countdownMs / 1000) },
          },
        ],
        events: [],
      };
    }

    // Check if countdown card still exists
    const countdownCard = board.find((c) => c.id === countdownCardId);
    if (!countdownCard) {
      // Card was matched, pick a new one
      const validCards = board.filter((c) => !c.isDud && !c.isFaceDown && !c.hasCountdown);
      if (validCards.length === 0) {
        internalState.countdownCardId = undefined;
        internalState.countdownTimer = undefined;
        internalState.countdownNeedsTarget = true;
        return {};
      }

      const newTarget = validCards[Math.floor(nextRandom(rng) * validCards.length)];
      internalState.countdownCardId = newTarget.id;
      internalState.countdownTimer = countdownMs;
      internalState.countdownNeedsTarget = false;

      return {
        cardModifications: [
          {
            cardId: newTarget.id,
            changes: { hasCountdown: true, countdownTimer: Math.max(0, countdownMs / 1000) },
          },
        ],
        events: [],
      };
    }

    // Decrement timer (internalState in ms; Card.countdownTimer in canonical seconds)
    let timer = (internalState.countdownTimer as number | undefined) ?? countdownMs;
    timer -= deltaMs;
    internalState.countdownTimer = timer;

    const cardModifications: { cardId: string; changes: Partial<Card> }[] = [
      {
        cardId: countdownCardId,
        changes: { countdownTimer: Math.max(0, timer / 1000) },
      },
    ];

    const events: EnemyEvent[] = [];

    // Warning at 5 seconds
    const remaining = timer / 1000;
    if (remaining <= 5 && remaining > 4) {
      events.push({ type: 'countdown_warning', cardId: countdownCardId, secondsRemaining: Math.ceil(remaining) });
    }

    // Expired - damage player and pick new card
    if (timer <= 0) {
      events.push({ type: 'countdown_expired', cardId: countdownCardId });

      // Remove countdown from old card
      cardModifications.push({
        cardId: countdownCardId,
        changes: { hasCountdown: false, countdownTimer: undefined },
      });

      // Pick a new countdown card
      const validCards = board.filter((c) => !c.isDud && !c.isFaceDown && c.id !== countdownCardId);
      if (validCards.length > 0) {
        const newTarget = validCards[Math.floor(nextRandom(rng) * validCards.length)];
        internalState.countdownCardId = newTarget.id;
        internalState.countdownTimer = countdownMs;
        internalState.countdownNeedsTarget = false;
        cardModifications.push({
          cardId: newTarget.id,
          changes: { hasCountdown: true, countdownTimer: Math.max(0, countdownMs / 1000) },
        });
      } else {
        internalState.countdownCardId = undefined;
        internalState.countdownTimer = undefined;
        internalState.countdownNeedsTarget = true;
      }

      return {
        healthDelta: -1,
        cardModifications,
        events,
      };
    }

    return { cardModifications, events };
  },

  getUIModifiers: (
    internalState: Record<string, unknown>,
    _config: unknown
  ): Partial<EnemyUIModifiers> => {
    const countdownCardId = internalState.countdownCardId as string | undefined;
    const countdownTimer = internalState.countdownTimer as number | undefined;

    if (!countdownCardId || countdownTimer === undefined) return {};

    return {
      showCountdownCards: [{ cardId: countdownCardId, timeRemaining: countdownTimer }],
    };
  },
};

/**
 * TripleCardEffect - Places cards that need multiple matches to clear
 * Config: { count: number } - number of triple cards to place
 */
export const TripleCardEffect: EffectBehavior = {
  onRoundStart: (
    board: Card[],
    internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyStartResult> => {
    const { count } = config as { count: number };

    // Pick random cards to become triple cards via unbiased Fisher-Yates shuffle
    const validCards = board.filter((c) => !c.isDud && !c.isFaceDown);
    const shuffled = shuffleWithRng(validCards, rng);
    const targets = shuffled.slice(0, Math.min(count, validCards.length));

    // Track triple cards in internal state
    const tripleCards: Record<string, number> = {};
    for (const card of targets) {
      tripleCards[card.id] = 3; // 3 health
    }
    internalState.tripleCards = tripleCards;

    return {
      cardModifications: targets.map((card) => ({
        cardId: card.id,
        changes: { health: 3 },
      })),
      events: [],
    };
  },

  onValidMatch: (
    matchedCards: Card[],
    _board: Card[],
    internalState: Record<string, unknown>,
    _config: unknown
  ): Partial<EnemyMatchResult> => {
    const tripleCards = (internalState.tripleCards as Record<string, number>) || {};

    // Check if any matched cards are triple cards
    for (const card of matchedCards) {
      if (tripleCards[card.id] !== undefined) {
        tripleCards[card.id]--;
        if (tripleCards[card.id] <= 0) {
          delete tripleCards[card.id];
        }
      }
    }

    return {};
  },
};

/**
 * Composes multiple effect behaviors into a single EnemyInstance.
 * Each effect is independent and their results are merged.
 *
 * @param base - Base enemy metadata (name, icon, tier, description, etc.)
 * @param effects - Array of { behavior, config } pairs to compose
 * @param checkDefeatCondition - Function to check if defeat condition is met
 */
export function composeEffects(
  base: Partial<EnemyInstance>,
  effects: { behavior: EffectBehavior; config: unknown }[],
  checkDefeatCondition?: EnemyInstance['checkDefeatCondition']
): EnemyInstance {
  // Internal state for all effects
  const internalState: Record<string, unknown> = {
    timeSinceMatch: 0,
    timeSinceRemoval: 0,
    timeSinceAttributeChange: 0,
    timeSinceShuffle: 0,
  };

  const dummy = createDummyEnemy();

  return {
    ...dummy,
    ...base,
    name: base.name ?? dummy.name,
    ...(base.alienSlug ? { alienSlug: base.alienSlug } : {}),
    ...(base.legacyName ? { legacyName: base.legacyName } : {}),
    icon: base.icon ?? dummy.icon,
    tier: base.tier ?? dummy.tier,
    description: base.description ?? dummy.description,
    defeatConditionText: base.defeatConditionText ?? dummy.defeatConditionText,

    onRoundStart: (board: Card[], rng?: () => number): EnemyStartResult => {
      // Reset internal state across rounds
      internalState.timeSinceMatch = 0;
      internalState.timeSinceRemoval = 0;
      internalState.timeSinceAttributeChange = 0;
      internalState.timeSinceShuffle = 0;
      internalState.bombTimers = {};
      internalState.countdownCardId = undefined;
      internalState.countdownTimer = undefined;
      internalState.countdownNeedsTarget = false;
      internalState.tripleCards = {};

      const result: EnemyStartResult = {
        cardModifications: [],
        events: [],
      };

      for (const { behavior, config } of effects) {
        if (behavior.onRoundStart) {
          const effectResult = behavior.onRoundStart(board, internalState, config, rng);
          result.cardModifications.push(...(effectResult.cardModifications ?? []));
          result.events.push(...(effectResult.events ?? []));
        }
      }

      return result;
    },

    onTick: (deltaMs: number, board: Card[], rng?: () => number): EnemyTickResult => {
      const result: EnemyTickResult = {
        scoreDelta: 0,
        healthDelta: 0,
        timeDelta: 0,
        cardsToRemove: [],
        cardModifications: [],
        cardsToFlip: [],
        events: [],
        instantDeath: false,
      };

      for (const { behavior, config } of effects) {
        if (behavior.onTick) {
          const effectResult = behavior.onTick(deltaMs, board, internalState, config, rng);
          result.scoreDelta += effectResult.scoreDelta ?? 0;
          result.healthDelta += effectResult.healthDelta ?? 0;
          result.timeDelta += effectResult.timeDelta ?? 0;
          result.cardsToRemove.push(...(effectResult.cardsToRemove ?? []));
          result.cardModifications.push(...(effectResult.cardModifications ?? []));
          result.cardsToFlip.push(...(effectResult.cardsToFlip ?? []));
          result.events.push(...(effectResult.events ?? []));
          result.instantDeath = result.instantDeath || (effectResult.instantDeath ?? false);
        }
      }

      return result;
    },

    onValidMatch: (matchedCards: Card[], board: Card[], rng?: () => number): EnemyMatchResult => {
      // Reset inactivity timer on any match
      internalState.timeSinceMatch = 0;

      const result: EnemyMatchResult = {
        timeDelta: 0,
        pointsMultiplier: 1,
        cardsToRemove: [],
        cardsToFlip: [],
        events: [],
      };

      for (const { behavior, config } of effects) {
        if (behavior.onValidMatch) {
          const effectResult = behavior.onValidMatch(matchedCards, board, internalState, config, rng);
          result.timeDelta += effectResult.timeDelta ?? 0;
          result.pointsMultiplier *= effectResult.pointsMultiplier ?? 1;
          result.cardsToRemove.push(...(effectResult.cardsToRemove ?? []));
          result.cardsToFlip.push(...(effectResult.cardsToFlip ?? []));
          if (effectResult.cardModifications?.length) {
            result.cardModifications = [
              ...(result.cardModifications ?? []),
              ...effectResult.cardModifications,
            ];
          }
          result.events.push(...(effectResult.events ?? []));
        }
      }

      return result;
    },

    onInvalidMatch: (cards: Card[], board: Card[], rng?: () => number): EnemyMatchResult => {
      const result: EnemyMatchResult = {
        timeDelta: 0,
        pointsMultiplier: 1,
        cardsToRemove: [],
        cardsToFlip: [],
        events: [],
      };

      for (const { behavior, config } of effects) {
        if (behavior.onInvalidMatch) {
          const effectResult = behavior.onInvalidMatch(cards, board, internalState, config, rng);
          result.timeDelta += effectResult.timeDelta ?? 0;
          result.pointsMultiplier *= effectResult.pointsMultiplier ?? 1;
          result.cardsToRemove.push(...(effectResult.cardsToRemove ?? []));
          result.cardsToFlip.push(...(effectResult.cardsToFlip ?? []));
          result.events.push(...(effectResult.events ?? []));
        }
      }

      return result;
    },

    onCardDraw: (card: Card, rng?: () => number): Card => {
      let modifiedCard = card;
      for (const { behavior, config } of effects) {
        if (behavior.onCardDraw) {
          modifiedCard = behavior.onCardDraw(modifiedCard, config, rng);
        }
      }
      return modifiedCard;
    },

    checkDefeatCondition: checkDefeatCondition ?? (() => false),

    onRoundEnd: (): void => {
      // Reset state
      internalState.timeSinceMatch = 0;
      internalState.timeSinceRemoval = 0;
      internalState.timeSinceAttributeChange = 0;
      internalState.timeSinceShuffle = 0;
      internalState.bombTimers = {};
      internalState.countdownCardId = undefined;
      internalState.countdownTimer = undefined;
      internalState.countdownNeedsTarget = false;
      internalState.tripleCards = {};
    },

    getUIModifiers: (): EnemyUIModifiers => {
      const modifiers: EnemyUIModifiers = {};

      for (const { behavior, config } of effects) {
        if (behavior.getUIModifiers) {
          const effectMods = behavior.getUIModifiers(internalState, config);
          // Merge defined keys without letting undefined properties overwrite earlier flags,
          // and concatenate array modifiers instead of clobbering them.
          for (const [key, value] of Object.entries(effectMods) as [
            keyof EnemyUIModifiers,
            EnemyUIModifiers[keyof EnemyUIModifiers],
          ][]) {
            if (value === undefined) continue;
            if (key === 'weaponCounters' && Array.isArray(value)) {
              modifiers.weaponCounters = [...(modifiers.weaponCounters ?? []), ...(value as NonNullable<EnemyUIModifiers['weaponCounters']>)];
            } else if (key === 'showBombCards' && Array.isArray(value)) {
              modifiers.showBombCards = [...(modifiers.showBombCards ?? []), ...(value as NonNullable<EnemyUIModifiers['showBombCards']>)];
            } else if (key === 'showCountdownCards' && Array.isArray(value)) {
              modifiers.showCountdownCards = [...(modifiers.showCountdownCards ?? []), ...(value as NonNullable<EnemyUIModifiers['showCountdownCards']>)];
            } else if (key === 'synapseCardIds' && Array.isArray(value)) {
              modifiers.synapseCardIds = [...(modifiers.synapseCardIds ?? []), ...(value as string[])];
            } else {
              (modifiers as Record<string, unknown>)[key] = value;
            }
          }
        }
      }

      return modifiers;
    },

    getStatModifiers: (): EnemyStatModifiers => {
      const modifiers: EnemyStatModifiers = {};

      for (const { behavior, config } of effects) {
        if (behavior.getStatModifiers) {
          Object.assign(modifiers, behavior.getStatModifiers(config));
        }
      }

      return modifiers;
    },
  };
}
