/**
 * Celebratory in-fight spotlight card shown strictly ONCE per weapon when it
 * fires for the first time during real human combat (paired with brief slow-mo).
 *
 * Motion & battery rules:
 *  - GPU-only Reanimated (`transform` + `opacity`), zero infinite loops.
 *  - Respects `useReducedMotion()` and `effects === false`.
 *  - Cleans up with `cancelAnimation(...)` on unmount or dismissal.
 *  - All typography >= 11px for mobile legibility.
 */
import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import type { Weapon } from '@/types';
import Icon from '@/components/Icon';
import { PaperTextureLayer, WeaponArtIcon } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { INK } from './ui';

export interface WeaponFirstTriggerBannerProps {
  weapon: Pick<Weapon, 'id' | 'name' | 'icon'>;
  story: string;
  effects?: boolean;
  onDismiss: () => void;
}

const WeaponFirstTriggerBanner: React.FC<WeaponFirstTriggerBannerProps> = ({
  weapon,
  story,
  effects = true,
  onDismiss,
}) => {
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const instant = !effects || reducedMotion;

  const backdropOpacity = useSharedValue(instant ? 1 : 0);
  const cardScale = useSharedValue(instant ? 1 : 0.88);
  const cardTranslateY = useSharedValue(instant ? 0 : 18);

  useEffect(() => {
    cancelAnimation(backdropOpacity);
    cancelAnimation(cardScale);
    cancelAnimation(cardTranslateY);

    if (instant) {
      backdropOpacity.value = 1;
      cardScale.value = 1;
      cardTranslateY.value = 0;
    } else {
      backdropOpacity.value = 0;
      cardScale.value = 0.88;
      cardTranslateY.value = 18;
      backdropOpacity.value = withTiming(1, { duration: MS.quick, easing: EASE.enter });
      cardScale.value = withSpring(1, SPRING.lively);
      cardTranslateY.value = withSpring(0, SPRING.snappy);
    }

    return () => {
      cancelAnimation(backdropOpacity);
      cancelAnimation(cardScale);
      cancelAnimation(cardTranslateY);
    };
  }, [weapon.id, instant, backdropOpacity, cardScale, cardTranslateY]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
    transform: [
      { translateY: cardTranslateY.value },
      { scale: cardScale.value },
    ],
  }));

  return (
    <TouchableOpacity
      testID="weapon-first-trigger-banner"
      activeOpacity={1}
      onPress={onDismiss}
      accessibilityRole="button"
      accessibilityLabel={`${weapon.name} triggered: ${story}. Tap to continue.`}
      style={st.overlay}
    >
      <Animated.View pointerEvents="none" style={[st.dim, backdropStyle]} />
      <Animated.View style={[st.card, cardAnimStyle]} testID={`weapon-first-trigger-${weapon.id}`}>
        <PaperTextureLayer tone="cream" opacity={0.45} borderRadius={16} />
        <View pointerEvents="none" style={st.goldTopBar} />
        <View style={st.content}>
          <View style={st.header}>
            <View style={st.iconBadge}>
              <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={36} />
            </View>
            <View style={st.titleCol}>
              <View style={st.eyebrowRow}>
                <Icon name="delapouite/sparkles" size={12} color="#B45309" noShadow />
                <Text style={[st.eyebrow, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
                  WEAPON TRIGGERED!
                </Text>
              </View>
              <Text
                testID="weapon-first-trigger-title"
                style={[st.title, { fontSize: scaleText(19, textScale) }]}
                numberOfLines={1}
              >
                {weapon.name}
              </Text>
            </View>
          </View>

          <Text
            testID="weapon-first-trigger-story"
            style={[st.story, { fontSize: scaleText(15, textScale), lineHeight: scaleText(21, textScale) }]}
          >
            {story}
          </Text>

          <View style={st.footer}>
            <View style={st.continuePill} testID="weapon-first-trigger-continue">
              <Text style={[st.continueText, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
                Tap to continue
              </Text>
            </View>
          </View>
        </View>
      </Animated.View>
    </TouchableOpacity>
  );
};

const st = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 295,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(22, 15, 10, 0.34)',
  },
  card: {
    position: 'relative',
    width: '100%',
    maxWidth: 384,
    backgroundColor: PAPER.cream,
    borderRadius: 18,
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: '#92400E',
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  goldTopBar: {
    height: 6,
    backgroundColor: PAPER.gold,
    borderBottomWidth: 1.5,
    borderBottomColor: PAPER.goldEdge,
  },
  content: {
    position: 'relative',
    zIndex: 2,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#FEF3C7',
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  eyebrow: {
    flexShrink: 1,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: '#92400E',
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: INK,
  },
  story: {
    fontWeight: '800',
    color: INK,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingTop: 2,
  },
  continuePill: {
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  continueText: {
    fontWeight: '900',
    color: '#78350F',
    letterSpacing: 0.3,
  },
});

export default WeaponFirstTriggerBanner;
