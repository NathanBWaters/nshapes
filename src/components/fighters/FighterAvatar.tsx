import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { CreatureDamageOverlay } from '@/components/creatures/CreatureDamageOverlay';
import { CreatureStage, StaticCreatureStage } from '@/components/creatures/CreatureStage';
import { buildHitstopVibration, pulseSpring, twoStepSpring, useLightweightBreathStyle } from '@/components/creatures/motionHelpers';
import { RigVisualProvider } from '@/components/creatures/RigLayers';
import { CreatureMotionConfig, useCreatureMotion } from '@/components/creatures/useCreatureMotion';
import { Character } from '@/types';
import type { BiomeId } from '@/adventure/types';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import {
  ACCESSIBLE, BLINK, CHEER, CREATURE_ACTING, CREATURE_FX, EASE, HIT, HitTier, MASS_CLASS,
  MODAL_MOTION, MS, OVERLAP, SCALE, SPRING, SpringSpec, THROW, cheerIntensity, hitstopHoldMs,
  stayDelay, stayTiming,
} from '@/utils/motion';
import { FIGHTER_MOOD_MOTION, FIGHTER_REACTION_HOLD_MS, FighterAmbientMood, FighterReactionEvent, getFighterHealthState } from '@/utils/fighterAnimations';
import { RIG_REACTION_HOLD_MS } from '@/rig/emotions';
import { SkeletalRigRenderer, findCharacterAppearance } from '@/rig';
import { resolveLoadoutForRenderer } from '@/rig/wardrobeStore';
import { useCharacterLoadout } from '@/context/WardrobeContext';
import type {
  EmoteDef, EyeStyleSelection, Point2D, RigCadence, RigEmotionId, RigReactionEvent,
  RigReactionType, RigRestingFacing, WardrobeLoadout,
} from '@/rig/types';
import { FallbackFighterRig } from './creatures/FallbackFighterRig';
import { FighterEffectsOverlay, FighterOverlayReactionType } from './FighterEffectsOverlay';
import { getFighterMassClass, getFighterPersonality, getFighterPivots } from './fighterRegistry';

export type FighterAvatarReactionType = RigReactionType;

export interface FighterAvatarReactionEvent extends Omit<FighterReactionEvent, 'type'> {
  type: FighterAvatarReactionType; tier?: HitTier; hitTier?: HitTier; releaseMs?: number; emotion?: RigEmotionId;
}

const OVERLAY_MAP: Partial<Record<FighterAvatarReactionType, FighterOverlayReactionType>> = {
  mistake: 'pain', parry: 'ecstatic', perfect_parry: 'ecstatic', block: 'relief',
  confident: 'entrance', cool: 'entrance', silly: 'entrance',
};

export interface FighterAvatarProps {
  character?: Character | string | null; size?: number; health?: number; maxHealth?: number;
  biomeId?: BiomeId; cadence?: RigCadence; restingFacing?: RigRestingFacing;
  paperRim?: boolean; paperRimWidth?: number; lineBoil?: boolean;
  mood?: FighterAmbientMood; emotion?: RigEmotionId | null; reaction?: FighterAvatarReactionEvent | null;
  streak?: number; isParryWindow?: boolean; hasShield?: boolean; loadoutOverride?: WardrobeLoadout | null;
  eyeStyle?: EyeStyleSelection | null; gazeOffset?: Point2D; emote?: EmoteDef | null; emotePlayId?: number;
  cheerReleaseMs?: number; animate?: boolean; paused?: boolean; lightweight?: boolean; quiet?: boolean;
  interactive?: boolean; onPet?: (reactionType: 'pet' | 'dizzy_joy') => void; framed?: boolean;
  closeup?: 'full' | 'face'; paperCutout?: boolean; showStandeeBase?: boolean; silhouette?: boolean; testID?: string;
}

const REACTION_GAZE: Partial<Record<FighterAvatarReactionType, Point2D>> = {
  parry: { x: 0.72, y: -0.18 }, perfect_parry: { x: 0.72, y: -0.18 },
  throw: { x: 0.65, y: -0.14 }, block: { x: 0.55, y: 0.05 }, mistake: { x: -0.45, y: -0.25 },
};

