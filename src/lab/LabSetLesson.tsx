/**
 * A trait that counts for the first time (or, for a friend who came in by a link, the whole rule): the rule with real
 * cards, then a short quiz. It stands in front of the button that would start the fight, so no clock is ever running.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { StaticCardFace } from '@/components/Card';
import { FighterAvatar } from '@/components/fighters';
import { PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import type { AttributeName, Card, CharacterName } from '@/types';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { BTN_PRESS, EASE, MS, SCALE, SPRING, STAGGER, reducedStaggerDelay, stayDelay, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { inTeachingOrder, SET_RULE, TRAIT_NAME, TRAIT_VALUES, type SetTrait } from './setCheck';
import { answerQuiz, asksFor, nextQuestion, quizDone, quizLine, startQuiz } from './setLesson';
import { LabRuleTable, SetVerdictIcon } from './LabSetCheck';
import { LabPlace } from './LabPlace';
import { LabSetQuiz } from './LabSetQuiz';

export interface LabSetLessonProps {
  /** The traits this player has not met. */
  fresh: readonly AttributeName[];
  /** Every trait of the floor ahead. */
  all: readonly AttributeName[];
  hero: CharacterName;
  floor?: number;
  seed?: number;
  onDone: () => void;
  onBack: () => void;
  topInset: number;
  bottomInset: number;
}

const exampleCard = (trait: SetTrait, value: string, id: string): Card => ({
  id, selected: false, color: 'green', shape: 'oval', number: 1, shading: 'solid', [trait]: trait === 'number' ? Number(value) : value,
} as Card);

/** The three examples come one after the other, so they are read in order: the same, different, and then what is not a Set. */
const Arrive: React.FC<{ index: number; side?: boolean; children: React.ReactNode }> = ({ index, side = false, children }) => {
  const reduced = Boolean(useReducedMotion());
  const at = useSharedValue(reduced ? 1 : 0), shown = useSharedValue(0);
  useEffect(() => {
    const wait = reducedStaggerDelay(index, 3, STAGGER.word * 2, reduced);
    shown.value = stayDelay(wait, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    at.value = reduced ? 1 : withDelay(wait, withSpring(1, SPRING.snappy));
    return () => { cancelAnimation(at); cancelAnimation(shown); };
  }, [at, index, reduced, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - at.value) * 22 }, { scale: SCALE.windup + (1 - SCALE.windup) * at.value }] }));
  return <Animated.View style={[side && s.arriveSide, style]}>{children}</Animated.View>;
};

/** Three real cards and what they are. */
const Example: React.FC<{ trait: SetTrait; values: readonly string[]; good: boolean; text: string; low: boolean; tiny?: boolean; side: boolean }> = ({ trait, values, good, text, low, tiny = false, side }) => {
  const textScale = useTextScale();
  return (
    <View style={[s.example, tiny && s.exampleTiny, side && s.exampleSide, good ? s.good : s.bad]}>
      <View style={[s.exampleCards, low && s.exampleCardsLow, tiny && s.exampleCardsTiny, side && s.exampleCardsSide]}>
        {values.map((v, i) => <View key={i} style={s.exampleCard}><StaticCardFace card={exampleCard(trait, v, `eg-${text.replace(/\W/g, '')}-${i}`)} spaciousSingle={trait !== 'number'} instanceKey="eg" /></View>)}
      </View>
      <View style={[s.exampleSays, side && s.exampleSaysSide]}>
        <SetVerdictIcon good={good} size={26} />
        <Text style={[s.exampleText, { fontSize: scaleText(14.5, textScale), color: good ? '#155C39' : '#96250A' }]}>{text}</Text>
      </View>
    </View>
  );
};

/** One trait in three examples: the same, different, and the one that is never a Set. */
export const LabSetExamples: React.FC<{ trait: SetTrait; low: boolean; tiny?: boolean; side?: boolean }> = ({ trait, low, tiny = false, side = false }) => {
  const values = TRAIT_VALUES[trait];
  return (
    <>
      <Arrive index={0} side={side}><Example trait={trait} values={[values[1], values[1], values[1]]} good text="All the same" low={low} tiny={tiny} side={side} /></Arrive>
      <Arrive index={1} side={side}><Example trait={trait} values={values} good text="All different" low={low} tiny={tiny} side={side} /></Arrive>
      <Arrive index={2} side={side}><Example trait={trait} values={[values[1], values[1], values[2]]} good={false} text="2 and 1: never!" low={low} tiny={tiny} side={side} /></Arrive>
    </>
  );
};

/** The demo's first page, where the board will be: the rule as one picture. */
export const LabDemoRule: React.FC<{ onGo: () => void; topInset: number; bottomInset: number }> = ({ onGo, topInset, bottomInset }) => {
  const { width, height: windowH } = useWindowDimensions();
  /** The room between the notch and the home bar. */
  const height = windowH - topInset - bottomInset;
  const side = width > height;
  return (
    <View style={s.demoRule} testID="lab-demo-rule-page">
      <View style={[s.demoExamples, side && s.pageSide]}><LabSetExamples trait="color" low={height < 760} tiny={height < 620} side={side} /></View>
      <StitchedButton testID="lab-demo-go" variant="gold" size="lg" fullWidth label="Let me try!" onPress={() => { sfx('confirm'); onGo(); }} />
    </View>
  );
};

