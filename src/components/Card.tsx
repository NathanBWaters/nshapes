import React, { createContext, memo, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, Path, Pattern, Polygon, Rect } from 'react-native-svg';
import { Card as CardType, Background } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { selectionHaptic } from '@/utils/haptics';
import { ACCESSIBLE, EASE, MS, SCALE, STAYS } from '@/utils/motion';
import { recordComponentRender } from '@/utils/perfWatchdog';
import { WEB_POINTER, isFinePointerWeb, webHoverProps } from '@/utils/webStyle';
import {
  cardBgPatternMeta,
  cardColorCode,
  cardColorHex,
  cardColorLabel,
  getColorblindMode,
  useColorblind,
} from '@/utils/cardColors';
import {
  CARD_SHAPE_GEOMETRY,
  CARD_STOCK_BORDER,
  CARD_STRIPE_PITCH,
  CARD_STROKE_WIDTH,
  CARD_SVG_HEIGHT,
  CARD_SVG_WIDTH,
  formatShapeName,
  getCardShapeColor,
  getCardStockBackground,
} from '@/utils/cardVisuals';
import { useAppActive } from '@/hooks/useAppActive';
import { useBurnTimer } from '@/hooks/useBurnTimer';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { TRICK_RULES } from '@/adventure/data/rules';
import {
  cardMarkCount,
  isCardSticky,
  isCardWanted,
  MAX_CARD_MARKS,
  primaryMarkFlavor,
  type BountyState,
  type MarkFlavor,
} from '@/adventure/engine/cardPredicates';
import { isCardSelectable } from '@/adventure/engine/sets';
import { CardstockRim } from './CardstockSurface';
import Icon, { type IconName } from './Icon';
import { PaperTextureLayer } from './papercraft';

/** Board-level static visual overlays (Mirror Shard, Tightrope, Hot Potato timestamp, 5th background attribute, Wanted bounty, Crafty Platypus peek, Ember white-hot threshold, Monkey tap-order labels). */
export interface CardBoardOverlay {
  mirrorCardIds?: ReadonlySet<string>;
  tightropeCardIds?: ReadonlySet<string>;
  potatoAtMs?: number;
  /** True when the 5th `background` attribute is active so White/Tinted/Dark codes render consistently in Colorblind Mode. */
  backgroundAttributeActive?: boolean;
  /** Active Bounty Poster ("Wanted") target trait for unified crimson Wanted Mark chips. */
  bounty?: BountyState | null;
  /** Cinder Drake: White-Hot window before Ember expiry (ms; defaults to 2500). */
  emberWhiteHotMs?: number;
  /** Crafty Platypus: free Peek callback triggering `PEEK_SHELL` for a veiled shell card. */
  onPeekShell?: (cardId: string) => void;
  /** Monkey (`third_card_crown`): per-tap-order multiplier badges (e.g. `['½×', '½×', '3×']`) shown on selected cards. */
  trioTapLabels?: readonly [string, string, string];
}

const DEFAULT_CARD_BOARD_OVERLAY: CardBoardOverlay = {};
const CardBoardContext = createContext<CardBoardOverlay>(DEFAULT_CARD_BOARD_OVERLAY);
/** Whole-second fight clock (ms), ONLY subscribed to by timed Gamble countdown badges so plain Cards never re-render on ticks. */
const CardBoardClockContext = createContext<number | null>(null);

export const CardBoardProvider: React.FC<{
  overlay: CardBoardOverlay;
  clockMs: number | null;
  children?: React.ReactNode;
}> = ({ overlay, clockMs, children }) => (
  <CardBoardContext.Provider value={overlay}>
    <CardBoardClockContext.Provider value={clockMs}>{children}</CardBoardClockContext.Provider>
  </CardBoardContext.Provider>
);

const computeCountdownSec = (targetMs: number | undefined, elapsedMs: number | null): number | null => {
  if (targetMs === undefined || elapsedMs === null || !Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.ceil((targetMs - elapsedMs) / 1000));
};

/** Max simultaneous bottom-left hazard/state chips before folding overflow into a `+N` pill. */
export const MAX_VISIBLE_STATE_CHIPS = 2;

/** Minimum hazard/state icon size (px) for mobile readability. */
export const CARD_HAZARD_ICON_SIZE = 14;

interface GambleTimerBadgeProps {
  kind: 'thorn' | 'fuse' | 'curse' | 'potato';
  icon: IconName;
  targetMs: number;
  elapsedMsOverride?: number;
  hot?: boolean;
  urgentAtSec?: number;
  normalColor: string;
  normalBg: string;
  normalBorder: string;
}

const GambleTimerBadge: React.FC<GambleTimerBadgeProps> = memo(function GambleTimerBadge({
  kind,
  icon,
  targetMs,
  elapsedMsOverride,
  hot = false,
  urgentAtSec,
  normalColor,
  normalBg,
  normalBorder,
}) {
  const ctxClock = useContext(CardBoardClockContext);
  const nowMs = elapsedMsOverride !== undefined ? elapsedMsOverride : ctxClock;
  const secs = computeCountdownSec(targetMs, nowMs);
  const urgent = hot || (secs !== null && urgentAtSec !== undefined && secs <= urgentAtSec);
  const color = urgent ? '#FFFFFF' : normalColor;
  const bg = urgent ? COLORS.redSurface : normalBg;
  const border = urgent ? '#991B1B' : normalBorder;
  const label = secs !== null ? (hot ? `${secs}s!` : `${secs}s`) : undefined;

  return (
    <View
      testID={`card-timer-${kind}`}
      style={[styles.stateIndicator, styles.timerPill, { backgroundColor: bg, borderColor: border }]}
    >
      <Icon name={icon} size={CARD_HAZARD_ICON_SIZE} color={color} noShadow />
      {label !== undefined && (
        <Text style={[styles.stateIndicatorLabel, styles.timerPillLabel, { color }]}>{label}</Text>
      )}
    </View>
  );
});

const FogTimerBadge: React.FC<{ targetMs: number; elapsedMsOverride?: number }> = memo(function FogTimerBadge({
  targetMs,
  elapsedMsOverride,
}) {
  const ctxClock = useContext(CardBoardClockContext);
  const nowMs = elapsedMsOverride !== undefined ? elapsedMsOverride : ctxClock;
  const secs = computeCountdownSec(targetMs, nowMs);
  if (secs === null) return null;
  return (
    <View testID="card-timer-fog" style={styles.fogTimerBadge} pointerEvents="none">
      <Text style={styles.fogTimerText}>{secs}s</Text>
    </View>
  );
});

/** Subtle built-in perimeter dot pattern for Blueprint Mist (#E2ECF7) cards — keeps central shapes uncluttered. */
const MistPerimeterPattern: React.FC = memo(function MistPerimeterPattern() {
  return (
    <View testID="card-mist-pattern" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {/* Top & bottom perimeter dots */}
        {[12, 24, 36, 48, 60, 72, 84].map(x => (
          <React.Fragment key={`tb-${x}`}>
            <Circle cx={x} cy={6} r={1.3} fill="rgba(59, 102, 155, 0.2)" />
            <Circle cx={x + 4} cy={124} r={1.3} fill="rgba(59, 102, 155, 0.2)" />
          </React.Fragment>
        ))}
        {/* Left & right perimeter dots */}
        {[18, 32, 46, 60, 74, 88, 102, 114].map(y => (
          <React.Fragment key={`lr-${y}`}>
            <Circle cx={5.5} cy={y} r={1.3} fill="rgba(59, 102, 155, 0.2)" />
            <Circle cx={94.5} cy={y} r={1.3} fill="rgba(59, 102, 155, 0.2)" />
          </React.Fragment>
        ))}
      </Svg>
    </View>
  );
});

/** Colorblind 5th-attribute corner hatch (`dots` for Blueprint Mist, `diagonal-hatch` for charcoal, `none` for white). */
const ColorblindBgCornerPattern: React.FC<{ pattern: 'dots' | 'diagonal-hatch' }> = memo(
  function ColorblindBgCornerPattern({ pattern }) {
    if (pattern === 'dots') {
      return (
        <View testID="card-bg-pattern" pointerEvents="none" style={styles.patternLayer}>
          <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
            {/* Subtle corner dot clusters */}
            <Circle cx={8} cy={118} r={1.8} fill="rgba(59, 102, 155, 0.38)" />
            <Circle cx={15} cy={122} r={1.8} fill="rgba(59, 102, 155, 0.38)" />
            <Circle cx={92} cy={118} r={1.8} fill="rgba(59, 102, 155, 0.38)" />
            <Circle cx={85} cy={122} r={1.8} fill="rgba(59, 102, 155, 0.38)" />
            <Circle cx={92} cy={12} r={1.8} fill="rgba(59, 102, 155, 0.38)" />
            <Circle cx={85} cy={8} r={1.8} fill="rgba(59, 102, 155, 0.38)" />
          </Svg>
        </View>
      );
    }
    return (
      <View testID="card-bg-pattern" pointerEvents="none" style={styles.patternLayer}>
        <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
          {/* Corner diagonal hatch lines only — central shapes remain completely clear */}
          <Line x1={82} y1={2} x2={98} y2={18} stroke="rgba(255, 255, 255, 0.28)" strokeWidth={1.6} />
          <Line x1={89} y1={2} x2={98} y2={11} stroke="rgba(255, 255, 255, 0.28)" strokeWidth={1.6} />
          <Line x1={2} y1={112} x2={18} y2={128} stroke="rgba(255, 255, 255, 0.28)" strokeWidth={1.6} />
          <Line x1={2} y1={119} x2={11} y2={128} stroke="rgba(255, 255, 255, 0.28)" strokeWidth={1.6} />
          <Line x1={82} y1={128} x2={98} y2={112} stroke="rgba(255, 255, 255, 0.28)" strokeWidth={1.6} />
          <Line x1={89} y1={128} x2={98} y2={119} stroke="rgba(255, 255, 255, 0.28)" strokeWidth={1.6} />
        </Svg>
      </View>
    );
  }
);

/**
 * Hue-neutral SVG locked overlay (0% color wash over center shapes so CVD & standard
 * colors stay 100% true-hue):
 * - Frozen: crisp white/silver corner frost-crystal wedges (#E2E8F0 + #383838 1px etch) + frost lock badge.
 * - Cursed: neutral charcoal perimeter chain-crack diagonal stripes (rgba(18,18,18,0.22)) + #121212 padlock badge.
 */
const LockedPatternOverlay: React.FC<{ frozen: boolean }> = memo(function LockedPatternOverlay({ frozen }) {
  return (
    <View testID="card-locked" pointerEvents="none" style={styles.lockedOverlay}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {frozen ? (
          <>
            {/* 4 crisp silver/white corner frost-crystal wedges (center 100% transparent) */}
            <Polygon points="0,0 24,0 14,10 18,18 8,16 0,24" fill="#E2E8F0" stroke="#383838" strokeWidth={1} />
            <Polygon points="100,0 76,0 86,10 82,18 92,16 100,24" fill="#E2E8F0" stroke="#383838" strokeWidth={1} />
            <Polygon points="0,130 24,130 14,120 18,112 8,114 0,106" fill="#E2E8F0" stroke="#383838" strokeWidth={1} />
            <Polygon points="100,130 76,130 86,120 82,112 92,114 100,106" fill="#E2E8F0" stroke="#383838" strokeWidth={1} />
          </>
        ) : (
          <>
            {/* Neutral dark charcoal perimeter chain-crack stripes along edges only (center clear) */}
            <Line x1={0} y1={14} x2={14} y2={0} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2.2} />
            <Line x1={0} y1={26} x2={26} y2={0} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2.2} />
            <Line x1={74} y1={0} x2={100} y2={26} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2.2} />
            <Line x1={86} y1={0} x2={100} y2={14} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2.2} />
            <Line x1={0} y1={104} x2={26} y2={130} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2.2} />
            <Line x1={0} y1={116} x2={14} y2={130} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2.2} />
            <Line x1={74} y1={130} x2={100} y2={104} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2.2} />
            <Line x1={86} y1={130} x2={100} y2={116} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2.2} />
            <Line x1={2} y1={46} x2={10} y2={38} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2} />
            <Line x1={2} y1={84} x2={10} y2={92} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2} />
            <Line x1={98} y1={46} x2={90} y2={38} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2} />
            <Line x1={98} y1={84} x2={90} y2={92} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={2} />
          </>
        )}
      </Svg>
      <View
        testID="card-locked-badge"
        style={[styles.lockedCornerBadge, frozen ? styles.lockedBadgeFrozen : styles.lockedBadgeCursed]}
      >
        <Icon
          name={frozen ? 'lorc/snowflake-1' : 'lorc/padlock'}
          size={12}
          color={frozen ? COLORS.deepOnyx : COLORS.canvasWhite}
          noShadow
        />
      </View>
    </View>
  );
});

/** Non-border triangular top-corner ear-tab for Mirror Shard / Tightrope slots (selection border stays exclusive). */
const SlotEarTab: React.FC<{
  side: 'left' | 'right';
  color: string;
  testID: string;
}> = memo(function SlotEarTab({ side, color, testID }) {
  const points = side === 'left' ? '0,0 14,0 0,14' : '0,0 14,0 14,14';
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[styles.slotEarTab, side === 'left' ? styles.slotEarTabLeft : styles.slotEarTabRight]}
    >
      <Svg width={14} height={14} viewBox="0 0 14 14">
        <Polygon points={points} fill={color} />
      </Svg>
    </View>
  );
});

/**
 * Static diagonal crystalline prism sheen for Holo cards (0% battery, zero outer
 * border/outline so selection border stays exclusive, center shapes stay 100% clear).
 */
