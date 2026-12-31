/**
 * What this floor put in your purse, all of it. The coins jump out of your hero and drop in one by one: the number is
 * always exactly what has landed so far, and it is slammed down when the last one is in.
 */
import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { CraftIcon } from '@/components/papercraft';
import { INK } from '@/components/ui';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, SPRING, WIN_SCREEN as W } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { WinShow } from './winShow';

const Coin: React.FC<{ index: number; landsAt: number; fromY: number; toX: number }> = memo(function Coin({ index, landsAt, fromY, toX }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(landsAt - W.coinFlyMs, withTiming(1, { duration: W.coinFlyMs, easing: EASE.drift }));
    return () => cancelAnimation(t);
  }, [landsAt, t]);
  /** Left, right, left: each one further out than the last, so they are seen as many. */
  const out = (index % 2 ? 1 : -1) * W.coinSpread * (0.45 + ((index * 7) % 5) * 0.2);
  const style = useAnimatedStyle(() => {
    const p = t.value, q = 1 - p;
    return {
      opacity: p > 0 && p < 1 ? 1 : 0,
      transform: [
        { translateX: 2 * q * p * out + p * p * toX },
        { translateY: q * q * fromY + 2 * q * p * (fromY - W.coinLift) },
        { rotate: `${out * 3 * q}deg` },
        { scale: 0.6 + 0.5 * Math.min(1, p * 4) - 0.25 * p },
      ],
    };
  });
  return <Animated.View style={[s.coin, style]}><CraftIcon name="coin" size={26} /></Animated.View>;
});

export const LabWinPurse: React.FC<{
  coins: number; show: WinShow; play: boolean; small: boolean;
  /** How far above the purse the hero stands. */
  heroY: number;
}> = memo(function LabWinPurse({ coins, show, play, small, heroY }) {
  const textScale = useTextScale();
  const n = show.coins.length;
  const [landed, setLanded] = useState(play ? 0 : n);
  const swell = useSharedValue(1);
  useEffect(() => {
    if (!play) { setLanded(n); cancelAnimation(swell); swell.value = 1; return; }
    const timers = show.coins.map((at, i) => setTimeout(() => setLanded(i + 1), at));
    swell.value = withDelay(show.coins[0] ?? 0, withSequence(
      withTiming(W.purseTick, { duration: Math.max(1, show.purse - (show.coins[0] ?? 0) - W.coinGapMs), easing: EASE.ui }),
      withTiming(W.purseSlam, { duration: W.coinGapMs, easing: EASE.enter }),
      withSpring(1, SPRING.lively),
    ));
    return () => { timers.forEach(clearTimeout); cancelAnimation(swell); };
    // Once, and again only when somebody taps to be done with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: swell.value }] }));
  const px = scaleText(small ? 27 : 36, textScale);
  const icon = small ? 30 : 40;
  const total = `+${coins.toLocaleString('en-US')}`;
  const toX = -(total.length * px * 0.58) / 2 - 4;
  return (
    <View style={s.seat}>
      <Animated.View style={[s.purse, PAPER_SHADOW.sm, small && s.purseSmall, style]} testID="lab-win-coins" accessible accessibilityLabel={`${coins} coins from this floor`}>
        <CraftIcon name="coin" size={icon} />
        <View>
          {/* Holds the width of the final number, so nothing moves sideways while it counts. */}
          <Text style={[s.text, s.ghost, { fontSize: px, lineHeight: px * 1.2 }]} aria-hidden importantForAccessibility="no">{total}</Text>
          <Text style={[s.text, s.live, { fontSize: px, lineHeight: px * 1.2 }]} testID="lab-win-coins-number">+{Math.round((coins * landed) / Math.max(1, n)).toLocaleString('en-US')}</Text>
        </View>
      </Animated.View>
      {play && <View pointerEvents="none" style={s.flight}>{show.coins.map((at, i) => <Coin key={i} index={i} landsAt={at} fromY={-heroY} toX={toX} />)}</View>}
    </View>
  );
});

const s = StyleSheet.create({
  seat: { alignItems: 'center', justifyContent: 'center' },
  purse: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 20, paddingVertical: 4, borderRadius: 999, backgroundColor: '#FFF3CC', borderWidth: 2.5, borderBottomWidth: 6, borderColor: '#C98A12' },
  purseSmall: { gap: 6, paddingLeft: 11, paddingRight: 15, paddingVertical: 2, borderBottomWidth: 5 },
  text: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  ghost: { opacity: 0 },
  live: { position: 'absolute', left: 0, top: 0 },
  flight: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  coin: { position: 'absolute' },
});
