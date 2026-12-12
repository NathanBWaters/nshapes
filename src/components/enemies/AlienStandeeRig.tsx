import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type ViewStyle,
} from 'react-native';
import Animated, {
  type SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Circle, Ellipse, G, Line, Path, Polygon, Rect, Svg } from 'react-native-svg';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { useAppActive } from '@/hooks/useAppActive';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  type EnemyAmbientMood,
  type EnemyHealthState,
  type EnemyReactionType,
  getEnemyAttackTimings,
} from '@/utils/enemyAnimations';
import {
  CREATURE_FX,
  EASE,
  ENEMY_ATTACK,
  ENEMY_REGEN,
  HIT,
  type HitKind,
  type HitTier,
  IDLE_LOOP,
  MASS_CLASS,
  MS,
  type MassClass,
  SPRING,
  SQUASH_TIER,
  type SpringSpec,
  geometricShakeKeyframes,
  seedFromKey,
} from '@/utils/motion';
import { AlienCodeMotionLayer } from './AlienCodeMotionLayer';
import {
  getAlienPoseAssets,
  getAlienVisualProfile,
  prefetchAlienEnemyAssets,
  toAlienSlug,
} from './alienEnemyRegistry';
import {
  ALIEN_DAMAGE_TIER_RANK,
  ALIEN_HIT_HOLD_MS,
  type AlienBrainTier,
  type AlienCodeMotionEffect,
  type AlienDamageTier,
  type AlienHitPoseKey,
  type AlienPoseKey,
  type AlienStandeeVariant,
  type AlienVisualProfile,
  type PartialAlienPoseAssets,
  alienHitPoseForTier,
  alienHitTierFromLegacyHitTier,
  getAlienHitTier,
} from './alienEnemyTypes';

const INK = '#2C1E12';

/**
 * Damage-tier physical paper-standee impulse calibration (`light` 1–50, `medium` 51–199, `heavy` 200+).
 * Anchored at the bottom cardstock fold crease so big wallops tilt the standee like a hinged tabletop target.
 */
export const ALIEN_HIT_IMPULSE: Record<
  AlienDamageTier,
  {
    recoilXRatio: number;
    liftYRatio: number;
    tiltDeg: number;
    squashY: number;
    hitstopMs: number;
    vibAmpRatio: number;
    spring: keyof typeof SPRING;
  }
> = {
  light: {
    recoilXRatio: 0.085,
    liftYRatio: 0,
    tiltDeg: 9,
    squashY: 0.88,
    hitstopMs: HIT.holdMs,
    vibAmpRatio: 0.025,
    spring: 'snappy',
  },
  medium: {
    recoilXRatio: 0.15,
    liftYRatio: -0.055,
    tiltDeg: 17,
    squashY: 0.78,
    hitstopMs: HIT.tierHoldMs[1],
    vibAmpRatio: 0.045,
    spring: 'playful',
  },
  heavy: {
    recoilXRatio: 0.23,
    liftYRatio: -0.115,
    tiltDeg: 26,
    squashY: SQUASH_TIER.cartoon.squashY,
    hitstopMs: HIT.tierHoldMs[2],
    vibAmpRatio: 0.068,
    spring: 'loose',
  },
};

export interface AlienStandeeRigProps {
  /** Canonical alien slug (e.g. `'pea-brain-scout'`), or enemy display name if slug omitted. */
  slug?: string;
  /** Display name used for accessibility, deterministic phase seeding, and slug fallback. */
  enemyName?: string;
  /** Pixel box width & height. */
  size: number;
  /** `'full'` (live arena standee + code-motion layers) or `'closeup'` (tight face/dome portrait). */
  variant?: AlienStandeeVariant;
  /** Optional explicit 6-pose WebP bundle override (otherwise resolved via `alienEnemyRegistry`). */
  assets?: PartialAlienPoseAssets | null;
  /** Optional visual & motion profile override (otherwise resolved via `alienEnemyRegistry`). */
  profile?: AlienVisualProfile | null;
  /** Optional explicit code-animated overlay layers (overrides `profile.codeMotionLayers`). */
  codeMotionLayers?: readonly AlienCodeMotionEffect[];
  /** Current enemy HP (when `<= 0`, immediately transitions to `'defeated'`). */
  hp?: number;
  /** Max enemy HP. */
  maxHp?: number;
  /** Pre-computed battle-wear health state. */
  healthState?: EnemyHealthState;
  /** Continuous ambient mood. */
  mood?: EnemyAmbientMood;
  /** Active one-shot reaction type from `EnemyAvatar` / `useCreatureMotion`. */
  activeReaction?: EnemyReactionType | null;
  /** Monotonic reaction nonce so identical consecutive reactions re-trigger cleanly. */
  reactionKey?: number;
  /** Actual numeric damage dealt on the latest player attack (drives 1–50 / 51–199 / 200+ hit poses). */
  lastHitDamage?: number | null;
  /** Monotonic hit-reaction counter for standalone callers triggering hits directly. */
  hitReactionNonce?: number;
  /** True when the incoming hit is a smaller after-effect beat in the same cascade as a bigger lead hit. */
  isFollowUpHit?: boolean;
  /** Legacy `0..3` HitTier fallback when `lastHitDamage` is omitted. */
  hitTier?: HitTier;
  /** Damage silhouette style (`'throw' | 'blast' | 'zap'`). */
  hitKind?: HitKind;
  /** Physical mass inertia class (`'nimble' | 'standard' | 'heavy' | 'boss'`). */
  massClass?: MassClass;
  /** Enemy tier (`1..4`) used for default brain-tier fallback if unregistered. */
  tier?: number;
  /** True for chapter/finale bosses. */
  isBoss?: boolean;
  /** Enable continuous breathing, standee sway, hit springs, and code-motion overlays (default `true`). */
  animate?: boolean;
  /** Lightweight mode for dense maps/badges (skips hit-physics loops when static). */
  lightweight?: boolean;
  /** In-game Effects switch off: swaps hit/defeated poses cleanly while keeping the body still. */
  quiet?: boolean;
  /** Solid-black `#121212` Silhouette Audit mode. */
  silhouette?: boolean;
  /** Optional shared UI-thread clock (seconds) owned by parent `useCreatureMotion` (0 extra frame loops). */
  externalClockSec?: SharedValue<number>;
  /** Optional callback fired whenever the resolved visible pose changes. */
  onPoseChange?: (pose: AlienPoseKey) => void;
  testID?: string;
}

