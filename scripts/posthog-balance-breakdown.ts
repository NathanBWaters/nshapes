#!/usr/bin/env npx tsx
/**
 * NShapes PostHog Game Breakdown, Point Attribution & HP/Time vs. Damage Tool.
 *
 * Fetches live PostHog `fight_ended` + `fight_rated` telemetry (or reads a local
 * JSON export via `--input`), deterministically replays recorded fights through the
 * combat engine to decompose every point of damage, compares Enemy HP & Time Slotted
 * against actual Player Damage/DPM, blends across-the-board Sim + Gauntlet + Live
 * meta rankings, and emits:
 *   - `docs/posthog-balance-report.html` (zero-CDN 5-tab interactive explorer)
 *   - `docs/posthog-balance-report.md` (executive Markdown breakdown)
 *
 * Usage:
 *   npm run balance:posthog
 *   npm run balance:posthog -- --era current
 *   npm run balance:posthog -- --mode spire --no-replay
 *   npm run balance:posthog -- --input docs/posthog-live-sample.json
 */
import * as fs from 'fs';
import * as path from 'path';
import type { FullBalanceAtlasData } from '../src/adventure/balance/analytics';
import type { GauntletReport } from '../src/adventure/balance/gauntlet';
import {
  computePowerRankings,
  type PowerRankReport,
} from '../src/adventure/balance/powerRank';
import type { Snapshot } from '../src/adventure/balance/report';
import {
  CURRENT_BALANCE_ERA,
  getEraById,
  getMinValidVersion,
} from '../src/analytics/balanceEras';
import {
  ATTRIBUTION_CATEGORY_LABELS,
  ATTRIBUTION_CATEGORY_ORDER,
  ATTRIBUTION_PILLAR_LABELS,
  ATTRIBUTION_PILLAR_ORDER,
  CORE_MATCH_SUB_LABELS,
  CORE_MATCH_SUB_ORDER,
  FOUR_PILLAR_BUILD_ORDER,
  FOUR_PILLAR_LABELS,
  FOUR_PILLAR_ORDER,
  FOUR_PILLAR_TARGETS_PCT,
  SCALING_ORIGIN_LABELS,
  SCALING_ORIGIN_ORDER,
  buildPostHogBalanceBreakdown,
  type HpTimeBudgetGroupRow,
  type PostHogBreakdownReport,
} from '../src/analytics/posthogBreakdown';
import { analyzePostHogForBalance } from '../src/analytics/posthogRules';
import { formatBigNumber } from '../src/utils/bigNumber';
import { loadLocalEnv } from './lib/loadEnv';
import { fetchBalanceEventsFromPostHog } from './lib/posthogFetch';

const ROOT_DIR = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');
const SNAPSHOT_PATH = path.join(DOCS_DIR, 'balance-snapshot.json');
const ANALYTICS_PATH = path.join(DOCS_DIR, 'balance-analytics.json');
const GAUNTLET_PATH = path.join(DOCS_DIR, 'balance-gauntlet.json');
const DEFAULT_HTML_PATH = path.join(DOCS_DIR, 'posthog-balance-report.html');
const DEFAULT_MD_PATH = path.join(DOCS_DIR, 'posthog-balance-report.md');

interface CliOptions {
  era: string;
  mode: 'all' | 'adventure' | 'spire';
  includeDev: boolean;
  replay: boolean;
  inputPath?: string;
  outHtml: string;
  outMd: string;
  write: boolean;
}

const parseCli = (argv: readonly string[]): CliOptions => {
  const opts: CliOptions = {
    era: 'all',
    mode: 'all',
    includeDev: false,
    replay: true,
    outHtml: DEFAULT_HTML_PATH,
    outMd: DEFAULT_MD_PATH,
    write: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--era' && argv[i + 1]) opts.era = argv[++i];
    else if (a === '--mode' && argv[i + 1]) {
      const m = argv[++i];
      if (m === 'all' || m === 'adventure' || m === 'spire') opts.mode = m;
    } else if (a === '--include-dev') opts.includeDev = true;
    else if (a === '--no-replay') opts.replay = false;
    else if (a === '--no-write') opts.write = false;
    else if (a === '--write') opts.write = true;
    else if (a === '--input' && argv[i + 1]) opts.inputPath = path.resolve(argv[++i]);
    else if (a === '--out-html' && argv[i + 1]) opts.outHtml = path.resolve(argv[++i]);
    else if (a === '--out-md' && argv[i + 1]) opts.outMd = path.resolve(argv[++i]);
  }
  return opts;
};

const loadInputEvents = (filePath: string): Record<string, unknown>[] => {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return [];
  const parsed = JSON.parse(raw) as unknown;
  if (Array.isArray(parsed)) return parsed as Record<string, unknown>[];
  if (parsed && typeof parsed === 'object') {
    const o = parsed as Record<string, unknown>;
    if (Array.isArray(o.events)) return o.events as Record<string, unknown>[];
    if (Array.isArray(o.results)) return o.results as Record<string, unknown>[];
    if (Array.isArray(o.rows)) return o.rows as Record<string, unknown>[];
  }
  return [];
};

const fmtNum = (n: number | null | undefined, digits = 0): string =>
  n === null || n === undefined || !Number.isFinite(n)
    ? '—'
    : n.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });

const fmtPct = (n: number | null | undefined, digits = 1): string =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : `${n.toFixed(digits)}%`;

const fmtRatio = (n: number | null | undefined): string =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : `${n.toFixed(2)}×`;

const verdictBadgeText = (row: HpTimeBudgetGroupRow): string =>
  row.verdict === 'LOW_SAMPLE' ? `LOW_SAMPLE (${row.rawVerdictHint})` : row.verdict;

interface MetaSuite {
  advComposite: PowerRankReport;
  advHuman: PowerRankReport;
  spireComposite: PowerRankReport;
  spireGauntlet: PowerRankReport;
}

const buildMetaSuite = (rawEvents: Record<string, unknown>[], includeDev: boolean): MetaSuite | null => {
  if (!fs.existsSync(SNAPSHOT_PATH) || !fs.existsSync(ANALYTICS_PATH)) return null;
  const snapshot: Snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  const analytics: FullBalanceAtlasData = JSON.parse(fs.readFileSync(ANALYTICS_PATH, 'utf8'));
  const gauntlet: GauntletReport | null = fs.existsSync(GAUNTLET_PATH)
    ? (JSON.parse(fs.readFileSync(GAUNTLET_PATH, 'utf8')) as GauntletReport)
    : null;

  const advLive = analyzePostHogForBalance(rawEvents, {
    mode: 'adventure',
    eraId: 'all',
    includeDev,
    soloTester: true,
  });
  const spireLive = analyzePostHogForBalance(rawEvents, {
    mode: 'spire',
    eraId: 'all',
    includeDev,
    soloTester: true,
  });

  const advComposite = computePowerRankings({
    snapshot,
    analytics,
    posthog: advLive,
    gauntlet,
    mode: 'adventure',
    soloTester: true,
  });
  const advHuman = computePowerRankings({
    snapshot,
    analytics,
    posthog: advLive,
    gauntlet,
    mode: 'adventure',
    soloTester: true,
    lenses: { weapons: 'gauntletHuman', evolutions: 'gauntletHuman', fighters: 'gauntletHuman' },
  });
  const spireComposite = computePowerRankings({
    snapshot,
    analytics,
    posthog: spireLive,
    gauntlet,
    mode: 'spire',
    soloTester: true,
  });
  const spireGauntlet = computePowerRankings({
    snapshot,
    analytics,
    posthog: spireLive,
    gauntlet,
    mode: 'spire',
    soloTester: true,
    lenses: { weapons: 'gauntletSpire', evolutions: 'gauntletSpire', fighters: 'gauntletSpire' },
  });

  return { advComposite, advHuman, spireComposite, spireGauntlet };
};

const buildDiagnostics = (report: PostHogBreakdownReport, meta: MetaSuite | null): string[] => {
  const notes: string[] = [];
  const advAuditCur = report.auditAdventureCurrent;
  const spAuditCur = report.auditSpireCurrent;
  notes.push(
    `Balance Era Currency: Current era is ${report.currentEraId} (v${CURRENT_BALANCE_ERA.minVersion}+). ` +
      `Current-era clean sample has ${advAuditCur.kept} Adventure fights (v${advAuditCur.activeMinVersion}+) and ` +
      `${spAuditCur.kept} Starfall Summit fights (v${spAuditCur.activeMinVersion}+); all-era prod clean has ` +
      `${report.auditAdventureAllEras.kept} Adventure + ${report.auditSpireAllEras.kept} Summit fights.`
  );

  const advSummary = report.modeSummaries.find(m => m.mode === 'adventure');
  const spSoloSummary = report.modeSummaries.find(m => m.mode === 'spire' && m.partyMode === 'solo');
  const spCoopSummary = report.modeSummaries.find(m => m.mode === 'spire' && m.partyMode === 'coop');

  if (advSummary) {
    notes.push(
      `Adventure Campaign (${advSummary.totalFights} fights): ${fmtPct(advSummary.koPct)} KO rate, ` +
        `${fmtPct(advSummary.timeoutPct)} 1-star timeout rate, ${fmtPct(advSummary.abandonPct)} abandon rate, ` +
        `median DPM ${fmtNum(advSummary.medianDpm)} (${fmtRatio(advSummary.medianDpmRatio)} of required DPM).`
    );
  }
  if (spSoloSummary) {
    notes.push(
      `Starfall Summit 1P Solo (${spSoloSummary.totalFights} fights): ${fmtPct(spSoloSummary.koPct)} KO rate, ` +
        `median DPM ${fmtNum(spSoloSummary.medianDpm)} (${fmtRatio(spSoloSummary.medianDpmRatio)} of required DPM), ` +
        `median ${fmtPct(spSoloSummary.medianTimeUsedPct)} of slotted timer used.`
    );
  }
  if (spCoopSummary) {
    const highSkew = report.coopDuos.filter(d => d.carrySkewRatio >= 2).length;
    notes.push(
      `Starfall Summit 2P Co-Op Duo (${report.coopDuos.length} paired encounters / ${spCoopSummary.totalFights} player rows): ` +
        `${fmtPct(spCoopSummary.koPct)} KO rate (0 losses). ${highSkew}/${report.coopDuos.length} encounters show >=2.0× player carry skew.`
    );
  }

  const walls = report.hpTimeAdventure.filter(
    r => r.rawVerdictHint === 'TIMEOUT_WALL' || r.rawVerdictHint === 'LETHAL_WALL'
  );
  if (walls.length > 0) {
    notes.push(
      `Adventure Pacing Friction Levels (${walls.length}): ${walls
        .map(w => `${w.key} (${w.rawVerdictHint}, KO ${fmtPct(w.koPct, 0)}, DPM ${fmtRatio(w.dpmRatioMedian)})`)
        .join('; ')}.`
    );
  }

  const crushedSpire = report.hpTimeSpire.filter(r => r.rawVerdictHint === 'CRUSHED');
  if (crushedSpire.length > 0) {
    notes.push(
      `Starfall Summit Over-Crushed Tiers (${crushedSpire.length}): ${crushedSpire
        .map(s => `${s.label} (${fmtRatio(s.dpmRatioMedian)} req DPM, ${fmtPct(s.timeUsedPctMedian, 0)} clock)`)
        .join('; ')}.`
    );
  }

  if (report.replayAttribution.overall.totalReplayedDamage > 0) {
    const fp = report.replayAttribution.overall.fourPillarBuildSharesPct;
    notes.push(
      `4-Pillar Build Power (target 10/20/20/50%): Passives ${fmtPct(fp.passives)}, ` +
        `Base Weapons ${fmtPct(fp.base_weapons)}, Base Evolutions ${fmtPct(fp.base_evolutions)}, ` +
        `Long-Term Scaling ${fmtPct(fp.long_term_scaling)}.`
    );
  }
  if (report.inBattleScaling.overall.fights > 0) {
    const sc = report.inBattleScaling.overall;
    notes.push(
      `In-Battle Scaling Curve (${sc.fights} replayed fights): median Q4/Q1 ${fmtRatio(sc.medianQ4ToQ1)}, ` +
        `Peak/Set1 ${fmtRatio(sc.medianPeakToFirst)}, Mult ${sc.medianStartMult.toFixed(2)}× -> ${sc.medianPeakMult.toFixed(2)}×` +
        `${sc.medianPerSetGrowth !== null ? ` (${sc.medianPerSetGrowth.toFixed(2)}×/Set)` : ''}.`
    );
  }

  if (meta) {
    for (const a of meta.advComposite.alerts.slice(0, 6)) {
      notes.push(`[Adventure ${a.kind}] ${a.itemName ?? a.category}: ${a.detail}`);
    }
    for (const a of meta.spireComposite.alerts.slice(0, 4)) {
      if (a.kind !== 'STALE_DATA') {
        notes.push(`[Summit ${a.kind}] ${a.itemName ?? a.category}: ${a.detail}`);
      }
    }
  }
  return notes;
};

