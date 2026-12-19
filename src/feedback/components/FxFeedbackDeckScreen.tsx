/**
 * Unified Full-Screen Visual FX & Sound FX Grading Deck with persistent Battle
 * Music transport, 6-song selector, and synced VFX/SFX independent grading.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { band, setMusicEnabled, setSfxOverride, sfx, unlockAudio } from '@/audio';
import { AudioConfigStore } from '@/audio/config';
import { NO_ALERTS, type FightMood } from '@/audio/director';
import { audioFlags } from '@/audio/settings';
import type { SongId } from '@/audio/types';
import Icon, { type IconName } from '@/components/Icon';
import { TactilePressable } from '@/adventure/components/ui';
import { COLORS } from '@/utils/colors';
import { getFxFeedbackCatalog, SONG_CATALOG, SONG_IDS, type FxFeedbackCatalogItem } from '../fxCatalog';
import {
  feedbackItemKey, isSfxFeedbackTargetType,
  type FeedbackFightContext, type FxFeedbackTargetType, type ItemFeedbackEntry,
  type SfxFeedbackTargetType, type StudioFeedbackTargetType,
} from '../protocol';
import { syncMyFeedbackFromServer, useFeedbackStore } from '../store';
import { FeedbackComposer } from './FeedbackComposer';
import { formatSfxModeLabel, FxPreviewStage, type SfxAuditionMode } from './FxPreviewStage';
import {
  buildDeckFilters, DeckListRow, entryMatchesFilter, fbSt, FeedbackDeckShell,
  formatSyncSuffix, PillStrip, SegGroup, StatusPill, verdictPillStyle,
  type FeedbackFilterId, type FeedbackViewMode,
} from './feedbackUi';

type GradingLens = 'visual' | 'sound';
type BaseCategoryTab = 'weapon' | 'board';

const CLASSIC_BATTLE_WORLDS = ['meadow', 'woods', 'canyon', 'peaks', 'summit', 'boss'] as const;
const CATEGORY_TABS: readonly { id: BaseCategoryTab; label: string; fxType: FxFeedbackTargetType; icon: IconName }[] = [
  { id: 'board', label: 'Board FX', fxType: 'board_fx', icon: 'delapouite/sparkles' },
  { id: 'weapon', label: 'Weapons', fxType: 'weapon_fx', icon: 'lorc/bright-explosion' },
];

const BASE_MOOD: Omit<FightMood, 'arrangement' | 'boss' | 'weapons' | 'weaponLevels'> = {
  status: 'playing', paused: false, hearts: 4, maxHearts: 4, timeLeft: 120, timeTotal: 120,
  foeHp: 0.72, wave: 0, waves: 2, combo: 3, hotStreak: false, evolutions: [],
  evolutionEndsMs: Infinity, idleMs: 0, frozen: false, alerts: NO_ALERTS,
  battlePhase: 'battle', passives: [], boonCount: 0,
};
const buildMood = (arrangement: string, weaponId?: string): FightMood => {
  const weapons = weaponId ? [weaponId] : [];
  return { ...BASE_MOOD, arrangement, boss: arrangement === 'boss', weapons, weaponLevels: Object.fromEntries(weapons.map(id => [id, 1])) };
};

const safeAudio = (fn: () => void): void => { try { fn(); } catch { /* test/headless safe */ } };
const initialBaseTab = (t: StudioFeedbackTargetType): BaseCategoryTab => (t === 'board_fx' || t === 'board_sfx' ? 'board' : 'weapon');
const initialLensFor = (t: StudioFeedbackTargetType): GradingLens => (isSfxFeedbackTargetType(t) ? 'sound' : 'visual');