const HoloPrismSheen: React.FC<{ darkStock: boolean }> = memo(function HoloPrismSheen({ darkStock }) {
  const bandFill = darkStock ? 'rgba(196, 181, 253, 0.16)' : 'rgba(124, 58, 237, 0.10)';
  const gleamFill = darkStock ? 'rgba(244, 114, 182, 0.14)' : 'rgba(236, 72, 153, 0.08)';
  const starFill = darkStock ? 'rgba(233, 213, 255, 0.55)' : 'rgba(124, 58, 237, 0.28)';
  return (
    <View testID="card-holo-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {/* Soft corner diagonal sheen ribbons tucked away from central shapes */}
        <Polygon points="56,0 100,0 100,44" fill={bandFill} />
        <Polygon points="42,0 52,0 100,48 100,58" fill={gleamFill} />
        <Polygon points="0,92 38,130 0,130" fill={bandFill} />
        <Polygon points="0,82 48,130 40,130 0,90" fill={gleamFill} />
        {/* Crisp four-point prism glint near lower-right edge */}
        <Path d="M88 102 L90 107 L95 109 L90 111 L88 116 L86 111 L81 109 L86 107 Z" fill={starFill} />
      </Svg>
    </View>
  );
});

/**
 * Cairn Turtle: tactile granite stone ring frame along outer perimeter only
 * (zero center wash, zero root-card border override, CVD-safe luminance/pattern step across T1–T4).
 */
const CairnStoneOverlay: React.FC<{ tier: 1 | 2 | 3 | 4 }> = memo(function CairnStoneOverlay({ tier }) {
  const isCapstone = tier >= 3;
  const stroke = isCapstone ? '#D97706' : tier === 2 ? '#475569' : '#64748B';
  const rivet = isCapstone ? '#FEF08A' : tier === 2 ? '#6EE7B7' : '#94A3B8';
  const strokeW = isCapstone ? 3.2 : tier === 2 ? 2.6 : 2.1;
  return (
    <View testID="card-cairn-frame" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {/* Chamfered granite corner stone brackets — center shapes remain 100% clear */}
        <Path d="M4,24 L4,10 L10,4 L26,4" fill="none" stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M74,4 L90,4 L96,10 L96,24" fill="none" stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M4,106 L4,120 L10,126 L26,126" fill="none" stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M74,126 L90,126 L96,120 L96,106" fill="none" stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round" />
        {/* Corner stone rivets (double runes on T2+, gilded facets on Capstone T3/T4) */}
        <Circle cx={10} cy={10} r={isCapstone ? 2.6 : 2} fill={rivet} stroke={stroke} strokeWidth={0.9} />
        <Circle cx={90} cy={10} r={isCapstone ? 2.6 : 2} fill={rivet} stroke={stroke} strokeWidth={0.9} />
        <Circle cx={10} cy={120} r={isCapstone ? 2.6 : 2} fill={rivet} stroke={stroke} strokeWidth={0.9} />
        <Circle cx={90} cy={120} r={isCapstone ? 2.6 : 2} fill={rivet} stroke={stroke} strokeWidth={0.9} />
        {tier >= 2 && (
          <>
            <Line x1={4} y1={52} x2={4} y2={78} stroke={stroke} strokeWidth={1.8} strokeDasharray="4,3" />
            <Line x1={96} y1={52} x2={96} y2={78} stroke={stroke} strokeWidth={1.8} strokeDasharray="4,3" />
          </>
        )}
      </Svg>
    </View>
  );
});

const isEmberWhiteHot = (
  emberUntil: number | undefined,
  emberSetsLeft: number | undefined,
  nowMs: number | null,
  whiteHotMs: number
): boolean => {
  if (emberUntil !== undefined) {
    return nowMs !== null && emberUntil - nowMs <= whiteHotMs;
  }
  return emberSetsLeft === 1;
};

/**
 * Cinder Drake: crisp amber-to-white-gold perimeter wick frame for live Embers
 * (distinct from synchronous `onFire`; zero root-card border override; GPU opacity pulse gated on appActive).
 */
const EmberWickOverlay: React.FC<{
  emberUntil?: number;
  emberSetsLeft?: number;
  elapsedMsOverride?: number;
  whiteHotMs: number;
  effects: boolean;
  isPaused: boolean;
}> = memo(function EmberWickOverlay({
  emberUntil,
  emberSetsLeft,
  elapsedMsOverride,
  whiteHotMs,
  effects,
  isPaused,
}) {
  const ctxClock = useContext(CardBoardClockContext);
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const nowMs = elapsedMsOverride !== undefined ? elapsedMsOverride : ctxClock;
  const whiteHot = isEmberWhiteHot(emberUntil, emberSetsLeft, nowMs, whiteHotMs);

  const pulseOpacity = useSharedValue(1);
  const shouldPulse = whiteHot && appActive && effects && !reducedMotion && !isPaused;
  useEffect(() => {
    cancelAnimation(pulseOpacity);
    if (!shouldPulse) {
      pulseOpacity.value = 1;
      return () => cancelAnimation(pulseOpacity);
    }
    pulseOpacity.value = 0.68;
    pulseOpacity.value = withRepeat(withTiming(1, { duration: 420, easing: EASE.drift }), -1, true);
    return () => cancelAnimation(pulseOpacity);
  }, [shouldPulse, pulseOpacity]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
  }));

  const outerStroke = whiteHot ? '#F59E0B' : '#EA580C';
  const innerStroke = whiteHot ? '#FEF08A' : '#FDBA74';

  return (
    <Animated.View
      testID={whiteHot ? 'card-ember-whitehot' : 'card-ember-overlay'}
      pointerEvents="none"
      style={[styles.patternLayer, pulseStyle]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Rect
          x={3}
          y={3}
          width={94}
          height={124}
          rx={6}
          ry={6}
          fill="none"
          stroke={outerStroke}
          strokeWidth={whiteHot ? 3.2 : 2.2}
          strokeDasharray={whiteHot ? undefined : '8,4'}
        />
        <Rect
          x={6.2}
          y={6.2}
          width={87.6}
          height={117.6}
          rx={4}
          ry={4}
          fill="none"
          stroke={innerStroke}
          strokeWidth={whiteHot ? 1.8 : 1.1}
        />
      </Svg>
    </Animated.View>
  );
});

/** Bottom-left compact live Ember timer chip (amber when Smoldering → flaring white-gold when White-Hot!). */
const EmberTimerBadge: React.FC<{
  emberUntil?: number;
  emberSetsLeft?: number;
  elapsedMsOverride?: number;
  whiteHotMs: number;
}> = memo(function EmberTimerBadge({ emberUntil, emberSetsLeft, elapsedMsOverride, whiteHotMs }) {
  const ctxClock = useContext(CardBoardClockContext);
  const nowMs = elapsedMsOverride !== undefined ? elapsedMsOverride : ctxClock;
  const secs = computeCountdownSec(emberUntil, nowMs);
  const whiteHot = isEmberWhiteHot(emberUntil, emberSetsLeft, nowMs, whiteHotMs);
  const label =
    secs !== null
      ? whiteHot
        ? `${secs}s!`
        : `${secs}s`
      : emberSetsLeft !== undefined
        ? whiteHot
          ? 'HOT!'
          : `${emberSetsLeft} match`
        : 'HOT';

  return (
    <View
      testID="card-timer-ember"
      style={[
        styles.stateIndicator,
        styles.timerPill,
        whiteHot ? styles.emberChipWhiteHot : styles.emberChipSmolder,
      ]}
    >
      <Icon
        name="lorc/fireball"
        size={CARD_HAZARD_ICON_SIZE}
        color={whiteHot ? '#EA580C' : '#9A3412'}
        noShadow
      />
      <Text
        style={[
          styles.stateIndicatorLabel,
          styles.timerPillLabel,
          { color: whiteHot ? '#9A3412' : '#7C2D12' },
        ]}
      >
        {label}
      </Text>
    </View>
  );
});

/** Ash Dud countdown label: displays live seconds until auto-clear (never ambiguous `1S`). */
const AshDudTimerLabel: React.FC<{ ashUntil?: number; elapsedMsOverride?: number }> = memo(
  function AshDudTimerLabel({ ashUntil, elapsedMsOverride }) {
    const ctxClock = useContext(CardBoardClockContext);
    const nowMs = elapsedMsOverride !== undefined ? elapsedMsOverride : ctxClock;
    const secs = computeCountdownSec(ashUntil, nowMs);
    return (
      <Text style={styles.ashDudLabel}>
        {secs !== null ? `ASH · ${secs}s` : 'ASH'}
      </Text>
    );
  }
);

/** Crafty Platypus: countdown micro-badge on cards about to flip veiled (or X-Ray peeked). */
const ShellFlashBadge: React.FC<{ targetMs: number; elapsedMsOverride?: number; xray?: boolean }> = memo(
  function ShellFlashBadge({ targetMs, elapsedMsOverride, xray = false }) {
    const ctxClock = useContext(CardBoardClockContext);
    const nowMs = elapsedMsOverride !== undefined ? elapsedMsOverride : ctxClock;
    const secs = computeCountdownSec(targetMs, nowMs);
    return (
      <View
        testID={xray ? 'card-shell-xray' : 'card-shell-preview'}
        style={[styles.shellPreviewBadge, xray && styles.shellXrayBadge]}
        pointerEvents="none"
      >
        <Icon name="ui/platypus" size={10} color="#FDF4FF" noShadow />
        <Text style={styles.shellPreviewText}>
          {secs !== null ? `${secs}s` : xray ? 'X-RAY' : 'SHELL'}
        </Text>
      </View>
    );
  }
);

/**
 * Crafty Platypus: plum shell card-back concealing the face while staying
 * 100% tappable/selectable, plus a subtle corner Peek pill triggering `PEEK_SHELL`.
 * Automatically reveals shapes while an X-Ray (`veiledFlashUntilMs > nowMs`) is active.
 */
const VeiledShellContent: React.FC<{
  cardId: string;
  veiledFlashUntilMs?: number;
  elapsedMsOverride?: number;
  onPeekShell?: (cardId: string) => void;
  disabled: boolean;
  children: React.ReactNode;
}> = memo(function VeiledShellContent({
  cardId,
  veiledFlashUntilMs,
  elapsedMsOverride,
  onPeekShell,
  disabled,
  children,
}) {
  const ctxClock = useContext(CardBoardClockContext);
  const nowMs = elapsedMsOverride !== undefined ? elapsedMsOverride : ctxClock;
  const xrayActive =
    veiledFlashUntilMs !== undefined && (nowMs === null || nowMs < veiledFlashUntilMs);

  if (xrayActive) {
    return (
      <>
        {children}
        <View style={styles.shellXrayCorner} pointerEvents="none">
          <ShellFlashBadge
            targetMs={veiledFlashUntilMs!}
            elapsedMsOverride={elapsedMsOverride}
            xray
          />
        </View>
      </>
    );
  }

  return (
    <View testID="card-veiled-shell" style={styles.veiledShellRoot}>
      <View style={styles.veiledShellInner} pointerEvents="none">
        <View style={styles.veiledShellCrest}>
          <Icon name="ui/platypus" size={24} color="#F5D0FE" noShadow />
        </View>
        <Text style={styles.veiledShellLabel}>SHELL</Text>
      </View>
      {onPeekShell && !disabled && (
        <Pressable
          testID="card-shell-peek-btn"
          accessibilityRole="button"
          accessibilityLabel="Peek under veiled shell"
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          onPress={e => {
            e?.stopPropagation?.();
            onPeekShell(cardId);
          }}
          style={styles.shellPeekPill}
        >
          <Icon name="lorc/third-eye" size={10} color="#4C1D4B" noShadow />
          <Text style={styles.shellPeekText}>PEEK</Text>
        </Pressable>
      )}
    </View>
  );
});

/** The snare icon points down; turn it to face the card the snare points at. */
const SNARE_ROTATION: Record<NonNullable<CardType['snare']>, string> = { down: '0deg', left: '90deg', up: '180deg', right: '-90deg' };

// Compact 24x30 (1:1.25) SVG viewBox for optimal 320px mobile crowding & badge clearance
const SVG_WIDTH = CARD_SVG_WIDTH;
const SVG_HEIGHT = CARD_SVG_HEIGHT;
const STROKE_WIDTH = CARD_STROKE_WIDTH;

interface CardProps {
  card: CardType;
  onClick: (card: CardType) => void;
  disabled?: boolean;
  onBurnComplete?: (card: CardType) => void;
  isPaused?: boolean;
  isConnected?: boolean; // Whether this card is part of a connection (connector weapons)
  /** Optional direct fight clock (ms) override for timed Gamble countdowns */
  elapsedMs?: number;
  /** Optional direct Hot Potato next jump timestamp (ms) override */
  potatoAtMs?: number;
  /** Optional direct Mirror Shard slot highlight override */
  mirrorSlot?: boolean;
  /** Optional direct Tightrope valid slot highlight override */
  tightropeSlot?: boolean;
  /** Optional direct override indicating the 5th `background` attribute is active */
  showBackgroundCode?: boolean;
  /** Active Bounty Poster ("Wanted") trait so matching cards display the unified crimson Wanted Mark chip */
  bounty?: BountyState | null;
  /** Optional direct Wanted override when rendering a standalone Card without BountyState */
  isWanted?: boolean;
  /** Adventure's Effects switch: off skips the finger-down scale squish while keeping instant haptics */
  effects?: boolean;
  /** True when `Blood Curse` (`matchLockedCursesWithHeart` + >= 2 hearts) lets players tap and match locked Cursed cards */
  allowLockedCurseMatch?: boolean;
  /** Optional direct White-Hot Ember threshold (ms) override */
  emberWhiteHotMs?: number;
  /** Optional direct Crafty Platypus free Peek handler (`PEEK_SHELL`) */
  onPeekShell?: (cardId: string) => void;
  /** Hide the yellow ✓ selection badge while a full-card crimson X mistake stamp owns the card */
  hideSelectionCheck?: boolean;
  /** 1-based tap order (1, 2, or 3) within the active trio selection (used by Monkey's Third-Card Crown) */
  selectionOrder?: number;
  /** True ONLY on decks where `'number'` is not an active trait (every card on the board has 1 shape, uniform with each other) */
  spaciousSingle?: boolean;
  /** Optional selection override so GameBoard can pass the raw `card` reference without cloning on every tap */
  selected?: boolean;
  /** Optional hint override so GameBoard can pass the raw `card` reference without cloning on every tap */
  isHint?: boolean;
}

