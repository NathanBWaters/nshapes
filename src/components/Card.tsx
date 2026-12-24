import React, { createContext, memo, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Platform, View, Text, StyleSheet, Pressable, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, Path, Pattern, Polygon, Rect } from 'react-native-svg';
import { Card as CardType, Background } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { CoinIcon, formatCoins } from '@/utils/currency';
import { MONO_FONT } from '@/utils/fonts';
import { selectionHaptic } from '@/utils/haptics';
import { ACCESSIBLE, BTN_PRESS, EASE, MS, SCALE, STAYS } from '@/utils/motion';
import { recordComponentRender } from '@/utils/perfWatchdog';
import { getTextScale, scaleText, useTextScale } from '@/utils/textSizeStorage';
import { WEB_POINTER, isFinePointerWeb, webHoverProps } from '@/utils/webStyle';
import { cardBgPatternMeta, cardColorCode, cardColorHex, cardColorLabel, getColorblindMode, useColorblind } from '@/utils/cardColors';
import {
  CARD_SHAPE_GEOMETRY, CARD_STOCK_BORDER, CARD_STRIPE_PITCH, CARD_STROKE_WIDTH,
  CARD_SVG_HEIGHT, CARD_SVG_WIDTH, formatShapeName, getCardShapeColor, getCardStockBackground,
} from '@/utils/cardVisuals';
import { useAppActive } from '@/hooks/useAppActive';
import { useBurnTimer } from '@/hooks/useBurnTimer';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { TRICK_RULES } from '@/adventure/data/rules';
import {
  cardMarkCount, isCardSticky, isCardWanted, MAX_CARD_MARKS, primaryMarkFlavor,
  type BountyState, type MarkFlavor,
} from '@/adventure/engine/cardPredicates';
import { isCardSelectable } from '@/adventure/engine/sets';
import { BADGE_GAP, RAIL_EDGE, badgeWidth, cardBadgeLayout, PILL_W, fitBadges, foldRail, type CardBadgeLayout } from './cardBadges';
import { useCardCell } from './cardCell';
import { CardstockRim } from './CardstockSurface';
import Icon, { type IconName } from './Icon';
import { PaperTextureLayer } from './papercraft';

export interface CardBoardOverlay {
  mirrorCardIds?: ReadonlySet<string>;
  tightropeCardIds?: ReadonlySet<string>;
  bingoStampedCardIds?: ReadonlySet<string>;
  pendulumTargetCardIds?: ReadonlySet<string>;
  snareTargetCardIds?: ReadonlySet<string>;
  showBombDefuseHint?: boolean;
  potatoAtMs?: number;
  backgroundAttributeActive?: boolean;
  bounty?: BountyState | null;
  emberWhiteHotMs?: number;
  onPeekShell?: (cardId: string) => void;
  trioTapLabels?: readonly [string, string, string];
}

/** True when a card carries a heart-damaging trap or hazard (steady crimson glow, NEVER pulsating). */
export const isDeadlyCard = (card: CardType): boolean =>
  !card.isDud &&
  !card.isFaceDown &&
  Boolean(card.hasBomb || card.hasCountdown || card.snare || card.thornAt !== undefined || card.hot);

const WEB_DEADLY_GLOW: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({ boxShadow: '0 0 14px 3px rgba(220, 38, 38, 0.46), 0 0 5px 1px rgba(153, 27, 27, 0.62)' } as unknown as ViewStyle)
    : undefined;

const WEB_SNARE_SAFE_GLOW: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({ boxShadow: '0 0 13px 2px rgba(16, 185, 129, 0.50), 0 0 5px 1px rgba(5, 150, 105, 0.55)' } as unknown as ViewStyle)
    : undefined;

const DEFAULT_CARD_BOARD_OVERLAY: CardBoardOverlay = {};
const CardBoardContext = createContext<CardBoardOverlay>(DEFAULT_CARD_BOARD_OVERLAY);
const CardBoardClockContext = createContext<number | null>(null);

export const CardBoardProvider: React.FC<{
  overlay: CardBoardOverlay; clockMs: number | null; children?: React.ReactNode;
}> = ({ overlay, clockMs, children }) => (
  <CardBoardContext.Provider value={overlay}>
    <CardBoardClockContext.Provider value={clockMs}>{children}</CardBoardClockContext.Provider>
  </CardBoardContext.Provider>
);

export const MAX_VISIBLE_STATE_CHIPS = 2;
export const CARD_HAZARD_ICON_SIZE = 14;

const computeCountdownSec = (targetMs: number | undefined, elapsedMs: number | null): number | null =>
  targetMs === undefined || elapsedMs === null || !Number.isFinite(targetMs)
    ? null
    : Math.max(0, Math.ceil((targetMs - elapsedMs) / 1000));

/** `delapouite/plain-arrow` renders `ui-upgrade-arrow.webp`, which natively points up (`↑`). */
export const SNARE_ROTATION: Record<NonNullable<CardType['snare']>, string> = {
  up: '0deg',
  right: '90deg',
  down: '180deg',
  left: '-90deg',
};
const CARD_TEST_ID = (c: CardType) =>
  `card-${c.shape}-${c.color}-${c.number}-${c.shading}${c.isDud ? '-dud' : ''}${c.isFaceDown ? '-facedown' : ''}${c.hasBomb ? '-bomb' : ''}${c.hasCountdown ? '-countdown' : ''}`;

// ─── Lightweight Overlay & Pattern Primitives ───────────────────────────────

interface GambleTimerBadgeProps {
  kind: 'thorn' | 'fuse' | 'curse' | 'potato';
  icon: IconName; targetMs: number; elapsedMsOverride?: number;
  hot?: boolean; urgentAtSec?: number; textScale?: number;
  normalColor: string; normalBg: string; normalBorder: string; height: number;
}

const GambleTimerBadge: React.FC<GambleTimerBadgeProps> = memo(function GambleTimerBadge({
  kind, icon, targetMs, elapsedMsOverride, hot = false, urgentAtSec, textScale = 1, normalColor, normalBg, normalBorder, height,
}) {
  const ctxClock = useContext(CardBoardClockContext);
  const secs = computeCountdownSec(targetMs, elapsedMsOverride ?? ctxClock);
  const urgent = hot || (secs !== null && urgentAtSec !== undefined && secs <= urgentAtSec);
  const color = urgent ? '#FFFFFF' : normalColor;
  const label = secs !== null ? (hot ? `${secs}s!` : `${secs}s`) : undefined;
  return (
    <View testID={`card-timer-${kind}`} pointerEvents="none" style={[styles.stateIndicator, styles.timerPill, { minHeight: 0, height }, {
      backgroundColor: urgent ? COLORS.redSurface : normalBg,
      borderColor: urgent ? '#991B1B' : normalBorder,
    }]}>
      <Icon name={icon} size={CARD_HAZARD_ICON_SIZE} color={color} noShadow />
      {label !== undefined && <Text style={[styles.stateIndicatorLabel, styles.timerPillLabel, { color, fontSize: scaleText(11, textScale) }]}>{label}</Text>}
    </View>
  );
});

const FogTimerBadge: React.FC<{ targetMs: number; elapsedMsOverride?: number; textScale?: number }> = memo(function FogTimerBadge({ targetMs, elapsedMsOverride, textScale = 1 }) {
  const ctxClock = useContext(CardBoardClockContext);
  const secs = computeCountdownSec(targetMs, elapsedMsOverride ?? ctxClock);
  if (secs === null) return null;
  return <View testID="card-timer-fog" style={styles.fogTimerBadge} pointerEvents="none"><Text style={[styles.fogTimerText, { fontSize: scaleText(11, textScale) }]}>{secs}s</Text></View>;
});

const MIST_DOT_X = [12, 24, 36, 48, 60, 72, 84];
const MIST_DOT_Y = [18, 32, 46, 60, 74, 88, 102, 114];
const MistPerimeterPattern: React.FC = memo(function MistPerimeterPattern() {
  return (
    <View testID="card-mist-pattern" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {MIST_DOT_X.map(x => (
          <React.Fragment key={`tb-${x}`}>
            <Circle cx={x} cy={6} r={1.3} fill="rgba(59, 102, 155, 0.2)" />
            <Circle cx={x + 4} cy={124} r={1.3} fill="rgba(59, 102, 155, 0.2)" />
          </React.Fragment>
        ))}
        {MIST_DOT_Y.map(y => (
          <React.Fragment key={`lr-${y}`}>
            <Circle cx={5.5} cy={y} r={1.3} fill="rgba(59, 102, 155, 0.2)" />
            <Circle cx={94.5} cy={y} r={1.3} fill="rgba(59, 102, 155, 0.2)" />
          </React.Fragment>
        ))}
      </Svg>
    </View>
  );
});

