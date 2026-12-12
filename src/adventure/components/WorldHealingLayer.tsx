/**
 * World-Healing & Alien-Overcutesification Diorama Layer for AdventureMap.
 *
 * Visual story across all 5 worlds:
 *   - Uncleared territory (above `healingLineY`): desaturated smoky alien scorch veil,
 *     cracked ground fissures, smoking alien craters (Earth), and blown-up alien tech
 *     wreckage (S.S. Galaxy Noggin, Planet Noggin-9, Overlord's Citadel).
 *   - Healed territory (below `healingLineY`): vibrant sunlit color floods back behind a
 *     luminous golden-coral scalloped Paper Magic Sunrise Wave, while craters & wreckage
 *     squash flat and Paper Mario 3D pop-up cardstock blooms, daisy tufts, origami butterflies,
 *     washi-tape bunting garlands, smiling potted plants, and pastel bows unfold in a domino
 *     cascade as a golden stitched road visibly unrolls forward to the next battle!
 *
 * Performance & battery discipline:
 *   - Zero new infinite loops (0 `withRepeat(-1)` calls).
 *   - `AlienGloomCurtain` animates ONLY GPU `translateY` + `opacity` (zero layout height reflows).
 *   - Static props render zero-hook Views/Images/SVGs; `AnimatedPaperPopProp`,
 *     `StageHealShockwave`, and `AnimatedHealingRoad` mount ONLY during the brief active heal beat
 *     and call `cancelAnimation` on unmount.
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
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import { NB3_ENV_ASSETS } from '@/components/papercraft/nb3EnvAssets';
import { EASE, MS, OVERLAP, SPRING } from '@/utils/motion';
import { PAPER } from '@/utils/colors';
import type { BiomeId, LevelDef } from '../types';

export interface HealingNodeAnchor {
  level: LevelDef;
  x: number;
  y: number;
}

export type HealingPropKind = 'sticker_primary' | 'sticker_secondary' | 'craft_garden' | 'craft_charm';

export interface HealingPropSpot {
  key: string;
  levelId: string;
  mainIndex: number;
  biome: BiomeId;
  x: number;
  y: number;
  size: number;
  mirror: boolean;
  kind: HealingPropKind;
  staggerMs: number;
  tiltDeg: number;
}

const isAlienTerritory = (biome: BiomeId): boolean =>
  biome === 'canyon' || biome === 'peaks' || biome === 'summit';

function isSvgAvailable(): boolean {
  return (
    (typeof Svg === 'function' || typeof Svg === 'object') &&
    (typeof Path === 'function' || typeof Path === 'object')
  );
}
const HAS_SVG = isSvgAvailable();

/**
 * Compute deterministic flanking diorama spots around every spine battle stage so
 * alien craters/wreckage & Paper Mario origami blooms / pastel overcutesify kits
 * richly frame the valley inside the sharp focal band while staying strictly clear
 * of every stage tap pedestal and side branch (`pointerEvents="none"`).
 */
