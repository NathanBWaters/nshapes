import React, { memo } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Polygon, Rect, Svg } from 'react-native-svg';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { SVG_CAPS } from './craftHelpers';

export interface PaperTitleSegment { text: string; color: string }
export type PaperTitleSize = 'sm' | 'md' | 'lg' | 'xl' | 'hero' | number;

export interface PaperTitleProps {
  text?: string; segments?: readonly PaperTitleSegment[]; color?: string;
  outlineColor?: string; extrudeColor?: string; size?: PaperTitleSize;
  outlineWidth?: number; extrudeDepth?: number; letterTilt?: boolean;
  sparkles?: boolean; align?: 'left' | 'center' | 'right'; wrap?: boolean;
  style?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle>; testID?: string;
}

const SIZE_MAP: Record<Exclude<PaperTitleSize, number>, number> = { sm: 20, md: 26, lg: 32, xl: 40, hero: 52 };
const RADIAL_12: readonly (readonly [number, number])[] = [
  [1, 0], [0.866, 0.5], [0.5, 0.866], [0, 1], [-0.5, 0.866], [-0.866, 0.5],
  [-1, 0], [-0.866, -0.5], [-0.5, -0.866], [0, -1], [0.5, -0.866], [0.866, -0.5],
];
const EXTRUDE_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 1], [0.82, 0.65], [-0.82, 0.65], [1, 0.15], [-1, 0.15], [0, 0.4],
];
const LETTER_TILT_PATTERN: readonly (readonly [number, number])[] = [
  [-1.3, 0.4], [0.9, -0.5], [-0.8, 0.3], [1.2, -0.4], [-1.1, 0.2], [1.0, -0.6], [-0.9, 0.5],
];

const SPARK_4PT = (cx: number, cy: number, r: number): string =>
  `${cx},${cy - r} ${cx + r * 0.3},${cy - r * 0.3} ${cx + r},${cy} ${cx + r * 0.3},${cy + r * 0.3} ` +
  `${cx},${cy + r} ${cx - r * 0.3},${cy + r * 0.3} ${cx - r},${cy} ${cx - r * 0.3},${cy - r * 0.3}`;

const FLANK_SPECS: readonly {
  side: 'left' | 'right';
  big: readonly [number, number, number];
  sm: readonly [number, number, number];
  rects: readonly (readonly [number, number, number, number, string, string])[];
}[] = [
  { side: 'left', big: [10, 24, 7.5], sm: [18, 10, 3.8], rects: [[4, 8, 4.5, 2.5, '#E86B2C', 'rotate(-24 6 9)'], [14, 35, 4, 2.3, '#72B5A4', 'rotate(28 16 36)']] },
  { side: 'right', big: [14, 17, 8], sm: [6, 33, 4], rects: [[5, 6, 4.2, 2.4, '#6CA9D6', 'rotate(22 7 7)'], [14, 34, 4.4, 2.4, '#EC8A96', 'rotate(-20 16 35)']] },
];

