/**
 * What the player brings into a level, derived from the level and the save.
 * The engine starts a run from this and the preview/Armory screens share the
 * slot math, Synergy-Graph auto-builder, and Armory filter/sort pipeline here.
 */
import type { PlayerStats, Weapon } from '@/types';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import type {
  AdventureSave,
  AppliedWeaponSwap,
  FeatureFlag,
  LevelDef,
  PassiveId,
  SynergyAttrId,
  SynergyFilterGroupId,
} from './types';
import type { Modifiers } from './rules/types';
import { MAIN_LEVELS, mainIndexOf } from './data/levels';
import { MECHANICS } from './data/mechanics';
import { getFighter } from './data/fighters';
import { foeDisplay } from './data/foes';
import { UPGRADES } from './data/upgrades';
import { UNDERSTUDY_ID } from './data/adventureWeapons';
import { charmWeapons, getArmoryWeapon } from './data/armory';
import { evolutionsForWeapon } from './data/evolutions';
import {
  LENS_SLOT_2_UNLOCK_LEVEL_ID,
  SLOT_4_UNLOCK_LEVEL_ID,
  SLOT_5_UNLOCK_LEVEL_ID,
} from './data/features';
import { getSwapLens } from './swaps/catalog';
import { appliedSwapFromLens, isSwapSpecEligibleForWeapon, normalizeSwapList } from './swaps/resolve';
import {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUP_MAP,
  evolutionSynergyAttrs,
  filterGroupForAttr,
  matchWeaponToSynergyFilter,
  weaponSynergyAttrs,
  type SynergyBeltLink,
} from './data/synergy';
import { weaponRole, type WeaponRole } from './data/weaponRoles';
import { weaponBuilds, weaponLevel } from './weaponLevels';
import { WHOLE_STATS } from './data/weaponStats';
import { modifiersOf } from './engine/sources';

export const BASE_CHARM_SLOTS = 3;
export const MAX_CHARM_SLOTS = 6;
export const SLOT_4_UNLOCK_LEVEL = SLOT_4_UNLOCK_LEVEL_ID;
export const SLOT_5_UNLOCK_LEVEL = SLOT_5_UNLOCK_LEVEL_ID;
export const LENS_SLOT_2_UNLOCK_LEVEL = LENS_SLOT_2_UNLOCK_LEVEL_ID;

/** Number of Adventure Swap Lens Belt Slots unlocked: 0 before 3-1, 1 after 3-1, 2 after 3-10 Boss clear. */
export const swapLensSlotsOf = (
  save: Pick<AdventureSave, 'swapsUnlocked' | 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): number => {
  if (!save.swapsUnlocked) return 0;
  return hasClearedLevel(save, LENS_SLOT_2_UNLOCK_LEVEL) ? 2 : 1;
};

/** Look up the Swap Lens currently socketed onto `weaponId`, if any. */
export const equippedLensForWeapon = (
  save: Pick<AdventureSave, 'equippedSwapLenses'>,
  weaponId: string
): { lensId: string; weaponId: string; evoId?: string } | null => {
  for (const [lensId, binding] of Object.entries(save.equippedSwapLenses ?? {})) {
    if (binding && binding.weaponId === weaponId) {
      return { lensId, weaponId: binding.weaponId, ...(binding.evoId ? { evoId: binding.evoId } : {}) };
    }
  }
  return null;
};

/**
 * Derive the active `AppliedWeaponSwap[]` for an Adventure Mode fight from:
 *  1) Active Summit Trophy Blueprint (cap 1, does NOT consume a Lens Belt Slot, requires weapon owned & equipped),
 *  2) Socketed Swap Lenses (up to `swapLensSlotsOf(save)`, singleton per lensId, unique weaponId,
 *     mutually exclusive with active Blueprint on the SAME weapon).
 */
export const resolveAdventureWeaponSwaps = (
  save: AdventureSave,
  equippedCharmIds?: readonly string[],
  builds?: ReturnType<typeof weaponBuilds>
): AppliedWeaponSwap[] => {
  const activeBelt = equippedCharmIds ?? fightCharms(save);
  const beltSet = new Set(activeBelt);
  const ownedArmory = new Set(save.armory ?? []);
  const out: AppliedWeaponSwap[] = [];
  let blueprintWeaponId: string | null = null;

  // 1) Active Summit Trophy Blueprint (max 1)
  if (save.activeBlueprintId) {
    const bp = (save.summitBlueprints ?? []).find(b => b.id === save.activeBlueprintId);
    if (bp && ownedArmory.has(bp.weaponId) && beltSet.has(bp.weaponId)) {
      blueprintWeaponId = bp.weaponId;
      for (const s of bp.swaps ?? []) {
        if (s.weaponId !== bp.weaponId) continue;
        out.push({ ...s, source: 'blueprint' });
      }
    }
  }

  // 2) Socketed Adventure Swap Lenses (1 slot after 3-1, 2 slots after 3-10)
  const maxSlots = swapLensSlotsOf(save);
  if (maxSlots > 0) {
    const ownedLenses = new Set(save.unlockedSwapLenses ?? []);
    const usedWeapons = new Set<string>(blueprintWeaponId ? [blueprintWeaponId] : []);
    let slotsUsed = 0;
    const resolvedBuilds = builds ?? weaponBuilds(save);
    for (const [lensId, binding] of Object.entries(save.equippedSwapLenses ?? {})) {
      if (slotsUsed >= maxSlots) break;
      if (!binding || !ownedLenses.has(lensId)) continue;
      if (!beltSet.has(binding.weaponId) || !ownedArmory.has(binding.weaponId)) continue;
      if (usedWeapons.has(binding.weaponId)) continue;
      const lens = getSwapLens(lensId);
      if (!lens) continue;
      const evoId = binding.evoId ?? save.equippedEvolutions?.[binding.weaponId];
      if (!isSwapSpecEligibleForWeapon(binding.weaponId, lens.payload, { evoId, builds: resolvedBuilds })) {
        continue;
      }
      out.push(appliedSwapFromLens(lens, binding.weaponId, evoId));
      usedWeapons.add(binding.weaponId);
      slotsUsed += 1;
    }
  }

  return out;
};

