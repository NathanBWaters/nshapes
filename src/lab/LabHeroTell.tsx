/**
 * The sign beside a hero whose habit is about time: a ring that empties (the fox is quick) or fills (the sloth waits), or
 * which of three Matches comes next (the hare). It turns gold and hops when a Match made now is a good one. What the other
 * heroes do stays the same all fight long, so it is one tap away, on the hero.
 */
import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { CraftIcon } from '@/components/papercraft';
import { INK } from '@/components/ui';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import type { HeroTell } from './heroRules';

const BOX = 32;
const R = 13;
const AROUND = 2 * Math.PI * R;

export const LabHeroTell: React.FC<{ tell: HeroTell; reduced: boolean }> = memo(function LabHeroTell({ tell, reduced }) {
  const good = tell.good;
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!good || reduced) {
      cancelAnimation(scale);
      scale.value = 1;
      return;
    }
    scale.value = withSequence(
      withTiming(SCALE.reward, { duration: Math.round(MS.feedback * 0.6), easing: EASE.enter }),
      withSpring(1, SPRING.snappy)
    );
    return () => cancelAnimation(scale);
  }, [good, reduced, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const share = tell.kind === 'ring' ? tell.share : tell.next / tell.of;
  return (
    <Animated.View testID="lab-hero-tell" accessible accessibilityLabel={tell.says} style={[s.box, pop]}>
      <Svg width={BOX} height={BOX} viewBox={`0 0 ${BOX} ${BOX}`} style={StyleSheet.absoluteFill}>
        <Circle cx={BOX / 2} cy={BOX / 2} r={BOX / 2 - 0.5} fill={INK} />
        <Circle cx={BOX / 2} cy={BOX / 2} r={R - 2} fill={good ? PAPER.gold : '#FFFDF7'} />
        <Circle
          cx={BOX / 2}
          cy={BOX / 2}
          r={R}
          fill="none"
          stroke={good ? '#FFE08A' : '#8FD3E8'}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={`${AROUND * share} ${AROUND}`}
          transform={`rotate(-90 ${BOX / 2} ${BOX / 2})`}
          opacity={share > 0.01 ? 1 : 0}
        />
      </Svg>
      {tell.kind === 'beats' ? (
        <Text style={s.count}>{tell.next}</Text>
      ) : (
        <View style={!good && s.dim}>
          <CraftIcon name={good ? 'fist' : 'stopwatch'} size={15} />
        </View>
      )}
    </Animated.View>
  );
});

const s = StyleSheet.create({
  box: { width: BOX, height: BOX, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.75 },
  count: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 15, lineHeight: 18, color: INK },
});