const CB_DOTS: readonly [number, number][] = [[8, 118], [15, 122], [92, 118], [85, 122], [92, 12], [85, 8]];
const CB_HATCH: readonly [number, number, number, number][] = [
  [82, 2, 98, 18], [89, 2, 98, 11], [2, 112, 18, 128], [2, 119, 11, 128], [82, 128, 98, 112], [89, 128, 98, 119],
];
const ColorblindBgCornerPattern: React.FC<{ pattern: 'dots' | 'diagonal-hatch' }> = memo(function ColorblindBgCornerPattern({ pattern }) {
  return (
    <View testID="card-bg-pattern" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {pattern === 'dots'
          ? CB_DOTS.map(([cx, cy], i) => <Circle key={i} cx={cx} cy={cy} r={1.8} fill="rgba(59, 102, 155, 0.38)" />)
          : CB_HATCH.map(([x1, y1, x2, y2], i) => <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255, 255, 255, 0.28)" strokeWidth={1.6} />)}
      </Svg>
    </View>
  );
});

const FROZEN_WEDGES = [
  '0,0 24,0 14,10 18,18 8,16 0,24', '100,0 76,0 86,10 82,18 92,16 100,24',
  '0,130 24,130 14,120 18,112 8,114 0,106', '100,130 76,130 86,120 82,112 92,114 100,106',
];
const CURSED_LINES: readonly [number, number, number, number, number][] = [
  [0, 14, 14, 0, 2.2], [0, 26, 26, 0, 2.2], [74, 0, 100, 26, 2.2], [86, 0, 100, 14, 2.2],
  [0, 104, 26, 130, 2.2], [0, 116, 14, 130, 2.2], [74, 130, 100, 104, 2.2], [86, 130, 100, 116, 2.2],
  [2, 46, 10, 38, 2], [2, 84, 10, 92, 2], [98, 46, 90, 38, 2], [98, 84, 90, 92, 2],
];
const LockedPatternOverlay: React.FC<{ frozen: boolean }> = memo(function LockedPatternOverlay({ frozen }) {
  return (
    <View testID="card-locked" pointerEvents="none" style={styles.lockedOverlay}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {frozen
          ? FROZEN_WEDGES.map((pts, i) => <Polygon key={i} points={pts} fill="#E2E8F0" stroke="#383838" strokeWidth={1} />)
          : CURSED_LINES.map(([x1, y1, x2, y2, sw], i) => <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(18, 18, 18, 0.22)" strokeWidth={sw} />)}
      </Svg>
      <View testID="card-locked-badge" style={[styles.lockedCornerBadge, frozen ? styles.lockedBadgeFrozen : styles.lockedBadgeCursed]}>
        <Icon name={frozen ? 'lorc/snowflake-1' : 'lorc/padlock'} size={12} color={frozen ? COLORS.deepOnyx : COLORS.canvasWhite} noShadow />
      </View>
    </View>
  );
});

const SnareCobwebOverlay: React.FC = memo(function SnareCobwebOverlay() {
  return (
    <View testID="card-snare-cobweb" pointerEvents="none" style={styles.snareCobwebLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {/* Bold steady red corner cobwebs — center stays crystal clear for Set shape scanning */}
        <Rect x={2} y={2} width={96} height={126} rx={7} ry={7} fill="none" stroke="#B91C1C" strokeWidth={2.4} opacity={0.85} />
        {/* Top-left web */}
        <Line x1={0} y1={0} x2={30} y2={20} stroke="#DC2626" strokeWidth={1.6} opacity={0.78} />
        <Line x1={0} y1={0} x2={18} y2={34} stroke="#DC2626" strokeWidth={1.6} opacity={0.78} />
        <Path d="M 0 14 Q 10 12 14 0" fill="none" stroke="#B91C1C" strokeWidth={1.3} opacity={0.75} />
        <Path d="M 0 26 Q 17 20 26 0" fill="none" stroke="#B91C1C" strokeWidth={1.2} opacity={0.65} />
        {/* Top-right web */}
        <Line x1={100} y1={0} x2={70} y2={20} stroke="#DC2626" strokeWidth={1.6} opacity={0.78} />
        <Line x1={100} y1={0} x2={82} y2={34} stroke="#DC2626" strokeWidth={1.6} opacity={0.78} />
        <Path d="M 100 14 Q 90 12 86 0" fill="none" stroke="#B91C1C" strokeWidth={1.3} opacity={0.75} />
        <Path d="M 100 26 Q 83 20 74 0" fill="none" stroke="#B91C1C" strokeWidth={1.2} opacity={0.65} />
        {/* Bottom-left web */}
        <Line x1={0} y1={130} x2={26} y2={108} stroke="#DC2626" strokeWidth={1.5} opacity={0.72} />
        <Line x1={0} y1={130} x2={15} y2={98} stroke="#DC2626" strokeWidth={1.5} opacity={0.72} />
        <Path d="M 0 116 Q 10 118 14 130" fill="none" stroke="#B91C1C" strokeWidth={1.2} opacity={0.68} />
        {/* Bottom-right web */}
        <Line x1={100} y1={130} x2={74} y2={108} stroke="#DC2626" strokeWidth={1.5} opacity={0.72} />
        <Line x1={100} y1={130} x2={85} y2={98} stroke="#DC2626" strokeWidth={1.5} opacity={0.72} />
        <Path d="M 100 116 Q 90 118 86 130" fill="none" stroke="#B91C1C" strokeWidth={1.2} opacity={0.68} />
      </Svg>
    </View>
  );
});

const SlotEarTab: React.FC<{ side: 'left' | 'right'; color: string; testID: string }> = memo(function SlotEarTab({ side, color, testID }) {
  return (
    <View testID={testID} pointerEvents="none" style={[styles.slotEarTab, side === 'left' ? styles.slotEarTabLeft : styles.slotEarTabRight]}>
      <Svg width={14} height={14} viewBox="0 0 14 14">
        <Polygon points={side === 'left' ? '0,0 14,0 0,14' : '0,0 14,0 14,14'} fill={color} />
      </Svg>
    </View>
  );
});

const HoloPrismSheen: React.FC<{ darkStock: boolean }> = memo(function HoloPrismSheen({ darkStock }) {
  const bandFill = darkStock ? 'rgba(196, 181, 253, 0.16)' : 'rgba(124, 58, 237, 0.10)';
  const gleamFill = darkStock ? 'rgba(244, 114, 182, 0.14)' : 'rgba(236, 72, 153, 0.08)';
  const starFill = darkStock ? 'rgba(233, 213, 255, 0.55)' : 'rgba(124, 58, 237, 0.28)';
  return (
    <View testID="card-holo-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Polygon points="56,0 100,0 100,44" fill={bandFill} />
        <Polygon points="42,0 52,0 100,48 100,58" fill={gleamFill} />
        <Polygon points="0,92 38,130 0,130" fill={bandFill} />
        <Polygon points="0,82 48,130 40,130 0,90" fill={gleamFill} />
        <Path d="M88 102 L90 107 L95 109 L90 111 L88 116 L86 111 L81 109 L86 107 Z" fill={starFill} />
      </Svg>
    </View>
  );
});

const CAIRN_CORNERS = ['M4,24 L4,10 L10,4 L26,4', 'M74,4 L90,4 L96,10 L96,24', 'M4,106 L4,120 L10,126 L26,126', 'M74,126 L90,126 L96,120 L96,106'];
const CAIRN_RIVETS: readonly [number, number][] = [[10, 10], [90, 10], [10, 120], [90, 120]];
const CairnStoneOverlay: React.FC<{ tier: 1 | 2 | 3 | 4 }> = memo(function CairnStoneOverlay({ tier }) {
  const isCapstone = tier >= 3;
  const stroke = isCapstone ? '#D97706' : tier === 2 ? '#475569' : '#64748B';
  const rivet = isCapstone ? '#FEF08A' : tier === 2 ? '#6EE7B7' : '#94A3B8';
  const strokeW = isCapstone ? 3.2 : tier === 2 ? 2.6 : 2.1;
  return (
    <View testID="card-cairn-frame" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {CAIRN_CORNERS.map((d, i) => <Path key={i} d={d} fill="none" stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round" />)}
        {CAIRN_RIVETS.map(([cx, cy], i) => <Circle key={i} cx={cx} cy={cy} r={isCapstone ? 2.6 : 2} fill={rivet} stroke={stroke} strokeWidth={0.9} />)}
        {tier >= 2 && [4, 96].map(x => <Line key={x} x1={x} y1={52} x2={x} y2={78} stroke={stroke} strokeWidth={1.8} strokeDasharray="4,3" />)}
      </Svg>
    </View>
  );
});

const AshDudCracksSvg: React.FC = memo(function AshDudCracksSvg() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
      <Path d="M12,18 L36,44 L28,74 L48,108" fill="none" stroke="#1C1917" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M84,22 L62,54 L76,88 L60,116" fill="none" stroke="#1C1917" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M36,44 L62,54" fill="none" stroke="#292524" strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx={36} cy={44} r={2} fill="#EA580C" opacity={0.75} />
      <Circle cx={62} cy={54} r={1.7} fill="#F59E0B" opacity={0.65} />
      <Circle cx={48} cy={88} r={1.5} fill="#EA580C" opacity={0.6} />
    </Svg>
  );
});

const isEmberWhiteHot = (emberUntil: number | undefined, emberSetsLeft: number | undefined, nowMs: number | null, whiteHotMs: number): boolean =>
  emberUntil !== undefined ? nowMs !== null && emberUntil - nowMs <= whiteHotMs : emberSetsLeft === 1;

const EmberWickOverlay: React.FC<{
  emberUntil?: number; emberSetsLeft?: number; elapsedMsOverride?: number; whiteHotMs: number; effects: boolean; isPaused: boolean;
}> = memo(function EmberWickOverlay({ emberUntil, emberSetsLeft, elapsedMsOverride, whiteHotMs, effects, isPaused }) {
  const ctxClock = useContext(CardBoardClockContext);
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const expiringSoon = isEmberWhiteHot(emberUntil, emberSetsLeft, elapsedMsOverride ?? ctxClock, whiteHotMs);

  const pulseOpacity = useSharedValue(1);
  const shouldPulse = expiringSoon && appActive && effects && !reducedMotion && !isPaused;
  useEffect(() => {
    cancelAnimation(pulseOpacity);
    if (!shouldPulse) { pulseOpacity.value = 1; return () => cancelAnimation(pulseOpacity); }
    pulseOpacity.value = 0.62;
    pulseOpacity.value = withRepeat(withTiming(1, { duration: 380, easing: EASE.drift }), 5, true);
    return () => cancelAnimation(pulseOpacity);
  }, [shouldPulse, pulseOpacity]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulseOpacity.value }));
  return (
    <Animated.View testID={expiringSoon ? 'card-ember-whitehot' : 'card-ember-overlay'} pointerEvents="none" style={[styles.patternLayer, pulseStyle]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Rect x={3} y={3} width={94} height={124} rx={6} ry={6} fill="none" stroke={expiringSoon ? '#DC2626' : '#EA580C'}
          strokeWidth={expiringSoon ? 3.4 : 2.8} />
        <Rect x={6.2} y={6.2} width={87.6} height={117.6} rx={4} ry={4} fill="none" stroke={expiringSoon ? '#FEF08A' : '#FDE047'}
          strokeWidth={expiringSoon ? 2.0 : 1.5} />
      </Svg>
    </Animated.View>
  );
});

const HINT_CORNER_BRACKETS = [
  'M4,22 L4,7 L7,4 L22,4',
  'M78,4 L93,4 L96,7 L96,22',
  'M4,108 L4,123 L7,126 L22,126',
  'M78,126 L93,126 L96,123 L96,108',
];
const HintStockSafeMarker: React.FC<{ darkStock: boolean; textScale?: number }> = memo(function HintStockSafeMarker({ darkStock, textScale = 1 }) {
  const outerStroke = darkStock ? '#FDE047' : '#92400E';
  const innerStroke = darkStock ? '#FEF9C3' : '#F59E0B';
  return (
    <View testID="card-hint-marker" pointerEvents="none" style={styles.hintMarkerLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        {HINT_CORNER_BRACKETS.map((d, i) => (
          <React.Fragment key={i}>
            <Path d={d} fill="none" stroke={outerStroke} strokeWidth={5.2} strokeLinecap="round" strokeLinejoin="round" />
            <Path d={d} fill="none" stroke={innerStroke} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          </React.Fragment>
        ))}
      </Svg>
      <View style={[styles.hintCornerPill, darkStock && styles.hintCornerPillDark]}>
        <Text style={[styles.hintCornerPillText, { fontSize: scaleText(11, textScale) }]}>HINT</Text>
      </View>
    </View>
  );
});

const EmberTimerBadge: React.FC<{
  emberUntil?: number; emberSetsLeft?: number; elapsedMsOverride?: number; whiteHotMs: number; textScale?: number; height: number;
}> = memo(function EmberTimerBadge({ emberUntil, emberSetsLeft, elapsedMsOverride, whiteHotMs, textScale = 1, height }) {
  const ctxClock = useContext(CardBoardClockContext);
  const nowMs = elapsedMsOverride ?? ctxClock;
  const secs = computeCountdownSec(emberUntil, nowMs);
  const expiringSoon = isEmberWhiteHot(emberUntil, emberSetsLeft, nowMs, whiteHotMs);
  const label = secs !== null ? (expiringSoon ? `${secs}s!` : `${secs}s`)
    : emberSetsLeft !== undefined ? (expiringSoon ? '1 match!' : `${emberSetsLeft} match`) : 'EMBER';
  return (
    <View testID="card-timer-ember" pointerEvents="none" style={[styles.stateIndicator, styles.timerPill, expiringSoon ? styles.emberChipWhiteHot : styles.emberChipSmolder, { minHeight: 0, height }]}>
      <Icon name="lorc/fireball" size={CARD_HAZARD_ICON_SIZE} color={expiringSoon ? '#DC2626' : '#EA580C'} noShadow />
      <Text style={[styles.stateIndicatorLabel, styles.timerPillLabel, { color: expiringSoon ? '#991B1B' : '#9A3412', fontSize: scaleText(11, textScale) }]}>{label}</Text>
    </View>
  );
});

const AshDudTimerLabel: React.FC<{ ashUntil?: number; elapsedMsOverride?: number; textScale?: number }> = memo(function AshDudTimerLabel({ ashUntil, elapsedMsOverride, textScale = 1 }) {
  const ctxClock = useContext(CardBoardClockContext);
  const secs = computeCountdownSec(ashUntil, elapsedMsOverride ?? ctxClock);
  return <Text style={[styles.ashDudLabel, { fontSize: scaleText(11, textScale) }]}>{secs !== null ? `ASH · ${secs}s` : 'ASH'}</Text>;
});

const ShellFlashBadge: React.FC<{ targetMs: number; elapsedMsOverride?: number; xray?: boolean; textScale?: number }> = memo(
  function ShellFlashBadge({ targetMs, elapsedMsOverride, xray = false, textScale = 1 }) {
    const ctxClock = useContext(CardBoardClockContext);
    const secs = computeCountdownSec(targetMs, elapsedMsOverride ?? ctxClock);
    return (
      <View testID={xray ? 'card-shell-xray' : 'card-shell-preview'} style={[styles.shellPreviewBadge, xray && styles.shellXrayBadge]} pointerEvents="none">
        <Icon name="ui/platypus" size={10} color="#FDF4FF" noShadow />
        <Text style={[styles.shellPreviewText, { fontSize: scaleText(11, textScale) }]}>{secs !== null ? `${secs}s` : xray ? 'X-RAY' : 'SHELL'}</Text>
      </View>
    );
  }
);

const VeiledShellContent: React.FC<{
  cardId: string; veiledFlashUntilMs?: number; elapsedMsOverride?: number; textScale?: number;
  onPeekShell?: (cardId: string) => void; disabled: boolean; children: React.ReactNode;
}> = memo(function VeiledShellContent({ cardId, veiledFlashUntilMs, elapsedMsOverride, textScale = 1, onPeekShell, disabled, children }) {
  const ctxClock = useContext(CardBoardClockContext);
  const nowMs = elapsedMsOverride ?? ctxClock;
  if (veiledFlashUntilMs !== undefined && (nowMs === null || nowMs < veiledFlashUntilMs)) {
    return (
      <>
        {children}
        <View style={styles.shellXrayCorner} pointerEvents="none">
          <ShellFlashBadge targetMs={veiledFlashUntilMs} elapsedMsOverride={elapsedMsOverride} xray textScale={textScale} />
        </View>
      </>
    );
  }
  return (
    <View testID="card-veiled-shell" style={styles.veiledShellRoot} pointerEvents="box-none">
      <View style={styles.veiledShellInner} pointerEvents="box-none">
        <View style={styles.veiledShellCrest} pointerEvents="none"><Icon name="ui/platypus" size={22} color="#F5D0FE" noShadow /></View>
        <Text pointerEvents="none" style={[styles.veiledShellLabel, { fontSize: scaleText(11, textScale) }]}>SHELL</Text>
        {onPeekShell && !disabled && (
          <Pressable
            testID="card-shell-peek-btn"
            accessibilityRole="button"
            accessibilityLabel="Peek under veiled shell"
            hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
            onPressIn={e => { e?.stopPropagation?.(); }}
            onPress={e => { e?.stopPropagation?.(); onPeekShell(cardId); }}
            style={styles.shellPeekPill}
          >
            <Icon name="lorc/third-eye" size={11} color="#4C1D4B" noShadow />
            <Text style={[styles.shellPeekText, { fontSize: scaleText(11, textScale) }]}>PEEK</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
});

const CardFireOverlay: React.FC<{ card: CardType; isPaused: boolean; onBurnComplete?: (card: CardType) => void }> = memo(
  function CardFireOverlay({ card, isPaused, onBurnComplete }) {
    const handleBurnComplete = useCallback(() => { onBurnComplete?.(card); }, [onBurnComplete, card]);
    const burnProgress = useBurnTimer({ isOnFire: card.onFire ?? false, fireStartTime: card.fireStartTime, isPaused, onComplete: handleBurnComplete });
    const fireOverlayStyle = useAnimatedStyle(() => ({ opacity: burnProgress.value * 0.3 }));
    return <Animated.View testID="card-fire-overlay" style={[styles.fireOverlay, fireOverlayStyle]} pointerEvents="none" />;
  }
);

/** In the top rail beside the coin, or in line inside the single rail of a short card. */
const holoPlace = (layout: CardBadgeLayout, left: number): ViewStyle => (layout.compact
  ? { position: 'relative', minWidth: layout.railH, minHeight: 0, height: layout.railH, paddingHorizontal: 0 }
  : { top: layout.railTop, left, minWidth: layout.railH, minHeight: 0, height: layout.railH });

/** `word` false: the sparkle alone, when the card has no room for the word. */
const CardHoloBadge: React.FC<{ allowPressMotion: boolean; textScale?: number; layout: CardBadgeLayout; word: boolean; left: number }> = memo(function CardHoloBadge({ allowPressMotion, textScale = 1, layout, word, left }) {
  const holoPop = useSharedValue(1);
  useEffect(() => {
    if (!allowPressMotion) { cancelAnimation(holoPop); holoPop.value = 1; return; }
    holoPop.value = 0.82;
    holoPop.value = withSequence(
      withTiming(SCALE.pop, { duration: Math.round(MS.feedback * 0.6), easing: EASE.enter }),
      withTiming(1, { duration: Math.round(MS.feedback * 0.6), easing: EASE.ui }),
    );
    return () => cancelAnimation(holoPop);
  }, [allowPressMotion, holoPop]);
  const holoBadgeStyle = useAnimatedStyle(() => ({ transform: [{ scale: holoPop.value }] }));
  return (
    <Animated.View testID="card-holo-badge" style={[styles.badge, styles.holoBadge, holoPlace(layout, left), holoBadgeStyle]} pointerEvents="none">
      <Icon name="delapouite/sparkles" size={word ? 10 : 12} color="#FFFFFF" noShadow />
      {word && <Text style={[styles.holoBadgeText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>HOLO</Text>}
    </Animated.View>
  );
});

const CardPointerTiltWrap: React.FC<{ disabled: boolean; children: React.ReactNode }> = ({ disabled, children }) => {
  const pointerTilt = usePointerTilt({ maxDeg: 3.5, liftPx: 1.5, disabled });
  return (
    <Animated.View {...(pointerTilt.pointerHandlers as Record<string, unknown>)}
      style={[styles.pressRoot, pointerTilt.enabled ? pointerTilt.tiltStyle : undefined]}>
      {children}
    </Animated.View>
  );
};

// ─── Shared Card Face & Shape Helpers (Zero-Hook, Reused by Card & StaticCardFace) ──

const buildCardstockBaseStyle = (background?: Background) => {
  const stockBorder = background ? CARD_STOCK_BORDER[background] : undefined;
  const isWhiteStock = !background || background === 'white';
  return [
    styles.card,
    {
      backgroundColor: isWhiteStock ? '#F9F4E8' : getCardStockBackground(background),
      borderTopColor: isWhiteStock ? '#CBB594' : stockBorder ?? '#CBB594',
      borderLeftColor: isWhiteStock ? '#C0A786' : stockBorder ?? '#C0A786',
      borderRightColor: isWhiteStock ? '#C0A786' : stockBorder ?? '#C0A786',
      borderBottomColor: isWhiteStock ? '#AD916D' : background === 'beige' ? '#587BA6' : '#221912',
    },
    stockBorder && { borderColor: stockBorder },
  ];
};

const getSpaciousShapeStyle = (isSpaciousSingle: boolean, shape: CardType['shape']) =>
  !isSpaciousSingle ? null
    : shape === 'squiggle' ? styles.shapeContainerSpaciousBolt
      : shape === 'oval' ? styles.shapeContainerSpaciousCircle
        : styles.shapeContainerSpaciousSingle;

const CardTopLeftBadges: React.FC<{
  cbColorCode: string; cbShapeColor: string; background?: Background;
  showBgMicroTag: boolean; bgMeta: ReturnType<typeof cardBgPatternMeta>;
  bonusMoney?: number; hasCoinBadge: boolean; withTestIds?: boolean; textScale?: number; layout: CardBadgeLayout; coinIcon?: boolean;
}> = ({ cbColorCode, cbShapeColor, background, showBgMicroTag, bgMeta, bonusMoney, hasCoinBadge, withTestIds, textScale = 1, layout, coinIcon = true }) => (
  <View testID={withTestIds ? 'card-top-left-row' : undefined} pointerEvents="none"
    style={[styles.topLeftRow, layout.compact ? styles.topLeftInRail : { top: layout.railTop }]}>
    {!!cbColorCode && (
      <View testID={withTestIds ? 'card-colorblind-badge' : undefined} style={[styles.colorblindBadge, { minHeight: 0, height: layout.railH }, {
        backgroundColor: background === 'charcoal' ? 'rgba(18, 18, 18, 0.92)' : 'rgba(255, 255, 255, 0.96)',
        borderColor: cbShapeColor,
      }]}>
        <Text style={[styles.colorblindBadgeText, { color: cbShapeColor, fontSize: scaleText(11, textScale) }]}>{cbColorCode}</Text>
      </View>
    )}
    {showBgMicroTag && (
      <View testID={withTestIds ? 'card-bg-code-badge' : undefined}
        style={[styles.bgCodeBadge, { minHeight: 0, height: layout.railH }, { backgroundColor: bgMeta.badgeBg, borderColor: bgMeta.badgeBorder }]}>
        <Text style={[styles.bgCodeBadgeText, { color: bgMeta.badgeText, fontSize: scaleText(11, textScale) }]}>{bgMeta.code}</Text>
      </View>
    )}
    {hasCoinBadge && (
      <View testID={withTestIds ? 'card-coin-badge' : undefined} style={[styles.coinBadge, { minHeight: 0, height: layout.railH }]}>
        {coinIcon && <CoinIcon size={10} />}
        <Text style={[styles.coinBadgeText, { fontSize: scaleText(11, textScale) }]}>+{formatCoins(bonusMoney ?? 0)}</Text>
      </View>
    )}
  </View>
);

const CardSurfaceLayers: React.FC<{
  card: CardType; faceVisible: boolean; showBgMicroTag: boolean;
  bgMeta: ReturnType<typeof cardBgPatternMeta>; cairnTier: number;
  hintWash?: boolean; withRimTestId?: boolean;
}> = ({ card, faceVisible, showBgMicroTag, bgMeta, cairnTier, hintWash, withRimTestId }) => {
  if (!faceVisible) return null;
  const isWhiteStock = !card.background || card.background === 'white';
  return (
    <>
      {!card.holo && (
        <PaperTextureLayer tone="cream"
          opacity={isWhiteStock ? (hintWash ? 0.24 : 0.42) : card.background === 'beige' ? 0.16 : 0.07}
          blendMode={hintWash ? 'multiply' : 'normal'} borderRadius={RADIUS.module - 2} />
      )}
      {card.background !== 'charcoal' && (
        <CardstockRim tone="light" borderRadius={RADIUS.module - 3} testID={withRimTestId ? 'card-paper-rim' : undefined} />
      )}
      {card.background === 'beige' && <MistPerimeterPattern />}
      {showBgMicroTag && bgMeta.pattern !== 'none' && <ColorblindBgCornerPattern pattern={bgMeta.pattern} />}
      {!!card.holo && <HoloPrismSheen darkStock={card.background === 'charcoal'} />}
      {cairnTier > 0 && <CairnStoneOverlay tier={cairnTier as 1 | 2 | 3 | 4} />}
    </>
  );
};

const markChipMeta = (flavor: MarkFlavor, card: CardType, markCount: number): { icon: IconName; label?: string } => {
  const multi = markCount > 1 ? `×${markCount}` : undefined;
  switch (flavor) {
    case 'pinata': { const b = `+${Math.round(card.bounty ?? 0)}`; return { icon: 'delapouite/pinata', label: multi ? `${b} · ${multi}` : b }; }
    case 'chest': { const b = `+${Math.round(card.chest ?? 0)}`; return { icon: 'delapouite/mimic-chest', label: multi ? `${b} · ${multi}` : b }; }
    case 'hot': return { icon: 'delapouite/potato', label: multi };
    case 'wanted': return { icon: 'delapouite/wanted-reward', label: multi };
    case 'doubler': return { icon: 'lorc/cursed-star', label: markCount > 1 ? `×${TRICK_RULES.curseMultiplier} · ${markCount}` : `×${TRICK_RULES.curseMultiplier}` };
    default: return { icon: 'lorc/archery-target', label: multi };
  }
};

// ─── Consolidated Die-Cut Construction Paper Shapes SVG ─────────────────────

const SHAPE_CELL_W = CARD_SVG_WIDTH + 0.9;
const SHAPE_CELL_H = CARD_SVG_HEIGHT + 1.3;
const SHAPE_VIEWBOX = `0.1 0.1 ${SHAPE_CELL_W} ${SHAPE_CELL_H}`;
const SHAPES_VIEWBOX_W = Math.round((SHAPE_CELL_W / 0.322) * 100) / 100;
const round2 = (n: number) => Math.round(n * 100) / 100;
const SHAPE_SLOT_X: Record<1 | 2 | 3, readonly number[]> = {
  1: [round2((SHAPES_VIEWBOX_W - SHAPE_CELL_W) / 2)],
  2: [round2((SHAPES_VIEWBOX_W - SHAPE_CELL_W * 2) / 3), round2(((SHAPES_VIEWBOX_W - SHAPE_CELL_W * 2) / 3) * 2 + SHAPE_CELL_W)],
  3: [
    round2((SHAPES_VIEWBOX_W - SHAPE_CELL_W * 3) / 4),
    round2((SHAPES_VIEWBOX_W - SHAPE_CELL_W) / 2),
    round2(SHAPES_VIEWBOX_W - (SHAPES_VIEWBOX_W - SHAPE_CELL_W * 3) / 4 - SHAPE_CELL_W),
  ],
};

const POLY_SHAPES = {
  diamond: { points: CARD_SHAPE_GEOMETRY.trianglePoints, whisper: 'M 2.8 25.8 L 11.9 3.0', whisperW: 0.42 },
  squiggle: { points: CARD_SHAPE_GEOMETRY.boltPoints, whisper: 'M 14.4 2.8 L 2.5 20.0 M 13.0 11.9 L 21.3 9.7', whisperW: 0.4 },
} as const;

const CardShapesSvg: React.FC<{
  shape: CardType['shape']; color: string; number: CardType['number'];
  shading: string; background?: Background; patternUid: string; singleCell?: boolean; tight?: boolean;
}> = memo(function CardShapesSvg({ shape, color, number, shading, background, patternUid, singleCell = false, tight = false }) {
  const count = (number === 1 || number === 2 || number === 3 ? number : 1) as 1 | 2 | 3;
  const strokeColor = getCardShapeColor(color, background);
  const dark = background === 'charcoal';
  const contactShadow = dark ? 'rgba(0, 0, 0, 0.44)' : 'rgba(54, 36, 18, 0.22)';
  const ambientShadow = dark ? 'rgba(0, 0, 0, 0.22)' : 'rgba(54, 36, 18, 0.09)';
  const edgeWhisper = dark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 253, 245, 0.28)';
  const patternId = `stripes-${shape}-${color}-${background || 'white'}-${patternUid}`;
  const fill = shading === 'solid' ? strokeColor : shading === 'striped' ? `url(#${patternId})` : 'transparent';
  const isSolid = shading === 'solid';
  const slots = singleCell ? [0] : SHAPE_SLOT_X[count];
  const { cx, cy, r } = CARD_SHAPE_GEOMETRY.circle;
  const circleR = isSolid ? r + CARD_STROKE_WIDTH * 0.45 : r;
  const poly = shape === 'diamond' || shape === 'squiggle' ? POLY_SHAPES[shape] : null;

  return (
    <Svg width="100%" height={singleCell || tight ? '100%' : '86%'}
      viewBox={singleCell ? SHAPE_VIEWBOX : `0 0.1 ${SHAPES_VIEWBOX_W} ${SHAPE_CELL_H}`}
      preserveAspectRatio="xMidYMid meet">
      {shading === 'striped' && (
        <Defs>
          <Pattern id={patternId} patternUnits="userSpaceOnUse" width={CARD_STRIPE_PITCH} height={CARD_STRIPE_PITCH} patternTransform="rotate(45)">
            <Rect x="0" y="0" width={CARD_STRIPE_PITCH} height={CARD_STRIPE_PITCH / 2} fill={strokeColor} />
          </Pattern>
        </Defs>
      )}
      {shape === 'oval'
        ? slots.map((dx, i) => (
            <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
              <Circle cx={cx + 1.15} cy={cy + 1.95} r={circleR} stroke={isSolid ? 'none' : ambientShadow} strokeWidth={isSolid ? 0 : CARD_STROKE_WIDTH + 0.6} fill={isSolid ? ambientShadow : 'none'} />
              <Circle cx={cx + 0.65} cy={cy + 1.15} r={circleR} stroke={isSolid ? 'none' : contactShadow} strokeWidth={isSolid ? 0 : CARD_STROKE_WIDTH} fill={isSolid ? contactShadow : 'none'} />
              <Circle cx={cx} cy={cy} r={circleR} stroke={isSolid ? 'none' : strokeColor} strokeWidth={isSolid ? 0 : CARD_STROKE_WIDTH} fill={fill} />
              {isSolid && <Path d="M 4.6 10.6 A 9.6 9.6 0 0 1 16.6 6.4" fill="none" stroke={edgeWhisper} strokeWidth={0.42} strokeLinecap="round" />}
            </G>
          ))
        : poly
          ? slots.map((dx, i) => (
              <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
                <Polygon points={poly.points} transform="translate(1.15, 1.95)" stroke={ambientShadow} strokeWidth={isSolid ? CARD_STROKE_WIDTH * 0.7 : CARD_STROKE_WIDTH + 0.6} strokeLinejoin="round" strokeLinecap="round" fill={isSolid ? ambientShadow : 'none'} />
                <Polygon points={poly.points} transform="translate(0.65, 1.15)" stroke={contactShadow} strokeWidth={isSolid ? CARD_STROKE_WIDTH * 0.55 : CARD_STROKE_WIDTH} strokeLinejoin="round" strokeLinecap="round" fill={isSolid ? contactShadow : 'none'} />
                <Polygon points={poly.points} stroke={strokeColor} strokeWidth={isSolid ? CARD_STROKE_WIDTH * 0.55 : CARD_STROKE_WIDTH} strokeLinejoin="round" strokeLinecap="round" fill={fill} />
                {isSolid && <Path d={poly.whisper} fill="none" stroke={edgeWhisper} strokeWidth={poly.whisperW} strokeLinecap="round" />}
              </G>
            ))
          : null}
    </Svg>
  );
});

// ─── Main Interactive Card Component ────────────────────────────────────────

interface CardProps {
  card: CardType;
  onClick: (card: CardType) => void;
  disabled?: boolean;
  onBurnComplete?: (card: CardType) => void;
  isPaused?: boolean;
  isConnected?: boolean;
  elapsedMs?: number;
  potatoAtMs?: number;
  mirrorSlot?: boolean;
  tightropeSlot?: boolean;
  showBackgroundCode?: boolean;
  bounty?: BountyState | null;
  isWanted?: boolean;
  effects?: boolean;
  allowLockedCurseMatch?: boolean;
  emberWhiteHotMs?: number;
  onPeekShell?: (cardId: string) => void;
  hideSelectionCheck?: boolean;
  selectionOrder?: number;
  spaciousSingle?: boolean;
  selected?: boolean;
  isHint?: boolean;
  isSnareSafeTarget?: boolean;
  showBombDefuseHint?: boolean;
}

interface PrioritizedChip { key: string; priority: number; summary: string; width: number; node: React.ReactNode; }

const Card: React.FC<CardProps> = ({
  card, onClick, disabled = false, onBurnComplete, isPaused = false, isConnected = false,
  elapsedMs, potatoAtMs, mirrorSlot, tightropeSlot, showBackgroundCode, bounty, isWanted,
  effects = true, allowLockedCurseMatch = false, emberWhiteHotMs, onPeekShell,
  hideSelectionCheck = false, selectionOrder, spaciousSingle = false,
  selected: selectedProp, isHint: isHintProp, isSnareSafeTarget, showBombDefuseHint,
}) => {
  recordComponentRender('Card', 360);
  const { shape, color, number, shading, isDud, isFaceDown, hasCountdown, countdownTimer, hasBomb, bombTimer } = card;
  const selected = selectedProp ?? card.selected;
  const isHint = isHintProp ?? card.isHint;
  const shapeUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const textScale = useTextScale();
  const scaled11 = scaleText(11, textScale);

  const [msCountdownCardId, setMsCountdownCardId] = useState<string | null>(null);
  const [msBombCardId, setMsBombCardId] = useState<string | null>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const overflowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setOverflowOpen(false);
    if (overflowTimerRef.current) { clearTimeout(overflowTimerRef.current); overflowTimerRef.current = null; }
  }, [card.id]);
  useEffect(() => () => { if (overflowTimerRef.current) clearTimeout(overflowTimerRef.current); }, []);
  useEffect(() => {
    if (hasCountdown && countdownTimer !== undefined && countdownTimer > 120) setMsCountdownCardId(card.id);
    else if (!hasCountdown) setMsCountdownCardId(prev => (prev === card.id ? null : prev));
  }, [hasCountdown, countdownTimer, card.id]);
  useEffect(() => {
    if (hasBomb && bombTimer !== undefined && bombTimer > 120) setMsBombCardId(card.id);
    else if (!hasBomb) setMsBombCardId(prev => (prev === card.id ? null : prev));
  }, [hasBomb, bombTimer, card.id]);

  const boardOverlay = useContext(CardBoardContext);
  const colorblind = useColorblind();
  const reducedMotion = useReducedMotion();

  const isUnselectable = !isCardSelectable(card, allowLockedCurseMatch);
  const isClickDisabled = disabled || isUnselectable;
  const isMirrorSlot = (mirrorSlot ?? boardOverlay.mirrorCardIds?.has(card.id) ?? false) && !isDud && !isFaceDown;
  const isTightropeSlot = (tightropeSlot ?? boardOverlay.tightropeCardIds?.has(card.id) ?? false) && !isDud && !isFaceDown;
  const isBingoStamped = Boolean(boardOverlay.bingoStampedCardIds?.has(card.id)) && !isDud && !isFaceDown;
  const isPendulumTarget = Boolean(boardOverlay.pendulumTargetCardIds?.has(card.id)) && !isDud && !isFaceDown;
  const isGiantCard = Boolean(card.isGiant) && !isDud && !isFaceDown;
  const isGoldenEgg = Boolean(card.goldenEgg) && !isDud && !isFaceDown;
  const keystoneCount = !isDud && !isFaceDown ? (card.keystoneCount ?? 0) : 0;
  const resolvedPotatoAtMs = potatoAtMs !== undefined ? potatoAtMs : boardOverlay.potatoAtMs;
  const resolvedBounty = bounty !== undefined ? bounty : boardOverlay.bounty;
  const resolvedWhiteHotMs = emberWhiteHotMs ?? boardOverlay.emberWhiteHotMs ?? 2000;
  const resolvedOnPeekShell = onPeekShell ?? boardOverlay.onPeekShell;

  const cairnTier = !isDud && !isFaceDown ? (card.cairnTier ?? 0) : 0;
  const isLiveEmber = !isDud && !isFaceDown && (card.emberUntil !== undefined || (card.emberSetsLeft ?? 0) > 0);
  const isAshDud = Boolean(isDud && (card.ashSetsLeft !== undefined || card.ashUntil !== undefined));
  const isVeiled = Boolean(!isDud && !isFaceDown && card.veiled);
  const isShellPreview = Boolean(!isDud && !isFaceDown && !card.veiled && card.veiledFlashUntilMs !== undefined);

  const baseMarkFlavor = primaryMarkFlavor(card, resolvedBounty);
  const markFlavor: MarkFlavor | null =
    isWanted === true && (baseMarkFlavor === null || baseMarkFlavor === 'mark' || baseMarkFlavor === 'doubler') ? 'wanted'
      : isWanted === false && baseMarkFlavor === 'wanted'
        ? (card.doubler ? 'doubler' : (card.marked || (card.marks ?? 0) > 0) ? 'mark' : null)
        : baseMarkFlavor;
  const wantedByBounty = isCardWanted(card, resolvedBounty);
  const totalMarkCount = Math.max(0, Math.min(MAX_CARD_MARKS,
    cardMarkCount(card, resolvedBounty) + (isWanted === true && !wantedByBounty ? 1 : isWanted === false && wantedByBounty ? -1 : 0)));
  const isSticky = isCardSticky(card);
  const bgAttrActive = showBackgroundCode ?? boardOverlay.backgroundAttributeActive ?? (card.background === 'beige' || card.background === 'charcoal');

  const finePointer = isFinePointerWeb();
  const [isHovered, setIsHovered] = useState(false);

  // Frame-1 tactile press + monotonic press-cycle token to eliminate trailing double-fire
  const pressScale = useSharedValue(1);
  const allowPressMotion = effects && !reducedMotion;
  const pressCycleRef = useRef(0);
  const handledCycleRef = useRef(0);
  const pressOutAtRef = useRef<number | null>(null);

  useEffect(() => { pressCycleRef.current = 0; handledCycleRef.current = 0; pressOutAtRef.current = null; }, [card.id]);
  useEffect(() => {
    if (!allowPressMotion) { cancelAnimation(pressScale); pressScale.value = 1; }
    return () => cancelAnimation(pressScale);
  }, [allowPressMotion, pressScale]);

  const handlePressIn = useCallback(() => {
    if (isClickDisabled) return;
    const cycle = ++pressCycleRef.current;
    pressOutAtRef.current = null;
    void selectionHaptic();
    if (allowPressMotion) pressScale.value = withTiming(SCALE.press, { duration: BTN_PRESS.downMs, easing: EASE.enter });
    handledCycleRef.current = cycle;
    onClick(card);
  }, [isClickDisabled, allowPressMotion, pressScale, onClick, card]);

  const handlePressOut = useCallback(() => {
    if (handledCycleRef.current > 0 && handledCycleRef.current === pressCycleRef.current) pressOutAtRef.current = Date.now();
    if (allowPressMotion) pressScale.value = withTiming(1, { duration: BTN_PRESS.upMs, easing: EASE.ui });
  }, [allowPressMotion, pressScale]);

  const handlePress = useCallback(() => {
    const activeCycle = pressCycleRef.current;
    if (activeCycle > 0 && handledCycleRef.current === activeCycle) {
      const outAt = pressOutAtRef.current;
      const isStaleCancelledTouch = outAt !== null && Date.now() - outAt > 1000;
      handledCycleRef.current = 0;
      pressOutAtRef.current = null;
      if (!isStaleCancelledTouch) return;
    }
    if (!isClickDisabled) onClick(card);
  }, [isClickDisabled, onClick, card]);

  // 3D rotateY cardstock flip when transitioning into/out of `isFaceDown`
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
    if (flipMidTimerRef.current) { clearTimeout(flipMidTimerRef.current); flipMidTimerRef.current = null; }
    if (prev.cardId !== card.id) {
      cancelAnimation(flipDeg); cancelAnimation(flipSheen); cancelAnimation(flipFade);
      flipDeg.value = 0; flipSheen.value = 0; flipFade.value = 1;
      setDisplayFaceDown(actualFaceDown);
      return;
    }
    if (prev.faceDown === actualFaceDown) return;
    cancelAnimation(flipDeg); cancelAnimation(flipSheen); cancelAnimation(flipFade);
    if (!allowPressMotion) {
      flipDeg.value = 0; flipSheen.value = 0; setDisplayFaceDown(actualFaceDown);
      flipFade.value = 0.62;
      flipFade.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
      return;
    }
    flipFade.value = 1; flipDeg.value = 0; flipSheen.value = 0;
    flipDeg.value = withTiming(90, { duration: 115, easing: EASE.enter });
    flipSheen.value = withTiming(0.32, { duration: 115, easing: EASE.enter });
    flipMidTimerRef.current = setTimeout(() => {
      flipMidTimerRef.current = null;
      setDisplayFaceDown(actualFaceDown);
      flipDeg.value = -90;
      flipDeg.value = withTiming(0, { duration: 130, easing: EASE.enterSoft });
      flipSheen.value = withTiming(0, { duration: 130, easing: EASE.exitSoft });
    }, 115);
    return () => { if (flipMidTimerRef.current) { clearTimeout(flipMidTimerRef.current); flipMidTimerRef.current = null; } };
  }, [card.id, actualFaceDown, allowPressMotion, flipDeg, flipSheen, flipFade]);

  useEffect(() => () => {
    if (flipMidTimerRef.current) { clearTimeout(flipMidTimerRef.current); flipMidTimerRef.current = null; }
    cancelAnimation(flipDeg); cancelAnimation(flipSheen); cancelAnimation(flipFade);
  }, [flipDeg, flipSheen, flipFade]);

  const pressAnimStyle = useAnimatedStyle(() => ({
    opacity: flipFade.value,
    transform: [{ perspective: 700 }, { rotateY: `${flipDeg.value}deg` }, { scale: pressScale.value * (1 + flipSheen.value * 0.14) }],
  }));
  const flipSheenStyle = useAnimatedStyle(() => ({ opacity: flipSheen.value }));

  const handleHoverIn = useCallback(() => { if (finePointer && !selected && !disabled && !isUnselectable) setIsHovered(true); }, [finePointer, selected, disabled, isUnselectable]);
  const handleHoverOut = useCallback(() => { setIsHovered(prev => (prev ? false : prev)); }, []);

  const visible = !isDud && !displayFaceDown;
  const isVeiledHidden = isVeiled && card.veiledFlashUntilMs === undefined;
  const faceVisible = visible && !isVeiledHidden;
  const isDeadly = visible && isDeadlyCard(card);
  const isSafeTarget = (isSnareSafeTarget ?? boardOverlay.snareTargetCardIds?.has(card.id) ?? false) && visible && !card.snare;
  const resolvedBombIntro = Boolean(showBombDefuseHint ?? boardOverlay.showBombDefuseHint);
  const bombDisplaySec = hasBomb ? Math.max(0, (bombTimer ?? 10) > 120 || msBombCardId === card.id ? (bombTimer ?? 10) / 1000 : (bombTimer ?? 10)) : null;
  const countdownDisplaySec = hasCountdown && countdownTimer !== undefined
    ? Math.max(0, countdownTimer > 120 || msCountdownCardId === card.id ? countdownTimer / 1000 : countdownTimer)
    : null;
  const minBombSec = Math.min(bombDisplaySec ?? Infinity, countdownDisplaySec ?? Infinity);
  const hasTimedBomb = bombDisplaySec !== null || countdownDisplaySec !== null;
  const showBombCueBadge = faceVisible && hasTimedBomb && !card.snare && (resolvedBombIntro || minBombSec <= 10);
  const hasBuffStitch = faceVisible && !selected && !isDeadly && !isSafeTarget && Boolean((card.bonusPoints ?? 0) > 0 || markFlavor || (card.bonusMoney && card.bonusMoney > 0) || card.holo);
  const cbColorCode = colorblind && faceVisible && !card.isWild ? cardColorCode(color, true) : '';
  const cbShapeColor = cardColorHex(color, card.background, true);
  const bgMeta = cardBgPatternMeta(card.background, colorblind);
  const showBgMicroTag = colorblind && faceVisible && bgAttrActive;
  const hasCoinBadge = !!card.bonusMoney && card.bonusMoney > 0 && visible;
  const hasTopLeftBadges = Boolean(cbColorCode || showBgMicroTag || hasCoinBadge);
  const hasTopCenterBadges = Boolean(
    isMirrorSlot || isTightropeSlot || isGiantCard || keystoneCount > 0 || (cairnTier > 0 && faceVisible) || (isShellPreview && faceVisible)
    || (Boolean(card.snare) && faceVisible) || (isSafeTarget && faceVisible) || showBombCueBadge
  );

  const isSpaciousSingle = spaciousSingle && number === 1;
  const hasBottomCardChips = faceVisible && Boolean(
    (card.bonusPoints ?? 0) > 0 || markFlavor || isSticky || hasBomb || hasCountdown ||
    card.fuseAt !== undefined || card.thornAt !== undefined || card.cursedUntil !== undefined ||
    isLiveEmber || card.snare || (card.frozen ?? 0) > 0 || card.onFire || (card.rust ?? 0) > 0 ||
    card.shackle || card.twinOf || selected
  );

  const cell = useCardCell();
  const cellScale = isGiantCard ? 2 : 1;
  const badges = cardBadgeLayout({
    cellW: cell ? cell.w * cellScale : undefined, cellH: cell ? cell.h * cellScale : undefined, textScale,
    hasTopCenter: hasTopCenterBadges, hasTop: hasTopLeftBadges || (Boolean(card.holo) && visible),
    hasBottom: hasBottomCardChips || Boolean(card.locked),
  });
  const chipH: ViewStyle = { minHeight: 0, height: badges.railH };
  const coinW = hasCoinBadge ? badgeWidth(`+${formatCoins(card.bonusMoney ?? 0)}`, { textScale, icon: 10, pad: 5 }) : 0;
  const topLeftW = coinW + (cbColorCode ? 20 : 0) + (showBgMicroTag ? 20 : 0);
  const powerW = (card.bonusPoints ?? 0) > 0 ? badgeWidth(`+${card.bonusPoints}`, { textScale, pad: 7 }) : 0;

  const useStockSafeMarkers = bgAttrActive;

  const cardStyle = [
    ...buildCardstockBaseStyle(card.background),
    ...(isDud ? [isAshDud ? styles.ashDudCard : styles.dudCard]
      : displayFaceDown ? [styles.faceDownCard]
      : [
          isVeiledHidden && styles.veiledShellCard,
          card.holo && (!card.background || card.background === 'white') && !isHint && !useStockSafeMarkers && styles.holoLightBg,
          selected && styles.selected,
          isHint && !selected && !useStockSafeMarkers && (card.background === 'charcoal' ? styles.hintDark : styles.hint),
          (disabled || isUnselectable) && styles.disabled,
        ]),
  ];

  const handleToggleOverflow = useCallback(() => {
    setOverflowOpen(prev => {
      const next = !prev;
      if (overflowTimerRef.current) clearTimeout(overflowTimerRef.current);
      overflowTimerRef.current = next ? setTimeout(() => { overflowTimerRef.current = null; setOverflowOpen(false); }, 2600) : null;
      return next;
    });
  }, []);

  const topLeftBadges = (coinIcon: boolean) => hasTopLeftBadges ? (
    <CardTopLeftBadges cbColorCode={cbColorCode} cbShapeColor={cbShapeColor} background={card.background} layout={badges} coinIcon={coinIcon}
      showBgMicroTag={showBgMicroTag} bgMeta={bgMeta} bonusMoney={card.bonusMoney} hasCoinBadge={hasCoinBadge} withTestIds textScale={textScale} />
  ) : null;
  const holoBadge = card.holo && visible ? (
    <CardHoloBadge allowPressMotion={allowPressMotion} textScale={textScale} layout={badges}
      word={!badges.compact && topLeftW === 0} left={RAIL_EDGE + (topLeftW ? topLeftW + BADGE_GAP : 0)} />
  ) : null;

  const renderBottomLeftTray = () => {
    if (!visible) return null;
    const chips: PrioritizedChip[] = [];
    const pushTimer = (key: string, priority: number, summary: string, testID: string, icon: IconName, sec: number, isBomb = false) => {
      const urgent = sec <= 10;
      chips.push({
        key, priority, summary, width: badgeWidth(`${Math.ceil(sec)}s`, { textScale, icon: 16 }),
        node: (
          <View key={key} testID={testID} pointerEvents="none" style={[styles.timerOverlay, chipH, isBomb && styles.bombOverlay, urgent && styles.timerOverlayUrgent]}>
            <Icon name={icon} size={16} color={urgent ? COLORS.canvasWhite : isBomb ? COLORS.redSurface : COLORS.slateCharcoal} noShadow />
            <Text style={[styles.timerText, { fontSize: scaled11 }, urgent && styles.timerTextUrgent]}>{Math.ceil(sec)}s</Text>
          </View>
        ),
      });
    };
    const pushIconChip = (key: string, priority: number, summary: string, icon: IconName, iconColor: string, opts?: { rotate?: string; label?: string; testID?: string; size?: number; style?: ViewStyle }) => {
      chips.push({
        key, priority, summary, width: badgeWidth(opts?.label ?? '', { textScale, icon: opts?.size ?? CARD_HAZARD_ICON_SIZE }),
        node: (
          <View key={key} testID={opts?.testID} pointerEvents="none" style={[styles.stateIndicator, opts?.style, chipH]}>
            <View style={opts?.rotate ? { transform: [{ rotate: opts.rotate }] } : undefined}>
              <Icon name={icon} size={opts?.size ?? CARD_HAZARD_ICON_SIZE} color={iconColor} noShadow />
            </View>
            {opts?.label && <Text style={[styles.stateIndicatorLabel, { color: iconColor, fontSize: scaled11 }]}>{opts.label}</Text>}
          </View>
        ),
      });
    };

    if (bombDisplaySec !== null) {
      pushTimer('bomb', 10, `Bomb ${Math.ceil(bombDisplaySec)}s`, 'card-timer-bomb', 'lorc/time-bomb', bombDisplaySec, true);
    }
    if (countdownDisplaySec !== null) {
      pushTimer('countdown', 11, `Countdown ${Math.ceil(countdownDisplaySec)}s`, 'card-timer-countdown', 'lorc/time-bomb', countdownDisplaySec, true);
    }
    if (card.fuseAt !== undefined) {
      chips.push({ key: 'fuse', priority: 12, summary: 'Fuse', width: badgeWidth('00s', { textScale, icon: 14 }), node: <GambleTimerBadge height={badges.railH} key="fuse" kind="fuse" icon="delapouite/time-dynamite" targetMs={card.fuseAt} elapsedMsOverride={elapsedMs} hot={!!card.fuseHot} textScale={textScale} normalColor="#374151" normalBg="#F3F4F6" normalBorder="#4B5563" /> });
    }
    if (isLiveEmber) {
      chips.push({ key: 'ember', priority: 12.5, summary: 'Ember', width: badgeWidth('00s', { textScale, icon: 14 }), node: <EmberTimerBadge height={badges.railH} key="ember" emberUntil={card.emberUntil} emberSetsLeft={card.emberSetsLeft} elapsedMsOverride={elapsedMs} whiteHotMs={resolvedWhiteHotMs} textScale={textScale} /> });
    }
    if (card.thornAt !== undefined) {
      chips.push({ key: 'thorn', priority: 13, summary: 'Thorn', width: badgeWidth('00s', { textScale, icon: 14 }), node: <GambleTimerBadge height={badges.railH} key="thorn" kind="thorn" icon="lorc/thorny-vine" targetMs={card.thornAt} elapsedMsOverride={elapsedMs} urgentAtSec={5} textScale={textScale} normalColor="#14532D" normalBg="#DCFCE7" normalBorder="#15803D" /> });
    }
    const hasHotTimer = Boolean(card.hot && resolvedPotatoAtMs !== undefined && resolvedPotatoAtMs > 0);
    if (hasHotTimer) {
      chips.push({ key: 'potato-timer', priority: 14, summary: 'Hot Potato', width: badgeWidth('00s', { textScale, icon: 14 }), node: <GambleTimerBadge height={badges.railH} key="potato-timer" kind="potato" icon="delapouite/potato" targetMs={resolvedPotatoAtMs!} elapsedMsOverride={elapsedMs} urgentAtSec={2} textScale={textScale} normalColor="#FFFFFF" normalBg={COLORS.redSurface} normalBorder="#991B1B" /> });
    }
    if (card.cursedUntil !== undefined) {
      chips.push({ key: 'curse', priority: 15, summary: 'Cursed', width: badgeWidth('00s', { textScale, icon: 14 }), node: <GambleTimerBadge height={badges.railH} key="curse" kind="curse" icon="lorc/cursed-star" targetMs={card.cursedUntil} elapsedMsOverride={elapsedMs} textScale={textScale} normalColor="#6B21A8" normalBg="#F3E8FF" normalBorder="#7E22CE" /> });
    }
    if (card.snare) pushIconChip('snare', 20, `Snare ${card.snare}`, 'delapouite/plain-arrow', '#FFFFFF', { rotate: SNARE_ROTATION[card.snare], testID: 'card-snare-badge', size: 17, style: styles.snareArrowChip });
    const frozenTurns = typeof card.frozen === 'number' ? card.frozen : card.frozen ? 1 : 0;
    if (frozenTurns > 0) pushIconChip('frozen', 22, frozenTurns > 1 ? `Frozen ${frozenTurns}` : 'Frozen', 'lorc/ice-cube', '#0369A1', { label: `${frozenTurns}` });
    if (card.onFire) pushIconChip('fire', 23, 'On Fire', 'lorc/campfire', COLORS.redSurface);

    if (isSticky) {
      const hits = card.health ?? 1;
      chips.push({
        key: 'sticky', priority: 30, summary: hits > 1 ? `Sticky ×${hits}` : 'Sticky',
        width: badgeWidth(hits > 1 ? `×${hits}` : '', { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 6 }),
        node: (
          <View key="sticky" testID="card-sticky-badge" pointerEvents="none" style={[styles.stateIndicator, styles.stickyChip, chipH]}>
            <Icon name="delapouite/sticky-boot" size={CARD_HAZARD_ICON_SIZE} color="#78350F" noShadow />
            {hits > 1 && <Text style={[styles.stickyChipLabel, { fontSize: scaled11 }]}>{`×${hits}`}</Text>}
          </View>
        ),
      });
    }
    if ((card.rust ?? 0) > 0) pushIconChip('rust', 31, `Rust -${card.rust}`, 'delapouite/rusty-sword', '#92400E', { label: `-${card.rust}` });
    if (card.shackle) pushIconChip('shackle', 32, 'Shackled', 'lorc/crossed-chains', '#334155');

    if (markFlavor && !(markFlavor === 'hot' && hasHotTimer)) {
      const { icon, label } = markChipMeta(markFlavor, card, totalMarkCount);
      const isWarmBounty = markFlavor === 'pinata' || markFlavor === 'chest';
      const markSummary = markFlavor === 'pinata' ? 'Piñata' : markFlavor === 'chest' ? 'Chest' : markFlavor === 'wanted' ? 'Wanted' : 'Marked';
      chips.push({
        key: 'mark', priority: markFlavor === 'pinata' ? 18 : 21.5, summary: markSummary,
        width: badgeWidth(label ?? '', { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 7 }),
        node: (
          <View key="mark" testID="card-marked-badge" pointerEvents="none" style={[styles.stateIndicator, styles.markChip, isWarmBounty && styles.bountyMarkBorder, chipH]}>
            {isWarmBounty && <View pointerEvents="none" style={styles.bountyMarkInner} />}
            <View style={styles.markChipContent}>
              <Icon name={icon} size={CARD_HAZARD_ICON_SIZE} color={isWarmBounty ? '#8C4B2B' : '#FFFFFF'} noShadow />
              {label && <Text style={[isWarmBounty ? styles.bountyMarkChipLabel : styles.markChipLabel, { fontSize: scaled11 }]}>{label}</Text>}
            </View>
          </View>
        ),
      });
    }
    if (card.twinOf) pushIconChip('twin', 43, 'Twin', 'delapouite/gemini', '#6D28D9');
    if (isGoldenEgg) {
      chips.push({
        key: 'golden-egg',
        priority: 17,
        summary: 'Golden Egg',
        width: badgeWidth('EGG', { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 6 }),
        node: (
          <View key="golden-egg" testID="card-golden-egg-badge" pointerEvents="none" style={[styles.stateIndicator, styles.goldenEggChip, chipH]}>
            <Icon name="delapouite/golden-egg" size={CARD_HAZARD_ICON_SIZE} color="#854D0E" noShadow />
            <Text style={[styles.goldenEggChipText, { fontSize: scaled11 }]}>EGG</Text>
          </View>
        ),
      });
    }
    if (chips.length === 0 && !(badges.compact && (hasTopLeftBadges || holoBadge))) return null;
    chips.sort((a, b) => a.priority - b.priority);
    const powerRoom = powerW ? powerW + BADGE_GAP : 0;
    let room = badges.railW - powerRoom;
    let fold = { holo: true, coinIcon: true, pill: true };
    if (badges.compact) {
      const codesW = topLeftW - coinW;
      const holoW = holoBadge ? badges.railH : 0;
      const chipsW = chips.length === 0 ? 0 : chips.length === 1 ? Math.min(chips[0].width, PILL_W) : PILL_W;
      fold = foldRail({ railW: badges.railW, coinW, codesW, holoW, powerW, chipsW });
      const leadW = topLeftW - (coinW && !fold.coinIcon ? 12 : 0);
      room -= (leadW ? leadW + BADGE_GAP : 0) + (holoW && fold.holo ? holoW + BADGE_GAP : 0);
    }
    const shownCount = fitBadges(chips.map(c => c.width), room, MAX_VISIBLE_STATE_CHIPS);
    const shown = chips.slice(0, shownCount);
    const hidden = chips.slice(shownCount);
    const overflow = hidden.length;
    const hiddenSummary = hidden.map(c => c.summary).join(', ');
    return (
      <View style={[styles.stateIndicatorContainer, { bottom: badges.edge }]} pointerEvents="box-none">
        {overflowOpen && overflow > 0 && (
          <View testID="card-state-overflow-popover" pointerEvents="none" style={styles.overflowPopover}>
            <Text style={[styles.overflowPopoverText, { fontSize: scaled11 }]} numberOfLines={2}>
              {hidden.map(c => c.summary).join(' · ')}
            </Text>
          </View>
        )}
        {badges.compact && topLeftBadges(fold.coinIcon)}
        {badges.compact && fold.holo && holoBadge}
        {shown.map(c => c.node)}
        {overflow > 0 && fold.pill && (
          <Pressable
            testID="card-state-overflow"
            accessibilityRole="button"
            accessibilityLabel={`${overflow} more effects: ${hiddenSummary}`}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            onPressIn={e => { e?.stopPropagation?.(); }}
            onPress={e => { e?.stopPropagation?.(); handleToggleOverflow(); }}
            style={[styles.overflowPill, chipH]}
          >
            <Text style={[styles.overflowPillText, { fontSize: scaled11 }]}>+{overflow}</Text>
          </Pressable>
        )}
      </View>
    );
  };

  const baseA11yLabel = isVeiledHidden
    ? `veiled shell card${resolvedOnPeekShell ? ', tap to select or hold to peek' : ', tap to select'}`
    : `${number} ${cardColorLabel(color, colorblind)} ${shading} ${formatShapeName(shape).toLowerCase()}${card.background ? ` on ${bgMeta.a11yLabel}` : ''}`;

  const shapeBody = (
    <View nativeID="card-shapes" style={[styles.shapesContainer, { paddingTop: badges.reserveTop, paddingBottom: badges.reserveBottom }]}>
      {card.isWild ? (
        <View testID="card-wild" style={styles.wildContent}>
          <Icon name="delapouite/card-joker" size={30} color="#4C1D95" noShadow />
          <Text style={[styles.wildText, { fontSize: scaled11 }]}>WILD</Text>
        </View>
      ) : isSpaciousSingle ? (
        <View style={[styles.shapeContainer, getSpaciousShapeStyle(true, shape), badges.reserveBottom > 0 && styles.shapeContainerTight]}>
          <CardShapesSvg shape={shape} color={color} number={1} shading={shading} background={card.background} patternUid={shapeUid} singleCell />
        </View>
      ) : (
        <CardShapesSvg shape={shape} color={color} number={number} shading={shading} background={card.background} patternUid={shapeUid} tight={badges.reserveBottom > 0} />
      )}
    </View>
  );

  const trioTapLabel = boardOverlay.trioTapLabels && selectionOrder && selectionOrder >= 1 && selectionOrder <= 3
    ? boardOverlay.trioTapLabels[selectionOrder - 1]
    : null;
  const isTrioThird = trioTapLabel !== null && selectionOrder === 3;

  const frozenTurnsA11y = typeof card.frozen === 'number' ? card.frozen : card.frozen ? 1 : 0;
  const hazardA11y = visible
    ? `${bombDisplaySec !== null ? `, time bomb ${Math.ceil(bombDisplaySec)} seconds` : ''}${hasCountdown ? (countdownDisplaySec !== null ? `, countdown ${Math.ceil(countdownDisplaySec)} seconds` : ', countdown') : ''}${card.cursedUntil !== undefined ? ', cursed' : ''}${card.onFire ? ', on fire' : ''}${frozenTurnsA11y > 0 ? (frozenTurnsA11y > 1 ? `, frozen ${frozenTurnsA11y}` : ', frozen') : ''}${card.thornAt !== undefined ? ', thorn' : ''}${card.fuseAt !== undefined ? ', fuse' : ''}${(card.rust ?? 0) > 0 ? `, rust minus ${card.rust}` : ''}${card.shackle ? ', shackled' : ''}${card.locked && frozenTurnsA11y === 0 && card.cursedUntil === undefined ? ', locked' : ''}`
    : '';

  const pressableCard = (
    <Pressable
      testID={CARD_TEST_ID(card)}
      accessibilityLabel={`${baseA11yLabel}${isAshDud ? ', temporary ash dud' : isDud ? ', dud' : ''}${isFaceDown ? (card.fogFlipAt !== undefined ? ', face down' : ', face down, make any match to flip') : ''}${card.holo && visible ? ', holo card, plus 4 base damage and 1.2x multiplier' : ''}${isGiantCard ? ', giant 2 by 2 card, triple damage' : ''}${isGoldenEgg ? ', fragile golden egg, avoid matching' : ''}${keystoneCount > 0 ? `, keystone crown hub in ${keystoneCount} matches` : ''}${isBingoStamped ? ', bingo stamped spot' : ''}${isPendulumTarget ? ', active pendulum half' : ''}${cairnTier > 0 ? `, cairn tier ${cairnTier}${card.cairnErosion !== undefined ? `, ${card.cairnErosion} matches before crumble` : ''}` : ''}${isLiveEmber ? ', live ember' : ''}${markFlavor && visible ? (markFlavor === 'wanted' ? `, marked, wanted${totalMarkCount > 1 ? `, ${totalMarkCount} marks` : ''}` : totalMarkCount > 1 ? `, marked, ${totalMarkCount} marks` : ', marked') : ''}${isSticky && visible ? ((card.health ?? 1) > 1 ? `, sticky ${card.health} hits` : ', sticky') : ''}${isConnected && visible ? ', linked card' : ''}${isMirrorSlot ? ', mirror slot' : ''}${isTightropeSlot ? ', on tightrope' : ''}${card.snare ? `, snare pointing ${card.snare}, do not tap` : ''}${isSafeTarget ? ', snare safe defuse target' : ''}${card.bounty ? `, bounty ${card.bounty}` : ''}${hazardA11y}`}
      accessibilityState={{ selected: Boolean(selected) }}
      style={[
        cardStyle,
        isGiantCard && styles.giantCardFrame,
        isGoldenEgg && styles.goldenEggFrame,
        isPendulumTarget && !selected && styles.pendulumTargetFrame,
        isHovered && !selected && !disabled && !isUnselectable && styles.hoveredCard,
        !isClickDisabled ? WEB_POINTER : undefined,
      ]}
      onPressIn={handlePressIn} onPressOut={handlePressOut} onPress={handlePress}
      onLongPress={isVeiled && resolvedOnPeekShell && !isClickDisabled ? () => resolvedOnPeekShell(card.id) : undefined}
      delayLongPress={260} disabled={isClickDisabled} hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
      {...(finePointer ? webHoverProps(handleHoverIn, handleHoverOut) : undefined)}
    >
      <CardSurfaceLayers card={card} faceVisible={faceVisible} showBgMicroTag={showBgMicroTag} bgMeta={bgMeta}
        cairnTier={cairnTier} hintWash={Boolean(isHint && !selected && !useStockSafeMarkers)} withRimTestId />
      {isDeadly && faceVisible && <View testID="card-deadly-border" pointerEvents="none" style={styles.deadlyInnerBorder} />}
      {Boolean(card.snare) && faceVisible && <SnareCobwebOverlay />}
      {isSafeTarget && faceVisible && <View testID="card-snare-safe-border" pointerEvents="none" style={styles.snareSafeInnerBorder} />}
      {isHint && !selected && useStockSafeMarkers && faceVisible && (
        <HintStockSafeMarker darkStock={card.background === 'charcoal'} textScale={textScale} />
      )}
      {isLiveEmber && (
        <EmberWickOverlay emberUntil={card.emberUntil} emberSetsLeft={card.emberSetsLeft} elapsedMsOverride={elapsedMs}
          whiteHotMs={resolvedWhiteHotMs} effects={effects} isPaused={isPaused} />
      )}
      {isMirrorSlot && <SlotEarTab side="left" color="#0284C7" testID="card-mirror-frame" />}
      {isTightropeSlot && <SlotEarTab side="right" color="#D97706" testID="card-tightrope-frame" />}
      {isBingoStamped && (
        <View testID="card-bingo-stamp" pointerEvents="none" style={styles.bingoStampRing}>
          <View style={styles.bingoStampCore} />
        </View>
      )}

      {!badges.compact && topLeftBadges(true)}

      {hasTopCenterBadges && (
        <View testID="card-top-center-row" style={styles.topCenterRow} pointerEvents="none">
          {isMirrorSlot && <View testID="card-slot-mirror" style={styles.mirrorSlotBadge}><Icon name="lorc/mirror-mirror" size={10} color="#0369A1" noShadow /></View>}
          {isTightropeSlot && <View testID="card-slot-tightrope" style={styles.tightropeSlotBadge}><Icon name="delapouite/tightrope" size={10} color="#92400E" noShadow /></View>}
          {isGiantCard && (
            <View testID="card-giant-badge" style={styles.giantBadge}>
              <Icon name="delapouite/giant-card" size={11} color="#78350F" noShadow />
              <Text style={[styles.giantBadgeText, { fontSize: scaled11 }]}>GIANT ×3</Text>
            </View>
          )}
          {keystoneCount > 0 && faceVisible && (
            <View testID="card-keystone-badge" style={styles.keystoneBadge}>
              <Icon name="delapouite/keystone-crown" size={11} color="#1D4ED8" noShadow />
              <Text style={[styles.keystoneBadgeText, { fontSize: scaled11 }]}>{keystoneCount}</Text>
            </View>
          )}
          {cairnTier > 0 && faceVisible && (
            <View testID="card-cairn-badge" style={[styles.cairnBadge, cairnTier >= 3 && styles.cairnBadgeCapstone]}>
              <Icon name="lorc/turtle-shell" size={10} color={cairnTier >= 3 ? '#451A03' : '#F8FAFC'} noShadow />
              <Text style={[styles.cairnBadgeText, { fontSize: scaled11 }, cairnTier >= 3 && styles.cairnBadgeTextCapstone]}>T{cairnTier}</Text>
              {(card.cairnErosion ?? 0) > 0 && (
                <View style={styles.cairnErosionPips} testID="card-cairn-erosion">
                  {Array.from({ length: Math.min(4, card.cairnErosion!) }).map((_, idx) => (
                    <View key={idx} style={[styles.cairnErosionDot, card.cairnErosion === 1 && styles.cairnErosionDotWarn, cairnTier >= 3 && styles.cairnErosionDotCapstone]} />
                  ))}
                </View>
              )}
            </View>
          )}
          {isShellPreview && faceVisible && card.veiledFlashUntilMs !== undefined && (
            <ShellFlashBadge targetMs={card.veiledFlashUntilMs} elapsedMsOverride={elapsedMs} textScale={textScale} />
          )}
          {Boolean(card.snare) && faceVisible && (
            <View testID="card-snare-warning" style={styles.snareWarningBadge}>
              <Text style={[styles.snareWarningText, { fontSize: scaled11 }]}>✕ DON&apos;T TAP</Text>
            </View>
          )}
          {isSafeTarget && faceVisible && (
            <View testID="card-snare-safe-badge" style={styles.snareSafeBadge}>
              <Text style={[styles.snareSafeBadgeText, { fontSize: scaled11 }]}>DEFUSE ✓</Text>
            </View>
          )}
          {showBombCueBadge && (
            <View testID="card-bomb-defuse-badge" style={styles.bombDefuseBadge}>
              <Icon name="lorc/checked-shield" size={10} color="#FFFFFF" noShadow />
              <Text style={[styles.bombDefuseBadgeText, { fontSize: scaled11 }]}>
                {resolvedBombIntro ? 'MATCH TO DEFUSE' : 'DEFUSE'}
              </Text>
            </View>
          )}
        </View>
      )}

      {!badges.compact && holoBadge}
      {(card.bonusPoints ?? 0) > 0 && visible && (
        <View testID="card-power-badge" style={[styles.badge, styles.powerBadge, chipH, { bottom: badges.edge }]} pointerEvents="none">
          <Text style={[styles.powerBadgeText, { fontSize: scaled11 }]}>+{card.bonusPoints}</Text>
        </View>
      )}
      {hasBuffStitch && <View testID="card-buff-stitch" pointerEvents="none" style={styles.buffStitchFrame} />}
      <Animated.View pointerEvents="none" style={[styles.flipSheenOverlay, flipSheenStyle]} />

      {isDud ? (
        isAshDud ? (
          <View testID="card-ash-dud" style={styles.ashDudContent} pointerEvents="none">
            <AshDudCracksSvg />
            <View style={styles.ashDudBadge}>
              <Icon name="lorc/stone-block" size={14} color="#E7E5E4" noShadow />
              <AshDudTimerLabel ashUntil={card.ashUntil} elapsedMsOverride={elapsedMs} textScale={textScale} />
            </View>
          </View>
        ) : <View style={styles.dudContent} />
      ) : displayFaceDown ? (
        <View style={styles.faceDownContent}>
          <View style={styles.faceDownPattern}>
            {card.fogFlipAt !== undefined ? (
              <View style={styles.fogContent}>
                <Icon name="lorc/lantern-flame" size={20} color="#FDE68A" noShadow />
                <FogTimerBadge targetMs={card.fogFlipAt} elapsedMsOverride={elapsedMs} textScale={textScale} />
              </View>
            ) : (
              <View style={styles.faceDownStack}>
                <Text style={styles.faceDownSymbol}>?</Text>
                <Text testID="card-facedown-hint" style={[styles.faceDownHint, { fontSize: scaled11 }]} numberOfLines={2}>Match to flip</Text>
              </View>
            )}
          </View>
        </View>
      ) : isVeiled ? (
        <VeiledShellContent cardId={card.id} veiledFlashUntilMs={card.veiledFlashUntilMs} elapsedMsOverride={elapsedMs} textScale={textScale}
          onPeekShell={resolvedOnPeekShell} disabled={isClickDisabled}>{shapeBody}</VeiledShellContent>
      ) : shapeBody}

      {renderBottomLeftTray()}
      {card.locked && visible && <LockedPatternOverlay frozen={(card.frozen ?? 0) > 0} />}
      {card.onFire && visible && <CardFireOverlay card={card} isPaused={isPaused} onBurnComplete={onBurnComplete} />}

      {selected && visible && !hideSelectionCheck && (
        <>
          <View testID="card-selected-ring" pointerEvents="none"
            style={[styles.selectedInnerRing, card.background !== 'charcoal' && !card.holo && styles.selectedPaperWash]} />
          <View testID="card-selected-check" pointerEvents="none" style={[
            styles.selectedCheckPip,
            trioTapLabel === null ? styles.selectedCheckPipCircle : styles.selectedTapPill,
            trioTapLabel !== null && (isTrioThird ? styles.selectedTapThird : styles.selectedTapEarly),
          ]}>
            <Text style={[styles.selectedCheckText, { fontSize: scaled11 }, trioTapLabel !== null && (isTrioThird ? styles.selectedTapThirdText : styles.selectedTapEarlyText)]}
              numberOfLines={trioTapLabel === null ? 1 : undefined}>{trioTapLabel ?? '✓'}</Text>
          </View>
        </>
      )}
    </Pressable>
  );

  return (
    <Animated.View testID="card-press-wrap" style={[styles.pressRoot, pressAnimStyle]}>
      {isDeadly && <View testID="card-deadly-glow" pointerEvents="none" style={[styles.deadlyOuterGlow, WEB_DEADLY_GLOW]} />}
      {isSafeTarget && <View testID="card-snare-safe-glow" pointerEvents="none" style={[styles.snareSafeOuterGlow, WEB_SNARE_SAFE_GLOW]} />}
      {finePointer ? <CardPointerTiltWrap disabled={isClickDisabled || Boolean(card.locked)}>{pressableCard}</CardPointerTiltWrap> : pressableCard}
    </Animated.View>
  );
};

// ─── Pure Zero-Hook Static Card Face (VFX Ghosts & Card Destruction) ────────

export const StaticCardFace: React.FC<{
  card: CardType; disabled?: boolean; instanceKey?: string; spaciousSingle?: boolean;
  /** Size the card is drawn at, so its badges sit where the board's card had them. */
  cellW?: number; cellH?: number;
}> = memo(function StaticCardFace({ card, disabled = false, instanceKey, spaciousSingle = false, cellW, cellH }) {
  const { shape, color, number, shading, isDud, isFaceDown } = card;
  const colorblind = getColorblindMode();
  const visible = !isDud && !isFaceDown;
  const isAshDud = Boolean(isDud && (card.ashSetsLeft !== undefined || card.ashUntil !== undefined));
  const isVeiledHidden = Boolean(visible && card.veiled && card.veiledFlashUntilMs === undefined);
  const faceVisible = visible && !isVeiledHidden;
  const cairnTier = visible ? (card.cairnTier ?? 0) : 0;
  const cbColorCode = colorblind && faceVisible && !card.isWild ? cardColorCode(color, true) : '';
  const cbShapeColor = cardColorHex(color, card.background, true);
  const bgMeta = cardBgPatternMeta(card.background, colorblind);
  const showBgMicroTag = colorblind && faceVisible && (card.background === 'beige' || card.background === 'charcoal');
  const hasCoinBadge = !!card.bonusMoney && card.bonusMoney > 0 && visible;
  const safeId = card.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const patternUid = instanceKey ? `st-${safeId}-${instanceKey}` : `st-${safeId}`;
  const isSpaciousSingle = spaciousSingle && number === 1;
  const textScale = getTextScale();
  const hasPower = (card.bonusPoints ?? 0) > 0 && visible;
  const hasHolo = Boolean(card.holo) && visible;
  const hasTopLeft = Boolean(cbColorCode || showBgMicroTag || hasCoinBadge);
  const badges = cardBadgeLayout({ cellW, cellH, textScale, hasTop: hasTopLeft || hasHolo, hasBottom: hasPower });
  const topLeftW = (hasCoinBadge ? badgeWidth(`+${formatCoins(card.bonusMoney ?? 0)}`, { textScale, icon: 10, pad: 5 }) : 0)
    + (cbColorCode ? 20 : 0) + (showBgMicroTag ? 20 : 0);
  const holoWord = !badges.compact && topLeftW === 0;
  const topBadges = (
    <>
      {hasTopLeft && (
        <CardTopLeftBadges cbColorCode={cbColorCode} cbShapeColor={cbShapeColor} background={card.background} layout={badges} textScale={textScale}
          showBgMicroTag={showBgMicroTag} bgMeta={bgMeta} bonusMoney={card.bonusMoney} hasCoinBadge={hasCoinBadge} />
      )}
      {hasHolo && (
        <View style={[styles.badge, styles.holoBadge, holoPlace(badges, RAIL_EDGE + (topLeftW ? topLeftW + BADGE_GAP : 0))]} pointerEvents="none">
          <Icon name="delapouite/sparkles" size={holoWord ? 10 : 12} color="#FFFFFF" noShadow />
          {holoWord && <Text style={[styles.holoBadgeText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>HOLO</Text>}
        </View>
      )}
    </>
  );

  return (
    <View pointerEvents="none" testID={CARD_TEST_ID(card)} style={[
      ...buildCardstockBaseStyle(card.background),
      isDud && (isAshDud ? styles.ashDudCard : styles.dudCard),
      !isDud && isFaceDown && styles.faceDownCard,
      !isDud && !isFaceDown && isVeiledHidden && styles.veiledShellCard,
      !isDud && !isFaceDown && card.holo && (!card.background || card.background === 'white') && styles.holoLightBg,
      disabled && styles.disabled,
    ]}>
      <CardSurfaceLayers card={card} faceVisible={faceVisible} showBgMicroTag={showBgMicroTag} bgMeta={bgMeta} cairnTier={cairnTier} />
      {badges.compact ? <View style={[styles.stateIndicatorContainer, { bottom: badges.edge }]} pointerEvents="none">{topBadges}</View> : topBadges}
      {hasPower && (
        <View style={[styles.badge, styles.powerBadge, { minHeight: 0, height: badges.railH, bottom: badges.edge }]} pointerEvents="none">
          <Text style={[styles.powerBadgeText, { fontSize: scaleText(11, textScale) }]}>+{card.bonusPoints}</Text>
        </View>
      )}
      {isDud ? (
        isAshDud ? (
          <View style={styles.ashDudContent} pointerEvents="none">
            <AshDudCracksSvg />
            <View style={styles.ashDudBadge}><Icon name="lorc/stone-block" size={14} color="#E7E5E4" noShadow /></View>
          </View>
        ) : <View style={styles.dudContent} pointerEvents="none" />
      ) : isFaceDown ? (
        <View style={styles.faceDownContent} pointerEvents="none">
          <View style={styles.faceDownPattern}><Text style={styles.faceDownSymbol}>?</Text></View>
        </View>
      ) : (
        <View style={[styles.shapesContainer, { paddingTop: badges.reserveTop, paddingBottom: badges.reserveBottom }]}>
          {card.isWild ? (
            <View style={styles.wildContent}>
              <Icon name="delapouite/card-joker" size={30} color="#4C1D95" noShadow />
              <Text style={styles.wildText}>WILD</Text>
            </View>
          ) : isSpaciousSingle ? (
            <View style={[styles.shapeContainer, getSpaciousShapeStyle(true, shape), badges.reserveBottom > 0 && styles.shapeContainerTight]}>
              <CardShapesSvg shape={shape} color={color} number={1} shading={shading} background={card.background} patternUid={patternUid} singleCell />
            </View>
          ) : (
            <CardShapesSvg shape={shape} color={color} number={number} shading={shading} background={card.background} patternUid={patternUid} tight={badges.reserveBottom > 0} />
          )}
        </View>
      )}
      {card.locked && visible && <LockedPatternOverlay frozen={(card.frozen ?? 0) > 0} />}
    </View>
  );
});

// ─── Styles ─────────────────────────────────────────────────────────────────

const TABULAR = { fontVariant: ['tabular-nums'] as ('tabular-nums')[] };
const CENTER = { alignItems: 'center' as const, justifyContent: 'center' as const };
const SOLID_BORDER = (c: string) => ({ borderColor: c, borderTopColor: c, borderLeftColor: c, borderRightColor: c, borderBottomColor: c });

const styles = StyleSheet.create({
  pressRoot: { flex: 1, minWidth: 0, minHeight: 0 },
  patternLayer: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 3, overflow: 'hidden', zIndex: 1 },
  hintMarkerLayer: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 3, overflow: 'hidden', zIndex: 14 },
  hintCornerPill: {
    position: 'absolute', bottom: 3, alignSelf: 'center', paddingHorizontal: 5, paddingVertical: 1,
    borderRadius: 6, backgroundColor: '#FEF3C7', borderWidth: 1.25, borderColor: '#92400E',
  },
  hintCornerPillDark: { backgroundColor: '#FDE047', borderColor: '#451A03' },
  hintCornerPillText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.4, color: '#78350F' },
  powerBadge: {
    bottom: RAIL_EDGE, right: RAIL_EDGE, borderRadius: 9, backgroundColor: '#F6EEDB', borderWidth: 1.25, borderBottomWidth: 2,
    borderColor: '#C4A57B', borderBottomColor: '#A6885E', paddingHorizontal: 5.5, ...PAPER_SHADOW.sm,
  },
  powerBadgeText: { fontSize: 11, fontWeight: '900', color: PAPER.ink, ...TABULAR },
  buffStitchFrame: { position: 'absolute', top: 4, right: 4, bottom: 4, left: 4, borderRadius: RADIUS.module - 4, borderWidth: 1.65, borderStyle: 'dashed', borderColor: '#D86E32', zIndex: 1 },
  flipSheenOverlay: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 3, backgroundColor: '#FFF8E7', zIndex: 19 },
  topLeftInRail: { position: 'relative', top: 0, left: 0 },
  topLeftRow: { position: 'absolute', left: RAIL_EDGE, flexDirection: 'row', alignItems: 'center', gap: 2, zIndex: 11 },
  coinBadge: { flexDirection: 'row', gap: 2, minWidth: 24, minHeight: 18, borderRadius: RADIUS.button, paddingHorizontal: 4, ...CENTER, backgroundColor: '#FFD54A', borderWidth: 1, borderColor: '#92400E' },
  coinBadgeText: { fontSize: 11, fontWeight: '900', color: '#451A03' },
  colorblindBadge: { minWidth: 18, minHeight: 18, borderRadius: 4, borderWidth: 1.5, ...CENTER, paddingHorizontal: 2.5 },
  colorblindBadgeText: { fontSize: 11, lineHeight: 13, fontWeight: '900' },
  bgCodeBadge: { minWidth: 17, minHeight: 18, borderRadius: 4, borderWidth: 1, ...CENTER, paddingHorizontal: 2.5 },
  bgCodeBadgeText: { fontSize: 11, lineHeight: 13, fontWeight: '900' },
  topCenterRow: { position: 'absolute', top: 2, left: 3, right: 3, flexDirection: 'row', ...CENTER, gap: 3, zIndex: 10 },
  holoLightBg: { backgroundColor: '#FAF5FF' },
  holoBadge: { flexDirection: 'row', gap: 2, minHeight: 19, minWidth: 0, paddingHorizontal: 4.5, backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  holoBadgeText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.3 },
  slotEarTab: { position: 'absolute', top: 0, width: 14, height: 14, overflow: 'hidden', zIndex: 8 },
  slotEarTabLeft: { left: 0, borderTopLeftRadius: RADIUS.module - 3 },
  slotEarTabRight: { right: 0, borderTopRightRadius: RADIUS.module - 3 },
  mirrorSlotBadge: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#E0F2FE', borderWidth: 1, borderColor: '#0284C7', ...CENTER },
  tightropeSlotBadge: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#D97706', ...CENTER },
  timerPill: { minHeight: 20, borderRadius: 10, paddingHorizontal: 4, gap: 2 },
  timerPillLabel: { fontSize: 11, ...TABULAR, paddingRight: 0 },
  fogContent: { ...CENTER, gap: 3 },
  fogTimerBadge: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8, backgroundColor: 'rgba(18, 18, 18, 0.78)', borderWidth: 1, borderColor: '#FDE68A' },
  fogTimerText: { fontSize: 11, fontWeight: '900', color: '#FDE68A', ...TABULAR },
  card: {
    position: 'relative', flexDirection: 'column', ...CENTER, paddingHorizontal: 2, paddingVertical: 3,
    borderRadius: RADIUS.module, borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: COLORS.slateCharcoal,
    borderTopColor: '#CBB594', borderLeftColor: '#C0A786', borderRightColor: '#C0A786', borderBottomColor: '#AD916D',
    backgroundColor: '#F9F4E8', flex: 1, width: '100%', height: '100%', minWidth: 0, minHeight: 0, ...PAPER_SHADOW.md,
  },
  selected: { ...SOLID_BORDER(COLORS.deepOnyx), ...PAPER_SHADOW.lg },
  selectedInnerRing: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 2.5, borderWidth: 3, borderColor: COLORS.actionYellow, zIndex: 15 },
  selectedPaperWash: { backgroundColor: 'rgba(252, 232, 138, 0.44)' },
  selectedCheckPip: { position: 'absolute', bottom: -10, alignSelf: 'center', borderRadius: 9, backgroundColor: COLORS.deepOnyx, borderWidth: 1, borderColor: COLORS.actionYellow, ...CENTER, zIndex: 16 },
  selectedCheckPipCircle: { minWidth: 18, minHeight: 18, paddingHorizontal: 2 },
  selectedCheckText: { flexShrink: 1, fontSize: 11, lineHeight: 13, fontWeight: '900', color: COLORS.actionYellow },
  selectedTapPill: { minWidth: 34, minHeight: 19, paddingHorizontal: 6, borderRadius: 9.5 },
  selectedTapEarly: { backgroundColor: '#292524', borderColor: '#D6D3D1', borderWidth: 1 },
  selectedTapEarlyText: { fontSize: 11, lineHeight: 13, color: '#E7E5E4', ...TABULAR, textAlign: 'center' },
  selectedTapThird: { backgroundColor: '#FBBF24', borderColor: '#78350F', borderWidth: 1.5 },
  selectedTapThirdText: { fontSize: 11, lineHeight: 13, color: COLORS.deepOnyx, ...TABULAR, textAlign: 'center' },
  hint: { backgroundColor: '#FBE588', borderTopColor: '#DFBF58', borderLeftColor: '#D4B24A', borderRightColor: '#D4B24A', borderBottomColor: '#C8A444', ...PAPER_SHADOW.md },
  hintDark: { ...SOLID_BORDER('#FDE047'), borderBottomColor: '#CA8A04', shadowColor: '#FDE047', shadowOpacity: 0.55, shadowRadius: 6 },
  fireOverlay: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 2, backgroundColor: '#EF4444' },
  lockedOverlay: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 3, overflow: 'hidden', zIndex: 13 },
  lockedCornerBadge: { position: 'absolute', bottom: 2, alignSelf: 'center', width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, ...CENTER },
  lockedBadgeCursed: { backgroundColor: COLORS.deepOnyx, borderColor: COLORS.canvasWhite },
  lockedBadgeFrozen: { backgroundColor: COLORS.canvasWhite, borderColor: COLORS.slateCharcoal },
  wildContent: { ...CENTER, gap: 2 },
  wildText: { fontSize: 11, fontWeight: '900', letterSpacing: 1, color: '#4C1D95' },
  stateIndicatorContainer: { position: 'absolute', bottom: RAIL_EDGE, left: RAIL_EDGE, flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap', gap: BADGE_GAP, zIndex: 12 },
  stateIndicator: {
    minWidth: 18, minHeight: 19, borderRadius: 9.5, flexDirection: 'row', gap: 2, paddingHorizontal: 3.5,
    backgroundColor: 'rgba(250, 245, 232, 0.96)', ...CENTER, borderWidth: 1.15, borderBottomWidth: 1.8,
    borderColor: '#C2A882', borderBottomColor: '#9E825C', ...PAPER_SHADOW.sm,
  },
  stateIndicatorLabel: { fontSize: 11, fontWeight: '900', ...TABULAR, paddingRight: 1 },
  markChip: { position: 'relative', minWidth: 22, minHeight: 21, borderRadius: 10.5, paddingHorizontal: 5, backgroundColor: COLORS.redSurface, borderWidth: 1.5, borderBottomWidth: 2.2, borderColor: '#FECACA', borderBottomColor: '#7F1D1D', overflow: 'hidden' },
  markChipContent: { position: 'relative', zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: 2 },
  markChipLabel: { fontSize: 11, fontWeight: '900', color: '#FFFFFF', ...TABULAR, paddingRight: 1 },
  bountyMarkBorder: { borderColor: '#C6A679', borderBottomColor: '#A38357', paddingHorizontal: 5 },
  bountyMarkInner: { ...StyleSheet.absoluteFillObject, backgroundColor: '#F7EEDC', borderRadius: 9 },
  bountyMarkChipLabel: { fontSize: 11, fontWeight: '900', color: '#6E381C', ...TABULAR, paddingRight: 1 },
  stickyChip: { minWidth: 20, minHeight: 20, borderRadius: 10, paddingHorizontal: 4.5, backgroundColor: '#FEF3C7', borderColor: '#C4A67A', borderBottomColor: '#A38357' },
  stickyChipLabel: { fontSize: 11, fontWeight: '900', color: PAPER.ink, ...TABULAR, paddingRight: 1 },
  overflowPill: { minWidth: 22, minHeight: 19, borderRadius: 9.5, paddingHorizontal: 4.5, backgroundColor: COLORS.slateCharcoal, borderWidth: 1, borderColor: COLORS.deepOnyx, ...CENTER },
  overflowPillText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, ...TABULAR },
  overflowPopover: {
    position: 'absolute', bottom: 23, left: 0, minWidth: 88, maxWidth: 148,
    backgroundColor: PAPER.walnut, borderRadius: 8, borderWidth: 1.25, borderColor: PAPER.gold,
    paddingHorizontal: 6, paddingVertical: 3, zIndex: 25, ...PAPER_SHADOW.md,
  },
  overflowPopoverText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: PAPER.cream },
  disabled: { opacity: 0.6 },
  dudCard: { backgroundColor: '#E8E1D3', ...SOLID_BORDER('#C4B8A4'), borderBottomColor: '#A89B86', opacity: 0.55 },
  dudContent: { flex: 1, width: '100%', ...CENTER },
  faceDownCard: { backgroundColor: '#5B4533', borderColor: '#3A2B1F', borderTopColor: '#483526', borderLeftColor: '#483526', borderRightColor: '#483526', borderBottomColor: '#2B1F15' },
  faceDownContent: { flex: 1, width: '100%', ...CENTER },
  faceDownPattern: { width: '82%', height: '82%', ...CENTER, backgroundColor: 'rgba(251, 246, 234, 0.08)', borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: 'rgba(251, 246, 234, 0.44)', borderStyle: 'dashed' },
  faceDownStack: { ...CENTER, paddingHorizontal: 3, gap: 2 },
  faceDownSymbol: { fontSize: 24, lineHeight: 26, fontWeight: '900', color: PAPER.cream, opacity: 0.95 },
  faceDownHint: { flexShrink: 1, fontSize: 11, lineHeight: 13, fontWeight: '800', color: PAPER.kraftLight, textAlign: 'center' },
  timerOverlay: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255, 255, 255, 0.96)', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: RADIUS.button, borderWidth: 1, borderColor: COLORS.slateCharcoal, gap: 2 },
  bombOverlay: { borderColor: COLORS.redSurface, backgroundColor: '#FEF2F2' },
  timerOverlayUrgent: { backgroundColor: COLORS.redSurface, borderColor: '#991B1B' },
  timerText: { fontSize: 11, fontWeight: '800', fontFamily: MONO_FONT, ...TABULAR, color: COLORS.slateCharcoal },
  timerTextUrgent: { color: COLORS.canvasWhite },
  shapeContainer: { height: '86%', width: '32.2%', ...CENTER },
  shapeContainerSpaciousSingle: { height: '66%', width: '54%' },
  shapeContainerSpaciousCircle: { height: '74%', width: '61%' },
  shapeContainerSpaciousBolt: { height: '78%', width: '64%' },
  /** The rails already leave the air around the shape. */
  shapeContainerTight: { height: '100%' },
  shapesContainer: { flex: 1, minHeight: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', width: '100%', zIndex: 2 },
  badge: { position: 'absolute', borderRadius: RADIUS.button, minWidth: 20, minHeight: 20, paddingHorizontal: 4, ...CENTER, zIndex: 10, borderWidth: 1, borderColor: COLORS.slateCharcoal },
  hoveredCard: { shadowRadius: 8, shadowOpacity: 0.18 },
  cairnBadge: { flexDirection: 'row', alignItems: 'center', gap: 2.5, minHeight: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: '#475569', borderWidth: 1, borderColor: '#1E293B' },
  cairnBadgeCapstone: { backgroundColor: '#FDE047', borderColor: '#B45309' },
  cairnBadgeText: { fontSize: 11, fontWeight: '900', color: '#F8FAFC', ...TABULAR },
  cairnBadgeTextCapstone: { color: '#451A03' },
  cairnErosionPips: { flexDirection: 'row', alignItems: 'center', gap: 1.5, marginLeft: 1 },
  cairnErosionDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#A7F3D0' },
  cairnErosionDotWarn: { backgroundColor: '#FCA5A5' },
  cairnErosionDotCapstone: { backgroundColor: '#78350F' },
  emberChipSmolder: { backgroundColor: '#FFF7ED', borderColor: '#EA580C' },
  emberChipWhiteHot: { backgroundColor: '#FEF2F2', borderColor: '#DC2626' },
  ashDudCard: { backgroundColor: '#44403C', ...SOLID_BORDER('#292524'), borderBottomColor: '#1C1917', opacity: 0.88 },
  ashDudContent: { flex: 1, width: '100%', ...CENTER, overflow: 'hidden', borderRadius: RADIUS.module - 3 },
  ashDudBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(28, 25, 23, 0.84)', borderWidth: 1, borderColor: '#78716C' },
  ashDudLabel: { fontSize: 11, fontWeight: '900', color: '#E7E5E4', letterSpacing: 0.4, ...TABULAR },
  veiledShellCard: { backgroundColor: '#4C1D4B' },
  veiledShellRoot: { flex: 1, width: '100%', ...CENTER, zIndex: 4 },
  veiledShellInner: { width: '82%', height: '82%', borderRadius: RADIUS.button, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(245, 208, 254, 0.42)', backgroundColor: 'rgba(88, 28, 135, 0.32)', ...CENTER, gap: 3, paddingVertical: 4 },
  veiledShellCrest: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(245, 208, 254, 0.14)', borderWidth: 1, borderColor: 'rgba(245, 208, 254, 0.36)', ...CENTER },
  veiledShellLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: '#F5D0FE' },
  shellPeekPill: { flexDirection: 'row', alignItems: 'center', gap: 2.5, paddingHorizontal: 7, paddingVertical: 2, minHeight: 20, borderRadius: 999, backgroundColor: '#FAE8FF', borderWidth: 1, borderColor: '#701A75', zIndex: 18 },
  shellPeekText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.3, color: '#4C1D4B' },
  shellPreviewBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: '#701A75', borderWidth: 1, borderColor: '#F5D0FE' },
  shellXrayBadge: { backgroundColor: '#0E7490', borderColor: '#A5F3FC' },
  shellPreviewText: { fontSize: 11, fontWeight: '900', color: '#FDF4FF', ...TABULAR },
  shellXrayCorner: { position: 'absolute', top: 2, alignSelf: 'center', zIndex: 12 },
  giantCardFrame: { borderWidth: 3, borderColor: '#CA8A04', shadowColor: '#CA8A04', shadowOpacity: 0.35, shadowRadius: 8 },
  giantBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 19, borderRadius: 9.5, paddingHorizontal: 6, backgroundColor: '#FEF3C7', borderWidth: 1.4, borderColor: '#B45309' },
  giantBadgeText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.3, color: '#78350F' },
  goldenEggFrame: { borderWidth: 2.2, borderColor: '#EAB308' },
  goldenEggChip: { flexDirection: 'row', alignItems: 'center', gap: 2.5, backgroundColor: '#FEF9C3', borderWidth: 1.4, borderColor: '#CA8A04', paddingHorizontal: 5 },
  goldenEggChipText: { fontSize: 11, fontWeight: '900', color: '#854D0E', letterSpacing: 0.2 },
  keystoneBadge: { flexDirection: 'row', alignItems: 'center', gap: 2.5, minHeight: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: '#EFF6FF', borderWidth: 1.3, borderColor: '#2563EB' },
  keystoneBadgeText: { fontSize: 11, fontWeight: '900', color: '#1E40AF', ...TABULAR },
  bingoStampRing: { position: 'absolute', top: 5, right: 5, width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: 'rgba(220, 38, 38, 0.72)', backgroundColor: 'rgba(220, 38, 38, 0.16)', alignItems: 'center', justifyContent: 'center', zIndex: 4 },
  bingoStampCore: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(220, 38, 38, 0.75)' },
  pendulumTargetFrame: { borderWidth: 2, borderColor: '#D97706' },
  // Steady, NON-pulsating ominous crimson danger glow & border behind heart-damaging trap cards
  deadlyOuterGlow: {
    position: 'absolute', top: -3, right: -3, bottom: -3, left: -3,
    borderRadius: RADIUS.module + 3, backgroundColor: 'rgba(185, 28, 28, 0.24)',
    borderWidth: 1.5, borderColor: 'rgba(220, 38, 38, 0.58)',
    shadowColor: '#DC2626', shadowOpacity: 0.44, shadowRadius: 9, shadowOffset: { width: 0, height: 0 }, elevation: 4,
  },
  deadlyInnerBorder: {
    ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 2,
    borderWidth: 2.5, borderColor: 'rgba(185, 28, 28, 0.80)', backgroundColor: 'rgba(220, 38, 38, 0.06)', zIndex: 3,
  },
  snareCobwebLayer: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 2, overflow: 'hidden', zIndex: 4 },
  snareWarningBadge: {
    flexDirection: 'row', alignItems: 'center', maxWidth: '100%', minWidth: 0, minHeight: 18, borderRadius: 9, paddingHorizontal: 5, paddingVertical: 1,
    backgroundColor: '#B91C1C', borderWidth: 1.25, borderColor: '#7F1D1D', ...PAPER_SHADOW.sm,
  },
  snareWarningText: { flexShrink: 1, fontSize: 11, lineHeight: 12.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.15, textAlign: 'center' },
  snareArrowChip: {
    minWidth: 24, minHeight: 22, borderRadius: 11, paddingHorizontal: 4,
    backgroundColor: '#059669', borderWidth: 1.5, borderBottomWidth: 2.2, borderColor: '#A7F3D0', borderBottomColor: '#065F46',
  },
  // Steady bright emerald safe-target highlight for the neighbor card a Snare points to
  snareSafeOuterGlow: {
    position: 'absolute', top: -3, right: -3, bottom: -3, left: -3,
    borderRadius: RADIUS.module + 3, backgroundColor: 'rgba(16, 185, 129, 0.24)',
    borderWidth: 1.75, borderColor: 'rgba(16, 185, 129, 0.72)',
    shadowColor: '#10B981', shadowOpacity: 0.48, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 4,
  },
  snareSafeInnerBorder: {
    ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module - 2,
    borderWidth: 2.8, borderColor: '#059669', backgroundColor: 'rgba(16, 185, 129, 0.09)', zIndex: 3,
  },
  snareSafeBadge: {
    flexDirection: 'row', alignItems: 'center', maxWidth: '100%', minWidth: 0, minHeight: 18, borderRadius: 9, paddingHorizontal: 5, paddingVertical: 1,
    backgroundColor: '#059669', borderWidth: 1.25, borderColor: '#065F46', ...PAPER_SHADOW.sm,
  },
  snareSafeBadgeText: { flexShrink: 1, fontSize: 11, lineHeight: 12.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.15, textAlign: 'center' },
  bombDefuseBadge: {
    flexDirection: 'row', alignItems: 'center', maxWidth: '100%', minWidth: 0, gap: 2.5, minHeight: 18, borderRadius: 9, paddingHorizontal: 5, paddingVertical: 1,
    backgroundColor: '#991B1B', borderWidth: 1.25, borderColor: '#FEF2F2', ...PAPER_SHADOW.sm,
  },
  bombDefuseBadgeText: { flexShrink: 1, fontSize: 11, lineHeight: 12.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.15, textAlign: 'center' },
});

