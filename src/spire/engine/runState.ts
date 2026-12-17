/**
 * Starfall Summit — pure deterministic state machine.
 *
 * Every transition (node selection, fight completion, weapon/skill
 * drafting, Merchant Shop purchases, Campfire rest/forge/meditate, Mystery
 * Events, Treasure Vaults, Act progression, Endless Starfall) is a pure
 * function on `SpireRun` so runs are 100% reproducible, auto-save cleanly,
 * and can be simulated end-to-end by the headless balance bot!
 */
import type { CharacterName } from '@/types';
import type { AppliedWeaponSwap, RunState } from '@/adventure/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getUpgrade } from '@/adventure/data/upgrades';
import { weaponRole } from '@/adventure/data/weaponRoles';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { damagePerMinute } from '@/adventure/history';
import { mergeSpireDamageLedger } from '@/adventure/engine/damageStory';
import { createRng, type Rng } from '@/adventure/engine/rng';
import type { SummitDailyMutatorId } from '@/adventure/dailySeed';
import { ascensionModifiers } from '../data/ascensions';
import { dailyMutatorModifiers, getDailySummitConfig } from '../data/dailyModifiers';
import {
  FINAL_SUMMIT_ACT,
  generateSpireEncounter,
  SPIRE_WEAPON_POOL,
  STARTER_KITS,
} from '../data/encounters';
import { getSpireEvent, SPIRE_EVENTS } from '../data/events';
import {
  defaultEvolutionForWeapon,
  evolutionsForWeapon,
  getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { beltSynergyOverlap, weaponSynergyAttrs } from '@/adventure/data/synergy';
import { evaluateSpireChallenges, generateSpireChallenges } from './challenges';
import { generateActMap, reachableNodeIds, SUMMIT_MAP_ROWS } from './mapGen';
import { FIGHTER_WANTED_TAGS, isSpireSwapOfferValid, rollSpireSwapOffers } from './swapForge';
import type {
  SpireCampfireState,
  SpireEncounter,
  SpireLockedShopItems,
  SpireRewardBundle,
  SpireRun,
  SpireShopState,
  SpireShopUpgradeKind,
  SpireShopUpgradeOffer,
  SpireShopWeaponOffer,
  SpireTelemetryChoices,
  SpireTreasureState,
} from '../types';

export { FIGHTER_WANTED_TAGS };

export const MAX_SUMMIT_WEAPONS = 6;
export const SKIP_WEAPON_COINS = 25;
export const REWARD_REROLL_COST = 20;
export const EVOLUTION_REROLL_COST = 150;
export const SWAP_REROLL_COST = 35;
export const SWAP_REROLL_STEP = 20;
export const SKIP_SWAP_COINS = 25;
export const MAX_SHOP_LOCKS = 2;

/** Vault gold rewards (2× boosted so players can afford shops, upgrades & 150-coin Evolution Rerolls). */
export const vaultBaseCoins = (act: number): number => (55 + Math.max(1, Math.floor(act)) * 25) * 2;
export const vaultBonusCoins = (act: number): number => (60 + Math.max(1, Math.floor(act)) * 20) * 2;

const hashNodeKey = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/** Brotato/Balatro compound coin interest paid on unspent coins after combat clears. */
export const SUMMIT_INTEREST_RATE = 0.1;
export const summitInterestCap = (act: number): number => 25 + Math.max(1, Math.floor(act)) * 15;
export const computeSummitInterest = (coins: number, act: number): number =>
  Math.min(summitInterestCap(act), Math.floor(Math.max(0, coins) * SUMMIT_INTEREST_RATE));

/** Cross-floor Summit compounding steps (agency-driven, amplifying in-battle scaling rate so Set 1 stays crisp!). */
export const SUMMIT_BOSS_SCALING_RATE_STEP = 1.16;
export const SUMMIT_BOSS_RESONANCE_STEP = 1.25;
export const SUMMIT_EVO_MASTERY_PER_UNIQUE = 1.07;
export const SUMMIT_ELITE_SLOT_POWER_GAIN = 1;
export const SUMMIT_BOSS_SLOT_POWER_GAIN = 3;

const withRng = <T>(run: SpireRun, fn: (rng: Rng) => { run: SpireRun; out?: T }): SpireRun => {
  const rng = createRng(run.rngState);
  const res = fn(rng);
  return { ...res.run, rngState: rng.state };
};

const ENGINE_ROLES: ReadonlySet<string> = new Set(['damage', 'tricks', 'gambles', 'chains']);

const recordSeenEnemy = (seenEnemies: readonly string[] | undefined, name?: string | null): string[] => {
  const list = seenEnemies ? [...seenEnemies] : [];
  if (name && !list.includes(name)) list.push(name);
  return list;
};

/**
 * Brotato-inspired invisible shop/draft weighting constants (adapted from Brotato's
 * `item_service.gd` weapon & wanted-tag pool rules):
 *  - Held weapon upgrades (Brotato's 20% Same Weapon pool) are handled via `upgradeSlots`,
 *    shuffled evenly across all upgradeable weapons currently on the belt.
 *  - For every new (unheld) weapon slot:
 *    - `15%` base chance (+15% on Floor 1 tapering −3% per floor down to 0% by Floor 6+,
 *      matching Brotato's Waves 1–5 early-build ramp) to draw from unheld weapons related
 *      to your current belt (weighted by shared Synergy Graph attributes + matching role).
 *    - `5%` flat chance (Brotato's Character `wanted_tags` rule) to draw from unheld
 *      weapons matching your fighter's built-in synergy affinity.
 *    - Remaining `65%` (Floor 1) → `80%` (Floor 6+) draws uniformly from ALL unheld Summit
 *      weapons so every climb stays mostly even, surprising, and open across all 62 weapons.
 */
export const BROTATO_RELATED_BASE_CHANCE = 0.15;
export const BROTATO_EARLY_FLOOR_BONUS_MAX = 0.15;
export const BROTATO_EARLY_FLOOR_DECAY = 0.03;
export const BROTATO_FIGHTER_TAG_CHANCE = 0.05;
export const DAILY_FAVORED_ROLE_CHANCE = 0.25;

/**
 * Brotato-style belt-related sub-pool chance for a given climb floor:
 *  - Floor 1: 30% (`15% + 15%`)
 *  - Floor 2: 27% (`15% + 12%`)
 *  - Floor 3: 24% (`15% + 9%`)
 *  - Floor 4: 21% (`15% + 6%`)
 *  - Floor 5: 18% (`15% + 3%`)
 *  - Floor 6+: 15% baseline
 */
export const brotatoRelatedPoolChance = (floor: number): number => {
  const effectiveFloor = Math.max(1, Math.floor(floor));
  const earlyBonus = Math.max(
    0,
    BROTATO_EARLY_FLOOR_BONUS_MAX - (effectiveFloor - 1) * BROTATO_EARLY_FLOOR_DECAY
  );
  return Math.round((BROTATO_RELATED_BASE_CHANCE + earlyBonus) * 1000) / 1000;
};

const pickWeighted = <T>(entries: readonly { item: T; weight: number }[], rng: Rng): T => {
  let total = 0;
  for (const e of entries) total += e.weight;
  let cursor = rng.next() * total;
  for (const e of entries) {
    cursor -= e.weight;
    if (cursor <= 0) return e.item;
  }
  return entries[entries.length - 1].item;
};

/**
 * Roll `count` weapon offers for drafts, shops, vaults & events under the 6-weapon belt cap:
 *  - Below 6 weapons: new weapons lead (mostly uniform across all 62 Summit weapons with
 *    invisible Brotato-style subtle synergy & fighter-tag weighting) while offering a +1 Level
 *    upgrade slot often enough (especially at 3–5 weapons) to create tall-vs-wide tension.
 *  - At 6/6 (belt full): prioritize held-weapon +1 Level upgrades (2 in 3-slot drafts,
 *    2–3 in 4-slot shops, 75% in 1-slot vaults) alongside 1–2 swap/pivot candidates.
 *    If all 6 held weapons are already Lv 5, fill cleanly with fresh swap candidates.
 */
export const rollSynergyWeapons = (
  run: Pick<SpireRun, 'weapons' | 'weaponLevels' | 'act'> & {
    fighter?: CharacterName;
    floor?: number;
    dailyMutatorId?: SummitDailyMutatorId;
  },
  rng: Rng,
  count: number,
  minLevel = 1,
  opts?: { allowUpgrade?: boolean; excludeIds?: ReadonlySet<string> }
): { weaponId: string; level: number }[] => {
  if (count <= 0) return [];
  const excluded = opts?.excludeIds;
  const unheld = SPIRE_WEAPON_POOL.filter(
    id => !run.weapons.includes(id) && !excluded?.has(id)
  );
  const upgradeable = run.weapons.filter(
    id => (run.weaponLevels[id] ?? 1) < MAX_WEAPON_LEVEL && !excluded?.has(id)
  );
  const beltFull = run.weapons.length >= MAX_SUMMIT_WEAPONS;
  const canOfferUpgrade = (opts?.allowUpgrade ?? true) && upgradeable.length > 0;

  let upgradeSlots = 0;
  if (canOfferUpgrade) {
    if (beltFull) {
      if (count === 1) {
        upgradeSlots = rng.next() < 0.75 ? 1 : 0;
      } else if (count === 2) {
        upgradeSlots = 1;
      } else if (count === 3) {
        upgradeSlots = Math.min(2, upgradeable.length);
      } else {
        const desired = upgradeable.length >= 3 && rng.next() < 0.5 ? 3 : 2;
        upgradeSlots = Math.min(upgradeable.length, count - 1, desired);
      }
    } else if (count >= 3) {
      const upgradeChance = run.weapons.length >= 5 ? 0.9 : run.weapons.length >= 3 ? 0.7 : 0.45;
      if (rng.next() < upgradeChance) {
        upgradeSlots = 1;
      }
    }
  }
  const newCount = Math.min(unheld.length, count - upgradeSlots);

  const effectiveFloor = run.floor !== undefined ? Math.max(1, run.floor) : run.act <= 1 ? 1 : 6;
  const relatedChanceBase = brotatoRelatedPoolChance(effectiveFloor);
  const wantedTags = run.fighter ? new Set(FIGHTER_WANTED_TAGS[run.fighter] ?? []) : null;
  const favoredRole = run.dailyMutatorId
    ? dailyMutatorModifiers(run.dailyMutatorId).favoredRole
    : undefined;

  const chosen: string[] = [];
  for (let slot = 0; slot < newCount; slot++) {
    const avail = unheld.filter(id => !chosen.includes(id));
    if (avail.length === 0) break;

    const mutatorAvail = favoredRole ? avail.filter(id => weaponRole(id) === favoredRole) : [];
    // Weight the subtle related sub-pool by total synergy/role connections across held belt weapons
    // so leaning into an archetype organically concentrates its related odds (like Brotato's weapon classes).
    const relatedWeighted: { item: string; weight: number }[] = [];
    for (const id of avail) {
      let weight = 0;
      const candRole = weaponRole(id);
      for (const heldId of run.weapons) {
        weight += beltSynergyOverlap(id, [heldId]).length;
        if (weaponRole(heldId) === candRole) weight += 1;
      }
      if (weight > 0) relatedWeighted.push({ item: id, weight });
    }
    const fighterAvail = wantedTags
      ? avail.filter(id => weaponSynergyAttrs(id).some(attr => wantedTags.has(attr)))
      : [];

    const mutatorChance = mutatorAvail.length > 0 ? DAILY_FAVORED_ROLE_CHANCE : 0;
    const relatedChance = relatedWeighted.length > 0 ? relatedChanceBase : 0;
    const fighterChance = fighterAvail.length > 0 ? BROTATO_FIGHTER_TAG_CHANCE : 0;

    const roll = rng.next();
    let pick: string;
    if (roll < mutatorChance) {
      pick = rng.pick(mutatorAvail);
    } else if (roll < mutatorChance + relatedChance) {
      pick = pickWeighted(relatedWeighted, rng);
    } else if (roll < mutatorChance + relatedChance + fighterChance) {
      pick = rng.pick(fighterAvail);
    } else {
      pick = rng.pick(avail);
    }
    chosen.push(pick);
  }

  const actFloor = run.act >= 3 ? 3 : run.act === 2 ? 2 : 1;
  const newOffers = chosen.map(weaponId => {
    const bonusLv = run.act === 1 && rng.next() < 0.3 ? 1 : run.act >= 2 && rng.next() < 0.35 ? 1 : 0;
    const level = Math.min(MAX_WEAPON_LEVEL, Math.max(minLevel, actFloor + bonusLv));
    return { weaponId, level };
  });

  // +1 Level upgrades for existing held weapons — split evenly across distinct upgradeable belt weapons (Brotato's Same Weapon rule)
  const upgradeOffers: { weaponId: string; level: number }[] = [];
  const upgradeTarget = Math.min(upgradeable.length, count - newOffers.length);
  if (upgradeSlots > 0 && upgradeTarget > 0) {
    const orderedUp = rng.shuffle(upgradeable);
    for (const upId of orderedUp) {
      if (upgradeOffers.length >= upgradeTarget) break;
      const nextLv = Math.min(MAX_WEAPON_LEVEL, Math.max((run.weaponLevels[upId] ?? 1) + 1, minLevel));
      upgradeOffers.push({ weaponId: upId, level: nextLv });
    }
  }

  // At 6/6 lead with upgrades followed by swap candidates; below 6 lead with new weapons
  return beltFull ? [...upgradeOffers, ...newOffers] : [...newOffers, ...upgradeOffers];
};

/** Append weapon offer/pick/buy/reroll telemetry accumulated between fights onto `SpireRun.pendingChoices`. */
const appendPendingChoices = (
  prev: SpireTelemetryChoices | undefined,
  delta: Partial<{
    offered: readonly string[];
    picked: readonly string[];
    bought: readonly string[];
    rerolls: number;
  }>
): SpireTelemetryChoices | undefined => {
  const offered = delta.offered?.length ? [...(prev?.offered ?? []), ...delta.offered] : [...(prev?.offered ?? [])];
  const picked = delta.picked?.length ? [...(prev?.picked ?? []), ...delta.picked] : [...(prev?.picked ?? [])];
  const bought = delta.bought?.length ? [...(prev?.bought ?? []), ...delta.bought] : [...(prev?.bought ?? [])];
  const rerolls = (prev?.rerolls ?? 0) + (delta.rerolls ?? 0);
  if (offered.length === 0 && picked.length === 0 && bought.length === 0 && rerolls === 0) {
    return undefined;
  }
  return { offered, picked, bought, rerolls };
};

/**
 * Add a weapon (capped strictly at `MAX_SUMMIT_WEAPONS = 6`), or level it up by
 * at least +1 (or to `level` if higher) when already held.
 * If NOT held and the belt is already at 6/6, returns `run` unchanged.
 */
export const grantSpireWeapon = (run: SpireRun, weaponId: string, level = 1): SpireRun => {
  const existing = run.weaponLevels[weaponId];
  if (existing !== undefined) {
    const nextLv = Math.min(MAX_WEAPON_LEVEL, Math.max(existing + 1, level));
    return {
      ...run,
      weaponLevels: {
        ...run.weaponLevels,
        [weaponId]: nextLv,
      },
    };
  }
  if (run.weapons.length >= MAX_SUMMIT_WEAPONS) return run;
  const equippedEvolutions = { ...(run.equippedEvolutions ?? {}) };
  if (run.unlockedEvolutions === undefined) {
    const defEvo = defaultEvolutionForWeapon(weaponId);
    if (defEvo && !equippedEvolutions[weaponId]) equippedEvolutions[weaponId] = defEvo.id;
  } else {
    const firstUnlocked = evolutionsForWeapon(weaponId).find(e =>
      run.unlockedEvolutions!.includes(e.id)
    );
    if (firstUnlocked && !equippedEvolutions[weaponId]) {
      equippedEvolutions[weaponId] = firstUnlocked.id;
    }
  }
  return {
    ...run,
    weapons: [...run.weapons, weaponId],
    weaponLevels: { ...run.weaponLevels, [weaponId]: Math.min(MAX_WEAPON_LEVEL, Math.max(1, level)) },
    equippedEvolutions,
  };
};

/**
 * Replace a held weapon in place (preserving its exact belt slot index for Understudy!)
 * with a new unheld weapon at `clamp(level, 1, MAX_WEAPON_LEVEL)`.
 * Guards against invalid `dropWeaponId` or an already-held `newWeaponId`.
 */
export const replaceSpireWeapon = (
  run: SpireRun,
  dropWeaponId: string,
  newWeaponId: string,
  level = 1
): SpireRun => {
  const dropIdx = run.weapons.indexOf(dropWeaponId);
  if (dropIdx < 0) return run;
  if (dropWeaponId === newWeaponId) return run;
  if (run.weaponLevels[newWeaponId] !== undefined || run.weapons.includes(newWeaponId)) return run;
  const clampedLv = Math.min(MAX_WEAPON_LEVEL, Math.max(1, level));
  const weapons = [...run.weapons];
  weapons[dropIdx] = newWeaponId;
  const weaponLevels = { ...run.weaponLevels };
  delete weaponLevels[dropWeaponId];
  weaponLevels[newWeaponId] = clampedLv;
  const weaponStarforge = { ...(run.weaponStarforge ?? {}) };
  delete weaponStarforge[dropWeaponId];
  const equippedEvolutions = { ...(run.equippedEvolutions ?? {}) };
  delete equippedEvolutions[dropWeaponId];
  const weaponSwaps = run.weaponSwaps ? { ...run.weaponSwaps } : undefined;
  if (weaponSwaps) delete weaponSwaps[dropWeaponId];
  if (run.unlockedEvolutions === undefined) {
    const defEvo = defaultEvolutionForWeapon(newWeaponId);
    if (defEvo && !equippedEvolutions[newWeaponId]) equippedEvolutions[newWeaponId] = defEvo.id;
  } else {
    const firstUnlocked = evolutionsForWeapon(newWeaponId).find(e =>
      run.unlockedEvolutions!.includes(e.id)
    );
    if (firstUnlocked && !equippedEvolutions[newWeaponId]) {
      equippedEvolutions[newWeaponId] = firstUnlocked.id;
    }
  }
  return {
    ...run,
    weapons,
    weaponLevels,
    weaponStarforge,
    equippedEvolutions,
    ...(weaponSwaps ? { weaponSwaps } : {}),
  };
};

/** Switch which unlocked evolution is equipped on a held Summit weapon. */
export const equipSpireWeaponEvolution = (
  run: SpireRun,
  weaponId: string,
  evoId: string
): SpireRun => {
  if (!run.weapons.includes(weaponId)) return run;
  const def = getWeaponEvolution(evoId);
  if (!def || def.weaponId !== weaponId) return run;
  if (run.unlockedEvolutions !== undefined && !run.unlockedEvolutions.includes(evoId)) {
    return run;
  }
  return {
    ...run,
    equippedEvolutions: {
      ...(run.equippedEvolutions ?? {}),
      [weaponId]: evoId,
    },
  };
};

/**
 * Roll up to `count` unowned Weapon Evolution IDs across currently held belt weapons
 * (used for Elite victory drafts where players pick 1 of 3 evolutions).
 */
export const rollEvolutionOptions = (
  run: Pick<SpireRun, 'weapons' | 'unlockedEvolutions'>,
  rng: Rng,
  count = 3,
  excludeIds?: ReadonlySet<string>
): string[] => {
  if (count <= 0 || run.weapons.length === 0) return [];
  const owned = new Set(run.unlockedEvolutions ?? []);
  const shuffledWeapons = rng.shuffle([...run.weapons]);

  const picks: string[] = [];
  const pickedSet = new Set<string>();
  const leftover: string[] = [];

  // Pass 1: give priority to held weapons with zero unlocked evolutions (max 1 per weapon first)
  for (const wid of shuffledWeapons) {
    const evos = evolutionsForWeapon(wid);
    const hasAnyOwned = evos.some(e => owned.has(e.id));
    const unownedIds = rng.shuffle(
      evos.filter(e => !owned.has(e.id) && !excludeIds?.has(e.id)).map(e => e.id)
    );
    if (unownedIds.length === 0) continue;
    if (!hasAnyOwned && picks.length < count) {
      picks.push(unownedIds[0]);
      pickedSet.add(unownedIds[0]);
      leftover.push(...unownedIds.slice(1));
    } else {
      leftover.push(...unownedIds);
    }
  }

  // Pass 2: fill remaining slots from any other unowned evolutions across held weapons
  for (const eid of rng.shuffle(leftover)) {
    if (picks.length >= count) break;
    if (pickedSet.has(eid)) continue;
    picks.push(eid);
    pickedSet.add(eid);
  }

  return picks;
};

/**
 * Shared acquisition helper enforcing the 6-weapon belt cap:
 * - Held weapon → upgrades immediately (no swap needed).
 * - New weapon with room (`< 6`) → adds directly.
 * - New weapon at full belt (`>= 6`) → requires a valid held `replaceWeaponId`; returns `null` otherwise.
 */
const acquireSpireWeapon = (
  run: SpireRun,
  weaponId: string,
  level: number,
  replaceWeaponId?: string
): SpireRun | null => {
  if (run.weaponLevels[weaponId] !== undefined) {
    return grantSpireWeapon(run, weaponId, level);
  }
  if (run.weapons.length < MAX_SUMMIT_WEAPONS) {
    return grantSpireWeapon(run, weaponId, level);
  }
  if (!replaceWeaponId || !run.weapons.includes(replaceWeaponId)) {
    return null;
  }
  return replaceSpireWeapon(run, replaceWeaponId, weaponId, level);
};

export const upgradeSpireWeapon = (run: SpireRun, weaponId: string, delta = 1): SpireRun => {
  const cur = run.weaponLevels[weaponId];
  if (cur === undefined) return run;
  return {
    ...run,
    weaponLevels: {
      ...run.weaponLevels,
      [weaponId]: Math.min(MAX_WEAPON_LEVEL, cur + delta),
    },
  };
};

/** Grant uncapped Starforge Mastery stacks past Lv 5 (`×1.25^stacks` scaling rate on that weapon). */
export const starforgeSpireWeapon = (run: SpireRun, weaponId: string, delta = 1): SpireRun => {
  if (!run.weapons.includes(weaponId) || delta <= 0) return run;
  if ((run.weaponLevels[weaponId] ?? 0) < MAX_WEAPON_LEVEL) return run;
  const prev = run.weaponStarforge?.[weaponId] ?? 0;
  return {
    ...run,
    weaponStarforge: {
      ...(run.weaponStarforge ?? {}),
      [weaponId]: prev + delta,
    },
  };
};

/** Reorder a weapon on the Summit belt (critical for positioning Understudy next to its target!). */
export const reorderSpireWeapon = (run: SpireRun, fromIndex: number, toIndex: number): SpireRun => {
  if (
    fromIndex < 0 ||
    fromIndex >= run.weapons.length ||
    toIndex < 0 ||
    toIndex >= run.weapons.length ||
    fromIndex === toIndex
  ) {
    return run;
  }
  const weapons = [...run.weapons];
  const [moved] = weapons.splice(fromIndex, 1);
  weapons.splice(toIndex, 0, moved);
  return { ...run, weapons };
};

/** 50% of base Summit shop value refunded when selling a held weapon. */
export const spireWeaponSellValue = (weaponId: string, level = 1): number => {
  const w = getArmoryWeapon(weaponId);
  const lv = Math.max(1, Math.min(MAX_WEAPON_LEVEL, level));
  const shopBase = Math.max(40, Math.round((w?.price ?? 25) * 2.1 + (lv - 1) * 22));
  return Math.max(15, Math.round(shopBase * 0.5));
};

/** Count currently locked unsold wares across all shelves of a Summit Shop. */
export const countShopLocks = (shop: SpireShopState): number =>
  shop.weapons.filter(w => w.locked && !w.sold).length +
  shop.upgrades.filter(u => u.locked && !u.sold).length;

const extractLockedShop = (shop: SpireShopState): SpireLockedShopItems | undefined => {
  const weapons = shop.weapons.filter(w => w.locked && !w.sold).map(w => ({ ...w, locked: true }));
  const upgrades = shop.upgrades.filter(u => u.locked && !u.sold).map(u => ({ ...u, locked: true }));
  if (weapons.length + upgrades.length === 0) return undefined;
  return { weapons, upgrades };
};

/** Canonical Adventure `UPGRADES` offered in the Summit Merchant's Tent (slot-cap upgrades omitted since Summit uses a fixed 6-weapon belt). */
export const SPIRE_SHOP_UPGRADE_IDS: readonly SpireShopUpgradeKind[] = [
  'heavy_hitter',
  'tough_hide',
  'lucky_purse',
  'hourglass',
  'sharp_eyes',
  'evolution_lab',
];

/** Maximum tier supported by a canonical Adventure Workshop upgrade in Starfall Summit. */
export const maxSpireUpgradeTier = (id: SpireShopUpgradeKind): number =>
  getUpgrade(id).costs.length;

/** True when a run has already reached or exceeded the maximum tier for a shop upgrade. */
export const isSpireUpgradeMaxed = (
  run: Pick<SpireRun, 'upgrades'>,
  id: SpireShopUpgradeKind
): boolean => (run.upgrades?.[id] ?? 0) >= maxSpireUpgradeTier(id);

const bumpUpgrade = (run: SpireRun, id: SpireShopUpgradeKind, delta = 1): SpireRun => ({
  ...run,
  upgrades: { ...(run.upgrades ?? {}), [id]: (run.upgrades?.[id] ?? 0) + delta },
});

const shopPriceScaleOf = (run: SpireRun): number =>
  ascensionModifiers(run.ascension).shopPriceScale *
  dailyMutatorModifiers(run.dailyMutatorId).shopPriceScale *
  (1 + (run.act - 1) * 0.12);

export const standaloneWeaponShopPrice = (
  weaponId: string,
  level: number,
  priceScale: number,
  onSale = false
): number => {
  const w = getArmoryWeapon(weaponId);
  const lv = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.round(level)));
  const sellFloor = spireWeaponSellValue(weaponId, lv) + 5;
  const base = Math.max(40, sellFloor, Math.round(((w?.price ?? 25) * 2.1 + (lv - 1) * 22) * priceScale));
  return onSale ? Math.max(25, sellFloor, Math.round(base * 0.55)) : base;
};

