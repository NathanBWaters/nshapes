/**
 * Living World-Healing & Overcutesification Layer for AdventureMap.
 *
 * Visually tells the entire Paper Mario × Disney storybook arc across all 5 worlds:
 *  - ABOVE the player's current healing frontier (`y < healingLineY`):
 *    An alien-invasion gloom & destruction veil washes the uncleared terrain in
 *    smoky, scorched shadow while smoking craters (Earth) and blown-up tech wreckage
 *    (Spaceship, Planet Noggin-9, Overlord's Citadel) scar the flanks of every battle.
 *  - AT the healing frontier (`y === healingLineY`):
 *    A handcrafted scalloped golden-pastel "Paper Magic Sunrise Wave" glides smoothly
 *    upward on the GPU (`translateY` only — zero layout height animations!) as each
 *    battle is won.
 *  - BELOW the healing frontier (`y >= healingLineY`):
 *    Every cleared Earth battle blooms with 3D Paper Mario pop-up origami flowers &
 *    sunlit grass; every cleared Alien Empire battle gets hilariously overcutesified
 *    with satin-paper bows, smiling potted flowers, origami stars, and pastel washi-tape
 *    bunting!
 *
 * Performance & battery guardrails:
 *  - Zero infinite `withRepeat(..., -1)` loops (keeps 60-node map <= 6 active loops).
 *  - Zero `backdropFilter` animations (pure GPU `transform` + `opacity`).
 *  - Strictly viewport-windowed (`windowTop..windowBottom`) and zero Reanimated hooks
 *    on already-settled static diorama props; finite one-shot springs mount ONLY while
 *    a stage is actively playing its healing pop burst!
 */
import React, { memo, useEffect, useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Circle } from 'react-native-svg';
import { NB3_ENV_ASSETS } from '@/components/papercraft/nb3EnvAssets';
import { EASE, MS, OVERLAP, SPRING } from '@/utils/motion';
import type { BiomeId, LevelDef } from '../types';

export interface HealingNodeAnchor {
  level: LevelDef;
  x: number;
  y: number;
}

export interface HealingPropSpot {
  key: string;
  levelId: string;
  mainIndex: number;
  biome: BiomeId;
  x: number;
  y: number;
  size: number;
  mirror: boolean;
  /** Primary flank uses overcutesify kit in Alien Worlds; secondary mixes in origami blooms too! */
  variant: 'primary' | 'secondary';
  staggerMs: number;
  tiltDeg: number;
}

const isAlienTerritory = (biome: BiomeId): boolean =>
  biome === 'canyon' || biome === 'peaks' || biome === 'summit';

/**
 * Compute deterministic flanking terrain spots for every main battle stage so craters,
 * wreckage, origami blooms, and pastel overcutesify kits frame the valley naturally
 * while staying strictly clear of side branches and all stage tap areas (`pointerEvents="none"`).
 */
