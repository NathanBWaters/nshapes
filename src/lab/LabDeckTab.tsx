/**
 * Your deck, one of the three pages of your Build (`LabBuildDrawer.tsx`): how many cards of each kind, then the
 * cards themselves (`LabDeckCards.tsx`). In a fight it opens on the cards that are still to come, never in the order
 * they will come.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { cardColorHex, useColorblind } from '@/utils/cardColors';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getDeckSummary } from './deckEngine';
import { LabDeckCards, type LabDeckCardsProps } from './LabDeckCards';
import type { LabDeckCard } from './types';

export interface LabDeckTabProps extends Pick<LabDeckCardsProps, 'picked' | 'onPick'> {
  deck: readonly LabDeckCard[];
  /** In a fight: the cards that are still to come. */
  drawPile?: readonly LabDeckCard[];
}

interface BarSegment {
  key: string;
  label: string;
  count: number;
  bg: string;
  ink: string;
}

const TRAIT_VALUE_LABEL: Readonly<Record<string, string>> = {
  red: 'Orange',
  green: 'Blue',
  purple: 'Purple',
  oval: 'Circles',
  diamond: 'Triangles',
  squiggle: 'Bolts',
  1: '1s',
  2: '2s',
  3: '3s',
  solid: 'Solid',
  striped: 'Striped',
  open: 'Open',
};

