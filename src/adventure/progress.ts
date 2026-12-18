/** Pure progression logic: unlock rules, star rewards, bounties, evolution equipping, slots, and save migration. */
import type { CharacterName } from '@/types';
import {
  isLegacyFighterName, migrateCharacterName, migrateClaimedMapKeys, migrateCoachMarkList,
  migrateFighterList, migrateFighterNumberRecord, normalizeFighterName,
} from '@/utils/fighterMigration';
import { FINALE_BOSS_SLUGS, isFinaleBossSlug } from '@/utils/alienRoster';
import type {
  AdventureSave, BountyDef, BountyStats, FinaleBossSlug, LevelDef, RewardDef,
  RunState, SummitBlueprint, SynergyAttrId, Unlock, UnlockReveal, UnlockableFeature, UpgradeDef,
} from './types';
import {
  DEFAULT_FINALE_BOSS_SLUG, FINALE_LEVEL_IDS, FINALE_LEVEL_ID_BY_SLUG, FINALE_SLUG_BY_LEVEL_ID,
  LEVELS, MAIN_LEVELS, SIDE_PATHS, branchStars, branchUnlockChallenge, branchUnlockChallengeId, getLevel,
  isFinaleLevel, isFinaleLevelId, isPathHidden, mainIndexOf,
} from './data/levels';
import { BIOMES, getBiome } from './data/biomes';
import { MECHANICS } from './data/mechanics';
import { FIGHTERS, STARTING_FIGHTERS } from './data/fighters';
import { MAP_KEYS, getMapKey, isMapKeyClaimed, isMapKeyReached, lockedFighters, mapKeyAfter } from './data/mapKeys';
import { UPGRADES, getUpgrade, LEGACY_WEAPON_LEVEL_COSTS } from './data/upgrades';
import { getArmoryWeapon, resolveLegacyWeapon } from './data/armory';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, TUNING_COSTS } from './data/weaponStats';
import { LEGACY_WEAPON_RARITY, WEAPONS } from '@/utils/gameDefinitions';
import { BOUNTIES, LEGACY_BOUNTY_ID_MAP, getBounty, getWeaponBounties, isBountyUnlocked, isBountyWeaponOwned, readFightMetric } from './data/bounties';
import { WEAPON_EVOLUTIONS, defaultEvolutionForWeapon, getWeaponEvolution, isWeaponEvolutionId } from './data/weaponEvolutions';
import { ALL_WARDROBE_ASSET_KEYS, cosmeticsForBountyMilestone, cosmeticsForFinaleBoss, isValidWardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { CAMPAIGN_FEATURES, FEATURES } from './data/features';
import { challengeBonusRewardOf, clearRewardOf, starRewards, unlockablesOf } from './data/rewards';
import { levelChallengesOf, levelMaxStars } from './data/levelChallenges';
import { computeRunCompletedChallengeIds } from './engine/challenges';
import {
  applyTailwindStarCap, computeHiddenPurseDeposit, computeRetreatCoins, isTailwindOffered,
} from './data/relief';
import {
  LENS_SLOT_2_UNLOCK_LEVEL, SLOT_4_UNLOCK_LEVEL, SLOT_5_UNLOCK_LEVEL,
  charmSlotsOf, equippedLensForWeapon, fightCharms, swapLensSlotsOf,
} from './loadout';
import {
  MAX_SUMMIT_BLUEPRINTS, STARTER_SWAP_LENS_ID, SWAP_LENSES, getSwapLens, isSwapLensId,
} from './swaps/catalog';
import { isSwapSpecEligibleForWeapon } from './swaps/resolve';
import { UNDERSTUDY_ID } from './data/adventureWeapons';
import { normalizeSynergyId } from './data/synergyIds';
import { tuningSpent, weaponBuilds, weaponLevel } from './weaponLevels';

export type { Unlock, UnlockReveal };
export { getBounty, getWeaponBounties, isBountyUnlocked, isBountyWeaponOwned };
export const STARTER_EVOLUTION_ID = 'blast-powder:cluster-charge';

type ClearSave = Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>;
type ChallengeSave = Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'completedChallenges'>>;

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const sumSlice = (costs: readonly number[], count: number) => sum(costs.slice(0, Math.max(0, Math.min(costs.length, count))));
const clampTuningTier = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(MAX_TUNING_TIER, Math.floor(v)) : 0;
const addCoins = (save: AdventureSave, n: number): AdventureSave =>
  n > 0 ? { ...save, coins: save.coins + n, lifetimeCoins: save.lifetimeCoins + n } : save;
const burstHiddenPurse = (save: AdventureSave): { save: AdventureSave; burst: number } => {
  const raw = save.hiddenPurse;
  if (!save.coinsUnlocked || typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return { save, burst: 0 };
  const burst = Math.floor(raw);
  return { save: { ...addCoins(save, burst), hiddenPurse: 0 }, burst };
};

export const createNewSave = (): AdventureSave => ({
  version: 1, coins: 0, lifetimeCoins: 0, stars: {}, clearedLevels: [], completedChallenges: {},
  activeChallengeToggles: {}, plays: {}, unlockedFighters: [...STARTING_FIGHTERS],
  armory: [], charms: [], equippedEvolutions: {}, unlockedWeaponEvolutions: [],
  unlockedCosmetics: [], bountiesUnlocked: false, completedBounties: [], bountyProgress: {},
  bountyStats: {
    totalSets: 0, rainbowSets: 0, purityChains: 0, threeStepPurities: 0, flawlessTimedWins: 0,
    maxOverkill: 0, evolutionsForged: 0, destructiveFights: 0, fighterWins: {}, trapsDefused: 0, biggestHit: 0, parriesLanded: 0,
  },
  discoveredEvolutions: [], legacyEvoMigrated: true,
  upgrades: {}, weaponTuning: {},
  coinsUnlocked: false, workshopUnlocked: false, seenMechanics: [], seenCoachMarks: [],
  selectedFighter: 'Orange Tabby', musicOn: true, effectsOn: true, revealedPaths: [],
  claimedMapKeys: {}, consecutiveLosses: {}, hiddenPurse: 0,
  tailwindActive: false, bestFoeHpPct: {}, endingSeen: false, defeatedFinaleBosses: [],
  swapsUnlocked: false, unlockedSwapLenses: [], equippedSwapLenses: {},
  summitBlueprints: [], activeBlueprintId: null,
}) as unknown as AdventureSave;

export const isLevelCleared = (save: ClearSave, levelId: string): boolean =>
  Boolean(save.clearedLevels?.includes(levelId) || (save.stars[levelId] ?? 0) >= 1);
export const completedChallengesFor = (save: Partial<Pick<AdventureSave, 'completedChallenges'>>, levelId: string): string[] =>
  save.completedChallenges?.[levelId] ?? [];
export const activeChallengeTogglesFor = (save: Partial<Pick<AdventureSave, 'activeChallengeToggles'>>, levelId: string): string[] =>
  save.activeChallengeToggles?.[levelId] ?? [];

export const levelStarsEarned = (save: ChallengeSave, level: Pick<LevelDef, 'id' | 'challenges' | 'rules'>): number => {
  const max = levelMaxStars(level);
  const rawStored = save.stars[level.id] ?? 0;
  const safeStored = Number.isFinite(rawStored) ? Math.max(0, Math.floor(rawStored)) : 0;
  const chs = levelChallengesOf(level);
  const doneIds = save.completedChallenges?.[level.id];
  if (doneIds?.length && chs.length > 0) {
    const doneSet = new Set(doneIds);
    const challengeSum = chs.reduce((acc, c) => (doneSet.has(c.id) ? acc + c.stars : acc), 0);
    return Math.min(max, Math.max(challengeSum, safeStored));
  }
  return max > 0 ? Math.min(max, safeStored) : safeStored;
};
export const isLevelMastered = (save: ChallengeSave, level: Pick<LevelDef, 'id' | 'challenges' | 'rules'>): boolean => {
  const max = levelMaxStars(level);
  return max > 0 && levelStarsEarned(save, level) >= max;
};

export const toggleLevelChallenge = (save: AdventureSave, levelId: string, challengeId: string): AdventureSave => {
  const level = LEVELS.find(l => l.id === levelId);
  if (!level || !levelChallengesOf(level).some(c => c.id === challengeId && c.mode === 'toggle')) return save;
  const cur = save.activeChallengeToggles?.[levelId] ?? [];
  const turningOn = !cur.includes(challengeId);
  const nextList = turningOn ? [...cur, challengeId] : cur.filter(id => id !== challengeId);
  const nextToggles = { ...(save.activeChallengeToggles ?? {}) };
  if (nextList.length > 0) nextToggles[levelId] = nextList; else delete nextToggles[levelId];
  return { ...save, activeChallengeToggles: nextToggles, ...(turningOn ? { tailwindActive: false } : {}) };
};

export const isMapAndCampUnlocked = (save: ClearSave & Pick<AdventureSave, 'workshopUnlocked' | 'unlockedFighters'>): boolean =>
  isLevelCleared(save, '1-3') || Boolean(save.workshopUnlocked) || (save.unlockedFighters?.length ?? 0) > 1;
export const CAMPAIGN_STARS = LEVELS.reduce((acc, l) => acc + levelMaxStars(l), 0);
export const totalStarsEarned = (save: AdventureSave): number => Object.values(save.stars).reduce((a, b) => a + b, 0);
export const totalStars = totalStarsEarned;
export const maxStars = (): number => CAMPAIGN_STARS;
const BIOME_ORDER = BIOMES.map(b => b.id);

/**
 * True when every main-road level in every world preceding `biomeId` has been cleared
 * (including Friendly Tailwind clears), so struggling players are never hard-locked
 * at a World Star Gate with 0★ after beating the preceding world's boss.
 */
export const hasClearedPrecedingWorlds = (save: ClearSave, biomeId: LevelDef['biome']): boolean => {
  const idx = BIOME_ORDER.indexOf(biomeId);
  if (idx <= 0) return true;
  const earlierBiomes = new Set(BIOME_ORDER.slice(0, idx));
  const earlierMainLevels = MAIN_LEVELS.filter(l => earlierBiomes.has(l.biome));
  return earlierMainLevels.length > 0 && earlierMainLevels.every(l => isLevelCleared(save, l.id));
};

export const isBiomeOpen = (save: AdventureSave, biomeId: LevelDef['biome']): boolean =>
  totalStarsEarned(save) >= getBiome(biomeId).starGate || hasClearedPrecedingWorlds(save, biomeId);
export const hasClearedAnyFinaleBoss = (save: ClearSave & Pick<AdventureSave, 'defeatedFinaleBosses'>): boolean =>
  FINALE_LEVEL_IDS.some(id => isLevelCleared(save, id)) || (save.defeatedFinaleBosses?.length ?? 0) > 0;

export const defeatedFinaleBossesOf = (save: ClearSave & Pick<AdventureSave, 'defeatedFinaleBosses'>): FinaleBossSlug[] => {
  const out: FinaleBossSlug[] = [];
  for (const slug of save.defeatedFinaleBosses ?? []) if (isFinaleBossSlug(slug) && !out.includes(slug)) out.push(slug);
  for (const id of FINALE_LEVEL_IDS) if (isLevelCleared(save, id) && !out.includes(FINALE_SLUG_BY_LEVEL_ID[id])) out.push(FINALE_SLUG_BY_LEVEL_ID[id]);
  return out;
};

const charmSlots = charmSlotsOf;
const equippedCharms = fightCharms;
export {
  BASE_CHARM_SLOTS, LENS_SLOT_2_UNLOCK_LEVEL, MAX_CHARM_SLOTS, SLOT_4_UNLOCK_LEVEL, SLOT_5_UNLOCK_LEVEL,
  bossUnlockedCharmSlots, equippedLensForWeapon, swapLensSlotsOf,
} from './loadout';
export { charmSlots, equippedCharms };

const weaponIdOfEvolution = (evoId: string): string | undefined => {
  const def = getWeaponEvolution(evoId);
  if (def) return def.weaponId;
  const sep = evoId.indexOf(':');
  return sep > 0 ? evoId.slice(0, sep) : undefined;
};
export const unlockedEvolutionsForWeapon = (save: Pick<AdventureSave, 'unlockedWeaponEvolutions'>, weaponId: string): string[] =>
  (save.unlockedWeaponEvolutions ?? []).filter(id => weaponIdOfEvolution(id) === weaponId);
export const equippedEvolutionOf = (save: Pick<AdventureSave, 'equippedEvolutions' | 'unlockedWeaponEvolutions'>, weaponId: string): string | null => {
  const cur = save.equippedEvolutions?.[weaponId];
  return cur && (save.unlockedWeaponEvolutions ?? []).includes(cur) && weaponIdOfEvolution(cur) === weaponId
    ? cur : (unlockedEvolutionsForWeapon(save, weaponId)[0] ?? null);
};
export const equipWeaponEvolution = (save: AdventureSave, weaponId: string, evoId: string): AdventureSave =>
  !isWeaponEvolutionId(evoId) || weaponIdOfEvolution(evoId) !== weaponId ||
  !(save.unlockedWeaponEvolutions ?? []).includes(evoId) || save.equippedEvolutions?.[weaponId] === evoId
    ? save : { ...save, equippedEvolutions: { ...(save.equippedEvolutions ?? {}), [weaponId]: evoId } };

export const equipCharm = (save: AdventureSave, weaponId: string): AdventureSave => {
  const charms = equippedCharms(save);
  return !save.armory.includes(weaponId) || charms.includes(weaponId) || charms.length >= charmSlots(save) ? save : { ...save, charms: [...charms, weaponId] };
};
export const unequipCharm = (save: AdventureSave, weaponId: string): AdventureSave =>
  save.charms.includes(weaponId) ? { ...save, charms: save.charms.filter(id => id !== weaponId) } : save;
export const toggleCharm = (save: AdventureSave, weaponId: string): AdventureSave =>
  equippedCharms(save).includes(weaponId) ? unequipCharm(save, weaponId) : equipCharm(save, weaponId);
export const swapCharm = (save: AdventureSave, replaceId: string, withId: string): AdventureSave => {
  const charms = equippedCharms(save);
  const idx = charms.indexOf(replaceId);
  if (!save.armory.includes(withId) || charms.includes(withId) || idx < 0) return save;
  const next = [...charms];
  next[idx] = withId;
  return { ...save, charms: next };
};
const trimEquipped = (save: AdventureSave): AdventureSave => {
  const charms = equippedCharms(save);
  return charms.length === save.charms.length && charms.every((x, i) => x === save.charms[i]) ? save : { ...save, charms };
};

// ─── Swap Lenses & Summit Trophy Blueprints ─────────────────────────────────

/**
 * Socket a singleton owned Swap Lens onto an owned Armory weapon.
 * Enforces:
 *  - `save.swapsUnlocked`, ownership of `lensId` & `weaponId`, eligibility (no no-ops / self-loops),
 *  - singleton `lensId` (moving a lens unbinds it from its prior weapon),
 *  - unique `weaponId` (replaces any prior lens on that same weapon),
 *  - total socketed lenses <= `swapLensSlotsOf(save)` (1 in W3, 2 after 3-10 Boss clear),
 *  - mutual exclusion on the SAME weapon with `activeBlueprintId` (auto-disables Blueprint on that weapon).
 */
export const equipSwapLens = (
  save: AdventureSave,
  lensId: string,
  weaponId: string,
  evoId?: string
): AdventureSave => {
  if (!save.swapsUnlocked) return save;
  const maxSlots = swapLensSlotsOf(save);
  if (maxSlots <= 0) return save;
  const lens = getSwapLens(lensId);
  if (!lens) return save;
  if (!(save.unlockedSwapLenses ?? []).includes(lensId)) return save;
  if (weaponId === UNDERSTUDY_ID || !save.armory.includes(weaponId)) return save;

  const resolvedEvoId =
    evoId && isWeaponEvolutionId(evoId) && weaponIdOfEvolution(evoId) === weaponId
      ? evoId
      : equippedEvolutionOf(save, weaponId) ?? undefined;
  if (
    !isSwapSpecEligibleForWeapon(weaponId, lens.payload, {
      evoId: resolvedEvoId,
      builds: weaponBuilds(save),
    })
  ) {
    return save;
  }

  const nextEquipped: Record<string, { weaponId: string; evoId?: string }> = {
    ...(save.equippedSwapLenses ?? {}),
  };
  const alreadyEquipped = Object.prototype.hasOwnProperty.call(nextEquipped, lensId);

  // Remove any OTHER lens sitting on this same weapon
  for (const [otherLensId, binding] of Object.entries(nextEquipped)) {
    if (otherLensId !== lensId && binding?.weaponId === weaponId) {
      delete nextEquipped[otherLensId];
    }
  }

  // Enforce Lens Belt Slot cap when adding a brand-new lens to a fresh weapon
  if (!alreadyEquipped && Object.keys(nextEquipped).length >= maxSlots) {
    return save;
  }

  nextEquipped[lensId] = {
    weaponId,
    ...(resolvedEvoId && (lens.slot === 'evo_condition' || lens.slot === 'trait') ? { evoId: resolvedEvoId } : {}),
  };

  // Mutually exclusive with an active Summit Blueprint on the SAME weapon
  let nextActiveBp = save.activeBlueprintId ?? null;
  if (nextActiveBp) {
    const activeBp = (save.summitBlueprints ?? []).find(b => b.id === nextActiveBp);
    if (activeBp && activeBp.weaponId === weaponId) {
      nextActiveBp = null;
    }
  }

  return {
    ...save,
    equippedSwapLenses: nextEquipped,
    activeBlueprintId: nextActiveBp,
  };
};

/** Remove a socketed Swap Lens by `lensId` back to the free tray. */
export const unequipSwapLens = (save: AdventureSave, lensId: string): AdventureSave => {
  const cur = save.equippedSwapLenses;
  if (!cur || !Object.prototype.hasOwnProperty.call(cur, lensId)) return save;
  const nextEquipped = { ...cur };
  delete nextEquipped[lensId];
  return { ...save, equippedSwapLenses: nextEquipped };
};

/** Remove whichever Swap Lens is currently socketed onto `weaponId`. */
export const unequipLensOnWeapon = (save: AdventureSave, weaponId: string): AdventureSave => {
  const found = equippedLensForWeapon(save, weaponId);
  return found ? unequipSwapLens(save, found.lensId) : save;
};

/**
 * Save (or replace) a Starfall Summit Trophy Blueprint into Adventure Armory.
 * Enforces strictly 1 Blueprint per `weaponId` (newer replaces older) and max 12 total.
 */
export const upsertSummitBlueprint = (
  save: AdventureSave,
  blueprint: SummitBlueprint
): AdventureSave => {
  if (!blueprint?.id || !blueprint.weaponId || !getArmoryWeapon(blueprint.weaponId)) return save;
  if (!Array.isArray(blueprint.swaps) || blueprint.swaps.length === 0) return save;

  const existing = save.summitBlueprints ?? [];
  const replaced = existing.find(b => b.weaponId === blueprint.weaponId || b.id === blueprint.id);
  const filtered = existing.filter(b => b.weaponId !== blueprint.weaponId && b.id !== blueprint.id);
  // Newest first, capped at MAX_SUMMIT_BLUEPRINTS (12)
  const nextList = [blueprint, ...filtered].slice(0, MAX_SUMMIT_BLUEPRINTS);
  const keptIds = new Set(nextList.map(b => b.id));

  let nextActiveId = save.activeBlueprintId ?? null;
  if (replaced && nextActiveId === replaced.id) {
    nextActiveId = blueprint.id;
  } else if (nextActiveId && !keptIds.has(nextActiveId)) {
    nextActiveId = null;
  }

  return {
    ...save,
    summitBlueprints: nextList,
    activeBlueprintId: nextActiveId,
  };
};

/**
 * Toggle a saved Summit Trophy Blueprint ON or OFF in Adventure Mode.
 * Enforces:
 *  - Strictly 1 active Blueprint at a time (toggling another switches the previous OFF),
 *  - Weapon must be owned in `save.armory` (never bypasses campaign unlock gates),
 *  - Does NOT consume an Adventure Swap Lens Belt Slot,
 *  - Mutually exclusive with a Swap Lens on the SAME weapon (auto-unslots that weapon's Lens).
 */
export const toggleActiveBlueprint = (
  save: AdventureSave,
  blueprintId: string | null
): AdventureSave => {
  if (!blueprintId || save.activeBlueprintId === blueprintId) {
    return save.activeBlueprintId ? { ...save, activeBlueprintId: null } : save;
  }
  const bp = (save.summitBlueprints ?? []).find(b => b.id === blueprintId);
  if (!bp || !save.armory.includes(bp.weaponId)) return save;

  const clearedLens = unequipLensOnWeapon(save, bp.weaponId);
  return {
    ...clearedLens,
    activeBlueprintId: bp.id,
  };
};
export const LEGACY_FIGHTER_LEVEL_COSTS = [60, 120, 200, 320, 480, 700, 1000, 1400, 1900] as const;
export const LEGACY_CHARM_BELT_EXTRA_COSTS = [900, 2000] as const;
export const LEGACY_TAROT_DECK_COSTS = [800, 2400] as const;
export const LEGACY_SECOND_WIND_COSTS = [1000, 2800, 6400] as const;

export const legacyCharmBeltRefund = (beltTier: number | undefined): number => sumSlice(LEGACY_CHARM_BELT_EXTRA_COSTS, Math.min(3, Math.floor(Number(beltTier) || 0)) - 1);
export const legacyTarotDeckRefund = (deckTier: number | undefined): number => sumSlice(LEGACY_TAROT_DECK_COSTS, Math.floor(Number(deckTier) || 0));
export const legacySecondWindRefund = (secondWindTier: number | undefined): number => sumSlice(LEGACY_SECOND_WIND_COSTS, Math.floor(Number(secondWindTier) || 0));
export const legacyFighterRefund = (fighterLevels: Record<string, number> | undefined): number =>
  Object.values(fighterLevels ?? {}).reduce((acc, lvl) => acc + sumSlice(LEGACY_FIGHTER_LEVEL_COSTS, Math.floor(Number(lvl) || 1) - 1), 0);

const legacyRarityOf = (id: string) =>
  (Object.prototype.hasOwnProperty.call(LEGACY_WEAPON_RARITY, id) ? LEGACY_WEAPON_RARITY[id] : undefined) ??
  WEAPONS.find(w => w.id === id)?.rarity ?? 'common';
const resolveWeaponId = (id: string) => (getArmoryWeapon(id) ? { id, tier: 0 } : resolveLegacyWeapon(id));

export const migrateWeaponIds = (save: AdventureSave): AdventureSave => {
  const legacyWeaponTiers: Record<string, number> = { ...(save.legacyWeaponTiers ?? {}) };
  const armory: string[] = [];
  for (const old of save.armory) {
    const to = resolveWeaponId(old);
    if (!to) continue;
    if (!armory.includes(to.id)) armory.push(to.id);
    if (to.tier > 0) legacyWeaponTiers[to.id] = Math.min(MAX_WEAPON_LEVEL - 1, Math.max(legacyWeaponTiers[to.id] ?? 0, to.tier));
  }
  let refund = 0;
  for (const [old, tier] of Object.entries(save.weaponUpgrades ?? {})) {
    refund += sumSlice(LEGACY_WEAPON_LEVEL_COSTS[legacyRarityOf(old)], Math.min(3, Math.floor(Number(tier) || 0)));
  }
  const charms: string[] = [];
  for (const old of save.charms) { const to = resolveWeaponId(old); if (to && !charms.includes(to.id)) charms.push(to.id); }
  const weaponTuning: Record<string, Record<string, number>> = {};
  for (const [old, tuning] of Object.entries(save.weaponTuning ?? {})) {
    if (!tuning || typeof tuning !== 'object' || Array.isArray(tuning)) continue;
    const to = resolveWeaponId(old);
    if (to) {
      const target = weaponTuning[to.id] ?? {};
      for (const [statKey, rawVal] of Object.entries(tuning)) {
        const tier = clampTuningTier(rawVal);
        if (tier <= 0) continue;
        const existing = target[statKey] ?? 0;
        if (existing > 0) { refund += sumSlice(TUNING_COSTS, Math.min(existing, tier)); target[statKey] = Math.max(existing, tier); }
        else target[statKey] = tier;
      }
      if (Object.keys(target).length > 0) weaponTuning[to.id] = target;
    } else {
      for (const val of Object.values(tuning)) refund += sumSlice(TUNING_COSTS, clampTuningTier(val));
    }
  }
  const { weaponUpgrades: _wu, legacyWeaponTiers: _lwt, ...cleanSave } = save as AdventureSave & {
    weaponUpgrades?: unknown; legacyWeaponTiers?: unknown;
  };
  return {
    ...cleanSave,
    coins: save.coins + refund,
    armory,
    charms,
    weaponTuning,
    ...(Object.keys(legacyWeaponTiers).length > 0 ? { legacyWeaponTiers } : {}),
  } as AdventureSave;
};

const migrateCompletedBounties = (completed: readonly string[] | undefined): string[] => {
  const out: string[] = [];
  for (const id of completed ?? []) {
    if (typeof id !== 'string' || !id) continue;
    const mapped = Object.prototype.hasOwnProperty.call(LEGACY_BOUNTY_ID_MAP, id) ? LEGACY_BOUNTY_ID_MAP[id] : id;
    if (getBounty(mapped) && !out.includes(mapped)) out.push(mapped);
  }
  return out;
};

const normalizeCoachMarks = (keys: readonly string[] | undefined): string[] => {
  const out: string[] = [];
  for (const k of migrateCoachMarkList(keys)) {
    let nextKey = k;
    for (const prefix of ['passives_', 'fighter_tutorial_'] as const) {
      if (k.startsWith(prefix) && isLegacyFighterName(k.slice(prefix.length))) nextKey = `${prefix}${normalizeFighterName(k.slice(prefix.length))}`;
    }
    if (!out.includes(nextKey)) out.push(nextKey);
  }
  return out;
};

const pruneWeaponTuningToArmory = (
  weaponTuning: Record<string, Record<string, number>> | undefined, armory: readonly string[]
): Record<string, Record<string, number>> => {
  const owned = new Set(armory);
  const clean: Record<string, Record<string, number>> = {};
  for (const [weaponId, statMap] of Object.entries(weaponTuning ?? {})) {
    if (!owned.has(weaponId) || !statMap || typeof statMap !== 'object' || Array.isArray(statMap)) continue;
    const kept: Record<string, number> = {};
    for (const [statKey, rawVal] of Object.entries(statMap)) {
      const tier = clampTuningTier(rawVal);
      if (tier > 0) kept[statKey] = tier;
    }
    if (Object.keys(kept).length > 0) clean[weaponId] = kept;
  }
  return clean;
};

const migrateSaveCore = (save: AdventureSave): AdventureSave => {
  const beltRefund = legacyCharmBeltRefund(save.upgrades?.charm_belt);
  const deckRefund = legacyTarotDeckRefund(save.upgrades?.tarot_deck);
  const secondWindRefund = legacySecondWindRefund(save.upgrades?.second_wind);
  const upgrades: Record<string, number> = { ...(save.upgrades ?? {}) };
  if (beltRefund > 0) upgrades.charm_belt = 1;
  delete upgrades.tarot_deck;
  delete upgrades.second_wind;
  const {
    unlockedArcana: _a, activeArcana: _b, equippedArcana: _c, cauldronWager: _w,
    fighterLevels: _fl, charm: _ch, ...rest
  } = save as AdventureSave & {
    unlockedArcana?: unknown; activeArcana?: unknown; equippedArcana?: unknown; cauldronWager?: unknown;
    fighterLevels?: unknown; charm?: unknown;
  };
  const equippedEvolutions: Record<string, string> = {};
  for (const [wId, evoId] of Object.entries(save.equippedEvolutions ?? {})) {
    if (isWeaponEvolutionId(evoId) && weaponIdOfEvolution(evoId) === wId) equippedEvolutions[wId] = evoId;
  }
  const unlockedFighters = migrateFighterList(save.unlockedFighters);
  const next = {
    ...rest,
    coins: save.coins + legacyFighterRefund(save.fighterLevels) + beltRefund + deckRefund + secondWindRefund,
    upgrades,
    seenMechanics: [...new Set((save.seenMechanics ?? []).filter(m => m !== 'graces').map(m => (m === 'fighter_grace' ? 'fighter_grudge' : m)))],
    selectedFighter: migrateCharacterName(save.selectedFighter),
    unlockedFighters: unlockedFighters.length > 0 ? unlockedFighters : [...STARTING_FIGHTERS],
    claimedMapKeys: migrateClaimedMapKeys(save.claimedMapKeys), seenCoachMarks: normalizeCoachMarks(save.seenCoachMarks),
    charms: save.charms ?? [], equippedEvolutions,
    unlockedWeaponEvolutions: (save.unlockedWeaponEvolutions ?? []).filter(isWeaponEvolutionId),
    completedBounties: migrateCompletedBounties(save.completedBounties), bountyProgress: save.bountyProgress ?? {},
    bountyStats: {
      ...save.bountyStats,
      fighterWins: migrateFighterNumberRecord<Partial<Record<CharacterName, number>>>(save.bountyStats?.fighterWins, 'sum'),
      parriesLanded: save.bountyStats?.parriesLanded ?? 0,
    },
    consecutiveLosses: save.consecutiveLosses ?? {}, hiddenPurse: save.hiddenPurse ?? 0,
    tailwindActive: save.tailwindActive ?? false, bestFoeHpPct: save.bestFoeHpPct ?? {},
    clearedLevels: Array.isArray(save.clearedLevels) ? [...new Set(save.clearedLevels)] : [],
    completedChallenges: save.completedChallenges ? { ...save.completedChallenges } : {},
    activeChallengeToggles: save.activeChallengeToggles ? { ...save.activeChallengeToggles } : {},
    endingSeen: save.endingSeen ?? false,
  } as AdventureSave;
  if (save.charm && !next.charms.includes(save.charm)) next.charms = [save.charm, ...next.charms];
  return migrateWeaponIds(next);
};

export const migrateSave = (save: AdventureSave): AdventureSave => {
  const migrated = migrateSaveCore(save);
  return { ...migrated, weaponTuning: pruneWeaponTuningToArmory(migrated.weaponTuning, migrated.armory) };
};

type LockReason =
  | { kind: 'previous' }
  | { kind: 'stars'; need: number; have: number }
  | { kind: 'branch'; parentId: string; need: number; challengeId?: string; challengeTitle?: string };

const checkMainPrefixAndGate = (save: AdventureSave, prefixLen: number, biome: LevelDef['biome']): LockReason | null => {
  for (let i = 0; i < prefixLen; i++) if (!isLevelCleared(save, MAIN_LEVELS[i].id)) return { kind: 'previous' };
  if (isBiomeOpen(save, biome)) return null;
  const gate = getBiome(biome).starGate;
  const have = totalStars(save);
  return have < gate ? { kind: 'stars', need: gate, have } : null;
};

export const getLockReason = (save: AdventureSave, level: LevelDef): LockReason | null => {
  if (level.branchOf) {
    if (isPathHidden(level, save)) {
      const ch = branchUnlockChallenge(level);
      const chId = branchUnlockChallengeId(level);
      return {
        kind: 'branch',
        parentId: level.branchOf,
        need: branchStars(level),
        ...(chId ? { challengeId: chId } : {}),
        ...(ch ? { challengeTitle: ch.title } : {}),
      };
    }
    let ancestor: LevelDef | null = getLevel(level.branchOf);
    while (ancestor?.branchOf) ancestor = getLevel(ancestor.branchOf);
    return ancestor ? getLockReason(save, ancestor) : null;
  }
  if (level.forkOf) {
    const parentIdx = MAIN_LEVELS.findIndex(l => l.id === level.forkOf);
    return checkMainPrefixAndGate(save, parentIdx >= 0 ? parentIdx + 1 : 0, level.biome);
  }
  return checkMainPrefixAndGate(save, Math.max(0, mainIndexOf(level)), level.biome);
};

export const isLevelUnlocked = (save: AdventureSave, level: LevelDef): boolean => getLockReason(save, level) === null;
export const openPaths = (save: AdventureSave): LevelDef[] => SIDE_PATHS.filter(l => !isPathHidden(l, save));
export const freshPaths = (save: AdventureSave): LevelDef[] => openPaths(save).filter(l => !save.revealedPaths.includes(l.id));
export const markPathsRevealed = (save: AdventureSave, ids: readonly string[]): AdventureSave => {
  const add = ids.filter(id => !save.revealedPaths.includes(id));
  return add.length > 0 ? { ...save, revealedPaths: [...save.revealedPaths, ...add] } : save;
};
export const pathsSeenBeforeSecrets = (save: AdventureSave): string[] => openPaths(save).filter(l => !l.rules.sandbox).map(l => l.id);

export const getFrontierLevel = (save: AdventureSave): LevelDef => {
  let last = MAIN_LEVELS[0];
  for (const l of MAIN_LEVELS) {
    if (!isLevelUnlocked(save, l)) break;
    last = l;
    if (!isLevelCleared(save, l.id)) return l;
  }
  return last;
};

interface GrantedReward { star: number; reward: RewardDef; }
export interface ResultApplication {
  save: AdventureSave; granted: GrantedReward[]; coinsBanked: number; starCoins: number; bountyCoins: number;
  completedBounties: BountyDef[]; unlocks: Unlock[]; newlyOpenedBiomes: string[];
  tailwindActive?: boolean;
  hiddenPurseDeposited?: number; hiddenPurseBurst?: number; prevBestFoeHpPct?: number | null; isClosestYet?: boolean;
  cleared?: boolean; firstClear?: boolean; newStarsEarned?: number;
  newlyCompletedChallengeIds?: string[]; previousCompletedChallengeIds?: string[];
  /** Guaranteed progress coins layered onto `coinsBanked` on post-`coinsUnlocked` non-sandbox defeats. */
  defeatBonusCoins?: number;
  /** Total coins earned on this run (direct purse delta, or Hidden Purse deposit pre-`1-3`). */
  coinsEarned?: number;
  /** Purse total immediately before this run's coins were applied. */
  coinsBefore?: number;
  /** Purse total immediately after this run's coins were applied (`coinsBefore + coinsEarned`). */
  coinsAfter?: number;
}

/** Minimum guaranteed defeat progress bonus coins on post-1-3 losses with >=2 matches or damage dealt. */
export const DEFEAT_PROGRESS_COIN_FLOOR = 25;

/**
 * Guaranteed progress coins awarded on every real non-sandbox post-`coinsUnlocked` defeat,
 * layered ON TOP of all matched / Gold Card coins collected during the fight.
 * Scales smoothly from a 25-coin floor (>=2 matches or any damage dealt) up to ~50–80+ coins
 * with foe HP dealt, matches made, stage `coinMultiplier`, and Lucky Purse.
 */
export const computeDefeatProgressCoins = (
  level: Pick<LevelDef, 'rules' | 'coinMultiplier'>,
  save: Pick<AdventureSave, 'coinsUnlocked' | 'upgrades'>,
  run?: Pick<RunState, 'matches' | 'foeHp' | 'foeMaxHp' | 'totalDamage'>,
): number => {
  if (level.rules.sandbox || !save.coinsUnlocked) return 0;
  const luckyPursePct = getUpgrade('lucky_purse').coinBonusPercent?.(save.upgrades?.lucky_purse ?? 0) ?? 0;
  const scaleLucky = (coins: number): number =>
    coins > 0 && luckyPursePct > 0 ? Math.round(coins * (1 + luckyPursePct / 100)) : coins;
  const mult = Number.isFinite(level.coinMultiplier) ? Math.max(1, level.coinMultiplier) : 1;
  const multScale = Math.min(2.6, 1 + Math.max(0, mult - 1) * 0.45);

  const matches = run && Number.isFinite(run.matches) ? Math.max(0, Math.floor(run.matches)) : 0;
  const foeMaxHp = run && Number.isFinite(run.foeMaxHp) && run.foeMaxHp > 0 ? run.foeMaxHp : 0;
  const foeHp = run && Number.isFinite(run.foeHp) ? Math.max(0, run.foeHp) : foeMaxHp;
  const dealtRatio = foeMaxHp > 0 ? Math.max(0, Math.min(1, 1 - foeHp / foeMaxHp)) : 0;
  const totalDamage = run && Number.isFinite(run.totalDamage) ? Math.max(0, run.totalDamage) : 0;

  const hasMeaningfulEffort = matches >= 2 || dealtRatio > 0 || totalDamage > 0;
  if (!hasMeaningfulEffort) {
    return Math.max(10, scaleLucky(Math.round(12 * multScale)));
  }
  const effortRatio = Math.max(dealtRatio, Math.min(1, matches / 8) * 0.75);
  const raw = Math.round((DEFEAT_PROGRESS_COIN_FLOOR + effortRatio * 35) * multScale);
  return Math.max(DEFEAT_PROGRESS_COIN_FLOOR, scaleLucky(raw));
};
export interface ApplyLevelResultOptions {
  tailwindActive?: boolean; cleared?: boolean; completedChallengeIds?: readonly string[];
}

export const setTailwindActive = (save: AdventureSave, active: boolean): AdventureSave => ({
  ...save, tailwindActive: active,
});

export const applyRetreatResult = (
  save: AdventureSave, level: LevelDef,
  run: Pick<RunState, 'matches' | 'coins'> & Partial<Pick<RunState, 'tailwindActive'>>,
): { save: AdventureSave; coinsRetained: number } => {
  if (level.rules.sandbox) return { save, coinsRetained: 0 };
  const coinsRetained = computeRetreatCoins(run.matches, run.coins, save.coinsUnlocked);
  if (coinsRetained <= 0) return { save, coinsRetained: 0 };
  return {
    save: { ...save, coins: save.coins + coinsRetained, lifetimeCoins: save.lifetimeCoins + coinsRetained },
    coinsRetained,
  };
};

const unlockFeature = (save: AdventureSave, feature: UnlockableFeature): AdventureSave => ({
  ...save, [CAMPAIGN_FEATURES[feature].saveFlag]: true,
});

const grant = (save: AdventureSave, reward: RewardDef, star = 0, autoEquip = true, before?: AdventureSave): { save: AdventureSave; unlocks: Unlock[] } => {
  let next = addCoins({ ...save }, reward.coins);
  const unlocks: Unlock[] = [];
  for (const u of unlockablesOf(reward)) {
    if (u.kind === 'feature' && !next[CAMPAIGN_FEATURES[u.id].saveFlag]) {
      unlocks.push({ kind: 'feature', feature: u.id, star });
      next = unlockFeature(next, u.id);
    } else if (u.kind === 'fighter' && !next.unlockedFighters.includes(u.id)) {
      unlocks.push({ kind: 'fighter', name: u.id, star });
      next.unlockedFighters = [...next.unlockedFighters, u.id];
    } else if (u.kind === 'weapon') {
      if (!next.armory.includes(u.id)) {
        unlocks.push({ kind: 'weapon', id: u.id, star, firstWeapon: next.armory.length === 0 });
        next.armory = [...next.armory, u.id];
        if (autoEquip) next = equipCharm(next, u.id);
      } else if (before) {
        const [prevLevel, level] = [weaponLevel(before, u.id), weaponLevel(next, u.id)];
        if (level > prevLevel) unlocks.push({ kind: 'weapon', id: u.id, star, firstWeapon: false, level, fromLevel: prevLevel });
      }
    } else if (u.kind === 'evolution' && isWeaponEvolutionId(u.id)) {
      const list = next.unlockedWeaponEvolutions ?? [];
      if (!list.includes(u.id)) {
        const weaponId = weaponIdOfEvolution(u.id);
        unlocks.push({ kind: 'evolution', id: u.id, ...(weaponId ? { weaponId } : {}), star, firstEvolution: list.length === 0 });
        next.unlockedWeaponEvolutions = [...list, u.id];
        if (weaponId && !next.equippedEvolutions?.[weaponId]) next.equippedEvolutions = { ...(next.equippedEvolutions ?? {}), [weaponId]: u.id };
      }
    } else if (u.kind === 'cosmetic' && isValidWardrobeAssetKey(u.id)) {
      const owned = next.unlockedCosmetics ?? [];
      if (!owned.includes(u.id)) {
        unlocks.push({ kind: 'cosmetic', id: u.id, star });
        next.unlockedCosmetics = [...owned, u.id];
      }
    }
  }
  if (reward.swapLens && isSwapLensId(reward.swapLens)) {
    const ownedLenses = next.unlockedSwapLenses ?? [];
    if (!ownedLenses.includes(reward.swapLens)) {
      unlocks.push({
        kind: 'swap_lens',
        id: reward.swapLens,
        star,
        firstLens: ownedLenses.length === 0,
      });
      next.unlockedSwapLenses = [...ownedLenses, reward.swapLens];
    }
  }
  return { save: next, unlocks };
};

const finaleBossOf = (level: LevelDef): FinaleBossSlug =>
  level.finaleBossSlug && isFinaleBossSlug(level.finaleBossSlug)
    ? level.finaleBossSlug : isFinaleLevelId(level.id) ? FINALE_SLUG_BY_LEVEL_ID[level.id] : DEFAULT_FINALE_BOSS_SLUG;

const recordRunBountyStats = (save: AdventureSave, level: LevelDef, cleared: boolean, run: RunState): AdventureSave => {
  const prev = save.bountyStats;
  const fx = run.roundStats.weaponEffectsTriggered;
  const knockedOut = cleared && run.endReason === 'defeated';
  const bountyStats: BountyStats = {
    totalSets: prev.totalSets + run.matches,
    rainbowSets: prev.rainbowSets + (run.fightMetrics?.rainbows ?? run.roundStats.allDifferentMatches),
    purityChains: prev.purityChains + run.purityChainsTriggered,
    threeStepPurities: prev.threeStepPurities + run.threeStepPuritiesTriggered,
    flawlessTimedWins: prev.flawlessTimedWins + (knockedOut && !!level.rules.timer && run.mistakes === 0 ? 1 : 0),
    maxOverkill: Math.max(prev.maxOverkill, run.overkillDamage),
    evolutionsForged: prev.evolutionsForged + run.evolutionsTriggered,
    destructiveFights: prev.destructiveFights + (fx.has('explosion') || fx.has('fire') || fx.has('laser') || run.explosionsTriggered > 0 ? 1 : 0),
    trapsDefused: (prev.trapsDefused ?? 0) + run.trapsDefused,
    biggestHit: Math.max(prev.biggestHit ?? 0, run.biggestHit),
    parriesLanded: (prev.parriesLanded ?? 0) + (run.parriesLanded ?? 0),
    fighterWins: knockedOut ? { ...prev.fighterWins, [run.fighter]: (prev.fighterWins[run.fighter] ?? 0) + 1 } : prev.fighterWins,
  };
  const forged = run.forgedEvolutions ?? [];
  return {
    ...save, bountyStats,
    discoveredEvolutions: forged.length > 0 ? [...new Set([...save.discoveredEvolutions, ...forged])] : save.discoveredEvolutions,
  };
};

const applyPracticeResult = (save: AdventureSave, level: LevelDef, run?: RunState): ResultApplication => {
  const forged = run?.forgedEvolutions ?? [];
  const safeCoins = Number.isFinite(save.coins) ? Math.max(0, Math.floor(save.coins)) : 0;
  return {
    save: {
      ...save, plays: { ...save.plays, [level.id]: (save.plays[level.id] ?? 0) + 1 },
      discoveredEvolutions: forged.length > 0 ? [...new Set([...save.discoveredEvolutions, ...forged])] : save.discoveredEvolutions,
    },
    granted: [], coinsBanked: 0, starCoins: 0, bountyCoins: 0, completedBounties: [], unlocks: [], newlyOpenedBiomes: [],
    defeatBonusCoins: 0, coinsEarned: 0, coinsBefore: safeCoins, coinsAfter: safeCoins,
  };
};

export const unlockRevealPriority = (u: Unlock): number =>
  u.kind === 'map_key' ? 1 : u.kind === 'feature' ? (CAMPAIGN_FEATURES[u.feature].open ? 3 : 2)
    : u.kind === 'weapon_slot' || u.kind === 'lens_slot' ? 4 : u.kind === 'path' ? 5 : 0;
export const orderUnlocks = (unlocks: readonly Unlock[]): Unlock[] =>
  unlocks.map((unlock, idx) => ({ unlock, idx, prio: unlockRevealPriority(unlock) }))
    .sort((a, b) => a.prio - b.prio || a.idx - b.idx).map(entry => entry.unlock);

const syntheticChallengeIdsForStars = (level: LevelDef, targetStars: number): string[] => {
  if (targetStars <= 0) return [];
  const challenges = levelChallengesOf(level);
  if (challenges.length === 0) return [];
  if (targetStars >= levelMaxStars(level)) return challenges.map(c => c.id);
  const picked: string[] = [];
  let acc = 0;
  for (const ch of challenges) {
    if (acc + ch.stars <= targetStars) { picked.push(ch.id); acc += ch.stars; }
    if (acc >= targetStars) break;
  }
  return picked.length > 0 ? picked : [challenges[0].id];
};

export const applyLevelResult = (
  save: AdventureSave, level: LevelDef, stars: number, runCoins: number, run?: RunState, opts?: ApplyLevelResultOptions
): ResultApplication => {
  if (level.rules.sandbox) return applyPracticeResult(save, level, run);
  const before = save;
  const wasCleared = isLevelCleared(save, level.id);
  const levelChallenges = levelChallengesOf(level);
  const validChallengeMap = new Map(levelChallenges.map(c => [c.id, c]));
  const prevCompletedIds = completedChallengesFor(save, level.id).filter(id => validChallengeMap.has(id));
  const rawPrevStars = save.stars[level.id] ?? 0;
  const safeRawPrevStars = Number.isFinite(rawPrevStars) ? Math.max(0, Math.floor(rawPrevStars)) : 0;
  const prevChallengeSum = prevCompletedIds.reduce((s, id) => s + (validChallengeMap.get(id)?.stars ?? 0), 0);
  const maxForLevel = levelMaxStars(level);
  const previousStars = maxForLevel > 0
    ? Math.min(maxForLevel, Math.max(prevChallengeSum, safeRawPrevStars))
    : Math.max(prevChallengeSum, safeRawPrevStars);
  const safeRunCoins = Number.isFinite(runCoins) ? Math.max(0, Math.floor(runCoins)) : 0;
  const tailwindActive = Boolean(opts?.tailwindActive ?? run?.tailwindActive ?? (save.tailwindActive && isTailwindOffered(level, save)));
  const cleared = Boolean(opts?.cleared ?? (run ? (run.status === 'won' || (run.status !== 'lost' && stars > 0)) : stars > 0));
  const clampedStars = Number.isFinite(stars)
    ? Math.min(maxForLevel > 0 ? maxForLevel : 3, Math.max(0, Math.floor(stars)))
    : 0;
  const effectiveStars = cleared ? applyTailwindStarCap(clampedStars, tailwindActive) : 0;

  const nextConsecutiveLosses: Record<string, number> = { ...(save.consecutiveLosses ?? {}) };
  if (cleared) delete nextConsecutiveLosses[level.id];
  else nextConsecutiveLosses[level.id] = (nextConsecutiveLosses[level.id] ?? 0) + 1;

  const hiddenPurseDeposited = !cleared && !save.coinsUnlocked
    ? computeHiddenPurseDeposit(run?.matches ?? 0, run && run.foeMaxHp > 0 ? Math.max(0, run.foeHp) / run.foeMaxHp : 0.5) : 0;
  const defeatBonusCoins = !cleared && save.coinsUnlocked
    ? computeDefeatProgressCoins(level, save, run) : 0;
  const bankedRunCoins = safeRunCoins + defeatBonusCoins;
  const prevBestFoeHpPct = save.bestFoeHpPct?.[level.id] ?? null;
  let nextBestFoeHpPct = save.bestFoeHpPct ?? {};
  let isClosestYet = false;
  if (run && run.foeMaxHp > 0) {
    const hpPct = Math.round(Math.max(0, Math.min(1, run.foeHp / run.foeMaxHp)) * 1000) / 1000;
    if (prevBestFoeHpPct === null || hpPct < prevBestFoeHpPct) {
      nextBestFoeHpPct = { ...nextBestFoeHpPct, [level.id]: hpPct };
      if (!cleared && hpPct < 1) isClosestYet = true;
    }
  }

  const nextCoinsBase = Math.max(0, save.coins + bankedRunCoins);
  let next: AdventureSave = {
    ...save, coins: nextCoinsBase, lifetimeCoins: save.lifetimeCoins + bankedRunCoins,
    plays: { ...save.plays, [level.id]: (save.plays[level.id] ?? 0) + 1 },
    consecutiveLosses: nextConsecutiveLosses, hiddenPurse: (save.hiddenPurse ?? 0) + hiddenPurseDeposited,
    bestFoeHpPct: nextBestFoeHpPct, tailwindActive: cleared ? false : Boolean(save.tailwindActive),
  };
  if (run) next = recordRunBountyStats(next, level, cleared, run);

  const granted: GrantedReward[] = [];
  const unlocks: Unlock[] = [];
  let starCoins = 0;
  const luckyPursePct = getUpgrade('lucky_purse').coinBonusPercent?.(save.upgrades?.lucky_purse ?? 0) ?? 0;
  const scaleLuckyCoins = (coins: number): number =>
    coins > 0 && luckyPursePct > 0 ? Math.round(coins * (1 + luckyPursePct / 100)) : coins;
  const withLuckyCoins = (reward: RewardDef): RewardDef =>
    reward.coins > 0 && luckyPursePct > 0 ? { ...reward, coins: scaleLuckyCoins(reward.coins) } : reward;
  const firstClear = !wasCleared && cleared;
  const applyGrant = (reward: RewardDef, star: number, earnedBefore?: AdventureSave) => {
    const res = grant(next, reward, star, true, earnedBefore);
    next = res.save;
    return res.unlocks;
  };

  if (firstClear) {
    const earnedBefore = next;
    const prevCleared = next.clearedLevels ?? [];
    next = { ...next, clearedLevels: prevCleared.includes(level.id) ? prevCleared : [...prevCleared, level.id] };
    const clearReward = withLuckyCoins(clearRewardOf(level));
    const added = applyGrant(clearReward, 1, earnedBefore);
    const blastTaughtLive = Boolean(level.id === '1-1' && run?.openingTutorial?.weaponGiven);
    unlocks.push(...(blastTaughtLive ? added.filter(u => !(u.kind === 'weapon' && u.id === 'blast-powder' && u.level === undefined)) : added));
    starCoins += clearReward.coins;
    granted.push({ star: 1, reward: clearReward });
  } else if (cleared && !(next.clearedLevels ?? []).includes(level.id)) {
    next = { ...next, clearedLevels: [...(next.clearedLevels ?? []), level.id] };
  }

  const rawCompletedInRun: readonly string[] = !cleared || tailwindActive ? []
    : opts?.completedChallengeIds !== undefined ? opts.completedChallengeIds
      : run ? (run.completedChallengeIds ?? computeRunCompletedChallengeIds(run))
        : syntheticChallengeIdsForStars(level, effectiveStars);
  const newlyCompletedChallengeIds: string[] = [];
  const mergedCompleted = [...prevCompletedIds];
  for (const id of rawCompletedInRun) {
    if (validChallengeMap.has(id) && !mergedCompleted.includes(id)) { mergedCompleted.push(id); newlyCompletedChallengeIds.push(id); }
  }

  let nextLevelStars = previousStars;
  if (levelChallenges.length > 0) {
    const earnedBeforeChallenges = next;
    const newChCoins = scaleLuckyCoins(newlyCompletedChallengeIds.reduce((s, id) => s + (validChallengeMap.get(id)?.coins ?? 0), 0));
    if (newChCoins > 0) { next = addCoins(next, newChCoins); starCoins += newChCoins; }
    nextLevelStars = Math.min(levelMaxStars(level), Math.max(previousStars, mergedCompleted.reduce((a, id) => a + (validChallengeMap.get(id)?.stars ?? 0), 0)));
    const nextCompletedMap = { ...(next.completedChallenges ?? {}) };
    if (mergedCompleted.length > 0) nextCompletedMap[level.id] = mergedCompleted;
    next = { ...next, completedChallenges: nextCompletedMap, stars: nextLevelStars > 0 ? { ...next.stars, [level.id]: nextLevelStars } : next.stars };
    const rawChallengeBonus = challengeBonusRewardOf(level);
    if (rawChallengeBonus && previousStars === 0 && nextLevelStars >= 1) {
      const challengeBonus = withLuckyCoins(rawChallengeBonus);
      unlocks.push(...applyGrant(challengeBonus, 2, earnedBeforeChallenges));
      if (challengeBonus.coins > 0) starCoins += challengeBonus.coins;
      granted.push({ star: 2, reward: challengeBonus });
    }
  } else if (cleared && effectiveStars > previousStars) {
    nextLevelStars = effectiveStars;
    next = { ...next, stars: { ...next.stars, [level.id]: nextLevelStars } };
  }

  if (isFinaleLevel(level) && cleared) {
    const bossSlug = finaleBossOf(level);
    if (!(next.defeatedFinaleBosses ?? []).includes(bossSlug)) next = { ...next, defeatedFinaleBosses: [...(next.defeatedFinaleBosses ?? []), bossSlug] };
  }
  for (const f of FEATURES) {
    if (f.clearLevel && !next[f.saveFlag] && isLevelCleared(next, f.clearLevel)) {
      next = unlockFeature(next, f.id);
      unlocks.push({ kind: 'feature', feature: f.id, star: 1 });
    }
  }

  // Unlocking Swap Lenses on 3-1 automatically grants the starter Cadence Lens
  if (!before.swapsUnlocked && next.swapsUnlocked) {
    if (!(next.unlockedSwapLenses ?? []).includes(STARTER_SWAP_LENS_ID)) {
      unlocks.push(...applyGrant({ coins: 0, swapLens: STARTER_SWAP_LENS_ID }, 1));
    }
  }

  // World 3 Boss (3-10) expands Adventure Swap Lens capacity from 1 -> 2 Belt Slots
  if (!isLevelCleared(before, LENS_SLOT_2_UNLOCK_LEVEL) && isLevelCleared(next, LENS_SLOT_2_UNLOCK_LEVEL)) {
    unlocks.push({ kind: 'lens_slot', slotNumber: 2, levelId: LENS_SLOT_2_UNLOCK_LEVEL, star: 1 });
  }
  let hiddenPurseBurst = 0;
  if (!before.coinsUnlocked && next.coinsUnlocked) {
    const bursted = burstHiddenPurse(next);
    next = bursted.save;
    hiddenPurseBurst = bursted.burst;
  }

  if (!isLevelCleared(before, SLOT_4_UNLOCK_LEVEL) && isLevelCleared(next, SLOT_4_UNLOCK_LEVEL)) {
    unlocks.push({ kind: 'weapon_slot', slotNumber: 4, levelId: SLOT_4_UNLOCK_LEVEL, star: 1 });
    if (!(next.unlockedWeaponEvolutions ?? []).includes(STARTER_EVOLUTION_ID)) {
      unlocks.push(...applyGrant({ coins: 0, evolution: STARTER_EVOLUTION_ID }, 1));
    }
  }
  if (!isLevelCleared(before, SLOT_5_UNLOCK_LEVEL) && isLevelCleared(next, SLOT_5_UNLOCK_LEVEL)) {
    unlocks.push({ kind: 'weapon_slot', slotNumber: 5, levelId: SLOT_5_UNLOCK_LEVEL, star: 1 });
  }

  const completedBounties: BountyDef[] = [];
  let bountyCoins = 0;
  if (next.bountiesUnlocked) {
    const heldWeaponIds = new Set((run?.weapons ?? []).map(w => w.id));
    if (run?.fightMetrics) {
      const nextProgress: Record<string, number> = { ...(next.bountyProgress ?? {}) };
      for (const b of BOUNTIES) {
        if (next.completedBounties.includes(b.id) || b.scope === 'save' || (!b.requiresWeapon && b.scope === 'cumulative')) continue;
        if (b.requiresWeapon && (!next.armory.includes(b.requiresWeapon) || !heldWeaponIds.has(b.requiresWeapon))) continue;
        const val = readFightMetric(run.fightMetrics, b.metric);
        if (val > 0) nextProgress[b.id] = b.scope === 'cumulative' ? (nextProgress[b.id] ?? 0) + val : Math.max(nextProgress[b.id] ?? 0, val);
      }
      next = { ...next, bountyProgress: nextProgress };
    }
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const b of BOUNTIES) {
        if (next.completedBounties.includes(b.id) || !isBountyUnlocked(next, b) || b.progress(next) < b.target) continue;
        progressed = true;
        completedBounties.push(b);
        const pruned = { ...(next.bountyProgress ?? {}) };
        delete pruned[b.id];
        const bountyReward = withLuckyCoins(b.reward);
        const result = grant({ ...next, completedBounties: [...next.completedBounties, b.id], bountyProgress: pruned }, bountyReward, 0, true, next);
        next = result.save;
        unlocks.push(...result.unlocks);
        bountyCoins += bountyReward.coins;
      }
    }
    const milestoneCosmetics = cosmeticsForBountyMilestone(next.completedBounties.length);
    if (milestoneCosmetics.length > 0) unlocks.push(...applyGrant({ coins: 0, cosmetics: milestoneCosmetics }, 0));
  }

  const newlyOpenedBiomes = BIOMES.filter(b => b.starGate > 0 && !isBiomeOpen(before, b.id) && isBiomeOpen(next, b.id)).map(b => b.id);
  const levelKey = mapKeyAfter(level.id);
  if (cleared && levelKey && !isMapKeyReached(before, levelKey) && isMapKeyReached(next, levelKey) && !isMapKeyClaimed(next, levelKey) && lockedFighters(next).length > 0) {
    unlocks.push({ kind: 'map_key', keyId: levelKey.id, star: 1 });
  }
  for (const path of SIDE_PATHS) {
    if (isPathHidden(path, before) && !isPathHidden(path, next)) unlocks.push({ kind: 'path', levelId: path.id, star: branchStars(path) });
  }

  const safeBeforeCoins = Number.isFinite(before.coins) ? Math.max(0, Math.floor(before.coins)) : 0;
  const safeBeforeHidden = Number.isFinite(before.hiddenPurse ?? 0) ? Math.max(0, Math.floor(before.hiddenPurse ?? 0)) : 0;
  const safeAfterCoins = Number.isFinite(next.coins) ? Math.max(0, Math.floor(next.coins)) : 0;
  const safeAfterHidden = Number.isFinite(next.hiddenPurse ?? 0) ? Math.max(0, Math.floor(next.hiddenPurse ?? 0)) : 0;
  const directCoinsDelta = Math.max(0, safeAfterCoins - safeBeforeCoins);
  const usingHiddenPurseOnly = !cleared && !next.coinsUnlocked && directCoinsDelta === 0 && hiddenPurseDeposited > 0;
  const coinsBefore = usingHiddenPurseOnly ? safeBeforeHidden : safeBeforeCoins;
  const coinsAfter = usingHiddenPurseOnly ? safeAfterHidden : safeAfterCoins;
  const coinsEarned = usingHiddenPurseOnly ? hiddenPurseDeposited : directCoinsDelta;

  return {
    save: next, granted, coinsBanked: bankedRunCoins, starCoins, bountyCoins, completedBounties,
    unlocks: orderUnlocks(unlocks), newlyOpenedBiomes, tailwindActive,
    hiddenPurseDeposited, hiddenPurseBurst, prevBestFoeHpPct, isClosestYet,
    cleared, firstClear, newStarsEarned: Math.max(0, nextLevelStars - previousStars),
    newlyCompletedChallengeIds, previousCompletedChallengeIds: prevCompletedIds,
    defeatBonusCoins, coinsEarned, coinsBefore, coinsAfter,
  };
};

