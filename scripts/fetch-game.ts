#!/usr/bin/env npx tsx
/**
 * One-command Summit Peak Game & Full-Run Inspector CLI (`scripts/fetch-game.ts`).
 *
 * Paste ANY Summit Peak Game ID copied from `LabEndScreen` ("Copy Game ID"), a PostHog `fight_id`,
 * a PostHog event UUID, or a `lab_run_id`:
 *   npx tsx scripts/fetch-game.ts lab-90993-panda_three_slot-f4-1796739123456
 *   npx tsx scripts/fetch-game.ts lab-90993-panda_three_slot-f4-1796739123456 --run
 *   npx tsx scripts/fetch-game.ts lab-90993-panda_three_slot                      # auto-shows full run timeline!
 *   npx tsx scripts/fetch-game.ts --from-file docs/posthog-live-sample.json --run-id lab-90993-panda_three_slot
 *
 * Pulls `fight_ended` event(s) from PostHog (using `.env.local` without ever printing credentials),
 * prints the full build/floor/board/shop dossier (including every roll, price, affordability,
 * buy/lock/skip/reroll/heal/evolve/fuse/chest decision), and optionally runs deterministic replay.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { formatShopVisitLines } from '../src/lab/shopTrace';
import {
  classifyLabGameId,
  fetchGameById,
  fetchRunById,
  inspectLabGameEvent,
  inspectLabRunEvents,
  type LabGameInspection,
  type LabRunDossier,
} from './lib/fetchGameById';

interface CliArgs {
  id: string | null;
  fromFile: string | null;
  runIdFilter: string | null;
  saveJsonPath: string | null;
  asJson: boolean;
  fullRun: boolean;
  replayInRun: boolean;
  replayFromScratch: boolean;
  help: boolean;
}

function parseArgs(argv: readonly string[]): CliArgs {
  let id: string | null = null;
  let fromFile: string | null = null;
  let runIdFilter: string | null = null;
  let saveJsonPath: string | null = null;
  let asJson = false;
  let fullRun = false;
  let replayInRun = false;
  let replayFromScratch = false;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') help = true;
    else if (a === '--json') asJson = true;
    else if (a === '--run') fullRun = true;
    else if (a === '--replay') replayInRun = true;
    else if (a === '--replay-run' || a === '--replay-from-scratch') { replayFromScratch = true; fullRun = true; }
    else if (a === '--run-id' && argv[i + 1]) { runIdFilter = argv[++i]; fullRun = true; }
    else if (a.startsWith('--run-id=')) { runIdFilter = a.slice('--run-id='.length); fullRun = true; }
    else if (a === '--save-json' && argv[i + 1]) saveJsonPath = argv[++i];
    else if (a.startsWith('--save-json=')) saveJsonPath = a.slice('--save-json='.length);
    else if (a === '--from-file' && argv[i + 1]) fromFile = argv[++i];
    else if (a.startsWith('--from-file=')) fromFile = a.slice('--from-file='.length);
    else if (!a.startsWith('-') && !id) id = a;
  }

  return { id, fromFile, runIdFilter, saveJsonPath, asJson, fullRun, replayInRun, replayFromScratch, help };
}

function printShopSection(d: LabGameInspection): void {
  if (d.shopLog) {
    console.log('');
    for (const line of formatShopVisitLines(d.shopLog, `Preceding Shop (before Floor ${d.shopLog.forFloor})`)) {
      console.log(line);
    }
  } else if (d.shopOffersLegacy && (d.shopOffersLegacy.lastShop.length > 0 || d.shopOffersLegacy.lastChest.length > 0)) {
    console.log('');
    console.log('Preceding Shop (legacy ledger):');
    if (d.shopOffersLegacy.lastShop.length > 0) {
      console.log(`  lastShop: ${d.shopOffersLegacy.lastShop.join(', ')}`);
    }
    if (d.shopOffersLegacy.lastChest.length > 0) {
      console.log(`  lastChest: ${d.shopOffersLegacy.lastChest.join(', ')}`);
    }
    if (d.shopFunnel) {
      console.log(`  funnel: visits=${d.shopFunnel.visits ?? 0} offers=${d.shopFunnel.offersSeen ?? 0} buys=${d.shopFunnel.buys ?? 0} rerolls=${d.shopFunnel.rerolls ?? 0} whiffs=${d.shopFunnel.whiffShops ?? 0}`);
    }
  }
  if (d.postShopLog) {
    console.log('');
    for (const line of formatShopVisitLines(
      d.postShopLog,
      `Post-Fight Shop (before Floor ${d.postShopLog.forFloor}${d.postShopLog.leftInShop ? ' · LEFT IN SHOP' : ''})`
    )) {
      console.log(line);
    }
  }
}

function printSummary(d: LabGameInspection, sourceLabel: string): void {
  const sec = (d.durationMs / 1000).toFixed(1);
  console.log(`\n=== Summit Peak Game Dossier (${sourceLabel} · ${d.fightId}) ===`);
  if (d.timestamp || d.appVersion) {
    console.log(`When: ${d.timestamp ?? 'n/a'} | Version: ${d.appVersion ?? 'n/a'} | Mode: ${d.mode}${d.runId ? ` | Run: ${d.runId}` : ''}`);
  }
  console.log(
    `Hero: ${d.hero} | Difficulty: ${d.difficulty} | Floor ${d.floor}${d.floorAttempt > 1 ? ` (attempt #${d.floorAttempt})` : ''} vs ${d.foe} | Outcome: ${d.outcome.toUpperCase()}${d.endReason ? ` (${d.endReason})` : ''}`
  );
  console.log(
    `Board: size=${d.boardSize ?? 'n/a'} traits=[${d.activeTraits.join(', ') || 'n/a'}] | Seed: ${d.seed ?? 'n/a'}${d.isCoop ? ` | Co-Op ${d.coopPartySize}P` : ''}`
  );
  console.log(
    `Combat: dmg=${d.damage.toLocaleString('en-US')} (peak ${d.biggestHit.toLocaleString('en-US')}, DPM ${d.dpm.toLocaleString('en-US')}) | sets=${d.sets} err=${d.mistakes} hints=${d.hintsUsed} | time=${sec}s`
  );
  console.log(
    `Vitals: hearts=${d.heartsLeft ?? '?'}/${d.maxHearts ?? '?'} | coins=${d.coins ?? '?'}¢ | foeHpLeft=${d.foeHpLeft ?? '?'}/${d.foeMaxHp ?? '?'}`
  );
  console.log(`Weapons (${d.weapons.length}): ${d.weapons.join(', ') || 'none'}`);
  if (d.evolvedWeapons.length > 0) {
    const evoText = d.evolvedWeapons
      .map(w => (d.evolvedBranches[w] ? `${w}:${d.evolvedBranches[w]}` : w))
      .join(', ');
    console.log(`Evolved: ${evoText}`);
  }
  if (d.unionsForged.length > 0) console.log(`Unions: ${d.unionsForged.join(', ')}`);
  console.log(`Relics (${d.relics.length}): ${d.relics.join(', ') || 'none'}`);
  if (d.activeDares.length > 0) console.log(`Active Dares: ${d.activeDares.join(', ')}`);
  if (d.topChainSources.length > 0) console.log(`Top Sources: ${d.topChainSources.join(' | ')}`);
  if (d.funRating || d.funTags.length > 0) {
    console.log(`Feedback: rating=${d.funRating ?? 'none'} tags=[${d.funTags.join(', ')}]`);
  }

  printShopSection(d);

  if (d.hasRecording && d.replay) {
    const r = d.replay;
    console.log(
      `\nDeterministic Replay: ${r.ok ? (r.parity ? 'PASS (100% bit-for-bit parity)' : `DRIFT (${r.diffs.length} diffs)`) : `ERROR (${r.error ?? 'unknown'})`} · ${r.actionsReplayed} actions`
    );
    for (const diff of r.diffs) {
      console.log(`  - ${diff.field}: expected=${diff.expected} actual=${diff.actual}`);
    }
  } else {
    console.log('\nDeterministic Replay: no lab_fight_recording attached to this event.');
  }
}

function printRunTimeline(run: LabRunDossier, sourceLabel: string): void {
  console.log(`\n========================================================================`);
  console.log(`=== Summit Peak Full Run Timeline (${sourceLabel} · ${run.runId}) ===`);
  console.log(`========================================================================`);
  console.log(
    `Hero: ${run.hero} | Difficulty: ${run.difficulty} | Version: ${run.appVersion ?? 'n/a'} | Seed: ${run.seed ?? 'n/a'}${run.isCoop ? ` | Co-Op ${run.coopPartySize}P` : ''}`
  );
  console.log(
    `Result: ${run.finalOutcome.toUpperCase()} | Highest Floor: ${run.highestFloor} | Fights: ${run.floors.length} | Retries: ${run.totalRetries}${run.abandonedInShop ? ' | ABANDONED IN SHOP' : ''}`
  );

  const printedShopsForFloor = new Set<number>();
  for (const f of run.floors) {
    if (f.shopLog && !printedShopsForFloor.has(f.shopLog.forFloor)) {
      printedShopsForFloor.add(f.shopLog.forFloor);
      console.log('');
      for (const line of formatShopVisitLines(f.shopLog)) {
        console.log(line);
      }
    } else if (
      !f.shopLog &&
      f.floor >= 2 &&
      !printedShopsForFloor.has(f.floor) &&
      f.shopOffersLegacy &&
      (f.shopOffersLegacy.lastShop.length > 0 || f.shopOffersLegacy.lastChest.length > 0)
    ) {
      printedShopsForFloor.add(f.floor);
      console.log(`\nShop before Floor ${f.floor} (legacy ledger):`);
      if (f.shopOffersLegacy.lastShop.length > 0) {
        console.log(`  Offered: ${f.shopOffersLegacy.lastShop.join(', ')}`);
      }
      if (f.shopOffersLegacy.lastChest.length > 0) {
        console.log(`  Chest: ${f.shopOffersLegacy.lastChest.join(', ')}`);
      }
    }

    const sec = (f.durationMs / 1000).toFixed(1);
    const attemptTag = f.floorAttempt > 1 ? ` [RETRY #${f.floorAttempt - 1}]` : '';
    console.log(
      `\n[Floor ${f.floor}${attemptTag}] vs ${f.foe} -> ${f.outcome.toUpperCase()}${f.endReason ? ` (${f.endReason})` : ''} | ${sec}s | dmg=${f.damage.toLocaleString('en-US')} (DPM ${f.dpm.toLocaleString('en-US')}) | sets=${f.sets} err=${f.mistakes} hints=${f.hintsUsed} | ♥ ${f.heartsLeft ?? '?'}/${f.maxHearts ?? '?'} | ${f.coins ?? '?'}¢`
    );
    const evoList = f.evolvedWeapons.map(w => (f.evolvedBranches[w] ? `${w}:${f.evolvedBranches[w]}` : w));
    console.log(
      `  Build: W[${f.weapons.join(', ')}]${evoList.length ? ` Evo[${evoList.join(', ')}]` : ''}${f.unionsForged.length ? ` Unions[${f.unionsForged.join(', ')}]` : ''} R(${f.relics.length})[${f.relics.join(', ')}]${f.activeDares.length ? ` Dares[${f.activeDares.join(', ')}]` : ''}`
    );
    if (f.topChainSources.length > 0) {
      console.log(`  Top Sources: ${f.topChainSources.slice(0, 5).join(' | ')}`);
    }
    if (f.funRating || f.funTags.length > 0) {
      console.log(`  Feedback: ${f.funRating ?? 'none'} [${f.funTags.join(', ')}]`);
    }
    if (f.replay) {
      console.log(`  Replay: ${f.replay.ok && f.replay.parity ? 'PASS' : 'DRIFT/ERR'} (${f.replay.actionsReplayed} actions)`);
    }
  }

  for (const s of run.shopVisits) {
    if (!printedShopsForFloor.has(s.forFloor)) {
      printedShopsForFloor.add(s.forFloor);
      console.log('');
      for (const line of formatShopVisitLines(
        s,
        `Post-Fight Shop before Floor ${s.forFloor}${s.leftInShop ? ' [ABANDONED IN SHOP]' : ''}`
      )) {
        console.log(line);
      }
    }
  }
  if (run.runReplay) {
    const rr = run.runReplay;
    const label = rr.fullScratchParity
      ? 'PASS (100% continuous bit-for-bit parity from Floor 1 seed!)'
      : rr.allFloorsParity
        ? 'PARTIAL (all floors matched; used per-floor snapshot fallback on >=1 floor)'
        : 'DRIFT / INCOMPLETE';
    console.log(`\nFull-Run Replay (from scratch, seed=${rr.seed}): ${label}`);
    for (const s of rr.shops) {
      console.log(
        `  Shop -> F${s.forFloor}: ${s.shopParity ? 'PASS' : 'DRIFT'} (${s.actionsReplayed} actions, coins ${s.actualCoinsOut}¢ vs ${s.expectedCoinsOut}¢)`
      );
      for (const err of s.actionErrors) console.log(`    ! ${err}`);
    }
    for (const f of rr.floors) {
      console.log(
        `  Floor ${f.floor}${f.floorAttempt > 1 ? ` (attempt #${f.floorAttempt})` : ''}: ${f.parity ? 'PASS' : 'DRIFT'} [${f.mode}] · ${f.actionsReplayed} actions`
      );
      for (const diff of f.diffs) {
        console.log(`    - ${diff.field}: expected=${diff.expected} actual=${diff.actual}`);
      }
      if (f.error) console.log(`    ! ${f.error}`);
    }
    for (const err of rr.errors) console.log(`  Note: ${err}`);
  }
  console.log('');
}

const extractFileEvents = (raw: unknown): { uuid?: unknown; timestamp?: unknown; properties?: Record<string, unknown> }[] => {
  if (Array.isArray(raw)) {
    return raw.map(item =>
      item && typeof item === 'object' && 'properties' in (item as Record<string, unknown>)
        ? (item as { uuid?: unknown; timestamp?: unknown; properties?: Record<string, unknown> })
        : { properties: (item ?? {}) as Record<string, unknown> }
    );
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const list = obj.events ?? obj.results ?? obj.batch ?? obj.fights;
    if (Array.isArray(list)) return extractFileEvents(list);
    if (obj.properties && typeof obj.properties === 'object') {
      return [obj as { uuid?: unknown; timestamp?: unknown; properties?: Record<string, unknown> }];
    }
    return [{ properties: obj }];
  }
  return [];
};

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.id && !args.fromFile)) {
    console.log(
      'Usage: npx tsx scripts/fetch-game.ts <fight_id | lab_run_id | posthog_uuid | url> [--run] [--replay] [--replay-run] [--json] [--save-json <path>]\n' +
      '       npx tsx scripts/fetch-game.ts --from-file <event-or-bundle.json> [--run] [--replay-run] [--run-id <lab_run_id>] [--json]'
    );
    process.exit(args.help ? 0 : 1);
  }

  const classified = args.id ? classifyLabGameId(args.id) : null;
  const wantFullRun = args.fullRun || classified?.kind === 'lab_run_id';

  if (wantFullRun) {
    let dossier: LabRunDossier;
    let sourceLabel: string;
    if (args.fromFile) {
      const raw = JSON.parse(fs.readFileSync(path.resolve(args.fromFile), 'utf8')) as unknown;
      const all = extractFileEvents(raw);
      const targetRunId = args.runIdFilter ?? args.id ?? null;
      const matching = targetRunId
        ? all.filter(ev => String(ev.properties?.lab_run_id ?? '') === targetRunId)
        : all;
      if (matching.length === 0) {
        throw new Error(`No events found in ${args.fromFile}${targetRunId ? ` for lab_run_id="${targetRunId}"` : ''}.`);
      }
      dossier = inspectLabRunEvents(matching, {
        runReplay: args.replayInRun,
        replayFromScratch: args.replayFromScratch,
      });
      sourceLabel = 'FILE';
    } else {
      const fetched = await fetchRunById(args.id!, {
        runReplay: args.replayInRun,
        replayFromScratch: args.replayFromScratch,
      });
      dossier = fetched.dossier;
      sourceLabel = fetched.source.toUpperCase();
    }

    const cleanDossier = {
      ...dossier,
      floors: dossier.floors.map(({ rawProperties: _raw, recording: _rec, ...rest }) => rest),
      runReplay: dossier.runReplay
        ? {
            ok: dossier.runReplay.ok,
            fullScratchParity: dossier.runReplay.fullScratchParity,
            allFloorsParity: dossier.runReplay.allFloorsParity,
            runId: dossier.runReplay.runId,
            seed: dossier.runReplay.seed,
            hero: dossier.runReplay.hero,
            shops: dossier.runReplay.shops,
            floors: dossier.runReplay.floors,
            errors: dossier.runReplay.errors,
          }
        : null,
    };
    if (args.saveJsonPath) {
      const abs = path.resolve(args.saveJsonPath);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, JSON.stringify(cleanDossier, null, 2), 'utf8');
    }
    if (args.asJson) {
      console.log(JSON.stringify(cleanDossier, null, 2));
      return;
    }
    printRunTimeline(dossier, sourceLabel);
    if (args.saveJsonPath) console.log(`Saved full run dossier to ${path.resolve(args.saveJsonPath)}`);
    return;
  }

  let inspection: LabGameInspection;
  let sourceLabel: string;

  if (args.fromFile) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(args.fromFile), 'utf8')) as unknown;
    const list = extractFileEvents(raw);
    if (list.length === 0) throw new Error(`No event found in ${args.fromFile}`);
    inspection = inspectLabGameEvent(list[0]);
    sourceLabel = 'FILE';
  } else {
    const fetched = await fetchGameById(args.id!);
    inspection = fetched.inspection;
    sourceLabel = fetched.source.toUpperCase();
  }

  if (args.saveJsonPath) {
    const abs = path.resolve(args.saveJsonPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(
      abs,
      JSON.stringify(
        {
          uuid: inspection.uuid,
          timestamp: inspection.timestamp,
          properties: inspection.rawProperties,
          replay: inspection.replay
            ? {
                ok: inspection.replay.ok,
                parity: inspection.replay.parity,
                diffs: inspection.replay.diffs,
                actionsReplayed: inspection.replay.actionsReplayed,
                summary: inspection.replay.summary,
              }
            : null,
        },
        null,
        2
      ),
      'utf8'
    );
  }

  if (args.asJson) {
    const { rawProperties: _raw, ...clean } = inspection;
    console.log(
      JSON.stringify(
        {
          ...clean,
          replay: inspection.replay
            ? {
                ok: inspection.replay.ok,
                parity: inspection.replay.parity,
                diffs: inspection.replay.diffs,
                actionsReplayed: inspection.replay.actionsReplayed,
                summary: inspection.replay.summary,
                error: inspection.replay.error,
              }
            : null,
        },
        null,
        2
      )
    );
    return;
  }

  printSummary(inspection, sourceLabel);
  if (args.saveJsonPath) {
    console.log(`\nSaved JSON dossier to ${path.resolve(args.saveJsonPath)}`);
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