/** True when a save has cleared `levelId` (via `clearedLevels` or legacy `stars >= 1`). */
const hasClearedLevel = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>,
  levelId: string
): boolean => Boolean(save.clearedLevels?.includes(levelId) || (save.stars[levelId] ?? 0) >= 1);

/** Extra weapon belt slots earned from clearing World 1 Boss (1-10 -> 4th) and World 2 Boss (2-10 -> 5th). */
export const bossUnlockedCharmSlots = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): number =>
  (hasClearedLevel(save, SLOT_4_UNLOCK_LEVEL) ? 1 : 0) +
  (hasClearedLevel(save, SLOT_5_UNLOCK_LEVEL) ? 1 : 0);

/**
 * Total equipped weapon belt slots:
 *   3 base + W1 Boss (1-10 -> 4th) + W2 Boss (2-10 -> 5th) + 1 optional Workshop Charm Belt (6th).
 */
export const charmSlotsOf = (
  save: Pick<AdventureSave, 'stars' | 'upgrades'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): number => {
  const bossSlots = bossUnlockedCharmSlots(save);
  const rawBelt = save.upgrades?.charm_belt;
  const safeBelt = typeof rawBelt === 'number' && Number.isFinite(rawBelt) ? rawBelt : 0;
  const workshopBelt = Math.min(1, Math.max(0, Math.floor(safeBelt)));
  return Math.min(MAX_CHARM_SLOTS, BASE_CHARM_SLOTS + bossSlots + workshopBelt);
};

/** Equipped charms that come into a fight: owned, unique, within the slots (or uncapped in Spire). */
export const fightCharms = (save: AdventureSave, uncapped = false): string[] => {
  const unique = [...new Set(save.charms ?? [])].filter(id => save.armory.includes(id));
  return uncapped ? unique : unique.slice(0, charmSlotsOf(save));
};

export const fighterPassives = (fighter: string): readonly [PassiveId] | readonly [PassiveId, PassiveId] =>
  getFighter(fighter).passives;

/** Total campaign stars earned across all levels on a save. */
export const totalAdventureStars = (save: Pick<AdventureSave, 'stars'>): number =>
  Object.values(save.stars ?? {}).reduce((sum, n) => sum + (Number.isFinite(n) ? Math.max(0, n) : 0), 0);

/**
 * True when a level runs in bare first-time tutorial mode (`noGear` before the
 * player has cleared it at least once). Once cleared (`>= 1★`), replaying 1-1
 * lets the player bring their equipped weapons and fighter passives!
 */
export const isBareTutorialRun = (
  level: Pick<LevelDef, 'id' | 'rules'>,
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>
): boolean => Boolean(level.rules.noGear) && !hasClearedLevel(save, level.id);

/**
 * Features accumulate: every `feature` mechanic introduced at or before this level is on, plus save unlocks.
 * A practice fight has everything the player has learned so far, wherever it sits on the map.
 */
export const getFeaturesForLevel = (level: LevelDef, save: AdventureSave): Set<FeatureFlag> => {
  const set = new Set<FeatureFlag>();
  const pos = mainIndexOf(level);
  const learned = (l: LevelDef) => save.seenMechanics.includes(l.introduces) || hasClearedLevel(save, l.id);
  MAIN_LEVELS.forEach((l, i) => {
    if (i > pos && !(level.rules.sandbox && learned(l))) return;
    const m = MECHANICS[l.introduces];
    if (m?.enables) set.add(m.enables);
  });
  const bare = isBareTutorialRun(level, save);
  // Passives and charms are on everywhere except first-time bare tutorial (1-1)
  if (!bare) set.add('gear');

  // Coin Drops are a campaign unlock (data/features.ts): strictly OFF on first-time 1-1 (`bare`)
  if (bare) set.delete('coins');
  else if (save.coinsUnlocked) set.add('coins');

  // Per-weapon timed evolutions switch on once the player has any unlocked evolution (or cleared 1-10)
  const hasUnlockedEvos =
    (save.unlockedWeaponEvolutions?.length ?? 0) > 0 ||
    hasClearedLevel(save, SLOT_4_UNLOCK_LEVEL);
  if (!bare && hasUnlockedEvos) set.add('evolutions');

  // Weapon Swaps switch on after clearing 3-1 (`swapsUnlocked`) or when bringing an active Summit Trophy Blueprint
  if (!bare && (save.swapsUnlocked || Boolean(save.activeBlueprintId))) set.add('swaps');
  return set;
};

/**
 * Whole-number stats (hearts, board cards, hints, links) use clean
 * integer Lv 1-5 breakpoints and whole-unit Workshop tiers. This
 * helper guarantees clean integer values deterministically with zero random
 * fight-start rounding (`_rand` is retained for call-site compatibility).
 */
