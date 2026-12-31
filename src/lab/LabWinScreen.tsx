/**
 * The floor is won: a screen of its own, one show and one button. The coins of the whole floor fly into the purse, the
 * three items that dealt the most climb a podium (third, second, a held breath, the best one), then every number that
 * grew counts up, and in a party who did what. The button works from the first frame, and a tap anywhere ends the show.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { band, sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { CraftIcon } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { DISPLAY_FONT } from '@/utils/fonts';
import { triggerHaptic } from '@/utils/haptics';
import { EASE, MS, SPRING, stayDelay, stayTiming, WIN_SCREEN as W } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { bestItems } from './credit';
import { LAB_VOICE_MAP } from './engine';
import { LabGrowthStrip } from './LabGrowthStrip';
import { LabPlace } from './LabPlace';
import { LabPodium, podiumOf, type PodiumSize } from './LabPodium';
import { LabWinPurse } from './LabWinPurse';
import type { LabRunState } from './types';
import { useFitDensity, type CardDensity } from './useFitDensity';
import { purseWeight, winShow } from './winShow';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

/** The hero, the podium and how many grown numbers there is room for. */
const LOOK = {
  grand: { hero: 156, podium: 'grand', grown: 6 },
  roomy: { hero: 126, podium: 'roomy', grown: 4 },
  compact: { hero: 112, podium: 'roomy', grown: 2 },
  snug: { hero: 96, podium: 'snug', grown: 2 },
  tight: { hero: 58, podium: 'tight', grown: 2 },
} as const satisfies Record<CardDensity, { hero: number; podium: PodiumSize; grown: number }>;

