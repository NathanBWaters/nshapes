/** Small shared UI primitives for Adventure screens (Tactile Tabletop Storybook). */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { CoinIcon, formatCoins } from '@/utils/currency';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { selectionHaptic } from '@/utils/haptics';
import {
  BTN_PRESS, EASE, HOLD, MODAL_MOTION, MS, OVERLAP, SCALE, SPRING,
  exitMs, reducedFadeMs, stayDelay, stayTiming,
} from '@/utils/motion';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import { DARK, INK, TONE } from '../ui/theme';
import { HIT_SLOP_4, ROW, TABULAR, usePressFeedback } from './armoryHudShared';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export { DARK, INK, TONE };

export interface TactilePressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  pressScale?: number;
  translateY?: number;
  reducedOpacity?: number;
}

export const TactilePressable: React.FC<TactilePressableProps> = ({
  children, style, disabled, hitSlop = HIT_SLOP_4, pressScale = BTN_PRESS.scale,
  translateY = BTN_PRESS.translateY, reducedOpacity = BTN_PRESS.reducedOpacity,
  accessibilityRole = 'button', onPressIn, onPressOut, ...rest
}) => {
  const { handlePressIn, handlePressOut, pressStyle } = usePressFeedback({
    disabled, pressScale, translateY, reducedOpacity, onPressIn, onPressOut,
  });
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityState={rest.accessibilityState ?? { disabled: !!disabled }}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[!disabled && WEB_POINTER, WEB_TAP_CLEAN, style, pressStyle]}
    >
      {children}
    </AnimatedPressable>
  );
};

export interface AnimatedDisclosureProps {
  visible: boolean;
  children: React.ReactNode;
  travelY?: number;
  style?: StyleProp<ViewStyle>;
  instant?: boolean;
  testID?: string;
  onExited?: () => void;
}

const DISCLOSURE_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

/**
 * Canonical inline disclosure container: GPU opacity + subtle `translateY` enter (`MS.feedback`,
 * `EASE.enterSoft`) and faster exit (`exitMs(MS.feedback)`, `EASE.exitSoft`), keeping children
 * mounted through exit (zero 0ms pop-out) with `STAYS` reduced-motion crossfades.
 */
export const AnimatedDisclosure: React.FC<AnimatedDisclosureProps> = ({
  visible,
  children,
  travelY = MODAL_MOTION.contentTravelY,
  style,
  instant = DISCLOSURE_INSTANT,
  testID,
  onExited,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const [rendered, setRendered] = useState(visible);

  const startOpen = (instant || !appActive) && visible;
  const o = useSharedValue(startOpen ? 1 : 0);
  const ty = useSharedValue(startOpen || reducedMotion ? 0 : travelY);

  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasVisibleRef = useRef(visible);
  const exitingRef = useRef(false);
  const exitSeqRef = useRef(0);
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;

  useEffect(() => () => {
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    exitSeqRef.current += 1;
    cancelAnimation(o);
    cancelAnimation(ty);
  }, [o, ty]);

  useEffect(() => {
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    if (visible) {
      const wasExiting = exitingRef.current;
      wasVisibleRef.current = true;
      exitingRef.current = false;
      exitSeqRef.current += 1;
      setRendered(true);
      cancelAnimation(o);
      cancelAnimation(ty);

      if (instant || !appActive) {
        o.value = 1;
        ty.value = 0;
        return;
      }

      if (reducedMotion) {
        if (!wasExiting) o.value = 0;
        ty.value = 0;
        o.value = stayTiming(1, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui });
      } else {
        if (!wasExiting) {
          o.value = 0;
          ty.value = travelY;
        }
        o.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
        ty.value = withTiming(0, { duration: MS.feedback, easing: EASE.enterSoft });
      }
      return;
    }

    if (!wasVisibleRef.current && !exitingRef.current) return;
    wasVisibleRef.current = false;
    exitingRef.current = true;
    const seq = ++exitSeqRef.current;

    if (instant || !appActive) {
      exitingRef.current = false;
      o.value = 0;
      ty.value = 0;
      setRendered(false);
      onExitedRef.current?.();
      return;
    }

    let settled = false;
    const finish = (targetSeq: number) => {
      if (settled || targetSeq !== exitSeqRef.current || wasVisibleRef.current) return;
      settled = true;
      if (exitTimerRef.current !== null) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      exitingRef.current = false;
      setRendered(false);
      onExitedRef.current?.();
    };

    const driveFromCallback = !DISCLOSURE_INSTANT;
    const rawOutDur = exitMs(MS.feedback);
    const outDur = reducedMotion ? reducedFadeMs(rawOutDur) : rawOutDur;
    if (reducedMotion) {
      ty.value = 0;
    } else {
      ty.value = withTiming(Math.round(travelY * 0.5), { duration: outDur, easing: EASE.exitSoft });
    }
    o.value = stayTiming(
      0,
      { duration: outDur, easing: EASE.exitSoft },
      driveFromCallback ? (finished) => { 'worklet'; if (finished) runOnJS(finish)(seq); } : undefined
    );
    if (!settled) {
      exitTimerRef.current = setTimeout(() => finish(seq), outDur + OVERLAP.primaryMs);
    }
  }, [visible, travelY, instant, appActive, reducedMotion, o, ty]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: ty.value }],
  }));

  if (!rendered) return null;
  return (
    <Animated.View testID={testID} style={[animStyle, style]} pointerEvents={visible ? 'auto' : 'none'}>
      {children}
    </Animated.View>
  );
};

