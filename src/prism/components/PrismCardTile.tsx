import React, { memo, useEffect, useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import Icon from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import {
  CARD_SHAPE_GEOMETRY,
  CARD_STROKE_WIDTH,
  CARD_SVG_HEIGHT,
  CARD_SVG_WIDTH,
  formatColorName,
  formatShapeName,
} from '@/utils/cardVisuals';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { ColorblindStorage } from '@/utils/storage';
import { SPRING } from '@/utils/motion';
import { webHoverProps } from '@/utils/webStyle';
import { isCardWild } from '../data/cards';
import type { CardEdition, PrismCard, PrismColor, PrismShape } from '../types';
import {
  PRISM_COLORBLIND_LETTER,
  PRISM_THEME,
  editionMeta,
  getPrismShapeColor,
} from './prismTheme';

export interface PrismCardTileProps {
  card: PrismCard;
  selected?: boolean;
  disabled?: boolean;
  debuffed?: boolean;
  hidden?: boolean;
  isChest?: boolean;
  chestBonus?: number;
  hotkeyLabel?: string; // e.g. '1'..'9','0','-','=' shown subtly on desktop web
  highlightTarget?: boolean; // when spell targeting mode is active
  compact?: boolean;
  /** Mobile board density: crisp ~72px card height so 4 rows fit above the fold on 375×667. */
  dense?: boolean;
  /** Optional portrait height expansion so 3×3 boards own the center felt canvas on tall phones. */
  minHeightOverride?: number;
  /** Enlarge card shape icons proportionally when spacious portrait cards are rendered. */
  spaciousShapes?: boolean;
  onPress?: () => void;
  testID?: string;
  // Optional board indicators (non-breaking additions beyond shared contract)
  isMagnetMarked?: boolean;
  isMirrorSlot?: boolean;
  isBlueprintMatch?: boolean;
  colorblindOverride?: boolean;
  /** Play a crisp deal-in entrance spring when a fresh card arrives mid-Blind. */
  animateDeal?: boolean;
}

const getColorblindSafe = (): boolean =>
  typeof ColorblindStorage?.get === 'function' ? ColorblindStorage.get() : false;

const subscribeColorblindSafe = (onStoreChange: () => void): (() => void) =>
  typeof ColorblindStorage?.subscribe === 'function'
    ? ColorblindStorage.subscribe(() => onStoreChange())
    : () => {};

const canHoverWeb = (): boolean => {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  } catch {
    return false;
  }
};

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG = isSvgEl(Svg);
const HAS_CIRCLE = isSvgEl(Circle);
const HAS_POLYGON = isSvgEl(Polygon);
const HAS_PATH = isSvgEl(Path);

// Compact 24x30 (1:1.25) viewBox matching src/components/Card.tsx (Circle / Triangle / Bolt)
// with directional cut-paper drop shadow (+1.2, +1.8), die-cut sticker halo, & upper-left sheen.
const SVG_WIDTH = CARD_SVG_WIDTH;
const SVG_HEIGHT = CARD_SVG_HEIGHT;
const STROKE_WIDTH = CARD_STROKE_WIDTH;
const PAPER_VIEWBOX = `-2.0 -1.4 ${SVG_WIDTH + 4.4} ${SVG_HEIGHT + 4.8}`;
const CUT_PAPER_SHADOW = 'rgba(44, 28, 16, 0.28)';
const UPPER_LEFT_SHEEN = 'rgba(255, 253, 245, 0.28)';

