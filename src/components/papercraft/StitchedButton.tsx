import React, { useCallback, useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Line, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, SPRING, STAYS } from '@/utils/motion';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type StitchedButtonVariant =
  | 'gold'
  | 'teal'
  | 'cream'
  | 'kraft'
  | 'dark'
  | 'crimson'
  | 'terracotta';

export type StitchedButtonSize = 'sm' | 'md' | 'lg';

export interface StitchedButtonProps {
  /** Button display text. */
  label?: string;
  /** Optional custom child content instead of `label`. */
  children?: React.ReactNode;
  onPress: (e: GestureResponderEvent) => void;
  /** Construction-paper button palette (all WCAG-AA >= 4.5:1 text contrast). Defaults to `'gold'`. */
  variant?: StitchedButtonVariant;
  /** Size preset (`'sm'` adds generous `hitSlop` to keep >= 44px touch targets). Defaults to `'md'`. */
  size?: StitchedButtonSize;
  /** Leading registered icon. */
  icon?: IconName;
  /** Trailing registered icon. */
  rightIcon?: IconName;
  /** Render inset dashed saddle-stitching. Defaults to `true`. */
  stitched?: boolean;
  /** Pin left & right corners with slanted metallic wire staples (like Weapon Belt FIGHT!). */
  staples?: boolean;
  /** Add double-layered cream/kraft chamfered paper backing ears (like Briefing FIGHT!). */
  notched?: boolean;
  /** Stretch horizontally to fill parent width. */
  fullWidth?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

interface ButtonSpec {
  bg: string;
  border: string;
  ledge: string;
  text: string;
  stitch: string;
  rim: string;
}

const BUTTON_SPECS: Record<StitchedButtonVariant, ButtonSpec> = {
  gold: {
    bg: PAPER.gold,
    border: PAPER.goldEdge,
    ledge: '#9B7012',
    text: PAPER.ink,
    stitch: 'rgba(116, 79, 14, 0.55)',
    rim: PAPER_RIM.light,
  },
  teal: {
    bg: PAPER.teal,
    border: PAPER.tealDark,
    ledge: '#113A34',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: PAPER_RIM.dark,
  },
  cream: {
    bg: PAPER.cream,
    border: PAPER.kraftRim,
    ledge: PAPER.kraftDark,
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
    rim: PAPER_RIM.light,
  },
  kraft: {
    bg: PAPER.kraft,
    border: PAPER.kraftRim,
    ledge: PAPER.corrugated,
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
    rim: PAPER_RIM.light,
  },
  dark: {
    bg: PAPER.walnut,
    border: PAPER.ink,
    ledge: '#221A14',
    text: PAPER.cream,
    stitch: PAPER.stitchLight,
    rim: PAPER_RIM.dark,
  },
  crimson: {
    bg: PAPER.crimson,
    border: PAPER.crimsonDark,
    ledge: '#741C19',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: PAPER_RIM.dark,
  },
  terracotta: {
    bg: '#C24E1A',
    border: '#8E350E',
    ledge: '#692508',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: PAPER_RIM.dark,
  },
};

const SIZE_SPECS: Record<
  StitchedButtonSize,
  { minH: number; padV: number; padH: number; fontSize: number; iconSize: number; ledge: number; hitSlop: number }
> = {
  sm: { minH: 34, padV: 6, padH: 12, fontSize: 12.5, iconSize: 14, ledge: 3, hitSlop: 6 },
  md: { minH: 44, padV: 10, padH: 18, fontSize: 15, iconSize: 17, ledge: 4, hitSlop: 4 },
  lg: { minH: 52, padV: 13, padH: 24, fontSize: 18, iconSize: 20, ledge: 5, hitSlop: 4 },
};

/**
 * Tactile stitched papercraft button with physical bottom press ledge,
 * interruptible spring rebound, optional metallic corner staples, and
 * optional chamfered double-layered paper backing.
 */
export const StitchedButton: React.FC<StitchedButtonProps> = ({
  label,
  children,
  onPress,
  variant = 'gold',
  size = 'md',
  icon,
  rightIcon,
  stitched = true,
  staples = false,
  notched = false,
  fullWidth = false,
  disabled = false,
  accessibilityLabel,
  style,
  textStyle,
  testID,
}) => {
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);
  const spec = BUTTON_SPECS[variant];
  const sz = SIZE_SPECS[size];
  const pushY = size === 'sm' ? BTN_PRESS.smallTranslateY : BTN_PRESS.translateY;

  useEffect(() => {
    if (disabled) {
      cancelAnimation(pressed);
      pressed.value = 0;
    }
  }, [disabled, pressed]);

