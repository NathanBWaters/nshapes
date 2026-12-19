/**
 * Unlock reveal — full-screen milestone presentation for fighters, weapons,
 * per-weapon evolutions, boss belt slots, swap lenses, batched weapon level-ups, and cosmetics.
 */
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import {
  BTN_PRESS, EASE, HIT, HOLD, MS, OVERLAP, SCALE, SPRING, STAGGER, TILT,
  exitMs, reducedFadeMs, stayDelay, staySequence, stayTiming, volumeScale,
} from '@/utils/motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useColorblind } from '@/utils/cardColors';
import Icon from '@/components/Icon';
import {
  CraftIcon, NB3_UNLOCK_ICONS, Nb3Image, PaperRibbon, PaperTextureLayer, PaperTitle, StitchedButton, TheaterPedestal,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { PassiveArtIcon, WeaponArtIcon, preloadWeaponArt } from '@/components/papercraft/nb3IconAssets';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WardrobeUnlockView } from '@/components/wardrobe/WardrobeUnlockView';
import type { WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { formatCoins } from '@/utils/currency';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { band, sfx } from '@/audio';
import type { CharacterName } from '@/types';
import type { AdventureSave, UnlockableFeature } from '../types';
import {
  COACH_KEYS, charmSlots, equippedCharms, equippedEvolutionOf, isMapAndCampUnlocked, orderUnlocks, weaponBuilds, type Unlock,
} from '../progress';
import { getFighter } from '../data/fighters';
import { getPassive } from '../data/passives';
import { armoryBaseWeapon, getArmoryWeapon } from '../data/armory';
import { BASE_BUILD, formatStat, weaponStatLines } from '../data/weaponStats';
import { bracketParam } from '../data/weapons/schema';
import { weaponSummary } from '../data/weaponSummaries';
import { getWeaponBounties } from '../data/bounties';
import { evolutionConditionShort, evolutionConditionText, getWeaponEvolution } from '../data/evolutions';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { CAMPAIGN_FEATURES } from '../data/features';
import { LEVELS, getLevel, isPathHidden } from '../data/levels';
import { levelFoe } from '../data/foes';
import { isFighterTrial } from '../data/rewards';
import { MECHANICS, getMechanic } from '../data/mechanics';
import { STARTER_SWAP_LENS_ID, getSwapLens } from '../swaps/catalog';
import { evolutionsMechanicId } from '../lessons';
import { companionVoice } from '../coach';
import CompanionBubble from './CompanionBubble';
import { EvoRichText } from './EvoRichText';
import { REVEAL_EXIT_MS } from './ResultsMotion';
import WeaponDemoClip from './WeaponDemoClip';
import { WeaponUpgradeCelebration } from './WeaponUpgradeDelta';
import { describeUnlock } from './rewards';
import { NO_INSETS, Rise, TheaterBackdrop, cancelAll, insetStitchStyle } from './storybookChrome';
import { RotatingCaret } from './armoryHudShared';
import { AnimatedDisclosure, INK, TactilePressable } from './ui';

export const FIRST_WEAPON_BELT_COACH_KEY = 'unlock:first_weapon_belt_forever';

export interface BatchedWeaponLevelUp { weaponId: string; fromLevel: number; toLevel: number; stars: number[] }
export type RevealStep =
  | { kind: 'single'; unlock: Unlock }
  | { kind: 'weapon_level_ups'; items: BatchedWeaponLevelUp[]; stars: number[] }
  | { kind: 'cosmetics'; assetKeys: WardrobeAssetKey[]; stars: number[] };

export const groupUnlockSteps = (unlocks: readonly Unlock[]): RevealStep[] => {
  const steps: RevealStep[] = [];
  let levelUpStep: Extract<RevealStep, { kind: 'weapon_level_ups' }> | null = null;
  let cosmeticStep: Extract<RevealStep, { kind: 'cosmetics' }> | null = null;
  const ordered = orderUnlocks(unlocks);
  // Beat 0 (3-1 clear) introduces both Swap Lenses (1 slot) and starter Cadence Lens in one dramatic flip.
  const hasSwapsFeatureUnlock = ordered.some(u => u.kind === 'feature' && u.feature === 'swaps');
  for (const u of ordered) {
    if (hasSwapsFeatureUnlock && u.kind === 'swap_lens' && u.id === STARTER_SWAP_LENS_ID && u.firstLens) {
      continue;
    }
    if (u.kind === 'weapon' && u.level !== undefined) {
      if (!levelUpStep) steps.push((levelUpStep = { kind: 'weapon_level_ups', items: [], stars: [] }));
      if (!levelUpStep.stars.includes(u.star)) levelUpStep.stars.push(u.star);
      const from = u.fromLevel ?? Math.max(1, u.level - 1);
      const existing = levelUpStep.items.find(it => it.weaponId === u.id);
      if (existing) {
        existing.fromLevel = Math.min(existing.fromLevel, from);
        existing.toLevel = Math.max(existing.toLevel, u.level);
        if (!existing.stars.includes(u.star)) existing.stars.push(u.star);
      } else {
        levelUpStep.items.push({ weaponId: u.id, fromLevel: from, toLevel: u.level, stars: [u.star] });
      }
    } else if (u.kind === 'cosmetic') {
      if (!cosmeticStep) steps.push((cosmeticStep = { kind: 'cosmetics', assetKeys: [], stars: [] }));
      if (!cosmeticStep.assetKeys.includes(u.id)) cosmeticStep.assetKeys.push(u.id);
      if (!cosmeticStep.stars.includes(u.star)) cosmeticStep.stars.push(u.star);
    } else {
      steps.push({ kind: 'single', unlock: u });
    }
  }
  return steps;
};

const formatBatchSourceLabel = (stars: readonly number[]): string => {
  const positive = stars.filter(s => s > 0).sort((a, b) => a - b);
  if (positive.length === 0) return 'Bounty reward';
  const hasClear = positive.includes(1);
  const hasBonus = positive.some(s => s >= 2);
  const label = hasClear && hasBonus ? 'Clear & Challenge' : hasBonus ? 'Challenge' : 'Clear';
  return stars.includes(0) ? `${label} & Bounty rewards` : `${label} reward`;
};

const UnlockRevealKeyHandler: React.FC<{ enabled: boolean; onConfirm: () => void; onCancel: () => void }> = ({
  enabled, onConfirm, onCancel,
}) => { useKeyboardNav({ enabled, priority: KEY_PRIORITY.OVERLAY, onConfirm, onCancel }); return null; };

const WINDUP_MS = MS.feedback;
const TURN_MS = MS.feedback;
const EDGE_HOLD_MS = OVERLAP.primaryMs;
const SWAP_MS = WINDUP_MS + TURN_MS + HIT.snapMs;
const LAND_MS = WINDUP_MS + TURN_MS + EDGE_HOLD_MS + HOLD.postPayoffMs;
const detailAt = (k: number, quick = false) => LAND_MS + (quick ? STAGGER.item : OVERLAP.tertiaryMs) + k * (quick ? STAGGER.card : STAGGER.item);
const ACT_MS = detailAt(3) + MS.move;
const LEAVE_MS = exitMs(MS.quick);
const OPEN_TEXT_MS = HOLD.postPayoffMs;
const OPEN_HERO_MS = OPEN_TEXT_MS + HOLD.starFadeMs;

const Rays: React.FC<{ color: string; still: boolean }> = ({ color, still }) => {
  const appActive = useAppActive();
  const rot = useSharedValue(0);
  useEffect(() => {
    if (!appActive || still) { cancelAnimation(rot); return; }
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 26000, easing: EASE.linear }), 1);
    return () => cancelAnimation(rot);
  }, [appActive, still, rot]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  return (
    <Animated.View style={[st.rays, style]} pointerEvents="none">
      {Array.from({ length: 12 }, (_, i) => (
        <View key={i} style={[st.ray, { backgroundColor: color, transform: [{ rotate: `${i * 15}deg` }] }]} />
      ))}
    </Animated.View>
  );
};

const SlotExpansionStrip: React.FC<{ slotNumber: 4 | 5; save: AdventureSave; reduced: boolean }> = ({
  slotNumber, save, reduced,
}) => {
  const textScale = useTextScale();
  const newSlotScaleY = useSharedValue(reduced ? 1 : 0.45);
  const newSlotOp = useSharedValue(reduced ? 0 : 1);
  useEffect(() => {
    if (reduced) {
      newSlotScaleY.value = 1;
      newSlotOp.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      return () => cancelAll(newSlotScaleY, newSlotOp);
    }
    newSlotOp.value = 1;
    newSlotScaleY.value = withDelay(
      MS.feedback,
      withSequence(withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.lively))
    );
    return () => cancelAll(newSlotScaleY, newSlotOp);
  }, [slotNumber, reduced, newSlotScaleY, newSlotOp]);

  const newSlotStyle = useAnimatedStyle(() => {
    const vol = volumeScale(newSlotScaleY.value, 0.75, 0.45, 1.3);
    return { opacity: newSlotOp.value, transform: [{ scaleX: vol.scaleX }, { scaleY: vol.scaleY }] };
  });
  const charms = equippedCharms(save);
  const builds = weaponBuilds(save);
  return (
    <View style={st.slotStrip} testID={`unlock-slot-strip-${slotNumber}`}>
      {Array.from({ length: slotNumber }, (_, idx) => {
        if (idx === slotNumber - 1) {
          return (
            <Animated.View key={idx} style={[st.slotBox, st.slotBoxNew, newSlotStyle]}>
              <CraftIcon name="sparkles" size={16} />
              <Text style={[st.slotNewTag, { fontSize: scaleText(11, textScale) }]}>NEW!</Text>
            </Animated.View>
          );
        }
        const w = charms[idx] ? getArmoryWeapon(charms[idx], builds) : undefined;
        return (
          <View key={idx} style={st.slotBox}>
            {w ? <WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={30} /> : <Text style={st.slotIdxText}>{idx + 1}</Text>}
          </View>
        );
      })}
    </View>
  );
};

