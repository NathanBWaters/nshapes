import React, { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { COLORS, RADIUS } from '@/utils/colors';
import { copyToClipboard } from '@/utils/clipboard';
import { sfx } from '@/audio';
import { loadBattleHistory } from '@/adventure/save';
import { CURRENT_BALANCE_ERA, CURRENT_BALANCE_ERA_ID } from '../balanceEras';
import {
  analyzeFights, generateSimulatedCohort, mergeLocalAnalyticsSources, parseAnalyticsImportJson,
  type AnalyticsDashboardReport, type FightMode, type NormalizedFightRow,
} from '../dashboardEngine';
import { POSTHOG_HOST, POSTHOG_PROJECT_ID } from '../config';
import { POSTHOG_DASHBOARDS } from '../posthogDashboards';
import {
  clearAnalyticsInspectorHistory, commitStagedEvent, flush, getAnalyticsInspectorState, setAnalyticsEnabled, type AnalyticsInspectorState,
} from '../posthog';
import { BalanceQuadrantChart, CampaignFunnelChart, RetentionChart, SegmentFunChart, STATUS_COLORS } from './DashboardCharts';

export type DashboardSource = 'local' | 'simulated' | 'import';
export type DashboardTab = 'overview' | 'funnel' | 'balance' | 'enjoyment' | 'posthog';
export type BalanceTabKey = 'weapons' | 'fighters' | 'evolutions';

const TABS: { id: DashboardTab; label: string; icon: IconName }[] = [
  { id: 'overview', label: 'Overview', icon: 'delapouite/chart' }, { id: 'funnel', label: 'Funnel', icon: 'lorc/field' },
  { id: 'balance', label: 'Balance', icon: 'lorc/crossed-swords' }, { id: 'enjoyment', label: 'Enjoyment', icon: 'delapouite/thumb-up' },
  { id: 'posthog', label: 'PostHog', icon: 'delapouite/pie-chart' },
];
const SOURCES: { id: DashboardSource; label: string }[] = [
  { id: 'local', label: 'Local Device' }, { id: 'simulated', label: '60-Player Cohort' }, { id: 'import', label: 'Import PostHog JSON' },
];
const MODES: { id: FightMode | 'all'; label: string }[] = [
  { id: 'all', label: 'All Modes' }, { id: 'adventure', label: 'Adventure' }, { id: 'spire', label: 'Summit' }, { id: 'lab', label: 'Lab' }, { id: 'classic', label: 'Classic' },
];
const BALANCE_CATS: { id: BalanceTabKey; label: string }[] = [
  { id: 'weapons', label: 'Weapons' }, { id: 'fighters', label: 'Fighters' }, { id: 'evolutions', label: 'Evolutions' },
];
const EVO_SLOTS = ['Evo A', 'Evo B', 'Evo C'] as const;

const fmtPct = (v: number | null, d = 0) => (v === null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(d)}%`);
const fmtDelta = (v: number | null) => (v === null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`);
const fmtDur = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60); return m > 0 ? `${m}m ${s % 60}s` : `${s}s`; };
const deltaColor = (d: number | null) => ((d ?? 0) >= 0.08 ? '#9A4400' : (d ?? 0) <= -0.08 ? '#A32018' : COLORS.slateCharcoal);