/** Isolated fire-burn timer + overlay — ONLY mounted when `card.onFire` is true (zero hooks on normal cards!). */
const CardFireOverlay: React.FC<{
  card: CardType;
  isPaused: boolean;
  onBurnComplete?: (card: CardType) => void;
}> = memo(function CardFireOverlay({ card, isPaused, onBurnComplete }) {
  const handleBurnComplete = useCallback(() => {
    onBurnComplete?.(card);
  }, [onBurnComplete, card]);

  const burnProgress = useBurnTimer({
    isOnFire: card.onFire ?? false,
    fireStartTime: card.fireStartTime,
    isPaused,
    onComplete: handleBurnComplete,
  });

  const fireOverlayStyle = useAnimatedStyle(() => ({
    opacity: burnProgress.value * 0.3,
  }));

  return (
    <Animated.View
      testID="card-fire-overlay"
      style={[styles.fireOverlay, fireOverlayStyle]}
      pointerEvents="none"
    />
  );
});

/** Isolated 1-shot Holo pop badge — ONLY mounted when `card.holo` is true (zero hooks on non-Holo cards!). */
const CardHoloBadge: React.FC<{ allowPressMotion: boolean }> = memo(function CardHoloBadge({
  allowPressMotion,
}) {
  const holoPop = useSharedValue(1);
  useEffect(() => {
    if (!allowPressMotion) {
      cancelAnimation(holoPop);
      holoPop.value = 1;
      return;
    }
    holoPop.value = 0.82;
    holoPop.value = withSequence(
      withTiming(SCALE.pop, { duration: Math.round(MS.feedback * 0.6), easing: EASE.pop }),
      withTiming(1, { duration: Math.round(MS.feedback * 0.6), easing: EASE.ui })
    );
    return () => cancelAnimation(holoPop);
  }, [allowPressMotion, holoPop]);

  const holoBadgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: holoPop.value }],
  }));

  return (
    <Animated.View
      testID="card-holo-badge"
      style={[styles.badge, styles.badgeTopRight, styles.holoBadge, holoBadgeStyle]}
      pointerEvents="none"
    >
      <Icon name="delapouite/sparkles" size={10} color="#FFFFFF" noShadow />
      <Text style={styles.holoBadgeText} numberOfLines={1}>HOLO</Text>
    </Animated.View>
  );
});

/** Desktop fine-pointer micro-tilt wrapper — NEVER mounted on touchscreens / iPhone Safari / iOS native (0 shared values!). */
const CardPointerTiltWrap: React.FC<{
  disabled: boolean;
  children: React.ReactNode;
}> = ({ disabled, children }) => {
  const pointerTilt = usePointerTilt({
    maxDeg: 3.5,
    liftPx: 1.5,
    disabled,
  });
  return (
    <Animated.View
      {...(pointerTilt.pointerHandlers as Record<string, unknown>)}
      style={[styles.pressRoot, pointerTilt.enabled ? pointerTilt.tiltStyle : undefined]}
    >
      {children}
    </Animated.View>
  );
};

/** Icon + optional compact counter for the unified crimson Mark chip across all Mark flavors (shows ×2–×5 when Marks stack). */
const markChipMeta = (flavor: MarkFlavor, card: CardType, markCount: number): { icon: IconName; label?: string } => {
  switch (flavor) {
    case 'pinata': {
      const bonus = `+${Math.round(card.bounty ?? 0)}`;
      return { icon: 'delapouite/pinata', label: markCount > 1 ? `${bonus} · ×${markCount}` : bonus };
    }
    case 'chest': {
      const bonus = `+${Math.round(card.chest ?? 0)}`;
      return { icon: 'delapouite/mimic-chest', label: markCount > 1 ? `${bonus} · ×${markCount}` : bonus };
    }
    case 'hot':
      return { icon: 'delapouite/potato', ...(markCount > 1 ? { label: `×${markCount}` } : {}) };
    case 'magnet':
      return { icon: 'lorc/archery-target', ...(markCount > 1 ? { label: `×${markCount}` } : {}) };
    case 'wanted':
      return { icon: 'delapouite/wanted-reward', ...(markCount > 1 ? { label: `×${markCount}` } : {}) };
    case 'doubler':
      return {
        icon: 'lorc/cursed-star',
        label: markCount > 1 ? `×${TRICK_RULES.curseMultiplier} · ${markCount}` : `×${TRICK_RULES.curseMultiplier}`,
      };
    case 'mark':
    default:
      return { icon: 'lorc/archery-target', ...(markCount > 1 ? { label: `×${markCount}` } : {}) };
  }
};

interface PrioritizedChip {
  key: string;
  priority: number;
  node: React.ReactNode;
}

