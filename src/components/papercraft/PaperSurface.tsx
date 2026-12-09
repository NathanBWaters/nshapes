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
  /** Render a fine 1px inset saddle-stitched dashed thread seam. */
  stitched?: boolean;
  /** Custom stitch thread color (auto-derived from `tone` when omitted). */
  stitchColor?: string;
  /** Inset distance in px for the stitched border. Defaults to `4`. */
  stitchInset?: number;
  /** Add a visible fluted corrugated-cardboard bottom edge (`true` = 8px, or explicit px height). */
  corrugatedBottom?: boolean | number;
  /** Render an organic hand-torn SVG deckled bottom paper edge casting a soft shadow onto the layer beneath. */
  tornBottom?: boolean;
  /** Soft tabletop drop shadow depth. Defaults to `'sm'`. */
  elevation?: PaperElevation;
  /** Render a subtle shaded curled paper corner (`true` / `'br'` bottom-right, or `'tr'` top-right). */
  foldedCorner?: boolean | 'br' | 'tr';
  /** Ergonomic alias for `foldedCorner` — dog-eared paper corner curl with curved shadow. */
  curledCorner?: boolean | 'br' | 'tr';
  /** Render a subtle vertical center index-card fold crease (shaded trough + sunlit crest). */
  centerCrease?: boolean;
  /** Ergonomic alias for `centerCrease` — subtle vertical index-card center fold crease. */
  foldCrease?: boolean;
  /** Render 2 slightly skewed cream & kraft paper sheet edges peeking subtly behind the card. */
  stackedSheets?: boolean;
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
  foldHighlight: string;
  textureTone: PaperTextureTone;
  textureOpacityWeb: number;
  textureOpacityNative: number;
  textureBlend?: 'normal' | 'multiply' | 'soft-light';
}

const TONE_MAP: Record<PaperSurfaceTone, ToneSpec> = {
  cream: { bg: PAPER.cream, border: '#CAB595', isDark: false, foldBack: '#E5D5B8', foldHighlight: '#FFFDF6', textureTone: 'cream', textureOpacityWeb: 0.72, textureOpacityNative: 0.62 },
  creamDeep: { bg: PAPER.creamDeep, border: '#C2AC8C', isDark: false, foldBack: '#DCBAA0', foldHighlight: '#FAF3E4', textureTone: 'cream', textureOpacityWeb: 0.62, textureOpacityNative: 0.52, textureBlend: 'multiply' },
  creamMuted: { bg: PAPER.creamMuted, border: '#B89F7D', isDark: false, foldBack: '#D4C0A0', foldHighlight: '#F4E9D6', textureTone: 'cream', textureOpacityWeb: 0.56, textureOpacityNative: 0.46, textureBlend: 'multiply' },
  kraft: { bg: PAPER.kraft, border: PAPER.kraftDark, isDark: false, foldBack: '#BE9D70', foldHighlight: '#EEDBBE', textureTone: 'kraft', textureOpacityWeb: 0.76, textureOpacityNative: 0.66 },
  kraftLight: { bg: PAPER.kraftLight, border: PAPER.kraftDark, isDark: false, foldBack: '#D1B68C', foldHighlight: '#F4E6CB', textureTone: 'kraft', textureOpacityWeb: 0.62, textureOpacityNative: 0.52 },
  gold: { bg: PAPER.gold, border: PAPER.goldDark, isDark: false, foldBack: '#D69E1C', foldHighlight: '#FFEC8E', textureTone: 'cream', textureOpacityWeb: 0.4, textureOpacityNative: 0.22, textureBlend: 'multiply' },
  teal: { bg: PAPER.teal, border: PAPER.tealDark, isDark: true, foldBack: '#1B5354', foldHighlight: '#418E8F', textureTone: 'felt', textureOpacityWeb: 0.6, textureOpacityNative: 0.48 },
  walnut: { bg: PAPER.walnut, border: PAPER.walnutBorder, isDark: true, foldBack: '#35281F', foldHighlight: '#675343', textureTone: 'walnut', textureOpacityWeb: 0.72, textureOpacityNative: 0.62 },
  navy: { bg: PAPER.navy, border: PAPER.navyBorder, isDark: true, foldBack: '#192430', foldHighlight: '#3E5268', textureTone: 'navy', textureOpacityWeb: 0.74, textureOpacityNative: 0.64 },
  crimson: { bg: PAPER.crimson, border: PAPER.crimsonDark, isDark: true, foldBack: '#A4322D', foldHighlight: '#E7716B', textureTone: 'cream', textureOpacityWeb: 0.36, textureOpacityNative: 0.18, textureBlend: 'multiply' },
  sage: { bg: PAPER.sageHeader, border: '#A8BE99', isDark: false, foldBack: '#C1D6B8', foldHighlight: '#EFF7EB', textureTone: 'cream', textureOpacityWeb: 0.46, textureOpacityNative: 0.26, textureBlend: 'multiply' },
  sky: { bg: PAPER.skyBanner, border: '#9EC0DA', isDark: false, foldBack: '#B8D6EC', foldHighlight: '#ECF6FD', textureTone: 'cream', textureOpacityWeb: 0.46, textureOpacityNative: 0.26, textureBlend: 'multiply' },
  lavender: { bg: PAPER.lavenderBanner, border: '#BEAADB', isDark: false, foldBack: '#D4C6EA', foldHighlight: '#F7F2FD', textureTone: 'cream', textureOpacityWeb: 0.46, textureOpacityNative: 0.26, textureBlend: 'multiply' },
  rose: { bg: PAPER.roseBanner, border: '#D8A8A5', isDark: false, foldBack: '#EABEC0', foldHighlight: '#FDF0EF', textureTone: 'cream', textureOpacityWeb: 0.46, textureOpacityNative: 0.26, textureBlend: 'multiply' },
};