export function computeWorldPropSpots(
  nodes: readonly HealingNodeAnchor[],
  branches: readonly { x: number; y: number }[],
  mapWidth: number
): HealingPropSpot[] {
  const spots: HealingPropSpot[] = [];
  const edgeInset = Math.max(30, Math.round(mapWidth * 0.115));
  const propSize = Math.min(64, Math.max(48, Math.round(mapWidth * 0.155)));

  const nearAnyBranch = (px: number, py: number): boolean =>
    branches.some(b => Math.abs(b.x - px) < 62 && Math.abs(b.y - py) < 66);

  nodes.forEach((n, idx) => {
    // Keep the 3-way forked World 5 Overlord Trident margins completely clear of flanking diorama props
    if (n.level.forkOf) return;
    const outerSide: 1 | -1 = n.x >= mapWidth * 0.5 ? -1 : 1;
    const x1 = outerSide < 0 ? edgeInset : mapWidth - edgeInset;
    const y1 = n.y + (idx % 2 === 0 ? -34 : 26);

    if (!nearAnyBranch(x1, y1)) {
      spots.push({
        key: `${n.level.id}-p1`,
        levelId: n.level.id,
        mainIndex: idx,
        biome: n.level.biome,
        x: Math.round(x1),
        y: Math.round(y1),
        size: propSize,
        mirror: idx % 2 === 1,
        variant: 'primary',
        staggerMs: 0,
        tiltDeg: outerSide < 0 ? -5 : 5,
      });
    }

    // Second staggered flank prop on the far opposite hillside margin (adds rich storybook density)
    const x2 = outerSide < 0 ? mapWidth - edgeInset + 4 : edgeInset - 4;
    const y2 = n.y + (idx % 2 === 0 ? 48 : -44);
    const farEnoughFromSelf = Math.hypot(x2 - n.x, y2 - n.y) >= 82;
    if (farEnoughFromSelf && !nearAnyBranch(x2, y2)) {
      spots.push({
        key: `${n.level.id}-p2`,
        levelId: n.level.id,
        mainIndex: idx,
        biome: n.level.biome,
        x: Math.round(x2),
        y: Math.round(y2),
        size: Math.round(propSize * 0.88),
        mirror: idx % 2 === 0,
        variant: 'secondary',
        staggerMs: OVERLAP.primaryMs + 35,
        tiltDeg: outerSide < 0 ? 6 : -6,
      });
    }
  });

  return spots;
}

function isSvgAvailable(): boolean {
  return (
    (typeof Svg === 'function' || typeof Svg === 'object') &&
    (typeof Path === 'function' || typeof Path === 'object')
  );
}
const HAS_SVG = isSvgAvailable();

/**
 * Continuous GPU-composited Alien Destruction Gloom Curtain.
 * Covers `[0, healingLineY]` using `top: -mapHeight, translateY: healingLineY` so
 * ZERO layout height reflows ever occur when the healing wave sweeps upward!
 */
export const AlienGloomCurtain: React.FC<{
  mapWidth: number;
  mapHeight: number;
  healingLineY: number;
  still?: boolean;
}> = memo(function AlienGloomCurtain({ mapWidth, mapHeight, healingLineY, still }) {
  const clampedY = Math.max(0, Math.min(mapHeight, healingLineY));
  const ty = useSharedValue(clampedY);
  const veilAlpha = useSharedValue(clampedY > 4 ? 1 : 0);

  useEffect(() => {
    if (still) {
      cancelAnimation(ty);
      cancelAnimation(veilAlpha);
      ty.value = clampedY;
      veilAlpha.value = clampedY > 4 ? 1 : 0;
      return;
    }
    ty.value = withTiming(clampedY, { duration: MS.panel + 80, easing: EASE.enterSoft });
    veilAlpha.value = withTiming(clampedY > 4 ? 1 : 0, { duration: MS.move, easing: EASE.ui });
    return () => {
      cancelAnimation(ty);
      cancelAnimation(veilAlpha);
    };
  }, [clampedY, still, ty, veilAlpha]);

  const curtainStyle = useAnimatedStyle(() => ({
    opacity: veilAlpha.value,
    transform: [{ translateY: ty.value }],
  }));

  // Scalloped cut-paper magic sunrise wave along the bottom border of the receding gloom curtain
  const wavePath = useMemo(() => {
    const w = Math.max(240, mapWidth);
    const bumps = 7;
    const step = w / bumps;
    let d = `M 0 0 L ${w} 0 L ${w} 16`;
    for (let i = bumps - 1; i >= 0; i--) {
      const xRight = (i + 1) * step;
      const xMid = i * step + step * 0.5;
      const xLeft = i * step;
      d += ` Q ${xMid} 30, ${xLeft} 16`;
      if (i === 0 && xRight < 0) break;
    }
    d += ' Z';
    return d;
  }, [mapWidth]);

  const crestStrokePath = useMemo(() => {
    const w = Math.max(240, mapWidth);
    const bumps = 7;
    const step = w / bumps;
    let d = `M 0 16`;
    for (let i = 0; i < bumps; i++) {
      const xMid = i * step + step * 0.5;
      const xRight = (i + 1) * step;
      d += ` Q ${xMid} 30, ${xRight} 16`;
    }
    return d;
  }, [mapWidth]);

  return (
    <Animated.View
      testID="map-alien-gloom-curtain"
      pointerEvents="none"
      style={[
        styles.gloomCurtain,
        { top: -mapHeight, width: mapWidth, height: mapHeight },
        curtainStyle,
      ]}
    >
      {/* Smoky alien-invasion shadow wash over all uncleared terrain */}
      <View style={styles.gloomTintBase} />

      {/* Handcrafted scalloped golden-pastel "Paper Magic Healing Wave" crest right at the frontier */}
      {clampedY > 4 && clampedY < mapHeight - 8 && HAS_SVG && (
        <View style={[styles.waveRibbon, { width: mapWidth }]}>
          <Svg width={mapWidth} height={36} viewBox={`0 0 ${mapWidth} 36`}>
            <Path d={wavePath} fill="rgba(28, 22, 44, 0.36)" />
            <Path
              d={crestStrokePath}
              stroke="#FFE89C"
              strokeWidth={4.5}
              strokeLinecap="round"
              fill="none"
              opacity={0.92}
            />
            <Path
              d={crestStrokePath}
              stroke="#FF9E80"
              strokeWidth={2}
              strokeDasharray="6 7"
              strokeLinecap="round"
              fill="none"
              opacity={0.9}
            />
            {[0.14, 0.36, 0.58, 0.82].map((frac, k) => (
              <Circle
                key={k}
                cx={mapWidth * frac}
                cy={k % 2 === 0 ? 22 : 18}
                r={3.2}
                fill={k % 2 === 0 ? '#FFFDF2' : '#FFD166'}
              />
            ))}
          </Svg>
        </View>
      )}
    </Animated.View>
  );
});