const Card: React.FC<CardProps> = ({
  card,
  onClick,
  disabled = false,
  onBurnComplete,
  isPaused = false,
  isConnected = false,
  elapsedMs,
  potatoAtMs,
  mirrorSlot,
  tightropeSlot,
  showBackgroundCode,
  bounty,
  isWanted,
  effects = true,
  allowLockedCurseMatch = false,
  emberWhiteHotMs,
  onPeekShell,
  hideSelectionCheck = false,
  selectionOrder,
  spaciousSingle = false,
  selected: selectedProp,
  isHint: isHintProp,
}) => {
  recordComponentRender('Card', 360);
  const { shape, color, number, shading, isDud, isFaceDown, hasCountdown, countdownTimer, hasBomb, bombTimer } = card;
  const selected = selectedProp ?? card.selected;
  const isHint = isHintProp ?? card.isHint;
  const shapeUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  // Enemy effects store countdownTimer in milliseconds (15000 -> 100 -> 0) while Adventure bombs store seconds.
  // Remember when this card's timer started in ms (> 120) so the final 120ms stay in ms instead of jumping to "100s".
  const [msCountdownCardId, setMsCountdownCardId] = useState<string | null>(null);
  const [msBombCardId, setMsBombCardId] = useState<string | null>(null);
  useEffect(() => {
    if (hasCountdown && countdownTimer !== undefined && countdownTimer > 120) {
      setMsCountdownCardId(card.id);
    } else if (!hasCountdown) {
      setMsCountdownCardId(prev => (prev === card.id ? null : prev));
    }
  }, [hasCountdown, countdownTimer, card.id]);
  useEffect(() => {
    if (hasBomb && bombTimer !== undefined && bombTimer > 120) {
      setMsBombCardId(card.id);
    } else if (!hasBomb) {
      setMsBombCardId(prev => (prev === card.id ? null : prev));
    }
  }, [hasBomb, bombTimer, card.id]);
  const boardOverlay = useContext(CardBoardContext);
  const colorblind = useColorblind();
  const reducedMotion = useReducedMotion();

  // Cards that cannot be selected (dud, face-down, or locked — except locked Curses while Blood Curse is active)
  const isUnselectable = !isCardSelectable(card, allowLockedCurseMatch);
  const isClickDisabled = disabled || isUnselectable;
  const isMirrorSlot = (mirrorSlot ?? boardOverlay.mirrorCardIds?.has(card.id) ?? false) && !isDud && !isFaceDown;
  const isTightropeSlot = (tightropeSlot ?? boardOverlay.tightropeCardIds?.has(card.id) ?? false) && !isDud && !isFaceDown;
  const resolvedPotatoAtMs = potatoAtMs !== undefined ? potatoAtMs : boardOverlay.potatoAtMs;
  const resolvedBounty = bounty !== undefined ? bounty : boardOverlay.bounty;
  const resolvedWhiteHotMs = emberWhiteHotMs ?? boardOverlay.emberWhiteHotMs ?? 2500;
  const resolvedOnPeekShell = onPeekShell ?? boardOverlay.onPeekShell;
  const cairnTier = !isDud && !isFaceDown ? (card.cairnTier ?? 0) : 0;
  const isLiveEmber = !isDud && !isFaceDown && (card.emberUntil !== undefined || (card.emberSetsLeft ?? 0) > 0);
  const isAshDud = Boolean(isDud && (card.ashSetsLeft !== undefined || card.ashUntil !== undefined));
  const isVeiled = Boolean(!isDud && !isFaceDown && card.veiled);
  const isShellPreview = Boolean(!isDud && !isFaceDown && !card.veiled && card.veiledFlashUntilMs !== undefined);
  const baseMarkFlavor = primaryMarkFlavor(card, resolvedBounty);
  const markFlavor: MarkFlavor | null =
    isWanted === true && (baseMarkFlavor === null || baseMarkFlavor === 'mark' || baseMarkFlavor === 'doubler')
      ? 'wanted'
      : isWanted === false && baseMarkFlavor === 'wanted'
        ? (card.doubler ? 'doubler' : (card.marked || (card.marks ?? 0) > 0) ? 'mark' : null)
        : baseMarkFlavor;
  const baseMarkCount = cardMarkCount(card, resolvedBounty);
  const wantedByBounty = isCardWanted(card, resolvedBounty);
  const totalMarkCount = Math.max(
    0,
    Math.min(
      MAX_CARD_MARKS,
      baseMarkCount + (isWanted === true && !wantedByBounty ? 1 : isWanted === false && wantedByBounty ? -1 : 0)
    )
  );
  const isSticky = isCardSticky(card);
  const bgAttrActive =
    showBackgroundCode ??
    boardOverlay.backgroundAttributeActive ??
    (card.background === 'beige' || card.background === 'charcoal');

  const finePointer = isFinePointerWeb();
  const [isHovered, setIsHovered] = useState(false);

  // Frame-1 finger-down tactile press (`SCALE.press = 0.96` in 32ms), immediate haptic,
  // and finger-down selection so rapid sequential 3-card taps never drop on mobile/touch.
  // Keep finger-up `onPress` for veiled shell cards (so hold-to-peek still works) and as
  // fallback for keyboard/screen-reader/`fireEvent.press` activations.
  const pressScale = useSharedValue(1);
  const allowPressMotion = effects && !reducedMotion;
  const hasLongPressPeek = isVeiled && Boolean(resolvedOnPeekShell);
  // Monotonic press-cycle token + release timestamp guard: eliminates the 120ms timeout race
  // where a slow frame delaying trailing `onPress` would fire `onClick(card)` a second time.
  const pressCycleRef = useRef(0);
  const handledCycleRef = useRef(0);
  const pressOutAtRef = useRef<number | null>(null);

  useEffect(() => {
    pressCycleRef.current = 0;
    handledCycleRef.current = 0;
    pressOutAtRef.current = null;
  }, [card.id]);

  useEffect(() => {
    if (!allowPressMotion) {
      cancelAnimation(pressScale);
      pressScale.value = 1;
    }
    return () => {
      cancelAnimation(pressScale);
    };
  }, [allowPressMotion, pressScale]);

  const handlePressIn = useCallback(() => {
    if (isClickDisabled) return;
    const cycle = ++pressCycleRef.current;
    pressOutAtRef.current = null;
    void selectionHaptic();
    if (allowPressMotion) {
      pressScale.value = withTiming(SCALE.press, { duration: 32, easing: EASE.enter });
    }
    if (!hasLongPressPeek) {
      handledCycleRef.current = cycle;
      onClick(card);
    }
  }, [isClickDisabled, allowPressMotion, pressScale, hasLongPressPeek, onClick, card]);

  const handlePressOut = useCallback(() => {
    if (handledCycleRef.current > 0 && handledCycleRef.current === pressCycleRef.current) {
      pressOutAtRef.current = Date.now();
    }
    if (!allowPressMotion) return;
    pressScale.value = withTiming(1, { duration: 64, easing: EASE.ui });
  }, [allowPressMotion, pressScale]);

  const handlePress = useCallback(() => {
    const activeCycle = pressCycleRef.current;
    if (activeCycle > 0 && handledCycleRef.current === activeCycle) {
      const outAt = pressOutAtRef.current;
      // Only treat a long-abandoned cancelled touch (> 1000ms after pressOut with no new pressIn)
      // as a separate keyboard/synthetic activation; slow-frame trailing `onPress` is always absorbed.
      const isStaleCancelledTouch = outAt !== null && Date.now() - outAt > 1000;
      handledCycleRef.current = 0;
      pressOutAtRef.current = null;
      if (!isStaleCancelledTouch) {
        return;
      }
    }
    if (!isClickDisabled) {
      onClick(card);
    }
  }, [isClickDisabled, onClick, card]);

  // Real 3D rotateY cardstock flip when transitioning into or out of `isFaceDown` (e.g., Sunny Gecko).
  // `testID`, accessibility, and clickability always read live `isFaceDown` synchronously; visual content swaps at 90°.
  const actualFaceDown = Boolean(isFaceDown);
  const [displayFaceDown, setDisplayFaceDown] = useState(actualFaceDown);
  const prevFaceDownRef = useRef({ cardId: card.id, faceDown: actualFaceDown });
  const flipMidTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flipDeg = useSharedValue(0);
  const flipSheen = useSharedValue(0);
  const flipFade = useSharedValue(1);

  useEffect(() => {
    const prev = prevFaceDownRef.current;
    prevFaceDownRef.current = { cardId: card.id, faceDown: actualFaceDown };

    if (flipMidTimerRef.current) {
      clearTimeout(flipMidTimerRef.current);
      flipMidTimerRef.current = null;
    }

    // Fresh card dealt into the slot: snap cleanly without a mid-slot flip
    if (prev.cardId !== card.id) {
      cancelAnimation(flipDeg);
      cancelAnimation(flipSheen);
      cancelAnimation(flipFade);
      flipDeg.value = 0;
      flipSheen.value = 0;
      flipFade.value = 1;
      setDisplayFaceDown(actualFaceDown);
      return;
    }

    if (prev.faceDown === actualFaceDown) return;

    cancelAnimation(flipDeg);
    cancelAnimation(flipSheen);
    cancelAnimation(flipFade);

    if (!allowPressMotion) {
      flipDeg.value = 0;
      flipSheen.value = 0;
      setDisplayFaceDown(actualFaceDown);
      flipFade.value = 0.62;
      flipFade.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
      return;
    }

    // Phase 1: 0deg -> 90deg edge-on with warm cardstock thickness sheen
    const halfMs = 115;
    const secondHalfMs = 130;
    flipFade.value = 1;
    flipDeg.value = 0;
    flipSheen.value = 0;
    flipDeg.value = withTiming(90, { duration: halfMs, easing: EASE.enter });
    flipSheen.value = withTiming(0.32, { duration: halfMs, easing: EASE.enter });

    flipMidTimerRef.current = setTimeout(() => {
      flipMidTimerRef.current = null;
      setDisplayFaceDown(actualFaceDown);
      flipDeg.value = -90;
      flipDeg.value = withTiming(0, { duration: secondHalfMs, easing: EASE.enterSoft });
      flipSheen.value = withTiming(0, { duration: secondHalfMs, easing: EASE.exitSoft });
    }, halfMs);

    return () => {
      if (flipMidTimerRef.current) {
        clearTimeout(flipMidTimerRef.current);
        flipMidTimerRef.current = null;
      }
    };
  }, [card.id, actualFaceDown, allowPressMotion, flipDeg, flipSheen, flipFade]);

  useEffect(() => () => {
    if (flipMidTimerRef.current) {
      clearTimeout(flipMidTimerRef.current);
      flipMidTimerRef.current = null;
    }
    cancelAnimation(flipDeg);
    cancelAnimation(flipSheen);
    cancelAnimation(flipFade);
  }, [flipDeg, flipSheen, flipFade]);

  const pressAnimStyle = useAnimatedStyle(() => ({
    opacity: flipFade.value,
    transform: [
      { perspective: 700 },
      { rotateY: `${flipDeg.value}deg` },
      { scale: pressScale.value * (1 + flipSheen.value * 0.14) },
    ],
  }));

  const flipSheenStyle = useAnimatedStyle(() => ({
    opacity: flipSheen.value,
  }));

  const handleHoverIn = useCallback(() => {
    if (!finePointer || selected || disabled || isUnselectable) return;
    setIsHovered(true);
  }, [finePointer, selected, disabled, isUnselectable]);

  const handleHoverOut = useCallback(() => {
    setIsHovered(prev => (prev ? false : prev));
  }, []);

  const visible = !isDud && !displayFaceDown;
  const isVeiledHidden = isVeiled && card.veiledFlashUntilMs === undefined;
  const faceVisible = visible && !isVeiledHidden;
  const hasBuffStitch =
    faceVisible &&
    !selected &&
    Boolean(
      (card.bonusPoints ?? 0) > 0 ||
        markFlavor ||
        (card.bonusMoney && card.bonusMoney > 0) ||
        card.holo
    );
  const cbColorCode = colorblind && faceVisible && !card.isWild ? cardColorCode(color, true) : '';
  const cbShapeColor = cardColorHex(color, card.background, true);
  const bgMeta = cardBgPatternMeta(card.background, colorblind);
  const showBgMicroTag = colorblind && faceVisible && bgAttrActive;
  const hasCoinBadge = !!card.bonusMoney && card.bonusMoney > 0 && visible;
  const hasTopLeftBadges = Boolean(cbColorCode || showBgMicroTag || hasCoinBadge);
  const hasTopCenterBadges = Boolean(
    isMirrorSlot ||
      isTightropeSlot ||
      (cairnTier > 0 && faceVisible) ||
      (isShellPreview && faceVisible)
  );

  const isSpaciousSingle = spaciousSingle && number === 1;
  const hasBottomCardChips =
    faceVisible &&
    Boolean(
      (card.bonusPoints ?? 0) > 0 ||
        markFlavor ||
        isSticky ||
        hasBomb ||
        hasCountdown ||
        card.fuseAt !== undefined ||
        card.thornAt !== undefined ||
        card.cursedUntil !== undefined ||
        isLiveEmber ||
        card.snare ||
        (card.frozen ?? 0) > 0 ||
        card.onFire ||
        (card.rust ?? 0) > 0 ||
        card.shackle ||
        card.twinOf ||
        isConnected ||
        selected
    );

  // Uniform equal sizing across 1-, 2-, and 3-shape cards inside ONE consolidated <Svg>
  // (on non-number 2-trait decks where every card is 1-shape, scale Circle +14% & Bolt +18% for balanced bold silhouettes).
  const spaciousShapeStyle =
    isSpaciousSingle
      ? shape === 'squiggle'
        ? styles.shapeContainerSpaciousBolt
        : shape === 'oval'
          ? styles.shapeContainerSpaciousCircle
          : styles.shapeContainerSpaciousSingle
      : null;

  const shapes = isSpaciousSingle ? (
    <View style={[styles.shapeContainer, spaciousShapeStyle]}>
      <CardShapesSvg
        shape={shape}
        color={color}
        number={1}
        shading={shading}
        background={card.background}
        patternUid={shapeUid}
        singleCell
      />
    </View>
  ) : (
    <CardShapesSvg
      shape={shape}
      color={color}
      number={number}
      shading={shading}
      background={card.background}
      patternUid={shapeUid}
    />
  );

  const getCardStyle = () => {
    const stockBorder = card.background ? CARD_STOCK_BORDER[card.background] : undefined;
    const isWhiteStock = !card.background || card.background === 'white';
    const cardstockBg = isWhiteStock ? '#F9F4E8' : getCardBackgroundColor(card.background);
    const cardstockTopRim = isWhiteStock ? '#CBB594' : stockBorder ?? '#CBB594';
    const cardstockSideRim = isWhiteStock ? '#C0A786' : stockBorder ?? '#C0A786';
    const cardstockLedge = isWhiteStock
      ? '#AD916D'
      : card.background === 'beige'
        ? '#587BA6'
        : '#221912';
    const cardStyles: any[] = [
      styles.card,
      {
        backgroundColor: cardstockBg,
        borderTopColor: cardstockTopRim,
        borderLeftColor: cardstockSideRim,
        borderRightColor: cardstockSideRim,
        borderBottomColor: cardstockLedge,
      },
      stockBorder && { borderColor: stockBorder },
    ];

    // Dud cards have special styling - grayed out white card (or cracked charcoal Ash Dud)
    if (isDud) {
      cardStyles.push(isAshDud ? styles.ashDudCard : styles.dudCard);
      return cardStyles;
    }

    // Face-down cards have warm kraft-stitched card-back styling (follows 3D flip midpoint)
    if (displayFaceDown) {
      cardStyles.push(styles.faceDownCard);
      return cardStyles;
    }

    // Mimic Octopus selectable veiled shell keeps selection border exclusive while showing plum shell tint
    if (isVeiled && !card.veiledFlashUntilMs) {
      cardStyles.push(styles.veiledShellCard);
    }

    // Holo card soft lavender wash on default/white stock (keeps Blueprint Mist & Charcoal stocks distinct, zero outer border!)
    if (card.holo && (!card.background || card.background === 'white') && !isHint) {
      cardStyles.push(styles.holoLightBg);
    }

    // IMPORTANT: Borders/outlines are EXCLUSIVELY reserved for selection state.
    // Bombs, countdowns, fire, mirror, tightrope, holo, and marked NEVER override card borders.
    if (selected) {
      cardStyles.push(styles.selected);
    }

    // A pointed-out card that has been picked has been found: its warm fill gives way to the selection border.
    // On dark Charcoal stock, keep dark background and highlight with a warm golden frame so light-on-dark shapes stay legible.
    if (isHint && !selected) {
      cardStyles.push(card.background === 'charcoal' ? styles.hintDark : styles.hint);
    }

    if (disabled || isUnselectable) {
      cardStyles.push(styles.disabled);
    }

    return cardStyles;
  };

  /**
   * Unified prioritized bottom-left hazard & state chip tray (capped at MAX_VISIBLE_STATE_CHIPS = 2).
   * Priority:
   *  1. Urgent timers (Bomb / Countdown / Fuse / Thorn / Hot Potato timer)
   *  2. Snare / Curse / Frozen / Fire
   *  3. Unified Sticky (`delapouite/sticky-boot` + `×N` hits) & Debuffs (Rust / Shackle)
   *  4. Unified crimson Mark chip (all 7 Mark flavors collapsed via `primaryMarkFlavor`) & Twin / Connected
   * Overflow folds cleanly into a compact `+N` pill.
   */
  const renderBottomLeftTray = () => {
    if (!visible) return null;
    const chips: PrioritizedChip[] = [];

    // Priority 1: Active Bomb / Countdown / Timed Gambles
    if (hasBomb) {
      const rawTimer = bombTimer ?? 10;
      const isMs = rawTimer > 120 || msBombCardId === card.id;
      const timer = Math.max(0, isMs ? rawTimer / 1000 : rawTimer);
      const isUrgent = timer <= 5;
      chips.push({
        key: 'bomb',
        priority: 10,
        node: (
          <View
            key="bomb"
            testID="card-timer-bomb"
            style={[styles.timerOverlay, styles.bombOverlay, isUrgent && styles.timerOverlayUrgent]}
          >
            <Icon name="lorc/time-bomb" size={16} color={isUrgent ? COLORS.canvasWhite : COLORS.redSurface} noShadow />
            <Text style={[styles.timerText, isUrgent && styles.timerTextUrgent]}>
              {Math.ceil(timer)}s
            </Text>
          </View>
        ),
      });
    }

    if (hasCountdown && countdownTimer !== undefined) {
      const isMs = countdownTimer > 120 || msCountdownCardId === card.id;
      const displaySec = Math.max(0, isMs ? countdownTimer / 1000 : countdownTimer);
      const isUrgent = displaySec <= 5;
      chips.push({
        key: 'countdown',
        priority: 11,
        node: (
          <View
            key="countdown"
            testID="card-timer-countdown"
            style={[styles.timerOverlay, isUrgent && styles.timerOverlayUrgent]}
          >
            <Icon name="lorc/stopwatch" size={16} color={isUrgent ? COLORS.canvasWhite : COLORS.slateCharcoal} noShadow />
            <Text style={[styles.timerText, isUrgent && styles.timerTextUrgent]}>
              {Math.ceil(displaySec)}s
            </Text>
          </View>
        ),
      });
    }

    if (card.fuseAt !== undefined) {
      chips.push({
        key: 'fuse',
        priority: 12,
        node: (
          <GambleTimerBadge
            key="fuse"
            kind="fuse"
            icon="delapouite/time-dynamite"
            targetMs={card.fuseAt}
            elapsedMsOverride={elapsedMs}
            hot={!!card.fuseHot}
            normalColor="#374151"
            normalBg="#F3F4F6"
            normalBorder="#4B5563"
          />
        ),
      });
    }

    if (isLiveEmber) {
      chips.push({
        key: 'ember',
        priority: 12.5,
        node: (
          <EmberTimerBadge
            key="ember"
            emberUntil={card.emberUntil}
            emberSetsLeft={card.emberSetsLeft}
            elapsedMsOverride={elapsedMs}
            whiteHotMs={resolvedWhiteHotMs}
          />
        ),
      });
    }

    if (card.thornAt !== undefined) {
      chips.push({
        key: 'thorn',
        priority: 13,
        node: (
          <GambleTimerBadge
            key="thorn"
            kind="thorn"
            icon="lorc/thorny-vine"
            targetMs={card.thornAt}
            elapsedMsOverride={elapsedMs}
            urgentAtSec={5}
            normalColor="#14532D"
            normalBg="#DCFCE7"
            normalBorder="#15803D"
          />
        ),
      });
    }

    const hasHotTimer = Boolean(card.hot && resolvedPotatoAtMs !== undefined && resolvedPotatoAtMs > 0);
    if (hasHotTimer) {
      chips.push({
        key: 'potato-timer',
        priority: 14,
        node: (
          <GambleTimerBadge
            key="potato-timer"
            kind="potato"
            icon="delapouite/potato"
            targetMs={resolvedPotatoAtMs!}
            elapsedMsOverride={elapsedMs}
            urgentAtSec={2}
            normalColor="#FFFFFF"
            normalBg={COLORS.redSurface}
            normalBorder="#991B1B"
          />
        ),
      });
    }

    const pushIconChip = (
      key: string,
      priority: number,
      icon: IconName,
      iconColor: string,
      opts?: { rotate?: string; label?: string; testID?: string }
    ) => {
      chips.push({
        key,
        priority,
        node: (
          <View key={key} testID={opts?.testID} style={styles.stateIndicator}>
            <View style={opts?.rotate ? { transform: [{ rotate: opts.rotate }] } : undefined}>
              <Icon name={icon} size={CARD_HAZARD_ICON_SIZE} color={iconColor} noShadow />
            </View>
            {opts?.label && <Text style={[styles.stateIndicatorLabel, { color: iconColor }]}>{opts.label}</Text>}
          </View>
        ),
      });
    };

    // Priority 2: Snare / Locked / Curse / Frozen / Fire
    if (card.snare) {
      pushIconChip('snare', 20, 'delapouite/plain-arrow', '#B45309', { rotate: SNARE_ROTATION[card.snare] });
    }
    if (card.cursedUntil !== undefined) {
      chips.push({
        key: 'curse',
        priority: 21,
        node: (
          <GambleTimerBadge
            key="curse"
            kind="curse"
            icon="lorc/cursed-star"
            targetMs={card.cursedUntil}
            elapsedMsOverride={elapsedMs}
            normalColor="#6B21A8"
            normalBg="#F3E8FF"
            normalBorder="#7E22CE"
          />
        ),
      });
    }
    if ((card.frozen ?? 0) > 0) {
      pushIconChip('frozen', 22, 'lorc/ice-cube', '#0369A1', { label: `${card.frozen}` });
    }
    if (card.onFire) {
      pushIconChip('fire', 23, 'lorc/campfire', COLORS.redSurface);
    }

    // Priority 3: Unified Sticky (Piñata, Tar Pit, Monolith, Armored, Chain Gang) & Debuffs (Rust / Shackle)
    if (isSticky) {
      const hits = card.health ?? 1;
      const stickyLabel = hits > 1 ? `×${hits}` : undefined;
      chips.push({
        key: 'sticky',
        priority: 30,
        node: (
          <View key="sticky" testID="card-sticky-badge" style={[styles.stateIndicator, styles.stickyChip]}>
            <Icon name="delapouite/sticky-boot" size={CARD_HAZARD_ICON_SIZE} color="#78350F" noShadow />
            {stickyLabel && <Text style={styles.stickyChipLabel}>{stickyLabel}</Text>}
          </View>
        ),
      });
    }
    if ((card.rust ?? 0) > 0) {
      pushIconChip('rust', 31, 'delapouite/rusty-sword', '#92400E', { label: `-${card.rust}` });
    }
    if (card.shackle) {
      pushIconChip('shackle', 32, 'lorc/crossed-chains', '#334155');
    }

    // Priority 4: Unified Mark chip (all 7 Mark flavors collapse into 1 slot) + Twin / Connected
    // Piñata & Chest bounties use warm cream/terracotta parchment styling (`t1_out_03.jpg`); hostile marks stay crimson.
    if (markFlavor && !(markFlavor === 'hot' && hasHotTimer)) {
      const { icon, label } = markChipMeta(markFlavor, card, totalMarkCount);
      const isWarmBounty = markFlavor === 'pinata' || markFlavor === 'chest';
      chips.push({
        key: 'mark',
        priority: markFlavor === 'pinata' ? 18 : 35,
        node: (
          <View
            key="mark"
            testID="card-marked-badge"
            style={[styles.stateIndicator, styles.markChip, isWarmBounty && styles.bountyMarkBorder]}
          >
            {isWarmBounty && <View pointerEvents="none" style={styles.bountyMarkInner} />}
            <View style={styles.markChipContent}>
              <Icon name={icon} size={CARD_HAZARD_ICON_SIZE} color={isWarmBounty ? '#8C4B2B' : '#FFFFFF'} noShadow />
              {label && (
                <Text style={isWarmBounty ? styles.bountyMarkChipLabel : styles.markChipLabel}>
                  {label}
                </Text>
              )}
            </View>
          </View>
        ),
      });
    }
    if (card.twinOf) {
      pushIconChip('twin', 43, 'delapouite/gemini', '#6D28D9');
    }
    if (isConnected) {
      pushIconChip('connected', 44, 'lorc/linked-rings', COLORS.slateCharcoal);
    }

    if (chips.length === 0) return null;

    chips.sort((a, b) => a.priority - b.priority);
    const shown = chips.slice(0, MAX_VISIBLE_STATE_CHIPS);
    const overflow = chips.length - shown.length;

    return (
      <View
        style={[styles.stateIndicatorContainer, hasBuffStitch && styles.stateIndicatorContainerBuffed]}
        pointerEvents="none"
      >
        {shown.map(c => c.node)}
        {overflow > 0 && (
          <View testID="card-state-overflow" style={styles.overflowPill}>
            <Text style={styles.overflowPillText}>+{overflow}</Text>
          </View>
        )}
      </View>
    );
  };

  // Render face-down card back with "?" symbol and plain-English flip cue
  const renderFaceDownContent = () => (
    <View style={styles.faceDownContent}>
      <View style={styles.faceDownPattern}>
        {card.fogFlipAt !== undefined ? (
          // Fog Lantern: this one flips up by itself, stronger
          <View style={styles.fogContent}>
            <Icon name="lorc/lantern-flame" size={20} color="#FDE68A" noShadow />
            <FogTimerBadge targetMs={card.fogFlipAt} elapsedMsOverride={elapsedMs} />
          </View>
        ) : (
          <View style={styles.faceDownStack}>
            <Text style={styles.faceDownSymbol}>?</Text>
            <Text testID="card-facedown-hint" style={styles.faceDownHint} numberOfLines={2}>
              Match to flip
            </Text>
          </View>
        )}
      </View>
    </View>
  );

  // Render dud card (blank/white foe dud, or cracked charcoal crust for temporary Cinder/Cairn Ash Dud)
  const renderDudContent = () => {
    if (isAshDud) {
      return (
        <View testID="card-ash-dud" style={styles.ashDudContent} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
            {/* Cracked charcoal ash fissures */}
            <Path d="M12,18 L36,44 L28,74 L48,108" fill="none" stroke="#1C1917" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M84,22 L62,54 L76,88 L60,116" fill="none" stroke="#1C1917" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M36,44 L62,54" fill="none" stroke="#292524" strokeWidth={1.6} strokeLinecap="round" />
            {/* Faint cooling ember flecks */}
            <Circle cx={36} cy={44} r={2} fill="#EA580C" opacity={0.75} />
            <Circle cx={62} cy={54} r={1.7} fill="#F59E0B" opacity={0.65} />
            <Circle cx={48} cy={88} r={1.5} fill="#EA580C" opacity={0.6} />
          </Svg>
          <View style={styles.ashDudBadge}>
            <Icon name="lorc/stone-block" size={14} color="#E7E5E4" noShadow />
            <AshDudTimerLabel ashUntil={card.ashUntil} elapsedMsOverride={elapsedMs} />
          </View>
        </View>
      );
    }
    return (
      <View style={styles.dudContent}>
        {/* Empty card - visually blank */}
      </View>
    );
  };

  const webCursorStyle = !isClickDisabled ? WEB_POINTER : undefined;

  const spokenColor = cardColorLabel(color, colorblind);
  const spokenShape = formatShapeName(shape).toLowerCase();
  const spokenBg = card.background ? bgMeta.a11yLabel : null;
  const baseA11yLabel = isVeiled && !card.veiledFlashUntilMs
    ? `veiled shell card${resolvedOnPeekShell ? ', tap to select or hold to peek' : ', tap to select'}`
    : `${number} ${spokenColor} ${shading} ${spokenShape}${spokenBg ? ` on ${spokenBg}` : ''}`;

  const shapeBody = (
    <View
      nativeID="card-shapes"
      style={[
        styles.shapesContainer,
        isSpaciousSingle && hasBottomCardChips && styles.shapesContainerSingleOffset,
      ]}
    >
      {card.isWild ? (
        // Wild Card: no shapes of its own; it completes any Set
        <View testID="card-wild" style={styles.wildContent}>
          <Icon name="delapouite/card-joker" size={30} color="#4C1D95" noShadow />
          <Text style={styles.wildText}>WILD</Text>
        </View>
      ) : (
        shapes
      )}
    </View>
  );

  const pressableCard = (
    <Pressable
      testID={`card-${shape}-${color}-${number}-${shading}${isDud ? '-dud' : ''}${isFaceDown ? '-facedown' : ''}${hasBomb ? '-bomb' : ''}${hasCountdown ? '-countdown' : ''}`}
      accessibilityLabel={`${baseA11yLabel}${isAshDud ? ', temporary ash dud' : isDud ? ', dud' : ''}${isFaceDown ? (card.fogFlipAt !== undefined ? ', face down' : ', face down, make any match to flip') : ''}${card.holo && visible ? ', holo card, plus 4 base damage and 1.2x multiplier' : ''}${cairnTier > 0 ? `, cairn tier ${cairnTier}${card.cairnErosion !== undefined ? `, ${card.cairnErosion} matches before crumble` : ''}` : ''}${isLiveEmber ? ', live ember' : ''}${markFlavor && visible ? (markFlavor === 'wanted' ? `, marked, wanted${totalMarkCount > 1 ? `, ${totalMarkCount} marks` : ''}` : totalMarkCount > 1 ? `, marked, ${totalMarkCount} marks` : ', marked') : ''}${isSticky && visible ? ((card.health ?? 1) > 1 ? `, sticky ${card.health} hits` : ', sticky') : ''}${isMirrorSlot ? ', mirror slot' : ''}${isTightropeSlot ? ', on tightrope' : ''}${card.snare ? `, snare pointing ${card.snare}` : ''}${card.bounty ? `, bounty ${card.bounty}` : ''}`}
      accessibilityState={{ selected: Boolean(selected) }}
      style={[
        getCardStyle(),
        isHovered && !selected && !disabled && !isUnselectable && styles.hoveredCard,
        webCursorStyle,
      ]}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      onLongPress={
        isVeiled && resolvedOnPeekShell && !isClickDisabled
          ? () => resolvedOnPeekShell(card.id)
          : undefined
      }
      delayLongPress={260}
      disabled={isClickDisabled}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      {...(finePointer ? webHoverProps(handleHoverIn, handleHoverOut) : undefined)}
    >
      {/* Subtle warm cardstock fiber grain on card stock (keeps CVD contrast >= 3.75:1 & dark stock luminance intact) */}
      {faceVisible && !card.holo && (
        <PaperTextureLayer
          tone="cream"
          opacity={
            !card.background || card.background === 'white'
              ? isHint && !selected
                ? 0.24
                : 0.42
              : card.background === 'beige'
                ? 0.16
                : 0.07
          }
          blendMode={isHint && !selected ? 'multiply' : 'normal'}
          borderRadius={RADIUS.module - 2}
        />
      )}

      {/* Crisp 1px papercraft top-edge catchlight on ivory & mist cardstock faces */}
      {faceVisible && card.background !== 'charcoal' && (
        <CardstockRim tone="light" borderRadius={RADIUS.module - 3} testID="card-paper-rim" />
      )}

      {/* Blueprint Mist (#E2ECF7) built-in perimeter dot pattern */}
      {card.background === 'beige' && faceVisible && <MistPerimeterPattern />}

      {/* 5th-attribute Colorblind corner hatch (`dots` for parchment, `diagonal-hatch` for charcoal) */}
      {showBgMicroTag && bgMeta.pattern !== 'none' && (
        <ColorblindBgCornerPattern pattern={bgMeta.pattern} />
      )}

      {/* Holo static prism corner sheen (zero card outer border — borders stay exclusive to selection) */}
      {!!card.holo && faceVisible && <HoloPrismSheen darkStock={card.background === 'charcoal'} />}

      {/* Cairn Turtle: granite stone ring brackets (zero outer border override, shapes 100% clear) */}
      {cairnTier > 0 && faceVisible && <CairnStoneOverlay tier={cairnTier as 1 | 2 | 3 | 4} />}

      {/* Cinder Drake: live Ember amber-to-white-gold perimeter wick (distinct from synchronous onFire) */}
      {isLiveEmber && (
        <EmberWickOverlay
          emberUntil={card.emberUntil}
          emberSetsLeft={card.emberSetsLeft}
          elapsedMsOverride={elapsedMs}
          whiteHotMs={resolvedWhiteHotMs}
          effects={effects}
          isPaused={isPaused}
        />
      )}

      {/* Mirror Shard & Tightrope non-border top-corner triangular ear-tabs (selection border stays exclusive) */}
      {isMirrorSlot && <SlotEarTab side="left" color="#0284C7" testID="card-mirror-frame" />}
      {isTightropeSlot && <SlotEarTab side="right" color="#D97706" testID="card-tightrope-frame" />}

      {/* ZONE 1 (Top-Left): Colorblind code (O/B/P) + 5th-attr bg tag (W/T/D) + Coin (+N¢) horizontally side-by-side */}
      {hasTopLeftBadges && (
        <View testID="card-top-left-row" style={styles.topLeftRow} pointerEvents="none">
          {!!cbColorCode && (
            <View
              testID="card-colorblind-badge"
              style={[
                styles.colorblindBadge,
                {
                  backgroundColor: card.background === 'charcoal' ? 'rgba(18, 18, 18, 0.92)' : 'rgba(255, 255, 255, 0.96)',
                  borderColor: cbShapeColor,
                },
              ]}
            >
              <Text style={[styles.colorblindBadgeText, { color: cbShapeColor }]}>
                {cbColorCode}
              </Text>
            </View>
          )}
          {showBgMicroTag && (
            <View
              testID="card-bg-code-badge"
              style={[
                styles.bgCodeBadge,
                {
                  backgroundColor: bgMeta.badgeBg,
                  borderColor: bgMeta.badgeBorder,
                },
              ]}
            >
              <Text style={[styles.bgCodeBadgeText, { color: bgMeta.badgeText }]}>
                {bgMeta.code}
              </Text>
            </View>
          )}
          {hasCoinBadge && (
            <View testID="card-coin-badge" style={styles.coinBadge}>
              <Text style={styles.coinBadgeText}>+{card.bonusMoney}¢</Text>
            </View>
          )}
        </View>
      )}

      {/* ZONE 2 (Top-Center): Mirror/Tightrope slot badges + Cairn Tier/Erosion + Mimic preview timer */}
      {hasTopCenterBadges && (
        <View testID="card-top-center-row" style={styles.topCenterRow} pointerEvents="none">
          {isMirrorSlot && (
            <View testID="card-slot-mirror" style={styles.mirrorSlotBadge}>
              <Icon name="lorc/mirror-mirror" size={10} color="#0369A1" noShadow />
            </View>
          )}
          {isTightropeSlot && (
            <View testID="card-slot-tightrope" style={styles.tightropeSlotBadge}>
              <Icon name="delapouite/tightrope" size={10} color="#92400E" noShadow />
            </View>
          )}
          {cairnTier > 0 && faceVisible && (
            <View
              testID="card-cairn-badge"
              style={[styles.cairnBadge, cairnTier >= 3 && styles.cairnBadgeCapstone]}
            >
              <Icon
                name="lorc/turtle-shell"
                size={10}
                color={cairnTier >= 3 ? '#451A03' : '#F8FAFC'}
                noShadow
              />
              <Text style={[styles.cairnBadgeText, cairnTier >= 3 && styles.cairnBadgeTextCapstone]}>
                T{cairnTier}
              </Text>
              {(card.cairnErosion ?? 0) > 0 && (
                <View style={styles.cairnErosionPips} testID="card-cairn-erosion">
                  {Array.from({ length: Math.min(4, card.cairnErosion!) }).map((_, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.cairnErosionDot,
                        card.cairnErosion === 1 && styles.cairnErosionDotWarn,
                        cairnTier >= 3 && styles.cairnErosionDotCapstone,
                      ]}
                    />
                  ))}
                </View>
              )}
            </View>
          )}
          {isShellPreview && faceVisible && card.veiledFlashUntilMs !== undefined && (
            <ShellFlashBadge targetMs={card.veiledFlashUntilMs} elapsedMsOverride={elapsedMs} />
          )}
        </View>
      )}

      {/* ZONE 3 (Top-Right): High-contrast Holo Prism badge ONLY (zero collision with armor health pips) */}
      {!!card.holo && visible && <CardHoloBadge allowPressMotion={allowPressMotion} />}

      {/* ZONE 5 (Bottom-Right): Canonical Card Power bonus damage badge */}
      {(card.bonusPoints ?? 0) > 0 && visible && (
        <View testID="card-power-badge" style={[styles.badge, styles.powerBadge]} pointerEvents="none">
          <Text style={styles.powerBadgeText}>
            +{card.bonusPoints}
          </Text>
        </View>
      )}

      {/* Warm terracotta dashed stitch frame on buffed / modified cards (t1_out_03.jpg; never overrides root borderColor) */}
      {hasBuffStitch && (
        <View testID="card-buff-stitch" pointerEvents="none" style={styles.buffStitchFrame} />
      )}

      {/* Cardstock thickness specular sheen during 3D rotateY card flip */}
      <Animated.View pointerEvents="none" style={[styles.flipSheenOverlay, flipSheenStyle]} />

      {/* Card content - depends on state */}
      {isDud ? (
        renderDudContent()
      ) : displayFaceDown ? (
        renderFaceDownContent()
      ) : isVeiled ? (
        <VeiledShellContent
          cardId={card.id}
          veiledFlashUntilMs={card.veiledFlashUntilMs}
          elapsedMsOverride={elapsedMs}
          onPeekShell={resolvedOnPeekShell}
          disabled={isClickDisabled}
        >
          {shapeBody}
        </VeiledShellContent>
      ) : (
        shapeBody
      )}

      {/* ZONE 4 (Bottom-Left): Unified prioritized hazard & state tray (max 2 simultaneous chips + +N overflow) */}
      {renderBottomLeftTray()}

      {/* Hue-neutral SVG locked overlay (0% color wash over center shapes) */}
      {card.locked && visible && <LockedPatternOverlay frozen={(card.frozen ?? 0) > 0} />}

      {/* Fire overlay — ONLY mounted when card.onFire is true (0 useBurnTimer hooks on synchronous Adventure/Summit cards!) */}
      {card.onFire && visible && (
        <CardFireOverlay card={card} isPaused={isPaused} onBurnComplete={onBurnComplete} />
      )}

      {/* Double-stroke high-contrast selection inner yellow ring + crisp #121212 checkmark pip (or Monkey tap-order multiplier pill) */}
      {selected && visible && !hideSelectionCheck && (() => {
        const trioTapLabel =
          boardOverlay.trioTapLabels && selectionOrder && selectionOrder >= 1 && selectionOrder <= 3
            ? boardOverlay.trioTapLabels[selectionOrder - 1]
            : null;
        const isTrioThird = trioTapLabel !== null && selectionOrder === 3;
        return (
          <>
            <View
              testID="card-selected-ring"
              pointerEvents="none"
              style={[
                styles.selectedInnerRing,
                card.background !== 'charcoal' && !card.holo && styles.selectedPaperWash,
              ]}
            />
            <View
              testID="card-selected-check"
              pointerEvents="none"
              style={[
                styles.selectedCheckPip,
                trioTapLabel === null ? styles.selectedCheckPipCircle : styles.selectedTapPill,
                trioTapLabel !== null && (isTrioThird ? styles.selectedTapThird : styles.selectedTapEarly),
              ]}
            >
              <Text
                style={[
                  styles.selectedCheckText,
                  trioTapLabel !== null && (isTrioThird ? styles.selectedTapThirdText : styles.selectedTapEarlyText),
                ]}
                numberOfLines={trioTapLabel === null ? 1 : undefined}
              >
                {trioTapLabel ?? '✓'}
              </Text>
            </View>
          </>
        );
      })()}
    </Pressable>
  );

  return (
    <Animated.View testID="card-press-wrap" style={[styles.pressRoot, pressAnimStyle]}>
      {finePointer ? (
        <CardPointerTiltWrap disabled={isClickDisabled || Boolean(card.locked)}>
          {pressableCard}
        </CardPointerTiltWrap>
      ) : (
        pressableCard
      )}
    </Animated.View>
  );
};

