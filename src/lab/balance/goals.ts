/**
 * Is the game what Nathan wants it to be? Ten goals, each a number, a range and a verdict
 * (`docs/plans/2026-12-30-balance-lab-design.md`). Pure: climbs in, grades out.
 */
import type { CharacterName } from '@/types';
import { clockLeftFor } from './power';
import type { ItemWorth } from './shopExperiment';
import { dropOff, geoMean, mean, median, share, stdDev, withoutLuck, type Estimate } from './stats';

export interface LabFloorRow {
  floor: number;
  won: boolean;
  power: number;
  sets: number;
  seconds: number;
}

/** One simulated climb, small enough to send between processes. */
export interface LabClimbRow {
  style: string;
  hero: CharacterName;
  difficulty: string;
  /** Climbs of two styles with the same number met the same mountain. */
  seed: number;
  cleared: boolean;
  /** Every fight, Retries too, in order. */
  floors: LabFloorRow[];
}

export interface FightSummary {
  won: Estimate;
  power: Estimate;
  /** Median share of the clock left on wins. */
  clockLeft: number;
  /** Fights with at least 70% of the clock left. */
  blowouts: Estimate;
  /** Spread of the logarithm of power. Under about 0.25, "most fights are won" and "wins are close" can both be true. */
  spread: number;
  sets: number;
  seconds: number;
}

export const BLOWOUT_CLOCK = 0.7;
const LATE = [3, 4, 5, 6];

export const summarizeFights = (fights: readonly LabFloorRow[]): FightSummary => {
  const wins = fights.filter(f => f.won);
  return {
    won: share(wins.length, fights.length),
    power: geoMean(fights.map(f => f.power)),
    clockLeft: median(wins.map(f => clockLeftFor(f.power))),
    blowouts: share(wins.filter(f => clockLeftFor(f.power) >= BLOWOUT_CLOCK).length, fights.length),
    spread: stdDev(fights.map(f => Math.log(f.power))),
    sets: median(fights.map(f => f.sets)),
    seconds: median(fights.map(f => f.seconds)),
  };
};

export const lateFights = (climbs: readonly LabClimbRow[]): LabFloorRow[] =>
  climbs.flatMap(c => c.floors.filter(f => LATE.includes(f.floor)));

export const clearRate = (climbs: readonly LabClimbRow[]): Estimate => share(climbs.filter(c => c.cleared).length, climbs.length);

export type Verdict = 'good' | 'close' | 'off';

export interface Goal {
  id: string;
  /** What Nathan asked for. */
  title: string;
  verdict: Verdict;
  now: string;
  target: string;
  /** The number the verdict is about, for comparing two reports. */
  value: number;
}

/** What each goal wants. `reach` is how far outside still counts as close. */
export const GOAL_RANGES = {
  clockLeft: { low: 0.15, high: 0.3, reach: 0.08 },
  heroClear: { low: 0, high: 0.2, reach: 0.1 },
  heroPower: { low: 1, high: 1.35, reach: 0.15 },
  shopDrop: { low: 0.4, high: 0.6, reach: 0.08 },
  buildDrop: { low: 0.15, high: 0.5, reach: 0.07 },
  slowDrop: { low: 0.1, high: 0.3, reach: 0.08 },
  buildBeatsSpeed: { low: 0, high: 1, reach: 0.08 },
  masterBlowouts: { low: 0.15, high: 0.5, reach: 0.08 },
  randomBlowouts: { low: 0, high: 0.05, reach: 0.05 },
  choice: { low: 1.8, high: 4, reach: 0.25 },
  autoBuys: { low: 0, high: 0.1, reach: 0.08 },
  goodShopperClear: { low: 0.75, high: 0.93, reach: 0.06 },
} as const;

export const grade = (value: number, range: { low: number; high: number; reach: number }): Verdict => {
  const outside = Math.max(range.low - value, value - range.high, 0);
  return outside <= 1e-9 ? 'good' : outside <= range.reach ? 'close' : 'off';
};

