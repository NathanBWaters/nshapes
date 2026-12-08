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
 * Physical manila folder tab bar with stitched inner dashes.
 * The active sheet tab extends seamlessly over the bottom seam while inactive
 * kraft tabs tuck slightly behind.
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
          : PAPER.kraftLight;
        const border = isActive
          ? isDarkActive
            ? PAPER.ink
            : '#CBB89A'
          : PAPER.kraftDark;
        const textColor = isActive
          ? isDarkActive
            ? PAPER.goldLight
            : PAPER.ink
          : PAPER.inkMuted;
        const stitchColor = isActive
          ? isDarkActive
            ? PAPER.stitchLight
            : PAPER.stitchDark
          : 'rgba(92, 68, 44, 0.25)';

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

            {/* Inset saddle-stitched thread along top & side edges */}
            <View
              pointerEvents="none"
              style={[
                styles.stitchSeam,
                { borderColor: stitchColor },
              ]}
            />

            {/* Inactive bottom tuck shadow so it looks nested behind the folder sheet */}
            {!isActive && <View pointerEvents="none" style={styles.tuckShadow} />}

            {/* Active bottom seam cover so cream tab fuses cleanly into the page below */}
            {isActive && variant === 'cream' && (
              <View pointerEvents="none" style={[styles.seamBridge, { backgroundColor: bg }]} />
            )}

            <View style={styles.labelRow}>
              {tab.icon ? (
                <Icon
                  name={tab.icon}
                  size={compact ? 13 : 15}
                  color={isDarkActive ? PAPER.goldLight : isActive ? PAPER.ink : PAPER.inkMuted}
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
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  tabRegular: {
    minHeight: 40,
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  tabCompact: {
    minHeight: 34,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  tabActive: {
    zIndex: 3,
    marginBottom: -2,
    paddingBottom: 11,
  },
  tabInactive: {
    zIndex: 1,
    marginTop: 4,
  },
  catchlight: {
    position: 'absolute',
    top: 0,
    left: 2,
    right: 2,
    height: 1,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
  },
  stitchSeam: {
    position: 'absolute',
    top: 3.5,
    left: 3.5,
    right: 3.5,
    bottom: 2,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderTopWidth: 1.25,
    borderLeftWidth: 1.25,
    borderRightWidth: 1.25,
    borderBottomWidth: 0,
    borderStyle: 'dashed',
  },
  tuckShadow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(54, 41, 32, 0.12)',
  },
  seamBridge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -3,
    height: 5,
    zIndex: 4,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  label: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13.5,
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
