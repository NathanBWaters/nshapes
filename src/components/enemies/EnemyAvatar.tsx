import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type SharedValue, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { IconName } from '@/components/Icon';
import { CreatureDamageOverlay } from '@/components/creatures/CreatureDamageOverlay';
import { CreatureStage, StaticCreatureStage } from '@/components/creatures/CreatureStage';
import { buildHitstopVibration, pulseSpring, twoStepSpring, useLightweightBreathStyle, windStrikeSettle } from '@/components/creatures/motionHelpers';
import { CreatureScaleTier, RigVisualProvider } from '@/components/creatures/RigLayers';
import { CreatureMotionConfig, ReactionChannels, ReactionContext, useCreatureMotion } from '@/components/creatures/useCreatureMotion';
import type { EnemyInstance } from '@/types/enemy';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import {
  BLINK, CREATURE_ACTING, CREATURE_FX, EASE, ENEMY_ATTACK, ENEMY_REGEN, HIT,
  HitKind, HitTier, MASS_CLASS, MS, MassClass, OVERLAP, PHASE, SMEAR, SPRING, SQUASH_TIER,
  SpringSpec, exitMs, hitstopHoldMs, reducedFadeMs, stayTiming, volumeScale,
} from '@/utils/motion';
import {
  ENEMY_MOOD_MOTION, ENEMY_REACTION_HOLD_MS, EnemyAmbientMood, EnemyReactionEvent, EnemyReactionType,
  EnemySpeciesClass, EnemyTier, TIER_AURA_COLORS, getEnemyAttackTimings, getEnemyHealthState, resolveEnemyExpression,
} from '@/utils/enemyAnimations';
import { EnemyEffectsOverlay } from './EnemyEffectsOverlay';
import { EnemyBlinkProvider } from './EnemyEyes';
import { AlienStandeeRig } from './AlienStandeeRig';
import { hasAlienEnemyAssets, toAlienSlug } from './alienEnemyRegistry';
import type { AlienStandeeVariant, AlienVisualProfile, PartialAlienPoseAssets } from './alienEnemyTypes';
import {
  EnemyCreatureRig, getEnemyDefaultTier, getEnemyMassClass, getEnemyPersonality,
  getEnemyRigPivots, getEnemySpeciesClass, isBossEnemy,
} from './enemyRegistry';

export interface EnemyAvatarReactionEvent extends EnemyReactionEvent {
  tier?: HitTier; hitTier?: HitTier; hitKind?: HitKind; hitStyle?: HitKind;
  moveKind?: string; damage?: number; isLeadBeat?: boolean;
}

export interface EnemyAvatarProps {
  enemy?: EnemyInstance | { name: string; icon?: IconName; tier?: number; alienSlug?: string } | string | null;
  size?: number; hp?: number; maxHp?: number; mood?: EnemyAmbientMood;
  reaction?: EnemyAvatarReactionEvent | null; lastHitDamage?: number | null; hitReactionNonce?: number;
  hitTier?: HitTier; hitKind?: HitKind; variant?: AlienStandeeVariant;
  alienSlug?: string; alienProfile?: AlienVisualProfile | null; alienAssets?: PartialAlienPoseAssets | null;
  useAlienStandee?: boolean; hideImpactStars?: boolean; lightweight?: boolean; animate?: boolean;
  quiet?: boolean; interactive?: boolean; onPoke?: (reactionType: 'poke' | 'rage_spin') => void;
  framed?: boolean; scaleTier?: CreatureScaleTier; facing?: 'front' | 'left';
  paperCutout?: boolean; showStandeeBase?: boolean; silhouette?: boolean; testID?: string;
}

function buildBossCoilHold(
  coilTx: number, coilHoldMs: number, strikeTx: number,
  strikeCfg: { duration: number; easing: typeof EASE.enter }, apexHoldMs: number, spring: SpringSpec
) {
  const stepMs = Math.max(OVERLAP.primaryMs, Math.round(coilHoldMs / 3));
  const lastStepMs = Math.max(OVERLAP.primaryMs, coilHoldMs - stepMs * 2);
  const t = PHASE.movingHoldTremorPx;
  return withSequence(
    withTiming(coilTx + t, { duration: stepMs, easing: EASE.drift }),
    withTiming(coilTx - t, { duration: stepMs, easing: EASE.drift }),
    withTiming(coilTx + t * 0.7, { duration: lastStepMs, easing: EASE.drift }),
    withTiming(strikeTx, strikeCfg),
    withDelay(apexHoldMs, withSpring(0, spring))
  );
}

const normalizeRot = (ch: ReactionChannels) => {
  if (Math.abs(ch.bodyRotate.value) >= 180) ch.bodyRotate.value = ch.bodyRotate.value % 360;
};

const applySmear = (ch: ReactionChannels, strikeStartMs: number, mult = 1) => {
  if (ch.bodySkewX) {
    ch.bodySkewX.value = pulseSpring(-SMEAR.strikeSkewDeg * mult, { duration: SMEAR.durationMs, easing: EASE.enter }, 0, SPRING.snappy, strikeStartMs);
  }
};

interface AttackChoreoSpec {
  coilTx: number; strikeTx: number; bossHold?: boolean; txSpring: SpringSpec; bodySpring: SpringSpec;
  ty?: readonly [wind: number, strike: number, impact?: boolean];
  scaleY: readonly [wind: number, strike: number, coilDrift?: boolean];
  rot: readonly [wind: number, strike: number];
  headRot?: readonly [wind: number | null, strike: number, delay?: number];
  headTx?: readonly [strike: number, delay: number];
  smearMult?: number;
  leftEar?: readonly [wind: number, strike: number];
  rightEar?: readonly [wind: number, strike: number, extraCoil?: number];
  tail?: readonly [wind: number | null, strike: number];
  pawBounce?: readonly [wind: number, strike: number];
  pawTx?: readonly [wind: number | null, strike: number];
  pawRot?: readonly [wind: number | null, strike: number];
}

