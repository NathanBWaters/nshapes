/**
 * Is the game balanced? (`npm run balance`)
 *
 *   npm run balance                       about 5 minutes: grades every goal, item, hero and style, and compares with the last report
 *   npm run balance -- --quick            under 3 minutes, wide ranges: for a first look while tuning
 *   npm run balance -- --deep             much longer: before a decision about a single item
 *   npm run balance -- --write            keeps the result as the new report in docs/balance/
 *   npm run balance -- --no-real          leaves PostHog out (also when there is no key)
 *   npm run balance -- --against a.json   compares with that report (made with --out a.json) instead of the kept one
 *   npm run balance -- --foe-health 1.4    what if every foe had 1.4 times the health? One floor each: 3:1.4,6:1.2
 *   npm run balance -- --clock 1.2         the same for the clock; --retry-clock 0.25 gives every Retry a quarter more of it
 *   npm run balance -- --worth a.json      takes what items are worth from that report: twice as fast while tuning foes and heroes
 *   npm run balance -- --items 600        more climbs for the item trial: before a decision about a single item
 *   npm run balance -- --only styles      styles | items | choice | evos | heroes: just that part
 *   npm run balance -- --only styles --who typical,newcomer --on relaxed,standard --climbs 12
 *                                          just these players on these difficulties: a check that takes a minute
 *
 * What it measures and why: docs/plans/2026-12-30-balance-lab-design.md. How to read it: the balance-analysis skill.
 */
import * as fs from 'fs';
import * as path from 'path';
import { CURRENT_BALANCE_ERA } from '../src/analytics/balanceEras';
import { LAB_FIGHTER_PASSIVES, LAB_WEAPONS } from '../src/lab/catalog';
import { gradeGoals, type ChoiceRow, type HeroTrial, type LabClimbRow } from '../src/lab/balance/goals';
import { buildLabReport, reportToMarkdown, reportToSummary, type LabReport } from '../src/lab/balance/labReport';
import { toRealFights, type RealFight } from '../src/lab/balance/realFights';
import type { WorthTable } from '../src/lab/balance/itemWorth';
import { measureItems, withEvolutions, worthTable, type EvoTrial, type TrialFight } from '../src/lab/balance/shopExperiment';
import { simulateSummitPeakRun } from '../src/lab/balance/simBot';
import { configForStyle, knowsWorth, playStyle, PLAY_STYLES } from '../src/lab/balance/styles';
import type { LabDifficultyId } from '../src/lab/types';
import type { CharacterName } from '../src/types';
import { answerJobs, defaultWorkers, isWorker, runJobs } from './lib/forkPool';
import { fetchBalanceEventsFromPostHog, parseCliFlags } from './lib/posthogFetch';

type Part = 'styles' | 'items' | 'choice' | 'evos' | 'heroes';
interface Job {
  part: Part;
  style: string;
  hero: CharacterName;
  difficulty: LabDifficultyId;
  /** Climbs `from` up to `to`. */
  from: number;
  to: number;
  foeHealth?: Record<number, number>;
  foeClock?: Record<number, number>;
  retryClock?: number;
  /** For shoppers who know what cards are worth. */
  worth?: WorthTable;
}
interface JobResult {
  climbs?: LabClimbRow[];
  trials?: TrialFight[];
  evos?: EvoTrial[];
  heroes?: HeroTrial[];
  choices?: ChoiceRow[];
}

const HEROES = LAB_FIGHTER_PASSIVES.map(p => p.fighter);
const FLOORS = 6;
/** The same climb number is the same mountain for every style, today and in the next report. */
const seedOf = (hero: CharacterName, climb: number): number => 20_000 + HEROES.indexOf(hero) * 1_009 + climb * 7_919;
const round = (x: number, by = 1000): number => Math.round(x * by) / by;

/** Average logarithm of power on floors 2 to 5, with one weapon given and nothing bought. */
const powerWith = (job: Job, seed: number, climb: number, weapon: string, branch?: 'A' | 'B'): number => {
  const { floors } = simulateSummitPeakRun(job.hero, seed, {
    difficulty: job.difficulty,
    ...configForStyle(playStyle(job.style), climb),
    disableShopBuys: true,
    neverStop: true,
    useRetries: false,
    maxFloor: 5,
    injectWeaponId: weapon,
    injectWeaponEvolved: Boolean(branch),
    injectEvoBranch: branch,
  });
  const late = floors.filter(f => f.floor >= 2 && f.floor <= 5);
  return late.reduce((sum, f) => sum + Math.log(f.power), 0) / Math.max(1, late.length);
};

