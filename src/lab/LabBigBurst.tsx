/**
 * The spikes behind the big number, cut from paper: long rays in the colour of the item that just hit, and a pale star on
 * top so the numerals stay readable. Every hit throws the rays out and redraws both a few times, like stop-motion, so the
 * whole thing buzzes. The longer the chain and the hotter the number, the further they reach and the longer they buzz.
 */
import React, { memo, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { Polygon, Svg } from 'react-native-svg';
import { PAPER } from '@/utils/colors';
import { BIG_BURST, BIG_NUMBER, EASE, SPRING } from '@/utils/motion';
import { raggedStar, type BigHeat } from './bigNumber';

const INK = '#2A1810';
const CAST = 'rgba(42, 24, 16, 0.3)';
const DRAWINGS = [0, 1, 2] as const;
const STAR: readonly string[] = [PAPER.cream, '#FFE7B8', '#FFD9A8', PAPER.lavenderBanner, PAPER.goldLight];

const Drawing: React.FC<{ index: number; boil: SharedValue<number>; children: React.ReactNode }> = ({ index, boil, children }) => {
  const style = useAnimatedStyle(() => ({ opacity: Math.floor(boil.value + 0.001) % DRAWINGS.length === index ? 1 : 0 }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
};

const Rays: React.FC<{ size: number; spikes: number; color: string; drawing: number }> = memo(function Rays({ size, spikes, color, drawing }) {
  const c = size / 2, r = c - 8;
  return (
    <Svg width={size} height={size}>
      <Polygon points={raggedStar(spikes, r, r * 0.52, 0.34, drawing, c + 4, c + 7)} fill={CAST} />
      <Polygon points={raggedStar(spikes, r, r * 0.52, 0.34, drawing, c)} fill={color} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <Polygon points={raggedStar(spikes, r * 0.86, r * 0.5, 0.3, drawing, c)} fill={PAPER.goldLight} />
    </Svg>
  );
});

const Star: React.FC<{ size: number; spikes: number; tint: string; drawing: number }> = memo(function Star({ size, spikes, tint, drawing }) {
  const c = size / 2, r = c - 6;
  return (
    <Svg width={size} height={size}>
      <Polygon points={raggedStar(spikes, r, r * 0.76, 0.14, drawing + 7, c + 2, c + 5)} fill={CAST} />
      <Polygon points={raggedStar(spikes, r, r * 0.76, 0.14, drawing + 7, c)} fill={PAPER.stickerWhite} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <Polygon points={raggedStar(spikes, r * 0.89, r * 0.69, 0.14, drawing + 7, c)} fill={tint} />
    </Svg>
  );
});

export const LabBigBurst: React.FC<{
  /** Width of the pale star at rest. */
  size: number; heat: BigHeat; beat: number; final: boolean; color: string;
  /** What the last hit was worth, as a share of the foe. */
  added: number; reduced: boolean;
}> = memo(function LabBigBurst({ size, heat, beat, final, color, added, reduced }) {
  const boil = useSharedValue(0);
  const jab = useSharedValue(reduced ? 1 : 0.5);
  const grow = useSharedValue(1);
  const spin = useSharedValue(0);
  const ring = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    const frames = (final ? BIG_BURST.slamBoil : BIG_BURST.boilFrames) + heat * BIG_BURST.boilPerHeat + Math.min(8, beat * BIG_BURST.boilPerBeat);
    const landsAt = final ? BIG_NUMBER.liftMs + BIG_NUMBER.dropMs : 0;
    const now = Math.floor(boil.value);
    const go = withTiming(now + Math.round(frames), { duration: Math.round(frames) * BIG_BURST.boilMs, easing: EASE.linear });
    boil.value = withDelay(landsAt, go);
    grow.value = withSpring(1 + Math.min(BIG_BURST.growMax, beat * BIG_BURST.growPerBeat), SPRING.snappy);
    const reach = final ? BIG_BURST.slamJab : Math.min(BIG_BURST.jabMax, BIG_BURST.jab + beat * BIG_BURST.jabPerBeat + added);
    jab.value = withDelay(landsAt, withSequence(withTiming(1 + reach, { duration: BIG_BURST.jabMs, easing: EASE.enter }), withSpring(1, SPRING.playful)));
    spin.value = withDelay(landsAt, withSpring(beat * BIG_NUMBER.spinDeg + (final ? 20 : 0), SPRING.playful));
    if (final) ring.value = withDelay(landsAt, withTiming(1, { duration: BIG_BURST.ringMs, easing: EASE.enterSoft }));
    // One hit, one go.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat, final, reduced]);
  useEffect(() => () => [boil, jab, grow, spin, ring].forEach(cancelAnimation), [boil, jab, grow, spin, ring]);

  const raysStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-spin.value * 0.7}deg` }, { scale: grow.value * jab.value }] }));
  const starStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }, { scale: 0.62 + jab.value * 0.38 }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value > 0 ? 1 - ring.value : 0, transform: [{ scale: 0.8 + ring.value * (BIG_BURST.ringTo - 0.8) }] }));

  const rays = size * 1.2;
  const spikes = 13 + heat * 2;
  const box = (w: number) => [s.box, { width: w, height: w, marginLeft: -w / 2, marginTop: -w / 2 }];
  return (
    <>
      <Animated.View style={[...box(size), { borderRadius: size / 2 }, s.ring, ringStyle]} />
      <Animated.View style={[...box(rays), raysStyle]}>
        {DRAWINGS.map(d => <Drawing key={d} index={d} boil={boil}><Rays size={rays} spikes={spikes} color={color} drawing={d} /></Drawing>)}
      </Animated.View>
      <Animated.View style={[...box(size), starStyle]}>
        {DRAWINGS.map(d => <Drawing key={d} index={d} boil={boil}><Star size={size} spikes={spikes + 2} tint={STAR[heat]} drawing={d} /></Drawing>)}
      </Animated.View>
    </>
  );
});

const s = StyleSheet.create({
  box: { position: 'absolute', left: '50%', top: '50%' },
  ring: { borderWidth: 12, borderColor: PAPER.stickerWhite },
});
