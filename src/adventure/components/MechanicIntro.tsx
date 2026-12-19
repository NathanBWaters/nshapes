/**
 * Lesson card — teaches mechanics before levels, during onboarding, and from the Field Guide.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Card from '@/components/Card';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, PaperRibbon, PaperTextureLayer, StitchedButton, WashiTape } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { useModalMotion } from '@/components/ScreenTransition';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SCREEN_SHIFT, SHAKE, SPRING, geometricShakeKeyframes, reducedFadeMs, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { isValidCombination } from '@/utils/gameUtils';
import { sfx } from '@/audio';
import type { Card as CardType, CharacterName } from '@/types';
import type { DemoCard, LessonPage, MechanicDef, MechanicDemo, QuizQuestion } from '../types';
import { FIGHTERS } from '../data/fighters';
import { MECHANIC_VISUAL_DEFAULTS } from '../data/levelBriefs';
import { companionVoice } from '../coach';
import { primaryMatchLabel } from '../engine/sets';
import { BriefHeroGraphic, isLiveBoardBriefVisual } from './BriefVisualCard';
import { LivingBreath } from './CompanionBubble';
import { AnimatedStepDot, HubPlate, NO_INSETS, cancelAll, insetStitchStyle } from './storybookChrome';
import { DARK, INK, TactilePressable } from './ui';

const KIND_LABEL: Record<MechanicDef['kind'], string> = { rule: 'New Rule', feature: 'New Ability', threat: 'New Threat', fighter: 'New Fighter' };
const FEATURE_LABEL: Record<string, string> = { shape: 'Shape', color: 'Color', number: 'Number', shading: 'Shading', background: 'Background' };

const formatFeatureList = (attrs: readonly string[]): string => {
  const names = attrs.map(a => FEATURE_LABEL[a] ?? a);
  return names.length === 0 ? 'Each trait' : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
};

const toCard = (c: DemoCard, i: number): CardType => ({
  id: `demo-${i}`, shape: c.shape, color: c.color, number: c.number, shading: c.shading, background: c.background,
  selected: false, ...(c.modifiers ?? {}), fireStartTime: c.modifiers?.onFire ? Date.now() + 10_000_000 : undefined,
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

export const DemoView: React.FC<{ demo: MechanicDemo; light?: boolean; compact?: boolean }> = ({ demo, light, compact }) => {
  const textScale = useTextScale();
  if (demo.type === 'icons') {
    return (
      <View style={st.iconsRow}>
        {demo.items.map((it, i) => (
          <View key={i} style={[st.iconItem, compact && { width: 76 }]}>
            <View style={[st.iconCircle, compact && st.iconCircleCompact, light && st.iconCircleLight]}>
              <Icon name={it.icon} size={compact ? 24 : 30} color={it.color ?? INK} />
            </View>
            <Text style={[st.iconLabel, light && { color: INK }, { fontSize: scaleText(12, textScale) }]}>{it.label}</Text>
          </View>
        ))}
      </View>
    );
  }
  const tint = demo.valid ? (light ? PAPER.teal : COLORS.logicTeal) : (light ? PAPER.crimson : COLORS.impactRed);
  return (
    <View style={{ alignItems: 'center', gap: compact ? 8 : 10 }}>
      <CardRow cards={demo.cards} compact={compact} />
      <View style={[st.verdict, light && st.verdictLight, { borderColor: tint }]}>
        <Text style={[st.verdictMark, { color: tint, fontSize: scaleText(15, textScale) }]}>{demo.valid ? '✓' : '✗'}</Text>
        <Text style={[st.verdictText, light && { color: INK }, { fontSize: scaleText(12.5, textScale) }]}>{demo.caption}</Text>
      </View>
    </View>
  );
};

const TapedStage: React.FC<{ tapeVariant: 'cream' | 'gold'; tapeAngle: number; tapeWidth: number; children: React.ReactNode }> = ({
  tapeVariant, tapeAngle, tapeWidth, children,
}) => (
  <View style={st.stageHost}>
    <WashiTape variant={tapeVariant} angle={tapeAngle} width={tapeWidth} height={13} style={st.stageTape} />
    <View style={st.stageSurface}>
      <HubPlate kind="cardCream" edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
      <View style={st.stageContent}>{children}</View>
    </View>
  </View>
);

type LessonStep =
  | { type: 'page'; eyebrow: string; title: string; tagline?: string; body: string[]; demo?: MechanicDemo; icon?: IconName; mechanicId?: string }
  | { type: 'quiz'; question: QuizQuestion; index: number; total: number };

const stepsForMechanic = (m: MechanicDef, opts: { quiz?: boolean; prelude?: LessonPage[]; brief?: boolean } = {}): LessonStep[] => [
  ...(opts.prelude ?? []).map(p => ({ type: 'page' as const, eyebrow: 'Adventure', title: p.title, body: p.body, demo: p.demo })),
  ...(!opts.brief ? (m.lessons ?? []).map((p, i, all) => ({ type: 'page' as const, eyebrow: `Lesson ${i + 1} of ${all.length}`, title: p.title, body: p.body, demo: p.demo })) : []),
  { type: 'page' as const, eyebrow: KIND_LABEL[m.kind], title: m.title, tagline: m.tagline, body: opts.brief ? m.body.slice(0, 2) : m.body, demo: m.demo, icon: m.icon, mechanicId: m.id },
  ...(opts.quiz !== false && !opts.brief ? (m.quiz ?? []).map((question, index, qs) => ({ type: 'quiz' as const, question, index, total: qs.length })) : []),
];

const Lesson: React.FC<{ steps: LessonStep[] | null; speaker?: CharacterName; onDone: () => void; cta?: string; dismissible?: boolean }> = ({
  steps, speaker = 'Orange Tabby', onDone, cta = 'Got it', dismissible,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { height: winH } = useWindowDimensions();
  const scrollMaxH = Math.max(170, Math.round(winH * 0.86 - 118));
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const stepDirRef = useRef<1 | -1>(1);
  const doneFiredRef = useRef(false);
  const lastStepsRef = useRef<LessonStep[] | null>(steps);
  if (steps) lastStepsRef.current = steps;

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(Boolean(steps?.length), { travelY: 28 });
  const stepO = useSharedValue(1), stepX = useSharedValue(0), verdictO = useSharedValue(1), verdictScale = useSharedValue(1), verdictShakeX = useSharedValue(0);
  const activeSteps = steps ?? lastStepsRef.current;
  const key = activeSteps ? activeSteps.length : 0;

  useEffect(() => {
    if (!steps) return;
    doneFiredRef.current = false; stepDirRef.current = 1; setI(0); setAnswer(null);
  }, [steps]);

  useEffect(() => {
    stepO.value = 0;
    verdictO.value = 1;
    if (reduced) { stepX.value = 0; stepO.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui }); }
    else {
      stepX.value = stepDirRef.current * SCREEN_SHIFT.minorPx;
      stepO.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
      stepX.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });
    }
    return () => cancelAll(stepO, stepX);
  }, [i, key, reduced, stepO, stepX, verdictO]);

  useEffect(() => () => cancelAll(verdictO, verdictScale, verdictShakeX), [verdictO, verdictScale, verdictShakeX]);

  const anim = useAnimatedStyle(() => ({ opacity: stepO.value, transform: [{ translateX: stepX.value }] }));
  const verdictAnim = useAnimatedStyle(() => ({ opacity: verdictO.value, transform: [{ translateX: verdictShakeX.value }, { scale: verdictScale.value }] }));

  const step = activeSteps?.[Math.min(i, Math.max(0, (activeSteps?.length ?? 1) - 1))];
  const correctAnswer = useMemo(() => (step?.type === 'quiz' ? isValidCombination(step.question.cards.map(toCard), step.question.attributes).isValid : null), [step]);
  const quizMatchLabel = useMemo(() => (step?.type === 'quiz' && correctAnswer ? primaryMatchLabel(step.question.cards.map(toCard), step.question.attributes) : null), [step, correctAnswer]);

  const finishOnce = useCallback(() => { if (!doneFiredRef.current && !closing) { doneFiredRef.current = true; onDone(); } }, [closing, onDone]);
  const last = Boolean(activeSteps && i === activeSteps.length - 1);
  const next = useCallback(() => {
    if (closing || doneFiredRef.current) return;
    sfx('click');
    if (last) finishOnce(); else { stepDirRef.current = 1; setAnswer(null); setI(cur => cur + 1); }
  }, [closing, last, finishOnce]);
  const back = useCallback(() => {
    if (closing || doneFiredRef.current) return;
    sfx('back'); stepDirRef.current = -1; setAnswer(null); setI(cur => Math.max(0, cur - 1));
  }, [closing]);
  const skipAll = useCallback(() => { if (!closing && !doneFiredRef.current) { sfx('click'); finishOnce(); } }, [closing, finishOnce]);

  useKeyboardNav({
    enabled: Boolean(steps && step && !closing),
    priority: KEY_PRIORITY.OVERLAY,
    onCancel: skipAll,
    onConfirm: step && (step.type === 'page' || answer !== null) ? next : undefined,
  });

  if (!rendered || !activeSteps || !step) return null;

  const choose = (a: boolean) => {
    const right = a === correctAnswer;
    setAnswer(a); sfx(right ? 'match' : 'invalid');
    verdictO.value = 0;
    verdictO.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
    if (reduced) { verdictScale.value = 1; verdictShakeX.value = 0; return; }
    if (right) {
      verdictShakeX.value = 0; verdictScale.value = 0.92;
      verdictScale.value = withSequence(withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.lively));
    } else {
      verdictScale.value = 1;
      const legs = geometricShakeKeyframes(9, 4, SHAKE.decay, -1);
      verdictShakeX.value = withSequence(...legs.map((v, idx) => withTiming(v, {
        duration: idx === 0 ? SHAKE.firstLegMs : idx === legs.length - 1 ? SHAKE.settleMs : SHAKE.legMs, easing: EASE.ui,
      })));
    }
  };

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={skipAll}>
      <View style={[st.overlay, { paddingTop: Math.max(14, insets.top + 8), paddingBottom: Math.max(14, insets.bottom + 8), paddingLeft: Math.max(14, insets.left + 8), paddingRight: Math.max(14, insets.right + 8) }]} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.overlayBackdrop, backdropStyle]} />
        <Animated.View testID="lesson-modal" style={[st.panelWrap, panelStyle]}>
          <CorrugatedFrame innerTone="navy" stitched framePadding={7} corrugatedDepth={6} radius={18} showStackedPages style={st.corrugatedOuter} innerStyle={st.corrugatedInner}>
            <NineSlicePlate source={NB3_SUMMIT_ASSETS.hubBg} slice={NB3_SUMMIT_SLICES.hubBg.slice} edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth} />
            <PaperTextureLayer tone="navy" opacity={0.45} />
            <View style={st.goldRule} />
            <TactilePressable testID="mechanic-intro-skip" onPress={skipAll} translateY={BTN_PRESS.smallTranslateY} style={st.skipPill} accessibilityRole="button" accessibilityLabel={dismissible ? 'Close' : 'Skip lesson'}>
              <View pointerEvents="none" style={insetStitchStyle(3, 18, PAPER.stitchLight)} />
              <Text style={[st.skipPillText, { fontSize: scaleText(13, textScale) }]}>{dismissible ? 'Close' : 'Skip'}</Text>
            </TactilePressable>
            <Animated.View style={[st.shrinkCol, contentStyle]}>
              <ScrollView style={[st.shrinkCol, { maxHeight: scrollMaxH }]} contentContainerStyle={st.scroll} bounces={false}>
                <Animated.View style={[{ gap: 12 }, anim]}>
                  <View style={st.eyebrowRow}>
                    <PaperRibbon
                      tone="gold" size="xs" notches="right" icon={step.type === 'page' ? step.icon : undefined}
                      label={(step.type === 'page' ? `${speaker} · ${step.eyebrow}` : `${speaker} · Check ${step.index + 1} of ${step.total}`).toUpperCase()}
                      style={st.eyebrowRibbon} textStyle={[st.eyebrowRibbonText, { fontSize: scaleText(11, textScale) }]}
                    />
                  </View>
                  {step.type === 'page' ? (
                    <>
                      <View style={st.titleRow}>
                        <LivingBreath seedKey={`lesson-${speaker}`} size={42}><FighterAvatar character={speaker} size={42} mood="victory" framed animate={false} /></LivingBreath>
                        <View style={st.flexCol}>
                          <Text style={[st.title, { fontSize: scaleText(21, textScale), lineHeight: Math.round(scaleText(21, textScale) * 1.2) }]}>{step.title}</Text>
                          {step.tagline && <Text style={[st.tagline, { fontSize: scaleText(13, textScale), lineHeight: Math.round(scaleText(13, textScale) * 1.38) }]}>“{companionVoice(speaker).hello} {step.tagline}”</Text>}
                        </View>
                      </View>
                      {(() => {
                        const visualPreset = step.mechanicId ? MECHANIC_VISUAL_DEFAULTS[step.mechanicId] : undefined;
                        if (visualPreset && isLiveBoardBriefVisual(visualPreset.visual)) {
                          return (
                            <TapedStage tapeVariant="cream" tapeAngle={-3} tapeWidth={52}>
                              <View style={st.showcaseStack}>
                                <BriefHeroGraphic
                                  kind={visualPreset.visual}
                                  mech={step.icon ? { icon: step.icon, title: step.title } : undefined}
                                  badgeText={visualPreset.badgeText}
                                  counterRuleLabel={visualPreset.counterRuleLabel}
                                  size="showcase"
                                />
                              </View>
                            </TapedStage>
                          );
                        }
                        if (step.demo?.type === 'set') {
                          return <TapedStage tapeVariant="cream" tapeAngle={-3} tapeWidth={52}><DemoView demo={step.demo} light /></TapedStage>;
                        }
                        if (visualPreset) {
                          return (
                            <TapedStage tapeVariant="cream" tapeAngle={-3} tapeWidth={52}>
                              <View style={st.showcaseStack}>
                                <BriefHeroGraphic
                                  kind={visualPreset.visual}
                                  mech={step.icon ? { icon: step.icon, title: step.title } : undefined}
                                  badgeText={visualPreset.badgeText}
                                  counterRuleLabel={visualPreset.counterRuleLabel}
                                  size="showcase"
                                />
                                {step.demo && <DemoView demo={step.demo} light compact />}
                              </View>
                            </TapedStage>
                          );
                        }
                        return step.demo ? <TapedStage tapeVariant="cream" tapeAngle={-3} tapeWidth={52}><DemoView demo={step.demo} light /></TapedStage> : null;
                      })()}
                      <View style={st.speechBox}>{step.body.map((p, k) => <Text key={k} style={[st.body, { fontSize: scaleText(14.5, textScale), lineHeight: Math.round(scaleText(14.5, textScale) * 1.44) }]}>{p}</Text>)}</View>
                    </>
                  ) : (
                    <>
                      <View style={st.titleRow}>
                        <LivingBreath seedKey={`lesson-quiz-${speaker}`} size={44}>
                          <FighterAvatar character={speaker} size={44} mood={answer === null ? 'curious' : answer === correctAnswer ? 'victory' : 'anticipation'} framed animate={false} />
                        </LivingBreath>
                        <View style={st.flexCol}>
                          <Text style={[st.title, { fontSize: scaleText(21, textScale), lineHeight: Math.round(scaleText(21, textScale) * 1.2) }]}>Is this a match?</Text>
                          <Text style={[st.tagline, { fontSize: scaleText(13, textScale), lineHeight: Math.round(scaleText(13, textScale) * 1.38) }]}>{formatFeatureList(step.question.attributes)}: all the same, or all different?</Text>
                        </View>
                      </View>
                      <TapedStage tapeVariant="gold" tapeAngle={2} tapeWidth={50}><CardRow cards={step.question.cards} /></TapedStage>
                      {answer === null ? (
                        <View style={st.quizBlock}>
                          <View style={st.answers}>
                            {([
                              { val: true, testID: 'quiz-yes', style: st.answerYes, stitch: 'rgba(36, 105, 96, 0.42)', color: PAPER.teal, label: '✓  YES' },
                              { val: false, testID: 'quiz-no', style: st.answerNo, stitch: 'rgba(201, 59, 54, 0.42)', color: PAPER.crimson, label: '✗  NO' },
                            ] as const).map(opt => (
                              <TactilePressable key={opt.testID} testID={opt.testID} onPress={() => choose(opt.val)} style={[st.answer, opt.style]} accessibilityRole="button">
                                <View pointerEvents="none" style={[st.answerStitch, { borderColor: opt.stitch }]} />
                                <Text style={[st.answerText, { color: opt.color, fontSize: scaleText(17.5, textScale) }]}>{opt.label}</Text>
                              </TactilePressable>
                            ))}
                          </View>
                          <TactilePressable testID="quiz-skip" onPress={next} translateY={BTN_PRESS.smallTranslateY} style={st.quizSkipBtn} accessibilityRole="button" accessibilityLabel="Skip check">
                            <Text style={[st.quizSkipText, { fontSize: scaleText(13, textScale) }]}>Skip check ›</Text>
                          </TactilePressable>
                        </View>
                      ) : (
                        <Animated.View
                          testID="mechanic-quiz-feedback"
                          style={[
                            st.feedback,
                            answer === correctAnswer ? st.feedbackCorrect : st.feedbackWrong,
                            verdictAnim,
                          ]}
                        >
                          <Text
                            testID="mechanic-quiz-feedback-title"
                            style={[st.feedbackTitle, { color: answer === correctAnswer ? '#6EE7B7' : PAPER.goldLight, fontSize: scaleText(15.5, textScale) }]}
                          >
                            {answer === correctAnswer
                              ? (correctAnswer
                                  ? `✓ Correct! ${quizMatchLabel ? `That’s a ${quizMatchLabel}!` : 'That’s a valid match!'}`
                                  : '✓ Correct! Good catch — that’s NOT a match!')
                              : (correctAnswer
                                  ? `✗ Not quite — ${quizMatchLabel ? `that’s a ${quizMatchLabel}!` : 'that one IS a match!'}`
                                  : '✗ Not quite — two alike and one odd breaks it.')}
                          </Text>
                          <Text style={[st.body, { fontSize: scaleText(14.5, textScale), lineHeight: Math.round(scaleText(14.5, textScale) * 1.44) }]}>{step.question.explain}</Text>
                        </Animated.View>
                      )}
                    </>
                  )}
                </Animated.View>
              </ScrollView>

              <View style={st.footer}>
                <View style={st.dots}>{activeSteps.length > 1 && activeSteps.map((_, k) => <AnimatedStepDot key={k} active={k === i} done={k < i} small />)}</View>
                <View style={st.footerButtons}>
                  {i > 0 && (
                    <TactilePressable onPress={back} translateY={BTN_PRESS.smallTranslateY} style={st.back} accessibilityRole="button" accessibilityLabel="Back">
                      <View pointerEvents="none" style={insetStitchStyle(3, 5, PAPER.stitchLight)} />
                      <Text style={[st.backText, { fontSize: scaleText(13.5, textScale) }]}>Back</Text>
                    </TactilePressable>
                  )}
                  {(step.type === 'page' || answer !== null) && (
                    <View style={st.ctaWrap}><StitchedButton testID="mechanic-intro-ok" onPress={next} variant="gold" size="md" fullWidth label={last ? cta : 'Continue'} textStyle={[st.ctaText, { fontSize: scaleText(15.5, textScale) }]} /></View>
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

const MechanicIntro: React.FC<{
  mechanic: MechanicDef | null; fighter?: CharacterName; onClose: () => void;
  cta?: string; quiz?: boolean; brief?: boolean; prelude?: LessonPage[]; dismissible?: boolean;
}> = ({ mechanic, fighter, onClose, cta, quiz, brief, prelude, dismissible }) => {
  const steps = useMemo(() => (mechanic ? stepsForMechanic(mechanic, { quiz, brief, prelude }) : null), [mechanic, quiz, brief, prelude]);
  const featuredFighter = mechanic ? FIGHTERS.find(f => f.signature === mechanic.id)?.name : undefined;
  return <Lesson steps={steps} speaker={featuredFighter ?? fighter ?? 'Orange Tabby'} onDone={onClose} cta={cta} dismissible={dismissible} />;
};

const st = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
  overlayBackdrop: { backgroundColor: 'rgba(14, 21, 29, 0.84)' },
  panelWrap: { width: '100%', maxWidth: 464, maxHeight: '94%', minHeight: 0, flexShrink: 1 },
  corrugatedOuter: { width: '100%', maxHeight: '100%', flexShrink: 1 },
  corrugatedInner: { flexShrink: 1, minHeight: 0, position: 'relative' },
  shrinkCol: { flexShrink: 1, minHeight: 0 },
  flexCol: { flex: 1, minWidth: 0 },
  goldRule: { height: 4, backgroundColor: PAPER.gold },
  skipPill: { position: 'absolute', top: 10, right: 10, zIndex: 8, minWidth: 54, minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraft, borderBottomColor: PAPER.corrugated, backgroundColor: PAPER.navySurface, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  skipPillText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '800', fontSize: 13, letterSpacing: 0.4 },
  scroll: { padding: 14, paddingTop: 14, paddingBottom: 8 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 68 },
  eyebrowRibbon: { maxWidth: '100%' },
  eyebrowRibbonText: { fontSize: 11, letterSpacing: 0.8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontSize: 21, fontWeight: '900', lineHeight: 25, flexShrink: 1 },
  tagline: { fontFamily: BODY_FONT, color: PAPER.goldLight, fontSize: 13, fontWeight: '700', marginTop: 2, lineHeight: 18, flexShrink: 1 },
  speechBox: { gap: 8, backgroundColor: DARK.stage, borderRadius: 12, borderWidth: 1.5, borderColor: PAPER.navyBorder, paddingHorizontal: 12, paddingVertical: 10 },
  stageHost: { position: 'relative', paddingTop: 6 },
  stageTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 12 },
  stageSurface: { width: '100%' },
  stageContent: { paddingVertical: 14, paddingHorizontal: 8 },
  showcaseStack: { gap: 10, alignItems: 'center' },
  body: { fontFamily: BODY_FONT, color: PAPER.cream, fontSize: 14.5, lineHeight: 21, flexShrink: 1 },
  cardsRow: { flexDirection: 'row', gap: 7, justifyContent: 'center' },
  cardSlot: { width: 76, height: 102 },
  cardSlotCompact: { width: 62, height: 83 },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1.5, backgroundColor: PAPER.navySurface, maxWidth: 380 },
  verdictLight: { backgroundColor: PAPER.cream, ...PAPER_SHADOW.sm },
  verdictMark: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900' },
  verdictText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '700', color: PAPER.cream, flexShrink: 1 },
  iconsRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
  iconItem: { alignItems: 'center', gap: 6, width: 84 },
  iconCircle: { width: 56, height: 56, borderRadius: 28, backgroundColor: PAPER.cream, borderWidth: 2, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  iconCircleCompact: { width: 48, height: 48, borderRadius: 24 },
  iconCircleLight: { backgroundColor: PAPER.stickerWhite, borderWidth: 2, borderColor: PAPER.kraftRim },
  iconLabel: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.cream, textAlign: 'center' },
  quizBlock: { gap: 8, alignItems: 'stretch' },
  answers: { flexDirection: 'row', gap: 10 },
  answer: { position: 'relative', flex: 1, paddingVertical: 15, borderRadius: 12, borderWidth: 2, borderBottomWidth: 5, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  answerYes: { backgroundColor: '#EDF6F2', borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark },
  answerNo: { backgroundColor: '#FDF0EE', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  answerStitch: { position: 'absolute', top: 3.5, right: 3.5, bottom: 3.5, left: 3.5, borderRadius: 8, borderWidth: 1.2, borderStyle: 'dashed' },
  answerText: { fontFamily: DISPLAY_FONT, fontSize: 17.5, fontWeight: '900', letterSpacing: 1 },
  quizSkipBtn: { alignSelf: 'center', minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  quizSkipText: { fontFamily: BODY_FONT, color: DARK.muted, fontSize: 13, fontWeight: '700' },
  feedback: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 12, padding: 12, gap: 6, backgroundColor: DARK.stage },
  feedbackCorrect: { borderColor: '#1D9A5C', backgroundColor: 'rgba(29, 154, 92, 0.22)' },
  feedbackWrong: { borderColor: PAPER.gold, backgroundColor: DARK.stage },
  feedbackTitle: { fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', flexShrink: 1 },
  footer: { padding: 14, paddingTop: 10, gap: 10, borderTopWidth: 1.2, borderStyle: 'dashed', borderTopColor: 'rgba(242, 199, 68, 0.24)', backgroundColor: 'rgba(18, 28, 38, 0.45)' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, minHeight: 6 },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: 'rgba(251, 246, 234, 0.22)' },
  dotOn: { width: 18, backgroundColor: PAPER.gold },
  dotDone: { backgroundColor: PAPER.goldDark },
  footerButtons: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  back: { position: 'relative', minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraft, borderBottomColor: PAPER.corrugated, backgroundColor: PAPER.navySurface },
  backText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '800', fontSize: 13.5 },
  ctaWrap: { flex: 1 },
  ctaText: { fontFamily: DISPLAY_FONT, color: INK, fontWeight: '900', fontSize: 15.5, letterSpacing: 1.3, textTransform: 'uppercase' },
});

export default MechanicIntro;
