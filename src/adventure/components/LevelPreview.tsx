/**
 * Level preview sheet — "what am I up against?"
 *
 * Clean 2-tab segmented switcher (`Briefing` | `Loadout`) above the
 * persistent sticky `Fight!` / `Test Loadout` footer:
 *   - Briefing (default): Foe header, Lesson, Rules, Foe Ability + Parry + Hazards,
 *     Rewards, Friendly Tailwind / Starfall Cauldron, plus a compact 1-row Loadout
 *     summary bar ("Tap Loadout to swap").
 *   - Loadout: Fighter picker + Passives, reorderable Weapon Belt (`Understudy`
 *     helper), Filter/Sort (`Fuses First` default) + 1-tap `Auto-Equip for Foe`
 *     + 3 saved Loadout Presets, single focused `WeaponExplainer`, and Evolutions.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import Animated, { ReduceMotion, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { band, sfx } from '@/audio';
import { BTN_PRESS, EASE, MS, STAYS, exitMs } from '@/utils/motion';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { COLORS } from '@/utils/colors';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, CharacterName } from '@/types';
import type { AdventureSave, LevelDef, MechanicDef, SynergyAttrId } from '../types';
import { getBiome } from '../data/biomes';
import { foeDisplay, levelFoe } from '../data/foes';
import { getMechanic } from '../data/mechanics';
import { getFighter, FIGHTERS } from '../data/fighters';
import { getPassive, getScalingPassive } from '../data/passives';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { getArmoryWeapon, weaponLevelSuffix } from '../data/armory';
import { isMapKeyClaimed, mapKeyOnLevel } from '../data/mapKeys';
import { GoldenKeyArt } from './RescueArt';
import WeaponExplainer from './WeaponExplainer';
import { getWeaponEvolution } from '../data/evolutions';
import { resolveParrySpec } from '../data/parry';
import {
  CAULDRON_WAGERS,
  FRIENDLY_TAILWIND,
  TAILWIND_STAR_CAP,
  canAffordCauldronWager,
  consecutiveLossesFor,
  getCauldronWager,
  isCauldronAvailable,
  isTailwindOffered,
  shouldEnableLossStreakNudge,
  type CauldronWagerTier,
} from '../data/relief';
import { isFighterTrial, starRewards } from '../data/rewards';
import ParryPreviewCard from './ParryPreviewCard';
import {
  FighterPassivesList,
  HazardNotices,
  ShadingSurgeNotice,
  SynergySummaryChips,
  WeaponEvolutionChip,
} from './SharedCards';
import { starGoals } from '../engine/challenges';
import {
  equipWeaponEvolution,
  fighterStarsSpent,
  charmSlots,
  equippedCharms,
  equippedEvolutionOf,
  getLockReason,
  isMapAndCampUnlocked,
  unlockedEvolutionsForWeapon,
  weaponLevel,
  weaponBuilds,
} from '../progress';
import {
  filterAndSortArmoryDetailed,
  isSynergyGroupActive,
  reorderCharmSlots,
  selectSynergyGroupAll,
  toggleSynergyFilterGroup,
  toggleSynergySubAttr,
  type SynergyFilterToken,
  type SynergyMatchMode,
} from '../loadoutPresets';
import {
  activeScalingPassiveFor,
  beltSynergyAttrSetWithOrder,
  isBareTutorialRun,
  startingLoadout,
  summarizeBeltSynergiesWithOrder,
} from '../loadout';
import { useColorblind } from '@/utils/cardColors';
import {
  SYNERGY_FILTER_GROUPS,
  expandFilterGroups,
} from '../ui/synergyMeta';
import { buildBeltSlotDescriptors, type BeltSlotDescriptor } from '../ui/evolutionViewModel';
import { assistStepsFor, companionVoice, resolvePracticeLevel, shouldShowPassiveHud } from '../coach';
import CompanionBubble from './CompanionBubble';
import { Btn, INK, StarRow, TONE } from './ui';
import {
  BATTLE_BRIEFING_STYLES,
  BattleBriefingFooter,
  BattleBriefingHeader,
  BattleBriefingTabs,
  BattleGoalCard,
  BattleGoalsHeader,
  BattleLoadoutSummaryCard,
  BattleRulesStrip,
} from './BattleBriefingChrome';
import { Silhouette, UnlockableAvatar, describeRewardUnlocks } from './rewards';
import { formatBattleShort, formatVsFoe } from '../battleLabels';
import { SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { FocusedWeaponBar } from './armory/FocusedWeaponBar';
import { SynergyFilterBar } from './armory/SynergyFilterBar';
import { TactileSpringPressable, WeaponBeltBanners } from './armory/WeaponBeltStrip';
import {
  DraggableBeltSlot,
  resolveUnderstudyDragPreview,
  useDeclarativeBeltDrag,
} from './armory/DeclarativeBeltReorder';
import {
  adventureLeaderboardScope,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
} from '@/social/protocol';

type PreviewTab = 'briefing' | 'loadout';

interface Props {
  level: LevelDef | null;
  save: AdventureSave;
  onClose: () => void;
  onPlay: (level: LevelDef) => void;
  onSelectFighter: (f: CharacterName) => void;
  /** Equip the charm if a slot is free, take it off if worn */
  onSelectCharm: (id: string) => void;
  /** Equip 1 of 3 unlocked evolutions for a weapon */
  onSelectEvolution?: (weaponId: string, evolutionId: string) => void;
  /** Jump directly to a locked evolution's Bounty on Camp's Bounty Board */
  onJumpToBounty?: (bountyId: string) => void;
  onShowMechanic: (id: string) => void;
  /** Leave for Camp (a lesson that is used there, like skill trees, offers it) */
  onOpenCamp?: (tab: NonNullable<MechanicDef['camp']>['tab']) => void;
  /** Toggle Friendly Tailwind loss-streak relief on/off */
  onToggleTailwind?: (active: boolean) => void;
  /** Choose a Starfall Cauldron upward coin wager tier (0 | 1 | 2) */
  onSelectWager?: (tier: CauldronWagerTier) => void;
  /** Optional full-save updater for Auto-Equip, Presets, and belt slot reorder */
  onApplyLoadout?: (nextSave: AdventureSave) => void;
  /** Optional dedicated slot reorder callback */
  onReorderCharm?: (fromIndex: number, toIndex: number) => void;
  /** 1-tap launch into 1-4D Training Lab sandbox alongside FIGHT */
  onTestLoadout?: () => void;
  /** Optional player's local best DPM on this level */
  localBestDpm?: number | null;
  socialServerBaseUrl?: string | null;
  onOpenLeaderboard?: (
    scope: string,
    view?: SocialAudience,
    metric?: SocialMetric,
    options?: { lockScope?: boolean },
  ) => void;
  onWatchReplayId?: (replayId: string) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  /** Initial tab when opened (defaults to 'briefing') */
  initialTab?: PreviewTab;
  /**
   * How the sheet goes when `level` turns null: 'slide' (put away with ✕, the
   * backdrop or the back button: it goes down the way it came), 'screen' (it
   * leaves with the screen under it, Fight! or a trip to Camp: it fades out in
   * the time the screen takes to leave) or 'cut'.
   */
  exit?: 'slide' | 'screen' | 'cut';
}