export const resolveWholeStats = <T extends Partial<PlayerStats>>(stats: T, _rand?: () => number): T => {
  let next = stats;
  for (const k of WHOLE_STATS) {
    const v = stats[k];
    if (typeof v !== 'number' || Number.isInteger(v)) continue;
    if (next === stats) next = { ...stats };
    (next as unknown as Record<string, number>)[k] = Math.round(v);
  }
  return next;
};

/** Add a weapon's effects into baked stats (mirrors calculatePlayerTotalStats). */
export const applyWeaponToStats = (stats: PlayerStats, weapon: Weapon): PlayerStats => {
  const next: PlayerStats = { ...stats, effectCaps: stats.effectCaps ? { ...stats.effectCaps } : undefined };
  for (const [k, v] of Object.entries(weapon.effects)) {
    const cur = (next as unknown as Record<string, unknown>)[k];
    if (typeof v === 'number' && typeof cur === 'number') {
      (next as unknown as Record<string, number>)[k] = cur + v;
    }
  }
  // Cap ricochet chain continuation below 100% so Chaos Shard + Understudy cannot deterministically wipe every card
  if (next.ricochetChainChance > 80) next.ricochetChainChance = 80;
  return next;
};

export interface Loadout {
  features: Set<FeatureFlag>;
  passives: PassiveId[];
  weapons: Weapon[];
  /** Standing modifiers from charms (evolutions add theirs in the fight) */
  modifiers: Modifiers;
  stats: PlayerStats;
  maxHearts: number | null;
  /** Seconds on the clock (null = untimed) */
  timer: number | null;
  bonusDamagePerMatch: number;
  coinBonusPercent: number;
  charmSlots: number;
  /** Per-weapon equipped evolution map (`weaponId -> evoId`) for active weapons */
  equippedEvolutions: Record<string, string>;
  /** All unlocked per-weapon evolution IDs (used for mid-fight weapon picks & shop buys) */
  unlockedWeaponEvolutions: string[];
  /** Workshop Evolution Lab tier (lowers evolution charge & power-up step requirements) */
  evolutionLabTier: number;
  /** Active Weapon Swaps resolved for this fight (Lenses, Summit Blueprint, or Summit Forge overrides) */
  weaponSwaps?: readonly AppliedWeaponSwap[];
}

export interface LoadoutOptions {
  /** Allow holding more than MAX_CHARM_SLOTS weapons (e.g. Starfall Spire runs) */
  uncappedCharms?: boolean;
  /** Override derived Adventure weapon builds (e.g. Spire per-run weapon levels) */
  weaponBuilds?: ReturnType<typeof weaponBuilds>;
  /** Lab-only override: strip fighter passives without disabling Parry/Surge/Rainbow/Purity */
  disablePassives?: boolean;
  /** Explicit Weapon Swaps override (e.g. Starfall Summit Forge swaps or combat tests) */
  weaponSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
}

/** Resolve unlocked evolution IDs belonging to one weapon (canonical `<weaponId>:<slug>` format). */
const unlockedEvosFor = (unlocked: readonly string[], weaponId: string): string[] => {
  const prefix = `${weaponId}:`;
  return unlocked.filter(id => id.startsWith(prefix));
};

/**
 * Everything the selected fighter walks into a level with: which systems are
 * on, passives and skill nodes, equipped charms (at their upgrade tiers),
 * equipped per-weapon evolutions, baked stats, hearts and clock.
 */
