import React, { memo, useEffect, useRef } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { TactilePressable } from '@/adventure/components/ui';
import { type IconName } from '@/components/Icon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, SPRING } from '@/utils/motion';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { type CraftIconName } from './CraftIcons';
import { CraftSlotIcon, craftBaseStyles } from './craftHelpers';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from './nb3BattleUiAssets';
import { NineSlicePlate } from './NineSlicePlate';

export interface ManilaTabItem {
  key: string; label: string; craftIcon?: CraftIconName; craftIconSize?: number;
  icon?: IconName; badge?: string | number; disabled?: boolean;
  accessibilityLabel?: string; testID?: string;
}

export interface ManilaTabsProps {
  tabs: readonly ManilaTabItem[]; activeKey: string; onSelect: (key: string) => void;
  variant?: 'cream' | 'dark'; compact?: boolean; layout?: 'stacked' | 'inline';
  style?: StyleProp<ViewStyle>; testID?: string;
}

const TAB_HIT_SLOP = { top: 6, bottom: 4, left: 2, right: 2 } as const;
const TAB_STATES = {
  darkActive: { bg: PAPER.walnut, border: PAPER.ink, text: PAPER.goldLight, stitch: PAPER.stitchLight, texTone: 'walnut' as const, webOp: 0.54, catchlight: PAPER_RIM.dark, badgeBg: PAPER.gold, badgeBorder: PAPER.goldEdge },
  creamActive: { bg: '#FAF3E4', border: '#C9B28E', text: PAPER.ink, stitch: '#B89E7A', texTone: 'cream' as const, webOp: 0.56, catchlight: 'rgba(255, 253, 245, 0.85)', badgeBg: PAPER.goldLight, badgeBorder: PAPER.goldEdge },
  inactive: { bg: '#DFCCA9', border: '#B39870', text: '#5C4A3A', stitch: 'rgba(92, 68, 44, 0.28)', texTone: 'kraft' as const, webOp: 0.42, catchlight: 'rgba(255, 253, 245, 0.85)', badgeBg: PAPER.cream, badgeBorder: PAPER.kraftDark },
};