export const LabSetLesson: React.FC<LabSetLessonProps> = ({ fresh, all, hero, floor, seed = 5, onDone, onBack, topInset, bottomInset }) => {
  const { width, height: windowH } = useWindowDimensions();
  /** The room between the notch and the home bar. */
  const height = windowH - topInset - bottomInset;
  const textScale = useTextScale();
  const traits = useMemo(() => inTeachingOrder(fresh), [fresh]);
  const [quiz, setQuiz] = useState(() => startQuiz(asksFor(fresh, all), seed));
  const [asking, setAsking] = useState(false);
  const one = traits.length === 1 ? traits[0] : null;
  const low = height < 700, side = width > height && height < 560;
  const said = quizLine(quiz);
  const line = asking ? said.line : one ? `New trait: ${TRAIT_NAME[one]}! Same rule.` : `A Match is 3 cards. Look at each trait. ${SET_RULE}`;
  const tone = asking ? said.tone : 'ask';
  const next = () => {
    const after = nextQuestion(quiz);
    if (quizDone(after)) onDone();
    else setQuiz(after);
  };
  return (
    <View style={[s.root, { paddingBottom: bottomInset }]} testID="lab-set-lesson">
      <PaperTextureLayer tone="cream" opacity={0.42} />
      <LabPlace place="camp" topInset={topInset} onBack={onBack} backLabel="Back" backTestID="lab-lesson-back" floor={floor}
        right={
          <TactilePressable testID="lab-lesson-skip" onPress={() => { sfx('click'); onDone(); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }} style={s.skip} accessibilityRole="button" accessibilityLabel="Skip the lesson">
            <Text style={[s.skipText, { fontSize: scaleText(14, textScale) }]}>Skip</Text>
          </TactilePressable>
        }>
        <View style={s.speaker}>
          <FighterAvatar character={hero} size={side ? 50 : low ? 66 : 92} mood={tone === 'cheer' ? 'victory' : 'idle'} lightweight paperCutout showStandeeBase />
          <View style={[s.bubble, PAPER_SHADOW.sm, tone === 'cheer' && s.cheer, tone === 'oops' && s.oops]} accessibilityLiveRegion="polite">
            <Text testID="lab-lesson-line" style={[s.line, { fontSize: scaleText(low ? 15.5 : 17, textScale), lineHeight: Math.round(scaleText(low ? 15.5 : 17, textScale) * 1.25) }]}>{line}</Text>
          </View>
        </View>
      </LabPlace>
      {asking ? <LabSetQuiz quiz={quiz} onAnswer={isSet => setQuiz(answerQuiz(quiz, isSet))} onNext={next} /> : (
        <>
          <ScrollView style={s.scroll} contentContainerStyle={[s.page, side && one ? s.pageSide : null]} showsVerticalScrollIndicator={false}>
            {one ? (
              <LabSetExamples trait={one} low={low} side={side} />
            ) : <Arrive index={0}><View style={s.tableBox}><LabRuleTable traits={all} narrow={width < 360} big={!low} testID="lab-lesson-rule" /></View></Arrive>}
          </ScrollView>
          <View style={s.dock}><StitchedButton testID="lab-lesson-go" variant="gold" size="lg" fullWidth label="Let me try!" onPress={() => { sfx('confirm'); setAsking(true); }} /></View>
        </>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  scroll: { flex: 1 },
  page: { flexGrow: 1, justifyContent: 'center', padding: 14, gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' },
  demoRule: { flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', justifyContent: 'space-evenly', gap: 10, paddingHorizontal: 12, paddingBottom: 12 },
  demoExamples: { gap: 10 },
  dock: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14, width: '100%', maxWidth: 480, alignSelf: 'center' },
  speaker: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingTop: 7, paddingBottom: 6, width: '100%', maxWidth: 560, alignSelf: 'center' },
  bubble: { flex: 1, minWidth: 0, minHeight: 64, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 17, backgroundColor: '#FFFDF7', borderWidth: 2, borderColor: '#B98B58' },
  cheer: { backgroundColor: '#EFFAF2', borderColor: '#2D8A6A' },
  oops: { backgroundColor: '#FFF1E6', borderColor: '#C2410C' },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  skip: { height: 38, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 13, backgroundColor: 'rgba(255, 250, 238, 0.86)', borderWidth: 1.75, borderColor: '#B98B58' },
  skipText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  example: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 18, borderWidth: 1.75 },
  good: { backgroundColor: '#E9F7ED', borderColor: '#7DBB98' },
  bad: { backgroundColor: '#FDE9DF', borderColor: '#DD8A6A' },
  exampleCards: { flex: 1.9, flexDirection: 'row', gap: 6, height: 98 },
  exampleCardsLow: { height: 76 },
  exampleCardsTiny: { height: 62 },
  exampleTiny: { paddingVertical: 7 },
  exampleCard: { flex: 1, minWidth: 0 },
  pageSide: { flexDirection: 'row', maxWidth: 760, alignItems: 'center' },
  arriveSide: { flex: 1, minWidth: 0 },
  exampleSide: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  exampleCardsSide: { flex: 0, height: 84 },
  exampleSaysSide: { flex: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  exampleSays: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  exampleText: { fontFamily: DISPLAY_FONT, fontWeight: '900', textAlign: 'center' },
  tableBox: { padding: 12, borderRadius: 18, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderColor: '#CBB28B' },
});
