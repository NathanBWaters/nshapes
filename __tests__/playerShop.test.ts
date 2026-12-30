/** The simulated shopper is fitted on real Shops: does the fit find what is there, and does the shopper play by the rules? */
import { createLabRunForFighter } from '@/lab/engine';
import FIT from '@/lab/balance/playerFit.json';
import {
  affordableBaskets, BASKET_FEATURES, basketRow, BUY_FEATURES, chance, drawFrom, LOCK_FEATURES, PLAYER_SHOP, ROLL_FEATURES,
} from '@/lab/balance/playerShop';
import { strengthGains } from '@/lab/balance/strengthNow';
import { configForStyle, playStyle } from '@/lab/balance/styles';
import { simulateSummitPeakRun } from '@/lab/balance/simBot';
import { fitChoices, scoreChoices, scoreUnseen, type Choice } from '../scripts/player-fit/logit';

/** The same random numbers every time. */
const makeRng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** People who choose by `taste` among four things that differ in two ways. */
const shopsOf = (taste: readonly number[], count: number, seed: number): Choice[] => {
  const rng = makeRng(seed);
  return Array.from({ length: count }, (_, i) => {
    const options = Array.from({ length: 4 }, () => [rng() * 2 - 1, rng() * 2 - 1]);
    return { group: `climb ${i % 40}`, options, chosen: drawFrom(options.map(o => o[0] * taste[0] + o[1] * taste[1]), rng) };
  });
};

describe('the fit', () => {
  it('finds the taste that made the choices', () => {
    const [a, b] = fitChoices(shopsOf([2, -1], 3000, 7));
    expect(Math.abs(a - 2)).toBeLessThan(0.2);
    expect(Math.abs(b + 1)).toBeLessThan(0.2);
  });

  it('beats a guess on climbs it has not seen when there is a taste, and not when there is none', () => {
    const guess = Math.log(1 / 4);
    expect(scoreUnseen(shopsOf([2, -1], 400, 11))).toBeGreaterThan(guess + 0.1);
    const noTaste = shopsOf([0, 0], 400, 13);
    expect(scoreUnseen(noTaste)).toBeLessThan(guess + 0.01);
    // On what it has seen it always looks at least as good: that is why the unseen score is the one that counts.
    expect(scoreChoices(noTaste, fitChoices(noTaste))).toBeGreaterThanOrEqual(scoreUnseen(noTaste));
  });
});

describe('the fitted shopper', () => {
  it('has one number for each thing it looks at', () => {
    expect(PLAYER_SHOP.basket).toHaveLength(BUY_FEATURES.length + BASKET_FEATURES.length);
    expect(PLAYER_SHOP.roll).toHaveLength(ROLL_FEATURES.length);
    expect(PLAYER_SHOP.lock).toHaveLength(LOCK_FEATURES.length);
    for (const x of [...PLAYER_SHOP.basket, ...PLAYER_SHOP.roll, ...PLAYER_SHOP.lock]) expect(Number.isFinite(x)).toBe(true);
    expect(FIT.shop).toBe(PLAYER_SHOP);
  });

  it('only thinks of what the coins and the weapon slots allow, nothing at all included', () => {
    const baskets = affordableBaskets([5, 8, 12], 14, picks => !(picks.includes(0) && picks.includes(1)));
    expect(baskets.map(b => b.picks)).toEqual([[], [0], [1], [2]]);
    expect(affordableBaskets([5, 8], 0, () => true)).toEqual([{ picks: [], cost: 0 }]);
    expect(basketRow([BUY_FEATURES.map(() => 1), BUY_FEATURES.map(() => 2)], { picks: [0, 1], cost: 13 }, 14, 1).slice(0, BUY_FEATURES.length))
      .toEqual(BUY_FEATURES.map(() => 3));
  });

  it('draws by the odds and calls an even choice even', () => {
    const rng = makeRng(3);
    let first = 0;
    for (let i = 0; i < 4000; i++) if (drawFrom([Math.log(3), 0], rng) === 0) first += 1;
    expect(first / 4000).toBeCloseTo(0.75, 1);
    expect(chance([0, 0], [1, 5])).toBe(0.5);
  });

  it('asks how strong the build is with the same luck, so changing nothing gains nothing', () => {
    const run = createLabRunForFighter('Panda', 5);
    expect(strengthGains(run, [run, null], 2)[0]).toBe(0);
  });
});

describe('every kind of player', () => {
  it('plays a whole climb the same way twice', () => {
    const climb = () => simulateSummitPeakRun('Panda', 77, { difficulty: 'standard', ...configForStyle(playStyle('typical'), 0) });
    expect(JSON.stringify(climb().floors)).toBe(JSON.stringify(climb().floors));
  });
});
