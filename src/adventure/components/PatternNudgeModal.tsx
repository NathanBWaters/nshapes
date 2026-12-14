/**
 * Repetitive Pattern Interrupt Modal — fires at most once per direction when a
 * beginner makes >3 consecutive All-Same or All-Different matches while the
 * opposite pattern is still needed. Shows a crisp 3-card visual + 1 short line
 * and a single "Got it!" tap.
 */
import React, { useCallback, useContext, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import SvgDefault from 'react-native-svg';
import CardView from '@/components/Card';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, PaperRibbon, PaperSticker, PaperTextureLayer, StitchedButton, WashiTape } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { sfx } from '@/audio';
import { useColorblind } from '@/utils/cardColors';
import { PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, Card, CharacterName } from '@/types';
import type { DemoCard, PatternNudgeDirection } from '../types';
import { demoCardToCard, describeExampleCards, type DemoCardTriple } from '../data/setExamples';
import { NO_INSETS } from './storybookChrome';
import { INK } from './ui';

const NOOP = () => {};
const CAN_RENDER_SVG_CARDS =
  typeof (SvgDefault as unknown) === 'function' ||
  typeof (SvgDefault as unknown) === 'string' ||
  (typeof (SvgDefault as unknown) === 'object' && SvgDefault !== null && '$$typeof' in (SvgDefault as object));

const VALID_GREEN = '#1D9A5C';
const VALID_GREEN_DARK = '#136D40';
const VALID_TINT = '#EAF7F0';
const VALID_BORDER = '#8CD1AE';

export type PatternNudgeContext = 'color' | 'shape' | 'combine';

export interface PatternNudgePayload {
  direction: PatternNudgeDirection;
  context: PatternNudgeContext;
}

export interface PatternNudgeModalProps {
  nudge: PatternNudgePayload | null;
  fighter: CharacterName;
  onDismiss: () => void;
}

interface NudgeSpec {
  ribbon: string;
  title: string;
  body: string;
  attributes: readonly AttributeName[];
  cards: DemoCardTriple;
}

const mkDemo = (shape: DemoCard['shape'], color: DemoCard['color']): DemoCard => ({
  shape,
  color,
  number: 1,
  shading: 'solid',
});

export const getPatternNudgeSpec = (nudge: PatternNudgePayload): NudgeSpec => {
  const { direction, context } = nudge;
  if (direction === 'try_diff') {
    if (context === 'color') {
      return {
        ribbon: 'QUICK TIP · ALL DIFFERENT',
        title: 'Try All Different Too!',
        body: 'You’ve been doing All Same — 3 totally different colors also make a match!',
        attributes: ['color'],
        cards: [mkDemo('oval', 'red'), mkDemo('oval', 'green'), mkDemo('oval', 'purple')],
      };
    }
    if (context === 'shape') {
      return {
        ribbon: 'QUICK TIP · ALL DIFFERENT',
        title: 'Try All Different Too!',
        body: 'You’ve been doing All Same — 3 totally different shapes also make a match!',
        attributes: ['shape'],
        cards: [mkDemo('diamond', 'red'), mkDemo('oval', 'red'), mkDemo('squiggle', 'red')],
      };
    }
    return {
      ribbon: 'QUICK TIP · ALL DIFFERENT',
      title: 'Try All Different Too!',
      body: 'You’ve been doing All Same — 3 totally different cards also make a match!',
      attributes: ['shape', 'color'],
      cards: [mkDemo('diamond', 'red'), mkDemo('oval', 'green'), mkDemo('squiggle', 'purple')],
    };
  }

  if (context === 'color') {
    return {
      ribbon: 'QUICK TIP · ALL SAME',
      title: 'Try All Same Too!',
      body: 'You’ve been doing All Different — 3 cards of the same color also make a match!',
      attributes: ['color'],
      cards: [mkDemo('oval', 'red'), mkDemo('oval', 'red'), mkDemo('oval', 'red')],
    };
  }
  if (context === 'shape') {
    return {
      ribbon: 'QUICK TIP · ALL SAME',
      title: 'Try All Same Too!',
      body: 'You’ve been doing All Different — 3 cards of the same shape also make a match!',
      attributes: ['shape'],
      cards: [mkDemo('diamond', 'red'), mkDemo('diamond', 'red'), mkDemo('diamond', 'red')],
    };
  }
  return {
    ribbon: 'QUICK TIP · ALL SAME',
    title: 'Try All Same Too!',
    body: 'You’ve been doing All Different — 3 matching cards with the same color or shape also work!',
    attributes: ['shape', 'color'],
    cards: [mkDemo('diamond', 'red'), mkDemo('oval', 'red'), mkDemo('squiggle', 'red')],
  };
};

