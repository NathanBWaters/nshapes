/**
 * Pure progression logic: unlock rules, star rewards, 200-bounty evaluation,
 * per-weapon evolution equipping, slot progression, and lossless save migration.
 * No storage I/O here, so it's easy to test and simulate.
 */
import type { CharacterName } from '@/types';
import {
  isLegacyFighterName,
  migrateCharacterName,
  migrateClaimedMapKeys,
  migrateCoachMarkList,
  migrateFighterList,
  migrateFighterNumberRecord,
  normalizeFighterName,
} from '@/utils/fighterMigration';
import { FINALE_BOSS_SLUGS, isFinaleBossSlug } from '@/utils/alienRoster';
import type {
  AdventureSave,
  BountyDef,
  BountyStats,
  FinaleBossSlug,
  LevelDef,
  RewardDef,
  RunState,
  Unlock,
  UnlockReveal,
  UnlockableFeature,
  UpgradeDef,
} from './types';
import {
  DEFAULT_FINALE_BOSS_SLUG,
  FINALE_LEVEL_IDS,
  FINALE_LEVEL_ID_BY_SLUG,
  FINALE_SLUG_BY_LEVEL_ID,
  LEVELS,
  MAIN_LEVELS,
  SIDE_PATHS,
  branchStars,
  getLevel,
  isFinaleLevel,
  isFinaleLevelId,
  isPathHidden,
  mainIndexOf,
} from './data/levels';
import { BIOMES, getBiome } from './data/biomes';
import { MECHANICS } from './data/mechanics';
import { FIGHTERS, STARTING_FIGHTERS } from './data/fighters';
import { MAP_KEYS, getMapKey, isMapKeyClaimed, isMapKeyReached, lockedFighters, mapKeyAfter } from './data/mapKeys';
import { UPGRADES, getUpgrade, LEGACY_WEAPON_LEVEL_COSTS } from './data/upgrades';
import { getArmoryWeapon, resolveLegacyWeapon } from './data/armory';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, TUNING_COSTS } from './data/weaponStats';
import { LEGACY_WEAPON_RARITY, WEAPONS } from '@/utils/gameDefinitions';
import {
  BOUNTIES,
  LEGACY_BOUNTY_ID_MAP,
  getBounty,
  getWeaponBounties,
  isBountyUnlocked,
  isBountyWeaponOwned,
  readFightMetric,
} from './data/bounties';
import {
  WEAPON_EVOLUTIONS,
  defaultEvolutionForWeapon,
  getWeaponEvolution,
  isWeaponEvolutionId,
} from './data/weaponEvolutions';
import {
  ALL_WARDROBE_ASSET_KEYS,
  cosmeticsForBountyMilestone,
  cosmeticsForFinaleBoss,
  isValidWardrobeAssetKey,
} from '@/rig/cosmeticUnlocks';
import { CAMPAIGN_FEATURES, FEATURES } from './data/features';
import { challengeBonusRewardOf, clearRewardOf, starRewards, unlockablesOf } from './data/rewards';
import { levelChallengesOf, levelMaxStars } from './data/levelChallenges';
import { computeRunCompletedChallengeIds } from './engine/challenges';
import {
  applyTailwindStarCap,
  canAffordCauldronWager,
  computeHiddenPurseDeposit,
  computeRetreatCoins,
  getCauldronWager,
  isCauldronAvailable,
  isTailwindOffered,
  settleCauldronWager,
  type CauldronWagerTier,
} from './data/relief';
import {
  SLOT_4_UNLOCK_LEVEL,
  SLOT_5_UNLOCK_LEVEL,
  charmSlotsOf,
  fightCharms,
} from './loadout';
import { tuningSpent, weaponLevel } from './weaponLevels';

export type { Unlock, UnlockReveal };
export { getBounty, getWeaponBounties, isBountyUnlocked, isBountyWeaponOwned };

/** Starter evolution granted on World 1 Boss (1-10 ★1). */
export const STARTER_EVOLUTION_ID = 'blast-powder:cluster-charge';

/**
 * The shape of a brand-new save. Loading fills anything a stored save lacks
 * from here (save.ts), so a new field only needs its type and its default.
 */
export const createNewSave = (): AdventureSave => ({
  version: 1,
  coins: 0,
  lifetimeCoins: 0,
  stars: {},
  clearedLevels: [],
  completedChallenges: {},
  activeChallengeToggles: {},
  plays: {},
  fighterLevels: {},
  unlockedFighters: [...STARTING_FIGHTERS],
  // Only weapons won from star/bounty rewards
  armory: [],
  charm: null,
  charms: [],
  equippedEvolutions: {},
  unlockedWeaponEvolutions: [],
  unlockedCosmetics: [],
  bountiesUnlocked: false,
  completedBounties: [],
  bountyProgress: {},
  bountyStats: {
    totalSets: 0,
    rainbowSets: 0,
    purityChains: 0,
    threeStepPurities: 0,
    flawlessTimedWins: 0,
    maxOverkill: 0,
    evolutionsForged: 0,
    destructiveFights: 0,
    fighterWins: {},
    trapsDefused: 0,
    biggestHit: 0,
    parriesLanded: 0,
  },
  unlockedEvolutions: [],
  discoveredEvolutions: [],
  legacyEvoMigrated: false,
  upgrades: {},
  weaponUpgrades: {},
  weaponTuning: {},
  legacyWeaponTiers: {},
  coinsUnlocked: false,
  workshopUnlocked: false,
  seenMechanics: [],
  seenCoachMarks: [],
  selectedFighter: 'Orange Tabby',
  musicOn: true,
  effectsOn: true,
  revealedPaths: [],
  lastSeenMapLevelId: null,
  claimedMapKeys: {},
  consecutiveLosses: {},
  hiddenPurse: 0,
  cauldronWager: 0,
  tailwindActive: false,
  bestFoeHpPct: {},
  endingSeen: false,
  defeatedFinaleBosses: [],
});

// ─── Clears, Optional Challenge Stars (1–5★) & unlocks ──────────────────────

/** True when the player has cleared `levelId`'s Main Objective (or legacy save had `>= 1` star). */
export const isLevelCleared = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>,
  levelId: string
): boolean => Boolean(save.clearedLevels?.includes(levelId) || (save.stars[levelId] ?? 0) >= 1);

/** Permanently completed Optional Challenge IDs recorded on `levelId`. */
export const completedChallengesFor = (
  save: Partial<Pick<AdventureSave, 'completedChallenges'>>,
  levelId: string
): string[] => save.completedChallenges?.[levelId] ?? [];

/** Currently toggled-ON Optional Challenge IDs for `levelId`. */
export const activeChallengeTogglesFor = (
  save: Partial<Pick<AdventureSave, 'activeChallengeToggles'>>,
  levelId: string
): string[] => save.activeChallengeToggles?.[levelId] ?? [];

/** Stars earned on a level from its completed Optional Challenges. */
export const levelStarsEarned = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'completedChallenges'>>,
  level: Pick<LevelDef, 'id' | 'challenges' | 'rules'>
): number => {
  const chs = levelChallengesOf(level);
  const doneIds = save.completedChallenges?.[level.id];
  if (doneIds && doneIds.length > 0 && chs.length > 0) {
    const doneSet = new Set(doneIds);
    return chs.reduce((sum, c) => (doneSet.has(c.id) ? sum + c.stars : sum), 0);
  }
  return Math.max(0, save.stars[level.id] ?? 0);
};

/** True when every Optional Challenge on `level` has been completed. */
export const isLevelMastered = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'completedChallenges'>>,
  level: Pick<LevelDef, 'id' | 'challenges' | 'rules'>
): boolean => {
  const max = levelMaxStars(level);
  return max > 0 && levelStarsEarned(save, level) >= max;
};

/** Toggle an opt-in difficulty challenge ON/OFF for `levelId` (mutually exclusive with Friendly Tailwind). */
export const toggleLevelChallenge = (
  save: AdventureSave,
  levelId: string,
  challengeId: string
): AdventureSave => {
  const level = LEVELS.find(l => l.id === levelId);
  if (!level) return save;
  const target = levelChallengesOf(level).find(c => c.id === challengeId && c.mode === 'toggle');
  if (!target) return save;
  const cur = save.activeChallengeToggles?.[levelId] ?? [];
  const turningOn = !cur.includes(challengeId);
  const nextList = turningOn ? [...cur, challengeId] : cur.filter(id => id !== challengeId);
  const nextToggles = { ...(save.activeChallengeToggles ?? {}) };
  if (nextList.length > 0) nextToggles[levelId] = nextList;
  else delete nextToggles[levelId];
  return {
    ...save,
    activeChallengeToggles: nextToggles,
    ...(turningOn ? { tailwindActive: false } : {}),
  };
};

/** True once the player has cleared 1-3 (opening Adventure Map, Camp, Coins, and Workshop). */
export const isMapAndCampUnlocked = (
  save: Pick<AdventureSave, 'stars' | 'workshopUnlocked' | 'unlockedFighters'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): boolean =>
  isLevelCleared(save, '1-3') ||
  Boolean(save.workshopUnlocked) ||
  (save.unlockedFighters?.length ?? 0) > 1;

/** Every Optional Challenge star the campaign can award across all levels & side branches. */
export const CAMPAIGN_STARS = LEVELS.reduce((sum, l) => sum + levelMaxStars(l), 0);

/** Every star ever earned across all campaign levels. */
export const totalStarsEarned = (save: AdventureSave): number =>
  Object.values(save.stars).reduce((a, b) => a + b, 0);

/** @alias totalStarsEarned */
export const totalStars = totalStarsEarned;

export const maxStars = (): number => CAMPAIGN_STARS;

export const isBiomeOpen = (save: AdventureSave, biomeId: LevelDef['biome']): boolean =>
  totalStarsEarned(save) >= getBiome(biomeId).starGate;

/** True once the player has defeated at least one of the 3 World 5 Finale Overlords. */
export const hasClearedAnyFinaleBoss = (
  save: Pick<AdventureSave, 'stars' | 'defeatedFinaleBosses'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): boolean =>
  FINALE_LEVEL_IDS.some(id => isLevelCleared(save, id)) ||
  (save.defeatedFinaleBosses?.length ?? 0) > 0;

/** Canonical deduplicated list of defeated World 5 Finale Overlords synchronized with per-node clears. */
export const defeatedFinaleBossesOf = (
  save: Pick<AdventureSave, 'stars' | 'defeatedFinaleBosses'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): FinaleBossSlug[] => {
  const out: FinaleBossSlug[] = [];
  for (const slug of save.defeatedFinaleBosses ?? []) {
    if (isFinaleBossSlug(slug) && !out.includes(slug)) out.push(slug);
  }
  for (const id of FINALE_LEVEL_IDS) {
    if (isLevelCleared(save, id)) {
      const slug = FINALE_SLUG_BY_LEVEL_ID[id];
      if (!out.includes(slug)) out.push(slug);
    }
  }
  return out;
};

// ─── Charm & Evolution slots ────────────────────────────────────────────────

const charmSlots = charmSlotsOf;
const equippedCharms = fightCharms;

export {
  BASE_CHARM_SLOTS,
  MAX_CHARM_SLOTS,
  SLOT_4_UNLOCK_LEVEL,
  SLOT_5_UNLOCK_LEVEL,
  bossUnlockedCharmSlots,
} from './loadout';
export { charmSlots, equippedCharms };

