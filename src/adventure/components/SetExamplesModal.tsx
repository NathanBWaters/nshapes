/**
 * World 1-1 Guided Onboarding & Visual Match Examples Modal (`tooltip` -> `valid` -> `invalid` -> `quiz` / `combined`).
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import SvgDefault from 'react-native-svg';
import CardView from '@/components/Card';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, PaperRibbon, PaperSticker, PaperTextureLayer, StitchedButton, WashiTape } from '@/components/papercraft';
import { SCREEN_INSTANT, useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { useColorblind } from '@/utils/cardColors';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, OVERLAP, STAGGER, reducedFadeMs, stayDelay, stayTiming } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, Card, CharacterName } from '@/types';
import { FIGHTERS } from '../data/fighters';
import {
  EXAMPLE_ROTATE_MS, demoCardToCard, describeExampleCards, explainQuizQuestion, getSetExampleGuide,
  resolveExampleRowCards, type ExampleTraitChip, type SetExampleGuideId, type SetExampleRow,
} from '../data/setExamples';
import { LivingBreath } from './CompanionBubble';
import { NO_INSETS, cancelAll, insetStitchStyle } from './storybookChrome';
import { INK, PopIn, TactilePressable } from './ui';

const NOOP = () => {};
const CAN_RENDER_SVG_CARDS =
  typeof (SvgDefault as unknown) === 'function' || typeof (SvgDefault as unknown) === 'string'
  || (typeof (SvgDefault as unknown) === 'object' && SvgDefault !== null && '$$typeof' in (SvgDefault as object));
const SHORT_FIGHTER_NAME: Record<string, string> = Object.fromEntries(FIGHTERS.map(f => [f.name, f.shortName]));

const VALID_GREEN = '#1D9A5C';
const VALID_GREEN_DARK = '#136D40';
const VALID_TINT = '#EAF7F0';
const VALID_BORDER = '#8CD1AE';
const INVALID_RED = '#D63333';
const INVALID_RED_DARK = '#991B1B';
const INVALID_TINT = '#FDF0EE';
const INVALID_BORDER = '#E8A5A1';

export type ExamplesStage = 'tooltip' | 'valid' | 'invalid' | 'quiz' | 'combined';

interface ModalSessionState {
  sessionKey: string; stage: ExamplesStage; quizIndex: number; quizSelection: boolean | null;
  quizCorrectCount: number; quizOutcomes: ('correct' | 'wrong')[];
}

const initialStageFor = (guideId: SetExampleGuideId | null, reviewMode: boolean): ExamplesStage => {
  if (!guideId) return 'combined';
  const guide = getSetExampleGuide(guideId);
  return !guide.stepped ? 'combined' : !reviewMode && guide.introTooltip ? 'tooltip' : 'valid';
};

const createInitialSession = (sessionKey: string, guideId: SetExampleGuideId | null, reviewMode: boolean): ModalSessionState => ({
  sessionKey, stage: initialStageFor(guideId, reviewMode), quizIndex: 0, quizSelection: null, quizCorrectCount: 0, quizOutcomes: [],
});

const usePopEntrance = (active: boolean, triggerKey: string, fromY: number, fromS: number, delay: number, reduced: boolean) => {
  const o = useSharedValue(SCREEN_INSTANT ? 1 : 0);
  const y = useSharedValue(SCREEN_INSTANT || reduced ? 0 : fromY);
  const s = useSharedValue(SCREEN_INSTANT || reduced ? 1 : fromS);
  useEffect(() => {
    if (!active) return;
    cancelAll(o, y, s);
    if (SCREEN_INSTANT) { o.value = 1; y.value = 0; s.value = 1; return; }
    o.value = 0; y.value = reduced ? 0 : fromY; s.value = reduced ? 1 : fromS;
    const oAnim = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
    o.value = !reduced && delay > 0 ? stayDelay(delay, oAnim) : oAnim;
    if (!reduced) {
      const yAnim = withTiming(0, { duration: MS.quick, easing: EASE.enter });
      const sAnim = withTiming(1, { duration: MS.quick, easing: EASE.popSoft });
      y.value = delay > 0 ? withDelay(delay, yAnim) : yAnim;
      s.value = delay > 0 ? withDelay(delay, sAnim) : sAnim;
    }
    return () => cancelAll(o, y, s);
  }, [active, triggerKey, fromY, fromS, delay, reduced, o, y, s]);
  return useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }, { scale: s.value }] }));
};

const PreviewCardSlot: React.FC<{ card: Card; width: number; height: number; spaciousSingle: boolean }> = ({ card, width, height, spaciousSingle }) => (
  <View style={{ width, height }}>
    {CAN_RENDER_SVG_CARDS
      ? <CardView card={card} onClick={NOOP} isPaused effects={false} spaciousSingle={spaciousSingle} />
      : <View style={st.fallbackCard}><Text style={st.fallbackCardText} numberOfLines={2}>{`${card.number} ${card.color} ${card.shape}`}</Text></View>}
  </View>
);

const CycleDots: React.FC<{ rowId: string; count: number; activeIdx: number; valid: boolean }> = ({ rowId, count, activeIdx, valid }) => (
  <View testID={`set-example-cycle-${rowId}`} style={st.cycleDots} accessibilityLabel={`Example ${activeIdx + 1} of ${count}`}>
    {Array.from({ length: count }, (_, idx) => (
      <View key={idx} style={[st.cycleDot, idx === activeIdx && (valid ? st.cycleDotActiveValid : st.cycleDotActiveInvalid)]} />
    ))}
  </View>
);

const SpeakerStickerBadge: React.FC<{ fighter: CharacterName; speakerShort: string; size: number; seedKey: string; active: boolean }> = ({
  fighter, speakerShort, size, seedKey, active,
}) => {
  const textScale = useTextScale();
  return (
    <>
      <LivingBreath seedKey={seedKey} size={size} amplitude={0.024} active={active}>
        <PaperSticker borderPx={2.2} showShadow>
          <FighterAvatar character={fighter} size={size} mood="idle" emotion="aha_hint" animate={false} lightweight closeup="face" paperCutout={false} showStandeeBase={false} />
        </PaperSticker>
      </LivingBreath>
      <View style={st.speakerTag}><Text style={[st.speakerTagText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{speakerShort}</Text></View>
    </>
  );
};

const TraitVerdictChip: React.FC<{ chip: ExampleTraitChip; rowValid: boolean; compact: boolean }> = ({ chip, rowValid, compact }) => {
  const textScale = useTextScale();
  const isFail = chip.ruleTag === 'fail';
  const variant = isFail ? 'fail' : !rowValid ? 'muted' : chip.ruleTag === 'diff' ? 'diff' : 'same';
  const mark = isFail ? '✗' : '✓';
  const chipFontSize = scaleText(11, textScale);
  return (
    <View style={[st.chip, compact && st.chipCompact, CHIP_BOX[variant]]}>
      <Text style={[st.chipText, compact && st.chipTextCompact, CHIP_TEXT[variant], { fontSize: chipFontSize, lineHeight: Math.round(chipFontSize * 1.3) }]}>
        {isFail ? `${mark} ` : ''}{chip.prefix ? `${chip.prefix}: ` : ''}{chip.text}{!isFail && chip.prefix ? ` ${mark}` : ''}
      </Text>
    </View>
  );
};

const ExampleStripRow: React.FC<{
  row: SetExampleRow; attributes: readonly AttributeName[]; index: number; stageKey: string; immediateEntrance?: boolean;
  rotationTick: number; colorblind: boolean; reduced: boolean; cardWidth: number; cardHeight: number; compact: boolean;
}> = ({ row, attributes, index, stageKey, immediateEntrance = false, rotationTick, colorblind, reduced, cardWidth, cardHeight, compact }) => {
  const textScale = useTextScale();
  const rowDelay = (immediateEntrance ? 0 : OVERLAP.uiContentMs) + index * STAGGER.card;
  const rowAnim = usePopEntrance(true, `${stageKey}-${index}`, 8, 1, rowDelay, reduced);
  const badgeAnim = usePopEntrance(true, `${stageKey}-${index}`, 0, 0.72, reduced ? rowDelay : rowDelay + OVERLAP.primaryMs, reduced);
  const swapO = useSharedValue(1);
  const prevVariantIdxRef = useRef<number | null>(null);

  const variantCount = row.variants?.length ?? 1;
  const activeVariantIdx = variantCount > 1 ? ((rotationTick % variantCount) + variantCount) % variantCount : 0;
  const activeDemoCards = useMemo(() => resolveExampleRowCards(row, rotationTick), [row, rotationTick]);
  const cards = useMemo(() => activeDemoCards.map((c, idx) => demoCardToCard(c, `${row.id}-${activeVariantIdx}-${idx}`)), [activeDemoCards, row.id, activeVariantIdx]);
  const chips = useMemo(() => describeExampleCards(activeDemoCards, attributes, colorblind), [activeDemoCards, attributes, colorblind]);
  const hasNumber = attributes.includes('number');

  useEffect(() => {
    if (prevVariantIdxRef.current === null || prevVariantIdxRef.current === activeVariantIdx) {
      prevVariantIdxRef.current = activeVariantIdx; return;
    }
    prevVariantIdxRef.current = activeVariantIdx;
    if (SCREEN_INSTANT || reduced) { swapO.value = 1; return; }
    cancelAnimation(swapO);
    swapO.value = 0.45;
    swapO.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
    return () => cancelAnimation(swapO);
  }, [activeVariantIdx, reduced, swapO]);

  const swapAnim = useAnimatedStyle(() => ({ opacity: swapO.value }));
  return (
    <Animated.View
      testID={`set-example-row-${row.id}`}
      accessibilityLabel={`${row.valid ? 'Valid match' : 'Not a match'}: ${chips.map(c => (c.prefix ? `${c.prefix} ${c.text}` : c.text)).join(', ')}`}
      style={[st.exampleRow, row.valid ? st.exampleRowValid : st.exampleRowInvalid, compact && st.exampleRowCompact, rowAnim]}
    >
      {row.categoryLabel ? (
        <View style={st.categoryHeaderRow}>
          <Text style={[st.categoryLabel, { color: row.valid ? VALID_GREEN_DARK : INVALID_RED_DARK, fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{row.categoryLabel}</Text>
          {variantCount > 1 && <CycleDots rowId={row.id} count={variantCount} activeIdx={activeVariantIdx} valid={row.valid} />}
        </View>
      ) : null}
      <View style={st.exampleTopLine}>
        <Animated.View style={[st.cardsCluster, compact && st.cardsClusterCompact, swapAnim]} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {cards.map(c => <PreviewCardSlot key={c.id} card={c} width={cardWidth} height={cardHeight} spaciousSingle={!hasNumber} />)}
        </Animated.View>
        <Animated.View testID={`set-example-mark-${row.valid ? 'valid' : 'invalid'}`} style={[st.verdictStamp, compact && st.verdictStampCompact, row.valid ? st.verdictStampValid : st.verdictStampInvalid, badgeAnim]}>
          <Text style={[st.verdictStampGlyph, compact && st.verdictStampGlyphCompact]}>{row.valid ? '✓' : '✗'}</Text>
        </Animated.View>
      </View>
      <View style={st.chipsFooterRow}>
        <Animated.View style={[st.chipsRow, swapAnim]}>
          {chips.map(chip => <TraitVerdictChip key={chip.attr} chip={chip} rowValid={row.valid} compact={compact || attributes.length >= 3} />)}
        </Animated.View>
        {!row.categoryLabel && variantCount > 1 && <CycleDots rowId={row.id} count={variantCount} activeIdx={activeVariantIdx} valid={row.valid} />}
      </View>
    </Animated.View>
  );
};

export interface SetExamplesModalProps {
  guideId: SetExampleGuideId | null; fighter: CharacterName; reviewMode?: boolean; onDismiss: () => void;
}

const SetExamplesModal: React.FC<SetExamplesModalProps> = ({ guideId, fighter, reviewMode = false, onDismiss }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const appActive = useAppActive();
  const reduced = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();

  const [lastActive, setLastActive] = useState<{ guideId: SetExampleGuideId; reviewMode: boolean } | null>(() =>
    guideId ? { guideId, reviewMode } : null
  );
  const effectiveGuideId = guideId ?? lastActive?.guideId ?? null;
  const effectiveReviewMode = guideId ? reviewMode : (lastActive?.reviewMode ?? false);
  const currentSessionKey = guideId ? `${guideId}|${reviewMode ? 'review' : 'auto'}` : '';

  const [session, setSession] = useState<ModalSessionState>(() => createInitialSession(currentSessionKey, guideId, reviewMode));
  const [rotationTick, setRotationTick] = useState(0);

  useEffect(() => {
    if (!guideId) return;
    setLastActive({ guideId, reviewMode });
    setSession(prev => (prev.sessionKey === currentSessionKey ? prev : createInitialSession(currentSessionKey, guideId, reviewMode)));
    setRotationTick(0);
  }, [guideId, reviewMode, currentSessionKey]);

  const activeSession = guideId && session.sessionKey !== currentSessionKey ? createInitialSession(currentSessionKey, guideId, reviewMode) : session;
  const updateSession = useCallback(
    (updater: (base: ModalSessionState) => ModalSessionState) =>
      setSession(prev => updater(prev.sessionKey === currentSessionKey ? prev : createInitialSession(currentSessionKey, guideId, reviewMode))),
    [currentSessionKey, guideId, reviewMode]
  );

  const isOpen = Boolean(guideId);
  const activeGuide = effectiveGuideId ? getSetExampleGuide(effectiveGuideId) : null;
  const stage = activeSession.stage;
  const isTooltipStage = isOpen && stage === 'tooltip' && Boolean(activeGuide?.introTooltip);
  const tooltipModal = useModalMotion(isTooltipStage, { travelY: -12 });
  const { rendered: modalRendered, closing: sheetClosing, backdropStyle, panelStyle, contentStyle } = useModalMotion(isOpen && !isTooltipStage, { travelY: 20 });
  const showTooltip = Boolean(activeGuide?.introTooltip) && (isTooltipStage || (tooltipModal.rendered && !isOpen));
  const closing = showTooltip ? tooltipModal.closing : sheetClosing;
  const rendered = showTooltip || modalRendered;

  const dismissedRef = useRef(false);
  useEffect(() => { if (guideId) dismissedRef.current = false; }, [guideId]);

  const handleDismiss = useCallback(() => {
    if (dismissedRef.current || closing || !guideId) return;
    dismissedRef.current = true; sfx('confirm'); onDismiss();
  }, [closing, guideId, onDismiss]);

  const openQuizStage = useCallback((sound: 'click' | 'confirm') => {
    sfx(sound);
    updateSession(base => ({ ...base, stage: 'quiz', quizIndex: 0, quizSelection: null, quizCorrectCount: 0, quizOutcomes: [] }));
  }, [updateSession]);

  const handleTooltipNext = useCallback(() => {
    if (closing || !guideId) return;
    sfx('confirm'); setRotationTick(0);
    updateSession(base => ({ ...base, stage: 'valid' }));
  }, [closing, guideId, updateSession]);

  const handleStepAdvance = useCallback(() => {
    if (closing || !guideId || !activeGuide) return;
    if (stage === 'tooltip') return handleTooltipNext();
    if (stage === 'valid' && activeGuide.stepped) { sfx('confirm'); setRotationTick(0); updateSession(base => ({ ...base, stage: 'invalid' })); return; }
    if (stage === 'invalid' && activeGuide.stepped?.quiz && !effectiveReviewMode) return openQuizStage('confirm');
    handleDismiss();
  }, [closing, guideId, activeGuide, stage, handleTooltipNext, updateSession, effectiveReviewMode, openQuizStage, handleDismiss]);

  const handleQuizAnswer = useCallback((guessValid: boolean) => {
    if (closing || !guideId || !activeGuide?.stepped?.quiz || activeSession.quizSelection !== null) return;
    const q = activeGuide.stepped.quiz.questions[activeSession.quizIndex];
    if (!q) return;
    const isRight = guessValid === q.valid;
    sfx(isRight ? 'confirm' : 'click');
    updateSession(base => base.quizSelection !== null ? base : {
      ...base, quizSelection: guessValid, quizCorrectCount: base.quizCorrectCount + (isRight ? 1 : 0),
      quizOutcomes: [...base.quizOutcomes, isRight ? 'correct' : 'wrong'],
    });
  }, [closing, guideId, activeGuide, activeSession.quizSelection, activeSession.quizIndex, updateSession]);

  const handleQuizNext = useCallback(() => {
    if (closing || !guideId || !activeGuide?.stepped?.quiz) return;
    if (activeSession.quizIndex + 1 >= activeGuide.stepped.quiz.questions.length) return handleDismiss();
    sfx('click');
    updateSession(base => ({ ...base, quizIndex: base.quizIndex + 1, quizSelection: null }));
  }, [closing, guideId, activeGuide, activeSession.quizIndex, handleDismiss, updateSession]);

  useKeyboardNav({
    enabled: isOpen && !closing, priority: KEY_PRIORITY.MODAL,
    onConfirm: () => { if (stage === 'quiz') { if (activeSession.quizSelection !== null) handleQuizNext(); } else handleStepAdvance(); },
    onCancel: handleDismiss,
  });

  const activeStepRows: readonly SetExampleRow[] = useMemo(() => {
    if (!activeGuide) return [];
    if (stage === 'valid' && activeGuide.stepped) return activeGuide.stepped.validStep.rows;
    if (stage === 'invalid' && activeGuide.stepped) return activeGuide.stepped.invalidStep.rows;
    return stage === 'combined' ? activeGuide.rows : [];
  }, [activeGuide, stage]);

  const shouldRotate = isOpen && !closing && appActive && !reduced && (stage === 'valid' || stage === 'invalid') && activeStepRows.some(r => (r.variants?.length ?? 0) > 1);
  useEffect(() => {
    if (!shouldRotate) return;
    const unregister = registerInterval('SetExamplesModal:rotate');
    const id = setInterval(() => setRotationTick(t => t + 1), EXAMPLE_ROTATE_MS);
    return () => { clearInterval(id); unregister(); };
  }, [shouldRotate]);

  const fighterAnim = usePopEntrance(isOpen && !isTooltipStage, `${effectiveGuideId}-${stage}`, 8, 0.92, OVERLAP.uiContentMs + Math.min(3, activeStepRows.length) * STAGGER.card, reduced);

  if (!rendered || !activeGuide) return null;

  const isNarrow = winW < 360;
  const isWide = winW >= 560 && winW > winH;
  const isShortLandscape = winW > winH && winH < 500;
  const compact = isNarrow || winH < 700 || isShortLandscape;
  const threeTraits = activeGuide.attributes.length >= 3;
  const cardWidth = isNarrow ? 58 : compact ? 66 : threeTraits ? 72 : 76;
  const cardHeight = isNarrow ? 38 : compact ? 42 : threeTraits ? 43 : 48;
  const quizCardWidth = isNarrow ? 66 : compact ? 74 : 84;
  const quizCardHeight = isNarrow ? 44 : compact ? 48 : 54;
  const avatarSize = isShortLandscape ? 46 : isNarrow ? 50 : 58;
  const tooltipAvatarSize = isShortLandscape ? 52 : isNarrow ? 58 : 70;
  const speakerShort = SHORT_FIGHTER_NAME[fighter] ?? fighter;
  const pad = { top: Math.max(8, insets.top + 6), bottom: Math.max(8, insets.bottom + 6), left: Math.max(8, insets.left + 6), right: Math.max(8, insets.right + 6) };
  const modalMaxH = Math.max(260, winH - pad.top - pad.bottom);

  if (showTooltip && activeGuide.introTooltip) {
    const tip = activeGuide.introTooltip;
    return (
      <MotionModal visible={tooltipModal.rendered} interactive={!tooltipModal.closing} transparent onRequestClose={handleDismiss}>
        <View style={[st.tooltipOverlay, { paddingTop: pad.top + (isShortLandscape ? 4 : 6), paddingBottom: pad.bottom, paddingLeft: pad.left + 2, paddingRight: pad.right + 2 }, isWide && !isShortLandscape && st.tooltipOverlayWide]} pointerEvents={tooltipModal.closing ? 'none' : 'auto'}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.tooltipDimBackdrop, tooltipModal.backdropStyle]} />
          <Animated.View testID="tutorial-tooltip" role={tooltipModal.closing ? undefined : 'dialog'} aria-modal={!tooltipModal.closing} style={[st.tooltipCardOuter, isWide && !isShortLandscape && st.tooltipCardWide, tooltipModal.panelStyle]}>
            <View style={st.tooltipCard}>
              <PaperTextureLayer tone="navy" opacity={0.9} borderRadius={14} />
              <View pointerEvents="none" style={st.tooltipTopRim} />
              <View pointerEvents="none" style={st.tooltipStitch} />
              <Animated.View style={[st.tooltipInner, compact && st.tooltipInnerCompact, tooltipModal.contentStyle]}>
                <View style={st.tooltipRow}>
                  <View style={st.avatarCol}><SpeakerStickerBadge fighter={fighter} speakerShort={speakerShort} size={tooltipAvatarSize} seedKey={`tutorial-tooltip-${fighter}`} active={isOpen && !tooltipModal.closing} /></View>
                  <View style={st.tooltipCopyCol}>
                    <View style={st.tooltipHeaderRow}>
                      <Text style={[st.tooltipBadge, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{tip.badge}</Text>
                      <TactilePressable testID="set-examples-skip" onPress={handleDismiss} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={st.tooltipSkipBtn} accessibilityRole="button" accessibilityLabel="Skip examples">
                        <Text style={[st.tooltipSkipText, { fontSize: scaleText(12, textScale) }]}>Skip</Text>
                      </TactilePressable>
                    </View>
                    <Text testID="tutorial-tooltip-title" style={[st.tooltipTitle, { fontSize: scaleText(compact ? 14 : 16, textScale), lineHeight: Math.round(scaleText(compact ? 14 : 16, textScale) * 1.28) }]}>{tip.title}</Text>
                    <Text testID="tutorial-tooltip-body" style={[st.tooltipBody, { fontSize: scaleText(compact ? 12 : 13, textScale), lineHeight: Math.round(scaleText(compact ? 12 : 13, textScale) * 1.38) }]}>“{tip.body}”</Text>
                  </View>
                </View>
                <View style={st.tooltipFooter}>
                  <View style={st.tooltipBtnWrap}><StitchedButton testID="tutorial-tooltip-next" onPress={handleTooltipNext} variant="gold" size={compact ? 'sm' : 'md'} fullWidth label={tip.ctaLabel} textStyle={[st.ctaText, { fontSize: scaleText(15, textScale) }]} /></View>
                </View>
              </Animated.View>
            </View>
          </Animated.View>
        </View>
      </MotionModal>
    );
  }

  const stepped = activeGuide.stepped;
  const quizDef = stepped?.quiz;
  const currentStepDef = stage === 'valid' && stepped ? stepped.validStep : stage === 'invalid' && stepped ? stepped.invalidStep : null;
  const ribbonLabel = stage === 'quiz' && quizDef ? `QUESTION ${activeSession.quizIndex + 1} OF ${quizDef.questions.length}` : (currentStepDef?.ribbon ?? activeGuide.ribbon);
  const modalTitle = stage === 'quiz' && quizDef ? quizDef.title : (currentStepDef?.title ?? activeGuide.title);
  const activeQuestion = stage === 'quiz' && quizDef ? quizDef.questions[activeSession.quizIndex] : null;
  const activeQuizCards = activeQuestion ? activeQuestion.cards.map((c, idx) => demoCardToCard(c, `${activeQuestion.id}-${idx}`)) : [];
  const activeQuizChips = activeQuestion ? describeExampleCards(activeQuestion.cards, activeGuide.attributes, colorblind) : [];
  const quizAnswered = activeSession.quizSelection !== null;
  const quizGuessedRight = activeQuestion !== null && quizAnswered && activeSession.quizSelection === activeQuestion.valid;
  const isFinalQuizQuestion = Boolean(quizDef) && activeSession.quizIndex + 1 >= (quizDef?.questions.length ?? 0);
  const quizExplanation = activeQuestion && quizAnswered ? explainQuizQuestion(activeQuestion, activeGuide.attributes, colorblind) : '';

  const speakerLine = stage === 'quiz' && quizDef
    ? quizAnswered
      ? isFinalQuizQuestion ? `${activeSession.quizCorrectCount}/${quizDef.questions.length} — ${quizDef.completeSpeakerLine}`
        : quizGuessedRight ? 'Spot on! You read both cleanly.' : 'No worries — check the breakdown above and try the next one!'
      : quizDef.idleSpeakerLine
    : (currentStepDef?.speakerLine ?? activeGuide.speakerLine);

  const primaryCtaLabel = stage === 'quiz' && quizDef ? (isFinalQuizQuestion ? quizDef.completeCtaLabel : 'Next Question')
    : stage === 'invalid' && effectiveReviewMode ? 'Back to Board' : (currentStepDef?.ctaLabel ?? activeGuide.ctaLabel);

  const validRows = stage === 'combined' ? activeGuide.rows.filter(r => r.valid) : [];
  const invalidRows = stage === 'combined' ? activeGuide.rows.filter(r => !r.valid) : [];
  const stepTabs: { id: ExamplesStage; label: string }[] = stepped
    ? [{ id: 'valid', label: '1 Valid' }, { id: 'invalid', label: '2 Invalid' }, ...(stepped.quiz && !effectiveReviewMode ? [{ id: 'quiz' as const, label: '3 Quiz' }] : [])]
    : [];

  const renderStripRows = (rows: readonly SetExampleRow[], stageKey: string, opts: { offset?: number; immediate?: boolean; tick?: number } = {}) => (
    <View style={[st.rowsGroup, compact && st.rowsGroupCompact]}>
      {rows.map((row, idx) => (
        <ExampleStripRow
          key={row.id} row={row} attributes={activeGuide.attributes} index={(opts.offset ?? 0) + idx} stageKey={stageKey}
          immediateEntrance={opts.immediate} rotationTick={opts.tick ?? 0} colorblind={colorblind} reduced={reduced}
          cardWidth={cardWidth} cardHeight={cardHeight} compact={compact}
        />
      ))}
    </View>
  );

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={handleDismiss}>
      <View style={[st.overlay, { paddingTop: pad.top, paddingBottom: pad.bottom, paddingLeft: pad.left, paddingRight: pad.right }]} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]} />
        <Animated.View testID="set-examples-modal" role={closing ? undefined : 'dialog'} aria-modal={!closing} style={[st.panelWrap, { maxHeight: modalMaxH }, panelStyle]}>
          <WashiTape variant="gold" angle={-2} width={58} height={13} opacity={0.9} style={st.topTape} />
          <CorrugatedFrame innerTone="cream" stitched showStackedPages={false} framePadding={isNarrow ? 5 : 6} corrugatedDepth={5} radius={16} style={st.frameOuter} innerStyle={[st.frameInner, { maxHeight: modalMaxH - 12 }]}>
            <PaperTextureLayer tone="cream" opacity={0.44} />
            <Animated.View style={[st.bodyContainer, contentStyle]}>
              <View style={[st.header, compact && st.headerCompact]}>
                <View style={st.headerTopRow}>
                  <View style={st.headerTitleGroup}>
                    <PaperRibbon tone={activeGuide.id === 'number' ? 'teal' : stage === 'invalid' ? 'crimson' : 'gold'} size="xs" notches="right" label={ribbonLabel} style={st.ribbon} textStyle={[st.ribbonText, { fontSize: scaleText(11, textScale) }]} />
                    <Text testID="set-examples-title" style={[st.title, { fontSize: scaleText(compact ? 16 : 18, textScale), lineHeight: Math.round(scaleText(compact ? 16 : 18, textScale) * 1.2) }]}>{modalTitle}</Text>
                  </View>
                  <TactilePressable testID="set-examples-skip" onPress={handleDismiss} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} style={st.headerSkipBtn} accessibilityRole="button" accessibilityLabel="Skip examples">
                    <Text style={[st.headerSkipText, { fontSize: scaleText(12, textScale) }]}>Skip</Text>
                  </TactilePressable>
                </View>

                {stepTabs.length > 0 && (
                  <View style={st.stepPillsRow} testID="set-examples-steps">
                    {stepTabs.map(tab => {
                      const active = tab.id === stage;
                      const done = (tab.id === 'valid' && (stage === 'invalid' || stage === 'quiz')) || (tab.id === 'invalid' && stage === 'quiz');
                      return (
                        <View key={tab.id} style={[st.stepPill, active && st.stepPillActive, done && st.stepPillDone]}>
                          <Text style={[st.stepPillText, active && st.stepPillTextActive, done && st.stepPillTextDone, { fontSize: scaleText(11, textScale) }]}>{done ? `✓ ${tab.label}` : tab.label}</Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {stage !== 'quiz' ? (
                  <View testID="set-examples-rule-box" style={[st.ruleBox, compact && st.ruleBoxCompact]}>
                    {stage !== 'invalid' && (
                      <View style={st.ruleLine}>
                        <Text style={[st.ruleLead, compact && st.ruleLeadCompact, { fontSize: scaleText(compact ? 11 : 12, textScale) }]}>{currentStepDef?.ruleLead ?? (activeGuide.attributes.length === 1 ? 'Pick 3 cards:' : 'Every trait:')}</Text>
                        <View style={[st.ruleHighlightPill, st.rulePillSame]}><Text style={[st.rulePillSameText, { fontSize: scaleText(11, textScale) }]}>ALL THE SAME</Text></View>
                        <Text style={[st.ruleOr, compact && st.ruleLeadCompact, { fontSize: scaleText(11.5, textScale) }]}>or</Text>
                        <View style={[st.ruleHighlightPill, st.rulePillDiff]}><Text style={[st.rulePillDiffText, { fontSize: scaleText(11, textScale) }]}>ALL DIFFERENT</Text></View>
                      </View>
                    )}
                    {(stage === 'invalid' || stage === 'combined') && (
                      <View style={st.ruleWrongPill}>
                        <Text style={[st.ruleWrongText, compact && st.ruleWrongTextCompact, { fontSize: scaleText(11, textScale) }]}>✗ {currentStepDef?.wrongRuleLabel ?? activeGuide.wrongRuleLabel}</Text>
                      </View>
                    )}
                  </View>
                ) : quizDef ? (
                  <View style={st.quizProgressRow} testID="set-quiz-progress">
                    {quizDef.questions.map((q, idx) => {
                      const outcome = activeSession.quizOutcomes[idx];
                      return (
                        <View key={q.id} style={[st.quizDot, idx === activeSession.quizIndex && st.quizDotCurrent, outcome === 'correct' && st.quizDotCorrect, outcome === 'wrong' && st.quizDotWrong]}>
                          <Text style={[st.quizDotText, (outcome === 'correct' || outcome === 'wrong') && st.quizDotTextFilled, { fontSize: scaleText(11, textScale) }]}>
                            {outcome === 'correct' ? '✓' : outcome === 'wrong' ? '•' : `${idx + 1}`}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              <ScrollView style={st.rowsScroll} contentContainerStyle={[st.rowsContent, compact && st.rowsContentCompact]} bounces={false} showsVerticalScrollIndicator={false}>
                {stage === 'quiz' && activeQuestion && quizDef ? (
                  <View style={[st.quizPanel, compact && st.quizPanelCompact]} testID="set-quiz-panel">
                    <Text testID="set-quiz-prompt" style={[st.quizPrompt, { fontSize: scaleText(compact ? 14 : 15.5, textScale) }]}>{quizDef.prompt}</Text>
                    <View style={[st.quizCardsRow, compact && st.quizCardsRowCompact]} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                      {activeQuizCards.map(c => <PreviewCardSlot key={c.id} card={c} width={quizCardWidth} height={quizCardHeight} spaciousSingle />)}
                    </View>
                    {!quizAnswered ? (
                      <View style={st.quizChoiceBlock}>
                        <View style={st.quizChoiceRow}>
                          <TactilePressable testID="set-quiz-valid" onPress={() => handleQuizAnswer(true)} accessibilityRole="button" accessibilityLabel="Valid match" style={[st.quizChoiceBtn, st.quizChoiceValid]}><Text style={[st.quizChoiceText, { fontSize: scaleText(14, textScale) }]}>✓ Valid</Text></TactilePressable>
                          <TactilePressable testID="set-quiz-invalid" onPress={() => handleQuizAnswer(false)} accessibilityRole="button" accessibilityLabel="Not valid" style={[st.quizChoiceBtn, st.quizChoiceInvalid]}><Text style={[st.quizChoiceText, { fontSize: scaleText(14, textScale) }]}>✗ Not Valid</Text></TactilePressable>
                        </View>
                        <TactilePressable testID="set-quiz-skip" onPress={handleDismiss} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityLabel="Skip quiz" style={st.quizSkipBtn}>
                          <Text style={[st.quizSkipText, { fontSize: scaleText(12, textScale) }]}>Skip Quiz ›</Text>
                        </TactilePressable>
                      </View>
                    ) : (
                      <PopIn key={`fb-${activeQuestion.id}`}>
                        <View testID="set-quiz-feedback" style={[st.quizFeedbackBox, quizGuessedRight ? st.quizFeedbackValid : st.quizFeedbackInvalid]}>
                          <Text testID="set-quiz-feedback-heading" style={[st.quizFeedbackHeading, { color: quizGuessedRight ? VALID_GREEN_DARK : INVALID_RED_DARK, fontSize: scaleText(13, textScale) }]}>
                            {quizGuessedRight
                              ? (activeQuestion.valid ? '✓ Correct! That’s a valid match!' : '✓ Correct! Good catch — that’s NOT a match!')
                              : (activeQuestion.valid ? '✗ Not quite — that one IS a match!' : '✗ Not quite — that one is NOT a match!')}
                          </Text>
                          <View style={st.chipsRow}>{activeQuizChips.map(chip => <TraitVerdictChip key={chip.attr} chip={chip} rowValid={activeQuestion.valid} compact={compact} />)}</View>
                          <Text testID="set-quiz-explanation" style={[st.quizExplanation, { fontSize: scaleText(compact ? 11.5 : 12.5, textScale), lineHeight: Math.round(scaleText(compact ? 11.5 : 12.5, textScale) * 1.38) }]}>{quizExplanation}</Text>
                        </View>
                      </PopIn>
                    )}
                  </View>
                ) : stage === 'valid' || stage === 'invalid' ? (
                  renderStripRows(activeStepRows, `${activeGuide.id}-${stage}`, { immediate: stage === 'invalid', tick: rotationTick })
                ) : (
                  <>
                    <View style={st.sectionHeaderRow}><Text style={[st.sectionLabel, { color: VALID_GREEN_DARK, fontSize: scaleText(11, textScale) }]}>✓ VALID MATCHES ({validRows.length})</Text></View>
                    {renderStripRows(validRows, `${activeGuide.id}-combined`)}
                    <View style={[st.sectionHeaderRow, st.sectionHeaderInvalid]}><Text style={[st.sectionLabel, { color: INVALID_RED_DARK, fontSize: scaleText(11, textScale) }]}>✗ NOT A MATCH — ONLY 2 OF ONE THING ({invalidRows.length})</Text></View>
                    {renderStripRows(invalidRows, `${activeGuide.id}-combined`, { offset: validRows.length })}
                  </>
                )}
              </ScrollView>

              <View style={[st.footer, compact && st.footerCompact]}>
                {!isShortLandscape && (
                  <View style={st.speakerStrip} testID="set-examples-speaker">
                    <View style={st.speechBubble}>
                      <PaperTextureLayer tone="navy" opacity={0.86} borderRadius={10} />
                      <View pointerEvents="none" style={st.speechStitch} />
                      <View pointerEvents="none" style={st.speechTailRight} />
                      <Text testID="set-examples-speaker-text" style={[st.speechText, { fontSize: scaleText(isNarrow ? 11 : 12, textScale), lineHeight: Math.round(scaleText(isNarrow ? 11 : 12, textScale) * 1.38) }]}>“{speakerLine}”</Text>
                    </View>
                    <Animated.View style={[st.avatarWrap, fighterAnim]}>
                      <SpeakerStickerBadge fighter={fighter} speakerShort={speakerShort} size={avatarSize} seedKey={`set-examples-${fighter}`} active={isOpen && !closing} />
                    </Animated.View>
                  </View>
                )}

                <View style={isShortLandscape ? st.landscapeCtaRow : undefined}>
                  {isShortLandscape && (
                    <View style={st.landscapeAvatarRow} testID="set-examples-speaker">
                      <FighterAvatar character={fighter} size={avatarSize} mood="idle" emotion="aha_hint" animate={false} lightweight closeup="face" paperCutout={false} showStandeeBase={false} />
                      <Text testID="set-examples-speaker-text" style={[st.landscapeSpeechText, { fontSize: scaleText(11, textScale) }]} numberOfLines={2}>“{speakerLine}”</Text>
                    </View>
                  )}
                  {stage === 'quiz' ? (
                    quizAnswered ? (
                      <View style={isShortLandscape ? st.landscapeBtnWrap : undefined}>
                        <StitchedButton testID={isFinalQuizQuestion ? 'set-examples-cta' : 'set-quiz-next'} onPress={handleQuizNext} variant="gold" size={isShortLandscape ? 'sm' : 'md'} fullWidth label={primaryCtaLabel} textStyle={[st.ctaText, { fontSize: scaleText(15, textScale) }]} />
                      </View>
                    ) : null
                  ) : (
                    <View style={[st.ctaStack, isShortLandscape && st.landscapeBtnWrap]}>
                      <StitchedButton testID="set-examples-cta" onPress={handleStepAdvance} variant="gold" size={isShortLandscape ? 'sm' : 'md'} fullWidth label={primaryCtaLabel} textStyle={[st.ctaText, { fontSize: scaleText(15, textScale) }]} />
                      {effectiveReviewMode && stage === 'valid' ? (
                        <TactilePressable testID="set-examples-close-review" onPress={handleDismiss} translateY={BTN_PRESS.smallTranslateY} style={st.reviewSecondaryBtn} accessibilityRole="button" accessibilityLabel="Back to board"><Text style={[st.reviewSecondaryText, { fontSize: scaleText(11.5, textScale) }]}>Back to Board</Text></TactilePressable>
                      ) : effectiveReviewMode && stage === 'invalid' && quizDef ? (
                        <TactilePressable testID="set-examples-try-quiz" onPress={() => { if (!closing && guideId) openQuizStage('click'); }} translateY={BTN_PRESS.smallTranslateY} style={st.reviewSecondaryBtn} accessibilityRole="button" accessibilityLabel={`Try the ${quizDef.questions.length}-question quiz`}><Text style={[st.reviewSecondaryText, { fontSize: scaleText(11.5, textScale) }]}>Try {quizDef.questions.length}-Question Quiz</Text></TactilePressable>
                      ) : null}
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

const st = StyleSheet.create({
  tooltipOverlay: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  tooltipDimBackdrop: { backgroundColor: 'rgba(14, 21, 29, 0.08)' },
  tooltipOverlayWide: { alignItems: 'flex-start' },
  tooltipCardOuter: { width: '100%', maxWidth: 420, ...PAPER_SHADOW.lg },
  tooltipCardWide: { maxWidth: 380 },
  tooltipCard: { position: 'relative', backgroundColor: '#1F2E42', borderRadius: 15, borderWidth: 2, borderBottomWidth: 4, borderColor: '#131D2B', overflow: 'hidden' },
  tooltipTopRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 2, backgroundColor: 'rgba(255, 241, 184, 0.25)', zIndex: 2 },
  tooltipStitch: { ...insetStitchStyle(4, 11, 'rgba(242, 199, 68, 0.42)', 1.2), zIndex: 2 },
  tooltipInner: { position: 'relative', zIndex: 3, paddingHorizontal: 13, paddingTop: 12, paddingBottom: 11, gap: 10 },
  tooltipInnerCompact: { paddingHorizontal: 10, paddingTop: 9, paddingBottom: 9, gap: 8 },
  tooltipRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minWidth: 0 },
  avatarCol: { alignItems: 'center', flexShrink: 0 },
  tooltipCopyCol: { flex: 1, minWidth: 0, gap: 3 },
  tooltipHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  tooltipBadge: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: PAPER.gold, textTransform: 'uppercase', flexShrink: 1 },
  tooltipSkipBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1.2, borderColor: 'rgba(250, 244, 230, 0.35)', backgroundColor: 'rgba(255, 255, 255, 0.1)', minHeight: 30, justifyContent: 'center' },
  tooltipSkipText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: '#FAF4E6' },
  tooltipTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FAF4E6', lineHeight: 20, flexShrink: 1 },
  tooltipBody: { fontFamily: BODY_FONT, fontWeight: '700', color: '#EDE6D6', lineHeight: 17.5, flexShrink: 1 },
  tooltipFooter: { flexDirection: 'row', justifyContent: 'flex-end' },
  tooltipBtnWrap: { minWidth: 132, width: '100%' },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backdrop: { backgroundColor: 'rgba(14, 21, 29, 0.68)' },
  panelWrap: { position: 'relative', width: '100%', maxWidth: 428, minHeight: 0, flexShrink: 1, paddingTop: 5 },
  frameOuter: { width: '100%', maxHeight: '100%', flexShrink: 1 },
  frameInner: { position: 'relative', flexShrink: 1, minHeight: 0, overflow: 'hidden' },
  topTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 20 },
  bodyContainer: { flexShrink: 1, minHeight: 0 },
  header: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6, gap: 6 },
  headerCompact: { paddingHorizontal: 9, paddingTop: 9, paddingBottom: 4, gap: 4 },
  headerTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
  headerTitleGroup: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, minWidth: 0 },
  headerSkipBtn: { minHeight: 34, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, borderWidth: 1.4, borderBottomWidth: 2.5, borderColor: '#BFA782', backgroundColor: '#F3E8D2', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  headerSkipText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: '#5A4632' },
  ribbon: { maxWidth: '100%' },
  ribbonText: { fontSize: 11, letterSpacing: 0.6 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1, lineHeight: 21 },
  stepPillsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  stepPill: { borderRadius: 999, borderWidth: 1, borderColor: '#CDB792', backgroundColor: '#F3E8D2', paddingHorizontal: 7, paddingVertical: 1.5 },
  stepPillActive: { backgroundColor: '#1F2E42', borderColor: '#131D2B' },
  stepPillDone: { backgroundColor: '#D8F3E8', borderColor: '#3BA17A' },
  stepPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.3, color: '#6C5943' },
  stepPillTextActive: { color: PAPER.gold },
  stepPillTextDone: { color: '#115B41' },
  ruleBox: { backgroundColor: '#FFFDF7', borderRadius: 10, borderWidth: 1.4, borderBottomWidth: 2.5, borderColor: '#D6C3A0', borderBottomColor: '#BEA67E', paddingHorizontal: 9, paddingVertical: 6, gap: 4, alignItems: 'center' },
  ruleBoxCompact: { paddingHorizontal: 7, paddingVertical: 4.5, gap: 3 },
  ruleLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 4 },
  ruleLead: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: INK, flexShrink: 1, textAlign: 'center' },
  ruleLeadCompact: { fontSize: 11 },
  ruleOr: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#6B5844' },
  ruleHighlightPill: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1.5, borderWidth: 1.2 },
  rulePillSame: { backgroundColor: '#D8F3E8', borderColor: '#2A8F6B' },
  rulePillSameText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.35, color: '#115B41' },
  rulePillDiff: { backgroundColor: '#FDEFC2', borderColor: '#C88D19' },
  rulePillDiffText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.35, color: '#7A4C05' },
  ruleWrongPill: { backgroundColor: '#FDE8E6', borderColor: '#D65A54', borderWidth: 1.2, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  ruleWrongText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.25, color: INVALID_RED_DARK, textAlign: 'center' },
  ruleWrongTextCompact: { fontSize: 11 },
  rowsScroll: { flexShrink: 1, minHeight: 0 },
  rowsContent: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8, gap: 5 },
  rowsContentCompact: { paddingHorizontal: 9, paddingTop: 2, paddingBottom: 6, gap: 4 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 2, marginTop: 1 },
  sectionHeaderInvalid: { marginTop: 5 },
  sectionLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.55, flexShrink: 1 },
  rowsGroup: { gap: 7 },
  rowsGroupCompact: { gap: 5 },
  exampleRow: { borderRadius: 10, borderWidth: 1.4, borderBottomWidth: 2.2, paddingHorizontal: 9, paddingVertical: 6.5, gap: 5 },
  exampleRowCompact: { paddingHorizontal: 7, paddingVertical: 5, gap: 4 },
  exampleRowValid: { backgroundColor: VALID_TINT, borderColor: VALID_BORDER, borderBottomColor: '#62B88C' },
  exampleRowInvalid: { backgroundColor: INVALID_TINT, borderColor: INVALID_BORDER, borderBottomColor: '#D4807B' },
  categoryHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  categoryLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.3, flexShrink: 1 },
  exampleTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardsCluster: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  cardsClusterCompact: { gap: 4 },
  fallbackCard: { flex: 1, borderRadius: 6, borderWidth: 1.2, borderColor: '#C9B79C', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', padding: 2 },
  fallbackCardText: { fontSize: 11, fontWeight: '800', color: INK, textAlign: 'center' },
  verdictStamp: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1.8, borderBottomWidth: 3, flexShrink: 0, ...PAPER_SHADOW.sm },
  verdictStampCompact: { width: 30, height: 30, borderRadius: 15 },
  verdictStampValid: { backgroundColor: VALID_GREEN, borderColor: '#56C88C', borderBottomColor: VALID_GREEN_DARK },
  verdictStampInvalid: { backgroundColor: INVALID_RED, borderColor: '#F27470', borderBottomColor: INVALID_RED_DARK },
  verdictStampGlyph: { fontFamily: DISPLAY_FONT, fontSize: 19, lineHeight: 21, fontWeight: '900', color: '#FFFFFF' },
  verdictStampGlyphCompact: { fontSize: 16, lineHeight: 18 },
  chipsFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, flexShrink: 1 },
  cycleDots: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  cycleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(72, 56, 38, 0.22)' },
  cycleDotActiveValid: { backgroundColor: VALID_GREEN_DARK },
  cycleDotActiveInvalid: { backgroundColor: INVALID_RED_DARK },
  chip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 6.5, paddingVertical: 1.5, maxWidth: '100%' },
  chipCompact: { paddingHorizontal: 5.5, paddingVertical: 1 },
  chipSame: { backgroundColor: '#D6F2E6', borderColor: '#3BA17A' },
  chipDiff: { backgroundColor: '#FCEEC2', borderColor: '#CFA034' },
  chipMutedPass: { backgroundColor: 'rgba(255, 255, 255, 0.78)', borderColor: '#C5B5A0' },
  chipFail: { backgroundColor: '#FADAD8', borderColor: INVALID_RED },
  chipText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', lineHeight: 14, flexShrink: 1 },
  chipTextCompact: { fontSize: 11, lineHeight: 14 },
  chipTextSame: { color: '#115B41' },
  chipTextDiff: { color: '#7A4C05' },
  chipTextMutedPass: { color: '#5C4D3D' },
  chipTextFail: { color: INVALID_RED_DARK },
  quizProgressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 2 },
  quizDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#C9B38D', backgroundColor: '#FFFDF7', alignItems: 'center', justifyContent: 'center' },
  quizDotCurrent: { borderColor: '#1F2E42', borderWidth: 2, backgroundColor: '#FDEFC2' },
  quizDotCorrect: { backgroundColor: VALID_GREEN, borderColor: VALID_GREEN_DARK },
  quizDotWrong: { backgroundColor: '#C87826', borderColor: '#8A4E10' },
  quizDotText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK },
  quizDotTextFilled: { color: '#FFFFFF' },
  quizPanel: { backgroundColor: '#FFFDF7', borderRadius: 12, borderWidth: 1.4, borderBottomWidth: 2.5, borderColor: '#D6C3A0', borderBottomColor: '#BEA67E', paddingHorizontal: 11, paddingVertical: 10, gap: 10, alignItems: 'center' },
  quizPanelCompact: { paddingHorizontal: 8, paddingVertical: 8, gap: 8 },
  quizPrompt: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  quizCardsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  quizCardsRowCompact: { gap: 6 },
  quizChoiceBlock: { width: '100%', alignItems: 'center', gap: 6 },
  quizChoiceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%' },
  quizSkipBtn: { paddingHorizontal: 10, paddingVertical: 4 },
  quizSkipText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: '#6C5943', textDecorationLine: 'underline' },
  quizChoiceBtn: { flex: 1, minHeight: 44, borderRadius: 11, borderWidth: 1.8, borderBottomWidth: 3.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8, ...PAPER_SHADOW.sm },
  quizChoiceValid: { backgroundColor: VALID_GREEN, borderColor: '#56C88C', borderBottomColor: VALID_GREEN_DARK },
  quizChoiceInvalid: { backgroundColor: INVALID_RED, borderColor: '#F27470', borderBottomColor: INVALID_RED_DARK },
  quizChoiceText: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.4 },
  quizFeedbackBox: { width: '100%', borderRadius: 10, borderWidth: 1.4, paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  quizFeedbackValid: { backgroundColor: VALID_TINT, borderColor: VALID_BORDER },
  quizFeedbackInvalid: { backgroundColor: INVALID_TINT, borderColor: INVALID_BORDER },
  quizFeedbackHeading: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900' },
  quizExplanation: { fontFamily: BODY_FONT, fontWeight: '700', color: INK, lineHeight: 16.5 },
  footer: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10, gap: 8, borderTopWidth: 1.2, borderStyle: 'dashed', borderTopColor: '#D2BC99', backgroundColor: '#F3E9D3' },
  footerCompact: { paddingHorizontal: 9, paddingTop: 5, paddingBottom: 8, gap: 6 },
  speakerStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  speechBubble: { position: 'relative', flex: 1, minWidth: 0, backgroundColor: '#1F2E42', borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#131D2B', paddingHorizontal: 10, paddingVertical: 7, ...PAPER_SHADOW.sm },
  speechStitch: insetStitchStyle(3, 7, 'rgba(242, 199, 68, 0.34)'),
  speechTailRight: { position: 'absolute', right: -5.5, top: '50%', marginTop: -5, width: 10, height: 10, backgroundColor: '#1F2E42', borderRightWidth: 1.5, borderTopWidth: 1.5, borderColor: '#131D2B', transform: [{ rotate: '45deg' }] },
  speechText: { position: 'relative', zIndex: 2, fontFamily: BODY_FONT, fontWeight: '700', color: PAPER.cream, lineHeight: 16, flexShrink: 1 },
  avatarWrap: { alignItems: 'center', flexShrink: 0, paddingRight: 2 },
  speakerTag: { marginTop: -6, backgroundColor: PAPER.cream, borderRadius: 5, borderWidth: 1.2, borderColor: '#B59B76', paddingHorizontal: 6, paddingVertical: 1, transform: [{ rotate: '-3deg' }], ...PAPER_SHADOW.sm },
  speakerTagText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.3, color: INK, textTransform: 'uppercase' },
  landscapeCtaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  landscapeAvatarRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  landscapeSpeechText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: INK, lineHeight: 14 },
  landscapeBtnWrap: { minWidth: 155 },
  ctaStack: { gap: 6 },
  reviewSecondaryBtn: { alignSelf: 'center', minHeight: 36, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 4 },
  reviewSecondaryText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: '#6C5943', textDecorationLine: 'underline' },
  ctaText: { fontFamily: DISPLAY_FONT, color: INK, fontWeight: '900', fontSize: 15, letterSpacing: 0.8, textTransform: 'uppercase' },
});

const CHIP_BOX = { fail: st.chipFail, muted: st.chipMutedPass, diff: st.chipDiff, same: st.chipSame } as const;
const CHIP_TEXT = { fail: st.chipTextFail, muted: st.chipTextMutedPass, diff: st.chipTextDiff, same: st.chipTextSame } as const;

export default SetExamplesModal;
