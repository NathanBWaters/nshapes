/**
 * Unlock reveal — every new fighter, weapon, per-weapon evolution, or boss
 * belt-slot expansion gets its own full-screen moment: a silhouette on a field
 * of light, a tap to reveal, then a card explaining how it works and a 1-tap
 * button to start using it immediately.
 *
 * Motion (review: docs/motion/reviews/unlock-reveal.md): the dark screen comes up,
 * then the medallion. The tap winds the medallion in (SCALE.windup), it turns edge-on
 * like a card and comes round showing the reward (the swap happens on the edge, never
 * in sight), lands with one accent ring and its sound; then the name, the companion and
 * the card rise in after it, and only then does the new fighter act. No flash.
 * Reduced motion: the faces cross-fade, nothing turns, rays stand still.
 */
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSequence, withDelay, withSpring, Easing, cancelAnimation, runOnJS, ReduceMotion } from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { EASE, exitMs, MS, SCALE, SPRING, STAGGER } from '@/utils/motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useColorblind } from '@/utils/cardColors';
import Icon from '@/components/Icon';
import {
  PaperRibbon,
  PaperTextureLayer,
  PaperTitle,
  StitchedButton,
  TheaterCurtain,
  TheaterPedestal,
} from '@/components/papercraft';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WardrobeUnlockView } from '@/components/wardrobe/WardrobeUnlockView';
import { WeaponAvatar } from '@/components/weapons';
import type { WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { band, sfx } from '@/audio';
import type { CharacterName } from '@/types';
import type { AdventureSave, UnlockableFeature } from '../types';
import {
  charmSlots,
  equippedCharms,
  equippedEvolutionOf,
  isMapAndCampUnlocked,
  weaponBuilds,
  type Unlock,
} from '../progress';
import { getFighter } from '../data/fighters';
import { getPassive } from '../data/passives';
import { getArmoryWeapon } from '../data/armory';
import { getWeaponBounties } from '../data/bounties';
import { evolutionConditionShort, evolutionConditionText, getWeaponEvolution } from '../data/evolutions';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { CAMPAIGN_FEATURES } from '../data/features';
import { LEVELS, getLevel } from '../data/levels';
import { levelFoe } from '../data/foes';
import { isFighterTrial } from '../data/rewards';
import { MECHANICS, getMechanic } from '../data/mechanics';
import { DARK, INK } from './ui';
import { describeUnlock } from './rewards';
import { evolutionsMechanicId } from '../lessons';
import { companionVoice } from '../coach';
import CompanionBubble from './CompanionBubble';
import { REVEAL_EXIT_MS } from './ResultsMotion';
import { WeaponUpgradeCelebration } from './WeaponUpgradeDelta';

export interface BatchedWeaponLevelUp {
  weaponId: string;
  fromLevel: number;
  toLevel: number;
  stars: number[];
}

export type RevealStep =
  | { kind: 'single'; unlock: Unlock }
  | { kind: 'weapon_level_ups'; items: BatchedWeaponLevelUp[]; stars: number[] }
  | { kind: 'cosmetics'; assetKeys: WardrobeAssetKey[]; stars: number[] };

/**
 * Groups an Adventure unlock queue into reveal screens:
 *  - New weapons, new evolutions, fighters, boss belt slots, campaign features,
 *    and secret paths each get their own dedicated milestone screen.
 *  - All weapon level-ups earned from the battle/bounties are merged into ONE
 *    summary screen (merging repeated copies of the same weapon into a single
 *    cumulative `fromLevel -> toLevel` upgrade).
 *  - All newly unlocked wardrobe assets (cosmetics, eye styles, emotes) are
 *    combined into ONE live-equip dress-up screen.
 */
export const groupUnlockSteps = (unlocks: readonly Unlock[]): RevealStep[] => {
  const steps: RevealStep[] = [];
  let levelUpStep: Extract<RevealStep, { kind: 'weapon_level_ups' }> | null = null;
  let cosmeticStep: Extract<RevealStep, { kind: 'cosmetics' }> | null = null;

  for (const u of unlocks) {
    if (u.kind === 'weapon' && u.level !== undefined) {
      if (!levelUpStep) {
        levelUpStep = { kind: 'weapon_level_ups', items: [], stars: [] };
        steps.push(levelUpStep);
      }
      if (!levelUpStep.stars.includes(u.star)) levelUpStep.stars.push(u.star);
      const itemFrom = u.fromLevel ?? Math.max(1, u.level - 1);
      const existing = levelUpStep.items.find(it => it.weaponId === u.id);
      if (existing) {
        existing.fromLevel = Math.min(existing.fromLevel, itemFrom);
        existing.toLevel = Math.max(existing.toLevel, u.level);
        if (!existing.stars.includes(u.star)) existing.stars.push(u.star);
      } else {
        levelUpStep.items.push({
          weaponId: u.id,
          fromLevel: itemFrom,
          toLevel: u.level,
          stars: [u.star],
        });
      }
      continue;
    }

    if (u.kind === 'cosmetic') {
      if (!cosmeticStep) {
        cosmeticStep = { kind: 'cosmetics', assetKeys: [], stars: [] };
        steps.push(cosmeticStep);
      }
      if (!cosmeticStep.assetKeys.includes(u.id)) cosmeticStep.assetKeys.push(u.id);
      if (!cosmeticStep.stars.includes(u.star)) cosmeticStep.stars.push(u.star);
      continue;
    }

    steps.push({ kind: 'single', unlock: u });
  }

  return steps;
};

const formatBatchSourceLabel = (stars: readonly number[]): string => {
  const positive = stars.filter(s => s > 0).sort((a, b) => a - b);
  const hasBounty = stars.includes(0);
  if (positive.length === 0) return 'Bounty reward';
  const minS = positive[0];
  const maxS = positive[positive.length - 1];
  const starStr = minS === maxS ? `${'★'.repeat(minS)}` : `${'★'.repeat(minS)}–${'★'.repeat(maxS)}`;
  return hasBounty ? `${starStr} & Bounty rewards` : `${starStr} reward`;
};

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

/** Dedicated keyboard controller mounted while UnlockReveal is active (React Compiler safe). */
const UnlockRevealKeyHandler: React.FC<{
  enabled: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ enabled, onConfirm, onCancel }) => {
  useKeyboardNav({
    enabled,
    priority: KEY_PRIORITY.OVERLAY,
    onConfirm,
    onCancel,
  });
  return null;
};

const GOLD = DARK.gold;
const TEXT = DARK.text;
const MUTED = DARK.muted;

/** Weapon text was written for score-based modes. In Adventure a point is a point of damage. */
const adventureText = (t: string) => t.replace(/\+(\d+) points?/g, '+$1 damage');

const WINDUP_MS = MS.feedback;
const TURN_MS = MS.feedback;
const EDGE_HOLD_MS = 32;
const SWAP_MS = WINDUP_MS + TURN_MS + 16;
const LAND_MS = WINDUP_MS + TURN_MS + EDGE_HOLD_MS + 144;
const detailAt = (k: number, quick = false) => LAND_MS + (quick ? 60 : 100) + k * (quick ? STAGGER.card : STAGGER.item);
const ACT_MS = detailAt(3) + MS.move;
const LEAVE_MS = exitMs(MS.quick);
const OPEN_TEXT_MS = MS.quick - 40;
const OPEN_HERO_MS = OPEN_TEXT_MS + 80;
const KEEP = ReduceMotion.Never;

