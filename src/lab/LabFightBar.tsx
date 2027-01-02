/**
 * The row along the top of a fight: pause, your build, the clock with the floor under it, and the hint. Four things, each
 * big enough for a thumb. The hint is the one gold button of the fight, and it hops when somebody has been looking for long.
 */
import React, { memo, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { CraftIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import type { useAnchors } from '@/fx/anchors';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { SCENE_CREAM } from './LabPlace';

/** "1:05": everybody reads that as time. */
export const sayClock = (secs: number): string => `${Math.floor(Math.max(0, secs) / 60)}:${String(Math.max(0, secs) % 60).padStart(2, '0')}`;

const HOP_PX = 5;

export interface LabFightBarProps {
  anchors: ReturnType<typeof useAnchors>;
  /** The button's height. */
  size: number;
  /** As narrow as the smallest phone. */
  narrow: boolean;
  secs: number;
  hot: boolean;
  /** The clock stands still, and it is the foe's doing. */
  frozen: boolean;
  floor: number;
  hints: number;
  hintOff: boolean;
  /** An item has locked the hints for now. */
  hintLocked: boolean;
  /** Counts up while somebody could use a hint: at each new number the button hops. 0 is calm. */
  hintCalls: number;
  /** With friends nothing can stop the clock: it is a menu, not a pause. */
  menu: boolean;
  reduced: boolean;
  onPause: () => void;
  onBuild: () => void;
  onHint: () => void;
}

const Clock: React.FC<Pick<LabFightBarProps, 'secs' | 'hot' | 'frozen' | 'floor' | 'size' | 'reduced'>> = ({ secs, hot, frozen, floor, size, reduced }) => {
  const textScale = useTextScale();
  const scale = useSharedValue(1);
  const big = size > 48;
  // The last seconds are felt: one beat each.
  useEffect(() => {
    if (!hot || reduced || secs <= 0) return;
    scale.value = SCALE.pop;
    scale.value = withSpring(1, SPRING.snappy);
    return () => cancelAnimation(scale);
  }, [hot, reduced, scale, secs]);
  const beat = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View testID="lab-clock" style={[s.clock, { height: size, minWidth: big ? 104 : 76 }, hot && s.hot, frozen && s.frozen, beat]} accessible accessibilityLabel={`${secs} seconds left. Floor ${floor}`}>
      <Text maxFontSizeMultiplier={1.15} style={[s.time, { fontSize: scaleText(big ? 27 : 22, textScale), lineHeight: scaleText(big ? 30 : 25, textScale) }, (hot || frozen) && s.light]}>{sayClock(secs)}</Text>
      <Text maxFontSizeMultiplier={1.15} style={[s.floor, { fontSize: scaleText(big ? 13 : 11, textScale), lineHeight: scaleText(big ? 15 : 12.5, textScale) }, (hot || frozen) && s.light]}>Floor {floor}</Text>
    </Animated.View>
  );
};

export const LabFightBar: React.FC<LabFightBarProps> = memo(function LabFightBar({
  anchors, size, narrow, secs, hot, frozen, floor, hints, hintOff, hintLocked, hintCalls, menu, reduced, onPause, onBuild, onHint,
}) {
  const textScale = useTextScale();
  const hop = useSharedValue(0);
  const called = useRef(0);
  useEffect(() => {
    if (hintCalls <= 0) { called.current = 0; return; }
    if (hintCalls === called.current || reduced) return;
    called.current = hintCalls;
    const up = { duration: MS.feedback, easing: EASE.enter };
    hop.value = withSequence(withTiming(1, up), withTiming(0, { duration: MS.feedback, easing: EASE.exitSoft }), withTiming(0.6, up), withSpring(0, SPRING.playful));
    return () => cancelAnimation(hop);
  }, [hintCalls, hop, reduced]);
  const hopStyle = useAnimatedStyle(() => ({ transform: [{ translateY: hop.value * -HOP_PX }, { scale: 1 + hop.value * 0.06 }] }));
  const big = size > 48;
  return (
    <View style={s.row}>
      <View style={s.side}>
        <TactilePressable testID="lab-pause" onPress={onPause} translateY={BTN_PRESS.smallTranslateY} hitSlop={4} style={[s.tile, { width: size, height: size }]} accessibilityRole="button" accessibilityLabel={menu ? 'Menu' : 'Pause'}>
          <View style={menu ? s.lines : s.bars}>{(menu ? [0, 1, 2] : [0, 1]).map(i => <View key={i} style={menu ? s.line : s.barOne} />)}</View>
        </TactilePressable>
        <TactilePressable testID="lab-open-build" onPress={onBuild} translateY={BTN_PRESS.smallTranslateY} hitSlop={4} style={[s.tile, { width: size + 6, height: size }]} accessibilityRole="button" accessibilityLabel="Your build">
          <CraftIcon name="briefcase" size={big ? 27 : 22} />
          <Text maxFontSizeMultiplier={1.1} style={[s.word, { fontSize: scaleText(big ? 13 : 11, textScale) }]} numberOfLines={1}>Build</Text>
        </TactilePressable>
      </View>
      <View ref={anchors.ref('clock')} collapsable={false}><Clock secs={secs} hot={hot} frozen={frozen} floor={floor} size={size} reduced={reduced} /></View>
      <View style={[s.side, s.right]}>
        <Animated.View style={hopStyle}>
          <View ref={anchors.ref('hint')} collapsable={false}>
            <TactilePressable testID="lab-hint-btn" onPress={onHint} disabled={hintOff} translateY={BTN_PRESS.smallTranslateY} hitSlop={4} style={[s.tile, s.hint, { height: size }, narrow && s.hintNarrow, hintOff && s.hintOff]}
              accessibilityRole="button" accessibilityState={{ disabled: hintOff }} accessibilityLabel={hintLocked ? 'Hints are locked for now' : `Hint, ${hints} left`}>
              <CraftIcon name={hintLocked ? 'lock' : 'lightbulb'} size={big ? 27 : 22} />
              <Text maxFontSizeMultiplier={1.1} style={[s.hintWord, { fontSize: scaleText(big ? 19 : 16, textScale) }]} numberOfLines={1}>Hint</Text>
              <View style={s.count}><Text maxFontSizeMultiplier={1.1} style={[s.countText, { fontSize: scaleText(13, textScale) }]}>{hints}</Text></View>
            </TactilePressable>
          </View>
        </Animated.View>
      </View>
    </View>
  );
});

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, zIndex: 3 },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  right: { justifyContent: 'flex-end' },
  tile: { alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: SCENE_CREAM, borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#B98B58' },
  bars: { flexDirection: 'row', gap: 5 },
  barOne: { width: 6, height: 19, borderRadius: 2.5, backgroundColor: INK },
  lines: { gap: 4 },
  line: { width: 21, height: 4, borderRadius: 2, backgroundColor: INK },
  word: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, marginTop: -2 },
  clock: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, borderRadius: 14, backgroundColor: SCENE_CREAM, borderWidth: 1.75, borderColor: '#CBB28B' },
  time: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  floor: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B5744' },
  hot: { backgroundColor: '#B91C1C', borderColor: '#7F1D1D' },
  frozen: { backgroundColor: '#1F6F9F', borderColor: '#134766' },
  light: { color: '#FFFDF7' },
  hint: { flexDirection: 'row', gap: 4, paddingHorizontal: 9, backgroundColor: PAPER.gold, borderColor: '#8A5A0B' },
  hintNarrow: { gap: 2, paddingHorizontal: 5 },
  hintOff: { backgroundColor: '#E7DDD0', borderColor: '#A3917B', opacity: 0.72 },
  hintWord: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  count: { minWidth: 21, height: 21, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: INK },
  countText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', fontVariant: ['tabular-nums'] },
});
