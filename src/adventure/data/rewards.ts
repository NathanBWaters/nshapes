/**
 * What a reward unlocks, and the reverse: where each unlockable thing comes
 * from. "Earn ★★ on 1-7 …" and weapon-gated bounty hints are written from this
 * index, so they follow the level and bounty tables instead of restating them.
 */
import type { CharacterName } from '@/types';
import { cosmeticsForAdventureStar, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { AdventureSave, BountyDef, LevelDef, RewardDef, UnlockableFeature } from '../types';
import { LEVELS, getLevel, isPathHidden } from './levels';
import { worldNumber } from './biomes';
import { BOUNTIES } from './bounties';
import { armoryBaseWeapon } from './armory';
import { FEATURES, LENS_SLOT_2_UNLOCK_LEVEL_ID } from './features';
import { MECHANICS } from './mechanics';
import { MAP_KEYS, isMapKeyClaimed, isMapKeyReached, nextMapKeyFor } from './mapKeys';

/** A side branch that teaches a fighter (rather than an Elite foe). */
export const isFighterTrial = (level: LevelDef): boolean => !!level.branchOf && MECHANICS[level.introduces]?.kind === 'fighter';

export type Unlockable =
  | { kind: 'feature'; id: UnlockableFeature }
  | { kind: 'fighter'; id: CharacterName }
  | { kind: 'weapon'; id: string }
  | { kind: 'evolution'; id: string }
  | { kind: 'cosmetic'; id: WardrobeAssetKey }
  | { kind: 'swap_lens'; id: string };

/** Everything a reward unlocks besides coins, in the order it is granted and revealed. */
export const unlockablesOf = (reward: RewardDef): Unlockable[] => [
  ...(reward.unlockFeature ? [{ kind: 'feature', id: reward.unlockFeature } as const] : []),
  ...(reward.character ? [{ kind: 'fighter', id: reward.character } as const] : []),
  ...(reward.weapons ?? []).map(id => ({ kind: 'weapon', id }) as const),
  ...(reward.evolution ? [{ kind: 'evolution', id: reward.evolution } as const] : []),
  ...(reward.swapLens ? [{ kind: 'swap_lens', id: reward.swapLens } as const] : []),
  ...(reward.cosmetics ?? []).map(id => ({ kind: 'cosmetic', id }) as const),
];

const mergeCosmetics = (reward: RewardDef, extra: readonly WardrobeAssetKey[]): RewardDef => {
  if (extra.length === 0) return reward;
  const existing = reward.cosmetics ?? [];
  const merged = [...existing, ...extra.filter(k => !existing.includes(k))];
  return merged.length > existing.length ? { ...reward, cosmetics: merged } : reward;
};

/** Unified primary reward granted when the player completes the stage's Main Objective. */
export const clearRewardOf = (level: LevelDef): RewardDef => {
  const base: RewardDef = level.clearReward ?? {
    coins: level.rewards.star1.coins + level.rewards.star2.coins,
    weapons: [...new Set([...(level.rewards.star1.weapons ?? []), ...(level.rewards.star2.weapons ?? [])])],
    character: level.rewards.star1.character ?? level.rewards.star2.character,
    evolution: level.rewards.star1.evolution ?? level.rewards.star2.evolution,
    swapLens: level.rewards.star1.swapLens ?? level.rewards.star2.swapLens,
    unlockFeature: level.rewards.star1.unlockFeature ?? level.rewards.star2.unlockFeature,
  };
  if (level.rules.sandbox) return base;
  const clearCosmetics = [
    ...cosmeticsForAdventureStar(level.id, 1),
    ...cosmeticsForAdventureStar(level.id, 2),
  ];
  return mergeCosmetics(base, clearCosmetics);
};

/** Optional mastery bonus unlock granted upon completing any Optional Challenge on this stage. */
export const challengeBonusRewardOf = (level: LevelDef): RewardDef | null => {
  if (level.rules.sandbox) return null;
  const base: RewardDef = level.challengeBonusReward ?? {
    coins: 0,
    ...(level.rewards.star3.weapons?.length ? { weapons: level.rewards.star3.weapons } : {}),
    ...(level.rewards.star3.character ? { character: level.rewards.star3.character } : {}),
    ...(level.rewards.star3.evolution ? { evolution: level.rewards.star3.evolution } : {}),
    ...(level.rewards.star3.swapLens ? { swapLens: level.rewards.star3.swapLens } : {}),
    ...(level.rewards.star3.unlockFeature ? { unlockFeature: level.rewards.star3.unlockFeature } : {}),
  };
  const merged = mergeCosmetics(base, cosmeticsForAdventureStar(level.id, 3));
  return unlockablesOf(merged).length > 0 ? merged : null;
};

/**
 * Ordered reward buckets for a level: `[clearReward, challengeBonusReward?]`
 * (used by Armory discovery, unlock sources, and weapon level-up derivation).
 */
export const starRewards = (level: LevelDef): RewardDef[] => {
  const bonus = challengeBonusRewardOf(level);
  return bonus ? [clearRewardOf(level), bonus] : [clearRewardOf(level)];
};

export type UnlockSource =
  /** Granted upon clearing the level's Main Objective (or clearLevel feature) */
  | { via: 'clear'; level: LevelDef }
  /** Granted upon completing any Optional Challenge (≥1★) on this level */
  | { via: 'challenge'; level: LevelDef }
  /** Legacy alias kept for compatibility with external callers */
  | { via: 'star'; level: LevelDef; star: number }
  | { via: 'bounty'; bounty: BountyDef };

const keyOf = (u: Unlockable) => `${u.kind}:${u.id}`;

const SOURCES = new Map<string, UnlockSource[]>();
const addSource = (u: Unlockable, source: UnlockSource) => {
  const list = SOURCES.get(keyOf(u));
  if (list) list.push(source);
  else SOURCES.set(keyOf(u), [source]);
};
for (const level of LEVELS) {
  for (const u of unlockablesOf(clearRewardOf(level))) {
    addSource(u, { via: 'clear', level });
  }
  const bonus = challengeBonusRewardOf(level);
  if (bonus) {
    for (const u of unlockablesOf(bonus)) {
      addSource(u, { via: 'challenge', level });
    }
  }
}
for (const f of FEATURES) {
  if (f.clearLevel) addSource({ kind: 'feature', id: f.id }, { via: 'clear', level: getLevel(f.clearLevel) });
}
for (const bounty of BOUNTIES) {
  for (const u of unlockablesOf(bounty.reward)) addSource(u, { via: 'bounty', bounty });
}

/** Every place that grants this, campaign levels first. */
export const unlockSources = (u: Unlockable): UnlockSource[] => SOURCES.get(keyOf(u)) ?? [];

export const unlockSource = (u: Unlockable): UnlockSource | null => unlockSources(u)[0] ?? null;

type HintSaveContext = Pick<AdventureSave, 'stars'> &
  Partial<Pick<AdventureSave, 'claimedMapKeys' | 'unlockedFighters' | 'armory' | 'clearedLevels'>>;

export const describeSource = (s: UnlockSource, save?: HintSaveContext): string => {
  if (s.via === 'bounty') {
    const reqWeapon = s.bounty.requiresWeapon;
    if (reqWeapon) {
      const weaponName = armoryBaseWeapon(reqWeapon)?.name ?? reqWeapon;
      if (save?.armory && !save.armory.includes(reqWeapon)) {
        return `Unlock ${weaponName}, then complete its '${s.bounty.name}' bounty`;
      }
      return `Complete ${weaponName}'s '${s.bounty.name}' bounty`;
    }
    return `Complete the '${s.bounty.name}' bounty`;
  }
  const { level } = s;
  // A side path that has not opened yet stays a secret
  if (save && isPathHidden(level, save)) return `Hidden on a secret path in World ${worldNumber(level.biome)}`;
  const elite = level.branchOf ? ` (World ${worldNumber(level.biome)} ${isFighterTrial(level) ? 'trial' : 'Elite'})` : '';
  if (s.via === 'challenge') {
    return `Complete a Challenge on ${level.id} ${level.name}${elite}`;
  }
  if (s.via === 'star') {
    return s.star <= 1
      ? `Clear ${level.id} ${level.name}${elite}`
      : `Complete a Challenge on ${level.id} ${level.name}${elite}`;
  }
  return `Clear ${level.id} ${level.name}${elite}`;
};

/** Plain-English milestone hint for the 1st and 2nd Adventure Swap Lens belt slots. */
export const lensSlotMilestoneHint = (slotNumber: 1 | 2): string =>
  slotNumber === 1
    ? 'Clear 3-1 Fourth Trait to unlock Swap Lenses and your 1st Lens slot.'
    : `Defeat the World 3 Boss (${LENS_SLOT_2_UNLOCK_LEVEL_ID}) to unlock your 2nd Swap Lens slot.`;

/** Plain-English milestone hint for the 4th, 5th, and optional 6th weapon belt slots. */
export const weaponSlotMilestoneHint = (slotNumber: 4 | 5 | 6): string => {
  if (slotNumber === 4) return 'Defeat the World 1 Boss (1-10) to unlock your 4th weapon slot.';
  if (slotNumber === 5) return 'Defeat the World 2 Boss (2-10) to unlock your 5th weapon slot.';
  return 'Buy Weapon Belt in the Camp Workshop for an optional 6th weapon slot.';
};

/**
 * How to get it, in a few words, or null when nothing in the game grants it.
 * With the player's save, a source on a side path they have not found is not named,
 * and weapon-gated bounties tell you whether to unlock the required weapon first.
 */
export const unlockHint = (
  u: Unlockable,
  save?: HintSaveContext
): string | null => {
  const source = unlockSource(u);
  if (source) return describeSource(source, save);
  if (u.kind === 'fighter') {
    if (save && MAP_KEYS.some(k => isMapKeyReached(save, k) && !isMapKeyClaimed(save, k))) {
      return 'A Golden Key is waiting on the map! Tap it to free this friend.';
    }
    const nextKey = nextMapKeyFor(save);
    if (nextKey) {
      return `Beat ${nextKey.afterLevel} for a Golden Key on the map to free any caged friend.`;
    }
    return 'Find a Golden Key on the map to free this friend.';
  }
  return null;
};