const ELEVATION_STYLE: Record<PaperElevation, ViewStyle | undefined> = {
  none: undefined,
  sm: PAPER_SHADOW.sm,
  md: PAPER_SHADOW.md,
  lg: PAPER_SHADOW.lg,
};

// Silhouette-following Web drop-shadow for `tornBottom` cards so ZERO rectangular shadow bar cuts across above the torn teeth
const TORN_CONTOUR_SHADOW: Record<PaperElevation, ViewStyle | undefined> = {
  none: undefined,
  sm:
    Platform.OS === 'web'
      ? ({
          filter:
            'drop-shadow(0px 1.5px 2px rgba(54, 36, 18, 0.18)) drop-shadow(0px 3.5px 6px rgba(54, 36, 18, 0.10))',
        } as unknown as ViewStyle)
      : undefined,
  md:
    Platform.OS === 'web'
      ? ({
          filter:
            'drop-shadow(0px 2px 3px rgba(54, 36, 18, 0.20)) drop-shadow(0px 6px 11px rgba(54, 36, 18, 0.12))',
        } as unknown as ViewStyle)
      : undefined,
  lg:
    Platform.OS === 'web'
      ? ({
          filter:
            'drop-shadow(0px 2.5px 4px rgba(54, 36, 18, 0.22)) drop-shadow(0px 9px 18px rgba(54, 36, 18, 0.15))',
        } as unknown as ViewStyle)
      : undefined,
};

// Authentic irregular organic hand-torn bottom deckled paper teeth (viewBox 0 0 320 14)
const TORN_BOTTOM_FILL =
  'M 0 0 L 320 0 L 320 5.6 L 311 8.1 L 302 5.0 L 291 8.9 L 281 6.1 L 271 8.2 L 260 4.8 L 248 8.7 L 236 6.4 L 226 4.7 L 214 8.5 L 201 5.5 L 189 9.0 L 177 6.0 L 164 8.2 L 152 4.8 L 139 8.6 L 126 5.7 L 114 8.8 L 101 5.2 L 88 8.3 L 76 4.9 L 63 8.7 L 51 5.6 L 39 8.3 L 27 5.1 L 15 8.1 L 6 5.8 L 0 7.2 Z';
