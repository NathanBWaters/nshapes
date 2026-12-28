/**
 * Summit Peak 5-Pillar Balance Analyzer CLI (`scripts/balance-summit-peak.ts` — Master Plan v3 §9).
 *
 * Usage:
 *   npx tsx scripts/balance-summit-peak.ts [--mode quick|standard|deep|marathon] [--write] [--check] [--calibrate]
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  formatSummitPeakBalanceMarkdown,
  runSummitPeakBalanceAudit,
  type BalanceMode,
} from '../src/lab/balance/analyzer';
import { buildLabCalibratedBotArtifact } from '../src/lab/balance/botCalibrator';

const args = process.argv.slice(2);
const modeIdx = args.indexOf('--mode');
const rawMode = modeIdx >= 0 ? args[modeIdx + 1] : 'standard';
const mode: BalanceMode =
  rawMode === 'quick' || rawMode === 'deep' || rawMode === 'marathon' ? rawMode : 'standard';
const shouldWrite = args.includes('--write');
const shouldCheck = args.includes('--check');
const shouldCalibrate = args.includes('--calibrate');

const t0 = Date.now();
const report = runSummitPeakBalanceAudit(mode);
const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);

console.log(
  `\nSummit Peak 5-Pillar Balance Audit (${mode}) finished in ${elapsedSec}s (${report.totalSimulatedClimbs} simulated climbs)`
);
console.log(`Health Scorecard: ${report.scorecard.total} / 100`);

// Pillar 1 — Calibration
console.log(
  `  [P1 Calibration] ${report.calibration.passed ? 'PASS' : 'DRIFT'} · maxDrift=${report.calibration.maxObservedDriftPct}% · ` +
    report.calibration.traitChecks
      .map(c => `${c.traits}T:${c.observedMedianMs}ms/${c.targetMedianMs}ms(${c.driftPct}%)`)
      .join(' | ') +
    ` · mistakes=${(report.calibration.observedMistakeRate * 100).toFixed(1)}% · hints=${(report.calibration.observedHintRate * 100).toFixed(1)}%`
);

// Pillar 2 — Tri-Contribution Share
console.log(
  `  [P2 Tri-Share]   Hero=${report.triShare.heroSharePct}% (20–35%) | Weapons=${report.triShare.weaponsSharePct}% (30–45%) | Relics+Deck=${report.triShare.relicsDeckSharePct}% (25–40%) | MaxRelic=${report.triShare.maxSingleRelicId ?? 'none'}(${report.triShare.maxSingleRelicSharePct}% <=45%)`
);

// Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Parity
console.log(
  `  [P3 Multi-Path]  Std Spread=${report.multiPathParity.standardSpreadPts}pt (<=12pt) | ` +
    `Pure1=${Math.round(report.multiPathParity.standardClearByPath.Pure1Bot * 100)}% ` +
    `Dual2=${Math.round(report.multiPathParity.standardClearByPath.Dual2Bot * 100)}% ` +
    `Looper=${Math.round(report.multiPathParity.standardClearByPath.LooperBot * 100)}% | ` +
    `ZeroReroll=${Math.round(report.multiPathParity.zeroRerollStandardClear * 100)}% (unspent ${report.multiPathParity.zeroRerollUnspentCoinPct}%) | ` +
    `BlindSoup=${Math.round(report.multiPathParity.blindSoupStandardClear * 100)}% (<25%)`
);
for (const diff of ['standard', 'challenging', 'big_brain'] as const) {
  const rows = report.personaMatrix.filter(r => r.difficulty === diff);
  console.log(
    `    ${diff.padEnd(11)}: ` +
      rows.map(r => `${r.persona.replace('Bot', '')}:${Math.round(r.clearRate * 100)}%(${r.avgF6DmgPerSet}d)`).join(' | ')
  );
}

// 15 Heroes summary
console.log(
  `  [15 Heroes]      Top=${report.fighters[0]?.fighter} (${report.fighters[0]?.powerMult.toFixed(2)}×, ${Math.round((report.fighters[0]?.clearRate ?? 0) * 100)}%) .. ` +
    `Bottom=${report.fighters[report.fighters.length - 1]?.fighter} (${report.fighters[report.fighters.length - 1]?.powerMult.toFixed(2)}×, ${Math.round((report.fighters[report.fighters.length - 1]?.clearRate ?? 0) * 100)}%)`
);

// Nathan seed=66294 & seed=99740 probes + Experience Pacing summary
const stdCurve = report.floorCurve.filter(fl => fl.difficulty === 'standard');
console.log(
  `  [Pacing Std]     ` +
    stdCurve.map(fl => `F${fl.floor}:${fl.avgWinClockLeftPct}%clk/${fl.avgMatches.toFixed(1)}s(${Math.round(fl.blowoutRate * 100)}%bo)`).join(' | ')
);
console.log(
  `  [Archetypes Std] ` +
    report.playerArchetypes
      .filter(a => a.difficulty === 'standard')
      .map(a => `${a.profileId}:${Math.round(a.clearRate * 100)}%(${a.avgWinClockLeftPct}%clk/${a.avgF6Sets}F6)`)
      .join(' | ')
);
console.log(
  `  [Nathan 66294]   ${report.nathanProbe.verdict} · Cleared=${report.nathanProbe.clearedMainClimb ? 'F6 KO!' : `F${report.nathanProbe.floorsCleared}`} · Dur=${report.nathanProbe.totalDurationSec}s (${(report.nathanProbe.totalDurationSec / 60).toFixed(1)}m) · Sets=${report.nathanProbe.totalMatches} · PeakChain=${report.nathanProbe.biggestChainDamage}`
);
const axoF6 = report.nathanAxolotlProbe.floors.find(fl => fl.floor === 6);
console.log(
  `  [Nathan 99740]   ${report.nathanAxolotlProbe.verdict} · Cleared=${report.nathanAxolotlProbe.clearedMainClimb ? 'F6 KO' : `F${report.nathanAxolotlProbe.floorsCleared}`} · F6=${axoF6?.matches ?? 0} Sets (${axoF6?.clockLeftPct ?? 0}% clk) · PeakChain=${report.nathanAxolotlProbe.biggestChainDamage}`
);
const badEp = report.synergyEpistasis.filter(e => e.status === 'RUNAWAY_PAIR');
console.log(
  `  [Epistasis]      ${report.synergyEpistasis.length - badEp.length}/${report.synergyEpistasis.length} OK` +
    (badEp.length > 0 ? ` · Flagged: ${badEp.slice(0, 4).map(e => `${e.relicA}+${e.relicB}(${e.epistasis}×,F6=${e.avgBossSets}s)`).join(', ')}` : '')
);

// Pillar 4 — Weapons, Evos, Unions, Relics & Red-Team
console.log(
  `  [P4 Weapons]     ${report.weapons[0]?.name} (${report.weapons[0]?.powerMult.toFixed(2)}×) .. ${report.weapons[report.weapons.length - 1]?.name} (${report.weapons[report.weapons.length - 1]?.powerMult.toFixed(2)}×) · Unions=${report.unions.length}`
);
const flaggedRelics = report.relics.filter(r => r.status !== 'OK');
console.log(
  `  [P4 Relics]      ${report.relics.length - flaggedRelics.length}/${report.relics.length} OK (${flaggedRelics.length} flagged)`
);
if (flaggedRelics.length > 0) {
  for (const r of flaggedRelics.slice(0, 10)) {
    console.log(
      `    - [${r.status}] ${r.id} (${r.name}): syn=${r.compositeLift}×, neu=${r.neutralCompositeLift}×, dmg=${r.dmgLift}×, trig=${r.triggerCount}`
    );
  }
}
console.log(
  `  [P4 Red-Team]    ${report.redTeam.filter(rt => rt.violation === null).length}/${report.redTeam.length} OK · RunawaySearch(${report.runawaySearch.trialsRun} trials): ${report.runawaySearch.violations.length} findings`
);

if (report.scorecard.advisoryOutliers.length > 0) {
  console.log('\nBalance Tuning Outliers:');
  for (const o of report.scorecard.advisoryOutliers) {
    console.log(`  ! ${o}`);
  }
}

if (shouldWrite) {
  const outDir = path.resolve(__dirname, '../docs/balance');
  fs.mkdirSync(outDir, { recursive: true });
  const mdPath = path.join(outDir, 'summit-peak-report.md');
  const jsonPath = path.join(outDir, 'summit-peak-report.json');
  fs.writeFileSync(mdPath, formatSummitPeakBalanceMarkdown(report), 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`\nWrote ${path.relative(process.cwd(), mdPath)} and ${path.relative(process.cwd(), jsonPath)}`);
}

if (shouldCalibrate || shouldWrite) {
  const calPath = path.resolve(__dirname, '../docs/lab-calibrated-bot.json');
  fs.mkdirSync(path.dirname(calPath), { recursive: true });
  fs.writeFileSync(calPath, JSON.stringify(buildLabCalibratedBotArtifact(), null, 2), 'utf8');
  console.log(`Wrote ${path.relative(process.cwd(), calPath)}`);
}

if (shouldCheck && report.scorecard.hardFailures.length > 0) {
  console.error('\nHard balance failures detected:');
  for (const f of report.scorecard.hardFailures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
