import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PaperTextureLayer } from '@/components/papercraft';
import { SpotlightTarget } from '@/spotlight';
import { sfx } from '@/audio';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import {
  EVOLUTION_TRIGGER_GROUPS,
  EVOLUTION_TRIGGER_META,
  countEvolutionTriggersInPool,
  isEvolutionTriggerGroupActive,
  type EvolutionTriggerFilterToken,
  type EvolutionTriggerGroupId,
  type EvolutionTriggerId,
  type EvolutionTriggerMatchMode,
} from '../../data/evolutionTriggers';
import {
  SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS,
  type SynergyAttrId, type SynergyFilterGroupDef, type SynergyFilterGroupId,
} from '../../data/synergy';
import { isSynergyGroupActive, type SynergyFilterToken } from '../../loadout';
import type { WeaponEvolutionDef } from '../../types';
import { PassiveCraftIcon } from '../SharedCards';
import { ROW, RotatingCaret, paperBox, paperPill } from '../armoryHudShared';
import { AnimatedDisclosure, INK, PopIn, TactilePressable } from '../ui';

export type ArmoryFilterTab = 'effects' | 'triggers';

export interface SynergyFilterBarProps {
  testIdPrefix: 'camp' | 'preview';
  selectedSynergies: readonly SynergyFilterToken[];
  expandedTraitGroups: readonly SynergyFilterGroupDef[];
  synergyMatchMode: 'all' | 'any';
  resultCount?: number;
  onToggleGroup: (groupId: SynergyFilterGroupId) => void;
  onSelectGroupAll: (groupId: SynergyFilterGroupId) => void;
  onToggleSubAttr: (attr: SynergyAttrId) => void;
  onChangeMatchMode: (mode: 'all' | 'any') => void;
  onClear: () => void;

  /** Only true once the player has unlocked evolutions (and evolutions are active). */
  showEvolutionTriggers?: boolean;
  /** Unlocked evolutions on owned weapons, used for spoiler-free counts and hiding 0-match triggers. */
  availableTriggerEvos?: readonly Pick<WeaponEvolutionDef, 'id' | 'condition'>[];
  selectedTriggers?: readonly EvolutionTriggerFilterToken[];
  triggerMatchMode?: EvolutionTriggerMatchMode;
  activeTab?: ArmoryFilterTab;
  onChangeActiveTab?: (tab: ArmoryFilterTab) => void;
  onToggleTriggerGroup?: (groupId: EvolutionTriggerGroupId) => void;
  onSelectTriggerGroupAll?: (groupId: EvolutionTriggerGroupId) => void;
  onToggleTriggerSub?: (triggerId: EvolutionTriggerId) => void;
  onChangeTriggerMatchMode?: (mode: EvolutionTriggerMatchMode) => void;
  onClearTriggers?: () => void;
  onClearAll?: () => void;

  /** Optional Spotlight target ID wrapped around the mode switcher row. */
  spotlightTargetId?: string;
  spotlightScrollRef?: React.RefObject<ScrollView | null>;
}

const MATCH_MODES = [{ id: 'all' as const, label: 'Match: All' }, { id: 'any' as const, label: 'Any' }] as const;
const EMPTY_TRIGGERS: readonly EvolutionTriggerFilterToken[] = [];
const EMPTY_EVOS: readonly Pick<WeaponEvolutionDef, 'id' | 'condition'>[] = [];
const HELP_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

