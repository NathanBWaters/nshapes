/** Small shared UI primitives for Adventure screens (Tactile Tabletop Storybook). */
import React, { useCallback, useEffect } from 'react';
import {
  Platform,
  View,
  Text,
  Pressable,
  StyleSheet,
  type PressableProps,
  type ViewStyle,
  type StyleProp,
  type GestureResponderEvent,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  withDelay,
  cancelAnimation,
} from 'react-native-reanimated';
import Icon, { IconName } from '@/components/Icon';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MODAL_MOTION, MS, SPRING, STAYS, reducedMs } from '@/utils/motion';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import { DARK, INK, TONE } from '../ui/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export { DARK, INK, TONE };

export interface TactilePressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Scale when pressed (defaults to `BTN_PRESS.scale`). */
  pressScale?: number;
  /** Vertical push-down in px when pressed (defaults to `BTN_PRESS.translateY`). */
  translateY?: number;
  /** Opacity fallback when reduced motion is enabled (defaults to `BTN_PRESS.reducedOpacity`). */
  reducedOpacity?: number;
}

const DEFAULT_HIT_SLOP = { top: 4, bottom: 4, left: 4, right: 4 } as const;

/**
 * Interruptible tactile pressable with `BTN_PRESS.scale` + `translateY` compression,
 * `SPRING.snappy` rebound, default `{ top: 4, bottom: 4, left: 4, right: 4 }` hitSlop,
 * reduced-motion opacity fallback, and `cancelAnimation` cleanup.
 */
