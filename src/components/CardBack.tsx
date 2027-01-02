/**
 * The back of a card. While the clock stands still every card lies face down, so a break is a break and never a free look
 * at the board. It turns over as the clock stops, and back as it starts again.
 */
import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { CraftIcon } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, RADIUS } from '@/utils/colors';
import { EASE, MS, exitMs, stayTiming } from '@/utils/motion';
import { useCardCell } from './cardCell';

const EDGE_ON = 0.04;

export const CardBack: React.FC<{ down: boolean }> = memo(function CardBack({ down }) {
  const reduced = useReducedMotion();
  const cell = useCardCell();
  const [here, setHere] = useState(down);
  if (down && !here) setHere(true);
  const turned = useSharedValue(0);
  useEffect(() => {
    if (!here) return;
    turned.value = stayTiming(down ? 1 : 0, { duration: down ? MS.feedback : exitMs(MS.feedback), easing: down ? EASE.enter : EASE.exitSoft });
    if (down) return () => cancelAnimation(turned);
    const t = setTimeout(() => setHere(false), exitMs(MS.feedback));
    return () => { clearTimeout(t); cancelAnimation(turned); };
  }, [down, here, turned]);
  const look = useAnimatedStyle(() => (reduced ? { opacity: turned.value } : { opacity: turned.value > 0.01 ? 1 : 0, transform: [{ scaleX: EDGE_ON + turned.value * (1 - EDGE_ON) }] }));
  if (!here) return null;
  return (
    <Animated.View pointerEvents="none" testID="card-back" style={[s.back, look]}>
      <View style={s.field}><CraftIcon name="mountain-comet" size={Math.round(Math.min(64, (cell ? Math.min(cell.w, cell.h) : 90) * 0.46))} /></View>
    </Animated.View>
  );
});

const s = StyleSheet.create({
  // A picked card is a little bigger than its place: the back covers that one too.
  back: { position: 'absolute', left: -3, right: -3, top: -4, bottom: -4, zIndex: 9, padding: 8, borderRadius: RADIUS.module + 2, backgroundColor: PAPER.cream },
  field: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.module - 4, backgroundColor: PAPER.teal },
});