const USED_BEFORE_FLAG: Record<UnlockableFeature, (save: AdventureSave) => boolean> = {
  coins: s => s.workshopUnlocked || Object.keys(s.upgrades).length > 0 || Object.keys(s.weaponTuning ?? {}).length > 0,
  workshop: s => Object.keys(s.upgrades).length > 0 || Object.keys(s.weaponTuning ?? {}).length > 0,
  bounties: () => false,
  swaps: s => (s.unlockedSwapLenses?.length ?? 0) > 0 || Object.keys(s.equippedSwapLenses ?? {}).length > 0,
};

export const claimMapKey = (save: AdventureSave, keyId: string, fighter: CharacterName): AdventureSave => {
  const key = getMapKey(keyId);
  if (!key || !isMapKeyReached(save, key) || isMapKeyClaimed(save, key)) return save;
  if (save.unlockedFighters.includes(fighter) || !FIGHTERS.some(f => f.name === fighter)) return save;
  return { ...save, unlockedFighters: [...save.unlockedFighters, fighter], claimedMapKeys: { ...(save.claimedMapKeys ?? {}), [keyId]: fighter } };
};

export const reconcileUnlocks = (save: AdventureSave): AdventureSave => {
  let next = migrateSaveCore(save);
  const prevArmory = new Set(next.armory);
  const starRewardWeapons = new Set<string>();
  const regrant = (reward: RewardDef) => { next = grant(next, { ...reward, coins: 0 }, 0, false).save; };

  const migratedStars = { ...next.stars };
  const migratedCleared = new Set<string>(next.clearedLevels ?? []);
  const migratedCompleted: Record<string, string[]> = {};
  for (const [lvlId, ids] of Object.entries(next.completedChallenges ?? {})) {
    if (Array.isArray(ids) && ids.length > 0) migratedCompleted[lvlId] = [...new Set(ids)];
  }
  const ownedCosmeticSet = new Set(next.unlockedCosmetics ?? []);
  const syncedDefeated: FinaleBossSlug[] = [];
  for (const rawSlug of next.defeatedFinaleBosses ?? []) {
    if (!isFinaleBossSlug(rawSlug) || syncedDefeated.includes(rawSlug)) continue;
    syncedDefeated.push(rawSlug);
    const forkId = FINALE_LEVEL_ID_BY_SLUG[rawSlug];
    migratedCleared.add(forkId);
    const star3Keys = cosmeticsForFinaleBoss(rawSlug, 3);
    if ((migratedStars[forkId] ?? 0) < 1 && star3Keys.length > 0 && star3Keys.every(k => ownedCosmeticSet.has(k))) migratedStars[forkId] = 3;
  }
  for (const [lvlId, starCount] of Object.entries(migratedStars)) if (starCount >= 1) migratedCleared.add(lvlId);

  for (const level of LEVELS) {
    const chs = levelChallengesOf(level);
    const validIds = new Set(chs.map(c => c.id));
    const existing = (migratedCompleted[level.id] ?? []).filter(id => validIds.has(id));
    if (existing.length > 0) {
      migratedCompleted[level.id] = existing;
      migratedStars[level.id] = Math.max(migratedStars[level.id] ?? 0, existing.reduce((a, id) => a + (chs.find(c => c.id === id)?.stars ?? 0), 0));
      migratedCleared.add(level.id);
    } else if ((migratedStars[level.id] ?? 0) >= 1 && chs.length > 0) {
      const legacyStars = migratedStars[level.id] ?? 0;
      const alwaysOn = chs.filter(c => c.mode === 'always_on');
      const backfillIds = legacyStars >= 3 ? alwaysOn.map(c => c.id) : (legacyStars >= 2 || level.id === '1-1') && alwaysOn.length > 0 ? [alwaysOn[0].id] : [];
      if (backfillIds.length > 0) {
        migratedCompleted[level.id] = backfillIds;
        migratedStars[level.id] = Math.min(levelMaxStars(level), Math.max(legacyStars, backfillIds.reduce((a, id) => a + (chs.find(c => c.id === id)?.stars ?? 0), 0)));
      }
    }
  }
  for (const id of FINALE_LEVEL_IDS) {
    if (migratedCleared.has(id) && !syncedDefeated.includes(FINALE_SLUG_BY_LEVEL_ID[id])) syncedDefeated.push(FINALE_SLUG_BY_LEVEL_ID[id]);
  }
  next = { ...next, stars: migratedStars, clearedLevels: [...migratedCleared], completedChallenges: migratedCompleted, defeatedFinaleBosses: syncedDefeated };

  for (const level of LEVELS) {
    if (isLevelCleared(next, level.id)) {
      const clr = clearRewardOf(level);
      for (const wId of clr.weapons ?? []) starRewardWeapons.add(wId);
      regrant(clr);
    }
    if ((next.stars[level.id] ?? 0) >= 1) {
      const bonus = challengeBonusRewardOf(level);
      if (bonus) { for (const wId of bonus.weapons ?? []) starRewardWeapons.add(wId); regrant(bonus); }
    }
  }
  if (isLevelCleared(next, SLOT_4_UNLOCK_LEVEL)) regrant({ coins: 0, evolution: STARTER_EVOLUTION_ID });
  for (const f of FEATURES) {
    if (!next[f.saveFlag] && ((!!f.clearLevel && isLevelCleared(next, f.clearLevel)) || USED_BEFORE_FLAG[f.id](next))) next = unlockFeature(next, f.id);
  }
  if (next.swapsUnlocked) regrant({ coins: 0, swapLens: STARTER_SWAP_LENS_ID });
  next = burstHiddenPurse(next).save;
  for (const id of next.completedBounties) { const b = getBounty(id); if (b) regrant(b.reward); }
  const bountyCosmetics = cosmeticsForBountyMilestone(next.completedBounties.length);
  if (bountyCosmetics.length > 0) regrant({ coins: 0, cosmetics: bountyCosmetics });

  const validFighterNames = new Set<CharacterName>(FIGHTERS.map(f => f.name));
  const startingFighterSet = new Set<CharacterName>(STARTING_FIGHTERS);
  const claimedMapKeys: Record<string, CharacterName> = {};
  const recordedFighters = new Set<CharacterName>();
  for (const [keyId, fighter] of Object.entries(next.claimedMapKeys ?? {})) {
    if (getMapKey(keyId) && validFighterNames.has(fighter) && !startingFighterSet.has(fighter) && !recordedFighters.has(fighter)) {
      claimedMapKeys[keyId] = fighter;
      recordedFighters.add(fighter);
    }
  }
  for (const fighter of next.unlockedFighters) {
    if (!validFighterNames.has(fighter) || startingFighterSet.has(fighter) || recordedFighters.has(fighter)) continue;
    const slot = MAP_KEYS.find(k => !claimedMapKeys[k.id] && isMapKeyReached(next, k)) ?? MAP_KEYS.find(k => !claimedMapKeys[k.id]);
    if (slot) { claimedMapKeys[slot.id] = fighter; recordedFighters.add(fighter); }
  }
  const unlockedFighters = [...new Set([...next.unlockedFighters, ...Object.values(claimedMapKeys)].filter(f => validFighterNames.has(f)))];
  if (unlockedFighters.length === 0) unlockedFighters.push(...STARTING_FIGHTERS);
  const validArmory = next.armory.filter(id => !!getArmoryWeapon(id));
  next = {
    ...next,
    selectedFighter: unlockedFighters.includes(next.selectedFighter) ? next.selectedFighter : unlockedFighters[0],
    unlockedFighters, claimedMapKeys, armory: validArmory,
  };

  const legacyCount = (next.unlockedEvolutions ?? []).filter(id => !isWeaponEvolutionId(id)).length;
  const legacyDisc = (next.discoveredEvolutions ?? []).filter(id => !isWeaponEvolutionId(id)).length;
  if (legacyCount > 0 || legacyDisc > 0) {
    const credit = Math.min(validArmory.length, legacyCount + Math.floor(legacyDisc / 4));
    if (credit > 0) {
      const equippedSet = new Set(next.charms);
      const prioritized = [...validArmory].sort((a, b) =>
        (Number(equippedSet.has(b)) - Number(equippedSet.has(a))) || (weaponLevel(next, b) - weaponLevel(next, a)) || a.localeCompare(b)
      );
      let grantedCount = 0;
      for (const wId of prioritized) {
        if (grantedCount >= credit) break;
        const evoA = defaultEvolutionForWeapon(wId);
        if (evoA && !(next.unlockedWeaponEvolutions ?? []).includes(evoA.id)) { regrant({ coins: 0, evolution: evoA.id }); grantedCount++; }
      }
    }
    next = { ...next, legacyEvoMigrated: true };
  }

  if (validArmory.length <= charmSlotsOf(next) && starRewardWeapons.size > 0) {
    const preCampAutoEquip = !isMapAndCampUnlocked(next);
    for (const wId of validArmory) if (starRewardWeapons.has(wId) && (preCampAutoEquip || !prevArmory.has(wId))) next = equipCharm(next, wId);
  }

  const validUnlockedEvos = [...new Set((next.unlockedWeaponEvolutions ?? []).filter(isWeaponEvolutionId))];
  const unlockedEvoSet = new Set(validUnlockedEvos);
  const cleanEquippedEvos: Record<string, string> = {};
  for (const [wId, evoId] of Object.entries(next.equippedEvolutions ?? {})) {
    if (isWeaponEvolutionId(evoId) && unlockedEvoSet.has(evoId) && weaponIdOfEvolution(evoId) === wId) cleanEquippedEvos[wId] = evoId;
  }
  for (const evoId of validUnlockedEvos) {
    const wId = weaponIdOfEvolution(evoId);
    if (wId && !cleanEquippedEvos[wId]) cleanEquippedEvos[wId] = evoId;
  }
  const doneSet = new Set(next.completedBounties);
  const cleanBountyProgress: Record<string, number> = {};
  for (const [bId, val] of Object.entries(next.bountyProgress ?? {})) {
    if (!doneSet.has(bId) && getBounty(bId) && typeof val === 'number' && Number.isFinite(val) && val > 0) cleanBountyProgress[bId] = val;
  }

  // Sanitize Swap Lenses & Summit Trophy Blueprints (enforcing singleton lenses, unique weapon bindings, slot cap, and Blueprint/Lens mutual exclusion)
  const validArmorySet = new Set(next.armory);
  const validUnlockedLenses = [...new Set((next.unlockedSwapLenses ?? []).filter(isSwapLensId))];
  const ownedLensSet = new Set(validUnlockedLenses);

  const normalizeSynergyTags = (tags: readonly unknown[] | undefined): SynergyAttrId[] => {
    if (!Array.isArray(tags)) return [];
    const out: SynergyAttrId[] = [];
    for (const raw of tags) {
      const id = normalizeSynergyId(raw);
      if (id && !out.includes(id)) out.push(id);
    }
    return out;
  };
  const migrateBlueprintSwap = (swap: SummitBlueprint['swaps'][number]): SummitBlueprint['swaps'][number] => {
    const payload = swap.payload;
    if (payload.slot === 'base_trigger' && Array.isArray(payload.spec?.addsSynergy)) {
      const nextTags = normalizeSynergyTags(payload.spec.addsSynergy);
      return { ...swap, payload: { ...payload, spec: { ...payload.spec, addsSynergy: nextTags } } };
    }
    if (payload.slot === 'evo_condition' && Array.isArray(payload.addsSynergy)) {
      return { ...swap, payload: { ...payload, addsSynergy: normalizeSynergyTags(payload.addsSynergy) } };
    }
    if (payload.slot === 'evo_rule' && Array.isArray(payload.patch?.addsSynergy)) {
      return { ...swap, payload: { ...payload, patch: { ...payload.patch, addsSynergy: normalizeSynergyTags(payload.patch.addsSynergy) } } };
    }
    return swap;
  };
  const seenBpWeapons = new Set<string>();
  const cleanBlueprints: SummitBlueprint[] = [];
  for (const bp of next.summitBlueprints ?? []) {
    if (!bp || typeof bp.id !== 'string' || !bp.id || typeof bp.weaponId !== 'string') continue;
    if (!getArmoryWeapon(bp.weaponId) || seenBpWeapons.has(bp.weaponId)) continue;
    if (!Array.isArray(bp.swaps) || bp.swaps.length === 0) continue;
    seenBpWeapons.add(bp.weaponId);
    cleanBlueprints.push({ ...bp, swaps: bp.swaps.map(migrateBlueprintSwap) });
    if (cleanBlueprints.length >= MAX_SUMMIT_BLUEPRINTS) break;
  }
  const activeBpObj =
    next.activeBlueprintId
      ? cleanBlueprints.find(b => b.id === next.activeBlueprintId && validArmorySet.has(b.weaponId)) ?? null
      : null;
  const cleanActiveBpId = activeBpObj?.id ?? null;

  const maxLensSlots = swapLensSlotsOf(next);
  const cleanEquippedLenses: Record<string, { weaponId: string; evoId?: string }> = {};
  const usedLensWeapons = new Set<string>(activeBpObj ? [activeBpObj.weaponId] : []);
  let lensCount = 0;
  for (const [lensId, binding] of Object.entries(next.equippedSwapLenses ?? {})) {
    if (lensCount >= maxLensSlots) break;
    if (!ownedLensSet.has(lensId) || !binding || typeof binding.weaponId !== 'string') continue;
    if (binding.weaponId === UNDERSTUDY_ID || !validArmorySet.has(binding.weaponId)) continue;
    if (usedLensWeapons.has(binding.weaponId)) continue;
    const evoId =
      binding.evoId && isWeaponEvolutionId(binding.evoId) && weaponIdOfEvolution(binding.evoId) === binding.weaponId
        ? binding.evoId
        : undefined;
    cleanEquippedLenses[lensId] = { weaponId: binding.weaponId, ...(evoId ? { evoId } : {}) };
    usedLensWeapons.add(binding.weaponId);
    lensCount += 1;
  }

  const { unlockedEvolutions: _ue, ...cleanNext } = next as AdventureSave & { unlockedEvolutions?: unknown };
  return trimEquipped({
    ...cleanNext,
    legacyEvoMigrated: true,
    weaponTuning: pruneWeaponTuningToArmory(next.weaponTuning, next.armory),
    unlockedWeaponEvolutions: validUnlockedEvos,
    unlockedCosmetics: [...new Set((next.unlockedCosmetics ?? []).filter(isValidWardrobeAssetKey))],
    equippedEvolutions: cleanEquippedEvos,
    discoveredEvolutions: [...new Set((next.discoveredEvolutions ?? []).filter(isWeaponEvolutionId))],
    bountyProgress: cleanBountyProgress,
    unlockedSwapLenses: validUnlockedLenses,
    equippedSwapLenses: cleanEquippedLenses,
    summitBlueprints: cleanBlueprints,
    activeBlueprintId: cleanActiveBpId,
  } as AdventureSave);
};

