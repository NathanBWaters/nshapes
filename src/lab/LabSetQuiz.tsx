/**
 * One question of a quiz (`setLesson.ts`): three real cards, the traits that are being asked about, and two big
 * answers under the thumbs. After an answer the Set check stamps its reason. Nothing can be lost here, and nothing goes
 * on by itself: the player looks for as long as they like, before an answer and after it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { StaticCardFace } from '@/components/Card';
import { StitchedButton, WeaponArtIcon } from '@/components/papercraft';
import { band, sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, MS, SCALE, SPRING, STAGGER, exitMs, reducedStaggerDelay, stayDelay, stayTiming } from '@/utils/motion';
import type { Card } from '@/types';
import { checkSet } from './setCheck';
import { quizQuestion, quizShare, wasRight, type SetQuiz } from './setLesson';
import { checkLinesHeight, LabSetCheck } from './LabSetCheck';

const LEAVE_MS = exitMs(MS.quick);
/** The first line comes when the last card is on its way down. */
const LINES_AFTER_MS = STAGGER.item * 3;

/** A card is dealt onto the table. */
const Dealt: React.FC<{ index: number; reduced: boolean; children: React.ReactNode }> = ({ index, reduced, children }) => {
  const at = useSharedValue(reduced ? 1 : 0), shown = useSharedValue(0);
  useEffect(() => {
    const wait = reducedStaggerDelay(index, 3, STAGGER.item, reduced);
    shown.value = stayDelay(wait, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    at.value = reduced ? 1 : withDelay(wait, withSpring(1, SPRING.lively));
    return () => { cancelAnimation(at); cancelAnimation(shown); };
  }, [at, index, reduced, shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - at.value) * 26 }, { rotate: `${(1 - at.value) * (index - 1) * 7}deg` }, { scale: SCALE.windup + (1 - SCALE.windup) * at.value }],
  }));
  return <Animated.View style={[s.card, style]}>{children}</Animated.View>;
};

/** Three cards and what is asked about them. They leave together before the next three are dealt. */
const Page: React.FC<{ leaving: boolean; reduced: boolean; style: StyleProp<ViewStyle>; children: React.ReactNode }> = ({ leaving, reduced, style, children }) => {
  const gone = useSharedValue(0);
  useEffect(() => {
    if (!leaving) return;
    gone.value = stayTiming(1, { duration: LEAVE_MS, easing: EASE.exitSoft });
    return () => cancelAnimation(gone);
  }, [gone, leaving]);
  const away = useAnimatedStyle(() => ({ opacity: 1 - gone.value, transform: [{ translateY: reduced ? 0 : gone.value * -14 }] }));
  return <Animated.View style={[style, away]}>{children}</Animated.View>;
};

/** The prize fills up with every question: a bomb in the demo, plain dots otherwise. */
export const LabQuizProgress: React.FC<{ quiz: SetQuiz; bomb?: boolean; reduced: boolean }> = ({ quiz, bomb = false, reduced }) => {
  const share = quizShare(quiz);
  const fill = useSharedValue(share), hop = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    fill.value = stayTiming(share, { duration: MS.move, easing: EASE.enter });
    if (reduced) return;
    hop.value = SCALE.reward;
    hop.value = withSpring(1, SPRING.lively);
    return () => { cancelAnimation(fill); cancelAnimation(hop); };
  }, [fill, hop, reduced, share]);
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.001, fill.value) }] }));
  const prize = useAnimatedStyle(() => ({ transform: [{ scale: hop.value }] }));
  return (
    <View style={s.progress} accessible accessibilityLabel={`Question ${Math.min(quiz.at + 1, quiz.planned)} of ${quiz.planned}`} testID="lab-quiz-progress">
      <View style={s.track}><Animated.View style={[s.fill, bar]} /></View>
      {bomb && <Animated.View style={[s.prize, prize]}><WeaponArtIcon weaponId="blast-powder" size={36} /></Animated.View>}
    </View>
  );
};

export interface LabSetQuizProps {
  quiz: SetQuiz;
  onAnswer: (isSet: boolean) => void;
  onNext: () => void;
  bomb?: boolean;
  /** The last answer stays on the table while the hero hands over the prize: nothing is left to press. */
  over?: boolean;
}

