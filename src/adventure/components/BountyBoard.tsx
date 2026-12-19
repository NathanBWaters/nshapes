/**
 * Cross-Run Weapon-Linked 200-Bounty Board (Camp -> Bounties).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { PaperRibbon, PaperSurface, StitchedButton, WashiTape, WeaponArtIcon } from '@/components/papercraft';
import { NB3_HUB_ASSETS } from '@/components/papercraft/nb3HubAssets';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, STAGGER, reducedStaggerDelay } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import type { AdventureSave, BountyDef } from '../types';
import { getArmoryWeapon } from '../data/armory';
import { BOUNTIES, getBounty, getWeaponBounties, isBountyWeaponOwned } from '../data/bounties';
import { getWeaponEvolution } from '../data/evolutions';
import { charmSlots, equippedCharms, weaponBuilds } from '../progress';
import { RotatingCaret } from './armoryHudShared';
import BountyCard from './BountyCard';
import { HubPlate, insetStitchStyle } from './storybookChrome';
import { AnimatedDisclosure, CoinPill, INK, PopIn, TONE, TactilePressable } from './ui';

export type BountyTab = 'open' | 'equipped' | 'weapons' | 'evos' | 'by_weapon' | 'done';

const TABS: readonly { id: BountyTab; label: string }[] = [
  { id: 'open', label: 'Open' }, { id: 'equipped', label: 'Equipped' }, { id: 'weapons', label: 'Weapons' },
  { id: 'evos', label: 'Evolutions' }, { id: 'by_weapon', label: 'By Weapon' }, { id: 'done', label: 'Done' },
];

export interface BountyBoardProps {
  save: AdventureSave;
  onClose: () => void;
  backLabel?: string;
  embedded?: boolean;
  highlightBountyId?: string | null;
  onEquipWeapon?: (weaponId: string) => void;
  onSwapWeapon?: (replaceId: string, withId: string) => void;
  onJumpToArmory?: (weaponId?: string) => void;
}

const matchesQuery = (b: BountyDef, q: string, revealed: boolean): boolean => {
  if (!q) return true;
  const rewEvo = revealed && b.rewardEvolutionId ? getWeaponEvolution(b.rewardEvolutionId) : undefined;
  return [
    b.name, b.description,
    b.requiresWeapon ? getArmoryWeapon(b.requiresWeapon)?.name ?? '' : '',
    revealed && b.rewardWeaponId ? getArmoryWeapon(b.rewardWeaponId)?.name ?? '' : '',
    rewEvo?.name ?? '', rewEvo ? getArmoryWeapon(rewEvo.weaponId)?.name ?? '' : '',
  ].join(' ').toLowerCase().includes(q);
};

const BountyBoard: React.FC<BountyBoardProps> = ({
  save, onClose, backLabel = 'Back to map', embedded = false, highlightBountyId = null, onEquipWeapon, onSwapWeapon, onJumpToArmory,
}) => {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const [tab, setTab] = useState<BountyTab>('open');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [expandedWeapons, setExpandedWeapons] = useState<Record<string, boolean>>({});
  const [swappingKey, setSwappingKey] = useState<string | null>(null);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(highlightBountyId);
  const listRef = useRef<FlatList<BountyDef>>(null);
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const dismissTransient = spotlight?.dismissTransient;
  const spotlightActive = Boolean(spotlight?.isActive);
  const bountyTourSeen = Boolean(spotlight?.persisted.seenIds.includes('adv_bounty_board'));
  const showBountyHelp = Boolean(spotlight && !spotlight.persisted.disabledAll);

  useEffect(() => {
    if (!triggerTour || spotlightActive || bountyTourSeen || spotlight?.persisted.disabledAll) return;
    const t = setTimeout(() => triggerTour('adv_bounty_board', { speaker: save.selectedFighter }), 360);
    return () => clearTimeout(t);
  }, [triggerTour, spotlightActive, bountyTourSeen, spotlight?.persisted.disabledAll, save.selectedFighter]);
  useEffect(() => () => { dismissTransient?.('adv_bounty_board'); }, [dismissTransient]);

  const doneSet = useMemo(() => new Set(save.completedBounties), [save.completedBounties]);
  const belt = useMemo(() => equippedCharms(save), [save]);
  const beltSet = useMemo(() => new Set(belt), [belt]);
  const beltFull = belt.length >= charmSlots(save);
  const builds = useMemo(() => weaponBuilds(save), [save]);
  const cleanQuery = query.trim().toLowerCase();

  useEffect(() => {
    if (!highlightBountyId) return;
    const target = getBounty(highlightBountyId);
    setFocusedId(highlightBountyId); setQuery('');
    if (!target) return;
    if (doneSet.has(target.id)) setTab('done');
    else { setTab('open'); if (!isBountyWeaponOwned(save, target)) setHiddenOpen(true); }
  }, [highlightBountyId, doneSet, save]);

  const ownedOpenBounties = useMemo(() => BOUNTIES.filter(b => !doneSet.has(b.id) && isBountyWeaponOwned(save, b)), [doneSet, save]);
  const hiddenByLockedWeapon = useMemo(() => {
    const groups = new Map<string, BountyDef[]>();
    for (const b of BOUNTIES) {
      if (doneSet.has(b.id) || isBountyWeaponOwned(save, b) || !b.requiresWeapon) continue;
      const arr = groups.get(b.requiresWeapon);
      if (arr) arr.push(b); else groups.set(b.requiresWeapon, [b]);
    }
    return [...groups.entries()].map(([weaponId, list]) => ({ weaponId, list }));
  }, [doneSet, save]);
  const hiddenCount = useMemo(() => hiddenByLockedWeapon.reduce((sum, g) => sum + g.list.length, 0), [hiddenByLockedWeapon]);
  const focusedBounty = useMemo(() => (focusedId && !cleanQuery ? getBounty(focusedId) : undefined), [focusedId, cleanQuery]);

  const heroBounties = useMemo(() => {
    if (tab !== 'open' || cleanQuery || focusedBounty) return [];
    const picks: BountyDef[] = [];
    const seen = new Set<string>();
    for (let idx = save.armory.length - 1; idx >= 0 && picks.length < 2; idx--) {
      const fresh = getWeaponBounties(save.armory[idx]).find(b => !doneSet.has(b.id) && b.tier === 1 && b.progress(save) === 0);
      if (fresh && !seen.has(fresh.id)) { seen.add(fresh.id); picks.push(fresh); }
    }
    for (const b of ownedOpenBounties.filter(x => !seen.has(x.id) && x.progress(save) / x.target >= 0.6).sort((a, b2) => b2.progress(save) / b2.target - a.progress(save) / a.target)) {
      if (picks.length >= 3) break;
      seen.add(b.id); picks.push(b);
    }
    if (picks.length === 0 && ownedOpenBounties.length > 0) picks.push(ownedOpenBounties[0]);
    return picks;
  }, [tab, cleanQuery, focusedBounty, save, doneSet, ownedOpenBounties]);

  const listItems = useMemo(() => {
    if (tab === 'by_weapon') return [];
    const pool = tab === 'done' ? BOUNTIES.filter(b => doneSet.has(b.id))
      : tab === 'equipped' ? ownedOpenBounties.filter(b => Boolean(b.requiresWeapon && beltSet.has(b.requiresWeapon)))
        : tab === 'weapons' ? ownedOpenBounties.filter(b => Boolean(b.rewardWeaponId))
          : tab === 'evos' ? ownedOpenBounties.filter(b => Boolean(b.rewardEvolutionId))
            : ownedOpenBounties;
    const filtered = cleanQuery ? pool.filter(b => matchesQuery(b, cleanQuery, doneSet.has(b.id)))
      : focusedBounty ? pool.filter(b => b.id !== focusedBounty.id) : pool;
    return [...filtered].sort((a, b) => {
      if (focusedId) { if (a.id === focusedId) return -1; if (b.id === focusedId) return 1; }
      if (tab === 'done') return a.name.localeCompare(b.name);
      return (Math.min(1, b.progress(save) / b.target) - Math.min(1, a.progress(save) / a.target))
        || ((b.requiresWeapon && beltSet.has(b.requiresWeapon) ? 1 : 0) - (a.requiresWeapon && beltSet.has(a.requiresWeapon) ? 1 : 0))
        || (a.tier - b.tier) || a.name.localeCompare(b.name);
    });
  }, [tab, doneSet, ownedOpenBounties, beltSet, cleanQuery, focusedId, focusedBounty, save]);

  useEffect(() => {
    if (!focusedId || tab === 'by_weapon') return;
    const idx = listItems.findIndex(b => b.id === focusedId);
    if (idx < 0) return;
    const timer = setTimeout(() => listRef.current?.scrollToIndex({ index: idx, animated: !reduced, viewPosition: 0.2 }), STAGGER.item);
    return () => clearTimeout(timer);
  }, [focusedId, listItems, tab, reduced]);

  const weaponGroups = useMemo(() => {
    if (tab !== 'by_weapon') return [];
    return save.armory
      .map(weaponId => ({ weaponId, weapon: getArmoryWeapon(weaponId, builds), bounties: getWeaponBounties(weaponId) }))
      .filter(g => g.weapon && g.bounties.length > 0 && (!cleanQuery || g.weapon.name.toLowerCase().includes(cleanQuery) || g.bounties.some(b => matchesQuery(b, cleanQuery, doneSet.has(b.id)))))
      .sort((a, b) => ((beltSet.has(b.weaponId) ? 1 : 0) - (beltSet.has(a.weaponId) ? 1 : 0))
        || (b.bounties.filter(x => !doneSet.has(x.id)).length - a.bounties.filter(x => !doneSet.has(x.id)).length)
        || a.weapon!.name.localeCompare(b.weapon!.name));
  }, [tab, save.armory, builds, cleanQuery, beltSet, doneSet]);

  const handleEquipTap = useCallback((cardKey: string, weaponId: string) => {
    if (!onEquipWeapon && !onSwapWeapon) { onJumpToArmory?.(weaponId); return; }
    if (!beltFull && onEquipWeapon) { sfx('confirm'); onEquipWeapon(weaponId); setSwappingKey(null); }
    else if (onSwapWeapon) { sfx('click'); setSwappingKey(cur => (cur === cardKey ? null : cardKey)); }
    else onJumpToArmory?.(weaponId);
  }, [beltFull, onEquipWeapon, onSwapWeapon, onJumpToArmory]);

  const tabCounts = useMemo(() => ({
    open: ownedOpenBounties.length,
    equipped: ownedOpenBounties.filter(b => Boolean(b.requiresWeapon && beltSet.has(b.requiresWeapon))).length,
    weapons: ownedOpenBounties.filter(b => Boolean(b.rewardWeaponId)).length,
    evos: ownedOpenBounties.filter(b => Boolean(b.rewardEvolutionId)).length,
    by_weapon: save.armory.length,
    done: save.completedBounties.length,
  }), [ownedOpenBounties, beltSet, save.armory.length, save.completedBounties.length]);

  const renderBountyCard = useCallback((b: BountyDef, index: number, cardKey: string, isHero = false) => {
    const canEquipCta = Boolean(b.requiresWeapon && (onEquipWeapon || onSwapWeapon || onJumpToArmory));
    const shouldEnter = !isHero && index < 8;
    const enterDelay = shouldEnter ? reducedStaggerDelay(index, 8, STAGGER.card, reduced) : 0;
    const card = (
      <BountyCard
        bounty={b} save={save} builds={builds} isHero={isHero} isFocused={focusedId === b.id}
        isSwapping={swappingKey === cardKey} onSwapWeapon={onSwapWeapon} onCloseSwap={() => setSwappingKey(null)}
        barDelayMs={enterDelay} animateBar={isHero || shouldEnter}
        onEquipPress={canEquipCta && b.requiresWeapon ? () => handleEquipTap(cardKey, b.requiresWeapon!) : undefined}
      />
    );
    return shouldEnter ? <PopIn delay={enterDelay}>{card}</PopIn> : card;
  }, [save, builds, focusedId, swappingKey, reduced, onEquipWeapon, onSwapWeapon, onJumpToArmory, handleEquipTap]);

  const listHeader = useMemo(() => {
    if (focusedBounty) {
      return (
        <View style={st.heroRail} testID="bounty-focused-rail">
          <View style={st.focusedRailHead}>
            <PaperRibbon tone="gold" size="sm" notches="right" stitched icon="lorc/trophy" label="LINKED BOUNTY" />
            <TactilePressable testID="bounty-focused-clear" onPress={() => { sfx('click'); setFocusedId(null); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 9, bottom: 9, left: 9, right: 9 }} style={st.focusedClearBtn} accessibilityRole="button" accessibilityLabel="Clear linked bounty">
              <Icon name="lorc/cross-mark" size={10} color={TONE.onDusk} noShadow />
            </TactilePressable>
          </View>
          <SpotlightTarget id="bounty:first-card" scrollRef={listRef as React.RefObject<FlatList<unknown> | null>}>
            {renderBountyCard(focusedBounty, 0, `focused-${focusedBounty.id}`, true)}
          </SpotlightTarget>
        </View>
      );
    }
    if (heroBounties.length === 0) return null;
    return (
      <View style={st.heroRail} testID="bounty-hero-rail">
        <View style={st.heroRailHead}>
          <PaperRibbon tone="gold" size="sm" notches="right" stitched icon="delapouite/sparkles" label="TRY NEXT & ALMOST DONE" />
        </View>
        {heroBounties.map((b, idx) => (
          <SpotlightTarget key={`hero-${b.id}`} id="bounty:first-card" enabled={idx === 0} scrollRef={listRef as React.RefObject<FlatList<unknown> | null>}>
            {renderBountyCard(b, idx, `hero-${b.id}`, true)}
          </SpotlightTarget>
        ))}
      </View>
    );
  }, [focusedBounty, heroBounties, renderBountyCard]);

  const listFooter = useMemo(() => {
    if (tab === 'done' || hiddenCount === 0) return null;
    return (
      <View style={st.hiddenOuter} testID="bounty-hidden-footer">
        <WashiTape variant="kraft" angle={12} width={48} height={13} opacity={0.78} style={st.hiddenTape} />
        <View style={st.hiddenWrap}>
          <TactilePressable testID="bounty-hidden-toggle" onPress={() => { sfx('click'); setHiddenOpen(v => !v); }} translateY={BTN_PRESS.smallTranslateY} style={st.hiddenHead} accessibilityRole="button" accessibilityState={{ expanded: hiddenOpen }}>
            <View style={st.hiddenLockPlate}><Icon name="lorc/padlock" size={15} color={PAPER.goldLight} /></View>
            <View style={st.flexCol}>
              <Text style={[st.hiddenTitle, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>+{hiddenCount} More Bounties Hidden</Text>
              <Text style={[st.hiddenSub, { fontSize: scaleText(11, textScale) }]} numberOfLines={2}>Unlock more Armory weapons to open their Bounty chains!</Text>
            </View>
            <RotatingCaret open={hiddenOpen} size={11} color={PAPER.goldLight} />
          </TactilePressable>
          <AnimatedDisclosure visible={hiddenOpen} travelY={6}>
            <View style={st.hiddenList}>
              {hiddenByLockedWeapon.map(({ weaponId, list }) => (
                <View key={weaponId} style={[st.hiddenRow, Boolean(focusedId && list.some(b => b.id === focusedId)) && st.hiddenRowFocused]}>
                  <Icon name="lorc/uncertainty" size={16} color={TONE.onDusk} />
                  <View style={st.flexCol}>
                    <Text style={[st.hiddenRowName, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>Mystery Weapon (+{list.length} Bounties)</Text>
                    <Text style={[st.hiddenRowHint, { fontSize: scaleText(11, textScale) }]} numberOfLines={2}>Unlock by playing Adventure Mode</Text>
                  </View>
                </View>
              ))}
            </View>
          </AnimatedDisclosure>
        </View>
      </View>
    );
  }, [tab, hiddenCount, hiddenOpen, hiddenByLockedWeapon, focusedId, textScale]);

  const searchActive = searchOpen || query.length > 0;
  const handleBackAction = useCallback(() => {
    if (searchActive) {
      sfx('back');
      setQuery('');
      setSearchOpen(false);
      return;
    }
    if (focusedId) {
      sfx('back');
      setFocusedId(null);
      return;
    }
    sfx('back');
    onClose();
  }, [searchActive, focusedId, onClose]);

  useKeyboardNav({
    enabled: !spotlightActive && (!embedded || searchActive || Boolean(focusedId)),
    priority: embedded ? KEY_PRIORITY.SHEET : KEY_PRIORITY.SCREEN,
    onCancel: handleBackAction,
  });

  useAndroidBackHandler(() => {
    handleBackAction();
    return true;
  }, !spotlightActive && (!embedded || searchActive || Boolean(focusedId)));

  const emptyListMessage = cleanQuery ? 'No matching bounties found.'
    : tab === 'equipped' ? 'Equip a weapon on your belt to see its active bounties here.'
      : tab === 'done' ? 'Complete bounties in Adventure fights to build your trophy log!'
        : 'All open bounties in this tab are complete!';
  const sharedListProps = {
    contentContainerStyle: [st.body, { paddingBottom: insets.bottom + 24 }],
    windowSize: 7,
    removeClippedSubviews: Platform.OS !== 'web',
    ListFooterComponent: listFooter,
  };

  return (
    <View style={[st.root, !embedded && { paddingTop: insets.top }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        <Image source={NB3_HUB_ASSETS.campCorkboardBg} resizeMode="cover" accessibilityIgnoresInvertColors style={st.fullImg} />
      </View>

      {embedded ? (
        <View style={st.embeddedSubheader}>
          <View style={st.countPill}>
            <Text style={[st.count, { fontSize: scaleText(11.5, textScale) }]} testID="bounty-total-count" numberOfLines={1}>{save.completedBounties.length}/{BOUNTIES.length}</Text>
          </View>
          <View style={{ flex: 1 }} />
          {showBountyHelp && <SpotlightHelpButton tourId="adv_bounty_board" compact testID="bounty-help-btn" />}
        </View>
      ) : (
        <View style={st.top}>
          <HubPlate kind="workbenchHeader" />
          <TactilePressable testID="bounty-back" onPress={() => { sfx('back'); onClose(); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} style={st.back} accessibilityRole="button" accessibilityLabel={backLabel}>
            <View pointerEvents="none" style={st.backStitch} />
            <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
          </TactilePressable>
          <View style={st.titleTrophyPlate}><Image source={NB3_HUB_ASSETS.lbTrophy} resizeMode="contain" accessibilityIgnoresInvertColors style={st.fullImg} /></View>
          <Text style={[st.title, { fontSize: scaleText(15.5, textScale) }]} numberOfLines={1}>BOUNTIES</Text>
          <View style={st.countPill}>
            <Text style={[st.count, { fontSize: scaleText(11.5, textScale) }]} testID="bounty-total-count" numberOfLines={1}>{save.completedBounties.length}/{BOUNTIES.length}</Text>
          </View>
          <View style={{ flex: 1 }} />
          {showBountyHelp && <SpotlightHelpButton tourId="adv_bounty_board" compact testID="bounty-help-btn" />}
          <CoinPill coins={save.coins} compact />
        </View>
      )}

      <View style={st.commandBar}>
        <View style={st.filterBarRow}>
          <View style={st.tabsFlex}>
            <SpotlightTarget id="bounty:tabs">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabsRow}>
                {TABS.map(t => {
                  const active = tab === t.id;
                  return (
                    <TactilePressable key={t.id} testID={`bounty-filter-${t.id}`} onPress={() => { sfx('click'); setTab(t.id); }} translateY={BTN_PRESS.smallTranslateY} style={st.filterBtn} accessibilityRole="tab" accessibilityState={{ selected: active }}>
                      <HubPlate kind={active ? 'pillGold' : 'cardCream'} />
                      <Text style={[st.filterText, active && st.filterTextOn, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{t.label.toUpperCase()} ({tabCounts[t.id]})</Text>
                    </TactilePressable>
                  );
                })}
              </ScrollView>
            </SpotlightTarget>
          </View>
          <TactilePressable
            testID="bounty-search-toggle"
            onPress={() => { sfx('click'); if (searchOpen) { if (query.length > 0) setQuery(''); setSearchOpen(false); } else setSearchOpen(true); }}
            translateY={BTN_PRESS.smallTranslateY}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} style={[st.searchToggleBtn, searchActive && st.searchToggleBtnOn]}
            accessibilityRole="button" accessibilityLabel={searchOpen ? 'Close bounty search' : 'Search bounties'} accessibilityState={{ expanded: searchActive }}
          >
            <Icon name="lorc/magnifying-glass" size={15} color={searchActive ? INK : TONE.onDusk} noShadow />
          </TactilePressable>
        </View>

        <AnimatedDisclosure visible={searchActive} travelY={6}>
          <View style={st.searchRow}>
            <Icon name="lorc/magnifying-glass" size={14} color={TONE.spent} noShadow />
            <TextInput testID="bounty-search" value={query} onChangeText={setQuery} placeholder="Search weapon, evolution, or goal..." placeholderTextColor={PAPER.inkSoft} style={[st.searchInput, { fontSize: scaleText(13, textScale) }]} returnKeyType="search" autoCorrect={false} autoFocus={searchOpen && query.length === 0} />
            {query.length > 0 && (
              <TactilePressable testID="bounty-search-clear" onPress={() => { sfx('click'); setQuery(''); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={st.searchClear} accessibilityRole="button" accessibilityLabel="Clear search">
                <Icon name="lorc/cross-mark" size={12} color={INK} noShadow />
              </TactilePressable>
            )}
          </View>
        </AnimatedDisclosure>
      </View>

      {tab === 'by_weapon' ? (
        <FlatList
          {...sharedListProps}
          testID="bounty-by-weapon-list"
          data={weaponGroups}
          keyExtractor={item => item.weaponId}
          initialNumToRender={12} maxToRenderPerBatch={12}
          ListEmptyComponent={<Text style={[st.emptyText, { fontSize: scaleText(13, textScale) }]}>Unlock Armory weapons to see their Bounty chains here.</Text>}
          renderItem={({ item }) => {
            const w = item.weapon!;
            const isExpanded = Boolean(expandedWeapons[item.weaponId]);
            const doneCount = item.bounties.filter(b => doneSet.has(b.id)).length;
            return (
              <PaperSurface tone="cream" stitched stitchInset={4} elevation="sm" radius={12} borderWidth={1.75} borderColor={PAPER.kraftRim} style={st.groupCard}>
                <TactilePressable
                  testID={`bounty-weapon-group-${item.weaponId}`}
                  onPress={() => { sfx('click'); setExpandedWeapons(prev => ({ ...prev, [item.weaponId]: !prev[item.weaponId] })); }}
                  translateY={BTN_PRESS.smallTranslateY}
                  style={st.groupHead} accessibilityRole="button" accessibilityState={{ expanded: isExpanded }}
                >
                  <View style={st.groupAvatarPlate}><WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={28} /></View>
                  <View style={[st.flexCol, { gap: 3 }]}>
                    <Text style={[st.groupName, { fontSize: scaleText(14, textScale) }]} numberOfLines={1}>{w.name}</Text>
                    <View style={st.pipRow}>
                      {item.bounties.map(b => <View key={b.id} style={[st.pip, doneSet.has(b.id) ? st.pipDone : st.pipOpen]} />)}
                      <Text style={[st.pipCount, { fontSize: scaleText(11, textScale) }]}>{doneCount}/{item.bounties.length}</Text>
                    </View>
                  </View>
                  {beltSet.has(item.weaponId) ? (
                    <View style={st.onBeltMark} accessibilityLabel="Equipped on belt"><Text style={[st.onBeltText, { fontSize: scaleText(11, textScale) }]}>Equipped</Text></View>
                  ) : (onEquipWeapon || onSwapWeapon) ? (
                    <StitchedButton onPress={() => handleEquipTap(`grp-${item.weaponId}`, item.weaponId)} variant="gold" size="sm" label="Equip" />
                  ) : null}
                  <RotatingCaret open={isExpanded} size={11} color={TONE.spent} />
                </TactilePressable>
                <AnimatedDisclosure visible={Boolean(swappingKey === `grp-${item.weaponId}` && onSwapWeapon)} travelY={6}>
                  {onSwapWeapon ? (
                    <View style={st.swapStrip}>
                      <Text style={[st.swapPrompt, { fontSize: scaleText(11, textScale) }]}>Belt full — swap out:</Text>
                      <View style={st.swapBtns}>
                        {belt.map(eqId => {
                          const eqW = getArmoryWeapon(eqId, builds);
                          if (!eqW) return null;
                          return (
                            <TactilePressable key={eqId} onPress={() => { sfx('confirm'); onSwapWeapon(eqId, item.weaponId); setSwappingKey(null); }} translateY={BTN_PRESS.smallTranslateY} style={st.swapChip}>
                              <WeaponArtIcon weaponId={eqW.id} fallbackIcon={eqW.icon} size={18} />
                              <Text style={[st.swapChipText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{eqW.name}</Text>
                            </TactilePressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}
                </AnimatedDisclosure>
                <AnimatedDisclosure visible={isExpanded} travelY={6}>
                  <View style={st.groupBody}>
                    {item.bounties.map((b, idx) => <View key={b.id}>{renderBountyCard(b, idx + 8, `grp-${b.id}`, false)}</View>)}
                  </View>
                </AnimatedDisclosure>
              </PaperSurface>
            );
          }}
        />
      ) : (
        <FlatList
          {...sharedListProps}
          ref={listRef}
          testID="bounty-list"
          data={listItems}
          keyExtractor={item => item.id}
          initialNumToRender={10} maxToRenderPerBatch={10}
          onScrollToIndexFailed={() => listRef.current?.scrollToOffset({ offset: 0, animated: false })}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={<Text style={[st.emptyText, { fontSize: scaleText(13, textScale) }]}>{emptyListMessage}</Text>}
          renderItem={({ item, index }) => (
            <SpotlightTarget id="bounty:first-card" enabled={!focusedBounty && heroBounties.length === 0 && index === 0} scrollRef={listRef as React.RefObject<FlatList<unknown> | null>}>
              {renderBountyCard(item, index, `${tab}-${item.id}`, false)}
            </SpotlightTarget>
          )}
        />
      )}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#C5A57E', position: 'relative' },
  fullImg: { width: '100%', height: '100%' },
  flexCol: { flex: 1, minWidth: 0 },
  embeddedSubheader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  embeddedBackBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim },
  embeddedBackText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  top: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 11, marginHorizontal: 4, marginTop: 4 },
  back: { position: 'relative', width: 34, height: 34, borderRadius: 17, borderWidth: 1.75, borderBottomWidth: 3, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.creamDeep },
  backStitch: insetStitchStyle(2.5, 14, PAPER.stitchDark),
  titleTrophyPlate: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 0.7, color: PAPER.goldLight, fontSize: 15.5, flexShrink: 1 },
  countPill: { backgroundColor: PAPER.creamDeep, borderRadius: 999, borderWidth: 1.25, borderColor: '#D6C4A6', paddingHorizontal: 7, paddingVertical: 2, flexShrink: 0 },
  count: { fontFamily: MONO_FONT, fontWeight: '800', fontSize: 11.5, color: PAPER.inkMuted, fontVariant: ['tabular-nums'], flexShrink: 1 },
  commandBar: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 6, gap: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  filterBarRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabsFlex: { flex: 1, minWidth: 0 },
  searchToggleBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: PAPER.walnutSurface, borderWidth: 1.5, borderColor: PAPER.walnutBorder, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  searchToggleBtnOn: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge, borderWidth: 1.5, borderBottomWidth: 2.5 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 38, backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.75, borderBottomWidth: 3, borderColor: PAPER.kraftRim, paddingHorizontal: 10, ...PAPER_SHADOW.sm },
  searchInput: { flex: 1, fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700', color: INK, paddingVertical: 0 },
  searchClear: { width: 24, height: 24, borderRadius: 12, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#D6C4A6', alignItems: 'center', justifyContent: 'center' },
  tabsRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 10 },
  filterBtn: { position: 'relative', minHeight: 38, paddingHorizontal: 9, paddingVertical: 7, alignItems: 'center', justifyContent: 'center' },
  filterText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', letterSpacing: 0.2, color: INK, flexShrink: 1 },
  filterTextOn: { color: INK, fontWeight: '900' },
  body: { paddingHorizontal: 14, paddingTop: 8, gap: 10, maxWidth: 560, width: '100%', alignSelf: 'center' },
  heroRail: { gap: 10, marginBottom: 8 },
  heroRailHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  focusedRailHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  focusedClearBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: PAPER.walnutSurface, borderWidth: 1.25, borderColor: PAPER.walnutBorder, alignItems: 'center', justifyContent: 'center' },
  onBeltMark: { paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 999, backgroundColor: '#E1F3EE', borderWidth: 1.25, borderColor: PAPER.teal, alignItems: 'center', justifyContent: 'center' },
  onBeltText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.tealDark, letterSpacing: 0.2 },
  swapStrip: { backgroundColor: '#FFF9E4', borderRadius: 8, borderWidth: 1.25, borderStyle: 'dashed', borderColor: PAPER.goldDark, marginHorizontal: 10, marginBottom: 8, padding: 8, gap: 6 },
  swapPrompt: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: TONE.tradeoff },
  swapBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  swapChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.cream, borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, paddingHorizontal: 7, paddingVertical: 3, maxWidth: '100%' },
  swapChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  groupCard: { borderBottomWidth: 3.5, borderBottomColor: PAPER.kraftRim },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11 },
  groupAvatarPlate: { width: 38, height: 38, borderRadius: 9, backgroundColor: PAPER.creamDeep, borderWidth: 1.25, borderColor: '#D6C4A6', alignItems: 'center', justifyContent: 'center' },
  groupName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: INK },
  pipRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pip: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.25, borderColor: PAPER.kraftRim },
  pipDone: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  pipOpen: { backgroundColor: PAPER.creamDeep },
  pipCount: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: TONE.spent, marginLeft: 3, fontVariant: ['tabular-nums'] },
  groupCaret: { fontSize: 11, fontWeight: '900', color: TONE.spent, paddingHorizontal: 4 },
  groupBody: { padding: 9, paddingTop: 6, gap: 8, backgroundColor: PAPER.creamDeep, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A6' },
  hiddenOuter: { position: 'relative', marginTop: 8 },
  hiddenTape: { position: 'absolute', top: -5, right: 14, zIndex: 10 },
  hiddenWrap: { borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#7A5B3E', backgroundColor: 'rgba(54, 41, 32, 0.88)', overflow: 'hidden' },
  hiddenHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  hiddenLockPlate: { width: 30, height: 30, borderRadius: 8, backgroundColor: PAPER.walnut, borderWidth: 1, borderColor: PAPER.walnutBorder, alignItems: 'center', justifyContent: 'center' },
  hiddenTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.cream },
  hiddenSub: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, color: TONE.onDusk, opacity: 0.84 },
  hiddenCaret: { fontSize: 11, fontWeight: '900', color: PAPER.goldLight },
  hiddenList: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: PAPER.walnutBorder, padding: 10, gap: 8 },
  hiddenRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: PAPER_RIM.dark, backgroundColor: 'rgba(54, 41, 32, 0.45)' },
  hiddenRowFocused: { borderWidth: 1.5, borderColor: PAPER.gold },
  hiddenRowName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.cream },
  hiddenRowHint: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, color: TONE.onDusk, opacity: 0.82 },
  emptyText: { fontFamily: BODY_FONT, color: INK, fontSize: 13, fontWeight: '800', textAlign: 'center', paddingVertical: 16, paddingHorizontal: 14, borderRadius: 12, backgroundColor: 'rgba(250, 244, 232, 0.88)', overflow: 'hidden' },
});

export default BountyBoard;