export const buildShopState = (
  run: SpireRun,
  rng: Rng,
  rerolls = 0,
  carryLocked?: SpireLockedShopItems
): SpireShopState => {
  const asc = ascensionModifiers(run.ascension);
  const priceScale = shopPriceScaleOf(run);

  // Carry forward locked unsold offers (capped at MAX_SHOP_LOCKS total)
  let lockBudget = MAX_SHOP_LOCKS;
  const keptWeapons: SpireShopWeaponOffer[] = [];
  for (const lw of carryLocked?.weapons ?? []) {
    if (
      lockBudget <= 0 ||
      lw.sold ||
      keptWeapons.some(w => w.weaponId === lw.weaponId)
    ) {
      continue;
    }
    const heldLv = run.weaponLevels[lw.weaponId];
    if (heldLv !== undefined && heldLv >= MAX_WEAPON_LEVEL) continue;
    const isStaleUpgrade =
      heldLv === undefined &&
      lw.level > 1 &&
      (lw.isUpgradeOffer === true ||
        (lw.isUpgradeOffer === undefined &&
          lw.price < standaloneWeaponShopPrice(lw.weaponId, lw.level, priceScale, lw.onSale)));
    if (isStaleUpgrade) {
      // Weapon is no longer held (e.g. locked an upgrade offer, then sold the weapon):
      // reset to a standalone Lv 1 offer so it cannot grant a cheap high-level rebuy.
      keptWeapons.push({
        ...lw,
        level: 1,
        price: standaloneWeaponShopPrice(lw.weaponId, 1, priceScale, lw.onSale),
        sold: false,
        locked: true,
        isUpgradeOffer: false,
      });
    } else {
      const level = heldLv !== undefined ? Math.min(MAX_WEAPON_LEVEL, Math.max(lw.level, heldLv + 1)) : lw.level;
      keptWeapons.push({ ...lw, level, sold: false, locked: true });
    }
    lockBudget -= 1;
  }

  const keptUpgrades: SpireShopUpgradeOffer[] = [];
  for (const lu of carryLocked?.upgrades ?? []) {
    if (
      lockBudget <= 0 ||
      lu.sold ||
      isSpireUpgradeMaxed(run, lu.upgradeId) ||
      keptUpgrades.some(u => u.upgradeId === lu.upgradeId)
    ) {
      continue;
    }
    keptUpgrades.push({ ...lu, sold: false, locked: true });
    lockBudget -= 1;
  }

  const keptWeaponIds = new Set(keptWeapons.map(w => w.weaponId));
  const freshOffers = rollSynergyWeapons(run, rng, Math.max(0, 4 - keptWeapons.length), 1, {
    allowUpgrade: true,
    excludeIds: keptWeaponIds,
  });
  const saleIdx = freshOffers.length > 0 ? Math.floor(rng.next() * freshOffers.length) : -1;

  const freshWeapons: SpireShopWeaponOffer[] = freshOffers.map((o, i) => {
    const isUpgrade = run.weaponLevels[o.weaponId] !== undefined;
    const onSale = i === saleIdx;
    const upgradeBase = Math.round(52 * priceScale);
    const price = isUpgrade
      ? onSale
        ? Math.max(25, Math.round(upgradeBase * 0.55))
        : upgradeBase
      : standaloneWeaponShopPrice(o.weaponId, o.level, priceScale, onSale);
    return {
      weaponId: o.weaponId,
      level: o.level,
      price,
      onSale,
      sold: false,
      locked: false,
      isUpgradeOffer: isUpgrade,
    };
  });
  const weapons = [...keptWeapons, ...freshWeapons];

  const keptUpgradeIds = new Set(keptUpgrades.map(u => u.upgradeId));
  const freshUpgrades: SpireShopUpgradeOffer[] = rng
    .shuffle(
      SPIRE_SHOP_UPGRADE_IDS.filter(
        id =>
          !keptUpgradeIds.has(id) &&
          !isSpireUpgradeMaxed(run, id)
      )
    )
    .slice(0, Math.max(0, 2 - keptUpgrades.length))
    .map(upgradeId => {
      const def = getUpgrade(upgradeId);
      const basePrice = Math.round(48 + (def.costs[0] ?? 200) * 0.065);
      return {
        upgradeId,
        price: Math.round(basePrice * priceScale),
        sold: false,
        locked: false,
      };
    });
  const upgrades = [...keptUpgrades, ...freshUpgrades];

  return {
    weapons,
    upgrades,
    healCost: Math.round(45 * priceScale),
    healAmount: Math.max(2, Math.ceil(run.maxHearts * 0.4)),
    healed: false,
    forgeCost: Math.round(55 * priceScale),
    forged: false,
    rerollCost: Math.round((25 + rerolls * 15) * asc.shopPriceScale),
    rerolls,
  };
};

