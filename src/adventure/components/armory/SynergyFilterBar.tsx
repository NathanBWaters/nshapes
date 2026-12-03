import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@/components/Icon';
import { sfx } from '@/audio';
import { COLORS } from '@/utils/colors';
import {
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  type SynergyAttrId,
  type SynergyFilterGroupDef,
  type SynergyFilterGroupId,
} from '../../data/synergy';
import { isSynergyGroupActive, type SynergyFilterToken } from '../../loadout';
import { INK } from '../ui';

export interface SynergyFilterBarProps {
  testIdPrefix: 'camp' | 'preview';
  selectedSynergies: readonly SynergyFilterToken[];
  expandedTraitGroups: readonly SynergyFilterGroupDef[];
  synergyMatchMode: 'all' | 'any';
  /** Optional count label displayed in active controls row (used by Camp). */
  resultCount?: number;
  onToggleGroup: (groupId: SynergyFilterGroupId) => void;
  onSelectGroupAll: (groupId: SynergyFilterGroupId) => void;
  onToggleSubAttr: (attr: SynergyAttrId) => void;
  onChangeMatchMode: (mode: 'all' | 'any') => void;
  onClear: () => void;
}

/**
 * Multi-select Synergy Graph filter bar (group chips, expandable trait sub-rows,
 * Bridge/Any match mode toggle, and Clear action) shared by Camp Armory and LevelPreview.
 */
