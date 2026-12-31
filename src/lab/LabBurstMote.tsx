/** The coins, stars and gems thrown out of something that bursts open: a Treasure Chest, the best item of a floor. */
import React, { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { ARC, EASE, MS, sampleJumpArcY } from '@/utils/motion';

export interface BurstMoteSpec {
  id: number;
  dx: number;
  dy: number;
  arcLift: number;
  spinDeg: number;
  delayMs: number;
  size: number;
  kind: 'coin' | 'star' | 'gem';
  color: string;
}

/** Single parabolic coin / gem / sparkle star thrown out of whatever just burst open. */
export const BurstMote: React.FC<{ spec: BurstMoteSpec; active: boolean; reduced: boolean }> = memo(function BurstMote({
  spec,
  active,
  reduced,
}) {
  const prog = useSharedValue(0);
  const op = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(prog);
    cancelAnimation(op);
    if (!active || reduced) {
      prog.value = 0;
      op.value = 0;
      return;
    }
    const dur = MS.hero + 140;
    prog.value = 0;
    op.value = 0;
    prog.value = withDelay(spec.delayMs, withTiming(1, { duration: dur, easing: EASE.enter }));
    op.value = withDelay(
      spec.delayMs,
      withSequence(
        withTiming(1, { duration: 48, easing: EASE.ui }),
        withDelay(dur - 190, withTiming(0, { duration: 142, easing: EASE.exitSoft }))
      )
    );
    return () => {
      cancelAnimation(prog);
      cancelAnimation(op);
    };
  }, [active, reduced, spec.delayMs, prog, op]);

  const animStyle = useAnimatedStyle(() => {
    const t = prog.value;
    const tx = spec.dx * t;
    const ty = spec.dy * t + sampleJumpArcY(t, spec.arcLift, ARC.jumpApexT);
    const rot = `${Math.round(spec.spinDeg * t)}deg`;
    const sc = 0.45 + Math.sin(t * Math.PI) * 0.72;
    return {
      opacity: op.value,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: rot }, { scale: sc }],
    };
  });

  if (reduced) return null;

  return (
    <Animated.View pointerEvents="none" style={[st.moteWrap, animStyle]}>
      {spec.kind === 'coin' ? (
        <View
          style={[
            st.moteCoin,
            {
              width: spec.size,
              height: spec.size,
              borderRadius: spec.size / 2,
              backgroundColor: spec.color,
            },
          ]}
        >
          <View style={st.moteCoinInner} />
        </View>
      ) : spec.kind === 'gem' ? (
        <Svg width={spec.size} height={spec.size} viewBox="0 0 20 20">
          <Path
            d="M10 1 L18 10 L10 19 L2 10 Z"
            fill={spec.color}
            stroke="#2C1E12"
            strokeWidth={1.6}
          />
          <Path d="M10 4 L14 10 L10 15 L6 10 Z" fill="#FFFFFF" fillOpacity={0.42} />
        </Svg>
      ) : (
        <Svg width={spec.size} height={spec.size} viewBox="0 0 20 20">
          <Path
            d="M10 0 L12.8 7.2 L20 10 L12.8 12.8 L10 20 L7.2 12.8 L0 10 L7.2 7.2 Z"
            fill={spec.color}
            stroke="#92400E"
            strokeWidth={1.3}
          />
        </Svg>
      )}
    </Animated.View>
  );
});

const st = StyleSheet.create({
  moteWrap: {
    position: 'absolute',
  },
  moteCoin: {
    borderWidth: 1.6,
    borderColor: '#78350F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moteCoinInner: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#FFFDF7',
    opacity: 0.85,
  },
});