/**
 * Resolves the concrete image source for `pose` with graceful fallback:
 * - Returns `assets[pose]` when present.
 * - Falls back to `assets.idle` when a pose hasn't been generated yet.
 * - Returns `null` when no WebP exists for this slug (activates papercraft SVG fallback).
 */
export function resolveAlienPoseSource(
  assets: PartialAlienPoseAssets | null | undefined,
  pose: AlienPoseKey
): { source: ImageSourcePropType | null; usedFallbackIdle: boolean } {
  if (!assets) return { source: null, usedFallbackIdle: false };
  const exact = assets[pose];
  if (exact) return { source: exact, usedFallbackIdle: false };
  if (assets.idle) return { source: assets.idle, usedFallbackIdle: pose !== 'idle' };
  if (pose === 'closeup' && assets.closeup) return { source: assets.closeup, usedFallbackIdle: false };
  return { source: null, usedFallbackIdle: false };
}

/** Resolves baseline non-hit pose (`closeup` -> `defeated` -> `idle`). */
export function resolveAlienBaselinePose(params: {
  variant: AlienStandeeVariant;
  isDefeated: boolean;
}): AlienPoseKey {
  if (params.variant === 'closeup') return 'closeup';
  if (params.isDefeated) return 'defeated';
  return 'idle';
}

/** Checks whether enemy state represents a defeated / knocked-out alien. */
export function isAlienDefeatedState(params: {
  hp?: number;
  healthState?: EnemyHealthState;
  mood?: EnemyAmbientMood;
  activeReaction?: EnemyReactionType | null;
}): boolean {
  if (params.activeReaction === 'regen') return false;
  if (params.hp !== undefined && params.hp <= 0) return true;
  if (params.healthState === 'knocked_out') return true;
  if (params.mood === 'defeat') return true;
  return false;
}

/** Builds a 1-frame snap + decaying hitstop micro-vibration + spring recovery sequence. */
function buildStandeeHitVibration(
  center: number,
  amp: number,
  holdMs: number,
  rest: number,
  spring: SpringSpec,
  sign: 1 | -1 = 1
) {
  const snap = { duration: HIT.snapMs, easing: EASE.enter };
  const steps = Math.max(2, Math.floor(holdMs / HIT.vibStepMs));
  const offsets = geometricShakeKeyframes(amp, steps, HIT.vibDecay, sign);
  const vibSteps = [];
  let usedMs = 0;
  for (let i = 0; i < steps; i++) {
    const duration =
      i === steps - 1 ? Math.max(HIT.vibStepMs, holdMs - usedMs) : HIT.vibStepMs;
    usedMs += duration;
    vibSteps.push(
      withTiming(center + offsets[i], {
        duration,
        easing: i === 0 ? EASE.enter : EASE.linear,
      })
    );
  }
  return withSequence(withTiming(center, snap), ...vibSteps, withSpring(rest, spring));
}

/* -------------------------------------------------------------------------- */
/* Graceful Die-Cut Papercraft Alien Placeholder (when WebP not generated yet) */
/* -------------------------------------------------------------------------- */

const ALIEN_BODY_PALETTES: readonly { body: string; dome: string; accent: string }[] = [
  { body: '#86EFAC', dome: '#BAE6FD', accent: '#F472B6' }, // Mint scout
  { body: '#C4B5FD', dome: '#FBCFE8', accent: '#38BDF8' }, // Lavender jammer
  { body: '#67E8F9', dome: '#FDE68A', accent: '#A855F7' }, // Cyan saucer
  { body: '#FDBA74', dome: '#DDD6FE', accent: '#EC4899' }, // Coral psychic
  { body: '#A78BFA', dome: '#F9A8D4', accent: '#FACC15' }, // Cosmic brain-lord
];

