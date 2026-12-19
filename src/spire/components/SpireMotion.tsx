/**
 * Starfall Summit (Spire) — Shared Disney-12 × Tactile Tabletop Motion Primitives.
 *
 * Consumes tokens from `src/utils/motion.ts`, animates GPU-only `transform`/`opacity`,
 * gates infinite loops on `useAppActive()` + `!useReducedMotion()` with `cancelAnimation`,
 * and preserves meaning under reduced motion via `STAYS` / `reducedMs`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable, StyleSheet, Text,
  type AccessibilityState, type Insets, type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { SpotlightPortalHost } from '@/spotlight';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  BTN_PRESS, EASE, IDLE_LOOP, MODAL_MOTION, MS, OVERLAP, SCALE, SECONDARY, SHAKE, SPRING, STAGGER, STAYS,
  exitMs, reducedFadeMs, reducedStaggerDelay, seedFromKey, stayDelay, staySequence, stayTiming,
} from '@/utils/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Jest runs synchronous transitions so existing unit assertions stay deterministic. */
export const SPIRE_MOTION_INSTANT =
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

/* 1. Vertical Ascent / Descent Route Transition (`SpireMode.tsx`) */

export type SpireTransitionDir = 'ascend' | 'descend';

const ASCENT_ENTER_Y = 28;
const ASCENT_EXIT_Y = 16;

export interface SpireScreenTransitionControl {
  go: (apply: () => void, dir?: SpireTransitionDir) => void;
  style: StyleProp<ViewStyle>;
  leaving: boolean;
}

export function useSpireScreenTransition({
  instant = SPIRE_MOTION_INSTANT,
  enterOnMount = true,
}: { instant?: boolean; enterOnMount?: boolean } = {}): SpireScreenTransitionControl {
  const reduced = useReducedMotion();
  const animateMount = enterOnMount && !instant;
  const y = useSharedValue(animateMount && !reduced ? ASCENT_ENTER_Y : 0);
  const s = useSharedValue(animateMount && !reduced ? 0.985 : 1);
  const o = useSharedValue(animateMount ? 0 : 1);
  const [leaving, setLeaving] = useState(false);

  const pendingRef = useRef<{ apply: () => void; dir: SpireTransitionDir } | null>(null);
  const exitingRef = useRef(false);
  const aliveRef = useRef(true);
  const exitIdRef = useRef(0);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    aliveRef.current = false;
    clearTimerRef(safetyTimerRef);
    cancelAll(y, s, o);
  }, [y, s, o]);

  const enter = useCallback((dir: SpireTransitionDir) => {
    if (reduced) {
      y.value = 0;
      s.value = 1;
      o.value = 0.2;
      o.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      return;
    }
    const sign = dir === 'ascend' ? 1 : -1;
    y.value = sign * ASCENT_ENTER_Y;
    s.value = 0.985;
    o.value = 0.18;
    y.value = withTiming(0, { duration: MS.screen, easing: EASE.enter });
    s.value = withTiming(1, { duration: MS.screen, easing: EASE.enter });
    o.value = stayTiming(1, { duration: MS.quick, easing: EASE.ui });
  }, [reduced, y, s, o]);

  const mountedRef = useRef(false);
  useEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    if (animateMount) enter('ascend');
  }, [animateMount, enter]);

  const swap = useCallback((id: number) => {
    if (id !== exitIdRef.current || !exitingRef.current) return;
    clearTimerRef(safetyTimerRef);
    exitingRef.current = false;
    const next = pendingRef.current;
    pendingRef.current = null;
    if (!aliveRef.current || !next) return;
    next.apply();
    setLeaving(false);
    enter(next.dir);
  }, [enter]);

  const go = useCallback((apply: () => void, dir: SpireTransitionDir = 'ascend') => {
    if (instant) {
      clearTimerRef(safetyTimerRef);
      apply();
      return;
    }
    pendingRef.current = { apply, dir };
    if (exitingRef.current) return;
    exitingRef.current = true;
    const id = ++exitIdRef.current;
    setLeaving(true);
    const outDur = reduced ? reducedFadeMs(exitMs(MS.quick)) : exitMs(MS.quick);
    if (!reduced) {
      const sign = dir === 'ascend' ? 1 : -1;
      // Exit with ease-in (`EASE.exitSoft`) per Disney #6 Slow In/Slow Out.
      y.value = withTiming(sign * ASCENT_EXIT_Y, { duration: outDur, easing: EASE.exitSoft });
      s.value = withTiming(0.985, { duration: outDur, easing: EASE.exitSoft });
    }
    const driveFromCallback = !SPIRE_MOTION_INSTANT;
    o.value = stayTiming(
      0.15,
      { duration: outDur, easing: EASE.exitSoft },
      driveFromCallback ? (finished) => { 'worklet'; if (finished) runOnJS(swap)(id); } : undefined,
    );
    clearTimerRef(safetyTimerRef);
    if (exitingRef.current && exitIdRef.current === id) {
      safetyTimerRef.current = setTimeout(() => swap(id), outDur + OVERLAP.primaryMs);
    }
  }, [instant, reduced, y, s, o, swap]);

  const style = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }, { scale: s.value }],
  }));

  return { go, style, leaving };
}