const SHEET_RISE = 96;
const DOUBLE_TAP_MS = 400;
const KEEP = { reduceMotion: ReduceMotion.Never } as const;
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const LevelPreview: React.FC<Props> = props => {
  const { level, onClose, exit = 'slide' } = props;
  const reduced = useReducedMotion();
  const { height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 500;
  const [shown, setShown] = useState<LevelDef | null>(level);
  const [closing, setClosing] = useState(false);
  const [foeCue, setFoeCue] = useState(0);
  const dim = useSharedValue(level ? 1 : 0);
  const rise = useSharedValue(level ? 0 : SHEET_RISE);
  const fade = useSharedValue(level ? 1 : 0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitSafetyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOpen = useRef(!!level);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const clearExitSafetyTimer = useCallback(() => {
    if (exitSafetyTimer.current !== null) {
      clearTimeout(exitSafetyTimer.current);
      exitSafetyTimer.current = null;
    }
  }, []);

  const finishExit = useCallback(() => {
    clearExitSafetyTimer();
    if (wasOpen.current) return;
    setShown(null);
    setClosing(false);
  }, [clearExitSafetyTimer]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    clearExitSafetyTimer();
    if (level) {
      const midExit = !wasOpen.current && shownRef.current !== null;
      setShown(level);
      setClosing(false);
      if (!wasOpen.current) {
        const enter = reduced ? MS.feedback : MS.panel;
        dim.value = withTiming(1, { duration: reduced ? MS.feedback : MS.quick, easing: EASE.ui, ...KEEP });
        rise.value = reduced ? 0 : withTiming(0, { duration: enter, easing: EASE.enterSoft });
        fade.value = withTiming(1, { duration: reduced ? MS.feedback : MS.feedback / 2, easing: EASE.ui, ...KEEP });
        if (!midExit) timer.current = setTimeout(() => setFoeCue(c => c + 1), reduced ? 0 : MS.feedback);
      }
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const onGone = (finished?: boolean) => {
      'worklet';
      if (finished) runOnJS(finishExit)();
    };
    if (exit === 'screen' && !SCREEN_INSTANT) {
      const out = exitMs(reduced ? MS.feedback : MS.screen);
      setClosing(true);
      dim.value = withTiming(0, { duration: out, easing: EASE.exitSoft, ...KEEP });
      fade.value = withTiming(0, { duration: out, easing: EASE.exitSoft, ...KEEP }, onGone);
      // Idempotent safety timer so interrupted animations (e.g. rotation / backgrounding) never strand the sheet
      exitSafetyTimer.current = setTimeout(finishExit, out + 80);
      return;
    }
    if (exit !== 'slide') {
      dim.value = 0;
      rise.value = SHEET_RISE;
      fade.value = 0;
      setShown(null);
      return;
    }
    const out = exitMs(reduced ? MS.feedback : MS.panel);
    setClosing(true);
    const vanish = MS.feedback / 2;
    dim.value = withTiming(0, { duration: out, easing: EASE.ui, ...KEEP });
    rise.value = reduced ? rise.value : withTiming(SHEET_RISE, { duration: out, easing: EASE.exitSoft });
    fade.value = reduced
      ? withTiming(0, { duration: out, easing: EASE.ui, ...KEEP }, onGone)
      : withDelay(out - vanish, withTiming(0, { duration: vanish, easing: EASE.exitSoft }, onGone));
    exitSafetyTimer.current = setTimeout(finishExit, out + 80);
  }, [level, exit, reduced, dim, rise, fade, finishExit, clearExitSafetyTimer]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      clearExitSafetyTimer();
      cancelAnimation(dim);
      cancelAnimation(rise);
      cancelAnimation(fade);
    },
    [clearExitSafetyTimer, dim, rise, fade]
  );

  useAndroidBackHandler(() => {
    onClose();
    return true;
  }, Boolean(level));

  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const backdropStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const sheetStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: rise.value }] }));

  if (!shown) return null;
  return (
    <View
      style={[StyleSheet.absoluteFill, st.layer]}
      pointerEvents={closing ? 'none' : 'box-none'}
      testID="preview-sheet-root"
      role={closing ? undefined : 'dialog'}
      aria-modal={!closing}
      accessibilityViewIsModal={!closing}
      accessibilityElementsHidden={closing}
      importantForAccessibility={closing ? 'no-hide-descendants' : 'auto'}
    >
      <Animated.View style={[st.backdrop, StyleSheet.absoluteFill, backdropStyle]} pointerEvents="none" />
      <View
        style={[
          st.overlay,
          {
            paddingTop: Math.max(12, insets.top + 8),
            paddingBottom: Math.max(12, insets.bottom + 8),
            paddingLeft: Math.max(12, insets.left),
            paddingRight: Math.max(12, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'box-none'}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View style={[st.sheet, isShortLandscape && st.sheetCompactLandscape, sheetStyle]}>
          <SheetContent {...props} level={shown} foeCue={foeCue} closing={closing} isShortLandscape={isShortLandscape} />
        </Animated.View>
      </View>
    </View>
  );
};

const SheetContent: React.FC<Props & { level: LevelDef; foeCue: number; closing: boolean; isShortLandscape: boolean }> = ({
  level,
  save,
  onClose,
  onPlay,
  onSelectFighter,
  onSelectCharm,
  onSelectEvolution,
  onJumpToBounty,
  onShowMechanic,
  onOpenCamp,
  onToggleTailwind,
  onSelectWager,
  onApplyLoadout,
  onReorderCharm,
  onTestLoadout,
  localBestDpm = null,
  onOpenLeaderboard,
  initialTab = 'briefing',
  foeCue,
  closing,
  isShortLandscape,
}) => {
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const reduced = useReducedMotion();
  const spotlight = useSpotlightOptional();
  const [activeTab, setActiveTab] = useState<PreviewTab>(initialTab);
  const [charmTapCounts, setCharmTapCounts] = useState<Record<string, number>>({});
  /** Single focused weapon explained below the shelf (never stacks 6 open explainers) */
  const [focusCharm, setFocusCharm] = useState<string | null>(null);
  const [lockedSlotTip, setLockedSlotTip] = useState<BeltSlotDescriptor | null>(null);
  const [localTailwind, setLocalTailwind] = useState<boolean>(Boolean(save.tailwindActive));
  const [localWager, setLocalWager] = useState<CauldronWagerTier>(save.cauldronWager ?? 0);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [abilitiesExpanded, setAbilitiesExpanded] = useState(false);
  const [selectedSynergies, setSelectedSynergies] = useState<SynergyFilterToken[]>([]);
  const [synergyMatchMode, setSynergyMatchMode] = useState<SynergyMatchMode>('all');
  const lastCharmTapRef = useRef<{ id: string; at: number } | null>(null);
  const previewScrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setSelectedSlot(null);
    setAbilitiesExpanded(false);
    setLockedSlotTip(null);
    setSelectedSynergies([]);
    setSynergyMatchMode('all');
    lastCharmTapRef.current = null;
  }, [level.id, initialTab]);

  useEffect(() => {
    setLocalTailwind(Boolean(save.tailwindActive));
  }, [save.tailwindActive, level.id]);
  useEffect(() => {
    setLocalWager(save.cauldronWager ?? 0);
  }, [save.cauldronWager, level.id]);

  const tailwindOffered = isTailwindOffered(level, save);
  const tailwindOn = tailwindOffered && localTailwind;
  const cauldronAvailable = isCauldronAvailable(level, save);
  const activeWagerTier: CauldronWagerTier =
    !tailwindOn && cauldronAvailable && canAffordCauldronWager(save, localWager) ? localWager : 0;
  const activeWager = getCauldronWager(activeWagerTier);
  const lossStreak = consecutiveLossesFor(save, level.id);
  const stuckNudgeActive = shouldEnableLossStreakNudge(level, save) && (assistStepsFor(level)?.length ?? 0) > 0;

  const handleToggleTailwind = () => {
    const next = !tailwindOn;
    setLocalTailwind(next);
    if (next && localWager !== 0) {
      setLocalWager(0);
      onSelectWager?.(0);
    }
    onToggleTailwind?.(next);
  };

  const handleSelectWager = (tier: CauldronWagerTier) => {
    if (tier !== 0 && !canAffordCauldronWager(save, tier)) return;
    setLocalWager(tier);
    if (tier > 0 && localTailwind) {
      setLocalTailwind(false);
      onToggleTailwind?.(false);
    }
    onSelectWager?.(tier);
  };

  const biome = getBiome(level.biome);
  const foe = levelFoe(level);
  const mech = getMechanic(level.introduces);
  const lock = getLockReason(save, level);
  const best = save.stars[level.id] ?? 0;
  const timed = !!level.rules.timer;
  const accuracy = level.starRule?.kind === 'accuracy';
  const deferCharmLesson = level.introduces === 'charm' && save.armory.length < 4;
  const isNew = !deferCharmLesson && !save.seenMechanics.includes(level.introduces);
  const mapAndCampOpen = isMapAndCampUnlocked(save);
  const parrySpec = resolveParrySpec(level, level.foes[level.foes.length - 1]);
  const loadout = startingLoadout(level, save);
  const gearOn = !isBareTutorialRun(level, save);
  const battleKey = mapKeyOnLevel(level.id);
  const battleKeyUnclaimed = Boolean(battleKey && !isMapKeyClaimed(save, battleKey));
  const baseTotalHp = level.foes.reduce((a, f) => a + f.hp, 0);
  const totalHp = Math.round(baseTotalHp * activeWager.foeHpScale);
  const displayHearts =
    level.rules.hearts === 0 ? 0 : level.rules.hearts + (tailwindOn ? FRIENDLY_TAILWIND.extraHearts : 0);
  const displayTimer = level.rules.timer
    ? Math.round(level.rules.timer * (tailwindOn ? FRIENDLY_TAILWIND.timerScale : 1))
    : undefined;
  const displayMoves = level.rules.moves
    ? Math.round(level.rules.moves * (tailwindOn ? FRIENDLY_TAILWIND.moveScale : 1))
    : undefined;
  const displayLevel = tailwindOn
    ? { ...level, rules: { ...level.rules, timer: displayTimer, moves: displayMoves } }
    : level;
  const texts = starGoals(displayLevel, foe.name);
  const goals = starRewards(level).map((reward, i) => ({ star: i + 1, text: texts[i], reward }));
  const charms = equippedCharms(save);
  const slots = charmSlots(save);
  const builds = weaponBuilds(save);
  const beltSlots = useMemo(() => buildBeltSlotDescriptors(save), [save]);
  const beltSynergyLinks = useMemo(() => summarizeBeltSynergiesWithOrder(charms), [charms]);
  const evolutionsOn = gearOn && loadout.features.has('evolutions');
  const armedWeaponEvos = useMemo(
    () =>
      charms
        .map(wId => {
          const evoId = loadout.equippedEvolutions[wId] ?? equippedEvolutionOf(save, wId);
          const def = evoId ? getWeaponEvolution(evoId) : undefined;
          const weapon = getArmoryWeapon(wId, builds);
          return def && weapon ? { weapon, evolution: def } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [charms, loadout.equippedEvolutions, save, builds]
  );
  const handleSelectEvolution = (weaponId: string, evoId: string) => {
    if (onSelectEvolution) {
      onSelectEvolution(weaponId, evoId);
    } else if (onApplyLoadout) {
      onApplyLoadout(equipWeaponEvolution(save, weaponId, evoId));
    }
  };
  const fighter = getFighter(save.selectedFighter);
  const charmsFull = charms.length >= slots;
  const practice = !!level.rules.sandbox;
  const effectiveAttributes: readonly AttributeName[] = practice
    ? resolvePracticeLevel(level, save).rules.attributes
    : level.rules.attributes;
  const totalEarnedStars = Object.values(save.stars).reduce((a, b) => a + b, 0);

  const dismissTransient = spotlight?.dismissTransient;
  const triggerTour = spotlight?.triggerTour;
  const seenIds = spotlight?.persisted.seenIds;

  // Dismiss any preview spotlight cleanly if the sheet begins closing (Fight!, ✕, backdrop, Camp)
  useEffect(() => {
    if (closing) {
      dismissTransient?.();
    }
  }, [closing, dismissTransient]);

  // Smart-gated Level Preview & Starfall Cauldron spotlights
  useEffect(() => {
    if (!triggerTour || !seenIds || closing || lock || practice || totalEarnedStars < 1) return;
    if (!deferCharmLesson && !seenIds.includes('adv_level_preview')) {
      const t = setTimeout(() => {
        triggerTour('adv_level_preview', { speaker: save.selectedFighter });
      }, 360);
      return () => clearTimeout(t);
    }
    if (cauldronAvailable && !tailwindOn && save.coins >= 50 && !seenIds.includes('adv_cauldron_wager')) {
      const t = setTimeout(() => {
        triggerTour('adv_cauldron_wager', { speaker: save.selectedFighter });
      }, 360);
      return () => clearTimeout(t);
    }
  }, [triggerTour, seenIds, closing, lock, practice, totalEarnedStars, deferCharmLesson, cauldronAvailable, tailwindOn, save.coins, save.selectedFighter]);
  const trialFighter = isFighterTrial(level) ? FIGHTERS.find(f => f.signature === level.introduces) : undefined;
  const hasWeaponChoices =
    save.armory.length > slots ||
    (save.armory.length > charms.length && charms.length < slots);
  const showPassives = gearOn && shouldShowPassiveHud(level, save);
  // Progressive disclosure: hide Weapon Belt tab completely until player actually has choices to make (or an unequipped weapon with a free slot)
  const hasLoadoutTab =
    gearOn &&
    (hasWeaponChoices || save.unlockedFighters.length > 1);
  const effectiveTab: PreviewTab = hasLoadoutTab ? activeTab : 'briefing';

  const armoryWeapons = useMemo(
    () =>
      save.armory
        .map(id => getArmoryWeapon(id, builds))
        .filter((w): w is NonNullable<typeof w> => Boolean(w)),
    [save.armory, builds]
  );

  const filteredArmoryMatches = useMemo(() => {
    if (selectedSynergies.length === 0) {
      return armoryWeapons.map(weapon => ({ weapon, baseMatches: true, matchingEvoIds: [] as string[] }));
    }
    return filterAndSortArmoryDetailed(save, {
      quick: 'all',
      synergyFilters: selectedSynergies,
      synergyMatchMode,
      query: '',
      sort: 'shelves',
    });
  }, [armoryWeapons, save, selectedSynergies, synergyMatchMode]);

  const filteredCarouselWeapons = useMemo(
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
  };

  const understudyIdx = charms.indexOf(UNDERSTUDY_ID);
  const understudyTarget = understudyIdx > 0 ? getArmoryWeapon(charms[understudyIdx - 1], builds) : null;

  const applySaveFallback = (nextSave: AdventureSave) => {
    if (onApplyLoadout) {
      onApplyLoadout(nextSave);
      return;
    }
    if (nextSave.selectedFighter !== save.selectedFighter) {
      onSelectFighter(nextSave.selectedFighter);
    }
    const desired = nextSave.charms;
    // Remove charms not in desired, then equip desired in order
    for (const oldId of charms) {
      if (!desired.includes(oldId)) onSelectCharm(oldId);
    }
    for (const newId of desired) {
      if (!charms.includes(newId)) onSelectCharm(newId);
    }
  };

  const handleReorder = useCallback(
    (from: number, to: number) => {
      if (to < 0 || to >= charms.length || from === to) return;
      sfx('click');
      if (onReorderCharm) {
        onReorderCharm(from, to);
      } else if (onApplyLoadout) {
        onApplyLoadout(reorderCharmSlots(save, from, to));
      }
      setSelectedSlot(to);
    },
    [charms.length, onApplyLoadout, onReorderCharm, save]
  );

  const canDragReorder = charms.length > 1 && Boolean(onReorderCharm || onApplyLoadout);
  const beltDrag = useDeclarativeBeltDrag({
    unlockedCount: charms.length,
    enabled: canDragReorder,
    onReorder: handleReorder,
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

  const handleToggleEquipFocused = (id: string) => {
    const isEq = charms.includes(id);
    if (!isEq && charmsFull) {
      sfx('back');
      return;
    }
    if (!isEq) {
      if (typeof band?.previewWeaponJoin === 'function') {
        band.previewWeaponJoin(id, weaponLevel(save, id));
      } else if (typeof band?.audition === 'function') {
        band.audition(id);
      }
    } else if (isEq) {
      sfx('back');
    }
    onSelectCharm(id);
    if (isEq) {
      setSelectedSlot(null);
    }
  };

  const handleSwapIntoSlot = (slotIdx: number, newWeaponId: string) => {
    const oldId = charms[slotIdx];
    if (!oldId || oldId === newWeaponId || charms.includes(newWeaponId)) return;
    if (typeof band?.previewWeaponJoin === 'function') {
      band.previewWeaponJoin(newWeaponId, weaponLevel(save, newWeaponId));
    } else if (typeof band?.audition === 'function') {
      band.audition(newWeaponId);
    }
    const nextCharms = [...charms];
    nextCharms[slotIdx] = newWeaponId;
    applySaveFallback({ ...save, charms: nextCharms });
    setFocusCharm(newWeaponId);
    setSelectedSlot(slotIdx);
  };

  const handleCarouselPress = (id: string) => {
    const now = Date.now();
    const isDoubleTap =
      lastCharmTapRef.current !== null &&
      lastCharmTapRef.current.id === id &&
      now - lastCharmTapRef.current.at <= DOUBLE_TAP_MS;

    setCharmTapCounts(prev => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
    setLockedSlotTip(null);
    setFocusCharm(id);
    const eqIdx = charms.indexOf(id);
    setSelectedSlot(eqIdx >= 0 ? eqIdx : null);

    if (isDoubleTap) {
      lastCharmTapRef.current = null;
      handleToggleEquipFocused(id);
    } else {
      lastCharmTapRef.current = { id, at: now };
      sfx('click');
    }
  };

  /** Single focused weapon for Weapon Belt's canonical WeaponExplainer (never stacks 6!) */
  const singleFocusedId = focusCharm ?? charms[0] ?? armoryWeapons[0]?.id ?? null;
  const singleFocusedWeapon = singleFocusedId ? getArmoryWeapon(singleFocusedId, builds) : undefined;
  const focusedSlotIdx = singleFocusedWeapon ? charms.indexOf(singleFocusedWeapon.id) : -1;
  const focusedIsEquipped = focusedSlotIdx >= 0;

  const explainerOpacity = useSharedValue(1);
  const explainerLift = useSharedValue(0);
  const prevExplainerIdRef = useRef<string | null>(singleFocusedId);

  useEffect(() => {
    if (!singleFocusedId) {
      prevExplainerIdRef.current = null;
      return;
    }
    if (prevExplainerIdRef.current !== null && prevExplainerIdRef.current !== singleFocusedId) {
      if (reduced) {
        explainerOpacity.value = 0.72;
        explainerOpacity.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
        explainerLift.value = 0;
      } else {
        explainerOpacity.value = 0.25;
        explainerLift.value = 4;
        explainerOpacity.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
        explainerLift.value = withTiming(0, { duration: MS.feedback, easing: EASE.ui });
      }
    }
    prevExplainerIdRef.current = singleFocusedId;
  }, [singleFocusedId, reduced, explainerOpacity, explainerLift]);

  useEffect(
    () => () => {
      cancelAnimation(explainerOpacity);
      cancelAnimation(explainerLift);
    },
    [explainerOpacity, explainerLift]
  );

  const explainerAnimStyle = useAnimatedStyle(() => ({
    opacity: explainerOpacity.value,
    transform: [{ translateY: explainerLift.value }],
  }));

  const foeTaunt = level.foes[level.foes.length - 1].taunt;
  const headerScoresBtn =
    !practice && mapAndCampOpen && onOpenLeaderboard ? (
      <TouchableOpacity
        testID="preview-leaderboard-btn"
        onPress={() => {
          sfx('click');
          onOpenLeaderboard(adventureLeaderboardScope(level.id), undefined, undefined, { lockScope: true });
        }}
        style={[st.scoresBtn, isShortLandscape && st.scoresBtnCompact]}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={
          typeof localBestDpm === 'number' && localBestDpm > 0
            ? `View high scores for ${level.id}, your best ${localBestDpm.toLocaleString('en-US')} DPM`
            : `View high scores for ${level.id}`
        }
      >
        <Icon name="lorc/trophy" size={isShortLandscape ? 15 : 17} color="#92400E" noShadow />
      </TouchableOpacity>
    ) : null;

  const headerCloseBtn = (
    <TouchableOpacity
      testID="preview-close"
      onPress={onClose}
      style={[st.close, isShortLandscape && st.closeCompact]}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      accessibilityRole="button"
      accessibilityLabel="Close battle preview"
    >
      <Text style={st.closeText}>✕</Text>
    </TouchableOpacity>
  );

  const isLoadoutTab = effectiveTab === 'loadout';

  // Deduplication: when LessonCard explains the battle's signature threat, hazard, or Shading Surge,
  // suppress redundant copies below so the player reads each rule strictly once.
  const showsLessonCard = level.id !== '1-1' && !practice && !deferCharmLesson;
  const visibleFoePassives =
    level.id === '1-4'
      ? []
      : level.foes
          .map((f, i) => ({ key: i, fd: foeDisplay(f) }))
          .filter(({ fd }) => {
            if (!fd.ability) return false;
            if (showsLessonCard && mech.kind === 'threat') {
              if (level.foes.length === 1) return false;
              if (fd.name === foe.name || fd.name === mech.title) return false;
            }
            return true;
          });

  const rawHazards = level.rules.hazards;
  const visibleHazards = rawHazards
    ? {
        ...(rawHazards.timeBombs && !(showsLessonCard && level.introduces === 'time_bombs')
          ? { timeBombs: rawHazards.timeBombs }
          : {}),
        ...(rawHazards.snares && !(showsLessonCard && level.introduces === 'snares')
          ? { snares: rawHazards.snares }
          : {}),
      }
    : undefined;
  const hasVisibleHazards = Boolean(visibleHazards?.timeBombs || visibleHazards?.snares);
  const hazardsMergedIntoLesson = Boolean(
    rawHazards && (rawHazards.timeBombs || rawHazards.snares) && !hasVisibleHazards
  );
  const mergedHazardBadge = hazardsMergedIntoLesson
    ? rawHazards?.timeBombs
      ? `${rawHazards.timeBombs.seconds}s fuse · −1♥`
      : null
    : null;
  const suppressShadingSurgeNotice = showsLessonCard && level.introduces === 'attr_shading';

  // Veteran-aware Parry NEW badge: debuts cleanly on 1-6 (Timing) and 2-4 (Counter-Parry),
  // and immediately recognizes veteran saves so World 3–5 bosses never stick on NEW.
  const isParryNew = parrySpec
    ? parrySpec.counter.kind === 'any'
      ? !save.seenMechanics.includes('set_parry') &&
        !save.seenCoachMarks.includes('parry_first_windup') &&
        (save.plays['1-6'] ?? 0) === 0 &&
        (save.stars['1-6'] ?? 0) === 0 &&
        (level.id === '1-6' || totalEarnedStars < 18)
      : !save.seenMechanics.includes('counter_parry') &&
        !save.seenCoachMarks.includes('counter_parry_first') &&
        (save.plays['2-4'] ?? 0) === 0 &&
        (save.stars['2-4'] ?? 0) === 0 &&
        (level.id === '2-4' || totalEarnedStars < 45)
    : false;

  return (
    <>
      <BattleBriefingHeader
        biomeSky={biome.colors.sky}
        biomeInk={biome.colors.ink}
        eyebrow={`${level.id}${level.isBoss ? ' · BOSS' : ''}`}
        title={level.foes.length > 1 ? `vs ${level.foes.length} Waves` : formatVsFoe(foe.name, practice)}
        foe={foe}
        foeTone={level.isBoss ? 'boss' : level.branchOf && !practice ? 'elite' : practice ? 'practice' : 'normal'}
        foeMood={level.isBoss ? 'enraged' : practice ? 'idle' : 'menacing'}
        foeCue={foeCue}
        hpBadgeText={!practice && !accuracy ? `${totalHp.toLocaleString('en-US')} HP` : null}
        subtitleTag={practice ? 'NO STARS · NO CLOCK · NO PRESSURE' : accuracy ? biome.name : null}
        subtitleStyle={practice ? 'practice' : 'muted'}
        taunt={isShortLandscape || isLoadoutTab ? null : foeTaunt}
        headerRight={
          <>
            {headerScoresBtn}
            {headerCloseBtn}
          </>
        }
        compact={isLoadoutTab}
        compactLandscape={isShortLandscape}
      />

      {hasLoadoutTab && (
        <BattleBriefingTabs
          tabs={[
            { id: 'briefing', label: 'Briefing', icon: 'lorc/open-book', testID: 'preview-tab-briefing' },
            { id: 'loadout', label: `Weapon Belt (${charms.length}/${slots})`, icon: 'lorc/gems', testID: 'preview-tab-loadout' },
          ]}
          activeTab={effectiveTab}
          onSelectTab={setActiveTab}
          resetKey={`${level.id}-${initialTab}`}
          compactLandscape={isShortLandscape}
        />
      )}

      <ScrollView
        ref={previewScrollRef}
        style={BATTLE_BRIEFING_STYLES.bodyScroll}
        contentContainerStyle={[
          BATTLE_BRIEFING_STYLES.body,
          isShortLandscape && BATTLE_BRIEFING_STYLES.bodyCompactLandscape,
        ]}
        bounces={false}
      >
        {/* ═══════════════════════ BRIEFING TAB ═══════════════════════ */}
        {effectiveTab === 'briefing' && (
          <>
            {isShortLandscape && foeTaunt && (
              <View style={[BATTLE_BRIEFING_STYLES.bubble, BATTLE_BRIEFING_STYLES.bubbleInline]}>
                <Text style={[BATTLE_BRIEFING_STYLES.bubbleText, { fontSize: scaleText(12.5, textScale) }]}>“{foeTaunt}”</Text>
              </View>
            )}
            {level.id === '1-1' ? (
              best === 0 ? (
                <CompanionBubble
                  testID="preview-coach"
                  character={fighter.name}
                  mood="victory"
                  text={`${companionVoice(fighter.name).hello} ${foe.name} has a Star. I’ll show you how to win it back!`}
                />
              ) : null
            ) : practice ? null : deferCharmLesson ? (
              level.id === '1-4' ? (
                <SpotlightTarget id="preview:lesson" enabled={!deferCharmLesson} scrollRef={previewScrollRef}>
                  <View style={st.geckoCallout} testID="preview-lesson">
                    <View style={st.geckoCalloutInner} testID="preview-gecko-callout">
                      <Icon name="caro-asercion/barn-owl" size={18} color={INK} />
                      <Text style={st.geckoCalloutText}>
                        Watch out! Sunny Gecko flips 1 card face-down every 3 matches — make any match to flip it back!
                      </Text>
                    </View>
                  </View>
                </SpotlightTarget>
              ) : null
            ) : (
              <>
                <SpotlightTarget id="preview:lesson" scrollRef={previewScrollRef}>
                  <LessonCard
                    mech={mech}
                    isNew={isNew}
                    onMore={() => onShowMechanic(level.introduces)}
                    onOpenCamp={onOpenCamp}
                    mergedHazardBadge={mergedHazardBadge}
                    hazardsMergedTestID={hazardsMergedIntoLesson ? 'preview-hazards' : undefined}
                  />
                </SpotlightTarget>
                {level.id === '1-4' && (
                  <View style={st.geckoCallout} testID="preview-gecko-callout">
                    <Icon name="caro-asercion/barn-owl" size={18} color={INK} />
                    <Text style={st.geckoCalloutText}>
                      Watch out! Sunny Gecko flips 1 card face-down every 3 matches — make any match to flip it back!
                    </Text>
                  </View>
                )}
              </>
            )}

            {trialFighter && save.unlockedFighters.includes(trialFighter.name) && save.selectedFighter !== trialFighter.name && (
              <View testID="preview-trial-fighter-nudge" style={st.trialNudge}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={st.evoName}>Built for {trialFighter.name}</Text>
                  <Text style={st.evoHintSub}>This bonus battle showcases {trialFighter.name}’s two abilities.</Text>
                </View>
                <Btn small testID="preview-switch-trial-fighter" label={`Switch to ${trialFighter.name}`} onPress={() => onSelectFighter(trialFighter.name)} />
              </View>
            )}

            <BattleRulesStrip
              primaryIcon={practice ? 'lorc/stopwatch' : timed ? 'lorc/stopwatch' : 'lorc/archery-target'}
              primaryText={
                practice
                  ? 'No clock'
                  : accuracy
                    ? '5 Matches'
                    : timed
                      ? `${displayTimer}s`
                      : `${displayMoves} Matches`
              }
              heartsText={
                practice
                  ? 'Hearts refill automatically'
                  : displayHearts === 0
                    ? "Your Hearts: Can't lose"
                    : `Your Hearts: ${displayHearts} (refill each battle)`
              }
              attributes={effectiveAttributes}
            />

            {visibleFoePassives.map(({ key, fd }) => (
              <View key={key} style={st.foePassiveRow}>
                <Icon name="lorc/crossed-swords" size={14} color="#991B1B" noShadow />
                <Text style={st.foePassiveText}>
                  <Text style={st.foePassiveLabel}>
                    {level.foes.length > 1 ? `${fd.name}: ` : 'Foe Passive: '}
                  </Text>
                  {fd.ability}
                </Text>
              </View>
            ))}

            {parrySpec ? (
              <ParryPreviewCard spec={parrySpec} isNew={isParryNew} testID="preview-parry" />
            ) : null}

            {hasVisibleHazards && visibleHazards && <HazardNotices hazards={visibleHazards} />}
            {level.rules.shadingSurge && !suppressShadingSurgeNotice && <ShadingSurgeNotice />}

            {battleKeyUnclaimed && (
              <View style={st.keyStakesBanner} testID="preview-key-stakes">
                <GoldenKeyArt size={20} dimmed={false} />
                <Text style={st.keyStakesText}>Win this battle to claim a Golden Key and free a new friend!</Text>
              </View>
            )}

            {practice && (
              <View style={st.practiceBox} testID="preview-practice">
                <Text style={st.practiceTitle}>Practice Arena — No pressure</Text>
                <Text style={st.abilityText}>
                  No clock, no losing, and nothing at stake. Try out your weapons and practice making matches as long as you like.
                </Text>
              </View>
            )}

            {/* Star goals: clear, scannable checklist with zero filler hints */}
            {!practice && <BattleGoalsHeader title="STAR GOALS" />}
            <View style={{ gap: 5 }}>
              {!practice && goals.map(g => {
                const done = best >= g.star;
                const unlocks = describeRewardUnlocks(g.reward, save);
                const showKeyPill = battleKeyUnclaimed && g.star === 1;
                const showBonusRow = save.coinsUnlocked || unlocks.length > 0 || showKeyPill;
                return (
                  <BattleGoalCard
                    key={g.star}
                    done={done}
                    leading={<StarRow stars={g.star} max={g.star} size={15} />}
                    text={g.text}
                    trailing={done ? <Text style={st.doneMark}>✓</Text> : undefined}
                    footer={
                      showBonusRow ? (
                        <>
                          {showKeyPill && (
                            <View style={st.keyRewardPill} testID="preview-key-reward-pill">
                              <GoldenKeyArt size={14} dimmed={false} />
                              <Text style={st.keyRewardPillText}>Golden Key (Free a Friend!)</Text>
                            </View>
                          )}
                          {save.coinsUnlocked && (
                            <View style={[st.coinChip, done && st.chipDone]}>
                              <Icon name="lorc/crown-coin" size={14} color={done ? TONE.spent : TONE.coin} />
                              <Text style={[st.coinChipText, done && { color: TONE.spent }]}>{g.reward.coins}</Text>
                            </View>
                          )}
                          {unlocks.map((unlock, k) =>
                            done ? (
                              <View key={k} style={[st.unlockChip, st.chipDone]}>
                                <UnlockableAvatar display={unlock} size={20} fighterMood="idle" iconSize={16} iconColor={TONE.spent} interactive />
                                <Text style={[st.unlockText, { color: TONE.spent }]} numberOfLines={1}>{unlock.revealed}</Text>
                              </View>
                            ) : (
                              <View key={k} style={st.unlockChip}>
                                <Silhouette icon={unlock.icon} size={14} />
                                <Text style={st.unlockText}>{unlock.secret}</Text>
                              </View>
                            )
                          )}
                        </>
                      ) : undefined
                    }
                  />
                );
              })}
            </View>

            {/* Friendly Tailwind — warm, zero-shame relief after 2+ consecutive losses */}
            {tailwindOffered && (
              <View style={[st.reliefCard, tailwindOn && st.reliefCardOn]} testID="preview-tailwind-card">
                <View style={st.reliefHeader}>
                  <View style={st.reliefIcon}>
                    <Icon name="lorc/feather" size={18} color={INK} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.reliefEyebrow}>FRIENDLY TAILWIND · {lossStreak} TRIES</Text>
                    <Text style={st.reliefTitle}>Take a gentle breeze to push past</Text>
                  </View>
                  <TouchableOpacity
                    testID="preview-tailwind-toggle"
                    onPress={handleToggleTailwind}
                    style={[st.tailwindPill, tailwindOn && st.tailwindPillOn]}
                    activeOpacity={0.85}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: tailwindOn }}
                    accessibilityLabel={`Friendly Tailwind ${tailwindOn ? 'on' : 'off'}`}
                  >
                    <Text style={[st.tailwindPillText, tailwindOn && st.tailwindPillTextOn]}>
                      {tailwindOn ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>
                <Text style={st.reliefDesc}>
                  +{FRIENDLY_TAILWIND.extraHearts} ♥ · +20% {timed ? 'clock' : 'matches'}
                  {parrySpec ? ' · 25% slower Parries' : ''}.{' '}
                  {TAILWIND_STAR_CAP === 1
                    ? 'Earns ★ to open the road ahead (★★ & ★★★ stay full strength).'
                    : 'Full stars eligible.'}
                </Text>
                {stuckNudgeActive && (
                  <Text style={st.reliefNudge} testID="preview-stuck-nudge">
                    Stuck nudge ready: 1 card softly glows after 25s quiet.
                  </Text>
                )}
              </View>
            )}

            {/* Starfall Cauldron — optional World 2+ upward coin wager */}
            {cauldronAvailable && !tailwindOn && (
              <SpotlightTarget id="preview:cauldron" scrollRef={previewScrollRef}>
              <View style={st.cauldronBox} testID="preview-cauldron">
                <View style={st.cauldronHead}>
                  <Icon name="lorc/campfire" size={16} color={INK} />
                  <Text style={st.cauldronTitle}>STARFALL CAULDRON</Text>
                  <Text style={st.cauldronPurse}>{save.coins}¢</Text>
                </View>
                <View style={st.wagerRow}>
                  {CAULDRON_WAGERS.map(w => {
                    const selected = activeWagerTier === w.tier;
                    const affordable = w.tier === 0 || canAffordCauldronWager(save, w.tier);
                    return (
                      <TouchableOpacity
                        key={w.tier}
                        testID={`preview-wager-${w.tier}`}
                        onPress={() => handleSelectWager(w.tier)}
                        disabled={!affordable}
                        style={[
                          st.wagerBtn,
                          selected && st.wagerBtnSel,
                          !affordable && st.wagerBtnDisabled,
                        ]}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityState={{ selected, disabled: !affordable }}
                        accessibilityLabel={`${w.label}${w.stakeCoins > 0 ? ` (${w.stakeCoins} coins)` : ''}`}
                      >
                        <Text style={[st.wagerBtnTitle, selected && st.wagerBtnTitleSel]}>
                          {w.tier === 0 ? '0' : `+${w.tier}`} · {w.label.replace(' Wager', '')}
                        </Text>
                        <Text style={st.wagerBtnSub}>
                          {w.stakeCoins === 0 ? '1.0× coins' : affordable ? `${w.stakeCoins}¢ → ${w.coinMultiplier}×` : `Need ${w.stakeCoins}¢`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={st.cauldronSummary} testID="preview-wager-summary">{activeWager.summary}</Text>
              </View>
              </SpotlightTarget>
            )}

            {/* While player has <=3 weapons (no swap choices yet): calm static auto-equipped weapons strip */}
            {gearOn && save.armory.length > 0 && !hasLoadoutTab && (
              <View style={st.bringingCard} testID="preview-bringing">
                <Text style={st.bringingLabel}>YOUR WEAPONS (AUTO-EQUIPPED)</Text>
                <View style={st.bringing}>
                  {charms.map(id => {
                    const w = getArmoryWeapon(id, builds);
                    return w ? (
                      <View key={id} style={st.bringingItem}>
                        <WeaponAvatar weapon={w} size={24} />
                        <Text style={st.bringingName} numberOfLines={1}>{w.name}</Text>
                      </View>
                    ) : null;
                  })}
                </View>
                <Text style={st.bringingHint}>Weapons trigger automatically when you match.</Text>
              </View>
            )}

            {/* Compact 1-row Weapon Belt summary card on Briefing (only when choices exist) */}
            {hasLoadoutTab && (
              <BattleLoadoutSummaryCard
                fighter={fighter.name}
                scalingPassive={activeScalingPassiveFor(save, fighter.name)}
                showPassives={showPassives}
                onOpenLoadout={() => setActiveTab('loadout')}
                slots={
                  save.armory.length > 0
                    ? beltSlots
                        .filter(desc => desc.unlocked)
                        .map(desc => {
                          const i = desc.index;
                          const id = charms[i];
                          const w = id ? getArmoryWeapon(id, builds) : undefined;
                          return {
                            key: i,
                            testID: `preview-slot-${i}`,
                            weapon: w,
                            onPress: w
                              ? () => {
                                  sfx('click');
                                  setFocusCharm(id);
                                  setSelectedSlot(i);
                                  setActiveTab('loadout');
                                }
                              : () => setActiveTab('loadout'),
                          };
                        })
                    : []
                }
                synergies={beltSynergyLinks}
                showEvolutionStatus={evolutionsOn && (beltSynergyLinks.length > 0 || armedWeaponEvos.length > 0)}
                armedEvoCount={armedWeaponEvos.length}
              />
            )}
          </>
        )}

        {/* ═══════════════════════ WEAPON BELT TAB ═══════════════════════ */}
        {effectiveTab === 'loadout' && gearOn && (
          <View style={{ gap: 12 }} testID="preview-loadout-pane">
            {(save.unlockedFighters.length > 1 || save.seenMechanics.includes('skill_tree') || Object.keys(save.skillNodes).length > 0) && (
              <>
                <Text style={st.section}>FIGHTER</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 2, paddingTop: 4 }}>
                  {FIGHTERS.filter(f => save.unlockedFighters.includes(f.name)).map(f => {
                    const selected = f.name === save.selectedFighter;
                    const rec = level.recommended?.includes(f.name);
                    const spent = fighterStarsSpent(save, f.name);
                    return (
                      <TactileSpringPressable
                        key={f.name}
                        testID={`preview-fighter-${f.name}`}
                        onPress={() => onSelectFighter(f.name)}
                        pressScale={BTN_PRESS.scale}
                        style={[st.fighter, selected && st.fighterSel]}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <FighterAvatar
                          character={f.name}
                          size={42}
                          mood={selected ? 'anticipation' : 'idle'}
                          reaction={selected ? { type: 'entrance', id: 1 } : null}
                          animate={selected}
                        />
                        <Text style={st.fighterName} numberOfLines={1}>{f.name}</Text>
                        <View style={st.passiveIcons}>
                          {f.passives.map(id => <Icon key={id} name={getPassive(id).icon} size={12} color={INK} />)}
                          {spent > 0 && <Text style={st.fighterLvl}>{spent}★</Text>}
                        </View>
                        {rec && <View style={st.rec}><Text style={st.recText}>STRONG</Text></View>}
                      </TactileSpringPressable>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {showPassives && (() => {
              const activeStance = getScalingPassive(activeScalingPassiveFor(save, fighter.name));
              const passiveSummary = [
                ...fighter.passives.map(id => getPassive(id).name),
                ...(activeStance ? [activeStance.name] : []),
              ].join(' · ');
              return (
                <View style={st.abilitiesWrap} testID="preview-passives">
                  <TouchableOpacity
                    testID="preview-passives-toggle"
                    onPress={() => {
                      sfx('click');
                      setAbilitiesExpanded(v => !v);
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: abilitiesExpanded }}
                    accessibilityLabel={`${fighter.name} abilities: ${passiveSummary}`}
                    style={st.abilitiesSummaryRow}
                  >
                    <View style={st.abilitiesSummaryLeft}>
                      {fighter.passives.map(id => (
                        <Icon key={id} name={getPassive(id).icon} size={13} color={INK} noShadow />
                      ))}
                      <Text style={st.abilitiesSummaryText} numberOfLines={1}>
                        {passiveSummary}
                      </Text>
                    </View>
                    <Text style={st.abilitiesSummaryCaret}>
                      {abilitiesExpanded ? 'Hide ▴' : 'Details ▾'}
                    </Text>
                  </TouchableOpacity>
                  {abilitiesExpanded && (
                    <FighterPassivesList
                      fighter={fighter.name}
                      scalingPassive={activeScalingPassiveFor(save, fighter.name)}
                      compact
                    />
                  )}
                </View>
              );
            })()}

            {save.armory.length > 0 && (
              <>
                <View style={st.beltHeaderRow}>
                  <Text style={[st.section, { marginTop: 0 }]}>
                    WEAPON BELT <Text style={st.sectionHint}>{charms.length}/{slots}</Text>
                  </Text>
                </View>

                {/* Weapon Belt slots (locked future milestones hidden until relevant) */}
                <View style={st.slotRow} testID="preview-charm-slots">
                  {beltSlots.map(desc => {
                    if (!desc.unlocked) {
                      return (
                        <TouchableOpacity
                          key={`locked-${desc.slotNumber}`}
                          testID={`preview-slot-locked-${desc.slotNumber}`}
                          onPress={() => setLockedSlotTip(prev => (prev?.slotNumber === desc.slotNumber ? null : desc))}
                          activeOpacity={0.85}
                          accessibilityRole="button"
                          accessibilityLabel={`Locked weapon slot: ${desc.tooltip}`}
                          style={[
                            st.slot,
                            st.slotLockedGhost,
                            lockedSlotTip?.slotNumber === desc.slotNumber && st.slotLockedGhostActive,
                          ]}
                        >
                          <Icon name="lorc/padlock" size={12} color="#78716C" noShadow />
                          <Text style={st.slotLockedLabel} numberOfLines={1}>{desc.badgeLabel}</Text>
                        </TouchableOpacity>
                      );
                    }
                    const i = desc.index;
                    const id = charms[i];
                    const w = id ? getArmoryWeapon(id, builds) : undefined;
                    const hasEvo = Boolean(id && evolutionsOn && (loadout.equippedEvolutions[id] ?? equippedEvolutionOf(save, id)));
                    const isInspected = Boolean(id && (singleFocusedId === id || selectedSlot === i));
                    return (
                      <DraggableBeltSlot
                        key={i}
                        index={i}
                        hasWeapon={Boolean(w)}
                        enabled={canDragReorder}
                        unlockedCount={charms.length}
                        dragController={beltDrag}
                        dropRingTestID={`preview-slot-drop-ring-${i}`}
                      >
                        {w ? (
                          <TouchableOpacity
                            testID={`preview-slot-${i}`}
                            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                            onPress={() => {
                              sfx('click');
                              setLockedSlotTip(null);
                              setFocusCharm(id);
                              setSelectedSlot(i);
                            }}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isInspected }}
                            style={[
                              st.slot,
                              st.slotEquippedBase,
                              isInspected && st.slotSelected,
                            ]}
                            accessibilityLabel={`${w.name}, equipped. Tap to inspect${canDragReorder ? ', or drag sideways to reorder' : ''}`}
                          >
                            <WeaponAvatar weapon={w} size={28} />
                            {hasEvo && (
                              <View style={st.slotEvoDot}>
                                <Icon name="lorc/crystal-shine" size={9} color="#7C3AED" noShadow />
                              </View>
                            )}
                          </TouchableOpacity>
                        ) : (
                          <View testID={`preview-slot-${i}`} style={st.slot}><Text style={st.slotEmpty}>+</Text></View>
                        )}
                      </DraggableBeltSlot>
                    );
                  })}
                </View>

                <WeaponBeltBanners
                  testIdPrefix="preview"
                  lockedSlotTip={lockedSlotTip}
                  workshopUnlocked={Boolean(save.workshopUnlocked)}
                  onOpenWorkshop={onOpenCamp ? () => onOpenCamp('workshop') : undefined}
                  understudyIdx={understudyIdx}
                  understudyTargetName={understudyTarget?.name}
                  understudyWarningText="Understudy is first on your belt — tap it and press ▶ below to move right and copy!"
                  understudyLinkText={understudyTarget ? `Understudy ← copies ${understudyTarget.name}` : undefined}
                  previewUnderstudyText={previewUnderstudyText}
                />

                <View style={st.carouselMetaRow}>
                  <Text style={st.carouselCount}>
                    {selectedSynergies.length > 0
                      ? `${filteredCarouselWeapons.length} of ${armoryWeapons.length} weapon${armoryWeapons.length === 1 ? '' : 's'} match`
                      : `${armoryWeapons.length} weapon${armoryWeapons.length === 1 ? '' : 's'} unlocked`}
                  </Text>
                  <Text style={st.carouselHint} numberOfLines={1}>Tap to view · 2× tap to equip</Text>
                </View>

                {save.armory.length >= 6 && (
                  <View style={st.synergyFilterWrap} testID="preview-synergy-filters">
                    <SynergyFilterBar
                      testIdPrefix="preview"
                      selectedSynergies={selectedSynergies}
                      expandedTraitGroups={expandedTraitGroups}
                      synergyMatchMode={synergyMatchMode}
                      onToggleGroup={groupId => setSelectedSynergies(prev => toggleSynergyFilterGroup(prev, groupId))}
                      onSelectGroupAll={groupId => setSelectedSynergies(prev => selectSynergyGroupAll(prev, groupId))}
                      onToggleSubAttr={attr => setSelectedSynergies(prev => toggleSynergySubAttr(prev, attr))}
                      onChangeMatchMode={setSynergyMatchMode}
                      onClear={() => setSelectedSynergies([])}
                    />
                  </View>
                )}

                {filteredCarouselWeapons.length === 0 ? (
                  <View style={st.emptyCarouselBox} testID="preview-synergy-empty">
                    <Text style={st.emptyCarouselText}>
                      No owned weapons match all selected Synergies yet.
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        sfx('click');
                        setSelectedSynergies([]);
                      }}
                      style={st.synergyClearChip}
                    >
                      <Text style={st.synergyClearText}>Clear Filters</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 6, paddingBottom: 6 }}>
                  {filteredCarouselWeapons.map(w => {
                    const id = w.id;
                    const slotIdx = charms.indexOf(id);
                    const isEquipped = slotIdx >= 0;
                    const isViewing = singleFocusedId === id;
                    const wLevel = weaponLevel(save, id);
                    const evoUnlockedCount = unlockedEvolutionsForWeapon(save, id).length;
                    const matchedEvoCount = filterMatchByWeapon.get(id)?.matchingEvoIds.size ?? 0;
                    return (
                      <TactileSpringPressable
                        key={id}
                        testID={`charm-${id}`}
                        onPress={() => handleCarouselPress(id)}
                        pressScale={BTN_PRESS.scale}
                        style={[
                          st.charm,
                          isEquipped && st.charmEquipped,
                          isViewing && st.charmViewing,
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isEquipped }}
                        accessibilityLabel={`${w.name}${isEquipped ? ', equipped' : ''}${isViewing ? ', viewing details' : ''}. Tap to inspect, double-tap to ${isEquipped ? 'unequip' : 'equip'}`}
                      >
                        {isEquipped && (
                          <View style={st.equippedBadge} testID={`charm-equipped-${id}`}>
                            <Text style={st.equippedBadgeText}>✓</Text>
                          </View>
                        )}
                        <WeaponAvatar weapon={w} size={34} triggerKey={charmTapCounts[id]} />
                        <Text style={[st.fighterName, { textAlign: 'center' }]} numberOfLines={2}>{w.name}{weaponLevelSuffix(wLevel)}</Text>
                        {evolutionsOn && evoUnlockedCount > 0 && (
                          <View style={st.evoPips}>
                            {Array.from({ length: evoUnlockedCount }, (_, pip) => (
                              <View key={pip} style={[st.evoPipDot, st.evoPipDotOn]} />
                            ))}
                          </View>
                        )}
                        {evolutionsOn && matchedEvoCount > 0 ? (
                          <View style={st.evoMatchCarouselTag} testID={`preview-evo-match-${id}`}>
                            <Icon name="lorc/crystal-shine" size={9} color={COLORS.canvasWhite} noShadow />
                            <Text style={st.evoMatchCarouselText} numberOfLines={1}>
                              {matchedEvoCount === 1 ? 'Evo Match' : `${matchedEvoCount} Evos`}
                            </Text>
                          </View>
                        ) : null}
                        {isViewing && (
                          <View style={st.viewingBar} testID={`charm-viewing-${id}`} />
                        )}
                      </TactileSpringPressable>
                    );
                  })}
                </ScrollView>
                )}

                {/* Single focused weapon Action Bar + canonical WeaponExplainer */}
                {singleFocusedWeapon && (
                  <View style={st.focusedWeaponShell} testID="preview-charm-guide">
                    <FocusedWeaponBar
                      testIdPrefix="preview"
                      weapon={singleFocusedWeapon}
                      charms={charms}
                      slots={slots}
                      builds={builds}
                      focusedSlotIdx={focusedSlotIdx}
                      focusedIsEquipped={focusedIsEquipped}
                      onToggleEquip={handleToggleEquipFocused}
                      onSwapIntoSlot={handleSwapIntoSlot}
                      onReorderSlot={charms.length > 1 && (onApplyLoadout || onReorderCharm) ? handleReorder : undefined}
                      beltFullNoteTestId="preview-belt-full-note"
                    />
                    <Animated.View style={explainerAnimStyle}>
                      <WeaponExplainer
                        key={singleFocusedWeapon.id}
                        weapon={singleFocusedWeapon}
                        build={builds[singleFocusedWeapon.id]}
                        evolutionMode={evolutionsOn ? 'select' : 'none'}
                        showEvolutionsWhenClosed
                        equippedEvolutionId={equippedEvolutionOf(save, singleFocusedWeapon.id)}
                        unlockedEvolutionIds={unlockedEvolutionsForWeapon(save, singleFocusedWeapon.id)}
                        beltSynergyIds={beltSynergyAttrSetWithOrder(charms, singleFocusedWeapon.id)}
                        mirroredWeapon={singleFocusedWeapon.id === UNDERSTUDY_ID && focusedIsEquipped ? understudyTarget : undefined}
                        highlightBaseMatch={Boolean(filterMatchByWeapon.get(singleFocusedWeapon.id)?.baseMatches)}
                        highlightedEvolutionIds={filterMatchByWeapon.get(singleFocusedWeapon.id)?.matchingEvoIds}
                        activeFilterAttrs={activeFilterAttrs}
                        onPressSynergyTag={save.armory.length >= 6 ? handlePressSynergyTag : undefined}
                        evolutionLabTier={save.upgrades.evolution_lab ?? 0}
                        saveContext={save}
                        onSelectEvolution={handleSelectEvolution}
                        onJumpToBounty={save.bountiesUnlocked ? onJumpToBounty : undefined}
                        defaultOpen={false}
                      />
                    </Animated.View>
                  </View>
                )}
              </>
            )}

            {/* Belt Synergy & Equipped Per-Weapon Evolutions summary strip */}
            {(beltSynergyLinks.length > 0 || (evolutionsOn && (save.unlockedWeaponEvolutions?.length ?? 0) > 0)) && (
              <View style={st.evoBox} testID="preview-evolutions">
                {beltSynergyLinks.length > 0 && (
                  <View style={{ gap: 5 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Icon name="lorc/linked-rings" size={14} color="#0F766E" noShadow />
                      <Text style={st.evoHintTitle}>BELT SYNERGY LINKS</Text>
                    </View>
                    <SynergySummaryChips links={beltSynergyLinks} />
                  </View>
                )}
                {evolutionsOn && (save.unlockedWeaponEvolutions?.length ?? 0) > 0 && (
                  <View style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Icon name="lorc/crystal-shine" size={15} color={TONE.combo} noShadow />
                      <Text style={st.evoHintTitle}>
                        {armedWeaponEvos.length > 0
                          ? `${armedWeaponEvos.length} armed evolution${armedWeaponEvos.length === 1 ? '' : 's'} (tap to switch)`
                          : 'No evolution armed on current belt'}
                      </Text>
                    </View>
                    {armedWeaponEvos.length > 0 ? (
                      <View style={st.armedEvoStrip}>
                        {armedWeaponEvos.map(({ weapon, evolution }) => (
                          <WeaponEvolutionChip
                            key={evolution.id}
                            weapon={weapon}
                            evolution={evolution}
                            labTier={loadout.evolutionLabTier}
                            colorblind={colorblind}
                            onPress={() => setFocusCharm(weapon.id)}
                            testID={`preview-evo-${evolution.id}`}
                          />
                        ))}
                      </View>
                    ) : (
                      <Text style={[st.evoHintSub, { fontSize: scaleText(11, textScale) }]}>
                        Equip a weapon with an unlocked Evolution, or complete Weapon Bounties at Camp.
                      </Text>
                    )}
                  </View>
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <BattleBriefingFooter compactLandscape={isShortLandscape}>
        {lock ? (
          <View style={[st.locked, { flex: 1 }]}>
            <Icon name="lorc/padlock" size={18} color={INK} />
            <Text style={st.lockedText}>
              {lock.kind === 'previous'
                ? 'Earn a Star on the previous battle to unlock.'
                : lock.kind === 'branch'
                  ? `${isFighterTrial(level) ? 'Bonus battle' : 'Secret path'}. Earn ${'★'.repeat(lock.need)} on ${formatBattleShort(lock.parentId)} to open it.`
                  : `Need ${lock.need} ★ total to enter ${biome.name} (you have ${lock.have}).`}
            </Text>
          </View>
        ) : (
          <>
            {onTestLoadout && !practice && (
              <Btn
                testID="preview-test-loadout"
                small={isShortLandscape}
                variant="secondary"
                label="Practice"
                icon="lorc/target-dummy"
                onPress={onTestLoadout}
                style={{ flex: 1 }}
              />
            )}
            <SpotlightTarget id="preview:play-btn" style={{ flex: 2.3 }}>
              <Btn
                testID="preview-play"
                small={isShortLandscape}
                label={practice ? 'Practice' : best > 0 ? 'Play again' : 'Fight!'}
                icon={practice ? 'lorc/target-dummy' : 'lorc/crossed-swords'}
                onPress={() => {
                  spotlight?.notifyTargetActivated('preview:play-btn');
                  onPlay(level);
                }}
              />
            </SpotlightTarget>
          </>
        )}
      </BattleBriefingFooter>
    </>
  );
};

const WHITE_FILL_ICONS = new Set<string>([
  'darkzaitzev/chameleon-glyph',
  'sparker/bear-face',
]);

const LessonIconGlyph: React.FC<{ name: MechanicDef['icon']; size: number; color?: string }> = ({
  name,
  size,
  color = '#1C1917',
}) => {
  if (WHITE_FILL_ICONS.has(name)) {
    return (
      <View
        style={{
          width: size + 4,
          height: size + 4,
          borderRadius: 4,
          backgroundColor: INK,
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Icon name={name} size={size} color={COLORS.canvasWhite} noShadow />
      </View>
    );
  }
  return <Icon name={name} size={size} color={color} noShadow />;
};

const quietLessonSummary = (mech: MechanicDef, mergedHazardBadge?: string | null): string => {
  if (mergedHazardBadge) return `${mergedHazardBadge} · ${mech.tagline}`;
  if (mech.demo?.type === 'icons' && mech.demo.items.length > 0) {
    return mech.demo.items.map(it => it.label).join(' · ');
  }
  return mech.tagline;
};

const LessonCard: React.FC<{
  mech: MechanicDef;
  isNew: boolean;
  onMore: () => void;
  onOpenCamp?: Props['onOpenCamp'];
  mergedHazardBadge?: string | null;
  hazardsMergedTestID?: string;
}> = ({ mech, isNew, onMore, onOpenCamp, mergedHazardBadge, hazardsMergedTestID }) => {
  const iconDemoItems = mech.demo?.type === 'icons' ? mech.demo.items : null;
  const isSetDemo = mech.demo?.type === 'set';

  // Returning player: whisper-quiet flat strip (zero border, zero alert chrome)
  if (!isNew) {
    const reminder = quietLessonSummary(mech, mergedHazardBadge);
    return (
      <View testID="preview-lesson" style={st.lessonQuiet}>
        <View style={st.lessonQuietRow}>
          <LessonIconGlyph name={mech.icon} size={14} color="#1C1917" />
          <View style={st.lessonQuietBody} testID={hazardsMergedTestID}>
            <Text style={st.lessonQuietText}>
              <Text style={st.lessonQuietTitle}>{mech.title}</Text>
              {reminder ? ` — ${reminder}` : ''}
            </Text>
          </View>
          <TouchableOpacity
            testID="preview-lesson-more"
            onPress={onMore}
            activeOpacity={0.75}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={`Read full guide for ${mech.title}`}
            style={st.lessonQuietMoreBtn}
          >
            <Text style={st.lessonMore}>Guide ›</Text>
          </TouchableOpacity>
        </View>
        {mech.camp && onOpenCamp && (
          <View style={st.lessonFooter}>
            <Btn testID="preview-lesson-camp" small variant="secondary" icon="lorc/campfire" label={mech.camp.label} onPress={() => onOpenCamp(mech.camp!.tab)} />
          </View>
        )}
      </View>
    );
  }

  // First encounter: warm storybook spotlight with visual icon chips or inviting "See example ›"
  const showVisualChipsOnly = Boolean(iconDemoItems && iconDemoItems.length >= 2);
  const moreLabel = isSetDemo ? 'See example ›' : 'How it works ›';

  return (
    <View
      testID="preview-lesson"
      style={st.lessonSpotlight}
      accessibilityLabel={`New mechanic: ${mech.title}. ${mech.tagline}`}
    >
      <View style={st.lessonTopRow}>
        <View style={st.lessonIconNew}>
          <LessonIconGlyph name={mech.icon} size={15} color="#1C1917" />
        </View>
        <View style={st.lessonTitleWrap}>
          <View testID="preview-lesson-new-tag" style={st.lessonNewPill}>
            <Text style={st.lessonNewPillText}>NEW</Text>
          </View>
          <Text style={st.lessonTitle}>{mech.title}</Text>
        </View>
        <TouchableOpacity
          testID="preview-lesson-more"
          onPress={onMore}
          activeOpacity={0.75}
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`Read full guide for ${mech.title}`}
          style={st.lessonMoreChip}
        >
          <Text style={st.lessonMore}>{moreLabel}</Text>
        </TouchableOpacity>
      </View>

      {showVisualChipsOnly && iconDemoItems ? (
        <View style={st.lessonChipRow} testID={hazardsMergedTestID}>
          {iconDemoItems.map((it, idx) => (
            <View key={idx} style={st.lessonChip}>
              <LessonIconGlyph name={it.icon} size={12} color={it.color ?? '#1C1917'} />
              <Text style={st.lessonChipText}>{it.label}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={st.lessonBodyStack}>
          <Text style={st.lessonText}>{mech.tagline}</Text>
          {iconDemoItems && iconDemoItems.length === 1 && (
            <View style={st.lessonChipRow} testID={hazardsMergedTestID}>
              <View style={st.lessonChip}>
                <LessonIconGlyph name={iconDemoItems[0].icon} size={12} color={iconDemoItems[0].color ?? '#1C1917'} />
                <Text style={st.lessonChipText}>{iconDemoItems[0].label}</Text>
              </View>
            </View>
          )}
          {mergedHazardBadge && (
            <View style={st.lessonChipRow} testID={hazardsMergedTestID}>
              <View style={st.lessonHazardChip}>
                <Icon name={mech.icon} size={12} color="#92400E" noShadow />
                <Text style={st.lessonHazardChipText}>{mergedHazardBadge}</Text>
              </View>
            </View>
          )}
        </View>
      )}

      {mech.camp && onOpenCamp && (
        <View style={st.lessonFooter}>
          <Btn testID="preview-lesson-camp" small variant="secondary" icon="lorc/campfire" label={mech.camp.label} onPress={() => onOpenCamp(mech.camp!.tab)} />
        </View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  layer: { zIndex: 100, elevation: 100 },
  backdrop: { position: 'absolute', backgroundColor: 'rgba(18,18,18,0.55)' },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '94%', backgroundColor: COLORS.canvasWhite, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 3, borderColor: INK, overflow: 'hidden' },
  sheetCompactLandscape: { maxWidth: 640, maxHeight: '96%' },
  scoresBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoresBtnCompact: { width: 32, height: 32, borderRadius: 16 },
  close: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  closeCompact: { width: 30, height: 30, borderRadius: 15 },
  closeText: { fontSize: 14, fontWeight: '900', color: INK },
  foePassiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD2',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  foePassiveText: { flex: 1, flexShrink: 1, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: INK },
  foePassiveLabel: { fontWeight: '900', color: '#991B1B' },
  abilitiesWrap: { gap: 6 },
  abilitiesSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 36,
  },
  abilitiesSummaryLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  abilitiesSummaryText: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: INK },
  abilitiesSummaryCaret: { fontSize: 11.5, fontWeight: '800', color: '#0F766E', flexShrink: 0 },
  keyStakesBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEF3C7', borderRadius: 10, borderWidth: 2, borderColor: '#D97706', paddingHorizontal: 10, paddingVertical: 8 },
  keyStakesText: { flex: 1, fontSize: 12.5, fontWeight: '900', color: '#92400E', lineHeight: 17 },
  keyRewardPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FEF3C7', borderRadius: 999, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 8, paddingVertical: 2 },
  keyRewardPillText: { fontSize: 11, fontWeight: '900', color: '#92400E' },
  geckoCallout: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#EFF6FF', borderRadius: 10, borderWidth: 1.5, borderColor: '#1D4ED8', paddingHorizontal: 10, paddingVertical: 8 },
  geckoCalloutInner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  geckoCalloutText: { flex: 1, fontSize: 12.5, fontWeight: '800', color: INK, lineHeight: 17 },
  practiceBox: { gap: 4, backgroundColor: '#FBF3D6', borderRadius: 8, padding: 10, borderWidth: 1.5, borderColor: '#8A6420' },
  practiceTitle: { fontWeight: '900', fontSize: 14, color: INK },
  beltInfoBanner: { backgroundColor: '#F0FDFA', borderRadius: 10, borderWidth: 1.5, borderColor: '#99F6E4', paddingHorizontal: 10, paddingVertical: 8 },
  beltInfoText: { fontSize: 12.5, lineHeight: 17, fontWeight: '700', color: '#115E59' },
  bringingCard: { backgroundColor: '#F8F6F1', borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', padding: 10, gap: 6 },
  bringingHint: { fontSize: 12, fontWeight: '700', color: '#57534E' },
  beltHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  slotEquippedBase: { borderColor: '#0F766E', borderStyle: 'solid', backgroundColor: '#ECFDF5' },
  slotSelected: { borderColor: INK, borderWidth: 3, backgroundColor: '#D1FAE5' },
  nudgeRow: { flexDirection: 'row', gap: 4 },
  nudgeBtn: { minWidth: 28, minHeight: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.actionYellow, borderRadius: 5, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 2 },
  nudgeBtnDisabled: { opacity: 0.35 },
  nudgeText: { fontSize: 11, fontWeight: '900', color: INK },
  understudyWarn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF3C7', borderRadius: 8, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 9, paddingVertical: 5 },
  understudyWarnText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#92400E' },
  understudyLink: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#CCFBF1', borderRadius: 8, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 9, paddingVertical: 5 },
  understudyLinkText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#0F766E' },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  autoEquipBtn: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 10, paddingVertical: 7 },
  autoEquipText: { flexShrink: 1, fontSize: 12, fontWeight: '900', color: INK },
  undoBtn: { minHeight: 44, justifyContent: 'center', backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 2, borderColor: INK, paddingHorizontal: 12, paddingVertical: 7 },
  undoText: { fontSize: 12, fontWeight: '900', color: INK },
  autoNote: { fontSize: 11, fontWeight: '800', color: '#0F766E' },
  presetStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  presetChip: { minHeight: 34, justifyContent: 'center', backgroundColor: COLORS.paperBeige, borderRadius: 7, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 10, paddingVertical: 5 },
  presetChipText: { fontSize: 11, fontWeight: '800', color: INK },
  filterBox: { backgroundColor: COLORS.paperBeige, borderRadius: 9, borderWidth: 1.5, borderColor: '#C5BCB0', padding: 7, gap: 6 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, backgroundColor: COLORS.canvasWhite, borderRadius: 7, borderWidth: 1, borderColor: '#C5BCB0', paddingHorizontal: 7, paddingVertical: 3 },
  searchInput: { flex: 1, fontSize: 12, fontWeight: '600', color: INK, paddingVertical: 2 },
  searchClear: { fontSize: 13, fontWeight: '900', color: INK, paddingHorizontal: 4 },
  carouselMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  carouselMetaLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  carouselCount: { fontSize: 11, fontWeight: '800', color: INK, opacity: 0.78, fontVariant: ['tabular-nums'] },
  carouselHint: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.65, flexShrink: 1 },
  metaChipBtn: { backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 8, paddingVertical: 2 },
  metaChipBtnText: { fontSize: 11, fontWeight: '900', color: INK },
  resortChipBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.tealSurface, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 9, paddingVertical: 3 },
  resortChipText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  chipStrip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  filterChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 32, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite },
  filterChipOn: { backgroundColor: COLORS.actionYellow },
  filterChipText: { fontSize: 11, fontWeight: '800', color: INK },
  sortChip: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1.5, borderColor: '#B8B0A4', backgroundColor: COLORS.canvasWhite },
  sortChipOn: { backgroundColor: COLORS.tealSurface, borderColor: INK },
  sortChipText: { fontSize: 11, fontWeight: '800', color: INK },
  sortChipTextOn: { color: COLORS.canvasWhite },
  synergyFilterWrap: { gap: 6 },
  synergyFilterChip: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 30, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: '#C5BCB0', backgroundColor: COLORS.canvasWhite },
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
  synergyControlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  matchModeToggle: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, borderWidth: 1.5, borderColor: INK, overflow: 'hidden', backgroundColor: COLORS.paperBeige },
  matchModeBtn: { paddingHorizontal: 8, paddingVertical: 3 },
  matchModeBtnOn: { backgroundColor: COLORS.logicTeal },
  matchModeText: { fontSize: 11, fontWeight: '800', color: INK },
  matchModeTextOn: { color: COLORS.canvasWhite, fontWeight: '900' },
  synergyClearChip: { paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 999, borderWidth: 1.5, borderColor: '#B91C1C', backgroundColor: '#FEE2E2' },
  synergyClearText: { fontSize: 11, fontWeight: '900', color: '#991B1B' },
  emptyCarouselBox: { alignItems: 'center', gap: 6, backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', padding: 12 },
  emptyCarouselText: { fontSize: 12, fontWeight: '700', color: INK, textAlign: 'center' },
  evoMatchCarouselTag: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, borderWidth: 1, borderColor: INK, backgroundColor: COLORS.logicTeal, paddingHorizontal: 5.5, paddingVertical: 1, maxWidth: '100%' },
  evoMatchCarouselText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  lessonSpotlight: {
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 7.5,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E6C27A',
    backgroundColor: COLORS.ivoryCard,
  },
  lessonTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lessonIconNew: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  lessonTitleWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 5,
  },
  lessonNewPill: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 4,
    paddingHorizontal: 4.5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  lessonNewPillText: { fontSize: 11, fontWeight: '900', color: INK, letterSpacing: 0.3 },
  lessonTitle: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: '900', color: INK },
  lessonMoreChip: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(15, 118, 110, 0.09)',
    flexShrink: 0,
  },
  lessonMore: { fontSize: 11, fontWeight: '800', color: '#0F766E' },
  lessonBodyStack: { gap: 5 },
  lessonText: { flexShrink: 1, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: '#57534E' },
  lessonChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  lessonChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 7,
    paddingHorizontal: 4.5,
    paddingVertical: 3,
  },
  lessonChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', letterSpacing: -0.2, color: INK },
  lessonHazardChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  lessonHazardChipText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#92400E', fontVariant: ['tabular-nums'] },
  lessonQuiet: {
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: COLORS.paperBeige,
    minHeight: 34,
    justifyContent: 'center',
  },
  lessonQuietRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  lessonQuietBody: { flex: 1, minWidth: 0 },
  lessonQuietTitle: { fontWeight: '900', color: INK },
  lessonQuietText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '600', color: '#57534E' },
  lessonQuietMoreBtn: { paddingVertical: 2, paddingLeft: 4, flexShrink: 0 },
  lessonFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  bringing: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  bringingLabel: { fontWeight: '900', letterSpacing: 2, fontSize: 11, color: INK, opacity: 0.7 },
  bringingItem: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0, maxWidth: '100%', backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingLeft: 4, paddingRight: 9, paddingVertical: 2 },
  bringingName: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: INK },
  abilityText: { flex: 1, color: INK, fontSize: 13 },
  doneMark: { color: COLORS.logicTeal, fontWeight: '900', fontSize: 16 },
  coinChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: TONE.coinPale, borderRadius: 999, borderWidth: 1.5, borderColor: TONE.coin, paddingHorizontal: 7, paddingVertical: 1.5 },
  coinChipText: { fontWeight: '900', color: '#7A5600', fontSize: 12, fontVariant: ['tabular-nums'] },
  unlockChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0, backgroundColor: COLORS.deepOnyx, borderRadius: 999, paddingLeft: 3, paddingRight: 9, paddingVertical: 1.5, maxWidth: '100%' },
  unlockText: { flexShrink: 1, fontWeight: '800', color: COLORS.actionYellow, fontSize: 11.5 },
  chipDone: { backgroundColor: '#EAE5DD', borderColor: TONE.spentEdge, paddingLeft: 8 },
  section: { fontWeight: '900', letterSpacing: 2, fontSize: 12, color: INK, marginTop: 4 },
  sectionHint: { fontWeight: '600', letterSpacing: 0, fontSize: 11, opacity: 0.7 },
  note: { fontSize: 12, color: INK, opacity: 0.7 },
  fighter: { width: 104, alignItems: 'center', paddingHorizontal: 5, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', backgroundColor: COLORS.paperBeige, gap: 2 },
  fighterSel: { borderColor: INK, borderWidth: 2, backgroundColor: COLORS.actionYellow, borderBottomWidth: 3.5 },
  fighterName: { fontSize: 11, fontWeight: '800', color: INK },
  fighterLvl: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.75, fontVariant: ['tabular-nums'] },
  rec: { position: 'absolute', top: -6, right: -4, backgroundColor: COLORS.tealSurface, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, borderWidth: 1, borderColor: INK },
  recText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  charm: { width: 96, alignItems: 'center', paddingHorizontal: 6, paddingVertical: 7, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', backgroundColor: COLORS.paperBeige, gap: 3, position: 'relative' },
  charmSel: { backgroundColor: COLORS.actionYellow, borderColor: INK, borderBottomWidth: 4 },
  charmEquipped: { backgroundColor: '#ECFDF5', borderColor: '#0F766E', borderWidth: 2 },
  charmViewing: { borderColor: INK, borderWidth: 2.5 },
  equippedBadge: { position: 'absolute', top: -5, right: -5, width: 18, height: 18, borderRadius: 9, backgroundColor: '#0F766E', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  equippedBadgeText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, lineHeight: 13 },
  viewingBar: { marginTop: 2, width: 24, height: 3, borderRadius: 1.5, backgroundColor: INK },
  focusedWeaponShell: { gap: 6 },
  weaponActionBar: { backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 2, borderColor: INK, paddingHorizontal: 10, paddingVertical: 8 },
  actionBarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  actionStatusGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  actionStatusText: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: '800', color: INK, opacity: 0.8 },
  actionEquippedPill: { backgroundColor: '#0F766E', borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 9, paddingVertical: 3 },
  actionEquippedPillText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.6 },
  equipBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 38, backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, paddingHorizontal: 14, paddingVertical: 6 },
  equipBtnText: { fontSize: 13, fontWeight: '900', color: INK, letterSpacing: 0.6 },
  unequipBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 38, backgroundColor: COLORS.canvasWhite, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: '#B91C1C', paddingHorizontal: 13, paddingVertical: 6 },
  unequipBtnText: { fontSize: 12.5, fontWeight: '900', color: '#B91C1C', letterSpacing: 0.4 },
  swapBarWrap: { gap: 6 },
  swapBarTitle: { fontSize: 11.5, fontWeight: '800', color: '#92400E', lineHeight: 16 },
  swapChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swapChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, maxWidth: '100%', backgroundColor: COLORS.canvasWhite, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 8, paddingVertical: 4 },
  swapChipText: { flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: INK },
  fusesTag: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: TONE.combo, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1, borderColor: INK },
  fusesText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.3 },
  trialNudge: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: 10, borderRadius: 10, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.actionYellow },
  evoBox: { gap: 6, backgroundColor: TONE.comboPale, borderRadius: 8, borderWidth: 1.5, borderColor: TONE.combo, padding: 8 },
  evoName: { fontSize: 12, fontWeight: '900', color: INK },
  passiveIcons: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  slotRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  slot: { width: 42, height: 42, borderRadius: 8, borderWidth: 2, borderStyle: 'dashed', borderColor: TONE.spentEdge, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige, position: 'relative' },
  slotLockedGhost: { backgroundColor: '#EFEAE2', borderColor: '#B8B0A4', gap: 1 },
  slotLockedGhostActive: { borderColor: '#D97706', backgroundColor: '#FFFBEB' },
  slotLockedLabel: { fontSize: 11, fontWeight: '900', color: '#78716C', letterSpacing: 0.2 },
  slotLockedLabelSmall: { fontSize: 11, fontWeight: '900', color: '#78716C' },
  slotEvoDot: { position: 'absolute', top: -4, right: -4, width: 14, height: 14, borderRadius: 7, backgroundColor: '#F3E8FF', borderWidth: 1.5, borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  slotMilestoneTip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFBEB', borderRadius: 8, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 9, paddingVertical: 6 },
  slotMilestoneText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  slotMilestoneBtn: { backgroundColor: COLORS.actionYellow, borderRadius: 6, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 7, paddingVertical: 4 },
  slotMilestoneBtnText: { fontSize: 11, fontWeight: '900', color: INK },
  evoPips: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  evoPipDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#DDD6CA', borderWidth: 1, borderColor: '#A8A29E' },
  evoPipDotOn: { backgroundColor: '#7C3AED', borderColor: INK },
  armedEvoStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  slotEmpty: { color: TONE.spent, fontWeight: '900', fontSize: 18 },
  evoHintTitle: { flexShrink: 1, fontSize: 12, fontWeight: '900', color: INK },
  evoHintSub: { fontSize: 11, color: INK, opacity: 0.85 },
  reliefCard: { gap: 6, padding: 10, borderRadius: 12, borderWidth: 2, borderColor: '#0F766E', backgroundColor: '#F0FDFA' },
  reliefCardOn: { backgroundColor: '#CCFBF1', borderBottomWidth: 4 },
  reliefHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reliefIcon: { width: 32, height: 32, borderRadius: 8, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  reliefEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: '#0F766E' },
  reliefTitle: { fontSize: 13, fontWeight: '900', color: INK },
  reliefDesc: { fontSize: 12, lineHeight: 17, color: INK },
  reliefNudge: { fontSize: 11, fontWeight: '800', color: '#0F766E' },
  tailwindPill: { minWidth: 58, minHeight: 44, paddingHorizontal: 12, borderRadius: 999, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  tailwindPillOn: { backgroundColor: '#0F766E' },
  tailwindPillText: { fontSize: 12, fontWeight: '900', color: INK, letterSpacing: 0.8 },
  tailwindPillTextOn: { color: COLORS.canvasWhite },
  cauldronBox: { gap: 8, padding: 10, borderRadius: 12, borderWidth: 2, borderColor: '#B45309', backgroundColor: '#FFFBEB' },
  cauldronHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cauldronTitle: { flex: 1, fontSize: 11, fontWeight: '900', letterSpacing: 1.4, color: INK },
  cauldronPurse: { fontSize: 12, fontWeight: '900', color: '#92400E', fontVariant: ['tabular-nums'] },
  wagerRow: { flexDirection: 'row', gap: 6 },
  wagerBtn: { flex: 1, minHeight: 44, paddingHorizontal: 6, paddingVertical: 6, borderRadius: 9, borderWidth: 2, borderColor: TONE.spentEdge, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center', gap: 2 },
  wagerBtnSel: { borderColor: INK, borderBottomWidth: 4, backgroundColor: COLORS.actionYellow },
  wagerBtnDisabled: { opacity: 0.45 },
  wagerBtnTitle: { fontSize: 11, fontWeight: '900', color: INK, textAlign: 'center' },
  wagerBtnTitleSel: { color: INK },
  wagerBtnSub: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.8, textAlign: 'center', fontVariant: ['tabular-nums'] },
  cauldronSummary: { fontSize: 11, fontWeight: '700', color: '#78350F', lineHeight: 16 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  lockedText: { color: INK, fontWeight: '700', flexShrink: 1 },
});

export default LevelPreview;