const playEvos = (job: Job): JobResult => {
  const evos: EvoTrial[] = [];
  for (let climb = job.from; climb < job.to; climb++) {
    const seed = seedOf(job.hero, climb) + 700_000_000;
    for (const { id } of LAB_WEAPONS) {
      const [base, A, B] = ([undefined, 'A', 'B'] as const).map(branch => round(powerWith(job, seed, climb, id, branch)));
      evos.push({ weapon: id, base, A, B });
    }
  }
  return { evos };
};

const playHeroes = (job: Job): JobResult => ({
  heroes: Array.from({ length: job.to - job.from }, (_, i) => {
    const climb = job.from + i;
    const { floors } = simulateSummitPeakRun(job.hero, seedOf(job.hero, climb) + 300_000_000, {
      difficulty: job.difficulty,
      foeHealth: job.foeHealth,
      foeClock: job.foeClock,
      retryClock: job.retryClock,
      ...configForStyle(playStyle(job.style), climb, job.worth),
      neverStop: true,
      useRetries: false,
    });
    const late = floors.filter(f => f.floor >= 2 && f.floor <= FLOORS);
    return { hero: job.hero, power: round(late.reduce((sum, f) => sum + Math.log(f.power), 0) / Math.max(1, late.length)) };
  }),
});

const play = (job: Job): JobResult => {
  if (job.part === 'heroes') return playHeroes(job);
  if (job.part === 'evos') return playEvos(job);
  const out = { climbs: [] as LabClimbRow[], trials: [] as TrialFight[], choices: [] as ChoiceRow[] };
  const style = playStyle(job.style);
  for (let climb = job.from; climb < job.to; climb++) {
    const seed = seedOf(job.hero, climb) + (job.part === 'items' ? 500_000_000 : 0);
    const result = simulateSummitPeakRun(job.hero, seed, {
      difficulty: job.difficulty,
      foeHealth: job.foeHealth,
      foeClock: job.foeClock,
      retryClock: job.retryClock,
      ...configForStyle(style, climb, job.worth),
      ...(job.part === 'items' ? { neverStop: true, useRetries: false, recordGear: true } : null),
      ...(job.part === 'choice'
        ? {
            onChoice: ({ floor, damages }) => {
              const average = damages.reduce((a, b) => a + b, 0) / damages.length;
              if (average > 0) out.choices.push({ floor, ratio: round(Math.max(...damages) / average) });
            },
          }
        : null),
    });
    const floors = result.floors.filter(f => f.floor <= FLOORS);
    if (job.part === 'items') {
      for (const f of floors) {
        // Nothing has been bought before floor 1.
        if (f.floor > 1) out.trials.push({ climb: seed, hero: job.hero, floor: f.floor, power: f.power, gear: f.gear ?? [] });
      }
    } else if (job.part === 'styles') {
      out.climbs.push({
        style: job.style,
        hero: job.hero,
        difficulty: job.difficulty,
        seed,
        cleared: floors.some(f => f.floor === FLOORS && f.won),
        floors: floors.map(f => ({ floor: f.floor, won: f.won, power: round(f.power), sets: f.matches, seconds: round(f.durationMs / 1000, 10), purse: f.purse, earned: f.earned, cards: f.cards })),
      });
    }
  }
  return job.part === 'styles' ? { climbs: out.climbs } : job.part === 'items' ? { trials: out.trials } : { choices: out.choices };
};

const SIZES = {
  quick: { styles: 10, items: 80, choice: 2, others: 4, evos: 1, heroes: 10 },
  normal: { styles: 24, items: 200, choice: 3, others: 12, evos: 3, heroes: 30 },
  deep: { styles: 160, items: 1600, choice: 20, others: 80, evos: 12, heroes: 160 },
};

/** `1.4`, or a number for some floors: `3:1.4,6:1.2`. */
const parsePerFloor = (flag: unknown): Record<number, number> | undefined => {
  if (typeof flag !== 'string') return undefined;
  const parts = flag.split(',').map(p => p.split(':').map(Number));
  if (parts.some(p => p.some(x => !(x > 0)))) throw new Error(`${flag}: write 1.4, or 3:1.4,6:1.2`);
  return parts[0].length === 1
    ? Object.fromEntries(Array.from({ length: FLOORS }, (_, i) => [i + 1, parts[0][0]]))
    : Object.fromEntries(parts);
};

