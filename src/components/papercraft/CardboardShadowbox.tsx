import React, { memo } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, Rect, Svg } from 'react-native-svg';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { LinearGrad, SVG_CAPS, craftBaseStyles, useSafeSvgId } from './craftHelpers';

export interface CardboardShadowboxProps {
  children: React.ReactNode; footer?: React.ReactNode; frameColor?: string;
  outerRimColor?: string; innerWallColor?: string; backdropColor?: string;
  stageHeight?: number; radius?: number; bevelDepth?: number; compactBezel?: boolean;
  style?: StyleProp<ViewStyle>; stageStyle?: StyleProp<ViewStyle>; testID?: string;
}

const SHADOW_GRADS: readonly {
  id: string; coords: readonly [number, number, number, number];
  stops: readonly (readonly [string, string, string])[]; rect: readonly [number, number, number, number];
}[] = [
  { id: 'top', coords: [0, 0, 0, 1], stops: [['0', '#261506', '0.54'], ['0.34', '#261506', '0.32'], ['0.7', '#261506', '0.11'], ['1', '#261506', '0']], rect: [0, 0, 320, 46] },
  { id: 'side-l', coords: [0, 0, 1, 0], stops: [['0', '#261506', '0.4'], ['0.45', '#261506', '0.16'], ['1', '#261506', '0']], rect: [0, 0, 28, 160] },
  { id: 'side-r', coords: [1, 0, 0, 0], stops: [['0', '#261506', '0.4'], ['0.45', '#261506', '0.16'], ['1', '#261506', '0']], rect: [292, 0, 28, 160] },
  { id: 'bot', coords: [0, 1, 0, 0], stops: [['0', '#261506', '0.18'], ['1', '#261506', '0']], rect: [0, 144, 320, 16] },
];

const RING_WEB_SHADOW: ViewStyle =
  Platform.OS === 'web'
    ? ({ boxShadow: 'inset 0 2.5px 4px rgba(34, 18, 4, 0.36), inset 1.5px 0 3px rgba(34, 18, 4, 0.18), inset -1.5px 0 3px rgba(34, 18, 4, 0.20), 0 0 0 0.75px rgba(254, 242, 214, 0.46)' } as unknown as ViewStyle)
    : {};

