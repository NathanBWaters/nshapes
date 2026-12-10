import React, { memo } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import { CraftIcon, type CraftIconName } from './CraftIcons';
import { NineSlicePlate } from './NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from './nb3BattleUiAssets';

export interface ManilaTabItem {
  key: string;
  label: string;
  /** Optional cel-shaded CraftIcon (preferred over monochrome `icon`). */
  craftIcon?: CraftIconName;
  /** Optional custom size for `craftIcon`. */
  craftIconSize?: number;
  /** Legacy registered monochrome icon (100% backward-compatible). */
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
 * Physical textured manila folder tab bar with fine 1px stitched inner dashes.
 * Active cream tabs fuse seamlessly into the open folder sheet below while
 * inactive warm kraft tabs sit visibly tucked behind with a bottom recess shadow.
 */
export const ManilaTabs: React.FC<ManilaTabsProps> = memo(function ManilaTabs({
  tabs,
  activeKey,
  onSelect,
  variant = 'cream',
  compact = false,
  style,
  testID,
}) {
  const { width: winW } = useWindowDimensions();
  const isNarrow = winW > 0 && winW < 360;
  return (
    <View testID={testID} accessibilityRole="tablist" style={[styles.row, style]}>
      {tabs.map((tab) => {
        const isActive = tab.key === activeKey;
        const isDarkActive = isActive && variant === 'dark';

        const bg = isActive
          ? isDarkActive
            ? PAPER.walnut
            : '#FAF3E4'
          : '#DFCCA9';
        const border = isActive
          ? isDarkActive
            ? PAPER.ink
            : '#C9B28E'
          : '#B39870';
        const textColor = isActive
          ? isDarkActive
            ? PAPER.goldLight
            : PAPER.ink
          : '#5C4A3A';
        const stitchColor = isActive
          ? isDarkActive
            ? PAPER.stitchLight
            : '#B89E7A'
          : 'rgba(92, 68, 44, 0.28)';
        const useNb3CreamTab = isActive && variant === 'cream';

        const texTone = isDarkActive ? 'walnut' : isActive ? 'cream' : 'kraft';
        const texOpacity = Platform.OS === 'web'
          ? (isDarkActive ? 0.54 : isActive ? 0.56 : 0.42)
          : 0.24;

        const resolvedCraftSize = tab.craftIconSize ?? (compact || isNarrow ? 14 : 17);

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
              isNarrow && styles.tabNarrow,
              isActive ? styles.tabActive : styles.tabInactive,
              isActive && PAPER_SHADOW.sm,
              {
                backgroundColor: bg,
                borderColor: border,
                opacity: tab.disabled ? 0.5 : pressed ? 0.9 : 1,
              },
            ]}
          >
            {/* Clipped paper fiber texture & top catchlight inside rounded tab corners */}
            <View pointerEvents="none" style={styles.texClip}>
              {useNb3CreamTab ? (
                <NineSlicePlate
                  source={NB3_BATTLE_UI_ASSETS.briefingSheetCream}
                  slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
                  edgeWidth={{ top: 14, right: 14, bottom: 14, left: 14 }}
                  style={styles.nb3TabPlate}
                />
              ) : (
                <PaperTextureLayer
                  tone={texTone}
                  opacity={texOpacity}
                  blendMode={isDarkActive ? 'normal' : 'multiply'}
                />
              )}
              <View
                style={[
                  styles.catchlight,
                  { backgroundColor: isDarkActive ? PAPER_RIM.dark : 'rgba(255, 253, 245, 0.85)' },
                ]}
              />
              {!isActive && <View style={styles.tuckShadow} />}
            </View>

            {/* Continuous fine 1px dashed saddle-stitched thread flowing into the sheet below */}
            {!useNb3CreamTab && (
              <View
                pointerEvents="none"
                style={[
                  styles.stitchSeam,
                  isActive && styles.stitchSeamActive,
                  { borderColor: stitchColor },
                ]}
              />
            )}

            {/* Seamless bottom cover so the active cream tab fuses continuously into the sheet below */}
            {isActive && variant === 'cream' && (
              <View pointerEvents="none" style={[styles.seamBridge, { backgroundColor: '#FAF3E4' }]} />
            )}

            <View style={styles.labelRow}>
              {tab.craftIcon ? (
                <CraftIcon name={tab.craftIcon} size={resolvedCraftSize} />
              ) : tab.icon ? (
                <Icon
                  name={tab.icon}
                  size={compact ? 13 : 14}
                  color={isDarkActive ? PAPER.goldLight : isActive ? PAPER.ink : '#5C4A3A'}
                  noShadow
                />
              ) : null}
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[
                  styles.label,
                  (compact || isNarrow) && styles.labelCompact,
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
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
    paddingHorizontal: 6,
  },
  tabBase: {
    flexGrow: 1,
    flexShrink: 1,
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
  tabNarrow: {
    paddingHorizontal: 6,
  },
  tabActive: {
    zIndex: 8,
    marginBottom: -2,
    paddingBottom: 9,
  },
  tabInactive: {
    zIndex: 1,
    marginTop: 3,
  },
  texClip: {
    ...StyleSheet.absoluteFillObject,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    overflow: 'hidden',
  },
  nb3TabPlate: {
    top: -3,
    left: -3,
    right: -3,
    bottom: -14,
  },
  catchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    zIndex: 2,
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
    zIndex: 2,
  },
  stitchSeamActive: {
    bottom: -2,
  },
  tuckShadow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 6,
    backgroundColor: 'rgba(54, 36, 18, 0.2)',
    zIndex: 3,
  },
  seamBridge: {
    position: 'absolute',
    left: 4,
    right: 4,
    bottom: -4.5,
    height: 6.5,
    zIndex: 12,
  },
  labelRow: {
    position: 'relative',
    zIndex: 6,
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
