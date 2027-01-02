/**
 * What a card costs the builds it was not made for.
 *
 * A card with no price is right for everybody, and a Shop full of those is not a choice (`npm run balance`: a shopper who
 * ignored their build did as well as one who followed it). So a strong card takes something away that another build
 * lives on. In the right build the price is nothing, or even fits how you play.
 *
 * This table is the only place a price is a number. The engine takes it (`engine.ts`), the card says it
 * (`itemBullets.ts`) and the balance bot weighs it (`balance/itemWorth.ts`). A weapon that is evolved has paid its price.
 */
import type { LabAttrId } from './types';

/** Damage that comes from one kind of effect. */
export type PricedLane = 'laser' | 'blast' | 'fire' | 'ricochet' | 'echo';

/** Matches that pay. */
export type PricedSet =
  /** Not a fast Match: over the fast-Match window (8s on 2–3 traits, 12s on 4 traits). */
  | 'slower'
  /** Under 4 seconds. */
  | 'rushed'
  | 'rainbow'
  /** Made by hand: Echoes do not pay. */
  | 'made'
  /** Against a foe that is not an Elite or a Boss. */
  | 'small_foe'
  /** Every one. */
  | 'any';

export type LabPrice =
  | { kind: 'lane'; lane: PricedLane; pct: number }
  | { kind: 'crit'; pct: number }
  | { kind: 'set'; when: PricedSet; pct: number };

export const LAB_PRICES: Readonly<Record<string, LabPrice>> = {
  // Weapons
  'weapon:aegis-ward': { kind: 'crit', pct: 20 },
  'weapon:echo-stone': { kind: 'set', when: 'made', pct: 20 },
  'weapon:proximity-mine': { kind: 'lane', lane: 'ricochet', pct: 50 },
  'weapon:sniper-lens': { kind: 'lane', lane: 'blast', pct: 50 },
  'weapon:oil-canister': { kind: 'lane', lane: 'laser', pct: 50 },
  'weapon:magnet': { kind: 'lane', lane: 'fire', pct: 50 },
  'weapon:mirror-splitter': { kind: 'lane', lane: 'blast', pct: 50 },
  'weapon:card-lasso': { kind: 'lane', lane: 'fire', pct: 50 },
  'weapon:war-drum': { kind: 'set', when: 'slower', pct: 20 },
  'weapon:twin-seed': { kind: 'set', when: 'rainbow', pct: 30 },
  'weapon:bowling-ball': { kind: 'lane', lane: 'echo', pct: 50 },
  'weapon:blast-powder': { kind: 'lane', lane: 'laser', pct: 50 },
  // Items
  'relic:lightning-tail': { kind: 'set', when: 'slower', pct: 25 },
  'relic:tempo-engine': { kind: 'set', when: 'slower', pct: 20 },
  'relic:power-nap': { kind: 'set', when: 'rushed', pct: 25 },
  'relic:clarity-lens': { kind: 'set', when: 'any', pct: 20 },
  'relic:silver-bullet': { kind: 'set', when: 'small_foe', pct: 15 },
  'relic:mirror-echo': { kind: 'set', when: 'rainbow', pct: 25 },
  'relic:crit-echo': { kind: 'lane', lane: 'laser', pct: 50 },
  'relic:crit-shrapnel': { kind: 'lane', lane: 'ricochet', pct: 50 },
  'relic:eternal-flame': { kind: 'lane', lane: 'blast', pct: 50 },
  'relic:mark-dominion': { kind: 'lane', lane: 'echo', pct: 50 },
  'relic:prism-shard': { kind: 'lane', lane: 'fire', pct: 50 },
  'relic:kinetic-coil': { kind: 'lane', lane: 'echo', pct: 50 },
  'relic:golden-catalyst': { kind: 'crit', pct: 15 },
  'relic:aegis-nova': { kind: 'crit', pct: 25 },
  'relic:razor-links': { kind: 'lane', lane: 'laser', pct: 50 },
  'relic:powder-purse': { kind: 'lane', lane: 'laser', pct: 50 },
  'relic:coin-beam': { kind: 'lane', lane: 'blast', pct: 50 },
  'relic:gilded-ember': { kind: 'lane', lane: 'ricochet', pct: 50 },
  'relic:super-ball': { kind: 'lane', lane: 'blast', pct: 50 },
  'relic:prism-chrysalis': { kind: 'lane', lane: 'fire', pct: 50 },
  'relic:union-scorched-alley': { kind: 'lane', lane: 'laser', pct: 50 },
  'relic:union-accordion-grid': { kind: 'lane', lane: 'echo', pct: 50 },
  'relic:union-mural-master': { kind: 'set', when: 'rainbow', pct: 25 },
  'relic:union-gilded-dragon': { kind: 'lane', lane: 'fire', pct: 50 },
  'relic:union-gilded-canvas': { kind: 'set', when: 'rainbow', pct: 25 },
  'relic:union-avalanche-peak': { kind: 'lane', lane: 'laser', pct: 50 },
};