const weaponIdOfEvolution = (evoId: string): string | undefined => {
  const def = getWeaponEvolution(evoId);
  if (def) return def.weaponId;
  const sep = evoId.indexOf(':');
  return sep > 0 ? evoId.slice(0, sep) : undefined;
};

/** All unlocked per-weapon evolution IDs belonging to `weaponId`. */
export const unlockedEvolutionsForWeapon = (
  save: Pick<AdventureSave, 'unlockedWeaponEvolutions'>,
  weaponId: string
): string[] =>
  (save.unlockedWeaponEvolutions ?? []).filter(id => weaponIdOfEvolution(id) === weaponId);

/** Currently equipped evolution ID for `weaponId` (or its first unlocked evolution, or null). */
export const equippedEvolutionOf = (
  save: Pick<AdventureSave, 'equippedEvolutions' | 'unlockedWeaponEvolutions'>,
  weaponId: string
): string | null => {
  const cur = save.equippedEvolutions?.[weaponId];
  const unlocked = save.unlockedWeaponEvolutions ?? [];
  if (cur && unlocked.includes(cur) && weaponIdOfEvolution(cur) === weaponId) {
    return cur;
  }
  return unlockedEvolutionsForWeapon(save, weaponId)[0] ?? null;
};

/** Select one of a weapon's unlocked per-weapon evolutions (1-tap radio equip). */
export const equipWeaponEvolution = (
  save: AdventureSave,
  weaponId: string,
  evoId: string
): AdventureSave => {
  if (!isWeaponEvolutionId(evoId)) return save;
  if (weaponIdOfEvolution(evoId) !== weaponId) return save;
  if (!(save.unlockedWeaponEvolutions ?? []).includes(evoId)) return save;
  if (save.equippedEvolutions?.[weaponId] === evoId) return save;
  return {
    ...save,
    equippedEvolutions: { ...(save.equippedEvolutions ?? {}), [weaponId]: evoId },
  };
};

/** Equip an Armory weapon into a free charm slot. No duplicates; does nothing when every slot is full. */
export const equipCharm = (save: AdventureSave, weaponId: string): AdventureSave => {
  const charms = equippedCharms(save);
  if (!save.armory.includes(weaponId) || charms.includes(weaponId) || charms.length >= charmSlots(save)) return save;
  return { ...save, charms: [...charms, weaponId] };
};

export const unequipCharm = (save: AdventureSave, weaponId: string): AdventureSave =>
  save.charms.includes(weaponId) ? { ...save, charms: save.charms.filter(id => id !== weaponId) } : save;

/** Equip if free, unequip if worn. */
export const toggleCharm = (save: AdventureSave, weaponId: string): AdventureSave =>
  equippedCharms(save).includes(weaponId) ? unequipCharm(save, weaponId) : equipCharm(save, weaponId);

/** Replace one equipped charm (`replaceId`) with another owned Armory weapon (`withId`). */
export const swapCharm = (save: AdventureSave, replaceId: string, withId: string): AdventureSave => {
  const charms = equippedCharms(save);
  if (!save.armory.includes(withId) || charms.includes(withId)) return save;
  const idx = charms.indexOf(replaceId);
  if (idx < 0) return save;
  const next = [...charms];
  next[idx] = withId;
  return { ...save, charms: next };
};

/** Drop anything equipped that is no longer owned or no longer fits the slots. */
const trimEquipped = (save: AdventureSave): AdventureSave => {
  const charms = equippedCharms(save);
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  return same(charms, save.charms) ? save : { ...save, charms };
};

// ─── Migration from the v1 save shape ───────────────────────────────────────

/** What each fighter level used to cost in coins (level N -> N+1). Used only to refund old saves. */
export const LEGACY_FIGHTER_LEVEL_COSTS = [60, 120, 200, 320, 480, 700, 1000, 1400, 1900] as const;

/** Extra tiers 2 and 3 of legacy Workshop `charm_belt` (`[300, 900, 2000]`) refunded once on migration. */
export const LEGACY_CHARM_BELT_EXTRA_COSTS = [900, 2000] as const;

/** Coins spent on the removed Workshop `tarot_deck` upgrade refunded once on migration. */
export const LEGACY_TAROT_DECK_COSTS = [800, 2400] as const;

/** Coins spent on the removed Workshop `second_wind` upgrade refunded once on migration. */
export const LEGACY_SECOND_WIND_COSTS = [1000, 2800, 6400] as const;

/** Coins refunded when clamping legacy `charm_belt` tiers 2-3 down to the 1-tier optional 6th slot. */
export const legacyCharmBeltRefund = (beltTier: number | undefined): number => {
  const tier = Math.max(0, Math.min(3, Math.floor(Number(beltTier) || 0)));
  if (tier <= 1) return 0;
  return LEGACY_CHARM_BELT_EXTRA_COSTS.slice(0, tier - 1).reduce((a, b) => a + b, 0);
};

/** Coins refunded when removing legacy `tarot_deck` tiers from older saves. */
export const legacyTarotDeckRefund = (deckTier: number | undefined): number => {
  const tier = Math.max(0, Math.min(LEGACY_TAROT_DECK_COSTS.length, Math.floor(Number(deckTier) || 0)));
  return LEGACY_TAROT_DECK_COSTS.slice(0, tier).reduce((a, b) => a + b, 0);
};

/** Coins refunded when removing legacy `second_wind` (Grace) tiers from older saves. */
export const legacySecondWindRefund = (secondWindTier: number | undefined): number => {
  const tier = Math.max(0, Math.min(LEGACY_SECOND_WIND_COSTS.length, Math.floor(Number(secondWindTier) || 0)));
  return LEGACY_SECOND_WIND_COSTS.slice(0, tier).reduce((a, b) => a + b, 0);
};

/** Coins a v1 save spent levelling fighters. */
export const legacyFighterRefund = (fighterLevels: Record<string, number> | undefined): number =>
  Object.values(fighterLevels ?? {}).reduce((sum, level) => {
    const gained = Math.max(0, Math.min(LEGACY_FIGHTER_LEVEL_COSTS.length, Math.floor(Number(level) || 1) - 1));
    return sum + LEGACY_FIGHTER_LEVEL_COSTS.slice(0, gained).reduce((a, b) => a + b, 0);
  }, 0);

/** The rarity an old weapon id had, which set its old Workshop level prices. */
const legacyRarityOf = (id: string) =>
  (Object.prototype.hasOwnProperty.call(LEGACY_WEAPON_RARITY, id) ? LEGACY_WEAPON_RARITY[id] : undefined) ??
  WEAPONS.find(w => w.id === id)?.rarity ??
  'common';

/**
 * Weapons from older saves:
 * - every old id maps to its one weapon (the Mastery weapons, bundle epics'
 *   second effect and cap-raising legendaries are dropped), and owning a
 *   stronger rare/epic copy gives that weapon a level floor;
 * - Workshop levels bought with coins are refunded at the price paid: levels
 *   are found in the world now, and the Workshop sells tuning instead.
 * Safe to run more than once.
 */
const resolveWeaponId = (id: string): { id: string; tier: number } | null =>
  getArmoryWeapon(id) ? { id, tier: 0 } : resolveLegacyWeapon(id);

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
    const bought = Math.max(0, Math.min(3, Math.floor(Number(tier) || 0)));
    refund += LEGACY_WEAPON_LEVEL_COSTS[legacyRarityOf(old)].slice(0, bought).reduce((a, b) => a + b, 0);
  }
  const charms: string[] = [];
  for (const old of save.charms) {
    const to = resolveWeaponId(old);
    if (to && !charms.includes(to.id)) charms.push(to.id);
  }
  const weaponTuning: Record<string, Record<string, number>> = {};
  for (const [old, tuning] of Object.entries(save.weaponTuning ?? {})) {
    if (!tuning || typeof tuning !== 'object' || Array.isArray(tuning)) continue;
    const to = resolveWeaponId(old);
    if (to) {
      const target = weaponTuning[to.id] ?? {};
      for (const [statKey, rawVal] of Object.entries(tuning)) {
        if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal <= 0) continue;
        const tier = Math.min(MAX_TUNING_TIER, Math.floor(rawVal));
        if (tier <= 0) continue;
        const existing = target[statKey] ?? 0;
        if (existing > 0) {
          // Two legacy weapons merged into one with overlapping tuning: keep the higher tier and refund the lower tier
          const dropped = Math.min(existing, tier);
          refund += TUNING_COSTS.slice(0, dropped).reduce((a, b) => a + b, 0);
          target[statKey] = Math.max(existing, tier);
        } else {
          target[statKey] = tier;
        }
      }
      if (Object.keys(target).length > 0) weaponTuning[to.id] = target;
    } else {
      for (const val of Object.values(tuning)) {
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          const tier = Math.min(MAX_TUNING_TIER, Math.floor(val));
          refund += TUNING_COSTS.slice(0, tier).reduce((a, b) => a + b, 0);
        }
      }
    }
  }
  return { ...save, coins: save.coins + refund, armory, charms, weaponUpgrades: {}, weaponTuning, legacyWeaponTiers };
};

/** Map legacy completed bounty IDs to their successor General Bounties and prune removed bounties. */
const migrateCompletedBounties = (completed: readonly string[] | undefined): string[] => {
  const out: string[] = [];
  for (const id of completed ?? []) {
    if (typeof id !== 'string' || !id) continue;
    const mapped = Object.prototype.hasOwnProperty.call(LEGACY_BOUNTY_ID_MAP, id) ? LEGACY_BOUNTY_ID_MAP[id] : id;
    if (getBounty(mapped) && !out.includes(mapped)) out.push(mapped);
  }
  return out;
};

/** Normalize `passives_<legacyFighter>` coach marks across all retired fighter names (deduped). */
const normalizeCoachMarks = (keys: readonly string[] | undefined): string[] => {
  const migrated = migrateCoachMarkList(keys);
  const out: string[] = [];
  for (const k of migrated) {
    let nextKey = k;
    if (k.startsWith('passives_')) {
      const fName = k.slice('passives_'.length);
      if (isLegacyFighterName(fName)) {
        nextKey = `passives_${normalizeFighterName(fName)}`;
      }
    } else if (k.startsWith('fighter_tutorial_')) {
      const fName = k.slice('fighter_tutorial_'.length);
      if (isLegacyFighterName(fName)) {
        nextKey = `fighter_tutorial_${normalizeFighterName(fName)}`;
      }
    }
    if (!out.includes(nextKey)) out.push(nextKey);
  }
  return out;
};