export function computeWorldPropSpots(
  nodes: readonly HealingNodeAnchor[],
  branches: readonly { x: number; y: number }[],
  mapWidth: number
): HealingPropSpot[] {
  const spots: HealingPropSpot[] = [];
  const edgeInset = Math.max(34, Math.round(mapWidth * 0.135));
  const primarySize = Math.min(74, Math.max(54, Math.round(mapWidth * 0.175)));
  const craftSize = Math.min(54, Math.max(40, Math.round(mapWidth * 0.125)));

  const nearAnyBranch = (px: number, py: number): boolean =>
    branches.some(b => Math.abs(b.x - px) < 64 && Math.abs(b.y - py) < 68);
  const nearAnyNodeCenter = (px: number, py: number): boolean =>
    nodes.some(nd => Math.hypot(nd.x - px, nd.y - py) < 74);

  nodes.forEach((n, idx) => {
    // Keep the 3-way forked World 5 Overlord Trident margins completely clear of flanking diorama props
    if (n.level.forkOf) return;

    const outerSide: 1 | -1 = n.x >= mapWidth * 0.5 ? -1 : 1;
    const x1 = outerSide < 0 ? edgeInset : mapWidth - edgeInset;
    const y1 = n.y + (idx % 2 === 0 ? -24 : 20);

    // 1. Hero papercraft sticker on the roomy flank right inside the sharp focal zone
    if (!nearAnyBranch(x1, y1)) {
      spots.push({
        key: `${n.level.id}-p1`,
        levelId: n.level.id,
        mainIndex: idx,
        biome: n.level.biome,
        x: Math.round(x1),
        y: Math.round(y1),
        size: primarySize,
        mirror: idx % 2 === 1,
        kind: 'sticker_primary',
        staggerMs: 0,
        tiltDeg: outerSide < 0 ? -5 : 5,
      });
    }

    // 2. Counter-flank papercraft sticker staggered diagonally across the valley
    const x2 = outerSide < 0 ? mapWidth - edgeInset + 4 : edgeInset - 4;
    const y2 = n.y + (idx % 2 === 0 ? 48 : -44);
    if (!nearAnyBranch(x2, y2) && !nearAnyNodeCenter(x2, y2)) {
      spots.push({
        key: `${n.level.id}-p2`,
        levelId: n.level.id,
        mainIndex: idx,
        biome: n.level.biome,
        x: Math.round(x2),
        y: Math.round(y2),
        size: Math.round(primarySize * 0.88),
        mirror: idx % 2 === 0,
        kind: 'sticker_secondary',
        staggerMs: OVERLAP.primaryMs + 25,
        tiltDeg: outerSide < 0 ? 6 : -6,
      });
    }

    // 3. Handcrafted Paper Mario garden/bunting cutout tucked along the upper shoulder
    const x3 = Math.round(
      outerSide < 0
        ? Math.min(mapWidth - 34, edgeInset + 46)
        : Math.max(34, mapWidth - edgeInset - 46)
    );
    const y3 = Math.round(n.y - 68);
    if (!nearAnyBranch(x3, y3) && !nearAnyNodeCenter(x3, y3)) {
      spots.push({
        key: `${n.level.id}-p3`,
        levelId: n.level.id,
        mainIndex: idx,
        biome: n.level.biome,
        x: x3,
        y: y3,
        size: craftSize,
        mirror: idx % 2 === 1,
        kind: 'craft_garden',
        staggerMs: OVERLAP.primaryMs + 95,
        tiltDeg: outerSide < 0 ? 4 : -4,
      });
    }

    // 4. Handcrafted origami butterfly / pastel ribbon bow accent along the lower shoulder
    const x4 = Math.round(
      outerSide < 0
        ? Math.max(32, mapWidth - edgeInset - 22)
        : Math.min(mapWidth - 32, edgeInset + 22)
    );
    const y4 = Math.round(n.y - 66);
    if (!nearAnyBranch(x4, y4) && !nearAnyNodeCenter(x4, y4) && Math.abs(x4 - x3) >= 48) {
      spots.push({
        key: `${n.level.id}-p4`,
        levelId: n.level.id,
        mainIndex: idx,
        biome: n.level.biome,
        x: x4,
        y: y4,
        size: Math.round(craftSize * 0.92),
        mirror: idx % 2 === 0,
        kind: 'craft_charm',
        staggerMs: OVERLAP.primaryMs + 165,
        tiltDeg: outerSide < 0 ? -7 : 7,
      });
    }
  });

  return spots;
}

/**
 * Lightweight zero-hook die-cut papercraft SVG accents (0 extra WebP KB!) so every stage
 * visibly transforms from jagged alien cracks & hazard shards into lush cut-paper flowers,
 * origami butterflies, pastel washi-tape pennant bunting, and giant cute ribbon bows!
 */
