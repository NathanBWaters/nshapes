/**
 * Your deck, one of the three pages of your Build (`LabBuildDrawer.tsx`): how many cards of each kind, and the special
 * ones you have. A kind you have none of is not listed. In a fight it opens on the cards that are still to come, never
 * in the order they will come.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { cardColorHex, useColorblind } from '@/utils/cardColors';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getDeckSummary, type DeckTraitName } from './deckEngine';
import type { LabDeckCard } from './types';

export interface LabDeckTabProps {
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

interface SpecialChipSpec {
  id: string;
  label: string;
  count: number;
  icon: IconName;
  color: string;
  bg: string;
  border: string;
  note?: string;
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

const WILD_TRAIT_SHORT: Readonly<Record<DeckTraitName, string>> = {
  color: 'Color',
  shape: 'Shape',
  number: 'Count',
  shading: 'Shading',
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
            <Text style={[s.barSegText, { color: seg.count > 0 ? seg.ink : '#7A6855', fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>
              {seg.label} {seg.count}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
};

export const LabDeckTab: React.FC<LabDeckTabProps> = ({ deck, drawPile }) => {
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

  const mutationChips: SpecialChipSpec[] = useMemo(() => [
    { id: 'glass', label: 'Glass ×2', count: summary.glassCount, icon: 'lorc/crystal-shine', color: '#0F766E', bg: '#CCFBF1', border: '#2DD4BF' },
    { id: 'steel', label: 'Steel ×1.2', count: summary.steelCount, icon: 'lorc/anvil', color: '#475569', bg: '#E2E8F0', border: '#94A3B8' },
    { id: 'gold', label: 'Gold ×2 coins', count: summary.goldCount, icon: 'lorc/crown-coin', color: '#A16207', bg: '#FEF3C7', border: '#EAB308' },
    { id: 'sticky', label: 'Sticky', count: summary.stickyCount, icon: 'lorc/flowers', color: '#B45309', bg: '#FFEDD5', border: '#F59E0B' },
    { id: 'holo', label: 'Holo ×1.5', count: summary.holoCount, icon: 'delapouite/sparkles', color: '#7C3AED', bg: '#F3E8FF', border: '#C084FC' },
    {
      id: 'wild',
      label: 'Wild',
      count: summary.singleWildCount,
      icon: 'delapouite/card-joker',
      color: '#6D28D9',
      bg: '#EDE9FE',
      border: '#A78BFA',
      note: summary.singleWildCount > 0
        ? (['color', 'shape', 'number', 'shading'] as const)
            .filter(t => summary.wildByTrait[t] > 0)
            .map(t => `${WILD_TRAIT_SHORT[t]} ${summary.wildByTrait[t]}`)
            .join(' · ')
        : undefined,
    },
    {
      id: 'retrigger',
      label: 'Goes twice ↻',
      count: summary.totalRetriggerStamps,
      icon: 'lorc/cycle',
      color: '#0F766E',
      bg: '#CCFBF1',
      border: '#5EEAD4',
      note: summary.retriggerCardCount > 0 ? `${summary.retriggerCardCount} cards` : undefined,
    },
  ], [summary]);

  const stampChips: SpecialChipSpec[] = useMemo(() => [
    { id: 'oil', label: 'Oil Slick', count: summary.stamps.oil, icon: 'delapouite/swamp', color: '#92400E', bg: '#FEF3C7', border: '#D97706' },
    { id: 'powder', label: 'Powder Seal', count: summary.stamps.powder, icon: 'lorc/bright-explosion', color: '#C2410C', bg: '#FFEDD5', border: '#FB923C' },
    { id: 'prism', label: 'Prism', count: summary.stamps.prism, icon: 'delapouite/prism', color: '#0369A1', bg: '#E0F2FE', border: '#38BDF8' },
    { id: 'mirror', label: 'Mirror', count: summary.stamps.mirror, icon: 'lorc/mirror-mirror', color: '#4338CA', bg: '#EEF2FF', border: '#818CF8' },
    { id: 'time_crystal', label: 'Time Crystal', count: summary.stamps.time_crystal, icon: 'lorc/hourglass', color: '#0E7490', bg: '#ECFEFF', border: '#22D3EE' },
    ...(summary.cursedChestCount > 0
      ? [{ id: 'cursed_chest', label: 'Hourglass Chest', count: summary.cursedChestCount, icon: 'skoll/open-treasure-chest' as IconName, color: '#B42318', bg: '#FEE2E2', border: '#F87171' }]
      : []),
    ...(summary.bombedChestCount > 0
      ? [{ id: 'bombed_chest', label: 'Bombed Chest', count: summary.bombedChestCount, icon: 'delapouite/time-dynamite' as IconName, color: '#991B1B', bg: '#FEE2E2', border: '#EF4444' }]
      : []),
  ], [summary]);

  const special = [...mutationChips, ...stampChips].filter(chip => chip.count > 0);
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
              onPress={() => { sfx('click'); setScope(sc.id); }}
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

      <View style={s.section}>
        <Text style={[s.sectionTitle, { fontSize: scaleText(16, textScale) }]} accessibilityRole="header">Special cards</Text>
        {special.length === 0 ? (
          <Text style={[s.none, { fontSize: scaleText(13.5, textScale) }]} testID="lab-deck-no-special">None yet. Your gear and the Shop make them.</Text>
        ) : (
          <View style={s.chipGrid} testID="lab-deck-special">
            {special.map(chip => (
              <View
                key={chip.id}
                testID={`lab-deck-stat-${chip.id}`}
                style={[s.chip, { backgroundColor: chip.bg, borderColor: chip.border }]}
                accessible
                accessibilityLabel={`${chip.label}: ${chip.count}${chip.note ? ` (${chip.note})` : ''}`}
              >
                <Icon name={chip.icon} size={17} color={chip.color} noShadow />
                <View style={s.chipTextCol}>
                  <Text style={[s.chipLabel, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{chip.label}</Text>
                  {chip.note ? <Text style={[s.chipNote, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{chip.note}</Text> : null}
                </View>
                <Text style={[s.chipCount, { color: chip.color, fontSize: scaleText(14, textScale) }]}>{chip.count}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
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
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 11,
    borderWidth: 1.5,
  },
  none: { fontFamily: BODY_FONT, fontWeight: '700', color: '#6B5744' },
  chipTextCol: { flex: 1, minWidth: 0 },
  chipLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  chipNote: { fontFamily: BODY_FONT, fontWeight: '700', color: '#5C4A3A' },
  chipCount: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
