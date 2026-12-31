/** The balance lab: does it measure what it says, and do the prices and gifts of cards do what the cards say? */
import { LAB_ENEMIES, LAB_RELIC_MAP, LAB_WEAPON_MAP } from '@/lab/catalog';
import { labEnemyFor } from '@/lab/difficulty';
import { computeLabLiveStats, createLabRun, laneCardCount } from '@/lab/engine';
import { LAB_LANE_CARDS, LAB_RELIC_BULLETS, LAB_WEAPON_BULLETS, labWeaponBullets } from '@/lab/itemBullets';
import { LAB_LANE_GIFTS, LAB_PRICES, setPays } from '@/lab/prices';
import { gradeGoals, scoreOf, type LabClimbRow } from '@/lab/balance/goals';
import { clockLeftFor, fightPower } from '@/lab/balance/power';
import { toRealFights } from '@/lab/balance/realFights';
import { measureItems, withEvolutions, type TrialFight } from '@/lab/balance/shopExperiment';
import { choleskySolver, dropOff, geoMean, mean, share, stdDev, withoutLuck } from '@/lab/balance/stats';
import { queryWindows } from '../scripts/lib/posthogFetch';

/** The same random numbers every time. */
const makeRng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe('the measure of a fight', () => {
  it('is 1 on the last second, 1.25 with 20% of the clock left, and tells close losses from hopeless ones', () => {
    expect(fightPower({ won: true, foeHealthTaken: 1, clockLeft: 0 })).toBe(1);
    expect(fightPower({ won: true, foeHealthTaken: 1, clockLeft: 0.2 })).toBeCloseTo(1.25);
    expect(clockLeftFor(1.25)).toBeCloseTo(0.2);
    expect(fightPower({ won: false, foeHealthTaken: 0.9, clockLeft: 0 })).toBeCloseTo(0.9);
    // Out of hearts with half the clock left is not a sign of strength.
    expect(fightPower({ won: false, foeHealthTaken: 0.3, clockLeft: 0.5 })).toBeCloseTo(0.3);
    expect(clockLeftFor(0.7)).toBe(0);
  });
});

describe('the statistics', () => {
  it('keeps shares honest near the ends, and averages power on its logarithm', () => {
    expect(share(0, 20).high).toBeGreaterThan(0.1);
    expect(share(10, 20)).toMatchObject({ value: 0.5, n: 20 });
    expect(geoMean([0.5, 2]).value).toBeCloseTo(1);
    expect(dropOff(share(30, 100), share(60, 100)).value).toBeCloseTo(0.5);
  });

  it('solves what it is given', () => {
    const solve = choleskySolver([Float64Array.from([4, 2]), Float64Array.from([2, 3])]);
    const [x, y] = solve(Float64Array.from([10, 8]));
    expect(4 * x + 2 * y).toBeCloseTo(10);
    expect(2 * x + 3 * y).toBeCloseTo(8);
  });

  it('takes luck out of a comparison, and leaves real differences in', () => {
    const rng = makeRng(5);
    const noise = () => mean(Array.from({ length: 12 }, rng)) - 0.5;
    const same = Array.from({ length: 15 }, () => noise());
    const error = 1 / Math.sqrt(12 * 12);
    const calm = withoutLuck(same, same.map(() => error));
    expect(stdDev(calm)).toBeLessThan(stdDev(same) * 0.6);
    const apart = same.map((x, i) => x + i);
    expect(stdDev(withoutLuck(apart, apart.map(() => error)))).toBeCloseTo(stdDev(apart), 1);
  });
});

