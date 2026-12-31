/**
 * The cards of your deck, at the bottom of the Deck page: first the ones that were changed, the most changed first, with
 * one small picture under a card for each thing done to it, then the plain ones, sorted by look. What a tapped card has
 * to say stands at the bottom of the sheet (`LabDeckReading`), so the cards stay where they are from tap to tap.
 */
import React, { memo, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StaticCardFace, type VisualCard } from '@/components/Card';
import Icon from '@/components/Icon';
import { CraftIcon } from '@/components/papercraft';
import { AnimatedDisclosure, INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { bornAs, countDeckChanges, deckCardName, sortDeckByChanges, type ChangedDeckCard, type DeckChange } from './deckChanges';
import type { CardDna } from './deckEngine';
import type { LabDeckCard } from './types';

const GAP = 6;
const CHANGED_MIN_W = 66;
const PLAIN_MIN_W = 46;
/** Border and padding around a card that can be tapped, on both sides together. */
const FRAME = 9;
/** The page opens with the cards that are in sight; the others are drawn a few at a time after it is up. */
const FIRST_CARDS = 8;
const CARD_BATCH = 9;
/** What a changed card is taller than its face by: its frame, and one line of pictures. */
const UNDER_CARD = 34;

const heightOf = (w: number) => Math.round(w * 1.3);

/** How many cards fit side by side, and how wide each one is. */
const gridOf = (width: number, minW: number): { cols: number; w: number } => {
  const cols = Math.max(3, Math.floor((width + GAP) / (minW + GAP)));
  return { cols, w: Math.floor((width - GAP * (cols - 1)) / cols) };
};

/** What a card looks like. What was done to it is told by the pictures under it, so no badge has to fit in here. */
const faceOf = (card: CardDna & Partial<LabDeckCard>, id: string): VisualCard => ({
  id, selected: false, shape: card.shape, color: card.color, number: card.number, shading: card.shading,
  material: card.material, wildMask: card.wildMask, holo: card.holo,
});

const ChangeIcon: React.FC<{ of: DeckChange; size: number }> = ({ of: change, size }) =>
  (change.craft ? <CraftIcon name={change.craft} size={size} /> : <Icon name={change.icon} size={size} color={change.color} noShadow />);

const Face: React.FC<{ card: VisualCard; w: number }> = memo(function Face({ card, w }) {
  const h = heightOf(w);
  return <View style={{ width: w, height: h }}><StaticCardFace card={card} instanceKey="deck" cellW={w} cellH={h} bare /></View>;
});

/** What was done to the card you tapped, at the bottom of the sheet. Painted over: what it was, then what it is now. */
export const LabDeckReading: React.FC<{ of: ChangedDeckCard | null; maxHeight: number; onClose: () => void; onHeight: (h: number) => void }> = ({ of, maxHeight, onClose, onHeight }) => {
  const textScale = useTextScale();
  // Kept while the panel leaves, so that it does not go empty first.
  const [shown, setShown] = useState(of);
  if (of && of !== shown) setShown(of);
  const reading = of ?? shown;
  if (!reading) return null;
  const { card, changes } = reading;
  const born = bornAs(card);
  const painted = born !== null && (['color', 'shape', 'number', 'shading'] as const).some(t => born[t] !== card[t]);
  return (
    <View style={s.dock} pointerEvents={of ? 'box-none' : 'none'}>
      <AnimatedDisclosure visible={of !== null}>
        <View style={[s.reading, PAPER_SHADOW.lg, { maxHeight }]} testID="lab-deck-reading" onLayout={e => onHeight(Math.ceil(e.nativeEvent.layout.height))}>
          <View style={s.readingHead}>
            <View style={s.pair} accessible accessibilityLabel={painted ? `It was ${deckCardName(born)}` : deckCardName(card)}>
              {painted && <><Face card={faceOf(born, `${card.id}-was`)} w={42} /><Text style={s.arrow}>→</Text></>}
              <Face card={faceOf(card, `${card.id}-now`)} w={42} />
            </View>
            <View style={s.readingTitle}>
              <Text style={[s.name, { fontSize: scaleText(15, textScale) }]}>{deckCardName(card)}</Text>
              <Text style={[s.note, { fontSize: scaleText(13, textScale) }]}>{changes.length} {changes.length === 1 ? 'change' : 'changes'}</Text>
            </View>
            <TactilePressable testID="lab-deck-reading-close" translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); onClose(); }} style={s.close} hitSlop={6} accessibilityRole="button" accessibilityLabel="Close this card">
              <Icon name="lorc/cross-mark" size={14} color={INK} noShadow />
            </TactilePressable>
          </View>
          <ScrollView style={s.lines} contentContainerStyle={s.linesIn} showsVerticalScrollIndicator={false}>
            {changes.map(change => (
              <View key={change.id} style={s.line} testID={`lab-deck-change-${change.id}`}>
                <View style={[s.lineIcon, { backgroundColor: change.bg }]}><ChangeIcon of={change} size={20} /></View>
                <View style={s.lineText}>
                  <Text style={[s.lineName, change.bad && s.bad, { fontSize: scaleText(14, textScale) }]}>{change.name}</Text>
                  <Text style={[s.lineSays, { fontSize: scaleText(13.5, textScale) }]}>{change.says}</Text>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </AnimatedDisclosure>
    </View>
  );
};

const ChangedCard: React.FC<{ of: ChangedDeckCard; w: number; on: boolean; onPress: (of: ChangedDeckCard) => void }> = memo(function ChangedCard({ of, w, on, onPress }) {
  const { card, changes } = of;
  const face = useMemo(() => faceOf(card, card.id), [card]);
  const inner = w - FRAME;
  return (
    <TactilePressable
      testID={`lab-deck-card-${card.id}`}
      translateY={BTN_PRESS.smallTranslateY}
      onPress={() => onPress(of)}
      style={[s.changed, { width: w }, on && s.changedOn]}
      accessibilityRole="button"
      accessibilityState={{ expanded: on }}
      accessibilityLabel={`${deckCardName(card)}. ${changes.map(c => c.name).join(', ')}`}
    >
      <Face card={face} w={inner} />
      <View style={s.pips}>
        {changes.map(change => (
          <View key={change.id} style={[s.pip, { backgroundColor: change.bg }]}><ChangeIcon of={change} size={13} /></View>
        ))}
      </View>
    </TactilePressable>
  );
});

const PlainCard: React.FC<{ card: LabDeckCard; w: number }> = memo(function PlainCard({ card, w }) {
  const face = useMemo(() => faceOf(card, card.id), [card]);
  return <View accessible accessibilityLabel={deckCardName(card)} testID="lab-deck-plain-card"><Face card={face} w={w} /></View>;
});

const Title: React.FC<{ text: string; count: number; hint?: string }> = ({ text, count, hint }) => {
  const textScale = useTextScale();
  return (
    <View style={s.titleRow}>
      <Text style={[s.title, { fontSize: scaleText(16, textScale) }]} accessibilityRole="header">{text}</Text>
      <Text style={[s.note, { fontSize: scaleText(13, textScale) }]}>{count}</Text>
      {hint ? <Text style={[s.hint, { fontSize: scaleText(12.5, textScale) }]}>{hint}</Text> : null}
    </View>
  );
};

export interface LabDeckCardsProps {
  deck: readonly LabDeckCard[];
  /** The changed card being read. */
  picked: ChangedDeckCard | null;
  onPick: (card: ChangedDeckCard | null) => void;
}

export const LabDeckCards: React.FC<LabDeckCardsProps> = ({ deck, picked, onPick }) => {
  const textScale = useTextScale();
  const window = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  // The sheet is at most 540 wide, with 5 of border and 28 of padding: right on the first frame, then measured.
  const width = measured || Math.min(540, window.width - 20) - 33;
  const { changed, plain } = useMemo(() => sortDeckByChanges(deck), [deck]);
  const kinds = useMemo(() => countDeckChanges(changed), [changed]);
  const pickedId = picked?.card.id ?? null;
  const press = (of: ChangedDeckCard) => { sfx('click'); onPick(of.card.id === pickedId ? null : of); };

  const [drawn, setDrawn] = useState(FIRST_CARDS);
  const more = drawn < deck.length;
  useEffect(() => {
    if (!more) return;
    const frame = requestAnimationFrame(() => setDrawn(n => n + CARD_BATCH));
    return () => cancelAnimationFrame(frame);
  }, [more, drawn]);

  const big = gridOf(width, CHANGED_MIN_W);
  const small = gridOf(width, PLAIN_MIN_W);
  // Both lists have their full height from the start: the page does not grow while the cards are drawn.
  const tall = (count: number, cols: number, h: number) => { const rows = Math.ceil(count / cols); return rows * h + (rows - 1) * GAP; };

  return (
    <View style={s.all} onLayout={e => setMeasured(Math.floor(e.nativeEvent.layout.width))}>
      <View style={s.section} testID="lab-deck-changed">
        <Title text="Changed cards" count={changed.length} hint={changed.length > 0 ? 'Tap one to see why' : undefined} />
        {changed.length === 0 ? (
          <Text style={[s.none, { fontSize: scaleText(13.5, textScale) }]} testID="lab-deck-no-changed">None yet. Your gear and the Shop change them.</Text>
        ) : (
          <>
            <View style={s.kinds}>
              {kinds.map(({ change, count }) => (
                <View key={change.id} testID={`lab-deck-stat-${change.id}`} style={[s.kind, { backgroundColor: change.bg }]} accessible accessibilityLabel={`${change.name}: ${count}`}>
                  <ChangeIcon of={change} size={16} />
                  <Text style={[s.kindText, { fontSize: scaleText(12.5, textScale) }]}>{change.name}</Text>
                  <Text style={[s.kindCount, { color: change.color, fontSize: scaleText(13.5, textScale) }]}>{count}</Text>
                </View>
              ))}
            </View>
            <View style={[s.cards, { minHeight: tall(changed.length, big.cols, heightOf(big.w - FRAME) + UNDER_CARD) }]}>
              {changed.slice(0, drawn).map(c => <ChangedCard key={c.card.id} of={c} w={big.w} on={c.card.id === pickedId} onPress={press} />)}
            </View>
          </>
        )}
      </View>

      {plain.length > 0 && (
        <View style={s.section} testID="lab-deck-plain">
          <Title text="Plain cards" count={plain.length} />
          <View style={[s.cards, { minHeight: tall(plain.length, small.cols, heightOf(small.w)) }]}>
            {plain.slice(0, Math.max(0, drawn - changed.length)).map(card => <PlainCard key={card.id} card={card} w={small.w} />)}
          </View>
        </View>
      )}
    </View>
  );
};

const SOFT = '#6B5744';
const s = StyleSheet.create({
  all: { gap: 20 },
  section: { gap: 9 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  note: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: SOFT, fontVariant: ['tabular-nums'] },
  hint: { flex: 1, textAlign: 'right', fontFamily: BODY_FONT, fontWeight: '700', color: SOFT },
  none: { fontFamily: BODY_FONT, fontWeight: '700', color: SOFT },

  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 28, paddingHorizontal: 8, borderRadius: 9 },
  kindText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: INK },
  kindCount: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },

  cards: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', gap: GAP },
  changed: { alignItems: 'center', gap: 4, padding: 2, paddingBottom: 5, borderRadius: 13, borderWidth: 2.5, borderColor: 'transparent' },
  changedOn: { borderColor: INK, backgroundColor: PAPER.goldLight },
  pips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2 },
  pip: { width: 18, height: 18, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },

  dock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  reading: { gap: 10, padding: 14, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: '#FFFDF7', borderTopWidth: 1.5, borderColor: '#E4D3B0' },
  readingHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  readingTitle: { flex: 1, minWidth: 0 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  arrow: { fontFamily: BODY_FONT, fontSize: 17, fontWeight: '900', color: SOFT },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  close: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderBottomWidth: 3, borderColor: '#CBB28B' },
  lines: { flexGrow: 0, flexShrink: 1 },
  linesIn: { gap: 9 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lineIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  lineText: { flex: 1, minWidth: 0 },
  lineName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  lineSays: { fontFamily: BODY_FONT, fontWeight: '700', color: '#4A3826' },
  bad: { color: '#B42318' },
});