export const startingLoadout = (
  level: LevelDef,
  save: AdventureSave,
  features: Set<FeatureFlag> = getFeaturesForLevel(level, save),
  /** Retained for call-site compatibility */
  rand?: () => number,
  opts?: LoadoutOptions
): Loadout => {
  const fighter = save.selectedFighter;
  const gear = features.has('gear');
  const passives = gear && !opts?.disablePassives ? [...fighterPassives(fighter)] : [];
  const builds = opts?.weaponBuilds ?? weaponBuilds(save);
  const effectiveCharmSlots = Math.max(1, charmSlotsOf(save));
  const equippedCharmIds = fightCharms(save, opts?.uncappedCharms);
  const activeCharmIds = opts?.uncappedCharms ? equippedCharmIds : equippedCharmIds.slice(0, effectiveCharmSlots);
  const resolvedWeaponSwaps: readonly AppliedWeaponSwap[] = !gear
    ? []
    : opts?.weaponSwaps !== undefined
      ? normalizeSwapList(opts.weaponSwaps)
      : features.has('swaps')
        ? resolveAdventureWeaponSwaps(save, activeCharmIds, builds)
        : [];
  const weapons: Weapon[] = gear
    ? charmWeapons(activeCharmIds, builds, resolvedWeaponSwaps)
    : [];
  const modifiers = modifiersOf({
    weapons,
    weaponEvolutions: [],
    weaponSwaps: resolvedWeaponSwaps,
  });

  // Time gains are exactly the seconds the weapons say (Free Play adds them to a 10s base)
  let stats: PlayerStats = { ...DEFAULT_PLAYER_STATS, hints: 0, timeGainAmount: 0, effectCaps: { ...DEFAULT_PLAYER_STATS.effectCaps! } };
  for (const w of weapons) stats = applyWeaponToStats(stats, w);
  stats = resolveWholeStats(stats, rand);
  let bonusDamagePerMatch = 0;
  let coinBonusPercent = modifiers.coinPercent ?? 0;
  for (const u of UPGRADES) {
    const tier = save.upgrades[u.id] ?? 0;
    if (tier <= 0) continue;
    stats = u.apply(stats, tier, { timed: !!level.rules.timer });
    bonusDamagePerMatch += u.bonusDamage?.(tier) ?? 0;
    coinBonusPercent += u.coinBonusPercent?.(tier) ?? 0;
  }
  // Features gate whole systems: no hints before they're taught
  stats.hints = features.has('hints') ? stats.hints + (level.rules.startingHints ?? 0) : 0;
  stats.maxHints = Math.max(stats.maxHints, stats.hints);
  if (!features.has('hints')) stats.hintGainChance = 0;

  const heartBonus = stats.maxHealth - DEFAULT_PLAYER_STATS.maxHealth + (modifiers.maxHearts ?? 0);
  const maxHearts = features.has('hearts') ? Math.max(1, level.rules.hearts + heartBonus) : null;

  const timer = level.rules.timer ? level.rules.timer + stats.startingTime : null;
  const evolutionLabTier = save.upgrades.evolution_lab ?? 0;
  const evolutionsOn = features.has('evolutions');

  const unlockedWeaponEvolutions = evolutionsOn ? [...(save.unlockedWeaponEvolutions ?? [])] : [];
  const unlockedSet = new Set(unlockedWeaponEvolutions);
  const equippedEvolutions: Record<string, string> = {};
  if (evolutionsOn) {
    for (const [wId, evoId] of Object.entries(save.equippedEvolutions ?? {})) {
      if (unlockedSet.has(evoId) && evoId.startsWith(`${wId}:`)) {
        equippedEvolutions[wId] = evoId;
      }
    }
    for (const w of weapons) {
      if (!equippedEvolutions[w.id]) {
        const first = unlockedEvosFor(unlockedWeaponEvolutions, w.id)[0];
        if (first) equippedEvolutions[w.id] = first;
      }
    }
  }

  return {
    features,
    passives,
    weapons,
    modifiers,
    stats,
    maxHearts,
    timer,
    bonusDamagePerMatch,
    coinBonusPercent,
    charmSlots: effectiveCharmSlots,
    equippedEvolutions,
    unlockedWeaponEvolutions,
    evolutionLabTier,
    ...(resolvedWeaponSwaps.length > 0 ? { weaponSwaps: resolvedWeaponSwaps } : {}),
  };
};

// ─── Belt-Order-Aware Understudy Synergy Mirroring ──────────────────────────

/**
 * Left-neighbor weapon ID that `Understudy` mirrors on an ordered belt (`beltIds`).
 * Returns `null` when Understudy is absent, stranded in slot 0, or directly right of another Understudy.
 */
export const understudyMirrorTargetId = (
  beltIds: readonly string[],
  slotIndex?: number
): string | null => {
  const idx = slotIndex !== undefined ? slotIndex : beltIds.indexOf(UNDERSTUDY_ID);
  if (idx > 0 && beltIds[idx] === UNDERSTUDY_ID) {
    const left = beltIds[idx - 1];
    if (left && left !== UNDERSTUDY_ID) return left;
  }
  return null;
};

/**
 * Effective Synergy Graph attributes for a weapon when belt order is known.
 * `Understudy` dynamically mirrors its immediate left neighbor's Synergy attributes
 * instead of static `['echoes']` (and mirrors nothing while stranded in slot 0).
 */
export const effectiveWeaponSynergyAttrs = (
  weaponId: string,
  beltIds?: readonly string[]
): SynergyAttrId[] => {
  if (weaponId === UNDERSTUDY_ID && beltIds) {
    const idx = beltIds.indexOf(UNDERSTUDY_ID);
    if (idx > 0) {
      const left = beltIds[idx - 1];
      if (left && left !== UNDERSTUDY_ID) return weaponSynergyAttrs(left);
    }
    if (idx === 0) return [];
  }
  return weaponSynergyAttrs(weaponId);
};

/**
 * Belt-order-aware Synergy overlap between `candidateWeaponId` and `beltWeaponIds`.
 * Equipped `Understudy` mirrors its left neighbor; unequipped `Understudy` previews mirroring the rightmost belt partner.
 */
export const beltSynergyOverlapWithOrder = (
  candidateWeaponId: string,
  beltWeaponIds: readonly string[]
): SynergyAttrId[] => {
  const candAttrs =
    candidateWeaponId === UNDERSTUDY_ID &&
    !beltWeaponIds.includes(UNDERSTUDY_ID) &&
    beltWeaponIds.length > 0
      ? effectiveWeaponSynergyAttrs(beltWeaponIds[beltWeaponIds.length - 1], beltWeaponIds)
      : effectiveWeaponSynergyAttrs(candidateWeaponId, beltWeaponIds);
  const candSet = new Set<SynergyAttrId>(candAttrs);
  const shared = new Set<SynergyAttrId>();
  for (const oid of beltWeaponIds) {
    if (oid === candidateWeaponId) continue;
    for (const a of effectiveWeaponSynergyAttrs(oid, beltWeaponIds)) {
      if (candSet.has(a)) shared.add(a);
    }
  }
  return [...shared];
};

/**
 * Belt-order-aware set of Synergy attributes touched by OTHER equipped belt weapons
 * (with `Understudy` dynamically mirroring its immediate left neighbor).
 */
export const beltSynergyAttrSetWithOrder = (
  beltWeaponIds: readonly string[],
  excludeWeaponId?: string
): ReadonlySet<SynergyAttrId> => {
  const out = new Set<SynergyAttrId>();
  for (const wId of beltWeaponIds) {
    if (excludeWeaponId && wId === excludeWeaponId) continue;
    for (const a of effectiveWeaponSynergyAttrs(wId, beltWeaponIds)) out.add(a);
  }
  return out;
};

