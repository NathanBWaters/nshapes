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
import { Path, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT } from '@/utils/fonts';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { CraftIcon, type CraftIconName } from './CraftIcons';
import { Nb3Image } from './Nb3Image';
import { NineSlicePlate } from './NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from './nb3BattleUiAssets';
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
  /** Optional leading cel-shaded CraftIcon (preferred over `icon`). */
  craftIcon?: CraftIconName;
  /** Size for `craftIcon`. Defaults to `22`. */
  craftIconSize?: number;
  /** Optional leading registered icon (100% backward-compatible). */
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
  gold: { fill: PAPER.goldBanner, edge: '#D49C28', pulp: '#FFF6D8', text: PAPER.ink, iconColor: '#7C510C' },
  crimson: { fill: PAPER.crimson, edge: PAPER.crimsonDark, pulp: '#F29A97', text: '#FFFFFF', iconColor: '#FFF7E8', isDark: true },
  lavender: { fill: PAPER.lavenderBanner, edge: '#BCA8DA', pulp: '#F7F2FF', text: PAPER.ink, iconColor: '#5B398C' },
  cream: { fill: PAPER.cream, edge: '#D4C2A4', pulp: '#FFFDF8', text: PAPER.ink, iconColor: PAPER.ink },
  kraft: { fill: PAPER.kraftLight, edge: PAPER.kraftDark, pulp: '#F5E9D3', text: PAPER.ink, iconColor: PAPER.corrugated },
  sage: { fill: PAPER.sageHeader, edge: '#A4BE98', pulp: '#F0F8EC', text: PAPER.ink, iconColor: PAPER.teal },
  rose: { fill: PAPER.roseBanner, edge: '#D8A4A0', pulp: '#FFF0EF', text: PAPER.ink, iconColor: PAPER.crimsonDark },
};

// Multi-scale organic hand-torn fibrous deckled edges (320×10 top, 320×11 bottom)
const TOP_TORN_LINE =
  'M 0 4.6 L 7 3.1 L 15 4.4 L 24 2.1 L 35 4.0 L 45 2.5 L 57 4.7 L 68 1.9 L 81 3.8 L 93 2.4 L 106 4.5 L 119 1.7 L 132 3.9 L 145 2.6 L 159 4.3 L 172 1.8 L 186 3.7 L 199 2.2 L 213 4.4 L 227 1.9 L 240 3.8 L 254 2.4 L 267 4.6 L 280 2.0 L 293 3.9 L 306 2.5 L 314 4.1 L 320 3.2';
const TOP_TORN_FILL = `${TOP_TORN_LINE} L 320 10 L 0 10 Z`;
const TOP_TORN_CLIP_POLYGON =
  'polygon(0% 46%, 2.2% 31%, 4.7% 44%, 7.5% 21%, 10.9% 40%, 14.1% 25%, 17.8% 47%, 21.3% 19%, 25.3% 38%, 29.1% 24%, 33.1% 45%, 37.2% 17%, 41.3% 39%, 45.3% 26%, 49.7% 43%, 53.8% 18%, 58.1% 37%, 62.2% 22%, 66.6% 44%, 70.9% 19%, 75% 38%, 79.4% 24%, 83.4% 46%, 87.5% 20%, 91.6% 39%, 95.6% 25%, 98.1% 41%, 100% 32%, 100% 100%, 0% 100%)';

const BOTTOM_TORN_LINE =
  'M 0 5.2 L 8 7.3 L 19 4.7 L 31 7.8 L 43 5.5 L 55 7.2 L 68 4.4 L 82 7.9 L 94 5.8 L 107 4.3 L 121 7.6 L 134 5.1 L 148 8.1 L 162 5.4 L 176 7.5 L 189 4.6 L 203 7.8 L 217 5.3 L 231 7.7 L 244 4.8 L 258 7.9 L 271 5.6 L 285 7.4 L 298 4.9 L 310 7.2 L 320 5.5';