export const FIGHTER_MOTION: CreatureMotionConfig<FighterAmbientMood, FighterAvatarReactionType> = {
  moodMotion: FIGHTER_MOOD_MOTION,
  reactionHoldMs: { ...RIG_REACTION_HOLD_MS, ...FIGHTER_REACTION_HOLD_MS, throw: THROW.expressionHoldMs },
  resolveReactionHoldMs: (type, ctx) => {
    const base = type === 'throw' ? THROW.expressionHoldMs : (RIG_REACTION_HOLD_MS[type] ?? 850);
    const mult = MASS_CLASS[ctx.massClass ?? 'standard'].timeMult;
    return mult === 1 ? base : Math.round(base * mult);
  },
  tapReaction: 'pet',
  tapStreakReaction: 'dizzy_joy',
  resolveGaze: ({ mood, healthState, activeReaction, idleGaze }) => {
    if (healthState === 'knocked_out' || mood === 'sleepy') return { x: 0, y: 0 };
    if (activeReaction && REACTION_GAZE[activeReaction]) return REACTION_GAZE[activeReaction]!;
    if (mood === 'curious') return { x: 0.65, y: -0.32 };
    if (mood === 'anticipation') return { x: CREATURE_ACTING.fighterCombatGazeX, y: -0.22 };
    if (mood === 'defeat') return { x: -0.25, y: 0.35 };
    return { x: Math.max(-1, Math.min(1, idleGaze.x * 0.6 + CREATURE_ACTING.fighterCombatGazeX)), y: idleGaze.y };
  },
  mountPoseFollowsGaze: true,
  initialPhases: (name) => {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 628;
    const seed = hash / 100;
    return { breath: seed, wag: (seed * 1.7) % (Math.PI * 2), sway: (seed * 0.9) % (Math.PI * 2), drift: seed * 0.5 };
  },
  mountBlends: (mood, hs) => ({ bounce: mood === 'victory' ? 1 : 0, tremor: mood === 'urgent' ? 1 : hs === 'critical' ? 0.55 : 0 }),
  targetBlends: (mood, hs) => ({
    bounce: mood === 'victory' && hs !== 'knocked_out' ? 1 : 0,
    tremor: hs === 'knocked_out' ? 0 : mood === 'urgent' ? 1 : hs === 'critical' ? 0.55 : 0,
  }),
  blink: { minGapMs: 2400, gapJitterMs: 2800, holdMs: BLINK.holdMs, doubleChance: 0.22, doubleGapMs: BLINK.doubleGapMs, doubleHoldMs: BLINK.holdMs },
  gaze: {
    minGapMs: 1900, gapJitterMs: 2600,
    candidates: [{ x: 0, y: 0 }, { x: -0.55, y: -0.12 }, { x: 0.58, y: -0.12 }, { x: 0, y: 0 }, { x: -0.35, y: 0.18 }, { x: 0.42, y: -0.28 }, { x: 0, y: 0 }],
  },
  idleFidget: (roll, ch) => {
    const fast = { duration: CREATURE_FX.fidgetFastMs, easing: EASE.ui }, step = { duration: CREATURE_FX.fidgetStepMs, easing: EASE.ui };
    if (roll < 0.32) {
      ch.leftEarExtra.value = pulseSpring(-11, fast, 0, SPRING.loose);
      ch.rightEarExtra.value = pulseSpring(9, fast, 0, SPRING.loose, CREATURE_FX.fidgetDelayMs);
    } else if (roll < 0.52) {
      ch.tailExtra.value = twoStepSpring(11, step, -9, step, 0, SPRING.loose);
    } else if (roll < 0.66) {
      ch.reactionScaleY.value = pulseSpring(1.035, { duration: CREATURE_FX.fidgetBreathMs, easing: EASE.drift }, 1, SPRING.settle);
    }
  },
  easing: { breathHz: 7.5, wagHz: 9.0, swayHz: 7.0, breathAmp: 6.5, wagAmp: 7.5, swayAmp: 6.5, bounce: 8.0, tremor: 8.0 },
  drift: { base: 0.19, perBreathHz: 0 },
  poseSprings: {
    leanX: [3.2, 0.78, 0.25], leanY: [3.4, 0.74, 0.3], bodyTilt: [3.0, 0.72, 0.2], headTilt: [2.65, 0.65, 0.15],
    headY: [3.0, 0.7, 0.2], leftEar: [2.35, 0.54, 0.12], rightEar: [2.35, 0.54, 0.12], postureStretchY: [3.5, 0.75, 0.3],
  },
  look: {
    hop: 0.1, danceTiltDeg: 5.2, tremorFreq: 2, tremorAmpPx: 1.35,
    shadowOpacity: 0.19, shadowLiftShrinkX: 0.42, shadowLiftShrinkY: 0.35, pawTap: 0.036, pawTapThreshold: 1.15, pawTapGain: 2.5,
  },

  playReaction: (type, ch, size, ctx) => {
    const jumpPx = Math.max(6, size * 0.22), recoilPx = Math.max(4, size * 0.14);
    const rot = (ctx.compact ?? size <= CREATURE_ACTING.compactSizePx) ? CREATURE_ACTING.compactRotateBoost : 1;

    switch (type) {
      case 'throw': {
        const wind = { duration: THROW.windMs, easing: EASE.enter }, lunge = { duration: THROW.lungeMs, easing: EASE.enter };
        const lungeTx = size * THROW.lungeTxRatio;
        cancelAnimation(ch.bodyTy);
        ch.bodyTy.value = 0;
        ch.bodyTx.value = withSequence(
          withTiming(size * THROW.windTxRatio, wind), withTiming(lungeTx, lunge),
          withTiming(lungeTx - recoilPx * HIT.attackerRecoilRatio, { duration: HIT.snapMs, easing: EASE.enter }),
          withTiming(lungeTx + recoilPx * THROW.recoilReboundRatio, { duration: HIT.snapMs, easing: EASE.ui }),
          withDelay(Math.max(0, THROW.holdMs - HIT.snapMs * 2), withSpring(0, SPRING.settle))
        );
        ch.bodyRotate.value = twoStepSpring(THROW.windRotateDeg * rot, wind, THROW.lungeRotateDeg * rot, lunge, 0, SPRING.lively, 0, THROW.holdMs);
        ch.reactionScaleY.value = twoStepSpring(THROW.windScaleY, wind, THROW.lungeScaleY, lunge, 1, SPRING.lively, 0, THROW.holdMs);
        ch.headRotate.value = pulseSpring(THROW.lungeHeadRotateDeg * rot, lunge, 0, SPRING.lively, THROW.windMs, THROW.holdMs);
        ch.pawBounce.value = pulseSpring(size * THROW.lungePawRatio, lunge, 0, SPRING.lively, THROW.windMs, THROW.holdMs);
        ch.leftEarExtra.value = twoStepSpring(THROW.windLeftEarDeg, wind, -THROW.windLeftEarDeg, lunge, 0, SPRING.loose, 0, THROW.holdMs);
        ch.rightEarExtra.value = twoStepSpring(THROW.windRightEarDeg, wind, -THROW.windRightEarDeg, lunge, 0, SPRING.loose, 0, THROW.holdMs);
        break;
      }
      case 'joy':
      case 'ecstatic': {
        const now = type === 'ecstatic', i = now ? 1 : ctx.intensity;
        const releaseMs = Math.max(CHEER.windMs, ctx.cheerReleaseMs ?? CHEER.releaseMs);
        const wind = { duration: now ? CHEER.ecstaticWindMs : CHEER.windMs, easing: EASE.enter };
        const hold = now ? 0 : Math.max(0, releaseMs - CHEER.windMs), rise = { duration: CHEER.riseMs, easing: EASE.enter };
        const lift = jumpPx * (CHEER.liftMin + (CHEER.liftMax - CHEER.liftMin) * i);
        const apexMs = CHEER.riseMs - CHEER.stretchMs + CHEER.apexExtraMs;
        const toLanding = Math.max(0, CHEER.riseMs + CHEER.fallMs - CHEER.stretchMs - apexMs);
        const followDelay = (now ? CHEER.ecstaticWindMs : releaseMs) + CHEER.followLagMs;

        if (!now) ch.bodyTx.value = twoStepSpring(-recoilPx * HIT.attackerRecoilRatio, { duration: HIT.snapMs, easing: EASE.enter }, recoilPx * THROW.recoilReboundRatio, { duration: HIT.snapMs, easing: EASE.ui }, 0, SPRING.settle);
        ch.reactionScaleY.value = withSequence(
          withTiming(0.88, wind), withDelay(hold, withTiming(1.1 + 0.05 * i, { duration: CHEER.stretchMs, easing: EASE.enter })),
          withTiming(1, { duration: apexMs, easing: EASE.drift }),
          withDelay(toLanding, withTiming(0.9, { duration: CHEER.landHoldMs, easing: EASE.enter })),
          withDelay(CHEER.landHoldMs, withSpring(1, SPRING.lively))
        );
        ch.bodyTy.value = withSequence(withTiming(size * 0.045, wind), withDelay(hold, withTiming(-lift, rise)), withTiming(0, { duration: CHEER.fallMs, easing: EASE.impact }));
        ch.bodyRotate.value = withSequence(withTiming(2, wind), withDelay(hold, withTiming(-(4 + 4 * i), rise)), withSpring(0, SPRING.lively));
        ch.headTy.value = pulseSpring(-size * 0.03, { duration: CHEER.followMs, easing: EASE.enter }, 0, SPRING.lively, followDelay);
        ch.leftEarExtra.value = withSequence(withTiming(6, wind), withDelay(hold, withTiming(-(15 + 6 * i), rise)), withSpring(0, SPRING.playful));
        ch.rightEarExtra.value = withDelay(OVERLAP.primaryMs, withSequence(withTiming(-4, wind), withDelay(hold, withTiming(12 + 5 * i, rise)), withSpring(0, SPRING.playful)));
        ch.pawBounce.value = withSequence(withTiming(size * 0.02, wind), withDelay(hold, withTiming(-size * 0.07, rise)), withSpring(0, SPRING.lively));
        ch.tailExtra.value = pulseSpring(16, { duration: CHEER.followMs, easing: EASE.enter }, 0, SPRING.playful, followDelay);
        break;
      }
      case 'dizzy_joy':
        ch.bodyRotate.value = 0;
        ch.reactionScaleY.value = withSequence(withTiming(0.79, { duration: CREATURE_FX.pokeStepMs, easing: EASE.enter }), withTiming(1.21, { duration: MS.quick, easing: EASE.enter }), withTiming(0.9, { duration: CHEER.riseMs, easing: EASE.impact }), withSpring(1, SPRING.playful));
        ch.bodyTy.value = twoStepSpring(size * 0.055, { duration: CREATURE_FX.pokeStepMs, easing: EASE.enter }, -jumpPx * 1.32, { duration: CREATURE_FX.reliefInhaleMs, easing: EASE.enter }, 0, SPRING.playful);
        ch.bodyRotate.value = twoStepSpring(-15, { duration: CREATURE_FX.pokeStepMs, easing: EASE.state }, 368, { duration: CREATURE_FX.spinMs, easing: EASE.enter }, 360, SPRING.lively);
        ch.leftEarExtra.value = pulseSpring(-24, { duration: MS.quick, easing: EASE.ui }, 0, SPRING.loose);
        ch.rightEarExtra.value = pulseSpring(18, { duration: MS.quick, easing: EASE.ui }, 0, SPRING.loose, OVERLAP.primaryMs);
        break;
      case 'pain': {
        const tier: HitTier = ctx.hitTier ?? 0, hold = hitstopHoldMs(tier, ctx.moveKind, ctx.chain);
        const snap = { duration: HIT.snapMs, easing: EASE.enter };
        const strike = (to: number, rest: number, sp: SpringSpec, delayMs = 0) => pulseSpring(to, snap, rest, sp, delayMs, hold);
        cancelAnimation(ch.bodyTy);
        ch.bodyTy.value = 0;
        ch.bodyTx.value = buildHitstopVibration(-recoilPx * HIT.fighterPainRecoilMult, recoilPx * HIT.defenderVibRatio * HIT.defenderVibTierScale[tier], hold, 0, SPRING.settle, -1);
        ch.reactionScaleY.value = strike(HIT.fighterPainSquash, 1, SPRING.lively);
        ch.bodyRotate.value = strike(HIT.fighterPainRotateDeg * rot, 0, SPRING.lively);
        ch.headRotate.value = strike(HIT.fighterPainHeadRotateDeg * rot, 0, SPRING.lively, HIT.snapMs);
        ch.leftEarExtra.value = strike(HIT.fighterPainEarDeg, 0, SPRING.loose);
        ch.rightEarExtra.value = strike(-Math.round(HIT.fighterPainEarDeg * 0.82), 0, SPRING.loose, OVERLAP.primaryMs);
        break;
      }
      case 'relief':
        ch.reactionScaleY.value = withSequence(withTiming(0.87, { duration: CREATURE_FX.reliefDipMs, easing: EASE.enter }), withTiming(1.09, { duration: CREATURE_FX.reliefInhaleMs, easing: EASE.drift }), withTiming(0.94, { duration: CREATURE_FX.reliefInhaleMs, easing: EASE.drift }), withDelay(CREATURE_FX.reliefHoldMs, withSpring(1, SPRING.settle)));
        ch.bodyTy.value = twoStepSpring(size * 0.025, { duration: CREATURE_FX.reliefDipMs, easing: EASE.enter }, -size * 0.04, { duration: CREATURE_FX.fidgetBreathMs, easing: EASE.drift }, 0, SPRING.settle, 0, CREATURE_FX.reliefHoldMs);
        ch.headRotate.value = twoStepSpring(-4, { duration: CREATURE_FX.reliefDipMs, easing: EASE.ui }, 11.5, { duration: CREATURE_FX.reliefInhaleMs, easing: EASE.ui }, 0, SPRING.settle, OVERLAP.primaryMs, CREATURE_FX.reliefHoldMs);
        ch.leftEarExtra.value = pulseSpring(12, { duration: CREATURE_FX.reliefInhaleMs, easing: EASE.ui }, 0, SPRING.loose, OVERLAP.primaryMs, CREATURE_FX.reliefHoldMs);
        ch.rightEarExtra.value = pulseSpring(-9, { duration: CREATURE_FX.reliefInhaleMs, easing: EASE.ui }, 0, SPRING.loose, OVERLAP.secondaryMs, CREATURE_FX.reliefHoldMs);
        break;
      case 'heal': {
        const dip = { duration: CREATURE_FX.reliefDipMs, easing: EASE.enter }, rise = { duration: CREATURE_FX.healRiseMs, easing: EASE.enterSoft };
        ch.bodyTy.value = twoStepSpring(size * 0.02, dip, -jumpPx * 0.78, rise, 0, SPRING.settle, 0, MS.quick);
        ch.reactionScaleY.value = twoStepSpring(0.95, dip, 1.09, rise, 1, SPRING.settle, 0, MS.quick);
        ch.headRotate.value = pulseSpring(6 * rot, rise, 0, SPRING.lively, OVERLAP.primaryMs, MS.quick);
        ch.tailExtra.value = twoStepSpring(14, { duration: MS.quick, easing: EASE.ui }, -14, { duration: CREATURE_FX.powerupRiseMs, easing: EASE.ui }, 0, SPRING.loose, OVERLAP.primaryMs);
        break;
      }
      case 'powerup': {
        const wind = { duration: CREATURE_FX.powerupWindMs, easing: EASE.state }, rise = { duration: CREATURE_FX.powerupRiseMs, easing: EASE.enter };
        const hold = Math.max(MS.feedback, ctx.cheerReleaseMs ?? CHEER.releaseMs);
        ch.reactionScaleY.value = withSequence(withTiming(0.84, wind), withTiming(1.2, rise), withDelay(hold, withSequence(withTiming(0.92, { duration: CHEER.fallMs, easing: EASE.impact }), withSpring(1, SPRING.lively))));
        ch.bodyTy.value = withSequence(withTiming(size * 0.04, wind), withTiming(-jumpPx * 0.92, rise), withDelay(hold, withSequence(withTiming(size * 0.02, { duration: CHEER.fallMs, easing: EASE.impact }), withSpring(0, SPRING.lively))));
        ch.leftEarExtra.value = twoStepSpring(9, wind, -18, { duration: MS.quick, easing: EASE.enter }, 0, SPRING.loose, 0, hold);
        ch.rightEarExtra.value = twoStepSpring(-7, wind, 14, { duration: MS.quick, easing: EASE.enter }, 0, SPRING.loose, OVERLAP.primaryMs, hold);
        break;
      }
      case 'hint':
        ch.reactionScaleY.value = twoStepSpring(0.95, { duration: CREATURE_FX.tauntDipMs, easing: EASE.state }, 1.06, { duration: CREATURE_FX.tauntRiseMs, easing: EASE.pop }, 1, SPRING.lively, 0, CREATURE_FX.hintHoldMs);
        ch.headRotate.value = twoStepSpring(-4, { duration: CREATURE_FX.tauntDipMs, easing: EASE.ui }, 14.5, { duration: CHEER.riseMs, easing: EASE.pop }, 0, SPRING.settle, 0, CREATURE_FX.hintHoldMs);
        ch.leftEarExtra.value = pulseSpring(-20, { duration: CREATURE_FX.tauntRiseMs, easing: EASE.pop }, 0, SPRING.loose, 0, CREATURE_FX.hintHoldMs);
        ch.rightEarExtra.value = pulseSpring(14, { duration: CREATURE_FX.tauntRiseMs, easing: EASE.pop }, 0, SPRING.loose, OVERLAP.primaryMs, CREATURE_FX.hintHoldMs);
        break;
      case 'pet':
        ch.reactionScaleY.value = twoStepSpring(0.84, { duration: CREATURE_FX.tauntStepMs, easing: EASE.enter }, 1.09, { duration: CREATURE_FX.tauntRiseMs, easing: EASE.enter }, 1, SPRING.playful);
        ch.headRotate.value = twoStepSpring(-9.5, { duration: CREATURE_FX.petRollMs, easing: EASE.drift }, 9.5, { duration: CREATURE_FX.tauntRiseMs, easing: EASE.drift }, 0, SPRING.lively);
        ch.tailExtra.value = twoStepSpring(18, { duration: CREATURE_FX.petRollMs, easing: EASE.ui }, -18, { duration: CREATURE_FX.petRollMs, easing: EASE.ui }, 0, SPRING.loose);
        break;
      case 'parry':
      case 'perfect_parry': {
        const isPerf = type === 'perfect_parry', wind = { duration: HIT.snapMs, easing: EASE.enter }, surge = { duration: CREATURE_FX.fidgetStepMs, easing: EASE.enter };
        ch.bodyTx.value = twoStepSpring(-size * 0.04, wind, size * (isPerf ? 0.18 : 0.14), surge, 0, SPRING.snappy, 0, OVERLAP.primaryMs);
        ch.bodyTy.value = twoStepSpring(size * 0.03, wind, -jumpPx * (isPerf ? 0.72 : 0.45), surge, 0, SPRING.snappy);
        ch.reactionScaleY.value = twoStepSpring(0.88, wind, isPerf ? 1.18 : 1.12, surge, 1, SPRING.snappy);
        ch.bodyRotate.value = twoStepSpring(-5 * rot, wind, 11 * rot, surge, 0, SPRING.snappy);
        ch.leftEarExtra.value = pulseSpring(-18, surge, 0, SPRING.snappy);
        ch.rightEarExtra.value = pulseSpring(13, surge, 0, SPRING.snappy, OVERLAP.primaryMs);
        break;
      }
      case 'block': {
        const snap = { duration: HIT.snapMs * 2, easing: EASE.enter }, hold = HIT.holdMs * 2;
        ch.bodyTy.value = 0;
        ch.bodyTx.value = pulseSpring(-recoilPx * 0.45, snap, 0, SPRING.settle, 0, hold);
        ch.reactionScaleY.value = pulseSpring(0.88, snap, 1, SPRING.lively, 0, hold);
        ch.bodyRotate.value = pulseSpring(-5 * rot, snap, 0, SPRING.settle, 0, hold);
        break;
      }
      case 'mistake': {
        const step = { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui };
        ch.reactionScaleY.value = twoStepSpring(0.9, step, 1.04, step, 1, SPRING.lively);
        ch.headRotate.value = twoStepSpring(-10, step, 8, step, 0, SPRING.lively);
        ch.leftEarExtra.value = pulseSpring(16, step, 0, SPRING.loose);
        ch.rightEarExtra.value = pulseSpring(-11, step, 0, SPRING.loose, OVERLAP.primaryMs);
        break;
      }
      case 'confident':
      case 'cool':
      case 'silly':
      case 'entrance':
        ch.reactionScaleY.value = twoStepSpring(0.89, { duration: CREATURE_FX.tauntDipMs, easing: EASE.enter }, 1.13, { duration: MS.feedback, easing: EASE.enter }, 1, SPRING.lively);
        ch.bodyTy.value = twoStepSpring(size * 0.025, { duration: CREATURE_FX.tauntDipMs, easing: EASE.enter }, -jumpPx * 0.68, { duration: CREATURE_FX.tauntRiseMs, easing: EASE.enter }, 0, SPRING.lively);
        ch.leftEarExtra.value = pulseSpring(-17, { duration: CREATURE_FX.tauntRiseMs, easing: EASE.ui }, 0, SPRING.loose);
        ch.rightEarExtra.value = pulseSpring(12, { duration: CREATURE_FX.tauntRiseMs, easing: EASE.ui }, 0, SPRING.loose, OVERLAP.primaryMs);
        break;
    }
  },
};