export const SynergyFilterBar: React.FC<SynergyFilterBarProps> = ({
  testIdPrefix,
  selectedSynergies,
  expandedTraitGroups,
  synergyMatchMode,
  resultCount,
  onToggleGroup,
  onSelectGroupAll,
  onToggleSubAttr,
  onChangeMatchMode,
  onClear,
}) => (
  <>
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={st.chipStrip}
      testID={`${testIdPrefix}-synergy-filter-bar`}
    >
      {SYNERGY_FILTER_GROUPS.map(group => {
        const active = isSynergyGroupActive(selectedSynergies, group.id);
        const subSelectedCount = group.expandable
          ? group.attrs.filter(a => selectedSynergies.includes(a)).length
          : 0;
        return (
          <TouchableOpacity
            key={group.id}
            testID={`${testIdPrefix}-synergy-group-${group.id}`}
            onPress={() => {
              sfx('click');
              onToggleGroup(group.id);
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Filter by ${group.label} synergy`}
            style={[
              st.synergyFilterChip,
              active && [
                st.synergyFilterChipOn,
                { backgroundColor: group.paleBg, borderColor: group.color },
              ],
            ]}
          >
            <Icon name={group.icon} size={11} color={active ? group.color : INK} noShadow />
            <Text style={[st.synergyFilterChipText, active && st.synergyFilterChipTextOn]} numberOfLines={1}>
              {group.label}
              {subSelectedCount > 0 ? ` (${subSelectedCount})` : ''}
            </Text>
            {group.expandable && (
              <Text style={[st.synergyChevron, active && { color: group.color }]}>
                {active ? '▴' : '▾'}
              </Text>
            )}
          </TouchableOpacity>
        );
      })}
    </ScrollView>

    {expandedTraitGroups.map(group => {
      const anySelected = selectedSynergies.includes(group.id);
      return (
        <View
          key={group.id}
          style={st.synergySubRow}
          testID={`${testIdPrefix}-synergy-subrow-${group.id}`}
        >
          <Text style={st.synergySubLabel}>{group.label}:</Text>
          <TouchableOpacity
            testID={`${testIdPrefix}-synergy-suball-${group.id}`}
            onPress={() => {
              sfx('click');
              onSelectGroupAll(group.id);
            }}
            activeOpacity={0.8}
            style={[st.synergySubChip, anySelected && st.synergySubChipAllOn]}
          >
            <Text style={[st.synergySubChipText, anySelected && st.synergySubChipTextAllOn]}>
              Any {group.label}
            </Text>
          </TouchableOpacity>
          {group.attrs.map(attr => {
            const meta = SYNERGY_ATTR_META[attr];
            const on = selectedSynergies.includes(attr);
            return (
              <TouchableOpacity
                key={attr}
                testID={`${testIdPrefix}-synergy-attr-${attr}`}
                onPress={() => {
                  sfx('click');
                  onToggleSubAttr(attr);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Filter by ${meta.label}`}
                style={[
                  st.synergySubChip,
                  on && [
                    st.synergySubChipOn,
                    { backgroundColor: meta.paleBg, borderColor: meta.color },
                  ],
                ]}
              >
                <Icon name={meta.icon} size={10} color={on ? meta.color : INK} noShadow />
                <Text style={[st.synergySubChipText, on && st.synergySubChipTextOn]}>
                  {meta.label}
                </Text>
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
            {resultCount}{' '}
            {selectedSynergies.length >= 2 && synergyMatchMode === 'all'
              ? resultCount === 1
                ? 'bridge'
                : 'bridges'
              : resultCount === 1
                ? 'weapon'
                : 'weapons'}
          </Text>
        )}
        {selectedSynergies.length >= 2 && (
          <View style={st.matchModeToggle} testID={`${testIdPrefix}-synergy-mode-toggle`}>
            <TouchableOpacity
              testID={`${testIdPrefix}-synergy-mode-all`}
              onPress={() => {
                sfx('click');
                onChangeMatchMode('all');
              }}
              style={[st.matchModeBtn, synergyMatchMode === 'all' && st.matchModeBtnOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: synergyMatchMode === 'all' }}
            >
              <Text style={[st.matchModeText, synergyMatchMode === 'all' && st.matchModeTextOn]}>
                Match: All (Bridge)
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID={`${testIdPrefix}-synergy-mode-any`}
              onPress={() => {
                sfx('click');
                onChangeMatchMode('any');
              }}
              style={[st.matchModeBtn, synergyMatchMode === 'any' && st.matchModeBtnOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: synergyMatchMode === 'any' }}
            >
              <Text style={[st.matchModeText, synergyMatchMode === 'any' && st.matchModeTextOn]}>
                Any
              </Text>
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity
          testID={`${testIdPrefix}-synergy-clear`}
          onPress={() => {
            sfx('click');
            onClear();
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Clear synergy filters"
          style={st.synergyClearChip}
        >
          <Text style={st.synergyClearText}>✕ Clear</Text>
        </TouchableOpacity>
      </View>
    )}
  </>
);

const st = StyleSheet.create({
  chipStrip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 2 },
  synergyFilterChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: '#C5BCB0', backgroundColor: '#FAF7F2' },
  synergyFilterChipOn: { borderWidth: 2, borderBottomWidth: 3 },
  synergyFilterChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  synergyFilterChipTextOn: { fontWeight: '900', color: INK },
  synergyChevron: { fontSize: 11, fontWeight: '900', color: '#78716C' },
  synergySubRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1, borderColor: '#D6CFC4', paddingHorizontal: 7, paddingVertical: 5 },
  synergySubLabel: { fontSize: 11, fontWeight: '900', color: '#57534E', letterSpacing: 0.4, textTransform: 'uppercase' },
  synergySubChip: { flexDirection: 'row', alignItems: 'center', gap: 3.5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1.5, borderColor: '#C5BCB0', backgroundColor: COLORS.canvasWhite },
  synergySubChipOn: { borderWidth: 2, borderBottomWidth: 2.5 },
  synergySubChipAllOn: { backgroundColor: INK, borderColor: INK },
  synergySubChipText: { fontSize: 11, fontWeight: '800', color: INK },
  synergySubChipTextOn: { fontWeight: '900', color: INK },
  synergySubChipTextAllOn: { fontWeight: '900', color: COLORS.canvasWhite },
  synergyControlsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 2 },
  synergyControlsCount: { fontSize: 11, fontWeight: '900', color: '#0F766E', marginRight: 'auto' },
  matchModeToggle: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, borderWidth: 1.5, borderColor: INK, overflow: 'hidden', backgroundColor: COLORS.paperBeige },
  matchModeBtn: { paddingHorizontal: 8, paddingVertical: 3 },
  matchModeBtnOn: { backgroundColor: COLORS.logicTeal },
  matchModeText: { fontSize: 11, fontWeight: '800', color: INK },
  matchModeTextOn: { color: COLORS.canvasWhite, fontWeight: '900' },
  synergyClearChip: { paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 999, borderWidth: 1.5, borderColor: '#B91C1C', backgroundColor: '#FEE2E2' },
  synergyClearText: { fontSize: 11, fontWeight: '900', color: '#991B1B' },
});
