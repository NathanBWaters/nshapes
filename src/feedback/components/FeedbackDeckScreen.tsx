/**
 * Full-Screen Mobile-First Item Feedback Deck (Weapons, Evolutions, Passives & Fighters).
 *
 * Accessible to everyone from Settings -> "Feedback" (and `/feedback`).
 *
 * Grouped 4-section review pages:
 * - On the **Weapons** tab, each page shows the **Base Weapon** + all **3 Evolutions**,
 *   with 4 dedicated feedback sections on the same scrollable page (plus a 4-part jump strip).
 * - On the **Fighters** tab, each page shows the **Base Fighter** + all **3 Late-Game Passives**,
 *   with 4 dedicated feedback sections on the same scrollable page.
 * - **Evolutions** & **Passives** tabs remain available for direct single-item slicing/search.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { sfx } from '@/audio';
import { COLORS, RADIUS } from '@/utils/colors';
import {
  getFeedbackCatalog,
  relatedItemsForFeedbackTarget,
  type FeedbackCatalogItem,
} from '../catalog';
import {
  isStudioFeedbackTargetType,
  type FeedbackVerdict,
  type ItemFeedbackEntry,
  type ItemFeedbackTargetType,
} from '../protocol';
import {
  setFeedbackAuthorName,
  syncMyFeedbackFromServer,
  useFeedbackStore,
} from '../store';
import { FeedbackComposer } from './FeedbackComposer';
import { FeedbackItemCard } from './FeedbackItemCard';

type FilterId = 'unreviewed' | 'needs_work' | 'delete' | 'addressed' | 'love' | 'all';
type ViewMode = 'deck' | 'list';

interface TabSpec {
  id: ItemFeedbackTargetType;
  label: string;
  icon: IconName;
}

const TABS: readonly TabSpec[] = [
  { id: 'weapon', label: 'Weapons', icon: 'lorc/crossed-swords' },
  { id: 'evolution', label: 'Evolutions', icon: 'lorc/crystal-shine' },
  { id: 'passive', label: 'Passives', icon: 'delapouite/sparkles' },
  { id: 'fighter', label: 'Fighters', icon: 'lorc/cat' },
];

const FILTERS: readonly { id: FilterId; label: string }[] = [
  { id: 'unreviewed', label: 'Unreviewed' },
  { id: 'all', label: 'All' },
  { id: 'needs_work', label: 'Needs Work' },
  { id: 'delete', label: 'Cut List' },
  { id: 'addressed', label: 'Fixed' },
  { id: 'love', label: 'Loved' },
];

function verdictPillStyle(entry: ItemFeedbackEntry | undefined): {
  label: string;
  bg: string;
  border: string;
  text: string;
} {
  if (!entry) {
    return { label: 'Unreviewed', bg: COLORS.paperBeige, border: '#CFC6BC', text: '#6E6257' };
  }
  if (entry.status === 'addressed') {
    return { label: 'Fixed', bg: '#ECFDF5', border: COLORS.tealSurface, text: COLORS.tealSurface };
  }
  const map: Record<FeedbackVerdict, { label: string; bg: string; border: string; text: string }> = {
    love: { label: 'Love', bg: '#CCFBF1', border: COLORS.tealSurface, text: '#0F766E' },
    ok: { label: 'Fine', bg: '#E0F2FE', border: '#0369A1', text: '#0369A1' },
    needs_work: { label: 'Needs work', bg: '#FEF3C7', border: '#B45309', text: '#92400E' },
    delete: { label: 'Cut', bg: '#FEE2E2', border: COLORS.redSurface, text: '#B91C1C' },
  };
  return map[entry.verdict];
}

function entryMatchesFilter(entry: ItemFeedbackEntry | undefined, filter: FilterId): boolean {
  if (filter === 'unreviewed') return !entry;
  if (filter === 'needs_work') return entry?.verdict === 'needs_work' && entry.status !== 'addressed';
  if (filter === 'delete') return entry?.verdict === 'delete' && entry.status !== 'addressed';
  if (filter === 'addressed') return entry?.status === 'addressed';
  if (filter === 'love') return entry?.verdict === 'love';
  return true;
}

export interface FeedbackDeckScreenProps {
  initialType?: ItemFeedbackTargetType;
  initialItemId?: string;
  onClose?: () => void;
  onSwitchToFx?: () => void;
}

export const FeedbackDeckScreen: React.FC<FeedbackDeckScreenProps> = ({
  initialType = 'weapon',
  initialItemId,
  onClose,
  onSwitchToFx,
}) => {
  const insets = useSafeAreaInsets();
  const store = useFeedbackStore();
  const allItems = useMemo(() => getFeedbackCatalog(), []);
  const deckScrollRef = useRef<ScrollView | null>(null);
  const sectionYRef = useRef<Record<string, number>>({});

  const [activeTab, setActiveTab] = useState<ItemFeedbackTargetType>(initialType);
  const [filter, setFilter] = useState<FilterId>(initialItemId ? 'all' : 'unreviewed');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('deck');
  const [focusedKey, setFocusedKey] = useState<string | null>(
    initialItemId ? `${initialType}:${initialItemId}` : null,
  );
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(store.authorName);

  useEffect(() => {
    void syncMyFeedbackFromServer();
  }, []);

  useEffect(() => {
    setActiveTab(initialType);
    if (initialItemId) {
      setFilter('all');
      setFocusedKey(`${initialType}:${initialItemId}`);
    } else {
      setFocusedKey(null);
    }
  }, [initialType, initialItemId]);

  useEffect(() => {
    setNameDraft(store.authorName);
  }, [store.authorName]);

  // Precompute children (3 evolutions per weapon, 3 scaling passives per fighter)
  const childrenByParentKey = useMemo(() => {
    const map = new Map<string, FeedbackCatalogItem[]>();
    for (const item of allItems) {
      if (item.targetType === 'weapon' || item.targetType === 'fighter') {
        const rel = relatedItemsForFeedbackTarget(item.targetType, item.targetId).slice(1);
        map.set(item.key, rel);
      }
    }
    return map;
  }, [allItems]);

  const tabCounts = useMemo(() => {
    const totals: Record<ItemFeedbackTargetType, { total: number; reviewed: number }> = {
      weapon: { total: 0, reviewed: 0 },
      evolution: { total: 0, reviewed: 0 },
      passive: { total: 0, reviewed: 0 },
      fighter: { total: 0, reviewed: 0 },
    };
    for (const item of allItems) {
      if (isStudioFeedbackTargetType(item.targetType)) continue;
      totals[item.targetType].total += 1;
      if (store.entriesByKey[item.key]) {
        totals[item.targetType].reviewed += 1;
      }
    }
    return totals;
  }, [allItems, store.entriesByKey]);

  const totalCatalogCount = allItems.length;
  const totalReviewedCount = useMemo(
    () => allItems.reduce((sum, item) => sum + (store.entriesByKey[item.key] ? 1 : 0), 0),
    [allItems, store.entriesByKey],
  );
  const addressedCount = useMemo(
    () =>
      Object.values(store.entriesByKey).filter(
        entry => entry?.status === 'addressed' && !isStudioFeedbackTargetType(entry.targetType),
      ).length,
    [store.entriesByKey],
  );

  const isGroupedTab = activeTab === 'weapon' || activeTab === 'fighter';

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter(item => {
      if (item.targetType !== activeTab) return false;
      if (q && !item.searchHaystack.includes(q)) return false;

      if (item.targetType === 'weapon' || item.targetType === 'fighter') {
        const children = childrenByParentKey.get(item.key) ?? [];
        const groupItems = [item, ...children];
        return groupItems.some(part => entryMatchesFilter(store.entriesByKey[part.key], filter));
      }

      return entryMatchesFilter(store.entriesByKey[item.key], filter);
    });
  }, [allItems, activeTab, filter, search, store.entriesByKey, childrenByParentKey]);

  const activeIndex = useMemo(() => {
    if (filteredItems.length === 0) return -1;
    if (focusedKey) {
      const idx = filteredItems.findIndex(i => i.key === focusedKey);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [filteredItems, focusedKey]);

  const currentItem: FeedbackCatalogItem | null =
    activeIndex >= 0 ? filteredItems[activeIndex] ?? null : null;

  const currentChildren: FeedbackCatalogItem[] = useMemo(() => {
    if (!currentItem || !isGroupedTab) return [];
    return childrenByParentKey.get(currentItem.key) ?? [];
  }, [currentItem, isGroupedTab, childrenByParentKey]);

  const currentGroupParts = useMemo(
    () => (currentItem ? [currentItem, ...currentChildren] : []),
    [currentItem, currentChildren],
  );

  const currentGroupRatedCount = useMemo(
    () => currentGroupParts.reduce((sum, part) => sum + (store.entriesByKey[part.key] ? 1 : 0), 0),
    [currentGroupParts, store.entriesByKey],
  );

  const scrollToTop = () => {
    deckScrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const scrollToSection = (key: string) => {
    sfx('click');
    const y = sectionYRef.current[key];
    if (typeof y === 'number') {
      deckScrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
    }
  };

  const goStep = (delta: number) => {
    if (filteredItems.length === 0) return;
    sfx('click');
    const nextIdx = (activeIndex + delta + filteredItems.length) % filteredItems.length;
    sectionYRef.current = {};
    setFocusedKey(filteredItems[nextIdx].key);
    scrollToTop();
  };

  const handleSaveAndNext = () => {
    if (filteredItems.length <= 1) return;
    const nextItem = filteredItems[activeIndex + 1] ?? filteredItems[0];
    if (nextItem && nextItem.key !== currentItem?.key) {
      sectionYRef.current = {};
      setFocusedKey(nextItem.key);
      scrollToTop();
    }
  };

  const handleCommitName = () => {
    setFeedbackAuthorName(nameDraft);
    setEditingName(false);
    sfx('confirm');
  };

  const progressPct = totalCatalogCount > 0 ? totalReviewedCount / totalCatalogCount : 0;
  const pageNoun = activeTab === 'weapon' ? 'Weapon' : activeTab === 'fighter' ? 'Fighter' : 'Item';
  const childNoun = activeTab === 'weapon' ? 'EVOLUTION' : 'PASSIVE';
  const baseNoun = activeTab === 'weapon' ? 'BASE WEAPON' : 'BASE FIGHTER';

  return (
    <View
      style={[
        st.root,
        {
          paddingTop: Math.max(10, insets.top),
          paddingBottom: Math.max(10, insets.bottom),
        },
      ]}
      testID="feedback-deck-screen"
    >
      {/* Top Bar */}
      <View style={st.topBar}>
        {onClose ? (
          <TouchableOpacity
            testID="feedback-deck-close"
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => {
              sfx('click');
              onClose();
            }}
            style={st.backBtn}
          >
            <Icon name="ui/back-arrow" size={18} color={COLORS.deepOnyx} noShadow />
          </TouchableOpacity>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={st.topTitleRow}>
            <Icon name="delapouite/scroll-quill" size={18} color={COLORS.deepOnyx} noShadow />
            <Text style={st.topTitle} numberOfLines={1}>Feedback Deck</Text>
          </View>
          <Text style={st.topSub} testID="feedback-deck-progress-text">
            {totalReviewedCount} / {totalCatalogCount} reviewed
            {store.pendingCount > 0
              ? ` · ${store.pendingCount} queued offline`
              : store.syncing
                ? ' · Syncing...'
                : ' · Synced'}
          </Text>
        </View>

        {onSwitchToFx ? (
          <TouchableOpacity
            testID="feedback-deck-switch-fx"
            accessibilityRole="button"
            onPress={() => {
              sfx('click');
              onSwitchToFx();
            }}
            style={st.fxSwitchPill}
          >
            <Icon name="lorc/bright-explosion" size={13} color={COLORS.deepOnyx} noShadow />
            <Text style={st.fxSwitchText} numberOfLines={1}>FX &amp; Audio</Text>
          </TouchableOpacity>
        ) : null}

        {/* Editable Reviewer Name Pill */}
        {editingName ? (
          <View style={st.nameEditRow}>
            <TextInput
              testID="feedback-author-input"
              value={nameDraft}
              onChangeText={setNameDraft}
              onSubmitEditing={handleCommitName}
              placeholder="Your name"
              placeholderTextColor="#8B8177"
              maxLength={32}
              autoFocus
              style={st.nameInput}
            />
            <TouchableOpacity
              testID="feedback-author-save"
              onPress={handleCommitName}
              style={st.nameSaveBtn}
            >
              <Text style={st.nameSaveText}>OK</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            testID="feedback-author-pill"
            accessibilityRole="button"
            onPress={() => {
              sfx('click');
              setEditingName(true);
            }}
            style={st.authorPill}
          >
            <Text style={st.authorPillText} numberOfLines={1}>
              As: {store.authorName}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Overall Progress Bar */}
      <View style={st.progressTrack}>
        <View
          style={[
            st.progressFill,
            { transform: [{ scaleX: Math.max(0.01, Math.min(1, progressPct)) }] },
          ]}
        />
      </View>

      {/* 4 Category Tabs */}
      <View style={st.tabBar}>
        {TABS.map(tab => {
          const active = activeTab === tab.id;
          const counts = tabCounts[tab.id];
          return (
            <TouchableOpacity
              key={tab.id}
              testID={`feedback-tab-${tab.id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                sfx('click');
                setActiveTab(tab.id);
                setFocusedKey(null);
                sectionYRef.current = {};
              }}
              activeOpacity={0.85}
              style={[st.tabBtn, active && st.tabBtnActive]}
            >
              <Icon
                name={tab.icon}
                size={14}
                color={active ? COLORS.deepOnyx : '#6E6257'}
                noShadow
              />
              <Text style={[st.tabLabel, active && st.tabLabelActive]} numberOfLines={1}>
                {tab.label}
              </Text>
              <Text style={[st.tabCount, active && st.tabCountActive]}>
                {counts.reviewed}/{counts.total}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Filter Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={st.filterScroll}
        contentContainerStyle={st.filterRow}
      >
        {FILTERS.map(f => {
          const active = filter === f.id;
          const label =
            f.id === 'addressed' && addressedCount > 0
              ? `Fixed (${addressedCount})`
              : f.label;
          return (
            <TouchableOpacity
              key={f.id}
              testID={`feedback-filter-${f.id}`}
              onPress={() => {
                sfx('click');
                setFilter(f.id);
                setFocusedKey(null);
                sectionYRef.current = {};
              }}
              activeOpacity={0.8}
              style={[st.filterPill, active && st.filterPillActive]}
            >
              <Text style={[st.filterText, active && st.filterTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Search + View Mode Switcher */}
      <View style={st.toolbarRow}>
        <View style={st.searchWrap}>
          <Icon name="lorc/magnifying-glass" size={14} color="#6E6257" noShadow />
          <TextInput
            testID="feedback-search-input"
            value={search}
            onChangeText={val => {
              setSearch(val);
              setFocusedKey(null);
            }}
            placeholder={
              activeTab === 'weapon'
                ? 'Search weapons or evolutions...'
                : activeTab === 'fighter'
                  ? 'Search fighters or passives...'
                  : `Search ${activeTab}s...`
            }
            placeholderTextColor="#8B8177"
            style={st.searchInput}
          />
          {search ? (
            <TouchableOpacity
              testID="feedback-search-clear"
              onPress={() => setSearch('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Icon name="lorc/cross-mark" size={12} color="#6E6257" noShadow />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={st.modeToggle}>
          <TouchableOpacity
            testID="feedback-mode-deck"
            onPress={() => {
              sfx('click');
              setViewMode('deck');
            }}
            style={[st.modeBtn, viewMode === 'deck' && st.modeBtnActive]}
          >
            <Text style={[st.modeText, viewMode === 'deck' && st.modeTextActive]}>Deck</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="feedback-mode-list"
            onPress={() => {
              sfx('click');
              setViewMode('list');
            }}
            style={[st.modeBtn, viewMode === 'list' && st.modeBtnActive]}
          >
            <Text style={[st.modeText, viewMode === 'list' && st.modeTextActive]}>List</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content Area */}
      {filteredItems.length === 0 ? (
        <View style={st.emptyState} testID="feedback-empty-state">
          <Icon name="lorc/checked-shield" size={32} color={COLORS.tealSurface} noShadow />
          <Text style={st.emptyTitle}>
            {filter === 'unreviewed' && !search
              ? `All ${activeTab}s reviewed!`
              : 'No matching items'}
          </Text>
          <Text style={st.emptySub}>
            {filter === 'unreviewed' && !search
              ? 'Switch tabs above or tap All to revisit your notes.'
              : 'Try clearing your search or switching to All.'}
          </Text>
          {filter !== 'all' ? (
            <TouchableOpacity
              testID="feedback-empty-show-all"
              onPress={() => {
                setFilter('all');
                setSearch('');
              }}
              style={st.emptyBtn}
            >
              <Text style={st.emptyBtnText}>Show All</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : viewMode === 'list' ? (
        <FlatList
          data={filteredItems}
          keyExtractor={item => item.key}
          contentContainerStyle={st.listContent}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const entry = store.entriesByKey[item.key];
            const pill = verdictPillStyle(entry);
            const children = isGroupedTab ? (childrenByParentKey.get(item.key) ?? []) : [];
            const childRated = children.reduce(
              (sum, c) => sum + (store.entriesByKey[c.key] ? 1 : 0),
              0,
            );
            const groupTotal = 1 + children.length;
            const groupRated = (entry ? 1 : 0) + childRated;
            return (
              <TouchableOpacity
                testID={`feedback-list-row-${item.targetType}-${item.targetId}`}
                onPress={() => {
                  sfx('click');
                  sectionYRef.current = {};
                  setFocusedKey(item.key);
                  setViewMode('deck');
                }}
                activeOpacity={0.82}
                style={st.listRow}
              >
                <View style={st.listRowIcon}>
                  <Icon name={item.icon} size={20} color={COLORS.slateCharcoal} noShadow />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={st.listRowTitle} numberOfLines={1}>{item.name}</Text>
                  <Text style={st.listRowSub} numberOfLines={1}>
                    {entry?.note
                      ? entry.note
                      : isGroupedTab
                        ? `${groupRated}/${groupTotal} rated · ${childRated}/${children.length} ${activeTab === 'weapon' ? 'evos' : 'passives'}`
                        : item.subtitle}
                  </Text>
                </View>
                <View style={st.listBadgesCol}>
                  <View
                    style={[
                      st.statusPill,
                      { backgroundColor: pill.bg, borderColor: pill.border },
                    ]}
                  >
                    <Text style={[st.statusPillText, { color: pill.text }]}>
                      {isGroupedTab ? `Base: ${pill.label}` : pill.label}
                    </Text>
                  </View>
                  {isGroupedTab && children.length > 0 ? (
                    <Text style={st.listSubCount}>
                      {groupRated}/{groupTotal} parts
                    </Text>
                  ) : entry?.history && entry.history.length > 0 ? (
                    <Text style={st.listSubCount}>
                      {entry.history.length} {entry.history.length === 1 ? 'round' : 'rounds'}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        <ScrollView
          ref={deckScrollRef}
          style={st.deckScroll}
          contentContainerStyle={st.deckContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Prev / Counter / Next Bar */}
          <View style={st.navRow}>
            <TouchableOpacity
              testID="feedback-deck-prev"
              onPress={() => goStep(-1)}
              disabled={filteredItems.length <= 1}
              style={[st.navBtn, filteredItems.length <= 1 && st.navBtnDisabled]}
            >
              <Text style={st.navBtnText}>← Prev</Text>
            </TouchableOpacity>
            <Text style={st.navCounter} testID="feedback-deck-counter">
              {activeIndex + 1} of {filteredItems.length}
            </Text>
            <TouchableOpacity
              testID="feedback-deck-next"
              onPress={() => goStep(1)}
              disabled={filteredItems.length <= 1}
              style={[st.navBtn, filteredItems.length <= 1 && st.navBtnDisabled]}
            >
              <Text style={st.navBtnText}>Next →</Text>
            </TouchableOpacity>
          </View>

          {currentItem && isGroupedTab ? (
            <>
              {/* Quick 4-Part Progress & Jump Strip (Base + 3 Evolutions / Passives) */}
              <View style={st.groupStrip} testID="feedback-group-strip">
                <View style={st.groupStripHeader}>
                  <Text style={st.groupStripTitle} numberOfLines={1}>
                    {currentItem.name} — {currentGroupRatedCount}/{currentGroupParts.length} rated
                  </Text>
                  <Text style={st.groupStripHint}>Tap to jump</Text>
                </View>
                <View style={st.groupJumpRow}>
                  {currentGroupParts.map((part, idx) => {
                    const partEntry = store.entriesByKey[part.key];
                    const pill = verdictPillStyle(partEntry);
                    const isBase = idx === 0;
                    const shortTitle = isBase ? 'Base' : `${idx}. ${part.name}`;
                    return (
                      <TouchableOpacity
                        key={part.key}
                        testID={`feedback-jump-${part.targetType}-${part.targetId}`}
                        onPress={() => scrollToSection(part.key)}
                        activeOpacity={0.8}
                        style={[
                          st.groupJumpPill,
                          partEntry
                            ? { backgroundColor: pill.bg, borderColor: pill.border }
                            : null,
                        ]}
                      >
                        <Text
                          style={[
                            st.groupJumpText,
                            partEntry ? { color: pill.text, fontWeight: '800' } : null,
                          ]}
                          numberOfLines={1}
                        >
                          {partEntry ? `✓ ${shortTitle}` : shortTitle}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Section 1: Base Weapon / Base Fighter */}
              <View
                style={st.sectionBlock}
                testID={`feedback-section-${currentItem.targetType}-${currentItem.targetId}`}
                onLayout={e => {
                  sectionYRef.current[currentItem.key] = e.nativeEvent.layout.y;
                }}
              >
                <View style={st.sectionEyebrowRow}>
                  <View style={[st.sectionEyebrowPill, { backgroundColor: COLORS.tealSurface }]}>
                    <Text style={st.sectionEyebrowText}>{baseNoun}</Text>
                  </View>
                  <Text style={st.sectionEyebrowName} numberOfLines={1}>
                    {currentItem.name}
                  </Text>
                </View>
                <FeedbackItemCard item={currentItem} hideRelated />
                <FeedbackComposer
                  targetType={currentItem.targetType}
                  targetId={currentItem.targetId}
                  existing={store.entriesByKey[currentItem.key]}
                  headerLabel={`${baseNoun} FEEDBACK`}
                  headerAccent={COLORS.tealSurface}
                  compact
                />
              </View>

              {/* Sections 2..4: Each Evolution (or Late-Game Passive) with its own Composer */}
              {currentChildren.map((child, idx) => (
                <View
                  key={child.key}
                  style={st.sectionBlock}
                  testID={`feedback-section-${child.targetType}-${child.targetId}`}
                  onLayout={e => {
                    sectionYRef.current[child.key] = e.nativeEvent.layout.y;
                  }}
                >
                  <View style={st.sectionEyebrowRow}>
                    <View style={[st.sectionEyebrowPill, { backgroundColor: '#6D28D9' }]}>
                      <Text style={st.sectionEyebrowText}>
                        {childNoun} {idx + 1} OF {currentChildren.length}
                      </Text>
                    </View>
                    <Text style={st.sectionEyebrowName} numberOfLines={1}>
                      {child.name}
                    </Text>
                  </View>
                  <FeedbackItemCard item={child} />
                  <FeedbackComposer
                    targetType={child.targetType}
                    targetId={child.targetId}
                    existing={store.entriesByKey[child.key]}
                    headerLabel={`${childNoun} ${idx + 1} FEEDBACK · ${child.name}`}
                    headerAccent="#6D28D9"
                    compact
                  />
                </View>
              ))}

              {/* Bottom Weapon/Fighter Page Navigation */}
              {filteredItems.length > 1 ? (
                <View style={st.bottomNavRow}>
                  <TouchableOpacity
                    testID="feedback-deck-bottom-prev"
                    onPress={() => goStep(-1)}
                    style={st.bottomPrevBtn}
                  >
                    <Text style={st.bottomPrevText}>← Prev {pageNoun}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="feedback-deck-bottom-next"
                    onPress={() => goStep(1)}
                    style={st.bottomNextBtn}
                  >
                    <Text style={st.bottomNextText}>
                      Next {pageNoun} ({currentGroupRatedCount}/{currentGroupParts.length} rated) →
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          ) : currentItem ? (
            <>
              <FeedbackItemCard item={currentItem} />
              <FeedbackComposer
                targetType={currentItem.targetType}
                targetId={currentItem.targetId}
                existing={store.entriesByKey[currentItem.key]}
                headerLabel={
                  currentItem.targetType === 'evolution'
                    ? `EVOLUTION FEEDBACK · ${currentItem.name}`
                    : `PASSIVE FEEDBACK · ${currentItem.name}`
                }
                headerAccent="#6D28D9"
                onSaveAndNext={filteredItems.length > 1 ? handleSaveAndNext : undefined}
              />
            </>
          ) : null}

          <Text style={st.tipFooter}>
            Tip: Long-press any base weapon, evolution, fighter, or passive in-game to rate that exact item on the spot.
          </Text>
        </ScrollView>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderColor: COLORS.slateCharcoal,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  topSub: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6E6257',
  },
  fxSwitchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.actionYellow,
  },
  fxSwitchText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  authorPill: {
    maxWidth: 132,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
  },
  authorPillText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
  },
  nameEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  nameInput: {
    width: 106,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
    fontSize: 12,
    color: COLORS.deepOnyx,
  },
  nameSaveBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: COLORS.deepOnyx,
    backgroundColor: COLORS.actionYellow,
  },
  nameSaveText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  progressTrack: {
    height: 4,
    backgroundColor: '#DDD5CB',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    width: '100%',
    backgroundColor: COLORS.logicTeal,
    transformOrigin: 'left',
  },
  tabBar: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 6,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 1.5,
    borderColor: '#DDD5CB',
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D6CEC4',
    backgroundColor: COLORS.canvasWhite,
    gap: 2,
  },
  tabBtnActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: COLORS.deepOnyx,
  },
  tabLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#6E6257',
  },
  tabLabelActive: {
    color: COLORS.deepOnyx,
  },
  tabCount: {
    fontSize: 10,
    fontWeight: '700',
    color: '#8B8177',
  },
  tabCountActive: {
    color: COLORS.slateCharcoal,
  },
  filterScroll: {
    maxHeight: 44,
    backgroundColor: COLORS.paperBeige,
  },
  filterRow: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 6,
    alignItems: 'center',
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    backgroundColor: COLORS.canvasWhite,
  },
  filterPillActive: {
    backgroundColor: COLORS.slateCharcoal,
    borderColor: COLORS.deepOnyx,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
  },
  filterTextActive: {
    color: COLORS.canvasWhite,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: COLORS.slateCharcoal,
    paddingVertical: 0,
  },
  modeToggle: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    overflow: 'hidden',
    backgroundColor: COLORS.canvasWhite,
  },
  modeBtn: {
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  modeBtnActive: {
    backgroundColor: COLORS.slateCharcoal,
  },
  modeText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
  },
  modeTextActive: {
    color: COLORS.canvasWhite,
  },
  deckScroll: {
    flex: 1,
  },
  deckContent: {
    paddingHorizontal: 12,
    paddingBottom: 32,
    gap: 12,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  navBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
  },
  navBtnDisabled: {
    opacity: 0.4,
  },
  navBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
  },
  navCounter: {
    fontSize: 13,
    fontWeight: '800',
    color: '#6E6257',
  },
  groupStrip: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    padding: 9,
    gap: 7,
  },
  groupStripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupStripTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  groupStripHint: {
    fontSize: 11,
    fontWeight: '700',
    color: '#8B8177',
  },
  groupJumpRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  groupJumpPill: {
    flexGrow: 1,
    flexBasis: '22%',
    minWidth: 74,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D6CEC4',
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
  },
  groupJumpText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
  },
  sectionBlock: {
    gap: 8,
    paddingTop: 4,
  },
  sectionEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionEyebrowPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  sectionEyebrowText: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: COLORS.canvasWhite,
  },
  sectionEyebrowName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
    flexShrink: 1,
  },
  bottomNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  bottomPrevBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
  },
  bottomPrevText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
  },
  bottomNextBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: COLORS.deepOnyx,
    backgroundColor: COLORS.actionYellow,
  },
  bottomNextText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 24,
    gap: 7,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: RADIUS.module,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  listRowIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRowTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.deepOnyx,
  },
  listRowSub: {
    fontSize: 12,
    color: '#6E6257',
  },
  listBadgesCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  listSubCount: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#8B8177',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  emptySub: {
    fontSize: 13.5,
    color: '#6E6257',
    textAlign: 'center',
  },
  emptyBtn: {
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: COLORS.deepOnyx,
    backgroundColor: COLORS.actionYellow,
  },
  emptyBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  tipFooter: {
    fontSize: 11.5,
    color: '#7A7066',
    textAlign: 'center',
    paddingTop: 4,
    paddingHorizontal: 8,
  },
});
