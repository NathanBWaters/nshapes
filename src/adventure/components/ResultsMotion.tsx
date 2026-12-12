/**
 * The results screen's choreography (motion review: docs/motion/reviews/results-payout.md).
 *
 * Angry Birds–inspired giant trophy stars + ceremonial Victory Card:
 *   1. The card arrives whole into place (`ResultsCard`).
 *   2. Each earned giant beveled SVG star swoops across the screen on an arc from
 *      off-axis (`fromX`, `fromY`, huge starting scale) and SLAMS into its carved
 *      trophy socket on `starLandMs(i)` (`EASE.impact`), hiding the empty hollow,
 *      physically thumping the entire card downward (`+4 / +6.5 / +9.5 px`), squashing
 *      for 2 frames, rebounding on `SPRING.playful`, and bursting crisp ink/gold
 *      impact rays + a golden shockwave ring. Star 3 triggers the golden crest
 *      flare and celebratory confetti flecks.
 *   3. Each goal's ✓ springs in 64 ms behind its star, followed by the earned
 *      Victory Rank Seal stamp (`VictorySeal`).
 *   4. After unlock reveals close, each revealed reward row turns over (`TurnOver`),
 *      then the coin total counts up tick for tick with `coinRoll` and the fighter
 *      cheers on the closing bell.
 *
 * Pure GPU `transform` and `opacity`; zero infinite loops (battery-friendly).
 * Under Reduced Motion every piece renders crisply finished on frame 0.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  runOnJS,
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { Svg, Path, Polygon, Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { COLORS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { EASE, exitMs, MS, SCALE, SPRING, SQUASH, STAGGER, staggerDelay, STAYS } from '@/utils/motion';
import { CoinPill, INK, STAR_FALL_MS, starLandMs, starPopDelayMs, TONE } from './ui';

/** The band's coinRoll cue rings this many ticks, 45 ms apart, then a bell (src/audio/band.ts). */
export const COIN_TICK_MS = 45;
export const coinRollTicks = (amount: number): number => Math.max(3, Math.min(24, amount));
/** The coinRoll cue's size for a payout: a bigger payout rolls longer, 16 ticks (0.7 s) at most */
export const coinRollAmount = (coins: number): number => Math.min(16, 4 + Math.round(coins / 25));
/** A breath between the last star's hit and the coins starting to count */
export const COIN_BREATH_MS = 300;
/** When the coin count starts on a result with `stars` stars (no reveal in between) */
export const coinStartMs = (stars: number): number => (stars > 0 ? starLandMs(stars - 1) : 0) + COIN_BREATH_MS;
/** When the goal rows that did not earn a star show their ✗: after the last hit */
export const missesShownMs = (stars: number): number => (stars > 0 ? starLandMs(stars - 1) + 160 : 160);
/** When the performance rank seal stamps into the Victory Header */
export const sealLandMs = (stars: number): number => (stars > 0 ? starLandMs(stars - 1) + 140 : 280);
/** The unlock reveal's way out (UnlockReveal.tsx): the dark screen goes in this long, then the results take over */
export const REVEAL_EXIT_MS = exitMs(MS.panel);
/** One unlocked row turning over on the results, edge-on and back (the reveal's own turn, smaller) */
const ROW_TURN_MS = MS.feedback;
/** When unlocked row `k` of `n` turns over, after the reveal has gone */
export const rowTurnMs = (k: number, n: number): number => staggerDelay(k, n, STAGGER.item);
/**
 * After the last unlock reveal closes: the payout (or, with no coins, the fighter's cheer) starts once the
 * unlocked rows in sight have turned over, with a breath; 450 ms when there are no rows.
 */
export const revealPayoutMs = (rows: number): number => {
  if (rows <= 0) return 450;
  // Waits for the rows a phone shows under the payout (two), not for the ones below the fold
  const seen = Math.min(rows, 2);
  return rowTurnMs(seen - 1, rows) + 2 * ROW_TURN_MS + 120;
};
/** The fighter's cheer starts this long after the last star hits (after the ring has gone out) */
export const FIGHTER_CHEER_LAG_MS = 200;
/** A ✓ lands just behind its star: the star is the hero, the tick is its echo */
export const TICK_LAG_MS = 64;

/** How long a landed star stays squashed before it springs back (2 frames) */
const SQUASH_HOLD_MS = 32;

/**
 * The results card rises into place, then physically THUMPS downward on each giant
 * star stamp (`stampStars` = 1..3), escalating in weight (+4 → +6.5 → +9.5 px) so every
 * star carries tactile Angry Birds stamp impact.
 */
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
      cancelAnimation(y);
      cancelAnimation(thumpY);
      cancelAnimation(thumpScale);
      cancelAnimation(o);
      y.value = 0;
      thumpY.value = 0;
      thumpScale.value = 1;
      o.value = 1;
      return () => {
        cancelAnimation(y);
        cancelAnimation(thumpY);
        cancelAnimation(thumpScale);
        cancelAnimation(o);
      };
    }
    y.value = withTiming(0, { duration: MS.panel, easing: EASE.enterSoft });
    o.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });

    const count = Math.max(0, Math.min(5, stampStars));
    if (count > 0) {
      // Build one clean sequential timeline of physical thumps on each star's exact landing frame
      const amps = [3.5, 5, 6.5, 8, 9.5];
      const scales = [0.997, 0.995, 0.993, 0.99, 0.987];
      const ySteps: number[] = [];
      const sSteps: number[] = [];
      let cursor = 0;
      for (let i = 0; i < count; i++) {
        const hitAt = starLandMs(i);
        const wait = Math.max(0, hitAt - cursor);
        ySteps.push(
          withDelay(wait, withTiming(amps[i], { duration: 24, easing: EASE.ui })),
          withDelay(24, withSpring(0, SPRING.snappy))
        );
        sSteps.push(
          withDelay(wait, withTiming(scales[i], { duration: 24, easing: EASE.ui })),
          withDelay(24, withSpring(1, SPRING.snappy))
        );
        // Each thump takes ~190 ms to settle well before the next 340 ms star lands
        cursor = hitAt + 190;
      }
      thumpY.value = ySteps.length === 2 ? withSequence(ySteps[0], ySteps[1]) : withSequence(...ySteps);
      thumpScale.value = sSteps.length === 2 ? withSequence(sSteps[0], sSteps[1]) : withSequence(...sSteps);
    }
    return () => {
      cancelAnimation(y);
      cancelAnimation(thumpY);
      cancelAnimation(thumpScale);
      cancelAnimation(o);
    };
  }, [reduced, stampStars, y, thumpY, thumpScale, o]);

  const a = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value + thumpY.value }, { scale: thumpScale.value }],
  }));
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
};

