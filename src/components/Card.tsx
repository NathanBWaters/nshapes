import React, { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Path, Pattern, Polygon, Rect } from 'react-native-svg';
import type { Card as CardType } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { CoinIcon, formatCoins } from '@/utils/currency';
import { selectionHaptic } from '@/utils/haptics';
import { BTN_PRESS, EASE, MS, SCALE } from '@/utils/motion';
import { recordComponentRender } from '@/utils/perfWatchdog';
import { getTextScale, scaleText, useTextScale } from '@/utils/textSizeStorage';
import { WEB_POINTER, isFinePointerWeb, webHoverProps } from '@/utils/webStyle';
import { cardColorCode, cardColorHex, cardColorLabel, getColorblindMode, useColorblind } from '@/utils/cardColors';
import {
  CARD_SHAPE_GEOMETRY, CARD_STRIPE_PITCH, CARD_STROKE_WIDTH, CARD_SVG_HEIGHT, CARD_SVG_WIDTH, formatShapeName, getCardShapeColor,
} from '@/utils/cardVisuals';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { BADGE_GAP, RAIL_EDGE, badgeWidth, cardBadgeLayout, PILL_W, fitBadges, foldRail, type CardBadgeLayout } from './cardBadges';
import { useCardCell } from './cardCell';
import { CardstockRim } from './CardstockSurface';
import Icon, { type IconName } from './Icon';
import { PaperTextureLayer } from './papercraft';

export const MAX_VISIBLE_STATE_CHIPS = 2;
export const CARD_HAZARD_ICON_SIZE = 14;

const CARD_TEST_ID = (c: CardType) => `card-${c.shape}-${c.color}-${c.number}-${c.shading}`;

/** A card stays on the board when it is matched, until it runs out of hits. */
export const isCardSticky = (card: CardType): boolean => (card.health ?? 1) > 1;

/** What makes a card a target. One chip shows them all: the first that applies gives the icon, the count goes beside it. */
type MarkFlavor = 'pinata' | 'chest' | 'magnet' | 'mark';
const markFlavorOf = (card: CardType): MarkFlavor | null =>
  (card.bounty ?? 0) > 0 ? 'pinata' : card.chest !== undefined ? 'chest' : card.magnet ? 'magnet' : card.marked ? 'mark' : null;
const markCountOf = (card: CardType): number =>
  (card.marked || card.magnet ? 1 : 0) + ((card.bounty ?? 0) > 0 ? 1 : 0) + (card.chest !== undefined ? 1 : 0);

