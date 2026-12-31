/**
 * The floor is won: a screen of its own, with one thing to feel (you did it) and one button. What the floor brought is
 * here and not in the Shop: the coins count up, then every number that grew, and in a party who did what.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { band, sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { RollingNumber } from '@/components/RollingNumber';
import { CraftIcon } from '@/components/papercraft';
import { INK } from '@/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING, WIN_SCREEN } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LabGrowthStrip } from './LabGrowthStrip';
import { LabPlace } from './LabPlace';
import type { LabRunState } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export const LabWinScreen: React.FC<{
  run: LabRunState;
  onNext: () => void;
  onExit: () => void;
  topInset: number;
  bottomInset: number;
  /** The party's damage, and the "was it fun" question. */
  children?: React.ReactNode;
}> = ({ run, onNext, onExit, topInset, bottomInset, children }) => {
  const { width, height: windowH } = useWindowDimensions();
  /** The room between the notch and the home bar. */
  const height = windowH - topInset - bottomInset;
  const textScale = useTextScale();
  const reduced = useReducedMotion();
  const plays = !IS_TEST && !reduced;
  const won = run.lastVictory;
  const coins = won?.coinReward ?? 0;
  const grew = won?.grew ?? [];
  const short = height < 700;
  const narrow = width < 380;
  const [paid, setPaid] = useState(!plays);
  const heroScale = useSharedValue(plays ? WIN_SCREEN.heroFrom : 1);
  const purse = useSharedValue(1);

  useEffect(() => {
    if (!plays) return;
    heroScale.value = withSpring(1, SPRING.playful);
    const t = setTimeout(() => {
      setPaid(true);
      if (coins > 0) { try { band.cue('coins', { amount: Math.min(8, Math.max(3, Math.round(coins / 12))) }); } catch { sfx('coin'); } }
    }, WIN_SCREEN.coinsAtMs);
    purse.value = withDelay(WIN_SCREEN.coinsAtMs, withSequence(withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.snappy)));
    return () => { clearTimeout(t); cancelAnimation(heroScale); cancelAnimation(purse); };
    // Once, when the floor is won.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const heroStyle = useAnimatedStyle(() => ({ transform: [{ scale: heroScale.value }] }));
  const purseStyle = useAnimatedStyle(() => ({ transform: [{ scale: purse.value }] }));
  const chest = Boolean(run.pendingTreasure);

  return (
    <View style={s.root} testID="lab-win-screen">
      <LabPlace place="summit" topInset={topInset} onBack={onExit} backLabel="Main menu" backTestID="lab-win-exit" floor={run.floor}>
        <View style={s.stage}>
          <Text style={[s.headline, { fontSize: scaleText(short ? 27 : 34, textScale) }]} accessibilityRole="header">Floor {won?.floor ?? run.floor - 1} won!</Text>
          <Animated.View style={heroStyle}>
            <FighterAvatar character={run.fighter} size={height < 620 ? 78 : short ? 112 : height < 800 ? 150 : 190} mood="victory" paperCutout showStandeeBase />
          </Animated.View>
        </View>
      </LabPlace>
      <ScrollView style={s.root} bounces={false} contentContainerStyle={[s.body, short && s.bodyShort]} showsVerticalScrollIndicator={false}>
        {coins > 0 && (
          <Animated.View style={[s.coins, purseStyle]} testID="lab-win-coins" accessible accessibilityLabel={`${coins} coins won`}>
            <CraftIcon name="coin" size={short ? 34 : 44} />
            <RollingNumber value={paid ? coins : 0} format={n => `+${Math.round(n)}`} durationMs={WIN_SCREEN.countMs} style={StyleSheet.flatten([s.coinsText, { fontSize: scaleText(short ? 30 : 40, textScale) }])} />
          </Animated.View>
        )}
        {grew.length > 0 && <LabGrowthStrip grew={grew} play={plays} />}
        {children}
      </ScrollView>
      <ModeDock bottomInset={bottomInset} narrow={narrow} centered>
        <View style={s.plate}>
          <GoldPlayPlate testID="lab-win-next" label={chest ? 'Open the chest!' : 'To the Shop'} narrow={narrow} onPress={onNext} leading={<CraftIcon name={chest ? 'chest' : 'coin'} size={narrow ? 28 : 38} />} />
        </View>
      </ModeDock>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  stage: { alignItems: 'center', gap: 4, paddingTop: 4, paddingBottom: 8 },
  headline: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textAlign: 'center', textShadowColor: '#3A2410', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 1 },
  body: { flexGrow: 1, justifyContent: 'space-evenly', padding: 14, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  bodyShort: { padding: 9, gap: 7 },
  coins: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  coinsText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  plate: { flex: 1, minWidth: 0, maxWidth: 360 },
});
