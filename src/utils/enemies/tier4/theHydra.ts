/**
 * Nebula Tri-Hydra (legacy: "The Hydra") — Tier 4 Finale Overlord II (3-Head Cosmic Phases)
 *
 * 3 distinct, counterable Cosmic Cortex Heads (preserves `'The Hydra'` legacy alias 1:1):
 *   - Head I (Blue Cortex): Shifts a card trait every 10s & plants 14s cosmic countdowns.
 *   - Head II (Purple Cortex): Drops 12s Nebula Bombs (18% on draw) with rapid 1-2-3 Snap Parries.
 *   - Head III (Orange Alpha & standalone Summit boss): Shifts traits every 12s, 12s countdowns,
 *     and telegraphed 30s Cosmic Gravity Slam (−2 ♥, zero instantDeath).
 */
import type { EnemyInstance, RoundStats } from '@/types/enemy';
import {
  AttributeChangeEffect,
  BombEffect,
  CountdownEffect,
  composeEffects,
} from '../../enemyEffects';
import { HeavySlamInactivityEffect } from '../heavySlamEffect';

export type HydraHeadPhase = 1 | 2 | 3;

const hydraDefeatCheck = (stats: RoundStats): boolean =>
  stats.totalMatches >= 10 && stats.invalidMatches === 0;

/** Build one of Nebula Tri-Hydra's 3 signature boss phases (all share `alienSlug: 'nebula-tri-hydra'`). */
export function createHydraHead(phase: HydraHeadPhase): EnemyInstance {
  if (phase === 1) {
    return composeEffects(
      {
        name: 'Nebula Tri-Hydra',
        alienSlug: 'nebula-tri-hydra',
        legacyName: 'The Hydra',
        icon: 'lorc/hydra',
        tier: 4,
        description: 'Head I (Blue Cortex) — Shifts a card trait every 10s & plants 14s countdowns.',
        defeatConditionText: 'Match 10 times with no invalid matches',
      },
      [
        { behavior: AttributeChangeEffect, config: { intervalMs: 10000 } },
        { behavior: CountdownEffect, config: { countdownMs: 14000 } },
      ],
      hydraDefeatCheck
    );
  }

  if (phase === 2) {
    return composeEffects(
      {
        name: 'Nebula Tri-Hydra',
        alienSlug: 'nebula-tri-hydra',
        legacyName: 'The Hydra',
        icon: 'lorc/hydra',
        tier: 4,
        description: 'Head II (Purple Cortex) — Drops 12s Nebula Bombs (18% on draw) with rapid 1-2-3 parries.',
        defeatConditionText: 'Match 10 times with no invalid matches',
      },
      [
        { behavior: BombEffect, config: { bombChance: 18, bombTimerMs: 12000, minBoardSize: 6 } },
      ],
      hydraDefeatCheck
    );
  }

  // Head 3 (Orange Alpha final head & standalone Summit boss)
  return composeEffects(
    {
      name: 'Nebula Tri-Hydra',
      alienSlug: 'nebula-tri-hydra',
      legacyName: 'The Hydra',
      icon: 'lorc/hydra',
      tier: 4,
      description: 'Head III (Orange Alpha) — Shifts traits every 12s, 12s countdowns & 30s Cosmic Gravity Slam (−2 Hearts).',
      defeatConditionText: 'Match 10 times with no invalid matches',
    },
    [
      { behavior: AttributeChangeEffect, config: { intervalMs: 12000 } },
      { behavior: CountdownEffect, config: { countdownMs: 12000 } },
      { behavior: HeavySlamInactivityEffect, config: { maxMs: 30000, hearts: 2 } },
    ],
    hydraDefeatCheck
  );
}

/** Canonical Tier 4 Finale Boss II entry point (Nebula Tri-Hydra, legacy alias: "The Hydra"). */
export function createTheHydra(): EnemyInstance {
  return createHydraHead(3);
}

/** Alias matching the new canonical alien name. */
export const createNebulaTriHydra = createTheHydra;
