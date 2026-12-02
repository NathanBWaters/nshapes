/**
 * Camp — between fights. It opens on a menu of its sections; each section's
 * back button returns to the menu:
 *   Fighters: each fighter's two passives and their star-bought Skill Tree
 *   Armory:   weapons unlocked so far (filter/sort/search, Auto-Equip, 3 Presets, belt reorder)
 *   Workshop: coin upgrades (Charm Belt, Evolution Lab, mechanics, weapon tuning)
 *   Bounties: cross-run milestones (BountyBoard.tsx)
 *   History:  every battle fought, with its damage per minute (BattleHistory.tsx)
 * Every purchase is refundable at 100%.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TouchableOpacity, TextInput } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { useScreenTransition } from '@/components/ScreenTransition';
import { FightEffectsStorage, SettingsSheet } from '@/components/SettingsSheet';
import { FighterAvatar } from '@/components/fighters';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { WeaponAvatar } from '@/components/weapons';
import type { FighterReactionEvent, FighterReactionType } from '@/utils/fighterAnimations';
import { COLORS } from '@/utils/colors';
import {
  BTN_PRESS,
  EASE,
  MS,
  SCALE,
  SHAKE,
  SPRING,
  STAGGER,
  STAYS,
  geometricShakeKeyframes,
  staggerDelay,
} from '@/utils/motion';
import type { CharacterName, Weapon } from '@/types';
import { band, sfx } from '@/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AdventureSave, LevelDef, SynergyAttrId, UpgradeDef } from '../types';
import { BOUNTIES, isBountyUnlocked } from '../data/bounties';
import { summarize, type BattleRecord } from '../history';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { FIGHTERS } from '../data/fighters';
import { readyMapKeys } from '../data/mapKeys';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, TUNING_MULTIPLIERS, formatStat, weaponStatLines } from '../data/weaponStats';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { charmWeapons, getArmoryWeapon, weaponLevelSuffix } from '../data/armory';
import { WEAPON_ROLES, weaponRole } from '../data/weaponRoles';
import { unlockHint } from '../data/rewards';
import { GoldenKeyArt } from './RescueArt';
import {
  availableStars,
  fighterStarsSpent,
  buyTuning,
  buyUpgrade,
  canBuyUpgrade,
  canTune,
  charmSlots,
  equipCharm,
  equipWeaponEvolution,
  equippedCharms,
  equippedEvolutionOf,
  getUnlockedUpgrades,
  hasUnspentStars,
  refundAllCamp,
  refundTuning,
  refundUpgrade,
  refundableCoins,
  swapCharm,
  toggleCharm,
  unlockedEvolutionsForWeapon,
  upgradeCost,
  upgradeSpentCoins,
  upgradeTier,
  tuningCost,
  tuningSpent,
  weaponBuild,
  weaponBuilds,
  weaponLevel,
  weaponLevelsInWorld,
} from '../progress';
import {
  DEFAULT_PRESET_NAMES,
  applyLoadoutPreset,
  autoBuildLoadout,
  filterAndSortArmoryDetailed,
  isSynergyGroupActive,
  loadLoadoutPresets,
  reorderCharmSlots,
  saveLoadoutPreset,
  selectSynergyGroupAll,
  toggleSynergyFilterGroup,
  toggleSynergySubAttr,
  type ArmoryQuickFilter,
  type ArmorySortMode,
  type LoadoutPreset,
  type SynergyFilterToken,
  type SynergyMatchMode,
} from '../loadoutPresets';
import {
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  expandFilterGroups,
  getSynergyAttrMeta,
} from '../ui/synergyMeta';
import {
  beltSynergyAttrSetWithOrder,
  beltSynergyOverlapWithOrder,
  summarizeBeltSynergiesWithOrder,
} from '../loadout';
import { buildBeltSlotDescriptors, type BeltSlotDescriptor } from '../ui/evolutionViewModel';
import SkillTree, { StarPool } from './SkillTree';
import BattleHistory from './BattleHistory';
import WeaponExplainer from './WeaponExplainer';
import BountyBoard from './BountyBoard';
import CompanionBubble from './CompanionBubble';
import { FighterPassivesList, SynergySummaryChips } from './SharedCards';
import { companionVoice } from '../coach';
import { Btn, CoinPill, INK, PopIn, TONE } from './ui';
import { SpotlightHelpButton, SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { useWardrobe } from '@/context/WardrobeContext';
import { countEquippedCosmetics } from '@/rig/wardrobeStore';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type CampTab = 'fighters' | 'armory' | 'workshop' | 'bounties' | 'history';

/** The sections of Camp, in menu order. */
const SECTIONS: { id: CampTab; title: string; icon: IconName }[] = [
  { id: 'fighters', title: 'Fighters', icon: 'lorc/tree-branch' },
  { id: 'armory', title: 'Armory', icon: 'lorc/gems' },
  { id: 'workshop', title: 'Workshop', icon: 'lorc/gear-hammer' },
  { id: 'bounties', title: 'Bounties', icon: 'lorc/trophy' },
  { id: 'history', title: 'History', icon: 'delapouite/scroll-quill' },
];

const LOADOUT_TABS: ReadonlySet<CampTab> = new Set(['fighters', 'armory', 'workshop']);

/** How one section reads on the menu. */
interface SectionStatus {
  sub: string;
  /** Not open yet: `sub` says how to open it */
  locked?: boolean;
  /** Something here wants attention */
  badge?: boolean;
}

interface Props {
  save: AdventureSave;
  /** Every battle fought, oldest first */
  history?: readonly BattleRecord[];
  onChange: (save: AdventureSave) => void;
  onRateBattle?: (battle: BattleRecord, rating: FunRating | null, tags: FunTag[]) => void;
  onClose: () => void;
  /** Open straight on this section (its back button still leads to the menu) */
  initialTab?: CampTab;
  /** Optional bounty ID to scroll to & highlight when landing on the Bounties tab */
  initialBountyId?: string | null;
  /** Level to jump back into from Camp when arriving from a preview/result */
  returnLevel?: LevelDef | null;
  onReturnToLevel?: (level: LevelDef) => void;
  /** [TP-12] 1-tap jump into 1-4D Training Lab sandbox with current build */
  onTestLoadout?: (activeTab?: CampTab | null) => void;
  /** [UI-21] Reload the save after a Backup Code restore from the Camp Settings sheet */
  onSaveRestored?: () => void;
  /** [UI-21] Replay the 1-1 walkthrough from the Camp Settings sheet */
  onReplayWalkthrough?: () => void;
}

const NO_BATTLES: readonly BattleRecord[] = [];

/** The player's Armory, in the order it was won. */
const armoryWeapons = (save: AdventureSave): Weapon[] =>
  save.armory.map(id => getArmoryWeapon(id)).filter((w): w is Weapon => !!w);

/** Workshop items that change the loadout itself, listed first. */
const LOADOUT_UPGRADES = ['charm_belt', 'evolution_lab'];

const QUICK_FILTERS: { id: ArmoryQuickFilter; label: string; icon?: IconName }[] = [
  { id: 'all', label: 'All' },
  { id: 'synergy', label: 'Synergy', icon: 'lorc/linked-rings' },
  { id: 'hasEvo', label: 'Has Evolution', icon: 'lorc/crystal-shine' },
  { id: 'equipped', label: 'Equipped' },
  { id: 'lv2plus', label: 'Level 2+' },
];

const SORT_MODES: { id: ArmorySortMode; label: string }[] = [
  { id: 'shelves', label: 'Shelves' },
  { id: 'synergy', label: 'Synergy First' },
  { id: 'level', label: 'Highest Level' },
  { id: 'az', label: 'A–Z' },
];

const DOUBLE_TAP_MS = 400;

