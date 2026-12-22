/**
 * Summit Peak Balance Analyzer CLI (`scripts/balance-summit-peak.ts`).
 *
 * Usage:
 *   npx tsx scripts/balance-summit-peak.ts [--mode quick|standard|deep] [--write] [--check]
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  formatSummitPeakBalanceMarkdown,
  runSummitPeakBalanceAudit,
  type BalanceMode,
} from '../src/lab/balance/analyzer';

const args = process.argv.slice(2);
const modeIdx = args.indexOf('--mode');
const rawMode = modeIdx >= 0 ? args[modeIdx + 1] : 'standard';
const mode: BalanceMode =
  rawMode === 'quick' || rawMode === 'deep' ? rawMode : 'standard';
const shouldWrite = args.includes('--write');
const shouldCheck = args.includes('--check');

const t0 = Date.now();
const report = runSummitPeakBalanceAudit(mode);
const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);

console.log(`\nSummit Peak Balance Audit (${mode}) finished in ${elapsedSec}s`);
console.log(`Health Scorecard: ${report.scorecard.total} / 100`);
console.log(
  `  Fighters: ${report.fighters[0]?.fighter} (${report.fighters[0]?.powerMult.toFixed(2)}×) .. ${report.fighters[report.fighters.length - 1]?.fighter} (${report.fighters[report.fighters.length - 1]?.powerMult.toFixed(2)}×)`
);
console.log(
  `  Weapons:  ${report.weapons[0]?.name} (${report.weapons[0]?.powerMult.toFixed(2)}×) .. ${report.weapons[report.weapons.length - 1]?.name} (${report.weapons[report.weapons.length - 1]?.powerMult.toFixed(2)}×)`
);
const flaggedRelics = report.relics.filter(r => r.status !== 'OK');
console.log(`  Relics:   ${report.relics.length - flaggedRelics.length}/${report.relics.length} OK (${flaggedRelics.length} flagged)`);
if (flaggedRelics.length > 0) {
  for (const r of flaggedRelics.slice(0, 12)) {
    console.log(`    - [${r.status}] ${r.id} (${r.name}): lift=${r.compositeLift}×, dmgLift=${r.dmgLift}×, triggers=${r.triggerCount}`);
  }
}
console.log('  Floor Curve:', report.floorCurve.map(f => `F${f.floor}:${Math.round(f.clearRate * 100)}% (${f.avgMatches}m)`).join(' | '));
for (const rt of report.redTeam) {
  console.log(`  RedTeam [${rt.id}]: clear=${Math.round(rt.clearRate * 100)}% boss=${rt.avgBossMatches}m maxChain=${rt.maxChainDamage} ${rt.violation ? `FAIL(${rt.violation})` : 'OK'}`);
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

if (shouldCheck && report.scorecard.hardFailures.length > 0) {
  console.error('\nHard balance failures detected:');
  for (const f of report.scorecard.hardFailures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