const SHAPE_CELL_W = SVG_WIDTH + 0.9;
const SHAPE_CELL_H = SVG_HEIGHT + 1.3;
// Tight zero-clip viewBox sized directly to shape + stroke + soft paper cast shadow bounds
const SHAPE_VIEWBOX = `0.1 0.1 ${SHAPE_CELL_W} ${SHAPE_CELL_H}`;
// Uniform equal sizing across 1-, 2-, and 3-shape cards matching 32.2% cell width × 86% height
const SHAPES_VIEWBOX_W = Math.round((SHAPE_CELL_W / 0.322) * 100) / 100;
const SHAPE_SLOT_X: Record<1 | 2 | 3, readonly number[]> = {
  1: [Math.round(((SHAPES_VIEWBOX_W - SHAPE_CELL_W) / 2) * 100) / 100],
  2: [
    Math.round(((SHAPES_VIEWBOX_W - SHAPE_CELL_W * 2) / 3) * 100) / 100,
    Math.round((((SHAPES_VIEWBOX_W - SHAPE_CELL_W * 2) / 3) * 2 + SHAPE_CELL_W) * 100) / 100,
  ],
  3: [
    Math.round(((SHAPES_VIEWBOX_W - SHAPE_CELL_W * 3) / 4) * 100) / 100,
    Math.round(((SHAPES_VIEWBOX_W - SHAPE_CELL_W) / 2) * 100) / 100,
    Math.round((SHAPES_VIEWBOX_W - (SHAPES_VIEWBOX_W - SHAPE_CELL_W * 3) / 4 - SHAPE_CELL_W) * 100) / 100,
  ],
};

