/**
 * Lesson card — how the game teaches. Used before a level that introduces a
 * mechanic, for the first-run onboarding, and from the Field Guide.
 *
 * A lesson is a short sequence of steps the player pages through:
 *   story / lesson pages → the mechanic summary → "Is this a Set?" questions
 * Every step has to be accepted (Continue / Yes / No); nothing auto-dismisses.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Platform, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Card from '@/components/Card';
import Icon, { IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import {
  CorrugatedFrame,
  PaperRibbon,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SHAKE, SPRING, STAYS, geometricShakeKeyframes, reducedMs } from '@/utils/motion';
import { isValidCombination } from '@/utils/gameUtils';
import { sfx } from '@/audio';
import type { Card as CardType, CharacterName } from '@/types';
import type { DemoCard, LessonPage, MechanicDef, MechanicDemo, QuizQuestion } from '../types';
import { FIGHTERS } from '../data/fighters';
import { companionVoice } from '../coach';
import { primaryMatchLabel } from '../engine/sets';
import { LivingBreath } from './CompanionBubble';
import { DARK, INK } from './ui';

const GOLD = PAPER.gold;
const STAGE = DARK.stage;
const TEXT = PAPER.cream;
const MUTED = DARK.muted;

const KIND_LABEL: Record<MechanicDef['kind'], string> = {
  rule: 'New Rule',
  feature: 'New Ability',
  threat: 'New Threat',
  fighter: 'New Fighter',
};

const FEATURE_LABEL: Record<string, string> = {
  shape: 'Shape',
  color: 'Color',
  number: 'Number',
  shading: 'Shading',
  background: 'Background',
};

const formatFeatureList = (attrs: readonly string[]): string => {
  const names = attrs.map(a => FEATURE_LABEL[a] ?? a);
  if (names.length === 0) return 'Each trait';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
};

const toCard = (c: DemoCard, i: number): CardType => ({
  id: `demo-${i}`,
  shape: c.shape,
  color: c.color,
  number: c.number,
  shading: c.shading,
  background: c.background,
  selected: false,
  ...(c.modifiers ?? {}),
  fireStartTime: c.modifiers?.onFire ? Date.now() + 10_000_000 : undefined,
});

const CardRow: React.FC<{ cards: DemoCard[]; compact?: boolean }> = ({ cards, compact }) => (
  <View style={st.cardsRow}>
    {cards.map((c, i) => (
      <View key={i} style={[st.cardSlot, compact && st.cardSlotCompact]}>
        <Card card={toCard(c, i)} onClick={() => {}} disabled isPaused />
      </View>
    ))}
  </View>
);

/**
 * A mechanic's picture: three example cards with a verdict, or a row of icons.
 * `light` draws it for a pale background (the level preview); the default is
 * for the dark lesson card.
 */
export const DemoView: React.FC<{ demo: MechanicDemo; light?: boolean; compact?: boolean }> = ({ demo, light, compact }) => {
  if (demo.type === 'icons') {
    return (
      <View style={st.iconsRow}>
        {demo.items.map((it, i) => (
          <View key={i} style={[st.iconItem, compact && { width: 76 }]}>
            <View style={[st.iconCircle, compact && st.iconCircleCompact, light && st.iconCircleLight]}>
              <Icon name={it.icon} size={compact ? 24 : 30} color={it.color ?? INK} />
            </View>
            <Text style={[st.iconLabel, light && { color: INK }]}>{it.label}</Text>
          </View>
        ))}
      </View>
    );
  }
  const okColor = light ? PAPER.teal : COLORS.logicTeal;
  const badColor = light ? PAPER.crimson : COLORS.impactRed;
  return (
    <View style={{ alignItems: 'center', gap: compact ? 8 : 10 }}>
      <CardRow cards={demo.cards} compact={compact} />
      <View style={[st.verdict, light && st.verdictLight, { borderColor: demo.valid ? okColor : badColor }]}>
        <Text style={[st.verdictMark, { color: demo.valid ? okColor : badColor }]}>{demo.valid ? '✓' : '✗'}</Text>
        <Text style={[st.verdictText, light && { color: INK }]}>{demo.caption}</Text>
      </View>
    </View>
  );
};

