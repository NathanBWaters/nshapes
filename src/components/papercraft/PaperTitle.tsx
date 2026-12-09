import React from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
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
  /** Foreground letter fill color. Defaults to `'#2B4157'` (deep paper navy). */
  color?: string;
  /** Thick die-cut paper sticker border color. Defaults to `PAPER.stickerWhite` (`#FBF8F1`). */
  outlineColor?: string;
  /** Layered extruded underside shadow color. Defaults to `PAPER.kraftRim` (`#8C6C44`). */
  extrudeColor?: string;
  /** Heading scale preset or explicit font size in px. Defaults to `'lg'`. */
  size?: PaperTitleSize;
  /** Thickness of the warm-white die-cut border in px. Auto-scaled from `size` when omitted. */
  outlineWidth?: number;
  /** Vertical extrusion depth in px. Auto-scaled from `size` when omitted. */
  extrudeDepth?: number;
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

/**
 * Chunky die-cut extruded paper-cut display heading (`TRIOEVO`, `SETTINGS`,
 * `STARFALL SUMMIT`, `3 New Looks Unlocked!`) with unified thick warm-white
 * sticker outline and rich warm cardboard extrusion shadow below across Web,
 * iOS, and Android.
 */
export const PaperTitle: React.FC<PaperTitleProps> = ({
  text = '',
  segments,
  color = '#2B4157',
  outlineColor = PAPER.stickerWhite,
  extrudeColor = PAPER.kraftRim,
  size = 'lg',
  outlineWidth,
  extrudeDepth,
  align = 'center',
  wrap = false,
  style,
  textStyle,
  testID,
}) => {
  const fontSize = typeof size === 'number' ? size : SIZE_MAP[size];
  const strokeW = outlineWidth ?? Math.max(3, Math.round(fontSize * 0.135));
  const depthY = extrudeDepth ?? Math.max(3, Math.round(fontSize * 0.105));
  const lineHeight = Math.round(fontSize * 1.15);
  const letterSpacing = fontSize >= 38 ? 1.4 : 0.7;

  const fullLabel = segments ? segments.map((s) => s.text).join('') : text;

  const baseTextStyle: TextStyle = {
    fontFamily: DISPLAY_FONT,
    fontSize,
    lineHeight,
    fontWeight: '900',
    letterSpacing,
    textAlign: align,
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

  if (Platform.OS === 'web') {
    const stroke2x = Math.round(strokeW * 2);
    const hasMultiSegments = Boolean(segments && segments.length > 0);
    // Single-color headings use a single semantic DOM node with paintOrder: 'stroke fill'
    // so screen readers & Playwright strict-mode queries (`getByText('PAUSED')`) resolve cleanly to 1 node.
    const webSingleFaceStyle = {
      color,
      WebkitTextFillColor: color,
      WebkitTextStroke: `${stroke2x}px ${outlineColor}`,
      paintOrder: 'stroke fill',
      filter:
        `drop-shadow(0px ${depthY}px 0px ${extrudeColor}) ` +
        `drop-shadow(0px ${depthY + 3}px 6px rgba(54, 41, 32, 0.28))`,
    } as unknown as TextStyle;
    // Multi-color segment titles keep a unified die-cut sticker outline BEHIND letter faces so
    // adjacent letters never bleed white stroke over neighboring colored glyphs.
    const webStickerBackStyle = {
      color: outlineColor,
      WebkitTextFillColor: outlineColor,
      WebkitTextStroke: `${stroke2x}px ${outlineColor}`,
      paintOrder: 'stroke fill',
      filter:
        `drop-shadow(0px ${depthY}px 0px ${extrudeColor}) ` +
        `drop-shadow(0px ${depthY + 3}px 6px rgba(54, 41, 32, 0.28))`,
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
            paddingHorizontal: Math.ceil(strokeW + 1),
          },
          style,
        ]}
      >
        <View style={styles.stack}>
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
          paddingHorizontal: Math.ceil(strokeW + 1),
        },
        style,
      ]}
    >
      <View style={styles.stack}>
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

        {/* Smooth 12-direction chunky warm-white die-cut sticker outline */}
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
};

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
});

export default PaperTitle;