const CONFETTI_PETALS = [
  { dx: -44, dy: -42, color: '#FFD166', rot: '-28deg', size: 10 },
  { dx: 42, dy: -46, color: '#FF9EAA', rot: '34deg', size: 11 },
  { dx: -52, dy: 8, color: '#8CE9D4', rot: '-46deg', size: 9 },
  { dx: 50, dy: 12, color: '#FFF4C2', rot: '22deg', size: 10 },
  { dx: 4, dy: -56, color: '#FBBF24', rot: '14deg', size: 11 },
] as const;

/**
 * Finite one-shot Paper Mario healing burst mounted ONLY on a stage that is actively
 * healing right now: expanding golden-pastel paper shockwave ring + curved confetti petals!
 */
export const StageHealShockwave: React.FC<{
  x: number;
  y: number;
  alienWorld: boolean;
  still?: boolean;
}> = memo(function StageHealShockwave({ x, y, alienWorld, still }) {
  const ring = useSharedValue(still ? 1 : 0);
  const burst = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still) {
      ring.value = 1;
      burst.value = 1;
      return;
    }
    ring.value = 0;
    burst.value = 0;
    ring.value = withTiming(1, { duration: 480, easing: EASE.enterSoft });
    burst.value = withDelay(50, withTiming(1, { duration: 540, easing: EASE.enterSoft }));
    return () => {
      cancelAnimation(ring);
      cancelAnimation(burst);
    };
  }, [still, ring, burst]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : Math.max(0, (1 - ring.value) * 0.92),
    transform: [{ scale: 0.25 + ring.value * 2.15 }],
  }));

  const p0Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85),
      transform: [
        { translateX: CONFETTI_PETALS[0].dx * t },
        { translateY: CONFETTI_PETALS[0].dy * t + t * t * 18 },
        { scale: 0.5 + Math.sin(t * Math.PI) * 0.7 },
        { rotate: CONFETTI_PETALS[0].rot },
      ],
    };
  });
  const p1Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85),
      transform: [
        { translateX: CONFETTI_PETALS[1].dx * t },
        { translateY: CONFETTI_PETALS[1].dy * t + t * t * 18 },
        { scale: 0.5 + Math.sin(t * Math.PI) * 0.7 },
        { rotate: CONFETTI_PETALS[1].rot },
      ],
    };
  });
  const p2Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85),
      transform: [
        { translateX: CONFETTI_PETALS[2].dx * t },
        { translateY: CONFETTI_PETALS[2].dy * t + t * t * 16 },
        { scale: 0.5 + Math.sin(t * Math.PI) * 0.7 },
        { rotate: CONFETTI_PETALS[2].rot },
      ],
    };
  });
  const p3Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85),
      transform: [
        { translateX: CONFETTI_PETALS[3].dx * t },
        { translateY: CONFETTI_PETALS[3].dy * t + t * t * 16 },
        { scale: 0.5 + Math.sin(t * Math.PI) * 0.7 },
        { rotate: CONFETTI_PETALS[3].rot },
      ],
    };
  });
  const p4Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85),
      transform: [
        { translateX: CONFETTI_PETALS[4].dx * t },
        { translateY: CONFETTI_PETALS[4].dy * t + t * t * 20 },
        { scale: 0.5 + Math.sin(t * Math.PI) * 0.7 },
        { rotate: CONFETTI_PETALS[4].rot },
      ],
    };
  });

  if (still) return null;

  const petalStyles = [p0Style, p1Style, p2Style, p3Style, p4Style];

  return (
    <View
      testID="map-heal-shockwave"
      pointerEvents="none"
      style={[styles.shockwaveHost, { left: x - 56, top: y - 56 }]}
    >
      <Animated.View
        style={[
          styles.shockwaveRing,
          { borderColor: alienWorld ? '#FF9EAA' : '#FFE066' },
          ringStyle,
        ]}
      />
      {CONFETTI_PETALS.map((petal, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.confettiPetal,
            {
              width: petal.size,
              height: petal.size,
              borderRadius: idx % 2 === 0 ? 3 : petal.size / 2,
              backgroundColor: petal.color,
            },
            petalStyles[idx],
          ]}
        />
      ))}
    </View>
  );
});

