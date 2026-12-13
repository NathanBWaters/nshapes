import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PaperTextureLayer } from '@/components/papercraft';
import { sfx } from '@/audio';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import {
  SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS,
  type SynergyAttrId, type SynergyFilterGroupDef, type SynergyFilterGroupId,
} from '../../data/synergy';
import { isSynergyGroupActive, type SynergyFilterToken } from '../../loadout';
import { PassiveCraftIcon } from '../SharedCards';
import { ROW, paperBox, paperPill } from '../armoryHudShared';
import { INK } from '../ui';

export interface SynergyFilterBarProps {
  testIdPrefix: 'camp' | 'preview'; selectedSynergies: readonly SynergyFilterToken[];
  expandedTraitGroups: readonly SynergyFilterGroupDef[]; synergyMatchMode: 'all' | 'any'; resultCount?: number;
  onToggleGroup: (groupId: SynergyFilterGroupId) => void; onSelectGroupAll: (groupId: SynergyFilterGroupId) => void;
  onToggleSubAttr: (attr: SynergyAttrId) => void; onChangeMatchMode: (mode: 'all' | 'any') => void; onClear: () => void;
}

const MATCH_MODES = [{ id: 'all' as const, label: 'Match: All (Bridge)' }, { id: 'any' as const, label: 'Any' }] as const;