function useResolvedFighter(props: FighterAvatarProps) {
  const {
    character, size = 56, health, maxHealth = 3, biomeId, cadence = 'smooth', restingFacing = 'front',
    paperRim, paperRimWidth, lineBoil,
    mood = 'idle', streak = 0, loadoutOverride = null,
    framed = false, closeup = 'full', paperCutout = true, showStandeeBase, silhouette = false,
  } = props;
  const characterName = typeof character === 'string' ? character : character?.name ?? 'Orange Tabby';
  const characterIcon = typeof character === 'object' && character ? character.icon : undefined;
  const rigCharacter = useMemo(() => findCharacterAppearance(characterName), [characterName]);
  const usesSkeletalRig = rigCharacter !== null;
  const savedLoadout = useCharacterLoadout(rigCharacter?.id ?? null);
  const activeLoadout = loadoutOverride ?? savedLoadout;
  const resolvedWardrobe = useMemo(() => (usesSkeletalRig ? resolveLoadoutForRenderer(activeLoadout) : null), [usesSkeletalRig, activeLoadout]);
  const healthState = useMemo(() => getFighterHealthState(health, maxHealth), [health, maxHealth]);
  const isCriticalFrame = healthState === 'critical' || healthState === 'knocked_out';
  const isStreakFrame = streak >= 3 || mood === 'streak' || mood === 'victory';
  const frameRadius = Math.max(10, Math.round(size * 0.24));
  const resolvedPaperCutout = paperCutout && !silhouette && closeup !== 'face';
  const resolvedPaperRim = (paperRim ?? resolvedPaperCutout) && !silhouette && closeup !== 'face';
  const resolvedStandeeBase = resolvedPaperCutout && (showStandeeBase ?? (!framed && size >= 40));
  const frame = framed ? { borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.paperBeige } : undefined;
  return {
    characterName, characterIcon, rigCharacter, usesSkeletalRig, resolvedWardrobe, healthState,
    isCriticalFrame, isStreakFrame, frameRadius, resolvedPaperCutout, resolvedPaperRim, resolvedStandeeBase,
    frame, size, biomeId, cadence, restingFacing, paperRimWidth, lineBoil, mood, streak, closeup, framed, silhouette,
  };
}

