import React, { memo } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Path, Svg } from 'react-native-svg';
import type { IconName } from '@/components/Icon';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT } from '@/utils/fonts';
import { PaperTextureLayer } from '@/utils/paperTextures';
import type { CraftIconName } from './CraftIcons';
import { CraftSlotIcon, SVG_CAPS, TornEdgeStrip, craftBaseStyles } from './craftHelpers';
import { Nb3Image } from './Nb3Image';
import { NineSlicePlate } from './NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from './nb3BattleUiAssets';
import { WashiTape, type WashiTapeVariant } from './WashiTape';

export type TornBannerTone = 'sky' | 'gold' | 'crimson' | 'lavender' | 'cream' | 'kraft' | 'sage' | 'rose';

export interface TornBannerProps {
  children?: React.ReactNode; text?: string; tone?: TornBannerTone;
  tape?: boolean | WashiTapeVariant; tapePosition?: 'top' | 'sides';
  craftIcon?: CraftIconName; craftIconSize?: number; icon?: IconName;
  style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle>; testID?: string;
}

const BANNER_TONES: Record<TornBannerTone, { fill: string; edge: string; pulp: string; text: string; iconColor: string; isDark?: boolean }> = {
  sky: { fill: PAPER.skyBanner, edge: '#9BBFD9', pulp: '#EFF8FF', text: PAPER.ink, iconColor: '#255678' },
  gold: { fill: PAPER.goldBanner, edge: '#D49C28', pulp: '#FFF6D8', text: PAPER.ink, iconColor: '#7C510C' },
  crimson: { fill: PAPER.crimson, edge: PAPER.crimsonDark, pulp: '#F29A97', text: '#FFFFFF', iconColor: '#FFF7E8', isDark: true },
  lavender: { fill: PAPER.lavenderBanner, edge: '#BCA8DA', pulp: '#F7F2FF', text: PAPER.ink, iconColor: '#5B398C' },
  cream: { fill: PAPER.cream, edge: '#D4C2A4', pulp: '#FFFDF8', text: PAPER.ink, iconColor: PAPER.ink },
  kraft: { fill: PAPER.kraftLight, edge: PAPER.kraftDark, pulp: '#F5E9D3', text: PAPER.ink, iconColor: PAPER.corrugated },
  sage: { fill: PAPER.sageHeader, edge: '#A4BE98', pulp: '#F0F8EC', text: PAPER.ink, iconColor: PAPER.teal },
  rose: { fill: PAPER.roseBanner, edge: '#D8A4A0', pulp: '#FFF0EF', text: PAPER.ink, iconColor: PAPER.crimsonDark },
};

const TOP_TORN_LINE = 'M 0 4.6 L 7 3.1 L 15 4.4 L 24 2.1 L 35 4.0 L 45 2.5 L 57 4.7 L 68 1.9 L 81 3.8 L 93 2.4 L 106 4.5 L 119 1.7 L 132 3.9 L 145 2.6 L 159 4.3 L 172 1.8 L 186 3.7 L 199 2.2 L 213 4.4 L 227 1.9 L 240 3.8 L 254 2.4 L 267 4.6 L 280 2.0 L 293 3.9 L 306 2.5 L 314 4.1 L 320 3.2';
const TOP_TORN_CLIP = 'polygon(0% 46%, 2.2% 31%, 4.7% 44%, 7.5% 21%, 10.9% 40%, 14.1% 25%, 17.8% 47%, 21.3% 19%, 25.3% 38%, 29.1% 24%, 33.1% 45%, 37.2% 17%, 41.3% 39%, 45.3% 26%, 49.7% 43%, 53.8% 18%, 58.1% 37%, 62.2% 22%, 66.6% 44%, 70.9% 19%, 75% 38%, 79.4% 24%, 83.4% 46%, 87.5% 20%, 91.6% 39%, 95.6% 25%, 98.1% 41%, 100% 32%, 100% 100%, 0% 100%)';
const BOT_TORN_LINE = 'M 0 5.2 L 8 7.3 L 19 4.7 L 31 7.8 L 43 5.5 L 55 7.2 L 68 4.4 L 82 7.9 L 94 5.8 L 107 4.3 L 121 7.6 L 134 5.1 L 148 8.1 L 162 5.4 L 176 7.5 L 189 4.6 L 203 7.8 L 217 5.3 L 231 7.7 L 244 4.8 L 258 7.9 L 271 5.6 L 285 7.4 L 298 4.9 L 310 7.2 L 320 5.5';
const BOT_TORN_FILL = 'M 0 0 L 320 0 L 320 5.5 L 310 7.2 L 298 4.9 L 285 7.4 L 271 5.6 L 258 7.9 L 244 4.8 L 231 7.7 L 217 5.3 L 203 7.8 L 189 4.6 L 176 7.5 L 162 5.4 L 148 8.1 L 134 5.1 L 121 7.6 L 107 4.3 L 94 5.8 L 82 7.9 L 68 4.4 L 55 7.2 L 43 5.5 L 31 7.8 L 19 4.7 L 8 7.3 L 0 5.2 Z';
const BOT_TORN_CLIP = 'polygon(0% 0%, 100% 0%, 100% 50%, 96.9% 65.5%, 93.1% 44.5%, 89.1% 67.3%, 84.7% 50.9%, 80.6% 71.8%, 76.3% 43.6%, 72.2% 70%, 67.8% 48.2%, 63.4% 70.9%, 59.1% 41.8%, 55% 68.2%, 50.6% 49.1%, 46.3% 73.6%, 41.9% 46.4%, 37.8% 69.1%, 33.4% 39.1%, 29.4% 52.7%, 25.6% 71.8%, 21.3% 40%, 17.2% 65.5%, 13.4% 50%, 9.7% 70.9%, 5.9% 42.7%, 2.5% 66.4%, 0% 47.3%)';
const SIDE_TEARS = [
  { key: 'l', d: 'M 4 0 L 4 64 L 1.6 64 L 2.8 54 L 1.1 44 L 2.5 34 L 0.9 23 L 2.4 12 L 1.2 4 Z' },
  { key: 'r', d: 'M 0 0 L 2.6 0 L 1.4 10 L 3.0 21 L 1.5 33 L 2.9 45 L 1.2 55 L 2.5 64 L 0 64 Z' },
] as const;

