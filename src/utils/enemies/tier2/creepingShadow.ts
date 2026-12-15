/**
 * Creeping Shadow - Tier 2 Enemy
 *
 * Effects: Masked Bandit (no hints) + Foggy Frog (-35% hint gain)
 * Defeat Condition: Match each color at least 3 times (cumulative)
 */

import type { RoundStats } from '@/types/enemy';
import { ATTRIBUTE_VALUES } from '../../gameUtils';
import { HintDisableEffect, WeaponCounterEffect, composeEffects } from '../../enemyEffects';

export function createCreepingShadow() {
  return composeEffects(
    {
      name: 'Umbra-Lens',
      alienSlug: 'umbra-lens',
      legacyName: 'Creeping Shadow',
      icon: 'lorc/beast-eye',
      tier: 2,
      description: 'No auto or manual hints, hint gain divided by 3',
      defeatConditionText: 'Match each color at least 3 times',
    },
    [
      { behavior: HintDisableEffect, config: { disableAuto: true, disableManual: true } },
      { behavior: WeaponCounterEffect, config: { type: 'hint', reduction: 35 } },
    ],
    (stats: RoundStats) => {
      return ATTRIBUTE_VALUES.color.every(color => (stats.colorMatchCounts.get(color) || 0) >= 3);
    }
  );
}