/* 2. Staggered Entrance Wrapper */

export const SpireStaggerItem: React.FC<{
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
  const skip = SPIRE_MOTION_INSTANT;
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

export const SpireTactilePressable: React.FC<{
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

export const SpireLightweightBreath: React.FC<{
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
  const running = active && appActive && !reduced && !SPIRE_MOTION_INSTANT;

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
    if (reduced || SPIRE_MOTION_INSTANT) return;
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

export const SpireStatPop: React.FC<{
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
    if (SPIRE_MOTION_INSTANT) return;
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

/* 6. Smooth Ease-Out Count-Up (`tabular-nums`) */

/** Derived from `SHAKE.legMs` (36 ms) — crisp ~28 Hz cadence for readable numeric rolling. */
const COUNT_STEP_MS = SHAKE.legMs;

export const SpireCountUp: React.FC<{
  target: number;
  delayMs?: number;
  ticks?: number;
  animateChanges?: boolean;
  bumpOnFinish?: boolean;
  prefix?: string;
  suffix?: string;
  format?: (n: number) => string;
  style?: StyleProp<TextStyle>;
  testID?: string;
}> = ({
  target, delayMs = 0, ticks = 10, animateChanges = false, bumpOnFinish = true, prefix = '', suffix = '',
  format = n => Math.round(n).toLocaleString('en-US'), style, testID,
}) => {
  const reduced = useReducedMotion();
  const instant = reduced || SPIRE_MOTION_INSTANT || (!animateChanges && target <= 0);
  const safeTicks = Math.max(3, Math.min(18, ticks));
  const [fromVal, setFromVal] = useState(animateChanges ? target : 0);
  const [step, setStep] = useState(instant || animateChanges ? safeTicks : 0);
  const prevTargetRef = useRef(target);
  const bump = useSharedValue(1);
  const op = useSharedValue(instant || animateChanges ? 1 : 0);

  useEffect(() => {
    const prevTarget = prevTargetRef.current;
    prevTargetRef.current = target;
    if (instant || (animateChanges && prevTarget === target)) {
      setFromVal(target);
      setStep(safeTicks);
      op.value = 1;
      return;
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    const totalSteps = animateChanges ? Math.min(safeTicks, 6) : safeTicks;
    const startDelay = animateChanges ? 0 : delayMs;
    const bumpScale = !animateChanges || target >= prevTarget ? SCALE.pop : 0.94;

    setFromVal(animateChanges ? prevTarget : 0);
    setStep(0);
    op.value = animateChanges ? 1 : 0;

    for (let i = 1; i <= totalSteps; i++) {
      const atMs = animateChanges ? i * COUNT_STEP_MS : startDelay + (i - 1) * COUNT_STEP_MS;
      const nextStep = animateChanges ? Math.round((i / totalSteps) * safeTicks) : i;
      timers.push(setTimeout(() => {
        if (!animateChanges && i === 1) op.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
        setStep(nextStep);
      }, atMs));
    }
    if (bumpOnFinish) {
      timers.push(setTimeout(() => {
        bump.value = withSequence(
          withTiming(bumpScale, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }),
          withSpring(1, SPRING.lively),
        );
      }, startDelay + totalSteps * COUNT_STEP_MS));
    }
    return () => timers.forEach(clearTimeout);
  }, [target, delayMs, safeTicks, animateChanges, bumpOnFinish, instant, bump, op]);

  useEffect(() => () => cancelAll(bump, op), [bump, op]);

  const t = safeTicks > 0 ? step / safeTicks : 1;
  const eased = 1 - Math.pow(1 - Math.max(animateChanges ? 0 : 0.14, t), 2.2);
  const shown = step >= safeTicks
    ? target
    : animateChanges
      ? Math.round(fromVal + (target - fromVal) * eased)
      : Math.max(1, Math.round(target * eased));

  const anim = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ scale: bump.value }] }));
  return (
    <Animated.View style={anim}>
      <Text testID={testID} style={[st.tabular, style]}>{prefix}{format(shown)}{suffix}</Text>
    </Animated.View>
  );
};

