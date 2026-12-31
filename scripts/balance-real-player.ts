/**
 * Hero balance for real players (`npm run balance:real-player`).
 *
 *   npm run balance:real-player [-- --climbs 100] [--difficulty standard] [--write] [--check]
 *   npm run balance:real-player:compare [-- --file fights.json]
 *
 * `--compare` puts the committed predictions beside every real fight of the current balance era, and exits 1 when
 * people are losing (or winning) far more than predicted with a hero. Without `--file` it reads PostHog.
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  compareWithRealFights,
  playRealPlayerJob,
  realPlayerJobs,
  toRealPlayerReport,
  type RealPlayerJob,
  type RealPlayerReport,
  type RealPlayerRow,
} from '../src/lab/balance/realPlayerAudit';
import type { LabDifficultyId } from '../src/lab/types';
import { compareSemver } from '../src/analytics/balanceEras';
import { answerJobs, defaultWorkers, isWorker, runJobs } from './lib/forkPool';
import { fetchBalanceEventsFromPostHog, mdTable, parseCliFlags, parsePostHogFile, resolveEraMinVersion } from './lib/posthogFetch';

const OUT_JSON = path.resolve(__dirname, '../docs/balance/real-player-report.json');
const OUT_MD = path.resolve(__dirname, '../docs/balance/real-player-report.md');
const NAMES: Record<LabDifficultyId, string> = { relaxed: 'Relaxed', standard: 'Standard', challenging: 'Challenging', big_brain: 'Big Brain' };

const pct = (x: number) => `${Math.round(x * 100)}%`;
const floorWins = (r: RealPlayerRow) =>
  Object.values(r.floors).map(f => (f.tries > 0 ? pct(f.wins / f.tries) : '-')).join(' / ');

const toMarkdown = (report: RealPlayerReport): string =>
  [
    '# Hero balance for real players',
    '',
    `Every hero, ${report.climbsPerHero} climbs a row, played by the measured player in \`src/lab/balance/playerModel.ts\`. Written by \`npm run balance:real-player -- --write\`.`,
    '',
    '**Cleared** uses up to 2 Retries. **No fight lost** is the same climb with none. Alternate playstyle rows (such as **Sleepy Sloth (4s wait)**) test deliberate hero habits alongside the default player.',
    ...(Object.keys(NAMES) as LabDifficultyId[]).flatMap(d => {
      const rows = report.rows.filter(r => r.difficulty === d).sort((a, b) => b.clearRate - a.clearRate);
      if (rows.length === 0) return [];
      return [
        '',
        `## ${NAMES[d]}`,
        '',
        ...mdTable(
          ['Hero', 'Cleared', 'No fight lost', 'Fights won on Floors 1–6'],
          ['l', 'r', 'r', 'l'],
          rows.map(r => [r.label ?? r.hero, pct(r.clearRate), pct(r.flawlessRate), floorWins(r)])
        ),
      ];
    }),
    '',
    report.failures.length > 0 ? `**Out of range:**\n\n${report.failures.map(f => `- ${f}`).join('\n')}` : 'Every hero is in range on Standard.',
    '',
  ].join('\n');

const compare = async (file: string | undefined) => {
  if (!fs.existsSync(OUT_JSON)) throw new Error('No predictions yet. Run `npm run balance:real-player -- --write` first.');
  const report = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8')) as RealPlayerReport;
  // Fights from before the last balance change were played on other numbers.
  const minVersion = resolveEraMinVersion('current', 'lab');
  const isCurrent = (e: Record<string, unknown>) =>
    compareSemver(String(((e.properties ?? e) as Record<string, unknown>).app_version ?? '0.0.0'), minVersion) >= 0;
  const events = (file ? parsePostHogFile(file) : await fetchBalanceEventsFromPostHog({ mode: 'lab' })).filter(isCurrent);
  const rows = compareWithRealFights(report.rows, events);
  if (rows.length === 0) {
    console.log('No real fights on the current balance era yet.');
    return;
  }
  console.log(
    mdTable(
      ['Hero', 'First tries', 'Lost', 'Predicted lost', 'Chance', 'Verdict'],
      ['l', 'r', 'r', 'r', 'r', 'l'],
      rows.map(r => [r.hero, r.fights, r.lost, r.expectedLost.toFixed(1), pct(r.chance), r.verdict])
    ).join('\n')
  );
  if (rows.some(r => r.verdict === 'harder than predicted' || r.verdict === 'easier than predicted')) {
    console.error('\nThe simulator is wrong about a hero above. Fix the player model before changing hero numbers.');
    process.exitCode = 1;
  }
};

const audit = async (flags: Record<string, string | boolean>) => {
  const climbs = Number(flags.climbs) || 100;
  const only = typeof flags.difficulty === 'string' ? (flags.difficulty as LabDifficultyId) : undefined;
  const jobs = realPlayerJobs({ climbs, ...(only ? { difficulties: [only] } : {}) });
  const report = toRealPlayerReport(climbs, await runJobs<RealPlayerJob, RealPlayerRow>(__filename, jobs, defaultWorkers()));
  for (const r of report.rows) {
    console.log(`${NAMES[r.difficulty].padEnd(12)}${(r.label ?? r.hero).padEnd(24)}cleared ${pct(r.clearRate).padStart(4)}  no fight lost ${pct(r.flawlessRate).padStart(4)}  floors ${floorWins(r)}`);
  }
  if (flags.write) {
    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.writeFileSync(OUT_MD, toMarkdown(report), 'utf8');
  }
  for (const f of report.failures) console.error(`✗ ${f}`);
  if (flags.check && report.failures.length > 0) process.exitCode = 1;
};

const flags = parseCliFlags(process.argv.slice(2));
if (isWorker()) {
  answerJobs(playRealPlayerJob);
} else if (flags.compare) {
  compare(typeof flags.file === 'string' ? flags.file : undefined).catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
} else {
  void audit(flags);
}
