/** What the hero says in the demo, and under it one row: things to try, or the Set check while you pick. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Circle, G, Path, Polygon, Svg, Text as SvgText } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { INK } from '@/components/ui';
import { CraftIcon } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Color, Shape } from '@/types';
import { cardColorCode, cardColorHex, useColorblind } from '@/utils/cardColors';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { demoGoal, demoLesson, type DemoGoal, type DemoState } from './demo';
import { LabSetCheck } from './LabSetCheck';
import { livePick, useLivePick } from './livePick';
import { checkSet, SET_RULE } from './setCheck';

const Mark: React.FC<{ color: Color; shape: Shape; size: number }> = ({ color, shape, size }) => {
  const colorblind = useColorblind();
  const fill = cardColorHex(color, undefined, colorblind);
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <G>
        {shape === 'oval' ? <Circle cx={10} cy={10} r={8.4} fill={fill} />
          : shape === 'diamond' ? <Polygon points="10,1.6 18.8,18 1.2,18" fill={fill} />
          : <Path d="M13.4 1 L3 11.4 L9 12 L6.6 19 L17 8.6 L11 8 Z" fill={fill} />}
        {colorblind && (
          <SvgText
            x={10}
            y={shape === 'diamond' ? 15.2 : 13.4}
            textAnchor="middle"
            fontSize={8.5}
            fontWeight="900"
            fill="#FFFFFF"
            stroke="#1F160E"
            strokeWidth={0.5}
          >
            {cardColorCode(color, true)}
          </SvgText>
        )}
      </G>
    </Svg>
  );
};

const Goal: React.FC<{ goal: DemoGoal; done: boolean; now: boolean; fresh: boolean }> = ({ goal, done, now, fresh }) => {
  const reduced = useReducedMotion(), textScale = useTextScale();
  const pop = useSharedValue(1);
  React.useEffect(() => {
    if (!fresh || reduced) return;
    pop.value = SCALE.pop;
    pop.value = withSpring(1, SPRING.snappy);
    return () => cancelAnimation(pop);
  }, [fresh, pop, reduced]);
  const hop = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <Animated.View testID={`lab-demo-goal-${goal.id}${done ? '-done' : ''}`} style={[s.goal, now && s.goalNow, done && s.goalDone, hop]}>
      {goal.name
        ? <Text style={[s.goalName, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{goal.name}</Text>
        : goal.looks.map(([color, shape], i) => <Mark key={i} color={color} shape={shape} size={15} />)}
      {done && <View style={s.tick}><CraftIcon name="check-badge" size={17} /></View>}
    </Animated.View>
  );
};

/** How long a Set keeps its ticks here. The big number covers the board for the first second, so half of this was too short. */
export const DEMO_TICKS_MS = 3000;

/** The row under the hero's words. It keeps its height, so the board under it never moves. */
const Row: React.FC<{ demo: DemoState }> = ({ demo }) => {
  const reduced = Boolean(useReducedMotion()), textScale = useTextScale();
  const { cards, judged } = useLivePick();
  const lesson = demoLesson(demo), next = demoGoal(demo);
  // A Set's ticks make way for the next thing to try. A miss stays until the next pick.
  React.useEffect(() => {
    if (!judged?.isSet) return;
    const t = setTimeout(() => livePick.forget(judged.at), DEMO_TICKS_MS);
    return () => clearTimeout(t);
  }, [judged]);
  const shown = cards.length ? cards : judged?.cards;
  if (shown) {
    return <View style={s.goals}><LabSetCheck testID="lab-demo-check" look="strip" lines={checkSet(shown, lesson.traits)} needs reduced={reduced} words /></View>;
  }
  // No list left to follow: the rule itself stays.
  if (!lesson.goals.length) return <View style={s.goals}><Text testID="lab-demo-rule" style={[s.rule, { fontSize: scaleText(14.5, textScale) }]} numberOfLines={1}>{SET_RULE}</Text></View>;
  return (
    <View style={s.goals} accessible accessibilityLabel={`${demo.done.length} of ${lesson.goals.length} done`}>
      {lesson.goals.map(g => <Goal key={g.id} goal={g} done={demo.done.includes(g.id)} fresh={demo.done[demo.done.length - 1] === g.id} now={!demo.turning && demo.sets > 0 && next?.id === g.id} />)}
    </View>
  );
};

export const LabDemoCoach: React.FC<{ demo: DemoState }> = ({ demo }) => {
  const textScale = useTextScale();
  return (
    <View style={s.root} testID="lab-demo-coach">
      <View style={[s.bubble, PAPER_SHADOW.sm, demo.tone === 'cheer' && s.cheer, demo.tone === 'oops' && s.oops]} accessibilityLiveRegion="polite">
        <View style={[s.tail, demo.tone === 'cheer' && s.cheer, demo.tone === 'oops' && s.oops]} />
        <Text testID="lab-demo-line" style={[s.line, { fontSize: scaleText(17, textScale), lineHeight: Math.round(scaleText(17, textScale) * 1.25) }]}>{demo.line}</Text>
      </View>
      {!demo.quiz && demoLesson(demo).id !== 'rule' && <Row demo={demo} />}
    </View>
  );
};

const s = StyleSheet.create({
  root: { paddingHorizontal: 10, paddingTop: 11, paddingBottom: 5, gap: 8, width: '100%', maxWidth: 560, alignSelf: 'center' },
  bubble: { minHeight: 62, justifyContent: 'center', paddingHorizontal: 15, paddingVertical: 9, borderRadius: 17, backgroundColor: '#FFFDF7', borderWidth: 2, borderColor: '#B98B58' },
  tail: { position: 'absolute', top: -8, left: 34, width: 14, height: 14, transform: [{ rotate: '45deg' }], backgroundColor: '#FFFDF7', borderTopWidth: 2, borderLeftWidth: 2, borderColor: '#B98B58' },
  cheer: { backgroundColor: '#EFFAF2', borderColor: '#2D8A6A' },
  oops: { backgroundColor: '#FFF1E6', borderColor: '#C2410C' },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  goals: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 34 },
  goalName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  rule: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1E' },
  goal: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 31, paddingHorizontal: 9, borderRadius: 11, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderColor: '#D9C6A3' },
  goalNow: { backgroundColor: '#FFF0B8', borderColor: '#A16207' },
  goalDone: { backgroundColor: '#E2F5E8', borderColor: '#2D8A6A' },
  tick: { position: 'absolute', right: -7, top: -8 },
});
