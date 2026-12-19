import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PaperTextureLayer, StitchedButton, WeaponArtIcon } from '@/components/papercraft';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import type { Weapon } from '@/types';
import { getArmoryWeapon } from '../../data/armory';
import type { WeaponBuilds } from '../../data/weaponStats';
import { CENTER, ROW, ROW_BETWEEN, dashedInset, paperShadowBox } from '../armoryHudShared';
import { TactilePressable } from '../ui';

export interface FocusedWeaponBarProps {
  testIdPrefix: 'camp' | 'preview'; weapon: Weapon; charms: readonly string[]; slots: number; builds: WeaponBuilds;
  focusedSlotIdx: number; focusedIsEquipped: boolean; onToggleEquip: (weaponId: string) => void;
  onSwapIntoSlot: (slotIdx: number, weaponId: string) => void; onReorderSlot?: (fromIdx: number, toIdx: number) => void;
  showFullBadgeBtn?: boolean; beltFullNoteTestId?: string; flat?: boolean;
}

const NUDGE_HIT = { top: 8, bottom: 8, left: 6, right: 6 } as const;

export const FocusedWeaponBar: React.FC<FocusedWeaponBarProps> = ({
  testIdPrefix, weapon, charms, slots, builds, focusedSlotIdx, focusedIsEquipped,
  onToggleEquip, onSwapIntoSlot, onReorderSlot, showFullBadgeBtn = false, beltFullNoteTestId, flat = false,
}) => {
  const nudges = [
    { dir: 'left' as const, glyph: '◀', target: focusedSlotIdx - 1, disabled: focusedSlotIdx <= 0, tilt: st.nudgeBtnLeft },
    { dir: 'right' as const, glyph: '▶', target: focusedSlotIdx + 1, disabled: focusedSlotIdx >= charms.length - 1, tilt: st.nudgeBtnRight },
  ];

  return (
    <View style={[st.actionBar, flat && st.actionBarFlat]} testID={`${testIdPrefix}-weapon-action-bar`}>
      {!flat && <PaperTextureLayer tone="cream" opacity={0.44} blendMode="multiply" borderRadius={9} />}
      {focusedIsEquipped ? (
        <View style={st.actionRow}>
          <View style={st.statusGroup}>
            <View style={st.equippedPill}>
              <PaperTextureLayer tone="cream" opacity={0.3} blendMode="multiply" borderRadius={6} />
              <View pointerEvents="none" style={st.equippedPillStitch} />
              <Text style={st.equippedPillText}>{testIdPrefix === 'camp' ? `✓ SLOT ${focusedSlotIdx + 1}` : 'Equipped ✓'}</Text>
            </View>
            {onReorderSlot && (
              <View style={st.nudgeRow}>
                {nudges.map(n => (
                  <TactilePressable key={n.dir} testID={`${testIdPrefix}-slot-${n.dir}-${focusedSlotIdx}`} disabled={n.disabled} hitSlop={NUDGE_HIT} onPress={() => onReorderSlot(focusedSlotIdx, n.target)} translateY={BTN_PRESS.smallTranslateY} style={[st.nudgeBtn, n.tilt, n.disabled && st.nudgeBtnDisabled]} accessibilityLabel={`Move ${weapon.name} ${n.dir}`}>
                    <View pointerEvents="none" style={st.nudgeBtnStitch} /><Text style={st.nudgeText}>{n.glyph}</Text>
                  </TactilePressable>
                ))}
              </View>
            )}
          </View>
          <StitchedButton testID={`${testIdPrefix}-equip-btn`} variant="cream" size="sm" dogEar stitched={false} label="Unequip" onPress={() => onToggleEquip(weapon.id)} accessibilityLabel={`Unequip ${weapon.name}`} textStyle={st.unequipText} />
        </View>
      ) : charms.length < slots ? (
        <View style={st.actionRow}>
          <Text style={st.actionStatus} numberOfLines={1}>Not equipped · {charms.length}/{slots} {testIdPrefix === 'camp' ? 'slots' : 'equipped'}</Text>
          <StitchedButton testID={`${testIdPrefix}-equip-btn`} variant="gold" size="sm" craftIcon="swords" craftIconSize={16} label="Equip" onPress={() => onToggleEquip(weapon.id)} accessibilityLabel={`Equip ${weapon.name}`} />
        </View>
      ) : (
        <View style={st.swapWrap}>
          <View style={st.actionRow}>
            <Text style={st.swapTitle} testID={beltFullNoteTestId}>Belt full ({charms.length}/{slots}) — tap a weapon to swap in {weapon.name}:</Text>
            {showFullBadgeBtn && (
              <TactilePressable testID={`${testIdPrefix}-equip-btn`} onPress={() => onToggleEquip(weapon.id)} translateY={BTN_PRESS.smallTranslateY} style={st.fullBadgeBtn} accessibilityRole="button" accessibilityLabel={`Belt full, choose a slot to swap in ${weapon.name}`}>
                <Text style={st.fullBadgeText}>Belt Full</Text>
              </TactilePressable>
            )}
          </View>
          <View style={st.swapChipRow}>
            {charms.map((eqId, idx) => {
              const eqW = getArmoryWeapon(eqId, builds);
              return eqW ? (
                <TactilePressable key={eqId} testID={`${testIdPrefix}-swap-slot-${idx}`} onPress={() => onSwapIntoSlot(idx, weapon.id)} translateY={BTN_PRESS.smallTranslateY} style={st.swapChip} accessibilityRole="button" accessibilityLabel={testIdPrefix === 'camp' ? `Swap ${weapon.name} into slot ${idx + 1}, replacing ${eqW.name}` : `Swap ${weapon.name} in, replacing ${eqW.name}`}>
                  <WeaponArtIcon weaponId={eqW.id} fallbackIcon={eqW.icon} size={22} />
                  <Text style={st.swapChipText} numberOfLines={1}>{testIdPrefix === 'camp' ? `#${idx + 1} ${eqW.name}` : eqW.name}</Text>
                </TactilePressable>
              ) : null;
            })}
          </View>
        </View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  actionBar: paperShadowBox(PAPER.cream, '#D2BEA0', 10, { position: 'relative', borderWidth: 1.25, borderBottomWidth: 2, borderBottomColor: '#BDA582', paddingHorizontal: 9, paddingVertical: 5.5 }),
  actionBarFlat: { backgroundColor: 'transparent', borderRadius: 0, borderWidth: 0, borderBottomWidth: 1, borderStyle: 'dashed', borderBottomColor: '#D6C4A8', paddingHorizontal: 0, paddingTop: 0, paddingBottom: 8, shadowOpacity: 0, elevation: 0 },
  actionRow: { ...ROW_BETWEEN, position: 'relative', zIndex: 2, gap: 10 },
  statusGroup: { ...ROW, gap: 7 },
  equippedPill: paperShadowBox('#D0E9CF', '#6EA875', 7, { position: 'relative', borderWidth: 1.25, borderBottomWidth: 2, borderBottomColor: '#528A5A', paddingHorizontal: 10, paddingVertical: 5.5, overflow: 'hidden' }),
  equippedPillStitch: dashedInset(2, 4.5, 'rgba(62, 128, 72, 0.56)', 2),
  equippedPillText: { position: 'relative', zIndex: 3, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: '#1F542C' },
  actionStatus: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.inkMuted },
  unequipText: { fontSize: 12, fontWeight: '900', letterSpacing: 0.2, color: '#4A382B' },
  fullBadgeBtn: { backgroundColor: PAPER.roseBanner, borderRadius: 6, borderWidth: 1.25, borderColor: PAPER.crimson, paddingHorizontal: 8, paddingVertical: 3 },
  fullBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
  swapWrap: { position: 'relative', zIndex: 2, gap: 6 },
  swapTitle: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  swapChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swapChip: paperShadowBox('#FCF0C8', PAPER.goldEdge, 8, { ...ROW, gap: 5, paddingHorizontal: 8, paddingVertical: 4.5 }),
  swapChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink, maxWidth: 115 },
  nudgeRow: { flexDirection: 'row', gap: 5 },
  nudgeBtn: { ...CENTER, position: 'relative', width: 28, height: 26, borderRadius: 6.5, borderWidth: 1.25, borderBottomWidth: 2.5, borderColor: '#C9B491', borderBottomColor: '#AE946C', backgroundColor: '#F3E8D2', ...PAPER_SHADOW.sm },
  nudgeBtnStitch: dashedInset(2, 4, 'rgba(130, 102, 68, 0.34)'),
  nudgeBtnLeft: { transform: [{ rotate: '-1.8deg' }] },
  nudgeBtnRight: { transform: [{ rotate: '1.8deg' }] },
  nudgeBtnDisabled: { opacity: 0.42 },
  nudgeText: { fontSize: 11, fontWeight: '900', color: PAPER.ink },
});
