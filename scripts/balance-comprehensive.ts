#!/usr/bin/env npx tsx
/**
 * Comprehensive Multi-Core Balance Pipeline CLI (`npm run balance:comprehensive`).
 * Usage: npm run balance:comprehensive -- [--mode quick|standard|deep] [--write] [--live] [--check] [--baseline <json>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';
import {
  COMPREHENSIVE_PRESETS,
  assembleComprehensiveReport,
  renderComprehensiveBalanceMarkdown,
  runEndlessAndAxisSuite,
  runEvolutionsSuite,
  runGauntletSuite,
  runRedTeamSuite,
  runStaticAudit,
  runWeaponsSuite,
  type ComprehensiveBalanceReport,
  type ComprehensiveEvoRow,
  type ComprehensiveMode,
} from '../src/adventure/balance/comprehensive';
import { DEFAULT_CALIBRATED_HUMAN_BOT } from '../src/adventure/balance/gauntlet';
import type { BotProfile } from '../src/adventure/engine/bot';
import { parseCliFlags } from './lib/posthogFetch';

const ROOT = path.resolve(__dirname, '..');
const flags = parseCliFlags(process.argv.slice(2));
const strFlag = (k: string) => (typeof flags[k] === 'string' ? (flags[k] as string) : undefined);

const modeRaw = strFlag('mode') ?? 'standard';
const mode: ComprehensiveMode = modeRaw === 'quick' || modeRaw === 'deep' ? modeRaw : 'standard';
const cfg = COMPREHENSIVE_PRESETS[mode];

const loadCalibratedBot = (): BotProfile => {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/calibrated-bot.json'), 'utf8'));
    if (raw?.profile) return raw.profile as BotProfile;
  } catch { /* fallback to default calibrated human bot */ }
  return DEFAULT_CALIBRATED_HUMAN_BOT;
};

// ─── Worker Mode ────────────────────────────────────────────────────────────
const workerSuite = strFlag('worker');
const workerOut = strFlag('out');
if (workerSuite && workerOut) {
  const t0 = Date.now();
  const runners: Record<string, () => unknown> = {
    static: () => runStaticAudit(),
    weapons: () => runWeaponsSuite(cfg),
    evos: () => runEvolutionsSuite(cfg, { shard: Number(strFlag('shard') ?? 0), shards: Number(strFlag('shards') ?? 1) }),
    gauntlet: () => runGauntletSuite(cfg, loadCalibratedBot(), msg => console.log(`  [gauntlet] ${msg}`)),
    redteam: () => runRedTeamSuite(cfg),
    endless: () => runEndlessAndAxisSuite(cfg),
  };
  if (!runners[workerSuite]) throw new Error(`Unknown worker suite: ${workerSuite}`);
  fs.mkdirSync(path.dirname(workerOut), { recursive: true });
  fs.writeFileSync(workerOut, JSON.stringify(runners[workerSuite]()));
  console.log(`[worker:${workerSuite}${strFlag('shard') ? `#${strFlag('shard')}` : ''}] done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  process.exit(0);
}

// ─── Coordinator Mode ───────────────────────────────────────────────────────
interface WorkerSpec { id: string; suite: string; outPath: string; extraArgs?: string[]; }

const spawnWorker = (spec: WorkerSpec): Promise<void> =>
  new Promise((resolve, reject) => {
    const child = spawn(
      'npx',
      ['tsx', path.join(ROOT, 'scripts/balance-comprehensive.ts'), '--mode', mode, '--worker', spec.suite, '--out', spec.outPath, ...(spec.extraArgs ?? [])],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=4096' } }
    );
    let stderr = '';
    child.stdout.on('data', chunk => {
      for (const line of chunk.toString().trim().split('\n')) {
        if (line && !line.startsWith('npm notice')) console.log(`  ${line}`);
      }
    });
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`Worker ${spec.id} exited with code ${code}:\n${stderr.slice(-1000)}`)));
  });