/**
 * Belt-order-aware Synergy link summary across an equipped belt (with `Understudy`
 * dynamically mirroring its immediate left neighbor's Synergy attributes).
 */
export const summarizeBeltSynergiesWithOrder = (
  beltWeaponIds: readonly string[],
  minCount = 2
): SynergyBeltLink[] => {
  const byAttr = new Map<SynergyAttrId, string[]>();
  const uniqueIds = [...new Set(beltWeaponIds)];
  for (const wId of uniqueIds) {
    for (const attr of effectiveWeaponSynergyAttrs(wId, beltWeaponIds)) {
      const list = byAttr.get(attr);
      if (list) list.push(wId);
      else byAttr.set(attr, [wId]);
    }
  }
  const orderIndex = new Map<SynergyAttrId, number>(SYNERGY_ATTR_IDS.map((id, i) => [id, i]));
  const links: SynergyBeltLink[] = [];
  for (const [attr, ids] of byAttr.entries()) {
    if (ids.length < minCount) continue;
    links.push({
      attr,
      meta: SYNERGY_ATTR_META[attr],
      count: ids.length,
      weaponIds: ids,
    });
  }
  return links.sort(
    (a, b) =>
      b.count - a.count ||
      (orderIndex.get(a.attr) ?? 99) - (orderIndex.get(b.attr) ?? 99)
  );
};

// ─── Synergy-Graph Auto-Builder & Armory Filter/Sort Pipeline ───────────────

/** Severe Gamble/Board anti-synergies avoided by Auto-Equip (mirrors Spire clash warnings). */
export const BELT_CLASH_PAIRS: readonly { a: string; b: string }[] = [
  { a: 'chain-gang', b: 'long-fuse' },
  { a: 'greedy-chest', b: 'cursed-idol' },
  { a: 'ice-block', b: 'neural-network' },
  { a: 'twin-seed', b: 'chain-reaction' },
  { a: 'twin-seed', b: 'ice-block' },
  { a: 'twin-seed', b: 'hot-potato' },
  { a: 'twin-seed', b: 'long-fuse' },
  { a: 'fog-lantern', b: 'rust' },
  { a: 'thorn-bush', b: 'ice-block' },
  { a: 'rust', b: 'ice-block' },
  { a: 'twin-seed', b: 'thorn-bush' },
  { a: 'ice-block', b: 'greedy-chest' },
];

const clashesWithSelected = (selected: readonly string[], candidate: string): boolean =>
  BELT_CLASH_PAIRS.some(
    pair =>
      (pair.a === candidate && selected.includes(pair.b)) ||
      (pair.b === candidate && selected.includes(pair.a))
  );

// Untimed levels convert Time gains into evolution extension + bonus damage (D8), so Time weapons only take a gentle tiebreaker.
const TIME_FOCUSED_WEAPONS = new Set(['chrono-shard', 'time-drop', 'temporal-rift']);
const BLAST_CLEAR_WEAPONS = new Set(['blast-powder', 'prismatic-ray', 'flint-spark', 'chaos-shard', 'echo-stone']);
const SURVIVAL_WEAPONS = new Set(['mending-charm', 'life-vessel', 'life-link']);

export interface AutoBuildResult {
  save: AdventureSave;
  summary: string;
  /** Shared Synergy Graph attributes linking 2+ equipped belt weapons */
  synergyLinks: SynergyAttrId[];
  /** Number of equipped belt weapons that have an armed Evolution */
  armedEvolutionsCount: number;
  /** First armed evolution summary label (null when none armed) */
  armedEvolution: string | null;
}

/**
 * Synergy-Graph 1-tap "Auto-Equip for Foe": inspects owned Armory weapons,
 * levels, unlocked per-weapon Evolutions, Synergy Graph overlap, anti-synergy
 * clashes, and upcoming level rules/foe abilities to assemble a cohesive belt
 * with proper `Understudy` placement and auto-armed Evolutions.
 */