const PrismShapeSvg: React.FC<{
  shape: PrismShape;
  color: PrismColor;
  colorblind: boolean;
}> = memo(function PrismShapeSvg({ shape, color, colorblind }) {
  const fill = getPrismShapeColor(color, colorblind);
  const stroke = fill;

  if (!HAS_SVG) {
    return <View style={{ width: '100%', height: '100%', borderRadius: 6, backgroundColor: fill }} />;
  }

  if (shape === 'oval') {
    const { cx, cy, r } = CARD_SHAPE_GEOMETRY.circle;
    return (
      <Svg width="100%" height="100%" viewBox={PAPER_VIEWBOX} preserveAspectRatio="xMidYMid meet">
        {HAS_CIRCLE && (
          <>
            {/* Directional warm sepia cut-paper drop shadow (+1.2, +1.8) matching Card.tsx */}
            <Circle
              cx={cx + 1.2}
              cy={cy + 1.8}
              r={r + 0.75}
              fill={CUT_PAPER_SHADOW}
            />
            {/* Die-cut warm cream paper edge */}
            <Circle
              cx={cx}
              cy={cy}
              r={r}
              fill={PAPER.stickerWhite}
              stroke={PAPER.stickerWhite}
              strokeWidth={STROKE_WIDTH + 2.1}
            />
            {/* Crisp CVD-safe cut-paper shape */}
            <Circle
              cx={cx}
              cy={cy}
              r={r}
              fill={fill}
              stroke={stroke}
              strokeWidth={STROKE_WIDTH}
            />
            {/* Subtle embossed inner paper ring */}
            <Circle
              cx={cx}
              cy={cy}
              r={r * 0.7}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity={0.18}
              strokeWidth={1.0}
            />
          </>
        )}
        {/* Delicate upper-left highlight sheen */}
        {HAS_PATH && (
          <Path
            d="M 6.0 13.8 A 6.6 6.6 0 0 1 13.6 8.3"
            fill="none"
            stroke={UPPER_LEFT_SHEEN}
            strokeWidth={2.0}
            strokeLinecap="round"
          />
        )}
      </Svg>
    );
  }

  if (shape === 'diamond') {
    return (
      <Svg width="100%" height="100%" viewBox={PAPER_VIEWBOX} preserveAspectRatio="xMidYMid meet">
        {HAS_POLYGON && (
          <>
            {/* Directional warm sepia cut-paper drop shadow (+1.2, +1.8) */}
            <Polygon
              points={CARD_SHAPE_GEOMETRY.trianglePoints}
              transform="translate(1.2, 1.8)"
              fill={CUT_PAPER_SHADOW}
              stroke={CUT_PAPER_SHADOW}
              strokeWidth={STROKE_WIDTH + 1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {/* Die-cut warm cream paper edge */}
            <Polygon
              points={CARD_SHAPE_GEOMETRY.trianglePoints}
              fill={PAPER.stickerWhite}
              stroke={PAPER.stickerWhite}
              strokeWidth={STROKE_WIDTH + 2.1}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {/* Crisp CVD-safe cut-paper triangle */}
            <Polygon
              points={CARD_SHAPE_GEOMETRY.trianglePoints}
              fill={fill}
              stroke={stroke}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {/* Subtle upper-left bevel facet highlight */}
            <Polygon
              points="12,4.4 12,17.2 4.6,24.8"
              fill={UPPER_LEFT_SHEEN}
              fillOpacity={0.55}
            />
          </>
        )}
        {HAS_PATH && (
          <Path
            d="M 11.4 5.8 L 5.4 22.4"
            fill="none"
            stroke={UPPER_LEFT_SHEEN}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        )}
      </Svg>
    );
  }

  return (
    <Svg width="100%" height="100%" viewBox={PAPER_VIEWBOX} preserveAspectRatio="xMidYMid meet">
      {HAS_POLYGON && (
        <>
          {/* Directional warm sepia cut-paper drop shadow (+1.2, +1.8) */}
          <Polygon
            points={CARD_SHAPE_GEOMETRY.boltPoints}
            transform="translate(1.2, 1.8)"
            fill={CUT_PAPER_SHADOW}
            stroke={CUT_PAPER_SHADOW}
            strokeWidth={STROKE_WIDTH + 1.4}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* Die-cut warm cream paper edge */}
          <Polygon
            points={CARD_SHAPE_GEOMETRY.boltPoints}
            fill={PAPER.stickerWhite}
            stroke={PAPER.stickerWhite}
            strokeWidth={STROKE_WIDTH + 2.0}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* Crisp CVD-safe cut-paper bolt */}
          <Polygon
            points={CARD_SHAPE_GEOMETRY.boltPoints}
            fill={fill}
            stroke={stroke}
            strokeWidth={STROKE_WIDTH}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </>
      )}
      {/* Delicate upper-left highlight sheen along lightning ridges */}
      {HAS_PATH && (
        <Path
          d="M 13.8 4.6 L 11.6 11.6 M 4.4 19.6 L 10.6 17.8"
          fill="none"
          stroke={UPPER_LEFT_SHEEN}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      )}
    </Svg>
  );
});

