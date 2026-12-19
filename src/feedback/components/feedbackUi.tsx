/**
 * Shared UI primitives, `FeedbackDeckShell`, `PillStrip`, `SegGroup`,
 * verdict/scope themes, filter builders, and StyleSheet tokens for `src/feedback/*`.
 */
import React, { useEffect, useState } from 'react';
import {
  ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sfx } from '@/audio';
import Icon, { type IconName } from '@/components/Icon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { TactilePressable } from '@/adventure/components/ui';
import { COLORS, RADIUS } from '@/utils/colors';
import { EASE, MS } from '@/utils/motion';
import type { FeedbackTargetType, FeedbackVerdict, ItemFeedbackEntry } from '../protocol';
import { setFeedbackAuthorName, type FeedbackStoreSnapshot } from '../store';

export type FeedbackFilterId = 'unreviewed' | 'needs_work' | 'delete' | 'addressed' | 'love' | 'all';
export type FeedbackViewMode = 'deck' | 'list';

export interface VerdictMeta {
  id: FeedbackVerdict; label: string; shortLabel: string; icon: IconName;
  bg: string; border: string; text: string; iconColor: string;
}

export const VERDICT_OPTIONS: readonly VerdictMeta[] = [
  { id: 'love', label: 'Love it', shortLabel: 'Love', icon: 'delapouite/thumb-up', bg: '#CCFBF1', border: COLORS.tealSurface, text: '#0F766E', iconColor: '#0F766E' },
  { id: 'ok', label: 'Fine', shortLabel: 'Fine', icon: 'lorc/checked-shield', bg: '#E0F2FE', border: '#0369A1', text: '#0369A1', iconColor: '#0369A1' },
  { id: 'needs_work', label: 'Needs work', shortLabel: 'Needs work', icon: 'delapouite/thumb-down', bg: '#FEF3C7', border: '#B45309', text: '#92400E', iconColor: '#B45309' },
  { id: 'delete', label: 'Cut / Delete', shortLabel: 'Cut', icon: 'lorc/cross-mark', bg: '#FEE2E2', border: COLORS.redSurface, text: '#B91C1C', iconColor: COLORS.redSurface },
];

export const VERDICT_BY_ID: Readonly<Record<FeedbackVerdict, VerdictMeta>> = Object.fromEntries(
  VERDICT_OPTIONS.map(v => [v.id, v]),
) as Record<FeedbackVerdict, VerdictMeta>;

export interface PillTheme { label: string; bg: string; border: string; text: string }

export function verdictPillStyle(
  entry: ItemFeedbackEntry | undefined,
  opts?: { unratedLabel?: string; deleteLabel?: string },
): PillTheme {
  if (!entry) return { label: opts?.unratedLabel ?? 'Unreviewed', bg: COLORS.paperBeige, border: '#CFC6BC', text: '#6E6257' };
  if (entry.status === 'addressed') return { label: 'Fixed', bg: '#ECFDF5', border: COLORS.tealSurface, text: COLORS.tealSurface };
  const m = VERDICT_BY_ID[entry.verdict];
  return { label: entry.verdict === 'delete' && opts?.deleteLabel ? opts.deleteLabel : m.shortLabel, bg: m.bg, border: m.border, text: m.text };
}

export function entryMatchesFilter(entry: ItemFeedbackEntry | undefined, filter: FeedbackFilterId): boolean {
  if (filter === 'unreviewed') return !entry;
  if (filter === 'needs_work') return entry?.verdict === 'needs_work' && entry.status !== 'addressed';
  if (filter === 'delete') return entry?.verdict === 'delete' && entry.status !== 'addressed';
  if (filter === 'addressed') return entry?.status === 'addressed';
  if (filter === 'love') return entry?.verdict === 'love';
  return true;
}

export const buildDeckFilters = (opts: { fixedCount?: number; workCount?: number; deleteLabel: string }): { id: FeedbackFilterId; label: string }[] => [
  { id: 'unreviewed', label: 'Unreviewed' },
  { id: 'all', label: 'All' },
  { id: 'needs_work', label: opts.workCount ? `Needs Work (${opts.workCount})` : 'Needs Work' },
  { id: 'delete', label: opts.deleteLabel },
  { id: 'addressed', label: opts.fixedCount ? `Fixed (${opts.fixedCount})` : 'Fixed' },
  { id: 'love', label: 'Loved' },
];