const pullPostHogAlerts = (): ComprehensiveBalanceReport['posthogAlerts'] => {
  const alerts: NonNullable<ComprehensiveBalanceReport['posthogAlerts']> = [];
  for (const m of ['adventure', 'spire'] as const) {
    try {
      const out = execSync(`npx tsx scripts/balance-power-rank.ts --live --mode ${m} --era all --solo-tester --format json`, {
        cwd: ROOT, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
      });
      for (const a of JSON.parse(out).alerts ?? []) {
        if (a.kind !== 'STALE_DATA' && a.kind !== 'HUMAN_DROUGHT_GAP') {
          alerts.push({ mode: m, kind: a.kind, category: a.category, itemId: a.itemId, detail: a.detail });
        }
      }
    } catch { /* ignore if PostHog key absent or offline */ }
  }
  return alerts;
};

async function main() {
  const t0 = Date.now();
  const appVersion = String(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version ?? '0.0.0');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-bal-comp-'));
  const cpuCount = Math.max(2, os.cpus().length);
  const evoShards = cpuCount >= 8 ? 4 : 2;
  console.log(`TrioEvo Comprehensive Balance Pipeline (v${appVersion} | mode=${mode} | cpus=${cpuCount} | evoShards=${evoShards})`);

  const readTmp = (name: string) => JSON.parse(fs.readFileSync(path.join(tmpDir, name), 'utf8'));
  const workers: WorkerSpec[] = [
    ...['static', 'weapons', 'gauntlet', 'redteam', 'endless'].map(s => ({ id: s, suite: s, outPath: path.join(tmpDir, `${s}.json`) })),
    ...Array.from({ length: evoShards }, (_, s) => ({
      id: `evos-${s}`, suite: 'evos', outPath: path.join(tmpDir, `evos-${s}.json`),
      extraArgs: ['--shard', String(s), '--shards', String(evoShards)],
    })),
  ];

  try {
    await Promise.all(workers.map(spawnWorker));
    const evolutions: ComprehensiveEvoRow[] = Array.from({ length: evoShards }, (_, s) => readTmp(`evos-${s}.json`)).flat();
    const report = assembleComprehensiveReport({
      appVersion, mode, durationSec: (Date.now() - t0) / 1000,
      staticAudit: readTmp('static.json'), weapons: readTmp('weapons.json'), evolutions,
      gauntlet: readTmp('gauntlet.json'), redTeam: readTmp('redteam.json'), endlessAndAxis: readTmp('endless.json'),
      posthogAlerts: flags.live ? pullPostHogAlerts() : undefined,
    });

    const basePath = strFlag('baseline');
    const baseline: ComprehensiveBalanceReport | null = basePath && fs.existsSync(basePath) ? JSON.parse(fs.readFileSync(basePath, 'utf8')) : null;
    const md = renderComprehensiveBalanceMarkdown(report, baseline);
    const outJson = strFlag('out-json') ?? path.join(ROOT, 'docs/balance-comprehensive.json');
    const outMd = strFlag('out-md') ?? path.join(ROOT, 'docs/balance-comprehensive-report.md');

    if (flags.write || strFlag('out-json')) {
      fs.mkdirSync(path.dirname(outJson), { recursive: true });
      fs.writeFileSync(outJson, JSON.stringify(report, null, 2));
      console.log(`Wrote ${outJson}`);
    }
    if (flags.write || strFlag('out-md')) {
      fs.mkdirSync(path.dirname(outMd), { recursive: true });
      fs.writeFileSync(outMd, md);
      console.log(`Wrote ${outMd}`);
    }
    console.log('\n' + md);

    if (flags.check) {
      const m = report.health.metrics;
      const failures = [
        m.weaponsWithSoftCap > 0 && `weaponsWithSoftCap=${m.weaponsWithSoftCap} (must be 0)`,
        m.untriggerableEvosCount > 0 && `untriggerableEvosCount=${m.untriggerableEvosCount} (must be 0)`,
        m.redTeamHardViolations > 0 && `redTeamHardViolations=${m.redTeamHardViolations} (must be 0)`,
      ].filter(Boolean) as string[];
      if (failures.length) { console.error('CHECK FAILED:\n  - ' + failures.join('\n  - ')); process.exit(1); }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch(err => { console.error(err); process.exit(1); });