export const CardboardShadowbox: React.FC<CardboardShadowboxProps> = memo(function CardboardShadowbox({
  children, footer, frameColor = PAPER.gold, outerRimColor, innerWallColor = '#9B7548',
  backdropColor = PAPER.creamDeep, stageHeight, radius = RADIUS.sheet, bevelDepth = 12,
  compactBezel, style, stageStyle, testID,
}) {
  const safeId = useSafeSvgId();
  const isCompact = compactBezel ?? (bevelDepth <= 9 && !footer);
  const outerPad = isCompact ? 2.5 : 5;
  const bezelPad = isCompact ? 3.5 : 6.5;
  const bezelRadius = concentricRadius(radius, outerPad, 9);
  const windowRadius = concentricRadius(bezelRadius, bezelPad, 7);

  const topTotal = Math.max(9.5, Math.round(bevelDepth * 1.24));
  const sideTotal = Math.max(6.5, Math.round(bevelDepth * (isCompact ? 0.8 : 0.9)));
  const botTotal = Math.max(3, Math.round(bevelDepth * (isCompact ? 0.3 : 0.36)));
  const [dt, ds, db] = [topTotal / 4, sideTotal / 4, botTotal / 4];

  const ringSpecs = [
    ['#B69060', '#DAB98C', '#C9A574', '#E9D3AC'],
    ['#916B3E', '#BC9666', innerWallColor, '#D6B78A'],
    ['#6D4B26', '#9A7448', '#8A653B', '#BE9B6C'],
    ['#4A3015', '#78562F', '#694926', '#A27F54'],
  ] as const;

  return (
    <View testID={testID} style={[styles.corrugatedOuter, isCompact && styles.corrugatedOuterCompact, PAPER_SHADOW.lg, { borderRadius: radius, padding: outerPad }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, styles.rimClip, { borderRadius: Math.max(2, radius - 1.5) }]}>
        <PaperTextureLayer tone="kraft" opacity={0.44} />
      </View>
      <View pointerEvents="none" style={[craftBaseStyles.topEdge, styles.outerRimLight, { borderTopLeftRadius: radius - 2, borderTopRightRadius: radius - 2 }]} />

      <View style={[styles.bezel, { backgroundColor: outerRimColor ?? frameColor, borderRadius: bezelRadius, padding: bezelPad }]}>
        <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" />
        <View pointerEvents="none" style={[craftBaseStyles.topEdge, styles.bezelCatchlight, { borderTopLeftRadius: bezelRadius - 1, borderTopRightRadius: bezelRadius - 1 }]} />

        <View style={[styles.cavityOuter, { borderRadius: windowRadius, backgroundColor: backdropColor, minHeight: stageHeight }, stageStyle]}>
          <View
            style={[styles.stageContent, {
              paddingTop: Math.max(4, Math.round(topTotal * (isCompact ? 0.55 : 0.72))),
              paddingHorizontal: Math.max(4, Math.round(sideTotal * (isCompact ? 0.6 : 0.8))),
              paddingBottom: Math.max(3, Math.round(botTotal + 1.5)),
            }]}
          >
            {children}
          </View>

          <View pointerEvents="none" style={styles.recessedWallsOverlay}>
            {SVG_CAPS.svg && SVG_CAPS.rect && SVG_CAPS.gradient && (
              <View
                pointerEvents="none"
                style={[styles.innerShadowClip, {
                  top: Math.max(0, topTotal - 1), left: Math.max(0, sideTotal - 1),
                  right: Math.max(0, sideTotal - 1), bottom: Math.max(0, botTotal - 1),
                  borderRadius: Math.max(2, windowRadius - 7.5),
                }]}
              >
                <Svg width="100%" height="100%" viewBox="0 0 320 160" preserveAspectRatio="none">
                  <Defs>
                    {SHADOW_GRADS.map((g) => (
                      <LinearGrad key={g.id} id={`cs-${g.id}-${safeId}`} x1={g.coords[0]} y1={g.coords[1]} x2={g.coords[2]} y2={g.coords[3]} stops={g.stops} />
                    ))}
                  </Defs>
                  {SHADOW_GRADS.map((g) => (
                    <Rect key={g.id} x={g.rect[0]} y={g.rect[1]} width={g.rect[2]} height={g.rect[3]} fill={`url(#cs-${g.id}-${safeId})`} />
                  ))}
                </Svg>
              </View>
            )}

            {ringSpecs.map(([top, left, right, bottom], idx) => (
              <View
                key={idx} pointerEvents="none"
                style={[styles.tunnelRing, RING_WEB_SHADOW, {
                  top: idx * dt, left: idx * ds, right: idx * ds, bottom: idx * db,
                  borderRadius: Math.max(2.5, windowRadius - idx * 2.0),
                  borderTopWidth: dt + 0.65, borderLeftWidth: ds + 0.65, borderRightWidth: ds + 0.65, borderBottomWidth: db + 0.65,
                  borderTopColor: top, borderLeftColor: left, borderRightColor: right, borderBottomColor: bottom, zIndex: 4 - idx,
                }]}
              />
            ))}

            <View pointerEvents="none" style={[styles.bottomSillCatchlight, { left: sideTotal, right: sideTotal, bottom: Math.max(0, botTotal - 0.5) }]} />
          </View>
        </View>
      </View>

      {footer ? <View style={styles.footerWrap}>{footer}</View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  corrugatedOuter: { position: 'relative', backgroundColor: '#F3E8D3', borderWidth: 1.5, borderColor: '#B5966C', borderBottomWidth: 3.5, borderBottomColor: '#94744B' },
  corrugatedOuterCompact: { borderWidth: 1.25, borderBottomWidth: 2.5 },
  rimClip: { overflow: 'hidden' },
  outerRimLight: { height: 1.5, backgroundColor: PAPER_RIM.light, zIndex: 10 },
  bezel: { position: 'relative', borderWidth: 1.25, borderColor: '#B58D42', overflow: 'hidden' },
  bezelCatchlight: { height: 1.5, backgroundColor: 'rgba(255, 253, 245, 0.85)', zIndex: 10 },
  cavityOuter: { position: 'relative', overflow: 'hidden', borderWidth: 1.25, borderColor: '#72512B' },
  stageContent: { position: 'relative', zIndex: 2, flex: 1 },
  recessedWallsOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 8 },
  innerShadowClip: { position: 'absolute', overflow: 'hidden', zIndex: 1 },
  tunnelRing: { position: 'absolute', backgroundColor: 'transparent' },
  bottomSillCatchlight: { position: 'absolute', height: 1, backgroundColor: 'rgba(255, 250, 236, 0.66)', zIndex: 6 },
  footerWrap: { marginTop: 6 },
});

export default CardboardShadowbox;
