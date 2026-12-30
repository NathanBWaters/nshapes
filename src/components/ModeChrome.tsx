/**
 * The frame every full-screen mode sits in (`ModeChrome.tsx`): the stitched top bar, its
 * resource badges, the pinned dock and the gold Play plate.
 *
 * Every full screen uses these, so "go back", "what you own" and
 * "the one big thing to press" always look the same and always sit in the same place.
 */
import React,{ useEffect } from 'react';
import { Image,Platform,Pressable,StyleSheet,Text,View } from 'react-native';
import Animated,{ cancelAnimation,useAnimatedStyle,useSharedValue,withSpring,withTiming } from 'react-native-reanimated';
import { CraftIcon,type CraftIconName,NB3_ASSETS,NB3_SLICES,NineSlicePlate,PaperTextureLayer } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER,PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT,DISPLAY_FONT } from '@/utils/fonts';
import { selectionHaptic } from '@/utils/haptics';
import { BTN_PRESS,EASE,SPRING,STAYS } from '@/utils/motion';
import { scaleText,useTextScale } from '@/utils/textSizeStorage';
import { TactilePressable } from './ui';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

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

/** The octagon back arrow. 44 px of touch, always top left. */
export const ModeBackButton: React.FC<{ onPress: () => void; accessibilityLabel?: string; testID?: string; compact?: boolean }> = ({
  onPress, accessibilityLabel = 'Back to menu', testID, compact = false,
}) => (
  <TactilePressable onPress={onPress} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} style={[s.backBtn, compact && s.backBtnCompact]} accessibilityRole="button" accessibilityLabel={accessibilityLabel} testID={testID}>
    <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={s.backArrowSlot}>
      <Image source={NB3_ASSETS.mapIconBack} resizeMode="contain" accessibilityIgnoresInvertColors style={[s.octagonImg, compact && s.octagonImgCompact]} />
    </View>
  </TactilePressable>
);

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
  onPress: () => void; disabled?: boolean; narrow?: boolean; labelLines?: number;
  accessibilityLabel?: string; selected?: boolean; testID?: string;
}> = ({ label, sub, leading, trailing, onPress, disabled = false, narrow = false, labelLines = 1, accessibilityLabel, selected, testID }) => {
  const textScale = useTextScale();
  const { pressStyle, onPressIn, onPressOut } = useDockPress(disabled, BTN_PRESS.translateY);
  return (
    <AnimatedPressable
      testID={testID} onPress={onPress} disabled={disabled} onPressIn={onPressIn} onPressOut={onPressOut}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? { disabled } : { selected, disabled }}
      style={[s.plateOuter, pressStyle]}
    >
      <NineSlicePlate source={NB3_ASSETS.mapPlayBtnGold} slice={NB3_SLICES.mapPlayBtnGold.slice} edgeWidth={NB3_SLICES.mapPlayBtnGold.edgeWidth} style={s.plateArt} />
      <View style={[s.plateRow, narrow && s.plateRowNarrow]}>
        {leading ? <View style={s.plateLeading}>{leading}</View> : null}
        <View style={s.plateCopy}>
          <Text style={[s.plateLabel, narrow && s.plateLabelNarrow, s.centerText, { fontSize: scaleText(narrow ? 15 : 18, textScale) }]} numberOfLines={labelLines} adjustsFontSizeToFit={labelLines > 1}>{label}</Text>
          {sub ? <Text style={[s.plateSub, narrow && s.plateSubNarrow, s.centerText, { fontSize: scaleText(narrow ? 11.2 : 13, textScale) }]} numberOfLines={1}>{sub}</Text> : null}
        </View>
        {trailing ?? (leading ? <View pointerEvents="none" style={[s.plateBalance, narrow && s.plateBalanceNarrow]} /> : null)}
      </View>
    </AnimatedPressable>
  );
};

/** A small picture button beside the plate, with its name under it. */
export const DockButton: React.FC<{
  testID?: string; craftIcon: CraftIconName; label: string; onPress: () => void;
  disabled?: boolean; badge?: boolean; countBadge?: number; compact?: boolean; accessibilityLabel?: string;
}> = ({ testID, craftIcon, label, onPress, disabled = false, badge, countBadge, compact = false, accessibilityLabel }) => {
  const textScale = useTextScale();
  const { pressStyle, onPressIn, onPressOut } = useDockPress(disabled, 0);
  const iconSize = compact ? 30 : 38;
  return (
    <AnimatedPressable testID={testID} onPress={onPress} disabled={disabled} onPressIn={onPressIn} onPressOut={onPressOut}
      accessibilityRole="button" accessibilityState={{ disabled }} style={[s.dockBtn, compact && s.dockBtnCompact, pressStyle]} accessibilityLabel={accessibilityLabel ?? label}>
      <View style={[s.dockIconSlot, compact && s.dockIconSlotCompact]}>
        {disabled ? <Image source={NB3_ASSETS.mapIconLock} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockLockImg} />
          : craftIcon === 'book' ? <Image source={NB3_ASSETS.mapIconGuide} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockGuideImg} />
          : craftIcon === 'campfire' ? <Image source={NB3_ASSETS.mapIconCampfire} resizeMode="contain" accessibilityIgnoresInvertColors style={s.dockCampImg} />
          : <CraftIcon name={craftIcon} size={iconSize} sticker stickerBorderPx={compact ? 2.4 : 3.0} />}
        {badge && <View style={[s.badgeDot, PAPER_SHADOW.sm]} />}
        {countBadge !== undefined && (
          <View style={[s.countBadgePill, PAPER_SHADOW.sm]}>
            <Text style={s.countBadgeText} numberOfLines={1}>{countBadge}</Text>
          </View>
        )}
      </View>
      <View style={[s.dockLabelPill, compact && s.dockLabelPillCompact]}>
        <Text style={[s.dockLabel, { fontSize: scaleText(compact ? 10.5 : 11.5, textScale) }]} numberOfLines={1}>{label}</Text>
      </View>
    </AnimatedPressable>
  );
};

