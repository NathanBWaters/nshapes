/**
 * The adventure map — a winding papercraft stitched road of 3D corrugated-cardboard
 * pedestals climbing upward through layered cut-paper biomes. Tap a node to open the
 * level preview.
 *
 * Side paths (elite branches, fighter trials, practice) are secrets: a path is
 * not drawn at all until it opens, and the first time the map shows one its
 * trail draws itself out from the level it hangs off and its node pops in.
 * A branch can lead on to further branches.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  View,
  Text,
  ScrollView,
  Pressable,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  Platform,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  cancelAnimation,
} from 'react-native-reanimated';
import {
  ARC,
  BTN_PRESS,
  EASE,
  MS,
  OVERLAP,
  SCALE,
  SPRING,
  STAGGER,
  STAYS,
  reducedMs,
  sampleJumpArcY,
  travelMs,
} from '@/utils/motion';
import Svg, { Path, Circle, Polygon } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedInkLine } from '@/components/InkStrokeDraw';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import {
  CorrugatedPedestal,
  CraftIcon,
  type CraftIconName,
  NB3_ASSETS,
  NB3_SLICES,
  NineSlicePlate,
  PaperTextureLayer,
  WashiTape,
} from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { recordComponentRender } from '@/utils/perfWatchdog';
import { band, sfx } from '@/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName } from '@/types';
import type { AdventureSave, BiomeId, LevelDef } from '../types';
import { MAIN_LEVELS, branchesOf } from '../data/levels';
import {
  MAP_KEYS,
  isMapKeyClaimed,
  isMapKeyReached,
  lockedFighters,
  mapKeyAfter,
  readyMapKeys,
  type MapKeyDef,
} from '../data/mapKeys';
import { BIOMES } from '../data/biomes';
import { BOUNTIES, isBountyUnlocked } from '../data/bounties';
import { levelFoe } from '../data/foes';
import { getFighter } from '../data/fighters';
import { challengeBonusRewardOf, clearRewardOf, unlockablesOf } from '../data/rewards';
import { levelMaxStars } from '../data/levelChallenges';
import {
  freshPaths,
  getFrontierLevel,
  getLockReason,
  highestClearedMainLevelId,
  isBiomeOpen,
  isLevelCleared,
  isLevelMastered,
  isMapAndCampUnlocked,
  levelStarsEarned,
  maxStars,
  openPaths,
  pendingMapHealingLevelIds,
  refundableCoins,
  totalStars,
} from '../progress';
import { companionMapGreeting } from '../coach';
import { BiomeScenery } from './BiomeScenery';
import { MapTiltShiftLens } from './MapTiltShiftLens';
import {
  AlienGloomCurtain,
  AnimatedRoadSparkleTip,
  StageHealShockwave,
  WorldDioramaPropsLayer,
  computeWorldPropSpots,
} from './WorldHealingLayer';
import {
  ActiveTransitRider,
  WorldTransitStation,
  getTransitSpecAfterLevel,
  getTransitSpecBetween,
  type TransitPos,
  type TransitSpec,
} from './WorldTransitDevice';
import CompanionBubble from './CompanionBubble';
import { GoldenKeyArt } from './RescueArt';
import {
  MAP_BANNER_HEIGHT,
  MAP_BIOME_TOP_CLEARANCE,
  MAP_BOTTOM_PAD,
  MAP_BRANCH_AFTER_DY,
  MAP_BRANCH_FIRST_DY,
  MAP_BRANCH_STEP_DY,
  MAP_NODE_KEY_OFFSET_X,
  MAP_NODE_KEY_OFFSET_Y,
  MAP_PEAK_PAD,
  MAP_ROW_SPACING,
  MAP_TRANSIT_BELOW_CLEARANCE,
  MAP_TRANSIT_TO_BANNER_SEAM,
  buildPlacedNodeEnvelope,
  getMapKeyPlacement,
  getMapNodeDisplayX,
  getMapNodeMetrics,
  resolveMinClearClimb,
  type PlacedNodeEnvelope,
} from './mapLayoutGeometry';
import { Bob, INK } from './ui';
import { formatBattleShort, formatNodeBadge, formatVsFoe } from '../battleLabels';
import { SpotlightHelpButton, SpotlightTarget, useSpotlightOptional } from '@/spotlight';

export {
  MAP_MIN_HIT_GAP,
  MAP_MIN_VISUAL_GAP,
  getHeroStageDisplayX,
  getMapKeyPlacement,
  getMapNodeDisplayX,
  getMapNodeHitRect,
  getMapNodeMetrics,
  getMapNodeVisualRect,
  rectSeparationGap,
  rectsClearWithGap,
  type MapNodeMetrics,
  type MapRect,
} from './mapLayoutGeometry';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const ELITE = '#72263A';
/** Practice paths: warm straw-amber, not blood */
const PRACTICE = '#9A6E24';

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_ROAD = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Circle);
const HAS_SVG_POLY = isSvgEl(Svg) && isSvgEl(Polygon);

/**
 * Chamfered cream cardstock pill backing plate for Stars & Coins header badges.
 */
const ChamferedBadgeBackdrop: React.FC<{ wide?: boolean }> = memo(
  function ChamferedBadgeBackdrop({ wide = false }) {
    if (!HAS_SVG_POLY) return null;
    const w = wide ? 96 : 64;
    const h = 32;
    const c = 7.5;
    const pts = [
      `${c},1.2`,
      `${w - c},1.2`,
      `${w - 1.2},${c}`,
      `${w - 1.2},${h - c}`,
      `${w - c},${h - 1.2}`,
      `${c},${h - 1.2}`,
      `1.2,${h - c}`,
      `1.2,${c}`,
    ].join(' ');
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
          <Polygon points={pts} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 1.8)" />
          <Polygon
            points={pts}
            fill={PAPER.stickerWhite}
            stroke="#CBB89A"
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    );
  }
);

/**
 * Downward-notched cream swallowtail bookmark flag for map stage numbers (`1`, `2`, `3`, `4`, `5`),
 * matching the hanging cut-paper pennant tags beneath each pedestal's star row.
 */
const SwallowtailNumberFlag: React.FC<{ label: string; locked?: boolean }> = memo(
  function SwallowtailNumberFlag({ label, locked = false }) {
    const flagW = Math.max(30, label.length * 10 + 16);
    const flagH = 24;
    const notchY = flagH - 5.5;
    const pts = `1.2,1.2 ${flagW - 1.2},1.2 ${flagW - 1.2},${flagH - 1.2} ${(flagW / 2).toFixed(1)},${notchY.toFixed(1)} 1.2,${flagH - 1.2}`;

    return (
      <View
        style={[
          s.numberFlagWrap,
          { minWidth: flagW, height: flagH },
          locked && s.nodeNumberRibbonLocked,
        ]}
        pointerEvents="none"
      >
        {HAS_SVG_POLY ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <Svg width={flagW} height={flagH + 3} viewBox={`0 0 ${flagW} ${flagH + 3}`}>
              <Polygon
                points={pts}
                fill={PAPER.ink}
                fillOpacity={0.2}
                transform="translate(0.5, 2.2)"
              />
              <Polygon
                points={pts}
                fill={locked ? PAPER.creamMuted : PAPER.cream}
                stroke={locked ? '#B49E7E' : '#C6AF8B'}
                strokeWidth={1.3}
                strokeLinejoin="round"
              />
            </Svg>
          </View>
        ) : (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFillObject,
              s.numberFlagFallback,
              locked && { backgroundColor: PAPER.creamMuted },
            ]}
          />
        )}
        <Text style={[s.nodeLabel, locked && { color: PAPER.inkSoft }]}>{label}</Text>
      </View>
    );
  }
);

/** Crisp cut-paper star & clear progress pill perched along the front lip of each map pedestal. */
const MapCraftStarRow: React.FC<{
  stars: number;
  maxStageStars: number;
  cleared: boolean;
  size?: number;
}> = memo(function MapCraftStarRow({ stars, maxStageStars, cleared, size = 18 }) {
  const mastered = maxStageStars > 0 && stars >= maxStageStars;
  return (
    <View
      style={[
        s.stageStarPill,
        cleared && s.stageStarPillCleared,
        mastered && s.stageStarPillMastered,
      ]}
      pointerEvents="none"
    >
      {cleared && <Text style={s.stageClearedCheck}>✓</Text>}
      <Image
        source={stars > 0 ? NB3_ASSETS.mapIconStar : NB3_ASSETS.mapIconStarEmpty}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        style={{ width: size, height: size }}
      />
      <Text
        style={[
          s.stageStarPillText,
          { flexShrink: 1 },
          mastered && s.stageStarPillTextMastered,
        ]}
        numberOfLines={1}
      >
        {stars}/{maxStageStars}
      </Text>
    </View>
  );
});

/** A side path is drawn as dashes this far apart (the SVG trail and the arriving one share it) */
const DASH_STEP = 12;
/** A fresh path waits for the map to scroll to it, then lays one dash at a time, then its node pops */
const ARRIVE = { startMs: 700, dashMs: 55, popMs: 380, tagMs: 2000, betweenMs: 500 } as const;
/** Walking the fighter bubble from the defeated battle node onto its Golden Rescue Key */
const KEY_WALK_MS = 420;

interface Point { x: number; y: number }
interface NodePos { level: LevelDef; x: number; y: number; parent?: Point }
interface KeyPos { keyDef: MapKeyDef; x: number; y: number; from: Point; side: 1 | -1 }
interface BannerPos { biomeIndex: number; y: number; height: number }

const pathColor = (level: LevelDef): string => (level.rules.sandbox ? PRACTICE : ELITE);

/** Where each dash of the trail from `from` to `to` sits, and how it is turned. */
const dashesBetween = (from: Point, to: Point): { points: Point[]; angle: number } => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const count = Math.max(1, Math.floor((len - 1.5) / DASH_STEP) + 1);
  return {
    angle: Math.atan2(dy, dx),
    points: Array.from({ length: count }, (_, k) => {
      const d = 1.5 + k * DASH_STEP;
      return { x: from.x + (dx / len) * d, y: from.y + (dy / len) * d };
    }),
  };
};

/** An open side path and every open path that chains off it, depth first. */
const branchChain = (level: LevelDef, isOpen: (l: LevelDef) => boolean): LevelDef[] => [
  level,
  ...branchesOf(level.id).filter(isOpen).flatMap(b => branchChain(b, isOpen)),
];

/**
 * Bottom-to-top Adventure Map layout:
 * - Level 1-1 starts at the BOTTOM of Sunny Meadow and players climb UPWARDS
 *   toward Starfall Summit (5-5) at the peak!
 * - Each biome's `BannerPos` keeps `y` at the TOP of its vertical band so
 *   `BiomeScenery` renders sky-to-ground upright, while its entrance title
 *   banner sits at the bottom threshold right below that biome's first battle.
 * - Golden Rescue Keys anchor directly ON their battle nodes (never floating on
 *   an empty road) so those battles visibly carry rescue stakes!
 * - Only open side paths take up room: a hidden one leaves no gap to give it away.
 */
/** Measured open-valley S-curve x-fractions for World 1 Stages 1–5 (`11-adventure-map`)
 * giving an airy zig-zag cadence where each focused hero stage sits cleanly in view. */
const MEADOW_OPENING_X_FRAC = [0.48, 0.72, 0.75, 0.5, 0.27] as const;