function runAttackChoreo(ch: ReactionChannels, massClass: MassClass, s: AttackChoreoSpec) {
  const { windMs, coilHoldMs, strikeMs, apexHoldMs, strikeStartMs } = getEnemyAttackTimings(massClass);
  const wind = { duration: windMs, easing: EASE.enter };
  const lunge = { duration: strikeMs, easing: EASE.enter };

  ch.bodyTx.value = s.bossHold
    ? withSequence(withTiming(s.coilTx, wind), buildBossCoilHold(s.coilTx, coilHoldMs, s.strikeTx, lunge, apexHoldMs, SPRING.boss))
    : windStrikeSettle(s.coilTx, wind, coilHoldMs, s.strikeTx, lunge, apexHoldMs, 0, s.txSpring);

  if (s.ty) {
    ch.bodyTy.value = windStrikeSettle(s.ty[0], wind, coilHoldMs, s.ty[1], s.ty[2] ? { duration: strikeMs, easing: EASE.impact } : lunge, apexHoldMs, 0, s.bodySpring);
  }
  ch.reactionScaleY.value = s.scaleY[2]
    ? withSequence(
        withTiming(s.scaleY[0], wind),
        withTiming(s.scaleY[0] - PHASE.movingHoldScaleDelta, { duration: coilHoldMs, easing: EASE.drift }),
        withTiming(s.scaleY[1], lunge),
        withDelay(apexHoldMs, withSpring(1, s.bodySpring))
      )
    : windStrikeSettle(s.scaleY[0], wind, coilHoldMs, s.scaleY[1], lunge, apexHoldMs, 1, s.bodySpring);
  ch.bodyRotate.value = windStrikeSettle(s.rot[0], wind, coilHoldMs, s.rot[1], lunge, apexHoldMs, 0, s.bodySpring);
  if (s.headRot) {
    ch.headRotate.value = s.headRot[0] !== null
      ? windStrikeSettle(s.headRot[0], wind, coilHoldMs + (s.headRot[2] ?? 0), s.headRot[1], lunge, apexHoldMs, 0, s.bodySpring)
      : pulseSpring(s.headRot[1], lunge, 0, s.bodySpring, strikeStartMs + (s.headRot[2] ?? 0), apexHoldMs);
  }
  if (s.headTx && ch.headTx) ch.headTx.value = pulseSpring(s.headTx[0], lunge, 0, s.bodySpring, strikeStartMs + s.headTx[1], apexHoldMs);
  if (s.smearMult) applySmear(ch, strikeStartMs, s.smearMult);
  if (s.leftEar) ch.leftEarExtra.value = windStrikeSettle(s.leftEar[0], wind, coilHoldMs, s.leftEar[1], lunge, apexHoldMs, 0, SPRING.loose);
  if (s.rightEar) ch.rightEarExtra.value = windStrikeSettle(s.rightEar[0], wind, coilHoldMs + (s.rightEar[2] ?? 0), s.rightEar[1], lunge, apexHoldMs, 0, SPRING.loose);
  if (s.tail) {
    ch.tailExtra.value = s.tail[0] !== null
      ? windStrikeSettle(s.tail[0], wind, coilHoldMs, s.tail[1], lunge, apexHoldMs, 0, SPRING.loose)
      : pulseSpring(s.tail[1], { duration: MS.feedback, easing: EASE.ui }, 0, SPRING.loose, strikeStartMs);
  }
  if (s.pawBounce) ch.pawBounce.value = windStrikeSettle(s.pawBounce[0], wind, coilHoldMs, s.pawBounce[1], lunge, apexHoldMs, 0, s.bodySpring);
  if (s.pawTx && ch.pawTx) {
    ch.pawTx.value = s.pawTx[0] !== null
      ? windStrikeSettle(s.pawTx[0], wind, coilHoldMs, s.pawTx[1], lunge, apexHoldMs, 0, s.bodySpring)
      : pulseSpring(s.pawTx[1], lunge, 0, s.bodySpring, strikeStartMs, apexHoldMs);
  }
  if (s.pawRot && ch.pawRotate) {
    ch.pawRotate.value = s.pawRot[0] !== null
      ? windStrikeSettle(s.pawRot[0], wind, coilHoldMs, s.pawRot[1], lunge, apexHoldMs, 0, s.bodySpring)
      : pulseSpring(s.pawRot[1], lunge, 0, s.bodySpring, strikeStartMs, apexHoldMs);
  }
}

export function playEnemySpeciesReaction(
  enemyName: string, speciesClass: EnemySpeciesClass, type: EnemyReactionType,
  ch: ReactionChannels, size: number, context: ReactionContext
): boolean {
  if (type !== 'attack') return false;
  const massClass: MassClass = context.massClass ?? 'standard';
  const isBoss = massClass === 'boss';
  const rot = (context.compact ?? size <= CREATURE_ACTING.compactSizePx) ? CREATURE_ACTING.compactRotateBoost : 1;
  const jumpPx = Math.max(6, size * 0.16), recoilPx = Math.max(5, size * 0.14);
  const recover: SpringSpec = SPRING[MASS_CLASS[massClass].spring];

  normalizeRot(ch);

  if (speciesClass === 'hydra') {
    runAttackChoreo(ch, massClass, {
      coilTx: recoilPx * ENEMY_ATTACK.windTxMult * 0.9, strikeTx: recoilPx * ENEMY_ATTACK.strikeTxMult * 0.92,
      bossHold: true, txSpring: SPRING.boss, bodySpring: SPRING.boss,
      scaleY: [SQUASH_TIER.heavy.squashY, 1.16, true], rot: [10 * rot, -14 * rot],
      headRot: [12 * rot, -24 * rot, OVERLAP.primaryMs], headTx: [-size * 0.1, OVERLAP.primaryMs],
      smearMult: 1, leftEar: [20, -34], rightEar: [16, -32, OVERLAP.secondaryMs], tail: [null, 22],
    });
    return true;
  }
  if (speciesClass === 'winged') {
    runAttackChoreo(ch, massClass, {
      coilTx: recoilPx * ENEMY_ATTACK.windTxMult, strikeTx: recoilPx * ENEMY_ATTACK.strikeTxMult * (isBoss ? 0.8 : 1.05),
      bossHold: isBoss, txSpring: recover, bodySpring: recover,
      ty: [-jumpPx * (isBoss ? 0.55 : 0.78), size * 0.04],
      scaleY: [isBoss ? SQUASH_TIER.heavy.squashY : 0.84, isBoss ? 1.15 : 1.18], rot: [13 * rot, -19 * rot],
      headRot: [null, -14 * rot], smearMult: 1, leftEar: [-30, 34], rightEar: [26, -32, HIT.snapMs],
      pawBounce: [-size * 0.05, -size * 0.14],
      pawTx: [size * (isBoss ? 0.025 : 0.04), -size * (isBoss ? 0.055 : 0.12)],
      pawRot: [isBoss ? 10 : 16, isBoss ? -14 : -26],
    });
    return true;
  }
  if (speciesClass === 'pincer') {
    runAttackChoreo(ch, massClass, {
      coilTx: recoilPx * 0.62, strikeTx: recoilPx * -1.45, txSpring: SPRING.settle, bodySpring: SPRING.lively,
      scaleY: [0.84, 1.16], rot: [9 * rot, -14 * rot], smearMult: 0.85,
      leftEar: [-28, 34], rightEar: [28, -32, OVERLAP.primaryMs], tail: [18, -36],
      pawTx: [null, -size * 0.12], pawRot: [null, -22],
    });
    return true;
  }
  if (isBoss) {
    const isReaper = enemyName === 'The Reaper' || enemyName === 'Chrono-Reaper Nyx';
    const isTycoon = enemyName === 'Hyena Boss' || enemyName === 'Tycoon Giggle-Dome';
    runAttackChoreo(ch, massClass, {
      coilTx: recoilPx * ENEMY_ATTACK.windTxMult * 0.9,
      strikeTx: recoilPx * ENEMY_ATTACK.strikeTxMult * (isTycoon ? 0.84 : 0.78),
      bossHold: true, txSpring: SPRING.boss, bodySpring: SPRING.boss,
      ty: isReaper ? [-jumpPx * 0.5, -jumpPx * 0.12] : [-jumpPx * 0.36, size * 0.05, true],
      scaleY: [SQUASH_TIER.heavy.squashY, isReaper ? 1.14 : 0.8, true], rot: [11 * rot, -14 * rot],
      headRot: [null, -12 * rot, HIT.snapMs], headTx: [-size * 0.028, 0], smearMult: 1,
      leftEar: [-18, 22], rightEar: [16, -20, OVERLAP.primaryMs],
      pawBounce: [-size * (isReaper ? 0.09 : 0.06), isReaper ? size * 0.04 : -size * 0.12],
      pawTx: [size * (isReaper ? 0.08 : 0.04), -size * (isReaper ? 0.12 : 0.075)],
      pawRot: [isReaper ? 28 : 14, isReaper ? -36 : -20],
    });
    return true;
  }
  return false;
}