function renderFighterRig(
  meta: ReturnType<typeof useResolvedFighter>,
  o: {
    eyeStyle?: EyeStyleSelection | null; gazeOffset?: Point2D; emotion?: RigEmotionId | null;
    reaction?: RigReactionEvent | null; emote?: EmoteDef | null; emotePlayId?: number;
    animate: boolean; paused?: boolean; lightweight: boolean; quiet: boolean;
    damageAnimate: boolean; headStyle?: ReturnType<typeof useCreatureMotion>['headStyle'];
  }
) {
  return (
    <RigVisualProvider silhouette={meta.silhouette} facing="right" biomeId={meta.biomeId}>
      {meta.usesSkeletalRig && meta.rigCharacter ? (
        <SkeletalRigRenderer
          character={meta.rigCharacter} equipped={meta.resolvedWardrobe?.equipped} colorOverrides={meta.resolvedWardrobe?.colorOverrides}
          eyeStyle={o.eyeStyle ?? meta.resolvedWardrobe?.eyeStyle} coat={meta.resolvedWardrobe?.coat} iris={meta.resolvedWardrobe?.iris} gazeOffset={o.gazeOffset} size={meta.size}
          biomeId={meta.biomeId} cadence={meta.cadence} restingFacing={meta.restingFacing}
          paperRim={meta.resolvedPaperRim} paperRimWidth={meta.paperRimWidth} lineBoil={meta.lineBoil}
          emotion={o.emotion} mood={meta.mood} healthState={meta.healthState} reaction={o.reaction} streak={meta.streak}
          emote={o.emote} emotePlayId={o.emotePlayId} animate={o.animate} paused={o.paused} lightweight={o.lightweight}
          quiet={o.quiet} closeup={meta.closeup} silhouette={meta.silhouette}
          showShadow={!o.lightweight && !meta.silhouette && meta.closeup === 'full'}
          shadowTestID="fighter-ground-shadow" testID="fighter-skeletal-rig"
        />
      ) : (
        <FallbackFighterRig size={meta.size} headStyle={o.headStyle} icon={meta.characterIcon} />
      )}
      {!meta.silhouette && !meta.usesSkeletalRig && meta.healthState !== 'pristine' && (
        <CreatureDamageOverlay healthState={meta.healthState} headStyle={o.headStyle} animate={o.damageAnimate} />
      )}
    </RigVisualProvider>
  );
}

