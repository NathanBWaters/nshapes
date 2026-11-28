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
 *     + 3 saved Loadout Presets, single focused `WeaponExplainer`, Evolutions,
 *     and Arcana.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, BackHandler, TextInput } from 'react-native';
import Animated, { ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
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
import type { CharacterName } from '@/types';
import type { AdventureSave, ArcanaId, LevelDef, MechanicDef } from '../types';
import { getBiome } from '../data/biomes';
import { foeDisplay, levelFoe } from '../data/foes';
import { getMechanic } from '../data/mechanics';
import { FIGHTERS, getFighter } from '../data/fighters';
import { getPassive } from '../data/passives';
import { ARCANA } from '../data/arcana';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { getArmoryWeapon, weaponLevelSuffix } from '../data/armory';
import { WEAPON_KINDS, weaponGuide } from '../data/weaponGuide';
import { WEAPON_ROLES, type WeaponRole } from '../data/weaponRoles';
import WeaponExplainer from './WeaponExplainer';
import { getWeaponEvolution } from '../data/evolutions';
import { getLevel } from '../data/levels';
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
  ArcanaCard,
  FighterPassivesList,
  FoeAbilityCard,
  HazardNotices,
  SynergySummaryChips,
  WeaponEvolutionChip,
} from './SharedCards';
import { starGoals } from '../engine/challenges';
import {
  arcanaSlots,
  equipWeaponEvolution,
  fighterStarsSpent,
  charmSlots,
  equippedArcanaOf,
  equippedCharms,
  equippedEvolutionOf,
  getLockReason,
  unlockedEvolutionsForWeapon,
  weaponLevel,
  weaponBuilds,
} from '../progress';
import {
  DEFAULT_PRESET_NAMES,
  applyLoadoutPreset,
  autoBuildLoadout,
  filterAndSortArmory,
  loadLoadoutPresets,
  reorderCharmSlots,
  type ArmoryQuickFilter,
  type ArmorySortMode,
  type LoadoutPreset,
} from '../loadoutPresets';
import { startingLoadout } from '../loadout';
import { useColorblind } from '@/utils/cardColors';
import {
  beltSynergyAttrSet,
  beltSynergyOverlap,
  getSynergyAttrMeta,
  summarizeBeltSynergies,
} from '../ui/synergyMeta';
import { buildBeltSlotDescriptors, type BeltSlotDescriptor } from '../ui/evolutionViewModel';
import { companionVoice, shouldShowPassiveHud } from '../coach';
import CompanionBubble from './CompanionBubble';
import { DemoView } from './MechanicIntro';
import { Btn, Heart, INK, Skulls, StarRow, TONE } from './ui';
import { Silhouette, UnlockableAvatar, describeRewardUnlocks } from './rewards';

const ATTR_ICONS = { shape: 'lorc/diamond-hard', color: 'lorc/crystal-shine', number: 'lorc/cycle', shading: 'lorc/stone-block', background: 'lorc/field' } as const;

type PreviewTab = 'briefing' | 'loadout';

const QUICK_FILTERS: { id: ArmoryQuickFilter; label: string; icon?: IconName }[] = [
  { id: 'all', label: 'All' },
  { id: 'synergy', label: 'Synergy', icon: 'lorc/linked-rings' },
  { id: 'hasEvo', label: 'Has Evo', icon: 'lorc/crystal-shine' },
  { id: 'equipped', label: 'Equipped' },
  { id: 'lv2plus', label: 'Lv 2+' },
];

const SORT_MODES: { id: ArmorySortMode; label: string }[] = [
  { id: 'synergy', label: 'Synergy First' },
  { id: 'level', label: 'Highest Lv' },
  { id: 'az', label: 'A–Z' },
];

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
  /** Equip the Arcana (swapping out the oldest when full), take it off if worn */
  onSelectArcana?: (id: ArcanaId) => void;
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
  const [shown, setShown] = useState<LevelDef | null>(level);
  const [closing, setClosing] = useState(false);
  const [foeCue, setFoeCue] = useState(0);
  const dim = useSharedValue(level ? 1 : 0);
  const rise = useSharedValue(level ? 0 : SHEET_RISE);
  const fade = useSharedValue(level ? 1 : 0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOpen = useRef(!!level);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const finishExit = useCallback(() => {
    if (wasOpen.current) return;
    setShown(null);
    setClosing(false);
  }, []);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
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
  }, [level, exit, reduced, dim, rise, fade, finishExit]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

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
      <View style={st.overlay} pointerEvents={closing ? 'none' : 'box-none'}>
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View style={[st.sheet, sheetStyle]}>
          <SheetContent {...props} level={shown} foeCue={foeCue} />
        </Animated.View>
      </View>
    </View>
  );
};