export function playEnemySpeciesFidget(speciesClass: EnemySpeciesClass, roll: number, ch: ReactionChannels, size: number): boolean {
  const fastUi = { duration: CREATURE_FX.fidgetFastMs, easing: EASE.ui };
  const stepUi = { duration: CREATURE_FX.fidgetStepMs, easing: EASE.ui };
  if (speciesClass === 'winged' && roll < 0.58) {
    ch.leftEarExtra.value = twoStepSpring(-22, fastUi, 16, fastUi, 0, SPRING.loose);
    ch.rightEarExtra.value = twoStepSpring(20, fastUi, -14, fastUi, 0, SPRING.loose, OVERLAP.primaryMs);
    return true;
  }
  if (speciesClass === 'hydra' && roll < 0.62) {
    ch.leftEarExtra.value = pulseSpring(-16, stepUi, 0, SPRING.loose);
    ch.headRotate.value = pulseSpring(-10, stepUi, 0, SPRING.boss, OVERLAP.primaryMs);
    ch.rightEarExtra.value = pulseSpring(16, stepUi, 0, SPRING.loose, OVERLAP.secondaryMs);
    return true;
  }
  if (speciesClass === 'pincer' && roll < 0.58) {
    const enterFast = { duration: CREATURE_FX.fidgetFastMs, easing: EASE.enter };
    ch.leftEarExtra.value = pulseSpring(18, enterFast, 0, SPRING.loose);
    ch.rightEarExtra.value = pulseSpring(-18, enterFast, 0, SPRING.loose, CREATURE_FX.fidgetDelayMs);
    return true;
  }
  if (speciesClass === 'boss' && roll < 0.45) {
    if (ch.pawTx) ch.pawTx.value = pulseSpring(-size * 0.04, stepUi, 0, SPRING.boss);
    ch.tailExtra.value = pulseSpring(-14, stepUi, 0, SPRING.loose);
    return true;
  }
  return false;
}

const enemyBlends = (mood: EnemyAmbientMood, healthState: string) => ({
  bounce: mood === 'victory' ? 1 : 0,
  tremor: mood === 'cornered' || healthState === 'critical' ? 1 : 0,
});

