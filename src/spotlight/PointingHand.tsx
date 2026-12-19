/** Animated Storybook Pointing Hand beside interactive `tap-target` spotlight holes (GPU-only). */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { Svg, Circle, Path, Rect } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, OVERLAP, SQUASH_TIER, stayDelay, stayTiming, volumeScale } from '@/utils/motion';
import type { HandDirection } from './types';

interface Props { x: number; y: number; direction: HandDirection; active?: boolean; testID?: string; }

const ROT: Record<HandDirection, string> = { up: '0deg', right: '90deg', down: '180deg', left: '-90deg' };
const HAND_PRESS_DELTA_Y = 1 - SQUASH_TIER.lively.squashY;

/** Seamless 0 -> 0.78 -> 0 ripple opacity envelope: invisible at rest/approach (p=0) and wrap (p=1). */
export const pointingHandRippleOpacity = (p: number): number => {
  'worklet';
  if (p <= 0.001 || p >= 0.999) return 0;
  return Math.sin(Math.PI * Math.pow(p, 0.55)) * 0.78;
};

const PointingHand: React.FC<Props> = ({ x, y, direction, active = true, testID = 'spotlight-pointing-hand' }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = active && appActive && !reducedMotion;

  const enterO = useSharedValue(0);
  const enterS = useSharedValue(reducedMotion ? 1 : 0.85);
  const bob = useSharedValue(0);
  const ripple = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(enterO);
    cancelAnimation(enterS);
    if (reducedMotion) {
      enterS.value = 1;
      enterO.value = stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui });
    } else {
      enterO.value = stayDelay(OVERLAP.tertiaryMs, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
      enterS.value = withDelay(OVERLAP.tertiaryMs, withTiming(1, { duration: MS.quick, easing: EASE.popSoft }));
    }
    return () => {
      cancelAnimation(enterO);
      cancelAnimation(enterS);
    };
  }, [reducedMotion, enterO, enterS]);

  useEffect(() => {
    if (!running) {
      cancelAnimation(bob);
      cancelAnimation(ripple);
      bob.value = reducedMotion || !appActive ? 0 : withTiming(0, { duration: MS.feedback, easing: EASE.exitSoft });
      ripple.value = reducedMotion || !appActive ? 0 : withTiming(0, { duration: MS.feedback, easing: EASE.exitSoft });
      return;
    }
    bob.value = 0;
    bob.value = withRepeat(
      withSequence(withTiming(1, { duration: MS.move, easing: EASE.enter }), withTiming(0, { duration: MS.panel, easing: EASE.drift })),
      -1
    );
    ripple.value = 0;
    ripple.value = withRepeat(
      withSequence(withTiming(0, { duration: MS.move, easing: EASE.linear }), withTiming(1, { duration: MS.panel, easing: EASE.enterSoft })),
      -1
    );
    return () => {
      cancelAnimation(bob);
      cancelAnimation(ripple);
    };
  }, [running, appActive, reducedMotion, bob, ripple]);

  const handStyle = useAnimatedStyle(() => {
    const pressSq = volumeScale(1 - bob.value * HAND_PRESS_DELTA_Y * 0.45, SQUASH_TIER.lively.conserve);
    return {
      opacity: enterO.value,
      transform: [
        { translateY: -8 * bob.value },
        { scaleX: enterS.value * pressSq.scaleX },
        { scaleY: enterS.value * pressSq.scaleY },
      ],
    };
  });
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: pointingHandRippleOpacity(ripple.value) * enterO.value,
    transform: [{ scale: 0.6 + ripple.value * 1.2 }],
  }));

  return (
    <View testID={testID} pointerEvents="none" style={[st.anchor, { left: x, top: y }]}>
      <View style={[st.rotator, { transform: [{ rotate: ROT[direction] }] }]}>
        <Animated.View style={[st.ripple, rippleStyle]} />
        <Animated.View style={handStyle}>
          <Svg width={52} height={52} viewBox="0 0 44 44">
            <Circle cx={22} cy={7} r={5.2} fill={COLORS.actionYellow} opacity={0.42} />
            <Path
              d="M18.5 19.5V8.5C18.5 6.3 20.1 4.8 22 4.8C23.9 4.8 25.5 6.3 25.5 8.5V18.2C26.2 17.5 27.2 17.1 28.2 17.3C29.8 17.6 30.8 18.8 30.8 20.3V20.6C31.5 20.1 32.5 19.9 33.4 20.2C34.9 20.7 35.8 22 35.8 23.6V28.4C35.8 33.2 32.2 36.8 27.3 36.8H19.4C15.8 36.8 13.1 34.8 11.4 31.6L8.4 25.9C7.6 24.4 8.2 22.5 9.7 21.7C11.2 20.9 13 21.4 13.9 22.8L16.2 26.2V20.2C16.2 19.6 17.2 19.2 18.5 19.5Z"
              fill={COLORS.ivoryCard} stroke="#121212" strokeWidth={2.8} strokeLinejoin="round" strokeLinecap="round"
            />
            <Path d="M25.5 18.5V23.2M30.7 20.6V24.5" stroke="#383838" strokeWidth={2.1} strokeLinecap="round" />
            <Rect x={15.5} y={35.2} width={15.5} height={5.8} rx={2.9} fill={COLORS.actionYellow} stroke="#121212" strokeWidth={2.3} />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  anchor: { position: 'absolute', width: 52, height: 52, zIndex: 9998, alignItems: 'center', justifyContent: 'center' },
  rotator: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  ripple: {
    position: 'absolute', top: -3, width: 24, height: 24, borderRadius: 12,
    borderWidth: 2.5, borderColor: COLORS.actionYellow, backgroundColor: 'rgba(255, 222, 0, 0.28)',
  },
});

export default PointingHand;
