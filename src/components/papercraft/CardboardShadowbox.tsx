import React, { memo, useId } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { PaperTextureLayer } from '@/utils/paperTextures';

export interface CardboardShadowboxProps {
  /** Diorama stage content rendered inside the recessed cardboard box. */
  children: React.ReactNode;
  /** Optional integrated bottom bar inside the outer corrugated rim (e.g. Home CONTINUE plate). */
  footer?: React.ReactNode;
  /** Front mat bezel color surrounding the recessed window. Defaults to `PAPER.gold` (`#F6CA32`). */
  frameColor?: string;
  /** Alias for `frameColor` — outer sunlit bezel rim color (e.g. Sunny Gold `#F6CA32` on Home, warm cream/kraft on Style). */
  outerRimColor?: string;
  /** Inner beveled cardboard wall shade. Defaults to `'#A68052'`. */
  innerWallColor?: string;
  /** Recessed backdrop paper color. Defaults to `PAPER.creamDeep`. */
  backdropColor?: string;
  /** Optional minimum height for the recessed diorama opening. */
  stageHeight?: number;
  /** Outer cardboard rim corner radius. Defaults to `RADIUS.sheet` (`18`). */
  radius?: number;
  /** Visual depth of the recessed inner cardboard tunnel in px. Defaults to `12`. */
  bevelDepth?: number;
  /**
   * Use sleek minimal outer bezel margins so compact landscape diorama boxes
   * (like Style Wardrobe's `124×102` preview) preserve generous interior space
   * for the recessed 4-ring kraft tunnel. Auto-enabled when `bevelDepth <= 9 && !footer`.
   */
  compactBezel?: boolean;
  style?: StyleProp<ViewStyle>;
  stageStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

interface TunnelRingColors {
  top: string;
  left: string;
  right: string;
  bottom: string;
}

/**
 * Deep 3D 4-ring nested rounded-corner recessed cardboard diorama shadowbox:
 * - Outer warm cream-kraft die-cut card mat with fibrous texture & dual warm shadow
 * - Sunlit colored front mat bezel (`outerRimColor` / `frameColor`, auto-slimmed in `compactBezel` mode)
 * - 4 stepped concentric rounded-corner laser-cut kraft cardboard tunnel rings
 *   receding smoothly inward with progressive warm-to-deep-walnut shading and ZERO
 *   sharp 90° miter triangles inside rounded corners
 * - Lush overhead ceiling & side-wall cast shadows giving ~15mm recessed diorama depth
 */
export const CardboardShadowbox: React.FC<CardboardShadowboxProps> = memo(function CardboardShadowbox({
  children,
  footer,
  frameColor = PAPER.gold,
  outerRimColor,
  innerWallColor = '#9B7548',
  backdropColor = PAPER.creamDeep,
  stageHeight,
  radius = RADIUS.sheet,
  bevelDepth = 12,
  compactBezel,
  style,
  stageStyle,
  testID,
}) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const resolvedFrameColor = outerRimColor ?? frameColor;
  const isCompact = compactBezel ?? (bevelDepth <= 9 && !footer);
  const outerPad = isCompact ? 2.5 : 5;
  const bezelPad = isCompact ? 3.5 : 6.5;
  const bezelRadius = concentricRadius(radius, outerPad, 9);
  const windowRadius = concentricRadius(bezelRadius, bezelPad, 7);

  const hasSvg = isSvgEl(Svg);
  const hasRect = isSvgEl(Rect);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

  // Calibrated 4-ring stepped rounded-corner tunnel geometry (crisp thin laser-cut steps, deep top overhang).
  const topTotal = Math.max(9.5, Math.round(bevelDepth * 1.24));
  const sideTotal = Math.max(6.5, Math.round(bevelDepth * (isCompact ? 0.8 : 0.9)));
  const botTotal = Math.max(3, Math.round(bevelDepth * (isCompact ? 0.3 : 0.36)));

  const dt = topTotal / 4;
  const ds = sideTotal / 4;
  const db = botTotal / 4;

  // High-contrast progressive 4-step warm kraft -> deep walnut recession (genuinely 15mm deep!)
  const ringSpecs: readonly TunnelRingColors[] = [
    { top: '#B69060', left: '#DAB98C', right: '#C9A574', bottom: '#E9D3AC' },
    { top: '#916B3E', left: '#BC9666', right: innerWallColor, bottom: '#D6B78A' },
    { top: '#6D4B26', left: '#9A7448', right: '#8A653B', bottom: '#BE9B6C' },
    { top: '#4A3015', left: '#78562F', right: '#694926', bottom: '#A27F54' },
  ];

  const ringWebShadow: ViewStyle =
    Platform.OS === 'web'
      ? ({
          boxShadow:
            'inset 0 2.5px 4px rgba(34, 18, 4, 0.36), inset 1.5px 0 3px rgba(34, 18, 4, 0.18), inset -1.5px 0 3px rgba(34, 18, 4, 0.20), 0 0 0 0.75px rgba(254, 242, 214, 0.46)',
        } as unknown as ViewStyle)
      : {};

  const innerOpeningRadius = Math.max(2, windowRadius - 7.5);

  return (
    <View
      testID={testID}
      style={[
        styles.corrugatedOuter,
        isCompact && styles.corrugatedOuterCompact,
        PAPER_SHADOW.lg,
        {
          borderRadius: radius,
          padding: outerPad,
        },
        style,
      ]}
    >
      {/* Tactile warm kraft-cream grain on outer die-cut box mat */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFillObject,
          styles.rimClip,
          { borderRadius: Math.max(2, radius - 1.5) },
        ]}
      >
        <PaperTextureLayer tone="kraft" opacity={0.44} />
      </View>

      {/* Sunlit upper-left warm cream catchlight */}
      <View
        pointerEvents="none"
        style={[
          styles.outerRimLight,
          { borderTopLeftRadius: radius - 2, borderTopRightRadius: radius - 2 },
        ]}
      />

      {/* Colored matte front bezel surrounding the recessed diorama */}
      <View
        style={[
          styles.bezel,
          {
            backgroundColor: resolvedFrameColor,
            borderRadius: bezelRadius,
            padding: bezelPad,
          },
        ]}
      >
        <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" />
        <View
          pointerEvents="none"
          style={[
            styles.bezelCatchlight,
            { borderTopLeftRadius: bezelRadius - 1, borderTopRightRadius: bezelRadius - 1 },
          ]}
        />

        {/* Deep recessed 4-ring rounded-corner shadowbox cavity */}
        <View
          style={[
            styles.cavityOuter,
            {
              borderRadius: windowRadius,
              backgroundColor: backdropColor,
              minHeight: stageHeight,
            },
            stageStyle,
          ]}
        >
          {/* Diorama content sits INSIDE the recessed cavity behind the 4 stepped cardboard walls */}
          <View
            style={[
              styles.stageContent,
              {
                paddingTop: Math.max(4, Math.round(topTotal * (isCompact ? 0.55 : 0.72))),
                paddingHorizontal: Math.max(4, Math.round(sideTotal * (isCompact ? 0.6 : 0.8))),
                paddingBottom: Math.max(3, Math.round(botTotal + 1.5)),
              },
            ]}
          >
            {children}
          </View>

          {/* True 4-ring nested rounded-corner kraft tunnel overlay (open center, zero 90° miter triangles) */}
          <View pointerEvents="none" style={styles.recessedWallsOverlay}>
            {/* Deep overhanging ceiling & wall cast shadows inside innermost opening */}
            {hasSvg && hasRect && hasGradient && (
              <View
                pointerEvents="none"
                style={[
                  styles.innerShadowClip,
                  {
                    top: Math.max(0, topTotal - 1),
                    left: Math.max(0, sideTotal - 1),
                    right: Math.max(0, sideTotal - 1),
                    bottom: Math.max(0, botTotal - 1),
                    borderRadius: innerOpeningRadius,
                  },
                ]}
              >
                <Svg width="100%" height="100%" viewBox="0 0 320 160" preserveAspectRatio="none">
                  <Defs>
                    <LinearGradient id={`cs-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#261506" stopOpacity="0.54" />
                      <Stop offset="0.34" stopColor="#261506" stopOpacity="0.32" />
                      <Stop offset="0.7" stopColor="#261506" stopOpacity="0.11" />
                      <Stop offset="1" stopColor="#261506" stopOpacity="0" />
                    </LinearGradient>
                    <LinearGradient id={`cs-side-l-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor="#261506" stopOpacity="0.4" />
                      <Stop offset="0.45" stopColor="#261506" stopOpacity="0.16" />
                      <Stop offset="1" stopColor="#261506" stopOpacity="0" />
                    </LinearGradient>
                    <LinearGradient id={`cs-side-r-${safeId}`} x1="1" y1="0" x2="0" y2="0">
                      <Stop offset="0" stopColor="#261506" stopOpacity="0.4" />
                      <Stop offset="0.45" stopColor="#261506" stopOpacity="0.16" />
                      <Stop offset="1" stopColor="#261506" stopOpacity="0" />
                    </LinearGradient>
                    <LinearGradient id={`cs-bot-${safeId}`} x1="0" y1="1" x2="0" y2="0">
                      <Stop offset="0" stopColor="#261506" stopOpacity="0.18" />
                      <Stop offset="1" stopColor="#261506" stopOpacity="0" />
                    </LinearGradient>
                  </Defs>
                  <Rect x={0} y={0} width={320} height={46} fill={`url(#cs-top-${safeId})`} />
                  <Rect x={0} y={0} width={28} height={160} fill={`url(#cs-side-l-${safeId})`} />
                  <Rect x={292} y={0} width={28} height={160} fill={`url(#cs-side-r-${safeId})`} />
                  <Rect x={0} y={144} width={320} height={16} fill={`url(#cs-bot-${safeId})`} />
                </Svg>
              </View>
            )}

            {/* 4 concentric rounded-corner laser-cut kraft matboard rings stepping down into the cavity */}
            {ringSpecs.map((ring, idx) => {
              const insetTop = idx * dt;
              const insetSide = idx * ds;
              const insetBot = idx * db;
              const ringRadius = Math.max(2.5, windowRadius - idx * 2.0);

              return (
                <View
                  key={idx}
                  pointerEvents="none"
                  style={[
                    styles.tunnelRing,
                    ringWebShadow,
                    {
                      top: insetTop,
                      left: insetSide,
                      right: insetSide,
                      bottom: insetBot,
                      borderRadius: ringRadius,
                      borderTopWidth: dt + 0.65,
                      borderLeftWidth: ds + 0.65,
                      borderRightWidth: ds + 0.65,
                      borderBottomWidth: db + 0.65,
                      borderTopColor: ring.top,
                      borderLeftColor: ring.left,
                      borderRightColor: ring.right,
                      borderBottomColor: ring.bottom,
                      zIndex: 4 - idx,
                    },
                  ]}
                />
              );
            })}

            {/* Crisp warm sunlit cut-edge catchlight along bottom inner sill */}
            <View
              pointerEvents="none"
              style={[
                styles.bottomSillCatchlight,
                {
                  left: sideTotal,
                  right: sideTotal,
                  bottom: Math.max(0, botTotal - 0.5),
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Optional integrated footer plaque (e.g., Home CONTINUE button bar) */}
      {footer ? <View style={styles.footerWrap}>{footer}</View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  corrugatedOuter: {
    position: 'relative',
    backgroundColor: '#F3E8D3',
    borderWidth: 1.5,
    borderColor: '#B5966C',
    borderBottomWidth: 3.5,
    borderBottomColor: '#94744B',
  },
  corrugatedOuterCompact: {
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
  },
  rimClip: {
    overflow: 'hidden',
  },
  outerRimLight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.light,
    zIndex: 10,
  },
  bezel: {
    position: 'relative',
    borderWidth: 1.25,
    borderColor: '#B58D42',
    overflow: 'hidden',
  },
  bezelCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: 'rgba(255, 253, 245, 0.85)',
    zIndex: 10,
  },
  cavityOuter: {
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1.25,
    borderColor: '#72512B',
  },
  stageContent: {
    position: 'relative',
    zIndex: 2,
    flex: 1,
  },
  recessedWallsOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 8,
  },
  innerShadowClip: {
    position: 'absolute',
    overflow: 'hidden',
    zIndex: 1,
  },
  tunnelRing: {
    position: 'absolute',
    backgroundColor: 'transparent',
  },
  bottomSillCatchlight: {
    position: 'absolute',
    height: 1,
    backgroundColor: 'rgba(255, 250, 236, 0.66)',
    zIndex: 6,
  },
  footerWrap: {
    marginTop: 6,
  },
});

export default CardboardShadowbox;