const s = StyleSheet.create({
  textureClip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  centerText: { textAlign: 'center' },
  backBtn: { position: 'relative', minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  backBtnCompact: { minWidth: 36, minHeight: 36 },
  backArrowSlot: { alignItems: 'center', justifyContent: 'center' },
  octagonImg: { width: 39, height: 39 },
  octagonImgCompact: { width: 33, height: 33 },

  dock: { position: 'relative', paddingHorizontal: 14, paddingTop: 10, backgroundColor: PAPER.cream, borderTopWidth: 1.5, borderTopColor: '#C8B290', zIndex: 12 },
  dockNarrow: { paddingHorizontal: 8 },
  dockCompact: { paddingTop: 6 },
  dockTopStitch: { position: 'absolute', top: 3, left: 6, right: 6, height: 0, borderTopWidth: 1.35, borderStyle: 'dashed', borderColor: '#B49A76', zIndex: 2 },
  dockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', zIndex: 3 },
  dockRowNarrow: { gap: 6 },
  dockRowCentered: { justifyContent: 'center' },

  plateOuter: { position: 'relative', flexGrow: 1, borderRadius: 12 },
  plateArt: { top: -3, right: -3, bottom: -4, left: -3, zIndex: 0 },
  /** Four px more under than over: the torn edge and its shadow are at the bottom, so the gold itself sits 2 px higher than the button. */
  plateRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingTop: 5, paddingBottom: 9, paddingHorizontal: 12, minHeight: 52, zIndex: 4 },
  plateRowNarrow: { gap: 6, paddingHorizontal: 8 },
  /** In the middle of the plate. It never makes the button taller. */
  plateLeading: { marginVertical: -4, flexShrink: 0, zIndex: 6 },
  plateCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, alignItems: 'center' },
  /** As wide as the picture on the left, so the words sit in the middle of the button. A long label takes its room first. */
  plateBalance: { width: 38, flexShrink: 1000 },
  plateBalanceNarrow: { width: 28 },
  plateLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 18, color: '#452C14', letterSpacing: 0.5, fontVariant: ['tabular-nums'], flexShrink: 1 },
  plateLabelNarrow: { fontSize: 15, letterSpacing: 0.1 },
  plateSub: { fontFamily: BODY_FONT, flexShrink: 1, fontSize: 13, fontWeight: '700', color: '#5A3B1E' },
  plateSubNarrow: { fontSize: 11.2 },

  dockBtn: { position: 'relative', alignItems: 'center', justifyContent: 'center', minWidth: 58, paddingHorizontal: 2, paddingVertical: 1, gap: 2, zIndex: 3 },
  dockBtnCompact: { minWidth: 46, paddingHorizontal: 1 },
  dockIconSlot: { position: 'relative', width: 46, height: 40, alignItems: 'center', justifyContent: 'center' },
  dockIconSlotCompact: { width: 38, height: 34 },
  dockGuideImg: { width: 44, height: 36 },
  dockCampImg: { width: 36, height: 42 },
  dockLockImg: { width: 24, height: 30 },
  dockLabelPill: { backgroundColor: PAPER.cream, borderRadius: 6, borderWidth: 1, borderColor: '#D4C1A0', paddingHorizontal: 8, paddingVertical: 1 },
  dockLabelPillCompact: { paddingHorizontal: 5, paddingVertical: 0.5 },
  dockLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.2 },
  badgeDot: { position: 'absolute', top: -1, right: -1, width: 11.5, height: 11.5, borderRadius: 6, backgroundColor: '#E04741', borderWidth: 1.8, borderColor: '#FFFFFF', zIndex: 6 },
  countBadgePill: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 20,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 9,
    backgroundColor: '#5B3E20',
    borderWidth: 1.4,
    borderColor: '#FFFDF7',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  countBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: '#FFFDF7', fontVariant: ['tabular-nums'] },
});
