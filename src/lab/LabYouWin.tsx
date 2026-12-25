/**
 * "YOU WIN!" over the slow motion of a won fight: two words cut from the same paper as the big number, slammed down one after
 * the other on a paper star, with one line under them that says who fell. Nothing else on that screen is as big.
 */
import React, { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { G, Svg, Text as SvgText } from 'react-native-svg';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING, YOU_WIN, exitMs, stayDelay, staySequence, stayTiming } from '@/utils/motion';
import { LabBigBurst } from './LabBigBurst';

const INK = '#2A1810';
const CAST = 'rgba(42, 24, 16, 0.4)';

/** Hand-set letters: how wide each one is, in letter heights, and how crooked it sits. */
const WIDTH: Record<string, number> = { Y: 0.64, O: 0.76, U: 0.7, W: 0.96, I: 0.34, N: 0.74, '!': 0.36 };
const TILT = [-5, 3, -2, 4] as const;
const LIFT = [0.02, -0.02, 0.015, -0.01] as const;
const wordWidth = (word: string): number => [...word].reduce((w, c) => w + (WIDTH[c] ?? 0.7), 0);

const Word: React.FC<{ word: string; size: number; fill: string; under: string }> = memo(function Word({ word, size, fill, under }) {
  const pad = size * 0.2;
  const base = pad + size * 0.86;
  let x = pad;
  const letters = [...word].map((char, i) => {
    const w = (WIDTH[char] ?? 0.7) * size;
    const at = { char, x: x + w / 2, y: base + LIFT[i % LIFT.length] * size, tilt: TILT[i % TILT.length] };
    x += w;
    return at;
  });
  const layer = (key: string, dx: number, dy: number, stroke: number, paint: string) => (
    <G key={key}>
      {letters.map((l, i) => (
        <SvgText key={i} x={l.x + dx * size} y={l.y + dy * size} fontFamily={DISPLAY_FONT} fontWeight="900" fontSize={size} textAnchor="middle"
          fill={paint} stroke={stroke > 0 ? paint : undefined} strokeWidth={stroke * size} strokeLinejoin="round"
          transform={`rotate(${l.tilt} ${l.x} ${l.y - size * 0.36})`}>{l.char}</SvgText>
      ))}
    </G>
  );
  return (
    <Svg width={x + pad} height={size * 1.02 + pad * 2}>
      {layer('cast', 0.035, 0.075, 0.18, CAST)}
      {layer('rim', 0, 0.02, 0.18, PAPER.stickerWhite)}
      {layer('ink', 0, 0.02, 0.085, INK)}
      {layer('under', 0, 0.036, 0.008, under)}
      {layer('fill', 0, 0, 0, fill)}
    </Svg>
  );
});

/** Dropped from close to the lens, flat on the table, and one bounce. */
const useSlam = (delayMs: number, reduced: boolean) => {
  const scale = useSharedValue(reduced ? 1 : YOU_WIN.from);
  const opacity = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    scale.value = withDelay(delayMs, withSequence(withTiming(YOU_WIN.flat, { duration: YOU_WIN.dropMs, easing: EASE.impact }), withSpring(1, SPRING.lively)));
    opacity.value = withDelay(delayMs, withTiming(1, { duration: YOU_WIN.showMs, easing: EASE.ui }));
    return () => { cancelAnimation(scale); cancelAnimation(opacity); };
  }, [delayMs, reduced, scale, opacity]);
  return useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
};

export interface LabYouWinProps {
  /** One line under it: who fell, or how close it was. */
  line: string;
  stage: { w: number; h: number };
  /** How long it is up, from its first frame to its last. */
  showMs: number;
  /** The second word lands. */
  onSlam?: () => void;
  reduced: boolean;
}

