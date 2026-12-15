#!/usr/bin/env npx tsx
/**
 * TrioEvo PostHog Game Breakdown, Point Attribution & HP/Time vs. Damage Tool.
 * Usage: npm run balance:posthog -- [--era current|all|E#] [--mode all|adventure|spire] [--no-replay] [--input <json>]
 */
import * as fs from 'fs';
import * as path from 'path';
import type { FullBalanceAtlasData } from '../src/adventure/balance/analytics';
import type { GauntletReport } from '../src/adventure/balance/gauntlet';
import { computePowerRankings, type PowerRankReport } from '../src/adventure/balance/powerRank';
import type { Snapshot } from '../src/adventure/balance/report';
import { CURRENT_BALANCE_ERA } from '../src/analytics/balanceEras';
import {
  ATTRIBUTION_CATEGORY_LABELS, ATTRIBUTION_CATEGORY_ORDER, ATTRIBUTION_PILLAR_LABELS, ATTRIBUTION_PILLAR_ORDER,
  CORE_MATCH_SUB_LABELS, CORE_MATCH_SUB_ORDER, FOUR_PILLAR_BUILD_ORDER, FOUR_PILLAR_LABELS, FOUR_PILLAR_ORDER,
  FOUR_PILLAR_TARGETS_PCT, SCALING_ORIGIN_LABELS, SCALING_ORIGIN_ORDER,
  buildPostHogBalanceBreakdown, type HpTimeBudgetGroupRow, type PostHogBreakdownReport,
} from '../src/analytics/posthogBreakdown';
import { analyzePostHogForBalance } from '../src/analytics/posthogRules';
import { formatBigNumber } from '../src/utils/bigNumber';
import { loadLocalEnv } from './lib/loadEnv';
import { fetchBalanceEventsFromPostHog, mdTable, parseCliFlags, parsePostHogFile, resolveEraMinVersion } from './lib/posthogFetch';

const ROOT_DIR = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');
const SNAPSHOT_PATH = path.join(DOCS_DIR, 'balance-snapshot.json');
const ANALYTICS_PATH = path.join(DOCS_DIR, 'balance-analytics.json');
const GAUNTLET_PATH = path.join(DOCS_DIR, 'balance-gauntlet.json');
const DEFAULT_HTML_PATH = path.join(DOCS_DIR, 'posthog-balance-report.html');
const DEFAULT_MD_PATH = path.join(DOCS_DIR, 'posthog-balance-report.md');

interface CliOptions {
  era: string; mode: 'all' | 'adventure' | 'spire'; includeDev: boolean; replay: boolean;
  inputPath?: string; outHtml: string; outMd: string; write: boolean;
}

const parseCli = (argv: readonly string[]): CliOptions => {
  const f = parseCliFlags(argv), str = (k: string) => (typeof f[k] === 'string' ? (f[k] as string) : undefined);
  const rawMode = str('mode');
  return {
    era: str('era') ?? 'all', mode: rawMode === 'adventure' || rawMode === 'spire' ? rawMode : 'all',
    includeDev: Boolean(f['include-dev']), replay: !f['no-replay'], write: !f['no-write'],
    inputPath: str('input') ? path.resolve(str('input')!) : undefined,
    outHtml: str('out-html') ? path.resolve(str('out-html')!) : DEFAULT_HTML_PATH,
    outMd: str('out-md') ? path.resolve(str('out-md')!) : DEFAULT_MD_PATH,
  };
};

const fmtNum = (n: number | null | undefined, digits = 0): string =>
  n == null || !Number.isFinite(n) ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const fmtPct = (n: number | null | undefined, digits = 1): string => (n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(digits)}%`);
const fmtRatio = (n: number | null | undefined): string => (n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(2)}×`);
const verdictBadgeText = (r: HpTimeBudgetGroupRow) => (r.verdict === 'LOW_SAMPLE' ? `LOW_SAMPLE (${r.rawVerdictHint})` : r.verdict);
const alignCols = (spec: string): ('l' | 'r')[] => [...spec].map(c => (c === 'r' ? 'r' : 'l'));

interface MetaSuite { advComposite: PowerRankReport; advHuman: PowerRankReport; spireComposite: PowerRankReport; spireGauntlet: PowerRankReport; }

const buildMetaSuite = (rawEvents: Record<string, unknown>[], includeDev: boolean): MetaSuite | null => {
  if (!fs.existsSync(SNAPSHOT_PATH) || !fs.existsSync(ANALYTICS_PATH)) return null;
  const snapshot: Snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  const analytics: FullBalanceAtlasData = JSON.parse(fs.readFileSync(ANALYTICS_PATH, 'utf8'));
  const gauntlet: GauntletReport | null = fs.existsSync(GAUNTLET_PATH) ? JSON.parse(fs.readFileSync(GAUNTLET_PATH, 'utf8')) : null;
  const advLive = analyzePostHogForBalance(rawEvents, { mode: 'adventure', eraId: 'all', includeDev, soloTester: true });
  const spireLive = analyzePostHogForBalance(rawEvents, { mode: 'spire', eraId: 'all', includeDev, soloTester: true });
  const rank = (mode: 'adventure' | 'spire', posthog: typeof advLive, lens?: string) =>
    computePowerRankings({ snapshot, analytics, posthog, gauntlet, mode, soloTester: true, ...(lens ? { lenses: { weapons: lens, evolutions: lens, fighters: lens } } : {}) });
  return {
    advComposite: rank('adventure', advLive), advHuman: rank('adventure', advLive, 'gauntletHuman'),
    spireComposite: rank('spire', spireLive), spireGauntlet: rank('spire', spireLive, 'gauntletSpire'),
  };
};

const buildDiagnostics = (report: PostHogBreakdownReport, meta: MetaSuite | null): string[] => {
  const { auditAdventureCurrent: advCur, auditSpireCurrent: spCur } = report;
  const notes = [
    `Balance Era Currency: Current era is ${report.currentEraId} (v${CURRENT_BALANCE_ERA.minVersion}+). Current-era clean sample has ${advCur.kept} Adventure fights (v${advCur.activeMinVersion}+) and ${spCur.kept} Starfall Summit fights (v${spCur.activeMinVersion}+); all-era prod clean has ${report.auditAdventureAllEras.kept} Adventure + ${report.auditSpireAllEras.kept} Summit fights.`,
  ];
  const adv = report.modeSummaries.find(m => m.mode === 'adventure');
  const sp1 = report.modeSummaries.find(m => m.mode === 'spire' && m.partyMode === 'solo');
  const sp2 = report.modeSummaries.find(m => m.mode === 'spire' && m.partyMode === 'coop');
  if (adv) notes.push(`Adventure Campaign (${adv.totalFights} fights): ${fmtPct(adv.koPct)} KO rate, ${fmtPct(adv.timeoutPct)} 1-star timeout rate, ${fmtPct(adv.abandonPct)} abandon rate, median DPM ${fmtNum(adv.medianDpm)} (${fmtRatio(adv.medianDpmRatio)} of required DPM).`);
  if (sp1) notes.push(`Starfall Summit 1P Solo (${sp1.totalFights} fights): ${fmtPct(sp1.koPct)} KO rate, median DPM ${fmtNum(sp1.medianDpm)} (${fmtRatio(sp1.medianDpmRatio)} of required DPM), median ${fmtPct(sp1.medianTimeUsedPct)} of slotted timer used.`);
  if (sp2) notes.push(`Starfall Summit 2P Co-Op Duo (${report.coopDuos.length} paired encounters / ${sp2.totalFights} player rows): ${fmtPct(sp2.koPct)} KO rate (0 losses). ${report.coopDuos.filter(d => d.carrySkewRatio >= 2).length}/${report.coopDuos.length} encounters show >=2.0× player carry skew.`);
  const walls = report.hpTimeAdventure.filter(r => r.rawVerdictHint === 'TIMEOUT_WALL' || r.rawVerdictHint === 'LETHAL_WALL');
  if (walls.length) notes.push(`Adventure Pacing Friction Levels (${walls.length}): ${walls.map(w => `${w.key} (${w.rawVerdictHint}, KO ${fmtPct(w.koPct, 0)}, DPM ${fmtRatio(w.dpmRatioMedian)})`).join('; ')}.`);
  const crushed = report.hpTimeSpire.filter(r => r.rawVerdictHint === 'CRUSHED');
  if (crushed.length) notes.push(`Starfall Summit Over-Crushed Tiers (${crushed.length}): ${crushed.map(s => `${s.label} (${fmtRatio(s.dpmRatioMedian)} req DPM, ${fmtPct(s.timeUsedPctMedian, 0)} clock)`).join('; ')}.`);
  if (report.replayAttribution.overall.totalReplayedDamage > 0) {
    const fp = report.replayAttribution.overall.fourPillarBuildSharesPct;
    notes.push(`4-Pillar Build Power (target 10/20/20/50%): Passives ${fmtPct(fp.passives)}, Base Weapons ${fmtPct(fp.base_weapons)}, Base Evolutions ${fmtPct(fp.base_evolutions)}, Long-Term Scaling ${fmtPct(fp.long_term_scaling)}.`);
  }
  if (report.inBattleScaling.overall.fights > 0) {
    const sc = report.inBattleScaling.overall;
    notes.push(`In-Battle Scaling Curve (${sc.fights} replayed fights): median Q4/Q1 ${fmtRatio(sc.medianQ4ToQ1)}, Peak/Set1 ${fmtRatio(sc.medianPeakToFirst)}, Mult ${sc.medianStartMult.toFixed(2)}× -> ${sc.medianPeakMult.toFixed(2)}×${sc.medianPerSetGrowth !== null ? ` (${sc.medianPerSetGrowth.toFixed(2)}×/Set)` : ''}.`);
  }
  if (meta) {
    meta.advComposite.alerts.slice(0, 6).forEach(a => notes.push(`[Adventure ${a.kind}] ${a.itemName ?? a.category}: ${a.detail}`));
    meta.spireComposite.alerts.slice(0, 4).filter(a => a.kind !== 'STALE_DATA').forEach(a => notes.push(`[Summit ${a.kind}] ${a.itemName ?? a.category}: ${a.detail}`));
  }
  return notes;
};