const KpiCard = ({ label, value, hint, accent }: { label: string; value: string; hint: string; accent?: string }) => (
  <View style={[styles.card, styles.kpiCard]}>
    <Text style={styles.kpiLabel}>{label}</Text>
    <Text style={[styles.kpiValue, accent ? { color: accent } : null]}>{value}</Text>
    <Text style={styles.meta}>{hint}</Text>
  </View>
);
const Pill = ({ bg, fg, label }: { bg: string; fg: string; label: string }) => (
  <View style={[styles.pill, { backgroundColor: bg }]}><Text style={[styles.pillText, { color: fg }]}>{label}</Text></View>
);
const FilterPill = ({ testID, label, active, onPress }: { testID: string; label: string; active?: boolean; onPress: () => void }) => (
  <TouchableOpacity testID={testID} style={[styles.subPill, active && styles.subPillActive]} onPress={() => { sfx('click'); onPress(); }}>
    <Text style={[styles.subPillText, active && styles.subPillTextActive]}>{label}</Text>
  </TouchableOpacity>
);
const SectionCard = ({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) => (
  <View style={styles.card}>
    <Text style={styles.cardTitle}>{title}</Text>
    {sub ? <Text style={styles.meta}>{sub}</Text> : null}
    {children}
  </View>
);
const DataRow = ({ left, leftSub, right, rightSub, rightColor }: { left: React.ReactNode; leftSub?: string; right: string; rightSub?: string; rightColor?: string }) => (
  <View style={styles.listRow}>
    <View style={styles.listMain}>
      {typeof left === 'string' ? <Text style={styles.strong}>{left}</Text> : left}
      {leftSub ? <Text style={styles.meta}>{leftSub}</Text> : null}
    </View>
    <View style={styles.listRight}>
      <Text style={[styles.strong, rightColor ? { color: rightColor } : null]}>{right}</Text>
      {rightSub ? <Text style={styles.meta}>{rightSub}</Text> : null}
    </View>
  </View>
);

function OverviewTab({ report, chartWidth }: { report: AnalyticsDashboardReport; chartWidth: number }) {
  const ci = report.funConfidenceInterval ? `95% CI ${fmtPct(report.funConfidenceInterval[0])}–${fmtPct(report.funConfidenceInterval[1])}` : 'Rate rounds to build CI';
  return (
    <View style={styles.stack} testID="analytics-panel-overview">
      <View style={styles.wrap10}>
        <KpiCard label="TOTAL FIGHTS" value={`${report.totalFights}`} hint={`${report.adventureFights} Adv · ${report.spireFights} Summit · ${report.labFights} Lab · ${report.freePlayFights} Free`} />
        <KpiCard label="PLAYERS / SESSIONS" value={`${report.uniquePlayers} / ${report.sessionsCount}`} hint={`${report.avgFightsPerSession.toFixed(1)} fights / session`} />
        <KpiCard label="DECIDED WIN RATE" value={fmtPct(report.overallWinRate, 1)} hint={`${fmtPct(report.abandonRate, 1)} abandon rate`} accent={COLORS.slateCharcoal} />
        <KpiCard label="FUN SCORE (👍)" value={fmtPct(report.overallFunRate, 1)} hint={`${report.funUpCount}👍 / ${report.funDownCount}👎 · ${ci}`} accent={COLORS.logicTeal} />
      </View>
      <RetentionChart data={report.retention} width={chartWidth} />
      <SectionCard title="Player Journey Funnel Stages" sub="Server-derived `$set` stage across anonymous `installId` cohorts">
        <View style={styles.wrap8}>
          {report.journeyBreakdown.map(st => (
            <View key={st.stage} style={styles.stageChip}>
              <Text style={styles.chipTag}>{st.stage.toUpperCase()}</Text>
              <Text style={styles.cardTitle}>{st.players} players</Text>
              <Text style={styles.stageMeta}>{st.fights} fights · {fmtPct(st.funRate)} fun</Text>
            </View>
          ))}
        </View>
      </SectionCard>
      <SectionCard title="Player Journey Inspector" sub={`Top ${Math.min(12, report.players.length)} players by recency (shareable playerCode)`}>
        {report.players.length === 0 ? <Text style={styles.empty}>No fights recorded yet.</Text> : report.players.slice(0, 12).map(p => (
          <DataRow key={p.distinctId} left={p.playerCode} leftSub={`${p.stage} · Peak ${p.highestLevelId} · ${p.daysActive}d active`} right={`${p.totalFights} fights`} rightSub={`Win ${fmtPct(p.winRate)} · Fun ${fmtPct(p.funRate)}`} />
        ))}
      </SectionCard>
    </View>
  );
}

function FunnelTab({ report, chartWidth }: { report: AnalyticsDashboardReport; chartWidth: number }) {
  const walls = useMemo(() => report.funnel.filter(r => r.attempts > 0).slice().sort((a, b) => b.churnWallScore - a.churnWallScore).slice(0, 3), [report.funnel]);
  return (
    <View style={styles.stack} testID="analytics-panel-funnel">
      <CampaignFunnelChart rows={report.funnel} width={chartWidth} />
      <SectionCard title="Top Churn Wall Alerts" sub="Composite score of drop-off %, abandon %, loss rate, low fun, and died-with-hints %">
        {walls.length === 0 ? <Text style={styles.empty}>No Adventure campaign attempts in this dataset.</Text> : walls.map(w => (
          <View key={w.levelId} style={styles.wallAlert}>
            <View style={styles.rowBetween}>
              <Text style={styles.strong}>{w.levelId} · {w.levelName}</Text>
              <Pill bg={w.churnWallScore >= 40 ? '#FFE1DE' : '#FFE6CE'} fg={w.churnWallScore >= 40 ? '#A32018' : '#9A4400'} label={`WALL ${Math.round(w.churnWallScore)}`} />
            </View>
            <Text style={styles.meta}>
              Win {fmtPct(w.winRate)} · Drop {fmtPct(w.nextLevelDropPct)} · Died w/ Hints {fmtPct(w.diedWithHintsPct)} · Fun {fmtPct(w.funRate)}{w.topNegativeTag ? ` · Top issue: ${w.topNegativeTag}` : ''}
            </Text>
          </View>
        ))}
      </SectionCard>
      <SectionCard title="Campaign Progression Table">
        {report.funnel.map(row => (
          <DataRow
            key={row.levelId}
            left={`${row.levelId} · ${row.levelName}`}
            leftSub={`Reached ${row.playersReached} (${fmtPct(row.funnelPct)}) · ${row.attempts} runs · ${row.attemptsPerClear !== null ? `${row.attemptsPerClear.toFixed(1)} tries/clear` : '0 clears'}`}
            right={`Win ${fmtPct(row.winRate)} · Fun ${fmtPct(row.funRate)}`}
            rightSub={`Abandon ${fmtPct(row.abandonRate)} · ${Math.round(row.avgDpm)} DPM`}
          />
        ))}
      </SectionCard>
    </View>
  );
}

function BalanceTab({ report, chartWidth }: { report: AnalyticsDashboardReport; chartWidth: number }) {
  const [category, setCategory] = useState<BalanceTabKey>('weapons');
  const [evoView, setEvoView] = useState<'grouped' | 'flat'>('grouped');
  const rows = report.balance[category], evoGroups = report.balance.evolutionsByWeapon;
  const showGrouped = category === 'evolutions' && evoView === 'grouped' && evoGroups.length > 0;

  return (
    <View style={styles.stack} testID="analytics-panel-balance">
      <View style={styles.wrap8}>
        {BALANCE_CATS.map(c => <FilterPill key={c.id} testID={`analytics-balance-${c.id}`} label={c.label} active={category === c.id} onPress={() => setCategory(c.id)} />)}
        {category === 'evolutions' && evoGroups.length > 0 && (
          <FilterPill testID="analytics-evo-view-toggle" label={evoView === 'grouped' ? 'View: By Weapon (A/B/C)' : 'View: Flat List'} onPress={() => setEvoView(p => (p === 'grouped' ? 'flat' : 'grouped'))} />
        )}
      </View>
      <BalanceQuadrantChart rows={rows} overallFunRate={report.overallFunRate} width={chartWidth} />
      <SectionCard
        title={`Simpson's-Paradox-Adjusted ${BALANCE_CATS.find(c => c.id === category)?.label} Balance`}
        sub={showGrouped ? 'Per-weapon 3-evolution breakdown (Evo A / Evo B / Evo C side-by-side)' : 'Adjusted Δ compares win rate vs expected win rate at each level/tier where it ran'}
      >
        {rows.length === 0 ? <Text style={styles.empty}>No items recorded in this category yet.</Text> : showGrouped ? evoGroups.map(grp => (
          <View key={grp.weaponId} style={styles.evoGroup} testID={`analytics-evo-group-${grp.weaponId}`}>
            <View style={styles.rowBetween}><Text style={styles.strong}>{grp.weaponName}</Text><Text style={styles.meta}>{grp.totalUsed} triggers</Text></View>
            <View style={styles.wrap8}>
              {grp.slots.map((slotRow, idx) => !slotRow ? (
                <View key={`${grp.weaponId}-${idx}`} style={[styles.evoSlot, styles.evoSlotEmpty]}><Text style={styles.chipTag}>{EVO_SLOTS[idx]}</Text><Text style={styles.meta}>No data</Text></View>
              ) : (
                <View key={slotRow.id} style={styles.evoSlot}>
                  <View style={styles.inlineTitle}><Text style={styles.chipTag}>{EVO_SLOTS[idx]}</Text><Pill bg={STATUS_COLORS[slotRow.status].bg} fg={STATUS_COLORS[slotRow.status].fg} label={STATUS_COLORS[slotRow.status].label} /></View>
                  <Text style={styles.evoName}>{slotRow.name}</Text>
                  <Text style={[styles.evoName, { color: deltaColor(slotRow.adjustedWinDelta) }]}>Δ {fmtDelta(slotRow.adjustedWinDelta)} · {Math.round(slotRow.avgDpm)} DPM</Text>
                  <Text style={styles.meta}>{slotRow.usedCount} runs · Win {fmtPct(slotRow.rawWinRate)} · Fun {fmtPct(slotRow.funRate)}</Text>
                </View>
              ))}
            </View>
          </View>
        )) : rows.map(row => {
          const st = STATUS_COLORS[row.status];
          return (
            <DataRow
              key={row.id}
              left={
                <View style={styles.inlineTitle}>
                  <Text style={styles.strong}>{row.name}</Text>
                  {row.weaponName && row.slotIndex !== undefined && <Pill bg={COLORS.paperBeige} fg={COLORS.slateCharcoal} label={`${row.weaponName} · ${EVO_SLOTS[row.slotIndex]}`} />}
                  <Pill bg={st.bg} fg={st.fg} label={st.label} />
                </View>
              }
              leftSub={`${row.usedCount} runs · Raw Win ${fmtPct(row.rawWinRate)}${row.offeredCount > 0 ? ` · Pick ${fmtPct(row.pickRate)} (${row.pickedOrBoughtCount}/${row.offeredCount})` : ''}`}
              right={`Δ ${fmtDelta(row.adjustedWinDelta)}`}
              rightColor={deltaColor(row.adjustedWinDelta)}
              rightSub={`Fun ${fmtPct(row.funRate)} · ${Math.round(row.avgDpm)} DPM`}
            />
          );
        })}
      </SectionCard>
    </View>
  );
}

function EnjoymentTab({ report, chartWidth }: { report: AnalyticsDashboardReport; chartWidth: number }) {
  const { enjoyment: e } = report;
  const gap = e.winFunRate !== null && e.lossFunRate !== null ? e.winFunRate - e.lossFunRate : null;
  return (
    <View style={styles.stack} testID="analytics-panel-enjoyment">
      <View style={styles.wrap10}>
        <KpiCard label="WIN VS LOSS FUN" value={`${fmtPct(e.winFunRate)} / ${fmtPct(e.lossFunRate)}`} hint={gap !== null ? `${fmtDelta(gap)} win/loss swing` : 'Need wins & losses'} accent={COLORS.logicTeal} />
        <KpiCard label="CLOSE CALL VS NORMAL" value={`${fmtPct(e.closeCallFunRate)} / ${fmtPct(e.normalFunRate)}`} hint="Tight finishes vs ordinary rounds" />
        <KpiCard label="FAST BOARD VS DROUGHT" value={`${fmtPct(e.fastBoardFunRate)} / ${fmtPct(e.droughtFunRate)}`} hint="<=12s drought vs >18s drought" accent={COLORS.impactOrange} />
        <KpiCard label="DIED WITH HINTS" value={fmtPct(e.diedWithHintsRate, 1)} hint="Losses while hints remained unused" accent={COLORS.impactRed} />
      </View>
      <SegmentFunChart segments={e.segments} width={chartWidth} />
      <SectionCard title="Player Feedback Reasons (Tags)" sub="1-tap chips tapped after 👍 or 👎">
        {e.tags.length === 0 ? <Text style={styles.empty}>No feedback tags collected yet.</Text> : e.tags.map(tag => (
          <View key={tag.tag} style={styles.tagRow}>
            <View style={styles.rowBetween}>
              <Text style={styles.strong}>{tag.polarity === 'up' ? '👍' : '👎'} {tag.label}</Text>
              <Text style={styles.meta}>{tag.count} ({(tag.sharePct * 100).toFixed(1)}%)</Text>
            </View>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${Math.min(100, Math.max(4, tag.sharePct * 100))}%`, backgroundColor: tag.polarity === 'up' ? COLORS.logicTeal : COLORS.impactRed }]} />
            </View>
          </View>
        ))}
      </SectionCard>
      <SectionCard title="Mode Breakdown">
        {e.modeBreakdown.map(m => (
          <View key={m.mode} style={styles.listRow}>
            <Text style={styles.strong}>{m.mode}</Text>
            <Text style={styles.meta}>{m.fights} fights · {fmtPct(m.funRate)} fun · {fmtDur(m.avgDurationMs)} avg</Text>
          </View>
        ))}
      </SectionCard>
    </View>
  );
}

function PostHogTab() {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  return (
    <View style={styles.stack} testID="analytics-panel-posthog">
      <SectionCard title="Minimal-Event PostHog Contract" sub={`Project ${POSTHOG_PROJECT_ID} · ${POSTHOG_HOST}`}>
        <Text style={styles.bodyCopy}>
          Normal gameplay sends only `app_opened` (on session/launch) and ONE wide `fight_ended` event per finished game.
          Thumbs up/down ratings and replay opens merge directly into the staged `fight_ended` event before flush; retrospective Camp edits fall back to `fight_rated`.
        </Text>
        <View style={styles.codeBlock}><Text style={styles.codeText}>POSTHOG_PERSONAL_API_KEY=... npm run analytics:posthog:sync</Text></View>
      </SectionCard>
      {POSTHOG_DASHBOARDS.map(dash => (
        <SectionCard key={dash.id} title={dash.name} sub={dash.description}>
          {dash.tiles.map(t => (
            <View key={t.id} style={styles.tileBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.strong}>{t.name}</Text>
                <TouchableOpacity testID={`analytics-copy-sql-${t.id}`} style={styles.smallBtn} onPress={() => { sfx('click'); void copyToClipboard(t.hogql).then(ok => { if (ok) setCopiedId(t.id); }); }}>
                  <Text style={styles.smallBtnText}>{copiedId === t.id ? 'Copied' : 'Copy HogQL'}</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.meta}>{t.description}</Text>
              <View style={styles.codeBlock}><Text style={styles.codeText} numberOfLines={4}>{t.hogql}</Text></View>
            </View>
          ))}
        </SectionCard>
      ))}
    </View>
  );
}

export default function AnalyticsDashboard({ initialSource = 'local', onBack }: { initialSource?: DashboardSource; onBack?: () => void }) {
  const { width } = useWindowDimensions();
  const [source, setSource] = useState<DashboardSource>(initialSource);
  const [tab, setTab] = useState<DashboardTab>('overview');
  const [eraScope, setEraScope] = useState<'all' | 'current'>('all');
  const [modeFilter, setModeFilter] = useState<FightMode | 'all'>('all');
  const [hygiene, setHygiene] = useState<'off' | 'prod_clean'>('off');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importedRows, setImportedRows] = useState<NormalizedFightRow[]>([]);
  const [inspector, setInspector] = useState<AnalyticsInspectorState>(() => getAnalyticsInspectorState());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const refresh = () => setInspector(getAnalyticsInspectorState());

  const rows = useMemo(() => (
    source === 'simulated' ? generateSimulatedCohort(20261115, 60)
      : source === 'import' ? importedRows
        : mergeLocalAnalyticsSources(inspector.localEvents, loadBattleHistory(), { distinctId: inspector.distinctId, playerCode: inspector.playerCode })
  ), [source, importedRows, inspector.localEvents, inspector.distinctId, inspector.playerCode]);

  const report = useMemo(() => analyzeFights(rows, { eraScope, modeFilter, hygiene }), [rows, eraScope, modeFilter, hygiene]);
  const chartWidth = Math.max(260, Math.min(760, width - 56));
  const audit = report.filterAudit, droppedTotal = audit.inputCount - audit.keptCount;
  const auditDrops = useMemo(() => (
    [[audit.droppedByVersion, 'stale ver'], [audit.droppedByEnv, 'dev/non-prod'], [audit.droppedByMode, 'other mode'],
     [audit.droppedByPractice, 'practice'], [audit.droppedByTailwind, 'tailwind'], [audit.droppedByBug, 'bug-tagged'],
     [audit.droppedByShort, 'short'], [audit.droppedByCoached, 'tutorial/coached']] as const
  ).filter(([n]) => n > 0).map(([n, l]) => `${n} ${l}`).join(' · '), [audit]);

  const handleApplyImport = () => {
    sfx('click');
    const parsed = parseAnalyticsImportJson(importText);
    if (parsed.error) { setImportError(parsed.error); return; }
    setImportError(null); setImportedRows(parsed.rows); setSource('import');
    setStatusMsg(`Loaded ${parsed.rows.length} fight rows`);
  };

  return (
    <SafeAreaView style={styles.screen} testID="analytics-dashboard-root">
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.container}>
          <View style={styles.topHeader}>
            <View style={styles.topLeft}>
              {onBack && (
                <TouchableOpacity testID="analytics-back" style={[styles.btn2, styles.backBtn]} onPress={() => { sfx('click'); onBack(); }}>
                  <Icon name="ui/back-arrow" size={16} color={COLORS.slateCharcoal} noShadow />
                  <Text style={styles.backText}>Back</Text>
                </TouchableOpacity>
              )}
              <View style={styles.titleBlock}>
                <View style={styles.inlineTitle}><Icon name="delapouite/chart" size={22} color={COLORS.slateCharcoal} /><Text style={styles.pageTitle}>TrioEvo Game Analytics</Text></View>
                <Text style={styles.pageSub}>PostHog #{POSTHOG_PROJECT_ID} · Era {CURRENT_BALANCE_ERA_ID} (v{CURRENT_BALANCE_ERA.minVersion}+) · Stage: {inspector.journeyStage} · {inspector.playerCode}</Text>
              </View>
            </View>
            <View style={styles.wrap8}>
              <TouchableOpacity
                testID="analytics-toggle-tracking"
                style={[styles.badgeBtn, { backgroundColor: inspector.optedOut ? '#FFE1DE' : '#DCF5F2' }]}
                onPress={() => { sfx('click'); const next = inspector.optedOut; setAnalyticsEnabled(next); refresh(); setStatusMsg(next ? 'Analytics enabled' : 'Analytics paused'); }}
              >
                <Text style={styles.smallBtnText}>{inspector.optedOut ? 'Tracking: Off' : 'Tracking: On'}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="analytics-flush-btn" style={styles.smallBtn} onPress={() => { sfx('click'); commitStagedEvent('manual_flush', false); void flush().then(() => { refresh(); setStatusMsg('Flushed queue'); }); }}>
                <Text style={styles.smallBtnText}>Flush ({inspector.queuedCount}{inspector.stagedFightId ? '+1' : ''})</Text>
              </TouchableOpacity>
            </View>
          </View>

          {statusMsg && (
            <View style={styles.statusBanner}>
              <Text style={styles.statusText}>{statusMsg}</Text>
              {source === 'local' && inspector.localEvents.length > 0 && (
                <TouchableOpacity onPress={() => { sfx('click'); clearAnalyticsInspectorHistory(); refresh(); setStatusMsg('Cleared inspector buffer'); }}>
                  <Text style={styles.clearLink}>Clear local buffer</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={styles.wrap8}>
            {SOURCES.map(item => (
              <TouchableOpacity key={item.id} testID={`analytics-source-${item.id}`} style={[styles.btn2, styles.sourceBtn, source === item.id && styles.activeYellow]} onPress={() => { sfx('click'); setSource(item.id); if (item.id === 'local') refresh(); }}>
                <Text style={[styles.sourceBtnText, source === item.id && styles.activeDarkText]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.filterBar}>
            <FilterPill testID="analytics-era-all" label="All Eras" active={eraScope === 'all'} onPress={() => setEraScope('all')} />
            <FilterPill testID="analytics-era-current" label={`${CURRENT_BALANCE_ERA_ID} (v${CURRENT_BALANCE_ERA.minVersion}+)`} active={eraScope === 'current'} onPress={() => setEraScope('current')} />
            {MODES.map(m => <FilterPill key={m.id} testID={`analytics-mode-${m.id}`} label={m.label} active={modeFilter === m.id} onPress={() => setModeFilter(m.id)} />)}
            <FilterPill testID="analytics-hygiene-toggle" label={hygiene === 'prod_clean' ? 'Prod Clean: ON' : 'Prod Clean: OFF'} active={hygiene === 'prod_clean'} onPress={() => setHygiene(p => (p === 'off' ? 'prod_clean' : 'off'))} />
          </View>

          {droppedTotal > 0 && (
            <View style={styles.auditBanner} testID="analytics-audit-summary">
              <Text style={styles.auditText}>Filtered {audit.keptCount}/{audit.inputCount} fights{audit.activeMinVersion ? ` (v${audit.activeMinVersion}+)` : ''}{auditDrops ? ` · Excluded: ${auditDrops}` : ''}</Text>
            </View>
          )}

          {source === 'import' && (
            <SectionCard title="Paste PostHog JSON / HogQL Export" sub="Accepts JSON arrays, NDJSON lines, or PostHog `{ results: [...] }` exports">
              <TextInput testID="analytics-import-input" style={styles.importInput} value={importText} onChangeText={setImportText} multiline placeholder='[{"event":"fight_ended","distinct_id":"...","properties":{...}}]' placeholderTextColor="#9A9389" />
              {importError && <Text style={styles.errorText}>{importError}</Text>}
              <View style={styles.importActions}>
                <TouchableOpacity testID="analytics-import-apply" style={[styles.btn2, styles.primaryBtn]} onPress={handleApplyImport}>
                  <Text style={styles.primaryBtnText}>Parse & Analyze JSON</Text>
                </TouchableOpacity>
              </View>
            </SectionCard>
          )}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBar}>
            {TABS.map(t => (
              <TouchableOpacity key={t.id} testID={`analytics-tab-${t.id}`} style={[styles.tabBtn, tab === t.id && styles.activeYellow]} onPress={() => { sfx('click'); setTab(t.id); }}>
                <Icon name={t.icon} size={15} color={tab === t.id ? COLORS.slateCharcoal : '#6E685F'} />
                <Text style={[styles.tabLabel, tab === t.id && styles.activeDarkText]}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {tab === 'overview' && <OverviewTab report={report} chartWidth={chartWidth} />}
          {tab === 'funnel' && <FunnelTab report={report} chartWidth={chartWidth} />}
          {tab === 'balance' && <BalanceTab report={report} chartWidth={chartWidth} />}
          {tab === 'enjoyment' && <EnjoymentTab report={report} chartWidth={chartWidth} />}
          {tab === 'posthog' && <PostHogTab />}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.paperBeige },
  scrollContent: { padding: 16, paddingBottom: 40, alignItems: 'center' },
  container: { width: '100%', maxWidth: 820, gap: 12 },
  stack: { gap: 12 },
  wrap8: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  wrap10: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  inlineTitle: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  topHeader: { backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.module, borderWidth: 2, borderColor: COLORS.slateCharcoal, padding: 14, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  topLeft: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  btn2: { borderRadius: RADIUS.button, borderWidth: 2, borderColor: COLORS.slateCharcoal },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: COLORS.paperBeige },
  backText: { fontSize: 12, fontWeight: '700', color: COLORS.slateCharcoal },
  titleBlock: { gap: 2, flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  pageTitle: { fontSize: 18, fontWeight: '900', color: COLORS.slateCharcoal, flexShrink: 1 },
  pageSub: { fontSize: 11, color: '#6E685F', fontWeight: '600', flexShrink: 1 },
  badgeBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.actionYellow },
  smallBtnText: { fontSize: 11, fontWeight: '800', color: COLORS.slateCharcoal },
  statusBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.button, backgroundColor: '#E8F7F5', borderWidth: 1, borderColor: COLORS.logicTeal },
  statusText: { fontSize: 12, fontWeight: '700', color: '#0B6B5F' },
  clearLink: { fontSize: 12, fontWeight: '700', color: COLORS.slateCharcoal, textDecorationLine: 'underline' },
  filterBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  auditBanner: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: RADIUS.button, backgroundColor: '#FFF5E0', borderWidth: 1, borderColor: '#D69A32' },
  auditText: { fontSize: 11, fontWeight: '700', color: '#7A4E00' },
  sourceBtn: { paddingHorizontal: 12, paddingVertical: 8, backgroundColor: COLORS.canvasWhite },
  sourceBtnText: { fontSize: 12, fontWeight: '700', color: '#5B554D' },
  activeYellow: { backgroundColor: COLORS.actionYellow },
  activeDarkText: { color: COLORS.slateCharcoal, fontWeight: '900' },
  tabBar: { gap: 8, paddingVertical: 2 },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: RADIUS.module, borderWidth: 2, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.canvasWhite },
  tabLabel: { fontSize: 13, fontWeight: '700', color: '#6E685F' },
  card: { backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.module, borderWidth: 2, borderColor: COLORS.slateCharcoal, padding: 12, gap: 8 },
  kpiCard: { flexGrow: 1, flexBasis: 165, gap: 4 },
  kpiLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, color: '#6E685F' },
  kpiValue: { fontSize: 21, fontWeight: '900', color: COLORS.slateCharcoal },
  cardTitle: { fontSize: 14, fontWeight: '800', color: COLORS.slateCharcoal },
  strong: { fontSize: 13, fontWeight: '800', color: COLORS.slateCharcoal },
  meta: { fontSize: 11, color: '#6E685F' },
  stageChip: { flexGrow: 1, flexBasis: 125, backgroundColor: COLORS.paperBeige, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, padding: 8, gap: 2 },
  chipTag: { fontSize: 10, fontWeight: '900', color: COLORS.slateCharcoal, letterSpacing: 0.4 },
  stageMeta: { fontSize: 10, color: '#6E685F' },
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: '#ECE7DF' },
  listMain: { flex: 1, gap: 2 },
  listRight: { alignItems: 'flex-end', gap: 2 },
  pill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  pillText: { fontSize: 10, fontWeight: '900' },
  wallAlert: { padding: 9, borderRadius: RADIUS.button, backgroundColor: '#FFF7F4', borderWidth: 1, borderColor: '#F3B4AA', gap: 4 },
  subPill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.canvasWhite },
  subPillActive: { backgroundColor: COLORS.slateCharcoal },
  subPillText: { fontSize: 12, fontWeight: '700', color: COLORS.slateCharcoal },
  subPillTextActive: { color: COLORS.canvasWhite },
  tagRow: { gap: 4, paddingVertical: 4 },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: COLORS.paperBeige, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  tileBox: { paddingTop: 8, borderTopWidth: 1, borderTopColor: '#ECE7DF', gap: 5 },
  bodyCopy: { fontSize: 12, lineHeight: 17, color: COLORS.slateCharcoal },
  codeBlock: { backgroundColor: COLORS.deepOnyx, borderRadius: RADIUS.button, padding: 9 },
  codeText: { fontSize: 11, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, color: COLORS.actionYellow },
  importInput: { minHeight: 88, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, borderRadius: RADIUS.button, padding: 10, fontSize: 12, color: COLORS.slateCharcoal, backgroundColor: '#FAF7F2', textAlignVertical: 'top' },
  importActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  primaryBtn: { backgroundColor: COLORS.actionYellow, paddingHorizontal: 14, paddingVertical: 8 },
  primaryBtnText: { fontSize: 12, fontWeight: '900', color: COLORS.slateCharcoal },
  errorText: { fontSize: 12, fontWeight: '700', color: COLORS.impactRed },
  empty: { fontSize: 12, color: '#6E685F', paddingVertical: 8 },
  evoGroup: { borderTopWidth: 1, borderTopColor: '#ECE7DF', paddingTop: 9, gap: 6 },
  evoSlot: { flexGrow: 1, flexBasis: 200, backgroundColor: COLORS.paperBeige, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, padding: 8, gap: 3 },
  evoSlotEmpty: { opacity: 0.55 },
  evoName: { fontSize: 12, fontWeight: '800', color: COLORS.slateCharcoal },
});