const ManilaTabButton: React.FC<{
  tab: ManilaTabItem; isActive: boolean; variant: 'cream' | 'dark'; compact: boolean;
  isStacked: boolean; isNarrow: boolean; defaultCraftSize: number; defaultIconSize: number;
  parentTestID?: string; onSelect: (key: string) => void;
}> = memo(function ManilaTabButton({
  tab, isActive, variant, compact, isStacked, isNarrow, defaultCraftSize, defaultIconSize, parentTestID, onSelect,
}) {
  const reducedMotion = useReducedMotion();
  const prevActiveRef = useRef(isActive);
  const settleY = useSharedValue(0);

  useEffect(() => {
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = isActive;
    if (isActive && !wasActive && !reducedMotion) {
      cancelAnimation(settleY);
      settleY.value = 3;
      settleY.value = withSpring(0, SPRING.snappy);
    } else if (reducedMotion) {
      cancelAnimation(settleY);
      settleY.value = 0;
    }
  }, [isActive, reducedMotion, settleY]);

  useEffect(() => () => cancelAnimation(settleY), [settleY]);
  const liftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: settleY.value }] }));

  const isDarkActive = isActive && variant === 'dark';
  const useNb3CreamTab = isActive && variant === 'cream';
  const pal = isActive ? (isDarkActive ? TAB_STATES.darkActive : TAB_STATES.creamActive) : TAB_STATES.inactive;
  const hasBadge = tab.badge !== undefined && tab.badge !== '';

  return (
    <Animated.View style={[styles.tabSlot, isActive ? (isStacked ? styles.tabActiveStacked : styles.tabActive) : styles.tabInactive, liftStyle]}>
      <TactilePressable
        testID={tab.testID ?? (parentTestID ? `${parentTestID}-${tab.key}` : undefined)}
        accessibilityRole="tab"
        accessibilityLabel={tab.accessibilityLabel ?? tab.label}
        accessibilityState={{ selected: isActive, disabled: !!tab.disabled }}
        disabled={tab.disabled}
        hitSlop={TAB_HIT_SLOP}
        pressScale={BTN_PRESS.scale}
        translateY={BTN_PRESS.smallTranslateY}
        onPress={() => onSelect(tab.key)}
        style={[
          styles.tabBase,
          isStacked
            ? (compact ? styles.tabStackedCompact : styles.tabStacked)
            : (compact ? styles.tabCompact : styles.tabRegular),
          isNarrow && (isStacked ? styles.tabStackedNarrow : styles.tabNarrow),
          isActive && PAPER_SHADOW.sm,
          { backgroundColor: pal.bg, borderColor: pal.border, opacity: tab.disabled ? 0.5 : 1 },
        ]}
      >
        <View pointerEvents="none" style={styles.texClip}>
          {useNb3CreamTab ? (
            <NineSlicePlate
              source={NB3_BATTLE_UI_ASSETS.briefingSheetCream}
              slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
              edgeWidth={{ top: 14, right: 14, bottom: 14, left: 14 }}
              style={styles.nb3TabPlate}
            />
          ) : (
            <PaperTextureLayer tone={pal.texTone} opacity={Platform.OS === 'web' ? pal.webOp : 0.24} blendMode={isDarkActive ? 'normal' : 'multiply'} />
          )}
          <View style={[craftBaseStyles.topEdge, styles.catchlight, { backgroundColor: pal.catchlight }]} />
          {!isActive && <View style={styles.tuckShadow} />}
        </View>

        {!useNb3CreamTab && <View pointerEvents="none" style={[styles.stitchSeam, isActive && styles.stitchSeamActive, { borderColor: pal.stitch }]} />}
        {useNb3CreamTab && <View pointerEvents="none" style={styles.seamBridge} />}

        {isStacked ? (
          <View style={styles.labelCol}>
            <View style={!isActive && styles.iconWrapInactive}>
              <CraftSlotIcon
                craftIcon={tab.craftIcon}
                craftSize={tab.craftIconSize ?? defaultCraftSize}
                icon={tab.icon}
                iconSize={defaultIconSize}
                iconColor={pal.text}
              />
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[
                styles.label,
                styles.labelStacked,
                !compact && !isNarrow && styles.labelStackedRegular,
                isNarrow && styles.labelStackedNarrow,
                isActive && styles.labelActive,
                { color: pal.text },
              ]}
            >
              {tab.label}
            </Text>
          </View>
        ) : (
          <View style={styles.labelRow}>
            <View style={!isActive && styles.iconWrapInactive}>
              <CraftSlotIcon
                craftIcon={tab.craftIcon}
                craftSize={tab.craftIconSize ?? defaultCraftSize}
                icon={tab.icon}
                iconSize={defaultIconSize}
                iconColor={pal.text}
              />
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={[styles.label, (compact || isNarrow) && styles.labelCompact, isActive && styles.labelActive, { color: pal.text }]}
            >
              {tab.label}
            </Text>
            {hasBadge ? (
              <View style={[styles.badge, { backgroundColor: pal.badgeBg, borderColor: pal.badgeBorder }]}>
                <Text numberOfLines={1} style={styles.badgeText}>{String(tab.badge)}</Text>
              </View>
            ) : null}
          </View>
        )}

        {hasBadge && isStacked ? (
          <View pointerEvents="none" style={[styles.cornerBadge, { backgroundColor: pal.badgeBg, borderColor: pal.badgeBorder }]}>
            <Text numberOfLines={1} style={styles.cornerBadgeText}>{String(tab.badge)}</Text>
          </View>
        ) : null}
      </TactilePressable>
    </Animated.View>
  );
});