const StaticFighterAvatar: React.FC<FighterAvatarProps> = memo(function StaticFighterAvatar(props) {
  const meta = useResolvedFighter(props);
  const explicitEmotion = props.emotion ?? (props.isParryWindow ? (props.hasShield ? 'shield_block' : 'focused') : undefined);
  const highlightKind = meta.isCriticalFrame ? 'critical' : meta.isStreakFrame ? 'streak' : null;
  return (
    <StaticCreatureStage
      size={meta.size} frame={meta.frame} biomeId={meta.biomeId} testID={props.testID ?? 'fighter-avatar'}
      accessibilityLabel={`${meta.characterName} fighter (${meta.healthState})`}
      paperCutout={meta.resolvedPaperCutout} showStandeeBase={meta.resolvedStandeeBase}
      disableWebCutoutFilter={meta.usesSkeletalRig} cutoutBorderPx={meta.usesSkeletalRig ? 0 : undefined}
      silhouetteMode={meta.silhouette} animatedCutout={props.animate ?? true}
      rig={renderFighterRig(meta, {
        eyeStyle: props.eyeStyle, gazeOffset: props.gazeOffset, emotion: explicitEmotion,
        animate: props.animate ?? true, lightweight: true, quiet: props.quiet ?? false, damageAnimate: false,
      })}
    >
      {meta.framed && highlightKind && (
        <View pointerEvents="none" testID="fighter-frame-highlight" style={[styles.frameHighlight, { borderRadius: meta.frameRadius, borderColor: highlightKind === 'critical' ? COLORS.impactRed : COLORS.actionYellow }]} />
      )}
      {meta.framed && meta.streak >= 3 && (
        <View style={styles.streakBadge} pointerEvents="none" testID="fighter-streak-badge"><Text style={styles.streakBadgeText}>{meta.streak}x</Text></View>
      )}
    </StaticCreatureStage>
  );
});