const getShapeColor = (color: string, background?: Background) =>
  getCardShapeColor(color, background);

const getCardBackgroundColor = (background?: Background) => getCardStockBackground(background);

// -45° diagonal hatch pattern ("\") for "striped" shading — cuts cleanly across Circle, Triangle, and pointed 6-vertex Bolt
const StripesPattern: React.FC<{ id: string; color: string }> = memo(function StripesPattern({ id, color }) {
  const pitch = CARD_STRIPE_PITCH;
  return (
    <Defs>
      <Pattern
        id={id}
        patternUnits="userSpaceOnUse"
        width={pitch}
        height={pitch}
        patternTransform="rotate(45)"
      >
        <Rect x="0" y="0" width={pitch} height={pitch / 2} fill={color} />
      </Pattern>
    </Defs>
  );
});

const getFill = (color: string, shading: string, patternId: string, background?: Background) => {
  if (shading === 'solid') return getShapeColor(color, background);
  if (shading === 'striped') return `url(#${patternId})`;
  return 'transparent';
};

const getCutPaperContactShadow = (background?: Background): string =>
  background === 'charcoal' ? 'rgba(0, 0, 0, 0.44)' : 'rgba(54, 36, 18, 0.22)';

const getCutPaperAmbientShadow = (background?: Background): string =>
  background === 'charcoal' ? 'rgba(0, 0, 0, 0.22)' : 'rgba(54, 36, 18, 0.09)';

const getCutPaperEdgeWhisper = (background?: Background): string =>
  background === 'charcoal' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 253, 245, 0.28)';

/**
 * Consolidated single-<Svg> matte die-cut construction paper renderer for 1–3 shapes
 * with 1 shared <Defs><Pattern> (zero hooks). Preserves exact v0.1.337 uniform equal
 * shape sizing + v0.1.344 ambient/contact cast drop shadows & sunlit edge highlights.
 */
const CardShapesSvg: React.FC<{
  shape: CardType['shape'];
  color: string;
  number: CardType['number'];
  shading: string;
  background?: Background;
  patternUid: string;
  /** True for spacious single-shape 2-trait decks (renders 1 centered cell in SHAPE_VIEWBOX). */
  singleCell?: boolean;
}> = memo(function CardShapesSvg({ shape, color, number, shading, background, patternUid, singleCell = false }) {
  const count = (number === 1 || number === 2 || number === 3 ? number : 1) as 1 | 2 | 3;
  const strokeColor = getShapeColor(color, background);
  const contactShadow = getCutPaperContactShadow(background);
  const ambientShadow = getCutPaperAmbientShadow(background);
  const edgeWhisper = getCutPaperEdgeWhisper(background);
  const patternId = `stripes-${shape}-${color}-${background || 'white'}-${patternUid}`;
  const fill = getFill(color, shading, patternId, background);
  const isSolid = shading === 'solid';
  const slots = singleCell ? [0] : SHAPE_SLOT_X[count];
  const { cx, cy, r } = CARD_SHAPE_GEOMETRY.circle;
  const solidR = r + STROKE_WIDTH * 0.45;

  return (
    <Svg
      width="100%"
      height={singleCell ? '100%' : '86%'}
      viewBox={singleCell ? SHAPE_VIEWBOX : `0 0.1 ${SHAPES_VIEWBOX_W} ${SHAPE_CELL_H}`}
      preserveAspectRatio="xMidYMid meet"
    >
      {shading === 'striped' && <StripesPattern id={patternId} color={strokeColor} />}
      {shape === 'oval'
        ? slots.map((dx, i) => (
            <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
              <Circle
                cx={cx + 1.15}
                cy={cy + 1.95}
                r={isSolid ? solidR : r}
                stroke={isSolid ? 'none' : ambientShadow}
                strokeWidth={isSolid ? 0 : STROKE_WIDTH + 0.6}
                fill={isSolid ? ambientShadow : 'none'}
              />
              <Circle
                cx={cx + 0.65}
                cy={cy + 1.15}
                r={isSolid ? solidR : r}
                stroke={isSolid ? 'none' : contactShadow}
                strokeWidth={isSolid ? 0 : STROKE_WIDTH}
                fill={isSolid ? contactShadow : 'none'}
              />
              <Circle
                cx={cx}
                cy={cy}
                r={isSolid ? solidR : r}
                stroke={isSolid ? 'none' : strokeColor}
                strokeWidth={isSolid ? 0 : STROKE_WIDTH}
                fill={fill}
              />
              {isSolid && (
                <Path
                  d="M 4.6 10.6 A 9.6 9.6 0 0 1 16.6 6.4"
                  fill="none"
                  stroke={edgeWhisper}
                  strokeWidth={0.42}
                  strokeLinecap="round"
                />
              )}
            </G>
          ))
        : shape === 'diamond'
          ? slots.map((dx, i) => (
              <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
                <Polygon
                  points={CARD_SHAPE_GEOMETRY.trianglePoints}
                  transform="translate(1.15, 1.95)"
                  stroke={ambientShadow}
                  strokeWidth={isSolid ? STROKE_WIDTH * 0.7 : STROKE_WIDTH + 0.6}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  fill={isSolid ? ambientShadow : 'none'}
                />
                <Polygon
                  points={CARD_SHAPE_GEOMETRY.trianglePoints}
                  transform="translate(0.65, 1.15)"
                  stroke={contactShadow}
                  strokeWidth={isSolid ? STROKE_WIDTH * 0.55 : STROKE_WIDTH}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  fill={isSolid ? contactShadow : 'none'}
                />
                <Polygon
                  points={CARD_SHAPE_GEOMETRY.trianglePoints}
                  stroke={strokeColor}
                  strokeWidth={isSolid ? STROKE_WIDTH * 0.55 : STROKE_WIDTH}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  fill={fill}
                />
                {isSolid && (
                  <Path
                    d="M 2.8 25.8 L 11.9 3.0"
                    fill="none"
                    stroke={edgeWhisper}
                    strokeWidth={0.42}
                    strokeLinecap="round"
                  />
                )}
              </G>
            ))
          : shape === 'squiggle'
            ? slots.map((dx, i) => (
                <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
                  <Polygon
                    points={CARD_SHAPE_GEOMETRY.boltPoints}
                    transform="translate(1.15, 1.95)"
                    stroke={ambientShadow}
                    strokeWidth={isSolid ? STROKE_WIDTH * 0.7 : STROKE_WIDTH + 0.6}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    fill={isSolid ? ambientShadow : 'none'}
                  />
                  <Polygon
                    points={CARD_SHAPE_GEOMETRY.boltPoints}
                    transform="translate(0.65, 1.15)"
                    stroke={contactShadow}
                    strokeWidth={isSolid ? STROKE_WIDTH * 0.55 : STROKE_WIDTH}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    fill={isSolid ? contactShadow : 'none'}
                  />
                  <Polygon
                    points={CARD_SHAPE_GEOMETRY.boltPoints}
                    stroke={strokeColor}
                    strokeWidth={isSolid ? STROKE_WIDTH * 0.55 : STROKE_WIDTH}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    fill={fill}
                  />
                  {isSolid && (
                    <Path
                      d="M 14.4 2.8 L 2.5 20.0 M 13.0 11.9 L 21.3 9.7"
                      fill="none"
                      stroke={edgeWhisper}
                      strokeWidth={0.4}
                      strokeLinecap="round"
                    />
                  )}
                </G>
              ))
            : null}
    </Svg>
  );
});