// ─── Steps ──────────────────────────────────────────────────────────────────

type LessonStep =
  | { type: 'page'; eyebrow: string; title: string; tagline?: string; body: string[]; demo?: MechanicDemo; icon?: IconName }
  | { type: 'quiz'; question: QuizQuestion; index: number; total: number };

const stepsForMechanic = (
  m: MechanicDef,
  opts: { quiz?: boolean; prelude?: LessonPage[]; brief?: boolean } = {}
): LessonStep[] => {
  const steps: LessonStep[] = [];
  for (const p of opts.prelude ?? []) steps.push({ type: 'page', eyebrow: 'Adventure', title: p.title, body: p.body, demo: p.demo });
  if (!opts.brief) {
    (m.lessons ?? []).forEach((p, i, all) => steps.push({ type: 'page', eyebrow: `Lesson ${i + 1} of ${all.length}`, title: p.title, body: p.body, demo: p.demo }));
  }
  const summaryBody = opts.brief ? m.body.slice(0, 2) : m.body;
  steps.push({ type: 'page', eyebrow: KIND_LABEL[m.kind], title: m.title, tagline: m.tagline, body: summaryBody, demo: m.demo, icon: m.icon });
  if (opts.quiz !== false && !opts.brief) {
    const qs = m.quiz ?? [];
    qs.forEach((question, index) => steps.push({ type: 'quiz', question, index, total: qs.length }));
  }
  return steps;
};