const chunk = (base: Omit<Job, 'from' | 'to'>, climbs: number, size: number): Job[] => {
  const jobs: Job[] = [];
  for (let from = 0; from < climbs; from += size) jobs.push({ ...base, from, to: Math.min(climbs, from + size) });
  return jobs;
};

const ROOT = path.resolve(__dirname, '..');
const OUT_JSON = path.join(ROOT, 'docs/balance/lab-report.json');
const OUT_MD = path.join(ROOT, 'docs/balance/lab-report.md');
/** Real fights carry player codes: they stay on this machine (`node_modules/.cache` is never committed). */
const CACHE = path.join(ROOT, 'node_modules/.cache/balance-lab/fights.json');
const CACHE_HOURS = 6;

const realFights = async (fresh: boolean): Promise<{ fights: RealFight[]; note: string }> => {
  const cached = fs.existsSync(CACHE) ? fs.statSync(CACHE).mtimeMs : 0;
  if (!fresh && Date.now() - cached < CACHE_HOURS * 3_600_000) {
    return { fights: toRealFights(JSON.parse(fs.readFileSync(CACHE, 'utf8'))), note: `pulled ${new Date(cached).toISOString().slice(0, 16)}` };
  }
  try {
    const events = await fetchBalanceEventsFromPostHog({ mode: 'lab', minVersion: '0.1.470', days: 30 });
    fs.mkdirSync(path.dirname(CACHE), { recursive: true });
    fs.writeFileSync(CACHE, JSON.stringify(events));
    return { fights: toRealFights(events), note: 'pulled just now' };
  } catch (error) {
    const why = String((error as Error).message).split('\n')[0].slice(0, 120);
    if (cached > 0) return { fights: toRealFights(JSON.parse(fs.readFileSync(CACHE, 'utf8'))), note: `PostHog did not answer (${why}); an older pull is used` };
    return { fights: [], note: `none: ${why}` };
  }
};

