import React, { useEffect, useRef } from 'react';
import { Text, StyleSheet } from 'react-native';
import Animated, { cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, RADIUS } from '@/utils/colors';
import { EASE, MS, OVERLAP, exitMs, reducedFadeMs, stayTiming, textHoldMs } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

interface NotificationProps {
  message: string; type: 'success' | 'error' | 'info' | 'warning'; onClose: () => void; duration?: number;
}

/** Readable default toast hold derived from word count (Disney #9 Timing: enter + textHoldMs). */
export const defaultNotificationDurationMs = (message: string): number => {
  const words = message.trim().split(/\s+/).filter(Boolean).length;
  return MS.quick + textHoldMs(Math.max(1, words));
};

const Notification: React.FC<NotificationProps> = ({ message, type, onClose, duration }) => {
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(reduced ? 0 : 10);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const effectiveDuration = duration ?? defaultNotificationDurationMs(message);

  useEffect(() => {
    const enterDur = reduced ? reducedFadeMs(MS.quick) : MS.quick;
    const outDur = reduced ? reducedFadeMs(exitMs(MS.quick)) : exitMs(MS.quick);
    let done = false;
    const finish = () => { if (done) return; done = true; onCloseRef.current(); };

    opacity.value = 0; translateY.value = reduced ? 0 : 10;
    opacity.value = stayTiming(1, { duration: enterDur, easing: EASE.ui });
    if (!reduced) translateY.value = withTiming(0, { duration: enterDur, easing: EASE.enter });

    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const timer = setTimeout(() => {
      if (!reduced) translateY.value = withTiming(6, { duration: outDur, easing: EASE.exitSoft });
      opacity.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft }, finished => {
        'worklet';
        if (finished) runOnJS(finish)();
      });
      if (!done) fallbackTimer = setTimeout(finish, outDur + OVERLAP.uiContentMs);
    }, effectiveDuration);

    return () => {
      done = true; clearTimeout(timer);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      cancelAnimation(opacity); cancelAnimation(translateY);
    };
  }, [message, effectiveDuration, reduced, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: translateY.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.container, styles[type] ?? styles.info, animStyle]}
    >
      <Text style={[styles.text, { fontSize: scaleText(13, textScale) }]}>{message}</Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute', bottom: 16, right: 16, paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: RADIUS.button, zIndex: 100, maxWidth: 340, borderWidth: 1, borderColor: COLORS.slateCharcoal,
    shadowColor: COLORS.deepOnyx, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 0.2, shadowRadius: 0, elevation: 4,
  },
  text: { color: COLORS.canvasWhite, fontSize: 13, fontWeight: '700', textAlign: 'center', letterSpacing: 0.2 },
  success: { backgroundColor: COLORS.tealSurface },
  error: { backgroundColor: COLORS.redSurface },
  warning: { backgroundColor: COLORS.orangeSurface },
  info: { backgroundColor: COLORS.slateCharcoal },
});

export default Notification;