export const ManilaTabs: React.FC<ManilaTabsProps> = memo(function ManilaTabs({
  tabs, activeKey, onSelect, variant = 'cream', compact = false, layout = 'stacked', style, testID,
}) {
  const { width: winW } = useWindowDimensions();
  const isNarrow = winW > 0 && winW < 360;
  const isStacked = layout === 'stacked';
  const defaultCraftSize = isStacked
    ? (isNarrow || tabs.length >= 5 ? 23 : compact ? 26 : 27)
    : (compact || isNarrow ? 15 : 17);
  const defaultIconSize = isStacked
    ? (isNarrow || tabs.length >= 5 ? 19 : compact ? 22 : 23)
    : (compact ? 13 : 14);

  return (
    <View testID={testID} accessibilityRole="tablist" style={[styles.row, style]}>
      {tabs.map((tab) => (
        <ManilaTabButton
          key={tab.key}
          tab={tab}
          isActive={tab.key === activeKey}
          variant={variant}
          compact={compact}
          isStacked={isStacked}
          isNarrow={isNarrow}
          defaultCraftSize={defaultCraftSize}
          defaultIconSize={defaultIconSize}
          parentTestID={testID}
          onSelect={onSelect}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, paddingHorizontal: 6 },
  tabSlot: { flex: 1, flexBasis: 0, minWidth: 0, flexDirection: 'row' },
  tabBase: {
    flex: 1, flexBasis: 0, minWidth: 0, position: 'relative', borderTopLeftRadius: 11, borderTopRightRadius: 11,
    borderWidth: 1.25, borderBottomWidth: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible',
  },
  tabRegular: { minHeight: 36, paddingVertical: 7, paddingHorizontal: 10 },
  tabCompact: { minHeight: 32, paddingVertical: 5, paddingHorizontal: 8 },
  tabNarrow: { paddingHorizontal: 6 },
  tabStacked: { minHeight: 56, paddingTop: 7, paddingBottom: 5, paddingHorizontal: 4 },
  tabStackedCompact: { minHeight: 52, paddingTop: 6, paddingBottom: 4, paddingHorizontal: 3 },
  tabStackedNarrow: { paddingHorizontal: 2 },
  tabActive: { zIndex: 8, marginBottom: -2, paddingBottom: 9 },
  tabActiveStacked: { zIndex: 8, marginBottom: -2, paddingBottom: 7 },
  tabInactive: { zIndex: 1, marginTop: 4 },
  texClip: { ...StyleSheet.absoluteFillObject, borderTopLeftRadius: 10, borderTopRightRadius: 10, overflow: 'hidden' },
  nb3TabPlate: { top: -3, left: -3, right: -3, bottom: -14 },
  catchlight: { height: 1, zIndex: 2 },
  stitchSeam: { position: 'absolute', top: 3.5, left: 3.5, right: 3.5, bottom: 2, borderTopLeftRadius: 7.5, borderTopRightRadius: 7.5, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: 0, borderStyle: 'dashed', zIndex: 2 },
  stitchSeamActive: { bottom: -2 },
  tuckShadow: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, backgroundColor: 'rgba(54, 36, 18, 0.2)', zIndex: 3 },
  seamBridge: { position: 'absolute', left: 3, right: 3, bottom: -2, height: 4.5, backgroundColor: '#FAF3E4', zIndex: 12 },
  iconWrapInactive: { opacity: 0.78 },
  labelCol: { position: 'relative', zIndex: 6, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, width: '100%' },
  labelRow: { position: 'relative', zIndex: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
  label: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '800', letterSpacing: 0.2 },
  labelCompact: { fontSize: 12 },
  labelStacked: { fontSize: 11, lineHeight: 13, letterSpacing: 0.1, textAlign: 'center', maxWidth: '100%' },
  labelStackedRegular: { fontSize: 11.5, lineHeight: 14 },
  labelStackedNarrow: { letterSpacing: 0 },
  labelActive: { fontWeight: '900' },
  badge: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6, borderWidth: 1 },
  badgeText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  cornerBadge: {
    position: 'absolute', top: 3, right: 4, zIndex: 10, minWidth: 16,
    paddingHorizontal: 4, paddingVertical: 0.5, borderRadius: 999, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  cornerBadgeText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, lineHeight: 12, fontWeight: '900', color: PAPER.ink },
});

export default ManilaTabs;
