/**
 * A Treasure Chest found in a fight. It hops out from behind its card, is held up for a moment, and jumps over to your hero,
 * where it stands until the foe is beaten (`LabChestCarried`). The fight never stops for it: it is opened before the Shop.
 */
import React, { memo, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { CraftIcon } from '@/components/papercraft';
import type { Rect } from '@/fx/types';
import { CHEST_FLY, EASE, MS, SPRING, STAYS, sampleJumpArcY } from '@/utils/motion';

const ART = 96;

export const LabChestFlight: React.FC<{ from: Rect; to: Rect; onLand: () => void }> = memo(function LabChestFlight({ from, to, onLand }) {
  const pop = useSharedValue<number>(CHEST_FLY.from);
  const fly = useSharedValue(0);
  const onLandRef = useRef(onLand);
  onLandRef.current = onLand;
  useEffect(() => {
    pop.value = withSequence(withTiming(CHEST_FLY.popTo, { duration: CHEST_FLY.popMs, easing: EASE.enter }), withSpring(1, SPRING.snappy));
    fly.value = withDelay(CHEST_FLY.popMs + CHEST_FLY.holdMs, withTiming(1, { duration: CHEST_FLY.flyMs, easing: EASE.move }));
    const t = setTimeout(() => onLandRef.current(), CHEST_FLY.popMs + CHEST_FLY.holdMs + CHEST_FLY.flyMs);
    return () => { clearTimeout(t); cancelAnimation(pop); cancelAnimation(fly); };
  }, [pop, fly]);
  const x0 = from.x + from.w / 2, y0 = from.y + from.h / 2;
  const dx = to.x + to.w / 2 - x0, dy = to.y + to.h / 2 - y0;
  const endScale = to.w / ART;
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.value * 1.6),
    transform: [
      { translateX: dx * fly.value },
      { translateY: dy * fly.value + sampleJumpArcY(fly.value, CHEST_FLY.lift) },
      { rotate: `${Math.sin(fly.value * Math.PI) * (dx < 0 ? -CHEST_FLY.leanDeg : CHEST_FLY.leanDeg)}deg` },
      { scale: pop.value * (1 + (endScale - 1) * fly.value) },
    ],
  }));
  return (
    <Animated.View pointerEvents="none" testID="lab-chest-flight" style={[s.flight, { left: x0 - ART / 2, top: y0 - ART / 2 }, style]}>
      <CraftIcon name="chest" size={ART} />
    </Animated.View>
  );
});

/** The chest at your hero's feet. It lands with a squash. */
export const LabChestCarried: React.FC<{ size: number; reduced: boolean }> = memo(function LabChestCarried({ size, reduced }) {
  const flat = useSharedValue(reduced ? 0 : 1);
  const opacity = useSharedValue(reduced ? 0 : 1);
  useEffect(() => {
    if (reduced) opacity.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
    else flat.value = withSpring(0, SPRING.playful);
    return () => { cancelAnimation(flat); cancelAnimation(opacity); };
  }, [reduced, flat, opacity]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: flat.value * size * 0.14 }, { scaleX: 1 + flat.value * 0.3 }, { scaleY: 1 - flat.value * 0.3 }],
  }));
  return (
    <View accessible accessibilityLabel="A Treasure Chest. Open it when you win" testID="lab-chest-carried">
      <Animated.View style={style}><CraftIcon name="chest" size={size} /></Animated.View>
    </View>
  );
});

const s = StyleSheet.create({ flight: { position: 'absolute', width: ART, height: ART } });
