/**
 * Summit Peak 7-Pillar Balance Analyzer CLI (`scripts/balance-summit-peak.ts` — Master Plan v3 §9 + 4-Gate Proof System).
 *
 * Usage:
 *   npx tsx scripts/balance-summit-peak.ts [--mode quick|standard|deep|marathon] [--write] [--check] [--calibrate]
 *   npx tsx scripts/balance-summit-peak.ts --shop-reachability [--runs-per-cell 500] [--seeds-offset 0] [--check] [--write]
 *   npx tsx scripts/balance-summit-peak.ts --archetypes-only [--mode quick|standard|deep] [--seeds-offset 0] [--check] [--write]
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  formatArchetypesOnlyMarkdown,
  formatSummitPeakBalanceMarkdown,
  runArchetypesOnlyAudit,
  runSummitPeakBalanceAudit,
  type BalanceMode,
} from '../src/lab/balance/analyzer';
import { buildLabCalibratedBotArtifact } from '../src/lab/balance/botCalibrator';
import {
  formatShopReachabilityMarkdown,
  runShopReachabilityAudit,
} from '../src/lab/balance/shopReachability';

const args = process.argv.slice(2);
const readIntArg = (flag: string): number | undefined => {
  const idx = args.indexOf(flag);
  if (idx < 0 || idx + 1 >= args.length) return undefined;
  const parsed = Number.parseInt(args[idx + 1], 10);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const modeIdx = args.indexOf('--mode');
const rawMode = modeIdx >= 0 ? args[modeIdx + 1] : 'standard';
const mode: BalanceMode =
  rawMode === 'quick' || rawMode === 'deep' || rawMode === 'marathon' ? rawMode : 'standard';
const shouldWrite = args.includes('--write');
const shouldCheck = args.includes('--check');
const shouldCalibrate = args.includes('--calibrate');
const isShopReachabilityOnly = args.includes('--shop-reachability');
const isArchetypesOnly = args.includes('--archetypes-only');
const seedOffset = readIntArg('--seeds-offset') ?? 0;
const runsPerCell = readIntArg('--runs-per-cell');

if (isShopReachabilityOnly) {
  const t0 = Date.now();
  const report = runShopReachabilityAudit({
    runsPerCell: runsPerCell ?? (mode === 'deep' ? 1000 : mode === 'quick' ? 250 : 500),
    seedOffset,
  });
  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `\nGate B Shop Reachability Audit (${report.runsPerCell} climbs/cell, offset=${seedOffset}) finished in ${elapsedSec}s — Verdict: ${report.passed ? 'PASS' : 'FAIL'}`
  );
  console.log(
    `  Shop-2 Blackout=${Math.round(report.shop2OverallBlackoutRate * 100)}% (avg ${report.shop2OverallAvgNonSigRelics} non-sig) · ` +
      `Full-Belt Fuse: Panda=${Math.round(report.fullBeltFuseRatePanda * 100)}%, 6-Slot=${Math.round(report.fullBeltFuseRateStd * 100)}% · ` +
      `Non-Coin Coin-Relic Share=${Math.round(report.nonCoinBuildCoinRelicShare * 100)}%`
  );
  for (const r of report.rows.filter(row => row.rerollsPerShop === 1)) {
    console.log(
      `  [${r.passed ? 'OK  ' : 'TUNE'}] ${r.archetypeId.padEnd(16)} (${r.cohort.padEnd(6)} 1rr): ` +
        `S3=${Math.round(r.p1ByShop3 * 100)}% | 2+=${Math.round(r.p2PlusAll5 * 100)}% | whiff=${Math.round(r.whiffRate * 100)}% | avg=${r.avgDistinctSeen} | S2=${r.shop2AvgNonSigRelics}` +
        (r.notes.length > 0 ? ` :: ${r.notes.join('; ')}` : '')
    );
  }
  console.log(
    `  [T3/T4 Crafts 1rr] ` +
      report.t3t4Crafts.map(c => `${c.id}:${Math.round(c.sightRate1rr * 100)}%`).join(' | ')
  );
  if (report.advisoryNotes.length > 0) {
    console.log('\nGate B Advisory Notes:');
    for (const n of report.advisoryNotes) console.log(`  ! ${n}`);
  }
  if (shouldWrite) {
    const outDir = path.resolve(__dirname, '../docs/balance');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'shop-reachability.md'), formatShopReachabilityMarkdown(report), 'utf8');
    fs.writeFileSync(path.join(outDir, 'shop-reachability.json'), JSON.stringify(report, null, 2), 'utf8');
  }
  if (shouldCheck && !report.passed) {
    console.error('\nGate B Shop Reachability FAILED:');
    for (const f of report.hardFailures) console.error(`  ✗ ${f}`);
    process.exit(1);
  }
  process.exit(0);
}

if (isArchetypesOnly) {
  const t0 = Date.now();
  const res = runArchetypesOnlyAudit(mode, { seedOffset, runsPerCell });
  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `\nGate B + Gate C Archetype Audit (${mode}, offset=${seedOffset}) finished in ${elapsedSec}s (${res.totalSimulatedClimbs} climbs) · Std Avg Top/Bottom=${res.topBottomRatio.toFixed(2)}×`
  );
  console.log(
    `  [Gate B] ${res.shopReachability.passed ? 'PASS' : 'FAIL'} (${res.shopReachability.hardFailures.length} hard, ${res.shopReachability.advisoryNotes.length} adv) · ` +
      `S2 Blackout=${Math.round(res.shopReachability.shop2OverallBlackoutRate * 100)}% · ` +
      `FullBeltFuse=${Math.round(res.shopReachability.fullBeltFuseRatePanda * 100)}%/${Math.round(res.shopReachability.fullBeltFuseRateStd * 100)}%`
  );
  for (const r of res.archetypeMatrix) {
    const unanch = r.unanchoredPivotClearRate !== undefined ? ` unanch=${Math.round(r.unanchoredPivotClearRate * 100)}%` : '';
    console.log(
      `  [${r.status.padEnd(15)}] ${(r.difficulty + '/' + r.pace).padEnd(19)} ${r.archetypeId.padEnd(16)} ` +
        `${r.powerMult.toFixed(2)}× | Ceil=${Math.round(r.ceilingClearRate * 100)}% Nat=${Math.round(r.naturalNativeClearRate * 100)}% Piv=${Math.round(r.naturalPivotClearRate * 100)}% (gap ${r.reachabilityGapPts}pt${unanch}) | ` +
        `F1→F6=${r.f1MedianDmgPerSet}→${r.f6MedianDmgPerSet}(${r.scalingSlope}×) DPM=${r.f6DpmP50} Boss=${r.avgBossSets}s`
    );
  }
  if (shouldWrite) {
    const outDir = path.resolve(__dirname, '../docs/balance');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'archetype-audit.md'), formatArchetypesOnlyMarkdown(res), 'utf8');
    fs.writeFileSync(path.join(outDir, 'archetype-audit.json'), JSON.stringify(res, null, 2), 'utf8');
  }
  if (shouldCheck && !res.shopReachability.passed) {
    console.error('\nGate B hard failures inside --archetypes-only:');
    for (const f of res.shopReachability.hardFailures) console.error(`  ✗ ${f}`);
    process.exit(1);
  }
  process.exit(0);
}

const t0 = Date.now();
const report = runSummitPeakBalanceAudit(mode, { seedOffset, runsPerCell });
const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);

console.log(
  `\nSummit Peak 7-Pillar Balance Audit (${mode}, offset=${seedOffset}) finished in ${elapsedSec}s (${report.totalSimulatedClimbs} simulated climbs)`
);
console.log(`Health Scorecard: ${report.scorecard.total} / 100`);

// Pillar 1 — Multi-Persona Calibration
console.log(
  `  [P1 Calibration] ${report.calibration.passed ? 'PASS' : 'DRIFT'} · maxDrift=${report.calibration.maxObservedDriftPct}% (cap ${report.calibration.maxAllowedDriftPct}%) · ` +
    report.calibration.traitChecks
      .map(c => `${c.traits}T:${c.observedMedianMs}ms/${c.targetMedianMs}ms(${c.driftPct}%)`)
      .join(' | ') +
    ` · mistakes=${(report.calibration.observedMistakeRate * 100).toFixed(1)}% · hints=${(report.calibration.observedHintRate * 100).toFixed(1)}%`
);
if (report.calibration.byProfile) {
  for (const pid of ['calibrated_human', 'zero_reroll_casual', 'slow_accurate'] as const) {
    const pRep = report.calibration.byProfile[pid];
    if (!pRep) continue;
    console.log(
      `    ${pid.padEnd(20)}: ${pRep.passed ? 'PASS' : 'DRIFT'} (max ${pRep.maxObservedDriftPct}%) · ` +
        pRep.traitChecks.map(c => `${c.traits}T:${c.observedMedianMs}/${c.targetMedianMs}(${c.driftPct}%)`).join(' | ')
    );
  }
}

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

// Honest 15-Hero Parity Summary (REAL Clear % + Wilson 95% CI + F1–F6 Death Curves)
const hp = report.heroParitySummary;
console.log(
  `  [15 Heroes]      ${hp.gatePassed ? 'PASS' : 'FAIL'} · CalHuman Std Spread=${hp.calHumanStdSpreadPp}pp ` +
    `(${hp.strongestHero} ${Math.round(hp.calHumanStdMaxClear * 100)}% .. ${hp.weakestHero} ${Math.round(hp.calHumanStdMinClear * 100)}%) · ` +
    `Chal=${hp.calHumanChalSpreadPp}pp · BB=${hp.calHumanBBSpreadPp}pp · ` +
    `Tabby Sane(<=3H)=${Math.round(hp.tabbySaneStdClear * 100)}% vs Aggr(<=7H)=${Math.round(hp.tabbyAggressiveStdClear * 100)}%`
);
for (const f of report.fighters) {
  const ci = f.clearRateCI;
  const dStr = `F1:${f.deathFloorCounts[1]} F2:${f.deathFloorCounts[2]} F3:${f.deathFloorCounts[3]} F4:${f.deathFloorCounts[4]} F5:${f.deathFloorCounts[5]} F6:${f.deathFloorCounts[6]}`;
  console.log(
    `    [${f.status.padEnd(9)}] ${f.fighter.padEnd(16)} Std=${String(Math.round(ci.rate * 100)).padStart(3)}% [${Math.round(ci.ciLow * 100)}-${Math.round(ci.ciHigh * 100)}%] ` +
      `Slow=${String(Math.round(f.slowAccurateStdClearRate * 100)).padStart(3)}% ZeroRR=${String(Math.round(f.zeroRerollStdClearRate * 100)).padStart(3)}% ` +
      `Chal=${String(Math.round(f.challengingClearRate * 100)).padStart(3)}% BB=${String(Math.round(f.bigBrainClearRate * 100)).padStart(3)}% | ` +
      `${dStr} | ${f.timeoutDeaths}T/${f.heartDeaths}H` +
      (f.fighter === 'Cairn Turtle' ? ` | s4=0:${(f.s4ZeroBoardRate * 100).toFixed(1)}%` : '')
  );
}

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
for (const wp of Object.values(report.wifeRegressionProbes)) {
  console.log(`  [Probe ${wp.id.padEnd(15)}] ${wp.verdict} · ${wp.notes}`);
}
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
const stdAvgArch = report.archetypeMatrix.filter(r => r.difficulty === 'standard' && r.pace === 'average');
const maxArchMult = stdAvgArch.length > 0 ? Math.max(...stdAvgArch.map(r => r.powerMult)) : 1;
console.log(
  `  [Gate B Shop]    ${report.shopReachability.passed ? 'PASS' : 'TUNE'} (${report.shopReachability.hardFailures.length} hard) · S2 Blackout=${Math.round(report.shopReachability.shop2OverallBlackoutRate * 100)}% · FullBeltFuse=${Math.round(report.shopReachability.fullBeltFuseRatePanda * 100)}%/${Math.round(report.shopReachability.fullBeltFuseRateStd * 100)}% · CoinPoll=${Math.round(report.shopReachability.nonCoinBuildCoinRelicShare * 100)}%`
);
console.log(
  `  [Gate C Archs]   Ratio=${maxArchMult.toFixed(2)}× (<=1.40×) · OK=${stdAvgArch.filter(r => r.status === 'OK').length}/${stdAvgArch.length} · ` +
    `ScalingStarved=${stdAvgArch.filter(r => r.status === 'SCALING_STARVED').map(r => r.archetypeId).join(',') || 'none'} · ` +
    `ShopStarved=${stdAvgArch.filter(r => r.status === 'SHOP_STARVED').map(r => r.archetypeId).join(',') || 'none'}`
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