const getEditionCardSurface = (edition: CardEdition, tempWild?: boolean): {
  bg: string;
  border: string;
  ledge: string;
  emboss: string;
  stripe: readonly string[] | null;
} => {
  const eff: CardEdition = edition !== 'none' ? edition : tempWild ? 'wild' : 'none';
  switch (eff) {
    case 'foil':
      return {
        bg: '#EEF7FD',
        border: '#0284C7',
        ledge: '#0369A1',
        emboss: 'rgba(14, 165, 233, 0.42)',
        stripe: ['#0EA5E9', '#7DD3FC', '#38BDF8'],
      };
    case 'holo':
      return {
        bg: '#FDF0F6',
        border: '#DB2777',
        ledge: '#9D174D',
        emboss: 'rgba(236, 72, 153, 0.42)',
        stripe: ['#F43F5E', '#EC4899', '#F472B6'],
      };
    case 'poly':
      return {
        bg: '#F6F0FE',
        border: '#9333EA',
        ledge: '#6B21A8',
        emboss: 'rgba(168, 85, 247, 0.45)',
        stripe: ['#F43F5E', '#F2C744', '#38BDF8', '#A855F7'],
      };
    case 'glass':
      return {
        bg: '#E6F8FC',
        border: '#0891B2',
        ledge: '#155E75',
        emboss: 'rgba(6, 182, 212, 0.42)',
        stripe: ['#67E8F9', '#CFFAFE', '#06B6D4'],
      };
    case 'gold':
      return {
        bg: '#FDF7DF',
        border: '#C89B22',
        ledge: '#9A6F10',
        emboss: 'rgba(200, 155, 34, 0.5)',
        stripe: ['#F2C744', '#F9DF7B', '#C89B22'],
      };
    case 'wild':
      return {
        bg: '#FEF8E4',
        border: '#B45309',
        ledge: '#78350F',
        emboss: 'rgba(180, 83, 9, 0.45)',
        stripe: ['#DF5A00', '#007ED9', '#940E65', '#F2C744'],
      };
    case 'none':
    default:
      return {
        bg: PAPER.cream,
        border: PAPER.ink,
        ledge: PAPER.kraftDark,
        emboss: PAPER.stitchDark,
        stripe: null,
      };
  }
};

const EDITION_SHORT_BONUS: Partial<Record<CardEdition, string>> = {
  foil: 'FOIL +50C',
  holo: 'HOLO +10M',
  poly: 'POLY ×1.5',
  glass: 'GLASS ×2',
  gold: 'GOLD +$3',
  wild: 'WILD',
};

