/**
 * Lurking Shark - Tier 2 Enemy
 *
 * Effects: 25% face-down cards (simpler, more focused hazard)
 * Defeat Condition: Match 2 face-down cards (cumulative)
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { FaceDownEffect, composeEffects } from '../../enemyEffects';

export function createLurkingShark(): EnemyInstance {
  return composeEffects(
    {
      name: 'Fin-Saucer',
      alienSlug: 'fin-saucer',
      legacyName: 'Lurking Shark',
      icon: 'lorc/shark-jaws',
      tier: 2,
      description: '25% of new cards start face-down; matches flip them back up',
      defeatConditionText: 'Include 2 revealed cards in your matches',
    },
    [
      { behavior: FaceDownEffect, config: { chance: 25, flipChance: 60 } },
    ],
    (stats: RoundStats) => stats.faceDownCardsMatched >= 2
  );
}