const HoloPrismSheen: React.FC = memo(function HoloPrismSheen() {
  const bandFill = 'rgba(124, 58, 237, 0.10)';
  const gleamFill = 'rgba(236, 72, 153, 0.08)';
  const starFill = 'rgba(124, 58, 237, 0.28)';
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

const getSpaciousShapeStyle = (isSpaciousSingle: boolean, shape: CardType['shape']) =>
  !isSpaciousSingle ? null
    : shape === 'squiggle' ? styles.shapeContainerSpaciousBolt
      : shape === 'oval' ? styles.shapeContainerSpaciousCircle
        : styles.shapeContainerSpaciousSingle;

const CardTopLeftBadges: React.FC<{
  cbColorCode: string; cbShapeColor: string; bonusMoney?: number; hasCoinBadge: boolean; withTestIds?: boolean;
  textScale?: number; layout: CardBadgeLayout; coinIcon?: boolean;
}> = ({ cbColorCode, cbShapeColor, bonusMoney, hasCoinBadge, withTestIds, textScale = 1, layout, coinIcon = true }) => (
  <View testID={withTestIds ? 'card-top-left-row' : undefined} pointerEvents="none"
    style={[styles.topLeftRow, layout.compact ? styles.topLeftInRail : { top: layout.railTop }]}>
    {!!cbColorCode && (
      <View testID={withTestIds ? 'card-colorblind-badge' : undefined} style={[styles.colorblindBadge, { minHeight: 0, height: layout.railH }, {
        backgroundColor: 'rgba(255, 255, 255, 0.96)',
        borderColor: cbShapeColor,
      }]}>
        <Text style={[styles.colorblindBadgeText, { color: cbShapeColor, fontSize: scaleText(11, textScale) }]}>{cbColorCode}</Text>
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

const CardSurfaceLayers: React.FC<{ holo: boolean; hintWash?: boolean; withRimTestId?: boolean }> = ({ holo, hintWash, withRimTestId }) => (
  <>
    {!holo && (
      <PaperTextureLayer tone="cream" opacity={hintWash ? 0.24 : 0.42} blendMode={hintWash ? 'multiply' : 'normal'} borderRadius={RADIUS.module - 2} />
    )}
    <CardstockRim tone="light" borderRadius={RADIUS.module - 3} testID={withRimTestId ? 'card-paper-rim' : undefined} />
    {holo && <HoloPrismSheen />}
  </>
);

const markChipMeta = (flavor: MarkFlavor, card: CardType, markCount: number): { icon: IconName; label?: string } => {
  const multi = markCount > 1 ? `×${markCount}` : undefined;
  switch (flavor) {
    case 'pinata': { const b = `+${Math.round(card.bounty ?? 0)}`; return { icon: 'delapouite/pinata', label: multi ? `${b} · ${multi}` : b }; }
    case 'chest': { const b = `+${Math.round(card.chest ?? 0)}`; return { icon: 'delapouite/mimic-chest', label: multi ? `${b} · ${multi}` : b }; }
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
  shading: string; patternUid: string; singleCell?: boolean; tight?: boolean;
}> = memo(function CardShapesSvg({ shape, color, number, shading, patternUid, singleCell = false, tight = false }) {
  const count = (number === 1 || number === 2 || number === 3 ? number : 1) as 1 | 2 | 3;
  const strokeColor = getCardShapeColor(color);
  const contactShadow = 'rgba(54, 36, 18, 0.22)';
  const ambientShadow = 'rgba(54, 36, 18, 0.09)';
  const edgeWhisper = 'rgba(255, 253, 245, 0.28)';
  const patternId = `stripes-${shape}-${color}-${patternUid}`;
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
  isConnected?: boolean;
  hideSelectionCheck?: boolean;
  spaciousSingle?: boolean;
  selected?: boolean;
  isHint?: boolean;
}

interface PrioritizedChip { key: string; priority: number; summary: string; width: number; node: React.ReactNode; }

const Card: React.FC<CardProps> = ({
  card, onClick, disabled = false, isConnected = false, hideSelectionCheck = false, spaciousSingle = false, selected = false, isHint = false,
}) => {
  recordComponentRender('Card', 360);
  const { shape, color, number, shading } = card;
  const shapeUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const textScale = useTextScale();
  const scaled11 = scaleText(11, textScale);

  const [overflowOpen, setOverflowOpen] = useState(false);
  const overflowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setOverflowOpen(false);
    if (overflowTimerRef.current) { clearTimeout(overflowTimerRef.current); overflowTimerRef.current = null; }
  }, [card.id]);
  useEffect(() => () => { if (overflowTimerRef.current) clearTimeout(overflowTimerRef.current); }, []);

  const colorblind = useColorblind();
  const reducedMotion = useReducedMotion();
  const isHolo = Boolean(card.holo);
  const markFlavor = markFlavorOf(card);
  const totalMarkCount = markCountOf(card);
  const isSticky = isCardSticky(card);
  const frozenTurns = card.frozen ?? 0;

  const finePointer = isFinePointerWeb();
  const [isHovered, setIsHovered] = useState(false);

  // Frame-1 tactile press + monotonic press-cycle token to eliminate trailing double-fire
  const pressScale = useSharedValue(1);
  const allowPressMotion = !reducedMotion;
  const pressCycleRef = useRef(0);
  const handledCycleRef = useRef(0);
  const pressOutAtRef = useRef<number | null>(null);

  useEffect(() => { pressCycleRef.current = 0; handledCycleRef.current = 0; pressOutAtRef.current = null; }, [card.id]);
  useEffect(() => {
    if (!allowPressMotion) { cancelAnimation(pressScale); pressScale.value = 1; }
    return () => cancelAnimation(pressScale);
  }, [allowPressMotion, pressScale]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    const cycle = ++pressCycleRef.current;
    pressOutAtRef.current = null;
    void selectionHaptic();
    if (allowPressMotion) pressScale.value = withTiming(SCALE.press, { duration: BTN_PRESS.downMs, easing: EASE.enter });
    handledCycleRef.current = cycle;
    onClick(card);
  }, [disabled, allowPressMotion, pressScale, onClick, card]);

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
    if (!disabled) onClick(card);
  }, [disabled, onClick, card]);

  const pressAnimStyle = useAnimatedStyle(() => ({ transform: [{ scale: pressScale.value }] }));

  const handleHoverIn = useCallback(() => { if (finePointer && !selected && !disabled) setIsHovered(true); }, [finePointer, selected, disabled]);
  const handleHoverOut = useCallback(() => { setIsHovered(prev => (prev ? false : prev)); }, []);

  const hasCoinBadge = (card.bonusMoney ?? 0) > 0;
  const hasBuffStitch = !selected && ((card.bonusPoints ?? 0) > 0 || Boolean(markFlavor) || hasCoinBadge || isHolo);
  const cbColorCode = colorblind && !card.isWild ? cardColorCode(color, true) : '';
  const cbShapeColor = cardColorHex(color, undefined, true);
  const hasTopLeftBadges = Boolean(cbColorCode || hasCoinBadge);
  const isSpaciousSingle = spaciousSingle && number === 1;

  const cell = useCardCell();
  const badges = cardBadgeLayout({
    cellW: cell?.w, cellH: cell?.h, textScale, hasTop: hasTopLeftBadges || isHolo,
    hasBottom: (card.bonusPoints ?? 0) > 0 || Boolean(markFlavor) || isSticky || frozenTurns > 0 || Boolean(card.twinOf) || selected,
  });
  const chipH: ViewStyle = { minHeight: 0, height: badges.railH };
  const coinW = hasCoinBadge ? badgeWidth(`+${formatCoins(card.bonusMoney ?? 0)}`, { textScale, icon: 10, pad: 5 }) : 0;
  const topLeftW = coinW + (cbColorCode ? 20 : 0);
  const powerW = (card.bonusPoints ?? 0) > 0 ? badgeWidth(`+${card.bonusPoints}`, { textScale, pad: 7 }) : 0;

  const handleToggleOverflow = useCallback(() => {
    setOverflowOpen(prev => {
      const next = !prev;
      if (overflowTimerRef.current) clearTimeout(overflowTimerRef.current);
      overflowTimerRef.current = next ? setTimeout(() => { overflowTimerRef.current = null; setOverflowOpen(false); }, 2600) : null;
      return next;
    });
  }, []);

  const topLeftBadges = (coinIcon: boolean) => hasTopLeftBadges ? (
    <CardTopLeftBadges cbColorCode={cbColorCode} cbShapeColor={cbShapeColor} layout={badges} coinIcon={coinIcon}
      bonusMoney={card.bonusMoney} hasCoinBadge={hasCoinBadge} withTestIds textScale={textScale} />
  ) : null;
  const holoBadge = isHolo ? (
    <CardHoloBadge allowPressMotion={allowPressMotion} textScale={textScale} layout={badges}
      word={!badges.compact && topLeftW === 0} left={RAIL_EDGE + (topLeftW ? topLeftW + BADGE_GAP : 0)} />
  ) : null;

  const renderBottomLeftTray = () => {
    const chips: PrioritizedChip[] = [];
    const pushIconChip = (key: string, priority: number, summary: string, icon: IconName, iconColor: string, label?: string) => {
      chips.push({
        key, priority, summary, width: badgeWidth(label ?? '', { textScale, icon: CARD_HAZARD_ICON_SIZE }),
        node: (
          <View key={key} pointerEvents="none" style={[styles.stateIndicator, chipH]}>
            <Icon name={icon} size={CARD_HAZARD_ICON_SIZE} color={iconColor} noShadow />
            {label && <Text style={[styles.stateIndicatorLabel, { color: iconColor, fontSize: scaled11 }]}>{label}</Text>}
          </View>
        ),
      });
    };

    if (frozenTurns > 0) pushIconChip('frozen', 22, frozenTurns > 1 ? `Frozen ${frozenTurns}` : 'Frozen', 'lorc/ice-cube', '#0369A1', `${frozenTurns}`);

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

    if (markFlavor) {
      const { icon, label } = markChipMeta(markFlavor, card, totalMarkCount);
      const isWarmBounty = markFlavor === 'pinata' || markFlavor === 'chest';
      const markSummary = markFlavor === 'pinata' ? 'Piñata' : markFlavor === 'chest' ? 'Chest' : 'Marked';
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
    if (card.goldenEgg) {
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

  const shapeBody = (
    <View nativeID="card-shapes" style={[styles.shapesContainer, { paddingTop: badges.reserveTop, paddingBottom: badges.reserveBottom }]}>
      {card.isWild ? (
        <View testID="card-wild" style={styles.wildContent}>
          <Icon name="delapouite/card-joker" size={30} color="#4C1D95" noShadow />
          <Text style={[styles.wildText, { fontSize: scaled11 }]}>WILD</Text>
        </View>
      ) : isSpaciousSingle ? (
        <View style={[styles.shapeContainer, getSpaciousShapeStyle(true, shape), badges.reserveBottom > 0 && styles.shapeContainerTight]}>
          <CardShapesSvg shape={shape} color={color} number={1} shading={shading} patternUid={shapeUid} singleCell />
        </View>
      ) : (
        <CardShapesSvg shape={shape} color={color} number={number} shading={shading} patternUid={shapeUid} tight={badges.reserveBottom > 0} />
      )}
    </View>
  );

  const a11yLabel = [
    `${number} ${cardColorLabel(color, colorblind)} ${shading} ${formatShapeName(shape).toLowerCase()}`,
    isHolo && 'holo card, plus 4 base damage and 1.2x multiplier',
    card.goldenEgg && 'fragile golden egg, avoid matching',
    markFlavor && (totalMarkCount > 1 ? `marked, ${totalMarkCount} marks` : 'marked'),
    isSticky && `sticky ${card.health} hits`,
    isConnected && 'linked card',
    card.bounty && `bounty ${card.bounty}`,
    frozenTurns > 0 && (frozenTurns > 1 ? `frozen ${frozenTurns}` : 'frozen'),
  ].filter(Boolean).join(', ');

  const pressableCard = (
    <Pressable
      testID={CARD_TEST_ID(card)}
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected }}
      style={[
        styles.card,
        isHolo && !isHint && styles.holoLightBg,
        selected && styles.selected,
        isHint && !selected && styles.hint,
        disabled && styles.disabled,
        card.goldenEgg && styles.goldenEggFrame,
        isHovered && !selected && !disabled && styles.hoveredCard,
        !disabled ? WEB_POINTER : undefined,
      ]}
      onPressIn={handlePressIn} onPressOut={handlePressOut} onPress={handlePress}
      disabled={disabled} hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
      {...(finePointer ? webHoverProps(handleHoverIn, handleHoverOut) : undefined)}
    >
      <CardSurfaceLayers holo={isHolo} hintWash={isHint && !selected} withRimTestId />

      {!badges.compact && topLeftBadges(true)}
      {!badges.compact && holoBadge}
      {(card.bonusPoints ?? 0) > 0 && (
        <View testID="card-power-badge" style={[styles.badge, styles.powerBadge, chipH, { bottom: badges.edge }]} pointerEvents="none">
          <Text style={[styles.powerBadgeText, { fontSize: scaled11 }]}>+{card.bonusPoints}</Text>
        </View>
      )}
      {hasBuffStitch && <View testID="card-buff-stitch" pointerEvents="none" style={styles.buffStitchFrame} />}
      {shapeBody}
      {renderBottomLeftTray()}

      {selected && !hideSelectionCheck && (
        <>
          <View testID="card-selected-ring" pointerEvents="none" style={[styles.selectedInnerRing, !isHolo && styles.selectedPaperWash]} />
          <View testID="card-selected-check" pointerEvents="none" style={[styles.selectedCheckPip, styles.selectedCheckPipCircle]}>
            <Text style={[styles.selectedCheckText, { fontSize: scaled11 }]} numberOfLines={1}>✓</Text>
          </View>
        </>
      )}
    </Pressable>
  );

  return (
    <Animated.View testID="card-press-wrap" style={[styles.pressRoot, pressAnimStyle]}>
      {finePointer ? <CardPointerTiltWrap disabled={disabled}>{pressableCard}</CardPointerTiltWrap> : pressableCard}
    </Animated.View>
  );
};

// ─── Pure Zero-Hook Static Card Face (VFX Ghosts & Card Destruction) ────────

export const StaticCardFace: React.FC<{
  card: CardType; disabled?: boolean; instanceKey?: string; spaciousSingle?: boolean;
  /** Size the card is drawn at, so its badges sit where the board's card had them. */
  cellW?: number; cellH?: number;
}> = memo(function StaticCardFace({ card, disabled = false, instanceKey, spaciousSingle = false, cellW, cellH }) {
  const { shape, color, number, shading } = card;
  const colorblind = getColorblindMode();
  const cbColorCode = colorblind && !card.isWild ? cardColorCode(color, true) : '';
  const cbShapeColor = cardColorHex(color, undefined, true);
  const hasCoinBadge = (card.bonusMoney ?? 0) > 0;
  const safeId = card.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const patternUid = instanceKey ? `st-${safeId}-${instanceKey}` : `st-${safeId}`;
  const isSpaciousSingle = spaciousSingle && number === 1;
  const textScale = getTextScale();
  const hasPower = (card.bonusPoints ?? 0) > 0;
  const hasHolo = Boolean(card.holo);
  const hasTopLeft = Boolean(cbColorCode || hasCoinBadge);
  const badges = cardBadgeLayout({ cellW, cellH, textScale, hasTop: hasTopLeft || hasHolo, hasBottom: hasPower });
  const topLeftW = (hasCoinBadge ? badgeWidth(`+${formatCoins(card.bonusMoney ?? 0)}`, { textScale, icon: 10, pad: 5 }) : 0)
    + (cbColorCode ? 20 : 0);
  const holoWord = !badges.compact && topLeftW === 0;
  const topBadges = (
    <>
      {hasTopLeft && (
        <CardTopLeftBadges cbColorCode={cbColorCode} cbShapeColor={cbShapeColor} layout={badges} textScale={textScale}
          bonusMoney={card.bonusMoney} hasCoinBadge={hasCoinBadge} />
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
    <View pointerEvents="none" testID={CARD_TEST_ID(card)} style={[styles.card, hasHolo && styles.holoLightBg, disabled && styles.disabled]}>
      <CardSurfaceLayers holo={hasHolo} />
      {badges.compact ? <View style={[styles.stateIndicatorContainer, { bottom: badges.edge }]} pointerEvents="none">{topBadges}</View> : topBadges}
      {hasPower && (
        <View style={[styles.badge, styles.powerBadge, { minHeight: 0, height: badges.railH, bottom: badges.edge }]} pointerEvents="none">
          <Text style={[styles.powerBadgeText, { fontSize: scaleText(11, textScale) }]}>+{card.bonusPoints}</Text>
        </View>
      )}
        <View style={[styles.shapesContainer, { paddingTop: badges.reserveTop, paddingBottom: badges.reserveBottom }]}>
          {card.isWild ? (
            <View style={styles.wildContent}>
              <Icon name="delapouite/card-joker" size={30} color="#4C1D95" noShadow />
              <Text style={styles.wildText}>WILD</Text>
            </View>
          ) : isSpaciousSingle ? (
            <View style={[styles.shapeContainer, getSpaciousShapeStyle(true, shape), badges.reserveBottom > 0 && styles.shapeContainerTight]}>
              <CardShapesSvg shape={shape} color={color} number={1} shading={shading} patternUid={patternUid} singleCell />
            </View>
          ) : (
            <CardShapesSvg shape={shape} color={color} number={number} shading={shading} patternUid={patternUid} tight={badges.reserveBottom > 0} />
          )}
        </View>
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
  powerBadge: {
    bottom: RAIL_EDGE, right: RAIL_EDGE, borderRadius: 9, backgroundColor: '#F6EEDB', borderWidth: 1.25, borderBottomWidth: 2,
    borderColor: '#C4A57B', borderBottomColor: '#A6885E', paddingHorizontal: 5.5, ...PAPER_SHADOW.sm,
  },
  powerBadgeText: { fontSize: 11, fontWeight: '900', color: PAPER.ink, ...TABULAR },
  buffStitchFrame: { position: 'absolute', top: 4, right: 4, bottom: 4, left: 4, borderRadius: RADIUS.module - 4, borderWidth: 1.65, borderStyle: 'dashed', borderColor: '#D86E32', zIndex: 1 },
  topLeftInRail: { position: 'relative', top: 0, left: 0 },
  topLeftRow: { position: 'absolute', left: RAIL_EDGE, flexDirection: 'row', alignItems: 'center', gap: 2, zIndex: 11 },
  coinBadge: { flexDirection: 'row', gap: 2, minWidth: 24, minHeight: 18, borderRadius: RADIUS.button, paddingHorizontal: 4, ...CENTER, backgroundColor: '#FFD54A', borderWidth: 1, borderColor: '#92400E' },
  coinBadgeText: { fontSize: 11, fontWeight: '900', color: '#451A03' },
  colorblindBadge: { minWidth: 18, minHeight: 18, borderRadius: 4, borderWidth: 1.5, ...CENTER, paddingHorizontal: 2.5 },
  colorblindBadgeText: { fontSize: 11, lineHeight: 13, fontWeight: '900' },
  holoLightBg: { backgroundColor: '#FAF5FF' },
  holoBadge: { flexDirection: 'row', gap: 2, minHeight: 19, minWidth: 0, paddingHorizontal: 4.5, backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  holoBadgeText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.3 },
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
  hint: { backgroundColor: '#FBE588', borderTopColor: '#DFBF58', borderLeftColor: '#D4B24A', borderRightColor: '#D4B24A', borderBottomColor: '#C8A444', ...PAPER_SHADOW.md },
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
  shapeContainer: { height: '86%', width: '32.2%', ...CENTER },
  shapeContainerSpaciousSingle: { height: '66%', width: '54%' },
  shapeContainerSpaciousCircle: { height: '74%', width: '61%' },
  shapeContainerSpaciousBolt: { height: '78%', width: '64%' },
  /** The rails already leave the air around the shape. */
  shapeContainerTight: { height: '100%' },
  shapesContainer: { flex: 1, minHeight: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', width: '100%', zIndex: 2 },
  badge: { position: 'absolute', borderRadius: RADIUS.button, minWidth: 20, minHeight: 20, paddingHorizontal: 4, ...CENTER, zIndex: 10, borderWidth: 1, borderColor: COLORS.slateCharcoal },
  hoveredCard: { shadowRadius: 8, shadowOpacity: 0.18 },
  goldenEggFrame: { borderWidth: 2.2, borderColor: '#EAB308' },
  goldenEggChip: { flexDirection: 'row', alignItems: 'center', gap: 2.5, backgroundColor: '#FEF9C3', borderWidth: 1.4, borderColor: '#CA8A04', paddingHorizontal: 5 },
  goldenEggChipText: { fontSize: 11, fontWeight: '900', color: '#854D0E', letterSpacing: 0.2 },
});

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
  p.disabled === n.disabled && p.isConnected === n.isConnected && p.hideSelectionCheck === n.hideSelectionCheck &&
  p.spaciousSingle === n.spaciousSingle && p.selected === n.selected && p.isHint === n.isHint && p.onClick === n.onClick &&
  areCardsShallowEqual(p.card, n.card);

export default memo(Card, areCardPropsEqual);
