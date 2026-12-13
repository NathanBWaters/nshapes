/**
 * Live 31-Node Synergy Graph Studio (`/dev/synergy`).
 */
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { COLORS } from '@/utils/colors';
import { COOP_SYNERGY_ATTR_IDS } from '@/coop/protocol';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '../data/armory';
import {
  SYNERGY_ATTR_IDS, SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, WEAPON_SYNERGY_PROFILES,
  beltSynergyOverlap, expandFilterGroups, weaponSynergyAttrs,
} from '../data/synergy';
import { auditSynergyGraph, SYNERGY_LINT_LIMITS } from '../data/synergyAudit';
import { WEAPON_EVOLUTIONS } from '../data/weaponEvolutions';
import { isSynergyGroupActive, matchArmoryWeaponSynergies } from '../loadout';
import { SYNERGY_EDGE_ROLE_META } from '../ui/synergyMeta';
import type { SynergyAttrId, SynergyEdgeRole, SynergyFilterGroupId } from '../types';
import { EvoRichText } from './EvoRichText';

type StudioTab = 'graph' | 'scorecard' | 'armory';
type RoleFilter = 'all' | SynergyEdgeRole;

const INK = COLORS.slateCharcoal;
const PAPER = '#FAF6EE';
const CARD_BG = '#FFFFFF';
const BORDER = '#D8CFC0';
const CORE_NODE_COUNT = 20;
const GRAPH_SIZE = 420;
const GRAPH_C = GRAPH_SIZE / 2;
const GRAPH_R = 166;
const HIT_R = 16;

const nodePosition = (index: number, total: number) => {
  const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: GRAPH_C + c * GRAPH_R, y: GRAPH_C + s * GRAPH_R, lx: GRAPH_C + c * (GRAPH_R + 24), ly: GRAPH_C + s * (GRAPH_R + 24) };
};

const ColoredChip: React.FC<{
  active: boolean; color: string; paleBg: string; label: string; icon?: IconName; testID?: string; onPress: () => void;
}> = ({ active, color, paleBg, label, icon, testID, onPress }) => (
  <TouchableOpacity testID={testID} onPress={onPress} style={[icon ? st.nodeChip : st.smallChip, { backgroundColor: active ? color : paleBg, borderColor: color }]}>
    {icon && <Icon name={icon} size={13} color={active ? '#FFFFFF' : color} noShadow />}
    <Text style={[icon ? st.nodeChipText : st.smallChipText, { color: active ? '#FFFFFF' : INK }]}>{label}</Text>
  </TouchableOpacity>
);