function safeInitialSong(): SongId {
  try {
    const s = AudioConfigStore?.getSnapshot?.()?.draft?.soundtrack?.activeSong;
    if (s && s in SONG_CATALOG) return s;
  } catch { /* fallback */ }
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
  initialType = 'board_fx', initialItemId, onClose, onSwitchToItems, onOpenFinisherLab,
}) => {
  const isWide = useWindowDimensions().width >= 860;
  const store = useFeedbackStore();
  const allItems = useMemo(() => getFxFeedbackCatalog(), []);
  const deckScrollRef = useRef<ScrollView | null>(null);

  const [baseTab, setBaseTab] = useState<BaseCategoryTab>(() => initialBaseTab(initialType));
  const [lens, setLens] = useState<GradingLens>(() => initialLensFor(initialType));
  const [filter, setFilter] = useState<FeedbackFilterId>(initialItemId ? 'all' : 'unreviewed');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<FeedbackViewMode>('deck');
  const [focusedId, setFocusedId] = useState<string | null>(initialItemId ?? null);
  const [pinnedId, setPinnedId] = useState<string | null>(initialItemId ?? null);

  const [activeSong, setActiveSong] = useState<SongId>(safeInitialSong);
  const [arrangement, setArrangement] = useState<(typeof CLASSIC_BATTLE_WORLDS)[number]>('meadow');
  const [musicOn, setMusicOn] = useState(false);
  const [loopSfx, setLoopSfx] = useState(true);
  const [weaponInBand, setWeaponInBand] = useState(true);
  const [sfxMode, setSfxMode] = useState<SfxAuditionMode>('full_proc');

  const prevAudioRef = useRef({ music: audioFlags.music, arrangement: band.current ?? null, song: safeInitialSong(), touched: false });

  useEffect(() => { void syncMyFeedbackFromServer(); }, []);
  useEffect(() => {
    prevAudioRef.current = { music: audioFlags.music, arrangement: band.current ?? null, song: safeInitialSong(), touched: false };
    return () => {
      if (!prevAudioRef.current.touched) return;
      safeAudio(() => {
        band.setSoloWeapon?.(null);
        band.setSong?.(prevAudioRef.current.song, { persist: false });
        band.leaveFight?.();
        if (!prevAudioRef.current.music) { band.stop?.(); setMusicEnabled?.(false); }
        else if (prevAudioRef.current.arrangement) band.play?.(prevAudioRef.current.arrangement);
        else band.stop?.();
        setSfxOverride?.(null);
      });
    };
  }, []);

  useEffect(() => {
    setBaseTab(initialBaseTab(initialType));
    setLens(initialLensFor(initialType));
    setCategoryFilter('All');
    if (initialItemId) { setFilter('all'); setFocusedId(initialItemId); setPinnedId(initialItemId); }
    else { setFocusedId(null); setPinnedId(null); }
  }, [initialType, initialItemId]);

  const activeFxType: FxFeedbackTargetType = baseTab === 'weapon' ? 'weapon_fx' : 'board_fx';
  const activeSfxType: SfxFeedbackTargetType = baseTab === 'weapon' ? 'weapon_sfx' : 'board_sfx';
  const activeTargetType: StudioFeedbackTargetType = lens === 'sound' ? activeSfxType : activeFxType;

  const stats = useMemo(() => {
    const empty = () => ({ total: 0, vfxRated: 0, sfxRated: 0, vfxWork: 0, sfxWork: 0, vfxFixed: 0, sfxFixed: 0 });
    const out = { weapon: empty(), board: empty() };
    for (const item of allItems) {
      const b = item.targetType === 'weapon_fx' ? out.weapon : out.board;
      b.total += 1;
      const tally = (entry: ItemFeedbackEntry | undefined, kind: 'vfx' | 'sfx') => {
        if (!entry) return;
        b[`${kind}Rated`] += 1;
        if (entry.status === 'addressed') b[`${kind}Fixed`] += 1;
        else if (entry.verdict === 'needs_work' || entry.verdict === 'delete') b[`${kind}Work`] += 1;
      };
      tally(store.entriesByKey[item.key], 'vfx');
      tally(store.entriesByKey[feedbackItemKey(item.targetType === 'weapon_fx' ? 'weapon_sfx' : 'board_sfx', item.targetId)], 'sfx');
    }
    return out;
  }, [allItems, store.entriesByKey]);

  const totalVfxRated = stats.weapon.vfxRated + stats.board.vfxRated;
  const totalSfxRated = stats.weapon.sfxRated + stats.board.sfxRated;
  const activeWork = lens === 'sound' ? stats.weapon.sfxWork + stats.board.sfxWork : stats.weapon.vfxWork + stats.board.vfxWork;
  const activeFixed = lens === 'sound' ? stats.weapon.sfxFixed + stats.board.sfxFixed : stats.weapon.vfxFixed + stats.board.vfxFixed;

  const categories = useMemo(() => {
    const seen = new Set<string>(['All']);
    for (const item of allItems) if (item.targetType === activeFxType) seen.add(item.fxSpec.category);
    return [...seen];
  }, [allItems, activeFxType]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter(item => {
      if (item.targetType !== activeFxType) return false;
      if (categoryFilter !== 'All' && item.fxSpec.category !== categoryFilter) return false;
      if (q && !item.searchHaystack.includes(q)) return false;
      if (viewMode === 'deck' && pinnedId !== null && item.targetId === pinnedId) return true;
      return entryMatchesFilter(store.entriesByKey[feedbackItemKey(activeTargetType, item.targetId)], filter);
    });
  }, [allItems, activeFxType, activeTargetType, categoryFilter, filter, pinnedId, search, store.entriesByKey, viewMode]);

  const activeIndex = filteredItems.length === 0 ? -1 : Math.max(0, focusedId ? filteredItems.findIndex(i => i.targetId === focusedId) : 0);
  const currentItem: FxFeedbackCatalogItem | null = activeIndex >= 0 ? (filteredItems[activeIndex] ?? null) : null;
  const bandWeapon = currentItem?.fxSpec.kind === 'weapon' && weaponInBand ? currentItem.fxSpec.weaponId : undefined;

  useEffect(() => { if (musicOn) safeAudio(() => band.setMood?.(buildMood(arrangement, bandWeapon))); }, [musicOn, arrangement, bandWeapon, activeSong]);
  useEffect(() => { if (currentItem?.fxSpec.kind !== 'weapon' && sfxMode !== 'full_proc') setSfxMode('full_proc'); }, [currentItem?.fxSpec.kind, sfxMode]);

  const toggleMusic = useCallback(() => {
    prevAudioRef.current.touched = true;
    if (musicOn) { safeAudio(() => { band.leaveFight?.(); band.stop?.(); }); setMusicOn(false); return; }
    safeAudio(() => {
      setMusicEnabled?.(true); setSfxOverride?.(true); unlockAudio?.();
      band.setSong?.(activeSong, { persist: false });
      const mood = buildMood(arrangement, bandWeapon);
      if (typeof band.enterFight === 'function') band.enterFight(mood);
      else band.play?.(arrangement);
    });
    setMusicOn(true);
  }, [musicOn, activeSong, arrangement, bandWeapon]);

  const selectSong = useCallback((songId: SongId) => {
    prevAudioRef.current.touched = true;
    setActiveSong(songId);
    safeAudio(() => {
      setSfxOverride?.(true); unlockAudio?.(); band.setSong?.(songId, { persist: false });
      if (musicOn) band.setMood?.(buildMood(arrangement, bandWeapon));
    });
  }, [musicOn, arrangement, bandWeapon]);

  const selectWorld = useCallback((w: (typeof CLASSIC_BATTLE_WORLDS)[number]) => {
    prevAudioRef.current.touched = true;
    setArrangement(w);
    if (musicOn) safeAudio(() => { unlockAudio?.(); band.play?.(w); band.setMood?.(buildMood(w, bandWeapon)); });
  }, [musicOn, bandWeapon]);

  const clearSelection = () => { setFocusedId(null); setPinnedId(null); };
  const switchLens = (next: GradingLens) => {
    sfx('click');
    if (currentItem) { setFocusedId(currentItem.targetId); setPinnedId(currentItem.targetId); }
    setLens(next);
  };
  const goStep = (delta: number) => {
    if (filteredItems.length === 0) return;
    sfx('click');
    setFocusedId(filteredItems[(activeIndex + delta + filteredItems.length) % filteredItems.length].targetId);
    setPinnedId(null);
    deckScrollRef.current?.scrollTo({ y: 0, animated: true });
  };
  const handleSaveAndNext = () => {
    if (filteredItems.length <= 1) { clearSelection(); return; }
    let picked: FxFeedbackCatalogItem | undefined;
    for (let o = 1; o < filteredItems.length; o++) {
      const cand = filteredItems[(activeIndex + o) % filteredItems.length];
      if (cand && cand.targetId !== currentItem?.targetId && cand.targetId !== pinnedId) { picked = cand; break; }
    }
    picked ??= filteredItems[activeIndex + 1] ?? filteredItems[0];
    if (picked && picked.targetId !== currentItem?.targetId) {
      setFocusedId(picked.targetId); setPinnedId(picked.targetId);
      deckScrollRef.current?.scrollTo({ y: 0, animated: true });
    } else clearSelection();
  };

  const currentVfx = currentItem ? store.entriesByKey[feedbackItemKey(activeFxType, currentItem.targetId)] : undefined;
  const currentSfx = currentItem ? store.entriesByKey[feedbackItemKey(activeSfxType, currentItem.targetId)] : undefined;
  const activeAudioContext = useMemo<FeedbackFightContext | undefined>(() => {
    if (!currentItem || (lens !== 'sound' && !musicOn)) return undefined;
    return {
      songId: activeSong, songTitle: SONG_CATALOG[activeSong].title, musicPlaying: musicOn,
      ...(activeSong === 'classic' ? { arrangement } : {}),
      sfxMode: formatSfxModeLabel(sfxMode, currentItem),
    };
  }, [currentItem, lens, musicOn, activeSong, arrangement, sfxMode]);

  const pillOpts = { unratedLabel: 'Unrated', deleteLabel: 'Cut / Redo' };

  return (
    <FeedbackDeckShell
      testIdPrefix="fx-feedback" progressTestId="fx-feedback-progress-text"
      title="FX & Audio" titleIcon="lorc/bright-explosion" titleIconColor="#D97706"
      subtitle={`VFX ${totalVfxRated}/${allItems.length} · SFX ${totalSfxRated}/${allItems.length}${formatSyncSuffix(store)}`}
      progressPct={allItems.length > 0 ? (lens === 'sound' ? totalSfxRated : totalVfxRated) / allItems.length : 0}
      progressColor={lens === 'sound' ? COLORS.tealSurface : '#D97706'}
      onClose={onClose}
      switchAction={onSwitchToItems ? { testID: 'fx-feedback-switch-items', icon: 'delapouite/scroll-quill', label: 'Items', onPress: onSwitchToItems } : undefined}
      authorName={store.authorName}
      tabsSlot={
        <View style={fbSt.tabBar}>
          {CATEGORY_TABS.map(tab => {
            const active = baseTab === tab.id;
            const bucket = tab.id === 'weapon' ? stats.weapon : stats.board;
            return (
              <TactilePressable
                key={tab.id} testID={`fx-feedback-tab-${tab.fxType}`} pressScale={0.96} translateY={1} hitSlop={0} accessibilityRole="tab" accessibilityState={{ selected: active }}
                onPress={() => { sfx('click'); setBaseTab(tab.id); setCategoryFilter('All'); clearSelection(); }}
                style={[fbSt.tabBtn, st.fxTabBtn, active && fbSt.tabBtnActive]}
              >
                <Icon name={tab.icon} size={14} color={active ? COLORS.deepOnyx : '#6E6257'} noShadow />
                <Text style={[fbSt.tabLabel, st.shrinkText, active && fbSt.tabLabelActive]} numberOfLines={1}>{tab.label}</Text>
                <Text style={[fbSt.tabCount, active && fbSt.tabCountActive]}>{lens === 'sound' ? bucket.sfxRated : bucket.vfxRated}/{bucket.total}</Text>
              </TactilePressable>
            );
          })}
          <SegGroup
            testID="fx-feedback-lens-toggle" borderColor={COLORS.deepOnyx} activeKey={lens}
            onSelect={k => switchLens(k as GradingLens)}
            options={[
              { key: 'visual', label: 'VFX', testID: 'fx-feedback-lens-visual', activeBg: '#D97706' },
              { key: 'sound', label: 'SFX', testID: 'fx-feedback-lens-sound', activeBg: '#0F766E' },
            ]}
          />
        </View>
      }
      afterTabsSlot={
        <>
          <View style={st.musicDock} testID="fx-feedback-music-bar">
            <TactilePressable testID="fx-feedback-music-toggle" pressScale={0.95} translateY={1} hitSlop={0} accessibilityRole="button" accessibilityState={{ selected: musicOn }} onPress={toggleMusic} style={[st.musicBtn, musicOn && st.musicBtnOn]}>
              <Icon name="delapouite/sound-on" size={13} color={musicOn ? COLORS.canvasWhite : COLORS.deepOnyx} noShadow />
              <Text style={[st.musicBtnText, musicOn && fbSt.whiteText]} numberOfLines={1}>{musicOn ? 'Music ON' : 'Battle Music'}</Text>
            </TactilePressable>
            <PillStrip
              scrollStyle={st.songScroll} rowStyle={st.songRow}
              items={SONG_IDS.map(id => ({ key: id, label: SONG_CATALOG[id].title, testID: `fx-feedback-song-${id}`, active: activeSong === id, dotColor: SONG_CATALOG[id].accentHex, suffix: String(SONG_CATALOG[id].bpm), a11ySelected: true }))}
              onSelect={id => selectSong(id as SongId)}
            />
          </View>
          {activeSong === 'classic' ? (
            <PillStrip
              testID="fx-feedback-classic-worlds" prefixLabel="WORLD:" scrollStyle={st.worldScroll} rowStyle={st.worldRow}
              pillStyle={st.worldPill} activePillStyle={st.worldPillOn} textStyle={st.worldText}
              items={CLASSIC_BATTLE_WORLDS.map(w => ({ key: w, label: w, testID: `fx-feedback-world-${w}`, active: arrangement === w }))}
              onSelect={w => selectWorld(w as (typeof CLASSIC_BATTLE_WORLDS)[number])}
            />
          ) : null}
        </>
      }
      filters={buildDeckFilters({ fixedCount: activeFixed, workCount: activeWork, deleteLabel: 'Cut / Redo' })}
      activeFilter={filter}
      onSelectFilter={id => { setFilter(id); clearSelection(); }}
      afterFiltersSlot={
        categories.length > 2 ? (
          <PillStrip
            scrollStyle={st.catScroll} rowStyle={st.catRow}
            pillStyle={st.catPill} activePillStyle={st.catPillOn} textStyle={st.catText} activeTextStyle={st.catTextOn}
            items={categories.map(c => ({ key: c, label: c, testID: `fx-feedback-category-${c.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, active: categoryFilter === c }))}
            onSelect={cat => { sfx('click'); setCategoryFilter(cat); clearSelection(); }}
          />
        ) : null
      }
      search={search} onChangeSearch={val => { setSearch(val); clearSelection(); }}
      searchPlaceholder={baseTab === 'weapon' ? 'Search weapon, instrument, break style, or particle...' : 'Search cascade, cue, parry, passive, or particle...'}
      viewMode={viewMode} onChangeViewMode={setViewMode}
      isEmpty={filteredItems.length === 0}
      emptyTitle={filter === 'unreviewed' && !search && categoryFilter === 'All' ? `All ${baseTab === 'weapon' ? 'Weapon' : 'Board'} ${lens === 'sound' ? 'Sound FX' : 'Visual FX'} graded!` : 'No matching entries'}
      emptySub={filter === 'unreviewed' && !search ? 'Switch VFX/SFX lens or tap All to revisit your notes.' : 'Try clearing your search or switching filters to All.'}
      showEmptyReset={filter !== 'all' || categoryFilter !== 'All' || Boolean(search)}
      onEmptyReset={() => { setFilter('all'); setCategoryFilter('All'); setSearch(''); clearSelection(); }}
      listSlot={
        <FlatList
          data={filteredItems} keyExtractor={item => item.key} contentContainerStyle={fbSt.listContent} keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const vfx = store.entriesByKey[item.key];
            const sfxEntry = store.entriesByKey[feedbackItemKey(activeSfxType, item.targetId)];
            const vfxPill = verdictPillStyle(vfx, pillOpts);
            const sfxPill = verdictPillStyle(sfxEntry, pillOpts);
            const prof = item.fxSpec.profile;
            const aud = item.fxSpec.audio;
            return (
              <DeckListRow
                testID={`fx-feedback-list-row-${activeTargetType}-${item.targetId}`}
                icon={item.icon} iconBorderColor={prof.primaryColor} title={item.name}
                subtitle={(lens === 'sound' ? sfxEntry : vfx)?.note || (lens === 'sound' ? `${aud.instLabel ?? aud.eventCue ?? item.fxSpec.category}${aud.drum ? ` + ${aud.drum}` : ''} · ${aud.why}` : `${item.fxSpec.category} · ${prof.destruction} · ${prof.particles.primary}`)}
                badges={
                  <>
                    <StatusPill compact label={`VFX: ${vfxPill.label}`} bg={vfxPill.bg} border={vfxPill.border} text={vfxPill.text} />
                    <StatusPill compact label={`SFX: ${sfxPill.label}`} bg={sfxPill.bg} border={sfxPill.border} text={sfxPill.text} />
                  </>
                }
                onPress={() => { sfx('click'); setFocusedId(item.targetId); setPinnedId(item.targetId); setViewMode('deck'); }}
              />
            );
          }}
        />
      }
      deckScrollRef={deckScrollRef} deckContentStyle={[st.fxDeckContent, isWide && st.fxDeckContentWide]}
      itemCount={filteredItems.length} activeIndex={activeIndex} onStep={goStep}
      deckBody={
        currentItem ? (
          <View style={isWide ? st.wideSplit : st.narrowStack}>
            <View style={isWide ? st.wideLeftCol : undefined}>
              <FxPreviewStage
                item={currentItem} activeSong={activeSong} musicPlaying={musicOn}
                weaponInBand={weaponInBand} onToggleWeaponInBand={() => setWeaponInBand(v => !v)}
                loopSfx={loopSfx} onToggleLoopSfx={() => setLoopSfx(v => !v)}
                sfxMode={sfxMode} onSelectSfxMode={setSfxMode} onOpenFinisherLab={onOpenFinisherLab}
              />
            </View>
            <View style={[isWide ? st.wideRightCol : undefined, { gap: 8 }]}>
              <View style={{ gap: 6 }} testID="fx-feedback-dual-switcher">
                <View style={st.dualSyncBar}>
                  <Icon name="lorc/checked-shield" size={12} color="#0F766E" noShadow />
                  <Text style={st.dualSyncLabel} testID="fx-feedback-synced-item-label" numberOfLines={1}>Synced · {currentItem.name}</Text>
                  <StatusPill compact label="VFX & SFX" bg="#CCFBF1" border="#5EEAD4" text="#065F46" />
                </View>
                <View style={fbSt.rowGap8}>
                  {([
                    ['visual', 'Visual FX', currentVfx, st.dualVisualOn, st.dualVisualText],
                    ['sound', 'Sound FX', currentSfx, st.dualSoundOn, st.dualSoundText],
                  ] as const).map(([l, label, entry, onSt, onTxt]) => {
                    const pill = verdictPillStyle(entry, pillOpts);
                    const on = lens === l;
                    return (
                      <TactilePressable key={l} testID={`fx-feedback-grade-${l}`} pressScale={0.97} translateY={1} hitSlop={0} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => switchLens(l)} style={[st.dualBtn, on && onSt]}>
                        <Text style={[st.dualTitle, on && onTxt]} numberOfLines={1}>{label}</Text>
                        <StatusPill compact label={pill.label} bg={pill.bg} border={pill.border} text={pill.text} />
                      </TactilePressable>
                    );
                  })}
                </View>
              </View>
              <FeedbackComposer
                key={`${activeTargetType}:${currentItem.targetId}`}
                targetType={activeTargetType} targetId={currentItem.targetId}
                existing={lens === 'sound' ? currentSfx : currentVfx} fightContext={activeAudioContext}
                headerLabel={`${baseTab === 'weapon' ? 'WEAPON' : 'BOARD'} ${lens === 'sound' ? 'SFX' : 'FX'} · ${currentItem.name}`}
                headerAccent={lens === 'sound' ? (baseTab === 'weapon' ? '#0F766E' : '#2563EB') : (baseTab === 'weapon' ? '#D97706' : '#DB2777')}
                onSaved={() => { setFocusedId(currentItem.targetId); setPinnedId(currentItem.targetId); }}
                onSaveAndNext={filteredItems.length > 1 ? handleSaveAndNext : undefined}
              />
            </View>
          </View>
        ) : null
      }
      tipFooter="Visual FX and Sound FX save independently to the live database (with your active song attached) and are automatically swept into your Change Ledger!"
    />
  );
};

const st = StyleSheet.create({
  fxTabBtn: { flexDirection: 'row', gap: 5, paddingHorizontal: 8, paddingVertical: 7, borderWidth: 2 },
  shrinkText: { flexShrink: 1 },
  musicDock: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#F3EFEA', borderBottomWidth: 1.5, borderColor: '#DDD5CB' },
  musicBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 2, borderColor: COLORS.deepOnyx, backgroundColor: COLORS.canvasWhite, flexShrink: 0 },
  musicBtnOn: { backgroundColor: '#0F766E', borderColor: '#064E3B' },
  musicBtnText: { fontSize: 11.5, fontWeight: '900', color: COLORS.deepOnyx, flexShrink: 1 },
  songScroll: { backgroundColor: 'transparent', maxHeight: 34 },
  songRow: { paddingHorizontal: 0, paddingVertical: 0 },
  worldScroll: { maxHeight: 34, backgroundColor: '#EFE9E1', borderBottomWidth: 1, borderColor: '#DDD5CB' },
  worldRow: { paddingHorizontal: 12, paddingVertical: 4, gap: 5 },
  worldPill: { paddingHorizontal: 8, paddingVertical: 2.5, borderWidth: 1, borderColor: '#C5BCB2' },
  worldPillOn: { backgroundColor: COLORS.tealSurface, borderColor: '#065F46' },
  worldText: { fontSize: 10.5, fontWeight: '800', textTransform: 'capitalize' },
  catScroll: { maxHeight: 30 },
  catRow: { paddingHorizontal: 12, paddingVertical: 0, paddingBottom: 3, gap: 5 },
  catPill: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 8, borderWidth: 1, borderColor: '#D6CEC4', backgroundColor: COLORS.ivoryCard },
  catPillOn: { backgroundColor: '#FEF3C7', borderColor: '#B45309' },
  catText: { fontSize: 10.5, fontWeight: '700', color: '#6E6257' },
  catTextOn: { color: '#92400E', fontWeight: '800' },
  fxDeckContent: { maxWidth: 540, gap: 8 },
  fxDeckContentWide: { maxWidth: 1080 },
  wideSplit: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  wideLeftCol: { width: 455, flexShrink: 0 },
  wideRightCol: { flex: 1, minWidth: 0 },
  narrowStack: { gap: 10 },
  dualSyncBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, borderWidth: 1.5, borderColor: '#99F6E4', backgroundColor: '#F0FDF9' },
  dualSyncLabel: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: '#0F766E' },
  dualBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 11, borderWidth: 2, borderColor: '#CFC6BC', backgroundColor: COLORS.canvasWhite },
  dualVisualOn: { backgroundColor: '#FFFBEB', borderColor: '#D97706' },
  dualSoundOn: { backgroundColor: '#F0FDF9', borderColor: '#0F766E' },
  dualTitle: { fontSize: 13, fontWeight: '900', color: '#6E6257', flexShrink: 1 },
  dualVisualText: { color: '#B45309' },
  dualSoundText: { color: '#0F766E' },
});