describe('the item trial', () => {
  /** Fights where Glass Furnace is worth +50% to everybody, Copper Coil +40% beside Powder Keg, Coupon Clip nothing. */
  const fights = (): TrialFight[] => {
    const rng = makeRng(11);
    return Array.from({ length: 3000 }, (_, i) => {
      const gear = ['relic:glass-furnace', 'relic:copper-coil', 'weapon:blast-powder', 'relic:razor-links', 'relic:hot-spot'].filter(() => rng() < 0.4);
      const has = (ref: string) => gear.includes(ref);
      const log =
        (has('relic:glass-furnace') ? Math.log(1.5) : 0) +
        (has('relic:copper-coil') && has('weapon:blast-powder') ? Math.log(1.4) : 0) +
        (rng() - 0.5) * 0.6;
      return { climb: Math.floor(i / 5), hero: 'Corgi', floor: 2 + (i % 5), power: Math.exp(log), gear };
    });
  };
  const items = measureItems(fights());
  const of = (ref: string) => items.find(i => i.ref === ref)!;

  it('finds what each item adds, and what it adds only in the right build', () => {
    expect(of('relic:glass-furnace').off).toBeGreaterThan(0.4);
    expect(of('relic:glass-furnace').verdict).toBe('auto-buy');
    expect(of('relic:copper-coil').fit).toBeGreaterThan(of('relic:copper-coil').off + 0.1);
    expect(Math.abs(of('relic:hot-spot').fit)).toBeLessThan(0.06);
    expect(of('relic:hot-spot').verdict).toBe('dead');
  });

  it('judges an evolution by the same climb with and without it', () => {
    const evo = { ...of('relic:hot-spot'), ref: 'evo:pinata:A' };
    const trials = Array.from({ length: 20 }, (_, i) => ({ weapon: 'pinata', base: i / 10, A: i / 10 + 0.2 + (i % 2) / 100, B: i / 10 }));
    const [judged] = withEvolutions([evo], trials);
    expect(judged.fit).toBeCloseTo(Math.exp(0.205) - 1, 2);
    expect(judged.verdict).toBe('fine');
    expect(withEvolutions([{ ...evo, ref: 'evo:pinata:B' }], trials)[0].verdict).toBe('dead');
  });
});

describe('the goals', () => {
  const climbs = (style: string, cleared: number, power: number, difficulty: LabClimbRow['difficulty'] = 'challenging'): LabClimbRow[] =>
    Array.from({ length: 100 }, (_, i) => ({
      style,
      hero: i % 2 ? 'Corgi' : 'Panda',
      difficulty,
      seed: i,
      cleared: i < cleared,
      floors: [3, 4, 5, 6].map(floor => ({
        floor, won: power >= 1, power, sets: 6, seconds: 40, purse: 10, cards: floor * 3, earned: floor * (style === 'random_shop' ? 100 : 110),
      })),
    }));
  const game = (over: Partial<Record<string, [number, number]>> = {}) =>
    Object.entries({
      typical: [60, 1.25], planner: [85, 1.4], random_shop: [35, 1.1], tier_list: [65, 1.2], slow: [30, 1],
      slow_planner: [62, 1.1], quick_random: [55, 1.2], master: [98, 1.5], expert: [88, 1.5], ...over,
    } as Record<string, [number, number]>).flatMap(([style, [cleared, power]]) => climbs(style, cleared, power));
  /** What people who are new or not very good meet where they play. */
  const easier = [...climbs('typical', 75, 1.6, 'standard'), ...climbs('newcomer', 40, 0.9, 'standard'), ...climbs('newcomer', 85, 1.4, 'relaxed')];
  const verdict = (id: string, over?: Parameters<typeof game>[0]) =>
    gradeGoals({ climbs: [...game(over), ...easier], items: [], choices: [], heroes: [] }).find(g => g.id === id)!.verdict;

  it('says yes to the game that was asked for and no to one where the Shop does not matter', () => {
    for (const id of ['close-wins', 'newcomer-relaxed', 'newcomer-standard', 'typical', 'expert', 'good-shopper', 'heroes', 'shop', 'build', 'speed', 'build-over-speed', 'money']) expect(`${id} ${verdict(id)}`).toBe(`${id} good`);
    expect(verdict('shop', { random_shop: [83, 1.2] })).toBe('off');
    expect(verdict('build', { tier_list: [85, 1.25] })).toBe('off');
    expect(verdict('speed', { slow_planner: [40, 0.8] })).toBe('off');
    expect(verdict('close-wins', { typical: [60, 4] })).toBe('off');
  });

  it('scores a met goal 1 and a close one a half', () => {
    const goal = { id: '', title: '', now: '', target: '', value: 0 };
    expect(scoreOf([{ ...goal, verdict: 'good' }, { ...goal, verdict: 'close' }, { ...goal, verdict: 'off' }, { ...goal, verdict: 'off' }])).toBe(38);
  });
});

