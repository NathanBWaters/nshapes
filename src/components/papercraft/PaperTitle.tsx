import React, { memo } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Polygon, Rect, Svg } from 'react-native-svg';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';

export interface PaperTitleSegment {
  text: string;
  color: string;
}

export type PaperTitleSize = 'sm' | 'md' | 'lg' | 'xl' | 'hero' | number;

export interface PaperTitleProps {
  /** Single-color display heading text (ignored when `segments` is supplied). */
  text?: string;
  /** Multi-color text segments (e.g. `TRIO` navy + `EVO` flame-orange). */
  segments?: readonly PaperTitleSegment[];
  /** Foreground letter fill color. Defaults to `'#2A3E52'` (deep slate-navy). */
  color?: string;
  /** Thick die-cut paper sticker border color. Defaults to crisp pure `'#FFFFFF'`. */
  outlineColor?: string;
  /** Layered extruded underside shadow color. Defaults to `PAPER.kraftRim` (`#8C7254`). */
  extrudeColor?: string;
  /** Heading scale preset or explicit font size in px. Defaults to `'lg'`. */
  size?: PaperTitleSize;
  /** Thickness of the die-cut white sticker border in px. Auto-scaled from `size` when omitted. */
  outlineWidth?: number;
  /** Vertical extrusion depth in px. Auto-scaled from `size` when omitted. */
  extrudeDepth?: number;
  /** Subtle playful ±1.2° hand-cut cardstock wiggle on hero letter glyphs. Defaults to `false`. */
  letterTilt?: boolean;
  /** Render crisp cut-paper golden 4-point sparkles & subtle confetti flecks flanking the title. Defaults to `false`. */
  sparkles?: boolean;
  /** Text alignment. Defaults to `'center'`. */
  align?: 'left' | 'center' | 'right';
  /** Allow multi-line wrapping instead of single line. Defaults to `false`. */
  wrap?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

const SIZE_MAP: Record<Exclude<PaperTitleSize, number>, number> = {
  sm: 20,
  md: 26,
  lg: 32,
  xl: 40,
  hero: 52,
};

// 12-direction radial ring for smooth rounded native die-cut sticker outlines
const RADIAL_12: readonly (readonly [number, number])[] = [
  [1, 0],
  [0.866, 0.5],
  [0.5, 0.866],
  [0, 1],
  [-0.5, 0.866],
  [-0.866, 0.5],
  [-1, 0],
  [-0.866, -0.5],
  [-0.5, -0.866],
  [0, -1],
  [0.5, -0.866],
  [0.866, -0.5],
];

// 6-direction bottom-weighted extrusion offsets so the warm cardboard shadow matches the full chunky sticker outline
const EXTRUDE_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.82, 0.65],
  [-0.82, 0.65],
  [1, 0.15],
  [-1, 0.15],
  [0, 0.4],
];

// Subtle alternating per-letter wiggle angles (deg) & baseline micro-offsets (px) when `letterTilt` is enabled
const LETTER_TILT_PATTERN: readonly (readonly [number, number])[] = [
  [-1.3, 0.4],
  [0.9, -0.5],
  [-0.8, 0.3],
  [1.2, -0.4],
  [-1.1, 0.2],
  [1.0, -0.6],
  [-0.9, 0.5],
];

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const SPARK_4PT = (cx: number, cy: number, r: number): string =>
  `${cx},${cy - r} ${cx + r * 0.3},${cy - r * 0.3} ${cx + r},${cy} ${cx + r * 0.3},${cy + r * 0.3} ${cx},${cy + r} ${cx - r * 0.3},${cy + r * 0.3} ${cx - r},${cy} ${cx - r * 0.3},${cy - r * 0.3}`;

/**
 * Chunky die-cut stacked paper-cut display heading (`TRIOEVO`, `SETTINGS`,
 * `STARFALL SUMMIT`, `3 New Looks Unlocked!`) with crisp `#FFFFFF` sticker
 * outline, rounded miter softening, warm umber cardboard extrusion shadow,
 * optional playful `letterTilt`, and optional cut-paper golden `sparkles` & confetti.
 */
