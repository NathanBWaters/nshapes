import React, { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Platform, View, Text, StyleSheet, Pressable, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, Pattern, Polygon, Rect, Stop } from 'react-native-svg';
import type { Card as CardType } from '@/types';
import { GLEAM_WARMUP_COINS } from '@/lab/gleam';
import type { CardMaterial, CardStamp, LabOrchardKind, WildTraitMask } from '@/lab/types';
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
import {
  BADGE_GAP, BADGE_PRIORITY, PILL_W, RAIL_EDGE, badgeWidth, cardBadgeLayout, fitBadges, foldRail, layoutBottomRail, layoutTopRail,
  type CardBadgeLayout,
} from './cardBadges';
import { useCardCell } from './cardCell';
import { CARD_MARKS, pictureMarksOf, type PictureMarkId } from './cardMarks';
import { CardstockRim } from './CardstockSurface';
import Icon, { type IconName } from './Icon';
import { PaperTextureLayer } from './papercraft';

export const MAX_VISIBLE_STATE_CHIPS = 2;
export const CARD_HAZARD_ICON_SIZE = 14;

/** Backward-compatible supertype accepting plain `Card`, `LabCard`, and `LabBoardCard`. */
export type VisualCard = CardType & {
  deckCardId?: string;
  material?: CardMaterial;
  stamps?: CardStamp[];
  wildMask?: WildTraitMask;
  retriggerCount?: number;
  stickyCharges?: number;
  orchardKind?: LabOrchardKind;
  orchardStacks?: number;
  chestCoins?: number;
  isGoldenBall?: boolean;
  isTrapBomb?: boolean;
  isTrapSpike?: boolean;
  isBrainCard?: boolean;
  isGleam?: boolean;
  isCrystalLocked?: boolean;
  crystalHitsLeft?: number;
  isCursedChest?: boolean;
  isBombedChest?: boolean;
  isMirrorSplitter?: boolean;
  isGleamCard?: boolean;
  bombCountdownSec?: number;
  lethalTrapKind?: 'guillotine_crown' | 'clockwork_snare';
  phantomWildOverlay?: boolean;
  phantomWildTrait?: 'color' | 'shape' | 'number' | 'shading';
  ephemeral?: boolean;
};

const CARD_TEST_ID = (c: CardType) => `card-${c.shape}-${c.color}-${c.number}-${c.shading}`;

const isOrchardCard = (card: VisualCard): boolean => Boolean(card.orchardKind || card.goldenEgg);

/** Remaining Sticky hits: explicit `stickyCharges` (or `health`) overrides the `'sticky'` deck stamp so Match 1 drops 2 → 1. */
const stickyHitsOf = (card: VisualCard): number => {
  if (isOrchardCard(card)) return 1;
  if (card.stickyCharges !== undefined) return Math.max(0, Math.round(card.stickyCharges));
  if (card.health !== undefined) return Math.max(0, Math.round(card.health));
  return card.stamps?.includes('sticky') ? 2 : 1;
};

/** A card stays on the board when it is matched, until it runs out of hits. */
export const isCardSticky = (card: VisualCard): boolean => stickyHitsOf(card) > 1;
const retriggerCountOf = (card: VisualCard): number => {
  const raw = Math.max(card.retriggerCount ?? 0, card.stamps?.includes('retrigger') ? 1 : 0);
  return Math.min(2, Math.max(0, Math.round(raw)));
};

/** What makes a card a target. One chip shows them all: the first that applies gives the icon, the count goes beside it. */
type MarkFlavor = 'pinata' | 'chest' | 'magnet' | 'mark';
const markFlavorOf = (card: VisualCard): MarkFlavor | null =>
  (card.bounty ?? 0) > 0
    ? 'pinata'
    : card.chest !== undefined && card.orchardKind !== 'greedy_chest'
      ? 'chest'
      : card.magnet
        ? 'magnet'
        : card.marked
          ? 'mark'
          : null;
const markCountOf = (card: VisualCard): number =>
  (card.marked || card.magnet ? 1 : 0) +
  ((card.bounty ?? 0) > 0 ? 1 : 0) +
  (card.chest !== undefined && card.orchardKind !== 'greedy_chest' ? 1 : 0);

const resolveEffectiveWildMask = (card: VisualCard, overrideMask?: WildTraitMask): WildTraitMask | undefined => {
  if (overrideMask) return overrideMask;
  const phantomTrait = card.phantomWildOverlay ? card.phantomWildTrait : undefined;
  if (card.wildMask && phantomTrait) {
    return { ...card.wildMask, [phantomTrait]: true };
  }
  if (card.wildMask) return card.wildMask;
  if (phantomTrait) return { [phantomTrait]: true };
  return undefined;
};

// ─── Calm Surface Washes (Strictly Max 1 Material Wash · Zero Extra Borders) ──

const HoloPrismSheen: React.FC = memo(function HoloPrismSheen() {
  const bandFill = 'rgba(147, 51, 234, 0.16)';
  const gleamFill = 'rgba(236, 72, 153, 0.14)';
  const edgeFill = 'rgba(255, 255, 255, 0.42)';
  const starFill = 'rgba(124, 58, 237, 0.36)';
  return (
    <View testID="card-holo-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Polygon points="50,0 100,0 100,50" fill={bandFill} />
        <Polygon points="34,0 48,0 100,52 100,66" fill={gleamFill} />
        <Polygon points="24,0 32,0 100,68 100,76" fill={edgeFill} />
        <Polygon points="0,84 46,130 0,130" fill={bandFill} />
        <Polygon points="0,72 58,130 48,130 0,82" fill={gleamFill} />
        <Path d="M86 100 L88.5 106 L94 108.5 L88.5 111 L86 117 L83.5 111 L78 108.5 L83.5 106 Z" fill={starFill} />
        <Path d="M16 20 L17.8 24.2 L22 26 L17.8 27.8 L16 32 L14.2 27.8 L10 26 L14.2 24.2 Z" fill={starFill} />
      </Svg>
    </View>
  );
});