const PaperCraftAccentSvg: React.FC<{
  kind: 'craft_garden' | 'craft_charm';
  alien: boolean;
  healed: boolean;
  size: number;
}> = memo(function PaperCraftAccentSvg({ kind, alien, healed, size }) {
  if (!HAS_SVG) return null;

  if (!healed) {
    // Alien-wrecked state: cracked scorched fissure or jagged smoking debris shard
    if (kind === 'craft_garden') {
      return (
        <Svg width={size} height={size} viewBox="0 0 56 56">
          {/* Dark scorch ring + jagged ground fissure */}
          <Circle cx={28} cy={34} r={18} fill="#1E162B" opacity={0.44} />
          <Path
            d="M 10 35 L 20 29 L 25 36 L 34 25 L 41 33 L 48 29"
            stroke="#160F24"
            strokeWidth={4.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Path
            d="M 10 35 L 20 29 L 25 36 L 34 25 L 41 33 L 48 29"
            stroke={alien ? '#A855F7' : '#FF7A45'}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            opacity={0.72}
          />
          {/* Tiny puff of dark alien smoke */}
          <Circle cx={29} cy={17} r={5.5} fill="#4C3E63" opacity={0.65} />
          <Circle cx={35} cy={12} r={3.8} fill="#6B5A82" opacity={0.5} />
        </Svg>
      );
    }
    return (
      <Svg width={size} height={size} viewBox="0 0 56 56">
        {/* Crooked alien blast shard + warning spark */}
        <Polygon
          points="14,42 22,16 32,26 42,14 38,42"
          fill="#4A3D5C"
          stroke="#231932"
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
        <Polygon points="21,22 27,31 35,20 33,38 19,38" fill="#67587C" />
        <Circle cx={39} cy={13} r={3} fill={alien ? '#C084FC' : '#FBBF24'} opacity={0.85} />
      </Svg>
    );
  }

  // Healed & Overcutesified papercraft art!
  if (alien) {
    if (kind === 'craft_garden') {
      // Pastel washi-tape pennant bunting garland plastered cheerfully over alien surfaces!
      return (
        <Svg width={size} height={size} viewBox="0 0 56 56">
          <Path
            d="M 5 18 Q 28 31, 51 16"
            stroke="#FFFDF6"
            strokeWidth={5}
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M 5 18 Q 28 31, 51 16"
            stroke="#8B6F56"
            strokeWidth={2}
            strokeLinecap="round"
            fill="none"
          />
          <Polygon points="11,21 20,25 13,36" fill="#FF9EAA" stroke="#FFFDF6" strokeWidth={2.2} strokeLinejoin="round" />
          <Polygon points="23,26 33,26 28,39" fill="#FFE066" stroke="#FFFDF6" strokeWidth={2.2} strokeLinejoin="round" />
          <Polygon points="36,24 45,20 43,35" fill="#7CE7D5" stroke="#FFFDF6" strokeWidth={2.2} strokeLinejoin="round" />
          <Circle cx={28} cy={12} r={3.2} fill="#FFF7C2" />
        </Svg>
      );
    }
    // Giant cute pastel coral papercraft ribbon bow + golden star sparkle!
    return (
      <Svg width={size} height={size} viewBox="0 0 56 56">
        <Path
          d="M 28 28 C 18 14, 6 18, 8 30 C 10 40, 20 36, 28 30 Z"
          fill="#FF9EAA"
          stroke="#FFFDF6"
          strokeWidth={3}
          strokeLinejoin="round"
        />
        <Path
          d="M 28 28 C 38 14, 50 18, 48 30 C 46 40, 36 36, 28 30 Z"
          fill="#FFB3C1"
          stroke="#FFFDF6"
          strokeWidth={3}
          strokeLinejoin="round"
        />
        <Path d="M 25 32 L 19 46 L 26 42 Z" fill="#FF7E93" stroke="#FFFDF6" strokeWidth={2} strokeLinejoin="round" />
        <Path d="M 31 32 L 37 46 L 30 42 Z" fill="#FF7E93" stroke="#FFFDF6" strokeWidth={2} strokeLinejoin="round" />
        <Circle cx={28} cy={29} r={6} fill="#FFD166" stroke="#FFFDF6" strokeWidth={2.6} />
        <Circle cx={44} cy={12} r={3} fill="#FFFDF2" />
      </Svg>
    );
  }

  // Healed Earth (Worlds 1–2): cheerful die-cut paper daisies & origami butterfly!
  if (kind === 'craft_garden') {
    return (
      <Svg width={size} height={size} viewBox="0 0 56 56">
        {/* Folded cut-paper grass tuft */}
        <Path
          d="M 11 44 L 17 28 L 23 41 L 28 24 L 34 41 L 40 29 L 45 44 Z"
          fill="#6EB850"
          stroke="#FFFDF6"
          strokeWidth={2.8}
          strokeLinejoin="round"
        />
        {/* Paper daisy #1 */}
        <Circle cx={19} cy={24} r={6.5} fill="#FFFDF6" />
        <Circle cx={19} cy={24} r={3.2} fill="#FFD166" />
        {/* Paper tulip / pink blossom #2 */}
        <Circle cx={36} cy={22} r={6} fill="#FF9EAA" stroke="#FFFDF6" strokeWidth={2.2} />
        <Circle cx={36} cy={22} r={2.4} fill="#FFF6B8" />
        <Circle cx={28} cy={14} r={2.6} fill="#FFFDF2" />
      </Svg>
    );
  }
  // Origami butterfly + sparkling sunlit star
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56">
      <Polygon
        points="28,28 11,15 15,31"
        fill="#FFD166"
        stroke="#FFFDF6"
        strokeWidth={2.8}
        strokeLinejoin="round"
      />
      <Polygon
        points="28,28 45,15 41,31"
        fill="#FF9E80"
        stroke="#FFFDF6"
        strokeWidth={2.8}
        strokeLinejoin="round"
      />
      <Polygon
        points="28,28 17,31 21,42"
        fill="#FFE680"
        stroke="#FFFDF6"
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <Polygon
        points="28,28 39,31 35,42"
        fill="#FFB399"
        stroke="#FFFDF6"
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <Rect x={26.5} y={19} width={3} height={18} rx={1.5} fill="#5C4433" />
      <Circle cx={44} cy={11} r={2.8} fill="#FFFDF2" />
    </Svg>
  );
});

