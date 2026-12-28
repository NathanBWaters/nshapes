import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type ImageSourcePropType, type ImageStyle, type ViewStyle } from 'react-native';
import Animated, {
  type AnimatedStyle, type SharedValue, cancelAnimation, useAnimatedStyle, useSharedValue,
  withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { Circle, Ellipse, G, Line, Path, Polygon, Rect, Svg } from 'react-native-svg';
import { ClockDriver, buildHitstopVibration, twoStepSpring, windStrikeSettle } from '@/components/creatures/motionHelpers';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  type EnemyAmbientMood, type EnemyHealthState, type EnemyReactionType, getEnemyAttackTimings,
} from '@/utils/enemyAnimations';
import {
  ACCESSIBLE, CREATURE_FX, EASE, ENEMY_ATTACK, ENEMY_REGEN, HIT, type HitKind, type HitTier, IDLE_LOOP,
  MASS_CLASS, MS, type MassClass, SPRING, SQUASH_TIER, type SpringSpec, reducedFadeMs, seedFromKey, stayTiming,
} from '@/utils/motion';
import { AlienCodeMotionLayer } from './AlienCodeMotionLayer';
import { getAlienPoseAssets, getAlienVisualProfile, prefetchAlienEnemyAssets, toAlienSlug } from './alienEnemyRegistry';
import {
  ALIEN_DAMAGE_TIER_RANK, ALIEN_HIT_HOLD_MS, type AlienBrainTier, type AlienCodeMotionEffect,
  type AlienDamageTier, type AlienHitPoseKey, type AlienPoseKey, type AlienStandeeVariant,
  type AlienVisualProfile, type PartialAlienPoseAssets, alienHitPoseForTier,
  alienHitTierFromLegacyHitTier, getAlienHitTier,
} from './alienEnemyTypes';

const INK = '#2C1E12';

export const ALIEN_HIT_IMPULSE: Record<
  AlienDamageTier,
  { recoilXRatio: number; liftYRatio: number; tiltDeg: number; squashY: number; hitstopMs: number; vibAmpRatio: number; spring: keyof typeof SPRING }
> = {
  light: { recoilXRatio: 0.085, liftYRatio: 0, tiltDeg: 9, squashY: 0.88, hitstopMs: HIT.holdMs, vibAmpRatio: 0.025, spring: 'snappy' },
  medium: { recoilXRatio: 0.15, liftYRatio: -0.055, tiltDeg: 17, squashY: 0.78, hitstopMs: HIT.tierHoldMs[1], vibAmpRatio: 0.045, spring: 'playful' },
  heavy: { recoilXRatio: 0.23, liftYRatio: -0.115, tiltDeg: 26, squashY: SQUASH_TIER.cartoon.squashY, hitstopMs: HIT.tierHoldMs[2], vibAmpRatio: 0.068, spring: 'loose' },
};

export interface AlienStandeeRigProps {
  slug?: string; enemyName?: string; size: number; variant?: AlienStandeeVariant;
  assets?: PartialAlienPoseAssets | null; profile?: AlienVisualProfile | null;
  codeMotionLayers?: readonly AlienCodeMotionEffect[];
  hp?: number; maxHp?: number; healthState?: EnemyHealthState; mood?: EnemyAmbientMood;
  activeReaction?: EnemyReactionType | null; reactionKey?: number;
  lastHitDamage?: number | null; hitReactionNonce?: number; isFollowUpHit?: boolean;
  hitTier?: HitTier; hitKind?: HitKind; massClass?: MassClass; tier?: number; isBoss?: boolean;
  animate?: boolean; lightweight?: boolean; quiet?: boolean; silhouette?: boolean;
  externalClockSec?: SharedValue<number>;
  externalBodyTx?: SharedValue<number>;
  externalBodyTy?: SharedValue<number>;
  externalSquashY?: SharedValue<number>;
  onPoseChange?: (pose: AlienPoseKey) => void; testID?: string;
}

export type AlienPoseFallbackKind = 'distinct' | 'idle_fallback' | 'tier_duplicate' | 'heavy_for_defeated';

/**
 * Detect when an alien asset pack reuses `idle.webp` or a sibling damage tier for `pose`
 * (e.g. partial packs like `chroma-disco`, `admiral-tentacortex`, `tunnel-bore`)
 * so `AlienStandeeRig` can layer distinct procedural hit-flash / KO visuals & stronger impulses.
 */
export function detectAlienPoseFallback(
  assets: PartialAlienPoseAssets | null | undefined,
  pose: AlienPoseKey,
): AlienPoseFallbackKind {
  if (!assets || pose === 'idle') return 'distinct';
  const target = assets[pose];
  if (!target || (assets.idle !== undefined && target === assets.idle)) return 'idle_fallback';
  if (pose === 'defeated' && assets.hit_heavy !== undefined && target === assets.hit_heavy) return 'heavy_for_defeated';
  if (
    pose === 'hit_light' &&
    ((assets.hit_medium !== undefined && target === assets.hit_medium) ||
      (assets.hit_heavy !== undefined && target === assets.hit_heavy))
  ) {
    return 'tier_duplicate';
  }
  if (pose === 'hit_medium' && assets.hit_heavy !== undefined && target === assets.hit_heavy) {
    return 'tier_duplicate';
  }
  return 'distinct';
}