interface LessonProps {
  steps: LessonStep[] | null;
  speaker?: CharacterName;
  onDone: () => void;
  /** Label of the final button */
  cta?: string;
  /** Allow leaving early (Field Guide). First-time lessons can't be skipped. */
  dismissible?: boolean;
}

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const Lesson: React.FC<LessonProps> = ({ steps, speaker = 'Orange Tabby', onDone, cta = 'Got it', dismissible }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { height: winH } = useWindowDimensions();
  const scrollMaxH = Math.max(170, Math.round(winH * 0.86 - 118));
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const stepDirRef = useRef<1 | -1>(1);
  const doneFiredRef = useRef(false);
  const lastStepsRef = useRef<LessonStep[] | null>(steps);
  if (steps) lastStepsRef.current = steps;

  const isOpen = Boolean(steps && steps.length > 0);
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(isOpen, {
    travelY: 28,
  });

  const stepO = useSharedValue(1);
  const stepX = useSharedValue(0);
  const verdictScale = useSharedValue(1);
  const verdictShakeX = useSharedValue(0);

  const activeSteps = steps ?? lastStepsRef.current;
  const key = activeSteps ? activeSteps.length : 0;

  useEffect(() => {
    if (!steps) return;
    doneFiredRef.current = false;
    stepDirRef.current = 1;
    setI(0);
    setAnswer(null);
  }, [steps]);

  useEffect(() => {
    const dir = stepDirRef.current;
    stepO.value = 0;
    if (reduced) {
      stepX.value = 0;
      stepO.value = withTiming(1, { duration: reducedMs(MS.quick), easing: EASE.ui, ...STAYS });
    } else {
      stepX.value = dir * 24;
      stepO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      stepX.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });
    }
    return () => {
      cancelAnimation(stepO);
      cancelAnimation(stepX);
    };
  }, [i, key, reduced, stepO, stepX]);

  useEffect(() => () => {
    cancelAnimation(verdictScale);
    cancelAnimation(verdictShakeX);
  }, [verdictScale, verdictShakeX]);

  const anim = useAnimatedStyle(() => ({
    opacity: stepO.value,
    transform: [{ translateX: stepX.value }],
  }));

  const verdictAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: verdictShakeX.value }, { scale: verdictScale.value }],
  }));

  const step = activeSteps?.[Math.min(i, Math.max(0, (activeSteps?.length ?? 1) - 1))];
  const correctAnswer = useMemo(
    () => (step?.type === 'quiz' ? isValidCombination(step.question.cards.map(toCard), step.question.attributes).isValid : null),
    [step]
  );
  const quizMatchLabel = useMemo(
    () =>
      step?.type === 'quiz' && correctAnswer
        ? primaryMatchLabel(step.question.cards.map(toCard), step.question.attributes)
        : null,
    [step, correctAnswer]
  );

  const finishOnce = useCallback(() => {
    if (doneFiredRef.current || closing) return;
    doneFiredRef.current = true;
    onDone();
  }, [closing, onDone]);

  const last = Boolean(activeSteps && i === activeSteps.length - 1);
  const next = useCallback(() => {
    if (closing || doneFiredRef.current) return;
    sfx('click');
    if (last) finishOnce();
    else {
      stepDirRef.current = 1;
      setAnswer(null);
      setI(cur => cur + 1);
    }
  }, [closing, last, finishOnce]);

  const back = useCallback(() => {
    if (closing || doneFiredRef.current) return;
    sfx('back');
    stepDirRef.current = -1;
    setAnswer(null);
    setI(cur => Math.max(0, cur - 1));
  }, [closing]);

  const skipAll = useCallback(() => {
    if (closing || doneFiredRef.current) return;
    sfx('click');
    finishOnce();
  }, [closing, finishOnce]);

  useEffect(() => {
    if (!steps || !step || closing || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        skipAll();
      } else if ((e.key === 'Enter' || e.key === ' ') && (step.type === 'page' || answer !== null)) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [steps, step, closing, answer, next, skipAll]);

  if (!rendered || !activeSteps || !step) return null;

  const choose = (a: boolean) => {
    const right = a === correctAnswer;
    setAnswer(a);
    sfx(right ? 'match' : 'invalid');
    if (!reduced) {
      if (right) {
        verdictShakeX.value = 0;
        verdictScale.value = 0.92;
        verdictScale.value = withSequence(
          withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }),
          withSpring(1, SPRING.lively)
        );
      } else {
        verdictScale.value = 1;
        const legs = geometricShakeKeyframes(9, 4, SHAKE.decay, -1);
        verdictShakeX.value = withSequence(
          ...legs.map((v, idx) =>
            withTiming(v, {
              duration: idx === 0 ? SHAKE.firstLegMs : idx === legs.length - 1 ? SHAKE.settleMs : SHAKE.legMs,
              easing: EASE.ui,
            })
          )
        );
      }
    }
  };

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={skipAll}>
      <View
        style={[
          st.overlay,
          {
            paddingTop: Math.max(14, insets.top + 8),
            paddingBottom: Math.max(14, insets.bottom + 8),
            paddingLeft: Math.max(14, insets.left + 8),
            paddingRight: Math.max(14, insets.right + 8),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.overlayBackdrop, backdropStyle]} />
        <Animated.View testID="lesson-modal" style={[st.panelWrap, panelStyle]}>
          <CorrugatedFrame
            innerTone="navy"
            stitched
            framePadding={7}
            corrugatedDepth={6}
            radius={18}
            showStackedPages
            style={st.corrugatedOuter}
            innerStyle={st.corrugatedInner}
          >
            <NineSlicePlate
              source={NB3_SUMMIT_ASSETS.hubBg}
              slice={NB3_SUMMIT_SLICES.hubBg.slice}
              edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth}
            />
            <PaperTextureLayer tone="navy" opacity={0.45} />
            <View style={st.goldRule} />
            <TouchableOpacity
              testID="mechanic-intro-skip"
              onPress={skipAll}
              style={st.skipPill}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={dismissible ? 'Close' : 'Skip lesson'}
            >
              <View pointerEvents="none" style={st.skipPillStitch} />
              <Text style={st.skipPillText}>{dismissible ? 'Close' : 'Skip'}</Text>
            </TouchableOpacity>
            <Animated.View style={[{ flexShrink: 1, minHeight: 0 }, contentStyle]}>
              <ScrollView style={{ flexShrink: 1, minHeight: 0, maxHeight: scrollMaxH }} contentContainerStyle={st.scroll} bounces={false}>
                <Animated.View style={[{ gap: 12 }, anim]}>
                  {step.type === 'page' ? (
                    <>
                      <View style={st.eyebrowRow}>
                        <PaperRibbon
                          tone="gold"
                          size="xs"
                          notches="right"
                          icon={step.icon}
                          label={`${speaker} · ${step.eyebrow}`.toUpperCase()}
                          style={st.eyebrowRibbon}
                          textStyle={st.eyebrowRibbonText}
                        />
                      </View>
                      <View style={st.titleRow}>
                        <LivingBreath seedKey={`lesson-${speaker}`} size={42}>
                          <FighterAvatar character={speaker} size={42} mood="victory" framed animate={false} />
                        </LivingBreath>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={st.title}>{step.title}</Text>
                          {step.tagline && <Text style={st.tagline}>“{companionVoice(speaker).hello} {step.tagline}”</Text>}
                        </View>
                      </View>
                      {step.demo && (
                        <View style={st.stageHost}>
                          <WashiTape variant="cream" angle={-3} width={52} height={13} style={st.stageTape} />
                          <View style={st.stageSurface}>
                            <NineSlicePlate
                              source={NB3_HUB_ASSETS.cardCream}
                              slice={NB3_HUB_SLICES.cardCream.slice}
                              edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                            />
                            <View style={st.stageContent}>
                              <DemoView demo={step.demo} light />
                            </View>
                          </View>
                        </View>
                      )}
                      <View style={st.speechBox}>
                        {step.body.map((p, k) => <Text key={k} style={st.body}>{p}</Text>)}
                      </View>
                    </>
                  ) : (
                    <>
                      <View style={st.eyebrowRow}>
                        <PaperRibbon
                          tone="gold"
                          size="xs"
                          notches="right"
                          label={`${speaker} · Check ${step.index + 1} of ${step.total}`.toUpperCase()}
                          style={st.eyebrowRibbon}
                          textStyle={st.eyebrowRibbonText}
                        />
                      </View>
                      <View style={st.titleRow}>
                        <LivingBreath seedKey={`lesson-quiz-${speaker}`} size={44}>
                          <FighterAvatar character={speaker} size={44} mood={answer === null ? 'curious' : answer === correctAnswer ? 'victory' : 'anticipation'} framed animate={false} />
                        </LivingBreath>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={st.title}>Is this a match?</Text>
                          <Text style={st.tagline}>{formatFeatureList(step.question.attributes)}: all the same, or all different?</Text>
                        </View>
                      </View>
                      <View style={st.stageHost}>
                        <WashiTape variant="gold" angle={2} width={50} height={13} style={st.stageTape} />
                        <View style={st.stageSurface}>
                          <NineSlicePlate
                            source={NB3_HUB_ASSETS.cardCream}
                            slice={NB3_HUB_SLICES.cardCream.slice}
                            edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                          />
                          <View style={st.stageContent}>
                            <CardRow cards={step.question.cards} />
                          </View>
                        </View>
                      </View>
                      {answer === null ? (
                        <View style={st.quizBlock}>
                          <View style={st.answers}>
                            <TouchableOpacity
                              testID="quiz-yes"
                              onPress={() => choose(true)}
                              style={[st.answer, st.answerYes]}
                              activeOpacity={0.85}
                            >
                              <View pointerEvents="none" style={[st.answerStitch, { borderColor: 'rgba(36, 105, 96, 0.42)' }]} />
                              <Text style={[st.answerText, { color: PAPER.teal }]}>✓  YES</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              testID="quiz-no"
                              onPress={() => choose(false)}
                              style={[st.answer, st.answerNo]}
                              activeOpacity={0.85}
                            >
                              <View pointerEvents="none" style={[st.answerStitch, { borderColor: 'rgba(201, 59, 54, 0.42)' }]} />
                              <Text style={[st.answerText, { color: PAPER.crimson }]}>✗  NO</Text>
                            </TouchableOpacity>
                          </View>
                          <TouchableOpacity
                            testID="quiz-skip"
                            onPress={next}
                            style={st.quizSkipBtn}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Skip check"
                          >
                            <Text style={st.quizSkipText}>Skip check ›</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Animated.View style={[st.feedback, { borderColor: answer === correctAnswer ? COLORS.logicTeal : PAPER.gold }, verdictAnim]}>
                          <Text style={[st.feedbackTitle, { color: answer === correctAnswer ? '#6EE7D8' : PAPER.goldLight }]}>
                            {answer === correctAnswer ? `${companionVoice(speaker).cheer} You got it.` : 'A sneaky one!'}{' '}
                            {correctAnswer
                              ? quizMatchLabel
                                ? `Every trait passes — it's a ${quizMatchLabel}!`
                                : "Every trait passes — it's a match!"
                              : 'Two alike and one odd breaks it.'}
                          </Text>
                          <Text style={st.body}>{step.question.explain}</Text>
                        </Animated.View>
                      )}
                    </>
                  )}
                </Animated.View>
              </ScrollView>

              <View style={st.footer}>
                <View style={st.dots}>
                  {activeSteps.length > 1 && activeSteps.map((_, k) => <View key={k} style={[st.dot, k === i && st.dotOn, k < i && st.dotDone]} />)}
                </View>
                <View style={st.footerButtons}>
                  {i > 0 && (
                    <TouchableOpacity onPress={back} style={st.back} accessibilityLabel="Back">
                      <View pointerEvents="none" style={st.backStitch} />
                      <Text style={st.backText}>Back</Text>
                    </TouchableOpacity>
                  )}
                  {(step.type === 'page' || answer !== null) && (
                    <View style={st.ctaWrap}>
                      <StitchedButton
                        testID="mechanic-intro-ok"
                        onPress={next}
                        variant="gold"
                        size="md"
                        fullWidth
                        label={last ? cta : 'Continue'}
                        textStyle={st.ctaText}
                      />
                    </View>
                  )}
                </View>
              </View>
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