export const LabSetQuiz: React.FC<LabSetQuizProps> = ({ quiz, onAnswer, onNext, bomb = false, over = false }) => {
  const reduced = Boolean(useReducedMotion());
  const { width, height } = useWindowDimensions();
  const question = quizQuestion(quiz), right = wasRight(quiz);
  const answered = quiz.said !== null;
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (leaveTimer.current) clearTimeout(leaveTimer.current); }, []);
  const next = () => {
    if (leaving) return;
    sfx('click');
    // The last three stay on the table for the end.
    if (quiz.at >= quiz.questions.length - 1) { onNext(); return; }
    setLeaving(true);
    leaveTimer.current = setTimeout(() => { setLeaving(false); onNext(); }, LEAVE_MS);
  };

  useEffect(() => {
    if (right === null) return;
    try { if (right) band.cue('twinkle'); else sfx('deselect'); } catch { /* sound is optional */ }
    triggerHaptic(right ? 'medium' : 'light');
  }, [quiz.at, right]);

  if (!question) return null;
  const narrow = width < 360, low = height < 640;
  const wide = width > height;
  // Room for the most lines this quiz will have: the cards stay in one place while traits are added.
  const most = Math.max(...quiz.questions.map(q => q.traits.length)), tight = low && most > 2;
  return (
    <View style={[s.root, low && s.rootLow]} testID="lab-set-quiz">
      <View style={[s.table, low && s.rootLow]}>
      <LabQuizProgress quiz={quiz} bomb={bomb} reduced={reduced} />
      <Page key={`q${quiz.at}`} leaving={leaving} reduced={reduced} style={[s.page, low && s.pageLow]}>
      <View style={[s.cards, low && s.cardsLow, wide && s.cardsWide]} testID="lab-quiz-cards">
        {question.cards.map((card: Card, i) => (
          <Dealt key={card.id} index={i} reduced={reduced}><StaticCardFace card={card} spaciousSingle={!question.traits.includes('number')} instanceKey="quiz" /></Dealt>
        ))}
      </View>
      <View style={{ minHeight: checkLinesHeight(most, tight) }}>
        <LabSetCheck testID="lab-quiz-check" look="lines" lines={checkSet(question.cards, question.traits)} answers={answered} reduced={reduced} narrow={narrow} tight={tight} enterAfterMs={LINES_AFTER_MS} fresh={question.ask.fresh} />
      </View>
      </Page>
      </View>
      <View style={s.answers}>
        {over ? null : answered ? (
          <StitchedButton testID="lab-quiz-next" variant="gold" size="lg" fullWidth label={right ? 'Next' : 'Got it!'} onPress={next} style={s.answer} />
        ) : (
          <>
            <StitchedButton testID="lab-quiz-no" variant="cream" size="lg" fullWidth label="Not a Match" onPress={() => onAnswer(false)} style={s.answer} />
            <StitchedButton testID="lab-quiz-yes" variant="teal" size="lg" fullWidth label="It’s a Match!" onPress={() => onAnswer(true)} style={s.answer} />
          </>
        )}
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0, width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 14 },
  table: { flex: 1, minHeight: 0, gap: 14, justifyContent: 'center' },
  page: { flexShrink: 1, flexGrow: 1, minHeight: 0, maxHeight: 460, gap: 14 },
  pageLow: { gap: 8 },
  rootLow: { gap: 8, paddingTop: 2, paddingBottom: 6 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 38 },
  track: { flex: 1, height: 13, borderRadius: 7, overflow: 'hidden', backgroundColor: '#E3D3B2', borderWidth: 1.5, borderColor: '#B99B6B' },
  fill: { ...StyleSheet.absoluteFillObject, transformOrigin: 'left', backgroundColor: '#E8A317' },
  prize: { width: 38, alignItems: 'center' },
  cards: { flexDirection: 'row', gap: 9, flexShrink: 1, flexGrow: 1, minHeight: 88, maxHeight: 230 },
  cardsLow: { maxHeight: 132 },
  cardsWide: { maxWidth: 330, alignSelf: 'center', width: '100%' },
  card: { flex: 1, minWidth: 0 },
  answers: { flexDirection: 'row', gap: 10, minHeight: 58 },
  answer: { flex: 1, minWidth: 0 },
});