// ─── Start Run ──────────────────────────────────────────────────────────────

export interface CreateSpireRunOptions {
  daily?: { dateKey: string; mutatorId: SummitDailyMutatorId };
}

export const createSpireRun = (
  fighter: CharacterName,
  ascension: number,
  seed: number,
  options?: CreateSpireRunOptions
): SpireRun => {
  const kit = STARTER_KITS[fighter];
  const asc = ascensionModifiers(ascension);
  const dailyMutatorId = options?.daily?.mutatorId;
  const dailyMod = dailyMutatorModifiers(dailyMutatorId);
  const rng = createRng((seed ^ 0x51a2fa11) >>> 0);
  const maxHearts = Math.max(3, kit.maxHearts + asc.maxHeartsDelta + dailyMod.maxHeartsDelta);
  const coins = Math.max(20, kit.startingCoins + asc.startingCoinsDelta + dailyMod.startingCoinsDelta);
  const map = generateActMap(1, seed, ascension, [], [], dailyMutatorId);

  const upgrades: Record<string, number> = {
    evolution_lab: Math.min(maxSpireUpgradeTier('evolution_lab'), 1 + dailyMod.evolutionLabBonus), // Starfall Summit starts with Evolution Lab active (accelerates Evolution Overcharge)
    ...(dailyMod.heavyHitterBonus > 0 ? { heavy_hitter: dailyMod.heavyHitterBonus } : {}),
  };

  return {
    version: 1,
    id: options?.daily ? `spire-daily-${options.daily.dateKey}-${seed}` : `spire-${seed}-${ascension}`,
    seed,
    rngState: rng.state,
    fighter,
    ascension,
    act: 1,
    endless: false,
    floor: 0,
    phase: 'map',
    hearts: maxHearts,
    maxHearts,
    coins,
    startingHints: kit.startingHints + dailyMod.startingHintsDelta,
    upgrades,
    extraEvolutionDurationMs: 0,
    extraEvolutionChargeBonus: dailyMod.extraEvolutionChargeBonus,
    weapons: [kit.starterWeapon],
    weaponLevels: { [kit.starterWeapon]: 2 },
    weaponStarforge: {},
    equippedEvolutions: {},
    unlockedEvolutions: [],
    weaponSwaps: {},
    savedBlueprintId: null,
    summitScalingRateMult: 1,
    summitResonanceMult: 1,
    summitSlotPower: 0,
    awakenedEvoIds: [],
    map,
    currentNodeId: null,
    activeEncounter: null,
    seenEvents: [],
    seenEnemies: [],
    seenSpecificCounter: false,
    ...(options?.daily
      ? {
          isDaily: true,
          dailyDate: options.daily.dateKey,
          dailyMutatorId: options.daily.mutatorId,
        }
      : {}),
    reward: null,
    shop: null,
    campfire: null,
    event: null,
    treasure: null,
    stats: {
      floorsCleared: 0,
      skirmishesWon: 0,
      elitesWon: 0,
      bossesWon: 0,
      totalDamage: 0,
      biggestHit: 0,
      peakDpm: 0,
      totalSets: 0,
      parries: 0,
      perfectParries: 0,
      evolutionsForged: 0,
      forgedRecipeIds: [],
      coinsSpent: 0,
      eventsResolved: 0,
    },
  };
};

/** Create a deterministic Daily Starfall Summit climb for the given UTC `YYYY-MM-DD` date. */
export const createDailySpireRun = (dateKey?: string | null): SpireRun => {
  const cfg = getDailySummitConfig(dateKey);
  return createSpireRun(cfg.fighter, cfg.ascension, cfg.seed, {
    daily: { dateKey: cfg.dateKey, mutatorId: cfg.mutator.id },
  });
};

// ─── Node Selection ─────────────────────────────────────────────────────────

export const selectSpireNode = (run: SpireRun, nodeId: string): SpireRun => {
  if (run.phase !== 'map') return run;
  const reachable = reachableNodeIds(run.map, run.currentNodeId);
  if (!reachable.includes(nodeId)) return run;
  const node = run.map.nodes.find(n => n.id === nodeId);
  if (!node) return run;

  const updatedMap = {
    ...run.map,
    nodes: run.map.nodes.map(n => (n.id === nodeId ? { ...n, visited: true } : n)),
  };
  const base: SpireRun = {
    ...run,
    map: updatedMap,
    currentNodeId: nodeId,
    floor: run.floor + 1,
    reward: null,
    shop: null,
    campfire: null,
    event: null,
    treasure: null,
  };

  if (node.kind === 'skirmish' || node.kind === 'elite' || node.kind === 'boss') {
    const enc = node.encounter ?? null;
    if (!enc) {
      return {
        ...base,
        prevNodeId: run.currentNodeId,
        phase: 'preview',
        activeEncounter: null,
      };
    }
    // Reuse locked node challenges if already rolled (prevents rerolling via exit/reconnect!)
    const existingLocked = base.lockedNodeChallenges?.[nodeId] ?? enc.challenges;
    const nodeRng = createRng((base.seed ^ (base.act * 0x9e3779b1) ^ hashNodeKey(nodeId)) >>> 0);
    const challenges = existingLocked ?? generateSpireChallenges(base, enc, nodeRng);
    const lockedNodeChallenges = {
      ...(base.lockedNodeChallenges ?? {}),
      [nodeId]: challenges,
    };
    return {
      ...base,
      prevNodeId: run.currentNodeId,
      phase: 'preview',
      lockedNodeChallenges,
      activeEncounter: { ...enc, challenges },
    };
  }

  if (node.kind === 'shop') {
    return withRng(base, rng => {
      const shop = buildShopState(base, rng, 0, base.lockedShop);
      const offered = shop.weapons.filter(w => !w.sold).map(w => w.weaponId);
      return {
        run: {
          ...base,
          lockedShop: undefined,
          phase: 'shop',
          shop,
          pendingChoices: appendPendingChoices(base.pendingChoices, { offered }),
        },
      };
    });
  }

  if (node.kind === 'campfire') {
    const campfire: SpireCampfireState = {
      healAmount: Math.max(2, Math.ceil(base.maxHearts * 0.5)),
      resolved: false,
    };
    return { ...base, phase: 'campfire', campfire };
  }

  if (node.kind === 'treasure') {
    return withRng(base, rng => {
      const offer = rollSynergyWeapons(base, rng, 1, 2)[0] ?? { weaponId: SPIRE_WEAPON_POOL[0], level: 2 };
      const treasure: SpireTreasureState = {
        coins: vaultBaseCoins(base.act),
        weaponOffer: offer,
        claimed: false,
      };
      return {
        run: {
          ...base,
          phase: 'treasure',
          treasure,
          pendingChoices: appendPendingChoices(base.pendingChoices, { offered: [offer.weaponId] }),
        },
      };
    });
  }

  // Mystery Event — runtime safety guard swaps to an unseen event if this event was already visited
  return withRng(base, rng => {
    let eventId = node.eventId ?? 'starfall_shrine';
    if (base.seenEvents.includes(eventId)) {
      const unseen = SPIRE_EVENTS.map(e => e.id).filter(id => !base.seenEvents.includes(id));
      if (unseen.length > 0) {
        eventId = rng.pick(unseen);
      }
    }
    const seenEvents = base.seenEvents.includes(eventId) ? base.seenEvents : [...base.seenEvents, eventId];
    return {
      run: {
        ...base,
        seenEvents,
        phase: 'event',
        event: { eventId, resolved: false },
      },
    };
  });
};

export const startSpireEncounter = (run: SpireRun): SpireRun => {
  if (run.phase !== 'preview' || !run.activeEncounter) return run;
  const hasSpecificCounter = run.activeEncounter.parry.counter.kind !== 'any';
  const rolledKinds = (run.activeEncounter.challenges ?? []).map(c => c.challenge.kind);
  return {
    ...run,
    prevNodeId: undefined,
    phase: 'fight',
    seenEnemies: recordSeenEnemy(run.seenEnemies, run.activeEncounter.name),
    ...(rolledKinds.length > 0 ? { lastChallengeKinds: rolledKinds } : {}),
    seenSpecificCounter: run.seenSpecificCounter || hasSpecificCounter,
  };
};