/** Convenience wrapper: a lesson for one mechanic. */
const MechanicIntro: React.FC<{
  mechanic: MechanicDef | null;
  fighter?: CharacterName;
  onClose: () => void;
  cta?: string;
  quiz?: boolean;
  brief?: boolean;
  prelude?: LessonPage[];
  dismissible?: boolean;
}> = ({ mechanic, fighter, onClose, cta, quiz, brief, prelude, dismissible }) => {
  const steps = useMemo(
    () => (mechanic ? stepsForMechanic(mechanic, { quiz, brief, prelude }) : null),
    [mechanic, quiz, brief, prelude]
  );
  const featuredFighter = mechanic ? FIGHTERS.find(f => f.signature === mechanic.id)?.name : undefined;
  const speaker = featuredFighter ?? fighter ?? 'Orange Tabby';
  return <Lesson steps={steps} speaker={speaker} onDone={onClose} cta={cta} dismissible={dismissible} />;
};

const st = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
  overlayBackdrop: { backgroundColor: 'rgba(14, 21, 29, 0.84)' },
  panelWrap: { width: '100%', maxWidth: 464, maxHeight: '94%', minHeight: 0, flexShrink: 1 },
  corrugatedOuter: { width: '100%', maxHeight: '100%', flexShrink: 1 },
  corrugatedInner: { flexShrink: 1, minHeight: 0, position: 'relative' },
  goldRule: { height: 4, backgroundColor: GOLD },
  skipPill: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 8,
    minWidth: 54,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraft,
    borderBottomColor: PAPER.corrugated,
    backgroundColor: PAPER.navySurface,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  skipPillStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
  },
  skipPillText: { fontFamily: DISPLAY_FONT, color: TEXT, fontWeight: '800', fontSize: 13, letterSpacing: 0.4 },
  scroll: { padding: 14, paddingTop: 14, paddingBottom: 8 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 68 },
  eyebrowRibbon: { maxWidth: '100%' },
  eyebrowRibbonText: { fontSize: 10, letterSpacing: 0.8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontSize: 21, fontWeight: '900', lineHeight: 25, flexShrink: 1 },
  tagline: { fontFamily: BODY_FONT, color: PAPER.goldLight, fontSize: 13, fontWeight: '700', marginTop: 2, lineHeight: 18, flexShrink: 1 },
  speechBox: {
    gap: 8,
    backgroundColor: STAGE,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PAPER.navyBorder,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  stageHost: {
    position: 'relative',
    paddingTop: 6,
  },
  stageTape: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    zIndex: 12,
  },
  stageSurface: {
    width: '100%',
  },
  stageContent: {
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  body: { fontFamily: BODY_FONT, color: TEXT, fontSize: 14.5, lineHeight: 21, flexShrink: 1 },
  cardsRow: { flexDirection: 'row', gap: 7, justifyContent: 'center' },
  cardSlot: { width: 76, height: 102 },
  cardSlotCompact: { width: 62, height: 83 },
  verdict: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: PAPER.navySurface,
    maxWidth: 380,
  },
  verdictLight: {
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  verdictMark: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900' },
  verdictText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '700', color: TEXT, flexShrink: 1 },
  iconsRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
  iconItem: { alignItems: 'center', gap: 6, width: 84 },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: PAPER.cream,
    borderWidth: 2,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  iconCircleCompact: { width: 48, height: 48, borderRadius: 24 },
  iconCircleLight: { backgroundColor: PAPER.stickerWhite, borderWidth: 2, borderColor: PAPER.kraftRim },
  iconLabel: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: TEXT, textAlign: 'center' },
  quizBlock: { gap: 8, alignItems: 'stretch' },
  answers: { flexDirection: 'row', gap: 10 },
  answer: {
    position: 'relative',
    flex: 1,
    paddingVertical: 15,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  answerYes: {
    backgroundColor: '#EDF6F2',
    borderColor: PAPER.teal,
    borderBottomColor: PAPER.tealDark,
  },
  answerNo: {
    backgroundColor: '#FDF0EE',
    borderColor: PAPER.crimson,
    borderBottomColor: PAPER.crimsonDark,
  },
  answerStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 8,
    borderWidth: 1.2,
    borderStyle: 'dashed',
  },
  answerText: { fontFamily: DISPLAY_FONT, fontSize: 17.5, fontWeight: '900', letterSpacing: 1 },
  quizSkipBtn: { alignSelf: 'center', minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  quizSkipText: { fontFamily: BODY_FONT, color: MUTED, fontSize: 13, fontWeight: '700' },
  feedback: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 12,
    gap: 6,
    backgroundColor: STAGE,
  },
  feedbackTitle: { fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', flexShrink: 1 },
  footer: {
    padding: 14,
    paddingTop: 10,
    gap: 10,
    borderTopWidth: 1.2,
    borderStyle: 'dashed',
    borderTopColor: 'rgba(242, 199, 68, 0.24)',
    backgroundColor: 'rgba(18, 28, 38, 0.45)',
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, minHeight: 6 },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: 'rgba(251, 246, 234, 0.22)' },
  dotOn: { width: 18, backgroundColor: GOLD },
  dotDone: { backgroundColor: PAPER.goldDark },
  footerButtons: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  back: {
    position: 'relative',
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraft,
    borderBottomColor: PAPER.corrugated,
    backgroundColor: PAPER.navySurface,
  },
  backStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
  },
  backText: { fontFamily: DISPLAY_FONT, color: TEXT, fontWeight: '800', fontSize: 13.5 },
  ctaWrap: { flex: 1 },
  ctaText: { fontFamily: DISPLAY_FONT, color: INK, fontWeight: '900', fontSize: 15.5, letterSpacing: 1.3, textTransform: 'uppercase' },
});

export default MechanicIntro;