export const isMechanicKnown = (save: AdventureSave, mechanicId: string): boolean =>
  save.seenMechanics.includes(mechanicId) ||
  LEVELS.some(l => l.introduces === mechanicId && isLevelCleared(save, l.id)) ||
  FEATURES.some(f => f.mechanic === mechanicId && save[f.saveFlag]);
const isUpgradeUnlocked = (save: AdventureSave, upgrade: UpgradeDef): boolean =>
  (save.upgrades[upgrade.id] ?? 0) > 0 || isMechanicKnown(save, upgrade.mechanic);
export const getUnlockedUpgrades = (save: AdventureSave): UpgradeDef[] => UPGRADES.filter(u => isUpgradeUnlocked(save, u));

interface TrackDef<K extends string> {
  costs: (key: K) => readonly number[] | null;
  steps: (save: AdventureSave, key: K) => number;
  withSteps: (save: AdventureSave, key: K, steps: number) => AdventureSave;
  onSale: (save: AdventureSave, key: K) => boolean;
  maxSteps?: (save: AdventureSave, key: K) => number;
}
const purchaseTrack = <K extends string>(def: TrackDef<K>) => {
  const cost = (save: AdventureSave, key: K): number | null => {
    const steps = def.steps(save, key);
    return def.maxSteps && steps >= def.maxSteps(save, key) ? null : (def.costs(key)?.[steps] ?? null);
  };
  const canBuy = (save: AdventureSave, key: K): boolean => { const price = cost(save, key); return price !== null && def.onSale(save, key) && save.coins >= price; };
  const buy = (save: AdventureSave, key: K): AdventureSave =>
    canBuy(save, key) ? { ...def.withSteps(save, key, def.steps(save, key) + 1), coins: save.coins - cost(save, key)! } : save;
  const spent = (save: AdventureSave, key: K): number => sumSlice(def.costs(key) ?? [], def.steps(save, key));
  const refund = (save: AdventureSave, key: K): AdventureSave => { const coins = spent(save, key); return coins > 0 ? { ...def.withSteps(save, key, 0), coins: save.coins + coins } : save; };
  return { cost, canBuy, buy, spent, refund };
};
const withTier = (tiers: Record<string, number>, key: string, tier: number): Record<string, number> => {
  const next = { ...tiers };
  if (tier > 0) next[key] = tier; else delete next[key];
  return next;
};
const upgradeTrack = purchaseTrack<string>({
  costs: id => UPGRADES.find(u => u.id === id)?.costs ?? null,
  steps: (save, id) => save.upgrades[id] ?? 0,
  withSteps: (save, id, steps) => trimEquipped({ ...save, upgrades: withTier(save.upgrades, id, steps) }),
  onSale: (save, id) => save.workshopUnlocked && isUpgradeUnlocked(save, getUpgrade(id)),
});