const PrismCardTile: React.FC<PrismCardTileProps> = memo(function PrismCardTile({
  card,
  selected = false,
  disabled = false,
  debuffed = false,
  hidden = false,
  isChest = false,
  chestBonus,
  hotkeyLabel,
  highlightTarget = false,
  compact = false,
  dense = false,
  minHeightOverride,
  spaciousShapes = false,
  onPress,
  testID,
  isMagnetMarked = false,
  isMirrorSlot = false,
  isBlueprintMatch = false,
  colorblindOverride,
  animateDeal = false,
}) {
  const storedColorblind = useSyncExternalStore(
    subscribeColorblindSafe,
    getColorblindSafe,
    getColorblindSafe
  );
  const colorblind = colorblindOverride ?? storedColorblind;

  const [hovered, setHovered] = useState(false);

  // Tactile GPU-only lift + deal-in spring animations (finite springs, zero infinite loops)
  const dealScale = useSharedValue(animateDeal ? 0.84 : 1);
  const dealY = useSharedValue(animateDeal ? -10 : 0);
  const dealOpacity = useSharedValue(animateDeal ? 0.45 : 1);
  const liftY = useSharedValue(selected ? (compact ? -4 : dense ? -4 : -7) : 0);
  const scale = useSharedValue(selected ? 1.03 : 1);

  useEffect(() => {
    if (!animateDeal) return;
    dealScale.value = withSpring(1, SPRING.snappy);
    dealY.value = withSpring(0, SPRING.snappy);
    dealOpacity.value = withSpring(1, SPRING.snappy);
    // Run only on fresh card mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      cancelAnimation(dealScale);
      cancelAnimation(dealY);
      cancelAnimation(dealOpacity);
      cancelAnimation(liftY);
      cancelAnimation(scale);
    };
  }, [dealScale, dealY, dealOpacity, liftY, scale]);

  useEffect(() => {
    const targetY = selected ? (compact ? -4 : dense ? -4 : -7) : hovered ? -2 : 0;
    const targetScale = selected ? 1.03 : hovered ? 1.015 : 1;
    liftY.value = withSpring(targetY, SPRING.snappy);
    scale.value = withSpring(targetScale, SPRING.snappy);
  }, [selected, hovered, compact, dense, liftY, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: dealOpacity.value,
    transform: [
      { translateY: liftY.value + dealY.value },
      { scale: scale.value * dealScale.value },
    ],
  }));

  const wild = isCardWild(card);
  const effectiveEdition: CardEdition = card.edition !== 'none' ? card.edition : card.tempWild ? 'wild' : 'none';
  const surface = getEditionCardSurface(card.edition, card.tempWild);
  const edMeta = editionMeta(effectiveEdition);
  const shapeColor = getPrismShapeColor(card.color, colorblind);

  const webCursor =
    Platform.OS === 'web'
      ? ({ cursor: disabled || !onPress ? 'auto' : 'pointer' } as const)
      : undefined;

  const borderColor = selected
    ? PRISM_THEME.gold
    : highlightTarget
      ? PRISM_THEME.utilityTeal
      : isBlueprintMatch
        ? PRISM_THEME.gold
        : debuffed
          ? PRISM_THEME.danger
          : surface.border;

  const ledgeColor = selected
    ? PRISM_THEME.goldEdge
    : highlightTarget
      ? PAPER.tealDark
      : isBlueprintMatch
        ? PRISM_THEME.goldDark
        : debuffed
          ? PRISM_THEME.dangerDark
          : surface.ledge;

  const showEmbossSeam =
    !hidden &&
    (selected || highlightTarget || isBlueprintMatch || effectiveEdition !== 'none');

  const embossColor = selected
    ? PRISM_THEME.goldDark
    : highlightTarget
      ? PAPER.teal
      : isBlueprintMatch
        ? PRISM_THEME.goldDark
        : surface.emboss;

  const a11yLabel = hidden
    ? 'Hidden card'
    : `${wild ? 'Wild' : `${card.number} ${formatColorName(card.color)} ${formatShapeName(card.shape, card.number !== 1)}`}${effectiveEdition !== 'none' ? `, ${edMeta.label}` : ''}${debuffed ? ', debuffed' : ''}${selected ? ', selected' : ''}`;

  // Bigger, bolder embossed 24:30 shapes on 1- & 2-symbol cards while staying zero-clip on 320px 3-symbol cards
  const shapeWidth =
    card.number === 1
      ? compact
        ? 20
        : dense
          ? 26
          : spaciousShapes
            ? 33
            : 29
      : card.number === 2
        ? compact
          ? 17
          : dense
            ? 22
            : spaciousShapes
              ? 29
              : 25
        : compact
          ? 15
          : dense
            ? 20
            : spaciousShapes
              ? 26
              : 22;
  const shapeHeight =
    card.number === 1
      ? compact
        ? 25
        : dense
          ? 33
          : spaciousShapes
            ? 41
            : 36
      : card.number === 2
        ? compact
          ? 21
          : dense
            ? 28
            : spaciousShapes
              ? 36
              : 31
        : compact
          ? 19
          : dense
            ? 25
            : spaciousShapes
              ? 33
              : 28;

  return (
    <Animated.View style={[styles.outerWrap, animStyle]}>
      <TouchableOpacity
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityState={{ selected, disabled: disabled || !onPress }}
        activeOpacity={0.92}
        disabled={disabled || !onPress}
        onPress={onPress}
        {...webHoverProps(
          () => {
            if (canHoverWeb() && !disabled && onPress) setHovered(true);
          },
          () => setHovered(false)
        )}
        style={[
          styles.card,
          PAPER_SHADOW.sm,
          compact ? styles.cardCompact : dense ? styles.cardDense : styles.cardNormal,
          spaciousShapes && styles.cardSpacious,
          minHeightOverride !== undefined && { minHeight: minHeightOverride },
          {
            backgroundColor: hidden ? PRISM_THEME.feltElevated : surface.bg,
            borderColor,
            borderBottomColor: hidden ? PRISM_THEME.feltDeep : ledgeColor,
            borderWidth: selected || highlightTarget ? 2.5 : 2,
          },
          selected && styles.cardSelectedShadow,
          highlightTarget && styles.cardTargetShadow,
          effectiveEdition === 'glass' && !hidden && styles.glassSurface,
          disabled && !compact && styles.cardDisabled,
          webCursor,
        ]}
      >
        {hidden ? (
          <View style={styles.hiddenBack}>
            <PaperTextureLayer tone="felt" opacity={0.55} />
            <View style={styles.hiddenInnerFrame}>
              <Icon name="delapouite/prism" size={compact ? 22 : 30} color={PRISM_THEME.gold} noShadow />
              <Text style={[styles.hiddenQuestion, compact && styles.hiddenQuestionCompact]}>?</Text>
            </View>
          </View>
        ) : (
          <>
            {/* Seamless matte cream cardstock paper grain */}
            <PaperTextureLayer
              tone="cream"
              opacity={Platform.OS === 'web' ? 0.34 : 0.24}
              blendMode="multiply"
            />

            {/* Warm 1px top catchlight rim */}
            <View style={styles.cardTopRim} pointerEvents="none" />

            {/* Subtle layered cardstock paper thickness inner edge */}
            <View style={styles.cardBottomBevel} pointerEvents="none" />

            {/* Prismatic / Edition top paper ribbon */}
            {surface.stripe && (
              <View style={styles.editionStripeRow} pointerEvents="none">
                {surface.stripe.map((segColor, idx) => (
                  <View key={idx} style={[styles.editionStripeSeg, { backgroundColor: segColor }]} />
                ))}
              </View>
            )}

            {/* Subtle inner dashed/embossed paper seam when enhanced, selected, or hinted */}
            {showEmbossSeam && (
              <View
                style={[
                  styles.embossSeam,
                  compact && styles.embossSeamCompact,
                  { borderColor: embossColor },
                ]}
                pointerEvents="none"
              />
            )}

            {/* Glass diagonal glint */}
            {effectiveEdition === 'glass' && (
              <View style={styles.glassSheen} pointerEvents="none" />
            )}

            {/* Foil subtle sheen bar */}
            {effectiveEdition === 'foil' && (
              <View style={styles.foilSheen} pointerEvents="none" />
            )}

            {/* Top-left: Desktop hotkey cap OR selection check */}
            {hotkeyLabel && !compact && (
              <View style={[styles.hotkeyBadge, selected && styles.hotkeyBadgeSelected]} pointerEvents="none">
                <Text style={[styles.hotkeyText, selected && styles.hotkeyTextSelected]}>{hotkeyLabel}</Text>
              </View>
            )}

            {/* Top-right: Colorblind R/B/P letter OR Blueprint hint spark OR Target tag */}
            <View style={styles.topRightRow} pointerEvents="none">
              {isBlueprintMatch && !selected && !compact && (
                <View style={styles.blueprintPip}>
                  <Icon name="lorc/light-bulb" size={11} color="#121212" noShadow />
                </View>
              )}
              {highlightTarget && !compact && (
                <View style={styles.targetPip}>
                  <Text style={styles.targetPipText}>CAST</Text>
                </View>
              )}
              {colorblind && !wild && (
                <View
                  testID={testID ? `${testID}-cb` : undefined}
                  style={[styles.cbBadge, { borderColor: shapeColor }]}
                >
                  <Text style={[styles.cbText, { color: shapeColor }]}>
                    {PRISM_COLORBLIND_LETTER[card.color]}
                  </Text>
                </View>
              )}
            </View>

            {/* Center: 1/2/3 Shapes or Wild Emblem */}
            <View
              style={[
                styles.shapesRow,
                card.number === 3 && styles.shapesRowTriple,
                debuffed && styles.shapesDebuffed,
              ]}
              pointerEvents="none"
            >
              {wild ? (
                <View style={styles.wildWrap}>
                  <Icon
                    name="delapouite/card-joker"
                    size={compact ? 22 : 32}
                    color="#B45309"
                    noShadow
                  />
                  <Text style={[styles.wildTitle, compact && styles.wildTitleCompact]}>
                    {card.tempWild && card.edition === 'none' ? 'WILD*' : 'WILD'}
                  </Text>
                </View>
              ) : (
                Array.from({ length: card.number }).map((_, idx) => (
                  <View
                    key={idx}
                    style={[styles.shapeSlot, { width: shapeWidth, height: shapeHeight }]}
                  >
                    <PrismShapeSvg shape={card.shape} color={card.color} colorblind={colorblind} />
                  </View>
                ))
              )}
            </View>

            {/* Bottom badge tray: Edition pill, Magnet/Mirror pips, Chest bonus */}
            <View style={styles.bottomRow} pointerEvents="none">
              <View style={styles.bottomLeftGroup}>
                {isMagnetMarked && !compact && (
                  <View style={styles.magnetPip}>
                    <Icon name="lorc/magnet" size={11} color="#FFFFFF" noShadow />
                  </View>
                )}
                {isMirrorSlot && !compact && (
                  <View style={styles.mirrorPip}>
                    <Icon name="lorc/mirror-mirror" size={11} color="#0369A1" noShadow />
                  </View>
                )}
                {effectiveEdition !== 'none' && (
                  <View
                    style={[
                      styles.editionPill,
                      {
                        backgroundColor: edMeta.color,
                      },
                    ]}
                  >
                    {effectiveEdition === 'glass' && (
                      <Icon name="lorc/shattered-glass" size={compact ? 8 : 10} color="#082F49" noShadow />
                    )}
                    {effectiveEdition === 'wild' && (
                      <Icon name="lorc/rainbow-star" size={compact ? 8 : 10} color="#042F2E" noShadow />
                    )}
                    <Text
                      style={[
                        styles.editionPillText,
                        compact && styles.editionPillTextCompact,
                        (effectiveEdition === 'gold' || effectiveEdition === 'foil' || effectiveEdition === 'glass' || effectiveEdition === 'wild') &&
                          styles.editionPillTextDark,
                      ]}
                      numberOfLines={1}
                    >
                      {compact
                        ? edMeta.short
                        : EDITION_SHORT_BONUS[effectiveEdition] ?? edMeta.short}
                    </Text>
                  </View>
                )}
              </View>

              {isChest && (
                <View style={styles.chestPill}>
                  <Icon name="delapouite/mimic-chest" size={compact ? 9 : 11} color="#451A03" noShadow />
                  <Text style={[styles.chestText, compact && styles.chestTextCompact]}>
                    {chestBonus !== undefined ? `+$${chestBonus}` : 'VAULT'}
                  </Text>
                </View>
              )}
            </View>

            {/* Boss Debuffed overlay badge */}
            {debuffed && (
              <View style={styles.debuffedOverlay} pointerEvents="none">
                <View style={styles.debuffedBadge}>
                  <Icon name="lorc/cross-mark" size={11} color="#FFFFFF" noShadow />
                  <Text style={styles.debuffedText}>DEBUFFED</Text>
                </View>
              </View>
            )}
          </>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  outerWrap: {
    width: '100%',
  },
  card: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 5,
  },
  cardNormal: {
    minHeight: 82,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  cardSpacious: {
    borderRadius: 14,
    paddingHorizontal: 6,
    paddingVertical: 12,
  },
  cardDense: {
    minHeight: 72,
    paddingHorizontal: 4,
    paddingVertical: 5,
    borderRadius: 10,
    borderBottomWidth: 4,
  },
  cardCompact: {
    minHeight: 56,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 8,
    borderBottomWidth: 4,
  },
  cardTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.light,
    zIndex: 8,
  },
  cardBottomBevel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: 'rgba(140, 108, 68, 0.22)',
    zIndex: 4,
  },
  embossSeam: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 8,
    borderWidth: 1.4,
    borderStyle: 'dashed',
    zIndex: 6,
  },
  embossSeamCompact: {
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 5,
    borderWidth: 1.1,
  },
  cardSelectedShadow: {
    shadowColor: PRISM_THEME.gold,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 6,
  },
  cardTargetShadow: {
    shadowColor: PRISM_THEME.utilityTeal,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 5,
  },
  cardDisabled: {
    opacity: 0.72,
  },
  // Keep Glass edition opaque #E6F8FC + translucent glassSheen glint so shapes stay WCAG >= 3.39:1
  glassSurface: {
    opacity: 1,
  },
  editionStripeRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4.5,
    flexDirection: 'row',
    zIndex: 7,
  },
  editionStripeSeg: {
    flex: 1,
  },
  glassSheen: {
    position: 'absolute',
    top: -12,
    right: -14,
    width: 46,
    height: 110,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    transform: [{ rotate: '24deg' }],
  },
  foilSheen: {
    position: 'absolute',
    top: -10,
    left: '30%',
    width: 22,
    height: 120,
    backgroundColor: 'rgba(125, 211, 252, 0.25)',
    transform: [{ rotate: '18deg' }],
  },
  hotkeyBadge: {
    position: 'absolute',
    top: 5,
    left: 5,
    minWidth: 18,
    height: 18,
    borderRadius: 5,
    paddingHorizontal: 4,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9,
  },
  hotkeyBadgeSelected: {
    backgroundColor: PRISM_THEME.gold,
    borderColor: PRISM_THEME.goldEdge,
  },
  hotkeyText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    color: PAPER.inkMuted,
  },
  hotkeyTextSelected: {
    color: PAPER.ink,
  },
  topRightRow: {
    position: 'absolute',
    top: 5,
    right: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    zIndex: 9,
  },
  blueprintPip: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetPip: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: PAPER.teal,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
  },
  targetPipText: {
    fontSize: 9,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  cbBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    backgroundColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  cbText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    lineHeight: 12,
  },
  shapesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
    zIndex: 5,
  },
  shapesRowTriple: {
    gap: 3.5,
  },
  shapesDebuffed: {
    opacity: 0.35,
  },
  shapeSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  wildWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  wildTitle: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: '#92400E',
    letterSpacing: 1,
  },
  wildTitleCompact: {
    fontSize: 9,
  },
  bottomRow: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    right: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    zIndex: 9,
  },
  bottomLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
  },
  magnetPip: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: PAPER.crimson,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mirrorPip: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: PAPER.skyBanner,
    borderWidth: 1,
    borderColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    flexShrink: 1,
  },
  editionPillText: {
    fontSize: 9,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: '#FFFFFF',
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  editionPillTextCompact: {
    fontSize: 8,
  },
  editionPillTextDark: {
    color: PAPER.ink,
  },
  chestPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  chestText: {
    fontSize: 9,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
  },
  chestTextCompact: {
    fontSize: 8,
  },
  debuffedOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(127, 29, 29, 0.14)',
    zIndex: 10,
  },
  debuffedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.crimson,
    borderWidth: 1.25,
    borderColor: PAPER.stickerWhite,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  debuffedText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  hiddenBack: {
    width: '100%',
    height: '100%',
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    position: 'relative',
  },
  hiddenInnerFrame: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.stitchGold,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    zIndex: 2,
  },
  hiddenQuestion: {
    fontSize: 13,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.gold,
  },
  hiddenQuestionCompact: {
    fontSize: 11,
  },
});

export default PrismCardTile;
