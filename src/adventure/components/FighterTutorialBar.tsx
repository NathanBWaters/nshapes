/**
 * Compact live progress strip shown during an Adventure Mode Fighter Mechanics Tutorial.
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CraftIcon } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, staySequence, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { CharacterName } from '@/types';
import { getFighter } from '../data/fighters';
import { INK, TactilePressable } from './ui';

export interface FighterTutorialBarProps {
  fighter: CharacterName;
  stepIndex: number;
  totalSteps: number;
  stepGoal: string;
  completed: boolean;
  returnLabel?: string;
  onDone: () => void;
  testID?: string;
}

const FighterTutorialBar: React.FC<FighterTutorialBarProps> = ({
  fighter, stepIndex, totalSteps, stepGoal, completed,
  returnLabel = 'Done', onDone, testID = 'fighter-tutorial-bar',
}) => {
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const def = getFighter(fighter);
  const pulse = useSharedValue(1);
  const cueOpacity = useSharedValue(1);
  const mountedRef = useRef(false);

  useEffect(() => {
    const isInitial = !mountedRef.current;
    mountedRef.current = true;
    cancelAnimation(pulse);
    cancelAnimation(cueOpacity);
    if (reduced) {
      pulse.value = 1;
      if (!isInitial) {
        cueOpacity.value = staySequence(
          stayTiming(0.76, { duration: Math.round(ACCESSIBLE.fadeMs * 0.5), easing: EASE.ui }),
          stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui }),
        );
      } else {
        cueOpacity.value = 1;
      }
      return () => { cancelAnimation(pulse); cancelAnimation(cueOpacity); };
    }
    cueOpacity.value = 1;
    pulse.value = withSequence(
      withTiming(1.03, { duration: MS.feedback, easing: EASE.enter }),
      withTiming(1, { duration: MS.quick, easing: EASE.ui })
    );
    return () => { cancelAnimation(pulse); cancelAnimation(cueOpacity); };
  }, [stepIndex, completed, reduced, pulse, cueOpacity]);

  const badgeAnimStyle = useAnimatedStyle(() => ({
    opacity: cueOpacity.value,
    transform: [{ scale: pulse.value }],
  }));
  const stepLabel = completed ? 'COMPLETE' : `STEP ${Math.min(stepIndex + 1, totalSteps)}/${totalSteps}`;

  return (
    <View testID={testID} style={[st.root, completed && st.rootComplete]}>
      <View style={st.topRow}>
        <Animated.View style={[st.titleRow, badgeAnimStyle]}>
          {completed ? <CraftIcon name="check-badge" size={16} /> : <Icon name={def.icon} size={15} color={INK} noShadow />}
          <Text style={[st.title, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>
            {completed ? `${def.shortName} Ready!` : `${def.shortName} Tutorial`}
          </Text>
          <View testID="fighter-tutorial-step-pill" style={[st.stepPill, completed && st.stepPillDone]}>
            <Text style={[st.stepPillText, { fontSize: scaleText(11, textScale) }, completed && st.stepPillTextDone]}>{stepLabel}</Text>
          </View>
          <View style={st.dots} accessibilityElementsHidden>
            {Array.from({ length: totalSteps }, (_, idx) => (
              <View
                key={idx}
                style={[st.dot, (completed || idx < stepIndex) && st.dotDone, !completed && idx === stepIndex && st.dotActive]}
              />
            ))}
          </View>
        </Animated.View>

        <TactilePressable
          testID="fighter-tutorial-done"
          pressScale={0.95}
          translateY={1}
          hitSlop={0}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel={completed ? `Finish tutorial and ${returnLabel}` : `Skip tutorial and ${returnLabel}`}
          style={[st.exitBtn, completed ? st.exitBtnDone : st.exitBtnSkip]}
        >
          <Text style={[st.exitBtnText, { fontSize: scaleText(11, textScale) }, completed ? st.exitBtnTextDone : st.exitBtnTextSkip]} numberOfLines={1}>
            {completed ? returnLabel : 'Skip'}
          </Text>
        </TactilePressable>
      </View>

      <Text testID="fighter-tutorial-goal" style={[st.goal, { fontSize: scaleText(11.5, textScale), lineHeight: Math.round(scaleText(11.5, textScale) * 1.32) }, completed && st.goalComplete]} numberOfLines={2}>
        {stepGoal}
      </Text>
    </View>
  );
};

const st = StyleSheet.create({
  root: { backgroundColor: '#FFFBEB', borderBottomWidth: 2, borderBottomColor: PAPER.borderInk, paddingHorizontal: 10, paddingVertical: 6, gap: 4 },
  rootComplete: { backgroundColor: '#ECFDF5', borderBottomColor: COLORS.tealSurface },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 12.5, fontWeight: '900', color: INK, flexShrink: 1 },
  stepPill: { backgroundColor: PAPER.creamDeep, borderRadius: 999, borderWidth: 1, borderColor: PAPER.borderWarm, paddingHorizontal: 6, paddingVertical: 1.5 },
  stepPillDone: { backgroundColor: COLORS.tealSurface, borderColor: PAPER.tealDark },
  stepPillText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.4, color: INK },
  stepPillTextDone: { color: COLORS.canvasWhite },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#D6CCBE', borderWidth: 1, borderColor: '#9C8E7E' },
  dotActive: { width: 14, backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  dotDone: { backgroundColor: COLORS.tealSurface, borderColor: PAPER.tealDark },
  exitBtn: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, minHeight: 30, alignItems: 'center', justifyContent: 'center', maxWidth: 150 },
  exitBtnSkip: { backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderColor: PAPER.borderWarm },
  exitBtnDone: { backgroundColor: COLORS.actionYellow, borderWidth: 2, borderBottomWidth: 3, borderColor: INK },
  exitBtnText: { fontSize: 11, fontWeight: '900', flexShrink: 1 },
  exitBtnTextSkip: { color: PAPER.inkMuted },
  exitBtnTextDone: { color: INK },
  goal: { fontSize: 11.5, lineHeight: 15, fontWeight: '700', color: PAPER.ink, opacity: 0.88 },
  goalComplete: { color: '#065F46', opacity: 1 },
});

export default FighterTutorialBar;