const DistributionBar: React.FC<{ title: string; segments: readonly BarSegment[]; testID: string }> = ({ title, segments, testID }) => {
  const textScale = useTextScale();
  return (
    <View style={s.barRow} testID={testID}>
      <Text style={[s.barLabel, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{title}</Text>
      <View style={s.barTrack}>
        {segments.map(seg => (
          <View
            key={seg.key}
            style={[
              s.barSeg,
              {
                flexGrow: Math.max(seg.count, 1),
                backgroundColor: seg.count > 0 ? seg.bg : '#EFE7D6',
                opacity: seg.count > 0 ? 1 : 0.45,
              },
            ]}
            accessible
            accessibilityLabel={`${seg.label}: ${seg.count}`}
          >
            <Text style={[s.barSegText, { color: seg.count > 0 ? seg.ink : PAPER.inkMuted, fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>
              {seg.label} {seg.count}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
};

export const LabDeckTab: React.FC<LabDeckTabProps> = ({ deck, drawPile, picked, onPick }) => {
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const hasDrawPile = Boolean(drawPile);
  const [scope, setScope] = useState<'all' | 'draw'>(() => (drawPile ? 'draw' : 'all'));

  const activeScope = hasDrawPile ? scope : 'all';
  const activeCards = activeScope === 'draw' && drawPile ? drawPile : deck;
  const summary = useMemo(() => getDeckSummary(activeCards), [activeCards]);

  const orangeHex = cardColorHex('red', undefined, colorblind);
  const blueHex = cardColorHex('green', undefined, colorblind);
  const purpleHex = cardColorHex('purple', undefined, colorblind);

  const colorSegs: BarSegment[] = useMemo(() => [
    { key: 'red', label: 'Orange', count: summary.byColor.red, bg: orangeHex, ink: '#FFFDF7' },
    { key: 'green', label: 'Blue', count: summary.byColor.green, bg: blueHex, ink: '#FFFDF7' },
    { key: 'purple', label: 'Purple', count: summary.byColor.purple, bg: purpleHex, ink: '#FFFDF7' },
  ], [summary.byColor, orangeHex, blueHex, purpleHex]);

  const shapeSegs: BarSegment[] = useMemo(() => [
    { key: 'oval', label: 'Circle', count: summary.byShape.oval, bg: '#FEF3C7', ink: '#78350F' },
    { key: 'diamond', label: 'Triangle', count: summary.byShape.diamond, bg: '#E0F2FE', ink: '#075985' },
    { key: 'squiggle', label: 'Bolt', count: summary.byShape.squiggle, bg: '#F3E8FF', ink: '#581C87' },
  ], [summary.byShape]);

  const numberSegs: BarSegment[] = useMemo(() => [
    { key: '1', label: 'One', count: summary.byNumber[1], bg: '#E6F4EA', ink: '#14532D' },
    { key: '2', label: 'Two', count: summary.byNumber[2], bg: '#DBEAFE', ink: '#1E3A8A' },
    { key: '3', label: 'Three', count: summary.byNumber[3], bg: '#FCE7F3', ink: '#831843' },
  ], [summary.byNumber]);

  const shadingSegs: BarSegment[] = useMemo(() => [
    { key: 'solid', label: 'Solid', count: summary.byShading.solid, bg: '#5B4632', ink: '#FFFDF7' },
    { key: 'striped', label: 'Striped', count: summary.byShading.striped, bg: '#D7C3A1', ink: '#3B2C1E' },
    { key: 'open', label: 'Open', count: summary.byShading.open, bg: '#FFFDF7', ink: '#3B2C1E' },
  ], [summary.byShading]);

  const scopes = drawPile
    ? ([{ id: 'draw', label: `Still to come (${drawPile.length})` }, { id: 'all', label: `All (${deck.length})` }] as const)
    : null;

  return (
    <>
      {scopes && (
        <View style={s.scopeRow} accessibilityRole="tablist">
          {scopes.map(sc => (
            <TactilePressable
              key={sc.id}
              testID={`lab-deck-tab-${sc.id}`}
              translateY={BTN_PRESS.smallTranslateY}
              onPress={() => { sfx('click'); onPick(null); setScope(sc.id); }}
              style={[s.scopeTab, activeScope === sc.id && s.scopeTabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeScope === sc.id }}
            >
              <Text style={[s.scopeTabText, { fontSize: scaleText(13, textScale) }]}>{sc.label}</Text>
            </TactilePressable>
          ))}
        </View>
      )}

      <View style={s.section}>
        <Text style={[s.sectionTitle, { fontSize: scaleText(16, textScale) }]} accessibilityRole="header">
          {summary.totalCards} {summary.totalCards === 1 ? 'card' : 'cards'}
        </Text>
        <View style={s.bars}>
          <DistributionBar title="Color" segments={colorSegs} testID="lab-deck-bar-color" />
          <DistributionBar title="Shape" segments={shapeSegs} testID="lab-deck-bar-shape" />
          <DistributionBar title="Count" segments={numberSegs} testID="lab-deck-bar-number" />
          <DistributionBar title="Shading" segments={shadingSegs} testID="lab-deck-bar-shading" />
        </View>
        {summary.fragileTraits.length > 0 && (
          <View style={s.warnBox} testID="lab-deck-fragile-warning">
            <Icon name="lorc/laser-warning" size={16} color="#B42318" noShadow />
            <Text style={[s.warnText, { fontSize: scaleText(12.5, textScale) }]}>
              Only a few left: {summary.fragileTraits.slice(0, 3).map(f => `${TRAIT_VALUE_LABEL[String(f.value)] ?? String(f.value)} (${f.count})`).join(', ')}
            </Text>
          </View>
        )}
      </View>

      <LabDeckCards deck={activeCards} picked={picked} onPick={onPick} />
    </>
  );
};

const s = StyleSheet.create({
  scopeRow: { flexDirection: 'row', gap: 6 },
  scopeTab: { flex: 1, minHeight: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8DAC0', borderWidth: 1.5, borderColor: '#C9B18A' },
  scopeTabOn: { backgroundColor: PAPER.goldLight, borderColor: INK },
  scopeTabText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  section: { gap: 7 },
  sectionTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  bars: { gap: 7 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { width: 54, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5C4A3A' },
  barTrack: { flex: 1, flexDirection: 'row', height: 26, borderRadius: 8, overflow: 'hidden', borderWidth: 1.5, borderColor: '#8C7354' },
  barSeg: { flexBasis: 0, minWidth: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  barSegText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FDE7E4',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D9867C',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  warnText: { flex: 1, fontFamily: BODY_FONT, fontWeight: '800', color: '#991B1B' },
});