export const ENEMY_MOTION: CreatureMotionConfig<EnemyAmbientMood, EnemyReactionType> = {
  moodMotion: ENEMY_MOOD_MOTION,
  reactionHoldMs: { ...ENEMY_REACTION_HOLD_MS, pain: HIT.painHoldMs },
  resolveReactionHoldMs: (type, context) => {
    const massClass: MassClass = context.massClass ?? 'standard';
    if (type === 'pain') {
      const baseHold = hitstopHoldMs(context.hitTier ?? 0, context.moveKind, context.chain);
      const hold = massClass === 'boss' ? Math.min(HIT.maxHoldMs, Math.round(baseHold * 1.15)) : baseHold;
      return HIT.painHoldMs + Math.max(0, hold - HIT.holdMs);
    }
    const base = ENEMY_REACTION_HOLD_MS[type] ?? 850;
    return massClass === 'standard' ? base : Math.round(base * (massClass === 'boss' ? 1.15 : MASS_CLASS[massClass].timeMult));
  },
  tapReaction: 'poke',
  tapStreakReaction: 'rage_spin',
  resolveGaze: ({ mood, healthState, activeReaction, idleGaze }) => {
    if (healthState === 'knocked_out' || mood === 'sleepy') return { x: 0, y: 0 };
    if (activeReaction === 'attack' || mood === 'menacing' || mood === 'enraged') {
      return { x: Math.max(-1, Math.min(1, idleGaze.x * 0.45 + CREATURE_ACTING.enemyCombatGazeX)), y: 0.08 };
    }
    return activeReaction === 'taunt' ? { x: 0.25, y: -0.15 } : idleGaze;
  },
  mountPoseFollowsGaze: false,
  initialPhases: (name) => {
    let acc = 17;
    for (let i = 0; i < name.length; i++) acc = (acc * 37 + name.charCodeAt(i)) % 628;
    const seed = acc / 100;
    return { breath: seed, wag: (seed * 1.73) % (Math.PI * 2), sway: (seed * 0.67) % (Math.PI * 2), drift: (seed * 2.39) % (Math.PI * 2) };
  },
  mountBlends: enemyBlends,
  targetBlends: enemyBlends,
  blink: { minGapMs: 2600, gapJitterMs: 3000, holdMs: BLINK.holdMs, doubleChance: 0.2, doubleGapMs: BLINK.doubleGapMs, doubleHoldMs: BLINK.holdMs },
  gaze: {
    minGapMs: 1800, gapJitterMs: 2500,
    candidates: [{ x: 0, y: 0 }, { x: -0.62, y: 0.08 }, { x: 0.58, y: 0.08 }, { x: -0.35, y: -0.18 }, { x: 0.44, y: -0.15 }, { x: 0, y: 0 }],
  },
  idleFidget: (roll, ch) => {
    const fast = { duration: CREATURE_FX.fidgetFastMs, easing: EASE.ui };
    const step = { duration: CREATURE_FX.fidgetStepMs, easing: EASE.ui };
    if (roll < 0.34) {
      ch.leftEarExtra.value = pulseSpring(-12, fast, 0, SPRING.loose);
      ch.rightEarExtra.value = pulseSpring(10, fast, 0, SPRING.loose, CREATURE_FX.fidgetDelayMs);
    } else if (roll < 0.56) {
      ch.tailExtra.value = twoStepSpring(-13, step, 11, step, 0, SPRING.loose);
    }
  },
  easing: { breathHz: 7.5, wagHz: 8.5, swayHz: 6.5, breathAmp: 6.5, wagAmp: 7.0, swayAmp: 6.0, bounce: 5.5, tremor: 7.0 },
  drift: { base: 0, perBreathHz: 0.236 },
  poseSprings: {
    leanX: [2.7, 0.72, 0.6], leanY: [2.5, 0.68, 0.75], bodyTilt: [2.4, 0.66, 0.7], headTilt: [3.0, 0.6, 0.85],
    headY: [2.8, 0.66, 0.75], leftEar: [3.7, 0.5, 1.1], rightEar: [3.5, 0.5, 1.1], postureStretchY: [2.8, 0.68, 0.7],
  },
  look: {
    hop: 0.09, danceTiltDeg: 0, tremorFreq: 2, tremorAmpPx: 1.4,
    shadowOpacity: 0.2, shadowLiftShrinkX: 0.4, shadowLiftShrinkY: 0.34, pawTap: 0.032, pawTapThreshold: 1.2, pawTapGain: 2,
  },

  playReaction: (type, ch, size, context) => {
    const massClass: MassClass = context.massClass ?? 'standard';
    const mass = MASS_CLASS[massClass], isBoss = massClass === 'boss';
    const jumpPx = Math.max(6, size * 0.16), recoilPx = Math.max(5, size * 0.14);
    const rotBoost = (context.compact ?? size <= CREATURE_ACTING.compactSizePx) ? CREATURE_ACTING.compactRotateBoost : 1;

    normalizeRot(ch);

    switch (type) {
      case 'pain':
      case 'crit_pain': {
        const tier: HitTier = context.hitTier ?? (type === 'crit_pain' ? 1 : 0);
        const hitKind: HitKind = context.hitKind ?? 'throw';
        const chainGain = 1 + HIT.chainGain * context.chain;
        const rawHold = hitstopHoldMs(tier, context.moveKind, context.chain);
        const hold = isBoss ? Math.min(HIT.maxHoldMs, Math.round(rawHold * 1.15)) : rawHold;
        const snap = { duration: HIT.snapMs, easing: EASE.enter };
        const strike = (to: number, rest: number, spring: SpringSpec, delayMs = 0) => pulseSpring(to, snap, rest, spring, delayMs, hold);
        const baseRecoil = recoilPx * Math.min(1.85, HIT.tierRecoilMult[tier] * chainGain) * mass.recoilMult;
        const vibAmp = recoilPx * HIT.defenderVibRatio * HIT.defenderVibTierScale[tier] * (isBoss ? 0.85 : 1);
        const recover: SpringSpec = isBoss ? SPRING.boss : tier >= 2 || type === 'crit_pain' ? SPRING.playful : SPRING[mass.spring];
        const settle: SpringSpec = isBoss ? SPRING.boss : SPRING.settle;

        if (hitKind === 'blast') {
          const blastRot = Math.min(34, (HIT.blastRotateMinDeg + (HIT.blastRotateMaxDeg - HIT.blastRotateMinDeg) * (tier / 3)) * rotBoost * (isBoss ? 0.72 : 1));
          ch.bodyTx.value = buildHitstopVibration(baseRecoil * 1.15, vibAmp * 1.2, hold, 0, settle, 1);
          ch.bodyTy.value = buildHitstopVibration(-jumpPx * HIT.blastLiftMult * (1 + tier * 0.1) * (isBoss ? 0.62 : 1), jumpPx * HIT.blastVibYRatio * HIT.defenderVibTierScale[tier], hold, 0, recover, -1);
          ch.reactionScaleY.value = withSequence(withTiming(Math.max(0.7, HIT.tierSquash[tier] - 0.04), snap), withDelay(hold, withSequence(withTiming(isBoss ? 1.05 : 1.08, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, recover))));
          ch.bodyRotate.value = strike(blastRot, 0, recover);
          ch.headRotate.value = strike(Math.min(36, blastRot * 1.08), 0, recover, HIT.snapMs);
          ch.leftEarExtra.value = strike(HIT.blastEarSplayDeg, 0, SPRING.loose);
          ch.rightEarExtra.value = strike(-Math.round(HIT.blastEarSplayDeg * 0.82), 0, SPRING.loose, OVERLAP.primaryMs);
          ch.pawBounce.value = strike(-size * 0.1, 0, recover);
        } else if (hitKind === 'zap') {
          cancelAnimation(ch.bodyTy);
          ch.bodyTy.value = 0;
          const zapHold = Math.max(hold, HIT.holdMs);
          ch.bodyTx.value = buildHitstopVibration(recoilPx * 0.28 * mass.recoilMult, recoilPx * HIT.zapBuzzRatio * HIT.defenderVibTierScale[tier] * mass.recoilMult, zapHold, 0, SPRING.snappy, 1);
          ch.reactionScaleY.value = strike(HIT.zapStretchY + tier * 0.02, 1, SPRING.snappy);
          ch.bodyRotate.value = strike(HIT.zapTiltDeg * rotBoost, 0, SPRING.snappy);
          ch.headRotate.value = buildHitstopVibration(0, HIT.zapTiltDeg * 1.4 * rotBoost, zapHold, 0, SPRING.snappy, -1);
          ch.leftEarExtra.value = strike(-HIT.zapEarSpikeDeg, 0, SPRING.loose);
          ch.rightEarExtra.value = strike(Math.round(HIT.zapEarSpikeDeg * 0.84), 0, SPRING.loose, OVERLAP.primaryMs);
        } else {
          cancelAnimation(ch.bodyTy);
          ch.bodyTy.value = 0;
          const rotScale = isBoss ? 0.72 : 1, earDeg = HIT.tierEarSplayDeg[tier];
          ch.reactionScaleY.value = strike(Math.max(0.68, HIT.tierSquash[tier] - (chainGain - 1) * 0.14 - (isBoss ? 0.02 : 0)), 1, recover);
          ch.bodyTx.value = buildHitstopVibration(baseRecoil, vibAmp, hold, 0, settle, 1);
          ch.bodyRotate.value = strike(Math.min(28, HIT.tierRotateDeg[tier] * chainGain * rotBoost * rotScale), 0, recover);
          ch.headRotate.value = strike(Math.min(30, HIT.tierHeadRotateDeg[tier] * chainGain * rotBoost * rotScale), 0, recover, HIT.snapMs);
          if (ch.headTx) ch.headTx.value = strike(baseRecoil * 0.25, 0, recover, HIT.snapMs);
          if (ch.bodySkewX) ch.bodySkewX.value = pulseSpring(SMEAR.strikeSkewDeg * 0.55 * rotScale, snap, 0, SPRING.snappy, 0, Math.min(hold, SMEAR.durationMs));
          ch.leftEarExtra.value = strike(earDeg, 0, SPRING.loose, HIT.snapMs);
          ch.rightEarExtra.value = strike(-earDeg, 0, SPRING.loose, OVERLAP.primaryMs);
        }
        break;
      }

      case 'taunt': {
        const tm = mass.timeMult, settle: SpringSpec = isBoss ? SPRING.boss : SPRING.playful;
        ch.reactionScaleY.value = withSequence(
          withTiming(0.86, { duration: Math.round(CREATURE_FX.tauntDipMs * tm), easing: EASE.enter }),
          withTiming(1.15, { duration: Math.round(CREATURE_FX.pokeFollowMs * tm), easing: EASE.enter }),
          withTiming(0.94, { duration: Math.round(CREATURE_FX.tauntStepMs * tm), easing: EASE.ui }),
          withTiming(1.08, { duration: Math.round(CREATURE_FX.pokeFollowMs * tm), easing: EASE.ui }),
          withSpring(1, settle)
        );
        ch.bodyTy.value = withSequence(
          withTiming(size * 0.03, { duration: Math.round(CREATURE_FX.tauntDipMs * tm), easing: EASE.enter }),
          withTiming(-jumpPx * (isBoss ? 0.58 : 0.9), { duration: Math.round(CREATURE_FX.tauntRiseMs * tm), easing: EASE.enter }),
          withTiming(0, { duration: Math.round(CREATURE_FX.tauntStepMs * tm), easing: EASE.impact }),
          withTiming(-jumpPx * (isBoss ? 0.35 : 0.55), { duration: Math.round(CREATURE_FX.pokeFollowMs * tm), easing: EASE.enter }),
          withSpring(0, settle)
        );
        ch.headRotate.value = withDelay(OVERLAP.primaryMs, withSequence(
          withTiming(-11 * rotBoost, { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui }),
          withTiming(11 * rotBoost, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.ui }),
          withTiming(-8 * rotBoost, { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui }),
          withSpring(0, SPRING.lively)
        ));
        ch.pawBounce.value = withSequence(
          withTiming(-size * 0.1, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.enter }),
          withTiming(0, { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui }),
          withTiming(-size * 0.08, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.enter }),
          withSpring(0, settle)
        );
        break;
      }

      case 'attack':
        runAttackChoreo(ch, massClass, {
          coilTx: recoilPx * ENEMY_ATTACK.windTxMult, strikeTx: recoilPx * ENEMY_ATTACK.strikeTxMult,
          bossHold: isBoss, txSpring: isBoss ? SPRING.boss : SPRING.settle, bodySpring: isBoss ? SPRING.boss : SPRING[mass.spring],
          scaleY: [ENEMY_ATTACK.windScaleY, ENEMY_ATTACK.strikeScaleY],
          rot: [ENEMY_ATTACK.windRotateDeg * rotBoost, ENEMY_ATTACK.strikeRotateDeg * rotBoost],
          headRot: [null, ENEMY_ATTACK.strikeHeadRotateDeg * rotBoost], smearMult: 0.75,
          pawBounce: [size * ENEMY_ATTACK.windPawRatio, size * ENEMY_ATTACK.strikePawRatio],
          pawTx: [size * 0.04, -size * 0.12], pawRot: [14, -24],
        });
        break;

      case 'regen': {
        const tm = mass.timeMult, settle: SpringSpec = isBoss ? SPRING.boss : SPRING.settle;
        const dip = { duration: Math.round(ENEMY_REGEN.dipMs * tm), easing: EASE.enter };
        const swell = { duration: Math.round(ENEMY_REGEN.swellMs * tm), easing: EASE.enterSoft };
        const dipHold = Math.round(ENEMY_REGEN.dipHoldMs * tm), apexHold = Math.round(ENEMY_REGEN.apexHoldMs * tm);
        ch.bodyTy.value = windStrikeSettle(size * ENEMY_REGEN.dipTyRatio, dip, dipHold, jumpPx * ENEMY_REGEN.swellLiftMult, swell, apexHold, 0, settle);
        ch.reactionScaleY.value = windStrikeSettle(ENEMY_REGEN.dipScaleY, dip, dipHold, ENEMY_REGEN.swellScaleY, swell, apexHold, 1, settle);
        break;
      }

      case 'poke': {
        const step = { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui };
        ch.reactionScaleY.value = twoStepSpring(0.83, { duration: CREATURE_FX.pokeStepMs, easing: EASE.enter }, 1.11, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.enter }, 1, isBoss ? SPRING.boss : SPRING.playful);
        ch.headRotate.value = twoStepSpring(10 * rotBoost, { duration: CREATURE_FX.pokeStepMs, easing: EASE.ui }, -10 * rotBoost, step, 0, SPRING.lively, OVERLAP.primaryMs);
        ch.tailExtra.value = twoStepSpring(-20, step, 20, step, 0, SPRING.loose, OVERLAP.secondaryMs);
        break;
      }

      case 'rage_spin': {
        const sp: SpringSpec = isBoss ? SPRING.boss : SPRING.playful;
        const moveUi = { duration: MS.move, easing: EASE.ui };
        ch.bodyRotate.value = 0;
        ch.bodyRotate.value = twoStepSpring(18, { duration: CREATURE_FX.pokeStepMs, easing: EASE.state }, -376, { duration: CREATURE_FX.spinMs, easing: EASE.enter }, -360, sp);
        ch.bodyTy.value = withSequence(withTiming(size * 0.045, { duration: CREATURE_FX.pokeStepMs, easing: EASE.enter }), withTiming(-jumpPx * (isBoss ? 0.78 : 1.15), { duration: MS.move, easing: EASE.enter }), withTiming(size * 0.035, { duration: MS.quick, easing: EASE.impact }), withSpring(0, sp));
        ch.reactionScaleY.value = withSequence(withTiming(0.84, { duration: CREATURE_FX.pokeStepMs, easing: EASE.enter }), withTiming(1.14, { duration: MS.move, easing: EASE.enter }), withTiming(0.82, { duration: MS.quick, easing: EASE.impact }), withSpring(1, sp));
        ch.headRotate.value = pulseSpring(-14 * rotBoost, moveUi, 0, SPRING.loose, OVERLAP.primaryMs);
        ch.leftEarExtra.value = pulseSpring(-24, moveUi, 0, SPRING.loose, OVERLAP.primaryMs);
        ch.rightEarExtra.value = pulseSpring(20, moveUi, 0, SPRING.loose, OVERLAP.secondaryMs);
        break;
      }

      case 'entrance': {
        const dropMs = Math.round(CREATURE_FX.entranceDropMs * mass.timeMult);
        const holdMs = isBoss ? PHASE.bossApexHoldMs : CREATURE_FX.pokeStepMs;
        const settle: SpringSpec = isBoss ? SPRING.boss : SPRING.lively;
        ch.bodyTy.value = twoStepSpring(-jumpPx * (isBoss ? 1.05 : 0.85), { duration: HIT.snapMs, easing: EASE.enter }, size * (isBoss ? 0.065 : 0.04), { duration: dropMs, easing: EASE.impact }, 0, settle, 0, holdMs);
        ch.reactionScaleY.value = withSequence(
          withTiming(1.12, { duration: Math.round(dropMs * 0.7), easing: EASE.ui }),
          withTiming(isBoss ? SQUASH_TIER.heavy.squashY - 0.04 : 0.84, { duration: Math.max(32, Math.round(dropMs * 0.3)), easing: EASE.impact }),
          withDelay(holdMs, withSequence(withTiming(isBoss ? 1.07 : 1.09, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.enter }), withSpring(1, settle)))
        );
        const entHold = { duration: CREATURE_FX.entranceHoldMs, easing: EASE.ui };
        ch.leftEarExtra.value = pulseSpring(-20, entHold, 0, SPRING.loose, dropMs);
        ch.rightEarExtra.value = pulseSpring(20, entHold, 0, SPRING.loose, dropMs + OVERLAP.primaryMs);
        if (ch.pawBounce) ch.pawBounce.value = pulseSpring(size * 0.04, { duration: HIT.snapMs * 2, easing: EASE.impact }, 0, settle, dropMs);
        break;
      }
    }
  },
};