  useEffect(() => () => cancelAnimation(pressed), [pressed]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    cancelAnimation(pressed);
    pressed.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reducedMotion ? STAYS : {}),
    });
  }, [disabled, pressed, reducedMotion]);

  const handlePressOut = useCallback(() => {
    cancelAnimation(pressed);
    if (reducedMotion) {
      pressed.value = withTiming(0, {
        duration: BTN_PRESS.pressInMs,
        easing: EASE.ui,
        ...STAYS,
      });
    } else {
      pressed.value = withSpring(0, SPRING.snappy);
    }
  }, [pressed, reducedMotion]);

  const animStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      const baseOpacity = disabled ? 0.48 : 1;
      const targetOpacity = disabled ? 0.48 : BTN_PRESS.reducedOpacity;
      return {
        opacity: baseOpacity + (targetOpacity - baseOpacity) * pressed.value,
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    return {
      transform: [
        { translateY: pressed.value * pushY },
        { scale: 1 - pressed.value * (1 - BTN_PRESS.scale) },
      ],
    };
  });

  const hitSlopObj = {
    top: sz.hitSlop,
    bottom: sz.hitSlop,
    left: sz.hitSlop,
    right: sz.hitSlop,
  };

  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={hitSlopObj}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[
        !disabled && WEB_POINTER,
        WEB_TAP_CLEAN,
        styles.wrapper,
        fullWidth && styles.fullWidth,
        style,
        animStyle,
      ]}
    >
      {/* Optional double-layered cream/kraft backing mat behind notched buttons */}
      {notched && (
        <View
          pointerEvents="none"
          style={[
            styles.notchedMat,
            { borderRadius: RADIUS.button + 4 },
          ]}
        />
      )}

      <View
        style={[
          styles.buttonFace,
          PAPER_SHADOW.sm,
          fullWidth && styles.fullWidth,
          {
            minHeight: sz.minH,
            paddingVertical: sz.padV,
            paddingHorizontal: sz.padH,
            backgroundColor: spec.bg,
            borderColor: spec.border,
            borderBottomWidth: sz.ledge,
            borderBottomColor: spec.ledge,
            borderRadius: notched ? 10 : RADIUS.button,
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        {/* Warm 1px top catchlight */}
        <View pointerEvents="none" style={[styles.topRim, { backgroundColor: spec.rim }]} />

        {/* Inset dashed saddle-stitching */}
        {stitched && (
          <View
            pointerEvents="none"
            style={[
              styles.stitchBox,
              {
                borderColor: spec.stitch,
                borderRadius: Math.max(4, (notched ? 10 : RADIUS.button) - 4),
              },
            ]}
          />
        )}

        {/* Button content */}
        <View style={styles.contentRow}>
          {icon ? <Icon name={icon} size={sz.iconSize} color={spec.text} /> : null}
          {children ?? (
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: spec.text,
                  fontSize: sz.fontSize,
                },
                textStyle,
              ]}
            >
              {label}
            </Text>
          )}
          {rightIcon ? <Icon name={rightIcon} size={sz.iconSize} color={spec.text} /> : null}
        </View>
      </View>

      {/* Optional slanted silver wire corner staples */}
      {staples && (
        <>
          <View pointerEvents="none" style={[styles.staple, styles.stapleLeft]}>
            <Svg width={18} height={12} viewBox="0 0 18 12">
              <Line x1="2" y1="9.5" x2="16" y2="3.5" stroke={PAPER.ink} strokeOpacity={0.35} strokeWidth={3} strokeLinecap="round" />
              <Line x1="2" y1="8.5" x2="16" y2="2.5" stroke="#B7C0C7" strokeWidth={2.3} strokeLinecap="round" />
              <Line x1="3" y1="8" x2="15" y2="3" stroke="#EFF3F6" strokeWidth={0.9} strokeLinecap="round" />
            </Svg>
          </View>
          <View pointerEvents="none" style={[styles.staple, styles.stapleRight]}>
            <Svg width={18} height={12} viewBox="0 0 18 12">
              <Line x1="2" y1="3.5" x2="16" y2="9.5" stroke={PAPER.ink} strokeOpacity={0.35} strokeWidth={3} strokeLinecap="round" />
              <Line x1="2" y1="2.5" x2="16" y2="8.5" stroke="#B7C0C7" strokeWidth={2.3} strokeLinecap="round" />
              <Line x1="3" y1="3" x2="15" y2="8" stroke="#EFF3F6" strokeWidth={0.9} strokeLinecap="round" />
            </Svg>
          </View>
        </>
      )}
    </AnimatedPressable>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    alignSelf: 'flex-start',
  },
  fullWidth: {
    alignSelf: 'stretch',
    width: '100%',
  },
  notchedMat: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    left: -5,
    right: -5,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
  },
  buttonFace: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  topRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    zIndex: 4,
  },
  stitchBox: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    zIndex: 5,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    zIndex: 6,
    maxWidth: '100%',
  },
  label: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  staple: {
    position: 'absolute',
    top: '50%',
    marginTop: -6,
    zIndex: 10,
  },
  stapleLeft: {
    left: -6,
  },
  stapleRight: {
    right: -6,
  },
});

export default StitchedButton;
