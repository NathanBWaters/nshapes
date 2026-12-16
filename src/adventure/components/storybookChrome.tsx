/**
 * Shared papercraft modal chrome, NB3 Hub 9-slice plate helper, theater backdrop,
 * beat top-bar, starfield, fade-rise wrapper, and Reanimated cleanup helpers.
 */
import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  ReduceMotion, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { CraftIcon, TheaterCurtain } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

export const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 } as const;

export const cancelAll = (...svs: readonly SharedValue<number>[]): void => {
  for (const sv of svs) cancelAnimation(sv);
};

export const insetStitchStyle = (
  inset: number, radius: number, borderColor: string = PAPER.stitchLight, borderWidth = 1
): ViewStyle => ({
  position: 'absolute', top: inset, right: inset, bottom: inset, left: inset,
  borderRadius: radius, borderWidth, borderStyle: 'dashed', borderColor,
});

export type HubPlateKind = keyof typeof NB3_HUB_SLICES;

export const HubPlate: React.FC<{
  kind: HubPlateKind;
  edgeWidth?: React.ComponentProps<typeof NineSlicePlate>['edgeWidth'];
  style?: StyleProp<ViewStyle>;
}> = ({ kind, edgeWidth, style }) => (
  <NineSlicePlate
    source={NB3_HUB_ASSETS[kind]}
    slice={NB3_HUB_SLICES[kind].slice}
    edgeWidth={edgeWidth ?? NB3_HUB_SLICES[kind].edgeWidth}
    style={style}
  />
);

export const Rise: React.FC<{
  delay?: number; reduced: boolean; dy?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode;
}> = ({ delay = 0, reduced, dy = 14, style, children }) => {
  const o = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : dy);
  useEffect(() => {
    const keep = ReduceMotion.Never;
    o.value = withDelay(reduced ? Math.round(delay / 3) : delay, withTiming(1, { duration: MS.quick, easing: EASE.ui, reduceMotion: keep }), keep);
    if (!reduced) y.value = withDelay(delay, withTiming(0, { duration: MS.move, easing: EASE.enter }));
    return () => cancelAll(o, y);
  }, [delay, reduced, o, y]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
};

export const TheaterBackdrop: React.FC<{ curtainIntensity?: 'compact' | 'full'; showStars?: boolean }> = ({
  curtainIntensity = 'compact', showStars = true,
}) => (
  <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
    <TheaterCurtain curtainIntensity={curtainIntensity} showPedestal={false} showSpotlight showStars={showStars} style={StyleSheet.absoluteFillObject} />
  </View>
);

export const SkyStars: React.FC<{
  stars: readonly (readonly [number, number, number])[]; width: number; height: number; opacity?: number;
}> = ({ stars, width, height, opacity = 0.85 }) => (
  <>
    {stars.map(([x, y, s], k) => (
      <View
        key={k}
        style={{
          position: 'absolute', left: x * width, top: y * height, width: s + 1, height: s + 1,
          borderRadius: (s + 1) / 2, backgroundColor: k % 2 === 0 ? PAPER.goldLight : PAPER.cream, opacity,
        }}
      />
    ))}
  </>
);

export const StoryTopBar: React.FC<{
  prefix: 'story' | 'ending'; count: number; index: number; paused: boolean; compact?: boolean;
  pauseLabel: string; skipLabel: string; onTogglePause: () => void; onSkip: () => void;
}> = ({ prefix, count, index, paused, compact = false, pauseLabel, skipLabel, onTogglePause, onSkip }) => {
  const textScale = useTextScale();
  return (
    <>
      <View style={[sb.topRow, compact && sb.topRowCompact]}>
        <TouchableOpacity testID={`${prefix}-pause`} onPress={onTogglePause} style={sb.pauseBtn} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={pauseLabel}>
          <View pointerEvents="none" style={sb.pauseStitch} />
          {paused ? (
            <Text style={[sb.pauseText, { fontSize: scaleText(13, textScale) }]}>▶</Text>
          ) : (
            <CraftIcon name="pause" size={18} sticker stickerBorderPx={1.5} testID={`${prefix}-pause-icon`} />
          )}
        </TouchableOpacity>
        <View style={sb.dots}>
          {Array.from({ length: count }).map((_, k) => <View key={k} style={[sb.dot, k === index && sb.dotOn, k < index && sb.dotDone]} />)}
        </View>
        <TouchableOpacity testID={`${prefix}-skip`} onPress={onSkip} style={sb.skipBtn} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={skipLabel}>
          <View pointerEvents="none" style={sb.skipStitch} />
          <Text style={[sb.skipText, { fontSize: scaleText(13.5, textScale) }]}>Skip</Text>
        </TouchableOpacity>
      </View>
      {paused && (
        <TouchableOpacity testID={`${prefix}-paused-pill`} onPress={onTogglePause} style={sb.pausedPill} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Paused. Tap to resume">
          <Text style={[sb.pausedPillText, { fontSize: scaleText(12, textScale) }]}>PAUSED — Tap to resume</Text>
        </TouchableOpacity>
      )}
    </>
  );
};

export const StoryFooterBar: React.FC<{ compact?: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }> = ({
  compact = false, style, children,
}) => (
  <View style={[sb.footer, compact && sb.footerCompact, style]}>
    <View style={sb.footerInner}>{children}</View>
  </View>
);

export const sb = StyleSheet.create({
  topRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 12, zIndex: 3 },
  topRowCompact: { minHeight: 40 },
  pauseBtn: { position: 'absolute', left: 10, minWidth: 44, minHeight: 44, borderRadius: 22, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraft, borderBottomColor: PAPER.corrugated, backgroundColor: PAPER.navySurface, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  pauseStitch: insetStitchStyle(3, 19),
  pauseText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 13, letterSpacing: -0.5 },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(251, 246, 234, 0.26)', borderWidth: 1, borderColor: 'rgba(251, 246, 234, 0.14)' },
  dotOn: { width: 22, backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  dotDone: { backgroundColor: PAPER.goldDark, borderColor: PAPER.goldEdge },
  skipBtn: { position: 'absolute', right: 10, minWidth: 52, minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.navyBorder, borderBottomColor: '#121B24', backgroundColor: PAPER.navySurface, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  skipStitch: insetStitchStyle(3, 18),
  skipText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '800', fontSize: 13.5, letterSpacing: 0.4 },
  pausedPill: { marginTop: 4, backgroundColor: PAPER.navySurface, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.gold, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, zIndex: 3, ...PAPER_SHADOW.sm },
  pausedPillText: { fontFamily: DISPLAY_FONT, color: PAPER.goldLight, fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  footer: { alignSelf: 'stretch', paddingHorizontal: 20, paddingTop: 8, alignItems: 'center', backgroundColor: 'rgba(30, 44, 58, 0.91)', borderTopWidth: 1, borderTopColor: 'rgba(242, 199, 68, 0.16)', zIndex: 3 },
  footerCompact: { paddingTop: 4 },
  footerInner: { width: '100%', maxWidth: 440, gap: 8 },
  overlayCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', fontSize: 16, letterSpacing: 1.2, textTransform: 'uppercase' },
});
