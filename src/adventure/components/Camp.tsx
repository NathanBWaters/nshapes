/**
 * Camp — between fights: Fighters, Armory, Workshop, Bounties, and History.
 * Every purchase is refundable at 100%.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Circle, Defs, Ellipse, Line, Path, RadialGradient, Rect, Stop, Svg } from 'react-native-svg';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import Icon, { type IconName } from '@/components/Icon';
import {
  CraftIcon, ManilaTabs, PaperRibbon, PaperSurface, PaperTextureLayer, StitchedButton, WashiTape, WeaponArtIcon,
  type CraftIconName, type ManilaTabItem,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { SettingsSheet } from '@/components/SettingsSheet';
import { useModalMotion } from '@/components/ScreenTransition';
import { FighterAvatar } from '@/components/fighters';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { WeaponAvatar } from '@/components/weapons';
import { band, sfx } from '@/audio';
import { useWardrobe } from '@/context/WardrobeContext';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { useAppActive } from '@/hooks/useAppActive';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { countEquippedCosmetics } from '@/rig/wardrobeStore';
import { SpotlightHelpButton, SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { PLAYER_SWAPPED_BELT_COACH_KEY } from '@/spotlight/catalog';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import type { CharacterName, Weapon } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { CoinIcon, formatCoins } from '@/utils/currency';
import type { FighterReactionEvent, FighterReactionType } from '@/utils/fighterAnimations';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { FightEffectsStorage } from '@/utils/fxSettingsStorage';
import { selectionHaptic, triggerHaptic } from '@/utils/haptics';
import {
  BTN_PRESS, EASE, MS, SCALE, SHAKE, SPRING, SQUASH_TIER, STAGGER, STAYS,
  geometricShakeKeyframes, reducedFadeMs, reducedStaggerDelay, staggerDelay,
  staySequence, stayTiming, volumeScale,
} from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AdventureSave, AppliedWeaponSwap, LevelDef, StatUnit, SummitBlueprint, SynergyAttrId, UpgradeDef, WeaponEvolutionDef } from '../types';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { armoryBaseWeapon, getArmoryWeapon } from '../data/armory';
import { BOUNTIES, isBountyUnlocked } from '../data/bounties';
import { getWeaponEvolution } from '../data/evolutions';
import { FIGHTERS } from '../data/fighters';
import { readyMapKeys } from '../data/mapKeys';
import { unlockHint } from '../data/rewards';
import { BASE_RULES } from '../data/rules';
import { getUpgrade } from '../data/upgrades';
import { WEAPON_ROLES, weaponRole } from '../data/weaponRoles';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, TUNING_MULTIPLIERS, formatStat, weaponStatLines, wholeStatTuningBonus } from '../data/weaponStats';
import { CAMP_TOUR_MIN_COINS, totalWorkshopSpend } from '../coach';
import { summarize, type BattleRecord } from '../history';
import { beltSynergyAttrSetWithOrder, resolveAdventureWeaponSwaps, summarizeBeltSynergiesWithOrder } from '../loadout';
import {
  DEFAULT_PRESET_NAMES, applyLoadoutPreset, autoBuildLoadout, filterAndSortArmoryDetailed,
  isSynergyGroupActive, loadLoadoutPresets, reorderCharmSlots, saveLoadoutPreset,
  selectEvolutionTriggerGroupAll, selectSynergyGroupAll, toggleEvolutionTriggerGroup,
  toggleEvolutionTriggerSub, toggleSynergyFilterGroup, toggleSynergySubAttr,
  type ArmoryQuickFilter, type ArmorySortMode, type EvolutionTriggerFilterToken,
  type EvolutionTriggerMatchMode, type LoadoutPreset, type SynergyFilterToken, type SynergyMatchMode,
} from '../loadoutPresets';
import {
  buyTuning, buyUpgrade, canBuyUpgrade, canTune, charmSlots, equipCharm, equipSwapLens, equipWeaponEvolution,
  equippedCharms, equippedEvolutionOf, equippedLensForWeapon, getUnlockedUpgrades, markCoachMarkSeen, refundAllCamp, refundTuning,
  refundUpgrade, refundableCoins, swapCharm, swapLensSlotsOf, toggleActiveBlueprint, toggleCharm, totalStars, tuningCost, tuningSpent,
  unequipSwapLens, unlockedEvolutionsForWeapon, upgradeCost, upgradeSpentCoins, upgradeTier, weaponBuild,
  weaponBuilds, weaponLevel, weaponLevelsInWorld,
} from '../progress';
import { appliedSwapFromLens, getSwapLens, swapsForWeapon } from '../swaps';
import { buildBeltSlotDescriptors, type BeltSlotDescriptor } from '../ui/evolutionViewModel';
import { SYNERGY_FILTER_GROUPS, expandFilterGroups } from '../ui/synergyMeta';
import { DraggableBeltSlot, resolveUnderstudyDragPreview, useDeclarativeBeltDrag } from './armory/DeclarativeBeltReorder';
import { FocusedWeaponBar } from './armory/FocusedWeaponBar';
import { SynergyFilterBar, type ArmoryFilterTab } from './armory/SynergyFilterBar';
import { TactileSpringPressable, WeaponBeltBanners } from './armory/WeaponBeltStrip';
import { CENTER, FLEX_MIN, HIT_SLOP_6, ROW, ROW_BETWEEN, TABULAR, RotatingCaret, dashedInset, isSvgEl, paperBox, paperPill, useRisingScalePop } from './armoryHudShared';
import BattleHistory from './BattleHistory';
import BountyBoard from './BountyBoard';
import { LivingBreath } from './CompanionBubble';
import { useEvoCounterExplainer } from './EvoCounterExplainer';
import { CageBarsSvg, CagePadlockSvg } from './RescueArt';
import { FighterPassivesList, SynergySummaryChips } from './SharedCards';
import { AnimatedDisclosure, CoinPill, INK, PopIn, TONE, TactilePressable } from './ui';
import SwapLensTray, { countUsedSwapLensSlots, isWeaponEligibleForLens, swapLensOwnersMap } from './SwapLensTray';
import WeaponExplainer from './WeaponExplainer';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const EMPTY_TRIGGERS: readonly EvolutionTriggerFilterToken[] = [];
const HAS_CAMP_SVG = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Rect) && isSvgEl(Circle) && isSvgEl(Line);
const HAS_CAMP_GRAD = isSvgEl(Defs) && isSvgEl(RadialGradient) && isSvgEl(Stop) && isSvgEl(Ellipse);
const LOADOUT_TABS: ReadonlySet<CampTab> = new Set(['fighters', 'armory', 'workshop']);
const NO_BATTLES: readonly BattleRecord[] = [];
const LOADOUT_UPGRADES = ['charm_belt', 'evolution_lab'];
const DOUBLE_TAP_MS = 400;

export { PLAYER_SWAPPED_BELT_COACH_KEY };
export type CampTab = 'fighters' | 'armory' | 'workshop' | 'bounties' | 'history';

const SECTIONS: { id: CampTab; title: string; icon: IconName; craftIcon: CraftIconName }[] = [
  { id: 'fighters', title: 'Fighters', icon: 'lorc/tree-branch', craftIcon: 'star' },
  { id: 'armory', title: 'Armory', icon: 'lorc/gems', craftIcon: 'swords' },
  { id: 'workshop', title: 'Workshop', icon: 'lorc/gear-hammer', craftIcon: 'gear' },
  { id: 'bounties', title: 'Bounties', icon: 'lorc/trophy', craftIcon: 'trophy' },
  { id: 'history', title: 'History', icon: 'delapouite/scroll-quill', craftIcon: 'book' },
];
type CampQuickFilter = ArmoryQuickFilter | 'blueprints';
const QUICK_FILTERS: { id: CampQuickFilter; label: string; icon?: IconName }[] = [
  { id: 'all', label: 'All' }, { id: 'synergy', label: 'Synergy', icon: 'lorc/linked-rings' },
  { id: 'hasEvo', label: 'Has Evolution', icon: 'lorc/crystal-shine' },
  { id: 'blueprints', label: 'Blueprints', icon: 'lorc/trophy' },
  { id: 'equipped', label: 'Equipped' }, { id: 'lv2plus', label: 'Level 2+' },
];
const SORT_MODES: { id: ArmorySortMode; label: string }[] = [
  { id: 'shelves', label: 'Shelves' }, { id: 'synergy', label: 'Synergy First' },
  { id: 'level', label: 'Highest Level' }, { id: 'az', label: 'A–Z' },
];

export interface WorkshopPowerUpBanner {
  title: string;
  detail: string;
  icon: IconName;
}

export const formatWorkshopPowerUpBanner = (
  upgrade: UpgradeDef,
  prevTier: number,
  nextTier: number
): WorkshopPowerUpBanner => {
  const title = 'You Got Stronger!';
  if (upgrade.id === 'heavy_hitter') {
    const baseMatch = BASE_RULES.cardBasePoints * 3;
    const before = baseMatch + prevTier * 2;
    const after = baseMatch + nextTier * 2;
    const pct = Math.round(((after - before) / Math.max(1, before)) * 100);
    return { title, detail: `Match Damage: ${before} → ${after} (+${pct}%!)`, icon: upgrade.icon };
  }
  if (upgrade.id === 'tough_hide') {
    return {
      title,
      detail: prevTier === 0 ? `Max Hearts: +${nextTier} ♥ in every fight!` : `Max Hearts: +${prevTier} → +${nextTier} ♥!`,
      icon: upgrade.icon,
    };
  }
  if (upgrade.id === 'hourglass') {
    const before = prevTier * 8;
    const after = nextTier * 8;
    return {
      title,
      detail: prevTier === 0 ? `Clock: +${after}s on timed fights!` : `Clock: +${before}s → +${after}s (+8s!)`,
      icon: upgrade.icon,
    };
  }
  if (upgrade.id === 'lucky_purse') {
    return { title, detail: `Coin Bonus: +${prevTier * 10}% → +${nextTier * 10}%!`, icon: upgrade.icon };
  }
  if (upgrade.id === 'sharp_eyes') {
    return { title, detail: `Starting Hints: +${prevTier} → +${nextTier} 💡!`, icon: upgrade.icon };
  }
  if (upgrade.id === 'charm_belt') {
    return { title, detail: 'Weapon Belt: +1 Weapon Slot unlocked!', icon: upgrade.icon };
  }
  if (upgrade.id === 'evolution_lab') {
    return { title, detail: `Evolution Lab: Tier ${prevTier} → Tier ${nextTier} (faster Evolutions!)`, icon: upgrade.icon };
  }
  return { title, detail: `${upgrade.name}: Tier ${prevTier} → Tier ${nextTier}!`, icon: upgrade.icon };
};

export const formatTuningPowerUpBanner = (
  weaponName: string,
  statLabel: string,
  unit: StatUnit,
  beforeVal: number,
  afterVal: number
): WorkshopPowerUpBanner => ({
  title: 'You Got Stronger!',
  detail: `${weaponName} ${statLabel}: ${formatStat(unit, beforeVal)} → ${formatStat(unit, afterVal)}!`,
  icon: 'lorc/gear-hammer',
});

interface SectionStatus { sub: string; locked?: boolean; badge?: boolean; }
interface Props {
  save: AdventureSave; history?: readonly BattleRecord[]; onChange: (save: AdventureSave) => void;
  onRateBattle?: (battle: BattleRecord, rating: FunRating | null, tags: FunTag[]) => void;
  onClose: () => void; initialTab?: CampTab; initialBountyId?: string | null;
  /** True when routed here from the forced Map -> Camp -> Workshop spotlight tour. */
  forcedWorkshopTour?: boolean;
  returnLevel?: LevelDef | null; onReturnToLevel?: (level: LevelDef) => void;
  onTestLoadout?: (activeTab?: CampTab | null) => void;
  onPracticeFighterTutorial?: (fighter: CharacterName) => void;
  onSaveRestored?: () => void; onReplayWalkthrough?: () => void;
  /** Optional explicit Swap Lens & Trophy Blueprint handlers (fall back to `onChange` when omitted) */
  onEquipSwapLens?: (lensId: string, weaponId: string) => void;
  onUnequipSwapLens?: (lensId: string) => void;
  onToggleBlueprint?: (blueprintId: string) => void;
  /** False when covered by parent overlays so background Camp animations pause */
  active?: boolean;
}

const armoryWeapons = (save: AdventureSave): Weapon[] =>
  save.armory.map(id => getArmoryWeapon(id)).filter((w): w is Weapon => !!w);
const fighterArchetypeTag = (blurb: string): string =>
  (blurb.split(':')[0]?.trim() ?? '').split(/\s+/).map(w => (w ? w[0].toUpperCase() + w.slice(1) : '')).join(' ');
const previewWeaponAudio = (weaponId: string, save: AdventureSave) => {
  if (typeof band?.previewWeaponJoin === 'function') band.previewWeaponJoin(weaponId, weaponLevel(save, weaponId));
  else band.audition(weaponId);
};

function useProgressiveCount(active: boolean, initial: number, max: number, step: number, instant: boolean): number {
  const [count, setCount] = useState(() => (instant ? max : initial));
  useEffect(() => {
    if (instant) return;
    if (!active) { setCount(initial); return; }
    if (count >= max) return;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => { timerId = setTimeout(() => setCount(c => Math.min(max, c + step)), 0); });
    return () => { cancelAnimationFrame(rafId); if (timerId !== null) clearTimeout(timerId); };
  }, [active, count, initial, max, step, instant]);
  return count;
}