export const TactilePressable: React.FC<TactilePressableProps> = ({
  children,
  style,
  disabled,
  hitSlop = DEFAULT_HIT_SLOP,
  pressScale = BTN_PRESS.scale,
  translateY = BTN_PRESS.translateY,
  reducedOpacity = BTN_PRESS.reducedOpacity,
  accessibilityRole = 'button',
  onPressIn,
  onPressOut,
  ...rest
}) => {
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  useEffect(() => {
    if (disabled) {
      cancelAnimation(pressed);
      pressed.value = 0;
    }
  }, [disabled, pressed]);

  useEffect(() => () => cancelAnimation(pressed), [pressed]);

  const handlePressIn = useCallback(
    (e: GestureResponderEvent) => {
      onPressIn?.(e);
      if (disabled) return;
      cancelAnimation(pressed);
      pressed.value = withTiming(1, {
        duration: BTN_PRESS.pressInMs,
        easing: EASE.ui,
        ...(reducedMotion ? STAYS : {}),
      });
    },
    [disabled, onPressIn, pressed, reducedMotion]
  );

  const handlePressOut = useCallback(
    (e: GestureResponderEvent) => {
      onPressOut?.(e);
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
    },
    [onPressOut, pressed, reducedMotion]
  );

  const pressStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: 1 - pressed.value * (1 - reducedOpacity),
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    return {
      transform: [
        { translateY: pressed.value * translateY },
        { scale: 1 - pressed.value * (1 - pressScale) },
      ],
    };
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

/**
 * Results screen: earned stars fall into their slots one after another (ResultsMotion.tsx),
 * then the unlock reveals start. `starPopDelayMs` is when star `index` starts to fall,
 * `starLandMs` the frame it hits its slot (its sound and its goal's ✓ belong there),
 * `starsLandedMs` when the last one has settled and had a breath.
 */
export const STAR_FIRST_MS = 180;
export const STAR_GAP_MS = 340;
export const STAR_FALL_MS = MS.screen;
export const starPopDelayMs = (index: number): number => STAR_FIRST_MS + index * STAR_GAP_MS;
export const starLandMs = (index: number): number => starPopDelayMs(index) + STAR_FALL_MS;
export const starsLandedMs = (stars: number): number => (stars > 0 ? starLandMs(stars - 1) + 240 : 600);

export const Btn: React.FC<{
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'dark' | 'ghost';
  icon?: IconName;
  disabled?: boolean;
  style?: ViewStyle;
  small?: boolean;
  stitched?: boolean;
  testID?: string;
}> = ({ label, onPress, variant = 'primary', icon, disabled, style, small, stitched, testID }) => {
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);
  const bg =
    variant === 'primary'
      ? PAPER.gold
      : variant === 'dark'
        ? PAPER.walnut
        : variant === 'ghost'
          ? 'transparent'
          : PAPER.cream;
  const fg = variant === 'dark' ? PAPER.cream : INK;
  const borderColor =
    variant === 'ghost'
      ? 'transparent'
      : variant === 'primary'
        ? PAPER.goldEdge
        : variant === 'dark'
          ? PAPER.ink
          : PAPER.kraftRim;
  const bottomBorderColor =
    variant === 'ghost'
      ? 'transparent'
      : variant === 'primary'
        ? '#9B7012'
        : variant === 'dark'
          ? '#221A14'
          : PAPER.kraftDark;
  const showStitch = stitched ?? variant !== 'ghost';
  const stitchColor =
    variant === 'dark'
      ? PAPER.stitchLight
      : variant === 'primary'
        ? 'rgba(116, 79, 14, 0.48)'
        : PAPER.stitchDark;
  const pushY = small ? BTN_PRESS.smallTranslateY : BTN_PRESS.translateY;

  useEffect(() => {
    if (disabled) {
      cancelAnimation(pressed);
      pressed.value = 0;
    }
  }, [disabled, pressed]);

  useEffect(() => () => cancelAnimation(pressed), [pressed]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    pressed.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reducedMotion ? STAYS : {}),
    });
  }, [disabled, pressed, reducedMotion]);

  const handlePressOut = useCallback(() => {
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

  const pressStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      const baseOpacity = disabled ? 0.45 : 1;
      const targetOpacity = disabled ? 0.45 : BTN_PRESS.reducedOpacity;
      return {
        opacity: baseOpacity + (targetOpacity - baseOpacity) * pressed.value,
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    const scale = 1 - pressed.value * (1 - BTN_PRESS.scale);
    const translateY = pressed.value * pushY;
    return {
      transform: [{ translateY }, { scale }],
    };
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
        !disabled && WEB_POINTER,
        WEB_TAP_CLEAN,
        styles.btn,
        variant !== 'ghost' && PAPER_SHADOW.sm,
        small && styles.btnSmall,
        {
          backgroundColor: bg,
          opacity: disabled ? 0.45 : 1,
          borderColor,
          borderBottomColor: bottomBorderColor,
        },
        style,
        pressStyle,
      ]}
    >
      {variant !== 'ghost' && (
        <View
          pointerEvents="none"
          style={[
            styles.btnTopRim,
            { backgroundColor: variant === 'dark' ? PAPER_RIM.dark : PAPER_RIM.light },
          ]}
        />
      )}
      {showStitch && (
        <View
          pointerEvents="none"
          style={[
            styles.btnStitch,
            small && styles.btnStitchSmall,
            { borderColor: stitchColor },
          ]}
        />
      )}
      {icon && <Icon name={icon} size={small ? 14 : 18} color={fg} />}
      <Text style={[styles.btnText, small && styles.btnTextSmall, { color: fg }]}>{label}</Text>
    </AnimatedPressable>
  );
};

export const StarRow: React.FC<{ stars: number; size?: number; max?: number; animateFrom?: number; color?: string }> = ({ stars, size = 18, max = 3, animateFrom, color = PAPER.gold }) => (
  <View style={{ flexDirection: 'row', gap: 2 }}>
    {Array.from({ length: max }).map((_, i) => (
      <AnimatedStar key={i} filled={i < stars} size={size} delay={animateFrom !== undefined && i >= animateFrom && i < stars ? starPopDelayMs(i - animateFrom) : -1} color={color} />
    ))}
  </View>
);