/** Animated 1 -> 2 Swap Lens belt expansion strip for World 3 Boss (3-10) milestone. */
const LensSlotExpansionStrip: React.FC<{
  slotNumber: 2;
  save: AdventureSave;
  reduced: boolean;
}> = ({ slotNumber, save, reduced }) => {
  const newSlotScaleY = useSharedValue(reduced ? 1 : 0.45);
  const newSlotOp = useSharedValue(reduced ? 0 : 1);
  useEffect(() => {
    if (reduced) {
      newSlotScaleY.value = 1;
      newSlotOp.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      return () => cancelAll(newSlotScaleY, newSlotOp);
    }
    newSlotOp.value = 1;
    newSlotScaleY.value = withDelay(
      MS.feedback,
      withSequence(
        withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.lively)
      )
    );
    return () => cancelAll(newSlotScaleY, newSlotOp);
  }, [slotNumber, reduced, newSlotScaleY, newSlotOp]);

  const newSlotStyle = useAnimatedStyle(() => {
    const vol = volumeScale(newSlotScaleY.value, 0.75, 0.45, 1.3);
    return {
      opacity: newSlotOp.value,
      transform: [{ scaleX: vol.scaleX }, { scaleY: vol.scaleY }],
    };
  });

  const equippedLensIds = Object.keys(save.equippedSwapLenses ?? {});

  return (
    <View style={st.slotStrip} testID={`unlock-lens-slot-strip-${slotNumber}`}>
      {Array.from({ length: slotNumber }).map((_, idx) => {
        const isNew = idx === slotNumber - 1;
        const lensId = equippedLensIds[idx];
        const lens = lensId ? getSwapLens(lensId) : undefined;
        if (isNew) {
          return (
            <Animated.View key={idx} style={[st.slotBox, st.lensSlotBoxNew, newSlotStyle]}>
              <Icon name="lorc/spectacle-lenses" size={17} color="#CCFBF1" noShadow />
              <Text style={st.lensSlotNewTag}>SLOT 2!</Text>
            </Animated.View>
          );
        }
        return (
          <View key={idx} style={[st.slotBox, st.lensSlotBox]}>
            <Icon
              name={lens?.icon ?? 'lorc/spectacle-lenses'}
              size={22}
              color={lens ? '#0F766E' : '#7A644E'}
              noShadow
            />
          </View>
        );
      })}
    </View>
  );
};

export interface UnlockRevealProps {
  unlocks: Unlock[];
  save: AdventureSave;
  onUseFighter: (name: CharacterName) => void;
  onEquipCharm: (id: string) => void;
  onSwapCharm?: (replaceId: string, withId: string) => void;
  onEquipEvolution?: (weaponId: string, evoId: string) => void;
  onOpenArmory?: () => void;
  onOpenFeature?: (feature: UnlockableFeature) => void;
  onShowPath?: (levelId: string) => void;
  onClaimAll?: () => void;
  onCoachMarkSeen?: (key: string) => void;
  stepOffset?: number;
  totalSteps?: number;
  finalExitLabel?: string;
  navigatesOnDone?: boolean;
  onDone: (info?: { navigated?: boolean }) => void;
}

