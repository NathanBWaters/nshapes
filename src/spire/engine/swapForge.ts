/**
 * Starfall Summit — Challenge-Unlocked Swap Forge offer generator & Trophy Blueprint builder.
 *
 * Implements smart-weighted Pick-1-of-3 offers (`synergy_bridge`, 25% `cross_weapon`
 * or `wild_pivot`, and `rhythm`), zero no-ops, reroll exclusion, belt-change validation,
 * and concrete standalone `SummitBlueprint` snapshots via `snapshotBlueprintSwaps`.
 */
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import type {
  AppliedWeaponSwap,
  SummitBlueprint,
  SynergyAttrId,
  WeaponSwapDef,
} from '@/adventure/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { weaponSynergyAttrs } from '@/adventure/data/synergy';
import type { Rng } from '@/adventure/engine/rng';
import {
  appliedSwapFromDef,
  describeWeaponSwapDiff,
  isSwapSpecEligibleForWeapon,
  listCompatibleSwapsForWeapon,
  listCrossWeaponSwapPairs,
  snapshotBlueprintSwaps,
  type CrossWeaponSwapPair,
} from '@/adventure/swaps';
import type { SpireRun, SpireSwapOffer, SpireSwapOfferBucket } from '../types';
import {
  buildSpireWeaponBuilds,
  spireEquippedEvolutions,
  spireHeldWeapons,
} from './bridge';

/** Invisible per-fighter synergy tag affinities (shared with synergy-weighted weapon drafts & Swap Forge). */
export const FIGHTER_WANTED_TAGS: Readonly<Record<CharacterName, readonly SynergyAttrId[]>> = {
  'Orange Tabby': ['destruction', 'vitality'],
  'Sly Fox': ['streaks', 'marks'],
  Corgi: ['field_size', 'destruction'],
  Panda: ['destruction', 'vitality'],
  'Emperor Penguin': ['prism', 'holo'],
  Axolotl: ['echoes', 'burn'],
  'Cairn Turtle': ['board_power', 'field_size'],
  'Ember Tiger': ['burn', 'destruction'],
  'Plump Pig': ['prism', 'holo'],
  'Bandit Raccoon': ['coins', 'marks'],
  'Crafty Platypus': ['holo', 'marks'],
  'Chill Capybara': ['shape_bolt', 'shading'],
  'Sleepy Sloth': ['streaks', 'time'],
  'March Hare': ['time', 'echoes'],
  Monkey: ['board_power', 'holo', 'marks', 'coins', 'sticky', 'hazards'],
};

export interface SwapOfferBucketMeta {
  label: string;
  accent: string;
  paleBg: string;
  icon: IconName;
}

/** Verified ICON_REGISTRY visual metadata for each Swap Forge offer bucket. */
export const SWAP_OFFER_BUCKET_META: Readonly<Record<SpireSwapOfferBucket, SwapOfferBucketMeta>> = {
  synergy_bridge: {
    label: 'SYNERGY BRIDGE',
    accent: '#0F766E',
    paleBg: '#CCFBF1',
    icon: 'lorc/linked-rings',
  },
  cross_weapon: {
    label: 'CROSS-WEAPON SWAP',
    accent: '#B45309',
    paleBg: '#FEF3C7',
    icon: 'lorc/body-swapping',
  },
  wild_pivot: {
    label: 'WILD PIVOT',
    accent: '#6D28D9',
    paleBg: '#EDE9FE',
    icon: 'delapouite/rolling-dices',
  },
  rhythm: {
    label: 'RHYTHM SWAP',
    accent: '#1D4ED8',
    paleBg: '#DBEAFE',
    icon: 'delapouite/metronome',
  },
};

export const CROSS_WEAPON_OFFER_CHANCE = 0.25;

type SwapForgeRunSlice = Pick<
  SpireRun,
  'weapons' | 'weaponLevels' | 'fighter' | 'equippedEvolutions' | 'unlockedEvolutions' | 'weaponSwaps'
>;

interface ScoredSingleCandidate {
  id: string;
  weaponId: string;
  def: WeaponSwapDef;
  swap: AppliedWeaponSwap;
  addedSynergies: SynergyAttrId[];
  synergyOverlap: SynergyAttrId[];
  bridgeScore: number;
  pivotScore: number;
  rhythmScore: number;
  isRhythm: boolean;
  isWildPivot: boolean;
}