export const autoBuildLoadout = (save: AdventureSave, level?: LevelDef | null): AutoBuildResult => {
  const slots = charmSlotsOf(save);
  const owned = [...new Set(save.armory)].filter(id => Boolean(getArmoryWeapon(id)));
  if (slots <= 0 || owned.length === 0) {
    return {
      save,
      summary: 'No Armory weapons to equip yet.',
      synergyLinks: [],
      armedEvolutionsCount: 0,
      armedEvolution: null,
    };
  }

  const unlockedEvos = save.unlockedWeaponEvolutions ?? [];
  const untimed = Boolean(level && !level.rules.timer && !level.rules.sandbox);
  const hasHazards = Boolean(level?.rules.hazards?.timeBombs || level?.rules.hazards?.snares);
  const foeTexts = (level?.foes ?? [])
    .map(f => `${f.enemy ?? ''} ${foeDisplay(f).ability ?? ''}`.toLowerCase())
    .join(' ');
  const wantsBoardClear = hasHazards || /dud|lock|clog|face-down|stone|bomb|snare/.test(foeTexts);
  const highPressure = Boolean(level && (level.isBoss || level.difficulty >= 4 || hasHazards));

  const weaponScore = (id: string): number => {
    let score = weaponLevel(save, id) * 14;
    const role = weaponRole(id);
    if (role === 'damage') score += 12;
    else if (role === 'chains' || role === 'board') score += 8;
    else if (role === 'tricks') score += 6;
    else if (role === 'survival') score += highPressure ? 11 : 4;
    else if (role === 'tempo') score += 5;
    else if (role === 'insight') score += 5;
    else if (role === 'gambles') score += 2;

    if (unlockedEvosFor(unlockedEvos, id).length > 0) score += 15;
    if (untimed && TIME_FOCUSED_WEAPONS.has(id)) score -= 4;
    if (wantsBoardClear && BLAST_CLEAR_WEAPONS.has(id)) score += 10;
    if (highPressure && SURVIVAL_WEAPONS.has(id)) score += 7;
    if (foeTexts.includes('fire') && foeTexts.includes('reduce') && id === 'flint-spark') score -= 18;
    if (foeTexts.includes('blast') && foeTexts.includes('reduce') && id === 'blast-powder') score -= 18;
    if (foeTexts.includes('laser') && foeTexts.includes('reduce') && id === 'prismatic-ray') score -= 18;
    if (id === UNDERSTUDY_ID) score += 4;
    return score;
  };

  // Greedy Synergy-Graph assembly: pick highest-scoring anchor, then maximize base score + Synergy overlap
  const chosen: string[] = [];
  const remaining = [...owned].sort((a, b) => weaponScore(b) - weaponScore(a) || a.localeCompare(b));

  while (chosen.length < slots) {
    let bestId: string | null = null;
    let bestTotal = -Infinity;
    for (const id of remaining) {
      if (chosen.includes(id)) continue;
      if (id === UNDERSTUDY_ID && chosen.length === 0) continue;
      if (clashesWithSelected(chosen, id)) continue;
      const synergyBonus = chosen.length > 0 ? beltSynergyOverlapWithOrder(id, chosen).length * 10 : 0;
      const total = weaponScore(id) + synergyBonus;
      if (total > bestTotal) {
        bestTotal = total;
        bestId = id;
      }
    }
    if (!bestId) break;
    chosen.push(bestId);
  }

  // Fallback if clash pruning left slots open
  for (const id of remaining) {
    if (chosen.length >= slots) break;
    if (!chosen.includes(id)) chosen.push(id);
  }

  // Ensure `understudy` sits directly to the right of the strongest non-understudy charm (never slot 0)
  const uIdx = chosen.indexOf(UNDERSTUDY_ID);
  if (uIdx >= 0 && chosen.length >= 2) {
    chosen.splice(uIdx, 1);
    let bestAnchor = 0;
    let bestAnchorScore = -Infinity;
    chosen.forEach((id, idx) => {
      const s = weaponScore(id);
      if (s > bestAnchorScore) {
        bestAnchorScore = s;
        bestAnchor = idx;
      }
    });
    chosen.splice(bestAnchor + 1, 0, UNDERSTUDY_ID);
  }

  const finalBelt = chosen.slice(0, slots);

  // Auto-arm an unlocked evolution for any chosen weapon that doesn't have one equipped yet
  const nextEquippedEvos: Record<string, string> = { ...(save.equippedEvolutions ?? {}) };
  let armedEvolutionsCount = 0;
  let firstArmedEvo: string | null = null;
  for (const wId of finalBelt) {
    const ownedForW = unlockedEvosFor(unlockedEvos, wId);
    const current = nextEquippedEvos[wId];
    if (current && ownedForW.includes(current)) {
      armedEvolutionsCount++;
      if (!firstArmedEvo) firstArmedEvo = current;
    } else if (ownedForW.length > 0) {
      nextEquippedEvos[wId] = ownedForW[0];
      armedEvolutionsCount++;
      if (!firstArmedEvo) firstArmedEvo = ownedForW[0];
    }
  }

  // Summarize shared Synergy Graph links across the chosen belt (with Understudy mirroring its left neighbor)
  const attrCounts = new Map<SynergyAttrId, number>();
  for (const wId of finalBelt) {
    for (const attr of effectiveWeaponSynergyAttrs(wId, finalBelt)) {
      attrCounts.set(attr, (attrCounts.get(attr) ?? 0) + 1);
    }
  }
  const synergyLinks = [...attrCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([attr]) => attr);

  const notes: string[] = [];
  if (armedEvolutionsCount > 0) {
    notes.push(`${armedEvolutionsCount} Evo${armedEvolutionsCount === 1 ? '' : 's'}`);
  }
  if (synergyLinks.length > 0) {
    const labels = synergyLinks.slice(0, 2).map(id => SYNERGY_ATTR_META[id]?.label ?? id);
    notes.push(`Synergy: ${labels.join(', ')}`);
  }
  const suffix = notes.length > 0 ? ` (${notes.join(' · ')})` : '';
  const summary = `Auto-equipped ${finalBelt.length} weapon${finalBelt.length === 1 ? '' : 's'}${suffix}`;

  return {
    save: { ...save, charms: finalBelt, equippedEvolutions: nextEquippedEvos },
    summary,
    synergyLinks,
    armedEvolutionsCount,
    armedEvolution: firstArmedEvo,
  };
};

export type ArmoryQuickFilter = 'all' | 'synergy' | 'hasEvo' | 'equipped' | 'lv2plus';
export type ArmorySortMode = 'shelves' | 'synergy' | 'level' | 'az';
export type SynergyFilterToken = SynergyFilterGroupId | SynergyAttrId;
export type SynergyMatchMode = 'all' | 'any';

