#!/usr/bin/env npx tsx
/**
 * One-command Summit Peak Game Inspector CLI (`scripts/fetch-game.ts`).
 *
 * Paste ANY Summit Peak Game ID copied from `LabEndScreen` ("Copy Game ID"), a PostHog `fight_id`,
 * a PostHog event UUID, or a `lab_run_id`:
 *   npx tsx scripts/fetch-game.ts lab-90993-panda_three_slot-f4-1796739123456
 *   npx tsx scripts/fetch-game.ts 5270e830-c5f5-48df-af55-bdeabe05c3c4 --json
 *   npx tsx scripts/fetch-game.ts --from-file /tmp/event.json
 *
 * Pulls the `fight_ended` event from PostHog (using `.env.local` without ever printing credentials),
 * prints the full build/floor/board dossier, and automatically runs pure-Node deterministic replay
 * (`replayLabFight`) whenever `lab_fight_recording` is attached.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  fetchGameById,
  inspectLabGameEvent,
  type LabGameInspection,
} from './lib/fetchGameById';

interface CliArgs {
  id: string | null;
  fromFile: string | null;
  saveJsonPath: string | null;
  asJson: boolean;
  help: boolean;
}

function parseArgs(argv: readonly string[]): CliArgs {
  let id: string | null = null;
  let fromFile: string | null = null;
  let saveJsonPath: string | null = null;
  let asJson = false;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') help = true;
    else if (a === '--json') asJson = true;
    else if (a === '--save-json' && argv[i + 1]) saveJsonPath = argv[++i];
    else if (a.startsWith('--save-json=')) saveJsonPath = a.slice('--save-json='.length);
    else if (a === '--from-file' && argv[i + 1]) fromFile = argv[++i];
    else if (a.startsWith('--from-file=')) fromFile = a.slice('--from-file='.length);
    else if (!a.startsWith('-') && !id) id = a;
  }

  return { id, fromFile, saveJsonPath, asJson, help };
}

function printSummary(d: LabGameInspection, sourceLabel: string): void {
  const sec = (d.durationMs / 1000).toFixed(1);
  console.log(`\n=== Summit Peak Game Dossier (${sourceLabel} · ${d.fightId}) ===`);
  if (d.timestamp || d.appVersion) {
    console.log(`When: ${d.timestamp ?? 'n/a'} | Version: ${d.appVersion ?? 'n/a'} | Mode: ${d.mode}`);
  }
  console.log(
    `Hero: ${d.hero} | Difficulty: ${d.difficulty} | Floor ${d.floor} vs ${d.foe} | Outcome: ${d.outcome.toUpperCase()}${d.endReason ? ` (${d.endReason})` : ''}`
  );
  console.log(
    `Board: size=${d.boardSize ?? 'n/a'} traits=[${d.activeTraits.join(', ') || 'n/a'}] | Seed: ${d.seed ?? 'n/a'}${d.isCoop ? ` | Co-Op ${d.coopPartySize}P` : ''}`
  );
  console.log(
    `Combat: dmg=${d.damage.toLocaleString('en-US')} (peak ${d.biggestHit.toLocaleString('en-US')}, DPM ${d.dpm.toLocaleString('en-US')}) | sets=${d.sets} err=${d.mistakes} hints=${d.hintsUsed} | time=${sec}s`
  );
  console.log(
    `Vitals: hearts=${d.heartsLeft ?? '?'}/${d.maxHearts ?? '?'} | foeHpLeft=${d.foeHpLeft ?? '?'}/${d.foeMaxHp ?? '?'}`
  );
  console.log(`Weapons (${d.weapons.length}): ${d.weapons.join(', ') || 'none'}`);
  if (d.evolvedWeapons.length > 0) console.log(`Evolved: ${d.evolvedWeapons.join(', ')}`);
  console.log(`Relics (${d.relics.length}): ${d.relics.join(', ') || 'none'}`);
  if (d.topChainSources.length > 0) console.log(`Top Sources: ${d.topChainSources.join(' | ')}`);
  if (d.funRating || d.funTags.length > 0) {
    console.log(`Feedback: rating=${d.funRating ?? 'none'} tags=[${d.funTags.join(', ')}]`);
  }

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

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.id && !args.fromFile)) {
    console.log(
      'Usage: npx tsx scripts/fetch-game.ts <fight_id | lab_run_id | posthog_uuid | url> [--json] [--save-json <path>]\n' +
      '       npx tsx scripts/fetch-game.ts --from-file <event.json> [--json]'
    );
    process.exit(args.help ? 0 : 1);
  }

  let inspection: LabGameInspection;
  let sourceLabel: string;

  if (args.fromFile) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(args.fromFile), 'utf8')) as Record<string, unknown>;
    const eventObj =
      raw.properties && typeof raw.properties === 'object'
        ? (raw as { uuid?: unknown; timestamp?: unknown; properties?: Record<string, unknown> })
        : { properties: raw };
    inspection = inspectLabGameEvent(eventObj);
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