/**
 * Pure zero-hook static visual card face for VFX ghosts & `DopamineCardDestruction` pieces.
 * Zero Pressable, zero Reanimated shared values, zero `usePointerTilt`, zero `useBurnTimer`,
 * zero `useReducedMotion`, zero Context — pixel-identical NB3 papercraft cardstock + equal
 * cut-paper shapes at ~90% lower commit cost!
 */
export const StaticCardFace: React.FC<{
  card: CardType;
  /** Optional dimmed visual state for non-thrown covering ghosts */
  disabled?: boolean;
  /** Optional piece suffix (e.g. `q0`..`q3`) so striped `<Pattern>` IDs stay unique across split pieces */
  instanceKey?: string;
  /** Optional uniform spacious single-shape layout on 2-trait decks */
  spaciousSingle?: boolean;
}> = memo(function StaticCardFace({ card, disabled = false, instanceKey, spaciousSingle = false }) {
  const { shape, color, number, shading, isDud, isFaceDown, hasCountdown, hasBomb } = card;
  const colorblind = getColorblindMode();
  const visible = !isDud && !isFaceDown;
  const isAshDud = Boolean(isDud && (card.ashSetsLeft !== undefined || card.ashUntil !== undefined));
  const isVeiled = Boolean(visible && card.veiled);
  const isVeiledHidden = isVeiled && card.veiledFlashUntilMs === undefined;
  const faceVisible = visible && !isVeiledHidden;
  const cairnTier = visible ? (card.cairnTier ?? 0) : 0;
  const bgAttrActive = card.background === 'beige' || card.background === 'charcoal';
  const cbColorCode = colorblind && faceVisible && !card.isWild ? cardColorCode(color, true) : '';
  const cbShapeColor = cardColorHex(color, card.background, true);
  const bgMeta = cardBgPatternMeta(card.background, colorblind);
  const showBgMicroTag = colorblind && faceVisible && bgAttrActive;
  const hasCoinBadge = !!card.bonusMoney && card.bonusMoney > 0 && visible;
  const hasTopLeftBadges = Boolean(cbColorCode || showBgMicroTag || hasCoinBadge);
  const stockBorder = card.background ? CARD_STOCK_BORDER[card.background] : undefined;
  const isWhiteStock = !card.background || card.background === 'white';
  const cardstockBg = isWhiteStock ? '#F9F4E8' : getCardBackgroundColor(card.background);
  const cardstockTopRim = isWhiteStock ? '#CBB594' : stockBorder ?? '#CBB594';
  const cardstockSideRim = isWhiteStock ? '#C0A786' : stockBorder ?? '#C0A786';
  const cardstockLedge = isWhiteStock
    ? '#AD916D'
    : card.background === 'beige'
      ? '#587BA6'
      : '#221912';
  const safeId = card.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const patternUid = instanceKey ? `st-${safeId}-${instanceKey}` : `st-${safeId}`;
  const isSpaciousSingle = spaciousSingle && number === 1;
  const spaciousShapeStyle =
    isSpaciousSingle
      ? shape === 'squiggle'
        ? styles.shapeContainerSpaciousBolt
        : shape === 'oval'
          ? styles.shapeContainerSpaciousCircle
          : styles.shapeContainerSpaciousSingle
      : null;

  const cardStyle = [
    styles.card,
    {
      backgroundColor: cardstockBg,
      borderTopColor: cardstockTopRim,
      borderLeftColor: cardstockSideRim,
      borderRightColor: cardstockSideRim,
      borderBottomColor: cardstockLedge,
    },
    stockBorder && { borderColor: stockBorder },
    isDud && (isAshDud ? styles.ashDudCard : styles.dudCard),
    !isDud && isFaceDown && styles.faceDownCard,
    !isDud && !isFaceDown && isVeiledHidden && styles.veiledShellCard,
    !isDud && !isFaceDown && card.holo && isWhiteStock && styles.holoLightBg,
    disabled && styles.disabled,
  ];

  return (
    <View
      pointerEvents="none"
      testID={`card-${shape}-${color}-${number}-${shading}${isDud ? '-dud' : ''}${isFaceDown ? '-facedown' : ''}${hasBomb ? '-bomb' : ''}${hasCountdown ? '-countdown' : ''}`}
      style={cardStyle}
    >
      {faceVisible && !card.holo && (
        <PaperTextureLayer
          tone="cream"
          opacity={isWhiteStock ? 0.42 : card.background === 'beige' ? 0.16 : 0.07}
          borderRadius={RADIUS.module - 2}
        />
      )}
      {faceVisible && card.background !== 'charcoal' && (
        <CardstockRim tone="light" borderRadius={RADIUS.module - 3} />
      )}
      {card.background === 'beige' && faceVisible && <MistPerimeterPattern />}
      {showBgMicroTag && bgMeta.pattern !== 'none' && (
        <ColorblindBgCornerPattern pattern={bgMeta.pattern} />
      )}
      {!!card.holo && faceVisible && <HoloPrismSheen darkStock={card.background === 'charcoal'} />}
      {cairnTier > 0 && faceVisible && <CairnStoneOverlay tier={cairnTier as 1 | 2 | 3 | 4} />}

      {hasTopLeftBadges && (
        <View style={styles.topLeftRow} pointerEvents="none">
          {!!cbColorCode && (
            <View
              style={[
                styles.colorblindBadge,
                {
                  backgroundColor:
                    card.background === 'charcoal' ? 'rgba(18, 18, 18, 0.92)' : 'rgba(255, 255, 255, 0.96)',
                  borderColor: cbShapeColor,
                },
              ]}
            >
              <Text style={[styles.colorblindBadgeText, { color: cbShapeColor }]}>{cbColorCode}</Text>
            </View>
          )}
          {showBgMicroTag && (
            <View
              style={[
                styles.bgCodeBadge,
                { backgroundColor: bgMeta.badgeBg, borderColor: bgMeta.badgeBorder },
              ]}
            >
              <Text style={[styles.bgCodeBadgeText, { color: bgMeta.badgeText }]}>{bgMeta.code}</Text>
            </View>
          )}
          {hasCoinBadge && (
            <View style={styles.coinBadge}>
              <Text style={styles.coinBadgeText}>+{card.bonusMoney}¢</Text>
            </View>
          )}
        </View>
      )}

      {!!card.holo && visible && (
        <View style={[styles.badge, styles.badgeTopRight, styles.holoBadge]} pointerEvents="none">
          <Icon name="delapouite/sparkles" size={10} color="#FFFFFF" noShadow />
          <Text style={styles.holoBadgeText} numberOfLines={1}>HOLO</Text>
        </View>
      )}

      {(card.bonusPoints ?? 0) > 0 && visible && (
        <View style={[styles.badge, styles.powerBadge]} pointerEvents="none">
          <Text style={styles.powerBadgeText}>+{card.bonusPoints}</Text>
        </View>
      )}

      {isDud ? (
        isAshDud ? (
          <View style={styles.ashDudContent} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
              <Path d="M12,18 L36,44 L28,74 L48,108" fill="none" stroke="#1C1917" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
              <Path d="M84,22 L62,54 L76,88 L60,116" fill="none" stroke="#1C1917" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              <Path d="M36,44 L62,54" fill="none" stroke="#292524" strokeWidth={1.6} strokeLinecap="round" />
              <Circle cx={36} cy={44} r={2} fill="#EA580C" opacity={0.75} />
              <Circle cx={62} cy={54} r={1.7} fill="#F59E0B" opacity={0.65} />
              <Circle cx={48} cy={88} r={1.5} fill="#EA580C" opacity={0.6} />
            </Svg>
            <View style={styles.ashDudBadge}>
              <Icon name="lorc/stone-block" size={14} color="#E7E5E4" noShadow />
            </View>
          </View>
        ) : (
          <View style={styles.dudContent} pointerEvents="none" />
        )
      ) : isFaceDown ? (
        <View style={styles.faceDownContent} pointerEvents="none">
          <View style={styles.faceDownPattern}>
            <Text style={styles.faceDownSymbol}>?</Text>
          </View>
        </View>
      ) : (
        <View style={styles.shapesContainer}>
          {card.isWild ? (
            <View style={styles.wildContent}>
              <Icon name="delapouite/card-joker" size={30} color="#4C1D95" noShadow />
              <Text style={styles.wildText}>WILD</Text>
            </View>
          ) : isSpaciousSingle ? (
            <View style={[styles.shapeContainer, spaciousShapeStyle]}>
              <CardShapesSvg
                shape={shape}
                color={color}
                number={1}
                shading={shading}
                background={card.background}
                patternUid={patternUid}
                singleCell
              />
            </View>
          ) : (
            <CardShapesSvg
              shape={shape}
              color={color}
              number={number}
              shading={shading}
              background={card.background}
              patternUid={patternUid}
            />
          )}
        </View>
      )}

      {card.locked && visible && <LockedPatternOverlay frozen={(card.frozen ?? 0) > 0} />}
    </View>
  );
});

