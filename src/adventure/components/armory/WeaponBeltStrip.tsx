import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@/components/Icon';
import { sfx } from '@/audio';
import { COLORS } from '@/utils/colors';
import type { BeltSlotDescriptor } from '../../ui/evolutionViewModel';
import { INK } from '../ui';

export interface WeaponBeltBannersProps {
  testIdPrefix: 'camp' | 'preview';
  lockedSlotTip: BeltSlotDescriptor | null;
  workshopUnlocked: boolean;
  onOpenWorkshop?: () => void;
  beltSynergySlot?: React.ReactNode;
  understudyIdx: number;
  understudyTargetName?: string;
  understudyWarningText?: string;
  understudyLinkText?: string;
}

/**
 * Shared locked-slot milestone banner and Understudy copy status strip
 * rendered below the weapon belt in Camp Armory and LevelPreview.
 */
export const WeaponBeltBanners: React.FC<WeaponBeltBannersProps> = ({
  testIdPrefix,
  lockedSlotTip,
  workshopUnlocked,
  onOpenWorkshop,
  beltSynergySlot,
  understudyIdx,
  understudyTargetName,
  understudyWarningText,
  understudyLinkText,
}) => (
  <>
    {lockedSlotTip && (
      <View style={st.slotMilestoneTip} testID={`${testIdPrefix}-slot-milestone-tip`}>
        <Icon
          name={lockedSlotTip.lockKind === 'shop' ? 'lorc/gear-hammer' : 'lorc/belt-buckles'}
          size={15}
          color={INK}
          noShadow
        />
        <Text style={st.slotMilestoneText}>{lockedSlotTip.tooltip}</Text>
        {lockedSlotTip.lockKind === 'shop' && workshopUnlocked && onOpenWorkshop && (
          <TouchableOpacity
            testID={`${testIdPrefix}-slot-open-workshop`}
            onPress={() => {
              sfx('click');
              onOpenWorkshop();
            }}
            style={st.slotMilestoneBtn}
          >
            <Text style={st.slotMilestoneBtnText}>Workshop ›</Text>
          </TouchableOpacity>
        )}
      </View>
    )}

    {beltSynergySlot}

    {understudyIdx === 0 && (
      <View style={st.understudyWarn} testID={`${testIdPrefix}-understudy-warning`}>
        <Icon name="lorc/two-shadows" size={14} color="#92400E" />
        <Text style={st.understudyWarnText}>
          {understudyWarningText ?? 'Understudy is in Slot 1 — tap it and press ▶ Move right to copy a partner!'}
        </Text>
      </View>
    )}
    {understudyIdx > 0 && understudyTargetName && (
      <View style={st.understudyLink} testID={`${testIdPrefix}-understudy-link`}>
        <Icon name="lorc/two-shadows" size={14} color="#0F766E" />
        <Text style={st.understudyLinkText}>
          {understudyLinkText ?? `Slot ${understudyIdx + 1} Understudy ← COPIES ${understudyTargetName}`}
        </Text>
      </View>
    )}
  </>
);

const st = StyleSheet.create({
  slotMilestoneTip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF9C3',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  slotMilestoneText: { flex: 1, flexShrink: 1, fontSize: 12, fontWeight: '800', color: INK, lineHeight: 16 },
  slotMilestoneBtn: {
    backgroundColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  slotMilestoneBtnText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  understudyWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  understudyWarnText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#92400E' },
  understudyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#CCFBF1',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  understudyLinkText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#0F766E' },
});