const BOTTOM_TORN_FILL = `M 0 0 L 320 0 L 320 5.5 L 310 7.2 L 298 4.9 L 285 7.4 L 271 5.6 L 258 7.9 L 244 4.8 L 231 7.7 L 217 5.3 L 203 7.8 L 189 4.6 L 176 7.5 L 162 5.4 L 148 8.1 L 134 5.1 L 121 7.6 L 107 4.3 L 94 5.8 L 82 7.9 L 68 4.4 L 55 7.2 L 43 5.5 L 31 7.8 L 19 4.7 L 8 7.3 L 0 5.2 Z`;
const BOTTOM_TORN_CLIP_POLYGON =
  'polygon(0% 0%, 100% 0%, 100% 50%, 96.9% 65.5%, 93.1% 44.5%, 89.1% 67.3%, 84.7% 50.9%, 80.6% 71.8%, 76.3% 43.6%, 72.2% 70%, 67.8% 48.2%, 63.4% 70.9%, 59.1% 41.8%, 55% 68.2%, 50.6% 49.1%, 46.3% 73.6%, 41.9% 46.4%, 37.8% 69.1%, 33.4% 39.1%, 29.4% 52.7%, 25.6% 71.8%, 21.3% 40%, 17.2% 65.5%, 13.4% 50%, 9.7% 70.9%, 5.9% 42.7%, 2.5% 66.4%, 0% 47.3%)';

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

// Single-pass Web contour shadow (50% fewer GPU blur passes on Safari/WebKit)
const WEB_CONTOUR_SHADOW: ViewStyle =
  Platform.OS === 'web'
    ? ({
        filter: 'drop-shadow(0px 2.5px 4.5px rgba(54, 36, 18, 0.22))',
      } as unknown as ViewStyle)
    : PAPER_SHADOW.sm;

/**
 * Hand-torn construction paper banner with 100% seamless fibrous deckled edges
 * (shared background + grain inside the same CSS clip-path stacking context so
 * zero seam or straight shadow line ever appears above the torn teeth),
 * true silhouette-following drop shadow, optional `craftIcon`, and translucent washi tape pins.
 */
