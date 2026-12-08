import React, { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { sfx } from '@/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, SPRING, STAYS } from '@/utils/motion';
import type { BeltSlotDescriptor } from '../../ui/evolutionViewModel';
import { INK } from '../ui';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface TactileSpringPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  /** Target pressed scale (defaults to `BTN_PRESS.scale = 0.96`). */
  pressScale?: number;
  /** Optional downward ledge push on press (defaults to `0`). */
  pressTranslateY?: number;
}

/**
 * Tactile spring-press surface (`BTN_PRESS.scale` + `SPRING.snappy` rebound)
 * with reduced-motion opacity fallback and `cancelAnimation` cleanup.
 */
export const TactileSpringPressable: React.FC<TactileSpringPressableProps> = ({
  disabled,
  onPressIn,
  onPressOut,
  style,
  pressScale = BTN_PRESS.scale,
  pressTranslateY = 0,
  children,
  ...rest
}) => {
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  useEffect(() => {
    if (disabled) {
      cancelAnimation(pressed);
      pressed.value = 0;
    }
  }, [disabled, pressed]);

  useEffect(() => () => cancelAnimation(pressed), [pressed]);

  const handlePressIn = useCallback<NonNullable<PressableProps['onPressIn']>>(
    e => {
      if (!disabled) {
        pressed.value = withTiming(1, {
          duration: BTN_PRESS.pressInMs,
          easing: EASE.ui,
          ...(reducedMotion ? STAYS : {}),
        });
      }
      onPressIn?.(e);
    },
    [disabled, onPressIn, pressed, reducedMotion]
  );

  const handlePressOut = useCallback<NonNullable<PressableProps['onPressOut']>>(
    e => {
      if (reducedMotion) {
        pressed.value = withTiming(0, {
          duration: BTN_PRESS.pressInMs,
          easing: EASE.ui,
          ...STAYS,
        });
      } else {
        pressed.value = withSpring(0, SPRING.snappy);
      }
      onPressOut?.(e);
    },
    [onPressOut, pressed, reducedMotion]
  );

  const animStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      if (disabled) {
        return { transform: [{ translateY: 0 }, { scale: 1 }] };
      }
      return {
        opacity: 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity),
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    return {
      transform: [
        { translateY: pressed.value * pressTranslateY },
        { scale: 1 - pressed.value * (1 - pressScale) },
      ],
    };
  });

  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, animStyle]}
      {...rest}
    >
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
  /** Live drag-preview Understudy pairing feedback shown while reordering belt slots. */
  previewUnderstudyText?: string | null;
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
  previewUnderstudyText,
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
          <TactileSpringPressable
            testID={`${testIdPrefix}-slot-open-workshop`}
            accessibilityRole="button"
            accessibilityLabel="Open Workshop"
            onPress={() => {
              sfx('click');
              onOpenWorkshop();
            }}
            pressTranslateY={BTN_PRESS.smallTranslateY}
            style={st.slotMilestoneBtn}
          >
            <Text style={st.slotMilestoneBtnText}>Workshop ›</Text>
          </TactileSpringPressable>
        )}
      </View>
    )}

    {beltSynergySlot}

    {previewUnderstudyText ? (
      <View style={[st.understudyLink, st.understudyPreview]} testID={`${testIdPrefix}-understudy-preview`}>
        <Icon name="lorc/two-shadows" size={14} color="#0F766E" />
        <Text style={st.understudyPreviewText}>{previewUnderstudyText}</Text>
      </View>
    ) : (
      <>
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
    )}
  </>
);

const st = StyleSheet.create({
  slotMilestoneTip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FCF0C8',
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 10,
    paddingVertical: 7,
    ...PAPER_SHADOW.sm,
  },
  slotMilestoneText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, lineHeight: 16 },
  slotMilestoneBtn: {
    backgroundColor: PAPER.walnut,
    borderWidth: 1,
    borderColor: PAPER.ink,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
  },
  slotMilestoneBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  understudyWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FCF0C8',
    borderRadius: 9,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    paddingHorizontal: 10,
    paddingVertical: 6.5,
  },
  understudyWarnText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#7C4B08' },
  understudyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DFF2EB',
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    paddingHorizontal: 10,
    paddingVertical: 6.5,
  },
  understudyLinkText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.teal },
  understudyPreview: {
    backgroundColor: '#FCF3D6',
    borderColor: PAPER.teal,
    borderStyle: 'dashed',
  },
  understudyPreviewText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.teal },
});