export const SynergyFilterBar: React.FC<SynergyFilterBarProps> = ({
  testIdPrefix, selectedSynergies, expandedTraitGroups, synergyMatchMode, resultCount,
  onToggleGroup, onSelectGroupAll, onToggleSubAttr, onChangeMatchMode, onClear,
  showEvolutionTriggers = false, availableTriggerEvos = EMPTY_EVOS,
  selectedTriggers = EMPTY_TRIGGERS, triggerMatchMode = 'any',
  activeTab: controlledTab, onChangeActiveTab,
  onToggleTriggerGroup, onSelectTriggerGroupAll, onToggleTriggerSub, onChangeTriggerMatchMode,
  onClearTriggers, onClearAll,
  spotlightTargetId, spotlightScrollRef,
}) => {
  const [uncontrolledTab, setUncontrolledTab] = useState<ArmoryFilterTab>('effects');
  const [helpOpen, setHelpOpen] = useState(false);

  const canShowTriggers = Boolean(showEvolutionTriggers && onToggleTriggerGroup);
  const rawTab = controlledTab ?? uncontrolledTab;
  const effectiveTab: ArmoryFilterTab = canShowTriggers ? rawTab : 'effects';

  useEffect(() => {
    if (!canShowTriggers) {
      setHelpOpen(false);
      if (controlledTab === undefined) setUncontrolledTab('effects');
    }
  }, [canShowTriggers, controlledTab]);

  const setTab = (next: ArmoryFilterTab) => {
    if (controlledTab === undefined) setUncontrolledTab(next);
    onChangeActiveTab?.(next);
  };

  const triggerCounts = useMemo(
    () => (canShowTriggers ? countEvolutionTriggersInPool(availableTriggerEvos) : null),
    [canShowTriggers, availableTriggerEvos]
  );

  const visibleTriggerGroups = useMemo(() => {
    if (!canShowTriggers || !triggerCounts) return [];
    return EVOLUTION_TRIGGER_GROUPS.filter(
      g => (triggerCounts.byGroup[g.id] ?? 0) > 0 || isEvolutionTriggerGroupActive(selectedTriggers, g.id)
    );
  }, [canShowTriggers, triggerCounts, selectedTriggers]);

  const expandedTriggerGroups = useMemo(
    () => visibleTriggerGroups.filter(g => g.expandable && isEvolutionTriggerGroupActive(selectedTriggers, g.id)),
    [visibleTriggerGroups, selectedTriggers]
  );

  const hasEffectFilters = selectedSynergies.length > 0;
  const hasTriggerFilters = canShowTriggers && selectedTriggers.length > 0;
  const hasAnyFilter = hasEffectFilters || hasTriggerFilters;
  const hasBothAxes = hasEffectFilters && hasTriggerFilters;

  const handleClear = () => {
    sfx('click');
    if (hasBothAxes && onClearAll) {
      onClearAll();
      return;
    }
    if (effectiveTab === 'triggers' && hasTriggerFilters && !hasEffectFilters) {
      onClearTriggers?.();
      return;
    }
    onClear();
    if (hasTriggerFilters) onClearTriggers?.();
  };

  const switcherRow = canShowTriggers ? (
    <View style={st.modeRow} testID={`${testIdPrefix}-filter-mode-row`}>
      <View style={st.modeTrack} accessibilityRole="tablist">
        <TactilePressable
          testID={`${testIdPrefix}-filter-tab-effects`}
          onPress={() => { if (effectiveTab !== 'effects') { sfx('click'); setTab('effects'); } }}
          translateY={BTN_PRESS.smallTranslateY}
          accessibilityRole="tab"
          accessibilityState={{ selected: effectiveTab === 'effects' }}
          accessibilityLabel={`Effects filter${hasEffectFilters ? `, ${selectedSynergies.length} active` : ''}`}
          style={[st.modeTab, effectiveTab === 'effects' && st.modeTabEffectsOn]}
        >
          <PassiveCraftIcon icon="lorc/star-swirl" size={11} color={effectiveTab === 'effects' ? PAPER.tealDark : PAPER.inkSoft} />
          <Text style={[st.modeTabText, effectiveTab === 'effects' && st.modeTabEffectsText]} numberOfLines={1}>
            Effects
          </Text>
          {hasEffectFilters && (
            <View style={[st.modeBadge, st.modeBadgeEffects]}>
              <Text style={st.modeBadgeText}>{selectedSynergies.length}</Text>
            </View>
          )}
        </TactilePressable>
        <TactilePressable
          testID={`${testIdPrefix}-filter-tab-triggers`}
          onPress={() => { if (effectiveTab !== 'triggers') { sfx('click'); setTab('triggers'); } }}
          translateY={BTN_PRESS.smallTranslateY}
          accessibilityRole="tab"
          accessibilityState={{ selected: effectiveTab === 'triggers' }}
          accessibilityLabel={`Evolution Triggers filter${hasTriggerFilters ? `, ${selectedTriggers.length} active` : ''}`}
          style={[st.modeTab, st.modeTabWide, effectiveTab === 'triggers' && st.modeTabTriggersOn]}
        >
          <PassiveCraftIcon icon="lorc/archery-target" size={11} color={effectiveTab === 'triggers' ? '#6D28D9' : PAPER.inkSoft} />
          <Text style={[st.modeTabText, effectiveTab === 'triggers' && st.modeTabTriggersText]} numberOfLines={1}>
            Evolution Triggers
          </Text>
          {hasTriggerFilters && (
            <View style={[st.modeBadge, st.modeBadgeTriggers]}>
              <Text style={st.modeBadgeText}>{selectedTriggers.length}</Text>
            </View>
          )}
        </TactilePressable>
      </View>

      <TactilePressable
        testID={`${testIdPrefix}-filter-help-btn`}
        onPress={() => { sfx('click'); setHelpOpen(v => !v); }}
        hitSlop={HELP_HIT_SLOP}
        translateY={BTN_PRESS.smallTranslateY}
        accessibilityRole="button"
        accessibilityState={{ expanded: helpOpen }}
        accessibilityLabel="Explain Effects and Evolution Triggers filters"
        style={[st.helpBtn, helpOpen && st.helpBtnOn]}
      >
        <Text style={[st.helpBtnText, helpOpen && st.helpBtnTextOn]}>?</Text>
      </TactilePressable>
    </View>
  ) : null;

  return (
    <View style={st.wrap}>
      {switcherRow && spotlightTargetId ? (
        <SpotlightTarget id={spotlightTargetId} scrollRef={spotlightScrollRef}>
          {switcherRow}
        </SpotlightTarget>
      ) : switcherRow}

      <AnimatedDisclosure visible={canShowTriggers && helpOpen} travelY={6}>
        <View style={st.helpCard} testID={`${testIdPrefix}-filter-help-tooltip`}>
          <View style={st.helpHeadRow}>
            <Text style={st.helpEyebrow}>HOW WEAPON FILTERS WORK</Text>
            <TactilePressable
              testID={`${testIdPrefix}-filter-help-close`}
              onPress={() => { sfx('click'); setHelpOpen(false); }}
              hitSlop={HELP_HIT_SLOP}
              translateY={BTN_PRESS.smallTranslateY}
              accessibilityRole="button"
              accessibilityLabel="Close filter explanation"
              style={st.helpDismissBtn}
            >
              <Text style={st.helpDismissText}>Got it</Text>
            </TactilePressable>
          </View>
          <View style={st.helpLine}>
            <View style={st.helpIconWrap}><PassiveCraftIcon icon="lorc/star-swirl" size={12} color={PAPER.tealDark} /></View>
            <Text style={st.helpText}>
              <Text style={st.helpBoldEffects}>Effects: </Text>
              Find weapons by what they do (Blasts, Burn, Marks, Healing, and more).
            </Text>
          </View>
          <View style={st.helpLine}>
            <View style={st.helpIconWrap}><PassiveCraftIcon icon="lorc/archery-target" size={12} color="#6D28D9" /></View>
            <Text style={st.helpText}>
              <Text style={st.helpBoldTriggers}>Evolution Triggers: </Text>
              Find unlocked evolutions that wake up the same way (like Blue matches, Parries, or Links) so several evolve together.
            </Text>
          </View>
          <Text style={st.helpTip}>Tip: Pick filters from both tabs at once to spot exact combos.</Text>
        </View>
      </AnimatedDisclosure>

      {effectiveTab === 'effects' ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip} testID={`${testIdPrefix}-synergy-filter-bar`}>
            {SYNERGY_FILTER_GROUPS.map(group => {
              const active = isSynergyGroupActive(selectedSynergies, group.id);
              const subCount = group.expandable ? group.attrs.filter(a => selectedSynergies.includes(a)).length : 0;
              return (
                <TactilePressable
                  key={group.id}
                  testID={`${testIdPrefix}-synergy-group-${group.id}`}
                  onPress={() => { sfx('click'); onToggleGroup(group.id); }}
                  translateY={BTN_PRESS.smallTranslateY}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Filter by ${group.label} effect`}
                  style={[st.synergyFilterChip, active && [st.synergyFilterChipOn, { backgroundColor: group.paleBg, borderColor: group.color }]]}
                >
                  <PassiveCraftIcon icon={group.icon} size={11} color={active ? group.color : INK} />
                  <Text style={[st.synergyFilterChipText, active && st.synergyFilterChipTextOn]} numberOfLines={1}>
                    {group.label}{subCount > 0 ? ` (${subCount})` : ''}
                  </Text>
                  {group.expandable && <RotatingCaret open={active} size={11} color={active ? group.color : PAPER.inkSoft} />}
                </TactilePressable>
              );
            })}
          </ScrollView>

          {expandedTraitGroups.map(group => {
            const anySelected = selectedSynergies.includes(group.id);
            return (
              <PopIn key={group.id}>
                <View style={st.synergySubRow} testID={`${testIdPrefix}-synergy-subrow-${group.id}`}>
                  <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={8} />
                  <Text style={st.synergySubLabel}>{group.label}:</Text>
                  <TactilePressable
                    testID={`${testIdPrefix}-synergy-suball-${group.id}`}
                    onPress={() => { sfx('click'); onSelectGroupAll(group.id); }}
                    translateY={BTN_PRESS.smallTranslateY}
                    accessibilityRole="button"
                    accessibilityState={{ selected: anySelected }}
                    style={[st.synergySubChip, anySelected && st.synergySubChipAllOn]}
                  >
                    <Text style={[st.synergySubChipText, anySelected && st.synergySubChipTextAllOn]}>Any {group.label}</Text>
                  </TactilePressable>
                  {group.attrs.map(attr => {
                    const meta = SYNERGY_ATTR_META[attr];
                    const on = selectedSynergies.includes(attr);
                    return (
                      <TactilePressable
                        key={attr}
                        testID={`${testIdPrefix}-synergy-attr-${attr}`}
                        onPress={() => { sfx('click'); onToggleSubAttr(attr); }}
                        translateY={BTN_PRESS.smallTranslateY}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`Filter by ${meta.label}`}
                        style={[st.synergySubChip, on && [st.synergySubChipOn, { backgroundColor: meta.paleBg, borderColor: meta.color }]]}
                      >
                        <PassiveCraftIcon icon={meta.icon} size={10} color={on ? meta.color : INK} />
                        <Text style={[st.synergySubChipText, on && st.synergySubChipTextOn]}>{meta.label}</Text>
                      </TactilePressable>
                    );
                  })}
                </View>
              </PopIn>
            );
          })}
        </>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipStrip} testID={`${testIdPrefix}-trigger-filter-bar`}>
            {visibleTriggerGroups.map(group => {
              const active = isEvolutionTriggerGroupActive(selectedTriggers, group.id);
              const subCount = group.expandable ? group.triggers.filter(t => selectedTriggers.includes(t)).length : 0;
              const groupCount = triggerCounts?.byGroup[group.id] ?? 0;
              const countSuffix = subCount > 0 ? ` (${subCount})` : groupCount > 0 ? ` · ${groupCount}` : '';
              return (
                <TactilePressable
                  key={group.id}
                  testID={`${testIdPrefix}-trigger-group-${group.id}`}
                  onPress={() => { sfx('click'); onToggleTriggerGroup?.(group.id); }}
                  translateY={BTN_PRESS.smallTranslateY}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Filter by ${group.label} evolution trigger, ${groupCount} unlocked`}
                  style={[st.synergyFilterChip, st.triggerFilterChip, active && [st.synergyFilterChipOn, { backgroundColor: group.paleBg, borderColor: group.color }]]}
                >
                  <PassiveCraftIcon icon={group.icon} size={11} color={active ? group.color : '#5B21B6'} />
                  <Text style={[st.synergyFilterChipText, active && st.synergyFilterChipTextOn]} numberOfLines={1}>
                    {group.label}{countSuffix}
                  </Text>
                  {group.expandable && <RotatingCaret open={active} size={11} color={active ? group.color : PAPER.inkSoft} />}
                </TactilePressable>
              );
            })}
          </ScrollView>

          {expandedTriggerGroups.map(group => {
            const anySelected = selectedTriggers.includes(group.id);
            const groupCount = triggerCounts?.byGroup[group.id] ?? 0;
            const visibleSubs = group.triggers.filter(
              t => (triggerCounts?.byTrigger[t] ?? 0) > 0 || selectedTriggers.includes(t)
            );
            return (
              <PopIn key={group.id}>
                <View style={[st.synergySubRow, st.triggerSubRow]} testID={`${testIdPrefix}-trigger-subrow-${group.id}`}>
                  <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={8} />
                  <Text style={[st.synergySubLabel, st.triggerSubLabel]}>{group.label}:</Text>
                  <TactilePressable
                    testID={`${testIdPrefix}-trigger-suball-${group.id}`}
                    onPress={() => { sfx('click'); onSelectTriggerGroupAll?.(group.id); }}
                    translateY={BTN_PRESS.smallTranslateY}
                    accessibilityRole="button"
                    accessibilityState={{ selected: anySelected }}
                    style={[st.synergySubChip, anySelected && st.triggerSubChipAllOn]}
                  >
                    <Text style={[st.synergySubChipText, anySelected && st.synergySubChipTextAllOn]}>
                      Any {group.label}{groupCount > 0 ? ` (${groupCount})` : ''}
                    </Text>
                  </TactilePressable>
                  {visibleSubs.map(trigId => {
                    const meta = EVOLUTION_TRIGGER_META[trigId];
                    const on = selectedTriggers.includes(trigId);
                    const count = triggerCounts?.byTrigger[trigId] ?? 0;
                    return (
                      <TactilePressable
                        key={trigId}
                        testID={`${testIdPrefix}-trigger-sub-${trigId}`}
                        onPress={() => { sfx('click'); onToggleTriggerSub?.(trigId); }}
                        translateY={BTN_PRESS.smallTranslateY}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`Filter by ${meta.label} evolution trigger${count > 0 ? `, ${count} unlocked` : ''}`}
                        style={[st.synergySubChip, on && [st.synergySubChipOn, { backgroundColor: meta.paleBg, borderColor: meta.color }]]}
                      >
                        <PassiveCraftIcon icon={meta.icon} size={10} color={on ? meta.color : INK} />
                        <Text style={[st.synergySubChipText, on && st.synergySubChipTextOn]}>
                          {meta.label}{count > 0 ? ` (${count})` : ''}
                        </Text>
                      </TactilePressable>
                    );
                  })}
                </View>
              </PopIn>
            );
          })}
        </>
      )}

      <AnimatedDisclosure visible={hasAnyFilter} travelY={6}>
        <View style={st.synergyControlsRow} testID={`${testIdPrefix}-synergy-controls`}>
          {resultCount !== undefined && (
            <Text style={st.synergyControlsCount} numberOfLines={1}>
              {resultCount} {resultCount === 1 ? 'weapon' : 'weapons'}
            </Text>
          )}
          {effectiveTab === 'effects' && hasTriggerFilters && (
            <TactilePressable
              testID={`${testIdPrefix}-filter-jump-triggers`}
              onPress={() => { sfx('click'); setTab('triggers'); }}
              translateY={BTN_PRESS.smallTranslateY}
              accessibilityRole="button"
              accessibilityLabel={`Show ${selectedTriggers.length} active Evolution Trigger filter${selectedTriggers.length === 1 ? '' : 's'}`}
              style={st.crossAxisPillTriggers}
            >
              <Text style={st.crossAxisPillTriggersText}>
                +{selectedTriggers.length} {selectedTriggers.length === 1 ? 'Trigger' : 'Triggers'}
              </Text>
            </TactilePressable>
          )}
          {effectiveTab === 'triggers' && hasEffectFilters && (
            <TactilePressable
              testID={`${testIdPrefix}-filter-jump-effects`}
              onPress={() => { sfx('click'); setTab('effects'); }}
              translateY={BTN_PRESS.smallTranslateY}
              accessibilityRole="button"
              accessibilityLabel={`Show ${selectedSynergies.length} active Effect filter${selectedSynergies.length === 1 ? '' : 's'}`}
              style={st.crossAxisPillEffects}
            >
              <Text style={st.crossAxisPillEffectsText}>
                +{selectedSynergies.length} {selectedSynergies.length === 1 ? 'Effect' : 'Effects'}
              </Text>
            </TactilePressable>
          )}
          {effectiveTab === 'effects' && selectedSynergies.length >= 2 && (
            <View style={st.matchModeToggle} testID={`${testIdPrefix}-synergy-mode-toggle`}>
              {MATCH_MODES.map(m => (
                <TactilePressable
                  key={m.id}
                  testID={`${testIdPrefix}-synergy-mode-${m.id}`}
                  onPress={() => { sfx('click'); onChangeMatchMode(m.id); }}
                  translateY={BTN_PRESS.smallTranslateY}
                  style={[st.matchModeBtn, synergyMatchMode === m.id && st.matchModeBtnOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: synergyMatchMode === m.id }}
                >
                  <Text style={[st.matchModeText, synergyMatchMode === m.id && st.matchModeTextOn]}>{m.label}</Text>
                </TactilePressable>
              ))}
            </View>
          )}
          {effectiveTab === 'triggers' && selectedTriggers.length >= 2 && onChangeTriggerMatchMode && (
            <View style={st.matchModeToggle} testID={`${testIdPrefix}-trigger-mode-toggle`}>
              {MATCH_MODES.map(m => (
                <TactilePressable
                  key={m.id}
                  testID={`${testIdPrefix}-trigger-mode-${m.id}`}
                  onPress={() => { sfx('click'); onChangeTriggerMatchMode(m.id); }}
                  translateY={BTN_PRESS.smallTranslateY}
                  style={[st.matchModeBtn, triggerMatchMode === m.id && st.matchModeBtnTriggersOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: triggerMatchMode === m.id }}
                >
                  <Text style={[st.matchModeText, triggerMatchMode === m.id && st.matchModeTextOn]}>{m.label}</Text>
                </TactilePressable>
              ))}
            </View>
          )}
          <TactilePressable
            testID={`${testIdPrefix}-synergy-clear`}
            onPress={handleClear}
            translateY={BTN_PRESS.smallTranslateY}
            accessibilityRole="button"
            accessibilityLabel={hasBothAxes ? 'Clear all weapon filters' : 'Clear filters'}
            style={st.synergyClearChip}
          >
            <Text style={st.synergyClearText}>{hasBothAxes ? '✕ Clear All' : '✕ Clear'}</Text>
          </TactilePressable>
        </View>
      </AnimatedDisclosure>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: { gap: 5 },
  modeRow: { ...ROW, gap: 6 },
  modeTrack: {
    ...ROW,
    flex: 1,
    minWidth: 0,
    gap: 3,
    padding: 2.5,
    borderRadius: 10,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderColor: '#CEBC9E',
  },
  modeTab: {
    ...ROW,
    flex: 0.85,
    minWidth: 0,
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7.5,
    borderWidth: 1.25,
    borderColor: 'transparent',
  },
  modeTabWide: { flex: 1.35 },
  modeTabEffectsOn: {
    backgroundColor: PAPER.cream,
    borderColor: PAPER.teal,
    borderBottomWidth: 2,
    ...PAPER_SHADOW.sm,
  },
  modeTabTriggersOn: {
    backgroundColor: '#FAF5FF',
    borderColor: '#7C3AED',
    borderBottomWidth: 2,
    ...PAPER_SHADOW.sm,
  },
  modeTabText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted },
  modeTabEffectsText: { fontWeight: '900', color: PAPER.tealDark },
  modeTabTriggersText: { fontWeight: '900', color: '#5B21B6' },
  modeBadge: { minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  modeBadgeEffects: { backgroundColor: PAPER.teal },
  modeBadgeTriggers: { backgroundColor: '#7C3AED' },
  modeBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, lineHeight: 13 },
  helpBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#C5B090',
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  helpBtnOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  helpBtnText: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  helpBtnTextOn: { color: COLORS.canvasWhite },
  helpCard: {
    backgroundColor: '#FFFDF7',
    borderRadius: 10,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#C8B494',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
  },
  helpHeadRow: { ...ROW, justifyContent: 'space-between', gap: 8 },
  helpEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: PAPER.inkMuted },
  helpDismissBtn: {
    paddingHorizontal: 9,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#C5B090',
  },
  helpDismissText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  helpLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  helpIconWrap: { marginTop: 1.5, flexShrink: 0 },
  helpText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 16, fontWeight: '600', color: PAPER.ink },
  helpBoldEffects: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.tealDark },
  helpBoldTriggers: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5B21B6' },
  helpTip: { fontFamily: BODY_FONT, fontSize: 11, lineHeight: 15, fontWeight: '700', color: PAPER.inkMuted },
  chipStrip: { ...ROW, gap: 5, paddingVertical: 2 },
  synergyFilterChip: paperPill(PAPER.cream, '#CEBC9E', { gap: 4, paddingHorizontal: 9, paddingVertical: 4.5, borderWidth: 1.25, borderBottomWidth: 2, ...PAPER_SHADOW.sm }),
  triggerFilterChip: { backgroundColor: '#FDFBFF', borderColor: '#C7B6E0' },
  synergyFilterChipOn: { borderWidth: 1.75, borderBottomWidth: 3 },
  synergyFilterChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  synergyFilterChipTextOn: { fontWeight: '900', color: PAPER.ink },
  synergyChevron: { fontSize: 11, fontWeight: '900', color: PAPER.inkSoft },
  synergySubRow: { ...ROW, position: 'relative', flexWrap: 'wrap', gap: 5, backgroundColor: PAPER.creamDeep, borderRadius: 9, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#CEBC9E', paddingHorizontal: 8, paddingVertical: 6, overflow: 'hidden' },
  triggerSubRow: { backgroundColor: '#F5F0FC', borderColor: '#C4B1DF' },
  synergySubLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase' },
  triggerSubLabel: { color: '#5B21B6' },
  synergySubChip: paperPill(PAPER.cream, '#CEBC9E', { gap: 3.5, paddingHorizontal: 8, paddingVertical: 3.5, borderWidth: 1.25 }),
  synergySubChipOn: { borderWidth: 1.75, borderBottomWidth: 2.5 },
  synergySubChipAllOn: { backgroundColor: PAPER.walnut, borderColor: PAPER.ink },
  triggerSubChipAllOn: { backgroundColor: '#5B21B6', borderColor: '#4C1D95' },
  synergySubChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  synergySubChipTextOn: { fontWeight: '900', color: PAPER.ink },
  synergySubChipTextAllOn: { fontWeight: '900', color: PAPER.cream },
  synergyControlsRow: { ...ROW, flexWrap: 'wrap', gap: 6, paddingTop: 2 },
  synergyControlsCount: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.teal, marginRight: 'auto' },
  crossAxisPillTriggers: paperPill('#F3E8FF', '#7C3AED', { paddingHorizontal: 8, paddingVertical: 3 }),
  crossAxisPillTriggersText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#5B21B6' },
  crossAxisPillEffects: paperPill('#E0F2EE', PAPER.teal, { paddingHorizontal: 8, paddingVertical: 3 }),
  crossAxisPillEffectsText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.tealDark },
  matchModeToggle: paperBox(PAPER.creamDeep, PAPER.kraftRim, 8, { ...ROW, overflow: 'hidden' }),
  matchModeBtn: { paddingHorizontal: 8, paddingVertical: 3.5 },
  matchModeBtnOn: { backgroundColor: PAPER.teal },
  matchModeBtnTriggersOn: { backgroundColor: '#7C3AED' },
  matchModeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  matchModeTextOn: { color: COLORS.canvasWhite, fontWeight: '900' },
  synergyClearChip: paperPill(PAPER.roseBanner, PAPER.crimsonDark, { paddingHorizontal: 9, paddingVertical: 3.5 }),
  synergyClearText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
});