const sameSwapApplied = (
  existing: AppliedWeaponSwap | undefined,
  candidate: AppliedWeaponSwap
): boolean => {
  if (!existing) return false;
  if (existing.swapId === candidate.swapId) return true;
  try {
    return JSON.stringify(existing.payload) === JSON.stringify(candidate.payload);
  } catch {
    return false;
  }
};

const isDiffMeaningful = (
  weaponId: string,
  swap: AppliedWeaponSwap,
  evoId: string | undefined,
  builds: ReturnType<typeof buildSpireWeaponBuilds>
): boolean => {
  const diff = describeWeaponSwapDiff(weaponId, swap, { evoId, builds });
  if (!diff) return false;
  const before = diff.beforePhrase.trim();
  const after = diff.afterPhrase.trim();
  if (!before || !after || before === after) return false;
  return diff.beforeText.trim() !== diff.afterText.trim();
};

const isRhythmDef = (def: WeaponSwapDef): boolean => {
  if (def.forgeBucket === 'efficiency') return true;
  if (def.payload.slot === 'base_trigger') {
    return def.payload.spec.trigger.on === 'everyNthSet';
  }
  if (def.payload.slot === 'evo_condition') {
    if (def.payload.mode === 'reduce_target') return true;
    const kind = def.payload.condition?.kind;
    return kind === 'clean_streak' || kind === 'quick_sets';
  }
  return false;
};

const pickWeightedTop = <T extends { score: number }>(
  entries: readonly T[],
  rng: Rng,
  topK = 5
): T | null => {
  if (entries.length === 0) return null;
  const sorted = [...entries].sort((a, b) => b.score - a.score).slice(0, topK);
  let total = 0;
  for (const e of sorted) total += Math.max(0.25, e.score);
  let cursor = rng.next() * total;
  for (const e of sorted) {
    cursor -= Math.max(0.25, e.score);
    if (cursor <= 0) return e;
  }
  return sorted[sorted.length - 1];
};

const toSingleOffer = (
  cand: ScoredSingleCandidate,
  bucket: Exclude<SpireSwapOfferBucket, 'cross_weapon'>
): SpireSwapOffer => ({
  id: cand.id,
  bucket,
  weaponId: cand.weaponId,
  swap: cand.swap,
  ...(cand.synergyOverlap.length > 0 ? { synergyOverlap: cand.synergyOverlap } : {}),
});

const toCrossWeaponOffer = (
  pair: CrossWeaponSwapPair,
  beltOverlap: SynergyAttrId[]
): SpireSwapOffer => ({
  id: pair.id,
  bucket: 'cross_weapon',
  weaponId: pair.weaponAId,
  swap: pair.swapA,
  partnerWeaponId: pair.weaponBId,
  partnerSwap: pair.swapB,
  ...(beltOverlap.length > 0 ? { synergyOverlap: beltOverlap } : {}),
});

/**
 * Pure validity check for an existing `SpireSwapOffer` against the run's current belt.
 * Used when pruning stale offers after weapon replacement or hydrating saved runs.
 */
export const isSpireSwapOfferValid = (
  run: Pick<SpireRun, 'weapons' | 'weaponLevels' | 'equippedEvolutions' | 'unlockedEvolutions'>,
  offer: SpireSwapOffer
): boolean => {
  if (!offer || typeof offer.id !== 'string' || !offer.id) return false;
  if (!run.weapons.includes(offer.weaponId)) return false;
  if (!offer.swap || offer.swap.weaponId !== offer.weaponId) return false;
  const builds = buildSpireWeaponBuilds({ weaponLevels: run.weaponLevels });
  const equippedEvos = spireEquippedEvolutions(run);
  const evoA = offer.swap.evoId ?? equippedEvos[offer.weaponId];

  if (
    !isSwapSpecEligibleForWeapon(offer.weaponId, offer.swap.payload, {
      evoId: evoA,
      builds,
      allowCadenceDonors: true,
    })
  ) {
    return false;
  }
  if (!isDiffMeaningful(offer.weaponId, offer.swap, evoA, builds)) return false;

  if (offer.bucket === 'cross_weapon' || offer.partnerWeaponId || offer.partnerSwap) {
    if (!offer.partnerWeaponId || !offer.partnerSwap) return false;
    if (offer.partnerWeaponId === offer.weaponId) return false;
    if (!run.weapons.includes(offer.partnerWeaponId)) return false;
    if (offer.partnerSwap.weaponId !== offer.partnerWeaponId) return false;
    const evoB = offer.partnerSwap.evoId ?? equippedEvos[offer.partnerWeaponId];
    if (
      !isSwapSpecEligibleForWeapon(offer.partnerWeaponId, offer.partnerSwap.payload, {
        evoId: evoB,
        builds,
        allowCadenceDonors: true,
      })
    ) {
      return false;
    }
    if (!isDiffMeaningful(offer.partnerWeaponId, offer.partnerSwap, evoB, builds)) return false;
  }

  return true;
};

