/**
 * 2-frame chiaroscuro perimeter flash for high-impact fight & evolution beats.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { ScreenFlashStorage, useScreenFlashEnabled } from '@/utils/fxSettingsStorage';
import { ACCESSIBLE, EASE } from '@/utils/motion';
import { fxMs } from './clock';
import { cancelAll } from './fxShared';

export const CHIAROSCURO_FLASH_MS = { darkMs: 16, brightMs: 16, decayMs: 80, totalMs: 112 } as const;

const FLASH_WINDOW_MS = 1000;
let recentFlashStarts: number[] = [];

/** Test helper to clear the WCAG 2.3.1 rolling 1-second flash rate-limiter window. */
export const resetChiaroscuroFlashLimiterForTest = (): void => {
  recentFlashStarts = [];
};

/**
 * WCAG 2.3.1 photosensitivity guardrail: admits at most `ACCESSIBLE.maxFlashesPerSec` (3)
 * flashes in any rolling 1000 ms window across all mounted `ChiaroscuroFlash` instances.
 */
export const claimChiaroscuroFlashSlot = (scheduledAtMs: number): boolean => {
  const cutoff = scheduledAtMs - FLASH_WINDOW_MS;
  recentFlashStarts = recentFlashStarts.filter(ts => ts > cutoff);
  if (recentFlashStarts.length >= ACCESSIBLE.maxFlashesPerSec) return false;
  recentFlashStarts.push(scheduledAtMs);
  return true;
};

export const chiaroscuroDistanceScale = (stageW?: number): number =>
  stageW != null && Number.isFinite(stageW) && stageW > 0 && stageW < 420 ? 0.78 : 1.0;

export interface ChiaroscuroFlashProps {
  trigger: number;
  delayMs?: number;
  enabled?: boolean;
  stageW?: number;
  accentColor?: string;
  testID?: string;
}

export const ChiaroscuroFlash: React.FC<ChiaroscuroFlashProps> = ({
  trigger, delayMs = 0, enabled = true, stageW, accentColor = '#F2C744', testID = 'chiaroscuro-flash',
}) => {
  const reducedMotion = useReducedMotion();
  const flashPref = useScreenFlashEnabled();
  const darkOp = useSharedValue(0);
  const brightOp = useSharedValue(0);
  const allowed = flashPref && ScreenFlashStorage.get() && enabled && !reducedMotion;

  useEffect(() => {
    cancelAll(darkOp, brightOp);
    darkOp.value = 0;
    brightOp.value = 0;
    if (!allowed || trigger <= 0) return;

    const scale = chiaroscuroDistanceScale(stageW);
    const startDelay = fxMs(delayMs);
    if (!claimChiaroscuroFlashSlot(Date.now() + startDelay)) return;
    const darkMs = fxMs(CHIAROSCURO_FLASH_MS.darkMs);
    const brightMs = fxMs(CHIAROSCURO_FLASH_MS.brightMs);
    darkOp.value = withDelay(startDelay, withSequence(withTiming(0.52 * scale, { duration: darkMs, easing: EASE.enter }), withTiming(0, { duration: brightMs, easing: EASE.exitSoft })));
    brightOp.value = withDelay(startDelay + darkMs, withSequence(withTiming(0.36 * scale, { duration: brightMs, easing: EASE.enter }), withTiming(0, { duration: fxMs(CHIAROSCURO_FLASH_MS.decayMs), easing: EASE.exitSoft })));
    return () => cancelAll(darkOp, brightOp);
  }, [trigger, delayMs, allowed, stageW, darkOp, brightOp]);

  const darkStyle = useAnimatedStyle(() => ({ opacity: darkOp.value }));
  const brightStyle = useAnimatedStyle(() => ({ opacity: brightOp.value }));

  if (!allowed) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, st.flashRoot]} testID={testID}>
      <Animated.View pointerEvents="none" testID={`${testID}-dark`} style={[StyleSheet.absoluteFill, st.flashDarkFrame, darkStyle]} />
      <Animated.View pointerEvents="none" testID={`${testID}-bright`} style={[StyleSheet.absoluteFill, st.flashBrightFrame, { borderColor: accentColor }, brightStyle]}>
        <View pointerEvents="none" style={st.flashInnerRim} />
      </Animated.View>
    </View>
  );
};

const st = StyleSheet.create({
  flashRoot: { zIndex: 240, elevation: 240 },
  flashDarkFrame: { borderWidth: 6, borderColor: '#231A14', backgroundColor: 'rgba(35, 26, 20, 0.24)' },
  flashBrightFrame: { borderWidth: 4, borderColor: '#F2C744', backgroundColor: 'transparent' },
  flashInnerRim: { flex: 1, borderWidth: 2, borderColor: '#FBF8F1', backgroundColor: 'transparent' },
});
