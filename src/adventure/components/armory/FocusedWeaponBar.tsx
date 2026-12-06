import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { COLORS } from '@/utils/colors';
import type { Weapon } from '@/types';
import { getArmoryWeapon } from '../../data/armory';
import type { WeaponBuilds } from '../../data/weaponStats';
import { INK } from '../ui';

export interface FocusedWeaponBarProps {
  testIdPrefix: 'camp' | 'preview';
  weapon: Weapon;
  charms: readonly string[];
  slots: number;
  builds: WeaponBuilds;
  focusedSlotIdx: number;
  focusedIsEquipped: boolean;
  onToggleEquip: (weaponId: string) => void;
  onSwapIntoSlot: (slotIdx: number, weaponId: string) => void;
  /** Optional left/right slot reorder controls (used by LevelPreview inline bar). */
  onReorderSlot?: (fromIdx: number, toIdx: number) => void;
  /** Render the Camp-style "Belt Full" badge button on the swap header row. */
  showFullBadgeBtn?: boolean;
  beltFullNoteTestId?: string;
  /** Strip the outer card border when rendered inside an already-framed bottom sheet. */
  flat?: boolean;
}

/**
 * Shared Equip / Unequip / Swap-into-Full-Belt action bar for a focused
 * Armory weapon across Camp Armory dock and LevelPreview.
 */
export const FocusedWeaponBar: React.FC<FocusedWeaponBarProps> = ({
  testIdPrefix,
  weapon,
  charms,
  slots,
  builds,
  focusedSlotIdx,
  focusedIsEquipped,
  onToggleEquip,
  onSwapIntoSlot,
  onReorderSlot,
  showFullBadgeBtn = false,
  beltFullNoteTestId,
  flat = false,
}) => {
  const beltFull = charms.length >= slots;

  return (
    <View style={[st.actionBar, flat && st.actionBarFlat]} testID={`${testIdPrefix}-weapon-action-bar`}>
      {focusedIsEquipped ? (
        <View style={st.actionRow}>
          <View style={st.statusGroup}>
            <View style={st.equippedPill}>
              <Text style={st.equippedPillText}>
                {testIdPrefix === 'camp' ? `✓ SLOT ${focusedSlotIdx + 1}` : 'Equipped ✓'}
              </Text>
            </View>
            {charms.length > 1 && onReorderSlot && (
              <View style={st.nudgeRow}>
                <TouchableOpacity
                  testID={`${testIdPrefix}-slot-left-${focusedSlotIdx}`}
                  disabled={focusedSlotIdx === 0}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  onPress={() => onReorderSlot(focusedSlotIdx, focusedSlotIdx - 1)}
                  style={[st.nudgeBtn, focusedSlotIdx === 0 && st.nudgeBtnDisabled]}
                  accessibilityLabel={`Move ${weapon.name} left`}
                >
                  <Text style={st.nudgeText}>◀</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID={`${testIdPrefix}-slot-right-${focusedSlotIdx}`}
                  disabled={focusedSlotIdx >= charms.length - 1}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  onPress={() => onReorderSlot(focusedSlotIdx, focusedSlotIdx + 1)}
                  style={[st.nudgeBtn, focusedSlotIdx >= charms.length - 1 && st.nudgeBtnDisabled]}
                  accessibilityLabel={`Move ${weapon.name} right`}
                >
                  <Text style={st.nudgeText}>▶</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          <TouchableOpacity
            testID={`${testIdPrefix}-equip-btn`}
            onPress={() => onToggleEquip(weapon.id)}
            style={st.unequipBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Unequip ${weapon.name}`}
          >
            <Text style={st.unequipText}>Unequip</Text>
          </TouchableOpacity>
        </View>
      ) : !beltFull ? (
        <View style={st.actionRow}>
          <Text style={st.actionStatus} numberOfLines={1}>
            Not equipped · {charms.length}/{slots} {testIdPrefix === 'camp' ? 'slots' : 'equipped'}
          </Text>
          <TouchableOpacity
            testID={`${testIdPrefix}-equip-btn`}
            onPress={() => onToggleEquip(weapon.id)}
            style={st.equipBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Equip ${weapon.name}`}
          >
            <Icon name="lorc/crossed-swords" size={14} color={INK} noShadow />
            <Text style={st.equipText}>Equip</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={st.swapWrap}>
          <View style={st.actionRow}>
            <Text style={st.swapTitle} testID={beltFullNoteTestId}>
              Belt full ({charms.length}/{slots}) — tap a weapon to swap in {weapon.name}:
            </Text>
            {showFullBadgeBtn && (
              <TouchableOpacity
                testID={`${testIdPrefix}-equip-btn`}
                onPress={() => onToggleEquip(weapon.id)}
                style={st.fullBadgeBtn}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Belt full, choose a slot to swap in ${weapon.name}`}
              >
                <Text style={st.fullBadgeText}>Belt Full</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={st.swapChipRow}>
            {charms.map((eqId, idx) => {
              const eqW = getArmoryWeapon(eqId, builds);
              if (!eqW) return null;
              return (
                <TouchableOpacity
                  key={eqId}
                  testID={`${testIdPrefix}-swap-slot-${idx}`}
                  onPress={() => onSwapIntoSlot(idx, weapon.id)}
                  style={st.swapChip}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={
                    testIdPrefix === 'camp'
                      ? `Swap ${weapon.name} into slot ${idx + 1}, replacing ${eqW.name}`
                      : `Swap ${weapon.name} in, replacing ${eqW.name}`
                  }
                >
                  <WeaponAvatar weapon={eqW} size={18} />
                  <Text style={st.swapChipText} numberOfLines={1}>
                    {testIdPrefix === 'camp' ? `#${idx + 1} ${eqW.name}` : eqW.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  actionBar: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  actionBarFlat: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#E6E0D7',
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 8,
  },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  statusGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  equippedPill: {
    backgroundColor: '#DCFCE7',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#15803D',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  equippedPillText: { fontSize: 11.5, fontWeight: '900', color: '#15803D' },
  actionStatus: { flex: 1, fontSize: 12, fontWeight: '700', color: '#57534E' },
  equipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.actionYellow,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: INK,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  equipText: { fontSize: 12.5, fontWeight: '900', color: INK },
  unequipBtn: {
    backgroundColor: '#F5F5F4',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#78716C',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  unequipText: { fontSize: 12, fontWeight: '800', color: '#57534E' },
  fullBadgeBtn: {
    backgroundColor: '#FEE2E2',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#DC2626',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  fullBadgeText: { fontSize: 11, fontWeight: '900', color: '#991B1B' },
  swapWrap: { gap: 6 },
  swapTitle: { flex: 1, fontSize: 11.5, fontWeight: '800', color: INK },
  swapChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swapChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF9C3',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  swapChipText: { fontSize: 11.5, fontWeight: '800', color: INK, maxWidth: 115 },
  nudgeRow: { flexDirection: 'row', gap: 4 },
  nudgeBtn: {
    width: 24,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudgeBtnDisabled: { opacity: 0.35 },
  nudgeText: { fontSize: 11, fontWeight: '900', color: INK },
});
