/**
 * The frame every full-screen mode sits in (`ModeChrome.tsx`): the stitched top bar, its
 * resource badges, the pinned dock and the gold Play plate.
 *
 * The Adventure map and Summit Peak both use these, so "go back", "what you own" and
 * "the one big thing to press" always look the same and always sit in the same place.
 */
import React, { memo, useEffect } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Polygon } from 'react-native-svg';
import { CraftIcon, type CraftIconName, NB3_ASSETS, NB3_SLICES, NineSlicePlate, PaperTextureLayer } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { selectionHaptic } from '@/utils/haptics';
import { BTN_PRESS, EASE, SPRING, STAYS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { TactilePressable } from './ui';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const isSvgEl = (comp: unknown): boolean => typeof comp === 'function' || typeof comp === 'string' || (typeof comp === 'object' && comp !== null);
const HAS_SVG_POLY = isSvgEl(Svg) && isSvgEl(Polygon);

/** The press used by every dock control: sinks (or dims, with reduced motion) under the thumb. */
function useDockPress(disabled: boolean, sinkY: number) {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);
  const rest = disabled ? 0.42 : 1;
  const pressStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: disabled ? rest : 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity) }
      : { opacity: rest, transform: [{ translateY: pressed.value * sinkY }, { scale: 1 - pressed.value * (1 - BTN_PRESS.scale) }] }
  );
  const onPressIn = () => {
    if (disabled) return;
    void selectionHaptic?.();
    pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reduced ? STAYS : {}) });
  };
  const onPressOut = () => {
    pressed.value = reduced ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS }) : withSpring(0, SPRING.snappy);
  };
  return { pressStyle, onPressIn, onPressOut };
}

// ─── Top bar ─────────────────────────────────────────────────────────────────

export const ChamferedBadgeBackdrop: React.FC<{ wide?: boolean }> = memo(function ChamferedBadgeBackdrop({ wide = false }) {
  if (!HAS_SVG_POLY) return null;
  const w = wide ? 96 : 64;
  const h = 32;
  const c = 7.5;
  const pts = `${c},1.2 ${w - c},1.2 ${w - 1.2},${c} ${w - 1.2},${h - c} ${w - c},${h - 1.2} ${c},${h - 1.2} 1.2,${h - c} 1.2,${c}`;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <Polygon points={pts} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 1.8)" />
        <Polygon points={pts} fill={PAPER.stickerWhite} stroke="#CBB89A" strokeWidth={1.35} strokeLinejoin="round" />
      </Svg>
    </View>
  );
});

export type ResourceKind = 'stars' | 'coins' | 'hearts' | 'shields' | 'clock';

/** One thing you own, as a picture and a number. Flat on purpose: it is not a button. */
export const ResourceBadge: React.FC<{
  kind: ResourceKind; value: string | number; narrow?: boolean; valueColor?: string;
  accessibilityLabel: string; testID?: string; children?: React.ReactNode; style?: StyleProp<ViewStyle>;
}> = ({ kind, value, narrow = false, valueColor, accessibilityLabel, testID, children, style }) => {
  const textScale = useTextScale();
  return (
    <View style={[s.resourceBadge, narrow && s.resourceBadgeNarrow, style]} accessibilityLabel={accessibilityLabel} testID={testID}>
      <ChamferedBadgeBackdrop wide={kind === 'coins'} />
      {kind === 'stars' ? (
        <Image source={NB3_ASSETS.mapIconStar} resizeMode="contain" accessibilityIgnoresInvertColors style={[s.starImg, narrow && s.starImgNarrow]} />
      ) : kind === 'coins' ? (
        <Image source={NB3_ASSETS.mapIconCoins} resizeMode="contain" accessibilityIgnoresInvertColors style={[s.coinsImg, narrow && s.coinsImgNarrow]} />
      ) : (
        <CraftIcon name={kind === 'hearts' ? 'heart' : kind === 'shields' ? 'shield' : 'stopwatch'} size={narrow ? 15 : 18} />
      )}
      {children ?? (
        <Text style={[s.resourceCount, narrow && s.resourceCountNarrow, valueColor ? { color: valueColor } : null, { fontSize: scaleText(narrow ? 11.5 : 13.5, textScale) }]} numberOfLines={1}>{value}</Text>
      )}
    </View>
  );
};

/** The octagon back arrow. 44 px of touch, always top left. */
export const ModeBackButton: React.FC<{ onPress: () => void; accessibilityLabel?: string; testID?: string }> = ({
  onPress, accessibilityLabel = 'Back to menu', testID,
}) => (
  <TactilePressable onPress={onPress} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }} style={s.backBtn} accessibilityRole="button" accessibilityLabel={accessibilityLabel} testID={testID}>
    <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={s.backArrowSlot}>
      <Image source={NB3_ASSETS.mapIconBack} resizeMode="contain" accessibilityIgnoresInvertColors style={s.octagonImg} />
    </View>
  </TactilePressable>
);

