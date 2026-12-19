/**
 * Shared hooks, style builders, and micro-primitives for Camp, Armory,
 * Battle Chrome, HUD, and Co-Op UI components.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable, Text, View,
  type GestureResponderEvent, type PressableProps, type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import type { CraftIconName } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { copyToClipboard } from '@/utils/clipboard';
import { COLORS, PAPER_SHADOW } from '@/utils/colors';
import { BTN_PRESS, EASE, MS, SPRING, STAYS } from '@/utils/motion';
import { scaleText } from '@/utils/textSizeStorage';
import { EVOLUTION_CHASSIS } from '../engine/sources';
import { isLiveEvoPermanent, type EvolutionLiveStateVM } from '../ui/evolutionViewModel';
import { TONE } from '../ui/theme';
import type { SynergyAttrId } from '../types';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const isSvgEl = (comp: unknown): boolean =>
  typeof comp === 'function' || typeof comp === 'string' || (typeof comp === 'object' && comp !== null);

export const ROW: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export const ROW_BETWEEN: ViewStyle = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' };
export const CENTER: ViewStyle = { alignItems: 'center', justifyContent: 'center' };
export const FLEX_MIN: ViewStyle = { flex: 1, minWidth: 0 };
export const FILL_LEFT: ViewStyle = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'left center' };
export const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };
export const HIT_SLOP_4 = { top: 4, bottom: 4, left: 4, right: 4 } as const;
export const HIT_SLOP_6 = { top: 6, bottom: 6, left: 6, right: 6 } as const;

export const dashedInset = (inset: number, borderRadius: number, borderColor: string, zIndex?: number): ViewStyle => ({
  position: 'absolute', top: inset, right: inset, bottom: inset, left: inset,
  borderRadius, borderWidth: 1, borderStyle: 'dashed', borderColor,
  ...(zIndex !== undefined ? { zIndex } : {}),
});

export const plateOffsets = (top: number, right: number, bottom: number, left: number, zIndex = 0): ViewStyle => ({
  top, right, bottom, left, zIndex,
});

export const paperPill = (bg: string, borderColor: string, extra?: ViewStyle): ViewStyle => ({
  flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1.5,
  backgroundColor: bg, borderColor, ...extra,
});

export const paperBox = (bg: string, borderColor: string, radius = 10, extra?: ViewStyle): ViewStyle => ({
  backgroundColor: bg, borderRadius: radius, borderWidth: 1.5, borderColor, ...extra,
});

export const paperShadowBox = (bg: string, borderColor: string, radius = 11, extra?: ViewStyle): ViewStyle => ({
  backgroundColor: bg, borderRadius: radius, borderWidth: 1.5, borderBottomWidth: 2.5,
  borderColor, ...PAPER_SHADOW.sm, ...extra,
});

export const scaledLine = (base: number, textScale: number, mult: number): TextStyle => {
  const fontSize = scaleText(base, textScale);
  return { fontSize, lineHeight: Math.round(fontSize * mult) };
};

export const solidSynergyFill = (id: SynergyAttrId, fallback: string): string =>
  id === 'destruction' ? '#E68448' : fallback;

export const solidSynergyBorder = (id: SynergyAttrId, fallback: string): string =>
  id === 'destruction' ? '#CA6B34' : fallback;

export const parryCraftIconFor = (iconName: string): CraftIconName | null =>
  /fire|flame|ember|inferno|burn/i.test(iconName) ? 'flame'
    : /sword|blade|claw|slash|swipe|fang/i.test(iconName) ? 'swords'
    : /shield|guard|aegis/i.test(iconName) ? 'shield'
    : /skull|death/i.test(iconName) ? 'skull'
    : /eye|gaze/i.test(iconName) ? 'eye' : null;

export const coopAvatarMood = (ended: boolean, caged: boolean, combo: number, hearts: number) =>
  ended ? 'idle' as const : caged ? 'defeat' as const : combo >= 3 ? 'streak' as const : hearts <= 1 ? 'urgent' as const : 'idle' as const;

export interface LiveEvoDisplay {
  isPermanent: boolean; isOneShot: boolean; isActive: boolean; isCooldown: boolean; isAlmost: boolean;
  tier: number; ocProg: number; ocTarget: number; ratio: number; secsLeft: number; cdLeft: number;
  badgeText: string; barColor: string; progressLine: string;
}

export function resolveLiveEvoDisplay(live: EvolutionLiveStateVM, variant: 'card' | 'inspector' = 'card'): LiveEvoDisplay {
  const isActive = live.phase === 'active';
  const isCooldown = live.phase === 'cooldown';
  const isPermanent = isLiveEvoPermanent(live);
  const isOneShot = Boolean(live.oneShot) && !isPermanent;
  const isAlmost = live.phase === 'charging' && live.almostReady;
  const tier = Math.max(1, live.ascensionTier ?? (live.triggersThisFight > 0 ? live.triggersThisFight : 1));
  const ocProg = Math.max(0, live.overchargeProgress ?? 0);
  const ocTarget = Math.max(1, live.overchargeTarget ?? live.target);
  const secsLeft = Math.max(0, Math.ceil((isActive ? live.activeRemainingMs : live.cooldownRemainingMs) / 1000));
  const cdLeft = Math.max(1, Math.ceil(live.cooldownRemainingMs / 1000));
  const cdDenom = variant === 'inspector' ? Math.max(1, EVOLUTION_CHASSIS.defaultCooldownMs) : 3000;
  const rawRatio = isActive
    ? isPermanent ? ocProg / ocTarget : isOneShot ? 1 : live.activeRemainingMs / Math.max(1, live.activeDurationMs)
    : isCooldown ? live.cooldownRemainingMs / cdDenom : live.progress / Math.max(1, live.target);
  const ratio = Math.max(0, Math.min(1, rawRatio));
  const badgeText = isActive
    ? isPermanent ? `ACTIVE · Tier ${tier}` : isOneShot ? 'ONE-SHOT ARMED' : `ACTIVE · ${secsLeft}s`
    : isCooldown ? (variant === 'inspector' ? `COOLDOWN · ${cdLeft}s` : `COOLING · ${secsLeft}s`)
    : isAlmost ? `${variant === 'inspector' ? 'ALMOST ·' : 'ALMOST!'} ${live.progress}/${live.target}`
    : `${live.progress}/${live.target}`;
  const barColor = isActive
    ? isPermanent ? (live.almostReady ? '#D97706' : '#7C3AED')
      : isOneShot ? (variant === 'inspector' ? TONE.evoReady : '#D97706')
      : variant === 'inspector' ? TONE.evoReady : (live.activeRemainingMs <= 5000 ? COLORS.impactRed : '#7C3AED')
    : isCooldown ? (variant === 'inspector' ? '#6B7280' : '#94A3B8')
    : isAlmost ? '#D97706' : '#7C3AED';
  const progressLine = isActive && isPermanent
    ? `Next boost (Tier ${tier + 1}): ${live.conditionFull} (${ocProg}/${ocTarget})`
    : variant === 'inspector' ? live.conditionFull : `Trigger: ${live.conditionFull}`;
  return { isPermanent, isOneShot, isActive, isCooldown, isAlmost, tier, ocProg, ocTarget, ratio, secsLeft, cdLeft, badgeText, barColor, progressLine };
}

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

/** Shared rising-edge 1-shot GPU scale pop whenever `value` strictly increases. */
export function useRisingScalePop(
  value: number,
  enabled: boolean,
  opts: { peak?: number; duration?: number; easing?: (typeof EASE)[keyof typeof EASE]; spring?: (typeof SPRING)[keyof typeof SPRING] } = {}
) {
  const { peak = 1.24, duration = MS.feedback, easing = EASE.enter, spring = SPRING.snappy } = opts;
  const prevRef = useRef(value);
  const scale = useSharedValue(1);
  useEffect(() => {
    if (value > prevRef.current && enabled) {
      cancelAnimation(scale);
      scale.value = withSequence(withTiming(peak, { duration, easing }), withSpring(1, spring));
    }
    prevRef.current = value;
  }, [value, enabled, peak, duration, easing, spring, scale]);
  useEffect(() => () => cancelAnimation(scale), [scale]);
  return useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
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

/** Shared clipboard copy helper with auto-clearing flash state and unmount cleanup. */
export function useClipboardFlash<T extends string>(idle: T, resetMs = 2400) {
  const [status, setStatus] = useState<T>(idle);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const flash = useCallback((next: T) => {
    setStatus(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { timerRef.current = null; setStatus(idle); }, resetMs);
  }, [idle, resetMs]);
  const copyAndFlash = useCallback(async (text: string, next: T, onCopied?: () => void) => {
    const ok = await copyToClipboard(text);
    if (ok) { onCopied?.(); flash(next); }
    return ok;
  }, [flash]);
  return { status, setStatus, flash, copyAndFlash };
}

/** Renders tactile `AnimatedPressable` when interactive (tap or long-press), otherwise a plain `View`. */
export const PressOrView: React.FC<
  Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; activeOpacity?: number; children: React.ReactNode }
> = ({ onPress, onLongPress, style, children, activeOpacity: _activeOpacity, delayLongPress, disabled, onPressIn, onPressOut, ...rest }) => {
  const interactive = Boolean(onPress || onLongPress) && !disabled;
  const { handlePressIn, handlePressOut, pressStyle } = usePressFeedback({
    disabled: !interactive,
    pressScale: BTN_PRESS.scale,
    translateY: BTN_PRESS.smallTranslateY,
    onPressIn,
    onPressOut,
  });
  return onPress || onLongPress ? (
    <AnimatedPressable
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      delayLongPress={delayLongPress}
      style={[style, pressStyle]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  ) : (
    <View testID={rest.testID} accessibilityLabel={rest.accessibilityLabel} accessibilityState={rest.accessibilityState} style={style}>
      {children}
    </View>
  );
};