const worst = (...verdicts: Verdict[]): Verdict =>
  verdicts.includes('off') ? 'off' : verdicts.includes('close') ? 'close' : 'good';

const pct = (x: number): string => `${Math.round(100 * x)}%`;
const range = (e: Estimate): string => `${pct(e.value)} (${pct(e.low)} to ${pct(e.high)})`;

/** One climb where a lost floor does not end it, so a weak hero is not judged by the climbs that happened to go well. */
export interface HeroTrial {
  hero: CharacterName;
  /** Average logarithm of power on floors 2 to 6. */
  power: number;
}

export interface HeroRow {
  hero: CharacterName;
  clear: Estimate;
  power: Estimate;
  clockLeft: number;
}

export const heroTable = (climbs: readonly LabClimbRow[], trials: readonly HeroTrial[]): HeroRow[] =>
  [...new Set(climbs.map(c => c.hero))]
    .map(hero => {
      const mine = climbs.filter(c => c.hero === hero);
      const fights = summarizeFights(lateFights(mine));
      const tried = trials.filter(t => t.hero === hero);
      const power = tried.length > 0 ? geoMean(tried.map(t => Math.exp(t.power))) : fights.power;
      return { hero, clear: clearRate(mine), power, clockLeft: fights.clockLeft };
    })
    .sort((a, b) => b.power.value - a.power.value);

/** Best Set on the board over an average one, floor by floor, as `simBot.onChoice` tells it. */
export interface ChoiceRow {
  floor: number;
  ratio: number;
}

export interface GoalInput {
  /** Standard climbs of every style. */
  climbs: readonly LabClimbRow[];
  items: readonly ItemWorth[];
  choices: readonly ChoiceRow[];
  heroes: readonly HeroTrial[];
}

