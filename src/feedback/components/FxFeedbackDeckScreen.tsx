/**
 * Unified Full-Screen Visual FX & Sound FX Grading Deck
 * (`weapon_fx` / `board_fx` visuals + `weapon_sfx` / `board_sfx` audio).
 *
 * Features:
 * - Live looping stand-in fight stage playing BOTH the Dopamine Max visual
 *   choreography AND the real procedural weapon/event sound effects (`Full Proc`,
 *   `Sting`, `1-Bar Riff + Drum`, `+ Riff in Live Band`, and all 3 `Evo A/B/C` fanfares).
 * - Persistent Battle Music transport + 6-song selector (`Velvet Guillotine`,
 *   `Cloudline Drift`, `Redline Interceptor`, `Sunset Boulevard`, `Orbital Drift`,
 *   `Classic NShapes`) so Nathan can hear how every sound adapts to each song.
 * - Independent Visual FX vs. Sound FX grading right on the same weapon/FX card,
 *   automatically recording which song & audio layer each note refers to in SocialHub SQLite.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { band, setMusicEnabled, setSfxOverride, sfx, unlockAudio } from '@/audio';
import { AudioConfigStore } from '@/audio/config';
import { NO_ALERTS, type FightMood } from '@/audio/director';
import { audioFlags } from '@/audio/settings';
import type { SongId } from '@/audio/types';
import Icon, { type IconName } from '@/components/Icon';
import { COLORS, RADIUS } from '@/utils/colors';
import {
  getFxFeedbackCatalog,
  SONG_CATALOG,
  SONG_IDS,
  type FxFeedbackCatalogItem,
} from '../fxCatalog';
import {
  feedbackItemKey,
  isSfxFeedbackTargetType,
  type FeedbackFightContext,
  type FeedbackVerdict,
  type FxFeedbackTargetType,
  type ItemFeedbackEntry,
  type SfxFeedbackTargetType,
  type StudioFeedbackTargetType,
} from '../protocol';
import {
  setFeedbackAuthorName,
  syncMyFeedbackFromServer,
  useFeedbackStore,
} from '../store';
import { FeedbackComposer } from './FeedbackComposer';
import {
  formatSfxModeLabel,
  FxPreviewStage,
  type SfxAuditionMode,
} from './FxPreviewStage';

type FilterId = 'unreviewed' | 'needs_work' | 'delete' | 'addressed' | 'love' | 'all';
type ViewMode = 'deck' | 'list';
type GradingLens = 'visual' | 'sound';
type BaseCategoryTab = 'weapon' | 'board';

const CLASSIC_BATTLE_WORLDS = ['meadow', 'woods', 'canyon', 'peaks', 'summit', 'boss'] as const;

interface CategoryTabSpec {
  id: BaseCategoryTab;
  label: string;
  fxType: FxFeedbackTargetType;
  sfxType: SfxFeedbackTargetType;
  icon: IconName;
}

const CATEGORY_TABS: readonly CategoryTabSpec[] = [
  { id: 'weapon', label: 'Weapons', fxType: 'weapon_fx', sfxType: 'weapon_sfx', icon: 'lorc/bright-explosion' },
  { id: 'board', label: 'Board FX', fxType: 'board_fx', sfxType: 'board_sfx', icon: 'delapouite/sparkles' },
];

const FILTERS: readonly { id: FilterId; label: string }[] = [
  { id: 'unreviewed', label: 'Unreviewed' },
  { id: 'all', label: 'All' },
  { id: 'needs_work', label: 'Needs Work' },
  { id: 'delete', label: 'Cut / Redo' },
  { id: 'addressed', label: 'Fixed' },
  { id: 'love', label: 'Loved' },
];

function buildBattlePreviewMood(
  arrangement: string,
  weapons: readonly string[],
): FightMood {
  return {
    arrangement,
    boss: arrangement === 'boss',
    status: 'playing',
    paused: false,
    hearts: 4,
    maxHearts: 4,
    timeLeft: 120,
    timeTotal: 120,
    foeHp: 0.72,
    wave: 0,
    waves: 2,
    combo: 3,
    hotStreak: false,
    evolutions: [],
    evolutionEndsMs: Infinity,
    idleMs: 0,
    frozen: false,
    weapons: [...weapons],
    alerts: NO_ALERTS,
    battlePhase: 'battle',
    weaponLevels: Object.fromEntries(weapons.map(id => [id, 1])),
    passives: [],
    boonCount: 0,
  };
}

function verdictPillStyle(entry: ItemFeedbackEntry | undefined): {
  label: string;
  bg: string;
  border: string;
  text: string;
} {
  if (!entry) {
    return { label: 'Unrated', bg: COLORS.paperBeige, border: '#CFC6BC', text: '#6E6257' };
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

function initialBaseTab(type: StudioFeedbackTargetType): BaseCategoryTab {
  return type === 'board_fx' || type === 'board_sfx' ? 'board' : 'weapon';
}

function initialLensFor(type: StudioFeedbackTargetType): GradingLens {
  return isSfxFeedbackTargetType(type) ? 'sound' : 'visual';
}

function safeInitialSong(): SongId {
  try {
    const snap = AudioConfigStore?.getSnapshot?.();
    const s = snap?.draft?.soundtrack?.activeSong;
    if (s && s in SONG_CATALOG) return s;
  } catch {
    // fallback in isolated Jest environments
  }
  return 'velvet-guillotine';
}

export interface FxFeedbackDeckScreenProps {
  initialType?: StudioFeedbackTargetType;
  initialItemId?: string;
  onClose?: () => void;
  onSwitchToItems?: () => void;
  onOpenFinisherLab?: () => void;
}

export const FxFeedbackDeckScreen: React.FC<FxFeedbackDeckScreenProps> = ({
  initialType = 'weapon_fx',
  initialItemId,
  onClose,
  onSwitchToItems,
  onOpenFinisherLab,
}) => {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const isWide = winW >= 860;
  const store = useFeedbackStore();
  const allItems = useMemo(() => getFxFeedbackCatalog(), []);
  const deckScrollRef = useRef<ScrollView | null>(null);

  const [baseTab, setBaseTab] = useState<BaseCategoryTab>(() => initialBaseTab(initialType));
  const [lens, setLens] = useState<GradingLens>(() => initialLensFor(initialType));
  const [filter, setFilter] = useState<FilterId>(initialItemId ? 'all' : 'unreviewed');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('deck');
  const [focusedId, setFocusedId] = useState<string | null>(initialItemId ?? null);
  const [pinnedId, setPinnedId] = useState<string | null>(initialItemId ?? null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(store.authorName);

  // Live Battle Music & Looping SFX state (persists seamlessly across Prev/Next weapon flips!)
  const [activeSong, setActiveSong] = useState<SongId>(safeInitialSong);
  const [arrangement, setArrangement] = useState<(typeof CLASSIC_BATTLE_WORLDS)[number]>('meadow');
  const [musicOn, setMusicOn] = useState(false);
  const [loopSfx, setLoopSfx] = useState(true);
  const [weaponInBand, setWeaponInBand] = useState(true);
  const [sfxMode, setSfxMode] = useState<SfxAuditionMode>('full_proc');

  const prevAudioRef = useRef<{
    music: boolean;
    arrangement: string | null;
    song: SongId;
    touchedAudio: boolean;
  }>({
    music: audioFlags.music,
    arrangement: band.current ?? null,
    song: safeInitialSong(),
    touchedAudio: false,
  });

  useEffect(() => {
    void syncMyFeedbackFromServer();
  }, []);

  // Cleanly restore caller audio state & active song on unmount (zero leaked battle music!)
  useEffect(() => {
    prevAudioRef.current = {
      music: audioFlags.music,
      arrangement: band.current ?? null,
      song: safeInitialSong(),
      touchedAudio: false,
    };
    return () => {
      if (!prevAudioRef.current.touchedAudio) return;
      try {
        if (typeof band.setSoloWeapon === 'function') band.setSoloWeapon(null);
        if (typeof band.setSong === 'function') {
          band.setSong(prevAudioRef.current.song, { persist: false });
        }
        if (typeof band.leaveFight === 'function') band.leaveFight();
        if (!prevAudioRef.current.music) {
          if (typeof band.stop === 'function') band.stop();
          if (typeof setMusicEnabled === 'function') setMusicEnabled(false);
        } else if (prevAudioRef.current.arrangement && typeof band.play === 'function') {
          band.play(prevAudioRef.current.arrangement);
        } else if (typeof band.stop === 'function') {
          band.stop();
        }
        if (typeof setSfxOverride === 'function') setSfxOverride(null);
      } catch {
        // resilient teardown in headless/Jest envs
      }
    };
  }, []);

  useEffect(() => {
    setBaseTab(initialBaseTab(initialType));
    setLens(initialLensFor(initialType));
    setCategoryFilter('All');
    if (initialItemId) {
      setFilter('all');
      setFocusedId(initialItemId);
      setPinnedId(initialItemId);
    } else {
      setFocusedId(null);
      setPinnedId(null);
    }
  }, [initialType, initialItemId]);

  useEffect(() => {
    setNameDraft(store.authorName);
  }, [store.authorName]);

  const activeFxType: FxFeedbackTargetType = baseTab === 'weapon' ? 'weapon_fx' : 'board_fx';
  const activeSfxType: SfxFeedbackTargetType = baseTab === 'weapon' ? 'weapon_sfx' : 'board_sfx';
  const activeTargetType: StudioFeedbackTargetType = lens === 'sound' ? activeSfxType : activeFxType;

  // Compute independent progress across both Visual FX (103) and Sound FX (103)
  const stats = useMemo(() => {
    const out = {
      weapon: { total: 0, vfxRated: 0, sfxRated: 0, vfxWork: 0, sfxWork: 0, vfxFixed: 0, sfxFixed: 0 },
      board: { total: 0, vfxRated: 0, sfxRated: 0, vfxWork: 0, sfxWork: 0, vfxFixed: 0, sfxFixed: 0 },
    };
    for (const item of allItems) {
      const bucket = item.targetType === 'weapon_fx' ? out.weapon : out.board;
      bucket.total += 1;
      const vfxEntry = store.entriesByKey[item.key];
      const sfxKey = feedbackItemKey(
        item.targetType === 'weapon_fx' ? 'weapon_sfx' : 'board_sfx',
        item.targetId,
      );
      const sfxEntry = store.entriesByKey[sfxKey];
      if (vfxEntry) {
        bucket.vfxRated += 1;
        if (vfxEntry.status === 'addressed') bucket.vfxFixed += 1;
        else if (vfxEntry.verdict === 'needs_work' || vfxEntry.verdict === 'delete') bucket.vfxWork += 1;
      }
      if (sfxEntry) {
        bucket.sfxRated += 1;
        if (sfxEntry.status === 'addressed') bucket.sfxFixed += 1;
        else if (sfxEntry.verdict === 'needs_work' || sfxEntry.verdict === 'delete') bucket.sfxWork += 1;
      }
    }
    return out;
  }, [allItems, store.entriesByKey]);

  const totalCatalogCount = allItems.length;
  const totalVfxRated = stats.weapon.vfxRated + stats.board.vfxRated;
  const totalSfxRated = stats.weapon.sfxRated + stats.board.sfxRated;
  const activeNeedsWorkCount =
    lens === 'sound'
      ? stats.weapon.sfxWork + stats.board.sfxWork
      : stats.weapon.vfxWork + stats.board.vfxWork;
  const activeFixedCount =
    lens === 'sound'
      ? stats.weapon.sfxFixed + stats.board.sfxFixed
      : stats.weapon.vfxFixed + stats.board.vfxFixed;

  // Dynamic category pills for the active tab (Weapon roles vs Board FX families)
  const categories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = ['All'];
    for (const item of allItems) {
      if (item.targetType !== activeFxType) continue;
      if (!seen.has(item.fxSpec.category)) {
        seen.add(item.fxSpec.category);
        out.push(item.fxSpec.category);
      }
    }
    return out;
  }, [allItems, activeFxType]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter(item => {
      if (item.targetType !== activeFxType) return false;
      if (categoryFilter !== 'All' && item.fxSpec.category !== categoryFilter) return false;
      if (q && !item.searchHaystack.includes(q)) return false;
      const entryKey = feedbackItemKey(activeTargetType, item.targetId);
      if (viewMode === 'deck' && pinnedId !== null && item.targetId === pinnedId) {
        return true;
      }
      return entryMatchesFilter(store.entriesByKey[entryKey], filter);
    });
  }, [allItems, activeFxType, activeTargetType, categoryFilter, filter, pinnedId, search, store.entriesByKey, viewMode]);

  const activeIndex = useMemo(() => {
    if (filteredItems.length === 0) return -1;
    if (focusedId) {
      const idx = filteredItems.findIndex(i => i.targetId === focusedId);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [filteredItems, focusedId]);

  const currentItem: FxFeedbackCatalogItem | null =
    activeIndex >= 0 ? filteredItems[activeIndex] ?? null : null;

  // Keep live battle music band mood synced with the currently viewed weapon's riff & selected world
  const currentWeaponIdForBand =
    currentItem?.fxSpec.kind === 'weapon' && weaponInBand ? currentItem.fxSpec.weaponId : undefined;

  useEffect(() => {
    if (!musicOn) return;
    try {
      const weapons = currentWeaponIdForBand ? [currentWeaponIdForBand] : [];
      if (typeof band.setMood === 'function') {
        band.setMood(buildBattlePreviewMood(arrangement, weapons));
      }
    } catch {
      // resilient in test envs
    }
  }, [musicOn, arrangement, currentWeaponIdForBand, activeSong]);

  // Reset per-weapon audition mode back to Full Proc when switching between Weapons and Board FX
  useEffect(() => {
    if (currentItem?.fxSpec.kind !== 'weapon' && sfxMode !== 'full_proc') {
      setSfxMode('full_proc');
    }
  }, [currentItem?.fxSpec.kind, sfxMode]);

  const handleToggleBattleMusic = useCallback(() => {
    prevAudioRef.current.touchedAudio = true;
    if (musicOn) {
      try {
        if (typeof band.leaveFight === 'function') band.leaveFight();
        if (typeof band.stop === 'function') band.stop();
      } catch {
        // ignore
      }
      setMusicOn(false);
      return;
    }

    try {
      if (typeof setMusicEnabled === 'function') setMusicEnabled(true);
      if (typeof setSfxOverride === 'function') setSfxOverride(true);
      if (typeof unlockAudio === 'function') unlockAudio();
      if (typeof band.setSong === 'function') band.setSong(activeSong, { persist: false });
      const weapons = currentWeaponIdForBand ? [currentWeaponIdForBand] : [];
      const mood = buildBattlePreviewMood(arrangement, weapons);
      if (typeof band.enterFight === 'function') {
        band.enterFight(mood);
      } else if (typeof band.play === 'function') {
        band.play(arrangement);
      }
    } catch {
      // ignore
    }
    setMusicOn(true);
  }, [musicOn, activeSong, arrangement, currentWeaponIdForBand]);

  const handleSelectSong = useCallback(
    (songId: SongId) => {
      prevAudioRef.current.touchedAudio = true;
      setActiveSong(songId);
      try {
        if (typeof setSfxOverride === 'function') setSfxOverride(true);
        if (typeof unlockAudio === 'function') unlockAudio();
        if (typeof band.setSong === 'function') {
          band.setSong(songId, { persist: false });
        }
        if (musicOn && typeof band.setMood === 'function') {
          const weapons = currentWeaponIdForBand ? [currentWeaponIdForBand] : [];
          band.setMood(buildBattlePreviewMood(arrangement, weapons));
        }
      } catch {
        // ignore
      }
    },
    [musicOn, arrangement, currentWeaponIdForBand],
  );

  const handleSelectWorld = useCallback(
    (world: (typeof CLASSIC_BATTLE_WORLDS)[number]) => {
      prevAudioRef.current.touchedAudio = true;
      setArrangement(world);
      if (musicOn) {
        try {
          if (typeof unlockAudio === 'function') unlockAudio();
          const weapons = currentWeaponIdForBand ? [currentWeaponIdForBand] : [];
          if (typeof band.play === 'function') band.play(world);
          if (typeof band.setMood === 'function') {
            band.setMood(buildBattlePreviewMood(world, weapons));
          }
        } catch {
          // ignore
        }
      }
    },
    [musicOn, currentWeaponIdForBand],
  );

  const scrollToTop = () => {
    deckScrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleSwitchLens = (nextLens: GradingLens) => {
    sfx('click');
    if (currentItem) {
      setFocusedId(currentItem.targetId);
      setPinnedId(currentItem.targetId);
    }
    setLens(nextLens);
  };

  const goStep = (delta: number) => {
    if (filteredItems.length === 0) return;
    sfx('click');
    const nextIdx = (activeIndex + delta + filteredItems.length) % filteredItems.length;
    setFocusedId(filteredItems[nextIdx].targetId);
    setPinnedId(null);
    scrollToTop();
  };

  const handleSaveAndNext = () => {
    if (filteredItems.length <= 1) {
      setPinnedId(null);
      setFocusedId(null);
      return;
    }
    let nextItem: FxFeedbackCatalogItem | undefined;
    for (let offset = 1; offset < filteredItems.length; offset++) {
      const candidate = filteredItems[(activeIndex + offset) % filteredItems.length];
      if (candidate && candidate.targetId !== currentItem?.targetId && candidate.targetId !== pinnedId) {
        nextItem = candidate;
        break;
      }
    }
    if (!nextItem) {
      const fallback = filteredItems[activeIndex + 1] ?? filteredItems[0];
      if (fallback && fallback.targetId !== currentItem?.targetId) {
        nextItem = fallback;
      }
    }
    if (nextItem) {
      setFocusedId(nextItem.targetId);
      setPinnedId(nextItem.targetId);
      scrollToTop();
    } else {
      setPinnedId(null);
      setFocusedId(null);
    }
  };

  const handleCommitName = () => {
    setFeedbackAuthorName(nameDraft);
    setEditingName(false);
    sfx('confirm');
  };

  const currentVfxEntry = currentItem
    ? store.entriesByKey[feedbackItemKey(activeFxType, currentItem.targetId)]
    : undefined;
  const currentSfxEntry = currentItem
    ? store.entriesByKey[feedbackItemKey(activeSfxType, currentItem.targetId)]
    : undefined;
  const activeEntry = lens === 'sound' ? currentSfxEntry : currentVfxEntry;

  // Automatically record which song + audio mode Nathan is referring to whenever he grades Sound FX (or music is playing!)
  const activeAudioContext = useMemo<FeedbackFightContext | undefined>(() => {
    if (!currentItem) return undefined;
    if (lens !== 'sound' && !musicOn) return undefined;
    const songMeta = SONG_CATALOG[activeSong];
    return {
      songId: activeSong,
      songTitle: songMeta.title,
      musicPlaying: musicOn,
      ...(activeSong === 'classic' ? { arrangement } : {}),
      sfxMode: formatSfxModeLabel(sfxMode, currentItem),
    };
  }, [currentItem, lens, musicOn, activeSong, arrangement, sfxMode]);

  const progressPct =
    totalCatalogCount > 0
      ? (lens === 'sound' ? totalSfxRated : totalVfxRated) / totalCatalogCount
      : 0;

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
            <Text style={st.topTitle} numberOfLines={1}>FX &amp; Audio</Text>
          </View>
          <Text style={st.topSub} testID="fx-feedback-progress-text" numberOfLines={1}>
            VFX {totalVfxRated}/{totalCatalogCount} · SFX {totalSfxRated}/{totalCatalogCount}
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

      {/* Overall Progress Bar (tracks active lens: Visuals or Sound FX) */}
      <View style={st.progressTrack}>
        <View
          style={[
            st.progressFill,
            lens === 'sound' && st.progressFillSound,
            { transform: [{ scaleX: Math.max(0.01, Math.min(1, progressPct)) }] },
          ]}
        />
      </View>

      {/* Primary Category Tabs (Weapons vs Board FX) + Grading Lens Switcher (Visuals vs Sound FX) */}
      <View style={st.tabBar}>
        {CATEGORY_TABS.map(tab => {
          const active = baseTab === tab.id;
          const bucket = tab.id === 'weapon' ? stats.weapon : stats.board;
          const rated = lens === 'sound' ? bucket.sfxRated : bucket.vfxRated;
          return (
            <TouchableOpacity
              key={tab.id}
              testID={`fx-feedback-tab-${tab.fxType}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                sfx('click');
                setBaseTab(tab.id);
                setCategoryFilter('All');
                setFocusedId(null);
                setPinnedId(null);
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
                {rated}/{bucket.total}
              </Text>
            </TouchableOpacity>
          );
        })}

        <View style={st.lensToggle} testID="fx-feedback-lens-toggle">
          <TouchableOpacity
            testID="fx-feedback-lens-visual"
            onPress={() => handleSwitchLens('visual')}
            style={[st.lensBtn, lens === 'visual' && st.lensBtnVisualActive]}
          >
            <Text style={[st.lensText, lens === 'visual' && st.lensTextActive]}>VFX</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="fx-feedback-lens-sound"
            onPress={() => handleSwitchLens('sound')}
            style={[st.lensBtn, lens === 'sound' && st.lensBtnSoundActive]}
          >
            <Text style={[st.lensText, lens === 'sound' && st.lensTextActive]}>SFX</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Persistent Live Battle Music & 6-Song Selector Strip */}
      <View style={st.musicDock} testID="fx-feedback-music-bar">
        <TouchableOpacity
          testID="fx-feedback-music-toggle"
          accessibilityRole="button"
          accessibilityState={{ selected: musicOn }}
          onPress={handleToggleBattleMusic}
          activeOpacity={0.82}
          style={[st.musicToggleBtn, musicOn && st.musicToggleBtnOn]}
        >
          <Icon
            name="delapouite/sound-on"
            size={13}
            color={musicOn ? COLORS.canvasWhite : COLORS.deepOnyx}
            noShadow
          />
          <Text style={[st.musicToggleText, musicOn && st.musicToggleTextOn]} numberOfLines={1}>
            {musicOn ? 'Music ON' : 'Battle Music'}
          </Text>
        </TouchableOpacity>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.songStrip}
        >
          {SONG_IDS.map(songId => {
            const meta = SONG_CATALOG[songId];
            const active = activeSong === songId;
            return (
              <TouchableOpacity
                key={songId}
                testID={`fx-feedback-song-${songId}`}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => handleSelectSong(songId)}
                activeOpacity={0.8}
                style={[st.songChip, active && st.songChipActive]}
              >
                <View style={[st.songDot, { backgroundColor: meta.accentHex }]} />
                <Text style={[st.songTitle, active && st.songTitleActive]} numberOfLines={1}>
                  {meta.title}
                </Text>
                <Text style={[st.songBpm, active && st.songBpmActive]}>{meta.bpm}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Optional Classic World Picker when Classic NShapes soundtrack is selected */}
      {activeSong === 'classic' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={st.worldScroll}
          contentContainerStyle={st.worldRow}
          testID="fx-feedback-classic-worlds"
        >
          <Text style={st.worldLabel}>WORLD:</Text>
          {CLASSIC_BATTLE_WORLDS.map(w => {
            const on = arrangement === w;
            return (
              <TouchableOpacity
                key={w}
                testID={`fx-feedback-world-${w}`}
                onPress={() => handleSelectWorld(w)}
                style={[st.worldPill, on && st.worldPillOn]}
              >
                <Text style={[st.worldText, on && st.worldTextOn]}>{w}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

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
            f.id === 'addressed' && activeFixedCount > 0
              ? `Fixed (${activeFixedCount})`
              : f.id === 'needs_work' && activeNeedsWorkCount > 0
                ? `Needs Work (${activeNeedsWorkCount})`
                : f.label;
          return (
            <TouchableOpacity
              key={f.id}
              testID={`fx-feedback-filter-${f.id}`}
              onPress={() => {
                sfx('click');
                setFilter(f.id);
                setFocusedId(null);
                setPinnedId(null);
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
                  setFocusedId(null);
                  setPinnedId(null);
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
              setFocusedId(null);
              setPinnedId(null);
            }}
            placeholder={
              baseTab === 'weapon'
                ? 'Search weapon, instrument, break style, or particle...'
                : 'Search cascade, cue, parry, passive, or particle...'
            }
            placeholderTextColor="#8B8177"
            style={st.searchInput}
          />
          {search ? (
            <TouchableOpacity
              testID="fx-feedback-search-clear"
              onPress={() => {
                setSearch('');
                setFocusedId(null);
                setPinnedId(null);
              }}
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
              ? `All ${baseTab === 'weapon' ? 'Weapon' : 'Board'} ${lens === 'sound' ? 'Sound FX' : 'Visual FX'} graded!`
              : 'No matching entries'}
          </Text>
          <Text style={st.emptySub}>
            {filter === 'unreviewed' && !search
              ? 'Switch VFX/SFX lens or tap All to revisit your notes.'
              : 'Try clearing your search or switching filters to All.'}
          </Text>
          {filter !== 'all' || categoryFilter !== 'All' || search ? (
            <TouchableOpacity
              testID="fx-feedback-empty-show-all"
              onPress={() => {
                setFilter('all');
                setCategoryFilter('All');
                setSearch('');
                setFocusedId(null);
                setPinnedId(null);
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
            const vfxEntry = store.entriesByKey[item.key];
            const sfxEntry = store.entriesByKey[feedbackItemKey(activeSfxType, item.targetId)];
            const vfxPill = verdictPillStyle(vfxEntry);
            const sfxPill = verdictPillStyle(sfxEntry);
            const activeEntryRow = lens === 'sound' ? sfxEntry : vfxEntry;
            const prof = item.fxSpec.profile;
            const aud = item.fxSpec.audio;
            return (
              <TouchableOpacity
                testID={`fx-feedback-list-row-${activeTargetType}-${item.targetId}`}
                onPress={() => {
                  sfx('click');
                  setFocusedId(item.targetId);
                  setPinnedId(item.targetId);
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
                    {activeEntryRow?.note
                      ? activeEntryRow.note
                      : lens === 'sound'
                        ? `${aud.instLabel ?? aud.eventCue ?? item.fxSpec.category}${aud.drum ? ` + ${aud.drum}` : ''} · ${aud.why}`
                        : `${item.fxSpec.category} · ${prof.destruction} · ${prof.particles.primary}`}
                  </Text>
                </View>
                <View style={st.listBadgesCol}>
                  <View
                    style={[
                      st.statusPill,
                      { backgroundColor: vfxPill.bg, borderColor: vfxPill.border },
                    ]}
                  >
                    <Text style={[st.statusPillText, { color: vfxPill.text }]}>
                      VFX: {vfxPill.label}
                    </Text>
                  </View>
                  <View
                    style={[
                      st.statusPill,
                      { backgroundColor: sfxPill.bg, borderColor: sfxPill.border },
                    ]}
                  >
                    <Text style={[st.statusPillText, { color: sfxPill.text }]}>
                      SFX: {sfxPill.label}
                    </Text>
                  </View>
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
                <FxPreviewStage
                  item={currentItem}
                  activeSong={activeSong}
                  musicPlaying={musicOn}
                  weaponInBand={weaponInBand}
                  onToggleWeaponInBand={() => setWeaponInBand(v => !v)}
                  loopSfx={loopSfx}
                  onToggleLoopSfx={() => setLoopSfx(v => !v)}
                  sfxMode={sfxMode}
                  onSelectSfxMode={setSfxMode}
                  onOpenFinisherLab={onOpenFinisherLab}
                />
              </View>

              <View style={[isWide ? st.wideRightCol : undefined, st.composerCol]}>
                {/* Dual Visual FX vs Sound FX Independent Grading Switcher */}
                <View style={st.dualSwitcherWrap} testID="fx-feedback-dual-switcher">
                  <View style={st.dualSyncBar}>
                    <Icon name="lorc/checked-shield" size={12} color="#0F766E" noShadow />
                    <Text
                      style={st.dualSyncLabel}
                      testID="fx-feedback-synced-item-label"
                      numberOfLines={1}
                    >
                      Synced · {currentItem.name}
                    </Text>
                    <View style={st.dualSyncPill}>
                      <Text style={st.dualSyncPillText}>VFX &amp; SFX</Text>
                    </View>
                  </View>
                  <View style={st.dualSwitcher}>
                    {(() => {
                      const vfxPill = verdictPillStyle(currentVfxEntry);
                      const sfxPill = verdictPillStyle(currentSfxEntry);
                      return (
                        <>
                          <TouchableOpacity
                            testID="fx-feedback-grade-visual"
                            accessibilityRole="tab"
                            accessibilityState={{ selected: lens === 'visual' }}
                            onPress={() => handleSwitchLens('visual')}
                            style={[st.dualBtn, lens === 'visual' && st.dualBtnVisualOn]}
                          >
                            <Text
                              style={[st.dualTitle, lens === 'visual' && st.dualTitleVisualOn]}
                              numberOfLines={1}
                            >
                              Visual FX
                            </Text>
                            <View
                              style={[
                                st.dualBadge,
                                { backgroundColor: vfxPill.bg, borderColor: vfxPill.border },
                              ]}
                            >
                              <Text style={[st.dualBadgeText, { color: vfxPill.text }]}>
                                {vfxPill.label}
                              </Text>
                            </View>
                          </TouchableOpacity>

                          <TouchableOpacity
                            testID="fx-feedback-grade-sound"
                            accessibilityRole="tab"
                            accessibilityState={{ selected: lens === 'sound' }}
                            onPress={() => handleSwitchLens('sound')}
                            style={[st.dualBtn, lens === 'sound' && st.dualBtnSoundOn]}
                          >
                            <Text
                              style={[st.dualTitle, lens === 'sound' && st.dualTitleSoundOn]}
                              numberOfLines={1}
                            >
                              Sound FX
                            </Text>
                            <View
                              style={[
                                st.dualBadge,
                                { backgroundColor: sfxPill.bg, borderColor: sfxPill.border },
                              ]}
                            >
                              <Text style={[st.dualBadgeText, { color: sfxPill.text }]}>
                                {sfxPill.label}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        </>
                      );
                    })()}
                  </View>
                </View>

                <FeedbackComposer
                  key={`${activeTargetType}:${currentItem.targetId}`}
                  targetType={activeTargetType}
                  targetId={currentItem.targetId}
                  existing={activeEntry}
                  fightContext={activeAudioContext}
                  headerLabel={
                    lens === 'sound'
                      ? `${baseTab === 'weapon' ? 'WEAPON SFX' : 'BOARD SFX'} · ${currentItem.name}`
                      : `${baseTab === 'weapon' ? 'WEAPON FX' : 'BOARD FX'} · ${currentItem.name}`
                  }
                  headerAccent={
                    lens === 'sound'
                      ? baseTab === 'weapon'
                        ? '#0F766E'
                        : '#2563EB'
                      : baseTab === 'weapon'
                        ? '#D97706'
                        : '#DB2777'
                  }
                  onSaved={() => {
                    if (currentItem) {
                      setFocusedId(currentItem.targetId);
                      setPinnedId(currentItem.targetId);
                    }
                  }}
                  onSaveAndNext={filteredItems.length > 1 ? handleSaveAndNext : undefined}
                />
              </View>
            </View>
          ) : null}

          <Text style={st.tipFooter}>
            Visual FX and Sound FX save independently to the live database (with your active song attached) and are automatically swept into your Change Ledger!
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
    paddingVertical: 8,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderColor: COLORS.slateCharcoal,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  topTitle: {
    fontSize: 16.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  topSub: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6E6257',
    flexShrink: 1,
  },
  switchDeckPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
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
    maxWidth: 105,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#C5BCB2',
    backgroundColor: COLORS.canvasWhite,
  },
  authorPillText: {
    fontSize: 11,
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
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
    fontSize: 12,
    color: COLORS.slateCharcoal,
  },
  nameSaveBtn: {
    height: 30,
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
    height: 4,
    backgroundColor: '#E5DDD3',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    width: '100%',
    backgroundColor: '#D97706',
    transformOrigin: 'left center',
  },
  progressFillSound: {
    backgroundColor: COLORS.tealSurface,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 1.5,
    borderColor: '#DDD5CB',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 7,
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
    fontSize: 12,
    fontWeight: '800',
    color: '#6E6257',
    flexShrink: 1,
  },
  tabLabelActive: {
    color: COLORS.deepOnyx,
  },
  tabCount: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#8B8177',
    fontVariant: ['tabular-nums'],
  },
  tabCountActive: {
    color: COLORS.deepOnyx,
  },
  lensToggle: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: COLORS.deepOnyx,
    overflow: 'hidden',
    backgroundColor: COLORS.canvasWhite,
  },
  lensBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  lensBtnVisualActive: {
    backgroundColor: '#D97706',
  },
  lensBtnSoundActive: {
    backgroundColor: '#0F766E',
  },
  lensText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: COLORS.slateCharcoal,
  },
  lensTextActive: {
    color: COLORS.canvasWhite,
  },
  musicDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#F3EFEA',
    borderBottomWidth: 1.5,
    borderColor: '#DDD5CB',
  },
  musicToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: COLORS.deepOnyx,
    backgroundColor: COLORS.canvasWhite,
    flexShrink: 0,
  },
  musicToggleBtnOn: {
    backgroundColor: '#0F766E',
    borderColor: '#064E3B',
  },
  musicToggleText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  musicToggleTextOn: {
    color: COLORS.canvasWhite,
  },
  songStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 4,
  },
  songChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    backgroundColor: COLORS.canvasWhite,
  },
  songChipActive: {
    backgroundColor: COLORS.deepOnyx,
    borderColor: COLORS.deepOnyx,
  },
  songDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  songTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
    flexShrink: 1,
  },
  songTitleActive: {
    color: COLORS.canvasWhite,
  },
  songBpm: {
    fontSize: 10,
    fontWeight: '700',
    color: '#8B8177',
    fontVariant: ['tabular-nums'],
  },
  songBpmActive: {
    color: '#FDE68A',
  },
  worldScroll: {
    flexGrow: 0,
    maxHeight: 34,
    backgroundColor: '#EFE9E1',
    borderBottomWidth: 1,
    borderColor: '#DDD5CB',
  },
  worldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  worldLabel: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: '#6E6257',
  },
  worldPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#C5BCB2',
    backgroundColor: COLORS.canvasWhite,
  },
  worldPillOn: {
    backgroundColor: COLORS.tealSurface,
    borderColor: '#065F46',
  },
  worldText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
    textTransform: 'capitalize',
  },
  worldTextOn: {
    color: COLORS.canvasWhite,
  },
  filterScroll: {
    flexGrow: 0,
    maxHeight: 38,
    backgroundColor: COLORS.paperBeige,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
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
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
  },
  filterTextActive: {
    color: COLORS.canvasWhite,
    fontWeight: '800',
  },
  categoryScroll: {
    flexGrow: 0,
    maxHeight: 30,
    backgroundColor: COLORS.paperBeige,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingBottom: 3,
  },
  catPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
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
    fontSize: 10.5,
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
    paddingVertical: 5,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    backgroundColor: COLORS.canvasWhite,
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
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
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  modeBtnActive: {
    backgroundColor: COLORS.slateCharcoal,
  },
  modeText: {
    fontSize: 11.5,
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
    paddingBottom: 24,
    gap: 8,
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
  },
  deckContentWide: {
    maxWidth: 1080,
  },
  wideSplit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  wideLeftCol: {
    width: 455,
    flexShrink: 0,
  },
  wideRightCol: {
    flex: 1,
    minWidth: 0,
  },
  composerCol: {
    gap: 8,
  },
  narrowStack: {
    gap: 10,
  },
  dualSwitcherWrap: {
    gap: 6,
  },
  dualSyncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#99F6E4',
    backgroundColor: '#F0FDF9',
  },
  dualSyncLabel: {
    flex: 1,
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '900',
    color: '#0F766E',
  },
  dualSyncPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: '#CCFBF1',
    borderWidth: 1,
    borderColor: '#5EEAD4',
  },
  dualSyncPillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: '#065F46',
  },
  dualSwitcher: {
    flexDirection: 'row',
    gap: 8,
  },
  dualBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#CFC6BC',
    backgroundColor: COLORS.canvasWhite,
  },
  dualBtnVisualOn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#D97706',
  },
  dualBtnSoundOn: {
    backgroundColor: '#F0FDF9',
    borderColor: '#0F766E',
  },
  dualTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: '#6E6257',
    flexShrink: 1,
  },
  dualTitleVisualOn: {
    color: '#B45309',
  },
  dualTitleSoundOn: {
    color: '#0F766E',
  },
  dualBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  dualBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  navBtn: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.canvasWhite,
  },
  navBtnDisabled: {
    opacity: 0.4,
  },
  navBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
  },
  navCounter: {
    fontSize: 12.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    fontVariant: ['tabular-nums'],
  },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 28,
    gap: 7,
    width: '100%',
    maxWidth: 700,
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
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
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
    fontSize: 11,
    lineHeight: 15.5,
    color: '#7A7066',
    textAlign: 'center',
    paddingHorizontal: 10,
    marginTop: 2,
  },
});
