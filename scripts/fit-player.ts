/**
 * Makes the simulated player play and shop like the real ones, and says how close it is.
 *
 *   npm run balance:fit-player                 how close is the simulated player to the recorded fights?
 *   npm run balance:fit-player -- --refresh    pull the newest recordings first (needs the read-only PostHog key)
 *   npm run balance:fit-player -- --write      fit the Shop again and save it (playerFit.json), with the report (docs/balance/player-fit.md)
 *   npm run balance:fit-player -- --check      exit 1 when the simulated player is off by more than luck explains
 *
 * Every fight and Shop is replayed on the version of the game it was played on, so a patch never looks like a mistake of
 * the simulator. Three questions, each with one thing changed:
 *   1. Fights: the real build, the real foe, the simulated player.
 *   2. Shops: the real coins and offers, the simulated shopper, then the same fight with both builds.
 *   3. Climbs: everything simulated, next to the real climbs.
 *   4. People: how far apart real players are, for the quick, slow and sloppy ones of `styles.ts`.
 */
import { spawn } from 'child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
  affordableBaskets, BASKET_FEATURES, basketRow, BUY_FEATURES, clampGain, LOCK_FEATURES, lockFeatures, ROLL_FEATURES, rollFeatures,
} from '../src/lab/balance/playerShop';
import { playStyle, QUICK, SLOW } from '../src/lab/balance/styles';
import { parseCliFlags } from './lib/posthogFetch';
import { fitChoices, scoreChoices, scoreUnseen, type Choice } from './player-fit/logit';
import { CACHE, loadRecordings, pullRecordings, RECORDINGS, unpackVersion, type Recorded } from './player-fit/recordings';

const REPORT_FILE = join(__dirname, '../docs/balance/player-fit.md');
const FIT_FILE = join(__dirname, '../src/lab/balance/playerFit.json');
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const spread = (xs: number[]) => Math.sqrt(mean(xs.map(x => (x - mean(xs)) ** 2)));
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