const renderMarkdown = (report: PostHogBreakdownReport, meta: MetaSuite | null): string => {
  const lines: string[] = [];
  const sec = (heading: string, hdrs: string[], alignSpec: string, rows: (string | number)[][]) =>
    lines.push(heading, '', ...mdTable(hdrs, alignCols(alignSpec), rows), '');
  const inv = report.inventory;
  lines.push(
    '# TrioEvo PostHog Game Breakdown, Point Attribution & HP/Time Balance Report', '',
    `Generated: \`${report.generatedAt}\` · Current Era: **${report.currentEraId}** (\`>= v${CURRENT_BALANCE_ERA.minVersion}\`) · Scope: \`era=${report.eraScope}\`, \`includeDev=${report.includeDev}\``, '',
    '## 1. Executive Balance Health & PostHog Audit Ledgers', '',
    ...buildDiagnostics(report, meta).map(n => `- ${n}`), '',
    `- **PostHog Inventory:** ${inv.rawEvents} raw events -> ${inv.dedupedFights} unique fights (${inv.prodFights} prod, ${inv.devFights} dev, ${inv.excludedBugOrEmpty} bug/empty excluded, ${inv.ratedFolds} \`fight_rated\` folds, ${inv.uniquePlayers} distinct prod player codes).`,
    `- **Replay Fidelity:** ${inv.replayedTotal} replayed (${inv.fidelityCounts.exact} exact <=5%, ${inv.fidelityCounts.close} close <=20%, ${inv.fidelityCounts.drifted} drifted >20%, ${inv.fidelityCounts.telemetry_only} telemetry-only).`, '',
  );

  sec('### Audit Ledgers (`posthogRules.ts`)',
    ['Scope', 'Raw', 'Kept', 'Drop Version', 'Drop Env', 'Drop Mode', 'Drop Practice', 'Drop Bug', 'Drop Short', 'Drop Coached', 'Active Floor'], 'lrrrrrrrrrl',
    ([
      [`Adventure (${report.currentEraId})`, report.auditAdventureCurrent], ['Adventure (All Eras)', report.auditAdventureAllEras],
      [`Summit (${report.currentEraId})`, report.auditSpireCurrent], ['Summit (All Eras)', report.auditSpireAllEras],
    ] as const).map(([lbl, a]) => [lbl, a.totalRaw, `**${a.kept}**`, a.droppedByVersion, a.droppedByEnv, a.droppedByMode, a.droppedByPractice, a.droppedByBug, a.droppedByShort, a.droppedByCoached, `v${a.activeMinVersion}+`]),
  );

  sec('## 2. Game Breakdown by Mode & Balance Era',
    ['Mode', 'Fights', 'Decided', 'KO %', '1★ Timeout %', 'Clear %', 'Abandon %', 'Players', 'Med Dur', 'Med Foe HP', 'Med DPM', 'DPM / Req', 'Med Time Used', 'Fun %'], 'lrrrrrrrrrrrrr',
    report.modeSummaries.map(m => [m.label, m.totalFights, m.decidedFights, fmtPct(m.koPct), fmtPct(m.timeoutPct), fmtPct(m.clearPct), fmtPct(m.abandonPct), m.uniquePlayers, `${m.medianDurationSec.toFixed(1)}s`, fmtNum(m.medianFoeHp), fmtNum(m.medianDpm), fmtRatio(m.medianDpmRatio), fmtPct(m.medianTimeUsedPct), `${fmtPct(m.funPct)} (${m.funRated})`]),
  );

  sec('### By Balance Era',
    ['Era', 'Versions', 'Modes', 'Fights', 'Won (KO)', 'Survived (1★)', 'Lost', 'Left', 'KO %', 'Med DPM', 'Window'], 'lllrrrrrrrl',
    report.eraSummaries.map(e => [e.eraId, e.versions.join(', '), e.modes.join(', '), e.totalFights, e.wins, e.survived, e.losses, e.abandoned, fmtPct(e.koPct), fmtNum(e.medianDpm), `${e.earliestIso.slice(0, 10)} .. ${e.latestIso.slice(0, 10)}`]),
  );

  const overall = report.replayAttribution.overall;
  const pillarSlices = [overall, ...report.replayAttribution.byMode, ...report.replayAttribution.byWorldOrAct, ...report.replayAttribution.byFighter].filter(s => s.totalReplayedDamage > 0);
  lines.push(
    '## 3. Honest 4-Pillar Point Attribution (Passives / Base Weapons / Base Evolutions / Long-Term Scaling)', '',
    '> Target build budget: **~10% Passives · ~20% Base Weapons · ~20% Base Evolutions · ~50% Long-Term Scaling**. Every damage point consumes board-state provenance (`cardPowerItems`, `slotBonusItems`, `collateralItems`, `scalingTier`, `causedByEvoId`) so Turn-1 baseline stays separate from compounded fight-long & cross-floor scaling.', '',
  );
  sec(`### A. 4-Pillar Build Budget vs. 10 / 20 / 20 / 50% Targets (${overall.exactOrCloseFights > 0 ? 'Exact + Close Cohort' : 'All Replayed Fights'}: ${overall.exactOrCloseFights || overall.fights} fights, ${fmtNum(overall.totalReplayedDamage)} replayed dmg)`,
    ['Slice', 'Fights', 'Replayed Dmg', 'Passives (% Build, tgt 10%)', 'Base Weapons (% Build, tgt 20%)', 'Base Evos (% Build, tgt 20%)', 'Long-Term Scaling (% Build, tgt 50%)', 'Scaling (% Tot)', 'Core Match (% Tot)'], 'lrrrrrrrr',
    pillarSlices.map(sl => [sl.label, sl.exactOrCloseFights || sl.fights, fmtNum(sl.totalReplayedDamage), `**${fmtPct(sl.fourPillarBuildSharesPct.passives)}**`, `**${fmtPct(sl.fourPillarBuildSharesPct.base_weapons)}**`, `**${fmtPct(sl.fourPillarBuildSharesPct.base_evolutions)}**`, `**${fmtPct(sl.fourPillarBuildSharesPct.long_term_scaling)}**`, fmtPct(sl.fourPillarTotalSharesPct.long_term_scaling), fmtPct(sl.fourPillarTotalSharesPct.core_match)]),
  );
  sec('### B. Long-Term Scaling Origin Breakdown (Which System Drove Scaling?)',
    ['Scaling Origin', 'Replayed Dmg', 'Share of Scaling Pillar'], 'lrr',
    SCALING_ORIGIN_ORDER.filter(so => overall.scalingOriginTotals[so] > 0 || overall.scalingOriginSharesPct[so] > 0)
      .map(so => [SCALING_ORIGIN_LABELS[so], fmtNum(overall.scalingOriginTotals[so], 1), `**${fmtPct(overall.scalingOriginSharesPct[so])}**`]),
  );
  sec('### C. Legacy Unified 3-Pillar Owner Totals (Base + Scaling Combined)',
    ['Slice', 'Fights', 'Replayed Dmg', 'Passives (% Build)', 'Weapons (% Build)', 'Evos (% Build)', 'Passives (% Tot)', 'Weapons (% Tot)', 'Evos (% Tot)', 'Core Match (% Tot)'], 'lrrrrrrrrr',
    pillarSlices.map(sl => [sl.label, sl.exactOrCloseFights || sl.fights, fmtNum(sl.totalReplayedDamage), `**${fmtPct(sl.buildPillarSharesPct.passives)}**`, `**${fmtPct(sl.buildPillarSharesPct.weapons)}**`, `**${fmtPct(sl.buildPillarSharesPct.evolutions)}**`, fmtPct(sl.pillarSharesPct.passives), fmtPct(sl.pillarSharesPct.weapons), fmtPct(sl.pillarSharesPct.evolutions), fmtPct(sl.pillarSharesPct.core_match)]),
  );
  sec('### D. Core Match & Encounter Baseline Breakdown', ['Baseline Bucket', 'Replayed Dmg', 'Share of Total Dmg'], 'lrr',
    CORE_MATCH_SUB_ORDER.filter(k => overall.coreMatchTotals[k] > 0 || overall.coreMatchSharesPct[k] > 0)
      .map(k => [CORE_MATCH_SUB_LABELS[k], fmtNum(overall.coreMatchTotals[k], 1), fmtPct(overall.coreMatchSharesPct[k])]),
  );

  lines.push('### C. Top Unified Contributors by Pillar (Flat + Multiplier + Post-Match Combined)', '');
  for (const [title, items] of [['Passives & Skill Tree', report.replayAttribution.topPassives], ['Weapons', report.replayAttribution.topWeapons], ['Evolutions', report.replayAttribution.topEvolutions]] as const) {
    sec(`#### ${title}`, ['Rank', 'Source', 'Fights', 'Unified Dmg', 'Share of Replayed Dmg', 'Avg Dmg / Fight'], 'rlrrrr',
      items.slice(0, 15).map((s, i) => [i + 1, s.name, s.fightsAttributed, fmtNum(s.totalDamage, 1), fmtPct(s.shareOfReplayedDmgPct), fmtNum(s.avgDamagePerFight, 1)]),
    );
  }
  sec('### D. 100%-Coverage Telemetry Attribution (Set Hit vs. Triggered Cascades)',
    ['Group', 'Fights', 'Total Dmg', 'Set Hit %', 'Triggered %', 'Avg Big Hit %', 'Avg Peak Base', 'Avg Synergy', 'Avg Evos', 'Avg Dmg / Set'], 'lrrrrrrrrr',
    report.telemetryAttribution.map(g => [g.label, g.fights, fmtNum(g.totalDamage), fmtPct(g.setHitSharePct), fmtPct(g.triggeredSharePct), fmtPct(g.avgBiggestHitSharePct), fmtNum(g.avgPeakBaseDamage, 1), fmtNum(g.avgSynergyScore, 1), g.avgEvosForged.toFixed(2), fmtNum(g.avgDamagePerSet, 1)]),
  );

  lines.push('## 4. In-Battle Scaling Curves & Across-Summit Ascension', '');
  const scalingSlices = [report.inBattleScaling.overall, ...report.inBattleScaling.byMode, ...report.inBattleScaling.byWorldOrAct].filter(s => s.fights > 0);
  if (scalingSlices.length) {
    const ptAt = (sc: (typeof scalingSlices)[number], idx: number) => {
      const pt = sc.points.find(p => p.setIndex === idx);
      return pt ? `${formatBigNumber(pt.medianDamage)} (${pt.medianMult.toFixed(1)}×)` : '—';
    };
    sec('### A. In-Battle Scaling Trajectory (Set 1 -> Set N)',
      ['Cohort', 'Fights', 'Med Q4/Q1', 'Peak/Set 1', 'Start → Peak ×Mult', 'Growth / Set', 'Set 1 Dmg', 'Set 4 Dmg', 'Set 8 Dmg', 'Set 12 Dmg'], 'lrrrrrrrrr',
      scalingSlices.map(sc => [sc.label, sc.fights, `**${fmtRatio(sc.medianQ4ToQ1)}**`, fmtRatio(sc.medianPeakToFirst), `${sc.medianStartMult.toFixed(1)}× → ${sc.medianPeakMult.toFixed(1)}×`, fmtRatio(sc.medianPerSetGrowth), ptAt(sc, 1), ptAt(sc, 4), ptAt(sc, 8), ptAt(sc, 12)]),
    );
  }
  const big = (v: number | null) => (v !== null ? formatBigNumber(v) : '—');
  sec(`### B. Across-Summit Floor-by-Floor Ascension Curve (Floor 1 -> ${report.summitAscensionCurve.at(-1)?.floor ?? 21})`,
    ['Floor', 'Tier', 'Target 1P HP', 'Obs HP', 'Timer', 'Fights', 'Req DPM', 'Player DPM', 'Dmg / Set', 'Peak Hit (P50 / P90)', 'Med Sets', 'Time %', 'Q4/Q1'], 'rlrrrrrrrrrrr',
    report.summitAscensionCurve.map(r => [`F${r.floor}`, r.label, `**${formatBigNumber(r.expected1pHp)}**`, big(r.observedFoeHpMedian), `${r.expectedTimerSec}s`, r.fights, big(r.requiredDpmMedian), big(r.playerDpmMedian), big(r.dmgPerSetMedian), r.peakHitMedian !== null ? `${formatBigNumber(r.peakHitMedian)} / ${formatBigNumber(r.peakHitP90 ?? r.peakHitMedian)}` : '—', fmtNum(r.setsMedian, 1), fmtPct(r.timeUsedPctMedian, 0), fmtRatio(r.q4ToQ1Median)]),
  );

  lines.push('## 5. Enemy HP & Time Slotted vs. Player Damage', '');
  const hpTail = (r: HpTimeBudgetGroupRow) => [`${r.durationSecMedian.toFixed(1)}s`, fmtPct(r.timeUsedPctMedian, 0), fmtNum(r.requiredDpmMedian), fmtNum(r.actualDpmMedian), fmtRatio(r.dpmRatioMedian), fmtNum(r.playerDmgMedian)];
  sec('### A. Adventure Campaign by World',
    ['World', 'Fights', 'KO %', '1★ Timeout %', 'Loss %', 'Med Foe HP', 'Med Dur', 'Med Time Used', 'Req DPM', 'Player DPM', 'DPM / Req', 'Med Player Dmg', 'Dmg/HP', 'Dmg/Set', 'Verdict'], 'lrrrrrrrrrrrrrl',
    report.hpTimeAdventureByWorld.map(r => [r.label, r.fights, fmtPct(r.koPct, 0), fmtPct(r.timeoutPct, 0), fmtPct(r.lossPct, 0), fmtNum(r.foeMaxHpMedian), ...hpTail(r), fmtRatio(r.dmgToHpRatioMedian), fmtNum(r.dmgPerSetMedian, 1), `**${verdictBadgeText(r)}**`]),
  );
  sec('### B. Adventure Campaign by Level',
    ['Level', 'Fights', 'KO %', '1★ TO %', 'Foe HP', 'Budget (Time/Moves)', 'Med Dur', 'Time Used', 'Req DPM', 'Player DPM', 'DPM / Req', 'Player Dmg', 'Sets Needed', 'Verdict'], 'lrrrrlrrrrrrrl',
    report.hpTimeAdventure.map(r => [r.label, r.fights, fmtPct(r.koPct, 0), fmtPct(r.timeoutPct, 0), fmtNum(r.foeMaxHpMedian), r.timeSlottedSec ? `${r.timeSlottedSec}s` : r.movesSlotted ? `${r.movesSlotted} moves` : 'Untimed', ...hpTail(r), fmtNum(r.setsNeededMedian, 1), `**${verdictBadgeText(r)}**`]),
  );
  sec('### C. Starfall Summit by Act, Node Kind & Party Mode',
    ['Tier', 'Fights', 'KO %', 'Foe HP', 'Slotted Timer', 'Med Dur', 'Time Used', 'Req DPM', 'Player DPM', 'DPM / Req', 'Player Dmg', 'Dmg / HP', 'Dmg / Set', 'Verdict'], 'lrrrrrrrrrrrrl',
    report.hpTimeSpire.map(r => [r.label, r.fights, fmtPct(r.koPct, 0), fmtNum(r.foeMaxHpMedian), r.timeSlottedSec ? `${r.timeSlottedSec}s` : '—', ...hpTail(r), fmtRatio(r.dmgToHpRatioMedian), fmtNum(r.dmgPerSetMedian, 1), `**${verdictBadgeText(r)}**`]),
  );
  if (report.coopDuos.length) {
    sec('### D. Starfall Summit 2P Co-Op Duo Split & Carry Skew',
      ['Floor', 'Foe', 'Foe HP (1.75×)', 'Timer', 'Combined Dmg', 'Comb Dmg/HP', 'Carry Skew', 'Lead Player (Fighter / Dmg / Share)', 'Partner (Fighter / Dmg / Share)'], 'llrrrrrll',
      report.coopDuos.map(d => [`A${d.spireAct ?? '?'}-F${d.spireFloor ?? '?'} ${d.spireNodeKind ?? ''}`, d.foe, fmtNum(d.foeMaxHp), `${d.timeSlottedSec ?? '—'}s`, fmtNum(d.combinedDamage), fmtRatio(d.combinedDmgToHpRatio), `**${d.carrySkewRatio.toFixed(2)}×**`, ...d.players.map(p => `${p.playerCode} (${p.fighter}: ${fmtNum(p.damage)}, ${p.sharePct.toFixed(0)}%)`)]),
    );
  }

  if (meta) {
    lines.push('## 6. Across-the-Board Meta Balance (Sim + Gauntlet + Live Blended)', '');
    const suites: [string, PowerRankReport][] = [
      ['Adventure Campaign (Live Blended --solo-tester + Composite)', meta.advComposite],
      ['Adventure Calibrated Human Gauntlet (Real Enemies)', meta.advHuman],
      ['Starfall Summit (Live Blended --solo-tester + Gauntlet)', meta.spireGauntlet],
    ];
    for (const [title, rep] of suites) {
      const { weapons: { entries: weps }, evolutions: { entries: evos }, fighters: { entries: fighters } } = rep.categories;
      const span = (lbl: string, xs: typeof weps) => `- **${lbl} Span:** 1.00× .. ${xs[0]?.powerMult.toFixed(2)}× (${xs.length} items) · Top 5: ${xs.slice(0, 5).map(x => `${x.name} ${x.powerMult.toFixed(2)}×`).join(', ')} · Bottom 5: ${xs.slice(-5).map(x => `${x.name} ${x.powerMult.toFixed(2)}×`).join(', ')}`;
      lines.push(`### ${title}`, '', span('Weapons', weps), span('Evolutions', evos), `- **Fighters Span:** 1.00× .. ${fighters[0]?.powerMult.toFixed(2)}× (${fighters.length} fighters): ${fighters.map(f => `${f.name} ${f.powerMult.toFixed(2)}×${f.fights > 0 ? ` (live ${f.fights}f, KO ${((f.koRate ?? f.winRate ?? 0) * 100).toFixed(0)}%)` : ''}`).join(' · ')}`, '');
    }
  }
  lines.push(
    '## 6. Tooling Quick-Reference', '',
    '- **Regenerate Interactive PostHog Breakdown & HTML Explorer:** `npm run balance:posthog` · **Current-Era:** `npm run balance:posthog -- --era current`',
    '- **Power Rankings:** `npm run balance:power -- --live --era all --solo-tester --top 10 --bottom 5` · **Refresh Sim Priors:** `npm run balance:atlas && npm run balance:gauntlet -- --write`',
    '- **Sync PostHog Cloud Dashboards:** `npm run analytics:export && npm run analytics:posthog:sync`', '',
  );
  return lines.join('\n');
};

