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
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TouchableOpacity, TextInput, Image, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Circle, Defs, Ellipse, Line, Path, RadialGradient, Rect, Stop, Svg } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import {
  CraftIcon,
  ManilaTabs,
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
  type CraftIconName,
  type ManilaTabItem,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { SettingsSheet } from '@/components/SettingsSheet';
import { FighterAvatar } from '@/components/fighters';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { WeaponAvatar } from '@/components/weapons';
import type { FighterReactionEvent, FighterReactionType } from '@/utils/fighterAnimations';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  BTN_PRESS,
  EASE,
  IDLE_LOOP,
  MS,
  SCALE,
  SHAKE,
  SPRING,
  SQUASH_TIER,
  STAGGER,
  STAYS,
  geometricShakeKeyframes,
  staggerDelay,
  volumeScale,
} from '@/utils/motion';
import type { CharacterName, Weapon } from '@/types';
import { band, sfx } from '@/audio';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { FightEffectsStorage } from '@/utils/fxSettingsStorage';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { useEvoCounterExplainer } from './EvoCounterExplainer';
import type { AdventureSave, LevelDef, SynergyAttrId, UpgradeDef } from '../types';
import { BOUNTIES, isBountyUnlocked } from '../data/bounties';
import { summarize, type BattleRecord } from '../history';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { FIGHTERS } from '../data/fighters';
import { ACTIVE_TREE_CAP } from '../data/skillTrees';
import { readyMapKeys } from '../data/mapKeys';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, TUNING_MULTIPLIERS, formatStat, weaponStatLines } from '../data/weaponStats';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { getArmoryWeapon } from '../data/armory';
import { WEAPON_ROLES, weaponRole } from '../data/weaponRoles';
import { unlockHint } from '../data/rewards';
import { CageBarsSvg, CagePadlockSvg } from './RescueArt';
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
  isSkillTreeKnown,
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
  SYNERGY_FILTER_GROUPS,
  expandFilterGroups,
} from '../ui/synergyMeta';
import {
  activeScalingPassiveFor,
  beltSynergyAttrSetWithOrder,
  summarizeBeltSynergiesWithOrder,
} from '../loadout';
import { buildBeltSlotDescriptors, type BeltSlotDescriptor } from '../ui/evolutionViewModel';
import SkillTree, { StarPool } from './SkillTree';
import BattleHistory from './BattleHistory';
import { FocusedWeaponBar } from './armory/FocusedWeaponBar';
import { SynergyFilterBar } from './armory/SynergyFilterBar';
import { TactileSpringPressable, WeaponBeltBanners } from './armory/WeaponBeltStrip';
import {
  DraggableBeltSlot,
  resolveUnderstudyDragPreview,
  useDeclarativeBeltDrag,
} from './armory/DeclarativeBeltReorder';
import WeaponExplainer from './WeaponExplainer';
import BountyBoard from './BountyBoard';
import { FighterPassivesList, SynergySummaryChips } from './SharedCards';
import { CoinPill, INK, PopIn, TONE } from './ui';
import { SpotlightHelpButton, SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { useWardrobe } from '@/context/WardrobeContext';
import { countEquippedCosmetics } from '@/rig/wardrobeStore';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function isCampSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_CAMP_SVG =
  isCampSvgEl(Svg) && isCampSvgEl(Path) && isCampSvgEl(Rect) && isCampSvgEl(Circle) && isCampSvgEl(Line);
const HAS_CAMP_GRAD = isCampSvgEl(Defs) && isCampSvgEl(RadialGradient) && isCampSvgEl(Stop) && isCampSvgEl(Ellipse);

export type CampTab = 'fighters' | 'armory' | 'workshop' | 'bounties' | 'history';

/** The sections of Camp, in menu order. */
const SECTIONS: { id: CampTab; title: string; icon: IconName; craftIcon: CraftIconName }[] = [
  { id: 'fighters', title: 'Fighters', icon: 'lorc/tree-branch', craftIcon: 'star' },
  { id: 'armory', title: 'Armory', icon: 'lorc/gems', craftIcon: 'swords' },
  { id: 'workshop', title: 'Workshop', icon: 'lorc/gear-hammer', craftIcon: 'gear' },
  { id: 'bounties', title: 'Bounties', icon: 'lorc/trophy', craftIcon: 'trophy' },
  { id: 'history', title: 'History', icon: 'delapouite/scroll-quill', craftIcon: 'book' },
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
  /** 1-tap jump into 1-4D Training Lab sandbox with current build */
  onTestLoadout?: (activeTab?: CampTab | null) => void;
  /** Reload the save after a Backup Code restore from the Camp Settings sheet */
  onSaveRestored?: () => void;
  /** Replay the 1-1 walkthrough from the Camp Settings sheet */
  onReplayWalkthrough?: () => void;
}

const NO_BATTLES: readonly BattleRecord[] = [];

/** The player's Armory, in the order it was won. */
const armoryWeapons = (save: AdventureSave): Weapon[] =>
  save.armory.map(id => getArmoryWeapon(id)).filter((w): w is Weapon => !!w);

/** Extract a punchy 2–3 word archetype tag from a fighter's blurb prefix (e.g. "Scrappy Brawler"). */
const fighterArchetypeTag = (blurb: string): string => {
  const raw = blurb.split(':')[0]?.trim() ?? '';
  return raw
    .split(/\s+/)
    .map(word => (word ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ');
};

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
  const { width: viewportW } = useWindowDimensions();
  const isNarrow = viewportW < 360;
  const { openItemFeedback } = useItemFeedback();
  const { setActiveFighter } = useEvoCounterExplainer();
  useEffect(() => {
    setActiveFighter(save.selectedFighter);
  }, [save.selectedFighter, setActiveFighter]);
  const reducedMotion = useReducedMotion();
  const { openStyleStore, getLoadout } = useWardrobe();
  /** The open section; null is the menu */
  const [tab, setTab] = useState<CampTab | null>(initialTab ?? null);
  /** Deep-linked bounty ID from WeaponExplainer's locked evolution card */
  const [highlightBountyId, setHighlightBountyId] = useState<string | null>(initialBountyId ?? null);
  /** Inline tooltip shown when tapping a dashed W1 / W2 / SHOP locked belt slot */
  const [lockedSlotTip, setLockedSlotTip] = useState<BeltSlotDescriptor | null>(null);
  /** Global SettingsSheet (Music, SFX, Haptics, visuals, Text Size, keys, backup…) */
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [treeFighter, setTreeFighter] = useState<CharacterName | null>(null);
  const [reactions, setReactions] = useState<Partial<Record<CharacterName, FighterReactionEvent>>>({});
  const [slotsFullNote, setSlotsFullNote] = useState<'charms' | null>(null);
  const [slotsFullSeq, setSlotsFullSeq] = useState(0);
  /** The Armory weapon tapped last: explained in full under the slots */
  const [armoryFocus, setArmoryFocus] = useState<string | null>(null);
  /** Armory filter, search, sort, belt swap selection, Auto-Equip undo, and 3 Presets */
  const [quickFilter, setQuickFilter] = useState<ArmoryQuickFilter>('all');
  const [selectedSynergies, setSelectedSynergies] = useState<SynergyFilterToken[]>([]);
  const [synergyMatchMode, setSynergyMatchMode] = useState<SynergyMatchMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<ArmorySortMode>('shelves');
  /** Frozen belt snapshot so inspecting or equipping never shuffles tiles out from under you */
  const [sortAnchorCharms, setSortAnchorCharms] = useState<string[]>(() => equippedCharms(save));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [autoUndo, setAutoUndo] = useState<{
    prevCharms: readonly string[];
    prevEquippedEvolutions: Record<string, string>;
    summary: string;
  } | null>(null);
  const [presets, setPresets] = useState<(LoadoutPreset | null)[]>(() => loadLoadoutPresets());
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [armoryTray, setArmoryTray] = useState<'presets' | 'filter' | 'search' | null>(null);
  const reactionSeq = useRef(0);
  const lastArmoryTapRef = useRef<{ id: string; at: number } | null>(null);
  const campScrollRef = useRef<ScrollView | null>(null);
  const dockScrollRef = useRef<ScrollView | null>(null);
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const spotlightsDisabled = Boolean(spotlight?.persisted.disabledAll);
  const spotlightActiveRef = useRef(Boolean(spotlight?.isActive));
  spotlightActiveRef.current = Boolean(spotlight?.isActive);
  const hasAnyUnlockedEvo = (save.unlockedWeaponEvolutions?.length ?? 0) > 0;
  const focusedWeaponHasUnlockedEvo = Boolean(
    armoryFocus && hasAnyUnlockedEvo && unlockedEvolutionsForWeapon(save, armoryFocus).length > 0
  );
  const skillTreeKnown = isSkillTreeKnown(save);

  useEffect(() => {
    if (!triggerTour || treeFighter) return;
    const t = setTimeout(() => {
      if (spotlightActiveRef.current) return;
      if (tab === null) {
        let started = false;
        if (save.workshopUnlocked) {
          started = triggerTour('adv_camp_hub', { speaker: save.selectedFighter });
        }
        if (!started && save.unlockedFighters.length > 1) {
          triggerTour('adv_camp_fighters', { speaker: save.selectedFighter });
        }
      } else if (tab === 'armory' && save.armory.length > 0) {
        const started = triggerTour('adv_armory_and_evolutions', { speaker: save.selectedFighter });
        if (!started && focusedWeaponHasUnlockedEvo) {
          triggerTour('adv_armory_evolutions', { speaker: save.selectedFighter });
        }
      } else if (tab === 'workshop' && save.workshopUnlocked) {
        triggerTour('adv_workshop_upgrades', { speaker: save.selectedFighter });
      }
    }, 320);
    return () => clearTimeout(t);
  }, [
    triggerTour,
    tab,
    treeFighter,
    save.selectedFighter,
    save.armory.length,
    save.workshopUnlocked,
    save.unlockedFighters.length,
    focusedWeaponHasUnlockedEvo,
  ]);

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

  // Cozy campfire vibes + harp + pizz in Camp; stop cleanly on unmount if still on camp
  useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') {
      band.playScreenMusic('camp');
    }
    return () => {
      if (typeof band?.setLoadoutPreview === 'function') {
        band.setLoadoutPreview(null);
      }
      if (typeof band?.releaseScreenMusic === 'function') {
        band.releaseScreenMusic('camp');
      } else if (typeof band?.stop === 'function' && band.current === 'camp') {
        band.stop();
      }
    };
  }, []);

  // Camp Armory live weapon preview: calmly layer equipped weapons' own repeating instruments
  const prevArmoryCharmsRef = useRef<readonly string[]>([]);
  const wasArmoryOpenRef = useRef(false);
  const armoryCharms = equippedCharms(save);
  const armoryWeaponsKey = armoryCharms.map(id => `${id}:${weaponLevel(save, id)}`).join('|');
  const isArmoryOpen = tab === 'armory';

  useEffect(() => {
    if (typeof band?.setLoadoutPreview !== 'function') return;
    if (!isArmoryOpen) {
      if (wasArmoryOpenRef.current) {
        wasArmoryOpenRef.current = false;
        prevArmoryCharmsRef.current = [];
        band.setLoadoutPreview(null);
      }
      return;
    }
    const prevWeapons = wasArmoryOpenRef.current ? prevArmoryCharmsRef.current : [];
    const newlyAdded = wasArmoryOpenRef.current
      ? armoryCharms.find(id => !prevWeapons.includes(id)) ?? null
      : null;
    wasArmoryOpenRef.current = true;
    prevArmoryCharmsRef.current = armoryCharms;
    const weaponLevels: Record<string, number> = {};
    for (const id of armoryCharms) weaponLevels[id] = weaponLevel(save, id);
    band.setLoadoutPreview({
      phase: 'overworld',
      weapons: armoryCharms,
      weaponLevels,
      highlightWeaponId: newlyAdded,
    });
  }, [isArmoryOpen, armoryWeaponsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Instant tab switching (zero exit-before-mount dead-air delay so Camp taps respond on frame 1!)
  const open = (next: CampTab | null) => {
    setTab(next);
    setTreeFighter(null);
    setSlotsFullNote(null);
    setSelectedSlot(null);
    setLockedSlotTip(null);
    setArmoryTray(null);
    if (next === 'armory') {
      setSortAnchorCharms(equippedCharms(save));
      lastArmoryTapRef.current = null;
    }
  };

  const openSkillTree = (name: CharacterName) => {
    setTreeFighter(name);
  };

  const closeSkillTree = () => {
    setTreeFighter(null);
  };

  const fireFighterReaction = (name: CharacterName, type: FighterReactionType) => {
    reactionSeq.current += 1;
    setReactions(prev => ({ ...prev, [name]: { type, id: reactionSeq.current } }));
  };

  const totalRefundable = refundableCoins(save);
  const charms = useMemo(() => equippedCharms(save), [save]);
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
    setArmoryTray('filter');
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

  const activeFilterCount =
    (quickFilter !== 'all' ? 1 : 0) +
    selectedSynergies.length +
    (sortMode !== 'shelves' ? 1 : 0);
  const savedPresetsCount = presets.filter(Boolean).length;

  // Progressive post-paint mount for long Camp lists (`Fighters` 15 dossiers, `Armory` 60 tiles)
  // so Frame 1 only paints above-the-fold cards (zero >50ms tap stall on iPhone 14).
  // Synchronous full mount under Jest so unit tests inspect every card immediately.
  const isJestEnv = typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
  const [fightersMountCount, setFightersMountCount] = useState(() =>
    isJestEnv ? FIGHTERS.length : 4
  );
  const [armoryMountStep, setArmoryMountStep] = useState(() =>
    isJestEnv ? 999 : 1
  );

  useEffect(() => {
    if (isJestEnv) return;
    if (tab !== 'fighters') {
      setFightersMountCount(4);
      return;
    }
    if (fightersMountCount >= FIGHTERS.length) return;
    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        setFightersMountCount(c => Math.min(FIGHTERS.length, c + 4));
      }, 0);
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [tab, fightersMountCount, isJestEnv]);

  useEffect(() => {
    if (isJestEnv) return;
    if (tab !== 'armory') {
      setArmoryMountStep(1);
      return;
    }
    if (armoryMountStep >= WEAPON_ROLES.length) return;
    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        setArmoryMountStep(s => Math.min(WEAPON_ROLES.length, s + 2));
      }, 0);
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [tab, armoryMountStep, isJestEnv]);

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
      if (typeof band?.previewWeaponJoin === 'function') {
        band.previewWeaponJoin(weaponId, weaponLevel(save, weaponId));
      } else {
        band.audition(weaponId);
      }
    } else {
      sfx('back');
    }
    setSlotsFullNote(null);
    setSelectedSlot(null);
    setAutoUndo(null);
    onChange(toggleCharm(save, weaponId));
  };

  const handleSwapIntoSlot = (slotIdx: number, newWeaponId: string) => {
    const oldId = charms[slotIdx];
    if (!oldId || oldId === newWeaponId || charms.includes(newWeaponId)) return;
    if (typeof band?.previewWeaponJoin === 'function') {
      band.previewWeaponJoin(newWeaponId, weaponLevel(save, newWeaponId));
    } else {
      band.audition(newWeaponId);
    }
    const nextCharms = [...charms];
    nextCharms[slotIdx] = newWeaponId;
    setSlotsFullNote(null);
    setSelectedSlot(slotIdx);
    setArmoryFocus(newWeaponId);
    setAutoUndo(null);
    onChange({ ...save, charms: nextCharms });
  };

  const handleNudgeSlot = useCallback(
    (from: number, to: number) => {
      if (to < 0 || to >= charms.length || from === to) return;
      sfx('click');
      setAutoUndo(null);
      onChange(reorderCharmSlots(save, from, to));
      setSelectedSlot(to);
    },
    [charms.length, onChange, save]
  );

  const canDragReorder = charms.length > 1;
  const beltDrag = useDeclarativeBeltDrag({
    unlockedCount: charms.length,
    enabled: canDragReorder,
    onReorder: handleNudgeSlot,
  });

  const previewUnderstudyText = useMemo(
    () =>
      resolveUnderstudyDragPreview(
        charms,
        beltDrag.dragState,
        id => getArmoryWeapon(id, builds)?.name
      ),
    [charms, beltDrag.dragState, builds]
  );

  const handleAutoEquip = () => {
    const prevCharms = [...charms];
    const prevEquippedEvolutions = { ...(save.equippedEvolutions ?? {}) };
    const result = autoBuildLoadout(save, returnLevel);
    sfx('confirm');
    setAutoUndo({ prevCharms, prevEquippedEvolutions, summary: result.summary });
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
    setAutoUndo(null);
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

  const saveRef = useRef(save);
  saveRef.current = save;
  const charmsRef = useRef(charms);
  charmsRef.current = charms;
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const spotlightRef = useRef(spotlight);
  spotlightRef.current = spotlight;

  const handleBuyUpgrade = useCallback((upgradeId: UpgradeDef['id'], isSpotlightFirstBuy: boolean) => {
    sfx('unlock');
    if (isSpotlightFirstBuy) spotlightRef.current?.notifyTargetActivated('workshop:first-buyable');
    onChangeRef.current(buyUpgrade(saveRef.current, upgradeId));
  }, []);

  const handleRefundUpgrade = useCallback((upgradeId: UpgradeDef['id']) => {
    sfx('coin');
    onChangeRef.current(refundUpgrade(saveRef.current, upgradeId));
  }, []);

  const handleArmoryTilePress = useCallback((weaponId: string, isSpotlightArmoryWeapon: boolean) => {
    const curSave = saveRef.current;
    const curCharms = charmsRef.current;
    const slot = curCharms.indexOf(weaponId);
    const now = Date.now();
    const isDoubleTap =
      lastArmoryTapRef.current !== null &&
      lastArmoryTapRef.current.id === weaponId &&
      now - lastArmoryTapRef.current.at <= DOUBLE_TAP_MS;

    setArmoryFocus(weaponId);
    setLockedSlotTip(null);
    setSelectedSlot(slot >= 0 ? slot : null);
    if (isSpotlightArmoryWeapon) {
      spotlightRef.current?.notifyTargetActivated('armory:first-weapon');
    }

    if (isDoubleTap) {
      lastArmoryTapRef.current = null;
      const equipped = curCharms.includes(weaponId);
      if (!equipped && curCharms.length >= slotsRef.current) {
        sfx('back');
        setSlotsFullNote('charms');
        setSlotsFullSeq(n => n + 1);
        return;
      }
      if (!equipped) {
        if (typeof band?.previewWeaponJoin === 'function') {
          band.previewWeaponJoin(weaponId, weaponLevel(curSave, weaponId));
        } else {
          band.audition(weaponId);
        }
      } else {
        sfx('back');
      }
      setSlotsFullNote(null);
      setSelectedSlot(null);
      setAutoUndo(null);
      onChangeRef.current(toggleCharm(curSave, weaponId));
    } else {
      lastArmoryTapRef.current = { id: weaponId, at: now };
      sfx('click');
    }
  }, []);

  const renderUpgrade = (u: UpgradeDef, staggerIndex: number) => {
    const tier = upgradeTier(save, u.id);
    const cost = upgradeCost(save, u.id);
    const spent = upgradeSpentCoins(save, u.id);
    const isSpotlightFirstBuy = u.id === firstBuyableUpgradeId;
    return (
      <CampUpgradeCard
        key={u.id}
        upgrade={u}
        tier={tier}
        cost={cost}
        spent={spent}
        canBuy={canBuyUpgrade(save, u.id)}
        isSpotlightFirstBuy={isSpotlightFirstBuy}
        delayMs={staggerDelay(staggerIndex, Math.max(1, totalWorkshopCards), STAGGER.card)}
        reducedMotion={reducedMotion}
        scrollRef={campScrollRef}
        onBuy={handleBuyUpgrade}
        onRefund={handleRefundUpgrade}
      />
    );
  };

  const renderArmoryTile = (w: Weapon, idx: number, count: number) => {
    const slot = charms.indexOf(w.id);
    const wLevel = weaponLevel(save, w.id);
    const unlockedEvoCount = unlockedEvolutionsForWeapon(save, w.id).length;
    const matchedEvoCount = filterMatchByWeapon.get(w.id)?.matchingEvoIds.size ?? 0;
    const isSpotlightArmoryWeapon = w.id === firstArmoryWeaponId;
    return (
      <CampArmoryTile
        key={w.id}
        weapon={w}
        slot={slot}
        isViewing={armoryFocus === w.id}
        wLevel={wLevel}
        unlockedEvoCount={unlockedEvoCount}
        matchedEvoCount={matchedEvoCount}
        isSpotlightArmoryWeapon={isSpotlightArmoryWeapon}
        animateEntry={idx < 12}
        delayMs={staggerDelay(idx, Math.max(1, count), STAGGER.card)}
        scrollRef={campScrollRef}
        onPressTile={handleArmoryTilePress}
      />
    );
  };

  const battles = summarize(history);
  const statusOf = (id: CampTab): SectionStatus => {
    switch (id) {
      case 'fighters': {
        if (!skillTreeKnown) {
          return {
            sub: `${save.selectedFighter} · ${save.unlockedFighters.length}/${FIGHTERS.length} friends rescued`,
            badge: false,
          };
        }
        const unspentSel = availableStars(save, save.selectedFighter);
        const spentSel = fighterStarsSpent(save, save.selectedFighter);
        const canSpendSel = unspentSel > 0 && spentSel < ACTIVE_TREE_CAP;
        return {
          sub: canSpendSel
            ? `${unspentSel}★ to spend`
            : `${save.selectedFighter} · ${spentSel}★`,
          badge: hasUnspentStars(save),
        };
      }
      case 'armory':
        return {
          sub: save.armory.length === 0 ? 'No weapons yet' : `${charms.length}/${slots} belt · ${save.armory.length} owned`,
          badge: charms.length < Math.min(slots, save.armory.length),
        };
      case 'workshop':
        return save.workshopUnlocked
          ? {
              sub: totalRefundable > 0 ? `${totalRefundable}¢ invested` : `${slots}/6 belt slots`,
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
        <View style={{ flex: 1 }}>
          <BountyBoard
            save={save}
            onClose={() => {
              setHighlightBountyId(null);
              open(null);
            }}
            backLabel="Back to camp"
            {...bountyExtraProps}
          />
        </View>
      </View>
    );
  }

  const section = SECTIONS.find(x => x.id === tab);
  const practiceUnlocked = (save.stars['1-4'] ?? 0) >= 1 || save.seenMechanics.includes('practice');
  const showTestLoadoutBtn = Boolean(onTestLoadout) && practiceUnlocked && !treeFighter && (tab === null || LOADOUT_TABS.has(tab));
  const sectionRows = SECTIONS.map(x => ({ ...x, status: statusOf(x.id) }));
  const activeTourId =
    tab === 'armory'
      ? 'adv_armory_and_evolutions'
      : tab === 'workshop'
        ? 'adv_workshop_upgrades'
        : tab === null
          ? 'adv_camp_hub'
          : null;
  const showTourHelpBtn = Boolean(
    activeTourId &&
      !treeFighter &&
      !spotlightsDisabled
  );
  const wornCosmeticsCount = countEquippedCosmetics(getLoadout(save.selectedFighter));
  const campSectionTabs: ManilaTabItem[] = sectionRows.map(s => ({
    key: s.id,
    label: s.title,
    icon: s.icon,
    disabled: Boolean(s.status.locked),
    badge: s.status.badge ? '!' : undefined,
    testID: `camp-section-tabs-${s.id}`,
  }));

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <PaperTextureLayer tone="walnut" opacity={0.8} />
      <View pointerEvents="none" style={st.walnutOuterStitch} />
      <View style={{ flex: 1 }}>
        {tab === 'fighters' && treeFighter ? (
          <View style={st.topCream}>
            <PaperTextureLayer tone="cream" opacity={0.55} />
            <View pointerEvents="none" style={st.topCreamStitch} />
            <TouchableOpacity
              testID="skill-tree-back"
              onPress={() => { sfx('back'); closeSkillTree(); }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              style={st.back}
              accessibilityLabel="Back to fighters"
            >
              <View pointerEvents="none" style={st.backStitch} />
              <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
            </TouchableOpacity>
            <FighterAvatar character={treeFighter} size={32} mood="anticipation" framed animate={false} lightweight />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.treeHeadName} numberOfLines={1}>{treeFighter}</Text>
              <Text style={st.treeHeadSub} numberOfLines={1}>
                {fighterStarsSpent(save, treeFighter)}/{ACTIVE_TREE_CAP}★ spent
              </Text>
            </View>
            {!spotlightsDisabled && (
              <SpotlightHelpButton
                tourId="adv_skill_tree_walkthrough"
                compact
                testID="skill-tree-help-btn"
              />
            )}
            <SpotlightTarget id="skill:stars">
              <View testID="camp-stars">
                <StarPool save={save} fighter={treeFighter} testID="skill-tree-stars" />
              </View>
            </SpotlightTarget>
          </View>
        ) : (
          <View style={st.topWalnutChrome}>
            <NineSlicePlate
              source={NB3_HUB_ASSETS.workbenchHeader}
              slice={NB3_HUB_SLICES.workbenchHeader.slice}
              edgeWidth={NB3_HUB_SLICES.workbenchHeader.edgeWidth}
            />
            <View style={st.top}>
              <TouchableOpacity
                onPress={() => { sfx('back'); if (tab) open(null); else onClose(); }}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={st.back}
                accessibilityLabel={tab ? 'Back to camp' : 'Back to map'}
              >
                <View pointerEvents="none" style={st.backStitch} />
                <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
              </TouchableOpacity>
              <View style={st.titleRow}>
                {tab === null && !isNarrow && <CraftIcon name="campfire" size={22} sticker />}
                <Text style={[st.title, isNarrow && st.titleNarrow]} numberOfLines={1}>{(section?.title ?? 'Camp').toUpperCase()}</Text>
              </View>
              {showTestLoadoutBtn && (
                <TouchableOpacity
                  testID="camp-test-loadout"
                  onPress={() => { sfx('confirm'); onTestLoadout?.(tab); }}
                  hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                  style={st.testLoadoutBtn}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Practice in Training Arena"
                >
                  <CraftIcon name="target" size={15} />
                  <Text style={st.testLoadoutText} numberOfLines={1}>Practice</Text>
                </TouchableOpacity>
              )}
              {showTourHelpBtn && activeTourId && (
                <SpotlightHelpButton
                  tourId={activeTourId}
                  compact
                  testID="camp-help-btn"
                />
              )}
              {tab === null && (
                <TouchableOpacity
                  testID="camp-open-settings"
                  onPress={() => { sfx('click'); setSettingsOpen(true); }}
                  style={[st.headerSettingsBtn, isNarrow && st.headerSettingsBtnNarrow]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Settings"
                >
                  <View style={st.headerSettingsCircle}>
                    <View pointerEvents="none" style={st.backStitch} />
                    <CraftIcon name="gear" size={20} />
                  </View>
                </TouchableOpacity>
              )}
              {tab === 'fighters' || !save.coinsUnlocked ? (
                <StarPool save={save} testID="camp-stars" />
              ) : (
                <SpotlightTarget id="workshop:coins" enabled={tab === 'workshop'}>
                  <CoinPill coins={save.coins} compact />
                </SpotlightTarget>
              )}
            </View>

            {/* Physical Manila folder tabs when browsing Camp sections (horizontally scrollable on 320px/375px) */}
            {tab !== null && (
              <View style={st.manilaRail}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={st.manilaScrollContent}
                >
                  <ManilaTabs
                    testID="camp-section-tabs"
                    tabs={campSectionTabs}
                    activeKey={tab}
                    variant="cream"
                    compact
                    onSelect={key => {
                      if (key === tab) return;
                      sfx('click');
                      open(key as CampTab);
                    }}
                    style={st.campManilaTabs}
                  />
                </ScrollView>
                <View pointerEvents="none" style={st.manilaLip} />
              </View>
            )}
          </View>
        )}

        {totalRefundable > 0 && tab === 'workshop' && save.workshopUnlocked && (
          <View style={st.refundBannerWrap}>
            <PaperSurface
              tone="gold"
              stitched
              stitchInset={3}
              elevation="sm"
              radius={11}
              borderWidth={1.5}
              borderColor={PAPER.goldEdge}
              contentStyle={st.refundBanner}
            >
              <Text style={st.refundBannerTitle} numberOfLines={1}>100% Refunds Anytime</Text>
              <StitchedButton
                testID="camp-refund-all"
                variant="cream"
                size="sm"
                icon="lorc/recycle"
                label={`Refund All (+${totalRefundable}¢)`}
                onPress={() => { sfx('coin'); onChange(refundAllCamp(save)); }}
              />
            </PaperSurface>
          </View>
        )}

      <ScrollView
        ref={campScrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 24 }]}
      >
        {tab === null && (
          <View style={st.campHubWrap}>
            {/* NB3 Camp Meadow Tent & Striped Paper Awning Diorama with gentle swaying paper lanterns */}
            <View style={st.awningCard} testID="camp-awning-backdrop">
              <View pointerEvents="none" style={st.awningImgWrap}>
                <Image
                  source={NB3_HUB_ASSETS.campAwningBackdrop}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                  style={st.fullImg}
                />
              </View>
              <CampAwningLanterns active={!settingsOpen} />
              <View pointerEvents="none" style={st.awningScrim}>
                <Text style={st.awningCaption} numberOfLines={1}>
                  ADVENTURER&apos;S CAMP · BETWEEN FIGHTS
                </Text>
              </View>
            </View>
            <View style={st.hubGrid}>
            {sectionRows.slice(0, 4).map((x, idx) => {
              const tabTargetId =
                x.id === 'fighters'
                  ? 'camp:tab-fighters'
                  : x.id === 'armory'
                    ? 'camp:tab-armory'
                    : x.id === 'workshop'
                      ? 'camp:tab-workshop'
                      : 'camp:tab-bounties';
              const tabTargetEnabled =
                x.id === 'fighters'
                  ? save.unlockedFighters.length > 1
                  : x.id === 'armory'
                    ? save.armory.length > slots
                    : x.id === 'workshop'
                      ? save.workshopUnlocked
                      : save.bountiesUnlocked;
              return (
                <PopIn key={x.id} delay={staggerDelay(idx, 6, STAGGER.card)} style={st.hubTileWrap}>
                  <SpotlightTarget id={tabTargetId} enabled={tabTargetEnabled} scrollRef={campScrollRef}>
                    <CampMenuTile
                      id={x.id}
                      title={x.title}
                      craftIcon={x.craftIcon}
                      status={x.status}
                      reduced={reducedMotion}
                      onPress={() => {
                        sfx('click');
                        spotlight?.notifyTargetActivated(tabTargetId);
                        open(x.id);
                      }}
                    />
                  </SpotlightTarget>
                </PopIn>
              );
            })}

            <PopIn delay={staggerDelay(4, 6, STAGGER.card)} style={st.hubTileWrap}>
              <View style={st.styleTileHost}>
                <WashiTape variant="gold" angle={12} width={38} height={11} opacity={0.86} style={st.styleTileTape} />
                <TactileSpringPressable
                  testID="camp-open-style-store"
                  onPress={() => {
                    sfx('confirm');
                    openStyleStore(save.selectedFighter);
                  }}
                  pressScale={BTN_PRESS.scale}
                  pressTranslateY={BTN_PRESS.smallTranslateY}
                  accessibilityRole="button"
                  accessibilityLabel={`Open Style Store for ${save.selectedFighter}`}
                  style={[st.hubTile, st.styleStoreTile]}
                >
                  <NineSlicePlate
                    source={NB3_HUB_ASSETS.cardCream}
                    slice={NB3_HUB_SLICES.cardCream.slice}
                    edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
                  />
                  <View style={[st.hubIconPlate, st.styleStoreIconPlate]}>
                    <CraftIcon name="jester" size={28} sticker />
                  </View>
                  <Text style={st.hubTitle} numberOfLines={1}>Style</Text>
                  <Text style={st.hubSub} numberOfLines={2}>
                    {wornCosmeticsCount > 0 ? `${wornCosmeticsCount} worn` : 'Outfits & emotes'}
                  </Text>
                </TactileSpringPressable>
              </View>
            </PopIn>

            {sectionRows.slice(4).map(x => (
              <PopIn key={x.id} delay={staggerDelay(5, 6, STAGGER.card)} style={st.hubTileWrap}>
                <CampMenuTile
                  id={x.id}
                  title={x.title}
                  craftIcon={x.craftIcon}
                  status={x.status}
                  reduced={reducedMotion}
                  onPress={() => {
                    sfx('click');
                    open(x.id);
                  }}
                />
              </PopIn>
            ))}
            </View>
          </View>
        )}

        {tab === 'history' && <BattleHistory history={history} save={save} onRateBattle={onRateBattle} />}

        {tab === 'fighters' && treeFighter && (
          <SkillTree
            save={save}
            fighter={treeFighter}
            onChange={onChange}
            onBack={closeSkillTree}
            scrollRef={campScrollRef}
            hideHeader
          />
        )}

        {tab === 'fighters' && !treeFighter && (
          <>
            {readyMapKeys(save).length > 0 && (
              <TactileSpringPressable
                testID="camp-key-ready-banner"
                pressScale={BTN_PRESS.scale}
                pressTranslateY={BTN_PRESS.smallTranslateY}
                onPress={onClose}
                style={st.keyReadyHost}
              >
                <WashiTape variant="cream" angle={-10} width={44} height={12} opacity={0.85} style={st.keyReadyTape} />
                <PaperSurface
                  tone="gold"
                  stitched
                  stitchInset={4}
                  elevation="sm"
                  radius={12}
                  borderWidth={1.75}
                  borderColor={PAPER.goldEdge}
                  style={st.goldCardLedge}
                  contentStyle={st.keyReadyBanner}
                >
                  <CraftIcon name="key" tone="gold" size={30} sticker />
                  <View style={{ flex: 1 }}>
                    <Text style={st.keyReadyTitle}>Golden Key Ready on the Map!</Text>
                    <Text style={st.keyReadySub}>Tap the Golden Key on the map to free a caged friend.</Text>
                  </View>
                </PaperSurface>
              </TactileSpringPressable>
            )}
            {FIGHTERS.slice(0, fightersMountCount).map((f, fIdx) => {
              const unlocked = save.unlockedFighters.includes(f.name);
              const selected = save.selectedFighter === f.name;
              const spent = fighterStarsSpent(save, f.name);
              const unspent = availableStars(save, f.name);
              const canSpendStars = skillTreeKnown && unlocked && unspent > 0 && spent < ACTIVE_TREE_CAP;
              const isReacting = Boolean(reactions[f.name]);
              const isAvatarLive = selected || isReacting;
              const dossierBody = (
                <>
                  {unlocked && (
                    <>
                      <WashiTape
                        variant={selected ? 'gold' : 'cream'}
                        angle={-22}
                        width={42}
                        height={12}
                        opacity={0.84}
                        style={st.dossierTapeLeft}
                      />
                      <WashiTape
                        variant={selected ? 'gold' : 'cream'}
                        angle={22}
                        width={42}
                        height={12}
                        opacity={0.84}
                        style={st.dossierTapeRight}
                      />
                    </>
                  )}
                  <PaperSurface
                    tone={unlocked ? 'cream' : 'creamMuted'}
                    stitched={unlocked}
                    stitchInset={4}
                    stitchColor={selected ? 'rgba(169, 125, 22, 0.45)' : undefined}
                    elevation={selected ? 'md' : unlocked ? 'sm' : 'none'}
                    radius={14}
                    borderWidth={selected ? 2.25 : 1.75}
                    borderColor={selected ? PAPER.goldDark : unlocked ? PAPER.kraftRim : '#8C7A68'}
                    style={[st.cardLedge, selected && st.fighterSelectedLedge]}
                    contentStyle={st.fighter}
                  >
                    <View testID={`camp-fighter-${f.name}`} style={{ gap: 9 }}>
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
                            {isAvatarLive ? (
                              <FighterAvatar
                                testID={`camp-fighter-avatar-${f.name}`}
                                character={f.name}
                                size={50}
                                mood="idle"
                                reaction={reactions[f.name] ?? null}
                                animate
                                lightweight={false}
                                framed
                                interactive
                              />
                            ) : (
                              <Pressable onPress={() => fireFighterReaction(f.name, 'pet')}>
                                <FighterAvatar
                                  testID={`camp-fighter-avatar-${f.name}`}
                                  character={f.name}
                                  size={50}
                                  mood="idle"
                                  animate={false}
                                  lightweight
                                  framed
                                />
                              </Pressable>
                            )}
                          </View>
                        ) : (
                          <View
                            testID={`camp-fighter-caged-${f.name}`}
                            style={st.cagedThumb}
                            accessibilityLabel="Locked friend silhouette inside a cage"
                          >
                            <FighterAvatar
                              testID={`camp-fighter-silhouette-${f.name}`}
                              character={f.name}
                              size={46}
                              mood="urgent"
                              animate={false}
                              lightweight
                              silhouette
                            />
                            <View style={StyleSheet.absoluteFill} pointerEvents="none">
                              <CageBarsSvg width={56} height={56} side="full" />
                            </View>
                            <View style={st.cagedLock} pointerEvents="none">
                              <CagePadlockSvg size={16} />
                            </View>
                          </View>
                        )}
                        <TouchableOpacity
                          style={{ flex: 1, minWidth: 0 }}
                          activeOpacity={unlocked ? 0.9 : 1}
                          disabled={!unlocked}
                          onLongPress={() => {
                            sfx('confirm');
                            openItemFeedback({ targetType: 'fighter', targetId: f.name });
                          }}
                          delayLongPress={900}
                          testID={`camp-fighter-feedback-${f.name}`}
                        >
                          <Text style={st.fighterName} numberOfLines={1}>
                            {unlocked ? f.name : 'Caged Friend'}
                          </Text>
                          <Text style={unlocked ? st.fighterTag : st.fighterBlurb} numberOfLines={unlocked ? 1 : 2}>
                            {unlocked
                              ? fighterArchetypeTag(f.blurb)
                              : `${unlockHint({ kind: 'fighter', id: f.name }, save) ?? 'Find a Golden Key on the map to free this friend.'}`}
                          </Text>
                        </TouchableOpacity>
                        {!unlocked && (
                          <PaperSticker borderPx={1.5} showShadow={false}>
                            <View style={st.cagedTag}>
                              <Text style={st.cagedTagText}>CAGED</Text>
                            </View>
                          </PaperSticker>
                        )}
                        {unlocked && !selected && (
                          <StitchedButton
                            size="sm"
                            variant="cream"
                            label="Use"
                            onPress={() => {
                              sfx('confirm');
                              fireFighterReaction(f.name, 'joy');
                              onChange({ ...save, selectedFighter: f.name });
                            }}
                          />
                        )}
                        {selected && (
                          <PaperSticker borderPx={1.6} showShadow={false}>
                            <View style={st.usingTag}>
                              <Text style={st.usingText}>USING</Text>
                            </View>
                          </PaperSticker>
                        )}
                      </View>
                      {unlocked && (
                        <>
                          <View style={st.dossierDivider} />
                          <FighterPassivesList
                            fighter={f.name}
                            scalingPassive={activeScalingPassiveFor(save, f.name)}
                            itemTestIdPrefix="camp-passive"
                            frameless
                          />
                          <View style={st.fighterActionRow}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <StitchedButton
                                testID={`camp-open-tree-${f.name}`}
                                variant={canSpendStars ? 'gold' : !skillTreeKnown ? 'cream' : 'gold'}
                                size="md"
                                fullWidth
                                onPress={() => { sfx('confirm'); fireFighterReaction(f.name, 'powerup'); openSkillTree(f.name); }}
                                accessibilityLabel={
                                  canSpendStars
                                    ? `Open ${f.name} Skill Tree — ${unspent} unspent stars available`
                                    : `Open ${f.name} Skill Tree`
                                }
                              >
                                <View style={st.treeBtnInner}>
                                  <CraftIcon name="star" size={17} />
                                  <Text style={st.treeBtnText} numberOfLines={1}>Skill Tree</Text>
                                  <View style={{ flex: 1 }} />
                                  {canSpendStars ? (
                                    <View style={st.treeBtnBadge} testID={`camp-tree-badge-${f.name}`}>
                                      <Text style={st.treeBtnBadgeText}>+{unspent}★</Text>
                                    </View>
                                  ) : skillTreeKnown ? (
                                    <Text style={st.treeBtnSpent}>{spent}★</Text>
                                  ) : null}
                                </View>
                              </StitchedButton>
                            </View>
                            <StitchedButton
                              testID={`camp-style-${f.name}`}
                              variant="cream"
                              size="md"
                              onPress={() => { sfx('click'); openStyleStore(f.name); }}
                              accessibilityLabel={`Open Style Store for ${f.name}`}
                            >
                              <CraftIcon name="jester" size={18} />
                              <Text numberOfLines={1} style={st.styleBtnText}>Style</Text>
                            </StitchedButton>
                          </View>
                        </>
                      )}
                    </View>
                  </PaperSurface>
                </>
              );
              return fIdx < 4 ? (
                <PopIn
                  key={f.name}
                  delay={staggerDelay(fIdx, 4, STAGGER.card)}
                  style={st.dossierHost}
                >
                  {dossierBody}
                </PopIn>
              ) : (
                <View key={f.name} style={st.dossierHost}>
                  {dossierBody}
                </View>
              );
            })}
          </>
        )}

        {tab === 'workshop' && (
          !save.workshopUnlocked ? (
            <PaperSurface
              testID="camp-workshop-locked"
              tone="cream"
              stitched
              elevation="sm"
              radius={14}
              borderWidth={1.75}
              borderColor={PAPER.kraftRim}
              style={st.cardLedge}
              contentStyle={st.lockedWorkshop}
            >
              <View style={st.upgradeIconBox}><Icon name="lorc/padlock" size={26} color={INK} noShadow /></View>
              <Text style={st.fighterName}>Workshop Locked</Text>
              <Text style={[st.fighterBlurb, { textAlign: 'center' }]}>
                {unlockHint({ kind: 'feature', id: 'workshop' }, save)} to unlock upgrades and weapon tuning.
              </Text>
            </PaperSurface>
          ) : (
            <>
              {totalRefundable === 0 && (
                <Text style={st.workshopRefundCaption}>100% coin refunds anytime</Text>
              )}

              <View style={st.sectionHeadRow}>
                <PaperRibbon tone="gold" size="xs" notches="right" stitched label="UPGRADES" />
                <Text style={st.sectionMeta}>{slots}/6 slots</Text>
              </View>
              {loadoutUpgrades.length + mechanicUpgrades.length === 0 ? (
                <Text style={st.blurb}>Play further in the campaign to unlock upgrades.</Text>
              ) : (
                [...loadoutUpgrades, ...mechanicUpgrades].map((u, idx) => renderUpgrade(u, idx))
              )}

              <View style={st.sectionHeadRow}>
                <PaperRibbon tone="cream" size="xs" notches="right" stitched label="WEAPON TUNING" />
                {save.armory.length > 0 && (
                  <Text style={st.sectionMeta}>{save.armory.length} weapons</Text>
                )}
              </View>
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
                    >
                      <PaperSurface
                        tone="cream"
                        stitched
                        stitchInset={4}
                        elevation="sm"
                        radius={13}
                        borderWidth={1.75}
                        borderColor={PAPER.kraftRim}
                        style={st.cardLedge}
                        contentStyle={st.tuningCardContent}
                      >
                        <SpotlightTarget
                          id="workshop:weapon-tuning"
                          enabled={idx === 0}
                          scrollRef={campScrollRef}
                        >
                          <View testID={`camp-weapon-upgrade-${base.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <View style={st.upgradeIconBox}>
                              <PaperSticker borderPx={1.6}>
                                <WeaponAvatar weapon={w} size={30} interactive />
                              </PaperSticker>
                            </View>
                            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                              <Text style={st.fighterName} numberOfLines={1}>{w.name} · Lv {level}</Text>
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
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <Text style={st.tuneLabel}>{line.label}</Text>
                                  <Text style={st.tuneValue}>
                                    {formatStat(line.unit, line.value)}
                                    {line.tier > 0 ? <Text style={st.tuneMath}>  ({formatStat(line.unit, line.levelled)} ×{line.multiplier})</Text> : null}
                                  </Text>
                                </View>
                                {line.tunable ? (
                                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                                    <View style={{ flexDirection: 'row', gap: 2 }}>
                                      {Array.from({ length: MAX_TUNING_TIER }).map((_, i) => (
                                        <AnimatedPip key={i} filled={i < line.tier} style={st.tunePip} reduced={reducedMotion} />
                                      ))}
                                    </View>
                                    {cost !== null ? (
                                      <StitchedButton
                                        size="sm"
                                        variant="gold"
                                        testID={`camp-tune-${base.id}-${line.key}`}
                                        label={`×${TUNING_MULTIPLIERS[line.tier + 1]} · ${cost}¢`}
                                        disabled={!canTune(save, base.id, line.key)}
                                        onPress={() => { sfx('unlock'); onChange(buyTuning(save, base.id, line.key)); }}
                                      />
                                    ) : (
                                      <View style={st.maxedBadge}>
                                        <Text style={st.maxed}>MAX</Text>
                                      </View>
                                    )}
                                  </View>
                                ) : (
                                  <Text style={st.tuneMath}>levels only</Text>
                                )}
                              </View>
                            );
                          })}
                        </SpotlightTarget>
                      </PaperSurface>
                    </PopIn>
                  );
                })
              )}
            </>
          )
        )}

        {tab === 'armory' && (
          <>
            {/* Interactive reorderable Weapon Belt + inline 6/6 & frameless Belt Synergy */}
            <SpotlightTarget id="armory:belt" scrollRef={campScrollRef}>
              <View testID="camp-belt-zone" style={st.beltTray}>
                <NineSlicePlate
                  source={NB3_HUB_ASSETS.workbenchHeader}
                  slice={NB3_HUB_SLICES.workbenchHeader.slice}
                  edgeWidth={NB3_HUB_SLICES.workbenchHeader.edgeWidth}
                />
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
                            <Icon name="lorc/padlock" size={13} color={PAPER.kraftLight} noShadow />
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
                    const isDraggingThis = beltDrag.dragState?.fromIndex === i;
                    const isTargetThis = Boolean(
                      beltDrag.dragState &&
                        beltDrag.dragState.fromIndex !== beltDrag.dragState.targetIndex &&
                        beltDrag.dragState.targetIndex === i
                    );
                    return (
                      <View
                        key={i}
                        onLayout={e => beltDrag.registerSlotLayout(i, e.nativeEvent.layout)}
                        style={[
                          st.slotWrap,
                          isTargetThis && st.slotWrapTarget,
                          isDraggingThis && st.slotWrapDragging,
                        ]}
                      >
                        <DraggableBeltSlot
                          index={i}
                          hasWeapon={Boolean(w)}
                          enabled={canDragReorder}
                          unlockedCount={charms.length}
                          dragController={beltDrag}
                          skipLayoutMeasurement
                          dropRingTestID={`camp-slot-drop-ring-${i}`}
                        >
                          <AnimatedBeltSlot weaponId={id ?? null} reduced={reducedMotion}>
                            <TouchableOpacity
                              testID={`camp-slot-${i}`}
                              disabled={!w}
                              onPress={() => {
                                setLockedSlotTip(null);
                                handleSlotTap(i);
                              }}
                              activeOpacity={0.85}
                              accessibilityLabel={
                                w
                                  ? `Slot ${i + 1}: ${w.name}. Tap${canDragReorder ? ' or drag sideways' : ''} to reorder`
                                  : `Empty slot ${i + 1}`
                              }
                              style={[
                                st.slot,
                                w && st.slotFilled,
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
                        </DraggableBeltSlot>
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
                </Animated.View>

                {/* Compact frameless Belt count + inline Synergy chips */}
                <View style={st.beltMetaRow}>
                  <Text style={st.slotCount}>{charms.length}/{slots}</Text>
                  {beltSynergyLinks.length > 0 && (
                    <SpotlightTarget id="armory:synergy" scrollRef={campScrollRef}>
                      <View testID="camp-belt-synergy">
                        <SynergySummaryChips links={beltSynergyLinks} inline />
                      </View>
                    </SpotlightTarget>
                  )}
                </View>

                <WeaponBeltBanners
                  testIdPrefix="camp"
                  lockedSlotTip={lockedSlotTip}
                  workshopUnlocked={Boolean(save.workshopUnlocked)}
                  onOpenWorkshop={() => open('workshop')}
                  understudyIdx={understudyIdx}
                  understudyTargetName={understudyTarget?.name}
                  previewUnderstudyText={previewUnderstudyText}
                />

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

            {/* ONE Slim Compact Armory Toolbar: [Auto-Equip] [Presets ▾] [Filter ▾] [🔍] */}
            {(save.armory.length > slots || save.armory.length >= 6) && (
              <View style={st.toolbarSection}>
                <View style={st.armoryToolbar}>
                  {save.armory.length > slots && (
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <StitchedButton
                        testID="camp-auto-equip"
                        variant="gold"
                        size="sm"
                        fullWidth
                        icon="delapouite/sparkles"
                        label="Auto-Equip"
                        onPress={handleAutoEquip}
                        accessibilityLabel={returnLevel ? `Auto-Equip for ${returnLevel.name}` : 'Auto-Equip best weapon belt'}
                      />
                    </View>
                  )}

                  {save.armory.length > slots && (
                    <TouchableOpacity
                      testID="camp-armory-presets-toggle"
                      onPress={() => {
                        sfx('click');
                        setArmoryTray(cur => (cur === 'presets' ? null : 'presets'));
                      }}
                      style={[st.toolbarBtn, armoryTray === 'presets' && st.toolbarBtnOn]}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: armoryTray === 'presets' }}
                    >
                      <Text style={[st.toolbarBtnText, armoryTray === 'presets' && st.toolbarBtnTextOn]} numberOfLines={1}>
                        Presets{savedPresetsCount > 0 ? ` (${savedPresetsCount})` : ''} {armoryTray === 'presets' ? '▴' : '▾'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {save.armory.length >= 6 && (
                    <TouchableOpacity
                      testID="camp-armory-filter-toggle"
                      onPress={() => {
                        sfx('click');
                        setArmoryTray(cur => (cur === 'filter' ? null : 'filter'));
                      }}
                      style={[
                        st.toolbarBtn,
                        (armoryTray === 'filter' || activeFilterCount > 0) && st.toolbarBtnOn,
                      ]}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: armoryTray === 'filter' }}
                    >
                      <Text
                        style={[
                          st.toolbarBtnText,
                          (armoryTray === 'filter' || activeFilterCount > 0) && st.toolbarBtnTextOn,
                        ]}
                        numberOfLines={1}
                      >
                        Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''} {armoryTray === 'filter' ? '▴' : '▾'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {save.armory.length >= 6 && (
                    <TouchableOpacity
                      testID="camp-armory-search-toggle"
                      onPress={() => {
                        sfx('click');
                        if (armoryTray === 'search') {
                          if (searchQuery.length > 0) {
                            setSearchQuery('');
                            refreshSortOrder();
                          }
                          setArmoryTray(null);
                        } else {
                          setArmoryTray('search');
                        }
                      }}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      style={[
                        st.toolbarSearchBtn,
                        (armoryTray === 'search' || searchQuery.length > 0) && st.toolbarBtnOn,
                      ]}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel="Search Armory weapons"
                      accessibilityState={{ expanded: armoryTray === 'search' }}
                    >
                      <Icon
                        name="lorc/magnifying-glass"
                        size={14}
                        color={armoryTray === 'search' || searchQuery.length > 0 ? INK : TONE.onDusk}
                        noShadow
                      />
                    </TouchableOpacity>
                  )}
                </View>

                {autoUndo && (
                  <View style={st.undoStrip}>
                    <Text style={st.toolNote} numberOfLines={1}>{autoUndo.summary}</Text>
                    <TouchableOpacity
                      testID="camp-auto-equip-undo"
                      onPress={() => {
                        sfx('back');
                        const restoredCharms = autoUndo.prevCharms
                          .filter(id => save.armory.includes(id))
                          .slice(0, slots);
                        refreshSortOrder(restoredCharms);
                        onChange({
                          ...save,
                          charms: restoredCharms,
                          equippedEvolutions: { ...autoUndo.prevEquippedEvolutions },
                        });
                        setAutoUndo(null);
                      }}
                      style={st.undoBtn}
                      activeOpacity={0.85}
                    >
                      <Text style={st.undoText}>Undo</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {armoryTray === 'presets' && save.armory.length > slots && (
                  <View style={st.trayCard}>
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
                              <Text style={[st.presetName, p && { color: INK }]} numberOfLines={1}>{p?.name ?? defaultName}</Text>
                              <Text style={st.presetMeta} numberOfLines={1}>{p ? `${p.charms.length} eq` : 'Empty'}</Text>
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

                {armoryTray === 'search' && save.armory.length >= 6 && (
                  <View style={st.searchTray}>
                    <Icon name="lorc/magnifying-glass" size={14} color={TONE.spent} noShadow />
                    <TextInput
                      testID="camp-armory-search"
                      value={searchQuery}
                      onChangeText={text => {
                        setSearchQuery(text);
                        refreshSortOrder();
                      }}
                      placeholder="Search weapons by name or effect..."
                      placeholderTextColor={PAPER.inkSoft}
                      style={st.searchInput}
                      accessibilityLabel="Search Armory weapons"
                      autoFocus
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
                )}

                {armoryTray === 'filter' && save.armory.length >= 6 && (
                  <PaperSurface
                    testID="camp-armory-filters"
                    tone="cream"
                    stitched
                    stitchInset={3}
                    elevation="sm"
                    radius={11}
                    borderWidth={1.5}
                    borderColor={PAPER.kraftRim}
                    contentStyle={st.filterPanel}
                  >
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip}>
                      {QUICK_FILTERS.filter(f => f.id !== 'hasEvo' || (save.unlockedWeaponEvolutions?.length ?? 0) >= 1).map(f => (
                        <TactileSpringPressable
                          key={f.id}
                          testID={`camp-filter-${f.id}`}
                          pressScale={BTN_PRESS.scale}
                          accessibilityRole="button"
                          accessibilityState={{ selected: quickFilter === f.id }}
                          onPress={() => {
                            sfx('click');
                            setQuickFilter(f.id);
                            refreshSortOrder();
                          }}
                          style={[st.filterChip, quickFilter === f.id && st.filterChipOn]}
                        >
                          {f.icon && <Icon name={f.icon} size={11} color={INK} noShadow />}
                          <Text style={[st.filterChipText, quickFilter === f.id && st.filterChipTextOn]}>{f.label}</Text>
                        </TactileSpringPressable>
                      ))}
                      <View style={st.chipDivider} />
                      {SORT_MODES.map(m => (
                        <TactileSpringPressable
                          key={m.id}
                          testID={`camp-sort-${m.id}`}
                          pressScale={BTN_PRESS.scale}
                          accessibilityRole="button"
                          accessibilityState={{ selected: sortMode === m.id }}
                          onPress={() => {
                            sfx('click');
                            setSortMode(m.id);
                            refreshSortOrder();
                          }}
                          style={[st.sortChip, sortMode === m.id && st.sortChipOn]}
                        >
                          <Text style={[st.sortChipText, sortMode === m.id && st.sortChipTextOn]}>{m.label}</Text>
                        </TactileSpringPressable>
                      ))}
                      {sortOrderStale && (
                        <TactileSpringPressable
                          testID="camp-resort"
                          pressScale={BTN_PRESS.scale}
                          accessibilityRole="button"
                          onPress={() => {
                            sfx('click');
                            refreshSortOrder();
                          }}
                          style={st.resortChip}
                        >
                          <Icon name="lorc/cycle" size={11} color={COLORS.canvasWhite} noShadow />
                          <Text style={st.resortChipText}>Re-sort</Text>
                        </TactileSpringPressable>
                      )}
                    </ScrollView>

                    <SynergyFilterBar
                      testIdPrefix="camp"
                      selectedSynergies={selectedSynergies}
                      expandedTraitGroups={expandedTraitGroups}
                      synergyMatchMode={synergyMatchMode}
                      resultCount={filteredArmory.length}
                      onToggleGroup={groupId => {
                        setSelectedSynergies(prev => toggleSynergyFilterGroup(prev, groupId));
                        refreshSortOrder();
                      }}
                      onSelectGroupAll={groupId => {
                        setSelectedSynergies(prev => selectSynergyGroupAll(prev, groupId));
                        refreshSortOrder();
                      }}
                      onToggleSubAttr={attr => {
                        setSelectedSynergies(prev => toggleSynergySubAttr(prev, attr));
                        refreshSortOrder();
                      }}
                      onChangeMatchMode={setSynergyMatchMode}
                      onClear={() => {
                        setSelectedSynergies([]);
                        refreshSortOrder();
                      }}
                    />
                  </PaperSurface>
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
                  <StitchedButton
                    testID="camp-armory-reset-filters"
                    variant="gold"
                    size="sm"
                    label="Reset Filters"
                    onPress={() => {
                      sfx('click');
                      setSelectedSynergies([]);
                      setQuickFilter('all');
                      setSearchQuery('');
                      refreshSortOrder();
                    }}
                  />
                )}
              </View>
            )}

            {sortMode === 'shelves' ? (
              WEAPON_ROLES.slice(0, Math.max(2, armoryMountStep)).map(role => {
                const shelf = filteredArmory.filter(w => weaponRole(w.id) === role.id);
                if (shelf.length === 0) return null;
                return (
                  <View key={role.id} testID={`camp-armory-shelf-${role.id}`} style={st.shelf}>
                    <PaperRibbon tone="cream" size="xs" notches="right" stitched label={role.label} />
                    <View style={st.armory}>{shelf.map((w, idx) => renderArmoryTile(w, idx, shelf.length))}</View>
                  </View>
                );
              })
            ) : (
              <View style={st.armory} testID="camp-armory-sorted-grid">
                {filteredArmory
                  .slice(0, isJestEnv ? filteredArmory.length : Math.max(18, armoryMountStep * 18))
                  .map((w, idx) => renderArmoryTile(w, idx, filteredArmory.length))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Slide-up bottom-sheet inspector when tapping any weapon (closed by default so grid fills screen!) */}
      {tab === 'armory' && armoryFocus && (() => {
        const w = getArmoryWeapon(armoryFocus, builds);
        if (!w) return null;
        const focusSlotIdx = charms.indexOf(armoryFocus);
        const focusEquipped = focusSlotIdx >= 0;
        return (
          <View style={[st.dock, { paddingBottom: Math.max(insets.bottom, 8) }]} testID="camp-armory-guide">
            <PaperTextureLayer tone="cream" opacity={0.5} borderRadius={18} />
            <View style={st.dockTopChrome}>
              <View style={st.dockHandle} />
              <TouchableOpacity
                onPress={() => setArmoryFocus(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={st.dockClose}
                accessibilityRole="button"
                accessibilityLabel="Hide weapon details"
              >
                <Text style={st.dockCloseText}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView ref={dockScrollRef} style={st.dockScroll} contentContainerStyle={st.dockBody}>
              <FocusedWeaponBar
                testIdPrefix="camp"
                weapon={w}
                charms={charms}
                slots={slots}
                builds={builds}
                focusedSlotIdx={focusSlotIdx}
                focusedIsEquipped={focusEquipped}
                onToggleEquip={handleToggleEquipArmory}
                onSwapIntoSlot={handleSwapIntoSlot}
                showFullBadgeBtn
                flat
              />
              <SpotlightTarget
                id="armory:evolutions"
                enabled={hasAnyUnlockedEvo && unlockedEvolutionsForWeapon(save, armoryFocus).length > 0}
                scrollRef={dockScrollRef}
              >
                <WeaponExplainer
                  key={armoryFocus}
                  weapon={w}
                  build={builds[armoryFocus]}
                  evolutionMode={hasAnyUnlockedEvo ? 'select' : 'none'}
                  showEvolutionsWhenClosed={hasAnyUnlockedEvo}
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
                  onSelectEvolution={(weaponId, evoId) => {
                    setAutoUndo(null);
                    onChange(equipWeaponEvolution(save, weaponId, evoId));
                  }}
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
                  hideAutoNote={save.armory.length > 1}
                  flat
                />
              </SpotlightTarget>
            </ScrollView>
          </View>
        );
      })()}

      {returnLevel && onReturnToLevel && !(tab === 'armory' && armoryFocus) && (
        <View testID="camp-return-bar" style={[st.returnBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={st.returnBarInner}>
            <StitchedButton
              testID="camp-return-fight"
              variant="gold"
              size="lg"
              fullWidth
              notched
              accessibilityLabel={`Ready: ${returnLevel.id} ${returnLevel.name}`}
              onPress={() => onReturnToLevel(returnLevel)}
            >
              <CraftIcon name="swords" size={21} sticker />
              <Text numberOfLines={1} style={st.returnBtnText}>
                {`Ready: ${returnLevel.id} ${returnLevel.name}`}
              </Text>
            </StitchedButton>
          </View>
        </View>
      )}

      {/* Global SettingsSheet kept mounted so `useModalMotion` plays clean enter & exit transitions */}
      <SettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        showReset={false}
        effectsOn={save.effectsOn}
        onToggleEffects={() => {
          const next = !save.effectsOn;
          FightEffectsStorage.set(next);
          onChange({ ...save, effectsOn: next });
        }}
        onMusicChange={enabled => {
          if (save.musicOn !== enabled) onChange({ ...save, musicOn: enabled });
        }}
        onReplayWalkthrough={onReplayWalkthrough}
        onSaveRestored={onSaveRestored}
      />
      </View>
    </View>
  );
};

/**
 * Subtle gentle pendulum sway for the Camp awning hanging paper lanterns:
 * - Two miniature cut-paper lanterns suspended cleanly from the inner striped awning eaves
 *   swinging out of phase at incommensurate prime periods (`IDLE_LOOP.primePeriodsMs[1..2]`)
 * - Soft warm amber lantern-glow pulse breathing over the left & right awning eave lanterns
 * Strictly GPU-only (`transform`/`opacity`), gated on `active && useAppActive() && !useReducedMotion()`,
 * with `cancelAnimation` cleanup.
 */
const CampAwningLanterns: React.FC<{ active: boolean }> = ({ active }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = active && appActive && !reducedMotion;

  const swayLeft = useSharedValue(0);
  const swayRight = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      cancelAnimation(swayLeft);
      cancelAnimation(swayRight);
      swayLeft.value = 0;
      swayRight.value = 0;
      return;
    }
    const leftHalfMs = Math.round(IDLE_LOOP.primePeriodsMs[1] / 2); // 3700ms full pendulum
    const rightHalfMs = Math.round(IDLE_LOOP.primePeriodsMs[2] / 2); // 5300ms full pendulum
    swayLeft.value = -1;
    swayRight.value = 1;
    swayLeft.value = withRepeat(
      withSequence(
        withTiming(1, { duration: leftHalfMs, easing: EASE.drift }),
        withTiming(-1, { duration: leftHalfMs, easing: EASE.drift })
      ),
      -1
    );
    swayRight.value = withRepeat(
      withSequence(
        withTiming(-1, { duration: rightHalfMs, easing: EASE.drift }),
        withTiming(1, { duration: rightHalfMs, easing: EASE.drift })
      ),
      -1
    );
    return () => {
      cancelAnimation(swayLeft);
      cancelAnimation(swayRight);
    };
  }, [running, swayLeft, swayRight]);

  const leftLanternStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -16 },
      { rotate: `${swayLeft.value * 4.4}deg` },
      { translateY: 16 },
    ],
  }));

  const rightLanternStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -16 },
      { rotate: `${swayRight.value * 4.0}deg` },
      { translateY: 16 },
    ],
  }));

  const leftHaloStyle = useAnimatedStyle(() => ({
    opacity: running ? 0.56 + (0.5 + 0.5 * swayLeft.value) * 0.36 : 0.45,
    transform: [
      { translateX: swayLeft.value * 1.8 },
      { scale: 0.94 + (0.5 + 0.5 * swayLeft.value) * 0.12 },
    ],
  }));

  const rightHaloStyle = useAnimatedStyle(() => ({
    opacity: running ? 0.56 + (0.5 + 0.5 * swayRight.value) * 0.36 : 0.45,
    transform: [
      { translateX: swayRight.value * 1.8 },
      { scale: 0.94 + (0.5 + 0.5 * swayRight.value) * 0.12 },
    ],
  }));

  if (!HAS_CAMP_SVG) return null;

  const renderPaperLanternSvg = (idSuffix: string) => (
    <Svg width={22} height={34} viewBox="0 0 22 34">
      {HAS_CAMP_GRAD && (
        <Defs>
          <RadialGradient id={`campLanternGlow-${idSuffix}`} cx="50%" cy="54%" r="50%">
            <Stop offset="0" stopColor="#FFFBEB" stopOpacity="0.95" />
            <Stop offset="0.55" stopColor="#FCD34D" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#F59E0B" stopOpacity="0" />
          </RadialGradient>
        </Defs>
      )}
      {/* Fine dark twine cord attached to scalloped awning */}
      <Line x1={11} y1={0} x2={11} y2={9} stroke="#4A3522" strokeWidth={1.35} strokeLinecap="round" />
      <Circle cx={11} cy={9.5} r={2} fill="none" stroke="#6E4E2E" strokeWidth={1.1} />
      {/* Warm inner glow */}
      {HAS_CAMP_GRAD && <Ellipse cx={11} cy={20} rx={9.5} ry={10} fill={`url(#campLanternGlow-${idSuffix})`} />}
      {/* Cut-paper top cap */}
      <Path d="M 6.5 13 L 15.5 13 L 14 10.5 L 8 10.5 Z" fill="#6D4D2E" stroke="#3B2716" strokeWidth={0.9} strokeLinejoin="round" />
      {/* Accordion cut-paper glowing lantern body */}
      <Rect x={6.5} y={13} width={9} height={12} rx={3.5} fill="#FEF3C7" stroke="#6D4D2E" strokeWidth={1.15} />
      <Path d="M 8 15.5 Q 11 14 14 15.5 M 8 19 Q 11 17.5 14 19 M 8 22.5 Q 11 21 14 22.5" fill="none" stroke="#D99B38" strokeOpacity={0.7} strokeWidth={0.85} />
      <Circle cx={11} cy={19} r={2.3} fill="#FFFBEB" />
      {/* Bottom walnut wood base + tiny paper tassel */}
      <Rect x={7.5} y={24.8} width={7} height={2.4} rx={1} fill="#6D4D2E" stroke="#3B2716" strokeWidth={0.85} />
      <Line x1={11} y1={27.2} x2={11} y2={31.2} stroke="#B87A2A" strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="camp-awning-lanterns">
      {/* Subtle warm swaying candlelight pools over the left & right eave lanterns */}
      {HAS_CAMP_GRAD && (
        <>
          <Animated.View style={[st.eaveHalo, st.eaveHaloLeft, leftHaloStyle]}>
            <Svg width={44} height={44} viewBox="0 0 44 44">
              <Defs>
                <RadialGradient id="campEaveGlowL" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor="#FFF7CC" stopOpacity="0.48" />
                  <Stop offset="0.55" stopColor="#F5B83D" stopOpacity="0.18" />
                  <Stop offset="1" stopColor="#F5B83D" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx={22} cy={22} r={22} fill="url(#campEaveGlowL)" />
            </Svg>
          </Animated.View>
          <Animated.View style={[st.eaveHalo, st.eaveHaloRight, rightHaloStyle]}>
            <Svg width={44} height={44} viewBox="0 0 44 44">
              <Defs>
                <RadialGradient id="campEaveGlowR" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor="#FFF7CC" stopOpacity="0.48" />
                  <Stop offset="0.55" stopColor="#F5B83D" stopOpacity="0.18" />
                  <Stop offset="1" stopColor="#F5B83D" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx={22} cy={22} r={22} fill="url(#campEaveGlowR)" />
            </Svg>
          </Animated.View>
        </>
      )}

      {/* Hanging cut-paper camp lanterns gently pendulum-swaying from the inner scalloped awning eaves */}
      <Animated.View style={[st.hangingLantern, st.hangingLanternLeft, leftLanternStyle]}>
        {renderPaperLanternSvg('L')}
      </Animated.View>
      <Animated.View style={[st.hangingLantern, st.hangingLanternRight, rightLanternStyle]}>
        {renderPaperLanternSvg('R')}
      </Animated.View>
    </View>
  );
};

/** Memoized Workshop upgrade card preserving NB3 PaperSurface/StitchedButton UI so buying/refunding one upgrade doesn't re-render siblings. */
const CampUpgradeCard: React.FC<{
  upgrade: UpgradeDef;
  tier: number;
  cost: number | null;
  spent: number;
  canBuy: boolean;
  isSpotlightFirstBuy: boolean;
  delayMs: number;
  reducedMotion: boolean;
  scrollRef: React.RefObject<ScrollView | null>;
  onBuy: (upgradeId: UpgradeDef['id'], isSpotlightFirstBuy: boolean) => void;
  onRefund: (upgradeId: UpgradeDef['id']) => void;
}> = memo(function CampUpgradeCard({
  upgrade: u,
  tier,
  cost,
  spent,
  canBuy,
  isSpotlightFirstBuy,
  delayMs,
  reducedMotion,
  scrollRef,
  onBuy,
  onRefund,
}) {
  return (
    <PopIn delay={delayMs}>
      <PaperSurface
        tone="cream"
        stitched
        stitchInset={4}
        elevation="sm"
        radius={13}
        borderWidth={1.75}
        borderColor={PAPER.kraftRim}
        style={st.cardLedge}
        contentStyle={st.upgrade}
      >
        <View testID={`camp-upgrade-${u.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <View style={st.upgradeIconBox}>
            <PaperSticker borderPx={1.4} showShadow={false}>
              <Icon name={u.icon} size={23} color={INK} noShadow />
            </PaperSticker>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={st.fighterName} numberOfLines={1}>{u.id === 'charm_belt' ? 'Weapon Belt' : u.name}</Text>
            <Text style={st.fighterBlurb}>{tier > 0 ? `Now: ${u.description(tier)}` : u.description(1)}</Text>
            {tier > 0 && cost !== null && <Text style={st.nextTier}>Next: {u.description(tier + 1)}</Text>}
            <View style={{ flexDirection: 'row', gap: 3, marginTop: 2 }}>
              {u.costs.map((_, i) => <AnimatedPip key={i} filled={i < tier} style={st.tierPip} reduced={reducedMotion} />)}
            </View>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 5 }}>
            {cost !== null ? (
              <SpotlightTarget id="workshop:first-buyable" enabled={isSpotlightFirstBuy} scrollRef={scrollRef}>
                <StitchedButton
                  size="sm"
                  variant="gold"
                  testID={`camp-buy-upgrade-${u.id}`}
                  accessibilityLabel={`${cost}¢`}
                  disabled={!canBuy}
                  onPress={() => onBuy(u.id, isSpotlightFirstBuy)}
                >
                  <CraftIcon name="coin" size={15} />
                  <Text numberOfLines={1} style={st.buyCoinBtnText}>{cost}¢</Text>
                </StitchedButton>
              </SpotlightTarget>
            ) : (
              <View style={st.maxedBadge}>
                <Text style={st.maxed}>MAX</Text>
              </View>
            )}
            {spent > 0 && (
              <TouchableOpacity
                testID={`camp-refund-upgrade-${u.id}`}
                onPress={() => onRefund(u.id)}
                style={st.refundChip}
                activeOpacity={0.85}
              >
                <Icon name="lorc/recycle" size={12} color={INK} />
                <Text style={st.refundChipText}>+{spent}¢</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </PaperSurface>
    </PopIn>
  );
});

/**
 * Memoized Armory weapon tile preserving NB3 NineSlicePlate + PaperSticker UI with local
 * tap flourish state so tapping one weapon never invalidates or re-renders the other 50+ tiles.
 */
const CampArmoryTile: React.FC<{
  weapon: Weapon;
  slot: number;
  isViewing: boolean;
  wLevel: number;
  unlockedEvoCount: number;
  matchedEvoCount: number;
  isSpotlightArmoryWeapon: boolean;
  animateEntry: boolean;
  delayMs: number;
  scrollRef: React.RefObject<ScrollView | null>;
  onPressTile: (weaponId: string, isSpotlightArmoryWeapon: boolean) => void;
}> = memo(function CampArmoryTile({
  weapon: w,
  slot,
  isViewing,
  wLevel,
  unlockedEvoCount,
  matchedEvoCount,
  isSpotlightArmoryWeapon,
  animateEntry,
  delayMs,
  scrollRef,
  onPressTile,
}) {
  const [tapCount, setTapCount] = useState(0);
  const equipped = slot >= 0;
  const handlePress = useCallback(() => {
    setTapCount(n => n + 1);
    onPressTile(w.id, isSpotlightArmoryWeapon);
  }, [w.id, isSpotlightArmoryWeapon, onPressTile]);

  const tileBody = (
    <TouchableOpacity
      testID={`camp-armory-${w.id}`}
      onPress={handlePress}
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
      <NineSlicePlate
        source={NB3_HUB_ASSETS.cardCream}
        slice={NB3_HUB_SLICES.cardCream.slice}
        edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
      />
      {equipped && (
        <View style={st.armoryEquippedBadge} testID={`camp-armory-equipped-${w.id}`}>
          <Text style={st.armoryEquippedBadgeText}>✓ {slot + 1}</Text>
        </View>
      )}
      <PaperSticker borderPx={1.6}>
        <WeaponAvatar weapon={w} size={34} triggerKey={tapCount > 0 ? tapCount : undefined} />
      </PaperSticker>
      <Text style={st.armoryName} numberOfLines={1}>{w.name}</Text>
      <View style={st.tileMetaRow}>
        <Text style={st.armoryLevelText} numberOfLines={1}>Lv {wLevel}</Text>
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
      {matchedEvoCount > 0 && (
        <View style={st.evoFilterTileBadge} testID={`camp-armory-evo-match-${w.id}`}>
          <Icon name="lorc/crystal-shine" size={9} color={COLORS.canvasWhite} noShadow />
          <Text style={st.evoFilterTileText} numberOfLines={1}>
            {matchedEvoCount === 1 ? 'Evo' : `${matchedEvoCount} Evos`}
          </Text>
        </View>
      )}
      {isViewing && (
        <View style={st.armoryViewingDot} testID={`camp-armory-viewing-${w.id}`} />
      )}
    </TouchableOpacity>
  );

  const wrapped = isSpotlightArmoryWeapon ? (
    <SpotlightTarget id="armory:first-weapon" enabled={isSpotlightArmoryWeapon} scrollRef={scrollRef}>
      {tileBody}
    </SpotlightTarget>
  ) : (
    tileBody
  );

  if (animateEntry) {
    return (
      <PopIn delay={delayMs} style={st.armoryTileWrap}>
        {wrapped}
      </PopIn>
    );
  }
  return <View style={st.armoryTileWrap}>{wrapped}</View>;
});

/** Tactile Camp hub 2-column tile with volume-preserving cardstock press squash & spring rebound. */
const CampMenuTile: React.FC<{
  id: CampTab;
  title: string;
  craftIcon: CraftIconName;
  status: SectionStatus;
  reduced: boolean;
  onPress: () => void;
}> = ({ id, title, craftIcon, status, reduced, onPress }) => {
  const pressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);
  const animStyle = useAnimatedStyle(() => {
    if (reduced) {
      return { opacity: status.locked ? 0.78 : 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity) };
    }
    const sy = 1 - pressed.value * (1 - SQUASH_TIER.ui.squashY);
    const vol = volumeScale(sy, SQUASH_TIER.ui.conserve);
    return {
      transform: [
        { translateY: pressed.value * BTN_PRESS.translateY },
        { scaleX: vol.scaleX },
        { scaleY: vol.scaleY },
      ],
    };
  });
  return (
    <AnimatedPressable
      testID={`camp-tab-${id}`}
      disabled={status.locked}
      onPress={onPress}
      onPressIn={() => {
        if (status.locked) return;
        cancelAnimation(pressed);
        pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reduced ? STAYS : {}) });
      }}
      onPressOut={() => {
        cancelAnimation(pressed);
        pressed.value = reduced
          ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS })
          : withSpring(0, SPRING.lively);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${status.sub}`}
      accessibilityState={{ disabled: !!status.locked }}
      style={[st.hubTile, status.locked && st.hubTileLocked, animStyle]}
    >
      <NineSlicePlate
        source={status.locked ? NB3_HUB_ASSETS.cardLocked : NB3_HUB_ASSETS.cardCream}
        slice={status.locked ? NB3_HUB_SLICES.cardLocked.slice : NB3_HUB_SLICES.cardCream.slice}
        edgeWidth={status.locked ? NB3_HUB_SLICES.cardLocked.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
      />
      <View style={[st.hubIconPlate, status.locked && st.hubIconPlateLocked]}>
        {status.locked ? (
          <Icon name="lorc/padlock" size={20} color={TONE.onDusk} noShadow />
        ) : (
          <CraftIcon name={craftIcon} size={28} sticker />
        )}
        {status.badge && <View style={st.menuBadge} testID={`camp-badge-${id}`} />}
      </View>
      <Text style={[st.hubTitle, status.locked && st.hubTitleLocked]} numberOfLines={1}>{title}</Text>
      <Text style={[st.hubSub, status.locked && st.hubSubLocked]} numberOfLines={2}>{status.sub}</Text>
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
  root: { flex: 1, backgroundColor: PAPER.walnut, overflow: 'hidden', position: 'relative' },
  walnutOuterStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.16)',
    zIndex: 0,
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  topWalnutChrome: {
    position: 'relative',
    paddingHorizontal: 2,
    paddingBottom: 2,
  },
  topCream: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 54,
    backgroundColor: PAPER.cream,
    borderBottomWidth: 2,
    borderBottomColor: PAPER.kraftRim,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  topCreamStitch: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 3,
    height: 0,
    borderTopWidth: 1.15,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 52,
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
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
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
  titleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  title: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: PAPER.goldLight,
    fontSize: 15,
  },
  titleNarrow: {
    fontSize: 13.5,
    letterSpacing: 0.3,
  },
  buyCoinBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 12.5,
    letterSpacing: 0.4,
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  styleBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 14.5,
    letterSpacing: 0.6,
    color: PAPER.ink,
  },
  returnBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 17,
    letterSpacing: 0.8,
    color: PAPER.ink,
  },
  treeHeadName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 15.5, color: INK, flexShrink: 1 },
  treeHeadSub: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, fontVariant: ['tabular-nums'], flexShrink: 1 },
  testLoadoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.cream,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 7,
    paddingVertical: 4,
    minHeight: 30,
    ...PAPER_SHADOW.sm,
  },
  testLoadoutText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '800', color: INK },
  headerSettingsBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginHorizontal: -4 },
  headerSettingsBtnNarrow: { marginHorizontal: -6 },
  headerSettingsCircle: {
    position: 'relative',
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PAPER.cream,
    borderWidth: 1.75,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  manilaRail: {
    position: 'relative',
    paddingTop: 2,
  },
  manilaScrollContent: {
    flexGrow: 1,
    minWidth: '100%',
    justifyContent: 'center',
  },
  campManilaTabs: {
    minWidth: 520,
    maxWidth: 580,
    width: '100%',
    alignSelf: 'center',
  },
  manilaLip: {
    height: 3,
    backgroundColor: PAPER.cream,
    borderTopWidth: 1,
    borderTopColor: '#CBB89A',
  },
  campHubWrap: {
    gap: 11,
  },
  awningCard: {
    position: 'relative',
    width: '100%',
    height: 138,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#7A5B3E',
    ...PAPER_SHADOW.md,
  },
  awningImgWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 196,
  },
  eaveHalo: {
    position: 'absolute',
    top: 38,
    width: 44,
    height: 44,
    zIndex: 2,
  },
  eaveHaloLeft: {
    left: 0,
  },
  eaveHaloRight: {
    right: 0,
  },
  hangingLantern: {
    position: 'absolute',
    top: 33,
    width: 22,
    height: 34,
    zIndex: 3,
  },
  hangingLanternLeft: {
    left: '17%',
  },
  hangingLanternRight: {
    right: '17%',
  },
  awningScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(38, 28, 20, 0.54)',
  },
  awningCaption: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: PAPER.goldLight,
    textAlign: 'center',
  },
  hubGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, paddingTop: 2 },
  hubTileWrap: { width: '47.8%' },
  styleTileHost: { position: 'relative' },
  styleTileTape: { position: 'absolute', top: -4, right: 12, zIndex: 15 },
  hubTile: {
    position: 'relative',
    paddingHorizontal: 15,
    paddingVertical: 15,
    gap: 6,
    minHeight: 128,
    justifyContent: 'flex-start',
  },
  hubTileLocked: {
    opacity: 0.9,
  },
  styleStoreTile: {
    backgroundColor: 'transparent',
  },
  hubIconPlate: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderColor: '#D6C4A6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  hubIconPlateLocked: { backgroundColor: 'rgba(54, 41, 32, 0.35)', borderColor: PAPER.walnutBorder },
  styleStoreIconPlate: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  menuBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: PAPER.crimson,
    borderWidth: 2,
    borderColor: PAPER.stickerWhite,
  },
  hubTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 16, color: INK, letterSpacing: 0.3, flexShrink: 1 },
  hubTitleLocked: { color: '#3E3228' },
  hubSub: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16, fontVariant: ['tabular-nums'], flexShrink: 1 },
  hubSubLocked: { color: '#5A4A3A' },
  dock: {
    position: 'relative',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 2,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.cream,
    paddingTop: 6,
    maxHeight: '50%',
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  dockTopChrome: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingBottom: 4,
    minHeight: 26,
  },
  dockHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: PAPER.kraftDark },
  dockClose: {
    position: 'absolute',
    right: 12,
    top: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockCloseText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontSize: 12 },
  dockScroll: { maxHeight: 356 },
  dockBody: { paddingHorizontal: 14, paddingBottom: 10, gap: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  body: { paddingHorizontal: 14, paddingTop: 12, gap: 11, maxWidth: 560, width: '100%', alignSelf: 'center' },
  blurb: { fontFamily: BODY_FONT, color: TONE.onDusk, fontSize: 13, textAlign: 'center', marginVertical: 4 },
  workshopRefundCaption: { fontFamily: BODY_FONT, color: TONE.onDusk, opacity: 0.78, fontSize: 11.5, fontWeight: '700', textAlign: 'center' },
  sectionHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 2 },
  sectionMeta: { fontFamily: MONO_FONT, color: PAPER.kraftLight, fontSize: 11.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cardLedge: { borderBottomWidth: 3.5, borderBottomColor: PAPER.kraftRim },
  goldCardLedge: { borderBottomWidth: 3.5, borderBottomColor: '#9B7012' },
  fighterSelectedLedge: { borderBottomColor: PAPER.goldEdge },
  dossierHost: { position: 'relative', marginTop: 3 },
  dossierTapeLeft: { position: 'absolute', top: -4, left: 10, zIndex: 20 },
  dossierTapeRight: { position: 'absolute', top: -4, right: 10, zIndex: 20 },
  fighter: { padding: 14, gap: 8 },
  dossierDivider: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A6' },
  fighterHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cagedThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#D6CEC2',
    borderWidth: 2,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  cagedLock: { position: 'absolute', bottom: 1, right: 2 },
  cagedTag: { backgroundColor: '#6B6054', borderRadius: 6, borderWidth: 1, borderColor: PAPER.ink, paddingHorizontal: 7, paddingVertical: 2.5 },
  cagedTagText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 10.5, letterSpacing: 0.6 },
  upgradeIconBox: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderColor: '#D6C4A6',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  fighterName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 16, color: INK, fontVariant: ['tabular-nums'], flexShrink: 1 },
  fighterTag: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.teal, flexShrink: 1 },
  fighterBlurb: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  usingTag: { backgroundColor: PAPER.teal, borderRadius: 7, borderWidth: 1.25, borderColor: PAPER.tealDark, paddingHorizontal: 8, paddingVertical: 3 },
  usingText: { fontFamily: DISPLAY_FONT, color: '#FFFFFF', fontWeight: '900', fontSize: 10.5, letterSpacing: 0.8 },
  treeBtnInner: { flexDirection: 'row', alignItems: 'center', gap: 7, width: '100%' },
  treeBtnText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 13.5, color: INK, flexShrink: 1 },
  treeBtnSpent: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '800', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  treeBtnBadge: { backgroundColor: PAPER.crimson, borderRadius: 999, borderWidth: 1, borderColor: PAPER.crimsonDark, paddingHorizontal: 8, paddingVertical: 2 },
  treeBtnBadgeText: { fontFamily: MONO_FONT, color: '#FFFFFF', fontWeight: '900', fontSize: 11, fontVariant: ['tabular-nums'] },
  fighterActionRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  maxedBadge: {
    backgroundColor: '#E1F3EE',
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: PAPER.teal,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  maxed: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.teal, letterSpacing: 1, fontSize: 11.5 },
  nextTier: { fontFamily: BODY_FONT, fontSize: 11, color: PAPER.teal, fontWeight: '700' },
  beltTray: {
    position: 'relative',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  slotRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 7, flexWrap: 'wrap' },
  slot: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1.75,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    backgroundColor: 'rgba(54, 41, 32, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  slotFilled: {
    borderColor: PAPER.kraftRim,
    borderStyle: 'solid',
    borderBottomWidth: 3,
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  slotSelected: { borderColor: PAPER.gold, borderWidth: 3, backgroundColor: '#FFF9E4' },
  slotLockedGhost: { backgroundColor: 'rgba(54, 41, 32, 0.45)', borderColor: PAPER.walnutBorder, gap: 1 },
  slotLockedGhostActive: { borderColor: PAPER.gold, backgroundColor: 'rgba(242, 199, 68, 0.2)' },
  slotLockedLabel: { fontFamily: DISPLAY_FONT, fontSize: 9, fontWeight: '900', color: PAPER.kraftLight, letterSpacing: 0.4 },
  slotEvoDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 15,
    height: 15,
    borderRadius: 7.5,
    backgroundColor: PAPER.lavenderBanner,
    borderWidth: 1.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  beltMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
  slotEmpty: { color: PAPER.kraftLight, fontWeight: '900', fontSize: 18 },
  slotCount: { fontFamily: MONO_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 12, fontVariant: ['tabular-nums'] },
  nudgeRow: { flexDirection: 'row', gap: 3, marginTop: 2 },
  nudgeBtn: { backgroundColor: PAPER.gold, borderRadius: 5, borderWidth: 1.25, borderColor: PAPER.goldEdge, paddingHorizontal: 5, paddingVertical: 1 },
  nudgeBtnDisabled: { opacity: 0.35 },
  nudgeText: { fontSize: 10, fontWeight: '900', color: INK },
  toolbarSection: { gap: 7 },
  armoryToolbar: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toolbarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.walnutSurface,
    borderRadius: 9,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: PAPER.walnutBorder,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 36,
  },
  toolbarBtnOn: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim, borderWidth: 1.5, borderBottomWidth: 2.5 },
  toolbarBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.cream, flexShrink: 1 },
  toolbarBtnTextOn: { color: INK, fontWeight: '900' },
  toolbarSearchBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: PAPER.walnutBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  undoStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4 },
  undoBtn: { backgroundColor: PAPER.cream, borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, paddingHorizontal: 10, paddingVertical: 4 },
  undoText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  toolNote: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.goldLight },
  trayCard: {
    backgroundColor: PAPER.walnutSurface,
    borderRadius: 11,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.walnutBorder,
    padding: 9,
    gap: 6,
  },
  presetRow: { flexDirection: 'row', gap: 6 },
  presetSlot: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 3 },
  presetLoadBtn: { flex: 1, backgroundColor: PAPER.walnut, borderRadius: 8, borderWidth: 1.25, borderColor: PAPER.walnutBorder, paddingHorizontal: 6, paddingVertical: 5 },
  presetLoadBtnSaved: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim },
  presetName: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.goldLight },
  presetMeta: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '700', color: PAPER.inkSoft, fontVariant: ['tabular-nums'] },
  presetSaveBtn: { backgroundColor: PAPER.creamDeep, borderRadius: 7, borderWidth: 1.25, borderColor: PAPER.kraftRim, paddingHorizontal: 6, paddingVertical: 6 },
  presetSaveText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK },
  searchTray: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.75,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  filterPanel: { padding: 9, gap: 7 },
  searchInput: { flex: 1, fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600', color: INK, paddingVertical: 3 },
  clearText: { fontSize: 13, fontWeight: '900', color: INK, paddingHorizontal: 4 },
  chipStrip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  chipDivider: { width: 1.5, height: 18, backgroundColor: '#D6C4A6', marginHorizontal: 2 },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 9,
    borderWidth: 1.25,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.creamDeep,
  },
  filterChipOn: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  filterChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  filterChipTextOn: { fontWeight: '900', color: INK },
  sortChip: {
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#CBB89A',
    backgroundColor: PAPER.cream,
  },
  sortChipOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  sortChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  sortChipTextOn: { color: '#FFFFFF' },
  resortChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: PAPER.tealDark,
    backgroundColor: PAPER.teal,
  },
  resortChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  emptyFilterWrap: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  fullNote: { fontFamily: BODY_FONT, color: PAPER.goldLight, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  upgrade: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13 },
  tuningCardContent: { padding: 13 },
  lockedWorkshop: { alignItems: 'center', gap: 8, padding: 22 },
  tierPip: { width: 18, height: 6, borderRadius: 3, backgroundColor: '#DDD0BA', borderWidth: 0.75, borderColor: '#C6B497' },
  tierPipOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  armory: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'flex-start' },
  armoryTileWrap: { width: '31.4%' },
  shelf: { gap: 7, marginTop: 4 },
  slotWrap: { alignItems: 'center', gap: 1, zIndex: 0 },
  slotWrapTarget: { zIndex: 10 },
  slotWrapDragging: { zIndex: 20, elevation: 12 },
  slotNo: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '800', color: PAPER.kraftLight, fontVariant: ['tabular-nums'] },
  armoryItem: {
    width: '100%',
    paddingHorizontal: 9,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 3,
    position: 'relative',
  },
  armoryItemEquipped: { backgroundColor: 'transparent' },
  armoryItemViewing: { borderColor: PAPER.teal, borderWidth: 2, borderRadius: 12 },
  armoryItemViewingEquipped: { borderColor: PAPER.goldEdge, borderWidth: 2, borderRadius: 12 },
  armoryEquippedBadge: {
    position: 'absolute',
    top: -6,
    right: -4,
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    paddingHorizontal: 6,
    paddingVertical: 1,
    zIndex: 2,
  },
  armoryEquippedBadgeText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  armoryViewingDot: { position: 'absolute', top: 6, left: 6, width: 7, height: 7, borderRadius: 3.5, backgroundColor: PAPER.teal },
  armoryName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 11.5, color: INK, textAlign: 'center', width: '100%', flexShrink: 1 },
  tileMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  armoryLevelText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '700', color: PAPER.inkMuted, fontVariant: ['tabular-nums'], flexShrink: 1 },
  evoPips: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  evoPipDot: { width: 5.5, height: 5.5, borderRadius: 2.75, backgroundColor: '#DDD0BA' },
  evoPipDotOn: { backgroundColor: '#7C3AED' },
  evoFilterTileBadge: { flexDirection: 'row', alignItems: 'center', gap: 2.5, borderRadius: 999, backgroundColor: PAPER.teal, paddingHorizontal: 6, paddingVertical: 1, maxWidth: '100%' },
  evoFilterTileText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: '#FFFFFF' },
  tuneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A6', paddingTop: 7, marginTop: 7 },
  tuneLabel: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: INK },
  tuneValue: { fontFamily: MONO_FONT, fontSize: 14, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  tuneMath: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  tunePip: { width: 8, height: 5, borderRadius: 2, backgroundColor: '#D8C8B0' },
  tierPipAbsent: { opacity: 0.25 },
  refundBannerWrap: { paddingHorizontal: 14, paddingTop: 9, maxWidth: 560, width: '100%', alignSelf: 'center' },
  refundBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  refundBannerTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 12.5, color: INK, flexShrink: 1 },
  refundChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 7,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  refundChipText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  returnBar: {
    paddingHorizontal: 14,
    paddingTop: 10,
    backgroundColor: PAPER.walnutSurface,
    borderTopWidth: 1.5,
    borderTopColor: PAPER.walnutBorder,
  },
  returnBarInner: {
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  keyReadyHost: { position: 'relative', marginTop: 3 },
  keyReadyTape: { position: 'absolute', top: -4, right: 16, zIndex: 20 },
  keyReadyBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13 },
  keyReadyTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14.5, color: INK },
  keyReadySub: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600', color: PAPER.inkMuted },
});

export default Camp;