/**
 * Deterministically roll up to 3 distinct, non-noop Swap Forge offers for the climber's belt:
 *  - Offer 1 (`synergy_bridge`): highest synergy overlap with other held weapons & fighter affinities
 *  - Offer 2 (`cross_weapon` 25% when belt has >= 2 weapons & legal pairs exist, else `wild_pivot`)
 *  - Offer 3 (`rhythm`): clean deterministic cadence / efficiency swap (fallback to best distinct swap)
 *
 * Rerolls pass previously shown offer IDs in `excludeIds` so fresh offers are always preferred first.
 */
export const rollSpireSwapOffers = (
  run: SwapForgeRunSlice,
  rng: Rng,
  excludeIds?: ReadonlySet<string>
): SpireSwapOffer[] => {
  if (!run.weapons || run.weapons.length === 0) return [];

  const builds = buildSpireWeaponBuilds({ weaponLevels: run.weaponLevels });
  const equippedEvos = spireEquippedEvolutions(run);
  const fighterWanted = new Set<SynergyAttrId>(FIGHTER_WANTED_TAGS[run.fighter] ?? []);

  // Build per-weapon synergy attribute sets across held belt weapons
  const attrsByWeapon = new Map<string, Set<SynergyAttrId>>();
  const beltAttrs = new Set<SynergyAttrId>();
  for (const wid of run.weapons) {
    const set = new Set<SynergyAttrId>(weaponSynergyAttrs(wid));
    const evoId = equippedEvos[wid];
    if (evoId) {
      for (const t of getWeaponEvolution(evoId)?.synergyTags ?? []) set.add(t);
    }
    const activeSwap = run.weaponSwaps?.[wid];
    if (activeSwap) {
      const activeDiff = describeWeaponSwapDiff(wid, activeSwap, { evoId, builds });
      for (const t of activeDiff?.addedSynergies ?? []) set.add(t);
    }
    attrsByWeapon.set(wid, set);
    for (const t of set) beltAttrs.add(t);
  }

  // Collect all valid single-weapon candidates across held weapons
  const allSingles: ScoredSingleCandidate[] = [];
  for (const wid of run.weapons) {
    const evoId = equippedEvos[wid];
    const existingSwap = run.weaponSwaps?.[wid];
    const otherBeltAttrs = new Set<SynergyAttrId>();
    for (const [otherId, set] of attrsByWeapon.entries()) {
      if (otherId === wid) continue;
      for (const t of set) otherBeltAttrs.add(t);
    }

    const eligibleDefs = listCompatibleSwapsForWeapon(wid, {
      evoId,
      builds,
      allowCadenceDonors: true,
    });

    for (const def of eligibleDefs) {
      const swap = appliedSwapFromDef(def, wid, evoId, 'summit_forge');
      if (sameSwapApplied(existingSwap, swap)) continue;

      const diff = describeWeaponSwapDiff(wid, swap, { evoId, builds });
      if (!diff) continue;
      const before = diff.beforePhrase.trim();
      const after = diff.afterPhrase.trim();
      if (!before || !after || before === after || diff.beforeText.trim() === diff.afterText.trim()) {
        continue;
      }

      const addedSynergies = [...new Set(diff.addedSynergies)];
      const otherOverlap = addedSynergies.filter(a => otherBeltAttrs.has(a));
      const fighterOverlap = addedSynergies.filter(a => fighterWanted.has(a));
      const synergyOverlap = [...new Set([...otherOverlap, ...fighterOverlap])];
      const opensNewNode = addedSynergies.some(a => !beltAttrs.has(a));
      const unswappedBonus = existingSwap ? 0 : 1.5;

      const bridgeScore =
        1 +
        otherOverlap.length * 4.5 +
        fighterOverlap.length * 3.5 +
        (def.forgeBucket === 'synergy_bridge' ? 2 : 0) +
        (def.slot === 'evo_rule' ? 1.5 : 0) +
        unswappedBonus;

      const pivotScore =
        1 +
        (opensNewNode ? 5 : 0) +
        (def.forgeBucket === 'wild_pivot' ? 3.5 : 0) +
        (def.slot === 'evo_rule' ? 2.5 : 0) +
        (swap.powerScalePct === 200 ? 2 : 0) +
        unswappedBonus;

      const rhythm = isRhythmDef(def);
      const rhythmScore =
        1 +
        (rhythm ? 6 : 0) +
        (def.payload.slot === 'evo_condition' && def.payload.mode === 'reduce_target' ? 2.5 : 0) +
        (def.payload.slot === 'base_trigger' && def.payload.spec.trigger.on === 'everyNthSet' ? 2 : 0) +
        unswappedBonus;

      allSingles.push({
        id: `${wid}::${def.id}`,
        weaponId: wid,
        def,
        swap,
        addedSynergies,
        synergyOverlap,
        bridgeScore,
        pivotScore,
        rhythmScore,
        isRhythm: rhythm,
        isWildPivot: opensNewNode || def.forgeBucket === 'wild_pivot' || def.slot === 'evo_rule',
      });
    }
  }

  // Collect all valid Cross-Weapon Swap pairs when holding >= 2 weapons
  const allCrossPairs: { pair: CrossWeaponSwapPair; overlap: SynergyAttrId[]; score: number }[] = [];
  if (run.weapons.length >= 2) {
    for (const pair of listCrossWeaponSwapPairs(run.weapons, equippedEvos, builds)) {
      const existingA = run.weaponSwaps?.[pair.weaponAId];
      const existingB = run.weaponSwaps?.[pair.weaponBId];
      if (sameSwapApplied(existingA, pair.swapA) && sameSwapApplied(existingB, pair.swapB)) {
        continue;
      }
      if (
        !isDiffMeaningful(pair.weaponAId, pair.swapA, pair.swapA.evoId ?? equippedEvos[pair.weaponAId], builds) ||
        !isDiffMeaningful(pair.weaponBId, pair.swapB, pair.swapB.evoId ?? equippedEvos[pair.weaponBId], builds)
      ) {
        continue;
      }
      const overlap = [...new Set(pair.addedSynergies.filter(a => beltAttrs.has(a) || fighterWanted.has(a)))];
      const unswappedPairBonus = (!existingA ? 1.5 : 0) + (!existingB ? 1.5 : 0);
      allCrossPairs.push({
        pair,
        overlap,
        score: 2 + overlap.length * 2.5 + (pair.exchange === 'base_triggers' ? 1.5 : 1) + unswappedPairBonus,
      });
    }
  }

  if (allSingles.length === 0 && allCrossPairs.length === 0) return [];

  const excluded = excludeIds ?? new Set<string>();
  const freshSingles = allSingles.filter(c => !excluded.has(c.id));
  const freshCross = allCrossPairs.filter(c => !excluded.has(c.pair.id));

  const chosenOffers: SpireSwapOffer[] = [];
  const chosenIds = new Set<string>();
  const usedWeapons = new Set<string>();

  const pickSingle = (
    bucket: Exclude<SpireSwapOfferBucket, 'cross_weapon'>,
    filterFn: (c: ScoredSingleCandidate) => boolean,
    scoreFn: (c: ScoredSingleCandidate) => number
  ): SpireSwapOffer | null => {
    const tryPools = [freshSingles, allSingles];
    for (const pool of tryPools) {
      const eligible = pool.filter(c => !chosenIds.has(c.id) && filterFn(c));
      if (eligible.length === 0) continue;
      // Prefer spreading offers across distinct belt weapons when possible
      const distinctWeaponPool = eligible.filter(c => !usedWeapons.has(c.weaponId));
      const activePool = distinctWeaponPool.length > 0 ? distinctWeaponPool : eligible;
      const picked = pickWeightedTop(
        activePool.map(c => ({ cand: c, score: scoreFn(c) })),
        rng,
        5
      );
      if (picked) {
        chosenIds.add(picked.cand.id);
        usedWeapons.add(picked.cand.weaponId);
        return toSingleOffer(picked.cand, bucket);
      }
    }
    return null;
  };

  // Offer 1: Synergy Bridge
  const offer1 =
    pickSingle('synergy_bridge', c => c.synergyOverlap.length > 0, c => c.bridgeScore) ??
    pickSingle('synergy_bridge', c => c.def.forgeBucket === 'synergy_bridge', c => c.bridgeScore) ??
    pickSingle('synergy_bridge', () => true, c => c.bridgeScore);
  if (offer1) chosenOffers.push(offer1);

  // Offer 2: Cross-Weapon Swap (25% when belt >= 2 and pairs exist) OR Wild Pivot
  let offer2: SpireSwapOffer | null = null;
  const crossPool = freshCross.length > 0 ? freshCross : allCrossPairs;
  const availableCross = crossPool.filter(c => !chosenIds.has(c.pair.id));
  if (run.weapons.length >= 2 && availableCross.length > 0 && rng.next() < CROSS_WEAPON_OFFER_CHANCE) {
    const pickedCross = pickWeightedTop(availableCross, rng, 5);
    if (pickedCross) {
      chosenIds.add(pickedCross.pair.id);
      usedWeapons.add(pickedCross.pair.weaponAId);
      usedWeapons.add(pickedCross.pair.weaponBId);
      offer2 = toCrossWeaponOffer(pickedCross.pair, pickedCross.overlap);
    }
  }
  if (!offer2) {
    offer2 =
      pickSingle('wild_pivot', c => c.isWildPivot, c => c.pivotScore) ??
      pickSingle('wild_pivot', () => true, c => c.pivotScore);
  }
  if (offer2) chosenOffers.push(offer2);

  // Offer 3: Rhythm Swap (deterministic tempo/efficiency), with clean fallback if belt has none
  const offer3 =
    pickSingle('rhythm', c => c.isRhythm, c => c.rhythmScore) ??
    pickSingle('rhythm', () => true, c => c.rhythmScore);
  if (offer3) chosenOffers.push(offer3);

  // Top up up to 3 distinct offers if Cross-Weapon pairs can fill a sparse 1-2 offer belt
  if (chosenOffers.length < 3 && allCrossPairs.length > 0) {
    const remainingCross = [...freshCross, ...allCrossPairs].filter(c => !chosenIds.has(c.pair.id));
    for (const c of remainingCross) {
      if (chosenOffers.length >= 3) break;
      if (chosenIds.has(c.pair.id)) continue;
      chosenIds.add(c.pair.id);
      chosenOffers.push(toCrossWeaponOffer(c.pair, c.overlap));
    }
  }

  return chosenOffers.slice(0, 3);
};