export const cancelSpirePreview = (run: SpireRun): SpireRun => {
  if (run.phase !== 'preview') return run;
  if (run.prevNodeId !== undefined) {
    const currentId = run.currentNodeId;
    return {
      ...run,
      phase: 'map',
      activeEncounter: null,
      currentNodeId: run.prevNodeId,
      prevNodeId: undefined,
      floor: Math.max(0, run.floor - 1),
      map: currentId
        ? {
            ...run.map,
            nodes: run.map.nodes.map(n => (n.id === currentId ? { ...n, visited: false } : n)),
          }
        : run.map,
    };
  }
  // Committed encounters (post-retreat or event ambushes) cannot be backed out of to the map;
  // doing so would skip a visited combat/Boss node without winning it.
  if ((run.retreats ?? 0) > 0 || run.activeEncounter?.id?.startsWith('ambush')) {
    return run;
  }
  return { ...run, phase: 'map', activeEncounter: null };
};

/**
 * Abandoning a live Summit battle is NEVER a free same-seed reset:
 *  - If at 1 ♥, retreating forfeits the run cleanly (`phase: 'defeat'`).
 *  - Otherwise it costs 1 ♥ and increments `retreats` (reshuffling the board seed)
 *    before returning to the pre-battle briefing.
 */
export const retreatSpireBattle = (run: SpireRun, foeName?: string): SpireRun => {
  if (run.phase !== 'fight') return run;
  if (run.hearts <= 1) {
    return {
      ...run,
      hearts: 0,
      phase: 'defeat',
      prevNodeId: undefined,
      pendingChoices: undefined,
      defeatedBy: foeName ?? run.activeEncounter?.name ?? 'Retreated',
    };
  }
  return {
    ...run,
    hearts: run.hearts - 1,
    retreats: (run.retreats ?? 0) + 1,
    prevNodeId: undefined,
    pendingChoices: undefined,
    phase: 'preview',
  };
};

// ─── Battle Completion ──────────────────────────────────────────────────────

/**
 * Resolve a finished Summit combat (`AdventureRun` handed back `RunState`).
 * In Starfall Summit, you MUST knock out the foe (`endReason === 'defeated'`) to
 * clear the floor—running out of time OR hearts ends the run!
 */
export const completeSpireBattle = (run: SpireRun, fight: RunState): SpireRun => {
  if ((run.phase !== 'fight' && run.phase !== 'preview') || !run.activeEncounter) return run;
  const enc = run.activeEncounter;

  const won = fight.status === 'won' && fight.endReason === 'defeated';
  const seenEnemies = recordSeenEnemy(run.seenEnemies, enc.name);
  const dpm = damagePerMinute(fight);
  const mergedRecipes = [...new Set([...run.stats.forgedRecipeIds, ...fight.forgedEvolutions])];
  const { sourceDamage, floorLedger } = mergeSpireDamageLedger(
    run.stats.sourceDamage,
    run.stats.floorLedger,
    run.floor,
    fight
  );

  const timeLeftSec =
    fight.timeLeft !== null ? Math.max(0, Math.ceil(fight.timeLeft)) : undefined;
  const timerTotalSec = fight.timeCap ?? fight.level.rules.timer;

  const nextStats = {
    ...run.stats,
    floorsCleared: won
      ? enc.kind === 'boss'
        ? Math.max(run.stats.floorsCleared + 1, run.act * SUMMIT_MAP_ROWS)
        : run.stats.floorsCleared + 1
      : run.stats.floorsCleared,
    skirmishesWon: run.stats.skirmishesWon + (won && enc.kind === 'skirmish' ? 1 : 0),
    elitesWon: run.stats.elitesWon + (won && enc.kind === 'elite' ? 1 : 0),
    bossesWon: run.stats.bossesWon + (won && enc.kind === 'boss' ? 1 : 0),
    totalDamage: run.stats.totalDamage + fight.totalDamage,
    biggestHit: Math.max(run.stats.biggestHit, fight.biggestHit),
    peakDpm: Math.max(run.stats.peakDpm, dpm),
    totalSets: run.stats.totalSets + fight.matches,
    parries: run.stats.parries + fight.parriesLanded,
    perfectParries: run.stats.perfectParries + fight.perfectParriesLanded,
    evolutionsForged: run.stats.evolutionsForged + fight.evolutionsTriggered,
    forgedRecipeIds: mergedRecipes,
    sourceDamage,
    floorLedger,
    lastFightTimeLeftSec: timeLeftSec,
    lastFightTimerTotalSec: timerTotalSec,
  };

  if (!won) {
    return {
      ...run,
      hearts: 0,
      phase: 'defeat',
      seenEnemies,
      pendingChoices: undefined,
      stats: nextStats,
      defeatedBy: fight.foeName,
    };
  }

  // Carry over remaining hearts (clamped 1..maxHearts)
  let remainingHearts = Math.max(1, Math.min(run.maxHearts, fight.hearts ?? run.hearts));
  const dailyParryBonus = dailyMutatorModifiers(run.dailyMutatorId).parryBonusCoins;
  const parryBonusCoins =
    fight.parriesLanded * (4 + dailyParryBonus) + fight.perfectParriesLanded * 6;
  // Brotato/Balatro compound coin interest (+10% on unspent coins, capped per Act)
  const interestCoins = computeSummitInterest(run.coins, run.act);
  // Cap per-fight bonus coins so overkill_harvest / coin builds stay rewarding without flooding the Summit shop with 5,000+ unspendable gold
  const maxFightCoins = 75 + run.act * 25;
  const fightCoinBonus = Math.min(maxFightCoins, Math.round(fight.coins * 0.5));
  let coinsEarned = enc.coinReward + fightCoinBonus + parryBonusCoins + interestCoins;

  // Cross-floor compounding progression (rate-amplifying, agency-earned):
  const awakenedEvoIds = [...new Set([...(run.awakenedEvoIds ?? []), ...fight.forgedEvolutions])];
  const slotPowerGained =
    enc.kind === 'boss'
      ? SUMMIT_BOSS_SLOT_POWER_GAIN
      : enc.kind === 'elite'
        ? SUMMIT_ELITE_SLOT_POWER_GAIN
        : 0;
  const nextSlotPower = (run.summitSlotPower ?? 0) + slotPowerGained;
  const resonanceRateGained = enc.kind === 'boss' ? SUMMIT_BOSS_SCALING_RATE_STEP : 0;
  const nextScalingRateMult =
    enc.kind === 'boss'
      ? Math.round((run.summitScalingRateMult ?? 1) * SUMMIT_BOSS_SCALING_RATE_STEP * 1000) / 1000
      : (run.summitScalingRateMult ?? 1);
  const nextResonanceMult =
    enc.kind === 'boss'
      ? Math.round((run.summitResonanceMult ?? 1) * SUMMIT_BOSS_RESONANCE_STEP * 1000) / 1000
      : (run.summitResonanceMult ?? 1);

  // Final Summit Boss win (Act 1 non-Endless) → show final fight results + Victory ONLY (never ask for upgrades!)
  const isFinalCampaignWin = enc.kind === 'boss' && run.act === FINAL_SUMMIT_ACT && !run.endless;
  const completedKinds = (enc.challenges ?? []).map(c => c.challenge.kind);
  const nextLastChallengeKinds =
    completedKinds.length > 0 ? completedKinds : run.lastChallengeKinds;
  if (isFinalCampaignWin) {
    const reward: SpireRewardBundle = {
      nodeKind: enc.kind,
      foeName: fight.foeName,
      coinsEarned,
      ...(interestCoins > 0 ? { interestCoins } : {}),
      parryBonusCoins,
      ...(slotPowerGained > 0 ? { slotPowerGained } : {}),
      ...(resonanceRateGained > 0 ? { resonanceRateGained } : {}),
      dpm,
      biggestHit: fight.biggestHit,
      parries: fight.parriesLanded,
      perfectParries: fight.perfectParriesLanded,
      timeLeftSec,
      timerTotalSec,
      weaponOptions: [],
      weaponClaimed: true,
      weaponRerolled: false,
      weaponRerolls: 0,
      evolutionOptions: [],
      evolutionClaimed: true,
      swapOffers: [],
      swapClaimed: true,
      swapRerolls: 0,
      freeSwapReroll: false,
      challengeResults: [],
      isActBoss: true,
    };
    return {
      ...run,
      hearts: remainingHearts,
      coins: run.coins + coinsEarned,
      summitScalingRateMult: nextScalingRateMult,
      summitResonanceMult: nextResonanceMult,
      summitSlotPower: nextSlotPower,
      awakenedEvoIds,
      phase: 'reward',
      seenEnemies,
      pendingChoices: undefined,
      reward,
      stats: nextStats,
    };
  }

  const challengeResults = evaluateSpireChallenges(enc.challenges ?? [], fight);
  let challengeWeaponLvBonus = 0;
  let challengeFreeReroll = false;
  let challengeSwapForge = false;
  let completedChallengesCount = 0;
  for (const cr of challengeResults) {
    if (!cr.completed) continue;
    completedChallengesCount += 1;
    switch (cr.rewardKind) {
      case 'upgrade_weapon':
        challengeWeaponLvBonus += 1;
        break;
      case 'heal_heart': {
        const before = remainingHearts;
        remainingHearts = Math.min(run.maxHearts, remainingHearts + (cr.rewardAmount ?? 1));
        if (remainingHearts === before) coinsEarned += 25;
        break;
      }
      case 'free_reroll':
        challengeFreeReroll = true;
        break;
      case 'bonus_coins':
        coinsEarned += cr.rewardAmount ?? 45;
        break;
      case 'swap_forge':
        challengeSwapForge = true;
        break;
    }
  }
  const completedAllChallenges =
    challengeResults.length >= 2 && completedChallengesCount >= challengeResults.length;
  const freeSwapReroll =
    challengeSwapForge &&
    completedAllChallenges &&
    (enc.kind === 'elite' || enc.kind === 'boss');

  return withRng(run, rng => {
    const baseMinWeaponLv =
      enc.kind === 'boss'
        ? Math.min(4, run.act + 1)
        : enc.kind === 'elite'
          ? Math.min(3, run.act + 1)
          : 1;
    const minWeaponLv = Math.min(MAX_WEAPON_LEVEL, baseMinWeaponLv + challengeWeaponLvBonus);
    const weaponOptions = rollSynergyWeapons(run, rng, 3, minWeaponLv);
    // Evolutions are exclusively awarded from Elite victories (never regular Skirmish battles or Bosses!).
    const evolutionOptions =
      enc.kind === 'elite' ? rollEvolutionOptions(run, rng, 3) : [];
    const swapOffers = challengeSwapForge ? rollSpireSwapOffers(run, rng) : [];
    if (
      challengeSwapForge &&
      swapOffers.length === 0 &&
      weaponOptions.length === 0 &&
      evolutionOptions.length === 0
    ) {
      coinsEarned += SKIP_SWAP_COINS;
    }

    const reward: SpireRewardBundle = {
      nodeKind: enc.kind,
      foeName: fight.foeName,
      coinsEarned,
      ...(interestCoins > 0 ? { interestCoins } : {}),
      parryBonusCoins,
      ...(slotPowerGained > 0 ? { slotPowerGained } : {}),
      ...(resonanceRateGained > 0 ? { resonanceRateGained } : {}),
      dpm,
      biggestHit: fight.biggestHit,
      parries: fight.parriesLanded,
      perfectParries: fight.perfectParriesLanded,
      timeLeftSec,
      timerTotalSec,
      weaponOptions,
      weaponClaimed: weaponOptions.length === 0,
      weaponRerolled: false,
      weaponRerolls: 0,
      freeWeaponReroll: challengeFreeReroll,
      weaponMinLevel: minWeaponLv,
      evolutionOptions,
      evolutionClaimed: evolutionOptions.length === 0,
      swapOffers,
      swapClaimed: swapOffers.length === 0,
      swapRerolls: 0,
      freeSwapReroll,
      ...(challengeSwapForge ? { swapForgeUnlocked: true } : {}),
      challengeResults,
      isActBoss: enc.kind === 'boss',
    };

    return {
      run: {
        ...run,
        hearts: remainingHearts,
        coins: run.coins + coinsEarned,
        summitScalingRateMult: nextScalingRateMult,
        summitResonanceMult: nextResonanceMult,
        summitSlotPower: nextSlotPower,
        awakenedEvoIds,
        phase: 'reward',
        seenEnemies,
        ...(nextLastChallengeKinds ? { lastChallengeKinds: nextLastChallengeKinds } : {}),
        pendingChoices: appendPendingChoices(undefined, {
          offered: weaponOptions.map(o => o.weaponId),
        }),
        reward,
        stats: nextStats,
      },
    };
  });
};

// ─── Post-Battle Rewards ────────────────────────────────────────────────────

export const rewardRerollCost = (reward: SpireRewardBundle): number => {
  const rerolls = reward.weaponRerolls ?? 0;
  if (reward.freeWeaponReroll && rerolls === 0) return 0;
  return REWARD_REROLL_COST + rerolls * 15;
};