/** Fades in at `at` ms, in place (a caption that belongs to something that just landed). */
export const FadeAt: React.FC<{ at: number; reduced: boolean; children: React.ReactNode }> = ({ at, reduced, children }) => {
  const o = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      cancelAnimation(o);
      o.value = 1;
      return () => cancelAnimation(o);
    }
    o.value = withDelay(at, withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    return () => cancelAnimation(o);
  }, [at, reduced, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={a}>{children}</Animated.View>;
};

/**
 * Custom layered vector SVG beveled Trophy Star: thick dark-ink outline, sunlit
 * top-left gold facet, warm gold body, rich deep amber lower bevel, and specular
 * highlight — razor-sharp at every slam scale (never blurry scaled-up text).
 */
const STAR_PTS = '50,5 63.5,33.5 95,37.8 72,59.5 77.8,91 50,75.8 22.2,91 28,59.5 5,37.8 36.5,33.5';

export const TrophyStarSvg: React.FC<{ size: number; filled: boolean; darkSocket?: boolean }> = ({ size, filled, darkSocket = true }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    {filled ? (
      <>
        {/* Base warm gold star with thick comic ink outline */}
        <Polygon points={STAR_PTS} fill="#F5B800" stroke="#1A1715" strokeWidth="5.5" strokeLinejoin="round" />
        {/* Sunlit upper-left bevel facet */}
        <Polygon points="50,9 50,52 29,59 9,39 38,35" fill="#FFF066" />
        <Polygon points="50,9 62,35 91,39 50,52" fill="#FFE033" />
        {/* Deep rich amber lower-right bevel */}
        <Polygon points="50,52 91,39 70,59 75,88 50,73" fill="#D48400" />
        <Polygon points="50,52 50,73 25,88 30,59" fill="#E39A00" />
        {/* Crisp comic specular glint */}
        <Path d="M46 21 L41 34 L28 38" stroke="#FFFDF5" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.92} />
        <Circle cx="36" cy="45" r="2.6" fill="#FFFDF5" opacity={0.88} />
      </>
    ) : (
      <>
        {/* Engraved recessed trophy socket */}
        <Polygon
          points={STAR_PTS}
          fill={darkSocket ? '#2B2622' : TONE.emptyPip}
          stroke={darkSocket ? '#141110' : '#BEB6AA'}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <Polygon
          points="50,14 60,36 85,40 67,56 71,82 50,70 29,82 33,56 15,40 40,36"
          fill={darkSocket ? '#211D1A' : '#CFC7BC'}
          opacity={0.7}
        />
      </>
    )}
  </Svg>
);

/** Deterministic radial impact rays shooting out on a star's stamp frame */
const IMPACT_RAYS = [0, 60, 120, 180, 240, 300] as const;

/**
 * Celebratory tactile paper-cutout ribbons, diamonds & anidoodle star sparks
 * erupting on every Adventure victory, scaled across 1★ (6), 2★ (10), and 3★ (16).
 */
interface VictoryFleckSpec {
  dx: number;
  dy: number;
  color: string;
  size: number;
  rot: number;
  delay: number;
  kind: 'ribbon' | 'diamond' | 'spark';
  minStars: 1 | 2 | 3;
}

const VICTORY_FLECKS: readonly VictoryFleckSpec[] = [
  // 1★ core celebratory burst (6 tactile pieces)
  { dx: -96, dy: -48, color: COLORS.actionYellow, size: 10, rot: -150, delay: 0, kind: 'ribbon', minStars: 1 },
  { dx: -52, dy: -82, color: '#16AA98', size: 9, rot: 125, delay: 16, kind: 'diamond', minStars: 1 },
  { dx: 0, dy: -96, color: '#FFFDF5', size: 11, rot: 160, delay: 8, kind: 'spark', minStars: 1 },
  { dx: 54, dy: -80, color: '#F0483E', size: 10, rot: -135, delay: 14, kind: 'ribbon', minStars: 1 },
  { dx: 98, dy: -46, color: '#F5B800', size: 9, rot: 140, delay: 20, kind: 'diamond', minStars: 1 },
  { dx: 24, dy: -68, color: '#FFE84D', size: 10, rot: -110, delay: 10, kind: 'spark', minStars: 1 },
  // 2★ expanded burst (+4 pieces = 10)
  { dx: -118, dy: -20, color: '#F0483E', size: 9, rot: 115, delay: 22, kind: 'ribbon', minStars: 2 },
  { dx: 120, dy: -18, color: '#16AA98', size: 9, rot: -120, delay: 24, kind: 'ribbon', minStars: 2 },
  { dx: -76, dy: -74, color: '#FFFDF5', size: 10, rot: -95, delay: 12, kind: 'spark', minStars: 2 },
  { dx: 78, dy: -72, color: COLORS.actionYellow, size: 10, rot: 130, delay: 18, kind: 'spark', minStars: 2 },
  // 3★ grand climax confetti shower (+6 pieces = 16)
  { dx: -132, dy: -56, color: '#F5B800', size: 11, rot: -175, delay: 6, kind: 'ribbon', minStars: 3 },
  { dx: 134, dy: -54, color: COLORS.actionYellow, size: 11, rot: 170, delay: 8, kind: 'ribbon', minStars: 3 },
  { dx: -32, dy: -98, color: '#F0483E', size: 9, rot: 145, delay: 26, kind: 'diamond', minStars: 3 },
  { dx: 36, dy: -96, color: '#16AA98', size: 9, rot: -155, delay: 28, kind: 'diamond', minStars: 3 },
  { dx: -104, dy: -6, color: '#FFE84D', size: 9, rot: 105, delay: 30, kind: 'spark', minStars: 3 },
  { dx: 106, dy: -6, color: '#FFFDF5', size: 9, rot: -105, delay: 32, kind: 'spark', minStars: 3 },
] as const;

