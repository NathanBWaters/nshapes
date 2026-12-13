/** Balance bands & partner-weapon catalog shared across `src/adventure/balance/*` and guardrails. */
import type { WeaponRole } from '../data/weaponRoles';

export type Tier = 'novice' | 'average' | 'expert';
export const TIERS: Tier[] = ['novice', 'average', 'expert'];
export type Band = readonly [number, number];

export const BALANCE_TARGETS = {
  baseDamageShare: [0.6, 1.0] as Band,
  soloLate: {
    damage: [1.3, 8.0], tricks: [1.1, 7.5], gambles: [1.1, 9.0], board: [0.95, 7.0],
    survival: [0.95, 7.0], insight: [0.95, 7.5], tempo: [0.95, 11.5], chains: [1.1, 12.0],
  } satisfies Record<WeaponRole, Band>,
  soloEarly: [1.0, 5.5] as Band,
  soloEarlyMean: 1.08,
  inBuild: [1.06, 4.6] as Band,
  evoLift: [1.04, 2.2] as Band,
  evoRuleLift: [1.05, 1.85] as Band,
  evoLiftMedian: 1.15,
  evoTriggersPerFight: 0.35,
  deadFightShare: 0.6,
  audienceEven: [0.6, 1.9] as Band,
  viablePool: 0.8,
  topPickWithin: 0.45,
  topPicksAtLeast: 4,
  moverShare: 0.15,
} as const;

export const PARTNER_WEAPONS: readonly string[] = ['understudy', 'encore-mask'];
export const PARTNER_WEAPON_IDS: ReadonlySet<string> = new Set(PARTNER_WEAPONS);
export const isPartnerWeapon = (id: string): boolean => PARTNER_WEAPON_IDS.has(id);