export const claimRewardWeapon = (run: SpireRun, index: number, replaceWeaponId?: string): SpireRun => {
  if (run.phase !== 'reward' || !run.reward || run.reward.weaponClaimed) return run;
  const pick = run.reward.weaponOptions[index];
  if (!pick) return run;
  const next = acquireSpireWeapon(run, pick.weaponId, pick.level, replaceWeaponId);
  if (!next) return run;
  const nextWithChoice: SpireRun = {
    ...next,
    pendingChoices: appendPendingChoices(next.pendingChoices, { picked: [pick.weaponId] }),
  };
  // Refresh evolution options AND Swap Forge offers whenever belt composition changes:
  // (a) swapping out a weapon (`replaceWeaponId`) orphaned an existing offered evolution or swap, OR
  // (b) on Elites, < 3 evolutions were available before drafting a new weapon, OR
  // (c) Swap Forge is unlocked/unclaimed and belt grew from 1 -> 2 weapons or had < 3 offers.
  const existingEvos = run.reward.evolutionOptions ?? [];
  const stillValidEvos = !run.reward.evolutionClaimed
    ? existingEvos.filter(id => {
        const def = getWeaponEvolution(id);
        return Boolean(
          def &&
            nextWithChoice.weapons.includes(def.weaponId) &&
            !(nextWithChoice.unlockedEvolutions ?? []).includes(id)
        );
      })
    : existingEvos;
  const hadOrphanedEvos = !run.reward.evolutionClaimed && stillValidEvos.length < existingEvos.length;
  const needsEvoRefresh =
    !run.reward.evolutionClaimed &&
    (hadOrphanedEvos || (run.reward.nodeKind === 'elite' && existingEvos.length < 3));

  const swapForgePending = Boolean(
    run.reward.swapForgeUnlocked || (!run.reward.swapClaimed && (run.reward.swapOffers?.length ?? 0) > 0)
  );
  const existingSwaps = run.reward.swapOffers ?? [];
  const stillValidSwaps = swapForgePending
    ? existingSwaps.filter(o => isSpireSwapOfferValid(nextWithChoice, o))
    : existingSwaps;
  const hadOrphanedSwaps = swapForgePending && stillValidSwaps.length < existingSwaps.length;
  const beltGrewToTwo = run.weapons.length < 2 && nextWithChoice.weapons.length >= 2;
  const needsSwapRefresh =
    swapForgePending && (hadOrphanedSwaps || beltGrewToTwo || stillValidSwaps.length < 3);

  if (needsEvoRefresh || needsSwapRefresh) {
    return withRng(
      { ...nextWithChoice, reward: { ...run.reward, weaponClaimed: true } },
      rng => {
        let nextReward: SpireRewardBundle = { ...run.reward!, weaponClaimed: true };
        if (needsEvoRefresh) {
          const freshPool = rollEvolutionOptions(nextWithChoice, rng, 3);
          const merged = hadOrphanedEvos
            ? [...stillValidEvos, ...freshPool.filter(id => !stillValidEvos.includes(id))].slice(0, 3)
            : freshPool;
          nextReward = {
            ...nextReward,
            evolutionOptions: merged,
            evolutionClaimed: merged.length === 0,
          };
        }
        if (needsSwapRefresh) {
          let nextSwaps = stillValidSwaps;
          if (beltGrewToTwo || existingSwaps.length === 0) {
            nextSwaps = rollSpireSwapOffers(nextWithChoice, rng);
          } else {
            const keptIds = new Set(stillValidSwaps.map(o => o.id));
            const topUp = rollSpireSwapOffers(nextWithChoice, rng, keptIds);
            nextSwaps = [...stillValidSwaps, ...topUp.filter(o => !keptIds.has(o.id))].slice(0, 3);
          }
          nextReward = {
            ...nextReward,
            swapOffers: nextSwaps,
            swapClaimed: nextSwaps.length === 0,
          };
        }
        return {
          run: {
            ...nextWithChoice,
            reward: nextReward,
          },
        };
      }
    );
  }
  return { ...nextWithChoice, reward: { ...run.reward, weaponClaimed: true } };
};

export const rerollRewardWeapons = (run: SpireRun): SpireRun => {
  if (run.phase !== 'reward' || !run.reward || run.reward.weaponClaimed) return run;
  const cost = rewardRerollCost(run.reward);
  if (run.coins < cost) return run;
  const prevRerolls = run.reward.weaponRerolls ?? 0;
  const minLevel =
    run.reward.weaponMinLevel ??
    (run.reward.isActBoss
      ? Math.min(4, run.act + 1)
      : run.reward.nodeKind === 'elite'
        ? Math.min(3, run.act + 1)
        : 1);
  return withRng(run, rng => {
    const exclude = new Set(run.reward!.weaponOptions.map(o => o.weaponId));
    let fresh = rollSynergyWeapons(run, rng, 3, minLevel, { excludeIds: exclude });
    if (fresh.length < 3) {
      const seen = new Set(fresh.map(o => o.weaponId));
      const topUp = rollSynergyWeapons(run, rng, 3 - fresh.length, minLevel, { excludeIds: seen });
      fresh = [...fresh, ...topUp];
    }
    return {
      run: {
        ...run,
        coins: run.coins - cost,
        stats: { ...run.stats, coinsSpent: run.stats.coinsSpent + cost },
        pendingChoices: appendPendingChoices(run.pendingChoices, {
          offered: fresh.map(o => o.weaponId),
          rerolls: 1,
        }),
        reward: {
          ...run.reward!,
          weaponOptions: fresh,
          weaponRerolled: true,
          weaponRerolls: prevRerolls + 1,
          freeWeaponReroll: false,
        },
      },
    };
  });
};

export const skipRewardWeapon = (run: SpireRun): SpireRun => {
  if (run.phase !== 'reward' || !run.reward || run.reward.weaponClaimed) return run;
  return {
    ...run,
    coins: run.coins + SKIP_WEAPON_COINS,
    reward: { ...run.reward, weaponClaimed: true },
  };
};

export const claimRewardEvolution = (run: SpireRun, evoId: string): SpireRun => {
  if (run.phase !== 'reward' || !run.reward || run.reward.evolutionClaimed) return run;
  if (!(run.reward.evolutionOptions ?? []).includes(evoId)) return run;
  const def = getWeaponEvolution(evoId);
  if (!def || !run.weapons.includes(def.weaponId)) return run;
  const prevUnlocked = run.unlockedEvolutions ?? [];
  const unlockedEvolutions = prevUnlocked.includes(evoId) ? prevUnlocked : [...prevUnlocked, evoId];
  const updated: SpireRun = {
    ...run,
    unlockedEvolutions,
    equippedEvolutions: {
      ...(run.equippedEvolutions ?? {}),
      [def.weaponId]: evoId,
    },
    reward: { ...run.reward, evolutionClaimed: true },
  };
  // If Swap Forge is pending with < 3 offers (e.g. belt unlocked its first Evolution), refresh offers now!
  if (updated.reward?.swapForgeUnlocked && (updated.reward.swapOffers?.length ?? 0) < 3) {
    return withRng(updated, rng => {
      const existing = updated.reward!.swapOffers ?? [];
      const keptIds = new Set(existing.map(o => o.id));
      const fresh = rollSpireSwapOffers(updated, rng, keptIds);
      const nextSwaps =
        existing.length === 0
          ? fresh
          : [...existing, ...fresh.filter(o => !keptIds.has(o.id))].slice(0, 3);
      return {
        run: {
          ...updated,
          reward: {
            ...updated.reward!,
            swapOffers: nextSwaps,
            swapClaimed: nextSwaps.length === 0,
          },
        },
      };
    });
  }
  return updated;
};

export const skipRewardEvolution = (run: SpireRun): SpireRun => {
  if (run.phase !== 'reward' || !run.reward || run.reward.evolutionClaimed) return run;
  return { ...run, reward: { ...run.reward, evolutionClaimed: true } };
};

/** True when at least 1 alternative unowned evolution exists across held belt weapons to replace current options. */
export const canRerollRewardEvolutions = (run: SpireRun): boolean => {
  if (run.phase !== 'reward' || !run.reward || run.reward.evolutionClaimed) return false;
  const current = run.reward.evolutionOptions ?? [];
  if (current.length === 0) return false;
  const owned = new Set(run.unlockedEvolutions ?? []);
  const shown = new Set(current);
  for (const wid of run.weapons) {
    for (const evo of evolutionsForWeapon(wid)) {
      if (!owned.has(evo.id) && !shown.has(evo.id)) return true;
    }
  }
  return false;
};

/** Pay 150 coins to reroll/replace Elite Evolution draft options with fresh unowned Evolutions. */
export const rerollRewardEvolutions = (run: SpireRun): SpireRun => {
  if (!canRerollRewardEvolutions(run)) return run;
  if (run.coins < EVOLUTION_REROLL_COST) return run;
  const current = run.reward!.evolutionOptions ?? [];
  return withRng(run, rng => {
    const exclude = new Set(current);
    let fresh = rollEvolutionOptions(run, rng, 3, exclude);
    if (fresh.length === 0) return { run };
    if (fresh.length < 3) {
      const seen = new Set(fresh);
      const topUp = rollEvolutionOptions(run, rng, 3 - fresh.length, seen);
      fresh = [...fresh, ...topUp];
    }
    return {
      run: {
        ...run,
        coins: run.coins - EVOLUTION_REROLL_COST,
        stats: { ...run.stats, coinsSpent: run.stats.coinsSpent + EVOLUTION_REROLL_COST },
        reward: {
          ...run.reward!,
          evolutionOptions: fresh,
          evolutionRerolls: (run.reward!.evolutionRerolls ?? 0) + 1,
        },
      },
    };
  });
};

export const swapRerollCost = (reward: SpireRewardBundle): number => {
  const rerolls = reward.swapRerolls ?? 0;
  if (reward.freeSwapReroll && rerolls === 0) return 0;
  return SWAP_REROLL_COST + rerolls * SWAP_REROLL_STEP;
};

export const claimRewardSwap = (run: SpireRun, index: number): SpireRun => {
  if (run.phase !== 'reward' || !run.reward || run.reward.swapClaimed) return run;
  const offer = run.reward.swapOffers?.[index];
  if (!offer) return run;
  if (!run.weapons.includes(offer.weaponId)) return run;
  if (offer.partnerWeaponId && (!offer.partnerSwap || !run.weapons.includes(offer.partnerWeaponId))) {
    return run;
  }
  const weaponSwaps: Record<string, AppliedWeaponSwap> = {
    ...(run.weaponSwaps ?? {}),
    [offer.weaponId]: offer.swap,
    ...(offer.partnerWeaponId && offer.partnerSwap
      ? { [offer.partnerWeaponId]: offer.partnerSwap }
      : {}),
  };
  return {
    ...run,
    weaponSwaps,
    reward: {
      ...run.reward,
      swapClaimed: true,
      swapForgeUnlocked: false,
    },
  };
};

export const rerollRewardSwaps = (run: SpireRun): SpireRun => {
  if (run.phase !== 'reward' || !run.reward || run.reward.swapClaimed) return run;
  const current = run.reward.swapOffers ?? [];
  if (current.length === 0) return run;
  const cost = swapRerollCost(run.reward);
  if (run.coins < cost) return run;
  const prevRerolls = run.reward.swapRerolls ?? 0;
  return withRng(run, rng => {
    const exclude = new Set(current.map(o => o.id));
    const fresh = rollSpireSwapOffers(run, rng, exclude);
    if (fresh.length === 0) return { run };
    return {
      run: {
        ...run,
        coins: run.coins - cost,
        stats: { ...run.stats, coinsSpent: run.stats.coinsSpent + cost },
        pendingChoices: appendPendingChoices(run.pendingChoices, { rerolls: 1 }),
        reward: {
          ...run.reward!,
          swapOffers: fresh,
          swapRerolls: prevRerolls + 1,
          freeSwapReroll: false,
        },
      },
    };
  });
};

export const skipRewardSwap = (run: SpireRun): SpireRun => {
  if (run.phase !== 'reward' || !run.reward || run.reward.swapClaimed) return run;
  return {
    ...run,
    coins: run.coins + SKIP_SWAP_COINS,
    reward: {
      ...run.reward,
      swapClaimed: true,
      swapForgeUnlocked: false,
    },
  };
};

/** Record a saved Trophy Blueprint ID onto the Summit run so reloads show the sealed state. */
export const markSpireBlueprintSaved = (run: SpireRun, blueprintId: string): SpireRun => ({
  ...run,
  savedBlueprintId: blueprintId,
});

export const finishSpireRewards = (run: SpireRun): SpireRun => {
  if (run.phase !== 'reward' || !run.reward) return run;
  const isBoss = run.reward.isActBoss;
  const cleaned: SpireRun = { ...run, reward: null, activeEncounter: null };
  if (!isBoss) {
    return { ...cleaned, phase: 'map' };
  }
  // Final Summit Boss beaten for the first time → SUMMIT VICTORY (with option to Enter Endless Starfall!)
  if (cleaned.act === FINAL_SUMMIT_ACT && !cleaned.endless) {
    return { ...cleaned, phase: 'victory' };
  }
  // Endless Acts → advance smoothly to next Act with inter-act recovery!
  return advanceToNextAct(cleaned);
};