export const STAR_FIRST_MS = 180;
export const STAR_GAP_MS = 340;
export const STAR_FALL_MS = MS.screen;
export const starPopDelayMs = (index: number): number => STAR_FIRST_MS + index * STAR_GAP_MS;
export const starLandMs = (index: number): number => starPopDelayMs(index) + STAR_FALL_MS;
export const starsLandedMs = (stars: number): number => (stars > 0 ? starLandMs(stars - 1) + 240 : 600);

const BTN_VARIANTS = {
  primary: { bg: PAPER.gold, fg: INK, border: PAPER.goldEdge, bottom: '#9B7012', stitch: 'rgba(116, 79, 14, 0.48)' },
  secondary: { bg: PAPER.cream, fg: INK, border: PAPER.kraftRim, bottom: PAPER.kraftDark, stitch: PAPER.stitchDark },
  dark: { bg: PAPER.walnut, fg: PAPER.cream, border: PAPER.ink, bottom: '#221A14', stitch: PAPER.stitchLight },
  ghost: { bg: 'transparent', fg: INK, border: 'transparent', bottom: 'transparent', stitch: PAPER.stitchDark },
} as const;

export const Btn: React.FC<{
  label: string; onPress: () => void; variant?: keyof typeof BTN_VARIANTS; icon?: IconName;
  disabled?: boolean; style?: ViewStyle; small?: boolean; stitched?: boolean; testID?: string;
}> = ({ label, onPress, variant = 'primary', icon, disabled, style, small, stitched, testID }) => {
  const v = BTN_VARIANTS[variant];
  const showStitch = stitched ?? variant !== 'ghost';
  const { handlePressIn, handlePressOut, pressStyle } = usePressFeedback({
    disabled,
    translateY: small ? BTN_PRESS.smallTranslateY : BTN_PRESS.translateY,
    baseOpacity: disabled ? 0.45 : 1,
    onPressIn: () => { if (!disabled) void selectionHaptic?.(); },
  });
  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      style={[
        !disabled && WEB_POINTER, WEB_TAP_CLEAN, styles.btn, variant !== 'ghost' && PAPER_SHADOW.sm, small && styles.btnSmall,
        { backgroundColor: v.bg, opacity: disabled ? 0.45 : 1, borderColor: v.border, borderBottomColor: v.bottom },
        style, pressStyle,
      ]}
    >
      {variant !== 'ghost' && <View pointerEvents="none" style={[styles.btnTopRim, { backgroundColor: variant === 'dark' ? PAPER_RIM.dark : PAPER_RIM.light }]} />}
      {showStitch && <View pointerEvents="none" style={[styles.btnStitch, small && styles.btnStitchSmall, { borderColor: v.stitch }]} />}
      {icon && <Icon name={icon} size={small ? 14 : 18} color={v.fg} />}
      <Text style={[styles.btnText, small && styles.btnTextSmall, { color: v.fg }]}>{label}</Text>
    </AnimatedPressable>
  );
};

export const StarRow: React.FC<{ stars: number; size?: number; max?: number; animateFrom?: number; color?: string }> = ({
  stars, size = 18, max = 3, animateFrom, color = PAPER.gold,
}) => (
  <View style={{ flexDirection: 'row', gap: 2 }}>
    {Array.from({ length: max }).map((_, i) => (
      <AnimatedStar key={i} filled={i < stars} size={size} delay={animateFrom !== undefined && i >= animateFrom && i < stars ? starPopDelayMs(i - animateFrom) : -1} color={color} />
    ))}
  </View>
);

