import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { WeaponAvatar } from '@/components/weapons';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import type { Weapon } from '@/types';
import { getArmoryWeapon } from '../../data/armory';
import type { WeaponBuilds } from '../../data/weaponStats';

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
      {!flat && <PaperTextureLayer tone="cream" opacity={0.44} blendMode="multiply" borderRadius={9} />}
      {focusedIsEquipped ? (
        <View style={st.actionRow}>
          <View style={st.statusGroup}>
            <View style={st.equippedPill}>
              <PaperTextureLayer tone="cream" opacity={0.3} blendMode="multiply" borderRadius={6} />
              <View pointerEvents="none" style={st.equippedPillStitch} />
              <Text style={st.equippedPillText}>
                {testIdPrefix === 'camp' ? `✓ SLOT ${focusedSlotIdx + 1}` : 'Equipped ✓'}
              </Text>
            </View>
            {onReorderSlot && (
              <View style={st.nudgeRow}>
                <TouchableOpacity
                  testID={`${testIdPrefix}-slot-left-${focusedSlotIdx}`}
                  disabled={focusedSlotIdx <= 0}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  onPress={() => onReorderSlot(focusedSlotIdx, focusedSlotIdx - 1)}
                  style={[st.nudgeBtn, st.nudgeBtnLeft, focusedSlotIdx <= 0 && st.nudgeBtnDisabled]}
                  accessibilityLabel={`Move ${weapon.name} left`}
                >
                  <View pointerEvents="none" style={st.nudgeBtnStitch} />
                  <Text style={st.nudgeText}>◀</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID={`${testIdPrefix}-slot-right-${focusedSlotIdx}`}
                  disabled={focusedSlotIdx >= charms.length - 1}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  onPress={() => onReorderSlot(focusedSlotIdx, focusedSlotIdx + 1)}
                  style={[st.nudgeBtn, st.nudgeBtnRight, focusedSlotIdx >= charms.length - 1 && st.nudgeBtnDisabled]}
                  accessibilityLabel={`Move ${weapon.name} right`}
                >
                  <View pointerEvents="none" style={st.nudgeBtnStitch} />
                  <Text style={st.nudgeText}>▶</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          <StitchedButton
            testID={`${testIdPrefix}-equip-btn`}
            variant="cream"
            size="sm"
            dogEar
            stitched={false}
            label="Unequip"
            onPress={() => onToggleEquip(weapon.id)}
            accessibilityLabel={`Unequip ${weapon.name}`}
            textStyle={st.unequipText}
          />
        </View>
      ) : !beltFull ? (
        <View style={st.actionRow}>
          <Text style={st.actionStatus} numberOfLines={1}>
            Not equipped · {charms.length}/{slots} {testIdPrefix === 'camp' ? 'slots' : 'equipped'}
          </Text>
          <StitchedButton
            testID={`${testIdPrefix}-equip-btn`}
            variant="gold"
            size="sm"
            craftIcon="swords"
            craftIconSize={16}
            label="Equip"
            onPress={() => onToggleEquip(weapon.id)}
            accessibilityLabel={`Equip ${weapon.name}`}
          />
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
                  <WeaponAvatar weapon={eqW} size={22} />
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
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#D2BEA0',
    borderBottomColor: '#BDA582',
    paddingHorizontal: 9,
    paddingVertical: 5.5,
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
  actionRow: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  statusGroup: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  equippedPill: {
    position: 'relative',
    backgroundColor: '#D0E9CF',
    borderRadius: 7,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#6EA875',
    borderBottomColor: '#528A5A',
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    overflow: 'hidden',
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
    borderColor: 'rgba(62, 128, 72, 0.56)',
    zIndex: 2,
  },
  equippedPillText: { position: 'relative', zIndex: 3, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: '#1F542C' },
  actionStatus: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.inkMuted },
  unequipText: { fontSize: 12, fontWeight: '900', letterSpacing: 0.2, color: '#4A382B' },
  fullBadgeBtn: {
    backgroundColor: PAPER.roseBanner,
    borderRadius: 6,
    borderWidth: 1.25,
    borderColor: PAPER.crimson,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  fullBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
  swapWrap: { position: 'relative', zIndex: 2, gap: 6 },
  swapTitle: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  swapChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swapChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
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
    position: 'relative',
    width: 28,
    height: 26,
    borderRadius: 6.5,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: '#C9B491',
    borderBottomColor: '#AE946C',
    backgroundColor: '#F3E8D2',
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  nudgeBtnStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(130, 102, 68, 0.34)',
  },
  nudgeBtnLeft: { transform: [{ rotate: '-1.8deg' }] },
  nudgeBtnRight: { transform: [{ rotate: '1.8deg' }] },
  nudgeBtnDisabled: { opacity: 0.42 },
  nudgeText: { fontSize: 11, fontWeight: '900', color: PAPER.ink },
});
