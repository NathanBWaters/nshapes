import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { CardReward } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING, STAYS, reducedMs } from '@/utils/motion';
import Icon, { type IconName } from './Icon';

const EFFECT_META: Record<string, { bg: string; iconName: IconName; label: string }> = {
  explosion: { bg: PAPER.terracotta, iconName: 'lorc/bright-explosion', label: 'BOOM!' },
  laser: { bg: '#1E73B8', iconName: 'lorc/laser-blast', label: 'ZAP!' },
  fire: { bg: PAPER.crimson, iconName: 'lorc/fireball', label: 'BURN!' },
  ricochet: { bg: PAPER.gold, iconName: 'sbed/electric', label: 'RICOCHET!' },
  connected: { bg: '#6F4E9E', iconName: 'lorc/linked-rings', label: 'LINKED!' },
};

const RewardReveal: React.FC<{ reward: CardReward }> = ({ reward }) => {
  const reduced = useReducedMotion();
  const scaleAnim = useSharedValue(reduced ? 1 : 0.6);
  const opacityAnim = useSharedValue(0);

  useEffect(() => {
    scaleAnim.value = reduced ? 1 : withSpring(1, SPRING.playful);
    opacityAnim.value = withTiming(1, { duration: reduced ? reducedMs(MS.quick) : MS.quick, easing: EASE.ui, ...STAYS });
    return () => { cancelAnimation(scaleAnim); cancelAnimation(opacityAnim); };
  }, [reduced, scaleAnim, opacityAnim]);

  const animStyle = useAnimatedStyle(() => ({ opacity: opacityAnim.value, transform: [{ scale: scaleAnim.value }] }));
  const fx = reward.effectType ? EFFECT_META[reward.effectType] : undefined;
  const isSpecial = Boolean(fx);

  const items: { icon?: string; iconName?: IconName; value: string; color: string }[] = [];
  if (fx) items.push({ iconName: fx.iconName, value: fx.label, color: '#FFFFFF' });
  if (reward.points && reward.points > 0) items.push({ icon: '*', value: `+${reward.points}`, color: isSpecial ? '#FFFFFF' : COLORS.actionYellow });
  if (reward.money && reward.money > 0) items.push({ icon: '$', value: `+${reward.money}`, color: isSpecial ? '#FFFFFF' : COLORS.logicTeal });
  if (reward.healing && reward.healing > 0) items.push({ icon: '+', value: `${reward.healing}HP`, color: COLORS.impactRed });
  if (reward.hint && reward.hint > 0) items.push({ icon: '?', value: `+${reward.hint} HINT`, color: COLORS.actionYellow });
  if (reward.lootBox) items.push({ icon: '?', value: 'LOOT', color: COLORS.impactOrange });
  if (reward.item) items.push({ icon: '!', value: reward.item, color: COLORS.logicTeal });

  return (
    <Animated.View style={[styles.container, {
      backgroundColor: fx?.bg ?? PAPER.cream,
      borderColor: isSpecial ? PAPER.stickerWhite : PAPER.kraftRim,
      borderBottomColor: isSpecial ? PAPER.ink : '#B9A383',
    }, animStyle]}>
      <View pointerEvents="none" style={[styles.stitchInner, { borderColor: isSpecial ? PAPER.stitchLight : PAPER.stitchDark }]} />
      <View style={styles.rewardsContainer}>
        {items.map((item, i) => (
          <View key={i} style={styles.rewardItem}>
            {item.iconName ? <Icon name={item.iconName} size={16} color={item.color} noShadow />
              : item.icon ? <Text style={[styles.rewardIcon, { color: item.color }]}>{item.icon}</Text> : null}
            {item.value ? <Text style={[styles.rewardValue, { color: item.color }]}>{item.value}</Text> : null}
          </View>
        ))}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, position: 'relative', backgroundColor: PAPER.cream, borderRadius: RADIUS.module, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderBottomWidth: 5, borderColor: PAPER.kraftRim, borderBottomColor: '#B9A383', ...PAPER_SHADOW.sm },
  stitchInner: { position: 'absolute', top: 4, right: 4, bottom: 4, left: 4, borderRadius: RADIUS.module - 4, borderWidth: 1.2, borderStyle: 'dashed' },
  rewardsContainer: { alignItems: 'center', gap: 2 },
  rewardItem: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  rewardIcon: { fontSize: 18, fontWeight: '700', fontFamily: MONO_FONT },
  rewardValue: { fontSize: 14, fontWeight: '700', fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
});

export default RewardReveal;
