/**
 * Small shared motion pieces.
 *
 * Consumes tokens from `src/utils/motion.ts`, animates GPU-only `transform`/`opacity`,
 * gates infinite loops on `useAppActive()` + `!useReducedMotion()` with `cancelAnimation`,
 * and preserves meaning under reduced motion via `STAYS` / `reducedMs`.
 */
import React,{ useCallback,useEffect,useRef,useState } from 'react';
import { Pressable,type AccessibilityState,type Insets,type StyleProp,type ViewStyle } from 'react-native';
import Animated,{
cancelAnimation,runOnJS,useAnimatedStyle,useSharedValue,withDelay,withRepeat,withSequence,withSpring,withTiming,
type SharedValue,
} from 'react-native-reanimated';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
BTN_PRESS,EASE,IDLE_LOOP,MODAL_MOTION,MS,OVERLAP,SCALE,SECONDARY,SPRING,STAGGER,STAYS,exitMs,reducedFadeMs,
reducedStaggerDelay,seedFromKey,stayDelay,staySequence,stayTiming,
} from '@/utils/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Jest runs synchronous transitions so existing unit assertions stay deterministic. */
export const MOTION_INSTANT =
  typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

const cancelAll = (...svs: SharedValue<number>[]) => {
  for (const sv of svs) cancelAnimation(sv);
};

const clearTimerRef = (ref: React.MutableRefObject<ReturnType<typeof setTimeout> | null>) => {
  if (ref.current !== null) {
    clearTimeout(ref.current);
    ref.current = null;
  }
};

const tUi = (duration: number) => ({ duration, easing: EASE.ui, ...STAYS });

/* 2. Staggered Entrance Wrapper */

export const StaggerItem: React.FC<{
  index: number;
  count?: number;
  baseDelayMs?: number;
  gapMs?: number;
  distance?: number;
  hero?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}> = ({
  index, count = 6, baseDelayMs = 0, gapMs = STAGGER.item,
  distance = 14, hero = false, style, testID, children,
}) => {
  const reduced = useReducedMotion();
  const skip = MOTION_INSTANT;
  const delay = reduced ? 0 : baseDelayMs + reducedStaggerDelay(index, Math.max(count, index + 1), gapMs, false);
  const y = useSharedValue(skip || reduced ? 0 : hero ? distance : Math.round(distance * SECONDARY.travelRatio));
  const s = useSharedValue(skip || reduced ? 1 : hero ? MODAL_MOTION.popInFromScale : 0.985);
  const o = useSharedValue(skip ? 1 : 0);

  useEffect(() => {
    if (skip) return;
    if (reduced) {
      y.value = 0;
      s.value = 1;
      o.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      return;
    }
    const dur = hero ? MS.move : MS.quick;
    const ease = hero ? EASE.enterSoft : EASE.enter;
    const moveAnim = withTiming(0, { duration: dur, easing: ease });
    const scaleAnim = withTiming(1, { duration: dur, easing: ease });
    const fadeAnim = stayTiming(1, { duration: Math.round(dur * 0.72), easing: EASE.ui });
    y.value = delay > 0 ? withDelay(delay, moveAnim) : moveAnim;
    s.value = delay > 0 ? withDelay(delay, scaleAnim) : scaleAnim;
    o.value = delay > 0 ? stayDelay(delay, fadeAnim) : fadeAnim;
  }, [skip, reduced, delay, hero, y, s, o]);

  useEffect(() => () => cancelAll(y, s, o), [y, s, o]);

  const anim = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }, { scale: s.value }],
  }));

  return <Animated.View testID={testID} style={[anim, style]}>{children}</Animated.View>;
};

/* 3. Tactile Tabletop Pressable */

