/**
 * TrioEvo Human Bot Calibration CLI (`npm run balance:calibrate-bot`).
 * Calibrates a `BotProfile` from live PostHog fights or a local export (`--posthog <file>`).
 */
import * as fs from 'fs';
import * as path from 'path';
import { calibrateBotFromPostHog, renderCalibrationMarkdown } from '../src/adventure/balance/botCalibrator';
import { loadLocalEnv } from './lib/loadEnv';
import { fetchHumanCalibrationEventsFromPostHog, parsePostHogFile } from './lib/posthogFetch';

const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_OUT_PATH = path.join(ROOT_DIR, 'docs', 'calibrated-bot.json');

interface CliArgs {
  help: boolean;
  live: boolean;
  posthogPath?: string;
  includeDev: boolean;
  maxRows: number;
  format: 'md' | 'json';
  write: boolean;
  outPath: string;
}

const HELP_TEXT = `TrioEvo Human Bot Calibration CLI (PostHog -> BotProfile)

Usage:
  npm run balance:calibrate-bot -- [options]
  npx tsx scripts/balance-calibrate-bot.ts [options]

Options:
  --live                 Fetch clean prod human fights + recordings from PostHog (auto-loads .env.local)
  --posthog <path>       Calibrate from a local PostHog JSON / { events|results } / HogQL / NDJSON file
  --include-dev          Allow env='dev' rows (Playwright E2E bot signatures remain excluded)
  --max-rows <N>         Maximum PostHog rows to pull in --live mode (default: 500)
  --format <md|json>     Output format to stdout (default: md)
  --write                Write calibrated profile & aggregate stats to docs/calibrated-bot.json
  --out <path>           Custom output JSON path for --write (default: docs/calibrated-bot.json)
  -h, --help             Show this help message`;

const parseArgs = (argv: readonly string[]): CliArgs => {
  const args: CliArgs = {
    help: false, live: false, includeDev: false, maxRows: 500,
    format: 'md', write: false, outPath: DEFAULT_OUT_PATH,
  };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value after ${tok}`);
      return argv[++i];
    };
    if (tok === '-h' || tok === '--help') args.help = true;
    else if (tok === '--live') args.live = true;
    else if (tok === '--posthog') args.posthogPath = next();
    else if (tok === '--include-dev') args.includeDev = true;
    else if (tok === '--write') args.write = true;
    else if (tok === '--out') args.outPath = path.resolve(next());
    else if (tok === '--max-rows') {
      const n = Number(next());
      if (!Number.isInteger(n) || n <= 0) throw new Error('--max-rows requires a positive integer.');
      args.maxRows = n;
    } else if (tok === '--format') {
      const f = next().toLowerCase();
      if (f !== 'md' && f !== 'json') throw new Error(`Invalid --format "${f}". Expected md or json.`);
      args.format = f;
    } else {
      throw new Error(`Unknown argument "${tok}". Run with --help for usage.`);
    }
  }
  return args;
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(HELP_TEXT); return; }

  loadLocalEnv(ROOT_DIR);
  let events: Record<string, unknown>[];
  let source: string;
  if (args.posthogPath) {
    events = parsePostHogFile(args.posthogPath);
    source = `posthog-file:${path.basename(args.posthogPath)}`;
  } else {
    const apiKey = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
    if (!apiKey) throw new Error('Missing POSTHOG_PERSONAL_API_KEY. Set it in .env.local or pass --posthog <path-to-export.json>.');
    events = await fetchHumanCalibrationEventsFromPostHog({ apiKey, includeDev: args.includeDev, maxRows: args.maxRows });
    source = 'posthog-live';
  }

  const result = calibrateBotFromPostHog(events, { includeDev: args.includeDev, source });
  if (args.write) {
    fs.mkdirSync(path.dirname(args.outPath), { recursive: true });
    fs.writeFileSync(args.outPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    console.error(`Wrote ${path.relative(ROOT_DIR, args.outPath)} (${result.audit.kept} clean human fights, ${result.audit.unhintedSetsExtracted} unhinted Sets).`);
  }
  console.log(args.format === 'json' ? JSON.stringify(result, null, 2) : renderCalibrationMarkdown(result));
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
