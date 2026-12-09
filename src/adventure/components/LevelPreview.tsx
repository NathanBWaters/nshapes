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
import React, { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import Animated, { ReduceMotion, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { band, sfx } from '@/audio';
import { BTN_PRESS, EASE, MS, STAYS, exitMs } from '@/utils/motion';
import { Circle, Defs, Ellipse, Line, LinearGradient, Path, Stop, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import {
  CorrugatedFrame,
  CraftIcon,
  PaperRibbon,
  PaperSurface,
  StitchedButton,
  TornBanner,
} from '@/components/papercraft';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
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
import { Btn, INK, TONE } from './ui';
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
import { UnlockableAvatar, describeRewardUnlocks } from './rewards';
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

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_PATH = isSvgEl(Svg) && isSvgEl(Path);
const HAS_SVG_LINE = isSvgEl(Svg) && isSvgEl(Line);
const HAS_SVG_OWL = HAS_SVG_PATH && isSvgEl(Circle) && isSvgEl(Ellipse);
const HAS_SVG_GRAD = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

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
            paddingTop: Math.max(isShortLandscape ? 8 : 18, insets.top + (isShortLandscape ? 6 : 14)),
            paddingBottom: Math.max(isShortLandscape ? 8 : 20, insets.bottom + (isShortLandscape ? 6 : 16)),
            paddingLeft: Math.max(14, insets.left),
            paddingRight: Math.max(14, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'box-none'}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View style={[st.sheetWrap, isShortLandscape && st.sheetCompactLandscape, sheetStyle]}>
          <SheetContent
            {...props}
            level={shown}
            foeCue={foeCue}
            closing={closing}
            isShortLandscape={isShortLandscape}
            winH={winH}
          />
        </Animated.View>
      </View>
    </View>
  );
};

const SheetContent: React.FC<
  Props & { level: LevelDef; foeCue: number; closing: boolean; isShortLandscape: boolean; winH: number }
> = ({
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
  winH,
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

  const isLoadoutTab = effectiveTab === 'loadout';

  const foeTaunt = level.foes[level.foes.length - 1].taunt;
  const useCompactScoresMedal = isLoadoutTab || isShortLandscape;
  const headerScoresBtn =
    !practice && mapAndCampOpen && onOpenLeaderboard ? (
      <TouchableOpacity
        testID="preview-leaderboard-btn"
        onPress={() => {
          sfx('click');
          onOpenLeaderboard(adventureLeaderboardScope(level.id), undefined, undefined, { lockScope: true });
        }}
        style={[
          useCompactScoresMedal ? st.scoresMedal : st.scoresPennant,
          isShortLandscape && st.scoresBtnCompact,
        ]}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={
          typeof localBestDpm === 'number' && localBestDpm > 0
            ? `View high scores for ${level.id}, your best ${localBestDpm.toLocaleString('en-US')} DPM`
            : `View high scores for ${level.id}`
        }
      >
        {useCompactScoresMedal ? (
          <>
            <View pointerEvents="none" style={st.scoresMedalStitch} />
            <CraftIcon name="trophy" size={isShortLandscape ? 16 : 20} />
          </>
        ) : (
          <>
            {HAS_SVG_PATH ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
                <Svg width={42} height={50} viewBox="0 0 44 54">
                  {/* Soft warm drop shadow behind the hanging pointed pennant */}
                  <Path
                    d="M 2 1 H 42 V 40 L 22 52 L 2 40 Z"
                    fill={PAPER.ink}
                    fillOpacity={0.2}
                    transform="translate(0, 2)"
                  />
                  {/* Cream cardstock hanging pointed-bottom pennant flag */}
                  <Path
                    d="M 2 1 H 42 V 39.5 L 22 51 L 2 39.5 Z"
                    fill={PAPER.cream}
                    stroke="#C6B191"
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                  />
                  {/* Subtle darker top lip where pennant folds over top edge of header */}
                  <Path d="M 3 3.5 H 41" stroke="#DFCFAF" strokeWidth={1.6} />
                  {/* Inner dashed saddle-stitch tracing the pointed pennant shape */}
                  <Path
                    d="M 5.5 5 H 38.5 V 37.5 L 22 47.2 L 5.5 37.5 Z"
                    fill="none"
                    stroke={PAPER.stitchDark}
                    strokeWidth={1.2}
                    strokeDasharray="3.5 2.8"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
            ) : (
              <View pointerEvents="none" style={st.scoresPennantFallback} />
            )}
            <View style={st.scoresPennantIconWrap}>
              <CraftIcon name="trophy" size={24} />
            </View>
          </>
        )}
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
      <View pointerEvents="none" style={st.closeStitch} />
      {HAS_SVG_LINE ? (
        <Svg width={13} height={13} viewBox="0 0 14 14">
          <Line x1="2.5" y1="2.5" x2="11.5" y2="11.5" stroke={PAPER.ink} strokeWidth={2.3} strokeLinecap="round" />
          <Line x1="11.5" y1="2.5" x2="2.5" y2="11.5" stroke={PAPER.ink} strokeWidth={2.3} strokeLinecap="round" />
        </Svg>
      ) : (
        <Text style={st.closeText}>✕</Text>
      )}
    </TouchableOpacity>
  );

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

  const floatCompactHeader = isLoadoutTab && !isShortLandscape;

  const headerEl = (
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
      floating={floatCompactHeader}
      compactLandscape={isShortLandscape}
    />
  );

  const tabsEl = hasLoadoutTab ? (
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
  ) : null;

  const bodyAndFooterEl = (
      <View style={[st.sheetBodyCard, !hasLoadoutTab && st.sheetBodyCardSolo]}>
        <View pointerEvents="none" style={st.sheetBodyStitch} />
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
                  <TornBanner tone="sky" tape="plaid" testID="preview-lesson" style={st.owlBannerTight} contentStyle={st.geckoCalloutContent}>
                    <View style={st.geckoCalloutInner} testID="preview-gecko-callout">
                      <BriefingOwlSticker />
                      <Text style={st.geckoCalloutText}>
                        Watch out! Sunny Gecko flips 1 card face-down every 3 matches — make any match to flip it back!
                      </Text>
                    </View>
                  </TornBanner>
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
                  <TornBanner tone="sky" tape="plaid" testID="preview-gecko-callout" style={st.owlBannerTight} contentStyle={st.geckoCalloutContent}>
                    <BriefingOwlSticker />
                    <Text style={st.geckoCalloutText}>
                      Watch out! Sunny Gecko flips 1 card face-down every 3 matches — make any match to flip it back!
                    </Text>
                  </TornBanner>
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
              <TornBanner key={key} tone="sky" tape="plaid" style={st.owlBannerTight} contentStyle={st.geckoCalloutContent}>
                <BriefingOwlSticker />
                <Text style={st.foePassiveText}>
                  <Text style={st.foePassiveLabel}>
                    {level.foes.length > 1 ? `${fd.name}: ` : 'Foe Trick: '}
                  </Text>
                  {fd.ability}
                </Text>
              </TornBanner>
            ))}

            {parrySpec ? (
              <ParryPreviewCard spec={parrySpec} isNew={isParryNew} testID="preview-parry" />
            ) : null}

            {hasVisibleHazards && visibleHazards && <HazardNotices hazards={visibleHazards} />}
            {level.rules.shadingSurge && !suppressShadingSurgeNotice && <ShadingSurgeNotice />}

            {battleKeyUnclaimed && (
              <TornBanner tone="gold" testID="preview-key-stakes" contentStyle={st.keyStakesContent}>
                <CraftIcon name="key" tone="gold" size={30} sticker />
                <Text style={st.keyStakesText}>Win this battle to claim a Golden Key and free a new friend!</Text>
              </TornBanner>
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
            <View style={{ gap: 4 }}>
              {!practice && goals.map(g => {
                const done = best >= g.star;
                const unlocks = describeRewardUnlocks(g.reward, save);
                const showKeyPill = battleKeyUnclaimed && g.star === 1;
                const showBonusRow = save.coinsUnlocked || unlocks.length > 0 || showKeyPill;
                return (
                  <BattleGoalCard
                    key={g.star}
                    done={done}
                    leading={
                      <View
                        style={st.goalStarRow}
                        accessibilityLabel={`${g.star} ${g.star === 1 ? 'star' : 'stars'}`}
                      >
                        {Array.from({ length: g.star }, (_, idx) => (
                          <CraftIcon key={idx} name="star" size={17} />
                        ))}
                      </View>
                    }
                    text={g.text}
                    trailing={done ? <Text style={st.doneMark}>✓</Text> : undefined}
                    footer={
                      showBonusRow ? (
                        <>
                          {showKeyPill && (
                            <View style={st.keyRewardPill} testID="preview-key-reward-pill">
                              <CraftIcon name="key" tone="gold" size={16} />
                              <Text style={st.keyRewardPillText}>Golden Key (Free a Friend!)</Text>
                            </View>
                          )}
                          {save.coinsUnlocked && (
                            <View style={[st.coinChip, done && st.chipDone]}>
                              <CraftIcon name="coin" size={15} style={done ? st.craftIconDim : undefined} />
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
                                <View pointerEvents="none" style={st.unlockMysteryBadge}>
                                  <Text style={st.unlockMysteryQ}>?</Text>
                                </View>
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
                  <CraftIcon name="campfire" size={18} />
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

            {/* Compact 1-row Weapon Belt summary card on Briefing (sits cleanly below the fold when Star Goals fill the sheet) */}
            {hasLoadoutTab && (
              <View style={st.belowFoldSummaryWrap}>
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
              </View>
            )}
          </>
        )}

        {/* ═══════════════════════ WEAPON BELT TAB ═══════════════════════ */}
        {effectiveTab === 'loadout' && gearOn && (
          <View style={{ gap: 6 }} testID="preview-loadout-pane">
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
                            <WeaponAvatar weapon={w} size={26} />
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
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingTop: 5, paddingBottom: 3, paddingRight: 6 }}>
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
                        {isViewing && (
                          <View
                            pointerEvents="none"
                            style={st.viewingStitchFrame}
                            testID={`charm-viewing-${id}`}
                          />
                        )}
                        {isEquipped && (
                          <View style={st.equippedBadge} testID={`charm-equipped-${id}`}>
                            <Text style={st.equippedBadgeText}>✓</Text>
                          </View>
                        )}
                        <WeaponAvatar weapon={w} size={32} triggerKey={charmTapCounts[id]} />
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
                      onReorderSlot={onApplyLoadout || onReorderCharm ? handleReorder : undefined}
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
              <View style={st.evoBoxWrap} testID="preview-evolutions">
                {beltSynergyLinks.length > 0 && (
                  <View style={st.evoRibbonHeader}>
                    <PaperRibbon
                      tone="purple"
                      notches="right"
                      size="xs"
                      icon="lorc/linked-rings"
                      label="BELT SYNERGY LINKS"
                      textStyle={st.evoRibbonText}
                    />
                  </View>
                )}
                <View style={st.evoBox}>
                  {beltSynergyLinks.length > 0 && (
                    <SynergySummaryChips links={beltSynergyLinks} />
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
              <StitchedButton
                testID="preview-test-loadout"
                size={isShortLandscape ? 'sm' : 'md'}
                variant="cream"
                label="Practice"
                icon="lorc/target-dummy"
                onPress={onTestLoadout}
                fullWidth
                style={{ flex: 1 }}
              />
            )}
            <SpotlightTarget id="preview:play-btn" style={{ flex: 2.3 }}>
              {!isLoadoutTab && !onTestLoadout && !isShortLandscape ? (
                <View style={[st.fightCtaWrap, st.fightCtaBriefingWrap]}>
                  <FightSparkles side="left" />
                  <BriefingFightPlaque
                    testID="preview-play"
                    iconName={practice ? 'target' : 'swords'}
                    label={practice ? 'Practice' : best > 0 ? 'Play again' : 'FIGHT!'}
                    onPress={() => {
                      spotlight?.notifyTargetActivated('preview:play-btn');
                      onPlay(level);
                    }}
                  />
                  <FightSparkles side="right" />
                </View>
              ) : (
                <View style={st.fightCtaWrap}>
                  <View style={st.fightCtaBtnWrap}>
                    <StitchedButton
                      testID="preview-play"
                      variant="gold"
                      size={isShortLandscape ? 'sm' : 'md'}
                      notched={!isLoadoutTab}
                      staples={isLoadoutTab}
                      fullWidth
                      accessibilityLabel={practice ? 'Practice' : best > 0 ? 'Play again' : 'FIGHT!'}
                      onPress={() => {
                        spotlight?.notifyTargetActivated('preview:play-btn');
                        onPlay(level);
                      }}
                    >
                      <CraftIcon name={practice ? 'target' : 'swords'} size={isShortLandscape ? 17 : 20} />
                      <Text numberOfLines={1} style={[st.fightCtaLabel, isShortLandscape && st.fightCtaLabelCompact]}>
                        {practice ? 'Practice' : best > 0 ? 'Play again' : 'FIGHT!'}
                      </Text>
                    </StitchedButton>
                  </View>
                </View>
              )}
            </SpotlightTarget>
          </>
        )}
      </BattleBriefingFooter>
      </View>
  );

  if (floatCompactHeader) {
    return (
      <View style={st.floatingLoadoutWrap}>
        {headerEl}
        <View style={st.loadoutFolderHost}>
          <View pointerEvents="none" style={st.crookedSheetBack} />
          <View pointerEvents="none" style={st.crookedSheetMid} />
          <CorrugatedFrame
            showStackedPages
            verticalCorrugatedSides
            innerTone="none"
            framePadding={8}
            radius={18}
            style={st.clipboardFrame}
            innerStyle={[
              st.clipboardInner,
              winH > 0 ? { maxHeight: Math.max(300, Math.round(winH * 0.775) - 16) } : null,
            ]}
          >
            {tabsEl}
            {bodyAndFooterEl}
          </CorrugatedFrame>
        </View>
      </View>
    );
  }

  return (
    <CorrugatedFrame
      showStackedPages
      verticalCorrugatedSides
      innerTone="none"
      framePadding={8}
      radius={20}
      style={st.clipboardFrame}
      innerStyle={[
        st.clipboardInner,
        winH > 0
          ? { maxHeight: Math.max(320, Math.round(winH * (isShortLandscape ? 0.9 : 0.875)) - 16) }
          : null,
      ]}
    >
      {headerEl}
      {tabsEl}
      {bodyAndFooterEl}
    </CorrugatedFrame>
  );
};

/** Full-body white-bordered die-cut woodland owl sticker for Briefing trick banners (`t1_out_05.jpg`). */
const BriefingOwlSticker: React.FC = () =>
  HAS_SVG_OWL ? (
    <View pointerEvents="none" style={st.owlStickerWrap}>
      <Svg width={40} height={46} viewBox="0 0 44 50">
        {/* Soft grounded sticker shadow onto sky torn banner */}
        <Ellipse cx={22} cy={46.5} rx={11.5} ry={2.4} fill="#254A63" fillOpacity={0.22} />
        {/* Crisp white die-cut sticker rim tracing the full perched owl silhouette */}
        <Path
          d="M 14 7.5 C 12 4.8 14.5 3.6 17.5 6.4 C 20.5 5.4 23.5 5.4 26.5 6.4 C 29.5 3.6 32 4.8 30 7.5 C 33.8 10.2 35.8 15 35.4 20.8 C 37.8 25.4 37.2 33.5 33.4 38.6 C 31.6 41.2 29.4 42.6 27.6 43.2 L 28.4 45.2 L 24 45.2 L 23.8 43.5 L 20.2 43.5 L 20 45.2 L 15.6 45.2 L 16.4 43.2 C 14.6 42.6 12.4 41.2 10.6 38.6 C 6.8 33.5 6.2 25.4 8.6 20.8 C 8.2 15 10.2 10.2 14 7.5 Z"
          fill={PAPER.stickerWhite}
          stroke={PAPER.stickerWhite}
          strokeWidth={4.6}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Outer shadow outline under die-cut edge */}
        <Path
          d="M 14 7.5 C 12 4.8 14.5 3.6 17.5 6.4 C 20.5 5.4 23.5 5.4 26.5 6.4 C 29.5 3.6 32 4.8 30 7.5 C 33.8 10.2 35.8 15 35.4 20.8 C 37.8 25.4 37.2 33.5 33.4 38.6 C 31.6 41.2 29.4 42.6 27.6 43.2 L 28.4 45.2 L 24 45.2 L 23.8 43.5 L 20.2 43.5 L 20 45.2 L 15.6 45.2 L 16.4 43.2 C 14.6 42.6 12.4 41.2 10.6 38.6 C 6.8 33.5 6.2 25.4 8.6 20.8 C 8.2 15 10.2 10.2 14 7.5 Z"
          fill="none"
          stroke="#B9D3E6"
          strokeWidth={0.9}
          strokeLinejoin="round"
        />
        {/* Golden perched feet */}
        <Path
          d="M 15.6 44.6 L 16.6 42.2 L 19.6 42.2 L 20.2 44.6 Z M 23.8 44.6 L 24.4 42.2 L 27.4 42.2 L 28.4 44.6 Z"
          fill="#DF9A2A"
          stroke="#432E1F"
          strokeWidth={1.15}
          strokeLinejoin="round"
        />
        {/* Tucked cocoa-brown rounded wings */}
        <Path
          d="M 9.6 20.6 C 6.8 25.8 7.5 33.4 11.4 38.2 C 13.2 40.3 15.2 39.2 15.4 35.2 C 15.6 30.6 14.6 24.8 12.6 20.8 Z"
          fill="#7D5534"
          stroke="#432E1F"
          strokeWidth={1.3}
          strokeLinejoin="round"
        />
        <Path
          d="M 34.4 20.6 C 37.2 25.8 36.5 33.4 32.6 38.2 C 30.8 40.3 28.8 39.2 28.6 35.2 C 28.4 30.6 29.4 24.8 31.4 20.8 Z"
          fill="#7D5534"
          stroke="#432E1F"
          strokeWidth={1.3}
          strokeLinejoin="round"
        />
        {/* Plump warm speckled cream belly */}
        <Ellipse
          cx={22}
          cy={32.2}
          rx={10.2}
          ry={10.8}
          fill="#F4E7CF"
          stroke="#432E1F"
          strokeWidth={1.3}
        />
        {/* Soft woodland feather scallops on belly */}
        <Path
          d="M 16.4 28.2 Q 18 29.8 19.6 28.2 M 21 29.4 Q 22.5 31 24 29.4 M 25.2 28.2 Q 26.8 29.8 28.2 28.2 M 15.6 33.2 Q 17.2 34.8 18.8 33.2 M 20.5 34.2 Q 22 35.8 23.5 34.2 M 25.2 33.2 Q 26.8 34.8 28.4 33.2 M 18.6 37.8 Q 20.2 39.2 21.8 37.8 M 22.6 37.8 Q 24.2 39.2 25.8 37.8"
          fill="none"
          stroke="#A1774E"
          strokeWidth={1.15}
          strokeLinecap="round"
        />
        {/* Warm cocoa feathered head & ear tufts */}
        <Path
          d="M 13.8 8.2 C 12.2 5.4 14.8 4.4 17.6 7.0 C 20.4 6.0 23.6 6.0 26.4 7.0 C 29.2 4.4 31.8 5.4 30.2 8.2 C 33.8 10.8 35.2 15.6 34.2 20.4 C 33 24.4 28 26.8 22 26.8 C 16 26.8 11 24.4 9.8 20.4 C 8.8 15.6 10.2 10.8 13.8 8.2 Z"
          fill="#8A5F3B"
          stroke="#432E1F"
          strokeWidth={1.3}
          strokeLinejoin="round"
        />
        {/* Soft lighter brow crown highlight */}
        <Path
          d="M 16.2 9.4 Q 22 7.6 27.8 9.4"
          fill="none"
          stroke="#B5875A"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        {/* Heart-shaped cream facial disc */}
        <Path
          d="M 22 14.4 C 19.6 11.4 13.4 12 12.6 16.8 C 12 20.8 15.8 24.8 22 25.2 C 28.2 24.8 32 20.8 31.4 16.8 C 30.6 12 24.4 11.4 22 14.4 Z"
          fill="#FBF2E1"
          stroke="#6E4A2C"
          strokeWidth={1}
          strokeLinejoin="round"
        />
        {/* Big expressive amber owl eyes */}
        <Circle cx={17.3} cy={17.8} r={3.8} fill="#E9A82E" stroke="#3D291C" strokeWidth={1.2} />
        <Circle cx={26.7} cy={17.8} r={3.8} fill="#E9A82E" stroke="#3D291C" strokeWidth={1.2} />
        <Circle cx={17.5} cy={17.9} r={2} fill="#2A1C12" />
        <Circle cx={26.5} cy={17.9} r={2} fill="#2A1C12" />
        <Circle cx={16.5} cy={16.8} r={0.95} fill="#FFFFFF" />
        <Circle cx={25.5} cy={16.8} r={0.95} fill="#FFFFFF" />
        {/* Little golden-ochre triangular beak */}
        <Path
          d="M 20.3 20.2 L 23.7 20.2 L 22 23.4 Z"
          fill="#E29E26"
          stroke="#432E1F"
          strokeWidth={1.1}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  ) : (
    <CraftIcon name="owl" size={38} sticker />
  );

/** Sculpted double-bevel chamfered hexagonal golden plaque for Briefing `FIGHT!` (`t1_out_05.jpg`). */
const BriefingFightPlaque: React.FC<{
  testID?: string;
  iconName: 'swords' | 'target';
  label: string;
  onPress: () => void;
}> = ({ testID, iconName, label, onPress }) => {
  const rawId = useId();
  const goldGradId = `bf-gold-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      activeOpacity={0.86}
      hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={st.briefingPlaqueBtn}
    >
      {HAS_SVG_PATH ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          <Svg width="100%" height="100%" viewBox="0 0 228 54" preserveAspectRatio="none">
            {HAS_SVG_GRAD && (
              <Defs>
                <LinearGradient id={goldGradId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#F8D668" />
                  <Stop offset="0.52" stopColor="#ECB83A" />
                  <Stop offset="1" stopColor="#D7971E" />
                </LinearGradient>
              </Defs>
            )}
            {/* Warm cast drop shadow */}
            <Path
              d="M 18 5 H 210 L 224 19 V 35 L 210 49 H 18 L 4 35 V 19 Z"
              fill={PAPER.ink}
              fillOpacity={0.2}
              transform="translate(0, 2.6)"
            />
            {/* Outer warm cream chamfered plaque rim */}
            <Path
              d="M 17 2 H 211 L 226 17 V 35 L 211 50 H 17 L 2 35 V 17 Z"
              fill="#FAF3E3"
              stroke="#C5AF8B"
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
            {/* Inner sunlit honey-gold hexagonal plaque */}
            <Path
              d="M 20 6 H 208 L 220 18 V 34 L 208 46 H 20 L 8 34 V 18 Z"
              fill={HAS_SVG_GRAD ? `url(#${goldGradId})` : '#ECB83A'}
              stroke="#A67016"
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
            {/* Top sunlit inner bevel highlight */}
            <Path
              d="M 21 8 H 207 L 218 19"
              fill="none"
              stroke="#FFF3C4"
              strokeOpacity={0.7}
              strokeWidth={1.25}
              strokeLinecap="round"
            />
            {/* Bottom 3D honey-amber thickness bevel */}
            <Path
              d="M 10 34 L 21 44.5 H 207 L 218 34"
              fill="none"
              stroke="#94600E"
              strokeOpacity={0.52}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            {/* Fine inset saddle-stitch trace */}
            <Path
              d="M 22 10.5 H 206 L 215.5 20 V 32 L 206 41.5 H 22 L 12.5 32 V 20 Z"
              fill="none"
              stroke="#9D6A1A"
              strokeOpacity={0.5}
              strokeWidth={1}
              strokeDasharray="3.5 3"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      ) : (
        <View pointerEvents="none" style={st.briefingPlaqueFallback} />
      )}
      <View style={st.briefingPlaqueRow}>
        <CraftIcon name={iconName} size={21} />
        <Text numberOfLines={1} style={st.fightCtaLabel}>
          {label}
        </Text>
      </View>
    </TouchableOpacity>
  );
};

/** Asymmetrical cut-paper 4-point gold sparkle clusters flanking Briefing FIGHT! (`t1_out_05.jpg`). */
const FightSparkles: React.FC<{ side: 'left' | 'right' }> = ({ side }) =>
  HAS_SVG_PATH ? (
    <View pointerEvents="none" style={st.sparkleCluster}>
      <Svg width={28} height={36} viewBox="0 0 28 36">
        {/* Primary large warm-gold 4-point sparkle */}
        <Path
          d={
            side === 'left'
              ? 'M 17 5 L 19.3 12.2 L 26 14.5 L 19.3 16.8 L 17 24 L 14.7 16.8 L 8 14.5 L 14.7 12.2 Z'
              : 'M 11 2 L 13.5 9.6 L 20.8 12 L 13.5 14.4 L 11 22 L 8.5 14.4 L 1.2 12 L 8.5 9.6 Z'
          }
          fill="#F6CC52"
          stroke="#C58B16"
          strokeWidth={1.1}
          strokeLinejoin="round"
        />
        {/* Secondary lower accent sparkle */}
        <Path
          d={
            side === 'left'
              ? 'M 7.5 21 L 9 25.4 L 13.2 27 L 9 28.6 L 7.5 33 L 6 28.6 L 1.8 27 L 6 25.4 Z'
              : 'M 19.5 19.5 L 21 24 L 25.2 25.5 L 21 27 L 19.5 31.5 L 18 27 L 13.8 25.5 L 18 24 Z'
          }
          fill="#FBE28A"
          stroke="#C58B16"
          strokeWidth={1}
          strokeLinejoin="round"
        />
        {/* Tiny playful gold confetti dot */}
        {isSvgEl(Circle) && (
          <Circle
            cx={side === 'left' ? 8.5 : 21.5}
            cy={side === 'left' ? 8.5 : 8}
            r={1.9}
            fill="#F4C244"
          />
        )}
      </Svg>
    </View>
  ) : null;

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
    <PaperSurface
      testID="preview-lesson"
      tone="cream"
      elevation="sm"
      radius={12}
      borderColor="#DFCFAF"
      contentStyle={st.lessonSpotlight}
    >
      <View
        accessibilityLabel={`New mechanic: ${mech.title}. ${mech.tagline}`}
        style={{ gap: 5 }}
      >
        <View style={st.lessonTopRow}>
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
                <LessonIconGlyph name={it.icon} size={11} color={it.color ?? PAPER.ink} />
                <Text style={st.lessonChipText} numberOfLines={1}>{it.label}</Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={st.lessonBodyStack}>
            <Text style={st.lessonText}>{mech.tagline}</Text>
            {iconDemoItems && iconDemoItems.length === 1 && (
              <View style={st.lessonChipRow} testID={hazardsMergedTestID}>
                <View style={st.lessonChip}>
                  <LessonIconGlyph name={iconDemoItems[0].icon} size={12} color={iconDemoItems[0].color ?? PAPER.ink} />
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
    </PaperSurface>
  );
};

const st = StyleSheet.create({
  layer: { zIndex: 100, elevation: 100 },
  backdrop: { position: 'absolute', backgroundColor: 'rgba(36, 26, 16, 0.52)' },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheetWrap: { width: '100%', maxWidth: 520 },
  sheetCompactLandscape: { maxWidth: 640 },
  floatingLoadoutWrap: { width: '100%' },
  loadoutFolderHost: { position: 'relative', width: '100%' },
  crookedSheetBack: {
    position: 'absolute',
    top: 14,
    left: -5,
    right: -5,
    bottom: -4,
    borderRadius: 16,
    backgroundColor: '#EFE4CE',
    borderWidth: 1,
    borderColor: '#C5AF8E',
    transform: [{ rotate: '-1.55deg' }],
  },
  crookedSheetMid: {
    position: 'absolute',
    top: 11,
    left: -4,
    right: -4,
    bottom: -3,
    borderRadius: 16,
    backgroundColor: '#E5D3B3',
    borderWidth: 1,
    borderColor: '#BC9F76',
    transform: [{ rotate: '1.35deg' }],
  },
  clipboardFrame: { width: '100%' },
  clipboardInner: { flexShrink: 1, minHeight: 0 },
  sheetBodyCard: {
    position: 'relative',
    flexShrink: 1,
    minHeight: 0,
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBB696',
    overflow: 'hidden',
    zIndex: 6,
  },
  sheetBodyCardSolo: {
    marginTop: 4,
  },
  sheetBodyStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#C7B293',
    zIndex: 4,
  },
  scoresPennant: {
    position: 'relative',
    width: 42,
    height: 50,
    marginTop: -17,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  scoresPennantFallback: {
    ...StyleSheet.absoluteFillObject,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    borderWidth: 1.5,
    borderColor: '#C6B191',
    backgroundColor: PAPER.cream,
  },
  scoresPennantIconWrap: {
    marginTop: -5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoresMedal: {
    position: 'relative',
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.goldLight,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  scoresMedalStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(138, 96, 18, 0.5)',
  },
  scoresBtnCompact: { width: 30, height: 30, borderRadius: 15 },
  close: {
    position: 'relative',
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  closeStitch: {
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
  closeCompact: { width: 30, height: 30, borderRadius: 15 },
  closeText: { fontSize: 13.5, fontWeight: '900', color: PAPER.ink },
  foePassiveText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12.5, lineHeight: 17, fontWeight: '700', color: PAPER.ink },
  foePassiveLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.crimsonDark },
  abilitiesWrap: { gap: 6 },
  abilitiesSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.25,
    borderColor: '#D6C4A8',
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 36,
  },
  abilitiesSummaryLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  abilitiesSummaryText: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: PAPER.ink },
  abilitiesSummaryCaret: { fontSize: 11.5, fontWeight: '800', color: PAPER.teal, flexShrink: 0 },
  keyStakesContent: { paddingVertical: 2, paddingHorizontal: 10, gap: 9 },
  keyStakesText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, lineHeight: 16 },
  keyRewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5DA7C',
    borderRadius: 999,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  keyRewardPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  owlBannerTight: { marginTop: 4 },
  owlStickerWrap: {
    width: 40,
    height: 46,
    marginVertical: -3,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  geckoCalloutContent: { paddingVertical: 2, paddingHorizontal: 10, gap: 9 },
  geckoCalloutInner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  geckoCalloutText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, lineHeight: 16 },
  belowFoldSummaryWrap: { marginTop: 24 },
  goalStarRow: { flexDirection: 'row', alignItems: 'center', gap: 1.5, flexShrink: 0 },
  craftIconDim: { opacity: 0.48 },
  practiceBox: {
    gap: 4,
    backgroundColor: '#FBF0CC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
  },
  practiceTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14, color: PAPER.ink },
  bringingCard: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBB89A',
    padding: 10,
    gap: 6,
  },
  bringingHint: { fontSize: 12, fontWeight: '700', color: PAPER.inkMuted },
  beltHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  slotEquippedBase: {
    borderColor: '#3D8C57',
    borderStyle: 'solid',
    backgroundColor: PAPER.cream,
    borderBottomWidth: 2.5,
    ...PAPER_SHADOW.sm,
  },
  slotSelected: {
    borderColor: '#2E7D4A',
    borderWidth: 2.5,
    backgroundColor: '#EAF7EA',
  },
  carouselMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  carouselCount: {
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.ink,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    overflow: 'hidden',
    fontVariant: ['tabular-nums'],
  },
  carouselHint: { fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, flexShrink: 1 },
  synergyFilterWrap: { gap: 6 },
  synergyClearChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.crimsonDark,
    backgroundColor: PAPER.roseBanner,
  },
  synergyClearText: { fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
  emptyCarouselBox: {
    alignItems: 'center',
    gap: 6,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBB89A',
    padding: 12,
  },
  emptyCarouselText: { fontSize: 12, fontWeight: '700', color: PAPER.ink, textAlign: 'center' },
  evoMatchCarouselTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.tealDark,
    backgroundColor: PAPER.teal,
    paddingHorizontal: 5.5,
    paddingVertical: 1,
    maxWidth: '100%',
  },
  evoMatchCarouselText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  lessonSpotlight: {
    paddingHorizontal: 8,
    paddingVertical: 5.5,
  },
  lessonTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lessonTitleWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 6,
  },
  lessonNewPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    flexShrink: 0,
  },
  lessonNewPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  lessonTitle: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: PAPER.ink },
  lessonMoreChip: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    flexShrink: 0,
  },
  lessonMore: { fontSize: 12, fontWeight: '800', color: PAPER.teal },
  lessonBodyStack: { gap: 5 },
  lessonText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: PAPER.inkMuted },
  lessonChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  lessonChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DFD2BC',
    paddingHorizontal: 5.5,
    paddingVertical: 2.5,
  },
  lessonChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', letterSpacing: -0.2, color: PAPER.ink },
  lessonHazardChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE8B0',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.goldDark,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  lessonHazardChipText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#7C4B08', fontVariant: ['tabular-nums'] },
  lessonQuiet: {
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DFD2BC',
    backgroundColor: PAPER.creamDeep,
    minHeight: 34,
    justifyContent: 'center',
  },
  lessonQuietRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  lessonQuietBody: { flex: 1, minWidth: 0 },
  lessonQuietTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink },
  lessonQuietText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '600', color: PAPER.inkMuted },
  lessonQuietMoreBtn: { paddingVertical: 2, paddingLeft: 4, flexShrink: 0 },
  lessonFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  bringing: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  bringingLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.4, fontSize: 11, color: PAPER.inkMuted },
  bringingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
    maxWidth: '100%',
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#CEBC9E',
    paddingLeft: 4,
    paddingRight: 9,
    paddingVertical: 2.5,
    ...PAPER_SHADOW.sm,
  },
  bringingName: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: PAPER.ink },
  abilityText: { flex: 1, color: PAPER.ink, fontSize: 13 },
  doneMark: { color: PAPER.teal, fontWeight: '900', fontSize: 16 },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5E7C4',
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#D6B668',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  coinChipText: { fontWeight: '900', color: PAPER.ink, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  unlockChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
    backgroundColor: '#3E2F24',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#624C3C',
    paddingLeft: 3.5,
    paddingRight: 9,
    paddingVertical: 2.5,
    maxWidth: '100%',
  },
  unlockMysteryBadge: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    backgroundColor: '#5D4838',
    borderWidth: 0.75,
    borderColor: 'rgba(250, 244, 230, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  unlockMysteryQ: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#FAF4E6',
    lineHeight: 13,
  },
  unlockText: { flexShrink: 1, fontWeight: '800', color: '#FAF4E6', fontSize: 11 },
  chipDone: { backgroundColor: '#E7DEC9', borderColor: '#C5B59B', paddingLeft: 8 },
  section: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.2, fontSize: 12, color: PAPER.ink, marginTop: 4 },
  sectionHint: { fontWeight: '700', letterSpacing: 0, fontSize: 11.5, color: PAPER.inkMuted },
  fighter: {
    width: 104,
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D4C3A8',
    backgroundColor: PAPER.cream,
    gap: 2,
    ...PAPER_SHADOW.sm,
  },
  fighterSel: {
    borderColor: PAPER.goldEdge,
    borderWidth: 2,
    backgroundColor: '#FFF3C7',
    borderBottomWidth: 3.5,
  },
  fighterName: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  fighterLvl: { fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  rec: {
    position: 'absolute',
    top: -6,
    right: -4,
    backgroundColor: PAPER.teal,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: PAPER.tealDark,
  },
  recText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  charm: {
    width: 88,
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 6,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D6C4A6',
    borderBottomColor: '#C1AB88',
    backgroundColor: PAPER.cream,
    gap: 2.5,
    position: 'relative',
    ...PAPER_SHADOW.sm,
  },
  charmEquipped: {
    backgroundColor: PAPER.cream,
    borderColor: '#CBB696',
    borderWidth: 1.5,
  },
  charmViewing: {
    borderColor: '#9E7F56',
    borderWidth: 2.25,
    borderBottomWidth: 3.5,
    backgroundColor: '#FBF5E8',
  },
  viewingStitchFrame: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 7.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#C2AA85',
  },
  equippedBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 19,
    height: 19,
    borderRadius: 9.5,
    backgroundColor: '#3D8C57',
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    ...PAPER_SHADOW.sm,
  },
  equippedBadgeText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, lineHeight: 13 },
  focusedWeaponShell: {
    gap: 6,
    backgroundColor: PAPER.kraftTray,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#D5C09E',
    padding: 6,
  },
  trialNudge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    padding: 10,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.goldLight,
  },
  evoBoxWrap: {
    position: 'relative',
    paddingTop: 9,
  },
  evoRibbonHeader: {
    position: 'absolute',
    top: 0,
    left: 4,
    zIndex: 5,
    flexDirection: 'row',
    alignItems: 'center',
  },
  evoRibbonText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  evoBox: {
    gap: 5,
    backgroundColor: '#EFEAF8',
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#A98CD0',
    paddingHorizontal: 9,
    paddingTop: 14,
    paddingBottom: 7,
  },
  evoName: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  passiveIcons: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  slotRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  slot: {
    width: 42,
    height: 42,
    borderRadius: 9,
    borderWidth: 1.75,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.kraftLight,
    position: 'relative',
  },
  slotLockedGhost: { backgroundColor: PAPER.creamDeep, borderColor: '#BFA98A', gap: 1 },
  slotLockedGhostActive: { borderColor: PAPER.goldDark, backgroundColor: '#FFF7DD' },
  slotLockedLabel: { fontSize: 11, fontWeight: '900', color: PAPER.inkSoft, letterSpacing: 0.2 },
  slotEvoDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: PAPER.lavenderBanner,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  evoPips: { flexDirection: 'row', alignItems: 'center', gap: 2.5 },
  evoPipDot: { width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: '#DDD0BA', borderWidth: 1, borderColor: '#B5A184' },
  evoPipDotOn: { backgroundColor: '#7C3AED', borderColor: '#5B21B6' },
  armedEvoStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  slotEmpty: { color: PAPER.kraftRim, fontWeight: '900', fontSize: 18 },
  evoHintTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  evoHintSub: { fontSize: 11, color: PAPER.inkMuted },
  reliefCard: {
    gap: 6,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.teal,
    backgroundColor: '#E9F5F1',
  },
  reliefCardOn: { backgroundColor: '#D6EFE7', borderStyle: 'solid', borderBottomWidth: 3 },
  reliefHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reliefIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reliefEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: PAPER.teal },
  reliefTitle: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.ink },
  reliefDesc: { fontSize: 12, lineHeight: 17, color: PAPER.ink },
  reliefNudge: { fontSize: 11, fontWeight: '800', color: PAPER.teal },
  tailwindPill: {
    minWidth: 58,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tailwindPillOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  tailwindPillText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.7 },
  tailwindPillTextOn: { color: COLORS.canvasWhite },
  cauldronBox: {
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
    backgroundColor: '#FCF3D6',
  },
  cauldronHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cauldronTitle: { flex: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', letterSpacing: 1.2, color: PAPER.ink },
  cauldronPurse: { fontSize: 12, fontWeight: '900', color: '#8A5A0A', fontVariant: ['tabular-nums'] },
  wagerRow: { flexDirection: 'row', gap: 6 },
  wagerBtn: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#CEBC9E',
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  wagerBtnSel: { borderColor: PAPER.goldEdge, borderBottomWidth: 3.5, backgroundColor: PAPER.gold },
  wagerBtnDisabled: { opacity: 0.45 },
  wagerBtnTitle: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  wagerBtnTitleSel: { color: PAPER.ink },
  wagerBtnSub: { fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, textAlign: 'center', fontVariant: ['tabular-nums'] },
  cauldronSummary: { fontSize: 11, fontWeight: '700', color: '#78480C', lineHeight: 16 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  lockedText: { color: PAPER.ink, fontWeight: '700', flexShrink: 1 },
  fightCtaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fightCtaBriefingWrap: {
    paddingHorizontal: 10,
    gap: 2,
  },
  briefingPlaqueBtn: {
    position: 'relative',
    flex: 1,
    maxWidth: 232,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  briefingPlaqueFallback: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 12,
    backgroundColor: PAPER.gold,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: '#A67016',
  },
  briefingPlaqueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    zIndex: 2,
  },
  fightCtaBtnWrap: {
    flex: 1,
    minWidth: 0,
  },
  fightCtaLabel: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 17.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.ink,
  },
  fightCtaLabelCompact: {
    fontSize: 14,
  },
  sparkleCluster: {
    width: 28,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});

export default LevelPreview;