const SKELETAL_TAP_STREAK_WINDOW_MS = 2400;
const SKELETAL_TAP_STREAK_THRESHOLD = 5;
const CENTRE_GAZE: Point2D = { x: 0, y: 0 };

/**
 * Lightweight reaction/tap/gaze bookkeeping for Mashimaro `SkeletalRigRenderer` fighters.
 * Avoids mounting legacy `useCreatureMotion` (23 bone SharedValues + 8 worklets + frame callback).
 */
function useSkeletalFighterState(opts: {
  characterName: string;
  mood: FighterAmbientMood;
  healthState: ReturnType<typeof getFighterHealthState>;
  reaction: FighterAvatarReactionEvent | null;
  interactive: boolean;
  onPet?: (reactionType: 'pet' | 'dizzy_joy') => void;
}) {
  const { characterName, mood, healthState, reaction, interactive, onPet } = opts;
  const [activeReaction, setActiveReaction] = useState<FighterAvatarReactionType | null>(reaction?.type ?? null);
  const [reactionKey, setReactionKey] = useState(reaction ? 1 : 0);
  const playCountRef = useRef(reaction ? 1 : 0);
  const lastExternalIdRef = useRef<number | null>(reaction?.id ?? null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);
  const massClass = useMemo(() => getFighterMassClass(characterName), [characterName]);

  const triggerReaction = useCallback(
    (type: FighterAvatarReactionType) => {
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
      playCountRef.current += 1;
      setActiveReaction(type);
      setReactionKey(playCountRef.current);
      const holdMs = FIGHTER_MOTION.resolveReactionHoldMs?.(type, { chain: 0, intensity: 0, massClass, name: characterName })
        ?? FIGHTER_MOTION.reactionHoldMs[type]
        ?? 850;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setActiveReaction(null);
      }, holdMs);
    },
    [characterName, massClass],
  );

  useEffect(() => {
    if (reaction && reaction.id !== lastExternalIdRef.current) {
      lastExternalIdRef.current = reaction.id;
      triggerReaction(reaction.type);
    }
  }, [reaction, triggerReaction]);

  useEffect(() => () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  }, []);

  const handlePress = useCallback(() => {
    if (!interactive) return;
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter(t => now - t < SKELETAL_TAP_STREAK_WINDOW_MS);
    recent.push(now);
    tapTimestampsRef.current = recent;
    let type: 'pet' | 'dizzy_joy' = 'pet';
    if (recent.length >= SKELETAL_TAP_STREAK_THRESHOLD) {
      tapTimestampsRef.current = [];
      type = 'dizzy_joy';
    }
    triggerReaction(type);
    onPet?.(type);
  }, [interactive, triggerReaction, onPet]);

  const gaze = useMemo<Point2D>(
    () => FIGHTER_MOTION.resolveGaze({ mood, healthState, activeReaction, idleGaze: CENTRE_GAZE }),
    [mood, healthState, activeReaction],
  );

  return { activeReaction, reactionKey, gaze, handlePress };
}

/** Shared framed streak badge & border highlight hook for both Skeletal and Legacy fighter avatars. */
function useFramedFighterChrome(meta: ReturnType<typeof useResolvedFighter>, reducedMotion: boolean, quiet: boolean) {
  const hasHighlight = meta.framed && (meta.isCriticalFrame || meta.isStreakFrame);
  const [highlightKind, setHighlightKind] = useState<'critical' | 'streak' | null>(() => (meta.isCriticalFrame ? 'critical' : meta.isStreakFrame ? 'streak' : null));
  const frameOpacity = useSharedValue(hasHighlight ? 1 : 0), frameScale = useSharedValue(1);
  const frameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (frameTimerRef.current) { clearTimeout(frameTimerRef.current); frameTimerRef.current = null; }
    const still = reducedMotion || quiet;
    if (hasHighlight) {
      setHighlightKind(meta.isCriticalFrame ? 'critical' : 'streak');
      frameOpacity.value = stayTiming(1, { duration: still ? ACCESSIBLE.fadeMs : MS.quick, easing: still ? EASE.ui : EASE.state });
      frameScale.value = still ? 1 : pulseSpring(1.03, { duration: MS.feedback, easing: EASE.popSoft }, 1, SPRING.snappy);
    } else {
      const exitDur = still ? ACCESSIBLE.fadeMs : MODAL_MOTION.exitMs, delay = still ? 0 : OVERLAP.primaryMs;
      const fadeOut = stayTiming(0, { duration: exitDur, easing: EASE.exitSoft });
      frameOpacity.value = delay > 0 ? stayDelay(delay, fadeOut) : fadeOut;
      frameScale.value = 1;
      frameTimerRef.current = setTimeout(() => { frameTimerRef.current = null; setHighlightKind(null); }, delay + exitDur + HIT.snapMs);
    }
    return () => { if (frameTimerRef.current) { clearTimeout(frameTimerRef.current); frameTimerRef.current = null; } };
  }, [hasHighlight, meta.isCriticalFrame, reducedMotion, quiet, frameOpacity, frameScale]);

  const showBadge = meta.framed && meta.streak >= 3;
  const [badgeMounted, setBadgeMounted] = useState(showBadge);
  const [displayedStreak, setDisplayedStreak] = useState(meta.streak);
  const prevShownRef = useRef(showBadge), prevStreakRef = useRef(meta.streak);
  const badgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const badgeOpacity = useSharedValue(showBadge ? 1 : 0), badgeScale = useSharedValue(showBadge ? 1 : 0.65), badgeTy = useSharedValue(showBadge ? 0 : 4);

  if (showBadge && !badgeMounted) setBadgeMounted(true);
  if (showBadge && displayedStreak !== meta.streak) setDisplayedStreak(meta.streak);

  useEffect(() => {
    if (badgeTimerRef.current) { clearTimeout(badgeTimerRef.current); badgeTimerRef.current = null; }
    const wasShown = prevShownRef.current, prevVal = prevStreakRef.current;
    prevShownRef.current = showBadge;
    prevStreakRef.current = meta.streak;
    const still = reducedMotion || quiet;

    if (showBadge) {
      if (!wasShown) {
        if (still) {
          badgeScale.value = 1; badgeTy.value = 0; badgeOpacity.value = 0;
          badgeOpacity.value = stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui });
        } else {
          badgeOpacity.value = 0; badgeScale.value = 0.62; badgeTy.value = 5;
          badgeOpacity.value = stayDelay(OVERLAP.primaryMs, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
          badgeScale.value = withDelay(OVERLAP.primaryMs, withTiming(1, { duration: MODAL_MOTION.enterMs, easing: EASE.popSoft }));
          badgeTy.value = withDelay(OVERLAP.primaryMs, withTiming(0, { duration: MODAL_MOTION.enterMs, easing: EASE.enter }));
        }
      } else if (meta.streak > prevVal && !still) {
        badgeScale.value = pulseSpring(SCALE.pop, { duration: MS.feedback, easing: EASE.popSoft }, 1, SPRING.snappy);
      }
    } else if (wasShown) {
      const exitDur = still ? ACCESSIBLE.fadeMs : MODAL_MOTION.exitMs;
      badgeOpacity.value = stayTiming(0, { duration: exitDur, easing: EASE.exitSoft });
      if (!still) {
        badgeScale.value = withTiming(0.72, { duration: exitDur, easing: EASE.exitSoft });
        badgeTy.value = withTiming(3, { duration: exitDur, easing: EASE.exitSoft });
      }
      badgeTimerRef.current = setTimeout(() => { badgeTimerRef.current = null; setBadgeMounted(false); }, exitDur + HIT.snapMs);
    }
    return () => { if (badgeTimerRef.current) { clearTimeout(badgeTimerRef.current); badgeTimerRef.current = null; } };
  }, [showBadge, meta.streak, reducedMotion, quiet, badgeOpacity, badgeScale, badgeTy]);

  useEffect(() => () => {
    for (const sv of [frameOpacity, frameScale, badgeOpacity, badgeScale, badgeTy]) cancelAnimation(sv);
  }, [frameOpacity, frameScale, badgeOpacity, badgeScale, badgeTy]);

  const frameHighlightStyle = useAnimatedStyle(() => ({ opacity: frameOpacity.value, transform: [{ scale: frameScale.value }] }));
  const streakBadgeAnimStyle = useAnimatedStyle(() => ({ opacity: badgeOpacity.value, transform: [{ translateY: badgeTy.value }, { scale: badgeScale.value }] }));

  return { highlightKind, badgeMounted, displayedStreak, frameHighlightStyle, streakBadgeAnimStyle };
}