export const advanceToNextAct = (run: SpireRun): SpireRun => {
  const nextAct = run.act + 1;
  // Between Acts: restore 60% of missing hearts + +1 Max Heart reward
  const nextMaxHearts = run.maxHearts + 1;
  const healed = Math.min(nextMaxHearts, run.hearts + Math.max(2, Math.ceil((nextMaxHearts - run.hearts) * 0.6)));
  const priorMapEnemies = run.map.nodes
    .map(n => n.encounter?.name)
    .filter((name): name is string => Boolean(name));
  const seenEnemies = Array.from(new Set([...(run.seenEnemies ?? []), ...priorMapEnemies]));
  const map = generateActMap(nextAct, run.seed, run.ascension, run.seenEvents, seenEnemies, run.dailyMutatorId);
  return {
    ...run,
    act: nextAct,
    maxHearts: nextMaxHearts,
    hearts: healed,
    seenEnemies,
    map,
    currentNodeId: null,
    activeEncounter: null,
    reward: null,
    phase: 'map',
  };
};

export const enterEndlessSpire = (run: SpireRun): SpireRun => {
  if (run.phase !== 'victory') return run;
  return advanceToNextAct({ ...run, endless: true });
};

// ─── Merchant Shop ──────────────────────────────────────────────────────────

/**
 * Keep Merchant's Tent weapon & upgrade offers synchronized with the player's
 * current belt levels (`run.weaponLevels`) and upgrade tiers after Forge,
 * Armory purchases, sells, or Co-Op gifts/sparks so offers never go stale
 * (e.g., offering a Lv 5 upgrade on an already-maxed weapon or stale Lv 3->3).
 */
export const reconcileShopOffersWithRun = (run: SpireRun): SpireRun => {
  if (run.phase !== 'shop' || !run.shop) return run;
  const priceScale = shopPriceScaleOf(run);
  const weapons = run.shop.weapons.map(w => {
    if (w.sold) return w;
    const heldLv = run.weaponLevels[w.weaponId];
    if (heldLv !== undefined) {
      if (heldLv >= MAX_WEAPON_LEVEL) {
        return { ...w, level: MAX_WEAPON_LEVEL, locked: false };
      }
      const nextLv = Math.min(MAX_WEAPON_LEVEL, Math.max(w.level, heldLv + 1));
      return nextLv === w.level ? w : { ...w, level: nextLv };
    }
    if (
      w.level > 1 &&
      (w.isUpgradeOffer === true ||
        (w.isUpgradeOffer === undefined &&
          w.price < standaloneWeaponShopPrice(w.weaponId, w.level, priceScale, w.onSale)))
    ) {
      return {
        ...w,
        level: 1,
        locked: false,
        isUpgradeOffer: false,
        price: standaloneWeaponShopPrice(w.weaponId, 1, priceScale, w.onSale),
      };
    }
    return w;
  });
  const upgrades = run.shop.upgrades.map(u =>
    !u.sold && u.locked && isSpireUpgradeMaxed(run, u.upgradeId) ? { ...u, locked: false } : u
  );
  return {
    ...run,
    shop: {
      ...run.shop,
      weapons,
      upgrades,
    },
  };
};

export const shopBuyWeapon = (run: SpireRun, index: number, replaceWeaponId?: string): SpireRun => {
  if (run.phase !== 'shop' || !run.shop) return run;
  const offer = run.shop.weapons[index];
  if (!offer || offer.sold || run.coins < offer.price) return run;
  const heldLv = run.weaponLevels[offer.weaponId];
  if (heldLv !== undefined && heldLv >= MAX_WEAPON_LEVEL) {
    return reconcileShopOffersWithRun(run);
  }
  const next = acquireSpireWeapon(run, offer.weaponId, offer.level, replaceWeaponId);
  if (!next) return run;
  const swappedOut =
    run.weaponLevels[offer.weaponId] === undefined && run.weapons.length >= MAX_SUMMIT_WEAPONS
      ? replaceWeaponId
      : undefined;
  const priceScale = swappedOut ? shopPriceScaleOf(run) : 1;
  return reconcileShopOffersWithRun({
    ...next,
    coins: run.coins - offer.price,
    stats: { ...run.stats, coinsSpent: run.stats.coinsSpent + offer.price },
    pendingChoices: appendPendingChoices(next.pendingChoices, { bought: [offer.weaponId] }),
    shop: {
      ...run.shop,
      weapons: run.shop.weapons.map((w, i) => {
        if (i === index) return { ...w, sold: true, locked: false };
        if (swappedOut && !w.sold && w.weaponId === swappedOut) {
          return {
            ...w,
            level: 1,
            locked: false,
            isUpgradeOffer: false,
            price: standaloneWeaponShopPrice(w.weaponId, 1, priceScale, w.onSale),
          };
        }
        return w;
      }),
    },
  });
};

export const shopBuyUpgrade = (run: SpireRun, index: number): SpireRun => {
  if (run.phase !== 'shop' || !run.shop) return run;
  const offer = run.shop.upgrades[index];
  if (!offer || offer.sold || run.coins < offer.price) return run;
  if (isSpireUpgradeMaxed(run, offer.upgradeId)) return run;
  let next: SpireRun = bumpUpgrade(
    {
      ...run,
      coins: run.coins - offer.price,
      stats: { ...run.stats, coinsSpent: run.stats.coinsSpent + offer.price },
      shop: {
        ...run.shop,
        upgrades: run.shop.upgrades.map((u, i) => (i === index ? { ...u, sold: true, locked: false } : u)),
      },
    },
    offer.upgradeId,
    1
  );
  // Tough Hide also updates Summit's persistent maxHearts & heals +1 ♥ immediately
  if (offer.upgradeId === 'tough_hide') {
    next = { ...next, maxHearts: next.maxHearts + 1, hearts: Math.min(next.maxHearts + 1, next.hearts + 1) };
  }
  return reconcileShopOffersWithRun(next);
};

/** Toggle a lock on an unsold shop item (up to MAX_SHOP_LOCKS=2 total across shelves). */
export const shopToggleLock = (
  run: SpireRun,
  kind: 'weapon' | 'upgrade',
  index: number
): SpireRun => {
  if (run.phase !== 'shop' || !run.shop) return run;
  const shop = run.shop;
  const lockedCount = countShopLocks(shop);

  if (kind === 'weapon') {
    const item = shop.weapons[index];
    if (!item || item.sold) return run;
    const heldLv = run.weaponLevels[item.weaponId];
    if (!item.locked && heldLv !== undefined && heldLv >= MAX_WEAPON_LEVEL) return run;
    if (!item.locked && lockedCount >= MAX_SHOP_LOCKS) return run;
    return {
      ...run,
      shop: {
        ...shop,
        weapons: shop.weapons.map((w, i) => (i === index ? { ...w, locked: !w.locked } : w)),
      },
    };
  }
  const item = shop.upgrades[index];
  if (!item || item.sold || (!item.locked && isSpireUpgradeMaxed(run, item.upgradeId))) return run;
  if (!item.locked && lockedCount >= MAX_SHOP_LOCKS) return run;
  return {
    ...run,
    shop: {
      ...shop,
      upgrades: shop.upgrades.map((u, i) => (i === index ? { ...u, locked: !u.locked } : u)),
    },
  };
};

/** Sell a held weapon in the Summit Shop for 50% of shop value (must keep at least 1 weapon). */
export const shopSellWeapon = (run: SpireRun, weaponId: string): SpireRun => {
  if (run.phase !== 'shop' || !run.shop) return run;
  if (run.weapons.length <= 1 || !run.weapons.includes(weaponId)) return run;
  const lv = run.weaponLevels[weaponId] ?? 1;
  const refund = spireWeaponSellValue(weaponId, lv);
  const priceScale = shopPriceScaleOf(run);
  const nextLevels = { ...run.weaponLevels };
  delete nextLevels[weaponId];
  const nextStarforge = { ...(run.weaponStarforge ?? {}) };
  delete nextStarforge[weaponId];
  const nextEvos = { ...(run.equippedEvolutions ?? {}) };
  delete nextEvos[weaponId];
  const nextSwaps = run.weaponSwaps ? { ...run.weaponSwaps } : undefined;
  if (nextSwaps) delete nextSwaps[weaponId];
  return reconcileShopOffersWithRun({
    ...run,
    coins: run.coins + refund,
    weapons: run.weapons.filter(id => id !== weaponId),
    weaponLevels: nextLevels,
    weaponStarforge: nextStarforge,
    equippedEvolutions: nextEvos,
    ...(nextSwaps ? { weaponSwaps: nextSwaps } : {}),
    shop: {
      ...run.shop,
      // Reset any unsold upgrade offer for this weapon to standalone Lv 1 so
      // selling a high-level weapon can never be paired with a cheap upgrade rebuy.
      weapons: run.shop.weapons.map(w =>
        !w.sold && w.weaponId === weaponId
          ? {
              ...w,
              level: 1,
              locked: false,
              isUpgradeOffer: false,
              price: standaloneWeaponShopPrice(w.weaponId, 1, priceScale, w.onSale),
            }
          : w
      ),
    },
  });
};

export const shopBuyHeal = (run: SpireRun): SpireRun => {
  if (run.phase !== 'shop' || !run.shop || run.shop.healed) return run;
  if (run.coins < run.shop.healCost || run.hearts >= run.maxHearts) return run;
  return {
    ...run,
    hearts: Math.min(run.maxHearts, run.hearts + run.shop.healAmount),
    coins: run.coins - run.shop.healCost,
    stats: { ...run.stats, coinsSpent: run.stats.coinsSpent + run.shop.healCost },
    shop: { ...run.shop, healed: true },
  };
};

export const shopForgeWeapon = (run: SpireRun, weaponId: string): SpireRun => {
  if (run.phase !== 'shop' || !run.shop || run.shop.forged) return run;
  const curLv = run.weaponLevels[weaponId];
  if (curLv === undefined || run.coins < run.shop.forgeCost) return run;
  // Lv 1..4 upgrades level +1; maxed Lv 5 weapons Starforge (+1 uncapped mastery stack: ×1.25 scaling rate)!
  const upgraded =
    curLv >= MAX_WEAPON_LEVEL
      ? starforgeSpireWeapon(run, weaponId, 1)
      : upgradeSpireWeapon(run, weaponId, 1);
  return reconcileShopOffersWithRun({
    ...upgraded,
    coins: run.coins - run.shop.forgeCost,
    stats: { ...run.stats, coinsSpent: run.stats.coinsSpent + run.shop.forgeCost },
    shop: { ...run.shop, forged: true },
  });
};

export const shopReroll = (run: SpireRun): SpireRun => {
  if (run.phase !== 'shop' || !run.shop) return run;
  if (run.coins < run.shop.rerollCost) return run;
  const cost = run.shop.rerollCost;
  const nextRerolls = run.shop.rerolls + 1;
  const locked = extractLockedShop(run.shop);
  return withRng(run, rng => {
    const fresh = buildShopState(run, rng, nextRerolls, locked);
    const newlyOffered = fresh.weapons.filter(w => !w.sold && !w.locked).map(w => w.weaponId);
    return {
      run: {
        ...run,
        coins: run.coins - cost,
        stats: { ...run.stats, coinsSpent: run.stats.coinsSpent + cost },
        pendingChoices: appendPendingChoices(run.pendingChoices, {
          offered: newlyOffered,
          rerolls: 1,
        }),
        shop: { ...fresh, healed: run.shop!.healed, forged: run.shop!.forged },
      },
    };
  });
};

const markNonCombatFloorCleared = (run: SpireRun): SpireRun['stats'] => ({
  ...run.stats,
  floorsCleared: Math.max(run.stats.floorsCleared, Math.min(run.floor, run.stats.floorsCleared + 1)),
});

export const leaveShop = (run: SpireRun): SpireRun => {
  if (run.phase !== 'shop') return run;
  const lockedShop = run.shop ? extractLockedShop(run.shop) : undefined;
  return { ...run, stats: markNonCombatFloorCleared(run), shop: null, lockedShop, phase: 'map' };
};

// ─── Campfire (Rest / Forge) ────────────────────────────────────────────────

export const campfireRest = (run: SpireRun): SpireRun => {
  if (run.phase !== 'campfire' || !run.campfire || run.campfire.resolved) return run;
  const before = run.hearts;
  const after = Math.min(run.maxHearts, before + run.campfire.healAmount);
  const gained = after - before;
  return {
    ...run,
    hearts: after,
    campfire: {
      ...run.campfire,
      resolved: true,
      outcomeText: gained > 0 ? `Rested by the embers and recovered +${gained} ♥ (${after}/${run.maxHearts}).` : 'Already at full hearts — warmed up for the climb!',
    },
  };
};

export const campfireForge = (run: SpireRun, weaponId: string): SpireRun => {
  if (run.phase !== 'campfire' || !run.campfire || run.campfire.resolved) return run;
  const cur = run.weaponLevels[weaponId];
  if (cur === undefined) return run;
  const wName = getArmoryWeapon(weaponId)?.name ?? weaponId;
  if (cur >= MAX_WEAPON_LEVEL) {
    const next = starforgeSpireWeapon(run, weaponId, 1);
    const stacks = next.weaponStarforge?.[weaponId] ?? 1;
    return {
      ...next,
      campfire: {
        ...run.campfire,
        resolved: true,
        outcomeText: `Starforged ${wName} to Mastery ★${stacks} (×${Math.round(Math.pow(1.25, stacks) * 100) / 100} scaling rate)!`,
      },
    };
  }
  const next = upgradeSpireWeapon(run, weaponId, 1);
  return {
    ...next,
    campfire: {
      ...run.campfire,
      resolved: true,
      outcomeText: `Forged ${wName} to Level ${cur + 1}!`,
    },
  };
};