export const computeMapLayout = (width: number, isOpen: (l: LevelDef) => boolean) => {
  const rawNodes: {
    level: LevelDef;
    x: number;
    climb: number;
    keySide: 1 | -1 | null;
    parent?: { x: number; climb: number };
  }[] = [];
  const rawBranches: { level: LevelDef; x: number; climb: number; parent: { x: number; climb: number } }[] = [];
  const rawBands: { biomeIndex: number; startClimb: number }[] = [];
  const rawTransits: { spec: TransitSpec; x: number; climb: number; fromIndex: number; toIndex: number }[] = [];
  const placed: PlacedNodeEnvelope[] = [];
  let climb = MAP_BOTTOM_PAD;
  let maxPlacedClimb = 0;
  let lastBiome = '';
  const amp = Math.min(92, width * 0.24);
  const mainEdgePad = Math.min(Math.floor(width / 2), Math.max(72, Math.round(width * 0.21)));
  const branchEdgePad = Math.min(Math.floor(width / 2), Math.max(58, Math.round(width * 0.165)));

  const spineLevels = MAIN_LEVELS.filter(l => !l.forkOf);
  const forksByParent = new Map<string, LevelDef[]>();
  for (const l of MAIN_LEVELS) {
    if (!l.forkOf) continue;
    const list = forksByParent.get(l.forkOf);
    if (list) list.push(l);
    else forksByParent.set(l.forkOf, [l]);
  }

  spineLevels.forEach((level, i) => {
    if (level.biome !== lastBiome) {
      const bi = BIOMES.findIndex(b => b.id === level.biome);
      if (rawBands.length === 0) {
        rawBands.push({ biomeIndex: bi, startClimb: 0 });
      } else {
        const transitSpec = getTransitSpecBetween(lastBiome as BiomeId, level.biome);
        if (transitSpec) {
          // Give each inter-world Transit Device dedicated vertical room clear of both the Boss Hero below
          // and the next world's entrance banner above across all widths (240px–560px).
          const transitClimb = Math.max(climb, maxPlacedClimb + MAP_TRANSIT_BELOW_CLEARANCE);
          rawTransits.push({
            spec: transitSpec,
            x: Math.round(width / 2),
            climb: transitClimb,
            fromIndex: Math.max(0, rawNodes.length - 1),
            toIndex: rawNodes.length,
          });
          climb = transitClimb + MAP_TRANSIT_TO_BANNER_SEAM;
        } else {
          // Keep the previous world's highest stage (including a Boss Hero crown) clear of the next world's banner
          climb = Math.max(climb, maxPlacedClimb + MAP_BIOME_TOP_CLEARANCE);
        }
        rawBands.push({ biomeIndex: bi, startClimb: climb });
      }
      climb += MAP_BANNER_HEIGHT;
      lastBiome = level.biome;
    }

    const forkChildren = forksByParent.get(level.id);
    const rawX = forkChildren
      ? Math.round(width / 2)
      : level.biome === 'meadow' && i < MEADOW_OPENING_X_FRAC.length
        ? Math.round(width * MEADOW_OPENING_X_FRAC[i])
        : width / 2 + Math.sin(i * 1.28 - 0.62) * amp;
    const x = Math.round(Math.max(mainEdgePad, Math.min(width - mainEdgePad, rawX)));
    const keyDef = mapKeyAfter(level.id);
    // Anchor Golden Rescue Keys on the roomier flank (tie-breaking RIGHT on centered nodes like 1-4)
    // so ready keys clear their expanded parent Hero Stage & screen edge across all widths (240px–560px).
    const keySide: 1 | -1 | null = keyDef ? (x <= width / 2 ? 1 : -1) : null;

    const desiredMainClimb = climb + MAP_ROW_SPACING / 2;
    const mainEnv = buildPlacedNodeEnvelope(level, x, desiredMainClimb, width, keySide);
    const cyClimb = resolveMinClearClimb(desiredMainClimb, mainEnv, placed);
    mainEnv.climb = cyClimb;
    placed.push(mainEnv);
    maxPlacedClimb = Math.max(maxPlacedClimb, cyClimb);
    rawNodes.push({ level, x, climb: cyClimb, keySide });

    let maxBranchClimb = cyClimb;
    const openBranches = branchesOf(level.id).filter(isOpen);
    openBranches.forEach((b, k) => {
      const roomy = x < width / 2 ? 1 : -1;
      const side = k % 2 === 0 ? roomy : -roomy;
      const branchReach = Math.min(180, Math.round(width * 0.4));
      const bx = Math.round(
        Math.max(branchEdgePad, Math.min(width - branchEdgePad, x + side * branchReach))
      );
      const chain = branchChain(b, isOpen);
      let prevParent = { x, climb: cyClimb };
      chain.forEach((c, depth) => {
        const desiredBranchClimb =
          depth === 0
            ? cyClimb + MAP_BRANCH_FIRST_DY + k * MAP_BRANCH_STEP_DY
            : prevParent.climb + MAP_BRANCH_STEP_DY;
        const branchEnv = buildPlacedNodeEnvelope(c, bx, desiredBranchClimb, width, null);
        const branchClimb = resolveMinClearClimb(desiredBranchClimb, branchEnv, placed);
        branchEnv.climb = branchClimb;
        placed.push(branchEnv);
        maxPlacedClimb = Math.max(maxPlacedClimb, branchClimb);
        maxBranchClimb = Math.max(maxBranchClimb, branchClimb);
        rawBranches.push({ level: c, x: bx, climb: branchClimb, parent: prevParent });
        prevParent = { x: bx, climb: branchClimb };
      });
    });

    // Visible 3-way forked World 5 Finale Peak:
    // Left flank (`5-5B` Nebula Tri-Hydra) + Right flank (`5-5C` Chrono-Architect Zero) +
    // Center Crown apex (`5-5` All the Brains), all branching directly from `5-4`!
    if (forkChildren && forkChildren.length > 0) {
      const bossVisHalfW = getMapNodeMetrics(forkChildren[0], width, false).visualHalfW;
      const forkEdgePad = Math.min(Math.floor(width / 2), bossVisHalfW + 5);
      const leftX = Math.round(Math.max(forkEdgePad, width * 0.195));
      const rightX = Math.round(Math.min(width - forkEdgePad, width * 0.805));
      const centerX = Math.round(width / 2);

      const leftFork = forkChildren.find(f => f.finaleBossSlug === 'nebula-tri-hydra') ?? forkChildren[1] ?? forkChildren[0];
      const rightFork = forkChildren.find(f => f.finaleBossSlug === 'chrono-architect-zero') ?? forkChildren[2] ?? forkChildren[forkChildren.length - 1];
      const centerFork = forkChildren.find(f => f.finaleBossSlug === 'all-the-brains') ?? forkChildren[0];

      // Place Left & Right flanking peaks first at the same symmetric elevation (auto-staggered on <375px),
      // then crown the Center Peak (`All the Brains`) above them to complete the 3-pronged summit trident.
      const flankDesiredClimb = Math.max(cyClimb, maxBranchClimb) + MAP_ROW_SPACING;
      const placedForks = new Set<string>();
      const forkSpecs: { lvl: LevelDef; fx: number; desired: number }[] = [];

      let flankClimb = flankDesiredClimb;
      if (leftFork && !placedForks.has(leftFork.id)) {
        placedForks.add(leftFork.id);
        const env = buildPlacedNodeEnvelope(leftFork, leftX, flankDesiredClimb, width, null);
        const c = resolveMinClearClimb(flankDesiredClimb, env, placed);
        env.climb = c;
        placed.push(env);
        flankClimb = c;
        maxPlacedClimb = Math.max(maxPlacedClimb, c);
        maxBranchClimb = Math.max(maxBranchClimb, c);
        rawNodes.push({ level: leftFork, x: leftX, climb: c, keySide: null, parent: { x, climb: cyClimb } });
      }
      if (rightFork && !placedForks.has(rightFork.id)) {
        placedForks.add(rightFork.id);
        const env = buildPlacedNodeEnvelope(rightFork, rightX, flankClimb, width, null);
        const c = resolveMinClearClimb(flankClimb, env, placed);
        env.climb = c;
        placed.push(env);
        maxPlacedClimb = Math.max(maxPlacedClimb, c);
        maxBranchClimb = Math.max(maxBranchClimb, c);
        rawNodes.push({ level: rightFork, x: rightX, climb: c, keySide: null, parent: { x, climb: cyClimb } });
      }
      if (centerFork && !placedForks.has(centerFork.id)) {
        placedForks.add(centerFork.id);
        const centerDesired = maxBranchClimb + MAP_ROW_SPACING;
        const env = buildPlacedNodeEnvelope(centerFork, centerX, centerDesired, width, null);
        const c = resolveMinClearClimb(centerDesired, env, placed);
        env.climb = c;
        placed.push(env);
        maxPlacedClimb = Math.max(maxPlacedClimb, c);
        maxBranchClimb = Math.max(maxBranchClimb, c);
        rawNodes.push({ level: centerFork, x: centerX, climb: c, keySide: null, parent: { x, climb: cyClimb } });
      }
      for (const extra of forkChildren) {
        if (placedForks.has(extra.id)) continue;
        forkSpecs.push({ lvl: extra, fx: centerX, desired: maxBranchClimb + MAP_ROW_SPACING });
      }
      for (const spec of forkSpecs) {
        const env = buildPlacedNodeEnvelope(spec.lvl, spec.fx, spec.desired, width, null);
        const c = resolveMinClearClimb(spec.desired, env, placed);
        env.climb = c;
        placed.push(env);
        maxPlacedClimb = Math.max(maxPlacedClimb, c);
        maxBranchClimb = Math.max(maxBranchClimb, c);
        rawNodes.push({ level: spec.lvl, x: spec.fx, climb: c, keySide: null, parent: { x, climb: cyClimb } });
      }
    }

    climb =
      openBranches.length > 0 || (forkChildren && forkChildren.length > 0)
        ? Math.max(
            cyClimb + MAP_ROW_SPACING / 2,
            maxBranchClimb + MAP_BRANCH_AFTER_DY - MAP_ROW_SPACING / 2
          )
        : cyClimb + MAP_ROW_SPACING / 2;
  });

  const height = Math.max(climb, maxPlacedClimb + MAP_ROW_SPACING / 2) + MAP_PEAK_PAD;
  const toY = (c: number) => height - c;

  const nodes: NodePos[] = rawNodes.map(n => ({
    level: n.level,
    x: n.x,
    y: toY(n.climb),
    ...(n.parent ? { parent: { x: n.parent.x, y: toY(n.parent.climb) } } : {}),
  }));
  const branches: NodePos[] = rawBranches.map(b => ({
    level: b.level,
    x: b.x,
    y: toY(b.climb),
    parent: { x: b.parent.x, y: toY(b.parent.climb) },
  }));

  const transits: TransitPos[] = rawTransits.map(t => ({
    spec: t.spec,
    x: t.x,
    y: toY(t.climb),
    from: { x: nodes[t.fromIndex].x, y: nodes[t.fromIndex].y },
    to: { x: nodes[t.toIndex].x, y: nodes[t.toIndex].y },
  }));

  // Anchor each Golden Rescue Key directly ON its battle node's roomier flank (`hypot <= 48` invariant)
  const nodeById = new Map(nodes.map((n, idx) => [n.level.id, { node: n, keySide: rawNodes[idx].keySide }]));
  const mapKeys: KeyPos[] = [];
  for (const keyDef of MAP_KEYS) {
    const entry = nodeById.get(keyDef.afterLevel);
    if (!entry) continue;
    const { node: battleNode, keySide } = entry;
    const side: 1 | -1 = keySide ?? (battleNode.x <= width / 2 ? 1 : -1);
    mapKeys.push({
      keyDef,
      x: battleNode.x + side * MAP_NODE_KEY_OFFSET_X,
      y: battleNode.y + MAP_NODE_KEY_OFFSET_Y,
      from: { x: battleNode.x, y: battleNode.y },
      side,
    });
  }

  // Upright biome bands: `y` is the TOP of each band so BiomeScenery stays sky-to-ground upright
  const banners: BannerPos[] = rawBands.map((bandItem, idx) => {
    const endClimb = idx + 1 < rawBands.length ? rawBands[idx + 1].startClimb : height;
    return {
      biomeIndex: bandItem.biomeIndex,
      y: toY(endClimb),
      height: endClimb - bandItem.startClimb,
    };
  });

  return { nodes, branches, mapKeys, banners, transits, height };
};

