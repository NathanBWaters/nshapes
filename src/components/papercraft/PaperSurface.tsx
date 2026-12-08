import React, { useId } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, LinearGradient, Path, Rect, Stop, Svg } from 'react-native-svg';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import {
  CorrugatedStrip,
  PaperTextureLayer,
  type PaperTextureTone,
} from '@/utils/paperTextures';

export type PaperSurfaceTone =
  | 'cream'
  | 'creamDeep'
  | 'creamMuted'
  | 'kraft'
  | 'kraftLight'
  | 'gold'
  | 'teal'
  | 'walnut'
  | 'navy'
  | 'crimson'
  | 'sage'
  | 'sky'
  | 'lavender'
  | 'rose';

export type PaperElevation = 'none' | 'sm' | 'md' | 'lg';

export interface PaperSurfaceProps {
  children?: React.ReactNode;
  /** Matte paper stock color. Defaults to `'cream'`. */
  tone?: PaperSurfaceTone;
  /** Render an inset saddle-stitched dashed thread seam. */
  stitched?: boolean;
  /** Custom stitch thread color (auto-derived from `tone` when omitted). */
  stitchColor?: string;
  /** Inset distance in px for the stitched border. Defaults to `4`. */
  stitchInset?: number;
  /** Add a visible fluted corrugated-cardboard bottom edge (`true` = 8px, or explicit px height). */
  corrugatedBottom?: boolean | number;
  /** Soft tabletop drop shadow depth. Defaults to `'sm'`. */
  elevation?: PaperElevation;
  /** Render a dog-eared folded paper corner (`true` / `'br'` bottom-right, or `'tr'` top-right). */
  foldedCorner?: boolean | 'br' | 'tr';
  /** Render a subtle vertical center fold crease shadow (like a folded note card). */
  centerCrease?: boolean;
  /** Outer corner radius. Defaults to `RADIUS.module` (`12`). */
  radius?: number;
  /** Optional custom outer hairline border width. */
  borderWidth?: number;
  /** Optional custom outer border color. */
  borderColor?: string;
  /** Render seamless matte craft-paper texture grain overlay. Defaults to `true`. */
  textured?: boolean;
  /** Optional custom background texture overlay element (overrides default `<PaperTextureLayer />`). */
  textureOverlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

interface ToneSpec {
  bg: string;
  border: string;
  isDark: boolean;
  foldBack: string;
  textureTone: PaperTextureTone;
  textureOpacityWeb: number;
  textureOpacityNative: number;
  textureBlend?: 'normal' | 'multiply' | 'soft-light';
}

const TONE_MAP: Record<PaperSurfaceTone, ToneSpec> = {
  cream: { bg: PAPER.cream, border: '#DDD0BA', isDark: false, foldBack: '#E7DAC2', textureTone: 'cream', textureOpacityWeb: 0.65, textureOpacityNative: 0.55 },
  creamDeep: { bg: PAPER.creamDeep, border: '#D4C3A8', isDark: false, foldBack: '#DFCFAF', textureTone: 'cream', textureOpacityWeb: 0.52, textureOpacityNative: 0.42 },
  creamMuted: { bg: PAPER.creamMuted, border: '#CBB89A', isDark: false, foldBack: '#D8C5A5', textureTone: 'cream', textureOpacityWeb: 0.42, textureOpacityNative: 0.34 },
  kraft: { bg: PAPER.kraft, border: PAPER.kraftDark, isDark: false, foldBack: '#C2A376', textureTone: 'kraft', textureOpacityWeb: 0.72, textureOpacityNative: 0.6 },
  kraftLight: { bg: PAPER.kraftLight, border: PAPER.kraftDark, isDark: false, foldBack: '#D3BA92', textureTone: 'kraft', textureOpacityWeb: 0.48, textureOpacityNative: 0.38 },
  gold: { bg: PAPER.gold, border: PAPER.goldDark, isDark: false, foldBack: '#E3B432', textureTone: 'cream', textureOpacityWeb: 0.24, textureOpacityNative: 0.12, textureBlend: 'multiply' },
  teal: { bg: PAPER.teal, border: PAPER.tealDark, isDark: true, foldBack: '#1B534C', textureTone: 'felt', textureOpacityWeb: 0.42, textureOpacityNative: 0.32 },
  walnut: { bg: PAPER.walnut, border: PAPER.walnutBorder, isDark: true, foldBack: '#362A20', textureTone: 'walnut', textureOpacityWeb: 0.72, textureOpacityNative: 0.6 },
  navy: { bg: PAPER.navy, border: PAPER.navyBorder, isDark: true, foldBack: '#15202B', textureTone: 'navy', textureOpacityWeb: 0.78, textureOpacityNative: 0.65 },
  crimson: { bg: PAPER.crimson, border: PAPER.crimsonDark, isDark: true, foldBack: '#A72E2A', textureTone: 'cream', textureOpacityWeb: 0.18, textureOpacityNative: 0.08, textureBlend: 'multiply' },
  sage: { bg: PAPER.sageHeader, border: '#B2C8A8', isDark: false, foldBack: '#C1D6B8', textureTone: 'cream', textureOpacityWeb: 0.3, textureOpacityNative: 0.16, textureBlend: 'multiply' },
  sky: { bg: PAPER.skyBanner, border: '#A5C7E0', isDark: false, foldBack: '#B8D6EC', textureTone: 'cream', textureOpacityWeb: 0.3, textureOpacityNative: 0.16, textureBlend: 'multiply' },
  lavender: { bg: PAPER.lavenderBanner, border: '#C7B6E0', isDark: false, foldBack: '#D4C6EA', textureTone: 'cream', textureOpacityWeb: 0.3, textureOpacityNative: 0.16, textureBlend: 'multiply' },
  rose: { bg: PAPER.roseBanner, border: '#DFB1AE', isDark: false, foldBack: '#EABEC0', textureTone: 'cream', textureOpacityWeb: 0.3, textureOpacityNative: 0.16, textureBlend: 'multiply' },
};

const ELEVATION_STYLE: Record<PaperElevation, ViewStyle | undefined> = {
  none: undefined,
  sm: PAPER_SHADOW.sm,
  md: PAPER_SHADOW.md,
  lg: PAPER_SHADOW.lg,
};

/**
 * Textured matte cardstock surface with warm top-edge catchlight, optional
 * inset saddle-stitching, folded note corner, vertical fold crease, and
 * fluted corrugated bottom edge.
 */
export const PaperSurface: React.FC<PaperSurfaceProps> = ({
  children,
  tone = 'cream',
  stitched = false,
  stitchColor,
  stitchInset = 4,
  corrugatedBottom = false,
  elevation = 'sm',
  foldedCorner = false,
  centerCrease = false,
  radius = RADIUS.module,
  borderWidth = 1.5,
  borderColor,
  textured = true,
  textureOverlay,
  style,
  contentStyle,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const spec = TONE_MAP[tone];
  const resolvedStitch = stitchColor ?? (spec.isDark ? PAPER.stitchLight : PAPER.stitchDark);
  const corrugatedHeight =
    typeof corrugatedBottom === 'number'
      ? Math.max(4, corrugatedBottom)
      : corrugatedBottom
        ? 8
        : 0;
  const foldPosition = foldedCorner === true ? 'br' : foldedCorner;

  return (
    <View
      testID={testID}
      style={[
        styles.outer,
        ELEVATION_STYLE[elevation],
        {
          borderRadius: radius,
          backgroundColor: spec.bg,
          borderWidth,
          borderColor: borderColor ?? spec.border,
        },
        style,
      ]}
    >
      <View style={[styles.clip, { borderRadius: Math.max(0, radius - borderWidth) }]}>
        {textureOverlay ??
          (textured ? (
            <PaperTextureLayer
              tone={spec.textureTone}
              opacity={Platform.OS === 'web' ? spec.textureOpacityWeb : spec.textureOpacityNative}
              blendMode={spec.textureBlend ?? 'normal'}
            />
          ) : null)}

        {/* Warm 1px top catchlight rim */}
        <View
          pointerEvents="none"
          style={[
            styles.topCatchlight,
            {
              backgroundColor: spec.isDark ? PAPER_RIM.dark : PAPER_RIM.light,
            },
          ]}
        />

        {/* Optional ultra-subtle center fold crease (like a folded note card) */}
        {centerCrease && (
          <View pointerEvents="none" style={styles.creaseWrap}>
            {Defs && LinearGradient && Stop ? (
              <Svg width="100%" height="100%" viewBox="0 0 14 100" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id={`ps-cr-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={PAPER.kraftRim} stopOpacity="0" />
                    <Stop offset="0.44" stopColor={PAPER.kraftRim} stopOpacity="0.045" />
                    <Stop offset="0.5" stopColor={PAPER.ink} stopOpacity="0.065" />
                    <Stop offset="0.58" stopColor="#FFFFFF" stopOpacity="0.14" />
                    <Stop offset="1" stopColor={PAPER.kraftRim} stopOpacity="0" />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="14" height="100" fill={`url(#ps-cr-${safeId})`} />
              </Svg>
            ) : (
              <View style={styles.creaseFallback} />
            )}
          </View>
        )}

        {/* Main card content */}
        <View style={[styles.content, contentStyle]}>{children}</View>

        {/* Optional inset saddle-stitched seam */}
        {stitched && (
          <View
            pointerEvents="none"
            style={[
              styles.stitchOverlay,
              {
                top: stitchInset,
                right: stitchInset,
                bottom: stitchInset + corrugatedHeight,
                left: stitchInset,
                borderRadius: concentricRadius(radius - borderWidth, stitchInset, 4),
                borderColor: resolvedStitch,
              },
            ]}
          />
        )}

        {/* Optional dog-eared folded paper corner */}
        {foldPosition && (
          <View
            pointerEvents="none"
            style={foldPosition === 'tr' ? styles.foldTopRight : styles.foldBottomRight}
          >
            <Svg width={20} height={20} viewBox="0 0 20 20">
              {foldPosition === 'tr' ? (
                <>
                  <Path d="M 0 0 L 20 20 L 20 0 Z" fill={PAPER.creamDeep} />
                  <Path d="M 0 0 L 0 20 L 20 20 Z" fill={PAPER.ink} fillOpacity={0.1} />
                  <Path d="M 0 0 L 0 18 L 18 18 Z" fill={spec.foldBack} stroke={spec.border} strokeWidth={0.9} />
                </>
              ) : (
                <>
                  <Path d="M 20 0 L 20 20 L 0 20 Z" fill={PAPER.creamDeep} />
                  <Path d="M 1 20 L 20 1 L 20 5 L 5 20 Z" fill={PAPER.ink} fillOpacity={0.14} />
                  <Path d="M 2 20 L 20 2 L 2 2 Z" fill={spec.foldBack} stroke={spec.border} strokeWidth={0.9} />
                </>
              )}
            </Svg>
          </View>
        )}

        {/* Optional fluted corrugated-cardboard bottom edge */}
        {corrugatedHeight > 0 && (
          <View pointerEvents="none" style={[styles.corrugatedLip, { height: corrugatedHeight }]}>
            <CorrugatedStrip height={corrugatedHeight} />
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outer: {
    position: 'relative',
  },
  clip: {
    position: 'relative',
    overflow: 'hidden',
  },
  topCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    zIndex: 10,
  },
  creaseWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%',
    width: 10,
    marginLeft: -5,
    zIndex: 1,
  },
  creaseFallback: {
    alignSelf: 'center',
    width: 1,
    height: '100%',
    backgroundColor: 'rgba(92, 68, 44, 0.06)',
  },
  content: {
    position: 'relative',
    zIndex: 2,
  },
  stitchOverlay: {
    position: 'absolute',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    zIndex: 12,
  },
  foldBottomRight: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 20,
    height: 20,
    zIndex: 14,
  },
  foldTopRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 20,
    height: 20,
    zIndex: 14,
  },
  corrugatedLip: {
    width: '100%',
    overflow: 'hidden',
  },
});

export default PaperSurface;
