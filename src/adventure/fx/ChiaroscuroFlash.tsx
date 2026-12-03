/**
 * 2-frame chiaroscuro perimeter flash for high-impact fight & evolution beats.
 * Gated on `ScreenFlashStorage.get() && enabled && !useReducedMotion()`.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { ScreenFlashStorage, useScreenFlashEnabled } from '@/utils/fxSettingsStorage';
import { EASE } from '@/utils/motion';
import { fxMs } from './clock';

/** 2-frame chiaroscuro contrast flash timings (112 ms total). */
export const CHIAROSCURO_FLASH_MS = {
  darkMs: 16,
  brightMs: 16,
  decayMs: 80,
  totalMs: 112,
} as const;

/** Dial intensity down slightly on compact close-view screens (<420 px). */
export const chiaroscuroDistanceScale = (stageW?: number): number =>
  stageW != null && Number.isFinite(stageW) && stageW > 0 && stageW < 420 ? 0.78 : 1.0;

export interface ChiaroscuroFlashProps {
  /** Changing to a value > 0 fires the 112 ms dark-then-bright contrast flash. */
  trigger: number;
  /** Optional delay before the flash starts (ms, scaled by `fxMs`). */
  delayMs?: number;
  /** Whether fight effects are enabled (default true). */
  enabled?: boolean;
  /** Stage width in px for close-screen intensity scaling. */
  stageW?: number;
  /** Accent rim color for frame 2 (defaults to golden-cream `#FFE84D`). */
  accentColor?: string;
  testID?: string;
}

export const ChiaroscuroFlash: React.FC<ChiaroscuroFlashProps> = ({
  trigger,
  delayMs = 0,
  enabled = true,
  stageW,
  accentColor = '#FFE84D',
  testID = 'chiaroscuro-flash',
}) => {
  const reducedMotion = useReducedMotion();
  const flashPref = useScreenFlashEnabled();
  const darkOp = useSharedValue(0);
  const brightOp = useSharedValue(0);

  const allowed = flashPref && ScreenFlashStorage.get() && enabled && !reducedMotion;

  useEffect(() => {
    if (!allowed) {
      cancelAnimation(darkOp);
      cancelAnimation(brightOp);
      darkOp.value = 0;
      brightOp.value = 0;
      return;
    }
    if (trigger <= 0) return;

    const scale = chiaroscuroDistanceScale(stageW);
    const startDelay = fxMs(delayMs);
    const darkMs = fxMs(CHIAROSCURO_FLASH_MS.darkMs);
    const brightMs = fxMs(CHIAROSCURO_FLASH_MS.brightMs);
    const decayMs = fxMs(CHIAROSCURO_FLASH_MS.decayMs);

    cancelAnimation(darkOp);
    cancelAnimation(brightOp);
    darkOp.value = 0;
    brightOp.value = 0;

    darkOp.value = withDelay(
      startDelay,
      withSequence(
        withTiming(0.52 * scale, { duration: darkMs, easing: EASE.enter }),
        withTiming(0, { duration: brightMs, easing: EASE.exitSoft })
      )
    );

    brightOp.value = withDelay(
      startDelay + darkMs,
      withSequence(
        withTiming(0.36 * scale, { duration: brightMs, easing: EASE.enter }),
        withTiming(0, { duration: decayMs, easing: EASE.exitSoft })
      )
    );

    return () => {
      cancelAnimation(darkOp);
      cancelAnimation(brightOp);
    };
  }, [trigger, delayMs, allowed, stageW, darkOp, brightOp]);

  const darkStyle = useAnimatedStyle(() => ({ opacity: darkOp.value }));
  const brightStyle = useAnimatedStyle(() => ({ opacity: brightOp.value }));

  if (!allowed) return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, st.flashRoot]} testID={testID}>
      <Animated.View pointerEvents="none" testID={`${testID}-dark`} style={[StyleSheet.absoluteFill, st.flashDarkFrame, darkStyle]} />
      <Animated.View
        pointerEvents="none"
        testID={`${testID}-bright`}
        style={[StyleSheet.absoluteFill, st.flashBrightFrame, { borderColor: accentColor }, brightStyle]}
      >
        <View pointerEvents="none" style={st.flashInnerRim} />
      </Animated.View>
    </View>
  );
};

const st = StyleSheet.create({
  flashRoot: { zIndex: 240, elevation: 240 },
  flashDarkFrame: {
    borderWidth: 6,
    borderColor: '#161412',
    backgroundColor: 'rgba(22, 20, 18, 0.22)',
  },
  flashBrightFrame: {
    borderWidth: 4,
    borderColor: '#FFE84D',
    backgroundColor: 'transparent',
  },
  flashInnerRim: {
    flex: 1,
    borderWidth: 2,
    borderColor: '#FFFDF5',
    backgroundColor: 'transparent',
  },
});