const pathFor = (nodes: NodePos[]): string => {
  if (nodes.length === 0) return '';
  let d = `M ${nodes[0].x} ${nodes[0].y}`;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1];
    const b = nodes[i];
    const my = (a.y + b.y) / 2;
    d += ` C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
  }
  return d;
};

/** Smooth vertical-tangent cubic Bézier road curve from a fork junction (`5-4`) to one Finale Overlord peak. */
const forkCurveFor = (from: Point, to: Point): string => {
  const my = (from.y + to.y) / 2;
  return `M ${from.x} ${from.y} C ${from.x} ${my}, ${to.x} ${my}, ${to.x} ${to.y}`;
};

/** Complete main road path: continuous spine (`1-1`..`5-4`) plus all 3 forked World 5 Finale boss branches. */
const mainRoadPathFor = (nodes: NodePos[]): string => {
  const spine = nodes.filter(n => !n.level.forkOf);
  const forks = nodes.filter(n => Boolean(n.level.forkOf && n.parent));
  const parts: string[] = [];
  if (spine.length > 0) parts.push(pathFor(spine));
  for (const f of forks) {
    parts.push(forkCurveFor(f.parent!, f));
  }
  return parts.join(' ');
};

interface Props {
  save: AdventureSave;
  onSelectLevel: (level: LevelDef) => void;
  /** Called when the player taps a ready Golden Rescue Key or finishes walking onto one */
  onOpenMapKey?: (keyId: string) => void;
  /** Golden Key id the fighter bubble is walking onto right now (Angry Birds 2 road walk-over) */
  walkingKeyId?: string | null;
  /** Called once the fighter bubble reaches `walkingKeyId` */
  onWalkKeyArrived?: (keyId: string) => void;
  onOpenCamp: () => void;
  onOpenGuide: () => void;
  onExit: () => void;
  highlightLevelId?: string | null;
  /** The arrival of these secret paths has played: remember it, so it plays once */
  onPathsRevealed?: (ids: string[]) => void;
  /** Called once the world-healing catch-up journey reaches `levelId` so the save persists the watermark */
  onMapProgressSeen?: (levelId: string) => void;
  /** False when covered by modals/other tabs so background map animations pause */
  active?: boolean;
  /** Open the Adventure Mode 2–8P Co-Op Party sheet */
  onOpenCoop?: () => void;
  /** Connected players count when in an active Adventure Co-Op party (shows Party N/8 pill) */
  coopPartyCount?: number;
  /** Optional live Co-Op status banner rendered beneath the top bar */
  coopBanner?: React.ReactNode;
}

const AdventureMap: React.FC<Props> = ({
  save,
  onSelectLevel,
  onOpenMapKey,
  walkingKeyId,
  onWalkKeyArrived,
  onOpenCamp,
  onOpenGuide,
  onExit,
  highlightLevelId,
  onPathsRevealed,
  onMapProgressSeen,
  active = true,
  onOpenCoop,
  coopPartyCount = 0,
  coopBanner,
}) => {
  recordComponentRender('AdventureMap');
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const isLive = active && appActive && !reducedMotion;
  const width = Math.min(Math.max(240, winW - insets.left - insets.right), 560);
  const openKey = openPaths(save).map(l => l.id).join(',');
  const { nodes, branches, mapKeys, banners, transits, height } = useMemo(() => {
    const open = new Set(openKey.split(','));
    return computeMapLayout(width, l => open.has(l.id));
  }, [width, openKey]);
  const frontier = getFrontierLevel(save);
  const allMapNodes = useMemo(() => [...nodes, ...branches], [nodes, branches]);
  const nodeById = useMemo(
    () => new Map(allMapNodes.map(n => [n.level.id, n])),
    [allMapNodes]
  );
  const transitByAfterLevel = useMemo(
    () => new Map(transits.map(t => [t.spec.afterLevel, t])),
    [transits]
  );
  const propSpots = useMemo(
    () => computeWorldPropSpots(nodes, branches, width),
    [nodes, branches, width]
  );

  // World-healing progression & catch-up journey state:
  // Computes how many main stages have been cleared vs. where the player last saw the map.
  const highestClearedId = useMemo(() => highestClearedMainLevelId(save), [save]);
  const actualHealedIndex = useMemo(
    () => (highestClearedId ? MAIN_LEVELS.findIndex(l => l.id === highestClearedId) : -1),
    [highestClearedId]
  );
  const pendingHealIds = useMemo(() => pendingMapHealingLevelIds(save), [save]);
  const pendingHealSignature = pendingHealIds.join(',');
  const startHealedIndex = useMemo(() => {
    if (pendingHealIds.length === 0 || reducedMotion) {
      return actualHealedIndex;
    }
    return typeof save.lastSeenMapLevelId === 'string'
      ? MAIN_LEVELS.findIndex(l => l.id === save.lastSeenMapLevelId)
      : -1;
  }, [pendingHealIds.length, reducedMotion, actualHealedIndex, save.lastSeenMapLevelId]);

  const [displayedHealedIndex, setDisplayedHealedIndex] = useState<number>(startHealedIndex);
  const [roadGoldThroughIndex, setRoadGoldThroughIndex] = useState<number>(() =>
    pendingHealIds.length > 0 && !reducedMotion
      ? Math.max(0, startHealedIndex + 1)
      : actualHealedIndex >= 0
        ? actualHealedIndex + 1
        : -1
  );
  const [poppingLevelIds, setPoppingLevelIds] = useState<Set<string>>(() => new Set());
  const [shockwaveLevelId, setShockwaveLevelId] = useState<string | null>(null);
  const [unfurlingRoad, setUnfurlingRoad] = useState<{
    key: number;
    from: Point;
    to: Point;
    alienWorld: boolean;
    durationMs: number;
  } | null>(null);
  // Always start on `pendingHealIds[0]` (Mission X — the exact stage you just cleared / last left off on),
  // NEVER backward on `X - 1`!
  const [catchUpStatus, setCatchUpStatus] = useState<{
    step: number;
    total: number;
    stageId: string;
    celebrating: boolean;
  } | null>(() => {
    if (pendingHealIds.length === 0 || reducedMotion || Boolean(walkingKeyId)) return null;
    const startId = pendingHealIds[0] ?? frontier.id;
    return { step: 0, total: pendingHealIds.length, stageId: startId, celebrating: false };
  });
  const [activeTransitRide, setActiveTransitRide] = useState<{
    key: number;
    transit: TransitPos;
    focusY: number;
  } | null>(null);
  const catchUpTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const transitRideKeyRef = useRef(0);
  const unfurlKeyRef = useRef(0);
  const selectionEpochRef = useRef(0);
  const onMapProgressSeenRef = useRef(onMapProgressSeen);
  onMapProgressSeenRef.current = onMapProgressSeen;

  const clearCatchUpTimers = useCallback(() => {
    catchUpTimersRef.current.forEach(clearTimeout);
    catchUpTimersRef.current = [];
  }, []);

  // Ensure timers always clean up strictly on unmount (never mid-ceremony when unrelated refs update)
  useEffect(() => () => clearCatchUpTimers(), [clearCatchUpTimers]);

  // Interactive diorama focus state:
  // - `selectedLevelId`: the unlocked stage your fighter currently stands on (enlarged golden stage + enlarged enemy + bottom Play CTA)
  // - `cameraFocusId`: the stage the diorama camera centers in the crisp tilt-shift focal band (can also inspect locked foes)
  // Kept decoupled from `catchUpStatus.stageId` so tapping Play or any stage during catch-up never hijacks into an older cleared stage.
  const initialFocusId = highlightLevelId ?? frontier.id;
  const [selectedLevelId, setSelectedLevelId] = useState<string>(() => {
    const candidate = nodeById.get(initialFocusId)?.level;
    return candidate && getLockReason(save, candidate) === null ? candidate.id : frontier.id;
  });
  const [cameraFocusId, setCameraFocusId] = useState<string>(initialFocusId);
  const [selectionEpoch, setSelectionEpoch] = useState(0);
  const [fighterTravel, setFighterTravel] = useState<{
    key: number;
    from: Point;
    to: Point;
    toLevelId: string;
    durationMs: number;
  } | null>(null);

  // Re-sync focus whenever external highlight or frontier advances (skipped while catch-up choreography owns camera)
  const externalSyncKey = `${highlightLevelId ?? ''}:${frontier.id}`;
  const lastExternalSyncKeyRef = useRef(externalSyncKey);
  useEffect(() => {
    if (lastExternalSyncKeyRef.current === externalSyncKey) return;
    lastExternalSyncKeyRef.current = externalSyncKey;
    if (pendingHealIds.length > 0 && !reducedMotion && !walkingKeyId) return;
    const nextId = highlightLevelId ?? frontier.id;
    const candidate = nodeById.get(nextId)?.level;
    const unlockedId = candidate && getLockReason(save, candidate) === null ? candidate.id : frontier.id;
    setSelectedLevelId(unlockedId);
    setCameraFocusId(nextId);
    setFighterTravel(null);
  }, [externalSyncKey, highlightLevelId, frontier.id, nodeById, save, pendingHealIds.length, reducedMotion, walkingKeyId]);

  // Once a post-victory Golden Rescue Key walk finishes (`walkingKeyId` clears to null),
  // smoothly advance the hero stage & camera focus up to the newly unlocked frontier battle!
  const prevWalkingKeyIdRef = useRef<string | null | undefined>(walkingKeyId);
  useEffect(() => {
    const wasWalking = Boolean(prevWalkingKeyIdRef.current);
    prevWalkingKeyIdRef.current = walkingKeyId;
    if (wasWalking && !walkingKeyId) {
      setSelectedLevelId(frontier.id);
      setCameraFocusId(frontier.id);
      setFighterTravel(null);
    }
  }, [walkingKeyId, frontier.id]);

  // Resolve active unlocked battle level (always valid even if save changed)
  const activePlayLevel = useMemo(() => {
    const candidate = nodeById.get(selectedLevelId)?.level;
    if (candidate && getLockReason(save, candidate) === null) return candidate;
    return frontier;
  }, [nodeById, selectedLevelId, save, frontier]);

  const fighterDeckPoint = useCallback(
    (levelId: string): Point | null => {
      const np = nodeById.get(levelId);
      if (!np) return null;
      const metrics = getMapNodeMetrics(np.level, width, true);
      const displayX = getMapNodeDisplayX(np.x, width, np.level, true);
      return { x: displayX - Math.round(metrics.pedW * 0.2), y: np.y - 6 };
    },
    [nodeById, width]
  );

  const onSelectLevelRef = useRef(onSelectLevel);
  onSelectLevelRef.current = onSelectLevel;
  const cameraFocusIdRef = useRef(cameraFocusId);
  cameraFocusIdRef.current = cameraFocusId;
  const activePlayLevelIdRef = useRef(activePlayLevel.id);
  activePlayLevelIdRef.current = activePlayLevel.id;
  const saveRef = useRef(save);
  saveRef.current = save;
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const catchUpStatusRef = useRef(catchUpStatus);
  catchUpStatusRef.current = catchUpStatus;
  const nodeByIdRef = useRef(nodeById);
  nodeByIdRef.current = nodeById;
  const fighterDeckPointRef = useRef(fighterDeckPoint);
  fighterDeckPointRef.current = fighterDeckPoint;
  const transitByAfterLevelRef = useRef(transitByAfterLevel);
  transitByAfterLevelRef.current = transitByAfterLevel;
  const frontierIdRef = useRef(frontier.id);
  frontierIdRef.current = frontier.id;
  const highestClearedIdRef = useRef(highestClearedId);
  highestClearedIdRef.current = highestClearedId;
  const actualHealedIndexRef = useRef(actualHealedIndex);
  actualHealedIndexRef.current = actualHealedIndex;

  /** Immediately finish any in-progress catch-up wave and commit the watermark without overwriting selection. */
  const settleCatchUpSilently = useCallback(() => {
    if (!catchUpStatusRef.current) return;
    clearCatchUpTimers();
    setCatchUpStatus(null);
    setActiveTransitRide(null);
    setFighterTravel(null);
    setUnfurlingRoad(null);
    setPoppingLevelIds(new Set());
    setShockwaveLevelId(null);
    setDisplayedHealedIndex(actualHealedIndexRef.current);
    setRoadGoldThroughIndex(actualHealedIndexRef.current >= 0 ? actualHealedIndexRef.current + 1 : -1);
    if (highestClearedIdRef.current) onMapProgressSeenRef.current?.(highestClearedIdRef.current);
  }, [clearCatchUpTimers]);

  const handleSelectNode = useCallback(
    (level: LevelDef) => {
      // Any direct stage tap settles an in-progress catch-up ceremony immediately so navigation is never blocked.
      if (catchUpStatusRef.current) {
        settleCatchUpSilently();
      }
      const locked = getLockReason(saveRef.current, level) !== null;
      if (locked) {
        if (cameraFocusIdRef.current === level.id) {
          onSelectLevelRef.current(level);
          return;
        }
        sfx('click');
        setCameraFocusId(level.id);
        return;
      }

      // Already focused & fighter is already standing on this stage -> open pre-battle preview!
      if (cameraFocusIdRef.current === level.id && activePlayLevelIdRef.current === level.id) {
        onSelectLevelRef.current(level);
        return;
      }

      // Focus camera on tapped character, hop fighter onto the stage, and enlarge stage & opponent!
      sfx('click');
      const prevId = activePlayLevelIdRef.current;
      const fromPt = fighterDeckPointRef.current(prevId);
      const toPt = fighterDeckPointRef.current(level.id);
      setCameraFocusId(level.id);
      setSelectedLevelId(level.id);
      selectionEpochRef.current += 1;
      const nextEpoch = selectionEpochRef.current;
      setSelectionEpoch(nextEpoch);
      if (!reducedMotionRef.current && prevId !== level.id && fromPt && toPt) {
        const dist = Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y);
        const durationMs = Math.min(360, Math.max(MS.quick, travelMs(MS.move, dist)));
        setFighterTravel({
          key: nextEpoch,
          from: fromPt,
          to: toPt,
          toLevelId: level.id,
          durationMs,
        });
      } else {
        setFighterTravel(null);
      }
    },
    [settleCatchUpSilently]
  );

  const onOpenMapKeyRef = useRef(onOpenMapKey);
  onOpenMapKeyRef.current = onOpenMapKey;
  const handleOpenMapKey = useCallback((keyId: string) => {
    band.cue('keyFound');
    onOpenMapKeyRef.current?.(keyId);
  }, []);

  /** Skip any in-progress multi-stage catch-up healing ceremony and snap cleanly to the frontier. */
  const skipCatchUpCeremony = useCallback(() => {
    clearCatchUpTimers();
    setCatchUpStatus(null);
    setActiveTransitRide(null);
    setFighterTravel(null);
    setUnfurlingRoad(null);
    setPoppingLevelIds(new Set());
    setShockwaveLevelId(null);
    setDisplayedHealedIndex(actualHealedIndexRef.current);
    setRoadGoldThroughIndex(actualHealedIndexRef.current >= 0 ? actualHealedIndexRef.current + 1 : -1);
    const targetId = frontierIdRef.current;
    const candidate = nodeByIdRef.current.get(targetId)?.level;
    const unlockedId = candidate && getLockReason(saveRef.current, candidate) === null ? candidate.id : targetId;
    setSelectedLevelId(unlockedId);
    setCameraFocusId(targetId);
    if (highestClearedIdRef.current) onMapProgressSeenRef.current?.(highestClearedIdRef.current);
  }, [clearCatchUpTimers]);

  // Choreographed Disney + Paper Mario post-battle world healing & catch-up journey!
  //
  // Single win (`queue = [X]`):
  //   - Starts right on Mission X (NEVER back at X - 1!).
  //   - Beat 1 (~220ms): Hero cheers on X -> dual shockwave + confetti erupts -> alien gloom & desaturation
  //     curtain sweeps smoothly UPWARD past X -> 4 Paper Mario props pop up into blooms/bows/bunting ->
  //     golden stitched road visibly UNROLLS forward from X -> X + 1 with sparkling comet tip!
  //   - Beat 2 (~980ms): Hero rides the Inter-World Transit Machine (if X is a World Boss) OR leaps in
  //     ONE clean forward parabolic arc X -> X + 1 as camera glides up to frame X + 1 ready to battle!
  //
  // Multi-battle catch-up (`queue = [X, X+1, ...]`):
  //   - Starts on `X` (where you last saw the map), heals `X` in place, then walks forward stage-by-stage
  //     healing each cleared stage, unfurling each golden road, riding any crossed Transit Machine, and
  //     landing cleanly on the new frontier!
  const lastStartedHealSigRef = useRef<string>('');
  const hasWalkingKey = Boolean(walkingKeyId);
  useEffect(() => {
    if (!active) return;
    if (!pendingHealSignature) {
      setDisplayedHealedIndex(actualHealedIndexRef.current);
      setRoadGoldThroughIndex(actualHealedIndexRef.current >= 0 ? actualHealedIndexRef.current + 1 : -1);
      return;
    }
    // Golden Key walk active (e.g., 1-4, 1-6): pause healing without swallowing the watermark so the
    // player gets their full magical healing wave the instant the Friend Rescue modal closes!
    if (hasWalkingKey) return;

    if (lastStartedHealSigRef.current === pendingHealSignature) return;
    lastStartedHealSigRef.current = pendingHealSignature;

    const queue = pendingHealSignature.split(',').filter(Boolean);
    if (queue.length === 0) return;

    // Reduced motion: snap immediately to healed frontier and commit watermark cleanly.
    if (reducedMotion) {
      setDisplayedHealedIndex(actualHealedIndexRef.current);
      setRoadGoldThroughIndex(actualHealedIndexRef.current >= 0 ? actualHealedIndexRef.current + 1 : -1);
      setCatchUpStatus(null);
      if (highestClearedIdRef.current) onMapProgressSeenRef.current?.(highestClearedIdRef.current);
      return;
    }

    clearCatchUpTimers();
    const total = queue.length;
    const baseIdx =
      typeof saveRef.current.lastSeenMapLevelId === 'string'
        ? MAIN_LEVELS.findIndex(l => l.id === saveRef.current.lastSeenMapLevelId)
        : -1;
    const startId = queue[0];
    setDisplayedHealedIndex(baseIdx);
    setRoadGoldThroughIndex(Math.max(0, baseIdx + 1));
    setCatchUpStatus({ step: 0, total, stageId: startId, celebrating: false });

    const initialPauseMs = total === 1 ? 220 : 200;
    const roadUnfurlMs = total === 1 ? 540 : total <= 4 ? 380 : 260;
    const healHoldMs = total === 1 ? 740 : total <= 4 ? 520 : Math.max(340, Math.floor(2600 / total));
    const interHopMs = total <= 4 ? 300 : 220;

    let cursorMs = initialPauseMs;
    let currentStageId = startId;

    queue.forEach((levelId, qIdx) => {
      const mainIdx = MAIN_LEVELS.findIndex(l => l.id === levelId);
      const isFirstStage = qIdx === 0;

      // For subsequent cleared stages (`qIdx >= 1`), hop forward ONE clean step onto `levelId`
      // unless a World Border Transit Ride just dropped the hero right onto `levelId`.
      if (!isFirstStage && currentStageId !== levelId) {
        const fromId = currentStageId;
        const hopStartMs = cursorMs;
        catchUpTimersRef.current.push(
          setTimeout(() => {
            setUnfurlingRoad(null);
            setRoadGoldThroughIndex(prev => Math.max(prev, mainIdx));
            setCatchUpStatus({ step: qIdx, total, stageId: levelId, celebrating: false });
            const fromPt = fighterDeckPointRef.current(fromId);
            const toPt = fighterDeckPointRef.current(levelId);
            selectionEpochRef.current += 1;
            const nextEpoch = selectionEpochRef.current;
            setSelectionEpoch(nextEpoch);
            if (fromPt && toPt) {
              setFighterTravel({
                key: nextEpoch,
                from: fromPt,
                to: toPt,
                toLevelId: levelId,
                durationMs: interHopMs,
              });
            }
          }, hopStartMs)
        );
        cursorMs += Math.round(interHopMs * 0.78);
      }

      currentStageId = levelId;

      // Beat A: World-Healing Eruption right on `levelId`!
      // Hero cheers in place, alien gloom & desaturation veil sweeps smoothly UPWARD past `levelId`,
      // 4 Paper Mario props pop up into blooms/bows/bunting, and the golden road visibly unrolls forward!
      const healAtMs = cursorMs;
      const transitPos = transitByAfterLevelRef.current.get(levelId);
      const nextMainLevel = MAIN_LEVELS[mainIdx + 1];
      const sameBiomeNext =
        !transitPos && nextMainLevel && !nextMainLevel.forkOf && nextMainLevel.biome === MAIN_LEVELS[mainIdx]?.biome
          ? nextMainLevel
          : null;

      catchUpTimersRef.current.push(
        setTimeout(() => {
          setCatchUpStatus({ step: qIdx + 1, total, stageId: levelId, celebrating: true });
          setDisplayedHealedIndex(prev => Math.max(prev, mainIdx));
          setRoadGoldThroughIndex(prev => Math.max(prev, mainIdx));
          setPoppingLevelIds(prev => {
            const next = new Set(prev);
            next.add(levelId);
            return next;
          });
          setShockwaveLevelId(levelId);

          if (sameBiomeNext) {
            const fromNode = nodeByIdRef.current.get(levelId);
            const toNode = nodeByIdRef.current.get(sameBiomeNext.id);
            if (fromNode && toNode) {
              unfurlKeyRef.current += 1;
              const alienWorld =
                fromNode.level.biome === 'canyon' ||
                fromNode.level.biome === 'peaks' ||
                fromNode.level.biome === 'summit';
              setUnfurlingRoad({
                key: unfurlKeyRef.current,
                from: { x: fromNode.x, y: fromNode.y },
                to: { x: toNode.x, y: toNode.y },
                alienWorld,
                durationMs: roadUnfurlMs,
              });
            }
          }

          const isWorldBoss = Boolean(getTransitSpecAfterLevel(levelId));
          sfx(isWorldBoss || qIdx === total - 1 ? 'unlock' : 'match');
        }, healAtMs)
      );

      cursorMs += healHoldMs;

      // Beat B: Crossing a World Border? Fire the badass Inter-World Transit Machine!
      const destLevel = transitPos ? nodeByIdRef.current.get(transitPos.spec.toLevel)?.level : undefined;
      const canRideTransit = Boolean(
        transitPos && destLevel && getLockReason(saveRef.current, destLevel) === null
      );
      if (transitPos && canRideTransit) {
        const rideStartMs = cursorMs + 80;
        const rideMidMs = rideStartMs + Math.round(transitPos.spec.durationMs * 0.45);
        const rideEndMs = rideStartMs + transitPos.spec.durationMs + 120;

        catchUpTimersRef.current.push(
          setTimeout(() => {
            transitRideKeyRef.current += 1;
            const rk = transitRideKeyRef.current;
            setFighterTravel(null);
            setUnfurlingRoad(null);
            setActiveTransitRide({ key: rk, transit: transitPos, focusY: transitPos.y });
            band.cue('keyFound');
          }, rideStartMs)
        );
        catchUpTimersRef.current.push(
          setTimeout(() => {
            setActiveTransitRide(curr =>
              curr ? { ...curr, focusY: transitPos.to.y } : null
            );
          }, rideMidMs)
        );
        catchUpTimersRef.current.push(
          setTimeout(() => {
            setActiveTransitRide(null);
            setCatchUpStatus(curr =>
              curr ? { ...curr, stageId: transitPos.spec.toLevel, celebrating: false } : null
            );
            sfx('unlock');
          }, rideEndMs)
        );
        currentStageId = transitPos.spec.toLevel;
        cursorMs = rideEndMs + 160;
      }
    });

    // Finale: Hop Fighter forward ONE clean step onto the next frontier stage (`X -> X + 1`),
    // then hand off seamlessly & persist the watermark with ZERO flicker!
    const finalHopMs = 340;
    const hopStartMs = cursorMs;
    const targetId = frontierIdRef.current;
    const needsFinalHop = currentStageId !== targetId;

    if (needsFinalHop) {
      const fromId = currentStageId;
      catchUpTimersRef.current.push(
        setTimeout(() => {
          const fromPt = fighterDeckPointRef.current(fromId);
          const toPt = fighterDeckPointRef.current(targetId);
          const candidate = nodeByIdRef.current.get(targetId)?.level;
          const nextGoldIdx = actualHealedIndexRef.current >= 0 ? actualHealedIndexRef.current + 1 : -1;
          setRoadGoldThroughIndex(nextGoldIdx);
          setCameraFocusId(targetId);
          if (candidate && getLockReason(saveRef.current, candidate) === null) {
            setSelectedLevelId(targetId);
            setCatchUpStatus({ step: total, total, stageId: targetId, celebrating: false });
            selectionEpochRef.current += 1;
            const nextEpoch = selectionEpochRef.current;
            setSelectionEpoch(nextEpoch);
            if (fromPt && toPt) {
              setFighterTravel({
                key: nextEpoch,
                from: fromPt,
                to: toPt,
                toLevelId: targetId,
                durationMs: finalHopMs,
              });
            }
          }
        }, hopStartMs)
      );
    }

    const settleMs = needsFinalHop ? hopStartMs + finalHopMs + 40 : hopStartMs + 60;
    catchUpTimersRef.current.push(
      setTimeout(() => {
        setCameraFocusId(targetId);
        const candidate = nodeByIdRef.current.get(targetId)?.level;
        if (candidate && getLockReason(saveRef.current, candidate) === null) {
          setSelectedLevelId(targetId);
        }
        setRoadGoldThroughIndex(actualHealedIndexRef.current >= 0 ? actualHealedIndexRef.current + 1 : -1);
        setUnfurlingRoad(null);
        setCatchUpStatus(null);
        setPoppingLevelIds(new Set());
        setShockwaveLevelId(null);
        if (highestClearedIdRef.current) onMapProgressSeenRef.current?.(highestClearedIdRef.current);
      }, settleMs)
    );
  }, [active, pendingHealSignature, reducedMotion, hasWalkingKey, clearCatchUpTimers]);

  /** Interactive tap on any unlocked Inter-World Transit Station replays its badass ride anytime! */
  const handlePressTransit = useCallback(
    (transit: TransitPos) => {
      if (catchUpStatus) return;
      const destLevel = nodeById.get(transit.spec.toLevel)?.level;
      const unlocked = Boolean(destLevel && getLockReason(saveRef.current, destLevel) === null);
      if (!unlocked || !destLevel) {
        sfx('click');
        return;
      }
      if (reducedMotionRef.current) {
        sfx('unlock');
        setSelectedLevelId(destLevel.id);
        setCameraFocusId(destLevel.id);
        return;
      }
      clearCatchUpTimers();
      transitRideKeyRef.current += 1;
      const rk = transitRideKeyRef.current;
      setFighterTravel(null);
      setActiveTransitRide({ key: rk, transit, focusY: transit.y });
      band.cue('keyFound');
      catchUpTimersRef.current.push(
        setTimeout(() => {
          setActiveTransitRide(curr => (curr && curr.key === rk ? { ...curr, focusY: transit.to.y } : curr));
        }, Math.round(transit.spec.durationMs * 0.45))
      );
      catchUpTimersRef.current.push(
        setTimeout(() => {
          setActiveTransitRide(curr => (curr && curr.key === rk ? null : curr));
          setSelectedLevelId(destLevel.id);
          setCameraFocusId(destLevel.id);
          sfx('unlock');
        }, transit.spec.durationMs + 80)
      );
    },
    [catchUpStatus, nodeById, clearCatchUpTimers]
  );

  // Exact Y coordinate separating Healed/Cutesified world (below) from Alien-Wrecked gloom (above).
  // Clearing ANY of the 3 World 5 Overlords (`5-5`, `5-5B`, `5-5C`) lifts the gloom completely off Overlord's Citadel.
  const healingLineY = useMemo(() => {
    if (displayedHealedIndex < 0 || nodes.length === 0) return height;
    const healedLevel = MAIN_LEVELS[displayedHealedIndex];
    if (!healedLevel || healedLevel.forkOf || displayedHealedIndex >= MAIN_LEVELS.length - 1) return 0;
    const healedNode = nodeById.get(healedLevel.id);
    const nextLevel = MAIN_LEVELS[displayedHealedIndex + 1];
    const nextNode = nextLevel ? nodeById.get(nextLevel.id) : undefined;
    if (!healedNode) return height;
    if (!nextNode) return 0;
    return Math.round((healedNode.y + nextNode.y) / 2);
  }, [displayedHealedIndex, nodes.length, nodeById, height]);

  const shockwaveNode = shockwaveLevelId ? nodeById.get(shockwaveLevelId) ?? null : null;
  const scrollRef = useRef<ScrollView>(null);
  const stars = totalStars(save);
  const fighter = getFighter(save.selectedFighter);
  const campUnlocked = isMapAndCampUnlocked(save);
  const readyKeys = readyMapKeys(save);
  const firstReadyKey = readyKeys[0] ?? null;
  const hasLockedFriends = lockedFighters(save).length > 0;
  const walkingKey = walkingKeyId ? mapKeys.find(k => k.keyDef.id === walkingKeyId) ?? null : null;
  const completedLevelCount = Math.max(
    save.clearedLevels?.length ?? 0,
    Object.keys(save.stars).length
  );
  const isReturningCampaign = completedLevelCount > 4;
  const showGuideBanner = !isReturningCampaign || firstReadyKey !== null;
  const guideMessage = companionMapGreeting(save, frontier, stars);

  // Secret paths the map is showing for the first time, and when each one arrives
  const freshKey = freshPaths(save).map(l => l.id).join(',');
  const arrivals = useMemo(() => {
    const out = new Map<string, { startMs: number; popMs: number }>();
    let at: number = reducedMotion ? 0 : ARRIVE.startMs;
    for (const b of branches) {
      if (!freshKey.split(',').includes(b.level.id)) continue;
      const trail = reducedMotion ? 0 : dashesBetween(b.parent!, b).points.length * ARRIVE.dashMs;
      out.set(b.level.id, { startMs: at, popMs: at + trail });
      at += trail + (reducedMotion ? 0 : ARRIVE.betweenMs);
    }
    return out;
  }, [branches, freshKey, reducedMotion]);

  // The arrival plays once: a chime as each node lands, then the save remembers it
  const onRevealedRef = useRef(onPathsRevealed);
  onRevealedRef.current = onPathsRevealed;
  useEffect(() => {
    if (arrivals.size === 0) return;
    const ids = [...arrivals.keys()];
    const pops = [...arrivals.values()].map(a => a.popMs);
    const timers = pops.map(ms => setTimeout(() => sfx('unlock'), ms));
    const revealDoneMs = reducedMotion
      ? ARRIVE.tagMs
      : Math.max(...pops) + ARRIVE.popMs + ARRIVE.tagMs;
    timers.push(setTimeout(() => onRevealedRef.current?.(ids), revealDoneMs));
    return () => timers.forEach(clearTimeout);
  }, [arrivals, reducedMotion]);

  // Measure real ScrollView viewport height so the focused stage always centers inside the crisp tilt-shift focal band.
  const [canvasH, setCanvasH] = useState(0);
  const focusId = catchUpStatus ? catchUpStatus.stageId : ([...arrivals.keys()][0] ?? cameraFocusId);
  const visualStageId = catchUpStatus ? catchUpStatus.stageId : activePlayLevel.id;
  const targetY = useMemo(
    () => activeTransitRide?.focusY ?? walkingKey?.y ?? nodeById.get(focusId)?.y,
    [activeTransitRide, walkingKey, nodeById, focusId]
  );
  const scrollYFor = useCallback(
    (y: number) => {
      const viewportH = canvasH > 0 ? canvasH : Math.max(240, winH - 140);
      // Place focused stage dead-center in the tilt-shift focal sweet spot (slightly lower when the top coach note is shown)
      const focalRatio = showGuideBanner ? 0.54 : 0.50;
      const desired = y - viewportH * focalRatio;
      return Math.max(0, Math.min(Math.max(0, height - viewportH), desired));
    },
    [canvasH, winH, height, showGuideBanner]
  );
  const focusTargetKey = `${activeTransitRide ? `transit:${activeTransitRide.key}:${activeTransitRide.focusY}` : focusId}:${walkingKey?.keyDef.id ?? ''}`;
  const didInitialScrollRef = useRef(false);
  const didLayoutScrollRef = useRef(false);
  const lastFocusKeyRef = useRef(focusTargetKey);

  // Exact viewport Y windowing (±560px overscan for zoomed-in ROW=176): mount heavy BiomeScenery SVGs,
  // EnemyAvatar/PressableNodeWrap, and MapKeyNode FighterAvatars ONLY near the visible viewport
  // while keeping exact scroll height and every node/key testID intact for direct E2E taps!
  const initialScrollY = targetY !== undefined ? scrollYFor(targetY) : Math.max(0, height - Math.max(240, winH - 220));
  const [scrollBandAnchorY, setScrollBandAnchorY] = useState<number>(() => Math.round(initialScrollY / 160) * 160);
  const currentScrollYRef = useRef(initialScrollY);
  const cameraPanRafRef = useRef<number | null>(null);
  const lastScrollUpdateMsRef = useRef(0);

  const cancelCameraPan = useCallback(() => {
    if (cameraPanRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(cameraPanRafRef.current);
      cameraPanRafRef.current = null;
    }
  }, []);

  useEffect(() => () => cancelCameraPan(), [cancelCameraPan]);

  const syncScrollWindow = useCallback((y: number) => {
    const bucket = Math.round(Math.max(0, y) / 160) * 160;
    setScrollBandAnchorY(prev => (prev === bucket ? prev : bucket));
  }, []);

  /**
   * Smooth cinema-lens camera glide to `nextY`:
   * - On Web, interpolates along an ease-in-out quartic curve over `MS.panel` (`360ms`) via finite
   *   rAF (cancelled on user drag/unmount) so camera pans never snap in 1 frame.
   * - On Native, delegates to platform spring scrolling (`scrollTo({ animated: true })`).
   */
  const panCameraTo = useCallback(
    (nextY: number, animated: boolean) => {
      cancelCameraPan();
      syncScrollWindow(nextY);
      if (!animated || Platform.OS !== 'web' || typeof requestAnimationFrame !== 'function') {
        currentScrollYRef.current = nextY;
        scrollRef.current?.scrollTo({ y: nextY, animated });
        return;
      }
      const startY = currentScrollYRef.current;
      const delta = nextY - startY;
      if (Math.abs(delta) < 1) {
        currentScrollYRef.current = nextY;
        scrollRef.current?.scrollTo({ y: nextY, animated: false });
        return;
      }
      const durationMs = Math.min(440, Math.max(MS.move, travelMs(MS.panel, Math.abs(delta))));
      let startTs: number | null = null;
      const step = (now: number) => {
        if (startTs === null) startTs = now;
        const elapsed = Math.max(0, now - startTs);
        const u = Math.min(1, elapsed / durationMs);
        // Smooth ease-in-out quart matching CURVE.move
        const eased = u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2;
        const y = startY + delta * eased;
        currentScrollYRef.current = y;
        scrollRef.current?.scrollTo({ y, animated: false });
        if (u < 1) {
          cameraPanRafRef.current = requestAnimationFrame(step);
        } else {
          cameraPanRafRef.current = null;
          currentScrollYRef.current = nextY;
        }
      };
      cameraPanRafRef.current = requestAnimationFrame(step);
    },
    [cancelCameraPan, syncScrollWindow]
  );

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      currentScrollYRef.current = y;
      const now = Date.now();
      if (now - lastScrollUpdateMsRef.current < 80) return;
      lastScrollUpdateMsRef.current = now;
      syncScrollWindow(y);
    },
    [syncScrollWindow]
  );

  const { windowTop, windowBottom, activeBiomeIds } = useMemo(() => {
    const viewportH = Math.max(240, winH - 160);
    const overscan = 560;
    const top = Math.max(0, scrollBandAnchorY - overscan);
    const bottom = scrollBandAnchorY + viewportH + overscan;
    const ids = new Set<string>();
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i];
      if (b.y + b.height >= top && b.y <= bottom) {
        ids.add(BIOMES[b.biomeIndex].id);
      }
    }
    if (ids.size === 0 && banners.length > 0) {
      ids.add(BIOMES[banners[banners.length - 1].biomeIndex].id);
    }
    return { windowTop: top, windowBottom: bottom, activeBiomeIds: ids };
  }, [banners, scrollBandAnchorY, winH]);

  const handleContentSizeChange = useCallback(() => {
    if (didInitialScrollRef.current || targetY === undefined) return;
    didInitialScrollRef.current = true;
    lastFocusKeyRef.current = focusTargetKey;
    panCameraTo(scrollYFor(targetY), false);
  }, [targetY, focusTargetKey, scrollYFor, panCameraTo]);

  useEffect(() => {
    if (targetY === undefined) return;
    if (!didInitialScrollRef.current) {
      didInitialScrollRef.current = true;
      lastFocusKeyRef.current = focusTargetKey;
      panCameraTo(scrollYFor(targetY), false);
      return;
    }
    if (canvasH > 0 && !didLayoutScrollRef.current) {
      didLayoutScrollRef.current = true;
      lastFocusKeyRef.current = focusTargetKey;
      panCameraTo(scrollYFor(targetY), false);
      return;
    }
    if (lastFocusKeyRef.current === focusTargetKey) return;
    lastFocusKeyRef.current = focusTargetKey;
    panCameraTo(scrollYFor(targetY), !reducedMotion);
  }, [targetY, focusTargetKey, reducedMotion, scrollYFor, canvasH, panCameraTo]);

  // Tactile press feedback for the bottom Play Next CTA
  const playPressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(playPressed), [playPressed]);
  const playNextAnimStyle = useAnimatedStyle(() =>
    reducedMotion
      ? { opacity: 1 - playPressed.value * (1 - BTN_PRESS.reducedOpacity) }
      : {
          transform: [
            { translateY: playPressed.value * BTN_PRESS.translateY },
            { scale: 1 - playPressed.value * (1 - BTN_PRESS.scale) },
          ],
        }
  );

  // Split main road into per-world segments so paved roads stop cleanly at each World Boss
  // and resume cleanly after each Inter-World Transit Machine (connected by a glowing warp track!),
  // while preserving the 3-way World 5 Overlord Finale fork (`5-4 -> 5-5 / 5-5B / 5-5C`).
  const roadSegmentsByBiome = useMemo(() => {
    const segs: { biome: BiomeId; all: NodePos[]; healed: NodePos[]; unlockedForks: NodePos[] }[] = [];
    const goldLimit = roadGoldThroughIndex >= 0 ? Math.min(nodes.length, roadGoldThroughIndex + 1) : 0;
    nodes.forEach((n, idx) => {
      let cur = segs[segs.length - 1];
      if (!cur || cur.biome !== n.level.biome) {
        cur = { biome: n.level.biome, all: [], healed: [], unlockedForks: [] };
        segs.push(cur);
      }
      cur.all.push(n);
      if (n.level.forkOf && n.parent) {
        const forkUnlocked = getLockReason(save, n.level) === null;
        const forkHealed = (save.stars[n.level.id] ?? 0) > 0 || (forkUnlocked && !catchUpStatus);
        if (forkHealed) cur.unlockedForks.push(n);
      } else if (idx < goldLimit) {
        cur.healed.push(n);
      }
    });
    return segs;
  }, [nodes, roadGoldThroughIndex, catchUpStatus, save]);
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const seenSpotlightIds = spotlight?.persisted.seenIds;
  const spotlightActive = Boolean(spotlight?.isActive);
  const isNarrow = winW < 420;
  const isVeryNarrow = winW < 360;
  const isShortLandscape = winH > 0 && winH < 500;

  // Smart-gated post-1-3 Adventure Map spotlight (`adv_map_intro` calmly covers Stars + Camp in one tour)
  // Pauses cleanly until any world-healing celebration finishes so the tour never interrupts the magic!
  useEffect(() => {
    if (!triggerTour || !seenSpotlightIds || spotlightActive || !active || !appActive || stars < 1 || walkingKey || catchUpStatus || !campUnlocked) return;
    if (seenSpotlightIds.includes('adv_map_intro')) return;
    const t = setTimeout(() => {
      triggerTour('adv_map_intro', { speaker: fighter.name });
    }, 340);
    return () => clearTimeout(t);
  }, [triggerTour, seenSpotlightIds, spotlightActive, active, appActive, stars, walkingKey, catchUpStatus, campUnlocked, fighter.name]);

  return (
    <View style={[s.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      {/* Warm cream paper top header bar with dashed stitched bottom seam */}
      <View style={[s.topBar, PAPER_SHADOW.md, isNarrow && s.topBarNarrow, isShortLandscape && s.topBarCompact]} testID="map-top-bar">
        <View pointerEvents="none" style={s.barTextureClip}>
          <PaperTextureLayer tone="cream" opacity={0.82} />
        </View>
        <View pointerEvents="none" style={s.topBarStitch} />

        <TouchableOpacity
          onPress={onExit}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          style={s.menuBtn}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Back to menu"
          testID="map-back-menu"
        >
          <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={s.backArrowSlot}>
            <Image
              source={NB3_ASSETS.mapIconBack}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              style={s.topOctagonImg}
            />
          </View>
        </TouchableOpacity>

        <Text style={[s.title, isNarrow && s.titleNarrow]} numberOfLines={1}>
          ADVENTURE
        </Text>

        {spotlight && !spotlight.persisted.disabledAll && (
          <View style={s.helpBadgeWrap}>
            <SpotlightHelpButton tourId="adv_map_intro" compact testID="map-help-btn" />
            <View pointerEvents="none" style={s.helpBadgeCraftOverlay}>
              <Image
                source={NB3_ASSETS.mapIconQuestion}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={s.topHelpImg}
              />
            </View>
          </View>
        )}

        <View style={s.resourceCluster}>
          {onOpenCoop && (
            <TouchableOpacity
              testID="map-coop-btn"
              onPress={() => {
                sfx('click');
                onOpenCoop();
              }}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={
                coopPartyCount > 0
                  ? `Adventure Co-Op Party (${coopPartyCount} of 8 players)`
                  : 'Adventure Co-Op Party'
              }
              style={[
                s.coopPill,
                coopPartyCount > 0 && s.coopPillActive,
                PAPER_SHADOW.sm,
              ]}
            >
              <Icon
                name="lorc/two-shadows"
                size={14}
                color={coopPartyCount > 0 ? PAPER.tealDark : PAPER.ink}
                noShadow
              />
              <Text
                style={[
                  s.coopPillText,
                  coopPartyCount > 0 && s.coopPillTextActive,
                ]}
                numberOfLines={1}
              >
                {coopPartyCount > 0
                  ? `${isVeryNarrow ? '' : 'Party '}${coopPartyCount}/8`
                  : isVeryNarrow
                    ? 'Co-Op'
                    : 'Co-Op'}
              </Text>
            </TouchableOpacity>
          )}
          <SpotlightTarget id="map:stars">
            <View
              style={s.resourceBadge}
              testID="map-stars"
              accessibilityLabel={`${stars} of ${maxStars()} stars`}
            >
              <ChamferedBadgeBackdrop />
              <Image
                source={NB3_ASSETS.mapIconStar}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={s.topStarImg}
              />
              <Text style={s.resourceCount}>{stars}</Text>
            </View>
          </SpotlightTarget>
          {save.coinsUnlocked && (
            <View
              style={s.resourceBadge}
              accessibilityLabel={`${save.coins.toLocaleString()} coins`}
            >
              <ChamferedBadgeBackdrop wide />
              <Image
                source={NB3_ASSETS.mapIconCoins}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={s.topCoinsImg}
              />
              <Text style={s.resourceCount}>{save.coins.toLocaleString()}</Text>
            </View>
          )}
        </View>
      </View>

      {coopBanner}

      {/* Full-height scrollable papercraft diorama map canvas with floating Companion Note */}
      <View
        style={s.mapCanvasWrap}
        onLayout={e => {
          const nextH = Math.round(e.nativeEvent.layout.height);
          if (nextH > 0 && nextH !== canvasH) setCanvasH(nextH);
        }}
      >
        {showGuideBanner && (
          <View
            pointerEvents="box-none"
            style={[s.guideBannerFloat, isShortLandscape && s.guideBannerCompact]}
          >
            <CompanionBubble
              testID="map-guide-banner"
              character={fighter.name}
              text={guideMessage}
              mood={firstReadyKey || stars === 0 ? 'victory' : 'curious'}
              animate={isLive}
              nb3Note
              avatarSize={58}
              onPress={() =>
                firstReadyKey
                  ? handleOpenMapKey(firstReadyKey.id)
                  : onSelectLevel(activePlayLevel)
              }
            />
          </View>
        )}
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ alignItems: 'center' }}
          onContentSizeChange={handleContentSizeChange}
          onScrollBeginDrag={cancelCameraPan}
          onScroll={handleScroll}
          scrollEventThrottle={100}
          showsVerticalScrollIndicator={false}
        >
        <View
          style={[
            { width, height, overflow: 'hidden' },
            Platform.OS === 'web' ? ({ contain: 'layout style' } as ViewStyle) : null,
          ]}
        >
          {banners.map(b => {
            const biome = BIOMES[b.biomeIndex];
            const inWindow = activeBiomeIds.has(biome.id);
            return (
              <View key={biome.id} style={[s.band, { top: b.y, height: b.height, backgroundColor: biome.colors.sky }]}>
                {inWindow ? (
                  <BiomeScenery biome={biome} width={width} height={b.height} isLive={isLive} />
                ) : (
                  <View
                    pointerEvents="none"
                    style={StyleSheet.absoluteFill}
                    testID={`biome-scenery-${biome.id}`}
                  />
                )}
              </View>
            );
          })}

          {/* Continuous GPU Alien Destruction Gloom Curtain + Scalloped Paper-Magic Healing Wave */}
          <AlienGloomCurtain
            mapWidth={width}
            mapHeight={height}
            healingLineY={healingLineY}
            still={reducedMotion}
          />

          {/* Per-stage Paper Mario Pop-Up Diorama Props (Alien Craters/Wreckage → Origami Blooms & Overcutesify Kits!) */}
          <WorldDioramaPropsLayer
            spots={propSpots}
            healedMainIndex={displayedHealedIndex}
            poppingLevelIds={poppingLevelIds}
            windowTop={windowTop}
            windowBottom={windowBottom}
            still={reducedMotion}
          />

          {/* Winding stitched per-world roads + 3-way World 5 Finale fork + glowing inter-world transit conduits */}
          {HAS_SVG_ROAD && (
          <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
            {/* Glowing inter-world warp/flight conduits linking World Boss -> Transit Machine -> Next World Stage 1 */}
            {transits.map(tr => {
              const destLevel = nodeById.get(tr.spec.toLevel)?.level;
              const unlocked = Boolean(destLevel && getLockReason(save, destLevel) === null);
              const d = `M ${tr.from.x} ${tr.from.y} Q ${tr.x} ${(tr.from.y + tr.y) / 2}, ${tr.x} ${tr.y} Q ${tr.x} ${(tr.y + tr.to.y) / 2}, ${tr.to.x} ${tr.to.y}`;
              return (
                <React.Fragment key={`conduit-${tr.spec.id}`}>
                  <Path
                    d={d}
                    stroke={unlocked ? tr.spec.accentColor : '#675A72'}
                    strokeWidth={unlocked ? 14 : 10}
                    fill="none"
                    strokeLinecap="round"
                    opacity={unlocked ? 0.24 : 0.22}
                  />
                  <Path
                    d={d}
                    stroke={unlocked ? PAPER.cream : '#988CA3'}
                    strokeWidth={4.5}
                    fill="none"
                    strokeDasharray="7 9"
                    strokeLinecap="round"
                    opacity={unlocked ? 0.92 : 0.6}
                  />
                </React.Fragment>
              );
            })}

            {/* Per-world stitched roads: alien-charred ahead, sunlit gold + cute pastel craft stitch behind your healing wave! */}
            {roadSegmentsByBiome.map(seg => {
              if (seg.all.length < 2) return null;
              const allD = mainRoadPathFor(seg.all);
              const healedParts: string[] = [];
              if (seg.healed.length >= 2) healedParts.push(pathFor(seg.healed));
              for (const fk of seg.unlockedForks) {
                if (fk.parent) healedParts.push(forkCurveFor(fk.parent, fk));
              }
              const healedD = healedParts.join(' ');
              const isAlienWorld = seg.biome === 'canyon' || seg.biome === 'peaks' || seg.biome === 'summit';
              return (
                <React.Fragment key={`road-${seg.biome}`}>
                  <Path
                    d={allD}
                    stroke="#221A2B"
                    strokeWidth={32}
                    fill="none"
                    strokeLinecap="round"
                    opacity={0.26}
                    transform="translate(0, 4.5)"
                  />
                  <Path d={allD} stroke="#675A72" strokeWidth={28} fill="none" strokeLinecap="round" />
                  <Path d={allD} stroke="#B7ADBF" strokeWidth={25} fill="none" strokeLinecap="round" />
                  <Path d={allD} stroke="#988CA3" strokeWidth={19.5} fill="none" strokeLinecap="round" />
                  <Path
                    d={allD}
                    stroke="#5A4D66"
                    strokeWidth={2.4}
                    fill="none"
                    strokeDasharray="6 9"
                    strokeLinecap="round"
                    opacity={0.68}
                  />
                  {healedD.length > 0 && (
                    <>
                      <Path d={healedD} stroke={PAPER.cream} strokeWidth={26} fill="none" strokeLinecap="round" />
                      <Path
                        d={healedD}
                        stroke={PAPER.goldDark}
                        strokeWidth={22.5}
                        fill="none"
                        strokeLinecap="round"
                        opacity={0.58}
                      />
                      <Path d={healedD} stroke={PAPER.gold} strokeWidth={20} fill="none" strokeLinecap="round" />
                      <Path
                        d={healedD}
                        stroke="#FFFDF5"
                        strokeWidth={2.6}
                        fill="none"
                        strokeDasharray="8 6.5"
                        strokeLinecap="round"
                        opacity={0.96}
                      />
                      {isAlienWorld && (
                        <Path
                          d={healedD}
                          stroke="#FF9EAA"
                          strokeWidth={3.2}
                          fill="none"
                          strokeDasharray="5 12"
                          strokeLinecap="round"
                          opacity={0.92}
                        />
                      )}
                    </>
                  )}
                </React.Fragment>
              );
            })}
            {nodes.map(n => (
              <Circle key={n.level.id} cx={n.x} cy={n.y} r={6} fill={PAPER.kraftRim} opacity={0.18} />
            ))}
            {/* Side paths: cream paper ribbon underlay + stitched burgundy/straw dashes */}
            {branches.filter(b => !arrivals.has(b.level.id)).map(b => (
              <React.Fragment key={b.level.id}>
                <Path
                  d={`M ${b.parent!.x} ${b.parent!.y} L ${b.x} ${b.y}`}
                  stroke={PAPER.cream}
                  strokeWidth={14}
                  strokeLinecap="round"
                  fill="none"
                  opacity={0.84}
                />
                <Path
                  d={`M ${b.parent!.x} ${b.parent!.y} L ${b.x} ${b.y}`}
                  stroke={pathColor(b.level)}
                  strokeWidth={5}
                  strokeDasharray={`5 ${DASH_STEP - 3}`}
                  strokeLinecap="round"
                  fill="none"
                />
              </React.Fragment>
            ))}
            {branches.map(b => {
              const arrival = arrivals.get(b.level.id);
              if (!arrival || !b.parent) return null;
              const drawMs = Math.max(MS.move, arrival.popMs - arrival.startMs);
              return (
                <AnimatedInkLine
                  key={`ink-${b.level.id}`}
                  testID={`secret-path-ink-${b.level.id}`}
                  x1={b.parent.x}
                  y1={b.parent.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={PAPER.gold}
                  strokeWidth={9}
                  durationMs={drawMs}
                  delayMs={arrival.startMs}
                  reduced={reducedMotion}
                />
              );
            })}
          </Svg>
          )}

          {/* A path that just opened draws itself out, dash by dash, from the level it hangs off */}
          {branches.map(b => {
            const arrival = arrivals.get(b.level.id);
            if (!arrival) return null;
            const { points, angle } = dashesBetween(b.parent!, b);
            return points.map((pt, k) => (
              <TrailDash
                key={`${b.level.id}-${k}`}
                at={pt}
                angle={angle}
                color={pathColor(b.level)}
                delay={arrival.startMs + k * ARRIVE.dashMs}
                still={reducedMotion}
              />
            ));
          })}

          {/* Crisp world entrance plaques rendered ABOVE the road & conduits so titles are never obscured */}
          {banners.map(b => {
            const biome = BIOMES[b.biomeIndex];
            const open = isBiomeOpen(save, biome.id);
            const here = MAIN_LEVELS.filter(l => l.biome === biome.id);
            const earned = here.reduce((sum, l) => sum + levelStarsEarned(save, l), 0);
            const totalBiomeStars = Math.max(1, here.reduce((sum, l) => sum + levelMaxStars(l), 0));
            return (
              <View
                key={`title-${biome.id}`}
                pointerEvents="none"
                style={[s.bannerFloatBand, { top: b.y + b.height - 96 }]}
              >
                <View style={[s.banner, PAPER_SHADOW.sm]}>
                  <PaperTextureLayer tone="cream" opacity={0.5} borderRadius={11} />
                  <WashiTape
                    variant="cream"
                    angle={-3}
                    width={44}
                    height={12}
                    opacity={0.76}
                    style={s.bannerTape}
                  />
                  <View pointerEvents="none" style={s.bannerStitch} />
                  <Text style={[s.bannerTitle, { color: biome.colors.ink }]}>
                    {biome.name.toUpperCase()}
                  </Text>
                  <Text style={[s.bannerSub, { color: PAPER.inkMuted }]}>{biome.subtitle}</Text>
                  {open ? (
                    <View
                      style={s.worldProgress}
                      testID={`map-world-progress-${biome.id}`}
                      accessibilityLabel={`${earned} of ${totalBiomeStars} stars in ${biome.name}`}
                    >
                      <WorldProgressBar ratio={earned / totalBiomeStars} reduced={reducedMotion} />
                      <CraftIcon name="star" size={14} />
                      <Text style={[s.worldCount, { color: biome.colors.ink }]}>
                        {earned}/{totalBiomeStars}
                      </Text>
                    </View>
                  ) : (
                    <View style={s.gate}>
                      <CraftIcon name="lock" size={15} />
                      <Text style={s.gateText}>
                        {biome.starGate} ★ to enter · you have {stars}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            );
          })}

          {/* Inter-World Papercraft Transit Machines (Launchpad, UFO Saucer, Hyper-Teleporter, Citadel Cannon) */}
          {transits.map(tr => {
            const destLevel = nodeById.get(tr.spec.toLevel)?.level;
            const transitUnlocked = Boolean(destLevel && getLockReason(save, destLevel) === null);
            const isRidingHere = activeTransitRide?.transit.spec.id === tr.spec.id;
            return (
              <WorldTransitStation
                key={tr.spec.id}
                transit={tr}
                unlocked={transitUnlocked}
                riding={isRidingHere}
                rideKey={activeTransitRide?.key ?? 0}
                inWindow={(tr.y >= windowTop && tr.y <= windowBottom) || isRidingHere}
                still={reducedMotion}
                onPress={handlePressTransit}
              />
            );
          })}

          {/* Sparkling magic comet tip riding the leading edge of the unrolling golden road */}
          {unfurlingRoad && !reducedMotion && (
            <AnimatedRoadSparkleTip
              key={`road-tip-${unfurlingRoad.key}`}
              from={unfurlingRoad.from}
              to={unfurlingRoad.to}
              alienWorld={unfurlingRoad.alienWorld}
              durationMs={unfurlingRoad.durationMs}
              still={reducedMotion}
            />
          )}

          {/* One-shot Paper Mario healing shockwave & confetti burst on the stage currently healing */}
          {shockwaveNode && !reducedMotion && (
            <StageHealShockwave
              key={`heal-burst-${shockwaveNode.level.id}`}
              x={shockwaveNode.x}
              y={shockwaveNode.y}
              alienWorld={
                shockwaveNode.level.biome === 'canyon' ||
                shockwaveNode.level.biome === 'peaks' ||
                shockwaveNode.level.biome === 'summit'
              }
              still={reducedMotion}
            />
          )}

          {/* Side path nodes */}
          {branches.map(n => {
            const lock = getLockReason(save, n.level);
            const locked = lock !== null;
            const nodeCleared = isLevelCleared(save, n.level.id);
            const nodeStars = levelStarsEarned(save, n.level);
            const nodeMaxStars = levelMaxStars(n.level);
            const nodeMastered = isLevelMastered(save, n.level);
            const practice = !!n.level.rules.sandbox;
            const bonus = challengeBonusRewardOf(n.level);
            const hidesLoot =
              !practice &&
              ((!nodeCleared && unlockablesOf(clearRewardOf(n.level)).length > 0) ||
                (nodeStars === 0 && Boolean(bonus && unlockablesOf(bonus).length > 0)));
            const isSelected = !locked && n.level.id === activePlayLevel.id;
            const isCameraInspect = locked && n.level.id === cameraFocusId;
            return (
              <MapNode
                key={n.level.id}
                node={n}
                mapWidth={width}
                stars={nodeStars}
                maxStageStars={nodeMaxStars}
                cleared={nodeCleared}
                mastered={nodeMastered}
                locked={locked}
                comingUp={lock?.kind === 'previous'}
                isNew={!locked && !save.seenMechanics.includes(n.level.introduces)}
                hidesLoot={hidesLoot}
                isFrontier={n.level.id === frontier.id}
                isSelected={isSelected}
                isVisualHero={!locked && n.level.id === visualStageId}
                celebrating={Boolean(catchUpStatus?.celebrating && catchUpStatus.stageId === n.level.id)}
                isCameraInspect={isCameraInspect}
                selectionEpoch={n.level.id === visualStageId ? selectionEpoch : 0}
                fighterArriving={fighterTravel?.toLevelId === n.level.id}
                fighterArrivalDelayMs={fighterTravel?.toLevelId === n.level.id ? Math.round(fighterTravel.durationMs * 0.52) : 0}
                hideAvatar={Boolean(walkingKey) || Boolean(activeTransitRide) || fighterTravel?.toLevelId === n.level.id}
                inWindow={(n.y >= windowTop && n.y <= windowBottom) || arrivals.has(n.level.id) || isSelected || n.level.id === visualStageId || isCameraInspect}
                isLive={isLive}
                onSelectLevel={handleSelectNode}
                fighterName={fighter.name}
                arriveAtMs={arrivals.get(n.level.id)?.popMs}
                still={reducedMotion}
              />
            );
          })}

          {/* Main battle nodes on 3D round corrugated-cardboard pedestals */}
          {nodes.map(n => {
            const lock = getLockReason(save, n.level);
            const locked = lock !== null;
            const nodeCleared = isLevelCleared(save, n.level.id);
            const nodeStars = levelStarsEarned(save, n.level);
            const nodeMaxStars = levelMaxStars(n.level);
            const nodeMastered = isLevelMastered(save, n.level);
            const practice = !!n.level.rules.sandbox;
            const bonus = challengeBonusRewardOf(n.level);
            const hidesLoot =
              !practice &&
              ((!nodeCleared && unlockablesOf(clearRewardOf(n.level)).length > 0) ||
                (nodeStars === 0 && Boolean(bonus && unlockablesOf(bonus).length > 0)));
            const keyOnNode = mapKeyAfter(n.level.id);
            const keyActiveOnNode = Boolean(keyOnNode && !isMapKeyClaimed(save, keyOnNode));
            const isSelected = !locked && n.level.id === activePlayLevel.id;
            const isCameraInspect = locked && n.level.id === cameraFocusId;
            return (
              <MapNode
                key={n.level.id}
                node={n}
                mapWidth={width}
                stars={nodeStars}
                maxStageStars={nodeMaxStars}
                cleared={nodeCleared}
                mastered={nodeMastered}
                locked={locked}
                comingUp={lock?.kind === 'previous'}
                isNew={!locked && !save.seenMechanics.includes(n.level.introduces)}
                hidesLoot={hidesLoot}
                hasKey={keyActiveOnNode}
                isFrontier={n.level.id === frontier.id}
                isSelected={isSelected}
                isVisualHero={!locked && n.level.id === visualStageId}
                celebrating={Boolean(catchUpStatus?.celebrating && catchUpStatus.stageId === n.level.id)}
                isCameraInspect={isCameraInspect}
                selectionEpoch={n.level.id === visualStageId ? selectionEpoch : 0}
                fighterArriving={fighterTravel?.toLevelId === n.level.id}
                fighterArrivalDelayMs={fighterTravel?.toLevelId === n.level.id ? Math.round(fighterTravel.durationMs * 0.52) : 0}
                inWindow={(n.y >= windowTop && n.y <= windowBottom) || n.level.id === frontier.id || isSelected || n.level.id === visualStageId || isCameraInspect}
                hideAvatar={Boolean(walkingKey) || Boolean(activeTransitRide) || fighterTravel?.toLevelId === n.level.id}
                isLive={isLive}
                onSelectLevel={handleSelectNode}
                fighterName={fighter.name}
                still={reducedMotion}
              />
            );
          })}

          {/* Golden Rescue Keys anchored directly ON their battle nodes */}
          {mapKeys.map(kp => {
            const attachedFocused = kp.keyDef.afterLevel === activePlayLevel.id;
            const attachedNode = nodeById.get(kp.keyDef.afterLevel);
            const keyReached = isMapKeyReached(save, kp.keyDef);
            const keyClaimed = isMapKeyClaimed(save, kp.keyDef);
            const keyReady = keyReached && !keyClaimed && hasLockedFriends;
            const expandedShiftX = attachedNode
              ? getMapKeyPlacement(kp, attachedNode, width, attachedFocused, keyReady).focusShiftX
              : 0;
            return (
              <MapKeyNode
                key={kp.keyDef.id}
                item={kp}
                focusShiftX={expandedShiftX}
                reached={keyReached}
                claimed={keyClaimed}
                rescuedFighter={save.claimedMapKeys?.[kp.keyDef.id] ?? null}
                hasLockedFriends={hasLockedFriends}
                inWindow={(kp.y >= windowTop && kp.y <= windowBottom) || attachedFocused}
                isLive={isLive}
                still={reducedMotion}
                onPress={handleOpenMapKey}
              />
            );
          })}

          {/* Badass inter-world Transit Ride choreography (Boost Launchpad / UFO Saucer / Teleporter / Citadel Cannon) */}
          {activeTransitRide && !walkingKey && (
            <ActiveTransitRider
              key={activeTransitRide.key}
              transit={activeTransitRide.transit}
              fighterName={fighter.name}
              still={reducedMotion}
              onArrived={() => {
                setActiveTransitRide(curr => (curr && curr.key === activeTransitRide.key ? null : curr));
              }}
            />
          )}

          {/* Fighter standee hopping along a joyful curved arc onto a newly selected battle stage */}
          {fighterTravel && !walkingKey && !activeTransitRide && (
            <FighterTraveler
              key={fighterTravel.key}
              from={fighterTravel.from}
              to={fighterTravel.to}
              durationMs={fighterTravel.durationMs}
              fighterName={fighter.name}
              size={getMapNodeMetrics(activePlayLevel, width, true).fighterSize}
              still={reducedMotion}
              onArrived={() => {
                setFighterTravel(curr => (curr && curr.key === fighterTravel.key ? null : curr));
              }}
            />
          )}

          {/* Fighter standee walking along the road right onto a newly reached Golden Key */}
          {walkingKey && (
            <KeyWalker
              key={walkingKey.keyDef.id}
              from={walkingKey.from}
              to={{ x: walkingKey.x, y: walkingKey.y }}
              fighterName={fighter.name}
              still={reducedMotion}
              onArrived={() => {
                band.cue('keyFound');
                onWalkKeyArrived?.(walkingKey.keyDef.id);
              }}
            />
          )}
        </View>
      </ScrollView>

        {/* Optical miniature diorama tilt-shift depth-of-field lens (sits beneath floating Coach Note, pointerEvents="none") */}
        <MapTiltShiftLens compact={isShortLandscape} />

        {/* Tasteful skip / status pill while a multi-battle world-healing catch-up journey plays */}
        {catchUpStatus && catchUpStatus.total >= 2 && (
          <View style={s.catchUpOverlay} pointerEvents="box-none">
            <TouchableOpacity
              testID="map-catchup-skip"
              onPress={skipCatchUpCeremony}
              activeOpacity={0.86}
              accessibilityRole="button"
              accessibilityLabel="Skip world healing animation"
              style={[s.catchUpPill, PAPER_SHADOW.sm]}
            >
              <Text style={s.catchUpText}>
                Healing World {catchUpStatus.step}/{catchUpStatus.total} · Skip ▸
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Bottom warm cream paper CTA dock with stitched top seam & overlapping Fighter standee */}
      <View
        style={[
          s.dock,
          PAPER_SHADOW.md,
          isVeryNarrow && s.dockNarrow,
          isShortLandscape && s.dockCompact,
          {
            paddingBottom: Math.max(insets.bottom, isShortLandscape ? 6 : Platform.OS === 'web' ? 12 : 10),
            justifyContent: stars === 0 && !campUnlocked ? 'center' : 'space-between',
          },
        ]}
      >
        <View pointerEvents="none" style={s.barTextureClip}>
          <PaperTextureLayer tone="cream" opacity={0.85} />
        </View>
        <View pointerEvents="none" style={s.dockTopStitch} />

        {stars > 0 && (
          <DockButton
            testID="map-dock-guide"
            craftIcon="book"
            label="Guide"
            onPress={onOpenGuide}
          />
        )}

        <SpotlightTarget id="map:play-next" style={s.playNextSlot}>
          <AnimatedPressable
            testID="map-play-next"
            onPress={() => {
              if (catchUpStatusRef.current) settleCatchUpSilently();
              spotlight?.notifyTargetActivated('map:play-next');
              onSelectLevel(activePlayLevel);
            }}
            onPressIn={() => {
              playPressed.value = withTiming(1, {
                duration: BTN_PRESS.pressInMs,
                easing: EASE.ui,
                ...(reducedMotion ? STAYS : {}),
              });
            }}
            onPressOut={() => {
              playPressed.value = reducedMotion
                ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS })
                : withSpring(0, SPRING.snappy);
            }}
            accessibilityRole="button"
            style={[s.playNextOuter, playNextAnimStyle]}
          >
            {/* Genuine Nano Banana 3 beveled golden stitched craft plaque (9-slice) */}
            <NineSlicePlate
              source={NB3_ASSETS.mapPlayBtnGold}
              slice={NB3_SLICES.mapPlayBtnGold.slice}
              edgeWidth={NB3_SLICES.mapPlayBtnGold.edgeWidth}
              style={s.playNextNb3Plate}
            />

            {/* Foreground row (overflow visible so die-cut Fighter standee peeks cheerfully above!) */}
            <View style={[s.playNextRow, isVeryNarrow && s.playNextRowNarrow]}>
              <View style={[s.playNextAvatarSlot, isVeryNarrow && s.playNextAvatarSlotNarrow]}>
                <FighterAvatar
                  character={fighter.name}
                  size={isVeryNarrow ? 50 : 64}
                  mood="anticipation"
                  animate={isLive}
                  lightweight
                  paperCutout
                  showStandeeBase={false}
                />
              </View>
              <View style={s.playNextCopy}>
                <Text style={[s.playNextLabel, isVeryNarrow && s.playNextLabelNarrow]} numberOfLines={1}>
                  {activePlayLevel.rules.sandbox ? 'Practice Arena' : `Play ${formatBattleShort(activePlayLevel.id)}`}
                </Text>
                <Text style={[s.playNextSub, isVeryNarrow && s.playNextSubNarrow]} numberOfLines={1}>
                  {formatVsFoe(levelFoe(activePlayLevel).name, !!activePlayLevel.rules.sandbox)}
                </Text>
              </View>
            </View>
          </AnimatedPressable>
        </SpotlightTarget>

        {(stars > 0 || campUnlocked) && (
          <SpotlightTarget id="map:camp-btn" enabled={campUnlocked}>
            <DockButton
              testID="map-dock-camp"
              craftIcon="campfire"
              label="Camp"
              onPress={() => {
                spotlight?.notifyTargetActivated('map:camp-btn');
                onOpenCamp();
              }}
              disabled={!campUnlocked}
              badge={
                campUnlocked && (
                  (save.workshopUnlocked && refundableCoins(save) === 0 && save.coins >= 200) ||
                  (save.bountiesUnlocked &&
                    BOUNTIES.some(
                      b =>
                        isBountyUnlocked(save, b) &&
                        !save.completedBounties.includes(b.id) &&
                        b.progress(save) / b.target >= 0.75
                    ))
                )
              }
            />
          </SpotlightTarget>
        )}
      </View>
    </View>
  );
};

/** GPU-only scaleX region star progress fill (zero layout width animation). */
const WorldProgressBar: React.FC<{ ratio: number; reduced: boolean }> = memo(function WorldProgressBar({
  ratio,
  reduced,
}) {
  const clamped = Math.max(0, Math.min(1, ratio));
  const fill = useSharedValue(reduced ? clamped : 0);
  useEffect(() => {
    if (reduced) {
      fill.value = clamped;
      return;
    }
    fill.value = withTiming(clamped, { duration: MS.move, easing: EASE.enterSoft });
    return () => cancelAnimation(fill);
  }, [clamped, reduced, fill]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: fill.value }],
  }));

  return (
    <View style={s.worldTrack}>
      <Animated.View style={[s.worldFill, fillStyle]} />
    </View>
  );
});

/** Die-cut CraftIcon sticker dock button (Guide & Camp) breathing directly on the warm cream dock. */
const DockButton: React.FC<{
  testID?: string;
  craftIcon: CraftIconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  badge?: boolean;
}> = ({ testID, craftIcon, label, onPress, disabled, badge }) => {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);
  const animStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: disabled ? 0.42 : 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity) }
      : {
          opacity: disabled ? 0.42 : 1,
          transform: [{ scale: 1 - pressed.value * (1 - BTN_PRESS.scale) }],
        }
  );
  return (
    <AnimatedPressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => {
        if (disabled) return;
        pressed.value = withTiming(1, {
          duration: BTN_PRESS.pressInMs,
          easing: EASE.ui,
          ...(reduced ? STAYS : {}),
        });
      }}
      onPressOut={() => {
        pressed.value = reduced
          ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS })
          : withSpring(0, SPRING.snappy);
      }}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={[s.dockBtn, animStyle]}
      accessibilityLabel={label}
    >
      <View style={s.dockIconSlot}>
        {disabled ? (
          <Image
            source={NB3_ASSETS.mapIconLock}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={s.dockLockImg}
          />
        ) : craftIcon === 'book' ? (
          <Image
            source={NB3_ASSETS.mapIconGuide}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={s.dockGuideImg}
          />
        ) : craftIcon === 'campfire' ? (
          <Image
            source={NB3_ASSETS.mapIconCampfire}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={s.dockCampImg}
          />
        ) : (
          <CraftIcon name={craftIcon} size={38} sticker stickerBorderPx={3.0} />
        )}
        {badge && <View style={[s.badgeDot, PAPER_SHADOW.sm]} />}
      </View>
      <View style={s.dockLabelPill}>
        <Text style={s.dockLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </AnimatedPressable>
  );
};

/** One dash of a side path, laid down as the path draws itself toward its node. */
const TrailDash: React.FC<{ at: Point; angle: number; color: string; delay: number; still?: boolean }> = ({
  at,
  angle,
  color,
  delay,
  still,
}) => {
  const t = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (!still) {
      t.value = withDelay(delay, withTiming(1, { duration: MS.feedback + 30, easing: EASE.enter }));
    }
    return () => cancelAnimation(t);
  }, [delay, still, t]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [{ rotate: `${angle}rad` }, { scale: 0.4 + 0.6 * t.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[s.dash, { left: at.x - 4, top: at.y - 2.5, backgroundColor: color }, style]}
    />
  );
};

/**
 * A node that was not on the map a moment ago: it pops in, a ring bursts from it, and a tag names the surprise.
 */
const Arrival: React.FC<{ delay: number; size: number; still?: boolean; children: React.ReactNode }> = ({
  delay,
  size,
  still,
  children,
}) => {
  const pop = useSharedValue(still ? 1 : 0);
  const ring = useSharedValue(0);
  const tag = useSharedValue(0);
  useEffect(() => {
    if (still) {
      pop.value = 1;
      ring.value = 0;
      const fadeDur = reducedMs(MS.quick);
      tag.value = withSequence(
        STAYS.reduceMotion,
        withTiming<number>(1, { duration: fadeDur, easing: EASE.ui, ...STAYS }),
        withDelay(
          Math.max(400, ARRIVE.tagMs - 500),
          withTiming<number>(0, { duration: fadeDur, easing: EASE.exitSoft, ...STAYS }),
          STAYS.reduceMotion
        )
      );
      return () => {
        cancelAnimation(pop);
        cancelAnimation(ring);
        cancelAnimation(tag);
      };
    }
    pop.value = withDelay(
      delay,
      withSequence(
        withTiming(1.2, { duration: MS.screen, easing: EASE.enter }),
        withTiming(1, { duration: MS.quick - 20, easing: EASE.enterSoft })
      )
    );
    ring.value = withDelay(delay, withTiming(1, { duration: MS.hero - 80, easing: EASE.enterSoft }));
    tag.value = withDelay(
      delay + MS.feedback,
      withSequence(
        withTiming(1, { duration: MS.quick, easing: EASE.ui }),
        withDelay(ARRIVE.tagMs - 500, withTiming(0, { duration: MS.move, easing: EASE.exitSoft }))
      )
    );
    return () => {
      cancelAnimation(pop);
      cancelAnimation(ring);
      cancelAnimation(tag);
    };
  }, [delay, still, pop, ring, tag]);
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.value * 4),
    transform: [{ scale: pop.value }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : 1 - ring.value,
    transform: [{ scale: 0.6 + ring.value * 1.6 }],
  }));
  const tagStyle = useAnimatedStyle(() => ({
    opacity: tag.value,
    transform: [{ translateY: still ? 0 : (1 - tag.value) * 6 }],
  }));
  return (
    <View style={s.arrival} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[s.arrivalRing, { width: size, height: size, borderRadius: size / 2, top: 6 }, ringStyle]}
      />
      <Animated.View style={[s.arrival, popStyle]} pointerEvents="box-none">
        {children}
      </Animated.View>
      <Animated.View testID="secret-path-reveal" pointerEvents="none" style={[s.secretTag, tagStyle]}>
        <Text style={s.secretTagText}>SECRET PATH!</Text>
      </Animated.View>
    </View>
  );
};

/** Animated press + pulsing halo for a ready Golden Rescue Key (only mounted for ready keys). */
const ReadyMapKeyNode: React.FC<{
  item: KeyPos;
  focusShiftX?: number;
  isLive: boolean;
  still?: boolean;
  onPress: (keyId: string) => void;
}> = memo(function ReadyMapKeyNode({ item, focusShiftX = 0, isLive, still, onPress }) {
  const { keyDef, x, y } = item;

  const shiftX = useSharedValue(focusShiftX);
  useEffect(() => {
    if (still) {
      cancelAnimation(shiftX);
      shiftX.value = focusShiftX;
      return;
    }
    shiftX.value = withTiming(focusShiftX, { duration: MS.move, easing: EASE.enterSoft });
    return () => cancelAnimation(shiftX);
  }, [focusShiftX, still, shiftX]);
  const shiftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shiftX.value }],
  }));

  const halo = useSharedValue(0);
  const appActive = useAppActive();
  const haloLive = isLive && appActive && !still;
  useEffect(() => {
    if (!haloLive) {
      cancelAnimation(halo);
      halo.value = 0;
      return;
    }
    halo.value = 0;
    halo.value = withRepeat(withTiming(1, { duration: MS.hero + MS.panel, easing: EASE.enterSoft }), -1);
    return () => cancelAnimation(halo);
  }, [haloLive, halo]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: halo.value === 0 ? 0 : (1 - halo.value) * 0.72,
    transform: [{ scale: 0.92 + halo.value * 0.65 }],
  }));

  const press = useSharedValue(1);
  useEffect(() => () => cancelAnimation(press), [press]);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));
  const pressIn = () => {
    if (!still) press.value = withTiming(SCALE.press, { duration: MS.feedback / 2, easing: EASE.ui });
  };
  const pressOut = () => {
    if (!still) {
      press.value = withSequence(
        withTiming(SCALE.press, { duration: MS.feedback / 2, easing: EASE.ui }),
        withSpring(1, SPRING.snappy)
      );
    }
  };

  const circle = (
    <Animated.View style={pressStyle}>
      <TouchableOpacity
        testID={`map-key-${keyDef.id}`}
        onPress={() => onPress(keyDef.id)}
        onPressIn={pressIn}
        onPressOut={pressOut}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ disabled: false }}
        accessibilityLabel="Golden Key ready — tap to free a caged friend"
        style={[s.keyCircle, s.keyCircleReady, PAPER_SHADOW.sm]}
      >
        <GoldenKeyArt size={36} dimmed={false} />
      </TouchableOpacity>
    </Animated.View>
  );

  return (
    <Animated.View
      style={[s.keyWrap, { left: x - 54, top: y - 26 }, shiftStyle]}
      pointerEvents="box-none"
    >
      <Animated.View pointerEvents="none" style={[s.keyHalo, haloStyle]} />
      <Bob active={isLive} amount={3} phase={Math.PI * 1.32} periodMs={1320}>
        {circle}
      </Bob>
      <View style={[s.keyReadyTag, PAPER_SHADOW.sm]} pointerEvents="none">
        <Text style={s.keyReadyText}>FREE FRIEND!</Text>
      </View>
    </Animated.View>
  );
});

const MapKeyNode: React.FC<{
  item: KeyPos;
  focusShiftX?: number;
  reached: boolean;
  claimed: boolean;
  rescuedFighter: CharacterName | null;
  hasLockedFriends: boolean;
  inWindow?: boolean;
  isLive: boolean;
  still?: boolean;
  onPress: (keyId: string) => void;
}> = memo(function MapKeyNode({
  item,
  focusShiftX = 0,
  reached,
  claimed,
  rescuedFighter,
  hasLockedFriends,
  inWindow = true,
  isLive,
  still,
  onPress,
}) {
  const { keyDef, x, y } = item;
  const ready = reached && !claimed && hasLockedFriends;
  const shiftTransform = focusShiftX !== 0 ? { transform: [{ translateX: focusShiftX }] } : undefined;

  if (claimed && rescuedFighter) {
    if (!inWindow) {
      return (
        <View
          testID={`map-key-${keyDef.id}`}
          accessibilityLabel={`Golden Key redeemed: freed ${rescuedFighter}`}
          style={[s.keyWrap, { left: x - 54, top: y - 18 }, shiftTransform]}
          pointerEvents="none"
        >
          <View style={s.keyClaimed} />
        </View>
      );
    }
    return (
      <View
        testID={`map-key-${keyDef.id}`}
        accessibilityLabel={`Golden Key redeemed: freed ${rescuedFighter}`}
        style={[s.keyWrap, { left: x - 54, top: y - 18 }, shiftTransform]}
        pointerEvents="none"
      >
        <View style={[s.keyClaimed, PAPER_SHADOW.sm]}>
          <FighterAvatar
            character={rescuedFighter}
            size={28}
            mood="victory"
            animate={false}
            lightweight
            paperCutout
            showStandeeBase={false}
          />
          <View style={s.keyClaimedDot}>
            <Text style={s.keyClaimedDotCheck}>✓</Text>
          </View>
        </View>
      </View>
    );
  }

  if (ready) {
    return (
      <ReadyMapKeyNode
        item={item}
        focusShiftX={focusShiftX}
        isLive={isLive}
        still={still}
        onPress={onPress}
      />
    );
  }

  if (!inWindow) {
    return (
      <View style={[s.keyWrap, { left: x - 54, top: y - 24 }, shiftTransform]} pointerEvents="none">
        <TouchableOpacity
          testID={`map-key-${keyDef.id}`}
          disabled
          onPress={() => onPress(keyDef.id)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{ disabled: true }}
          accessibilityLabel={`Golden Key on ${keyDef.afterLevel} — beat this battle to unlock a friend`}
          style={s.keyDieCutSlot}
        />
      </View>
    );
  }

  return (
    <View style={[s.keyWrap, { left: x - 54, top: y - 24 }, shiftTransform]} pointerEvents="none">
      <TouchableOpacity
        testID={`map-key-${keyDef.id}`}
        disabled
        onPress={() => onPress(keyDef.id)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ disabled: true }}
        accessibilityLabel={`Golden Key on ${keyDef.afterLevel} — beat this battle to unlock a friend`}
        style={s.keyDieCutSlot}
      >
        <Image
          source={NB3_ASSETS.mapIconKey}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={s.keyStickerImg}
        />
      </TouchableOpacity>
      <View style={[s.keyLockedTag, PAPER_SHADOW.sm]} pointerEvents="none">
        <Text style={s.keyLockedText}>WIN KEY</Text>
      </View>
    </View>
  );
});

/**
 * Fighter standee hopping in a joyful curved arc (`sampleJumpArcY`) from the previously selected
 * stage onto a newly tapped stage so the player sees their hero arrive right as the stage & opponent grow.
 */
const FighterTraveler: React.FC<{
  from: Point;
  to: Point;
  durationMs: number;
  fighterName: CharacterName;
  size: number;
  still?: boolean;
  onArrived: () => void;
}> = ({ from, to, durationMs, fighterName, size, still, onArrived }) => {
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;
  const progress = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still) {
      onArrivedRef.current();
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: durationMs, easing: EASE.move });
    const t = setTimeout(() => onArrivedRef.current(), durationMs + 16);
    return () => {
      clearTimeout(t);
      cancelAnimation(progress);
    };
  }, [durationMs, still, progress]);

  const dx = from.x - to.x;
  const dy = from.y - to.y;
  const hopLift = Math.min(40, Math.max(24, Math.round(Math.hypot(dx, dy) * 0.16)));

  const style = useAnimatedStyle(() => {
    const t = progress.value;
    const tx = dx * (1 - t);
    const ty = dy * (1 - t) + sampleJumpArcY(t, hopLift, ARC.jumpApexT);
    const stretch = 1 + Math.sin(Math.PI * t) * 0.08;
    const squash = 1 / Math.sqrt(stretch);
    // Clean 2-frame dissolve right onto the stationary standee so handoff has zero pop-out
    const handoffOpacity = t <= 0.9 ? 1 : Math.max(0, 1 - (t - 0.9) / 0.1);
    return {
      opacity: handoffOpacity,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scaleX: squash },
        { scaleY: stretch },
      ],
    };
  });

  return (
    <Animated.View
      testID="map-fighter-traveler"
      pointerEvents="none"
      style={[
        s.fighterTraveler,
        {
          left: to.x - Math.round(size / 2),
          top: to.y - Math.round(size * 0.72),
          width: size,
          height: size,
        },
        style,
      ]}
    >
      <FighterAvatar
        character={fighterName}
        size={size}
        mood="anticipation"
        animate={false}
        lightweight
        paperCutout
        showStandeeBase
      />
    </Animated.View>
  );
};

/** Finite spring expansion wrapper mounted ONLY when a stage is selected as the active Hero Stage. */
const HeroStagePop: React.FC<{
  epoch: number;
  still?: boolean;
  children: React.ReactNode;
}> = memo(function HeroStagePop({ epoch, still, children }) {
  const scale = useSharedValue(epoch > 0 && !still ? 0.72 : 1);

  useEffect(() => {
    if (still || epoch === 0) {
      cancelAnimation(scale);
      scale.value = 1;
      return;
    }
    scale.value = 0.72;
    scale.value = withDelay(OVERLAP.primaryMs, withSpring(1, SPRING.lively));
    return () => cancelAnimation(scale);
  }, [epoch, still, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={style} pointerEvents="box-none">
      {children}
    </Animated.View>
  );
});

/** Opponent standee swells noticeably larger right as the Fighter hops onto the selected stage. */
const HeroEnemyPop: React.FC<{
  epoch: number;
  delayMs: number;
  still?: boolean;
  children: React.ReactNode;
}> = memo(function HeroEnemyPop({ epoch, delayMs, still, children }) {
  const scale = useSharedValue(epoch > 0 && !still ? 0.76 : 1);

  useEffect(() => {
    if (still || epoch === 0) {
      cancelAnimation(scale);
      scale.value = 1;
      return;
    }
    scale.value = 0.76;
    scale.value = withDelay(Math.max(OVERLAP.secondaryMs, delayMs), withSpring(1, SPRING.playful));
    return () => cancelAnimation(scale);
  }, [epoch, delayMs, still, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={style} pointerEvents="none">
      {children}
    </Animated.View>
  );
});

/** Gentle inspect zoom when tapping a locked coming-up character to bring them into camera focus. */
const LockedInspectPop: React.FC<{
  still?: boolean;
  children: React.ReactNode;
}> = memo(function LockedInspectPop({ still, children }) {
  const scale = useSharedValue(still ? 1.08 : 0.96);
  useEffect(() => {
    if (still) {
      scale.value = 1.08;
      return;
    }
    scale.value = withSpring(1.08, SPRING.snappy);
    return () => cancelAnimation(scale);
  }, [still, scale]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return (
    <Animated.View style={style} pointerEvents="box-none">
      {children}
    </Animated.View>
  );
});

/** Fighter standee smoothly walking from `afterLevel` onto a newly reached Golden Rescue Key. */
const KeyWalker: React.FC<{
  from: Point;
  to: Point;
  fighterName: CharacterName;
  still?: boolean;
  onArrived: () => void;
}> = ({ from, to, fighterName, still, onArrived }) => {
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;
  const dx = useSharedValue(still ? 0 : from.x - to.x);
  const dy = useSharedValue(still ? 0 : from.y - to.y);
  const hop = useSharedValue(1);

  useEffect(() => {
    if (still) {
      const t = setTimeout(() => onArrivedRef.current(), STAGGER.item);
      return () => clearTimeout(t);
    }
    dx.value = withTiming(0, { duration: KEY_WALK_MS, easing: EASE.enterSoft });
    dy.value = withTiming(0, { duration: KEY_WALK_MS, easing: EASE.enterSoft });
    hop.value = withSequence(
      withTiming(1.12, { duration: KEY_WALK_MS / 2, easing: EASE.enter }),
      withTiming(1, { duration: KEY_WALK_MS / 2, easing: EASE.ui })
    );
    const t = setTimeout(() => onArrivedRef.current(), KEY_WALK_MS + STAGGER.item);
    return () => {
      clearTimeout(t);
      cancelAnimation(dx);
      cancelAnimation(dy);
      cancelAnimation(hop);
    };
  }, [still, dx, dy, hop]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: hop.value }],
  }));

  return (
    <Animated.View
      testID="map-key-walker"
      pointerEvents="none"
      style={[s.keyWalker, { left: to.x - 22, top: to.y - 26 }, style]}
    >
      <FighterAvatar
        character={fighterName}
        size={44}
        mood="victory"
        animate={false}
        lightweight
        paperCutout
        showStandeeBase
      />
    </Animated.View>
  );
};

/** Animated spring-press wrapper mounted only for unlocked map nodes (keeps 30+ locked nodes zero-hook!). */
const PressableNodeWrap: React.FC<{
  still?: boolean;
  children: (handlers: { onPressIn: () => void; onPressOut: () => void }) => React.ReactNode;
}> = memo(function PressableNodeWrap({ still, children }) {
  const press = useSharedValue(1);
  useEffect(() => () => cancelAnimation(press), [press]);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));
  const onPressIn = () => {
    if (!still) press.value = withTiming(SCALE.press, { duration: MS.feedback / 2, easing: EASE.ui });
  };
  const onPressOut = () => {
    if (!still) {
      press.value = withSequence(
        withTiming(SCALE.press, { duration: MS.feedback / 2, easing: EASE.ui }),
        withSpring(1, SPRING.snappy)
      );
    }
  };
  return (
    <Animated.View style={pressStyle} pointerEvents="box-none">
      {children({ onPressIn, onPressOut })}
    </Animated.View>
  );
});

const MapNode: React.FC<{
  node: NodePos;
  mapWidth: number;
  stars: number;
  maxStageStars: number;
  cleared: boolean;
  mastered: boolean;
  locked: boolean;
  comingUp: boolean;
  isNew: boolean;
  hidesLoot: boolean;
  hasKey?: boolean;
  isFrontier: boolean;
  /** True when this unlocked battle stage is the player's currently selected target */
  isSelected: boolean;
  /** True when the enlarged golden hero podium & fighter standee should visually render here (tracks catch-up wave) */
  isVisualHero?: boolean;
  /** True while the hero is actively cheering on this stage as the world heals around them */
  celebrating?: boolean;
  /** True when the player tapped this locked node to inspect it in camera focus */
  isCameraInspect?: boolean;
  /** Increments on interactive selection to trigger stage & opponent grow springs */
  selectionEpoch?: number;
  /** True while FighterTraveler is mid-hop toward this newly selected stage */
  fighterArriving?: boolean;
  /** Delay before opponent swells larger so it answers the Fighter landing on stage */
  fighterArrivalDelayMs?: number;
  /** True when inside the visible biome window ±1 buffer (off-screen nodes render zero-hook shells) */
  inWindow?: boolean;
  hideAvatar?: boolean;
  isLive: boolean;
  onSelectLevel: (level: LevelDef) => void;
  fighterName: CharacterName;
  arriveAtMs?: number;
  still?: boolean;
}> = memo(function MapNode({
  node,
  mapWidth,
  stars,
  maxStageStars,
  cleared,
  mastered,
  locked,
  comingUp,
  isNew,
  hidesLoot,
  hasKey,
  isFrontier,
  isSelected,
  isVisualHero,
  celebrating = false,
  isCameraInspect = false,
  selectionEpoch = 0,
  fighterArriving = false,
  fighterArrivalDelayMs = 0,
  inWindow = true,
  hideAvatar,
  isLive,
  onSelectLevel,
  fighterName,
  arriveAtMs,
  still,
}) {
  const { level, x, y } = node;
  const foe = levelFoe(level);
  const side = !!level.branchOf;
  const practice = !!level.rules.sandbox;
  const elite = side && !practice;
  const isHeroStage = (isVisualHero ?? isSelected) && !locked;
  const isAccessibleSelected = isSelected && !locked;

  // Single-source-of-truth geometry shared with `computeMapLayout` so hit boxes & pedestals never overlap.
  const metrics = getMapNodeMetrics(level, mapWidth, isHeroStage, Boolean(hasKey && !locked));
  const { pedW, pedH, pedDepth, enemySize, fighterSize, hitTopPad, hitW, hitH, roadAnchorOffsetY, wrapW } = metrics;
  const displayX = getMapNodeDisplayX(x, mapWidth, level, isHeroStage);

  // Off-screen shell: zero Reanimated hooks, zero EnemyAvatar/CorrugatedPedestal SVGs, testID & tap intact!
  if (!inWindow && !isFrontier && !isSelected && !isCameraInspect && arriveAtMs === undefined) {
    return (
      <View style={[s.nodeWrap, { width: wrapW, left: displayX - wrapW / 2, top: y - roadAnchorOffsetY }]} pointerEvents="box-none">
        <TouchableOpacity
          testID={`map-node-${level.id}`}
          onPress={() => onSelectLevel(level)}
          activeOpacity={0.88}
          accessibilityLabel={`${formatBattleShort(level.id)} ${formatVsFoe(foe.name, practice)}${locked ? ' locked' : ''}`}
          accessibilityState={{ selected: false }}
          style={{ width: hitW, height: hitH, alignItems: 'center', justifyContent: 'flex-end' }}
        >
          {hidesLoot && (
            <View
              pointerEvents="none"
              testID={`map-loot-${level.id}`}
              accessibilityLabel="A reward is still hidden here"
            />
          )}
        </TouchableOpacity>
        <View style={s.nodeMeta} pointerEvents="none">
          <Text style={[s.nodeLabel, locked && { color: PAPER.inkMuted }]}>{formatNodeBadge(level.id)}</Text>
        </View>
      </View>
    );
  }

  const topColor = locked
    ? PAPER.creamMuted
    : practice
      ? '#FAF0CC'
      : elite
        ? '#F6E2E6'
        : mastered
          ? '#FFF6D4'
          : isHeroStage || isFrontier
            ? '#FFF9E2'
            : PAPER.cream;

  const accentColor = locked
    ? PAPER.kraftDark
    : practice
      ? PRACTICE
      : elite
        ? ELITE
        : isHeroStage || isFrontier || hasKey
          ? PAPER.gold
          : mastered
            ? '#DFB53A'
            : PAPER.kraft;

  const renderNodeTouchable = (handlers?: { onPressIn: () => void; onPressOut: () => void }) => (
    <TouchableOpacity
      testID={`map-node-${level.id}`}
      onPress={() => onSelectLevel(level)}
      onPressIn={handlers?.onPressIn}
      onPressOut={handlers?.onPressOut}
      activeOpacity={0.88}
      accessibilityLabel={`${formatBattleShort(level.id)} ${formatVsFoe(foe.name, practice)}${locked ? ' locked' : ''}`}
      accessibilityState={{ selected: isAccessibleSelected }}
      style={[s.pedestalHit, { width: hitW, paddingTop: hitTopPad }]}
    >
      <View pointerEvents="none" style={s.pedestalArtWrap}>
        <CorrugatedPedestal
          variant="round"
          width={pedW}
          height={pedH}
          depth={pedDepth}
          topColor={topColor}
          accentColor={accentColor}
          active={isHeroStage || Boolean(hasKey && !locked)}
          locked={locked}
          stitched
        >
          {isHeroStage ? (
            <View style={s.heroDeckRow} pointerEvents="none">
              {/* Player Fighter standing on the left deck of the enlarged golden stage */}
              <View
                testID="map-fighter-standee"
                style={[s.heroFighterSlot, { opacity: hideAvatar ? 0 : 1 }]}
              >
                <Bob amount={3} active={isLive && !hideAvatar} phase={Math.PI * 0.78} periodMs={1540}>
                  <FighterAvatar
                    character={fighterName}
                    size={fighterSize}
                    mood={celebrating ? 'victory' : 'anticipation'}
                    animate={isLive && !hideAvatar}
                    lightweight
                    paperCutout
                    showStandeeBase
                  />
                </Bob>
              </View>
              {/* Battle Opponent standing on the right deck, scaled up larger when selected! */}
              <View style={s.heroEnemySlot}>
                <HeroEnemyPop epoch={selectionEpoch} delayMs={fighterArrivalDelayMs} still={still}>
                  <EnemyAvatar
                    enemy={foe}
                    size={enemySize}
                    mood={celebrating ? 'defeat' : 'menacing'}
                    lightweight={!isLive}
                    animate={isLive && !fighterArriving}
                    paperCutout
                    showStandeeBase
                  />
                </HeroEnemyPop>
              </View>
            </View>
          ) : locked && comingUp ? (
            <View style={[s.comingUp, isCameraInspect && s.comingUpInspect]}>
              <EnemyAvatar
                enemy={foe}
                size={enemySize}
                mood="idle"
                variant="closeup"
                lightweight
                animate={false}
                paperCutout
                showStandeeBase={false}
              />
            </View>
          ) : locked ? (
            <Image
              source={NB3_ASSETS.mapIconLock}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              style={s.lockedPadlockImg}
            />
          ) : (
            <EnemyAvatar
              enemy={foe}
              size={enemySize}
              mood={isFrontier ? 'menacing' : 'idle'}
              variant="closeup"
              lightweight
              animate={false}
              paperCutout
              showStandeeBase={false}
            />
          )}
        </CorrugatedPedestal>
      </View>

      {elite && (
        <View pointerEvents="none" style={[s.skull, PAPER_SHADOW.sm]}>
          <CraftIcon name="shield" size={16} />
        </View>
      )}

      {level.isBoss && (!locked || comingUp) && (
        <View pointerEvents="none" style={[s.crown, isHeroStage && s.crownHero, PAPER_SHADOW.sm]}>
          <CraftIcon name="crown" size={isHeroStage ? 22 : 19} />
        </View>
      )}

      {locked && comingUp && (
        <View pointerEvents="none" style={s.lockBadge}>
          <Image
            source={NB3_ASSETS.mapIconLock}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={s.lockCornerImg}
          />
        </View>
      )}

      {hidesLoot && (
        <View
          pointerEvents="none"
          style={[s.lootTag, isHeroStage && s.lootTagHero, locked && { opacity: 0.92 }]}
          testID={`map-loot-${level.id}`}
          accessibilityLabel="A reward is still hidden here"
        >
          <Image
            source={NB3_ASSETS.mapIconChest}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={isHeroStage ? s.lootChestImgHero : s.lootChestImg}
          />
        </View>
      )}
    </TouchableOpacity>
  );

  const nodeButton = locked ? (
    isCameraInspect ? (
      <LockedInspectPop still={still}>{renderNodeTouchable()}</LockedInspectPop>
    ) : (
      renderNodeTouchable()
    )
  ) : (
    <PressableNodeWrap still={still}>{renderNodeTouchable}</PressableNodeWrap>
  );

  const content = (
    <>
      {/* Golden swallowtail NEW ribbon perched cleanly above the stage */}
      {isNew && arriveAtMs === undefined && (
        <View
          style={[
            s.newRibbonWrap,
            isHeroStage && s.newRibbonHero,
            hasKey && !isHeroStage && s.newRibbonWithKey,
          ]}
          pointerEvents="none"
        >
          <View style={isHeroStage ? s.nb3NewRibbonHero : s.nb3NewRibbon}>
            <Image
              source={NB3_ASSETS.mapRibbonNew}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              style={s.nb3NewRibbonImg}
            />
            <Text style={isHeroStage ? s.nb3NewRibbonTextHero : s.nb3NewRibbonText}>NEW</Text>
          </View>
        </View>
      )}

      {isHeroStage ? (
        <HeroStagePop epoch={selectionEpoch} still={still}>
          <Bob active={isLive} amount={2.5} phase={0} periodMs={1400}>
            {nodeButton}
          </Bob>
        </HeroStagePop>
      ) : (
        nodeButton
      )}

      {/* Cut-paper stage star & clear pill perched on the front pedestal lip + cream swallowtail number flag */}
      <View style={[s.nodeMeta, isHeroStage && s.nodeMetaHero]} pointerEvents="none">
        {!locked && !practice && maxStageStars > 0 && (
          <MapCraftStarRow
            stars={stars}
            maxStageStars={maxStageStars}
            cleared={cleared}
            size={isHeroStage ? 18 : 15}
          />
        )}
        <SwallowtailNumberFlag label={formatNodeBadge(level.id)} locked={locked} />
        {level.finaleBossSlug && (
          <View
            testID={`map-finale-title-${level.id}`}
            style={[
              s.finaleTitlePlaque,
              { maxWidth: metrics.finaleTitleMaxW },
              isHeroStage && s.finaleTitlePlaqueHero,
              locked && s.finaleTitlePlaqueLocked,
            ]}
          >
            <Text
              style={[
                s.finaleTitleText,
                mapWidth < 380 && s.finaleTitleTextNarrow,
                locked && s.finaleTitleTextLocked,
              ]}
              numberOfLines={2}
            >
              {foe.name}
            </Text>
          </View>
        )}
      </View>
    </>
  );

  return (
    <View
      style={[
        s.nodeWrap,
        {
          width: wrapW,
          left: displayX - wrapW / 2,
          top: y - roadAnchorOffsetY,
          zIndex: isHeroStage ? 7 : isCameraInspect ? 5 : 3,
        },
      ]}
      pointerEvents="box-none"
    >
      {arriveAtMs === undefined ? (
        content
      ) : (
        <Arrival delay={arriveAtMs} size={pedW} still={still}>
          {content}
        </Arrival>
      )}
    </View>
  );
});

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#B8D27D',
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ contain: 'layout style' } as ViewStyle) : null),
  },
  mapCanvasWrap: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  barTextureClip: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  topBar: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: PAPER.cream,
    borderBottomWidth: 1.5,
    borderBottomColor: '#D0BD9F',
    zIndex: 14,
  },
  topBarStitch: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 2.5,
    height: 0,
    borderBottomWidth: 1.4,
    borderStyle: 'dashed',
    borderColor: '#B59B78',
    zIndex: 2,
  },
  topBarNarrow: { gap: 7, paddingHorizontal: 11 },
  topBarCompact: { paddingVertical: 5 },
  helpBadgeWrap: {
    position: 'relative',
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    zIndex: 3,
  },
  helpBadgeCraftOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  resourceCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 0,
    zIndex: 3,
  },
  coopPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.goldBanner,
    borderColor: PAPER.goldDark,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    minHeight: 30,
  },
  coopPillActive: {
    backgroundColor: PAPER.sageHeader,
    borderColor: PAPER.teal,
  },
  coopPillText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.3,
  },
  coopPillTextActive: {
    color: PAPER.tealDark,
  },
  resourceBadge: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minHeight: 32,
  },
  resourceCount: {
    fontFamily: MONO_FONT,
    fontWeight: '900',
    color: PAPER.ink,
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
  },
  menuBtn: {
    position: 'relative',
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  backArrowSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  topOctagonImg: {
    width: 39,
    height: 39,
  },
  topHelpImg: {
    width: 35,
    height: 35,
  },
  topStarImg: {
    width: 19,
    height: 19,
  },
  topCoinsImg: {
    width: 22,
    height: 21,
  },
  // The title gives way first on a narrow screen, so the stars and coins are never cut off
  title: {
    flex: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 1.7,
    color: '#6E5035',
    fontSize: 16.5,
    zIndex: 3,
  },
  titleNarrow: { fontSize: 14, letterSpacing: 1.1 },
  guideBannerFloat: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 10,
    paddingTop: 5,
    paddingBottom: 4,
    zIndex: 11,
  },
  topHorizonMist: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 22,
    zIndex: 0,
  },
  guideBannerCompact: { paddingTop: 4, paddingBottom: 2 },
  band: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  worldProgress: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  worldTrack: {
    width: 96,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.creamDeep,
    overflow: 'hidden',
  },
  worldFill: { width: '100%', height: '100%', backgroundColor: PAPER.gold, transformOrigin: 'left center' },
  worldCount: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  comingUp: { opacity: 0.78 },
  comingUpInspect: { opacity: 0.94 },
  lockedPadlockImg: {
    width: 30,
    height: 38,
  },
  lockBadge: {
    position: 'absolute',
    bottom: 10,
    right: -2,
    zIndex: 6,
  },
  lockCornerImg: {
    width: 24,
    height: 30,
  },
  lootTag: {
    position: 'absolute',
    bottom: 8,
    left: -10,
    zIndex: 9,
  },
  lootTagHero: {
    bottom: 10,
    left: 26,
  },
  lootChestImg: {
    width: 38,
    height: 36,
  },
  lootChestImgHero: {
    width: 44,
    height: 42,
  },
  nb3NewRibbon: {
    position: 'relative',
    width: 96,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 2,
  },
  nb3NewRibbonHero: {
    position: 'relative',
    width: 112,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 2,
  },
  nb3NewRibbonImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  nb3NewRibbonText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: '#4C3012',
    zIndex: 2,
  },
  nb3NewRibbonTextHero: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: '#4C3012',
    zIndex: 2,
  },
  keyStickerImg: {
    width: 42,
    height: 45,
  },
  bannerWrap: { position: 'absolute', bottom: 20, left: 0, right: 0, alignItems: 'center' },
  bannerFloatBand: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 6 },
  banner: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderWidth: 1.25,
    borderBottomWidth: 2.8,
    borderColor: '#BCA584',
    borderBottomColor: '#9E825E',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 7,
    alignItems: 'center',
    gap: 2,
  },
  bannerTape: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    zIndex: 6,
  },
  bannerStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#BEA889',
  },
  bannerTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.8, fontSize: 14.5 },
  bannerSub: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600' },
  gate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '92%',
    backgroundColor: PAPER.walnut,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: PAPER.ink,
    marginTop: 4,
  },
  gateText: {
    flexShrink: 1,
    color: PAPER.cream,
    fontWeight: '800',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  nodeWrap: { position: 'absolute', width: 142, alignItems: 'center' },
  heroDeckRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  heroFighterSlot: {
    marginRight: -16,
    marginBottom: 0,
    zIndex: 5,
    ...(Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : null),
  },
  heroEnemySlot: {
    marginLeft: -6,
    zIndex: 4,
    ...(Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : null),
  },
  fighterTraveler: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    ...(Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : null),
  },
  pedestalHit: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  pedestalArtWrap: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  pedestalGroundShadowOuter: {
    position: 'absolute',
    backgroundColor: 'rgba(28, 42, 14, 0.26)',
    zIndex: 0,
  },
  pedestalGroundShadowCore: {
    position: 'absolute',
    backgroundColor: 'rgba(22, 32, 10, 0.34)',
    zIndex: 0,
  },
  dash: { position: 'absolute', width: 8, height: 5, borderRadius: 2.5 },
  arrival: { width: '100%', alignItems: 'center' },
  arrivalRing: { position: 'absolute', borderWidth: 4, borderColor: PAPER.gold },
  secretTag: {
    marginTop: 2,
    backgroundColor: PAPER.gold,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  secretTagText: { color: INK, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  skull: {
    position: 'absolute',
    top: 8,
    right: 4,
    backgroundColor: PAPER.stickerWhite,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    padding: 2,
    zIndex: 6,
  },
  crown: {
    position: 'absolute',
    top: 2,
    backgroundColor: PAPER.stickerWhite,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    padding: 2,
    zIndex: 6,
  },
  crownHero: {
    top: 6,
    right: 18,
  },
  craftStarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1.5,
    marginBottom: 1,
  },
  stageStarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.35,
    borderBottomWidth: 2.25,
    borderColor: '#C5AF8B',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    marginBottom: 1,
    ...PAPER_SHADOW.sm,
  },
  stageStarPillCleared: {
    borderColor: PAPER.teal,
    backgroundColor: '#F3FAF6',
  },
  stageStarPillMastered: {
    borderColor: PAPER.goldEdge,
    backgroundColor: '#FFF3C7',
  },
  stageClearedCheck: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.tealDark,
  },
  stageStarPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  stageStarPillTextMastered: {
    color: '#7C4B08',
  },
  craftStarSide: {
    marginTop: 1.5,
  },
  craftStarCenter: {
    marginTop: -2,
  },
  nodeMeta: { alignItems: 'center', marginTop: -25, gap: 1, zIndex: 8 },
  nodeMetaHero: { marginTop: -31, gap: 2 },
  numberFlagWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
    paddingBottom: 5,
    marginTop: 1,
  },
  numberFlagFallback: {
    backgroundColor: PAPER.cream,
    borderWidth: 1.2,
    borderColor: '#C6AF8B',
    borderRadius: 4,
  },
  nodeNumberRibbonLocked: {
    opacity: 0.88,
  },
  nodeLabel: {
    fontFamily: MONO_FONT,
    fontWeight: '900',
    color: PAPER.ink,
    fontSize: 11.5,
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
    zIndex: 2,
  },
  finaleTitlePlaque: {
    marginTop: 2,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 8,
    backgroundColor: PAPER.cream,
    borderWidth: 1.4,
    borderBottomWidth: 2.5,
    borderColor: '#C59A38',
    borderBottomColor: '#98721E',
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  finaleTitlePlaqueHero: {
    backgroundColor: '#FFF9E2',
    borderColor: PAPER.goldDark,
    borderBottomColor: '#8B6214',
  },
  finaleTitlePlaqueLocked: {
    backgroundColor: PAPER.creamMuted,
    borderColor: '#A8947A',
    borderBottomColor: '#8A765D',
    opacity: 0.92,
  },
  finaleTitleText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 10.5,
    lineHeight: 12.5,
    color: PAPER.ink,
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  finaleTitleTextNarrow: {
    fontSize: 9.5,
    lineHeight: 11.5,
  },
  finaleTitleTextLocked: {
    color: PAPER.inkSoft,
  },
  newRibbonWrap: {
    position: 'absolute',
    top: -12,
    alignSelf: 'center',
    zIndex: 8,
  },
  newRibbonHero: {
    top: -8,
    right: 10,
    alignSelf: undefined,
    zIndex: 3,
  },
  newRibbonWithKey: {
    top: -14,
  },
  avatar: {
    position: 'absolute',
    left: -34,
    top: 8,
    alignItems: 'center',
    zIndex: 6,
    ...(Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : null),
  },
  avatarGroundShadow: {
    position: 'absolute',
    bottom: 1,
    width: 40,
    height: 9,
    borderRadius: 20,
    backgroundColor: 'rgba(38, 52, 22, 0.28)',
    zIndex: 0,
  },
  // Golden Rescue Key nodes along the road
  keyWrap: { position: 'absolute', width: 108, alignItems: 'center', zIndex: 8 },
  keyHalo: {
    position: 'absolute',
    top: 0,
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 3.5,
    borderColor: PAPER.gold,
  },
  keyDieCutSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 38,
    minHeight: 38,
  },
  keyCircle: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderBottomWidth: 4,
  },
  keyCircleReady: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
  },
  keyReadyTag: {
    marginTop: 3,
    backgroundColor: PAPER.walnut,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: PAPER.gold,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  keyReadyText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.goldLight,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  keyLockedTag: {
    marginTop: 2,
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#CBB594',
    borderBottomWidth: 2.4,
    borderBottomColor: '#A88E6A',
    paddingHorizontal: 9,
    paddingVertical: 2.5,
  },
  keyLockedText: {
    fontFamily: DISPLAY_FONT,
    color: '#5C442E',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  keyClaimed: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  keyClaimedDot: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: PAPER.teal,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyClaimedDotCheck: { color: COLORS.canvasWhite, fontSize: 9.5, fontWeight: '900', lineHeight: 11 },
  keyWalker: {
    position: 'absolute',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 8,
  },
  // Bottom CTA dock
  dock: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 10,
    backgroundColor: PAPER.cream,
    borderTopWidth: 1.5,
    borderTopColor: '#C8B290',
    gap: 10,
    zIndex: 12,
  },
  dockTopStitch: {
    position: 'absolute',
    top: 3,
    left: 6,
    right: 6,
    height: 0,
    borderTopWidth: 1.35,
    borderStyle: 'dashed',
    borderColor: '#B49A76',
    zIndex: 2,
  },
  dockCompact: { paddingTop: 6 },
  dockNarrow: { paddingHorizontal: 8, gap: 6 },
  dockBtn: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 58,
    paddingHorizontal: 2,
    paddingVertical: 1,
    gap: 2,
    zIndex: 3,
  },
  dockIconSlot: {
    position: 'relative',
    width: 46,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockGuideImg: {
    width: 44,
    height: 36,
  },
  dockCampImg: {
    width: 36,
    height: 42,
  },
  dockLockImg: {
    width: 24,
    height: 30,
  },
  dockLabelPill: {
    backgroundColor: PAPER.cream,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D4C1A0',
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  dockLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.2,
  },
  badgeDot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 11.5,
    height: 11.5,
    borderRadius: 6,
    backgroundColor: '#E04741',
    borderWidth: 1.8,
    borderColor: '#FFFFFF',
    zIndex: 6,
  },
  playNextSlot: {
    flex: 1,
    maxWidth: 278,
    minWidth: 0,
    zIndex: 4,
  },
  playNextOuter: {
    position: 'relative',
    flex: 1,
    borderRadius: 12,
  },
  playNextNb3Plate: {
    top: -3,
    right: -3,
    bottom: -4,
    left: -3,
    zIndex: 0,
  },
  playNextFace: {
    ...StyleSheet.absoluteFillObject,
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    backgroundColor: PAPER.gold,
    borderRadius: 11,
    borderWidth: 1.3,
    borderColor: '#C5921E',
    borderBottomWidth: 2.8,
    borderBottomColor: PAPER.goldEdge,
    overflow: 'hidden',
  },
  playNextTopSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '44%',
    backgroundColor: 'rgba(255, 240, 178, 0.34)',
    zIndex: 1,
  },
  playNextBottomShade: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '36%',
    backgroundColor: 'rgba(180, 122, 20, 0.18)',
    zIndex: 1,
  },
  playNextCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.3,
    backgroundColor: 'rgba(255, 253, 240, 0.78)',
    zIndex: 2,
  },
  playNextStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 8,
    borderWidth: 1.1,
    borderStyle: 'dashed',
    borderColor: 'rgba(148, 102, 24, 0.58)',
    zIndex: 3,
  },
  playNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 7,
    paddingLeft: 10,
    paddingRight: 14,
    zIndex: 4,
  },
  playNextRowNarrow: {
    gap: 6,
    paddingLeft: 6,
    paddingRight: 8,
  },
  playNextAvatarSlot: {
    marginTop: -24,
    marginBottom: -4,
    marginLeft: -2,
    flexShrink: 0,
    zIndex: 6,
  },
  playNextAvatarSlotNarrow: {
    marginTop: -14,
    marginBottom: -2,
  },
  playNextCopy: {
    flex: 1,
    minWidth: 0,
  },
  playNextLabel: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 18,
    color: '#452C14',
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  playNextLabelNarrow: {
    fontSize: 15,
    letterSpacing: 0.1,
  },
  playNextSub: {
    fontFamily: BODY_FONT,
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#5A3B1E',
  },
  playNextSubNarrow: {
    fontSize: 11.2,
  },
  catchUpOverlay: {
    position: 'absolute',
    bottom: 16,
    left: 14,
    alignItems: 'flex-start',
    zIndex: 14,
  },
  catchUpPill: {
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  catchUpText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
});

export default AdventureMap;