export const AnimatedStar: React.FC<{ filled: boolean; size: number; delay: number; color: string }> = ({ filled, size, delay, color }) => {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(delay >= 0 && !reducedMotion ? SCALE.starStart : 1);
  const opacity = useSharedValue(delay >= 0 ? 0 : 1);
  useEffect(() => {
    if (delay < 0) { scale.value = 1; opacity.value = 1; return; }
    if (reducedMotion) {
      scale.value = 1;
      opacity.value = stayDelay(delay, stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui }));
      return;
    }
    scale.value = withDelay(delay, withSequence(withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.ui }), withSpring(1.0, SPRING.snappy)));
    opacity.value = stayDelay(delay, stayTiming(1, { duration: HOLD.starFadeMs, easing: EASE.ui }));
  }, [delay, reducedMotion, scale, opacity]);
  useEffect(() => () => { cancelAnimation(scale); cancelAnimation(opacity); }, [scale, opacity]);
  const st = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
  const glyph = { fontSize: size, lineHeight: size * 1.1, width: size * 1.05, textAlign: 'center' as const };
  return (
    <View style={{ width: size * 1.05, height: size * 1.1 }}>
      <Text style={[glyph, StyleSheet.absoluteFillObject, { color: '#DDD0BC' }]}>★</Text>
      {filled && (
        <Animated.Text style={[glyph, StyleSheet.absoluteFillObject, { color, textShadowColor: INK, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: size > 30 ? 2 : 0.75 }, st]}>
          ★
        </Animated.Text>
      )}
    </View>
  );
};

export const Heart: React.FC<{ size?: number; filled?: boolean }> = ({ size = 16, filled = true }) => (
  <Text style={{ fontSize: size, lineHeight: size * 1.15, color: filled ? PAPER.crimson : '#CFC1AE', textShadowColor: filled ? 'rgba(54, 41, 32, 0.22)' : 'transparent', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: filled ? 1 : 0 }}>
    {filled ? '♥' : '♡'}
  </Text>
);

export const CoinPill: React.FC<{ coins: number; style?: ViewStyle; dark?: boolean; compact?: boolean }> = ({ coins, style, dark, compact }) => (
  <View style={[styles.pill, PAPER_SHADOW.sm, compact && styles.pillCompact, dark && { backgroundColor: PAPER.walnut, borderColor: PAPER.kraftDark }, style]}>
    {!compact && <View pointerEvents="none" style={[styles.pillStitch, { borderColor: dark ? PAPER.stitchLight : PAPER.stitchDark }]} />}
    <CoinIcon size={compact ? 14 : 17} />
    <Text style={[styles.pillText, compact && styles.pillTextCompact, dark && { color: PAPER.cream }]}>{formatCoins(coins)}</Text>
  </View>
);

export const Eyebrow: React.FC<{ text: string; color?: string }> = ({ text, color = PAPER.gold }) => (
  <View style={[styles.eyebrow, { backgroundColor: color }]}>
    <Text style={styles.eyebrowText}>{text}</Text>
  </View>
);

/** Gentle bob for "play me next" nodes (reduced-motion & app-active gated, with immediate phase desync). */
export const Bob: React.FC<{
  children: React.ReactNode; active?: boolean; amount?: number; phase?: number; delayMs?: number; periodMs?: number;
}> = ({ children, active = true, amount = 4, phase = 0, delayMs, periodMs = 1200 }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const y = useSharedValue(0);
  const running = active && appActive && !reducedMotion;

  useEffect(() => {
    if (running) {
      const safePeriod = Math.max(320, periodMs);
      const halfMs = Math.max(160, Math.min(360, Math.round(safePeriod / 2)));
      const singleCycle = withSequence(
        withTiming(-amount, { duration: halfMs, easing: EASE.drift }),
        withTiming(0, { duration: halfMs, easing: EASE.drift }),
      );
      const twoCycles = withRepeat(singleCycle, 2);
      if (delayMs !== undefined && delayMs > 0) {
        y.value = 0;
        y.value = withDelay(Math.round(delayMs), twoCycles);
      } else if (phase !== 0) {
        // Start immediately at the phased wave height (zero dead freeze at y=0) and finish
        // the partial lead-in + 1 full cycle (total <= 1.44s, resting cleanly at 0 before
        // calm-idle battery budgets engage at 1.6s).
        const tau = Math.PI * 2;
        const normPhase = ((phase % tau) + tau) % tau;
        const startY = -amount * 0.5 * (1 - Math.cos(normPhase));
        const ascending = normPhase < Math.PI;
        const firstTarget = ascending ? -amount : 0;
        const remainFrac = ascending ? (Math.PI - normPhase) / Math.PI : (tau - normPhase) / Math.PI;
        const firstDur = Math.max(16, Math.round(remainFrac * halfMs));
        y.value = startY;
        const leadIn = ascending
          ? withSequence(
              withTiming(firstTarget, { duration: firstDur, easing: EASE.drift }),
              withTiming(0, { duration: halfMs, easing: EASE.drift }),
            )
          : withTiming(0, { duration: firstDur, easing: EASE.drift });
        y.value = withSequence(leadIn, singleCycle);
      } else {
        y.value = 0;
        y.value = twoCycles;
      }
      return () => cancelAnimation(y);
    }
    cancelAnimation(y);
    y.value = 0;
  }, [running, amount, phase, delayMs, periodMs, y]);

  const st = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const webContain = Platform.OS === 'web' ? ({ contain: 'layout style' } as ViewStyle) : undefined;
  return <Animated.View style={[webContain, st]}>{children}</Animated.View>;
};