const PreviewCard: React.FC<{ card: Card; width: number; height: number }> = ({ card, width, height }) => (
  <View style={{ width, height }}>
    {CAN_RENDER_SVG_CARDS ? (
      <CardView card={card} onClick={NOOP} isPaused effects={false} spaciousSingle />
    ) : (
      <View style={st.fallbackCard}>
        <Text style={st.fallbackCardText} numberOfLines={2}>{`${card.color} ${card.shape}`}</Text>
      </View>
    )}
  </View>
);

const PatternNudgeModal: React.FC<PatternNudgeModalProps> = ({ nudge, fighter, onDismiss }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const lastNudgeRef = useRef<PatternNudgePayload | null>(nudge);
  if (nudge) lastNudgeRef.current = nudge;

  const isOpen = Boolean(nudge);
  const effective = nudge ?? lastNudgeRef.current;
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(isOpen, { travelY: 18 });

  const dismissedRef = useRef(false);
  if (isOpen) dismissedRef.current = false;
  const handleDismiss = useCallback(() => {
    if (dismissedRef.current || closing || !isOpen) return;
    dismissedRef.current = true;
    sfx('confirm');
    onDismiss();
  }, [closing, isOpen, onDismiss]);

  useKeyboardNav({
    enabled: isOpen && !closing,
    priority: KEY_PRIORITY.MODAL,
    onConfirm: handleDismiss,
    onCancel: handleDismiss,
  });

  const spec = useMemo(() => (effective ? getPatternNudgeSpec(effective) : null), [effective]);
  const cards = useMemo(
    () => (spec ? spec.cards.map((c, idx) => demoCardToCard(c, `pattern-nudge-${effective?.direction}-${idx}`)) : []),
    [spec, effective?.direction]
  );
  const chips = useMemo(
    () => (spec ? describeExampleCards(spec.cards, spec.attributes, colorblind) : []),
    [spec, colorblind]
  );

  if (!rendered || !spec || !effective) return null;

  const isNarrow = winW < 360;
  const compact = isNarrow || winH < 660;
  const cardWidth = isNarrow ? 64 : compact ? 72 : 82;
  const cardHeight = isNarrow ? 42 : compact ? 48 : 54;
  const pad = {
    top: Math.max(10, insets.top + 8),
    bottom: Math.max(10, insets.bottom + 8),
    left: Math.max(10, insets.left + 8),
    right: Math.max(10, insets.right + 8),
  };

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={handleDismiss}>
      <View
        testID="pattern-nudge-modal"
        style={[st.overlay, { paddingTop: pad.top, paddingBottom: pad.bottom, paddingLeft: pad.left, paddingRight: pad.right }]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]} />
        <Animated.View role={closing ? undefined : 'dialog'} aria-modal={!closing} style={[st.panelWrap, panelStyle]}>
          <WashiTape variant="gold" angle={-2} width={54} height={12} opacity={0.92} style={st.topTape} />
          <CorrugatedFrame innerTone="cream" stitched showStackedPages={false} framePadding={6} corrugatedDepth={5} radius={16} style={st.frameOuter} innerStyle={st.frameInner}>
            <PaperTextureLayer tone="cream" opacity={0.44} />
            <Animated.View style={[st.body, compact && st.bodyCompact, contentStyle]}>
              <View style={st.headRow}>
                <PaperSticker borderPx={2} showShadow>
                  <FighterAvatar character={fighter} size={compact ? 46 : 54} mood="curious" emotion="aha_hint" animate={false} lightweight closeup="face" paperCutout={false} showStandeeBase={false} />
                </PaperSticker>
                <View style={st.headCopy}>
                  <PaperRibbon tone="gold" size="xs" notches="right" label={spec.ribbon} style={st.ribbon} textStyle={st.ribbonText} />
                  <Text testID="pattern-nudge-title" style={[st.title, { fontSize: scaleText(compact ? 16 : 18, textScale) }]}>{spec.title}</Text>
                </View>
              </View>

              <View style={st.previewCard} testID="pattern-nudge-cards">
                <View style={st.cardsLine}>
                  <View style={st.cardsCluster} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                    {cards.map(c => <PreviewCard key={c.id} card={c} width={cardWidth} height={cardHeight} />)}
                  </View>
                  <View style={st.validStamp}>
                    <Text style={st.validStampGlyph}>✓</Text>
                  </View>
                </View>
                <View style={st.chipsRow}>
                  {chips.map(chip => (
                    <View key={chip.attr} style={[st.chip, chip.ruleTag === 'diff' ? st.chipDiff : st.chipSame]}>
                      <Text style={[st.chipText, chip.ruleTag === 'diff' ? st.chipTextDiff : st.chipTextSame]}>
                        {chip.prefix ? `${chip.prefix}: ` : ''}{chip.text} ✓
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              <Text testID="pattern-nudge-body" style={[st.bodyText, { fontSize: scaleText(compact ? 12.5 : 13.5, textScale) }]}>
                {spec.body}
              </Text>

              <StitchedButton
                testID="pattern-nudge-dismiss"
                onPress={handleDismiss}
                variant="gold"
                size={compact ? 'sm' : 'md'}
                fullWidth
                label="Got it!"
                textStyle={st.ctaText}
              />
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backdrop: { backgroundColor: 'rgba(14, 21, 29, 0.68)' },
  panelWrap: { position: 'relative', width: '100%', maxWidth: 404, paddingTop: 5 },
  topTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 20 },
  frameOuter: { width: '100%' },
  frameInner: { position: 'relative', overflow: 'hidden' },
  body: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 13, gap: 11 },
  bodyCompact: { paddingHorizontal: 11, paddingTop: 11, paddingBottom: 10, gap: 8 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headCopy: { flex: 1, minWidth: 0, gap: 4 },
  ribbon: { alignSelf: 'flex-start', maxWidth: '100%' },
  ribbonText: { fontSize: 9.5, letterSpacing: 0.65 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, lineHeight: 22, flexShrink: 1 },
  previewCard: {
    backgroundColor: VALID_TINT,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: VALID_BORDER,
    borderBottomColor: '#62B88C',
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 7,
  },
  cardsLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardsCluster: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  fallbackCard: { flex: 1, borderRadius: 6, borderWidth: 1.2, borderColor: '#C9B79C', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', padding: 2 },
  fallbackCardText: { fontSize: 8.5, fontWeight: '800', color: INK, textAlign: 'center' },
  validStamp: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: VALID_GREEN,
    borderWidth: 1.8,
    borderBottomWidth: 3,
    borderColor: '#56C88C',
    borderBottomColor: VALID_GREEN_DARK,
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  validStampGlyph: { fontFamily: DISPLAY_FONT, fontSize: 18, lineHeight: 20, fontWeight: '900', color: '#FFFFFF' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  chip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2 },
  chipSame: { backgroundColor: '#D6F2E6', borderColor: '#3BA17A' },
  chipDiff: { backgroundColor: '#FCEEC2', borderColor: '#CFA034' },
  chipText: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '900' },
  chipTextSame: { color: '#115B41' },
  chipTextDiff: { color: '#7A4C05' },
  bodyText: { fontFamily: BODY_FONT, fontWeight: '800', color: INK, lineHeight: 19, textAlign: 'center' },
  ctaText: { fontFamily: DISPLAY_FONT, color: INK, fontWeight: '900', fontSize: 15, letterSpacing: 0.8, textTransform: 'uppercase' },
});

export default PatternNudgeModal;
