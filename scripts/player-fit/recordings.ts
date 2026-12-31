/** Recorded fights from PostHog (read only), and the versions of the game they were played on, unpacked from git. */
import { execFileSync } from 'child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { POSTHOG_PROJECT_ID } from '../../src/analytics/config';
import { loadLocalEnv, queryWindows, runHogql } from '../lib/posthogFetch';

const ROOT = join(__dirname, '../..');
/** Real fights carry player codes: they stay in here, which git ignores. */
export const CACHE = join(ROOT, 'node_modules/.cache/player-fit');
export const RECORDINGS = join(CACHE, 'recordings.json');
/** Not in node_modules: "@/" imports are not looked up in there. */
export const VERSIONS = join(tmpdir(), 'trioevo-versions');

export interface Recorded { id: string; ts: string; p: Record<string, unknown> }

export const pullRecordings = async (days: number): Promise<Recorded[]> => {
  loadLocalEnv();
  const key = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
  if (!key) throw new Error('Missing POSTHOG_PERSONAL_API_KEY (query:read) in .env.local.');
  const host = process.env.POSTHOG_API_HOST ?? 'https://us.posthog.com';
  const found = new Map<string, Recorded>();
  await Promise.all(
    queryWindows(days).map(async ({ from, to }) => {
      let after = from;
      for (;;) {
        const { results } = await runHogql(host, POSTHOG_PROJECT_ID, key,
          `SELECT toString(events.timestamp) AS ts, toString(uuid) AS id, properties FROM events WHERE event = 'fight_ended'
           AND events.timestamp >= toDateTime64('${after}', 6) AND events.timestamp < toDateTime('${to}')
           AND toString(properties.mode) = 'lab' AND toString(properties.env) = 'prod' ORDER BY events.timestamp LIMIT 50`);
        for (const [ts, id, p] of results as [string, string, unknown][]) {
          found.set(id, { ts, id, p: (typeof p === 'string' ? JSON.parse(p) : p) as Record<string, unknown> });
        }
        if (results.length < 50) break;
        after = String(results[results.length - 1][0]).replace('T', ' ').replace(/(Z|[+-]\d\d:\d\d)$/, '');
      }
    })
  );
  const rows = [...found.values()].sort((a, b) => a.ts.localeCompare(b.ts));
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(RECORDINGS, JSON.stringify(rows));
  return rows;
};

export const loadRecordings = (): Recorded[] => JSON.parse(readFileSync(RECORDINGS, 'utf8')) as Recorded[];

/** Before v0.1.499 the hint was chosen on the screen (`handleUseHint` in LabMode.tsx). The same rule, word for word. */
const HINT_BEFORE_499 = `
export const pickLabHintSet = (fight: any, _run: any, all: any[]): any => {
  const orchardFreeSets = findValidLabSets(fight.board, fight.activeAttributes, { avoidOrchard: true });
  const sets = orchardFreeSets.length > 0 ? orchardFreeSets : all;
  return sets.find((s: any) => !s.some((c: any) => c.isTrapSpike)) ?? sets[0];
};
`;

const git = (...args: string[]): Buffer => execFileSync('git', args, { cwd: ROOT, maxBuffer: 1 << 30 });

/** The commit that shipped a version: ours end in "(v0.1.498)". */
const commitOf = (version: string): string | undefined =>
  git('log', 'origin/main', '--format=%H %s').toString().split('\n').find(l => l.endsWith(`(v${version})`))?.split(' ')[0];

/**
 * An older version of the game with today's simulated player in it. `null` when it cannot be found.
 * The player is copied again every time, so what is being tested is always the working copy.
 */
export const unpackVersion = (version: string): string | null => {
  const dir = join(VERSIONS, version);
  if (!existsSync(join(dir, 'src/lab/engine.ts'))) {
    const commit = commitOf(version);
    if (!commit) return null;
    mkdirSync(dir, { recursive: true });
    execFileSync('tar', ['-x', '-C', dir], { input: git('archive', commit, 'src', 'tsconfig.json', 'package.json') });
    const file = join(dir, 'src/lab/replay.ts');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^const restoreRunFromInitial/m, 'export const restoreRunFromInitial'));
    const engine = join(dir, 'src/lab/engine.ts');
    if (!readFileSync(engine, 'utf8').includes('export const pickLabHintSet')) appendFileSync(engine, HINT_BEFORE_499);
  }
  // Linked again every time: the checkout that unpacked it may be gone by now.
  rmSync(join(dir, 'node_modules'), { force: true });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  rmSync(join(dir, 'src/lab/balance'), { recursive: true, force: true });
  cpSync(join(ROOT, 'src/lab/balance'), join(dir, 'src/lab/balance'), { recursive: true });
  if (!existsSync(join(dir, 'src/lab/prices.ts'))) cpSync(join(ROOT, 'src/lab/prices.ts'), join(dir, 'src/lab/prices.ts'));
  return dir;
};