export const PaperTitle: React.FC<PaperTitleProps> = memo(function PaperTitle({
  text = '', segments, color = '#2A3E52', outlineColor = '#FFFFFF', extrudeColor = PAPER.kraftRim,
  size = 'lg', outlineWidth, extrudeDepth, letterTilt = false, sparkles = false,
  align = 'center', wrap = false, style, textStyle, testID,
}) {
  const fontSize = typeof size === 'number' ? size : SIZE_MAP[size];
  const strokeW = outlineWidth ?? Math.max(3, Math.round(fontSize * 0.14));
  const depthY = extrudeDepth ?? Math.max(3, Math.round(fontSize * 0.11));
  const letterSpacing = fontSize >= 38 ? 1.4 : 0.7;
  const fullLabel = segments ? segments.map((s) => s.text).join('') : text;
  const hasMultiSegments = Boolean(segments && segments.length > 0);
  const isTiltedWeb = letterTilt && !wrap && Platform.OS === 'web';
  const lines = wrap ? undefined : 1;

  const baseTextStyle: TextStyle = {
    fontFamily: DISPLAY_FONT, fontSize, lineHeight: Math.round(fontSize * 1.15),
    fontWeight: '900', letterSpacing, textAlign: align,
  };
  const hiddenProps = { importantForAccessibility: 'no-hide-descendants' as const, accessible: false, numberOfLines: lines };
  const content = hasMultiSegments
    ? segments!.map((seg, i) => <Text key={i} style={{ color: seg.color }}>{seg.text}</Text>)
    : fullLabel;

  const flankH = Math.max(28, Math.round(fontSize * 0.92));
  const sparkleFlanks = sparkles && SVG_CAPS.svg && SVG_CAPS.polygon
    ? FLANK_SPECS.map((f) => (
        <View key={f.side} pointerEvents="none" style={[styles.sparkFlank, f.side === 'left' ? styles.sparkLeft : styles.sparkRight, { height: flankH }]}>
          <Svg width={24} height={flankH} viewBox="0 0 24 44">
            <Polygon points={SPARK_4PT(...f.big)} fill="#F6CA32" stroke="#FFFFFF" strokeWidth={1.2} />
            <Polygon points={SPARK_4PT(...f.sm)} fill="#FFE46B" />
            {SVG_CAPS.rect && f.rects.map(([x, y, w, h, fill, tf], idx) => (
              <Rect key={idx} x={x} y={y} width={w} height={h} rx={0.8} fill={fill} transform={tf} />
            ))}
          </Svg>
        </View>
      ))
    : null;

  let body: React.ReactNode;
  if (isTiltedWeb) {
    const items: { ch: string; col: string }[] = [];
    for (const seg of hasMultiSegments ? segments! : [{ text: fullLabel, color }]) {
      for (const ch of seg.text) items.push({ ch, col: seg.color });
    }
    const rowFilterStyle = {
      filter: `drop-shadow(0px ${depthY}px 0px ${extrudeColor}) drop-shadow(0px ${depthY + 3}px 5px rgba(48, 32, 16, 0.34))`,
    } as unknown as ViewStyle;
    const glyphWebStyle = { WebkitTextStroke: `${Math.round(strokeW * 2)}px ${outlineColor}`, paintOrder: 'stroke fill' } as unknown as TextStyle;
    const mid = (items.length - 1) / 2;

    body = (
      <View accessible accessibilityRole="header" accessibilityLabel={fullLabel} style={[styles.tiltRow, rowFilterStyle]}>
        {items.map((item, idx) => {
          const [deg, dy] = LETTER_TILT_PATTERN[idx % LETTER_TILT_PATTERN.length];
          const norm = mid > 0 ? (idx - mid) / mid : 0;
          const archDy = norm * norm * Math.min(3.2, fontSize * 0.06);
          return (
            <Text
              key={idx}
              style={[
                baseTextStyle,
                { color: item.col, letterSpacing: 0, marginHorizontal: letterSpacing * 0.45, transform: [{ rotate: `${deg}deg` }, { translateY: dy + archDy }] },
                glyphWebStyle, textStyle,
              ]}
            >
              {item.ch}
            </Text>
          );
        })}
      </View>
    );
  } else if (Platform.OS === 'web') {
    const rs = `${Math.max(1, strokeW * 0.42).toFixed(1)}px`;
    const webBaseStroke = {
      WebkitTextStroke: `${Math.round(strokeW * 2)}px ${outlineColor}`,
      paintOrder: 'stroke fill',
      textShadow: `${rs} 0 0 ${outlineColor}, -${rs} 0 0 ${outlineColor}, 0 ${rs} 0 ${outlineColor}, 0 -${rs} 0 ${outlineColor}`,
      filter: `drop-shadow(0px ${depthY}px 0px ${extrudeColor}) drop-shadow(0px ${depthY + 3.5}px 6px rgba(48, 32, 16, 0.34))`,
    };
    const singleFace = { color, WebkitTextFillColor: color, ...webBaseStroke } as unknown as TextStyle;
    const stickerBack = { color: outlineColor, WebkitTextFillColor: outlineColor, ...webBaseStroke, userSelect: 'none' } as unknown as TextStyle;

    body = (
      <>
        {hasMultiSegments && <Text {...hiddenProps} style={[baseTextStyle, styles.layerAbsolute, textStyle, stickerBack]}>{fullLabel}</Text>}
        <Text accessibilityRole="header" numberOfLines={lines} style={[baseTextStyle, styles.webFace, hasMultiSegments ? { color } : singleFace, textStyle]}>
          {content}
        </Text>
      </>
    );
  } else {
    const layer = (offsets: readonly (readonly [number, number])[], keyPfx: string, col: string, y0: number) =>
      offsets.map(([dx, dy], idx) => (
        <Text
          key={`${keyPfx}-${idx}`} {...hiddenProps}
          style={[baseTextStyle, styles.layerAbsolute, textStyle, { color: col, transform: [{ translateX: dx * strokeW }, { translateY: y0 + dy * strokeW }] }]}
        >
          {fullLabel}
        </Text>
      ));
    body = (
      <>
        {layer(EXTRUDE_OFFSETS, 'ext', extrudeColor, depthY)}
        {layer(RADIAL_12, 'out', outlineColor, 0)}
        <Text accessibilityRole="header" numberOfLines={lines} style={[baseTextStyle, { color }, textStyle]}>{content}</Text>
      </>
    );
  }

  const padExtra = isTiltedWeb ? 1 : 0;
  return (
    <View
      testID={testID}
      style={[
        styles.wrap,
        align === 'left' ? styles.alignLeft : align === 'right' ? styles.alignRight : styles.alignCenter,
        {
          paddingTop: Math.ceil(strokeW + padExtra),
          paddingBottom: Math.ceil(strokeW + depthY + padExtra),
          paddingHorizontal: Math.ceil(strokeW + (sparkles ? 24 : 1 + padExtra)),
        },
        style,
      ]}
    >
      <View style={styles.stack}>{sparkleFlanks}{body}</View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  alignCenter: { alignItems: 'center' },
  alignLeft: { alignItems: 'flex-start' },
  alignRight: { alignItems: 'flex-end' },
  stack: { position: 'relative' },
  tiltRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  layerAbsolute: { position: 'absolute', top: 0, left: 0, right: 0 },
  webFace: { position: 'relative', zIndex: 2 },
  sparkFlank: { position: 'absolute', top: '50%', marginTop: -18, width: 24, zIndex: 3 },
  sparkLeft: { left: -24 },
  sparkRight: { right: -24 },
});

export default PaperTitle;