const AlienFallbackStandeeSvg: React.FC<{
  slug: string;
  pose: AlienPoseKey;
  brainTier: AlienBrainTier;
  size: number;
  silhouette: boolean;
}> = memo(function AlienFallbackStandeeSvg({ slug, pose, brainTier, size, silhouette }) {
  const paletteIdx = seedFromKey(slug) % ALIEN_BODY_PALETTES.length;
  const pal = ALIEN_BODY_PALETTES[paletteIdx];
  const fillBody = silhouette ? SILHOUETTE_INK : pal.body;
  const fillDome = silhouette ? SILHOUETTE_INK : pal.dome;
  const fillAccent = silhouette ? SILHOUETTE_INK : pal.accent;
  const strokeCol = silhouette ? SILHOUETTE_INK : INK;
  const paperRim = silhouette ? 'none' : '#FFFFFF';

  // Brain-scale progression visually scales the alien's head/dome from tier 1 (tiny pea-brain) to tier 5 (mega cranium)
  const headRx = 14 + brainTier * 3.2;
  const headRy = 11 + brainTier * 3.0;
  const headCy = pose === 'closeup' ? 50 : 44 - brainTier * 1.4;
  const eyeY = headCy + (pose === 'closeup' ? 4 : 3);
  const viewBox = pose === 'closeup' ? '14 14 72 72' : '0 0 100 100';

  return (
    <View testID="alien-standee-fallback" style={[styles.artFrame, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox={viewBox}>
        {/* Die-cut crisp white cardstock border */}
        {!silhouette && (
          <G>
            {pose !== 'closeup' && (
              <Ellipse cx={50} cy={72} rx={22} ry={17} fill={paperRim} stroke={paperRim} strokeWidth={7} />
            )}
            <Ellipse
              cx={50}
              cy={headCy}
              rx={headRx + 3.5}
              ry={headRy + 3.5}
              fill={paperRim}
              stroke={paperRim}
              strokeWidth={4}
            />
          </G>
        )}

        {/* Antennae */}
        <Line x1={38} y1={headCy - headRy + 4} x2={31} y2={headCy - headRy - 8} stroke={strokeCol} strokeWidth={2.8} strokeLinecap="round" />
        <Circle cx={30} cy={headCy - headRy - 9} r={3.6} fill={fillAccent} stroke={strokeCol} strokeWidth={2} />
        <Line x1={62} y1={headCy - headRy + 4} x2={69} y2={headCy - headRy - 8} stroke={strokeCol} strokeWidth={2.8} strokeLinecap="round" />
        <Circle cx={70} cy={headCy - headRy - 9} r={3.6} fill={fillAccent} stroke={strokeCol} strokeWidth={2} />

        {/* Lower body (hidden in tight closeup mugshot) */}
        {pose !== 'closeup' && (
          <G>
            <Ellipse cx={50} cy={72} rx={19} ry={14.5} fill={fillBody} stroke={strokeCol} strokeWidth={2.8} />
            {/* Tiny alien feet */}
            <Ellipse cx={40} cy={85} rx={6.5} ry={4} fill={fillAccent} stroke={strokeCol} strokeWidth={2.4} />
            <Ellipse cx={60} cy={85} rx={6.5} ry={4} fill={fillAccent} stroke={strokeCol} strokeWidth={2.4} />
          </G>
        )}

        {/* Brain dome / cranium scaled by brainTier (1..5) */}
        <Ellipse cx={50} cy={headCy} rx={headRx} ry={headRy} fill={fillBody} stroke={strokeCol} strokeWidth={2.8} />

        {/* Translucent glass brain cap for Tier 2+ */}
        {brainTier >= 2 && !silhouette && (
          <G>
            <Path
              d={`M ${50 - headRx * 0.72} ${headCy - 2} A ${headRx * 0.72} ${headRy * 0.78} 0 0 1 ${50 + headRx * 0.72} ${headCy - 2} Z`}
              fill={fillDome}
              fillOpacity={0.72}
              stroke={strokeCol}
              strokeWidth={1.8}
            />
            {/* Playful pink brain squiggle inside glass dome */}
            <Path
              d={`M ${50 - brainTier * 2.2} ${headCy - headRy * 0.35} Q 50 ${headCy - headRy * 0.72} ${50 + brainTier * 2.2} ${headCy - headRy * 0.35}`}
              fill="none"
              stroke="#F472B6"
              strokeWidth={2.6}
              strokeLinecap="round"
            />
          </G>
        )}

        {/* Pose-reactive alien face expressions (hidden in solid silhouette) */}
        {!silhouette && (
          <G>
            {pose === 'defeated' ? (
              <G>
                {/* X_X knocked-out eyes */}
                <Line x1={38} y1={eyeY - 4} x2={45} y2={eyeY + 3} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
                <Line x1={45} y1={eyeY - 4} x2={38} y2={eyeY + 3} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
                <Line x1={55} y1={eyeY - 4} x2={62} y2={eyeY + 3} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
                <Line x1={62} y1={eyeY - 4} x2={55} y2={eyeY + 3} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
                <Path d={`M 44 ${eyeY + 10} Q 50 ${eyeY + 6} 56 ${eyeY + 10}`} fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
              </G>
            ) : pose === 'hit_heavy' ? (
              <G>
                {/* Giant shocked cartoon eyes + jaw-drop + comic impact star */}
                <Circle cx={41} cy={eyeY} r={6.4} fill="#FFFFFF" stroke={INK} strokeWidth={2.4} />
                <Circle cx={59} cy={eyeY} r={6.4} fill="#FFFFFF" stroke={INK} strokeWidth={2.4} />
                <Circle cx={41} cy={eyeY} r={2} fill={INK} />
                <Circle cx={59} cy={eyeY} r={2} fill={INK} />
                <Ellipse cx={50} cy={eyeY + 11} rx={6.5} ry={5.5} fill="#EF4444" stroke={INK} strokeWidth={2.2} />
                <Polygon
                  points="80,18 82.4,23.5 88,24 83.6,27.8 85,33.5 80,30.2 75,33.5 76.4,27.8 72,24 77.6,23.5"
                  fill="#FACC15"
                  stroke={INK}
                  strokeWidth={1.6}
                />
              </G>
            ) : pose === 'hit_medium' ? (
              <G>
                {/* Funny crossed/jolt eyes + wavy mouth */}
                <Circle cx={41} cy={eyeY} r={5.4} fill="#FFFFFF" stroke={INK} strokeWidth={2.3} />
                <Circle cx={59} cy={eyeY} r={5.4} fill="#FFFFFF" stroke={INK} strokeWidth={2.3} />
                <Circle cx={43.5} cy={eyeY + 1} r={2.3} fill={INK} />
                <Circle cx={56.5} cy={eyeY - 1} r={2.3} fill={INK} />
                <Path
                  d={`M 41 ${eyeY + 10} Q 45 ${eyeY + 7} 50 ${eyeY + 10} T 59 ${eyeY + 10}`}
                  fill="none"
                  stroke={INK}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
              </G>
            ) : pose === 'hit_light' ? (
              <G>
                {/* Annoyed rattled >_< flinch */}
                <Path d={`M 37 ${eyeY - 3} L 45 ${eyeY + 1} L 37 ${eyeY + 4}`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                <Path d={`M 63 ${eyeY - 3} L 55 ${eyeY + 1} L 63 ${eyeY + 4}`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                <Rect x={44} y={eyeY + 8} width={12} height={4} rx={2} fill="#FFFFFF" stroke={INK} strokeWidth={1.8} />
              </G>
            ) : (
              <G>
                {/* Playful alien eyes (idle / closeup) */}
                <Circle cx={41} cy={eyeY} r={5.6} fill="#FFFFFF" stroke={INK} strokeWidth={2.3} />
                <Circle cx={59} cy={eyeY} r={5.6} fill="#FFFFFF" stroke={INK} strokeWidth={2.3} />
                <Circle cx={40} cy={eyeY} r={2.6} fill={INK} />
                <Circle cx={58} cy={eyeY} r={2.6} fill={INK} />
                <Circle cx={38.8} cy={eyeY - 1.4} r={1.1} fill="#FFFFFF" />
                <Circle cx={56.8} cy={eyeY - 1.4} r={1.1} fill="#FFFFFF" />
                <Path d={`M 43 ${eyeY + 9} Q 50 ${eyeY + 14} 57 ${eyeY + 9}`} fill="none" stroke={INK} strokeWidth={2.3} strokeLinecap="round" />
              </G>
            )}
          </G>
        )}
      </Svg>
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/* Static Zero-Hook Fast Path (map nodes, grid cards, animate=false)          */
/* -------------------------------------------------------------------------- */

const StaticAlienStandeeArt: React.FC<{
  slug: string;
  pose: AlienPoseKey;
  variant: AlienStandeeVariant;
  size: number;
  assets: PartialAlienPoseAssets | null;
  profile: AlienVisualProfile;
  layers: readonly AlienCodeMotionEffect[];
  isDefeated: boolean;
  silhouette: boolean;
  enemyName: string;
  testID?: string;
}> = memo(function StaticAlienStandeeArt({
  slug,
  pose,
  variant,
  size,
  assets,
  profile,
  layers,
  isDefeated,
  silhouette,
  enemyName,
  testID,
}) {
  const { source, usedFallbackIdle } = resolveAlienPoseSource(assets, pose);
  const displayScale = profile.displayScale ?? 1;
  const displayOffsetY = (profile.displayOffsetY ?? 0) * size;
  const closeupFallbackZoom = variant === 'closeup' && usedFallbackIdle ? 1.24 : 1;
  const combinedScale = displayScale * closeupFallbackZoom;
  const webSilStyle =
    silhouette && Platform.OS === 'web'
      ? ({ filter: 'brightness(0)' } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      testID={testID ?? 'alien-standee-rig'}
      accessibilityRole="image"
      accessibilityLabel={`${enemyName} (${pose})`}
      style={[
        styles.root,
        { width: size, height: size },
        variant === 'closeup' && styles.closeupCrop,
      ]}
    >
      <AlienCodeMotionLayer
        layer="back"
        effects={layers}
        size={size}
        seedKey={slug}
        accentColor={profile.accentColor}
        secondaryColor={profile.secondaryColor}
        defeated={isDefeated}
        closeup={variant === 'closeup'}
        animate={false}
        silhouette={silhouette}
      />

      <View
        testID={`alien-pose-${pose}`}
        style={[
          styles.artFrame,
          {
            width: size,
            height: size,
            transform: [
              { translateY: displayOffsetY + (closeupFallbackZoom > 1 ? size * 0.08 : 0) },
              { scale: combinedScale },
            ],
          },
          webSilStyle,
        ]}
      >
        {source ? (
          <Nb3Image
            testID="alien-standee-image"
            source={source}
            resizeMode={variant === 'closeup' ? 'cover' : 'contain'}
            style={{ width: size, height: size }}
            accessibilityLabel={`${enemyName} ${pose}`}
          />
        ) : (
          <AlienFallbackStandeeSvg
            slug={slug}
            pose={pose}
            brainTier={profile.brainTier ?? 1}
            size={size}
            silhouette={silhouette}
          />
        )}
      </View>

      <AlienCodeMotionLayer
        layer="front"
        effects={layers}
        size={size}
        seedKey={slug}
        accentColor={profile.accentColor}
        secondaryColor={profile.secondaryColor}
        defeated={isDefeated}
        closeup={variant === 'closeup'}
        animate={false}
        silhouette={silhouette}
      />
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/* Standalone Clock Driver (mounted only when live & not borrowing a clock)   */
/* -------------------------------------------------------------------------- */

const AlienStandeeClockDriver: React.FC<{
  clockSec: SharedValue<number>;
  active: boolean;
}> = memo(function AlienStandeeClockDriver({ clockSec, active }) {
  useGuardedFrameCallback(
    (frameInfo) => {
      'worklet';
      const rawDt = frameInfo.timeSincePreviousFrame;
      const dtSec = rawDt && rawDt > 0 ? (rawDt > 50 ? 0.05 : rawDt * 0.001) : 0.016;
      clockSec.value += dtSec;
    },
    active,
    'AlienStandeeRig'
  );
  return null;
});

/* -------------------------------------------------------------------------- */
/* Live Physical Paper-Standee Rig (3-tier hit state machine + spring body)   */
/* -------------------------------------------------------------------------- */

const LiveAlienStandeeRig: React.FC<{
  slug: string;
  enemyName: string;
  size: number;
  variant: AlienStandeeVariant;
  assets: PartialAlienPoseAssets | null;
  profile: AlienVisualProfile;
  layers: readonly AlienCodeMotionEffect[];
  isDefeated: boolean;
  mood: EnemyAmbientMood;
  activeReaction: EnemyReactionType | null;
  reactionKey: number;
  lastHitDamage: number | null;
  hitReactionNonce: number;
  isFollowUpHit: boolean;
  hitTier?: HitTier;
  hitKind: HitKind;
  massClass: MassClass;
  animate: boolean;
  lightweight: boolean;
  quiet: boolean;
  silhouette: boolean;
  externalClockSec?: SharedValue<number>;
  onPoseChange?: (pose: AlienPoseKey) => void;
  testID?: string;
}> = memo(function LiveAlienStandeeRig({
  slug,
  enemyName,
  size,
  variant,
  assets,
  profile,
  layers,
  isDefeated,
  mood,
  activeReaction,
  reactionKey,
  lastHitDamage,
  hitReactionNonce,
  isFollowUpHit,
  hitTier,
  hitKind,
  massClass,
  animate,
  lightweight,
  quiet,
  silhouette,
  externalClockSec,
  onPoseChange,
  testID,
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const shouldAnimate = animate && !reducedMotion && appActive && !silhouette;
  const shouldMoveBody = shouldAnimate && !quiet;

  // Proactively pre-decode all 6 poses so frame-1 hit image swaps never flicker
  useEffect(() => {
    if (!lightweight && assets) {
      void prefetchAlienEnemyAssets(slug);
    }
  }, [slug, lightweight, assets]);

  // 3-tier hit pose state machine: idle -> hit_light / hit_medium / hit_heavy -> idle (or immediate defeated)
  const [activeHitPose, setActiveHitPose] = useState<AlienHitPoseKey | null>(null);
  const activeHitTierRef = useRef<AlienDamageTier | null>(null);
  const hitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHitTriggerSigRef = useRef<string>('init');
  const lastNonHitReactionKeyRef = useRef<number>(0);

  // Physical standee spring impulse channels (anchored at cardstock foot fold crease)
  const seedPhase = useMemo(() => (seedFromKey(slug) % 628) / 100, [slug]);
  const localClockSec = useSharedValue(seedPhase);
  const bodyTx = useSharedValue(0);
  const bodyTy = useSharedValue(0);
  const bodyRotate = useSharedValue(0);
  const squashY = useSharedValue(1);
  const defeatSlump = useSharedValue(isDefeated && variant === 'full' ? 1 : 0);

  const ownsClock = externalClockSec === undefined;
  const shouldRunClockLoop = ownsClock && shouldAnimate && !lightweight;

  const clockSec = externalClockSec ?? localClockSec;

  // Cleanup timers & springs on unmount
  useEffect(() => {
    return () => {
      if (hitTimerRef.current) {
        clearTimeout(hitTimerRef.current);
        hitTimerRef.current = null;
      }
      cancelAnimation(bodyTx);
      cancelAnimation(bodyTy);
      cancelAnimation(bodyRotate);
      cancelAnimation(squashY);
      cancelAnimation(defeatSlump);
    };
  }, [bodyTx, bodyTy, bodyRotate, squashY, defeatSlump]);

  // Lethal defeat transition: immediately drop into funny slumped wobble & cancel any pending hit flash
  const prevDefeatedRef = useRef(isDefeated);
  useEffect(() => {
    const wasDefeated = prevDefeatedRef.current;
    prevDefeatedRef.current = isDefeated;

    if (isDefeated) {
      if (hitTimerRef.current) {
        clearTimeout(hitTimerRef.current);
        hitTimerRef.current = null;
      }
      activeHitTierRef.current = null;
      setActiveHitPose(null);

      if (variant === 'full') {
        if (!shouldMoveBody || wasDefeated) {
          defeatSlump.value = 1;
        } else {
          defeatSlump.value = 0;
          defeatSlump.value = withDelay(
            HIT.holdMs,
            withSpring(1, massClass === 'boss' ? SPRING.boss : SPRING.playful)
          );
        }
      }
    } else if (wasDefeated) {
      cancelAnimation(defeatSlump);
      defeatSlump.value = withTiming(0, { duration: MS.quick, easing: EASE.ui });
    }
  }, [isDefeated, variant, shouldMoveBody, massClass, defeatSlump]);

  // 3-Tier Hit-Reaction Trigger (1–50 -> hit_light, 51–199 -> hit_medium, 200+ -> hit_heavy)
  const isReactionHit = activeReaction === 'pain' || activeReaction === 'crit_pain';
  const hitTriggerSig =
    hitReactionNonce > 0
      ? `nonce:${hitReactionNonce}`
      : isReactionHit && reactionKey > 0
        ? `rx:${reactionKey}`
        : null;

  useEffect(() => {
    if (!hitTriggerSig || hitTriggerSig === lastHitTriggerSigRef.current) return;
    lastHitTriggerSigRef.current = hitTriggerSig;

    // On lethal hit, skip transient hit pose and transition straight to defeated!
    if (isDefeated || variant === 'closeup') {
      return;
    }

    const incomingTier: AlienDamageTier =
      typeof lastHitDamage === 'number' && Number.isFinite(lastHitDamage) && lastHitDamage > 0
        ? getAlienHitTier(lastHitDamage)
        : alienHitTierFromLegacyHitTier(hitTier, activeReaction === 'crit_pain');

    const currentTier = activeHitTierRef.current;
    const preserveStrongerLeadPose =
      isFollowUpHit &&
      currentTier !== null &&
      ALIEN_DAMAGE_TIER_RANK[incomingTier] < ALIEN_DAMAGE_TIER_RANK[currentTier];

    if (!preserveStrongerLeadPose) {
      const nextPose = alienHitPoseForTier(incomingTier);
      activeHitTierRef.current = incomingTier;
      setActiveHitPose(nextPose);

      if (hitTimerRef.current) {
        clearTimeout(hitTimerRef.current);
      }
      hitTimerRef.current = setTimeout(() => {
        hitTimerRef.current = null;
        activeHitTierRef.current = null;
        setActiveHitPose(null);
      }, ALIEN_HIT_HOLD_MS[incomingTier]);
    }

    // Physical paper-standee spring impulse scaled cleanly by damage tier & mass class
    if (!shouldMoveBody) return;

    const impulse = ALIEN_HIT_IMPULSE[incomingTier];
    const mass = MASS_CLASS[massClass];
    const isBossMass = massClass === 'boss';
    const recoilPx = Math.max(4, size * impulse.recoilXRatio * mass.recoilMult);
    const vibAmp = Math.max(1.5, size * impulse.vibAmpRatio * (isBossMass ? 0.8 : 1));
    const holdMs = isBossMass
      ? Math.min(HIT.maxHoldMs, Math.round(impulse.hitstopMs * 1.15))
      : impulse.hitstopMs;
    const recoverSpring: SpringSpec = isBossMass ? SPRING.boss : SPRING[impulse.spring];
    const settleSpring: SpringSpec = isBossMass ? SPRING.boss : SPRING.settle;
    const snap = { duration: HIT.snapMs, easing: EASE.enter };

    if (hitKind === 'zap') {
      const buzzAmp = Math.max(2.5, size * (impulse.vibAmpRatio + 0.03) * mass.recoilMult);
      bodyTx.value = buildStandeeHitVibration(recoilPx * 0.35, buzzAmp, holdMs, 0, SPRING.snappy, 1);
      bodyTy.value = withSpring(0, SPRING.snappy);
      squashY.value = withSequence(
        withTiming(HIT.zapStretchY, snap),
        withDelay(holdMs, withSpring(1, SPRING.snappy))
      );
      bodyRotate.value = buildStandeeHitVibration(0, HIT.zapTiltDeg * 1.4, holdMs, 0, SPRING.snappy, -1);
    } else {
      const liftMultiplier = hitKind === 'blast' ? 1.45 : 1;
      const liftY = size * impulse.liftYRatio * liftMultiplier * (isBossMass ? 0.65 : 1);
      const tilt = impulse.tiltDeg * (isBossMass ? 0.72 : 1) * (hitKind === 'blast' ? 1.15 : 1);

      bodyTx.value = buildStandeeHitVibration(recoilPx, vibAmp, holdMs, 0, settleSpring, 1);
      bodyTy.value =
        liftY < -0.5
          ? withSequence(withTiming(liftY, snap), withDelay(holdMs, withSpring(0, recoverSpring)))
          : withSpring(0, settleSpring);
      squashY.value = withSequence(
        withTiming(impulse.squashY, snap),
        withDelay(holdMs, withSpring(1, recoverSpring))
      );
      bodyRotate.value = withSequence(
        withTiming(tilt, snap),
        withDelay(holdMs, withSpring(0, recoverSpring))
      );
    }
  }, [
    hitTriggerSig,
    isDefeated,
    variant,
    lastHitDamage,
    hitTier,
    activeReaction,
    isFollowUpHit,
    shouldMoveBody,
    massClass,
    size,
    hitKind,
    bodyTx,
    bodyTy,
    squashY,
    bodyRotate,
  ]);

  // Non-hit standee acting reactions (windup/attack lunge, taunt, poke, rage_spin, regen, entrance)
  useEffect(() => {
    if (
      !activeReaction ||
      activeReaction === 'pain' ||
      activeReaction === 'crit_pain' ||
      reactionKey <= 0 ||
      reactionKey === lastNonHitReactionKeyRef.current ||
      !shouldMoveBody ||
      isDefeated ||
      variant === 'closeup'
    ) {
      return;
    }
    lastNonHitReactionKeyRef.current = reactionKey;

    const mass = MASS_CLASS[massClass];
    const isBossMass = massClass === 'boss';
    const settleSpring: SpringSpec = isBossMass ? SPRING.boss : SPRING[mass.spring];
    const recoilPx = Math.max(5, size * 0.13);
    const jumpPx = Math.max(6, size * 0.15);

    switch (activeReaction) {
      case 'attack': {
        const { windMs, coilHoldMs, strikeMs, apexHoldMs } = getEnemyAttackTimings(massClass);
        const wind = { duration: windMs, easing: EASE.enter };
        const lunge = { duration: strikeMs, easing: EASE.enter };
        bodyTx.value = withSequence(
          withTiming(recoilPx * 0.65, wind),
          withDelay(coilHoldMs, withTiming(-recoilPx * 1.45, lunge)),
          withDelay(apexHoldMs, withSpring(0, settleSpring))
        );
        bodyRotate.value = withSequence(
          withTiming(ENEMY_ATTACK.windRotateDeg * 0.85, wind),
          withDelay(coilHoldMs, withTiming(ENEMY_ATTACK.strikeRotateDeg * 0.85, lunge)),
          withDelay(apexHoldMs, withSpring(0, settleSpring))
        );
        squashY.value = withSequence(
          withTiming(0.86, wind),
          withDelay(coilHoldMs, withTiming(1.15, lunge)),
          withDelay(apexHoldMs, withSpring(1, settleSpring))
        );
        break;
      }
      case 'taunt': {
        const tm = mass.timeMult;
        bodyTy.value = withSequence(
          withTiming(-jumpPx * 0.65, { duration: Math.round(CREATURE_FX.tauntRiseMs * tm), easing: EASE.enter }),
          withTiming(0, { duration: Math.round(CREATURE_FX.tauntStepMs * tm), easing: EASE.impact }),
          withTiming(-jumpPx * 0.4, { duration: Math.round(CREATURE_FX.pokeFollowMs * tm), easing: EASE.enter }),
          withSpring(0, SPRING.playful)
        );
        bodyRotate.value = withSequence(
          withTiming(-9, { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui }),
          withTiming(9, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.ui }),
          withSpring(0, SPRING.playful)
        );
        squashY.value = withSequence(
          withTiming(0.88, { duration: CREATURE_FX.tauntDipMs, easing: EASE.enter }),
          withTiming(1.12, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.enter }),
          withSpring(1, SPRING.playful)
        );
        break;
      }
      case 'poke': {
        squashY.value = withSequence(
          withTiming(0.85, { duration: CREATURE_FX.pokeStepMs, easing: EASE.enter }),
          withTiming(1.1, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.enter }),
          withSpring(1, SPRING.playful)
        );
        bodyRotate.value = withSequence(
          withTiming(8, { duration: CREATURE_FX.pokeStepMs, easing: EASE.ui }),
          withTiming(-7, { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui }),
          withSpring(0, SPRING.lively)
        );
        break;
      }
      case 'rage_spin': {
        bodyRotate.value = 0;
        bodyRotate.value = withSequence(
          withTiming(16, { duration: CREATURE_FX.pokeStepMs, easing: EASE.anticipate }),
          withTiming(-374, { duration: CREATURE_FX.spinMs, easing: EASE.enter }),
          withSpring(-360, isBossMass ? SPRING.boss : SPRING.playful)
        );
        bodyTy.value = withSequence(
          withTiming(-jumpPx * 0.9, { duration: MS.move, easing: EASE.enter }),
          withSpring(0, isBossMass ? SPRING.boss : SPRING.playful)
        );
        break;
      }
      case 'regen': {
        const tm = mass.timeMult;
        bodyTy.value = withSequence(
          withTiming(size * ENEMY_REGEN.dipTyRatio, { duration: Math.round(ENEMY_REGEN.dipMs * tm), easing: EASE.enter }),
          withDelay(
            Math.round(ENEMY_REGEN.dipHoldMs * tm),
            withTiming(-jumpPx * 0.65, { duration: Math.round(ENEMY_REGEN.swellMs * tm), easing: EASE.enterSoft })
          ),
          withDelay(Math.round(ENEMY_REGEN.apexHoldMs * tm), withSpring(0, settleSpring))
        );
        squashY.value = withSequence(
          withTiming(ENEMY_REGEN.dipScaleY, { duration: Math.round(ENEMY_REGEN.dipMs * tm), easing: EASE.enter }),
          withDelay(
            Math.round(ENEMY_REGEN.dipHoldMs * tm),
            withTiming(ENEMY_REGEN.swellScaleY, { duration: Math.round(ENEMY_REGEN.swellMs * tm), easing: EASE.enterSoft })
          ),
          withDelay(Math.round(ENEMY_REGEN.apexHoldMs * tm), withSpring(1, settleSpring))
        );
        break;
      }
      case 'entrance': {
        const dropMs = Math.round(CREATURE_FX.entranceDropMs * mass.timeMult);
        bodyTy.value = withSequence(
          withTiming(-jumpPx * 0.85, { duration: 0 }),
          withTiming(size * 0.04, { duration: dropMs, easing: EASE.impact }),
          withSpring(0, settleSpring)
        );
        squashY.value = withSequence(
          withTiming(1.12, { duration: Math.round(dropMs * 0.65), easing: EASE.ui }),
          withTiming(0.84, { duration: Math.max(32, Math.round(dropMs * 0.35)), easing: EASE.impact }),
          withSpring(1, settleSpring)
        );
        break;
      }
    }
  }, [
    activeReaction,
    reactionKey,
    shouldMoveBody,
    isDefeated,
    variant,
    massClass,
    size,
    bodyTx,
    bodyTy,
    bodyRotate,
    squashY,
  ]);

  const resolvedPose: AlienPoseKey =
    variant === 'closeup'
      ? 'closeup'
      : isDefeated
        ? 'defeated'
        : activeHitPose ?? 'idle';

  const onPoseChangeRef = useRef(onPoseChange);
  onPoseChangeRef.current = onPoseChange;
  useEffect(() => {
    onPoseChangeRef.current?.(resolvedPose);
  }, [resolvedPose]);

  const { source, usedFallbackIdle } = resolveAlienPoseSource(assets, resolvedPose);
  const displayScale = profile.displayScale ?? 1;
  const displayOffsetY = (profile.displayOffsetY ?? 0) * size;
  const closeupFallbackZoom = variant === 'closeup' && usedFallbackIdle ? 1.24 : 1;
  const baseScale = displayScale * closeupFallbackZoom;
  const isHovering = Boolean(profile.hover || layers.includes('ufo_hover_beam'));
  const footAnchorY = size * 0.42;
  const breathRate =
    mood === 'enraged' || mood === 'cornered'
      ? 3.1
      : mood === 'sleepy'
        ? 1.25
        : massClass === 'boss'
          ? 1.75
          : 2.25;
  const breathAmp =
    variant === 'closeup'
      ? 0.014
      : Math.min(IDLE_LOOP.creatureBreathMax, massClass === 'boss' ? 0.032 : 0.026);
  const swayDegAmp = variant === 'closeup' ? 0.9 : massClass === 'boss' ? 1.6 : 2.3;
  const runIdleBreath = shouldAnimate && !lightweight && !isDefeated ? 1 : 0;

  const standeeMotionStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const breathWave = runIdleBreath === 1 ? Math.sin(t * breathRate) * breathAmp : 0;
    const swayWave =
      runIdleBreath === 1
        ? Math.sin(t * breathRate * IDLE_LOOP.goldenSwayRatio) * swayDegAmp
        : 0;
    const hoverY =
      runIdleBreath === 1 && isHovering && variant === 'full'
        ? -size * 0.03 + Math.sin(t * 2.15) * size * 0.032
        : 0;

    const slump = defeatSlump.value;
    const rawSy = squashY.value * (1 + breathWave) * (1 - slump * 0.12);
    const clampedSy = rawSy < 0.68 ? 0.68 : rawSy > 1.32 ? 1.32 : rawSy;
    const clampedSx = (1 / clampedSy) * (1 + slump * 0.04);

    const tx = bodyTx.value + slump * size * 0.03;
    const ty =
      displayOffsetY +
      (closeupFallbackZoom > 1 ? size * 0.08 : 0) +
      bodyTy.value +
      hoverY +
      slump * size * 0.068;
    const rotDeg = bodyRotate.value + swayWave + slump * 11.5;

    return {
      transform: [
        { translateX: tx },
        { translateY: ty + footAnchorY },
        { rotate: `${rotDeg}deg` },
        { scaleX: clampedSx * baseScale },
        { scaleY: clampedSy * baseScale },
        { translateY: -footAnchorY },
      ],
    };
  });

  const webSilStyle =
    silhouette && Platform.OS === 'web'
      ? ({ filter: 'brightness(0)' } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      testID={testID ?? 'alien-standee-rig'}
      accessibilityRole="image"
      accessibilityLabel={`${enemyName} (${resolvedPose})`}
      style={[
        styles.root,
        { width: size, height: size },
        variant === 'closeup' && styles.closeupCrop,
      ]}
    >
      {ownsClock && !lightweight ? (
        <AlienStandeeClockDriver clockSec={localClockSec} active={shouldRunClockLoop} />
      ) : null}
      <AlienCodeMotionLayer
        layer="back"
        effects={layers}
        size={size}
        seedKey={slug}
        accentColor={profile.accentColor}
        secondaryColor={profile.secondaryColor}
        defeated={isDefeated}
        closeup={variant === 'closeup'}
        animate={shouldAnimate && !lightweight}
        silhouette={silhouette}
        clockSec={clockSec}
      />

      <Animated.View
        testID={`alien-pose-${resolvedPose}`}
        style={[styles.artFrame, { width: size, height: size }, standeeMotionStyle, webSilStyle]}
      >
        {source ? (
          <Nb3Image
            testID="alien-standee-image"
            source={source}
            resizeMode={variant === 'closeup' ? 'cover' : 'contain'}
            style={{ width: size, height: size }}
            accessibilityLabel={`${enemyName} ${resolvedPose}`}
          />
        ) : (
          <AlienFallbackStandeeSvg
            slug={slug}
            pose={resolvedPose}
            brainTier={profile.brainTier ?? 1}
            size={size}
            silhouette={silhouette}
          />
        )}
      </Animated.View>

      <AlienCodeMotionLayer
        layer="front"
        effects={layers}
        size={size}
        seedKey={slug}
        accentColor={profile.accentColor}
        secondaryColor={profile.secondaryColor}
        defeated={isDefeated}
        closeup={variant === 'closeup'}
        animate={shouldAnimate && !lightweight}
        silhouette={silhouette}
        clockSec={clockSec}
      />
    </View>
  );
});

/**
 * Physical Papercraft Alien Standee Renderer:
 * - Renders static die-cut WebP poses (`idle`, `closeup`, `hit_light`, `hit_medium`, `hit_heavy`, `defeated`)
 *   with graceful papercraft SVG fallback when an alien slug hasn't been art-generated yet.
 * - Drives a 3-tier damage hit-reaction state machine (`1–50` light, `51–199` medium, `200+` heavy, lethal -> `defeated`)
 *   paired with cardstock-hinged spring recoil, squash-stretch, tilt, and funny slumped defeat wobble.
 * - Composes lightweight GPU-composited back & front `AlienCodeMotionLayer` overlays.
 * - Uses a zero-Reanimated-hook static fast path when `lightweight && !animate`.
 */
export const AlienStandeeRig: React.FC<AlienStandeeRigProps> = memo(function AlienStandeeRig({
  slug: slugProp,
  enemyName = 'Alien Invader',
  size,
  variant = 'full',
  assets: assetsOverride,
  profile: profileOverride,
  codeMotionLayers,
  hp,
  healthState,
  mood = 'idle',
  activeReaction = null,
  reactionKey = 0,
  lastHitDamage = null,
  hitReactionNonce = 0,
  isFollowUpHit = false,
  hitTier,
  hitKind = 'throw',
  massClass = 'standard',
  tier = 1,
  isBoss = false,
  animate = true,
  lightweight = false,
  quiet = false,
  silhouette = false,
  externalClockSec,
  onPoseChange,
  testID,
}) {
  const slug = toAlienSlug(slugProp ?? enemyName);
  const assets = assetsOverride !== undefined ? assetsOverride : getAlienPoseAssets(slug);
  const profile =
    profileOverride ?? getAlienVisualProfile(slug, tier, isBoss || massClass === 'boss');
  const layers = codeMotionLayers ?? profile.codeMotionLayers;
  const isDefeated = isAlienDefeatedState({ hp, healthState, mood, activeReaction });

  // True zero-hook fast path for lightweight map nodes, gallery thumbnails, and static portraits
  if (
    lightweight &&
    !activeReaction &&
    hitReactionNonce === 0 &&
    onPoseChange === undefined
  ) {
    const staticPose = resolveAlienBaselinePose({ variant, isDefeated });
    return (
      <StaticAlienStandeeArt
        slug={slug}
        pose={staticPose}
        variant={variant}
        size={size}
        assets={assets}
        profile={profile}
        layers={layers}
        isDefeated={isDefeated}
        silhouette={silhouette}
        enemyName={enemyName}
        testID={testID}
      />
    );
  }

  return (
    <LiveAlienStandeeRig
      slug={slug}
      enemyName={enemyName}
      size={size}
      variant={variant}
      assets={assets}
      profile={profile}
      layers={layers}
      isDefeated={isDefeated}
      mood={mood}
      activeReaction={activeReaction}
      reactionKey={reactionKey}
      lastHitDamage={lastHitDamage}
      hitReactionNonce={hitReactionNonce}
      isFollowUpHit={isFollowUpHit}
      hitTier={hitTier}
      hitKind={hitKind}
      massClass={massClass}
      animate={animate}
      lightweight={lightweight}
      quiet={quiet}
      silhouette={silhouette}
      externalClockSec={externalClockSec}
      onPoseChange={onPoseChange}
      testID={testID}
    />
  );
});

const styles = StyleSheet.create({
  root: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  closeupCrop: {
    overflow: 'hidden',
  },
  artFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
});

export default AlienStandeeRig;