export const SpringPressable: React.FC<{
  onPress?: () => void;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  hitSlop?: Insets;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'tab';
  accessibilityState?: AccessibilityState;
  children: React.ReactNode;
}> = ({
  onPress, disabled = false, small = false, style, hitSlop,
  testID, accessibilityLabel, accessibilityRole = 'button', accessibilityState, children,
}) => {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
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
    pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reduced ? STAYS : {}) });
  }, [disabled, pressed, reduced]);

  const handlePressOut = useCallback(() => {
    pressed.value = reduced ? withTiming(0, tUi(BTN_PRESS.pressInMs)) : withSpring(0, SPRING.snappy);
  }, [pressed, reduced]);

  const pressStyle = useAnimatedStyle(() => {
    if (reduced) {
      const target = disabled ? 1 : BTN_PRESS.reducedOpacity;
      return { opacity: 1 + (target - 1) * pressed.value, transform: [{ translateY: 0 }, { scale: 1 }] };
    }
    return {
      transform: [{ translateY: pressed.value * pushY }, { scale: 1 - pressed.value * (1 - BTN_PRESS.scale) }],
    };
  });

  return (
    <AnimatedPressable
      testID={testID}
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState ?? { disabled }}
      style={[style, pressStyle]}
    >
      {children}
    </AnimatedPressable>
  );
};

/* 4. Zero-Frame-Loop GPU Lightweight Breath Wrapper */

export const SoftBreath: React.FC<{
  keySeed: string;
  size: number;
  active?: boolean;
  subtle?: boolean;
  pulseKey?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ keySeed, size, active = true, subtle = false, pulseKey = 0, style, children }) => {
  const appActive = useAppActive();
  const reduced = useReducedMotion();
  const breath = useSharedValue(0);
  const pulse = useSharedValue(1);
  const running = active && appActive && !reduced && !MOTION_INSTANT;

  useEffect(() => {
    if (!running) {
      cancelAnimation(breath);
      breath.value = 0;
      return;
    }
    const hash = seedFromKey(keySeed);
    const periodMs = IDLE_LOOP.primePeriodsMs[hash % IDLE_LOOP.primePeriodsMs.length];
    const halfMs = Math.round(periodMs / 2);
    // Cap initial phase stagger so portraits begin breathing within 1.4s instead of freezing up to 10+s.
    const initialPhaseMs = hash % Math.min(halfMs, MS.hero * 2);
    breath.value = 0;
    breath.value = withDelay(
      initialPhaseMs,
      withRepeat(withTiming(1, { duration: halfMs, easing: EASE.drift }), -1, true),
    );
    return () => cancelAnimation(breath);
  }, [running, keySeed, breath]);

  const prevPulseRef = useRef(pulseKey);
  useEffect(() => {
    if (pulseKey === prevPulseRef.current) return;
    prevPulseRef.current = pulseKey;
    if (reduced || MOTION_INSTANT) return;
    pulse.value = withSequence(
      withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.popSoft }),
      withSpring(1, SPRING.lively),
    );
  }, [pulseKey, reduced, pulse]);

  useEffect(() => () => cancelAll(breath, pulse), [breath, pulse]);

  const footAnchorY = size * 0.35;
  const amp = subtle ? IDLE_LOOP.uiAmbientScaleMax : IDLE_LOOP.creatureBreathMax * 0.8;
  const anim = useAnimatedStyle(() => {
    const scaleY = (1 + breath.value * amp) * pulse.value;
    const scaleX = (1 / (1 + breath.value * amp)) * pulse.value;
    return { transform: [{ translateY: footAnchorY }, { scaleX }, { scaleY }, { translateY: -footAnchorY }] };
  });

  return <Animated.View style={[anim, style]}>{children}</Animated.View>;
};

/* 5. Header / Counter Stat Pop */

export const StatPop: React.FC<{
  value: number | string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}> = ({ value, style, testID, children }) => {
  const reduced = useReducedMotion();
  const prevRef = useRef(value);
  const scale = useSharedValue(1);
  const ty = useSharedValue(0);
  const op = useSharedValue(1);

  useEffect(() => {
    if (prevRef.current === value) return;
    const prevNum = Number(prevRef.current);
    const nextNum = Number(value);
    const gained = Number.isFinite(prevNum) && Number.isFinite(nextNum) ? nextNum >= prevNum : true;
    prevRef.current = value;
    if (MOTION_INSTANT) return;
    if (reduced) {
      const dur = reducedFadeMs(MS.feedback);
      op.value = staySequence(
        stayTiming(0.68, { duration: dur, easing: EASE.ui }),
        stayTiming(1, { duration: dur, easing: EASE.ui }),
      );
      return;
    }
    scale.value = withSequence(
      withTiming(gained ? SCALE.pop : 0.94, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }),
      withSpring(1, SPRING.lively),
    );
    ty.value = withSequence(
      withTiming(gained ? -3 : 2, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }),
      withSpring(0, SPRING.snappy),
    );
  }, [value, reduced, scale, ty, op]);

  useEffect(() => () => cancelAll(scale, ty, op), [scale, ty, op]);

  const anim = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ translateY: ty.value }, { scale: scale.value }],
  }));

  return <Animated.View testID={testID} style={[anim, style]}>{children}</Animated.View>;
};

