import React, { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, LinearGradient, Polygon, Rect, Stop, Svg } from 'react-native-svg';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { PaperTextureLayer } from '@/utils/paperTextures';

export interface CardboardShadowboxProps {
  /** Diorama stage content rendered inside the recessed cardboard box. */
  children: React.ReactNode;
  /** Optional integrated bottom bar inside the outer corrugated rim (e.g. Home CONTINUE plate). */
  footer?: React.ReactNode;
  /** Front mat bezel color surrounding the recessed window. Defaults to `PAPER.gold`. */
  frameColor?: string;
  /** Inner beveled cardboard wall shade. Defaults to `'#A88454'`. */
  innerWallColor?: string;
  /** Recessed backdrop paper color. Defaults to `PAPER.creamDeep`. */
  backdropColor?: string;
  /** Optional minimum height for the recessed diorama opening. */
  stageHeight?: number;
  /** Outer cardboard rim corner radius. Defaults to `RADIUS.sheet` (`18`). */
  radius?: number;
  /** Visual depth of the recessed inner cardboard walls in px. Defaults to `12`. */
  bevelDepth?: number;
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

/**
 * True 3D recessed layered cardboard diorama shadowbox:
 * - Outer warm cream-kraft rim + colored matte front mat bezel
 * - Foreground non-interactive 3D recessed cardboard frame overlay (`zIndex: 8`)
 *   featuring angled dark-tan top ceiling bevel (~12px), mitered left/right inner
 *   cardboard walls (~9px), 3 stepped cut-paper cardboard lips, and a lush top-down
 *   overhanging cast shadow (`rgba(42, 24, 8, 0.42)`) falling cleanly onto the
 *   diorama backdrop behind it.
 */
export const CardboardShadowbox: React.FC<CardboardShadowboxProps> = ({
  children,
  footer,
  frameColor = PAPER.gold,
  innerWallColor = '#A88454',
  backdropColor = PAPER.creamDeep,
  stageHeight,
  radius = RADIUS.sheet,
  bevelDepth = 12,
  style,
  stageStyle,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const outerPad = 5;
  const bezelRadius = concentricRadius(radius, outerPad, 10);
  const windowRadius = concentricRadius(bezelRadius, 7, 8);

  const hasSvg = isSvgEl(Svg);
  const hasPolygon = isSvgEl(Polygon);
  const hasRect = isSvgEl(Rect);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

  // Calibrated 3-step mitered wall geometry in normalized 320×160 viewBox:
  // Top ceiling bevel is noticeably deeper (~12-14px visual), left/right walls (~9-10px),
  // bottom recess kept ultra-slim so foreground grass/feet sit cleanly at the front sill.
  const topScale = Math.max(10, bevelDepth * 1.18);
  const sideScale = Math.max(7.5, bevelDepth * 0.86);
  const t1 = topScale * 0.36;
  const t2 = topScale * 0.72;
  const t3 = topScale * 1.06;
  const l1 = sideScale * 0.36;
  const l2 = sideScale * 0.72;
  const l3 = sideScale * 1.06;
  const b1 = 2.4;
  const b2 = 4.6;

  return (
    <View
      testID={testID}
      style={[
        styles.corrugatedOuter,
        PAPER_SHADOW.lg,
        {
          borderRadius: radius,
          padding: outerPad,
        },
        style,
      ]}
    >
      {/* Tactile warm kraft grain on outer box mat */}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, styles.rimClip, { borderRadius: Math.max(2, radius - 2) }]}
      >
        <PaperTextureLayer tone="kraft" opacity={0.58} />
      </View>

      {/* Top warm cream-kraft catchlight */}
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
            backgroundColor: frameColor,
            borderRadius: bezelRadius,
          },
        ]}
      >
        <PaperTextureLayer tone="cream" opacity={0.32} blendMode="multiply" />
        <View
          pointerEvents="none"
          style={[
            styles.bezelCatchlight,
            { borderTopLeftRadius: bezelRadius - 1, borderTopRightRadius: bezelRadius - 1 },
          ]}
        />

        {/* Deep recessed 3-step shadowbox cavity */}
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
          {/* Actual diorama content sits INSIDE the recessed box behind the angled walls */}
          <View style={[styles.stageContent, { padding: Math.max(6, Math.round(bevelDepth * 0.75)) }]}>
            {children}
          </View>

          {/* True 3D recessed mitered inner cardboard walls + top-down overhanging cast shadow
              rendered OVER the diorama perimeter (open transparent center!) so edge-to-edge
              stage backdrops NEVER paint over the physical recessed walls */}
          {hasSvg && (
            <View pointerEvents="none" style={styles.recessedWallsOverlay}>
              <Svg width="100%" height="100%" viewBox="0 0 320 160" preserveAspectRatio="none">
                {hasGradient && (
                  <Defs>
                    {/* Rich top-down overhanging shadow cast from the cardboard ceiling into the scene */}
                    <LinearGradient id={`cs-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#2A1808" stopOpacity="0.48" />
                      <Stop offset="0.32" stopColor="#2A1808" stopOpacity="0.36" />
                      <Stop offset="0.64" stopColor="#2A1808" stopOpacity="0.14" />
                      <Stop offset="1" stopColor="#2A1808" stopOpacity="0" />
                    </LinearGradient>
                    <LinearGradient id={`cs-side-l-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor="#2A1808" stopOpacity="0.42" />
                      <Stop offset="0.42" stopColor="#2A1808" stopOpacity="0.2" />
                      <Stop offset="1" stopColor="#2A1808" stopOpacity="0" />
                    </LinearGradient>
                    <LinearGradient id={`cs-side-r-${safeId}`} x1="1" y1="0" x2="0" y2="0">
                      <Stop offset="0" stopColor="#2A1808" stopOpacity="0.42" />
                      <Stop offset="0.42" stopColor="#2A1808" stopOpacity="0.2" />
                      <Stop offset="1" stopColor="#2A1808" stopOpacity="0" />
                    </LinearGradient>
                    <LinearGradient id={`cs-bot-${safeId}`} x1="0" y1="1" x2="0" y2="0">
                      <Stop offset="0" stopColor="#2A1808" stopOpacity="0.22" />
                      <Stop offset="1" stopColor="#2A1808" stopOpacity="0" />
                    </LinearGradient>
                  </Defs>
                )}

                {/* Interior overhanging shadows cast onto the diorama backdrop */}
                {hasRect && hasGradient && (
                  <>
                    <Rect x={l3} y={t3 - 1} width={320 - l3 * 2} height={28} fill={`url(#cs-top-${safeId})`} />
                    <Rect x={l3 - 1} y={t3} width={20} height={160 - t3} fill={`url(#cs-side-l-${safeId})`} />
                    <Rect x={320 - l3 - 19} y={t3} width={20} height={160 - t3} fill={`url(#cs-side-r-${safeId})`} />
                    <Rect x={l2} y={160 - 12} width={320 - l2 * 2} height={12} fill={`url(#cs-bot-${safeId})`} />
                  </>
                )}

                {hasPolygon && (
                  <>
                    {/* STEP 1 (outermost kraft mat wall: warm tan #C8A87A) */}
                    <Polygon points={`0,0 320,0 ${320 - l1},${t1} ${l1},${t1}`} fill="#9A764A" />
                    <Polygon points={`0,0 ${l1},${t1} ${l1},${160 - b1} 0,160`} fill="#C6A476" />
                    <Polygon points={`320,0 ${320 - l1},${t1} ${320 - l1},${160 - b1} 320,160`} fill="#B99667" />
                    <Polygon points={`0,160 ${l1},${160 - b1} ${320 - l1},${160 - b1} 320,160`} fill="#D8BE94" />

                    {/* STEP 2 (mid toasted-kraft recessed wall: #A88454) */}
                    <Polygon points={`${l1},${t1} ${320 - l1},${t1} ${320 - l2},${t2} ${l2},${t2}`} fill="#7F5D35" />
                    <Polygon points={`${l1},${t1} ${l2},${t2} ${l2},${160 - b2} ${l1},${160 - b1}`} fill={innerWallColor} />
                    <Polygon points={`${320 - l1},${t1} ${320 - l2},${t2} ${320 - l2},${160 - b2} ${320 - l1},${160 - b1}`} fill="#9B7749" />
                    <Polygon points={`${l1},${160 - b1} ${l2},${160 - b2} ${320 - l2},${160 - b2} ${320 - l1},${160 - b1}`} fill="#C4A374" />

                    {/* STEP 3 (deepest umber ceiling & inner recess bevel: #684824 / #7C5B34) */}
                    <Polygon points={`${l2},${t2} ${320 - l2},${t2} ${320 - l3},${t3} ${l3},${t3}`} fill="#614321" />
                    <Polygon points={`${l2},${t2} ${l3},${t3} ${l3},${160 - b2} ${l2},${160 - b2}`} fill="#7C5B34" />
                    <Polygon points={`${320 - l2},${t2} ${320 - l3},${t3} ${320 - l3},${160 - b2} ${320 - l2},${160 - b2}`} fill="#70512C" />
                  </>
                )}

                {/* Crisp cut-cardboard step highlight lips between the 3 concentric inner walls */}
                {hasRect && (
                  <>
                    <Rect
                      x={l1}
                      y={t1}
                      width={320 - l1 * 2}
                      height={160 - t1 - b1}
                      fill="none"
                      stroke="#EFE0C0"
                      strokeOpacity={0.78}
                      strokeWidth={1.25}
                    />
                    <Rect
                      x={l2}
                      y={t2}
                      width={320 - l2 * 2}
                      height={160 - t2 - b2}
                      fill="none"
                      stroke="#E2CA9E"
                      strokeOpacity={0.72}
                      strokeWidth={1.15}
                    />
                    <Rect
                      x={l3}
                      y={t3}
                      width={320 - l3 * 2}
                      height={160 - t3 - b2}
                      fill="none"
                      stroke="#4A3217"
                      strokeOpacity={0.62}
                      strokeWidth={1.1}
                    />
                  </>
                )}
              </Svg>
            </View>
          )}
        </View>
      </View>

      {/* Optional integrated footer plaque (e.g., CONTINUE button bar) */}
      {footer ? <View style={styles.footerWrap}>{footer}</View> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  corrugatedOuter: {
    position: 'relative',
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.5,
    borderColor: '#9E7F56',
    borderBottomWidth: 3.5,
    borderBottomColor: '#84653E',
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
    padding: 7,
    borderWidth: 1.25,
    borderColor: '#9C7C52',
    overflow: 'hidden',
  },
  bezelCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.light,
    zIndex: 10,
  },
  cavityOuter: {
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#5B4021',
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
  footerWrap: {
    marginTop: 6,
  },
});

export default CardboardShadowbox;
