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

const RADIAL_8: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.72, 0.72],
  [-0.72, 0.72],
  [0.72, -0.72],
  [-0.72, -0.72],
];

/**
 * Chunky die-cut extruded paper-cut display heading (`TRIOEVO`, `SETTINGS`,
 * `3 New Looks Unlocked!`) with thick warm-white sticker border and layered
 * warm tabletop drop shadow across Web, iOS, and Android.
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
  const strokeW = outlineWidth ?? Math.max(2.5, Math.round(fontSize * 0.12));
  const depthY = extrudeDepth ?? Math.max(2.5, Math.round(fontSize * 0.095));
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
    const webOutlineStyle = {
      WebkitTextStroke: `${stroke2x}px ${outlineColor}`,
      paintOrder: 'stroke fill',
      textShadow: `0px ${depthY}px 0px ${extrudeColor}, 0px ${depthY + 3}px 7px rgba(54, 41, 32, 0.24)`,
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
          { paddingVertical: Math.ceil(strokeW), paddingHorizontal: Math.ceil(strokeW) },
          style,
        ]}
      >
        <Text
          accessibilityRole="header"
          numberOfLines={wrap ? undefined : 1}
          style={[baseTextStyle, { color }, webOutlineStyle, textStyle]}
        >
          {renderContent()}
        </Text>
      </View>
    );
  }

  // Native (iOS / Android / Jest): layered extruded shadow + 8-way sticker outline + crisp face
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
          paddingHorizontal: Math.ceil(strokeW),
        },
        style,
      ]}
    >
      <View style={styles.nativeStack}>
        {/* Extruded warm paper shadow layer */}
        <Text
          importantForAccessibility="no-hide-descendants"
          accessible={false}
          numberOfLines={wrap ? undefined : 1}
          style={[
            baseTextStyle,
            styles.layerAbsolute,
            {
              color: extrudeColor,
              transform: [{ translateY: depthY + strokeW * 0.45 }],
            },
            textStyle,
          ]}
        >
          {fullLabel}
        </Text>

        {/* Thick 8-direction warm-white die-cut sticker outline */}
        {RADIAL_8.map(([dx, dy], idx) => (
          <Text
            key={idx}
            importantForAccessibility="no-hide-descendants"
            accessible={false}
            numberOfLines={wrap ? undefined : 1}
            style={[
              baseTextStyle,
              styles.layerAbsolute,
              {
                color: outlineColor,
                transform: [
                  { translateX: dx * strokeW },
                  { translateY: dy * strokeW },
                ],
              },
              textStyle,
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
  nativeStack: {
    position: 'relative',
  },
  layerAbsolute: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});

export default PaperTitle;