const STATIC_GAZE = { x: 0, y: 0 } as const;
const NOOP = () => undefined;

function resolveEnemyMeta(props: EnemyAvatarProps) {
  const {
    enemy, size = 56, hp, maxHp = 3, mood = 'idle', variant = 'full', alienSlug, alienAssets,
    useAlienStandee = false, framed = false, scaleTier, facing, paperCutout = true, showStandeeBase, silhouette = false,
  } = props;
  const enemyName = typeof enemy === 'string' ? enemy : enemy?.name ?? 'Sparring Foe';
  const enemyAlienSlug = typeof enemy === 'object' && enemy && 'alienSlug' in enemy && typeof enemy.alienSlug === 'string' ? enemy.alienSlug : undefined;
  const resolvedAlienSlug = alienSlug ?? enemyAlienSlug ?? toAlienSlug(enemyName);
  const usesAlienStandee = Boolean(useAlienStandee || alienAssets || hasAlienEnemyAssets(resolvedAlienSlug));
  const explicitTier = typeof enemy === 'object' && enemy && enemy.tier ? enemy.tier : undefined;
  const resolvedTier = Math.max(1, Math.min(4, explicitTier ?? getEnemyDefaultTier(enemyName))) as EnemyTier;
  const resolvedScaleTier: CreatureScaleTier = scaleTier ?? (resolvedTier >= 4 || isBossEnemy(enemyName) ? 'boss' : resolvedTier >= 2 ? 'elite' : 'standard');
  const massClass = getEnemyMassClass(enemyName, resolvedScaleTier);
  const personality = getEnemyPersonality(enemyName, resolvedTier);
  const healthState = getEnemyHealthState(hp, maxHp);
  const effectiveMood: EnemyAmbientMood = mood === 'idle' && personality.naturallySleepy && healthState === 'pristine' ? 'sleepy' : mood;
  const isCorneredFrame = healthState === 'critical' || healthState === 'knocked_out';
  const resolvedFacing: 'front' | 'left' = facing ?? (effectiveMood === 'menacing' || effectiveMood === 'enraged' || effectiveMood === 'cornered' ? 'left' : 'front');
  const frame = framed ? { borderColor: isCorneredFrame ? COLORS.impactRed : TIER_AURA_COLORS[resolvedTier], backgroundColor: isCorneredFrame ? '#FFF1F2' : COLORS.paperBeige } : undefined;
  const resolvedPaperCutout = paperCutout && !silhouette;
  const resolvedStandeeBase = resolvedPaperCutout && variant !== 'closeup' && (showStandeeBase ?? (!framed && size >= 36));
  return {
    enemyName, size, variant, resolvedAlienSlug, usesAlienStandee, resolvedTier, resolvedScaleTier,
    massClass, personality, healthState, effectiveMood, isCorneredFrame, resolvedFacing,
    frame, resolvedPaperCutout, resolvedStandeeBase,
  };
}

