/**
 * The kinds of player the game has to be fair to, and what Nathan wants of the game (`docs/plans/2026-12-30-balance-lab-design.md`).
 *
 * Everybody is a change to one **typical** player: the median person, playing like `playerModel.ts` and shopping `casual`ly.
 */
import type { WorthTable } from './itemWorth';
import FIT from './playerFit.json';
import { unevenTimeMult } from './playerModel';
import type { SimBotConfig, SimBotPersona } from './simBot';

/**
 * `planner` knows what every card has been measured to be worth to the build in hand, `tier_list` what it is worth on
 * average: the gap between them is what buying *for your build* is worth. `casual` shops like the recorded players (`playerShop.ts`), `auto_buy` presses the
 * Shop's own Auto Buy button and nothing else (`autoBuy.ts`).
 */
export type ShopSkill = 'random' | 'casual' | 'auto_buy' | 'tier_list' | 'planner';

export interface PlayStyle {
  id: string;
  label: string;
  /** The usual time to find a Set, against the measured player. */
  pace: number;
  /** How uneven those times are (`playerModel.ts`): slow people get stuck now and then. */
  uneven: number;
  /** Slips, against the measured player. */
  slips: number;
  /** Sets noticed before one is played. */
  look: number;
  shop: ShopSkill;
  /** With `casual`: how much more they like to buy and to Roll than the average person (`playerShop.ts`). */
  habits?: { buy: number; roll: number };
}

/**
 * Real people, measured next to the simulated player (`npm run balance:fit-player`, part 4). Ten have played Summit Peak:
 * the quickest needs about as long for a Set as the simulated player, the slowest 2.4 times as long.
 */
const { middle, expert, newcomer } = FIT.people;
/** As quick as the quickest of them, and somebody who needs twice as long, stuck as often as the newcomer. */
const QUICK = { pace: 1, uneven: 1 };
const SLOW = { pace: 2 / unevenTimeMult(newcomer.uneven), uneven: newcomer.uneven };

/** The person in the middle: half of the real players are quicker. */
const typical: PlayStyle = { id: 'typical', label: 'Typical', look: 1, shop: 'casual', pace: middle.pace, uneven: middle.uneven, slips: middle.slips, habits: middle.habits };
const style = (id: string, label: string, change: Partial<PlayStyle>): PlayStyle => ({ ...typical, id, label, ...change });

export const PLAY_STYLES: readonly PlayStyle[] = [
  typical,
  style('expert', 'Expert (measured)', expert),
  style('newcomer', 'Newcomer (measured)', newcomer),
  style('quick', 'Quick', QUICK),
  style('slow', 'Twice as slow', SLOW),
  style('sloppy', 'Sloppy', { slips: 3 }),
  style('random_shop', 'Buys at random', { shop: 'random' }),
  style('auto_buy', 'Only presses Auto Buy', { shop: 'auto_buy' }),
  style('newcomer_auto_buy', 'Newcomer who presses Auto Buy', { ...newcomer, shop: 'auto_buy' }),
  style('planner', 'Buys for the build', { shop: 'planner' }),
  style('tier_list', 'Buys the best cards, ignores the build', { shop: 'tier_list' }),
  style('sharp_eye', 'Looks for a better Set', { look: 2 }),
  style('slow_planner', 'Twice as slow, good build', { ...SLOW, shop: 'planner' }),
  style('quick_random', 'Quick, random build', { ...QUICK, shop: 'random' }),
  style('master', 'Master', { ...QUICK, slips: 0.5, shop: 'planner' }),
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
  uneven: s.uneven,
  slipMult: s.slips,
  look: s.look,
  ...(s.shop === 'random' || s.shop === 'casual' || s.shop === 'auto_buy' ? { shopSkill: s.shop, habits: s.habits } : null),
  ...(worth && s.shop === 'planner' ? { worth: loyal(worth) } : null),
  ...(worth && s.shop === 'tier_list' ? { worth: onAverage(worth) } : null),
  useRetries: true,
});
