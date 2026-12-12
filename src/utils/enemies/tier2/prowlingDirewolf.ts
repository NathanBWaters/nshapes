/**
 * Prowling Direwolf - Tier 2 Enemy
 *
 * Effects: Junk Rat (6% dud) + Wild Goose (50s shuffle)
 * Defeat Condition: Get a 6-match streak
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { DudCardEffect, PositionShuffleEffect, composeEffects } from '../../enemyEffects';

export function createProwlingDirewolf(): EnemyInstance {
  return composeEffects(
    {
      name: 'Howl-Scrambler',
      alienSlug: 'howl-scrambler',
      legacyName: 'Prowling Direwolf',
      icon: 'lorc/direwolf',
      tier: 2,
      description: '6% dud chance, shuffles positions every 50s',
      defeatConditionText: 'Get a 6-match streak',
    },
    [
      { behavior: DudCardEffect, config: { chance: 6 } },
      { behavior: PositionShuffleEffect, config: { intervalMs: 50000 } },
    ],
    (stats: RoundStats) => stats.maxStreak >= 6
  );
}