export const TornBanner: React.FC<TornBannerProps> = memo(function TornBanner({
  children,
  text,
  tone = 'sky',
  tape = false,
  tapePosition = 'top',
  craftIcon,
  craftIconSize = 22,
  icon,
  style,
  contentStyle,
  textStyle,
  testID,
}) {
  const palette = BANNER_TONES[tone];
  const resolvedTapeVariant: WashiTapeVariant =
    typeof tape === 'string' ? tape : tapePosition === 'sides' ? 'cream' : 'stripe';
  const hasSvg = isSvgEl(Svg) && isSvgEl(Path);
  const grainOpacity = Platform.OS === 'web' ? (palette.isDark ? 0.3 : 0.44) : 0.18;

  // Genuine Nano Banana 3 hand-torn sky paper (with authentic top-center striped washi tape)
  if (tone === 'sky' && tape && tapePosition === 'top') {
    return (
      <View
        testID={testID}
        style={[styles.outer, styles.nb3SkyOuter, style]}
      >
        <View pointerEvents="none" style={styles.nb3SkyBackdrop}>
          <Nb3Image
            source={NB3_BATTLE_UI_ASSETS.briefingTornSky}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.nb3FullImg}
          />
        </View>
        <View style={[styles.body, styles.nb3SkyBody, contentStyle]}>
          {craftIcon ? (
            <View style={styles.iconWrap}>
              <CraftIcon name={craftIcon} size={craftIconSize} sticker />
            </View>
          ) : icon ? (
            <View style={styles.iconWrap}>
              <Icon name={icon} size={18} color={palette.iconColor} noShadow />
            </View>
          ) : null}
          {children ?? (
            <Text style={[styles.text, { color: palette.text }, textStyle]}>{text}</Text>
          )}
        </View>
      </View>
    );
  }

  // Genuine Nano Banana 3 9-slice warm golden-amber hand-torn deckled banner
  if (tone === 'gold') {
    return (
      <View
        testID={testID}
        style={[
          styles.outer,
          styles.nb3GoldOuter,
          tape && tapePosition === 'top' && styles.topTapeOffset,
          style,
        ]}
      >
        <NineSlicePlate
          source={NB3_BATTLE_UI_ASSETS.briefingTornGold}
          slice={NB3_BATTLE_UI_SLICES.briefingTornGold.slice}
          edgeWidth={NB3_BATTLE_UI_SLICES.briefingTornGold.edgeWidth}
          style={styles.nb3GoldPlate}
        />
        <View style={[styles.body, styles.nb3GoldBody, contentStyle]}>
          {craftIcon ? (
            <View style={styles.iconWrap}>
              <CraftIcon name={craftIcon} size={craftIconSize} sticker />
            </View>
          ) : icon ? (
            <View style={styles.iconWrap}>
              <Icon name={icon} size={18} color={palette.iconColor} noShadow />
            </View>
          ) : null}
          {children ?? (
            <Text style={[styles.text, { color: palette.text }, textStyle]}>{text}</Text>
          )}
        </View>
        {tape && tapePosition === 'top' && (
          <WashiTape
            variant={resolvedTapeVariant}
            angle={-2}
            width={64}
            height={16}
            opacity={0.86}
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
              opacity={0.84}
              style={styles.leftTape}
            />
            <WashiTape
              variant={resolvedTapeVariant}
              angle={42}
              width={34}
              height={14}
              opacity={0.84}
              style={styles.rightTape}
            />
          </>
        )}
      </View>
    );
  }

  return (
    <View
      testID={testID}
      style={[
        styles.outer,
        tape && tapePosition === 'top' && styles.topTapeOffset,
        style,
      ]}
    >
      {/* Unified torn paper sheet — contour drop-shadow follows the exact deckle silhouette on Web */}
      <View style={[styles.sheetContour, WEB_CONTOUR_SHADOW]}>
        {/* Top organic hand-torn fibrous deckled edge */}
        <View pointerEvents="none" style={styles.topEdgeStrip}>
          {Platform.OS === 'web' ? (
            <>
              <View
                style={[
                  StyleSheet.absoluteFillObject,
                  {
                    backgroundColor: palette.fill,
                    clipPath: TOP_TORN_CLIP_POLYGON,
                    WebkitClipPath: TOP_TORN_CLIP_POLYGON,
                  } as unknown as ViewStyle,
                ]}
              >
                <PaperTextureLayer tone="cream" opacity={grainOpacity} blendMode="multiply" />
              </View>
              {hasSvg && (
                <Svg
                  width="100%"
                  height={9}
                  viewBox="0 0 320 10"
                  preserveAspectRatio="none"
                  style={StyleSheet.absoluteFillObject}
                >
                  <Path
                    d={TOP_TORN_LINE}
                    fill="none"
                    stroke={palette.pulp}
                    strokeOpacity={0.86}
                    strokeWidth={1.3}
                  />
                </Svg>
              )}
            </>
          ) : hasSvg ? (
            <Svg width="100%" height={9} viewBox="0 0 320 10" preserveAspectRatio="none">
              <Path d={TOP_TORN_FILL} fill={palette.fill} />
              <Path
                d={TOP_TORN_LINE}
                fill="none"
                stroke={palette.pulp}
                strokeOpacity={0.86}
                strokeWidth={1.3}
              />
            </Svg>
          ) : (
            <View style={[styles.fallbackStrip, { backgroundColor: palette.fill }]} />
          )}
        </View>

        {/* Center construction-paper body (exact same background + multiply grain as deckle strips) */}
        <View
          style={[
            styles.bodyHost,
            { backgroundColor: palette.fill },
          ]}
        >
          <PaperTextureLayer
            tone="cream"
            opacity={grainOpacity}
            blendMode="multiply"
          />

          {hasSvg && (
            <>
              <View pointerEvents="none" style={styles.leftTearStrip}>
                <Svg width={4} height="100%" viewBox="0 0 4 64" preserveAspectRatio="none">
                  <Path d={LEFT_TORN_EDGE} fill={palette.fill} stroke={palette.edge} strokeOpacity={0.55} strokeWidth={0.7} />
                </Svg>
              </View>
              <View pointerEvents="none" style={styles.rightTearStrip}>
                <Svg width={4} height="100%" viewBox="0 0 4 64" preserveAspectRatio="none">
                  <Path d={RIGHT_TORN_EDGE} fill={palette.fill} stroke={palette.edge} strokeOpacity={0.55} strokeWidth={0.7} />
                </Svg>
              </View>
            </>
          )}

          <View style={[styles.body, contentStyle]}>
            {craftIcon ? (
              <View style={styles.iconWrap}>
                <CraftIcon name={craftIcon} size={craftIconSize} sticker />
              </View>
            ) : icon ? (
              <View style={styles.iconWrap}>
                <Icon name={icon} size={18} color={palette.iconColor} noShadow />
              </View>
            ) : null}
            {children ?? (
              <Text style={[styles.text, { color: palette.text }, textStyle]}>{text}</Text>
            )}
          </View>
        </View>

        {/* Bottom organic hand-torn deckled edge (100% seamless fill + grain, zero internal seam) */}
        <View pointerEvents="none" style={styles.bottomEdgeStrip}>
          {Platform.OS === 'web' ? (
            <>
              <View
                style={[
                  StyleSheet.absoluteFillObject,
                  {
                    backgroundColor: palette.fill,
                    clipPath: BOTTOM_TORN_CLIP_POLYGON,
                    WebkitClipPath: BOTTOM_TORN_CLIP_POLYGON,
                  } as unknown as ViewStyle,
                ]}
              >
                <PaperTextureLayer tone="cream" opacity={grainOpacity} blendMode="multiply" />
              </View>
              {hasSvg && (
                <Svg
                  width="100%"
                  height={11}
                  viewBox="0 0 320 11"
                  preserveAspectRatio="none"
                  style={StyleSheet.absoluteFillObject}
                >
                  <Path
                    d={BOTTOM_TORN_LINE}
                    fill="none"
                    stroke={palette.pulp}
                    strokeOpacity={0.72}
                    strokeWidth={1.1}
                    transform="translate(0, -0.6)"
                  />
                  <Path
                    d={BOTTOM_TORN_LINE}
                    fill="none"
                    stroke={palette.edge}
                    strokeOpacity={0.68}
                    strokeWidth={0.95}
                  />
                </Svg>
              )}
            </>
          ) : hasSvg ? (
            <Svg width="100%" height={11} viewBox="0 0 320 11" preserveAspectRatio="none">
              <Path d={BOTTOM_TORN_FILL} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 1.5)" />
              <Path d={BOTTOM_TORN_FILL} fill={palette.fill} />
              <Path
                d={BOTTOM_TORN_LINE}
                fill="none"
                stroke={palette.pulp}
                strokeOpacity={0.72}
                strokeWidth={1.1}
                transform="translate(0, -0.6)"
              />
              <Path
                d={BOTTOM_TORN_LINE}
                fill="none"
                stroke={palette.edge}
                strokeOpacity={0.72}
                strokeWidth={0.95}
              />
            </Svg>
          ) : (
            <View style={[styles.fallbackStrip, { backgroundColor: palette.fill }]} />
          )}
        </View>
      </View>

      {/* Optional pinning washi tape rendered outside contour filter so tape stays crisp */}
      {tape && tapePosition === 'top' && (
        <WashiTape
          variant={resolvedTapeVariant}
          angle={-2}
          width={64}
          height={16}
          opacity={0.86}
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
            opacity={0.84}
            style={styles.leftTape}
          />
          <WashiTape
            variant={resolvedTapeVariant}
            angle={42}
            width={34}
            height={14}
            opacity={0.84}
            style={styles.rightTape}
          />
        </>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  outer: {
    position: 'relative',
  },
  sheetContour: {
    position: 'relative',
  },
  topTapeOffset: {
    marginTop: 7,
  },
  topEdgeStrip: {
    position: 'relative',
    width: '100%',
    height: 9,
    marginBottom: -1,
    overflow: 'hidden',
  },
  bottomEdgeStrip: {
    position: 'relative',
    width: '100%',
    height: 11,
    marginTop: -1,
    overflow: 'visible',
  },
  fallbackStrip: {
    width: '100%',
    height: '100%',
  },
  bodyHost: {
    position: 'relative',
    zIndex: 1,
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
  nb3FullImg: {
    width: '100%',
    height: '100%',
  },
  nb3SkyOuter: {
    position: 'relative',
    marginTop: 2,
    paddingTop: 10,
    paddingBottom: 6,
  },
  nb3SkyBackdrop: {
    position: 'absolute',
    top: -4,
    left: -5,
    right: -5,
    bottom: -4,
    zIndex: 0,
  },
  nb3SkyBody: {
    paddingTop: 5,
    paddingBottom: 5,
    paddingHorizontal: 14,
  },
  nb3GoldOuter: {
    position: 'relative',
    paddingVertical: 5,
  },
  nb3GoldPlate: {
    top: -4,
    left: -4,
    right: -4,
    bottom: -5,
    zIndex: 0,
  },
  nb3GoldBody: {
    paddingVertical: 4,
    paddingHorizontal: 14,
  },
});

export default TornBanner;