const Rise: React.FC<{ delay: number; reduced: boolean; style?: object; children: React.ReactNode }> = ({ delay, reduced, style, children }) => {
  const o = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : 14);
  useEffect(() => {
    o.value = withDelay(reduced ? Math.round(delay / 3) : delay, withTiming(1, { duration: MS.quick, easing: EASE.ui, reduceMotion: KEEP }), KEEP);
    if (!reduced) y.value = withDelay(delay, withTiming(0, { duration: MS.move, easing: EASE.enter }));
    return () => {
      cancelAnimation(o);
      cancelAnimation(y);
    };
  }, [delay, reduced, o, y]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
};

const Rays: React.FC<{ color: string; still: boolean }> = ({ color, still }) => {
  const appActive = useAppActive();
  const rot = useSharedValue(0);
  useEffect(() => {
    if (!appActive || still) {
      cancelAnimation(rot);
      return;
    }
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 26000, easing: Easing.linear }), -1);
    return () => cancelAnimation(rot);
  }, [appActive, still, rot]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  return (
    <Animated.View style={[st.rays, style]} pointerEvents="none">
      {Array.from({ length: 12 }).map((_, i) => (
        <View key={i} style={[st.ray, { backgroundColor: color, transform: [{ rotate: `${i * 15}deg` }] }]} />
      ))}
    </Animated.View>
  );
};