export const gradeGoals = ({ climbs, items, choices, heroes: heroTrials }: GoalInput): Goal[] => {
  const of = (style: string) => climbs.filter(c => c.style === style);
  const typical = of('typical');
  const planner = of('planner');
  const goals: Goal[] = [];
  const add = (goal: Goal) => goals.push(goal);

  const shoppers = summarizeFights(lateFights([...typical, ...planner]));
  const average = clockLeftFor(geoMean(lateFights(typical).map(f => f.power)).value);
  add({
    id: 'close-wins',
    title: 'Wins are close',
    now: `${pct(shoppers.clockLeft)} of the clock left on a normal win (floors 3 to 6); the average fight of the typical player, won or lost, is worth ${pct(average)}`,
    target: 'about 20% (15 to 30%)',
    value: shoppers.clockLeft,
    verdict: grade(shoppers.clockLeft, GOAL_RANGES.clockLeft),
  });

  const good = clearRate(planner);
  add({
    id: 'good-shopper',
    title: 'A good shopper usually gets to the top',
    now: `clears ${range(good)}`,
    target: '75 to 93%',
    value: good.value,
    verdict: grade(good.value, GOAL_RANGES.goodShopperClear),
  });

  const heroes = heroTable([...typical, ...planner], heroTrials);
  if (heroes.length > 1) {
    const errorOf = (e: Estimate, of = (x: number) => x) => (of(e.high) - of(e.low)) / (2 * 1.96);
    const clears = withoutLuck(heroes.map(h => h.clear.value), heroes.map(h => errorOf(h.clear)));
    const powers = withoutLuck(heroes.map(h => Math.log(h.power.value)), heroes.map(h => errorOf(h.power, Math.log)));
    const gap = Math.max(...clears) - Math.min(...clears);
    const top = heroes[0];
    const last = heroes[heroes.length - 1];
    const ratio = Math.exp(Math.max(...powers) - Math.min(...powers));
    add({
      id: 'heroes',
      title: 'No hero is a dud or a free win',
      now: `${top.hero} is ×${ratio.toFixed(2)} as strong as ${last.hero}; clears differ by ${Math.round(100 * gap)} points (luck taken out)`,
      target: 'at most ×1.35 and 20 points',
      value: ratio,
      verdict: worst(grade(ratio, GOAL_RANGES.heroPower), grade(gap, GOAL_RANGES.heroClear)),
    });
  }

  const shop = dropOff(clearRate(of('random_shop')), good);
  add({
    id: 'shop',
    title: 'What you buy matters',
    now: `buying at random loses ${range(shop)} of the clears`,
    target: '40 to 60%',
    value: shop.value,
    verdict: grade(shop.value, GOAL_RANGES.shopDrop),
  });

  const tierList = dropOff(clearRate(of('tier_list')), good);
  add({
    id: 'build',
    title: 'Buying for your build matters',
    now: `buying the best cards whatever the build loses ${range(tierList)} of the clears`,
    target: '15% or more',
    value: tierList.value,
    verdict: grade(tierList.value, GOAL_RANGES.buildDrop),
  });

  const slow = dropOff(clearRate(of('slow')), clearRate(typical));
  add({
    id: 'speed',
    title: 'Speed matters, but is no cliff',
    now: `a slow player loses ${range(slow)} of the clears`,
    target: 'about 20% (10 to 30%)',
    value: slow.value,
    verdict: grade(slow.value, GOAL_RANGES.slowDrop),
  });

  const slowBuild = clearRate(of('slow_planner'));
  const quickRandom = clearRate(of('quick_random'));
  add({
    id: 'build-over-speed',
    title: 'A good build lets you be slow',
    now: `slow with a good build clears ${pct(slowBuild.value)}, quick with a random one ${pct(quickRandom.value)}`,
    target: 'the good build wins',
    value: slowBuild.value - quickRandom.value,
    verdict: grade(slowBuild.value - quickRandom.value, GOAL_RANGES.buildBeatsSpeed),
  });

  const master = summarizeFights(lateFights(of('master'))).blowouts;
  const lucky = summarizeFights(lateFights(of('random_shop'))).blowouts;
  add({
    id: 'earned-blowouts',
    title: 'Total destruction is earned',
    now: `a master blows ${pct(master.value)} of the foes away, a random shopper ${pct(lucky.value)}`,
    target: 'master 15 to 50%, random at most 5%',
    value: master.value - lucky.value,
    verdict: worst(grade(master.value, GOAL_RANGES.masterBlowouts), grade(lucky.value, GOAL_RANGES.randomBlowouts)),
  });

  if (choices.length > 0) {
    const late = choices.filter(c => LATE.includes(c.floor));
    const ratio = median(late.map(c => c.ratio));
    add({
      id: 'smart-sets',
      title: 'Which Set you play matters',
      now: `the best Set on the board hits ×${ratio.toFixed(2)} an average one`,
      target: '×1.8 or more, with a good build',
      value: ratio,
      verdict: grade(ratio, GOAL_RANGES.choice),
    });
  }

  if (items.length > 0) {
    const known = items.filter(i => i.verdict !== 'unsure');
    const count = (v: ItemWorth['verdict']) => known.filter(i => i.verdict === v).length;
    const auto = count('auto-buy') / Math.max(1, known.length);
    const broken = count('dead') + count('runaway') + count('hurts');
    add({
      id: 'items',
      title: 'Items are real choices',
      now: `${count('auto-buy')} of ${known.length} are right for every build, ${count('runaway')} decide the climb, ${count('dead')} do nothing, ${count('hurts')} make you weaker`,
      target: 'at most 10% right for every build; the rest 0',
      value: auto,
      verdict: worst(grade(auto, GOAL_RANGES.autoBuys), broken === 0 ? 'good' : broken <= 5 ? 'close' : 'off'),
    });
  }
  return goals;
};

/** 0 to 100: a goal that is met counts 1, a close one a half. */
export const scoreOf = (goals: readonly Goal[]): number =>
  Math.round(100 * mean(goals.map(g => (g.verdict === 'good' ? 1 : g.verdict === 'close' ? 0.5 : 0))));