/** Sanitize `weaponTuning`: keep only owned armory weapons and integer tiers in `1..MAX_TUNING_TIER`. */
const pruneWeaponTuningToArmory = (
  weaponTuning: Record<string, Record<string, number>> | undefined,
  armory: readonly string[]
): Record<string, Record<string, number>> => {
  const owned = new Set(armory);
  const clean: Record<string, Record<string, number>> = {};
  for (const [weaponId, statMap] of Object.entries(weaponTuning ?? {})) {
    if (!owned.has(weaponId) || !statMap || typeof statMap !== 'object' || Array.isArray(statMap)) continue;
    const kept: Record<string, number> = {};
    for (const [statKey, rawVal] of Object.entries(statMap)) {
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal <= 0) continue;
      const tier = Math.min(MAX_TUNING_TIER, Math.floor(rawVal));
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
    unlockedArcana: _dropUnlockedArcana,
    activeArcana: _dropActiveArcana,
    equippedArcana: _dropEquippedArcana,
    ...rest
  } = save as AdventureSave & {
    unlockedArcana?: unknown;
    activeArcana?: unknown;
    equippedArcana?: unknown;
  };

  const unlockedWeaponEvolutions = (save.unlockedWeaponEvolutions ?? []).filter(id => isWeaponEvolutionId(id));
  const equippedEvolutions: Record<string, string> = {};
  for (const [wId, evoId] of Object.entries(save.equippedEvolutions ?? {})) {
    if (isWeaponEvolutionId(evoId) && weaponIdOfEvolution(evoId) === wId) {
      equippedEvolutions[wId] = evoId;
    }
  }
  const seenMechanics = [...new Set(
    (save.seenMechanics ?? [])
      .filter(m => m !== 'graces')
      .map(m => (m === 'fighter_grace' ? 'fighter_grudge' : m))
  )];

  const unlockedFighters = migrateFighterList(save.unlockedFighters);
  const next: AdventureSave = {
    ...rest,
    coins: save.coins + legacyFighterRefund(save.fighterLevels) + beltRefund + deckRefund + secondWindRefund,
    upgrades,
    seenMechanics,
    fighterLevels: {},
    selectedFighter: migrateCharacterName(save.selectedFighter),
    unlockedFighters: unlockedFighters.length > 0 ? unlockedFighters : [...STARTING_FIGHTERS],
    claimedMapKeys: migrateClaimedMapKeys(save.claimedMapKeys),
    seenCoachMarks: normalizeCoachMarks(save.seenCoachMarks),
    charms: save.charms ?? [],
    equippedEvolutions,
    unlockedWeaponEvolutions,
    completedBounties: migrateCompletedBounties(save.completedBounties),
    bountyProgress: save.bountyProgress ?? {},
    bountyStats: {
      ...save.bountyStats,
      fighterWins: migrateFighterNumberRecord<Partial<Record<CharacterName, number>>>(
        save.bountyStats?.fighterWins,
        'sum'
      ),
      parriesLanded: save.bountyStats?.parriesLanded ?? 0,
    },
    charm: null,
    consecutiveLosses: save.consecutiveLosses ?? {},
    hiddenPurse: save.hiddenPurse ?? 0,
    cauldronWager: save.cauldronWager === 1 || save.cauldronWager === 2 ? save.cauldronWager : 0,
    tailwindActive: save.tailwindActive ?? false,
    bestFoeHpPct: save.bestFoeHpPct ?? {},
    clearedLevels: Array.isArray(save.clearedLevels) ? [...new Set(save.clearedLevels)] : [],
    completedChallenges: save.completedChallenges ? { ...save.completedChallenges } : {},
    activeChallengeToggles: save.activeChallengeToggles ? { ...save.activeChallengeToggles } : {},
    endingSeen: save.endingSeen ?? false,
  };
  if (save.charm && !next.charms.includes(save.charm)) next.charms = [save.charm, ...next.charms];
  return migrateWeaponIds(next);
};

/**
 * Bring an older save to the current shape: fighter levels, removed `tarot_deck`,
 * and legacy `charm_belt` tiers 2-3 are refunded in full, single charm joins its
 * slot array, legacy completed bounties map to successors, and old weapon ids
 * become their one weapon (migrateWeaponIds). Safe to run more than once.
 */
export const migrateSave = (save: AdventureSave): AdventureSave => {
  const migrated = migrateSaveCore(save);
  return {
    ...migrated,
    weaponTuning: pruneWeaponTuningToArmory(migrated.weaponTuning, migrated.armory),
  };
};

type LockReason =
  | { kind: 'previous' }
  | { kind: 'stars'; need: number; have: number }
  | { kind: 'branch'; parentId: string; need: number };

/**
 * A main level opens when every earlier main level has >=1★ and its region's
 * star gate is met (preventing solo-map sequence breaks if a Co-Op Guest helps
 * clear a future-world level ahead of their solo frontier). A side path opens
 * (and first appears on the map) once its parent level has the stars it asks
 * for (★★ unless the path says otherwise) and its root main level is unlocked.
 */
export const getLockReason = (save: AdventureSave, level: LevelDef): LockReason | null => {
  if (level.branchOf) {
    if (isPathHidden(level, save)) {
      return { kind: 'branch', parentId: level.branchOf, need: branchStars(level) };
    }
    let ancestor: LevelDef | null = getLevel(level.branchOf);
    while (ancestor?.branchOf) {
      ancestor = getLevel(ancestor.branchOf);
    }
    if (ancestor) {
      const ancestorLock = getLockReason(save, ancestor);
      if (ancestorLock) return ancestorLock;
    }
    return null;
  }
  if (level.forkOf) {
    const parentIdx = MAIN_LEVELS.findIndex(l => l.id === level.forkOf);
    if (parentIdx >= 0) {
      for (let i = 0; i <= parentIdx; i++) {
        if (!isLevelCleared(save, MAIN_LEVELS[i].id)) return { kind: 'previous' };
      }
    }
    const gate = getBiome(level.biome).starGate;
    const have = totalStars(save);
    if (have < gate) return { kind: 'stars', need: gate, have };
    return null;
  }
  const pos = mainIndexOf(level);
  if (pos > 0) {
    for (let i = 0; i < pos; i++) {
      if (!isLevelCleared(save, MAIN_LEVELS[i].id)) return { kind: 'previous' };
    }
  }
  const gate = getBiome(level.biome).starGate;
  const have = totalStars(save);
  if (have < gate) return { kind: 'stars', need: gate, have };
  return null;
};

export const isLevelUnlocked = (save: AdventureSave, level: LevelDef): boolean =>
  getLockReason(save, level) === null;

// ─── Secret side paths ──────────────────────────────────────────────────────

/** Side paths that are open, and so drawn on the map. */
export const openPaths = (save: AdventureSave): LevelDef[] => SIDE_PATHS.filter(l => !isPathHidden(l, save));

/** Open paths whose arrival the map has not played yet. */
export const freshPaths = (save: AdventureSave): LevelDef[] =>
  openPaths(save).filter(l => !save.revealedPaths.includes(l.id));

export const markPathsRevealed = (save: AdventureSave, ids: readonly string[]): AdventureSave => {
  const add = ids.filter(id => !save.revealedPaths.includes(id));
  return add.length > 0 ? { ...save, revealedPaths: [...save.revealedPaths, ...add] } : save;
};

/**
 * A save from before side paths were secret: the campaign branches it had open
 * were already on its map, so they arrive without fanfare. Practice paths are
 * new, and still get their moment.
 */
export const pathsSeenBeforeSecrets = (save: AdventureSave): string[] =>
  openPaths(save).filter(l => !l.rules.sandbox).map(l => l.id);

/** The next level the player should play: first unlocked uncleared main level, else the last unlocked. */
export const getFrontierLevel = (save: AdventureSave): LevelDef => {
  let last = MAIN_LEVELS[0];
  for (const l of MAIN_LEVELS) {
    if (!isLevelUnlocked(save, l)) break;
    last = l;
    if (!isLevelCleared(save, l.id)) return l;
  }
  return last;
};

// ─── Applying results ───────────────────────────────────────────────────────

interface GrantedReward {
  star: number;
  reward: RewardDef;
}

export interface ResultApplication {
  save: AdventureSave;
  granted: GrantedReward[];
  /** Coins dropped during the fight (after Cauldron wager multiplier on KO) */
  coinsBanked: number;
  /** Coins from newly earned stars */
  starCoins: number;
  /** Bonus coins from newly completed cross-run bounties */
  bountyCoins: number;
  completedBounties: BountyDef[];
  unlocks: Unlock[];
  newlyOpenedBiomes: string[];
  /** True when Friendly Tailwind relief was active on this attempt */
  tailwindActive?: boolean;
  /** Active Starfall Cauldron upward wager tier on this attempt (0 | 1 | 2) */
  cauldronWager?: CauldronWagerTier;
  /** Net stake coins won (+stake on KO) or lost (-stake on defeat) from the Cauldron wager */
  wagerStakeDelta?: number;
  /** Coins quietly tucked into the pre-1-8 hidden purse on a defeat before coins unlock */
  hiddenPurseDeposited?: number;
  /** Accumulated hidden purse coins burst open into the player's purse when 1-8 unlocks coins */
  hiddenPurseBurst?: number;
  /** Previous lowest foe HP fraction (0..1) on this level before this attempt (null if first attempt) */
  prevBestFoeHpPct?: number | null;
  /** True on a defeat when this attempt brought the foe closer to KO than ever before */
  isClosestYet?: boolean;
  /** True when the player completed the Main Objective in this attempt */
  cleared?: boolean;
  /** True when this attempt was the player's first-ever clear of this level */
  firstClear?: boolean;
  /** Net newly earned stars added to the player's total by this run */
  newStarsEarned?: number;
  /** Optional Challenge IDs completed for the first time in this run */
  newlyCompletedChallengeIds?: string[];
  /** Previously completed challenge IDs on this level before this attempt */
  previousCompletedChallengeIds?: string[];
}

export interface ApplyLevelResultOptions {
  tailwindActive?: boolean;
  cauldronWager?: CauldronWagerTier;
  /** Explicit Main Objective cleared flag (defaults to `run.status === 'won'` or `stars > 0`) */
  cleared?: boolean;
  /** Explicit Optional Challenge IDs achieved in this run */
  completedChallengeIds?: readonly string[];
}

/** Toggle Friendly Tailwind relief (mutually exclusive with Starfall Cauldron wagers). */
export const setTailwindActive = (save: AdventureSave, active: boolean): AdventureSave => ({
  ...save,
  tailwindActive: active,
  cauldronWager: active ? 0 : (save.cauldronWager ?? 0),
});

const resolveEffectiveWagerTier = (
  save: AdventureSave,
  level: LevelDef,
  tailwindActive: boolean,
  requestedTier: unknown
): CauldronWagerTier => {
  if (tailwindActive) return 0;
  if (requestedTier !== 1 && requestedTier !== 2) return 0;
  if (!isCauldronAvailable(level, save)) return 0;
  if (!canAffordCauldronWager(save, requestedTier)) return 0;
  return requestedTier;
};

/** Select a Starfall Cauldron upward wager tier (0, 1, or 2) when affordable. */
export const setCauldronWager = (save: AdventureSave, tier: CauldronWagerTier): AdventureSave => {
  if (tier !== 0 && tier !== 1 && tier !== 2) return save;
  if (tier !== 0 && !canAffordCauldronWager(save, tier)) return save;
  return {
    ...save,
    cauldronWager: tier,
    tailwindActive: tier > 0 ? false : Boolean(save.tailwindActive),
  };
};

/**
 * Retreat coin retention: quitting a fight after >=5 Sets retains 50% of
 * earned fight coins so mid-fight retreats never feel completely wasted.
 * Retreating from an active Cauldron Wager forfeits the wager stake so
 * retreating cannot dodge a wager loss.
 */