export function resolveAlienPoseSource(
  assets: PartialAlienPoseAssets | null | undefined, pose: AlienPoseKey
): { source: ImageSourcePropType | null; usedFallbackIdle: boolean } {
  if (!assets) return { source: null, usedFallbackIdle: false };
  if (assets[pose]) {
    const duplicatesIdle = pose !== 'idle' && assets.idle !== undefined && assets[pose] === assets.idle;
    return { source: assets[pose]!, usedFallbackIdle: duplicatesIdle };
  }
  if (assets.idle) return { source: assets.idle, usedFallbackIdle: pose !== 'idle' };
  if (pose === 'closeup' && assets.closeup) return { source: assets.closeup, usedFallbackIdle: false };
  return { source: null, usedFallbackIdle: false };
}

export const resolveAlienBaselinePose = (p: { variant: AlienStandeeVariant; isDefeated: boolean }): AlienPoseKey =>
  p.variant === 'closeup' ? 'closeup' : p.isDefeated ? 'defeated' : 'idle';

export const isAlienDefeatedState = (p: {
  hp?: number; healthState?: EnemyHealthState; mood?: EnemyAmbientMood; activeReaction?: EnemyReactionType | null;
}) => p.activeReaction !== 'regen' && ((p.hp !== undefined && p.hp <= 0) || p.healthState === 'knocked_out' || p.mood === 'defeat');

const PALETTES = [
  { body: '#86EFAC', dome: '#BAE6FD', accent: '#F472B6' },
  { body: '#C4B5FD', dome: '#FBCFE8', accent: '#38BDF8' },
  { body: '#67E8F9', dome: '#FDE68A', accent: '#A855F7' },
  { body: '#FDBA74', dome: '#DDD6FE', accent: '#EC4899' },
  { body: '#A78BFA', dome: '#F9A8D4', accent: '#FACC15' },
] as const;