/**
 * Animated Paper Mario 3D pop-up transition for a single prop spot — mounted ONLY
 * during the brief ~500ms moment a stage transitions from Alien Destruction → Healed!
 */
const AnimatedPaperPopProp: React.FC<{
  spot: HealingPropSpot;
}> = memo(function AnimatedPaperPopProp({ spot }) {
  const alien = isAlienTerritory(spot.biome);
  const oldSource = alien ? NB3_ENV_ASSETS.mapPropWreckage : NB3_ENV_ASSETS.mapPropCrater;
  const newSource =
    alien && spot.variant === 'primary'
      ? NB3_ENV_ASSETS.mapPropCutesify
      : NB3_ENV_ASSETS.mapPropBloom;

  const oldSquash = useSharedValue(0);
  const popY = useSharedValue(0.08);
  const popX = useSharedValue(1.32);
  const liftY = useSharedValue(18);
  const popOpacity = useSharedValue(0);

  useEffect(() => {
    // Beat 1: Crater / Wreckage squashes flat and pops off (Anticipation + Squash)
    oldSquash.value = withDelay(
      spot.staggerMs,
      withTiming(1, { duration: 150, easing: EASE.exit })
    );
    // Beat 2: Origami Bloom / Cutesify Kit unfolds out of cardstock with Paper Mario bounce!
    const bloomDelay = spot.staggerMs + 95;
    popOpacity.value = withDelay(bloomDelay, withTiming(1, { duration: 75, easing: EASE.ui }));
    popY.value = withDelay(
      bloomDelay,
      withSequence(
        withTiming(1.16, { duration: 140, easing: EASE.enter }),
        withSpring(1, SPRING.playful)
      )
    );
    popX.value = withDelay(
      bloomDelay,
      withSequence(
        withTiming(0.88, { duration: 140, easing: EASE.enter }),
        withSpring(1, SPRING.playful)
      )
    );
    liftY.value = withDelay(bloomDelay, withSpring(0, SPRING.lively));

    return () => {
      cancelAnimation(oldSquash);
      cancelAnimation(popY);
      cancelAnimation(popX);
      cancelAnimation(liftY);
      cancelAnimation(popOpacity);
    };
  }, [spot.staggerMs, oldSquash, popY, popX, liftY, popOpacity]);

  const oldStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - oldSquash.value * 1.2),
    transform: [
      { scaleX: (spot.mirror ? -1 : 1) * (1 + oldSquash.value * 0.32) },
      { scaleY: Math.max(0.08, 1 - oldSquash.value * 0.88) },
      { translateY: oldSquash.value * 12 },
    ],
  }));

  const newStyle = useAnimatedStyle(() => ({
    opacity: popOpacity.value,
    transform: [
      { translateY: liftY.value },
      { rotate: `${spot.tiltDeg}deg` },
      { scaleX: (spot.mirror ? -1 : 1) * popX.value },
      { scaleY: popY.value },
    ],
  }));

  const half = spot.size / 2;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.propSlot,
        { left: spot.x - half, top: spot.y - half, width: spot.size, height: spot.size },
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, oldStyle]}>
        <Image
          source={oldSource}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={styles.propImg}
        />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, newStyle]}>
        <Image
          source={newSource}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={styles.propImg}
        />
      </Animated.View>
    </View>
  );
});

