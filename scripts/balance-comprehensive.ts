#!/usr/bin/env npx tsx
/**
 * Comprehensive Multi-Core Balance Pipeline CLI (`npm run balance:comprehensive`).
 *
 * Run whenever weapons, evolutions, fighters, or combat rules change non-trivially.
 * Fans out across CPU cores to evaluate all 60 weapons, 180 evolutions (incl. `{evo}`
 * counter scaling & Oracle bot-blindness separation), 15 fighters, 6-tier Human Gauntlet,
 * Red-Team 15-shell + 3-Overlord + Summit A18 audit, Automated Combo Hunter, Synergy-Pair
 * Epistasis Matrix, Endless 1×–6× Scaling Sweep, and optional Live PostHog blend.
 *
 * Usage:
 *   npm run balance:comprehensive                                  # standard (~3-5 min)
 *   npm run balance:comprehensive -- --mode quick                  # fast wave check (~60-90s)
 *   npm run balance:comprehensive -- --mode deep --write --live    # deep lock-in + write docs
 *   npm run balance:comprehensive -- --baseline docs/balance-comprehensive.json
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

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);

const hasFlag = (f: string): boolean => args.includes(f);
const getArg = (f: string): string | undefined => {
  const i = args.indexOf(f);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
};

const modeRaw = getArg('--mode') ?? 'standard';
const mode: ComprehensiveMode =
  modeRaw === 'quick' || modeRaw === 'deep' ? modeRaw : 'standard';
const cfg = COMPREHENSIVE_PRESETS[mode];

const loadCalibratedBot = (): BotProfile => {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/calibrated-bot.json'), 'utf8'));
    if (raw?.profile) return raw.profile as BotProfile;
  } catch {
    // fallback to default calibrated human bot
  }
  return DEFAULT_CALIBRATED_HUMAN_BOT;
};

// ─── Worker Mode (invoked by coordinator across CPU cores) ───────────────────

const workerSuite = getArg('--worker');
const workerOut = getArg('--out');

if (workerSuite && workerOut) {
  const t0 = Date.now();
  let payload: unknown;
  if (workerSuite === 'static') {
    payload = runStaticAudit();
  } else if (workerSuite === 'weapons') {
    payload = runWeaponsSuite(cfg);
  } else if (workerSuite === 'evos') {
    const shard = Number(getArg('--shard') ?? 0);
    const shards = Number(getArg('--shards') ?? 1);
    payload = runEvolutionsSuite(cfg, { shard, shards });
  } else if (workerSuite === 'gauntlet') {
    payload = runGauntletSuite(cfg, loadCalibratedBot(), msg => console.log(`  [gauntlet] ${msg}`));
  } else if (workerSuite === 'redteam') {
    payload = runRedTeamSuite(cfg);
  } else if (workerSuite === 'endless') {
    payload = runEndlessAndAxisSuite(cfg);
  } else {
    throw new Error(`Unknown worker suite: ${workerSuite}`);
  }
  fs.mkdirSync(path.dirname(workerOut), { recursive: true });
  fs.writeFileSync(workerOut, JSON.stringify(payload));
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[worker:${workerSuite}${getArg('--shard') ? `#${getArg('--shard')}` : ''}] done in ${sec}s`);
  process.exit(0);
}

// ─── Coordinator Mode ────────────────────────────────────────────────────────

interface WorkerSpec {
  id: string;
  suite: string;
  outPath: string;
  extraArgs?: string[];
}

const spawnWorker = (spec: WorkerSpec): Promise<void> =>
  new Promise((resolve, reject) => {
    const cliArgs = [
      'tsx',
      path.join(ROOT, 'scripts/balance-comprehensive.ts'),
      '--mode',
      mode,
      '--worker',
      spec.suite,
      '--out',
      spec.outPath,
      ...(spec.extraArgs ?? []),
    ];
    const child = spawn('npx', cliArgs, {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=4096' },
    });
    let stderr = '';
    child.stdout.on('data', chunk => {
      const text = chunk.toString().trim();
      for (const line of text.split('\n')) {
        if (line && !line.startsWith('npm notice')) console.log(`  ${line}`);
      }
    });
    child.stderr.on('data', chunk => {
      stderr += chunk.toString();
    });
    child.on('close', code => {
      if (code === 0) resolve();
      else reject(new Error(`Worker ${spec.id} exited with code ${code}:\n${stderr.slice(-1000)}`));
    });
  });

const pullPostHogAlerts = (): ComprehensiveBalanceReport['posthogAlerts'] => {
  const alerts: NonNullable<ComprehensiveBalanceReport['posthogAlerts']> = [];
  for (const m of ['adventure', 'spire'] as const) {
    try {
      const out = execSync(
        `npx tsx scripts/balance-power-rank.ts --live --mode ${m} --era all --solo-tester --format json`,
        { cwd: ROOT, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }
      );
      const parsed = JSON.parse(out);
      for (const a of parsed.alerts ?? []) {
        if (a.kind === 'STALE_DATA' || a.kind === 'HUMAN_DROUGHT_GAP') continue;
        alerts.push({
          mode: m,
          kind: a.kind,
          category: a.category,
          itemId: a.itemId,
          detail: a.detail,
        });
      }
    } catch {
      // ignore if PostHog key absent or offline
    }
  }
  return alerts;
};

async function main() {
  const t0 = Date.now();
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const appVersion = String(pkg.version ?? '0.0.0');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-bal-comp-'));
  const cpuCount = Math.max(2, os.cpus().length);
  const evoShards = cpuCount >= 8 ? 4 : 2;

  console.log(
    `NShapes Comprehensive Balance Pipeline (v${appVersion} | mode=${mode} | cpus=${cpuCount} | evoShards=${evoShards})`
  );

  const workers: WorkerSpec[] = [
    { id: 'static', suite: 'static', outPath: path.join(tmpDir, 'static.json') },
    { id: 'weapons', suite: 'weapons', outPath: path.join(tmpDir, 'weapons.json') },
    { id: 'gauntlet', suite: 'gauntlet', outPath: path.join(tmpDir, 'gauntlet.json') },
    { id: 'redteam', suite: 'redteam', outPath: path.join(tmpDir, 'redteam.json') },
    { id: 'endless', suite: 'endless', outPath: path.join(tmpDir, 'endless.json') },
  ];
  for (let s = 0; s < evoShards; s++) {
    workers.push({
      id: `evos-${s}`,
      suite: 'evos',
      outPath: path.join(tmpDir, `evos-${s}.json`),
      extraArgs: ['--shard', String(s), '--shards', String(evoShards)],
    });
  }

  try {
    await Promise.all(workers.map(spawnWorker));

    const staticAudit = JSON.parse(fs.readFileSync(path.join(tmpDir, 'static.json'), 'utf8'));
    const weapons = JSON.parse(fs.readFileSync(path.join(tmpDir, 'weapons.json'), 'utf8'));
    const gauntlet = JSON.parse(fs.readFileSync(path.join(tmpDir, 'gauntlet.json'), 'utf8'));
    const redTeam = JSON.parse(fs.readFileSync(path.join(tmpDir, 'redteam.json'), 'utf8'));
    const endlessAndAxis = JSON.parse(fs.readFileSync(path.join(tmpDir, 'endless.json'), 'utf8'));
    const evolutions: ComprehensiveEvoRow[] = [];
    for (let s = 0; s < evoShards; s++) {
      const chunk = JSON.parse(fs.readFileSync(path.join(tmpDir, `evos-${s}.json`), 'utf8'));
      evolutions.push(...chunk);
    }

    const posthogAlerts = hasFlag('--live') ? pullPostHogAlerts() : undefined;
    const durationSec = (Date.now() - t0) / 1000;

    const report = assembleComprehensiveReport({
      appVersion,
      mode,
      durationSec,
      staticAudit,
      weapons,
      evolutions,
      gauntlet,
      redTeam,
      endlessAndAxis,
      posthogAlerts,
    });

    let baseline: ComprehensiveBalanceReport | null = null;
    const baselinePath = getArg('--baseline');
    if (baselinePath && fs.existsSync(baselinePath)) {
      baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    }

    const md = renderComprehensiveBalanceMarkdown(report, baseline);
    const outJsonPath = getArg('--out-json') ?? path.join(ROOT, 'docs/balance-comprehensive.json');
    const outMdPath = getArg('--out-md') ?? path.join(ROOT, 'docs/balance-comprehensive-report.md');

    if (hasFlag('--write') || getArg('--out-json')) {
      fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
      fs.writeFileSync(outJsonPath, JSON.stringify(report, null, 2));
      console.log(`Wrote ${outJsonPath}`);
    }
    if (hasFlag('--write') || getArg('--out-md')) {
      fs.mkdirSync(path.dirname(outMdPath), { recursive: true });
      fs.writeFileSync(outMdPath, md);
      console.log(`Wrote ${outMdPath}`);
    }

    console.log('\n' + md);

    if (hasFlag('--check')) {
      const m = report.health.metrics;
      const failures: string[] = [];
      if (m.weaponsWithSoftCap > 0) failures.push(`weaponsWithSoftCap=${m.weaponsWithSoftCap} (must be 0)`);
      if (m.untriggerableEvosCount > 0) failures.push(`untriggerableEvosCount=${m.untriggerableEvosCount} (must be 0)`);
      if (m.redTeamHardViolations > 0) failures.push(`redTeamHardViolations=${m.redTeamHardViolations} (must be 0)`);
      if (failures.length > 0) {
        console.error('CHECK FAILED:\n  - ' + failures.join('\n  - '));
        process.exit(1);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