const AlienFallbackStandeeSvg = memo(function AlienFallbackStandeeSvg({
  slug, pose, brainTier, size, silhouette,
}: { slug: string; pose: AlienPoseKey; brainTier: AlienBrainTier; size: number; silhouette: boolean }) {
  const pal = PALETTES[seedFromKey(slug) % PALETTES.length];
  const fillBody = silhouette ? SILHOUETTE_INK : pal.body;
  const fillDome = silhouette ? SILHOUETTE_INK : pal.dome;
  const fillAccent = silhouette ? SILHOUETTE_INK : pal.accent;
  const strokeCol = silhouette ? SILHOUETTE_INK : INK;
  const headRx = 14 + brainTier * 3.2, headRy = 11 + brainTier * 3.0;
  const headCy = pose === 'closeup' ? 50 : 44 - brainTier * 1.4;
  const eyeY = headCy + (pose === 'closeup' ? 4 : 3);

  return (
    <View testID="alien-standee-fallback" style={[styles.artFrame, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox={pose === 'closeup' ? '14 14 72 72' : '0 0 100 100'}>
        {!silhouette && (
          <G>
            {pose !== 'closeup' && <Ellipse cx={50} cy={72} rx={22} ry={17} fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={7} />}
            <Ellipse cx={50} cy={headCy} rx={headRx + 3.5} ry={headRy + 3.5} fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={4} />
          </G>
        )}
        <Line x1={38} y1={headCy - headRy + 4} x2={31} y2={headCy - headRy - 8} stroke={strokeCol} strokeWidth={2.8} strokeLinecap="round" />
        <Circle cx={30} cy={headCy - headRy - 9} r={3.6} fill={fillAccent} stroke={strokeCol} strokeWidth={2} />
        <Line x1={62} y1={headCy - headRy + 4} x2={69} y2={headCy - headRy - 8} stroke={strokeCol} strokeWidth={2.8} strokeLinecap="round" />
        <Circle cx={70} cy={headCy - headRy - 9} r={3.6} fill={fillAccent} stroke={strokeCol} strokeWidth={2} />
        {pose !== 'closeup' && (
          <G>
            <Ellipse cx={50} cy={72} rx={19} ry={14.5} fill={fillBody} stroke={strokeCol} strokeWidth={2.8} />
            <Ellipse cx={40} cy={85} rx={6.5} ry={4} fill={fillAccent} stroke={strokeCol} strokeWidth={2.4} />
            <Ellipse cx={60} cy={85} rx={6.5} ry={4} fill={fillAccent} stroke={strokeCol} strokeWidth={2.4} />
          </G>
        )}
        <Ellipse cx={50} cy={headCy} rx={headRx} ry={headRy} fill={fillBody} stroke={strokeCol} strokeWidth={2.8} />
        {brainTier >= 2 && !silhouette && (
          <G>
            <Path d={`M ${50 - headRx * 0.72} ${headCy - 2} A ${headRx * 0.72} ${headRy * 0.78} 0 0 1 ${50 + headRx * 0.72} ${headCy - 2} Z`} fill={fillDome} fillOpacity={0.72} stroke={strokeCol} strokeWidth={1.8} />
            <Path d={`M ${50 - brainTier * 2.2} ${headCy - headRy * 0.35} Q 50 ${headCy - headRy * 0.72} ${50 + brainTier * 2.2} ${headCy - headRy * 0.35}`} fill="none" stroke="#F472B6" strokeWidth={2.6} strokeLinecap="round" />
          </G>
        )}
        {!silhouette && (
          <G>
            {pose === 'defeated' ? (
              <G>
                <Line x1={38} y1={eyeY - 4} x2={45} y2={eyeY + 3} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
                <Line x1={45} y1={eyeY - 4} x2={38} y2={eyeY + 3} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
                <Line x1={55} y1={eyeY - 4} x2={62} y2={eyeY + 3} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
                <Line x1={62} y1={eyeY - 4} x2={55} y2={eyeY + 3} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
                <Path d={`M 44 ${eyeY + 10} Q 50 ${eyeY + 6} 56 ${eyeY + 10}`} fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
              </G>
            ) : pose === 'hit_heavy' ? (
              <G>
                <Circle cx={41} cy={eyeY} r={6.4} fill="#FFFFFF" stroke={INK} strokeWidth={2.4} /><Circle cx={59} cy={eyeY} r={6.4} fill="#FFFFFF" stroke={INK} strokeWidth={2.4} />
                <Circle cx={41} cy={eyeY} r={2} fill={INK} /><Circle cx={59} cy={eyeY} r={2} fill={INK} />
                <Ellipse cx={50} cy={eyeY + 11} rx={6.5} ry={5.5} fill="#EF4444" stroke={INK} strokeWidth={2.2} />
                <Polygon points="80,18 82.4,23.5 88,24 83.6,27.8 85,33.5 80,30.2 75,33.5 76.4,27.8 72,24 77.6,23.5" fill="#FACC15" stroke={INK} strokeWidth={1.6} />
              </G>
            ) : pose === 'hit_medium' ? (
              <G>
                <Circle cx={41} cy={eyeY} r={5.4} fill="#FFFFFF" stroke={INK} strokeWidth={2.3} /><Circle cx={59} cy={eyeY} r={5.4} fill="#FFFFFF" stroke={INK} strokeWidth={2.3} />
                <Circle cx={43.5} cy={eyeY + 1} r={2.3} fill={INK} /><Circle cx={56.5} cy={eyeY - 1} r={2.3} fill={INK} />
                <Path d={`M 41 ${eyeY + 10} Q 45 ${eyeY + 7} 50 ${eyeY + 10} T 59 ${eyeY + 10}`} fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
              </G>
            ) : pose === 'hit_light' ? (
              <G>
                <Path d={`M 37 ${eyeY - 3} L 45 ${eyeY + 1} L 37 ${eyeY + 4}`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                <Path d={`M 63 ${eyeY - 3} L 55 ${eyeY + 1} L 63 ${eyeY + 4}`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                <Rect x={44} y={eyeY + 8} width={12} height={4} rx={2} fill="#FFFFFF" stroke={INK} strokeWidth={1.8} />
              </G>
            ) : (
              <G>
                <Circle cx={41} cy={eyeY} r={5.6} fill="#FFFFFF" stroke={INK} strokeWidth={2.3} /><Circle cx={59} cy={eyeY} r={5.6} fill="#FFFFFF" stroke={INK} strokeWidth={2.3} />
                <Circle cx={40} cy={eyeY} r={2.6} fill={INK} /><Circle cx={58} cy={eyeY} r={2.6} fill={INK} />
                <Circle cx={38.8} cy={eyeY - 1.4} r={1.1} fill="#FFFFFF" /><Circle cx={56.8} cy={eyeY - 1.4} r={1.1} fill="#FFFFFF" />
                <Path d={`M 43 ${eyeY + 9} Q 50 ${eyeY + 14} 57 ${eyeY + 9}`} fill="none" stroke={INK} strokeWidth={2.3} strokeLinecap="round" />
              </G>
            )}
          </G>
        )}
      </Svg>
    </View>
  );
});

const WEB_SIL: ViewStyle | undefined = Platform.OS === 'web' ? ({ filter: 'brightness(0)' } as unknown as ViewStyle) : undefined;
const WEB_KO_DESAT: ViewStyle | undefined = Platform.OS === 'web' ? ({ filter: 'grayscale(0.75) brightness(0.84)' } as unknown as ViewStyle) : undefined;

/** Distinct procedural hit-flash / KO feedback when a partial alien pack reuses idle or sibling tier art. */
const FallbackPoseFxOverlay = memo(function FallbackPoseFxOverlay({
  pose, fallbackKind, size, accentColor,
}: { pose: AlienPoseKey; fallbackKind: AlienPoseFallbackKind; size: number; accentColor: string }) {
  if (fallbackKind === 'distinct') return null;
  if (pose === 'defeated') {
    return (
      <View pointerEvents="none" testID="alien-pose-fallback-ko" style={[StyleSheet.absoluteFill, styles.fallbackFxWrap]}>
        <Svg width={size} height={size} viewBox="0 0 100 100" pointerEvents="none">
          <Circle cx={50} cy={52} r={34} fill="rgba(22, 20, 18, 0.22)" />
          <G stroke="#FFF8E4" strokeWidth={5.2} strokeLinecap="round">
            <Line x1={33} y1={35} x2={44} y2={46} />
            <Line x1={44} y1={35} x2={33} y2={46} />
            <Line x1={56} y1={35} x2={67} y2={46} />
            <Line x1={67} y1={35} x2={56} y2={46} />
          </G>
          <G stroke={INK} strokeWidth={2.8} strokeLinecap="round">
            <Line x1={33} y1={35} x2={44} y2={46} />
            <Line x1={44} y1={35} x2={33} y2={46} />
            <Line x1={56} y1={35} x2={67} y2={46} />
            <Line x1={67} y1={35} x2={56} y2={46} />
          </G>
        </Svg>
      </View>
    );
  }
  if (pose === 'hit_light' || pose === 'hit_medium' || pose === 'hit_heavy') {
    const isHeavy = pose === 'hit_heavy';
    const isMedium = pose === 'hit_medium';
    const flashFill = isHeavy ? 'rgba(239, 68, 68, 0.34)' : isMedium ? 'rgba(245, 158, 11, 0.30)' : 'rgba(255, 248, 228, 0.36)';
    const sparkColor = isHeavy ? '#FACC15' : isMedium ? '#FB923C' : accentColor;
    return (
      <View pointerEvents="none" testID={`alien-pose-fallback-${pose}`} style={[StyleSheet.absoluteFill, styles.fallbackFxWrap]}>
        <Svg width={size} height={size} viewBox="0 0 100 100" pointerEvents="none">
          <Circle cx={50} cy={50} r={isHeavy ? 40 : isMedium ? 34 : 28} fill={flashFill} />
          {isHeavy && (
            <Polygon
              points="50,6 57,26 78,16 68,36 92,42 71,54 84,74 62,67 56,90 46,69 24,78 34,58 10,50 32,40 20,20 42,29"
              fill={sparkColor}
              fillOpacity={0.52}
              stroke="#FFF8E4"
              strokeWidth={2.2}
            />
          )}
          {isMedium && (
            <G stroke={sparkColor} strokeWidth={3.4} strokeLinecap="round">
              <Line x1={14} y1={22} x2={34} y2={38} />
              <Line x1={86} y1={20} x2={68} y2={36} />
              <Line x1={18} y1={74} x2={34} y2={62} />
            </G>
          )}
          {!isHeavy && !isMedium && (
            <G stroke="#FFF8E4" strokeWidth={2.8} strokeLinecap="round">
              <Line x1={22} y1={24} x2={30} y2={32} />
              <Line x1={78} y1={24} x2={70} y2={32} />
            </G>
          )}
        </Svg>
      </View>
    );
  }
  return null;
});

function StandeeShell(p: {
  slug: string; enemyName: string; pose: AlienPoseKey; variant: AlienStandeeVariant; size: number;
  source: ImageSourcePropType | null; fallbackKind: AlienPoseFallbackKind; profile: AlienVisualProfile; layers: readonly AlienCodeMotionEffect[];
  isDefeated: boolean; silhouette: boolean; animateLayers: boolean; clockSec?: SharedValue<number>;
  header?: React.ReactNode; artStyle: ViewStyle | AnimatedStyle<ViewStyle>; animatedArt: boolean; testID?: string;
}) {
  const orbitLayers =
    !p.isDefeated && p.variant !== 'closeup'
      ? p.layers.filter(fx => fx === 'orbiting_cards' || fx === 'orbiting_shapes')
      : [];
  const mainLayers = p.layers.filter(fx => fx !== 'orbiting_cards' && fx !== 'orbiting_shapes');
  const layerProps = {
    effects: mainLayers, size: p.size, seedKey: p.slug, accentColor: p.profile.accentColor,
    secondaryColor: p.profile.secondaryColor, defeated: p.isDefeated, closeup: p.variant === 'closeup',
    animate: p.animateLayers, silhouette: p.silhouette, clockSec: p.clockSec,
  };
  // Clamp orbiting mini-cards/shapes tightly inside the portrait frame so they never bleed over HUD pills/HP bar
  const orbitSize = Math.max(24, Math.round(p.size * 0.68));
  const orbitCardW = Math.max(11, Math.round(orbitSize * 0.2));
  const orbitCardH = Math.max(15, Math.round(orbitCardW * 1.33));
  const orbitOriginStyle: ViewStyle = {
    position: 'absolute',
    left: Math.round(p.size * 0.5 - orbitCardW * 0.5),
    top: Math.round(p.size * 0.44 - orbitCardH * 0.5),
    width: orbitSize,
    height: orbitSize,
  };
  const orbitLayerProps = {
    effects: orbitLayers, size: orbitSize, seedKey: p.slug, accentColor: p.profile.accentColor,
    secondaryColor: p.profile.secondaryColor, defeated: p.isDefeated, closeup: p.variant === 'closeup',
    animate: p.animateLayers, silhouette: p.silhouette, clockSec: p.clockSec,
  };
  const nativeSilStyle: ImageStyle | undefined =
    p.silhouette && Platform.OS !== 'web' ? { tintColor: SILHOUETTE_INK } : undefined;
  const art = p.source ? (
    <Nb3Image
      testID="alien-standee-image"
      source={p.source}
      resizeMode={p.variant === 'closeup' ? 'cover' : 'contain'}
      silhouette={p.silhouette}
      tintColor={p.silhouette ? SILHOUETTE_INK : undefined}
      style={nativeSilStyle ? [{ width: p.size, height: p.size }, nativeSilStyle] : { width: p.size, height: p.size }}
      accessibilityLabel={`${p.enemyName} ${p.pose}`}
    />
  ) : (
    <AlienFallbackStandeeSvg slug={p.slug} pose={p.pose} brainTier={p.profile.brainTier ?? 1} size={p.size} silhouette={p.silhouette} />
  );
  const sil = p.silhouette ? WEB_SIL : undefined;
  const koFallbackStyle: ViewStyle | undefined =
    !p.silhouette && p.pose === 'defeated' && p.fallbackKind !== 'distinct'
      ? { opacity: 0.78, ...(WEB_KO_DESAT ?? {}) }
      : undefined;
  const frameBox = [styles.artFrame, { width: p.size, height: p.size }];
  const fallbackFx = !p.silhouette && p.source && p.fallbackKind !== 'distinct' ? (
    <FallbackPoseFxOverlay pose={p.pose} fallbackKind={p.fallbackKind} size={p.size} accentColor={p.profile.accentColor ?? '#F59E0B'} />
  ) : null;

  return (
    <View testID={p.testID ?? 'alien-standee-rig'} accessibilityRole="image" accessibilityLabel={`${p.enemyName} (${p.pose})`} style={[styles.root, { width: p.size, height: p.size }, p.variant === 'closeup' && styles.closeupCrop]}>
      {p.header}
      <AlienCodeMotionLayer layer="back" {...layerProps} />
      {orbitLayers.length > 0 && (
        <View pointerEvents="none" style={styles.orbitClip}>
          <View pointerEvents="none" style={orbitOriginStyle}>
            <AlienCodeMotionLayer layer="back" {...orbitLayerProps} />
          </View>
        </View>
      )}
      {p.animatedArt ? (
        <Animated.View testID={`alien-pose-${p.pose}`} style={[...frameBox, p.artStyle, sil, koFallbackStyle]}>
          {art}
          {fallbackFx}
        </Animated.View>
      ) : (
        <View testID={`alien-pose-${p.pose}`} style={[...frameBox, p.artStyle as ViewStyle, sil, koFallbackStyle]}>
          {art}
          {fallbackFx}
        </View>
      )}
      <AlienCodeMotionLayer layer="front" {...layerProps} />
      {orbitLayers.length > 0 && (
        <View pointerEvents="none" style={styles.orbitClip}>
          <View pointerEvents="none" style={orbitOriginStyle}>
            <AlienCodeMotionLayer layer="front" {...orbitLayerProps} />
          </View>
        </View>
      )}
    </View>
  );
}

interface LiveStandeeProps {
  slug: string; enemyName: string; size: number; variant: AlienStandeeVariant;
  assets: PartialAlienPoseAssets | null; profile: AlienVisualProfile; layers: readonly AlienCodeMotionEffect[];
  isDefeated: boolean; mood: EnemyAmbientMood; activeReaction: EnemyReactionType | null;
  reactionKey: number; lastHitDamage: number | null; hitReactionNonce: number; isFollowUpHit: boolean;
  hitTier?: HitTier; hitKind: HitKind; massClass: MassClass; animate: boolean;
  lightweight: boolean; quiet: boolean; silhouette: boolean; externalClockSec?: SharedValue<number>;
  externalBodyTx?: SharedValue<number>; externalBodyTy?: SharedValue<number>; externalSquashY?: SharedValue<number>;
  onPoseChange?: (pose: AlienPoseKey) => void; testID?: string;
}

const LiveAlienStandeeRig = memo(function LiveAlienStandeeRig(p: LiveStandeeProps) {
  const {
    slug, enemyName, size, variant, assets, profile, layers, isDefeated, mood, activeReaction,
    reactionKey, lastHitDamage, hitReactionNonce, isFollowUpHit, hitTier, hitKind, massClass,
    animate, lightweight, quiet, silhouette, externalClockSec, externalBodyTx, externalBodyTy, externalSquashY,
    onPoseChange, testID,
  } = p;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const shouldAnimate = animate && !reducedMotion && appActive && !silhouette;
  const shouldMoveBody = shouldAnimate && !quiet;

  useEffect(() => { if (!lightweight && assets) void prefetchAlienEnemyAssets(slug); }, [slug, lightweight, assets]);

  const [activeHitPose, setActiveHitPose] = useState<AlienHitPoseKey | null>(null);
  const activeHitTierRef = useRef<AlienDamageTier | null>(null);
  const hitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHitSigRef = useRef('init');
  const lastNonHitKeyRef = useRef(0);

  const seedPhase = useMemo(() => (seedFromKey(slug) % 628) / 100, [slug]);
  const localClockSec = useSharedValue(seedPhase);
  const localBodyTx = useSharedValue(0), localBodyTy = useSharedValue(0), bodyRotate = useSharedValue(0);
  const localSquashY = useSharedValue(1), defeatSlump = useSharedValue(isDefeated && variant === 'full' ? 1 : 0);
  const bodyTx = externalBodyTx ?? localBodyTx;
  const bodyTy = externalBodyTy ?? localBodyTy;
  const squashY = externalSquashY ?? localSquashY;
  const ownsClock = externalClockSec === undefined;
  const clockSec = externalClockSec ?? localClockSec;

  useEffect(() => () => {
    if (hitTimerRef.current) clearTimeout(hitTimerRef.current);
    for (const sv of [bodyTx, bodyTy, bodyRotate, squashY, defeatSlump]) cancelAnimation(sv);
  }, [bodyTx, bodyTy, bodyRotate, squashY, defeatSlump]);

  const prevDefeatedRef = useRef(isDefeated);
  useEffect(() => {
    const was = prevDefeatedRef.current;
    prevDefeatedRef.current = isDefeated;
    if (isDefeated) {
      if (hitTimerRef.current) { clearTimeout(hitTimerRef.current); hitTimerRef.current = null; }
      activeHitTierRef.current = null;
      setActiveHitPose(null);
      if (variant === 'full') {
        if (was) defeatSlump.value = 1;
        else if (!shouldMoveBody) defeatSlump.value = stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui });
        else { defeatSlump.value = 0; defeatSlump.value = withDelay(HIT.holdMs, withSpring(1, massClass === 'boss' ? SPRING.boss : SPRING.playful)); }
      }
    } else if (was) {
      cancelAnimation(defeatSlump);
      defeatSlump.value = stayTiming(0, { duration: reducedMotion ? reducedFadeMs(MS.quick) : MS.quick, easing: EASE.ui });
    }
  }, [isDefeated, variant, shouldMoveBody, reducedMotion, massClass, defeatSlump]);

  const hitTriggerSig =
    hitReactionNonce > 0
      ? `nonce:${hitReactionNonce}`
      : (activeReaction === 'pain' || activeReaction === 'crit_pain') && reactionKey > 0
        ? `rx:${reactionKey}`
        : null;

  useEffect(() => {
    if (!hitTriggerSig || hitTriggerSig === lastHitSigRef.current) return;
    lastHitSigRef.current = hitTriggerSig;
    if (isDefeated || variant === 'closeup') return;

    const tier: AlienDamageTier =
      typeof lastHitDamage === 'number' && Number.isFinite(lastHitDamage) && lastHitDamage > 0
        ? getAlienHitTier(lastHitDamage)
        : alienHitTierFromLegacyHitTier(hitTier, activeReaction === 'crit_pain');

    const cur = activeHitTierRef.current;
    if (!(isFollowUpHit && cur !== null && ALIEN_DAMAGE_TIER_RANK[tier] < ALIEN_DAMAGE_TIER_RANK[cur])) {
      activeHitTierRef.current = tier;
      setActiveHitPose(alienHitPoseForTier(tier));
      if (hitTimerRef.current) clearTimeout(hitTimerRef.current);
      hitTimerRef.current = setTimeout(() => { hitTimerRef.current = null; activeHitTierRef.current = null; setActiveHitPose(null); }, ALIEN_HIT_HOLD_MS[tier]);
    }
    if (!shouldMoveBody) return;

    const imp = ALIEN_HIT_IMPULSE[tier], mass = MASS_CLASS[massClass], isBoss = massClass === 'boss';
    const hitPoseFallback = detectAlienPoseFallback(assets, alienHitPoseForTier(tier));
    const fallbackBoost = hitPoseFallback === 'idle_fallback' ? 1.24 : hitPoseFallback === 'tier_duplicate' ? 1.12 : 1;
    const recoilPx = Math.max(4, size * imp.recoilXRatio * mass.recoilMult * fallbackBoost);
    const vibAmp = Math.max(1.5, size * imp.vibAmpRatio * (isBoss ? 0.8 : 1) * fallbackBoost);
    const holdMs = isBoss ? Math.min(HIT.maxHoldMs, Math.round(imp.hitstopMs * 1.15)) : imp.hitstopMs;
    const recover: SpringSpec = isBoss ? SPRING.boss : SPRING[imp.spring];
    const settle: SpringSpec = isBoss ? SPRING.boss : SPRING.settle;
    const snap = { duration: HIT.snapMs, easing: EASE.enter };

    if (hitKind === 'zap') {
      bodyTx.value = buildHitstopVibration(recoilPx * 0.35, Math.max(2.5, size * (imp.vibAmpRatio + 0.03) * mass.recoilMult), holdMs, 0, SPRING.snappy, 1);
      bodyTy.value = withSpring(0, SPRING.snappy);
      squashY.value = withSequence(withTiming(HIT.zapStretchY, snap), withDelay(holdMs, withSpring(1, SPRING.snappy)));
      bodyRotate.value = buildHitstopVibration(0, HIT.zapTiltDeg * 1.4, holdMs, 0, SPRING.snappy, -1);
    } else {
      const liftY = size * imp.liftYRatio * (hitKind === 'blast' ? 1.45 : 1) * (isBoss ? 0.65 : 1) * fallbackBoost;
      const tilt = imp.tiltDeg * (isBoss ? 0.72 : 1) * (hitKind === 'blast' ? 1.15 : 1) * fallbackBoost;
      bodyTx.value = buildHitstopVibration(recoilPx, vibAmp, holdMs, 0, settle, 1);
      bodyTy.value = liftY < -0.5 ? withSequence(withTiming(liftY, snap), withDelay(holdMs, withSpring(0, recover))) : withSpring(0, settle);
      squashY.value = withSequence(withTiming(Math.max(0.68, imp.squashY - (fallbackBoost - 1) * 0.25), snap), withDelay(holdMs, withSpring(1, recover)));
      bodyRotate.value = withSequence(withTiming(tilt, snap), withDelay(holdMs, withSpring(0, recover)));
    }
  }, [hitTriggerSig, isDefeated, variant, lastHitDamage, hitTier, activeReaction, isFollowUpHit, shouldMoveBody, massClass, size, hitKind, assets, bodyTx, bodyTy, squashY, bodyRotate]);

  useEffect(() => {
    if (!activeReaction || activeReaction === 'pain' || activeReaction === 'crit_pain' || reactionKey <= 0 || reactionKey === lastNonHitKeyRef.current || !shouldMoveBody || isDefeated || variant === 'closeup') return;
    lastNonHitKeyRef.current = reactionKey;

    const mass = MASS_CLASS[massClass], isBoss = massClass === 'boss', tm = mass.timeMult;
    const settle: SpringSpec = isBoss ? SPRING.boss : SPRING[mass.spring];
    const recoilPx = Math.max(5, size * 0.13), jumpPx = Math.max(6, size * 0.15);

    switch (activeReaction) {
      case 'attack': {
        const { windMs, coilHoldMs, strikeMs, apexHoldMs } = getEnemyAttackTimings(massClass);
        const wind = { duration: windMs, easing: EASE.enter }, lunge = { duration: strikeMs, easing: EASE.enter };
        bodyTx.value = windStrikeSettle(recoilPx * 0.65, wind, coilHoldMs, -recoilPx * 1.45, lunge, apexHoldMs, 0, settle);
        bodyRotate.value = windStrikeSettle(ENEMY_ATTACK.windRotateDeg * 0.85, wind, coilHoldMs, ENEMY_ATTACK.strikeRotateDeg * 0.85, lunge, apexHoldMs, 0, settle);
        squashY.value = windStrikeSettle(0.86, wind, coilHoldMs, 1.15, lunge, apexHoldMs, 1, settle);
        break;
      }
      case 'taunt':
        bodyTy.value = withSequence(
          withTiming(-jumpPx * 0.65, { duration: Math.round(CREATURE_FX.tauntRiseMs * tm), easing: EASE.enter }),
          withTiming(0, { duration: Math.round(CREATURE_FX.tauntStepMs * tm), easing: EASE.impact }),
          withTiming(-jumpPx * 0.4, { duration: Math.round(CREATURE_FX.pokeFollowMs * tm), easing: EASE.enter }),
          withSpring(0, SPRING.playful)
        );
        bodyRotate.value = twoStepSpring(-9, { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui }, 9, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.ui }, 0, SPRING.playful);
        squashY.value = twoStepSpring(0.88, { duration: CREATURE_FX.tauntDipMs, easing: EASE.enter }, 1.12, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.enter }, 1, SPRING.playful);
        break;
      case 'poke':
        squashY.value = twoStepSpring(0.85, { duration: CREATURE_FX.pokeStepMs, easing: EASE.enter }, 1.1, { duration: CREATURE_FX.pokeFollowMs, easing: EASE.enter }, 1, SPRING.playful);
        bodyRotate.value = twoStepSpring(8, { duration: CREATURE_FX.pokeStepMs, easing: EASE.ui }, -7, { duration: CREATURE_FX.tauntStepMs, easing: EASE.ui }, 0, SPRING.lively);
        break;
      case 'rage_spin':
        bodyRotate.value = 0;
        bodyRotate.value = twoStepSpring(16, { duration: CREATURE_FX.pokeStepMs, easing: EASE.state }, -374, { duration: CREATURE_FX.spinMs, easing: EASE.enter }, -360, isBoss ? SPRING.boss : SPRING.playful);
        bodyTy.value = withSequence(withTiming(-jumpPx * 0.9, { duration: MS.move, easing: EASE.enter }), withSpring(0, isBoss ? SPRING.boss : SPRING.playful));
        break;
      case 'regen': {
        const dip = { duration: Math.round(ENEMY_REGEN.dipMs * tm), easing: EASE.enter };
        const swell = { duration: Math.round(ENEMY_REGEN.swellMs * tm), easing: EASE.enterSoft };
        const dipHold = Math.round(ENEMY_REGEN.dipHoldMs * tm), apexHold = Math.round(ENEMY_REGEN.apexHoldMs * tm);
        bodyTy.value = windStrikeSettle(size * ENEMY_REGEN.dipTyRatio, dip, dipHold, -jumpPx * 0.65, swell, apexHold, 0, settle);
        squashY.value = windStrikeSettle(ENEMY_REGEN.dipScaleY, dip, dipHold, ENEMY_REGEN.swellScaleY, swell, apexHold, 1, settle);
        break;
      }
      case 'entrance': {
        const dropMs = Math.round(CREATURE_FX.entranceDropMs * tm);
        bodyTy.value = twoStepSpring(-jumpPx * 0.85, { duration: HIT.snapMs, easing: EASE.enter }, size * 0.04, { duration: dropMs, easing: EASE.impact }, 0, settle);
        squashY.value = twoStepSpring(1.12, { duration: Math.round(dropMs * 0.65), easing: EASE.ui }, 0.84, { duration: Math.max(32, Math.round(dropMs * 0.35)), easing: EASE.impact }, 1, settle);
        break;
      }
    }
  }, [activeReaction, reactionKey, shouldMoveBody, isDefeated, variant, massClass, size, bodyTx, bodyTy, bodyRotate, squashY]);

  const resolvedPose: AlienPoseKey = variant === 'closeup' ? 'closeup' : isDefeated ? 'defeated' : (activeHitPose ?? 'idle');
  const onPoseChangeRef = useRef(onPoseChange);
  onPoseChangeRef.current = onPoseChange;
  useEffect(() => { onPoseChangeRef.current?.(resolvedPose); }, [resolvedPose]);

  const { source, usedFallbackIdle } = resolveAlienPoseSource(assets, resolvedPose);
  const fallbackKind = detectAlienPoseFallback(assets, resolvedPose);
  const koTiltExtra = resolvedPose === 'defeated' && fallbackKind !== 'distinct' ? 5.5 : 0;
  const displayOffsetY = (profile.displayOffsetY ?? 0) * size;
  const closeupZoom = variant === 'closeup' && usedFallbackIdle ? 1.24 : 1;
  const baseScale = (profile.displayScale ?? 1) * closeupZoom;
  const isHovering = Boolean(profile.hover || layers.includes('ufo_hover_beam'));
  const footAnchorY = size * 0.42;
  const breathRate = mood === 'enraged' || mood === 'cornered' ? 3.1 : mood === 'sleepy' ? 1.25 : massClass === 'boss' ? 1.75 : 2.25;
  const breathAmp = variant === 'closeup' ? 0.014 : Math.min(IDLE_LOOP.creatureBreathMax, massClass === 'boss' ? 0.032 : 0.026);
  const swayDegAmp = variant === 'closeup' ? 0.9 : massClass === 'boss' ? 1.6 : 2.3;
  const runIdle = shouldAnimate && !lightweight && !isDefeated ? 1 : 0;

  const standeeMotionStyle = useAnimatedStyle(() => {
    'worklet';
    let breath = 0;
    let sway = 0;
    let hoverY = 0;
    if (runIdle === 1) {
      const t = clockSec.value;
      breath = Math.sin(t * breathRate) * breathAmp;
      sway = Math.sin(t * breathRate * IDLE_LOOP.goldenSwayRatio) * swayDegAmp;
      if (isHovering && variant === 'full') {
        hoverY = -size * 0.03 + Math.sin(t * 2.15) * size * 0.032;
      }
    }
    const slump = defeatSlump.value;
    const rawSy = squashY.value * (1 + breath) * (1 - slump * 0.12);
    const sy = rawSy < 0.68 ? 0.68 : rawSy > 1.32 ? 1.32 : rawSy;
    const ty = displayOffsetY + (closeupZoom > 1 ? size * 0.08 : 0) + bodyTy.value + hoverY + slump * size * 0.068;
    return {
      transform: [
        { translateX: bodyTx.value + slump * size * 0.03 }, { translateY: ty },
        { rotate: `${bodyRotate.value + sway + slump * (11.5 + koTiltExtra)}deg` },
        { translateY: footAnchorY },
        { scaleX: (1 / sy) * baseScale }, { scaleY: sy * baseScale }, { translateY: -footAnchorY },
      ],
    };
  });

  return (
    <StandeeShell
      slug={slug} enemyName={enemyName} pose={resolvedPose} variant={variant} size={size} source={source}
      fallbackKind={fallbackKind} profile={profile} layers={layers} isDefeated={isDefeated} silhouette={silhouette}
      animateLayers={shouldAnimate && !lightweight} clockSec={clockSec}
      header={ownsClock && !lightweight ? <ClockDriver clockSec={localClockSec} active={shouldAnimate} /> : null}
      artStyle={standeeMotionStyle} animatedArt testID={testID}
    />
  );
});

