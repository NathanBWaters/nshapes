import React, { memo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { type IconName } from '@/components/Icon';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import { type CraftIconName } from './CraftIcons';
import { CraftSlotIcon, craftBaseStyles } from './craftHelpers';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from './nb3BattleUiAssets';
import { NineSlicePlate } from './NineSlicePlate';

export interface ManilaTabItem {
  key: string; label: string; craftIcon?: CraftIconName; craftIconSize?: number;
  icon?: IconName; badge?: string | number; disabled?: boolean; testID?: string;
}

export interface ManilaTabsProps {
  tabs: readonly ManilaTabItem[]; activeKey: string; onSelect: (key: string) => void;
  variant?: 'cream' | 'dark'; compact?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}

const TAB_HIT_SLOP = { top: 6, bottom: 4, left: 2, right: 2 } as const;
const TAB_STATES = {
  darkActive: { bg: PAPER.walnut, border: PAPER.ink, text: PAPER.goldLight, stitch: PAPER.stitchLight, texTone: 'walnut' as const, webOp: 0.54, catchlight: PAPER_RIM.dark, badgeBg: PAPER.gold, badgeBorder: PAPER.goldEdge },
  creamActive: { bg: '#FAF3E4', border: '#C9B28E', text: PAPER.ink, stitch: '#B89E7A', texTone: 'cream' as const, webOp: 0.56, catchlight: 'rgba(255, 253, 245, 0.85)', badgeBg: PAPER.creamDeep, badgeBorder: PAPER.kraftDark },
  inactive: { bg: '#DFCCA9', border: '#B39870', text: '#5C4A3A', stitch: 'rgba(92, 68, 44, 0.28)', texTone: 'kraft' as const, webOp: 0.42, catchlight: 'rgba(255, 253, 245, 0.85)', badgeBg: PAPER.cream, badgeBorder: PAPER.kraftDark },
};

export const ManilaTabs: React.FC<ManilaTabsProps> = memo(function ManilaTabs({
  tabs, activeKey, onSelect, variant = 'cream', compact = false, style, testID,
}) {
  const { width: winW } = useWindowDimensions();
  const isNarrow = winW > 0 && winW < 360;

  return (
    <View testID={testID} accessibilityRole="tablist" style={[styles.row, style]}>
      {tabs.map((tab) => {
        const isActive = tab.key === activeKey;
        const isDarkActive = isActive && variant === 'dark';
        const useNb3CreamTab = isActive && variant === 'cream';
        const pal = isActive ? (isDarkActive ? TAB_STATES.darkActive : TAB_STATES.creamActive) : TAB_STATES.inactive;

        return (
          <Pressable
            key={tab.key}
            testID={tab.testID ?? (testID ? `${testID}-${tab.key}` : undefined)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive, disabled: !!tab.disabled }}
            disabled={tab.disabled}
            hitSlop={TAB_HIT_SLOP}
            onPress={() => onSelect(tab.key)}
            style={({ pressed }) => [
              !tab.disabled && WEB_POINTER, WEB_TAP_CLEAN, styles.tabBase,
              compact ? styles.tabCompact : styles.tabRegular, isNarrow && styles.tabNarrow,
              isActive ? styles.tabActive : styles.tabInactive, isActive && PAPER_SHADOW.sm,
              { backgroundColor: pal.bg, borderColor: pal.border, opacity: tab.disabled ? 0.5 : pressed ? 0.9 : 1 },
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

            <View style={styles.labelRow}>
              <CraftSlotIcon craftIcon={tab.craftIcon} craftSize={tab.craftIconSize ?? (compact || isNarrow ? 14 : 17)} icon={tab.icon} iconSize={compact ? 13 : 14} iconColor={pal.text} />
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82} style={[styles.label, (compact || isNarrow) && styles.labelCompact, { color: pal.text }]}>
                {tab.label}
              </Text>
              {tab.badge !== undefined && tab.badge !== '' ? (
                <View style={[styles.badge, { backgroundColor: pal.badgeBg, borderColor: pal.badgeBorder }]}>
                  <Text numberOfLines={1} style={styles.badgeText}>{String(tab.badge)}</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, paddingHorizontal: 6 },
  tabBase: {
    flexGrow: 1, flexShrink: 1, position: 'relative', borderTopLeftRadius: 11, borderTopRightRadius: 11,
    borderWidth: 1.25, borderBottomWidth: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible',
  },
  tabRegular: { minHeight: 36, paddingVertical: 7, paddingHorizontal: 10 },
  tabCompact: { minHeight: 32, paddingVertical: 5, paddingHorizontal: 8 },
  tabNarrow: { paddingHorizontal: 6 },
  tabActive: { zIndex: 8, marginBottom: -2, paddingBottom: 9 },
  tabInactive: { zIndex: 1, marginTop: 3 },
  texClip: { ...StyleSheet.absoluteFillObject, borderTopLeftRadius: 10, borderTopRightRadius: 10, overflow: 'hidden' },
  nb3TabPlate: { top: -3, left: -3, right: -3, bottom: -14 },
  catchlight: { height: 1, zIndex: 2 },
  stitchSeam: { position: 'absolute', top: 3.5, left: 3.5, right: 3.5, bottom: 2, borderTopLeftRadius: 7.5, borderTopRightRadius: 7.5, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: 0, borderStyle: 'dashed', zIndex: 2 },
  stitchSeamActive: { bottom: -2 },
  tuckShadow: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, backgroundColor: 'rgba(54, 36, 18, 0.2)', zIndex: 3 },
  seamBridge: { position: 'absolute', left: 4, right: 4, bottom: -4.5, height: 6.5, backgroundColor: '#FAF3E4', zIndex: 12 },
  labelRow: { position: 'relative', zIndex: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
  label: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '800', letterSpacing: 0.2 },
  labelCompact: { fontSize: 12 },
  badge: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6, borderWidth: 1 },
  badgeText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
});

export default ManilaTabs;
