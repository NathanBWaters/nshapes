/**
 * Starfall Summit — Daily Climb Mutator Modifiers.
 *
 * Bridges the canonical rotating Daily Mutator catalog in
 * `src/adventure/dailySeed.ts` to concrete, pure Summit run modifiers.
 */
import {
  getDailySummitConfig,
  getSummitDailyMutator,
  SUMMIT_DAILY_MUTATORS,
  type DailySummitConfig,
  type SummitDailyMutator,
  type SummitDailyMutatorId,
} from '@/adventure/dailySeed';
import type { WeaponRole } from '@/adventure/data/weaponRoles';

export {
  getDailySummitConfig,
  getSummitDailyMutator,
  SUMMIT_DAILY_MUTATORS,
  type DailySummitConfig,
  type SummitDailyMutator,
  type SummitDailyMutatorId,
};

export interface DailyMutatorModifiers {
  extraElites: number;
  eliteCoinScale: number;
  shopPriceScale: number;
  parrySpeedScale: number;
  parryBonusCoins: number;
  extraEvolutionDurationMs: number;
  extraEvolutionChargeBonus: number;
  evolutionLabBonus: number;
  startingCoinsDelta: number;
  startingGracesDelta: number;
  startingHintsDelta: number;
  maxHeartsDelta: number;
  heavyHitterBonus: number;
  favoredRole?: WeaponRole;
}

const DEFAULT_MODS: DailyMutatorModifiers = {
  extraElites: 0,
  eliteCoinScale: 1,
  shopPriceScale: 1,
  parrySpeedScale: 1,
  parryBonusCoins: 0,
  extraEvolutionDurationMs: 0,
  extraEvolutionChargeBonus: 0,
  evolutionLabBonus: 0,
  startingCoinsDelta: 0,
  startingGracesDelta: 0,
  startingHintsDelta: 0,
  maxHeartsDelta: 0,
  heavyHitterBonus: 0,
};

export const dailyMutatorModifiers = (id?: SummitDailyMutatorId | null): DailyMutatorModifiers => {
  switch (id) {
    case 'catalyst_surge':
      return {
        ...DEFAULT_MODS,
        extraEvolutionDurationMs: 6000,
        extraEvolutionChargeBonus: 0,
        evolutionLabBonus: 1,
      };
    case 'double_elites':
      return {
        ...DEFAULT_MODS,
        extraElites: 1,
        eliteCoinScale: 1.35,
      };
    case 'gamble_mastery':
      return {
        ...DEFAULT_MODS,
        startingCoinsDelta: 45,
        startingGracesDelta: 1,
        favoredRole: 'gambles',
      };
    case 'hyper_parries':
      return {
        ...DEFAULT_MODS,
        parrySpeedScale: 0.88,
        parryBonusCoins: 8,
      };
    case 'golden_bazaar':
      return {
        ...DEFAULT_MODS,
        startingCoinsDelta: 60,
        shopPriceScale: 0.85,
      };
    case 'glass_sprint':
      return {
        ...DEFAULT_MODS,
        maxHeartsDelta: -1,
        heavyHitterBonus: 2,
        startingHintsDelta: 1,
      };
    default:
      return DEFAULT_MODS;
  }
};