function renderEnemyRig(
  meta: ReturnType<typeof resolveEnemyMeta>,
  props: EnemyAvatarProps,
  opts: {
    animate: boolean; damageAnimate?: boolean; lightweight: boolean; overheadLighting: boolean;
    motion?: ReturnType<typeof useCreatureMotion<EnemyAmbientMood, EnemyReactionType>>;
    alienReaction?: { activeReaction: EnemyReactionType | null; reactionKey: number };
    alienShadowCoupling?: { bodyTx: SharedValue<number>; bodyTy: SharedValue<number>; squashY: SharedValue<number> };
    alienDamageHeadStyle?: StyleProp<ViewStyle>;
    resolvedHitKind?: HitKind;
  }
) {
  const { motion, alienReaction, alienShadowCoupling } = opts;
  const rx = props.reaction ?? null;
  const activeReaction = alienReaction?.activeReaction ?? motion?.activeReaction ?? null;
  const reactionKey = alienReaction?.reactionKey ?? motion?.reactionKey ?? 0;
  const hasLiveDriver = Boolean(motion || alienReaction);
  const expression = resolveEnemyExpression({
    healthState: meta.healthState, mood: meta.effectiveMood,
    activeReaction, isBlinking: motion?.isBlinking ?? false, blinkStage: motion?.blinkStage ?? 0,
  });

  return (
    <RigVisualProvider silhouette={props.silhouette ?? false} facing={meta.resolvedFacing} overheadLighting={opts.overheadLighting} scaleTier={meta.resolvedScaleTier}>
      {meta.usesAlienStandee ? (
        <AlienStandeeRig
          slug={meta.resolvedAlienSlug} enemyName={meta.enemyName} size={meta.size} variant={meta.variant}
          assets={props.alienAssets} profile={props.alienProfile} hp={props.hp} maxHp={props.maxHp ?? 3}
          healthState={meta.healthState} mood={meta.effectiveMood} activeReaction={activeReaction} reactionKey={reactionKey}
          lastHitDamage={hasLiveDriver ? (props.lastHitDamage ?? rx?.damage ?? null) : undefined}
          hitReactionNonce={hasLiveDriver ? (props.hitReactionNonce ?? (rx && (rx.type === 'pain' || rx.type === 'crit_pain') ? rx.id : 0)) : undefined}
          isFollowUpHit={hasLiveDriver ? rx?.isLeadBeat === false : undefined}
          hitTier={hasLiveDriver ? (rx?.hitTier ?? rx?.tier ?? props.hitTier) : undefined}
          hitKind={opts.resolvedHitKind} massClass={meta.massClass} tier={meta.resolvedTier}
          isBoss={meta.resolvedScaleTier === 'boss'} animate={opts.animate} lightweight={opts.lightweight}
          quiet={props.quiet ?? false} silhouette={props.silhouette ?? false}
          externalBodyTx={alienShadowCoupling?.bodyTx}
          externalBodyTy={alienShadowCoupling?.bodyTy}
          externalSquashY={alienShadowCoupling?.squashY}
        />
      ) : (
        <EnemyBlinkProvider blinkStage={motion?.blinkStage ?? 0}>
          <EnemyCreatureRig
            enemyName={meta.enemyName} expression={expression} blinkStage={motion?.blinkStage ?? 0}
            healthState={meta.healthState} gazeOffset={motion?.gaze ?? STATIC_GAZE} facing={meta.resolvedFacing}
            scaleTier={meta.resolvedScaleTier} silhouette={props.silhouette ?? false}
            headStyle={motion?.headStyle} leftEarStyle={motion?.leftEarStyle} rightEarStyle={motion?.rightEarStyle}
            tailStyle={motion?.tailStyle} pawStyle={motion?.pawStyle}
          />
        </EnemyBlinkProvider>
      )}
      {hasLiveDriver && !opts.lightweight && !props.silhouette && meta.variant !== 'closeup' && (
        <CreatureDamageOverlay
          healthState={meta.healthState}
          headStyle={meta.usesAlienStandee ? opts.alienDamageHeadStyle : motion?.headStyle}
          animate={opts.damageAnimate ?? opts.animate}
          suppressBandages
          testID="enemy-damage-overlay"
        />
      )}
    </RigVisualProvider>
  );
}

const LightweightBreathStage = memo(function LightweightBreathStage({
  enemyName, size, breathCycleMs, breathIntensity, children,
}: {
  enemyName: string; size: number; breathCycleMs: number; breathIntensity: number;
  children: (rigRootStyle: React.ComponentProps<typeof CreatureStage>['rigRootStyle']) => React.ReactNode;
}) {
  const rigRootStyle = useLightweightBreathStyle(true, ENEMY_MOTION.initialPhases(enemyName).breath / (Math.PI * 2), breathCycleMs, breathIntensity, size, 300);
  return <>{children(rigRootStyle)}</>;
});

const LightweightEnemyAvatar: React.FC<EnemyAvatarProps> = memo(function LightweightEnemyAvatar(props) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const animate = props.animate ?? true;
  const meta = resolveEnemyMeta(props);
  const rig = renderEnemyRig(meta, props, { animate, lightweight: true, overheadLighting: false });
  const renderStage = (rigRootStyle: React.ComponentProps<typeof CreatureStage>['rigRootStyle']) => (
    <CreatureStage
      size={meta.size} scaleTier={meta.resolvedScaleTier} frame={meta.frame} testID={props.testID ?? 'enemy-avatar'}
      accessibilityLabel={`${meta.enemyName} enemy (${meta.healthState})`} interactive={false} onPress={NOOP}
      paperCutout={meta.resolvedPaperCutout} showStandeeBase={meta.resolvedStandeeBase} silhouetteMode={props.silhouette ?? false}
      animatedCutout={animate} disableWebCutoutFilter={meta.usesAlienStandee} rigRootStyle={rigRootStyle} rig={rig}
    />
  );
  return animate && !reducedMotion && appActive && !(props.quiet ?? false) ? (
    <LightweightBreathStage enemyName={meta.enemyName} size={meta.size} breathCycleMs={meta.personality.breathCycleMs} breathIntensity={meta.personality.breathIntensity}>
      {renderStage}
    </LightweightBreathStage>
  ) : renderStage(undefined);
});

const StaticLightweightEnemyAvatar: React.FC<EnemyAvatarProps> = memo(function StaticLightweightEnemyAvatar(props) {
  const meta = resolveEnemyMeta(props);
  return (
    <StaticCreatureStage
      size={meta.size} scaleTier={meta.resolvedScaleTier} frame={meta.frame} testID={props.testID ?? 'enemy-avatar'}
      accessibilityLabel={`${meta.enemyName} enemy (${meta.healthState})`} paperCutout={meta.resolvedPaperCutout}
      showStandeeBase={meta.resolvedStandeeBase} silhouetteMode={props.silhouette ?? false} disableWebCutoutFilter={meta.usesAlienStandee}
      rig={renderEnemyRig(meta, props, { animate: false, lightweight: true, overheadLighting: false })}
    />
  );
});

export const EnemyAvatar: React.FC<EnemyAvatarProps> = memo(function EnemyAvatar(props) {
  if (props.lightweight && !props.interactive && !props.reaction && !(props.hitReactionNonce && props.hitReactionNonce > 0)) {
    return props.animate === false ? <StaticLightweightEnemyAvatar {...props} /> : <LightweightEnemyAvatar {...props} />;
  }
  const meta = resolveEnemyMeta(props);
  return meta.usesAlienStandee ? <AlienFullEnemyAvatar {...props} /> : <FullEnemyAvatar {...props} />;
});