const ClimaxFleck: React.FC<{
  spec: VictoryFleckSpec;
  landAt: number;
}> = ({ spec, landAt }) => {
  const { dx, dy, color, size, rot, kind } = spec;
  const p = useSharedValue(0);
  const op = useSharedValue(0);

  useEffect(() => {
    p.value = withDelay(landAt, withTiming(1, { duration: 600, easing: EASE.enter }));
    op.value = withDelay(
      landAt,
      withSequence(
        withTiming(1, { duration: 32, easing: EASE.ui }),
        withDelay(310, withTiming(0, { duration: 260, easing: EASE.exitSoft }))
      )
    );
    return () => {
      cancelAnimation(p);
      cancelAnimation(op);
    };
  }, [landAt, p, op]);

  const anim = useAnimatedStyle(() => {
    const t = p.value;
    // Parabolic gravity lift & settle arc with gentle horizontal paper flutter
    const gravity = t * t * 40;
    const flutter = kind === 'ribbon' ? Math.sin(t * Math.PI * 2.5) * 6 : 0;
    return {
      opacity: op.value,
      transform: [
        { translateX: dx * t + flutter },
        { translateY: dy * t + gravity },
        { rotate: `${rot * t}deg` },
        { scale: 0.65 + (1 - t) * 0.5 },
      ],
    };
  });

  if (kind === 'spark') {
    const d = size + 3;
    return (
      <Animated.View pointerEvents="none" style={[st.fleckSpark, anim]}>
        <Svg width={d} height={d} viewBox="0 0 24 24">
          <Path
            d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"
            fill={color}
            stroke="#1A1715"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    );
  }

  const width = kind === 'ribbon' ? size * 1.45 : size * 0.88;
  const height = kind === 'ribbon' ? size * 0.56 : size * 0.88;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        st.fleck,
        {
          width,
          height,
          backgroundColor: color,
          borderRadius: kind === 'ribbon' ? 3 : 2,
        },
        anim,
      ]}
    />
  );
};

interface StarFlight {
  fromX: number;
  fromY: number;
  fromRot: number;
  restRot: number;
  startScale: number;
}

/**
 * Symmetric flight-in arc for any star index within a level row of `rowLen` stars.
 * Every star rests completely upright (`restRot: 0`) at identical vertical height so
 * 1–12★ rows read cleanly without the old 3-star middle-arch lift.
 */
const starFlightFor = (colIndex: number, rowLen: number, orderIndex: number): StarFlight => {
  const half = (Math.max(1, rowLen) - 1) / 2;
  const norm = half > 0 ? (colIndex - half) / half : 0; // -1 (leftmost) .. 0 .. +1 (rightmost)
  return {
    fromX: Math.round(norm * 84),
    fromY: Math.round(-96 + Math.abs(norm) * 16),
    fromRot: Math.round(norm === 0 ? 18 : norm * 32),
    restRot: 0,
    startScale: 1.82 + Math.min(4, orderIndex) * 0.05,
  };
};

/**
 * One giant Angry Birds–style trophy star.
 * Sweeps across the screen along a symmetric arc at huge scale, SLAMS into its
 * carved pedestal socket on `delay + STAR_FALL_MS`, hides the empty hollow,
 * squashes for 2 frames, rebounds on `SPRING.playful`, and fires a crisp golden
 * shockwave ring + radial ink impact ticks.
 */