/* 7. Crossfade Swap */

export const SpireCrossfadeSwap: React.FC<{
  swapKey: string | number;
  minOpacity?: number;
  fast?: boolean;
  instant?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}> = ({ swapKey, minOpacity = 0, fast = false, instant = SPIRE_MOTION_INSTANT, style, testID, children }) => {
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
    const driveFromCallback = !SPIRE_MOTION_INSTANT;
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

/* 8 & 9. Shared Enter/Exit Presence Hook (`SpireModalShell` & `SpireInlineDrawer`) */

interface PresenceCfg {
  enterY: number;
  exitY: number;
  contentEnterY: number;
  contentExitY: number;
  enterOpDur: number;
  contentExitReducedFull?: boolean;
  includeBackdrop?: boolean;
  initVisibleInstant?: boolean;
}

function usePresenceMotion(visible: boolean, cfg: PresenceCfg) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const startOpen = Boolean(cfg.initVisibleInstant && visible && SPIRE_MOTION_INSTANT);
  const backdropOp = useSharedValue(0);
  const shellOp = useSharedValue(startOpen ? 1 : 0);
  const shellY = useSharedValue(startOpen || reduced ? 0 : cfg.enterY);
  const shellScale = useSharedValue(startOpen || reduced ? 1 : MODAL_MOTION.popInFromScale);
  const contentOp = useSharedValue(startOpen ? 1 : 0);
  const contentY = useSharedValue(startOpen || reduced ? 0 : cfg.contentEnterY);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitSeqRef = useRef(0);
  const exitingRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    clearTimerRef(timerRef);
    if (visible) {
      const wasExiting = exitingRef.current;
      exitingRef.current = false;
      exitSeqRef.current += 1;
      setMounted(true);
      cancelAll(backdropOp, shellOp, shellY, shellScale, contentOp, contentY);
      if (SPIRE_MOTION_INSTANT) {
        backdropOp.value = 1;
        shellOp.value = 1;
        shellY.value = 0;
        shellScale.value = 1;
        contentOp.value = 1;
        contentY.value = 0;
        return;
      }
      if (reduced) {
        shellY.value = 0;
        shellScale.value = 1;
        contentY.value = 0;
        const dur = reducedFadeMs(MODAL_MOTION.enterMs);
        if (cfg.includeBackdrop) backdropOp.value = stayTiming(1, { duration: reducedFadeMs(MODAL_MOTION.backdropEnterMs), easing: EASE.ui });
        shellOp.value = stayTiming(1, { duration: dur, easing: EASE.ui });
        contentOp.value = stayTiming(1, { duration: dur, easing: EASE.ui });
        return;
      }
      if (cfg.includeBackdrop) backdropOp.value = stayTiming(1, { duration: MODAL_MOTION.backdropEnterMs, easing: EASE.ui });
      if (!wasExiting) {
        shellY.value = cfg.enterY;
        shellScale.value = MODAL_MOTION.popInFromScale;
        shellOp.value = 0;
        contentOp.value = 0;
      }
      shellY.value = withTiming(0, { duration: MODAL_MOTION.enterMs, easing: EASE.enter });
      shellScale.value = withTiming(1, { duration: MODAL_MOTION.enterMs, easing: EASE.enter });
      shellOp.value = stayTiming(1, { duration: cfg.enterOpDur, easing: EASE.ui });
      const contentLag = wasExiting ? 0 : MODAL_MOTION.contentLagMs;
      if (cfg.contentEnterY !== 0) {
        if (!wasExiting) contentY.value = cfg.contentEnterY;
        const slide = withTiming(0, { duration: MS.quick, easing: EASE.enter });
        contentY.value = contentLag > 0 ? withDelay(contentLag, slide) : slide;
      }
      const fade = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
      contentOp.value = contentLag > 0 ? stayDelay(contentLag, fade) : fade;
      return;
    }

    if (!mounted) return;
    if (SPIRE_MOTION_INSTANT) { exitingRef.current = false; setMounted(false); return; }

    exitingRef.current = true;
    const seq = ++exitSeqRef.current;
    let exitSettled = false;
    const finishExit = (targetSeq: number) => {
      if (exitSettled || !aliveRef.current || targetSeq !== exitSeqRef.current) return;
      exitSettled = true;
      clearTimerRef(timerRef);
      exitingRef.current = false;
      setMounted(false);
    };

    const lead = reduced ? 0 : MODAL_MOTION.exitContentLeadMs;
    const sheetOut = reduced ? reducedFadeMs(MODAL_MOTION.exitMs) : MODAL_MOTION.exitMs;
    const contentOut = reduced
      ? (cfg.contentExitReducedFull ? sheetOut : reducedFadeMs(exitMs(MS.feedback)))
      : exitMs(MS.feedback);
    const backdropOut = reduced ? reducedFadeMs(MODAL_MOTION.backdropExitMs) : MODAL_MOTION.backdropExitMs;
    const driveFromCallback = !SPIRE_MOTION_INSTANT;
    const onExitDone = driveFromCallback
      ? (finished?: boolean) => { 'worklet'; if (finished) runOnJS(finishExit)(seq); }
      : undefined;

    contentOp.value = stayTiming(0, { duration: contentOut, easing: EASE.exitSoft });
    if (!reduced && cfg.contentExitY !== 0) {
      contentY.value = withTiming(cfg.contentExitY, { duration: contentOut, easing: EASE.exitSoft });
    }
    const backdropLongest = Boolean(cfg.includeBackdrop && backdropOut > sheetOut);
    shellOp.value = stayDelay(lead, stayTiming(0, { duration: sheetOut, easing: EASE.exitSoft }, !backdropLongest ? onExitDone : undefined));
    if (!reduced) {
      shellScale.value = withDelay(lead, withTiming(MODAL_MOTION.popOutToScale, { duration: sheetOut, easing: EASE.exitSoft }));
      shellY.value = withDelay(lead, withTiming(cfg.exitY, { duration: sheetOut, easing: EASE.exitSoft }));
    }
    if (cfg.includeBackdrop) {
      backdropOp.value = stayDelay(lead, stayTiming(0, { duration: backdropOut, easing: EASE.exitSoft }, backdropLongest ? onExitDone : undefined));
    }
    if (!exitSettled) {
      timerRef.current = setTimeout(
        () => finishExit(seq),
        lead + (cfg.includeBackdrop ? Math.max(sheetOut, backdropOut) : sheetOut) + OVERLAP.primaryMs,
      );
    }
  }, [
    visible, mounted, reduced, cfg.enterY, cfg.exitY, cfg.contentEnterY, cfg.contentExitY,
    cfg.enterOpDur, cfg.contentExitReducedFull, cfg.includeBackdrop,
    backdropOp, shellOp, shellY, shellScale, contentOp, contentY,
  ]);

  useEffect(() => () => {
    aliveRef.current = false;
    exitSeqRef.current += 1;
    clearTimerRef(timerRef);
    cancelAll(backdropOp, shellOp, shellY, shellScale, contentOp, contentY);
  }, [backdropOp, shellOp, shellY, shellScale, contentOp, contentY]);

  const backdropAnim = useAnimatedStyle(() => ({ opacity: backdropOp.value }));
  const shellAnim = useAnimatedStyle(() => ({
    opacity: shellOp.value,
    transform: [{ translateY: shellY.value }, { scale: shellScale.value }],
  }));
  const useContentY = cfg.contentEnterY !== 0 || cfg.contentExitY !== 0;
  const contentAnim = useAnimatedStyle(() =>
    useContentY ? { opacity: contentOp.value, transform: [{ translateY: contentY.value }] } : { opacity: contentOp.value },
  );

  return { mounted, backdropAnim, shellAnim, contentAnim };
}