type Cue = Parameters<typeof band.cue>;
const cue = (...args: Cue): void => { try { band.cue(...args); } catch { sfx('coin'); } };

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
  const won = run.lastVictory;
  const coins = Math.max(0, won?.coinsEarned ?? won?.coinReward ?? 0);
  const grew = useMemo(() => won?.grew ?? [], [won]);
  // It is about the floor just won, whatever the run does behind it.
  const [placed] = useState(() => podiumOf(run, bestItems(run, 6)));

  /** A phone on its side: the hero on the left, everything to read on the right. */
  const sideways = height < 520 && width > height * 1.25;
  /** A tablet: more air, and a bigger hero. */
  const tall = height >= 1000;
  const narrow = width < 380;
  const start = sideways ? 'snug' : height < 620 ? 'tight' : height < 710 ? 'snug' : height < 840 ? 'roomy' : 'grand';
  // Starts with the size that suits the screen, and takes the next smaller one while something does not fit.
  const seat = `${width}x${height}`;
  const { density, fit } = useFitDensity(start, seat, true);
  /** Once somebody touches it, it stays as it is: the answers to "was it fun" open into the list, not into the podium. */
  const [touched, setTouched] = useState('');
  const look = LOOK[density];
  const small = density === 'tight' || sideways;
  const heroPx = sideways ? Math.min(150, height * 0.34) : tall ? 230 : density === 'tight' && textScale > 1 ? 36 : look.hero;
  const mostGrown = width >= 700 ? 6 : look.grown;

  const show = useMemo(() => winShow(coins, placed.length, Math.min(grew.length, mostGrown)), [coins, placed.length, grew.length, mostGrown]);
  const [play, setPlay] = useState(!IS_TEST && !reduced);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const bestIsIn = useRef(false);
  const shownGrown = useRef(0);
  shownGrown.current = show.grew.length;

  const hero = useSharedValue(play ? W.heroFrom : 1);
  const heroY = useSharedValue(0);
  const rest = useSharedValue(IS_TEST ? 1 : 0);
  const nudge = useSharedValue(1);

  /** The best item hits, and everybody feels it. */
  const slam = useCallback(() => {
    if (bestIsIn.current || placed.length === 0) return;
    bestIsIn.current = true;
    cue('star', { amount: 3 });
    const [kind, id] = placed[0].ref.split(':');
    if (kind === 'weapon') { try { band.fire(LAB_VOICE_MAP[id] ?? id, 0, W.crownAfterMs); } catch { /* the hit is enough */ } }
    void triggerHaptic('heavy');
  }, [placed]);

  useEffect(() => {
    if (IS_TEST) return;
    if (reduced) {
      // Nothing moves: the same three beats, as sounds and as things that fade in.
      if (coins > 0) cue('register', { amount: purseWeight(coins) });
      const t = setTimeout(slam, MS.panel);
      rest.value = stayDelay(MS.panel, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
      return () => { clearTimeout(t); cancelAnimation(rest); };
    }
    const at = (ms: number, what: () => void) => timers.current.push(setTimeout(what, ms));
    show.coins.forEach((ms, i) => at(ms, () => cue('multStep', { amount: i })));
    if (coins > 0) at(show.purse, () => { cue('register', { amount: purseWeight(coins) }); void triggerHaptic('light'); });
    show.places.forEach((ms, place) => at(ms, place === 0 ? slam : () => { cue('star', { amount: 3 - place }); void triggerHaptic('medium'); }));
    if (show.places.length > 0) at(show.hush, () => cue('killCamRiser'));
    show.grew.forEach((ms, i) => at(ms, () => { if (i < shownGrown.current) cue('multStep', { amount: i + 2 }); }));

    hero.value = withSpring(1, SPRING.playful);
    if (show.places.length > 0) heroY.value = withDelay(show.places[0], withSequence(withTiming(-W.heroHop, { duration: MS.feedback, easing: EASE.enter }), withSpring(0, SPRING.playful)));
    rest.value = withDelay(show.rest, withTiming(1, { duration: MS.quick, easing: EASE.enter }));
    nudge.value = withDelay(show.end, withSequence(withTiming(W.nudge, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.lively)));
    return () => { timers.current.forEach(clearTimeout); timers.current = []; [hero, heroY, rest, nudge].forEach(cancelAnimation); };
    // Once, when the floor is won.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A tap: no more waiting. The best item still gets its hit, now. */
  const hurry = () => {
    setTouched(seat);
    if (!play) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    [hero, heroY, rest].forEach(cancelAnimation);
    hero.value = 1;
    heroY.value = 0;
    rest.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
    if (!bestIsIn.current) timers.current.push(setTimeout(slam, W.dropMs));
    setPlay(false);
  };

  const heroStyle = useAnimatedStyle(() => ({ transform: [{ translateY: heroY.value }, { scale: hero.value }] }));
  const restStyle = useAnimatedStyle(() => ({ opacity: rest.value, transform: [{ translateY: reduced ? 0 : (1 - rest.value) * W.riseInPx }] }));
  const podiumStyle = useAnimatedStyle(() => ({ opacity: reduced ? rest.value : 1 }));
  const plateStyle = useAnimatedStyle(() => ({ transform: [{ scale: nudge.value }] }));
  const chest = Boolean(run.pendingTreasure);
  /** The purse hangs over the edge of the stage. */
  const hang = small ? 16 : 24;

  return (
    <View style={s.root} testID="lab-win-screen" onStartShouldSetResponderCapture={() => { hurry(); return false; }}>
      <View style={[s.fill, sideways && s.row]}>
        <View style={sideways ? s.left : s.top}>
          <LabPlace place="summit" topInset={topInset} onBack={onExit} backLabel="Main menu" backTestID="lab-win-exit" floor={run.floor} style={sideways ? s.fill : undefined}>
            <View style={[s.stage, sideways && s.stageSide, { paddingBottom: coins > 0 ? hang + 6 : 8 }]}>
              <Text style={[s.headline, { fontSize: small ? 25 : scaleText(34, textScale) }]} accessibilityRole="header">Floor {won?.floor ?? run.floor - 1} won!</Text>
              <Animated.View style={heroStyle}>
                <FighterAvatar character={run.fighter} size={heroPx} mood="victory" paperCutout showStandeeBase />
              </Animated.View>
            </View>
          </LabPlace>
          {coins > 0 && <View style={[s.purse, { marginTop: -hang }]}><LabWinPurse coins={coins} show={show} play={play} small={small} heroY={heroPx * 0.62 + hang} /></View>}
        </View>
        <View style={s.fill}>
          {placed.length > 0 && (
            <Animated.View style={[s.podium, small ? s.podiumSmall : tall ? s.podiumTablet : density === 'grand' && s.podiumTall, podiumStyle]}>
              <LabPodium placed={placed} size={look.podium} show={show} play={play} />
            </Animated.View>
          )}
          <Animated.View style={[s.fill, restStyle]}>
            <ScrollView style={s.fill} {...(touched === seat ? {} : fit)} bounces={false} contentContainerStyle={[s.body, (small || density === 'snug') && s.bodySmall, density === 'tight' && s.bodyTight, tall && s.bodyTablet]} showsVerticalScrollIndicator={false}>
              {grew.length > 0 && <LabGrowthStrip grew={grew} play={play} countsAt={show.grew} max={mostGrown} />}
              {children}
            </ScrollView>
          </Animated.View>
        </View>
      </View>
      <ModeDock bottomInset={bottomInset} narrow={narrow} centered>
        <Animated.View style={[s.plate, plateStyle]}>
          <GoldPlayPlate testID="lab-win-next" label={chest ? 'Open the chest!' : 'To the Shop'} narrow={narrow} onPress={onNext} leading={<CraftIcon name={chest ? 'chest' : 'coin'} size={narrow ? 28 : 38} />} />
        </Animated.View>
      </ModeDock>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0, overflow: 'hidden' },
  fill: { flex: 1, minHeight: 0, minWidth: 0 },
  row: { flexDirection: 'row' },
  /** Coins and sparks fly over whatever is below. */
  top: { zIndex: 4 },
  left: { width: '42%', zIndex: 4 },
  stage: { alignItems: 'center', gap: 4, paddingTop: 4 },
  stageSide: { flex: 1, justifyContent: 'center' },
  headline: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textAlign: 'center', textShadowColor: '#3A2410', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 1 },
  purse: { zIndex: 5 },
  podium: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 14, paddingTop: 10, zIndex: 3 },
  podiumSmall: { paddingHorizontal: 9, paddingTop: 3 },
  podiumTall: { paddingTop: 16 },
  podiumTablet: { paddingTop: 44 },
  body: { flexGrow: 1, justifyContent: 'space-evenly', padding: 14, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  bodySmall: { paddingHorizontal: 9, paddingVertical: 6, gap: 6 },
  bodyTight: { paddingVertical: 2, gap: 4 },
  bodyTablet: { justifyContent: 'center', gap: 34 },
  plate: { flex: 1, minWidth: 0, maxWidth: 360 },
});