const BigStar: React.FC<{
  index: number;
  colIndex: number;
  rowLen: number;
  filled: boolean;
  size: number;
  delay: number;
  big: boolean;
  reduced: boolean;
  darkSocket?: boolean;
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
      cancelAnimation(o);
      cancelAnimation(progress);
      cancelAnimation(socketOp);
      cancelAnimation(sx);
      cancelAnimation(sy);
      cancelAnimation(ring);
      o.value = 1;
      progress.value = 1;
      socketOp.value = filled ? 0 : 1;
      sx.value = 1;
      sy.value = 1;
      ring.value = 1;
      return () => {
        cancelAnimation(o);
        cancelAnimation(progress);
        cancelAnimation(socketOp);
        cancelAnimation(sx);
        cancelAnimation(sy);
        cancelAnimation(ring);
      };
    }
    const land = delay + STAR_FALL_MS;
    o.value = withDelay(delay, withTiming(1, { duration: 64, easing: EASE.ui }));
    progress.value = withDelay(delay, withTiming(1, { duration: STAR_FALL_MS, easing: EASE.impact }));
    // Hide the empty grey/dark socket on the exact stamp frame so no tip peeks out during squash
    socketOp.value = withDelay(land, withTiming(0, { duration: 16, easing: EASE.linear }));
    // Heavy stamp squash held 2 frames, then lively playful rebound
    const sqX = big ? 1.25 : SQUASH.squash.x;
    const sqY = big ? 0.76 : SQUASH.squash.y;
    sx.value = withDelay(
      land,
      withSequence(
        withTiming(sqX, { duration: 16, easing: EASE.ui }),
        withDelay(SQUASH_HOLD_MS, withSpring(1, SPRING.playful))
      )
    );
    sy.value = withDelay(
      land,
      withSequence(
        withTiming(sqY, { duration: 16, easing: EASE.ui }),
        withDelay(SQUASH_HOLD_MS, withSpring(1, SPRING.playful))
      )
    );
    ring.value = withDelay(land, withTiming(1, { duration: MS.move + (big ? 60 : 0), easing: EASE.enter }));
    return () => {
      cancelAnimation(o);
      cancelAnimation(progress);
      cancelAnimation(socketOp);
      cancelAnimation(sx);
      cancelAnimation(sy);
      cancelAnimation(ring);
    };
  }, [animate, big, delay, filled, o, progress, socketOp, sx, sy, ring]);

  const starStyle = useAnimatedStyle(() => {
    const t = progress.value;
    // Slight parabolic lift mid-flight so the star arcs rather than travelling a flat straight line
    const arcLift = Math.sin(Math.PI * t) * -22;
    const tx = flight.fromX * (1 - t);
    const ty = flight.fromY * (1 - t) + arcLift;
    const sc = flight.startScale + (1 - flight.startScale) * t;
    const rot = flight.fromRot + (flight.restRot - flight.fromRot) * t;
    return {
      opacity: o.value,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rot}deg` },
        { scaleX: sc * sx.value },
        { scaleY: sc * sy.value },
      ],
    };
  });

  const socketStyle = useAnimatedStyle(() => ({
    opacity: socketOp.value,
    transform: [{ rotate: `${flight.restRot}deg` }],
  }));

  const reach = big ? 2.15 : 1.72;
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value <= 0 || ring.value >= 1 ? 0 : 0.95 * (1 - ring.value),
    transform: [{ scale: 0.65 + ring.value * (reach - 0.65) }],
  }));

  const raysStyle = useAnimatedStyle(() => ({
    opacity: ring.value <= 0 || ring.value >= 0.85 ? 0 : (1 - ring.value / 0.85),
    transform: [{ scale: 0.55 + ring.value * (big ? 1.15 : 0.85) }],
  }));

  const ringD = size * 0.94;
  return (
    <View
      testID={`results-star-${index}`}
      accessibilityState={{ selected: filled }}
      style={[st.starSlot, { width: size, height: size }]}
    >
      {/* Carved empty trophy socket (hidden cleanly the frame the earned star stamps home) */}
      <Animated.View style={[StyleSheet.absoluteFillObject, st.center, socketStyle]} pointerEvents="none">
        <TrophyStarSvg size={size} filled={false} darkSocket={darkSocket} />
      </Animated.View>

      {/* Gold shockwave ring + radial impact ticks on landing */}
      {animate && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              st.ring,
              {
                width: ringD,
                height: ringD,
                left: (size - ringD) / 2,
                top: (size - ringD) / 2,
                borderRadius: ringD / 2,
                borderWidth: big ? 4.5 : 3.5,
              },
              ringStyle,
            ]}
          />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, st.center, raysStyle]}>
            {IMPACT_RAYS.map(deg => (
              <View
                key={deg}
                style={[
                  st.impactRay,
                  {
                    transform: [{ rotate: `${deg}deg` }, { translateY: -(size * 0.58) }],
                    backgroundColor: big ? COLORS.actionYellow : '#FFE84D',
                  },
                ]}
              />
            ))}
          </Animated.View>
        </>
      )}

      {/* Earned giant beveled gold star */}
      {filled && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, st.center, starStyle]}>
          <TrophyStarSvg size={size} filled darkSocket={darkSocket} />
        </Animated.View>
      )}
    </View>
  );
};

/**
 * Uniform-height Trophy Star row (1–12★ across 1 or 2 balanced rows).
 * Every star shares the exact same height and vertical alignment; previously saved
 * stars sit already seated in their sockets while newly earned stars fly in and
 * stamp home sequentially, popping celebratory geometric flecks on the climax.
 */
export const ResultStars: React.FC<{
  stars: number;
  /** Previously banked stars on this stage (seated immediately; only stars >= savedStars slam in). */
  savedStars?: number;
  size?: number;
  reduced: boolean;
  max?: number;
  darkSocket?: boolean;
  /** True when the stage's Main Objective was cleared (shows a celebratory Clear badge even on 0★ runs). */
  won?: boolean;
}> = ({ stars, savedStars = 0, size = 66, reduced, max = 3, darkSocket = true, won = false }) => {
  const displayMax = Math.max(1, Math.min(12, max));
  const filledCount = Math.max(0, Math.min(displayMax, stars));
  const seatedCount = Math.max(0, Math.min(filledCount, savedStars));
  const newlyStampedCount = Math.max(0, filledCount - seatedCount);
  const showBurst = newlyStampedCount > 0 && !reduced;
  const climaxAt = newlyStampedCount > 0 ? starLandMs(newlyStampedCount - 1) : 0;
  const activeFlecks = showBurst
    ? VICTORY_FLECKS.filter(f => f.minStars <= Math.min(3, filledCount))
    : [];
  const rows: number[][] =
    displayMax <= 5
      ? [Array.from({ length: displayMax }, (_, i) => i)]
      : (() => {
          const topCount = Math.ceil(displayMax / 2);
          return [
            Array.from({ length: topCount }, (_, i) => i),
            Array.from({ length: displayMax - topCount }, (_, i) => topCount + i),
          ];
        })();
  const resolvedSize =
    displayMax > 5
      ? Math.min(size, 32)
      : displayMax === 5
        ? Math.min(size, 40)
        : displayMax === 4
          ? Math.min(size, 44)
          : size;
  const rowGap = displayMax > 5 ? 8 : 10;

  if (won && filledCount === 0) {
    return (
      <View style={st.starsStage} testID="results-stars">
        <View style={st.clearOnlyPill}>
          <Text style={st.clearOnlyPillText}>MAIN OBJECTIVE CLEARED ✓</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={st.starsStage} testID="results-stars">
      {/* Tactile papercraft confetti ribbons & anidoodle star burst scaled across earned stars */}
      {showBurst && activeFlecks.length > 0 && (
        <View style={st.fleckOrigin} pointerEvents="none">
          {activeFlecks.map((f, idx) => (
            <ClimaxFleck key={idx} spec={f} landAt={climaxAt + f.delay} />
          ))}
        </View>
      )}

      <View style={st.starsRowsWrap}>
        {rows.map((indices, rowIdx) => (
          <View key={rowIdx} style={[st.starsRow, { gap: rowGap }]}>
            {indices.map((i, colIdx) => {
              const isFilled = i < filledCount;
              const isNewlyStamped = isFilled && i >= seatedCount;
              const stampOrder = i - seatedCount;
              return (
                <BigStar
                  key={i}
                  index={i}
                  colIndex={colIdx}
                  rowLen={indices.length}
                  filled={isFilled}
                  size={resolvedSize}
                  delay={isNewlyStamped ? starPopDelayMs(stampOrder) : -1}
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

/**
 * Ceremonial full-bleed golden sunburst + spotlight halo bloom + one-shot specular
 * sheen sweep behind the Victory Spotlight stage.
 * Zero infinite loops (battery-safe); blooms crisply on the final star stamp and
 * renders warm and settled on frame 0 under Reduced Motion.
 */
export const VictorySunburst: React.FC<{ stars: number; reduced: boolean }> = ({ stars, reduced }) => {
  const targetOp = stars >= 3 ? 0.30 : stars === 2 ? 0.21 : 0.15;
  const pulse = useSharedValue(reduced ? 1 : 0.88);
  const op = useSharedValue(reduced ? targetOp : 0.09);
  const haloScale = useSharedValue(reduced ? 1 : 0.78);
  const haloOp = useSharedValue(reduced ? (stars >= 3 ? 0.44 : 0.28) : 0.14);
  const sheenX = useSharedValue(reduced ? 360 : -260);
  const sheenOp = useSharedValue(0);

  useEffect(() => {
    if (reduced || stars <= 0) {
      cancelAnimation(pulse);
      cancelAnimation(op);
      cancelAnimation(haloScale);
      cancelAnimation(haloOp);
      cancelAnimation(sheenX);
      cancelAnimation(sheenOp);
      if (reduced) {
        pulse.value = 1;
        op.value = targetOp;
        haloScale.value = 1;
        haloOp.value = stars >= 3 ? 0.44 : 0.28;
        sheenX.value = 360;
        sheenOp.value = 0;
      }
      return () => {
        cancelAnimation(pulse);
        cancelAnimation(op);
        cancelAnimation(haloScale);
        cancelAnimation(haloOp);
        cancelAnimation(sheenX);
        cancelAnimation(sheenOp);
      };
    }
    const last = starLandMs(Math.min(5, stars) - 1);
    op.value = withDelay(
      last,
      withSequence(
        withTiming(stars >= 3 ? 0.38 : 0.26, { duration: MS.quick, easing: EASE.enter }),
        withTiming(targetOp, { duration: MS.panel, easing: EASE.ui })
      )
    );
    pulse.value = withDelay(
      last,
      withSequence(
        withTiming(stars >= 3 ? 1.14 : 1.07, { duration: MS.quick, easing: EASE.enter }),
        withSpring(1, SPRING.settle)
      )
    );
    haloScale.value = withDelay(
      last,
      withSequence(
        withTiming(stars >= 3 ? 1.22 : 1.12, { duration: MS.quick, easing: EASE.enter }),
        withSpring(1, SPRING.settle)
      )
    );
    haloOp.value = withDelay(
      last,
      withSequence(
        withTiming(stars >= 3 ? 0.56 : 0.38, { duration: MS.quick, easing: EASE.enter }),
        withTiming(stars >= 3 ? 0.44 : 0.28, { duration: MS.panel, easing: EASE.ui })
      )
    );
    // One-shot specular sheen sweep across the victory stage on the climax frame
    sheenX.value = -260;
    sheenOp.value = 0;
    sheenX.value = withDelay(
      last + 32,
      withTiming(300, { duration: MS.hero, easing: EASE.enterSoft })
    );
    sheenOp.value = withDelay(
      last + 32,
      withSequence(
        withTiming(stars >= 3 ? 0.32 : 0.22, { duration: 110, easing: EASE.ui }),
        withDelay(240, withTiming(0, { duration: 320, easing: EASE.exitSoft }))
      )
    );
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(op);
      cancelAnimation(haloScale);
      cancelAnimation(haloOp);
      cancelAnimation(sheenX);
      cancelAnimation(sheenOp);
    };
  }, [stars, reduced, targetOp, pulse, op, haloScale, haloOp, sheenX, sheenOp]);

  const anim = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ scale: pulse.value }],
  }));

  const haloAnim = useAnimatedStyle(() => ({
    opacity: haloOp.value,
    transform: [{ scale: haloScale.value }],
  }));

  const sheenAnim = useAnimatedStyle(() => ({
    opacity: sheenOp.value,
    transform: [{ translateX: sheenX.value }, { rotate: '22deg' }],
  }));

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.sunburstWrap, anim]}>
        <Svg width={520} height={420} viewBox="0 0 520 420">
          {Array.from({ length: 14 }).map((_, i) => {
            const step = 360 / 14;
            const a0 = ((i * step - 5.2) * Math.PI) / 180;
            const a1 = ((i * step + 5.2) * Math.PI) / 180;
            const cx = 260;
            const cy = 112;
            const r = 340;
            const x1 = cx + Math.cos(a0) * r;
            const y1 = cy + Math.sin(a0) * r;
            const x2 = cx + Math.cos(a1) * r;
            const y2 = cy + Math.sin(a1) * r;
            return (
              <Polygon
                key={i}
                points={`${cx},${cy} ${x1},${y1} ${x2},${y2}`}
                fill={i % 2 === 0 ? '#FFE033' : '#F5B800'}
              />
            );
          })}
        </Svg>
      </Animated.View>
      {/* Golden spotlight halo bloom centered behind the Hero Medallion */}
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
      {/* Crisp one-shot diagonal specular sheen sweep on climax */}
      {!reduced && <Animated.View pointerEvents="none" style={[st.sheenBand, sheenAnim]} />}
    </>
  );
};

/**
 * Disney anticipation hop + golden halo shockwave for the victorious Hero Spotlight:
 *   crouch squash (64 ms) → leap stretch (144 ms) → apex hang (48 ms) →
 *   cushioned impact squash → playful spring settle.
 * Fires once when `active` flips true (climax beat) and replays on every post-settle
 * hero tap (`tapTrigger`). Pure GPU transform/opacity; frame-0 settled under `reduced`.
 */
export const HeroSpotlightHop: React.FC<{
  active: boolean;
  reduced: boolean;
  tapTrigger?: number;
  stars?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ active, reduced, tapTrigger = 0, stars = 3, style, children }) => {
  const ty = useSharedValue(0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const ring = useSharedValue(0);
  const didInitialHopRef = useRef(false);
  const prevTapRef = useRef(tapTrigger);

  useEffect(() => {
    if (reduced) {
      cancelAnimation(ty);
      cancelAnimation(sx);
      cancelAnimation(sy);
      cancelAnimation(ring);
      ty.value = 0;
      sx.value = 1;
      sy.value = 1;
      ring.value = 0;
      didInitialHopRef.current = active;
      prevTapRef.current = tapTrigger;
      return () => {
        cancelAnimation(ty);
        cancelAnimation(sx);
        cancelAnimation(sy);
        cancelAnimation(ring);
      };
    }

    const isTapBounce = tapTrigger > prevTapRef.current;
    prevTapRef.current = tapTrigger;
    const isClimaxLaunch = active && !didInitialHopRef.current;
    if (active) didInitialHopRef.current = true;

    if (!isClimaxLaunch && !isTapBounce) {
      return () => {
        cancelAnimation(ty);
        cancelAnimation(sx);
        cancelAnimation(sy);
        cancelAnimation(ring);
      };
    }

    const leapY = stars >= 3 || isTapBounce ? -7 : -5;
    // 1. Crouch squash → 2. Leap stretch → 3. Apex hang → 4. Landing squash → 5. Playful settle
    ty.value = withSequence(
      withTiming(5, { duration: 64, easing: EASE.anticipate }),
      withTiming(leapY, { duration: 144, easing: EASE.enter }),
      withTiming(leapY - 0.5, { duration: 48, easing: EASE.drift }),
      withTiming(3, { duration: 112, easing: EASE.impact }),
      withSpring(0, SPRING.playful)
    );
    sx.value = withSequence(
      withTiming(1.12, { duration: 64, easing: EASE.anticipate }),
      withTiming(0.92, { duration: 144, easing: EASE.enter }),
      withTiming(0.97, { duration: 48, easing: EASE.drift }),
      withTiming(1.08, { duration: 112, easing: EASE.impact }),
      withSpring(1, SPRING.playful)
    );
    sy.value = withSequence(
      withTiming(0.88, { duration: 64, easing: EASE.anticipate }),
      withTiming(1.08, { duration: 144, easing: EASE.enter }),
      withTiming(1.03, { duration: 48, easing: EASE.drift }),
      withTiming(0.92, { duration: 112, easing: EASE.impact }),
      withSpring(1, SPRING.playful)
    );
    // Golden halo ring radiates out on leap launch frame
    ring.value = 0;
    ring.value = withDelay(64, withTiming(1, { duration: MS.move + 110, easing: EASE.enter }));

    return () => {
      cancelAnimation(ty);
      cancelAnimation(sx);
      cancelAnimation(sy);
      cancelAnimation(ring);
    };
  }, [active, reduced, tapTrigger, stars, ty, sx, sy, ring]);

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: ty.value }, { scaleX: sx.value }, { scaleY: sy.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value <= 0 || ring.value >= 1 ? 0 : 0.92 * (1 - ring.value),
    transform: [{ scale: 0.94 + ring.value * 0.62 }],
  }));

  const sparkBurstStyle = useAnimatedStyle(() => ({
    opacity: ring.value <= 0 || ring.value >= 0.9 ? 0 : 1 - ring.value / 0.9,
    transform: [{ scale: 0.72 + ring.value * 0.58 }],
  }));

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
      <Animated.View style={[st.heroHopBody, bodyStyle]}>{children}</Animated.View>
    </View>
  );
};

/**
 * Earned Victory Rank Seal ("FLAWLESS", "BOSS SLAYER", "NEW RECORD", "3★ MASTER")
 * that slams into the Victory Header right after the last star settles.
 */
export const VictorySeal: React.FC<{
  label: string;
  accent?: 'gold' | 'teal' | 'coral';
  at: number;
  reduced: boolean;
}> = ({ label, accent = 'gold', at, reduced }) => {
  const s = useSharedValue(reduced ? 1 : 1.55);
  const o = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      cancelAnimation(s);
      cancelAnimation(o);
      s.value = 1;
      o.value = 1;
      return () => {
        cancelAnimation(s);
        cancelAnimation(o);
      };
    }
    o.value = withDelay(at, withTiming(1, { duration: 48, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    s.value = withDelay(
      at,
      withSequence(
        withTiming(0.92, { duration: MS.feedback, easing: EASE.impact }),
        withSpring(1, SPRING.playful)
      )
    );
    return () => {
      cancelAnimation(s);
      cancelAnimation(o);
    };
  }, [at, reduced, s, o]);

  const anim = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ rotate: '-4deg' }, { scale: s.value }],
  }));

  const bg = accent === 'teal' ? COLORS.logicTeal : accent === 'coral' ? COLORS.impactRed : COLORS.actionYellow;
  const fg = accent === 'gold' ? INK : COLORS.canvasWhite;

  return (
    <Animated.View style={[st.seal, { backgroundColor: bg }, anim]} testID="results-rank-seal">
      <Text style={[st.sealText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Animated.View>
  );
};

/** A goal's ✓ (or ✗) badge lands at `at` ms: in from 0.6 on a lively spring, its fade quick and flat. */
export const TickAt: React.FC<{ at: number; reduced: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }> = ({ at, reduced, style, children }) => {
  const s = useSharedValue(reduced ? 1 : 0.6);
  const o = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      cancelAnimation(s);
      cancelAnimation(o);
      s.value = 1;
      o.value = 1;
      return () => {
        cancelAnimation(s);
        cancelAnimation(o);
      };
    }
    s.value = withDelay(at, withSpring(1, SPRING.lively));
    o.value = withDelay(at, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    return () => {
      cancelAnimation(s);
      cancelAnimation(o);
    };
  }, [at, reduced, s, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }] }));
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
};

/**
 * Comic-inked SVG Gold Coin token used by the Results Coin Fountain (`CoinFountain`).
 * Pure vector geometry — sharp at every scale, zero bitmap bloat.
 */
export const GoldCoinSvg: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 32 32">
    <Circle cx="16" cy="16" r="14" fill="#F5B800" stroke="#1A1715" strokeWidth="2.8" />
    <Circle cx="16" cy="16" r="9.5" fill="#FFE033" stroke="#C27803" strokeWidth="1.6" />
    <Path d="M13 11.5 L19 11.5 M16 9 L16 23" stroke="#B45309" strokeWidth="2.2" strokeLinecap="round" />
    <Circle cx="11.5" cy="10.5" r="2.2" fill="#FFFDF5" opacity={0.9} />
  </Svg>
);

const FOUNTAIN_COINS = [
  { startX: -76, arcX: -94, peakY: -78, endX: -12, delay: 0, spin: -220, size: 19 },
  { startX: 0, arcX: -34, peakY: -96, endX: -4, delay: 38, spin: 190, size: 22 },
  { startX: 76, arcX: 90, peakY: -82, endX: 14, delay: 72, spin: 240, size: 19 },
  { startX: -62, arcX: -48, peakY: -102, endX: -8, delay: 108, spin: -180, size: 18 },
  { startX: 62, arcX: 52, peakY: -98, endX: 8, delay: 142, spin: 210, size: 20 },
  { startX: -18, arcX: -68, peakY: -86, endX: -14, delay: 178, spin: -260, size: 17 },
  { startX: 18, arcX: 66, peakY: -88, endX: 12, delay: 212, spin: 230, size: 21 },
  { startX: -44, arcX: -18, peakY: -108, endX: -2, delay: 248, spin: -200, size: 18 },
  { startX: 44, arcX: 22, peakY: -104, endX: 4, delay: 282, spin: 250, size: 20 },
  { startX: -82, arcX: -56, peakY: -92, endX: -10, delay: 318, spin: -240, size: 17 },
  { startX: 82, arcX: 58, peakY: -94, endX: 10, delay: 352, spin: 215, size: 19 },
  { startX: 0, arcX: 0, peakY: -114, endX: 0, delay: 388, spin: 280, size: 23 },
] as const;

const FlyingCoin: React.FC<{
  spec: (typeof FOUNTAIN_COINS)[number];
  delayMs: number;
  flightMs: number;
  running: boolean;
}> = ({ spec, delayMs, flightMs, running }) => {
  const p = useSharedValue(0);
  const op = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      cancelAnimation(p);
      cancelAnimation(op);
      p.value = 0;
      op.value = 0;
      return;
    }
    const fadeOutAt = Math.max(48, flightMs - 64);
    p.value = withDelay(delayMs, withTiming(1, { duration: flightMs, easing: EASE.enter }));
    op.value = withDelay(
      delayMs,
      withSequence(
        withTiming(1, { duration: 36, easing: EASE.ui }),
        withDelay(fadeOutAt - 36, withTiming(0, { duration: 64, easing: EASE.exitSoft }))
      )
    );
    return () => {
      cancelAnimation(p);
      cancelAnimation(op);
    };
  }, [running, delayMs, flightMs, p, op]);

  const anim = useAnimatedStyle(() => {
    const t = p.value;
    // Quadratic Bezier from earned star band → high fountain apex → Hero Coin Vault center
    const inv = 1 - t;
    const x = inv * inv * spec.startX + 2 * inv * t * spec.arcX + t * t * spec.endX;
    const y = inv * inv * -58 + 2 * inv * t * spec.peakY + t * t * 4;
    const sc = 0.72 + Math.sin(Math.PI * t) * 0.44;
    return {
      opacity: op.value,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${spec.spin * t}deg` },
        { scale: sc },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[st.flyingCoin, anim]}>
      <GoldCoinSvg size={spec.size} />
    </Animated.View>
  );
};

