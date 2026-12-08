import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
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
              <View pointerEvents="none" style={st.equippedPillStitch} />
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
            <View pointerEvents="none" style={st.unequipCurl} />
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
            <View pointerEvents="none" style={st.equipBtnStitch} />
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
    backgroundColor: PAPER.cream,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D6C4A8',
    borderBottomColor: '#C2AE8E',
    paddingHorizontal: 10,
    paddingVertical: 8,
    ...PAPER_SHADOW.sm,
  },
  actionBarFlat: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: '#D6C4A8',
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 8,
    shadowOpacity: 0,
    elevation: 0,
  },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  statusGroup: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  equippedPill: {
    position: 'relative',
    backgroundColor: '#C7E4C1',
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#569E6B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    ...PAPER_SHADOW.sm,
  },
  equippedPillStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 4.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#357949',
  },
  equippedPillText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: '#1B5630' },
  actionStatus: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.inkMuted },
  equipBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.gold,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 13,
    paddingVertical: 6,
    ...PAPER_SHADOW.sm,
  },
  equipBtnStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.45)',
  },
  equipText: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  unequipBtn: {
    position: 'relative',
    backgroundColor: PAPER.creamDeep,
    borderRadius: 8,
    borderWidth: 1.25,
    borderBottomWidth: 3,
    borderColor: '#CEBC9E',
    borderBottomColor: PAPER.kraftDark,
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  unequipCurl: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 8,
    height: 8,
    backgroundColor: '#DFCFAF',
    borderTopLeftRadius: 6,
  },
  unequipText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink },
  fullBadgeBtn: {
    backgroundColor: PAPER.roseBanner,
    borderRadius: 6,
    borderWidth: 1.25,
    borderColor: PAPER.crimson,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  fullBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
  swapWrap: { gap: 6 },
  swapTitle: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  swapChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swapChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FCF0C8',
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    ...PAPER_SHADOW.sm,
  },
  swapChipText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink, maxWidth: 115 },
  nudgeRow: { flexDirection: 'row', gap: 5 },
  nudgeBtn: {
    width: 28,
    height: 26,
    borderRadius: 6,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: '#CEBC9E',
    borderBottomColor: PAPER.kraftDark,
    backgroundColor: PAPER.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  nudgeBtnDisabled: { opacity: 0.38 },
  nudgeText: { fontSize: 11, fontWeight: '900', color: PAPER.inkMuted },
});
