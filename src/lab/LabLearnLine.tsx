/**
 * The two places a real fight talks about the rule, alone and with friends: the line over the board while somebody is
 * still learning (`LabLearnLine`), and, for everybody, why the last pick was not a Set (`LabMissNote`), said beside the
 * hero. Nothing of it ever moves the board.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { INK, TactilePressable } from '@/components/ui';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING, exitMs, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName } from '@/types';
import { LabSetCheck, SetVerdictIcon } from './LabSetCheck';
import { livePick, useLivePick } from './livePick';
import { useMissSheetOn } from './missSheet';
import { checkSet, sayMiss } from './setCheck';

/** How long the reason for a miss stays, if nobody picks another card. */
const MISS_MS = 5200;
/** How long a Set keeps its ticks. */
const SET_MS = 1500;

/** Takes the place of the line it is given while a learner picks, and until a Set has shown its ticks. */
export const LabLearnLine: React.FC<{
  traits: readonly AttributeName[]; on: boolean; reduced: boolean; narrow: boolean; children: React.ReactNode;
  /** It has no place of its own and lies over the scene. */
  floating?: boolean;
}> = ({ traits, on, reduced, narrow, children, floating = false }) => {
  const { cards, judged } = useLivePick();
  useEffect(() => {
    if (!judged) return;
    const t = setTimeout(() => livePick.forget(judged.at), judged.isSet ? SET_MS : MISS_MS);
    return () => clearTimeout(t);
  }, [judged]);
  const shown = cards.length ? cards : judged?.isSet ? judged.cards : null;
  if (!on || !shown) return children;
  return <View style={floating ? s.floating : s.line}><LabSetCheck testID="lab-learn-check" look="strip" lines={checkSet(shown, traits)} needs reduced={reduced} narrow={narrow} words={traits.length <= 2} /></View>;
};

/** "2 orange and 1 blue. Not a Set": beside your hero, over the hearts it cost. */
export const LabMissNote: React.FC<{ traits: readonly AttributeName[]; reduced: boolean; narrow: boolean }> = ({ traits, reduced, narrow }) => {
  const { cards, judged } = useLivePick();
  // The sheet says it better, for whoever still has it (`LabMissSheet`).
  const sheet = useMissSheetOn();
  const missed = !sheet && judged && !judged.isSet && !cards.length ? judged : null;
  // It stays a moment longer than its reason, to leave instead of blinking out.
  const [held, setHeld] = useState(missed);
  if (missed && held !== missed) setHeld(missed);
  const leaving = !missed && held !== null;
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setHeld(null), exitMs(MS.feedback));
    return () => clearTimeout(t);
  }, [leaving]);
  const why = held ? sayMiss(held.cards, traits) : null;
  return held && why ? <Note key={held.at} why={why} cards={held.cards} traits={traits} leaving={leaving} reduced={reduced} narrow={narrow} /> : null;
};

const Note: React.FC<{ why: string; cards: Parameters<typeof checkSet>[0]; traits: readonly AttributeName[]; leaving: boolean; reduced: boolean; narrow: boolean }> = ({ why, cards, traits, leaving, reduced, narrow }) => {
  const textScale = useTextScale();
  // With all four traits only what broke is shown: there is no room to read more, and no need.
  const all = checkSet(cards, traits), lines = all.length >= 4 ? all.filter(l => l.verdict === 'broken') : all;
  const scale = useSharedValue(reduced ? 1 : SCALE.windup), shown = useSharedValue(0);
  useEffect(() => {
    shown.value = stayTiming(1, { duration: Math.round(MS.feedback / 2), easing: EASE.ui });
    if (!reduced) scale.value = withSpring(1, SPRING.snappy);
    return () => { cancelAnimation(shown); cancelAnimation(scale); };
  }, [reduced, scale, shown]);
  useEffect(() => {
    if (!leaving) return;
    shown.value = stayTiming(0, { duration: exitMs(MS.feedback), easing: EASE.exitSoft });
    if (!reduced) scale.value = stayTiming(SCALE.windup, { duration: exitMs(MS.feedback), easing: EASE.exitSoft });
  }, [leaving, reduced, scale, shown]);
  const pop = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[s.note, PAPER_SHADOW.md, pop]} pointerEvents={leaving ? 'none' : 'auto'} accessibilityLiveRegion="polite">
      <TactilePressable testID="lab-miss-note" onPress={() => livePick.forget()} translateY={0} style={s.noteIn} accessibilityRole="button" accessibilityLabel={`Not a Match. ${why} Tap to close`}>
        <View style={s.said}>
          <SetVerdictIcon good={false} size={20} />
          <Text style={[s.why, { fontSize: scaleText(narrow ? 13 : 15, textScale) }]} numberOfLines={2}>Not a Match. {why}</Text>
        </View>
        <LabSetCheck look="strip" lines={lines} reduced={reduced} narrow={narrow} />
      </TactilePressable>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  line: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
  floating: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 14, backgroundColor: '#FFF9EC', borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#CBB28B' },
  note: { ...StyleSheet.absoluteFillObject, borderRadius: 16, backgroundColor: '#FFF6EC', borderWidth: 2, borderBottomWidth: 4, borderColor: '#C2410C' },
  noteIn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 7 },
  said: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  why: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
});