const TORN_BOTTOM_EDGE =
  'M 0 7.2 L 6 5.8 L 15 8.1 L 27 5.1 L 39 8.3 L 51 5.6 L 63 8.7 L 76 4.9 L 88 8.3 L 101 5.2 L 114 8.8 L 126 5.7 L 139 8.6 L 152 4.8 L 164 8.2 L 177 6.0 L 189 9.0 L 201 5.5 L 214 8.5 L 226 4.7 L 236 6.4 L 248 8.7 L 260 4.8 L 271 8.2 L 281 6.1 L 291 8.9 L 302 5.0 L 311 8.1 L 320 5.6';
// Percentage polygon matching TORN_BOTTOM_FILL in 320×14 space so web PaperTextureLayer clips cleanly onto the torn teeth
const TORN_BOTTOM_CLIP_POLYGON =
  'polygon(0% 0%, 100% 0%, 100% 40%, 97.2% 57.9%, 94.4% 35.7%, 90.9% 63.6%, 87.8% 43.6%, 84.7% 58.6%, 81.3% 34.3%, 77.5% 62.1%, 73.8% 45.7%, 70.6% 33.6%, 66.9% 60.7%, 62.8% 39.3%, 59.1% 64.3%, 55.3% 42.9%, 51.3% 58.6%, 47.5% 34.3%, 43.4% 61.4%, 39.4% 40.7%, 35.6% 62.9%, 31.6% 37.1%, 27.5% 59.3%, 23.8% 35%, 19.7% 62.1%, 15.9% 40%, 12.2% 59.3%, 8.4% 36.4%, 4.7% 57.9%, 1.9% 41.4%, 0% 51.4%)';

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

/**
 * Textured matte cardstock surface with warm aged paper hierarchy, subtle
 * top catchlight, fine 1px dashed stitching, realistic curled corner shading,
 * whisper-soft center fold, organic shadowed torn bottom, and optional fluted lip.
 */
