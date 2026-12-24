import React,{ useEffect } from 'react';
import { Platform,View,type StyleProp,type ViewStyle } from 'react-native';
import Animated,{ cancelAnimation,useAnimatedStyle,useSharedValue,withSequence,withTiming } from 'react-native-reanimated';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE,IDLE_LOOP,seedFromKey,volumeScale } from '@/utils/motion';

/** Zero-frame-loop GPU-only breathing wrapper anchored at foot contact (`size * 0.35`). */
export const LivingBreath: React.FC<{
  children: React.ReactNode;
  seedKey: string;
  size: number;
  active?: boolean;
  amplitude?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ children, seedKey, size, active = true, amplitude = 0.032, style }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const breath = useSharedValue(0);
  const running = active && appActive && !reducedMotion;

  useEffect(() => {
    if (!running) { cancelAnimation(breath); breath.value = 0; return; }
    const seed = seedFromKey(seedKey);
    const halfMs = Math.round(380 + (seed % 5) * 35);
    const goingUp = ((seed >>> 16) & 1) === 0;
    const peak = goingUp ? 1 : -0.5;

    breath.value = 0;
    // One warm greeting breath on entry (~1.2s), then settles cleanly to neutral (0 idle RAFs)
    breath.value = withSequence(
      withTiming(peak, { duration: halfMs, easing: EASE.drift }),
      withTiming(goingUp ? -0.35 : 0.7, { duration: halfMs, easing: EASE.drift }),
      withTiming(0, { duration: halfMs, easing: EASE.enterSoft }),
    );
    return () => cancelAnimation(breath);
  }, [running, seedKey, breath]);

  const footAnchorY = size * 0.35;
  const clampedAmp = Math.min(IDLE_LOOP.creatureBreathMax, Math.max(0.01, amplitude));
  const chestLiftPx = Math.min(2.2, size * 0.032);

  const animStyle = useAnimatedStyle(() => {
    const b = breath.value;
    const scaleY = 1 + b * clampedAmp;
    const vol = volumeScale(scaleY, 0.85);
    return {
      transform: [
        { translateY: footAnchorY - b * chestLiftPx },
        { scaleX: vol.scaleX },
        { scaleY: vol.scaleY },
        { translateY: -footAnchorY },
      ],
    };
  });

  const webContain = Platform.OS === 'web' ? ({ contain: 'layout style' } as ViewStyle) : undefined;
  return (
    <View style={[webContain, style]}>
      <Animated.View style={animStyle}>{children}</Animated.View>
    </View>
  );
};