export const AlienStandeeRig: React.FC<AlienStandeeRigProps> = memo(function AlienStandeeRig({
  slug: slugProp, enemyName = 'Alien Invader', size, variant = 'full', assets: assetsOverride,
  profile: profileOverride, codeMotionLayers, hp, healthState, mood = 'idle',
  activeReaction = null, reactionKey = 0, lastHitDamage = null, hitReactionNonce = 0,
  isFollowUpHit = false, hitTier, hitKind = 'throw', massClass = 'standard', tier = 1,
  isBoss = false, animate = true, lightweight = false, quiet = false, silhouette = false,
  externalClockSec, externalBodyTx, externalBodyTy, externalSquashY, onPoseChange, testID,
}) {
  const slug = toAlienSlug(slugProp ?? enemyName);
  const assets = assetsOverride !== undefined ? assetsOverride : getAlienPoseAssets(slug);
  const profile = profileOverride ?? getAlienVisualProfile(slug, tier, isBoss || massClass === 'boss');
  const layers = codeMotionLayers ?? profile.codeMotionLayers;
  const isDefeated = isAlienDefeatedState({ hp, healthState, mood, activeReaction });

  if (lightweight && !activeReaction && hitReactionNonce === 0 && onPoseChange === undefined) {
    const pose = resolveAlienBaselinePose({ variant, isDefeated });
    const { source, usedFallbackIdle } = resolveAlienPoseSource(assets, pose);
    const fallbackKind = detectAlienPoseFallback(assets, pose);
    const closeupZoom = variant === 'closeup' && usedFallbackIdle ? 1.24 : 1;
    return (
      <StandeeShell
        slug={slug} enemyName={enemyName} pose={pose} variant={variant} size={size} source={source}
        fallbackKind={fallbackKind} profile={profile} layers={layers} isDefeated={isDefeated} silhouette={silhouette} animateLayers={false}
        artStyle={{ transform: [{ translateY: (profile.displayOffsetY ?? 0) * size + (closeupZoom > 1 ? size * 0.08 : 0) }, { scale: (profile.displayScale ?? 1) * closeupZoom }] }}
        animatedArt={false} testID={testID}
      />
    );
  }

  return (
    <LiveAlienStandeeRig
      slug={slug} enemyName={enemyName} size={size} variant={variant} assets={assets} profile={profile}
      layers={layers} isDefeated={isDefeated} mood={mood} activeReaction={activeReaction} reactionKey={reactionKey}
      lastHitDamage={lastHitDamage} hitReactionNonce={hitReactionNonce} isFollowUpHit={isFollowUpHit}
      hitTier={hitTier} hitKind={hitKind} massClass={massClass} animate={animate} lightweight={lightweight}
      quiet={quiet} silhouette={silhouette} externalClockSec={externalClockSec}
      externalBodyTx={externalBodyTx} externalBodyTy={externalBodyTy} externalSquashY={externalSquashY}
      onPoseChange={onPoseChange} testID={testID}
    />
  );
});

const styles = StyleSheet.create({
  root: { position: 'relative', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  closeupCrop: { overflow: 'hidden' },
  orbitClip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  artFrame: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  fallbackFxWrap: { alignItems: 'center', justifyContent: 'center' },
});

export default AlienStandeeRig;