/**
 * Beat 2 Hero Coin Vault: parabolic Gold Coin Fountain erupting from the earned
 * stars straight into a prominent dark-gold vaulted counter with shockwave flare
 * and scale-pop on the closing ka-ching bell.
 */
export const HeroCoinVault: React.FC<{
  total: number;
  stars: number;
  running: boolean;
  ticks: number;
  reduced: boolean;
  breakdownText?: string;
  onBell?: () => void;
}> = ({ total, stars, running, ticks, reduced, breakdownText, onBell }) => {
  const [step, setStep] = useState(reduced ? ticks : 0);
  const bump = useSharedValue(1);
  const ring = useSharedValue(0);
  const vaultOp = useSharedValue(reduced ? 1 : 0.45);

  const rollDurationMs = Math.max(260, ticks * COIN_TICK_MS);
  const coinFlightMs = Math.min(340, Math.max(200, Math.round(rollDurationMs * 0.65)));

  useEffect(() => {
    if (reduced) {
      setStep(ticks);
      vaultOp.value = 1;
      return;
    }
    if (!running) {
      setStep(0);
      vaultOp.value = 0.45;
      return;
    }
    vaultOp.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
    const ts: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= ticks; i++) {
      ts.push(setTimeout(() => setStep(i), (i - 1) * COIN_TICK_MS));
    }
    ts.push(
      setTimeout(() => {
        bump.value = withSequence(
          withTiming(1.12, { duration: 64, easing: EASE.ui }),
          withSpring(1, SPRING.playful)
        );
        ring.value = 0;
        ring.value = withTiming(1, { duration: MS.move, easing: EASE.enter });
        onBell?.();
      }, rollDurationMs)
    );
    return () => {
      ts.forEach(clearTimeout);
      cancelAnimation(bump);
      cancelAnimation(ring);
      cancelAnimation(vaultOp);
    };
  }, [running, ticks, rollDurationMs, reduced, bump, ring, vaultOp]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = ticks > 0 ? step / ticks : 1;
  const shown = reduced || step >= ticks ? total : Math.round(total * (1 - Math.pow(1 - t, 2.2)));
  const coinCount = stars >= 3 ? 12 : stars === 2 ? 8 : 5;
  const activeCoins = FOUNTAIN_COINS.slice(0, coinCount);
  const staggerSpanMs = Math.max(0, rollDurationMs - coinFlightMs);

  const vaultAnim = useAnimatedStyle(() => ({
    opacity: vaultOp.value,
    transform: [{ scale: bump.value }],
  }));
  const ringAnim = useAnimatedStyle(() => ({
    opacity: ring.value <= 0 || ring.value >= 1 ? 0 : 0.85 * (1 - ring.value),
    transform: [{ scale: 0.92 + ring.value * 0.24 }],
  }));

  return (
    <View style={st.coinVaultWrap} testID="results-hero-coin-vault">
      {/* Parabolic fountain of comic-inked gold coins synced to arrive cleanly by the closing bell */}
      {!reduced && (
        <View style={st.coinFountainOrigin} pointerEvents="none">
          {activeCoins.map((spec, idx) => {
            const delayMs =
              activeCoins.length > 1
                ? Math.round((idx / (activeCoins.length - 1)) * staggerSpanMs)
                : 0;
            return (
              <FlyingCoin
                key={idx}
                spec={spec}
                delayMs={delayMs}
                flightMs={coinFlightMs}
                running={running}
              />
            );
          })}
        </View>
      )}
      <Animated.View pointerEvents="none" style={[st.coinVaultRing, ringAnim]} />
      <Animated.View style={[st.coinVaultBar, vaultAnim]} testID="results-coin-total">
        <GoldCoinSvg size={26} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.coinVaultEyebrow}>COINS EARNED</Text>
          {breakdownText ? (
            <Text style={st.coinVaultSub} numberOfLines={1}>
              {breakdownText}
            </Text>
          ) : null}
        </View>
        <Text style={st.coinVaultAmount}>
          {reduced || running ? `+${shown.toLocaleString('en-US')}¢` : '···'}
        </Text>
      </Animated.View>
    </View>
  );
};