export const SpireModalShell: React.FC<{
  visible: boolean;
  onClose: () => void;
  backdropLabel?: string;
  overlayStyle?: StyleProp<ViewStyle>;
  sheetStyle?: StyleProp<ViewStyle>;
  overlayTestID?: string;
  sheetTestID?: string;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({
  visible, onClose, backdropLabel = 'Close modal',
  overlayStyle, sheetStyle, overlayTestID, sheetTestID, header, footer, children,
}) => {
  const { mounted, backdropAnim, shellAnim, contentAnim } = usePresenceMotion(visible, {
    enterY: 28, exitY: 18, contentEnterY: 10, contentExitY: 6,
    enterOpDur: Math.round(MODAL_MOTION.enterMs * 0.75), includeBackdrop: true,
  });
  if (!mounted) return null;

  return (
    <SafeAreaInsetsContext.Consumer>
      {rawInsets => {
        const insets = rawInsets ?? { top: 0, bottom: 0, left: 0, right: 0 };
        return (
          <MotionModal visible={mounted} interactive={visible} transparent onRequestClose={onClose}>
            <Animated.View
              style={[
                st.modalOverlay,
                {
                  paddingTop: Math.max(12, insets.top + 8),
                  paddingBottom: Math.max(12, insets.bottom + 8),
                  paddingLeft: Math.max(12, insets.left + 8),
                  paddingRight: Math.max(12, insets.right + 8),
                },
                overlayStyle,
                backdropAnim,
              ]}
              testID={overlayTestID}
              pointerEvents={visible ? 'auto' : 'none'}
            >
              <Pressable
                style={StyleSheet.absoluteFill}
                disabled={!visible}
                onPress={visible ? onClose : undefined}
                accessibilityRole="button"
                accessibilityLabel={backdropLabel}
              />
              <Animated.View style={[sheetStyle, shellAnim]} testID={sheetTestID}>
                {header}
                <Animated.View style={[st.modalContentWrap, contentAnim]}>{children}</Animated.View>
                {footer}
              </Animated.View>
              <SpotlightPortalHost active={visible} />
            </Animated.View>
          </MotionModal>
        );
      }}
    </SafeAreaInsetsContext.Consumer>
  );
};

export const SpireInlineDrawer: React.FC<{
  visible: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}> = ({ visible, style, testID, children }) => {
  const { mounted, shellAnim, contentAnim } = usePresenceMotion(visible, {
    enterY: -8, exitY: -6, contentEnterY: 0, contentExitY: 0,
    enterOpDur: MS.feedback, contentExitReducedFull: true, initVisibleInstant: true,
  });
  if (!mounted) return null;

  return (
    <Animated.View testID={testID} style={[style, shellAnim]} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={contentAnim}>{children}</Animated.View>
    </Animated.View>
  );
};

const st = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(18,18,18,0.65)', justifyContent: 'center', alignItems: 'center', padding: 12 },
  modalContentWrap: { flexShrink: 1, minHeight: 0 },
});