export const PaperTitle: React.FC<PaperTitleProps> = memo(function PaperTitle({
  text = '',
  segments,
  color = '#2A3E52',
  outlineColor = '#FFFFFF',
  extrudeColor = PAPER.kraftRim,
  size = 'lg',
  outlineWidth,
  extrudeDepth,
  letterTilt = false,
  sparkles = false,
  align = 'center',
  wrap = false,
  style,
  textStyle,
  testID,
}) {
  const fontSize = typeof size === 'number' ? size : SIZE_MAP[size];
  const strokeW = outlineWidth ?? Math.max(3, Math.round(fontSize * 0.14));
  const depthY = extrudeDepth ?? Math.max(3, Math.round(fontSize * 0.11));
  const lineHeight = Math.round(fontSize * 1.15);
  const letterSpacing = fontSize >= 38 ? 1.4 : 0.7;

  const fullLabel = segments ? segments.map((s) => s.text).join('') : text;
  const hasSvg = isSvgEl(Svg) && isSvgEl(Polygon);
  const hasRect = isSvgEl(Rect);

  const baseTextStyle: TextStyle = {
    fontFamily: DISPLAY_FONT,
    fontSize,
    lineHeight,
    fontWeight: '900',
    letterSpacing,
    textAlign: align,
  };

  const renderSparkleFlanks = () => {
    if (!sparkles || !hasSvg) return null;
    const flankH = Math.max(28, Math.round(fontSize * 0.92));
    return (
      <>
        <View pointerEvents="none" style={[styles.sparkFlank, styles.sparkLeft, { height: flankH }]}>
          <Svg width={24} height={flankH} viewBox="0 0 24 44">
            <Polygon points={SPARK_4PT(10, 24, 7.5)} fill="#F6CA32" stroke="#FFFFFF" strokeWidth={1.2} />
            <Polygon points={SPARK_4PT(18, 10, 3.8)} fill="#FFE46B" />
            {hasRect && (
              <>
                <Rect x={4} y={8} width={4.5} height={2.5} rx={0.8} fill="#E86B2C" transform="rotate(-24 6 9)" />
                <Rect x={14} y={35} width={4} height={2.3} rx={0.8} fill="#72B5A4" transform="rotate(28 16 36)" />
              </>
            )}
          </Svg>
        </View>
        <View pointerEvents="none" style={[styles.sparkFlank, styles.sparkRight, { height: flankH }]}>
          <Svg width={24} height={flankH} viewBox="0 0 24 44">
            <Polygon points={SPARK_4PT(14, 17, 8)} fill="#F6CA32" stroke="#FFFFFF" strokeWidth={1.2} />
            <Polygon points={SPARK_4PT(6, 33, 4)} fill="#FFE46B" />
            {hasRect && (
              <>
                <Rect x={5} y={6} width={4.2} height={2.4} rx={0.8} fill="#6CA9D6" transform="rotate(22 7 7)" />
                <Rect x={14} y={34} width={4.4} height={2.4} rx={0.8} fill="#EC8A96" transform="rotate(-20 16 35)" />
              </>
            )}
          </Svg>
        </View>
      </>
    );
  };

  const renderContent = (overrideColor?: string) => {
    if (segments && segments.length > 0) {
      return segments.map((seg, i) => (
        <Text key={i} style={{ color: overrideColor ?? seg.color }}>
          {seg.text}
        </Text>
      ));
    }
    return fullLabel;
  };

  // Optional gentle hand-cut per-letter wiggle (Web inline-block spans on hero titles)
  const renderTiltedChars = () => {
    const items: { ch: string; col: string }[] = [];
    if (segments && segments.length > 0) {
      for (const seg of segments) {
        for (const ch of seg.text) items.push({ ch, col: seg.color });
      }
    } else {
      for (const ch of fullLabel) items.push({ ch, col: color });
    }
    // Apply drop-shadow filter ONCE on the row container instead of per letter
    // (cuts WebKit filter render passes from 2×N letters down to 2 passes!)
    const rowFilterStyle =
      Platform.OS === 'web'
        ? ({
            filter:
              `drop-shadow(0px ${depthY}px 0px ${extrudeColor}) ` +
              `drop-shadow(0px ${depthY + 3}px 5px rgba(48, 32, 16, 0.34))`,
          } as unknown as ViewStyle)
        : undefined;
    const stroke2x = Math.round(strokeW * 2);
    const glyphWebStyle =
      Platform.OS === 'web'
        ? ({
            WebkitTextStroke: `${stroke2x}px ${outlineColor}`,
            paintOrder: 'stroke fill',
          } as unknown as TextStyle)
        : undefined;
    return (
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={fullLabel}
        style={[styles.tiltRow, rowFilterStyle]}
      >
        {items.map((item, idx) => {
          const [deg, dy] = LETTER_TILT_PATTERN[idx % LETTER_TILT_PATTERN.length];
          const mid = (items.length - 1) / 2;
          const norm = mid > 0 ? (idx - mid) / mid : 0;
          // Gentle subtle upward arch curve across hero words like TRIOEVO
          const archDy = norm * norm * Math.min(3.2, fontSize * 0.06);

          return (
            <Text
              key={idx}
              style={[
                baseTextStyle,
                {
                  color: item.col,
                  letterSpacing: 0,
                  marginHorizontal: letterSpacing * 0.45,
                  transform: [{ rotate: `${deg}deg` }, { translateY: dy + archDy }],
                },
                glyphWebStyle,
                textStyle,
              ]}
            >
              {item.ch}
            </Text>
          );
        })}
      </View>
    );
  };

  if (letterTilt && !wrap && Platform.OS === 'web') {
    return (
      <View
        testID={testID}
        style={[
          styles.wrap,
          align === 'left'
            ? styles.alignLeft
            : align === 'right'
              ? styles.alignRight
              : styles.alignCenter,
          {
            paddingTop: Math.ceil(strokeW + 1),
            paddingBottom: Math.ceil(strokeW + depthY + 1),
            paddingHorizontal: Math.ceil(strokeW + (sparkles ? 24 : 2)),
          },
          style,
        ]}
      >
        <View style={styles.stack}>
          {renderSparkleFlanks()}
          {renderTiltedChars()}
        </View>
      </View>
    );
  }

  if (Platform.OS === 'web') {
    const stroke2x = Math.round(strokeW * 2);
    const hasMultiSegments = Boolean(segments && segments.length > 0);
    // Soften miter spikes on pointy glyphs (A/M/V/W) via micro-rounded outline textShadow halo + stroke fill
    const roundSoften = `${Math.max(1, strokeW * 0.42).toFixed(1)}px`;
    const webOutlineSoftShadow =
      `${roundSoften} 0 0 ${outlineColor}, -${roundSoften} 0 0 ${outlineColor}, ` +
      `0 ${roundSoften} 0 ${outlineColor}, 0 -${roundSoften} 0 ${outlineColor}`;
    const webDropFilter =
      `drop-shadow(0px ${depthY}px 0px ${extrudeColor}) ` +
      `drop-shadow(0px ${depthY + 3.5}px 6px rgba(48, 32, 16, 0.34))`;

    // Single-color headings use a single semantic DOM node with paintOrder: 'stroke fill'
    // so screen readers & Playwright strict-mode queries (`getByText('PAUSED')`) resolve cleanly to 1 node.
    const webSingleFaceStyle = {
      color,
      WebkitTextFillColor: color,
      WebkitTextStroke: `${stroke2x}px ${outlineColor}`,
      paintOrder: 'stroke fill',
      textShadow: webOutlineSoftShadow,
      filter: webDropFilter,
    } as unknown as TextStyle;

    // Multi-color segment titles keep a unified die-cut sticker outline BEHIND letter faces so
    // adjacent letters never bleed white stroke over neighboring colored glyphs.
    const webStickerBackStyle = {
      color: outlineColor,
      WebkitTextFillColor: outlineColor,
      WebkitTextStroke: `${stroke2x}px ${outlineColor}`,
      paintOrder: 'stroke fill',
      textShadow: webOutlineSoftShadow,
      filter: webDropFilter,
      userSelect: 'none',
    } as unknown as TextStyle;

    return (
      <View
        testID={testID}
        style={[
          styles.wrap,
          align === 'left'
            ? styles.alignLeft
            : align === 'right'
              ? styles.alignRight
              : styles.alignCenter,
          {
            paddingTop: Math.ceil(strokeW),
            paddingBottom: Math.ceil(strokeW + depthY),
            paddingHorizontal: Math.ceil(strokeW + (sparkles ? 24 : 1)),
          },
          style,
        ]}
      >
        <View style={styles.stack}>
          {renderSparkleFlanks()}
          {hasMultiSegments && (
            <Text
              importantForAccessibility="no-hide-descendants"
              accessible={false}
              numberOfLines={wrap ? undefined : 1}
              style={[baseTextStyle, styles.layerAbsolute, textStyle, webStickerBackStyle]}
            >
              {fullLabel}
            </Text>
          )}

          {/* Crisp front display letter face */}
          <Text
            accessibilityRole="header"
            numberOfLines={wrap ? undefined : 1}
            style={[
              baseTextStyle,
              styles.webFace,
              hasMultiSegments ? { color } : webSingleFaceStyle,
              textStyle,
            ]}
          >
            {renderContent()}
          </Text>
        </View>
      </View>
    );
  }

  // Native (iOS / Android / Jest): chunky extruded cardboard underside + smooth 12-way white sticker rim + crisp face
  return (
    <View
      testID={testID}
      style={[
        styles.wrap,
        align === 'left'
          ? styles.alignLeft
          : align === 'right'
            ? styles.alignRight
            : styles.alignCenter,
        {
          paddingTop: Math.ceil(strokeW),
          paddingBottom: Math.ceil(strokeW + depthY),
          paddingHorizontal: Math.ceil(strokeW + (sparkles ? 24 : 1)),
        },
        style,
      ]}
    >
      <View style={styles.stack}>
        {renderSparkleFlanks()}
        {/* Chunky warm cardboard extrusion shadow underneath the full sticker width */}
        {EXTRUDE_OFFSETS.map(([dx, dy], idx) => (
          <Text
            key={`ext-${idx}`}
            importantForAccessibility="no-hide-descendants"
            accessible={false}
            numberOfLines={wrap ? undefined : 1}
            style={[
              baseTextStyle,
              styles.layerAbsolute,
              textStyle,
              {
                color: extrudeColor,
                transform: [
                  { translateX: dx * strokeW },
                  { translateY: depthY + dy * strokeW },
                ],
              },
            ]}
          >
            {fullLabel}
          </Text>
        ))}

        {/* Smooth 12-direction chunky white die-cut sticker outline */}
        {RADIAL_12.map(([dx, dy], idx) => (
          <Text
            key={`out-${idx}`}
            importantForAccessibility="no-hide-descendants"
            accessible={false}
            numberOfLines={wrap ? undefined : 1}
            style={[
              baseTextStyle,
              styles.layerAbsolute,
              textStyle,
              {
                color: outlineColor,
                transform: [
                  { translateX: dx * strokeW },
                  { translateY: dy * strokeW },
                ],
              },
            ]}
          >
            {fullLabel}
          </Text>
        ))}

        {/* Primary accessible colored face */}
        <Text
          accessibilityRole="header"
          numberOfLines={wrap ? undefined : 1}
          style={[baseTextStyle, { color }, textStyle]}
        >
          {renderContent()}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
  alignCenter: {
    alignItems: 'center',
  },
  alignLeft: {
    alignItems: 'flex-start',
  },
  alignRight: {
    alignItems: 'flex-end',
  },
  stack: {
    position: 'relative',
  },
  tiltRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  layerAbsolute: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  webFace: {
    position: 'relative',
    zIndex: 2,
  },
  sparkFlank: {
    position: 'absolute',
    top: '50%',
    marginTop: -18,
    width: 24,
    zIndex: 3,
  },
  sparkLeft: {
    left: -24,
  },
  sparkRight: {
    right: -24,
  },
});

export default PaperTitle;
