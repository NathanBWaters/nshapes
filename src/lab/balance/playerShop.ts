/**
 * How real people shop, measured from recorded climbs (`npm run balance:fit-player`, `scripts/player-fit/`).
 *
 * Between two recorded floors a visit can be rebuilt action by action, and proven right by the random state it ends in.
 * What that showed (v0.1.491 to 502): people buy about a third of what they can pay for, whatever it says about their
 * hero, and spend the rest on Rolls. They buy the second copy of a weapon when they can also pay to fuse the two. And they
 * see what an evolution, and less clearly a card, would change in the next fight. The rules of thumb of `simBot.ts` buy much more and Roll much less,
 * which made the simulated player a third too strong.
 *
 * The same features are used to fit and to play, so the two cannot drift apart. The fit runs this file inside
 * older versions of the game: import only what those have too.
 */
import type { LabRunState, LabShopOffer } from '../types';
import { LAB_SELF_FUSE_FEE } from '../unions';
import FIT from './playerFit.json';

export const PLAYER_SHOP = FIT.shop;

export const BUY_FEATURES = [
  'weapon', 'item', 'craft', 'dare', 'price', 'rare', 'legendary', 'signature', 'owned', 'lockedBefore', 'stronger',
] as const;
/** A second copy of a weapon is bought to fuse the two: `copyAndFee` when the fee is still there after paying, `copyNoFee` when not. */
export const BASKET_FEATURES = ['coinsLeft', 'threeOrMore', 'copyAndFee', 'copyNoFee'] as const;
export const ROLL_FEATURES = ['always', 'coinsLeft', 'boughtNothing', 'rollsSoFar', 'freeRoll'] as const;
export const LOCK_FEATURES = ['always', 'tooExpensive', 'rareOrBetter', 'synergy'] as const;

type Shopper = Pick<LabRunState, 'weapons' | 'relics'>;
/** How much stronger the next fight gets (`strengthNow.ts`), so that one freak card is not worth a hundred others. */
export const clampGain = (gain: number): number => Math.max(-1.5, Math.min(1.5, gain));
/** How often the simulated player tries a card or an evolution in their head. */
export const TRIES = [1_000_003, 2_000_006, 3_000_009, 4_000_012];
/** People think longer about an evolution than about one of ten cards. */
export const SHOP_TRIES = 2;

/** `stronger`: ln(strength with the card ÷ without it). */
export const buyFeatures = (run: Shopper, offer: LabShopOffer, stronger: number): number[] => [
  +(offer.kind === 'weapon'),
  +(offer.kind === 'relic'),
  +(offer.kind === 'craft'),
  +(offer.kind === 'dare'),
  offer.price / 20,
  +(offer.rarity === 3),
  +(offer.rarity === 4),
  +Boolean(offer.signature),
  +(run.weapons.includes(offer.itemId) || run.relics.includes(offer.itemId)),
  +Boolean(offer.locked),
  clampGain(stronger),
];

const lnCoins = (coins: number): number => Math.log1p(Math.max(0, coins) / 10);

export const basketFeatures = (coinsLeft: number, bought: number, hasCopy: boolean, feePaid: boolean): number[] => {
  const canFuse = feePaid || coinsLeft >= LAB_SELF_FUSE_FEE;
  return [lnCoins(coinsLeft), +(bought >= 3), +(hasCopy && canFuse), +(hasCopy && !canFuse)];
};

export const rollFeatures = (coinsLeft: number, bought: number, rollsSoFar: number, free: boolean): number[] => [
  1, lnCoins(coinsLeft), +(bought === 0), Math.min(4, rollsSoFar) / 2, +free,
];

export const lockFeatures = (offer: LabShopOffer, coins: number): number[] => [
  1, +(offer.price > coins), +(offer.rarity >= 3), +Boolean(offer.synergyCallout),
];

export interface Basket {
  /** Places in the list of what can be bought. */
  picks: number[];
  cost: number;
}

/** Every handful of offers that can be paid for together, nothing at all included. */
export const affordableBaskets = (costs: readonly number[], coins: number, weaponsFit: (picks: readonly number[]) => boolean): Basket[] => {
  const out: Basket[] = [];
  for (let mask = 0; mask < 1 << costs.length; mask++) {
    const picks = costs.map((_, i) => i).filter(i => mask & (1 << i));
    const cost = picks.reduce((sum, i) => sum + costs[i], 0);
    if (cost <= coins && weaponsFit(picks)) out.push({ picks, cost });
  }
  return out;
};

const [WEAPON, OWNED] = [BUY_FEATURES.indexOf('weapon'), BUY_FEATURES.indexOf('owned')];

/** What makes a basket attractive: the sum of what is in it, and what is left in the purse. On a full `belt` the price has the fee in it. */
export const basketRow = (offers: readonly number[][], basket: Basket, coins: number, belt: number): number[] => {
  const sum = BUY_FEATURES.map((_, f) => basket.picks.reduce((s, i) => s + offers[i][f], 0));
  const hasCopy = basket.picks.some(i => offers[i][WEAPON] && offers[i][OWNED]);
  return [...sum, ...basketFeatures(coins - basket.cost, basket.picks.length, hasCopy, belt <= 0)];
};

export const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((sum, x, i) => sum + x * b[i], 0);
export const chance = (weights: readonly number[], row: readonly number[], more = 0): number => 1 / (1 + Math.exp(-dot(weights, row) - more));

export const drawFrom = (scores: readonly number[], rng: () => number): number => {
  const top = Math.max(...scores);
  const odds = scores.map(s => Math.exp(s - top));
  let left = rng() * odds.reduce((a, b) => a + b, 0);
  for (let i = 0; i < odds.length; i++) {
    left -= odds[i];
    if (left <= 0) return i;
  }
  return odds.length - 1;
};
