/** What an item is worth to this build, and what "this build" has to do with it. Measured by `shopExperiment.ts`. */
import type { CharacterName } from '@/types';
import { getLabFighterPassive, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP } from '../catalog';
import { pricedTraits } from '../prices';
import type { LabAttrId } from '../types';

const itemId = (ref: string): string => ref.split(':')[1];

/** What an item has to do with: the traits it feeds and feeds on. */
export const lanesOf = (ref: string): readonly LabAttrId[] => {
  const kind = ref.split(':')[0];
  if (kind === 'craft') return LAB_SHOP_CRAFT_MAP.get(itemId(ref))?.tags ?? [];
  if (kind === 'relic') {
    const relic = LAB_RELIC_MAP.get(itemId(ref));
    return relic ? [...relic.from, ...relic.to] : [];
  }
  return LAB_WEAPON_MAP.get(itemId(ref))?.produces ?? [];
};

/** Is one of them bad for what the other lives on? */
const clash = (aLanes: readonly LabAttrId[], aHurts: readonly LabAttrId[], bLanes: readonly LabAttrId[], bHurts: readonly LabAttrId[]) =>
  aHurts.some(l => bLanes.includes(l)) || bHurts.some(l => aLanes.includes(l));

/**
 * Share of the rest of the build that shares a trait with this item, less the share it clashes with (`prices.ts`); the
 * hero counts as two items.
 */
export const overlapOf = (ref: string, gear: readonly string[], hero: CharacterName): number => {
  const lanes = lanesOf(ref);
  const hurts = pricedTraits(ref);
  if (lanes.length === 0 && hurts.length === 0) return 0;
  const agrees = (theirs: readonly LabAttrId[], theirHurts: readonly LabAttrId[]): number =>
    clash(lanes, hurts, theirs, theirHurts) ? -1 : theirs.some(l => lanes.includes(l)) ? 1 : 0;
  let same = 2 * agrees(getLabFighterPassive(hero).synergies, []);
  let all = 2;
  for (const other of gear) {
    if (other === ref || other.startsWith('evo:') || other.startsWith('craft:')) continue;
    all += 1;
    same += agrees(lanesOf(other), pricedTraits(other));
  }
  return same / all;
};

/** What a shopper knows of a card: the logarithm of what it does to power where it fits badly and where it fits well. */
export interface KnownWorth {
  off: number;
  fit: number;
  /** The share of the build that counts as badly and as well (`overlapOf`). */
  offAt: number;
  fitAt: number;
}

export type WorthTable = Readonly<Record<string, KnownWorth>>;

/** Logarithm of what one more copy would do to power. A card nobody has measured is worth nothing. */
export const expectedWorth = (table: WorthTable, ref: string, gear: readonly string[], hero: CharacterName): number => {
  const known = table[ref];
  if (!known) return 0;
  const width = known.fitAt - known.offAt;
  if (width <= 0.001) return (known.off + known.fit) / 2;
  const at = Math.min(1.3, Math.max(-0.3, (overlapOf(ref, gear, hero) - known.offAt) / width));
  return known.off + (known.fit - known.off) * at;
};