export const upgradeTier = (save: AdventureSave, id: string): number => save.upgrades[id] ?? 0;
export const { cost: upgradeCost, canBuy: canBuyUpgrade, buy: buyUpgrade, spent: upgradeSpentCoins, refund: refundUpgrade } = upgradeTrack;
export {
  weaponLevel, weaponLevelsInWorld, weaponBuild, weaponBuilds, weaponTuning,
  tuningCost, canTune, buyTuning, tuningSpent, refundTuning,
} from './weaponLevels';

export const refundableCoins = (save: AdventureSave): number => {
  const owned = new Set(save.armory);
  return sum(UPGRADES.map(u => upgradeSpentCoins(save, u.id))) +
    sum(Object.keys(save.weaponTuning ?? {}).filter(id => owned.has(id)).map(id => tuningSpent(save, id)));
};
export const refundAllCamp = (save: AdventureSave): AdventureSave => {
  const refund = refundableCoins(save);
  if (refund <= 0 && !Object.keys(save.weaponTuning ?? {}).some(id => !save.armory.includes(id))) return save;
  return trimEquipped({ ...save, coins: save.coins + refund, upgrades: {}, weaponTuning: {} });
};

export const LESSON_KEYS = { mechanic: (mechanicId: string) => mechanicId, comboDiscovery: 'combo_hunt_intro' } as const;
export const COACH_KEYS = {
  event: (mechanicId: string) => mechanicId,
  fightStart: (mechanicId: string) => `start_${mechanicId}`,
  passives: (fighter: CharacterName) => `passives_${fighter}`,
  fighterTutorial: (fighter: CharacterName) => `fighter_tutorial_${fighter}`,
  hazard: (kind: 'timeBombs' | 'snares') => `hazard_${kind}`,
  evolution: 'evolution_first', evoCounterIntro: 'evo_counter_first', evoAlmost: 'evo_almost_first',
  weaponGrowth: 'weapon_growth_first', weaponSlotUnlock: 'weapon_slot_unlock_first',
  parryFirstWindup: 'parry_first_windup', parryFirstPerfect: 'parry_first_perfect',
  counterParryFirst: 'counter_parry_first',
  surgeGuided1: 'surge_guided_1', surgeGuided2: 'surge_guided_2',
  /** First time a Swapped weapon trigger fires in combat (tutorial Beat 3) */
  swapFirstTrigger: 'swap_first_trigger',
  firstMismatchPause: 'match:first_mismatch_pause', numberExamplesGuide: 'match:number_examples_guide',
  firstCosmeticFun: 'wardrobe:first_cosmetic_fun',
} as const;