export interface ArmoryFilterOptions {
  quick: ArmoryQuickFilter;
  /** Legacy broad role filter kept optional for backwards compatibility */
  role?: WeaponRole | 'all';
  /** Multi-select Armory Synergy filter tokens (25 parent groups and/or 30 granular attrs) */
  synergyFilters?: readonly SynergyFilterToken[];
  /** `'all'` (default) spots bridges matching every selected filter; `'any'` matches union */
  synergyMatchMode?: SynergyMatchMode;
  query: string;
  sort: ArmorySortMode;
}

export interface ArmoryFilterMatch {
  weapon: Weapon;
  /** True when the base weapon itself satisfies the active synergy filter */
  baseMatches: boolean;
  /** Evolution IDs on this weapon that match the active synergy filter */
  matchingEvoIds: string[];
}

/** True when a parent filter group (or any of its granular child nodes) is active in `selected`. */
export const isSynergyGroupActive = (
  selected: readonly SynergyFilterToken[],
  groupId: SynergyFilterGroupId
): boolean => {
  if (selected.includes(groupId)) return true;
  const group = SYNERGY_FILTER_GROUP_MAP[groupId];
  return group ? group.attrs.some(a => selected.includes(a)) : false;
};

/** Toggle a top-level 25-chip (30-node) Synergy filter group (collapsing child sub-chips when turned off). */
export const toggleSynergyFilterGroup = (
  selected: readonly SynergyFilterToken[],
  groupId: SynergyFilterGroupId
): SynergyFilterToken[] => {
  const group = SYNERGY_FILTER_GROUP_MAP[groupId];
  if (!group) return [...selected];
  if (!group.expandable) {
    return selected.includes(groupId)
      ? selected.filter(t => t !== groupId)
      : [...selected, groupId];
  }
  const childSet = new Set<SynergyFilterToken>(group.attrs);
  if (isSynergyGroupActive(selected, groupId)) {
    return selected.filter(t => t !== groupId && !childSet.has(t));
  }
  return [...selected, groupId];
};

/** Toggle a granular sub-chip (`color_orange`, `shape_bolt`, `number_diff`, …) inside an expandable group. */
export const toggleSynergySubAttr = (
  selected: readonly SynergyFilterToken[],
  attr: SynergyAttrId
): SynergyFilterToken[] => {
  const parentGroup = filterGroupForAttr(attr);
  if (selected.includes(attr)) {
    return selected.filter(t => t !== attr);
  }
  const withoutParent = parentGroup ? selected.filter(t => t !== parentGroup) : [...selected];
  return [...withoutParent, attr];
};

/** Switch an expandable group back from specific child sub-chips to matching any child of that group. */
export const selectSynergyGroupAll = (
  selected: readonly SynergyFilterToken[],
  groupId: SynergyFilterGroupId
): SynergyFilterToken[] => {
  const group = SYNERGY_FILTER_GROUP_MAP[groupId];
  if (!group) return [...selected];
  const childSet = new Set<SynergyFilterToken>(group.attrs);
  const cleaned = selected.filter(t => t !== groupId && !childSet.has(t));
  return [...cleaned, groupId];
};

const matchBaseAttrsAndEvos = (
  baseAttrsList: readonly SynergyAttrId[],
  selectedFilters: readonly SynergyFilterToken[],
  weaponEvos: ReturnType<typeof evolutionsForWeapon>
): { matches: boolean; baseMatches: boolean; matchingEvoIds: string[] } => {
  const requiredBuckets: readonly SynergyAttrId[][] = selectedFilters.map(token =>
    token in SYNERGY_FILTER_GROUP_MAP
      ? [...SYNERGY_FILTER_GROUP_MAP[token as SynergyFilterGroupId].attrs]
      : [token as SynergyAttrId]
  );
  const baseAttrs = new Set<SynergyAttrId>(baseAttrsList);
  const evoAttrSets = weaponEvos.map(e => ({ id: e.id, attrs: new Set<SynergyAttrId>(evolutionSynergyAttrs(e)) }));
  const combinedAttrs = new Set<SynergyAttrId>(baseAttrs);
  for (const e of evoAttrSets) {
    for (const a of e.attrs) combinedAttrs.add(a);
  }
  const satisfiesAll = (attrSet: ReadonlySet<SynergyAttrId>): boolean =>
    requiredBuckets.every(bucket => bucket.some(a => attrSet.has(a)));
  const baseMatches = satisfiesAll(baseAttrs);
  const matches = satisfiesAll(combinedAttrs);
  if (!matches) return { matches: false, baseMatches: false, matchingEvoIds: [] };
  const matchingEvoIds = evoAttrSets
    .filter(e => requiredBuckets.some(bucket => bucket.some(a => e.attrs.has(a))))
    .map(e => e.id);
  return { matches: true, baseMatches, matchingEvoIds };
};