/** Crisp emerald-mint faceted glass glaze with white pane reflections and corner fracture glints (zero sky-blue!). */
const GlassCrystalSheen: React.FC = memo(function GlassCrystalSheen() {
  return (
    <View testID="card-glass-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Polygon points="0,0 46,0 0,56" fill="rgba(255, 255, 255, 0.68)" />
        <Polygon points="48,0 70,0 12,130 0,130" fill="rgba(13, 148, 136, 0.13)" />
        <Polygon points="76,0 90,0 34,130 22,130" fill="rgba(255, 255, 255, 0.54)" />
        <Polygon points="62,130 100,82 100,130" fill="rgba(16, 185, 129, 0.18)" />
        <Path
          d="M 6 18 L 17 24 L 12 36 M 17 24 L 26 21 M 94 112 L 82 105 L 88 94 M 82 105 L 74 109"
          fill="none"
          stroke="rgba(15, 118, 110, 0.28)"
          strokeWidth="1.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
});

const GoldFoilSheen: React.FC = memo(function GoldFoilSheen() {
  return (
    <View testID="card-gold-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Polygon points="0,0 38,0 0,48" fill="rgba(255, 251, 235, 0.66)" />
        <Polygon points="36,0 64,0 14,130 0,130" fill="rgba(217, 119, 6, 0.16)" />
        <Polygon points="68,0 84,0 34,130 20,130" fill="rgba(255, 253, 238, 0.62)" />
        <Polygon points="58,130 100,76 100,130" fill="rgba(180, 83, 9, 0.16)" />
        <Path d="M84 18 L86 23 L91 25 L86 27 L84 32 L82 27 L77 25 L82 23 Z" fill="rgba(180, 83, 9, 0.28)" />
      </Svg>
    </View>
  );
});

const SteelPlateSheen: React.FC = memo(function SteelPlateSheen() {
  return (
    <View testID="card-steel-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Rect x="0" y="0" width="100" height="16" fill="rgba(51, 65, 85, 0.14)" />
        <Rect x="0" y="114" width="100" height="16" fill="rgba(51, 65, 85, 0.16)" />
        <Polygon points="0,0 56,0 16,130 0,130" fill="rgba(255, 255, 255, 0.26)" />
        <Polygon points="64,0 78,0 40,130 26,130" fill="rgba(30, 41, 59, 0.12)" />
      </Svg>
      <View style={[styles.steelRivet, styles.steelRivetTL]} />
      <View style={[styles.steelRivet, styles.steelRivetTR]} />
      <View style={[styles.steelRivet, styles.steelRivetBL]} />
      <View style={[styles.steelRivet, styles.steelRivetBR]} />
    </View>
  );
});

/** Opaque glacier-ice coverplate facets & frost cracks for Frozen (unmatchable) cards (zero extra borders!). */
const FrostIceSheen: React.FC = memo(function FrostIceSheen() {
  return (
    <View testID="card-frost-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Rect x="0" y="0" width="100" height="130" fill="rgba(14, 165, 233, 0.14)" />
        <Polygon points="0,0 52,0 28,22 0,46" fill="rgba(224, 242, 254, 0.84)" />
        <Polygon points="100,0 58,0 78,20 100,40" fill="rgba(56, 189, 248, 0.36)" />
        <Polygon points="0,130 0,86 22,108 48,130" fill="rgba(56, 189, 248, 0.34)" />
        <Polygon points="100,130 54,130 78,106 100,82" fill="rgba(224, 242, 254, 0.82)" />
        <Polygon points="0,0 22,0 0,24" fill="rgba(255, 255, 255, 0.72)" />
        <Polygon points="100,130 80,130 100,108" fill="rgba(255, 255, 255, 0.64)" />
        <Path
          d="M 8 16 L 26 28 L 20 44 M 26 28 L 40 24 M 92 114 L 74 102 L 80 88 M 74 102 L 58 108"
          fill="none"
          stroke="rgba(255, 255, 255, 0.72)"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
});

/** Opaque amethyst crystal-cage lattice for Crystal-Locked (unmatchable) cards (zero extra borders!). */
const CrystalLockSheen: React.FC = memo(function CrystalLockSheen() {
  return (
    <View testID="card-crystal-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Polygon points="0,0 44,0 20,24 0,42" fill="rgba(109, 40, 217, 0.22)" />
        <Polygon points="100,0 60,0 82,22 100,38" fill="rgba(167, 139, 250, 0.38)" />
        <Polygon points="0,130 0,90 20,110 42,130" fill="rgba(167, 139, 250, 0.36)" />
        <Polygon points="100,130 56,130 80,106 100,86" fill="rgba(109, 40, 217, 0.24)" />
        <Path
          d="M 0 32 L 32 0 M 68 0 L 100 32 M 0 98 L 32 130 M 68 130 L 100 98 M 0 65 L 65 0 M 35 130 L 100 65"
          fill="none"
          stroke="rgba(91, 33, 182, 0.18)"
          strokeWidth="2.4"
        />
      </Svg>
    </View>
  );
});

/** Warm golden-straw nest cradle wash for fragile Golden Egg cards. */
const GoldenEggNestSheen: React.FC = memo(function GoldenEggNestSheen() {
  return (
    <View testID="card-golden-egg-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Circle cx="50" cy="62" r="44" fill="rgba(254, 240, 138, 0.34)" />
        <Path
          d="M 4 114 Q 50 96 96 114 M 8 122 Q 50 106 92 122"
          fill="none"
          stroke="rgba(202, 138, 4, 0.26)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
});

/** Soft radial sunburst behind Full Wildcard & Phantom Wild emblems. */
const WildSunburstSheen: React.FC = memo(function WildSunburstSheen() {
  return (
    <View testID="card-wild-sheen" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Polygon points="50,65 18,0 44,0" fill="rgba(255, 255, 255, 0.42)" />
        <Polygon points="50,65 76,0 100,12" fill="rgba(109, 40, 217, 0.10)" />
        <Polygon points="50,65 100,54 100,82" fill="rgba(255, 255, 255, 0.38)" />
        <Polygon points="50,65 82,130 56,130" fill="rgba(255, 255, 255, 0.42)" />
        <Polygon points="50,65 24,130 0,118" fill="rgba(109, 40, 217, 0.10)" />
        <Polygon points="50,65 0,76 0,48" fill="rgba(255, 255, 255, 0.38)" />
      </Svg>
    </View>
  );
});

/** Crisp faceted emerald-mint glass shard glyph for Glass ×2 badge (distinct from Ice & purple Crystal Lock). */
const GlassShardGlyph: React.FC<{ size?: number }> = memo(function GlassShardGlyph({ size = 10 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12">
      <Polygon points="6,0.8 10.6,5.2 6,11.2 1.4,5.2" fill="#CCFBF1" stroke="#FFFFFF" strokeWidth="1" strokeLinejoin="round" />
      <Polygon points="6,0.8 10.6,5.2 6,5.4" fill="#FFFFFF" />
      <Polygon points="6,5.4 10.6,5.2 6,11.2" fill="#5EEAD4" />
    </Svg>
  );
});

/** Subtle stacked cardstock corner fan behind Wild Number's single bold center shape (zero dashed outlines!). */
const WildNumberCardFan: React.FC = memo(function WildNumberCardFan() {
  return (
    <View testID="card-wild-number-fan" pointerEvents="none" style={styles.patternLayer}>
      <Svg width="100%" height="100%" viewBox="0 0 100 130" preserveAspectRatio="none">
        <Path
          d="M 24 28 L 72 22 C 77 21 81 24 82 29 L 87 96 C 88 101 85 105 80 106 L 32 112"
          fill="rgba(218, 200, 168, 0.34)"
          stroke="rgba(148, 122, 86, 0.42)"
          strokeWidth="1.2"
        />
        <Path
          d="M 19 34 L 68 29 C 73 28 77 31 78 36 L 81 101 C 82 106 79 110 74 111 L 25 114"
          fill="rgba(235, 222, 196, 0.45)"
          stroke="rgba(148, 122, 86, 0.48)"
          strokeWidth="1.2"
        />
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

const getSpaciousShapeStyle = (isSpaciousSingle: boolean, shape: CardType['shape'], isWildShape = false) =>
  !isSpaciousSingle ? null
    : isWildShape ? styles.shapeContainerSpaciousCircle
      : shape === 'squiggle' ? styles.shapeContainerSpaciousBolt
        : shape === 'oval' ? styles.shapeContainerSpaciousCircle
          : styles.shapeContainerSpaciousSingle;

const CardTopLeftBadges: React.FC<{
  cbColorCode: string; cbShapeColor: string; isWildNumber?: boolean; isGoldFoil?: boolean;
  bonusMoney?: number; hasCoinBadge: boolean; withTestIds?: boolean;
  textScale?: number; layout: CardBadgeLayout; coinIcon?: boolean;
}> = ({
  cbColorCode, cbShapeColor, isWildNumber = false, isGoldFoil = false,
  bonusMoney, hasCoinBadge, withTestIds, textScale = 1, layout, coinIcon = true,
}) => (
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
    {isWildNumber && (
      <View testID={withTestIds ? 'card-wild-number-badge' : undefined} style={[styles.wildNumberPill, { minHeight: 0, height: layout.railH }]}>
        <Text style={[styles.wildNumberPillText, { fontSize: scaleText(10, textScale) }]} numberOfLines={1}>1·2·3</Text>
      </View>
    )}
    {isGoldFoil && (
      <View testID={withTestIds ? 'card-gold-foil-badge' : undefined} style={[styles.goldFoilBadge, { minHeight: 0, height: layout.railH }]}>
        {coinIcon && <CoinIcon size={10} />}
        <Text style={[styles.goldFoilBadgeText, { fontSize: scaleText(10.5, textScale) }]} numberOfLines={1}>2×¢</Text>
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
  material: CardMaterial;
  holo: boolean;
  frozen?: boolean;
  crystalLocked?: boolean;
  goldenEgg?: boolean;
  wildFace?: boolean;
  hintWash?: boolean;
  isWildNumber?: boolean;
  withRimTestId?: boolean;
}> = ({
  material,
  holo,
  frozen = false,
  crystalLocked = false,
  goldenEgg = false,
  wildFace = false,
  hintWash,
  isWildNumber,
  withRimTestId,
}) => {
  const isSteelCover = material === 'steel';
  const isFrozenCover = !isSteelCover && frozen;
  const isCrystalCover = !isSteelCover && !isFrozenCover && crystalLocked;
  const hasLockedCover = isSteelCover || isFrozenCover || isCrystalCover;
  const usesCustomMaterialWash = material !== 'paper';
  const showPaperTexture = !hasLockedCover && !usesCustomMaterialWash && !holo && !goldenEgg && !wildFace;
  return (
    <>
      {showPaperTexture && (
        <PaperTextureLayer tone="cream" opacity={hintWash ? 0.24 : 0.42} blendMode={hintWash ? 'multiply' : 'normal'} borderRadius={RADIUS.module - 2} />
      )}
      <CardstockRim tone="light" borderRadius={RADIUS.module - 3} testID={withRimTestId ? 'card-paper-rim' : undefined} />
      {isSteelCover && <SteelPlateSheen />}
      {isFrozenCover && <FrostIceSheen />}
      {isCrystalCover && <CrystalLockSheen />}
      {!hasLockedCover && material === 'glass' && <GlassCrystalSheen />}
      {!hasLockedCover && material === 'gold' && <GoldFoilSheen />}
      {!hasLockedCover && !usesCustomMaterialWash && holo && <HoloPrismSheen />}
      {!hasLockedCover && !usesCustomMaterialWash && !holo && goldenEgg && <GoldenEggNestSheen />}
      {!hasLockedCover && !usesCustomMaterialWash && !holo && !goldenEgg && wildFace && <WildSunburstSheen />}
      {!hasLockedCover && isWildNumber && <WildNumberCardFan />}
    </>
  );
};

const formatCompactOrchardNum = (n: number): string => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(n)}`;
};

const markChipMeta = (flavor: MarkFlavor, card: VisualCard, markCount: number): { icon: IconName; label?: string; cracked?: boolean } => {
  const multi = markCount > 1 ? `×${markCount}` : undefined;
  switch (flavor) {
    case 'pinata': {
      const hits = Math.max(1, card.stickyCharges ?? card.health ?? 1);
      const bountyNum = Math.round(card.bounty ?? 0);
      const bountyStr = bountyNum >= 1000 ? formatCompactOrchardNum(bountyNum) : `${bountyNum}`;
      const b = hits > 1 ? `+${bountyStr} (${hits})` : `+${bountyStr}!`;
      return { icon: 'delapouite/pinata', label: multi ? `${b} · ${multi}` : b, cracked: hits <= 1 };
    }
    case 'chest': {
      const chestNum = Math.round(card.chest ?? 0);
      const b = `+${chestNum >= 1000 ? formatCompactOrchardNum(chestNum) : chestNum}`;
      return { icon: 'delapouite/mimic-chest', label: multi ? `${b} · ${multi}` : b };
    }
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

/** Balanced 5-point Star polygon in canonical 24×30 card shape viewBox (Wild Shape). */
const WILD_STAR_POINTS = '12,4.4 14.64,11.36 22.08,11.72 16.28,16.39 18.23,23.58 12,19.5 5.77,23.58 7.72,16.39 1.92,11.72 9.36,11.36';
const WILD_STAR_WHISPER = 'M 12.0 5.4 L 14.2 11.1 M 20.6 12.1 L 15.8 15.9';

const POLY_SHAPES = {
  diamond: { points: CARD_SHAPE_GEOMETRY.trianglePoints, whisper: 'M 2.8 25.8 L 11.9 3.0', whisperW: 0.42 },
  squiggle: { points: CARD_SHAPE_GEOMETRY.boltPoints, whisper: 'M 14.4 2.8 L 2.5 20.0 M 13.0 11.9 L 21.3 9.7', whisperW: 0.4 },
  star: { points: WILD_STAR_POINTS, whisper: WILD_STAR_WHISPER, whisperW: 0.4 },
} as const;

const TRI_SHADING_STRIPE_Y = [1.5, 4.9, 8.3, 11.7, 15.1, 18.5, 21.9, 25.3, 28.7] as const;

const CardShapesSvg: React.FC<{
  shape: CardType['shape']; color: string; number: CardType['number'];
  shading: string; patternUid: string; singleCell?: boolean; tight?: boolean;
  wildMask?: WildTraitMask; colorblind?: boolean;
}> = memo(function CardShapesSvg({
  shape, color, number, shading, patternUid, singleCell = false, tight = false, wildMask, colorblind = false,
}) {
  const isWildColor = Boolean(wildMask?.color);
  const isWildShape = Boolean(wildMask?.shape);
  const isWildNumber = Boolean(wildMask?.number);
  const isWildShading = Boolean(wildMask?.shading);

  const count = (isWildNumber ? 1 : (number === 1 || number === 2 || number === 3 ? number : 1)) as 1 | 2 | 3;
  const cOrange = cardColorHex('red', undefined, colorblind);
  const cBlue = cardColorHex('green', undefined, colorblind);
  const cPurple = cardColorHex('purple', undefined, colorblind);
  const baseStrokeColor = getCardShapeColor(color);
  const contactShadow = 'rgba(54, 36, 18, 0.22)';
  const ambientShadow = 'rgba(54, 36, 18, 0.09)';
  const edgeWhisper = 'rgba(255, 253, 245, 0.28)';

  const triColorGradId = `wcol-${patternUid}`;
  const stripePatId = `stripes-${shape}-${color}-${patternUid}`;
  const wildColorStripePatId = `wcol-stripes-${patternUid}`;
  const triShadePatId = `wshd-${patternUid}`;

  const paintStroke = isWildColor ? `url(#${triColorGradId})` : baseStrokeColor;
  const solidFill = isWildColor ? `url(#${triColorGradId})` : baseStrokeColor;
  const isSolid = !isWildShading && shading === 'solid';
  const fill = isWildShading
    ? `url(#${triShadePatId})`
    : shading === 'solid'
      ? solidFill
      : shading === 'striped'
        ? `url(#${isWildColor ? wildColorStripePatId : stripePatId})`
        : 'transparent';

  const slots = singleCell || isWildNumber ? [0] : SHAPE_SLOT_X[count];
  const { cx, cy, r } = CARD_SHAPE_GEOMETRY.circle;
  const circleR = isSolid ? r + CARD_STROKE_WIDTH * 0.45 : r;
  const poly = isWildShape
    ? POLY_SHAPES.star
    : shape === 'diamond' || shape === 'squiggle'
      ? POLY_SHAPES[shape]
      : null;
  const strokeW = isWildColor && shading === 'open' && !isWildShading ? CARD_STROKE_WIDTH + 0.25 : CARD_STROKE_WIDTH;

  return (
    <Svg width="100%" height={singleCell || isWildNumber || tight ? '100%' : '86%'}
      viewBox={singleCell || isWildNumber ? SHAPE_VIEWBOX : `0 0.1 ${SHAPES_VIEWBOX_W} ${SHAPE_CELL_H}`}
      preserveAspectRatio="xMidYMid meet">
      <Defs>
        {isWildColor && (
          <LinearGradient id={triColorGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={cOrange} />
            <Stop offset="33.3%" stopColor={cOrange} />
            <Stop offset="33.4%" stopColor={cBlue} />
            <Stop offset="66.6%" stopColor={cBlue} />
            <Stop offset="66.7%" stopColor={cPurple} />
            <Stop offset="100%" stopColor={cPurple} />
          </LinearGradient>
        )}
        {!isWildShading && shading === 'striped' && !isWildColor && (
          <Pattern id={stripePatId} patternUnits="userSpaceOnUse" width={CARD_STRIPE_PITCH} height={CARD_STRIPE_PITCH} patternTransform="rotate(45)">
            <Rect x="0" y="0" width={CARD_STRIPE_PITCH} height={CARD_STRIPE_PITCH / 2} fill={baseStrokeColor} />
          </Pattern>
        )}
        {!isWildShading && shading === 'striped' && isWildColor && (
          <Pattern id={wildColorStripePatId} patternUnits="userSpaceOnUse" width={CARD_STRIPE_PITCH * 3} height={CARD_STRIPE_PITCH * 3} patternTransform="rotate(45)">
            <Rect x="0" y={0} width={CARD_STRIPE_PITCH * 3} height={CARD_STRIPE_PITCH * 0.58} fill={cOrange} />
            <Rect x="0" y={CARD_STRIPE_PITCH} width={CARD_STRIPE_PITCH * 3} height={CARD_STRIPE_PITCH * 0.58} fill={cBlue} />
            <Rect x="0" y={CARD_STRIPE_PITCH * 2} width={CARD_STRIPE_PITCH * 3} height={CARD_STRIPE_PITCH * 0.58} fill={cPurple} />
          </Pattern>
        )}
        {isWildShading && (
          <Pattern id={triShadePatId} patternUnits="userSpaceOnUse" x="0" y="0" width={CARD_SVG_WIDTH} height={CARD_SVG_HEIGHT}>
            {/* Left third: Solid */}
            <Rect x="0" y="0" width="9.2" height={CARD_SVG_HEIGHT} fill={solidFill} />
            {/* Middle third: Striped */}
            {TRI_SHADING_STRIPE_Y.map(sy => (
              <Rect key={sy} x="9.2" y={sy} width="6.4" height="1.65" fill={solidFill} />
            ))}
            {/* Crisp hairline separators between Solid | Striped | Open */}
            <Rect x="9.05" y="0" width="0.55" height={CARD_SVG_HEIGHT} fill={solidFill} />
            <Rect x="15.45" y="0" width="0.55" height={CARD_SVG_HEIGHT} fill={solidFill} />
          </Pattern>
        )}
      </Defs>
      {!isWildShape && shape === 'oval'
        ? slots.map((dx, i) => (
            <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
              <Circle cx={cx + 1.15} cy={cy + 1.95} r={circleR} stroke={isSolid ? 'none' : ambientShadow} strokeWidth={isSolid ? 0 : strokeW + 0.6} fill={isSolid ? ambientShadow : 'none'} />
              <Circle cx={cx + 0.65} cy={cy + 1.15} r={circleR} stroke={isSolid ? 'none' : contactShadow} strokeWidth={isSolid ? 0 : strokeW} fill={isSolid ? contactShadow : 'none'} />
              <Circle cx={cx} cy={cy} r={circleR} stroke={isSolid ? (isWildColor ? 'rgba(43, 29, 20, 0.22)' : 'none') : paintStroke} strokeWidth={isSolid ? (isWildColor ? 0.65 : 0) : strokeW} fill={fill} />
              {isSolid && <Path d="M 4.6 10.6 A 9.6 9.6 0 0 1 16.6 6.4" fill="none" stroke={edgeWhisper} strokeWidth={0.42} strokeLinecap="round" />}
            </G>
          ))
        : poly
          ? slots.map((dx, i) => (
              <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
                <Polygon points={poly.points} transform="translate(1.15, 1.95)" stroke={ambientShadow} strokeWidth={isSolid ? strokeW * 0.7 : strokeW + 0.6} strokeLinejoin="round" strokeLinecap="round" fill={isSolid ? ambientShadow : 'none'} />
                <Polygon points={poly.points} transform="translate(0.65, 1.15)" stroke={contactShadow} strokeWidth={isSolid ? strokeW * 0.55 : strokeW} strokeLinejoin="round" strokeLinecap="round" fill={isSolid ? contactShadow : 'none'} />
                <Polygon points={poly.points} stroke={paintStroke} strokeWidth={isSolid ? strokeW * 0.55 : strokeW} strokeLinejoin="round" strokeLinecap="round" fill={fill} />
                {isSolid && <Path d={poly.whisper} fill="none" stroke={edgeWhisper} strokeWidth={poly.whisperW} strokeLinecap="round" />}
              </G>
            ))
          : null}
    </Svg>
  );
});

const SteelCoverplateFace: React.FC<{ compact: boolean; textScale: number; withTestIds?: boolean }> = memo(function SteelCoverplateFace({
  compact,
  textScale,
  withTestIds = true,
}) {
  return (
    <View testID={withTestIds ? 'card-steel-face' : undefined} style={styles.coverplateFace}>
      <Icon name="lorc/anvil" size={compact ? 28 : 36} color="#334155" noShadow />
      {!compact && <Text style={[styles.coverplateTitle, styles.steelTitle, { fontSize: scaleText(10.5, textScale) }]} numberOfLines={1}>STEEL</Text>}
      <View style={styles.steelMultiplierPill}>
        <Icon name="lorc/padlock" size={compact ? 9 : 11} color="#F8FAFC" noShadow />
        <Text style={[styles.steelMultiplierText, { fontSize: scaleText(compact ? 10 : 11, textScale) }]} numberOfLines={1}>×1.3</Text>
      </View>
    </View>
  );
});

const FrozenIceFace: React.FC<{ turns: number; compact: boolean; textScale: number; withTestIds?: boolean }> = memo(function FrozenIceFace({
  turns,
  compact,
  textScale,
  withTestIds = true,
}) {
  const pillLabel = compact ? `${turns}` : `${turns} ${turns === 1 ? 'MATCH' : 'MATCHES'}`;
  return (
    <View testID={withTestIds ? 'card-frozen-face' : undefined} style={styles.coverplateFace}>
      <Icon name="lorc/ice-cube" size={compact ? 28 : 38} color="#0369A1" noShadow />
      {!compact && <Text style={[styles.coverplateTitle, styles.frozenTitle, { fontSize: scaleText(10.5, textScale) }]} numberOfLines={1}>FROZEN</Text>}
      <View testID={withTestIds ? 'card-frost-badge' : undefined} style={styles.frozenLockPill}>
        <Icon name="lorc/padlock" size={compact ? 9 : 11} color="#F0F9FF" noShadow />
        <Text style={[styles.frozenLockPillText, { fontSize: scaleText(compact ? 10 : 10, textScale) }]} numberOfLines={1}>{pillLabel}</Text>
      </View>
    </View>
  );
});

const CrystalLockFace: React.FC<{ hits: number; compact: boolean; textScale: number; withTestIds?: boolean }> = memo(function CrystalLockFace({
  hits,
  compact,
  textScale,
  withTestIds = true,
}) {
  const pillLabel = compact ? `${hits}` : `${hits} ${hits === 1 ? 'HIT' : 'HITS'}`;
  return (
    <View testID={withTestIds ? 'card-crystal-face' : undefined} style={styles.coverplateFace}>
      <Icon name="lorc/crystal-bars" size={compact ? 28 : 36} color="#5B21B6" noShadow />
      {!compact && <Text style={[styles.coverplateTitle, styles.crystalTitle, { fontSize: scaleText(10.5, textScale) }]} numberOfLines={1}>LOCKED</Text>}
      <View testID={withTestIds ? 'card-crystal-badge' : undefined} style={styles.crystalLockPill}>
        <Icon name="lorc/padlock" size={compact ? 9 : 11} color="#F5F3FF" noShadow />
        <Text style={[styles.crystalLockPillText, { fontSize: scaleText(compact ? 10 : 11, textScale) }]} numberOfLines={1}>{pillLabel}</Text>
      </View>
    </View>
  );
});

// ─── Corner Anchor Builders (Shared by Card & StaticCardFace) ───────────────

interface PrioritizedChip { key: string; priority: number; summary: string; width: number; node: React.ReactNode; }

const buildOrchardChip = (
  card: VisualCard,
  treeSets: number,
  eggStoredStep: number,
  chipH: ViewStyle,
  scaled11: number,
  textScale: number,
  withTestIds: boolean,
  railW = Infinity,
  compact = false,
): PrioritizedChip | null => {
  const stacks = card.orchardStacks ?? 0;
  if (card.isCursedChest) {
    const label = '−15s';
    return {
      key: 'orchard-hazard-chest',
      priority: BADGE_PRIORITY.hazardChest,
      summary: 'Cursed Chest',
      width: badgeWidth(label, { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 5 }),
      node: (
        <View key="orchard-hazard-chest" testID={withTestIds ? 'card-orchard-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.trapBombChip, chipH]}>
          <Icon name="lorc/locked-chest" size={CARD_HAZARD_ICON_SIZE - 1} color="#FFFFFF" noShadow />
          <Text style={[styles.trapBombText, { fontSize: scaled11 }]} numberOfLines={1}>{label}</Text>
        </View>
      ),
    };
  }
  if (card.goldenEgg || card.orchardKind === 'golden_egg') {
    const rawStored = eggStoredStep > 0 && stacks > 0 ? Math.round(stacks * eggStoredStep) : 0;
    const fullStored = rawStored > 0 ? `+${rawStored}` : 'EGG';
    const stored = rawStored >= 1000 && (compact || badgeWidth(fullStored, { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 6 }) > railW)
      ? `+${formatCompactOrchardNum(rawStored)}`
      : fullStored;
    return {
      key: 'golden-egg',
      priority: 17,
      summary: fullStored === 'EGG' ? 'Golden Egg' : `Golden Egg ${fullStored}`,
      width: badgeWidth(stored, { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 6 }),
      node: (
        <View key="golden-egg" testID={withTestIds ? 'card-golden-egg-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.goldenEggChip, chipH]}>
          <Icon name="delapouite/golden-egg" size={CARD_HAZARD_ICON_SIZE} color="#854D0E" noShadow />
          <Text style={[styles.goldenEggChipText, { fontSize: scaled11 }]} numberOfLines={1}>{stored}</Text>
        </View>
      ),
    };
  }
  if (card.orchardKind === 'bonsai') {
    const label = `${Math.min(treeSets, stacks)}/${treeSets}`;
    return {
      key: 'orchard-bonsai',
      priority: 17,
      summary: `Tree ${label}`,
      width: badgeWidth(label, { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 5 }),
      node: (
        <View key="orchard-bonsai" testID={withTestIds ? 'card-orchard-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.orchardGreenChip, chipH]}>
          <Icon name="lorc/sprout" size={CARD_HAZARD_ICON_SIZE} color="#166534" noShadow />
          <Text style={[styles.orchardGreenText, { fontSize: scaled11 }]} numberOfLines={1}>{label}</Text>
        </View>
      ),
    };
  }
  if (card.orchardKind === 'chrysalis') {
    const label = `${Math.min(3, stacks)}/3`;
    return {
      key: 'orchard-chrysalis',
      priority: 17,
      summary: `Chrysalis ${label}`,
      width: badgeWidth(label, { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 5 }),
      node: (
        <View key="orchard-chrysalis" testID={withTestIds ? 'card-orchard-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.orchardPrismChip, chipH]}>
          <Icon name="lorc/floating-crystal" size={CARD_HAZARD_ICON_SIZE} color="#6D28D9" noShadow />
          <Text style={[styles.orchardPrismText, { fontSize: scaled11 }]} numberOfLines={1}>{label}</Text>
        </View>
      ),
    };
  }
  if (card.orchardKind === 'greedy_chest') {
    const rawDmg = card.chest ? Math.round(card.chest) : 0;
    const rawCoins = card.chestCoins ? Math.round(card.chestCoins) : 0;
    const fullDmg = rawDmg ? `+${rawDmg}` : '';
    const fullCoins = rawCoins ? `+${rawCoins}¢` : '';
    const fullLabel = fullDmg && fullCoins ? `${fullDmg}·${fullCoins}` : fullDmg || fullCoins || undefined;
    const compactDmg = rawDmg ? formatCompactOrchardNum(rawDmg) : '';
    const compactCoins = rawCoins ? `${formatCompactOrchardNum(rawCoins)}¢` : '';
    const iconSz = compact ? 11 : CARD_HAZARD_ICON_SIZE;
    const pad = compact ? 3.5 : 5;
    let label = fullLabel;
    if (fullLabel && (rawDmg >= 1000 || rawCoins >= 1000 || badgeWidth(fullLabel, { textScale, icon: iconSz, pad }) > railW)) {
      const plusBoth = compactDmg && compactCoins ? `+${compactDmg}·${compactCoins}` : compactDmg ? `+${compactDmg}` : compactCoins ? `+${compactCoins}` : undefined;
      const tightBoth = compactDmg && compactCoins ? `${compactDmg}·${compactCoins}` : plusBoth;
      if (plusBoth && badgeWidth(plusBoth, { textScale, icon: iconSz, pad }) <= railW) {
        label = plusBoth;
      } else if (tightBoth) {
        label = tightBoth;
      }
    }
    const chipFont = compact && label && label.length >= 8 ? Math.max(8.5, scaled11 - 1) : scaled11;
    const chipW = label
      ? Math.min(railW, badgeWidth(label, { textScale: textScale * (chipFont / Math.max(1, scaled11)), icon: iconSz, pad }))
      : badgeWidth('', { textScale, icon: iconSz, pad });
    return {
      key: 'orchard-greedy-chest',
      priority: 17,
      summary: fullLabel ? `Greedy Chest ${fullLabel}` : 'Greedy Chest',
      width: chipW,
      node: (
        <View key="orchard-greedy-chest" testID={withTestIds ? 'card-orchard-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.goldenEggChip, compact && styles.orchardCompactChip, chipH]}>
          <Icon name="delapouite/mimic-chest" size={iconSz} color="#854D0E" noShadow />
          {label && <Text style={[styles.goldenEggChipText, { fontSize: chipFont }]} numberOfLines={1}>{label}</Text>}
        </View>
      ),
    };
  }
  if (card.orchardKind === 'piggy_nest') {
    const rate = `+${5 + stacks * 3}¢`;
    return {
      key: 'orchard-piggy-nest',
      priority: 17,
      summary: `Piggy Nest ${rate}`,
      width: badgeWidth(rate, { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 5 }),
      node: (
        <View key="orchard-piggy-nest" testID={withTestIds ? 'card-orchard-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.goldenEggChip, chipH]}>
          <Icon name="trioevo/piggy-nest" size={CARD_HAZARD_ICON_SIZE} color="#854D0E" noShadow />
          <Text style={[styles.goldenEggChipText, { fontSize: scaled11 }]} numberOfLines={1}>{rate}</Text>
        </View>
      ),
    };
  }
  return null;
};

/** The picture of what lies on the card: Oil, a Mine, a Mirror, a Prism, a Copy mark, a Clock. */
const buildStampChip = (
  mark: PictureMarkId,
  chipH: ViewStyle,
  textScale: number,
  withTestIds: boolean,
): PrioritizedChip => {
  const meta = CARD_MARKS[mark];
  return {
    key: `stamp-${mark}`,
    priority: BADGE_PRIORITY.stamp,
    summary: meta.name,
    width: badgeWidth('', { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 5 }),
    node: (
      <View key={`stamp-${mark}`} testID={withTestIds ? `card-mark-${mark}` : undefined} pointerEvents="none"
        style={[styles.stateIndicator, chipH, { backgroundColor: meta.bg, borderColor: meta.border, borderBottomColor: meta.border }]}>
        <Icon name={meta.icon} size={CARD_HAZARD_ICON_SIZE} color={meta.ink} noShadow />
      </View>
    ),
  };
};

const buildTopRightCandidates = (
  card: VisualCard,
  bombSec: number | null,
  chipH: ViewStyle,
  scaled11: number,
  textScale: number,
  withTestIds: boolean,
  compact = false,
  hasLockedCover = false,
  lethalTrapKind?: 'guillotine_crown' | 'clockwork_snare' | null,
): PrioritizedChip[] => {
  const out: PrioritizedChip[] = [];
  const iconSz = compact ? 11 : CARD_HAZARD_ICON_SIZE - 1;
  const effectiveLethal = lethalTrapKind ?? card.lethalTrapKind ?? null;
  const hasBomb = Boolean(card.isTrapBomb) || bombSec !== null || Boolean(effectiveLethal);
  if (card.isBombedChest) {
    const label = bombSec !== null ? `${Math.max(0, Math.ceil(bombSec))}s` : 'CHEST';
    out.push({
      key: 'bombed-chest',
      priority: BADGE_PRIORITY.trapBomb,
      summary: bombSec !== null ? `Bombed Chest ${label}` : 'Bombed Chest',
      width: badgeWidth(label, { textScale, icon: iconSz, pad: compact ? 4 : 5 }),
      node: (
        <View key="bombed-chest" testID={withTestIds ? 'card-bombed-chest-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.trapBombChip, chipH]}>
          <Icon name="lorc/locked-chest" size={iconSz} color="#FFFFFF" noShadow />
          <Text style={[styles.trapBombText, { fontSize: scaled11 }]} numberOfLines={1}>{label}</Text>
        </View>
      ),
    });
  } else if (effectiveLethal) {
    const isGuillotine = effectiveLethal === 'guillotine_crown';
    const secPart = bombSec !== null ? `${Math.max(0, Math.ceil(bombSec))}s` : '';
    const label = secPart ? `KO ${secPart}` : 'KO';
    const icon: IconName = isGuillotine ? 'lorc/guillotine' : 'lorc/time-trap';
    out.push({
      key: 'lethal-trap',
      priority: BADGE_PRIORITY.trapBomb,
      summary: isGuillotine
        ? (secPart ? `Deadly Guillotine ${secPart}` : 'Deadly Guillotine Trap')
        : (secPart ? `Deadly Clockwork ${secPart}` : 'Deadly Clockwork Trap'),
      width: badgeWidth(label, { textScale, icon: iconSz, pad: compact ? 4 : 5 }),
      node: (
        <View key="lethal-trap" testID={withTestIds ? 'card-lethal-trap-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.lethalTrapChip, chipH]}>
          <Icon name={icon} size={iconSz} color="#FEF08A" noShadow />
          <Text style={[styles.lethalTrapText, { fontSize: scaled11 }]} numberOfLines={1}>{label}</Text>
        </View>
      ),
    });
  } else if (hasBomb) {
    const label = bombSec !== null ? `${Math.max(0, Math.ceil(bombSec))}s` : '';
    out.push({
      key: 'trap-bomb',
      priority: BADGE_PRIORITY.trapBomb,
      summary: label ? `Bomb ${label}` : 'Bomb Trap',
      width: badgeWidth(label, { textScale, icon: iconSz, pad: compact ? 4 : 5 }),
      node: (
        <View key="trap-bomb" testID={withTestIds ? 'card-trap-bomb-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.trapBombChip, chipH]}>
          <Icon name="delapouite/time-dynamite" size={iconSz} color="#FFFFFF" noShadow />
          {!!label && <Text style={[styles.trapBombText, { fontSize: scaled11 }]} numberOfLines={1}>{label}</Text>}
        </View>
      ),
    });
  }
  if (card.isTrapSpike) {
    const spikeLabel = '−1♥';
    out.push({
      key: 'trap-spike',
      priority: BADGE_PRIORITY.trapSpike,
      summary: 'Spike Trap (−1 Heart)',
      width: badgeWidth(spikeLabel, { textScale, icon: iconSz, pad: compact ? 3.5 : 4.5 }),
      node: (
        <View key="trap-spike" testID={withTestIds ? 'card-trap-spike-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.trapSpikeChip, chipH]}>
          <Icon name="lorc/claw-slashes" size={iconSz} color="#B42318" noShadow />
          <Text style={[styles.trapSpikeText, { fontSize: scaled11 }]} numberOfLines={1}>{spikeLabel}</Text>
        </View>
      ),
    });
  }
  const retrigger = retriggerCountOf(card);
  if (retrigger > 0 && !hasLockedCover) {
    const label = `${retrigger}`;
    out.push({
      key: 'retrigger',
      priority: BADGE_PRIORITY.retrigger,
      summary: `Replay ×${retrigger}`,
      width: badgeWidth(label, { textScale, icon: iconSz, pad: compact ? 4 : 4.5 }),
      node: (
        <View key="retrigger" testID={withTestIds ? 'card-retrigger-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.retriggerChip, chipH]}>
          <Icon name={CARD_MARKS.replay.icon} size={iconSz} color={CARD_MARKS.replay.ink} noShadow />
          <Text style={[styles.retriggerText, { fontSize: scaled11 }]} numberOfLines={1}>{label}</Text>
        </View>
      ),
    });
  }
  if (card.isBrainCard && !hasLockedCover) {
    out.push({
      key: 'brain-card',
      priority: BADGE_PRIORITY.brainCard,
      summary: 'Brain Card',
      width: badgeWidth('Brain', { textScale, pad: 4 }),
      node: (
        <View key="brain-card" testID={withTestIds ? 'card-brain-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.brainChip, chipH]}>
          <Text style={[styles.brainText, { fontSize: scaled11 }]} numberOfLines={1}>Brain</Text>
        </View>
      ),
    });
  }
  if (card.isGleam && !hasLockedCover) {
    const label = `+${GLEAM_WARMUP_COINS}`;
    out.push({
      key: 'gleam',
      priority: BADGE_PRIORITY.gleam,
      summary: `Shiny card (${label} coins)`,
      width: badgeWidth(label, { textScale, icon: iconSz, pad: compact ? 3.5 : 4.5 }),
      node: (
        <View key="gleam" testID={withTestIds ? 'card-gleam-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.gleamChip, chipH]}>
          <Icon name="delapouite/two-coins" size={iconSz} color="#854D0E" noShadow />
          <Text style={[styles.gleamText, { fontSize: scaled11 }]} numberOfLines={1}>{label}</Text>
        </View>
      ),
    });
  }
  if (card.isWild && !hasLockedCover) {
    out.push({
      key: 'wild-half',
      priority: BADGE_PRIORITY.wildHalf,
      summary: 'Half Damage Wildcard',
      width: badgeWidth('½', { textScale, pad: 5 }),
      node: (
        <View key="wild-half" testID={withTestIds ? 'card-wild-half-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.wildHalfChip, chipH]}>
          <Text style={[styles.wildHalfText, { fontSize: scaled11 }]} numberOfLines={1}>½</Text>
        </View>
      ),
    });
  }
  if (card.material === 'glass' && !hasLockedCover) {
    out.push({
      key: 'glass-shard',
      priority: BADGE_PRIORITY.glass,
      summary: 'Glass ×2 (50% shatter)',
      width: badgeWidth('×2', { textScale, icon: 10, pad: 4.5 }),
      node: (
        <View key="glass-shard" testID={withTestIds ? 'card-glass-badge' : undefined} pointerEvents="none"
          style={[styles.stateIndicator, styles.glassChip, chipH]}>
          <GlassShardGlyph size={10} />
          <Text style={[styles.glassChipText, { fontSize: scaleText(10, textScale) }]} numberOfLines={1}>×2</Text>
        </View>
      ),
    });
  }
  return out.sort((a, b) => a.priority - b.priority);
};

// ─── Main Interactive Card Component ────────────────────────────────────────

export interface CardProps {
  card: VisualCard;
  onClick: (card: CardType) => void;
  disabled?: boolean;
  isConnected?: boolean;
  hideSelectionCheck?: boolean;
  spaciousSingle?: boolean;
  selected?: boolean;
  isHint?: boolean;
  /** Optional Single-Trait Wildcard override (defaults to `card.wildMask`). */
  wildMask?: WildTraitMask;
  /** Optional live Bomb / Lethal Trap countdown seconds (calm crimson corner pill, never strobing). */
  bombCountdownSec?: number | null;
  /** Optional Crimson Dare lethal trap kind (`guillotine_crown` / `clockwork_snare`) to distinguish instant-KO traps from 1-heart bombs. */
  lethalTrapKind?: 'guillotine_crown' | 'clockwork_snare' | null;
  /** Optional flag indicating this card sits on an oiled board slot. */
  isOiled?: boolean;
  /** How many Matches the Bonsai has to be left alone: an evolved one grows faster. */
  treeSets?: number;
  /** Stored damage per Match inside a Golden Egg (Golden Motherlode Evo B = 110). */
  eggStoredStep?: number;
  /** Optional calm steady Gleam Warm-Up highlight cue (never pulses/strobes). */
  isGleam?: boolean;
  /**
   * When true (e.g., modal slot pickers like `LabBoardForgeModal`), fire `onClick` on complete
   * press release (`onPress`) instead of `onPressIn` so tapping inside a modal never dismisses
   * mid-gesture and bleeds the trailing `click` through to elements behind the modal, and so
   * scroll drags never accidentally pick a tile.
   */
  activateOnPress?: boolean;
}

const Card: React.FC<CardProps> = ({
  card, onClick, disabled = false, isConnected = false, hideSelectionCheck = false,
  spaciousSingle = false, selected = false, isHint = false, wildMask, bombCountdownSec, lethalTrapKind, isOiled = false, treeSets = 3, eggStoredStep = 0, isGleam = false, activateOnPress = false,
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
  const material: CardMaterial = card.material ?? 'paper';
  const frozenTurns = card.frozen ?? 0;
  const crystalHits = Math.max(1, card.crystalHitsLeft ?? 3);
  const isSteel = material === 'steel';
  const isFrozenCover = !isSteel && frozenTurns > 0;
  const isCrystalCover = !isSteel && !isFrozenCover && Boolean(card.isCrystalLocked);
  const hasLockedCover = isSteel || isFrozenCover || isCrystalCover;
  const isGlass = material === 'glass' && !hasLockedCover;
  const isGoldFoil = material === 'gold' && !hasLockedCover;
  const isHolo = Boolean(card.holo) && !hasLockedCover;
  const isGoldenEggCard = Boolean(card.goldenEgg || card.orchardKind === 'golden_egg') && !hasLockedCover;
  const isGleamActive = !hasLockedCover && Boolean(isGleam || card.isGleam || card.isGleamCard);
  const effectiveWildMask = hasLockedCover ? undefined : resolveEffectiveWildMask(card, wildMask);
  const isWildColor = Boolean(effectiveWildMask?.color);
  const isWildShape = Boolean(effectiveWildMask?.shape);
  const isWildNumber = Boolean(effectiveWildMask?.number);
  const isWildShading = Boolean(effectiveWildMask?.shading);
  const isFullPhantomWild = !hasLockedCover && Boolean(card.phantomWildOverlay && !card.phantomWildTrait && !card.isWild);
  const isWildFace = !hasLockedCover && (Boolean(card.isWild) || isFullPhantomWild);
  const effectiveBombSec = bombCountdownSec !== undefined ? bombCountdownSec : (card.bombCountdownSec ?? null);
  const effectiveLethalKind = lethalTrapKind ?? card.lethalTrapKind ?? null;
  const markFlavor = hasLockedCover ? null : markFlavorOf(card);
  const totalMarkCount = markCountOf(card);
  const isPinata = (card.bounty ?? 0) > 0;
  const pinataHits = isPinata ? Math.max(1, card.stickyCharges ?? card.health ?? 1) : 0;
  const isOrchard = isOrchardCard(card);
  // Exclude Piñatas and Orchards from the honey-drop Sticky chip (matching `CARD_MARKS.sticky.on` — Piñatas show their own hit count and Orchards always harvest on Match 1!).
  const isSticky = !hasLockedCover && !isPinata && !isOrchard && (isCardSticky(card) || card.stickyCharges === 1);
  const stickyHits = stickyHitsOf(card);
  const isTwin = !hasLockedCover && !isWildFace && Boolean(card.twinOf);
  const pictureMarks = hasLockedCover ? [] : pictureMarksOf(card, isOiled);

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
    if (activateOnPress) return;
    handledCycleRef.current = cycle;
    onClick(card);
  }, [disabled, allowPressMotion, pressScale, activateOnPress, onClick, card]);

  const handlePressOut = useCallback(() => {
    if (handledCycleRef.current > 0 && handledCycleRef.current === pressCycleRef.current) pressOutAtRef.current = Date.now();
    if (allowPressMotion) pressScale.value = withTiming(1, { duration: BTN_PRESS.upMs, easing: EASE.ui });
  }, [allowPressMotion, pressScale]);

  const handlePress = useCallback((e?: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.();
    if (activateOnPress) {
      if (!disabled) onClick(card);
      return;
    }
    const activeCycle = pressCycleRef.current;
    if (activeCycle > 0 && handledCycleRef.current === activeCycle) {
      const outAt = pressOutAtRef.current;
      const isStaleCancelledTouch = outAt !== null && Date.now() - outAt > 1000;
      handledCycleRef.current = 0;
      pressOutAtRef.current = null;
      if (!isStaleCancelledTouch) return;
    }
    if (!disabled) onClick(card);
  }, [activateOnPress, disabled, onClick, card]);

  const pressAnimStyle = useAnimatedStyle(() => ({ transform: [{ scale: pressScale.value }] }));

  const handleHoverIn = useCallback(() => { if (finePointer && !selected && !disabled) setIsHovered(true); }, [finePointer, selected, disabled]);
  const handleHoverOut = useCallback(() => { setIsHovered(prev => (prev ? false : prev)); }, []);

  const hasCoinBadge = !hasLockedCover && (card.bonusMoney ?? 0) > 0;
  const cbColorCode = colorblind && !card.isWild && !hasLockedCover && !isFullPhantomWild
    ? (isWildColor ? 'O·B·P' : cardColorCode(color, true))
    : '';
  const cbShapeColor = isWildColor ? PAPER.ink : cardColorHex(color, undefined, true);
  const hasTopLeftBadges = Boolean(cbColorCode || isWildNumber || isGoldFoil || hasCoinBadge);
  const isSpaciousSingle = (spaciousSingle && number === 1) || isWildNumber;

  const cell = useCardCell();
  const hasTopRight = Boolean(
    card.isBombedChest || card.isTrapBomb || effectiveBombSec !== null || Boolean(effectiveLethalKind) || card.isTrapSpike ||
    (!hasLockedCover && (retriggerCountOf(card) > 0 || card.isBrainCard || isGleamActive || card.isWild || isGlass)),
  );
  const hasBottomSpecial = Boolean(
    (card.bonusPoints ?? 0) > 0 || Boolean(markFlavor) || isSticky ||
    isTwin || Boolean(card.goldenEgg) || Boolean(card.orchardKind) ||
    Boolean(card.isCursedChest) || Boolean(card.isBombedChest) || Boolean(card.isGoldenBall) ||
    Boolean(card.phantomWildOverlay) || pictureMarks.length > 0 || selected,
  );
  const badges = cardBadgeLayout({
    cellW: cell?.w, cellH: cell?.h, textScale,
    hasTop: hasTopLeftBadges || isHolo || hasTopRight,
    hasBottom: hasBottomSpecial,
  });
  const chipH: ViewStyle = { minHeight: 0, height: badges.railH };

  const cbW = cbColorCode ? badgeWidth(cbColorCode, { textScale, pad: 3 }) : 0;
  const wildNumW = isWildNumber ? badgeWidth('1·2·3', { textScale, pad: 4 }) : 0;
  const hasCriticalHazard = Boolean(
    card.isBombedChest || card.isTrapBomb || effectiveBombSec !== null || Boolean(effectiveLethalKind) || card.isTrapSpike || frozenTurns > 0 || card.isCrystalLocked || card.isBrainCard || isGleamActive,
  );
  const showFoilTag = isGoldFoil && !hasCriticalHazard;
  const goldFoilW = showFoilTag ? badgeWidth('2×¢', { textScale, icon: 10, pad: 4 }) : 0;
  const coinW = hasCoinBadge ? badgeWidth(`+${formatCoins(card.bonusMoney ?? 0)}`, { textScale, icon: 10, pad: 5 }) : 0;
  const leftParts = [cbW, wildNumW, goldFoilW, coinW].filter(w => w > 0);
  const topLeftW = leftParts.reduce((s, w) => s + w, 0) + BADGE_GAP * Math.max(0, leftParts.length - 1);
  const powerW = (card.bonusPoints ?? 0) > 0 ? badgeWidth(`+${card.bonusPoints}`, { textScale, pad: 7 }) : 0;

  // What the foe put on a card is always seen: the gold card's tag goes first (the card is gold anyway), then the coins.
  const deferCoinToTray = badges.compact && hasCriticalHazard && hasCoinBadge;
  const leadCoinW = deferCoinToTray ? 0 : coinW;
  const leadParts = [cbW, wildNumW, goldFoilW, leadCoinW].filter(w => w > 0);
  const leadTopLeftW = leadParts.reduce((s, w) => s + w, 0) + BADGE_GAP * Math.max(0, leadParts.length - 1);
  const hasLeadTopLeft = Boolean(cbColorCode || isWildNumber || showFoilTag || (hasCoinBadge && !deferCoinToTray));

  // Build Top-Right corner candidates (first claims Top-Right on non-compact cards; extras enter Bottom-Left tray)
  const cardWithGleam = isGleamActive && !card.isGleam ? { ...card, isGleam: true } : card;
  const topRightCandidates = buildTopRightCandidates(cardWithGleam, effectiveBombSec, chipH, scaled11, textScale, true, badges.compact, hasLockedCover, effectiveLethalKind);
  const primaryTopRight = topRightCandidates[0] ?? null;
  const holoWordW = badgeWidth('HOLO', { textScale, icon: 10, pad: 5 });
  const topRail = !badges.compact
    ? layoutTopRail({
        railW: badges.railW,
        leftW: topLeftW,
        rightW: primaryTopRight?.width ?? 0,
        hasHolo: isHolo,
        holoWordW,
        holoIconW: badges.railH,
      })
    : null;
  const placedTopRight = Boolean(topRail?.showRight && primaryTopRight);
  const spilloverTopRight = placedTopRight ? topRightCandidates.slice(1) : topRightCandidates;

  // Build Orchard & Pop-Off Stamp candidates (on non-compact cards, primary anchors Bottom-Right if width allows)
  const orchardChip = buildOrchardChip(card, treeSets, eggStoredStep, chipH, scaled11, textScale, true, badges.railW, badges.compact);
  const stampChips = pictureMarks.map(mark => buildStampChip(mark, chipH, textScale, true));
  const primaryBottomRightAnchor = orchardChip ?? stampChips[0] ?? null;

  // Build Bottom-Left prioritized tray chips
  const buildBottomChips = (): {
    anchorInBottomRight: PrioritizedChip | null;
    leftChips: PrioritizedChip[];
    bottomRail: ReturnType<typeof layoutBottomRail>;
  } => {
    const leftChips: PrioritizedChip[] = [...spilloverTopRight];

    if (card.isGoldenBall) {
      const ballLabel = badges.compact ? '' : '×4';
      leftChips.push({
        key: 'golden-ball',
        priority: BADGE_PRIORITY.goldenBall,
        summary: 'Golden Ball (×4)',
        width: badgeWidth(ballLabel, { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 5 }),
        node: (
          <View key="golden-ball" testID="card-golden-ball-badge" pointerEvents="none" style={[styles.stateIndicator, styles.goldenBallChip, chipH]}>
            <Icon name={CARD_MARKS.golden_ball.icon} size={CARD_HAZARD_ICON_SIZE} color={CARD_MARKS.golden_ball.ink} noShadow />
            {!!ballLabel && <Text style={[styles.goldenBallText, { fontSize: scaled11 }]} numberOfLines={1}>{ballLabel}</Text>}
          </View>
        ),
      });
    }

    if (deferCoinToTray) {
      const coinLabel = `+${formatCoins(card.bonusMoney ?? 0)}`;
      leftChips.push({
        key: 'deferred-coin',
        priority: BADGE_PRIORITY.deferredCoin,
        summary: `${coinLabel} coins`,
        width: badgeWidth(coinLabel, { textScale, pad: 4 }),
        node: (
          <View key="deferred-coin" testID="card-coin-badge" pointerEvents="none" style={[styles.coinBadge, chipH]}>
            <Text style={[styles.coinBadgeText, { fontSize: scaled11 }]}>{coinLabel}</Text>
          </View>
        ),
      });
    }

    if (card.phantomWildOverlay) {
      leftChips.push({
        key: 'phantom-wild',
        priority: 23,
        summary: 'Phantom Wild',
        width: badgeWidth('', { textScale, icon: CARD_HAZARD_ICON_SIZE - 1, pad: 4 }),
        node: (
          <View key="phantom-wild" testID="card-phantom-wild-badge" pointerEvents="none" style={[styles.stateIndicator, styles.phantomChip, chipH]}>
            <Icon name="lorc/ghost" size={CARD_HAZARD_ICON_SIZE - 1} color="#6D28D9" noShadow />
          </View>
        ),
      });
    }

    if (isSticky) {
      leftChips.push({
        key: 'sticky',
        priority: 26,
        summary: `Sticky ${stickyHits}`,
        width: badgeWidth(`${stickyHits}`, { textScale, icon: 11, pad: 5 }),
        node: (
          <View key="sticky" testID="card-sticky-badge" pointerEvents="none" style={[styles.stateIndicator, styles.stickyChip, chipH]}>
            <View testID="card-sticky-drop"><Icon name={CARD_MARKS.sticky.icon} size={12} noShadow /></View>
            <Text style={[styles.stickyChipLabel, { fontSize: scaled11 }]}>{`${stickyHits}`}</Text>
          </View>
        ),
      });
    }

    if (markFlavor) {
      const { icon, label, cracked } = markChipMeta(markFlavor, card, totalMarkCount);
      const isWarmBounty = markFlavor === 'pinata' || markFlavor === 'chest';
      const markSummary = markFlavor === 'pinata' ? (cracked ? 'Piñata (cracked)' : 'Piñata') : markFlavor === 'chest' ? 'Chest' : 'Marked';
      leftChips.push({
        key: 'mark',
        priority: markFlavor === 'pinata' ? 18 : 21.5,
        summary: markSummary,
        width: badgeWidth(label ?? '', { textScale, icon: CARD_HAZARD_ICON_SIZE, pad: 7 }),
        node: (
          <View key="mark" testID="card-marked-badge" pointerEvents="none" style={[styles.stateIndicator, styles.markChip, isWarmBounty && styles.bountyMarkBorder, cracked && styles.bountyCrackedBorder, chipH]}>
            {isWarmBounty && <View pointerEvents="none" style={[styles.bountyMarkInner, cracked && styles.bountyCrackedInner]} />}
            <View style={styles.markChipContent}>
              <Icon name={icon} size={CARD_HAZARD_ICON_SIZE} color={isWarmBounty ? (cracked ? '#9A3412' : '#8C4B2B') : '#FFFFFF'} noShadow />
              {label && <Text style={[isWarmBounty ? (cracked ? styles.bountyCrackedLabel : styles.bountyMarkChipLabel) : styles.markChipLabel, { fontSize: scaled11 }]}>{label}</Text>}
            </View>
          </View>
        ),
      });
    }

    if (isTwin) {
      leftChips.push({
        key: 'twin',
        priority: 43,
        summary: 'Twin',
        width: badgeWidth('', { textScale, icon: CARD_HAZARD_ICON_SIZE }),
        node: (
          <View key="twin" testID="card-twin-badge" pointerEvents="none" style={[styles.stateIndicator, styles.twinChip, chipH]}>
            <Icon name={CARD_MARKS.twin.icon} size={CARD_HAZARD_ICON_SIZE} color={CARD_MARKS.twin.ink} noShadow />
          </View>
        ),
      });
    }

    // Secondary stamps (beyond the primary bottom-right anchor)
    const extraStamps = orchardChip ? stampChips : stampChips.slice(1);
    leftChips.push(...extraStamps);

    const bottomRail = !badges.compact
      ? layoutBottomRail({
          railW: badges.railW,
          powerW,
          rightAnchorW: primaryBottomRightAnchor?.width ?? 0,
          hasLeftChips: leftChips.length > 0,
        })
      : layoutBottomRail({
          railW: badges.railW,
          powerW,
          rightAnchorW: 0,
          hasLeftChips: leftChips.length > 0 || Boolean(primaryBottomRightAnchor),
        });

    const anchorInBottomRight = !badges.compact && bottomRail.keepRightAnchor ? primaryBottomRightAnchor : null;
    if (!anchorInBottomRight && primaryBottomRightAnchor) {
      leftChips.push(primaryBottomRightAnchor);
    }

    leftChips.sort((a, b) => a.priority - b.priority);
    return { anchorInBottomRight, leftChips, bottomRail };
  };

  const { anchorInBottomRight, leftChips, bottomRail } = buildBottomChips();

  const handleToggleOverflow = useCallback(() => {
    setOverflowOpen(prev => {
      const next = !prev;
      if (overflowTimerRef.current) clearTimeout(overflowTimerRef.current);
      overflowTimerRef.current = next ? setTimeout(() => { overflowTimerRef.current = null; setOverflowOpen(false); }, 2600) : null;
      return next;
    });
  }, []);

  const topLeftBadges = (coinIcon: boolean, includeCoin = true) => (includeCoin ? hasTopLeftBadges : hasLeadTopLeft) ? (
    <CardTopLeftBadges
      cbColorCode={cbColorCode} cbShapeColor={cbShapeColor} isWildNumber={isWildNumber} isGoldFoil={showFoilTag}
      layout={badges} coinIcon={coinIcon} bonusMoney={card.bonusMoney} hasCoinBadge={includeCoin && hasCoinBadge} withTestIds textScale={textScale}
    />
  ) : null;

  const holoBadge = isHolo && (badges.compact || topRail?.showHolo) ? (
    <CardHoloBadge
      allowPressMotion={allowPressMotion} textScale={textScale} layout={badges}
      word={Boolean(topRail?.showHoloWord)} left={RAIL_EDGE + (topLeftW ? topLeftW + BADGE_GAP : 0)}
    />
  ) : null;

  const renderBottomLeftTray = () => {
    if (leftChips.length === 0 && !(badges.compact && (hasLeadTopLeft || isHolo))) return null;
    let room = bottomRail.leftAvailableW;
    let fold = { holo: true, coinIcon: true, pill: true };
    if (badges.compact) {
      const fixedLeadCodes = cbW + (cbW && wildNumW ? BADGE_GAP : 0) + wildNumW;
      const allCoinsW = goldFoilW + (goldFoilW && leadCoinW ? BADGE_GAP : 0) + leadCoinW;
      const coinIconShrink = (showFoilTag ? 12 : 0) + (leadCoinW > 0 ? 12 : 0);
      const holoW = isHolo ? badges.railH : 0;
      const chipsW = leftChips.length === 0 ? 0 : hasCriticalHazard ? leftChips[0].width : leftChips.length === 1 ? Math.min(leftChips[0].width, PILL_W) : PILL_W;
      fold = foldRail({ railW: badges.railW, coinW: allCoinsW, codesW: fixedLeadCodes, holoW, powerW, chipsW, coinIconW: coinIconShrink || 12 });
      const leadW = leadTopLeftW - (allCoinsW && !fold.coinIcon ? coinIconShrink : 0);
      room -= (leadW ? leadW + BADGE_GAP : 0) + (holoW && fold.holo ? holoW + BADGE_GAP : 0);
    }
    let shownCount = fitBadges(leftChips.map(c => c.width), Math.max(0, room), MAX_VISIBLE_STATE_CHIPS);
    const hasOtherBottomItems = Boolean(
      powerW > 0 || anchorInBottomRight || (badges.compact && (hasLeadTopLeft || (isHolo && fold.holo))),
    );
    // Never collapse a card's sole chip into an empty "+1" overflow pill when it owns the rail or fits cleanly.
    const soleChip = shownCount === 0 && leftChips.length === 1 && (!hasOtherBottomItems || leftChips[0].width <= room);
    // No room for both the foe's mark and the "+2" pill: the mark stays.
    const markOnly = shownCount === 0 && hasCriticalHazard && leftChips.length > 0 && leftChips[0].width <= room;
    if (soleChip || markOnly) shownCount = 1;
    const shown = leftChips.slice(0, shownCount);
    const hidden = leftChips.slice(shownCount);
    const overflow = hidden.length;
    const hiddenSummary = hidden.map(c => c.summary).join(', ');
    const trayMaxW = Number.isFinite(badges.railW) ? Math.max(PILL_W, bottomRail.leftAvailableW) : undefined;
    const showOverflowPill = overflow > 0 && fold.pill && !markOnly && !soleChip && (shownCount > 0 || PILL_W <= room);
    return (
      <View style={[styles.stateIndicatorContainer, { bottom: badges.edge, maxWidth: trayMaxW }]} pointerEvents="box-none">
        {overflowOpen && overflow > 0 && (
          <View testID="card-state-overflow-popover" pointerEvents="none" style={styles.overflowPopover}>
            <Text style={[styles.overflowPopoverText, { fontSize: scaled11 }]} numberOfLines={2}>
              {hidden.map(c => c.summary).join(' · ')}
            </Text>
          </View>
        )}
        {badges.compact && topLeftBadges(fold.coinIcon, !deferCoinToTray)}
        {badges.compact && fold.holo && holoBadge}
        {shown.map(c => c.node)}
        {showOverflowPill && (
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

  const wildTestId = isWildColor
    ? 'card-wild-color'
    : isWildShape
      ? 'card-wild-shape'
      : isWildNumber
        ? 'card-wild-number'
        : isWildShading
          ? 'card-wild-shading'
          : undefined;

  const shapeBody = (
    <View nativeID="card-shapes" testID={wildTestId} style={[styles.shapesContainer, { paddingTop: badges.reserveTop, paddingBottom: badges.reserveBottom }]}>
      {isSteel ? (
        <SteelCoverplateFace compact={badges.compact} textScale={textScale} withTestIds />
      ) : isFrozenCover ? (
        <FrozenIceFace turns={frozenTurns} compact={badges.compact} textScale={textScale} withTestIds />
      ) : isCrystalCover ? (
        <CrystalLockFace hits={crystalHits} compact={badges.compact} textScale={textScale} withTestIds />
      ) : isWildFace ? (
        <View testID="card-wild" style={styles.wildContent}>
          <Icon name={isFullPhantomWild ? 'lorc/ghost' : 'delapouite/card-joker'} size={badges.compact ? 28 : 38} color="#4C1D95" noShadow />
          <Text style={[styles.wildText, { fontSize: scaled11 }]}>{isFullPhantomWild ? 'PHANTOM' : 'WILD'}</Text>
        </View>
      ) : isSpaciousSingle ? (
        <View style={[styles.shapeContainer, getSpaciousShapeStyle(true, shape, isWildShape), badges.reserveBottom > 0 && styles.shapeContainerTight]}>
          <CardShapesSvg
            shape={shape} color={color} number={1} shading={shading} patternUid={shapeUid}
            singleCell wildMask={effectiveWildMask} colorblind={colorblind}
          />
        </View>
      ) : (
        <CardShapesSvg
          shape={shape} color={color} number={number} shading={shading} patternUid={shapeUid}
          tight={badges.reserveBottom > 0} wildMask={effectiveWildMask} colorblind={colorblind}
        />
      )}
    </View>
  );

  const a11yLabel = isSteel
    ? 'steel dud, unmatchable, plus 30 percent damage while on board'
    : isFrozenCover
      ? [
          `frozen card, unmatchable, ${frozenTurns} ${frozenTurns === 1 ? 'match' : 'matches'} left to thaw`,
          card.isGoldenBall && 'golden ball',
          (card.bonusPoints ?? 0) > 0 && `plus ${card.bonusPoints} power when thawed`,
        ].filter(Boolean).join(', ')
      : isCrystalCover
        ? `crystal locked card, unmatchable, ${crystalHits} ${crystalHits === 1 ? 'hit' : 'hits'} left to crack`
        : [
            `${isWildNumber ? 'any count' : number} ${isWildColor ? 'any color' : cardColorLabel(color, colorblind)} ${isWildShading ? 'any shading' : shading} ${isWildShape ? 'any shape star' : formatShapeName(shape).toLowerCase()}`,
            card.isWild && 'full wildcard, half damage',
            card.phantomWildOverlay && 'phantom wild',
            isGlass && 'glass card, double damage',
            isGoldFoil && 'gold foil, double coins',
            isHolo && 'holo card, plus 15 percent damage',
            retriggerCountOf(card) > 0 && `retriggers ${retriggerCountOf(card)} times`,
            effectiveLethalKind === 'guillotine_crown' && (effectiveBombSec !== null ? `deadly guillotine crown trap, ${Math.ceil(effectiveBombSec)} seconds left` : 'deadly guillotine crown trap'),
            effectiveLethalKind === 'clockwork_snare' && (effectiveBombSec !== null ? `deadly clockwork snare trap, ${Math.ceil(effectiveBombSec)} seconds left` : 'deadly clockwork snare trap'),
            card.isBombedChest && (effectiveBombSec !== null ? `bombed chest trap, ${Math.ceil(effectiveBombSec)} seconds left` : 'bombed chest trap'),
            card.isCursedChest && 'cursed chest, costs 15 seconds',
            !effectiveLethalKind && !card.isBombedChest && effectiveBombSec !== null && `bomb trap ${Math.ceil(effectiveBombSec)} seconds`,
            card.isTrapSpike && 'spike trap, costs a heart',
            card.isBrainCard && 'Brain card',
            card.isGleam && `shiny card, plus ${GLEAM_WARMUP_COINS} coins`,
            (card.goldenEgg || card.orchardKind === 'golden_egg') &&
              (eggStoredStep > 0
                ? (card.orchardStacks ?? 0) > 0
                  ? `golden motherlode egg, plus ${Math.round((card.orchardStacks ?? 0) * eggStoredStep)} stored damage`
                  : 'golden motherlode egg, grows each match until matched'
                : 'fragile golden egg, avoid matching'),
            card.orchardKind === 'bonsai' && `bonsai sapling ${Math.min(treeSets, card.orchardStacks ?? 0)} of ${treeSets}`,
            card.isGoldenBall && 'golden ball, 4 times damage',
            isGleamActive && 'gleam bonus card, plus 10 coins',
            pictureMarks.length > 0 && pictureMarks.map(mark => CARD_MARKS[mark].name).join(', '),
            isTwin && 'twin',
            card.orchardKind === 'greedy_chest' &&
              `chest with ${Math.round(card.chest ?? 0)} damage${(card.chestCoins ?? 0) > 0 ? ` and ${Math.round(card.chestCoins!)} coins` : ''}`,
            card.orchardKind === 'piggy_nest' && 'piggy nest',
            card.orchardKind === 'chrysalis' && `chrysalis ${card.orchardStacks ?? 0} of 3`,
            markFlavor && !isPinata && (totalMarkCount > 1 ? `marked, ${totalMarkCount} marks` : 'marked'),
            isSticky && (stickyHits <= 1 ? 'sticky, clears on next Match' : `sticky, ${stickyHits} Matches to clear`),
            isConnected && 'linked card',
            isPinata && `piñata plus ${Math.round(card.bounty ?? 0)}, ${pinataHits <= 1 ? 'cracked, breaks on next Match' : `${pinataHits} Matches to break`}`,
          ].filter(Boolean).join(', ');

  // Strictly max 1 calm surface wash; unmatchable coverplates take precedence; ZERO non-selection card borders!
  const surfaceWashStyle = isSteel
    ? styles.steelSurfaceBg
    : isFrozenCover
      ? styles.frostWashBg
      : isCrystalCover
        ? styles.crystalLockWashBg
        : isGlass
          ? styles.glassSurfaceBg
          : isGoldFoil
            ? styles.goldSurfaceBg
            : isHolo && !isHint
              ? styles.holoLightBg
              : isGoldenEggCard && !isHint
                ? styles.goldenEggWashBg
                : (card.isWild || card.phantomWildOverlay) && !isHint
                  ? styles.wildWashBg
                  : isGleamActive && !isHint
                    ? styles.gleamWashBg
                    : undefined;

  const hasBottomRightCluster = Boolean((card.bonusPoints ?? 0) > 0 || anchorInBottomRight);

  const pressableCard = (
    <Pressable
      testID={CARD_TEST_ID(card)}
      // On Web, inner state-overflow chips also use accessibilityRole="button"; omit role on Web
      // so react-native-web keeps a <div> (avoiding React 19 nested <button> hydration errors)
      // while preserving native iOS/Android VoiceOver/TalkBack button semantics.
      accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected, disabled }}
      style={[
        styles.card,
        surfaceWashStyle,
        selected && styles.selected,
        isHint && !selected && styles.hint,
        disabled && styles.disabled,
        isHovered && !selected && !disabled && styles.hoveredCard,
        !disabled ? WEB_POINTER : undefined,
      ]}
      onPressIn={handlePressIn} onPressOut={handlePressOut} onPress={handlePress}
      disabled={disabled} hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
      {...(finePointer ? webHoverProps(handleHoverIn, handleHoverOut) : undefined)}
    >
      <CardSurfaceLayers
        material={material}
        holo={isHolo}
        frozen={isFrozenCover}
        crystalLocked={isCrystalCover}
        goldenEgg={isGoldenEggCard}
        wildFace={isWildFace}
        hintWash={isHint && !selected}
        isWildNumber={isWildNumber}
        withRimTestId
      />

      {!badges.compact && topLeftBadges(true)}
      {!badges.compact && holoBadge}
      {!badges.compact && placedTopRight && primaryTopRight && (
        <View testID="card-top-right-badge" pointerEvents="none" style={[styles.topRightRow, { top: badges.railTop }]}>
          {primaryTopRight.node}
        </View>
      )}

      {shapeBody}
      {renderBottomLeftTray()}

      {hasBottomRightCluster && (
        <View style={[styles.bottomRightRow, { bottom: badges.edge }]} pointerEvents="none">
          {anchorInBottomRight?.node}
          {(card.bonusPoints ?? 0) > 0 && (
            <View testID="card-power-badge" style={[styles.powerBadge, chipH]} pointerEvents="none">
              <Text style={[styles.powerBadgeText, { fontSize: scaled11 }]}>+{card.bonusPoints}</Text>
            </View>
          )}
        </View>
      )}

      {selected && !hideSelectionCheck && (
        <>
          <View testID="card-selected-ring" pointerEvents="none" style={[styles.selectedInnerRing, !isHolo && styles.selectedPaperWash]} />
          <View testID="card-selected-check" pointerEvents="none" style={[styles.selectedCheckPip, badges.compact ? styles.selectedCheckPipCorner : styles.selectedCheckPipFoot, styles.selectedCheckPipCircle]}>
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
  card: VisualCard; disabled?: boolean; instanceKey?: string; spaciousSingle?: boolean;
  /** Size the card is drawn at, so its badges sit where the board's card had them. */
  cellW?: number; cellH?: number;
  wildMask?: WildTraitMask;
  /** The paper and the shapes alone, for a page that tells the rest beside the card. Only the colorblind letter stays. */
  bare?: boolean;
}> = memo(function StaticCardFace({ card, disabled = false, instanceKey, spaciousSingle = false, cellW, cellH, wildMask, bare = false }) {
  const { shape, color, number, shading } = card;
  const colorblind = getColorblindMode();
  const material: CardMaterial = card.material ?? 'paper';
  const frozenTurns = card.frozen ?? 0;
  const crystalHits = Math.max(1, card.crystalHitsLeft ?? 3);
  const isSteel = material === 'steel';
  const isFrozenCover = !isSteel && frozenTurns > 0;
  const isCrystalCover = !isSteel && !isFrozenCover && Boolean(card.isCrystalLocked);
  const hasLockedCover = isSteel || isFrozenCover || isCrystalCover;
  const isGlass = material === 'glass' && !hasLockedCover;
  const isGoldFoil = material === 'gold' && !hasLockedCover;
  const isHolo = Boolean(card.holo) && !hasLockedCover;
  const holoTag = isHolo && !bare;
  const foilTag = isGoldFoil && !bare;
  const isGoldenEggCard = Boolean(card.goldenEgg || card.orchardKind === 'golden_egg') && !hasLockedCover;
  const effectiveWildMask = hasLockedCover ? undefined : resolveEffectiveWildMask(card, wildMask);
  const isWildColor = Boolean(effectiveWildMask?.color);
  const isWildShape = Boolean(effectiveWildMask?.shape);
  const isWildNumber = Boolean(effectiveWildMask?.number);
  const isFullPhantomWild = !hasLockedCover && Boolean(card.phantomWildOverlay && !card.phantomWildTrait && !card.isWild);
  const isWildFace = !hasLockedCover && (Boolean(card.isWild) || isFullPhantomWild);

  const cbColorCode = colorblind && !card.isWild && !hasLockedCover && !isFullPhantomWild
    ? (isWildColor ? 'O·B·P' : cardColorCode(color, true))
    : '';
  const cbShapeColor = isWildColor ? PAPER.ink : cardColorHex(color, undefined, true);
  const hasCoinBadge = !bare && !hasLockedCover && (card.bonusMoney ?? 0) > 0;
  const safeId = card.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const patternUid = instanceKey ? `st-${safeId}-${instanceKey}` : `st-${safeId}`;
  const isSpaciousSingle = (spaciousSingle && number === 1) || isWildNumber;
  const textScale = getTextScale();
  const scaled11 = scaleText(11, textScale);
  const hasPower = !bare && (card.bonusPoints ?? 0) > 0;
  const wildCountTag = isWildNumber && !bare;
  const hasTopLeft = Boolean(cbColorCode || wildCountTag || foilTag || hasCoinBadge);
  const retrigger = retriggerCountOf(card);
  const hasTopRight = !hasLockedCover && Boolean(retrigger > 0 || card.isWild || isGlass);
  const badges = {
    ...cardBadgeLayout({ cellW, cellH, textScale, hasTop: hasTopLeft || holoTag || hasTopRight, hasBottom: hasPower }),
    ...(bare && !hasTopLeft ? { reserveTop: 0, reserveBottom: 0 } : null),
  };
  const chipH: ViewStyle = { minHeight: 0, height: badges.railH };

  const leftParts = [
    cbColorCode ? badgeWidth(cbColorCode, { textScale, pad: 3 }) : 0,
    wildCountTag ? badgeWidth('1·2·3', { textScale, pad: 4 }) : 0,
    foilTag ? badgeWidth('2×¢', { textScale, icon: 10, pad: 4 }) : 0,
    hasCoinBadge ? badgeWidth(`+${formatCoins(card.bonusMoney ?? 0)}`, { textScale, icon: 10, pad: 5 }) : 0,
  ].filter(w => w > 0);
  const topLeftW = leftParts.reduce((s, w) => s + w, 0) + BADGE_GAP * Math.max(0, leftParts.length - 1);
  const topRightCandidates = buildTopRightCandidates(card, card.bombCountdownSec ?? null, chipH, scaled11, textScale, false, badges.compact, hasLockedCover);
  const primaryTopRight = topRightCandidates[0] ?? null;
  const topRail = !badges.compact
    ? layoutTopRail({
        railW: badges.railW,
        leftW: topLeftW,
        rightW: primaryTopRight?.width ?? 0,
        hasHolo: holoTag,
        holoWordW: badgeWidth('HOLO', { textScale, icon: 10, pad: 5 }),
        holoIconW: badges.railH,
      })
    : null;

  const holoWord = Boolean(topRail?.showHoloWord);
  const topBadges = (
    <>
      {hasTopLeft && (
        <CardTopLeftBadges
          cbColorCode={cbColorCode} cbShapeColor={cbShapeColor} isWildNumber={wildCountTag} isGoldFoil={foilTag}
          layout={badges} textScale={textScale} bonusMoney={card.bonusMoney} hasCoinBadge={hasCoinBadge}
        />
      )}
      {holoTag && (badges.compact || topRail?.showHolo) && (
        <View style={[styles.badge, styles.holoBadge, holoPlace(badges, RAIL_EDGE + (topLeftW ? topLeftW + BADGE_GAP : 0))]} pointerEvents="none">
          <Icon name="delapouite/sparkles" size={holoWord ? 10 : 12} color="#FFFFFF" noShadow />
          {holoWord && <Text style={[styles.holoBadgeText, { fontSize: scaled11 }]} numberOfLines={1}>HOLO</Text>}
        </View>
      )}
    </>
  );

  const surfaceWashStyle = isSteel
    ? styles.steelSurfaceBg
    : isFrozenCover
      ? styles.frostWashBg
      : isCrystalCover
        ? styles.crystalLockWashBg
        : isGlass
          ? styles.glassSurfaceBg
          : isGoldFoil
            ? styles.goldSurfaceBg
            : isHolo
              ? styles.holoLightBg
              : isGoldenEggCard
                ? styles.goldenEggWashBg
                : (card.isWild || card.phantomWildOverlay)
                  ? styles.wildWashBg
                  : undefined;

  const staticA11yLabel = isWildFace
    ? 'Wild card'
    : `${number} ${shading} ${cardColorLabel(color, colorblind)} ${formatShapeName(shape).toLowerCase()}${number > 1 ? 's' : ''}`;

  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={staticA11yLabel}
      testID={CARD_TEST_ID(card)}
      style={[styles.card, surfaceWashStyle, disabled && styles.disabled]}
    >
      <CardSurfaceLayers
        material={material}
        holo={isHolo}
        frozen={isFrozenCover}
        crystalLocked={isCrystalCover}
        goldenEgg={isGoldenEggCard}
        wildFace={isWildFace}
        isWildNumber={isWildNumber}
      />
      {badges.compact ? <View style={[styles.stateIndicatorContainer, { bottom: badges.edge }]} pointerEvents="none">{topBadges}</View> : topBadges}
      {!bare && !badges.compact && topRail?.showRight && primaryTopRight && (
        <View pointerEvents="none" style={[styles.topRightRow, { top: badges.railTop }]}>
          {primaryTopRight.node}
        </View>
      )}
      {hasPower && (
        <View style={[styles.bottomRightRow, { bottom: badges.edge }]} pointerEvents="none">
          <View style={[styles.powerBadge, chipH]} pointerEvents="none">
            <Text style={[styles.powerBadgeText, { fontSize: scaled11 }]}>+{card.bonusPoints}</Text>
          </View>
        </View>
      )}
      <View style={[styles.shapesContainer, { paddingTop: badges.reserveTop, paddingBottom: badges.reserveBottom }]}>
        {isSteel ? (
          <SteelCoverplateFace compact={badges.compact} textScale={textScale} withTestIds={false} />
        ) : isFrozenCover ? (
          <FrozenIceFace turns={frozenTurns} compact={badges.compact} textScale={textScale} withTestIds={false} />
        ) : isCrystalCover ? (
          <CrystalLockFace hits={crystalHits} compact={badges.compact} textScale={textScale} withTestIds={false} />
        ) : isWildFace ? (
          <View style={styles.wildContent}>
            <Icon name={isFullPhantomWild ? 'lorc/ghost' : 'delapouite/card-joker'} size={badges.compact ? 28 : 38} color="#4C1D95" noShadow />
            <Text style={styles.wildText}>{isFullPhantomWild ? 'PHANTOM' : 'WILD'}</Text>
          </View>
        ) : isSpaciousSingle ? (
          <View style={[styles.shapeContainer, getSpaciousShapeStyle(true, shape, isWildShape), badges.reserveBottom > 0 && styles.shapeContainerTight]}>
            <CardShapesSvg
              shape={shape} color={color} number={1} shading={shading} patternUid={patternUid}
              singleCell wildMask={effectiveWildMask} colorblind={colorblind}
            />
          </View>
        ) : (
          <CardShapesSvg
            shape={shape} color={color} number={number} shading={shading} patternUid={patternUid}
            tight={badges.reserveBottom > 0} wildMask={effectiveWildMask} colorblind={colorblind}
          />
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
  bottomRightRow: { position: 'absolute', right: RAIL_EDGE, flexDirection: 'row', alignItems: 'center', gap: BADGE_GAP, zIndex: 16 },
  topRightRow: { position: 'absolute', right: RAIL_EDGE, flexDirection: 'row', alignItems: 'center', gap: BADGE_GAP, zIndex: 16 },
  powerBadge: {
    borderRadius: 9, backgroundColor: '#FFEDD5', borderWidth: 1.25, borderBottomWidth: 2,
    borderColor: '#EA580C', borderBottomColor: '#9A3412', paddingHorizontal: 5.5, ...CENTER, ...PAPER_SHADOW.sm,
  },
  powerBadgeText: { fontSize: 11, fontWeight: '900', color: '#9A3412', ...TABULAR },
  topLeftInRail: { position: 'relative', top: 0, left: 0 },
  topLeftRow: { position: 'absolute', left: RAIL_EDGE, flexDirection: 'row', alignItems: 'center', gap: BADGE_GAP, zIndex: 16 },
  coinBadge: { flexDirection: 'row', gap: 2, minWidth: 24, minHeight: 18, borderRadius: RADIUS.button, paddingHorizontal: 4, ...CENTER, backgroundColor: '#FEF08A', borderWidth: 1, borderColor: '#CA8A04' },
  coinBadgeText: { fontSize: 11, fontWeight: '900', color: '#713F12' },
  goldFoilBadge: { flexDirection: 'row', gap: 2, minWidth: 24, minHeight: 18, borderRadius: RADIUS.button, paddingHorizontal: 4, ...CENTER, backgroundColor: '#B45309', borderWidth: 1.15, borderColor: '#FDE68A' },
  goldFoilBadgeText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', color: '#FFFBEB', ...TABULAR },
  wildNumberPill: { borderRadius: 6, paddingHorizontal: 4, ...CENTER, backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#0F172A' },
  wildNumberPillText: { flexShrink: 1, fontSize: 10, fontWeight: '900', color: '#F8FAFC', letterSpacing: 0.2, ...TABULAR },
  colorblindBadge: { minWidth: 18, minHeight: 18, borderRadius: 4, borderWidth: 1.5, ...CENTER, paddingHorizontal: 2.5 },
  colorblindBadgeText: { fontSize: 11, lineHeight: 13, fontWeight: '900' },
  // Distinct non-colliding material washes (ZERO border overrides — borders belong ONLY to selection!)
  holoLightBg: { backgroundColor: '#F2E4FF' },
  glassSurfaceBg: { backgroundColor: '#DCF9EF' },
  goldSurfaceBg: { backgroundColor: '#FDEAA0' },
  steelSurfaceBg: { backgroundColor: '#C0CBD7' },
  goldenEggWashBg: { backgroundColor: '#FEF3C7' },
  frostWashBg: { backgroundColor: '#A8DEF9' },
  crystalLockWashBg: { backgroundColor: '#DDD2FB' },
  wildWashBg: { backgroundColor: '#E8E1FE' },
  gleamWashBg: { backgroundColor: '#FEF9C3' },
  holoBadge: { flexDirection: 'row', gap: 2, minHeight: 19, minWidth: 0, paddingHorizontal: 4.5, backgroundColor: '#6D28D9', borderColor: '#DDD6FE' },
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
  // Over the badges, as the badges are over the wash: what lies on a card has to be read while it is picked.
  selectedCheckPip: { position: 'absolute', borderRadius: 9, backgroundColor: COLORS.deepOnyx, borderWidth: 1, borderColor: COLORS.actionYellow, ...CENTER, zIndex: 17 },
  selectedCheckPipFoot: { bottom: -10, alignSelf: 'center' },
  // A short card has all its badges along the bottom.
  selectedCheckPipCorner: { top: -7, right: -6 },
  selectedCheckPipCircle: { minWidth: 18, minHeight: 18, paddingHorizontal: 2 },
  selectedCheckText: { flexShrink: 1, fontSize: 11, lineHeight: 13, fontWeight: '900', color: COLORS.actionYellow },
  hint: { backgroundColor: '#FBE588', borderTopColor: '#DFBF58', borderLeftColor: '#D4B24A', borderRightColor: '#D4B24A', borderBottomColor: '#C8A444', ...PAPER_SHADOW.md },
  wildContent: { ...CENTER, gap: 2 },
  wildText: { fontSize: 11, fontWeight: '900', letterSpacing: 1, color: '#4C1D95' },
  steelRivet: { position: 'absolute', width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#94A3B8', borderWidth: 1.25, borderColor: '#334155' },
  steelRivetTL: { top: 6, left: 6 },
  steelRivetTR: { top: 6, right: 6 },
  steelRivetBL: { bottom: 6, left: 6 },
  steelRivetBR: { bottom: 6, right: 6 },
  coverplateFace: { ...CENTER, gap: 2.5 },
  coverplateTitle: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.9 },
  steelTitle: { color: '#1E293B' },
  frozenTitle: { color: '#0C4A6E' },
  crystalTitle: { color: '#4C1D95' },
  steelMultiplierPill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#64748B' },
  steelMultiplierText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#F8FAFC', ...TABULAR },
  frozenLockPill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: '#0369A1', borderWidth: 1, borderColor: '#BAE6FD' },
  frozenLockPillText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#F0F9FF', ...TABULAR },
  crystalLockPill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: '#5B21B6', borderWidth: 1, borderColor: '#DDD6FE' },
  crystalLockPillText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#F5F3FF', ...TABULAR },
  stateIndicatorContainer: { position: 'absolute', bottom: RAIL_EDGE, left: RAIL_EDGE, flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap', gap: BADGE_GAP, zIndex: 16 },
  stateIndicator: {
    minWidth: 18, minHeight: 19, borderRadius: 9.5, flexDirection: 'row', gap: 2, paddingHorizontal: 3.5,
    backgroundColor: 'rgba(250, 245, 232, 0.96)', ...CENTER, borderWidth: 1.15, borderBottomWidth: 1.8,
    borderColor: '#C2A882', borderBottomColor: '#9E825C', ...PAPER_SHADOW.sm,
  },
  stateIndicatorLabel: { fontSize: 11, fontWeight: '900', ...TABULAR, paddingRight: 1 },
  retriggerChip: { backgroundColor: '#EEF2FF', borderColor: '#4F46E5', borderBottomColor: '#312E81', paddingHorizontal: 4.5 },
  retriggerText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#312E81', ...TABULAR },
  trapBombChip: { backgroundColor: '#B42318', borderColor: '#FECACA', borderBottomColor: '#7F1D1D', paddingHorizontal: 4.5 },
  trapBombText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#FFFFFF', ...TABULAR },
  lethalTrapChip: { backgroundColor: '#450A0A', borderWidth: 1.5, borderColor: '#FDE047', borderBottomColor: '#CA8A04', paddingHorizontal: 5 },
  lethalTrapText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#FEF08A', letterSpacing: 0.2, ...TABULAR },
  trapSpikeChip: { backgroundColor: '#FEE2E2', borderColor: '#DC2626', borderBottomColor: '#991B1B', paddingHorizontal: 4 },
  trapSpikeText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#991B1B', ...TABULAR },
  brainChip: { backgroundColor: '#6D28D9', borderColor: '#C4B5FD', borderBottomColor: '#4C1D95', paddingHorizontal: 4 },
  brainText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  gleamChip: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B', borderBottomColor: '#B45309', paddingHorizontal: 4 },
  gleamText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#78350F', ...TABULAR },
  wildHalfChip: { backgroundColor: '#EDE9FE', borderColor: '#6D28D9', borderBottomColor: '#4C1D95', paddingHorizontal: 5 },
  wildHalfText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#4C1D95' },
  glassChip: { backgroundColor: '#0F766E', borderColor: '#99F6E4', borderBottomColor: '#115E59', paddingHorizontal: 4.5 },
  glassChipText: { flexShrink: 1, fontSize: 10, fontWeight: '900', color: '#FFFFFF', ...TABULAR },
  goldenBallChip: { backgroundColor: '#FEF08A', borderColor: '#CA8A04', borderBottomColor: '#854D0E', paddingHorizontal: 4.5 },
  goldenBallText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#92400E', ...TABULAR },
  twinChip: { backgroundColor: '#F3E8FF', borderColor: '#A855F7', borderBottomColor: '#6B21A8', paddingHorizontal: 4 },
  phantomChip: { backgroundColor: '#EDE9FE', borderColor: '#8B5CF6', borderBottomColor: '#5B21B6', paddingHorizontal: 4 },
  orchardGreenChip: { backgroundColor: '#DCFCE7', borderColor: '#16A34A', borderBottomColor: '#166534', paddingHorizontal: 4.5 },
  orchardGreenText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#166534', ...TABULAR },
  orchardPrismChip: { backgroundColor: '#F3E8FF', borderColor: '#7C3AED', borderBottomColor: '#5B21B6', paddingHorizontal: 4.5 },
  orchardPrismText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#5B21B6', ...TABULAR },
  orchardCompactChip: { paddingHorizontal: 3, maxWidth: '100%' },
  markChip: { position: 'relative', minWidth: 22, minHeight: 21, borderRadius: 10.5, paddingHorizontal: 5, backgroundColor: COLORS.redSurface, borderWidth: 1.5, borderBottomWidth: 2.2, borderColor: '#FECACA', borderBottomColor: '#7F1D1D', overflow: 'hidden' },
  markChipContent: { position: 'relative', zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: 2 },
  markChipLabel: { fontSize: 11, fontWeight: '900', color: '#FFFFFF', ...TABULAR, paddingRight: 1 },
  bountyMarkBorder: { borderColor: '#C6A679', borderBottomColor: '#A38357', paddingHorizontal: 5 },
  bountyCrackedBorder: { borderColor: '#D97706', borderBottomColor: '#9A3412' },
  bountyMarkInner: { ...StyleSheet.absoluteFillObject, backgroundColor: '#F7EEDC', borderRadius: 9 },
  bountyCrackedInner: { backgroundColor: '#FEF08A' },
  bountyMarkChipLabel: { fontSize: 11, fontWeight: '900', color: '#6E381C', ...TABULAR, paddingRight: 1 },
  bountyCrackedLabel: { fontSize: 11, fontWeight: '900', color: '#9A3412', ...TABULAR, paddingRight: 1 },
  stickyChip: { minWidth: 20, minHeight: 20, borderRadius: 10, paddingHorizontal: 4.5, backgroundColor: '#FEF3C7', borderColor: '#D97706', borderBottomColor: '#92400E' },
  stickyChipLabel: { fontSize: 11, fontWeight: '900', color: '#78350F', ...TABULAR, paddingRight: 1 },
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
  badge: { position: 'absolute', borderRadius: RADIUS.button, minWidth: 20, minHeight: 20, paddingHorizontal: 4, ...CENTER, zIndex: 16, borderWidth: 1, borderColor: COLORS.slateCharcoal },
  hoveredCard: { shadowRadius: 8, shadowOpacity: 0.18 },
  goldenEggChip: { flexDirection: 'row', alignItems: 'center', gap: 2.5, backgroundColor: '#FEF9C3', borderWidth: 1.4, borderColor: '#CA8A04', paddingHorizontal: 5 },
  goldenEggChipText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#854D0E', letterSpacing: 0.2 },
});

const areWildMasksEqual = (a?: WildTraitMask, b?: WildTraitMask): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.color === b.color && a.shape === b.shape && a.number === b.number && a.shading === b.shading;
};

const areStampsEqual = (a?: readonly CardStamp[], b?: readonly CardStamp[]): boolean => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

const areCardsShallowEqual = (a: VisualCard, b: VisualCard): boolean => {
  if (a === b) return true;
  const keysA = Object.keys(a) as (keyof VisualCard)[];
  if (keysA.length !== Object.keys(b).length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (key === 'wildMask') {
      if (!areWildMasksEqual(a.wildMask, b.wildMask)) return false;
    } else if (key === 'stamps') {
      if (!areStampsEqual(a.stamps, b.stamps)) return false;
    } else if (!Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
};

const areCardPropsEqual = (p: CardProps, n: CardProps): boolean =>
  p.disabled === n.disabled && p.isConnected === n.isConnected && p.hideSelectionCheck === n.hideSelectionCheck &&
  p.spaciousSingle === n.spaciousSingle && p.selected === n.selected && p.isHint === n.isHint &&
  p.bombCountdownSec === n.bombCountdownSec && p.lethalTrapKind === n.lethalTrapKind && p.isOiled === n.isOiled && p.isGleam === n.isGleam && p.treeSets === n.treeSets && p.eggStoredStep === n.eggStoredStep && p.activateOnPress === n.activateOnPress && p.onClick === n.onClick &&
  areWildMasksEqual(p.wildMask, n.wildMask) &&
  areCardsShallowEqual(p.card, n.card);

export default memo(Card, areCardPropsEqual);
