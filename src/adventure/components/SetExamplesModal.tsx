/**
 * World 1-1 Guided Onboarding & Visual Match Examples Modal:
 *
 * For World 1-1 (`color`, `shape`, `combine`), runs a calm, board-first stepped flow:
 *   1. `tooltip` — Board-visible character tutorial tooltip docked cleanly over the top
 *                  stage/HUD band so all 9 live cards stay 100% visible, giving context
 *                  and motivation before any modal opens.
 *   2. `valid`   — Simplified Valid Matches modal whose category cards update in place
 *                  every 1.5s (`EXAMPLE_ROTATE_MS`), gated on `useAppActive()` and
 *                  registered with `registerInterval(...)`.
 *   3. `invalid` — Simplified Invalid Matches modal showing 2-of-one + 1-of-another
 *                  rotating in place every 1.5s.
 *   4. `quiz`    — (`combine` only) 5-question "Do you think this one is valid?" mini-quiz
 *                  with instant colorblind-aware explanations before handing over play.
 *
 * World 1-5 (`number`) retains the single-view 3-valid / 2-invalid reference card.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import SvgDefault from 'react-native-svg';
import CardView from '@/components/Card';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import {
  CorrugatedFrame,
  PaperRibbon,
  PaperSticker,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
import { SCREEN_INSTANT, useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { useColorblind } from '@/utils/cardColors';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  ACCESSIBLE,
  EASE,
  MS,
  OVERLAP,
  STAGGER,
  STAYS,
} from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, CharacterName } from '@/types';
import { FIGHTERS } from '../data/fighters';
import {
  EXAMPLE_ROTATE_MS,
  demoCardToCard,
  describeExampleCards,
  explainQuizQuestion,
  getSetExampleGuide,
  resolveExampleRowCards,
  type ExampleTraitChip,
  type SetExampleGuideId,
  type SetExampleRow,
} from '../data/setExamples';
import { LivingBreath } from './CompanionBubble';
import { INK } from './ui';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const NOOP = () => {};

const CAN_RENDER_SVG_CARDS =
  typeof (SvgDefault as unknown) === 'function' ||
  typeof (SvgDefault as unknown) === 'string' ||
  (typeof (SvgDefault as unknown) === 'object' && SvgDefault !== null && '$$typeof' in (SvgDefault as object));

const SHORT_FIGHTER_NAME: Record<string, string> = Object.fromEntries(
  FIGHTERS.map(f => [f.name, f.shortName])
);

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
  sessionKey: string;
  stage: ExamplesStage;
  quizIndex: number;
  quizSelection: boolean | null;
  quizCorrectCount: number;
  quizOutcomes: ('correct' | 'wrong')[];
}

const initialStageFor = (guideId: SetExampleGuideId | null, reviewMode: boolean): ExamplesStage => {
  if (!guideId) return 'combined';
  const guide = getSetExampleGuide(guideId);
  if (!guide.stepped) return 'combined';
  if (!reviewMode && guide.introTooltip) return 'tooltip';
  return 'valid';
};

const createInitialSession = (
  sessionKey: string,
  guideId: SetExampleGuideId | null,
  reviewMode: boolean
): ModalSessionState => ({
  sessionKey,
  stage: initialStageFor(guideId, reviewMode),
  quizIndex: 0,
  quizSelection: null,
  quizCorrectCount: 0,
  quizOutcomes: [],
});

interface ExampleStripRowProps {
  row: SetExampleRow;
  attributes: readonly AttributeName[];
  index: number;
  stageKey: string;
  /** True when swapping steps inside an already-open modal (skip modal-open `OVERLAP.uiContentMs` delay) */
  immediateEntrance?: boolean;
  rotationTick: number;
  colorblind: boolean;
  reduced: boolean;
  cardWidth: number;
  cardHeight: number;
  compact: boolean;
}