/**
 * Continuous GPU-composited Alien Destruction & Desaturation Gloom Curtain.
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
    ty.value = withTiming(clampedY, { duration: MS.hero + 80, easing: EASE.enterSoft });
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
      d += ` Q ${xMid} 32, ${xLeft} 16`;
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
      d += ` Q ${xMid} 32, ${xRight} 16`;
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
      {/* Deep stormy alien-invasion smog wash over all uncleared terrain (zero backdropFilter readback!) */}
      <View style={styles.gloomTintBase} />

      {/* Lightweight static cut-paper storm smoke wisps hovering inside the alien gloom frontier */}
      {clampedY > 4 && HAS_SVG && (
        <View pointerEvents="none" style={[styles.gloomStormBand, { width: mapWidth }]}>
          <Svg width={mapWidth} height={320} viewBox="0 0 360 320" preserveAspectRatio="none">
            <Circle cx={58} cy={248} r={44} fill="#1A122C" opacity={0.32} />
            <Circle cx={96} cy={258} r={34} fill="#2A1E44" opacity={0.28} />
            <Circle cx={288} cy={222} r={48} fill="#1A122C" opacity={0.3} />
            <Circle cx={246} cy={234} r={32} fill="#2A1E44" opacity={0.26} />
            <Circle cx={154} cy={128} r={54} fill="#1C1430" opacity={0.24} />
            <Circle cx={312} cy={78} r={42} fill="#281C40" opacity={0.24} />
            {/* Tiny alien static sparks lurking in the smog */}
            <Path d="M 74 218 L 80 208 L 86 218 L 80 228 Z" fill="#C084FC" opacity={0.48} />
            <Path d="M 272 184 L 277 176 L 282 184 L 277 192 Z" fill="#A855F7" opacity={0.44} />
          </Svg>
        </View>
      )}

      {/* Handcrafted scalloped golden-pastel "Paper Magic Healing Wave" crest flush with the curtain bottom */}
      {clampedY > 4 && clampedY < mapHeight - 8 && HAS_SVG && (
        <View style={[styles.waveRibbon, { width: mapWidth }]}>
          <Svg width={mapWidth} height={46} viewBox={`0 0 ${mapWidth} 46`}>
            <Path d={wavePath} fill="rgba(22, 16, 38, 0.56)" />
            {/* Warm sunlit glow halo trailing immediately underneath the healing crest */}
            <Path
              d={crestStrokePath}
              stroke="#FFF3B0"
              strokeWidth={14}
              strokeLinecap="round"
              fill="none"
              opacity={0.34}
            />
            <Path
              d={crestStrokePath}
              stroke="#FFE89C"
              strokeWidth={5.2}
              strokeLinecap="round"
              fill="none"
              opacity={0.96}
            />
            <Path
              d={crestStrokePath}
              stroke="#FF9EAA"
              strokeWidth={2.4}
              strokeDasharray="6 7"
              strokeLinecap="round"
              fill="none"
              opacity={0.95}
            />
            {[0.12, 0.31, 0.5, 0.69, 0.88].map((frac, k) => (
              <Circle
                key={k}
                cx={mapWidth * frac}
                cy={k % 2 === 0 ? 24 : 18}
                r={k % 2 === 0 ? 3.8 : 2.8}
                fill={k % 2 === 0 ? '#FFFDF2' : '#FFD166'}
              />
            ))}
          </Svg>
        </View>
      )}
    </Animated.View>
  );
});

