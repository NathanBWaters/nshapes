/**
 * Player-facing Training Lab sandbox bar for `1-4D` (The Back Field).
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { WeaponArtIcon } from '@/components/papercraft';
import type { CharacterName } from '@/types';
import { COLORS } from '@/utils/colors';
import { BTN_PRESS } from '@/utils/motion';
import { getArmoryWeapon } from '../data/armory';
import { FIGHTERS } from '../data/fighters';
import { weaponBuilds } from '../progress';
import type { AdventureSave, FightLogEntry, RunState } from '../types';
import { FLEX_MIN, ROW, ROW_BETWEEN, RotatingCaret, TABULAR, paperBox } from './armoryHudShared';
import { AnimatedDisclosure, INK, TONE, TactilePressable } from './ui';

export type DummyMode = 'immortal' | 'timing_parry' | 'counter_color' | 'counter_shape' | 'counter_rainbow' | 'surge_drill';

export interface DummyModeMeta {
  id: DummyMode; label: string; shortLabel: string; icon: IconName; description: string;
}

export const DUMMY_MODES: readonly DummyModeMeta[] = [
  { id: 'immortal', label: 'Practice Dummy', shortLabel: 'Practice', icon: 'lorc/target-dummy', description: 'Unlimited health so you can practice matching and see your weapons in action.' },
  { id: 'timing_parry', label: 'Parry Practice Dummy', shortLabel: 'Parry Practice', icon: 'lorc/sword-clash', description: 'Winds up attacks — make any Match to Parry, or match right at the golden flash for a Perfect Parry.' },
  { id: 'counter_color', label: 'Counter Drill: All Orange', shortLabel: 'All Orange', icon: 'lorc/crystal-shine', description: 'Practice Color Counter-Parries by matching 3 Orange cards while the enemy winds up.' },
  { id: 'counter_shape', label: 'Counter Drill: All Circles', shortLabel: 'All Circles', icon: 'lorc/diamond-hard', description: 'Practice Shape Counter-Parries by matching 3 Circles while the enemy winds up.' },
  { id: 'counter_rainbow', label: 'Counter Drill: All Unique', shortLabel: 'All Unique', icon: 'lorc/rainbow-star', description: 'Practice All-Unique Counter-Parries (every active trait all different).' },
  { id: 'surge_drill', label: 'Trait Surge Drill', shortLabel: 'Surge Drill', icon: 'lorc/power-lightning', description: 'Practice 4-trait Surge (solid, striped, or open) bonus rounds on demand.' },
];

export interface RollingDpsStats { dps: number; peakHit: number; triggerCount: number; windowDamage: number; }

export const computeRollingDps = (log: readonly FightLogEntry[], nowMs: number, windowMs = 15_000): RollingDpsStats => {
  const cutoff = Math.max(0, nowMs - windowMs);
  let windowDamage = 0;
  let peakHit = 0;
  let triggerCount = 0;
  for (const entry of log) {
    if (entry.damage > peakHit) peakHit = entry.damage;
    if (entry.t >= cutoff) windowDamage += entry.damage;
    triggerCount += entry.lines.length;
  }
  const effectiveSec = Math.max(1, Math.min(windowMs, Math.max(nowMs, 1000)) / 1000);
  return { dps: Math.round((windowDamage / effectiveSec) * 10) / 10, peakHit, triggerCount, windowDamage };
};

export interface TrainingLabActions {
  onSwapFighter?: (fighter: CharacterName) => void;
  onToggleWeapon?: (weaponId: string) => void;
  onTriggerEvo?: () => void;
  onAdvanceEvo?: () => void;
  onTriggerParry?: (mode?: DummyMode) => void;
  onToggleSurge?: () => void;
  onChangeDummyMode?: (mode: DummyMode) => void;
  onResetDummy?: () => void;
  onReturn?: () => void;
}

export interface TrainingLabBarProps {
  save: AdventureSave;
  run: Pick<RunState, 'fighter' | 'weapons' | 'weaponEvolutions' | 'surge' | 'parry' | 'elapsedMs' | 'biggestHit' | 'log' | 'totalDamage'>;
  dummyMode?: DummyMode;
  returnLabel?: string;
  returnTestID?: string;
  actions?: TrainingLabActions;
  testID?: string;
}

const TrainingLabBar: React.FC<TrainingLabBarProps> = ({
  save, run, dummyMode = 'immortal', returnLabel = 'Back to Camp',
  returnTestID = 'training-lab-return', actions, testID = 'training-lab-bar',
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapTab, setSwapTab] = useState<'fighter' | 'weapons'>('weapons');
  const [activeMode, setActiveMode] = useState<DummyMode>(dummyMode);

  const metrics = useMemo(() => {
    const c = computeRollingDps(run.log, run.elapsedMs, 15_000);
    return { ...c, peakHit: Math.max(c.peakHit, run.biggestHit) };
  }, [run.log, run.elapsedMs, run.biggestHit]);

  const builds = useMemo(() => weaponBuilds(save), [save]);
  const heldWeaponIds = useMemo(() => new Set(run.weapons.map(w => w.id)), [run.weapons]);
  const hasTrackedEvo = (run.weaponEvolutions?.length ?? 0) > 0;
  const surgeActive = Boolean(run.surge?.active);
  const modeMeta = DUMMY_MODES.find(m => m.id === activeMode) ?? DUMMY_MODES[0];

  const metricItems = [
    { id: 'dps', label: 'DAMAGE / S', val: metrics.dps.toFixed(1) },
    { id: 'peak', label: 'BEST HIT', val: metrics.peakHit },
    { id: 'triggers', label: 'TRIGGERS', val: metrics.triggerCount },
  ];
  const actionButtons: { id: string; icon: IconName; label: string; caret?: boolean; onPress: () => void; disabled?: boolean; style?: object; light?: boolean }[] = [
    { id: 'swap-toggle', icon: 'lorc/gems', label: swapOpen ? 'Hide Gear' : 'Swap Gear', caret: true, onPress: () => setSwapOpen(v => !v), style: swapOpen ? st.actionPillOn : undefined },
    { id: 'trigger-evo', icon: 'lorc/crystal-shine', label: hasTrackedEvo ? 'Trigger Evolution' : 'No Evolution', onPress: () => actions?.onTriggerEvo?.(), disabled: !hasTrackedEvo, style: hasTrackedEvo ? st.actionEvo : st.actionDisabled },
    { id: 'step-evo', icon: 'lorc/power-lightning', label: 'Step Evolution +1', onPress: () => actions?.onAdvanceEvo?.(), disabled: !hasTrackedEvo, style: hasTrackedEvo ? st.actionEvo : st.actionDisabled },
    { id: 'parry', icon: 'lorc/sword-clash', label: 'Practice Parry', onPress: () => actions?.onTriggerParry?.(activeMode) },
    { id: 'surge', icon: 'lorc/power-lightning', label: surgeActive ? 'Surge: ON' : 'Toggle Surge', onPress: () => actions?.onToggleSurge?.(), style: surgeActive ? st.actionSurgeOn : undefined, light: surgeActive },
  ];

  return (
    <View style={st.root} testID={testID}>
      <View style={st.practiceBanner}>
        <View style={st.practiceCopy}>
          <Text style={st.practiceTitle}>Practice Arena — No clock, no pressure</Text>
          <Text style={st.practiceSub}>Make matches freely to try out your weapons. Tap {returnLabel} whenever you&apos;re ready.</Text>
        </View>
        <View style={st.practiceActions}>
          <TactilePressable testID="training-lab-tools-toggle" onPress={() => setToolsOpen(v => !v)} translateY={BTN_PRESS.smallTranslateY} style={[st.toolsToggleBtn, st.toolsToggleRow, toolsOpen && st.toolsToggleBtnOn]} accessibilityRole="button" accessibilityState={{ expanded: toolsOpen }} accessibilityLabel={toolsOpen ? 'Hide practice tools' : 'Show practice tools'}>
            <Text style={st.toolsToggleText}>Tools</Text>
            <RotatingCaret open={toolsOpen} size={10} color={INK} />
          </TactilePressable>
          <TactilePressable testID={returnTestID} onPress={() => actions?.onReturn?.()} translateY={BTN_PRESS.smallTranslateY} style={st.returnBtn} accessibilityRole="button" accessibilityLabel={returnLabel}>
            <Text style={st.returnBtnText} numberOfLines={1}>{returnLabel}</Text>
          </TactilePressable>
        </View>
      </View>

      <AnimatedDisclosure visible={toolsOpen} travelY={6}>
        <View style={st.toolsDrawer} testID="training-lab-tools-drawer">
          <View style={st.topRow}>
            {metricItems.map(m => (
              <View key={m.id} style={st.metricPill} testID={`training-lab-${m.id}`}>
                <Text style={st.metricLabel}>{m.label}</Text>
                <Text style={st.metricVal}>{m.val}</Text>
              </View>
            ))}
            <TactilePressable testID="training-lab-reset" onPress={() => actions?.onResetDummy?.()} translateY={BTN_PRESS.smallTranslateY} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="Reset Training Dummy">
              <Icon name="lorc/recycle" size={14} color={INK} />
              <Text style={st.iconBtnText}>Reset</Text>
            </TactilePressable>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.actionRow}>
            {actionButtons.map(b => (
              <TactilePressable key={b.id} testID={`training-lab-${b.id}`} disabled={b.disabled} onPress={b.onPress} translateY={BTN_PRESS.smallTranslateY} style={[st.actionPill, b.style]} accessibilityState={b.disabled !== undefined ? { disabled: b.disabled } : undefined}>
                <Icon name={b.icon} size={13} color={b.light ? COLORS.canvasWhite : INK} />
                <Text style={[st.actionText, b.light && { color: COLORS.canvasWhite }]}>{b.label}</Text>
                {b.caret && <RotatingCaret open={swapOpen} size={10} color={INK} />}
              </TactilePressable>
            ))}
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.modeRow}>
            {DUMMY_MODES.map(m => {
              const on = activeMode === m.id;
              return (
                <TactilePressable key={m.id} testID={`training-dummy-${m.id}`} onPress={() => { setActiveMode(m.id); actions?.onChangeDummyMode?.(m.id); }} translateY={BTN_PRESS.smallTranslateY} style={[st.modeChip, on && st.modeChipOn]} accessibilityState={{ selected: on }}>
                  <Text style={[st.modeChipText, on && st.modeChipTextOn]}>{m.shortLabel}</Text>
                </TactilePressable>
              );
            })}
          </ScrollView>
          <Text style={st.modeHint} testID="training-dummy-desc">{modeMeta.description}</Text>

          <AnimatedDisclosure visible={swapOpen} travelY={6}>
            <View style={st.swapTray} testID="training-lab-swap-tray">
              <View style={st.swapTabs}>
                {([{ id: 'fighter', label: `Fighter (${run.fighter})` }, { id: 'weapons', label: `Weapons (${run.weapons.length})` }] as const).map(t => (
                  <TactilePressable key={t.id} testID={`training-swap-tab-${t.id}`} onPress={() => setSwapTab(t.id)} translateY={BTN_PRESS.smallTranslateY} style={[st.swapTab, swapTab === t.id && st.swapTabOn]}>
                    <Text style={st.swapTabText} numberOfLines={1}>{t.label}</Text>
                  </TactilePressable>
                ))}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.swapItems}>
                {swapTab === 'fighter' ? FIGHTERS.filter(f => save.unlockedFighters.includes(f.name)).map(f => (
                  <TactilePressable key={f.name} testID={`training-swap-fighter-${f.name}`} onPress={() => actions?.onSwapFighter?.(f.name)} translateY={BTN_PRESS.smallTranslateY} style={[st.swapItem, f.name === run.fighter && st.swapItemOn]}>
                    <Icon name={f.icon} size={16} color={INK} />
                    <Text style={st.swapItemText}>{f.name}</Text>
                  </TactilePressable>
                )) : save.armory.length === 0 ? (
                  <Text style={st.emptySwap}>Unlock Armory weapons to try them here.</Text>
                ) : save.armory.map(id => {
                  const w = getArmoryWeapon(id, builds);
                  return w ? (
                    <TactilePressable key={id} testID={`training-swap-weapon-${id}`} onPress={() => actions?.onToggleWeapon?.(id)} translateY={BTN_PRESS.smallTranslateY} style={[st.swapItem, heldWeaponIds.has(id) && st.swapItemOn]}>
                      <WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={18} />
                      <Text style={st.swapItemText}>{w.name}</Text>
                    </TactilePressable>
                  ) : null;
                })}
              </ScrollView>
            </View>
          </AnimatedDisclosure>
        </View>
      </AnimatedDisclosure>
    </View>
  );
};

const st = StyleSheet.create({
  root: { backgroundColor: '#FFFBEB', borderBottomWidth: 2, borderBottomColor: INK, paddingHorizontal: 10, paddingVertical: 7, gap: 6 },
  practiceBanner: { ...ROW_BETWEEN, gap: 8 },
  practiceCopy: { ...FLEX_MIN, gap: 1 },
  practiceTitle: { fontSize: 12.5, fontWeight: '900', color: INK },
  practiceSub: { fontSize: 11, fontWeight: '600', color: INK, opacity: 0.78 },
  practiceActions: { ...ROW, gap: 6 },
  toolsToggleBtn: paperBox(COLORS.canvasWhite, INK, 7, { paddingHorizontal: 8, paddingVertical: 5 }),
  toolsToggleRow: { ...ROW, gap: 4 },
  toolsToggleBtnOn: { backgroundColor: COLORS.paperBeige },
  toolsToggleText: { fontSize: 11, fontWeight: '800', color: INK },
  toolsDrawer: { gap: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#E5DEC9' },
  topRow: { ...ROW, gap: 6, flexWrap: 'wrap' },
  metricPill: paperBox(COLORS.canvasWhite, INK, 7, { paddingHorizontal: 7, paddingVertical: 3, alignItems: 'center' }),
  metricLabel: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.8, color: INK, opacity: 0.65 },
  metricVal: { ...TABULAR, fontSize: 13, fontWeight: '900', color: INK },
  iconBtn: paperBox(COLORS.paperBeige, INK, 7, { ...ROW, gap: 4, paddingHorizontal: 8, paddingVertical: 6 }),
  iconBtnText: { fontSize: 11, fontWeight: '800', color: INK },
  returnBtn: { marginLeft: 'auto', backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 10, paddingVertical: 6, maxWidth: 150 },
  returnBtnText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK },
  actionRow: { ...ROW, gap: 6 },
  actionPill: paperBox(COLORS.canvasWhite, INK, 8, { ...ROW, gap: 4, paddingHorizontal: 9, paddingVertical: 5 }),
  actionPillOn: { backgroundColor: COLORS.actionYellow },
  actionEvo: { backgroundColor: TONE.comboPale, borderColor: TONE.combo },
  actionSurgeOn: { backgroundColor: '#DB2777', borderColor: INK },
  actionDisabled: { opacity: 0.48 },
  actionText: { fontSize: 11, fontWeight: '900', color: INK },
  modeRow: { ...ROW, gap: 5 },
  modeChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: '#C5BCB0', backgroundColor: COLORS.canvasWhite },
  modeChipOn: { backgroundColor: INK, borderColor: INK },
  modeChipText: { fontSize: 10.5, fontWeight: '800', color: INK },
  modeChipTextOn: { color: COLORS.canvasWhite },
  modeHint: { fontSize: 11, fontWeight: '600', color: INK, opacity: 0.78 },
  swapTray: paperBox(COLORS.canvasWhite, INK, 9, { padding: 7, gap: 6 }),
  swapTabs: { flexDirection: 'row', gap: 6 },
  swapTab: paperBox(COLORS.paperBeige, '#C5BCB0', 6, { flex: 1, paddingVertical: 5, paddingHorizontal: 6, alignItems: 'center' }),
  swapTabOn: { backgroundColor: COLORS.actionYellow, borderColor: INK },
  swapTabText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', color: INK },
  swapItems: { ...ROW, gap: 6 },
  swapItem: paperBox(COLORS.paperBeige, '#C5BCB0', 7, { ...ROW, gap: 5, paddingHorizontal: 8, paddingVertical: 5 }),
  swapItemOn: { backgroundColor: TONE.selected, borderColor: INK },
  swapItemText: { fontSize: 11, fontWeight: '800', color: INK },
  emptySwap: { fontSize: 11, fontStyle: 'italic', color: INK, opacity: 0.7, paddingVertical: 4 },
});

export default TrainingLabBar;
