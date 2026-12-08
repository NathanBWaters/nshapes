import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@/components/Icon';
import { PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  COLOR_LABELS,
  PRISM_COLORS as CARD_COLOR_LIST,
  PRISM_NUMBERS,
  PRISM_SHAPES,
  SHAPE_LABELS,
  formatCardLabel,
} from '../data/cards';
import { SPELL_BY_ID } from '../data/spells';
import type { PrismCard, PrismColor, PrismNumber, PrismRun, PrismShape } from '../types';
import {
  PRISM_COLORBLIND_LETTER,
  PRISM_THEME,
  getPrismShapeColor,
  playPrismSfx,
} from './prismTheme';

export interface PrismSpellPocketProps {
  run: PrismRun;
  activeSpellIndex: number | null;
  pendingTargetCard: PrismCard | null;
  colorblind?: boolean;
  compact?: boolean;
  onSelectSpell: (spellIndex: number) => void;
  onChooseValue: (value: PrismColor | PrismShape | PrismNumber) => void;
  onCancel: () => void;
}

const PrismSpellPocket: React.FC<PrismSpellPocketProps> = ({
  run,
  activeSpellIndex,
  pendingTargetCard,
  colorblind = false,
  compact = false,
  onSelectSpell,
  onChooseValue,
  onCancel,
}) => {
  const activeOwned =
    activeSpellIndex !== null && activeSpellIndex >= 0 && activeSpellIndex < run.spells.length
      ? run.spells[activeSpellIndex]
      : null;
  const activeDef = activeOwned ? SPELL_BY_ID[activeOwned.spellId] : null;
  const emptySlots = Math.max(0, run.maxSpells - run.spells.length);
  const webCursor = Platform.OS === 'web' ? ({ cursor: 'pointer' } as const) : undefined;

  // Ultra-slim borderless dot bar on compact mobile when 0 spells held (no placeholder box)
  if (compact && run.spells.length === 0 && !activeDef) {
    return (
      <View style={styles.compactEmptyStrip}>
        <View style={styles.pocketLabelWrap}>
          <Icon name="lorc/crystal-wand" size={12} color={PRISM_THEME.textMuted} noShadow />
          <Text style={styles.emptyTitle}>SPELLS</Text>
          <Text style={styles.emptyCount}>0/{run.maxSpells}</Text>
        </View>
        <View style={styles.emptyDotsRow}>
          {Array.from({ length: run.maxSpells }).map((_, idx) => (
            <View key={`spell-dot-${idx}`} style={styles.emptySlotDot} />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <PaperTextureLayer tone="felt" opacity={0.42} />
      <View style={styles.trayTopRim} pointerEvents="none" />
      <View style={[styles.trayStitch, compact && styles.trayStitchCompact]} pointerEvents="none" />

      {/* Targeting Banner (when a spell is armed) */}
      {activeDef && (
        <View testID="prism-spell-targeting-bar" style={styles.targetBanner}>
          <View style={styles.targetHeaderRow}>
            <Icon name={activeDef.icon} size={16} color={PRISM_THEME.gold} noShadow />
            <Text style={styles.targetTitle} numberOfLines={2}>
              {pendingTargetCard
                ? `${activeDef.name} on ${formatCardLabel(pendingTargetCard)} — pick new value:`
                : `Casting ${activeDef.name}: Tap a highlighted card on the board`}
            </Text>
            <StitchedButton
              testID="prism-spell-cancel"
              accessibilityLabel="Cancel spell targeting"
              variant="kraft"
              size="sm"
              label="Cancel"
              onPress={() => {
                playPrismSfx('click');
                onCancel();
              }}
            />
          </View>

          {/* 3-option value picker for Repaint / Reshape / Renumber */}
          {pendingTargetCard && activeDef.supportsValueChoice && (
            <View testID="prism-spell-value-picker" style={styles.valuePickerRow}>
              {activeDef.id === 'repaint' &&
                CARD_COLOR_LIST.map(c => {
                  const swatch = getPrismShapeColor(c, colorblind);
                  const isCurrent = pendingTargetCard.color === c;
                  return (
                    <TouchableOpacity
                      key={c}
                      testID={`prism-spell-val-${c}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Repaint to ${COLOR_LABELS[c]}${isCurrent ? ' (current)' : ''}`}
                      accessibilityState={{ disabled: isCurrent }}
                      disabled={isCurrent}
                      onPress={() => onChooseValue(c)}
                      style={[
                        styles.valueChoiceBtn,
                        { borderColor: swatch },
                        isCurrent && styles.valueChoiceCurrent,
                        !isCurrent && webCursor,
                      ]}
                    >
                      <View style={[styles.colorDot, { backgroundColor: swatch }]} />
                      <Text style={styles.valueChoiceText}>
                        {colorblind ? `${COLOR_LABELS[c]} (${PRISM_COLORBLIND_LETTER[c]})` : COLOR_LABELS[c]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

              {activeDef.id === 'reshape' &&
                PRISM_SHAPES.map(s => {
                  const isCurrent = pendingTargetCard.shape === s;
                  return (
                    <TouchableOpacity
                      key={s}
                      testID={`prism-spell-val-${s}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Reshape to ${SHAPE_LABELS[s]}${isCurrent ? ' (current)' : ''}`}
                      accessibilityState={{ disabled: isCurrent }}
                      disabled={isCurrent}
                      onPress={() => onChooseValue(s)}
                      style={[
                        styles.valueChoiceBtn,
                        isCurrent && styles.valueChoiceCurrent,
                        !isCurrent && webCursor,
                      ]}
                    >
                      <Text style={styles.valueChoiceText}>{SHAPE_LABELS[s]}</Text>
                    </TouchableOpacity>
                  );
                })}

              {activeDef.id === 'renumber' &&
                PRISM_NUMBERS.map(n => {
                  const isCurrent = pendingTargetCard.number === n;
                  return (
                    <TouchableOpacity
                      key={n}
                      testID={`prism-spell-val-${n}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Renumber to ${n}${isCurrent ? ' (current)' : ''}`}
                      accessibilityState={{ disabled: isCurrent }}
                      disabled={isCurrent}
                      onPress={() => onChooseValue(n)}
                      style={[
                        styles.valueChoiceBtn,
                        isCurrent && styles.valueChoiceCurrent,
                        !isCurrent && webCursor,
                      ]}
                    >
                      <Text style={styles.valueChoiceText}>
                        {n} {n === 1 ? 'Shape' : 'Shapes'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
            </View>
          )}
        </View>
      )}

      {/* Spell Slots Row */}
      <View style={styles.pocketRow}>
        <View style={styles.pocketLabelWrap}>
          <Icon name="lorc/crystal-wand" size={13} color={PRISM_THEME.utilityTeal} noShadow />
          <Text style={styles.pocketLabel}>
            SPELLS {run.spells.length}/{run.maxSpells}
          </Text>
        </View>

        <View style={styles.slotsRow}>
          {run.spells.map((owned, idx) => {
            const def = SPELL_BY_ID[owned.spellId];
            if (!def) return null;
            const isActive = activeSpellIndex === idx;
            return (
              <TouchableOpacity
                key={owned.instanceId}
                testID={`prism-spell-${idx}`}
                accessibilityRole="button"
                accessibilityLabel={`${def.name}: ${def.shortLabel}`}
                accessibilityState={{ selected: isActive }}
                activeOpacity={0.85}
                onPress={() => {
                  playPrismSfx('click');
                  if (isActive) {
                    onCancel();
                  } else {
                    onSelectSpell(idx);
                  }
                }}
                style={[
                  styles.spellBtn,
                  compact && styles.spellBtnCompact,
                  { borderColor: isActive ? PRISM_THEME.gold : def.accentColor },
                  isActive && styles.spellBtnActive,
                  webCursor,
                ]}
              >
                {/* Ticket stub left color accent & dashed paper seam */}
                <View
                  style={[
                    styles.ticketStub,
                    { backgroundColor: isActive ? PRISM_THEME.gold : def.accentColor },
                  ]}
                  pointerEvents="none"
                />
                <View
                  style={[
                    styles.ticketStitch,
                    isActive && styles.ticketStitchActive,
                  ]}
                  pointerEvents="none"
                />
                <Icon
                  name={def.icon}
                  size={compact ? 14 : 16}
                  color={isActive ? PRISM_THEME.gold : def.accentColor}
                  noShadow
                />
                <View style={styles.spellCopy}>
                  <Text style={styles.spellName} numberOfLines={1}>
                    {def.name}
                  </Text>
                  {!compact && (
                    <Text style={styles.spellSub} numberOfLines={1}>
                      {def.shortLabel}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}

          {!compact &&
            Array.from({ length: emptySlots }).map((_, idx) => (
              <View key={`empty-spell-${idx}`} style={styles.emptySpellSlot}>
                <Text style={styles.emptySpellText}>Empty Spell</Text>
              </View>
            ))}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 8,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  containerCompact: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    borderBottomWidth: 2.5,
    gap: 5,
  },
  trayTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.dark,
    zIndex: 5,
  },
  trayStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 1,
  },
  trayStitchCompact: {
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 7,
  },
  compactEmptyStrip: {
    minHeight: 22,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textMuted,
    letterSpacing: 0.9,
  },
  emptyCount: {
    fontSize: 11,
    fontWeight: '800',
    color: 'rgba(178, 200, 192, 0.72)',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  emptyDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  emptySlotDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(45, 212, 191, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.35)',
  },
  targetBanner: {
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 10,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchGold,
    padding: 8,
    gap: 8,
    zIndex: 2,
  },
  targetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  targetTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
    lineHeight: 16,
  },
  valuePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  valueChoiceBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  valueChoiceCurrent: {
    opacity: 0.38,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  valueChoiceText: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  pocketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    zIndex: 2,
  },
  pocketLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pocketLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.utilityTeal,
    letterSpacing: 0.8,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  slotsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 180,
  },
  spellBtn: {
    position: 'relative',
    flex: 1,
    minHeight: 44,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.feltElevated,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingLeft: 12,
    paddingRight: 9,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    overflow: 'hidden',
  },
  spellBtnCompact: {
    minHeight: 36,
    paddingLeft: 11,
    paddingRight: 8,
    paddingVertical: 4,
  },
  spellBtnActive: {
    backgroundColor: '#215246',
    borderWidth: 2,
    borderBottomColor: PRISM_THEME.goldEdge,
  },
  ticketStub: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  ticketStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 6,
    borderRadius: 5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
  },
  ticketStitchActive: {
    borderColor: PRISM_THEME.stitchGold,
  },
  spellCopy: {
    flex: 1,
  },
  spellName: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  spellSub: {
    fontSize: 11,
    fontWeight: '600',
    color: PRISM_THEME.textMuted,
  },
  emptySpellSlot: {
    flex: 1,
    minHeight: 44,
    borderRadius: 9,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    backgroundColor: 'rgba(11, 32, 28, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  emptySpellText: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(189, 209, 200, 0.45)',
  },
});

export default PrismSpellPocket;