const runJob = <T,>(dir: string, job: string, version: string, opts: object): Promise<T> =>
  new Promise((resolve, reject) => {
    const out = join(CACHE, `${job}-${version}-${process.pid}.json`);
    const child = spawn('npx', ['tsx', join(__dirname, 'player-fit/worker.ts'), job, RECORDINGS, version, out, JSON.stringify(opts)], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', d => { err += d; });
    child.on('close', code => {
      if (code !== 0) return reject(new Error(`${job} on ${version}: ${err.match(/^\w*Error.*$/m)?.[0] ?? err.slice(-600)}`));
      const got = JSON.parse(readFileSync(out, 'utf8')) as T;
      rmSync(out);
      resolve(got);
    });
  });

const fitShop = (visits: any[], evolutions: any[]) => {
  const baskets: Choice[] = [], rolls: Choice[] = [], locks: Choice[] = [], chests: Choice[] = [];
  const byClimb = new Map<string, any[]>();
  for (const v of visits) byClimb.set(v.climb, [...(byClimb.get(v.climb) ?? []), v]);
  for (const v of visits) {
    v.looks.forEach((look: any, n: number) => {
      const open = look.offers.map((_: unknown, i: number) => i).filter((i: number) => look.costs[i] !== null || look.bought.includes(i));
      const costs = open.map((i: number) => (look.hearts.includes(i) ? 0 : look.costs[i] ?? look.offers[i].price));
      const rows = open.map((i: number) => look.rows[i]);
      const weaponsFit = (picks: readonly number[]) => picks.filter(p => look.offers[open[p]].kind === 'weapon').length <= Math.max(1, look.belt);
      const options = affordableBaskets(costs, look.coins, weaponsFit);
      const took = look.bought.map((i: number) => open.indexOf(i)).sort((a: number, b: number) => a - b).join();
      const chosen = options.findIndex(o => o.picks.join() === took);
      if (chosen >= 0 && options.length > 1) baskets.push({ group: v.climb, options: options.map(o => basketRow(rows, o, look.coins, look.belt)), chosen });
      if (look.coinsAfter >= look.rollCost) {
        const row = rollFeatures(look.coinsAfter, look.bought.length, n, look.rollFree);
        rolls.push({ group: v.climb, options: [row, row.map(() => 0)], chosen: look.rolled ? 0 : 1 });
      }
    });
    if (v.chest) {
      const open = v.chest.offered.map((c: any, i: number) => ({ c, i })).filter(({ c }: any) => c.open);
      const chosen = open.findIndex(({ i }: any) => i === v.chest.taken);
      if (chosen >= 0) chests.push({ group: v.climb, options: open.map(({ c }: any) => [c.rarity, +Boolean(c.synergyCallout)]), chosen });
    }
    const next = byClimb.get(v.climb)?.find(n => n.floor === v.floor + 1);
    if (next) for (const o of v.end) if (!o.sold && !o.gift) {
      const row = lockFeatures(o, v.left);
      locks.push({ group: v.climb, options: [row, row.map(() => 0)], chosen: next.carried.includes(o.itemId) ? 0 : 1 });
    }
  }
  const flat = (c: Choice[]) => mean(c.map(x => -Math.log(x.options.length)));
  const evos: Choice[] = evolutions.map(e => ({ group: e.climb, options: e.options.map((o: any) => [clampGain(o.stronger)]), chosen: e.options.findIndex((o: any) => o.chosen) }));
  const share = (yes: number, of: number, before: number) => round((yes + before * 4) / (of + 4), 2);
  const fuseable = visits.filter(v => v.couldFuse), hurt = visits.filter(v => v.couldHeal), tabby = visits.filter(v => v.hero === 'Orange Tabby');
  // Too few chests to learn from yet: until a fit does better than luck on climbs it has not seen, they pick any.
  const chestFit = scoreUnseen(chests, 2) > flat(chests) ? fitChoices(chests, 2) : [0, 0];
  const fit = {
    basket: fitChoices(baskets).map(x => round(x)), roll: fitChoices(rolls).map(x => round(x)), lock: fitChoices(locks).map(x => round(x)),
    chest: { rarity: round(chestFit[0]), synergy: round(chestFit[1]), skip: share(visits.filter(v => v.chest?.taken === -1).length, visits.filter(v => v.chest).length, 0.1) },
    evolve: round(fitChoices(evos, 0.3)[0]),
    healChance: share(hurt.filter(v => v.healed).length, hurt.length, 0.3),
    fuseChance: share(fuseable.filter(v => v.fused > 0).length, fuseable.length, 0.5),
    heartChance: share(tabby.filter(v => v.looks.some((l: any) => l.hearts.length > 0)).length, tabby.length, 0.2),
  };
  const report = (name: string, c: Choice[], w: number[]) =>
    `  ${name.padEnd(9)} ${String(c.length).padStart(4)} choices   by luck ${flat(c).toFixed(3)}   on climbs it has not seen ${scoreUnseen(c).toFixed(3)}   fitted ${scoreChoices(c, w).toFixed(3)}`;
  return { fit, lines: [report('buy', baskets, fit.basket), report('roll', rolls, fit.roll), report('lock', locks, fit.lock), report('chest', chests, chestFit), report('evolve', evos, [fit.evolve])] };
};

const table = (names: readonly string[], w: readonly number[]) => names.map((n, i) => `${n} ${w[i] >= 0 ? '+' : '−'}${Math.abs(w[i]).toFixed(2)}`).join(', ');

/** ln(sim ÷ real) of every case, as "×1.04 (0.96 to 1.11)". */
const ratio = (lns: number[]) => {
  const m = mean(lns), se = spread(lns) / Math.sqrt(Math.max(1, lns.length - 1));
  return { text: `×${Math.exp(m).toFixed(2)} (${Math.exp(m - 1.96 * se).toFixed(2)} to ${Math.exp(m + 1.96 * se).toFixed(2)})`, off: Math.abs(m) > 1.96 * se && Math.abs(m) > Math.log(1.08), m };
};

/** How different people are: seconds for a Set and mistakes, next to the two who play the most (whom the fits lean on). */
const spreadOfPeople = (rows: readonly Recorded[]): string[] => {
  const fights = rows.filter(r => Number(r.p.median_find_ms) > 0 && Number(r.p.sets) >= 3).map(r => ({
    who: String(r.p.player_code), ln: Math.log(Number(r.p.median_find_ms)), sets: Number(r.p.sets), slips: Number(r.p.mistakes ?? 0),
    where: `${String(r.p.lab_active_traits).split(',').length}|${Boolean(r.p.lab_is_coop)}|${Number(r.p.lab_floor) >= 4}`,
  }));
  const people = [...new Set(fights.map(f => f.who))];
  const pace = new Map(people.map(p => [p, 0]));
  const place = new Map<string, number>();
  // One slow fight says little about a person: each counts as if two average fights had been seen as well.
  for (let step = 0; step < 50; step++) {
    for (const w of new Set(fights.map(f => f.where))) place.set(w, mean(fights.filter(f => f.where === w).map(f => f.ln - pace.get(f.who)!)));
    for (const p of people) { const mine = fights.filter(f => f.who === p); pace.set(p, mine.reduce((a, f) => a + f.ln - place.get(f.where)!, 0) / (mine.length + 2)); }
  }
  const most = [...people].sort((a, b) => fights.filter(f => f.who === b).length - fights.filter(f => f.who === a).length);
  const base = mean(most.slice(0, 2).map(p => pace.get(p)!));
  const slipsOf = (fs: typeof fights) => fs.reduce((a, f) => a + f.slips, 0) / fs.reduce((a, f) => a + f.sets, 0);
  const paces = people.map(p => Math.exp(pace.get(p)! - base)).sort((a, b) => a - b);
  const slips = people.map(p => fights.filter(f => f.who === p)).filter(fs => fs.reduce((a, f) => a + f.sets, 0) >= 25).map(fs => slipsOf(fs) / slipsOf(fights)).sort((a, b) => a - b);
  return [
    `  time for a Set: ${paces.map(x => `×${x.toFixed(2)}`).join(', ')}   (simulated: quick ×${QUICK}, slow ×${SLOW})`,
    `  mistakes: ${slips.map(x => `×${x.toFixed(1)}`).join(', ')} of the average   (simulated: sloppy ×${playStyle('sloppy').slips}, master ×${playStyle('master').slips})`,
  ];
};

const main = async () => {
  const flags = parseCliFlags(process.argv.slice(2));
  const told: string[] = [];
  const say = (line: string) => { told.push(line); console.log(line); };
  const rows = flags.refresh ? await pullRecordings(Number(flags.days ?? 21)) : loadRecordings();
  const recorded = rows.filter(r => r.p.lab_fight_recording && !r.p.lab_is_coop);
  const versions = [...new Set(recorded.map(r => String(r.p.app_version)))].sort();
  const places = versions.map(version => ({ version, dir: unpackVersion(version) })).filter((x): x is { version: string; dir: string } => x.dir !== null);
  const all = async <T,>(job: string, opts: object = {}): Promise<T[]> => (await Promise.all(places.map(p => runJob<T[]>(p.dir, job, p.version, opts)))).flat();
  say(`${recorded.length} recorded solo fights on ${places.map(p => p.version).join(', ')}`);

  // Rebuilt once for every set of recordings: they are played on old versions, which do not change.
  const visitsFile = join(CACHE, `visits-${recorded.length}-${recorded[recorded.length - 1]?.id}-${BUY_FEATURES.length}.json`);
  if (!existsSync(visitsFile)) writeFileSync(visitsFile, JSON.stringify(await all<any>('visits')));
  const tried = JSON.parse(readFileSync(visitsFile, 'utf8')) as any[];
  const visits = tried.filter(Boolean);
  const locks = Object.fromEntries(visits.map(v => [v.id, v.locked]));
  if (flags.write || flags.shop) {
    const { fit, lines } = fitShop(visits, await all<any>('evolutions', { locks, times: 1 }));
    say(`\nThe Shop: ${visits.length} of ${tried.length} visits rebuilt exactly\n${lines.join('\n')}`);
    say(`  a basket is worth: ${table([...BUY_FEATURES, ...BASKET_FEATURES], fit.basket)}`);
    say(`  another Roll: ${table(ROLL_FEATURES, fit.roll)}\n  a lock on the way out: ${table(LOCK_FEATURES, fit.lock)}`);
    say(`  an evolution: stronger +${fit.evolve}; chest ${JSON.stringify(fit.chest)}, heals ${fit.healChance}, fuses ${fit.fuseChance}, pays with a heart (Tabby) ${fit.heartChance}`);
    if (flags.write) {
      const file = JSON.parse(readFileSync(FIT_FILE, 'utf8'));
      writeFileSync(FIT_FILE, `${JSON.stringify({ ...file, shop: fit }, null, 2)}\n`);
      for (const p of places) unpackVersion(p.version);
      say('  saved: src/lab/balance/playerFit.json');
    }
  }
  if (flags.shop) return;
  if (flags.builds) return writeFileSync(join(CACHE, 'last-builds.json'), JSON.stringify(await all<any>('builds', { times: 12, list: true })));

  const [fights, shops, climbs] = await Promise.all([
    all<any>('fights', { times: 60 }),
    all<any>('shops', { times: 30, tries: 9, locks, shoppers: { typical: { shopSkill: 'casual' }, random: { shopSkill: 'random' } } }),
    all<any>('climbs', { times: Number(flags.climbs ?? 24) }),
  ]);
  if (flags.keep) writeFileSync(join(CACHE, 'last-comparison.json'), JSON.stringify({ fights, shops, climbs }));
  const bad: string[] = [];
  const row = (name: string, r: ReturnType<typeof ratio>, more = '') => { if (r.off) bad.push(name); return `  ${r.off ? '✗' : '✓'} ${name.padEnd(26)} ${r.text}${more}`; };
  const std = fights.filter(f => f.difficulty === 'standard');
  const ln = (x: number) => Math.log(Math.max(1e-3, x));
  const perSet = (f: any, k: string) => ln(f[k] / Math.max(1, f.sets));
  const cmp = (fs: any[], of: (x: any) => number) => ratio(fs.map(f => mean(f.sims.map(of)) - of(f.real)));
  say(`\n1. The same fight with the real build (${std.length} fights on Standard): the simulated player next to the real one`);
  say(row('strength', cmp(std, x => ln(x.power)), `   won ${(100 * mean(std.map(f => +f.real.won))).toFixed(0)}%, simulated ${(100 * mean(std.map(f => mean(f.sims.map((s: any) => +s.won))))).toFixed(0)}%`));
  say(row('time for a Set', cmp(std, x => perSet(x, 'seconds'))));
  say(row('damage of a Set', cmp(std, x => perSet(x, 'damage'))));
  for (let f = 1; f <= 6; f++) { const m = std.filter(x => x.floor === f); if (m.length > 5) say(row(`strength on floor ${f}`, cmp(m, x => ln(x.power)), `   ${m.length} fights`)); }

  say(`\n2. The same Shop with the same coins (${shops.length} visits): how strong is the next fight, next to what they really bought?`);
  for (const name of ['typical', 'random']) {
    const of = (k: string) => mean(shops.map(s => mean(s.sims[name].map((t: any) => t[k]))));
    const r = ratio(shops.map(s => mean(s.sims[name].map((t: any) => t.lnPower)) - s.real.lnPower));
    const line = `   buys ${of('buys').toFixed(1)}, Rolls ${of('rolls').toFixed(1)}, coins left ${of('coins').toFixed(0)}, weapons ${of('weapons').toFixed(1)}, items ${of('items').toFixed(1)}, fused ${of('fused').toFixed(2)}`;
    say(name === 'typical' ? row('the simulated shopper', r, line) : `    ${'buying at random'.padEnd(26)} ${r.text}${line}`);
  }
  // The builds of a climb grow apart, so an average over all Shops can hide what the late ones do.
  for (const [when, some] of [['Shops 1 to 3', shops.filter(s => s.floor <= 3)], ['Shops 4 and 5', shops.filter(s => s.floor >= 4)]] as const) {
    if (some.length < 6) continue;
    const of = (name: string) => ratio(some.map(s => mean(s.sims[name].map((t: any) => t.lnPower)) - s.real.lnPower));
    if (of('typical').off) bad.push(when);
    say(`  ${of('typical').off ? '✗' : '✓'} ${when.padEnd(26)} ${of('typical').text}   at random ${of('random').text}   ${some.length} visits`);
  }
  const realOf = (k: string) => mean(shops.map(s => s.real[k]));
  say(`    ${'the real shopper'.padEnd(26)} ×1.00${' '.repeat(15)}   buys ${realOf('buys').toFixed(1)}, Rolls ${realOf('rolls').toFixed(1)}, coins left ${realOf('coins').toFixed(0)}, weapons ${realOf('weapons').toFixed(1)}, items ${realOf('items').toFixed(1)}, fused ${realOf('fused').toFixed(2)}`);

  say('\n3. Whole climbs on Standard, the same heroes on the same versions, first try at each floor');
  const seen = new Set<string>();
  const real = rows.filter(r => places.some(p => p.version === r.p.app_version) && !r.p.lab_is_coop && (r.p.lab_difficulty ?? 'standard') === 'standard' && (r.p.outcome === 'won' || r.p.outcome === 'lost')).filter(r => {
    const key = `${r.p.player_code}|${r.p.lab_run_id}|${r.p.lab_floor}`;
    return seen.has(key) ? false : Boolean(seen.add(key));
  });
  for (let f = 1; f <= 6; f++) {
    const a = real.filter(r => r.p.lab_floor === f), b = climbs.filter(c => c.floor === f && c.first && c.sets > 0);
    if (a.length < 4 || b.length === 0) continue;
    const dmg = (d: number, s: number) => ln(d / Math.max(1, s));
    const A = a.map(r => dmg(Number(r.p.damage), Number(r.p.sets))), B = b.map(c => dmg(c.damage, c.sets));
    const won = mean(a.map(r => +(r.p.outcome === 'won'))), simWon = mean(b.map(c => +c.won)), se = Math.sqrt(Math.max(0.01, simWon * (1 - simWon)) / a.length);
    const hits = mean(B) - mean(A), luck = 1.96 * Math.hypot(spread(A) / Math.sqrt(a.length), spread(B) / Math.sqrt(b.length));
    const off = (Math.abs(won - simWon) > 1.96 * se && Math.abs(won - simWon) > 0.08) || (Math.abs(hits) > luck && Math.abs(hits) > 0.1);
    if (off) bad.push(`climbs, floor ${f}`);
    say(`  ${off ? '✗' : '✓'} floor ${f}: won ${(100 * won).toFixed(0)}% of ${a.length}, simulated ${(100 * simWon).toFixed(0)}%   damage of a Set ×${Math.exp(hits).toFixed(2)} (${Math.exp(hits - luck).toFixed(2)} to ${Math.exp(hits + luck).toFixed(2)})`);
  }
  say(`\n4. How different people are (${new Set(rows.map(r => r.p.player_code)).size} with Summit fights): each next to the two who play the most`);
  spreadOfPeople(rows).forEach(say);
  say(bad.length === 0 ? '\nNothing is off by more than luck explains.' : `\nOff: ${bad.join(', ')}`);
  if (flags.write) {
    writeFileSync(REPORT_FILE, [
      '# Is the simulated player like the real ones?', '',
      'Written by `npm run balance:fit-player -- --write`. Every recorded fight and Shop is replayed on the version it was played on, so a patch never looks like a mistake of the simulator. ×1.00 is a perfect match, the range behind it is what luck leaves open, ✗ is a gap that luck does not explain. No other number in the balance lab corrects for anything found here: a gap is closed in the player (`playerModel.ts`, `playerFit.json`), never by changing the foe.', '',
      '```', ...told, '```', '',
    ].join('\n'));
  }
  if (flags.check && bad.length > 0) process.exitCode = 1;
};

main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