const Camp: React.FC<Props> = ({
  save, history = NO_BATTLES, onChange, onRateBattle, onClose, initialTab, initialBountyId, forcedWorkshopTour = false,
  returnLevel, onReturnToLevel, onTestLoadout, onPracticeFighterTutorial, onSaveRestored, onReplayWalkthrough,
  onEquipSwapLens, onUnequipSwapLens, onToggleBlueprint,
  active = true,
}) => {
  const insets = usePWASafeAreaInsets();
  const { width: viewportW } = useWindowDimensions();
  const isNarrow = viewportW < 360;
  const appActive = useAppActive();
  const { isFeedbackOpen, openItemFeedback } = useItemFeedback();
  const { setActiveFighter } = useEvoCounterExplainer();
  useEffect(() => { setActiveFighter(save.selectedFighter); }, [save.selectedFighter, setActiveFighter]);
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const { openStyleStore, getLoadout, isStoreOpen } = useWardrobe();

  const [tab, setTab] = useState<CampTab | null>(initialTab ?? null);
  const [highlightBountyId, setHighlightBountyId] = useState<string | null>(initialBountyId ?? null);
  const [lockedSlotTip, setLockedSlotTip] = useState<BeltSlotDescriptor | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [refundAllConfirming, setRefundAllConfirming] = useState(false);
  const refundConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [powerUpBanner, setPowerUpBanner] = useState<(WorkshopPowerUpBanner & { seq: number }) | null>(null);
  const powerUpSeqRef = useRef(0);
  const powerUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearPowerUpBanner = useCallback(() => {
    setPowerUpBanner(null);
    if (powerUpTimerRef.current) { clearTimeout(powerUpTimerRef.current); powerUpTimerRef.current = null; }
  }, []);
  const showPowerUpBanner = useCallback((banner: WorkshopPowerUpBanner) => {
    const seq = ++powerUpSeqRef.current;
    setPowerUpBanner({ ...banner, seq });
    if (powerUpTimerRef.current) clearTimeout(powerUpTimerRef.current);
    powerUpTimerRef.current = setTimeout(() => {
      powerUpTimerRef.current = null;
      setPowerUpBanner(cur => (cur?.seq === seq ? null : cur));
    }, 4600);
  }, []);
  const clearRefundConfirm = useCallback(() => {
    setRefundAllConfirming(false);
    if (refundConfirmTimerRef.current) { clearTimeout(refundConfirmTimerRef.current); refundConfirmTimerRef.current = null; }
  }, []);
  useEffect(() => () => {
    if (refundConfirmTimerRef.current) clearTimeout(refundConfirmTimerRef.current);
    if (powerUpTimerRef.current) clearTimeout(powerUpTimerRef.current);
  }, []);
  const campLive = active && appActive && !reducedMotion && !isStoreOpen && !isFeedbackOpen && !settingsOpen;
  const [expandedFighterDetails, setExpandedFighterDetails] = useState<Partial<Record<CharacterName, boolean>>>({});
  const [reactions, setReactions] = useState<Partial<Record<CharacterName, FighterReactionEvent>>>({});
  const [slotsFullNote, setSlotsFullNote] = useState<'charms' | null>(null);
  const [slotsFullSeq, setSlotsFullSeq] = useState(0);
  const [armoryFocus, setArmoryFocus] = useState<string | null>(null);
  const [selectedLensId, setSelectedLensId] = useState<string | null>(null);
  const [ineligibleLensWeaponId, setIneligibleLensWeaponId] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState<CampQuickFilter>('all');
  const [filterTab, setFilterTab] = useState<ArmoryFilterTab>('effects');
  const [selectedSynergies, setSelectedSynergies] = useState<SynergyFilterToken[]>([]);
  const [synergyMatchMode, setSynergyMatchMode] = useState<SynergyMatchMode>('all');
  const [selectedEvoTriggers, setSelectedEvoTriggers] = useState<EvolutionTriggerFilterToken[]>([]);
  const [evoTriggerMatchMode, setEvoTriggerMatchMode] = useState<EvolutionTriggerMatchMode>('any');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<ArmorySortMode>('shelves');
  const [sortAnchorCharms, setSortAnchorCharms] = useState<string[]>(() => equippedCharms(save));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [autoUndo, setAutoUndo] = useState<{ prevCharms: readonly string[]; prevEquippedEvolutions: Record<string, string>; summary: string } | null>(null);
  const [presets, setPresets] = useState<(LoadoutPreset | null)[]>(() => loadLoadoutPresets());
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [armoryTray, setArmoryTray] = useState<'presets' | 'filter' | 'search' | null>(null);

  const reactionSeq = useRef(0);
  const lastArmoryTapRef = useRef<{ id: string; at: number } | null>(null);
  const campScrollRef = useRef<ScrollView | null>(null);
  const dockScrollRef = useRef<ScrollView | null>(null);
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const seenSpotlightIds = spotlight?.persisted.seenIds;
  const spotlightsDisabled = Boolean(spotlight?.persisted.disabledAll);
  const spotlightActiveRef = useRef(Boolean(spotlight?.isActive));
  spotlightActiveRef.current = Boolean(spotlight?.isActive);
  const hasAnyUnlockedEvo = (save.unlockedWeaponEvolutions?.length ?? 0) > 0;
  const hasSwapsFeature = Boolean(save.swapsUnlocked || (save.unlockedSwapLenses?.length ?? 0) > 0);
  const unlockedLensCount = save.unlockedSwapLenses?.length ?? 0;
  const unlockedOwnedEvos = useMemo<WeaponEvolutionDef[]>(() => {
    const owned = new Set(save.armory);
    const list: WeaponEvolutionDef[] = [];
    for (const evoId of save.unlockedWeaponEvolutions ?? []) {
      const def = getWeaponEvolution(evoId);
      if (def && owned.has(def.weaponId)) list.push(def);
    }
    return list;
  }, [save.armory, save.unlockedWeaponEvolutions]);
  const showEvolutionTriggers = unlockedOwnedEvos.length > 0;
  const activeEvoTriggers = showEvolutionTriggers ? selectedEvoTriggers : EMPTY_TRIGGERS;
  const focusedWeaponHasUnlockedEvo = Boolean(armoryFocus && hasAnyUnlockedEvo && unlockedEvolutionsForWeapon(save, armoryFocus).length > 0);

  useEffect(() => {
    if (!showEvolutionTriggers) {
      setFilterTab('effects');
      setSelectedEvoTriggers([]);
    }
  }, [showEvolutionTriggers]);

  const totalRefundable = refundableCoins(save);
  const workshopSpend = totalWorkshopSpend(save);
  const hasWorkshopSpend = workshopSpend > 0;
  const forcedHubTriggeredRef = useRef(false);
  const forcedWorkshopTriggeredRef = useRef(false);
  const isForcedWorkshopPending =
    Boolean(forcedWorkshopTour) &&
    Boolean(save.workshopUnlocked) &&
    !hasWorkshopSpend &&
    save.coins >= CAMP_TOUR_MIN_COINS;

  useEffect(() => {
    if (!triggerTour) return;
    const t = setTimeout(() => {
      if (spotlightActiveRef.current) return;
      const opts = { speaker: save.selectedFighter };
      if (isForcedWorkshopPending) {
        if (tab === null) {
          if (!forcedHubTriggeredRef.current && triggerTour('adv_camp_forced_hub', { ...opts, allowReplay: true })) {
            forcedHubTriggeredRef.current = true;
            spotlightRef.current?.markSeen('adv_camp_hub');
          }
          return;
        }
        if (tab === 'workshop') {
          const firstIsHeavy = canBuyUpgrade(saveRef.current, 'heavy_hitter');
          if (
            !forcedWorkshopTriggeredRef.current &&
            triggerTour('adv_camp_forced_workshop', {
              ...opts,
              allowReplay: true,
              ...(!firstIsHeavy
                ? {
                    titleOverride: 'Grab Your First Upgrade!',
                    bodyOverride: 'Tap to power up right now — every upgrade is permanent and 100% free to refund anytime!',
                  }
                : null),
            })
          ) {
            forcedWorkshopTriggeredRef.current = true;
            spotlightRef.current?.markSeen('adv_workshop_upgrades');
            spotlightRef.current?.markSeen('adv_camp_hub');
          }
          return;
        }
      }
      const hasSeenForcedWorkshop = Boolean(
        seenSpotlightIds?.includes('adv_camp_forced_workshop') || forcedWorkshopTriggeredRef.current
      );
      const hasSeenForcedHub = Boolean(
        seenSpotlightIds?.includes('adv_camp_forced_hub') || forcedHubTriggeredRef.current || hasSeenForcedWorkshop
      );
      if (tab === null) {
        const shouldShowCampHub = save.workshopUnlocked && !hasWorkshopSpend && !hasSeenForcedHub;
        if (!(shouldShowCampHub && triggerTour('adv_camp_hub', opts)) && save.unlockedFighters.length > 1) {
          triggerTour('adv_camp_fighters', opts);
        }
      } else if (tab === 'armory' && save.armory.length > 0) {
        if (
          save.swapsUnlocked &&
          unlockedLensCount > 0 &&
          !seenSpotlightIds?.includes('adv_swap_lenses_intro')
        ) {
          triggerTour('adv_swap_lenses_intro', opts);
        } else if (!triggerTour('adv_armory_and_evolutions', opts)) {
          const showedFilterTour =
            armoryTray === 'filter' && save.armory.length >= 6 && showEvolutionTriggers
              ? triggerTour('adv_weapon_filters', opts)
              : false;
          if (!showedFilterTour && focusedWeaponHasUnlockedEvo) triggerTour('adv_armory_evolutions', opts);
        }
      } else if (tab === 'workshop' && save.workshopUnlocked && !hasWorkshopSpend && !hasSeenForcedWorkshop) {
        triggerTour('adv_workshop_upgrades', opts);
      }
    }, 320);
    return () => clearTimeout(t);
  }, [triggerTour, tab, armoryTray, showEvolutionTriggers, save.selectedFighter, save.armory.length, save.workshopUnlocked, save.unlockedFighters.length, save.swapsUnlocked, unlockedLensCount, seenSpotlightIds, focusedWeaponHasUnlockedEvo, isForcedWorkshopPending, hasWorkshopSpend]);

  const slotsShakeX = useSharedValue(0);
  useEffect(() => {
    if (slotsFullSeq === 0 || reducedMotion) { slotsShakeX.value = 0; return; }
    const legs = geometricShakeKeyframes(10, 4, SHAKE.decay, -1);
    slotsShakeX.value = withSequence(...legs.map((v, idx) => withTiming(v, { duration: idx === 0 ? SHAKE.firstLegMs : idx === legs.length - 1 ? SHAKE.settleMs : SHAKE.legMs, easing: EASE.ui })));
  }, [slotsFullSeq, reducedMotion, slotsShakeX]);
  useEffect(() => () => cancelAnimation(slotsShakeX), [slotsShakeX]);
  const slotsShakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: slotsShakeX.value }] }));

  useEffect(() => { setTab(initialTab ?? null); }, [initialTab]);
  useEffect(() => { setHighlightBountyId(initialBountyId ?? null); }, [initialBountyId]);
  const open = useCallback((next: CampTab | null) => {
    clearRefundConfirm();
    if (next !== 'workshop') clearPowerUpBanner();
    if (next !== 'armory') setArmoryFocus(null);
    if (next !== 'bounties') setHighlightBountyId(null);
    setTab(next); setSlotsFullNote(null); setSelectedSlot(null); setLockedSlotTip(null); setArmoryTray(null); setSelectedLensId(null);
    if (next === 'armory') { setSortAnchorCharms(equippedCharms(saveRef.current)); lastArmoryTapRef.current = null; }
  }, [clearRefundConfirm, clearPowerUpBanner]);
  const handleCampEscape = useCallback(() => {
    if (tab === 'armory' && armoryFocus) {
      sfx('back');
      setArmoryFocus(null);
      return;
    }
    if (tab !== null) {
      sfx('back');
      open(null);
    }
  }, [tab, armoryFocus, open]);
  useKeyboardNav({
    enabled: active && !settingsOpen && !isStoreOpen && !isFeedbackOpen && !spotlight?.isActive && (tab !== null || Boolean(armoryFocus)),
    priority: KEY_PRIORITY.SHEET,
    onCancel: handleCampEscape,
  });
  useAndroidBackHandler(() => {
    if (settingsOpen) { setSettingsOpen(false); return true; }
    if (tab === 'armory' && armoryFocus) { setArmoryFocus(null); return true; }
    if (tab !== null) { open(null); return true; }
    return false;
  }, settingsOpen || tab !== null || Boolean(armoryFocus));
  useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') band.playScreenMusic('camp');
    return () => {
      if (typeof band?.setLoadoutPreview === 'function') band.setLoadoutPreview(null);
      if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic('camp');
      else if (typeof band?.stop === 'function' && band.current === 'camp') band.stop();
    };
  }, []);

  const prevArmoryCharmsRef = useRef<readonly string[]>([]);
  const wasArmoryOpenRef = useRef(false);
  const armoryCharms = equippedCharms(save);
  const armoryWeaponsKey = armoryCharms.map(id => `${id}:${weaponLevel(save, id)}`).join('|');
  const isArmoryOpen = tab === 'armory';

  useEffect(() => {
    if (typeof band?.setLoadoutPreview !== 'function') return;
    if (!isArmoryOpen) {
      if (wasArmoryOpenRef.current) { wasArmoryOpenRef.current = false; prevArmoryCharmsRef.current = []; band.setLoadoutPreview(null); }
      return;
    }
    const prevWeapons = wasArmoryOpenRef.current ? prevArmoryCharmsRef.current : [];
    const highlightWeaponId = wasArmoryOpenRef.current ? armoryCharms.find(id => !prevWeapons.includes(id)) ?? null : null;
    wasArmoryOpenRef.current = true;
    prevArmoryCharmsRef.current = armoryCharms;
    band.setLoadoutPreview({ phase: 'overworld', weapons: armoryCharms, weaponLevels: Object.fromEntries(armoryCharms.map(id => [id, weaponLevel(save, id)])), highlightWeaponId });
  }, [isArmoryOpen, armoryWeaponsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const fireFighterReaction = (name: CharacterName, type: FighterReactionType) => {
    reactionSeq.current += 1;
    setReactions(prev => ({ ...prev, [name]: { type, id: reactionSeq.current } }));
  };

  useEffect(() => { if (totalRefundable <= 0) clearRefundConfirm(); }, [totalRefundable, clearRefundConfirm]);
  const charms = useMemo(() => equippedCharms(save), [save]);
  const slots = charmSlots(save);
  const builds = weaponBuilds(save);
  const orderedUpgrades = useMemo(() => {
    const unlocked = getUnlockedUpgrades(save);
    return [...unlocked.filter(u => LOADOUT_UPGRADES.includes(u.id)), ...unlocked.filter(u => !LOADOUT_UPGRADES.includes(u.id))];
  }, [save]);
  const buildTheme = useMemo(() => deriveBuildTheme(charms, 0), [charms]);

  const handleSelectLens = useCallback((lensId: string | null) => {
    setSelectedLensId(lensId);
    setIneligibleLensWeaponId(null);
  }, []);

  const handleEquipSwapLens = useCallback(
    (lensId: string, weaponId: string) => {
      setIneligibleLensWeaponId(null);
      if (onEquipSwapLens) onEquipSwapLens(lensId, weaponId);
      else onChange(equipSwapLens(save, lensId, weaponId));
    },
    [onEquipSwapLens, onChange, save]
  );

  const handleUnequipSwapLens = useCallback(
    (lensId: string) => {
      setIneligibleLensWeaponId(null);
      if (onUnequipSwapLens) onUnequipSwapLens(lensId);
      else onChange(unequipSwapLens(save, lensId));
    },
    [onUnequipSwapLens, onChange, save]
  );

  const handleToggleBlueprint = useCallback(
    (blueprintId: string) => {
      if (onToggleBlueprint) onToggleBlueprint(blueprintId);
      else onChange(toggleActiveBlueprint(save, blueprintId));
    },
    [onToggleBlueprint, onChange, save]
  );

  const blueprints = useMemo(() => save.summitBlueprints ?? [], [save.summitBlueprints]);
  const hasBlueprints = blueprints.length > 0;
  const blueprintByWeaponId = useMemo(() => {
    const map = new Map<string, SummitBlueprint>();
    for (const bp of blueprints) map.set(bp.weaponId, bp);
    return map;
  }, [blueprints]);
  const activeBlueprint = useMemo(
    () => (save.activeBlueprintId ? blueprints.find(b => b.id === save.activeBlueprintId) ?? null : null),
    [blueprints, save.activeBlueprintId]
  );
  const adventureSwaps = useMemo(
    () => resolveAdventureWeaponSwaps(save, charms, builds),
    [save, charms, builds]
  );
  const lensOwners = useMemo(() => swapLensOwnersMap(save), [save]);
  const usedLensSlots = useMemo(() => countUsedSwapLensSlots(save), [save]);
  const maxLensSlots = swapLensSlotsOf(save);
  const firstSwapEligibleSlotIdx = useMemo(() => {
    const candidateLens = selectedLensId ?? save.unlockedSwapLenses?.[0] ?? null;
    if (!candidateLens) return -1;
    return charms.findIndex(wId => isWeaponEligibleForLens(save, wId, candidateLens));
  }, [selectedLensId, save, charms]);

  const activeSwapsForWeapon = useCallback(
    (weaponId: string): readonly AppliedWeaponSwap[] | null => {
      const resolved = swapsForWeapon(adventureSwaps, weaponId);
      if (resolved.length > 0) return resolved;
      if (activeBlueprint && activeBlueprint.weaponId === weaponId) {
        return activeBlueprint.swaps;
      }
      const equippedLens = equippedLensForWeapon(save, weaponId);
      if (equippedLens) {
        const lens = getSwapLens(equippedLens.lensId);
        if (lens) {
          const evoId = equippedLens.evoId ?? equippedEvolutionOf(save, weaponId) ?? undefined;
          return [appliedSwapFromLens(lens, weaponId, evoId)];
        }
      }
      return null;
    },
    [adventureSwaps, activeBlueprint, save]
  );

  const filteredArmoryMatches = useMemo(() => {
    const detailed = filterAndSortArmoryDetailed(
      { ...save, charms: sortAnchorCharms },
      { quick: quickFilter === 'blueprints' ? 'all' : quickFilter, synergyFilters: selectedSynergies, synergyMatchMode, evolutionTriggerFilters: activeEvoTriggers, evolutionTriggerMatchMode: evoTriggerMatchMode, query: searchQuery, sort: sortMode }
    );
    if (quickFilter === 'blueprints') {
      return detailed.filter(m => blueprintByWeaponId.has(m.weapon.id));
    }
    return detailed;
  }, [save, sortAnchorCharms, quickFilter, selectedSynergies, synergyMatchMode, activeEvoTriggers, evoTriggerMatchMode, searchQuery, sortMode, blueprintByWeaponId]);
  const filteredArmory = useMemo(() => filteredArmoryMatches.map(m => m.weapon), [filteredArmoryMatches]);
  const activeFilterAttrs = useMemo<ReadonlySet<SynergyAttrId> | undefined>(
    () => (selectedSynergies.length > 0 ? new Set(expandFilterGroups(selectedSynergies)) : undefined),
    [selectedSynergies]
  );
  const hasAnyStructuredFilter = selectedSynergies.length > 0 || activeEvoTriggers.length > 0;
  const filterMatchByWeapon = useMemo(() => {
    const map = new Map<string, { baseMatches: boolean; matchingEvoIds: ReadonlySet<string>; matchingTriggerEvoIds: ReadonlySet<string> }>();
    if (hasAnyStructuredFilter) {
      for (const m of filteredArmoryMatches) {
        map.set(m.weapon.id, {
          baseMatches: m.baseMatches,
          matchingEvoIds: new Set(m.matchingEvoIds),
          matchingTriggerEvoIds: new Set(m.matchingTriggerEvoIds),
        });
      }
    }
    return map;
  }, [filteredArmoryMatches, hasAnyStructuredFilter]);
  const expandedTraitGroups = useMemo(() => SYNERGY_FILTER_GROUPS.filter(g => g.expandable && isSynergyGroupActive(selectedSynergies, g.id)), [selectedSynergies]);

  const refreshSortOrder = (nextCharms: readonly string[] = charms) => setSortAnchorCharms([...nextCharms]);
  const sortOrderStale = (sortMode === 'synergy' || quickFilter === 'synergy' || quickFilter === 'equipped') && charms.join(',') !== sortAnchorCharms.join(',');
  const handlePressSynergyTag = (attr: SynergyAttrId) => {
    setFilterTab('effects'); setSelectedSynergies([attr]); setQuickFilter('all'); setSearchQuery(''); setArmoryTray('filter'); refreshSortOrder();
    campScrollRef.current?.scrollTo({ y: 0, animated: !reducedMotion });
  };

  const beltSlots = useMemo(() => buildBeltSlotDescriptors(save), [save]);
  const beltSynergyLinks = useMemo(() => summarizeBeltSynergiesWithOrder(charms), [charms]);
  const understudyIdx = charms.indexOf(UNDERSTUDY_ID);
  const understudyTarget = understudyIdx > 0 ? getArmoryWeapon(charms[understudyIdx - 1], builds) : null;
  const activeFilterCount = (quickFilter !== 'all' ? 1 : 0) + selectedSynergies.length + activeEvoTriggers.length + (sortMode !== 'shelves' ? 1 : 0);
  const savedPresetsCount = presets.filter(Boolean).length;
  const isJestEnv = typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
  const fightersMountCount = useProgressiveCount(tab === 'fighters', 4, FIGHTERS.length, 4, isJestEnv);
  const armoryMountStep = useProgressiveCount(tab === 'armory', 1, WEAPON_ROLES.length, 2, isJestEnv);

  const saveRef = useRef(save); saveRef.current = save;
  const charmsRef = useRef(charms); charmsRef.current = charms;
  const slotsRef = useRef(slots); slotsRef.current = slots;
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange;
  const spotlightRef = useRef(spotlight); spotlightRef.current = spotlight;

  const toggleEquipRef = useCallback((weaponId: string) => {
    const curSave = saveRef.current;
    const curCharms = charmsRef.current;
    const equipped = curCharms.includes(weaponId);
    if (!equipped && curCharms.length >= slotsRef.current) { sfx('back'); setSlotsFullNote('charms'); setSlotsFullSeq(n => n + 1); return; }
    if (!equipped) previewWeaponAudio(weaponId, curSave); else sfx('back');
    setSlotsFullNote(null); setSelectedSlot(null); setAutoUndo(null);
    const nextSave = toggleCharm(curSave, weaponId);
    onChangeRef.current(!equipped && nextSave !== curSave ? markCoachMarkSeen(nextSave, PLAYER_SWAPPED_BELT_COACH_KEY) : nextSave);
  }, []);

  const handleSwapIntoSlot = (slotIdx: number, newWeaponId: string) => {
    const oldId = charms[slotIdx];
    if (!oldId || oldId === newWeaponId || charms.includes(newWeaponId)) return;
    previewWeaponAudio(newWeaponId, save);
    const nextCharms = [...charms];
    nextCharms[slotIdx] = newWeaponId;
    setSlotsFullNote(null); setSelectedSlot(slotIdx); setArmoryFocus(newWeaponId); setAutoUndo(null);
    onChange(markCoachMarkSeen({ ...save, charms: nextCharms }, PLAYER_SWAPPED_BELT_COACH_KEY));
  };
  const handleNudgeSlot = useCallback((from: number, to: number) => {
    if (to < 0 || to >= charms.length || from === to) return;
    sfx('click'); setAutoUndo(null); onChange(reorderCharmSlots(save, from, to)); setSelectedSlot(to);
  }, [charms.length, onChange, save]);

  const canDragReorder = charms.length > 1;
  const beltDrag = useDeclarativeBeltDrag({ unlockedCount: charms.length, enabled: canDragReorder, onReorder: handleNudgeSlot });
  const previewUnderstudyText = useMemo(() => resolveUnderstudyDragPreview(charms, beltDrag.dragState, id => getArmoryWeapon(id, builds)?.name), [charms, beltDrag.dragState, builds]);

  const handleAutoEquip = () => {
    const result = autoBuildLoadout(save, returnLevel);
    sfx('confirm');
    setAutoUndo({ prevCharms: [...charms], prevEquippedEvolutions: { ...(save.equippedEvolutions ?? {}) }, summary: result.summary });
    setSelectedSlot(null); refreshSortOrder(result.save.charms);
    const swappedIn = result.save.charms.some(id => !charms.includes(id));
    onChange(swappedIn ? markCoachMarkSeen(result.save, PLAYER_SWAPPED_BELT_COACH_KEY) : result.save);
  };
  const handleSavePreset = (slot: 0 | 1 | 2) => {
    sfx('confirm');
    setPresets(saveLoadoutPreset(slot, save, DEFAULT_PRESET_NAMES[slot]));
    setPresetNotice(`Saved "${DEFAULT_PRESET_NAMES[slot]}" (${charms.length} weapons)`);
  };
  const handleLoadPreset = (slot: 0 | 1 | 2) => {
    const p = presets[slot];
    if (!p) { handleSavePreset(slot); return; }
    sfx('confirm'); setAutoUndo(null);
    const nextSave = applyLoadoutPreset(save, p);
    const swappedIn = nextSave.charms.some(id => !charms.includes(id));
    refreshSortOrder(nextSave.charms);
    onChange(swappedIn ? markCoachMarkSeen(nextSave, PLAYER_SWAPPED_BELT_COACH_KEY) : nextSave);
    setPresetNotice(`Loaded "${p.name}"`); setSelectedSlot(null);
  };

  const totalWorkshopCards = orderedUpgrades.length + save.armory.length;
  const firstBuyableUpgradeId = useMemo(
    () =>
      canBuyUpgrade(save, 'heavy_hitter')
        ? 'heavy_hitter'
        : orderedUpgrades.find(u => canBuyUpgrade(save, u.id))?.id ?? null,
    [orderedUpgrades, save]
  );
  const firstArmoryWeaponId = useMemo(() => (filteredArmory.find(w => unlockedEvolutionsForWeapon(save, w.id).length > 0) ?? filteredArmory[0])?.id ?? null, [filteredArmory, save]);

  const markWorkshopTutorialsSeen = useCallback(() => {
    spotlightRef.current?.markSeen('adv_workshop_upgrades');
    spotlightRef.current?.markSeen('adv_camp_hub');
    spotlightRef.current?.markSeen('adv_camp_forced_hub');
    spotlightRef.current?.markSeen('adv_camp_forced_workshop');
  }, []);

  const handleBuyUpgrade = useCallback((upgradeId: UpgradeDef['id'], isFirst: boolean) => {
    const prevSave = saveRef.current;
    const prevTier = upgradeTier(prevSave, upgradeId);
    const nextSave = buyUpgrade(prevSave, upgradeId);
    sfx('unlock');
    if (typeof band?.cue === 'function') band.cue('star', { amount: 2 });
    void triggerHaptic?.('medium');
    if (nextSave !== prevSave) markWorkshopTutorialsSeen();
    if (isFirst) {
      if (upgradeId === 'tough_hide' && spotlightRef.current?.session?.tour.id === 'adv_camp_forced_workshop') {
        spotlightRef.current?.dismissTransient('adv_camp_forced_workshop');
      } else {
        spotlightRef.current?.notifyTargetActivated('workshop:first-buyable');
      }
    }
    if (nextSave !== prevSave) {
      const def = getUpgrade(upgradeId);
      showPowerUpBanner(formatWorkshopPowerUpBanner(def, prevTier, prevTier + 1));
    }
    onChangeRef.current(nextSave);
  }, [markWorkshopTutorialsSeen, showPowerUpBanner]);
  const handleRefundUpgrade = useCallback((upgradeId: UpgradeDef['id']) => {
    sfx('coin');
    void selectionHaptic?.();
    onChangeRef.current(refundUpgrade(saveRef.current, upgradeId));
  }, []);
  const handleArmoryTilePress = useCallback((weaponId: string, isFirst: boolean) => {
    const slot = charmsRef.current.indexOf(weaponId);
    const now = Date.now();
    const isDoubleTap = lastArmoryTapRef.current !== null && lastArmoryTapRef.current.id === weaponId && now - lastArmoryTapRef.current.at <= DOUBLE_TAP_MS;
    setArmoryFocus(weaponId); setLockedSlotTip(null); setSelectedSlot(slot >= 0 ? slot : null);
    if (isFirst) spotlightRef.current?.notifyTargetActivated('armory:first-weapon');
    if (isDoubleTap) { lastArmoryTapRef.current = null; toggleEquipRef(weaponId); }
    else { lastArmoryTapRef.current = { id: weaponId, at: now }; sfx('click'); }
  }, [toggleEquipRef]);

  const renderArmoryTile = (w: Weapon, idx: number, count: number) => {
    const tileHasActiveBp = Boolean(activeBlueprint && activeBlueprint.weaponId === w.id);
    const tileHasLens = Boolean(equippedLensForWeapon(save, w.id));
    const tileHasSavedBp = !tileHasActiveBp && blueprintByWeaponId.has(w.id);
    const swapBadgeKind = tileHasActiveBp ? 'active_bp' : tileHasLens ? 'lens' : tileHasSavedBp ? 'saved_bp' : null;
    return (
      <CampArmoryTile
        key={w.id} weapon={w} slot={charms.indexOf(w.id)} beltFull={charms.length >= slots} isViewing={armoryFocus === w.id}
        wLevel={weaponLevel(save, w.id)} unlockedEvoCount={unlockedEvolutionsForWeapon(save, w.id).length}
        matchedEvoCount={filterMatchByWeapon.get(w.id)?.matchingEvoIds.size ?? 0}
        matchedTriggerEvoCount={filterMatchByWeapon.get(w.id)?.matchingTriggerEvoIds.size ?? 0}
        swapBadgeKind={swapBadgeKind}
        isSpotlightArmoryWeapon={w.id === firstArmoryWeaponId} animateEntry={idx < 12}
        delayMs={reducedStaggerDelay(idx, Math.max(1, Math.min(12, count)), STAGGER.card, reducedMotion)} scrollRef={campScrollRef} onPressTile={handleArmoryTilePress} onToggleEquip={toggleEquipRef}
      />
    );
  };

  const battles = summarize(history);
  const statusOf = (id: CampTab): SectionStatus => {
    switch (id) {
      case 'fighters': return { sub: `${save.selectedFighter} · ${save.unlockedFighters.length}/${FIGHTERS.length} friends rescued`, badge: false };
      case 'armory': return { sub: save.armory.length === 0 ? 'No weapons yet' : `${charms.length}/${slots} belt · ${save.armory.length} owned`, badge: charms.length < Math.min(slots, save.armory.length) };
      case 'workshop': return save.workshopUnlocked
        ? { sub: totalRefundable > 0 ? `${formatCoins(totalRefundable)} coins invested` : `${slots}/6 belt slots`, badge: totalRefundable === 0 && save.coins >= 60 }
        : { sub: `${unlockHint({ kind: 'feature', id: 'workshop' }, save) ?? 'Keep playing'} to open`, locked: true };
      case 'bounties': return save.bountiesUnlocked
        ? { sub: `${save.completedBounties.length}/${BOUNTIES.length} completed`, badge: BOUNTIES.some(b => isBountyUnlocked(save, b) && !save.completedBounties.includes(b.id) && b.progress(save) / b.target >= 0.75) }
        : { sub: `${unlockHint({ kind: 'feature', id: 'bounties' }, save) ?? 'Keep playing'} to open`, locked: true };
      case 'history': return { sub: battles.battles === 0 ? 'No battles yet' : `${battles.battles} ${battles.battles === 1 ? 'battle' : 'battles'} · best ${battles.bestDpm.toLocaleString()} damage / min` };
    }
  };

  const section = SECTIONS.find(x => x.id === tab);
  const practiceUnlocked = Boolean(save.clearedLevels?.includes('1-4')) || (save.stars['1-4'] ?? 0) >= 1 || save.seenMechanics.includes('practice');
  const showTestLoadoutBtn = Boolean(onTestLoadout) && practiceUnlocked && (tab === null || LOADOUT_TABS.has(tab));
  const sectionRows = SECTIONS.map(x => ({ ...x, status: statusOf(x.id) }));
  const activeTourId = tab === 'armory' ? 'adv_armory_and_evolutions' : tab === 'workshop' ? 'adv_workshop_upgrades' : tab === null ? 'adv_camp_hub' : null;
  const wornCosmeticsCount = countEquippedCosmetics(getLoadout(save.selectedFighter));
  const campSectionTabs: ManilaTabItem[] = sectionRows.map(s => ({
    key: s.id, label: s.title, craftIcon: s.craftIcon, disabled: Boolean(s.status.locked),
    badge: s.status.badge ? '!' : undefined, testID: `camp-section-tabs-${s.id}`,
  }));
  const tabSpotlightEnabled: Record<string, boolean> = {
    fighters: save.unlockedFighters.length > 1, armory: save.armory.length > slots,
    workshop: save.workshopUnlocked, bounties: save.bountiesUnlocked,
  };
  const lastArmoryFocusRef = useRef<string | null>(armoryFocus);
  if (tab === 'armory' && armoryFocus) lastArmoryFocusRef.current = armoryFocus;
  const dockOpen = tab === 'armory' && Boolean(armoryFocus);
  const dockModal = useModalMotion(dockOpen, { travelY: 48, sheet: true });
  const effectiveDockFocus = dockOpen ? armoryFocus : lastArmoryFocusRef.current;
  const dockSwapO = useSharedValue(1);
  const prevDockFocusRef = useRef<string | null>(effectiveDockFocus);
  useEffect(() => {
    if (!dockOpen) {
      prevDockFocusRef.current = null;
      dockSwapO.value = 1;
      return;
    }
    if (prevDockFocusRef.current && prevDockFocusRef.current !== armoryFocus) {
      cancelAnimation(dockSwapO);
      dockSwapO.value = 0;
      dockSwapO.value = stayTiming(1, { duration: reducedMotion ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
    }
    prevDockFocusRef.current = armoryFocus;
  }, [dockOpen, armoryFocus, reducedMotion, dockSwapO]);
  useEffect(() => () => cancelAnimation(dockSwapO), [dockSwapO]);
  const dockSwapStyle = useAnimatedStyle(() => ({ opacity: dockSwapO.value }));

  const handleRefundAllPress = () => {
    if (!refundAllConfirming) {
      sfx('click');
      setRefundAllConfirming(true);
      if (refundConfirmTimerRef.current) clearTimeout(refundConfirmTimerRef.current);
      refundConfirmTimerRef.current = setTimeout(() => {
        setRefundAllConfirming(false);
        refundConfirmTimerRef.current = null;
      }, 4000);
      return;
    }
    clearRefundConfirm();
    sfx('coin');
    void selectionHaptic?.();
    onChange(refundAllCamp(save));
  };

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <PaperTextureLayer tone="walnut" opacity={0.8} />
      <View pointerEvents="none" style={st.walnutOuterStitch} />
      <View style={{ flex: 1 }}>
        <View style={st.topWalnutChrome}>
          <NineSlicePlate source={NB3_HUB_ASSETS.workbenchHeader} slice={NB3_HUB_SLICES.workbenchHeader.slice} edgeWidth={NB3_HUB_SLICES.workbenchHeader.edgeWidth} />
          <View style={st.top}>
            <TactilePressable onPress={() => { sfx('back'); if (tab) open(null); else onClose(); }} hitSlop={HIT_SLOP_6} translateY={BTN_PRESS.smallTranslateY} style={st.back} accessibilityLabel={tab ? 'Back to camp' : 'Back to map'}>
              <View pointerEvents="none" style={st.backStitch} />
              <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
            </TactilePressable>
            <View style={st.titleRow}>
              {tab === null && !isNarrow && <CraftIcon name="campfire" size={22} sticker />}
              <Text style={[st.title, isNarrow && st.titleNarrow, { fontSize: scaleText(isNarrow ? 13.5 : 15, textScale) }]} numberOfLines={1}>{(section?.title ?? 'Camp').toUpperCase()}</Text>
            </View>
            {showTestLoadoutBtn && (
              <TactilePressable testID="camp-test-loadout" onPress={() => { sfx('confirm'); onTestLoadout?.(tab); }} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }} translateY={BTN_PRESS.smallTranslateY} style={st.testLoadoutBtn} accessibilityRole="button" accessibilityLabel="Practice in Training Arena">
                <Icon name="lorc/archery-target" size={18} noShadow />
                <Text style={[st.testLoadoutText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>Practice</Text>
              </TactilePressable>
            )}
            {activeTourId && !spotlightsDisabled && <SpotlightHelpButton tourId={activeTourId} compact testID="camp-help-btn" />}
            {tab === null && (
              <TactilePressable testID="camp-open-settings" onPress={() => { sfx('click'); setSettingsOpen(true); }} translateY={BTN_PRESS.smallTranslateY} style={[st.headerSettingsBtn, isNarrow && st.headerSettingsBtnNarrow]} accessibilityRole="button" accessibilityLabel="Settings">
                <View style={st.headerSettingsCircle}><View pointerEvents="none" style={st.backStitch} /><CraftIcon name="gear" size={20} /></View>
              </TactilePressable>
            )}
            {tab === 'fighters' || !save.coinsUnlocked ? (
              <View testID="camp-stars" style={st.starPill}><CraftIcon name="star" size={14} /><Text style={[st.starPillText, { fontSize: scaleText(12.5, textScale) }]}>{totalStars(save)}</Text></View>
            ) : (
              <SpotlightTarget id="workshop:coins" enabled={tab === 'workshop'}><CoinPill coins={save.coins} compact /></SpotlightTarget>
            )}
          </View>

          {tab !== null && (
            <View style={st.manilaRail}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.manilaScrollContent}>
                <ManilaTabs testID="camp-section-tabs" tabs={campSectionTabs} activeKey={tab} variant="cream" compact onSelect={key => { if (key !== tab) { sfx('click'); open(key as CampTab); } }} style={st.campManilaTabs} />
              </ScrollView>
              <View pointerEvents="none" style={st.manilaLip} />
            </View>
          )}
        </View>

        {powerUpBanner && tab === 'workshop' && save.workshopUnlocked && (
          <View style={st.powerUpBannerWrap}>
            <PopIn key={powerUpBanner.seq} delay={0}>
              <View testID="camp-powerup-banner" style={st.powerUpBanner}>
                <View style={st.powerUpIconBadge}>
                  <Icon name={powerUpBanner.icon} size={20} color="#065F46" noShadow />
                </View>
                <View style={FLEX_MIN}>
                  <Text style={[st.powerUpTitle, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>{powerUpBanner.title}</Text>
                  <Text testID="camp-powerup-detail" style={[st.powerUpDetail, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>{powerUpBanner.detail}</Text>
                </View>
                <CraftIcon name="sparkles" size={18} />
              </View>
            </PopIn>
          </View>
        )}

        {totalRefundable > 0 && tab === 'workshop' && save.workshopUnlocked && (
          <View style={st.refundBannerWrap}>
            <PaperSurface tone="gold" stitched stitchInset={3} elevation="sm" radius={11} borderWidth={1.5} borderColor={PAPER.goldEdge} contentStyle={st.refundBanner}>
              <Text style={[st.refundBannerTitle, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>100% Refunds Anytime</Text>
              <View style={st.refundActionRow}>
                {refundAllConfirming && (
                  <TactilePressable testID="camp-refund-all-cancel" onPress={() => { sfx('back'); clearRefundConfirm(); }} translateY={BTN_PRESS.smallTranslateY} style={st.refundCancelBtn} accessibilityRole="button" accessibilityLabel="Cancel refund all">
                    <Text style={[st.refundCancelText, { fontSize: scaleText(11.5, textScale) }]}>Cancel</Text>
                  </TactilePressable>
                )}
                <StitchedButton
                  testID="camp-refund-all"
                  variant={refundAllConfirming ? 'gold' : 'cream'}
                  size="sm"
                  icon="lorc/recycle"
                  accessibilityLabel={refundAllConfirming ? `Confirm Refund All (+${formatCoins(totalRefundable)} coins)` : `Refund All (+${formatCoins(totalRefundable)} coins)`}
                  onPress={handleRefundAllPress}
                >
                  {refundAllConfirming ? (
                    <Text numberOfLines={1} style={[st.buyCoinBtnText, { fontSize: scaleText(12.5, textScale) }]}>Confirm Refund All?</Text>
                  ) : (
                    <>
                      <Text numberOfLines={1} style={[st.buyCoinBtnText, { fontSize: scaleText(12.5, textScale) }]}>{`Refund All (+${formatCoins(totalRefundable)}`}</Text>
                      <CoinIcon size={13} />
                      <Text numberOfLines={1} style={[st.buyCoinBtnText, { fontSize: scaleText(12.5, textScale) }]}>)</Text>
                    </>
                  )}
                </StitchedButton>
              </View>
            </PaperSurface>
          </View>
        )}

        <View style={st.contentStage}>
        {tab === 'bounties' ? (
          <View style={{ flex: 1 }}>
            <BountyBoard
              save={save}
              embedded
              onClose={() => { setHighlightBountyId(null); open(null); }}
              backLabel="Back to camp"
              highlightBountyId={highlightBountyId ?? undefined}
              onEquipWeapon={(wId: string) => {
                const next = equipCharm(save, wId);
                onChange(next !== save ? markCoachMarkSeen(next, PLAYER_SWAPPED_BELT_COACH_KEY) : next);
              }}
              onSwapWeapon={(replaceId: string, withId: string) => {
                const next = swapCharm(save, replaceId, withId);
                onChange(next !== save ? markCoachMarkSeen(next, PLAYER_SWAPPED_BELT_COACH_KEY) : next);
              }}
              onJumpToArmory={(wId?: string) => { setHighlightBountyId(null); if (wId) setArmoryFocus(wId); open('armory'); }}
            />
          </View>
        ) : (
        <ScrollView ref={campScrollRef} style={{ flex: 1 }} contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 24 }]}>
          {tab === null && (
            <View style={st.campHubWrap}>
              <View style={st.awningCard} testID="camp-awning-backdrop">
                <View pointerEvents="none" style={st.awningImgWrap}>
                  <Image source={NB3_HUB_ASSETS.campAwningBackdrop} resizeMode="cover" accessibilityIgnoresInvertColors style={st.fullImg} />
                </View>
                <CampAwningLanterns active={campLive} />
                <View pointerEvents="none" style={st.awningScrim}>
                  <Text style={[st.awningCaption, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>ADVENTURER&apos;S CAMP · BETWEEN FIGHTS</Text>
                </View>
              </View>
              <View style={st.hubGrid}>
                {sectionRows.slice(0, 4).map((x, idx) => (
                  <PopIn key={x.id} delay={staggerDelay(idx, 6, STAGGER.card)} style={st.hubTileWrap}>
                    <SpotlightTarget id={`camp:tab-${x.id}`} enabled={Boolean(tabSpotlightEnabled[x.id])} scrollRef={campScrollRef}>
                      <CampMenuTile id={x.id} title={x.title} craftIcon={x.craftIcon} status={x.status} reduced={reducedMotion} onPress={() => { sfx('click'); spotlight?.notifyTargetActivated(`camp:tab-${x.id}`); open(x.id); }} />
                    </SpotlightTarget>
                  </PopIn>
                ))}
                <PopIn delay={staggerDelay(4, 6, STAGGER.card)} style={st.hubTileWrap}>
                  <View style={st.styleTileHost}>
                    <WashiTape variant="gold" angle={12} width={38} height={11} opacity={0.86} style={st.styleTileTape} />
                    <TactileSpringPressable testID="camp-open-style-store" onPress={() => { sfx('confirm'); openStyleStore(save.selectedFighter, { unlockedFighters: save.unlockedFighters }); }} pressScale={BTN_PRESS.scale} pressTranslateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityLabel={`Open Style Store for ${save.selectedFighter}`} style={st.hubTile}>
                      <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth} />
                      <View style={[st.hubIconPlate, st.styleStoreIconPlate]}><CraftIcon name="jester" size={28} sticker /></View>
                      <Text style={[st.hubTitle, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>Style</Text>
                      <Text style={[st.hubSub, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>{wornCosmeticsCount > 0 ? `${wornCosmeticsCount} worn` : 'Outfits & emotes'}</Text>
                    </TactileSpringPressable>
                  </View>
                </PopIn>
                {sectionRows.slice(4).map(x => (
                  <PopIn key={x.id} delay={staggerDelay(5, 6, STAGGER.card)} style={st.hubTileWrap}>
                    <CampMenuTile id={x.id} title={x.title} craftIcon={x.craftIcon} status={x.status} reduced={reducedMotion} onPress={() => { sfx('click'); open(x.id); }} />
                  </PopIn>
                ))}
              </View>
            </View>
          )}

          {tab === 'history' && <BattleHistory history={history} save={save} onRateBattle={onRateBattle} />}

          {tab === 'fighters' && (
            <>
              {readyMapKeys(save).length > 0 && (
                <TactileSpringPressable testID="camp-key-ready-banner" pressScale={BTN_PRESS.scale} pressTranslateY={BTN_PRESS.smallTranslateY} onPress={onClose} style={st.keyReadyHost}>
                  <WashiTape variant="cream" angle={-10} width={44} height={12} opacity={0.85} style={st.keyReadyTape} />
                  <PaperSurface tone="gold" stitched stitchInset={4} elevation="sm" radius={12} borderWidth={1.75} borderColor={PAPER.goldEdge} style={st.goldCardLedge} contentStyle={st.keyReadyBanner}>
                    <CraftIcon name="key" tone="gold" size={30} sticker />
                    <View style={{ flex: 1 }}>
                      <Text style={[st.keyReadyTitle, { fontSize: scaleText(14.5, textScale) }]}>Golden Key Ready on the Map!</Text>
                      <Text style={[st.keyReadySub, { fontSize: scaleText(12, textScale) }]}>Tap the Golden Key on the map to free a caged friend.</Text>
                    </View>
                  </PaperSurface>
                </TactileSpringPressable>
              )}
              {FIGHTERS.slice(0, fightersMountCount).map((f, fIdx) => {
                const unlocked = save.unlockedFighters.includes(f.name);
                const selected = save.selectedFighter === f.name;
                const isAvatarLive = campLive && Boolean(reactions[f.name]);
                const dossierBody = (
                  <>
                    {unlocked && (
                      <>
                        <WashiTape variant={selected ? 'gold' : 'cream'} angle={-22} width={42} height={12} opacity={0.84} style={st.dossierTapeLeft} />
                        <WashiTape variant={selected ? 'gold' : 'cream'} angle={22} width={42} height={12} opacity={0.84} style={st.dossierTapeRight} />
                      </>
                    )}
                    <PaperSurface tone={unlocked ? 'cream' : 'creamMuted'} stitched={unlocked} stitchInset={4} stitchColor={selected ? 'rgba(169, 125, 22, 0.45)' : undefined} elevation={selected ? 'md' : unlocked ? 'sm' : 'none'} radius={14} borderWidth={selected ? 2.25 : 1.75} borderColor={selected ? PAPER.goldDark : unlocked ? PAPER.kraftRim : '#8C7A68'} style={[st.cardLedge, selected && st.fighterSelectedLedge]} contentStyle={st.fighter}>
                      <View testID={`camp-fighter-${f.name}`} style={{ gap: 9 }}>
                        <View style={st.fighterHead}>
                          {unlocked ? (
                            <View style={{ position: 'relative' }}>
                              {selected && <FighterBuildAura theme={buildTheme} size={50} quiet={!save.effectsOn || !campLive} testID="camp-fighter-build-aura" />}
                              {isAvatarLive ? (
                                <FighterAvatar testID={`camp-fighter-avatar-${f.name}`} character={f.name} size={50} mood="idle" reaction={reactions[f.name] ?? null} animate={campLive} lightweight={false} framed interactive />
                              ) : (
                                <Pressable onPress={() => fireFighterReaction(f.name, 'pet')}>
                                  <LivingBreath seedKey={`camp-fighter-${f.name}`} size={50} active={campLive}>
                                    <FighterAvatar testID={`camp-fighter-avatar-${f.name}`} character={f.name} size={50} mood="idle" animate={false} lightweight framed />
                                  </LivingBreath>
                                </Pressable>
                              )}
                            </View>
                          ) : (
                            <View testID={`camp-fighter-caged-${f.name}`} style={st.cagedThumb} accessibilityLabel="Locked friend silhouette inside a cage">
                              <FighterAvatar testID={`camp-fighter-silhouette-${f.name}`} character={f.name} size={46} mood="urgent" animate={false} lightweight silhouette />
                              <View style={StyleSheet.absoluteFill} pointerEvents="none"><CageBarsSvg width={56} height={56} side="full" /></View>
                              <View style={st.cagedLock} pointerEvents="none"><CagePadlockSvg size={16} /></View>
                            </View>
                          )}
                          <TouchableOpacity style={FLEX_MIN} activeOpacity={unlocked && __DEV__ ? 0.9 : 1} disabled={!unlocked || !__DEV__} onLongPress={__DEV__ ? () => { sfx('confirm'); openItemFeedback({ targetType: 'fighter', targetId: f.name }); } : undefined} delayLongPress={900} testID={`camp-fighter-feedback-${f.name}`}>
                            <Text style={[st.fighterName, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{unlocked ? f.name : 'Caged Friend'}</Text>
                            <Text style={[unlocked ? st.fighterTag : st.fighterBlurb, { fontSize: scaleText(12, textScale) }]} numberOfLines={unlocked ? 1 : 2}>
                              {unlocked ? fighterArchetypeTag(f.blurb) : `${unlockHint({ kind: 'fighter', id: f.name }, save) ?? 'Find a Golden Key on the map to free this friend.'}`}
                            </Text>
                          </TouchableOpacity>
                          {!unlocked && <View style={st.stickerPillRim}><View style={st.cagedTag}><Text style={[st.cagedTagText, { fontSize: scaleText(11, textScale) }]}>CAGED</Text></View></View>}
                          {unlocked && !selected && <StitchedButton testID={`camp-use-fighter-${f.name}`} size="sm" variant="cream" label="Use" onPress={() => { sfx('confirm'); fireFighterReaction(f.name, 'joy'); onChange({ ...save, selectedFighter: f.name }); }} />}
                          {selected && <View style={st.stickerPillRim}><View style={st.usingTag}><Text style={[st.usingText, { fontSize: scaleText(11, textScale) }]}>USING</Text></View></View>}
                        </View>
                        {unlocked && (
                          <>
                            <View style={st.dossierDivider} />
                            <Text testID={`camp-fighter-summary-${f.name}`} style={[st.fighterSummary, { fontSize: scaleText(13, textScale), lineHeight: Math.round(scaleText(13, textScale) * 1.4) }]}>{f.summary}</Text>
                            <AnimatedDisclosure visible={Boolean(expandedFighterDetails[f.name])} travelY={6}>
                              <FighterPassivesList fighter={f.name} itemTestIdPrefix="camp-passive" frameless />
                            </AnimatedDisclosure>
                            <View style={st.fighterActionRow}>
                              <TactilePressable testID={`camp-fighter-details-${f.name}`} onPress={() => { sfx('click'); setExpandedFighterDetails(prev => ({ ...prev, [f.name]: !prev[f.name] })); }} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityState={{ expanded: Boolean(expandedFighterDetails[f.name]) }} accessibilityLabel={`${expandedFighterDetails[f.name] ? 'Hide' : 'Show'} details for ${f.name}`} style={st.fighterDetailsBtn}>
                                <Text style={[st.fighterDetailsBtnText, { fontSize: scaleText(12, textScale) }]}>{expandedFighterDetails[f.name] ? 'Hide details' : 'Details'}</Text>
                                <RotatingCaret open={Boolean(expandedFighterDetails[f.name])} color={PAPER.teal} size={scaleText(12, textScale)} />
                              </TactilePressable>
                              {onPracticeFighterTutorial && (
                                <StitchedButton testID={`camp-fighter-tutorial-${f.name}`} variant="cream" size="md" onPress={() => { sfx('confirm'); onPracticeFighterTutorial(f.name); }} accessibilityLabel={`Play ${f.name} mechanics tutorial`} style={{ flex: 1 }}>
                                  <CraftIcon name="target" size={17} /><Text numberOfLines={1} style={[st.styleBtnText, { fontSize: scaleText(14.5, textScale) }]}>Tutorial</Text>
                                </StitchedButton>
                              )}
                              <StitchedButton testID={`camp-style-${f.name}`} variant="cream" size="md" onPress={() => { sfx('click'); openStyleStore(f.name, { unlockedFighters: save.unlockedFighters }); }} accessibilityLabel={`Open Style Store for ${f.name}`} style={{ flex: 1 }}>
                                <CraftIcon name="jester" size={18} /><Text numberOfLines={1} style={[st.styleBtnText, { fontSize: scaleText(14.5, textScale) }]}>Style</Text>
                              </StitchedButton>
                            </View>
                          </>
                        )}
                      </View>
                    </PaperSurface>
                  </>
                );
                return fIdx < 4 ? <PopIn key={f.name} delay={staggerDelay(fIdx, 4, STAGGER.card)} style={st.dossierHost}>{dossierBody}</PopIn> : <View key={f.name} style={st.dossierHost}>{dossierBody}</View>;
              })}
            </>
          )}

          {tab === 'workshop' && (
            !save.workshopUnlocked ? (
              <PaperSurface testID="camp-workshop-locked" tone="cream" stitched elevation="sm" radius={14} borderWidth={1.75} borderColor={PAPER.kraftRim} style={st.cardLedge} contentStyle={st.lockedWorkshop}>
                <View style={st.upgradeIconBox}><Icon name="lorc/padlock" size={26} color={INK} noShadow /></View>
                <Text style={st.fighterName}>Workshop Locked</Text>
                <Text style={[st.fighterBlurb, { textAlign: 'center' }]}>{unlockHint({ kind: 'feature', id: 'workshop' }, save)} to unlock upgrades and weapon tuning.</Text>
              </PaperSurface>
            ) : (
              <>
                {totalRefundable === 0 && <Text style={st.workshopRefundCaption}>100% coin refunds anytime</Text>}
                <View style={st.sectionHeadRow}><PaperRibbon tone="gold" size="xs" notches="right" stitched label="UPGRADES" /><Text style={st.sectionMeta}>{slots}/6 slots</Text></View>
                {orderedUpgrades.length === 0 ? <Text style={st.blurb}>Play further in the campaign to unlock upgrades.</Text> : orderedUpgrades.map((u, idx) => (
                  <CampUpgradeCard
                    key={u.id} upgrade={u} tier={upgradeTier(save, u.id)} cost={upgradeCost(save, u.id)} spent={upgradeSpentCoins(save, u.id)}
                    canBuy={canBuyUpgrade(save, u.id)} isSpotlightFirstBuy={u.id === firstBuyableUpgradeId}
                    isSpotlightToughHide={u.id === 'tough_hide' && upgradeTier(save, u.id) === 0 && !(u.id === firstBuyableUpgradeId && !hasWorkshopSpend)}
                    delayMs={staggerDelay(idx, Math.max(1, totalWorkshopCards), STAGGER.card)} reducedMotion={reducedMotion}
                    scrollRef={campScrollRef} onBuy={handleBuyUpgrade} onRefund={handleRefundUpgrade}
                  />
                ))}
                <View style={st.sectionHeadRow}><PaperRibbon tone="cream" size="xs" notches="right" stitched label="WEAPON TUNING" />{save.armory.length > 0 && <Text style={st.sectionMeta}>{save.armory.length} weapons</Text>}</View>
                {save.armory.length === 0 ? <Text style={st.blurb}>Unlock weapons in your Armory to tune them here.</Text> : armoryWeapons(save).map((base, idx) => {
                  const build = weaponBuild(save, base.id);
                  const w = getArmoryWeapon(base.id, { [base.id]: build }) ?? base;
                  const level = weaponLevel(save, base.id);
                  const inWorld = weaponLevelsInWorld(base.id);
                  const spent = tuningSpent(save, base.id);
                  return (
                    <PopIn key={base.id} delay={staggerDelay(orderedUpgrades.length + idx, Math.max(1, totalWorkshopCards), STAGGER.card)}>
                      <PaperSurface tone="cream" stitched stitchInset={4} elevation="sm" radius={13} borderWidth={1.75} borderColor={PAPER.kraftRim} style={st.cardLedge} contentStyle={st.tuningCardContent}>
                        <SpotlightTarget id="workshop:weapon-tuning" enabled={idx === 0} scrollRef={campScrollRef}>
                          <View testID={`camp-weapon-upgrade-${base.id}`} style={[ROW, { gap: 10 }]}>
                            <View style={st.upgradeIconBox}><WeaponAvatar weapon={w} size={30} interactive /></View>
                            <View style={[FLEX_MIN, { gap: 3 }]}>
                              <Text style={st.fighterName} numberOfLines={1}>{w.name} · Lv {level}</Text>
                              <View style={{ flexDirection: 'row', gap: 3 }} accessibilityLabel={`Level ${level} of ${MAX_WEAPON_LEVEL}`}>
                                {Array.from({ length: MAX_WEAPON_LEVEL }).map((_, i) => <AnimatedPip key={i} filled={i < level} style={[st.tierPip, i >= inWorld && st.tierPipAbsent]} reduced={reducedMotion} />)}
                              </View>
                            </View>
                            {spent > 0 && (
                              <TouchableOpacity testID={`camp-refund-weapon-${base.id}`} onPress={() => { sfx('coin'); void selectionHaptic?.(); onChange(refundTuning(save, base.id)); }} style={st.refundChip} activeOpacity={0.85}>
                                <Icon name="lorc/recycle" size={12} color={INK} /><CoinIcon size={12} /><Text style={st.refundChipText}>+{formatCoins(spent)}</Text>
                              </TouchableOpacity>
                            )}
                          </View>
                          {weaponStatLines(base, build).map(line => {
                            const cost = tuningCost(save, base.id, line.key);
                            const maxTier = (line as { maxTier?: number }).maxTier ?? MAX_TUNING_TIER;
                            const wholeGain = line.whole ? Math.round(line.value - line.levelled) : 0;
                            const nextTier = line.tier + 1;
                            const nextWholeVal = line.whole ? Math.round(line.levelled) + wholeStatTuningBonus(nextTier) : null;
                            const nextWholeDelta = nextWholeVal !== null ? nextWholeVal - line.value : 0;
                            const nextBtnPrefix = line.whole
                              ? nextWholeDelta > 0
                                ? `+${nextWholeDelta} (→ ${formatStat(line.unit, nextWholeVal!)}) ·`
                                : `Step ${nextTier} ·`
                              : `×${TUNING_MULTIPLIERS[nextTier]} ·`;
                            const nextBtnA11y = line.whole
                              ? nextWholeDelta > 0
                                ? `+${nextWholeDelta} to ${formatStat(line.unit, nextWholeVal!)} for ${formatCoins(cost ?? 0)} coins`
                                : `Step ${nextTier} of ${maxTier} for ${formatCoins(cost ?? 0)} coins`
                              : `×${TUNING_MULTIPLIERS[nextTier]} for ${formatCoins(cost ?? 0)} coins`;
                            return (
                              <View key={line.key} style={st.tuneRow} testID={`camp-tune-row-${base.id}-${line.key}`}>
                                <View style={FLEX_MIN}>
                                  <Text style={[st.tuneLabel, { fontSize: scaleText(11.5, textScale) }]}>{line.label}</Text>
                                  <Text style={[st.tuneValue, { fontSize: scaleText(14, textScale) }]}>
                                    {formatStat(line.unit, line.value)}
                                    {line.tier > 0 ? (
                                      <Text style={[st.tuneMath, { fontSize: scaleText(11, textScale) }]}>
                                        {line.whole
                                          ? wholeGain > 0 ? `  (+${wholeGain} tuned)` : `  (Step ${line.tier}/${maxTier})`
                                          : `  (${formatStat(line.unit, line.levelled)} ×${line.multiplier})`}
                                      </Text>
                                    ) : null}
                                  </Text>
                                </View>
                                {line.tunable ? (
                                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                                    <View style={{ flexDirection: 'row', gap: 2 }}>
                                      {Array.from({ length: maxTier }).map((_, i) => <AnimatedPip key={i} filled={i < line.tier} style={st.tunePip} reduced={reducedMotion} />)}
                                    </View>
                                    {cost !== null && line.tier < maxTier ? (
                                      <StitchedButton
                                        size="sm"
                                        variant="gold"
                                        testID={`camp-tune-${base.id}-${line.key}`}
                                        accessibilityLabel={nextBtnA11y}
                                        disabled={!canTune(save, base.id, line.key)}
                                        onPress={() => {
                                          const nextSave = buyTuning(save, base.id, line.key);
                                          sfx('unlock');
                                          if (typeof band?.cue === 'function') band.cue('star', { amount: 2 });
                                          void triggerHaptic?.('medium');
                                          if (nextSave !== save) {
                                            markWorkshopTutorialsSeen();
                                            const afterVal = line.whole && nextWholeVal !== null
                                              ? nextWholeVal
                                              : Math.round(line.levelled * TUNING_MULTIPLIERS[nextTier] * 100) / 100;
                                            showPowerUpBanner(formatTuningPowerUpBanner(w.name, line.label, line.unit, line.value, afterVal));
                                          }
                                          onChange(nextSave);
                                        }}
                                      >
                                        <Text numberOfLines={1} style={[st.buyCoinBtnText, { fontSize: scaleText(12.5, textScale) }]}>{nextBtnPrefix}</Text>
                                        <CoinIcon size={14} />
                                        <Text numberOfLines={1} style={[st.buyCoinBtnText, { fontSize: scaleText(12.5, textScale) }]}>{formatCoins(cost)}</Text>
                                      </StitchedButton>
                                    ) : <View style={st.maxedBadge}><Text style={st.maxed}>MAX</Text></View>}
                                  </View>
                                ) : <Text style={[st.tuneMath, { fontSize: scaleText(11, textScale) }]}>levels only</Text>}
                              </View>
                            );
                          })}
                        </SpotlightTarget>
                      </PaperSurface>
                    </PopIn>
                  );
                })}
              </>
            )
          )}

          {tab === 'armory' && (
            <>
              <SpotlightTarget id="armory:belt" scrollRef={campScrollRef}>
                <View testID="camp-belt-zone" style={st.beltTray}>
                  <NineSlicePlate source={NB3_HUB_ASSETS.workbenchHeader} slice={NB3_HUB_SLICES.workbenchHeader.slice} edgeWidth={NB3_HUB_SLICES.workbenchHeader.edgeWidth} />
                  <Animated.View style={[st.slotRow, slotsShakeStyle]} testID="camp-charm-slots">
                    {beltSlots.map(desc => {
                      const i = desc.index;
                      if (!desc.unlocked) {
                        return (
                          <View key={`locked-${desc.slotNumber}`} style={st.slotWrap}>
                            <TouchableOpacity testID={`camp-slot-locked-${desc.slotNumber}`} onPress={() => { sfx('click'); setLockedSlotTip(prev => (prev?.slotNumber === desc.slotNumber ? null : desc)); }} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={`Locked weapon slot ${desc.slotNumber}: ${desc.tooltip}`} style={[st.slot, st.slotLockedGhost, lockedSlotTip?.slotNumber === desc.slotNumber && st.slotLockedGhostActive]}>
                              <Icon name="lorc/padlock" size={13} color={PAPER.kraftLight} noShadow />
                              <Text style={st.slotLockedLabel}>{desc.badgeLabel}</Text>
                            </TouchableOpacity>
                            <Text style={st.slotNo}>{desc.slotNumber}</Text>
                          </View>
                        );
                      }
                      const id = charms[i];
                      const w = id ? getArmoryWeapon(id, builds) : undefined;
                      const hasSwapLens = Boolean(id && equippedLensForWeapon(save, id));
                      const hasActiveBp = Boolean(id && activeBlueprint && activeBlueprint.weaponId === id);
                      const isSwapEligible = Boolean(
                        id && selectedLensId && isWeaponEligibleForLens(save, id, selectedLensId)
                      );
                      const isSwapIneligible = Boolean(
                        id && selectedLensId && !isSwapEligible
                      );
                      const isFirstSwapSpotlightSlot = i === firstSwapEligibleSlotIdx;
                      const isSel = selectedSlot === i;
                      const ds = beltDrag.dragState;
                      const slotBtn = (
                        <TouchableOpacity
                          testID={`camp-slot-${i}`}
                          disabled={!w}
                          onPress={() => {
                            if (id && selectedLensId) {
                              if (isSwapEligible) {
                                sfx('confirm');
                                if (typeof band?.cue === 'function') band.cue('charged');
                                handleEquipSwapLens(selectedLensId, id);
                                setArmoryFocus(id);
                                setSelectedLensId(null);
                                setIneligibleLensWeaponId(null);
                                if (isFirstSwapSpotlightSlot) {
                                  spotlight?.notifyTargetActivated('belt-slot:first-swap-eligible');
                                }
                                return;
                              }
                              sfx('back');
                              setLockedSlotTip(null);
                              setIneligibleLensWeaponId(id);
                              return;
                            }
                            setLockedSlotTip(null);
                            if (!id) { setSelectedSlot(null); return; }
                            sfx('click');
                            setSelectedSlot(i);
                            setArmoryFocus(id);
                          }}
                          activeOpacity={0.85}
                          accessibilityLabel={
                            w
                              ? isSwapEligible
                                ? `Slot ${i + 1}: ${w.name}. Tap to socket selected Swap Lens`
                                : isSwapIneligible
                                  ? `Slot ${i + 1}: ${w.name}, doesn't fit selected Swap Lens. Tap to see why`
                                  : `Slot ${i + 1}: ${w.name}. Tap${canDragReorder ? ' or drag sideways' : ''} to reorder`
                              : `Empty slot ${i + 1}`
                          }
                          style={[
                            st.slot,
                            w && st.slotFilled,
                            isSel && st.slotSelected,
                            isSwapEligible && st.slotSwapEligible,
                            isSwapIneligible && st.slotSwapIneligible,
                          ]}
                        >
                          {w ? <WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={26} /> : <Text style={st.slotEmpty}>+</Text>}
                          {Boolean(id && equippedEvolutionOf(save, id)) && <View style={st.slotEvoDot}><Icon name="lorc/crystal-shine" size={9} color="#7C3AED" noShadow /></View>}
                          {hasActiveBp ? (
                            <View style={[st.slotSwapPip, st.slotBlueprintPip]} testID={`camp-slot-bp-pip-${i}`}>
                              <Icon name="lorc/trophy" size={9} color="#D97706" noShadow />
                            </View>
                          ) : hasSwapLens ? (
                            <View style={st.slotSwapPip} testID={`camp-slot-swap-pip-${i}`}>
                              <Icon name="delapouite/card-exchange" size={9} color="#0F766E" noShadow />
                            </View>
                          ) : null}
                        </TouchableOpacity>
                      );
                      return (
                        <View key={i} onLayout={e => beltDrag.registerSlotLayout(i, e.nativeEvent.layout)} style={[st.slotWrap, ds && ds.fromIndex !== ds.targetIndex && ds.targetIndex === i && st.slotWrapTarget, ds?.fromIndex === i && st.slotWrapDragging]}>
                          <DraggableBeltSlot index={i} hasWeapon={Boolean(w)} enabled={canDragReorder && !selectedLensId} unlockedCount={charms.length} dragController={beltDrag} skipLayoutMeasurement dropRingTestID={`camp-slot-drop-ring-${i}`}>
                            <AnimatedBeltSlot weaponId={id ?? null} reduced={reducedMotion}>
                              {isFirstSwapSpotlightSlot ? (
                                <SpotlightTarget id="belt-slot:first-swap-eligible" scrollRef={campScrollRef}>
                                  {slotBtn}
                                </SpotlightTarget>
                              ) : (
                                slotBtn
                              )}
                            </AnimatedBeltSlot>
                          </DraggableBeltSlot>
                          <Text style={st.slotNo}>{i + 1}</Text>
                          {w && isSel && (
                            <View style={st.nudgeRow}>
                              {([{ d: 'left', g: '◀', to: i - 1, dis: i === 0 }, { d: 'right', g: '▶', to: i + 1, dis: i >= charms.length - 1 }] as const).map(n => (
                                <TactilePressable key={n.d} testID={`camp-slot-${n.d}-${i}`} disabled={n.dis} onPress={() => handleNudgeSlot(i, n.to)} translateY={BTN_PRESS.smallTranslateY} style={[st.nudgeBtn, n.dis && st.nudgeBtnDisabled]} accessibilityLabel={`Move ${w.name} ${n.d}`}>
                                  <Text style={st.nudgeText}>{n.g}</Text>
                                </TactilePressable>
                              ))}
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </Animated.View>

                  <View style={st.beltMetaRow}>
                    <Text style={st.slotCount}>{charms.length}/{slots}</Text>
                    {beltSynergyLinks.length > 0 && <SpotlightTarget id="armory:synergy" scrollRef={campScrollRef}><View testID="camp-belt-synergy"><SynergySummaryChips links={beltSynergyLinks} inline /></View></SpotlightTarget>}
                  </View>
                  <WeaponBeltBanners testIdPrefix="camp" lockedSlotTip={lockedSlotTip} workshopUnlocked={Boolean(save.workshopUnlocked)} onOpenWorkshop={() => open('workshop')} understudyIdx={understudyIdx} understudyTargetName={understudyTarget?.name} previewUnderstudyText={previewUnderstudyText} />
                  <AnimatedDisclosure visible={slotsFullNote === 'charms'} travelY={5}>
                    <Animated.View style={slotsShakeStyle}>
                      <Text testID="camp-charms-full" style={[st.fullNote, { fontSize: scaleText(12, textScale) }]}>
                        {slots === 3 ? 'Belt full (3/3). Tap an equipped weapon to swap, or defeat the World 1 Boss for a 4th slot.'
                          : slots === 4 ? 'Belt full (4/4). Tap an equipped weapon to swap, or defeat the World 2 Boss for a 5th slot.'
                          : slots === 5 && (save.upgrades.charm_belt ?? 0) === 0 ? 'Belt full (5/5). Tap an equipped weapon to swap, or buy the optional 6th slot in the Workshop.'
                          : `All ${slots} weapon slots are full. Tap an equipped weapon to take it off.`}
                      </Text>
                    </Animated.View>
                  </AnimatedDisclosure>
                </View>
              </SpotlightTarget>

              {hasSwapsFeature && (
                <SwapLensTray
                  save={save}
                  beltWeaponIds={charms}
                  selectedLensId={selectedLensId}
                  onSelectLens={handleSelectLens}
                  onEquipLens={handleEquipSwapLens}
                  onUnequipLens={handleUnequipSwapLens}
                  onFocusWeapon={weaponId => setArmoryFocus(weaponId)}
                  ineligibleWeaponId={ineligibleLensWeaponId}
                  onDismissIneligibleNote={() => setIneligibleLensWeaponId(null)}
                  context="armory"
                  scrollRef={campScrollRef}
                />
              )}

              {(save.armory.length > slots || save.armory.length >= 6 || hasBlueprints) && (
                <View style={st.toolbarSection}>
                  <View style={st.armoryToolbar}>
                    {save.armory.length > slots && (
                      <View style={FLEX_MIN}>
                        <StitchedButton testID="camp-auto-equip" variant="gold" size="sm" fullWidth icon="delapouite/sparkles" label="Auto-Equip" onPress={handleAutoEquip} accessibilityLabel={returnLevel ? `Auto-Equip for ${returnLevel.name}` : 'Auto-Equip best weapon belt'} />
                      </View>
                    )}
                    {save.armory.length > slots && (
                      <TactilePressable testID="camp-armory-presets-toggle" onPress={() => { sfx('click'); setArmoryTray(c => (c === 'presets' ? null : 'presets')); }} translateY={BTN_PRESS.smallTranslateY} style={[st.toolbarBtn, armoryTray === 'presets' && st.toolbarBtnOn]} accessibilityRole="button" accessibilityState={{ expanded: armoryTray === 'presets' }}>
                        <Text style={[st.toolbarBtnText, armoryTray === 'presets' && st.toolbarBtnTextOn]} numberOfLines={1}>Presets{savedPresetsCount > 0 ? ` (${savedPresetsCount})` : ''}</Text>
                        <RotatingCaret open={armoryTray === 'presets'} color={armoryTray === 'presets' ? INK : PAPER.cream} size={11} />
                      </TactilePressable>
                    )}
                    {(save.armory.length >= 6 || hasBlueprints) && (
                      <TactilePressable testID="camp-armory-filter-toggle" onPress={() => { sfx('click'); setArmoryTray(c => (c === 'filter' ? null : 'filter')); }} translateY={BTN_PRESS.smallTranslateY} style={[st.toolbarBtn, (armoryTray === 'filter' || activeFilterCount > 0) && st.toolbarBtnOn]} accessibilityRole="button" accessibilityState={{ expanded: armoryTray === 'filter' }}>
                        <Text style={[st.toolbarBtnText, (armoryTray === 'filter' || activeFilterCount > 0) && st.toolbarBtnTextOn]} numberOfLines={1}>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</Text>
                        <RotatingCaret open={armoryTray === 'filter'} color={armoryTray === 'filter' || activeFilterCount > 0 ? INK : PAPER.cream} size={11} />
                      </TactilePressable>
                    )}
                    {save.armory.length >= 6 && (
                      <TactilePressable testID="camp-armory-search-toggle" onPress={() => { sfx('click'); if (armoryTray === 'search') { if (searchQuery.length > 0) { setSearchQuery(''); refreshSortOrder(); } setArmoryTray(null); } else setArmoryTray('search'); }} hitSlop={HIT_SLOP_6} translateY={BTN_PRESS.smallTranslateY} style={[st.toolbarSearchBtn, (armoryTray === 'search' || searchQuery.length > 0) && st.toolbarBtnOn]} accessibilityRole="button" accessibilityLabel="Search Armory weapons" accessibilityState={{ expanded: armoryTray === 'search' }}>
                        <Icon name="lorc/magnifying-glass" size={14} color={armoryTray === 'search' || searchQuery.length > 0 ? INK : TONE.onDusk} noShadow />
                      </TactilePressable>
                    )}
                  </View>

                  <AnimatedDisclosure visible={Boolean(autoUndo)} travelY={5}>
                    {autoUndo && (
                      <View style={st.undoStrip}>
                        <Text style={st.toolNote} numberOfLines={1}>{autoUndo.summary}</Text>
                        <TactilePressable testID="camp-auto-equip-undo" onPress={() => { sfx('back'); const restored = autoUndo.prevCharms.filter(id => save.armory.includes(id)).slice(0, slots); refreshSortOrder(restored); onChange({ ...save, charms: restored, equippedEvolutions: { ...autoUndo.prevEquippedEvolutions } }); setAutoUndo(null); }} translateY={BTN_PRESS.smallTranslateY} style={st.undoBtn}>
                          <Text style={st.undoText}>Undo</Text>
                        </TactilePressable>
                      </View>
                    )}
                  </AnimatedDisclosure>

                  <AnimatedDisclosure visible={armoryTray === 'presets' && save.armory.length > slots} travelY={6}>
                    <View style={st.trayCard}>
                      <View style={st.presetRow} testID="camp-presets">
                        {([0, 1, 2] as const).map(idx => {
                          const p = presets[idx];
                          const defaultName = DEFAULT_PRESET_NAMES[idx];
                          return (
                            <View key={idx} style={st.presetSlot}>
                              <TactilePressable testID={`camp-preset-load-${idx}`} onPress={() => handleLoadPreset(idx)} translateY={BTN_PRESS.smallTranslateY} style={[st.presetLoadBtn, p && st.presetLoadBtnSaved]} accessibilityRole="button" accessibilityLabel={p ? `Load ${p.name} preset (${p.charms.length} weapons)` : `Save current build to ${defaultName}`}>
                                <Text style={[st.presetName, p && { color: INK }, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{p?.name ?? defaultName}</Text>
                                <Text style={[st.presetMeta, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{p ? `${p.charms.length} weapons` : 'Empty'}</Text>
                              </TactilePressable>
                              <TactilePressable testID={`camp-preset-save-${idx}`} onPress={() => handleSavePreset(idx)} translateY={BTN_PRESS.smallTranslateY} style={st.presetSaveBtn} accessibilityLabel={`Save current build to ${defaultName}`}>
                                <Text style={st.presetSaveText}>Save</Text>
                              </TactilePressable>
                            </View>
                          );
                        })}
                      </View>
                      {presetNotice && <Text style={st.toolNote}>{presetNotice}</Text>}
                    </View>
                  </AnimatedDisclosure>

                  <AnimatedDisclosure visible={armoryTray === 'search' && save.armory.length >= 6} travelY={6}>
                    <View style={st.searchTray}>
                      <Icon name="lorc/magnifying-glass" size={14} color={TONE.spent} noShadow />
                      <TextInput testID="camp-armory-search" value={searchQuery} onChangeText={text => { setSearchQuery(text); refreshSortOrder(); }} placeholder="Search weapons by name or effect..." placeholderTextColor={PAPER.inkSoft} style={st.searchInput} accessibilityLabel="Search Armory weapons" autoFocus />
                      {searchQuery.length > 0 && <TactilePressable onPress={() => { setSearchQuery(''); refreshSortOrder(); }} translateY={BTN_PRESS.smallTranslateY} accessibilityLabel="Clear search"><Text style={st.clearText}>✕</Text></TactilePressable>}
                    </View>
                  </AnimatedDisclosure>

                  <AnimatedDisclosure visible={armoryTray === 'filter' && (save.armory.length >= 6 || hasBlueprints)} travelY={6}>
                    <PaperSurface testID="camp-armory-filters" tone="cream" stitched stitchInset={3} elevation="sm" radius={11} borderWidth={1.5} borderColor={PAPER.kraftRim} contentStyle={st.filterPanel}>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip}>
                        {QUICK_FILTERS.filter(f => (f.id !== 'hasEvo' || hasAnyUnlockedEvo) && (f.id !== 'blueprints' || hasBlueprints)).map(f => (
                          <TactileSpringPressable key={f.id} testID={`camp-filter-${f.id}`} pressScale={BTN_PRESS.scale} accessibilityRole="button" accessibilityState={{ selected: quickFilter === f.id }} onPress={() => { sfx('click'); setQuickFilter(f.id); refreshSortOrder(); }} style={[st.filterChip, quickFilter === f.id && st.filterChipOn]}>
                            {f.icon && <Icon name={f.icon} size={11} color={INK} noShadow />}
                            <Text style={[st.filterChipText, quickFilter === f.id && st.filterChipTextOn]}>{f.label}</Text>
                          </TactileSpringPressable>
                        ))}
                        <View style={st.chipDivider} />
                        {SORT_MODES.map(m => (
                          <TactileSpringPressable key={m.id} testID={`camp-sort-${m.id}`} pressScale={BTN_PRESS.scale} accessibilityRole="button" accessibilityState={{ selected: sortMode === m.id }} onPress={() => { sfx('click'); setSortMode(m.id); refreshSortOrder(); }} style={[st.sortChip, sortMode === m.id && st.sortChipOn]}>
                            <Text style={[st.sortChipText, sortMode === m.id && st.sortChipTextOn]}>{m.label}</Text>
                          </TactileSpringPressable>
                        ))}
                        {sortOrderStale && (
                          <TactileSpringPressable testID="camp-resort" pressScale={BTN_PRESS.scale} accessibilityRole="button" onPress={() => { sfx('click'); refreshSortOrder(); }} style={st.resortChip}>
                            <Icon name="lorc/cycle" size={11} color={COLORS.canvasWhite} noShadow /><Text style={st.resortChipText}>Re-sort</Text>
                          </TactileSpringPressable>
                        )}
                      </ScrollView>
                      <SynergyFilterBar
                        testIdPrefix="camp"
                        selectedSynergies={selectedSynergies}
                        expandedTraitGroups={expandedTraitGroups}
                        synergyMatchMode={synergyMatchMode}
                        resultCount={filteredArmory.length}
                        onToggleGroup={gId => { setSelectedSynergies(prev => toggleSynergyFilterGroup(prev, gId)); refreshSortOrder(); }}
                        onSelectGroupAll={gId => { setSelectedSynergies(prev => selectSynergyGroupAll(prev, gId)); refreshSortOrder(); }}
                        onToggleSubAttr={attr => { setSelectedSynergies(prev => toggleSynergySubAttr(prev, attr)); refreshSortOrder(); }}
                        onChangeMatchMode={setSynergyMatchMode}
                        onClear={() => { setSelectedSynergies([]); refreshSortOrder(); }}
                        showEvolutionTriggers={showEvolutionTriggers}
                        availableTriggerEvos={unlockedOwnedEvos}
                        selectedTriggers={activeEvoTriggers}
                        triggerMatchMode={evoTriggerMatchMode}
                        activeTab={filterTab}
                        onChangeActiveTab={setFilterTab}
                        onToggleTriggerGroup={gId => { setSelectedEvoTriggers(prev => toggleEvolutionTriggerGroup(prev, gId)); refreshSortOrder(); }}
                        onSelectTriggerGroupAll={gId => { setSelectedEvoTriggers(prev => selectEvolutionTriggerGroupAll(prev, gId)); refreshSortOrder(); }}
                        onToggleTriggerSub={tId => { setSelectedEvoTriggers(prev => toggleEvolutionTriggerSub(prev, tId)); refreshSortOrder(); }}
                        onChangeTriggerMatchMode={setEvoTriggerMatchMode}
                        onClearTriggers={() => { setSelectedEvoTriggers([]); refreshSortOrder(); }}
                        onClearAll={() => { setSelectedSynergies([]); setSelectedEvoTriggers([]); refreshSortOrder(); }}
                        spotlightTargetId={showEvolutionTriggers ? 'loadout:weapon-filters' : undefined}
                        spotlightScrollRef={campScrollRef}
                      />
                    </PaperSurface>
                  </AnimatedDisclosure>
                </View>
              )}

              {save.armory.length === 0 && <Text style={st.blurb}>Nothing here yet. Clear battles to unlock new weapons.</Text>}
              {save.armory.length > 0 && filteredArmory.length === 0 && (
                <View style={st.emptyFilterWrap} testID="camp-armory-empty-filter">
                  <Text style={st.blurb}>
                    {selectedSynergies.length > 0 && activeEvoTriggers.length > 0
                      ? 'No owned weapons match these Effects and Evolution Triggers yet. Try clearing a filter.'
                      : selectedSynergies.length >= 2 && synergyMatchMode === 'all'
                        ? 'No owned weapons match all selected Effects yet. Try Match: Any or Clear.'
                        : activeEvoTriggers.length > 0
                          ? 'No owned weapons have an unlocked evolution matching those triggers yet.'
                          : 'No weapons match this filter. Try clearing filters or switching back to All.'}
                  </Text>
                  {(selectedSynergies.length > 0 || activeEvoTriggers.length > 0 || quickFilter !== 'all' || searchQuery.length > 0) && (
                    <StitchedButton testID="camp-armory-reset-filters" variant="gold" size="sm" label="Reset Filters" onPress={() => { sfx('click'); setSelectedSynergies([]); setSelectedEvoTriggers([]); setQuickFilter('all'); setSearchQuery(''); refreshSortOrder(); }} />
                  )}
                </View>
              )}

              {sortMode === 'shelves' ? (() => {
                let globalIdx = 0;
                const totalTiles = Math.max(1, filteredArmory.length);
                return WEAPON_ROLES.slice(0, Math.max(2, armoryMountStep)).map(role => {
                  const shelf = filteredArmory.filter(w => weaponRole(w.id) === role.id);
                  if (shelf.length === 0) return null;
                  const shelfStart = globalIdx;
                  globalIdx += shelf.length;
                  return (
                    <View key={role.id} testID={`camp-armory-shelf-${role.id}`} style={st.shelf}>
                      <PaperRibbon tone="cream" size="xs" notches="right" stitched label={role.label} />
                      <View style={st.armory}>{shelf.map((w, idx) => renderArmoryTile(w, shelfStart + idx, totalTiles))}</View>
                    </View>
                  );
                });
              })() : (
                <View style={st.armory} testID="camp-armory-sorted-grid">
                  {filteredArmory.slice(0, isJestEnv ? filteredArmory.length : Math.max(18, armoryMountStep * 18)).map((w, idx) => renderArmoryTile(w, idx, filteredArmory.length))}
                </View>
              )}
            </>
          )}
        </ScrollView>
        )}

        {dockModal.rendered && effectiveDockFocus && (() => {
          const w = getArmoryWeapon(effectiveDockFocus, builds);
          if (!w) return null;
          const focusSlotIdx = charms.indexOf(effectiveDockFocus);
          const focusEquipped = focusSlotIdx >= 0;
          const focusSwaps = activeSwapsForWeapon(effectiveDockFocus);
          const focusLens = equippedLensForWeapon(save, effectiveDockFocus);
          const focusBlueprint = blueprintByWeaponId.get(effectiveDockFocus) ?? null;
          const focusBlueprintActive = Boolean(focusBlueprint && save.activeBlueprintId === focusBlueprint.id);
          const otherActiveBpName =
            activeBlueprint && activeBlueprint.weaponId !== effectiveDockFocus
              ? (armoryBaseWeapon(activeBlueprint.weaponId)?.name ?? activeBlueprint.weaponId)
              : null;
          return (
            <>
              <Animated.View pointerEvents="none" style={[st.dockBackdrop, dockModal.backdropStyle]} />
              <Pressable
                testID="camp-armory-backdrop"
                onPress={() => { sfx('back'); setArmoryFocus(null); }}
                pointerEvents={dockModal.closing ? 'none' : 'auto'}
                accessibilityRole="button"
                accessibilityLabel="Dismiss weapon details"
                style={st.dockBackdropHit}
              />
              <Animated.View style={[st.dock, { paddingBottom: Math.max(insets.bottom, 8) }, dockModal.panelStyle]} pointerEvents={dockModal.closing ? 'none' : 'auto'} testID="camp-armory-guide">
                <PaperTextureLayer tone="cream" opacity={0.5} borderRadius={18} />
                <View style={st.dockTopChrome}>
                  <View style={st.dockHandle} />
                  <TactilePressable testID="camp-armory-close" onPress={() => setArmoryFocus(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} translateY={BTN_PRESS.smallTranslateY} style={st.dockClose} accessibilityRole="button" accessibilityLabel="Hide weapon details">
                    <Text style={st.dockCloseText}>✕</Text>
                  </TactilePressable>
                </View>
                <Animated.View style={[dockModal.contentStyle, dockSwapStyle]}>
                  <ScrollView ref={dockScrollRef} style={st.dockScroll} contentContainerStyle={st.dockBody}>
                    <FocusedWeaponBar testIdPrefix="camp" weapon={w} charms={charms} slots={slots} builds={builds} focusedSlotIdx={focusSlotIdx} focusedIsEquipped={focusEquipped} onToggleEquip={toggleEquipRef} onSwapIntoSlot={handleSwapIntoSlot} showFullBadgeBtn flat />
                    <SpotlightTarget id="armory:evolutions" enabled={hasAnyUnlockedEvo && unlockedEvolutionsForWeapon(save, effectiveDockFocus).length > 0} scrollRef={dockScrollRef}>
                      <WeaponExplainer
                        key={effectiveDockFocus} weapon={w} build={builds[effectiveDockFocus]}
                        evolutionMode={hasAnyUnlockedEvo ? 'select' : 'none'} showEvolutionsWhenClosed={hasAnyUnlockedEvo}
                        equippedEvolutionId={equippedEvolutionOf(save, effectiveDockFocus)} unlockedEvolutionIds={unlockedEvolutionsForWeapon(save, effectiveDockFocus)}
                        beltSynergyIds={beltSynergyAttrSetWithOrder(charms, effectiveDockFocus)}
                        mirroredWeapon={effectiveDockFocus === UNDERSTUDY_ID && focusEquipped ? understudyTarget : undefined}
                        highlightBaseMatch={Boolean(filterMatchByWeapon.get(effectiveDockFocus)?.baseMatches)}
                        highlightedEvolutionIds={filterMatchByWeapon.get(effectiveDockFocus)?.matchingEvoIds}
                        highlightedTriggerEvolutionIds={filterMatchByWeapon.get(effectiveDockFocus)?.matchingTriggerEvoIds}
                        activeFilterAttrs={activeFilterAttrs} onPressSynergyTag={save.armory.length >= 6 ? handlePressSynergyTag : undefined}
                        evolutionLabTier={save.upgrades.evolution_lab ?? 0} evolutionScrollRef={dockScrollRef} saveContext={save}
                        activeSwap={focusSwaps}
                        swapLensConfig={
                          hasSwapsFeature
                            ? {
                                unlockedLensIds: save.unlockedSwapLenses ?? [],
                                equippedLensId: focusLens?.lensId ?? null,
                                usedSlots: usedLensSlots,
                                maxSlots: maxLensSlots,
                                lensOwners,
                                onEquipLens: handleEquipSwapLens,
                                onUnequipLens: handleUnequipSwapLens,
                              }
                            : undefined
                        }
                        summitBlueprintConfig={
                          focusBlueprint
                            ? {
                                blueprint: focusBlueprint,
                                isActive: focusBlueprintActive,
                                otherActiveWeaponName: otherActiveBpName,
                                onToggleBlueprint: handleToggleBlueprint,
                              }
                            : undefined
                        }
                        onSelectEvolution={(weaponId, evoId) => { setAutoUndo(null); onChange(equipWeaponEvolution(save, weaponId, evoId)); }}
                        onJumpToBounty={save.bountiesUnlocked ? bountyId => { setArmoryFocus(null); setHighlightBountyId(bountyId); open('bounties'); } : undefined}
                        defaultOpen={false} hideAutoNote={save.armory.length > 1} flat
                      />
                    </SpotlightTarget>
                  </ScrollView>
                </Animated.View>
              </Animated.View>
            </>
          );
        })()}
        </View>

        {returnLevel && onReturnToLevel && (
          <View testID="camp-return-bar" style={[st.returnBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={st.returnBarInner}>
              <StitchedButton testID="camp-return-fight" variant="gold" size="lg" fullWidth notched accessibilityLabel={`Ready: ${returnLevel.id} ${returnLevel.name}`} onPress={() => onReturnToLevel(returnLevel)}>
                <CraftIcon name="swords" size={21} sticker />
                <Text numberOfLines={1} style={[st.returnBtnText, { fontSize: scaleText(17, textScale) }]}>{`Ready: ${returnLevel.id} ${returnLevel.name}`}</Text>
              </StitchedButton>
            </View>
          </View>
        )}

        <SettingsSheet
          visible={settingsOpen} onClose={() => setSettingsOpen(false)} showReset={false} effectsOn={save.effectsOn}
          onToggleEffects={() => { const next = !save.effectsOn; FightEffectsStorage.set(next); onChange({ ...save, effectsOn: next }); }}
          onMusicChange={enabled => { if (save.musicOn !== enabled) onChange({ ...save, musicOn: enabled }); }}
          onReplayWalkthrough={onReplayWalkthrough} onSaveRestored={onSaveRestored}
        />
      </View>
    </View>
  );
};

const CampAwningLanterns: React.FC<{ active: boolean }> = ({ active }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = active && appActive && !reducedMotion;
  const swayL = useSharedValue(0);
  const swayR = useSharedValue(0);

  useEffect(() => {
    if (!running) { cancelAnimation(swayL); cancelAnimation(swayR); swayL.value = 0; swayR.value = 0; return; }
    // Natural damped 1.0s pendulum settle on Camp entry, then rests peacefully at 0 (0 idle RAFs)
    swayL.value = 0.8; swayR.value = -0.8;
    swayL.value = withSequence(
      withTiming(-0.32, { duration: 520, easing: EASE.drift }),
      withTiming(0, { duration: 480, easing: EASE.enterSoft }),
    );
    swayR.value = withSequence(
      withTiming(0.32, { duration: 560, easing: EASE.drift }),
      withTiming(0, { duration: 500, easing: EASE.enterSoft }),
    );
    return () => { cancelAnimation(swayL); cancelAnimation(swayR); };
  }, [running, swayL, swayR]);

  const leftLanternStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -16 }, { rotate: `${swayL.value * 4.4}deg` }, { translateY: 16 }] }));
  const rightLanternStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -16 }, { rotate: `${swayR.value * 4.0}deg` }, { translateY: 16 }] }));
  const leftHaloStyle = useAnimatedStyle(() => ({ opacity: running ? 0.56 + (0.5 + 0.5 * swayL.value) * 0.36 : 0.45, transform: [{ translateX: swayL.value * 1.8 }, { scale: 0.94 + (0.5 + 0.5 * swayL.value) * 0.12 }] }));
  const rightHaloStyle = useAnimatedStyle(() => ({ opacity: running ? 0.56 + (0.5 + 0.5 * swayR.value) * 0.36 : 0.45, transform: [{ translateX: swayR.value * 1.8 }, { scale: 0.94 + (0.5 + 0.5 * swayR.value) * 0.12 }] }));

  if (!HAS_CAMP_SVG) return null;
  const renderLantern = (suffix: 'L' | 'R') => (
    <Svg width={22} height={34} viewBox="0 0 22 34">
      {HAS_CAMP_GRAD && (
        <Defs>
          <RadialGradient id={`campLanternGlow-${suffix}`} cx="50%" cy="54%" r="50%">
            <Stop offset="0" stopColor="#FFFBEB" stopOpacity="0.95" />
            <Stop offset="0.55" stopColor="#FCD34D" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#F59E0B" stopOpacity="0" />
          </RadialGradient>
        </Defs>
      )}
      <Line x1={11} y1={0} x2={11} y2={9} stroke="#4A3522" strokeWidth={1.35} strokeLinecap="round" />
      <Circle cx={11} cy={9.5} r={2} fill="none" stroke="#6E4E2E" strokeWidth={1.1} />
      {HAS_CAMP_GRAD && <Ellipse cx={11} cy={20} rx={9.5} ry={10} fill={`url(#campLanternGlow-${suffix})`} />}
      <Path d="M 6.5 13 L 15.5 13 L 14 10.5 L 8 10.5 Z" fill="#6D4D2E" stroke="#3B2716" strokeWidth={0.9} strokeLinejoin="round" />
      <Rect x={6.5} y={13} width={9} height={12} rx={3.5} fill="#FEF3C7" stroke="#6D4D2E" strokeWidth={1.15} />
      <Path d="M 8 15.5 Q 11 14 14 15.5 M 8 19 Q 11 17.5 14 19 M 8 22.5 Q 11 21 14 22.5" fill="none" stroke="#D99B38" strokeOpacity={0.7} strokeWidth={0.85} />
      <Circle cx={11} cy={19} r={2.3} fill="#FFFBEB" />
      <Rect x={7.5} y={24.8} width={7} height={2.4} rx={1} fill="#6D4D2E" stroke="#3B2716" strokeWidth={0.85} />
      <Line x1={11} y1={27.2} x2={11} y2={31.2} stroke="#B87A2A" strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );
  const renderHalo = (suffix: 'L' | 'R', pos: ViewStyle, anim: typeof leftHaloStyle) => (
    <Animated.View style={[st.eaveHalo, pos, anim]}>
      <Svg width={44} height={44} viewBox="0 0 44 44">
        <Defs>
          <RadialGradient id={`campEaveGlow${suffix}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#FFF7CC" stopOpacity="0.48" />
            <Stop offset="0.55" stopColor="#F5B83D" stopOpacity="0.18" />
            <Stop offset="1" stopColor="#F5B83D" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={22} cy={22} r={22} fill={`url(#campEaveGlow${suffix})`} />
      </Svg>
    </Animated.View>
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="camp-awning-lanterns">
      {HAS_CAMP_GRAD && (<>{renderHalo('L', st.eaveHaloLeft, leftHaloStyle)}{renderHalo('R', st.eaveHaloRight, rightHaloStyle)}</>)}
      <Animated.View style={[st.hangingLantern, st.hangingLanternLeft, leftLanternStyle]}>{renderLantern('L')}</Animated.View>
      <Animated.View style={[st.hangingLantern, st.hangingLanternRight, rightLanternStyle]}>{renderLantern('R')}</Animated.View>
    </View>
  );
};

const CampUpgradeCard: React.FC<{
  upgrade: UpgradeDef; tier: number; cost: number | null; spent: number; canBuy: boolean;
  isSpotlightFirstBuy: boolean; isSpotlightToughHide: boolean; delayMs: number; reducedMotion: boolean; scrollRef: React.RefObject<ScrollView | null>;
  onBuy: (upgradeId: UpgradeDef['id'], isFirst: boolean) => void; onRefund: (upgradeId: UpgradeDef['id']) => void;
}> = memo(function CampUpgradeCard({ upgrade: u, tier, cost, spent, canBuy, isSpotlightFirstBuy, isSpotlightToughHide, delayMs, reducedMotion, scrollRef, onBuy, onRefund }) {
  const textScale = useTextScale();
  const cardBody = (
    <PaperSurface tone="cream" stitched stitchInset={4} elevation="sm" radius={13} borderWidth={1.75} borderColor={PAPER.kraftRim} style={st.cardLedge} contentStyle={st.upgrade}>
      <View testID={`camp-upgrade-${u.id}`} style={[ROW, { gap: 10, flex: 1 }]}>
        <View style={st.upgradeIconBox}><Icon name={u.icon} size={32} color={INK} noShadow /></View>
        <View style={[FLEX_MIN, { gap: 2 }]}>
          <Text style={[st.fighterName, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{u.id === 'charm_belt' ? 'Weapon Belt' : u.name}</Text>
          <Text style={[st.fighterBlurb, { fontSize: scaleText(12, textScale) }]}>{tier > 0 ? `Now: ${u.description(tier)}` : u.description(1)}</Text>
          {tier > 0 && cost !== null && <Text style={[st.nextTier, { fontSize: scaleText(11, textScale) }]}>Next: {u.description(tier + 1)}</Text>}
          <View style={{ flexDirection: 'row', gap: 3, marginTop: 2 }}>
            {u.costs.map((_, i) => <AnimatedPip key={i} filled={i < tier} style={st.tierPip} reduced={reducedMotion} />)}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 5 }}>
          {cost !== null ? (
            <SpotlightTarget id="workshop:first-buyable" enabled={isSpotlightFirstBuy} scrollRef={scrollRef}>
              <StitchedButton size="sm" variant="gold" testID={`camp-buy-upgrade-${u.id}`} accessibilityLabel={`${formatCoins(cost)} coins`} disabled={!canBuy} onPress={() => onBuy(u.id, isSpotlightFirstBuy)}>
                <CoinIcon size={15} /><Text numberOfLines={1} style={[st.buyCoinBtnText, { fontSize: scaleText(12.5, textScale) }]}>{formatCoins(cost)}</Text>
              </StitchedButton>
            </SpotlightTarget>
          ) : <View style={st.maxedBadge}><Text style={st.maxed}>MAX</Text></View>}
          {spent > 0 && (
            <TactilePressable testID={`camp-refund-upgrade-${u.id}`} onPress={() => onRefund(u.id)} translateY={BTN_PRESS.smallTranslateY} style={st.refundChip}>
              <Icon name="lorc/recycle" size={12} color={INK} /><CoinIcon size={12} /><Text style={[st.refundChipText, { fontSize: scaleText(11, textScale) }]}>+{formatCoins(spent)}</Text>
            </TactilePressable>
          )}
        </View>
      </View>
    </PaperSurface>
  );
  return (
    <PopIn delay={delayMs}>
      {u.id === 'tough_hide' ? (
        <SpotlightTarget id="workshop:tough-hide" enabled={isSpotlightToughHide} scrollRef={scrollRef}>
          {cardBody}
        </SpotlightTarget>
      ) : cardBody}
    </PopIn>
  );
});

const CampArmoryTile: React.FC<{
  weapon: Weapon; slot: number; beltFull: boolean; isViewing: boolean; wLevel: number; unlockedEvoCount: number; matchedEvoCount: number; matchedTriggerEvoCount: number;
  swapBadgeKind: 'active_bp' | 'lens' | 'saved_bp' | null;
  isSpotlightArmoryWeapon: boolean; animateEntry: boolean; delayMs: number; scrollRef: React.RefObject<ScrollView | null>;
  onPressTile: (weaponId: string, isFirst: boolean) => void;
  onToggleEquip: (weaponId: string) => void;
}> = memo(function CampArmoryTile({ weapon: w, slot, beltFull, isViewing, wLevel, unlockedEvoCount, matchedEvoCount, matchedTriggerEvoCount, swapBadgeKind, isSpotlightArmoryWeapon, animateEntry, delayMs, scrollRef, onPressTile, onToggleEquip }) {
  const textScale = useTextScale();
  const [tapCount, setTapCount] = useState(0);
  const equipped = slot >= 0;
  const handlePress = useCallback(() => { setTapCount(n => n + 1); onPressTile(w.id, isSpotlightArmoryWeapon); }, [w.id, isSpotlightArmoryWeapon, onPressTile]);
  const handleToggleEquip = useCallback((e?: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.();
    onToggleEquip(w.id);
  }, [w.id, onToggleEquip]);
  const tileBody = (
    <View style={[st.armoryItem, isViewing && (equipped ? st.armoryItemViewingEquipped : st.armoryItemViewing)]}>
      <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth} />
      {equipped && <View pointerEvents="none" style={st.armoryEquippedBadge} testID={`camp-armory-equipped-${w.id}`}><Text style={[st.armoryEquippedBadgeText, { fontSize: scaleText(11, textScale) }]}>✓ {slot + 1}</Text></View>}
      {swapBadgeKind === 'active_bp' ? (
        <View pointerEvents="none" style={[st.tileSwapPip, st.tileBlueprintPip]} testID={`camp-armory-bp-pip-${w.id}`}>
          <Icon name="lorc/trophy" size={9} color="#D97706" noShadow />
        </View>
      ) : swapBadgeKind === 'lens' ? (
        <View pointerEvents="none" style={st.tileSwapPip} testID={`camp-armory-swap-pip-${w.id}`}>
          <Icon name="delapouite/card-exchange" size={9} color="#0F766E" noShadow />
        </View>
      ) : swapBadgeKind === 'saved_bp' ? (
        <View pointerEvents="none" style={[st.tileSwapPip, st.tileBlueprintSavedPip]} testID={`camp-armory-bp-saved-${w.id}`}>
          <Icon name="lorc/trophy" size={8} color="#92400E" noShadow />
        </View>
      ) : null}
      <TactilePressable testID={`camp-armory-${w.id}`} onPress={handlePress} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityState={{ selected: equipped }} accessibilityLabel={`${w.name}${equipped ? `, equipped in slot ${slot + 1}` : ''}${isViewing ? ', viewing details' : ''}. Tap to inspect`} style={st.armoryInspectZone}>
        <WeaponAvatar weapon={w} size={34} triggerKey={tapCount > 0 ? tapCount : undefined} />
        <Text style={[st.armoryName, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{w.name}</Text>
        <View style={st.tileMetaRow}>
          <Text style={[st.armoryLevelText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>Lv {wLevel}</Text>
          {unlockedEvoCount > 0 && (
            <View style={st.evoPips} accessibilityLabel={`${unlockedEvoCount} evolution${unlockedEvoCount === 1 ? '' : 's'} unlocked`}>
              {Array.from({ length: unlockedEvoCount }, (_, pip) => <View key={pip} style={st.evoPipDotOn} />)}
            </View>
          )}
        </View>
        {matchedEvoCount > 0 && (
          <View style={[st.evoFilterTileBadge, matchedTriggerEvoCount > 0 && st.evoTriggerTileBadge]} testID={`camp-armory-evo-match-${w.id}`}>
            <Icon name={matchedTriggerEvoCount > 0 ? 'lorc/archery-target' : 'lorc/crystal-shine'} size={9} color={COLORS.canvasWhite} noShadow />
            <Text style={[st.evoFilterTileText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
              {matchedTriggerEvoCount > 0
                ? matchedTriggerEvoCount === 1 ? 'Trigger' : `${matchedTriggerEvoCount} Triggers`
                : matchedEvoCount === 1 ? 'Evolve' : `${matchedEvoCount} Evolve`}
            </Text>
          </View>
        )}
      </TactilePressable>
      <TactilePressable
        testID={`camp-armory-equip-${w.id}`}
        onPress={handleToggleEquip}
        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        translateY={BTN_PRESS.smallTranslateY}
        accessibilityRole="button"
        accessibilityLabel={`${equipped ? 'Unequip' : 'Equip'} ${w.name}`}
        style={[st.armoryEquipBtn, equipped ? st.armoryEquipBtnOn : beltFull && st.armoryEquipBtnFull]}
      >
        <Text style={[st.armoryEquipText, equipped && st.armoryEquipTextOn, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
          {equipped ? 'Unequip' : beltFull ? 'Swap' : 'Equip'}
        </Text>
      </TactilePressable>
      {isViewing && <View pointerEvents="none" style={st.armoryViewingDot} testID={`camp-armory-viewing-${w.id}`} />}
    </View>
  );
  const wrapped = isSpotlightArmoryWeapon ? <SpotlightTarget id="armory:first-weapon" enabled={isSpotlightArmoryWeapon} scrollRef={scrollRef}>{tileBody}</SpotlightTarget> : tileBody;
  return animateEntry ? <PopIn delay={delayMs} style={st.armoryTileWrap}>{wrapped}</PopIn> : <View style={st.armoryTileWrap}>{wrapped}</View>;
});

const CampMenuTile: React.FC<{ id: CampTab; title: string; craftIcon: CraftIconName; status: SectionStatus; reduced: boolean; onPress: () => void }> = ({
  id, title, craftIcon, status, reduced, onPress,
}) => {
  const textScale = useTextScale();
  const pressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);
  const animStyle = useAnimatedStyle(() => {
    if (reduced) return { opacity: status.locked ? 0.78 : 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity) };
    const vol = volumeScale(1 - pressed.value * (1 - SQUASH_TIER.ui.squashY), SQUASH_TIER.ui.conserve);
    return { transform: [{ translateY: pressed.value * BTN_PRESS.translateY }, { scaleX: vol.scaleX }, { scaleY: vol.scaleY }] };
  });
  const plateSlice = status.locked ? NB3_HUB_SLICES.cardLocked : NB3_HUB_SLICES.cardCream;
  return (
    <AnimatedPressable
      testID={`camp-tab-${id}`} disabled={status.locked} onPress={onPress}
      onPressIn={() => { if (status.locked) return; cancelAnimation(pressed); pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reduced ? STAYS : {}) }); }}
      onPressOut={() => { cancelAnimation(pressed); pressed.value = reduced ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS }) : withSpring(0, SPRING.lively); }}
      accessibilityRole="button" accessibilityLabel={`${title}: ${status.sub}`} accessibilityState={{ disabled: !!status.locked }}
      style={[st.hubTile, status.locked && st.hubTileLocked, animStyle]}
    >
      <NineSlicePlate source={status.locked ? NB3_HUB_ASSETS.cardLocked : NB3_HUB_ASSETS.cardCream} slice={plateSlice.slice} edgeWidth={plateSlice.edgeWidth} />
      <View style={[st.hubIconPlate, status.locked && st.hubIconPlateLocked]}>
        {status.locked ? <Icon name="lorc/padlock" size={20} color={TONE.onDusk} noShadow /> : <CraftIcon name={craftIcon} size={28} sticker />}
        {status.badge && <View style={st.menuBadge} testID={`camp-badge-${id}`} />}
      </View>
      <Text style={[st.hubTitle, status.locked && st.hubTitleLocked, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{title}</Text>
      <Text style={[st.hubSub, status.locked && st.hubSubLocked, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.35) }]} numberOfLines={2}>{status.sub}</Text>
    </AnimatedPressable>
  );
};

const AnimatedPip: React.FC<{ filled: boolean; style: any; reduced: boolean }> = ({ filled, style, reduced }) => {
  const animStyle = useRisingScalePop(filled ? 1 : 0, !reduced, { peak: SCALE.reward, duration: MS.feedback, easing: EASE.enter, spring: SPRING.playful });
  const prevFilled = useRef(filled);
  const fade = useSharedValue(1);
  useEffect(() => {
    if (filled && !prevFilled.current && reduced) {
      fade.value = 0.35;
      fade.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
    }
    prevFilled.current = filled;
    return () => cancelAnimation(fade);
  }, [filled, reduced, fade]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  return <Animated.View style={[style, filled && st.tierPipOn, animStyle, fadeStyle]} />;
};

const AnimatedBeltSlot: React.FC<{ weaponId: string | null; reduced: boolean; children: React.ReactNode }> = ({ weaponId, reduced, children }) => {
  const prevId = useRef(weaponId);
  const scale = useSharedValue(1);
  const slotFade = useSharedValue(1);
  const ringS = useSharedValue(0.8);
  const ringO = useSharedValue(0);
  useEffect(() => {
    if (weaponId && weaponId !== prevId.current) {
      if (reduced) {
        const dur = reducedFadeMs(MS.feedback);
        slotFade.value = staySequence(
          stayTiming(0.62, { duration: dur, easing: EASE.ui }),
          stayTiming(1, { duration: dur, easing: EASE.ui }),
        );
      } else {
        scale.value = withSequence(withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.playful));
        ringS.value = 0.82; ringS.value = withTiming(1.48, { duration: MS.move, easing: EASE.enterSoft });
        ringO.value = withSequence(withTiming(0.92, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }), withTiming(0, { duration: MS.move, easing: EASE.exitSoft }));
      }
    }
    prevId.current = weaponId;
  }, [weaponId, reduced, scale, slotFade, ringS, ringO]);
  useEffect(() => () => { cancelAnimation(scale); cancelAnimation(slotFade); cancelAnimation(ringS); cancelAnimation(ringO); }, [scale, slotFade, ringS, ringO]);
  const animStyle = useAnimatedStyle(() => ({ opacity: slotFade.value, transform: [{ scale: scale.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: ringO.value, transform: [{ scale: ringS.value }] }));
  return (
    <View style={[CENTER, { position: 'relative' }]}>
      <Animated.View pointerEvents="none" style={[st.beltBurstRing, ringStyle]} />
      <Animated.View style={animStyle}>{children}</Animated.View>
    </View>
  );
};

const CIRCLE_BTN = { ...CENTER, position: 'relative' as const, width: 34, height: 34, borderRadius: 17, backgroundColor: PAPER.cream, borderWidth: 1.75, borderBottomWidth: 3, borderColor: PAPER.kraftRim, ...PAPER_SHADOW.sm };
const ICON_PLATE_44 = { ...CENTER, width: 44, height: 44, borderRadius: 11, backgroundColor: PAPER.creamDeep, borderWidth: 1.25, borderColor: '#D6C4A6' };

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER.walnut, overflow: 'hidden', position: 'relative' },
  walnutOuterStitch: dashedInset(4, 12, 'rgba(255, 250, 238, 0.16)', 0),
  fullImg: { width: '100%', height: '100%' },
  topWalnutChrome: { position: 'relative', paddingHorizontal: 2, paddingBottom: 2 },
  starPill: paperPill(PAPER.cream, PAPER.goldEdge, { gap: 4, paddingHorizontal: 9, paddingVertical: 4, ...PAPER_SHADOW.sm }),
  starPillText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '900', color: INK },
  top: { ...ROW, gap: 5, paddingHorizontal: 10, paddingVertical: 8, minHeight: 52 },
  back: CIRCLE_BTN,
  backStitch: dashedInset(2.5, 14, PAPER.stitchDark),
  titleRow: { ...ROW, ...FLEX_MIN, gap: 5 },
  title: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 0.5, color: PAPER.goldLight, fontSize: 15 },
  titleNarrow: { fontSize: 13.5, letterSpacing: 0.3 },
  buyCoinBtnText: { ...TABULAR, flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 12.5, letterSpacing: 0.4, color: PAPER.ink },
  styleBtnText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14.5, letterSpacing: 0.6, color: PAPER.ink },
  returnBtnText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 17, letterSpacing: 0.8, color: PAPER.ink },
  testLoadoutBtn: paperBox(PAPER.cream, PAPER.kraftRim, 9, { ...ROW, gap: 3, borderBottomWidth: 2.5, paddingHorizontal: 7, paddingVertical: 4, minHeight: 34, ...PAPER_SHADOW.sm }),
  testLoadoutText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  headerSettingsBtn: { ...CENTER, minWidth: 44, minHeight: 44, flexShrink: 0, marginHorizontal: -4 },
  headerSettingsBtnNarrow: { marginHorizontal: -6 },
  headerSettingsCircle: CIRCLE_BTN,
  manilaRail: { position: 'relative', paddingTop: 2 },
  manilaScrollContent: { flexGrow: 1, minWidth: '100%', justifyContent: 'center' },
  campManilaTabs: { minWidth: 344, maxWidth: 580, width: '100%', alignSelf: 'center' },
  manilaLip: { height: 3, backgroundColor: PAPER.cream, borderTopWidth: 1, borderTopColor: '#CBB89A' },
  campHubWrap: { gap: 11 },
  awningCard: { position: 'relative', width: '100%', height: 138, borderRadius: 14, overflow: 'hidden', borderWidth: 1.5, borderColor: '#7A5B3E', ...PAPER_SHADOW.md },
  awningImgWrap: { position: 'absolute', top: 0, left: 0, right: 0, height: 196 },
  eaveHalo: { position: 'absolute', top: 38, width: 44, height: 44, zIndex: 2 },
  eaveHaloLeft: { left: 0 }, eaveHaloRight: { right: 0 },
  hangingLantern: { position: 'absolute', top: 33, width: 22, height: 34, zIndex: 3 },
  hangingLanternLeft: { left: '17%' }, hangingLanternRight: { right: '17%' },
  awningScrim: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: 'rgba(38, 28, 20, 0.54)' },
  awningCaption: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1, color: PAPER.goldLight, textAlign: 'center' },
  hubGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, paddingTop: 2 },
  hubTileWrap: { width: '47.8%' },
  styleTileHost: { position: 'relative' },
  styleTileTape: { position: 'absolute', top: -4, right: 12, zIndex: 15 },
  hubTile: { position: 'relative', paddingHorizontal: 15, paddingVertical: 15, gap: 6, minHeight: 128, justifyContent: 'flex-start' },
  hubTileLocked: { opacity: 0.9 },
  hubIconPlate: { ...ICON_PLATE_44, marginBottom: 2 },
  hubIconPlateLocked: { backgroundColor: 'rgba(54, 41, 32, 0.35)', borderColor: PAPER.walnutBorder },
  styleStoreIconPlate: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  menuBadge: { position: 'absolute', top: -4, right: -4, width: 13, height: 13, borderRadius: 6.5, backgroundColor: PAPER.crimson, borderWidth: 2, borderColor: PAPER.stickerWhite },
  hubTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 16, color: INK, letterSpacing: 0.3, flexShrink: 1 },
  hubTitleLocked: { color: '#3E3228' },
  hubSub: { ...TABULAR, fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16, flexShrink: 1 },
  hubSubLocked: { color: '#5A4A3A' },
  contentStage: { flex: 1, position: 'relative', minHeight: 0 },
  dockBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20, 14, 10, 0.36)', zIndex: 20 },
  dockBackdropHit: { ...StyleSheet.absoluteFillObject, zIndex: 21 },
  dock: { position: 'relative', zIndex: 25, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderTopWidth: 2, borderColor: PAPER.kraftRim, backgroundColor: PAPER.cream, paddingTop: 6, maxHeight: '50%', overflow: 'hidden', ...PAPER_SHADOW.lg },
  dockTopChrome: { ...ROW, justifyContent: 'center', paddingHorizontal: 14, paddingTop: 4, paddingBottom: 6, minHeight: 38 },
  dockHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: PAPER.kraftDark },
  dockClose: { ...CENTER, position: 'absolute', right: 12, top: 2, width: 34, height: 34, borderRadius: 17, backgroundColor: PAPER.creamDeep, borderWidth: 1.25, borderColor: PAPER.kraftRim },
  dockCloseText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontSize: 12 },
  dockScroll: { maxHeight: 356 },
  dockBody: { paddingHorizontal: 14, paddingBottom: 10, gap: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  body: { paddingHorizontal: 14, paddingTop: 12, gap: 11, maxWidth: 560, width: '100%', alignSelf: 'center' },
  blurb: { fontFamily: BODY_FONT, color: TONE.onDusk, fontSize: 13, textAlign: 'center', marginVertical: 4 },
  workshopRefundCaption: { fontFamily: BODY_FONT, color: TONE.onDusk, opacity: 0.78, fontSize: 11.5, fontWeight: '700', textAlign: 'center' },
  sectionHeadRow: { ...ROW_BETWEEN, marginTop: 6, marginBottom: 2 },
  sectionMeta: { ...TABULAR, fontFamily: MONO_FONT, color: PAPER.kraftLight, fontSize: 11.5, fontWeight: '800' },
  cardLedge: { borderBottomWidth: 3.5, borderBottomColor: PAPER.kraftRim },
  goldCardLedge: { borderBottomWidth: 3.5, borderBottomColor: '#9B7012' },
  fighterSelectedLedge: { borderBottomColor: PAPER.goldEdge },
  dossierHost: { position: 'relative', marginTop: 3 },
  dossierTapeLeft: { position: 'absolute', top: -4, left: 10, zIndex: 20 },
  dossierTapeRight: { position: 'absolute', top: -4, right: 10, zIndex: 20 },
  fighter: { padding: 14, gap: 8 },
  dossierDivider: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A6' },
  fighterHead: { ...ROW, gap: 10 },
  cagedThumb: { ...CENTER, width: 56, height: 56, borderRadius: 12, backgroundColor: '#D6CEC2', borderWidth: 2, borderColor: PAPER.kraftRim, overflow: 'hidden', position: 'relative' },
  cagedLock: { position: 'absolute', bottom: 1, right: 2 },
  stickerPillRim: { backgroundColor: PAPER.stickerWhite, borderRadius: 8.5, padding: 1.5 },
  cagedTag: { backgroundColor: '#6B6054', borderRadius: 6, borderWidth: 1, borderColor: PAPER.ink, paddingHorizontal: 7, paddingVertical: 2.5 },
  cagedTagText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 11, letterSpacing: 0.5 },
  upgradeIconBox: { ...ICON_PLATE_44, flexShrink: 0 },
  fighterName: { ...TABULAR, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 16, color: INK, flexShrink: 1 },
  fighterTag: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.teal, flexShrink: 1 },
  fighterBlurb: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  fighterSummary: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700', color: PAPER.ink, lineHeight: 18 },
  fighterDetailsBtn: { ...ROW, justifyContent: 'center', gap: 4, backgroundColor: PAPER.creamDeep, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6C4A8', paddingHorizontal: 12, minHeight: 40 },
  fighterDetailsBtnText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.teal },
  usingTag: { backgroundColor: PAPER.teal, borderRadius: 7, borderWidth: 1.25, borderColor: PAPER.tealDark, paddingHorizontal: 8, paddingVertical: 3 },
  usingText: { fontFamily: DISPLAY_FONT, color: '#FFFFFF', fontWeight: '900', fontSize: 11, letterSpacing: 0.6 },
  fighterActionRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  maxedBadge: { backgroundColor: '#E1F3EE', borderRadius: 7, borderWidth: 1.25, borderColor: PAPER.teal, paddingHorizontal: 8, paddingVertical: 3 },
  maxed: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.teal, letterSpacing: 1, fontSize: 11.5 },
  nextTier: { fontFamily: BODY_FONT, fontSize: 11, color: PAPER.teal, fontWeight: '700' },
  beltTray: { position: 'relative', gap: 7, paddingHorizontal: 14, paddingVertical: 14 },
  beltBurstRing: { position: 'absolute', width: 42, height: 42, borderRadius: 10, borderWidth: 3, borderColor: COLORS.actionYellow },
  slotRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 7, flexWrap: 'wrap' },
  slot: { ...CENTER, width: 44, height: 44, borderRadius: 10, borderWidth: 1.75, borderStyle: 'dashed', borderColor: PAPER.kraftDark, backgroundColor: 'rgba(54, 41, 32, 0.35)', position: 'relative' },
  slotFilled: { borderColor: PAPER.kraftRim, borderStyle: 'solid', borderBottomWidth: 3, backgroundColor: PAPER.cream, ...PAPER_SHADOW.sm },
  slotSelected: { borderColor: PAPER.gold, borderWidth: 3, backgroundColor: '#FFF9E4' },
  slotSwapEligible: { borderColor: '#0F766E', borderWidth: 3, backgroundColor: '#CCFBF1' },
  slotSwapIneligible: { opacity: 0.48 },
  slotLockedGhost: { backgroundColor: 'rgba(54, 41, 32, 0.45)', borderColor: PAPER.walnutBorder, gap: 1 },
  slotLockedGhostActive: { borderColor: PAPER.gold, backgroundColor: 'rgba(242, 199, 68, 0.2)' },
  slotLockedLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.kraftLight, letterSpacing: 0.2 },
  slotEvoDot: { ...CENTER, position: 'absolute', top: -4, right: -4, width: 15, height: 15, borderRadius: 7.5, backgroundColor: PAPER.lavenderBanner, borderWidth: 1.5, borderColor: INK },
  slotSwapPip: { ...CENTER, position: 'absolute', bottom: -4, left: -4, width: 16, height: 16, borderRadius: 8, backgroundColor: '#CCFBF1', borderWidth: 1.5, borderColor: '#0F766E' },
  slotBlueprintPip: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  beltMetaRow: { ...ROW, justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
  slotEmpty: { color: PAPER.kraftLight, fontWeight: '900', fontSize: 18 },
  slotCount: { ...TABULAR, fontFamily: MONO_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 12 },
  nudgeRow: { flexDirection: 'row', gap: 3, marginTop: 2 },
  nudgeBtn: { backgroundColor: PAPER.gold, borderRadius: 5, borderWidth: 1.25, borderColor: PAPER.goldEdge, paddingHorizontal: 6, paddingVertical: 2 },
  nudgeBtnDisabled: { opacity: 0.35 },
  nudgeText: { fontSize: 11, fontWeight: '900', color: INK },
  toolbarSection: { gap: 7 },
  armoryToolbar: { ...ROW, gap: 6 },
  toolbarBtn: { ...ROW, justifyContent: 'center', gap: 4, backgroundColor: PAPER.walnutSurface, borderRadius: 9, borderWidth: 1.25, borderBottomWidth: 2.5, borderColor: PAPER.walnutBorder, paddingHorizontal: 10, paddingVertical: 7, minHeight: 36 },
  toolbarBtnOn: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim, borderWidth: 1.5, borderBottomWidth: 2.5 },
  toolbarBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.cream, flexShrink: 1 },
  toolbarBtnTextOn: { color: INK, fontWeight: '900' },
  toolbarSearchBtn: { ...CENTER, width: 36, height: 36, borderRadius: 9, backgroundColor: PAPER.walnutSurface, borderWidth: 1.25, borderBottomWidth: 2.5, borderColor: PAPER.walnutBorder, flexShrink: 0 },
  undoStrip: { ...ROW_BETWEEN, gap: 8, paddingHorizontal: 4 },
  undoBtn: paperBox(PAPER.cream, PAPER.kraftRim, 7, { borderBottomWidth: 2.5, paddingHorizontal: 10, paddingVertical: 4 }),
  undoText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  toolNote: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.goldLight },
  trayCard: paperBox(PAPER.walnutSurface, PAPER.walnutBorder, 11, { borderWidth: 1.25, borderStyle: 'dashed', padding: 9, gap: 6 }),
  presetRow: { flexDirection: 'row', gap: 6 },
  presetSlot: { ...ROW, flex: 1, gap: 3 },
  presetLoadBtn: { flex: 1, backgroundColor: PAPER.walnut, borderRadius: 8, borderWidth: 1.25, borderColor: PAPER.walnutBorder, paddingHorizontal: 6, paddingVertical: 5 },
  presetLoadBtnSaved: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim },
  presetName: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.goldLight },
  presetMeta: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkSoft },
  presetSaveBtn: { backgroundColor: PAPER.creamDeep, borderRadius: 7, borderWidth: 1.25, borderColor: PAPER.kraftRim, paddingHorizontal: 6, paddingVertical: 6 },
  presetSaveText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK },
  searchTray: { ...ROW, gap: 7, backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.75, borderBottomWidth: 3, borderColor: PAPER.kraftRim, paddingHorizontal: 10, paddingVertical: 5 },
  filterPanel: { padding: 9, gap: 7 },
  searchInput: { flex: 1, fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600', color: INK, paddingVertical: 3 },
  clearText: { fontSize: 13, fontWeight: '900', color: INK, paddingHorizontal: 4 },
  chipStrip: { ...ROW, gap: 5 },
  chipDivider: { width: 1.5, height: 18, backgroundColor: '#D6C4A6', marginHorizontal: 2 },
  filterChip: { ...ROW, gap: 3, paddingHorizontal: 9, paddingVertical: 4.5, borderRadius: 9, borderWidth: 1.25, borderColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep },
  filterChipOn: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  filterChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  filterChipTextOn: { fontWeight: '900', color: INK },
  sortChip: { paddingHorizontal: 8, paddingVertical: 4.5, borderRadius: 7, borderWidth: 1.25, borderColor: '#CBB89A', backgroundColor: PAPER.cream },
  sortChipOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  sortChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  sortChipTextOn: { color: '#FFFFFF' },
  resortChip: paperPill(PAPER.teal, PAPER.tealDark, { gap: 4, borderWidth: 1.25, paddingHorizontal: 8, paddingVertical: 4.5 }),
  resortChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  emptyFilterWrap: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  fullNote: { fontFamily: BODY_FONT, color: PAPER.goldLight, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  upgrade: { ...ROW, gap: 10, padding: 13 },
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
  slotNo: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: PAPER.kraftLight },
  armoryItem: { width: '100%', paddingHorizontal: 9, paddingVertical: 11, alignItems: 'center', gap: 3.5, position: 'relative' },
  armoryInspectZone: { width: '100%', alignItems: 'center', gap: 3.5 },
  armoryItemViewing: { borderColor: PAPER.teal, borderWidth: 2, borderRadius: 12 },
  armoryItemViewingEquipped: { borderColor: PAPER.goldEdge, borderWidth: 2, borderRadius: 12 },
  armoryEquippedBadge: { position: 'absolute', top: -6, right: -4, backgroundColor: PAPER.teal, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.stickerWhite, paddingHorizontal: 6, paddingVertical: 1, zIndex: 2 },
  armoryEquippedBadgeText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  tileSwapPip: { ...CENTER, position: 'absolute', top: -5, left: -4, width: 16, height: 16, borderRadius: 8, backgroundColor: '#CCFBF1', borderWidth: 1.5, borderColor: '#0F766E', zIndex: 2 },
  tileBlueprintPip: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  tileBlueprintSavedPip: { backgroundColor: '#FFFBEB', borderColor: '#F59E0B', borderStyle: 'dashed' },
  armoryViewingDot: { position: 'absolute', top: 6, left: 6, width: 7, height: 7, borderRadius: 3.5, backgroundColor: PAPER.teal },
  armoryName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 11.5, color: INK, textAlign: 'center', width: '100%', flexShrink: 1 },
  tileMetaRow: { ...ROW, justifyContent: 'center', gap: 4 },
  armoryLevelText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, flexShrink: 1 },
  evoPips: { ...ROW, gap: 2 },
  evoPipDotOn: { width: 5.5, height: 5.5, borderRadius: 2.75, backgroundColor: '#7C3AED' },
  evoFilterTileBadge: { ...ROW, gap: 2.5, borderRadius: 999, backgroundColor: PAPER.teal, paddingHorizontal: 6, paddingVertical: 1, maxWidth: '100%' },
  evoTriggerTileBadge: { backgroundColor: '#6D28D9' },
  evoFilterTileText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  armoryEquipBtn: { marginTop: 2, minHeight: 28, width: '100%', borderRadius: 7, borderWidth: 1.25, borderBottomWidth: 2.25, borderColor: PAPER.goldEdge, backgroundColor: PAPER.gold, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, paddingVertical: 3 },
  armoryEquipBtnOn: { backgroundColor: '#E1F3EE', borderColor: PAPER.teal },
  armoryEquipBtnFull: { backgroundColor: PAPER.creamDeep, borderColor: PAPER.kraftRim },
  armoryEquipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK },
  armoryEquipTextOn: { color: PAPER.tealDark },
  tuneRow: { ...ROW, gap: 8, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A6', paddingTop: 7, marginTop: 7 },
  tuneLabel: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: INK },
  tuneValue: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 14, fontWeight: '900', color: INK },
  tuneMath: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  tunePip: { width: 8, height: 5, borderRadius: 2, backgroundColor: '#D8C8B0' },
  tierPipAbsent: { opacity: 0.25 },
  refundBannerWrap: { paddingHorizontal: 14, paddingTop: 9, maxWidth: 560, width: '100%', alignSelf: 'center' },
  powerUpBannerWrap: { paddingHorizontal: 14, paddingTop: 9, maxWidth: 560, width: '100%', alignSelf: 'center' },
  powerUpBanner: { ...ROW, gap: 10, backgroundColor: '#D1FAE5', borderRadius: 12, borderWidth: 2, borderBottomWidth: 3.5, borderColor: '#059669', paddingHorizontal: 12, paddingVertical: 9, ...PAPER_SHADOW.sm },
  powerUpIconBadge: { ...CENTER, width: 34, height: 34, borderRadius: 17, backgroundColor: '#FEF3C7', borderWidth: 1.5, borderColor: '#D97706', flexShrink: 0 },
  powerUpTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 13, color: '#065F46', letterSpacing: 0.3 },
  powerUpDetail: { fontFamily: BODY_FONT, fontWeight: '800', fontSize: 12, color: '#064E3B' },
  refundBanner: { ...ROW_BETWEEN, gap: 8, paddingHorizontal: 12, paddingVertical: 8, flexWrap: 'wrap' },
  refundBannerTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 12.5, color: INK, flexShrink: 1 },
  refundActionRow: { ...ROW, gap: 6, flexShrink: 0 },
  refundCancelBtn: { ...CENTER, minHeight: 34, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1.25, borderColor: PAPER.kraftRim, backgroundColor: PAPER.cream },
  refundCancelText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.inkMuted },
  refundChip: { ...ROW, gap: 4, backgroundColor: PAPER.creamDeep, borderRadius: 7, borderWidth: 1.25, borderBottomWidth: 2, borderColor: PAPER.kraftRim, paddingHorizontal: 7, paddingVertical: 4 },
  refundChipText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: INK },
  returnBar: { position: 'relative', zIndex: 30, paddingHorizontal: 14, paddingTop: 10, backgroundColor: PAPER.walnutSurface, borderTopWidth: 1.5, borderTopColor: PAPER.walnutBorder },
  returnBarInner: { maxWidth: 560, width: '100%', alignSelf: 'center' },
  keyReadyHost: { position: 'relative', marginTop: 3 },
  keyReadyTape: { position: 'absolute', top: -4, right: 16, zIndex: 20 },
  keyReadyBanner: { ...ROW, gap: 10, padding: 13 },
  keyReadyTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14.5, color: INK },
  keyReadySub: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600', color: PAPER.inkMuted },
});

export default Camp;
