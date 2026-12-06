/**
 * Full-Screen Visual FX & Animation Grading Deck (`weapon_fx` + `board_fx`).
 *
 * Mirrors the exact database-backed workflow of `FeedbackDeckScreen` (Weapons /
 * Evolutions / Passives / Fighters), tailored specifically for grading every
 * weapon's Dopamine Max animation and every board/event/passive FX independently
 * while watching it play live on a continuous loop.
 *
 * Accessible from:
 * - Standalone bookmarkable route `/fx-feedback` (and `/feedback?type=weapon_fx`)
 * - Settings -> "Visual FX Feedback"
 * - Top-bar switcher pill inside the Item Feedback Deck
 * - `/dev/fx` Effects Studio
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { sfx } from '@/audio';
import { COLORS, RADIUS } from '@/utils/colors';
import {
  getFxFeedbackCatalog,
  type FxFeedbackCatalogItem,
} from '../fxCatalog';
import {
  type FeedbackVerdict,
  type FxFeedbackTargetType,
  type ItemFeedbackEntry,
} from '../protocol';
import {
  setFeedbackAuthorName,
  syncMyFeedbackFromServer,
  useFeedbackStore,
} from '../store';
import { FeedbackComposer } from './FeedbackComposer';
import { FxPreviewStage } from './FxPreviewStage';

type FilterId = 'unreviewed' | 'needs_work' | 'delete' | 'addressed' | 'love' | 'all';
type ViewMode = 'deck' | 'list';

interface FxTabSpec {
  id: FxFeedbackTargetType;
  label: string;
  icon: IconName;
}

const FX_TABS: readonly FxTabSpec[] = [
  { id: 'weapon_fx', label: 'Weapon FX', icon: 'lorc/bright-explosion' },
  { id: 'board_fx', label: 'Board FX', icon: 'delapouite/sparkles' },
];

const FILTERS: readonly { id: FilterId; label: string }[] = [
  { id: 'unreviewed', label: 'Unreviewed' },
  { id: 'all', label: 'All' },
  { id: 'needs_work', label: 'Needs Work' },
  { id: 'delete', label: 'Cut / Redo' },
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
    delete: { label: 'Cut / Redo', bg: '#FEE2E2', border: COLORS.redSurface, text: '#B91C1C' },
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

export interface FxFeedbackDeckScreenProps {
  initialType?: FxFeedbackTargetType;
  initialItemId?: string;
  onClose?: () => void;
  onSwitchToItems?: () => void;
}

export const FxFeedbackDeckScreen: React.FC<FxFeedbackDeckScreenProps> = ({
  initialType = 'weapon_fx',
  initialItemId,
  onClose,
  onSwitchToItems,
}) => {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const isWide = winW >= 860;
  const store = useFeedbackStore();
  const allItems = useMemo(() => getFxFeedbackCatalog(), []);
  const deckScrollRef = useRef<ScrollView | null>(null);

  const [activeTab, setActiveTab] = useState<FxFeedbackTargetType>(initialType);
  const [filter, setFilter] = useState<FilterId>(initialItemId ? 'all' : 'unreviewed');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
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
    setCategoryFilter('All');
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

  const tabCounts = useMemo(() => {
    const totals: Record<FxFeedbackTargetType, { total: number; reviewed: number; needsWork: number }> = {
      weapon_fx: { total: 0, reviewed: 0, needsWork: 0 },
      board_fx: { total: 0, reviewed: 0, needsWork: 0 },
    };
    for (const item of allItems) {
      const bucket = totals[item.targetType];
      bucket.total += 1;
      const entry = store.entriesByKey[item.key];
      if (entry) {
        bucket.reviewed += 1;
        if ((entry.verdict === 'needs_work' || entry.verdict === 'delete') && entry.status !== 'addressed') {
          bucket.needsWork += 1;
        }
      }
    }
    return totals;
  }, [allItems, store.entriesByKey]);

  const totalCatalogCount = allItems.length;
  const totalReviewedCount = tabCounts.weapon_fx.reviewed + tabCounts.board_fx.reviewed;
  const totalNeedsWorkCount = tabCounts.weapon_fx.needsWork + tabCounts.board_fx.needsWork;
  const addressedCount = useMemo(
    () =>
      allItems.reduce(
        (sum, item) => sum + (store.entriesByKey[item.key]?.status === 'addressed' ? 1 : 0),
        0,
      ),
    [allItems, store.entriesByKey],
  );

  // Dynamic category pills for the active tab (Weapon roles for weapon_fx; FX families for board_fx)
  const categories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = ['All'];
    for (const item of allItems) {
      if (item.targetType !== activeTab) continue;
      if (!seen.has(item.fxSpec.category)) {
        seen.add(item.fxSpec.category);
        out.push(item.fxSpec.category);
      }
    }
    return out;
  }, [allItems, activeTab]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter(item => {
      if (item.targetType !== activeTab) return false;
      if (categoryFilter !== 'All' && item.fxSpec.category !== categoryFilter) return false;
      if (q && !item.searchHaystack.includes(q)) return false;
      return entryMatchesFilter(store.entriesByKey[item.key], filter);
    });
  }, [allItems, activeTab, categoryFilter, filter, search, store.entriesByKey]);

  const activeIndex = useMemo(() => {
    if (filteredItems.length === 0) return -1;
    if (focusedKey) {
      const idx = filteredItems.findIndex(i => i.key === focusedKey);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [filteredItems, focusedKey]);

  const currentItem: FxFeedbackCatalogItem | null =
    activeIndex >= 0 ? filteredItems[activeIndex] ?? null : null;

  const scrollToTop = () => {
    deckScrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const goStep = (delta: number) => {
    if (filteredItems.length === 0) return;
    sfx('click');
    const nextIdx = (activeIndex + delta + filteredItems.length) % filteredItems.length;
    setFocusedKey(filteredItems[nextIdx].key);
    scrollToTop();
  };

  const handleSaveAndNext = () => {
    if (filteredItems.length <= 1) return;
    const nextItem = filteredItems[activeIndex + 1] ?? filteredItems[0];
    if (nextItem && nextItem.key !== currentItem?.key) {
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

  return (
    <View
      style={[
        st.root,
        {
          paddingTop: Math.max(10, insets.top),
          paddingBottom: Math.max(10, insets.bottom),
        },
      ]}
      testID="fx-feedback-deck-screen"
    >
      {/* Top Bar */}
      <View style={st.topBar}>
        {onClose ? (
          <TouchableOpacity
            testID="fx-feedback-deck-close"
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
            <Icon name="lorc/bright-explosion" size={17} color="#D97706" noShadow />
            <Text style={st.topTitle} numberOfLines={1}>FX Deck</Text>
          </View>
          <Text style={st.topSub} testID="fx-feedback-progress-text" numberOfLines={1}>
            {totalReviewedCount}/{totalCatalogCount} graded
            {totalNeedsWorkCount > 0 ? ` · ${totalNeedsWorkCount} work` : ''}
            {store.pendingCount > 0
              ? ` · ${store.pendingCount} queued`
              : store.syncing
                ? ' · Syncing...'
                : ' · Synced'}
          </Text>
        </View>

        {onSwitchToItems ? (
          <TouchableOpacity
            testID="fx-feedback-switch-items"
            accessibilityRole="button"
            onPress={() => {
              sfx('click');
              onSwitchToItems();
            }}
            style={st.switchDeckPill}
          >
            <Icon name="delapouite/scroll-quill" size={13} color={COLORS.deepOnyx} noShadow />
            <Text style={st.switchDeckText} numberOfLines={1}>Items</Text>
          </TouchableOpacity>
        ) : null}

        {/* Editable Reviewer Name Pill */}
        {editingName ? (
          <View style={st.nameEditRow}>
            <TextInput
              testID="fx-feedback-author-input"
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
              testID="fx-feedback-author-save"
              onPress={handleCommitName}
              style={st.nameSaveBtn}
            >
              <Text style={st.nameSaveText}>OK</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            testID="fx-feedback-author-pill"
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

      {/* 2 Primary FX Tabs (Weapon FX vs Board & Event FX) */}
      <View style={st.tabBar}>
        {FX_TABS.map(tab => {
          const active = activeTab === tab.id;
          const counts = tabCounts[tab.id];
          return (
            <TouchableOpacity
              key={tab.id}
              testID={`fx-feedback-tab-${tab.id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                sfx('click');
                setActiveTab(tab.id);
                setCategoryFilter('All');
                setFocusedKey(null);
              }}
              activeOpacity={0.85}
              style={[st.tabBtn, active && st.tabBtnActive]}
            >
              <Icon
                name={tab.icon}
                size={15}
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

      {/* Status Filter Strip */}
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
              : f.id === 'needs_work' && totalNeedsWorkCount > 0
                ? `Needs Work (${totalNeedsWorkCount})`
                : f.label;
          return (
            <TouchableOpacity
              key={f.id}
              testID={`fx-feedback-filter-${f.id}`}
              onPress={() => {
                sfx('click');
                setFilter(f.id);
                setFocusedKey(null);
              }}
              activeOpacity={0.8}
              style={[st.filterPill, active && st.filterPillActive]}
            >
              <Text style={[st.filterText, active && st.filterTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Category Sub-Filter Strip */}
      {categories.length > 2 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={st.categoryScroll}
          contentContainerStyle={st.categoryRow}
        >
          {categories.map(cat => {
            const active = categoryFilter === cat;
            return (
              <TouchableOpacity
                key={cat}
                testID={`fx-feedback-category-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                onPress={() => {
                  sfx('click');
                  setCategoryFilter(cat);
                  setFocusedKey(null);
                }}
                activeOpacity={0.8}
                style={[st.catPill, active && st.catPillActive]}
              >
                <Text style={[st.catText, active && st.catTextActive]}>{cat}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Search + Deck/List Mode Switcher */}
      <View style={st.toolbarRow}>
        <View style={st.searchWrap}>
          <Icon name="lorc/magnifying-glass" size={14} color="#6E6257" noShadow />
          <TextInput
            testID="fx-feedback-search-input"
            value={search}
            onChangeText={val => {
              setSearch(val);
              setFocusedKey(null);
            }}
            placeholder={
              activeTab === 'weapon_fx'
                ? 'Search weapon, break style, particle, or signature...'
                : 'Search cascade, parry, foe move, passive, or particle...'
            }
            placeholderTextColor="#8B8177"
            style={st.searchInput}
          />
          {search ? (
            <TouchableOpacity
              testID="fx-feedback-search-clear"
              onPress={() => setSearch('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Icon name="lorc/cross-mark" size={12} color="#6E6257" noShadow />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={st.modeToggle}>
          <TouchableOpacity
            testID="fx-feedback-mode-deck"
            onPress={() => {
              sfx('click');
              setViewMode('deck');
            }}
            style={[st.modeBtn, viewMode === 'deck' && st.modeBtnActive]}
          >
            <Text style={[st.modeText, viewMode === 'deck' && st.modeTextActive]}>Deck</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="fx-feedback-mode-list"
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

      {/* Main Content */}
      {filteredItems.length === 0 ? (
        <View style={st.emptyState} testID="fx-feedback-empty-state">
          <Icon name="lorc/checked-shield" size={32} color={COLORS.tealSurface} noShadow />
          <Text style={st.emptyTitle}>
            {filter === 'unreviewed' && !search && categoryFilter === 'All'
              ? `All ${activeTab === 'weapon_fx' ? 'Weapon FX' : 'Board & Event FX'} graded!`
              : 'No matching visualizations'}
          </Text>
          <Text style={st.emptySub}>
            {filter === 'unreviewed' && !search
              ? 'Switch tabs above or tap All to revisit your animation notes.'
              : 'Try clearing your search or switching filters to All.'}
          </Text>
          {filter !== 'all' || categoryFilter !== 'All' || search ? (
            <TouchableOpacity
              testID="fx-feedback-empty-show-all"
              onPress={() => {
                setFilter('all');
                setCategoryFilter('All');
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
            const prof = item.fxSpec.profile;
            return (
              <TouchableOpacity
                testID={`fx-feedback-list-row-${item.targetType}-${item.targetId}`}
                onPress={() => {
                  sfx('click');
                  setFocusedKey(item.key);
                  setViewMode('deck');
                }}
                activeOpacity={0.82}
                style={st.listRow}
              >
                <View style={[st.listRowIcon, { borderColor: prof.primaryColor }]}>
                  <Icon name={item.icon} size={20} color={COLORS.slateCharcoal} noShadow />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={st.listRowTitle} numberOfLines={1}>{item.name}</Text>
                  <Text style={st.listRowSub} numberOfLines={1}>
                    {entry?.note
                      ? entry.note
                      : `${item.fxSpec.category} · ${prof.destruction} · ${prof.particles.primary}`}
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
                      {pill.label}
                    </Text>
                  </View>
                  {entry?.history && entry.history.length > 0 ? (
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
          contentContainerStyle={[st.deckContent, isWide && st.deckContentWide]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Prev / Counter / Next Bar */}
          <View style={st.navRow}>
            <TouchableOpacity
              testID="fx-feedback-deck-prev"
              onPress={() => goStep(-1)}
              disabled={filteredItems.length <= 1}
              style={[st.navBtn, filteredItems.length <= 1 && st.navBtnDisabled]}
            >
              <Text style={st.navBtnText}>← Prev</Text>
            </TouchableOpacity>
            <Text style={st.navCounter} testID="fx-feedback-deck-counter">
              {activeIndex + 1} of {filteredItems.length}
            </Text>
            <TouchableOpacity
              testID="fx-feedback-deck-next"
              onPress={() => goStep(1)}
              disabled={filteredItems.length <= 1}
              style={[st.navBtn, filteredItems.length <= 1 && st.navBtnDisabled]}
            >
              <Text style={st.navBtnText}>Next →</Text>
            </TouchableOpacity>
          </View>

          {currentItem ? (
            <View style={isWide ? st.wideSplit : st.narrowStack}>
              <View style={isWide ? st.wideLeftCol : undefined}>
                <FxPreviewStage item={currentItem} />
              </View>
              <View style={isWide ? st.wideRightCol : undefined}>
                <FeedbackComposer
                  targetType={currentItem.targetType}
                  targetId={currentItem.targetId}
                  existing={store.entriesByKey[currentItem.key]}
                  headerLabel={
                    currentItem.targetType === 'weapon_fx'
                      ? `WEAPON FX · ${currentItem.name}`
                      : `BOARD FX · ${currentItem.name}`
                  }
                  headerAccent={currentItem.targetType === 'weapon_fx' ? '#D97706' : '#DB2777'}
                  onSaveAndNext={filteredItems.length > 1 ? handleSaveAndNext : undefined}
                />
              </View>
            </View>
          ) : null}

          <Text style={st.tipFooter}>
            Every note syncs to the live database and is automatically swept by the NShapes Feedback agent — watch updated rounds appear right in the Change Ledger!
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
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderColor: COLORS.slateCharcoal,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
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
    fontSize: 17,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  topSub: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6E6257',
    flexShrink: 1,
  },
  switchDeckPill: {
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
  switchDeckText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  authorPill: {
    maxWidth: 110,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#C5BCB2',
    backgroundColor: COLORS.canvasWhite,
  },
  authorPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
    flexShrink: 1,
  },
  nameEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  nameInput: {
    width: 96,
    height: 32,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
    fontSize: 12,
    color: COLORS.slateCharcoal,
  },
  nameSaveBtn: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: COLORS.tealSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameSaveText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  progressTrack: {
    height: 5,
    backgroundColor: '#E5DDD3',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    width: '100%',
    backgroundColor: '#D97706',
    transformOrigin: 'left center',
  },
  tabBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 1.5,
    borderColor: '#DDD5CB',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#D6CEC4',
    backgroundColor: COLORS.canvasWhite,
  },
  tabBtnActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: COLORS.deepOnyx,
  },
  tabLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#6E6257',
    flexShrink: 1,
  },
  tabLabelActive: {
    color: COLORS.deepOnyx,
  },
  tabCount: {
    fontSize: 11,
    fontWeight: '800',
    color: '#8B8177',
    fontVariant: ['tabular-nums'],
  },
  tabCountActive: {
    color: COLORS.deepOnyx,
  },
  filterScroll: {
    flexGrow: 0,
    maxHeight: 42,
    backgroundColor: COLORS.paperBeige,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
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
    backgroundColor: COLORS.deepOnyx,
    borderColor: COLORS.deepOnyx,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
  },
  filterTextActive: {
    color: COLORS.canvasWhite,
    fontWeight: '800',
  },
  categoryScroll: {
    flexGrow: 0,
    maxHeight: 34,
    backgroundColor: COLORS.paperBeige,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingBottom: 4,
  },
  catPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6CEC4',
    backgroundColor: COLORS.ivoryCard,
  },
  catPillActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#B45309',
  },
  catText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6E6257',
  },
  catTextActive: {
    color: '#92400E',
    fontWeight: '800',
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    backgroundColor: COLORS.canvasWhite,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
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
    paddingVertical: 7,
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
    paddingBottom: 28,
    gap: 10,
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
  },
  deckContentWide: {
    maxWidth: 1040,
  },
  wideSplit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  wideLeftCol: {
    width: 440,
    flexShrink: 0,
  },
  wideRightCol: {
    flex: 1,
    minWidth: 0,
  },
  narrowStack: {
    gap: 10,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  navBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 2,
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
    fontWeight: '900',
    color: COLORS.deepOnyx,
    fontVariant: ['tabular-nums'],
  },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 28,
    gap: 7,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: RADIUS.module,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    backgroundColor: COLORS.canvasWhite,
  },
  listRowIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 2,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRowTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  listRowSub: {
    fontSize: 12,
    color: '#6E6257',
    flexShrink: 1,
  },
  listBadgesCol: {
    alignItems: 'flex-end',
    gap: 3,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  listSubCount: {
    fontSize: 10,
    fontWeight: '700',
    color: '#8B8177',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13,
    color: '#6E6257',
    textAlign: 'center',
    maxWidth: 300,
  },
  emptyBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.button,
    backgroundColor: COLORS.deepOnyx,
  },
  emptyBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  tipFooter: {
    fontSize: 11.5,
    lineHeight: 16,
    color: '#7A7066',
    textAlign: 'center',
    paddingHorizontal: 10,
    marginTop: 4,
  },
});
