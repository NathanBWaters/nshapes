/** Small shared UI pieces: buttons that press, things that pop in, panels that open. */
import React,{ useEffect,useRef,useState } from 'react';
import { Pressable,Text,type PressableProps,type StyleProp,type ViewStyle } from 'react-native';
import Animated,{ cancelAnimation,runOnJS,useAnimatedStyle,useSharedValue,withDelay,withTiming } from 'react-native-reanimated';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { BTN_PRESS,EASE,MODAL_MOTION,MS,OVERLAP,exitMs,reducedFadeMs,stayDelay,stayTiming } from '@/utils/motion';
import { WEB_POINTER,WEB_TAP_CLEAN } from '@/utils/webStyle';
import { INK } from '@/theme/tones';
import { HIT_SLOP_4,usePressFeedback } from './hudShared';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export { INK };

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

export const Heart: React.FC<{ size?: number; filled?: boolean }> = ({ size = 16, filled = true }) => (
  <Text style={{ fontSize: size, lineHeight: size * 1.15, color: filled ? PAPER.crimson : '#CFC1AE', textShadowColor: filled ? 'rgba(54, 41, 32, 0.22)' : 'transparent', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: filled ? 1 : 0 }}>
    {filled ? '♥' : '♡'}
  </Text>
);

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