const renderHtml = (report: PostHogBreakdownReport, meta: MetaSuite | null): string => {
  const koPctOf = (e: { koRate?: number | null; winRate?: number | null }) =>
    e.koRate != null ? Math.round(e.koRate * 100) : e.winRate != null ? Math.round(e.winRate * 100) : null;
  const compactPayload = {
    report: {
      ...report,
      fights: report.fights.map(f => ({
        ...f, attribution: { ...f.attribution, sourceDamage: Object.fromEntries(Object.entries(f.attribution.sourceDamage).sort((a, b) => b[1].damage - a[1].damage).slice(0, 12)) },
      })),
    },
    diagnostics: buildDiagnostics(report, meta),
    pillarOrder: ATTRIBUTION_PILLAR_ORDER, pillarLabels: ATTRIBUTION_PILLAR_LABELS,
    fourPillarOrder: FOUR_PILLAR_ORDER, fourPillarBuildOrder: FOUR_PILLAR_BUILD_ORDER,
    fourPillarLabels: FOUR_PILLAR_LABELS, fourPillarTargets: FOUR_PILLAR_TARGETS_PCT,
    scalingOriginOrder: SCALING_ORIGIN_ORDER, scalingOriginLabels: SCALING_ORIGIN_LABELS,
    coreMatchOrder: CORE_MATCH_SUB_ORDER, coreMatchLabels: CORE_MATCH_SUB_LABELS,
    categoryOrder: ATTRIBUTION_CATEGORY_ORDER, categoryLabels: ATTRIBUTION_CATEGORY_LABELS,
    meta: meta ? {
      advAlerts: meta.advComposite.alerts, spireAlerts: meta.spireComposite.alerts,
      advWeapons: meta.advComposite.categories.weapons.entries.map(w => {
        const h = meta.advHuman.categories.weapons.entries.find(x => x.id === w.id);
        return { id: w.id, name: w.name, rank: w.rank, powerMult: w.powerMult, humanRank: h?.rank ?? null, humanMult: h?.powerMult ?? null, liveFights: w.fights, liveKo: koPctOf(w), liveAdjDelta: w.adjustedWinDelta !== null ? Math.round(w.adjustedWinDelta * 100) : null };
      }),
      spireWeapons: meta.spireGauntlet.categories.weapons.entries.map(w => ({ id: w.id, name: w.name, rank: w.rank, powerMult: w.powerMult, liveFights: w.fights, liveKo: koPctOf(w) })),
      advFighters: meta.advComposite.categories.fighters.entries.map(f => ({
        id: f.id, name: f.name, rank: f.rank, powerMult: f.powerMult,
        humanMult: meta.advHuman.categories.fighters.entries.find(h => h.id === f.id)?.powerMult ?? null,
        spireMult: meta.spireGauntlet.categories.fighters.entries.find(s => s.id === f.id)?.powerMult ?? null,
        liveAdvFights: f.fights, liveAdvKo: koPctOf(f), liveSpireFights: meta.spireComposite.categories.fighters.entries.find(s => s.id === f.id)?.fights ?? 0,
      })),
      advEvolutionsTop: meta.advComposite.categories.evolutions.entries.slice(0, 20).map(({ id, name, rank, powerMult }) => ({ id, name, rank, powerMult })),
      advEvolutionsBottom: meta.advComposite.categories.evolutions.entries.slice(-15).map(({ id, name, rank, powerMult }) => ({ id, name, rank, powerMult })),
    } : null,
  };
  const safeJson = JSON.stringify(compactPayload).replace(/<\/script/gi, '<\\/script');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>TrioEvo · PostHog Balance &amp; Attribution Explorer</title>
<style>
  :root { --bg:#0f1117; --surface:#171a23; --surface-2:#1f2430; --border:#2c3344; --text:#e7ebf4; --muted:#9aa4b8; --gold:#f5b800; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); line-height:1.45; }
  header { padding:20px 28px; border-bottom:1px solid var(--border); background:linear-gradient(135deg,#161a24,#10131a); display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; }
  header h1 { margin:0; font-size:20px; } .sub { color:var(--muted); font-size:13px; margin-top:4px; }
  .tabs { display:flex; flex-wrap:wrap; gap:8px; padding:12px 28px; background:var(--surface); border-bottom:1px solid var(--border); position:sticky; top:0; z-index:10; }
  .tab { background:var(--surface-2); color:var(--muted); border:1px solid var(--border); padding:8px 14px; border-radius:8px; cursor:pointer; font-weight:600; font-size:13px; }
  .tab.active { background:var(--gold); color:#111; border-color:var(--gold); }
  main { padding:24px 28px 64px; max-width:1440px; margin:0 auto; } .panel { display:none; } .panel.active { display:block; }
  .kpi-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:14px; margin-bottom:22px; }
  .grid-2 { display:grid; grid-template-columns:repeat(auto-fit,minmax(460px,1fr)); gap:16px; }
  .card { background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:16px 18px; margin-bottom:18px; }
  .kpi-label { font-size:11px; text-transform:uppercase; letter-spacing:0.8px; color:var(--muted); }
  .kpi-val { font-size:26px; font-weight:800; margin:6px 0 4px; } .kpi-hint { font-size:12px; color:var(--muted); }
  h2 { margin:0 0 12px; font-size:16px; } h3 { margin:16px 0 10px; font-size:14px; color:var(--gold); }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th, td { padding:8px 10px; border-bottom:1px solid var(--border); text-align:left; }
  th { color:var(--muted); font-weight:600; font-size:11px; text-transform:uppercase; letter-spacing:0.4px; }
  td.num, th.num { text-align:right; font-variant-numeric:tabular-nums; } tr:hover td { background:rgba(255,255,255,0.025); }
  .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; }
  .v-CRUSHED { background:rgba(56,189,248,0.18); color:#7dd3fc; } .v-COMFORTABLE { background:rgba(74,222,128,0.18); color:#86efac; }
  .v-TIGHT { background:rgba(245,184,0,0.18); color:#fde047; } .v-TIMEOUT_WALL { background:rgba(251,146,60,0.2); color:#fdba74; }
  .v-LETHAL_WALL { background:rgba(240,72,62,0.22); color:#fca5a5; } .v-LOW_SAMPLE { background:rgba(154,164,184,0.16); color:#cbd5e1; }
  .diag-list { margin:0; padding-left:18px; } .diag-list li { margin-bottom:8px; font-size:13px; }
  .controls { display:flex; flex-wrap:wrap; gap:10px; margin-bottom:14px; align-items:center; }
  select, input[type="search"] { background:var(--surface-2); color:var(--text); border:1px solid var(--border); padding:7px 11px; border-radius:8px; font-size:13px; }
  .bar-stack { display:flex; height:28px; border-radius:8px; overflow:hidden; background:var(--surface-2); border:1px solid var(--border); margin:10px 0 14px; }
  .bar-seg { height:100%; transition:opacity 0.15s; } .bar-seg:hover { opacity:0.85; }
  .legend { display:flex; flex-wrap:wrap; gap:10px 16px; font-size:12px; margin-bottom:14px; }
  .legend-item { display:flex; align-items:center; gap:6px; } .swatch { width:11px; height:11px; border-radius:3px; display:inline-block; }
  .drawer { background:#12151d; padding:12px 16px; border-radius:8px; margin:6px 0; border:1px solid var(--border); }
  svg { max-width:100%; height:auto; display:block; } .clickable { cursor:pointer; }
</style>
</head>
<body>
<header>
  <div><h1>TrioEvo · PostHog Game Breakdown &amp; Balance Observatory</h1><div class="sub" id="header-sub"></div></div>
  <div class="sub" id="header-meta"></div>
</header>
<div class="tabs" id="tab-bar"></div>
<main>
  <section class="panel active" id="panel-overview"></section><section class="panel" id="panel-attribution"></section>
  <section class="panel" id="panel-curves"></section><section class="panel" id="panel-hptime"></section>
  <section class="panel" id="panel-meta"></section><section class="panel" id="panel-games"></section>
</main>
<script>
const $ = id => document.getElementById(id);
const DATA = ${safeJson}, R = DATA.report, M = DATA.meta;
const PILLAR_COLORS = { passives:'#fb923c', weapons:'#16aa98', evolutions:'#c084fc', core_match:'#64748b' };
const FOUR_COLORS = { passives:'#fb923c', base_weapons:'#16aa98', base_evolutions:'#c084fc', long_term_scaling:'#f5b800', core_match:'#64748b' };
const ORIGIN_COLORS = { from_evolutions:'#c084fc', from_weapons:'#16aa98', from_passives:'#fb923c', from_summit:'#38bdf8', from_board_other:'#94a3b8' };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (n, d=0) => n == null || !Number.isFinite(n) ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits:d, maximumFractionDigits:d });
const pct = (n, d=1) => n == null || !Number.isFinite(n) ? '—' : Number(n).toFixed(d) + '%';
const rat = n => n == null || !Number.isFinite(n) ? '—' : Number(n).toFixed(2) + '×';
const fmtCompact = n => {
  if (n == null || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  return a >= 1e9 ? (n/1e9).toFixed(1).replace(/\\.0$/,'')+'B' : a >= 1e6 ? (n/1e6).toFixed(1).replace(/\\.0$/,'')+'M' : a >= 1e3 ? (n/1e3).toFixed(1).replace(/\\.0$/,'')+'K' : Math.round(n).toLocaleString('en-US');
};
const verdictSpan = r => \`<span class="badge v-\${esc(r.verdict)}">\${esc(r.verdict==='LOW_SAMPLE' ? 'LOW ('+r.rawVerdictHint+')' : r.verdict)}</span>\`;
const kpi = (label, val, hint, color) => \`<div class="card"><div class="kpi-label">\${label}</div><div class="kpi-val"\${color?\` style="color:\${color}"\`:''}>\${val}</div><div class="kpi-hint">\${hint}</div></div>\`;
const dot = (cx, cy, r, fill, tip, extra='') => \`<circle cx="\${cx.toFixed(1)}" cy="\${cy.toFixed(1)}" r="\${r}" fill="\${fill}"\${extra}><title>\${esc(tip)}</title></circle>\`;
const xScale = (i, n, padL, iW) => padL + (n === 1 ? iW / 2 : (i / (n - 1)) * iW);
const gridLine = (padL, x2, gy, lbl, rLbl='') =>
  \`<line x1="\${padL}" y1="\${gy.toFixed(1)}" x2="\${x2}" y2="\${gy.toFixed(1)}" stroke="#262c3b" stroke-dasharray="3 3" /><text x="\${padL-8}" y="\${(gy+4).toFixed(1)}" fill="#9aa4b8" font-size="10" text-anchor="end">\${esc(lbl)}</text>\` +
  (rLbl ? \`<text x="\${x2+8}" y="\${(gy+4).toFixed(1)}" fill="#38bdf8" font-size="10">\${esc(rLbl)}</text>\` : '');
const tbl = (cols, rows, emptyMsg, style='') => {
  const th = cols.map(c => Array.isArray(c) ? \`<th class="num">\${c[0]}</th>\` : \`<th>\${c}</th>\`).join('');
  const body = rows.length ? rows.map(r => '<tr>' + r.map((v, i) => {
    const num = Array.isArray(cols[i]) ? ' class="num"' : '';
    return v && typeof v === 'object' && 'h' in v ? \`<td\${num}\${v.c?\` style="color:\${v.c}"\`:''}>\${v.h}</td>\` : \`<td\${num}>\${v}</td>\`;
  }).join('') + '</tr>').join('') : \`<tr><td colspan="\${cols.length}" class="sub">\${emptyMsg || 'No rows'}</td></tr>\`;
  return \`<table\${style?\` style="\${style}"\`:''}><thead><tr>\${th}</tr></thead><tbody>\${body}</tbody></table>\`;
};

$('header-sub').textContent = \`Prod fights: \${R.inventory.prodFights} · Distinct players: \${R.inventory.uniquePlayers} · Replayed: \${R.inventory.replayedTotal} (\${R.inventory.fidelityCounts.exact} exact, \${R.inventory.fidelityCounts.close} close)\`;
$('header-meta').textContent = \`Current Era: \${R.currentEraId} · Generated \${R.generatedAt.slice(0,19).replace('T',' ')}Z\`;

[['overview','1. Overview & Health'],['attribution','2. 4-Pillar Attribution'],['curves','3. Scaling & Summit Curves'],['hptime','4. Enemy HP & Time vs Damage'],['meta','5. Across-the-Board Meta'],['games',\`6. Game Inspector (\${R.fights.length})\`]]
  .forEach(([id, label], idx) => {
    const btn = Object.assign(document.createElement('button'), { className: 'tab' + (idx ? '' : ' active'), textContent: label });
    btn.onclick = () => { document.querySelectorAll('.tab,.panel').forEach(el => el.classList.remove('active')); btn.classList.add('active'); $('panel-' + id).classList.add('active'); };
    $('tab-bar').appendChild(btn);
  });

// 1. OVERVIEW
(() => {
  const adv = R.modeSummaries.find(m => m.mode === 'adventure'), sp1 = R.modeSummaries.find(m => m.mode === 'spire' && m.partyMode === 'solo'), sp2 = R.modeSummaries.find(m => m.mode === 'spire' && m.partyMode === 'coop'), fc = R.inventory.fidelityCounts;
  $('panel-overview').innerHTML = \`
    <div class="kpi-grid">
      \${kpi('PROD FIGHTS (DEDUPED)', R.inventory.prodFights, \`\${R.inventory.devFights} dev excluded · \${R.inventory.ratedFolds} fight_rated folded\`)}
      \${kpi('ADVENTURE KO / 1★ TO', adv ? pct(adv.koPct) : '—', adv ? \`\${adv.totalFights} fights · \${pct(adv.timeoutPct)} 1★ timeout · \${fmt(adv.medianDpm)} DPM\` : 'No data')}
      \${kpi('SUMMIT 1P SOLO KO %', sp1 ? pct(sp1.koPct) : '—', sp1 ? \`\${sp1.totalFights} fights · \${fmt(sp1.medianDpm)} DPM (\${rat(sp1.medianDpmRatio)} req)\` : 'No data')}
      \${kpi('SUMMIT 2P CO-OP KO %', sp2 ? pct(sp2.koPct) : '—', \`\${R.coopDuos.length} paired encounters · \${sp2 ? fmt(sp2.medianDpm) + ' indiv DPM' : 'No data'}\`)}
      \${kpi('REPLAY FIDELITY', \`\${fc.exact + fc.close} / \${R.inventory.replayedTotal}\`, \`\${fc.exact} exact (&le;5%) · \${fc.close} close (&le;20%)\`)}
    </div>
    <div class="card"><h2>Executive Balance Health Diagnostics</h2><ul class="diag-list">\${DATA.diagnostics.map(d => '<li>'+esc(d)+'</li>').join('')}</ul></div>
    <div class="card"><h2>Mode Breakdown</h2>\${tbl(['Mode',['Fights',1],['Decided',1],['KO %',1],['1★ TO %',1],['Abandon %',1],['Players',1],['Med Dur',1],['Med Foe HP',1],['Med DPM',1],['DPM / Req',1],['Fun %',1]], R.modeSummaries.map(m => [\`<b>\${esc(m.label)}</b>\`, m.totalFights, m.decidedFights, pct(m.koPct), pct(m.timeoutPct), pct(m.abandonPct), m.uniquePlayers, m.medianDurationSec.toFixed(1)+'s', fmt(m.medianFoeHp), fmt(m.medianDpm), rat(m.medianDpmRatio), \`\${pct(m.funPct)} (\${m.funRated})\`]))}</div>
    <div class="card"><h2>Balance Era History (PostHog Prod)</h2>\${tbl(['Era','Versions','Modes',['Fights',1],['Won',1],['1★ TO',1],['Lost',1],['Left',1],['KO %',1],['Med DPM',1],'Window'], R.eraSummaries.map(e => [\`<b>\${esc(e.eraId)}</b>\`, esc(e.versions.join(', ')), esc(e.modes.join(', ')), e.totalFights, e.wins, e.survived, e.losses, e.abandoned, pct(e.koPct), fmt(e.medianDpm), \`\${esc(e.earliestIso.slice(0,10))} .. \${esc(e.latestIso.slice(0,10))}\`]))}</div>\`;
})();

// 2. HONEST 4-PILLAR ATTRIBUTION
(() => {
  const slices = [R.replayAttribution.overall, ...R.replayAttribution.byMode, ...R.replayAttribution.byWorldOrAct, ...R.replayAttribution.byFighter];
  const topTbl = (hdr, items, extra) => tbl(
    extra ? [hdr,['Fights',1],['Unified Dmg',1],['Share %',1],['Avg / Fight',1]] : [hdr,['Fights',1],['Unified Dmg',1],['Share %',1]],
    items.map(s => extra ? [\`<b>\${esc(s.name)}</b>\`, s.fightsAttributed, fmt(s.totalDamage,1), pct(s.shareOfReplayedDmgPct), fmt(s.avgDamagePerFight,1)] : [\`<b>\${esc(s.name)}</b>\`, s.fightsAttributed, fmt(s.totalDamage,1), pct(s.shareOfReplayedDmgPct)]),
    'No evolutions attributed in replayed fights',
  );
  $('panel-attribution').innerHTML = \`
    <div class="card">
      <h2>Honest 4-Pillar Build Attribution: Passives (~10%) · Base Weapons (~20%) · Base Evos (~20%) · Long-Term Scaling (~50%)</h2>
      <p class="sub">Consumes board-state provenance tags (<code>cardPowerItems</code>, <code>slotBonusItems</code>, <code>collateralItems</code>, <code>scalingTier</code>, <code>causedByEvoId</code>) to separate Turn-1 baseline from compounded scaling.</p>
      <div class="controls"><label>Slice: <select id="attr-slice-sel">\${slices.map(s => \`<option value="\${esc(s.key)}">\${esc(s.label)} (\${s.exactOrCloseFights || s.fights} replayed)</option>\`).join('')}</select></label></div>
      <h3>4-Pillar Build Budget (Target: 10% Passives / 20% Base Weapons / 20% Base Evos / 50% Long-Term Scaling)</h3>
      <div class="bar-stack" id="four-build-bar"></div><div class="legend" id="four-build-legend"></div>
      <h3>Total Fight Damage (4 Pillars + Core Match &amp; Encounter Baseline = 100%)</h3>
      <div class="bar-stack" id="four-total-bar"></div><div class="legend" id="four-total-legend"></div>
      <div class="grid-2"><div><h3>4-Pillar Totals &amp; Target Delta</h3><div id="attr-four-table"></div></div><div><h3>Long-Term Scaling Origin (Which System Compounded?)</h3><div id="attr-scaling-origin-table"></div></div></div>
      <div class="grid-2" style="margin-top:12px"><div><h3>Legacy 3-Pillar Combined Owners</h3><div id="attr-pillar-table"></div></div><div><h3>Core Match &amp; Encounter Baseline</h3><div id="attr-core-table"></div></div></div>
    </div>
    <div class="card"><h2>4-Pillar Build Split Across Modes, Worlds/Acts &amp; Fighters</h2>\${tbl(['Slice',['Fights',1],['Replayed Dmg',1],['Passives (10%)',1],['Base Weapons (20%)',1],['Base Evos (20%)',1],['Long-Term Scaling (50%)',1],['Scaling (% Tot)',1],['Core Match (% Tot)',1]], slices.filter(s => s.totalReplayedDamage > 0).map(s => [\`<b>\${esc(s.label)}</b>\`, s.exactOrCloseFights || s.fights, fmtCompact(s.totalReplayedDamage), {h:\`<b>\${pct(s.fourPillarBuildSharesPct.passives)}</b>\`,c:'#fb923c'}, {h:\`<b>\${pct(s.fourPillarBuildSharesPct.base_weapons)}</b>\`,c:'#16aa98'}, {h:\`<b>\${pct(s.fourPillarBuildSharesPct.base_evolutions)}</b>\`,c:'#c084fc'}, {h:\`<b>\${pct(s.fourPillarBuildSharesPct.long_term_scaling)}</b>\`,c:'#f5b800'}, pct(s.fourPillarTotalSharesPct.long_term_scaling), pct(s.fourPillarTotalSharesPct.core_match)]))}</div>
    <div class="grid-2"><div class="card"><h2>Top Passives &amp; Skill Tree Nodes (Unified)</h2>\${topTbl('Source', R.replayAttribution.topPassives)}</div><div class="card"><h2>Top Weapons (Unified)</h2>\${topTbl('Weapon', R.replayAttribution.topWeapons)}</div></div>
    <div class="card"><h2>Top Evolutions (Unified)</h2>\${topTbl('Evolution', R.replayAttribution.topEvolutions, true)}</div>
    <div class="card"><h2>100%-Coverage Telemetry Attribution (Set Hit vs Triggered Cascades)</h2>\${tbl(['Group',['Fights',1],['Total Dmg',1],['Set Hit %',1],['Triggered %',1],['Avg Big Hit %',1],['Peak Base',1],['Avg Synergy',1],['Avg Evos',1],['Dmg / Set',1]], R.telemetryAttribution.map(g => [\`<b>\${esc(g.label)}</b>\`, g.fights, fmt(g.totalDamage), pct(g.setHitSharePct), pct(g.triggeredSharePct), pct(g.avgBiggestHitSharePct), fmt(g.avgPeakBaseDamage,1), fmt(g.avgSynergyScore,1), g.avgEvosForged.toFixed(2), fmt(g.avgDamagePerSet,1)]))}</div>\`;

  const sw = c => \`<span class="swatch" style="background:\${c};margin-right:6px"></span>\`;
  const renderBar = (barId, legId, keys, shares, withTarget) => {
    $(barId).innerHTML = keys.map(k => \`<div class="bar-seg" title="\${esc(DATA.fourPillarLabels[k]+': '+pct(shares[k])+(withTarget?' (target '+DATA.fourPillarTargets[k]+'%)':''))}" style="width:\${shares[k]}%;background:\${FOUR_COLORS[k]}"></div>\`).join('');
    $(legId).innerHTML = keys.map(k => {
      const a = shares[k] || 0, t = DATA.fourPillarTargets[k], d = a - t;
      return \`<div class="legend-item"><span class="swatch" style="background:\${FOUR_COLORS[k]}"></span>\${esc(DATA.fourPillarLabels[k])} <b>\${pct(a)}</b>\${withTarget?\` <span class="sub">(tgt \${t}%, \${d>=0?'+':''}\${d.toFixed(1)}pp)</span>\`:''}</div>\`;
    }).join('');
  };
  const renderSlice = key => {
    const sl = slices.find(s => s.key === key) || R.replayAttribution.overall;
    renderBar('four-build-bar', 'four-build-legend', DATA.fourPillarBuildOrder, sl.fourPillarBuildSharesPct, true);
    renderBar('four-total-bar', 'four-total-legend', DATA.fourPillarOrder, sl.fourPillarTotalSharesPct, false);
    $('attr-four-table').innerHTML = tbl(['4-Pillar Bucket',['Damage',1],['% Total',1],['% Build',1],['Target',1]], DATA.fourPillarOrder.map(k => [sw(FOUR_COLORS[k])+esc(DATA.fourPillarLabels[k]), fmt(sl.fourPillarTotals[k],1), \`<b>\${pct(sl.fourPillarTotalSharesPct[k])}</b>\`, k==='core_match'?'—':\`<b>\${pct(sl.fourPillarBuildSharesPct[k])}</b>\`, k==='core_match'?'—':DATA.fourPillarTargets[k]+'%']));
    $('attr-scaling-origin-table').innerHTML = tbl(['Scaling Origin',['Scaling Dmg',1],['% of Scaling',1]], DATA.scalingOriginOrder.filter(k => (sl.scalingOriginTotals[k]||0)>0).map(k => [sw(ORIGIN_COLORS[k])+esc(DATA.scalingOriginLabels[k]), fmt(sl.scalingOriginTotals[k],1), \`<b>\${pct(sl.scalingOriginSharesPct[k])}</b>\`]), 'No long-term scaling attributed in this slice');
    $('attr-pillar-table').innerHTML = tbl(['Legacy Pillar',['Damage',1],['% Total',1],['% Build',1]], DATA.pillarOrder.map(k => [sw(PILLAR_COLORS[k])+esc(DATA.pillarLabels[k]), fmt(sl.pillarTotals[k],1), \`<b>\${pct(sl.pillarSharesPct[k])}</b>\`, k==='core_match'?'—':pct(sl.buildPillarSharesPct[k])]));
    $('attr-core-table').innerHTML = tbl(['Baseline Component',['Damage',1],['% Total',1]], DATA.coreMatchOrder.filter(k => sl.coreMatchTotals[k]>0).map(k => [esc(DATA.coreMatchLabels[k]), fmt(sl.coreMatchTotals[k],1), \`<b>\${pct(sl.coreMatchSharesPct[k])}</b>\`]));
  };
  $('attr-slice-sel').onchange = e => renderSlice(e.target.value);
  renderSlice('all');
})();

// 3. IN-BATTLE SCALING & ACROSS-SUMMIT FLOOR ASCENSION
(() => {
  const scalingSlices = [R.inBattleScaling.overall, ...R.inBattleScaling.byMode, ...R.inBattleScaling.byWorldOrAct, ...R.inBattleScaling.byFighter].filter(s => s && s.fights > 0);
  const pathOf = (items, xFn, yFn, col, sw, dash='') => {
    let d = '', open = false;
    items.forEach((it, i) => { const v = yFn(it); if (v !== null) { d += (open?'L':'M') + xFn(i).toFixed(1) + ',' + v.toFixed(1); open = true; } else open = false; });
    return d ? \`<path d="\${d}" fill="none" stroke="\${col}" stroke-width="\${sw}"\${dash?\` stroke-dasharray="\${dash}"\`:''} />\` : '';
  };

  const buildInBattleSvg = (sl, useLog) => {
    const pts = sl?.points;
    if (!pts?.length) return '<div class="sub">No replayed Set-by-Set curve data in this cohort.</div>';
    const w=960, h=290, padL=64, padR=64, padT=28, padB=38, iW=w-padL-padR, iH=h-padT-padB;
    const maxDmg = Math.max(...pts.map(p => Math.max(p.p75Damage, p.medianDamage)), 10), minPos = Math.max(1, Math.min(...pts.map(p => Math.max(1, p.p25Damage || p.medianDamage || 1))));
    const maxMult = Math.max(...pts.map(p => p.medianMult), 2), lo = Math.log10(minPos), hi = Math.log10(Math.max(10, maxDmg * 1.15));
    const xOf = i => xScale(i, pts.length, padL, iW);
    const yDmg = v => padT + iH * (1 - Math.max(0, Math.min(1, useLog ? (Math.log10(Math.max(1, v)) - lo) / Math.max(0.2, hi - lo) : v / (maxDmg * 1.12))));
    const yMult = m => padT + iH * (1 - Math.min(1, m / (maxMult * 1.15)));
    let s = \`<svg viewBox="0 0 \${w} \${h}">\`;
    for (let t = 0; t <= 4; t++) { const f = t / 4; s += gridLine(padL, w-padR, padT + iH*(1-f), fmtCompact(useLog ? Math.pow(10, lo + f*(hi-lo)) : maxDmg*1.12*f), (maxMult*1.15*f).toFixed(1)+'×'); }
    if (pts.length >= 2) s += \`<polygon points="\${pts.map((p,i)=>xOf(i).toFixed(1)+','+yDmg(p.p75Damage).toFixed(1)).join(' ')} \${pts.slice().reverse().map((p,ri)=>xOf(pts.length-1-ri).toFixed(1)+','+yDmg(p.p25Damage).toFixed(1)).join(' ')}" fill="rgba(245,184,0,0.16)" />\`;
    s += pathOf(pts, xOf, p => yDmg(p.medianDamage), '#f5b800', 2.6) + pathOf(pts, xOf, p => yMult(p.medianMult), '#38bdf8', 2, '5 3');
    pts.forEach((p, i) => {
      const cx = xOf(i);
      s += dot(cx, yDmg(p.medianDamage), 3.6, '#f5b800', \`Set \${p.setIndex} (n=\${p.fights}): Med \${fmt(p.medianDamage,1)} dmg (P25 \${fmt(p.p25Damage,1)} – P75 \${fmt(p.p75Damage,1)}), Mult \${p.medianMult.toFixed(2)}×, Scaling \${pct(p.medianScalingSharePct)}\`);
      s += dot(cx, yMult(p.medianMult), 2.6, '#38bdf8', \`Set \${p.setIndex} Mult: \${p.medianMult.toFixed(2)}×\`);
      if (pts.length <= 16 || p.setIndex === 1 || p.setIndex % 2 === 0 || i === pts.length - 1) s += \`<text x="\${cx.toFixed(1)}" y="\${h-14}" fill="#9aa4b8" font-size="10" text-anchor="middle">S\${p.setIndex}</text>\`;
    });
    return s + \`<text x="\${padL}" y="16" fill="#f5b800" font-size="11" font-weight="700">Turn Damage (Gold + P25–P75 Ribbon)</text><text x="\${w-padR}" y="16" fill="#38bdf8" font-size="11" font-weight="700" text-anchor="end">Effective ×Mult (Cyan Dashed)</text></svg>\`;
  };

  const buildSummitLogSvg = rows => {
    if (!rows?.length) return '<div class="sub">No Starfall Summit curve rows.</div>';
    const w=960, h=320, padL=66, padR=26, padT=30, padB=42, iW=w-padL-padR, iH=h-padT-padB;
    const vals = rows.flatMap(r => [r.expected1pHp, r.observedFoeHpMedian, r.playerDpmMedian, r.dmgPerSetMedian, r.peakHitMedian].filter(v => v && v > 0));
    const lo = Math.floor(Math.log10(Math.max(10, Math.min(...vals, 100)))), hi = Math.ceil(Math.log10(Math.max(...vals, 1e5) * 1.2));
    const xOf = i => xScale(i, rows.length, padL, iW), yLog = v => padT + iH * (1 - Math.max(0, Math.min(1, (Math.log10(Math.max(1, v)) - lo) / Math.max(1, hi - lo))));
    let s = \`<svg viewBox="0 0 \${w} \${h}">\`;
    for (let e = lo; e <= hi; e++) { const v = Math.pow(10, e); s += gridLine(padL, w-padR, yLog(v), fmtCompact(v)); }
    rows.forEach((r, i) => { if (r.rowInAct === 6) s += \`<line x1="\${xOf(i).toFixed(1)}" y1="\${padT}" x2="\${xOf(i).toFixed(1)}" y2="\${h-padB}" stroke="rgba(245,184,0,0.3)" stroke-dasharray="4 4" /><text x="\${xOf(i).toFixed(1)}" y="\${padT-8}" fill="#f5b800" font-size="10" font-weight="700" text-anchor="middle">A\${r.act} BOSS</text>\`; });
    const yOr = fn => r => { const v = fn(r); return v && v > 0 ? yLog(v) : null; };
    s += pathOf(rows, xOf, yOr(r=>r.expected1pHp), '#f0483e', 2.8) + pathOf(rows, xOf, yOr(r=>r.playerDpmMedian), '#f5b800', 2.3) + pathOf(rows, xOf, yOr(r=>r.peakHitMedian), '#c084fc', 2.1, '5 3') + pathOf(rows, xOf, yOr(r=>r.dmgPerSetMedian), '#16aa98', 2.1);
    rows.forEach((r, i) => {
      const cx = xOf(i);
      s += dot(cx, yLog(r.expected1pHp), r.nodeKind==='boss'?4.8:r.nodeKind==='elite'?3.8:2.8, '#f0483e', \`\${r.label} Target 1P HP: \${fmt(r.expected1pHp)} (\${r.expectedTimerSec}s)\`);
      if (r.observedFoeHpMedian > 0) s += dot(cx, yLog(r.observedFoeHpMedian), 4, 'none', \`\${r.label} Observed HP: \${fmt(r.observedFoeHpMedian)} (n=\${r.fights})\`, ' stroke="#e7ebf4" stroke-width="1.5"');
      if (r.playerDpmMedian > 0) s += dot(cx, yLog(r.playerDpmMedian), 3.4, '#f5b800', \`\${r.label} Player DPM: \${fmt(r.playerDpmMedian)}\`);
      if (r.dmgPerSetMedian > 0) s += dot(cx, yLog(r.dmgPerSetMedian), 3, '#16aa98', \`\${r.label} Dmg/Set: \${fmt(r.dmgPerSetMedian,1)}\`);
      if (r.peakHitMedian > 0) s += dot(cx, yLog(r.peakHitMedian), 3, '#c084fc', \`\${r.label} Peak Hit Med: \${fmt(r.peakHitMedian)} (P90 \${fmt(r.peakHitP90)})\`);
      if (r.floor === 1 || r.rowInAct === 4 || r.rowInAct === 6 || r.floor % 3 === 0) s += \`<text x="\${cx.toFixed(1)}" y="\${h-16}" fill="#9aa4b8" font-size="10" text-anchor="middle">F\${r.floor}</text>\`;
    });
    return s + '</svg>';
  };

  const buildSetsBandSvg = rows => {
    const w=960, h=155, padL=66, padR=26, padT=20, padB=30, iW=w-padL-padR, iH=h-padT-padB;
    const maxSets = Math.max(20, ...rows.map(r => r.setsMedian || 0)), xOf = i => xScale(i, rows.length, padL, iW), yOf = v => padT + iH * (1 - Math.min(1, v / maxSets));
    const bTop = yOf(14), bBot = yOf(8);
    let s = \`<svg viewBox="0 0 \${w} \${h}"><rect x="\${padL}" y="\${bTop.toFixed(1)}" width="\${iW}" height="\${(bBot-bTop).toFixed(1)}" fill="rgba(74,222,128,0.14)" /><text x="\${padL+6}" y="\${(bTop+12).toFixed(1)}" fill="#4ade80" font-size="10" font-weight="700">Target Climax Band: 8–14 Sets</text>\`;
    [0,4,8,14,20].filter(t => t <= maxSets).forEach(t => { s += gridLine(padL, w-padR, yOf(t), t); });
    rows.forEach((r, i) => {
      const cx = xOf(i);
      if (r.setsMedian > 0) s += dot(cx, yOf(r.setsMedian), 4.2, r.setsMedian < 6 ? '#38bdf8' : r.setsMedian > 16 ? '#fb923c' : '#4ade80', \`\${r.label}: Median \${r.setsMedian.toFixed(1)} Sets (\${pct(r.timeUsedPctMedian,0)} clock)\`);
      if (r.floor === 1 || r.rowInAct === 4 || r.rowInAct === 6 || r.floor % 3 === 0) s += \`<text x="\${cx.toFixed(1)}" y="\${h-10}" fill="#9aa4b8" font-size="10" text-anchor="middle">F\${r.floor}</text>\`;
    });
    return s + '</svg>';
  };

  $('panel-curves').innerHTML = \`
    <div class="card">
      <h2>In-Battle Scaling Curve (Set 1 &rarr; Set N)</h2>
      <p class="sub">Tracks turn-by-turn damage, P25&ndash;P75 spread, effective &times;Multiplier ramp, and Q4/Q1 slope across replayed fights.</p>
      <div class="controls">
        <label>Cohort: <select id="sc-slice-sel">\${scalingSlices.length ? scalingSlices.map(s => \`<option value="\${esc(s.key)}">\${esc(s.label)} (\${s.fights} fights)</option>\`).join('') : '<option value="">No replayed fights</option>'}</select></label>
        <label><input type="checkbox" id="sc-log-toggle" /> Log Y-Axis</label>
      </div>
      <div class="kpi-grid" id="sc-kpis"></div><div id="sc-svg-wrap"></div><div id="sc-table-wrap" style="margin-top:12px"></div>
    </div>
    <div class="card">
      <h2>Across-Summit Floor-by-Floor Ascension Curve (Log Scale: Floor 1 &rarr; Floor \${R.summitAscensionCurve.at(-1)?.floor ?? 21})</h2>
      <p class="sub">Canonical 1P exponential Enemy HP curve overlaid with observed Player DPM, Damage per Set, and Peak Hit.</p>
      <div class="legend">\${[['#f0483e','Target 1P Enemy HP'],['transparent;border:2px solid #e7ebf4','Observed Enemy HP'],['#f5b800','Player DPM (Med)'],['#16aa98','Dmg / Set (Med)'],['#c084fc','Peak Hit (Med)']].map(([bg,l])=>\`<div class="legend-item"><span class="swatch" style="background:\${bg}"></span>\${l}</div>\`).join('')}</div>
      \${buildSummitLogSvg(R.summitAscensionCurve)}
      <h3>Summit Climax Pacing: Median Sets per Floor (Target: 8&ndash;14 Sets)</h3>
      \${buildSetsBandSvg(R.summitAscensionCurve)}
      \${tbl(['Floor','Tier',['Target 1P HP',1],['Obs HP',1],['Timer',1],['Fights',1],['Req DPM',1],['Player DPM',1],['Dmg / Set',1],['Peak Hit (P50 / P90)',1],['Med Sets',1],['Time %',1],['Q4/Q1',1]], R.summitAscensionCurve.map(r => [\`<b>F\${r.floor}</b>\`, esc(r.label), {h:\`<b>\${fmtCompact(r.expected1pHp)}</b>\`,c:'#fca5a5'}, fmtCompact(r.observedFoeHpMedian), r.expectedTimerSec+'s', r.fights, fmtCompact(r.requiredDpmMedian), {h:fmtCompact(r.playerDpmMedian),c:'#f5b800'}, {h:fmtCompact(r.dmgPerSetMedian),c:'#16aa98'}, {h:r.peakHitMedian!==null?fmtCompact(r.peakHitMedian)+' / '+fmtCompact(r.peakHitP90):'—',c:'#c084fc'}, fmt(r.setsMedian,1), pct(r.timeUsedPctMedian,0), rat(r.q4ToQ1Median)]), '', 'margin-top:12px')}
    </div>\`;

  const renderScaling = () => {
    const sl = scalingSlices.find(s => s.key === $('sc-slice-sel').value) || scalingSlices[0];
    if (!sl) { $('sc-kpis').innerHTML = $('sc-table-wrap').innerHTML = ''; $('sc-svg-wrap').innerHTML = '<div class="sub">No replayed fights available to chart Set-by-Set scaling.</div>'; return; }
    $('sc-kpis').innerHTML =
      kpi('MEDIAN Q4 / Q1 SLOPE', rat(sl.medianQ4ToQ1), \`\${sl.fights} replayed fights\`, '#f5b800') +
      kpi('PEAK / SET 1 RATIO', rat(sl.medianPeakToFirst), 'Climax hit vs opener', '#c084fc') +
      kpi('START &rarr; PEAK &times;MULT', \`\${sl.medianStartMult.toFixed(1)}&times; &rarr; \${sl.medianPeakMult.toFixed(1)}&times;\`, \`End-of-fight med: \${sl.medianEndMult.toFixed(1)}&times;\`, '#38bdf8') +
      kpi('GROWTH / SET (OLS)', rat(sl.medianPerSetGrowth), 'Geometric compounding/Set', '#4ade80');
    $('sc-svg-wrap').innerHTML = buildInBattleSvg(sl, $('sc-log-toggle').checked);
    $('sc-table-wrap').innerHTML = tbl(['Set #',['Fights',1],['P25 Dmg',1],['Median Dmg',1],['P75 Dmg',1],['Median ×Mult',1],['Scaling Share %',1]], sl.points.slice(0,20).map(p => [\`<b>Set \${p.setIndex}</b>\`, p.fights, fmt(p.p25Damage,1), {h:\`<b>\${fmt(p.medianDamage,1)}</b>\`,c:'#f5b800'}, fmt(p.p75Damage,1), {h:p.medianMult.toFixed(2)+'×',c:'#38bdf8'}, pct(p.medianScalingSharePct)]));
  };
  $('sc-slice-sel').onchange = $('sc-log-toggle').onchange = renderScaling;
  renderScaling();
})();

// 4. ENEMY HP & TIME SLOTTED VS PLAYER DAMAGE
(() => {
  const buildDpmSvg = (rows, title) => {
    const timed = rows.filter(r => r.requiredDpmMedian > 0);
    if (!timed.length) return '<div class="sub">No timed encounters.</div>';
    const w=640, h=230, padL=56, padB=42, padT=24, padR=20, maxV = Math.max(...timed.flatMap(r => [r.requiredDpmMedian||0, r.actualDpmMedian||0]), 100);
    const step = (w-padL-padR) / timed.length, barW = Math.max(8, Math.min(28, step / 2.4)), y = v => h - padB - (v / maxV) * (h - padT - padB);
    return \`<svg viewBox="0 0 \${w} \${h}"><text x="\${padL}" y="14" fill="#9aa4b8" font-size="11" font-weight="700">\${esc(title)} (Req DPM gray vs Actual DPM gold)</text>\` +
      timed.map((r, i) => {
        const x0 = padL + i * step + step * 0.15, ry = y(r.requiredDpmMedian||0), ay = y(r.actualDpmMedian||0);
        const lbl = r.key.replace(/^act/,'A').replace(/-skirmish-/,' Sk ').replace(/-elite-/,' El ').replace(/-boss-/,' Bs ');
        return \`<rect x="\${x0.toFixed(1)}" y="\${ry.toFixed(1)}" width="\${barW.toFixed(1)}" height="\${(h-padB-ry).toFixed(1)}" fill="#475569" rx="2"><title>\${esc(r.key+' Req DPM: '+fmt(r.requiredDpmMedian))}</title></rect><rect x="\${(x0+barW+2).toFixed(1)}" y="\${ay.toFixed(1)}" width="\${barW.toFixed(1)}" height="\${(h-padB-ay).toFixed(1)}" fill="#f5b800" rx="2"><title>\${esc(r.key+' Actual DPM: '+fmt(r.actualDpmMedian))}</title></rect><text x="\${(x0+barW).toFixed(1)}" y="\${h-24}" fill="#9aa4b8" font-size="9" text-anchor="middle">\${esc(lbl)}</text>\`;
      }).join('') + '</svg>';
  };
  const dpmCols = r => [r.durationSecMedian.toFixed(1)+'s', pct(r.timeUsedPctMedian,0), fmt(r.requiredDpmMedian), fmt(r.actualDpmMedian), \`<b>\${rat(r.dpmRatioMedian)}</b>\`];
  $('panel-hptime').innerHTML = \`
    <div class="grid-2"><div class="card"><h2>Adventure Required vs Actual DPM</h2>\${buildDpmSvg(R.hpTimeAdventure,'Adventure Timed Levels')}</div><div class="card"><h2>Starfall Summit Required vs Actual DPM</h2>\${buildDpmSvg(R.hpTimeSpire,'Summit Act × Node Tiers')}</div></div>
    <div class="card"><h2>Adventure World Summary (Enemy HP &amp; Budget vs Player Damage)</h2>\${tbl(['World',['Fights',1],['KO %',1],['1★ TO %',1],['Foe HP',1],['Dur',1],['Time Used',1],['Req DPM',1],['Player DPM',1],['DPM / Req',1],['Dmg / HP',1],['Dmg / Set',1],'Verdict'], R.hpTimeAdventureByWorld.map(r => [\`<b>\${esc(r.label)}</b>\`, r.fights, pct(r.koPct,0), pct(r.timeoutPct,0), fmt(r.foeMaxHpMedian), ...dpmCols(r), rat(r.dmgToHpRatioMedian), fmt(r.dmgPerSetMedian,1), verdictSpan(r)]))}</div>
    <div class="card"><h2>Adventure Level-by-Level Pacing &amp; Budgets</h2>\${tbl(['Level',['Fights',1],['KO %',1],['1★ TO %',1],['Foe HP',1],'Budget',['Dur',1],['Time %',1],['Req DPM',1],['Player DPM',1],['DPM / Req',1],['Sets Needed',1],'Verdict'], R.hpTimeAdventure.map(r => [\`<b>\${esc(r.label)}</b>\`, r.fights, pct(r.koPct,0), pct(r.timeoutPct,0), fmt(r.foeMaxHpMedian), r.timeSlottedSec?r.timeSlottedSec+'s':r.movesSlotted?r.movesSlotted+'mv':'—', ...dpmCols(r), fmt(r.setsNeededMedian,1), verdictSpan(r)]))}</div>
    <div class="card"><h2>Starfall Summit Tiers (Enemy HP &amp; Slotted Clock vs Player Damage)</h2>\${tbl(['Tier',['Fights',1],['KO %',1],['Foe HP',1],['Slotted',1],['Dur',1],['Time %',1],['Req DPM',1],['Player DPM',1],['DPM / Req',1],['Player Dmg',1],['Dmg / HP',1],['Dmg / Set',1],'Verdict'], R.hpTimeSpire.map(r => [\`<b>\${esc(r.label)}</b>\`, r.fights, pct(r.koPct,0), fmt(r.foeMaxHpMedian), r.timeSlottedSec?r.timeSlottedSec+'s':'—', ...dpmCols(r), fmt(r.playerDmgMedian), rat(r.dmgToHpRatioMedian), fmt(r.dmgPerSetMedian,1), verdictSpan(r)]))}</div>
    \${R.coopDuos.length ? \`<div class="card"><h2>2P Co-Op Duo Split &amp; Carry Skew</h2>\${tbl(['Floor','Foe',['1.75× HP',1],['Clock',1],['Combined Dmg',1],['Dmg / HP',1],['Carry Skew',1],'Lead Player','Partner'], R.coopDuos.map(d => [\`A\${d.spireAct}-F\${d.spireFloor} \${esc(d.spireNodeKind)}\`, \`<b>\${esc(d.foe)}</b>\`, fmt(d.foeMaxHp), d.timeSlottedSec+'s', fmt(d.combinedDamage), rat(d.combinedDmgToHpRatio), \`<b>\${d.carrySkewRatio.toFixed(2)}×</b>\`, ...d.players.map(p => esc(\`\${p.playerCode} · \${p.fighter}: \${fmt(p.damage)} (\${p.sharePct.toFixed(0)}%)\`))]))}</div>\` : ''}\`;
})();

// 5. ACROSS-THE-BOARD META
(() => {
  const el = $('panel-meta');
  if (!M) { el.innerHTML = '<div class="card">Simulation artifacts not found.</div>'; return; }
  const evoTbl = list => tbl([['#',1],'Evolution',['Power',1]], list.map(e => [e.rank, \`\${esc(e.name)} <span class="sub">(\${esc(e.id)})</span>\`, \`<b>\${e.powerMult.toFixed(2)}×</b>\`]));
  el.innerHTML = \`
    <div class="card"><h2>Fighter Parity (Sim + Gauntlet + Live PostHog)</h2>\${tbl(['Fighter',['Adv Comp',1],['Human Gauntlet',1],['Summit Gauntlet',1],['Live Adv Fights (KO %)',1],['Live Summit Fights',1]], M.advFighters.map(f => [\`<b>\${esc(f.name)}</b>\`, \`\${f.powerMult.toFixed(2)}× (#\${f.rank})\`, f.humanMult?f.humanMult.toFixed(2)+'×':'—', f.spireMult?f.spireMult.toFixed(2)+'×':'—', \`\${f.liveAdvFights} (\${f.liveAdvKo!==null?f.liveAdvKo+'%':'—'})\`, f.liveSpireFights]))}</div>
    <div class="card"><h2>Weapons Meta (64 Armory Weapons · 1.00× Weakest-Anchored)</h2><div class="controls"><input type="search" id="meta-weapon-search" placeholder="Filter weapon..." /></div><div id="meta-weapon-table"></div></div>
    <div class="grid-2"><div class="card"><h2>Top 20 Evolutions (Composite)</h2>\${evoTbl(M.advEvolutionsTop)}</div><div class="card"><h2>Bottom 15 Evolutions (Composite)</h2>\${evoTbl(M.advEvolutionsBottom)}</div></div>\`;
  const renderWeapons = q => {
    const lq = (q || '').trim().toLowerCase();
    $('meta-weapon-table').innerHTML = tbl([['#',1],'Weapon',['Adv Comp',1],['Human Gauntlet',1],['Summit',1],['Live Fights (KO %)',1]],
      M.advWeapons.filter(w => !lq || w.name.toLowerCase().includes(lq) || w.id.toLowerCase().includes(lq)).map(w => [
        w.rank, \`<b>\${esc(w.name)}</b> <span class="sub">(\${esc(w.id)})</span>\`, w.powerMult.toFixed(2)+'×',
        w.humanMult ? \`\${w.humanMult.toFixed(2)}× (#\${w.humanRank})\` : '—',
        (M.spireWeapons.find(s => s.id === w.id)?.powerMult.toFixed(2) || '—') + '×', w.liveFights + (w.liveKo !== null ? \` (\${w.liveKo}%)\` : ''),
      ]));
  };
  $('meta-weapon-search').oninput = e => renderWeapons(e.target.value);
  renderWeapons('');
})();

// 6. GAME INSPECTOR
(() => {
  $('panel-games').innerHTML = \`<div class="card"><h2>Game-by-Game Inspector (Click a row to expand Point Attribution)</h2><div class="controls"><select id="g-mode"><option value="all">All Modes</option><option value="adventure">Adventure</option><option value="spire">Starfall Summit</option></select><select id="g-outcome"><option value="all">All Outcomes</option><option value="won">Won (KO)</option><option value="survived">Survived (1★ TO)</option><option value="lost">Lost</option><option value="left">Abandoned</option></select><input type="search" id="g-q" placeholder="Filter foe, level, fighter, era, player..." /></div><div id="g-table-wrap"></div></div>\`;
  let openId = null;
  const render = () => {
    const mode = $('g-mode').value, outcome = $('g-outcome').value, q = $('g-q').value.trim().toLowerCase();
    const list = R.fights.filter(f => (mode==='all'||f.mode===mode) && (outcome==='all'||f.outcome===outcome) && (!q || [f.levelId,f.foe,f.fighter,f.eraId,f.playerCode,f.weapons.join(' ')].join(' ').toLowerCase().includes(q)));
    $('g-table-wrap').innerHTML = '<table><thead><tr><th>Date</th><th>Era</th><th>Mode</th><th>Level</th><th>Foe</th><th>Fighter</th><th>Player</th><th>Outcome</th><th class="num">Dmg / HP</th><th class="num">Dur</th><th class="num">DPM (Ratio)</th><th>Replay</th></tr></thead><tbody>' + list.map(f => {
      const a = f.attribution, c = a.inBattleCurve;
      const detail = openId === f.fightId ? \`<tr><td colspan="12"><div class="drawer"><b>Loadout:</b> \${esc(f.weapons.join(', ')||'None')} · <b>Evos Forged:</b> \${esc(f.evolutionsForged.join(', ')||'None')}<br/><b>Budget:</b> Foe HP \${fmt(f.foeMaxHp)} (\${fmt(f.foeHpLeft)} left) · Slotted \${f.timeSlottedSec?f.timeSlottedSec+'s':f.movesSlotted?f.movesSlotted+' moves':'Untimed'} · Used \${f.durationSec.toFixed(1)}s (\${pct(f.timeUsedPct!==null?f.timeUsedPct*100:null)}) · DPM \${fmt(f.dpm)} / Req \${fmt(f.requiredDpm)} (\${rat(f.dpmRatio)})<br/><b>4-Pillar Attribution (\${esc(a.fidelity)} · diff \${pct(a.replayDiffPct!==null?a.replayDiffPct*100:null)}):</b> \${a.replayedDamage>0 ? DATA.fourPillarOrder.map(k=>esc(DATA.fourPillarLabels[k])+': '+fmt(a.fourPillarDamage?.[k]||0,1)).join(' · ') + (c?.setCount>0?\`<br/><b>In-Battle Curve:</b> \${c.setCount} Sets · Set 1: \${fmt(c.firstSetDamage,1)} &rarr; Peak: \${fmt(c.peakSetDamage,1)} (\${rat(c.peakToFirstRatio)}) · Q4/Q1: \${rat(c.q4ToQ1Ratio)} · Peak &times;Mult: \${c.peakMult.toFixed(2)}&times;\`:'') : \`Telemetry only (Set Hit \${fmt(f.setHitDamage)} / Triggered \${fmt(f.triggeredDamage)})\`}</div></td></tr>\` : '';
      return \`<tr class="clickable" data-fid="\${esc(f.fightId)}"><td>\${esc(f.timestampIso.slice(0,10))}</td><td>\${esc(f.eraId)}</td><td>\${esc(f.mode)}\${f.isCoop?' 2P':''}</td><td><b>\${esc(f.levelId)}</b></td><td>\${esc(f.foe)}</td><td>\${esc(f.fighter)}</td><td>\${esc(f.playerCode)}</td><td><b>\${esc(f.outcome)}</b></td><td class="num">\${fmt(f.damage)} / \${fmt(f.foeMaxHp)}</td><td class="num">\${f.durationSec.toFixed(1)}s</td><td class="num">\${fmt(f.dpm)} (\${rat(f.dpmRatio)})</td><td>\${esc(a.fidelity)}</td></tr>\` + detail;
    }).join('') + '</tbody></table>';
    document.querySelectorAll('#g-table-wrap tr[data-fid]').forEach(tr => { tr.onclick = () => { const id = tr.getAttribute('data-fid'); openId = openId === id ? null : id; render(); }; });
  };
  $('g-mode').onchange = $('g-outcome').onchange = $('g-q').oninput = render;
  render();
})();
</script>
</body>
</html>`;
};

async function main() {
  loadLocalEnv(ROOT_DIR);
  const opts = parseCli(process.argv.slice(2));
  let rawEvents: Record<string, unknown>[];
  if (opts.inputPath) {
    rawEvents = parsePostHogFile(opts.inputPath);
    console.log(`[balance:posthog] Loaded ${rawEvents.length} events from ${opts.inputPath}`);
  } else {
    const minVersion = resolveEraMinVersion(opts.era, opts.mode);
    console.log(`[balance:posthog] Fetching PostHog fight_ended + fight_rated (era=${opts.era}, minVer=${minVersion}, mode=${opts.mode}, replay=${opts.replay})...`);
    rawEvents = await fetchBalanceEventsFromPostHog({ minVersion, includeDev: opts.includeDev, mode: opts.mode, includeRecording: opts.replay, includeSave: opts.replay, maxRows: 10_000 });
    console.log(`[balance:posthog] Fetched ${rawEvents.length} events.`);
  }
  const report = buildPostHogBalanceBreakdown(rawEvents, { eraScope: opts.era, includeDev: opts.includeDev, replayFights: opts.replay });
  const meta = buildMetaSuite(rawEvents, opts.includeDev);
  if (opts.write) {
    fs.mkdirSync(path.dirname(opts.outHtml), { recursive: true });
    fs.mkdirSync(path.dirname(opts.outMd), { recursive: true });
    fs.writeFileSync(opts.outHtml, renderHtml(report, meta), 'utf8');
    fs.writeFileSync(opts.outMd, renderMarkdown(report, meta), 'utf8');
    console.log(`[balance:posthog] Wrote ${path.relative(ROOT_DIR, opts.outHtml)} & ${path.relative(ROOT_DIR, opts.outMd)}`);
  }
  console.log('\n=== SUMMARY ===');
  buildDiagnostics(report, meta).forEach(line => console.log(`- ${line}`));
}

main().catch(err => { console.error(err instanceof Error ? err.stack ?? err.message : String(err)); process.exit(1); });