export const markMechanicSeen = (save: AdventureSave, key: string): AdventureSave =>
  save.seenMechanics.includes(key) ? save : { ...save, seenMechanics: [...save.seenMechanics, key] };
export const markCoachMarkSeen = (save: AdventureSave, key: string): AdventureSave =>
  save.seenCoachMarks.includes(key) ? save : { ...save, seenCoachMarks: [...save.seenCoachMarks, key] };
export const hasSeenFighterTutorial = (save: Pick<AdventureSave, 'seenCoachMarks'>, fighter: CharacterName): boolean =>
  fighter === 'Orange Tabby' || save.seenCoachMarks.includes(COACH_KEYS.fighterTutorial(fighter));
export const markEndingSeen = (save: AdventureSave): AdventureSave => (save.endingSeen ? save : { ...save, endingSeen: true });

export const createMaxedSave = (): AdventureSave => {
  const mechanicIds = Object.keys(MECHANICS);
  const allEvoIds = WEAPON_EVOLUTIONS.map(e => e.id);
  const defaultEquippedEvos: Record<string, string> = {};
  for (const evo of WEAPON_EVOLUTIONS) if (evo.slotIndex === 0 && !defaultEquippedEvos[evo.weaponId]) defaultEquippedEvos[evo.weaponId] = evo.id;
  const staticCoachKeys = (Object.values(COACH_KEYS) as unknown[]).filter((v): v is string => typeof v === 'string');
  let save: AdventureSave = {
    ...createNewSave(),
    clearedLevels: LEVELS.map(l => l.id),
    completedChallenges: Object.fromEntries(LEVELS.map(l => [l.id, levelChallengesOf(l).map(c => c.id)])),
    stars: Object.fromEntries(LEVELS.map(l => [l.id, levelMaxStars(l)])),
    plays: Object.fromEntries(LEVELS.map(l => [l.id, 1])),
    seenMechanics: [...mechanicIds.map(LESSON_KEYS.mechanic), LESSON_KEYS.comboDiscovery],
    seenCoachMarks: [
      ...mechanicIds.map(COACH_KEYS.event), ...mechanicIds.map(COACH_KEYS.fightStart),
      ...FIGHTERS.map(f => COACH_KEYS.passives(f.name)), ...FIGHTERS.map(f => COACH_KEYS.fighterTutorial(f.name)),
      COACH_KEYS.hazard('timeBombs'), COACH_KEYS.hazard('snares'), ...staticCoachKeys,
    ],
    endingSeen: true, defeatedFinaleBosses: [...FINALE_BOSS_SLUGS], coins: 50000,
    upgrades: Object.fromEntries(UPGRADES.map(u => [u.id, u.costs.length])),
    unlockedWeaponEvolutions: allEvoIds, unlockedCosmetics: [...ALL_WARDROBE_ASSET_KEYS],
    equippedEvolutions: defaultEquippedEvos, discoveredEvolutions: allEvoIds,
    completedBounties: BOUNTIES.map(b => b.id), bountyProgress: {}, legacyEvoMigrated: true,
    revealedPaths: SIDE_PATHS.map(l => l.id),
    swapsUnlocked: true,
    unlockedSwapLenses: SWAP_LENSES.map(l => l.id),
    equippedSwapLenses: {},
    summitBlueprints: [],
    activeBlueprintId: null,
  };
  for (const f of FEATURES) save = unlockFeature(save, f.id);
  for (const l of LEVELS) for (const r of starRewards(l)) save = grant(save, r).save;
  for (const b of BOUNTIES) save = grant(save, { ...b.reward, coins: 0 }).save;
  for (const k of MAP_KEYS) save = claimMapKey(save, k.id, k.defaultFighter);
  return save;
};

export const createSaveBefore = (levelId: string, opts?: { leaveKeysReady?: boolean }): AdventureSave => {
  const target = getLevel(levelId);
  const earlier = target.forkOf
    ? MAIN_LEVELS.slice(0, MAIN_LEVELS.findIndex(l => l.id === target.forkOf) + 1)
    : MAIN_LEVELS.slice(0, Math.max(0, MAIN_LEVELS.findIndex(l => l.id === levelId)));
  let save = createNewSave();
  for (const l of earlier) {
    save = applyLevelResult(save, l, levelMaxStars(l), 0, undefined, { cleared: true, completedChallengeIds: levelChallengesOf(l).map(c => c.id) }).save;
  }
  if (!opts?.leaveKeysReady) for (const k of MAP_KEYS) if (isMapKeyReached(save, k)) save = claimMapKey(save, k.id, k.defaultFighter);
  return {
    ...save,
    seenMechanics: [...new Set([...save.seenMechanics, ...earlier.map(l => LESSON_KEYS.mechanic(l.introduces))])],
  };
};