const ExampleStripRow: React.FC<ExampleStripRowProps> = ({
  row,
  attributes,
  index,
  stageKey,
  immediateEntrance = false,
  rotationTick,
  colorblind,
  reduced,
  cardWidth,
  cardHeight,
  compact,
}) => {
  const skipAnim = SCREEN_INSTANT;
  const rowO = useSharedValue(skipAnim ? 1 : 0);
  const rowY = useSharedValue(skipAnim || reduced ? 0 : 8);
  const badgeS = useSharedValue(skipAnim || reduced ? 1 : 0.72);
  const badgeO = useSharedValue(skipAnim ? 1 : 0);
  const swapO = useSharedValue(1);
  const prevVariantIdxRef = useRef<number | null>(null);

  const variantCount = row.variants?.length ?? 1;
  const activeVariantIdx = variantCount > 1 ? ((rotationTick % variantCount) + variantCount) % variantCount : 0;
  const activeDemoCards = useMemo(
    () => resolveExampleRowCards(row, rotationTick),
    [row, rotationTick]
  );

  const cards = useMemo(
    () => activeDemoCards.map((c, idx) => demoCardToCard(c, `${row.id}-${activeVariantIdx}-${idx}`)),
    [activeDemoCards, row.id, activeVariantIdx]
  );
  const chips = useMemo(
    () => describeExampleCards(activeDemoCards, attributes, colorblind),
    [activeDemoCards, attributes, colorblind]
  );
  const hasNumber = attributes.includes('number');

  useEffect(() => {
    cancelAnimation(rowO);
    cancelAnimation(rowY);
    cancelAnimation(badgeS);
    cancelAnimation(badgeO);

    if (skipAnim) {
      rowO.value = 1;
      rowY.value = 0;
      badgeS.value = 1;
      badgeO.value = 1;
      return;
    }

    const rowDelay = (immediateEntrance ? 0 : OVERLAP.uiContentMs) + index * STAGGER.card;
    if (reduced) {
      rowY.value = 0;
      badgeS.value = 1;
      rowO.value = 0;
      badgeO.value = 0;
      rowO.value = withDelay(
        rowDelay,
        withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
      badgeO.value = withDelay(
        rowDelay,
        withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
    } else {
      rowO.value = 0;
      rowY.value = 8;
      badgeO.value = 0;
      badgeS.value = 0.72;
      rowO.value = withDelay(
        rowDelay,
        withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
      rowY.value = withDelay(
        rowDelay,
        withTiming(0, { duration: MS.quick, easing: EASE.enter })
      );
      const stampDelay = rowDelay + OVERLAP.primaryMs;
      badgeO.value = withDelay(
        stampDelay,
        withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
      badgeS.value = withDelay(
        stampDelay,
        withTiming(1, { duration: MS.quick, easing: EASE.popSoft })
      );
    }

    return () => {
      cancelAnimation(rowO);
      cancelAnimation(rowY);
      cancelAnimation(badgeS);
      cancelAnimation(badgeO);
    };
  }, [stageKey, index, immediateEntrance, reduced, skipAnim, rowO, rowY, badgeS, badgeO]);

  // Subtle crisp fade pulse when an in-place variant rotates
  useEffect(() => {
    if (prevVariantIdxRef.current === null) {
      prevVariantIdxRef.current = activeVariantIdx;
      return;
    }
    if (prevVariantIdxRef.current === activeVariantIdx) return;
    prevVariantIdxRef.current = activeVariantIdx;

    if (skipAnim || reduced) {
      swapO.value = 1;
      return;
    }
    cancelAnimation(swapO);
    swapO.value = 0.45;
    swapO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
    return () => cancelAnimation(swapO);
  }, [activeVariantIdx, reduced, skipAnim, swapO]);

  const rowAnim = useAnimatedStyle(() => ({
    opacity: rowO.value,
    transform: [{ translateY: rowY.value }],
  }));

  const badgeAnim = useAnimatedStyle(() => ({
    opacity: badgeO.value,
    transform: [{ scale: badgeS.value }],
  }));

  const swapAnim = useAnimatedStyle(() => ({
    opacity: swapO.value,
  }));

  const verdictLabel = row.valid ? 'Valid match' : 'Not a match';

  return (
    <Animated.View
      testID={`set-example-row-${row.id}`}
      accessibilityLabel={`${verdictLabel}: ${chips.map(c => (c.prefix ? `${c.prefix} ${c.text}` : c.text)).join(', ')}`}
      style={[
        st.exampleRow,
        row.valid ? st.exampleRowValid : st.exampleRowInvalid,
        compact && st.exampleRowCompact,
        rowAnim,
      ]}
    >
      {row.categoryLabel ? (
        <View style={st.categoryHeaderRow}>
          <Text
            style={[
              st.categoryLabel,
              { color: row.valid ? VALID_GREEN_DARK : INVALID_RED_DARK },
            ]}
            numberOfLines={1}
          >
            {row.categoryLabel}
          </Text>
          {variantCount > 1 ? (
            <View
              testID={`set-example-cycle-${row.id}`}
              style={st.cycleDots}
              accessibilityLabel={`Example ${activeVariantIdx + 1} of ${variantCount}`}
            >
              {Array.from({ length: variantCount }).map((_, idx) => (
                <View
                  key={idx}
                  style={[
                    st.cycleDot,
                    idx === activeVariantIdx && (row.valid ? st.cycleDotActiveValid : st.cycleDotActiveInvalid),
                  ]}
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={st.exampleTopLine}>
        <Animated.View
          style={[st.cardsCluster, compact && st.cardsClusterCompact, swapAnim]}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {cards.map(c => (
            <View
              key={c.id}
              style={{ width: cardWidth, height: cardHeight }}
            >
              {CAN_RENDER_SVG_CARDS ? (
                <CardView
                  card={c}
                  onClick={NOOP}
                  isPaused
                  effects={false}
                  spaciousSingle={!hasNumber}
                />
              ) : (
                <View style={st.fallbackCard}>
                  <Text style={st.fallbackCardText} numberOfLines={2}>
                    {`${c.number} ${c.color} ${c.shape}`}
                  </Text>
                </View>
              )}
            </View>
          ))}
        </Animated.View>

        <Animated.View
          testID={`set-example-mark-${row.valid ? 'valid' : 'invalid'}`}
          style={[
            st.verdictStamp,
            compact && st.verdictStampCompact,
            row.valid ? st.verdictStampValid : st.verdictStampInvalid,
            badgeAnim,
          ]}
        >
          <Text style={[st.verdictStampGlyph, compact && st.verdictStampGlyphCompact]}>
            {row.valid ? '✓' : '✗'}
          </Text>
        </Animated.View>
      </View>

      <View style={st.chipsFooterRow}>
        <Animated.View style={[st.chipsRow, swapAnim]}>
          {chips.map(chip => (
            <TraitVerdictChip
              key={chip.attr}
              chip={chip}
              rowValid={row.valid}
              compact={compact || attributes.length >= 3}
            />
          ))}
        </Animated.View>

        {!row.categoryLabel && variantCount > 1 ? (
          <View
            testID={`set-example-cycle-${row.id}`}
            style={st.cycleDots}
            accessibilityLabel={`Example ${activeVariantIdx + 1} of ${variantCount}`}
          >
            {Array.from({ length: variantCount }).map((_, idx) => (
              <View
                key={idx}
                style={[
                  st.cycleDot,
                  idx === activeVariantIdx && (row.valid ? st.cycleDotActiveValid : st.cycleDotActiveInvalid),
                ]}
              />
            ))}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
};

const TraitVerdictChip: React.FC<{
  chip: ExampleTraitChip;
  rowValid: boolean;
  compact: boolean;
}> = ({ chip, rowValid, compact }) => {
  const isFail = chip.ruleTag === 'fail';
  const isMutedPassOnInvalid = !rowValid && !isFail;
  const isDiff = chip.ruleTag === 'diff';

  const chipStyle = isFail
    ? st.chipFail
    : isMutedPassOnInvalid
      ? st.chipMutedPass
      : isDiff
        ? st.chipDiff
        : st.chipSame;

  const textStyle = isFail
    ? st.chipTextFail
    : isMutedPassOnInvalid
      ? st.chipTextMutedPass
      : isDiff
        ? st.chipTextDiff
        : st.chipTextSame;

  const mark = isFail ? '✗' : '✓';

  return (
    <View style={[st.chip, compact && st.chipCompact, chipStyle]}>
      <Text style={[st.chipText, compact && st.chipTextCompact, textStyle]}>
        {isFail ? `${mark} ` : ''}
        {chip.prefix ? `${chip.prefix}: ` : ''}
        {chip.text}
        {!isFail && chip.prefix ? ` ${mark}` : ''}
      </Text>
    </View>
  );
};

export interface SetExamplesModalProps {
  guideId: SetExampleGuideId | null;
  fighter: CharacterName;
  /** Opens directly on the Valid Matches card and allows returning to the board anytime without re-running the quiz. */
  reviewMode?: boolean;
  onDismiss: () => void;
}

const SetExamplesModal: React.FC<SetExamplesModalProps> = ({
  guideId,
  fighter,
  reviewMode = false,
  onDismiss,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const appActive = useAppActive();
  const reduced = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();

  const [lastActive, setLastActive] = useState<{
    guideId: SetExampleGuideId;
    reviewMode: boolean;
  } | null>(() => (guideId ? { guideId, reviewMode } : null));

  const effectiveGuideId = guideId ?? lastActive?.guideId ?? null;
  const effectiveReviewMode = guideId ? reviewMode : (lastActive?.reviewMode ?? false);
  const currentSessionKey = guideId ? `${guideId}|${reviewMode ? 'review' : 'auto'}` : '';

  const [session, setSession] = useState<ModalSessionState>(() =>
    createInitialSession(currentSessionKey, guideId, reviewMode)
  );
  const [rotationTick, setRotationTick] = useState(0);

  // Sync lastActive & session whenever a new guide opens
  useEffect(() => {
    if (!guideId) return;
    setLastActive({ guideId, reviewMode });
    setSession(prev =>
      prev.sessionKey === currentSessionKey
        ? prev
        : createInitialSession(currentSessionKey, guideId, reviewMode)
    );
    setRotationTick(0);
  }, [guideId, reviewMode, currentSessionKey]);

  const activeSession =
    guideId && session.sessionKey !== currentSessionKey
      ? createInitialSession(currentSessionKey, guideId, reviewMode)
      : session;

  const isOpen = Boolean(guideId);
  const activeGuide = effectiveGuideId ? getSetExampleGuide(effectiveGuideId) : null;
  const stage = activeSession.stage;
  const isTooltipStage = isOpen && stage === 'tooltip' && Boolean(activeGuide?.introTooltip);
  const isModalStageOpen = isOpen && !isTooltipStage;

  const { rendered: modalRendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(
    isModalStageOpen,
    {
      travelY: 20,
    }
  );
  const rendered = isTooltipStage || modalRendered;

  const dismissedRef = useRef(false);
  useEffect(() => {
    if (guideId) dismissedRef.current = false;
  }, [guideId]);

  const handleDismiss = useCallback(() => {
    if (dismissedRef.current || closing || !guideId) return;
    dismissedRef.current = true;
    sfx('confirm');
    onDismiss();
  }, [closing, guideId, onDismiss]);

  const handleTooltipNext = useCallback(() => {
    if (closing || !guideId) return;
    sfx('confirm');
    setRotationTick(0);
    setSession(prev => ({
      ...(prev.sessionKey === currentSessionKey
        ? prev
        : createInitialSession(currentSessionKey, guideId, reviewMode)),
      stage: 'valid',
    }));
  }, [closing, guideId, currentSessionKey, reviewMode]);

  const handleStepAdvance = useCallback(() => {
    if (closing || !guideId || !activeGuide) return;
    if (stage === 'tooltip') {
      handleTooltipNext();
      return;
    }
    if (stage === 'valid' && activeGuide.stepped) {
      sfx('confirm');
      setRotationTick(0);
      setSession(prev => ({
        ...(prev.sessionKey === currentSessionKey
          ? prev
          : createInitialSession(currentSessionKey, guideId, reviewMode)),
        stage: 'invalid',
      }));
      return;
    }
    if (stage === 'invalid' && activeGuide.stepped?.quiz && !effectiveReviewMode) {
      sfx('confirm');
      setSession(prev => ({
        ...(prev.sessionKey === currentSessionKey
          ? prev
          : createInitialSession(currentSessionKey, guideId, reviewMode)),
        stage: 'quiz',
        quizIndex: 0,
        quizSelection: null,
        quizCorrectCount: 0,
        quizOutcomes: [],
      }));
      return;
    }
    handleDismiss();
  }, [
    closing,
    guideId,
    activeGuide,
    stage,
    handleTooltipNext,
    currentSessionKey,
    reviewMode,
    effectiveReviewMode,
    handleDismiss,
  ]);

  const handleStartReviewQuiz = useCallback(() => {
    if (closing || !guideId || !activeGuide?.stepped?.quiz) return;
    sfx('click');
    setSession(prev => ({
      ...(prev.sessionKey === currentSessionKey
        ? prev
        : createInitialSession(currentSessionKey, guideId, reviewMode)),
      stage: 'quiz',
      quizIndex: 0,
      quizSelection: null,
      quizCorrectCount: 0,
      quizOutcomes: [],
    }));
  }, [closing, guideId, activeGuide, currentSessionKey, reviewMode]);

  const handleQuizAnswer = useCallback(
    (guessValid: boolean) => {
      if (closing || !guideId || !activeGuide?.stepped?.quiz) return;
      if (activeSession.quizSelection !== null) return;
      const question = activeGuide.stepped.quiz.questions[activeSession.quizIndex];
      if (!question) return;
      const isRight = guessValid === question.valid;
      sfx(isRight ? 'confirm' : 'click');
      setSession(prev => {
        const base =
          prev.sessionKey === currentSessionKey
            ? prev
            : createInitialSession(currentSessionKey, guideId, reviewMode);
        if (base.quizSelection !== null) return base;
        return {
          ...base,
          quizSelection: guessValid,
          quizCorrectCount: base.quizCorrectCount + (isRight ? 1 : 0),
          quizOutcomes: [...base.quizOutcomes, isRight ? 'correct' : 'wrong'],
        };
      });
    },
    [closing, guideId, activeGuide, activeSession.quizSelection, activeSession.quizIndex, currentSessionKey, reviewMode]
  );

  const handleQuizNext = useCallback(() => {
    if (closing || !guideId || !activeGuide?.stepped?.quiz) return;
    const total = activeGuide.stepped.quiz.questions.length;
    if (activeSession.quizIndex + 1 >= total) {
      handleDismiss();
      return;
    }
    sfx('click');
    setSession(prev => {
      const base =
        prev.sessionKey === currentSessionKey
          ? prev
          : createInitialSession(currentSessionKey, guideId, reviewMode);
      return {
        ...base,
        quizIndex: base.quizIndex + 1,
        quizSelection: null,
      };
    });
  }, [closing, guideId, activeGuide, activeSession.quizIndex, handleDismiss, currentSessionKey, reviewMode]);

  const handleKeyboardConfirm = useCallback(() => {
    if (stage === 'quiz') {
      if (activeSession.quizSelection !== null) handleQuizNext();
      return;
    }
    handleStepAdvance();
  }, [stage, activeSession.quizSelection, handleQuizNext, handleStepAdvance]);

  const handleKeyboardCancel = useCallback(() => {
    if (stage === 'combined' || effectiveReviewMode) {
      handleDismiss();
    }
  }, [stage, effectiveReviewMode, handleDismiss]);

  useKeyboardNav({
    enabled: isOpen && !closing,
    priority: KEY_PRIORITY.MODAL,
    onConfirm: handleKeyboardConfirm,
    onCancel: handleKeyboardCancel,
  });

  // In-place 1.5s rotation timer for stepped Valid / Invalid rows (battery-safe & appActive-gated)
  const activeStepRows: readonly SetExampleRow[] = useMemo(() => {
    if (!activeGuide) return [];
    if (stage === 'valid' && activeGuide.stepped) return activeGuide.stepped.validStep.rows;
    if (stage === 'invalid' && activeGuide.stepped) return activeGuide.stepped.invalidStep.rows;
    if (stage === 'combined') return activeGuide.rows;
    return [];
  }, [activeGuide, stage]);

  const shouldRotate =
    isOpen &&
    !closing &&
    appActive &&
    (stage === 'valid' || stage === 'invalid') &&
    activeStepRows.some(r => (r.variants?.length ?? 0) > 1);

  useEffect(() => {
    if (!shouldRotate) return;
    const unregister = registerInterval('SetExamplesModal:rotate');
    const id = setInterval(() => {
      setRotationTick(t => t + 1);
    }, EXAMPLE_ROTATE_MS);
    return () => {
      clearInterval(id);
      unregister();
    };
  }, [shouldRotate]);

  // Entrance motion for tooltip card
  const tooltipO = useSharedValue(SCREEN_INSTANT ? 1 : 0);
  const tooltipY = useSharedValue(SCREEN_INSTANT || reduced ? 0 : -10);
  const tooltipS = useSharedValue(SCREEN_INSTANT || reduced ? 1 : 0.94);

  useEffect(() => {
    if (!isOpen || !isTooltipStage) return;
    cancelAnimation(tooltipO);
    cancelAnimation(tooltipY);
    cancelAnimation(tooltipS);

    if (SCREEN_INSTANT) {
      tooltipO.value = 1;
      tooltipY.value = 0;
      tooltipS.value = 1;
      return;
    }

    if (reduced) {
      tooltipY.value = 0;
      tooltipS.value = 1;
      tooltipO.value = 0;
      tooltipO.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
    } else {
      tooltipO.value = 0;
      tooltipY.value = -10;
      tooltipS.value = 0.94;
      tooltipO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      tooltipY.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });
      tooltipS.value = withTiming(1, { duration: MS.quick, easing: EASE.popSoft });
    }

    return () => {
      cancelAnimation(tooltipO);
      cancelAnimation(tooltipY);
      cancelAnimation(tooltipS);
    };
  }, [isOpen, isTooltipStage, effectiveGuideId, reduced, tooltipO, tooltipY, tooltipS]);

  const tooltipAnim = useAnimatedStyle(() => ({
    opacity: tooltipO.value,
    transform: [{ translateY: tooltipY.value }, { scale: tooltipS.value }],
  }));

  // Cheerful staggered entrance for the bottom-right fighter portrait on modals
  const fighterO = useSharedValue(SCREEN_INSTANT ? 1 : 0);
  const fighterY = useSharedValue(SCREEN_INSTANT || reduced ? 0 : 8);
  const fighterS = useSharedValue(SCREEN_INSTANT || reduced ? 1 : 0.92);

  useEffect(() => {
    if (!isOpen || isTooltipStage) return;
    cancelAnimation(fighterO);
    cancelAnimation(fighterY);
    cancelAnimation(fighterS);

    if (SCREEN_INSTANT) {
      fighterO.value = 1;
      fighterY.value = 0;
      fighterS.value = 1;
      return;
    }

    const delay = OVERLAP.uiContentMs + Math.min(3, activeStepRows.length) * STAGGER.card;
    if (reduced) {
      fighterY.value = 0;
      fighterS.value = 1;
      fighterO.value = 0;
      fighterO.value = withDelay(
        delay,
        withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
    } else {
      fighterO.value = 0;
      fighterY.value = 8;
      fighterS.value = 0.92;
      fighterO.value = withDelay(
        delay,
        withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
      fighterY.value = withDelay(
        delay,
        withTiming(0, { duration: MS.quick, easing: EASE.enter })
      );
      fighterS.value = withDelay(
        delay,
        withTiming(1, { duration: MS.quick, easing: EASE.popSoft })
      );
    }

    return () => {
      cancelAnimation(fighterO);
      cancelAnimation(fighterY);
      cancelAnimation(fighterS);
    };
  }, [isOpen, isTooltipStage, effectiveGuideId, stage, activeStepRows.length, reduced, fighterO, fighterY, fighterS]);

  const fighterAnim = useAnimatedStyle(() => ({
    opacity: fighterO.value,
    transform: [{ translateY: fighterY.value }, { scale: fighterS.value }],
  }));

  if (!rendered || !activeGuide) return null;

  const isNarrow = winW < 360;
  const isWide = winW >= 560 && winW > winH;
  const isShortLandscape = winW > winH && winH < 500;
  const isTightHeight = winH < 700 || isShortLandscape;
  const compact = isNarrow || isTightHeight;
  const threeTraits = activeGuide.attributes.length >= 3;

  const cardWidth = isNarrow ? 58 : isTightHeight ? 66 : threeTraits ? 72 : 76;
  const cardHeight = isNarrow ? 38 : isTightHeight ? 42 : threeTraits ? 43 : 48;
  const quizCardWidth = isNarrow ? 66 : isTightHeight ? 74 : 84;
  const quizCardHeight = isNarrow ? 44 : isTightHeight ? 48 : 54;
  const avatarSize = isShortLandscape ? 46 : isNarrow ? 50 : 58;
  const tooltipAvatarSize = isShortLandscape ? 52 : isNarrow ? 58 : 70;
  const speakerShort = SHORT_FIGHTER_NAME[fighter] ?? fighter;

  const safePadTop = Math.max(8, insets.top + 6);
  const safePadBottom = Math.max(8, insets.bottom + 6);
  const safePadLeft = Math.max(8, insets.left + 6);
  const safePadRight = Math.max(8, insets.right + 6);
  const modalMaxH = Math.max(260, winH - safePadTop - safePadBottom);

  // ── STAGE 1: Board-First Character Tutorial Tooltip (live board 100% visible!) ──
  if (isTooltipStage && activeGuide.introTooltip) {
    const tip = activeGuide.introTooltip;
    return (
      <MotionModal
        visible={isTooltipStage}
        interactive={isTooltipStage}
        transparent
        onRequestClose={handleTooltipNext}
      >
        <View
          style={[
            st.tooltipOverlay,
            {
              paddingTop: isShortLandscape ? safePadTop + 4 : safePadTop + 6,
              paddingBottom: safePadBottom,
              paddingLeft: safePadLeft + 2,
              paddingRight: safePadRight + 2,
            },
            isWide && !isShortLandscape && st.tooltipOverlayWide,
          ]}
          pointerEvents={closing ? 'none' : 'auto'}
        >
          <Animated.View
            testID="tutorial-tooltip"
            role={closing ? undefined : 'dialog'}
            aria-modal={!closing}
            style={[
              st.tooltipCardOuter,
              isWide && !isShortLandscape && st.tooltipCardWide,
              tooltipAnim,
            ]}
          >
            <View style={st.tooltipCard}>
              <PaperTextureLayer tone="navy" opacity={0.9} borderRadius={14} />
              <View pointerEvents="none" style={st.tooltipTopRim} />
              <View pointerEvents="none" style={st.tooltipStitch} />

              <View style={[st.tooltipInner, compact && st.tooltipInnerCompact]}>
                <View style={st.tooltipRow}>
                  <View style={st.tooltipAvatarCol}>
                    <LivingBreath
                      seedKey={`tutorial-tooltip-${fighter}`}
                      size={tooltipAvatarSize}
                      amplitude={0.024}
                      active={isOpen && !closing}
                    >
                      <PaperSticker borderPx={2.2} showShadow>
                        <FighterAvatar
                          character={fighter}
                          size={tooltipAvatarSize}
                          mood="idle"
                          emotion="aha_hint"
                          animate={false}
                          lightweight
                          closeup="face"
                          paperCutout={false}
                          showStandeeBase={false}
                        />
                      </PaperSticker>
                    </LivingBreath>
                    <View style={st.tooltipSpeakerTag}>
                      <Text style={st.tooltipSpeakerTagText} numberOfLines={1}>
                        {speakerShort}
                      </Text>
                    </View>
                  </View>

                  <View style={st.tooltipCopyCol}>
                    <Text style={st.tooltipBadge} numberOfLines={1}>
                      {tip.badge}
                    </Text>
                    <Text
                      testID="tutorial-tooltip-title"
                      style={[
                        st.tooltipTitle,
                        { fontSize: scaleText(compact ? 14 : 16, textScale) },
                      ]}
                    >
                      {tip.title}
                    </Text>
                    <Text
                      testID="tutorial-tooltip-body"
                      style={[
                        st.tooltipBody,
                        { fontSize: scaleText(compact ? 12 : 13, textScale) },
                      ]}
                    >
                      “{tip.body}”
                    </Text>
                  </View>
                </View>

                <View style={st.tooltipFooter}>
                  <View style={st.tooltipBtnWrap}>
                    <StitchedButton
                      testID="tutorial-tooltip-next"
                      onPress={handleTooltipNext}
                      variant="gold"
                      size={compact ? 'sm' : 'md'}
                      fullWidth
                      label={tip.ctaLabel}
                      textStyle={st.ctaText}
                    />
                  </View>
                </View>
              </View>
            </View>
          </Animated.View>
        </View>
      </MotionModal>
    );
  }

  // ── STAGE 2/3/4/COMBINED: Modal Card ──
  const stepped = activeGuide.stepped;
  const quizDef = stepped?.quiz;
  const currentStepDef =
    stage === 'valid' && stepped
      ? stepped.validStep
      : stage === 'invalid' && stepped
        ? stepped.invalidStep
        : null;

  const ribbonLabel =
    stage === 'quiz' && quizDef
      ? `QUESTION ${activeSession.quizIndex + 1} OF ${quizDef.questions.length}`
      : (currentStepDef?.ribbon ?? activeGuide.ribbon);

  const modalTitle =
    stage === 'quiz' && quizDef
      ? quizDef.title
      : (currentStepDef?.title ?? activeGuide.title);

  // Quiz state helpers
  const activeQuestion =
    stage === 'quiz' && quizDef ? quizDef.questions[activeSession.quizIndex] : null;
  const activeQuizCards = activeQuestion
    ? activeQuestion.cards.map((c, idx) => demoCardToCard(c, `${activeQuestion.id}-${idx}`))
    : [];
  const activeQuizChips = activeQuestion
    ? describeExampleCards(activeQuestion.cards, activeGuide.attributes, colorblind)
    : [];
  const quizAnswered = activeSession.quizSelection !== null;
  const quizGuessedRight =
    activeQuestion !== null && quizAnswered && activeSession.quizSelection === activeQuestion.valid;
  const isFinalQuizQuestion =
    Boolean(quizDef) && activeSession.quizIndex + 1 >= (quizDef?.questions.length ?? 0);
  const quizExplanation =
    activeQuestion && quizAnswered
      ? explainQuizQuestion(activeQuestion, activeGuide.attributes, colorblind)
      : '';

  const speakerLine =
    stage === 'quiz' && quizDef
      ? quizAnswered
        ? isFinalQuizQuestion
          ? `${activeSession.quizCorrectCount}/${quizDef.questions.length} — ${quizDef.completeSpeakerLine}`
          : quizGuessedRight
            ? 'Spot on! You read every trait cleanly.'
            : 'No worries — check the breakdown above and try the next one!'
        : quizDef.idleSpeakerLine
      : (currentStepDef?.speakerLine ?? activeGuide.speakerLine);

  const primaryCtaLabel =
    stage === 'quiz' && quizDef
      ? isFinalQuizQuestion
        ? quizDef.completeCtaLabel
        : 'Next Question'
      : stage === 'invalid' && effectiveReviewMode
        ? 'Back to Board'
        : (currentStepDef?.ctaLabel ?? activeGuide.ctaLabel);

  const validRows = stage === 'combined' ? activeGuide.rows.filter(r => r.valid) : [];
  const invalidRows = stage === 'combined' ? activeGuide.rows.filter(r => !r.valid) : [];

  const stepTabs: { id: ExamplesStage; label: string }[] = stepped
    ? [
        { id: 'valid', label: '1 Valid' },
        { id: 'invalid', label: '2 Invalid' },
        ...(stepped.quiz && !effectiveReviewMode ? [{ id: 'quiz' as const, label: '3 Quiz' }] : []),
      ]
    : [];

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={stage === 'combined' || effectiveReviewMode ? handleDismiss : undefined}
    >
      <View
        style={[
          st.overlay,
          {
            paddingTop: safePadTop,
            paddingBottom: safePadBottom,
            paddingLeft: safePadLeft,
            paddingRight: safePadRight,
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]}
        />

        <Animated.View
          testID="set-examples-modal"
          role={closing ? undefined : 'dialog'}
          aria-modal={!closing}
          style={[st.panelWrap, { maxHeight: modalMaxH }, panelStyle]}
        >
          <WashiTape
            variant="gold"
            angle={-2}
            width={58}
            height={13}
            opacity={0.9}
            style={st.topTape}
          />
          <CorrugatedFrame
            innerTone="cream"
            stitched
            showStackedPages={false}
            framePadding={isNarrow ? 5 : 6}
            corrugatedDepth={5}
            radius={16}
            style={st.frameOuter}
            innerStyle={[st.frameInner, { maxHeight: modalMaxH - 12 }]}
          >
            <PaperTextureLayer tone="cream" opacity={0.44} />

            <Animated.View style={[st.bodyContainer, contentStyle]}>
              {/* Header + Rule Banner */}
              <View style={[st.header, compact && st.headerCompact]}>
                <View style={st.headerTopRow}>
                  <PaperRibbon
                    tone={
                      activeGuide.id === 'number'
                        ? 'teal'
                        : stage === 'invalid'
                          ? 'crimson'
                          : 'gold'
                    }
                    size="xs"
                    notches="right"
                    label={ribbonLabel}
                    style={st.ribbon}
                    textStyle={st.ribbonText}
                  />
                  <Text
                    testID="set-examples-title"
                    style={[
                      st.title,
                      { fontSize: scaleText(compact ? 16 : 18, textScale) },
                    ]}
                  >
                    {modalTitle}
                  </Text>
                </View>

                {stepTabs.length > 0 ? (
                  <View style={st.stepPillsRow} testID="set-examples-steps">
                    {stepTabs.map(tab => {
                      const active = tab.id === stage;
                      const done =
                        (tab.id === 'valid' && (stage === 'invalid' || stage === 'quiz')) ||
                        (tab.id === 'invalid' && stage === 'quiz');
                      return (
                        <View
                          key={tab.id}
                          style={[
                            st.stepPill,
                            active && st.stepPillActive,
                            done && st.stepPillDone,
                          ]}
                        >
                          <Text
                            style={[
                              st.stepPillText,
                              active && st.stepPillTextActive,
                              done && st.stepPillTextDone,
                            ]}
                          >
                            {done ? `✓ ${tab.label}` : tab.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}

                {stage !== 'quiz' ? (
                  <View testID="set-examples-rule-box" style={[st.ruleBox, compact && st.ruleBoxCompact]}>
                    {stage !== 'invalid' ? (
                      <View style={st.ruleLine}>
                        <Text style={[st.ruleLead, compact && st.ruleLeadCompact]}>
                          {currentStepDef?.ruleLead ??
                            (activeGuide.attributes.length === 1 ? 'Pick 3 cards:' : 'Every trait:')}
                        </Text>
                        <View style={[st.ruleHighlightPill, st.rulePillSame]}>
                          <Text style={st.rulePillSameText}>ALL THE SAME</Text>
                        </View>
                        <Text style={[st.ruleOr, compact && st.ruleLeadCompact]}>or</Text>
                        <View style={[st.ruleHighlightPill, st.rulePillDiff]}>
                          <Text style={st.rulePillDiffText}>ALL DIFFERENT</Text>
                        </View>
                      </View>
                    ) : null}
                    {stage === 'invalid' || stage === 'combined' ? (
                      <View style={st.ruleWrongPill}>
                        <Text style={[st.ruleWrongText, compact && st.ruleWrongTextCompact]}>
                          ✗ {currentStepDef?.wrongRuleLabel ?? activeGuide.wrongRuleLabel}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : quizDef ? (
                  <View style={st.quizProgressRow} testID="set-quiz-progress">
                    {quizDef.questions.map((q, idx) => {
                      const outcome = activeSession.quizOutcomes[idx];
                      const isCurrent = idx === activeSession.quizIndex;
                      return (
                        <View
                          key={q.id}
                          style={[
                            st.quizDot,
                            isCurrent && st.quizDotCurrent,
                            outcome === 'correct' && st.quizDotCorrect,
                            outcome === 'wrong' && st.quizDotWrong,
                          ]}
                        >
                          <Text
                            style={[
                              st.quizDotText,
                              (outcome === 'correct' || outcome === 'wrong') && st.quizDotTextFilled,
                            ]}
                          >
                            {outcome === 'correct' ? '✓' : outcome === 'wrong' ? '•' : `${idx + 1}`}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              {/* Main Content Area */}
              <ScrollView
                style={st.rowsScroll}
                contentContainerStyle={[st.rowsContent, compact && st.rowsContentCompact]}
                bounces={false}
                showsVerticalScrollIndicator={false}
              >
                {stage === 'quiz' && activeQuestion && quizDef ? (
                  <View style={[st.quizPanel, compact && st.quizPanelCompact]} testID="set-quiz-panel">
                    <Text
                      testID="set-quiz-prompt"
                      style={[
                        st.quizPrompt,
                        { fontSize: scaleText(compact ? 14 : 15.5, textScale) },
                      ]}
                    >
                      {quizDef.prompt}
                    </Text>

                    <View
                      style={[st.quizCardsRow, compact && st.quizCardsRowCompact]}
                      pointerEvents="none"
                      importantForAccessibility="no-hide-descendants"
                      accessibilityElementsHidden
                    >
                      {activeQuizCards.map(c => (
                        <View
                          key={c.id}
                          style={{ width: quizCardWidth, height: quizCardHeight }}
                        >
                          {CAN_RENDER_SVG_CARDS ? (
                            <CardView
                              card={c}
                              onClick={NOOP}
                              isPaused
                              effects={false}
                              spaciousSingle
                            />
                          ) : (
                            <View style={st.fallbackCard}>
                              <Text style={st.fallbackCardText} numberOfLines={2}>
                                {`${c.number} ${c.color} ${c.shape}`}
                              </Text>
                            </View>
                          )}
                        </View>
                      ))}
                    </View>

                    {!quizAnswered ? (
                      <View style={st.quizChoiceRow}>
                        <TouchableOpacity
                          testID="set-quiz-valid"
                          onPress={() => handleQuizAnswer(true)}
                          activeOpacity={0.82}
                          accessibilityRole="button"
                          accessibilityLabel="Valid match"
                          style={[st.quizChoiceBtn, st.quizChoiceValid]}
                        >
                          <Text style={st.quizChoiceValidText}>✓ Valid</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID="set-quiz-invalid"
                          onPress={() => handleQuizAnswer(false)}
                          activeOpacity={0.82}
                          accessibilityRole="button"
                          accessibilityLabel="Not valid"
                          style={[st.quizChoiceBtn, st.quizChoiceInvalid]}
                        >
                          <Text style={st.quizChoiceInvalidText}>✗ Not Valid</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View
                        testID="set-quiz-feedback"
                        style={[
                          st.quizFeedbackBox,
                          activeQuestion.valid ? st.quizFeedbackValid : st.quizFeedbackInvalid,
                        ]}
                      >
                        <Text
                          style={[
                            st.quizFeedbackHeading,
                            { color: activeQuestion.valid ? VALID_GREEN_DARK : INVALID_RED_DARK },
                          ]}
                        >
                          {quizGuessedRight
                            ? `✓ Right! ${activeQuestion.valid ? 'Valid match' : 'Not valid'}`
                            : `Not quite — ${activeQuestion.valid ? 'this one IS valid' : 'this one is NOT valid'}`}
                        </Text>
                        <View style={st.chipsRow}>
                          {activeQuizChips.map(chip => (
                            <TraitVerdictChip
                              key={chip.attr}
                              chip={chip}
                              rowValid={activeQuestion.valid}
                              compact={compact}
                            />
                          ))}
                        </View>
                        <Text
                          testID="set-quiz-explanation"
                          style={[
                            st.quizExplanation,
                            { fontSize: scaleText(compact ? 11.5 : 12.5, textScale) },
                          ]}
                        >
                          {quizExplanation}
                        </Text>
                      </View>
                    )}
                  </View>
                ) : stage === 'valid' || stage === 'invalid' ? (
                  <View style={[st.rowsGroup, compact && st.rowsGroupCompact]}>
                    {activeStepRows.map((row, idx) => (
                      <ExampleStripRow
                        key={row.id}
                        row={row}
                        attributes={activeGuide.attributes}
                        index={idx}
                        stageKey={`${activeGuide.id}-${stage}`}
                        immediateEntrance={stage === 'invalid'}
                        rotationTick={rotationTick}
                        colorblind={colorblind}
                        reduced={reduced}
                        cardWidth={cardWidth}
                        cardHeight={cardHeight}
                        compact={compact}
                      />
                    ))}
                  </View>
                ) : (
                  <>
                    <View style={st.sectionHeaderRow}>
                      <Text style={[st.sectionLabel, { color: VALID_GREEN_DARK }]}>
                        ✓ VALID MATCHES ({validRows.length})
                      </Text>
                    </View>

                    <View style={[st.rowsGroup, compact && st.rowsGroupCompact]}>
                      {validRows.map((row, idx) => (
                        <ExampleStripRow
                          key={row.id}
                          row={row}
                          attributes={activeGuide.attributes}
                          index={idx}
                          stageKey={`${activeGuide.id}-combined`}
                          rotationTick={0}
                          colorblind={colorblind}
                          reduced={reduced}
                          cardWidth={cardWidth}
                          cardHeight={cardHeight}
                          compact={compact}
                        />
                      ))}
                    </View>

                    <View style={[st.sectionHeaderRow, st.sectionHeaderInvalid]}>
                      <Text style={[st.sectionLabel, { color: INVALID_RED_DARK }]}>
                        ✗ NOT A MATCH — ONLY 2 OF ONE THING ({invalidRows.length})
                      </Text>
                    </View>

                    <View style={[st.rowsGroup, compact && st.rowsGroupCompact]}>
                      {invalidRows.map((row, idx) => (
                        <ExampleStripRow
                          key={row.id}
                          row={row}
                          attributes={activeGuide.attributes}
                          index={validRows.length + idx}
                          stageKey={`${activeGuide.id}-combined`}
                          rotationTick={0}
                          colorblind={colorblind}
                          reduced={reduced}
                          cardWidth={cardWidth}
                          cardHeight={cardHeight}
                          compact={compact}
                        />
                      ))}
                    </View>
                  </>
                )}
              </ScrollView>

              {/* Footer: Little Character in Bottom-Right Talking + Tactile CTA */}
              <View style={[st.footer, compact && st.footerCompact]}>
                {!isShortLandscape && (
                  <View style={st.speakerStrip} testID="set-examples-speaker">
                    <View style={st.speechBubble}>
                      <PaperTextureLayer tone="navy" opacity={0.86} borderRadius={10} />
                      <View pointerEvents="none" style={st.speechStitch} />
                      <View pointerEvents="none" style={st.speechTailRight} />
                      <Text
                        testID="set-examples-speaker-text"
                        style={[
                          st.speechText,
                          { fontSize: scaleText(isNarrow ? 11 : 12, textScale) },
                        ]}
                      >
                        “{speakerLine}”
                      </Text>
                    </View>

                    <Animated.View style={[st.avatarWrap, fighterAnim]}>
                      <LivingBreath
                        seedKey={`set-examples-${fighter}`}
                        size={avatarSize}
                        amplitude={0.024}
                        active={isOpen && !closing}
                      >
                        <PaperSticker borderPx={2.2} showShadow>
                          <FighterAvatar
                            character={fighter}
                            size={avatarSize}
                            mood="idle"
                            emotion="aha_hint"
                            animate={false}
                            lightweight
                            closeup="face"
                            paperCutout={false}
                            showStandeeBase={false}
                          />
                        </PaperSticker>
                      </LivingBreath>
                      <View style={st.speakerTag}>
                        <Text style={st.speakerTagText} numberOfLines={1}>
                          {speakerShort}
                        </Text>
                      </View>
                    </Animated.View>
                  </View>
                )}

                <View style={isShortLandscape ? st.landscapeCtaRow : undefined}>
                  {isShortLandscape && (
                    <View style={st.landscapeAvatarRow} testID="set-examples-speaker">
                      <FighterAvatar
                        character={fighter}
                        size={avatarSize}
                        mood="idle"
                        emotion="aha_hint"
                        animate={false}
                        lightweight
                        closeup="face"
                        paperCutout={false}
                        showStandeeBase={false}
                      />
                      <Text testID="set-examples-speaker-text" style={st.landscapeSpeechText} numberOfLines={2}>
                        “{speakerLine}”
                      </Text>
                    </View>
                  )}

                  {stage === 'quiz' ? (
                    quizAnswered ? (
                      <View style={isShortLandscape ? st.landscapeBtnWrap : undefined}>
                        <StitchedButton
                          testID={isFinalQuizQuestion ? 'set-examples-cta' : 'set-quiz-next'}
                          onPress={handleQuizNext}
                          variant="gold"
                          size={isShortLandscape ? 'sm' : 'md'}
                          fullWidth
                          label={primaryCtaLabel}
                          textStyle={st.ctaText}
                        />
                      </View>
                    ) : null
                  ) : (
                    <View style={[st.ctaStack, isShortLandscape && st.landscapeBtnWrap]}>
                      <StitchedButton
                        testID="set-examples-cta"
                        onPress={handleStepAdvance}
                        variant="gold"
                        size={isShortLandscape ? 'sm' : 'md'}
                        fullWidth
                        label={primaryCtaLabel}
                        textStyle={st.ctaText}
                      />
                      {effectiveReviewMode && stage === 'valid' ? (
                        <TouchableOpacity
                          testID="set-examples-close-review"
                          onPress={handleDismiss}
                          style={st.reviewSecondaryBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Back to board"
                        >
                          <Text style={st.reviewSecondaryText}>Back to Board</Text>
                        </TouchableOpacity>
                      ) : effectiveReviewMode && stage === 'invalid' && quizDef ? (
                        <TouchableOpacity
                          testID="set-examples-try-quiz"
                          onPress={handleStartReviewQuiz}
                          style={st.reviewSecondaryBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Try the 5-question quiz"
                        >
                          <Text style={st.reviewSecondaryText}>Try 5-Question Quiz</Text>
                        </TouchableOpacity>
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
  // ── Board-First Character Tutorial Tooltip ──
  tooltipOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    backgroundColor: 'rgba(14, 21, 29, 0.08)',
  },
  tooltipOverlayWide: {
    alignItems: 'flex-start',
  },
  tooltipCardOuter: {
    width: '100%',
    maxWidth: 420,
    ...PAPER_SHADOW.lg,
  },
  tooltipCardWide: {
    maxWidth: 380,
  },
  tooltipCard: {
    position: 'relative',
    backgroundColor: '#1F2E42',
    borderRadius: 15,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: '#131D2B',
    overflow: 'hidden',
  },
  tooltipTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: 'rgba(255, 241, 184, 0.25)',
    zIndex: 2,
  },
  tooltipStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 11,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(242, 199, 68, 0.42)',
    zIndex: 2,
  },
  tooltipInner: {
    position: 'relative',
    zIndex: 3,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 11,
    gap: 10,
  },
  tooltipInnerCompact: {
    paddingHorizontal: 10,
    paddingTop: 9,
    paddingBottom: 9,
    gap: 8,
  },
  tooltipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minWidth: 0,
  },
  tooltipAvatarCol: {
    alignItems: 'center',
    flexShrink: 0,
  },
  tooltipSpeakerTag: {
    marginTop: -6,
    backgroundColor: PAPER.cream,
    borderRadius: 5,
    borderWidth: 1.2,
    borderColor: '#B59B76',
    paddingHorizontal: 6,
    paddingVertical: 1,
    transform: [{ rotate: '-3deg' }],
    ...PAPER_SHADOW.sm,
  },
  tooltipSpeakerTagText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: INK,
    textTransform: 'uppercase',
  },
  tooltipCopyCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  tooltipBadge: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: PAPER.gold,
    textTransform: 'uppercase',
  },
  tooltipTitle: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#FAF4E6',
    lineHeight: 20,
    flexShrink: 1,
  },
  tooltipBody: {
    fontFamily: BODY_FONT,
    fontWeight: '700',
    color: '#EDE6D6',
    lineHeight: 17.5,
    flexShrink: 1,
  },
  tooltipFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  tooltipBtnWrap: {
    minWidth: 132,
    width: '100%',
  },

  // ── Modal Frame ──
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    backgroundColor: 'rgba(14, 21, 29, 0.68)',
  },
  panelWrap: {
    position: 'relative',
    width: '100%',
    maxWidth: 428,
    minHeight: 0,
    flexShrink: 1,
    paddingTop: 5,
  },
  frameOuter: {
    width: '100%',
    maxHeight: '100%',
    flexShrink: 1,
  },
  frameInner: {
    position: 'relative',
    flexShrink: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  topTape: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    zIndex: 20,
  },
  bodyContainer: {
    flexShrink: 1,
    minHeight: 0,
  },
  header: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 6,
  },
  headerCompact: {
    paddingHorizontal: 9,
    paddingTop: 9,
    paddingBottom: 4,
    gap: 4,
  },
  headerTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  ribbon: {
    maxWidth: '100%',
  },
  ribbonText: {
    fontSize: 9.5,
    letterSpacing: 0.7,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
    lineHeight: 21,
  },
  stepPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  stepPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CDB792',
    backgroundColor: '#F3E8D2',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  stepPillActive: {
    backgroundColor: '#1F2E42',
    borderColor: '#131D2B',
  },
  stepPillDone: {
    backgroundColor: '#D8F3E8',
    borderColor: '#3BA17A',
  },
  stepPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.35,
    color: '#6C5943',
  },
  stepPillTextActive: {
    color: PAPER.gold,
  },
  stepPillTextDone: {
    color: '#115B41',
  },
  ruleBox: {
    backgroundColor: '#FFFDF7',
    borderRadius: 10,
    borderWidth: 1.4,
    borderBottomWidth: 2.5,
    borderColor: '#D6C3A0',
    borderBottomColor: '#BEA67E',
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 4,
    alignItems: 'center',
  },
  ruleBoxCompact: {
    paddingHorizontal: 7,
    paddingVertical: 4.5,
    gap: 3,
  },
  ruleLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  ruleLead: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: INK,
    flexShrink: 1,
    textAlign: 'center',
  },
  ruleLeadCompact: {
    fontSize: 11,
  },
  ruleOr: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#6B5844',
  },
  ruleHighlightPill: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderWidth: 1.2,
  },
  rulePillSame: {
    backgroundColor: '#D8F3E8',
    borderColor: '#2A8F6B',
  },
  rulePillSameText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: '#115B41',
  },
  rulePillDiff: {
    backgroundColor: '#FDEFC2',
    borderColor: '#C88D19',
  },
  rulePillDiffText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: '#7A4C05',
  },
  ruleWrongPill: {
    backgroundColor: '#FDE8E6',
    borderColor: '#D65A54',
    borderWidth: 1.2,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  ruleWrongText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.25,
    color: INVALID_RED_DARK,
    textAlign: 'center',
  },
  ruleWrongTextCompact: {
    fontSize: 10.5,
  },
  rowsScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  rowsContent: {
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 8,
    gap: 5,
  },
  rowsContentCompact: {
    paddingHorizontal: 9,
    paddingTop: 2,
    paddingBottom: 6,
    gap: 4,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 2,
    marginTop: 1,
  },
  sectionHeaderInvalid: {
    marginTop: 5,
  },
  sectionLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.65,
    flexShrink: 1,
  },
  rowsGroup: {
    gap: 7,
  },
  rowsGroupCompact: {
    gap: 5,
  },
  exampleRow: {
    borderRadius: 10,
    borderWidth: 1.4,
    borderBottomWidth: 2.2,
    paddingHorizontal: 9,
    paddingVertical: 6.5,
    gap: 5,
  },
  exampleRowCompact: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    gap: 4,
  },
  exampleRowValid: {
    backgroundColor: VALID_TINT,
    borderColor: VALID_BORDER,
    borderBottomColor: '#62B88C',
  },
  exampleRowInvalid: {
    backgroundColor: INVALID_TINT,
    borderColor: INVALID_BORDER,
    borderBottomColor: '#D4807B',
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  categoryLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.35,
    flexShrink: 1,
  },
  exampleTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  cardsClusterCompact: {
    gap: 4,
  },
  fallbackCard: {
    flex: 1,
    borderRadius: 6,
    borderWidth: 1.2,
    borderColor: '#C9B79C',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  fallbackCardText: {
    fontSize: 8.5,
    fontWeight: '800',
    color: INK,
    textAlign: 'center',
  },
  verdictStamp: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.8,
    borderBottomWidth: 3,
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  verdictStampCompact: {
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  verdictStampValid: {
    backgroundColor: VALID_GREEN,
    borderColor: '#56C88C',
    borderBottomColor: VALID_GREEN_DARK,
  },
  verdictStampInvalid: {
    backgroundColor: INVALID_RED,
    borderColor: '#F27470',
    borderBottomColor: INVALID_RED_DARK,
  },
  verdictStampGlyph: {
    fontFamily: DISPLAY_FONT,
    fontSize: 19,
    lineHeight: 21,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  verdictStampGlyphCompact: {
    fontSize: 16,
    lineHeight: 18,
  },
  chipsFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  cycleDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  cycleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(72, 56, 38, 0.22)',
  },
  cycleDotActiveValid: {
    backgroundColor: VALID_GREEN_DARK,
  },
  cycleDotActiveInvalid: {
    backgroundColor: INVALID_RED_DARK,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 6.5,
    paddingVertical: 1.5,
    maxWidth: '100%',
  },
  chipCompact: {
    paddingHorizontal: 5.5,
    paddingVertical: 1,
  },
  chipSame: {
    backgroundColor: '#D6F2E6',
    borderColor: '#3BA17A',
  },
  chipDiff: {
    backgroundColor: '#FCEEC2',
    borderColor: '#CFA034',
  },
  chipMutedPass: {
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderColor: '#C5B5A0',
  },
  chipFail: {
    backgroundColor: '#FADAD8',
    borderColor: INVALID_RED,
  },
  chipText: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    lineHeight: 13.5,
    flexShrink: 1,
  },
  chipTextCompact: {
    fontSize: 9.8,
    lineHeight: 12.5,
  },
  chipTextSame: {
    color: '#115B41',
  },
  chipTextDiff: {
    color: '#7A4C05',
  },
  chipTextMutedPass: {
    color: '#5C4D3D',
  },
  chipTextFail: {
    color: INVALID_RED_DARK,
  },

  // ── 5-Question Quiz ──
  quizProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 2,
  },
  quizDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#C9B38D',
    backgroundColor: '#FFFDF7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quizDotCurrent: {
    borderColor: '#1F2E42',
    borderWidth: 2,
    backgroundColor: '#FDEFC2',
  },
  quizDotCorrect: {
    backgroundColor: VALID_GREEN,
    borderColor: VALID_GREEN_DARK,
  },
  quizDotWrong: {
    backgroundColor: '#C87826',
    borderColor: '#8A4E10',
  },
  quizDotText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
  },
  quizDotTextFilled: {
    color: '#FFFFFF',
  },
  quizPanel: {
    backgroundColor: '#FFFDF7',
    borderRadius: 12,
    borderWidth: 1.4,
    borderBottomWidth: 2.5,
    borderColor: '#D6C3A0',
    borderBottomColor: '#BEA67E',
    paddingHorizontal: 11,
    paddingVertical: 10,
    gap: 10,
    alignItems: 'center',
  },
  quizPanelCompact: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 8,
  },
  quizPrompt: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  quizCardsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  quizCardsRowCompact: {
    gap: 6,
  },
  quizChoiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  quizChoiceBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1.8,
    borderBottomWidth: 3.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    ...PAPER_SHADOW.sm,
  },
  quizChoiceValid: {
    backgroundColor: VALID_GREEN,
    borderColor: '#56C88C',
    borderBottomColor: VALID_GREEN_DARK,
  },
  quizChoiceValidText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  quizChoiceInvalid: {
    backgroundColor: INVALID_RED,
    borderColor: '#F27470',
    borderBottomColor: INVALID_RED_DARK,
  },
  quizChoiceInvalidText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  quizFeedbackBox: {
    width: '100%',
    borderRadius: 10,
    borderWidth: 1.4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  quizFeedbackValid: {
    backgroundColor: VALID_TINT,
    borderColor: VALID_BORDER,
  },
  quizFeedbackInvalid: {
    backgroundColor: INVALID_TINT,
    borderColor: INVALID_BORDER,
  },
  quizFeedbackHeading: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
  },
  quizExplanation: {
    fontFamily: BODY_FONT,
    fontWeight: '700',
    color: INK,
    lineHeight: 16.5,
  },

  // ── Footer ──
  footer: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
    borderTopWidth: 1.2,
    borderStyle: 'dashed',
    borderTopColor: '#D2BC99',
    backgroundColor: '#F3E9D3',
  },
  footerCompact: {
    paddingHorizontal: 9,
    paddingTop: 5,
    paddingBottom: 8,
    gap: 6,
  },
  speakerStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  speechBubble: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    backgroundColor: '#1F2E42',
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#131D2B',
    paddingHorizontal: 10,
    paddingVertical: 7,
    ...PAPER_SHADOW.sm,
  },
  speechStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(242, 199, 68, 0.34)',
  },
  speechTailRight: {
    position: 'absolute',
    right: -5.5,
    top: '50%',
    marginTop: -5,
    width: 10,
    height: 10,
    backgroundColor: '#1F2E42',
    borderRightWidth: 1.5,
    borderTopWidth: 1.5,
    borderColor: '#131D2B',
    transform: [{ rotate: '45deg' }],
  },
  speechText: {
    position: 'relative',
    zIndex: 2,
    fontFamily: BODY_FONT,
    fontWeight: '700',
    color: PAPER.cream,
    lineHeight: 16,
    flexShrink: 1,
  },
  avatarWrap: {
    alignItems: 'center',
    flexShrink: 0,
    paddingRight: 2,
  },
  speakerTag: {
    marginTop: -6,
    backgroundColor: PAPER.cream,
    borderRadius: 5,
    borderWidth: 1.2,
    borderColor: '#B59B76',
    paddingHorizontal: 6,
    paddingVertical: 1,
    transform: [{ rotate: '-3deg' }],
    ...PAPER_SHADOW.sm,
  },
  speakerTagText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: INK,
    textTransform: 'uppercase',
  },
  landscapeCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  landscapeAvatarRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  landscapeSpeechText: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: INK,
    lineHeight: 14,
  },
  landscapeBtnWrap: {
    minWidth: 155,
  },
  ctaStack: {
    gap: 6,
  },
  reviewSecondaryBtn: {
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  reviewSecondaryText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#6C5943',
    textDecorationLine: 'underline',
  },
  ctaText: {
    fontFamily: DISPLAY_FONT,
    color: INK,
    fontWeight: '900',
    fontSize: 15,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
});

export default SetExamplesModal;
