#!/usr/bin/env npx tsx
/**
 * One-command Game Inspector CLI (`scripts/fetch-game.ts`).
 *
 * Paste ANY TrioEvo Game ID copied from FightReplay, Battle History, or Replay Theater:
 *   npm run game:inspect -- 1796739123456-483768846
 *   npm run game:inspect -- 9JYBMKF
 *   npm run game:inspect -- a644ca82-d01d-4fa7-a76d-1573618b39b1 --save-json /tmp/game.json
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { analyzeMatchForDirector } from '../src/director/matchAnalyzer';
import { formatBigNumber } from '../src/utils/bigNumber';
import { fetchGameById } from './lib/fetchGameById';

function parseArgs(argv: string[]) {
  let id: string | null = null;
  let saveJsonPath: string | null = null;
  let asJson = false;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') help = true;
    else if (a === '--json') asJson = true;
    else if (a === '--save-json' && argv[i + 1]) saveJsonPath = argv[++i];
    else if (a.startsWith('--save-json=')) saveJsonPath = a.slice('--save-json='.length);
    else if (!a.startsWith('-') && !id) id = a;
  }
  return { id, saveJsonPath, asJson, help };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.id) {
    console.log(`Usage: npm run game:inspect -- <gameId | replayId | posthogUuid | url> [--json] [--save-json <path>]`);
    process.exit(args.help ? 0 : 1);
  }

  const fetched = await fetchGameById(args.id);
  const dossier = analyzeMatchForDirector(fetched.request);

  if (args.saveJsonPath) {
    const abs = path.resolve(args.saveJsonPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, JSON.stringify(fetched.request, null, 2), 'utf8');
  }

  if (args.asJson) {
    console.log(JSON.stringify({ source: fetched.source, id: fetched.id, appVersion: fetched.appVersion, dossier }, null, 2));
    return;
  }

  console.log(`\n=== TrioEvo Game Dossier (${fetched.source.toUpperCase()} · ${fetched.id}) ===`);
  console.log(
    `${dossier.displayName} (${dossier.fighter}) vs ${dossier.foeName} [${dossier.levelName}] · ${dossier.won ? 'WIN' : 'LOSS'}`,
  );
  console.log(
    `Damage: ${formatBigNumber(dossier.totalDamage)} | Peak Hit: ${formatBigNumber(dossier.biggestHit)} | DPM: ${formatBigNumber(dossier.dpm)} | Time: ${(dossier.clearMs / 1000).toFixed(1)}s`,
  );
  console.log(
    `Sets: ${dossier.totalSets} (${dossier.manualMatchActions} manual, ${dossier.hintActions} hints) | Mistakes: ${dossier.mistakes} | Evos: ${dossier.evolutionsTriggered} | Parries: ${dossier.parries} (${dossier.perfectParries} perfect)`,
  );
  console.log(`\nBuild Archetype: ${dossier.buildArchetypeTitle}`);
  console.log(`Thesis: ${dossier.buildThesis}`);
  console.log(`Weapons:`);
  for (const w of dossier.weapons) {
    const evo = w.evolutionName ? ` -> ${w.evolutionName}` : '';
    console.log(
      `  - ${w.name} Lv.${w.level}${evo}: ${formatBigNumber(w.totalDamage)} (${w.damageSharePct}%, ${w.hits} hits)`,
    );
  }
  console.log(`\nSignature Moves (${dossier.signatureMoves.length}):`);
  for (const m of dossier.signatureMoves) {
    console.log(
      `  - M${m.moveIndex + 1} (${(m.atMs / 1000).toFixed(2)}s) [${m.ratingTag}] Rank #${m.rankAmongLegalSets}/${m.legalSetCount} (${m.damageRatioVsMedian.toFixed(2)}x median) -> ${formatBigNumber(m.chosenDamage)} dmg${m.isRainbow ? ' · RAINBOW' : ''}${m.isPerfectParry ? ' · PERFECT PARRY' : ''}`,
    );
  }
  if (dossier.inflectionPoint) {
    console.log(
      `\nInflection Point: ${dossier.inflectionPoint.label} (${(dossier.inflectionPoint.tMs / 1000).toFixed(1)}s) — ${dossier.inflectionPoint.reason}`,
    );
  }
  if (args.saveJsonPath) {
    console.log(`\nSaved hydrated DirectorRenderRequest to ${path.resolve(args.saveJsonPath)}`);
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
