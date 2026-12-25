/**
 * What the last floor did for your build: every number that went up, from what it was to what it is. Coins are not here,
 * they count up in the purse first, and then each of these hops and counts in turn. More than six wait behind a tap.
 */
import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { RollingNumber } from '@/components/RollingNumber';
import { TactilePressable } from '@/components/ui';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, GROWTH, MS, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { growthLook } from './growth';
import type { LabGrowth } from './types';

const INK = '#2A1810';
const SHOWN = 6;

const Grown: React.FC<{ growth: LabGrowth; index: number; wide: boolean; play: boolean }> = memo(function Grown({ growth, index, wide, play }) {
  const { label, unit, icon, color, bg } = growthLook(growth.id);
  const textScale = useTextScale();
  const [value, setValue] = useState(play ? growth.from : growth.to);
  const lift = useSharedValue(0);
  const pop = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    const countAt = GROWTH.afterCoinsMs + index * GROWTH.gapMs;
    lift.value = withDelay(countAt, withSequence(withTiming(1, { duration: MS.feedback, easing: EASE.enter }), withSpring(0, SPRING.lively)));
    pop.value = withDelay(countAt + GROWTH.countMs * 0.6, withSequence(withTiming(GROWTH.popTo, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.lively)));
    const t = setTimeout(() => setValue(growth.to), countAt);
    return () => { clearTimeout(t); cancelAnimation(lift); cancelAnimation(pop); };
    // Once, when the Shop opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value * GROWTH.hop }, { scale: 1 + lift.value * 0.18 }] }));
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <View testID={`lab-grew-${growth.id}`} style={[s.item, { flexBasis: wide ? '30%' : '46%' }]} accessible accessibilityLabel={`${label}: ${growth.from}${unit} to ${growth.to}${unit}`}>
      <Animated.View style={[s.icon, { backgroundColor: bg, borderColor: `${color}66` }, iconStyle]}><Icon name={icon} size={20} color={color} noShadow /></Animated.View>
      <View style={s.words}>
        <Text style={[s.label, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>{label}</Text>
        <View style={s.numbers}>
          <RollingNumber value={value} format={n => `${Math.round(n)}${unit}`} durationMs={GROWTH.countMs} style={StyleSheet.flatten([s.value, { fontSize: scaleText(17, textScale) }])} />
          <Animated.View style={[s.up, popStyle]}><Text style={[s.upText, { fontSize: scaleText(12, textScale) }]}>+{growth.to - growth.from}{unit}</Text></Animated.View>
        </View>
      </View>
    </View>
  );
});

export const LabGrowthStrip: React.FC<{ grew: readonly LabGrowth[]; floor: number; play: boolean }> = memo(function LabGrowthStrip({ grew, floor, play }) {
  const textScale = useTextScale();
  const wide = useWindowDimensions().width >= 700;
  const [all, setAll] = useState(false);
  const shown = all ? grew : grew.slice(0, SHOWN);
  return (
    <View style={s.strip} testID="lab-shop-growth">
      <Text style={[s.title, { fontSize: scaleText(14.5, textScale) }]}>You got stronger on floor {floor}</Text>
      <View style={s.items}>
        {shown.map((g, i) => <Grown key={g.id} growth={g} index={i} wide={wide} play={play && i < SHOWN} />)}
      </View>
      {grew.length > SHOWN && !all && (
        <TactilePressable testID="lab-shop-growth-more" onPress={() => setAll(true)} translateY={0} hitSlop={{ top: 8, bottom: 8 }} accessibilityRole="button">
          <Text style={[s.more, { fontSize: scaleText(13, textScale) }]}>And {grew.length - SHOWN} more</Text>
        </TactilePressable>
      )}
    </View>
  );
});

const s = StyleSheet.create({
  strip: { gap: 7, paddingHorizontal: 11, paddingTop: 8, paddingBottom: 10, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 2, borderBottomWidth: 4, borderColor: '#CBB28B' },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  items: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 7, flexGrow: 1, minWidth: 0 },
  icon: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0 },
  label: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5C4A3A' },
  numbers: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  value: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  up: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, backgroundColor: '#15703A' },
  upText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.stickerWhite, fontVariant: ['tabular-nums'] },
  more: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#0F6B62', textDecorationLine: 'underline' },
});