const UnlockReveal: React.FC<UnlockRevealProps> = ({
  unlocks, save, onUseFighter, onEquipCharm, onSwapCharm, onEquipEvolution,
  onOpenArmory, onOpenFeature, onShowPath, onClaimAll, onCoachMarkSeen,
  stepOffset = 0, totalSteps, finalExitLabel, navigatesOnDone = false, onDone,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winW > winH && winH < 520;
  const isCompactPortrait = !isShortLandscape && winH > 0 && winH < 720;
  const reduced = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();

  const [i, setI] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [acting, setActing] = useState(false);
  const [exiting, setExiting] = useState(false);
  useEffect(() => { setDetailsOpen(false); }, [i]);
  const [showFirstCosmeticGuide, setShowFirstCosmeticGuide] = useState(
    () => !save.seenCoachMarks.includes(COACH_KEYS.firstCosmeticFun)
  );
  const firstCosmeticRecordedRef = useRef(false);
  const [showFirstWeaponBeltNote, setShowFirstWeaponBeltNote] = useState(
    () => !save.seenCoachMarks.includes(FIRST_WEAPON_BELT_COACH_KEY)
  );
  const firstWeaponNoteRecordedRef = useRef(false);

  const backdrop = useSharedValue(0);
  const opened = useSharedValue(0);
  const press = useSharedValue(1);
  const turn = useSharedValue(1);
  const face = useSharedValue(1);
  const leave = useSharedValue(1);
  const sink = useSharedValue(0);
  const closing = useSharedValue(0);
  const ring = useSharedValue(0);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const revealing = useRef(false);
  const soundPlayed = useRef(false);
  const doneFired = useRef(false);
  const advancedTo = useRef<number | null>(null);
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const later = (ms: number, fn: () => void) => { timers.current.push(setTimeout(fn, ms)); };

  useEffect(() => () => {
    clearTimers();
    cancelAll(backdrop, opened, press, turn, face, leave, sink, closing, ring);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    clearTimers();
    setI(0); setRevealed(false); setActing(false); setExiting(false);
    setShowFirstCosmeticGuide(!save.seenCoachMarks.includes(COACH_KEYS.firstCosmeticFun));
    firstCosmeticRecordedRef.current = false;
    setShowFirstWeaponBeltNote(!save.seenCoachMarks.includes(FIRST_WEAPON_BELT_COACH_KEY));
    firstWeaponNoteRecordedRef.current = false;
    sink.value = 0; closing.value = 0; press.value = 1; turn.value = 1; face.value = 1; leave.value = 1;
    revealing.current = false; soundPlayed.current = false; doneFired.current = false; advancedTo.current = null;
    backdrop.value = 0;
    backdrop.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.panel) : MS.panel, easing: EASE.ui });
    opened.value = reduced ? 1 : 0;
    if (!reduced) opened.value = withDelay(OPEN_HERO_MS, withSpring(1, SPRING.lively));
  }, [unlocks]); // eslint-disable-line react-hooks/exhaustive-deps

  const steps = useMemo(() => groupUnlockSteps(unlocks), [unlocks]);
  const currentStep = steps[i];
  const isBatchedStep = currentStep?.kind === 'weapon_level_ups' || currentStep?.kind === 'cosmetics';
  const weaponHeroSize = isShortLandscape ? 88 : isCompactPortrait ? 108 : 124;
  const evoHeroSize = isShortLandscape ? 84 : isCompactPortrait ? 110 : 138;
  const upcomingUnlock = currentStep?.kind === 'single' ? currentStep.unlock : null;
  const upcomingHeroWeaponId = upcomingUnlock?.kind === 'weapon'
    ? upcomingUnlock.id
    : upcomingUnlock?.kind === 'evolution' ? (getWeaponEvolution(upcomingUnlock.id)?.weaponId ?? null) : null;
  const upcomingHeroWeaponSize = upcomingUnlock?.kind === 'evolution' ? evoHeroSize : weaponHeroSize;

  useEffect(() => { if (upcomingHeroWeaponId) preloadWeaponArt(upcomingHeroWeaponId, upcomingHeroWeaponSize); }, [upcomingHeroWeaponId, upcomingHeroWeaponSize]);

  useEffect(() => {
    if (!isBatchedStep) return;
    setRevealed(true); setActing(true);
    if (!soundPlayed.current) {
      soundPlayed.current = true;
      if (currentStep.kind === 'weapon_level_ups' && typeof band?.cue === 'function') band.cue('levelUp');
      else sfx('unlock');
    }
    if (currentStep.kind === 'cosmetics' && !firstCosmeticRecordedRef.current && !save.seenCoachMarks.includes(COACH_KEYS.firstCosmeticFun)) {
      firstCosmeticRecordedRef.current = true;
      setShowFirstCosmeticGuide(true);
      onCoachMarkSeen?.(COACH_KEYS.firstCosmeticFun);
    }
  }, [i, isBatchedStep, currentStep?.kind, save.seenCoachMarks, onCoachMarkSeen]);

  useEffect(() => {
    if (!revealed || currentStep?.kind !== 'single') return;
    const stepUnlock = currentStep.unlock;
    if (
      stepUnlock.kind === 'weapon' &&
      stepUnlock.firstWeapon &&
      stepUnlock.level === undefined &&
      !firstWeaponNoteRecordedRef.current &&
      !save.seenCoachMarks.includes(FIRST_WEAPON_BELT_COACH_KEY)
    ) {
      firstWeaponNoteRecordedRef.current = true;
      setShowFirstWeaponBeltNote(true);
      onCoachMarkSeen?.(FIRST_WEAPON_BELT_COACH_KEY);
    }
  }, [revealed, currentStep, save.seenCoachMarks, onCoachMarkSeen]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const openStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, opened.value * 2.5) * (closing.value > 0 ? leave.value : 1),
    transform: [{ translateY: sink.value * 48 }, { scale: 0.7 + 0.3 * opened.value }],
  }));
  const leaveStyle = useAnimatedStyle(() => ({ opacity: leave.value }));
  const topActionsStyle = useAnimatedStyle(() => ({ opacity: backdrop.value * leave.value }));
  const heroStyle = useAnimatedStyle(() => ({
    opacity: face.value,
    transform: [{ perspective: TILT.perspective }, { scale: press.value }, { rotateY: `${(1 - turn.value) * 90}deg` }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value <= 0 || ring.value >= 1 ? 0 : 0.85 * (1 - ring.value),
    transform: [{ scale: 0.95 + ring.value * 0.75 }],
  }));

  if (!currentStep) return null;

  const u = currentStep.kind === 'single' ? currentStep.unlock : null;
  const levelUpStep = currentStep.kind === 'weapon_level_ups' ? currentStep : null;
  const cosmeticsStep = currentStep.kind === 'cosmetics' ? currentStep : null;
  const display = u ? describeUnlock(u) : null;
  const icon = display?.icon ?? 'delapouite/upgrade';
  const accent = display?.accent ?? (cosmeticsStep ? '#EC4899' : '#10B981');
  const builds = weaponBuilds(save);
  const fighter = u?.kind === 'fighter' ? getFighter(u.name) : null;
  const w = u?.kind === 'weapon' ? getArmoryWeapon(u.id, builds) : null;
  const weaponBountyCount = w && u?.kind === 'weapon' && u.level === undefined ? getWeaponBounties(w.id).length : 0;
  const evo = u?.kind === 'evolution' ? getWeaponEvolution(u.id) ?? null : null;
  const evoWeapon = evo ? getArmoryWeapon(evo.weaponId, builds) ?? null : null;
  const slotUnlock = u?.kind === 'weapon_slot' ? u : null;
  const lensSlotUnlock = u?.kind === 'lens_slot' ? u : null;
  const swapLensUnlock = u?.kind === 'swap_lens' ? u : null;
  const swapLens = swapLensUnlock ? (getSwapLens(swapLensUnlock.id) ?? null) : null;
  const starterLens = getSwapLens(STARTER_SWAP_LENS_ID) ?? null;
  const feature = u?.kind === 'feature' ? CAMPAIGN_FEATURES[u.feature] : null;
  const path = u?.kind === 'path' ? getLevel(u.levelId) : null;

  const displayStep = stepOffset + i;
  const effectiveTotalSteps = Math.max(stepOffset + steps.length, totalSteps ?? steps.length);
  const isFinalStep = displayStep + 1 >= effectiveTotalSteps;
  const mapAndCampOpen = isMapAndCampUnlocked(save);
  const resolvedFinalLabel = finalExitLabel ?? (mapAndCampOpen ? 'Go to Map' : 'Continue');
  const isFirstBattleReveal = unlocks.some(item => item.kind === 'weapon' && item.firstWeapon);
  const showClaimAll = steps.length > 1 && !isFirstBattleReveal;
  const openFeature = feature?.open && isFinalStep && (onOpenFeature || (feature.id === 'swaps' && onOpenArmory)) ? feature.open : null;
  const featureCtaLabel = feature?.id === 'workshop' ? 'Explore the Map' : openFeature?.label;
  const mysteryTease = u?.kind === 'weapon' && !mapAndCampOpen ? 'A new weapon for your belt!' : display?.tease;
  const evoLifecycle = evo ? resolveEvolutionLifecycle(evo) : null;
  const evoLifecycleLabel = evoLifecycle === 'permanent' ? '∞ Permanent' : evoLifecycle === 'one_shot' ? 'One-Shot' : evo ? `${Math.round(evo.durationMs / 1000)}s active` : '';
  const evoLifecycleCraftIcon = evoLifecycle === 'permanent' ? 'sparkles' : evoLifecycle === 'one_shot' ? 'flame' : 'stopwatch';
  const trial = fighter && !save.seenMechanics.includes(fighter.signature) ? LEVELS.find(l => l.branchOf && l.introduces === fighter.signature && !isPathHidden(l, save)) ?? null : null;
  const evoId = evolutionsMechanicId();
  const evoMechanic = evo && evoId ? MECHANICS[evoId] : null;

  const playUnlockSound = () => {
    if (soundPlayed.current) return;
    soundPlayed.current = true;
    if (u?.kind === 'weapon') band.audition(u.id);
    else if (u?.kind === 'evolution') band.auditionEvolution(u.id);
    else if (u?.kind === 'swap_lens' || u?.kind === 'lens_slot' || (u?.kind === 'feature' && u.feature === 'swaps')) {
      sfx('unlock');
      if (typeof band?.cue === 'function') band.cue('charged');
    } else sfx('unlock');
  };
  const onSwapVisible = () => { setRevealed(true); revealing.current = false; };
  const reveal = () => {
    if (revealed) return;
    if (revealing.current) {
      clearTimers(); cancelAll(press, turn, face);
      press.value = 1; turn.value = 1; face.value = 1;
      setRevealed(true); setActing(true); revealing.current = false; playUnlockSound();
      return;
    }
    revealing.current = true; soundPlayed.current = false;
    if (reduced) {
      const fadeOutDur = reducedFadeMs(MS.feedback);
      const fadeInDur = reducedFadeMs(MS.quick);
      face.value = staySequence(
        stayTiming(0, { duration: fadeOutDur, easing: EASE.exitSoft }, f => { 'worklet'; if (f) runOnJS(onSwapVisible)(); }),
        stayTiming(1, { duration: fadeInDur, easing: EASE.ui })
      );
      later(fadeOutDur + HIT.snapMs, () => { onSwapVisible(); playUnlockSound(); });
      later(fadeOutDur + fadeInDur, () => setActing(true));
      return;
    }
    press.value = withSequence(withTiming(SCALE.windup, { duration: WINDUP_MS, easing: EASE.ui }), withDelay(TURN_MS + EDGE_HOLD_MS, withSpring(1, SPRING.lively)));
    turn.value = withDelay(WINDUP_MS, withSequence(
      withTiming(0, { duration: TURN_MS, easing: EASE.impact }, f => { if (f) runOnJS(onSwapVisible)(); }),
      withDelay(EDGE_HOLD_MS, withSpring(1, SPRING.lively))
    ));
    ring.value = 0;
    ring.value = withDelay(LAND_MS, withTiming(1, { duration: MS.move, easing: EASE.enter }));
    later(SWAP_MS, onSwapVisible);
    later(LAND_MS, playUnlockSound);
    later(ACT_MS, () => setActing(true));
  };

  const finishDone = (info?: { navigated?: boolean }) => {
    if (doneFired.current) return;
    doneFired.current = true; clearTimers(); onDone(info);
  };
  const exitThen = (cb: () => void, fastNav = false) => {
    clearTimers();
    cancelAll(press, turn, face, leave, sink, backdrop);
    revealing.current = true;
    setExiting(true);
    closing.value = 1;
    if (SCREEN_INSTANT) {
      cb();
      return;
    }
    let fired = false;
    const once = () => { if (fired) return; fired = true; cb(); };
    const outDur = reduced ? reducedFadeMs(LEAVE_MS) : LEAVE_MS;
    if (fastNav) {
      leave.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft }, f => { 'worklet'; if (f) runOnJS(once)(); });
      if (!fired) timers.current.push(setTimeout(once, outDur + OVERLAP.uiContentMs));
      return;
    }
    leave.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
    const totalOut = reduced ? reducedFadeMs(REVEAL_EXIT_MS) : REVEAL_EXIT_MS;
    if (!reduced) {
      press.value = withTiming(0.6, { duration: totalOut, easing: EASE.exitSoft });
      sink.value = withTiming(1, { duration: totalOut, easing: EASE.exitSoft });
    }
    const backdropOut = Math.max(OVERLAP.secondaryMs, totalOut - outDur);
    backdrop.value = stayDelay(outDur, stayTiming(0, { duration: backdropOut, easing: EASE.exitSoft }, f => { 'worklet'; if (f) runOnJS(once)(); }));
    if (!fired) timers.current.push(setTimeout(once, totalOut + HOLD.starFadeMs));
  };
  const finishAndNavigate = (action: () => void) => {
    if (doneFired.current || exiting) return;
    exitThen(() => { finishDone({ navigated: true }); action(); }, true);
  };
  const goNext = (next: number) => {
    if (advancedTo.current === next) return;
    advancedTo.current = next; clearTimers();
    setRevealed(false); setActing(false); setI(next);
    leave.value = 1;
    if (!reduced) turn.value = withDelay(HIT.snapMs, withSpring(1, SPRING.lively));
    face.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.quick) : MS.quick, easing: EASE.ui });
    revealing.current = false; soundPlayed.current = false;
  };
  const claimAll = () => {
    if (exiting || doneFired.current) return;
    sfx('unlock');
    exitThen(() => {
      if (onClaimAll) {
        if (!doneFired.current) { doneFired.current = true; clearTimers(); onClaimAll(); }
        return;
      }
      finishDone();
    }, navigatesOnDone);
  };

  // Preserves orientationGuardrails.test.ts contract: advance() with runOnJS + setTimeout fallback
  const advance = () => {
    clearTimers();
    if (revealing.current) return;
    revealing.current = true;
    if (i + 1 >= steps.length) {
      setExiting(true); closing.value = 1;
      if (navigatesOnDone) {
        const navOut = reduced ? reducedFadeMs(LEAVE_MS) : LEAVE_MS;
        leave.value = stayTiming(0, { duration: navOut, easing: EASE.exitSoft }, f => { 'worklet'; if (f) runOnJS(finishDone)(); });
        if (!doneFired.current) timers.current.push(setTimeout(() => finishDone(), navOut + OVERLAP.uiContentMs));
        return;
      }
      const outLead = reduced ? reducedFadeMs(LEAVE_MS) : LEAVE_MS;
      const totalOut = reduced ? reducedFadeMs(REVEAL_EXIT_MS) : REVEAL_EXIT_MS;
      leave.value = stayTiming(0, { duration: outLead, easing: EASE.exitSoft });
      if (!reduced) {
        press.value = withTiming(0.6, { duration: totalOut, easing: EASE.exitSoft });
        sink.value = withTiming(1, { duration: totalOut, easing: EASE.exitSoft });
      }
      const backdropOut = Math.max(OVERLAP.secondaryMs, totalOut - outLead);
      backdrop.value = stayDelay(outLead, stayTiming(0, { duration: backdropOut, easing: EASE.exitSoft }, f => { 'worklet'; if (f) runOnJS(finishDone)(); }));
      if (!doneFired.current) timers.current.push(setTimeout(() => finishDone(), totalOut + HOLD.starFadeMs));
      return;
    }
    const next = i + 1;
    const stepOut = reduced ? reducedFadeMs(LEAVE_MS) : LEAVE_MS;
    leave.value = stayTiming(0, { duration: stepOut, easing: EASE.exitSoft });
    if (reduced) {
      face.value = stayTiming(0, { duration: stepOut, easing: EASE.exitSoft }, f => { 'worklet'; if (f) runOnJS(goNext)(next); });
      if (advancedTo.current !== next) timers.current.push(setTimeout(() => goNext(next), stepOut + HOLD.starFadeMs));
      return;
    }
    turn.value = withTiming(0, { duration: TURN_MS, easing: EASE.impact }, f => { if (f) runOnJS(goNext)(next); });
    if (advancedTo.current !== next) timers.current.push(setTimeout(() => goNext(next), TURN_MS + HOLD.starFadeMs));
  };

  const belt = equippedCharms(save);
  const charmEquipped = Boolean(u?.kind === 'weapon' && belt.includes(u.id));
  const charmsFull = belt.length >= charmSlots(save);
  const evoWeaponOwned = Boolean(evoWeapon && save.armory.includes(evoWeapon.id));
  const evoWeaponOnBelt = Boolean(evoWeapon && belt.includes(evoWeapon.id));
  const evoAlreadyEquipped = Boolean(evo && evoWeapon && equippedEvolutionOf(save, evoWeapon.id) === evo.id);

  const sourceSuffix = levelUpStep ? formatBatchSourceLabel(levelUpStep.stars).toUpperCase()
    : cosmeticsStep ? formatBatchSourceLabel(cosmeticsStep.stars).toUpperCase()
      : path ? 'SECRET'
        : slotUnlock ? `BOSS MILESTONE · ${slotUnlock.levelId}`
          : lensSlotUnlock ? `BOSS MILESTONE · ${lensSlotUnlock.levelId}`
            : (u?.star ?? 0) <= 0 ? 'BOUNTY REWARD' : (u?.star ?? 0) >= 2 ? 'CHALLENGE REWARD' : 'CLEAR REWARD';

  const stepHeadline = levelUpStep
    ? levelUpStep.items.length === 1
      ? `${getArmoryWeapon(levelUpStep.items[0].weaponId, builds)?.name ?? 'Weapon'} Leveled Up!`
      : `${levelUpStep.items.length} Weapons Leveled Up!`
    : cosmeticsStep
      ? cosmeticsStep.assetKeys.length === 1 ? 'New Look Unlocked!' : `${cosmeticsStep.assetKeys.length} New Looks Unlocked!`
      : (display?.headline ?? 'Reward Unlocked!');

  const continueLabel = isFinalStep ? resolvedFinalLabel : 'Continue';
  const equippedContinue = isFinalStep ? `Equipped ✓  ${resolvedFinalLabel}` : 'Equipped ✓  Continue';
  const confirmAdvance = (fn?: () => void) => () => { sfx('confirm'); fn?.(); advance(); };
  const confirmNav = (fn: () => void) => () => { sfx('confirm'); finishAndNavigate(fn); };

  const footerAction: {
    label: string; onPress: () => void; secondary?: { label: string; testID?: string }; note?: string; sparkles?: boolean;
  } = isBatchedStep
    ? { label: continueLabel, onPress: confirmAdvance(), sparkles: true }
    : fighter
      ? { label: `Fight as ${fighter.name}`, onPress: confirmAdvance(() => onUseFighter(fighter.name)), secondary: { label: `Keep ${save.selectedFighter} for now` } }
      : w
        ? charmEquipped || charmsFull
          ? { label: charmEquipped ? equippedContinue : continueLabel, onPress: confirmAdvance(), note: !charmEquipped ? 'Your weapon belt is full. Swap weapons on the level preview or at Camp.' : undefined }
          : { label: 'Equip on belt', onPress: confirmAdvance(() => onEquipCharm(w.id)), secondary: { label: mapAndCampOpen ? 'Leave it in the Armory' : 'Save for later' } }
        : evo
          ? evoWeapon && evoWeaponOwned && !evoAlreadyEquipped && onEquipEvolution
            ? {
                label: !evoWeaponOnBelt && !charmsFull ? `Equip ${evoWeapon.name} + ${evo.name}` : `Equip ${evo.name} on ${evoWeapon.name}`,
                onPress: confirmAdvance(() => {
                  if (!evoWeaponOnBelt && !charmsFull) onEquipCharm(evoWeapon.id);
                  onEquipEvolution(evoWeapon.id, evo.id);
                }),
                secondary: { label: 'Keep current evolution' },
              }
            : evoWeapon && evoWeaponOwned && !evoWeaponOnBelt && !charmsFull
              ? { label: `Equip ${evoWeapon.name} on belt`, onPress: confirmAdvance(() => onEquipCharm(evoWeapon.id)), secondary: { label: 'Leave in Armory' } }
              : { label: evoAlreadyEquipped ? equippedContinue : continueLabel, onPress: confirmAdvance() }
          : slotUnlock && isFinalStep && onOpenArmory
            ? { label: `Equip a ${slotUnlock.slotNumber === 4 ? '4th' : '5th'} Weapon`, onPress: confirmNav(onOpenArmory), secondary: { label: resolvedFinalLabel, testID: 'unlock-later' } }
            : lensSlotUnlock && isFinalStep && onOpenArmory
              ? { label: 'Equip a 2nd Lens', onPress: confirmNav(onOpenArmory), secondary: { label: resolvedFinalLabel, testID: 'unlock-later' } }
              : swapLensUnlock && isFinalStep && onOpenArmory
                ? { label: 'Try Lens in Armory', onPress: confirmNav(onOpenArmory), secondary: { label: resolvedFinalLabel, testID: 'unlock-later' } }
                : feature && openFeature
                  ? { label: featureCtaLabel ?? continueLabel, onPress: confirmNav(() => (onOpenFeature ? onOpenFeature(feature.id) : onOpenArmory?.())), secondary: feature.id !== 'workshop' ? { label: resolvedFinalLabel, testID: 'unlock-later' } : undefined }
                  : path && isFinalStep && onShowPath
                    ? { label: 'Show me on the map', onPress: confirmNav(() => onShowPath(path.id)) }
                    : { label: continueLabel, onPress: confirmAdvance() };

  const quoteSpeaker = fighter ? fighter.name : save.selectedFighter;
  const cheer = companionVoice(save.selectedFighter).cheer;
  const quoteText = fighter ? `${companionVoice(fighter.name).hello} I’m ${fighter.name}. Pick me whenever you like!`
    : slotUnlock ? `${cheer} ${slotUnlock.slotNumber === 4 ? '4th weapon slot unlocked — pair up a new weapon combo!' : '5th weapon slot unlocked — build a huge 5-weapon combo!'}`
      : lensSlotUnlock ? `${cheer} 2nd Swap Lens slot unlocked — combine two Lenses on your belt!`
        : swapLens ? `${cheer} We won ${swapLens.name}! Snap it onto a weapon for free!`
          : feature?.id === 'swaps' ? `${cheer} Swap Lenses unlocked — plus our starter Cadence Lens!`
            : evo && evoWeapon ? `${cheer} ${evo.name} awakened for ${evoWeapon.name} — hit its goal mid-fight!`
              : null;
  const weaponBase = w ? armoryBaseWeapon(w.id) : undefined;
  const weaponStats = w && weaponBase ? weaponStatLines(weaponBase, builds[w.id] ?? BASE_BUILD) : [];

  const stickerSize = isShortLandscape ? 98 : isCompactPortrait ? 132 : 164;
  const mysterySize = isShortLandscape ? 104 : isCompactPortrait ? 136 : 168;
  const dedicatedSource = slotUnlock
    ? NB3_UNLOCK_ICONS.weapon_slot
    : feature && feature.id in NB3_UNLOCK_ICONS
      ? NB3_UNLOCK_ICONS[feature.id as keyof typeof NB3_UNLOCK_ICONS]
      : undefined;

  return (
    <MotionModal visible interactive={!exiting} transparent onRequestClose={() => (revealed ? advance() : reveal())}>
      <UnlockRevealKeyHandler enabled={!exiting} onConfirm={() => (revealed ? footerAction.onPress() : reveal())} onCancel={() => (revealed ? advance() : reveal())} />
      <View testID="unlock-modal" pointerEvents={exiting ? 'none' : 'auto'} style={[st.overlay, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]} pointerEvents="none">
          <TheaterBackdrop curtainIntensity={isShortLandscape ? 'compact' : 'full'} showStars />
        </Animated.View>
        {showClaimAll && (
          <Animated.View pointerEvents={exiting ? 'none' : 'box-none'} style={[st.topActions, topActionsStyle, { top: Math.max(insets.top, 8) + 18, right: Math.max(insets.right, 14) }]}>
            <TactilePressable testID="unlock-claim-all" onPress={claimAll} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} translateY={BTN_PRESS.smallTranslateY} style={[st.claimAllBtn, PAPER_SHADOW.sm]} accessibilityRole="button" accessibilityLabel={`Claim all ${steps.length - i} remaining rewards`}>
              <PaperTextureLayer tone="cream" opacity={0.28} blendMode="multiply" borderRadius={10} />
              <View pointerEvents="none" style={st.claimAllStitch} />
              <Text style={[st.claimAllText, { fontSize: scaleText(12.5, textScale) }]}>Claim All ({steps.length - i})</Text>
            </TactilePressable>
          </Animated.View>
        )}

        <ScrollView
          style={st.scrollView}
          contentContainerStyle={[st.scroll, isBatchedStep && st.scrollBatched, isCompactPortrait && st.scrollCompactPortrait, isCompactPortrait && !showClaimAll && st.scrollCompactPortraitNoTopBtn, isShortLandscape && st.scrollCompact]}
          showsVerticalScrollIndicator bounces={false} keyboardShouldPersistTaps="handled"
        >
          <Animated.View style={[leaveStyle, st.headsHost]}>
            <Rise key={`heads-${i}`} delay={i === 0 ? OPEN_TEXT_MS : 0} reduced={reduced} style={st.heads}>
              <PaperRibbon tone="cream" foldedTails stitched size="sm" style={st.eyebrowRibbon}>
                <View style={st.eyebrowContentRow}>
                  <CraftIcon name="star" size={13} />
                  <Text style={[st.eyebrow, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
                    {sourceSuffix}{effectiveTotalSteps > 1 ? `  ·  ${displayStep + 1} OF ${effectiveTotalSteps}` : ''}
                  </Text>
                </View>
              </PaperRibbon>
              <PaperTitle
                text={stepHeadline}
                size={scaleText(isShortLandscape ? 21 : isCompactPortrait ? 25.5 : winW >= 380 ? 30.5 : 27.5, textScale)}
                color="#FFF0C2" outlineColor="#B54F22" extrudeColor="#5C260C"
                outlineWidth={isShortLandscape ? 2.4 : 3.6} extrudeDepth={isShortLandscape ? 2.2 : 3.6}
                textStyle={st.heroTitleText} wrap
              />
            </Rise>
          </Animated.View>

          {levelUpStep ? (
            <Animated.View key={`levelups-${i}`} style={[st.batchContainer, leaveStyle]} testID="unlock-batched-level-ups">
              <Rise delay={STAGGER.item} reduced={reduced} style={st.stretch}>
                <CompanionBubble
                  character={save.selectedFighter} tone="dark" mood="victory" avatarSize={36} style={st.stretch}
                  text={levelUpStep.items.length === 1
                    ? `${cheer} Your weapon leveled up — check out what improved!`
                    : `${cheer} ${levelUpStep.items.length} weapons leveled up at once — here’s every stat boost!`}
                />
              </Rise>
              <View style={st.batchContainer}>
                {levelUpStep.items.map((item, idx) => {
                  const build = builds[item.weaponId];
                  const upgraded = getArmoryWeapon(item.weaponId, { ...builds, [item.weaponId]: { level: item.toLevel, tuning: build?.tuning ?? {} } });
                  if (!upgraded) return null;
                  const onBelt = belt.includes(item.weaponId);
                  return (
                    <Rise key={`${item.weaponId}-${item.toLevel}`} delay={Math.min(idx + 1, 5) * STAGGER.card} reduced={reduced} style={st.batchItemWrap}>
                      <WeaponUpgradeCelebration
                        weapon={upgraded} fromLevel={item.fromLevel} toLevel={item.toLevel} tuning={build?.tuning}
                        sourceLabel={`${onBelt ? 'ON YOUR BELT' : 'ARMORY'} · ${formatBatchSourceLabel(item.stars).toUpperCase()}`}
                        testID={`unlock-levelup-card-${item.weaponId}`}
                      />
                      {!onBelt && !charmsFull && (
                        <TactilePressable
                          testID={`unlock-levelup-equip-${item.weaponId}`}
                          onPress={() => { sfx('confirm'); band.audition(item.weaponId); onEquipCharm(item.weaponId); }}
                          translateY={BTN_PRESS.smallTranslateY}
                          style={st.batchEquipBtn} accessibilityRole="button" accessibilityLabel={`Equip ${upgraded.name} on belt`}
                        >
                          <CraftIcon name="briefcase" size={15} />
                          <Text style={[st.batchEquipBtnText, { fontSize: scaleText(12.5, textScale) }]}>{`Equip ${upgraded.name} on Belt`}</Text>
                        </TactilePressable>
                      )}
                    </Rise>
                  );
                })}
              </View>
            </Animated.View>
          ) : cosmeticsStep ? (
            <Animated.View key={`cosmetics-${i}`} style={[st.batchContainer, leaveStyle]}>
              <WardrobeUnlockView assetKeys={cosmeticsStep.assetKeys} character={save.selectedFighter} compact={isShortLandscape} reduced={reduced} showFirstCosmeticGuide={showFirstCosmeticGuide} testID="unlock-batched-cosmetics" />
            </Animated.View>
          ) : (
            <>
              <Animated.View style={[st.heroStageWrap, openStyle]}>
                <View style={[st.pedestalStageSlot, { paddingTop: w ? (isShortLandscape ? 60 : isCompactPortrait ? 90 : 104) : (isShortLandscape ? 72 : isCompactPortrait ? 112 : 132) }]}>
                  {!revealed && <Rays color={accent} still={reduced} />}
                  <Animated.View pointerEvents="none" style={[st.revealRing, isCompactPortrait && st.revealRingCompactPortrait, { borderColor: accent }, ringStyle]} />
                  <TheaterPedestal width={isShortLandscape ? 168 : isCompactPortrait ? 214 : 256}>
                    {revealed ? (
                      <Animated.View style={[st.heroStandee, heroStyle]}>
                        {fighter ? (
                          <View style={st.heroGroundedWrap}>
                            <View pointerEvents="none" style={st.heroPawShadow} />
                            <FighterAvatar testID="unlock-revealed-fighter" character={fighter.name} size={isShortLandscape ? 116 : isCompactPortrait ? 186 : 238} mood="victory" reaction={null} showStandeeBase={false} interactive />
                          </View>
                        ) : w ? (
                          <WeaponArtIcon testID="unlock-revealed-weapon" weaponId={w.id} fallbackIcon={w.icon} size={weaponHeroSize} />
                        ) : evo && evoWeapon ? (
                          <View style={st.evoHeroWrap} testID="unlock-revealed-evolution">
                            <WeaponArtIcon weaponId={evoWeapon.id} fallbackIcon={evoWeapon.icon} size={evoHeroSize} />
                            <View style={[st.evoMedallion, { borderColor: accent }]}>
                              <Icon name={evo.icon} size={isShortLandscape ? 22 : 28} color={COLORS.actionYellow} />
                            </View>
                          </View>
                        ) : path ? (
                          <EnemyAvatar testID="unlock-revealed-path" enemy={levelFoe(path)} size={isShortLandscape ? 98 : isCompactPortrait ? 140 : 180} mood="idle" reaction={acting ? { type: 'entrance', id: i + 1 } : null} interactive />
                        ) : swapLens ? (
                          <View style={st.lensHeroWrap} testID="unlock-revealed-swap-lens">
                            <Icon name={swapLens.icon} size={isShortLandscape ? 58 : isCompactPortrait ? 78 : 96} color={swapLens.accent} noShadow />
                          </View>
                        ) : dedicatedSource ? (
                          <Nb3Image testID="unlock-revealed-feature" source={dedicatedSource} resizeMode="contain" style={{ width: stickerSize, height: stickerSize }} />
                        ) : (
                          <Icon name={icon} size={isShortLandscape ? 66 : isCompactPortrait ? 86 : 108} color={feature?.id === 'swaps' || lensSlotUnlock ? '#0F766E' : INK} noShadow />
                        )}
                      </Animated.View>
                    ) : (
                      <Pressable onPress={reveal} accessibilityRole="button" accessibilityLabel="Reveal reward" testID="unlock-mystery-parcel">
                        <Animated.View style={[st.heroStandee, heroStyle]}>
                          <Nb3Image source={NB3_UNLOCK_ICONS.mystery} resizeMode="contain" style={{ width: mysterySize, height: mysterySize }} />
                        </Animated.View>
                      </Pressable>
                    )}
                  </TheaterPedestal>
                </View>
              </Animated.View>

              {!revealed ? (
                <Animated.View style={leaveStyle}>
                  <Rise key={`tease-${i}`} delay={i === 0 ? OPEN_HERO_MS + MS.feedback : MS.feedback} reduced={reduced}>
                    <Text style={[st.tease, { fontSize: scaleText(15.5, textScale) }]}>{mysteryTease}</Text>
                  </Rise>
                </Animated.View>
              ) : (
                <Animated.View key={`detail-${i}`} style={[st.detailHost, { gap: isCompactPortrait ? 8 : 10 }, leaveStyle]}>
                  <Rise delay={detailAt(0, i > 0) - SWAP_MS} reduced={reduced} style={st.nameRibbonWrap}>
                    <PaperRibbon tone="cream" arched foldedTails size="md" style={st.nameRibbon}>
                      <View style={st.nameRibbonInner}>
                        <Text style={[st.name, isCompactPortrait && st.nameCompactPortrait, { fontSize: scaleText(isCompactPortrait ? 16 : 18, textScale) }]} numberOfLines={1}>{display?.name}</Text>
                        {display?.badge ? <View style={st.rarityBadge}><Text style={[st.rarity, { fontSize: scaleText(11, textScale) }]}>{display.badge}</Text></View> : null}
                      </View>
                    </PaperRibbon>
                  </Rise>

                  <Rise delay={detailAt(1, i > 0) - SWAP_MS} reduced={reduced} style={st.stretch}>
                    <View style={[st.card, PAPER_SHADOW.lg]}>
                      <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.briefingSheetCream} slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice} edgeWidth={{ top: 18, right: 18, bottom: 20, left: 18 }} />

                      {quoteText ? (
                        <>
                          <View style={st.programQuoteRow}>
                            <View style={st.programQuoteAvatar}>
                              <FighterAvatar character={quoteSpeaker} size={38} mood="victory" animate={false} lightweight showStandeeBase={false} />
                            </View>
                            <View style={st.programQuoteBody}>
                              <Text style={[st.programQuoteSpeaker, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{quoteSpeaker.toUpperCase()}</Text>
                              <Text style={[st.programQuoteText, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.38) }]}>{quoteText}</Text>
                            </View>
                          </View>
                          <View style={st.programDivider} />
                        </>
                      ) : null}
                      {!w && (
                        <Text style={[st.cardTitle, { fontSize: scaleText(11, textScale) }]}>
                          {path
                            ? 'What is it?'
                            : slotUnlock
                              ? 'Belt expansion'
                              : lensSlotUnlock
                                ? 'Lens belt expansion'
                                : swapLens
                                  ? 'Clean rule swap'
                                  : feature?.id === 'swaps'
                                    ? '1 Belt Lens Slot + Starter Lens'
                                    : 'How it works'}
                        </Text>
                      )}

                      {path && (
                        <>
                          <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>
                            {path.rules.sandbox ? getMechanic(path.introduces).body[0]
                              : isFighterTrial(path) ? `An optional side battle against ${levelFoe(path).name}, built around ${getMechanic(path.introduces).title}. Bring any fighter for extra stars and rewards!`
                                : `An optional fight against ${levelFoe(path).name}: tougher than the main path, with its own stars and better loot.`}
                          </Text>
                          {path.rules.sandbox && <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>{getMechanic(path.introduces).body[2]}</Text>}
                          <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>It was not on the map until now. Secret paths only show up once you earn them.</Text>
                        </>
                      )}

                      {slotUnlock && (
                        <>
                          <SlotExpansionStrip slotNumber={slotUnlock.slotNumber} save={save} reduced={reduced} />
                          <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>Carry {slotUnlock.slotNumber} weapons into every fight — chain more weapon synergies and trigger more Weapon Evolutions at once!</Text>
                          <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>
                            {slotUnlock.slotNumber === 4 ? 'Defeat the World 2 Boss next to unlock your 5th weapon slot.' : 'An optional 6th weapon slot is also available in the Camp Workshop.'}
                          </Text>
                        </>
                      )}

                      {lensSlotUnlock && (
                        <View style={{ gap: 10 }} testID="unlock-lens-slot-card">
                          <LensSlotExpansionStrip slotNumber={lensSlotUnlock.slotNumber} save={save} reduced={reduced} />
                          <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>
                            Equip 2 Swap Lenses across your Weapon Belt at the same time — pair custom triggers, faster evolutions, and trait bridges!
                          </Text>
                          <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>
                            Tip: Winning a Starfall Summit climb also lets you activate 1 Trophy Blueprint without using a Lens slot!
                          </Text>
                        </View>
                      )}

                      {swapLens && (
                        <View style={{ gap: 10 }} testID="unlock-swap-lens-card">
                          <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>{swapLens.summary}</Text>
                          <View style={st.lensDiffBox} testID="unlock-swap-lens-diff">
                            <View style={st.lensBeforePill}>
                              <Text style={st.lensBeforePillText}>{swapLens.exampleBefore}</Text>
                            </View>
                            <Text style={st.lensArrowText}>→</Text>
                            <View style={st.lensAfterPill}>
                              <Text style={st.lensAfterPillText}>{swapLens.exampleAfter}</Text>
                            </View>
                          </View>
                          <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>{swapLens.compatibleHint} 100% free to move anytime!</Text>
                        </View>
                      )}

                      {fighter && (trial ? (
                        <>
                          <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>
                            {fighter.passives.length === 1
                              ? `Plays by one passive: ${getPassive(fighter.passives[0]).name}.`
                              : `Plays by two passives: ${fighter.passives.map(id => getPassive(id).name).join(' & ')}.`}
                          </Text>
                          <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>Their trial, {trial.id} {trial.name}, now hangs off the map: it teaches {fighter.passives.length === 1 ? 'their passive' : 'both passives'}.</Text>
                        </>
                      ) : (
                        <>
                          {fighter.passives.map(id => {
                            const p = getPassive(id);
                            return (
                              <View key={id} style={st.row}>
                                <View style={st.rowIcon}><PassiveArtIcon passiveId={id} fallbackIcon={p.icon} size={28} color={INK} /></View>
                                <View style={st.flex1}>
                                  <Text style={[st.rowTitle, { fontSize: scaleText(14.5, textScale) }]}>{p.name} <Text style={[st.rowTag, { fontSize: scaleText(11, textScale) }]}>ALWAYS ON</Text></Text>
                                  <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>{p.text}</Text>
                                </View>
                              </View>
                            );
                          })}
                          <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>{fighter.name}’s {fighter.passives.length === 1 ? 'ability is' : 'abilities are'} always on from the start of every battle.</Text>
                        </>
                      ))}

                      {w && u && (
                        <>
                          {u.kind === 'weapon' && u.level !== undefined && <Text style={[st.rowBody, st.tealStrong, { fontSize: scaleText(13.5, textScale) }]}>Level {u.level}: {w.shortDescription}</Text>}
                          <Text testID="unlock-weapon-summary" style={[st.weaponSummaryLead, { fontSize: scaleText(14, textScale), lineHeight: Math.round(scaleText(14, textScale) * 1.38) }]}>{weaponSummary(w)}</Text>
                          <WeaponDemoClip weaponId={w.id} compact hideCaption />
                          {weaponStats.length > 0 && (
                            <View style={st.detailsToggleRow}>
                              <TactilePressable
                                testID="unlock-weapon-details-toggle"
                                onPress={() => { sfx('click'); setDetailsOpen(v => !v); }}
                                translateY={BTN_PRESS.smallTranslateY}
                                accessibilityRole="button"
                                accessibilityState={{ expanded: detailsOpen }}
                                accessibilityLabel={`${detailsOpen ? 'Hide' : 'Show'} stats for ${w.name}`}
                                style={st.detailsBtn}
                              >
                                <Text style={[st.detailsBtnText, { fontSize: scaleText(11.5, textScale) }]}>{detailsOpen ? 'Hide stats' : 'Stats'}</Text>
                                <RotatingCaret open={detailsOpen} color={PAPER.teal} size={scaleText(11.5, textScale)} />
                              </TactilePressable>
                            </View>
                          )}
                          <AnimatedDisclosure visible={detailsOpen && weaponStats.length > 0} travelY={6}>
                            <View style={st.statsPillGrid} testID="unlock-weapon-details">
                              {weaponStats.map(line => (
                                <View key={line.key} style={st.statPill} accessibilityLabel={`${bracketParam(line.label)} ${formatStat(line.unit, line.value)}`}>
                                  <Text style={[st.statPillValue, { fontSize: scaleText(14, textScale) }]}>{formatStat(line.unit, line.value)}</Text>
                                  <Text style={[st.statPillLabel, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{line.label}</Text>
                                </View>
                              ))}
                            </View>
                          </AnimatedDisclosure>
                          {u.kind === 'weapon' && u.firstWeapon && u.level === undefined && showFirstWeaponBeltNote && (
                            <View style={st.charmBox} testID="unlock-weapon-keep-note">
                              <Text style={[st.rowTitle, { fontSize: scaleText(13.5, textScale) }]}>Stays on your belt forever!</Text>
                              <Text style={[st.rowBody, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.38) }]}>
                                Never used up — fires automatically when you match.
                              </Text>
                            </View>
                          )}
                          {save.bountiesUnlocked && weaponBountyCount > 0 && (
                            <View style={st.bountyInfoRow} testID="unlock-opens-bounties">
                              <CraftIcon name="trophy" size={15} />
                              <Text style={[st.bountyInfoText, { fontSize: scaleText(12.5, textScale) }]}>Also unlocks {weaponBountyCount} new Bounties at Camp.</Text>
                            </View>
                          )}
                          {charmsFull && !charmEquipped && onSwapCharm && (
                            <View style={st.charmBox} testID="unlock-swap-box">
                              <Text style={[st.rowTitle, { fontSize: scaleText(14.5, textScale) }]}>Swap onto your belt now:</Text>
                              <View style={st.swapRow}>
                                {belt.map(equippedId => {
                                  const ew = getArmoryWeapon(equippedId, builds);
                                  if (!ew) return null;
                                  return (
                                    <TactilePressable key={equippedId} testID={`unlock-swap-${equippedId}`} onPress={() => { band.audition(w.id); onSwapCharm(equippedId, w.id); }} style={st.swapBtn} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityLabel={`Swap ${ew.name} out for ${w.name}`}>
                                      <WeaponArtIcon weaponId={ew.id} fallbackIcon={ew.icon} size={26} />
                                      <Text style={[st.swapBtnText, { fontSize: scaleText(13, textScale) }]}>Swap {ew.name}</Text>
                                    </TactilePressable>
                                  );
                                })}
                              </View>
                            </View>
                          )}
                        </>
                      )}

                      {evo && (
                        <>
                          <View style={st.evoMetaRow}>
                            <View style={st.evoPill}>
                              <CraftIcon name="target" size={13} />
                              <Text style={[st.evoPillText, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{evolutionConditionShort(evo, colorblind)}</Text>
                            </View>
                            <View style={st.evoPillGold} testID="unlock-evo-lifecycle">
                              <CraftIcon name={evoLifecycleCraftIcon} size={13} />
                              <Text style={[st.evoPillGoldText, { fontSize: scaleText(12, textScale) }]}>{evoLifecycleLabel}</Text>
                            </View>
                          </View>
                          <Text style={[st.rowBody, st.tealStrong, { fontSize: scaleText(13.5, textScale) }]}>Trigger: {evolutionConditionText(evo, colorblind)}</Text>
                          <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>{evo.summary}</Text>
                          <View style={st.detailsToggleRow}>
                            <TactilePressable
                              testID="unlock-evo-details-toggle"
                              onPress={() => { sfx('click'); setDetailsOpen(v => !v); }}
                              translateY={BTN_PRESS.smallTranslateY}
                              accessibilityRole="button"
                              accessibilityState={{ expanded: detailsOpen }}
                              accessibilityLabel={`${detailsOpen ? 'Hide' : 'Show'} exact details for ${evo.name}`}
                              style={st.detailsBtn}
                            >
                              <Text style={[st.detailsBtnText, { fontSize: scaleText(11.5, textScale) }]}>{detailsOpen ? 'Hide details' : 'Details'}</Text>
                              <RotatingCaret open={detailsOpen} color={PAPER.teal} size={scaleText(11.5, textScale)} />
                            </TactilePressable>
                          </View>
                          <AnimatedDisclosure visible={detailsOpen} travelY={6}>
                            <View style={st.detailsBox} testID="unlock-evo-details">
                              <EvoRichText text={evo.tagline} evoScaling={evo.evoScaling} style={[st.rowBody, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.4) }]} />
                            </View>
                          </AnimatedDisclosure>
                          {!evoWeaponOwned && evoWeapon && <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>Ready as soon as you unlock {evoWeapon.name} in your Armory!</Text>}
                          {u?.kind === 'evolution' && u.firstEvolution && evoMechanic && (
                            <View style={st.charmBox}>
                              <Text style={[st.rowTitle, { fontSize: scaleText(14.5, textScale) }]}>How Weapon Evolutions work</Text>
                              {evoMechanic.body.map((p, k) => <Text key={k} style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>{p}</Text>)}
                            </View>
                          )}
                        </>
                      )}

                      {feature?.id === 'swaps' ? (
                        <View style={{ gap: 10 }} testID="unlock-swaps-beat0">
                          <Text style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>
                            Swap Lenses replace one rule on a weapon — zero clutter, 100% free to move anytime in Armory or Level Preview!
                          </Text>
                          {starterLens && (
                            <View style={st.starterLensCard} testID="unlock-starter-lens">
                              <View style={st.starterLensHead}>
                                <View style={st.starterLensIcon}>
                                  <Icon name={starterLens.icon} size={18} color="#0F766E" noShadow />
                                </View>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <Text style={st.starterLensEyebrow}>STARTER LENS INCLUDED</Text>
                                  <Text style={[st.rowTitle, { fontSize: scaleText(14.5, textScale) }]}>{starterLens.name}</Text>
                                </View>
                              </View>
                              <View style={st.lensDiffBox}>
                                <View style={st.lensBeforePill}>
                                  <Text style={st.lensBeforePillText}>20% chance per match</Text>
                                </View>
                                <Text style={st.lensArrowText}>→</Text>
                                <View style={st.lensAfterPill}>
                                  <Text style={st.lensAfterPillText}>Every 3rd match</Text>
                                </View>
                              </View>
                              <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>Zero randomness — fires right on cue! Great for beating 3-2 Jammer-Zix.</Text>
                            </View>
                          )}
                          <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>
                            Collect all 12 Lenses across Worlds 3–5 (beat World 3 Boss 3-10 for a 2nd Belt Lens Slot!).
                          </Text>
                        </View>
                      ) : (
                        feature && getMechanic(feature.mechanic).body.map((p, k) => <Text key={k} style={[st.rowBody, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.4) }]}>{p}</Text>)
                      )}
                      {feature?.id === 'coins' && (
                        <Text style={[st.rowBody, { color: '#8C5D18', fontWeight: '800', fontSize: scaleText(13.5, textScale) }]}>You already have {formatCoins(save.coins)} coins from your Stars!</Text>
                      )}
                    </View>
                  </Rise>
                </Animated.View>
              )}
            </>
          )}
        </ScrollView>

        <Animated.View style={[st.footer, isShortLandscape && st.footerCompact, { paddingBottom: Math.max(insets.bottom, isShortLandscape ? 10 : 18) }, leaveStyle]}>
          {!revealed && !isBatchedStep ? (
            <Rise key={`reveal-${i}`} delay={i === 0 ? OPEN_HERO_MS + MS.feedback : MS.feedback} reduced={reduced} style={st.footerInner}>
              <StitchedButton testID="unlock-reveal" onPress={reveal} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth accessibilityLabel="Reveal">
                <Text style={[st.ctaText, { fontSize: scaleText(15.5, textScale) }]}>Reveal</Text>
              </StitchedButton>
            </Rise>
          ) : (
            <View style={st.footerInner}>
              <Rise key={`act-${i}`} delay={isBatchedStep ? STAGGER.item : detailAt(2, i > 0) - SWAP_MS} reduced={reduced} style={st.footerInner}>
                {footerAction.note && <Text style={[st.note, { fontSize: scaleText(12.5, textScale) }]}>{footerAction.note}</Text>}
                <View style={st.footerCtaWrap}>
                  {footerAction.sparkles && <View pointerEvents="none" style={[st.footerSparkle, st.footerSparkleLeft]}><CraftIcon name="sparkles" size={16} /></View>}
                  <StitchedButton testID="unlock-primary" onPress={footerAction.onPress} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
                    <Text style={[st.ctaText, { fontSize: scaleText(15.5, textScale) }]}>{footerAction.label}</Text>
                  </StitchedButton>
                  {footerAction.sparkles && <View pointerEvents="none" style={[st.footerSparkle, st.footerSparkleRight]}><CraftIcon name="sparkles" size={16} /></View>}
                </View>
                {footerAction.secondary && (
                  <TactilePressable testID={footerAction.secondary.testID} onPress={advance} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" style={st.secondary}>
                    <Text style={[st.secondaryText, { fontSize: scaleText(13, textScale) }]}>{footerAction.secondary.label}</Text>
                  </TactilePressable>
                )}
              </Rise>
            </View>
          )}
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1 },
  flex1: { flex: 1 },
  stretch: { alignSelf: 'stretch' },
  tealStrong: { color: PAPER.tealDark, fontWeight: '800' },
  scrollView: { flex: 1, minHeight: 0 },
  topActions: { position: 'absolute', right: 14, zIndex: 20 },
  claimAllBtn: { position: 'relative', minHeight: 40, paddingHorizontal: 13, paddingVertical: 7, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.goldEdge, backgroundColor: PAPER.gold, alignItems: 'center', justifyContent: 'center' },
  claimAllStitch: insetStitchStyle(3, 7, 'rgba(116, 79, 14, 0.5)'),
  claimAllText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 12.5, letterSpacing: 0.3 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 12, paddingTop: 58, paddingBottom: 10, gap: 8, maxWidth: 460, width: '100%', alignSelf: 'center' },
  scrollBatched: { justifyContent: 'flex-start', gap: 6 },
  scrollCompactPortrait: { paddingHorizontal: 12, paddingTop: 52, paddingBottom: 10, gap: 6 },
  scrollCompactPortraitNoTopBtn: { paddingTop: 48 },
  scrollCompact: { paddingTop: 12, paddingBottom: 10, paddingHorizontal: 16, gap: 6, maxWidth: 640 },
  footer: { alignSelf: 'center', width: '100%', maxWidth: 460, minHeight: 72, paddingHorizontal: 22, paddingTop: 4, paddingBottom: 14 },
  footerCompact: { maxWidth: 640, minHeight: 48, paddingTop: 6, paddingHorizontal: 16 },
  footerInner: { alignSelf: 'stretch', gap: 8, alignItems: 'center' },
  footerCtaWrap: { position: 'relative', alignSelf: 'stretch', justifyContent: 'center' },
  footerSparkle: { position: 'absolute', zIndex: 4, opacity: 0.9 },
  footerSparkleLeft: { left: -14, bottom: 2 },
  footerSparkleRight: { right: -14, top: -4 },
  headsHost: { alignSelf: 'stretch', alignItems: 'center', paddingHorizontal: 6 },
  heads: { alignItems: 'center', gap: 5, maxWidth: '100%' },
  heroTitleText: { letterSpacing: 0.2 },
  eyebrowRibbon: { alignSelf: 'center', marginHorizontal: 16, maxWidth: '92%' },
  eyebrowContentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, flexShrink: 1 },
  revealRing: { position: 'absolute', width: 170, height: 170, borderRadius: 85, borderWidth: 3.5, top: 24 },
  revealRingCompactPortrait: { width: 136, height: 136, borderRadius: 68 },
  eyebrow: { flexShrink: 1, fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', letterSpacing: 1.1, fontSize: 11, textTransform: 'uppercase', textAlign: 'center' },
  heroStageWrap: { alignItems: 'center', justifyContent: 'flex-end', marginTop: 4, marginBottom: 2 },
  pedestalStageSlot: { position: 'relative', alignItems: 'center', justifyContent: 'flex-end' },
  rays: { position: 'absolute', width: 240, height: 240, alignItems: 'center', justifyContent: 'center', top: 0 },
  ray: { position: 'absolute', width: 5, height: 240, opacity: 0.14, borderRadius: 3 },
  heroStandee: { alignItems: 'center', justifyContent: 'flex-end', backgroundColor: 'transparent' },
  heroGroundedWrap: { position: 'relative', alignItems: 'center', justifyContent: 'flex-end' },
  heroPawShadow: { position: 'absolute', bottom: 6, width: 108, height: 15, borderRadius: 54, backgroundColor: 'rgba(84, 52, 8, 0.42)' },
  evoHeroWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  evoMedallion: { position: 'absolute', right: -12, bottom: -10, width: 40, height: 40, borderRadius: 20, backgroundColor: '#4C1D95', borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  lensHeroWrap: { alignItems: 'center', justifyContent: 'center' },
  tease: { fontFamily: BODY_FONT, color: '#EFE4CE', fontSize: 15.5, fontWeight: '700', textAlign: 'center' },
  detailHost: { alignSelf: 'stretch', alignItems: 'center' },
  nameRibbonWrap: { alignSelf: 'stretch', alignItems: 'center', marginTop: -8 },
  nameRibbon: { alignSelf: 'stretch', width: '100%', maxWidth: 370 },
  nameRibbonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  name: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 18, textAlign: 'center', flexShrink: 1 },
  nameCompactPortrait: { fontSize: 16 },
  rarityBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: PAPER.gold, borderWidth: 1, borderColor: PAPER.goldEdge },
  rarity: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', letterSpacing: 0.9, fontSize: 11, textAlign: 'center', textTransform: 'uppercase' },
  card: { position: 'relative', alignSelf: 'stretch', backgroundColor: PAPER.cream, borderRadius: 15, borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: '#C5AD89', borderBottomColor: '#9E7F56', paddingHorizontal: 14, paddingVertical: 12, gap: 8, overflow: 'hidden' },
  programQuoteRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  programQuoteAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: PAPER.creamDeep, borderWidth: 1.5, borderColor: '#C9B390', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  programQuoteBody: { flex: 1, minWidth: 0, gap: 1 },
  programQuoteSpeaker: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: '#8C5D18' },
  programQuoteText: { fontFamily: BODY_FONT, fontSize: 13.5, lineHeight: 18, fontWeight: '700', color: PAPER.ink, flexShrink: 1 },
  programDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#D2C0A2', marginVertical: 1 },
  cardTitle: { fontFamily: DISPLAY_FONT, color: '#8C5D18', fontWeight: '900', letterSpacing: 1.2, fontSize: 11, textTransform: 'uppercase' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  rowIcon: { width: 40, height: 40, borderRadius: 9, backgroundColor: PAPER.creamDeep, borderWidth: 1.5, borderColor: PAPER.kraftDark, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 14.5, flexShrink: 1 },
  rowTag: { color: '#8C5D18', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  rowBody: { fontFamily: BODY_FONT, color: PAPER.ink, fontSize: 13.5, lineHeight: 19, flexShrink: 1, fontWeight: '600' },
  weaponSummaryLead: { fontFamily: BODY_FONT, color: PAPER.ink, fontSize: 14, lineHeight: 19.5, flexShrink: 1, fontWeight: '800' },
  statsPillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  statPill: { backgroundColor: PAPER.creamDeep, borderRadius: 9, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#CBB89A', paddingHorizontal: 10, paddingVertical: 5, minWidth: 86, gap: 1 },
  statPillValue: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontSize: 14, fontWeight: '900' },
  statPillLabel: { flexShrink: 1, fontFamily: BODY_FONT, color: PAPER.inkMuted, fontSize: 11, fontWeight: '700' },
  detailsToggleRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  detailsBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#CBB89A' },
  detailsBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.teal },
  detailsBox: { backgroundColor: PAPER.creamDeep, borderRadius: 10, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#CBB89A', padding: 9, gap: 5 },
  note: { fontFamily: BODY_FONT, color: '#665240', fontSize: 12.5, lineHeight: 17, fontStyle: 'italic', flexShrink: 1 },
  bountyInfoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'stretch', borderTopWidth: 1, borderTopColor: '#D8C7AB', paddingTop: 7 },
  bountyInfoText: { flex: 1, flexShrink: 1, color: PAPER.ink, fontWeight: '700', fontSize: 12.5 },
  evoMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  evoPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#DCF0EC', borderRadius: 999, borderWidth: 1, borderColor: '#7CBAB2', paddingHorizontal: 9, paddingVertical: 3, maxWidth: '100%' },
  evoPillText: { flexShrink: 1, color: PAPER.tealDark, fontSize: 12, fontWeight: '800' },
  evoPillGold: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F7E7BE', borderRadius: 999, borderWidth: 1, borderColor: PAPER.goldDark, paddingHorizontal: 9, paddingVertical: 3 },
  evoPillGoldText: { color: '#784E10', fontSize: 12, fontWeight: '800' },
  slotStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 4 },
  slotBox: { width: 46, height: 46, borderRadius: 10, borderWidth: 2, borderColor: '#C5AD89', backgroundColor: PAPER.creamDeep, alignItems: 'center', justifyContent: 'center' },
  slotBoxNew: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge, borderWidth: 2.5, gap: 1 },
  slotIdxText: { color: '#7A644E', fontSize: 14, fontWeight: '900' },
  slotNewTag: { color: INK, fontSize: 11, fontWeight: '900', letterSpacing: 0.3 },
  lensSlotBox: { borderColor: '#5EEAD4', backgroundColor: '#E6FAF7' },
  lensSlotBoxNew: { backgroundColor: '#0F766E', borderColor: '#065F46', borderWidth: 2.5, gap: 1 },
  lensSlotNewTag: { color: '#CCFBF1', fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  starterLensCard: {
    borderTopWidth: 1,
    borderTopColor: '#A7DFD7',
    paddingTop: 10,
    gap: 8,
  },
  starterLensHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  starterLensIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#CCFBF1',
    borderWidth: 1.5,
    borderColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  starterLensEyebrow: { fontFamily: DISPLAY_FONT, color: '#0F766E', fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  lensDiffBox: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  lensBeforePill: {
    backgroundColor: '#FEE2E2',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 1,
  },
  lensBeforePillText: {
    fontFamily: BODY_FONT,
    color: '#991B1B',
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'line-through',
    flexShrink: 1,
  },
  lensArrowText: { color: PAPER.ink, fontSize: 14, fontWeight: '900' },
  lensAfterPill: {
    backgroundColor: '#CCFBF1',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 1,
  },
  lensAfterPillText: { fontFamily: BODY_FONT, color: '#065F46', fontSize: 13.5, fontWeight: '900', flexShrink: 1 },
  charmBox: { borderTopWidth: 1, borderTopColor: '#D8C7AB', paddingTop: 8, gap: 5 },
  swapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swapBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: PAPER.creamDeep, borderWidth: 1.5, borderColor: PAPER.kraftDark, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  swapBtnText: { color: PAPER.ink, fontWeight: '800', fontSize: 13, flexShrink: 1 },
  ctaText: { flexShrink: 1, fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 15.5, letterSpacing: 1.1, textTransform: 'uppercase', textAlign: 'center' },
  secondary: { minHeight: 44, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 11, backgroundColor: '#EFE4CE', borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#C5AD89', borderBottomColor: '#9E7F56', alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '800', fontSize: 13, letterSpacing: 0.2 },
  batchContainer: { alignSelf: 'stretch', gap: 12 },
  batchItemWrap: { alignSelf: 'stretch', gap: 6 },
  batchEquipBtn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: PAPER.gold, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.goldEdge, paddingHorizontal: 12, paddingVertical: 6 },
  batchEquipBtnText: { color: PAPER.ink, fontWeight: '900', fontSize: 12.5 },
});

export default UnlockReveal;