/* 7. Crossfade Swap */

export const CrossfadeSwap: React.FC<{
  swapKey: string | number;
  minOpacity?: number;
  fast?: boolean;
  instant?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}> = ({ swapKey, minOpacity = 0, fast = false, instant = MOTION_INSTANT, style, testID, children }) => {
  const reduced = useReducedMotion();
  const [shownKey, setShownKey] = useState(swapKey);
  const [shownChildren, setShownChildren] = useState(children);
  const latestChildrenRef = useRef(children);
  latestChildrenRef.current = children;

  const o = useSharedValue(1);
  const y = useSharedValue(0);
  const s = useSharedValue(1);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swapSeqRef = useRef(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    if (swapKey === shownKey) setShownChildren(children);
  }, [swapKey, shownKey, children]);

  useEffect(() => {
    if (swapKey === shownKey) {
      if (timerRef.current !== null) {
        clearTimerRef(timerRef);
        swapSeqRef.current += 1;
        const dur = reduced ? reducedFadeMs(MS.quick) : MS.quick;
        y.value = withTiming(0, { duration: dur, easing: EASE.enter });
        s.value = withTiming(1, { duration: dur, easing: EASE.enter });
        o.value = stayTiming(1, { duration: Math.round(dur * 0.8), easing: EASE.ui });
      }
      return;
    }
    clearTimerRef(timerRef);
    const seq = ++swapSeqRef.current;
    if (instant) {
      setShownKey(swapKey);
      setShownChildren(latestChildrenRef.current);
      o.value = 1;
      y.value = 0;
      s.value = 1;
      return;
    }

    const baseOut = fast ? exitMs(MS.feedback) : exitMs(MS.quick);
    const outDur = reduced ? reducedFadeMs(baseOut) : baseOut;
    const inDur = reduced ? reducedFadeMs(MS.quick) : MS.quick;
    let swapSettled = false;
    const commitSwap = (targetSeq: number) => {
      if (swapSettled || !aliveRef.current || targetSeq !== swapSeqRef.current) return;
      swapSettled = true;
      clearTimerRef(timerRef);
      setShownKey(swapKey);
      setShownChildren(latestChildrenRef.current);
      if (reduced) {
        y.value = 0;
        s.value = 1;
        o.value = stayTiming(1, { duration: inDur, easing: EASE.ui });
      } else {
        y.value = fast ? 8 : 12;
        s.value = fast ? 0.985 : 0.97;
        y.value = withTiming(0, { duration: inDur, easing: EASE.enter });
        s.value = withTiming(1, { duration: inDur, easing: EASE.enter });
        o.value = stayTiming(1, { duration: Math.round(inDur * 0.8), easing: EASE.ui });
      }
    };

    if (!reduced) {
      // Exit with ease-in (`EASE.exitSoft`) per Disney #6 Slow In/Slow Out.
      y.value = withTiming(fast ? -7 : -10, { duration: outDur, easing: EASE.exitSoft });
      s.value = withTiming(fast ? 0.985 : 0.97, { duration: outDur, easing: EASE.exitSoft });
    }
    const driveFromCallback = !MOTION_INSTANT;
    o.value = stayTiming(
      Math.max(0, Math.min(0.45, minOpacity)),
      { duration: outDur, easing: EASE.exitSoft },
      driveFromCallback ? (finished) => { 'worklet'; if (finished) runOnJS(commitSwap)(seq); } : undefined,
    );

    if (!swapSettled) {
      timerRef.current = setTimeout(() => commitSwap(seq), outDur + OVERLAP.primaryMs);
    }
  }, [swapKey, shownKey, reduced, fast, instant, minOpacity, o, y, s]);

  useEffect(() => () => {
    aliveRef.current = false;
    swapSeqRef.current += 1;
    clearTimerRef(timerRef);
    cancelAll(o, y, s);
  }, [o, y, s]);

  const anim = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }, { scale: s.value }],
  }));

  return <Animated.View testID={testID} style={[anim, style]}>{swapKey === shownKey || instant ? children : shownChildren}</Animated.View>;
};
