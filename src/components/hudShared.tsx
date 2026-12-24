/**
 * Shared hooks, style builders, and micro-primitives for the fight HUD and
 * co-op UI.
 */
import React,{ useCallback,useEffect } from 'react';
import { Text,type GestureResponderEvent,type StyleProp,type TextStyle,type ViewStyle } from 'react-native';
import Animated,{ cancelAnimation,useAnimatedStyle,useSharedValue,withSpring,withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { BTN_PRESS,EASE,MS,SPRING,STAYS } from '@/utils/motion';

export const ROW: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export const CENTER: ViewStyle = { alignItems: 'center', justifyContent: 'center' };
export const FILL_LEFT: ViewStyle = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'left center' };
export const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };
export const HIT_SLOP_4 = { top: 4, bottom: 4, left: 4, right: 4 } as const;

export const plateOffsets = (top: number, right: number, bottom: number, left: number, zIndex = 0): ViewStyle => ({
  top, right, bottom, left, zIndex,
});

export const paperPill = (bg: string, borderColor: string, extra?: ViewStyle): ViewStyle => ({
  flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1.5,
  backgroundColor: bg, borderColor, ...extra,
});

export const coopAvatarMood = (ended: boolean, caged: boolean, combo: number, hearts: number) =>
  ended ? 'idle' as const : caged ? 'defeat' as const : combo >= 3 ? 'streak' as const : hearts <= 1 ? 'urgent' as const : 'idle' as const;

/** Shared interruptible spring press-feedback hook for tactile buttons & chips. */
export function usePressFeedback(opts: {
  disabled?: boolean | null; pressScale?: number; translateY?: number; reducedOpacity?: number;
  baseOpacity?: number; onPressIn?: ((e: GestureResponderEvent) => void) | null;
  onPressOut?: ((e: GestureResponderEvent) => void) | null; cancelOnPress?: boolean;
}) {
  const {
    disabled, pressScale = BTN_PRESS.scale, translateY = BTN_PRESS.translateY,
    reducedOpacity = BTN_PRESS.reducedOpacity, baseOpacity, onPressIn, onPressOut, cancelOnPress = true,
  } = opts;
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  useEffect(() => { if (disabled) { cancelAnimation(pressed); pressed.value = 0; } }, [disabled, pressed]);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);

  const handlePressIn = useCallback((e: GestureResponderEvent) => {
    onPressIn?.(e);
    if (disabled) return;
    if (cancelOnPress) cancelAnimation(pressed);
    pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reducedMotion ? STAYS : {}) });
  }, [disabled, onPressIn, cancelOnPress, pressed, reducedMotion]);

  const handlePressOut = useCallback((e: GestureResponderEvent) => {
    onPressOut?.(e);
    if (cancelOnPress) cancelAnimation(pressed);
    pressed.value = reducedMotion ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS }) : withSpring(0, SPRING.snappy);
  }, [onPressOut, cancelOnPress, pressed, reducedMotion]);

  const pressStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      if (baseOpacity !== undefined) {
        return { opacity: baseOpacity + ((disabled ? baseOpacity : reducedOpacity) - baseOpacity) * pressed.value, transform: [{ translateY: 0 }, { scale: 1 }] };
      }
      return disabled ? { transform: [{ translateY: 0 }, { scale: 1 }] } : { opacity: 1 - pressed.value * (1 - reducedOpacity), transform: [{ translateY: 0 }, { scale: 1 }] };
    }
    return { transform: [{ translateY: pressed.value * translateY }, { scale: 1 - pressed.value * (1 - pressScale) }] };
  });
  return { handlePressIn, handlePressOut, pressStyle };
}

/** GPU-composited rotating disclosure caret (`0deg` closed -> `180deg` open, `MS.feedback`, `EASE.enterSoft`). */
export const RotatingCaret: React.FC<{
  open: boolean;
  color?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ open, color = COLORS.slateCharcoal, size = 11, style }) => {
  const reducedMotion = useReducedMotion();
  const deg = useSharedValue(open ? 180 : 0);
  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(deg);
      deg.value = open ? 180 : 0;
      return;
    }
    deg.value = withTiming(open ? 180 : 0, { duration: MS.feedback, easing: EASE.enterSoft });
    return () => cancelAnimation(deg);
  }, [open, reducedMotion, deg]);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${deg.value}deg` }] }));
  return (
    <Animated.View style={[CENTER, animStyle, style]} pointerEvents="none">
      <Text style={{ fontSize: size, lineHeight: Math.round(size * 1.15), fontWeight: '900', color }}>▾</Text>
    </Animated.View>
  );
};
