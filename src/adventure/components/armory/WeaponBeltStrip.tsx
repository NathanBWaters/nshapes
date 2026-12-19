import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { CraftIcon, PaperTextureLayer } from '@/components/papercraft';
import { sfx } from '@/audio';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { selectionHaptic } from '@/utils/haptics';
import { BTN_PRESS } from '@/utils/motion';
import type { BeltSlotDescriptor } from '../../ui/evolutionViewModel';
import { ROW, paperBox, usePressFeedback } from '../armoryHudShared';
import { AnimatedDisclosure } from '../ui';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface TactileSpringPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  pressScale?: number;
  pressTranslateY?: number;
}

export const TactileSpringPressable: React.FC<TactileSpringPressableProps> = ({
  disabled, onPressIn, onPressOut, style, pressScale = BTN_PRESS.scale, pressTranslateY = 0, children, ...rest
}) => {
  const { handlePressIn, handlePressOut, pressStyle } = usePressFeedback({
    disabled,
    pressScale,
    translateY: pressTranslateY,
    onPressIn: (e) => {
      if (!disabled) void selectionHaptic?.();
      onPressIn?.(e);
    },
    onPressOut,
    cancelOnPress: true,
  });
  return (
    <AnimatedPressable disabled={disabled} onPressIn={handlePressIn} onPressOut={handlePressOut} style={[style, pressStyle]} {...rest}>
      {children}
    </AnimatedPressable>
  );
};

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
  previewUnderstudyText?: string | null;
}

export const WeaponBeltBanners: React.FC<WeaponBeltBannersProps> = ({
  testIdPrefix, lockedSlotTip, workshopUnlocked, onOpenWorkshop, beltSynergySlot,
  understudyIdx, understudyTargetName, understudyWarningText, understudyLinkText, previewUnderstudyText,
}) => {
  const understudyBanner = previewUnderstudyText
    ? { testID: `${testIdPrefix}-understudy-preview`, box: [st.understudyLink, st.understudyPreview], text: st.understudyPreviewText, msg: previewUnderstudyText, op: 0.32 }
    : understudyIdx === 0
      ? { testID: `${testIdPrefix}-understudy-warning`, box: st.understudyWarn, text: st.understudyWarnText, msg: understudyWarningText ?? 'Understudy is in Slot 1 — tap it and press ▶ Move right to copy a partner!', op: 0.34 }
      : understudyIdx > 0 && understudyTargetName
        ? { testID: `${testIdPrefix}-understudy-link`, box: st.understudyLink, text: st.understudyLinkText, msg: understudyLinkText ?? `Slot ${understudyIdx + 1} Understudy ← COPIES ${understudyTargetName}`, op: 0.32 }
        : null;

  const lastLockedTipRef = useRef<BeltSlotDescriptor | null>(lockedSlotTip);
  if (lockedSlotTip) lastLockedTipRef.current = lockedSlotTip;
  const shownTip = lockedSlotTip ?? lastLockedTipRef.current;

  const lastUnderstudyRef = useRef(understudyBanner);
  if (understudyBanner) lastUnderstudyRef.current = understudyBanner;
  const shownUnderstudy = understudyBanner ?? lastUnderstudyRef.current;

  return (
    <>
      <AnimatedDisclosure visible={Boolean(lockedSlotTip)} travelY={6}>
        {shownTip ? (
          <View style={st.slotMilestoneTip} testID={`${testIdPrefix}-slot-milestone-tip`}>
            <PaperTextureLayer tone="cream" opacity={0.38} blendMode="multiply" borderRadius={9} />
            <CraftIcon name={shownTip.lockKind === 'shop' ? 'gear' : 'swords'} size={18} />
            <Text style={st.slotMilestoneText}>{shownTip.tooltip}</Text>
            {shownTip.lockKind === 'shop' && workshopUnlocked && onOpenWorkshop && (
              <TactileSpringPressable
                testID={`${testIdPrefix}-slot-open-workshop`}
                accessibilityRole="button"
                accessibilityLabel="Open Workshop"
                onPress={() => { sfx('click'); onOpenWorkshop(); }}
                pressTranslateY={BTN_PRESS.smallTranslateY}
                style={st.slotMilestoneBtn}
              >
                <Text style={st.slotMilestoneBtnText}>Workshop ›</Text>
              </TactileSpringPressable>
            )}
          </View>
        ) : null}
      </AnimatedDisclosure>
      {beltSynergySlot}
      <AnimatedDisclosure visible={Boolean(understudyBanner)} travelY={6}>
        {shownUnderstudy ? (
          <View style={shownUnderstudy.box} testID={shownUnderstudy.testID}>
            <PaperTextureLayer tone="cream" opacity={shownUnderstudy.op} blendMode="multiply" borderRadius={8} />
            <CraftIcon name="people" size={16} />
            <Text style={shownUnderstudy.text}>{shownUnderstudy.msg}</Text>
          </View>
        ) : null}
      </AnimatedDisclosure>
    </>
  );
};

const UNDERSTUDY_BASE = { ...ROW, position: 'relative' as const, gap: 6, borderRadius: 9, borderWidth: 1.5, paddingHorizontal: 10, paddingVertical: 6.5, overflow: 'hidden' as const };
const UNDERSTUDY_TEXT = { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5 };

const st = StyleSheet.create({
  slotMilestoneTip: paperBox('#FCF0C8', PAPER.goldEdge, 10, { ...ROW, position: 'relative', gap: 8, borderStyle: 'dashed', paddingHorizontal: 10, paddingVertical: 7, overflow: 'hidden', ...PAPER_SHADOW.sm }),
  slotMilestoneText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, lineHeight: 16 },
  slotMilestoneBtn: { backgroundColor: PAPER.walnut, borderWidth: 1, borderColor: PAPER.ink, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7 },
  slotMilestoneBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  understudyWarn: { ...UNDERSTUDY_BASE, backgroundColor: '#FCF0C8', borderStyle: 'dashed', borderColor: PAPER.goldDark },
  understudyWarnText: { ...UNDERSTUDY_TEXT, fontWeight: '800', color: '#7C4B08' },
  understudyLink: { ...UNDERSTUDY_BASE, backgroundColor: '#DFF2EB', borderColor: PAPER.teal },
  understudyLinkText: { ...UNDERSTUDY_TEXT, fontWeight: '800', color: PAPER.teal },
  understudyPreview: { backgroundColor: '#FCF3D6', borderColor: PAPER.teal, borderStyle: 'dashed' },
  understudyPreviewText: { ...UNDERSTUDY_TEXT, fontWeight: '900', color: PAPER.teal },
});