/** Single GPU-composited golden craft-paper bead popping in along the unfurling road curve. */
const RoadPaintBead: React.FC<{
  x: number;
  y: number;
  delayMs: number;
  alienWorld: boolean;
}> = memo(function RoadPaintBead({ x, y, delayMs, alienWorld }) {
  const pop = useSharedValue(0);

  useEffect(() => {
    pop.value = 0;
    pop.value = withDelay(
      delayMs,
      withSequence(
        withTiming(1.24, { duration: 110, easing: EASE.enter }),
        withSpring(1, SPRING.snappy)
      )
    );
    return () => cancelAnimation(pop);
  }, [delayMs, pop]);

  const beadStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.value * 2.5),
    transform: [{ scale: pop.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.roadPaintBead,
        {
          left: x - 12,
          top: y - 12,
          backgroundColor: PAPER.gold,
          borderColor: alienWorld ? '#FFB3C1' : PAPER.cream,
        },
        beadStyle,
      ]}
    />
  );
});

const ROAD_BEAD_FRACS = [0.08, 0.18, 0.28, 0.38, 0.48, 0.58, 0.68, 0.78, 0.88, 0.96] as const;

/**
 * 100% cross-platform GPU-composited golden craft-paper ribbon visibly painting itself
 * bead-by-bead along the exact cubic Bézier from `from` -> `to`, led by a glowing magic comet orb!
 */
