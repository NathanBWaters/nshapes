/**
 * Cross-Run Weapon-Linked 200-Bounty Board (Camp -> Bounties).
 *
 * Built around three scalable layers (spec-ui-systems.md §6.1):
 *   1. Sticky Command Bar: progress count, search input, 6 filter tabs
 *      (Open / Equipped / Weapons / Evos / By Weapon / Done).
 *   2. Pinned "Try Next / Almost Done" Hero Rail (top of Open tab) with 1-tap
 *      `Equip <Weapon>` (+ inline belt swap when full).
 *   3. Virtualized FlatList (stagger capped to first 8 rows) with crisp
 *      `Requires <Weapon> -> Unlocks <Weapon/Evo>` card layout, deep-link
 *      `highlightBountyId` focus, and a collapsed undiscovered teaser footer.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import {
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { WeaponAvatar } from '@/components/weapons';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { STAGGER, staggerDelay } from '@/utils/motion';
import { sfx } from '@/audio';
import type { AdventureSave, BountyDef } from '../types';
import { getArmoryWeapon } from '../data/armory';
import {
  BOUNTIES,
  getBounty,
  getWeaponBounties,
  isBountyWeaponOwned,
} from '../data/bounties';
import { getWeaponEvolution } from '../data/evolutions';
import { unlockHint } from '../data/rewards';
import { charmSlots, equippedCharms, weaponBuilds } from '../progress';
import BountyCard from './BountyCard';
import { CoinPill, INK, PopIn, TONE } from './ui';
import { SpotlightHelpButton, SpotlightTarget, useSpotlightOptional } from '@/spotlight';

export type BountyTab = 'open' | 'equipped' | 'weapons' | 'evos' | 'by_weapon' | 'done';

const TABS: readonly { id: BountyTab; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'equipped', label: 'Equipped' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'evos', label: 'Evos' },
  { id: 'by_weapon', label: 'By Weapon' },
  { id: 'done', label: 'Done' },
];

export interface BountyBoardProps {
  save: AdventureSave;
  onClose: () => void;
  /** Where the back button leads, for screen readers */
  backLabel?: string;
  /** Deep-link from WeaponExplainer locked evolution -> switches tab & scrolls to this bounty */
  highlightBountyId?: string | null;
  /** 1-tap equip a bounty's required weapon into an open belt slot */
  onEquipWeapon?: (weaponId: string) => void;
  /** Inline 1-tap belt swap when every slot is full */
  onSwapWeapon?: (replaceId: string, withId: string) => void;
  /** Optional jump straight to Camp Armory focused on a weapon */
  onJumpToArmory?: (weaponId?: string) => void;
}