export const formatSyncSuffix = (store: FeedbackStoreSnapshot, offlineSuffix = 'queued'): string =>
  store.pendingCount > 0 ? ` · ${store.pendingCount} ${offlineSuffix}` : store.syncing ? ' · Syncing...' : ' · Synced';

export const SCOPE_META: Readonly<Record<FeedbackTargetType, { badge: string; prefix: string; accent: string }>> = {
  weapon: { badge: 'Base Weapon', prefix: 'BASE WEAPON FEEDBACK', accent: COLORS.tealSurface },
  evolution: { badge: 'Evolution', prefix: 'EVOLUTION FEEDBACK', accent: '#6D28D9' },
  passive: { badge: 'Passive', prefix: 'PASSIVE FEEDBACK', accent: '#6D28D9' },
  fighter: { badge: 'Base Fighter', prefix: 'BASE FIGHTER FEEDBACK', accent: COLORS.tealSurface },
  weapon_fx: { badge: 'Weapon FX', prefix: 'WEAPON FX FEEDBACK', accent: '#D97706' },
  board_fx: { badge: 'Board FX', prefix: 'BOARD FX FEEDBACK', accent: '#DB2777' },
  weapon_sfx: { badge: 'Weapon SFX', prefix: 'WEAPON SFX FEEDBACK', accent: '#0F766E' },
  board_sfx: { badge: 'Board SFX', prefix: 'BOARD SFX FEEDBACK', accent: '#2563EB' },
};

export const StatusPill: React.FC<{
  label: string; bg: string; border: string; text: string; compact?: boolean; testID?: string;
}> = ({ label, bg, border, text, compact, testID }) => (
  <View testID={testID} style={[compact ? fbSt.microPill : fbSt.statusPill, { backgroundColor: bg, borderColor: border }]}>
    <Text style={[compact ? fbSt.microPillText : fbSt.statusPillText, { color: text }]} numberOfLines={1}>{label}</Text>
  </View>
);

export interface SegOption { key: string; label: string; testID: string; activeBg?: string; a11ySelected?: boolean }

export const SegGroup: React.FC<{
  testID?: string; prefixLabel?: string; options: readonly SegOption[];
  activeKey: string; onSelect: (key: string) => void; compact?: boolean; borderColor?: string;
}> = ({ testID, prefixLabel, options, activeKey, onSelect, compact, borderColor }) => (
  <View testID={testID} style={[fbSt.segGroup, compact && fbSt.segGroupCompact, borderColor ? { borderColor } : null]}>
    {prefixLabel ? <View style={fbSt.segPrefix}><Text style={fbSt.segPrefixText}>{prefixLabel}</Text></View> : null}
    {options.map(opt => {
      const on = opt.key === activeKey;
      return (
        <TactilePressable
          key={opt.key} testID={opt.testID} pressScale={0.96} translateY={0} hitSlop={0} accessibilityRole="button"
          {...(opt.a11ySelected ? { accessibilityState: { selected: on } } : {})}
          onPress={() => onSelect(opt.key)}
          style={[compact ? fbSt.segBtnCompact : fbSt.segBtn, on && { backgroundColor: opt.activeBg ?? COLORS.slateCharcoal }]}
        >
          <Text style={[compact ? fbSt.segTextCompact : fbSt.segText, on && fbSt.whiteText]}>{opt.label}</Text>
        </TactilePressable>
      );
    })}
  </View>
);

export interface PillStripItem {
  key: string; label: string; testID: string; active: boolean;
  dotColor?: string; suffix?: string; badgeDot?: boolean; a11ySelected?: boolean;
}