export const PaperSurface: React.FC<PaperSurfaceProps> = ({
  children,
  tone = 'cream',
  stitched = false,
  stitchColor,
  stitchInset = 4,
  corrugatedBottom = false,
  tornBottom = false,
  elevation = 'sm',
  foldedCorner = false,
  curledCorner = false,
  centerCrease = false,
  foldCrease = false,
  stackedSheets = false,
  radius = RADIUS.module,
  borderWidth = 1.25,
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
  const resolvedStitch = stitchColor ?? (spec.isDark ? PAPER.stitchLight : '#B89E7A');
  const corrugatedHeight =
    !tornBottom && typeof corrugatedBottom === 'number'
      ? Math.max(4, corrugatedBottom)
      : !tornBottom && corrugatedBottom
        ? 8
        : 0;
  const resolvedCurl = curledCorner || foldedCorner;
  const foldPosition = resolvedCurl === true ? 'br' : resolvedCurl;
  const showCrease = Boolean(centerCrease || foldCrease);
  const resolvedBorder = borderColor ?? spec.border;

  const hasSvg = isSvgEl(Svg);
  const hasPath = isSvgEl(Path);
  const hasRect = isSvgEl(Rect);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

  const innerTopRadius = Math.max(0, radius - borderWidth);
  const innerBotRadius = tornBottom ? 0 : innerTopRadius;

  return (
    <View
      testID={testID}
      style={[
        styles.outer,
        tornBottom ? TORN_CONTOUR_SHADOW[elevation] : ELEVATION_STYLE[elevation],
        {
          borderTopLeftRadius: radius,
          borderTopRightRadius: radius,
          borderBottomLeftRadius: tornBottom ? 0 : radius,
          borderBottomRightRadius: tornBottom ? 0 : radius,
          backgroundColor: tornBottom ? 'transparent' : spec.bg,
          borderWidth: tornBottom ? 0 : borderWidth,
          borderColor: resolvedBorder,
        },
        style,
      ]}
    >
      {/* Optional slightly skewed cream & kraft sheets peeking behind card */}
      {stackedSheets && (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.stackedSheet,
              styles.stackedSheetBack,
              { borderRadius: radius },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.stackedSheet,
              styles.stackedSheetMid,
              { borderRadius: radius },
            ]}
          />
        </>
      )}

      <View
        style={[
          styles.clip,
          {
            backgroundColor: spec.bg,
            borderTopLeftRadius: tornBottom ? radius : innerTopRadius,
            borderTopRightRadius: tornBottom ? radius : innerTopRadius,
            borderBottomLeftRadius: innerBotRadius,
            borderBottomRightRadius: innerBotRadius,
            borderTopWidth: tornBottom ? borderWidth : 0,
            borderLeftWidth: tornBottom ? borderWidth : 0,
            borderRightWidth: tornBottom ? borderWidth : 0,
            borderColor: resolvedBorder,
          },
        ]}
      >
        {textureOverlay ??
          (textured ? (
            <PaperTextureLayer
              tone={spec.textureTone}
              opacity={Platform.OS === 'web' ? spec.textureOpacityWeb : spec.textureOpacityNative}
              blendMode={spec.textureBlend ?? 'normal'}
            />
          ) : null)}

        {/* Crisp 1px pale sunlit upper-left catchlight rim */}
        <View
          pointerEvents="none"
          style={[
            styles.topCatchlight,
            {
              backgroundColor: spec.isDark ? PAPER_RIM.dark : 'rgba(255, 253, 245, 0.85)',
            },
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.leftCatchlight,
            {
              backgroundColor: spec.isDark ? 'rgba(255, 253, 245, 0.08)' : 'rgba(255, 253, 245, 0.54)',
            },
          ]}
        />

        {/* Subtle tactile paper bottom edge depth for elevated surfaces */}
        {!tornBottom && corrugatedHeight === 0 && (elevation === 'md' || elevation === 'lg') && (
          <View
            pointerEvents="none"
            style={[
              styles.bottomBevelRim,
              {
                backgroundColor: spec.isDark
                  ? 'rgba(0, 0, 0, 0.24)'
                  : 'rgba(92, 68, 44, 0.11)',
              },
            ]}
          />
        )}

        {/* Tactile vertical center index-card fold crease (shaded trough + sunlit highlight crest) */}
        {showCrease && (
          <View pointerEvents="none" style={styles.creaseWrap}>
            {hasSvg && hasRect && hasGradient ? (
              <Svg width="100%" height="100%" viewBox="0 0 18 100" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id={`ps-cr-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={PAPER.kraftRim} stopOpacity="0" />
                    <Stop offset="0.34" stopColor={PAPER.ink} stopOpacity="0.035" />
                    <Stop offset="0.49" stopColor={PAPER.ink} stopOpacity="0.075" />
                    <Stop offset="0.56" stopColor="#FFFDF6" stopOpacity="0.22" />
                    <Stop offset="0.72" stopColor="#FFFDF6" stopOpacity="0.06" />
                    <Stop offset="1" stopColor={PAPER.kraftRim} stopOpacity="0" />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="18" height="100" fill={`url(#ps-cr-${safeId})`} />
              </Svg>
            ) : (
              <View style={styles.creaseFallback} />
            )}
          </View>
        )}

        {/* Main card content */}
        <View style={[styles.content, contentStyle]}>{children}</View>

        {/* Fine 1px inset saddle-stitched seam */}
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

        {/* Clean subtle shaded curled paper corner (warm parchment underside, never flat grey) */}
        {foldPosition && hasSvg && hasPath && (
          <View
            pointerEvents="none"
            style={foldPosition === 'tr' ? styles.foldTopRight : styles.foldBottomRight}
          >
            <Svg width={22} height={22} viewBox="0 0 22 22">
              {hasGradient && (
                <Defs>
                  <LinearGradient
                    id={`ps-curl-sh-${safeId}`}
                    x1={foldPosition === 'tr' ? '0' : '1'}
                    y1="1"
                    x2={foldPosition === 'tr' ? '1' : '0'}
                    y2="0"
                  >
                    <Stop offset="0" stopColor={PAPER.ink} stopOpacity="0.22" />
                    <Stop offset="0.6" stopColor={PAPER.ink} stopOpacity="0.06" />
                    <Stop offset="1" stopColor={PAPER.ink} stopOpacity="0" />
                  </LinearGradient>
                  <LinearGradient
                    id={`ps-curl-flap-${safeId}`}
                    x1="0"
                    y1={foldPosition === 'tr' ? '1' : '0'}
                    x2="1"
                    y2={foldPosition === 'tr' ? '0' : '1'}
                  >
                    <Stop offset="0" stopColor={spec.foldHighlight} />
                    <Stop offset="0.58" stopColor={spec.foldBack} />
                    <Stop offset="1" stopColor={resolvedBorder} />
                  </LinearGradient>
                </Defs>
              )}

              {foldPosition === 'tr' ? (
                <>
                  {/* Warm recessed kraft peel behind lifted corner */}
                  <Path d="M 5 0 L 22 17 L 22 0 Z" fill={PAPER.kraftTray} />
                  <Path d="M 5 0 Q 13 6 22 17 L 22 0 Z" fill={PAPER.ink} fillOpacity={0.1} />
                  {/* Soft curved shadow onto face */}
                  <Path
                    d="M 2 0 Q 5.5 11.5 12 17 Q 17 19.5 22 20 L 22 16.5 L 5 0 Z"
                    fill={hasGradient ? `url(#ps-curl-sh-${safeId})` : PAPER.ink}
                    fillOpacity={hasGradient ? 1 : 0.12}
                  />
                  {/* Subtle curved lifted parchment flap */}
                  <Path
                    d="M 5 0 Q 6.8 10.5 6.5 15.8 Q 12.2 16.2 22 17 Z"
                    fill={hasGradient ? `url(#ps-curl-flap-${safeId})` : spec.foldBack}
                    stroke={resolvedBorder}
                    strokeOpacity={0.75}
                    strokeWidth={0.85}
                    strokeLinejoin="round"
                  />
                </>
              ) : (
                <>
                  {/* Warm shaded recess peek behind bottom-right lift */}
                  <Path d="M 22 5 L 22 22 L 5 22 Z" fill={PAPER.kraftTray} />
                  <Path d="M 6 22 Q 14.5 19.5 20 12.5 Q 21.5 9 22 5 L 22 22 Z" fill={PAPER.ink} fillOpacity={0.15} />
                  {/* Soft curved lift shadow along curl spine */}
                  <Path
                    d="M 1 22 Q 6 12.5 12.5 7.5 Q 17.5 4 22 2 L 22 6 L 6 22 Z"
                    fill={hasGradient ? `url(#ps-curl-sh-${safeId})` : PAPER.ink}
                    fillOpacity={hasGradient ? 1 : 0.12}
                  />
                  {/* Subtle curled warm parchment flap */}
                  <Path
                    d="M 5 22 Q 6.4 11.8 6.8 6.8 Q 13 6.6 22 5 Q 15.6 14.8 5 22 Z"
                    fill={hasGradient ? `url(#ps-curl-flap-${safeId})` : spec.foldBack}
                    stroke={resolvedBorder}
                    strokeOpacity={0.75}
                    strokeWidth={0.85}
                    strokeLinejoin="round"
                  />
                  {/* Delicate sunlit crease highlight */}
                  <Path
                    d="M 7.5 19.4 Q 12 12.2 19.4 7.2"
                    fill="none"
                    stroke="#FFFDF6"
                    strokeOpacity={0.55}
                    strokeWidth={0.9}
                    strokeLinecap="round"
                  />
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

      {/* Crisp organic hand-torn deckled bottom teeth flowing 100% seamlessly from card body */}
      {tornBottom && hasSvg && hasPath && (
        <View pointerEvents="none" style={styles.tornBottomWrap}>
          {Platform.OS === 'web' ? (
            <>
              {/* Same background + multiply texture inside the clipPath stacking context = zero seam! */}
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFillObject,
                  {
                    backgroundColor: spec.bg,
                    clipPath: TORN_BOTTOM_CLIP_POLYGON,
                    WebkitClipPath: TORN_BOTTOM_CLIP_POLYGON,
                  } as unknown as ViewStyle,
                ]}
              >
                {textured && !textureOverlay ? (
                  <PaperTextureLayer
                    tone={spec.textureTone}
                    opacity={spec.textureOpacityWeb}
                    blendMode={spec.textureBlend ?? 'normal'}
                  />
                ) : null}
              </View>
              <Svg
                width="100%"
                height={13}
                viewBox="0 0 320 14"
                preserveAspectRatio="none"
                style={StyleSheet.absoluteFillObject}
              >
                <Path
                  d={TORN_BOTTOM_EDGE}
                  fill="none"
                  stroke={spec.isDark ? PAPER_RIM.dark : '#FFFBF0'}
                  strokeOpacity={0.78}
                  strokeWidth={1.15}
                  transform="translate(0, -0.7)"
                />
                <Path
                  d={TORN_BOTTOM_EDGE}
                  fill="none"
                  stroke={resolvedBorder}
                  strokeOpacity={0.74}
                  strokeWidth={0.95}
                />
              </Svg>
            </>
          ) : (
            <Svg width="100%" height={13} viewBox="0 0 320 14" preserveAspectRatio="none">
              <Path d={TORN_BOTTOM_FILL} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 1.8)" />
              <Path d={TORN_BOTTOM_FILL} fill={spec.bg} />
              <Path
                d={TORN_BOTTOM_EDGE}
                fill="none"
                stroke={spec.isDark ? PAPER_RIM.dark : '#FFFBF0'}
                strokeOpacity={0.76}
                strokeWidth={1.15}
                transform="translate(0, -0.7)"
              />
              <Path
                d={TORN_BOTTOM_EDGE}
                fill="none"
                stroke={resolvedBorder}
                strokeOpacity={0.78}
                strokeWidth={1}
              />
            </Svg>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  outer: {
    position: 'relative',
  },
  stackedSheet: {
    position: 'absolute',
    borderWidth: 1,
    zIndex: 0,
  },
  stackedSheetBack: {
    top: 4,
    left: -3.5,
    right: -3.5,
    bottom: -3.5,
    backgroundColor: PAPER.kraftLight,
    borderColor: '#BC9F76',
    transform: [{ rotate: '-1.05deg' }],
  },
  stackedSheetMid: {
    top: 3,
    left: -2,
    right: -2,
    bottom: -2,
    backgroundColor: PAPER.creamDeep,
    borderColor: '#C9B390',
    transform: [{ rotate: '0.85deg' }],
  },
  clip: {
    position: 'relative',
    overflow: 'hidden',
    zIndex: 1,
  },
  topCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    zIndex: 10,
  },
  leftCatchlight: {
    position: 'absolute',
    top: 1,
    bottom: 1,
    left: 0,
    width: 1,
    zIndex: 10,
  },
  bottomBevelRim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2,
    zIndex: 10,
  },
  creaseWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%',
    width: 18,
    marginLeft: -9,
    zIndex: 1,
  },
  creaseFallback: {
    alignSelf: 'center',
    width: 4,
    height: '100%',
    backgroundColor: 'rgba(92, 68, 44, 0.025)',
  },
  content: {
    position: 'relative',
    zIndex: 2,
  },
  stitchOverlay: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
    zIndex: 12,
  },
  foldBottomRight: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 22,
    height: 22,
    zIndex: 14,
  },
  foldTopRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 22,
    height: 22,
    zIndex: 14,
  },
  corrugatedLip: {
    width: '100%',
    overflow: 'hidden',
  },
  tornBottomWrap: {
    position: 'relative',
    width: '100%',
    height: 13,
    marginTop: -1.5,
    zIndex: 2,
    overflow: 'visible',
  },
});

export default PaperSurface;