export const applyRetreatResult = (
  save: AdventureSave,
  level: LevelDef,
  run: Pick<RunState, 'matches' | 'coins'> & Partial<Pick<RunState, 'cauldronWager' | 'tailwindActive'>>,
  opts?: ApplyLevelResultOptions
): { save: AdventureSave; coinsRetained: number; wagerStakeDelta?: number } => {
  if (level.rules.sandbox) return { save, coinsRetained: 0 };
  const coinsRetained = computeRetreatCoins(run.matches, run.coins, save.coinsUnlocked);
  const tailwindActive = Boolean(
    opts?.tailwindActive ?? run.tailwindActive ?? (save.tailwindActive && isTailwindOffered(level, save))
  );
  const requestedWager = opts?.cauldronWager ?? run.cauldronWager ?? save.cauldronWager ?? 0;
  const wagerTier = resolveEffectiveWagerTier(save, level, tailwindActive, requestedWager);
  const stakeLoss =
    wagerTier > 0
      ? Math.min(Number.isFinite(save.coins) ? Math.max(0, Math.floor(save.coins)) : 0, getCauldronWager(wagerTier).stakeCoins)
      : 0;
  const wagerStakeDelta = stakeLoss > 0 ? -stakeLoss : 0;

  if (coinsRetained <= 0 && wagerStakeDelta === 0) return { save, coinsRetained: 0 };

  const nextCoins = Math.max(0, save.coins + coinsRetained + wagerStakeDelta);
  const nextWager: CauldronWagerTier =
    (save.cauldronWager === 1 || save.cauldronWager === 2) &&
    canAffordCauldronWager({ coins: nextCoins }, save.cauldronWager)
      ? save.cauldronWager
      : 0;

  return {
    save: {
      ...save,
      coins: nextCoins,
      lifetimeCoins: save.lifetimeCoins + coinsRetained,
      cauldronWager: nextWager,
    },
    coinsRetained,
    ...(wagerStakeDelta !== 0 ? { wagerStakeDelta } : {}),
  };
};

const unlockFeature = (save: AdventureSave, feature: UnlockableFeature): AdventureSave => ({
  ...save,
  [CAMPAIGN_FEATURES[feature].saveFlag]: true,
});

/**
 * Pay out a reward. Returns the new save and what in it was new to the player,
 * in reveal order. Things the save already has are not unlocked again.
 */
const grant = (
  save: AdventureSave,
  reward: RewardDef,
  star = 0,
  /** Put newly won weapons straight into free charm slots (not when quietly reconciling an old save) */
  autoEquip = true,
  /**
   * The save before this reward was earned (before its star or bounty counted).
   * A weapon already owned is then revealed as levelled up. Left out when quietly
   * reconciling an old save.
   */
  before?: AdventureSave
): { save: AdventureSave; unlocks: Unlock[] } => {
  let next = { ...save };
  const unlocks: Unlock[] = [];
  if (reward.coins) {
    next.coins += reward.coins;
    next.lifetimeCoins += reward.coins;
  }
  for (const u of unlockablesOf(reward)) {
    switch (u.kind) {
      case 'feature':
        if (!next[CAMPAIGN_FEATURES[u.id].saveFlag]) {
          unlocks.push({ kind: 'feature', feature: u.id, star });
          next = unlockFeature(next, u.id);
        }
        break;
      case 'fighter':
        if (!next.unlockedFighters.includes(u.id)) {
          unlocks.push({ kind: 'fighter', name: u.id, star });
          next.unlockedFighters = [...next.unlockedFighters, u.id];
        }
        break;
      case 'weapon':
        if (!next.armory.includes(u.id)) {
          unlocks.push({ kind: 'weapon', id: u.id, star, firstWeapon: next.armory.length === 0 });
          next.armory = [...next.armory, u.id];
          // A new weapon goes straight into a free charm slot
          if (autoEquip) next = equipCharm(next, u.id);
        } else if (before) {
          // Already owned: this reward is another copy found, +1 level (derived from earned stars/bounties, see weaponLevels.ts)
          const prevLevel = weaponLevel(before, u.id);
          const level = weaponLevel(next, u.id);
          if (level > prevLevel) {
            unlocks.push({ kind: 'weapon', id: u.id, star, firstWeapon: false, level, fromLevel: prevLevel });
          }
        }
        break;
      case 'evolution': {
        if (!isWeaponEvolutionId(u.id)) break;
        const unlockedList = next.unlockedWeaponEvolutions ?? [];
        if (!unlockedList.includes(u.id)) {
          const weaponId = weaponIdOfEvolution(u.id);
          unlocks.push({
            kind: 'evolution',
            id: u.id,
            ...(weaponId ? { weaponId } : {}),
            star,
            firstEvolution: unlockedList.length === 0,
          });
          next.unlockedWeaponEvolutions = [...unlockedList, u.id];
          // Auto-equip a weapon's first unlocked evolution so it works immediately in the next fight
          if (weaponId && !next.equippedEvolutions?.[weaponId]) {
            next.equippedEvolutions = { ...(next.equippedEvolutions ?? {}), [weaponId]: u.id };
          }
        }
        break;
      }
      case 'cosmetic': {
        if (!isValidWardrobeAssetKey(u.id)) break;
        const ownedCosmetics = next.unlockedCosmetics ?? [];
        if (!ownedCosmetics.includes(u.id)) {
          unlocks.push({ kind: 'cosmetic', id: u.id, star });
          next.unlockedCosmetics = [...ownedCosmetics, u.id];
        }
        break;
      }
    }
  }
  return { save: next, unlocks };
};

/** Finale Overlord slug represented by one of the 3 forked World 5 Finale levels. */
const finaleBossOf = (level: LevelDef): FinaleBossSlug => {
  if (level.finaleBossSlug && isFinaleBossSlug(level.finaleBossSlug)) return level.finaleBossSlug;
  if (isFinaleLevelId(level.id)) return FINALE_SLUG_BY_LEVEL_ID[level.id];
  return DEFAULT_FINALE_BOSS_SLUG;
};

const recordRunBountyStats = (
  save: AdventureSave,
  level: LevelDef,
  cleared: boolean,
  run: RunState
): AdventureSave => {
  const prev = save.bountyStats;
  const destructive =
    run.roundStats.weaponEffectsTriggered.has('explosion') ||
    run.roundStats.weaponEffectsTriggered.has('fire') ||
    run.roundStats.weaponEffectsTriggered.has('laser');
  const knockedOut = cleared && run.endReason === 'defeated';
  const fighterWins = knockedOut
    ? { ...prev.fighterWins, [run.fighter]: (prev.fighterWins[run.fighter] ?? 0) + 1 }
    : prev.fighterWins;
  const bountyStats: BountyStats = {
    totalSets: prev.totalSets + run.matches,
    rainbowSets: prev.rainbowSets + (run.fightMetrics?.rainbows ?? run.roundStats.allDifferentMatches),
    purityChains: prev.purityChains + run.purityChainsTriggered,
    threeStepPurities: prev.threeStepPurities + run.threeStepPuritiesTriggered,
    flawlessTimedWins: prev.flawlessTimedWins + (knockedOut && !!level.rules.timer && run.mistakes === 0 ? 1 : 0),
    maxOverkill: Math.max(prev.maxOverkill, run.overkillDamage),
    evolutionsForged: prev.evolutionsForged + run.evolutionsTriggered,
    destructiveFights: prev.destructiveFights + (destructive || run.explosionsTriggered > 0 ? 1 : 0),
    trapsDefused: (prev.trapsDefused ?? 0) + run.trapsDefused,
    biggestHit: Math.max(prev.biggestHit ?? 0, run.biggestHit),
    parriesLanded: (prev.parriesLanded ?? 0) + (run.parriesLanded ?? 0),
    fighterWins,
  };

  const forged = run.forgedEvolutions ?? [];
  const discoveredEvolutions =
    forged.length > 0
      ? [...new Set([...save.discoveredEvolutions, ...forged])]
      : save.discoveredEvolutions;
  return { ...save, bountyStats, discoveredEvolutions };
};

/** A practice fight: it is counted as played and its evolutions are remembered; nothing else changes. */
const applyPracticeResult = (save: AdventureSave, level: LevelDef, run?: RunState): ResultApplication => {
  const forged = run?.forgedEvolutions ?? [];
  return {
    save: {
      ...save,
      plays: { ...save.plays, [level.id]: (save.plays[level.id] ?? 0) + 1 },
      discoveredEvolutions: forged.length > 0 ? [...new Set([...save.discoveredEvolutions, ...forged])] : save.discoveredEvolutions,
    },
    granted: [],
    coinsBanked: 0,
    starCoins: 0,
    bountyCoins: 0,
    completedBounties: [],
    unlocks: [],
    newlyOpenedBiomes: [],
  };
};

/**
 * Reveal priority bucket so standard loot comes first, Golden Rescue Keys can
 * never be skipped before a destination jump, passive system intros flow right
 * into their guiding feature (e.g. Coin Drops -> Workshop), and rewards that
 * guide the player to another screen (Workshop, Bounties, 4th/5th Weapon Slot,
 * Secret Paths) ALWAYS appear at the end of the reward sequence:
 *   0 = standard loot (new weapons, evolutions, weapon level-ups, fighters, cosmetics)
 *   1 = Golden Rescue Key (opens Friend Rescue picker inside rewards flow)
 *   2 = passive campaign system intro without destination CTA (e.g. Coin Drops)
 *   3 = guiding feature with destination CTA (Workshop, Bounties)
 *   4 = belt expansion guiding to Armory (4th / 5th Weapon Slot)
 *   5 = secret path guiding to the Map
 */
export const unlockRevealPriority = (u: Unlock): number => {
  switch (u.kind) {
    case 'map_key':
      return 1;
    case 'feature':
      return CAMPAIGN_FEATURES[u.feature].open ? 3 : 2;
    case 'weapon_slot':
      return 4;
    case 'path':
      return 5;
    default:
      return 0;
  }
};

/** Stably sort an unlock queue so guiding-destination rewards always land last. */
export const orderUnlocks = (unlocks: readonly Unlock[]): Unlock[] =>
  unlocks
    .map((unlock, idx) => ({ unlock, idx, prio: unlockRevealPriority(unlock) }))
    .sort((a, b) => a.prio - b.prio || a.idx - b.idx)
    .map(entry => entry.unlock);

/** Helper: map a legacy numeric `stars` argument (without `run`) onto concrete Optional Challenge IDs. */
const syntheticChallengeIdsForStars = (level: LevelDef, targetStars: number): string[] => {
  if (targetStars <= 0) return [];
  const challenges = levelChallengesOf(level);
  if (challenges.length === 0) return [];
  const max = levelMaxStars(level);
  if (targetStars >= max) return challenges.map(c => c.id);
  const picked: string[] = [];
  let sum = 0;
  for (const ch of challenges) {
    if (sum + ch.stars <= targetStars) {
      picked.push(ch.id);
      sum += ch.stars;
    }
    if (sum >= targetStars) break;
  }
  // If `targetStars` was smaller than the smallest challenge on a late-world level (e.g. test passes 1 on a 2★+ stage),
  // still pick the first always-on challenge when targetStars > 0 so synthetic test helpers earn credit cleanly.
  if (picked.length === 0 && targetStars > 0) {
    picked.push(challenges[0].id);
  }
  return picked;
};