const ALIEN_TAP_STREAK_WINDOW_MS = 2400;
const ALIEN_TAP_STREAK_THRESHOLD = 5;
const ALIEN_EMPTY_ROOT_STYLE = {} as const;

/**
 * Lean single-engine host for papercraft `AlienStandeeRig` foes — skips legacy Earth-animal
 * `useCreatureMotion` (23 bone SharedValues, 8 worklets, species choreography, extra frame loop)
 * so `AlienStandeeRig` owns its own single `ClockDriver` and reaction springs directly.
 */
const AlienFullEnemyAvatar: React.FC<EnemyAvatarProps> = memo(function AlienFullEnemyAvatar(props) {
  const {
    reaction = null, hitTier, hitKind, hideImpactStars = false, lightweight = false,
    animate = true, quiet = false, interactive = false, onPoke, framed = false, silhouette = false, testID,
  } = props;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const meta = resolveEnemyMeta(props);
  const shouldAnimate = animate && !lightweight && !reducedMotion && appActive;
  const resolvedHitKind: HitKind = reaction?.hitKind ?? reaction?.hitStyle ?? hitKind ?? 'throw';

  const [activeReaction, setActiveReaction] = useState<EnemyReactionType | null>(reaction?.type ?? null);
  const [reactionKey, setReactionKey] = useState(reaction ? 1 : 0);
  const playCountRef = useRef(reaction ? 1 : 0);
  const lastExternalIdRef = useRef<number | null>(reaction?.id ?? null);
  const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);

  const triggerReaction = useCallback(
    (type: EnemyReactionType, rxTier?: HitTier, moveKind?: string) => {
      if (reactionTimerRef.current) { clearTimeout(reactionTimerRef.current); reactionTimerRef.current = null; }
      playCountRef.current += 1;
      setActiveReaction(type);
      setReactionKey(playCountRef.current);
      const holdMs = ENEMY_MOTION.resolveReactionHoldMs?.(type, {
        chain: 0, intensity: 0, hitTier: rxTier ?? hitTier, hitKind: resolvedHitKind,
        moveKind, massClass: meta.massClass, name: meta.enemyName,
      }) ?? ENEMY_REACTION_HOLD_MS[type] ?? 850;
      reactionTimerRef.current = setTimeout(() => {
        reactionTimerRef.current = null;
        setActiveReaction(null);
      }, holdMs);
    },
    [hitTier, resolvedHitKind, meta.massClass, meta.enemyName],
  );

  useEffect(() => {
    if (reaction && reaction.id !== lastExternalIdRef.current) {
      lastExternalIdRef.current = reaction.id;
      triggerReaction(reaction.type, reaction.tier ?? reaction.hitTier, reaction.moveKind);
    }
  }, [reaction, triggerReaction]);

  useEffect(() => () => {
    if (reactionTimerRef.current) { clearTimeout(reactionTimerRef.current); reactionTimerRef.current = null; }
  }, []);

  const handlePress = useCallback(() => {
    if (!interactive) return;
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter(t => now - t < ALIEN_TAP_STREAK_WINDOW_MS);
    recent.push(now);
    tapTimestampsRef.current = recent;
    let type: 'poke' | 'rage_spin' = 'poke';
    if (recent.length >= ALIEN_TAP_STREAK_THRESHOLD) {
      tapTimestampsRef.current = [];
      type = 'rage_spin';
    }
    triggerReaction(type);
    onPoke?.(type);
  }, [interactive, triggerReaction, onPoke]);

  const alienBodyTx = useSharedValue(0);
  const alienBodyTy = useSharedValue(0);
  const alienSquashY = useSharedValue(1);
  const alienShadowCoupling = useMemo(
    () => ({ bodyTx: alienBodyTx, bodyTy: alienBodyTy, squashY: alienSquashY }),
    [alienBodyTx, alienBodyTy, alienSquashY]
  );

  const alienGroundShadowStyle = useAnimatedStyle(() => {
    const ty = alienBodyTy.value;
    const lift = Math.min(1, Math.max(0, -ty) / Math.max(8, meta.size * 0.28));
    const stomp = Math.min(1, Math.max(0, ty) / Math.max(6, meta.size * 0.14));
    const sy = Math.max(0.68, Math.min(1.32, alienSquashY.value));
    const sx = (1 / sy) * (1 - lift * 0.26 + stomp * 0.12);
    return {
      opacity: Math.max(0.06, Math.min(0.32, 0.2 * (1 - lift * 0.5 + stomp * 0.16))),
      transform: [{ translateX: alienBodyTx.value * 0.55 }, { scaleX: sx }, { scaleY: Math.max(0.64, 1 - lift * 0.22 + stomp * 0.1) }],
    };
  });

  const alienGroundPenumbraStyle = useAnimatedStyle(() => {
    const ty = alienBodyTy.value;
    const lift = Math.min(1, Math.max(0, -ty) / Math.max(8, meta.size * 0.28));
    const sy = Math.max(0.68, Math.min(1.32, alienSquashY.value));
    return {
      opacity: Math.max(0.04, Math.min(0.24, 0.16 * (1 - lift * 0.45))),
      transform: [{ translateX: alienBodyTx.value * 0.55 + lift * meta.size * 0.04 }, { scaleX: (1 / sy) * (1 + lift * 0.06) }, { scaleY: Math.max(0.68, 1 - lift * 0.16) }],
    };
  });

  const alienDamageHeadStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: alienBodyTx.value }, { translateY: alienBodyTy.value }],
  }));

  const corneredFrameOpacity = useSharedValue(meta.isCorneredFrame ? 1 : 0);
  useEffect(() => {
    if (!framed || lightweight || silhouette) { cancelAnimation(corneredFrameOpacity); corneredFrameOpacity.value = 0; return; }
    const entering = meta.isCorneredFrame;
    corneredFrameOpacity.value = stayTiming(entering ? 1 : 0, {
      duration: reducedMotion ? reducedFadeMs(MS.quick) : entering ? MS.quick : exitMs(MS.quick),
      easing: entering ? EASE.state : EASE.exitSoft,
    });
    return () => cancelAnimation(corneredFrameOpacity);
  }, [framed, lightweight, silhouette, meta.isCorneredFrame, reducedMotion, corneredFrameOpacity]);

  const corneredFrameStyle = useAnimatedStyle(() => ({ opacity: corneredFrameOpacity.value * 0.22 }));
  const attackTimings = useMemo(() => getEnemyAttackTimings(meta.massClass), [meta.massClass]);
  const entranceDropMs = Math.round(CREATURE_FX.entranceDropMs * MASS_CLASS[meta.massClass].timeMult);

  return (
    <CreatureStage
      size={meta.size} scaleTier={meta.resolvedScaleTier} frame={meta.frame} testID={testID ?? 'enemy-avatar'}
      accessibilityLabel={`${meta.enemyName} enemy (${meta.healthState})`} interactive={interactive} onPress={handlePress}
      paperCutout={meta.resolvedPaperCutout} showStandeeBase={meta.resolvedStandeeBase} silhouetteMode={silhouette}
      animatedCutout={animate} disableWebCutoutFilter rigRootStyle={ALIEN_EMPTY_ROOT_STYLE}
      shadow={lightweight || silhouette || meta.variant === 'closeup' ? undefined : {
        testID: 'enemy-ground-shadow', minWidth: 12, minHeight: 3, style: alienGroundShadowStyle, penumbraStyle: alienGroundPenumbraStyle,
      }}
      rig={renderEnemyRig(meta, props, {
        animate, damageAnimate: shouldAnimate, lightweight, overheadLighting: !lightweight,
        alienReaction: { activeReaction, reactionKey }, alienShadowCoupling, alienDamageHeadStyle, resolvedHitKind,
      })}
    >
      {framed && !lightweight && !silhouette && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: COLORS.impactRed, borderRadius: Math.max(8, Math.round(meta.size * 0.2)) }, corneredFrameStyle]} />
      )}
      {!lightweight && !silhouette && (
        <EnemyEffectsOverlay
          activeReaction={activeReaction} reactionId={reactionKey} mood={meta.effectiveMood}
          personality={meta.personality} animate={shouldAnimate} stillBurst={quiet} hideImpactStars={hideImpactStars}
          hitKind={resolvedHitKind} attackStrikeDelayMs={attackTimings.strikeStartMs} entranceLandingDelayMs={entranceDropMs}
        />
      )}
    </CreatureStage>
  );
});

