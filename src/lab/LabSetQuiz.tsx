/**
 * One question of a quiz (`setLesson.ts`): three real cards, the traits that are being asked about, and two big
 * answers under the thumbs. After an answer the Set check stamps its reason. Nothing can be lost here.
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { StaticCardFace } from '@/components/Card';
import { StitchedButton, WeaponArtIcon } from '@/components/papercraft';
import { band, sfx } from '@/audio';
import { triggerHaptic } from '@/utils/haptics';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, MS, SCALE, SPRING, STAGGER, reducedStaggerDelay, stayDelay, stayTiming } from '@/utils/motion';
import type { Card } from '@/types';
import { checkSet } from './setCheck';
import { quizQuestion, quizShare, wasRight, type SetQuiz } from './setLesson';
import { LabSetCheck } from './LabSetCheck';

/** Time to read a right answer before the next question comes by itself: more traits, more to read. A wrong one waits. */
const readMs = (traits: number): number => 1400 + traits * 700;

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
  const answered = quiz.said !== null, traitCount = question?.traits.length ?? 1;
  const nextRef = useRef(onNext);
  nextRef.current = onNext;

  useEffect(() => {
    if (right === null) return;
    try { if (right) band.cue('twinkle'); else sfx('deselect'); } catch { /* sound is optional */ }
    triggerHaptic(right ? 'medium' : 'light');
    if (!right) return;
    const t = setTimeout(() => nextRef.current(), readMs(traitCount));
    return () => clearTimeout(t);
  }, [quiz.at, right, traitCount]);

  if (!question) return null;
  const narrow = width < 360, low = height < 640;
  const wide = width > height;
  return (
    <View style={[s.root, low && s.rootLow]} testID="lab-set-quiz">
      <View style={[s.table, low && s.rootLow]}>
      <LabQuizProgress quiz={quiz} bomb={bomb} reduced={reduced} />
      <View style={[s.cards, low && s.cardsLow, wide && s.cardsWide]} testID="lab-quiz-cards">
        {question.cards.map((card: Card, i) => (
          <Dealt key={card.id} index={i} reduced={reduced}><StaticCardFace card={card} spaciousSingle={!question.traits.includes('number')} instanceKey="quiz" /></Dealt>
        ))}
      </View>
      <LabSetCheck key={`q${quiz.at}`} testID="lab-quiz-check" look="lines" lines={checkSet(question.cards, question.traits)} answers={answered} reduced={reduced} narrow={narrow} tight={low && traitCount > 2} />
      </View>
      <View style={s.answers}>
        {over ? null : answered ? (
          <StitchedButton testID="lab-quiz-next" variant="gold" size="lg" fullWidth label={right ? 'Next' : 'Got it!'} onPress={() => { sfx('click'); onNext(); }} style={s.answer} />
        ) : (
          <>
            <StitchedButton testID="lab-quiz-no" variant="cream" size="lg" fullWidth label="Not a Set" onPress={() => onAnswer(false)} style={s.answer} />
            <StitchedButton testID="lab-quiz-yes" variant="teal" size="lg" fullWidth label="It’s a Set!" onPress={() => onAnswer(true)} style={s.answer} />
          </>
        )}
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0, width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 14 },
  table: { flex: 1, minHeight: 0, gap: 14, justifyContent: 'center' },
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