export type PopInOrigin = 'center' | 'top' | 'bottom' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const POP_IN_ORIGIN_META: Record<PopInOrigin, { transformOrigin: string; x: number; y: number }> = {
  center: { transformOrigin: 'center', x: 0, y: 0 },
  top: { transformOrigin: 'top', x: 0, y: -6 },
  bottom: { transformOrigin: 'bottom', x: 0, y: 6 },
  'top-left': { transformOrigin: 'top left', x: -6, y: -6 },
  'top-right': { transformOrigin: 'top right', x: 6, y: -6 },
  'bottom-left': { transformOrigin: 'bottom left', x: -6, y: 6 },
  'bottom-right': { transformOrigin: 'bottom right', x: 6, y: 6 },
};

export const PopIn: React.FC<{
  children: React.ReactNode; delay?: number; visible?: boolean;
  onExited?: () => void; origin?: PopInOrigin; style?: StyleProp<ViewStyle>;
}> = ({ children, delay = 0, visible = true, onExited, origin = 'center', style }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const originMeta = POP_IN_ORIGIN_META[origin];
  const s = useSharedValue(visible ? (!appActive || reducedMotion ? 1 : MODAL_MOTION.popInFromScale) : MODAL_MOTION.popOutToScale);
  const o = useSharedValue(!appActive && visible ? 1 : 0);
  const tx = useSharedValue(visible && appActive && !reducedMotion ? originMeta.x : 0);
  const ty = useSharedValue(visible && appActive && !reducedMotion ? originMeta.y : 0);
  const exitSeqRef = useRef(0);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;

  useEffect(() => {
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (!appActive) {
      exitSeqRef.current += 1;
      cancelAnimation(s); cancelAnimation(o); cancelAnimation(tx); cancelAnimation(ty);
      s.value = 1; tx.value = 0; ty.value = 0; o.value = visible ? 1 : 0;
      if (!visible) onExitedRef.current?.();
      return;
    }
    // Collapse stagger delays to 0 under reduced motion (WCAG / Disney accessible-motion).
    const effectiveDelay = reducedMotion ? 0 : delay;
    const maybeDelay = (anim: number, stays = false): number =>
      effectiveDelay > 0 ? (stays ? stayDelay(effectiveDelay, anim) : withDelay(effectiveDelay, anim)) : anim;

    if (visible) {
      exitSeqRef.current += 1;
      if (reducedMotion) {
        s.value = 1; tx.value = 0; ty.value = 0;
        o.value = stayTiming(1, { duration: reducedFadeMs(MODAL_MOTION.enterMs), easing: EASE.ui });
      } else {
        const enterCfg = { duration: MODAL_MOTION.enterMs, easing: EASE.enter };
        s.value = maybeDelay(withTiming(1, enterCfg));
        tx.value = maybeDelay(withTiming(0, enterCfg));
        ty.value = maybeDelay(withTiming(0, enterCfg));
        o.value = maybeDelay(withTiming(1, { duration: Math.round(MODAL_MOTION.enterMs * 0.78), easing: EASE.ui }));
      }
      return;
    }

    const seq = ++exitSeqRef.current;
    const outDur = reducedMotion ? reducedFadeMs(MODAL_MOTION.exitMs) : MODAL_MOTION.exitMs;
    let settled = false;
    const finishExit = (targetSeq: number) => {
      if (settled || targetSeq !== exitSeqRef.current) return;
      settled = true;
      if (exitTimerRef.current !== null) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      onExitedRef.current?.();
    };

    const driveFromCallback = !DISCLOSURE_INSTANT;
    const onExitDone = driveFromCallback
      ? (finished?: boolean) => { 'worklet'; if (finished) runOnJS(finishExit)(seq); }
      : undefined;

    if (reducedMotion) {
      s.value = 1; tx.value = 0; ty.value = 0;
      o.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft }, onExitDone);
    } else {
      const exitCfg = { duration: outDur, easing: EASE.exitSoft };
      s.value = withTiming(MODAL_MOTION.popOutToScale, exitCfg);
      tx.value = withTiming(originMeta.x, exitCfg);
      ty.value = withTiming(originMeta.y, exitCfg);
      o.value = stayTiming(0, exitCfg, onExitDone);
    }

    if (onExitedRef.current && !settled) {
      const fallbackMs = driveFromCallback ? outDur + OVERLAP.primaryMs : outDur;
      exitTimerRef.current = setTimeout(() => finishExit(seq), fallbackMs);
      return () => {
        if (exitTimerRef.current !== null) {
          clearTimeout(exitTimerRef.current);
          exitTimerRef.current = null;
        }
      };
    }
  }, [visible, delay, appActive, reducedMotion, originMeta.x, originMeta.y, s, o, tx, ty]);

  useEffect(() => () => {
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    exitSeqRef.current += 1;
    cancelAnimation(s); cancelAnimation(o); cancelAnimation(tx); cancelAnimation(ty);
  }, [s, o, tx, ty]);
  const st = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: s.value }] }));
  const originStyle = ({ transformOrigin: originMeta.transformOrigin } as unknown) as ViewStyle;
  return <Animated.View style={[originStyle, st, style]} pointerEvents={visible ? 'auto' : 'none'}>{children}</Animated.View>;
};

