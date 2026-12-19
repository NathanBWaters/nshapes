import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { CardReward } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import {
  EASE, HOLD, MS, OVERLAP, SPRING, SQUASH_TIER, STAGGER,
  exitMs, reducedFadeMs, reducedStaggerDelay, stayDelay, staySequence, stayTiming, volumeScale,
} from '@/utils/motion';
import Icon, { type IconName } from './Icon';

const EFFECT_META: Record<string, { bg: string; iconName: IconName; label: string }> = {
  explosion: { bg: PAPER.terracotta, iconName: 'lorc/bright-explosion', label: 'BOOM!' },
  laser: { bg: '#1E73B8', iconName: 'lorc/laser-blast', label: 'ZAP!' },
  fire: { bg: PAPER.crimson, iconName: 'lorc/fireball', label: 'BURN!' },
  ricochet: { bg: PAPER.gold, iconName: 'sbed/electric', label: 'RICOCHET!' },
  connected: { bg: '#6F4E9E', iconName: 'lorc/linked-rings', label: 'LINKED!' },
};

const RewardItemRow: React.FC<{
  item: { icon?: string; iconName?: IconName; value: string; color: string };
  delayMs: number; reduced: boolean;
}> = ({ item, delayMs, reduced }) => {
  const opacity = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : 6);

  useEffect(() => {
    cancelAnimation(opacity); cancelAnimation(y);
    const dur = reduced ? reducedFadeMs(MS.feedback) : MS.feedback;
    opacity.value = 0;
    opacity.value = delayMs > 0
      ? stayDelay(delayMs, stayTiming(1, { duration: dur, easing: EASE.ui }))
      : stayTiming(1, { duration: dur, easing: EASE.ui });
    if (reduced) {
      y.value = 0;
    } else {
      y.value = 6;
      y.value = delayMs > 0
        ? withDelay(delayMs, withTiming(0, { duration: MS.feedback, easing: EASE.enter }))
        : withTiming(0, { duration: MS.feedback, easing: EASE.enter });
    }
    return () => { cancelAnimation(opacity); cancelAnimation(y); };
  }, [delayMs, reduced, opacity, y]);

  const itemStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[styles.rewardItem, itemStyle]}>
      {item.iconName ? <Icon name={item.iconName} size={16} color={item.color} noShadow />
        : item.icon ? <Text style={[styles.rewardIcon, { color: item.color }]}>{item.icon}</Text> : null}
      {item.value ? <Text style={[styles.rewardValue, { color: item.color }]}>{item.value}</Text> : null}
    </Animated.View>
  );
};

export const DEFAULT_REWARD_HOLD_MS = 1500;

/** Computes visible hold inside `holdMs` with a floor of `HOLD.flashWordMs` so rewards stay readable. */
export const computeRewardRevealHoldMs = (holdMs: number, enterDur: number, outDur: number): number =>
  Math.max(HOLD.flashWordMs, holdMs - enterDur - outDur);

const RewardReveal: React.FC<{ reward: CardReward; holdMs?: number }> = ({ reward, holdMs = DEFAULT_REWARD_HOLD_MS }) => {
  const reduced = useReducedMotion();
  const popY = useSharedValue(reduced ? 1 : SQUASH_TIER.playful.squashY);
  const opacityAnim = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(popY); cancelAnimation(opacityAnim);
    const enterDur = reduced ? reducedFadeMs(MS.quick) : MS.quick;
    const outDur = reduced ? reducedFadeMs(exitMs(MS.quick)) : exitMs(MS.quick);
    const holdDur = computeRewardRevealHoldMs(holdMs, enterDur, outDur);

    if (reduced) {
      popY.value = 1;
    } else {
      popY.value = SQUASH_TIER.playful.squashY;
      popY.value = withSequence(
        withTiming(SQUASH_TIER.playful.stretchY, { duration: OVERLAP.primaryMs, easing: EASE.pop }),
        withSpring(1, SPRING.playful),
      );
    }
    opacityAnim.value = 0;
    opacityAnim.value = staySequence(
      stayTiming(1, { duration: enterDur, easing: EASE.ui }),
      stayDelay(holdDur, stayTiming(0, { duration: outDur, easing: EASE.exitSoft })),
    );
    return () => { cancelAnimation(popY); cancelAnimation(opacityAnim); };
  }, [reward.cardId, holdMs, reduced, popY, opacityAnim]);

  const animStyle = useAnimatedStyle(() => {
    if (reduced) return { opacity: opacityAnim.value, transform: [{ scaleX: 1 }, { scaleY: 1 }] };
    const sq = volumeScale(popY.value, SQUASH_TIER.playful.conserve);
    return { opacity: opacityAnim.value, transform: [{ scaleX: sq.scaleX }, { scaleY: sq.scaleY }] };
  });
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
          <RewardItemRow key={`${reward.cardId}-${i}`} item={item} delayMs={reducedStaggerDelay(i, items.length, STAGGER.card, reduced)} reduced={reduced} />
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