const Camp: React.FC<Props> = ({
  save,
  history = NO_BATTLES,
  onChange,
  onRateBattle,
  onClose,
  initialTab,
  initialBountyId,
  returnLevel,
  onReturnToLevel,
  onTestLoadout,
  onSaveRestored,
  onReplayWalkthrough,
}) => {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { openStyleStore, getLoadout } = useWardrobe();
  /** The open section; null is the menu */
  const [tab, setTab] = useState<CampTab | null>(initialTab ?? null);
  /** Deep-linked bounty ID from WeaponExplainer's locked evolution card */
  const [highlightBountyId, setHighlightBountyId] = useState<string | null>(initialBountyId ?? null);
  /** Inline tooltip shown when tapping a dashed W1 / W2 / SHOP locked belt slot */
  const [lockedSlotTip, setLockedSlotTip] = useState<BeltSlotDescriptor | null>(null);
  /** [UI-21] Global SettingsSheet (Music, SFX, Haptics, visuals, Text Size, keys, backup…) */
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [treeFighter, setTreeFighter] = useState<CharacterName | null>(null);
  const [reactions, setReactions] = useState<Partial<Record<CharacterName, FighterReactionEvent>>>({});
  const [armoryTapCounts, setArmoryTapCounts] = useState<Record<string, number>>({});
  const [slotsFullNote, setSlotsFullNote] = useState<'charms' | null>(null);
  const [slotsFullSeq, setSlotsFullSeq] = useState(0);
  /** The Armory weapon tapped last: explained in full under the slots */
  const [armoryFocus, setArmoryFocus] = useState<string | null>(null);
  /** [GP-21] Armory filter, search, sort, belt swap selection, Auto-Equip undo, and 3 Presets */
  const [quickFilter, setQuickFilter] = useState<ArmoryQuickFilter>('all');
  const [selectedSynergies, setSelectedSynergies] = useState<SynergyFilterToken[]>([]);
  const [synergyMatchMode, setSynergyMatchMode] = useState<SynergyMatchMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<ArmorySortMode>('shelves');
  /** Frozen belt snapshot so inspecting or equipping never shuffles tiles out from under you */
  const [sortAnchorCharms, setSortAnchorCharms] = useState<string[]>(() => equippedCharms(save));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [autoUndo, setAutoUndo] = useState<{ prevSave: AdventureSave; summary: string } | null>(null);
  const [presets, setPresets] = useState<(LoadoutPreset | null)[]>(() => loadLoadoutPresets());
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const reactionSeq = useRef(0);
  const lastArmoryTapRef = useRef<{ id: string; at: number } | null>(null);
  const campScrollRef = useRef<ScrollView | null>(null);
  const dockScrollRef = useRef<ScrollView | null>(null);
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const seenSpotlightIds = spotlight?.persisted.seenIds;
  const hasAnyUnlockedEvo = (save.unlockedWeaponEvolutions?.length ?? 0) > 0;
  const workshopTourPending = Boolean(seenSpotlightIds && !seenSpotlightIds.includes('adv_workshop_upgrades'));

  useEffect(() => {
    if (!triggerTour || treeFighter) return;
    const t = setTimeout(() => {
      if (tab === null) {
        triggerTour('adv_camp_hub', { speaker: save.selectedFighter });
      } else if (tab === 'armory' && save.armory.length > 0) {
        triggerTour('adv_armory_and_evolutions', { speaker: save.selectedFighter });
      } else if (tab === 'workshop' && save.workshopUnlocked) {
        triggerTour('adv_workshop_upgrades', { speaker: save.selectedFighter });
      }
    }, 320);
    return () => clearTimeout(t);
  }, [triggerTour, tab, treeFighter, save.selectedFighter, save.armory.length, save.workshopUnlocked]);

  // Crisp vertical section transition across Camp menu ↔ sections ↔ SkillTree (exitMs(MS.feedback) + MS.feedback = 199ms, 0px horizontal drift)
  const viewTransition = useScreenTransition({
    enterOnMount: false,
    axis: 'y',
    durationMs: MS.feedback,
  });

  // Horizontal refusal shake when player tries to equip past max weapon slots
  const slotsShakeX = useSharedValue(0);
  useEffect(() => {
    if (slotsFullSeq === 0 || reducedMotion) {
      slotsShakeX.value = 0;
      return;
    }
    const legs = geometricShakeKeyframes(10, 4, SHAKE.decay, -1);
    slotsShakeX.value = withSequence(
      ...legs.map((v, idx) =>
        withTiming(v, {
          duration: idx === 0 ? SHAKE.firstLegMs : idx === legs.length - 1 ? SHAKE.settleMs : SHAKE.legMs,
          easing: EASE.ui,
        })
      )
    );
  }, [slotsFullSeq, reducedMotion, slotsShakeX]);
  useEffect(() => () => cancelAnimation(slotsShakeX), [slotsShakeX]);
  const slotsShakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slotsShakeX.value }],
  }));

  useEffect(() => {
    setTab(initialTab ?? null);
  }, [initialTab]);

  useEffect(() => {
    setHighlightBountyId(initialBountyId ?? null);
  }, [initialBountyId]);

  // [AU-20]: Cozy campfire vibes + harp + pizz in Camp; stop cleanly on unmount if still on camp
  useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') {
      band.playScreenMusic('camp');
    }
    return () => {
      if (typeof band?.stop === 'function' && band.current === 'camp') {
        band.stop();
      }
    };
  }, []);

  const open = (next: CampTab | null) => {
    const dir = next === null ? -1 : 1;
    viewTransition.go(() => {
      setTab(next);
      setTreeFighter(null);
      setSlotsFullNote(null);
      setSelectedSlot(null);
      setLockedSlotTip(null);
      if (next === 'armory') {
        setSortAnchorCharms(equippedCharms(save));
        lastArmoryTapRef.current = null;
      }
    }, dir);
  };

  const openSkillTree = (name: CharacterName) => {
    viewTransition.go(() => setTreeFighter(name), 1);
  };

  const closeSkillTree = () => {
    viewTransition.go(() => setTreeFighter(null), -1);
  };

  const fireFighterReaction = (name: CharacterName, type: FighterReactionType) => {
    reactionSeq.current += 1;
    setReactions(prev => ({ ...prev, [name]: { type, id: reactionSeq.current } }));
  };

  const totalRefundable = refundableCoins(save);
  const charms = equippedCharms(save);
  const slots = charmSlots(save);
  const builds = weaponBuilds(save);
  const unlockedUpgrades = getUnlockedUpgrades(save);
  const loadoutUpgrades = unlockedUpgrades.filter(u => LOADOUT_UPGRADES.includes(u.id));
  const mechanicUpgrades = unlockedUpgrades.filter(u => !LOADOUT_UPGRADES.includes(u.id));
  const buildTheme = useMemo(
    () => deriveBuildTheme(charms, 0),
    [charms]
  );

  const filteredArmoryMatches = useMemo(
    () =>
      filterAndSortArmoryDetailed(
        { ...save, charms: sortAnchorCharms },
        {
          quick: quickFilter,
          synergyFilters: selectedSynergies,
          synergyMatchMode,
          query: searchQuery,
          sort: sortMode,
        }
      ),
    [save, sortAnchorCharms, quickFilter, selectedSynergies, synergyMatchMode, searchQuery, sortMode]
  );

  const filteredArmory = useMemo(
    () => filteredArmoryMatches.map(m => m.weapon),
    [filteredArmoryMatches]
  );

  const activeFilterAttrs = useMemo<ReadonlySet<SynergyAttrId> | undefined>(
    () => (selectedSynergies.length > 0 ? new Set(expandFilterGroups(selectedSynergies)) : undefined),
    [selectedSynergies]
  );

  const filterMatchByWeapon = useMemo(() => {
    const map = new Map<string, { baseMatches: boolean; matchingEvoIds: ReadonlySet<string> }>();
    if (selectedSynergies.length === 0) return map;
    for (const m of filteredArmoryMatches) {
      map.set(m.weapon.id, {
        baseMatches: m.baseMatches,
        matchingEvoIds: new Set(m.matchingEvoIds),
      });
    }
    return map;
  }, [filteredArmoryMatches, selectedSynergies.length]);

  const expandedTraitGroups = useMemo(
    () => SYNERGY_FILTER_GROUPS.filter(g => g.expandable && isSynergyGroupActive(selectedSynergies, g.id)),
    [selectedSynergies]
  );

  const handlePressSynergyTag = (attr: SynergyAttrId) => {
    setSelectedSynergies([attr]);
    setQuickFilter('all');
    setSearchQuery('');
    refreshSortOrder();
    campScrollRef.current?.scrollTo({ y: 0, animated: !reducedMotion });
  };

  const sortOrderStale =
    (sortMode === 'synergy' || quickFilter === 'synergy' || quickFilter === 'equipped') &&
    charms.join(',') !== sortAnchorCharms.join(',');

  const refreshSortOrder = (nextCharms: readonly string[] = charms) => {
    setSortAnchorCharms([...nextCharms]);
  };

  const beltSlots = useMemo(() => buildBeltSlotDescriptors(save), [save]);
  const beltSynergyLinks = useMemo(() => summarizeBeltSynergiesWithOrder(charms), [charms]);

  const understudyIdx = charms.indexOf(UNDERSTUDY_ID);
  const understudyTarget = understudyIdx > 0 ? getArmoryWeapon(charms[understudyIdx - 1], builds) : null;

  /** [UI-20] Concise 1-line "Next goal" callout on the Camp hub. */
  const nextGoal = useMemo(() => {
    if (readyMapKeys(save).length > 0) {
      return 'Next goal: Tap the Golden Key on the map to rescue a new fighter!';
    }
    const freeStars = availableStars(save, save.selectedFighter);
    if (freeStars > 0) {
      return `Next goal: Spend ${freeStars}★ on ${save.selectedFighter}'s Skill Tree.`;
    }
    if (charms.length < Math.min(slots, save.armory.length)) {
      return `Next goal: Fill your open weapon belt slot (${charms.length}/${slots} equipped).`;
    }
    if (save.workshopUnlocked && totalRefundable === 0 && save.coins >= 60) {
      return `Next goal: Spend ${save.coins}¢ in the Workshop (100% refundable anytime).`;
    }
    if (returnLevel) {
      return `Next goal: Tune your build and jump back into ${returnLevel.id} ${returnLevel.name}.`;
    }
    return 'Next goal: Build Synergy belts and complete Weapon Bounties to unlock Evolutions!';
  }, [save, charms.length, slots, totalRefundable, returnLevel]);

  const handleSlotTap = (idx: number) => {
    const id = charms[idx];
    if (!id) {
      setSelectedSlot(null);
      return;
    }
    sfx('click');
    setSelectedSlot(idx);
    setArmoryFocus(id);
  };

  const handleToggleEquipArmory = (weaponId: string) => {
    const equipped = charms.includes(weaponId);
    if (!equipped && charms.length >= slots) {
      sfx('back');
      setSlotsFullNote('charms');
      setSlotsFullSeq(n => n + 1);
      return;
    }
    if (!equipped) {
      band.audition(weaponId);
    } else {
      sfx('back');
    }
    setSlotsFullNote(null);
    setSelectedSlot(null);
    onChange(toggleCharm(save, weaponId));
  };

  const handleSwapIntoSlot = (slotIdx: number, newWeaponId: string) => {
    const oldId = charms[slotIdx];
    if (!oldId || oldId === newWeaponId || charms.includes(newWeaponId)) return;
    band.audition(newWeaponId);
    const nextCharms = [...charms];
    nextCharms[slotIdx] = newWeaponId;
    setSlotsFullNote(null);
    setSelectedSlot(slotIdx);
    setArmoryFocus(newWeaponId);
    onChange({ ...save, charms: nextCharms });
  };

  const handleNudgeSlot = (from: number, to: number) => {
    if (to < 0 || to >= charms.length) return;
    sfx('click');
    onChange(reorderCharmSlots(save, from, to));
    setSelectedSlot(to);
  };

  const handleAutoEquip = () => {
    const prevSave = save;
    const result = autoBuildLoadout(save, returnLevel);
    sfx('confirm');
    setAutoUndo({ prevSave, summary: result.summary });
    setSelectedSlot(null);
    refreshSortOrder(result.save.charms);
    onChange(result.save);
  };

  const handleSavePreset = (slot: 0 | 1 | 2) => {
    sfx('confirm');
    const updated = saveLoadoutPreset(slot, save, DEFAULT_PRESET_NAMES[slot]);
    setPresets(updated);
    setPresetNotice(`Saved "${DEFAULT_PRESET_NAMES[slot]}" (${charms.length} weapons)`);
  };

  const handleLoadPreset = (slot: 0 | 1 | 2) => {
    const p = presets[slot];
    if (!p) {
      handleSavePreset(slot);
      return;
    }
    sfx('confirm');
    const nextSave = applyLoadoutPreset(save, p);
    refreshSortOrder(nextSave.charms);
    onChange(nextSave);
    setPresetNotice(`Loaded "${p.name}"`);
    setSelectedSlot(null);
  };

  const totalWorkshopCards = loadoutUpgrades.length + mechanicUpgrades.length + save.armory.length;
  const firstBuyableUpgradeId = useMemo(
    () =>
      [...loadoutUpgrades, ...mechanicUpgrades].find(u => canBuyUpgrade(save, u.id))?.id ?? null,
    [loadoutUpgrades, mechanicUpgrades, save]
  );

  const firstArmoryWeaponId = useMemo(() => {
    const withEvo = filteredArmory.find(w => unlockedEvolutionsForWeapon(save, w.id).length > 0);
    return (withEvo ?? filteredArmory[0])?.id ?? null;
  }, [filteredArmory, save]);

  const renderUpgrade = (u: UpgradeDef, staggerIndex: number) => {
    const tier = upgradeTier(save, u.id);
    const cost = upgradeCost(save, u.id);
    const spent = upgradeSpentCoins(save, u.id);
    const isSpotlightFirstBuy = u.id === firstBuyableUpgradeId;
    return (
      <PopIn key={u.id} delay={staggerDelay(staggerIndex, Math.max(1, totalWorkshopCards), STAGGER.card)} style={st.upgrade}>
        <View testID={`camp-upgrade-${u.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <View style={st.portrait}><Icon name={u.icon} size={30} color={INK} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={st.fighterName}>{u.id === 'charm_belt' ? 'Weapon Belt' : u.name}</Text>
            <Text style={st.fighterBlurb}>{tier > 0 ? `Now: ${u.description(tier)}` : u.description(1)}</Text>
            {tier > 0 && cost !== null && <Text style={st.nextTier}>Next: {u.description(tier + 1)}</Text>}
            <View style={{ flexDirection: 'row', gap: 3, marginTop: 2 }}>
              {u.costs.map((_, i) => <AnimatedPip key={i} filled={i < tier} style={st.tierPip} reduced={reducedMotion} />)}
            </View>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            {cost !== null ? (
              <SpotlightTarget id="workshop:first-buyable" enabled={isSpotlightFirstBuy} scrollRef={campScrollRef}>
                <Btn
                  small
                  testID={`camp-buy-upgrade-${u.id}`}
                  label={`${cost}¢`}
                  icon="lorc/crown-coin"
                  disabled={!canBuyUpgrade(save, u.id)}
                  onPress={() => {
                    sfx('unlock');
                    if (isSpotlightFirstBuy) spotlight?.notifyTargetActivated('workshop:first-buyable');
                    onChange(buyUpgrade(save, u.id));
                  }}
                />
              </SpotlightTarget>
            ) : (
              <Text style={st.maxed}>MAX</Text>
            )}
            {spent > 0 && (
              <TouchableOpacity
                testID={`camp-refund-upgrade-${u.id}`}
                onPress={() => { sfx('coin'); onChange(refundUpgrade(save, u.id)); }}
                style={st.refundChip}
                activeOpacity={0.85}
              >
                <Icon name="lorc/recycle" size={12} color={INK} />
                <Text style={st.refundChipText}>+{spent}¢</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </PopIn>
    );
  };

  const renderArmoryTile = (w: Weapon, idx: number, count: number) => {
    const slot = charms.indexOf(w.id);
    const equipped = slot >= 0;
    const isViewing = armoryFocus === w.id;
    const wLevel = weaponLevel(save, w.id);
    const shown = equipped ? charmWeapons(charms, builds)[slot] : getArmoryWeapon(w.id, builds);
    const overlap = !equipped && charms.length > 0 ? beltSynergyOverlapWithOrder(w.id, charms) : [];
    const topOverlapMeta = overlap.length > 0 ? getSynergyAttrMeta(overlap[0]) : null;
    const unlockedEvoCount = unlockedEvolutionsForWeapon(save, w.id).length;
    const matchedEvoCount = filterMatchByWeapon.get(w.id)?.matchingEvoIds.size ?? 0;
    const isSpotlightArmoryWeapon = w.id === firstArmoryWeaponId;
    return (
      <PopIn key={w.id} delay={staggerDelay(idx, Math.max(1, count), STAGGER.card)}>
        <SpotlightTarget id="armory:first-weapon" enabled={isSpotlightArmoryWeapon} scrollRef={campScrollRef}>
        <TouchableOpacity
          testID={`camp-armory-${w.id}`}
          onPress={() => {
            const now = Date.now();
            const isDoubleTap =
              lastArmoryTapRef.current !== null &&
              lastArmoryTapRef.current.id === w.id &&
              now - lastArmoryTapRef.current.at <= DOUBLE_TAP_MS;

            setArmoryTapCounts(prev => ({ ...prev, [w.id]: (prev[w.id] ?? 0) + 1 }));
            setArmoryFocus(w.id);
            setLockedSlotTip(null);
            setSelectedSlot(slot >= 0 ? slot : null);
            if (isSpotlightArmoryWeapon) {
              spotlight?.notifyTargetActivated('armory:first-weapon');
            }

            if (isDoubleTap) {
              lastArmoryTapRef.current = null;
              handleToggleEquipArmory(w.id);
            } else {
              lastArmoryTapRef.current = { id: w.id, at: now };
              sfx('click');
            }
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{ selected: equipped }}
          accessibilityLabel={`${w.name}${equipped ? `, equipped in slot ${slot + 1}` : ''}${isViewing ? ', viewing details' : ''}. Tap to inspect, double-tap to ${equipped ? 'unequip' : 'equip'}`}
          style={[
            st.armoryItem,
            equipped && st.armoryItemEquipped,
            isViewing && !equipped && st.armoryItemViewing,
            isViewing && equipped && st.armoryItemViewingEquipped,
          ]}
        >
          {equipped && (
            <View style={st.armoryEquippedBadge} testID={`camp-armory-equipped-${w.id}`}>
              <Text style={st.armoryEquippedBadgeText}>✓ {slot + 1}</Text>
            </View>
          )}
          <WeaponAvatar weapon={w} size={36} triggerKey={armoryTapCounts[w.id]} />
          <Text style={st.armoryName} numberOfLines={1}>{w.name}{weaponLevelSuffix(wLevel)}</Text>
          <View style={st.tileMetaRow}>
            <Text style={[st.armoryRarity, { color: TONE.spent }]}>{equipped ? `slot ${slot + 1}` : `Level ${wLevel}`}</Text>
            {unlockedEvoCount > 0 && (
              <View
                style={st.evoPips}
                accessibilityLabel={`${unlockedEvoCount} evolution${unlockedEvoCount === 1 ? '' : 's'} unlocked`}
              >
                {Array.from({ length: unlockedEvoCount }, (_, pip) => (
                  <View key={pip} style={[st.evoPipDot, st.evoPipDotOn]} />
                ))}
              </View>
            )}
          </View>
          {matchedEvoCount > 0 ? (
            <View style={st.evoFilterTileBadge} testID={`camp-armory-evo-match-${w.id}`}>
              <Icon name="lorc/crystal-shine" size={9} color={COLORS.canvasWhite} noShadow />
              <Text style={st.evoFilterTileText} numberOfLines={1}>
                {matchedEvoCount === 1 ? 'Evo Match' : `${matchedEvoCount} Evo Matches`}
              </Text>
            </View>
          ) : topOverlapMeta ? (
            <View style={[st.synergyMatchBadge, { backgroundColor: topOverlapMeta.paleBg, borderColor: topOverlapMeta.color }]}>
              <Icon name={topOverlapMeta.icon} size={9} color={topOverlapMeta.color} noShadow />
              <Text style={st.synergyMatchText} numberOfLines={1}>
                {overlap.length > 1 ? `${topOverlapMeta.label} +${overlap.length - 1}` : topOverlapMeta.label}
              </Text>
            </View>
          ) : null}
          <Text style={st.armoryDesc} numberOfLines={3}>{shown?.shortDescription}</Text>
          {isViewing && (
            <View style={[st.armoryViewingPill, equipped && st.armoryViewingPillEquipped]} testID={`camp-armory-viewing-${w.id}`}>
              <Text style={[st.armoryViewingPillText, equipped && st.armoryViewingPillTextEquipped]}>VIEWING</Text>
            </View>
          )}
        </TouchableOpacity>
        </SpotlightTarget>
      </PopIn>
    );
  };

  const battles = summarize(history);
  const statusOf = (id: CampTab): SectionStatus => {
    switch (id) {
      case 'fighters':
        return { sub: `${save.selectedFighter} · ${availableStars(save, save.selectedFighter)}★ to spend on skills`, badge: hasUnspentStars(save) };
      case 'armory':
        return {
          sub: save.armory.length === 0 ? 'No weapons yet. Some stars unlock one.' : `${charms.length}/${slots} weapons equipped · ${save.armory.length} unlocked`,
          badge: charms.length < Math.min(slots, save.armory.length),
        };
      case 'workshop':
        return save.workshopUnlocked
          ? {
              sub: totalRefundable > 0 ? `Upgrades and weapon tuning · ${totalRefundable}¢ invested` : 'Upgrades and weapon tuning',
              badge: totalRefundable === 0 && save.coins >= 60,
            }
          : { sub: `${unlockHint({ kind: 'feature', id: 'workshop' }, save) ?? 'Keep playing'} to open`, locked: true };
      case 'bounties':
        return save.bountiesUnlocked
          ? {
              sub: `${save.completedBounties.length}/${BOUNTIES.length} completed`,
              badge: BOUNTIES.some(
                b =>
                  isBountyUnlocked(save, b) &&
                  !save.completedBounties.includes(b.id) &&
                  b.progress(save) / b.target >= 0.75
              ),
            }
          : { sub: `${unlockHint({ kind: 'feature', id: 'bounties' }, save) ?? 'Keep playing'} to open`, locked: true };
      case 'history':
        return { sub: battles.battles === 0 ? 'No battles yet' : `${battles.battles} ${battles.battles === 1 ? 'battle' : 'battles'} · best ${battles.bestDpm.toLocaleString()} damage / min` };
    }
  };

  // Bounties bring their own screen; its back button returns to the menu
  if (tab === 'bounties') {
    const bountyExtraProps = {
      highlightBountyId: highlightBountyId ?? undefined,
      onEquipWeapon: (wId: string) => onChange(equipCharm(save, wId)),
      onSwapWeapon: (replaceId: string, withId: string) => onChange(swapCharm(save, replaceId, withId)),
      onJumpToArmory: (wId: string) => {
        setHighlightBountyId(null);
        setArmoryFocus(wId);
        open('armory');
      },
    } as Record<string, unknown>;
    return (
      <View style={[st.root, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        <Animated.View style={[{ flex: 1 }, viewTransition.style]} pointerEvents={viewTransition.leaving ? 'none' : 'auto'}>
          <BountyBoard
            save={save}
            onClose={() => {
              setHighlightBountyId(null);
              open(null);
            }}
            backLabel="Back to camp"
            {...bountyExtraProps}
          />
        </Animated.View>
      </View>
    );
  }

  const section = SECTIONS.find(x => x.id === tab);
  const practiceUnlocked = (save.stars['1-4'] ?? 0) >= 1 || save.seenMechanics.includes('practice');
  const showTestLoadoutBtn = Boolean(onTestLoadout) && practiceUnlocked && (tab === null || LOADOUT_TABS.has(tab));
  const sectionRows = SECTIONS.map(x => ({ ...x, status: statusOf(x.id) }));
  const unlockedSections = sectionRows.filter(x => !x.status.locked);
  const lockedSections = sectionRows.filter(x => x.status.locked);

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <Animated.View style={[{ flex: 1 }, viewTransition.style]} pointerEvents={viewTransition.leaving ? 'none' : 'auto'}>
      <View style={st.top}>
        <TouchableOpacity
          onPress={() => { sfx('back'); if (tab) open(null); else onClose(); }}
          style={st.back}
          accessibilityLabel={tab ? 'Back to camp' : 'Back to map'}
        >
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        {!showTestLoadoutBtn && (
          <Icon name={section?.icon ?? 'lorc/campfire'} size={20} color={section ? INK : COLORS.impactOrange} />
        )}
        <Text style={st.title} numberOfLines={1}>{(section?.title ?? 'Camp').toUpperCase()}</Text>
        {showTestLoadoutBtn && (
          <TouchableOpacity
            testID="camp-test-loadout"
            onPress={() => { sfx('confirm'); onTestLoadout?.(tab); }}
            style={st.testLoadoutBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Practice in Training Arena"
          >
            <Icon name="lorc/target-dummy" size={13} color={INK} />
            <Text style={st.testLoadoutText} numberOfLines={1}>Practice</Text>
          </TouchableOpacity>
        )}
        {/* Only show ? tour replay on screens that actually own a Spotlight tour */}
        {!treeFighter && tab !== 'fighters' && tab !== 'history' && (
          <SpotlightHelpButton
            tourId={
              tab === 'armory'
                ? 'adv_armory_and_evolutions'
                : tab === 'workshop'
                  ? 'adv_workshop_upgrades'
                  : 'adv_camp_hub'
            }
            compact
            testID="camp-help-btn"
          />
        )}
        {tab === 'fighters' || !save.coinsUnlocked ? (
          <StarPool save={save} testID="camp-stars" />
        ) : (
          <SpotlightTarget id="workshop:coins" enabled={tab === 'workshop'}>
            <CoinPill coins={save.coins} />
          </SpotlightTarget>
        )}
      </View>

      {totalRefundable > 0 && tab === 'workshop' && save.workshopUnlocked && (
        <View style={st.refundBanner}>
          <View style={{ flex: 1 }}>
            <Text style={st.refundBannerTitle}>Free Refunds Anytime</Text>
            <Text style={st.refundBannerSub}>Experiment freely — get every spent coin back anytime.</Text>
          </View>
          <TouchableOpacity
            testID="camp-refund-all"
            onPress={() => { sfx('coin'); onChange(refundAllCamp(save)); }}
            style={st.refundAllBtn}
            activeOpacity={0.85}
          >
            <Icon name="lorc/recycle" size={15} color={INK} />
            <Text style={st.refundAllText}>Refund All (+{totalRefundable}¢)</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView ref={campScrollRef} contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 24 }]}>
        {tab === null && (
          <>
            {/* [UI-20] Subtle 1-line "Next goal" callout on Camp hub */}
            <View style={st.nextGoalBanner} testID="camp-next-goal">
              <Icon name="lorc/compass" size={16} color={COLORS.actionYellow} />
              <Text style={st.nextGoalText} numberOfLines={2}>{nextGoal}</Text>
            </View>

            {unlockedSections.map((x, idx) => {
              const tabTargetId =
                x.id === 'fighters'
                  ? 'camp:tab-fighters'
                  : x.id === 'armory'
                    ? 'camp:tab-armory'
                    : x.id === 'workshop'
                      ? 'camp:tab-workshop'
                      : x.id === 'bounties'
                        ? 'camp:tab-bounties'
                        : null;
              return (
                <PopIn key={x.id} delay={staggerDelay(idx, unlockedSections.length, STAGGER.card)}>
                  <SpotlightTarget id={tabTargetId} scrollRef={campScrollRef}>
                    <CampMenuRow
                      id={x.id}
                      title={x.title}
                      icon={x.icon}
                      status={x.status}
                      reduced={reducedMotion}
                      onPress={() => {
                        sfx('click');
                        if (tabTargetId) spotlight?.notifyTargetActivated(tabTargetId);
                        open(x.id);
                      }}
                    />
                  </SpotlightTarget>
                </PopIn>
              );
            })}

            <TouchableOpacity
              testID="camp-open-style-store"
              onPress={() => {
                sfx('confirm');
                openStyleStore(save.selectedFighter);
              }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Open Free Style Store for ${save.selectedFighter}`}
              style={[st.menuRow, st.styleStoreRow]}
            >
              <View style={[st.menuIcon, st.styleStoreIcon]}>
                <Icon name="delapouite/jester-hat" size={28} color={INK} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={st.styleTitleRow}>
                  <Text style={st.menuTitle}>Style Store</Text>
                  <View style={st.freePill}>
                    <Text style={st.freePillText}>FREE</Text>
                  </View>
                </View>
                <Text style={st.menuSub} numberOfLines={2}>
                  Hats, shades, outfits, capes &amp; emotes for all 6 fighters
                </Text>
              </View>
              <Text style={st.menuChevron}>›</Text>
            </TouchableOpacity>

            {lockedSections.length > 0 && (
              <View style={st.lockedFooter}>
                <Text style={st.lockedFooterTitle}>UNLOCKS AS YOU PLAY</Text>
                {lockedSections.map(x => (
                  <CampMenuRow
                    key={x.id}
                    id={x.id}
                    title={x.title}
                    icon={x.icon}
                    status={x.status}
                    reduced={reducedMotion}
                    onPress={() => { sfx('click'); open(x.id); }}
                  />
                ))}
              </View>
            )}

            <Text style={st.sectionLabel}>QUICK SETTINGS</Text>
            <View style={st.settings}>
              <Btn
                testID="camp-open-settings"
                small
                variant="secondary"
                icon="lorc/gear-hammer"
                label="Settings"
                onPress={() => { sfx('click'); setSettingsOpen(true); }}
                style={st.settingsBtn}
              />
              {/* A device that asks for reduced motion keeps effects off */}
              {!reducedMotion && (
                <Btn
                  testID="camp-toggle-effects"
                  small
                  variant="secondary"
                  icon="lorc/bright-explosion"
                  label={save.effectsOn ? 'Effects: on' : 'Effects: off'}
                  onPress={() => {
                    sfx('click');
                    const next = !save.effectsOn;
                    FightEffectsStorage.set(next);
                    onChange({ ...save, effectsOn: next });
                  }}
                  style={{ flex: 1 }}
                />
              )}
            </View>
            {!reducedMotion && (
              <Text style={st.blurb}>
                {save.effectsOn ? 'Effects on: the fight clock waits while they play.' : 'Effects off: numbers only, and the clock never waits.'}
              </Text>
            )}
          </>
        )}

        {tab === 'history' && <BattleHistory history={history} save={save} onRateBattle={onRateBattle} />}

        {tab === 'fighters' && treeFighter && (
          <SkillTree save={save} fighter={treeFighter} onChange={onChange} onBack={closeSkillTree} scrollRef={campScrollRef} />
        )}

        {tab === 'fighters' && !treeFighter && (
          <>
            <Text style={st.blurb}>Every fighter plays by two passives. Spend stars in their skill trees up to each fighter’s Skill Limit (65% of tree capacity), with paired Big Upgrades to choose between. Every fighter gets their own pool of your earned stars, and refunds are 100% free anytime.</Text>
            {readyMapKeys(save).length > 0 && (
              <TouchableOpacity
                testID="camp-key-ready-banner"
                onPress={onClose}
                activeOpacity={0.85}
                style={st.keyReadyBanner}
              >
                <GoldenKeyArt size={26} />
                <View style={{ flex: 1 }}>
                  <Text style={st.keyReadyTitle}>Golden Key Ready on the Map!</Text>
                  <Text style={st.keyReadySub}>Head back to the map and tap the Golden Key to free any caged friend.</Text>
                </View>
              </TouchableOpacity>
            )}
            {FIGHTERS.map((f, fIdx) => {
              const unlocked = save.unlockedFighters.includes(f.name);
              const selected = save.selectedFighter === f.name;
              const spent = fighterStarsSpent(save, f.name);
              return (
                <PopIn
                  key={f.name}
                  delay={staggerDelay(fIdx, FIGHTERS.length, STAGGER.card)}
                  style={[st.fighter, !unlocked && { opacity: 0.55 }, selected && { borderColor: COLORS.deepOnyx, backgroundColor: TONE.selected }]}
                >
                  <View testID={`camp-fighter-${f.name}`} style={{ gap: 8 }}>
                    <View style={st.fighterHead}>
                      {unlocked ? (
                        <View style={{ position: 'relative' }}>
                          {selected && (
                            <FighterBuildAura
                              theme={buildTheme}
                              size={50}
                              quiet={!save.effectsOn}
                              testID="camp-fighter-build-aura"
                            />
                          )}
                          <FighterAvatar
                            testID={`camp-fighter-avatar-${f.name}`}
                            character={f.name}
                            size={50}
                            mood="idle"
                            reaction={reactions[f.name] ?? null}
                            animate={selected || Boolean(reactions[f.name])}
                            framed
                            interactive
                          />
                        </View>
                      ) : (
                        <View style={st.portrait}><Icon name="lorc/padlock" size={30} color={INK} /></View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={st.fighterName}>{unlocked ? f.name : 'Caged Friend'}</Text>
                        <Text style={st.fighterBlurb}>
                          {unlocked ? f.blurb : `${unlockHint({ kind: 'fighter', id: f.name }, save) ?? 'Find a Golden Key on the map to free this friend.'}`}
                        </Text>
                      </View>
                      {unlocked && !selected && (
                        <Btn
                          small
                          variant="secondary"
                          label="Use"
                          onPress={() => {
                            sfx('confirm');
                            fireFighterReaction(f.name, 'joy');
                            onChange({ ...save, selectedFighter: f.name });
                          }}
                        />
                      )}
                      {selected && <View style={st.usingTag}><Text style={st.usingText}>USING</Text></View>}
                    </View>
                    {unlocked && (
                      <>
                        <FighterPassivesList fighter={f.name} itemTestIdPrefix="camp-passive" />
                        <View style={st.fighterActionRow}>
                          <TouchableOpacity
                            testID={`camp-open-tree-${f.name}`}
                            onPress={() => { sfx('confirm'); fireFighterReaction(f.name, 'powerup'); openSkillTree(f.name); }}
                            style={[st.treeBtn, { flex: 1 }]}
                            activeOpacity={0.85}
                          >
                            <Icon name="lorc/tree-branch" size={16} color={INK} />
                            <Text style={st.treeBtnText}>Skill tree</Text>
                            <Text style={st.treeBtnSub}>{`${availableStars(save, f.name)}★ left`}{spent > 0 ? ` · ${spent}★ spent` : ''}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            testID={`camp-style-${f.name}`}
                            onPress={() => { sfx('click'); openStyleStore(f.name); }}
                            style={st.styleBtn}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Open Free Style Store for ${f.name}`}
                          >
                            <Icon name="delapouite/jester-hat" size={16} color={INK} />
                            <Text style={st.styleBtnText}>Style</Text>
                            <View style={st.freePill}>
                              <Text style={st.freePillText}>
                                {countEquippedCosmetics(getLoadout(f.name)) > 0
                                  ? `${countEquippedCosmetics(getLoadout(f.name))}`
                                  : 'FREE'}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        </View>
                      </>
                    )}
                  </View>
                </PopIn>
              );
            })}
          </>
        )}

        {tab === 'workshop' && (
          !save.workshopUnlocked ? (
            <View testID="camp-workshop-locked" style={st.lockedWorkshop}>
              <View style={st.portrait}><Icon name="lorc/padlock" size={30} color={INK} /></View>
              <Text style={st.fighterName}>Workshop Locked</Text>
              <Text style={[st.fighterBlurb, { textAlign: 'center' }]}>
                {unlockHint({ kind: 'feature', id: 'workshop' }, save)} to unlock the ability to upgrade your unlocked mechanics and tune your Armory weapons!
              </Text>
            </View>
          ) : (
            <>
              {totalRefundable === 0 && save.coins >= 60 && !workshopTourPending && (
                <CompanionBubble
                  testID="camp-workshop-welcome"
                  character={save.selectedFighter}
                  mood="victory"
                  text={`${companionVoice(save.selectedFighter).cheer} Spend coins on upgrades or weapon tuning — every coin refunds 100% anytime!`}
                />
              )}
              <Text style={st.blurb}>
                Upgrade your weapon belt, any mechanic you have met, and tune your Armory weapons. Refundable at 100% value anytime.
              </Text>

              {loadoutUpgrades.length > 0 && (
                <>
                  <Text style={st.sectionLabel}>WEAPON BELT &amp; SLOTS</Text>
                  <Text style={st.slotLine}>
                    Weapon slots {slots}/6 (World 1 &amp; World 2 Bosses + 1 Workshop)
                  </Text>
                  {loadoutUpgrades.map((u, idx) => renderUpgrade(u, idx))}
                </>
              )}

              <Text style={st.sectionLabel}>MECHANIC UPGRADES</Text>
              {mechanicUpgrades.length === 0 ? (
                <Text style={st.blurb}>Play further in the campaign to unlock mechanics to upgrade.</Text>
              ) : (
                mechanicUpgrades.map((u, idx) => renderUpgrade(u, loadoutUpgrades.length + idx))
              )}

              <Text style={st.sectionLabel}>WEAPON TUNING</Text>
              <Text style={st.blurb}>
                Weapons level up when you find them again in the world (repeat star and bounty rewards): every number gets a flat boost. Tuning multiplies one number on top.
              </Text>
              {save.armory.length === 0 ? (
                <Text style={st.blurb}>Unlock weapons in your Armory to tune them here.</Text>
              ) : (
                armoryWeapons(save).map((base, idx) => {
                  const build = weaponBuild(save, base.id);
                  const w = getArmoryWeapon(base.id, { [base.id]: build }) ?? base;
                  const level = weaponLevel(save, base.id);
                  const inWorld = weaponLevelsInWorld(base.id);
                  const spent = tuningSpent(save, base.id);
                  return (
                    <PopIn
                      key={base.id}
                      delay={staggerDelay(loadoutUpgrades.length + mechanicUpgrades.length + idx, Math.max(1, totalWorkshopCards), STAGGER.card)}
                      style={[st.upgrade, { flexDirection: 'column', alignItems: 'stretch' }]}
                    >
                      <SpotlightTarget
                        id="workshop:weapon-tuning"
                        enabled={idx === 0}
                        scrollRef={campScrollRef}
                      >
                      <View testID={`camp-weapon-upgrade-${base.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={st.portrait}>
                          <WeaponAvatar weapon={w} size={34} interactive />
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={st.fighterName}>{w.name} · Level {level}</Text>
                          <View style={{ flexDirection: 'row', gap: 3 }} accessibilityLabel={`Level ${level} of ${MAX_WEAPON_LEVEL}`}>
                            {Array.from({ length: MAX_WEAPON_LEVEL }).map((_, i) => (
                              <AnimatedPip
                                key={i}
                                filled={i < level}
                                style={[st.tierPip, i >= inWorld && st.tierPipAbsent]}
                                reduced={reducedMotion}
                              />
                            ))}
                          </View>
                          <Text style={st.fighterBlurb}>
                            {level < inWorld
                              ? `${inWorld - level} more ${inWorld - level === 1 ? 'copy' : 'copies'} to find in the world`
                              : 'Every copy in the world found'}
                          </Text>
                        </View>
                        {spent > 0 && (
                          <TouchableOpacity
                            testID={`camp-refund-weapon-${base.id}`}
                            onPress={() => { sfx('coin'); onChange(refundTuning(save, base.id)); }}
                            style={st.refundChip}
                            activeOpacity={0.85}
                          >
                            <Icon name="lorc/recycle" size={12} color={INK} />
                            <Text style={st.refundChipText}>+{spent}¢</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      {weaponStatLines(base, build).map(line => {
                        const cost = tuningCost(save, base.id, line.key);
                        return (
                          <View key={line.key} style={st.tuneRow} testID={`camp-tune-row-${base.id}-${line.key}`}>
                            <View style={{ flex: 1 }}>
                              <Text style={st.tuneLabel}>{line.label}</Text>
                              <Text style={st.tuneValue}>
                                {formatStat(line.unit, line.value)}
                                {line.tier > 0 ? <Text style={st.tuneMath}>  ({formatStat(line.unit, line.levelled)} ×{line.multiplier})</Text> : null}
                              </Text>
                            </View>
                            {line.tunable ? (
                              <View style={{ alignItems: 'flex-end', gap: 3 }}>
                                <View style={{ flexDirection: 'row', gap: 2 }}>
                                  {Array.from({ length: MAX_TUNING_TIER }).map((_, i) => (
                                    <AnimatedPip key={i} filled={i < line.tier} style={st.tunePip} reduced={reducedMotion} />
                                  ))}
                                </View>
                                {cost !== null ? (
                                  <Btn
                                    small
                                    testID={`camp-tune-${base.id}-${line.key}`}
                                    label={`×${TUNING_MULTIPLIERS[line.tier + 1]} · ${cost}¢`}
                                    disabled={!canTune(save, base.id, line.key)}
                                    onPress={() => { sfx('unlock'); onChange(buyTuning(save, base.id, line.key)); }}
                                  />
                                ) : (
                                  <Text style={st.maxed}>MAX</Text>
                                )}
                              </View>
                            ) : (
                              <Text style={st.tuneMath}>levels only</Text>
                            )}
                          </View>
                        );
                      })}
                      </SpotlightTarget>
                    </PopIn>
                  );
                })
              )}
            </>
          )
        )}

        {tab === 'armory' && (
          <>
            <Text style={st.blurb}>
              Tap a weapon to inspect, then Equip — or double-tap to quick-equip. Tap belt slots to inspect or reorder (◀ / ▶).
            </Text>

            {/* Interactive reorderable Weapon Belt + W1 / W2 / SHOP locked milestone ghost slots */}
            <SpotlightTarget id="armory:belt" scrollRef={campScrollRef}>
            <View testID="camp-belt-zone" style={{ gap: 6 }}>
            <Animated.View style={[st.slotRow, slotsShakeStyle]} testID="camp-charm-slots">
              {beltSlots.map(desc => {
                const i = desc.index;
                if (!desc.unlocked) {
                  return (
                    <View key={`locked-${desc.slotNumber}`} style={st.slotWrap}>
                      <TouchableOpacity
                        testID={`camp-slot-locked-${desc.slotNumber}`}
                        onPress={() => {
                          sfx('click');
                          setLockedSlotTip(prev => (prev?.slotNumber === desc.slotNumber ? null : desc));
                        }}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel={`Locked weapon slot ${desc.slotNumber}: ${desc.tooltip}`}
                        style={[
                          st.slot,
                          st.slotLockedGhost,
                          lockedSlotTip?.slotNumber === desc.slotNumber && st.slotLockedGhostActive,
                        ]}
                      >
                        <Icon name="lorc/padlock" size={13} color="#A8A29E" noShadow />
                        <Text style={st.slotLockedLabel}>{desc.badgeLabel}</Text>
                      </TouchableOpacity>
                      <Text style={st.slotNo}>{desc.slotNumber}</Text>
                    </View>
                  );
                }
                const id = charms[i];
                const w = id ? getArmoryWeapon(id, builds) : undefined;
                const hasArmedEvo = Boolean(id && equippedEvolutionOf(save, id));
                const isSel = selectedSlot === i;
                return (
                  <View key={i} style={st.slotWrap}>
                    <AnimatedBeltSlot weaponId={id ?? null} reduced={reducedMotion}>
                      <TouchableOpacity
                        testID={`camp-slot-${i}`}
                        disabled={!w}
                        onPress={() => {
                          setLockedSlotTip(null);
                          handleSlotTap(i);
                        }}
                        activeOpacity={0.85}
                        accessibilityLabel={w ? `Slot ${i + 1}: ${w.name}. Tap to reorder` : `Empty slot ${i + 1}`}
                        style={[
                          st.slot,
                          w && { borderColor: INK, borderStyle: 'solid', backgroundColor: COLORS.canvasWhite },
                          isSel && st.slotSelected,
                        ]}
                      >
                        {w ? <WeaponAvatar weapon={w} size={26} /> : <Text style={st.slotEmpty}>+</Text>}
                        {hasArmedEvo && (
                          <View style={st.slotEvoDot}>
                            <Icon name="lorc/crystal-shine" size={9} color="#7C3AED" noShadow />
                          </View>
                        )}
                      </TouchableOpacity>
                    </AnimatedBeltSlot>
                    <Text style={st.slotNo}>{i + 1}</Text>
                    {w && isSel && (
                      <View style={st.nudgeRow}>
                        <TouchableOpacity
                          testID={`camp-slot-left-${i}`}
                          disabled={i === 0}
                          onPress={() => handleNudgeSlot(i, i - 1)}
                          style={[st.nudgeBtn, i === 0 && st.nudgeBtnDisabled]}
                          accessibilityLabel={`Move ${w.name} left`}
                        >
                          <Text style={st.nudgeText}>◀</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID={`camp-slot-right-${i}`}
                          disabled={i >= charms.length - 1}
                          onPress={() => handleNudgeSlot(i, i + 1)}
                          style={[st.nudgeBtn, i >= charms.length - 1 && st.nudgeBtnDisabled]}
                          accessibilityLabel={`Move ${w.name} right`}
                        >
                          <Text style={st.nudgeText}>▶</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })}
              <Text style={st.slotCount}>{charms.length}/{slots}</Text>
            </Animated.View>

            {lockedSlotTip && (
              <View style={st.slotMilestoneTip} testID="camp-slot-milestone-tip">
                <Icon
                  name={lockedSlotTip.lockKind === 'shop' ? 'lorc/gear-hammer' : 'lorc/belt-buckles'}
                  size={15}
                  color={INK}
                  noShadow
                />
                <Text style={st.slotMilestoneText}>{lockedSlotTip.tooltip}</Text>
                {lockedSlotTip.lockKind === 'shop' && save.workshopUnlocked && (
                  <TouchableOpacity
                    testID="camp-slot-open-workshop"
                    onPress={() => { sfx('click'); open('workshop'); }}
                    style={st.slotMilestoneBtn}
                  >
                    <Text style={st.slotMilestoneBtnText}>Workshop ›</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {beltSynergyLinks.length > 0 && (
              <SpotlightTarget id="armory:synergy" scrollRef={campScrollRef}>
                <View style={st.beltSynergyBar} testID="camp-belt-synergy">
                  <Text style={st.beltSynergyEyebrow}>BELT SYNERGY</Text>
                  <SynergySummaryChips links={beltSynergyLinks} />
                </View>
              </SpotlightTarget>
            )}

            {understudyIdx === 0 && (
              <View style={st.understudyWarn} testID="camp-understudy-warning">
                <Icon name="lorc/two-shadows" size={14} color="#92400E" />
                <Text style={st.understudyWarnText}>Understudy is in Slot 1 — tap it and press ▶ Move right to copy a partner!</Text>
              </View>
            )}
            {understudyIdx > 0 && understudyTarget && (
              <View style={st.understudyLink} testID="camp-understudy-link">
                <Icon name="lorc/two-shadows" size={14} color="#0F766E" />
                <Text style={st.understudyLinkText}>Slot {understudyIdx + 1} Understudy ← COPIES {understudyTarget.name}</Text>
              </View>
            )}

            {slotsFullNote === 'charms' && (
              <Animated.View style={slotsShakeStyle}>
                <Text testID="camp-charms-full" style={st.fullNote}>
                  {slots === 3
                    ? 'Belt full (3/3). Tap an equipped weapon to swap, or defeat World 1 Boss (1-10) for a 4th slot.'
                    : slots === 4
                      ? 'Belt full (4/4). Tap an equipped weapon to swap, or defeat World 2 Boss (2-10) for a 5th slot.'
                      : slots === 5 && (save.upgrades.charm_belt ?? 0) === 0
                        ? 'Belt full (5/5). Tap an equipped weapon to swap, or buy the optional 6th slot in the Workshop.'
                        : `All ${slots} weapon slots are full. Tap an equipped weapon to take it off.`}
                </Text>
              </Animated.View>
            )}
            </View>
            </SpotlightTarget>

            {/* [GP-21] Auto-Equip + 3 Named Loadout Presets (progressive disclosure: once inventory exceeds belt slots) */}
            {save.armory.length > slots && (
              <View style={st.loadoutTools}>
                <View style={st.toolRow}>
                  <TouchableOpacity
                    testID="camp-auto-equip"
                    onPress={handleAutoEquip}
                    style={st.autoEquipBtn}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={returnLevel ? `Auto-Equip for ${returnLevel.name}` : 'Auto-Equip best weapon belt'}
                  >
                    <Icon name="delapouite/sparkles" size={15} color={INK} />
                    <Text style={st.autoEquipText} numberOfLines={1}>
                      {returnLevel ? `Auto-Equip for ${returnLevel.name}` : 'Auto-Equip Best'}
                    </Text>
                  </TouchableOpacity>
                  {autoUndo && (
                    <TouchableOpacity
                      testID="camp-auto-equip-undo"
                      onPress={() => {
                        sfx('back');
                        refreshSortOrder(autoUndo.prevSave.charms);
                        onChange(autoUndo.prevSave);
                        setAutoUndo(null);
                      }}
                      style={st.undoBtn}
                      activeOpacity={0.85}
                    >
                      <Text style={st.undoText}>Undo</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {autoUndo && <Text style={st.toolNote}>{autoUndo.summary}</Text>}

                {/* 3 saved Weapon Belt Presets */}
                <View style={st.presetRow} testID="camp-presets">
                  {([0, 1, 2] as const).map(idx => {
                    const p = presets[idx];
                    const defaultName = DEFAULT_PRESET_NAMES[idx];
                    return (
                      <View key={idx} style={st.presetSlot}>
                        <TouchableOpacity
                          testID={`camp-preset-load-${idx}`}
                          onPress={() => handleLoadPreset(idx)}
                          style={[st.presetLoadBtn, p && st.presetLoadBtnSaved]}
                          activeOpacity={0.85}
                          accessibilityRole="button"
                          accessibilityLabel={p ? `Load ${p.name} preset (${p.charms.length} weapons)` : `Save current build to ${defaultName}`}
                        >
                          <Text style={st.presetName} numberOfLines={1}>{p?.name ?? defaultName}</Text>
                          <Text style={st.presetMeta} numberOfLines={1}>{p ? `${p.charms.length} weapons` : 'Empty'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID={`camp-preset-save-${idx}`}
                          onPress={() => handleSavePreset(idx)}
                          style={st.presetSaveBtn}
                          activeOpacity={0.85}
                          accessibilityLabel={`Save current build to ${defaultName}`}
                        >
                          <Text style={st.presetSaveText}>Save</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
                {presetNotice && <Text style={st.toolNote}>{presetNotice}</Text>}
              </View>
            )}

            {/* [GP-21] Sticky Filter, Search & Sort Strip (progressive disclosure: once player owns 6+ weapons) */}
            {save.armory.length >= 6 && (
              <View style={st.filterPanel} testID="camp-armory-filters">
                <View style={st.searchRow}>
                  <Icon name="lorc/magnifying-glass" size={15} color={INK} />
                  <TextInput
                    testID="camp-armory-search"
                    value={searchQuery}
                    onChangeText={text => {
                      setSearchQuery(text);
                      refreshSortOrder();
                    }}
                    placeholder="Search weapons by name or effect..."
                    placeholderTextColor="rgba(56,56,56,0.5)"
                    style={st.searchInput}
                    accessibilityLabel="Search Armory weapons"
                  />
                  {searchQuery.length > 0 && (
                    <TouchableOpacity
                      onPress={() => {
                        setSearchQuery('');
                        refreshSortOrder();
                      }}
                      accessibilityLabel="Clear search"
                    >
                      <Text style={st.clearText}>✕</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip}>
                  {QUICK_FILTERS.filter(f => f.id !== 'hasEvo' || (save.unlockedWeaponEvolutions?.length ?? 0) >= 1).map(f => (
                    <TouchableOpacity
                      key={f.id}
                      testID={`camp-filter-${f.id}`}
                      onPress={() => {
                        sfx('click');
                        setQuickFilter(f.id);
                        refreshSortOrder();
                      }}
                      style={[st.filterChip, quickFilter === f.id && st.filterChipOn]}
                    >
                      {f.icon && <Icon name={f.icon} size={11} color={INK} noShadow />}
                      <Text style={[st.filterChipText, quickFilter === f.id && st.filterChipTextOn]}>{f.label}</Text>
                    </TouchableOpacity>
                  ))}
                  <View style={st.chipDivider} />
                  {SORT_MODES.map(m => (
                    <TouchableOpacity
                      key={m.id}
                      testID={`camp-sort-${m.id}`}
                      onPress={() => {
                        sfx('click');
                        setSortMode(m.id);
                        refreshSortOrder();
                      }}
                      style={[st.sortChip, sortMode === m.id && st.sortChipOn]}
                    >
                      <Text style={[st.sortChipText, sortMode === m.id && st.sortChipTextOn]}>{m.label}</Text>
                    </TouchableOpacity>
                  ))}
                  {sortOrderStale && (
                    <TouchableOpacity
                      testID="camp-resort"
                      onPress={() => {
                        sfx('click');
                        refreshSortOrder();
                      }}
                      style={st.resortChip}
                    >
                      <Icon name="lorc/cycle" size={11} color={COLORS.canvasWhite} noShadow />
                      <Text style={st.resortChipText}>Re-sort</Text>
                    </TouchableOpacity>
                  )}
                </ScrollView>

                {/* Row 2: 25-chip (30-node) Multi-Select Synergy Graph Filter Bar including Time & Shields */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={st.chipStrip}
                  testID="camp-synergy-filter-bar"
                >
                  {SYNERGY_FILTER_GROUPS.map(group => {
                    const active = isSynergyGroupActive(selectedSynergies, group.id);
                    const subSelectedCount = group.expandable
                      ? group.attrs.filter(a => selectedSynergies.includes(a)).length
                      : 0;
                    return (
                      <TouchableOpacity
                        key={group.id}
                        testID={`camp-synergy-group-${group.id}`}
                        onPress={() => {
                          sfx('click');
                          setSelectedSynergies(prev => toggleSynergyFilterGroup(prev, group.id));
                          refreshSortOrder();
                        }}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`Filter by ${group.label} synergy`}
                        style={[
                          st.synergyFilterChip,
                          active && [
                            st.synergyFilterChipOn,
                            { backgroundColor: group.paleBg, borderColor: group.color },
                          ],
                        ]}
                      >
                        <Icon name={group.icon} size={11} color={active ? group.color : INK} noShadow />
                        <Text style={[st.synergyFilterChipText, active && st.synergyFilterChipTextOn]} numberOfLines={1}>
                          {group.label}
                          {subSelectedCount > 0 ? ` (${subSelectedCount})` : ''}
                        </Text>
                        {group.expandable && (
                          <Text style={[st.synergyChevron, active && { color: group.color }]}>
                            {active ? '▴' : '▾'}
                          </Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Inline granular sub-chips directly underneath when Color, Shape, or Number is selected */}
                {expandedTraitGroups.map(group => {
                  const anySelected = selectedSynergies.includes(group.id);
                  return (
                    <View
                      key={group.id}
                      style={st.synergySubRow}
                      testID={`camp-synergy-subrow-${group.id}`}
                    >
                      <Text style={st.synergySubLabel}>{group.label}:</Text>
                      <TouchableOpacity
                        testID={`camp-synergy-suball-${group.id}`}
                        onPress={() => {
                          sfx('click');
                          setSelectedSynergies(prev => selectSynergyGroupAll(prev, group.id));
                          refreshSortOrder();
                        }}
                        activeOpacity={0.8}
                        style={[st.synergySubChip, anySelected && st.synergySubChipAllOn]}
                      >
                        <Text style={[st.synergySubChipText, anySelected && st.synergySubChipTextAllOn]}>
                          Any {group.label}
                        </Text>
                      </TouchableOpacity>
                      {group.attrs.map(attr => {
                        const meta = SYNERGY_ATTR_META[attr];
                        const on = selectedSynergies.includes(attr);
                        return (
                          <TouchableOpacity
                            key={attr}
                            testID={`camp-synergy-attr-${attr}`}
                            onPress={() => {
                              sfx('click');
                              setSelectedSynergies(prev => toggleSynergySubAttr(prev, attr));
                              refreshSortOrder();
                            }}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityState={{ selected: on }}
                            accessibilityLabel={`Filter by ${meta.label}`}
                            style={[
                              st.synergySubChip,
                              on && [
                                st.synergySubChipOn,
                                { backgroundColor: meta.paleBg, borderColor: meta.color },
                              ],
                            ]}
                          >
                            <Icon name={meta.icon} size={10} color={on ? meta.color : INK} noShadow />
                            <Text style={[st.synergySubChipText, on && st.synergySubChipTextOn]}>
                              {meta.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                })}

                {/* Active Synergy controls: match count, All (Bridge) / Any toggle when 2+, and Clear chip */}
                {selectedSynergies.length > 0 && (
                  <View style={st.synergyControlsRow} testID="camp-synergy-controls">
                    <Text style={st.synergyControlsCount} numberOfLines={1}>
                      {filteredArmory.length}{' '}
                      {selectedSynergies.length >= 2 && synergyMatchMode === 'all'
                        ? filteredArmory.length === 1
                          ? 'bridge'
                          : 'bridges'
                        : filteredArmory.length === 1
                          ? 'weapon'
                          : 'weapons'}
                    </Text>
                    {selectedSynergies.length >= 2 && (
                      <View style={st.matchModeToggle} testID="camp-synergy-mode-toggle">
                        <TouchableOpacity
                          testID="camp-synergy-mode-all"
                          onPress={() => {
                            sfx('click');
                            setSynergyMatchMode('all');
                          }}
                          style={[st.matchModeBtn, synergyMatchMode === 'all' && st.matchModeBtnOn]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: synergyMatchMode === 'all' }}
                        >
                          <Text style={[st.matchModeText, synergyMatchMode === 'all' && st.matchModeTextOn]}>
                            Match: All (Bridge)
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID="camp-synergy-mode-any"
                          onPress={() => {
                            sfx('click');
                            setSynergyMatchMode('any');
                          }}
                          style={[st.matchModeBtn, synergyMatchMode === 'any' && st.matchModeBtnOn]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: synergyMatchMode === 'any' }}
                        >
                          <Text style={[st.matchModeText, synergyMatchMode === 'any' && st.matchModeTextOn]}>
                            Any
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                    <TouchableOpacity
                      testID="camp-synergy-clear"
                      onPress={() => {
                        sfx('click');
                        setSelectedSynergies([]);
                        refreshSortOrder();
                      }}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel="Clear synergy filters"
                      style={st.synergyClearChip}
                    >
                      <Text style={st.synergyClearText}>✕ Clear</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}

            {save.armory.length === 0 && <Text style={st.blurb}>Nothing here yet. Some stars unlock a weapon.</Text>}

            {save.armory.length > 0 && filteredArmory.length === 0 && (
              <View style={st.emptyFilterWrap} testID="camp-armory-empty-filter">
                <Text style={st.blurb}>
                  {selectedSynergies.length >= 2 && synergyMatchMode === 'all'
                    ? 'No owned weapons bridge all selected Synergies yet. Try Match: Any or Clear.'
                    : 'No weapons match this filter. Try clearing filters or switching back to All.'}
                </Text>
                {(selectedSynergies.length > 0 || quickFilter !== 'all' || searchQuery.length > 0) && (
                  <TouchableOpacity
                    testID="camp-armory-reset-filters"
                    onPress={() => {
                      sfx('click');
                      setSelectedSynergies([]);
                      setQuickFilter('all');
                      setSearchQuery('');
                      refreshSortOrder();
                    }}
                    style={st.emptyResetBtn}
                  >
                    <Text style={st.emptyResetText}>Reset Filters</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {sortMode === 'shelves' ? (
              WEAPON_ROLES.map(role => {
                const shelf = filteredArmory.filter(w => weaponRole(w.id) === role.id);
                if (shelf.length === 0) return null;
                return (
                  <View key={role.id} testID={`camp-armory-shelf-${role.id}`} style={st.shelf}>
                    <View style={st.shelfHead}>
                      <Text style={st.shelfTitle}>{role.label}</Text>
                      <Text style={st.shelfBlurb}>{role.blurb}</Text>
                    </View>
                    <View style={st.armory}>{shelf.map((w, idx) => renderArmoryTile(w, idx, shelf.length))}</View>
                  </View>
                );
              })
            ) : (
              <View style={st.armory} testID="camp-armory-sorted-grid">
                {filteredArmory.map((w, idx) => renderArmoryTile(w, idx, filteredArmory.length))}
              </View>
            )}
            <Text style={st.blurb}>More weapons are out there…</Text>
          </>
        )}
      </ScrollView>

      {/* The weapon tapped last, explained with an explicit Equip / Unequip / Swap bar right above it. */}
      {tab === 'armory' && armoryFocus && (() => {
        const w = getArmoryWeapon(armoryFocus, builds);
        if (!w) return null;
        const focusSlotIdx = charms.indexOf(armoryFocus);
        const focusEquipped = focusSlotIdx >= 0;
        const beltFull = charms.length >= slots;
        return (
          <View style={[st.dock, { paddingBottom: insets.bottom + 8 }]} testID="camp-armory-guide">
            <TouchableOpacity onPress={() => setArmoryFocus(null)} style={st.dockClose} accessibilityLabel="Hide weapon details">
              <Text style={st.dockCloseText}>✕</Text>
            </TouchableOpacity>
            <ScrollView ref={dockScrollRef} style={{ maxHeight: 380 }} contentContainerStyle={[st.dockBody, { gap: 6 }]}>
              <View style={st.dockActionBar} testID="camp-weapon-action-bar">
                {focusEquipped ? (
                  <View style={st.dockActionRow}>
                    <View style={st.dockEquippedPill}>
                      <Text style={st.dockEquippedPillText}>✓ SLOT {focusSlotIdx + 1}</Text>
                    </View>
                    <TouchableOpacity
                      testID="camp-equip-btn"
                      onPress={() => handleToggleEquipArmory(armoryFocus)}
                      style={st.dockUnequipBtn}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel={`Unequip ${w.name}`}
                    >
                      <Text style={st.dockUnequipText}>Unequip</Text>
                    </TouchableOpacity>
                  </View>
                ) : !beltFull ? (
                  <View style={st.dockActionRow}>
                    <Text style={st.dockActionStatus} numberOfLines={1}>
                      Not equipped · {charms.length}/{slots} slots
                    </Text>
                    <TouchableOpacity
                      testID="camp-equip-btn"
                      onPress={() => handleToggleEquipArmory(armoryFocus)}
                      style={st.dockEquipBtn}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel={`Equip ${w.name}`}
                    >
                      <Icon name="lorc/crossed-swords" size={14} color={INK} noShadow />
                      <Text style={st.dockEquipText}>Equip</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={st.dockSwapWrap}>
                    <View style={st.dockActionRow}>
                      <Text style={st.dockSwapTitle}>
                        Belt full ({charms.length}/{slots}) — swap in {w.name}:
                      </Text>
                      <TouchableOpacity
                        testID="camp-equip-btn"
                        onPress={() => handleToggleEquipArmory(armoryFocus)}
                        style={st.dockFullBadgeBtn}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel={`Belt full, choose a slot to swap in ${w.name}`}
                      >
                        <Text style={st.dockFullBadgeText}>Belt Full</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={st.dockSwapChipRow}>
                      {charms.map((eqId, idx) => {
                        const eqW = getArmoryWeapon(eqId, builds);
                        if (!eqW) return null;
                        return (
                          <TouchableOpacity
                            key={eqId}
                            testID={`camp-swap-slot-${idx}`}
                            onPress={() => handleSwapIntoSlot(idx, armoryFocus)}
                            style={st.dockSwapChip}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Swap ${w.name} into slot ${idx + 1}, replacing ${eqW.name}`}
                          >
                            <WeaponAvatar weapon={eqW} size={18} />
                            <Text style={st.dockSwapChipText} numberOfLines={1}>
                              #{idx + 1} {eqW.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
              </View>
              <SpotlightTarget
                id="armory:evolutions"
                enabled={hasAnyUnlockedEvo && unlockedEvolutionsForWeapon(save, armoryFocus).length > 0}
                scrollRef={dockScrollRef}
              >
                <WeaponExplainer
                  key={armoryFocus}
                  weapon={w}
                  build={builds[armoryFocus]}
                  badge={focusEquipped ? `Slot ${focusSlotIdx + 1}` : beltFull ? 'Belt full' : 'Preview'}
                  evolutionMode="select"
                  showEvolutionsWhenClosed
                  equippedEvolutionId={equippedEvolutionOf(save, armoryFocus)}
                  unlockedEvolutionIds={unlockedEvolutionsForWeapon(save, armoryFocus)}
                  beltSynergyIds={beltSynergyAttrSetWithOrder(charms, armoryFocus)}
                  mirroredWeapon={armoryFocus === UNDERSTUDY_ID && focusEquipped ? understudyTarget : undefined}
                  highlightBaseMatch={Boolean(filterMatchByWeapon.get(armoryFocus)?.baseMatches)}
                  highlightedEvolutionIds={filterMatchByWeapon.get(armoryFocus)?.matchingEvoIds}
                  activeFilterAttrs={activeFilterAttrs}
                  onPressSynergyTag={save.armory.length >= 6 ? handlePressSynergyTag : undefined}
                  evolutionLabTier={save.upgrades.evolution_lab ?? 0}
                  saveContext={save}
                  onSelectEvolution={(weaponId, evoId) => onChange(equipWeaponEvolution(save, weaponId, evoId))}
                  onJumpToBounty={
                    save.bountiesUnlocked
                      ? bountyId => {
                          setArmoryFocus(null);
                          setHighlightBountyId(bountyId);
                          open('bounties');
                        }
                      : undefined
                  }
                  defaultOpen={false}
                />
              </SpotlightTarget>
            </ScrollView>
          </View>
        );
      })()}

      {returnLevel && onReturnToLevel && !(tab === 'armory' && armoryFocus) && (
        <View testID="camp-return-bar" style={[st.returnBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Btn
            testID="camp-return-fight"
            icon="lorc/crossed-swords"
            label={`Ready: ${returnLevel.id} ${returnLevel.name}`}
            onPress={() => onReturnToLevel(returnLevel)}
          />
        </View>
      )}

      {/* [UI-21] Global SettingsSheet kept mounted so `useModalMotion` plays clean enter & exit transitions */}
      <SettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        showReset={false}
        effectsOn={save.effectsOn}
        onToggleEffects={() => onChange({ ...save, effectsOn: !save.effectsOn })}
        onMusicChange={enabled => {
          if (save.musicOn !== enabled) onChange({ ...save, musicOn: enabled });
        }}
        onReplayWalkthrough={onReplayWalkthrough}
        onSaveRestored={onSaveRestored}
      />
    </Animated.View>
    </View>
  );
};

/** Tactile Camp hub menu row with `BTN_PRESS` push-down & rebound. */
const CampMenuRow: React.FC<{
  id: CampTab;
  title: string;
  icon: IconName;
  status: SectionStatus;
  reduced: boolean;
  onPress: () => void;
}> = ({ id, title, icon, status, reduced, onPress }) => {
  const pressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);
  const animStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: status.locked ? 0.8 : 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity) }
      : {
          transform: [
            { translateY: pressed.value * BTN_PRESS.smallTranslateY },
            { scale: 1 - pressed.value * (1 - BTN_PRESS.scale) },
          ],
        }
  );
  return (
    <AnimatedPressable
      testID={`camp-tab-${id}`}
      disabled={status.locked}
      onPress={onPress}
      onPressIn={() => {
        if (status.locked) return;
        pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reduced ? STAYS : {}) });
      }}
      onPressOut={() => {
        pressed.value = reduced
          ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS })
          : withSpring(0, SPRING.snappy);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${status.sub}`}
      accessibilityState={{ disabled: !!status.locked }}
      style={[st.menuRow, status.locked && st.menuRowLocked, animStyle]}
    >
      <View style={[st.menuIcon, status.locked && st.menuIconLocked]}>
        <Icon name={status.locked ? 'lorc/padlock' : icon} size={status.locked ? 18 : 28} color={status.locked ? TONE.onDusk : INK} />
        {status.badge && <View style={st.menuBadge} testID={`camp-badge-${id}`} />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[st.menuTitle, status.locked && st.menuTitleLocked]}>{title}</Text>
        <Text style={[st.menuSub, status.locked && st.menuSubLocked]} numberOfLines={2}>{status.sub}</Text>
      </View>
      {!status.locked && <Text style={st.menuChevron}>›</Text>}
    </AnimatedPressable>
  );
};

/** Upgrade / tuning pip that pops joyfully when newly filled on purchase. */
const AnimatedPip: React.FC<{ filled: boolean; style: any; reduced: boolean }> = ({ filled, style, reduced }) => {
  const prevFilled = useRef(filled);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (filled && !prevFilled.current && !reduced) {
      scale.value = withSequence(
        withTiming(1.42, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.playful)
      );
    }
    prevFilled.current = filled;
  }, [filled, reduced, scale]);

  useEffect(() => () => cancelAnimation(scale), [scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return <Animated.View style={[style, filled && st.tierPipOn, animStyle]} />;
};

/** Weapon belt slot wrapper that pops with `SPRING.playful` + golden ring burst when a weapon equips into it. */
const AnimatedBeltSlot: React.FC<{ weaponId: string | null; reduced: boolean; children: React.ReactNode }> = ({
  weaponId,
  reduced,
  children,
}) => {
  const prevId = useRef(weaponId);
  const scale = useSharedValue(1);
  const ringS = useSharedValue(0.8);
  const ringO = useSharedValue(0);

  useEffect(() => {
    if (weaponId && weaponId !== prevId.current && !reduced) {
      scale.value = withSequence(
        withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.playful)
      );
      ringS.value = 0.82;
      ringS.value = withTiming(1.48, { duration: MS.move, easing: EASE.enterSoft });
      ringO.value = withSequence(
        withTiming(0.92, { duration: MS.feedback / 2, easing: EASE.ui }),
        withTiming(0, { duration: MS.move, easing: EASE.enterSoft })
      );
    }
    prevId.current = weaponId;
  }, [weaponId, reduced, scale, ringS, ringO]);

  useEffect(() => () => {
    cancelAnimation(scale);
    cancelAnimation(ringS);
    cancelAnimation(ringO);
  }, [scale, ringS, ringO]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringO.value,
    transform: [{ scale: ringS.value }],
  }));

  return (
    <View style={{ position: 'relative', alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            width: 42,
            height: 42,
            borderRadius: 10,
            borderWidth: 3,
            borderColor: COLORS.actionYellow,
          },
          ringStyle,
        ]}
      />
      <Animated.View style={animStyle}>{children}</Animated.View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.walnutFrame, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: COLORS.ivoryCard, borderBottomWidth: 2, borderBottomColor: INK },
  back: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige },
  title: { flex: 1, minWidth: 0, fontWeight: '900', letterSpacing: 0.6, color: INK, fontSize: 14.5, flexShrink: 1 },
  testLoadoutBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 6, paddingVertical: 4, minHeight: 30 },
  testLoadoutText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.3, color: INK },
  nextGoalBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.walnutSurface, borderRadius: 10, borderWidth: 1.5, borderColor: COLORS.walnutBorder, paddingHorizontal: 10, paddingVertical: 8 },
  nextGoalText: { flex: 1, flexShrink: 1, fontSize: 12, fontWeight: '700', color: COLORS.actionYellow, lineHeight: 16 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.ivoryCard, borderRadius: 12, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, paddingVertical: 10, paddingHorizontal: 12 },
  menuRowLocked: { backgroundColor: COLORS.walnutSurface, borderWidth: 1, borderBottomWidth: 1, borderColor: COLORS.walnutBorder, paddingVertical: 8, paddingHorizontal: 10, gap: 10, opacity: 0.78 },
  menuIcon: { width: 50, height: 50, borderRadius: 10, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center' },
  menuIconLocked: { width: 34, height: 34, borderRadius: 8, borderWidth: 1, borderColor: COLORS.walnutBorder, backgroundColor: 'rgba(244, 240, 232, 0.08)' },
  menuBadge: { position: 'absolute', top: -5, right: -5, width: 14, height: 14, borderRadius: 7, backgroundColor: COLORS.impactRed, borderWidth: 2, borderColor: COLORS.canvasWhite },
  menuTitle: { fontWeight: '900', fontSize: 17, color: INK, letterSpacing: 1, textTransform: 'uppercase' },
  menuTitleLocked: { fontSize: 13, color: TONE.onDusk, letterSpacing: 0.8 },
  menuSub: { fontSize: 12, color: INK, opacity: 0.8 },
  menuSubLocked: { fontSize: 11, color: TONE.onDusk, opacity: 0.72 },
  menuChevron: { fontSize: 26, fontWeight: '900', color: INK, opacity: 0.5 },
  lockedFooter: { gap: 6, marginTop: 4 },
  lockedFooterTitle: { color: TONE.onDusk, opacity: 0.7, fontWeight: '800', fontSize: 10.5, letterSpacing: 1.5, marginTop: 4 },
  settings: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  settingsBtn: { flex: 1, minHeight: 44, minWidth: 44 },
  dock: { borderTopWidth: 2, borderTopColor: INK, backgroundColor: COLORS.walnutSurface, paddingTop: 8 },
  dockBody: { paddingHorizontal: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  dockClose: { position: 'absolute', top: -14, right: 12, zIndex: 2, width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  dockCloseText: { fontWeight: '900', color: INK, fontSize: 12 },
  body: { padding: 12, gap: 10, maxWidth: 560, width: '100%', alignSelf: 'center' },
  blurb: { color: TONE.onDusk, fontSize: 13, textAlign: 'center', marginVertical: 4 },
  fighter: { backgroundColor: COLORS.canvasWhite, borderRadius: 12, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, padding: 12, gap: 8 },
  fighterHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  portrait: { width: 54, height: 54, borderRadius: 27, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center' },
  fighterName: { fontWeight: '900', fontSize: 16, color: INK },
  fighterBlurb: { fontSize: 12, color: INK, opacity: 0.8 },
  usingTag: { backgroundColor: INK, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  usingText: { color: COLORS.canvasWhite, fontWeight: '900', fontSize: 10, letterSpacing: 1 },
  passives: { gap: 6 },
  passive: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: 8, padding: 8 },
  passiveName: { fontWeight: '900', fontSize: 13, color: INK },
  passiveText: { fontSize: 12, color: INK, opacity: 0.85 },
  treeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, paddingHorizontal: 10, paddingVertical: 8 },
  treeBtnText: { fontWeight: '900', fontSize: 13, color: INK, letterSpacing: 1, textTransform: 'uppercase' },
  treeBtnSub: { flex: 1, textAlign: 'right', fontSize: 11, fontWeight: '700', color: INK, opacity: 0.75 },
  fighterActionRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8, flexWrap: 'wrap' },
  styleBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.ivoryCard, borderRadius: 8, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, paddingHorizontal: 10, paddingVertical: 8 },
  styleBtnText: { fontWeight: '900', fontSize: 12.5, color: INK, letterSpacing: 0.6, textTransform: 'uppercase' },
  styleStoreRow: { backgroundColor: '#FFFBEB', borderColor: INK },
  styleStoreIcon: { backgroundColor: COLORS.actionYellow },
  styleTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  freePill: { backgroundColor: COLORS.deepOnyx, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  freePillText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6, color: COLORS.actionYellow },
  maxed: { fontWeight: '900', color: COLORS.logicTeal, letterSpacing: 1, fontSize: 12 },
  nextTier: { fontSize: 11, color: TONE.upside, fontWeight: '700' },
  slotLine: { color: TONE.onDusk, fontSize: 12, fontWeight: '700' },
  slotRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 6, flexWrap: 'wrap' },
  slot: { width: 42, height: 42, borderRadius: 8, borderWidth: 2, borderStyle: 'dashed', borderColor: COLORS.walnutBorder, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  slotSelected: { borderColor: COLORS.actionYellow, borderWidth: 3, backgroundColor: '#FFFBEB' },
  slotLockedGhost: { backgroundColor: 'rgba(244, 240, 232, 0.14)', borderColor: '#8E877D', gap: 1 },
  slotLockedGhostActive: { borderColor: COLORS.actionYellow, backgroundColor: 'rgba(255, 215, 0, 0.18)' },
  slotLockedLabel: { fontSize: 8.5, fontWeight: '900', color: '#D6D0C4', letterSpacing: 0.4 },
  slotEvoDot: { position: 'absolute', top: -4, right: -4, width: 15, height: 15, borderRadius: 7.5, backgroundColor: '#F3E8FF', borderWidth: 1.5, borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  slotMilestoneTip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFBEB', borderRadius: 8, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 10, paddingVertical: 6 },
  slotMilestoneText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: INK },
  slotMilestoneBtn: { backgroundColor: COLORS.actionYellow, borderRadius: 6, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 8, paddingVertical: 4 },
  slotMilestoneBtnText: { fontSize: 11, fontWeight: '900', color: INK },
  beltSynergyBar: { backgroundColor: COLORS.walnutSurface, borderRadius: 8, borderWidth: 1, borderColor: COLORS.walnutBorder, paddingHorizontal: 8, paddingVertical: 6, gap: 4 },
  beltSynergyEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: COLORS.actionYellow },
  tileMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  evoPips: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  evoPipDot: { width: 5.5, height: 5.5, borderRadius: 2.75, backgroundColor: '#DDD6CA', borderWidth: 1, borderColor: '#A8A29E' },
  evoPipDotOn: { backgroundColor: '#7C3AED', borderColor: INK },
  synergyMatchBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1, maxWidth: '100%' },
  synergyMatchText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK },
  evoFilterTileBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, borderWidth: 1, borderColor: INK, backgroundColor: COLORS.logicTeal, paddingHorizontal: 6, paddingVertical: 1, maxWidth: '100%' },
  evoFilterTileText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  slotEmpty: { color: COLORS.walnutBorder, fontWeight: '900', fontSize: 18 },
  slotCount: { color: TONE.onDusk, fontWeight: '900', marginLeft: 4, marginTop: 12, fontVariant: ['tabular-nums'] },
  nudgeRow: { flexDirection: 'row', gap: 3, marginTop: 2 },
  nudgeBtn: { backgroundColor: COLORS.actionYellow, borderRadius: 4, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 5, paddingVertical: 1 },
  nudgeBtnDisabled: { opacity: 0.35 },
  nudgeText: { fontSize: 10, fontWeight: '900', color: INK },
  understudyWarn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF3C7', borderRadius: 8, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 10, paddingVertical: 6 },
  understudyWarnText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#92400E' },
  understudyLink: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#CCFBF1', borderRadius: 8, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 10, paddingVertical: 5 },
  understudyLinkText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#0F766E' },
  loadoutTools: { backgroundColor: COLORS.walnutSurface, borderRadius: 10, borderWidth: 1.5, borderColor: COLORS.walnutBorder, padding: 8, gap: 6 },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  autoEquipBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 10, paddingVertical: 7 },
  autoEquipText: { flexShrink: 1, fontSize: 12, fontWeight: '900', color: INK },
  undoBtn: { backgroundColor: COLORS.ivoryCard, borderRadius: 8, borderWidth: 2, borderColor: INK, paddingHorizontal: 10, paddingVertical: 7 },
  undoText: { fontSize: 12, fontWeight: '900', color: INK },
  toolNote: { fontSize: 11, fontWeight: '700', color: COLORS.actionYellow, textAlign: 'center' },
  presetRow: { flexDirection: 'row', gap: 6 },
  presetSlot: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 3 },
  presetLoadBtn: { flex: 1, backgroundColor: COLORS.walnutFrame, borderRadius: 7, borderWidth: 1.5, borderColor: COLORS.walnutBorder, paddingHorizontal: 6, paddingVertical: 5 },
  presetLoadBtnSaved: { backgroundColor: COLORS.ivoryCard, borderColor: INK },
  presetName: { fontSize: 11, fontWeight: '900', color: COLORS.actionYellow },
  presetMeta: { fontSize: 9.5, fontWeight: '700', color: '#9CA3AF' },
  presetSaveBtn: { backgroundColor: COLORS.paperBeige, borderRadius: 6, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 6 },
  presetSaveText: { fontSize: 10, fontWeight: '900', color: INK },
  filterPanel: { backgroundColor: COLORS.ivoryCard, borderRadius: 10, borderWidth: 2, borderColor: INK, padding: 8, gap: 6 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1.5, borderColor: '#C5BCB0', paddingHorizontal: 8, paddingVertical: 4 },
  searchInput: { flex: 1, fontSize: 13, fontWeight: '600', color: INK, paddingVertical: 3 },
  clearText: { fontSize: 13, fontWeight: '900', color: INK, paddingHorizontal: 4 },
  chipStrip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  chipDivider: { width: 1.5, height: 18, backgroundColor: '#D8D0C4', marginHorizontal: 2 },
  filterChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.paperBeige },
  fusesBadge: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  filterChipOn: { backgroundColor: COLORS.actionYellow },
  filterChipText: { fontSize: 11, fontWeight: '800', color: INK },
  filterChipTextOn: { fontWeight: '900', color: INK },
  sortChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1.5, borderColor: '#B8B0A4', backgroundColor: COLORS.canvasWhite },
  sortChipOn: { backgroundColor: COLORS.logicTeal, borderColor: INK },
  sortChipText: { fontSize: 10.5, fontWeight: '800', color: INK },
  sortChipTextOn: { color: COLORS.canvasWhite },
  resortChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.tealSurface },
  resortChipText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  synergyFilterChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: '#C5BCB0', backgroundColor: '#FAF7F2' },
  synergyFilterChipOn: { borderWidth: 2, borderBottomWidth: 3 },
  synergyFilterChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  synergyFilterChipTextOn: { fontWeight: '900', color: INK },
  synergyChevron: { fontSize: 11, fontWeight: '900', color: '#78716C' },
  synergySubRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1, borderColor: '#D6CFC4', paddingHorizontal: 7, paddingVertical: 5 },
  synergySubLabel: { fontSize: 11, fontWeight: '900', color: '#57534E', letterSpacing: 0.4, textTransform: 'uppercase' },
  synergySubChip: { flexDirection: 'row', alignItems: 'center', gap: 3.5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1.5, borderColor: '#C5BCB0', backgroundColor: COLORS.canvasWhite },
  synergySubChipOn: { borderWidth: 2, borderBottomWidth: 2.5 },
  synergySubChipAllOn: { backgroundColor: INK, borderColor: INK },
  synergySubChipText: { fontSize: 11, fontWeight: '800', color: INK },
  synergySubChipTextOn: { fontWeight: '900', color: INK },
  synergySubChipTextAllOn: { fontWeight: '900', color: COLORS.canvasWhite },
  synergyControlsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 2 },
  synergyControlsCount: { fontSize: 11, fontWeight: '900', color: '#0F766E', marginRight: 'auto' },
  matchModeToggle: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, borderWidth: 1.5, borderColor: INK, overflow: 'hidden', backgroundColor: COLORS.paperBeige },
  matchModeBtn: { paddingHorizontal: 8, paddingVertical: 3 },
  matchModeBtnOn: { backgroundColor: COLORS.logicTeal },
  matchModeText: { fontSize: 11, fontWeight: '800', color: INK },
  matchModeTextOn: { color: COLORS.canvasWhite, fontWeight: '900' },
  synergyClearChip: { paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 999, borderWidth: 1.5, borderColor: '#B91C1C', backgroundColor: '#FEE2E2' },
  synergyClearText: { fontSize: 11, fontWeight: '900', color: '#991B1B' },
  emptyFilterWrap: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  emptyResetBtn: { backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 12, paddingVertical: 6 },
  emptyResetText: { fontSize: 12, fontWeight: '900', color: INK },
  fullNote: { color: COLORS.actionYellow, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  upgrade: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.canvasWhite, borderRadius: 12, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, padding: 12 },
  lockedWorkshop: { alignItems: 'center', gap: 8, backgroundColor: COLORS.canvasWhite, borderRadius: 12, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, padding: 20, marginTop: 8 },
  sectionLabel: { color: COLORS.actionYellow, fontWeight: '900', fontSize: 11, letterSpacing: 2, marginTop: 8, marginBottom: 2 },
  tierPip: { width: 18, height: 6, borderRadius: 2, backgroundColor: '#E2DBD0' },
  tierPipOn: { backgroundColor: COLORS.logicTeal },
  armory: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  shelf: { gap: 6, marginTop: 14 },
  shelfHead: { alignItems: 'center', gap: 1 },
  shelfTitle: { fontSize: 14, fontWeight: '900', letterSpacing: 1.5, textTransform: 'uppercase', color: COLORS.actionYellow },
  shelfBlurb: { fontSize: 11, color: TONE.onDusk, opacity: 0.85, textAlign: 'center' },
  slotWrap: { alignItems: 'center', gap: 1, minHeight: 74 },
  slotNo: { fontSize: 9, fontWeight: '900', color: TONE.onDusk, opacity: 0.8 },
  armoryItem: { width: 148, backgroundColor: COLORS.canvasWhite, borderRadius: 10, borderWidth: 2.5, borderColor: TONE.spentEdge, paddingHorizontal: 6, paddingVertical: 8, alignItems: 'center', gap: 2, position: 'relative' },
  armoryItemEquipped: { backgroundColor: '#FEF3C7', borderColor: INK },
  armoryItemViewing: { backgroundColor: COLORS.canvasWhite, borderColor: '#0F766E', borderWidth: 3, borderBottomWidth: 5 },
  armoryItemViewingEquipped: { backgroundColor: COLORS.actionYellow, borderColor: INK, borderWidth: 3, borderBottomWidth: 5 },
  armoryEquippedBadge: { position: 'absolute', top: -6, right: -4, backgroundColor: '#0F766E', borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 1, zIndex: 2 },
  armoryEquippedBadgeText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.2 },
  armoryViewingPill: { marginTop: 2, backgroundColor: '#0F766E', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 },
  armoryViewingPillEquipped: { backgroundColor: INK },
  armoryViewingPillText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  armoryViewingPillTextEquipped: { color: COLORS.actionYellow },
  dockActionBar: { backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 2, borderColor: INK, paddingHorizontal: 10, paddingVertical: 7 },
  dockActionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  dockActionStatus: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: '800', color: INK, opacity: 0.82 },
  dockEquippedPill: { backgroundColor: '#0F766E', borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 9, paddingVertical: 3 },
  dockEquippedPillText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.5 },
  dockEquipBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 36, backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, paddingHorizontal: 14, paddingVertical: 5 },
  dockEquipText: { fontSize: 13, fontWeight: '900', color: INK, letterSpacing: 0.5 },
  dockUnequipBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 36, backgroundColor: COLORS.canvasWhite, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: '#B91C1C', paddingHorizontal: 12, paddingVertical: 5 },
  dockUnequipText: { fontSize: 12, fontWeight: '900', color: '#B91C1C' },
  dockSwapWrap: { gap: 6 },
  dockSwapTitle: { flex: 1, minWidth: 0, fontSize: 11.5, fontWeight: '800', color: '#92400E', lineHeight: 15 },
  dockFullBadgeBtn: { backgroundColor: '#FEF3C7', borderRadius: 6, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 8, paddingVertical: 3 },
  dockFullBadgeText: { fontSize: 11, fontWeight: '900', color: '#92400E' },
  dockSwapChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dockSwapChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, maxWidth: '100%', backgroundColor: COLORS.canvasWhite, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 8, paddingVertical: 4 },
  dockSwapChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  armoryName: { fontWeight: '900', fontSize: 12.5, color: INK, textAlign: 'center', width: '100%' },
  tuneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: '#E2DBCF', paddingTop: 6, marginTop: 6 },
  tuneLabel: { fontSize: 11, fontWeight: '800', color: INK },
  tuneValue: { fontSize: 14, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  tuneMath: { fontSize: 10, fontWeight: '700', color: TONE.spent },
  tunePip: { width: 8, height: 5, borderRadius: 2, backgroundColor: '#D8D0C4' },
  tierPipAbsent: { opacity: 0.25 },
  armoryRarity: { fontSize: 9, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  armoryDesc: { fontSize: 10, color: INK, textAlign: 'center', opacity: 0.8 },
  refundBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, marginBottom: 2, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 2, borderColor: INK, backgroundColor: TONE.coinPale, maxWidth: 536, alignSelf: 'center', width: '94%' },
  refundBannerTitle: { fontWeight: '900', fontSize: 13, color: INK },
  refundBannerSub: { fontSize: 11, color: INK, opacity: 0.8 },
  refundAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.canvasWhite, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 10, paddingVertical: 6 },
  refundAllText: { fontWeight: '900', fontSize: 12, color: INK },
  refundChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.canvasWhite, borderRadius: 6, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 7, paddingVertical: 4 },
  refundChipText: { fontSize: 11, fontWeight: '800', color: INK },
  returnBar: { padding: 12, backgroundColor: COLORS.paperBeige, borderTopWidth: 2, borderTopColor: INK },
  keyReadyBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: TONE.coinPale, borderRadius: 12, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, padding: 12 },
  keyReadyTitle: { fontWeight: '900', fontSize: 14, color: INK },
  keyReadySub: { fontSize: 12, fontWeight: '600', color: INK, opacity: 0.85 },
});

export default Camp;