export const LabYouWin: React.FC<LabYouWinProps> = memo(function LabYouWin({ line, stage, showMs, onSlam, reduced }) {
  const stacked = stage.h > stage.w * 1.05;
  const size = Math.round(stacked
    ? Math.min((stage.w * 0.8) / wordWidth('WIN!'), stage.h * 0.19, YOU_WIN.maxSize)
    : Math.min((stage.w * 0.66) / (wordWidth('YOU') + wordWidth('WIN!')), stage.h * 0.36, YOU_WIN.maxSize));
  const burst = size * (stacked ? 3 : 2.5);

  const [second, setSecond] = useState(reduced);
  const all = useSharedValue(reduced ? 0 : 1);
  const push = useSharedValue(1);
  const tag = useSharedValue(reduced ? 1 : 0);
  const onSlamRef = useRef(onSlam);
  onSlamRef.current = onSlam;

  useEffect(() => {
    const outMs = exitMs(MS.move);
    if (reduced) {
      all.value = staySequence(
        stayTiming(1, { duration: MS.feedback, easing: EASE.ui }),
        stayDelay(Math.max(0, showMs - MS.feedback - outMs), stayTiming(0, { duration: outMs, easing: EASE.exitSoft })),
      );
      return;
    }
    // The spikes wind up for their own slam, which has to land with the second word.
    const secondLands = YOU_WIN.gapMs + YOU_WIN.dropMs;
    const timers = [
      setTimeout(() => setSecond(true), Math.max(0, secondLands - YOU_WIN.burstLeadMs)),
      setTimeout(() => onSlamRef.current?.(), secondLands),
    ];
    push.value = withDelay(secondLands, withTiming(YOU_WIN.push, { duration: Math.max(200, showMs - secondLands), easing: EASE.linear }));
    tag.value = withDelay(secondLands + MS.quick, withSpring(1, SPRING.snappy));
    all.value = withDelay(Math.max(0, showMs - outMs), withTiming(0, { duration: outMs, easing: EASE.exitSoft }));
    return () => { timers.forEach(clearTimeout); [all, push, tag].forEach(cancelAnimation); };
    // It plays once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = useSlam(0, reduced);
  const last = useSlam(YOU_WIN.gapMs, reduced);
  const wholeStyle = useAnimatedStyle(() => ({ opacity: all.value, transform: [{ scale: push.value * (reduced ? 1 : 1 + (1 - all.value) * 0.16) }] }));
  const tagStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, tag.value * 2)), transform: [{ translateY: (1 - tag.value) * 14 }, { rotate: '-2deg' }] }));

  return (
    <View pointerEvents="none" style={s.fill} testID="lab-you-win" accessibilityLiveRegion="assertive" accessibilityLabel={`You win! ${line}`}>
      <Animated.View style={[s.whole, wholeStyle]}>
        <View style={[s.words, stacked ? null : s.row]}>
          <View style={[s.star, stacked ? null : { transform: [{ scaleX: YOU_WIN.wideStar }] }]}><LabBigBurst size={burst} heat={0} beat={second ? 1 : 0} final={second} color="#E3342F" added={0.2} reduced={reduced} /></View>
          <Animated.View style={first}><Word word="YOU" size={size} fill="#F5B21A" under="#A35A0B" /></Animated.View>
          <Animated.View style={[stacked ? { marginTop: -size * 0.52 } : { marginLeft: -size * 0.12 }, last]}><Word word="WIN!" size={size} fill="#E3342F" under="#7F1D1D" /></Animated.View>
        </View>
        <Animated.View style={[s.tag, { marginTop: -size * 0.06 }, tagStyle]}>
          <Text style={[s.tagText, { fontSize: Math.max(15, Math.min(24, size * 0.16)) }]} numberOfLines={1} testID="lab-you-win-line">{line}</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
});

const s = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  whole: { alignItems: 'center', justifyContent: 'center' },
  words: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row' },
  star: { position: 'absolute', left: '50%', top: '50%' },
  tag: { paddingHorizontal: 15, paddingVertical: 4, borderRadius: 13, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, backgroundColor: PAPER.stickerWhite },
  tagText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
});
