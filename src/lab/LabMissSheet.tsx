/**
 * Why three cards were not a Set, on a page that waits for the player. The crosses come first, on the board; then this
 * opens and the clock stands still (alone: a party shares one clock). Top to bottom it is one thought: these three cards,
 * this trait broke, this is what it has to be.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { StaticCardFace } from '@/components/Card';
import { CARD_MOTION } from '@/components/CardMotion';
import { MotionModal } from '@/components/MotionModal';
import { StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { INK } from '@/components/ui';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LabSetCheck, LabSetFix, SetVerdictIcon } from './LabSetCheck';
import { checkSet, sayMiss } from './setCheck';
import type { LabMiss } from './missSheet';

/** The sheet opens as the crosses on the cards begin to fade: first what happened, then why. */
export const MISS_SHEET_AFTER_MS = CARD_MOTION.missXPopMs + CARD_MOTION.missXHoldMs;

export interface LabMissSheetProps {
  miss: LabMiss | null;
  onGotIt: () => void;
  /** Left out in the demo, where the rule is being learned. */
  onNever?: () => void;
  /** In a party the clock is everybody's and cannot stop. */
  clockRuns?: boolean;
  /** Wait for the crosses on the board. Not after a lost fight, when they are long gone. */
  afterMs?: number;
  reduced: boolean;
  topInset: number;
  bottomInset: number;
}

export const LabMissSheet: React.FC<LabMissSheetProps> = ({ miss, onGotIt, onNever, clockRuns = false, afterMs = MISS_SHEET_AFTER_MS, reduced, topInset, bottomInset }) => {
  const { width, height: windowH } = useWindowDimensions();
  const textScale = useTextScale();
  const [open, setOpen] = useState(false);
  /** Kept while the sheet leaves, so it does not go empty on its way out. */
  const [shown, setShown] = useState(miss);
  if (miss && shown !== miss) setShown(miss);
  if (!miss && open) setOpen(false);
  useEffect(() => {
    if (!miss) return;
    const t = setTimeout(() => setOpen(true), afterMs);
    return () => clearTimeout(t);
  }, [miss, afterMs]);
  const modal = useModalMotion(open);
  if (!shown || !modal.rendered) return null;

  const room = windowH - topInset - bottomInset;
  const short = room < 640, narrow = width < 380, side = width > room && room < 560;
  const lines = checkSet(shown.cards, shown.traits);
  const broken = lines.find(l => l.verdict === 'broken');
  const why = sayMiss(shown.cards, shown.traits) ?? '';
  const noCount = !shown.traits.includes('number');
  const pageW = Math.min(side ? 640 : 400, width - 20);
  const cardW = Math.min(104, ((side ? pageW * 0.46 : pageW) - 28 - 16) / 3);
  const cardH = Math.round(cardW * (short ? 0.98 : 1.18));

  const cards = (
    <View style={s.cards}>
      {shown.cards.map((card, i) => (
        <View key={`${card.id}-${i}`} style={{ width: cardW, height: cardH }}>
          <StaticCardFace card={plain(card)} spaciousSingle={noCount} instanceKey="miss" />
        </View>
      ))}
    </View>
  );
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} onRequestClose={onGotIt} accessibilityLabel={`Not a Match. ${why}`} testID="lab-miss-sheet">
      <View style={[s.over, { paddingTop: topInset + 10, paddingBottom: bottomInset + 10 }]} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dark, modal.backdropStyle]} />
        {/* A tap beside the page does nothing: it is easy to hit while you are still tapping cards. */}
        <Pressable style={StyleSheet.absoluteFill} accessible={false} />
        <Animated.View style={[s.page, PAPER_SHADOW.lg, { width: pageW }, short && s.pageShort, modal.panelStyle]}>
          <View style={s.head}>
            <SetVerdictIcon good={false} size={short ? 26 : 32} />
            <Text style={[s.title, { fontSize: scaleText(short ? 23 : 28, textScale) }]} numberOfLines={1}>Not a Match!</Text>
          </View>
          <View style={side ? s.sides : [s.stack, short && s.stackShort]}>
            <View style={[s.part, side && s.half, short && s.stackShort]}>
              {cards}
              <LabSetCheck testID="lab-miss-check" look="lines" lines={lines} reduced={reduced} narrow={narrow} tight={short || lines.length > 3} enterAfterMs={MS.quick} />
            </View>
            <View style={[s.part, side && s.half, short && s.stackShort]}>
              {broken && <LabSetFix testID="lab-miss-fix" line={broken} why={why} reduced={reduced} narrow={narrow} tight={short} enterAfterMs={MS.quick + MS.move} />}
              <StitchedButton testID="lab-miss-got-it" variant="gold" size={short ? 'md' : 'lg'} fullWidth label="Got it!" onPress={() => { if (!modal.closing) onGotIt(); }} />
              {clockRuns && <Text style={[s.clock, { fontSize: scaleText(13.5, textScale) }]}>The clock is still running!</Text>}
              {onNever && (
                <Pressable testID="lab-miss-never" onPress={() => { if (!modal.closing) onNever(); }} hitSlop={{ top: 6, bottom: 8, left: 20, right: 20 }} style={s.never} accessibilityRole="button">
                  <Text style={[s.neverText, { fontSize: scaleText(13.5, textScale) }]}>{'Don\'t show this again'}</Text>
                </Pressable>
              )}
            </View>
          </View>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

/** The four traits and nothing else: coins, bombs and marks have nothing to do with the rule. */
const plain = (c: LabMiss['cards'][number]): LabMiss['cards'][number] => ({ id: c.id, selected: false, color: c.color, shape: c.shape, number: c.number, shading: c.shading, ...(c.isWild ? { isWild: true } : null) });

const s = StyleSheet.create({
  over: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // Dark enough that the board behind it cannot be studied while the clock stands still.
  dark: { backgroundColor: 'rgba(38, 26, 16, 0.9)' },
  page: { padding: 16, gap: 12, borderRadius: 24, backgroundColor: '#FFF8EA', borderWidth: 2, borderBottomWidth: 5, borderColor: '#C9A877' },
  pageShort: { padding: 12, gap: 8, borderRadius: 20 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  title: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#96250A' },
  stack: { gap: 12 },
  stackShort: { gap: 8 },
  sides: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  part: { gap: 12 },
  half: { flex: 1, minWidth: 0 },
  cards: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  clock: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#96250A', textAlign: 'center' },
  never: { alignSelf: 'center', paddingVertical: 2 },
  neverText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: INK, opacity: 0.66, textDecorationLine: 'underline' },
});
