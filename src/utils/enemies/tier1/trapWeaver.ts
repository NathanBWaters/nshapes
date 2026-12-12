/**
 * Trap Weaver - Tier 1 Enemy
 *
 * Effect: Starts with 1 bomb card (10s timer)
 * Defeat Condition: Defuse the bomb (match it before explosion)
 */

import type { Card } from '@/types';
import type { EnemyInstance, RoundStats, EnemyStartResult, EffectBehavior } from '@/types/enemy';
import { BombEffect, composeEffects } from '../../enemyEffects';

/**
 * Custom effect that spawns a bomb card at round start
 */
const SpawnBombEffect: EffectBehavior = {
  onRoundStart: (
    board: Card[],
    _internalState: Record<string, unknown>,
    config: unknown,
    rng?: () => number
  ): Partial<EnemyStartResult> => {
    const { bombTimerMs } = config as { bombTimerMs: number };

    // Pick a random card to place the bomb on
    const validCards = board.filter((c) => !c.isDud && !c.isFaceDown && !c.hasBomb);
    if (validCards.length === 0) return {};

    const nextRandom = rng ? rng() : Math.random();
    const randomCard = validCards[Math.floor(nextRandom * validCards.length)];

    return {
      cardModifications: [
        {
          cardId: randomCard.id,
          changes: { hasBomb: true, bombTimer: Math.max(0, bombTimerMs / 1000) },
        },
      ],
      events: [],
    };
  },
};

export function createTrapWeaver(): EnemyInstance {
  return composeEffects(
    {
      name: 'Dr. Web-Plunger',
      alienSlug: 'dr-web-plunger',
      legacyName: 'Trap Weaver',
      icon: 'carl-olsen/spider-face',
      tier: 1,
      description: 'Starts with 1 bomb card (10s timer)',
      defeatConditionText: 'Defuse the bomb (match it before explosion)',
    },
    [
      {
        behavior: SpawnBombEffect,
        config: { bombTimerMs: 10000 },
      },
      {
        behavior: BombEffect,
        config: { bombChance: 0, bombTimerMs: 10000, minBoardSize: 6 },
      },
    ],
    (stats: RoundStats) => stats.bombsDefused >= 1
  );
}