export const PillStrip: React.FC<{
  items: readonly PillStripItem[]; onSelect: (key: string) => void; testID?: string; prefixLabel?: string;
  scrollStyle?: StyleProp<ViewStyle>; rowStyle?: StyleProp<ViewStyle>; pillStyle?: StyleProp<ViewStyle>;
  activePillStyle?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle>; activeTextStyle?: StyleProp<TextStyle>;
}> = ({ items, onSelect, testID, prefixLabel, scrollStyle, rowStyle, pillStyle, activePillStyle, textStyle, activeTextStyle }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[fbSt.stripScroll, scrollStyle]} contentContainerStyle={[fbSt.stripRow, rowStyle]} testID={testID}>
    {prefixLabel ? <Text style={fbSt.stripPrefix}>{prefixLabel}</Text> : null}
    {items.map(it => (
      <TactilePressable
        key={it.key} testID={it.testID} pressScale={0.96} translateY={1} hitSlop={0} accessibilityRole="button"
        {...(it.a11ySelected ? { accessibilityState: { selected: it.active } } : {})}
        onPress={() => onSelect(it.key)}
        style={[fbSt.filterPill, pillStyle, it.active && (activePillStyle ?? fbSt.filterPillOn)]}
      >
        {it.dotColor ? <View style={[fbSt.pillDot, { backgroundColor: it.dotColor }]} /> : null}
        <Text style={[fbSt.filterText, textStyle, it.active && (activeTextStyle ?? fbSt.filterTextOn)]} numberOfLines={1}>{it.label}</Text>
        {it.suffix ? <Text style={[fbSt.pillSuffix, it.active && fbSt.pillSuffixOn]}>{it.suffix}</Text> : null}
        {it.badgeDot ? <View style={fbSt.reviewedDot} /> : null}
      </TactilePressable>
    ))}
  </ScrollView>
);

export const DeckListRow: React.FC<{
  testID: string; icon: IconName; iconBorderColor?: string;
  title: string; subtitle: string; badges: React.ReactNode; onPress: () => void;
}> = ({ testID, icon, iconBorderColor, title, subtitle, badges, onPress }) => (
  <TactilePressable testID={testID} pressScale={0.985} translateY={1} hitSlop={0} onPress={onPress} style={fbSt.listRow}>
    <View style={[fbSt.listRowIcon, iconBorderColor ? { borderWidth: 2, borderColor: iconBorderColor } : null]}>
      <Icon name={icon} size={20} color={COLORS.slateCharcoal} noShadow />
    </View>
    <View style={fbSt.flex1Col}>
      <Text style={fbSt.listRowTitle} numberOfLines={1}>{title}</Text>
      <Text style={fbSt.listRowSub} numberOfLines={1}>{subtitle}</Text>
    </View>
    <View style={fbSt.listBadgesCol}>{badges}</View>
  </TactilePressable>
);

const SmoothDeckProgressFill: React.FC<{ progressPct: number; progressColor: string }> = ({ progressPct, progressColor }) => {
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0.01, Math.min(1, progressPct));
  const scaleX = useSharedValue(clamped);
  useEffect(() => {
    cancelAnimation(scaleX);
    if (reducedMotion) { scaleX.value = clamped; return; }
    scaleX.value = withTiming(clamped, { duration: MS.quick, easing: EASE.ui });
    return () => cancelAnimation(scaleX);
  }, [clamped, reducedMotion, scaleX]);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: scaleX.value }] }));
  return <Animated.View style={[fbSt.progressFill, { backgroundColor: progressColor }, animStyle]} />;
};

export interface FeedbackDeckShellProps {
  testIdPrefix: 'feedback' | 'fx-feedback'; progressTestId: string;
  title: string; titleIcon: IconName; titleIconColor?: string; subtitle: string;
  progressPct: number; progressColor?: string; onClose?: () => void;
  switchAction?: { testID: string; icon: IconName; label: string; onPress: () => void };
  authorName: string; tabsSlot: React.ReactNode; afterTabsSlot?: React.ReactNode;
  filters: readonly { id: FeedbackFilterId; label: string }[];
  activeFilter: FeedbackFilterId; onSelectFilter: (id: FeedbackFilterId) => void;
  afterFiltersSlot?: React.ReactNode;
  search: string; onChangeSearch: (val: string) => void; searchPlaceholder: string;
  viewMode: FeedbackViewMode; onChangeViewMode: (mode: FeedbackViewMode) => void;
  isEmpty: boolean; emptyTitle: string; emptySub: string; showEmptyReset: boolean; onEmptyReset: () => void;
  listSlot: React.ReactNode; deckScrollRef: React.RefObject<ScrollView | null>;
  deckContentStyle?: StyleProp<ViewStyle>; itemCount: number; activeIndex: number;
  onStep: (delta: number) => void; deckBody: React.ReactNode; tipFooter: string;
}