const SheetContent: React.FC<Props & { level: LevelDef; foeCue: number }> = ({
  level,
  save,
  onClose,
  onPlay,
  onSelectFighter,
  onSelectCharm,
  onSelectEvolution,
  onJumpToBounty,
  onSelectArcana,
  onShowMechanic,
  onOpenCamp,
  onToggleTailwind,
  onSelectWager,
  onApplyLoadout,
  onReorderCharm,
  onTestLoadout,
  initialTab = 'briefing',
  foeCue,
}) => {
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const [activeTab, setActiveTab] = useState<PreviewTab>(initialTab);
  const [charmTapCounts, setCharmTapCounts] = useState<Record<string, number>>({});
  /** Single focused weapon explained below the shelf (never stacks 6 open explainers) */
  const [focusCharm, setFocusCharm] = useState<string | null>(null);
  const [lockedSlotTip, setLockedSlotTip] = useState<BeltSlotDescriptor | null>(null);
  const [localTailwind, setLocalTailwind] = useState<boolean>(Boolean(save.tailwindActive));
  const [localWager, setLocalWager] = useState<CauldronWagerTier>(save.cauldronWager ?? 0);
  /** [GP-21] Filter, sort (`synergy` default on LevelPreview), search, slot reorder & Auto-Equip undo */
  const [quickFilter, setQuickFilter] = useState<ArmoryQuickFilter>('all');
  const [roleFilter, setRoleFilter] = useState<WeaponRole | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<ArmorySortMode>('synergy');
  /** Frozen belt snapshot for carousel sorting so inspecting or equipping never shuffles tiles out from under you */
  const [sortAnchorCharms, setSortAnchorCharms] = useState<string[]>(() => equippedCharms(save));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [autoUndo, setAutoUndo] = useState<{ prevSave: AdventureSave; summary: string } | null>(null);
  const [presets] = useState<(LoadoutPreset | null)[]>(() => loadLoadoutPresets());
  const lastCharmTapRef = useRef<{ id: string; at: number } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setSelectedSlot(null);
    setAutoUndo(null);
    setLockedSlotTip(null);
    setSortAnchorCharms(equippedCharms(save));
    lastCharmTapRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const stuckNudgeActive = shouldEnableLossStreakNudge(level, save);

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
  const texts = starGoals(level, foe.name);
  const goals = starRewards(level).map((reward, i) => ({ star: i + 1, text: texts[i], reward }));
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
  const charms = equippedCharms(save);
  const slots = charmSlots(save);
  const arcana = equippedArcanaOf(save);
  const builds = weaponBuilds(save);
  const beltSlots = useMemo(() => buildBeltSlotDescriptors(save), [save]);
  const beltSynergyLinks = useMemo(() => summarizeBeltSynergies(charms), [charms]);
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
  const trialFighter = isFighterTrial(level) ? FIGHTERS.find(f => f.signature === level.introduces) : undefined;
  const charmsTaught = level.introduces === 'charm' || save.seenMechanics.includes('charm') || save.armory.length > slots || practice;
  const showPassives = gearOn && shouldShowPassiveHud(level, save);
  const hasLoadoutTab =
    gearOn &&
    (charmsTaught ||
      save.unlockedFighters.length > 1 ||
      save.unlockedArcana.length > 0 ||
      showPassives);

  const filteredWeapons = useMemo(
    () =>
      filterAndSortArmory(
        { ...save, charms: sortAnchorCharms },
        {
          quick: quickFilter,
          role: roleFilter,
          query: searchQuery,
          sort: sortMode,
        }
      ),
    [save, sortAnchorCharms, quickFilter, roleFilter, searchQuery, sortMode]
  );

  const sortOrderStale =
    (sortMode === 'synergy' || quickFilter === 'synergy' || quickFilter === 'equipped') &&
    charms.join(',') !== sortAnchorCharms.join(',');
  const hasActiveFilters = quickFilter !== 'all' || roleFilter !== 'all' || searchQuery.trim().length > 0;

  const refreshSortOrder = (nextCharms: readonly string[] = charms) => {
    setSortAnchorCharms([...nextCharms]);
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
    if (onSelectArcana) {
      for (const oldA of arcana) {
        if (!nextSave.equippedArcana.includes(oldA)) onSelectArcana(oldA);
      }
      for (const newA of nextSave.equippedArcana) {
        if (!arcana.includes(newA)) onSelectArcana(newA);
      }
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

  const handleAutoEquip = () => {
    const prevSave = save;
    const result = autoBuildLoadout(save, level);
    setAutoUndo({ prevSave, summary: result.summary });
    setSelectedSlot(null);
    refreshSortOrder(result.save.charms);
    applySaveFallback(result.save);
  };

  const handleApplyPreset = (preset: LoadoutPreset) => {
    const nextSave = applyLoadoutPreset(save, preset);
    setSelectedSlot(null);
    refreshSortOrder(nextSave.charms);
    applySaveFallback(nextSave);
  };

  /** Single focused weapon for Loadout's canonical WeaponExplainer (never stacks 6!) */
  const singleFocusedId = focusCharm ?? charms[0] ?? filteredWeapons[0]?.id ?? null;
  const singleFocusedWeapon = singleFocusedId ? getArmoryWeapon(singleFocusedId, builds) : undefined;
  const focusedSlotIdx = singleFocusedWeapon ? charms.indexOf(singleFocusedWeapon.id) : -1;
  const focusedIsEquipped = focusedSlotIdx >= 0;

  return (
    <>
      <View style={[st.header, { backgroundColor: biome.colors.sky }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={[st.levelId, { color: biome.colors.ink }]} numberOfLines={1}>
            {biome.name.toUpperCase()}{practice ? ' · PRACTICE' : ` · ${level.id}${level.isBoss ? ' · BOSS' : ''}${level.branchOf ? (isFighterTrial(level) ? ' · TRIAL' : ' · ELITE') : ''}`}
          </Text>
          <TouchableOpacity
            testID="preview-close"
            onPress={onClose}
            style={st.close}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Close level preview"
          >
            <Text style={st.closeText}>✕</Text>
          </TouchableOpacity>
        </View>
        <View style={st.foeRow}>
          <View style={[st.foePortrait, level.isBoss && st.foeBoss, level.branchOf && !practice && st.foeElite, practice && st.foePractice]}>
            <EnemyAvatar
              testID="preview-enemy-avatar"
              enemy={foe}
              size={level.isBoss ? 78 : 68}
              mood={level.isBoss ? 'enraged' : practice ? 'idle' : 'menacing'}
              reaction={foeCue > 0 ? { type: 'entrance', id: foeCue } : null}
              interactive
            />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[st.levelName, { fontSize: scaleText(24, textScale) }]}>{level.name}</Text>
            <Text style={[st.foeName, { fontSize: scaleText(14, textScale) }]}>vs {level.foes.length > 1 ? `${level.foes.length} waves` : foe.name}</Text>
            {practice ? <Text style={st.practiceTag}>NO STARS · NO CLOCK · NO LOSING</Text> : <Skulls n={level.difficulty} />}
          </View>
        </View>
        {level.foes[level.foes.length - 1].taunt && (
          <View style={st.bubble}><Text style={[st.bubbleText, { fontSize: scaleText(13, textScale) }]}>“{level.foes[level.foes.length - 1].taunt}”</Text></View>
        )}
      </View>

      {/* [UI-20] Clean 2-tab segmented switcher: Briefing | Loadout */}
      {hasLoadoutTab && (
        <View style={st.tabBar} testID="preview-tabs">
          <TouchableOpacity
            testID="preview-tab-briefing"
            onPress={() => setActiveTab('briefing')}
            style={[st.tabBtn, activeTab === 'briefing' && st.tabBtnOn]}
            activeOpacity={0.85}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'briefing' }}
          >
            <Icon name="lorc/open-book" size={14} color={INK} />
            <Text style={st.tabBtnText}>BRIEFING</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="preview-tab-loadout"
            onPress={() => setActiveTab('loadout')}
            style={[st.tabBtn, activeTab === 'loadout' && st.tabBtnOn]}
            activeOpacity={0.85}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'loadout' }}
          >
            <Icon name="lorc/gems" size={14} color={INK} />
            <Text style={st.tabBtnText}>LOADOUT ({charms.length}/{slots})</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView contentContainerStyle={st.body} bounces={false}>
        {/* ═══════════════════════ BRIEFING TAB ═══════════════════════ */}
        {activeTab === 'briefing' && (
          <>
            {level.id === '1-1' ? (
              best === 0 ? (
                <CompanionBubble
                  testID="preview-coach"
                  character={fighter.name}
                  mood="victory"
                  text={`${companionVoice(fighter.name).hello} ${foe.name} has a star shard. I’ll show you how to win it back!`}
                />
              ) : null
            ) : practice ? null : (
              <LessonCard mech={mech} isNew={isNew} onMore={() => onShowMechanic(level.introduces)} onOpenCamp={onOpenCamp} />
            )}

            {trialFighter && save.unlockedFighters.includes(trialFighter.name) && save.selectedFighter !== trialFighter.name && (
              <View testID="preview-trial-fighter-nudge" style={st.trialNudge}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={st.evoName}>Built for {trialFighter.name}</Text>
                  <Text style={st.evoHintSub}>This trial showcases {trialFighter.name}’s two passives.</Text>
                </View>
                <Btn small testID="preview-switch-trial-fighter" label={`Switch to ${trialFighter.name}`} onPress={() => onSelectFighter(trialFighter.name)} />
              </View>
            )}

            <View style={st.rules}>
              {practice ? (
                <Rule icon="lorc/stopwatch" text="No clock" />
              ) : accuracy ? (
                <Rule icon="lorc/archery-target" text={`${Math.ceil(totalHp / 3)} matches`} />
              ) : (
                <Rule icon={timed ? 'lorc/stopwatch' : 'lorc/archery-target'} text={timed ? `${displayTimer}s` : `${displayMoves} moves`} />
              )}
              <View style={st.rule}><Heart size={16} /><Text style={st.ruleText}>{practice ? `${loadout.maxHearts ?? level.rules.hearts}, refilling` : displayHearts === 0 ? "Can't lose" : displayHearts}</Text></View>
              {!accuracy && <Rule icon="lorc/crossed-swords" text={practice ? '∞ HP' : `${totalHp} HP`} />}
              {level.rules.attributes.length >= 3 && (
                <View style={st.rule}>
                  <View style={{ flexDirection: 'row' }}>
                    {level.rules.attributes.map(a => <Icon key={a} name={ATTR_ICONS[a]} size={14} color={INK} />)}
                  </View>
                  <Text style={st.ruleText}>{level.rules.attributes.length} traits</Text>
                </View>
              )}
            </View>

            {level.foes.map((f, i) => (
              <FoeAbilityCard key={i} foe={foeDisplay(f)} />
            ))}

            {(() => {
              const parrySpec = resolveParrySpec(level, level.foes[level.foes.length - 1]);
              return parrySpec ? <ParryPreviewCard spec={parrySpec} testID="preview-parry" /> : null;
            })()}

            {level.rules.hazards && <HazardNotices hazards={level.rules.hazards} />}

            {practice && (
              <View style={st.practiceBox} testID="preview-practice">
                <Text style={st.practiceTitle}>Just for practice</Text>
                <Text style={st.abilityText}>
                  Nothing here earns stars or coins, and nothing is lost. Everything you have learned so far is switched on. Stay as long as you like.
                </Text>
                {!save.seenMechanics.includes('attr_number') && (save.stars['1-5'] ?? 0) === 0 && (
                  <Text style={st.abilityText}>
                    Heads up: the dummy’s board deals 1, 2 & 3 shapes at once — a sneak peek at the next trait!
                  </Text>
                )}
              </View>
            )}

            {/* Star goals: coins up front, unlocks kept secret */}
            {!practice && <Text style={st.section}>REWARDS</Text>}
            <View style={{ gap: 6 }}>
              {!practice && goals.map(g => {
                const done = best >= g.star;
                const unlocks = describeRewardUnlocks(g.reward, save);
                return (
                  <View key={g.star} style={[st.goal, done && st.goalDone]}>
                    <View style={st.goalTop}>
                      <StarRow stars={g.star} max={g.star} size={15} />
                      <Text style={[st.goalText, done && { opacity: 0.6 }]}>{g.text}</Text>
                      {done && <Text style={st.doneMark}>✓</Text>}
                    </View>
                    <View style={st.goalRewards}>
                      {!save.coinsUnlocked ? (
                        <View style={[st.coinChip, done && st.chipDone]} testID={`preview-shard-${g.star}`}>
                          <Icon name="lorc/flat-star" size={14} color={done ? TONE.spent : TONE.coin} />
                          <Text style={[st.coinChipText, done && { color: TONE.spent }]}>{done ? 'Shard won' : 'Star Shard'}</Text>
                        </View>
                      ) : (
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
                  </View>
                );
              })}
            </View>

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
                  +{FRIENDLY_TAILWIND.extraHearts} ♥ · +20% {timed ? 'clock' : 'moves'} · 25% slower Parries.{' '}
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
            )}

            {/* Early levels (before charms are taught): compact "WITH YOU" strip */}
            {gearOn && save.armory.length > 0 && !charmsTaught && (
              <View style={st.bringing} testID="preview-bringing">
                <Text style={st.bringingLabel}>WITH YOU</Text>
                {charms.map(id => {
                  const w = getArmoryWeapon(id, builds);
                  return w ? (
                    <View key={id} style={st.bringingItem}>
                      <WeaponAvatar weapon={w} size={22} />
                      <Text style={st.bringingName} numberOfLines={1}>{w.name}</Text>
                    </View>
                  ) : null;
                })}
              </View>
            )}

            {/* [UI-20] Compact 1-row Loadout summary card on Briefing ("Tap Loadout to swap") */}
            {hasLoadoutTab && (
              <View style={st.summaryCard} testID="preview-loadout-summary">
                <TouchableOpacity
                  testID="preview-open-loadout"
                  onPress={() => setActiveTab('loadout')}
                  activeOpacity={0.85}
                  style={st.summaryHead}
                  accessibilityRole="button"
                  accessibilityLabel="Tap Loadout to swap fighter, weapons, or Arcana"
                >
                  <FighterAvatar character={fighter.name} size={34} mood="idle" animate={false} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.summaryTitle} numberOfLines={1}>{fighter.name}</Text>
                    <Text style={st.summaryHint} numberOfLines={1}>Tap Loadout to swap</Text>
                  </View>
                  <View style={st.summaryCta}>
                    <Text style={st.summaryCtaText}>LOADOUT ›</Text>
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

                {save.armory.length > 0 && charmsTaught && (
                  <View style={st.slotRow} testID="preview-charm-slots">
                    {beltSlots.map(desc => {
                      if (!desc.unlocked) {
                        return (
                          <TouchableOpacity
                            key={`locked-${desc.slotNumber}`}
                            testID={`preview-slot-locked-${desc.slotNumber}`}
                            onPress={() => setActiveTab('loadout')}
                            hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                            style={[st.slot, st.slotSmall, st.slotLockedGhost]}
                            accessibilityLabel={`Locked weapon slot ${desc.slotNumber}: ${desc.tooltip}`}
                          >
                            <Icon name="lorc/padlock" size={10} color="#78716C" noShadow />
                            <Text style={st.slotLockedLabelSmall}>{desc.badgeLabel}</Text>
                          </TouchableOpacity>
                        );
                      }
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
                          style={[st.slot, st.slotSmall, { borderColor: INK, borderStyle: 'solid', backgroundColor: COLORS.canvasWhite }]}
                          accessibilityLabel={`${w.name} equipped in slot ${i + 1}`}
                        >
                          <WeaponAvatar weapon={w} size={22} />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          key={i}
                          testID={`preview-slot-${i}`}
                          onPress={() => setActiveTab('loadout')}
                          hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                          style={[st.slot, st.slotSmall]}
                          accessibilityLabel={`Empty weapon slot ${i + 1}`}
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
                          ? `${armedWeaponEvos.length} weapon evolution${armedWeaponEvos.length === 1 ? '' : 's'} armed`
                          : 'No evolution armed yet'}
                      </Text>
                    )}
                  </View>
                )}
              </View>
            )}
          </>
        )}

        {/* ═══════════════════════ LOADOUT TAB ═══════════════════════ */}
        {activeTab === 'loadout' && gearOn && (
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
                          size={42}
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
                  PASSIVES <Text style={st.sectionHint}>always on for {fighter.name}</Text>
                </Text>
                <FighterPassivesList fighter={fighter.name} testID="preview-passives" />
              </>
            )}

            {save.armory.length > 0 && charmsTaught && (
              <>
                <View style={st.beltHeaderRow}>
                  <Text style={[st.section, { marginTop: 0 }]}>
                    WEAPON BELT <Text style={st.sectionHint}>{charms.length}/{slots} · tap weapon to inspect</Text>
                  </Text>
                </View>

                {/* Fixed-height Weapon Belt + W1 / W2 / SHOP milestone ghost slots (never shifts carousel vertically!) */}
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
                          accessibilityLabel={`Locked weapon slot ${desc.slotNumber}: ${desc.tooltip}`}
                          style={[
                            st.slot,
                            st.slotLockedGhost,
                            lockedSlotTip?.slotNumber === desc.slotNumber && st.slotLockedGhostActive,
                          ]}
                        >
                          <Icon name="lorc/padlock" size={12} color="#78716C" noShadow />
                          <Text style={st.slotLockedLabel}>{desc.badgeLabel}</Text>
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
                          { borderColor: INK, borderStyle: 'solid', backgroundColor: COLORS.canvasWhite },
                          isInspected && st.slotSelected,
                        ]}
                        accessibilityLabel={`${w.name} in slot ${i + 1}. Tap to inspect`}
                      >
                        <WeaponAvatar weapon={w} size={26} />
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
                    <Text style={st.understudyWarnText}>Understudy is in Slot 1 — tap it and press ▶ below to move right and copy!</Text>
                  </View>
                )}
                {understudyIdx > 0 && understudyTarget && (
                  <View style={st.understudyLink} testID="preview-understudy-link">
                    <Icon name="lorc/two-shadows" size={14} color="#0F766E" />
                    <Text style={st.understudyLinkText}>Slot {understudyIdx + 1} Understudy ← COPIES {understudyTarget.name}</Text>
                  </View>
                )}

                {/* [GP-21] Auto-Equip for Foe + Saved Presets strip */}
                <View style={st.toolRow}>
                  <TouchableOpacity
                    testID="preview-auto-equip"
                    onPress={handleAutoEquip}
                    style={st.autoEquipBtn}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Auto-Equip for ${foe.name}`}
                  >
                    <Icon name="delapouite/sparkles" size={14} color={INK} />
                    <Text style={st.autoEquipText} numberOfLines={1}>Auto-Equip for Foe</Text>
                  </TouchableOpacity>
                  {autoUndo && (
                    <TouchableOpacity
                      testID="preview-auto-equip-undo"
                      onPress={() => {
                        refreshSortOrder(autoUndo.prevSave.charms);
                        applySaveFallback(autoUndo.prevSave);
                        setAutoUndo(null);
                      }}
                      style={st.undoBtn}
                    >
                      <Text style={st.undoText}>Undo</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {autoUndo && <Text style={st.autoNote}>{autoUndo.summary}</Text>}

                {presets.some(Boolean) && (
                  <View style={st.presetStrip} testID="preview-presets">
                    {([0, 1, 2] as const).map(idx => {
                      const p = presets[idx];
                      if (!p) return null;
                      return (
                        <TouchableOpacity
                          key={idx}
                          testID={`preview-preset-${idx}`}
                          onPress={() => handleApplyPreset(p)}
                          style={st.presetChip}
                          activeOpacity={0.85}
                        >
                          <Text style={st.presetChipText} numberOfLines={1}>
                            {p.name || DEFAULT_PRESET_NAMES[idx]} ({p.charms.length})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                {/* [GP-21] Compact Filter / Search / Sort strip (stable order while browsing/equipping) */}
                <View style={st.filterBox} testID="preview-armory-filters">
                  {save.armory.length >= 6 && (
                    <View style={st.searchRow}>
                      <Icon name="lorc/magnifying-glass" size={14} color={INK} />
                      <TextInput
                        testID="preview-armory-search"
                        value={searchQuery}
                        onChangeText={text => {
                          setSearchQuery(text);
                          refreshSortOrder();
                        }}
                        placeholder="Filter weapons..."
                        placeholderTextColor="rgba(56,56,56,0.5)"
                        style={st.searchInput}
                      />
                      {searchQuery.length > 0 && (
                        <TouchableOpacity
                          onPress={() => {
                            setSearchQuery('');
                            refreshSortOrder();
                          }}
                          accessibilityLabel="Clear weapon search"
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Text style={st.searchClear}>✕</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip}>
                    {QUICK_FILTERS.map(f => (
                      <TouchableOpacity
                        key={f.id}
                        testID={`preview-filter-${f.id}`}
                        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                        onPress={() => {
                          sfx('click');
                          setQuickFilter(f.id);
                          refreshSortOrder();
                        }}
                        style={[st.filterChip, quickFilter === f.id && st.filterChipOn]}
                      >
                        {f.icon && <Icon name={f.icon} size={11} color={INK} />}
                        <Text style={st.filterChipText}>{f.label}</Text>
                      </TouchableOpacity>
                    ))}
                    {SORT_MODES.map(m => (
                      <TouchableOpacity
                        key={m.id}
                        testID={`preview-sort-${m.id}`}
                        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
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
                  </ScrollView>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip}>
                    <TouchableOpacity
                      testID="preview-role-all"
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      onPress={() => {
                        sfx('click');
                        setRoleFilter('all');
                        refreshSortOrder();
                      }}
                      style={[st.roleChip, roleFilter === 'all' && st.roleChipOn]}
                    >
                      <Text style={[st.roleChipText, roleFilter === 'all' && st.roleChipTextOn]}>All Roles</Text>
                    </TouchableOpacity>
                    {WEAPON_ROLES.map(r => (
                      <TouchableOpacity
                        key={r.id}
                        testID={`preview-role-${r.id}`}
                        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                        onPress={() => {
                          sfx('click');
                          setRoleFilter(r.id);
                          refreshSortOrder();
                        }}
                        style={[st.roleChip, roleFilter === r.id && st.roleChipOn]}
                      >
                        <Text style={[st.roleChipText, roleFilter === r.id && st.roleChipTextOn]}>{r.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>

                {/* Carousel count, filter reset, & clear Tap=Inspect / 2×Tap=Equip guidance */}
                <View style={st.carouselMetaRow}>
                  <View style={st.carouselMetaLeft}>
                    <Text style={st.carouselCount}>
                      {filteredWeapons.length === save.armory.length
                        ? `${filteredWeapons.length} weapon${filteredWeapons.length === 1 ? '' : 's'}`
                        : `${filteredWeapons.length} of ${save.armory.length}`}
                    </Text>
                    {hasActiveFilters && (
                      <TouchableOpacity
                        testID="preview-filters-reset"
                        onPress={() => {
                          sfx('click');
                          setQuickFilter('all');
                          setRoleFilter('all');
                          setSearchQuery('');
                          refreshSortOrder();
                        }}
                        style={st.metaChipBtn}
                        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      >
                        <Text style={st.metaChipBtnText}>Reset</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {sortOrderStale ? (
                    <TouchableOpacity
                      testID="preview-resort"
                      onPress={() => {
                        sfx('click');
                        refreshSortOrder();
                      }}
                      style={st.resortChipBtn}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    >
                      <Icon name="lorc/cycle" size={11} color={COLORS.canvasWhite} noShadow />
                      <Text style={st.resortChipText}>Re-sort</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={st.carouselHint} numberOfLines={1}>Tap to inspect · 2× tap to equip</Text>
                  )}
                </View>

                {filteredWeapons.length === 0 ? (
                  <Text style={st.note} testID="preview-armory-empty">No weapons match this filter.</Text>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 6, paddingBottom: 6 }}>
                    {filteredWeapons.map(w => {
                      const id = w.id;
                      const slotIdx = charms.indexOf(id);
                      const isEquipped = slotIdx >= 0;
                      const isViewing = singleFocusedId === id;
                      const wLevel = weaponLevel(save, id);
                      const overlap = !isEquipped && charms.length > 0 ? beltSynergyOverlap(id, charms) : [];
                      const topMeta = overlap.length > 0 ? getSynergyAttrMeta(overlap[0]) : null;
                      const evoUnlockedCount = unlockedEvolutionsForWeapon(save, id).length;
                      return (
                        <TouchableOpacity
                          key={id}
                          testID={`charm-${id}`}
                          onPress={() => handleCarouselPress(id)}
                          style={[
                            st.charm,
                            isEquipped && st.charmEquipped,
                            isViewing && !isEquipped && st.charmViewing,
                            isViewing && isEquipped && st.charmViewingEquipped,
                          ]}
                          activeOpacity={0.85}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isEquipped }}
                          accessibilityLabel={`${w.name}${isEquipped ? `, equipped in slot ${slotIdx + 1}` : ''}${isViewing ? ', viewing details' : ''}. Tap to inspect, double-tap to ${isEquipped ? 'unequip' : 'equip'}`}
                        >
                          {isEquipped && (
                            <View style={st.equippedBadge} testID={`charm-equipped-${id}`}>
                              <Text style={st.equippedBadgeText}>✓ {slotIdx + 1}</Text>
                            </View>
                          )}
                          <WeaponAvatar weapon={w} size={32} triggerKey={charmTapCounts[id]} />
                          <Text style={[st.fighterName, { textAlign: 'center' }]} numberOfLines={2}>{w.name}{weaponLevelSuffix(wLevel)}</Text>
                          <View style={[st.kindDot, { backgroundColor: WEAPON_KINDS[weaponGuide(id).kind].color }]}>
                            <Text style={st.kindDotText}>{WEAPON_KINDS[weaponGuide(id).kind].label.toUpperCase()}</Text>
                          </View>
                          {evoUnlockedCount > 0 && (
                            <View style={st.evoPips}>
                              {[0, 1, 2].map(pip => (
                                <View key={pip} style={[st.evoPipDot, pip < evoUnlockedCount && st.evoPipDotOn]} />
                              ))}
                            </View>
                          )}
                          {topMeta && (
                            <View
                              style={[st.synergyTag, { backgroundColor: topMeta.paleBg, borderColor: topMeta.color }]}
                              testID={`preview-synergy-${id}`}
                            >
                              <Icon name={topMeta.icon} size={10} color={topMeta.color} noShadow />
                              <Text style={st.synergyTagText} numberOfLines={1}>
                                {overlap.length > 1 ? `${topMeta.label} +${overlap.length - 1}` : topMeta.label}
                              </Text>
                            </View>
                          )}
                          {isViewing && (
                            <View style={[st.viewingPill, isEquipped && st.viewingPillEquipped]} testID={`charm-viewing-${id}`}>
                              <Text style={[st.viewingPillText, isEquipped && st.viewingPillTextEquipped]}>VIEWING</Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}

                {/* Single focused weapon Action Bar (Equip / Unequip / Swap + Reorder) + canonical WeaponExplainer & Evolutions */}
                {singleFocusedWeapon && (
                  <View style={st.focusedWeaponShell} testID="preview-charm-guide">
                    <View style={st.weaponActionBar} testID="preview-weapon-action-bar">
                      {focusedIsEquipped ? (
                        <View style={st.actionBarRow}>
                          <View style={st.actionStatusGroup}>
                            <View style={st.actionEquippedPill}>
                              <Text style={st.actionEquippedPillText}>✓ SLOT {focusedSlotIdx + 1}</Text>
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
                            Not equipped · {charms.length}/{slots} slots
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
                                  accessibilityLabel={`Swap ${singleFocusedWeapon.name} into slot ${idx + 1}, replacing ${eqW.name}`}
                                >
                                  <WeaponAvatar weapon={eqW} size={18} />
                                  <Text style={st.swapChipText} numberOfLines={1}>
                                    #{idx + 1} {eqW.name}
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
                      badge={focusedIsEquipped ? `Slot ${focusedSlotIdx + 1}` : charmsFull ? 'Belt full' : 'Preview'}
                      evolutionMode={evolutionsOn || (save.unlockedWeaponEvolutions?.length ?? 0) > 0 ? 'select' : 'none'}
                      showEvolutionsWhenClosed
                      equippedEvolutionId={equippedEvolutionOf(save, singleFocusedWeapon.id)}
                      unlockedEvolutionIds={unlockedEvolutionsForWeapon(save, singleFocusedWeapon.id)}
                      beltSynergyIds={beltSynergyAttrSet(charms, singleFocusedWeapon.id)}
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

            {/* Arcana slots */}
            {save.unlockedArcana.length > 0 && onSelectArcana && (
              <>
                <Text style={st.section}>
                  ARCANA <Text style={st.sectionHint}>{arcana.length}/{arcanaSlots(save)} · optional rule twists</Text>
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
                  {ARCANA.filter(a => save.unlockedArcana.includes(a.id)).map(a => {
                    const selected = arcana.includes(a.id);
                    return (
                      <TouchableOpacity
                        key={a.id}
                        testID={`preview-arcana-${a.id}`}
                        onPress={() => onSelectArcana(a.id)}
                        style={[st.arcanaItem, { borderColor: selected ? INK : '#A855F7' }, selected && st.charmSel]}
                        activeOpacity={0.85}
                        accessibilityState={{ selected }}
                      >
                        <Text style={st.arcanaNum}>{a.numeral}</Text>
                        <Icon name={a.icon} size={22} color={INK} />
                        <Text style={st.fighterName} numberOfLines={1}>{a.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                {arcana.length === 0 ? (
                  <Text style={st.note}>Standard rules. Tap an Arcana to bring it along.</Text>
                ) : (
                  arcana.map(id => <ArcanaCard key={id} arcanaId={id} />)
                )}
              </>
            )}
          </View>
        )}
      </ScrollView>

      <View style={st.footer}>
        {lock ? (
          <View style={st.locked}>
            <Icon name="lorc/padlock" size={18} color={INK} />
            <Text style={st.lockedText}>
              {lock.kind === 'previous'
                ? 'Earn a star on the previous level to unlock.'
                : lock.kind === 'branch'
                  ? `${isFighterTrial(level) ? 'Fighter trial' : 'Elite path'}. Earn ${'★'.repeat(lock.need)} on ${lock.parentId} ${getLevel(lock.parentId).name} to open it.`
                  : `Need ${lock.need} ★ total to enter ${biome.name} (you have ${lock.have}).`}
            </Text>
          </View>
        ) : (
          <View style={st.footerActions}>
            {onTestLoadout && !practice && (
              <Btn
                testID="preview-test-loadout"
                variant="secondary"
                label="Test Loadout"
                icon="lorc/target-dummy"
                onPress={onTestLoadout}
                style={{ flex: 0.9 }}
              />
            )}
            <Btn
              testID="preview-play"
              label={practice ? 'Practice' : best > 0 ? 'Play again' : 'Fight!'}
              icon={practice ? 'lorc/target-dummy' : 'lorc/crossed-swords'}
              onPress={() => onPlay(level)}
              style={{ flex: 1.3 }}
            />
          </View>
        )}
      </View>
    </>
  );
};

const LessonCard: React.FC<{ mech: MechanicDef; isNew: boolean; onMore: () => void; onOpenCamp?: Props['onOpenCamp'] }> = ({ mech, isNew, onMore, onOpenCamp }) => (
  <TouchableOpacity testID="preview-lesson" onPress={onMore} activeOpacity={0.9} style={[st.lesson, isNew && st.lessonNew]} accessibilityRole="button" accessibilityLabel={`${mech.title}: ${mech.tagline} Tap to read more`}>
    <View style={st.lessonHead}>
      <View style={[st.lessonIcon, isNew && { backgroundColor: COLORS.actionYellow }]}><Icon name={mech.icon} size={20} color={INK} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {isNew && <Text style={st.lessonEyebrow}>NEW</Text>}
        <Text style={st.lessonTitle}>{mech.title}</Text>
      </View>
      <Text style={st.lessonMore}>More ›</Text>
    </View>
    <Text style={st.lessonText}>{mech.tagline}</Text>
    {isNew && mech.demo && <DemoView demo={mech.demo} light compact />}
    {mech.camp && onOpenCamp && (
      <Btn testID="preview-lesson-camp" small variant="secondary" icon="lorc/campfire" label={mech.camp.label} onPress={() => onOpenCamp(mech.camp!.tab)} />
    )}
  </TouchableOpacity>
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
  header: { padding: 16, gap: 10, borderBottomWidth: 2, borderBottomColor: INK },
  levelId: { flex: 1, flexShrink: 1, marginRight: 8, fontWeight: '900', letterSpacing: 1.5, fontSize: 12 },
  close: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 15, fontWeight: '900', color: INK },
  foeRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  foePortrait: { width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderBottomWidth: 6, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  foeBoss: { width: 96, height: 96, borderRadius: 48, backgroundColor: COLORS.actionYellow },
  foeElite: { backgroundColor: '#5B2333', borderColor: COLORS.deepOnyx },
  foePractice: { backgroundColor: '#F6E3A8' },
  practiceTag: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: INK, opacity: 0.8 },
  practiceBox: { gap: 4, backgroundColor: '#FBF3D6', borderRadius: 8, padding: 10, borderWidth: 1.5, borderColor: '#8A6420' },
  practiceTitle: { fontWeight: '900', fontSize: 14, color: INK },
  levelName: { fontSize: 24, fontWeight: '900', color: INK },
  foeName: { fontSize: 14, fontWeight: '700', color: INK, opacity: 0.8 },
  bubble: { alignSelf: 'flex-start', backgroundColor: COLORS.canvasWhite, borderWidth: 2, borderColor: INK, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginLeft: 20 },
  bubbleText: { fontStyle: 'italic', color: INK, fontSize: 13 },
  tabBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: COLORS.paperBeige, borderBottomWidth: 2, borderBottomColor: INK },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: 9, borderWidth: 2, borderColor: '#B8B0A4', backgroundColor: COLORS.canvasWhite },
  tabBtnOn: { backgroundColor: COLORS.actionYellow, borderColor: INK, borderBottomWidth: 4 },
  tabBtnText: { fontSize: 12, fontWeight: '900', letterSpacing: 1, color: INK },
  body: { padding: 16, gap: 12 },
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
  slotSmall: { width: 34, height: 34 },
  slotSelected: { borderColor: COLORS.actionYellow, borderWidth: 3, backgroundColor: '#FFFBEB' },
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
  roleChip: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: '#C5BCB0', backgroundColor: COLORS.canvasWhite },
  roleChipOn: { backgroundColor: INK, borderColor: INK },
  roleChipText: { fontSize: 11, fontWeight: '700', color: INK },
  roleChipTextOn: { color: COLORS.canvasWhite, fontWeight: '900' },
  lesson: { gap: 8, padding: 10, borderRadius: 12, borderWidth: 2, borderColor: TONE.spentEdge, backgroundColor: COLORS.paperBeige },
  lessonNew: { borderColor: INK, borderBottomWidth: 4, backgroundColor: '#FFFBEB' },
  lessonHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lessonIcon: { width: 36, height: 36, borderRadius: 9, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  lessonEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5, color: '#9A5B00' },
  lessonTitle: { flexShrink: 1, fontSize: 17, fontWeight: '900', color: INK },
  lessonMore: { fontSize: 12, fontWeight: '800', color: INK, opacity: 0.6 },
  lessonText: { flexShrink: 1, fontSize: 14, lineHeight: 19, fontWeight: '700', color: INK },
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
  fighter: { width: 96, alignItems: 'center', padding: 8, borderRadius: 10, borderWidth: 2, borderColor: TONE.spentEdge, backgroundColor: COLORS.paperBeige, gap: 2 },
  fighterSel: { borderColor: INK, backgroundColor: COLORS.actionYellow, borderBottomWidth: 4 },
  fighterName: { fontSize: 11, fontWeight: '800', color: INK },
  fighterLvl: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.75 },
  rec: { position: 'absolute', top: -6, right: -4, backgroundColor: COLORS.tealSurface, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1, borderColor: INK },
  recText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.6 },
  charm: { width: 108, alignItems: 'center', padding: 8, borderRadius: 10, borderWidth: 2, borderColor: '#C5BCB0', backgroundColor: COLORS.paperBeige, gap: 3, position: 'relative' },
  charmSel: { backgroundColor: COLORS.actionYellow, borderColor: INK, borderBottomWidth: 4 },
  charmEquipped: { backgroundColor: '#FEF3C7', borderColor: INK },
  charmViewing: { backgroundColor: COLORS.canvasWhite, borderColor: '#0F766E', borderWidth: 3, borderBottomWidth: 5 },
  charmViewingEquipped: { backgroundColor: COLORS.actionYellow, borderColor: INK, borderWidth: 3, borderBottomWidth: 5 },
  equippedBadge: { position: 'absolute', top: -6, right: -4, backgroundColor: '#0F766E', borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 1, zIndex: 2 },
  equippedBadgeText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.2 },
  viewingPill: { marginTop: 2, backgroundColor: '#0F766E', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 },
  viewingPillEquipped: { backgroundColor: INK },
  viewingPillText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  viewingPillTextEquipped: { color: COLORS.actionYellow },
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
  arcanaItem: { width: 106, alignItems: 'center', justifyContent: 'center', padding: 8, borderRadius: 10, borderWidth: 2, backgroundColor: COLORS.paperBeige, gap: 2 },
  arcanaNum: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: TONE.arcana },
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
  footerActions: { flexDirection: 'row', gap: 8 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  lockedText: { color: INK, fontWeight: '700', flexShrink: 1 },
});

export default LevelPreview;
