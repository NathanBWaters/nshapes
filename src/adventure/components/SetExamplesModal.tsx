/**
 * Visual Match Examples modal — shown over the live game board right before
 * each progressive matching phase on World 1-1 (`color`, `shape`, `combine`)
 * and when the 3rd dimension (`number`) debuts on World 1-5.
 *
 * Shows 3 Valid Matches (✓) followed by 2 Invalid Picks (✗) using real NShapes
 * cards, highlights ALL THE SAME vs ALL DIFFERENT vs ONLY 2 OF ANYTHING IS WRONG,
 * and pairs the examples with your living fighter talking in the bottom-right.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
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
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, CharacterName } from '@/types';
import { FIGHTERS } from '../data/fighters';
import {
  demoCardToCard,
  describeExampleRow,
  getSetExampleGuide,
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

interface ExampleStripRowProps {
  row: SetExampleRow;
  attributes: readonly AttributeName[];
  index: number;
  guideKey: string;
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
  guideKey,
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

  const cards = useMemo(
    () => row.cards.map((c, idx) => demoCardToCard(c, `${row.id}-${idx}`)),
    [row]
  );
  const chips = useMemo(
    () => describeExampleRow(row, attributes, colorblind),
    [row, attributes, colorblind]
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

    const rowDelay = OVERLAP.uiContentMs + index * STAGGER.card;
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
  }, [guideKey, index, reduced, skipAnim, rowO, rowY, badgeS, badgeO]);

  const rowAnim = useAnimatedStyle(() => ({
    opacity: rowO.value,
    transform: [{ translateY: rowY.value }],
  }));

  const badgeAnim = useAnimatedStyle(() => ({
    opacity: badgeO.value,
    transform: [{ scale: badgeS.value }],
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
      <View style={st.exampleTopLine}>
        <View
          style={[st.cardsCluster, compact && st.cardsClusterCompact]}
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
        </View>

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

      <View style={st.chipsRow}>
        {chips.map(chip => (
          <TraitVerdictChip
            key={chip.attr}
            chip={chip}
            rowValid={row.valid}
            compact={compact || attributes.length >= 3}
          />
        ))}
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
  onDismiss: () => void;
}

const SetExamplesModal: React.FC<SetExamplesModalProps> = ({
  guideId,
  fighter,
  onDismiss,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const reduced = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();

  const lastGuideIdRef = useRef<SetExampleGuideId | null>(guideId);
  if (guideId) lastGuideIdRef.current = guideId;

  const isOpen = Boolean(guideId);
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(isOpen, {
    travelY: 20,
  });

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

  useKeyboardNav({
    enabled: isOpen && !closing,
    priority: KEY_PRIORITY.MODAL,
    onConfirm: handleDismiss,
    onCancel: handleDismiss,
  });

  // Cheerful staggered entrance for the bottom-right fighter portrait
  const activeGuideId = guideId ?? lastGuideIdRef.current;
  const fighterO = useSharedValue(SCREEN_INSTANT ? 1 : 0);
  const fighterY = useSharedValue(SCREEN_INSTANT || reduced ? 0 : 8);
  const fighterS = useSharedValue(SCREEN_INSTANT || reduced ? 1 : 0.92);

  useEffect(() => {
    if (!isOpen) return;
    cancelAnimation(fighterO);
    cancelAnimation(fighterY);
    cancelAnimation(fighterS);

    if (SCREEN_INSTANT) {
      fighterO.value = 1;
      fighterY.value = 0;
      fighterS.value = 1;
      return;
    }

    const delay = OVERLAP.uiContentMs + 5 * STAGGER.card;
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
  }, [isOpen, activeGuideId, reduced, fighterO, fighterY, fighterS]);

  const fighterAnim = useAnimatedStyle(() => ({
    opacity: fighterO.value,
    transform: [{ translateY: fighterY.value }, { scale: fighterS.value }],
  }));

  if (!rendered || !activeGuideId) return null;

  const guide = getSetExampleGuide(activeGuideId);
  const validRows = guide.rows.filter(r => r.valid);
  const invalidRows = guide.rows.filter(r => !r.valid);

  const isNarrow = winW < 360;
  const isShortLandscape = winW > winH && winH < 500;
  const isTightHeight = winH < 700 || isShortLandscape;
  const compact = isNarrow || isTightHeight;
  const threeTraits = guide.attributes.length >= 3;

  const cardWidth = isNarrow ? 58 : isTightHeight ? 66 : threeTraits ? 72 : 74;
  const cardHeight = isNarrow ? 38 : isTightHeight ? 41 : threeTraits ? 43 : 46;
  const avatarSize = isShortLandscape ? 46 : isNarrow ? 50 : 58;
  const speakerShort = SHORT_FIGHTER_NAME[fighter] ?? fighter;

  const safePadTop = Math.max(8, insets.top + 6);
  const safePadBottom = Math.max(8, insets.bottom + 6);
  const safePadLeft = Math.max(8, insets.left + 6);
  const safePadRight = Math.max(8, insets.right + 6);
  const modalMaxH = Math.max(260, winH - safePadTop - safePadBottom);

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={handleDismiss}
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
              {/* Header + Highlighted Golden Rule Banner */}
              <View style={[st.header, compact && st.headerCompact]}>
                <View style={st.headerTopRow}>
                  <PaperRibbon
                    tone={guide.id === 'number' ? 'teal' : 'gold'}
                    size="xs"
                    notches="right"
                    label={guide.ribbon}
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
                    {guide.title}
                  </Text>
                </View>

                <View testID="set-examples-rule-box" style={[st.ruleBox, compact && st.ruleBoxCompact]}>
                  <View style={st.ruleLine}>
                    <Text style={[st.ruleLead, compact && st.ruleLeadCompact]}>
                      {guide.attributes.length === 1 ? 'Pick 3 cards:' : 'Every trait:'}
                    </Text>
                    <View style={[st.ruleHighlightPill, st.rulePillSame]}>
                      <Text style={st.rulePillSameText}>ALL THE SAME</Text>
                    </View>
                    <Text style={[st.ruleOr, compact && st.ruleLeadCompact]}>or</Text>
                    <View style={[st.ruleHighlightPill, st.rulePillDiff]}>
                      <Text style={st.rulePillDiffText}>ALL DIFFERENT</Text>
                    </View>
                  </View>
                  <View style={st.ruleWrongPill}>
                    <Text style={[st.ruleWrongText, compact && st.ruleWrongTextCompact]}>
                      ✗ {guide.wrongRuleLabel}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 3 Valid + 2 Invalid Visual Card Rows */}
              <ScrollView
                style={st.rowsScroll}
                contentContainerStyle={[st.rowsContent, compact && st.rowsContentCompact]}
                bounces={false}
                showsVerticalScrollIndicator={false}
              >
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
                      attributes={guide.attributes}
                      index={idx}
                      guideKey={guide.id}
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
                      attributes={guide.attributes}
                      index={validRows.length + idx}
                      guideKey={guide.id}
                      colorblind={colorblind}
                      reduced={reduced}
                      cardWidth={cardWidth}
                      cardHeight={cardHeight}
                      compact={compact}
                    />
                  ))}
                </View>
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
                        style={[
                          st.speechText,
                          { fontSize: scaleText(isNarrow ? 11 : 12, textScale) },
                        ]}
                      >
                        “{guide.speakerLine}”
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
                      <Text style={st.landscapeSpeechText} numberOfLines={2}>
                        “{guide.speakerLine}”
                      </Text>
                    </View>
                  )}
                  <View style={isShortLandscape ? st.landscapeBtnWrap : undefined}>
                    <StitchedButton
                      testID="set-examples-cta"
                      onPress={handleDismiss}
                      variant="gold"
                      size={isShortLandscape ? 'sm' : 'md'}
                      fullWidth
                      label={guide.ctaLabel}
                      textStyle={st.ctaText}
                    />
                  </View>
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
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    backgroundColor: 'rgba(14, 21, 29, 0.72)',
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
    paddingVertical: 1.5,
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
    paddingTop: 2,
    paddingBottom: 6,
    gap: 4,
  },
  rowsContentCompact: {
    paddingHorizontal: 9,
    paddingBottom: 4,
    gap: 3,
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
    gap: 5,
  },
  rowsGroupCompact: {
    gap: 4,
  },
  exampleRow: {
    borderRadius: 10,
    borderWidth: 1.4,
    borderBottomWidth: 2.2,
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 4,
  },
  exampleRowCompact: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 3,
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
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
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