export const SynergyFilterBar: React.FC<SynergyFilterBarProps> = ({
  testIdPrefix, selectedSynergies, expandedTraitGroups, synergyMatchMode, resultCount,
  onToggleGroup, onSelectGroupAll, onToggleSubAttr, onChangeMatchMode, onClear,
}) => (
  <>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip} testID={`${testIdPrefix}-synergy-filter-bar`}>
      {SYNERGY_FILTER_GROUPS.map(group => {
        const active = isSynergyGroupActive(selectedSynergies, group.id);
        const subCount = group.expandable ? group.attrs.filter(a => selectedSynergies.includes(a)).length : 0;
        return (
          <TouchableOpacity key={group.id} testID={`${testIdPrefix}-synergy-group-${group.id}`} onPress={() => { sfx('click'); onToggleGroup(group.id); }} activeOpacity={0.8} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`Filter by ${group.label} synergy`} style={[st.synergyFilterChip, active && [st.synergyFilterChipOn, { backgroundColor: group.paleBg, borderColor: group.color }]]}>
            <PassiveCraftIcon icon={group.icon} size={11} color={active ? group.color : INK} />
            <Text style={[st.synergyFilterChipText, active && st.synergyFilterChipTextOn]} numberOfLines={1}>{group.label}{subCount > 0 ? ` (${subCount})` : ''}</Text>
            {group.expandable && <Text style={[st.synergyChevron, active && { color: group.color }]}>{active ? '▴' : '▾'}</Text>}
          </TouchableOpacity>
        );
      })}
    </ScrollView>

    {expandedTraitGroups.map(group => {
      const anySelected = selectedSynergies.includes(group.id);
      return (
        <View key={group.id} style={st.synergySubRow} testID={`${testIdPrefix}-synergy-subrow-${group.id}`}>
          <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={8} />
          <Text style={st.synergySubLabel}>{group.label}:</Text>
          <TouchableOpacity testID={`${testIdPrefix}-synergy-suball-${group.id}`} onPress={() => { sfx('click'); onSelectGroupAll(group.id); }} activeOpacity={0.8} style={[st.synergySubChip, anySelected && st.synergySubChipAllOn]}>
            <Text style={[st.synergySubChipText, anySelected && st.synergySubChipTextAllOn]}>Any {group.label}</Text>
          </TouchableOpacity>
          {group.attrs.map(attr => {
            const meta = SYNERGY_ATTR_META[attr];
            const on = selectedSynergies.includes(attr);
            return (
              <TouchableOpacity key={attr} testID={`${testIdPrefix}-synergy-attr-${attr}`} onPress={() => { sfx('click'); onToggleSubAttr(attr); }} activeOpacity={0.8} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Filter by ${meta.label}`} style={[st.synergySubChip, on && [st.synergySubChipOn, { backgroundColor: meta.paleBg, borderColor: meta.color }]]}>
                <PassiveCraftIcon icon={meta.icon} size={10} color={on ? meta.color : INK} />
                <Text style={[st.synergySubChipText, on && st.synergySubChipTextOn]}>{meta.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      );
    })}

    {selectedSynergies.length > 0 && (
      <View style={st.synergyControlsRow} testID={`${testIdPrefix}-synergy-controls`}>
        {resultCount !== undefined && (
          <Text style={st.synergyControlsCount} numberOfLines={1}>
            {resultCount} {selectedSynergies.length >= 2 && synergyMatchMode === 'all' ? (resultCount === 1 ? 'bridge' : 'bridges') : (resultCount === 1 ? 'weapon' : 'weapons')}
          </Text>
        )}
        {selectedSynergies.length >= 2 && (
          <View style={st.matchModeToggle} testID={`${testIdPrefix}-synergy-mode-toggle`}>
            {MATCH_MODES.map(m => (
              <TouchableOpacity key={m.id} testID={`${testIdPrefix}-synergy-mode-${m.id}`} onPress={() => { sfx('click'); onChangeMatchMode(m.id); }} style={[st.matchModeBtn, synergyMatchMode === m.id && st.matchModeBtnOn]} accessibilityRole="button" accessibilityState={{ selected: synergyMatchMode === m.id }}>
                <Text style={[st.matchModeText, synergyMatchMode === m.id && st.matchModeTextOn]}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <TouchableOpacity testID={`${testIdPrefix}-synergy-clear`} onPress={() => { sfx('click'); onClear(); }} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Clear synergy filters" style={st.synergyClearChip}>
          <Text style={st.synergyClearText}>✕ Clear</Text>
        </TouchableOpacity>
      </View>
    )}
  </>
);

const st = StyleSheet.create({
  chipStrip: { ...ROW, gap: 5, paddingVertical: 2 },
  synergyFilterChip: paperPill(PAPER.cream, '#CEBC9E', { gap: 4, paddingHorizontal: 9, paddingVertical: 4.5, borderWidth: 1.25, borderBottomWidth: 2, ...PAPER_SHADOW.sm }),
  synergyFilterChipOn: { borderWidth: 1.75, borderBottomWidth: 3 },
  synergyFilterChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  synergyFilterChipTextOn: { fontWeight: '900', color: PAPER.ink },
  synergyChevron: { fontSize: 11, fontWeight: '900', color: PAPER.inkSoft },
  synergySubRow: { ...ROW, position: 'relative', flexWrap: 'wrap', gap: 5, backgroundColor: PAPER.creamDeep, borderRadius: 9, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#CEBC9E', paddingHorizontal: 8, paddingVertical: 6, overflow: 'hidden' },
  synergySubLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase' },
  synergySubChip: paperPill(PAPER.cream, '#CEBC9E', { gap: 3.5, paddingHorizontal: 8, paddingVertical: 3.5, borderWidth: 1.25 }),
  synergySubChipOn: { borderWidth: 1.75, borderBottomWidth: 2.5 },
  synergySubChipAllOn: { backgroundColor: PAPER.walnut, borderColor: PAPER.ink },
  synergySubChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  synergySubChipTextOn: { fontWeight: '900', color: PAPER.ink },
  synergySubChipTextAllOn: { fontWeight: '900', color: PAPER.cream },
  synergyControlsRow: { ...ROW, flexWrap: 'wrap', gap: 6, paddingTop: 2 },
  synergyControlsCount: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.teal, marginRight: 'auto' },
  matchModeToggle: paperBox(PAPER.creamDeep, PAPER.kraftRim, 8, { ...ROW, overflow: 'hidden' }),
  matchModeBtn: { paddingHorizontal: 8, paddingVertical: 3.5 },
  matchModeBtnOn: { backgroundColor: PAPER.teal },
  matchModeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  matchModeTextOn: { color: COLORS.canvasWhite, fontWeight: '900' },
  synergyClearChip: paperPill(PAPER.roseBanner, PAPER.crimsonDark, { paddingHorizontal: 9, paddingVertical: 3.5 }),
  synergyClearText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
});