/**
 * Beat 3 Score Tile punch-in: pops crisp DPM / Clear Time / Biggest Hit tiles
 * sequentially right after the coin bell (zero empty layout jump!).
 */
export const ScoreTilePop: React.FC<{
  delayMs: number;
  reduced: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ delayMs, reduced, style, children }) => {
  const sc = useSharedValue(reduced ? 1 : 0.88);
  const op = useSharedValue(reduced ? 1 : 0.35);

  useEffect(() => {
    if (reduced) {
      sc.value = 1;
      op.value = 1;
      return;
    }
    op.value = withDelay(delayMs, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    sc.value = withDelay(delayMs, withSpring(1, SPRING.lively));
    return () => {
      cancelAnimation(sc);
      cancelAnimation(op);
    };
  }, [delayMs, reduced, sc, op]);

  const anim = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ scale: sc.value }],
  }));

  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
};

/**
 * The coin pill, counting. Its own component so only the pill re-renders on
 * each tick. Counts `ticks` steps, COIN_TICK_MS apart, from the moment
 * `running` turns true: step 1 shows on the cue's first tick, the total on its
 * last, and the pill bumps on the bell. Reduced motion: the total at once.
 */
export const CountingCoinPill: React.FC<{ total: number; running: boolean; ticks: number; reduced: boolean; onBell?: () => void }> = ({ total, running, ticks, reduced, onBell }) => {
  const [step, setStep] = useState(reduced ? ticks : 0);
  const bump = useSharedValue(1);
  useEffect(() => {
    if (reduced) {
      setStep(ticks);
      return () => cancelAnimation(bump);
    }
    if (!running) return () => cancelAnimation(bump);
    const ts: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= ticks; i++) ts.push(setTimeout(() => setStep(i), (i - 1) * COIN_TICK_MS));
    ts.push(
      setTimeout(() => {
        bump.value = withSequence(withTiming(SCALE.pop, { duration: 64, easing: EASE.ui }), withSpring(1, SPRING.lively));
        onBell?.();
      }, ticks * COIN_TICK_MS)
    );
    return () => {
      ts.forEach(clearTimeout);
      cancelAnimation(bump);
    };
  }, [running, ticks, reduced, bump]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = ticks > 0 ? step / ticks : 1;
  // Eases out: the first coins rush in, the last few land one by one
  const shown = step >= ticks ? total : Math.round(total * (1 - Math.pow(1 - t, 2.2)));
  // Not shown before it counts: a pill reading 0 would say the fight paid nothing
  const o = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      o.value = 1;
      return () => cancelAnimation(o);
    }
    if (running) o.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
    return () => cancelAnimation(o);
  }, [running, reduced, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: bump.value }] }));
  return (
    <Animated.View style={a} testID="results-coin-total">
      {/* Wide enough for the total from the first tick, so the pill never grows while it counts */}
      <CoinPill coins={shown} style={{ minWidth: 44 + 10 * total.toLocaleString().length, justifyContent: 'center' }} />
    </Animated.View>
  );
};