export default function SynergyGraphStudio({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<StudioTab>('graph');
  const [selectedNode, setSelectedNode] = useState<SynergyAttrId>('destruction');
  const [pairedNode, setPairedNode] = useState<SynergyAttrId | null>(null);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [selectedFilters, setSelectedFilters] = useState<(SynergyFilterGroupId | SynergyAttrId)[]>([]);
  const [matchMode, setMatchMode] = useState<'all' | 'any'>('all');
  const [search, setSearch] = useState('');
  const [beltIds, setBeltIds] = useState<string[]>(['blast-powder', 'flint-spark', 'cascade-core', 'field-stone', 'mending-charm']);

  const audit = useMemo(() => auditSynergyGraph(), []);
  const coopInSync = COOP_SYNERGY_ATTR_IDS.length === SYNERGY_ATTR_IDS.length
    && COOP_SYNERGY_ATTR_IDS.every((id, idx) => id === SYNERGY_ATTR_IDS[idx]);
  const nodePositions = useMemo(() => Object.fromEntries(
    SYNERGY_ATTR_IDS.map((id, idx) => [id, nodePosition(idx, SYNERGY_ATTR_IDS.length)])
  ) as Record<SynergyAttrId, ReturnType<typeof nodePosition>>, []);

  const activeNodeMeta = SYNERGY_ATTR_META[selectedNode];
  const activeScore = audit.scorecards[selectedNode];
  const activeEdges = useMemo(() => audit.edges.filter(e => e.a === selectedNode || e.b === selectedNode), [audit.edges, selectedNode]);
  const neighborEdges = useMemo(
    () => activeEdges
      .map(e => ({ other: e.a === selectedNode ? e.b : e.a, weight: e.weight, items: e.items }))
      .sort((x, y) => y.weight - x.weight || x.other.localeCompare(y.other)),
    [activeEdges, selectedNode]
  );

  const inspectedItems = useMemo(() => {
    const baseList = pairedNode
      ? (activeEdges.find(e => (e.a === selectedNode && e.b === pairedNode) || (e.b === selectedNode && e.a === pairedNode))?.items ?? [])
      : (audit.itemsByNode[selectedNode] ?? []);
    return roleFilter === 'all' ? baseList : baseList.filter(item => item.rolesForNode(selectedNode).includes(roleFilter));
  }, [activeEdges, audit.itemsByNode, pairedNode, roleFilter, selectedNode]);

  const allEvoIds = useMemo(() => new Set(WEAPON_EVOLUTIONS.map(e => e.id)), []);
  const expandedGroups = useMemo(() => SYNERGY_FILTER_GROUPS.filter(g => g.expandable && isSynergyGroupActive(selectedFilters, g.id)), [selectedFilters]);

  const filteredWeapons = useMemo(() => {
    const q = search.trim().toLowerCase();
    const expanded = expandFilterGroups(selectedFilters);
    return ALL_ARMORY_WEAPON_IDS.map(id => ({
      id, base: armoryBaseWeapon(id), profile: WEAPON_SYNERGY_PROFILES[id],
      evos: WEAPON_EVOLUTIONS.filter(e => e.weaponId === id),
      match: matchArmoryWeaponSynergies(id, expanded, matchMode, allEvoIds, beltIds),
    })).filter(({ id, base, evos, match }) => (selectedFilters.length === 0 || match.matches)
      && (!q || `${id} ${base?.name ?? ''} ${base?.description ?? ''} ${evos.map(e => `${e.name} ${e.tagline}`).join(' ')}`.toLowerCase().includes(q)));
  }, [allEvoIds, beltIds, matchMode, search, selectedFilters]);

  const beltSharedNodes = useMemo(() => {
    const counts = new Map<SynergyAttrId, number>();
    for (const wid of beltIds) for (const a of weaponSynergyAttrs(wid, beltIds)) counts.set(a, (counts.get(a) ?? 0) + 1);
    return [...counts.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [beltIds]);

  const toggleFilter = (key: SynergyFilterGroupId | SynergyAttrId) =>
    setSelectedFilters(prev => (prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key]));
  const toggleBeltWeapon = (wid: string) =>
    setBeltIds(prev => (prev.includes(wid) ? prev.filter(id => id !== wid) : prev.length >= 6 ? prev : [...prev, wid]));

  const healthBadges: readonly { ok: boolean | null; text: string }[] = [
    { ok: audit.passingNodes === audit.totalNodes, text: `${audit.passingNodes}/${audit.totalNodes} Nodes PASS` },
    { ok: audit.honestyIssues.length === 0, text: `Honesty: ${audit.honestyIssues.length === 0 ? '100% Verified' : `${audit.honestyIssues.length} Issues`}` },
    { ok: coopInSync, text: `Solo / Co-Op: ${COOP_SYNERGY_ATTR_IDS.length}/${SYNERGY_ATTR_IDS.length}` },
    { ok: null, text: `Workhorses: ${audit.workhorseCount}/${SYNERGY_LINT_LIMITS.maxWorkhorses}` },
  ];

  return (
    <View style={st.root} testID="dev-synergy-studio">
      <View style={st.header}>
        <TouchableOpacity testID="dev-synergy-back" onPress={onBack} style={st.backBtn} accessibilityLabel="Back to Dev Hub">
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <View style={st.flexCol}>
          <Text style={st.title}>31-Node Synergy Graph Studio</Text>
          <Text style={st.subtitle} numberOfLines={2}>
            Live from engine data · {audit.totalWeapons} Weapons · {audit.totalEvolutions} Evolutions · {audit.edges.length} Bridges
          </Text>
        </View>
      </View>

      <View style={st.badgeRow}>
        {healthBadges.map(b => (
          <View key={b.text} style={[st.badge, b.ok === null ? st.badgeNeutral : b.ok ? st.badgeOk : st.badgeErr]}>
            <Text style={b.ok === null ? st.badgeTextNeutral : st.badgeText}>{b.text}</Text>
          </View>
        ))}
      </View>

      <View style={st.tabRow}>
        {([
          { id: 'graph', label: '1. Graph & Bridges' },
          { id: 'scorecard', label: '2. Lint Scorecard' },
          { id: 'armory', label: `3. Armory (${audit.totalWeapons}×3)` },
        ] as const).map(t => (
          <TouchableOpacity key={t.id} testID={`synergy-tab-${t.id}`} onPress={() => setTab(t.id)} style={[st.tabBtn, tab === t.id && st.tabBtnActive]}>
            <Text style={[st.tabText, tab === t.id && st.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={st.scroll} showsVerticalScrollIndicator={false}>
        {tab === 'graph' && (
          <View style={st.sectionGap}>
            <View style={st.panel}>
              <Text style={st.panelTitle}>Interactive 31-Node Graph (21 Core + 10 Card Traits)</Text>
              <Text style={st.panelSub}>
                Tap any node below or on the ring to inspect its live connections. Solid lines connect {activeNodeMeta.label} to its {activeScore.connectedNodes.length} neighbor nodes.
              </Text>
              <View style={st.svgWrap}>
                <View style={st.graphBox}>
                  <Svg width={GRAPH_SIZE} height={GRAPH_SIZE} viewBox={`0 0 ${GRAPH_SIZE} ${GRAPH_SIZE}`}>
                    {audit.edges.map(edge => {
                      const isFocused = edge.a === selectedNode || edge.b === selectedNode;
                      if (!isFocused && edge.weight < 3) return null;
                      const isPairSelected = pairedNode !== null && ((edge.a === selectedNode && edge.b === pairedNode) || (edge.b === selectedNode && edge.a === pairedNode));
                      const p1 = nodePositions[edge.a], p2 = nodePositions[edge.b];
                      return (
                        <Line
                          key={`${edge.a}-${edge.b}`} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y}
                          stroke={isPairSelected ? '#DC2626' : isFocused ? activeNodeMeta.color : '#C9BFA9'}
                          strokeOpacity={isPairSelected ? 0.95 : isFocused ? 0.65 : 0.18}
                          strokeWidth={isPairSelected ? 3.5 : isFocused ? Math.min(3, 1 + edge.weight * 0.35) : 0.8}
                        />
                      );
                    })}
                    {SYNERGY_ATTR_IDS.map((id, idx) => {
                      const meta = SYNERGY_ATTR_META[id], pos = nodePositions[id];
                      const isSel = id === selectedNode, isPair = id === pairedNode, isNeighbor = activeScore.connectedNodes.includes(id);
                      return (
                        <React.Fragment key={id}>
                          <Circle cx={pos.x} cy={pos.y} r={isSel ? 11 : isPair ? 9.5 : isNeighbor ? 7.5 : 5.5} fill={isSel || isPair || isNeighbor ? meta.color : '#E7E0D3'} stroke={isSel ? INK : isPair ? '#DC2626' : idx >= CORE_NODE_COUNT ? '#6D28D9' : '#FFFFFF'} strokeWidth={isSel ? 2.5 : isPair ? 2 : 1.2} />
                          {(isSel || isPair) && <SvgText x={pos.lx} y={pos.ly + 4} fontSize={11} fontWeight="bold" fill={INK} textAnchor="middle">{meta.label}</SvgText>}
                        </React.Fragment>
                      );
                    })}
                  </Svg>
                  {SYNERGY_ATTR_IDS.map(id => {
                    const pos = nodePositions[id], isNeighbor = activeScore.connectedNodes.includes(id);
                    return (
                      <Pressable
                        key={`hit-${id}`} testID={`synergy-node-${id}`} accessibilityRole="button" accessibilityLabel={`Select ${SYNERGY_ATTR_META[id].label} synergy node`}
                        onPress={() => { if (id === selectedNode) setPairedNode(null); else if (isNeighbor && pairedNode !== id) setPairedNode(id); else { setSelectedNode(id); setPairedNode(null); } }}
                        style={[st.hitTarget, { left: pos.x - HIT_R, top: pos.y - HIT_R }]}
                      />
                    );
                  })}
                </View>
              </View>
              <View style={st.chipGrid}>
                {SYNERGY_ATTR_IDS.map(id => {
                  const m = SYNERGY_ATTR_META[id];
                  return <ColoredChip key={id} testID={`synergy-node-chip-${id}`} active={id === selectedNode} color={m.color} paleBg={m.paleBg} icon={m.icon} label={m.label} onPress={() => { setSelectedNode(id); setPairedNode(null); }} />;
                })}
              </View>
            </View>

            <View style={st.panel}>
              <View style={st.nodeHeaderRow}>
                <View style={[st.nodeIconBox, { backgroundColor: activeNodeMeta.paleBg, borderColor: activeNodeMeta.color }]}>
                  <Icon name={activeNodeMeta.icon} size={22} color={activeNodeMeta.color} noShadow />
                </View>
                <View style={st.flexCol}>
                  <Text style={st.nodeTitle}>{activeNodeMeta.label} <Text style={st.monoMuted}>({selectedNode})</Text></Text>
                  <Text style={st.bodyText}>{activeNodeMeta.description}</Text>
                  <Text style={st.antiNote}>Tradeoff: {activeNodeMeta.antiDescription}</Text>
                </View>
              </View>
              <View style={st.kpiRow}>
                {[`Bridges: ${activeScore.bridges}`, `Weapons: ${activeScore.distinctWeapons}`, `▲ Enables: ${activeScore.enablers}`, `◆ Payoffs: ${activeScore.payoffs}`, `⇄ Anti: ${activeScore.anti}`].map(k => (
                  <Text key={k} style={st.kpiPill}>{k}</Text>
                ))}
              </View>
              <Text style={st.sectionLabel}>Connected Nodes ({neighborEdges.length}) — tap one to isolate the bridge:</Text>
              <View style={st.chipGrid}>
                <TouchableOpacity onPress={() => setPairedNode(null)} style={[st.smallChip, pairedNode === null && st.smallChipOn]}>
                  <Text style={[st.smallChipText, pairedNode === null && st.smallChipTextOn]}>All ({audit.itemsByNode[selectedNode].length})</Text>
                </TouchableOpacity>
                {neighborEdges.map(n => {
                  const m = SYNERGY_ATTR_META[n.other], on = pairedNode === n.other;
                  return <ColoredChip key={n.other} active={on} color={m.color} paleBg={m.paleBg} label={`${m.label} (${n.weight})`} onPress={() => setPairedNode(on ? null : n.other)} />;
                })}
              </View>
              <View style={st.chipGrid}>
                {(['all', 'enabler', 'payoff', 'anti'] as const).map(r => (
                  <TouchableOpacity key={r} onPress={() => setRoleFilter(r)} style={[st.roleBtn, roleFilter === r && st.smallChipOn]}>
                    <Text style={[st.smallChipText, roleFilter === r && st.smallChipTextOn]}>
                      {r === 'all' ? 'All Roles' : `${SYNERGY_EDGE_ROLE_META[r].glyph} ${SYNERGY_EDGE_ROLE_META[r].shortLabel}`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={st.sectionLabel}>
                {pairedNode ? `Bridging ${activeNodeMeta.label} ↔ ${SYNERGY_ATTR_META[pairedNode].label} (${inspectedItems.length})` : `Weapons & Evolutions touching ${activeNodeMeta.label} (${inspectedItems.length})`}
              </Text>
              <View style={st.itemList}>
                {inspectedItems.map(item => {
                  const parentWeapon = armoryBaseWeapon(item.weaponId);
                  return (
                    <View key={`${item.kind}:${item.id}`} style={st.itemCard}>
                      <View style={st.itemTopRow}>
                        <Text style={st.itemKindTag}>{item.kind === 'weapon' ? 'BASE' : `EVO ${(item.slotIndex ?? 0) + 1}`}</Text>
                        <Text style={st.itemName} numberOfLines={1}>{item.name}{item.kind === 'evolution' && parentWeapon ? ` · ${parentWeapon.name}` : ''}</Text>
                        <View style={st.inlineBadges}>
                          {item.rolesForNode(selectedNode).map(r => <Text key={r} style={st.roleMini}>{SYNERGY_EDGE_ROLE_META[r].glyph} {SYNERGY_EDGE_ROLE_META[r].shortLabel}</Text>)}
                        </View>
                      </View>
                      {item.tagline ? <EvoRichText text={item.tagline} style={st.itemDesc} /> : null}
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        {tab === 'scorecard' && (
          <View style={st.panel}>
            <Text style={st.panelTitle}>31-Node Structural &amp; Mechanical-Honesty Scorecard</Text>
            <Text style={st.panelSub}>
              Enforced by `npm run validate:synergies`: ≥{SYNERGY_LINT_LIMITS.minBridges} bridges, ≥{SYNERGY_LINT_LIMITS.minDistinctWeapons} distinct base weapons, ≥{SYNERGY_LINT_LIMITS.minEnablers} enablers, ≥{SYNERGY_LINT_LIMITS.minPayoffs} payoffs, ≥{SYNERGY_LINT_LIMITS.minAnti} anti edges, and 100% engine rule/modifier backing.
            </Text>
            {audit.honestyIssues.length > 0 && (
              <View style={st.issueBox}>
                <Text style={st.issueTitle}>Mechanical Honesty Violations ({audit.honestyIssues.length})</Text>
                {audit.honestyIssues.map(issue => (
                  <Text key={`${issue.kind}:${issue.id}:${issue.tag}`} style={st.issueLine}>• [{issue.kind}] {issue.id} → {issue.tag}: {issue.reason}</Text>
                ))}
              </View>
            )}
            <View style={st.tableHeader}>
              <Text style={[st.th, { flex: 2.2 }]}>Node</Text>
              {['Brg', 'Wpn', '▲En', '◆Pay', '⇄Ant', 'OK'].map(h => <Text key={h} style={st.th}>{h}</Text>)}
            </View>
            {SYNERGY_ATTR_IDS.map((id, idx) => {
              const s = audit.scorecards[id], m = SYNERGY_ATTR_META[id];
              return (
                <TouchableOpacity key={id} onPress={() => { setSelectedNode(id); setPairedNode(null); setTab('graph'); }} style={[st.tableRow, idx % 2 === 1 && st.tableRowAlt]}>
                  <View style={st.tdNameCell}><Icon name={m.icon} size={13} color={m.color} noShadow /><Text style={st.tdName} numberOfLines={1}>{m.label}</Text></View>
                  <Text style={st.td}>{s.bridges}</Text><Text style={st.td}>{s.distinctWeapons}</Text><Text style={st.td}>{s.enablers}</Text><Text style={st.td}>{s.payoffs}</Text><Text style={st.td}>{s.anti}</Text>
                  <Text style={[st.td, { color: s.pass ? '#15803D' : '#DC2626', fontWeight: '900' }]}>{s.pass ? 'PASS' : 'FAIL'}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {tab === 'armory' && (
          <View style={st.sectionGap}>
            <View style={st.panel}>
              <Text style={st.panelTitle}>Belt Synergy Tester ({beltIds.length}/6 slots)</Text>
              <Text style={st.panelSub}>Tap any weapon below to toggle it in this test belt and see shared Synergy nodes update live.</Text>
              <View style={st.chipGrid}>
                {beltIds.map(wid => (
                  <TouchableOpacity key={wid} onPress={() => toggleBeltWeapon(wid)} style={st.beltChip}>
                    <Text style={st.beltChipText}>{armoryBaseWeapon(wid)?.name ?? wid} ({beltSynergyOverlap(wid, beltIds).length} links) ×</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {beltSharedNodes.length > 0 && (
                <View style={st.kpiRow}>
                  {beltSharedNodes.map(([attr, count]) => {
                    const m = SYNERGY_ATTR_META[attr];
                    return <Text key={attr} style={[st.kpiPill, { backgroundColor: m.paleBg, borderColor: m.color, color: INK }]}>{m.label} ×{count}</Text>;
                  })}
                </View>
              )}
            </View>

            <View style={st.panel}>
              <View style={st.filterTopRow}>
                <TextInput value={search} onChangeText={setSearch} placeholder="Search 56 weapons or 168 evolutions..." placeholderTextColor="#7A7265" style={st.searchInput} />
                <TouchableOpacity onPress={() => setMatchMode(m => (m === 'all' ? 'any' : 'all'))} style={st.modeBtn}><Text style={st.modeBtnText}>Mode: {matchMode.toUpperCase()}</Text></TouchableOpacity>
                {selectedFilters.length > 0 && <TouchableOpacity onPress={() => setSelectedFilters([])} style={st.clearBtn}><Text style={st.clearBtnText}>Clear</Text></TouchableOpacity>}
              </View>
              <View style={st.chipGrid}>
                {SYNERGY_FILTER_GROUPS.map(g => <ColoredChip key={g.id} active={selectedFilters.includes(g.id)} color={g.color} paleBg={g.paleBg} icon={g.icon} label={g.label} onPress={() => toggleFilter(g.id)} />)}
              </View>
              {expandedGroups.length > 0 && (
                <View style={st.chipGrid}>
                  {expandedGroups.flatMap(g => g.attrs.map(attr => {
                    const m = SYNERGY_ATTR_META[attr];
                    return <ColoredChip key={attr} active={selectedFilters.includes(attr)} color={m.color} paleBg={m.paleBg} label={m.label} onPress={() => toggleFilter(attr)} />;
                  }))}
                </View>
              )}
              <Text style={st.sectionLabel}>Matching Weapons: {filteredWeapons.length}/{ALL_ARMORY_WEAPON_IDS.length}</Text>
              <View style={st.itemList}>
                {filteredWeapons.map(({ id, base, profile, evos, match }) => {
                  const inBelt = beltIds.includes(id);
                  return (
                    <View key={id} style={st.itemCard}>
                      <View style={st.itemTopRow}>
                        <Text style={st.itemName}>{base?.name ?? id}</Text>
                        <TouchableOpacity onPress={() => toggleBeltWeapon(id)} style={[st.beltToggle, inBelt && st.beltToggleOn]}>
                          <Text style={[st.beltToggleText, inBelt && st.beltToggleTextOn]}>{inBelt ? 'In Belt ✓' : '+ Belt'}</Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={st.itemDesc}>{base?.description}</Text>
                      <View style={st.chipGrid}>
                        {profile?.enables.map(a => <Text key={`e-${a}`} style={st.tagMini}>▲ {SYNERGY_ATTR_META[a].label}</Text>)}
                        {profile?.payoffs.map(a => <Text key={`p-${a}`} style={st.tagMini}>◆ {SYNERGY_ATTR_META[a].label}</Text>)}
                        {profile?.anti.map(a => <Text key={`a-${a}`} style={[st.tagMini, { color: '#B91C1C' }]}>⇄ {SYNERGY_ATTR_META[a].label}</Text>)}
                      </View>
                      {evos.map(evo => <EvoRichText key={evo.id} text={`• ${evo.name}: ${evo.tagline}`} evoScaling={evo.evoScaling} style={[st.evoLine, match.matchingEvoIds.includes(evo.id) && st.evoLineHit]} />)}
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER },
  flexCol: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10, borderBottomWidth: 1.5, borderBottomColor: BORDER, backgroundColor: CARD_BG },
  backBtn: { width: 44, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER },
  title: { fontSize: 18, fontWeight: '900', color: INK },
  subtitle: { fontSize: 12, fontWeight: '600', color: '#5A5347', marginTop: 2 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: CARD_BG, borderBottomWidth: 1, borderBottomColor: BORDER },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  badgeOk: { backgroundColor: '#DCFCE7', borderColor: '#15803D' },
  badgeErr: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  badgeNeutral: { borderColor: BORDER, backgroundColor: PAPER },
  badgeText: { fontSize: 11, fontWeight: '800', color: INK },
  badgeTextNeutral: { fontSize: 11, fontWeight: '700', color: '#5A5347' },
  tabRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: PAPER, borderBottomWidth: 1, borderBottomColor: BORDER },
  tabBtn: { flex: 1, minHeight: 40, borderRadius: 10, borderWidth: 1.5, borderColor: BORDER, backgroundColor: CARD_BG, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  tabBtnActive: { backgroundColor: INK, borderColor: INK },
  tabText: { fontSize: 12, fontWeight: '800', color: INK },
  tabTextActive: { color: '#FFFFFF' },
  scroll: { padding: 14, paddingBottom: 40 },
  sectionGap: { gap: 12 },
  panel: { backgroundColor: CARD_BG, borderRadius: 14, borderWidth: 1.5, borderColor: BORDER, padding: 14, gap: 10 },
  panelTitle: { fontSize: 15, fontWeight: '900', color: INK },
  panelSub: { fontSize: 12, color: '#5A5347', lineHeight: 17 },
  svgWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  graphBox: { width: GRAPH_SIZE, height: GRAPH_SIZE, position: 'relative' },
  hitTarget: { position: 'absolute', width: HIT_R * 2, height: HIT_R * 2, borderRadius: HIT_R },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  nodeChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, borderWidth: 1.25, minHeight: 32 },
  nodeChipText: { fontSize: 11.5, fontWeight: '800' },
  nodeHeaderRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  nodeIconBox: { width: 44, height: 44, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  nodeTitle: { fontSize: 16, fontWeight: '900', color: INK },
  monoMuted: { fontSize: 12, fontWeight: '600', color: '#6B6356' },
  bodyText: { fontSize: 13, color: INK, marginTop: 2, lineHeight: 18 },
  antiNote: { fontSize: 12, color: '#991B1B', fontWeight: '600', marginTop: 3 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  kpiPill: { fontSize: 11.5, fontWeight: '800', color: INK, backgroundColor: PAPER, borderWidth: 1, borderColor: BORDER, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  sectionLabel: { fontSize: 12, fontWeight: '800', color: '#4B453B', marginTop: 4 },
  smallChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: BORDER, backgroundColor: PAPER },
  smallChipOn: { backgroundColor: INK, borderColor: INK },
  smallChipText: { fontSize: 11.5, fontWeight: '800', color: INK },
  smallChipTextOn: { color: '#FFFFFF' },
  roleBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: BORDER, backgroundColor: PAPER },
  itemList: { gap: 8 },
  itemCard: { backgroundColor: PAPER, borderRadius: 10, borderWidth: 1, borderColor: BORDER, padding: 10, gap: 5 },
  itemTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  itemKindTag: { fontSize: 11, fontWeight: '900', color: '#FFFFFF', backgroundColor: INK, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' },
  itemName: { flex: 1, fontSize: 13.5, fontWeight: '900', color: INK },
  inlineBadges: { flexDirection: 'row', gap: 4 },
  roleMini: { fontSize: 11, fontWeight: '800', color: INK, backgroundColor: CARD_BG, borderWidth: 1, borderColor: BORDER, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  itemDesc: { fontSize: 12.5, color: '#3E3930', lineHeight: 17 },
  tableHeader: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 8, backgroundColor: PAPER, borderRadius: 8, borderWidth: 1, borderColor: BORDER },
  th: { flex: 1, fontSize: 11, fontWeight: '900', color: INK, textAlign: 'right' },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: '#EDE6D9' },
  tableRowAlt: { backgroundColor: '#FCF9F3' },
  tdNameCell: { flex: 2.2, flexDirection: 'row', alignItems: 'center', gap: 6 },
  tdName: { fontSize: 12, fontWeight: '800', color: INK, flexShrink: 1 },
  td: { flex: 1, fontSize: 12, fontWeight: '700', color: INK, textAlign: 'right' },
  issueBox: { backgroundColor: '#FEE2E2', borderColor: '#DC2626', borderWidth: 1, borderRadius: 10, padding: 10, gap: 4 },
  issueTitle: { fontSize: 12.5, fontWeight: '900', color: '#991B1B' },
  issueLine: { fontSize: 12, color: '#7F1D1D' },
  beltChip: { backgroundColor: INK, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  beltChipText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF' },
  filterTopRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchInput: { flex: 1, minHeight: 40, borderWidth: 1.5, borderColor: BORDER, borderRadius: 10, paddingHorizontal: 10, fontSize: 13, color: INK, backgroundColor: PAPER },
  modeBtn: { minHeight: 40, paddingHorizontal: 10, borderRadius: 10, backgroundColor: INK, justifyContent: 'center' },
  modeBtnText: { fontSize: 11.5, fontWeight: '900', color: '#FFFFFF' },
  clearBtn: { minHeight: 40, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1.5, borderColor: '#DC2626', justifyContent: 'center' },
  clearBtnText: { fontSize: 11.5, fontWeight: '800', color: '#DC2626' },
  beltToggle: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1.5, borderColor: INK, backgroundColor: CARD_BG },
  beltToggleOn: { backgroundColor: '#15803D', borderColor: '#15803D' },
  beltToggleText: { fontSize: 11.5, fontWeight: '800', color: INK },
  beltToggleTextOn: { color: '#FFFFFF' },
  tagMini: { fontSize: 11, fontWeight: '800', color: '#3F3A32', backgroundColor: CARD_BG, borderWidth: 1, borderColor: BORDER, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  evoLine: { fontSize: 12, color: '#4B453B', lineHeight: 16 },
  evoLineHit: { fontWeight: '800', color: '#0F766E' },
});