const renderMarkdown = (report: PostHogBreakdownReport, meta: MetaSuite | null): string => {
  const lines: string[] = [];
  lines.push(`# NShapes PostHog Game Breakdown, Point Attribution & HP/Time Balance Report`);
  lines.push('');
  lines.push(
    `Generated: \`${report.generatedAt}\` · Current Era: **${report.currentEraId}** (\`>= v${CURRENT_BALANCE_ERA.minVersion}\`) · Scope: \`era=${report.eraScope}\`, \`includeDev=${report.includeDev}\``
  );
  lines.push('');

  lines.push(`## 1. Executive Balance Health & PostHog Audit Ledgers`);
  lines.push('');
  for (const note of buildDiagnostics(report, meta)) {
    lines.push(`- ${note}`);
  }
  lines.push('');
  lines.push(
    `- **PostHog Inventory:** ${report.inventory.rawEvents} raw events -> ${report.inventory.dedupedFights} unique fights ` +
      `(${report.inventory.prodFights} prod, ${report.inventory.devFights} dev, ${report.inventory.excludedBugOrEmpty} bug/empty excluded, ${report.inventory.ratedFolds} \`fight_rated\` folds, ` +
      `${report.inventory.uniquePlayers} distinct prod player codes).`
  );
  lines.push(
    `- **Replay Fidelity:** ${report.inventory.replayedTotal} replayed (` +
      `${report.inventory.fidelityCounts.exact} exact <=5%, ${report.inventory.fidelityCounts.close} close <=20%, ` +
      `${report.inventory.fidelityCounts.drifted} drifted >20%, ${report.inventory.fidelityCounts.telemetry_only} telemetry-only).`
  );
  lines.push('');
  lines.push(`### Audit Ledgers (\`posthogRules.ts\`)`);
  lines.push('');
  lines.push(`| Scope | Raw | Kept | Drop Version | Drop Env | Drop Mode | Drop Practice | Drop Bug | Drop Short | Drop Coached | Active Floor |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|`);
  const auditRows: [string, typeof report.auditAdventureCurrent][] = [
    [`Adventure (${report.currentEraId})`, report.auditAdventureCurrent],
    [`Adventure (All Eras)`, report.auditAdventureAllEras],
    [`Summit (${report.currentEraId})`, report.auditSpireCurrent],
    [`Summit (All Eras)`, report.auditSpireAllEras],
  ];
  for (const [label, a] of auditRows) {
    lines.push(
      `| ${label} | ${a.totalRaw} | **${a.kept}** | ${a.droppedByVersion} | ${a.droppedByEnv} | ${a.droppedByMode} | ${a.droppedByPractice} | ${a.droppedByBug} | ${a.droppedByShort} | ${a.droppedByCoached} | v${a.activeMinVersion}+ |`
    );
  }
  lines.push('');

  lines.push(`## 2. Game Breakdown by Mode & Balance Era`);
  lines.push('');
  lines.push(`| Mode | Fights | Decided | KO % | 1★ Timeout % | Clear % | Abandon % | Players | Med Dur | Med Foe HP | Med DPM | DPM / Req | Med Time Used | Fun % |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
  for (const m of report.modeSummaries) {
    lines.push(
      `| ${m.label} | ${m.totalFights} | ${m.decidedFights} | ${fmtPct(m.koPct)} | ${fmtPct(m.timeoutPct)} | ${fmtPct(m.clearPct)} | ${fmtPct(m.abandonPct)} | ${m.uniquePlayers} | ${m.medianDurationSec.toFixed(1)}s | ${fmtNum(m.medianFoeHp)} | ${fmtNum(m.medianDpm)} | ${fmtRatio(m.medianDpmRatio)} | ${fmtPct(m.medianTimeUsedPct)} | ${fmtPct(m.funPct)} (${m.funRated}) |`
    );
  }
  lines.push('');

  lines.push(`### By Balance Era`);
  lines.push('');
  lines.push(`| Era | Versions | Modes | Fights | Won (KO) | Survived (1★) | Lost | Left | KO % | Med DPM | Window |`);
  lines.push(`|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|`);
  for (const e of report.eraSummaries) {
    lines.push(
      `| ${e.eraId} | ${e.versions.join(', ')} | ${e.modes.join(', ')} | ${e.totalFights} | ${e.wins} | ${e.survived} | ${e.losses} | ${e.abandoned} | ${fmtPct(e.koPct)} | ${fmtNum(e.medianDpm)} | ${e.earliestIso.slice(0, 10)} .. ${e.latestIso.slice(0, 10)} |`
    );
  }
  lines.push('');

  lines.push(`## 3. Honest 4-Pillar Point Attribution (Passives / Base Weapons / Base Evolutions / Long-Term Scaling)`);
  lines.push('');
  lines.push(
    `> Target build budget: **~10% Passives · ~20% Base Weapons · ~20% Base Evolutions · ~50% Long-Term Scaling**. ` +
      `Every damage point consumes board-state provenance (\`cardPowerItems\`, \`slotBonusItems\`, \`collateralItems\`, \`scalingTier\`, \`causedByEvoId\`) so Turn-1 baseline stays separate from compounded fight-long & cross-floor scaling.`
  );
  lines.push('');

  const overall = report.replayAttribution.overall;
  const overallFights = overall.exactOrCloseFights > 0 ? overall.exactOrCloseFights : overall.fights;
  const cohortLabel = overall.exactOrCloseFights > 0 ? 'Exact + Close Cohort' : 'All Replayed Fights';
  const pillarSlices = [
    overall,
    ...report.replayAttribution.byMode,
    ...report.replayAttribution.byWorldOrAct,
    ...report.replayAttribution.byFighter,
  ];

  lines.push(`### A. 4-Pillar Build Budget vs. 10 / 20 / 20 / 50% Targets (${cohortLabel}: ${overallFights} fights, ${fmtNum(overall.totalReplayedDamage)} replayed dmg)`);
  lines.push('');
  lines.push(
    `| Slice | Fights | Replayed Dmg | Passives (% Build, tgt 10%) | Base Weapons (% Build, tgt 20%) | Base Evos (% Build, tgt 20%) | Long-Term Scaling (% Build, tgt 50%) | Scaling (% Tot) | Core Match (% Tot) |`
  );
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|`);
  for (const sl of pillarSlices) {
    if (sl.totalReplayedDamage <= 0) continue;
    const fightCount = sl.exactOrCloseFights > 0 ? sl.exactOrCloseFights : sl.fights;
    lines.push(
      `| ${sl.label} | ${fightCount} | ${fmtNum(sl.totalReplayedDamage)} | **${fmtPct(sl.fourPillarBuildSharesPct.passives)}** | **${fmtPct(sl.fourPillarBuildSharesPct.base_weapons)}** | **${fmtPct(sl.fourPillarBuildSharesPct.base_evolutions)}** | **${fmtPct(sl.fourPillarBuildSharesPct.long_term_scaling)}** | ${fmtPct(sl.fourPillarTotalSharesPct.long_term_scaling)} | ${fmtPct(sl.fourPillarTotalSharesPct.core_match)} |`
    );
  }
  lines.push('');

  lines.push(`### B. Long-Term Scaling Origin Breakdown (Which System Drove Scaling?)`);
  lines.push('');
  lines.push(`| Scaling Origin | Replayed Dmg | Share of Scaling Pillar |`);
  lines.push(`|---|---:|---:|`);
  for (const so of SCALING_ORIGIN_ORDER) {
    const val = overall.scalingOriginTotals[so];
    const pctVal = overall.scalingOriginSharesPct[so];
    if (val <= 0 && pctVal <= 0) continue;
    lines.push(`| ${SCALING_ORIGIN_LABELS[so]} | ${fmtNum(val, 1)} | **${fmtPct(pctVal)}** |`);
  }
  lines.push('');

  lines.push(`### C. Legacy Unified 3-Pillar Owner Totals (Base + Scaling Combined)`);
  lines.push('');
  lines.push(
    `| Slice | Fights | Replayed Dmg | Passives (% Build) | Weapons (% Build) | Evos (% Build) | Passives (% Tot) | Weapons (% Tot) | Evos (% Tot) | Core Match (% Tot) |`
  );
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
  for (const sl of pillarSlices) {
    if (sl.totalReplayedDamage <= 0) continue;
    const fightCount = sl.exactOrCloseFights > 0 ? sl.exactOrCloseFights : sl.fights;
    lines.push(
      `| ${sl.label} | ${fightCount} | ${fmtNum(sl.totalReplayedDamage)} | **${fmtPct(sl.buildPillarSharesPct.passives)}** | **${fmtPct(sl.buildPillarSharesPct.weapons)}** | **${fmtPct(sl.buildPillarSharesPct.evolutions)}** | ${fmtPct(sl.pillarSharesPct.passives)} | ${fmtPct(sl.pillarSharesPct.weapons)} | ${fmtPct(sl.pillarSharesPct.evolutions)} | ${fmtPct(sl.pillarSharesPct.core_match)} |`
    );
  }
  lines.push('');

  lines.push(`### D. Core Match & Encounter Baseline Breakdown`);
  lines.push('');
  lines.push(`| Baseline Bucket | Replayed Dmg | Share of Total Dmg |`);
  lines.push(`|---|---:|---:|`);
  for (const sub of CORE_MATCH_SUB_ORDER) {
    const val = overall.coreMatchTotals[sub];
    const pct = overall.coreMatchSharesPct[sub];
    if (val <= 0 && pct <= 0) continue;
    lines.push(`| ${CORE_MATCH_SUB_LABELS[sub]} | ${fmtNum(val, 1)} | ${fmtPct(pct)} |`);
  }
  lines.push('');

  const renderTopPillar = (title: string, items: typeof report.replayAttribution.topWeapons, limit: number) => {
    lines.push(`#### ${title}`);
    lines.push('');
    lines.push(`| Rank | Source | Fights | Unified Dmg | Share of Replayed Dmg | Avg Dmg / Fight |`);
    lines.push(`|---:|---|---:|---:|---:|---:|`);
    items.slice(0, limit).forEach((s, idx) => {
      lines.push(
        `| ${idx + 1} | ${s.name} | ${s.fightsAttributed} | ${fmtNum(s.totalDamage, 1)} | ${fmtPct(s.shareOfReplayedDmgPct)} | ${fmtNum(s.avgDamagePerFight, 1)} |`
      );
    });
    lines.push('');
  };

  lines.push(`### C. Top Unified Contributors by Pillar (Flat + Multiplier + Post-Match Combined)`);
  lines.push('');
  renderTopPillar('Passives & Skill Tree', report.replayAttribution.topPassives, 15);
  renderTopPillar('Weapons', report.replayAttribution.topWeapons, 15);
  renderTopPillar('Evolutions', report.replayAttribution.topEvolutions, 15);

  lines.push(`### D. 100%-Coverage Telemetry Attribution (Set Hit vs. Triggered Cascades)`);
  lines.push('');
  lines.push(`| Group | Fights | Total Dmg | Set Hit % | Triggered % | Avg Big Hit % | Avg Peak Base | Avg Synergy | Avg Evos | Avg Dmg / Set |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
  for (const g of report.telemetryAttribution) {
    lines.push(
      `| ${g.label} | ${g.fights} | ${fmtNum(g.totalDamage)} | ${fmtPct(g.setHitSharePct)} | ${fmtPct(g.triggeredSharePct)} | ${fmtPct(g.avgBiggestHitSharePct)} | ${fmtNum(g.avgPeakBaseDamage, 1)} | ${fmtNum(g.avgSynergyScore, 1)} | ${g.avgEvosForged.toFixed(2)} | ${fmtNum(g.avgDamagePerSet, 1)} |`
    );
  }
  lines.push('');

  lines.push(`## 4. In-Battle Scaling Curves & Across-Summit Ascension`);
  lines.push('');
  const scalingSlices = [
    report.inBattleScaling.overall,
    ...report.inBattleScaling.byMode,
    ...report.inBattleScaling.byWorldOrAct,
  ].filter(s => s.fights > 0);
  if (scalingSlices.length > 0) {
    lines.push(`### A. In-Battle Scaling Trajectory (Set 1 -> Set N)`);
    lines.push('');
    lines.push(
      `| Cohort | Fights | Med Q4/Q1 | Peak/Set 1 | Start → Peak ×Mult | Growth / Set | Set 1 Dmg | Set 4 Dmg | Set 8 Dmg | Set 12 Dmg |`
    );
    lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
    for (const sc of scalingSlices) {
      const ptAt = (idx: number) => {
        const pt = sc.points.find(p => p.setIndex === idx);
        return pt ? `${formatBigNumber(pt.medianDamage)} (${pt.medianMult.toFixed(1)}×)` : '—';
      };
      lines.push(
        `| ${sc.label} | ${sc.fights} | **${fmtRatio(sc.medianQ4ToQ1)}** | ${fmtRatio(sc.medianPeakToFirst)} | ${sc.medianStartMult.toFixed(1)}× → ${sc.medianPeakMult.toFixed(1)}× | ${fmtRatio(sc.medianPerSetGrowth)} | ${ptAt(1)} | ${ptAt(4)} | ${ptAt(8)} | ${ptAt(12)} |`
      );
    }
    lines.push('');
  }

  lines.push(`### B. Across-Summit Floor-by-Floor Ascension Curve (Floor 1 -> ${report.summitAscensionCurve[report.summitAscensionCurve.length - 1]?.floor ?? 21})`);
  lines.push('');
  lines.push(
    `| Floor | Tier | Target 1P HP | Obs HP | Timer | Fights | Req DPM | Player DPM | Dmg / Set | Peak Hit (P50 / P90) | Med Sets | Time % | Q4/Q1 |`
  );
  lines.push(`|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
  for (const row of report.summitAscensionCurve) {
    const peakCell =
      row.peakHitMedian !== null
        ? `${formatBigNumber(row.peakHitMedian)} / ${formatBigNumber(row.peakHitP90 ?? row.peakHitMedian)}`
        : '—';
    lines.push(
      `| F${row.floor} | ${row.label} | **${formatBigNumber(row.expected1pHp)}** | ${row.observedFoeHpMedian !== null ? formatBigNumber(row.observedFoeHpMedian) : '—'} | ${row.expectedTimerSec}s | ${row.fights} | ${row.requiredDpmMedian !== null ? formatBigNumber(row.requiredDpmMedian) : '—'} | ${row.playerDpmMedian !== null ? formatBigNumber(row.playerDpmMedian) : '—'} | ${row.dmgPerSetMedian !== null ? formatBigNumber(row.dmgPerSetMedian) : '—'} | ${peakCell} | ${fmtNum(row.setsMedian, 1)} | ${fmtPct(row.timeUsedPctMedian, 0)} | ${fmtRatio(row.q4ToQ1Median)} |`
    );
  }
  lines.push('');

  lines.push(`## 5. Enemy HP & Time Slotted vs. Player Damage`);
  lines.push('');
  lines.push(`### A. Adventure Campaign by World`);
  lines.push('');
  lines.push(`| World | Fights | KO % | 1★ Timeout % | Loss % | Med Foe HP | Med Dur | Med Time Used | Req DPM | Player DPM | DPM / Req | Med Player Dmg | Dmg/HP | Dmg/Set | Verdict |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|`);
  for (const r of report.hpTimeAdventureByWorld) {
    lines.push(
      `| ${r.label} | ${r.fights} | ${fmtPct(r.koPct, 0)} | ${fmtPct(r.timeoutPct, 0)} | ${fmtPct(r.lossPct, 0)} | ${fmtNum(r.foeMaxHpMedian)} | ${r.durationSecMedian.toFixed(1)}s | ${fmtPct(r.timeUsedPctMedian, 0)} | ${fmtNum(r.requiredDpmMedian)} | ${fmtNum(r.actualDpmMedian)} | ${fmtRatio(r.dpmRatioMedian)} | ${fmtNum(r.playerDmgMedian)} | ${fmtRatio(r.dmgToHpRatioMedian)} | ${fmtNum(r.dmgPerSetMedian, 1)} | **${verdictBadgeText(r)}** |`
    );
  }
  lines.push('');

  lines.push(`### B. Adventure Campaign by Level`);
  lines.push('');
  lines.push(`| Level | Fights | KO % | 1★ TO % | Foe HP | Budget (Time/Moves) | Med Dur | Time Used | Req DPM | Player DPM | DPM / Req | Player Dmg | Sets Needed | Verdict |`);
  lines.push(`|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|`);
  for (const r of report.hpTimeAdventure) {
    const budget = r.timeSlottedSec ? `${r.timeSlottedSec}s` : r.movesSlotted ? `${r.movesSlotted} moves` : 'Untimed';
    lines.push(
      `| ${r.label} | ${r.fights} | ${fmtPct(r.koPct, 0)} | ${fmtPct(r.timeoutPct, 0)} | ${fmtNum(r.foeMaxHpMedian)} | ${budget} | ${r.durationSecMedian.toFixed(1)}s | ${fmtPct(r.timeUsedPctMedian, 0)} | ${fmtNum(r.requiredDpmMedian)} | ${fmtNum(r.actualDpmMedian)} | ${fmtRatio(r.dpmRatioMedian)} | ${fmtNum(r.playerDmgMedian)} | ${fmtNum(r.setsNeededMedian, 1)} | **${verdictBadgeText(r)}** |`
    );
  }
  lines.push('');

  lines.push(`### C. Starfall Summit by Act, Node Kind & Party Mode`);
  lines.push('');
  lines.push(`| Tier | Fights | KO % | Foe HP | Slotted Timer | Med Dur | Time Used | Req DPM | Player DPM | DPM / Req | Player Dmg | Dmg / HP | Dmg / Set | Verdict |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|`);
  for (const r of report.hpTimeSpire) {
    lines.push(
      `| ${r.label} | ${r.fights} | ${fmtPct(r.koPct, 0)} | ${fmtNum(r.foeMaxHpMedian)} | ${r.timeSlottedSec ? `${r.timeSlottedSec}s` : '—'} | ${r.durationSecMedian.toFixed(1)}s | ${fmtPct(r.timeUsedPctMedian, 0)} | ${fmtNum(r.requiredDpmMedian)} | ${fmtNum(r.actualDpmMedian)} | ${fmtRatio(r.dpmRatioMedian)} | ${fmtNum(r.playerDmgMedian)} | ${fmtRatio(r.dmgToHpRatioMedian)} | ${fmtNum(r.dmgPerSetMedian, 1)} | **${verdictBadgeText(r)}** |`
    );
  }
  lines.push('');

  if (report.coopDuos.length > 0) {
    lines.push(`### D. Starfall Summit 2P Co-Op Duo Split & Carry Skew`);
    lines.push('');
    lines.push(`| Floor | Foe | Foe HP (1.75×) | Timer | Combined Dmg | Comb Dmg/HP | Carry Skew | Lead Player (Fighter / Dmg / Share) | Partner (Fighter / Dmg / Share) |`);
    lines.push(`|---|---|---:|---:|---:|---:|---:|---|---|`);
    for (const d of report.coopDuos) {
      const [p1, p2] = d.players;
      lines.push(
        `| A${d.spireAct ?? '?'}-F${d.spireFloor ?? '?'} ${d.spireNodeKind ?? ''} | ${d.foe} | ${fmtNum(d.foeMaxHp)} | ${d.timeSlottedSec ?? '—'}s | ${fmtNum(d.combinedDamage)} | ${fmtRatio(d.combinedDmgToHpRatio)} | **${d.carrySkewRatio.toFixed(2)}×** | ${p1.playerCode} (${p1.fighter}: ${fmtNum(p1.damage)}, ${p1.sharePct.toFixed(0)}%) | ${p2.playerCode} (${p2.fighter}: ${fmtNum(p2.damage)}, ${p2.sharePct.toFixed(0)}%) |`
      );
    }
    lines.push('');
  }

  if (meta) {
    lines.push(`## 6. Across-the-Board Meta Balance (Sim + Gauntlet + Live Blended)`);
    lines.push('');
    const renderMetaSummary = (title: string, rep: PowerRankReport) => {
      const weps = rep.categories.weapons.entries;
      const evos = rep.categories.evolutions.entries;
      const fighters = rep.categories.fighters.entries;
      lines.push(`### ${title}`);
      lines.push('');
      lines.push(
        `- **Weapons Span:** 1.00× .. ${weps[0]?.powerMult.toFixed(2)}× (${weps.length} items) · Top 5: ${weps.slice(0, 5).map(w => `${w.name} ${w.powerMult.toFixed(2)}×`).join(', ')} · Bottom 5: ${weps.slice(-5).map(w => `${w.name} ${w.powerMult.toFixed(2)}×`).join(', ')}`
      );
      lines.push(
        `- **Evolutions Span:** 1.00× .. ${evos[0]?.powerMult.toFixed(2)}× (${evos.length} items) · Top 5: ${evos.slice(0, 5).map(e => `${e.name} ${e.powerMult.toFixed(2)}×`).join(', ')} · Bottom 5: ${evos.slice(-5).map(e => `${e.name} ${e.powerMult.toFixed(2)}×`).join(', ')}`
      );
      lines.push(
        `- **Fighters Span:** 1.00× .. ${fighters[0]?.powerMult.toFixed(2)}× (${fighters.length} fighters): ${fighters.map(f => `${f.name} ${f.powerMult.toFixed(2)}×${f.fights > 0 ? ` (live ${f.fights}f, KO ${((f.koRate ?? f.winRate ?? 0) * 100).toFixed(0)}%)` : ''}`).join(' · ')}`
      );
      lines.push('');
    };
    renderMetaSummary('Adventure Campaign (Live Blended --solo-tester + Composite)', meta.advComposite);
    renderMetaSummary('Adventure Calibrated Human Gauntlet (Real Enemies)', meta.advHuman);
    renderMetaSummary('Starfall Summit (Live Blended --solo-tester + Gauntlet)', meta.spireGauntlet);
  }

  lines.push(`## 6. Tooling Quick-Reference`);
  lines.push('');
  lines.push(`- **Regenerate Interactive PostHog Breakdown & HTML Explorer:** \`npm run balance:posthog\``);
  lines.push(`- **Current-Era Only Check:** \`npm run balance:posthog -- --era current\``);
  lines.push(`- **Power Rankings (Adventure / Spire Live Blended):** \`npm run balance:power -- --live --era all --solo-tester --top 10 --bottom 5\``);
  lines.push(`- **Refresh Stale Sim Priors:** \`npm run balance:atlas && npm run balance:gauntlet -- --write\``);
  lines.push(`- **Sync PostHog Cloud Dashboards:** \`npm run analytics:export && npm run analytics:posthog:sync\``);
  lines.push('');
  return lines.join('\n');
};

const renderHtml = (report: PostHogBreakdownReport, meta: MetaSuite | null): string => {
  const diagnostics = buildDiagnostics(report, meta);
  const compactPayload = {
    report: {
      ...report,
      // Keep per-fight payload crisp for browser responsiveness
      fights: report.fights.map(f => ({
        ...f,
        attribution: {
          ...f.attribution,
          sourceDamage: Object.fromEntries(
            Object.entries(f.attribution.sourceDamage)
              .sort((a, b) => b[1].damage - a[1].damage)
              .slice(0, 12)
          ),
        },
      })),
    },
    diagnostics,
    pillarOrder: ATTRIBUTION_PILLAR_ORDER,
    pillarLabels: ATTRIBUTION_PILLAR_LABELS,
    fourPillarOrder: FOUR_PILLAR_ORDER,
    fourPillarBuildOrder: FOUR_PILLAR_BUILD_ORDER,
    fourPillarLabels: FOUR_PILLAR_LABELS,
    fourPillarTargets: FOUR_PILLAR_TARGETS_PCT,
    scalingOriginOrder: SCALING_ORIGIN_ORDER,
    scalingOriginLabels: SCALING_ORIGIN_LABELS,
    coreMatchOrder: CORE_MATCH_SUB_ORDER,
    coreMatchLabels: CORE_MATCH_SUB_LABELS,
    categoryOrder: ATTRIBUTION_CATEGORY_ORDER,
    categoryLabels: ATTRIBUTION_CATEGORY_LABELS,
    meta: meta
      ? {
          advAlerts: meta.advComposite.alerts,
          spireAlerts: meta.spireComposite.alerts,
          advWeapons: meta.advComposite.categories.weapons.entries.map(w => ({
            id: w.id,
            name: w.name,
            rank: w.rank,
            powerMult: w.powerMult,
            humanRank: meta.advHuman.categories.weapons.entries.find(h => h.id === w.id)?.rank ?? null,
            humanMult: meta.advHuman.categories.weapons.entries.find(h => h.id === w.id)?.powerMult ?? null,
            liveFights: w.fights,
            liveKo: w.koRate !== undefined && w.koRate !== null ? Math.round(w.koRate * 100) : w.winRate !== null ? Math.round(w.winRate * 100) : null,
            liveAdjDelta: w.adjustedWinDelta !== null ? Math.round(w.adjustedWinDelta * 100) : null,
          })),
          spireWeapons: meta.spireGauntlet.categories.weapons.entries.map(w => ({
            id: w.id,
            name: w.name,
            rank: w.rank,
            powerMult: w.powerMult,
            liveFights: w.fights,
            liveKo: w.koRate !== undefined && w.koRate !== null ? Math.round(w.koRate * 100) : w.winRate !== null ? Math.round(w.winRate * 100) : null,
          })),
          advFighters: meta.advComposite.categories.fighters.entries.map(f => ({
            id: f.id,
            name: f.name,
            rank: f.rank,
            powerMult: f.powerMult,
            humanMult: meta.advHuman.categories.fighters.entries.find(h => h.id === f.id)?.powerMult ?? null,
            spireMult: meta.spireGauntlet.categories.fighters.entries.find(s => s.id === f.id)?.powerMult ?? null,
            liveAdvFights: f.fights,
            liveAdvKo: f.koRate !== undefined && f.koRate !== null ? Math.round(f.koRate * 100) : f.winRate !== null ? Math.round(f.winRate * 100) : null,
            liveSpireFights: meta.spireComposite.categories.fighters.entries.find(s => s.id === f.id)?.fights ?? 0,
          })),
          advEvolutionsTop: meta.advComposite.categories.evolutions.entries.slice(0, 20).map(e => ({
            id: e.id,
            name: e.name,
            rank: e.rank,
            powerMult: e.powerMult,
          })),
          advEvolutionsBottom: meta.advComposite.categories.evolutions.entries.slice(-15).map(e => ({
            id: e.id,
            name: e.name,
            rank: e.rank,
            powerMult: e.powerMult,
          })),
        }
      : null,
  };

  const safeJson = JSON.stringify(compactPayload).replace(/<\/script/gi, '<\\/script');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>NShapes · PostHog Balance &amp; Attribution Explorer</title>
<style>
  :root {
    --bg: #0f1117;
    --surface: #171a23;
    --surface-2: #1f2430;
    --border: #2c3344;
    --text: #e7ebf4;
    --muted: #9aa4b8;
    --gold: #f5b800;
    --teal: #16aa98;
    --crimson: #f0483e;
    --sky: #38bdf8;
    --orange: #fb923c;
    --violet: #c084fc;
    --emerald: #4ade80;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.45;
  }
  header {
    padding: 20px 28px;
    border-bottom: 1px solid var(--border);
    background: linear-gradient(135deg, #161a24, #10131a);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  header h1 { margin: 0; font-size: 20px; letter-spacing: 0.2px; }
  .sub { color: var(--muted); font-size: 13px; margin-top: 4px; }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 28px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    position: sticky;
    top: 0;
    z-index: 10;
  }
  .tab {
    background: var(--surface-2);
    color: var(--muted);
    border: 1px solid var(--border);
    padding: 8px 14px;
    border-radius: 8px;
    cursor: pointer;
    font-weight: 600;
    font-size: 13px;
  }
  .tab.active {
    background: var(--gold);
    color: #111;
    border-color: var(--gold);
  }
  main { padding: 24px 28px 64px; max-width: 1440px; margin: 0 auto; }
  .panel { display: none; }
  .panel.active { display: block; }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 14px;
    margin-bottom: 22px;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 16px 18px;
    margin-bottom: 18px;
  }
  .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; color: var(--muted); }
  .kpi-val { font-size: 26px; font-weight: 800; margin: 6px 0 4px; }
  .kpi-hint { font-size: 12px; color: var(--muted); }
  h2 { margin: 0 0 12px; font-size: 16px; }
  h3 { margin: 16px 0 10px; font-size: 14px; color: var(--gold); }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { padding: 8px 10px; border-bottom: 1px solid var(--border); text-align: left; }
  th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  tr:hover td { background: rgba(255,255,255,0.025); }
  .badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
  }
  .v-CRUSHED { background: rgba(56,189,248,0.18); color: #7dd3fc; }
  .v-COMFORTABLE { background: rgba(74,222,128,0.18); color: #86efac; }
  .v-TIGHT { background: rgba(245,184,0,0.18); color: #fde047; }
  .v-TIMEOUT_WALL { background: rgba(251,146,60,0.2); color: #fdba74; }
  .v-LETHAL_WALL { background: rgba(240,72,62,0.22); color: #fca5a5; }
  .v-LOW_SAMPLE { background: rgba(154,164,184,0.16); color: #cbd5e1; }
  .diag-list { margin: 0; padding-left: 18px; }
  .diag-list li { margin-bottom: 8px; font-size: 13px; }
  .controls { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; align-items: center; }
  select, input[type="search"] {
    background: var(--surface-2);
    color: var(--text);
    border: 1px solid var(--border);
    padding: 7px 11px;
    border-radius: 8px;
    font-size: 13px;
  }
  .bar-stack {
    display: flex;
    height: 28px;
    border-radius: 8px;
    overflow: hidden;
    background: var(--surface-2);
    border: 1px solid var(--border);
    margin: 10px 0 14px;
  }
  .bar-seg { height: 100%; transition: opacity 0.15s; }
  .bar-seg:hover { opacity: 0.85; }
  .legend { display: flex; flex-wrap: wrap; gap: 10px 16px; font-size: 12px; margin-bottom: 14px; }
  .legend-item { display: flex; align-items: center; gap: 6px; }
  .swatch { width: 11px; height: 11px; border-radius: 3px; display: inline-block; }
  .drawer { background: #12151d; padding: 12px 16px; border-radius: 8px; margin: 6px 0; border: 1px solid var(--border); }
  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(460px, 1fr)); gap: 16px; }
  svg { max-width: 100%; height: auto; display: block; }
  .clickable { cursor: pointer; }
</style>
</head>
<body>
<header>
  <div>
    <h1>NShapes · PostHog Game Breakdown &amp; Balance Observatory</h1>
    <div class="sub" id="header-sub"></div>
  </div>
  <div class="sub" id="header-meta"></div>
</header>
<div class="tabs" id="tab-bar"></div>
<main>
  <section class="panel active" id="panel-overview"></section>
  <section class="panel" id="panel-attribution"></section>
  <section class="panel" id="panel-curves"></section>
  <section class="panel" id="panel-hptime"></section>
  <section class="panel" id="panel-meta"></section>
  <section class="panel" id="panel-games"></section>
</main>
<script>
const DATA = ${safeJson};
const R = DATA.report;
const M = DATA.meta;

const PILLAR_COLORS = {
  passives: '#fb923c',
  weapons: '#16aa98',
  evolutions: '#c084fc',
  core_match: '#64748b',
};

const FOUR_PILLAR_COLORS = {
  passives: '#fb923c',
  base_weapons: '#16aa98',
  base_evolutions: '#c084fc',
  long_term_scaling: '#f5b800',
  core_match: '#64748b',
};

const SCALING_ORIGIN_COLORS = {
  from_evolutions: '#c084fc',
  from_weapons: '#16aa98',
  from_passives: '#fb923c',
  from_summit: '#38bdf8',
  from_board_other: '#94a3b8',
};

const fmtCompact = (n) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(1).replace(/\\.0$/, '') + 'B';
  if (abs >= 1e6) return (n / 1e6).toFixed(1).replace(/\\.0$/, '') + 'M';
  if (abs >= 1e3) return (n / 1e3).toFixed(1).replace(/\\.0$/, '') + 'K';
  return Math.round(n).toLocaleString('en-US');
};

const CAT_COLORS = {
  base_cards: '#94a3b8',
  card_power: '#38bdf8',
  slot_power: '#0ea5e9',
  weapons_flat: '#16aa98',
  evolutions_flat: '#c084fc',
  skill_tree: '#4ade80',
  fighter_passive: '#fb923c',
  workshop: '#eab308',
  synergy_hooks: '#2dd4bf',
  other_flat: '#64748b',
  multipliers: '#f5b800',
  post_mult_extras: '#a855f7',
  triggered_weapons: '#f0483e',
  triggered_evos: '#e879f9',
  triggered_passives: '#fb7185',
  triggered_fire_collateral: '#f97316',
  triggered_other: '#9ca3af',
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (n, d=0) => n === null || n === undefined || !Number.isFinite(n) ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n, d=1) => n === null || n === undefined || !Number.isFinite(n) ? '—' : Number(n).toFixed(d) + '%';
const rat = (n) => n === null || n === undefined || !Number.isFinite(n) ? '—' : Number(n).toFixed(2) + '×';
const verdictClass = (v) => 'badge v-' + esc(v);

document.getElementById('header-sub').textContent =
  'Prod fights: ' + R.inventory.prodFights + ' · Distinct players: ' + R.inventory.uniquePlayers +
  ' · Replayed: ' + R.inventory.replayedTotal + ' (' + R.inventory.fidelityCounts.exact + ' exact, ' + R.inventory.fidelityCounts.close + ' close)';
document.getElementById('header-meta').textContent =
  'Current Era: ' + R.currentEraId + ' · Generated ' + R.generatedAt.slice(0, 19).replace('T', ' ') + 'Z';

const TABS = [
  ['overview', '1. Overview & Health'],
  ['attribution', '2. 4-Pillar Attribution'],
  ['curves', '3. Scaling & Summit Curves'],
  ['hptime', '4. Enemy HP & Time vs Damage'],
  ['meta', '5. Across-the-Board Meta'],
  ['games', '6. Game Inspector (' + R.fights.length + ')'],
];

const tabBar = document.getElementById('tab-bar');
TABS.forEach(([id, label], idx) => {
  const btn = document.createElement('button');
  btn.className = 'tab' + (idx === 0 ? ' active' : '');
  btn.textContent = label;
  btn.onclick = () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('panel-' + id).classList.add('active');
  };
  tabBar.appendChild(btn);
});

// 1. OVERVIEW
(() => {
  const el = document.getElementById('panel-overview');
  const adv = R.modeSummaries.find(m => m.mode === 'adventure');
  const sp1 = R.modeSummaries.find(m => m.mode === 'spire' && m.partyMode === 'solo');
  const sp2 = R.modeSummaries.find(m => m.mode === 'spire' && m.partyMode === 'coop');
  el.innerHTML = \`
    <div class="kpi-grid">
      <div class="card"><div class="kpi-label">PROD FIGHTS (DEDUPED)</div><div class="kpi-val">\${R.inventory.prodFights}</div><div class="kpi-hint">\${R.inventory.devFights} dev excluded · \${R.inventory.ratedFolds} fight_rated folded</div></div>
      <div class="card"><div class="kpi-label">ADVENTURE KO / 1★ TO</div><div class="kpi-val">\${adv ? pct(adv.koPct) : '—'}</div><div class="kpi-hint">\${adv ? adv.totalFights + ' fights · ' + pct(adv.timeoutPct) + ' 1★ timeout · ' + fmt(adv.medianDpm) + ' DPM' : 'No data'}</div></div>
      <div class="card"><div class="kpi-label">SUMMIT 1P SOLO KO %</div><div class="kpi-val">\${sp1 ? pct(sp1.koPct) : '—'}</div><div class="kpi-hint">\${sp1 ? sp1.totalFights + ' fights · ' + fmt(sp1.medianDpm) + ' DPM (' + rat(sp1.medianDpmRatio) + ' req)' : 'No data'}</div></div>
      <div class="card"><div class="kpi-label">SUMMIT 2P CO-OP KO %</div><div class="kpi-val">\${sp2 ? pct(sp2.koPct) : '—'}</div><div class="kpi-hint">\${R.coopDuos.length} paired encounters · \${sp2 ? fmt(sp2.medianDpm) + ' indiv DPM' : 'No data'}</div></div>
      <div class="card"><div class="kpi-label">REPLAY FIDELITY</div><div class="kpi-val">\${R.inventory.fidelityCounts.exact + R.inventory.fidelityCounts.close} / \${R.inventory.replayedTotal}</div><div class="kpi-hint">\${R.inventory.fidelityCounts.exact} exact (&le;5%) · \${R.inventory.fidelityCounts.close} close (&le;20%)</div></div>
    </div>
    <div class="card">
      <h2>Executive Balance Health Diagnostics</h2>
      <ul class="diag-list">\${DATA.diagnostics.map(d => '<li>' + esc(d) + '</li>').join('')}</ul>
    </div>
    <div class="card">
      <h2>Mode Breakdown</h2>
      <table><thead><tr><th>Mode</th><th class="num">Fights</th><th class="num">Decided</th><th class="num">KO %</th><th class="num">1★ TO %</th><th class="num">Abandon %</th><th class="num">Players</th><th class="num">Med Dur</th><th class="num">Med Foe HP</th><th class="num">Med DPM</th><th class="num">DPM / Req</th><th class="num">Fun %</th></tr></thead>
      <tbody>\${R.modeSummaries.map(m => \`<tr>
        <td><b>\${esc(m.label)}</b></td><td class="num">\${m.totalFights}</td><td class="num">\${m.decidedFights}</td>
        <td class="num">\${pct(m.koPct)}</td><td class="num">\${pct(m.timeoutPct)}</td><td class="num">\${pct(m.abandonPct)}</td>
        <td class="num">\${m.uniquePlayers}</td><td class="num">\${m.medianDurationSec.toFixed(1)}s</td><td class="num">\${fmt(m.medianFoeHp)}</td>
        <td class="num">\${fmt(m.medianDpm)}</td><td class="num">\${rat(m.medianDpmRatio)}</td><td class="num">\${pct(m.funPct)} (\${m.funRated})</td>
      </tr>\`).join('')}</tbody></table>
    </div>
    <div class="card">
      <h2>Balance Era History (PostHog Prod)</h2>
      <table><thead><tr><th>Era</th><th>Versions</th><th>Modes</th><th class="num">Fights</th><th class="num">Won</th><th class="num">1★ TO</th><th class="num">Lost</th><th class="num">Left</th><th class="num">KO %</th><th class="num">Med DPM</th><th>Window</th></tr></thead>
      <tbody>\${R.eraSummaries.map(e => \`<tr>
        <td><b>\${esc(e.eraId)}</b></td><td>\${esc(e.versions.join(', '))}</td><td>\${esc(e.modes.join(', '))}</td>
        <td class="num">\${e.totalFights}</td><td class="num">\${e.wins}</td><td class="num">\${e.survived}</td><td class="num">\${e.losses}</td><td class="num">\${e.abandoned}</td>
        <td class="num">\${pct(e.koPct)}</td><td class="num">\${fmt(e.medianDpm)}</td><td>\${esc(e.earliestIso.slice(0,10))} .. \${esc(e.latestIso.slice(0,10))}</td>
      </tr>\`).join('')}</tbody></table>
    </div>
  \`;
})();

// 2. HONEST 4-PILLAR POINT ATTRIBUTION
(() => {
  const el = document.getElementById('panel-attribution');
  const slices = [
    R.replayAttribution.overall,
    ...R.replayAttribution.byMode,
    ...R.replayAttribution.byWorldOrAct,
    ...R.replayAttribution.byFighter,
  ];
  const renderFourPillarRows = (list) => list.filter(s => s.totalReplayedDamage > 0).map(s => \`<tr>
    <td><b>\${esc(s.label)}</b></td><td class="num">\${s.exactOrCloseFights || s.fights}</td><td class="num">\${fmtCompact(s.totalReplayedDamage)}</td>
    <td class="num" style="color:#fb923c"><b>\${pct(s.fourPillarBuildSharesPct.passives)}</b></td>
    <td class="num" style="color:#16aa98"><b>\${pct(s.fourPillarBuildSharesPct.base_weapons)}</b></td>
    <td class="num" style="color:#c084fc"><b>\${pct(s.fourPillarBuildSharesPct.base_evolutions)}</b></td>
    <td class="num" style="color:#f5b800"><b>\${pct(s.fourPillarBuildSharesPct.long_term_scaling)}</b></td>
    <td class="num">\${pct(s.fourPillarTotalSharesPct.long_term_scaling)}</td>
    <td class="num">\${pct(s.fourPillarTotalSharesPct.core_match)}</td>
  </tr>\`).join('');

  el.innerHTML = \`
    <div class="card">
      <h2>Honest 4-Pillar Build Attribution: Passives (~10%) · Base Weapons (~20%) · Base Evos (~20%) · Long-Term Scaling (~50%)</h2>
      <p class="sub">Consumes board-state provenance tags (<code>cardPowerItems</code>, <code>slotBonusItems</code>, <code>collateralItems</code>, <code>scalingTier</code>, <code>causedByEvoId</code>) to separate Turn-1 baseline from compounded scaling.</p>
      <div class="controls">
        <label>Slice: <select id="attr-slice-sel">\${slices.map(s => '<option value="' + esc(s.key) + '">' + esc(s.label) + ' (' + (s.exactOrCloseFights || s.fights) + ' replayed)</option>').join('')}</select></label>
      </div>
      <h3>4-Pillar Build Budget (Target: 10% Passives / 20% Base Weapons / 20% Base Evos / 50% Long-Term Scaling)</h3>
      <div class="bar-stack" id="four-build-bar"></div>
      <div class="legend" id="four-build-legend"></div>
      <h3>Total Fight Damage (4 Pillars + Core Match &amp; Encounter Baseline = 100%)</h3>
      <div class="bar-stack" id="four-total-bar"></div>
      <div class="legend" id="four-total-legend"></div>
      <div class="grid-2">
        <div>
          <h3>4-Pillar Totals &amp; Target Delta</h3>
          <table id="attr-four-table"></table>
        </div>
        <div>
          <h3>Long-Term Scaling Origin (Which System Compounded?)</h3>
          <table id="attr-scaling-origin-table"></table>
        </div>
      </div>
      <div class="grid-2" style="margin-top:12px">
        <div>
          <h3>Legacy 3-Pillar Combined Owners</h3>
          <table id="attr-pillar-table"></table>
        </div>
        <div>
          <h3>Core Match &amp; Encounter Baseline</h3>
          <table id="attr-core-table"></table>
        </div>
      </div>
    </div>
    <div class="card">
      <h2>4-Pillar Build Split Across Modes, Worlds/Acts &amp; Fighters</h2>
      <table><thead><tr><th>Slice</th><th class="num">Fights</th><th class="num">Replayed Dmg</th><th class="num">Passives (10%)</th><th class="num">Base Weapons (20%)</th><th class="num">Base Evos (20%)</th><th class="num">Long-Term Scaling (50%)</th><th class="num">Scaling (% Tot)</th><th class="num">Core Match (% Tot)</th></tr></thead>
      <tbody>\${renderFourPillarRows(slices)}</tbody></table>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>Top Passives &amp; Skill Tree Nodes (Unified)</h2>
        <table><thead><tr><th>Source</th><th class="num">Fights</th><th class="num">Unified Dmg</th><th class="num">Share %</th></tr></thead>
        <tbody>\${R.replayAttribution.topPassives.map(s => \`<tr><td><b>\${esc(s.name)}</b></td><td class="num">\${s.fightsAttributed}</td><td class="num">\${fmt(s.totalDamage, 1)}</td><td class="num">\${pct(s.shareOfReplayedDmgPct)}</td></tr>\`).join('')}</tbody></table>
      </div>
      <div class="card">
        <h2>Top Weapons (Unified)</h2>
        <table><thead><tr><th>Weapon</th><th class="num">Fights</th><th class="num">Unified Dmg</th><th class="num">Share %</th></tr></thead>
        <tbody>\${R.replayAttribution.topWeapons.map(s => \`<tr><td><b>\${esc(s.name)}</b></td><td class="num">\${s.fightsAttributed}</td><td class="num">\${fmt(s.totalDamage, 1)}</td><td class="num">\${pct(s.shareOfReplayedDmgPct)}</td></tr>\`).join('')}</tbody></table>
      </div>
    </div>
    <div class="card">
      <h2>Top Evolutions (Unified)</h2>
      <table><thead><tr><th>Evolution</th><th class="num">Fights</th><th class="num">Unified Dmg</th><th class="num">Share %</th><th class="num">Avg / Fight</th></tr></thead>
      <tbody>\${R.replayAttribution.topEvolutions.length ? R.replayAttribution.topEvolutions.map(s => \`<tr><td><b>\${esc(s.name)}</b></td><td class="num">\${s.fightsAttributed}</td><td class="num">\${fmt(s.totalDamage, 1)}</td><td class="num">\${pct(s.shareOfReplayedDmgPct)}</td><td class="num">\${fmt(s.avgDamagePerFight, 1)}</td></tr>\`).join('') : '<tr><td colspan="5">No evolutions attributed in replayed fights</td></tr>'}</tbody></table>
    </div>
    <div class="card">
      <h2>100%-Coverage Telemetry Attribution (Set Hit vs Triggered Cascades)</h2>
      <table><thead><tr><th>Group</th><th class="num">Fights</th><th class="num">Total Dmg</th><th class="num">Set Hit %</th><th class="num">Triggered %</th><th class="num">Avg Big Hit %</th><th class="num">Peak Base</th><th class="num">Avg Synergy</th><th class="num">Avg Evos</th><th class="num">Dmg / Set</th></tr></thead>
      <tbody>\${R.telemetryAttribution.map(g => \`<tr>
        <td><b>\${esc(g.label)}</b></td><td class="num">\${g.fights}</td><td class="num">\${fmt(g.totalDamage)}</td>
        <td class="num">\${pct(g.setHitSharePct)}</td><td class="num">\${pct(g.triggeredSharePct)}</td><td class="num">\${pct(g.avgBiggestHitSharePct)}</td>
        <td class="num">\${fmt(g.avgPeakBaseDamage, 1)}</td><td class="num">\${fmt(g.avgSynergyScore, 1)}</td><td class="num">\${g.avgEvosForged.toFixed(2)}</td><td class="num">\${fmt(g.avgDamagePerSet, 1)}</td>
      </tr>\`).join('')}</tbody></table>
    </div>
  \`;

  const renderSlice = (key) => {
    const sl = slices.find(s => s.key === key) || R.replayAttribution.overall;
    document.getElementById('four-build-bar').innerHTML = DATA.fourPillarBuildOrder.map(k =>
      '<div class="bar-seg" title="' + esc(DATA.fourPillarLabels[k] + ': ' + pct(sl.fourPillarBuildSharesPct[k]) + ' (target ' + DATA.fourPillarTargets[k] + '%)') + '" style="width:' + sl.fourPillarBuildSharesPct[k] + '%;background:' + FOUR_PILLAR_COLORS[k] + '"></div>'
    ).join('');
    document.getElementById('four-build-legend').innerHTML = DATA.fourPillarBuildOrder.map(k => {
      const actual = sl.fourPillarBuildSharesPct[k] || 0;
      const target = DATA.fourPillarTargets[k];
      const delta = actual - target;
      const sign = delta >= 0 ? '+' : '';
      return '<div class="legend-item"><span class="swatch" style="background:' + FOUR_PILLAR_COLORS[k] + '"></span>' +
        esc(DATA.fourPillarLabels[k]) + ' <b>' + pct(actual) + '</b> <span class="sub">(tgt ' + target + '%, ' + sign + delta.toFixed(1) + 'pp)</span></div>';
    }).join('');

    document.getElementById('four-total-bar').innerHTML = DATA.fourPillarOrder.map(k =>
      '<div class="bar-seg" title="' + esc(DATA.fourPillarLabels[k] + ': ' + pct(sl.fourPillarTotalSharesPct[k])) + '" style="width:' + sl.fourPillarTotalSharesPct[k] + '%;background:' + FOUR_PILLAR_COLORS[k] + '"></div>'
    ).join('');
    document.getElementById('four-total-legend').innerHTML = DATA.fourPillarOrder.map(k =>
      '<div class="legend-item"><span class="swatch" style="background:' + FOUR_PILLAR_COLORS[k] + '"></span>' + esc(DATA.fourPillarLabels[k]) + ' <b>' + pct(sl.fourPillarTotalSharesPct[k]) + '</b></div>'
    ).join('');

    document.getElementById('attr-four-table').innerHTML = '<thead><tr><th>4-Pillar Bucket</th><th class="num">Damage</th><th class="num">% Total</th><th class="num">% Build</th><th class="num">Target</th></tr></thead><tbody>' +
      DATA.fourPillarOrder.map(k => {
        const isCore = k === 'core_match';
        const tgt = isCore ? '—' : DATA.fourPillarTargets[k] + '%';
        return '<tr><td><span class="swatch" style="background:' + FOUR_PILLAR_COLORS[k] + ';margin-right:6px"></span>' + esc(DATA.fourPillarLabels[k]) + '</td><td class="num">' + fmt(sl.fourPillarTotals[k], 1) + '</td><td class="num"><b>' + pct(sl.fourPillarTotalSharesPct[k]) + '</b></td><td class="num">' + (isCore ? '—' : '<b>' + pct(sl.fourPillarBuildSharesPct[k]) + '</b>') + '</td><td class="num">' + tgt + '</td></tr>';
      }).join('') + '</tbody>';

    const originRows = DATA.scalingOriginOrder.filter(k => (sl.scalingOriginTotals[k] || 0) > 0);
    document.getElementById('attr-scaling-origin-table').innerHTML = '<thead><tr><th>Scaling Origin</th><th class="num">Scaling Dmg</th><th class="num">% of Scaling</th></tr></thead><tbody>' +
      (originRows.length ? originRows.map(k =>
        '<tr><td><span class="swatch" style="background:' + SCALING_ORIGIN_COLORS[k] + ';margin-right:6px"></span>' + esc(DATA.scalingOriginLabels[k]) + '</td><td class="num">' + fmt(sl.scalingOriginTotals[k], 1) + '</td><td class="num"><b>' + pct(sl.scalingOriginSharesPct[k]) + '</b></td></tr>'
      ).join('') : '<tr><td colspan="3" class="sub">No long-term scaling attributed in this slice</td></tr>') + '</tbody>';

    document.getElementById('attr-pillar-table').innerHTML = '<thead><tr><th>Legacy Pillar</th><th class="num">Damage</th><th class="num">% Total</th><th class="num">% Build</th></tr></thead><tbody>' +
      DATA.pillarOrder.map(k =>
        '<tr><td><span class="swatch" style="background:' + PILLAR_COLORS[k] + ';margin-right:6px"></span>' + esc(DATA.pillarLabels[k]) + '</td><td class="num">' + fmt(sl.pillarTotals[k], 1) + '</td><td class="num"><b>' + pct(sl.pillarSharesPct[k]) + '</b></td><td class="num">' + (k === 'core_match' ? '—' : pct(sl.buildPillarSharesPct[k])) + '</td></tr>'
      ).join('') + '</tbody>';

    document.getElementById('attr-core-table').innerHTML = '<thead><tr><th>Baseline Component</th><th class="num">Damage</th><th class="num">% Total</th></tr></thead><tbody>' +
      DATA.coreMatchOrder.filter(k => sl.coreMatchTotals[k] > 0).map(k =>
        '<tr><td>' + esc(DATA.coreMatchLabels[k]) + '</td><td class="num">' + fmt(sl.coreMatchTotals[k], 1) + '</td><td class="num"><b>' + pct(sl.coreMatchSharesPct[k]) + '</b></td></tr>'
      ).join('') + '</tbody>';
  };
  document.getElementById('attr-slice-sel').onchange = e => renderSlice(e.target.value);
  renderSlice('all');
})();

// 3. IN-BATTLE SCALING CURVES & ACROSS-SUMMIT FLOOR ASCENSION
(() => {
  const el = document.getElementById('panel-curves');
  const scalingSlices = [
    R.inBattleScaling.overall,
    ...R.inBattleScaling.byMode,
    ...R.inBattleScaling.byWorldOrAct,
    ...R.inBattleScaling.byFighter,
  ].filter(s => s && s.fights > 0);

  const buildInBattleSvg = (sl, useLog) => {
    if (!sl || !sl.points || !sl.points.length) return '<div class="sub">No replayed Set-by-Set curve data in this cohort.</div>';
    const pts = sl.points;
    const w = 960, h = 290, padL = 64, padR = 64, padT = 28, padB = 38;
    const innerW = w - padL - padR, innerH = h - padT - padB;
    const maxDmg = Math.max(...pts.map(p => Math.max(p.p75Damage, p.medianDamage)), 10);
    const minPos = Math.max(1, Math.min(...pts.map(p => Math.max(1, p.p25Damage || p.medianDamage || 1))));
    const maxMult = Math.max(...pts.map(p => p.medianMult), 2);
    const xOf = (i) => padL + (pts.length === 1 ? innerW / 2 : (i / (pts.length - 1)) * innerW);
    const yDmg = (v) => {
      if (useLog) {
        const lo = Math.log10(Math.max(1, minPos));
        const hi = Math.log10(Math.max(10, maxDmg * 1.15));
        const t = (Math.log10(Math.max(1, v)) - lo) / Math.max(0.2, hi - lo);
        return padT + innerH * (1 - Math.max(0, Math.min(1, t)));
      }
      return padT + innerH * (1 - Math.min(1, v / (maxDmg * 1.12)));
    };
    const yMult = (m) => padT + innerH * (1 - Math.min(1, m / (maxMult * 1.15)));

    let svg = '<svg viewBox="0 0 ' + w + ' ' + h + '">';
    // Horizontal grid
    const ticks = 4;
    for (let t = 0; t <= ticks; t++) {
      const frac = t / ticks;
      const gy = padT + innerH * (1 - frac);
      let labelVal;
      if (useLog) {
        const lo = Math.log10(Math.max(1, minPos));
        const hi = Math.log10(Math.max(10, maxDmg * 1.15));
        labelVal = Math.pow(10, lo + frac * (hi - lo));
      } else {
        labelVal = maxDmg * 1.12 * frac;
      }
      const multTick = maxMult * 1.15 * frac;
      svg += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#262c3b" stroke-dasharray="3 3" />';
      svg += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" fill="#9aa4b8" font-size="10" text-anchor="end">' + esc(fmtCompact(labelVal)) + '</text>';
      svg += '<text x="' + (w - padR + 8) + '" y="' + (gy + 4).toFixed(1) + '" fill="#38bdf8" font-size="10" text-anchor="start">' + multTick.toFixed(1) + '×</text>';
    }
    // P25-P75 shaded ribbon
    if (pts.length >= 2) {
      const upper = pts.map((p, i) => xOf(i).toFixed(1) + ',' + yDmg(p.p75Damage).toFixed(1)).join(' ');
      const lower = pts.slice().reverse().map((p, ri) => xOf(pts.length - 1 - ri).toFixed(1) + ',' + yDmg(p.p25Damage).toFixed(1)).join(' ');
      svg += '<polygon points="' + upper + ' ' + lower + '" fill="rgba(245,184,0,0.16)" />';
    }
    // Median Turn Damage line (gold)
    const dmgPath = pts.map((p, i) => (i === 0 ? 'M' : 'L') + xOf(i).toFixed(1) + ',' + yDmg(p.medianDamage).toFixed(1)).join(' ');
    svg += '<path d="' + dmgPath + '" fill="none" stroke="#f5b800" stroke-width="2.6" />';
    // Median Multiplier dashed line (sky)
    const multPath = pts.map((p, i) => (i === 0 ? 'M' : 'L') + xOf(i).toFixed(1) + ',' + yMult(p.medianMult).toFixed(1)).join(' ');
    svg += '<path d="' + multPath + '" fill="none" stroke="#38bdf8" stroke-width="2" stroke-dasharray="5 3" />';
    // Dots & X labels
    pts.forEach((p, i) => {
      const cx = xOf(i), cy = yDmg(p.medianDamage), my = yMult(p.medianMult);
      svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="3.6" fill="#f5b800"><title>' + esc('Set ' + p.setIndex + ' (n=' + p.fights + '): Med ' + fmt(p.medianDamage, 1) + ' dmg (P25 ' + fmt(p.p25Damage, 1) + ' – P75 ' + fmt(p.p75Damage, 1) + '), Mult ' + p.medianMult.toFixed(2) + '×, Scaling ' + pct(p.medianScalingSharePct)) + '</title></circle>';
      svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="2.6" fill="#38bdf8"><title>' + esc('Set ' + p.setIndex + ' Mult: ' + p.medianMult.toFixed(2) + '×') + '</title></circle>';
      if (pts.length <= 16 || p.setIndex === 1 || p.setIndex % 2 === 0 || i === pts.length - 1) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (h - 14) + '" fill="#9aa4b8" font-size="10" text-anchor="middle">S' + p.setIndex + '</text>';
      }
    });
    svg += '<text x="' + padL + '" y="16" fill="#f5b800" font-size="11" font-weight="700">Turn Damage (Gold + P25–P75 Ribbon)</text>';
    svg += '<text x="' + (w - padR) + '" y="16" fill="#38bdf8" font-size="11" font-weight="700" text-anchor="end">Effective ×Mult (Cyan Dashed)</text>';
    svg += '</svg>';
    return svg;
  };

  const buildSummitLogSvg = (rows) => {
    if (!rows || !rows.length) return '<div class="sub">No Starfall Summit curve rows.</div>';
    const w = 960, h = 320, padL = 66, padR = 26, padT = 30, padB = 42;
    const innerW = w - padL - padR, innerH = h - padT - padB;
    const vals = rows.flatMap(r => [r.expected1pHp, r.observedFoeHpMedian, r.playerDpmMedian, r.dmgPerSetMedian, r.peakHitMedian].filter(v => v && v > 0));
    const minVal = Math.max(10, Math.min(...vals, 100));
    const maxVal = Math.max(...vals, 100000);
    const lo = Math.floor(Math.log10(minVal));
    const hi = Math.ceil(Math.log10(maxVal * 1.2));
    const xOf = (i) => padL + (rows.length === 1 ? innerW / 2 : (i / (rows.length - 1)) * innerW);
    const yLog = (v) => {
      const t = (Math.log10(Math.max(1, v)) - lo) / Math.max(1, hi - lo);
      return padT + innerH * (1 - Math.max(0, Math.min(1, t)));
    };

    let svg = '<svg viewBox="0 0 ' + w + ' ' + h + '">';
    // Log decade grid lines
    for (let exp = lo; exp <= hi; exp++) {
      const v = Math.pow(10, exp);
      const gy = yLog(v);
      svg += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#262c3b" stroke-dasharray="3 3" />';
      svg += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" fill="#9aa4b8" font-size="10" text-anchor="end">' + esc(fmtCompact(v)) + '</text>';
    }
    // Act dividers (F7, F14, F21)
    rows.forEach((r, i) => {
      if (r.rowInAct === 6) {
        const bx = xOf(i);
        svg += '<line x1="' + bx.toFixed(1) + '" y1="' + padT + '" x2="' + bx.toFixed(1) + '" y2="' + (h - padB) + '" stroke="rgba(245,184,0,0.3)" stroke-dasharray="4 4" />';
        svg += '<text x="' + bx.toFixed(1) + '" y="' + (padT - 8) + '" fill="#f5b800" font-size="10" font-weight="700" text-anchor="middle">A' + r.act + ' BOSS</text>';
      }
    });
    const polylineFor = (getter, color, width, dash) => {
      let seg = '', open = false;
      rows.forEach((r, i) => {
        const v = getter(r);
        if (v && v > 0) {
          seg += (open ? 'L' : 'M') + xOf(i).toFixed(1) + ',' + yLog(v).toFixed(1);
          open = true;
        } else {
          open = false;
        }
      });
      if (!seg) return '';
      return '<path d="' + seg + '" fill="none" stroke="' + color + '" stroke-width="' + width + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + ' />';
    };
    svg += polylineFor(r => r.expected1pHp, '#f0483e', 2.8, '');
    svg += polylineFor(r => r.playerDpmMedian, '#f5b800', 2.3, '');
    svg += polylineFor(r => r.peakHitMedian, '#c084fc', 2.1, '5 3');
    svg += polylineFor(r => r.dmgPerSetMedian, '#16aa98', 2.1, '');

    rows.forEach((r, i) => {
      const cx = xOf(i);
      const ey = yLog(r.expected1pHp);
      svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + ey.toFixed(1) + '" r="' + (r.nodeKind === 'boss' ? 4.8 : r.nodeKind === 'elite' ? 3.8 : 2.8) + '" fill="#f0483e"><title>' + esc(r.label + ' Target 1P HP: ' + fmt(r.expected1pHp) + ' (' + r.expectedTimerSec + 's)') + '</title></circle>';
      if (r.observedFoeHpMedian && r.observedFoeHpMedian > 0) {
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + yLog(r.observedFoeHpMedian).toFixed(1) + '" r="4" fill="none" stroke="#e7ebf4" stroke-width="1.5"><title>' + esc(r.label + ' Observed HP: ' + fmt(r.observedFoeHpMedian) + ' (n=' + r.fights + ')') + '</title></circle>';
      }
      if (r.playerDpmMedian && r.playerDpmMedian > 0) {
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + yLog(r.playerDpmMedian).toFixed(1) + '" r="3.4" fill="#f5b800"><title>' + esc(r.label + ' Player DPM: ' + fmt(r.playerDpmMedian)) + '</title></circle>';
      }
      if (r.dmgPerSetMedian && r.dmgPerSetMedian > 0) {
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + yLog(r.dmgPerSetMedian).toFixed(1) + '" r="3" fill="#16aa98"><title>' + esc(r.label + ' Dmg/Set: ' + fmt(r.dmgPerSetMedian, 1)) + '</title></circle>';
      }
      if (r.peakHitMedian && r.peakHitMedian > 0) {
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + yLog(r.peakHitMedian).toFixed(1) + '" r="3" fill="#c084fc"><title>' + esc(r.label + ' Peak Hit Med: ' + fmt(r.peakHitMedian) + ' (P90 ' + fmt(r.peakHitP90) + ')') + '</title></circle>';
      }
      if (r.floor === 1 || r.rowInAct === 4 || r.rowInAct === 6 || r.floor % 3 === 0) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (h - 16) + '" fill="#9aa4b8" font-size="10" text-anchor="middle">F' + r.floor + '</text>';
      }
    });
    svg += '</svg>';
    return svg;
  };

  const buildSetsBandSvg = (rows) => {
    const w = 960, h = 155, padL = 66, padR = 26, padT = 20, padB = 30;
    const innerW = w - padL - padR, innerH = h - padT - padB;
    const maxSets = Math.max(20, ...rows.map(r => r.setsMedian || 0));
    const xOf = (i) => padL + (rows.length === 1 ? innerW / 2 : (i / (rows.length - 1)) * innerW);
    const yOf = (s) => padT + innerH * (1 - Math.min(1, s / maxSets));
    let svg = '<svg viewBox="0 0 ' + w + ' ' + h + '">';
    // Target 8-14 Sets climax band
    const bandTop = yOf(14), bandBot = yOf(8);
    svg += '<rect x="' + padL + '" y="' + bandTop.toFixed(1) + '" width="' + innerW + '" height="' + (bandBot - bandTop).toFixed(1) + '" fill="rgba(74,222,128,0.14)" />';
    svg += '<text x="' + (padL + 6) + '" y="' + (bandTop + 12).toFixed(1) + '" fill="#4ade80" font-size="10" font-weight="700">Target Climax Band: 8–14 Sets</text>';
    [0, 4, 8, 14, 20].forEach(t => {
      if (t > maxSets) return;
      const gy = yOf(t);
      svg += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#262c3b" stroke-dasharray="2 3" />';
      svg += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" fill="#9aa4b8" font-size="10" text-anchor="end">' + t + '</text>';
    });
    rows.forEach((r, i) => {
      const cx = xOf(i);
      if (r.setsMedian !== null && r.setsMedian > 0) {
        const cy = yOf(r.setsMedian);
        const col = r.setsMedian < 6 ? '#38bdf8' : r.setsMedian > 16 ? '#fb923c' : '#4ade80';
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.2" fill="' + col + '"><title>' + esc(r.label + ': Median ' + r.setsMedian.toFixed(1) + ' Sets (' + pct(r.timeUsedPctMedian, 0) + ' clock)') + '</title></circle>';
      }
      if (r.floor === 1 || r.rowInAct === 4 || r.rowInAct === 6 || r.floor % 3 === 0) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (h - 10) + '" fill="#9aa4b8" font-size="10" text-anchor="middle">F' + r.floor + '</text>';
      }
    });
    svg += '</svg>';
    return svg;
  };

  el.innerHTML = \`
    <div class="card">
      <h2>In-Battle Scaling Curve (Set 1 &rarr; Set N)</h2>
      <p class="sub">Tracks turn-by-turn damage, P25&ndash;P75 spread, effective &times;Multiplier ramp, and Q4/Q1 slope across replayed fights.</p>
      <div class="controls">
        <label>Cohort: <select id="sc-slice-sel">\${scalingSlices.length ? scalingSlices.map(s => '<option value="' + esc(s.key) + '">' + esc(s.label) + ' (' + s.fights + ' fights)</option>').join('') : '<option value="">No replayed fights</option>'}</select></label>
        <label><input type="checkbox" id="sc-log-toggle" /> Log Y-Axis</label>
      </div>
      <div class="kpi-grid" id="sc-kpis"></div>
      <div id="sc-svg-wrap"></div>
      <div id="sc-table-wrap" style="margin-top:12px"></div>
    </div>
    <div class="card">
      <h2>Across-Summit Floor-by-Floor Ascension Curve (Log Scale: Floor 1 &rarr; Floor \${R.summitAscensionCurve.length ? R.summitAscensionCurve[R.summitAscensionCurve.length - 1].floor : 21})</h2>
      <p class="sub">Canonical 1P exponential Enemy HP curve (105 &rarr; 1.05K &rarr; 9.6K &rarr; 62K &rarr; 3.5&times;/Endless Act) overlaid with observed Player DPM, Damage per Set, and Peak Hit.</p>
      <div class="legend">
        <div class="legend-item"><span class="swatch" style="background:#f0483e"></span>Target 1P Enemy HP</div>
        <div class="legend-item"><span class="swatch" style="background:transparent;border:2px solid #e7ebf4"></span>Observed Enemy HP</div>
        <div class="legend-item"><span class="swatch" style="background:#f5b800"></span>Player DPM (Med)</div>
        <div class="legend-item"><span class="swatch" style="background:#16aa98"></span>Dmg / Set (Med)</div>
        <div class="legend-item"><span class="swatch" style="background:#c084fc"></span>Peak Hit (Med)</div>
      </div>
      \${buildSummitLogSvg(R.summitAscensionCurve)}
      <h3>Summit Climax Pacing: Median Sets per Floor (Target: 8&ndash;14 Sets)</h3>
      \${buildSetsBandSvg(R.summitAscensionCurve)}
      <table style="margin-top:12px">
        <thead><tr><th>Floor</th><th>Tier</th><th class="num">Target 1P HP</th><th class="num">Obs HP</th><th class="num">Timer</th><th class="num">Fights</th><th class="num">Req DPM</th><th class="num">Player DPM</th><th class="num">Dmg / Set</th><th class="num">Peak Hit (P50 / P90)</th><th class="num">Med Sets</th><th class="num">Time %</th><th class="num">Q4/Q1</th></tr></thead>
        <tbody>\${R.summitAscensionCurve.map(r => \`<tr>
          <td><b>F\${r.floor}</b></td><td>\${esc(r.label)}</td>
          <td class="num" style="color:#fca5a5"><b>\${fmtCompact(r.expected1pHp)}</b></td>
          <td class="num">\${fmtCompact(r.observedFoeHpMedian)}</td>
          <td class="num">\${r.expectedTimerSec}s</td>
          <td class="num">\${r.fights}</td>
          <td class="num">\${fmtCompact(r.requiredDpmMedian)}</td>
          <td class="num" style="color:#f5b800">\${fmtCompact(r.playerDpmMedian)}</td>
          <td class="num" style="color:#16aa98">\${fmtCompact(r.dmgPerSetMedian)}</td>
          <td class="num" style="color:#c084fc">\${r.peakHitMedian !== null ? fmtCompact(r.peakHitMedian) + ' / ' + fmtCompact(r.peakHitP90) : '—'}</td>
          <td class="num">\${fmt(r.setsMedian, 1)}</td>
          <td class="num">\${pct(r.timeUsedPctMedian, 0)}</td>
          <td class="num">\${rat(r.q4ToQ1Median)}</td>
        </tr>\`).join('')}</tbody>
      </table>
    </div>
  \`;

  const renderScaling = () => {
    const sel = document.getElementById('sc-slice-sel');
    const useLog = document.getElementById('sc-log-toggle').checked;
    const sl = scalingSlices.find(s => s.key === sel.value) || scalingSlices[0];
    if (!sl) {
      document.getElementById('sc-kpis').innerHTML = '';
      document.getElementById('sc-svg-wrap').innerHTML = '<div class="sub">No replayed fights available to chart Set-by-Set scaling.</div>';
      document.getElementById('sc-table-wrap').innerHTML = '';
      return;
    }
    document.getElementById('sc-kpis').innerHTML = \`
      <div class="card"><div class="kpi-label">MEDIAN Q4 / Q1 SLOPE</div><div class="kpi-val" style="color:#f5b800">\${rat(sl.medianQ4ToQ1)}</div><div class="kpi-hint">\${sl.fights} replayed fights</div></div>
      <div class="card"><div class="kpi-label">PEAK / SET 1 RATIO</div><div class="kpi-val" style="color:#c084fc">\${rat(sl.medianPeakToFirst)}</div><div class="kpi-hint">Climax hit vs opener</div></div>
      <div class="card"><div class="kpi-label">START &rarr; PEAK &times;MULT</div><div class="kpi-val" style="color:#38bdf8">\${sl.medianStartMult.toFixed(1)}&times; &rarr; \${sl.medianPeakMult.toFixed(1)}&times;</div><div class="kpi-hint">End-of-fight med: \${sl.medianEndMult.toFixed(1)}&times;</div></div>
      <div class="card"><div class="kpi-label">GROWTH / SET (OLS)</div><div class="kpi-val" style="color:#4ade80">\${rat(sl.medianPerSetGrowth)}</div><div class="kpi-hint">Geometric compounding/Set</div></div>
    \`;
    document.getElementById('sc-svg-wrap').innerHTML = buildInBattleSvg(sl, useLog);
    document.getElementById('sc-table-wrap').innerHTML =
      '<table><thead><tr><th>Set #</th><th class="num">Fights</th><th class="num">P25 Dmg</th><th class="num">Median Dmg</th><th class="num">P75 Dmg</th><th class="num">Median ×Mult</th><th class="num">Scaling Share %</th></tr></thead><tbody>' +
      sl.points.slice(0, 20).map(p =>
        '<tr><td><b>Set ' + p.setIndex + '</b></td><td class="num">' + p.fights + '</td><td class="num">' + fmt(p.p25Damage, 1) + '</td><td class="num" style="color:#f5b800"><b>' + fmt(p.medianDamage, 1) + '</b></td><td class="num">' + fmt(p.p75Damage, 1) + '</td><td class="num" style="color:#38bdf8">' + p.medianMult.toFixed(2) + '×</td><td class="num">' + pct(p.medianScalingSharePct) + '</td></tr>'
      ).join('') + '</tbody></table>';
  };
  document.getElementById('sc-slice-sel').onchange = renderScaling;
  document.getElementById('sc-log-toggle').onchange = renderScaling;
  renderScaling();
})();

// 3. ENEMY HP & TIME SLOTTED VS PLAYER DAMAGE
(() => {
  const el = document.getElementById('panel-hptime');
  const buildDpmSvg = (rows, title) => {
    const timed = rows.filter(r => r.requiredDpmMedian && r.requiredDpmMedian > 0);
    if (!timed.length) return '<div class="sub">No timed encounters.</div>';
    const w = 640, h = 230, padL = 56, padB = 42, padT = 24, padR = 20;
    const maxVal = Math.max(...timed.flatMap(r => [r.requiredDpmMedian || 0, r.actualDpmMedian || 0]), 100);
    const barW = Math.max(8, Math.min(28, (w - padL - padR) / timed.length / 2.4));
    const step = (w - padL - padR) / timed.length;
    const y = v => h - padB - (v / maxVal) * (h - padT - padB);
    let svg = '<svg viewBox="0 0 ' + w + ' ' + h + '">';
    svg += '<text x="' + padL + '" y="14" fill="#9aa4b8" font-size="11" font-weight="700">' + esc(title) + ' (Req DPM gray vs Actual DPM gold)</text>';
    timed.forEach((r, i) => {
      const x0 = padL + i * step + step * 0.15;
      const reqY = y(r.requiredDpmMedian || 0);
      const actY = y(r.actualDpmMedian || 0);
      svg += '<rect x="' + x0.toFixed(1) + '" y="' + reqY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + (h - padB - reqY).toFixed(1) + '" fill="#475569" rx="2"><title>' + esc(r.key + ' Req DPM: ' + fmt(r.requiredDpmMedian)) + '</title></rect>';
      svg += '<rect x="' + (x0 + barW + 2).toFixed(1) + '" y="' + actY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + (h - padB - actY).toFixed(1) + '" fill="#f5b800" rx="2"><title>' + esc(r.key + ' Actual DPM: ' + fmt(r.actualDpmMedian)) + '</title></rect>';
      svg += '<text x="' + (x0 + barW).toFixed(1) + '" y="' + (h - 24) + '" fill="#9aa4b8" font-size="9" text-anchor="middle">' + esc(r.key.replace(/^act/, 'A').replace(/-skirmish-/, ' Sk ').replace(/-elite-/, ' El ').replace(/-boss-/, ' Bs ')) + '</text>';
    });
    svg += '</svg>';
    return svg;
  };

  el.innerHTML = \`
    <div class="grid-2">
      <div class="card"><h2>Adventure Required vs Actual DPM</h2>\${buildDpmSvg(R.hpTimeAdventure, 'Adventure Timed Levels')}</div>
      <div class="card"><h2>Starfall Summit Required vs Actual DPM</h2>\${buildDpmSvg(R.hpTimeSpire, 'Summit Act × Node Tiers')}</div>
    </div>
    <div class="card">
      <h2>Adventure World Summary (Enemy HP &amp; Budget vs Player Damage)</h2>
      <table><thead><tr><th>World</th><th class="num">Fights</th><th class="num">KO %</th><th class="num">1★ TO %</th><th class="num">Foe HP</th><th class="num">Dur</th><th class="num">Time Used</th><th class="num">Req DPM</th><th class="num">Player DPM</th><th class="num">DPM / Req</th><th class="num">Dmg / HP</th><th class="num">Dmg / Set</th><th>Verdict</th></tr></thead>
      <tbody>\${R.hpTimeAdventureByWorld.map(r => \`<tr>
        <td><b>\${esc(r.label)}</b></td><td class="num">\${r.fights}</td><td class="num">\${pct(r.koPct, 0)}</td><td class="num">\${pct(r.timeoutPct, 0)}</td>
        <td class="num">\${fmt(r.foeMaxHpMedian)}</td><td class="num">\${r.durationSecMedian.toFixed(1)}s</td><td class="num">\${pct(r.timeUsedPctMedian, 0)}</td>
        <td class="num">\${fmt(r.requiredDpmMedian)}</td><td class="num">\${fmt(r.actualDpmMedian)}</td><td class="num"><b>\${rat(r.dpmRatioMedian)}</b></td>
        <td class="num">\${rat(r.dmgToHpRatioMedian)}</td><td class="num">\${fmt(r.dmgPerSetMedian, 1)}</td>
        <td><span class="\${verdictClass(r.verdict)}">\${esc(r.verdict === 'LOW_SAMPLE' ? 'LOW (' + r.rawVerdictHint + ')' : r.verdict)}</span></td>
      </tr>\`).join('')}</tbody></table>
    </div>
    <div class="card">
      <h2>Adventure Level-by-Level Pacing &amp; Budgets</h2>
      <table><thead><tr><th>Level</th><th class="num">Fights</th><th class="num">KO %</th><th class="num">1★ TO %</th><th class="num">Foe HP</th><th>Budget</th><th class="num">Dur</th><th class="num">Time %</th><th class="num">Req DPM</th><th class="num">Player DPM</th><th class="num">DPM / Req</th><th class="num">Sets Needed</th><th>Verdict</th></tr></thead>
      <tbody>\${R.hpTimeAdventure.map(r => \`<tr>
        <td><b>\${esc(r.label)}</b></td><td class="num">\${r.fights}</td><td class="num">\${pct(r.koPct, 0)}</td><td class="num">\${pct(r.timeoutPct, 0)}</td>
        <td class="num">\${fmt(r.foeMaxHpMedian)}</td><td>\${r.timeSlottedSec ? r.timeSlottedSec + 's' : r.movesSlotted ? r.movesSlotted + 'mv' : '—'}</td>
        <td class="num">\${r.durationSecMedian.toFixed(1)}s</td><td class="num">\${pct(r.timeUsedPctMedian, 0)}</td>
        <td class="num">\${fmt(r.requiredDpmMedian)}</td><td class="num">\${fmt(r.actualDpmMedian)}</td><td class="num"><b>\${rat(r.dpmRatioMedian)}</b></td>
        <td class="num">\${fmt(r.setsNeededMedian, 1)}</td><td><span class="\${verdictClass(r.verdict)}">\${esc(r.verdict === 'LOW_SAMPLE' ? 'LOW (' + r.rawVerdictHint + ')' : r.verdict)}</span></td>
      </tr>\`).join('')}</tbody></table>
    </div>
    <div class="card">
      <h2>Starfall Summit Tiers (Enemy HP &amp; Slotted Clock vs Player Damage)</h2>
      <table><thead><tr><th>Tier</th><th class="num">Fights</th><th class="num">KO %</th><th class="num">Foe HP</th><th class="num">Slotted</th><th class="num">Dur</th><th class="num">Time %</th><th class="num">Req DPM</th><th class="num">Player DPM</th><th class="num">DPM / Req</th><th class="num">Player Dmg</th><th class="num">Dmg / HP</th><th class="num">Dmg / Set</th><th>Verdict</th></tr></thead>
      <tbody>\${R.hpTimeSpire.map(r => \`<tr>
        <td><b>\${esc(r.label)}</b></td><td class="num">\${r.fights}</td><td class="num">\${pct(r.koPct, 0)}</td>
        <td class="num">\${fmt(r.foeMaxHpMedian)}</td><td class="num">\${r.timeSlottedSec ? r.timeSlottedSec + 's' : '—'}</td>
        <td class="num">\${r.durationSecMedian.toFixed(1)}s</td><td class="num">\${pct(r.timeUsedPctMedian, 0)}</td>
        <td class="num">\${fmt(r.requiredDpmMedian)}</td><td class="num">\${fmt(r.actualDpmMedian)}</td><td class="num"><b>\${rat(r.dpmRatioMedian)}</b></td>
        <td class="num">\${fmt(r.playerDmgMedian)}</td><td class="num">\${rat(r.dmgToHpRatioMedian)}</td><td class="num">\${fmt(r.dmgPerSetMedian, 1)}</td>
        <td><span class="\${verdictClass(r.verdict)}">\${esc(r.verdict === 'LOW_SAMPLE' ? 'LOW (' + r.rawVerdictHint + ')' : r.verdict)}</span></td>
      </tr>\`).join('')}</tbody></table>
    </div>
    \${R.coopDuos.length ? \`<div class="card">
      <h2>2P Co-Op Duo Split &amp; Carry Skew</h2>
      <table><thead><tr><th>Floor</th><th>Foe</th><th class="num">1.75× HP</th><th class="num">Clock</th><th class="num">Combined Dmg</th><th class="num">Dmg / HP</th><th class="num">Carry Skew</th><th>Lead Player</th><th>Partner</th></tr></thead>
      <tbody>\${R.coopDuos.map(d => \`<tr>
        <td>A\${d.spireAct}-F\${d.spireFloor} \${esc(d.spireNodeKind)}</td><td><b>\${esc(d.foe)}</b></td>
        <td class="num">\${fmt(d.foeMaxHp)}</td><td class="num">\${d.timeSlottedSec}s</td>
        <td class="num">\${fmt(d.combinedDamage)}</td><td class="num">\${rat(d.combinedDmgToHpRatio)}</td>
        <td class="num"><b>\${d.carrySkewRatio.toFixed(2)}×</b></td>
        <td>\${esc(d.players[0].playerCode + ' · ' + d.players[0].fighter + ': ' + fmt(d.players[0].damage) + ' (' + d.players[0].sharePct.toFixed(0) + '%)')}</td>
        <td>\${esc(d.players[1].playerCode + ' · ' + d.players[1].fighter + ': ' + fmt(d.players[1].damage) + ' (' + d.players[1].sharePct.toFixed(0) + '%)')}</td>
      </tr>\`).join('')}</tbody></table>
    </div>\` : ''}
  \`;
})();

// 4. ACROSS-THE-BOARD META
(() => {
  const el = document.getElementById('panel-meta');
  if (!M) {
    el.innerHTML = '<div class="card">Simulation artifacts not found.</div>';
    return;
  }
  el.innerHTML = \`
    <div class="card">
      <h2>Fighter Parity (Sim + Gauntlet + Live PostHog)</h2>
      <table><thead><tr><th>Fighter</th><th class="num">Adv Comp</th><th class="num">Human Gauntlet</th><th class="num">Summit Gauntlet</th><th class="num">Live Adv Fights (KO %)</th><th class="num">Live Summit Fights</th></tr></thead>
      <tbody>\${M.advFighters.map(f => \`<tr>
        <td><b>\${esc(f.name)}</b></td>
        <td class="num">\${f.powerMult.toFixed(2)}× (#\${f.rank})</td>
        <td class="num">\${f.humanMult ? f.humanMult.toFixed(2) + '×' : '—'}</td>
        <td class="num">\${f.spireMult ? f.spireMult.toFixed(2) + '×' : '—'}</td>
        <td class="num">\${f.liveAdvFights} (\${f.liveAdvKo !== null ? f.liveAdvKo + '%' : '—'})</td>
        <td class="num">\${f.liveSpireFights}</td>
      </tr>\`).join('')}</tbody></table>
    </div>
    <div class="card">
      <h2>Weapons Meta (64 Armory Weapons · 1.00× Weakest-Anchored)</h2>
      <div class="controls"><input type="search" id="meta-weapon-search" placeholder="Filter weapon..." /></div>
      <table id="meta-weapon-table"></table>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>Top 20 Evolutions (Composite)</h2>
        <table><thead><tr><th class="num">#</th><th>Evolution</th><th class="num">Power</th></tr></thead>
        <tbody>\${M.advEvolutionsTop.map(e => \`<tr><td class="num">\${e.rank}</td><td>\${esc(e.name)} <span class="sub">(\${esc(e.id)})</span></td><td class="num"><b>\${e.powerMult.toFixed(2)}×</b></td></tr>\`).join('')}</tbody></table>
      </div>
      <div class="card">
        <h2>Bottom 15 Evolutions (Composite)</h2>
        <table><thead><tr><th class="num">#</th><th>Evolution</th><th class="num">Power</th></tr></thead>
        <tbody>\${M.advEvolutionsBottom.map(e => \`<tr><td class="num">\${e.rank}</td><td>\${esc(e.name)} <span class="sub">(\${esc(e.id)})</span></td><td class="num"><b>\${e.powerMult.toFixed(2)}×</b></td></tr>\`).join('')}</tbody></table>
      </div>
    </div>
  \`;
  const renderWeapons = (q) => {
    const query = (q || '').trim().toLowerCase();
    const list = M.advWeapons.filter(w => !query || w.name.toLowerCase().includes(query) || w.id.toLowerCase().includes(query));
    document.getElementById('meta-weapon-table').innerHTML =
      '<thead><tr><th class="num">#</th><th>Weapon</th><th class="num">Adv Comp</th><th class="num">Human Gauntlet</th><th class="num">Summit</th><th class="num">Live Fights (KO %)</th></tr></thead><tbody>' +
      list.map(w => '<tr><td class="num">' + w.rank + '</td><td><b>' + esc(w.name) + '</b> <span class="sub">(' + esc(w.id) + ')</span></td><td class="num">' + w.powerMult.toFixed(2) + '×</td><td class="num">' + (w.humanMult ? w.humanMult.toFixed(2) + '× (#' + w.humanRank + ')' : '—') + '</td><td class="num">' + (M.spireWeapons.find(s => s.id === w.id)?.powerMult.toFixed(2) || '—') + '×</td><td class="num">' + w.liveFights + (w.liveKo !== null ? ' (' + w.liveKo + '%)' : '') + '</td></tr>').join('') +
      '</tbody>';
  };
  document.getElementById('meta-weapon-search').oninput = e => renderWeapons(e.target.value);
  renderWeapons('');
})();

// 5. GAME INSPECTOR
(() => {
  const el = document.getElementById('panel-games');
  el.innerHTML = \`
    <div class="card">
      <h2>Game-by-Game Inspector (Click a row to expand Point Attribution)</h2>
      <div class="controls">
        <select id="g-mode"><option value="all">All Modes</option><option value="adventure">Adventure</option><option value="spire">Starfall Summit</option></select>
        <select id="g-outcome"><option value="all">All Outcomes</option><option value="won">Won (KO)</option><option value="survived">Survived (1★ TO)</option><option value="lost">Lost</option><option value="left">Abandoned</option></select>
        <input type="search" id="g-q" placeholder="Filter foe, level, fighter, era, player..." />
      </div>
      <div id="g-table-wrap"></div>
    </div>
  \`;
  let openId = null;
  const render = () => {
    const mode = document.getElementById('g-mode').value;
    const outcome = document.getElementById('g-outcome').value;
    const q = document.getElementById('g-q').value.trim().toLowerCase();
    const list = R.fights.filter(f => {
      if (mode !== 'all' && f.mode !== mode) return false;
      if (outcome !== 'all' && f.outcome !== outcome) return false;
      if (q && ![f.levelId, f.foe, f.fighter, f.eraId, f.playerCode, f.weapons.join(' ')].join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
    const rowsHtml = list.map(f => {
      const detail = openId === f.fightId ? \`<tr><td colspan="12"><div class="drawer">
        <b>Loadout:</b> \${esc(f.weapons.join(', ') || 'None')} · <b>Evos Forged:</b> \${esc(f.evolutionsForged.join(', ') || 'None')}<br/>
        <b>Budget:</b> Foe HP \${fmt(f.foeMaxHp)} (\${fmt(f.foeHpLeft)} left) · Slotted \${f.timeSlottedSec ? f.timeSlottedSec + 's' : f.movesSlotted ? f.movesSlotted + ' moves' : 'Untimed'} · Used \${f.durationSec.toFixed(1)}s (\${pct(f.timeUsedPct !== null ? f.timeUsedPct * 100 : null)}) · DPM \${fmt(f.dpm)} / Req \${fmt(f.requiredDpm)} (\${rat(f.dpmRatio)})<br/>
        <b>4-Pillar Attribution (\${esc(f.attribution.fidelity)} · diff \${pct(f.attribution.replayDiffPct !== null ? f.attribution.replayDiffPct * 100 : null)}):</b>
        \${f.attribution.replayedDamage > 0
          ? DATA.fourPillarOrder.map(k => esc(DATA.fourPillarLabels[k]) + ': ' + fmt(f.attribution.fourPillarDamage?.[k] || 0, 1)).join(' · ') +
            (f.attribution.inBattleCurve?.setCount > 0
              ? '<br/><b>In-Battle Curve:</b> ' + f.attribution.inBattleCurve.setCount + ' Sets · Set 1: ' + fmt(f.attribution.inBattleCurve.firstSetDamage, 1) + ' &rarr; Peak: ' + fmt(f.attribution.inBattleCurve.peakSetDamage, 1) + ' (' + rat(f.attribution.inBattleCurve.peakToFirstRatio) + ') · Q4/Q1: ' + rat(f.attribution.inBattleCurve.q4ToQ1Ratio) + ' · Peak &times;Mult: ' + f.attribution.inBattleCurve.peakMult.toFixed(2) + '&times;'
              : '')
          : 'Telemetry only (Set Hit ' + fmt(f.setHitDamage) + ' / Triggered ' + fmt(f.triggeredDamage) + ')'}
      </div></td></tr>\` : '';
      return \`<tr class="clickable" data-fid="\${esc(f.fightId)}">
        <td>\${esc(f.timestampIso.slice(0,10))}</td>
        <td>\${esc(f.eraId)}</td>
        <td>\${esc(f.mode)}\${f.isCoop ? ' 2P' : ''}</td>
        <td><b>\${esc(f.levelId)}</b></td>
        <td>\${esc(f.foe)}</td>
        <td>\${esc(f.fighter)}</td>
        <td>\${esc(f.playerCode)}</td>
        <td><b>\${esc(f.outcome)}</b></td>
        <td class="num">\${fmt(f.damage)} / \${fmt(f.foeMaxHp)}</td>
        <td class="num">\${f.durationSec.toFixed(1)}s</td>
        <td class="num">\${fmt(f.dpm)} (\${rat(f.dpmRatio)})</td>
        <td>\${esc(f.attribution.fidelity)}</td>
      </tr>\` + detail;
    }).join('');
    document.getElementById('g-table-wrap').innerHTML =
      '<table><thead><tr><th>Date</th><th>Era</th><th>Mode</th><th>Level</th><th>Foe</th><th>Fighter</th><th>Player</th><th>Outcome</th><th class="num">Dmg / HP</th><th class="num">Dur</th><th class="num">DPM (Ratio)</th><th>Replay</th></tr></thead><tbody>' +
      rowsHtml + '</tbody></table>';
    document.querySelectorAll('#g-table-wrap tr[data-fid]').forEach(tr => {
      tr.onclick = () => {
        const fid = tr.getAttribute('data-fid');
        openId = openId === fid ? null : fid;
        render();
      };
    });
  };
  document.getElementById('g-mode').onchange = render;
  document.getElementById('g-outcome').onchange = render;
  document.getElementById('g-q').oninput = render;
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
    rawEvents = loadInputEvents(opts.inputPath);
    console.log(`[balance:posthog] Loaded ${rawEvents.length} events from ${opts.inputPath}`);
  } else {
    const minVersion =
      opts.era === 'all'
        ? '0.1.119'
        : opts.era === 'current'
          ? getMinValidVersion('all', undefined, opts.mode === 'all' ? undefined : opts.mode)
          : (getEraById(opts.era)?.minVersion ?? CURRENT_BALANCE_ERA.minVersion);

    console.log(
      `[balance:posthog] Fetching PostHog fight_ended + fight_rated (era=${opts.era}, minVer=${minVersion}, mode=${opts.mode}, replay=${opts.replay})...`
    );
    rawEvents = await fetchBalanceEventsFromPostHog({
      minVersion,
      includeDev: opts.includeDev,
      mode: opts.mode,
      includeRecording: opts.replay,
      includeSave: opts.replay,
      maxRows: 10_000,
    });
    console.log(`[balance:posthog] Fetched ${rawEvents.length} events.`);
  }

  const report = buildPostHogBalanceBreakdown(rawEvents, {
    eraScope: opts.era,
    includeDev: opts.includeDev,
    replayFights: opts.replay,
  });

  const meta = buildMetaSuite(rawEvents, opts.includeDev);

  if (opts.write) {
    fs.mkdirSync(path.dirname(opts.outHtml), { recursive: true });
    fs.mkdirSync(path.dirname(opts.outMd), { recursive: true });
    fs.writeFileSync(opts.outHtml, renderHtml(report, meta), 'utf8');
    fs.writeFileSync(opts.outMd, renderMarkdown(report, meta), 'utf8');
    console.log(`[balance:posthog] Wrote ${path.relative(ROOT_DIR, opts.outHtml)}`);
    console.log(`[balance:posthog] Wrote ${path.relative(ROOT_DIR, opts.outMd)}`);
  }

  console.log('');
  console.log('=== SUMMARY ===');
  for (const line of buildDiagnostics(report, meta)) {
    console.log(`- ${line}`);
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