export const FeedbackDeckShell: React.FC<FeedbackDeckShellProps> = ({
  testIdPrefix: p, progressTestId, title, titleIcon, titleIconColor = COLORS.deepOnyx,
  subtitle, progressPct, progressColor = COLORS.logicTeal, onClose, switchAction,
  authorName, tabsSlot, afterTabsSlot, filters, activeFilter, onSelectFilter,
  afterFiltersSlot, search, onChangeSearch, searchPlaceholder, viewMode, onChangeViewMode,
  isEmpty, emptyTitle, emptySub, showEmptyReset, onEmptyReset, listSlot,
  deckScrollRef, deckContentStyle, itemCount, activeIndex, onStep, deckBody, tipFooter,
}) => {
  const insets = useSafeAreaInsets();
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(authorName);
  useEffect(() => setNameDraft(authorName), [authorName]);

  const commitName = () => { setFeedbackAuthorName(nameDraft); setEditingName(false); sfx('confirm'); };

  return (
    <View style={[fbSt.root, { paddingTop: Math.max(10, insets.top), paddingBottom: Math.max(10, insets.bottom) }]} testID={`${p}-deck-screen`}>
      <View style={fbSt.topBar}>
        {onClose ? (
          <TactilePressable testID={`${p}-deck-close`} pressScale={0.93} translateY={1} hitSlop={0} accessibilityRole="button" accessibilityLabel="Back" onPress={() => { sfx('click'); onClose(); }} style={fbSt.backBtn}>
            <Icon name="ui/back-arrow" size={18} color={COLORS.deepOnyx} noShadow />
          </TactilePressable>
        ) : null}
        <View style={fbSt.flex1Min0}>
          <View style={fbSt.rowGap5}>
            <Icon name={titleIcon} size={17} color={titleIconColor} noShadow />
            <Text style={fbSt.topTitle} numberOfLines={1}>{title}</Text>
          </View>
          <Text style={fbSt.topSub} testID={progressTestId} numberOfLines={1}>{subtitle}</Text>
        </View>
        {switchAction ? (
          <TactilePressable testID={switchAction.testID} pressScale={0.95} translateY={1} hitSlop={0} accessibilityRole="button" onPress={() => { sfx('click'); switchAction.onPress(); }} style={fbSt.switchPill}>
            <Icon name={switchAction.icon} size={13} color={COLORS.deepOnyx} noShadow />
            <Text style={fbSt.switchText} numberOfLines={1}>{switchAction.label}</Text>
          </TactilePressable>
        ) : null}
        {editingName ? (
          <View style={fbSt.rowGap4}>
            <TextInput testID={`${p}-author-input`} value={nameDraft} onChangeText={setNameDraft} onSubmitEditing={commitName} placeholder="Your name" placeholderTextColor="#8B8177" maxLength={32} autoFocus style={fbSt.nameInput} />
            <TactilePressable testID={`${p}-author-save`} pressScale={0.95} translateY={1} hitSlop={0} onPress={commitName} style={fbSt.nameSaveBtn}><Text style={fbSt.nameSaveText}>OK</Text></TactilePressable>
          </View>
        ) : (
          <TactilePressable testID={`${p}-author-pill`} pressScale={0.96} translateY={1} hitSlop={0} accessibilityRole="button" onPress={() => { sfx('click'); setEditingName(true); }} style={fbSt.authorPill}>
            <Text style={fbSt.authorText} numberOfLines={1}>As: {authorName}</Text>
          </TactilePressable>
        )}
      </View>

      <View style={fbSt.progressTrack}>
        <SmoothDeckProgressFill progressPct={progressPct} progressColor={progressColor} />
      </View>
      {tabsSlot}
      {afterTabsSlot}
      <PillStrip
        items={filters.map(f => ({ key: f.id, label: f.label, testID: `${p}-filter-${f.id}`, active: activeFilter === f.id }))}
        onSelect={id => { sfx('click'); onSelectFilter(id as FeedbackFilterId); }}
      />
      {afterFiltersSlot}

      <View style={fbSt.toolbarRow}>
        <View style={fbSt.searchWrap}>
          <Icon name="lorc/magnifying-glass" size={14} color="#6E6257" noShadow />
          <TextInput testID={`${p}-search-input`} value={search} onChangeText={onChangeSearch} placeholder={searchPlaceholder} placeholderTextColor="#8B8177" style={fbSt.searchInput} />
          {search ? (
            <TactilePressable testID={`${p}-search-clear`} pressScale={0.92} translateY={0} onPress={() => onChangeSearch('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Icon name="lorc/cross-mark" size={12} color="#6E6257" noShadow />
            </TactilePressable>
          ) : null}
        </View>
        <SegGroup
          options={[{ key: 'deck', label: 'Deck', testID: `${p}-mode-deck` }, { key: 'list', label: 'List', testID: `${p}-mode-list` }]}
          activeKey={viewMode}
          onSelect={m => { sfx('click'); onChangeViewMode(m as FeedbackViewMode); }}
        />
      </View>

      {isEmpty ? (
        <View style={fbSt.emptyState} testID={`${p}-empty-state`}>
          <Icon name="lorc/checked-shield" size={32} color={COLORS.tealSurface} noShadow />
          <Text style={fbSt.emptyTitle}>{emptyTitle}</Text>
          <Text style={fbSt.emptySub}>{emptySub}</Text>
          {showEmptyReset ? <TactilePressable testID={`${p}-empty-show-all`} pressScale={0.96} translateY={1} hitSlop={0} onPress={onEmptyReset} style={fbSt.emptyBtn}><Text style={fbSt.emptyBtnText}>Show All</Text></TactilePressable> : null}
        </View>
      ) : viewMode === 'list' ? (
        listSlot
      ) : (
        <ScrollView ref={deckScrollRef} style={fbSt.flex1} contentContainerStyle={[fbSt.deckContent, deckContentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={fbSt.rowBetween}>
            <TactilePressable testID={`${p}-deck-prev`} pressScale={0.96} translateY={1} hitSlop={0} onPress={() => onStep(-1)} disabled={itemCount <= 1} style={[fbSt.navBtn, itemCount <= 1 && fbSt.disabled]}>
              <Text style={fbSt.navBtnText}>← Prev</Text>
            </TactilePressable>
            <Text style={fbSt.navCounter} testID={`${p}-deck-counter`}>{activeIndex + 1} of {itemCount}</Text>
            <TactilePressable testID={`${p}-deck-next`} pressScale={0.96} translateY={1} hitSlop={0} onPress={() => onStep(1)} disabled={itemCount <= 1} style={[fbSt.navBtn, itemCount <= 1 && fbSt.disabled]}>
              <Text style={fbSt.navBtnText}>Next →</Text>
            </TactilePressable>
          </View>
          {deckBody}
          <Text style={fbSt.tipFooter}>{tipFooter}</Text>
        </ScrollView>
      )}
    </View>
  );
};

export const fbSt = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBeige },
  flex1: { flex: 1 },
  flex1Min0: { flex: 1, minWidth: 0 },
  flex1Col: { flex: 1, minWidth: 0, gap: 2 },
  rowGap4: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowGap5: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rowGap6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowGap8: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  card: { backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.module, borderWidth: 2, borderColor: COLORS.slateCharcoal, padding: 12, gap: 8 },
  disabled: { opacity: 0.45 },
  whiteText: { color: COLORS.canvasWhite },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: COLORS.ivoryCard, borderBottomWidth: 2, borderColor: COLORS.slateCharcoal },
  backBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 17, fontWeight: '900', color: COLORS.deepOnyx, flexShrink: 1 },
  topSub: { fontSize: 11, fontWeight: '700', color: '#6E6257', flexShrink: 1 },
  switchPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.actionYellow },
  switchText: { fontSize: 11.5, fontWeight: '900', color: COLORS.deepOnyx, flexShrink: 1 },
  authorPill: { maxWidth: 120, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1.5, borderColor: '#C5BCB2', backgroundColor: COLORS.canvasWhite },
  authorText: { fontSize: 11, fontWeight: '800', color: COLORS.slateCharcoal, flexShrink: 1 },
  nameInput: { width: 100, height: 30, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.canvasWhite, fontSize: 12, color: COLORS.deepOnyx },
  nameSaveBtn: { height: 30, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1.5, borderColor: COLORS.deepOnyx, backgroundColor: COLORS.actionYellow, alignItems: 'center', justifyContent: 'center' },
  nameSaveText: { fontSize: 11.5, fontWeight: '900', color: COLORS.deepOnyx },
  progressTrack: { height: 4, backgroundColor: '#DDD5CB', overflow: 'hidden' },
  progressFill: { height: '100%', width: '100%', transformOrigin: 'left center' },
  tabBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: COLORS.ivoryCard, borderBottomWidth: 1.5, borderColor: '#DDD5CB' },
  tabBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 6, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CEC4', backgroundColor: COLORS.canvasWhite, gap: 3 },
  tabBtnActive: { backgroundColor: COLORS.actionYellow, borderColor: COLORS.deepOnyx },
  tabLabel: { fontSize: 11.5, fontWeight: '800', color: '#6E6257', flexShrink: 1 },
  tabLabelActive: { color: COLORS.deepOnyx },
  tabCount: { fontSize: 10, fontWeight: '700', color: '#8B8177', fontVariant: ['tabular-nums'] },
  tabCountActive: { color: COLORS.slateCharcoal },
  stripScroll: { flexGrow: 0, maxHeight: 40, backgroundColor: COLORS.paperBeige },
  stripRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5 },
  stripPrefix: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6, color: '#6E6257' },
  filterPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4.5, borderRadius: 999, borderWidth: 1.5, borderColor: '#CFC6BC', backgroundColor: COLORS.canvasWhite },
  filterPillOn: { backgroundColor: COLORS.deepOnyx, borderColor: COLORS.deepOnyx },
  filterText: { fontSize: 11.5, fontWeight: '700', color: COLORS.slateCharcoal, flexShrink: 1 },
  filterTextOn: { color: COLORS.canvasWhite, fontWeight: '800' },
  pillDot: { width: 8, height: 8, borderRadius: 4 },
  pillSuffix: { fontSize: 10, fontWeight: '700', color: '#8B8177', fontVariant: ['tabular-nums'] },
  pillSuffixOn: { color: '#FDE68A' },
  reviewedDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.tealSurface },
  toolbarRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 5 },
  searchWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1.5, borderColor: '#CFC6BC', backgroundColor: COLORS.canvasWhite },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.slateCharcoal, paddingVertical: 0 },
  segGroup: { flexDirection: 'row', alignItems: 'stretch', borderRadius: 10, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, overflow: 'hidden', backgroundColor: COLORS.canvasWhite },
  segGroupCompact: { borderRadius: 8 },
  segPrefix: { justifyContent: 'center', paddingHorizontal: 5, backgroundColor: '#F3ECE4', borderRightWidth: 1, borderColor: '#D6CEC4' },
  segPrefixText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.4, color: '#6E6257' },
  segBtn: { paddingHorizontal: 10, paddingVertical: 7 },
  segBtnCompact: { paddingHorizontal: 5.5, paddingVertical: 4.5 },
  segText: { fontSize: 12, fontWeight: '800', color: COLORS.slateCharcoal },
  segTextCompact: { fontSize: 10.5, fontWeight: '800', color: COLORS.slateCharcoal, fontVariant: ['tabular-nums'] },
  deckContent: { paddingHorizontal: 12, paddingBottom: 28, gap: 10, maxWidth: 640, width: '100%', alignSelf: 'center' },
  navBtn: { paddingHorizontal: 12, paddingVertical: 6.5, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.canvasWhite },
  navBtnText: { fontSize: 12.5, fontWeight: '800', color: COLORS.slateCharcoal },
  navCounter: { fontSize: 12.5, fontWeight: '900', color: COLORS.deepOnyx, fontVariant: ['tabular-nums'] },
  listContent: { paddingHorizontal: 12, paddingBottom: 26, gap: 7, maxWidth: 680, width: '100%', alignSelf: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: RADIUS.module, borderWidth: 1.5, borderColor: '#CFC6BC', backgroundColor: COLORS.canvasWhite },
  listRowIcon: { width: 36, height: 36, borderRadius: 9, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center' },
  listRowTitle: { fontSize: 14, fontWeight: '900', color: COLORS.deepOnyx, flexShrink: 1 },
  listRowSub: { fontSize: 12, color: '#6E6257', flexShrink: 1 },
  listBadgesCol: { alignItems: 'flex-end', gap: 2.5 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999, borderWidth: 1.5 },
  statusPillText: { fontSize: 10.5, fontWeight: '800', flexShrink: 1 },
  microPill: { paddingHorizontal: 6.5, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1 },
  microPillText: { fontSize: 10, fontWeight: '800', flexShrink: 1 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 26, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '900', color: COLORS.deepOnyx, textAlign: 'center' },
  emptySub: { fontSize: 13, color: '#6E6257', textAlign: 'center', maxWidth: 300 },
  emptyBtn: { marginTop: 6, paddingHorizontal: 16, paddingVertical: 9, borderRadius: RADIUS.button, borderWidth: 2, borderColor: COLORS.deepOnyx, backgroundColor: COLORS.actionYellow },
  emptyBtnText: { fontSize: 13, fontWeight: '900', color: COLORS.deepOnyx },
  tipFooter: { fontSize: 11, lineHeight: 15.5, color: '#7A7066', textAlign: 'center', paddingHorizontal: 10, paddingTop: 2 },
});