export const leaveCampfire = (run: SpireRun): SpireRun => {
  if (run.phase !== 'campfire') return run;
  return { ...run, stats: markNonCombatFloorCleared(run), campfire: null, phase: 'map' };
};

// ─── Treasure Vault ─────────────────────────────────────────────────────────

export const claimTreasure = (
  run: SpireRun,
  choice: 'weapon' | 'coins',
  replaceWeaponId?: string
): SpireRun => {
  if (run.phase !== 'treasure' || !run.treasure || run.treasure.claimed) return run;
  const t = run.treasure;
  let next: SpireRun = { ...run, coins: run.coins + t.coins };
  let outcomeText = `Claimed ${t.coins} coins`;

  if (choice === 'weapon') {
    const acquired = acquireSpireWeapon(next, t.weaponOffer.weaponId, t.weaponOffer.level, replaceWeaponId);
    if (!acquired) return run;
    const isUpgrade = run.weaponLevels[t.weaponOffer.weaponId] !== undefined;
    const swappedOut = !isUpgrade && run.weapons.length >= MAX_SUMMIT_WEAPONS ? replaceWeaponId : undefined;
    next = {
      ...acquired,
      pendingChoices: appendPendingChoices(acquired.pendingChoices, {
        picked: [t.weaponOffer.weaponId],
      }),
    };
    const wName = getArmoryWeapon(t.weaponOffer.weaponId)?.name ?? t.weaponOffer.weaponId;
    const finalLv = next.weaponLevels[t.weaponOffer.weaponId] ?? t.weaponOffer.level;
    if (swappedOut) {
      const dropName = getArmoryWeapon(swappedOut)?.name ?? swappedOut;
      outcomeText = `Claimed ${t.coins} coins & swapped ${dropName} for ${wName} (Lv ${finalLv})!`;
    } else if (isUpgrade) {
      outcomeText = `Claimed ${t.coins} coins & upgraded ${wName} to Lv ${finalLv}!`;
    } else {
      outcomeText = `Claimed ${t.coins} coins + ${wName} (Lv ${finalLv})!`;
    }
  } else {
    const bonus = vaultBonusCoins(run.act);
    next = { ...next, coins: next.coins + bonus };
    outcomeText = `Haul doubled! Claimed ${t.coins + bonus} coins total!`;
  }

  return { ...next, treasure: { ...t, claimed: true, outcomeText } };
};

export const leaveTreasure = (run: SpireRun): SpireRun => {
  if (run.phase !== 'treasure') return run;
  return { ...run, stats: markNonCombatFloorCleared(run), treasure: null, phase: 'map' };
};

// ─── Mystery Events ─────────────────────────────────────────────────────────

export const chooseEventOption = (run: SpireRun, optionId: string): SpireRun => {
  if (run.phase !== 'event' || !run.event || run.event.resolved) return run;
  const ev = getSpireEvent(run.event.eventId);
  const opt = ev.options.find(o => o.id === optionId);
  if (!opt) return run;
  const isCoopHoardWake = (run.coopPartySize ?? 1) >= 2 && ev.id === 'sleeping_hoard' && optionId === 'wake';
  const effectiveMinHearts = isCoopHoardWake ? 2 : opt.minHearts;
  if (opt.minCoins && run.coins < opt.minCoins) return run;
  if (effectiveMinHearts && run.hearts < effectiveMinHearts) return run;
  if (opt.needsWeapon && run.weapons.length === 0) return run;

  return withRng(run, rng => {
    let next: SpireRun = {
      ...run,
      stats: { ...run.stats, eventsResolved: run.stats.eventsResolved + 1 },
    };
    let outcomeTitle = opt.label;
    let outcomeText = 'You continue up the trail.';
    let ambushEncounter: SpireEncounter | undefined;
    let pendingWeaponOptions: { weaponId: string; level: number }[] | undefined;
    let pendingForge = false;
    let pendingForgeDelta: number | undefined;

    const key = `${ev.id}:${optionId}`;
    switch (key) {
      case 'starfall_shrine:absorb':
        next = bumpUpgrade({ ...next, hearts: Math.max(1, next.hearts - 1) }, 'evolution_lab', 1);
        pendingWeaponOptions = rollSynergyWeapons(next, rng, 3, 2);
        outcomeText = 'Starlight sears your paws (−1\u00A0♥, +1 Evolution Lab — Permanent Evolutions power up faster). Pick a Level 2 weapon!';
        break;
      case 'starfall_shrine:dust':
        next = { ...next, coins: next.coins + 65 };
        outcomeText = 'You sweep 65 coins of shimmering starlight dust into your pouch.';
        break;
      case 'starfall_shrine:rest':
        next = { ...next, hearts: Math.min(next.maxHearts, next.hearts + 2) };
        outcomeText = `Warm starlight restores +2 ♥ (${next.hearts}/${next.maxHearts}).`;
        break;

      case 'cursed_anvil:superforge':
        next = { ...next, hearts: Math.max(1, next.hearts - 1) };
        pendingForge = true;
        pendingForgeDelta = 2;
        outcomeText = 'The anvil kicks back (−1 ♥). Choose a weapon to jump +2 Levels!';
        break;
      case 'cursed_anvil:temper': {
        const upgradeable = next.weapons.filter(id => (next.weaponLevels[id] ?? 1) < MAX_WEAPON_LEVEL);
        if (upgradeable.length > 0) {
          const wId = rng.pick(upgradeable);
          next = upgradeSpireWeapon(next, wId, 1);
          const wName = getArmoryWeapon(wId)?.name ?? wId;
          outcomeText = `${wName} gleams brighter — upgraded to Level ${next.weaponLevels[wId]}!`;
        } else if (next.weapons.length > 0) {
          const wId = rng.pick(next.weapons);
          next = starforgeSpireWeapon(next, wId, 1);
          const wName = getArmoryWeapon(wId)?.name ?? wId;
          outcomeText = `Belt maxed — Starforged ${wName} to Mastery ★${next.weaponStarforge?.[wId] ?? 1}!`;
        } else {
          next = { ...next, coins: next.coins + 50 };
          outcomeText = 'All weapons already maxed — pocketed +50 coins of star-iron instead!';
        }
        break;
      }
      case 'cursed_anvil:salvage':
        next = bumpUpgrade(next, 'heavy_hitter', 1);
        outcomeText = 'Reinforced your strike: +2 base damage on every match!';
        break;

      case 'mirror_pond:study': {
        next = { ...next, coins: next.coins - 35, stats: { ...next.stats, coinsSpent: next.stats.coinsSpent + 35 } };
        pendingWeaponOptions = rollSynergyWeapons(next, rng, 3, 2);
        outcomeText = 'Your reflection reveals 3 Level 2 weapons (−35 coins) — choose one for your belt!';
        break;
      }
      case 'mirror_pond:drink':
        next = { ...next, hearts: next.maxHearts };
        outcomeText = `Crystal water restores you to full health (${next.hearts}/${next.maxHearts} ♥)!`;
        break;
      case 'mirror_pond:coin':
        next = { ...next, startingHints: next.startingHints + 2, coins: next.coins + 20 };
        outcomeText = 'Ripples bless your journey: +2 Starting Hints and +20 coins!';
        break;

      case 'wandering_alchemist:elixir':
        next = bumpUpgrade({ ...next, hearts: Math.max(1, next.hearts - 1) }, 'heavy_hitter', 1);
        pendingWeaponOptions = rollSynergyWeapons(next, rng, 3, 2);
        outcomeText = 'Alchemical fire surges through you (−1 ♥, +2 base damage on every match). Draft a Level 2 weapon!';
        break;
      case 'wandering_alchemist:heart':
        next = { ...next, maxHearts: next.maxHearts + 1, hearts: Math.min(next.maxHearts + 1, next.hearts + 2) };
        outcomeText = `Hearty tonic! +1 Max Heart & healed +2 ♥ (${next.hearts}/${next.maxHearts}).`;
        break;
      case 'wandering_alchemist:catalyst':
        next = bumpUpgrade(
          { ...next, summitSlotPower: (next.summitSlotPower ?? 0) + 1 },
          'evolution_lab',
          1,
        );
        outcomeText = 'Resonance tonic! +1 Evolution Lab (Permanent Evolutions power up faster) & +1 opening Board-Slot Power!';
        break;

      case 'gamblers_dice:high_stakes': {
        next = { ...next, coins: next.coins - 45, stats: { ...next.stats, coinsSpent: next.stats.coinsSpent + 45 } };
        if (rng.next() < 0.65) {
          next = { ...next, coins: next.coins + 135 };
          outcomeTitle = 'JACKPOT!';
          if (next.weapons.length >= MAX_SUMMIT_WEAPONS) {
            const upgradeable = next.weapons.filter(id => (next.weaponLevels[id] ?? 1) < MAX_WEAPON_LEVEL);
            if (upgradeable.length > 0) {
              const wId = rng.pick(upgradeable);
              next = upgradeSpireWeapon(next, wId, 1);
              const wName = getArmoryWeapon(wId)?.name ?? wId;
              outcomeText = `Double sixes! Won +135 coins and upgraded ${wName} to Lv ${next.weaponLevels[wId]}!`;
            } else {
              next = { ...next, coins: next.coins + 100 };
              outcomeText = 'Double sixes! Belt maxed (6/6) — won +235 jackpot Coins!';
            }
          } else {
            const prize = rollSynergyWeapons(next, rng, 1, 2, { allowUpgrade: false })[0];
            if (prize) next = grantSpireWeapon(next, prize.weaponId, prize.level);
            const wName = prize ? getArmoryWeapon(prize.weaponId)?.name ?? prize.weaponId : 'bonus loot';
            outcomeText = `Double sixes! Won +135 coins and ${wName} (Lv ${prize?.level ?? 2})!`;
          }
        } else {
          outcomeTitle = 'Snake Eyes…';
          outcomeText = 'The fox grins and sweeps your 45 coins off the felt.';
        }
        break;
      }
      case 'gamblers_dice:safe_roll':
        next = { ...next, coins: next.coins + 40 };
        outcomeText = 'You pocket a crisp +40 coins and tip your hat.';
        break;
      case 'gamblers_dice:leave':
        next = bumpUpgrade(next, 'hourglass', 1);
        outcomeText = 'Time saved! +8s added to every future fight clock.';
        break;

      case 'sleeping_hoard:wake': {
        // In Co-Op, events resolve independently per climber before returning to the shared Map,
        // so adapt `wake` into a bold Hoard Raid with immediate Level 2 weapon + Coins instead of
        // silently discarding a solo-only ambush encounter!
        if ((next.coopPartySize ?? 1) >= 2) {
          next = { ...next, hearts: Math.max(1, next.hearts - 1), coins: next.coins + 110 };
          pendingWeaponOptions = rollSynergyWeapons(next, rng, 3, 2);
          outcomeTitle = 'HOARD RAIDED!';
          outcomeText =
            'You swipe the vault while the Guardian stirs (−1 ♥, +110 coins). Draft a Level 2 weapon!';
          break;
        }
        const excludeEnemies = new Set<string>(next.seenEnemies ?? []);
        const mapEnemies = new Set<string>();
        for (const n of next.map.nodes) {
          if (n.encounter?.name) {
            excludeEnemies.add(n.encounter.name);
            mapEnemies.add(n.encounter.name);
          }
        }
        const enc = generateSpireEncounter({
          act: next.act,
          row: Math.min(SUMMIT_MAP_ROWS - 2, Math.max(0, (next.floor - 1) % SUMMIT_MAP_ROWS)),
          kind: 'elite',
          ascension: next.ascension,
          rng,
          id: `ambush-${next.floor}`,
          excludeEnemies,
          mustExcludeEnemies: mapEnemies,
          dailyMutatorId: next.dailyMutatorId,
        });
        next = { ...next, seenEnemies: recordSeenEnemy(next.seenEnemies, enc.name) };
        ambushEncounter = { ...enc, coinReward: enc.coinReward * 2 };
        outcomeTitle = 'THE GUARDIAN AWAKES!';
        outcomeText = `${enc.name} lunges from the treasure pile! Victory pays DOUBLE coins + full Elite loot!`;
        break;
      }
      case 'sleeping_hoard:sneak':
        next = { ...next, coins: next.coins + 55 };
        outcomeText = 'Silent paws! You slip away with +55 coins.';
        break;

      case 'ancient_library:technique': {
        next = { ...next, summitSlotPower: (next.summitSlotPower ?? 0) + 1 };
        if (next.weapons.length > 0) {
          pendingForge = true;
          pendingForgeDelta = 1;
          outcomeText = 'Ancient schematics etch +1 opening Board-Slot Power! Choose a weapon to upgrade +1 Level!';
        } else {
          next = { ...next, coins: next.coins + 65 };
          outcomeText = 'Ancient schematics etch +1 opening Board-Slot Power and +65 coins!';
        }
        break;
      }
      case 'ancient_library:fusion':
        next = bumpUpgrade(
          {
            ...next,
            summitResonanceMult: Math.round((next.summitResonanceMult ?? 1) * 1.1 * 1000) / 1000,
          },
          'evolution_lab',
          1,
        );
        outcomeText = 'Evolution mastery! +1 Evolution Lab (Permanent Evolutions power up faster) & +10% Summit Resonance!';
        break;
      case 'ancient_library:clarity':
        next = bumpUpgrade(bumpUpgrade(next, 'sharp_eyes', 2), 'hourglass', 1);
        outcomeText = 'Sharp mind! +2 Starting Hints and +8s on every future clock.';
        break;

      case 'bounty_camp:arsenal': {
        const nextMax = Math.max(3, next.maxHearts - 1);
        next = {
          ...next,
          maxHearts: nextMax,
          hearts: Math.min(nextMax, next.hearts),
          coins: next.coins + 85,
        };
        pendingWeaponOptions = rollSynergyWeapons(next, rng, 3, 2);
        outcomeText = 'Blood pact sealed (−1 Max ♥, +85 coins). Pick a Level 2 weapon!';
        break;
      }
      case 'bounty_camp:patch':
        next = {
          ...next,
          hearts: Math.min(next.maxHearts, next.hearts + 3),
        };
        outcomeText = `Patched up (+3 ♥)!`;
        break;
      case 'bounty_camp:spar':
        next = bumpUpgrade(next, 'heavy_hitter', 2);
        outcomeText = 'Sharpened form! +4 base damage on every match.';
        break;

      case 'shady_peddler:buy_crate': {
        next = { ...next, coins: next.coins - 55, stats: { ...next.stats, coinsSpent: next.stats.coinsSpent + 55 } };
        if (next.weapons.length >= MAX_SUMMIT_WEAPONS) {
          const upgradeable = next.weapons.filter(id => (next.weaponLevels[id] ?? 1) < MAX_WEAPON_LEVEL);
          const newPrize = rollSynergyWeapons(next, rng, 1, 3, { allowUpgrade: false })[0];
          const options: { weaponId: string; level: number }[] = [];
          if (upgradeable.length > 0) {
            const engineUp = upgradeable.filter(id => ENGINE_ROLES.has(weaponRole(id)));
            const pickUp = rng.pick(engineUp.length > 0 ? engineUp : upgradeable);
            const targetLv = Math.min(MAX_WEAPON_LEVEL, Math.max((next.weaponLevels[pickUp] ?? 1) + 1, 3));
            options.push({ weaponId: pickUp, level: targetLv });
          }
          if (newPrize) {
            options.push({ weaponId: newPrize.weaponId, level: Math.max(3, newPrize.level) });
          }
          if (options.length > 0) {
            pendingWeaponOptions = options;
            outcomeText =
              upgradeable.length > 0
                ? 'Belt full (6/6)! Boost a held weapon to Lv 3+ or swap in a Level 3 Synergy Weapon!'
                : 'Belt maxed (6/6)! Inside the crate: a pristine Level 3 Synergy Weapon to swap in (or skip for +25 coins)!';
          } else {
            next = { ...next, coins: next.coins + 110 };
            outcomeText = 'A stash of rare Coins (+110 coins)!';
          }
        } else {
          const prize = rollSynergyWeapons(next, rng, 1, 3, { allowUpgrade: false })[0];
          if (prize) {
            next = grantSpireWeapon(next, prize.weaponId, 3);
            const wName = getArmoryWeapon(prize.weaponId)?.name ?? prize.weaponId;
            outcomeText = `Inside the crate: a pristine Level 3 ${wName}!`;
          } else {
            next = { ...next, coins: next.coins + 110 };
            outcomeText = 'A stash of rare Coins (+110 coins)!';
          }
        }
        break;
      }
      case 'shady_peddler:haggle':
        next = { ...next, startingHints: next.startingHints + 1, coins: next.coins + 35 };
        outcomeText = 'Smart haggle! Gained +1 Hint and +35 coins.';
        break;

      case 'prism_obelisk:attune': {
        next = { ...next, hearts: Math.max(1, next.hearts - 1) };
        const upgradeable = rng.shuffle(next.weapons.filter(id => (next.weaponLevels[id] ?? 1) < MAX_WEAPON_LEVEL));
        const picked = upgradeable.slice(0, 2);
        for (const wId of picked) next = upgradeSpireWeapon(next, wId, 1);
        const names = picked.map(id => getArmoryWeapon(id)?.name ?? id).join(' & ');
        if (picked.length) {
          outcomeText = `Prism lightning surges (−1 ♥) — upgraded ${names}!`;
        } else if (next.weapons.length > 0) {
          const starTarget = rng.pick(next.weapons);
          next = {
            ...starforgeSpireWeapon(next, starTarget, 1),
            summitSlotPower: (next.summitSlotPower ?? 0) + 2,
          };
          outcomeText = `Prism overdrive (−1 ♥) — Starforged ${getArmoryWeapon(starTarget)?.name ?? starTarget} & etched +2 permanent Board-Slot Power!`;
        } else {
          next = bumpUpgrade(next, 'heavy_hitter', 2);
          outcomeText = 'Your belt is already maxed — gained +4 base damage on every match instead!';
        }
        break;
      }
      case 'prism_obelisk:prism_shard':
        next = bumpUpgrade(
          {
            ...bumpUpgrade(next, 'heavy_hitter', 2),
            summitSlotPower: (next.summitSlotPower ?? 0) + 1,
          },
          'evolution_lab',
          1,
        );
        outcomeText = 'Prism resonance! +4 base damage on every match, +1 opening Board-Slot Power & +1 Evolution Lab!';
        break;
      case 'prism_obelisk:bask':
        next = { ...next, maxHearts: next.maxHearts + 1, hearts: Math.min(next.maxHearts + 1, next.hearts + 1) };
        outcomeText = `Restorative glow! +1 Max Heart & +1 ♥ (${next.hearts}/${next.maxHearts}).`;
        break;

      case 'starlight_forge:channel': {
        const upgradeable = next.weapons.filter(id => (next.weaponLevels[id] ?? 1) < MAX_WEAPON_LEVEL);
        if (upgradeable.length > 0) {
          next = {
            ...next,
            coins: next.coins - 40,
            stats: { ...next.stats, coinsSpent: next.stats.coinsSpent + 40 },
            summitSlotPower: (next.summitSlotPower ?? 0) + 1,
          };
          pendingForge = true;
          pendingForgeDelta = 1;
          outcomeText = 'Starlight flows through the cairn (−40 coins, +1 opening Board-Slot Power). Choose a weapon to forge +1 Level!';
        } else {
          next = bumpUpgrade(
            { ...next, summitSlotPower: (next.summitSlotPower ?? 0) + 1 },
            'evolution_lab',
            1,
          );
          outcomeText = 'Every weapon is already maxed — the cairn infuses your belt with +1 Evolution Lab & +1 opening Board-Slot Power for free!';
        }
        break;
      }
      case 'starlight_forge:attune_cairn':
        next = bumpUpgrade(
          { ...next, summitSlotPower: (next.summitSlotPower ?? 0) + 1 },
          'evolution_lab',
          1,
        );
        outcomeText = 'Starfall sparks orbit your belt (+1 Evolution Lab & +1 opening Board-Slot Power)!';
        break;
      case 'starlight_forge:rest_cairn':
        next = {
          ...next,
          hearts: Math.min(next.maxHearts, next.hearts + 2),
          coins: next.coins + 35,
        };
        outcomeText = `Caught your breath by the cairn (+2 ♥, ${next.hearts}/${next.maxHearts}) and pocketed +35 coins!`;
        break;

      case 'echoing_cavern:train': {
        pendingWeaponOptions = rollSynergyWeapons(next, rng, 3, 1);
        outcomeText = 'The cavern echo uncovers 3 Synergy Weapons — choose one for your belt!';
        break;
      }
      case 'echoing_cavern:listen':
        next = {
          ...next,
          startingHints: next.startingHints + 2,
          coins: next.coins + 25,
        };
        outcomeText = 'Crystal acoustics sharpen your senses (+2 Starting Hints & +25 coins)!';
        break;
      case 'echoing_cavern:strike':
        next = bumpUpgrade(next, 'heavy_hitter', 1);
        outcomeText = 'Resonance crystal shattered! +2 base damage on every match.';
        break;
    }

    return {
      run: {
        ...next,
        ...(pendingWeaponOptions?.length
          ? {
              pendingChoices: appendPendingChoices(next.pendingChoices, {
                offered: pendingWeaponOptions.map(o => o.weaponId),
              }),
            }
          : {}),
        event: {
          eventId: ev.id,
          resolved: true,
          outcomeTitle,
          outcomeText,
          ...(ambushEncounter ? { ambushEncounter } : {}),
          ...(pendingWeaponOptions?.length ? { pendingWeaponOptions } : {}),
          ...(pendingForge ? { pendingForge: true, ...(pendingForgeDelta !== undefined ? { pendingForgeDelta } : {}) } : {}),
        },
      },
    };
  });
};

