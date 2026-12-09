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
import { Path, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT } from '@/utils/fonts';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { WashiTape, type WashiTapeVariant } from './WashiTape';

export type TornBannerTone =
  | 'sky'
  | 'gold'
  | 'crimson'
  | 'lavender'
  | 'cream'
  | 'kraft'
  | 'sage'
  | 'rose';

export interface TornBannerProps {
  children?: React.ReactNode;
  /** Convenience text body when custom children are not needed. */
  text?: string;
  /** Construction-paper strip tone. Defaults to `'sky'`. */
  tone?: TornBannerTone;
  /** Pin the torn banner with translucent washi tape (`true` uses `'stripe'` on top or `'cream'` on sides). */
  tape?: boolean | WashiTapeVariant;
  /** Tape placement: `'top'` centered strip or `'sides'` angled masking tape on left & right ends. Defaults to `'top'`. */
  tapePosition?: 'top' | 'sides';
  /** Optional leading registered icon. */
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

const BANNER_TONES: Record<
  TornBannerTone,
  { fill: string; edge: string; pulp: string; text: string; iconColor: string; isDark?: boolean }
> = {
  sky: { fill: PAPER.skyBanner, edge: '#9BBFD9', pulp: '#EFF8FF', text: PAPER.ink, iconColor: '#255678' },
  gold: { fill: PAPER.goldBanner, edge: '#D49B35', pulp: '#FFF4D4', text: PAPER.ink, iconColor: '#7C510C' },
  crimson: { fill: PAPER.crimson, edge: PAPER.crimsonDark, pulp: '#F29A97', text: '#FFFFFF', iconColor: '#FFF7E8', isDark: true },
  lavender: { fill: PAPER.lavenderBanner, edge: '#BCA8DA', pulp: '#F7F2FF', text: PAPER.ink, iconColor: '#5B398C' },
  cream: { fill: PAPER.cream, edge: '#D6C6AA', pulp: '#FFFDF8', text: PAPER.ink, iconColor: PAPER.ink },
  kraft: { fill: PAPER.kraftLight, edge: PAPER.kraftDark, pulp: '#F5E9D3', text: PAPER.ink, iconColor: PAPER.corrugated },
  sage: { fill: PAPER.sageHeader, edge: '#A6C09B', pulp: '#F0F8EC', text: PAPER.ink, iconColor: PAPER.teal },
  rose: { fill: PAPER.roseBanner, edge: '#D8A4A0', pulp: '#FFF0EF', text: PAPER.ink, iconColor: PAPER.crimsonDark },
};

// Authentic multi-scale organic hand-torn fibrous deckled edges
const TOP_TORN_LINE =
  'M 0 4.6 L 7 3.1 L 15 4.4 L 24 2.1 L 35 4.0 L 45 2.5 L 57 4.7 L 68 1.9 L 81 3.8 L 93 2.4 L 106 4.5 L 119 1.7 L 132 3.9 L 145 2.6 L 159 4.3 L 172 1.8 L 186 3.7 L 199 2.2 L 213 4.4 L 227 1.9 L 240 3.8 L 254 2.4 L 267 4.6 L 280 2.0 L 293 3.9 L 306 2.5 L 314 4.1 L 320 3.2';
const TOP_TORN_FILL = `${TOP_TORN_LINE} L 320 10 L 0 10 Z`;

const BOTTOM_TORN_LINE =
  'M 0 5.2 L 8 7.3 L 19 4.7 L 31 7.8 L 43 5.5 L 55 7.2 L 68 4.4 L 82 7.9 L 94 5.8 L 107 4.3 L 121 7.6 L 134 5.1 L 148 8.1 L 162 5.4 L 176 7.5 L 189 4.6 L 203 7.8 L 217 5.3 L 231 7.7 L 244 4.8 L 258 7.9 L 271 5.6 L 285 7.4 L 298 4.9 L 310 7.2 L 320 5.5';
const BOTTOM_TORN_FILL = `M 0 0 L 320 0 L 320 5.5 L 310 7.2 L 298 4.9 L 285 7.4 L 271 5.6 L 258 7.9 L 244 4.8 L 231 7.7 L 217 5.3 L 203 7.8 L 189 4.6 L 176 7.5 L 162 5.4 L 148 8.1 L 134 5.1 L 121 7.6 L 107 4.3 L 94 5.8 L 82 7.9 L 68 4.4 L 55 7.2 L 43 5.5 L 31 7.8 L 19 4.7 L 8 7.3 L 0 5.2 Z`;

const LEFT_TORN_EDGE =
  'M 4 0 L 4 64 L 1.6 64 L 2.8 54 L 1.1 44 L 2.5 34 L 0.9 23 L 2.4 12 L 1.2 4 Z';
const RIGHT_TORN_EDGE =
  'M 0 0 L 2.6 0 L 1.4 10 L 3.0 21 L 1.5 33 L 2.9 45 L 1.2 55 L 2.5 64 L 0 64 Z';

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

/**
 * Hand-torn construction paper banner with organic irregular SVG deckled
 * fibrous edges (top, bottom, and subtle rough side tears), real cast shadow
 * beneath the torn contour, tactile grain, and optional washi tape pins.
 */
export const TornBanner: React.FC<TornBannerProps> = ({
  children,
  text,
  tone = 'sky',
  tape = false,
  tapePosition = 'top',
  icon,
  style,
  contentStyle,
  textStyle,
  testID,
}) => {
  const palette = BANNER_TONES[tone];
  const resolvedTapeVariant: WashiTapeVariant =
    typeof tape === 'string' ? tape : tapePosition === 'sides' ? 'cream' : 'stripe';
  const hasSvg = isSvgEl(Svg) && isSvgEl(Path);

  return (
    <View
      testID={testID}
      style={[
        styles.outer,
        tape && tapePosition === 'top' && styles.topTapeOffset,
        PAPER_SHADOW.sm,
        style,
      ]}
    >
      {/* Top organic hand-torn fibrous deckled edge */}
      <View pointerEvents="none" style={styles.topEdgeStrip}>
        {hasSvg ? (
          <Svg width="100%" height={9} viewBox="0 0 320 10" preserveAspectRatio="none">
            {/* Faint soft edge shadow above tear */}
            <Path d={TOP_TORN_LINE} fill="none" stroke={PAPER.ink} strokeOpacity={0.08} strokeWidth={2.2} />
            <Path d={TOP_TORN_FILL} fill={palette.fill} />
            {/* Fibrous lighter torn cotton pulp highlight */}
            <Path
              d={TOP_TORN_LINE}
              fill="none"
              stroke={palette.pulp}
              strokeOpacity={0.85}
              strokeWidth={1.35}
            />
          </Svg>
        ) : (
          <View style={[styles.fallbackStrip, { backgroundColor: palette.fill }]} />
        )}
      </View>

      {/* Center construction-paper body with subtle side deckle & tactile grain */}
      <View
        style={[
          styles.bodyHost,
          { backgroundColor: palette.fill },
        ]}
      >
        <PaperTextureLayer
          tone="cream"
          opacity={Platform.OS === 'web' ? (palette.isDark ? 0.28 : 0.44) : 0.2}
          blendMode="multiply"
        />

        {hasSvg && (
          <>
            <View pointerEvents="none" style={styles.leftTearStrip}>
              <Svg width={4} height="100%" viewBox="0 0 4 64" preserveAspectRatio="none">
                <Path d={LEFT_TORN_EDGE} fill={palette.fill} stroke={palette.edge} strokeWidth={0.75} />
              </Svg>
            </View>
            <View pointerEvents="none" style={styles.rightTearStrip}>
              <Svg width={4} height="100%" viewBox="0 0 4 64" preserveAspectRatio="none">
                <Path d={RIGHT_TORN_EDGE} fill={palette.fill} stroke={palette.edge} strokeWidth={0.75} />
              </Svg>
            </View>
          </>
        )}

        <View style={[styles.body, contentStyle]}>
          {icon ? (
            <View style={styles.iconWrap}>
              <Icon name={icon} size={18} color={palette.iconColor} />
            </View>
          ) : null}
          {children ?? (
            <Text style={[styles.text, { color: palette.text }, textStyle]}>{text}</Text>
          )}
        </View>
      </View>

      {/* Bottom organic hand-torn deckled edge + real cast shadow underneath */}
      <View pointerEvents="none" style={styles.bottomEdgeStrip}>
        {hasSvg ? (
          <Svg width="100%" height={12} viewBox="0 0 320 13" preserveAspectRatio="none">
            {/* Soft layered cast shadow matching the exact torn bottom silhouette */}
            <Path d={BOTTOM_TORN_FILL} fill={PAPER.ink} fillOpacity={0.11} transform="translate(0, 3.1)" />
            <Path d={BOTTOM_TORN_FILL} fill={PAPER.ink} fillOpacity={0.17} transform="translate(0, 1.5)" />
            {/* Main torn paper tail */}
            <Path d={BOTTOM_TORN_FILL} fill={palette.fill} />
            {/* Delicate lighter pulp fiber rim just inside the tear */}
            <Path
              d={BOTTOM_TORN_LINE}
              fill="none"
              stroke={palette.pulp}
              strokeOpacity={0.68}
              strokeWidth={1.15}
              transform="translate(0, -0.7)"
            />
            {/* Crisp warm outer tear contour */}
            <Path
              d={BOTTOM_TORN_LINE}
              fill="none"
              stroke={palette.edge}
              strokeOpacity={0.82}
              strokeWidth={1.05}
            />
          </Svg>
        ) : (
          <View style={[styles.fallbackStrip, { backgroundColor: palette.fill }]} />
        )}
      </View>

      {/* Optional pinning washi tape */}
      {tape && tapePosition === 'top' && (
        <WashiTape
          variant={resolvedTapeVariant}
          angle={-2}
          width={64}
          height={16}
          style={styles.topTape}
        />
      )}
      {tape && tapePosition === 'sides' && (
        <>
          <WashiTape
            variant={resolvedTapeVariant}
            angle={-42}
            width={34}
            height={14}
            style={styles.leftTape}
          />
          <WashiTape
            variant={resolvedTapeVariant}
            angle={42}
            width={34}
            height={14}
            style={styles.rightTape}
          />
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  outer: {
    position: 'relative',
  },
  topTapeOffset: {
    marginTop: 7,
  },
  topEdgeStrip: {
    width: '100%',
    height: 9,
    overflow: 'hidden',
  },
  bottomEdgeStrip: {
    width: '100%',
    height: 12,
    overflow: 'visible',
  },
  fallbackStrip: {
    width: '100%',
    height: '100%',
  },
  bodyHost: {
    position: 'relative',
    marginVertical: -0.5,
  },
  leftTearStrip: {
    position: 'absolute',
    left: -3,
    top: 0,
    bottom: 0,
    width: 4,
    zIndex: 3,
  },
  rightTearStrip: {
    position: 'absolute',
    right: -3,
    top: 0,
    bottom: 0,
    width: 4,
    zIndex: 3,
  },
  body: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  iconWrap: {
    flexShrink: 0,
  },
  text: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 19,
  },
  topTape: {
    position: 'absolute',
    top: -8,
    alignSelf: 'center',
    zIndex: 8,
  },
  leftTape: {
    position: 'absolute',
    left: -10,
    top: '50%',
    marginTop: -7,
    zIndex: 8,
  },
  rightTape: {
    position: 'absolute',
    right: -10,
    top: '50%',
    marginTop: -7,
    zIndex: 8,
  },
});

export default TornBanner;