const FullEnemyAvatar: React.FC<EnemyAvatarProps> = memo(function FullEnemyAvatar(props) {
  const {
    reaction = null, hitTier, hitKind, hideImpactStars = false, lightweight = false,
    animate = true, quiet = false, interactive = false, onPoke, framed = false, silhouette = false, testID,
  } = props;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const meta = resolveEnemyMeta(props);
  const shouldAnimate = animate && !lightweight && !reducedMotion && appActive;
  const speciesClass = useMemo(() => getEnemySpeciesClass(meta.enemyName), [meta.enemyName]);
  const pivots = useMemo(() => getEnemyRigPivots(meta.enemyName), [meta.enemyName]);
  const resolvedHitKind: HitKind = reaction?.hitKind ?? reaction?.hitStyle ?? hitKind ?? 'throw';

  const speciesChoreography = useCallback(
    (type: EnemyReactionType, ch: ReactionChannels, s: number, ctx: ReactionContext) =>
      playEnemySpeciesReaction(meta.enemyName, speciesClass, type, ch, s, ctx),
    [meta.enemyName, speciesClass]
  );
  const speciesFidget = useCallback(
    (roll: number, ch: ReactionChannels, s: number) => playEnemySpeciesFidget(speciesClass, roll, ch, s),
    [speciesClass]
  );

  const motion = useCreatureMotion(ENEMY_MOTION, {
    name: meta.enemyName, size: meta.size, mood: meta.effectiveMood, healthState: meta.healthState,
    personality: meta.personality, pivots, reaction, hitTier,
    hitKind: resolvedHitKind, animate: shouldAnimate, stillReactions: quiet, lively: !lightweight,
    interactive, onTap: onPoke as ((r: EnemyReactionType) => void) | undefined,
    massClass: meta.massClass, speciesChoreography, speciesFidget,
  });

  const lightweightRigStyle = useLightweightBreathStyle(
    animate && lightweight && !reducedMotion && appActive && !quiet && !meta.usesAlienStandee,
    ENEMY_MOTION.initialPhases(meta.enemyName).breath / (Math.PI * 2),
    meta.personality.breathCycleMs, meta.personality.breathIntensity, meta.size, 300
  );

  const bossKoDrop = useSharedValue(0);
  const prevHealthRef = useRef(meta.healthState);
  useEffect(() => {
    const prev = prevHealthRef.current;
    prevHealthRef.current = meta.healthState;
    if (meta.massClass !== 'boss' || lightweight) { cancelAnimation(bossKoDrop); bossKoDrop.value = 0; return; }
    if (meta.healthState === 'knocked_out' && prev !== 'knocked_out') {
      if (!shouldAnimate) { bossKoDrop.value = 1; return; }
      bossKoDrop.value = 0;
      bossKoDrop.value = withDelay(HIT.tierHoldMs[2], withSpring(1, SPRING.boss));
    } else if (meta.healthState !== 'knocked_out') {
      cancelAnimation(bossKoDrop);
      bossKoDrop.value = withTiming(0, { duration: MS.quick, easing: EASE.ui });
    }
  }, [meta.healthState, meta.massClass, lightweight, shouldAnimate, bossKoDrop]);

  const corneredFrameOpacity = useSharedValue(meta.isCorneredFrame ? 1 : 0);
  useEffect(() => {
    if (!framed || lightweight || silhouette) { cancelAnimation(corneredFrameOpacity); corneredFrameOpacity.value = 0; return; }
    const entering = meta.isCorneredFrame;
    corneredFrameOpacity.value = stayTiming(entering ? 1 : 0, {
      duration: reducedMotion ? reducedFadeMs(MS.quick) : entering ? MS.quick : exitMs(MS.quick),
      easing: entering ? EASE.state : EASE.exitSoft,
    });
    return () => cancelAnimation(corneredFrameOpacity);
  }, [framed, lightweight, silhouette, meta.isCorneredFrame, reducedMotion, corneredFrameOpacity]);

  useEffect(() => () => cancelAnimation(bossKoDrop), [bossKoDrop]);

  const bossFootAnchorY = meta.size * 0.35;
  const bossKoStyle = useAnimatedStyle(() => {
    const k = bossKoDrop.value;
    if (k <= 0.001) return {};
    const vol = volumeScale(1 - k * 0.09);
    return {
      transform: [
        { translateY: k * meta.size * 0.075 },
        { rotate: `${k * 6.5}deg` },
        { translateY: bossFootAnchorY },
        { scaleX: vol.scaleX },
        { scaleY: vol.scaleY },
        { translateY: -bossFootAnchorY },
      ],
    };
  });
  const corneredFrameStyle = useAnimatedStyle(() => ({ opacity: corneredFrameOpacity.value * 0.22 }));

  const attackTimings = useMemo(() => getEnemyAttackTimings(meta.massClass), [meta.massClass]);
  const entranceDropMs = Math.round(CREATURE_FX.entranceDropMs * MASS_CLASS[meta.massClass].timeMult);

  return (
    <CreatureStage
      size={meta.size} scaleTier={meta.resolvedScaleTier} frame={meta.frame} testID={testID ?? 'enemy-avatar'}
      accessibilityLabel={`${meta.enemyName} enemy (${meta.healthState})`} interactive={interactive} onPress={motion.handlePress}
      paperCutout={meta.resolvedPaperCutout} showStandeeBase={meta.resolvedStandeeBase} silhouetteMode={silhouette}
      animatedCutout={animate} disableWebCutoutFilter={meta.usesAlienStandee}
      shadow={lightweight || silhouette || meta.variant === 'closeup' ? undefined : {
        testID: 'enemy-ground-shadow', minWidth: 12, minHeight: 3, style: motion.groundShadowStyle, penumbraStyle: motion.groundPenumbraStyle,
      }}
      rigRootStyle={meta.usesAlienStandee ? undefined : lightweight ? lightweightRigStyle : motion.rigRootStyle}
      rig={
        <Animated.View style={[StyleSheet.absoluteFill, !meta.usesAlienStandee && meta.massClass === 'boss' ? bossKoStyle : undefined]}>
          {renderEnemyRig(meta, props, { animate, damageAnimate: shouldAnimate, lightweight, overheadLighting: !lightweight, motion, resolvedHitKind })}
        </Animated.View>
      }
    >
      {framed && !lightweight && !silhouette && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: COLORS.impactRed, borderRadius: Math.max(8, Math.round(meta.size * 0.2)) }, corneredFrameStyle]} />
      )}
      {!lightweight && !silhouette && (
        <EnemyEffectsOverlay
          activeReaction={motion.activeReaction} reactionId={motion.reactionKey} mood={meta.effectiveMood}
          personality={meta.personality} animate={shouldAnimate} stillBurst={quiet} hideImpactStars={hideImpactStars}
          hitKind={resolvedHitKind} attackStrikeDelayMs={attackTimings.strikeStartMs} entranceLandingDelayMs={entranceDropMs}
        />
      )}
    </CreatureStage>
  );
});
