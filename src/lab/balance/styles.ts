/**
 * The kinds of player the game has to be fair to, and what Nathan wants of the game (`docs/plans/2026-12-30-balance-lab-design.md`).
 *
 * Everybody is a change to one **typical** player: the one measured from replays (`playerModel.ts`), shopping `casual`ly.
 */
import type { WorthTable } from './itemWorth';
import type { SimBotConfig, SimBotPersona } from './simBot';

/**
 * `planner` knows what every card has been measured to be worth to the build in hand, `tier_list` what it is worth on
 * average: the gap between them is what buying *for your build* is worth. `casual` shops like the recorded players (`playerShop.ts`).
 */
export type ShopSkill = 'random' | 'casual' | 'tier_list' | 'planner';

export interface PlayStyle {
  id: string;
  label: string;
  /** Time to find a Set, against the measured player. */
  pace: number;
  /** Slips, against the measured player. */
  slips: number;
  /** Sets noticed before one is played. */
  look: number;
  shop: ShopSkill;
}

const typical: PlayStyle = { id: 'typical', label: 'Typical', pace: 1, slips: 1, look: 1, shop: 'casual' };
const style = (id: string, label: string, change: Partial<PlayStyle>): PlayStyle => ({ ...typical, id, label, ...change });

/**
 * How different people are (`npm run balance:fit-player`, part 4). The typical player is the two who play the most. Of the
 * nine people with recorded Summit fights the other seven take 1.2 to 2.1 times as long for a Set, three of them more than
 * 1.5; the one in the middle takes `MIDDLE`. Somebody as quick as 0.7 has been seen in the old modes only. Mistakes run from half to 4 times the average.
 */
export const QUICK = 0.7;
export const SLOW = 1.5;
/** The median person's pace: `typical` is quicker than most people. */
export const MIDDLE = 1.27;

export const PLAY_STYLES: readonly PlayStyle[] = [
  typical,
  style('quick', 'Quick', { pace: QUICK }),
  style('slow', 'Slow', { pace: SLOW }),
  style('sloppy', 'Sloppy', { slips: 3 }),
  style('random_shop', 'Buys at random', { shop: 'random' }),
  style('planner', 'Buys for the build', { shop: 'planner' }),
  style('tier_list', 'Buys the best cards, ignores the build', { shop: 'tier_list' }),
  style('sharp_eye', 'Looks for a better Set', { look: 2 }),
  style('slow_planner', 'Slow, good build', { pace: SLOW, shop: 'planner' }),
  style('quick_random', 'Quick, random build', { pace: QUICK, shop: 'random' }),
  style('master', 'Master', { pace: QUICK, slips: 0.5, shop: 'planner' }),
];

export const playStyle = (id: string): PlayStyle => {
  const found = PLAY_STYLES.find(s => s.id === id);
  if (!found) throw new Error(`Unknown play style "${id}". Known: ${PLAY_STYLES.map(s => s.id).join(', ')}`);
  return found;
};

/** Good shoppers do not all want the same build: one goes for a single idea, one pairs two, one loops. */
const PLANS: readonly SimBotPersona[] = ['Pure1Bot', 'Dual2Bot', 'LooperBot'];

export const knowsWorth = (s: PlayStyle): boolean => s.shop === 'planner' || s.shop === 'tier_list';

/**
 * Somebody who follows a build counts on it growing: a card that fits is taken over one that is a bit stronger today.
 * Three times what the straight line of `itemWorth.ts` says did best of 0, 1, 3 and 6 (3 and 6 were equal).
 */
const LOYALTY = 3;

const loyal = (worth: WorthTable): WorthTable =>
  Object.fromEntries(
    Object.entries(worth).map(([ref, w]) => {
      const middle = (w.off + w.fit) / 2;
      const lean = Math.max(0.01, (w.fit - w.off) / 2) * LOYALTY;
      return [ref, { ...w, off: middle - lean, fit: middle + lean }];
    })
  );

const onAverage = (worth: WorthTable): WorthTable =>
  Object.fromEntries(
    Object.entries(worth).map(([ref, w]) => [ref, { ...w, off: (w.off + w.fit) / 2, fit: (w.off + w.fit) / 2 }])
  );

export const configForStyle = (s: PlayStyle, climb: number, worth?: WorthTable): SimBotConfig => ({
  setPicker: 'real_player',
  persona: PLANS[climb % PLANS.length],
  paceMult: s.pace,
  slipMult: s.slips,
  look: s.look,
  ...(s.shop === 'random' || s.shop === 'casual' ? { shopSkill: s.shop } : null),
  ...(worth && s.shop === 'planner' ? { worth: loyal(worth) } : null),
  ...(worth && s.shop === 'tier_list' ? { worth: onAverage(worth) } : null),
  useRetries: true,
});