export const ModeTopBar: React.FC<{
  title: string; onBack: () => void; backLabel?: string; backTestID?: string;
  narrow?: boolean; compact?: boolean; testID?: string;
  /** Sits right after the title (the map's `?`). */
  afterTitle?: React.ReactNode;
  /** The badges and buttons on the right. */
  children?: React.ReactNode;
}> = ({ title, onBack, backLabel, backTestID, narrow = false, compact = false, testID, afterTitle, children }) => {
  const textScale = useTextScale();
  return (
    <View style={[s.topBar, PAPER_SHADOW.md, narrow && s.topBarNarrow, compact && s.topBarCompact]} testID={testID}>
      <View pointerEvents="none" style={s.textureClip}><PaperTextureLayer tone="cream" opacity={0.82} /></View>
      <View pointerEvents="none" style={s.topBarStitch} />
      <ModeBackButton onPress={onBack} accessibilityLabel={backLabel} testID={backTestID} />
      <Text accessibilityRole="header" style={[s.title, narrow && s.titleNarrow, { fontSize: scaleText(narrow ? 12 : 16.5, textScale) }]} numberOfLines={1}>{title}</Text>
      {afterTitle}
      <View style={[s.cluster, narrow && s.clusterNarrow]}>{children}</View>
    </View>
  );
};

// ─── Dock ────────────────────────────────────────────────────────────────────

/** The bar pinned under a screen, in thumb reach. Whatever the player does next lives here. */
export const ModeDock: React.FC<{
  bottomInset: number; narrow?: boolean; compact?: boolean; centered?: boolean;
  /** A slim line of facts above the buttons. */
  above?: React.ReactNode;
  children: React.ReactNode; testID?: string;
}> = ({ bottomInset, narrow = false, compact = false, centered = false, above, children, testID }) => (
  <View testID={testID} style={[s.dock, PAPER_SHADOW.md, narrow && s.dockNarrow, compact && s.dockCompact, { paddingBottom: Math.max(bottomInset, compact ? 6 : Platform.OS === 'web' ? 12 : 10) }]}>
    <View pointerEvents="none" style={s.textureClip}><PaperTextureLayer tone="cream" opacity={0.85} /></View>
    <View pointerEvents="none" style={s.dockTopStitch} />
    {above}
    <View style={[s.dockRow, narrow && s.dockRowNarrow, centered && s.dockRowCentered]}>{children}</View>
  </View>
);

/** The gold plate: the one big thing to press. `leading` pokes out over its top edge. */
export const GoldPlayPlate: React.FC<{
  label: string; sub?: string; leading?: React.ReactNode; trailing?: React.ReactNode;
  onPress: () => void; narrow?: boolean; labelLines?: number;
  accessibilityLabel?: string; selected?: boolean; testID?: string;
}> = ({ label, sub, leading, trailing, onPress, narrow = false, labelLines = 1, accessibilityLabel, selected, testID }) => {
  const textScale = useTextScale();
  const { pressStyle, onPressIn, onPressOut } = useDockPress(false, BTN_PRESS.translateY);
  return (
    <AnimatedPressable
      testID={testID} onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={[s.plateOuter, pressStyle]}
    >
      <NineSlicePlate source={NB3_ASSETS.mapPlayBtnGold} slice={NB3_SLICES.mapPlayBtnGold.slice} edgeWidth={NB3_SLICES.mapPlayBtnGold.edgeWidth} style={s.plateArt} />
      <View style={[s.plateRow, narrow && s.plateRowNarrow]}>
        {leading ? <View style={[s.plateLeading, narrow && s.plateLeadingNarrow]}>{leading}</View> : null}
        <View style={[s.plateCopy, !leading && s.plateCopyCentered]}>
          <Text style={[s.plateLabel, narrow && s.plateLabelNarrow, !leading && s.centerText, { fontSize: scaleText(narrow ? 15 : 18, textScale) }]} numberOfLines={labelLines} adjustsFontSizeToFit={labelLines > 1}>{label}</Text>
          {sub ? <Text style={[s.plateSub, narrow && s.plateSubNarrow, !leading && s.centerText, { fontSize: scaleText(narrow ? 11.2 : 13, textScale) }]} numberOfLines={1}>{sub}</Text> : null}
        </View>
        {trailing}
      </View>
    </AnimatedPressable>
  );
};

/** A small picture button beside the plate, with its name under it. */
export const DockButton: React.FC<{
  testID?: string; craftIcon: CraftIconName; label: string; onPress: () => void; disabled?: boolean; badge?: boolean; accessibilityLabel?: string;
}> = ({ testID, craftIcon, label, onPress, disabled = false, badge, accessibilityLabel }) => {
  const textScale = useTextScale();
  const { pressStyle, onPressIn, onPressOut } = useDockPress(disabled, 0);
  return (
    <AnimatedPressable testID={testID} onPress={onPress} disabled={disabled} onPressIn={onPressIn} onPressOut={onPressOut}
      accessibilityRole="button" accessibilityState={{ disabled }} style={[s.dockBtn, pressStyle]} accessibilityLabel={accessibilityLabel ?? label}>
      <View style={s.dockIconSlot}>
        {disabled ? <Image source={NB3_ASSETS.mapIconLock} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockLockImg} />
          : craftIcon === 'book' ? <Image source={NB3_ASSETS.mapIconGuide} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockGuideImg} />
          : craftIcon === 'campfire' ? <Image source={NB3_ASSETS.mapIconCampfire} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockCampImg} />
          : <CraftIcon name={craftIcon} size={38} sticker stickerBorderPx={3.0} />}
        {badge && <View style={[s.badgeDot, PAPER_SHADOW.sm]} />}
      </View>
      <View style={s.dockLabelPill}><Text style={[s.dockLabel, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{label}</Text></View>
    </AnimatedPressable>
  );
};