/**
 * A row of the results that hides a reward until its unlock reveal has played. When `shown` turns true it
 * turns over the way the reveal's medallion did (edge-on on EASE.impact, the face swapped there, back on
 * SPRING.lively): the reward the player just saw arrives in its row as the same thing, not as a swap.
 * Reduced motion: it fades through to the new face. `face(shown)` draws each side.
 */
export const TurnOver: React.FC<{ shown: boolean; delay: number; reduced: boolean; style?: StyleProp<ViewStyle>; testID?: string; face: (shown: boolean) => React.ReactNode }> = ({ shown, delay, reduced, style, testID, face }) => {
  const [side, setSide] = useState(shown);
  const wasReducedRef = useRef(reduced);
  const turn = useSharedValue(1);
  const o = useSharedValue(1);
  useEffect(() => {
    // If `reduced` flips false -> true mid-turn (e.g. tap-to-skip), snap immediately so the row
    // is never stranded at scaleX=0 or stuck on the silhouette side.
    if (reduced && !wasReducedRef.current) {
      wasReducedRef.current = true;
      cancelAnimation(turn);
      cancelAnimation(o);
      turn.value = 1;
      o.value = 1;
      if (side !== shown) setSide(shown);
      return;
    }
    wasReducedRef.current = reduced;
    if (shown === side) return;
    const keep = STAYS.reduceMotion;
    if (reduced) {
      o.value = withDelay(
        delay,
        withSequence(
          keep,
          withTiming(0, { duration: MS.feedback, easing: EASE.ui, ...STAYS }, f => {
            if (f) runOnJS(setSide)(shown);
          }),
          withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS })
        ),
        keep
      );
      return () => {
        cancelAnimation(turn);
        cancelAnimation(o);
      };
    }
    turn.value = withDelay(
      delay,
      withSequence(
        withTiming(0, { duration: ROW_TURN_MS, easing: EASE.impact }, f => {
          if (f) runOnJS(setSide)(shown);
        }),
        withDelay(16, withSpring(1, SPRING.lively))
      )
    );
    return () => {
      cancelAnimation(turn);
      cancelAnimation(o);
    };
  }, [shown, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    cancelAnimation(turn);
    cancelAnimation(o);
  }, [turn, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scaleX: turn.value }] }));
  return <Animated.View testID={testID} style={[style, a]}>{face(side)}</Animated.View>;
};

