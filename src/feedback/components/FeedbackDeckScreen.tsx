/**
 * Full-Screen Mobile-First Item Feedback Deck (Weapons, Evolutions, Passives & Fighters).
 * Weapons & Fighters render grouped multi-section pages with independent composers.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { TactilePressable } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { COLORS, RADIUS } from '@/utils/colors';
import { getFeedbackCatalog, relatedItemsForFeedbackTarget, type FeedbackCatalogItem } from '../catalog';
import { isStudioFeedbackTargetType, type ItemFeedbackTargetType } from '../protocol';
import { syncMyFeedbackFromServer, useFeedbackStore } from '../store';
import { FeedbackComposer } from './FeedbackComposer';
import { FeedbackItemCard } from './FeedbackItemCard';
import {
  buildDeckFilters, DeckListRow, entryMatchesFilter, fbSt, FeedbackDeckShell,
  formatSyncSuffix, StatusPill, verdictPillStyle, type FeedbackFilterId, type FeedbackViewMode,
} from './feedbackUi';

const TABS: readonly { id: ItemFeedbackTargetType; label: string; icon: IconName }[] = [
  { id: 'weapon', label: 'Weapons', icon: 'lorc/crossed-swords' },
  { id: 'evolution', label: 'Evolutions', icon: 'lorc/crystal-shine' },
  { id: 'passive', label: 'Passives', icon: 'delapouite/sparkles' },
  { id: 'fighter', label: 'Fighters', icon: 'lorc/cat' },
];

export interface FeedbackDeckScreenProps {
  initialType?: ItemFeedbackTargetType;
  initialItemId?: string;
  onClose?: () => void;
  onSwitchToFx?: () => void;
}

export const FeedbackDeckScreen: React.FC<FeedbackDeckScreenProps> = ({
  initialType = 'weapon', initialItemId, onClose, onSwitchToFx,
}) => {
  const store = useFeedbackStore();
  const allItems = useMemo(() => getFeedbackCatalog(), []);
  const deckScrollRef = useRef<ScrollView | null>(null);
  const sectionYRef = useRef<Record<string, number>>({});

  const [activeTab, setActiveTab] = useState<ItemFeedbackTargetType>(initialType);
  const [filter, setFilter] = useState<FeedbackFilterId>(initialItemId ? 'all' : 'unreviewed');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<FeedbackViewMode>('deck');
  const [focusedKey, setFocusedKey] = useState<string | null>(initialItemId ? `${initialType}:${initialItemId}` : null);

  useEffect(() => { void syncMyFeedbackFromServer(); }, []);
  useEffect(() => {
    setActiveTab(initialType);
    if (initialItemId) { setFilter('all'); setFocusedKey(`${initialType}:${initialItemId}`); }
    else setFocusedKey(null);
  }, [initialType, initialItemId]);

  const childrenByParentKey = useMemo(() => {
    const map = new Map<string, FeedbackCatalogItem[]>();
    for (const item of allItems) {
      if (item.targetType === 'weapon' || item.targetType === 'fighter') {
        map.set(item.key, relatedItemsForFeedbackTarget(item.targetType, item.targetId).slice(1));
      }
    }
    return map;
  }, [allItems]);

  const { tabCounts, totalReviewedCount, addressedCount } = useMemo(() => {
    const counts: Record<ItemFeedbackTargetType, { total: number; reviewed: number }> = {
      weapon: { total: 0, reviewed: 0 }, evolution: { total: 0, reviewed: 0 },
      passive: { total: 0, reviewed: 0 }, fighter: { total: 0, reviewed: 0 },
    };
    let reviewed = 0;
    for (const item of allItems) {
      if (isStudioFeedbackTargetType(item.targetType)) continue;
      counts[item.targetType].total += 1;
      if (store.entriesByKey[item.key]) { counts[item.targetType].reviewed += 1; reviewed += 1; }
    }
    const addressed = Object.values(store.entriesByKey).filter(e => e?.status === 'addressed' && !isStudioFeedbackTargetType(e.targetType)).length;
    return { tabCounts: counts, totalReviewedCount: reviewed, addressedCount: addressed };
  }, [allItems, store.entriesByKey]);

  const isGroupedTab = activeTab === 'weapon' || activeTab === 'fighter';
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter(item => {
      if (item.targetType !== activeTab || (q && !item.searchHaystack.includes(q))) return false;
      const parts = item.targetType === 'weapon' || item.targetType === 'fighter' ? [item, ...(childrenByParentKey.get(item.key) ?? [])] : [item];
      return parts.some(part => entryMatchesFilter(store.entriesByKey[part.key], filter));
    });
  }, [allItems, activeTab, filter, search, store.entriesByKey, childrenByParentKey]);

  const activeIndex = filteredItems.length === 0 ? -1 : Math.max(0, focusedKey ? filteredItems.findIndex(i => i.key === focusedKey) : 0);
  const currentItem = activeIndex >= 0 ? (filteredItems[activeIndex] ?? null) : null;
  const currentChildren = currentItem && isGroupedTab ? (childrenByParentKey.get(currentItem.key) ?? []) : [];
  const currentGroupParts = currentItem ? [currentItem, ...currentChildren] : [];
  const currentGroupRated = currentGroupParts.reduce((s, part) => s + (store.entriesByKey[part.key] ? 1 : 0), 0);

  const jumpToKey = (key: string) => {
    sectionYRef.current = {};
    setFocusedKey(key);
    deckScrollRef.current?.scrollTo({ y: 0, animated: true });
  };
  const goStep = (delta: number) => {
    if (filteredItems.length === 0) return;
    sfx('click');
    jumpToKey(filteredItems[(activeIndex + delta + filteredItems.length) % filteredItems.length].key);
  };
  const handleSaveAndNext = () => {
    if (filteredItems.length <= 1) return;
    const next = filteredItems[activeIndex + 1] ?? filteredItems[0];
    if (next && next.key !== currentItem?.key) jumpToKey(next.key);
  };

  const pageNoun = activeTab === 'weapon' ? 'Weapon' : activeTab === 'fighter' ? 'Fighter' : 'Item';
  const childNoun = activeTab === 'weapon' ? 'EVOLUTION' : 'PASSIVE';
  const baseNoun = activeTab === 'weapon' ? 'BASE WEAPON' : 'BASE FIGHTER';

  return (
    <FeedbackDeckShell
      testIdPrefix="feedback" progressTestId="feedback-deck-progress-text"
      title="Feedback Deck" titleIcon="delapouite/scroll-quill"
      subtitle={`${totalReviewedCount} / ${allItems.length} reviewed${formatSyncSuffix(store, 'queued offline')}`}
      progressPct={allItems.length > 0 ? totalReviewedCount / allItems.length : 0}
      onClose={onClose}
      switchAction={onSwitchToFx ? { testID: 'feedback-deck-switch-fx', icon: 'lorc/bright-explosion', label: 'FX & Audio', onPress: onSwitchToFx } : undefined}
      authorName={store.authorName}
      tabsSlot={
        <View style={fbSt.tabBar}>
          {TABS.map(tab => {
            const active = activeTab === tab.id;
            const c = tabCounts[tab.id];
            return (
              <TactilePressable
                key={tab.id} testID={`feedback-tab-${tab.id}`} pressScale={0.96} translateY={1} hitSlop={0} accessibilityRole="tab" accessibilityState={{ selected: active }}
                onPress={() => { sfx('click'); setActiveTab(tab.id); setFocusedKey(null); sectionYRef.current = {}; }}
                style={[fbSt.tabBtn, active && fbSt.tabBtnActive]}
              >
                <Icon name={tab.icon} size={14} color={active ? COLORS.deepOnyx : '#6E6257'} noShadow />
                <Text style={[fbSt.tabLabel, active && fbSt.tabLabelActive]} numberOfLines={1}>{tab.label}</Text>
                <Text style={[fbSt.tabCount, active && fbSt.tabCountActive]}>{c.reviewed}/{c.total}</Text>
              </TactilePressable>
            );
          })}
        </View>
      }
      filters={buildDeckFilters({ fixedCount: addressedCount, deleteLabel: 'Cut List' })}
      activeFilter={filter}
      onSelectFilter={id => { setFilter(id); setFocusedKey(null); sectionYRef.current = {}; }}
      search={search}
      onChangeSearch={val => { setSearch(val); setFocusedKey(null); }}
      searchPlaceholder={activeTab === 'weapon' ? 'Search weapons or evolutions...' : activeTab === 'fighter' ? 'Search fighters or passives...' : `Search ${activeTab}s...`}
      viewMode={viewMode}
      onChangeViewMode={setViewMode}
      isEmpty={filteredItems.length === 0}
      emptyTitle={filter === 'unreviewed' && !search ? `All ${activeTab}s reviewed!` : 'No matching items'}
      emptySub={filter === 'unreviewed' && !search ? 'Switch tabs above or tap All to revisit your notes.' : 'Try clearing your search or switching to All.'}
      showEmptyReset={filter !== 'all'}
      onEmptyReset={() => { setFilter('all'); setSearch(''); }}
      listSlot={
        <FlatList
          data={filteredItems} keyExtractor={item => item.key} contentContainerStyle={fbSt.listContent} keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const entry = store.entriesByKey[item.key];
            const pill = verdictPillStyle(entry);
            const children = isGroupedTab ? (childrenByParentKey.get(item.key) ?? []) : [];
            const childRated = children.reduce((s, c) => s + (store.entriesByKey[c.key] ? 1 : 0), 0);
            const groupTotal = 1 + children.length;
            const groupRated = (entry ? 1 : 0) + childRated;
            return (
              <DeckListRow
                testID={`feedback-list-row-${item.targetType}-${item.targetId}`}
                icon={item.icon} title={item.name}
                subtitle={entry?.note || (isGroupedTab ? `${groupRated}/${groupTotal} rated · ${childRated}/${children.length} ${activeTab === 'weapon' ? 'evos' : 'passives'}` : item.subtitle)}
                badges={
                  <>
                    <StatusPill label={isGroupedTab ? `Base: ${pill.label}` : pill.label} bg={pill.bg} border={pill.border} text={pill.text} />
                    {isGroupedTab && children.length > 0 ? <Text style={st.listSub}>{groupRated}/{groupTotal} parts</Text>
                      : entry?.history?.length ? <Text style={st.listSub}>{entry.history.length} {entry.history.length === 1 ? 'round' : 'rounds'}</Text> : null}
                  </>
                }
                onPress={() => { sfx('click'); sectionYRef.current = {}; setFocusedKey(item.key); setViewMode('deck'); }}
              />
            );
          }}
        />
      }
      deckScrollRef={deckScrollRef} itemCount={filteredItems.length} activeIndex={activeIndex} onStep={goStep}
      deckBody={
        currentItem && isGroupedTab ? (
          <>
            <View style={st.groupStrip} testID="feedback-group-strip">
              <View style={fbSt.rowBetween}>
                <Text style={st.groupTitle} numberOfLines={1}>{currentItem.name} — {currentGroupRated}/{currentGroupParts.length} rated</Text>
                <Text style={st.groupHint}>Tap to jump</Text>
              </View>
              <View style={fbSt.rowWrap}>
                {currentGroupParts.map((part, idx) => {
                  const pe = store.entriesByKey[part.key];
                  const pill = verdictPillStyle(pe);
                  const shortTitle = idx === 0 ? 'Base' : `${idx}. ${part.name}`;
                  return (
                    <TactilePressable
                      key={part.key} testID={`feedback-jump-${part.targetType}-${part.targetId}`} pressScale={0.96} translateY={1} hitSlop={0}
                      onPress={() => { sfx('click'); const y = sectionYRef.current[part.key]; if (typeof y === 'number') deckScrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }); }}
                      style={[st.jumpPill, pe ? { backgroundColor: pill.bg, borderColor: pill.border } : null]}
                    >
                      <Text style={[st.jumpText, pe ? { color: pill.text, fontWeight: '800' } : null]} numberOfLines={1}>{pe ? `✓ ${shortTitle}` : shortTitle}</Text>
                    </TactilePressable>
                  );
                })}
              </View>
            </View>
            {currentGroupParts.map((part, idx) => {
              const isBase = idx === 0;
              const accent = isBase ? COLORS.tealSurface : '#6D28D9';
              return (
                <View key={part.key} style={st.secBlock} testID={`feedback-section-${part.targetType}-${part.targetId}`} onLayout={e => { sectionYRef.current[part.key] = e.nativeEvent.layout.y; }}>
                  <View style={fbSt.rowGap8}>
                    <View style={[st.eyebrowPill, { backgroundColor: accent }]}><Text style={st.eyebrowText}>{isBase ? baseNoun : `${childNoun} ${idx} OF ${currentChildren.length}`}</Text></View>
                    <Text style={st.eyebrowName} numberOfLines={1}>{part.name}</Text>
                  </View>
                  <FeedbackItemCard item={part} hideRelated={isBase} />
                  <FeedbackComposer
                    targetType={part.targetType} targetId={part.targetId} existing={store.entriesByKey[part.key]}
                    headerLabel={isBase ? `${baseNoun} FEEDBACK` : `${childNoun} ${idx} FEEDBACK · ${part.name}`} headerAccent={accent} compact
                  />
                </View>
              );
            })}
            {filteredItems.length > 1 ? (
              <View style={st.bottomNav}>
                <TactilePressable testID="feedback-deck-bottom-prev" pressScale={0.96} translateY={1} hitSlop={0} onPress={() => goStep(-1)} style={st.bottomPrev}><Text style={st.bottomPrevText}>← Prev {pageNoun}</Text></TactilePressable>
                <TactilePressable testID="feedback-deck-bottom-next" pressScale={0.97} translateY={1} hitSlop={0} onPress={() => goStep(1)} style={st.bottomNext}><Text style={st.bottomNextText}>Next {pageNoun} ({currentGroupRated}/{currentGroupParts.length} rated) →</Text></TactilePressable>
              </View>
            ) : null}
          </>
        ) : currentItem ? (
          <>
            <FeedbackItemCard item={currentItem} />
            <FeedbackComposer
              targetType={currentItem.targetType} targetId={currentItem.targetId} existing={store.entriesByKey[currentItem.key]}
              headerLabel={`${currentItem.targetType === 'evolution' ? 'EVOLUTION' : 'PASSIVE'} FEEDBACK · ${currentItem.name}`}
              headerAccent="#6D28D9" onSaveAndNext={filteredItems.length > 1 ? handleSaveAndNext : undefined}
            />
          </>
        ) : null
      }
      tipFooter="Tip: Long-press any base weapon, evolution, fighter, or passive in-game to rate that exact item on the spot."
    />
  );
};

const st = StyleSheet.create({
  groupStrip: { backgroundColor: COLORS.ivoryCard, borderRadius: RADIUS.module, borderWidth: 1.5, borderColor: '#CFC6BC', padding: 9, gap: 7 },
  groupTitle: { fontSize: 12.5, fontWeight: '900', color: COLORS.deepOnyx, flexShrink: 1 },
  groupHint: { fontSize: 11, fontWeight: '700', color: '#8B8177' },
  jumpPill: { flexGrow: 1, flexBasis: '22%', minWidth: 74, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 999, borderWidth: 1.5, borderColor: '#D6CEC4', backgroundColor: COLORS.canvasWhite, alignItems: 'center' },
  jumpText: { fontSize: 11, fontWeight: '700', color: COLORS.slateCharcoal },
  secBlock: { gap: 8, paddingTop: 4 },
  eyebrowPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  eyebrowText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.6, color: COLORS.canvasWhite },
  eyebrowName: { fontSize: 13.5, fontWeight: '800', color: COLORS.slateCharcoal, flexShrink: 1 },
  bottomNav: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  bottomPrev: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: RADIUS.button, borderWidth: 2, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.canvasWhite },
  bottomPrevText: { fontSize: 13, fontWeight: '800', color: COLORS.slateCharcoal },
  bottomNext: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 12, borderRadius: RADIUS.button, borderWidth: 2, borderColor: COLORS.deepOnyx, backgroundColor: COLORS.actionYellow },
  bottomNextText: { fontSize: 13.5, fontWeight: '900', color: COLORS.deepOnyx },
  listSub: { fontSize: 10.5, fontWeight: '700', color: '#8B8177' },
});