const matchesQuery = (b: BountyDef, q: string): boolean => {
  if (!q) return true;
  const reqW = b.requiresWeapon ? getArmoryWeapon(b.requiresWeapon) : undefined;
  const rewW = b.rewardWeaponId ? getArmoryWeapon(b.rewardWeaponId) : undefined;
  const rewEvo = b.rewardEvolutionId ? getWeaponEvolution(b.rewardEvolutionId) : undefined;
  const evoParent = rewEvo ? getArmoryWeapon(rewEvo.weaponId) : undefined;
  const hay = [
    b.name,
    b.description,
    reqW?.name ?? '',
    rewW?.name ?? '',
    rewEvo?.name ?? '',
    evoParent?.name ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
};

const BountyBoard: React.FC<BountyBoardProps> = ({
  save,
  onClose,
  backLabel = 'Back to map',
  highlightBountyId = null,
  onEquipWeapon,
  onSwapWeapon,
  onJumpToArmory,
}) => {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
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
  const showBountyHelp = Boolean(
    spotlight &&
      !spotlight.persisted.disabledAll
  );

  useEffect(() => {
    if (!triggerTour || spotlightActive || bountyTourSeen || spotlight?.persisted.disabledAll) return;
    const t = setTimeout(() => {
      triggerTour('adv_bounty_board', { speaker: save.selectedFighter });
    }, 360);
    return () => clearTimeout(t);
  }, [triggerTour, spotlightActive, bountyTourSeen, spotlight?.persisted.disabledAll, save.selectedFighter]);

  useEffect(() => () => {
    dismissTransient?.('adv_bounty_board');
  }, [dismissTransient]);

  const doneSet = useMemo(() => new Set(save.completedBounties), [save.completedBounties]);
  const belt = useMemo(() => equippedCharms(save), [save]);
  const beltSet = useMemo(() => new Set(belt), [belt]);
  const slots = charmSlots(save);
  const beltFull = belt.length >= slots;
  const builds = useMemo(() => weaponBuilds(save), [save]);
  const cleanQuery = query.trim().toLowerCase();

  // Deep-link from WeaponExplainer locked evolution pill
  useEffect(() => {
    if (!highlightBountyId) return;
    const target = getBounty(highlightBountyId);
    setFocusedId(highlightBountyId);
    setQuery('');
    if (!target) return;
    if (doneSet.has(target.id)) {
      setTab('done');
    } else if (!isBountyWeaponOwned(save, target)) {
      setTab('open');
      setHiddenOpen(true);
    } else {
      setTab('open');
    }
  }, [highlightBountyId, doneSet, save]);

  const ownedOpenBounties = useMemo(
    () => BOUNTIES.filter(b => !doneSet.has(b.id) && isBountyWeaponOwned(save, b)),
    [doneSet, save]
  );

  const hiddenByLockedWeapon = useMemo(() => {
    const groups = new Map<string, BountyDef[]>();
    for (const b of BOUNTIES) {
      if (doneSet.has(b.id) || isBountyWeaponOwned(save, b) || !b.requiresWeapon) continue;
      const arr = groups.get(b.requiresWeapon);
      if (arr) arr.push(b);
      else groups.set(b.requiresWeapon, [b]);
    }
    return [...groups.entries()].map(([weaponId, list]) => ({ weaponId, list }));
  }, [doneSet, save]);

  const hiddenCount = useMemo(
    () => hiddenByLockedWeapon.reduce((sum, g) => sum + g.list.length, 0),
    [hiddenByLockedWeapon]
  );

  const focusedBounty = useMemo(
    () => (focusedId && cleanQuery.length === 0 ? getBounty(focusedId) : undefined),
    [focusedId, cleanQuery]
  );

  // Pinned "Try Next / Almost Done" Hero Rail (at most 3 cards on Open tab with empty search & no deep-link focus)
  const heroBounties = useMemo(() => {
    if (tab !== 'open' || cleanQuery.length > 0 || focusedBounty) return [];
    const picks: BountyDef[] = [];
    const seen = new Set<string>();

    // Priority 1: Newly opened T1 bounties for the player's most recently unlocked weapons
    for (let idx = save.armory.length - 1; idx >= 0 && picks.length < 2; idx--) {
      const wId = save.armory[idx];
      const fresh = getWeaponBounties(wId).find(
        b => !doneSet.has(b.id) && b.tier === 1 && b.progress(save) === 0
      );
      if (fresh && !seen.has(fresh.id)) {
        seen.add(fresh.id);
        picks.push(fresh);
      }
    }

    // Priority 2: Closest-to-completion open bounties (>= 60%)
    const almostDone = ownedOpenBounties
      .filter(b => !seen.has(b.id) && b.progress(save) / b.target >= 0.6)
      .sort((a, b) => b.progress(save) / b.target - a.progress(save) / a.target);
    for (const b of almostDone) {
      if (picks.length >= 3) break;
      seen.add(b.id);
      picks.push(b);
    }

    // Fallback: top open bounty on an unequipped weapon to nudge experimentation
    if (picks.length === 0 && ownedOpenBounties.length > 0) {
      picks.push(ownedOpenBounties[0]);
    }
    return picks;
  }, [tab, cleanQuery, focusedBounty, save, doneSet, ownedOpenBounties]);

  const listItems = useMemo(() => {
    if (tab === 'by_weapon') return [];
    let pool: BountyDef[];
    if (tab === 'done') {
      pool = BOUNTIES.filter(b => doneSet.has(b.id));
    } else if (tab === 'equipped') {
      pool = ownedOpenBounties.filter(b => Boolean(b.requiresWeapon && beltSet.has(b.requiresWeapon)));
    } else if (tab === 'weapons') {
      pool = ownedOpenBounties.filter(b => Boolean(b.rewardWeaponId));
    } else if (tab === 'evos') {
      pool = ownedOpenBounties.filter(b => Boolean(b.rewardEvolutionId));
    } else {
      pool = ownedOpenBounties;
    }

    const filtered = cleanQuery
      ? pool.filter(b => matchesQuery(b, cleanQuery))
      : focusedBounty
        ? pool.filter(b => b.id !== focusedBounty.id)
        : pool;

    return [...filtered].sort((a, b) => {
      if (focusedId) {
        if (a.id === focusedId) return -1;
        if (b.id === focusedId) return 1;
      }
      if (tab === 'done') return a.name.localeCompare(b.name);
      const aPct = Math.min(1, a.progress(save) / a.target);
      const bPct = Math.min(1, b.progress(save) / b.target);
      if (bPct !== aPct) return bPct - aPct;
      const aHeld = a.requiresWeapon && beltSet.has(a.requiresWeapon) ? 1 : 0;
      const bHeld = b.requiresWeapon && beltSet.has(b.requiresWeapon) ? 1 : 0;
      if (bHeld !== aHeld) return bHeld - aHeld;
      return a.tier - b.tier || a.name.localeCompare(b.name);
    });
  }, [tab, doneSet, ownedOpenBounties, beltSet, cleanQuery, focusedId, focusedBounty, save]);

  // Scroll to highlighted bounty when present in the active list
  useEffect(() => {
    if (!focusedId || tab === 'by_weapon') return;
    const idx = listItems.findIndex(b => b.id === focusedId);
    if (idx >= 0) {
      const timer = setTimeout(() => {
        listRef.current?.scrollToIndex({ index: idx, animated: !reduced, viewPosition: 0.2 });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [focusedId, listItems, tab, reduced]);

  const weaponGroups = useMemo(() => {
    if (tab !== 'by_weapon') return [];
    return save.armory
      .map(weaponId => {
        const w = getArmoryWeapon(weaponId, builds);
        const bounties = getWeaponBounties(weaponId);
        return { weaponId, weapon: w, bounties };
      })
      .filter(g => {
        if (!g.weapon || g.bounties.length === 0) return false;
        if (!cleanQuery) return true;
        return (
          g.weapon.name.toLowerCase().includes(cleanQuery) ||
          g.bounties.some(b => matchesQuery(b, cleanQuery))
        );
      })
      .sort((a, b) => {
        const aBelt = beltSet.has(a.weaponId) ? 1 : 0;
        const bBelt = beltSet.has(b.weaponId) ? 1 : 0;
        if (bBelt !== aBelt) return bBelt - aBelt;
        const aOpen = a.bounties.filter(x => !doneSet.has(x.id)).length;
        const bOpen = b.bounties.filter(x => !doneSet.has(x.id)).length;
        if (bOpen !== aOpen) return bOpen - aOpen;
        return a.weapon!.name.localeCompare(b.weapon!.name);
      });
  }, [tab, save.armory, builds, cleanQuery, beltSet, doneSet]);

  const handleEquipTap = useCallback(
    (cardKey: string, weaponId: string) => {
      if (!onEquipWeapon && !onSwapWeapon) {
        onJumpToArmory?.(weaponId);
        return;
      }
      if (!beltFull && onEquipWeapon) {
        sfx('confirm');
        onEquipWeapon(weaponId);
        setSwappingKey(null);
      } else if (onSwapWeapon) {
        sfx('click');
        setSwappingKey(cur => (cur === cardKey ? null : cardKey));
      } else {
        onJumpToArmory?.(weaponId);
      }
    },
    [beltFull, onEquipWeapon, onSwapWeapon, onJumpToArmory]
  );

  const tabCounts = useMemo(
    () => ({
      open: ownedOpenBounties.length,
      equipped: ownedOpenBounties.filter(b => Boolean(b.requiresWeapon && beltSet.has(b.requiresWeapon))).length,
      weapons: ownedOpenBounties.filter(b => Boolean(b.rewardWeaponId)).length,
      evos: ownedOpenBounties.filter(b => Boolean(b.rewardEvolutionId)).length,
      by_weapon: save.armory.length,
      done: save.completedBounties.length,
    }),
    [ownedOpenBounties, beltSet, save.armory.length, save.completedBounties.length]
  );

  const renderBountyCard = useCallback(
    (b: BountyDef, index: number, cardKey: string, isHero = false) => {
      const canEquipCta = Boolean(b.requiresWeapon && (onEquipWeapon || onSwapWeapon || onJumpToArmory));
      const cardContent = (
        <BountyCard
          bounty={b}
          save={save}
          builds={builds}
          isHero={isHero}
          isFocused={focusedId === b.id}
          isSwapping={swappingKey === cardKey}
          onEquipPress={canEquipCta && b.requiresWeapon ? () => handleEquipTap(cardKey, b.requiresWeapon!) : undefined}
          onSwapWeapon={onSwapWeapon}
          onCloseSwap={() => setSwappingKey(null)}
        />
      );

      // Cap stagger animation to first 8 cards so 200-bounty lists stay silky 60fps
      if (!isHero && index < 8) {
        return (
          <PopIn delay={staggerDelay(index, 8, STAGGER.card)}>
            {cardContent}
          </PopIn>
        );
      }
      return cardContent;
    },
    [
      save,
      builds,
      focusedId,
      swappingKey,
      onEquipWeapon,
      onSwapWeapon,
      onJumpToArmory,
      handleEquipTap,
    ]
  );

  const listHeader = useMemo(() => {
    if (focusedBounty) {
      return (
        <View style={st.heroRail} testID="bounty-focused-rail">
          <View style={st.focusedRailHead}>
            <PaperRibbon
              tone="gold"
              size="sm"
              notches="right"
              stitched
              icon="lorc/trophy"
              label="LINKED BOUNTY"
            />
            <TouchableOpacity
              testID="bounty-focused-clear"
              onPress={() => {
                sfx('click');
                setFocusedId(null);
              }}
              style={st.focusedClearBtn}
              accessibilityRole="button"
              accessibilityLabel="Clear linked bounty"
            >
              <Icon name="lorc/cross-mark" size={10} color={TONE.onDusk} noShadow />
            </TouchableOpacity>
          </View>
          <SpotlightTarget
            id="bounty:first-card"
            scrollRef={listRef as React.RefObject<FlatList<unknown> | null>}
          >
            {renderBountyCard(focusedBounty, 0, `focused-${focusedBounty.id}`, true)}
          </SpotlightTarget>
        </View>
      );
    }
    if (heroBounties.length === 0) return null;
    return (
      <View style={st.heroRail} testID="bounty-hero-rail">
        <View style={st.heroRailHead}>
          <PaperRibbon
            tone="gold"
            size="sm"
            notches="right"
            stitched
            icon="delapouite/sparkles"
            label="TRY NEXT & ALMOST DONE"
          />
        </View>
        {heroBounties.map((b, idx) => (
          <SpotlightTarget
            key={`hero-${b.id}`}
            id="bounty:first-card"
            enabled={idx === 0}
            scrollRef={listRef as React.RefObject<FlatList<unknown> | null>}
          >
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
        <WashiTape
          variant="kraft"
          angle={12}
          width={48}
          height={13}
          opacity={0.78}
          style={st.hiddenTape}
        />
        <View style={st.hiddenWrap}>
          <TouchableOpacity
            testID="bounty-hidden-toggle"
            onPress={() => { sfx('click'); setHiddenOpen(v => !v); }}
            style={st.hiddenHead}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityState={{ expanded: hiddenOpen }}
          >
            <View style={st.hiddenLockPlate}>
              <Icon name="lorc/padlock" size={15} color={PAPER.goldLight} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.hiddenTitle} numberOfLines={1}>
                +{hiddenCount} More Bounties Hidden
              </Text>
              <Text style={st.hiddenSub} numberOfLines={2}>
                Unlock more Armory weapons to open their Bounty chains!
              </Text>
            </View>
            <Text style={st.hiddenCaret}>{hiddenOpen ? '▲' : '▼'}</Text>
          </TouchableOpacity>

          {hiddenOpen && (
            <View style={st.hiddenList}>
              {hiddenByLockedWeapon.map(({ weaponId, list }) => {
                const w = getArmoryWeapon(weaponId);
                const hint = unlockHint({ kind: 'weapon', id: weaponId }, save);
                const hasFocused = Boolean(focusedId && list.some(b => b.id === focusedId));
                return (
                  <View key={weaponId} style={[st.hiddenRow, hasFocused && st.hiddenRowFocused]}>
                    <Icon name={w?.icon ?? 'lorc/padlock'} size={16} color={TONE.onDusk} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={st.hiddenRowName} numberOfLines={1}>
                        {w?.name ?? weaponId} (+{list.length} Bounties)
                      </Text>
                      {!!hint && (
                        <Text style={st.hiddenRowHint} numberOfLines={2}>{hint}</Text>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>
    );
  }, [tab, hiddenCount, hiddenOpen, hiddenByLockedWeapon, save, focusedId]);

  const completedCount = save.completedBounties.length;

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      {/* NB3 Warm Kraft Corkboard Backdrop */}
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        <Image
          source={NB3_HUB_ASSETS.campCorkboardBg}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          style={st.fullImg}
        />
      </View>

      {/* Layer 1: NB3 Stitched Wooden Workbench Header Bar */}
      <View style={st.top}>
        <NineSlicePlate
          source={NB3_HUB_ASSETS.workbenchHeader}
          slice={NB3_HUB_SLICES.workbenchHeader.slice}
          edgeWidth={NB3_HUB_SLICES.workbenchHeader.edgeWidth}
        />
        <TouchableOpacity
          onPress={() => { sfx('back'); onClose(); }}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={st.back}
          accessibilityLabel={backLabel}
        >
          <View pointerEvents="none" style={st.backStitch} />
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <View style={st.titleTrophyPlate}>
          <Image
            source={NB3_HUB_ASSETS.lbTrophy}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={st.fullImg}
          />
        </View>
        <Text style={st.title} numberOfLines={1}>BOUNTIES</Text>
        <View style={st.countPill}>
          <Text style={st.count} testID="bounty-total-count" numberOfLines={1}>
            {completedCount}/{BOUNTIES.length}
          </Text>
        </View>
        <View style={{ flex: 1 }} />
        {showBountyHelp && (
          <SpotlightHelpButton tourId="adv_bounty_board" compact testID="bounty-help-btn" />
        )}
        <CoinPill coins={save.coins} compact />
      </View>

      <View style={st.commandBar}>
        <View style={st.filterBarRow}>
          <View style={st.tabsFlex}>
            <SpotlightTarget id="bounty:tabs">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={st.tabsRow}
              >
                {TABS.map(t => {
                  const active = tab === t.id;
                  return (
                    <TouchableOpacity
                      key={t.id}
                      testID={`bounty-filter-${t.id}`}
                      onPress={() => { sfx('click'); setTab(t.id); }}
                      style={[st.filterBtn, active && st.filterBtnOn]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                    >
                      <NineSlicePlate
                        source={active ? NB3_HUB_ASSETS.pillGold : NB3_HUB_ASSETS.cardCream}
                        slice={active ? NB3_HUB_SLICES.pillGold.slice : NB3_HUB_SLICES.cardCream.slice}
                        edgeWidth={active ? NB3_HUB_SLICES.pillGold.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
                      />
                      <Text style={[st.filterText, active && st.filterTextOn]} numberOfLines={1}>
                        {t.label.toUpperCase()} ({tabCounts[t.id]})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </SpotlightTarget>
          </View>
          <TouchableOpacity
            testID="bounty-search-toggle"
            onPress={() => {
              sfx('click');
              if (searchOpen) {
                if (query.length > 0) setQuery('');
                setSearchOpen(false);
              } else {
                setSearchOpen(true);
              }
            }}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={[st.searchToggleBtn, (searchOpen || query.length > 0) && st.searchToggleBtnOn]}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? 'Close bounty search' : 'Search bounties'}
            accessibilityState={{ expanded: searchOpen || query.length > 0 }}
          >
            <Icon
              name="lorc/magnifying-glass"
              size={15}
              color={searchOpen || query.length > 0 ? INK : TONE.onDusk}
              noShadow
            />
          </TouchableOpacity>
        </View>

        {(searchOpen || query.length > 0) && (
          <View style={st.searchRow}>
            <Icon name="lorc/magnifying-glass" size={14} color={TONE.spent} noShadow />
            <TextInput
              testID="bounty-search"
              value={query}
              onChangeText={setQuery}
              placeholder="Search weapon, evolution, or goal..."
              placeholderTextColor={PAPER.inkSoft}
              style={st.searchInput}
              returnKeyType="search"
              autoCorrect={false}
              autoFocus={searchOpen && query.length === 0}
            />
            {query.length > 0 && (
              <TouchableOpacity
                testID="bounty-search-clear"
                onPress={() => { sfx('click'); setQuery(''); }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={st.searchClear}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Icon name="lorc/cross-mark" size={12} color={INK} noShadow />
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* Layer 2 & 3: Virtualized FlatList */}
      {tab === 'by_weapon' ? (
        <FlatList
          testID="bounty-by-weapon-list"
          data={weaponGroups}
          keyExtractor={item => item.weaponId}
          contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 24 }]}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          ListEmptyComponent={
            <Text style={st.emptyText}>Unlock Armory weapons to see their Bounty chains here.</Text>
          }
          ListFooterComponent={listFooter}
          renderItem={({ item }) => {
            const w = item.weapon!;
            const isExpanded = Boolean(expandedWeapons[item.weaponId]);
            const doneCount = item.bounties.filter(b => doneSet.has(b.id)).length;
            const onBelt = beltSet.has(item.weaponId);
            return (
              <PaperSurface
                tone="cream"
                stitched
                stitchInset={4}
                elevation="sm"
                radius={12}
                borderWidth={1.75}
                borderColor={PAPER.kraftRim}
                style={st.groupCard}
              >
                <TouchableOpacity
                  testID={`bounty-weapon-group-${item.weaponId}`}
                  onPress={() => {
                    sfx('click');
                    setExpandedWeapons(prev => ({ ...prev, [item.weaponId]: !prev[item.weaponId] }));
                  }}
                  style={st.groupHead}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isExpanded }}
                >
                  <View style={st.groupAvatarPlate}>
                    <PaperSticker borderPx={1.6}>
                      <WeaponAvatar weapon={w} size={28} />
                    </PaperSticker>
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text style={st.groupName} numberOfLines={1}>{w.name}</Text>
                    <View style={st.pipRow}>
                      {item.bounties.map(b => (
                        <View
                          key={b.id}
                          style={[st.pip, doneSet.has(b.id) ? st.pipDone : st.pipOpen]}
                        />
                      ))}
                      <Text style={st.pipCount}>{doneCount}/{item.bounties.length}</Text>
                    </View>
                  </View>
                  {onBelt ? (
                    <View style={st.onBeltMark} accessibilityLabel="Equipped on belt">
                      <Text style={st.onBeltText}>✓</Text>
                    </View>
                  ) : (onEquipWeapon || onSwapWeapon) ? (
                    <StitchedButton
                      onPress={() => handleEquipTap(`grp-${item.weaponId}`, item.weaponId)}
                      variant="gold"
                      size="sm"
                      label="Equip"
                    />
                  ) : null}
                  <Text style={st.groupCaret}>{isExpanded ? '▲' : '▼'}</Text>
                </TouchableOpacity>
                {swappingKey === `grp-${item.weaponId}` && onSwapWeapon && (
                  <View style={st.swapStrip}>
                    <Text style={st.swapPrompt}>Belt full — swap out:</Text>
                    <View style={st.swapBtns}>
                      {belt.map(eqId => {
                        const eqW = getArmoryWeapon(eqId, builds);
                        if (!eqW) return null;
                        return (
                          <TouchableOpacity
                            key={eqId}
                            onPress={() => {
                              sfx('confirm');
                              onSwapWeapon(eqId, item.weaponId);
                              setSwappingKey(null);
                            }}
                            style={st.swapChip}
                            activeOpacity={0.82}
                          >
                            <WeaponAvatar weapon={eqW} size={18} />
                            <Text style={st.swapChipText} numberOfLines={1}>{eqW.name}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
                {isExpanded && (
                  <View style={st.groupBody}>
                    {item.bounties.map((b, idx) => (
                      <View key={b.id}>
                        {renderBountyCard(b, idx + 8, `grp-${b.id}`, false)}
                      </View>
                    ))}
                  </View>
                )}
              </PaperSurface>
            );
          }}
        />
      ) : (
        <FlatList
          ref={listRef}
          testID="bounty-list"
          data={listItems}
          keyExtractor={item => item.id}
          contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 24 }]}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          onScrollToIndexFailed={() => {
            listRef.current?.scrollToOffset({ offset: 0, animated: false });
          }}
          ListHeaderComponent={listHeader}
          ListFooterComponent={listFooter}
          ListEmptyComponent={
            <Text style={st.emptyText}>
              {cleanQuery
                ? 'No matching bounties found.'
                : tab === 'equipped'
                  ? 'Equip a weapon on your belt to see its active bounties here.'
                  : tab === 'done'
                    ? 'Complete bounties in Adventure fights to build your trophy log!'
                    : 'All open bounties in this tab are complete!'}
            </Text>
          }
          renderItem={({ item, index }) => (
            <SpotlightTarget
              id="bounty:first-card"
              enabled={!focusedBounty && heroBounties.length === 0 && index === 0}
              scrollRef={listRef as React.RefObject<FlatList<unknown> | null>}
            >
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
  top: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginHorizontal: 4,
    marginTop: 4,
  },
  back: {
    position: 'relative',
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.75,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.creamDeep,
  },
  backStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  titleTrophyPlate: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: PAPER.goldLight,
    fontSize: 15.5,
    flexShrink: 1,
  },
  countPill: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#D6C4A6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 0,
  },
  count: {
    fontFamily: MONO_FONT,
    fontWeight: '800',
    fontSize: 11.5,
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  commandBar: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 8,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  filterBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tabsFlex: { flex: 1, minWidth: 0 },
  searchToggleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1.5,
    borderColor: PAPER.walnutBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  searchToggleBtnOn: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 38,
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.75,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 10,
    ...PAPER_SHADOW.sm,
  },
  searchInput: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: INK,
    paddingVertical: 0,
  },
  searchClear: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderColor: '#D6C4A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 10 },
  filterBtn: {
    position: 'relative',
    paddingHorizontal: 13,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtnOn: {
    backgroundColor: 'transparent',
  },
  filterText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: INK,
    flexShrink: 1,
  },
  filterTextOn: { color: INK, fontWeight: '900' },
  body: { paddingHorizontal: 14, paddingTop: 8, gap: 10, maxWidth: 560, width: '100%', alignSelf: 'center' },
  heroRail: {
    gap: 10,
    marginBottom: 8,
  },
  heroRailHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  focusedRailHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  focusedClearBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1.25,
    borderColor: PAPER.walnutBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onBeltMark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E1F3EE',
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onBeltText: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.teal },
  swapStrip: {
    backgroundColor: '#FFF9E4',
    borderRadius: 8,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    marginHorizontal: 10,
    marginBottom: 8,
    padding: 8,
    gap: 6,
  },
  swapPrompt: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: TONE.tradeoff },
  swapBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  swapChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  swapChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  groupCard: {
    borderBottomWidth: 3.5,
    borderBottomColor: PAPER.kraftRim,
  },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11 },
  groupAvatarPlate: {
    width: 38,
    height: 38,
    borderRadius: 9,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderColor: '#D6C4A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: INK },
  pipRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pip: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.25, borderColor: PAPER.kraftRim },
  pipDone: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  pipOpen: { backgroundColor: PAPER.creamDeep },
  pipCount: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '800', color: TONE.spent, marginLeft: 3, fontVariant: ['tabular-nums'] },
  groupCaret: { fontSize: 11, fontWeight: '900', color: TONE.spent, paddingHorizontal: 4 },
  groupBody: {
    padding: 9,
    paddingTop: 6,
    gap: 8,
    backgroundColor: PAPER.creamDeep,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#D6C4A6',
  },
  hiddenOuter: {
    position: 'relative',
    marginTop: 8,
  },
  hiddenTape: {
    position: 'absolute',
    top: -5,
    right: 14,
    zIndex: 10,
  },
  hiddenWrap: {
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#7A5B3E',
    backgroundColor: 'rgba(54, 41, 32, 0.88)',
    overflow: 'hidden',
  },
  hiddenHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  hiddenLockPlate: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: PAPER.walnut,
    borderWidth: 1,
    borderColor: PAPER.walnutBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hiddenTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.cream },
  hiddenSub: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, color: TONE.onDusk, opacity: 0.84 },
  hiddenCaret: { fontSize: 11, fontWeight: '900', color: PAPER.goldLight },
  hiddenList: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: PAPER.walnutBorder, padding: 10, gap: 8 },
  hiddenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: PAPER_RIM.dark,
    backgroundColor: 'rgba(54, 41, 32, 0.45)',
  },
  hiddenRowFocused: { borderWidth: 1.5, borderColor: PAPER.gold },
  hiddenRowName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.cream },
  hiddenRowHint: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, color: TONE.onDusk, opacity: 0.82 },
  emptyText: {
    fontFamily: BODY_FONT,
    color: INK,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    paddingVertical: 16,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(250, 244, 232, 0.88)',
    overflow: 'hidden',
  },
});

export default BountyBoard;