const SKELETAL_EMPTY_ROOT_STYLE = {} as const;

/**
 * Decoupled skeletal fighter host — never mounts legacy `useCreatureMotion`, saving 23 SharedValues,
 * 8 Reanimated worklets, and 1 frame callback per living hero.
 */
const SkeletalFighterAvatar: React.FC<FighterAvatarProps> = memo(function SkeletalFighterAvatar(props) {
  const {
    emotion = null, reaction = null, isParryWindow = false, hasShield = false, eyeStyle = null,
    gazeOffset, emote = null, emotePlayId, cheerReleaseMs, animate = true, paused = false,
    lightweight = false, quiet = false, interactive = false, onPet, testID,
  } = props;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const meta = useResolvedFighter(props);
  const shouldAnimate = animate && !paused && !lightweight && !reducedMotion && appActive;
  const personality = useMemo(() => getFighterPersonality(meta.characterName), [meta.characterName]);
  const effectiveCheerReleaseMs = reaction?.releaseMs ?? cheerReleaseMs;

  const skel = useSkeletalFighterState({
    characterName: meta.characterName, mood: meta.mood, healthState: meta.healthState,
    reaction, interactive, onPet,
  });

  const rigReaction = useMemo<RigReactionEvent | null>(() => (
    skel.activeReaction
      ? { type: skel.activeReaction, id: skel.reactionKey, tier: reaction?.tier, hitTier: reaction?.hitTier, releaseMs: effectiveCheerReleaseMs }
      : null
  ), [skel.activeReaction, skel.reactionKey, reaction?.tier, reaction?.hitTier, effectiveCheerReleaseMs]);

  const explicitRigEmotion: RigEmotionId | null | undefined =
    emotion ?? (
      skel.activeReaction && reaction && skel.activeReaction === reaction.type && reaction.emotion
        ? reaction.emotion
        : isParryWindow && !skel.activeReaction && !emote ? (hasShield ? 'shield_block' : 'focused') : undefined
    );

  const chrome = useFramedFighterChrome(meta, reducedMotion, quiet);

  return (
    <CreatureStage
      size={meta.size} frame={meta.frame} biomeId={meta.biomeId} testID={testID ?? 'fighter-avatar'}
      accessibilityLabel={`${meta.characterName} fighter (${meta.healthState})`}
      interactive={interactive} onPress={skel.handlePress} paperCutout={meta.resolvedPaperCutout}
      showStandeeBase={meta.resolvedStandeeBase} silhouetteMode={meta.silhouette} animatedCutout={animate}
      disableWebCutoutFilter={meta.usesSkeletalRig} cutoutBorderPx={meta.usesSkeletalRig ? 0 : undefined}
      rigRootStyle={SKELETAL_EMPTY_ROOT_STYLE}
      rig={renderFighterRig(meta, {
        eyeStyle, gazeOffset: gazeOffset ?? skel.gaze, emotion: explicitRigEmotion, reaction: rigReaction,
        emote, emotePlayId, animate, paused, lightweight, quiet, damageAnimate: shouldAnimate,
      })}
    >
      {meta.framed && chrome.highlightKind && (
        <Animated.View pointerEvents="none" testID="fighter-frame-highlight" style={[styles.frameHighlight, { borderRadius: meta.frameRadius, borderColor: chrome.highlightKind === 'critical' ? COLORS.impactRed : COLORS.actionYellow }, chrome.frameHighlightStyle]} />
      )}
      {!meta.silhouette && !lightweight && (
        <FighterEffectsOverlay
          activeReaction={skel.activeReaction ? (OVERLAY_MAP[skel.activeReaction] ?? (skel.activeReaction as FighterOverlayReactionType)) : null}
          reactionId={skel.reactionKey} mood={meta.mood} personality={personality} size={meta.size}
          animate={shouldAnimate} stillBurst={quiet} intensity={cheerIntensity(meta.streak)} cheerReleaseMs={effectiveCheerReleaseMs}
        />
      )}
      {chrome.badgeMounted && (
        <Animated.View style={[styles.streakBadge, chrome.streakBadgeAnimStyle]} pointerEvents="none" testID="fighter-streak-badge">
          <Text style={styles.streakBadgeText}>{chrome.displayedStreak}x</Text>
        </Animated.View>
      )}
    </CreatureStage>
  );
});