/**
 * Renders all visible viewport-windowed flanking diorama props (zero Reanimated hooks
 * on static props; mounts `AnimatedPaperPopProp` ONLY for stages inside `poppingLevelIds`).
 */
export const WorldDioramaPropsLayer: React.FC<{
  spots: readonly HealingPropSpot[];
  healedMainIndex: number;
  poppingLevelIds: ReadonlySet<string>;
  windowTop: number;
  windowBottom: number;
  still?: boolean;
}> = memo(function WorldDioramaPropsLayer({
  spots,
  healedMainIndex,
  poppingLevelIds,
  windowTop,
  windowBottom,
  still,
}) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="map-world-props-layer">
      {spots.map(spot => {
        if (spot.y < windowTop || spot.y > windowBottom) return null;
        const isHealed = spot.mainIndex <= healedMainIndex;
        const isPopping = !still && isHealed && poppingLevelIds.has(spot.levelId);
        if (isPopping) {
          return <AnimatedPaperPopProp key={`${spot.key}-pop`} spot={spot} />;
        }

        const alien = isAlienTerritory(spot.biome);
        const source = isHealed
          ? alien && spot.variant === 'primary'
            ? NB3_ENV_ASSETS.mapPropCutesify
            : NB3_ENV_ASSETS.mapPropBloom
          : alien
            ? NB3_ENV_ASSETS.mapPropWreckage
            : NB3_ENV_ASSETS.mapPropCrater;

        const half = spot.size / 2;
        return (
          <View
            key={spot.key}
            testID={`map-prop-${spot.key}-${isHealed ? 'healed' : 'wrecked'}`}
            pointerEvents="none"
            style={[
              styles.propSlot,
              {
                left: spot.x - half,
                top: spot.y - half,
                width: spot.size,
                height: spot.size,
                opacity: isHealed ? 0.98 : 0.9,
                transform: [
                  { rotate: `${spot.tiltDeg}deg` },
                  { scaleX: spot.mirror ? -1 : 1 },
                ],
              },
            ]}
          >
            <Image
              source={source}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              style={styles.propImg}
            />
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  gloomCurtain: {
    position: 'absolute',
    left: 0,
    zIndex: 1,
    overflow: 'visible',
  },
  gloomTintBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(28, 22, 44, 0.36)',
  },
  waveRibbon: {
    position: 'absolute',
    left: 0,
    bottom: -36,
    height: 36,
    zIndex: 2,
  },
  propSlot: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  propImg: {
    width: '100%',
    height: '100%',
  },
  shockwaveHost: {
    position: 'absolute',
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9,
  },
  shockwaveRing: {
    position: 'absolute',
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 5,
    backgroundColor: 'rgba(255, 245, 200, 0.22)',
  },
  confettiPetal: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(35, 26, 22, 0.25)',
  },
});