export const AnimatedRoadSparkleTip: React.FC<{
  from: { x: number; y: number };
  to: { x: number; y: number };
  alienWorld: boolean;
  durationMs?: number;
  still?: boolean;
}> = memo(function AnimatedRoadSparkleTip({
  from,
  to,
  alienWorld,
  durationMs = 540,
  still,
}) {
  const prog = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    cancelAnimation(prog);
    if (still) {
      prog.value = 1;
      return;
    }
    prog.value = 0;
    prog.value = withTiming(1, { duration: durationMs, easing: EASE.enterSoft });
    return () => cancelAnimation(prog);
  }, [durationMs, still, prog]);

  const my = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;

  const beadPoints = useMemo(() => {
    return ROAD_BEAD_FRACS.map(t => {
      const u = 1 - t;
      const cx = u * u * u * from.x + 3 * u * u * t * from.x + 3 * u * t * t * to.x + t * t * t * to.x;
      const cy = u * u * u * from.y + 3 * u * u * t * my + 3 * u * t * t * my + t * t * t * to.y;
      return { x: Math.round(cx), y: Math.round(cy), delayMs: Math.round(t * durationMs * 0.86) };
    });
  }, [from.x, from.y, to.x, to.y, my, durationMs]);

  const orbStyle = useAnimatedStyle(() => {
    const t = prog.value;
    const u = 1 - t;
    // Cubic Bézier sample matching `pathFor`: P0=(from.x,from.y), P1=(from.x,my), P2=(to.x,my), P3=(to.x,to.y)
    const cx = u * u * u * from.x + 3 * u * u * t * from.x + 3 * u * t * t * to.x + t * t * t * to.x;
    const cy = u * u * u * from.y + 3 * u * u * t * my + 3 * u * t * t * my + t * t * t * to.y;
    const alpha = t < 0.08 ? t / 0.08 : t > 0.86 ? Math.max(0, (1 - t) / 0.14) : 1;
    const pulse = 0.85 + Math.sin(t * Math.PI) * 0.55;
    return {
      opacity: alpha,
      transform: [
        { translateX: cx - from.x },
        { translateY: cy - from.y },
        { scale: pulse },
      ],
    };
  });

  if (still || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.roadRibbonLayer]}>
      {beadPoints.map((pt, idx) => (
        <RoadPaintBead
          key={idx}
          x={pt.x}
          y={pt.y}
          delayMs={pt.delayMs}
          alienWorld={alienWorld}
        />
      ))}
      <Animated.View
        testID="map-road-sparkle-tip"
        pointerEvents="none"
        style={[
          styles.roadSparkleTip,
          {
            left: from.x - 16,
            top: from.y - 16,
            backgroundColor: alienWorld ? '#FFB3C1' : '#FFE066',
            borderColor: '#FFFDF5',
          },
          orbStyle,
        ]}
      />
    </View>
  );
});

const CONFETTI_PETALS = [
  { dx: -56, dy: -48, color: '#FFD166', rot: '-28deg', size: 12 },
  { dx: 54, dy: -52, color: '#FF9EAA', rot: '34deg', size: 13 },
  { dx: -68, dy: 6, color: '#8CE9D4', rot: '-46deg', size: 11 },
  { dx: 66, dy: 10, color: '#FFF4C2', rot: '22deg', size: 12 },
  { dx: 6, dy: -68, color: '#FBBF24', rot: '14deg', size: 13 },
  { dx: -34, dy: 44, color: '#FFB3C1', rot: '-18deg', size: 10 },
  { dx: 38, dy: 42, color: '#A7F3D0', rot: '26deg', size: 10 },
  { dx: -26, dy: -62, color: '#FFFDF2', rot: '-12deg', size: 11 },
] as const;

/**
 * Finite one-shot Paper Mario healing burst mounted ONLY on a stage that is actively
 * healing right now: dual expanding golden-pastel cardstock rings + warm sunlit bloom +
 * 8 fluttering origami confetti petals!
 */