const AnimatedFighterAvatar: React.FC<FighterAvatarProps> = memo(function AnimatedFighterAvatar(props) {
  const {
    emotion = null, reaction = null, isParryWindow = false, hasShield = false, eyeStyle = null,
    gazeOffset, emote = null, emotePlayId, cheerReleaseMs, animate = true, paused = false,
    lightweight = false, quiet = false, interactive = false, onPet, testID,
  } = props;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const meta = useResolvedFighter(props);
  const shouldAnimate = animate && !paused && !lightweight && !reducedMotion && appActive;
  const personality = useMemo(() => getFighterPersonality(meta.characterName), [meta.characterName]);
  const effectiveCheerReleaseMs = reaction?.releaseMs ?? cheerReleaseMs;

  const motion = useCreatureMotion(FIGHTER_MOTION, {
    name: meta.characterName, size: meta.size, mood: meta.mood, healthState: meta.healthState,
    personality, pivots: getFighterPivots(meta.characterName), massClass: getFighterMassClass(meta.characterName),
    reaction, cheerReleaseMs: effectiveCheerReleaseMs, animate: shouldAnimate,
    stillReactions: quiet, reactionIntensity: cheerIntensity(meta.streak),
    lively: !lightweight, interactive,
    onTap: onPet as ((r: FighterAvatarReactionType) => void) | undefined,
  });

  const explicitRigEmotion: RigEmotionId | null | undefined =
    emotion ?? (
      motion.activeReaction && reaction && motion.activeReaction === reaction.type && reaction.emotion
        ? reaction.emotion
        : isParryWindow && !motion.activeReaction && !emote ? (hasShield ? 'shield_block' : 'focused') : undefined
    );

  const lightweightRigStyle = useLightweightBreathStyle(
    animate && !paused && lightweight && !reducedMotion && appActive && !quiet,
    FIGHTER_MOTION.initialPhases(meta.characterName).breath / (Math.PI * 2),
    personality.breathCycleMs, personality.breathIntensity, meta.size, 320
  );

  const chrome = useFramedFighterChrome(meta, reducedMotion, quiet);

  return (
    <CreatureStage
      size={meta.size} frame={meta.frame} biomeId={meta.biomeId} testID={testID ?? 'fighter-avatar'}
      accessibilityLabel={`${meta.characterName} fighter (${meta.healthState})`}
      interactive={interactive} onPress={motion.handlePress} paperCutout={meta.resolvedPaperCutout}
      showStandeeBase={meta.resolvedStandeeBase} silhouetteMode={meta.silhouette} animatedCutout={animate}
      disableWebCutoutFilter={meta.usesSkeletalRig} cutoutBorderPx={meta.usesSkeletalRig ? 0 : undefined}
      shadow={lightweight || meta.silhouette || meta.closeup === 'face' ? undefined : {
        testID: 'fighter-ground-shadow', minWidth: 14, minHeight: 4, style: motion.groundShadowStyle, penumbraStyle: motion.groundPenumbraStyle,
      }}
      rigRootStyle={lightweight ? lightweightRigStyle : motion.rigRootStyle}
      rig={renderFighterRig(meta, {
        eyeStyle, gazeOffset: gazeOffset ?? motion.gaze, emotion: explicitRigEmotion, reaction: null,
        emote, emotePlayId, animate, paused, lightweight, quiet, damageAnimate: shouldAnimate, headStyle: motion.headStyle,
      })}
    >
      {meta.framed && chrome.highlightKind && (
        <Animated.View pointerEvents="none" testID="fighter-frame-highlight" style={[styles.frameHighlight, { borderRadius: meta.frameRadius, borderColor: chrome.highlightKind === 'critical' ? COLORS.impactRed : COLORS.actionYellow }, chrome.frameHighlightStyle]} />
      )}
      {!meta.silhouette && !lightweight && (
        <FighterEffectsOverlay
          activeReaction={motion.activeReaction ? (OVERLAY_MAP[motion.activeReaction] ?? (motion.activeReaction as FighterOverlayReactionType)) : null}
          reactionId={motion.reactionKey} mood={meta.mood} personality={personality} size={meta.size}
          animate={shouldAnimate} stillBurst={quiet} intensity={cheerIntensity(meta.streak)} cheerReleaseMs={effectiveCheerReleaseMs}
        />
      )}
      {chrome.badgeMounted && (
        <Animated.View style={[styles.streakBadge, chrome.streakBadgeAnimStyle]} pointerEvents="none" testID="fighter-streak-badge">
          <Text style={styles.streakBadgeText}>{chrome.displayedStreak}x</Text>
        </Animated.View>
      )}
    </CreatureStage>
  );
});

export const FighterAvatar: React.FC<FighterAvatarProps> = memo(function FighterAvatar(props) {
  const name = typeof props.character === 'string' ? props.character : props.character?.name ?? 'Orange Tabby';
  const hasSkeletalRig = findCharacterAppearance(name) !== null;
  if (!props.interactive && props.reaction == null && props.emote == null) {
    if (props.animate === false) return <StaticFighterAvatar {...props} />;
    if (props.lightweight && hasSkeletalRig) return <StaticFighterAvatar {...props} />;
  }
  return hasSkeletalRig ? <SkeletalFighterAvatar {...props} /> : <AnimatedFighterAvatar {...props} />;
});

const styles = StyleSheet.create({
  frameHighlight: { position: 'absolute', top: -2, left: -2, right: -2, bottom: -2, borderWidth: 2.5, backgroundColor: 'transparent' },
  streakBadge: {
    position: 'absolute', bottom: -4, right: -4, backgroundColor: COLORS.actionYellow,
    borderRadius: 999, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, paddingHorizontal: 4, paddingVertical: 0.5,
  },
  streakBadgeText: { fontSize: 9, fontWeight: '900', color: COLORS.slateCharcoal },
});
