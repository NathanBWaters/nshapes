/**
 * Results screen choreography (docs/motion/reviews/results-payout.md):
 * card arrival + star-stamp thumps, giant beveled SVG star arcs, rank seal stamp,
 * goal ticks, hero spotlight hop, golden sunburst, and reward row turn-overs.
 * Pure GPU transform/opacity, zero infinite loops, full Reduced Motion support.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Animated, { runOnJS, useSharedValue, useAnimatedStyle, withSequence, withTiming, withDelay, withSpring } from 'react-native-reanimated';
import { Svg, Path, Polygon, Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { COLORS } from '@/utils/colors';
import { EASE, exitMs, MS, SPRING, SQUASH, STAGGER, staggerDelay, STAYS } from '@/utils/motion';
import { INK, STAR_FALL_MS, starLandMs, starPopDelayMs, TONE } from './ui';
import { bs, cancelAll } from './battleShared';

export const COIN_TICK_MS = 45;
export const coinRollTicks = (amount: number): number => Math.max(3, Math.min(24, amount));
export const coinRollAmount = (coins: number): number => Math.min(16, 4 + Math.round(coins / 25));
export const COIN_BREATH_MS = 300;
export const coinStartMs = (stars: number): number => (stars > 0 ? starLandMs(stars - 1) : 0) + COIN_BREATH_MS;
export const missesShownMs = (stars: number): number => (stars > 0 ? starLandMs(stars - 1) + 160 : 160);
export const sealLandMs = (stars: number): number => (stars > 0 ? starLandMs(stars - 1) + 140 : 280);
export const REVEAL_EXIT_MS = exitMs(MS.panel);
const ROW_TURN_MS = MS.feedback;
export const rowTurnMs = (k: number, n: number): number => staggerDelay(k, n, STAGGER.item);
export const FIGHTER_CHEER_LAG_MS = 200;
export const TICK_LAG_MS = 64;
const SQUASH_HOLD_MS = 32;

export const ResultsCard: React.FC<{
  reduced: boolean;
  stampStars?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ reduced, stampStars = 0, style, children }) => {
  const y = useSharedValue(reduced ? 0 : 24);
  const thumpY = useSharedValue(0);
  const thumpScale = useSharedValue(1);
  const o = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      cancelAll(y, thumpY, thumpScale, o);
      y.value = 0; thumpY.value = 0; thumpScale.value = 1; o.value = 1;
      return () => cancelAll(y, thumpY, thumpScale, o);
    }
    y.value = withTiming(0, { duration: MS.panel, easing: EASE.enterSoft });
    o.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });

    const count = Math.max(0, Math.min(5, stampStars));
    if (count > 0) {
      const amps = [3.5, 5, 6.5, 8, 9.5];
      const scales = [0.997, 0.995, 0.993, 0.99, 0.987];
      const ySteps: number[] = [];
      const sSteps: number[] = [];
      let cursor = 0;
      for (let i = 0; i < count; i++) {
        const hitAt = starLandMs(i);
        const wait = Math.max(0, hitAt - cursor);
        ySteps.push(withDelay(wait, withTiming(amps[i], { duration: 24, easing: EASE.ui })), withDelay(24, withSpring(0, SPRING.snappy)));
        sSteps.push(withDelay(wait, withTiming(scales[i], { duration: 24, easing: EASE.ui })), withDelay(24, withSpring(1, SPRING.snappy)));
        cursor = hitAt + 190;
      }
      thumpY.value = ySteps.length === 2 ? withSequence(ySteps[0], ySteps[1]) : withSequence(...ySteps);
      thumpScale.value = sSteps.length === 2 ? withSequence(sSteps[0], sSteps[1]) : withSequence(...sSteps);
    }
    return () => cancelAll(y, thumpY, thumpScale, o);
  }, [reduced, stampStars, y, thumpY, thumpScale, o]);

  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value + thumpY.value }, { scale: thumpScale.value }] }));
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
};

export const FadeAt: React.FC<{ at: number; reduced: boolean; children: React.ReactNode }> = ({ at, reduced, children }) => {
  const o = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) { cancelAll(o); o.value = 1; return () => cancelAll(o); }
    o.value = withDelay(at, withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    return () => cancelAll(o);
  }, [at, reduced, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={a}>{children}</Animated.View>;
};

const STAR_PTS = '50,5 63.5,33.5 95,37.8 72,59.5 77.8,91 50,75.8 22.2,91 28,59.5 5,37.8 36.5,33.5';

export const TrophyStarSvg: React.FC<{ size: number; filled: boolean; darkSocket?: boolean }> = ({ size, filled, darkSocket = true }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    {filled ? (
      <>
        <Polygon points={STAR_PTS} fill="#F5B800" stroke="#1A1715" strokeWidth="5.5" strokeLinejoin="round" />
        <Polygon points="50,9 50,52 29,59 9,39 38,35" fill="#FFF066" />
        <Polygon points="50,9 62,35 91,39 50,52" fill="#FFE033" />
        <Polygon points="50,52 91,39 70,59 75,88 50,73" fill="#D48400" />
        <Polygon points="50,52 50,73 25,88 30,59" fill="#E39A00" />
        <Path d="M46 21 L41 34 L28 38" stroke="#FFFDF5" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.92} />
        <Circle cx="36" cy="45" r="2.6" fill="#FFFDF5" opacity={0.88} />
      </>
    ) : (
      <>
        <Polygon points={STAR_PTS} fill={darkSocket ? '#2B2622' : TONE.emptyPip} stroke={darkSocket ? '#141110' : '#BEB6AA'} strokeWidth="4.5" strokeLinejoin="round" />
        <Polygon points="50,14 60,36 85,40 67,56 71,82 50,70 29,82 33,56 15,40 40,36" fill={darkSocket ? '#211D1A' : '#CFC7BC'} opacity={0.7} />
      </>
    )}
  </Svg>
);

const IMPACT_RAYS = [0, 60, 120, 180, 240, 300] as const;
type FleckKind = 'ribbon' | 'diamond' | 'spark';
type FleckTuple = readonly [dx: number, dy: number, color: string, size: number, rot: number, delay: number, kind: FleckKind, minStars: 1 | 2 | 3];

const VICTORY_FLECKS: readonly FleckTuple[] = [
  [-96, -48, COLORS.actionYellow, 10, -150, 0, 'ribbon', 1], [-52, -82, '#16AA98', 9, 125, 16, 'diamond', 1],
  [0, -96, '#FFFDF5', 11, 160, 8, 'spark', 1], [54, -80, '#F0483E', 10, -135, 14, 'ribbon', 1],
  [98, -46, '#F5B800', 9, 140, 20, 'diamond', 1], [24, -68, '#FFE84D', 10, -110, 10, 'spark', 1],
  [-118, -20, '#F0483E', 9, 115, 22, 'ribbon', 2], [120, -18, '#16AA98', 9, -120, 24, 'ribbon', 2],
  [-76, -74, '#FFFDF5', 10, -95, 12, 'spark', 2], [78, -72, COLORS.actionYellow, 10, 130, 18, 'spark', 2],
  [-132, -56, '#F5B800', 11, -175, 6, 'ribbon', 3], [134, -54, COLORS.actionYellow, 11, 170, 8, 'ribbon', 3],
  [-32, -98, '#F0483E', 9, 145, 26, 'diamond', 3], [36, -96, '#16AA98', 9, -155, 28, 'diamond', 3],
  [-104, -6, '#FFE84D', 9, 105, 30, 'spark', 3], [106, -6, '#FFFDF5', 9, -105, 32, 'spark', 3],
];

const ClimaxFleck: React.FC<{ spec: FleckTuple; landAt: number }> = ({ spec, landAt }) => {
  const [dx, dy, color, size, rot, , kind] = spec;
  const p = useSharedValue(0);
  const op = useSharedValue(0);

  useEffect(() => {
    p.value = withDelay(landAt, withTiming(1, { duration: 600, easing: EASE.enter }));
    op.value = withDelay(landAt, withSequence(withTiming(1, { duration: 32, easing: EASE.ui }), withDelay(310, withTiming(0, { duration: 260, easing: EASE.exitSoft }))));
    return () => cancelAll(p, op);
  }, [landAt, p, op]);

  const anim = useAnimatedStyle(() => {
    const t = p.value;
    const flutter = kind === 'ribbon' ? Math.sin(t * Math.PI * 2.5) * 6 : 0;
    return {
      opacity: op.value,
      transform: [{ translateX: dx * t + flutter }, { translateY: dy * t + t * t * 40 }, { rotate: `${rot * t}deg` }, { scale: 0.65 + (1 - t) * 0.5 }],
    };
  });

  if (kind === 'spark') {
    const d = size + 3;
    return (
      <Animated.View pointerEvents="none" style={[st.abs, anim]}>
        <Svg width={d} height={d} viewBox="0 0 24 24">
          <Path d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z" fill={color} stroke="#1A1715" strokeWidth="2.2" strokeLinejoin="round" />
        </Svg>
      </Animated.View>
    );
  }
  return (
    <Animated.View
      pointerEvents="none"
      style={[st.fleck, { width: kind === 'ribbon' ? size * 1.45 : size * 0.88, height: kind === 'ribbon' ? size * 0.56 : size * 0.88, backgroundColor: color, borderRadius: kind === 'ribbon' ? 3 : 2 }, anim]}
    />
  );
};

const starFlightFor = (colIndex: number, rowLen: number, orderIndex: number) => {
  const half = (Math.max(1, rowLen) - 1) / 2;
  const norm = half > 0 ? (colIndex - half) / half : 0;
  return { fromX: Math.round(norm * 84), fromY: Math.round(-96 + Math.abs(norm) * 16), fromRot: Math.round(norm === 0 ? 18 : norm * 32), restRot: 0, startScale: 1.82 + Math.min(4, orderIndex) * 0.05 };
};

const BigStar: React.FC<{
  index: number; colIndex: number; rowLen: number; filled: boolean; size: number; delay: number; big: boolean; reduced: boolean; darkSocket?: boolean;
}> = ({ index, colIndex, rowLen, filled, size, delay, big, reduced, darkSocket = true }) => {
  const flight = starFlightFor(colIndex, rowLen, index);
  const animate = filled && delay >= 0 && !reduced;
  const progress = useSharedValue(animate ? 0 : 1);
  const o = useSharedValue(animate ? 0 : 1);
  const socketOp = useSharedValue(filled && !animate ? 0 : 1);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const ring = useSharedValue(animate ? 0 : 1);

  useEffect(() => {
    if (!animate) {
      cancelAll(o, progress, socketOp, sx, sy, ring);
      o.value = 1; progress.value = 1; socketOp.value = filled ? 0 : 1; sx.value = 1; sy.value = 1; ring.value = 1;
      return () => cancelAll(o, progress, socketOp, sx, sy, ring);
    }
    const land = delay + STAR_FALL_MS;
    o.value = withDelay(delay, withTiming(1, { duration: 64, easing: EASE.ui }));
    progress.value = withDelay(delay, withTiming(1, { duration: STAR_FALL_MS, easing: EASE.impact }));
    socketOp.value = withDelay(land, withTiming(0, { duration: 16, easing: EASE.linear }));
    sx.value = withDelay(land, withSequence(withTiming(big ? 1.25 : SQUASH.squash.x, { duration: 16, easing: EASE.ui }), withDelay(SQUASH_HOLD_MS, withSpring(1, SPRING.playful))));
    sy.value = withDelay(land, withSequence(withTiming(big ? 0.76 : SQUASH.squash.y, { duration: 16, easing: EASE.ui }), withDelay(SQUASH_HOLD_MS, withSpring(1, SPRING.playful))));
    ring.value = withDelay(land, withTiming(1, { duration: MS.move + (big ? 60 : 0), easing: EASE.enter }));
    return () => cancelAll(o, progress, socketOp, sx, sy, ring);
  }, [animate, big, delay, filled, o, progress, socketOp, sx, sy, ring]);

  const starStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const sc = flight.startScale + (1 - flight.startScale) * t;
    return {
      opacity: o.value,
      transform: [
        { translateX: flight.fromX * (1 - t) },
        { translateY: flight.fromY * (1 - t) + Math.sin(Math.PI * t) * -22 },
        { rotate: `${flight.fromRot + (flight.restRot - flight.fromRot) * t}deg` },
        { scaleX: sc * sx.value },
        { scaleY: sc * sy.value },
      ],
    };
  });
  const socketStyle = useAnimatedStyle(() => ({ opacity: socketOp.value, transform: [{ rotate: `${flight.restRot}deg` }] }));
  const reach = big ? 2.15 : 1.72;
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value <= 0 || ring.value >= 1 ? 0 : 0.95 * (1 - ring.value), transform: [{ scale: 0.65 + ring.value * (reach - 0.65) }] }));
  const raysStyle = useAnimatedStyle(() => ({ opacity: ring.value <= 0 || ring.value >= 0.85 ? 0 : 1 - ring.value / 0.85, transform: [{ scale: 0.55 + ring.value * (big ? 1.15 : 0.85) }] }));

  const ringD = size * 0.94;
  return (
    <View testID={`results-star-${index}`} accessibilityState={{ selected: filled }} style={[st.visCenter, { width: size, height: size }]}>
      <Animated.View style={[StyleSheet.absoluteFillObject, bs.center, socketStyle]} pointerEvents="none">
        <TrophyStarSvg size={size} filled={false} darkSocket={darkSocket} />
      </Animated.View>
      {animate && (
        <>
          <Animated.View pointerEvents="none" style={[st.ring, { width: ringD, height: ringD, left: (size - ringD) / 2, top: (size - ringD) / 2, borderRadius: ringD / 2, borderWidth: big ? 4.5 : 3.5 }, ringStyle]} />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, bs.center, raysStyle]}>
            {IMPACT_RAYS.map(deg => (
              <View key={deg} style={[st.impactRay, { transform: [{ rotate: `${deg}deg` }, { translateY: -(size * 0.58) }], backgroundColor: big ? COLORS.actionYellow : '#FFE84D' }]} />
            ))}
          </Animated.View>
        </>
      )}
      {filled && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, bs.center, starStyle]}>
          <TrophyStarSvg size={size} filled darkSocket={darkSocket} />
        </Animated.View>
      )}
    </View>
  );
};

export const ResultStars: React.FC<{
  stars: number; savedStars?: number; size?: number; reduced: boolean; max?: number; darkSocket?: boolean; won?: boolean;
}> = ({ stars, savedStars = 0, size = 66, reduced, max = 3, darkSocket = true, won = false }) => {
  const displayMax = Math.max(1, Math.min(12, max));
  const filledCount = Math.max(0, Math.min(displayMax, stars));
  const seatedCount = Math.max(0, Math.min(filledCount, savedStars));
  const newlyStampedCount = Math.max(0, filledCount - seatedCount);
  const showBurst = newlyStampedCount > 0 && !reduced;
  const climaxAt = newlyStampedCount > 0 ? starLandMs(newlyStampedCount - 1) : 0;
  const activeFlecks = showBurst ? VICTORY_FLECKS.filter(f => f[7] <= Math.min(3, filledCount)) : [];
  const topCount = displayMax <= 5 ? displayMax : Math.ceil(displayMax / 2);
  const rows = displayMax <= 5
    ? [Array.from({ length: displayMax }, (_, i) => i)]
    : [Array.from({ length: topCount }, (_, i) => i), Array.from({ length: displayMax - topCount }, (_, i) => topCount + i)];
  const resolvedSize = displayMax > 5 ? Math.min(size, 32) : displayMax === 5 ? Math.min(size, 40) : displayMax === 4 ? Math.min(size, 44) : size;
  const rowGap = displayMax > 5 ? 8 : 10;

  if (won && filledCount === 0) {
    return (
      <View style={st.starsStage} testID="results-stars">
        <View style={st.clearOnlyPill}><Text style={st.clearOnlyPillText}>MAIN OBJECTIVE CLEARED ✓</Text></View>
      </View>
    );
  }

  return (
    <View style={st.starsStage} testID="results-stars">
      {showBurst && activeFlecks.length > 0 && (
        <View style={st.fleckOrigin} pointerEvents="none">
          {activeFlecks.map((f, idx) => <ClimaxFleck key={idx} spec={f} landAt={climaxAt + f[5]} />)}
        </View>
      )}
      <View style={[st.visCenter, { gap: 6 }]}>
        {rows.map((indices, rowIdx) => (
          <View key={rowIdx} style={[st.starsRow, { gap: rowGap }]}>
            {indices.map((i, colIdx) => {
              const isFilled = i < filledCount;
              const isNewlyStamped = isFilled && i >= seatedCount;
              return (
                <BigStar
                  key={i}
                  index={i}
                  colIndex={colIdx}
                  rowLen={indices.length}
                  filled={isFilled}
                  size={resolvedSize}
                  delay={isNewlyStamped ? starPopDelayMs(i - seatedCount) : -1}
                  big={isNewlyStamped && filledCount >= displayMax && i === filledCount - 1}
                  reduced={reduced}
                  darkSocket={darkSocket}
                />
              );
            })}
          </View>
        ))}
      </View>
      {stars > displayMax && (
        <View style={st.extraStarsBadge} testID="results-stars-overflow">
          <Text style={st.extraStarsBadgeText}>+{stars} ★ EARNED THIS RUN!</Text>
        </View>
      )}
    </View>
  );
};

const SUNBURST_RAYS = Array.from({ length: 14 }, (_, i) => {
  const step = 360 / 14;
  const a0 = ((i * step - 5.2) * Math.PI) / 180;
  const a1 = ((i * step + 5.2) * Math.PI) / 180;
  return { points: `260,112 ${260 + Math.cos(a0) * 340},${112 + Math.sin(a0) * 340} ${260 + Math.cos(a1) * 340},${112 + Math.sin(a1) * 340}`, fill: i % 2 === 0 ? '#FFE033' : '#F5B800' };
});

export const VictorySunburst: React.FC<{ stars: number; reduced: boolean }> = ({ stars, reduced }) => {
  const targetOp = stars >= 3 ? 0.30 : stars === 2 ? 0.21 : 0.15;
  const restHaloOp = stars >= 3 ? 0.44 : 0.28;
  const pulse = useSharedValue(reduced ? 1 : 0.88);
  const op = useSharedValue(reduced ? targetOp : 0.09);
  const haloScale = useSharedValue(reduced ? 1 : 0.78);
  const haloOp = useSharedValue(reduced ? restHaloOp : 0.14);
  const sheenX = useSharedValue(reduced ? 360 : -260);
  const sheenOp = useSharedValue(0);

  useEffect(() => {
    if (reduced || stars <= 0) {
      cancelAll(pulse, op, haloScale, haloOp, sheenX, sheenOp);
      if (reduced) { pulse.value = 1; op.value = targetOp; haloScale.value = 1; haloOp.value = restHaloOp; sheenX.value = 360; sheenOp.value = 0; }
      return () => cancelAll(pulse, op, haloScale, haloOp, sheenX, sheenOp);
    }
    const last = starLandMs(Math.min(5, stars) - 1);
    op.value = withDelay(last, withSequence(withTiming(stars >= 3 ? 0.38 : 0.26, { duration: MS.quick, easing: EASE.enter }), withTiming(targetOp, { duration: MS.panel, easing: EASE.ui })));
    pulse.value = withDelay(last, withSequence(withTiming(stars >= 3 ? 1.14 : 1.07, { duration: MS.quick, easing: EASE.enter }), withSpring(1, SPRING.settle)));
    haloScale.value = withDelay(last, withSequence(withTiming(stars >= 3 ? 1.22 : 1.12, { duration: MS.quick, easing: EASE.enter }), withSpring(1, SPRING.settle)));
    haloOp.value = withDelay(last, withSequence(withTiming(stars >= 3 ? 0.56 : 0.38, { duration: MS.quick, easing: EASE.enter }), withTiming(restHaloOp, { duration: MS.panel, easing: EASE.ui })));
    sheenX.value = -260; sheenOp.value = 0;
    sheenX.value = withDelay(last + 32, withTiming(300, { duration: MS.hero, easing: EASE.enterSoft }));
    sheenOp.value = withDelay(last + 32, withSequence(withTiming(stars >= 3 ? 0.32 : 0.22, { duration: 110, easing: EASE.ui }), withDelay(240, withTiming(0, { duration: 320, easing: EASE.exitSoft }))));
    return () => cancelAll(pulse, op, haloScale, haloOp, sheenX, sheenOp);
  }, [stars, reduced, targetOp, restHaloOp, pulse, op, haloScale, haloOp, sheenX, sheenOp]);

  const anim = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ scale: pulse.value }] }));
  const haloAnim = useAnimatedStyle(() => ({ opacity: haloOp.value, transform: [{ scale: haloScale.value }] }));
  const sheenAnim = useAnimatedStyle(() => ({ opacity: sheenOp.value, transform: [{ translateX: sheenX.value }, { rotate: '22deg' }] }));

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.sunburstWrap, anim]}>
        <Svg width={520} height={420} viewBox="0 0 520 420">
          {SUNBURST_RAYS.map((r, i) => <Polygon key={i} points={r.points} fill={r.fill} />)}
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[st.spotlightHaloWrap, haloAnim]}>
        <Svg width={240} height={240} viewBox="0 0 240 240">
          <Defs>
            <RadialGradient id="heroSpotlightBloom" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFF066" stopOpacity="0.95" />
              <Stop offset="48%" stopColor="#F5B800" stopOpacity="0.52" />
              <Stop offset="100%" stopColor="#F5B800" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="120" cy="120" r="118" fill="url(#heroSpotlightBloom)" />
        </Svg>
      </Animated.View>
      {!reduced && <Animated.View pointerEvents="none" style={[st.sheenBand, sheenAnim]} />}
    </>
  );
};

export const HeroSpotlightHop: React.FC<{
  active: boolean; reduced: boolean; tapTrigger?: number; stars?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode;
}> = ({ active, reduced, tapTrigger = 0, stars = 3, style, children }) => {
  const ty = useSharedValue(0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const ring = useSharedValue(0);
  const didInitialHopRef = useRef(false);
  const prevTapRef = useRef(tapTrigger);

  useEffect(() => {
    if (reduced) {
      cancelAll(ty, sx, sy, ring);
      ty.value = 0; sx.value = 1; sy.value = 1; ring.value = 0;
      didInitialHopRef.current = active; prevTapRef.current = tapTrigger;
      return () => cancelAll(ty, sx, sy, ring);
    }
    const isTapBounce = tapTrigger > prevTapRef.current;
    prevTapRef.current = tapTrigger;
    const isClimaxLaunch = active && !didInitialHopRef.current;
    if (active) didInitialHopRef.current = true;
    if (!isClimaxLaunch && !isTapBounce) return () => cancelAll(ty, sx, sy, ring);

    const leapY = stars >= 3 || isTapBounce ? -7 : -5;
    const hopSeq = (a: number, b: number, c: number, d: number, rest: number) =>
      withSequence(
        withTiming(a, { duration: 64, easing: EASE.anticipate }),
        withTiming(b, { duration: 144, easing: EASE.enter }),
        withTiming(c, { duration: 48, easing: EASE.drift }),
        withTiming(d, { duration: 112, easing: EASE.impact }),
        withSpring(rest, SPRING.playful),
      );
    ty.value = hopSeq(5, leapY, leapY - 0.5, 3, 0);
    sx.value = hopSeq(1.12, 0.92, 0.97, 1.08, 1);
    sy.value = hopSeq(0.88, 1.08, 1.03, 0.92, 1);
    ring.value = 0;
    ring.value = withDelay(64, withTiming(1, { duration: MS.move + 110, easing: EASE.enter }));
    return () => cancelAll(ty, sx, sy, ring);
  }, [active, reduced, tapTrigger, stars, ty, sx, sy, ring]);

  const bodyStyle = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }, { scaleX: sx.value }, { scaleY: sy.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value <= 0 || ring.value >= 1 ? 0 : 0.92 * (1 - ring.value), transform: [{ scale: 0.94 + ring.value * 0.62 }] }));
  const sparkBurstStyle = useAnimatedStyle(() => ({ opacity: ring.value <= 0 || ring.value >= 0.9 ? 0 : 1 - ring.value / 0.9, transform: [{ scale: 0.72 + ring.value * 0.58 }] }));

  return (
    <View style={[st.heroHopWrap, style]}>
      {!reduced && (
        <>
          <Animated.View pointerEvents="none" style={[st.heroHaloRing, ringStyle]} />
          <Animated.View pointerEvents="none" style={[st.heroSparkBurst, sparkBurstStyle]}>
            <Svg width={186} height={186} viewBox="0 0 186 186">
              <Path d="M22 36 L26 46 L36 50 L26 54 L22 64 L18 54 L8 50 L18 46 Z" fill="#FFE033" stroke="#1A1715" strokeWidth="1.8" />
              <Path d="M164 32 L167 41 L176 44 L167 47 L164 56 L161 47 L152 44 L161 41 Z" fill="#FFFDF5" stroke="#1A1715" strokeWidth="1.8" />
              <Path d="M18 118 L21 125 L28 128 L21 131 L18 138 L15 131 L8 128 L15 125 Z" fill="#16AA98" stroke="#1A1715" strokeWidth="1.6" />
              <Path d="M168 112 L171 119 L178 122 L171 125 L168 132 L165 125 L158 122 L165 119 Z" fill="#F5B800" stroke="#1A1715" strokeWidth="1.6" />
              <Circle cx="93" cy="12" r="4" fill="#FFE033" stroke="#1A1715" strokeWidth="1.6" />
            </Svg>
          </Animated.View>
        </>
      )}
      <Animated.View style={[st.visCenter, bodyStyle]}>{children}</Animated.View>
    </View>
  );
};

export const VictorySeal: React.FC<{ label: string; accent?: 'gold' | 'teal' | 'coral'; at: number; reduced: boolean }> = ({ label, accent = 'gold', at, reduced }) => {
  const s = useSharedValue(reduced ? 1 : 1.55);
  const o = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) { cancelAll(s, o); s.value = 1; o.value = 1; return () => cancelAll(s, o); }
    o.value = withDelay(at, withTiming(1, { duration: 48, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    s.value = withDelay(at, withSequence(withTiming(0.92, { duration: MS.feedback, easing: EASE.impact }), withSpring(1, SPRING.playful)));
    return () => cancelAll(s, o);
  }, [at, reduced, s, o]);

  const anim = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ rotate: '-4deg' }, { scale: s.value }] }));
  const bg = accent === 'teal' ? COLORS.logicTeal : accent === 'coral' ? COLORS.impactRed : COLORS.actionYellow;
  const fg = accent === 'gold' ? INK : COLORS.canvasWhite;

  return (
    <Animated.View style={[st.seal, { backgroundColor: bg }, anim]} testID="results-rank-seal">
      <Text style={[st.sealText, { color: fg }]} numberOfLines={1}>{label}</Text>
    </Animated.View>
  );
};

export const TickAt: React.FC<{ at: number; reduced: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }> = ({ at, reduced, style, children }) => {
  const s = useSharedValue(reduced ? 1 : 0.6);
  const o = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) { cancelAll(s, o); s.value = 1; o.value = 1; return () => cancelAll(s, o); }
    s.value = withDelay(at, withSpring(1, SPRING.lively));
    o.value = withDelay(at, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    return () => cancelAll(s, o);
  }, [at, reduced, s, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }] }));
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
};

export const GoldCoinSvg: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 32 32">
    <Circle cx="16" cy="16" r="14" fill="#F5B800" stroke="#1A1715" strokeWidth="2.8" />
    <Circle cx="16" cy="16" r="9.5" fill="#FFE033" stroke="#C27803" strokeWidth="1.6" />
    <Path d="M13 11.5 L19 11.5 M16 9 L16 23" stroke="#B45309" strokeWidth="2.2" strokeLinecap="round" />
    <Circle cx="11.5" cy="10.5" r="2.2" fill="#FFFDF5" opacity={0.9} />
  </Svg>
);

export const ScoreTilePop: React.FC<{ delayMs: number; reduced: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }> = ({ delayMs, reduced, style, children }) => {
  const sc = useSharedValue(reduced ? 1 : 0.88);
  const op = useSharedValue(reduced ? 1 : 0.35);
  useEffect(() => {
    if (reduced) { sc.value = 1; op.value = 1; return; }
    op.value = withDelay(delayMs, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    sc.value = withDelay(delayMs, withSpring(1, SPRING.lively));
    return () => cancelAll(sc, op);
  }, [delayMs, reduced, sc, op]);
  const anim = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ scale: sc.value }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
};

export const TurnOver: React.FC<{ shown: boolean; delay: number; reduced: boolean; style?: StyleProp<ViewStyle>; testID?: string; face: (shown: boolean) => React.ReactNode }> = ({ shown, delay, reduced, style, testID, face }) => {
  const [side, setSide] = useState(shown);
  const wasReducedRef = useRef(reduced);
  const turn = useSharedValue(1);
  const o = useSharedValue(1);
  useEffect(() => {
    if (reduced && !wasReducedRef.current) {
      wasReducedRef.current = true;
      cancelAll(turn, o);
      turn.value = 1; o.value = 1;
      if (side !== shown) setSide(shown);
      return;
    }
    wasReducedRef.current = reduced;
    if (shown === side) return;
    const keep = STAYS.reduceMotion;
    if (reduced) {
      o.value = withDelay(delay, withSequence(keep, withTiming(0, { duration: MS.feedback, easing: EASE.ui, ...STAYS }, f => { if (f) runOnJS(setSide)(shown); }), withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS })), keep);
      return () => cancelAll(turn, o);
    }
    turn.value = withDelay(delay, withSequence(withTiming(0, { duration: ROW_TURN_MS, easing: EASE.impact }, f => { if (f) runOnJS(setSide)(shown); }), withDelay(16, withSpring(1, SPRING.lively))));
    return () => cancelAll(turn, o);
  }, [shown, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAll(turn, o), [turn, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scaleX: turn.value }] }));
  return <Animated.View testID={testID} style={[style, a]}>{face(side)}</Animated.View>;
};

const st = StyleSheet.create({
  visCenter: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  abs: { position: 'absolute' },
  starsStage: { alignItems: 'center', justifyContent: 'center', paddingTop: 5, paddingBottom: 2, overflow: 'visible' },
  starsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, overflow: 'visible' },
  ring: { position: 'absolute', borderColor: COLORS.actionYellow },
  impactRay: { position: 'absolute', width: 4, height: 12, borderRadius: 2, borderWidth: 1, borderColor: '#1A1715' },
  fleckOrigin: { position: 'absolute', top: '45%', left: '50%', width: 0, height: 0, alignItems: 'center', justifyContent: 'center' },
  fleck: { position: 'absolute', borderWidth: 1.2, borderColor: '#1A1715' },
  sunburstWrap: { position: 'absolute', top: -18, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  spotlightHaloWrap: { position: 'absolute', top: -22, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  sheenBand: { position: 'absolute', top: -40, bottom: -40, width: 68, backgroundColor: '#FFF5B8', alignSelf: 'center' },
  heroHopWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  heroHaloRing: { position: 'absolute', width: 124, height: 124, borderRadius: 62, borderWidth: 3.5, borderColor: '#FFE033' },
  heroSparkBurst: { position: 'absolute', width: 186, height: 186, alignItems: 'center', justifyContent: 'center' },
  seal: { borderWidth: 2, borderBottomWidth: 3.5, borderColor: INK, borderRadius: 6, paddingHorizontal: 9, paddingVertical: 3 },
  sealText: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2, textTransform: 'uppercase' },
  clearOnlyPill: { backgroundColor: 'rgba(22, 170, 152, 0.22)', borderWidth: 1.5, borderColor: '#5EEAD4', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  clearOnlyPillText: { fontSize: 12, fontWeight: '900', letterSpacing: 0.9, color: '#CCFBF1' },
  extraStarsBadge: { marginTop: 6, backgroundColor: '#FFE033', borderWidth: 1.5, borderColor: INK, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 3 },
  extraStarsBadgeText: { fontSize: 11.5, fontWeight: '900', letterSpacing: 0.6, color: INK },
});