export const StageHealShockwave: React.FC<{
  x: number;
  y: number;
  alienWorld: boolean;
  still?: boolean;
}> = memo(function StageHealShockwave({ x, y, alienWorld, still }) {
  const ring = useSharedValue(still ? 1 : 0);
  const ring2 = useSharedValue(still ? 1 : 0);
  const burst = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still) {
      ring.value = 1;
      ring2.value = 1;
      burst.value = 1;
      return;
    }
    ring.value = 0;
    ring2.value = 0;
    burst.value = 0;
    ring.value = withTiming(1, { duration: 540, easing: EASE.enterSoft });
    ring2.value = withDelay(95, withTiming(1, { duration: 580, easing: EASE.enterSoft }));
    burst.value = withDelay(40, withTiming(1, { duration: 640, easing: EASE.enterSoft }));
    return () => {
      cancelAnimation(ring);
      cancelAnimation(ring2);
      cancelAnimation(burst);
    };
  }, [still, ring, ring2, burst]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : Math.max(0, (1 - ring.value) * 0.96),
    transform: [{ scale: 0.25 + ring.value * 2.55 }],
  }));

  const ring2Style = useAnimatedStyle(() => ({
    opacity: ring2.value === 0 ? 0 : Math.max(0, (1 - ring2.value) * 0.85),
    transform: [{ scale: 0.2 + ring2.value * 3.1 }],
  }));

  const p0Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86),
      transform: [
        { translateX: CONFETTI_PETALS[0].dx * t },
        { translateY: CONFETTI_PETALS[0].dy * t + t * t * 22 },
        { scale: 0.55 + Math.sin(t * Math.PI) * 0.78 },
        { rotate: CONFETTI_PETALS[0].rot },
      ],
    };
  });
  const p1Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86),
      transform: [
        { translateX: CONFETTI_PETALS[1].dx * t },
        { translateY: CONFETTI_PETALS[1].dy * t + t * t * 22 },
        { scale: 0.55 + Math.sin(t * Math.PI) * 0.78 },
        { rotate: CONFETTI_PETALS[1].rot },
      ],
    };
  });
  const p2Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86),
      transform: [
        { translateX: CONFETTI_PETALS[2].dx * t },
        { translateY: CONFETTI_PETALS[2].dy * t + t * t * 18 },
        { scale: 0.55 + Math.sin(t * Math.PI) * 0.78 },
        { rotate: CONFETTI_PETALS[2].rot },
      ],
    };
  });
  const p3Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86),
      transform: [
        { translateX: CONFETTI_PETALS[3].dx * t },
        { translateY: CONFETTI_PETALS[3].dy * t + t * t * 18 },
        { scale: 0.55 + Math.sin(t * Math.PI) * 0.78 },
        { rotate: CONFETTI_PETALS[3].rot },
      ],
    };
  });
  const p4Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86),
      transform: [
        { translateX: CONFETTI_PETALS[4].dx * t },
        { translateY: CONFETTI_PETALS[4].dy * t + t * t * 24 },
        { scale: 0.55 + Math.sin(t * Math.PI) * 0.78 },
        { rotate: CONFETTI_PETALS[4].rot },
      ],
    };
  });
  const p5Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86),
      transform: [
        { translateX: CONFETTI_PETALS[5].dx * t },
        { translateY: CONFETTI_PETALS[5].dy * t + t * t * 16 },
        { scale: 0.5 + Math.sin(t * Math.PI) * 0.72 },
        { rotate: CONFETTI_PETALS[5].rot },
      ],
    };
  });
  const p6Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86),
      transform: [
        { translateX: CONFETTI_PETALS[6].dx * t },
        { translateY: CONFETTI_PETALS[6].dy * t + t * t * 16 },
        { scale: 0.5 + Math.sin(t * Math.PI) * 0.72 },
        { rotate: CONFETTI_PETALS[6].rot },
      ],
    };
  });
  const p7Style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86),
      transform: [
        { translateX: CONFETTI_PETALS[7].dx * t },
        { translateY: CONFETTI_PETALS[7].dy * t + t * t * 20 },
        { scale: 0.55 + Math.sin(t * Math.PI) * 0.75 },
        { rotate: CONFETTI_PETALS[7].rot },
      ],
    };
  });

  if (still) return null;

  const petalStyles = [p0Style, p1Style, p2Style, p3Style, p4Style, p5Style, p6Style, p7Style];

  return (
    <View
      testID="map-heal-shockwave"
      pointerEvents="none"
      style={[styles.shockwaveHost, { left: x - 64, top: y - 64 }]}
    >
      <Animated.View
        style={[
          styles.shockwaveRing,
          { borderColor: alienWorld ? '#FF9EAA' : '#FFE066' },
          ringStyle,
        ]}
      />
      <Animated.View
        style={[
          styles.shockwaveRingOuter,
          { borderColor: alienWorld ? '#8CE9D4' : '#FFFDF2' },
          ring2Style,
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
 * during the brief ~600ms moment a stage transitions from Alien Destruction -> Healed!
 */
const AnimatedPaperPopProp: React.FC<{
  spot: HealingPropSpot;
}> = memo(function AnimatedPaperPopProp({ spot }) {
  const alien = isAlienTerritory(spot.biome);
  const isSticker = spot.kind === 'sticker_primary' || spot.kind === 'sticker_secondary';
  const oldSource = alien ? NB3_ENV_ASSETS.mapPropWreckage : NB3_ENV_ASSETS.mapPropCrater;
  const newSource =
    alien && spot.kind === 'sticker_primary'
      ? NB3_ENV_ASSETS.mapPropCutesify
      : NB3_ENV_ASSETS.mapPropBloom;

  const oldSquash = useSharedValue(0);
  const popY = useSharedValue(0.08);
  const popX = useSharedValue(1.36);
  const liftY = useSharedValue(22);
  const popOpacity = useSharedValue(0);

  useEffect(() => {
    // Beat 1: Crater / Wreckage squashes flat and vanishes (Disney Anticipation + Squash)
    oldSquash.value = withDelay(
      spot.staggerMs,
      withTiming(1, { duration: 150, easing: EASE.exit })
    );
    // Beat 2: Origami Bloom / Cutesify Kit / Bunting unfolds out of cardstock with Paper Mario bounce!
    const bloomDelay = spot.staggerMs + 95;
    popOpacity.value = withDelay(bloomDelay, withTiming(1, { duration: 75, easing: EASE.ui }));
    popY.value = withDelay(
      bloomDelay,
      withSequence(
        withTiming(1.22, { duration: 145, easing: EASE.enter }),
        withSpring(1, SPRING.playful)
      )
    );
    popX.value = withDelay(
      bloomDelay,
      withSequence(
        withTiming(0.84, { duration: 145, easing: EASE.enter }),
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
    opacity: Math.max(0, 1 - oldSquash.value * 1.25),
    transform: [
      { scaleX: (spot.mirror ? -1 : 1) * (1 + oldSquash.value * 0.34) },
      { scaleY: Math.max(0.08, 1 - oldSquash.value * 0.9) },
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
      testID={`map-prop-${spot.key}-popping`}
      pointerEvents="none"
      style={[
        styles.propSlot,
        { left: spot.x - half, top: spot.y - half, width: spot.size, height: spot.size },
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, oldStyle]}>
        {isSticker ? (
          <Image
            source={oldSource}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={styles.propImg}
          />
        ) : (
          <PaperCraftAccentSvg
            kind={spot.kind === 'craft_garden' ? 'craft_garden' : 'craft_charm'}
            alien={alien}
            healed={false}
            size={spot.size}
          />
        )}
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, newStyle]}>
        {isSticker ? (
          <Image
            source={newSource}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={styles.propImg}
          />
        ) : (
          <PaperCraftAccentSvg
            kind={spot.kind === 'craft_garden' ? 'craft_garden' : 'craft_charm'}
            alien={alien}
            healed
            size={spot.size}
          />
        )}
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
        const isSticker = spot.kind === 'sticker_primary' || spot.kind === 'sticker_secondary';
        const source = isHealed
          ? alien && spot.kind === 'sticker_primary'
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
                opacity: isHealed ? 0.98 : 0.92,
                transform: [
                  { rotate: `${spot.tiltDeg}deg` },
                  { scaleX: spot.mirror ? -1 : 1 },
                ],
              },
            ]}
          >
            {isSticker ? (
              <Image
                source={source}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={styles.propImg}
              />
            ) : (
              <PaperCraftAccentSvg
                kind={spot.kind === 'craft_garden' ? 'craft_garden' : 'craft_charm'}
                alien={alien}
                healed={isHealed}
                size={spot.size}
              />
            )}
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
    backgroundColor: 'rgba(22, 16, 38, 0.56)',
  },
  gloomStormBand: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 320,
    zIndex: 1,
  },
  waveRibbon: {
    position: 'absolute',
    left: 0,
    bottom: -46,
    height: 46,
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
    width: 128,
    height: 128,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9,
  },
  shockwaveRing: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 5.5,
    backgroundColor: 'rgba(255, 245, 200, 0.28)',
  },
  shockwaveRingOuter: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3,
    backgroundColor: 'transparent',
  },
  confettiPetal: {
    position: 'absolute',
    borderWidth: 1.2,
    borderColor: 'rgba(35, 26, 22, 0.28)',
  },
  roadRibbonLayer: {
    zIndex: 4,
  },
  roadPaintBead: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 3,
    zIndex: 3,
  },
  roadSparkleTip: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3.5,
    zIndex: 8,
  },
});
