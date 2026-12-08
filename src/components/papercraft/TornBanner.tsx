import React from 'react';
import {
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
  { fill: string; edge: string; text: string; iconColor: string }
> = {
  sky: { fill: PAPER.skyBanner, edge: '#AECDE4', text: PAPER.ink, iconColor: '#255678' },
  gold: { fill: PAPER.goldBanner, edge: '#DCA743', text: PAPER.ink, iconColor: '#7C510C' },
  crimson: { fill: PAPER.crimson, edge: PAPER.crimsonDark, text: '#FFFFFF', iconColor: '#FFF7E8' },
  lavender: { fill: PAPER.lavenderBanner, edge: '#C7B6E0', text: PAPER.ink, iconColor: '#5B398C' },
  cream: { fill: PAPER.cream, edge: '#DDD0BA', text: PAPER.ink, iconColor: PAPER.ink },
  kraft: { fill: PAPER.kraftLight, edge: PAPER.kraftDark, text: PAPER.ink, iconColor: PAPER.corrugated },
  sage: { fill: PAPER.sageHeader, edge: '#B1C9A7', text: PAPER.ink, iconColor: PAPER.teal },
  rose: { fill: PAPER.roseBanner, edge: '#DFB1AE', text: PAPER.ink, iconColor: PAPER.crimsonDark },
};

// Organic deckled torn-paper paths (top rises from y=8 down to torn crest near y=1; bottom dips from y=0 to y=7)
const TOP_TORN_PATH =
  'M 0 8 L 0 3.2 L 12 2.4 L 24 4.1 L 39 1.6 L 54 3.5 L 68 1.9 L 86 3.7 L 103 2.1 L 118 3.6 L 136 1.5 L 154 3.3 L 171 2.2 L 188 3.9 L 204 1.8 L 222 3.4 L 240 2.0 L 258 3.6 L 274 2.2 L 290 3.8 L 306 1.9 L 320 3.1 L 320 8 Z';
const BOTTOM_TORN_PATH =
  'M 0 0 L 320 0 L 320 5.1 L 305 6.4 L 291 4.2 L 275 6.7 L 257 4.8 L 241 6.3 L 224 4.3 L 207 6.8 L 190 4.6 L 173 6.2 L 155 4.4 L 139 6.6 L 121 4.9 L 104 6.5 L 88 4.2 L 71 6.4 L 54 4.7 L 38 6.6 L 22 4.5 L 9 6.1 L 0 4.8 Z';

/**
 * Torn-edge construction paper banner with organic SVG deckled top/bottom
 * borders, subtle tabletop drop shadow, and optional washi tape pins.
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
      {/* Top deckled torn-paper edge */}
      <View pointerEvents="none" style={styles.edgeStrip}>
        <Svg width="100%" height={7} viewBox="0 0 320 8" preserveAspectRatio="none">
          <Path d={TOP_TORN_PATH} fill={palette.fill} />
          <Path
            d="M 0 3.2 L 12 2.4 L 24 4.1 L 39 1.6 L 54 3.5 L 68 1.9 L 86 3.7 L 103 2.1 L 118 3.6 L 136 1.5 L 154 3.3 L 171 2.2 L 188 3.9 L 204 1.8 L 222 3.4 L 240 2.0 L 258 3.6 L 274 2.2 L 290 3.8 L 306 1.9 L 320 3.1"
            fill="none"
            stroke="#FFFDF7"
            strokeOpacity={0.55}
            strokeWidth={1.1}
          />
        </Svg>
      </View>

      {/* Center construction-paper body */}
      <View
        style={[
          styles.body,
          {
            backgroundColor: palette.fill,
            borderLeftColor: palette.edge,
            borderRightColor: palette.edge,
          },
          contentStyle,
        ]}
      >
        {icon ? (
          <View style={styles.iconWrap}>
            <Icon name={icon} size={18} color={palette.iconColor} />
          </View>
        ) : null}
        {children ?? (
          <Text style={[styles.text, { color: palette.text }, textStyle]}>{text}</Text>
        )}
      </View>

      {/* Bottom deckled torn-paper edge */}
      <View pointerEvents="none" style={styles.edgeStrip}>
        <Svg width="100%" height={7} viewBox="0 0 320 8" preserveAspectRatio="none">
          <Path d={BOTTOM_TORN_PATH} fill={palette.fill} />
          <Path
            d="M 0 4.8 L 9 6.1 L 22 4.5 L 38 6.6 L 54 4.7 L 71 6.4 L 88 4.2 L 104 6.5 L 121 4.9 L 139 6.6 L 155 4.4 L 173 6.2 L 190 4.6 L 207 6.8 L 224 4.3 L 241 6.3 L 257 4.8 L 275 6.7 L 291 4.2 L 305 6.4 L 320 5.1"
            fill="none"
            stroke={palette.edge}
            strokeOpacity={0.7}
            strokeWidth={1}
          />
        </Svg>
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
  edgeStrip: {
    width: '100%',
    height: 7,
    overflow: 'hidden',
  },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    marginVertical: -0.5,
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
