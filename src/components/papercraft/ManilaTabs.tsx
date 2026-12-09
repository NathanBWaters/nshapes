import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';

export interface ManilaTabItem {
  key: string;
  label: string;
  icon?: IconName;
  badge?: string | number;
  disabled?: boolean;
  testID?: string;
}

export interface ManilaTabsProps {
  /** Ordered list of folder tabs. */
  tabs: readonly ManilaTabItem[];
  /** Currently selected tab key. */
  activeKey: string;
  /** Selection callback. */
  onSelect: (key: string) => void;
  /** `'cream'` merges into a cream sheet (Briefing/Belt); `'dark'` highlights active tab in deep walnut/charcoal (Leaderboards). */
  variant?: 'cream' | 'dark';
  /** Compact vertical density for tight headers. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const TAB_HIT_SLOP = { top: 6, bottom: 4, left: 2, right: 2 } as const;

/**
 * Physical manila folder tab bar with fine 1px stitched inner dashes.
 * The active sheet tab merges seamlessly into the cream sheet below (zero
 * horizontal seam line slicing across it) while inactive toasted-kraft tabs
 * tuck subtly behind with a soft bottom recess shadow.
 */
export const ManilaTabs: React.FC<ManilaTabsProps> = ({
  tabs,
  activeKey,
  onSelect,
  variant = 'cream',
  compact = false,
  style,
  testID,
}) => {
  return (
    <View testID={testID} accessibilityRole="tablist" style={[styles.row, style]}>
      {tabs.map((tab) => {
        const isActive = tab.key === activeKey;
        const isDarkActive = isActive && variant === 'dark';

        const bg = isActive
          ? isDarkActive
            ? PAPER.walnut
            : PAPER.cream
          : '#D7BF98';
        const border = isActive
          ? isDarkActive
            ? PAPER.ink
            : '#C9B494'
          : '#B49A72';
        const textColor = isActive
          ? isDarkActive
            ? PAPER.goldLight
            : PAPER.ink
          : '#5C4A3A';
        const stitchColor = isActive
          ? isDarkActive
            ? PAPER.stitchLight
            : '#BEA889'
          : 'rgba(92, 68, 44, 0.24)';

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
              !tab.disabled && WEB_POINTER,
              WEB_TAP_CLEAN,
              styles.tabBase,
              compact ? styles.tabCompact : styles.tabRegular,
              isActive ? styles.tabActive : styles.tabInactive,
              isActive && PAPER_SHADOW.sm,
              {
                backgroundColor: bg,
                borderColor: border,
                opacity: tab.disabled ? 0.5 : pressed ? 0.9 : 1,
              },
            ]}
          >
            {/* Top 1px warm paper catchlight */}
            <View
              pointerEvents="none"
              style={[
                styles.catchlight,
                { backgroundColor: isDarkActive ? PAPER_RIM.dark : PAPER_RIM.light },
              ]}
            />

            {/* Continuous fine 1px dashed saddle-stitched thread flowing into the sheet below */}
            <View
              pointerEvents="none"
              style={[
                styles.stitchSeam,
                isActive && styles.stitchSeamActive,
                { borderColor: stitchColor },
              ]}
            />

            {/* Inactive bottom tuck shadow so toasted-kraft tabs nest behind the active folder sheet */}
            {!isActive && <View pointerEvents="none" style={styles.tuckShadow} />}

            {/* Seamless bottom cover so the active cream tab fuses continuously into the sheet below */}
            {isActive && variant === 'cream' && (
              <View pointerEvents="none" style={[styles.seamBridge, { backgroundColor: bg }]} />
            )}

            <View style={styles.labelRow}>
              {tab.icon ? (
                <Icon
                  name={tab.icon}
                  size={compact ? 13 : 14}
                  color={isDarkActive ? PAPER.goldLight : isActive ? PAPER.ink : '#5C4A3A'}
                />
              ) : null}
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  compact && styles.labelCompact,
                  { color: textColor },
                ]}
              >
                {tab.label}
              </Text>
              {tab.badge !== undefined && tab.badge !== '' ? (
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: isDarkActive
                        ? PAPER.gold
                        : isActive
                          ? PAPER.creamDeep
                          : PAPER.cream,
                      borderColor: isDarkActive ? PAPER.goldEdge : PAPER.kraftDark,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.badgeText,
                      { color: PAPER.ink },
                    ]}
                  >
                    {String(tab.badge)}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
    paddingHorizontal: 6,
  },
  tabBase: {
    flex: 1,
    position: 'relative',
    borderTopLeftRadius: 11,
    borderTopRightRadius: 11,
    borderWidth: 1.25,
    borderBottomWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  tabRegular: {
    minHeight: 36,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  tabCompact: {
    minHeight: 32,
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  tabActive: {
    zIndex: 4,
    marginBottom: -1.5,
    paddingBottom: 8.5,
  },
  tabInactive: {
    zIndex: 1,
    marginTop: 3,
  },
  catchlight: {
    position: 'absolute',
    top: 0,
    left: 2,
    right: 2,
    height: 1,
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
  },
  stitchSeam: {
    position: 'absolute',
    top: 3.5,
    left: 3.5,
    right: 3.5,
    bottom: 2,
    borderTopLeftRadius: 7.5,
    borderTopRightRadius: 7.5,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 0,
    borderStyle: 'dashed',
  },
  stitchSeamActive: {
    bottom: -2,
  },
  tuckShadow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 5,
    backgroundColor: 'rgba(54, 41, 32, 0.16)',
  },
  seamBridge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -3,
    height: 5,
    zIndex: 5,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    maxWidth: '100%',
  },
  label: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  labelCompact: {
    fontSize: 12,
  },
  badge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgeText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
  },
});

export default ManilaTabs;
