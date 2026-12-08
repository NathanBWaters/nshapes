import React, { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, LinearGradient, Polygon, Rect, Stop, Svg } from 'react-native-svg';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';

export interface CardboardShadowboxProps {
  /** Diorama stage content rendered inside the recessed cardboard box. */
  children: React.ReactNode;
  /** Optional integrated bottom bar inside the outer corrugated rim (e.g. Home CONTINUE plate). */
  footer?: React.ReactNode;
  /** Front mat bezel color surrounding the recessed window. Defaults to `PAPER.gold`. */
  frameColor?: string;
  /** Inner beveled cardboard wall shade. Defaults to `'#A38258'`. */
  innerWallColor?: string;
  /** Recessed backdrop paper color. Defaults to `PAPER.creamDeep`. */
  backdropColor?: string;
  /** Optional minimum height for the recessed diorama opening. */
  stageHeight?: number;
  /** Outer cardboard rim corner radius. Defaults to `RADIUS.sheet` (`18`). */
  radius?: number;
  /** Visual depth of the recessed inner cardboard walls in px. Defaults to `10`. */
  bevelDepth?: number;
  style?: StyleProp<ViewStyle>;
  stageStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Recessed 3D layered cardboard diorama frame with mitered inner kraft depth
 * walls, overhanging interior shadow, and optional integrated footer plaque.
 */
export const CardboardShadowbox: React.FC<CardboardShadowboxProps> = ({
  children,
  footer,
  frameColor = PAPER.gold,
  innerWallColor = '#A38258',
  backdropColor = PAPER.creamDeep,
  stageHeight,
  radius = RADIUS.sheet,
  bevelDepth = 10,
  style,
  stageStyle,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const outerPad = 5;
  const bezelRadius = concentricRadius(radius, outerPad, 10);
  const windowRadius = concentricRadius(bezelRadius, 7, 8);
  const hasGradient = Boolean(Defs && LinearGradient && Stop);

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
      {/* Top 1px warm kraft catchlight */}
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
        <View
          pointerEvents="none"
          style={[
            styles.bezelCatchlight,
            { borderTopLeftRadius: bezelRadius - 1, borderTopRightRadius: bezelRadius - 1 },
          ]}
        />

        {/* Recessed shadowbox cavity */}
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
          {/* Layered SVG mitered beveled cardboard depth walls + interior overhang shadows */}
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <Svg width="100%" height="100%" viewBox="0 0 320 160" preserveAspectRatio="none">
              {hasGradient && (
                <Defs>
                  <LinearGradient id={`cs-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={PAPER.corrugatedDark} stopOpacity="0.62" />
                    <Stop offset="0.6" stopColor={PAPER.ink} stopOpacity="0.22" />
                    <Stop offset="1" stopColor={PAPER.ink} stopOpacity="0" />
                  </LinearGradient>
                  <LinearGradient id={`cs-side-l-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={PAPER.corrugatedDark} stopOpacity="0.45" />
                    <Stop offset="1" stopColor={PAPER.ink} stopOpacity="0" />
                  </LinearGradient>
                  <LinearGradient id={`cs-side-r-${safeId}`} x1="1" y1="0" x2="0" y2="0">
                    <Stop offset="0" stopColor={PAPER.corrugatedDark} stopOpacity="0.45" />
                    <Stop offset="1" stopColor={PAPER.ink} stopOpacity="0" />
                  </LinearGradient>
                </Defs>
              )}

              {/* Mitered top inner cardboard roof */}
              <Polygon
                points={`0,0 320,0 ${320 - bevelDepth},${bevelDepth} ${bevelDepth},${bevelDepth}`}
                fill={PAPER.corrugated}
              />
              {/* Mitered left inner wall */}
              <Polygon
                points={`0,0 ${bevelDepth},${bevelDepth} ${bevelDepth},${160 - bevelDepth * 0.6} 0,160`}
                fill={innerWallColor}
              />
              {/* Mitered right inner wall */}
              <Polygon
                points={`320,0 ${320 - bevelDepth},${bevelDepth} ${320 - bevelDepth},${160 - bevelDepth * 0.6} 320,160`}
                fill={innerWallColor}
              />
              {/* Second thin inner cardboard step line for multi-ply depth */}
              <Rect
                x={bevelDepth}
                y={bevelDepth}
                width={320 - bevelDepth * 2}
                height={160 - bevelDepth * 1.4}
                fill="none"
                stroke={PAPER.kraftLight}
                strokeOpacity={0.55}
                strokeWidth={1.2}
              />

              {/* Interior cast shadow bands */}
              {hasGradient && (
                <>
                  <Rect x="0" y="0" width="320" height={bevelDepth + 18} fill={`url(#cs-top-${safeId})`} />
                  <Rect x="0" y="0" width={bevelDepth + 12} height="160" fill={`url(#cs-side-l-${safeId})`} />
                  <Rect x={320 - (bevelDepth + 12)} y="0" width={bevelDepth + 12} height="160" fill={`url(#cs-side-r-${safeId})`} />
                </>
              )}
            </Svg>
          </View>

          {/* Actual diorama content */}
          <View style={[styles.stageContent, { padding: Math.max(6, bevelDepth - 2) }]}>
            {children}
          </View>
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
    backgroundColor: PAPER.kraft,
    borderWidth: 2,
    borderColor: PAPER.kraftRim,
    borderBottomWidth: 4,
    borderBottomColor: PAPER.corrugated,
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
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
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
    borderColor: PAPER.corrugatedDark,
  },
  stageContent: {
    position: 'relative',
    zIndex: 3,
    flex: 1,
  },
  footerWrap: {
    marginTop: 6,
  },
});

export default CardboardShadowbox;