const main = async (): Promise<void> => {
  const flags = parseCliFlags(process.argv.slice(2));
  const size = flags.quick ? 'quick' : flags.deep ? 'deep' : 'normal';
  const n = {
    ...SIZES[size],
    ...(Number(flags.items) > 0 ? { items: Number(flags.items) } : null),
    ...(Number(flags.climbs) > 0 ? { styles: Number(flags.climbs), others: Number(flags.climbs) } : null),
  };
  const only = typeof flags.only === 'string' ? (flags.only as Part) : undefined;
  const wants = (part: Part) => !only || only === part;
  const list = (flag: unknown): readonly string[] | null => (typeof flag === 'string' ? flag.split(',') : null);
  const [who, on] = [list(flags.who), list(flags.on)];
  if ((who || on || flags.climbs) && flags.write) throw new Error('--who, --on and --climbs leave players out: they cannot be written as the report.');
  /** The climbs of the players and difficulties asked for (everybody, without `--who` and `--on`). */
  const picked = (job: Job): boolean => job.part !== 'styles' || ((!who || who.includes(job.style)) && (!on || on.includes(job.difficulty)));
  const started = Date.now();

  const workers = Number(flags.workers) || defaultWorkers();
  const foeHealth = parsePerFloor(flags['foe-health']);
  const foeClock = parsePerFloor(flags.clock);
  const retryClock = Number(flags['retry-clock']) || undefined;
  const whatIf = { ...(foeHealth ? { foeHealth } : null), ...(foeClock ? { foeClock } : null), ...(retryClock ? { retryClock } : null) };
  if (Object.keys(whatIf).length > 0 && flags.write) throw new Error('--foe-health, --clock and --retry-clock are what-ifs: they cannot be written as the report.');
  const playAll = (label: string, jobs: Job[]) =>
    runJobs<Job, JobResult>(__filename, jobs.filter(picked).map(job => ({ ...job, ...whatIf })), workers, done => {
      if (process.stderr.isTTY) process.stderr.write(`\r${label} ${done}/${jobs.length}   `);
    });
  const forHeroes = (jobsOf: (hero: CharacterName) => Job[]) => HEROES.flatMap(jobsOf);
  /** Everybody climbs Standard and Challenging: the first is where people play, the second is what the goals are graded on. */
  const bothOf = (style: string, hero: CharacterName, climbs: number, worth?: WorthTable) =>
    (['standard', 'challenging'] as const).flatMap(difficulty => chunk({ part: 'styles', style, hero, difficulty, worth }, climbs, 10));

  // First the item trial and everybody who does not need its answer, then the shoppers who do.
  const known = typeof flags.worth === 'string' ? (JSON.parse(fs.readFileSync(flags.worth, 'utf8')) as LabReport).items : undefined;
  if (known && flags.write) throw new Error('--worth uses the items of an earlier run: it cannot be written as the report.');
  /** Nobody who was asked for needs to know what items are worth. */
  const nobodyAsks = only === 'styles' && who !== null && !PLAY_STYLES.some(s => who.includes(s.id) && knowsWorth(s));
  const first = forHeroes(hero => [
    ...(known || nobodyAsks
      ? []
      : [
          ...chunk({ part: 'items', style: 'random_shop', hero, difficulty: 'standard' }, n.items, 10),
          ...chunk({ part: 'evos', style: 'typical', hero, difficulty: 'standard' }, n.evos, 1),
        ]),
    ...(wants('heroes') ? chunk({ part: 'heroes', style: 'typical', hero, difficulty: 'standard' }, n.heroes, 10) : []),
    ...(wants('styles')
      ? [
          ...PLAY_STYLES.filter(s => !knowsWorth(s)).flatMap(s => bothOf(s.id, hero, n.styles)),
          ...['typical', 'newcomer', 'slow'].flatMap(style => chunk({ part: 'styles', style, hero, difficulty: 'relaxed' }, n.others, 10)),
          ...['typical', 'random_shop'].flatMap(style => chunk({ part: 'styles', style, hero, difficulty: 'big_brain' }, n.others, 10)),
        ]
      : []),
  ]);
  const [firstResults, real] = await Promise.all([
    playAll('Climbs', first),
    flags['no-real'] ? Promise.resolve({ fights: [] as RealFight[], note: 'left out' }) : realFights(Boolean(flags.fresh)),
  ]);
  const trials = firstResults.flatMap(r => r.trials ?? []);
  const items = trials.length > 0 ? withEvolutions(measureItems(trials), firstResults.flatMap(r => r.evos ?? [])) : [];
  const worth = worthTable(known ?? items);
  const second = forHeroes(hero => [
    ...(wants('heroes') ? chunk({ part: 'heroes', style: 'planner', hero, difficulty: 'standard', worth }, n.heroes, 10) : []),
    ...(wants('choice') ? chunk({ part: 'choice', style: 'planner', hero, difficulty: 'standard', worth }, n.choice, 3) : []),
    ...(wants('styles')
      ? [
          ...PLAY_STYLES.filter(knowsWorth).flatMap(s => bothOf(s.id, hero, n.styles, worth)),
          ...chunk({ part: 'styles', style: 'planner', hero, difficulty: 'big_brain', worth }, n.others, 10),
        ]
      : []),
  ]);
  const results = [...firstResults, ...(await playAll('Experts', second))];
  if (process.stderr.isTTY) process.stderr.write('\r');

  const climbs = results.flatMap(r => r.climbs ?? []);
  const choices = results.flatMap(r => r.choices ?? []);
  const heroTrials = results.flatMap(r => r.heroes ?? []);
  const before = typeof flags.against === 'string' ? flags.against : OUT_JSON;
  const previous = fs.existsSync(before) ? (JSON.parse(fs.readFileSync(before, 'utf8')) as LabReport) : undefined;
  const report = buildLabReport({
    version: JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version,
    era: CURRENT_BALANCE_ERA.id,
    size,
    goals: climbs.length > 0 ? gradeGoals({ climbs, items, choices, heroes: heroTrials }) : [],
    climbs,
    items,
    trialClimbs: new Set(trials.map(t => t.climb)).size,
    choices,
    heroTrials,
    real: real.fights,
    realNote: real.note,
    seconds: Math.round((Date.now() - started) / 1000),
  });

  const markdown = reportToMarkdown(report, previous);
  if (flags.write) {
    if (only || size === 'quick') throw new Error('--write needs a full run: leave out --only and --quick.');
    fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 1)}\n`);
    fs.writeFileSync(OUT_MD, markdown);
  }
  if (typeof flags.out === 'string') fs.writeFileSync(flags.out, flags.out.endsWith('.json') ? JSON.stringify(report) : markdown);
  console.log(flags.full ? markdown : reportToSummary(report, previous));
  if (flags.write) console.log(`\nWritten: ${path.relative(ROOT, OUT_MD)} and .json`);
};

if (isWorker()) answerJobs(play);
else
  main().catch(error => {
    console.error(error);
    process.exit(1);
  });