const DIFFICULTY_LABELS = ['Easy', 'Medium', 'Tough', 'Hard', 'Boss'] as const;
const DIFFICULTY_COLORS = ['#16A34A', '#0D9488', '#D97706', '#DC2626', '#7C3AED'] as const;

export const Skulls: React.FC<{ n: number; size?: number }> = ({ n, size = 14 }) => {
  const level = Math.max(1, Math.min(5, Math.round(n || 1)));
  const dotSize = Math.max(7, Math.round(size * 0.58));
  const color = DIFFICULTY_COLORS[level - 1];
  const label = DIFFICULTY_LABELS[level - 1];
  return (
    <View style={[ROW, { gap: 5 }]} accessibilityLabel={`Difficulty: ${label}`}>
      <View style={[ROW, { gap: 3 }]}>
        {Array.from({ length: 5 }).map((_, i) => (
          <View key={i} style={{ width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: i < level ? color : '#D9D2C7', borderWidth: 1, borderColor: i < level ? INK : '#B8AFA4' }} />
        ))}
      </View>
      <Text style={{ fontSize: Math.max(11, Math.round(size * 0.8)), fontWeight: '800', color: INK }}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  btn: { ...ROW, position: 'relative', justifyContent: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 18, borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 4, overflow: 'hidden' },
  btnSmall: { paddingVertical: 6, paddingHorizontal: 10, borderBottomWidth: 3 },
  btnTopRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 },
  btnStitch: { position: 'absolute', top: 3, right: 3, bottom: 3, left: 3, borderRadius: Math.max(3, RADIUS.button - 3), borderWidth: 1.1, borderStyle: 'dashed' },
  btnStitchSmall: { top: 2, right: 2, bottom: 2, left: 2 },
  btnText: { fontFamily: DISPLAY_FONT, fontWeight: '800', fontSize: 15, letterSpacing: 1, textTransform: 'uppercase' },
  btnTextSmall: { fontSize: 12 },
  pill: { ...ROW, position: 'relative', gap: 5, backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim, borderWidth: 1.5, borderBottomWidth: 2.5, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4 },
  pillStitch: { position: 'absolute', top: 2, right: 3, bottom: 2, left: 3, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed' },
  pillCompact: { gap: 3, borderWidth: 1.5, borderBottomWidth: 2, paddingHorizontal: 7, paddingVertical: 1.5 },
  pillText: { ...TABULAR, fontFamily: MONO_FONT, fontWeight: '800', color: INK, fontSize: 14 },
  pillTextCompact: { fontSize: 11, fontWeight: '900' },
  eyebrow: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5, borderWidth: 1.5, borderColor: PAPER.kraftRim },
  eyebrowText: { fontFamily: DISPLAY_FONT, fontWeight: '800', fontSize: 11, letterSpacing: 1.5, color: INK, textTransform: 'uppercase' },
});