/**
 * The other side of a price: "all your Blasts hit harder". It pays a build that lives on one kind of effect and nobody
 * else, which "+45% Blast chance" does not: a chance is worth the same to everybody. With `each` it counts for every
 * weapon and item that says the word (`LAB_LANE_CARDS`), itself too, so the fifth Blast card is worth more than the first.
 */
export const LAB_LANE_GIFTS: Readonly<Record<string, readonly { lane: PricedLane; pct: number; each?: true }[]>> = {
  'relic:copper-coil': [{ lane: 'blast', pct: 50, each: true }],
  'relic:prism-shard': [{ lane: 'laser', pct: 50, each: true }],
  'relic:bouncer-pin': [{ lane: 'ricochet', pct: 65, each: true }],
  'relic:optic-focus': [{ lane: 'laser', pct: 40, each: true }],
  'relic:inferno-core': [{ lane: 'fire', pct: 75, each: true }],
  'relic:cramped-dynamite': [{ lane: 'blast', pct: 110 }, { lane: 'fire', pct: 110 }],
  'relic:super-ball': [{ lane: 'ricochet', pct: 75 }],
  'relic:high-tide': [{ lane: 'echo', pct: 20, each: true }],
};

/**
 * Hearts a card takes for the rest of the climb. A price is only a price when it can be paid: a card that would take your
 * last heart is not offered, and cannot be bought (`canPayHearts`).
 */
export const LAB_HEART_PRICES: Readonly<Record<string, number>> = {
  'relic:loaded-dice': 1,
  'relic:devils-bargain': 1,
  'relic:glass-lance': 1,
  'relic:harvest-scythe': 1,
  'relic:clean-floor': 1,
  'relic:jackpot-crown': 2,
  'relic:glass-furnace': 3,
  'relic:executioners-crown': 4,
};

/** Hearts a Dare can take from you on the next floor. */
const DARE_RISKS: Readonly<Record<string, number>> = { bombed_chest: 1 };
/** Glass Vow leaves you this many for a floor: with no more than that to begin with, it would cost nothing. */
export const GLASS_VOW_HEARTS = 2;

/** Hearts a Roll costs for each Bone Dice. */
export const BONE_DICE_HEARTS = 1;

interface Hearts { hearts: number; maxHearts: number }

export const heartPrice = (kind: string, itemId: string): number => LAB_HEART_PRICES[`${kind}:${itemId}`] ?? 0;

/** Can this be paid, with a heart left to live on? `extra`: hearts paid on top (Orange Tabby). */
export const canPayHearts = (run: Hearts, kind: string, itemId: string, extra = 0): boolean => {
  if (kind === 'dare') {
    return run.hearts > extra + (itemId === 'glass_vow' ? GLASS_VOW_HEARTS : DARE_RISKS[itemId] ?? 0);
  }
  const price = heartPrice(kind, itemId) + extra;
  return price === 0 || run.hearts > price;
};

/** A heart paid is gone all climb: one you have, and the place it was in. */
export const payHearts = <T extends Hearts>(run: T, price: number): Hearts => ({
  hearts: run.hearts - price,
  maxHearts: run.maxHearts - price,
});

/** What is known about a Set when its price is asked. */
export interface PricedSetFacts {
  fast: boolean;
  waitedMs: number;
  rainbow: boolean;
  bigFoe: boolean;
  isEcho: boolean;
}

export const RUSHED_MS = 4000;

export const setPays = (when: PricedSet, set: PricedSetFacts): boolean => {
  switch (when) {
    case 'slower':
      return !set.fast;
    case 'rushed':
      return set.waitedMs < RUSHED_MS;
    case 'rainbow':
      return set.rainbow;
    case 'made':
      return !set.isEcho;
    case 'small_foe':
      return !set.bigFoe;
    case 'any':
      return true;
  }
};

/** Traits a build lives on that this card is bad for, so the balance bot can tell a wrong build from a right one. */
export const pricedTraits = (ref: string): readonly LabAttrId[] => {
  const price = LAB_PRICES[ref];
  if (!price) return [];
  if (price.kind === 'lane') return [price.lane];
  if (price.kind === 'crit') return ['crit'];
  return price.when === 'slower' ? [] : price.when === 'rushed' ? ['streak'] : price.when === 'rainbow' ? ['rainbow'] : [];
};