export const AnimatedStar: React.FC<{ filled: boolean; size: number; delay: number; color: string }> = ({ filled, size, delay, color }) => {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(delay >= 0 && !reducedMotion ? 0.88 : 1);
  const opacity = useSharedValue(delay >= 0 ? 0 : 1);
  useEffect(() => {
    if (delay < 0) {
      scale.value = 1;
      opacity.value = 1;
      return;
    }
    if (reducedMotion) {
      scale.value = 1;
      opacity.value = withDelay(
        delay,
        withTiming(1, { duration: reducedMs(MS.quick), easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
      return;
    }
    scale.value = withDelay(
      delay,
      withSequence(
        withTiming(1.18, { duration: MS.feedback, easing: EASE.ui }),
        withSpring(1.0, SPRING.snappy)
      )
    );
    opacity.value = withDelay(
      delay,
      withTiming(1, { duration: 80, easing: EASE.ui, ...STAYS }),
      STAYS.reduceMotion
    );
  }, [delay, reducedMotion, scale, opacity]);
  useEffect(() => () => { cancelAnimation(scale); cancelAnimation(opacity); }, [scale, opacity]);
  const st = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
  const glyph = { fontSize: size, lineHeight: size * 1.1, width: size * 1.05, textAlign: 'center' as const };
  return (
    <View style={{ width: size * 1.05, height: size * 1.1 }}>
      <Text style={[glyph, StyleSheet.absoluteFillObject, { color: '#DDD0BC' }]}>★</Text>
      {filled && (
        <Animated.Text
          style={[
            glyph,
            StyleSheet.absoluteFillObject,
            {
              color,
              textShadowColor: INK,
              textShadowOffset: { width: 0, height: 1 },
              textShadowRadius: size > 30 ? 2 : 0.75,
            },
            st,
          ]}
        >
          ★
        </Animated.Text>
      )}
    </View>
  );
};

/** Text heart — crisper than the icon set's heart at small sizes. */
export const Heart: React.FC<{ size?: number; filled?: boolean }> = ({ size = 16, filled = true }) => (
  <Text
    style={{
      fontSize: size,
      lineHeight: size * 1.15,
      color: filled ? PAPER.crimson : '#CFC1AE',
      textShadowColor: filled ? 'rgba(54, 41, 32, 0.22)' : 'transparent',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: filled ? 1 : 0,
    }}
  >
    {filled ? '♥' : '♡'}
  </Text>
);

export const CoinPill: React.FC<{ coins: number; style?: ViewStyle; dark?: boolean; compact?: boolean }> = ({ coins, style, dark, compact }) => (
  <View
    style={[
      styles.pill,
      PAPER_SHADOW.sm,
      compact && styles.pillCompact,
      dark && { backgroundColor: PAPER.walnut, borderColor: PAPER.kraftDark },
      style,
    ]}
  >
    {!compact && (
      <View
        pointerEvents="none"
        style={[
          styles.pillStitch,
          { borderColor: dark ? PAPER.stitchLight : PAPER.stitchDark },
        ]}
      />
    )}
    <Icon name="lorc/crown-coin" size={compact ? 13 : 16} color={dark ? PAPER.goldLight : PAPER.goldDark} />
    <Text style={[styles.pillText, compact && styles.pillTextCompact, dark && { color: PAPER.cream }]}>{coins.toLocaleString()}</Text>
  </View>
);

export const Eyebrow: React.FC<{ text: string; color?: string }> = ({ text, color = PAPER.gold }) => (
  <View style={[styles.eyebrow, { backgroundColor: color }]}>
    <Text style={styles.eyebrowText}>{text}</Text>
  </View>
);

/** Gentle bob for "play me next" nodes (reduced-motion & app-active gated, with phase desync). */
export const Bob: React.FC<{
  children: React.ReactNode;
  active?: boolean;
  amount?: number;
  /** Phase offset in radians (`0..2π`) so sibling map/spire nodes never bob in lockstep */
  phase?: number;
  /** Explicit start delay in ms (overrides `phase` when provided) */
  delayMs?: number;
  /** Full cycle duration in ms (default `1200`) */
  periodMs?: number;
}> = ({ children, active = true, amount = 4, phase = 0, delayMs, periodMs = 1200 }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const y = useSharedValue(0);
  const running = active && appActive && !reducedMotion;

  useEffect(() => {
    if (running) {
      const safePeriod = Math.max(320, periodMs);
      const halfMs = Math.round(safePeriod / 2);
      const offsetMs =
        delayMs !== undefined
          ? Math.max(0, Math.round(delayMs))
          : phase !== 0
            ? Math.round(((((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * safePeriod)
            : 0;
      const loop = withRepeat(
        withSequence(
          withTiming(-amount, { duration: halfMs, easing: EASE.drift }),
          withTiming(0, { duration: halfMs, easing: EASE.drift })
        ),
        -1
      );
      y.value = offsetMs > 0 ? withDelay(offsetMs, loop) : loop;
      return () => cancelAnimation(y);
    }
    cancelAnimation(y);
    y.value = 0;
  }, [running, amount, phase, delayMs, periodMs, y]);

  const st = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const webContain = Platform.OS === 'web' ? ({ contain: 'layout style', willChange: 'transform' } as ViewStyle) : undefined;
  return <Animated.View style={[webContain, st]}>{children}</Animated.View>;
};

export type PopInOrigin =
  | 'center'
  | 'top'
  | 'bottom'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

const POP_IN_ORIGIN_META: Record<PopInOrigin, { transformOrigin: string; x: number; y: number }> = {
  center: { transformOrigin: 'center', x: 0, y: 0 },
  top: { transformOrigin: 'top', x: 0, y: -6 },
  bottom: { transformOrigin: 'bottom', x: 0, y: 6 },
  'top-left': { transformOrigin: 'top left', x: -6, y: -6 },
  'top-right': { transformOrigin: 'top right', x: 6, y: -6 },
  'bottom-left': { transformOrigin: 'bottom left', x: -6, y: 6 },
  'bottom-right': { transformOrigin: 'bottom right', x: 6, y: 6 },
};

/**
 * Pop-in wrapper with reduced-motion fade (`STAYS`, zero bounce), optional origin-aware
 * directional arrival (`transformOrigin` + 6px offset), and `visible` exit transition.
 */
export const PopIn: React.FC<{
  children: React.ReactNode;
  delay?: number;
  /** Toggle to `false` to animate out cleanly with `EASE.exitSoft` (`exitMs`). Defaults to `true`. */
  visible?: boolean;
  /** Optional callback fired once the `visible={false}` exit transition finishes. */
  onExited?: () => void;
  /** Anchor edge/corner for origin-aware scale & 6px directional offset. Defaults to `'center'`. */
  origin?: PopInOrigin;
  style?: StyleProp<ViewStyle>;
}> = ({ children, delay = 0, visible = true, onExited, origin = 'center', style }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const originMeta = POP_IN_ORIGIN_META[origin];
  const s = useSharedValue(
    visible ? (!appActive || reducedMotion ? 1 : MODAL_MOTION.popInFromScale) : MODAL_MOTION.popOutToScale
  );
  const o = useSharedValue(!appActive && visible ? 1 : 0);
  const tx = useSharedValue(visible && appActive && !reducedMotion ? originMeta.x : 0);
  const ty = useSharedValue(visible && appActive && !reducedMotion ? originMeta.y : 0);

  useEffect(() => {
    if (!appActive) {
      cancelAnimation(s);
      cancelAnimation(o);
      cancelAnimation(tx);
      cancelAnimation(ty);
      s.value = 1;
      tx.value = 0;
      ty.value = 0;
      o.value = visible ? 1 : 0;
      if (!visible && onExited) onExited();
      return;
    }
    if (visible) {
      if (reducedMotion) {
        s.value = 1;
        tx.value = 0;
        ty.value = 0;
        const dur = reducedMs(MODAL_MOTION.enterMs);
        const fadeIn = withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS });
        o.value = delay > 0 ? withDelay(delay, fadeIn, STAYS.reduceMotion) : fadeIn;
      } else {
        // Short ease-out, no overshoot: panels should appear, not bounce
        const scaleIn = withTiming(1, { duration: MODAL_MOTION.enterMs, easing: EASE.enter });
        const shiftXIn = withTiming(0, { duration: MODAL_MOTION.enterMs, easing: EASE.enter });
        const shiftYIn = withTiming(0, { duration: MODAL_MOTION.enterMs, easing: EASE.enter });
        const fadeIn = withTiming(1, {
          duration: Math.round(MODAL_MOTION.enterMs * 0.78),
          easing: EASE.ui,
        });
        s.value = delay > 0 ? withDelay(delay, scaleIn) : scaleIn;
        tx.value = delay > 0 ? withDelay(delay, shiftXIn) : shiftXIn;
        ty.value = delay > 0 ? withDelay(delay, shiftYIn) : shiftYIn;
        o.value = delay > 0 ? withDelay(delay, fadeIn) : fadeIn;
      }
      return;
    }

    const outDur = reducedMotion ? reducedMs(MODAL_MOTION.exitMs) : MODAL_MOTION.exitMs;
    if (reducedMotion) {
      s.value = 1;
      tx.value = 0;
      ty.value = 0;
      o.value = withTiming(0, { duration: outDur, easing: EASE.exitSoft, ...STAYS });
    } else {
      s.value = withTiming(MODAL_MOTION.popOutToScale, { duration: outDur, easing: EASE.exitSoft });
      tx.value = withTiming(originMeta.x, { duration: outDur, easing: EASE.exitSoft });
      ty.value = withTiming(originMeta.y, { duration: outDur, easing: EASE.exitSoft });
      o.value = withTiming(0, { duration: outDur, easing: EASE.exitSoft });
    }

    if (onExited) {
      const timer = setTimeout(onExited, outDur);
      return () => clearTimeout(timer);
    }
  }, [visible, delay, appActive, reducedMotion, originMeta.x, originMeta.y, onExited, s, o, tx, ty]);

  useEffect(() => () => {
    cancelAnimation(s);
    cancelAnimation(o);
    cancelAnimation(tx);
    cancelAnimation(ty);
  }, [s, o, tx, ty]);

  const st = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: s.value }],
  }));

  const originStyle = ({ transformOrigin: originMeta.transformOrigin } as unknown) as ViewStyle;

  return (
    <Animated.View style={[originStyle, st, style]} pointerEvents={visible ? 'auto' : 'none'}>
      {children}
    </Animated.View>
  );
};