const styles = StyleSheet.create({
  pressRoot: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  patternLayer: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: RADIUS.module - 3,
    overflow: 'hidden',
    zIndex: 1,
  },
  powerBadge: {
    bottom: 7.5,
    right: 7.5,
    borderRadius: 9,
    backgroundColor: '#F6EEDB',
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#C4A57B',
    borderBottomColor: '#A6885E',
    paddingHorizontal: 5.5,
    ...PAPER_SHADOW.sm,
  },
  powerBadgeText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  buffStitchFrame: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: RADIUS.module - 4,
    borderWidth: 1.65,
    borderStyle: 'dashed',
    borderColor: '#D86E32',
    zIndex: 1,
  },
  flipSheenOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: RADIUS.module - 3,
    backgroundColor: '#FFF8E7',
    zIndex: 19,
  },
  topLeftRow: {
    position: 'absolute',
    top: 3,
    left: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    zIndex: 11,
  },
  coinBadge: {
    minWidth: 20,
    height: 16,
    borderRadius: RADIUS.button,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFD54A',
    borderWidth: 1,
    borderColor: '#92400E',
  },
  coinBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#451A03',
  },
  colorblindBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  colorblindBadgeText: {
    fontSize: 10,
    lineHeight: 11,
    fontWeight: '900',
  },
  bgCodeBadge: {
    minWidth: 15,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  bgCodeBadgeText: {
    fontSize: 9,
    lineHeight: 10,
    fontWeight: '900',
  },
  topCenterRow: {
    position: 'absolute',
    top: 2,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    zIndex: 10,
  },
  holoLightBg: {
    backgroundColor: '#FAF5FF',
  },
  holoBadge: {
    flexDirection: 'row',
    gap: 2,
    height: 18,
    minWidth: 0,
    paddingHorizontal: 4,
    backgroundColor: '#7C3AED',
    borderColor: '#4C1D95',
  },
  holoBadgeText: {
    flexShrink: 1,
    fontSize: 8.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  slotEarTab: {
    position: 'absolute',
    top: 0,
    width: 14,
    height: 14,
    overflow: 'hidden',
    zIndex: 8,
  },
  slotEarTabLeft: {
    left: 0,
    borderTopLeftRadius: RADIUS.module - 3,
  },
  slotEarTabRight: {
    right: 0,
    borderTopRightRadius: RADIUS.module - 3,
  },
  mirrorSlotBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tightropeSlotBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerPill: {
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    gap: 2,
  },
  timerPillLabel: {
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    paddingRight: 0,
  },
  fogContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  fogTimerBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: 'rgba(18, 18, 18, 0.78)',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  fogTimerText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FDE68A',
    fontVariant: ['tabular-nums'],
  },
  card: {
    position: 'relative',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 3,
    borderRadius: RADIUS.module,
    // Tactile 3D layered warm cardstock thickness ledge floating cleanly on the sunlit parchment desk
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: COLORS.slateCharcoal,
    borderTopColor: '#CBB594',
    borderLeftColor: '#C0A786',
    borderRightColor: '#C0A786',
    borderBottomColor: '#AD916D',
    backgroundColor: '#F9F4E8',
    flex: 1,
    width: '100%',
    height: '100%',
    minWidth: 0,
    minHeight: 0,
    ...PAPER_SHADOW.md,
  },
  // High-contrast double-stroke selection frame: outer #121212 + inset #F2C744 ring + warm sunlit buttercup wash + ✓ pip
  selected: {
    borderColor: COLORS.deepOnyx,
    borderTopColor: COLORS.deepOnyx,
    borderLeftColor: COLORS.deepOnyx,
    borderRightColor: COLORS.deepOnyx,
    borderBottomColor: COLORS.deepOnyx,
    ...PAPER_SHADOW.lg,
  },
  selectedInnerRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.module - 2.5,
    borderWidth: 3,
    borderColor: COLORS.actionYellow,
    zIndex: 15,
  },
  selectedPaperWash: {
    backgroundColor: 'rgba(252, 232, 138, 0.44)',
  },
  selectedCheckPip: {
    position: 'absolute',
    bottom: 2,
    alignSelf: 'center',
    borderRadius: 8,
    backgroundColor: COLORS.deepOnyx,
    borderWidth: 1,
    borderColor: COLORS.actionYellow,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 16,
  },
  selectedCheckPipCircle: {
    width: 16,
    height: 16,
  },
  selectedCheckText: {
    fontSize: 10,
    lineHeight: 11,
    fontWeight: '900',
    color: COLORS.actionYellow,
  },
  selectedTapPill: {
    minWidth: 34,
    height: 18,
    paddingHorizontal: 6,
    borderRadius: 9,
  },
  selectedTapEarly: {
    backgroundColor: '#292524',
    borderColor: '#D6D3D1',
    borderWidth: 1,
  },
  selectedTapEarlyText: {
    fontSize: 10,
    lineHeight: 12,
    color: '#E7E5E4',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  selectedTapThird: {
    backgroundColor: '#FBBF24',
    borderColor: '#78350F',
    borderWidth: 1.5,
  },
  selectedTapThirdText: {
    fontSize: 10,
    lineHeight: 12,
    color: COLORS.deepOnyx,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  // Pointed out: warm sunlit butter-yellow cardstock paper wash with warm golden-ochre 3D thickness edge (Ref 07)
  hint: {
    backgroundColor: '#FBE588',
    borderTopColor: '#DFBF58',
    borderLeftColor: '#D4B24A',
    borderRightColor: '#D4B24A',
    borderBottomColor: '#C8A444',
    ...PAPER_SHADOW.md,
  },
  hintDark: {
    borderColor: '#FDE047',
    borderTopColor: '#FDE047',
    borderLeftColor: '#FDE047',
    borderRightColor: '#FDE047',
    borderBottomColor: '#CA8A04',
    shadowColor: '#FDE047',
    shadowOpacity: 0.55,
    shadowRadius: 6,
  },
  // Note: Fire state is shown via small icon in bottom left, not border
  // Borders/outlines are EXCLUSIVELY for selection state
  fireOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.module - 2,
    backgroundColor: '#EF4444',
  },
  lockedOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: RADIUS.module - 3,
    overflow: 'hidden',
    zIndex: 13,
  },
  lockedCornerBadge: {
    position: 'absolute',
    bottom: 2,
    alignSelf: 'center',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedBadgeCursed: {
    backgroundColor: COLORS.deepOnyx,
    borderColor: COLORS.canvasWhite,
  },
  lockedBadgeFrozen: {
    backgroundColor: COLORS.canvasWhite,
    borderColor: COLORS.slateCharcoal,
  },
  wildContent: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  wildText: { fontSize: 10, fontWeight: '900', letterSpacing: 1, color: '#4C1D95' },
  // State indicator icons & timers in one non-overlapping bottom-left flex row (capped at 2 + overflow)
  stateIndicatorContainer: {
    position: 'absolute',
    bottom: 2,
    left: 2,
    maxWidth: '78%',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 2,
    zIndex: 12,
  },
  stateIndicatorContainerBuffed: {
    bottom: 7.5,
    left: 7.5,
    gap: 3,
  },
  stateIndicator: {
    minWidth: 18,
    height: 19,
    borderRadius: 9.5,
    flexDirection: 'row',
    gap: 2,
    paddingHorizontal: 3.5,
    backgroundColor: 'rgba(250, 245, 232, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.15,
    borderBottomWidth: 1.8,
    borderColor: '#C2A882',
    borderBottomColor: '#9E825C',
    ...PAPER_SHADOW.sm,
  },
  stateIndicatorLabel: {
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    paddingRight: 1,
  },
  markChip: {
    position: 'relative',
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4.5,
    backgroundColor: COLORS.redSurface,
    borderColor: '#991B1B',
    borderBottomColor: '#7F1D1D',
    overflow: 'hidden',
  },
  markChipContent: {
    position: 'relative',
    zIndex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  markChipLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
    paddingRight: 1,
  },
  bountyMarkBorder: {
    borderColor: '#C6A679',
    borderBottomColor: '#A38357',
    paddingHorizontal: 5,
  },
  bountyMarkInner: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#F7EEDC',
    borderRadius: 9,
  },
  bountyMarkChipLabel: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#6E381C',
    fontVariant: ['tabular-nums'],
    paddingRight: 1,
  },
  stickyChip: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4.5,
    backgroundColor: '#FEF3C7',
    borderColor: '#C4A67A',
    borderBottomColor: '#A38357',
  },
  stickyChipLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
    paddingRight: 1,
  },
  overflowPill: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: COLORS.slateCharcoal,
    borderWidth: 1,
    borderColor: COLORS.deepOnyx,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overflowPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
  },
  disabled: {
    opacity: 0.6,
  },
  // Dud card styling - blank/white unmatchable card
  dudCard: {
    backgroundColor: '#E8E1D3',
    borderColor: '#C4B8A4',
    borderTopColor: '#C4B8A4',
    borderLeftColor: '#C4B8A4',
    borderRightColor: '#C4B8A4',
    borderBottomColor: '#A89B86',
    opacity: 0.55,
  },
  dudContent: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Face-down card styling - warm walnut-kraft stitched papercraft card back
  faceDownCard: {
    backgroundColor: '#5B4533',
    borderColor: '#3A2B1F',
    borderTopColor: '#483526',
    borderLeftColor: '#483526',
    borderRightColor: '#483526',
    borderBottomColor: '#2B1F15',
  },
  faceDownContent: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceDownPattern: {
    width: '82%',
    height: '82%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(251, 246, 234, 0.08)',
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: 'rgba(251, 246, 234, 0.44)',
    borderStyle: 'dashed',
  },
  faceDownStack: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    gap: 2,
  },
  faceDownSymbol: {
    fontSize: 24,
    lineHeight: 26,
    fontWeight: '900',
    color: PAPER.cream,
    opacity: 0.95,
  },
  faceDownHint: {
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: '800',
    color: PAPER.kraftLight,
    textAlign: 'center',
  },
  // Timer overlay (shared by countdown and bomb — sits inside bottom-left badge tray, never overrides card border)
  timerOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: RADIUS.button,
    borderWidth: 1,
    borderColor: COLORS.slateCharcoal,
    gap: 2,
  },
  bombOverlay: {
    borderColor: COLORS.redSurface,
    backgroundColor: '#FEF2F2',
  },
  timerOverlayUrgent: {
    backgroundColor: COLORS.redSurface,
    borderColor: '#991B1B',
  },
  timerText: {
    fontSize: 10.5,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    color: COLORS.slateCharcoal,
  },
  timerTextUrgent: {
    color: COLORS.canvasWhite,
  },
  shapeContainer: {
    height: '86%',
    width: '32.2%', // Uniform equal sizing across 1-, 2-, and 3-shape cards (bold, zero 3-shape clip on 320px+)
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Used ONLY when `'number'` is inactive (every card on the board has 1 shape, balanced bold silhouettes matching Ref 07)
  shapeContainerSpaciousSingle: {
    height: '66%',
    width: '54%',
  },
  shapeContainerSpaciousCircle: {
    height: '74%',
    width: '61%',
  },
  shapeContainerSpaciousBolt: {
    height: '78%',
    width: '64%',
  },
  shapesContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    width: '100%',
    zIndex: 2,
  },
  // Nudges single-shape cards up 10px without shrinking the shape so buffed cards keep exact same shape scale cleanly above pills
  shapesContainerSingleOffset: {
    transform: [{ translateY: -10 }],
  },
  badge: {
    position: 'absolute',
    borderRadius: RADIUS.button,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    borderWidth: 1,
    borderColor: COLORS.slateCharcoal,
  },
  badgeTopRight: {
    top: 2,
    right: 2,
  },
  hoveredCard: {
    shadowRadius: 8,
    shadowOpacity: 0.18,
  },
  // Cairn Turtle granite badge + erosion pips
  cairnBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4.5,
    backgroundColor: '#475569',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  cairnBadgeCapstone: {
    backgroundColor: '#FDE047',
    borderColor: '#B45309',
  },
  cairnBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#F8FAFC',
    fontVariant: ['tabular-nums'],
  },
  cairnBadgeTextCapstone: {
    color: '#451A03',
  },
  cairnErosionPips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1.5,
    marginLeft: 1,
  },
  cairnErosionDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#A7F3D0',
  },
  cairnErosionDotWarn: {
    backgroundColor: '#FCA5A5',
  },
  cairnErosionDotCapstone: {
    backgroundColor: '#78350F',
  },
  // Cinder Drake live Ember pills + temporary Ash Dud crust
  emberChipSmolder: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  emberChipWhiteHot: {
    backgroundColor: '#FFFBEB',
    borderColor: '#EA580C',
  },
  ashDudCard: {
    backgroundColor: '#44403C',
    borderColor: '#292524',
    borderTopColor: '#292524',
    borderLeftColor: '#292524',
    borderRightColor: '#292524',
    borderBottomColor: '#1C1917',
    opacity: 0.88,
  },
  ashDudContent: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: RADIUS.module - 3,
  },
  ashDudBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(28, 25, 23, 0.84)',
    borderWidth: 1,
    borderColor: '#78716C',
  },
  ashDudLabel: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#E7E5E4',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  // Crafty Platypus selectable veiled shell + peek pill + preview countdown
  veiledShellCard: {
    backgroundColor: '#4C1D4B',
  },
  veiledShellRoot: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  veiledShellInner: {
    width: '82%',
    height: '82%',
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(245, 208, 254, 0.42)',
    backgroundColor: 'rgba(88, 28, 135, 0.32)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  veiledShellCrest: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(245, 208, 254, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 208, 254, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  veiledShellLabel: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#F5D0FE',
  },
  shellPeekPill: {
    position: 'absolute',
    top: 2,
    left: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#FAE8FF',
    borderWidth: 1,
    borderColor: '#701A75',
    zIndex: 18,
  },
  shellPeekText: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: '#4C1D4B',
  },
  shellPreviewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4.5,
    backgroundColor: '#701A75',
    borderWidth: 1,
    borderColor: '#F5D0FE',
  },
  shellXrayBadge: {
    backgroundColor: '#0E7490',
    borderColor: '#A5F3FC',
  },
  shellPreviewText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#FDF4FF',
    fontVariant: ['tabular-nums'],
  },
  shellXrayCorner: {
    position: 'absolute',
    top: 2,
    alignSelf: 'center',
    zIndex: 12,
  },
});

const areBountiesEqual = (a?: BountyState | null, b?: BountyState | null): boolean =>
  a === b || (Boolean(a && b) && a!.attribute === b!.attribute && a!.value === b!.value);

const areCardsShallowEqual = (a: CardType, b: CardType): boolean => {
  if (a === b) return true;
  const keysA = Object.keys(a) as (keyof CardType)[];
  const keysB = Object.keys(b) as (keyof CardType)[];
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
};

const areCardPropsEqual = (prev: CardProps, next: CardProps): boolean =>
  prev.disabled === next.disabled &&
  prev.isPaused === next.isPaused &&
  prev.isConnected === next.isConnected &&
  prev.elapsedMs === next.elapsedMs &&
  prev.potatoAtMs === next.potatoAtMs &&
  prev.mirrorSlot === next.mirrorSlot &&
  prev.tightropeSlot === next.tightropeSlot &&
  prev.showBackgroundCode === next.showBackgroundCode &&
  prev.isWanted === next.isWanted &&
  areBountiesEqual(prev.bounty, next.bounty) &&
  prev.effects === next.effects &&
  prev.allowLockedCurseMatch === next.allowLockedCurseMatch &&
  prev.emberWhiteHotMs === next.emberWhiteHotMs &&
  prev.onPeekShell === next.onPeekShell &&
  prev.hideSelectionCheck === next.hideSelectionCheck &&
  prev.selectionOrder === next.selectionOrder &&
  prev.spaciousSingle === next.spaciousSingle &&
  prev.selected === next.selected &&
  prev.isHint === next.isHint &&
  prev.onClick === next.onClick &&
  prev.onBurnComplete === next.onBurnComplete &&
  areCardsShallowEqual(prev.card, next.card);

export default memo(Card, areCardPropsEqual);