const WEB_CONTOUR_SHADOW: ViewStyle = Platform.OS === 'web'
  ? ({ filter: 'drop-shadow(0px 2.5px 4.5px rgba(54, 36, 18, 0.22))' } as unknown as ViewStyle)
  : PAPER_SHADOW.sm;

export const TornBanner: React.FC<TornBannerProps> = memo(function TornBanner({
  children, text, tone = 'sky', tape = false, tapePosition = 'top',
  craftIcon, craftIconSize = 22, icon, style, contentStyle, textStyle, testID,
}) {
  const palette = BANNER_TONES[tone];
  const tapeVariant: WashiTapeVariant = typeof tape === 'string' ? tape : tapePosition === 'sides' ? 'cream' : 'stripe';
  const grainOpacity = Platform.OS === 'web' ? (palette.isDark ? 0.3 : 0.44) : 0.18;

  const bodyContent = (
    <>
      {(craftIcon || icon) && (
        <View style={styles.iconWrap}>
          <CraftSlotIcon craftIcon={craftIcon} craftSize={craftIconSize} sticker icon={icon} iconSize={18} iconColor={palette.iconColor} />
        </View>
      )}
      {children ?? <Text style={[styles.text, { color: palette.text }, textStyle]}>{text}</Text>}
    </>
  );

  const tapeOverlay = !tape ? null : tapePosition === 'top' ? (
    <WashiTape variant={tapeVariant} angle={-2} width={64} height={16} opacity={0.86} style={styles.topTape} />
  ) : (
    <>
      <WashiTape variant={tapeVariant} angle={-42} width={34} height={14} opacity={0.84} style={styles.leftTape} />
      <WashiTape variant={tapeVariant} angle={42} width={34} height={14} opacity={0.84} style={styles.rightTape} />
    </>
  );

  if (tone === 'sky' && tape && tapePosition === 'top') {
    return (
      <View testID={testID} style={[styles.outer, styles.nb3SkyOuter, style]}>
        <View pointerEvents="none" style={styles.nb3SkyBackdrop}>
          <Nb3Image source={NB3_BATTLE_UI_ASSETS.briefingTornSky} resizeMode="stretch" accessibilityIgnoresInvertColors style={craftBaseStyles.fullImg} />
        </View>
        <View style={[styles.body, styles.nb3SkyBody, contentStyle]}>{bodyContent}</View>
      </View>
    );
  }

  if (tone === 'gold') {
    const s = NB3_BATTLE_UI_SLICES.briefingTornGold;
    return (
      <View testID={testID} style={[styles.outer, styles.nb3GoldOuter, tape && tapePosition === 'top' && styles.topTapeOffset, style]}>
        <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.briefingTornGold} slice={s.slice} edgeWidth={s.edgeWidth} style={styles.nb3GoldPlate} />
        <View style={[styles.body, styles.nb3GoldBody, contentStyle]}>{bodyContent}</View>
        {tapeOverlay}
      </View>
    );
  }

  return (
    <View testID={testID} style={[styles.outer, tape && tapePosition === 'top' && styles.topTapeOffset, style]}>
      <View style={[styles.outer, WEB_CONTOUR_SHADOW]}>
        <View pointerEvents="none" style={styles.topEdgeStrip}>
          <TornEdgeStrip
            height={9} viewBox="0 0 320 10" clipPolygon={TOP_TORN_CLIP} fillPath={`${TOP_TORN_LINE} L 320 10 L 0 10 Z`} edgePath={TOP_TORN_LINE}
            fillColor={palette.fill} highlightColor={palette.pulp} highlightOpacity={0.86} highlightWidth={1.3}
            textureOpacity={grainOpacity} fallbackStyle={craftBaseStyles.fullImg}
          />
        </View>
        <View style={[styles.bodyHost, { backgroundColor: palette.fill }]}>
          <PaperTextureLayer tone="cream" opacity={grainOpacity} blendMode="multiply" />
          {SVG_CAPS.svg && SVG_CAPS.path && SIDE_TEARS.map(({ key, d }) => (
            <View key={key} pointerEvents="none" style={[styles.sideTearStrip, key === 'l' ? styles.leftTear : styles.rightTear]}>
              <Svg width={4} height="100%" viewBox="0 0 4 64" preserveAspectRatio="none">
                <Path d={d} fill={palette.fill} stroke={palette.edge} strokeOpacity={0.55} strokeWidth={0.7} />
              </Svg>
            </View>
          ))}
          <View style={[styles.body, contentStyle]}>{bodyContent}</View>
        </View>
        <View pointerEvents="none" style={styles.bottomEdgeStrip}>
          <TornEdgeStrip
            height={11} viewBox="0 0 320 11" clipPolygon={BOT_TORN_CLIP} fillPath={BOT_TORN_FILL} edgePath={BOT_TORN_LINE}
            fillColor={palette.fill} highlightColor={palette.pulp} highlightOpacity={0.72} highlightWidth={1.1} highlightOffsetY={-0.6}
            borderColor={palette.edge} borderOpacity={0.7} borderWidth={0.95} nativeShadowDy={1.5}
            textureOpacity={grainOpacity} fallbackStyle={craftBaseStyles.fullImg}
          />
        </View>
      </View>
      {tapeOverlay}
    </View>
  );
});