const st = StyleSheet.create({
  starsStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 5,
    paddingBottom: 2,
    overflow: 'visible',
  },
  starsRowsWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    overflow: 'visible',
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    overflow: 'visible',
  },
  starSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    borderColor: COLORS.actionYellow,
  },
  impactRay: {
    position: 'absolute',
    width: 4,
    height: 12,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#1A1715',
  },
  fleckOrigin: {
    position: 'absolute',
    top: '45%',
    left: '50%',
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fleck: {
    position: 'absolute',
    borderWidth: 1.2,
    borderColor: '#1A1715',
  },
  fleckSpark: {
    position: 'absolute',
  },
  sunburstWrap: {
    position: 'absolute',
    top: -18,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotlightHaloWrap: {
    position: 'absolute',
    top: -22,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheenBand: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 68,
    backgroundColor: '#FFF5B8',
    alignSelf: 'center',
  },
  heroHopWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  heroHopBody: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  heroHaloRing: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 62,
    borderWidth: 3.5,
    borderColor: '#FFE033',
  },
  heroSparkBurst: {
    position: 'absolute',
    width: 186,
    height: 186,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seal: {
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: INK,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  sealText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  coinVaultWrap: {
    alignSelf: 'stretch',
    marginTop: 4,
    position: 'relative',
    alignItems: 'center',
    overflow: 'visible',
  },
  coinFountainOrigin: {
    position: 'absolute',
    top: 10,
    left: '50%',
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  flyingCoin: {
    position: 'absolute',
  },
  coinVaultRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: '#FFE033',
  },
  coinVaultBar: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#2B2418',
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: '#F5B800',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  coinVaultEyebrow: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: '#FDE68A',
  },
  coinVaultSub: {
    fontSize: 10,
    fontWeight: '700',
    color: '#E7E0D5',
  },
  coinVaultAmount: {
    fontFamily: MONO_FONT,
    fontSize: 20,
    fontWeight: '900',
    color: '#FFE033',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  clearOnlyPill: {
    backgroundColor: 'rgba(22, 170, 152, 0.22)',
    borderWidth: 1.5,
    borderColor: '#5EEAD4',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  clearOnlyPillText: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#CCFBF1',
  },
  extraStarsBadge: {
    marginTop: 6,
    backgroundColor: '#FFE033',
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 3,
  },
  extraStarsBadgeText: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: INK,
  },
});