const areBountiesEqual = (a?: BountyState | null, b?: BountyState | null): boolean =>
  a === b || (Boolean(a && b) && a!.attribute === b!.attribute && a!.value === b!.value);

const areCardsShallowEqual = (a: CardType, b: CardType): boolean => {
  if (a === b) return true;
  const keysA = Object.keys(a) as (keyof CardType)[];
  if (keysA.length !== Object.keys(b).length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) return false;
  }
  return true;
};

const areCardPropsEqual = (p: CardProps, n: CardProps): boolean =>
  p.disabled === n.disabled && p.isPaused === n.isPaused && p.isConnected === n.isConnected &&
  p.elapsedMs === n.elapsedMs && p.potatoAtMs === n.potatoAtMs && p.mirrorSlot === n.mirrorSlot &&
  p.tightropeSlot === n.tightropeSlot && p.showBackgroundCode === n.showBackgroundCode &&
  p.isWanted === n.isWanted && areBountiesEqual(p.bounty, n.bounty) && p.effects === n.effects &&
  p.allowLockedCurseMatch === n.allowLockedCurseMatch && p.emberWhiteHotMs === n.emberWhiteHotMs &&
  p.onPeekShell === n.onPeekShell && p.hideSelectionCheck === n.hideSelectionCheck &&
  p.selectionOrder === n.selectionOrder && p.spaciousSingle === n.spaciousSingle &&
  p.selected === n.selected && p.isHint === n.isHint && p.isSnareSafeTarget === n.isSnareSafeTarget &&
  p.showBombDefuseHint === n.showBombDefuseHint && p.onClick === n.onClick &&
  p.onBurnComplete === n.onBurnComplete && areCardsShallowEqual(p.card, n.card);

export default memo(Card, areCardPropsEqual);