const DIFFICULTY_LABELS = ['Easy', 'Medium', 'Tough', 'Hard', 'Boss'] as const;
const DIFFICULTY_COLORS = ['#16A34A', '#0D9488', '#D97706', '#DC2626', '#7C3AED'] as const;

export const Skulls: React.FC<{ n: number; size?: number }> = ({ n, size = 14 }) => {
  const level = Math.max(1, Math.min(5, Math.round(n || 1)));
  const dotSize = Math.max(7, Math.round(size * 0.58));
  const color = DIFFICULTY_COLORS[level - 1];
  const label = DIFFICULTY_LABELS[level - 1];
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
      accessibilityLabel={`Difficulty: ${label}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        {Array.from({ length: 5 }).map((_, i) => (
          <View
            key={i}
            style={{
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: i < level ? color : '#D9D2C7',
              borderWidth: 1,
              borderColor: i < level ? INK : '#B8AFA4',
            }}
          />
        ))}
      </View>
      <Text style={{ fontSize: Math.max(11, Math.round(size * 0.8)), fontWeight: '800', color: INK }}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  btn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    overflow: 'hidden',
  },
  btnSmall: { paddingVertical: 6, paddingHorizontal: 10, borderBottomWidth: 3 },
  btnTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
  },
  btnStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: Math.max(3, RADIUS.button - 3),
    borderWidth: 1.1,
    borderStyle: 'dashed',
  },
  btnStitchSmall: {
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
  },
  btnText: { fontFamily: DISPLAY_FONT, fontWeight: '800', fontSize: 15, letterSpacing: 1, textTransform: 'uppercase' },
  btnTextSmall: { fontSize: 12 },
  pill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderColor: PAPER.kraftRim,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  pillStitch: {
    position: 'absolute',
    top: 2,
    right: 3,
    bottom: 2,
    left: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  pillCompact: {
    gap: 3,
    borderWidth: 1.5,
    borderBottomWidth: 2,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  pillText: { fontFamily: MONO_FONT, fontWeight: '800', color: INK, fontSize: 14, fontVariant: ['tabular-nums'] },
  pillTextCompact: { fontSize: 11, fontWeight: '900' },
  eyebrow: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
  },
  eyebrowText: { fontFamily: DISPLAY_FONT, fontWeight: '800', fontSize: 11, letterSpacing: 1.5, color: INK, textTransform: 'uppercase' },
});
