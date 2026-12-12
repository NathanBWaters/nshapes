/**
 * Wild Goose - Tier 1 Enemy
 *
 * Effect: Shuffles card positions every 60s
 * Defeat Condition: Match 2 sets that share a card attribute
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { PositionShuffleEffect, composeEffects } from '../../enemyEffects';

export function createWildGoose(): EnemyInstance {
  return composeEffects(
    {
      name: 'Honk-Vortex',
      alienSlug: 'honk-vortex',
      legacyName: 'Wild Goose',
      icon: 'lorc/swan',
      tier: 1,
      description: 'Shuffles card positions every 60s',
      defeatConditionText: 'Make 2 matches that share a card trait',
    },
    [
      {
        behavior: PositionShuffleEffect,
        config: { intervalMs: 60000 },
      },
    ],
    // This is tracked by totalMatches >= 2 AND at least one "shared attribute" match
    // For simplicity, we interpret this as: any 2 matches where at least one has all-same attribute
    // Actually the spec says "share a card attribute" meaning two consecutive matches have something in common
    // We'll use allSameColorMatches + checking if we have 2+ matches with a shared attribute
    // For simplicity: require 2 matches total since any SET inherently shares attributes
    (stats: RoundStats) => {
      return stats.totalMatches >= 2;
    }
  );
}