const styles = StyleSheet.create({
  outer: { position: 'relative' },
  topTapeOffset: { marginTop: 7 },
  topEdgeStrip: { position: 'relative', width: '100%', height: 9, marginBottom: -1, overflow: 'hidden' },
  bottomEdgeStrip: { position: 'relative', width: '100%', height: 11, marginTop: -1, overflow: 'visible' },
  bodyHost: { position: 'relative', zIndex: 1 },
  sideTearStrip: { position: 'absolute', top: 0, bottom: 0, width: 4, zIndex: 3 },
  leftTear: { left: -3 },
  rightTear: { right: -3 },
  body: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, paddingHorizontal: 14 },
  iconWrap: { flexShrink: 0 },
  text: { flex: 1, fontFamily: BODY_FONT, fontSize: 13.5, fontWeight: '700', lineHeight: 19 },
  topTape: { position: 'absolute', top: -8, alignSelf: 'center', zIndex: 8 },
  leftTape: { position: 'absolute', left: -10, top: '50%', marginTop: -7, zIndex: 8 },
  rightTape: { position: 'absolute', right: -10, top: '50%', marginTop: -7, zIndex: 8 },
  nb3SkyOuter: { position: 'relative', marginTop: 2, paddingTop: 10, paddingBottom: 6 },
  nb3SkyBackdrop: { position: 'absolute', top: -4, left: -5, right: -5, bottom: -4, zIndex: 0 },
  nb3SkyBody: { paddingVertical: 5, paddingHorizontal: 14 },
  nb3GoldOuter: { position: 'relative', paddingVertical: 5 },
  nb3GoldPlate: { top: -4, left: -4, right: -4, bottom: -5, zIndex: 0 },
  nb3GoldBody: { paddingVertical: 4, paddingHorizontal: 14 },
});

export default TornBanner;
