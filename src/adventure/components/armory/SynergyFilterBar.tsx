import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PaperTextureLayer } from '@/components/papercraft';
import { sfx } from '@/audio';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import {
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  type SynergyAttrId,
  type SynergyFilterGroupDef,
  type SynergyFilterGroupId,
} from '../../data/synergy';
import { isSynergyGroupActive, type SynergyFilterToken } from '../../loadout';
import { PassiveCraftIcon } from '../SharedCards';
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
            <PassiveCraftIcon icon={group.icon} size={11} color={active ? group.color : INK} />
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
          <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={8} />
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
                <PassiveCraftIcon icon={meta.icon} size={10} color={on ? meta.color : INK} />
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
  synergyFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 999,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#CEBC9E',
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  synergyFilterChipOn: { borderWidth: 1.75, borderBottomWidth: 3 },
  synergyFilterChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  synergyFilterChipTextOn: { fontWeight: '900', color: PAPER.ink },
  synergyChevron: { fontSize: 11, fontWeight: '900', color: PAPER.inkSoft },
  synergySubRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#CEBC9E',
    paddingHorizontal: 8,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  synergySubLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase' },
  synergySubChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#CEBC9E',
    backgroundColor: PAPER.cream,
  },
  synergySubChipOn: { borderWidth: 1.75, borderBottomWidth: 2.5 },
  synergySubChipAllOn: { backgroundColor: PAPER.walnut, borderColor: PAPER.ink },
  synergySubChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  synergySubChipTextOn: { fontWeight: '900', color: PAPER.ink },
  synergySubChipTextAllOn: { fontWeight: '900', color: PAPER.cream },
  synergyControlsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 2 },
  synergyControlsCount: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.teal, marginRight: 'auto' },
  matchModeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    overflow: 'hidden',
    backgroundColor: PAPER.creamDeep,
  },
  matchModeBtn: { paddingHorizontal: 8, paddingVertical: 3.5 },
  matchModeBtnOn: { backgroundColor: PAPER.teal },
  matchModeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  matchModeTextOn: { color: COLORS.canvasWhite, fontWeight: '900' },
  synergyClearChip: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.crimsonDark,
    backgroundColor: PAPER.roseBanner,
  },
  synergyClearText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
});
