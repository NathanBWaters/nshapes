#!/usr/bin/env npx tsx
/**
 * Deep Multi-Core "State of Balance" Marathon CLI (`npm run balance:marathon`).
 *
 * Pure measurement / diagnostic benchmark (ZERO edits to game data). Runs 6 orthogonal
 * deep suites across parallel CPU workers with automatic per-shard JSON checkpoints
 * so multi-hour runs report live progress/ETA and can be resumed safely.
 *
 * Usage:
 *   npm run balance:marathon                         # ~90–115 min full 2-hour marathon (--mode marathon --write)
 *   npm run balance:marathon:smoke                   # ~25s smoke & throughput check (--mode smoke)
 *   npx tsx scripts/balance-marathon.ts --mode deep --write     # ~15 min deep benchmark
 *   npx tsx scripts/balance-marathon.ts --mode marathon --workers 12 --resume --write
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  MARATHON_PRESETS,
  assembleMarathonReport,
  renderMarathonMarkdown,
  runMarathonArchetypesShard,
  runMarathonCampaignShard,
  runMarathonEncountersShard,
  runMarathonEvolutionaryShard,
  runMarathonOrganicSpireShard,
  runMarathonPairsShard,
  type ArchetypesShardResult,
  type CampaignShardResult,
  type EncountersShardResult,
  type EvolutionaryShardResult,
  type MarathonMode,
  type OrganicSpireShardResult,
  type PairsShardResult,
} from '../src/adventure/balance/marathon';

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);

const hasFlag = (f: string): boolean => args.includes(f);
const getArg = (f: string): string | undefined => {
  const i = args.indexOf(f);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
};

const modeRaw = getArg('--mode') ?? 'marathon';
const mode: MarathonMode =
  modeRaw === 'smoke' || modeRaw === 'deep' || modeRaw === 'marathon' ? modeRaw : 'marathon';
const cfg = MARATHON_PRESETS[mode];

// ─── Worker Mode (invoked per shard by coordinator) ──────────────────────────

const workerSuite = getArg('--worker');
const workerOut = getArg('--out');

if (workerSuite && workerOut) {
  const shard = Number(getArg('--shard') ?? 0);
  const shards = Number(getArg('--shards') ?? 1);
  const t0 = Date.now();
  let payload: unknown;

  if (workerSuite === 'm1_pairs') {
    payload = runMarathonPairsShard(cfg, shard, shards);
  } else if (workerSuite === 'm2_evo') {
    payload = runMarathonEvolutionaryShard(cfg, shard, shards);
  } else if (workerSuite === 'm3_arch') {
    payload = runMarathonArchetypesShard(cfg, shard, shards);
  } else if (workerSuite === 'm4_enc') {
    payload = runMarathonEncountersShard(cfg, shard, shards);
  } else if (workerSuite === 'm5_spire') {
    payload = runMarathonOrganicSpireShard(cfg, shard, shards);
  } else if (workerSuite === 'm6_camp') {
    payload = runMarathonCampaignShard(cfg, shard, shards);
  } else {
    throw new Error(`Unknown marathon worker suite: ${workerSuite}`);
  }

  fs.mkdirSync(path.dirname(workerOut), { recursive: true });
  const tmpOut = `${workerOut}.tmp.${process.pid}`;
  fs.writeFileSync(tmpOut, JSON.stringify(payload));
  fs.renameSync(tmpOut, workerOut);
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[${workerSuite} ${shard + 1}/${shards}] finished in ${sec}s`);
  process.exit(0);
}

// ─── Coordinator Mode (Checkpointed Fixed-Concurrency Worker Pool) ───────────

interface ShardJob {
  id: string;
  suite: 'm1_pairs' | 'm2_evo' | 'm3_arch' | 'm4_enc' | 'm5_spire' | 'm6_camp';
  shard: number;
  shards: number;
  outPath: string;
}

const spawnShard = (job: ShardJob): Promise<number> =>
  new Promise((resolve, reject) => {
    const t0 = Date.now();
    const cliArgs = [
      'tsx',
      path.join(ROOT, 'scripts/balance-marathon.ts'),
      '--mode',
      mode,
      '--worker',
      job.suite,
      '--shard',
      String(job.shard),
      '--shards',
      String(job.shards),
      '--out',
      job.outPath,
    ];
    const child = spawn('npx', cliArgs, {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=4096' },
    });
    let stderr = '';
    child.stderr.on('data', chunk => {
      stderr += chunk.toString();
    });
    child.on('close', code => {
      if (code === 0) resolve((Date.now() - t0) / 1000);
      else reject(new Error(`Shard ${job.id} failed (exit ${code}):\n${stderr.slice(-1000)}`));
    });
  });

async function main() {
  const t0 = Date.now();
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const appVersion = String(pkg.version ?? '0.0.0');
  const cpuCount = Math.max(2, os.cpus().length);
  const workers = Math.max(
    1,
    Math.min(
      cpuCount,
      Number(getArg('--workers') ?? Math.max(2, Math.min(12, cpuCount - 2))),
    ),
  );
  const resume = hasFlag('--resume');
  const checkpointDir =
    getArg('--checkpoint-dir') ??
    path.join(os.tmpdir(), `trioevo-marathon-${mode}-v${appVersion}`);

  if (!resume && fs.existsSync(checkpointDir)) {
    fs.rmSync(checkpointDir, { recursive: true, force: true });
  }
  fs.mkdirSync(checkpointDir, { recursive: true });

  // Fine-grained sharding gives smooth CPU load balancing + frequent checkpoints
  const shardCounts: Record<ShardJob['suite'], number> =
    mode === 'smoke'
      ? { m1_pairs: 4, m2_evo: 3, m3_arch: 4, m4_enc: 4, m5_spire: 4, m6_camp: 4 }
      : mode === 'deep'
        ? { m1_pairs: 24, m2_evo: 15, m3_arch: 16, m4_enc: 16, m5_spire: 15, m6_camp: 12 }
        : { m1_pairs: 64, m2_evo: 30, m3_arch: 56, m4_enc: 28, m5_spire: 60, m6_camp: 24 };

  const jobs: ShardJob[] = [];
  // Longest-Processing-Time-first ordering keeps all 12 CPU workers saturated until the final seconds
  const suites: ShardJob['suite'][] = ['m2_evo', 'm4_enc', 'm3_arch', 'm5_spire', 'm1_pairs', 'm6_camp'];
  for (const suite of suites) {
    const count = shardCounts[suite];
    for (let s = 0; s < count; s++) {
      jobs.push({
        id: `${suite}-${s + 1}/${count}`,
        suite,
        shard: s,
        shards: count,
        outPath: path.join(checkpointDir, `${suite}-${s}.json`),
      });
    }
  }

  const pending = jobs.filter(j => !(resume && fs.existsSync(j.outPath)));
  const alreadyDone = jobs.length - pending.length;

  console.log(
    `TrioEvo Marathon "State of Balance" Benchmark\n` +
      `  version=v${appVersion} | mode=${mode} | workers=${workers}/${cpuCount} CPUs | shards=${jobs.length} (${alreadyDone} cached)\n` +
      `  checkpoints=${checkpointDir}`,
  );

  let nextIdx = 0;
  let completedCount = alreadyDone;
  const suiteTimes: Record<string, number> = {};

  const runPoolWorker = async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= pending.length) break;
      const job = pending[idx];
      const sec = await spawnShard(job);
      suiteTimes[job.suite] = (suiteTimes[job.suite] ?? 0) + sec;
      completedCount += 1;
      const elapsedSec = (Date.now() - t0) / 1000;
      const doneThisRun = completedCount - alreadyDone;
      const rem = pending.length - doneThisRun;
      const rate = doneThisRun / Math.max(0.1, elapsedSec);
      const etaMin = rate > 0 ? (rem / rate / 60).toFixed(1) : '?';
      console.log(
        `  [${completedCount}/${jobs.length}] ${job.id} (${sec.toFixed(1)}s) | elapsed ${(elapsedSec / 60).toFixed(1)}m | ETA ~${etaMin}m`,
      );
    }
  };

  await Promise.all(Array.from({ length: Math.min(workers, Math.max(1, pending.length)) }, runPoolWorker));

  const readSuite = <T>(suite: ShardJob['suite']): T[] => {
    const count = shardCounts[suite];
    const out: T[] = [];
    for (let s = 0; s < count; s++) {
      out.push(JSON.parse(fs.readFileSync(path.join(checkpointDir, `${suite}-${s}.json`), 'utf8')) as T);
    }
    return out;
  };

  const durationSec = (Date.now() - t0) / 1000;
  const report = assembleMarathonReport({
    appVersion,
    mode,
    durationSec,
    cpuWorkers: workers,
    pairShards: readSuite<PairsShardResult>('m1_pairs'),
    evoShards: readSuite<EvolutionaryShardResult>('m2_evo'),
    archetypeShards: readSuite<ArchetypesShardResult>('m3_arch'),
    encounterShards: readSuite<EncountersShardResult>('m4_enc'),
    spireShards: readSuite<OrganicSpireShardResult>('m5_spire'),
    campaignShards: readSuite<CampaignShardResult>('m6_camp'),
  });

  const md = renderMarathonMarkdown(report);
  const outJsonPath = getArg('--out-json') ?? path.join(ROOT, 'docs/balance-marathon.json');
  const outMdPath = getArg('--out-md') ?? path.join(ROOT, 'docs/balance-marathon-report.md');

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

  console.log('\nSuite CPU-Seconds Breakdown:');
  for (const suite of suites) {
    const cpuS = suiteTimes[suite] ?? 0;
    console.log(`  ${suite.padEnd(10)}: ${cpuS.toFixed(1)} CPU-s (~${(cpuS / workers / 60).toFixed(2)} wall-min @ ${workers} workers)`);
  }
  console.log(
    `\n✓ Marathon (${mode}) finished in ${(durationSec / 60).toFixed(2)} min — ${report.totalFightsSimulated.toLocaleString()} fights, ${report.totalOrganicRuns.toLocaleString()} organic Summit runs.`,
  );
  if (!hasFlag('--write')) {
    console.log('\n' + md.slice(0, 4000));
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
