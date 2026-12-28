/**
 * Compact 1-tap Deck Inspector (`LabDeckDrawer.tsx` — Master Plan v3 §6.1).
 *
 * Glanceable in <= 2 seconds:
 *  - 4 trait distribution bars (Color: Orange/Blue/Purple · Shape: Circle/Triangle/Bolt · Count: 1/2/3 · Shading: Solid/Striped/Open)
 *  - Counts of Glass, Steel, Gold, Sticky, Holo, Single-Trait Wilds, Retriggers, and Pop-Off Stamps
 *  - Fragile-trait Rainbow warning when any trait value drops under 3 copies
 *  - Optional Draw Pile vs. All Deck toggle during live fights (never leaks exact draw order)
 */
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { PaperTextureLayer } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { cardColorHex, useColorblind } from '@/utils/cardColors';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getDeckSummary, type DeckTraitName } from './deckEngine';
import type { LabDeckCard } from './types';

export interface LabDeckDrawerProps {
  visible: boolean;
  deck: readonly LabDeckCard[];
  /** Optional remaining draw pile in fights (defaults view to Draw Pile when provided). */
  drawPile?: readonly LabDeckCard[];
  onClose: () => void;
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
            <Text style={[s.barSegText, { color: seg.count > 0 ? seg.ink : '#7A6855', fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
              {seg.label} {seg.count}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
};

export const LabDeckDrawer: React.FC<LabDeckDrawerProps> = ({ visible, deck, drawPile, onClose }) => {
  const { height } = useWindowDimensions();
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const hasDrawPile = Boolean(drawPile);
  const [scope, setScope] = useState<'all' | 'draw'>(() => (drawPile ? 'draw' : 'all'));
  const modal = useModalMotion(visible, { sheet: true });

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
    { key: '1', label: '1× ·', count: summary.byNumber[1], bg: '#E6F4EA', ink: '#14532D' },
    { key: '2', label: '2× ·', count: summary.byNumber[2], bg: '#DBEAFE', ink: '#1E3A8A' },
    { key: '3', label: '3× ·', count: summary.byNumber[3], bg: '#FCE7F3', ink: '#831843' },
  ], [summary.byNumber]);

  const shadingSegs: BarSegment[] = useMemo(() => [
    { key: 'solid', label: 'Solid', count: summary.byShading.solid, bg: '#5B4632', ink: '#FFFDF7' },
    { key: 'striped', label: 'Striped', count: summary.byShading.striped, bg: '#D7C3A1', ink: '#3B2C1E' },
    { key: 'open', label: 'Open', count: summary.byShading.open, bg: '#FFFDF7', ink: '#3B2C1E' },
  ], [summary.byShading]);

  const mutationChips: SpecialChipSpec[] = useMemo(() => [
    { id: 'glass', label: 'Glass ×2', count: summary.glassCount, icon: 'lorc/crystal-shine', color: '#0F766E', bg: '#CCFBF1', border: '#2DD4BF' },
    { id: 'steel', label: 'Steel ×1.2', count: summary.steelCount, icon: 'lorc/anvil', color: '#475569', bg: '#E2E8F0', border: '#94A3B8' },
    { id: 'gold', label: 'Gold · 2× coins', count: summary.goldCount, icon: 'lorc/crown-coin', color: '#A16207', bg: '#FEF3C7', border: '#EAB308' },
    { id: 'sticky', label: 'Sticky', count: summary.stickyCount, icon: 'lorc/flowers', color: '#B45309', bg: '#FFEDD5', border: '#F59E0B' },
    { id: 'holo', label: 'Holo ×1.5', count: summary.holoCount, icon: 'delapouite/sparkles', color: '#7C3AED', bg: '#F3E8FF', border: '#C084FC' },
    {
      id: 'wild',
      label: 'Wilds',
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
      label: 'Retriggers ↻',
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

  const close = () => { sfx('click'); onClose(); };
  useAndroidBackHandler(() => { onClose(); return true; }, visible);
  if (!modal.rendered) return null;

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={onClose} accessibilityLabel="Your Deck">
      <View style={s.overlay} testID="lab-deck-drawer" pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.scrim, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View style={[s.sheet, PAPER_SHADOW.lg, { maxHeight: Math.min(height - 28, 720) }, modal.panelStyle]}>
          <View pointerEvents="none" style={s.texture}><PaperTextureLayer tone="cream" opacity={0.45} /></View>

          <View style={s.head}>
            <View style={s.headTitleRow}>
              <View style={s.headIcon}><Icon name="delapouite/stack" size={22} color="#FFFDF7" noShadow /></View>
              <View style={s.headText}>
                <Text style={[s.title, { fontSize: scaleText(17, textScale) }]} accessibilityRole="header">
                  Your Deck · {summary.totalCards} Cards
                </Text>
                <Text style={[s.sub, { fontSize: scaleText(12, textScale) }]}>
                  {summary.paperCount} Paper · {summary.totalCards - summary.paperCount} Upgraded · {summary.totalPopOffStamps} Stamps
                </Text>
              </View>
            </View>
            <TactilePressable testID="lab-deck-drawer-close" onPress={close} style={s.close} accessibilityRole="button" accessibilityLabel="Close Deck">
              <Icon name="lorc/cross-mark" size={18} color={INK} noShadow />
            </TactilePressable>
          </View>

          {hasDrawPile && drawPile && (
            <View style={s.scopeRow} accessibilityRole="tablist">
              <TactilePressable
                testID="lab-deck-tab-draw"
                translateY={BTN_PRESS.smallTranslateY}
                onPress={() => { sfx('click'); setScope('draw'); }}
                style={[s.scopeTab, activeScope === 'draw' && s.scopeTabOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeScope === 'draw' }}
              >
                <Text style={[s.scopeTabText, { fontSize: scaleText(13, textScale) }]}>Draw Pile ({drawPile.length})</Text>
              </TactilePressable>
              <TactilePressable
                testID="lab-deck-tab-all"
                translateY={BTN_PRESS.smallTranslateY}
                onPress={() => { sfx('click'); setScope('all'); }}
                style={[s.scopeTab, activeScope === 'all' && s.scopeTabOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeScope === 'all' }}
              >
                <Text style={[s.scopeTabText, { fontSize: scaleText(13, textScale) }]}>All Deck ({deck.length})</Text>
              </TactilePressable>
            </View>
          )}

          <ScrollView style={s.body} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
            <View style={s.section}>
              <Text style={[s.sectionTitle, { fontSize: scaleText(13.5, textScale) }]}>Trait Mix</Text>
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
                    Low supply: {summary.fragileTraits.slice(0, 3).map(f => `${TRAIT_VALUE_LABEL[String(f.value)] ?? String(f.value)} (${f.count})`).join(', ')}
                  </Text>
                </View>
              )}
            </View>

            <View style={s.section}>
              <Text style={[s.sectionTitle, { fontSize: scaleText(13.5, textScale) }]}>Materials, Wilds & Retriggers</Text>
              <View style={s.chipGrid} testID="lab-deck-mutations-grid">
                {mutationChips.map(chip => (
                  <View
                    key={chip.id}
                    testID={`lab-deck-stat-${chip.id}`}
                    style={[
                      s.chip,
                      { backgroundColor: chip.count > 0 ? chip.bg : '#F3ECDC', borderColor: chip.count > 0 ? chip.border : '#D5C3A3' },
                      chip.count === 0 && s.chipZero,
                    ]}
                    accessible
                    accessibilityLabel={`${chip.label}: ${chip.count}${chip.note ? ` (${chip.note})` : ''}`}
                  >
                    <Icon name={chip.icon} size={17} color={chip.color} noShadow />
                    <View style={s.chipTextCol}>
                      <Text style={[s.chipLabel, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{chip.label}</Text>
                      {chip.note ? <Text style={[s.chipNote, { fontSize: scaleText(10.5, textScale) }]} numberOfLines={1}>{chip.note}</Text> : null}
                    </View>
                    <Text style={[s.chipCount, { color: chip.count > 0 ? chip.color : '#8C7A66', fontSize: scaleText(14, textScale) }]}>
                      {chip.count}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={s.section}>
              <Text style={[s.sectionTitle, { fontSize: scaleText(13.5, textScale) }]}>Pop-Off Stamps</Text>
              <View style={s.chipGrid} testID="lab-deck-stamps-grid">
                {stampChips.map(chip => (
                  <View
                    key={chip.id}
                    testID={`lab-deck-stamp-${chip.id}`}
                    style={[
                      s.chip,
                      { backgroundColor: chip.count > 0 ? chip.bg : '#F3ECDC', borderColor: chip.count > 0 ? chip.border : '#D5C3A3' },
                      chip.count === 0 && s.chipZero,
                    ]}
                    accessible
                    accessibilityLabel={`${chip.label}: ${chip.count}`}
                  >
                    <Icon name={chip.icon} size={17} color={chip.color} noShadow />
                    <Text style={[s.chipLabel, s.chipLabelFlex, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{chip.label}</Text>
                    <Text style={[s.chipCount, { color: chip.count > 0 ? chip.color : '#8C7A66', fontSize: scaleText(14, textScale) }]}>
                      {chip.count}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const s = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 10 },
  scrim: { backgroundColor: 'rgba(30, 20, 12, 0.6)' },
  sheet: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: '#FBF5E6',
    borderRadius: 22,
    borderWidth: 2.5,
    borderBottomWidth: 6,
    borderColor: PAPER.kraftDark,
    overflow: 'hidden',
  },
  texture: { ...StyleSheet.absoluteFillObject },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 11,
    backgroundColor: '#8A6239',
    borderBottomWidth: 3,
    borderBottomColor: '#5B3E20',
  },
  headTitleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
  headIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#5B3E20' },
  headText: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  sub: { fontFamily: BODY_FONT, fontWeight: '700', color: '#F3DFC1' },
  close: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderBottomWidth: 4, borderColor: '#CBB28B' },
  scopeRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingTop: 10 },
  scopeTab: { flex: 1, minHeight: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8DAC0', borderWidth: 1.5, borderColor: '#C9B18A' },
  scopeTabOn: { backgroundColor: PAPER.goldLight, borderColor: INK },
  scopeTabText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  body: { flexGrow: 0 },
  content: { padding: 13, paddingBottom: 18, gap: 14 },
  section: { gap: 7 },
  sectionTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  bars: { gap: 7 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { width: 54, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5C4A3A' },
  barTrack: { flex: 1, flexDirection: 'row', height: 26, borderRadius: 8, overflow: 'hidden', borderWidth: 1.5, borderColor: '#8C7354' },
  barSeg: { flexBasis: 0, minWidth: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  barSegText: { fontFamily: MONO_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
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
  chipZero: { opacity: 0.56 },
  chipTextCol: { flex: 1, minWidth: 0 },
  chipLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  chipLabelFlex: { flex: 1, minWidth: 0 },
  chipNote: { fontFamily: BODY_FONT, fontWeight: '700', color: '#5C4A3A' },
  chipCount: { fontFamily: MONO_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
});

export default LabDeckDrawer;