/** Animated 3->4 or 4->5 weapon belt expansion strip (one-shot GPU spring on the newly opened slot). */
const SlotExpansionStrip: React.FC<{
  slotNumber: 4 | 5;
  save: AdventureSave;
  reduced: boolean;
}> = ({ slotNumber, save, reduced }) => {
  const newSlotScale = useSharedValue(reduced ? 1 : 0.45);
  useEffect(() => {
    if (reduced) {
      newSlotScale.value = 1;
      return;
    }
    newSlotScale.value = withDelay(
      MS.feedback,
      withSequence(
        withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.pop }),
        withSpring(1, SPRING.lively)
      )
    );
    return () => cancelAnimation(newSlotScale);
  }, [slotNumber, reduced, newSlotScale]);

  const newSlotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: newSlotScale.value }],
  }));

  const charms = equippedCharms(save);
  const builds = weaponBuilds(save);

  return (
    <View style={st.slotStrip} testID={`unlock-slot-strip-${slotNumber}`}>
      {Array.from({ length: slotNumber }).map((_, idx) => {
        const isNew = idx === slotNumber - 1;
        const wId = charms[idx];
        const w = wId ? getArmoryWeapon(wId, builds) : undefined;
        if (isNew) {
          return (
            <Animated.View key={idx} style={[st.slotBox, st.slotBoxNew, newSlotStyle]}>
              <Icon name="delapouite/party-popper" size={16} color={INK} />
              <Text style={st.slotNewTag}>NEW!</Text>
            </Animated.View>
          );
        }
        return (
          <View key={idx} style={st.slotBox}>
            {w ? (
              <WeaponAvatar weapon={w} size={28} />
            ) : (
              <Text style={st.slotIdxText}>{idx + 1}</Text>
            )}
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
  /** 1-tap equip a newly unlocked per-weapon evolution onto its weapon */
  onEquipEvolution?: (weaponId: string, evoId: string) => void;
  /** Jump to Camp Armory (offered on the final reveal when a 4th/5th weapon slot opens) */
  onOpenArmory?: () => void;
  /** Go to the screen a newly unlocked feature lives on (offered on the last reveal only) */
  onOpenFeature?: (feature: UnlockableFeature) => void;
  /** Go and look at a secret path on the map (offered on the last reveal only) */
  onShowPath?: (levelId: string) => void;
  onDone: () => void;
}

const UnlockReveal: React.FC<UnlockRevealProps> = ({
  unlocks,
  save,
  onUseFighter,
  onEquipCharm,
  onSwapCharm,
  onEquipEvolution,
  onOpenArmory,
  onOpenFeature,
  onShowPath,
  onDone,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winW > winH && winH < 520;
  const isCompactPortrait = !isShortLandscape && winH > 0 && winH < 720;
  const reduced = useReducedMotion();
  const colorblind = useColorblind();
  const [i, setI] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [acting, setActing] = useState(false);
  const backdrop = useSharedValue(0);
  const opened = useSharedValue(0);
  const press = useSharedValue(1);
  const turn = useSharedValue(1);
  const face = useSharedValue(1);
  const leave = useSharedValue(1);
  const sink = useSharedValue(0);
  const closing = useSharedValue(0);
  const [exiting, setExiting] = useState(false);
  const ring = useSharedValue(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const revealing = useRef(false);
  const soundPlayed = useRef(false);
  const doneFired = useRef(false);
  const advancedTo = useRef<number | null>(null);
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const later = (ms: number, fn: () => void) => { timers.current.push(setTimeout(fn, ms)); };
  useEffect(() => () => {
    clearTimers();
    cancelAnimation(backdrop);
    cancelAnimation(opened);
    cancelAnimation(press);
    cancelAnimation(turn);
    cancelAnimation(face);
    cancelAnimation(leave);
    cancelAnimation(sink);
    cancelAnimation(closing);
    cancelAnimation(ring);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    clearTimers();
    setI(0);
    setRevealed(false);
    setActing(false);
    setExiting(false);
    sink.value = 0;
    closing.value = 0;
    press.value = 1;
    turn.value = 1;
    face.value = 1;
    leave.value = 1;
    revealing.current = false;
    soundPlayed.current = false;
    doneFired.current = false;
    advancedTo.current = null;
    backdrop.value = 0;
    backdrop.value = withTiming(1, { duration: MS.quick, easing: EASE.ui, reduceMotion: KEEP });
    opened.value = reduced ? 1 : 0;
    if (!reduced) opened.value = withDelay(OPEN_HERO_MS, withSpring(1, SPRING.lively));
  }, [unlocks]); // eslint-disable-line react-hooks/exhaustive-deps

  const steps = useMemo(() => groupUnlockSteps(unlocks), [unlocks]);
  const currentStep = steps[i];
  const isBatchedStep =
    currentStep?.kind === 'weapon_level_ups' || currentStep?.kind === 'cosmetics';
  useEffect(() => {
    if (!isBatchedStep) return;
    setRevealed(true);
    setActing(true);
    if (!soundPlayed.current) {
      soundPlayed.current = true;
      if (currentStep.kind === 'weapon_level_ups') {
        if (typeof band?.cue === 'function') band.cue('levelUp');
        else sfx('unlock');
      } else {
        sfx('unlock');
      }
    }
  }, [i, isBatchedStep, currentStep?.kind]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const openStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, opened.value * 2.5) * (closing.value > 0 ? leave.value : 1),
    transform: [{ translateY: sink.value * 48 }, { scale: 0.7 + 0.3 * opened.value }],
  }));
  const leaveStyle = useAnimatedStyle(() => ({ opacity: leave.value }));
  const heroStyle = useAnimatedStyle(() => ({ opacity: face.value, transform: [{ scale: press.value }, { scaleX: turn.value }] }));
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
  const fighter = u && u.kind === 'fighter' ? getFighter(u.name) : null;
  const w = u && u.kind === 'weapon' ? getArmoryWeapon(u.id, builds) : null;
  const weaponBountyCount = w && u && u.kind === 'weapon' && u.level === undefined ? getWeaponBounties(w.id).length : 0;
  const evo = u && u.kind === 'evolution' ? getWeaponEvolution(u.id) ?? null : null;
  const evoWeapon = evo ? getArmoryWeapon(evo.weaponId, builds) ?? null : null;
  const slotUnlock = u && u.kind === 'weapon_slot' ? u : null;
  const feature = u && u.kind === 'feature' ? CAMPAIGN_FEATURES[u.feature] : null;
  const path = u && u.kind === 'path' ? getLevel(u.levelId) : null;
  const last = i + 1 >= steps.length;
  const mapAndCampOpen = isMapAndCampUnlocked(save);
  const isFirstBattleReveal = unlocks.some(u => u.kind === 'weapon' && u.firstWeapon);
  const showClaimAll = steps.length > 1 && !exiting && !isFirstBattleReveal;
  const openFeature = feature?.open && last && onOpenFeature ? feature.open : null;
  const featureCtaLabel =
    feature?.id === 'workshop' ? 'Explore the Map' : openFeature?.label;
  const mysteryTease =
    u?.kind === 'weapon' && !mapAndCampOpen
      ? 'A new weapon for your belt!'
      : display?.tease;
  const evoLifecycle = evo ? resolveEvolutionLifecycle(evo) : null;
  const evoLifecycleLabel =
    evoLifecycle === 'permanent'
      ? '∞ Permanent'
      : evoLifecycle === 'one_shot'
        ? 'One-Shot'
        : evo
          ? `${Math.round(evo.durationMs / 1000)}s active`
          : '';
  const evoLifecycleIcon =
    evoLifecycle === 'permanent'
      ? 'lorc/crystal-shine'
      : evoLifecycle === 'one_shot'
        ? 'lorc/power-lightning'
        : 'lorc/stopwatch';
  const trial = fighter && !save.seenMechanics.includes(fighter.signature)
    ? LEVELS.find(l => l.branchOf && l.introduces === fighter.signature) ?? null
    : null;
  const evoId = evolutionsMechanicId();
  const evoMechanic = evo && evoId ? MECHANICS[evoId] : null;

  const playUnlockSound = () => {
    if (soundPlayed.current) return;
    soundPlayed.current = true;
    if (u?.kind === 'weapon') band.audition(u.id);
    else if (u?.kind === 'evolution') band.auditionEvolution(u.id);
    else sfx('unlock');
  };

  const onSwapVisible = () => {
    setRevealed(true);
    revealing.current = false;
  };

  const snapReveal = () => {
    clearTimers();
    cancelAnimation(press);
    cancelAnimation(turn);
    cancelAnimation(face);
    press.value = 1;
    turn.value = 1;
    face.value = 1;
    setRevealed(true);
    setActing(true);
    revealing.current = false;
    playUnlockSound();
  };

  const reveal = () => {
    if (revealed) return;
    if (revealing.current) {
      snapReveal();
      return;
    }
    revealing.current = true;
    soundPlayed.current = false;
    if (reduced) {
      face.value = withSequence(
        KEEP,
        withTiming(0, { duration: MS.feedback, easing: EASE.ui, reduceMotion: KEEP }, finished => { if (finished) runOnJS(onSwapVisible)(); }),
        withTiming(1, { duration: MS.quick, easing: EASE.ui, reduceMotion: KEEP })
      );
      later(MS.feedback + 16, () => { onSwapVisible(); playUnlockSound(); });
      later(MS.feedback + MS.quick, () => setActing(true));
      return;
    }
    press.value = withSequence(
      withTiming(SCALE.windup, { duration: WINDUP_MS, easing: EASE.ui }),
      withDelay(TURN_MS + EDGE_HOLD_MS, withSpring(1, SPRING.lively))
    );
    turn.value = withDelay(
      WINDUP_MS,
      withSequence(
        withTiming(0, { duration: TURN_MS, easing: EASE.impact }, finished => { if (finished) runOnJS(onSwapVisible)(); }),
        withDelay(EDGE_HOLD_MS, withSpring(1, SPRING.lively))
      )
    );
    ring.value = 0;
    ring.value = withDelay(LAND_MS, withTiming(1, { duration: MS.move, easing: EASE.enter }));
    later(SWAP_MS, onSwapVisible);
    later(LAND_MS, playUnlockSound);
    later(ACT_MS, () => setActing(true));
  };

  const finishDone = () => {
    if (doneFired.current) return;
    doneFired.current = true;
    clearTimers();
    onDone();
  };

  const finishAndNavigate = (action: () => void) => {
    if (doneFired.current || exiting) return;
    setExiting(true);
    finishDone();
    action();
  };

  const goNext = (next: number) => {
    if (advancedTo.current === next) return;
    advancedTo.current = next;
    clearTimers();
    setRevealed(false);
    setActing(false);
    setI(next);
    leave.value = 1;
    if (!reduced) turn.value = withDelay(EDGE_HOLD_MS / 2, withSpring(1, SPRING.lively));
    face.value = withTiming(1, { duration: MS.quick, easing: EASE.ui, reduceMotion: KEEP });
    revealing.current = false;
    soundPlayed.current = false;
  };
  const claimAll = () => {
    if (exiting) return;
    clearTimers();
    cancelAnimation(press);
    cancelAnimation(turn);
    cancelAnimation(face);
    cancelAnimation(leave);
    cancelAnimation(backdrop);
    revealing.current = true;
    setExiting(true);
    sfx('unlock');
    finishDone();
  };
  const advance = () => {
    clearTimers();
    if (i + 1 >= steps.length) {
      if (revealing.current) return;
      revealing.current = true;
      setExiting(true);
      closing.value = 1;
      leave.value = withTiming(0, { duration: LEAVE_MS, easing: EASE.exitSoft, reduceMotion: KEEP });
      if (!reduced) {
        press.value = withTiming(0.6, { duration: REVEAL_EXIT_MS, easing: EASE.exitSoft });
        sink.value = withTiming(1, { duration: REVEAL_EXIT_MS, easing: EASE.exitSoft });
      }
      backdrop.value = withDelay(
        LEAVE_MS,
        withTiming(0, { duration: REVEAL_EXIT_MS - LEAVE_MS, easing: EASE.exitSoft, reduceMotion: KEEP }, f => {
          if (f) runOnJS(finishDone)();
        }),
        KEEP,
      );
      // Idempotent safety fallback in case orientation change or interruption cancels the Reanimated exit callback.
      timers.current.push(setTimeout(finishDone, REVEAL_EXIT_MS + 80));
      return;
    }
    if (revealing.current) return;
    revealing.current = true;
    const next = i + 1;
    leave.value = withTiming(0, { duration: LEAVE_MS, easing: EASE.exitSoft, reduceMotion: KEEP });
    if (reduced) {
      face.value = withTiming(0, { duration: LEAVE_MS, easing: EASE.ui, reduceMotion: KEEP }, finished => {
        if (finished) runOnJS(goNext)(next);
      });
      timers.current.push(setTimeout(() => goNext(next), LEAVE_MS + 80));
      return;
    }
    turn.value = withTiming(0, { duration: TURN_MS, easing: EASE.impact }, finished => {
      if (finished) runOnJS(goNext)(next);
    });
    timers.current.push(setTimeout(() => goNext(next), TURN_MS + 80));
  };

  const belt = equippedCharms(save);
  const charmEquipped = Boolean(u && u.kind === 'weapon' && belt.includes(u.id));
  const charmsFull = belt.length >= charmSlots(save);
  const evoWeaponOwned = Boolean(evoWeapon && save.armory.includes(evoWeapon.id));
  const evoWeaponOnBelt = Boolean(evoWeapon && belt.includes(evoWeapon.id));
  const evoAlreadyEquipped = Boolean(evo && evoWeapon && equippedEvolutionOf(save, evoWeapon.id) === evo.id);
  const sourceLabel = levelUpStep
    ? formatBatchSourceLabel(levelUpStep.stars)
    : cosmeticsStep
      ? formatBatchSourceLabel(cosmeticsStep.stars)
      : path
        ? 'Secret'
        : slotUnlock
          ? `Boss milestone · ${slotUnlock.levelId}`
          : (u?.star ?? 0) === 0
            ? 'Bounty reward'
            : `${'★'.repeat(u!.star)} reward`;

  const stepHeadline = levelUpStep
    ? levelUpStep.items.length === 1
      ? `${getArmoryWeapon(levelUpStep.items[0].weaponId, builds)?.name ?? 'Weapon'} Leveled Up!`
      : `${levelUpStep.items.length} Weapons Leveled Up!`
    : cosmeticsStep
      ? cosmeticsStep.assetKeys.length === 1
        ? 'New Look Unlocked!'
        : `${cosmeticsStep.assetKeys.length} New Looks Unlocked!`
      : (display?.headline ?? 'Reward Unlocked!');

  const handleEquipEvoAction = () => {
    if (!evo || !evoWeapon) return;
    if (evoWeaponOwned && !evoWeaponOnBelt && !charmsFull) {
      onEquipCharm(evoWeapon.id);
    }
    if (evoWeaponOwned && !evoAlreadyEquipped) {
      onEquipEvolution?.(evoWeapon.id, evo.id);
    }
  };

  const handlePrimaryConfirm = () => {
    if (!revealed) {
      reveal();
      return;
    }
    sfx('confirm');
    if (fighter) {
      onUseFighter(fighter.name);
      advance();
      return;
    }
    if (w) {
      if (!charmEquipped && !charmsFull) {
        onEquipCharm(w.id);
      }
      advance();
      return;
    }
    if (evo && evoWeapon && evoWeaponOwned && (!evoAlreadyEquipped || (!evoWeaponOnBelt && !charmsFull))) {
      handleEquipEvoAction();
      advance();
      return;
    }
    if (slotUnlock && last && onOpenArmory) {
      finishAndNavigate(onOpenArmory);
      return;
    }
    if (feature && openFeature) {
      finishAndNavigate(() => onOpenFeature?.(feature.id));
      return;
    }
    if (path && last && onShowPath) {
      finishAndNavigate(() => onShowPath(path.id));
      return;
    }
    advance();
  };

  const handleCancelKey = () => {
    if (!revealed) {
      reveal();
      return;
    }
    advance();
  };

  return (
    <MotionModal visible interactive={!exiting} transparent onRequestClose={handleCancelKey}>
      <UnlockRevealKeyHandler
        enabled={!exiting}
        onConfirm={handlePrimaryConfirm}
        onCancel={handleCancelKey}
      />
      <View
        testID="unlock-modal"
        pointerEvents={exiting ? 'none' : 'auto'}
        style={[
          st.overlay,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]} pointerEvents="none">
          <TheaterCurtain
            showPedestal={false}
            curtainIntensity={isShortLandscape ? 'compact' : 'full'}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        {showClaimAll && (
          <View style={[st.topActions, { top: Math.max(insets.top, 8) + 6, right: Math.max(insets.right, 14) }]}>
            <TouchableOpacity
              testID="unlock-claim-all"
              onPress={claimAll}
              style={[st.claimAllBtn, PAPER_SHADOW.sm]}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Claim all ${steps.length - i} remaining rewards`}
            >
              <View pointerEvents="none" style={st.claimAllStitch} />
              <Text style={st.claimAllText}>Claim All ({steps.length - i})</Text>
            </TouchableOpacity>
          </View>
        )}
        <ScrollView
          style={st.scrollView}
          contentContainerStyle={[
            st.scroll,
            isCompactPortrait && st.scrollCompactPortrait,
            isCompactPortrait && !showClaimAll && st.scrollCompactPortraitNoTopBtn,
            isShortLandscape && st.scrollCompact,
          ]}
          showsVerticalScrollIndicator
          bounces={false}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View style={[leaveStyle, st.headsHost]}>
          <Rise key={`heads-${i}`} delay={i === 0 ? OPEN_TEXT_MS : 0} reduced={reduced} style={st.heads}>
            <PaperRibbon
              tone="cream"
              foldedTails
              stitched
              size="sm"
              style={st.eyebrowRibbon}
            >
              <Text style={st.eyebrow}>
                {sourceLabel}{steps.length > 1 ? `  ·  ${i + 1} of ${steps.length}` : ''}
              </Text>
            </PaperRibbon>
            <PaperTitle
              text={stepHeadline}
              size={isShortLandscape ? 19 : isCompactPortrait ? 21 : 25}
              color="#D84A32"
              outlineColor={PAPER.stickerWhite}
              extrudeColor={PAPER.goldDark}
              outlineWidth={isShortLandscape ? 2 : 3}
              extrudeDepth={isShortLandscape ? 2 : 3}
              wrap
            />
          </Rise>
          </Animated.View>

          {levelUpStep ? (
            <Animated.View key={`levelups-${i}`} style={[st.batchContainer, leaveStyle]} testID="unlock-batched-level-ups">
              <Rise delay={STAGGER.item} reduced={reduced} style={{ alignSelf: 'stretch' }}>
                <CompanionBubble
                  character={save.selectedFighter}
                  tone="dark"
                  mood="victory"
                  avatarSize={36}
                  text={
                    levelUpStep.items.length === 1
                      ? `${companionVoice(save.selectedFighter).cheer} Your weapon leveled up — check out what improved!`
                      : `${companionVoice(save.selectedFighter).cheer} ${levelUpStep.items.length} weapons leveled up at once — here’s every stat boost!`
                  }
                  style={{ alignSelf: 'stretch' }}
                />
              </Rise>

              <View style={st.batchList}>
                {levelUpStep.items.map((item, idx) => {
                  const build = builds[item.weaponId];
                  const upgraded = getArmoryWeapon(item.weaponId, {
                    ...builds,
                    [item.weaponId]: { level: item.toLevel, tuning: build?.tuning ?? {} },
                  });
                  if (!upgraded) return null;
                  const onBelt = belt.includes(item.weaponId);
                  const starTag = formatBatchSourceLabel(item.stars).toUpperCase();
                  return (
                    <Rise
                      key={`${item.weaponId}-${item.toLevel}`}
                      delay={Math.min(idx + 1, 5) * STAGGER.card}
                      reduced={reduced}
                      style={{ alignSelf: 'stretch', gap: 6 }}
                    >
                      <WeaponUpgradeCelebration
                        weapon={upgraded}
                        fromLevel={item.fromLevel}
                        toLevel={item.toLevel}
                        tuning={build?.tuning}
                        sourceLabel={`${onBelt ? 'ON YOUR BELT' : 'ARMORY'} · ${starTag}`}
                        testID={`unlock-levelup-card-${item.weaponId}`}
                      />
                      {!onBelt && !charmsFull && (
                        <TouchableOpacity
                          testID={`unlock-levelup-equip-${item.weaponId}`}
                          onPress={() => {
                            sfx('confirm');
                            band.audition(item.weaponId);
                            onEquipCharm(item.weaponId);
                          }}
                          style={st.batchEquipBtn}
                          activeOpacity={0.85}
                          accessibilityRole="button"
                          accessibilityLabel={`Equip ${upgraded.name} on belt`}
                        >
                          <Icon name="lorc/belt-buckles" size={14} color={INK} noShadow />
                          <Text style={st.batchEquipBtnText}>{`Equip ${upgraded.name} on Belt`}</Text>
                        </TouchableOpacity>
                      )}
                    </Rise>
                  );
                })}
              </View>
            </Animated.View>
          ) : cosmeticsStep ? (
            <Animated.View key={`cosmetics-${i}`} style={[st.batchContainer, leaveStyle]}>
              <WardrobeUnlockView
                assetKeys={cosmeticsStep.assetKeys}
                character={save.selectedFighter}
                compact={isShortLandscape}
                reduced={reduced}
                testID="unlock-batched-cosmetics"
              />
            </Animated.View>
          ) : (
          <>
          <Animated.View style={[st.heroStageWrap, openStyle]}>
            <View style={[st.heroWrap, isCompactPortrait && st.heroWrapCompactPortrait, isShortLandscape && st.heroWrapCompact]}>
              <Rays color={accent} still={reduced} />
              <Animated.View pointerEvents="none" style={[st.revealRing, isCompactPortrait && st.revealRingCompactPortrait, { borderColor: accent }, ringStyle]} />
              {revealed ? (
                <Animated.View
                  style={[
                    fighter || w || evo || path ? st.heroStandee : st.heroFeatureSticker,
                    isCompactPortrait && (fighter || w || evo || path ? st.heroStandeeCompactPortrait : st.heroCompactPortrait),
                    isShortLandscape && (fighter || w || evo || path ? st.heroStandeeCompact : st.heroCompact),
                    heroStyle,
                  ]}
                >
                  {fighter ? (
                    <FighterAvatar
                      testID="unlock-revealed-fighter"
                      character={fighter.name}
                      size={isShortLandscape ? 78 : isCompactPortrait ? 104 : 128}
                      mood="victory"
                      reaction={acting ? { type: 'ecstatic', id: i + 1 } : null}
                      showStandeeBase={false}
                      interactive
                    />
                  ) : w ? (
                    <WeaponAvatar
                      testID="unlock-revealed-weapon"
                      weapon={w}
                      size={isShortLandscape ? 72 : isCompactPortrait ? 94 : 118}
                      interactive
                    />
                  ) : evo && evoWeapon ? (
                    <View style={st.evoHeroWrap} testID="unlock-revealed-evolution">
                      <WeaponAvatar weapon={evoWeapon} size={isShortLandscape ? 64 : isCompactPortrait ? 80 : 98} interactive />
                      <View style={[st.evoMedallion, { borderColor: accent }]}>
                        <Icon name={evo.icon} size={isShortLandscape ? 18 : 24} color={COLORS.actionYellow} />
                      </View>
                    </View>
                  ) : path ? (
                    <EnemyAvatar testID="unlock-revealed-path" enemy={levelFoe(path)} size={isShortLandscape ? 72 : isCompactPortrait ? 94 : 118} mood="idle" reaction={acting ? { type: 'entrance', id: i + 1 } : null} interactive />
                  ) : (
                    <Icon name={icon} size={isShortLandscape ? 52 : isCompactPortrait ? 66 : 84} color={INK} />
                  )}
                </Animated.View>
              ) : (
                <Pressable
                  onPress={reveal}
                  accessibilityRole="button"
                  accessibilityLabel="Reveal reward"
                >
                  <Animated.View style={[st.hero, isCompactPortrait && st.heroCompactPortrait, isShortLandscape && st.heroCompact, { borderColor: PAPER.gold, backgroundColor: PAPER.navySurface }, heroStyle]}>
                    <Icon name={icon} size={isShortLandscape ? 56 : isCompactPortrait ? 72 : 92} color="#121C26" />
                    <Text style={st.heroQ}>?</Text>
                  </Animated.View>
                </Pressable>
              )}
            </View>
            <TheaterPedestal
              width={isShortLandscape ? 136 : isCompactPortrait ? 174 : 210}
              style={[
                st.heroPedestal,
                isCompactPortrait && st.heroPedestalCompactPortrait,
                isShortLandscape && st.heroPedestalCompact,
              ]}
            />
          </Animated.View>

          {!revealed ? (
            <Rise key={`tease-${i}`} delay={i === 0 ? OPEN_HERO_MS + MS.feedback : MS.feedback} reduced={reduced}>
              <Text style={st.tease}>{mysteryTease}</Text>
            </Rise>
          ) : (
            <Animated.View key={`detail-${i}`} style={[{ alignSelf: 'stretch', gap: isCompactPortrait ? 8 : 12, alignItems: 'center' }, leaveStyle]}>
              <Rise delay={detailAt(0, i > 0) - SWAP_MS} reduced={reduced} style={{ alignItems: 'center', gap: 4 }}>
                <Text style={[st.name, isCompactPortrait && st.nameCompactPortrait]}>{display?.name}</Text>
                {display?.badge && <Text style={[st.rarity, { color: accent }]}>{display.badge}</Text>}
              </Rise>

              <Rise delay={detailAt(1, i > 0) - SWAP_MS} reduced={reduced} style={{ alignSelf: 'stretch' }}>
              <CompanionBubble
                character={fighter ? fighter.name : save.selectedFighter}
                tone="dark"
                mood="victory"
                avatarSize={38}
                text={
                  fighter
                    ? `${companionVoice(fighter.name).hello} I’m ${fighter.name}. Pick me whenever you like!`
                    : slotUnlock
                      ? slotUnlock.slotNumber === 4
                        ? `${companionVoice(save.selectedFighter).cheer} 4th weapon slot unlocked — add a new Synergy partner!`
                        : `${companionVoice(save.selectedFighter).cheer} 5th weapon slot unlocked — unleash a full-belt engine!`
                      : evo && evoWeapon
                        ? `${companionVoice(save.selectedFighter).cheer} ${evo.name} awakened for ${evoWeapon.name} — hit its goal mid-fight!`
                        : u && u.kind === 'weapon' && u.firstWeapon
                          ? `${companionVoice(save.selectedFighter).cheer} Our first weapon! I clipped it on. It fires by itself.`
                          : `${companionVoice(save.selectedFighter).cheer} Look what we won!`
                }
                style={{ alignSelf: 'stretch' }}
              />
              </Rise>

              <Rise delay={detailAt(2, i > 0) - SWAP_MS} reduced={reduced} style={{ alignSelf: 'stretch' }}>
              <View style={[st.card, PAPER_SHADOW.md]}>
                <PaperTextureLayer tone="navy" opacity={0.45} borderRadius={12} />
                <View pointerEvents="none" style={st.cardStitch} />
                <Text style={st.cardTitle}>
                  {path ? 'What is it?' : slotUnlock ? 'Belt expansion' : 'How it works'}
                </Text>
                {path && (
                  <>
                    <Text style={st.rowBody}>
                      {path.rules.sandbox
                        ? getMechanic(path.introduces).body[0]
                        : isFighterTrial(path)
                          ? `A side level built around one fighter: ${getMechanic(path.introduces).title}. It is optional and has its own stars and rewards.`
                          : `An optional fight against ${levelFoe(path).name}: tougher than the main path, with its own stars and better loot.`}
                    </Text>
                    {path.rules.sandbox && <Text style={st.rowBody}>{getMechanic(path.introduces).body[2]}</Text>}
                    <Text style={st.note}>It was not on the map until now. Secret paths only show up once you earn them.</Text>
                  </>
                )}
                {slotUnlock && (
                  <>
                    <SlotExpansionStrip slotNumber={slotUnlock.slotNumber} save={save} reduced={reduced} />
                    <Text style={st.rowBody}>
                      Carry {slotUnlock.slotNumber} weapons into every fight — chain more Synergy Graph hooks and ignite more Weapon Evolutions at once!
                    </Text>
                    <Text style={st.note}>
                      {slotUnlock.slotNumber === 4
                        ? 'Defeat the World 2 Boss (2-10) next to unlock your 5th weapon slot.'
                        : 'An optional 6th weapon slot is also available in the Camp Workshop.'}
                    </Text>
                  </>
                )}
                {fighter && (trial ? (
                  <>
                    <Text style={st.rowBody}>
                      {fighter.passives.length === 1
                        ? `Plays by one passive: ${getPassive(fighter.passives[0]).name}.`
                        : `Plays by two passives: ${fighter.passives.map(id => getPassive(id).name).join(' & ')}.`}
                    </Text>
                    <Text style={st.note}>
                      Their trial, {trial.id} {trial.name}, now hangs off the map: it teaches {fighter.passives.length === 1 ? 'their passive' : 'both passives'}.
                    </Text>
                  </>
                ) : (
                  <>
                    {fighter.passives.map(id => {
                      const p = getPassive(id);
                      return (
                        <View key={id} style={st.row}>
                          <View style={st.rowIcon}><Icon name={p.icon} size={22} color={INK} /></View>
                          <View style={{ flex: 1 }}>
                            <Text style={st.rowTitle}>{p.name} <Text style={st.rowTag}>ALWAYS ON</Text></Text>
                            <Text style={st.rowBody}>{p.text}</Text>
                          </View>
                        </View>
                      );
                    })}
                    <Text style={st.note}>
                      Spend stars in {fighter.name}'s skill tree at Camp to grow {fighter.passives.length === 1 ? 'this passive' : 'these passives'}.
                    </Text>
                  </>
                ))}
                {w && u && (
                  <>
                    {u.kind === 'weapon' && u.level !== undefined && (
                      <Text style={[st.rowBody, { color: '#5EEAD4' }]}>
                        Level {u.level}: {w.shortDescription}
                      </Text>
                    )}
                    <Text style={st.rowBody}>{adventureText(w.description)}</Text>
                    {w.flavorText && !(u.kind === 'weapon' && u.firstWeapon) ? <Text style={st.note}>{adventureText(w.flavorText)}</Text> : null}
                    {u.kind === 'weapon' && u.level === undefined && (
                      <View style={st.charmBox} testID="unlock-weapon-keep-note">
                        <Text style={st.rowTitle}>
                          {u.firstWeapon ? 'Already on your Weapon Belt' : 'You keep this weapon!'}
                        </Text>
                        <Text style={st.rowBody}>
                          You keep every weapon you unlock! It triggers automatically when you match.
                        </Text>
                      </View>
                    )}
                    {save.bountiesUnlocked && weaponBountyCount > 0 && (
                      <View style={st.bountyInfoRow} testID="unlock-opens-bounties">
                        <Icon name="lorc/trophy" size={14} color={GOLD} />
                        <Text style={st.bountyInfoText}>
                          Also unlocks {weaponBountyCount} new Bounties at Camp.
                        </Text>
                      </View>
                    )}
                    {charmsFull && !charmEquipped && onSwapCharm && (
                      <View style={st.charmBox} testID="unlock-swap-box">
                        <Text style={st.rowTitle}>Swap onto your belt now:</Text>
                        <View style={st.swapRow}>
                          {belt.map(equippedId => {
                            const equippedWeapon = getArmoryWeapon(equippedId, builds);
                            if (!equippedWeapon) return null;
                            return (
                              <TouchableOpacity
                                key={equippedId}
                                testID={`unlock-swap-${equippedId}`}
                                onPress={() => {
                                  band.audition(w.id);
                                  onSwapCharm(equippedId, w.id);
                                }}
                                style={st.swapBtn}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel={`Swap ${equippedWeapon.name} out for ${w.name}`}
                              >
                                <WeaponAvatar weapon={equippedWeapon} size={24} />
                                <Text style={st.swapBtnText}>Swap {equippedWeapon.name}</Text>
                              </TouchableOpacity>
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
                        <Icon name="lorc/archery-target" size={12} color="#5EEAD4" />
                        <Text style={st.evoPillText} numberOfLines={1}>{evolutionConditionShort(evo, colorblind)}</Text>
                      </View>
                      <View style={st.evoPillGold} testID="unlock-evo-lifecycle">
                        <Icon name={evoLifecycleIcon} size={12} color={GOLD} />
                        <Text style={st.evoPillGoldText}>{evoLifecycleLabel}</Text>
                      </View>
                    </View>
                    <Text style={[st.rowBody, { color: '#5EEAD4' }]}>
                      Trigger: {evolutionConditionText(evo, colorblind)}
                    </Text>
                    <Text style={st.rowBody}>{evo.tagline}</Text>
                    {!evoWeaponOwned && evoWeapon && (
                      <Text style={st.note}>
                        Ready as soon as you unlock {evoWeapon.name} in your Armory!
                      </Text>
                    )}
                    {u && u.kind === 'evolution' && u.firstEvolution && evoMechanic && (
                      <View style={st.charmBox}>
                        <Text style={st.rowTitle}>How Weapon Evolutions work</Text>
                        {evoMechanic.body.map((p, k) => <Text key={k} style={st.rowBody}>{p}</Text>)}
                      </View>
                    )}
                  </>
                )}
                {feature && getMechanic(feature.mechanic).body.map((p, k) => (
                  <Text key={k} style={st.rowBody}>{p}</Text>
                ))}
                {feature?.id === 'coins' && (
                  <Text style={[st.rowBody, { color: '#FCD34D', fontWeight: '800' }]}>
                    Your purse already holds {save.coins.toLocaleString()}¢ from your Stars!
                  </Text>
                )}
              </View>
              </Rise>
            </Animated.View>
          )}
          </>
          )}
        </ScrollView>

        <View style={[st.footer, isShortLandscape && st.footerCompact, { paddingBottom: Math.max(insets.bottom, isShortLandscape ? 10 : 18) }]}>
          {!revealed && !isBatchedStep ? (
            <Rise key={`reveal-${i}`} delay={i === 0 ? OPEN_HERO_MS + MS.feedback : MS.feedback} reduced={reduced} style={st.footerInner}>
            <StitchedButton testID="unlock-reveal" onPress={reveal} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth accessibilityLabel="Reveal">
              <Text style={st.ctaText}>Reveal</Text>
            </StitchedButton>
            </Rise>
          ) : (
            <Animated.View style={[st.footerInner, leaveStyle]}>
            <Rise key={`act-${i}`} delay={isBatchedStep ? STAGGER.item : detailAt(2, i > 0) - SWAP_MS} reduced={reduced} style={st.footerInner}>
        {isBatchedStep && (
          <StitchedButton testID="unlock-primary" onPress={() => { sfx('confirm'); advance(); }} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
            <Text style={st.ctaText}>{last ? 'Awesome!' : 'Continue'}</Text>
          </StitchedButton>
        )}
        {fighter && (
          <>
            <StitchedButton testID="unlock-primary" onPress={() => { sfx('confirm'); onUseFighter(fighter.name); advance(); }} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
              <Text style={st.ctaText}>Fight as {fighter.name}</Text>
            </StitchedButton>
            <TouchableOpacity onPress={advance} style={st.secondary}>
              <Text style={st.secondaryText}>Keep {save.selectedFighter} for now</Text>
            </TouchableOpacity>
          </>
        )}
        {w && (
          charmEquipped || charmsFull ? (
            <>
              {!charmEquipped && <Text style={st.note}>Your weapon belt is full. Swap weapons on the level preview or at Camp.</Text>}
              <StitchedButton testID="unlock-primary" onPress={() => { sfx('confirm'); advance(); }} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
                <Text style={st.ctaText}>{charmEquipped ? 'Equipped ✓  Continue' : 'Continue'}</Text>
              </StitchedButton>
            </>
          ) : (
            <>
              <StitchedButton testID="unlock-primary" onPress={() => { sfx('confirm'); onEquipCharm(w.id); advance(); }} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
                <Text style={st.ctaText}>Equip on belt</Text>
              </StitchedButton>
              <TouchableOpacity onPress={advance} style={st.secondary}>
                <Text style={st.secondaryText}>{mapAndCampOpen ? 'Leave it in the Armory' : 'Save for later'}</Text>
              </TouchableOpacity>
            </>
          )
        )}
        {evo && (
          evoWeapon && evoWeaponOwned && !evoAlreadyEquipped && onEquipEvolution ? (
            <>
              <StitchedButton
                testID="unlock-primary"
                onPress={() => {
                  sfx('confirm');
                  handleEquipEvoAction();
                  advance();
                }}
                variant="gold"
                size={isShortLandscape ? 'md' : 'lg'}
                fullWidth
              >
                <Text style={st.ctaText}>
                  {!evoWeaponOnBelt && !charmsFull
                    ? `Equip ${evoWeapon.name} + ${evo.name}`
                    : `Equip ${evo.name} on ${evoWeapon.name}`}
                </Text>
              </StitchedButton>
              <TouchableOpacity onPress={advance} style={st.secondary}>
                <Text style={st.secondaryText}>Keep current evolution</Text>
              </TouchableOpacity>
            </>
          ) : evoWeapon && evoWeaponOwned && !evoWeaponOnBelt && !charmsFull ? (
            <>
              <StitchedButton
                testID="unlock-primary"
                onPress={() => {
                  sfx('confirm');
                  onEquipCharm(evoWeapon.id);
                  advance();
                }}
                variant="gold"
                size={isShortLandscape ? 'md' : 'lg'}
                fullWidth
              >
                <Text style={st.ctaText}>Equip {evoWeapon.name} on belt</Text>
              </StitchedButton>
              <TouchableOpacity onPress={advance} style={st.secondary}>
                <Text style={st.secondaryText}>Leave in Armory</Text>
              </TouchableOpacity>
            </>
          ) : (
            <StitchedButton testID="unlock-primary" onPress={() => { sfx('confirm'); advance(); }} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
              <Text style={st.ctaText}>{evoAlreadyEquipped ? 'Equipped ✓  Continue' : last ? 'Awesome!' : 'Continue'}</Text>
            </StitchedButton>
          )
        )}
        {slotUnlock && (
          last && onOpenArmory ? (
            <>
              <StitchedButton
                testID="unlock-primary"
                onPress={() => {
                  sfx('confirm');
                  finishAndNavigate(onOpenArmory);
                }}
                variant="gold"
                size={isShortLandscape ? 'md' : 'lg'}
                fullWidth
              >
                <Text style={st.ctaText}>Equip a {slotUnlock.slotNumber === 4 ? '4th' : '5th'} Weapon</Text>
              </StitchedButton>
              <TouchableOpacity testID="unlock-later" onPress={advance} style={st.secondary}>
                <Text style={st.secondaryText}>Back to Results</Text>
              </TouchableOpacity>
            </>
          ) : (
            <StitchedButton testID="unlock-primary" onPress={() => { sfx('confirm'); advance(); }} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
              <Text style={st.ctaText}>{last ? 'Awesome!' : 'Continue'}</Text>
            </StitchedButton>
          )
        )}
        {feature && (
          openFeature ? (
            <>
              <StitchedButton
                testID="unlock-primary"
                onPress={() => {
                  sfx('confirm');
                  finishAndNavigate(() => onOpenFeature?.(feature.id));
                }}
                variant="gold"
                size={isShortLandscape ? 'md' : 'lg'}
                fullWidth
              >
                <Text style={st.ctaText}>{featureCtaLabel}</Text>
              </StitchedButton>
              <TouchableOpacity testID="unlock-later" onPress={advance} style={st.secondary}>
                <Text style={st.secondaryText}>Stay on results</Text>
              </TouchableOpacity>
            </>
          ) : (
            <StitchedButton testID="unlock-primary" onPress={() => { sfx('confirm'); advance(); }} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
              <Text style={st.ctaText}>{last ? 'Awesome!' : 'Continue'}</Text>
            </StitchedButton>
          )
        )}
        {path && (
          last && onShowPath ? (
            <>
              <StitchedButton
                testID="unlock-primary"
                onPress={() => { sfx('confirm'); finishAndNavigate(() => onShowPath(path.id)); }}
                variant="gold"
                size={isShortLandscape ? 'md' : 'lg'}
                fullWidth
              >
                <Text style={st.ctaText}>Show me on the map</Text>
              </StitchedButton>
              <TouchableOpacity testID="unlock-later" onPress={advance} style={st.secondary}>
                <Text style={st.secondaryText}>Back to Results</Text>
              </TouchableOpacity>
            </>
          ) : (
            <StitchedButton testID="unlock-primary" onPress={() => { sfx('confirm'); advance(); }} variant="gold" size={isShortLandscape ? 'md' : 'lg'} fullWidth>
              <Text style={st.ctaText}>Continue</Text>
            </StitchedButton>
          )
        )}
            </Rise>
            </Animated.View>
          )}
        </View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1 },
  scrollView: { flex: 1, minHeight: 0 },
  topActions: { position: 'absolute', right: 14, zIndex: 20 },
  claimAllBtn: {
    position: 'relative',
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimAllStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 8,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.5)',
  },
  claimAllText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 13, letterSpacing: 0.4 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'flex-start', padding: 18, paddingTop: 52, paddingBottom: 22, gap: 10, maxWidth: 460, width: '100%', alignSelf: 'center' },
  scrollCompactPortrait: { padding: 14, paddingTop: 46, paddingBottom: 20, gap: 8 },
  scrollCompactPortraitNoTopBtn: { paddingTop: 18 },
  scrollCompact: { paddingTop: 10, paddingBottom: 14, paddingHorizontal: 16, gap: 6, maxWidth: 640 },
  footer: { alignSelf: 'center', width: '100%', maxWidth: 460, minHeight: 74, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 18, borderTopWidth: 1, borderTopColor: 'rgba(249, 223, 123, 0.22)' },
  footerCompact: { maxWidth: 640, minHeight: 48, paddingTop: 6, paddingHorizontal: 16 },
  footerInner: { alignSelf: 'stretch', gap: 4, alignItems: 'center' },
  headsHost: { alignSelf: 'stretch', alignItems: 'center' },
  heads: { alignItems: 'center', gap: 6, maxWidth: '100%' },
  eyebrowRibbon: { alignSelf: 'center', marginHorizontal: 18, maxWidth: '90%' },
  revealRing: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 4 },
  revealRingCompactPortrait: { width: 118, height: 118, borderRadius: 59 },
  eyebrow: { flexShrink: 1, fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', letterSpacing: 1.2, fontSize: 11, textTransform: 'uppercase', textAlign: 'center' },
  heroStageWrap: { alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  heroPedestal: { marginTop: -42, zIndex: -1 },
  heroPedestalCompactPortrait: { marginTop: -32 },
  heroPedestalCompact: { marginTop: -23 },
  heroWrap: { width: 200, height: 158, alignItems: 'center', justifyContent: 'center', marginVertical: 2 },
  heroWrapCompactPortrait: { width: 146, height: 122, marginVertical: 0 },
  heroWrapCompact: { width: 96, height: 88, marginVertical: 0 },
  rays: { position: 'absolute', width: 240, height: 240, alignItems: 'center', justifyContent: 'center' },
  ray: { position: 'absolute', width: 5, height: 240, opacity: 0.18, borderRadius: 3 },
  hero: { width: 140, height: 140, borderRadius: 70, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  heroFeatureSticker: {
    width: 122,
    height: 122,
    borderRadius: 61,
    borderWidth: 3.5,
    borderColor: PAPER.stickerWhite,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStandee: {
    width: 152,
    height: 152,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  heroStandeeCompactPortrait: { width: 120, height: 120 },
  heroStandeeCompact: { width: 86, height: 86 },
  heroCompactPortrait: { width: 112, height: 112, borderRadius: 56 },
  heroCompact: { width: 80, height: 80, borderRadius: 40 },
  heroQ: { position: 'absolute', color: PAPER.gold, fontSize: 64, fontWeight: '900' },
  evoHeroWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  evoMedallion: {
    position: 'absolute',
    right: -12,
    bottom: -10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#4C1D95',
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tease: { fontFamily: BODY_FONT, color: '#E2D8C8', fontSize: 15.5, fontWeight: '700', textAlign: 'center' },
  name: { fontFamily: DISPLAY_FONT, color: PAPER.stickerWhite, fontWeight: '900', fontSize: 28, textAlign: 'center' },
  nameCompactPortrait: { fontSize: 23 },
  rarity: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 2, fontSize: 12, textAlign: 'center' },
  card: {
    position: 'relative',
    alignSelf: 'stretch',
    backgroundColor: PAPER.navySurface,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: PAPER.stickerWhite,
    padding: 14,
    gap: 11,
    overflow: 'hidden',
  },
  cardStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 10,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: 'rgba(249, 223, 123, 0.32)',
  },
  cardTitle: { fontFamily: DISPLAY_FONT, color: PAPER.goldLight, fontWeight: '900', letterSpacing: 1.6, fontSize: 11, textTransform: 'uppercase' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  rowIcon: { width: 40, height: 40, borderRadius: 9, backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.kraftDark, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: DISPLAY_FONT, color: PAPER.stickerWhite, fontWeight: '900', fontSize: 15.5, flexShrink: 1 },
  rowTag: { color: PAPER.goldLight, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  rowBody: { fontFamily: BODY_FONT, color: TEXT, fontSize: 14.5, lineHeight: 20, flexShrink: 1 },
  note: { fontFamily: BODY_FONT, color: MUTED, fontSize: 13, fontStyle: 'italic', flexShrink: 1 },
  bountyInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'stretch',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 250, 238, 0.14)',
    paddingTop: 8,
  },
  bountyInfoText: { flex: 1, flexShrink: 1, color: '#E2D8C8', fontWeight: '700', fontSize: 13 },
  evoMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  evoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(22, 170, 152, 0.22)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#5EEAD4',
    paddingHorizontal: 9,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  evoPillText: { flexShrink: 1, color: '#5EEAD4', fontSize: 12, fontWeight: '800' },
  evoPillGold: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(242, 199, 68, 0.18)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.gold,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  evoPillGoldText: { color: PAPER.goldLight, fontSize: 12, fontWeight: '800' },
  slotStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  slotBox: {
    width: 46,
    height: 46,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255, 250, 238, 0.34)',
    backgroundColor: 'rgba(255, 250, 238, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotBoxNew: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.stickerWhite,
    borderWidth: 2.5,
    gap: 1,
  },
  slotIdxText: { color: MUTED, fontSize: 14, fontWeight: '900' },
  slotNewTag: { color: INK, fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
  charmBox: { borderTopWidth: 1, borderTopColor: 'rgba(255, 250, 238, 0.14)', paddingTop: 10, gap: 6 },
  swapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swapBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255, 250, 238, 0.1)', borderWidth: 1.5, borderColor: DARK.goldEdge(0.55), borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  swapBtnText: { color: PAPER.stickerWhite, fontWeight: '800', fontSize: 13, flexShrink: 1 },
  ctaText: { flexShrink: 1, fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 15.5, letterSpacing: 1.1, textTransform: 'uppercase', textAlign: 'center' },
  secondary: { paddingVertical: 8 },
  secondaryText: { fontFamily: BODY_FONT, color: '#D8CEBF', fontWeight: '700', textDecorationLine: 'underline' },
  batchContainer: { alignSelf: 'stretch', gap: 12 },
  batchList: { alignSelf: 'stretch', gap: 12 },
  batchEquipBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PAPER.gold,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  batchEquipBtnText: { color: PAPER.ink, fontWeight: '900', fontSize: 12.5 },
});

export default UnlockReveal;