/** Match a single weapon (base + its unlocked evolutions) against multi-select Synergy filters (`all` or `any`). */
export const matchArmoryWeaponSynergies = (
  weaponId: string,
  selectedFilters: readonly SynergyFilterToken[],
  matchMode: SynergyMatchMode = 'all',
  unlockedEvoIds?: ReadonlySet<string> | readonly string[],
  beltIds?: readonly string[]
): { matches: boolean; baseMatches: boolean; matchingEvoIds: string[] } => {
  if (selectedFilters.length === 0) {
    return { matches: true, baseMatches: true, matchingEvoIds: [] };
  }
  const unlockedSet: ReadonlySet<string> | null =
    unlockedEvoIds === undefined
      ? null
      : Array.isArray(unlockedEvoIds)
        ? new Set(unlockedEvoIds)
        : (unlockedEvoIds as ReadonlySet<string>);
  const allWeaponEvos = evolutionsForWeapon(weaponId);
  const weaponEvos = unlockedSet ? allWeaponEvos.filter(e => unlockedSet.has(e.id)) : allWeaponEvos;
  const useBeltAwareBase = weaponId === UNDERSTUDY_ID && beltIds !== undefined && beltIds.includes(UNDERSTUDY_ID);
  const dynamicBaseAttrs = useBeltAwareBase ? effectiveWeaponSynergyAttrs(weaponId, beltIds) : null;
  const evalTokens = (tokens: readonly SynergyFilterToken[]) =>
    dynamicBaseAttrs !== null
      ? matchBaseAttrsAndEvos(dynamicBaseAttrs, tokens, weaponEvos)
      : matchWeaponToSynergyFilter(weaponId, tokens, weaponEvos);

  if (matchMode === 'all' || selectedFilters.length === 1) {
    return evalTokens(selectedFilters);
  }
  let matches = false;
  let baseMatches = false;
  const evoSet = new Set<string>();
  for (const token of selectedFilters) {
    const res = evalTokens([token]);
    if (res.matches) {
      matches = true;
      if (res.baseMatches) baseMatches = true;
      for (const eid of res.matchingEvoIds) evoSet.add(eid);
    }
  }
  return { matches, baseMatches, matchingEvoIds: [...evoSet] };
};

/** Shared filter & sort pipeline returning weapons plus unlocked matching evolution IDs for UI highlighting. */
export const filterAndSortArmoryDetailed = (
  save: AdventureSave,
  options: ArmoryFilterOptions
): ArmoryFilterMatch[] => {
  const builds = weaponBuilds(save);
  const charms = fightCharms(save);
  const unlockedEvos = save.unlockedWeaponEvolutions ?? [];
  const unlockedEvoSet = new Set(unlockedEvos);
  const q = options.query.trim().toLowerCase();
  const synergyFilters = options.synergyFilters ?? [];
  const synergyMatchMode: SynergyMatchMode = options.synergyMatchMode ?? 'all';

  const items: ArmoryFilterMatch[] = [];
  for (const id of save.armory) {
    const w = getArmoryWeapon(id, builds);
    if (!w) continue;
    const isEquipped = charms.includes(id);
    const lvl = weaponLevel(save, id);
    const hasSynergyMatch = !isEquipped && charms.length > 0 && beltSynergyOverlapWithOrder(id, charms).length > 0;
    const unlockedWeaponEvos = evolutionsForWeapon(id).filter(e => unlockedEvoSet.has(e.id));
    const hasEvo = unlockedWeaponEvos.length > 0;

    if (options.quick === 'synergy' && !hasSynergyMatch) continue;
    if (options.quick === 'hasEvo' && !hasEvo) continue;
    if (options.quick === 'equipped' && !isEquipped) continue;
    if (options.quick === 'lv2plus' && lvl < 2) continue;
    if (options.role && options.role !== 'all' && weaponRole(id) !== options.role) continue;

    const synMatch = matchArmoryWeaponSynergies(id, synergyFilters, synergyMatchMode, unlockedEvoSet, charms);
    if (!synMatch.matches) continue;

    if (q.length > 0) {
      const synergyText = effectiveWeaponSynergyAttrs(id, charms)
        .map(a => SYNERGY_ATTR_META[a]?.label ?? a)
        .join(' ');
      const unlockedEvoText = unlockedWeaponEvos
        .map(e => `${e.name} ${e.tagline}`)
        .join(' ');
      const hay = `${w.name} ${w.shortDescription} ${w.description} ${weaponRole(id)} ${synergyText} ${unlockedEvoText}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    items.push({
      weapon: w,
      baseMatches: synMatch.baseMatches,
      matchingEvoIds: synMatch.matchingEvoIds,
    });
  }

  if (options.sort === 'shelves') {
    return items;
  }

  return [...items].sort((ma, mb) => {
    const a = ma.weapon;
    const b = mb.weapon;
    if (options.sort === 'az') {
      return a.name.localeCompare(b.name);
    }
    const lvlA = weaponLevel(save, a.id);
    const lvlB = weaponLevel(save, b.id);
    if (options.sort === 'level') {
      return lvlB - lvlA || a.name.localeCompare(b.name);
    }
    // 'synergy': highest unequipped Synergy Graph overlap first, then equipped, then hasEvo, then level, then A-Z
    const eqA = charms.includes(a.id);
    const eqB = charms.includes(b.id);
    const synA = !eqA ? beltSynergyOverlapWithOrder(a.id, charms).length : 0;
    const synB = !eqB ? beltSynergyOverlapWithOrder(b.id, charms).length : 0;
    const rankA = synA > 0 ? 100 + synA : eqA ? 50 : 0;
    const rankB = synB > 0 ? 100 + synB : eqB ? 50 : 0;
    if (rankB !== rankA) return rankB - rankA;
    const evoA = unlockedEvosFor(unlockedEvos, a.id).length > 0 ? 1 : 0;
    const evoB = unlockedEvosFor(unlockedEvos, b.id).length > 0 ? 1 : 0;
    return evoB - evoA || lvlB - lvlA || a.name.localeCompare(b.name);
  });
};

/** Shared filter & sort pipeline for all 60 Armory weapons across Camp and LevelPreview. */
export const filterAndSortArmory = (
  save: AdventureSave,
  options: ArmoryFilterOptions
): Weapon[] => filterAndSortArmoryDetailed(save, options).map(m => m.weapon);