export const resolveEventPendingWeapon = (
  run: SpireRun,
  index: number,
  replaceWeaponId?: string
): SpireRun => {
  if (run.phase !== 'event' || !run.event?.pendingWeaponOptions) return run;
  const pick = run.event.pendingWeaponOptions[index];
  if (!pick) return run;
  const next = acquireSpireWeapon(run, pick.weaponId, pick.level, replaceWeaponId);
  if (!next) return run;
  const isUpgrade = run.weaponLevels[pick.weaponId] !== undefined;
  const swappedOut = !isUpgrade && run.weapons.length >= MAX_SUMMIT_WEAPONS ? replaceWeaponId : undefined;
  const wName = getArmoryWeapon(pick.weaponId)?.name ?? pick.weaponId;
  const finalLv = next.weaponLevels[pick.weaponId] ?? pick.level;
  const outcomeText = swappedOut
    ? `Swapped ${getArmoryWeapon(swappedOut)?.name ?? swappedOut} for ${wName} (Lv ${finalLv})!`
    : isUpgrade
      ? `Upgraded ${wName} to Lv ${finalLv}!`
      : `Claimed ${wName} (Lv ${finalLv})!`;
  return {
    ...next,
    pendingChoices: appendPendingChoices(next.pendingChoices, { picked: [pick.weaponId] }),
    event: {
      ...run.event,
      pendingWeaponOptions: undefined,
      outcomeText,
    },
  };
};

export const skipEventPendingWeapon = (run: SpireRun): SpireRun => {
  if (run.phase !== 'event' || !run.event?.pendingWeaponOptions?.length) return run;
  return {
    ...run,
    coins: run.coins + SKIP_WEAPON_COINS,
    event: {
      ...run.event,
      pendingWeaponOptions: undefined,
      outcomeText: `Kept your current belt and pocketed +${SKIP_WEAPON_COINS} coins instead!`,
    },
  };
};

export const resolveEventPendingForge = (run: SpireRun, weaponId: string): SpireRun => {
  if (run.phase !== 'event' || !run.event?.pendingForge) return run;
  const curLv = run.weaponLevels[weaponId];
  if (curLv === undefined) return run;
  const delta = run.event.pendingForgeDelta ?? 2;
  const wName = getArmoryWeapon(weaponId)?.name ?? weaponId;
  if (curLv >= MAX_WEAPON_LEVEL) {
    const next = starforgeSpireWeapon(run, weaponId, delta);
    const stacks = next.weaponStarforge?.[weaponId] ?? delta;
    return {
      ...next,
      event: {
        ...run.event,
        pendingForge: undefined,
        pendingForgeDelta: undefined,
        outcomeText: `Starforged ${wName} to Mastery ★${stacks} (×${Math.round(Math.pow(1.25, stacks) * 100) / 100} scaling rate)!`,
      },
    };
  }
  const lvGain = Math.min(delta, MAX_WEAPON_LEVEL - curLv);
  const overflow = delta - lvGain;
  let next = upgradeSpireWeapon(run, weaponId, lvGain);
  if (overflow > 0) {
    next = starforgeSpireWeapon(next, weaponId, overflow);
  }
  const outcomeText =
    overflow > 0
      ? `Overclocked ${wName} to Level ${MAX_WEAPON_LEVEL} + Mastery ★${next.weaponStarforge?.[weaponId] ?? overflow}!`
      : `${delta >= 2 ? 'Overclocked' : 'Tempered'} ${wName} to Level ${next.weaponLevels[weaponId]}!`;
  return {
    ...next,
    event: {
      ...run.event,
      pendingForge: undefined,
      pendingForgeDelta: undefined,
      outcomeText,
    },
  };
};

export const leaveEvent = (run: SpireRun): SpireRun => {
  if (run.phase !== 'event' || !run.event) return run;
  if (run.event.ambushEncounter) {
    return {
      ...run,
      activeEncounter: run.event.ambushEncounter,
      event: null,
      phase: 'preview',
    };
  }
  return { ...run, stats: markNonCombatFloorCleared(run), event: null, phase: 'map' };
};