/** Bank run coins + grant Main Objective Clear Reward + claim newly completed 1–5★ Optional Challenges + emit unlocks + evaluate all bounties. */
export const applyLevelResult = (
  save: AdventureSave,
  level: LevelDef,
  stars: number,
  runCoins: number,
  run?: RunState,
  opts?: ApplyLevelResultOptions
): ResultApplication => {
  if (level.rules.sandbox) return applyPracticeResult(save, level, run);
  const before = save;
  const wasCleared = isLevelCleared(save, level.id);
  const levelChallenges = levelChallengesOf(level);
  const validChallengeMap = new Map(levelChallenges.map(c => [c.id, c]));
  const maxLevelStars = levelMaxStars(level);
  const prevCompletedIds = completedChallengesFor(save, level.id).filter(id => validChallengeMap.has(id));
  const rawPrevStars = save.stars[level.id] ?? 0;
  const previousStars =
    prevCompletedIds.length > 0
      ? prevCompletedIds.reduce((s, id) => s + (validChallengeMap.get(id)?.stars ?? 0), 0)
      : Number.isFinite(rawPrevStars)
        ? Math.max(0, Math.floor(rawPrevStars))
        : 0;
  const safeRunCoins = Number.isFinite(runCoins) ? Math.max(0, Math.floor(runCoins)) : 0;

  // Resolve Friendly Tailwind & Starfall Cauldron wager state for this attempt
  const tailwindActive = Boolean(
    opts?.tailwindActive ?? run?.tailwindActive ?? (save.tailwindActive && isTailwindOffered(level, save))
  );
  const cleared = Boolean(
    opts?.cleared ?? (run ? (run.status === 'won' || (run.status !== 'lost' && stars > 0)) : stars > 0)
  );
  const effectiveStars = cleared ? applyTailwindStarCap(stars, tailwindActive) : 0;
  const requestedWager = opts?.cauldronWager ?? run?.cauldronWager ?? save.cauldronWager ?? 0;
  const wagerTier: CauldronWagerTier = resolveEffectiveWagerTier(save, level, tailwindActive, requestedWager);
  const { adjustedRunCoins, stakeDelta } = settleCauldronWager(wagerTier, cleared, safeRunCoins, save.coins);

  // Update consecutive loss counter (resets on any Main Objective clear; increments on defeat)
  const nextConsecutiveLosses: Record<string, number> = { ...(save.consecutiveLosses ?? {}) };
  if (cleared) {
    delete nextConsecutiveLosses[level.id];
  } else {
    nextConsecutiveLosses[level.id] = (nextConsecutiveLosses[level.id] ?? 0) + 1;
  }

  // Pre-1-8 hidden purse: quietly bank 5-10¢ on defeats before Coin Drops unlock
  let hiddenPurseDeposited = 0;
  let nextHiddenPurse = save.hiddenPurse ?? 0;
  if (!cleared && !save.coinsUnlocked) {
    const foeHpPct = run && run.foeMaxHp > 0 ? Math.max(0, run.foeHp) / run.foeMaxHp : 0.5;
    hiddenPurseDeposited = computeHiddenPurseDeposit(run?.matches ?? 0, foeHpPct);
    nextHiddenPurse += hiddenPurseDeposited;
  }

  // Track closest foe-HP-remaining personal best per level for pre-1-8 "Closest Yet!" feedback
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

  const nextCoinsBase = Math.max(0, save.coins + adjustedRunCoins + stakeDelta);
  const nextLifetimeBase = save.lifetimeCoins + adjustedRunCoins + Math.max(0, stakeDelta);

  let next: AdventureSave = {
    ...save,
    coins: nextCoinsBase,
    lifetimeCoins: nextLifetimeBase,
    plays: { ...save.plays, [level.id]: (save.plays[level.id] ?? 0) + 1 },
    consecutiveLosses: nextConsecutiveLosses,
    hiddenPurse: nextHiddenPurse,
    bestFoeHpPct: nextBestFoeHpPct,
    // Clear Tailwind after clearing a level so the next stage starts at full strength
    tailwindActive: cleared ? false : Boolean(save.tailwindActive),
    // Reset wager if the player can no longer afford its stake
    cauldronWager:
      (save.cauldronWager === 1 || save.cauldronWager === 2) &&
      canAffordCauldronWager({ coins: nextCoinsBase }, save.cauldronWager)
        ? save.cauldronWager
        : 0,
  };
  if (run) {
    next = recordRunBountyStats(next, level, cleared, run);
  }

  const granted: GrantedReward[] = [];
  const unlocks: Unlock[] = [];
  let starCoins = 0;
  const blastAlreadyTaughtLive = Boolean(level.id === '1-1' && run?.openingTutorial?.weaponGiven);
  const firstClear = !wasCleared && cleared;

  // 1. Main Objective Clear Reward (granted ONCE on first clear!)
  if (firstClear) {
    const earnedBefore = next;
    const prevClearedList = next.clearedLevels ?? [];
    next = {
      ...next,
      clearedLevels: prevClearedList.includes(level.id) ? prevClearedList : [...prevClearedList, level.id],
    };
    const clearReward = clearRewardOf(level);
    const result = grant(next, clearReward, 1, true, earnedBefore);
    next = result.save;
    const filteredUnlocks = blastAlreadyTaughtLive
      ? result.unlocks.filter(u => !(u.kind === 'weapon' && u.id === 'blast-powder' && u.level === undefined))
      : result.unlocks;
    unlocks.push(...filteredUnlocks);
    starCoins += clearReward.coins;
    granted.push({ star: 1, reward: clearReward });
  } else if (cleared && !(next.clearedLevels ?? []).includes(level.id)) {
    next = { ...next, clearedLevels: [...(next.clearedLevels ?? []), level.id] };
  }

  // 2. Optional Challenges (1–5★ each, independently earned & permanently banked across runs)
  const rawCompletedInRun: readonly string[] = !cleared || tailwindActive
    ? []
    : opts?.completedChallengeIds !== undefined
      ? opts.completedChallengeIds
      : run
        ? (run.completedChallengeIds ?? computeRunCompletedChallengeIds(run))
        : syntheticChallengeIdsForStars(level, effectiveStars);

  const newlyCompletedChallengeIds: string[] = [];
  const mergedCompleted = [...prevCompletedIds];
  for (const id of rawCompletedInRun) {
    if (!validChallengeMap.has(id)) continue;
    if (!mergedCompleted.includes(id)) {
      mergedCompleted.push(id);
      newlyCompletedChallengeIds.push(id);
    }
  }

  let nextLevelStars = previousStars;
  if (levelChallenges.length > 0) {
    const earnedBeforeChallenges = next;
    // Pay bonus coins for every newly completed Optional Challenge
    for (const chId of newlyCompletedChallengeIds) {
      const ch = validChallengeMap.get(chId);
      if (!ch) continue;
      const chCoins = ch.coins ?? 0;
      if (chCoins > 0) {
        next = {
          ...next,
          coins: next.coins + chCoins,
          lifetimeCoins: next.lifetimeCoins + chCoins,
        };
        starCoins += chCoins;
      }
    }
    nextLevelStars = mergedCompleted.reduce((sum, id) => sum + (validChallengeMap.get(id)?.stars ?? 0), 0);
    // Preserve any higher legacy star count if a synthetic test wrote `save.stars` directly without challenge IDs
    nextLevelStars = Math.min(maxLevelStars, Math.max(previousStars, nextLevelStars));
    const nextCompletedMap = { ...(next.completedChallenges ?? {}) };
    if (mergedCompleted.length > 0) nextCompletedMap[level.id] = mergedCompleted;
    next = {
      ...next,
      completedChallenges: nextCompletedMap,
      stars: nextLevelStars > 0 ? { ...next.stars, [level.id]: nextLevelStars } : next.stars,
    };

    // Optional Challenge Mastery Bonus Unlock (former star3 weapon copy / cosmetic) on first challenge star!
    const challengeBonus = challengeBonusRewardOf(level);
    if (challengeBonus && previousStars === 0 && nextLevelStars >= 1) {
      const bonusRes = grant(next, challengeBonus, 2, true, earnedBeforeChallenges);
      next = bonusRes.save;
      unlocks.push(...bonusRes.unlocks);
      if (challengeBonus.coins > 0) starCoins += challengeBonus.coins;
      granted.push({ star: 2, reward: challengeBonus });
    }
  } else if (cleared && effectiveStars > previousStars) {
    // Fallback for synthetic test levels without `challenges`
    nextLevelStars = effectiveStars;
    next = { ...next, stars: { ...next.stars, [level.id]: nextLevelStars } };
  }

  const newStarsEarned = Math.max(0, nextLevelStars - previousStars);

  // Keep `defeatedFinaleBosses` synchronized whenever any of the 3 forked World 5 Overlords is defeated.
  if (isFinaleLevel(level) && cleared) {
    const bossSlug = finaleBossOf(level);
    const prevDefeated = next.defeatedFinaleBosses ?? [];
    if (!prevDefeated.includes(bossSlug)) {
      next = { ...next, defeatedFinaleBosses: [...prevDefeated, bossSlug] };
    }
  }

  // Features opened by clearing a level are revealed after that result's clear rewards
  for (const f of FEATURES) {
    if (f.clearLevel && !next[f.saveFlag] && isLevelCleared(next, f.clearLevel)) {
      next = unlockFeature(next, f.id);
      unlocks.push({ kind: 'feature', feature: f.id, star: 1 });
    }
  }

  // Burst open the pre-1-8 hidden purse the moment Coin Drops unlock!
  let hiddenPurseBurst = 0;
  if (!before.coinsUnlocked && next.coinsUnlocked && (next.hiddenPurse ?? 0) > 0) {
    hiddenPurseBurst = next.hiddenPurse ?? 0;
    next = {
      ...next,
      coins: next.coins + hiddenPurseBurst,
      lifetimeCoins: next.lifetimeCoins + hiddenPurseBurst,
      hiddenPurse: 0,
    };
  }

  // World 1 Boss (1-10) unlocks the 4th weapon slot & World 2 Boss (2-10) unlocks the 5th weapon slot
  if (!isLevelCleared(before, SLOT_4_UNLOCK_LEVEL) && isLevelCleared(next, SLOT_4_UNLOCK_LEVEL)) {
    unlocks.push({ kind: 'weapon_slot', slotNumber: 4, levelId: SLOT_4_UNLOCK_LEVEL, star: 1 });
    // Guarantee starter evolution is granted on first clear of 1-10 even if reward omits it
    if (!(next.unlockedWeaponEvolutions ?? []).includes(STARTER_EVOLUTION_ID)) {
      const starterRes = grant(next, { coins: 0, evolution: STARTER_EVOLUTION_ID }, 1, true);
      next = starterRes.save;
      unlocks.push(...starterRes.unlocks);
    }
  }
  if (!isLevelCleared(before, SLOT_5_UNLOCK_LEVEL) && isLevelCleared(next, SLOT_5_UNLOCK_LEVEL)) {
    unlocks.push({ kind: 'weapon_slot', slotNumber: 5, levelId: SLOT_5_UNLOCK_LEVEL, star: 1 });
  }

  // Starfall Summit is immediately available on MainMenu from Day 1, so clearing 1-10 no longer gates it.

  const completedBounties: BountyDef[] = [];
  let bountyCoins = 0;
  if (next.bountiesUnlocked) {
    // Phase A: Advance weapon-linked & single-fight bounty progress from this fight's FightMetrics
    const heldWeaponIds = new Set((run?.weapons ?? []).map(w => w.id));
    const fightMetrics = run?.fightMetrics;
    if (fightMetrics) {
      const nextProgress: Record<string, number> = { ...(next.bountyProgress ?? {}) };
      for (const b of BOUNTIES) {
        if (next.completedBounties.includes(b.id)) continue;
        if (b.scope === 'save') continue;
        if (!b.requiresWeapon && b.scope === 'cumulative') continue;
        if (b.requiresWeapon) {
          if (!next.armory.includes(b.requiresWeapon) || !heldWeaponIds.has(b.requiresWeapon)) continue;
        }
        const val = readFightMetric(fightMetrics, b.metric);
        if (val <= 0) continue;
        if (b.scope === 'cumulative') {
          nextProgress[b.id] = (nextProgress[b.id] ?? 0) + val;
        } else {
          nextProgress[b.id] = Math.max(nextProgress[b.id] ?? 0, val);
        }
      }
      next = { ...next, bountyProgress: nextProgress };
    }

    // Phase B: Fixed-point payout loop so cascading save/coin bounties complete cleanly
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const b of BOUNTIES) {
        if (next.completedBounties.includes(b.id)) continue;
        if (!isBountyUnlocked(next, b)) continue;
        if (b.progress(next) >= b.target) {
          progressed = true;
          completedBounties.push(b);
          const prunedProgress = { ...(next.bountyProgress ?? {}) };
          delete prunedProgress[b.id];
          const withDone: AdventureSave = {
            ...next,
            completedBounties: [...next.completedBounties, b.id],
            bountyProgress: prunedProgress,
          };
          const result = grant(withDone, b.reward, 0, true, next);
          next = result.save;
          unlocks.push(...result.unlocks);
          bountyCoins += b.reward.coins;
        }
      }
    }

    // Bounty count wardrobe milestones (e.g. completing your 1st Bounty unlocks Plus Cross eyes)
    const milestoneCosmetics = cosmeticsForBountyMilestone(next.completedBounties.length);
    if (milestoneCosmetics.length > 0) {
      const milestoneRes = grant(next, { coins: 0, cosmetics: milestoneCosmetics }, 0, true);
      next = milestoneRes.save;
      unlocks.push(...milestoneRes.unlocks);
    }
  }

  const newlyOpenedBiomes = BIOMES.filter(b => b.starGate > 0 && !isBiomeOpen(before, b.id) && isBiomeOpen(next, b.id)).map(b => b.id);

  // Golden Rescue Key anchored on this battle node: include as a first-class reward
  // on first clear so the player opens it directly in the post-battle rewards flow
  // and can never accidentally skip past it.
  const levelKey = mapKeyAfter(level.id);
  if (
    cleared &&
    levelKey &&
    !isMapKeyReached(before, levelKey) &&
    isMapKeyReached(next, levelKey) &&
    !isMapKeyClaimed(next, levelKey) &&
    lockedFighters(next).length > 0
  ) {
    unlocks.push({ kind: 'map_key', keyId: levelKey.id, star: 1 });
  }

  // Secret paths this result opened are revealed last: the map is where they lead
  for (const path of SIDE_PATHS) {
    if (isPathHidden(path, before) && !isPathHidden(path, next)) unlocks.push({ kind: 'path', levelId: path.id, star: branchStars(path) });
  }

  return {
    save: next,
    granted,
    coinsBanked: adjustedRunCoins,
    starCoins,
    bountyCoins,
    completedBounties,
    unlocks: orderUnlocks(unlocks),
    newlyOpenedBiomes,
    tailwindActive,
    cauldronWager: wagerTier,
    wagerStakeDelta: stakeDelta,
    hiddenPurseDeposited,
    hiddenPurseBurst,
    prevBestFoeHpPct,
    isClosestYet,
    cleared,
    firstClear,
    newStarsEarned,
    newlyCompletedChallengeIds,
    previousCompletedChallengeIds: prevCompletedIds,
  };
};

