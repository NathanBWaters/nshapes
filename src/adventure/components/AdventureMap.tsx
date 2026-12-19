/**
 * The adventure map — a winding papercraft stitched road of 3D corrugated-cardboard
 * pedestals climbing upward through layered cut-paper biomes.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, View, Text, ScrollView, Pressable, TouchableOpacity, StyleSheet, useWindowDimensions, Platform, type NativeScrollEvent, type NativeSyntheticEvent, type ViewStyle } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withRepeat, withSequence, withSpring, withTiming, cancelAnimation } from 'react-native-reanimated';
import {
  ARC, BTN_PRESS, EASE, IDLE_LOOP, MS, OVERLAP, SCALE, SPRING, SQUASH_TIER, STAGGER, STAYS,
  exitMs, reducedFadeMs, sampleArcPoint, sampleJumpArcY, stayDelay, staySequence, stayTiming, travelMs, volumeScale,
} from '@/utils/motion';
import Svg, { Path, Circle, Polygon } from 'react-native-svg';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { AnimatedInkLine } from '@/components/InkStrokeDraw';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { CorrugatedPedestal, CraftIcon, type CraftIconName, NB3_ASSETS, NB3_SLICES, NineSlicePlate, PaperTextureLayer, WashiTape } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useWardrobe } from '@/context/WardrobeContext';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { formatCoins } from '@/utils/currency';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { selectionHaptic, triggerHaptic } from '@/utils/haptics';
import { recordComponentRender } from '@/utils/perfWatchdog';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { band, sfx } from '@/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName } from '@/types';
import type { AdventureSave, BiomeId, LevelDef } from '../types';
import { MAIN_LEVELS, branchesOf } from '../data/levels';
import { MAP_KEYS, isMapKeyClaimed, isMapKeyReached, lockedFighters, mapKeyAfter, readyMapKeys, type MapKeyDef } from '../data/mapKeys';
import { BIOMES } from '../data/biomes';
import { BOUNTIES, isBountyUnlocked } from '../data/bounties';
import { levelFoe } from '../data/foes';
import { getFighter } from '../data/fighters';
import { challengeBonusRewardOf, clearRewardOf, unlockablesOf } from '../data/rewards';
import { levelMaxStars } from '../data/levelChallenges';
import { freshPaths, getFrontierLevel, getLockReason, isBiomeOpen, isLevelCleared, isLevelMastered, isMapAndCampUnlocked, levelStarsEarned, maxStars, openPaths, refundableCoins, totalStars } from '../progress';
import { campTourCoachKeyFor, companionMapGreeting, getForcedCampTourStatus, totalWorkshopSpend } from '../coach';
import { BiomeScenery } from './BiomeScenery';
import { MapTiltShiftLens } from './MapTiltShiftLens';
import { ActiveTransitRider, WorldTransitStation, getTransitSpecBetween, type TransitPos, type TransitSpec } from './WorldTransitDevice';
import CompanionBubble from './CompanionBubble';
import { GoldenKeyArt } from './RescueArt';
import { MAP_BANNER_HEIGHT, MAP_BIOME_TOP_CLEARANCE, MAP_BOTTOM_PAD, MAP_BRANCH_AFTER_DY, MAP_BRANCH_FIRST_DY, MAP_BRANCH_STEP_DY, MAP_NODE_KEY_OFFSET_X, MAP_NODE_KEY_OFFSET_Y, MAP_PEAK_PAD, MAP_ROW_SPACING, MAP_TRANSIT_BELOW_CLEARANCE, MAP_TRANSIT_TO_BANNER_SEAM, buildPlacedNodeEnvelope, getMapKeyPlacement, getMapNodeDisplayX, getMapNodeMetrics, resolveMinClearClimb, type PlacedNodeEnvelope } from './mapLayoutGeometry';
import { Bob, INK, TactilePressable } from './ui';
import { formatBattleShort, formatNodeBadge, formatVsFoe } from '../battleLabels';
import { SpotlightHelpButton, SpotlightTarget, useSpotlightOptional } from '@/spotlight';

export { MAP_MIN_HIT_GAP, MAP_MIN_VISUAL_GAP, getHeroStageDisplayX, getMapKeyPlacement, getMapNodeDisplayX, getMapNodeHitRect, getMapNodeMetrics, getMapNodeVisualRect, rectSeparationGap, rectsClearWithGap, type MapNodeMetrics, type MapRect } from './mapLayoutGeometry';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const ELITE = '#72263A';
const PRACTICE = '#9A6E24';
const DASH_STEP = 12;
const ARRIVE = { startMs: 700, dashMs: 55, popMs: 380, tagMs: 2000, betweenMs: 500 } as const;
const KEY_WALK_MS = 420;
const MAP_BOB_PERIODS = {
  key: Math.round(IDLE_LOOP.primePeriodsMs[0] / 2.8),
  hero: Math.round(IDLE_LOOP.primePeriodsMs[1] / 3.4),
  pedestal: Math.round(IDLE_LOOP.primePeriodsMs[0] / 2.6),
} as const;
const MEADOW_OPENING_X_FRAC = [0.48, 0.72, 0.75, 0.5, 0.27] as const;

const isSvgEl = (comp: unknown): boolean => typeof comp === 'function' || typeof comp === 'string' || (typeof comp === 'object' && comp !== null);
const HAS_SVG_ROAD = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Circle);
const HAS_SVG_POLY = isSvgEl(Svg) && isSvgEl(Polygon);

const ChamferedBadgeBackdrop: React.FC<{ wide?: boolean }> = memo(function ChamferedBadgeBackdrop({ wide = false }) {
  if (!HAS_SVG_POLY) return null;
  const w = wide ? 96 : 64;
  const h = 32;
  const c = 7.5;
  const pts = `${c},1.2 ${w - c},1.2 ${w - 1.2},${c} ${w - 1.2},${h - c} ${w - c},${h - 1.2} ${c},${h - 1.2} 1.2,${h - c} 1.2,${c}`;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <Polygon points={pts} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 1.8)" />
        <Polygon points={pts} fill={PAPER.stickerWhite} stroke="#CBB89A" strokeWidth={1.35} strokeLinejoin="round" />
      </Svg>
    </View>
  );
});

const SwallowtailNumberFlag: React.FC<{ label: string; locked?: boolean }> = memo(function SwallowtailNumberFlag({ label, locked = false }) {
  const textScale = useTextScale();
  const flagW = Math.max(30, label.length * 10 + 16);
  const flagH = 24;
  const pts = `1.2,1.2 ${flagW - 1.2},1.2 ${flagW - 1.2},${flagH - 1.2} ${(flagW / 2).toFixed(1)},${(flagH - 5.5).toFixed(1)} 1.2,${flagH - 1.2}`;
  return (
    <View style={[s.numberFlagWrap, { minWidth: flagW, height: flagH }, locked && s.nodeNumberRibbonLocked]} pointerEvents="none">
      {HAS_SVG_POLY ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          <Svg width={flagW} height={flagH + 3} viewBox={`0 0 ${flagW} ${flagH + 3}`}>
            <Polygon points={pts} fill={PAPER.ink} fillOpacity={0.2} transform="translate(0.5, 2.2)" />
            <Polygon points={pts} fill={locked ? PAPER.creamMuted : PAPER.cream} stroke={locked ? '#B49E7E' : '#C6AF8B'} strokeWidth={1.3} strokeLinejoin="round" />
          </Svg>
        </View>
      ) : (
        <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, s.numberFlagFallback, locked && { backgroundColor: PAPER.creamMuted }]} />
      )}
      <Text style={[s.nodeLabel, locked && { color: PAPER.inkSoft }, { fontSize: scaleText(11.5, textScale) }]}>{label}</Text>
    </View>
  );
});

const MapCraftStarRow: React.FC<{ stars: number; maxStageStars: number; cleared: boolean; size?: number }> = memo(function MapCraftStarRow({ stars, maxStageStars, cleared, size = 18 }) {
  const textScale = useTextScale();
  const mastered = maxStageStars > 0 && stars >= maxStageStars;
  return (
    <View style={[s.stageStarPill, cleared && s.stageStarPillCleared, mastered && s.stageStarPillMastered]} pointerEvents="none">
      {cleared && <Text style={[s.stageClearedCheck, { fontSize: scaleText(11, textScale) }]}>✓</Text>}
      <Image source={stars > 0 ? NB3_ASSETS.mapIconStar : NB3_ASSETS.mapIconStarEmpty} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: size, height: size }} />
      <Text style={[s.stageStarPillText, mastered && s.stageStarPillTextMastered, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{stars}/{maxStageStars}</Text>
    </View>
  );
});

interface Point { x: number; y: number }
interface NodePos { level: LevelDef; x: number; y: number; parent?: Point }
interface KeyPos { keyDef: MapKeyDef; x: number; y: number; from: Point; side: 1 | -1 }
interface BannerPos { biomeIndex: number; y: number; height: number }

const pathColor = (level: LevelDef): string => (level.rules.sandbox ? PRACTICE : ELITE);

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

const branchChain = (level: LevelDef, isOpen: (l: LevelDef) => boolean): LevelDef[] => [
  level,
  ...branchesOf(level.id).filter(isOpen).flatMap(b => branchChain(b, isOpen)),
];

export const computeMapLayout = (width: number, isOpen: (l: LevelDef) => boolean) => {
  const rawNodes: { level: LevelDef; x: number; climb: number; keySide: 1 | -1 | null; parent?: { x: number; climb: number } }[] = [];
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
    if (list) list.push(l); else forksByParent.set(l.forkOf, [l]);
  }

  spineLevels.forEach((level, i) => {
    if (level.biome !== lastBiome) {
      const bi = BIOMES.findIndex(b => b.id === level.biome);
      if (rawBands.length === 0) {
        rawBands.push({ biomeIndex: bi, startClimb: 0 });
      } else {
        const transitSpec = getTransitSpecBetween(lastBiome as BiomeId, level.biome);
        if (transitSpec) {
          const transitClimb = Math.max(climb, maxPlacedClimb + MAP_TRANSIT_BELOW_CLEARANCE);
          rawTransits.push({ spec: transitSpec, x: Math.round(width / 2), climb: transitClimb, fromIndex: Math.max(0, rawNodes.length - 1), toIndex: rawNodes.length });
          climb = transitClimb + MAP_TRANSIT_TO_BANNER_SEAM;
        } else {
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
    const keySide: 1 | -1 | null = mapKeyAfter(level.id) ? (x <= width / 2 ? 1 : -1) : null;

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
      const bx = Math.round(Math.max(branchEdgePad, Math.min(width - branchEdgePad, x + side * Math.min(180, Math.round(width * 0.4)))));
      let prevParent = { x, climb: cyClimb };
      branchChain(b, isOpen).forEach((c, depth) => {
        const desiredBranchClimb = depth === 0 ? cyClimb + MAP_BRANCH_FIRST_DY + k * MAP_BRANCH_STEP_DY : prevParent.climb + MAP_BRANCH_STEP_DY;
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

    if (forkChildren && forkChildren.length > 0) {
      const forkEdgePad = Math.min(Math.floor(width / 2), getMapNodeMetrics(forkChildren[0], width, false).visualHalfW + 5);
      const leftX = Math.round(Math.max(forkEdgePad, width * 0.195));
      const rightX = Math.round(Math.min(width - forkEdgePad, width * 0.805));
      const centerX = Math.round(width / 2);
      const leftFork = forkChildren.find(f => f.finaleBossSlug === 'nebula-tri-hydra') ?? forkChildren[1] ?? forkChildren[0];
      const rightFork = forkChildren.find(f => f.finaleBossSlug === 'chrono-architect-zero') ?? forkChildren[2] ?? forkChildren[forkChildren.length - 1];
      const centerFork = forkChildren.find(f => f.finaleBossSlug === 'all-the-brains') ?? forkChildren[0];

      const placedForks = new Set<string>();
      const placeFork = (lvl: LevelDef | undefined, fx: number, desired: number): number => {
        if (!lvl || placedForks.has(lvl.id)) return desired;
        placedForks.add(lvl.id);
        const env = buildPlacedNodeEnvelope(lvl, fx, desired, width, null);
        const c = resolveMinClearClimb(desired, env, placed);
        env.climb = c;
        placed.push(env);
        maxPlacedClimb = Math.max(maxPlacedClimb, c);
        maxBranchClimb = Math.max(maxBranchClimb, c);
        rawNodes.push({ level: lvl, x: fx, climb: c, keySide: null, parent: { x, climb: cyClimb } });
        return c;
      };
      const flankClimb = placeFork(leftFork, leftX, Math.max(cyClimb, maxBranchClimb) + MAP_ROW_SPACING);
      placeFork(rightFork, rightX, flankClimb);
      placeFork(centerFork, centerX, maxBranchClimb + MAP_ROW_SPACING);
      for (const extra of forkChildren) placeFork(extra, centerX, maxBranchClimb + MAP_ROW_SPACING);
    }

    climb = openBranches.length > 0 || (forkChildren && forkChildren.length > 0)
      ? Math.max(cyClimb + MAP_ROW_SPACING / 2, maxBranchClimb + MAP_BRANCH_AFTER_DY - MAP_ROW_SPACING / 2)
      : cyClimb + MAP_ROW_SPACING / 2;
  });

  const height = Math.max(climb, maxPlacedClimb + MAP_ROW_SPACING / 2) + MAP_PEAK_PAD;
  const toY = (c: number) => height - c;
  const nodes: NodePos[] = rawNodes.map(n => ({ level: n.level, x: n.x, y: toY(n.climb), ...(n.parent ? { parent: { x: n.parent.x, y: toY(n.parent.climb) } } : {}) }));
  const branches: NodePos[] = rawBranches.map(b => ({ level: b.level, x: b.x, y: toY(b.climb), parent: { x: b.parent.x, y: toY(b.parent.climb) } }));
  const transits: TransitPos[] = rawTransits.map(t => ({ spec: t.spec, x: t.x, y: toY(t.climb), from: { x: nodes[t.fromIndex].x, y: nodes[t.fromIndex].y }, to: { x: nodes[t.toIndex].x, y: nodes[t.toIndex].y } }));

  const nodeById = new Map(nodes.map((n, idx) => [n.level.id, { node: n, keySide: rawNodes[idx].keySide }]));
  const mapKeys: KeyPos[] = [];
  for (const keyDef of MAP_KEYS) {
    const entry = nodeById.get(keyDef.afterLevel);
    if (!entry) continue;
    const side: 1 | -1 = entry.keySide ?? (entry.node.x <= width / 2 ? 1 : -1);
    mapKeys.push({ keyDef, x: entry.node.x + side * MAP_NODE_KEY_OFFSET_X, y: entry.node.y + MAP_NODE_KEY_OFFSET_Y, from: { x: entry.node.x, y: entry.node.y }, side });
  }

  const banners: BannerPos[] = rawBands.map((bandItem, idx) => {
    const endClimb = idx + 1 < rawBands.length ? rawBands[idx + 1].startClimb : height;
    return { biomeIndex: bandItem.biomeIndex, y: toY(endClimb), height: endClimb - bandItem.startClimb };
  });

  return { nodes, branches, mapKeys, banners, transits, height };
};

const pathFor = (nodes: NodePos[]): string => {
  if (nodes.length === 0) return '';
  let d = `M ${nodes[0].x} ${nodes[0].y}`;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i], my = (a.y + b.y) / 2;
    d += ` C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
  }
  return d;
};
const forkCurveFor = (from: Point, to: Point): string => {
  const my = (from.y + to.y) / 2;
  return `M ${from.x} ${from.y} C ${from.x} ${my}, ${to.x} ${my}, ${to.x} ${to.y}`;
};
const mainRoadPathFor = (nodes: NodePos[]): string => {
  const spine = nodes.filter(n => !n.level.forkOf);
  const parts: string[] = spine.length > 0 ? [pathFor(spine)] : [];
  for (const f of nodes) if (f.level.forkOf && f.parent) parts.push(forkCurveFor(f.parent, f));
  return parts.join(' ');
};

interface Props {
  save: AdventureSave;
  onSelectLevel: (level: LevelDef) => void;
  onOpenMapKey?: (keyId: string) => void;
  walkingKeyId?: string | null;
  onWalkKeyArrived?: (keyId: string) => void;
  onOpenCamp: () => void;
  onOpenCampFromForcedTour?: () => void;
  onForcedCampTourShown?: (coachKey: string) => void;
  onOpenGuide: () => void;
  onExit: () => void;
  highlightLevelId?: string | null;
  onPathsRevealed?: (ids: string[]) => void;
  active?: boolean;
  onOpenCoop?: () => void;
  coopPartyCount?: number;
  coopBanner?: React.ReactNode;
}

const AdventureMap: React.FC<Props> = ({
  save, onSelectLevel, onOpenMapKey, walkingKeyId, onWalkKeyArrived, onOpenCamp, onOpenCampFromForcedTour, onForcedCampTourShown, onOpenGuide,
  onExit, highlightLevelId, onPathsRevealed, active = true, onOpenCoop, coopPartyCount = 0, coopBanner,
}) => {
  recordComponentRender('AdventureMap');
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = usePWASafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const { isStoreOpen } = useWardrobe();
  const { isFeedbackOpen } = useItemFeedback();
  const isLive = active && appActive && !reducedMotion && !isStoreOpen && !isFeedbackOpen;
  const width = Math.min(Math.max(240, winW - insets.left - insets.right), 560);
  const openKey = openPaths(save).map(l => l.id).join(',');
  const { nodes, branches, mapKeys, banners, transits, height } = useMemo(() => {
    const open = new Set(openKey.split(','));
    return computeMapLayout(width, l => open.has(l.id));
  }, [width, openKey]);
  const frontier = getFrontierLevel(save);
  const allMapNodes = useMemo(() => [...nodes, ...branches], [nodes, branches]);
  const nodeById = useMemo(() => new Map(allMapNodes.map(n => [n.level.id, n])), [allMapNodes]);
  const [activeTransitRide, setActiveTransitRide] = useState<{ key: number; transit: TransitPos; focusY: number } | null>(null);
  const transitTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const transitRideKeyRef = useRef(0);
  const selectionEpochRef = useRef(0);

  const clearTransitTimers = useCallback(() => { transitTimersRef.current.forEach(clearTimeout); transitTimersRef.current = []; }, []);
  useEffect(() => () => clearTransitTimers(), [clearTransitTimers]);

  const initialFocusId = highlightLevelId ?? frontier.id;
  const [selectedLevelId, setSelectedLevelId] = useState<string>(() => {
    const candidate = nodeById.get(initialFocusId)?.level;
    return candidate && getLockReason(save, candidate) === null ? candidate.id : frontier.id;
  });
  const [cameraFocusId, setCameraFocusId] = useState<string>(initialFocusId);
  const [selectionEpoch, setSelectionEpoch] = useState(0);
  const [fighterTravel, setFighterTravel] = useState<{ key: number; from: Point; to: Point; toLevelId: string; durationMs: number } | null>(null);

  const externalSyncKey = `${highlightLevelId ?? ''}:${frontier.id}`;
  const lastExternalSyncKeyRef = useRef(externalSyncKey);
  useEffect(() => {
    if (lastExternalSyncKeyRef.current === externalSyncKey) return;
    lastExternalSyncKeyRef.current = externalSyncKey;
    const nextId = highlightLevelId ?? frontier.id;
    const candidate = nodeById.get(nextId)?.level;
    setSelectedLevelId(candidate && getLockReason(save, candidate) === null ? candidate.id : frontier.id);
    setCameraFocusId(nextId);
    setFighterTravel(null);
  }, [externalSyncKey, highlightLevelId, frontier.id, nodeById, save]);

  const prevWalkingKeyIdRef = useRef<string | null | undefined>(walkingKeyId);
  useEffect(() => {
    const wasWalking = Boolean(prevWalkingKeyIdRef.current);
    prevWalkingKeyIdRef.current = walkingKeyId;
    if (wasWalking && !walkingKeyId) { setSelectedLevelId(frontier.id); setCameraFocusId(frontier.id); setFighterTravel(null); }
  }, [walkingKeyId, frontier.id]);

  const activePlayLevel = useMemo(() => {
    const candidate = nodeById.get(selectedLevelId)?.level;
    return candidate && getLockReason(save, candidate) === null ? candidate : frontier;
  }, [nodeById, selectedLevelId, save, frontier]);

  const fighterDeckPoint = useCallback((levelId: string): Point | null => {
    const np = nodeById.get(levelId);
    if (!np) return null;
    const metrics = getMapNodeMetrics(np.level, width, true);
    return { x: getMapNodeDisplayX(np.x, width, np.level, true) - Math.round(metrics.pedW * 0.2), y: np.y - 6 };
  }, [nodeById, width]);

  const onSelectLevelRef = useRef(onSelectLevel); onSelectLevelRef.current = onSelectLevel;
  const cameraFocusIdRef = useRef(cameraFocusId); cameraFocusIdRef.current = cameraFocusId;
  const activePlayLevelIdRef = useRef(activePlayLevel.id); activePlayLevelIdRef.current = activePlayLevel.id;
  const saveRef = useRef(save); saveRef.current = save;
  const reducedMotionRef = useRef(reducedMotion); reducedMotionRef.current = reducedMotion;
  const fighterDeckPointRef = useRef(fighterDeckPoint); fighterDeckPointRef.current = fighterDeckPoint;

  const handleSelectNode = useCallback((level: LevelDef) => {
    void selectionHaptic?.();
    if (getLockReason(saveRef.current, level) !== null) {
      if (cameraFocusIdRef.current === level.id) { onSelectLevelRef.current(level); return; }
      sfx('click'); setCameraFocusId(level.id);
      return;
    }
    sfx('click');
    const prevId = activePlayLevelIdRef.current;
    const fromPt = fighterDeckPointRef.current(prevId);
    const toPt = fighterDeckPointRef.current(level.id);
    setCameraFocusId(level.id); setSelectedLevelId(level.id);
    const nextEpoch = ++selectionEpochRef.current;
    setSelectionEpoch(nextEpoch);
    if (!reducedMotionRef.current && prevId !== level.id && fromPt && toPt) {
      const dist = Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y);
      setFighterTravel({ key: nextEpoch, from: fromPt, to: toPt, toLevelId: level.id, durationMs: Math.min(360, Math.max(MS.quick, travelMs(MS.move, dist))) });
    } else setFighterTravel(null);
    onSelectLevelRef.current(level);
  }, []);

  const onOpenMapKeyRef = useRef(onOpenMapKey); onOpenMapKeyRef.current = onOpenMapKey;
  const handleOpenMapKey = useCallback((keyId: string) => { void triggerHaptic?.('medium'); band.cue('keyFound'); onOpenMapKeyRef.current?.(keyId); }, []);

  const handlePressTransit = useCallback((transit: TransitPos) => {
    const destLevel = nodeById.get(transit.spec.toLevel)?.level;
    if (!destLevel || getLockReason(saveRef.current, destLevel) !== null) { sfx('click'); return; }
    if (reducedMotionRef.current) { sfx('unlock'); setSelectedLevelId(destLevel.id); setCameraFocusId(destLevel.id); return; }
    clearTransitTimers();
    const rk = ++transitRideKeyRef.current;
    setFighterTravel(null);
    setActiveTransitRide({ key: rk, transit, focusY: transit.y });
    band.cue('keyFound');
    transitTimersRef.current.push(
      setTimeout(() => setActiveTransitRide(curr => (curr && curr.key === rk ? { ...curr, focusY: transit.to.y } : curr)), Math.round(transit.spec.durationMs * 0.45)),
      setTimeout(() => {
        setActiveTransitRide(curr => (curr && curr.key === rk ? null : curr));
        setSelectedLevelId(destLevel.id); setCameraFocusId(destLevel.id); sfx('unlock');
      }, transit.spec.durationMs + 80)
    );
  }, [nodeById, clearTransitTimers]);
  const scrollRef = useRef<ScrollView>(null);
  const stars = totalStars(save);
  const fighter = getFighter(save.selectedFighter);
  const campUnlocked = isMapAndCampUnlocked(save);
  const firstReadyKey = readyMapKeys(save)[0] ?? null;
  const hasLockedFriends = lockedFighters(save).length > 0;
  const walkingKey = walkingKeyId ? mapKeys.find(k => k.keyDef.id === walkingKeyId) ?? null : null;
  const completedLevelCount = Math.max(save.clearedLevels?.length ?? 0, Object.keys(save.stars).length);
  const showGuideBanner = completedLevelCount <= 4 || firstReadyKey !== null;
  const guideMessage = companionMapGreeting(save, frontier, stars);

  const freshKey = freshPaths(save).map(l => l.id).join(',');
  const arrivals = useMemo(() => {
    const out = new Map<string, { startMs: number; popMs: number }>();
    let at: number = reducedMotion ? 0 : ARRIVE.startMs;
    const freshSet = new Set(freshKey.split(','));
    for (const b of branches) {
      if (!freshSet.has(b.level.id)) continue;
      const trail = reducedMotion ? 0 : dashesBetween(b.parent!, b).points.length * ARRIVE.dashMs;
      out.set(b.level.id, { startMs: at, popMs: at + trail });
      at += trail + (reducedMotion ? 0 : ARRIVE.betweenMs);
    }
    return out;
  }, [branches, freshKey, reducedMotion]);

  const onRevealedRef = useRef(onPathsRevealed); onRevealedRef.current = onPathsRevealed;
  useEffect(() => {
    if (!active || arrivals.size === 0) return;
    const ids = [...arrivals.keys()];
    const pops = [...arrivals.values()].map(a => a.popMs);
    const timers = pops.map(ms => setTimeout(() => sfx('unlock'), ms));
    timers.push(setTimeout(() => onRevealedRef.current?.(ids), reducedMotion ? ARRIVE.tagMs : Math.max(...pops) + ARRIVE.popMs + ARRIVE.tagMs));
    return () => timers.forEach(clearTimeout);
  }, [active, arrivals, reducedMotion]);

  const [canvasH, setCanvasH] = useState(0);
  const focusId = [...arrivals.keys()][0] ?? cameraFocusId;
  const targetY = useMemo(() => activeTransitRide?.focusY ?? walkingKey?.y ?? nodeById.get(focusId)?.y, [activeTransitRide, walkingKey, nodeById, focusId]);
  const scrollYFor = useCallback((y: number) => {
    const viewportH = canvasH > 0 ? canvasH : Math.max(240, winH - 140);
    return Math.max(0, Math.min(Math.max(0, height - viewportH), y - viewportH * (showGuideBanner ? 0.54 : 0.5)));
  }, [canvasH, winH, height, showGuideBanner]);
  const focusTargetKey = `${activeTransitRide ? `transit:${activeTransitRide.key}:${activeTransitRide.focusY}` : focusId}:${walkingKey?.keyDef.id ?? ''}`;
  const didInitialScrollRef = useRef(false);
  const didLayoutScrollRef = useRef(false);
  const lastFocusKeyRef = useRef(focusTargetKey);

  const initialScrollY = targetY !== undefined ? scrollYFor(targetY) : Math.max(0, height - Math.max(240, winH - 220));
  const [scrollBandAnchorY, setScrollBandAnchorY] = useState<number>(() => Math.round(initialScrollY / 160) * 160);
  const currentScrollYRef = useRef(initialScrollY);
  const cameraPanRafRef = useRef<number | null>(null);
  const lastScrollUpdateMsRef = useRef(0);

  const cancelCameraPan = useCallback(() => {
    if (cameraPanRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(cameraPanRafRef.current); cameraPanRafRef.current = null;
    }
  }, []);
  useEffect(() => () => cancelCameraPan(), [cancelCameraPan]);

  const syncScrollWindow = useCallback((y: number) => {
    const bucket = Math.round(Math.max(0, y) / 160) * 160;
    setScrollBandAnchorY(prev => (prev === bucket ? prev : bucket));
  }, []);

  const panCameraTo = useCallback((nextY: number, animated: boolean) => {
    cancelCameraPan();
    syncScrollWindow(nextY);
    if (!animated || Platform.OS !== 'web' || typeof requestAnimationFrame !== 'function') {
      currentScrollYRef.current = nextY;
      scrollRef.current?.scrollTo({ y: nextY, animated });
      return;
    }
    const startY = currentScrollYRef.current, delta = nextY - startY;
    if (Math.abs(delta) < 1) { currentScrollYRef.current = nextY; scrollRef.current?.scrollTo({ y: nextY, animated: false }); return; }
    const durationMs = Math.min(440, Math.max(MS.move, travelMs(MS.panel, Math.abs(delta))));
    let startTs: number | null = null;
    const step = (now: number) => {
      if (startTs === null) startTs = now;
      const u = Math.min(1, Math.max(0, now - startTs) / durationMs);
      const eased = u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2;
      const y = startY + delta * eased;
      currentScrollYRef.current = y;
      scrollRef.current?.scrollTo({ y, animated: false });
      if (u < 1) cameraPanRafRef.current = requestAnimationFrame(step);
      else { cameraPanRafRef.current = null; currentScrollYRef.current = nextY; }
    };
    cameraPanRafRef.current = requestAnimationFrame(step);
  }, [cancelCameraPan, syncScrollWindow]);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    currentScrollYRef.current = y;
    const now = Date.now();
    if (now - lastScrollUpdateMsRef.current < 80) return;
    lastScrollUpdateMsRef.current = now;
    syncScrollWindow(y);
  }, [syncScrollWindow]);

  const { windowTop, windowBottom, activeBiomeIds } = useMemo(() => {
    const top = Math.max(0, scrollBandAnchorY - 560);
    const bottom = scrollBandAnchorY + Math.max(240, winH - 160) + 560;
    const ids = new Set<string>();
    for (const b of banners) if (b.y + b.height >= top && b.y <= bottom) ids.add(BIOMES[b.biomeIndex].id);
    if (ids.size === 0 && banners.length > 0) ids.add(BIOMES[banners[banners.length - 1].biomeIndex].id);
    return { windowTop: top, windowBottom: bottom, activeBiomeIds: ids };
  }, [banners, scrollBandAnchorY, winH]);

  const handleContentSizeChange = useCallback(() => {
    if (didInitialScrollRef.current || targetY === undefined) return;
    didInitialScrollRef.current = true; lastFocusKeyRef.current = focusTargetKey;
    panCameraTo(scrollYFor(targetY), false);
  }, [targetY, focusTargetKey, scrollYFor, panCameraTo]);

  useEffect(() => {
    if (targetY === undefined) return;
    if (!didInitialScrollRef.current) { didInitialScrollRef.current = true; lastFocusKeyRef.current = focusTargetKey; panCameraTo(scrollYFor(targetY), false); return; }
    if (canvasH > 0 && !didLayoutScrollRef.current) { didLayoutScrollRef.current = true; lastFocusKeyRef.current = focusTargetKey; panCameraTo(scrollYFor(targetY), false); return; }
    if (lastFocusKeyRef.current === focusTargetKey) return;
    lastFocusKeyRef.current = focusTargetKey;
    panCameraTo(scrollYFor(targetY), !reducedMotion);
  }, [targetY, focusTargetKey, reducedMotion, scrollYFor, canvasH, panCameraTo]);

  const playPressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(playPressed), [playPressed]);
  const playNextAnimStyle = useAnimatedStyle(() =>
    reducedMotion
      ? { opacity: 1 - playPressed.value * (1 - BTN_PRESS.reducedOpacity) }
      : { transform: [{ translateY: playPressed.value * BTN_PRESS.translateY }, { scale: 1 - playPressed.value * (1 - BTN_PRESS.scale) }] }
  );

  const roadSegmentsByBiome = useMemo(() => {
    const segs: { biome: BiomeId; all: NodePos[]; unlocked: NodePos[]; unlockedForks: NodePos[] }[] = [];
    nodes.forEach(n => {
      let cur = segs[segs.length - 1];
      if (!cur || cur.biome !== n.level.biome) { cur = { biome: n.level.biome, all: [], unlocked: [], unlockedForks: [] }; segs.push(cur); }
      cur.all.push(n);
      const isOpen = getLockReason(save, n.level) === null;
      if (n.level.forkOf && n.parent) {
        if (isOpen) cur.unlockedForks.push(n);
      } else if (isOpen) cur.unlocked.push(n);
    });
    return segs;
  }, [nodes, save]);
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const seenSpotlightIds = spotlight?.persisted.seenIds;
  const spotlightActive = Boolean(spotlight?.isActive);
  const isNarrow = winW < 420;
  const isVeryNarrow = winW < 360;
  const isShortLandscape = winH > 0 && winH < 500;

  const hasClearedAny = (save.clearedLevels?.length ?? 0) > 0 || stars > 0;
  const hasWorkshopSpend = totalWorkshopSpend(save) > 0;
  const forcedCampTourStatus = useMemo(() => getForcedCampTourStatus(save), [save]);
  const forcedCampTourArmedRef = useRef(false);
  const onForcedCampTourShownRef = useRef(onForcedCampTourShown);
  onForcedCampTourShownRef.current = onForcedCampTourShown;

  useEffect(() => {
    if (hasWorkshopSpend) forcedCampTourArmedRef.current = false;
  }, [hasWorkshopSpend]);

  useEffect(() => {
    if (!triggerTour || !seenSpotlightIds || spotlightActive || !active || !appActive || !hasClearedAny || walkingKey || !campUnlocked) return;
    if (!hasWorkshopSpend && forcedCampTourStatus.shouldForce) {
      const tourId = forcedCampTourStatus.reason === 'reforce' ? 'adv_camp_forced_reforce' : 'adv_camp_forced_map';
      const coachKey = campTourCoachKeyFor(saveRef.current);
      const t = setTimeout(() => {
        if (totalWorkshopSpend(saveRef.current) > 0) return;
        const started = triggerTour(tourId, {
          allowReplay: true,
          speaker: fighter.name,
          ...(forcedCampTourStatus.reason === 'reforce'
            ? { bodyOverride: `You’re carrying ${formatCoins(saveRef.current.coins)} coins — let’s spend them at Camp so you hit harder!` }
            : null),
        });
        if (started) {
          forcedCampTourArmedRef.current = true;
          onForcedCampTourShownRef.current?.(coachKey);
        }
      }, 340);
      return () => clearTimeout(t);
    }
    if (seenSpotlightIds.includes('adv_map_intro')) return;
    const t = setTimeout(() => triggerTour('adv_map_intro', { speaker: fighter.name }), 340);
    return () => clearTimeout(t);
  }, [triggerTour, seenSpotlightIds, spotlightActive, active, appActive, hasClearedAny, walkingKey, campUnlocked, fighter.name, hasWorkshopSpend, forcedCampTourStatus.shouldForce, forcedCampTourStatus.reason]);

  const renderMapNode = (n: NodePos, isBranch: boolean) => {
    const lock = getLockReason(save, n.level);
    const locked = lock !== null;
    const nodeCleared = isLevelCleared(save, n.level.id);
    const nodeStars = levelStarsEarned(save, n.level);
    const bonus = challengeBonusRewardOf(n.level);
    const hidesLoot = !n.level.rules.sandbox && ((!nodeCleared && unlockablesOf(clearRewardOf(n.level)).length > 0) || (nodeStars === 0 && Boolean(bonus && unlockablesOf(bonus).length > 0)));
    const keyOnNode = isBranch ? undefined : mapKeyAfter(n.level.id);
    const isSelected = !locked && n.level.id === activePlayLevel.id;
    const isCameraInspect = locked && n.level.id === cameraFocusId;
    const isArriving = fighterTravel?.toLevelId === n.level.id;
    return (
      <MapNode
        key={n.level.id} node={n} mapWidth={width} stars={nodeStars} maxStageStars={levelMaxStars(n.level)}
        cleared={nodeCleared} mastered={isLevelMastered(save, n.level)} locked={locked} comingUp={lock?.kind === 'previous'}
        isNew={!locked && !save.seenMechanics.includes(n.level.introduces)} hidesLoot={hidesLoot}
        hasKey={keyOnNode ? !isMapKeyClaimed(save, keyOnNode) : undefined} isFrontier={n.level.id === frontier.id}
        isSelected={isSelected} isCameraInspect={isCameraInspect} selectionEpoch={isSelected ? selectionEpoch : 0}
        fighterArriving={isArriving} fighterArrivalDelayMs={isArriving ? Math.round(fighterTravel!.durationMs * 0.52) : 0}
        hideAvatar={Boolean(walkingKey) || Boolean(activeTransitRide) || isArriving}
        inWindow={(n.y >= windowTop && n.y <= windowBottom) || (isBranch ? arrivals.has(n.level.id) : n.level.id === frontier.id) || isSelected || isCameraInspect}
        isLive={isLive} onSelectLevel={handleSelectNode} fighterName={fighter.name}
        arriveAtMs={isBranch ? arrivals.get(n.level.id)?.popMs : undefined} still={reducedMotion}
      />
    );
  };

  return (
    <View style={[s.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={[s.topBar, PAPER_SHADOW.md, isNarrow && s.topBarNarrow, isShortLandscape && s.topBarCompact]} testID="map-top-bar">
        <View pointerEvents="none" style={s.barTextureClip}><PaperTextureLayer tone="cream" opacity={0.82} /></View>
        <View pointerEvents="none" style={s.topBarStitch} />
        <TactilePressable onPress={onExit} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }} style={s.menuBtn} accessibilityRole="button" accessibilityLabel="Back to menu" testID="map-back-menu">
          <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={s.backArrowSlot}>
            <Image source={NB3_ASSETS.mapIconBack} resizeMode="contain" accessibilityIgnoresInvertColors style={s.topOctagonImg} />
          </View>
        </TactilePressable>
        <Text style={[s.title, isNarrow && s.titleNarrow, { fontSize: scaleText(isNarrow ? 12 : 16.5, textScale) }]} numberOfLines={1}>ADVENTURE</Text>
        {spotlight && !spotlight.persisted.disabledAll && (
          <View style={s.helpBadgeWrap}>
            <SpotlightHelpButton tourId="adv_map_intro" compact testID="map-help-btn" />
          </View>
        )}
        <View style={[s.resourceCluster, isNarrow && s.resourceClusterNarrow]}>
          {onOpenCoop && (
            <TactilePressable testID="map-coop-btn" onPress={() => { sfx('click'); onOpenCoop(); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityRole="button" accessibilityLabel={coopPartyCount > 0 ? `Adventure Co-Op Party (${coopPartyCount} of 8 players)` : 'Adventure Co-Op Party'}
              style={[s.coopPill, isNarrow && save.coinsUnlocked && s.coopPillCompact, coopPartyCount > 0 && s.coopPillActive, PAPER_SHADOW.sm]}>
              <CraftIcon name="people" size={14} />
              {!(isNarrow && save.coinsUnlocked && coopPartyCount === 0) && (
                <Text style={[s.coopPillText, coopPartyCount > 0 && s.coopPillTextActive, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
                  {coopPartyCount > 0 ? `${isNarrow ? '' : 'Party '}${coopPartyCount}/8` : 'Co-Op'}
                </Text>
              )}
            </TactilePressable>
          )}
          <SpotlightTarget id="map:stars">
            <View style={[s.resourceBadge, isNarrow && s.resourceBadgeNarrow]} testID="map-stars" accessibilityLabel={`${stars} of ${maxStars()} stars`}>
              <ChamferedBadgeBackdrop />
              <Image source={NB3_ASSETS.mapIconStar} resizeMode="contain" accessibilityIgnoresInvertColors style={[s.topStarImg, isNarrow && s.topStarImgNarrow]} />
              <Text style={[s.resourceCount, isNarrow && s.resourceCountNarrow, { fontSize: scaleText(isNarrow ? 11.5 : 13.5, textScale) }]}>{stars}</Text>
            </View>
          </SpotlightTarget>
          {save.coinsUnlocked && (
            <View style={[s.resourceBadge, isNarrow && s.resourceBadgeNarrow]} accessibilityLabel={`${formatCoins(save.coins)} coins`}>
              <ChamferedBadgeBackdrop wide />
              <Image source={NB3_ASSETS.mapIconCoins} resizeMode="contain" accessibilityIgnoresInvertColors style={[s.topCoinsImg, isNarrow && s.topCoinsImgNarrow]} />
              <Text style={[s.resourceCount, isNarrow && s.resourceCountNarrow, { fontSize: scaleText(isNarrow ? 11.5 : 13.5, textScale) }]}>{formatCoins(save.coins)}</Text>
            </View>
          )}
        </View>
      </View>

      {coopBanner}

      <View style={s.mapCanvasWrap} onLayout={e => { const nextH = Math.round(e.nativeEvent.layout.height); if (nextH > 0 && nextH !== canvasH) setCanvasH(nextH); }}>
        {showGuideBanner && (
          <View pointerEvents="box-none" style={[s.guideBannerFloat, isShortLandscape && s.guideBannerCompact]}>
            <CompanionBubble testID="map-guide-banner" character={fighter.name} text={guideMessage} mood={firstReadyKey || stars === 0 ? 'victory' : 'curious'}
              animate={isLive} nb3Note avatarSize={58} onPress={() => (firstReadyKey ? handleOpenMapKey(firstReadyKey.id) : onSelectLevel(activePlayLevel))} />
          </View>
        )}
        <ScrollView ref={scrollRef} contentContainerStyle={{ alignItems: 'center' }} onContentSizeChange={handleContentSizeChange} onScrollBeginDrag={cancelCameraPan} onScroll={handleScroll} scrollEventThrottle={100} showsVerticalScrollIndicator={false}>
          <View style={[{ width, height, overflow: 'hidden' }, Platform.OS === 'web' ? ({ contain: 'layout style' } as ViewStyle) : null]}>
            {banners.map(b => {
              const biome = BIOMES[b.biomeIndex];
              return (
                <View key={biome.id} style={[s.band, { top: b.y, height: b.height, backgroundColor: biome.colors.sky }]}>
                  {activeBiomeIds.has(biome.id) ? (
                    <BiomeScenery biome={biome} width={width} height={b.height} isLive={isLive} />
                  ) : (
                    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID={`biome-scenery-${biome.id}`} />
                  )}
                </View>
              );
            })}

            {HAS_SVG_ROAD && (
              <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
                {transits.map(tr => {
                  const destLevel = nodeById.get(tr.spec.toLevel)?.level;
                  const unlocked = Boolean(destLevel && getLockReason(save, destLevel) === null);
                  const d = `M ${tr.from.x} ${tr.from.y} Q ${tr.x} ${(tr.from.y + tr.y) / 2}, ${tr.x} ${tr.y} Q ${tr.x} ${(tr.y + tr.to.y) / 2}, ${tr.to.x} ${tr.to.y}`;
                  return (
                    <React.Fragment key={`conduit-${tr.spec.id}`}>
                      <Path d={d} stroke={unlocked ? tr.spec.accentColor : '#A98C62'} strokeWidth={unlocked ? 14 : 10} fill="none" strokeLinecap="round" opacity={unlocked ? 0.24 : 0.2} />
                      <Path d={d} stroke={unlocked ? PAPER.cream : '#E9DAC0'} strokeWidth={4.5} fill="none" strokeDasharray="7 9" strokeLinecap="round" opacity={unlocked ? 0.92 : 0.65} />
                    </React.Fragment>
                  );
                })}
                {roadSegmentsByBiome.map(seg => {
                  if (seg.all.length < 2) return null;
                  const allD = mainRoadPathFor(seg.all);
                  const unlockedParts = seg.unlocked.length >= 2 ? [pathFor(seg.unlocked)] : [];
                  for (const fk of seg.unlockedForks) if (fk.parent) unlockedParts.push(forkCurveFor(fk.parent, fk));
                  const unlockedD = unlockedParts.join(' ');
                  return (
                    <React.Fragment key={`road-${seg.biome}`}>
                      <Path d={allD} stroke="#2C351B" strokeWidth={32} fill="none" strokeLinecap="round" opacity={0.22} transform="translate(0, 4.5)" />
                      <Path d={allD} stroke="#A98C62" strokeWidth={28} fill="none" strokeLinecap="round" />
                      <Path d={allD} stroke={PAPER.cream} strokeWidth={26} fill="none" strokeLinecap="round" />
                      <Path d={allD} stroke="#E9DAC0" strokeWidth={20} fill="none" strokeLinecap="round" />
                      <Path d={allD} stroke="#91734B" strokeWidth={2.3} fill="none" strokeDasharray="8 6.5" strokeLinecap="round" opacity={0.62} />
                      {unlockedD.length > 0 && (
                        <>
                          <Path d={unlockedD} stroke={PAPER.goldDark} strokeWidth={22.5} fill="none" strokeLinecap="round" opacity={0.55} />
                          <Path d={unlockedD} stroke={PAPER.gold} strokeWidth={20} fill="none" strokeLinecap="round" />
                          <Path d={unlockedD} stroke="#FFFDF5" strokeWidth={2.6} fill="none" strokeDasharray="8 6.5" strokeLinecap="round" opacity={0.95} />
                        </>
                      )}
                    </React.Fragment>
                  );
                })}
                {nodes.map(n => <Circle key={n.level.id} cx={n.x} cy={n.y} r={6} fill={PAPER.kraftRim} opacity={0.18} />)}
                {branches.filter(b => !arrivals.has(b.level.id)).map(b => (
                  <React.Fragment key={b.level.id}>
                    <Path d={`M ${b.parent!.x} ${b.parent!.y} L ${b.x} ${b.y}`} stroke={PAPER.cream} strokeWidth={14} strokeLinecap="round" fill="none" opacity={0.84} />
                    <Path d={`M ${b.parent!.x} ${b.parent!.y} L ${b.x} ${b.y}`} stroke={pathColor(b.level)} strokeWidth={5} strokeDasharray={`5 ${DASH_STEP - 3}`} strokeLinecap="round" fill="none" />
                  </React.Fragment>
                ))}
                {branches.map(b => {
                  const arrival = arrivals.get(b.level.id);
                  if (!arrival || !b.parent) return null;
                  return <AnimatedInkLine key={`ink-${b.level.id}`} testID={`secret-path-ink-${b.level.id}`} x1={b.parent.x} y1={b.parent.y} x2={b.x} y2={b.y} stroke={PAPER.gold} strokeWidth={9} durationMs={Math.max(MS.move, arrival.popMs - arrival.startMs)} delayMs={arrival.startMs} reduced={reducedMotion} />;
                })}
              </Svg>
            )}

            {branches.map(b => {
              const arrival = arrivals.get(b.level.id);
              if (!arrival) return null;
              const { points, angle } = dashesBetween(b.parent!, b);
              return points.map((pt, k) => <TrailDash key={`${b.level.id}-${k}`} at={pt} angle={angle} color={pathColor(b.level)} delay={arrival.startMs + k * ARRIVE.dashMs} still={reducedMotion} />);
            })}

            {banners.map(b => {
              const biome = BIOMES[b.biomeIndex];
              const open = isBiomeOpen(save, biome.id);
              const here = MAIN_LEVELS.filter(l => l.biome === biome.id);
              const earned = here.reduce((sum, l) => sum + levelStarsEarned(save, l), 0);
              const totalBiomeStars = Math.max(1, here.reduce((sum, l) => sum + levelMaxStars(l), 0));
              return (
                <View key={`title-${biome.id}`} pointerEvents="none" style={[s.bannerFloatBand, { top: b.y + b.height - 96 }]}>
                  <View style={[s.banner, PAPER_SHADOW.sm]}>
                    <PaperTextureLayer tone="cream" opacity={0.5} borderRadius={11} />
                    <WashiTape variant="cream" angle={-3} width={44} height={12} opacity={0.76} style={s.bannerTape} />
                    <View pointerEvents="none" style={s.bannerStitch} />
                    <Text style={[s.bannerTitle, { color: biome.colors.ink, fontSize: scaleText(14.5, textScale) }]}>{biome.name.toUpperCase()}</Text>
                    <Text style={[s.bannerSub, { color: PAPER.inkMuted, fontSize: scaleText(12, textScale) }]}>{biome.subtitle}</Text>
                    {open ? (
                      <View style={s.worldProgress} testID={`map-world-progress-${biome.id}`} accessibilityLabel={`${earned} of ${totalBiomeStars} stars in ${biome.name}`}>
                        <WorldProgressBar ratio={earned / totalBiomeStars} reduced={reducedMotion} />
                        <CraftIcon name="star" size={14} />
                        <Text style={[s.worldCount, { color: biome.colors.ink, fontSize: scaleText(11, textScale) }]}>{earned}/{totalBiomeStars}</Text>
                      </View>
                    ) : (
                      <View style={s.gate}>
                        <CraftIcon name="lock" size={15} />
                        <Text style={[s.gateText, { fontSize: scaleText(11, textScale) }]}>{biome.starGate} ★ to enter · you have {stars}</Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}

            {transits.map(tr => {
              const destLevel = nodeById.get(tr.spec.toLevel)?.level;
              const isRidingHere = activeTransitRide?.transit.spec.id === tr.spec.id;
              return (
                <WorldTransitStation key={tr.spec.id} transit={tr} unlocked={Boolean(destLevel && getLockReason(save, destLevel) === null)}
                  riding={isRidingHere} rideKey={activeTransitRide?.key ?? 0} inWindow={(tr.y >= windowTop && tr.y <= windowBottom) || isRidingHere}
                  still={reducedMotion} onPress={handlePressTransit} />
              );
            })}

            {branches.map(n => renderMapNode(n, true))}
            {nodes.map(n => renderMapNode(n, false))}

            {mapKeys.map(kp => {
              const attachedFocused = kp.keyDef.afterLevel === activePlayLevel.id;
              const attachedNode = nodeById.get(kp.keyDef.afterLevel);
              const keyReached = isMapKeyReached(save, kp.keyDef);
              const keyClaimed = isMapKeyClaimed(save, kp.keyDef);
              const keyReady = keyReached && !keyClaimed && hasLockedFriends;
              return (
                <MapKeyNode key={kp.keyDef.id} item={kp}
                  focusShiftX={attachedNode ? getMapKeyPlacement(kp, attachedNode, width, attachedFocused, keyReady).focusShiftX : 0}
                  reached={keyReached} claimed={keyClaimed} rescuedFighter={save.claimedMapKeys?.[kp.keyDef.id] ?? null}
                  hasLockedFriends={hasLockedFriends} inWindow={(kp.y >= windowTop && kp.y <= windowBottom) || attachedFocused}
                  isLive={isLive} still={reducedMotion} onPress={handleOpenMapKey} />
              );
            })}

            {activeTransitRide && !walkingKey && (
              <ActiveTransitRider key={activeTransitRide.key} transit={activeTransitRide.transit} fighterName={fighter.name} still={reducedMotion}
                onArrived={() => setActiveTransitRide(curr => (curr && curr.key === activeTransitRide.key ? null : curr))} />
            )}
            {fighterTravel && !walkingKey && !activeTransitRide && (
              <FighterTraveler key={fighterTravel.key} from={fighterTravel.from} to={fighterTravel.to} durationMs={fighterTravel.durationMs} fighterName={fighter.name}
                size={getMapNodeMetrics(activePlayLevel, width, true).fighterSize} still={reducedMotion}
                onArrived={() => setFighterTravel(curr => (curr && curr.key === fighterTravel.key ? null : curr))} />
            )}
            {walkingKey && (
              <KeyWalker key={walkingKey.keyDef.id} from={walkingKey.from} to={{ x: walkingKey.x, y: walkingKey.y }} fighterName={fighter.name} still={reducedMotion}
                onArrived={() => { band.cue('keyFound'); onWalkKeyArrived?.(walkingKey.keyDef.id); }} />
            )}
          </View>
        </ScrollView>

        <MapTiltShiftLens compact={isShortLandscape} />
      </View>

      <View style={[s.dock, PAPER_SHADOW.md, isVeryNarrow && s.dockNarrow, isShortLandscape && s.dockCompact, { paddingBottom: Math.max(insets.bottom, isShortLandscape ? 6 : Platform.OS === 'web' ? 12 : 10), justifyContent: !hasClearedAny && !campUnlocked ? 'center' : 'space-between' }]}>
        <View pointerEvents="none" style={s.barTextureClip}><PaperTextureLayer tone="cream" opacity={0.85} /></View>
        <View pointerEvents="none" style={s.dockTopStitch} />
        {hasClearedAny && <DockButton testID="map-dock-guide" craftIcon="book" label="Guide" onPress={onOpenGuide} />}

        <SpotlightTarget id="map:play-next" style={s.playNextSlot}>
          <AnimatedPressable
            testID="map-play-next"
            onPress={() => { spotlight?.notifyTargetActivated('map:play-next'); onSelectLevel(activePlayLevel); }}
            onPressIn={() => { void selectionHaptic?.(); playPressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reducedMotion ? STAYS : {}) }); }}
            onPressOut={() => { playPressed.value = reducedMotion ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS }) : withSpring(0, SPRING.snappy); }}
            accessibilityRole="button" style={[s.playNextOuter, playNextAnimStyle]}
          >
            <NineSlicePlate source={NB3_ASSETS.mapPlayBtnGold} slice={NB3_SLICES.mapPlayBtnGold.slice} edgeWidth={NB3_SLICES.mapPlayBtnGold.edgeWidth} style={s.playNextNb3Plate} />
            <View style={[s.playNextRow, isVeryNarrow && s.playNextRowNarrow]}>
              <View style={[s.playNextAvatarSlot, isVeryNarrow && s.playNextAvatarSlotNarrow]}>
                <FighterAvatar character={fighter.name} size={isVeryNarrow ? 50 : 64} mood="anticipation" animate={false} lightweight paperCutout showStandeeBase={false} />
              </View>
              <View style={s.playNextCopy}>
                <Text style={[s.playNextLabel, isVeryNarrow && s.playNextLabelNarrow, { fontSize: scaleText(isVeryNarrow ? 15 : 18, textScale) }]} numberOfLines={1}>
                  {activePlayLevel.rules.sandbox ? 'Practice Arena' : `Play ${formatBattleShort(activePlayLevel.id)}`}
                </Text>
                <Text style={[s.playNextSub, isVeryNarrow && s.playNextSubNarrow, { fontSize: scaleText(isVeryNarrow ? 11.2 : 13, textScale) }]} numberOfLines={1}>
                  {formatVsFoe(levelFoe(activePlayLevel).name, !!activePlayLevel.rules.sandbox)}
                </Text>
              </View>
            </View>
          </AnimatedPressable>
        </SpotlightTarget>

        {(hasClearedAny || campUnlocked) && (
          <SpotlightTarget id="map:camp-btn" enabled={campUnlocked}>
            <DockButton
              testID="map-dock-camp" craftIcon="campfire" label="Camp"
              onPress={() => {
                const activeId = spotlight?.session?.tour.id;
                const viaForced =
                  totalWorkshopSpend(saveRef.current) === 0 &&
                  (forcedCampTourArmedRef.current ||
                    forcedCampTourStatus.shouldForce ||
                    activeId === 'adv_camp_forced_map' ||
                    activeId === 'adv_camp_forced_reforce');
                forcedCampTourArmedRef.current = false;
                spotlight?.notifyTargetActivated('map:camp-btn');
                if (viaForced && onOpenCampFromForcedTour) onOpenCampFromForcedTour();
                else onOpenCamp();
              }}
              disabled={!campUnlocked}
              badge={campUnlocked && ((save.workshopUnlocked && refundableCoins(save) === 0 && save.coins >= 200) || (save.bountiesUnlocked && BOUNTIES.some(b => isBountyUnlocked(save, b) && !save.completedBounties.includes(b.id) && b.progress(save) / b.target >= 0.75)))}
            />
          </SpotlightTarget>
        )}
      </View>
    </View>
  );
};

function useScalePress(still?: boolean) {
  const pressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);
  const pressStyle = useAnimatedStyle(() =>
    still
      ? { opacity: 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity) }
      : { transform: [{ scale: 1 - pressed.value * (1 - SCALE.press) }] }
  );
  const onPressIn = () => {
    pressed.value = stayTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui });
  };
  const onPressOut = () => {
    pressed.value = still
      ? stayTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui })
      : withSpring(0, SPRING.snappy);
  };
  return { pressStyle, onPressIn, onPressOut };
}

const WorldProgressBar: React.FC<{ ratio: number; reduced: boolean }> = memo(function WorldProgressBar({ ratio, reduced }) {
  const clamped = Math.max(0, Math.min(1, ratio));
  const fill = useSharedValue(reduced ? clamped : 0);
  useEffect(() => {
    if (reduced) { fill.value = clamped; return; }
    fill.value = withTiming(clamped, { duration: MS.move, easing: EASE.enterSoft });
    return () => cancelAnimation(fill);
  }, [clamped, reduced, fill]);
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));
  return <View style={s.worldTrack}><Animated.View style={[s.worldFill, fillStyle]} /></View>;
});

const DockButton: React.FC<{ testID?: string; craftIcon: CraftIconName; label: string; onPress: () => void; disabled?: boolean; badge?: boolean }> = ({
  testID, craftIcon, label, onPress, disabled, badge,
}) => {
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const pressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);
  const animStyle = useAnimatedStyle(() =>
    reduced ? { opacity: disabled ? 0.42 : 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity) }
      : { opacity: disabled ? 0.42 : 1, transform: [{ scale: 1 - pressed.value * (1 - BTN_PRESS.scale) }] }
  );
  return (
    <AnimatedPressable testID={testID} onPress={onPress} disabled={disabled}
      onPressIn={() => { if (!disabled) { void selectionHaptic?.(); pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reduced ? STAYS : {}) }); } }}
      onPressOut={() => { pressed.value = reduced ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS }) : withSpring(0, SPRING.snappy); }}
      accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={[s.dockBtn, animStyle]} accessibilityLabel={label}>
      <View style={s.dockIconSlot}>
        {disabled ? <Image source={NB3_ASSETS.mapIconLock} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockLockImg} />
          : craftIcon === 'book' ? <Image source={NB3_ASSETS.mapIconGuide} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockGuideImg} />
          : craftIcon === 'campfire' ? <Image source={NB3_ASSETS.mapIconCampfire} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockCampImg} />
          : <CraftIcon name={craftIcon} size={38} sticker stickerBorderPx={3.0} />}
        {badge && <View style={[s.badgeDot, PAPER_SHADOW.sm]} />}
      </View>
      <View style={s.dockLabelPill}><Text style={[s.dockLabel, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{label}</Text></View>
    </AnimatedPressable>
  );
};

const TrailDash: React.FC<{ at: Point; angle: number; color: string; delay: number; still?: boolean }> = ({ at, angle, color, delay, still }) => {
  const t = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (!still) t.value = withDelay(delay, withTiming(1, { duration: MS.quick, easing: EASE.enter }));
    return () => cancelAnimation(t);
  }, [delay, still, t]);
  const style = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ rotate: `${angle}rad` }, { scale: 0.4 + 0.6 * t.value }] }));
  return <Animated.View pointerEvents="none" style={[s.dash, { left: at.x - 4, top: at.y - 2.5, backgroundColor: color }, style]} />;
};

const Arrival: React.FC<{ delay: number; size: number; still?: boolean; children: React.ReactNode }> = ({ delay, size, still, children }) => {
  const pop = useSharedValue(still ? 1 : 0);
  const ring = useSharedValue(0);
  const tag = useSharedValue(0);
  useEffect(() => {
    const tagHoldMs = Math.max(MS.hero, ARRIVE.tagMs - MS.hero);
    if (still) {
      pop.value = 1; ring.value = 0;
      const fadeDur = reducedFadeMs(MS.quick);
      tag.value = staySequence(
        stayTiming(1, { duration: fadeDur, easing: EASE.ui }),
        stayDelay(tagHoldMs, stayTiming(0, { duration: exitMs(fadeDur), easing: EASE.exitSoft }))
      );
    } else {
      pop.value = withDelay(delay, withSequence(
        withTiming(SCALE.reward, { duration: MS.screen, easing: EASE.enter }),
        withSpring(1, SPRING.lively)
      ));
      ring.value = withDelay(delay, withTiming(1, { duration: MS.hero, easing: EASE.enterSoft }));
      tag.value = withDelay(delay + MS.feedback, withSequence(
        withTiming(1, { duration: MS.quick, easing: EASE.ui }),
        withDelay(tagHoldMs, withTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft }))
      ));
    }
    return () => { cancelAnimation(pop); cancelAnimation(ring); cancelAnimation(tag); };
  }, [delay, still, pop, ring, tag]);
  const popStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, pop.value * 4), transform: [{ scale: pop.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value === 0 ? 0 : 1 - ring.value, transform: [{ scale: 0.6 + ring.value * 1.6 }] }));
  const tagStyle = useAnimatedStyle(() => ({ opacity: tag.value, transform: [{ translateY: still ? 0 : (1 - tag.value) * 6 }] }));
  return (
    <View style={s.arrival} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={[s.arrivalRing, { width: size, height: size, borderRadius: size / 2, top: 6 }, ringStyle]} />
      <Animated.View style={[s.arrival, popStyle]} pointerEvents="box-none">{children}</Animated.View>
      <Animated.View testID="secret-path-reveal" pointerEvents="none" style={[s.secretTag, tagStyle]}><Text style={s.secretTagText}>SECRET PATH!</Text></Animated.View>
    </View>
  );
};

const ReadyMapKeyNode: React.FC<{ item: KeyPos; focusShiftX?: number; isLive: boolean; still?: boolean; onPress: (keyId: string) => void }> = memo(function ReadyMapKeyNode({
  item, focusShiftX = 0, isLive, still, onPress,
}) {
  const { keyDef, x, y } = item;
  const shiftX = useSharedValue(focusShiftX);
  useEffect(() => {
    if (still) { cancelAnimation(shiftX); shiftX.value = focusShiftX; return; }
    shiftX.value = withTiming(focusShiftX, { duration: MS.move, easing: EASE.enterSoft });
    return () => cancelAnimation(shiftX);
  }, [focusShiftX, still, shiftX]);
  const shiftStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shiftX.value }] }));

  const halo = useSharedValue(0);
  const appActive = useAppActive();
  const haloLive = isLive && appActive && !still;
  useEffect(() => {
    if (!haloLive) { cancelAnimation(halo); halo.value = 0; return; }
    halo.value = 0;
    // 3 inviting gold pulses on entry, then settles cleanly at 0 (zero 120Hz ProMotion pinning)
    halo.value = withRepeat(withTiming(1, { duration: MS.hero + MS.panel, easing: EASE.enterSoft }), 3);
    return () => cancelAnimation(halo);
  }, [haloLive, halo]);
  const haloStyle = useAnimatedStyle(() => ({ opacity: halo.value === 0 ? 0 : (1 - halo.value) * 0.72, transform: [{ scale: 0.92 + halo.value * 0.65 }] }));
  const { pressStyle, onPressIn, onPressOut } = useScalePress(still);

  return (
    <Animated.View style={[s.keyWrap, { left: x - 54, top: y - 26 }, shiftStyle]} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={[s.keyHalo, haloStyle]} />
      <Bob active={isLive} amount={3} phase={Math.PI * 1.32} periodMs={MAP_BOB_PERIODS.key}>
        <Animated.View style={pressStyle}>
          <TouchableOpacity testID={`map-key-${keyDef.id}`} onPress={() => onPress(keyDef.id)} onPressIn={onPressIn} onPressOut={onPressOut}
            activeOpacity={0.85} accessibilityRole="button" accessibilityState={{ disabled: false }} accessibilityLabel="Golden Key ready — tap to free a caged friend"
            style={[s.keyCircle, s.keyCircleReady, PAPER_SHADOW.sm]}>
            <GoldenKeyArt size={36} dimmed={false} />
          </TouchableOpacity>
        </Animated.View>
      </Bob>
      <View style={[s.keyReadyTag, PAPER_SHADOW.sm]} pointerEvents="none"><Text style={s.keyReadyText}>FREE FRIEND!</Text></View>
    </Animated.View>
  );
});

const MapKeyNode: React.FC<{
  item: KeyPos; focusShiftX?: number; reached: boolean; claimed: boolean; rescuedFighter: CharacterName | null;
  hasLockedFriends: boolean; inWindow?: boolean; isLive: boolean; still?: boolean; onPress: (keyId: string) => void;
}> = memo(function MapKeyNode({ item, focusShiftX = 0, reached, claimed, rescuedFighter, hasLockedFriends, inWindow = true, isLive, still, onPress }) {
  const { keyDef, x, y } = item;
  const shiftTransform = focusShiftX !== 0 ? { transform: [{ translateX: focusShiftX }] } : undefined;
  if (claimed && rescuedFighter) {
    return (
      <View testID={`map-key-${keyDef.id}`} accessibilityLabel={`Golden Key redeemed: freed ${rescuedFighter}`} style={[s.keyWrap, { left: x - 54, top: y - 18 }, shiftTransform]} pointerEvents="none">
        {inWindow ? (
          <View style={[s.keyClaimed, PAPER_SHADOW.sm]}>
            <FighterAvatar character={rescuedFighter} size={28} mood="victory" animate={false} lightweight paperCutout showStandeeBase={false} />
            <View style={s.keyClaimedDot}><Text style={s.keyClaimedDotCheck}>✓</Text></View>
          </View>
        ) : <View style={s.keyClaimed} />}
      </View>
    );
  }
  if (reached && !claimed && hasLockedFriends) return <ReadyMapKeyNode item={item} focusShiftX={focusShiftX} isLive={isLive} still={still} onPress={onPress} />;
  return (
    <View style={[s.keyWrap, { left: x - 54, top: y - 24 }, shiftTransform]} pointerEvents="none">
      <TouchableOpacity testID={`map-key-${keyDef.id}`} disabled onPress={() => onPress(keyDef.id)} activeOpacity={0.85} accessibilityRole="button" accessibilityState={{ disabled: true }}
        accessibilityLabel={`Golden Key on ${keyDef.afterLevel} — beat this battle to unlock a friend`} style={s.keyDieCutSlot}>
        {inWindow && <Image source={NB3_ASSETS.mapIconKey} resizeMode="contain" accessibilityIgnoresInvertColors style={s.keyStickerImg} />}
      </TouchableOpacity>
      {inWindow && <View style={[s.keyLockedTag, PAPER_SHADOW.sm]} pointerEvents="none"><Text style={s.keyLockedText}>WIN KEY</Text></View>}
    </View>
  );
});

const FighterTraveler: React.FC<{ from: Point; to: Point; durationMs: number; fighterName: CharacterName; size: number; still?: boolean; onArrived: () => void }> = ({
  from, to, durationMs, fighterName, size, still, onArrived,
}) => {
  const onArrivedRef = useRef(onArrived); onArrivedRef.current = onArrived;
  const progress = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) { onArrivedRef.current(); return; }
    progress.value = 0;
    progress.value = withTiming(1, { duration: durationMs, easing: EASE.move });
    const t = setTimeout(() => onArrivedRef.current(), durationMs + 16);
    return () => { clearTimeout(t); cancelAnimation(progress); };
  }, [durationMs, still, progress]);
  const dx = from.x - to.x, dy = from.y - to.y;
  const hopLift = Math.min(40, Math.max(24, Math.round(Math.hypot(dx, dy) * 0.16)));
  const style = useAnimatedStyle(() => {
    const t = progress.value;
    const stretch = 1 + Math.sin(Math.PI * t) * 0.08;
    const vol = volumeScale(stretch, SQUASH_TIER.lively.conserve);
    return {
      opacity: t <= 0.9 ? 1 : Math.max(0, 1 - (t - 0.9) / 0.1),
      transform: [{ translateX: dx * (1 - t) }, { translateY: dy * (1 - t) + sampleJumpArcY(t, hopLift, ARC.jumpApexT) }, { scaleX: vol.scaleX }, { scaleY: vol.scaleY }],
    };
  });
  return (
    <Animated.View testID="map-fighter-traveler" pointerEvents="none" style={[s.fighterTraveler, { left: to.x - Math.round(size / 2), top: to.y - Math.round(size * 0.72), width: size, height: size }, style]}>
      <FighterAvatar character={fighterName} size={size} mood="anticipation" animate={false} lightweight paperCutout showStandeeBase />
    </Animated.View>
  );
};

const ScalePop: React.FC<{ from: number; to: number; delayMs?: number; springCfg: (typeof SPRING)[keyof typeof SPRING]; epoch?: number; still?: boolean; pointerEvents?: 'box-none' | 'none'; children: React.ReactNode }> = memo(function ScalePop({
  from, to, delayMs = 0, springCfg, epoch = 1, still, pointerEvents = 'box-none', children,
}) {
  const scale = useSharedValue(epoch > 0 && !still ? from : to);
  useEffect(() => {
    if (still || epoch === 0) { cancelAnimation(scale); scale.value = to; return; }
    scale.value = from;
    scale.value = delayMs > 0 ? withDelay(delayMs, withSpring(to, springCfg)) : withSpring(to, springCfg);
    return () => cancelAnimation(scale);
  }, [epoch, delayMs, still, scale, from, to, springCfg]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={style} pointerEvents={pointerEvents}>{children}</Animated.View>;
});

const KeyWalker: React.FC<{ from: Point; to: Point; fighterName: CharacterName; still?: boolean; onArrived: () => void }> = ({ from, to, fighterName, still, onArrived }) => {
  const onArrivedRef = useRef(onArrived); onArrivedRef.current = onArrived;
  const progress = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) { const t = setTimeout(() => onArrivedRef.current(), STAGGER.item); return () => clearTimeout(t); }
    progress.value = 0;
    progress.value = withTiming(1, { duration: KEY_WALK_MS, easing: EASE.move });
    const t = setTimeout(() => onArrivedRef.current(), KEY_WALK_MS + STAGGER.item);
    return () => { clearTimeout(t); cancelAnimation(progress); };
  }, [still, progress]);
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  const style = useAnimatedStyle(() => {
    const t = progress.value;
    const pt = sampleArcPoint(dx, dy, 0, 0, t, 0.14);
    const stretch = 1 + Math.sin(Math.PI * t) * 0.14;
    const vol = volumeScale(stretch, SQUASH_TIER.playful.conserve);
    return {
      transform: [
        { translateX: pt.x },
        { translateY: pt.y + sampleJumpArcY(t, 26, ARC.jumpApexT) },
        { scaleX: vol.scaleX },
        { scaleY: vol.scaleY },
      ],
    };
  });
  return (
    <Animated.View testID="map-key-walker" pointerEvents="none" style={[s.keyWalker, { left: to.x - 22, top: to.y - 26 }, style]}>
      <FighterAvatar character={fighterName} size={44} mood="victory" animate={false} lightweight paperCutout showStandeeBase />
    </Animated.View>
  );
};

const PressableNodeWrap: React.FC<{ still?: boolean; children: (handlers: { onPressIn: () => void; onPressOut: () => void }) => React.ReactNode }> = memo(function PressableNodeWrap({ still, children }) {
  const { pressStyle, onPressIn, onPressOut } = useScalePress(still);
  return <Animated.View style={pressStyle} pointerEvents="box-none">{children({ onPressIn, onPressOut })}</Animated.View>;
});

const MapNode: React.FC<{
  node: NodePos; mapWidth: number; stars: number; maxStageStars: number; cleared: boolean; mastered: boolean; locked: boolean; comingUp: boolean;
  isNew: boolean; hidesLoot: boolean; hasKey?: boolean; isFrontier: boolean; isSelected: boolean;
  isCameraInspect?: boolean; selectionEpoch?: number; fighterArriving?: boolean; fighterArrivalDelayMs?: number; inWindow?: boolean;
  hideAvatar?: boolean; isLive: boolean; onSelectLevel: (level: LevelDef) => void; fighterName: CharacterName; arriveAtMs?: number; still?: boolean;
}> = memo(function MapNode({
  node, mapWidth, stars, maxStageStars, cleared, mastered, locked, comingUp, isNew, hidesLoot, hasKey, isFrontier,
  isSelected, isCameraInspect = false, selectionEpoch = 0, fighterArriving = false,
  fighterArrivalDelayMs = 0, inWindow = true, hideAvatar, isLive, onSelectLevel, fighterName, arriveAtMs, still,
}) {
  const { level, x, y } = node;
  const foe = levelFoe(level);
  const practice = !!level.rules.sandbox;
  const elite = !!level.branchOf && !practice;
  const isHeroStage = isSelected && !locked;
  const metrics = getMapNodeMetrics(level, mapWidth, isHeroStage, Boolean(hasKey && !locked));
  const { pedW, pedH, pedDepth, enemySize, fighterSize, hitTopPad, hitW, hitH, roadAnchorOffsetY, wrapW } = metrics;
  const displayX = getMapNodeDisplayX(x, mapWidth, level, isHeroStage);
  const a11yLabel = `${formatBattleShort(level.id)} ${formatVsFoe(foe.name, practice)}${locked ? ' locked' : ''}`;

  if (!inWindow && !isFrontier && !isSelected && !isCameraInspect && arriveAtMs === undefined) {
    return (
      <View style={[s.nodeWrap, { width: wrapW, left: displayX - wrapW / 2, top: y - roadAnchorOffsetY }]} pointerEvents="box-none">
        <TouchableOpacity testID={`map-node-${level.id}`} onPress={() => onSelectLevel(level)} activeOpacity={0.88} accessibilityLabel={a11yLabel} accessibilityState={{ selected: false }} style={{ width: hitW, height: hitH, alignItems: 'center', justifyContent: 'flex-end' }}>
          {hidesLoot && <View pointerEvents="none" testID={`map-loot-${level.id}`} accessibilityLabel="A reward is still hidden here" />}
        </TouchableOpacity>
        <View style={s.nodeMeta} pointerEvents="none"><Text style={[s.nodeLabel, locked && { color: PAPER.inkMuted }]}>{formatNodeBadge(level.id)}</Text></View>
      </View>
    );
  }

  const topColor = locked ? PAPER.creamMuted : practice ? '#FAF0CC' : elite ? '#F6E2E6' : mastered ? '#FFF6D4' : isHeroStage || isFrontier ? '#FFF9E2' : PAPER.cream;
  const accentColor = locked ? PAPER.kraftDark : practice ? PRACTICE : elite ? ELITE : isHeroStage || isFrontier || hasKey ? PAPER.gold : mastered ? '#DFB53A' : PAPER.kraft;

  const renderNodeTouchable = (handlers?: { onPressIn: () => void; onPressOut: () => void }) => (
    <TouchableOpacity testID={`map-node-${level.id}`} onPress={() => onSelectLevel(level)} onPressIn={handlers?.onPressIn} onPressOut={handlers?.onPressOut}
      activeOpacity={0.88} accessibilityLabel={a11yLabel} accessibilityState={{ selected: isSelected && !locked }} style={[s.pedestalHit, { width: hitW, paddingTop: hitTopPad }]}>
      <View pointerEvents="none" style={s.pedestalArtWrap}>
        <CorrugatedPedestal variant="round" width={pedW} height={pedH} depth={pedDepth} topColor={topColor} accentColor={accentColor} active={isHeroStage || Boolean(hasKey && !locked)} locked={locked} stitched>
          {isHeroStage ? (
            <View style={s.heroDeckRow} pointerEvents="none">
              <View testID="map-fighter-standee" style={[s.heroFighterSlot, { opacity: hideAvatar ? 0 : 1 }]}>
                <Bob amount={3} active={isLive && !hideAvatar} phase={Math.PI * 0.78} periodMs={MAP_BOB_PERIODS.hero}>
                  <FighterAvatar character={fighterName} size={fighterSize} mood="anticipation" animate={false} lightweight paperCutout showStandeeBase />
                </Bob>
              </View>
              <View style={s.heroEnemySlot}>
                <ScalePop from={0.76} to={1} delayMs={Math.max(OVERLAP.secondaryMs, fighterArrivalDelayMs)} springCfg={SPRING.playful} epoch={selectionEpoch} still={still} pointerEvents="none">
                  <EnemyAvatar enemy={foe} size={enemySize} mood="menacing" lightweight={!isLive} animate={isLive && !fighterArriving} paperCutout showStandeeBase />
                </ScalePop>
              </View>
            </View>
          ) : locked && comingUp ? (
            <View style={[s.comingUp, isCameraInspect && s.comingUpInspect]}>
              <EnemyAvatar enemy={foe} size={enemySize} mood="idle" variant="closeup" lightweight animate={false} paperCutout showStandeeBase={false} />
            </View>
          ) : locked ? (
            <Image source={NB3_ASSETS.mapIconLock} resizeMode="contain" accessibilityIgnoresInvertColors style={s.lockedPadlockImg} />
          ) : (
            <EnemyAvatar enemy={foe} size={enemySize} mood={isFrontier ? 'menacing' : 'idle'} variant="closeup" lightweight animate={false} paperCutout showStandeeBase={false} />
          )}
        </CorrugatedPedestal>
      </View>
      {elite && <View pointerEvents="none" style={[s.skull, PAPER_SHADOW.sm]}><CraftIcon name="shield" size={16} /></View>}
      {level.isBoss && (!locked || comingUp) && <View pointerEvents="none" style={[s.crown, isHeroStage && s.crownHero, PAPER_SHADOW.sm]}><CraftIcon name="crown" size={isHeroStage ? 22 : 19} /></View>}
      {locked && comingUp && <View pointerEvents="none" style={s.lockBadge}><Image source={NB3_ASSETS.mapIconLock} resizeMode="contain" accessibilityIgnoresInvertColors style={s.lockCornerImg} /></View>}
      {hidesLoot && (
        <View pointerEvents="none" style={[s.lootTag, isHeroStage && s.lootTagHero, locked && { opacity: 0.92 }]} testID={`map-loot-${level.id}`} accessibilityLabel="A reward is still hidden here">
          <Image source={NB3_ASSETS.mapIconChest} resizeMode="contain" accessibilityIgnoresInvertColors style={isHeroStage ? s.lootChestImgHero : s.lootChestImg} />
        </View>
      )}
    </TouchableOpacity>
  );

  const nodeButton = locked
    ? (isCameraInspect ? <ScalePop from={0.96} to={1.08} springCfg={SPRING.snappy} still={still}>{renderNodeTouchable()}</ScalePop> : renderNodeTouchable())
    : <PressableNodeWrap still={still}>{renderNodeTouchable}</PressableNodeWrap>;

  const content = (
    <>
      {isNew && arriveAtMs === undefined && (
        <View style={[s.newRibbonWrap, isHeroStage && s.newRibbonHero, hasKey && !isHeroStage && s.newRibbonWithKey]} pointerEvents="none">
          <View style={isHeroStage ? s.nb3NewRibbonHero : s.nb3NewRibbon}>
            <Image source={NB3_ASSETS.mapRibbonNew} resizeMode="contain" accessibilityIgnoresInvertColors style={s.nb3NewRibbonImg} />
            <Text style={isHeroStage ? s.nb3NewRibbonTextHero : s.nb3NewRibbonText}>NEW</Text>
          </View>
        </View>
      )}
      {isHeroStage ? (
        <ScalePop from={0.72} to={1} delayMs={OVERLAP.primaryMs} springCfg={SPRING.lively} epoch={selectionEpoch} still={still}>
          <Bob active={isLive} amount={2.5} phase={0} periodMs={MAP_BOB_PERIODS.pedestal}>{nodeButton}</Bob>
        </ScalePop>
      ) : nodeButton}
      <View style={[s.nodeMeta, isHeroStage && s.nodeMetaHero]} pointerEvents="none">
        {!locked && !practice && maxStageStars > 0 && <MapCraftStarRow stars={stars} maxStageStars={maxStageStars} cleared={cleared} size={isHeroStage ? 18 : 15} />}
        <SwallowtailNumberFlag label={formatNodeBadge(level.id)} locked={locked} />
        {level.finaleBossSlug && (
          <View testID={`map-finale-title-${level.id}`} style={[s.finaleTitlePlaque, { maxWidth: metrics.finaleTitleMaxW }, isHeroStage && s.finaleTitlePlaqueHero, locked && s.finaleTitlePlaqueLocked]}>
            <Text style={[s.finaleTitleText, mapWidth < 380 && s.finaleTitleTextNarrow, locked && s.finaleTitleTextLocked]} numberOfLines={2}>{foe.name}</Text>
          </View>
        )}
      </View>
    </>
  );

  return (
    <View style={[s.nodeWrap, { width: wrapW, left: displayX - wrapW / 2, top: y - roadAnchorOffsetY, zIndex: isHeroStage ? 7 : isCameraInspect ? 5 : 3 }]} pointerEvents="box-none">
      {arriveAtMs === undefined ? content : <Arrival delay={arriveAtMs} size={pedW} still={still}>{content}</Arrival>}
    </View>
  );
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#B8D27D', overflow: 'hidden', ...(Platform.OS === 'web' ? ({ contain: 'layout style' } as ViewStyle) : null) },
  mapCanvasWrap: { flex: 1, position: 'relative', overflow: 'hidden' },
  barTextureClip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  topBar: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: PAPER.cream, borderBottomWidth: 1.5, borderBottomColor: '#D0BD9F', zIndex: 14 },
  topBarStitch: { position: 'absolute', left: 6, right: 6, bottom: 2.5, height: 0, borderBottomWidth: 1.4, borderStyle: 'dashed', borderColor: '#B59B78', zIndex: 2 },
  topBarNarrow: { gap: 3, paddingHorizontal: 5 },
  topBarCompact: { paddingVertical: 5 },
  helpBadgeWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center', flexShrink: 0, zIndex: 3 },
  resourceCluster: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 0, zIndex: 3 },
  resourceClusterNarrow: { gap: 3 },
  coopPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: PAPER.goldBanner, borderColor: PAPER.goldDark, borderWidth: 1.5, borderBottomWidth: 2.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, minWidth: 44, minHeight: 38 },
  coopPillCompact: { paddingHorizontal: 6, gap: 2 },
  coopPillActive: { backgroundColor: PAPER.sageHeader, borderColor: PAPER.teal },
  coopPillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.3 },
  coopPillTextActive: { color: PAPER.tealDark },
  resourceBadge: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, minHeight: 32 },
  resourceBadgeNarrow: { gap: 2, paddingHorizontal: 5 },
  resourceCount: { fontFamily: MONO_FONT, fontWeight: '900', color: PAPER.ink, fontSize: 13.5, fontVariant: ['tabular-nums'] },
  resourceCountNarrow: { fontSize: 11.5 },
  menuBtn: { position: 'relative', minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  backArrowSlot: { alignItems: 'center', justifyContent: 'center' },
  topOctagonImg: { width: 39, height: 39 },
  topStarImg: { width: 19, height: 19 },
  topStarImgNarrow: { width: 15, height: 15 },
  topCoinsImg: { width: 22, height: 21 },
  topCoinsImgNarrow: { width: 16, height: 16 },
  title: { flex: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.7, color: '#6E5035', fontSize: 16.5, zIndex: 3 },
  titleNarrow: { fontSize: 12, letterSpacing: 0.2, minWidth: 0 },
  guideBannerFloat: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 10, paddingTop: 5, paddingBottom: 4, zIndex: 11 },
  guideBannerCompact: { paddingTop: 4, paddingBottom: 2 },
  band: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  worldProgress: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  worldTrack: { width: 96, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep, overflow: 'hidden' },
  worldFill: { width: '100%', height: '100%', backgroundColor: PAPER.gold, transformOrigin: 'left center' },
  worldCount: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  comingUp: { opacity: 0.78 },
  comingUpInspect: { opacity: 0.94 },
  lockedPadlockImg: { width: 30, height: 38 },
  lockBadge: { position: 'absolute', bottom: 10, right: -2, zIndex: 6 },
  lockCornerImg: { width: 24, height: 30 },
  lootTag: { position: 'absolute', bottom: 8, left: -10, zIndex: 9 },
  lootTagHero: { bottom: 10, left: 26 },
  lootChestImg: { width: 38, height: 36 },
  lootChestImgHero: { width: 44, height: 42 },
  nb3NewRibbon: { position: 'relative', width: 96, height: 26, alignItems: 'center', justifyContent: 'center', paddingBottom: 2 },
  nb3NewRibbonHero: { position: 'relative', width: 112, height: 30, alignItems: 'center', justifyContent: 'center', paddingBottom: 2 },
  nb3NewRibbonImg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  nb3NewRibbonText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', letterSpacing: 1.1, color: '#4C3012', zIndex: 2 },
  nb3NewRibbonTextHero: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', letterSpacing: 1.2, color: '#4C3012', zIndex: 2 },
  keyStickerImg: { width: 42, height: 45 },
  bannerFloatBand: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 6 },
  banner: { position: 'relative', backgroundColor: PAPER.cream, borderWidth: 1.25, borderBottomWidth: 2.8, borderColor: '#BCA584', borderBottomColor: '#9E825E', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 7, alignItems: 'center', gap: 2 },
  bannerTape: { position: 'absolute', top: -7, alignSelf: 'center', zIndex: 6 },
  bannerStitch: { position: 'absolute', top: 3, right: 3, bottom: 3, left: 3, borderRadius: 9, borderWidth: 1, borderStyle: 'dashed', borderColor: '#BEA889' },
  bannerTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.8, fontSize: 14.5 },
  bannerSub: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600' },
  gate: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '92%', backgroundColor: PAPER.walnut, paddingHorizontal: 9, paddingVertical: 3.5, borderRadius: 6, borderWidth: 1, borderColor: PAPER.ink, marginTop: 4 },
  gateText: { flexShrink: 1, color: PAPER.cream, fontWeight: '800', fontSize: 11, fontVariant: ['tabular-nums'] },
  nodeWrap: { position: 'absolute', width: 142, alignItems: 'center' },
  heroDeckRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 2 },
  heroFighterSlot: { marginRight: -16, marginBottom: 0, zIndex: 5 },
  heroEnemySlot: { marginLeft: -6, zIndex: 4 },
  fighterTraveler: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  pedestalHit: { position: 'relative', alignItems: 'center', justifyContent: 'flex-end' },
  pedestalArtWrap: { alignItems: 'center', justifyContent: 'flex-end' },
  dash: { position: 'absolute', width: 8, height: 5, borderRadius: 2.5 },
  arrival: { width: '100%', alignItems: 'center' },
  arrivalRing: { position: 'absolute', borderWidth: 4, borderColor: PAPER.gold },
  secretTag: { marginTop: 2, backgroundColor: PAPER.gold, borderWidth: 1.5, borderColor: PAPER.goldEdge, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1.5 },
  secretTagText: { color: INK, fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  skull: { position: 'absolute', top: 8, right: 4, backgroundColor: PAPER.stickerWhite, borderRadius: 11, borderWidth: 1.5, borderColor: PAPER.kraftRim, padding: 2, zIndex: 6 },
  crown: { position: 'absolute', top: 2, backgroundColor: PAPER.stickerWhite, borderRadius: 12, borderWidth: 1.5, borderColor: PAPER.goldEdge, padding: 2, zIndex: 6 },
  crownHero: { top: 6, right: 18 },
  stageStarPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.35, borderBottomWidth: 2.25, borderColor: '#C5AF8B', paddingHorizontal: 7, paddingVertical: 1.5, marginBottom: 1, ...PAPER_SHADOW.sm },
  stageStarPillCleared: { borderColor: PAPER.teal, backgroundColor: '#F3FAF6' },
  stageStarPillMastered: { borderColor: PAPER.goldEdge, backgroundColor: '#FFF3C7' },
  stageClearedCheck: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.tealDark },
  stageStarPillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  stageStarPillTextMastered: { color: '#7C4B08' },
  nodeMeta: { alignItems: 'center', marginTop: -25, gap: 1, zIndex: 8 },
  nodeMetaHero: { marginTop: -31, gap: 2 },
  numberFlagWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, paddingBottom: 5, marginTop: 1 },
  numberFlagFallback: { backgroundColor: PAPER.cream, borderWidth: 1.2, borderColor: '#C6AF8B', borderRadius: 4 },
  nodeNumberRibbonLocked: { opacity: 0.88 },
  nodeLabel: { fontFamily: MONO_FONT, fontWeight: '900', color: PAPER.ink, fontSize: 11.5, letterSpacing: 0.5, fontVariant: ['tabular-nums'], zIndex: 2 },
  finaleTitlePlaque: { marginTop: 2, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 8, backgroundColor: PAPER.cream, borderWidth: 1.4, borderBottomWidth: 2.5, borderColor: '#C59A38', borderBottomColor: '#98721E', alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  finaleTitlePlaqueHero: { backgroundColor: '#FFF9E2', borderColor: PAPER.goldDark, borderBottomColor: '#8B6214' },
  finaleTitlePlaqueLocked: { backgroundColor: PAPER.creamMuted, borderColor: '#A8947A', borderBottomColor: '#8A765D', opacity: 0.92 },
  finaleTitleText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 11, lineHeight: 13.5, color: PAPER.ink, textAlign: 'center', letterSpacing: 0.2 },
  finaleTitleTextNarrow: { fontSize: 11, lineHeight: 13 },
  finaleTitleTextLocked: { color: PAPER.inkSoft },
  newRibbonWrap: { position: 'absolute', top: -12, alignSelf: 'center', zIndex: 8 },
  newRibbonHero: { top: -8, right: 10, alignSelf: undefined, zIndex: 3 },
  newRibbonWithKey: { top: -14 },
  keyWrap: { position: 'absolute', width: 108, alignItems: 'center', zIndex: 8 },
  keyHalo: { position: 'absolute', top: 0, width: 50, height: 50, borderRadius: 25, borderWidth: 3.5, borderColor: PAPER.gold },
  keyDieCutSlot: { alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44 },
  keyCircle: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderBottomWidth: 4 },
  keyCircleReady: { width: 50, height: 50, borderRadius: 25, backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  keyReadyTag: { marginTop: 3, backgroundColor: PAPER.walnut, borderRadius: 8, borderWidth: 1.5, borderColor: PAPER.gold, paddingHorizontal: 7, paddingVertical: 2 },
  keyReadyText: { fontFamily: DISPLAY_FONT, color: PAPER.goldLight, fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  keyLockedTag: { marginTop: 2, backgroundColor: PAPER.cream, borderRadius: 7, borderWidth: 1.25, borderColor: '#CBB594', borderBottomWidth: 2.4, borderBottomColor: '#A88E6A', paddingHorizontal: 9, paddingVertical: 2.5 },
  keyLockedText: { fontFamily: DISPLAY_FONT, color: '#5C442E', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  keyClaimed: { width: 38, height: 38, borderRadius: 19, backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  keyClaimedDot: { position: 'absolute', bottom: -3, right: -3, width: 18, height: 18, borderRadius: 9, backgroundColor: PAPER.teal, borderWidth: 1.5, borderColor: PAPER.stickerWhite, alignItems: 'center', justifyContent: 'center' },
  keyClaimedDotCheck: { color: COLORS.canvasWhite, fontSize: 11, fontWeight: '900', lineHeight: 12 },
  keyWalker: { position: 'absolute', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', zIndex: 8 },
  dock: { position: 'relative', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 10, backgroundColor: PAPER.cream, borderTopWidth: 1.5, borderTopColor: '#C8B290', gap: 10, zIndex: 12 },
  dockTopStitch: { position: 'absolute', top: 3, left: 6, right: 6, height: 0, borderTopWidth: 1.35, borderStyle: 'dashed', borderColor: '#B49A76', zIndex: 2 },
  dockCompact: { paddingTop: 6 },
  dockNarrow: { paddingHorizontal: 8, gap: 6 },
  dockBtn: { position: 'relative', alignItems: 'center', justifyContent: 'center', minWidth: 58, paddingHorizontal: 2, paddingVertical: 1, gap: 2, zIndex: 3 },
  dockIconSlot: { position: 'relative', width: 46, height: 40, alignItems: 'center', justifyContent: 'center' },
  dockGuideImg: { width: 44, height: 36 },
  dockCampImg: { width: 36, height: 42 },
  dockLockImg: { width: 24, height: 30 },
  dockLabelPill: { backgroundColor: PAPER.cream, borderRadius: 6, borderWidth: 1, borderColor: '#D4C1A0', paddingHorizontal: 8, paddingVertical: 1 },
  dockLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.2 },
  badgeDot: { position: 'absolute', top: -1, right: -1, width: 11.5, height: 11.5, borderRadius: 6, backgroundColor: '#E04741', borderWidth: 1.8, borderColor: '#FFFFFF', zIndex: 6 },
  playNextSlot: { flex: 1, maxWidth: 278, minWidth: 0, zIndex: 4 },
  playNextOuter: { position: 'relative', flex: 1, borderRadius: 12 },
  playNextNb3Plate: { top: -3, right: -3, bottom: -4, left: -3, zIndex: 0 },
  playNextRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 7, paddingLeft: 10, paddingRight: 14, zIndex: 4 },
  playNextRowNarrow: { gap: 6, paddingLeft: 6, paddingRight: 8 },
  playNextAvatarSlot: { marginTop: -24, marginBottom: -4, marginLeft: -2, flexShrink: 0, zIndex: 6 },
  playNextAvatarSlotNarrow: { marginTop: -14, marginBottom: -2 },
  playNextCopy: { flex: 1, minWidth: 0 },
  playNextLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 18, color: '#452C14', letterSpacing: 0.5, fontVariant: ['tabular-nums'], flexShrink: 1 },
  playNextLabelNarrow: { fontSize: 15, letterSpacing: 0.1 },
  playNextSub: { fontFamily: BODY_FONT, flexShrink: 1, fontSize: 13, fontWeight: '700', color: '#5A3B1E' },
  playNextSubNarrow: { fontSize: 11.2 },
});

export default AdventureMap;