describe('real fights', () => {
  const foe = LAB_ENEMIES[0];
  const event = (properties: Record<string, unknown>) => ({
    timestamp: '2026-12-30T10:00:00Z',
    properties: {
      mode: 'lab', env: 'prod', lab_floor: 1, outcome: 'won', duration_ms: 20_000, foe_max_hp: 200, damage: 260, player_code: 'p', lab_run_id: 'r',
      app_version: '0.1.500', ...properties,
    },
  });

  it('asks an old fight again against the foe of today', () => {
    const [fight] = toRealFights([event({ lab_clock_left_share: 0.5 })]);
    expect(fight.power).toBeCloseTo(2);
    // A fight that does not say how hard it was, was played on Standard.
    expect(fight.powerToday).toBeCloseTo((200 / foe.hp) * (labEnemyFor(1, 'standard').timerSec / 20));
    expect(fight).toMatchObject({ version: 500, first: true, won: true });
  });

  it('leaves out co-op, other modes and fights nobody finished, and knows a second try', () => {
    expect(toRealFights([event({ lab_is_coop: true }), event({ mode: 'adventure' }), event({ outcome: 'quit' }), event({ env: 'dev' })])).toEqual([]);
    expect(toRealFights([event({ outcome: 'lost' }), event({})]).map(f => f.first)).toEqual([true, false]);
  });

  it('asks PostHog for two days at a time, with no day missing', () => {
    const windows = queryWindows(5, Date.parse('2026-12-30T10:00:00Z'));
    expect(windows[0].to).toBe('2026-12-31 00:00:00');
    expect(windows[windows.length - 1].from).toBe('2026-12-26 00:00:00');
    windows.slice(1).forEach((w, i) => expect(w.to).toBe(windows[i].from));
  });
});

describe('prices and gifts', () => {
  const withGear = (weapons: string[], relics: string[] = [], evolved: string[] = []) => {
    const run = createLabRun();
    return {
      ...run,
      weapons,
      weaponSlots: undefined,
      relics,
      evolvedWeapons: evolved,
      evolvedBranches: Object.fromEntries(evolved.map(id => [id, 'A' as const])),
    } as unknown as typeof run;
  };

  it('is said in red on every card that has a price, and on no evolved one', () => {
    for (const ref of Object.keys(LAB_PRICES)) {
      const [kind, id] = ref.split(':');
      expect(kind === 'weapon' ? LAB_WEAPON_MAP.has(id) : LAB_RELIC_MAP.has(id)).toBe(true);
      const card = kind === 'weapon' ? LAB_WEAPON_BULLETS[id] : LAB_RELIC_BULLETS[id];
      expect(card.bad?.text).toMatch(/^(Half |−\d+%)/);
      if (kind === 'weapon') {
        expect(labWeaponBullets(id, true, 'A')?.bad?.text).not.toBe(card.bad?.text);
        expect(labWeaponBullets(id, true, 'B')?.bad?.text).not.toBe(card.bad?.text);
      }
    }
  });

  it('halves Laser damage while Powder Keg is carried, and not once it is evolved', () => {
    const laser = (run: ReturnType<typeof withGear>) => computeLabLiveStats(run).laserDamageMult;
    const plain = laser(withGear([]));
    expect(laser(withGear(['blast-powder']))).toBeCloseTo(plain / 2);
    expect(laser(withGear(['blast-powder'], [], ['blast-powder']))).toBeCloseTo(plain);
  });

  it('pays a gift for every card that says the word', () => {
    const { pct } = LAB_LANE_GIFTS['relic:copper-coil'][0];
    const alone = withGear([], ['copper-coil']);
    const among = withGear(['blast-powder'], ['copper-coil', 'holo-fuse']);
    expect(laneCardCount(alone, 'blast')).toBe(1);
    expect(laneCardCount(among, 'blast')).toBe(3);
    expect(computeLabLiveStats(alone).blastDamageMult).toBeCloseTo(1 + pct / 100);
    expect(computeLabLiveStats(among).blastDamageMult).toBeCloseTo(1 + (3 * pct) / 100);
  });

  it('has enough cards of every kind to make a build of', () => {
    for (const [lane, cards] of Object.entries(LAB_LANE_CARDS)) expect(`${lane} ${cards.size >= 8}`).toBe(`${lane} true`);
  });

  it('asks the right Sets to pay', () => {
    const set = { fast: false, waitedMs: 6000, rainbow: false, bigFoe: false, isEcho: false };
    expect(setPays('slower', set)).toBe(true);
    expect(setPays('slower', { ...set, fast: true })).toBe(false);
    expect(setPays('rushed', { ...set, waitedMs: 1000 })).toBe(true);
    expect(setPays('made', { ...set, isEcho: true })).toBe(false);
    expect(setPays('small_foe', { ...set, bigFoe: true })).toBe(false);
  });
});
