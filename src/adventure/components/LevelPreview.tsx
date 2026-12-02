/**
 * Level preview sheet — "what am I up against?"
 *
 * [UI-20] Clean 2-tab segmented switcher (`Briefing` | `Loadout`) above the
 * persistent sticky `Fight!` / `Test Loadout` footer:
 *   - Briefing (default): Foe header, Lesson, Rules, Foe Ability + Parry + Hazards,
 *     Rewards, Friendly Tailwind / Starfall Cauldron, plus a compact 1-row Loadout
 *     summary bar ("Tap Loadout to swap").
 *   - Loadout: Fighter picker + Passives, reorderable Weapon Belt (`Understudy`
 *     helper), Filter/Sort (`Fuses First` default) + 1-tap `Auto-Equip for Foe`
 *     + 3 saved Loadout Presets, single focused `WeaponExplainer`, and Evolutions.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, BackHandler, useWindowDimensions } from 'react-native';
import Animated, { ReduceMotion, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { band, sfx } from '@/audio';
import { EASE, MS, exitMs } from '@/utils/motion';
import Icon, { IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { COLORS } from '@/utils/colors';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, CharacterName } from '@/types';
import type { AdventureSave, LevelDef, MechanicDef, SynergyAttrId } from '../types';
import { getBiome } from '../data/biomes';
import { foeDisplay, levelFoe } from '../data/foes';
import { getMechanic } from '../data/mechanics';
import { FIGHTERS, getFighter } from '../data/fighters';
import { getPassive } from '../data/passives';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { getArmoryWeapon, weaponLevelSuffix } from '../data/armory';
import { WEAPON_KINDS, weaponGuide } from '../data/weaponGuide';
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
  FoeAbilityCard,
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
  beltSynergyAttrSetWithOrder,
  beltSynergyOverlapWithOrder,
  startingLoadout,
  summarizeBeltSynergiesWithOrder,
} from '../loadout';
import { useColorblind } from '@/utils/cardColors';
import {
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  expandFilterGroups,
  getSynergyAttrMeta,
} from '../ui/synergyMeta';
import { buildBeltSlotDescriptors, type BeltSlotDescriptor } from '../ui/evolutionViewModel';
import { assistStepsFor, companionVoice, resolvePracticeLevel, shouldShowPassiveHud } from '../coach';
import CompanionBubble from './CompanionBubble';
import { DemoView } from './MechanicIntro';
import { Btn, Heart, INK, StarRow, TONE } from './ui';
import { Silhouette, UnlockableAvatar, describeRewardUnlocks } from './rewards';
import { formatBattleShort, formatBattleTitle, formatVsFoe } from '../battleLabels';
import { SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import LevelLeaderboardPreview from '@/social/components/LevelLeaderboardPreview';
import {
  adventureLeaderboardScope,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
} from '@/social/protocol';

const ATTR_ICONS = { shape: 'lorc/diamond-hard', color: 'lorc/crystal-shine', number: 'lorc/cycle', shading: 'lorc/stone-block', background: 'lorc/field' } as const;

const formatFeatureList = (attrs: readonly AttributeName[]): string => {
  if (attrs.length <= 2) return 'Shapes & Colors';
  if (attrs.length === 3) return 'Shapes, Colors & Numbers';
  if (attrs.length === 4) return 'Shapes, Colors, Numbers & Shading';
  return 'All 5 Card Traits';
};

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
  /** [GP-18] Toggle Friendly Tailwind loss-streak relief on/off */
  onToggleTailwind?: (active: boolean) => void;
  /** [GP-18] Choose a Starfall Cauldron upward coin wager tier (0 | 1 | 2) */
  onSelectWager?: (tier: CauldronWagerTier) => void;
  /** [GP-21] Optional full-save updater for Auto-Equip, Presets, and belt slot reorder */
  onApplyLoadout?: (nextSave: AdventureSave) => void;
  /** [GP-21] Optional dedicated slot reorder callback */
  onReorderCharm?: (fromIndex: number, toIndex: number) => void;
  /** [TP-12] 1-tap launch into 1-4D Training Lab sandbox alongside FIGHT */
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

  useEffect(() => {
    if (!level) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [level, onClose]);

  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const backdropBox = { top: -insets.top, bottom: -insets.bottom, left: -insets.left, right: -insets.right };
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
      <Animated.View style={[st.backdrop, backdropBox, backdropStyle]} pointerEvents="none" />
      <View
        style={[st.overlay, { paddingLeft: insets.left, paddingRight: insets.right }]}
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
  socialServerBaseUrl,
  onOpenLeaderboard,
  onWatchReplayId,
  onChallengeEntry,
  initialTab = 'briefing',
  foeCue,
  closing,
  isShortLandscape,
}) => {
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const spotlight = useSpotlightOptional();
  const [activeTab, setActiveTab] = useState<PreviewTab>(initialTab);
  const [charmTapCounts, setCharmTapCounts] = useState<Record<string, number>>({});
  /** Single focused weapon explained below the shelf (never stacks 6 open explainers) */
  const [focusCharm, setFocusCharm] = useState<string | null>(null);
  const [lockedSlotTip, setLockedSlotTip] = useState<BeltSlotDescriptor | null>(null);
  const [localTailwind, setLocalTailwind] = useState<boolean>(Boolean(save.tailwindActive));
  const [localWager, setLocalWager] = useState<CauldronWagerTier>(save.cauldronWager ?? 0);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [selectedSynergies, setSelectedSynergies] = useState<SynergyFilterToken[]>([]);
  const [synergyMatchMode, setSynergyMatchMode] = useState<SynergyMatchMode>('all');
  const lastCharmTapRef = useRef<{ id: string; at: number } | null>(null);
  const previewScrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setSelectedSlot(null);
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
  const isNew = !save.seenMechanics.includes(level.introduces);
  const loadout = startingLoadout(level, save);
  const gearOn = !level.rules.noGear;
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
    if (!seenIds.includes('adv_level_preview')) {
      const t = setTimeout(() => {
        triggerTour('adv_level_preview', { speaker: save.selectedFighter });
      }, 360);
      return () => clearTimeout(t);
    }
    if (cauldronAvailable && !tailwindOn && !seenIds.includes('adv_cauldron_wager')) {
      const t = setTimeout(() => {
        triggerTour('adv_cauldron_wager', { speaker: save.selectedFighter });
      }, 360);
      return () => clearTimeout(t);
    }
  }, [triggerTour, seenIds, closing, lock, practice, totalEarnedStars, cauldronAvailable, tailwindOn, save.selectedFighter]);
  const trialFighter = isFighterTrial(level) ? FIGHTERS.find(f => f.signature === level.introduces) : undefined;
  const hasWeaponChoices = save.armory.length > slots;
  const showPassives = gearOn && shouldShowPassiveHud(level, save);
  // Progressive disclosure: hide Weapon Belt tab completely until player actually has choices to make (>3 weapons or >1 fighter)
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

  const handleReorder = (from: number, to: number) => {
    if (to < 0 || to >= charms.length || from === to) return;
    sfx('click');
    if (onReorderCharm) {
      onReorderCharm(from, to);
    } else if (onApplyLoadout) {
      onApplyLoadout(reorderCharmSlots(save, from, to));
    }
    setSelectedSlot(to);
  };

  const handleToggleEquipFocused = (id: string) => {
    const isEq = charms.includes(id);
    if (!isEq && charmsFull) {
      sfx('back');
      return;
    }
    if (!isEq && typeof band?.audition === 'function') {
      band.audition(id);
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
    if (typeof band?.audition === 'function') band.audition(newWeaponId);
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

  const foeTaunt = level.foes[level.foes.length - 1].taunt;

  return (
    <>
      <View style={[st.header, isShortLandscape && st.headerCompactLandscape, { backgroundColor: biome.colors.sky }]}>
        {isShortLandscape ? (
          <View style={st.compactHeaderRow}>
            <View
              style={[
                st.foePortraitCompact,
                level.isBoss && st.foeBossCompact,
                level.branchOf && !practice && st.foeElite,
                practice && st.foePractice,
              ]}
            >
              <EnemyAvatar
                testID="preview-enemy-avatar"
                enemy={foe}
                size={34}
                mood={level.isBoss ? 'enraged' : practice ? 'idle' : 'menacing'}
                reaction={foeCue > 0 ? { type: 'entrance', id: foeCue } : null}
                interactive
              />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <View style={st.compactTitleLine}>
                <Text style={[st.levelIdCompact, { color: biome.colors.ink }]} numberOfLines={1}>
                  {formatBattleTitle(level.id).toUpperCase()}{level.isBoss ? ' · BOSS' : ''}
                </Text>
                <Text style={st.levelNameCompact} numberOfLines={1}>
                  {level.foes.length > 1 ? `vs ${level.foes.length} Waves` : formatVsFoe(foe.name, practice)}
                </Text>
              </View>
              {practice ? (
                <Text style={st.practiceTag} numberOfLines={1}>NO STARS · NO CLOCK · NO PRESSURE</Text>
              ) : !accuracy ? (
                <View style={[st.enemyHpBadge, st.enemyHpBadgeCompact]} testID="preview-enemy-hp">
                  <Icon name="lorc/crossed-swords" size={12} color="#991B1B" />
                  <Text style={st.enemyHpTextCompact} numberOfLines={1}>
                    {level.foes.length > 1 ? `Total Enemy HP: ${totalHp}` : `${foe.name}'s HP: ${totalHp}`}
                  </Text>
                </View>
              ) : (
                <Text style={st.foeName} numberOfLines={1}>{biome.name}</Text>
              )}
            </View>
            <View style={st.headerRightRow}>
              {!practice && onOpenLeaderboard && (
                <TouchableOpacity
                  testID="preview-leaderboard-btn"
                  onPress={() => {
                    sfx('click');
                    onOpenLeaderboard(adventureLeaderboardScope(level.id), undefined, undefined, { lockScope: true });
                  }}
                  style={[st.scoresBtn, st.scoresBtnCompact]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`View high scores for ${level.id}`}
                >
                  <Icon name="lorc/trophy" size={13} color={INK} noShadow />
                  <Text style={st.scoresBtnText}>Scores</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                testID="preview-close"
                onPress={onClose}
                style={[st.close, st.closeCompact]}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Close battle preview"
              >
                <Text style={st.closeText}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <Text style={[st.levelId, { color: biome.colors.ink }]} numberOfLines={1}>
                {formatBattleTitle(level.id).toUpperCase()}{level.isBoss ? ' · BOSS' : ''}
              </Text>
              <View style={st.headerRightRow}>
                {!practice && onOpenLeaderboard && (
                  <TouchableOpacity
                    testID="preview-leaderboard-btn"
                    onPress={() => {
                      sfx('click');
                      onOpenLeaderboard(adventureLeaderboardScope(level.id), undefined, undefined, { lockScope: true });
                    }}
                    style={st.scoresBtn}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`View high scores for ${level.id}`}
                  >
                    <Icon name="lorc/trophy" size={14} color={INK} noShadow />
                    <Text style={st.scoresBtnText}>Scores</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  testID="preview-close"
                  onPress={onClose}
                  style={st.close}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Close battle preview"
                >
                  <Text style={st.closeText}>✕</Text>
                </TouchableOpacity>
              </View>
            </View>
            <View style={st.foeRow}>
              <View style={[st.foePortrait, level.isBoss && st.foeBoss, level.branchOf && !practice && st.foeElite, practice && st.foePractice]}>
                <EnemyAvatar
                  testID="preview-enemy-avatar"
                  enemy={foe}
                  size={level.isBoss ? 88 : 80}
                  mood={level.isBoss ? 'enraged' : practice ? 'idle' : 'menacing'}
                  reaction={foeCue > 0 ? { type: 'entrance', id: foeCue } : null}
                  interactive
                />
              </View>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={[st.levelName, { fontSize: scaleText(24, textScale) }]}>
                  {level.foes.length > 1 ? `vs ${level.foes.length} Waves` : formatVsFoe(foe.name, practice)}
                </Text>
                {practice ? (
                  <Text style={st.practiceTag}>NO STARS · NO CLOCK · NO PRESSURE</Text>
                ) : !accuracy ? (
                  <View style={st.enemyHpBadge} testID="preview-enemy-hp">
                    <Icon name="lorc/crossed-swords" size={14} color="#991B1B" />
                    <Text style={st.enemyHpText}>
                      {level.foes.length > 1 ? `Total Enemy HP: ${totalHp}` : `${foe.name}'s HP: ${totalHp}`}
                    </Text>
                  </View>
                ) : (
                  <Text style={st.foeName}>{biome.name}</Text>
                )}
              </View>
            </View>
            {foeTaunt && (
              <View style={st.bubble}><Text style={[st.bubbleText, { fontSize: scaleText(13, textScale) }]}>“{foeTaunt}”</Text></View>
            )}
          </>
        )}
      </View>

      {/* Folder-style tab bar: active tab merges into the white sheet below and is non-interactive */}
      {hasLoadoutTab && (
        <View style={[st.tabBar, isShortLandscape && st.tabBarCompactLandscape]} testID="preview-tabs">
          <TouchableOpacity
            testID="preview-tab-briefing"
            disabled={effectiveTab === 'briefing'}
            onPress={() => {
              sfx('click');
              setActiveTab('briefing');
            }}
            style={[st.tabBtn, isShortLandscape && st.tabBtnCompactLandscape, effectiveTab === 'briefing' ? st.tabBtnActive : st.tabBtnInactive]}
            activeOpacity={0.85}
            accessibilityRole="tab"
            accessibilityState={{ selected: effectiveTab === 'briefing', disabled: effectiveTab === 'briefing' }}
          >
            <Icon name="lorc/open-book" size={14} color={effectiveTab === 'briefing' ? INK : '#57534E'} />
            <Text style={[st.tabBtnText, effectiveTab !== 'briefing' && st.tabBtnTextInactive]}>Briefing</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="preview-tab-loadout"
            disabled={effectiveTab === 'loadout'}
            onPress={() => {
              sfx('click');
              setActiveTab('loadout');
            }}
            style={[st.tabBtn, isShortLandscape && st.tabBtnCompactLandscape, effectiveTab === 'loadout' ? st.tabBtnActive : st.tabBtnInactive]}
            activeOpacity={0.85}
            accessibilityRole="tab"
            accessibilityState={{ selected: effectiveTab === 'loadout', disabled: effectiveTab === 'loadout' }}
          >
            <Icon name="lorc/gems" size={14} color={effectiveTab === 'loadout' ? INK : '#57534E'} />
            <Text style={[st.tabBtnText, effectiveTab !== 'loadout' && st.tabBtnTextInactive]}>
              Weapon Belt ({charms.length}/{slots})
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        ref={previewScrollRef}
        style={st.bodyScroll}
        contentContainerStyle={[st.body, isShortLandscape && st.bodyCompactLandscape]}
        bounces={false}
      >
        {/* ═══════════════════════ BRIEFING TAB ═══════════════════════ */}
        {effectiveTab === 'briefing' && (
          <>
            {isShortLandscape && foeTaunt && (
              <View style={[st.bubble, st.bubbleInline]}>
                <Text style={[st.bubbleText, { fontSize: scaleText(12.5, textScale) }]}>“{foeTaunt}”</Text>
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
            ) : practice ? null : (
              <SpotlightTarget id="preview:lesson" scrollRef={previewScrollRef}>
                <LessonCard mech={mech} isNew={isNew} onMore={() => onShowMechanic(level.introduces)} onOpenCamp={onOpenCamp} />
              </SpotlightTarget>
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

            <View style={st.rules}>
              {practice ? (
                <Rule icon="lorc/stopwatch" text="No clock" />
              ) : accuracy ? (
                <Rule icon="lorc/archery-target" text="5 Matches" />
              ) : (
                <Rule icon={timed ? 'lorc/stopwatch' : 'lorc/archery-target'} text={timed ? `${displayTimer}s` : `${displayMoves} Matches`} />
              )}
              <View style={st.rule}>
                <Heart size={16} />
                <Text style={st.ruleText}>
                  {practice
                    ? 'Hearts refill automatically'
                    : displayHearts === 0
                      ? "Your Hearts: Can't lose"
                      : `Your Hearts: ${displayHearts} (refill each battle)`}
                </Text>
              </View>
              <View style={st.rule}>
                <View style={{ flexDirection: 'row', gap: 1 }}>
                  {effectiveAttributes.map(a => <Icon key={a} name={ATTR_ICONS[a]} size={14} color={INK} />)}
                </View>
                <Text style={st.ruleText}>{formatFeatureList(effectiveAttributes)}</Text>
              </View>
            </View>

            {level.foes.map((f, i) => (
              <FoeAbilityCard key={i} foe={foeDisplay(f)} />
            ))}

            {(() => {
              const parrySpec = resolveParrySpec(level, level.foes[level.foes.length - 1]);
              if (!parrySpec) return null;
              const isParryNew =
                parrySpec.counter.kind === 'any'
                  ? !save.seenMechanics.includes('set_parry')
                  : !save.seenMechanics.includes('counter_parry');
              return <ParryPreviewCard spec={parrySpec} isNew={isParryNew} testID="preview-parry" />;
            })()}

            {level.rules.hazards && <HazardNotices hazards={level.rules.hazards} />}
            {level.rules.shadingSurge && <ShadingSurgeNotice />}

            {practice && (
              <View style={st.practiceBox} testID="preview-practice">
                <Text style={st.practiceTitle}>Practice Arena — No pressure</Text>
                <Text style={st.abilityText}>
                  No clock, no losing, and nothing at stake. Try out your weapons and practice making Sets as long as you like.
                </Text>
              </View>
            )}

            {/* Star goals: clear checklist, cumulative note, no repetitive Star Shard badges */}
            {!practice && (
              <View style={st.rewardsHeader}>
                <Text style={st.section}>STAR GOALS</Text>
                <Text style={st.cumulativeHint}>Higher stars earn all rewards above too!</Text>
              </View>
            )}
            <View style={{ gap: 6 }}>
              {!practice && goals.map(g => {
                const done = best >= g.star;
                const unlocks = describeRewardUnlocks(g.reward, save);
                const showBonusRow = save.coinsUnlocked || unlocks.length > 0;
                return (
                  <View key={g.star} style={[st.goal, done && st.goalDone]}>
                    <View style={st.goalTop}>
                      <StarRow stars={g.star} max={g.star} size={15} />
                      <Text style={[st.goalText, done && { opacity: 0.6 }]}>{g.text}</Text>
                      {done && <Text style={st.doneMark}>✓</Text>}
                    </View>
                    {showBonusRow && (
                      <View style={st.goalRewards}>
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
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            {/* Inline High Scores for this exact level right before launching into battle */}
            {!practice && onOpenLeaderboard && (
              <LevelLeaderboardPreview
                scope={adventureLeaderboardScope(level.id)}
                title={`HIGH SCORES · ${level.id}`}
                localBestDpm={localBestDpm}
                serverBaseUrl={socialServerBaseUrl}
                onOpenFullLeaderboard={(scope, view, metric) =>
                  onOpenLeaderboard(scope, view, metric, { lockScope: true })
                }
                onWatchReplayId={onWatchReplayId}
                onChallengeEntry={onChallengeEntry}
                testID="preview-leaderboard-card"
              />
            )}

            {/* [GP-18] Friendly Tailwind — warm, zero-shame relief after 2+ consecutive losses */}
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
                  +{FRIENDLY_TAILWIND.extraHearts} ♥ · +20% {timed ? 'clock' : 'matches'} · 25% slower Parries.{' '}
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

            {/* [GP-18] Starfall Cauldron — optional World 2+ upward coin wager */}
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
              <View style={st.summaryCard} testID="preview-loadout-summary">
                <TouchableOpacity
                  testID="preview-open-loadout"
                  onPress={() => {
                    sfx('click');
                    setActiveTab('loadout');
                  }}
                  activeOpacity={0.85}
                  style={st.summaryHead}
                  accessibilityRole="button"
                  accessibilityLabel="Tap Weapon Belt to swap fighter or weapons"
                >
                  <FighterAvatar character={fighter.name} size={48} mood="idle" animate={false} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.summaryTitle} numberOfLines={1}>{fighter.name}</Text>
                    <Text style={st.summaryHint} numberOfLines={1}>Tap Weapon Belt to swap</Text>
                  </View>
                  <View style={st.summaryCta}>
                    <Text style={st.summaryCtaText}>Weapon Belt ›</Text>
                  </View>
                </TouchableOpacity>

                {showPassives && (
                  <View style={st.summaryPassives} testID="preview-passives">
                    {fighter.passives.map(id => {
                      const p = getPassive(id);
                      return (
                        <View key={id} style={st.summaryPassiveChip}>
                          <Icon name={p.icon} size={13} color={INK} />
                          <Text style={st.summaryPassiveText} numberOfLines={1}>{p.name}</Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {save.armory.length > 0 && (
                  <View style={st.slotRow} testID="preview-charm-slots">
                    {beltSlots.filter(desc => desc.unlocked).map(desc => {
                      const i = desc.index;
                      const id = charms[i];
                      const w = id ? getArmoryWeapon(id, builds) : undefined;
                      return w ? (
                        <TouchableOpacity
                          key={i}
                          testID={`preview-slot-${i}`}
                          onPress={() => {
                            sfx('click');
                            setFocusCharm(id);
                            setSelectedSlot(i);
                            setActiveTab('loadout');
                          }}
                          hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                          style={[st.slot, st.slotSmall, st.slotEquippedBase]}
                          accessibilityLabel={`${w.name} equipped`}
                        >
                          <WeaponAvatar weapon={w} size={24} />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          key={i}
                          testID={`preview-slot-${i}`}
                          onPress={() => setActiveTab('loadout')}
                          hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                          style={[st.slot, st.slotSmall]}
                          accessibilityLabel="Empty weapon slot"
                        >
                          <Text style={st.slotEmpty}>+</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                {(beltSynergyLinks.length > 0 || (evolutionsOn && armedWeaponEvos.length > 0)) && (
                  <View style={{ gap: 5 }}>
                    {beltSynergyLinks.length > 0 && <SynergySummaryChips links={beltSynergyLinks} />}
                    {evolutionsOn && (
                      <Text style={st.summaryEvo}>
                        {armedWeaponEvos.length > 0
                          ? `${armedWeaponEvos.length} weapon evolution${armedWeaponEvos.length === 1 ? '' : 's'} ready`
                          : 'No evolution ready yet'}
                      </Text>
                    )}
                  </View>
                )}
              </View>
            )}
          </>
        )}

        {/* ═══════════════════════ WEAPON BELT TAB ═══════════════════════ */}
        {effectiveTab === 'loadout' && gearOn && (
          <View style={{ gap: 12 }} testID="preview-loadout-pane">
            {(save.unlockedFighters.length > 1 || save.seenMechanics.includes('skill_tree') || Object.keys(save.skillNodes).length > 0) && (
              <>
                <Text style={st.section}>FIGHTER</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4, paddingTop: 6 }}>
                  {FIGHTERS.filter(f => save.unlockedFighters.includes(f.name)).map(f => {
                    const selected = f.name === save.selectedFighter;
                    const rec = level.recommended?.includes(f.name);
                    const spent = fighterStarsSpent(save, f.name);
                    return (
                      <TouchableOpacity
                        key={f.name}
                        testID={`preview-fighter-${f.name}`}
                        onPress={() => onSelectFighter(f.name)}
                        style={[st.fighter, selected && st.fighterSel]}
                        activeOpacity={0.85}
                        accessibilityState={{ selected }}
                      >
                        <FighterAvatar
                          character={f.name}
                          size={54}
                          mood={selected ? 'anticipation' : 'idle'}
                          reaction={selected ? { type: 'entrance', id: 1 } : null}
                          animate={selected}
                        />
                        <Text style={st.fighterName} numberOfLines={1}>{f.name}</Text>
                        <View style={st.passiveIcons}>
                          {f.passives.map(id => <Icon key={id} name={getPassive(id).icon} size={13} color={INK} />)}
                          {spent > 0 && <Text style={st.fighterLvl}>{spent}★</Text>}
                        </View>
                        {rec && <View style={st.rec}><Text style={st.recText}>STRONG</Text></View>}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {showPassives && (
              <>
                <Text style={st.section}>
                  ABILITIES <Text style={st.sectionHint}>always on for {fighter.name}</Text>
                </Text>
                <FighterPassivesList fighter={fighter.name} testID="preview-passives" />
              </>
            )}

            {save.armory.length > 0 && (
              <>
                <View style={st.beltInfoBanner} testID="preview-belt-info">
                  <Text style={st.beltInfoText}>
                    You keep every weapon you unlock! Pick up to {slots} to bring into battle — they trigger automatically when you match.
                  </Text>
                </View>

                <View style={st.beltHeaderRow}>
                  <Text style={[st.section, { marginTop: 0 }]}>
                    WEAPON BELT <Text style={st.sectionHint}>{charms.length}/{slots} equipped</Text>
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
                    const hasEvo = Boolean(id && (loadout.equippedEvolutions[id] ?? equippedEvolutionOf(save, id)));
                    const isInspected = Boolean(id && (singleFocusedId === id || selectedSlot === i));
                    return w ? (
                      <TouchableOpacity
                        key={i}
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
                        accessibilityLabel={`${w.name}, equipped. Tap to inspect`}
                      >
                        <WeaponAvatar weapon={w} size={28} />
                        {hasEvo && (
                          <View style={st.slotEvoDot}>
                            <Icon name="lorc/crystal-shine" size={9} color="#7C3AED" noShadow />
                          </View>
                        )}
                      </TouchableOpacity>
                    ) : (
                      <View key={i} testID={`preview-slot-${i}`} style={st.slot}><Text style={st.slotEmpty}>+</Text></View>
                    );
                  })}
                </View>

                {lockedSlotTip && (
                  <View style={st.slotMilestoneTip} testID="preview-slot-milestone-tip">
                    <Icon
                      name={lockedSlotTip.lockKind === 'shop' ? 'lorc/gear-hammer' : 'lorc/belt-buckles'}
                      size={14}
                      color={INK}
                      noShadow
                    />
                    <Text style={st.slotMilestoneText}>{lockedSlotTip.tooltip}</Text>
                    {lockedSlotTip.lockKind === 'shop' && save.workshopUnlocked && onOpenCamp && (
                      <TouchableOpacity
                        testID="preview-slot-open-workshop"
                        onPress={() => onOpenCamp('workshop')}
                        style={st.slotMilestoneBtn}
                      >
                        <Text style={st.slotMilestoneBtnText}>Workshop ›</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {understudyIdx === 0 && (
                  <View style={st.understudyWarn} testID="preview-understudy-warning">
                    <Icon name="lorc/two-shadows" size={14} color="#92400E" />
                    <Text style={st.understudyWarnText}>Understudy is first on your belt — tap it and press ▶ below to move right and copy!</Text>
                  </View>
                )}
                {understudyIdx > 0 && understudyTarget && (
                  <View style={st.understudyLink} testID="preview-understudy-link">
                    <Icon name="lorc/two-shadows" size={14} color="#0F766E" />
                    <Text style={st.understudyLinkText}>Understudy ← copies {understudyTarget.name}</Text>
                  </View>
                )}

                <View style={st.carouselMetaRow}>
                  <Text style={st.carouselCount}>
                    {selectedSynergies.length > 0
                      ? `${filteredCarouselWeapons.length} of ${armoryWeapons.length} weapon${armoryWeapons.length === 1 ? '' : 's'} match`
                      : `${armoryWeapons.length} weapon${armoryWeapons.length === 1 ? '' : 's'} unlocked`}
                  </Text>
                  <Text style={st.carouselHint} numberOfLines={1}>Tap to view details · 2× tap to equip</Text>
                </View>

                {/* Compact 25-chip (30-node) multi-select Synergy Filter Strip including Time & Shields */}
                {save.armory.length >= 6 && (
                  <View style={st.synergyFilterWrap} testID="preview-synergy-filters">
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={st.chipStrip}
                      testID="preview-synergy-filter-bar"
                    >
                      {SYNERGY_FILTER_GROUPS.map(group => {
                        const active = isSynergyGroupActive(selectedSynergies, group.id);
                        const subCount = group.expandable
                          ? group.attrs.filter(a => selectedSynergies.includes(a)).length
                          : 0;
                        return (
                          <TouchableOpacity
                            key={group.id}
                            testID={`preview-synergy-group-${group.id}`}
                            onPress={() => {
                              sfx('click');
                              setSelectedSynergies(prev => toggleSynergyFilterGroup(prev, group.id));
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
                              {subCount > 0 ? ` (${subCount})` : ''}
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

                    {expandedTraitGroups.map(group => {
                      const anySelected = selectedSynergies.includes(group.id);
                      return (
                        <View
                          key={group.id}
                          style={st.synergySubRow}
                          testID={`preview-synergy-subrow-${group.id}`}
                        >
                          <Text style={st.synergySubLabel}>{group.label}:</Text>
                          <TouchableOpacity
                            testID={`preview-synergy-suball-${group.id}`}
                            onPress={() => {
                              sfx('click');
                              setSelectedSynergies(prev => selectSynergyGroupAll(prev, group.id));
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
                                testID={`preview-synergy-attr-${attr}`}
                                onPress={() => {
                                  sfx('click');
                                  setSelectedSynergies(prev => toggleSynergySubAttr(prev, attr));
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

                    {selectedSynergies.length > 0 && (
                      <View style={st.synergyControlsRow} testID="preview-synergy-controls">
                        {selectedSynergies.length >= 2 && (
                          <View style={st.matchModeToggle} testID="preview-synergy-mode-toggle">
                            <TouchableOpacity
                              testID="preview-synergy-mode-all"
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
                              testID="preview-synergy-mode-any"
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
                          testID="preview-synergy-clear"
                          onPress={() => {
                            sfx('click');
                            setSelectedSynergies([]);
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
                    const overlap = !isEquipped && charms.length > 0 ? beltSynergyOverlapWithOrder(id, charms) : [];
                    const topMeta = overlap.length > 0 ? getSynergyAttrMeta(overlap[0]) : null;
                    const evoUnlockedCount = unlockedEvolutionsForWeapon(save, id).length;
                    const matchedEvoCount = filterMatchByWeapon.get(id)?.matchingEvoIds.size ?? 0;
                    return (
                      <TouchableOpacity
                        key={id}
                        testID={`charm-${id}`}
                        onPress={() => handleCarouselPress(id)}
                        style={[
                          st.charm,
                          isEquipped && st.charmEquipped,
                          isViewing && st.charmViewing,
                        ]}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isEquipped }}
                        accessibilityLabel={`${w.name}${isEquipped ? ', equipped' : ''}${isViewing ? ', viewing details' : ''}. Tap to inspect, double-tap to ${isEquipped ? 'unequip' : 'equip'}`}
                      >
                        {isEquipped && (
                          <View style={st.equippedBadge} testID={`charm-equipped-${id}`}>
                            <Text style={st.equippedBadgeText}>Equipped ✓</Text>
                          </View>
                        )}
                        <WeaponAvatar weapon={w} size={34} triggerKey={charmTapCounts[id]} />
                        <Text style={[st.fighterName, { textAlign: 'center' }]} numberOfLines={2}>{w.name}{weaponLevelSuffix(wLevel)}</Text>
                        <View style={[st.kindDot, { backgroundColor: WEAPON_KINDS[weaponGuide(id).kind].color }]}>
                          <Text style={st.kindDotText}>{WEAPON_KINDS[weaponGuide(id).kind].label.toUpperCase()}</Text>
                        </View>
                        {evoUnlockedCount > 0 && (
                          <View style={st.evoPips}>
                            {Array.from({ length: evoUnlockedCount }, (_, pip) => (
                              <View key={pip} style={[st.evoPipDot, st.evoPipDotOn]} />
                            ))}
                          </View>
                        )}
                        {matchedEvoCount > 0 ? (
                          <View style={st.evoMatchCarouselTag} testID={`preview-evo-match-${id}`}>
                            <Icon name="lorc/crystal-shine" size={9} color={COLORS.canvasWhite} noShadow />
                            <Text style={st.evoMatchCarouselText} numberOfLines={1}>
                              {matchedEvoCount === 1 ? 'Evo Match' : `${matchedEvoCount} Evos`}
                            </Text>
                          </View>
                        ) : topMeta ? (
                          <View
                            style={[st.synergyTag, { backgroundColor: topMeta.paleBg, borderColor: topMeta.color }]}
                            testID={`preview-synergy-${id}`}
                          >
                            <Icon name={topMeta.icon} size={10} color={topMeta.color} noShadow />
                            <Text style={st.synergyTagText} numberOfLines={1}>
                              {overlap.length > 1 ? `${topMeta.label} +${overlap.length - 1}` : topMeta.label}
                            </Text>
                          </View>
                        ) : null}
                        {isViewing && (
                          <View style={st.viewingPill} testID={`charm-viewing-${id}`}>
                            <Text style={st.viewingPillText}>DETAILS</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                )}

                {/* Single focused weapon Action Bar + canonical WeaponExplainer */}
                {singleFocusedWeapon && (
                  <View style={st.focusedWeaponShell} testID="preview-charm-guide">
                    <View style={st.weaponActionBar} testID="preview-weapon-action-bar">
                      {focusedIsEquipped ? (
                        <View style={st.actionBarRow}>
                          <View style={st.actionStatusGroup}>
                            <View style={st.actionEquippedPill}>
                              <Text style={st.actionEquippedPillText}>Equipped ✓</Text>
                            </View>
                            {charms.length > 1 && (onApplyLoadout || onReorderCharm) && (
                              <View style={st.nudgeRow}>
                                <TouchableOpacity
                                  testID={`preview-slot-left-${focusedSlotIdx}`}
                                  disabled={focusedSlotIdx === 0}
                                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                                  onPress={() => handleReorder(focusedSlotIdx, focusedSlotIdx - 1)}
                                  style={[st.nudgeBtn, focusedSlotIdx === 0 && st.nudgeBtnDisabled]}
                                  accessibilityLabel={`Move ${singleFocusedWeapon.name} left`}
                                >
                                  <Text style={st.nudgeText}>◀</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  testID={`preview-slot-right-${focusedSlotIdx}`}
                                  disabled={focusedSlotIdx >= charms.length - 1}
                                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                                  onPress={() => handleReorder(focusedSlotIdx, focusedSlotIdx + 1)}
                                  style={[st.nudgeBtn, focusedSlotIdx >= charms.length - 1 && st.nudgeBtnDisabled]}
                                  accessibilityLabel={`Move ${singleFocusedWeapon.name} right`}
                                >
                                  <Text style={st.nudgeText}>▶</Text>
                                </TouchableOpacity>
                              </View>
                            )}
                          </View>
                          <TouchableOpacity
                            testID="preview-equip-btn"
                            onPress={() => handleToggleEquipFocused(singleFocusedWeapon.id)}
                            style={st.unequipBtn}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Unequip ${singleFocusedWeapon.name}`}
                          >
                            <Text style={st.unequipBtnText}>Unequip</Text>
                          </TouchableOpacity>
                        </View>
                      ) : !charmsFull ? (
                        <View style={st.actionBarRow}>
                          <Text style={st.actionStatusText} numberOfLines={1}>
                            Not equipped · {charms.length}/{slots} equipped
                          </Text>
                          <TouchableOpacity
                            testID="preview-equip-btn"
                            onPress={() => handleToggleEquipFocused(singleFocusedWeapon.id)}
                            style={st.equipBtn}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Equip ${singleFocusedWeapon.name}`}
                          >
                            <Icon name="lorc/crossed-swords" size={14} color={INK} noShadow />
                            <Text style={st.equipBtnText}>Equip</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <View style={st.swapBarWrap}>
                          <Text style={st.swapBarTitle} testID="preview-belt-full-note">
                            Belt full ({charms.length}/{slots}) — tap a weapon to swap in {singleFocusedWeapon.name}:
                          </Text>
                          <View style={st.swapChipRow}>
                            {charms.map((eqId, idx) => {
                              const eqW = getArmoryWeapon(eqId, builds);
                              if (!eqW) return null;
                              return (
                                <TouchableOpacity
                                  key={eqId}
                                  testID={`preview-swap-slot-${idx}`}
                                  onPress={() => handleSwapIntoSlot(idx, singleFocusedWeapon.id)}
                                  style={st.swapChip}
                                  activeOpacity={0.85}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Swap ${singleFocusedWeapon.name} in, replacing ${eqW.name}`}
                                >
                                  <WeaponAvatar weapon={eqW} size={18} />
                                  <Text style={st.swapChipText} numberOfLines={1}>
                                    {eqW.name}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      )}
                    </View>
                    <WeaponExplainer
                      key={singleFocusedWeapon.id}
                      weapon={singleFocusedWeapon}
                      build={builds[singleFocusedWeapon.id]}
                      badge={focusedIsEquipped ? 'Equipped ✓' : charmsFull ? 'Belt full' : 'Preview'}
                      evolutionMode={evolutionsOn || (save.unlockedWeaponEvolutions?.length ?? 0) > 0 ? 'select' : 'none'}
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

      <View style={[st.footer, isShortLandscape && st.footerCompactLandscape]}>
        {lock ? (
          <View style={st.locked}>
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
          <View style={st.footerActions}>
            {onTestLoadout && !practice && (
              <Btn
                testID="preview-test-loadout"
                small={isShortLandscape}
                variant="secondary"
                label="Practice"
                icon="lorc/target-dummy"
                onPress={onTestLoadout}
                style={{ flex: 0.9 }}
              />
            )}
            <SpotlightTarget id="preview:play-btn" style={{ flex: 1.3 }}>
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
          </View>
        )}
      </View>
    </>
  );
};

const LessonCard: React.FC<{ mech: MechanicDef; isNew: boolean; onMore: () => void; onOpenCamp?: Props['onOpenCamp'] }> = ({ mech, isNew, onMore, onOpenCamp }) => (
  <View testID="preview-lesson" style={[st.lesson, isNew && st.lessonNew]}>
    <View style={st.lessonHead}>
      <View style={[st.lessonIcon, isNew && st.lessonIconNew]}>
        <Icon name={mech.icon} size={20} color={INK} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.lessonEyebrow}>{isNew ? 'NEW RULE' : 'TIP'}</Text>
        <Text style={st.lessonTitle}>{mech.title}</Text>
      </View>
    </View>
    <Text style={st.lessonText}>{mech.tagline}</Text>
    {isNew && mech.demo && <DemoView demo={mech.demo} light compact />}
    <View style={st.lessonFooter}>
      {mech.camp && onOpenCamp && (
        <Btn testID="preview-lesson-camp" small variant="secondary" icon="lorc/campfire" label={mech.camp.label} onPress={() => onOpenCamp(mech.camp!.tab)} />
      )}
      <TouchableOpacity
        testID="preview-lesson-more"
        onPress={onMore}
        activeOpacity={0.75}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel={`Read full guide for ${mech.title}`}
        style={st.lessonMoreBtn}
      >
        <Text style={st.lessonMore}>Read details ›</Text>
      </TouchableOpacity>
    </View>
  </View>
);

const Rule: React.FC<{ icon: IconName; text: string }> = ({ icon, text }) => (
  <View style={st.rule}>
    <Icon name={icon} size={18} color={INK} />
    <Text style={st.ruleText}>{text}</Text>
  </View>
);

const st = StyleSheet.create({
  layer: { zIndex: 100, elevation: 100 },
  backdrop: { position: 'absolute', backgroundColor: 'rgba(18,18,18,0.55)' },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '94%', backgroundColor: COLORS.canvasWhite, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 3, borderColor: INK, overflow: 'hidden' },
  sheetCompactLandscape: { maxWidth: 640, maxHeight: '96%' },
  header: { padding: 16, gap: 10, borderBottomWidth: 2, borderBottomColor: INK },
  headerCompactLandscape: { paddingHorizontal: 12, paddingVertical: 6, gap: 0 },
  compactHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compactTitleLine: { flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'nowrap' },
  levelId: { flex: 1, flexShrink: 1, marginRight: 6, fontWeight: '900', letterSpacing: 1.5, fontSize: 12 },
  levelIdCompact: { fontWeight: '900', letterSpacing: 1, fontSize: 10.5, flexShrink: 1 },
  levelNameCompact: { flex: 1, flexShrink: 1, fontSize: 15, fontWeight: '900', color: INK },
  headerRightRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  scoresBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  scoresBtnCompact: { height: 30, paddingHorizontal: 8, borderRadius: 15 },
  scoresBtnText: { fontSize: 11.5, fontWeight: '900', color: INK, letterSpacing: 0.4 },
  close: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  closeCompact: { width: 30, height: 30, borderRadius: 15 },
  closeText: { fontSize: 15, fontWeight: '900', color: INK },
  foeRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  foePortrait: { width: 98, height: 98, borderRadius: 49, borderWidth: 3, borderBottomWidth: 6, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  foePortraitCompact: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  foeBoss: { width: 108, height: 108, borderRadius: 54, backgroundColor: COLORS.actionYellow },
  foeBossCompact: { backgroundColor: COLORS.actionYellow },
  foeElite: { backgroundColor: '#5B2333', borderColor: COLORS.deepOnyx },
  foePractice: { backgroundColor: '#F6E3A8' },
  enemyHpBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEE2E2',
    borderWidth: 1.5,
    borderColor: '#DC2626',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  enemyHpBadgeCompact: { paddingHorizontal: 7, paddingVertical: 1.5, gap: 4 },
  enemyHpText: { fontSize: 13, fontWeight: '900', color: '#991B1B' },
  enemyHpTextCompact: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#991B1B' },
  practiceTag: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: INK, opacity: 0.8 },
  practiceBox: { gap: 4, backgroundColor: '#FBF3D6', borderRadius: 8, padding: 10, borderWidth: 1.5, borderColor: '#8A6420' },
  practiceTitle: { fontWeight: '900', fontSize: 14, color: INK },
  levelName: { fontSize: 24, fontWeight: '900', color: INK },
  foeName: { fontSize: 14, fontWeight: '700', color: INK, opacity: 0.8 },
  bubble: { alignSelf: 'flex-start', backgroundColor: COLORS.canvasWhite, borderWidth: 2, borderColor: INK, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginLeft: 20 },
  bubbleInline: { marginLeft: 0, alignSelf: 'stretch' },
  bubbleText: { fontStyle: 'italic', color: INK, fontSize: 13 },
  // Physical folder-tab bar: active tab blends directly into the white panel below
  tabBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 0, backgroundColor: COLORS.paperBeige, borderBottomWidth: 2, borderBottomColor: INK },
  tabBarCompactLandscape: { paddingHorizontal: 10, paddingTop: 4 },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 42, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderWidth: 2, borderBottomWidth: 0, paddingHorizontal: 10 },
  tabBtnCompactLandscape: { minHeight: 32, paddingHorizontal: 8 },
  tabBtnActive: { backgroundColor: COLORS.canvasWhite, borderColor: INK, marginBottom: -2, paddingBottom: 2 },
  tabBtnInactive: { backgroundColor: '#E5DFD5', borderColor: '#BDB5A8', marginBottom: 0 },
  tabBtnText: { fontSize: 13, fontWeight: '900', letterSpacing: 0.3, color: INK },
  tabBtnTextInactive: { color: '#57534E', fontWeight: '800' },
  bodyScroll: { flexShrink: 1, minHeight: 0 },
  body: { padding: 16, gap: 12 },
  bodyCompactLandscape: { padding: 10, gap: 8 },
  rewardsHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  cumulativeHint: { fontSize: 11.5, fontWeight: '700', color: '#0F766E' },
  beltInfoBanner: { backgroundColor: '#F0FDFA', borderRadius: 10, borderWidth: 1.5, borderColor: '#99F6E4', paddingHorizontal: 10, paddingVertical: 8 },
  beltInfoText: { fontSize: 12.5, lineHeight: 17, fontWeight: '700', color: '#115E59' },
  bringingCard: { backgroundColor: '#F8F6F1', borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', padding: 10, gap: 6 },
  bringingHint: { fontSize: 12, fontWeight: '700', color: '#57534E' },
  summaryCard: { backgroundColor: COLORS.paperBeige, borderRadius: 12, borderWidth: 2, borderColor: INK, padding: 10, gap: 8 },
  summaryHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  summaryTitle: { fontSize: 14, fontWeight: '900', color: INK, flexShrink: 1 },
  summaryHint: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.65, flexShrink: 1 },
  summaryCta: { backgroundColor: COLORS.actionYellow, borderRadius: 7, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 9, paddingVertical: 5 },
  summaryCtaText: { fontSize: 11, fontWeight: '900', color: INK, letterSpacing: 0.8 },
  summaryPassives: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  summaryPassiveChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.canvasWhite, borderRadius: 6, borderWidth: 1, borderColor: '#C5BCB0', paddingHorizontal: 7, paddingVertical: 3 },
  summaryPassiveText: { fontSize: 11, fontWeight: '800', color: INK, flexShrink: 1 },
  summaryEvo: { fontSize: 11, fontWeight: '800', color: TONE.combo },
  beltHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  slotSmall: { width: 38, height: 38 },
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
  carouselCount: { fontSize: 11, fontWeight: '800', color: INK, opacity: 0.78 },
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
  lesson: { gap: 8, padding: 11, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', backgroundColor: '#F9F6EF' },
  lessonNew: { borderColor: '#C9BFA9', backgroundColor: '#FBF8F0' },
  lessonHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lessonIcon: { width: 36, height: 36, borderRadius: 9, borderWidth: 1.5, borderColor: '#C5BCB0', backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  lessonIconNew: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  lessonEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: '#9A5B00' },
  lessonTitle: { flexShrink: 1, fontSize: 16, fontWeight: '900', color: INK },
  lessonFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  lessonMoreBtn: { paddingVertical: 2 },
  lessonMore: { fontSize: 12, fontWeight: '800', color: '#0F766E', textDecorationLine: 'underline' },
  lessonText: { flexShrink: 1, fontSize: 14, lineHeight: 19, fontWeight: '600', color: INK },
  bringing: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  bringingLabel: { fontWeight: '900', letterSpacing: 2, fontSize: 11, color: INK, opacity: 0.7 },
  bringingItem: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0, maxWidth: '100%', backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingLeft: 4, paddingRight: 9, paddingVertical: 2 },
  bringingName: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: INK },
  rules: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.paperBeige, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, borderWidth: 1.5, borderColor: INK },
  ruleText: { fontWeight: '800', fontSize: 13, color: INK },
  abilityText: { flex: 1, color: INK, fontSize: 13 },
  goal: { gap: 6, padding: 10, borderRadius: 8, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite },
  goalDone: { backgroundColor: '#F4F1EC', borderColor: TONE.spentEdge },
  goalTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  goalText: { flex: 1, fontWeight: '800', color: INK, fontSize: 14 },
  doneMark: { color: COLORS.logicTeal, fontWeight: '900', fontSize: 16 },
  goalRewards: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  coinChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: TONE.coinPale, borderRadius: 999, borderWidth: 1.5, borderColor: TONE.coin, paddingHorizontal: 8, paddingVertical: 2 },
  coinChipText: { fontWeight: '900', color: '#7A5600', fontSize: 13 },
  unlockChip: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0, backgroundColor: COLORS.deepOnyx, borderRadius: 999, paddingLeft: 3, paddingRight: 10, paddingVertical: 2, maxWidth: '100%' },
  unlockText: { flexShrink: 1, fontWeight: '800', color: COLORS.actionYellow, fontSize: 12 },
  chipDone: { backgroundColor: '#EAE5DD', borderColor: TONE.spentEdge, paddingLeft: 8 },
  section: { fontWeight: '900', letterSpacing: 2, fontSize: 12, color: INK, marginTop: 4 },
  sectionHint: { fontWeight: '600', letterSpacing: 0, fontSize: 11, opacity: 0.7 },
  note: { fontSize: 12, color: INK, opacity: 0.7 },
  fighter: { width: 112, alignItems: 'center', padding: 8, borderRadius: 10, borderWidth: 2, borderColor: TONE.spentEdge, backgroundColor: COLORS.paperBeige, gap: 2 },
  fighterSel: { borderColor: INK, backgroundColor: COLORS.actionYellow, borderBottomWidth: 4 },
  fighterName: { fontSize: 11, fontWeight: '800', color: INK },
  fighterLvl: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.75 },
  rec: { position: 'absolute', top: -6, right: -4, backgroundColor: COLORS.tealSurface, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1, borderColor: INK },
  recText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.6 },
  charm: { width: 112, alignItems: 'center', padding: 8, borderRadius: 10, borderWidth: 2, borderColor: '#C5BCB0', backgroundColor: COLORS.paperBeige, gap: 3, position: 'relative' },
  charmSel: { backgroundColor: COLORS.actionYellow, borderColor: INK, borderBottomWidth: 4 },
  charmEquipped: { backgroundColor: '#ECFDF5', borderColor: '#0F766E', borderWidth: 2 },
  charmViewing: { borderColor: INK, borderWidth: 3 },
  equippedBadge: { position: 'absolute', top: -7, right: -4, backgroundColor: '#0F766E', borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 1, zIndex: 2 },
  equippedBadgeText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.2 },
  viewingPill: { marginTop: 2, backgroundColor: INK, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1.5 },
  viewingPillText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.5 },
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
  kindDot: { borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, marginTop: 2 },
  kindDotText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.2, color: COLORS.canvasWhite },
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
  slotLockedLabel: { fontSize: 8.5, fontWeight: '900', color: '#78716C', letterSpacing: 0.3 },
  slotLockedLabelSmall: { fontSize: 7.5, fontWeight: '900', color: '#78716C' },
  slotEvoDot: { position: 'absolute', top: -4, right: -4, width: 14, height: 14, borderRadius: 7, backgroundColor: '#F3E8FF', borderWidth: 1.5, borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  slotMilestoneTip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFBEB', borderRadius: 8, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 9, paddingVertical: 6 },
  slotMilestoneText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  slotMilestoneBtn: { backgroundColor: COLORS.actionYellow, borderRadius: 6, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 7, paddingVertical: 4 },
  slotMilestoneBtnText: { fontSize: 11, fontWeight: '900', color: INK },
  evoPips: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  evoPipDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#DDD6CA', borderWidth: 1, borderColor: '#A8A29E' },
  evoPipDotOn: { backgroundColor: '#7C3AED', borderColor: INK },
  synergyTag: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1, maxWidth: '100%' },
  synergyTagText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK },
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
  cauldronPurse: { fontSize: 12, fontWeight: '900', color: '#92400E' },
  wagerRow: { flexDirection: 'row', gap: 6 },
  wagerBtn: { flex: 1, minHeight: 44, paddingHorizontal: 6, paddingVertical: 6, borderRadius: 9, borderWidth: 2, borderColor: TONE.spentEdge, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center', gap: 2 },
  wagerBtnSel: { borderColor: INK, borderBottomWidth: 4, backgroundColor: COLORS.actionYellow },
  wagerBtnDisabled: { opacity: 0.45 },
  wagerBtnTitle: { fontSize: 11, fontWeight: '900', color: INK, textAlign: 'center' },
  wagerBtnTitleSel: { color: INK },
  wagerBtnSub: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.8, textAlign: 'center' },
  cauldronSummary: { fontSize: 11, fontWeight: '700', color: '#78350F', lineHeight: 16 },
  footer: { padding: 14, borderTopWidth: 2, borderTopColor: INK, backgroundColor: COLORS.paperBeige },
  footerCompactLandscape: { paddingHorizontal: 12, paddingVertical: 7 },
  footerActions: { flexDirection: 'row', gap: 8 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  lockedText: { color: INK, fontWeight: '700', flexShrink: 1 },
});

export default LevelPreview;