/**
 * Create a self-contained Trophy `SummitBlueprint` from a held, swapped Summit weapon
 * (flattening Cross-Weapon swaps via `snapshotBlueprintSwaps` so zero partner refs dangle).
 */
export const buildSummitBlueprintFromRun = (
  run: SpireRun,
  weaponId: string,
  now = Date.now()
): SummitBlueprint | null => {
  if (!run.weapons.includes(weaponId)) return null;
  const baseWeapon = getArmoryWeapon(weaponId);
  if (!baseWeapon) return null;
  const equippedEvos = spireEquippedEvolutions(run);
  const concreteSwaps = snapshotBlueprintSwaps(
    weaponId,
    run.weaponSwaps,
    spireHeldWeapons(run),
    equippedEvos
  );
  if (concreteSwaps.length === 0) return null;

  const primary = concreteSwaps[0];
  const evoId = primary.evoId ?? equippedEvos[weaponId];
  const actCleared =
    run.phase === 'victory' ? Math.max(1, run.act) : Math.max(1, run.stats.bossesWon || run.act);
  const wonClimb = run.phase === 'victory' || run.stats.bossesWon >= 1;

  return {
    id: `bp:${weaponId}:${run.seed}:${now}`,
    weaponId,
    name: `${primary.label} ${baseWeapon.name}`,
    swaps: concreteSwaps,
    ...(evoId ? { evoId } : {}),
    provenance: {
      fighter: run.fighter,
      ascension: Math.max(0, Math.floor(run.ascension)),
      actCleared,
      wonClimb,
      seed: run.seed,
      savedAt: now,
    },
  };
};