/**
 * Signs that a save used a feature before its unlock flag was added to the save
 * format. Every star has always paid coins, so any progress at all shows up as
 * `lifetimeCoins > 0`; bought upgrades show the Workshop was open.
 */
const USED_BEFORE_FLAG: Record<UnlockableFeature, (save: AdventureSave) => boolean> = {
  coins: s => s.workshopUnlocked || Object.keys(s.upgrades).length > 0 || Object.keys(s.weaponTuning ?? {}).length > 0,
  workshop: s => Object.keys(s.upgrades).length > 0 || Object.keys(s.weaponTuning ?? {}).length > 0,
  bounties: () => false,
};

/**
 * Redeem a reached Golden Rescue Key along the map to free ANY caged friend
 * of the player's choosing (Angry Birds 2 Extra Bird Key mechanic).
 */
export const claimMapKey = (save: AdventureSave, keyId: string, fighter: CharacterName): AdventureSave => {
  const key = getMapKey(keyId);
  if (!key) return save;
  if (!isMapKeyReached(save, key)) return save;
  if (isMapKeyClaimed(save, key)) return save;
  if (save.unlockedFighters.includes(fighter)) return save;
  if (!FIGHTERS.some(f => f.name === fighter)) return save;
  return {
    ...save,
    unlockedFighters: [...save.unlockedFighters, fighter],
    claimedMapKeys: { ...(save.claimedMapKeys ?? {}), [keyId]: fighter },
  };
};

/**
 * Bring an older save in line with the current level, evolution & bounty tables:
 * - anything a level's already-earned stars now unlock is granted (coins never paid twice);
 * - veteran saves with legacy pair evolutions receive one-time idempotent goodwill
 *   credit (Evo A for their equipped / highest-level Armory weapons);
 * - invalid evolution IDs are pruned and every weapon with an unlocked evolution
 *   gets a valid default equipped automatically.
 */