const s = StyleSheet.create({
  textureClip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  centerText: { textAlign: 'center' },

  topBar: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: PAPER.cream, borderBottomWidth: 1.5, borderBottomColor: '#D0BD9F', zIndex: 14 },
  topBarNarrow: { gap: 3, paddingHorizontal: 5 },
  topBarCompact: { paddingVertical: 5 },
  topBarStitch: { position: 'absolute', left: 6, right: 6, bottom: 2.5, height: 0, borderBottomWidth: 1.4, borderStyle: 'dashed', borderColor: '#B59B78', zIndex: 2 },
  title: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.7, color: '#6E5035', fontSize: 16.5, zIndex: 3 },
  titleNarrow: { fontSize: 12, letterSpacing: 0.2 },
  backBtn: { position: 'relative', minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  backArrowSlot: { alignItems: 'center', justifyContent: 'center' },
  octagonImg: { width: 39, height: 39 },
  cluster: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 0, zIndex: 3 },
  clusterNarrow: { gap: 3 },

  resourceBadge: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, minHeight: 32 },
  resourceBadgeNarrow: { gap: 2, paddingHorizontal: 5 },
  resourceCount: { flexShrink: 1, fontFamily: MONO_FONT, fontWeight: '900', color: PAPER.ink, fontSize: 13.5, fontVariant: ['tabular-nums'] },
  resourceCountNarrow: { fontSize: 11.5 },
  starImg: { width: 19, height: 19 },
  starImgNarrow: { width: 15, height: 15 },
  coinsImg: { width: 22, height: 21 },
  coinsImgNarrow: { width: 16, height: 16 },

  dock: { position: 'relative', paddingHorizontal: 14, paddingTop: 10, backgroundColor: PAPER.cream, borderTopWidth: 1.5, borderTopColor: '#C8B290', zIndex: 12 },
  dockNarrow: { paddingHorizontal: 8 },
  dockCompact: { paddingTop: 6 },
  dockTopStitch: { position: 'absolute', top: 3, left: 6, right: 6, height: 0, borderTopWidth: 1.35, borderStyle: 'dashed', borderColor: '#B49A76', zIndex: 2 },
  dockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', zIndex: 3 },
  dockRowNarrow: { gap: 6 },
  dockRowCentered: { justifyContent: 'center' },

  plateOuter: { position: 'relative', flexGrow: 1, borderRadius: 12 },
  plateArt: { top: -3, right: -3, bottom: -4, left: -3, zIndex: 0 },
  plateRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 7, paddingLeft: 10, paddingRight: 14, minHeight: 52, zIndex: 4 },
  plateRowNarrow: { gap: 6, paddingLeft: 6, paddingRight: 8 },
  plateLeading: { marginTop: -24, marginBottom: -4, marginLeft: -2, flexShrink: 0, zIndex: 6 },
  plateLeadingNarrow: { marginTop: -14, marginBottom: -2 },
  plateCopy: { flex: 1, minWidth: 0 },
  plateCopyCentered: { alignItems: 'center' },
  plateLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 18, color: '#452C14', letterSpacing: 0.5, fontVariant: ['tabular-nums'], flexShrink: 1 },
  plateLabelNarrow: { fontSize: 15, letterSpacing: 0.1 },
  plateSub: { fontFamily: BODY_FONT, flexShrink: 1, fontSize: 13, fontWeight: '700', color: '#5A3B1E' },
  plateSubNarrow: { fontSize: 11.2 },

  dockBtn: { position: 'relative', alignItems: 'center', justifyContent: 'center', minWidth: 58, paddingHorizontal: 2, paddingVertical: 1, gap: 2, zIndex: 3 },
  dockIconSlot: { position: 'relative', width: 46, height: 40, alignItems: 'center', justifyContent: 'center' },
  dockGuideImg: { width: 44, height: 36 },
  dockCampImg: { width: 36, height: 42 },
  dockLockImg: { width: 24, height: 30 },
  dockLabelPill: { backgroundColor: PAPER.cream, borderRadius: 6, borderWidth: 1, borderColor: '#D4C1A0', paddingHorizontal: 8, paddingVertical: 1 },
  dockLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.2 },
  badgeDot: { position: 'absolute', top: -1, right: -1, width: 11.5, height: 11.5, borderRadius: 6, backgroundColor: '#E04741', borderWidth: 1.8, borderColor: '#FFFFFF', zIndex: 6 },
});