export const reconcileUnlocks = (save: AdventureSave): AdventureSave => {
  let next = migrateSaveCore(save);
  const prevArmory = new Set(next.armory);
  const starRewardWeapons = new Set<string>();
  const regrant = (reward: RewardDef) => {
    next = grant(next, { ...reward, coins: 0 }, 0, false).save;
  };
  // Migrate pre-fork single-node `5-5` saves & legacy 1/2/3-star saves cleanly into
  // `clearedLevels` + `completedChallenges` + synchronized `stars`.
  const migratedStars = { ...next.stars };
  const migratedCleared = new Set<string>(next.clearedLevels ?? []);
  const migratedCompleted: Record<string, string[]> = {};
  for (const [lvlId, ids] of Object.entries(next.completedChallenges ?? {})) {
    if (Array.isArray(ids) && ids.length > 0) {
      migratedCompleted[lvlId] = [...new Set(ids)];
    }
  }
  const ownedCosmeticSet = new Set(next.unlockedCosmetics ?? []);
  const syncedDefeated: FinaleBossSlug[] = [];
  for (const rawSlug of next.defeatedFinaleBosses ?? []) {
    if (!isFinaleBossSlug(rawSlug) || syncedDefeated.includes(rawSlug)) continue;
    syncedDefeated.push(rawSlug);
    const forkLevelId = FINALE_LEVEL_ID_BY_SLUG[rawSlug];
    migratedCleared.add(forkLevelId);
    if ((migratedStars[forkLevelId] ?? 0) < 1) {
      const star3Keys = cosmeticsForFinaleBoss(rawSlug, 3);
      const earnedStar3 = star3Keys.length > 0 && star3Keys.every(k => ownedCosmeticSet.has(k));
      if (earnedStar3) migratedStars[forkLevelId] = 3;
    }
  }
  for (const [lvlId, starCount] of Object.entries(migratedStars)) {
    if (starCount >= 1) migratedCleared.add(lvlId);
  }
  for (const level of LEVELS) {
    const chs = levelChallengesOf(level);
    const validIds = new Set(chs.map(c => c.id));
    const existing = (migratedCompleted[level.id] ?? []).filter(id => validIds.has(id));
    if (existing.length > 0) {
      migratedCompleted[level.id] = existing;
      const sum = existing.reduce((acc, id) => acc + (chs.find(c => c.id === id)?.stars ?? 0), 0);
      migratedStars[level.id] = Math.max(migratedStars[level.id] ?? 0, sum);
      migratedCleared.add(level.id);
    } else if ((migratedStars[level.id] ?? 0) >= 1 && chs.length > 0) {
      // Backfill legacy pre-overhaul star saves (1/2/3★) onto Always-On challenges cleanly
      const legacyStars = migratedStars[level.id] ?? 0;
      const alwaysOn = chs.filter(c => c.mode === 'always_on');
      const backfillIds =
        legacyStars >= 3
          ? alwaysOn.map(c => c.id)
          : legacyStars >= 2 && alwaysOn.length > 0
            ? [alwaysOn[0].id]
            : level.id === '1-1' && alwaysOn.length > 0
              ? [alwaysOn[0].id]
              : [];
      if (backfillIds.length > 0) {
        migratedCompleted[level.id] = backfillIds;
        const sum = backfillIds.reduce((acc, id) => acc + (chs.find(c => c.id === id)?.stars ?? 0), 0);
        migratedStars[level.id] = Math.min(levelMaxStars(level), Math.max(legacyStars, sum));
      }
    }
  }
  for (const id of FINALE_LEVEL_IDS) {
    if (migratedCleared.has(id)) {
      const slug = FINALE_SLUG_BY_LEVEL_ID[id];
      if (!syncedDefeated.includes(slug)) syncedDefeated.push(slug);
    }
  }
  next = {
    ...next,
    stars: migratedStars,
    clearedLevels: [...migratedCleared],
    completedChallenges: migratedCompleted,
    defeatedFinaleBosses: syncedDefeated,
  };

  for (const level of LEVELS) {
    if (isLevelCleared(next, level.id)) {
      const clr = clearRewardOf(level);
      for (const wId of clr.weapons ?? []) starRewardWeapons.add(wId);
      regrant(clr);
    }
    if ((next.stars[level.id] ?? 0) >= 1) {
      const bonus = challengeBonusRewardOf(level);
      if (bonus) {
        for (const wId of bonus.weapons ?? []) starRewardWeapons.add(wId);
        regrant(bonus);
      }
    }
  }
  // Ensure 1-10 clear grants starter evolution even for older saves
  if (isLevelCleared(next, SLOT_4_UNLOCK_LEVEL)) {
    regrant({ coins: 0, evolution: STARTER_EVOLUTION_ID });
  }
  for (const f of FEATURES) {
    const clearedFeat = !!f.clearLevel && isLevelCleared(next, f.clearLevel);
    if (!next[f.saveFlag] && (clearedFeat || USED_BEFORE_FLAG[f.id](next))) next = unlockFeature(next, f.id);
  }
  // If Coin Drops are now unlocked (e.g. via stars or feature backfill), burst any trapped pre-1-8 hidden purse coins
  if (next.coinsUnlocked && typeof next.hiddenPurse === 'number' && Number.isFinite(next.hiddenPurse) && next.hiddenPurse > 0) {
    const burst = Math.floor(next.hiddenPurse);
    next = {
      ...next,
      coins: next.coins + burst,
      lifetimeCoins: next.lifetimeCoins + burst,
      hiddenPurse: 0,
    };
  }
  for (const id of next.completedBounties) {
    const b = getBounty(id);
    if (b) regrant(b.reward);
  }
  const bountyCosmetics = cosmeticsForBountyMilestone(next.completedBounties.length);
  if (bountyCosmetics.length > 0) {
    regrant({ coins: 0, cosmetics: bountyCosmetics });
  }

  // Legacy save backfill: non-starting fighters already unlocked before Golden Keys
  // were introduced count against the earliest unclaimed map keys so players keep
  // every friend they earned and still have one key per remaining locked friend.
  const validFighterNames = new Set<CharacterName>(FIGHTERS.map(f => f.name));
  const startingFighterSet = new Set<CharacterName>(STARTING_FIGHTERS);
  const claimedMapKeys: Record<string, CharacterName> = {};
  const recordedFighters = new Set<CharacterName>();
  for (const [keyId, fighter] of Object.entries(next.claimedMapKeys ?? {})) {
    if (
      getMapKey(keyId) &&
      validFighterNames.has(fighter) &&
      !startingFighterSet.has(fighter) &&
      !recordedFighters.has(fighter)
    ) {
      claimedMapKeys[keyId] = fighter;
      recordedFighters.add(fighter);
    }
  }
  const unrecordedUnlocked = next.unlockedFighters.filter(
    f => validFighterNames.has(f) && !startingFighterSet.has(f) && !recordedFighters.has(f)
  );
  if (unrecordedUnlocked.length > 0) {
    for (const fighter of unrecordedUnlocked) {
      if (recordedFighters.has(fighter)) continue;
      const slot =
        MAP_KEYS.find(k => !claimedMapKeys[k.id] && isMapKeyReached(next, k)) ??
        MAP_KEYS.find(k => !claimedMapKeys[k.id]);
      if (slot) {
        claimedMapKeys[slot.id] = fighter;
        recordedFighters.add(fighter);
      }
    }
  }
  const unlockedFighters: CharacterName[] = [];
  for (const fighter of next.unlockedFighters) {
    if (validFighterNames.has(fighter) && !unlockedFighters.includes(fighter)) {
      unlockedFighters.push(fighter);
    }
  }
  for (const fighter of Object.values(claimedMapKeys)) {
    if (!unlockedFighters.includes(fighter) && validFighterNames.has(fighter)) {
      unlockedFighters.push(fighter);
    }
  }
  if (unlockedFighters.length === 0) unlockedFighters.push(...STARTING_FIGHTERS);
  const selectedFighter = unlockedFighters.includes(next.selectedFighter)
    ? next.selectedFighter
    : unlockedFighters[0];

  // Filter armory to valid weapons first
  const validArmory = next.armory.filter(id => !!getArmoryWeapon(id));
  next = { ...next, selectedFighter, unlockedFighters, claimedMapKeys, armory: validArmory };

  // One-time idempotent veteran goodwill credit for legacy pair evolutions
  if (!next.legacyEvoMigrated) {
    const legacyUnlockedCount = (next.unlockedEvolutions ?? []).filter(id => !isWeaponEvolutionId(id)).length;
    const legacyDiscoveredCount = (next.discoveredEvolutions ?? []).filter(id => !isWeaponEvolutionId(id)).length;
    if (legacyUnlockedCount > 0 || legacyDiscoveredCount > 0) {
      const credit = Math.min(
        validArmory.length,
        legacyUnlockedCount + Math.floor(legacyDiscoveredCount / 4)
      );
      if (credit > 0) {
        const equippedSet = new Set(next.charms);
        const prioritized = [...validArmory].sort((a, b) => {
          const eqDiff = Number(equippedSet.has(b)) - Number(equippedSet.has(a));
          if (eqDiff !== 0) return eqDiff;
          return weaponLevel(next, b) - weaponLevel(next, a) || a.localeCompare(b);
        });
        let grantedCount = 0;
        for (const wId of prioritized) {
          if (grantedCount >= credit) break;
          const evoA = defaultEvolutionForWeapon(wId);
          if (!evoA) continue;
          if (!(next.unlockedWeaponEvolutions ?? []).includes(evoA.id)) {
            regrant({ coins: 0, evolution: evoA.id });
            grantedCount++;
          }
        }
      }
      next = { ...next, legacyEvoMigrated: true };
    }
  }

  // Auto-equip level-star reconciled weapons into free slots while Camp/Map is
  // still locked (or when newly reconciled and all owned weapons fit on the belt)
  // so legacy pre-v0.1.282 saves never reach 1-2 with an unequipped starter weapon and
  // no Loadout UI, without altering manually curated mid/late loadouts.
  const fitsAllWeapons = validArmory.length <= charmSlotsOf(next);
  if (fitsAllWeapons && starRewardWeapons.size > 0) {
    const preCampAutoEquip = !isMapAndCampUnlocked(next);
    for (const wId of validArmory) {
      if (!starRewardWeapons.has(wId)) continue;
      if (preCampAutoEquip || !prevArmory.has(wId)) {
        next = equipCharm(next, wId);
      }
    }
  }

  // Sanitize unlocked/equipped/discovered per-weapon evolutions against canonical table
  const validUnlockedEvos = [...new Set((next.unlockedWeaponEvolutions ?? []).filter(isWeaponEvolutionId))];
  const unlockedEvoSet = new Set(validUnlockedEvos);
  const cleanEquippedEvos: Record<string, string> = {};
  for (const [wId, evoId] of Object.entries(next.equippedEvolutions ?? {})) {
    if (isWeaponEvolutionId(evoId) && unlockedEvoSet.has(evoId) && weaponIdOfEvolution(evoId) === wId) {
      cleanEquippedEvos[wId] = evoId;
    }
  }
  for (const evoId of validUnlockedEvos) {
    const wId = weaponIdOfEvolution(evoId);
    if (wId && !cleanEquippedEvos[wId]) {
      cleanEquippedEvos[wId] = evoId;
    }
  }

  const validDiscoveredEvos = [...new Set((next.discoveredEvolutions ?? []).filter(isWeaponEvolutionId))];

  // Prune sparse bountyProgress to incomplete valid bounties
  const doneSet = new Set(next.completedBounties);
  const cleanBountyProgress: Record<string, number> = {};
  for (const [bId, val] of Object.entries(next.bountyProgress ?? {})) {
    if (!doneSet.has(bId) && getBounty(bId) && typeof val === 'number' && Number.isFinite(val) && val > 0) {
      cleanBountyProgress[bId] = val;
    }
  }

  const validUnlockedCosmetics = [...new Set((next.unlockedCosmetics ?? []).filter(isValidWardrobeAssetKey))];

  next = {
    ...next,
    weaponTuning: pruneWeaponTuningToArmory(next.weaponTuning, next.armory),
    unlockedWeaponEvolutions: validUnlockedEvos,
    unlockedCosmetics: validUnlockedCosmetics,
    equippedEvolutions: cleanEquippedEvos,
    discoveredEvolutions: validDiscoveredEvos,
    bountyProgress: cleanBountyProgress,
  };
  return trimEquipped(next);
};

// ─── What the player has met so far ─────────────────────────────────────────

/** A mechanic is known once its lesson was seen, the level teaching it is cleared, or the feature it explains is unlocked. */
export const isMechanicKnown = (save: AdventureSave, mechanicId: string): boolean =>
  save.seenMechanics.includes(mechanicId) ||
  LEVELS.some(l => l.introduces === mechanicId && isLevelCleared(save, l.id)) ||
  FEATURES.some(f => f.mechanic === mechanicId && save[f.saveFlag]);

/** A Workshop upgrade is on sale once its mechanic is known (and stays listed while any tier is owned). */
const isUpgradeUnlocked = (save: AdventureSave, upgrade: UpgradeDef): boolean =>
  (save.upgrades[upgrade.id] ?? 0) > 0 || isMechanicKnown(save, upgrade.mechanic);

export const getUnlockedUpgrades = (save: AdventureSave): UpgradeDef[] =>
  UPGRADES.filter(u => isUpgradeUnlocked(save, u));

// ─── Camp purchases (every one refundable at 100%) ──────────────────────────

/** Something bought step by step with coins: each step has a price, and all of it can be refunded. */
interface TrackDef<K extends string> {
  /** Price of each step, first step first. null: there is no such item. */
  costs: (key: K) => readonly number[] | null;
  /** Steps bought so far */
  steps: (save: AdventureSave, key: K) => number;
  withSteps: (save: AdventureSave, key: K, steps: number) => AdventureSave;
  /** Whether the item is on sale at all, before looking at the price */
  onSale: (save: AdventureSave, key: K) => boolean;
  /** Steps that can be bought at most (default: every listed price) */
  maxSteps?: (save: AdventureSave, key: K) => number;
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

const purchaseTrack = <K extends string>(def: TrackDef<K>) => {
  /** Price of the next step, or null when maxed out */
  const cost = (save: AdventureSave, key: K): number | null => {
    const steps = def.steps(save, key);
    if (def.maxSteps && steps >= def.maxSteps(save, key)) return null;
    return def.costs(key)?.[steps] ?? null;
  };
  const canBuy = (save: AdventureSave, key: K): boolean => {
    const price = cost(save, key);
    return price !== null && def.onSale(save, key) && save.coins >= price;
  };
  const buy = (save: AdventureSave, key: K): AdventureSave =>
    canBuy(save, key)
      ? { ...def.withSteps(save, key, def.steps(save, key) + 1), coins: save.coins - cost(save, key)! }
      : save;
  /** Coins put into this item so far */
  const spent = (save: AdventureSave, key: K): number =>
    sum((def.costs(key) ?? []).slice(0, Math.max(0, def.steps(save, key))));
  /** Give every coin back and return the item to its starting state */
  const refund = (save: AdventureSave, key: K): AdventureSave => {
    const coins = spent(save, key);
    return coins > 0 ? { ...def.withSteps(save, key, 0), coins: save.coins + coins } : save;
  };
  return { cost, canBuy, buy, spent, refund };
};

/** A tier map where an absent key means tier 0. */
const withTier = (tiers: Record<string, number>, key: string, tier: number): Record<string, number> => {
  const next = { ...tiers };
  if (tier > 0) next[key] = tier;
  else delete next[key];
  return next;
};

const upgradeTrack = purchaseTrack<string>({
  costs: id => UPGRADES.find(u => u.id === id)?.costs ?? null,
  steps: (save, id) => save.upgrades[id] ?? 0,
  // Losing a Charm Belt tier also takes off what no longer fits
  withSteps: (save, id, steps) => trimEquipped({ ...save, upgrades: withTier(save.upgrades, id, steps) }),
  onSale: (save, id) => save.workshopUnlocked && isUpgradeUnlocked(save, getUpgrade(id)),
});

export const upgradeTier = (save: AdventureSave, id: string): number => save.upgrades[id] ?? 0;
export const { cost: upgradeCost, canBuy: canBuyUpgrade, buy: buyUpgrade, spent: upgradeSpentCoins, refund: refundUpgrade } = upgradeTrack;

export {
  weaponLevel,
  weaponLevelsInWorld,
  weaponBuild,
  weaponBuilds,
  weaponTuning,
  tuningCost,
  canTune,
  buyTuning,
  tuningSpent,
  refundTuning,
} from './weaponLevels';

/** Total coins currently refundable across mechanic upgrades and owned weapon tuning. */
export const refundableCoins = (save: AdventureSave): number => {
  const ownedArmory = new Set(save.armory);
  return (
    sum(UPGRADES.map(u => upgradeSpentCoins(save, u.id))) +
    sum(Object.keys(save.weaponTuning ?? {}).filter(id => ownedArmory.has(id)).map(id => tuningSpent(save, id)))
  );
};

/** One-tap respec: refund 100% of coins spent on every Workshop item and all weapon tuning. */
export const refundAllCamp = (save: AdventureSave): AdventureSave => {
  const refund = refundableCoins(save);
  const hasUnownedTuning = Object.keys(save.weaponTuning ?? {}).some(id => !save.armory.includes(id));
  if (refund <= 0 && !hasUnownedTuning) return save;
  return trimEquipped({ ...save, coins: save.coins + refund, upgrades: {}, weaponTuning: {} });
};

// ─── Lessons and tips already shown ─────────────────────────────────────────

/**
 * Keys held in `save.seenMechanics`: one per mechanic lesson played, plus
 * one-off lessons that belong to no mechanic. The stored strings are part of
 * the save format.
 */
export const LESSON_KEYS = {
  mechanic: (mechanicId: string) => mechanicId,
  /** The "your first evolution is near" page (lessons.ts) */
  comboDiscovery: 'combo_hunt_intro',
} as const;

/** Keys held in `save.seenCoachMarks`, one per in-fight tip that is shown only once. */
export const COACH_KEYS = {
  /** A mechanic's first-time event tip (`MechanicDef.coachMark`) */
  event: (mechanicId: string) => mechanicId,
  /** A mechanic's tips at the start of its first fight (`MechanicDef.fightTips`) */
  fightStart: (mechanicId: string) => `start_${mechanicId}`,
  /** The first fight with a fighter: what its two passives do */
  passives: (fighter: CharacterName) => `passives_${fighter}`,
  /** Optional quick live-board mechanics tutorial offered when selecting a new fighter */
  fighterTutorial: (fighter: CharacterName) => `fighter_tutorial_${fighter}`,
  /** The first fight where a level places this hazard */
  hazard: (kind: 'timeBombs' | 'snares') => `hazard_${kind}`,
  /** The first time a per-weapon evolution ignites */
  evolution: 'evolution_first',
  /** First-time Fighter buddy popup introducing the shared battle EVO Counter */
  evoCounterIntro: 'evo_counter_first',
  /** The first time an evolution reaches Almost-Ready anticipation */
  evoAlmost: 'evo_almost_first',
  /** The first time a weapon gains a scaling stack mid-fight */
  weaponGrowth: 'weapon_growth_first',
  /** The first time a boss expands the weapon belt (4th / 5th slot) */
  weaponSlotUnlock: 'weapon_slot_unlock_first',
  /** First-ever Timing Parry wind-up callout */
  parryFirstWindup: 'parry_first_windup',
  /** First-ever golden Perfect Parry window callout */
  parryFirstPerfect: 'parry_first_perfect',
  /** First-ever Parry Stagger window callout */
  parryFirstStagger: 'parry:first_stagger',
  /** First-ever specific Counter-Parry wind-up callout */
  counterParryFirst: 'counter_parry_first',
  /** First two Shading Surge 5s onboarding nudges */
  surgeGuided1: 'surge_guided_1',
  surgeGuided2: 'surge_guided_2',
  /** First-ever non-fatal wrong pick paused trait breakdown */
  firstMismatchPause: 'match:first_mismatch_pause',
  /** First-time visual 3-valid / 2-invalid examples modal when Numbers (3rd trait) debut at 1-5 */
  numberExamplesGuide: 'match:number_examples_guide',
} as const;

export const markMechanicSeen = (save: AdventureSave, key: string): AdventureSave =>
  save.seenMechanics.includes(key) ? save : { ...save, seenMechanics: [...save.seenMechanics, key] };

export const markCoachMarkSeen = (save: AdventureSave, key: string): AdventureSave =>
  save.seenCoachMarks.includes(key) ? save : { ...save, seenCoachMarks: [...save.seenCoachMarks, key] };

/** True when this fighter's optional mechanics tutorial has already been seen/skipped (or is the starter fighter). */
export const hasSeenFighterTutorial = (
  save: Pick<AdventureSave, 'seenCoachMarks'>,
  fighter: CharacterName
): boolean =>
  fighter === 'Orange Tabby' || save.seenCoachMarks.includes(COACH_KEYS.fighterTutorial(fighter));

/** Record that the 5-5 campaign ending ceremony has been watched or skipped. */
export const markEndingSeen = (save: AdventureSave): AdventureSave =>
  save.endingSeen ? save : { ...save, endingSeen: true };

/** Highest main-road level id cleared on this save, or `null` when none cleared yet. */
export const highestClearedMainLevelId = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): string | null => {
  let highest: string | null = null;
  for (const level of MAIN_LEVELS) {
    if (isLevelCleared(save, level.id)) highest = level.id;
  }
  return highest;
};

/**
 * Main-road level ids cleared beyond `save.lastSeenMapLevelId` that have not yet
 * animated their world-healing transformation on AdventureMap.
 */
export const pendingMapHealingLevelIds = (
  save: Pick<AdventureSave, 'stars' | 'lastSeenMapLevelId'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): string[] => {
  // Legacy saves without the watermark field treat existing clears as already seen
  if (save.lastSeenMapLevelId === undefined) return [];
  const lastIdx =
    save.lastSeenMapLevelId === null
      ? -1
      : MAIN_LEVELS.findIndex(l => l.id === save.lastSeenMapLevelId);
  const highestId = highestClearedMainLevelId(save);
  if (!highestId) return [];
  const highestIdx = MAIN_LEVELS.findIndex(l => l.id === highestId);
  if (highestIdx <= lastIdx) return [];
  const out: string[] = [];
  for (let i = Math.max(0, lastIdx + 1); i <= highestIdx; i++) {
    if (isLevelCleared(save, MAIN_LEVELS[i].id)) {
      out.push(MAIN_LEVELS[i].id);
    }
  }
  return out;
};

/** Advance the persisted map world-healing watermark to `levelId` (monotonic forward-only). */
export const markMapProgressSeen = (save: AdventureSave, levelId: string | null): AdventureSave => {
  if (!levelId) return save;
  const nextIdx = MAIN_LEVELS.findIndex(l => l.id === levelId);
  if (nextIdx < 0) return save;
  const curIdx =
    typeof save.lastSeenMapLevelId === 'string'
      ? MAIN_LEVELS.findIndex(l => l.id === save.lastSeenMapLevelId)
      : -1;
  if (curIdx >= nextIdx) return save;
  return { ...save, lastSeenMapLevelId: levelId };
};

/**
 * Dev helper: every star, unlock, all 192 per-weapon evolutions, all 200
 * bounties, and all Workshop items. Skill trees are left empty so stars can be
 * spent by hand.
 */
export const createMaxedSave = (): AdventureSave => {
  const mechanicIds = Object.keys(MECHANICS);
  const allEvoIds = WEAPON_EVOLUTIONS.map(e => e.id);
  const defaultEquippedEvos: Record<string, string> = {};
  for (const evo of WEAPON_EVOLUTIONS) {
    if (evo.slotIndex === 0 && !defaultEquippedEvos[evo.weaponId]) {
      defaultEquippedEvos[evo.weaponId] = evo.id;
    }
  }
  let save: AdventureSave = {
    ...createNewSave(),
    clearedLevels: LEVELS.map(l => l.id),
    completedChallenges: Object.fromEntries(LEVELS.map(l => [l.id, levelChallengesOf(l).map(c => c.id)])),
    stars: Object.fromEntries(LEVELS.map(l => [l.id, levelMaxStars(l)])),
    plays: Object.fromEntries(LEVELS.map(l => [l.id, 1])),
    seenMechanics: [...mechanicIds.map(LESSON_KEYS.mechanic), LESSON_KEYS.comboDiscovery],
    seenCoachMarks: [
      ...mechanicIds.map(COACH_KEYS.event),
      ...mechanicIds.map(COACH_KEYS.fightStart),
      ...FIGHTERS.map(f => COACH_KEYS.passives(f.name)),
      ...FIGHTERS.map(f => COACH_KEYS.fighterTutorial(f.name)),
      COACH_KEYS.hazard('timeBombs'),
      COACH_KEYS.hazard('snares'),
      COACH_KEYS.evolution,
      COACH_KEYS.evoCounterIntro,
      COACH_KEYS.evoAlmost,
      COACH_KEYS.weaponGrowth,
      COACH_KEYS.weaponSlotUnlock,
      COACH_KEYS.parryFirstWindup,
      COACH_KEYS.parryFirstPerfect,
      COACH_KEYS.parryFirstStagger,
      COACH_KEYS.counterParryFirst,
      COACH_KEYS.surgeGuided1,
      COACH_KEYS.surgeGuided2,
      COACH_KEYS.firstMismatchPause,
      COACH_KEYS.numberExamplesGuide,
    ],
    endingSeen: true,
    defeatedFinaleBosses: [...FINALE_BOSS_SLUGS],
    coins: 50000,
    upgrades: Object.fromEntries(UPGRADES.map(u => [u.id, u.costs.length])),
    unlockedWeaponEvolutions: allEvoIds,
    unlockedCosmetics: [...ALL_WARDROBE_ASSET_KEYS],
    equippedEvolutions: defaultEquippedEvos,
    discoveredEvolutions: allEvoIds,
    completedBounties: BOUNTIES.map(b => b.id),
    bountyProgress: {},
    legacyEvoMigrated: true,
    revealedPaths: SIDE_PATHS.map(l => l.id),
    lastSeenMapLevelId: MAIN_LEVELS[MAIN_LEVELS.length - 1]?.id ?? null,
  };
  for (const f of FEATURES) save = unlockFeature(save, f.id);
  for (const l of LEVELS) {
    for (const r of starRewards(l)) save = grant(save, r).save;
  }
  for (const b of BOUNTIES) save = grant(save, { ...b.reward, coins: 0 }).save;
  for (const k of MAP_KEYS) save = claimMapKey(save, k.id, k.defaultFighter);
  return save;
};

/**
 * Dev helper: ★★★ on every main level before this one, with their lessons
 * seen, so this level is the next to play (side paths are left to be found).
 * Pass `{ leaveKeysReady: true }` to leave reached Golden Rescue Keys unclaimed.
 */
export const createSaveBefore = (
  levelId: string,
  opts?: { leaveKeysReady?: boolean; lastSeenMapLevelId?: string | null }
): AdventureSave => {
  const target = getLevel(levelId);
  const earlier = target.forkOf
    ? MAIN_LEVELS.slice(0, MAIN_LEVELS.findIndex(l => l.id === target.forkOf) + 1)
    : MAIN_LEVELS.slice(0, Math.max(0, MAIN_LEVELS.findIndex(l => l.id === levelId)));
  let save = createNewSave();
  for (const l of earlier) {
    save = applyLevelResult(save, l, levelMaxStars(l), 0, undefined, {
      cleared: true,
      completedChallengeIds: levelChallengesOf(l).map(c => c.id),
    }).save;
  }
  if (!opts?.leaveKeysReady) {
    for (const k of MAP_KEYS) {
      if (isMapKeyReached(save, k)) save = claimMapKey(save, k.id, k.defaultFighter);
    }
  }
  const defaultSeen = earlier.length > 0 ? earlier[earlier.length - 1].id : null;
  return {
    ...save,
    seenMechanics: [...new Set([...save.seenMechanics, ...earlier.map(l => LESSON_KEYS.mechanic(l.introduces))])],
    lastSeenMapLevelId: opts && 'lastSeenMapLevelId' in opts ? opts.lastSeenMapLevelId : defaultSeen,
  };
};
