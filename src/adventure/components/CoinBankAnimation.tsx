/**
 * Celebratory, battery-safe coin-banking animation for DefeatOverlay and LevelResults.
 *
 * Launches 5–8 gleaming gold coins along staggered parabolic arcs from the "COINS EARNED"
 * pill straight into "YOUR PURSE", bouncing & glowing the purse on each landing beat,
 * ticking the purse total via `RollingNumber`, and playing ascending coin-clink SFX.
 *
 * Battery & a11y guardrails:
 * - Pure GPU `transform` + `opacity` one-shot animations (zero `withRepeat(..., -1)`).
 * - Gated on `useAppActive()` and `useReducedMotion()` (instant static fallback).
 * - Cancels every Reanimated shared value and `setTimeout` on unmount or skip.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { band, sfx } from '@/audio';
import { RollingNumber } from '@/components/RollingNumber';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { CoinIcon, formatCoins } from '@/utils/currency';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  ARC, EASE, HOLD, MS, OVERLAP, PHASE, SCALE, SPRING, SQUASH_TIER, STAGGER,
  sampleJumpArcY, stayDelay, staySequence, stayTiming, volumeScale,
} from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { GoldCoinSvg } from './ResultsMotion';
import { INK } from './ui';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export interface CoinBankAnimationProps {
  coinsEarned: number;
  coinsBefore: number;
  coinsAfter: number;
  /** Eyebrow over the earned pill (default `"COINS EARNED"`). */
  earnedLabel?: string;
  /** Eyebrow over the purse counter (default `"YOUR PURSE"`). */
  purseLabel?: string;
  /** Optional 1-line subtitle beneath the coin lane. */
  subtitle?: string;
  /** Delay before the first flying coin launches (ms). */
  startDelayMs?: number;
  /** Force static reduced-motion presentation (e.g., when tapping to skip results). */
  reduced?: boolean;
  /** Visual surface treatment (`'paper'` warm parchment card, `'hero'` dark navy strip). */
  tone?: 'paper' | 'hero';
  /** Play ascending coin-clink SFX as each coin lands (default `true`). */
  playAudio?: boolean;
  testID?: string;
}

interface FlyingCoinSpec {
  id: number;
  delayMs: number;
  flightMs: number;
  landMs: number;
  arcPeakY: number;
  startY: number;
  endY: number;
  spinDeg: number;
}

/** Deterministic count of flying coins (always 5–8) scaled by payout size. */
export const coinBurstCount = (coinsEarned: number): number => {
  if (coinsEarned >= 180) return 8;
  if (coinsEarned >= 75) return 7;
  if (coinsEarned >= 30) return 6;
  return 5;
};

const COIN_STAGGER_MS = STAGGER.item;
const COIN_BASE_FLIGHT_MS = MS.panel;

const buildCoinSpecs = (count: number, startDelayMs: number): FlyingCoinSpec[] =>
  Array.from({ length: count }, (_, i) => {
    const delayMs = startDelayMs + i * COIN_STAGGER_MS;
    const flightMs = COIN_BASE_FLIGHT_MS + (i % 3) * OVERLAP.primaryMs;
    const arcLiftPx = 24 + (i % 3) * 9 + (i % 2) * 5;
    const startY = ((i % 3) - 1) * 4;
    const endY = ((i % 2) * 2 - 1) * 2;
    const spinDeg = (i % 2 === 0 ? 1 : -1) * (150 + (i % 3) * 35);
    return {
      id: i,
      delayMs,
      flightMs,
      landMs: delayMs + flightMs,
      arcPeakY: arcLiftPx,
      startY,
      endY,
      spinDeg,
    };
  });

const FlyingCoin: React.FC<{
  spec: FlyingCoinSpec;
  travelX: number;
  active: boolean;
  testID?: string;
}> = React.memo(function FlyingCoin({ spec, travelX, active, testID }) {
  const progress = useSharedValue(0);
  const visible = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      cancelAnimation(progress);
      cancelAnimation(visible);
      progress.value = 0;
      visible.value = 0;
      return;
    }
    progress.value = 0;
    visible.value = 0;
    const edgeMs = OVERLAP.uiContentMs;
    const holdMs = Math.max(STAGGER.card, spec.flightMs - edgeMs * 2);
    visible.value = withDelay(
      spec.delayMs,
      withSequence(
        withTiming(1, { duration: edgeMs, easing: EASE.ui }),
        withDelay(holdMs, withTiming(0, { duration: edgeMs, easing: EASE.exitSoft })),
      ),
    );
    progress.value = withDelay(
      spec.delayMs,
      withTiming(1, { duration: spec.flightMs, easing: EASE.move }),
    );
    return () => {
      cancelAnimation(progress);
      cancelAnimation(visible);
    };
  }, [active, spec.delayMs, spec.flightMs, progress, visible]);

  const animStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const x = travelX * t;
    const baseY = spec.startY + (spec.endY - spec.startY) * t;
    const arcY = sampleJumpArcY(t, spec.arcPeakY, ARC.jumpApexT);
    const sc = t < 0.25 ? 0.72 + (t / 0.25) * 0.42 : 1.14 - ((t - 0.25) / 0.75) * 0.28;
    return {
      opacity: visible.value,
      transform: [
        { translateX: x },
        { translateY: baseY + arcY },
        { rotate: `${spec.spinDeg * t}deg` },
        { scale: sc },
      ],
    };
  });

  return (
    <Animated.View testID={testID} pointerEvents="none" style={[st.flyingCoin, animStyle]}>
      <GoldCoinSvg size={18} />
    </Animated.View>
  );
});

const CoinBankAnimation: React.FC<CoinBankAnimationProps> = ({
  coinsEarned,
  coinsBefore,
  coinsAfter,
  earnedLabel = 'COINS EARNED',
  purseLabel = 'YOUR PURSE',
  subtitle,
  startDelayMs = 140,
  reduced = false,
  tone = 'paper',
  playAudio = true,
  testID = 'coin-bank-animation',
}) => {
  const appActive = useAppActive();
  const osReduced = useReducedMotion();
  const textScale = useTextScale();

  const safeEarned = Number.isFinite(coinsEarned) ? Math.max(0, Math.round(coinsEarned)) : 0;
  const safeBefore = Number.isFinite(coinsBefore) ? Math.max(0, Math.round(coinsBefore)) : 0;
  const safeAfter = Number.isFinite(coinsAfter)
    ? Math.max(safeBefore, Math.round(coinsAfter))
    : safeBefore + safeEarned;

  const skipMotion = reduced || osReduced || !appActive || safeEarned <= 0;
  const coinCount = useMemo(() => coinBurstCount(safeEarned), [safeEarned]);
  const specs = useMemo(
    () => buildCoinSpecs(coinCount, Math.max(0, Math.round(startDelayMs))),
    [coinCount, startDelayMs],
  );

  const [containerWidth, setContainerWidth] = useState(280);
  const [displayedPurse, setDisplayedPurse] = useState(() => (skipMotion ? safeAfter : safeBefore));

  const earnedScale = useSharedValue(1);
  const purseScale = useSharedValue(1);
  const purseGlow = useSharedValue(0);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (Number.isFinite(w) && w > 0 && Math.abs(w - containerWidth) > 4) {
      setContainerWidth(w);
    }
  };

  useEffect(() => {
    if (skipMotion) {
      cancelAnimation(earnedScale);
      cancelAnimation(purseScale);
      cancelAnimation(purseGlow);
      earnedScale.value = 1;
      purseScale.value = 1;
      purseGlow.value = 0;
      setDisplayedPurse(safeAfter);
      return;
    }

    setDisplayedPurse(safeBefore);

    // Subtle volume-conserved pop on the Earned pill right as the coin shower launches
    const firstLaunch = specs[0]?.delayMs ?? 0;
    earnedScale.value = 1;
    earnedScale.value = withDelay(
      firstLaunch,
      withSequence(
        withTiming(SQUASH_TIER.ui.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
        withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.snappy),
      ),
    );

    // Purse bounce + golden glow synchronized to each coin landing beat
    const sortedLands = [...specs].sort((a, b) => a.landMs - b.landMs);
    const firstLand = sortedLands[0]?.landMs ?? 0;
    const lastLand = sortedLands[sortedLands.length - 1]?.landMs ?? firstLand;

    const scaleSteps: number[] = [];
    let cursor = 0;
    sortedLands.forEach((s, idx) => {
      const wait = Math.max(0, s.landMs - cursor);
      const isLast = idx === sortedLands.length - 1;
      const peak = isLast ? SCALE.reward : SCALE.pop;
      const upMs = PHASE.uiGatherMs;
      const downMs = isLast ? 0 : OVERLAP.uiContentMs;
      scaleSteps.push(
        withDelay(wait, withTiming(peak, { duration: upMs, easing: EASE.enter })),
        isLast
          ? withSpring(1, SPRING.playful)
          : withTiming(1, { duration: downMs, easing: EASE.enterSoft }),
      );
      cursor = s.landMs + upMs + downMs;
    });
    purseScale.value = 1;
    if (scaleSteps.length >= 2) {
      purseScale.value = withSequence(scaleSteps[0], scaleSteps[1], ...scaleSteps.slice(2));
    }

    const glowSpanMs = Math.max(MS.quick, lastLand - firstLand + MS.feedback);
    purseGlow.value = 0;
    purseGlow.value = stayDelay(
      firstLand,
      staySequence(
        stayTiming(0.88, { duration: HOLD.starFadeMs, easing: EASE.ui }),
        stayTiming(0.96, { duration: glowSpanMs, easing: EASE.drift }),
        stayTiming(0, { duration: MS.panel, easing: EASE.exitSoft }),
      ),
    );

    // Tick purse total + trigger ascending coin-clink SFX on each coin landing
    const timers: ReturnType<typeof setTimeout>[] = [];
    const totalLandings = sortedLands.length;
    sortedLands.forEach((spec, idx) => {
      const isLast = idx === totalLandings - 1;
      const fraction = (idx + 1) / totalLandings;
      const nextVal = isLast
        ? safeAfter
        : Math.min(safeAfter, safeBefore + Math.round((safeAfter - safeBefore) * fraction));
      timers.push(
        setTimeout(() => {
          setDisplayedPurse(nextVal);
          if (!playAudio) return;
          if (!isLast && typeof band?.cue === 'function') {
            band.cue('coins', { amount: 1, slot: idx });
          } else {
            sfx('coin');
          }
        }, spec.landMs),
      );
    });

    return () => {
      timers.forEach(clearTimeout);
      cancelAnimation(earnedScale);
      cancelAnimation(purseScale);
      cancelAnimation(purseGlow);
    };
  }, [skipMotion, safeBefore, safeAfter, specs, playAudio, earnedScale, purseScale, purseGlow]);

  const earnedStyle = useAnimatedStyle(() => {
    const vol = volumeScale(earnedScale.value, SQUASH_TIER.ui.conserve);
    return { transform: [{ scaleX: vol.scaleX }, { scaleY: vol.scaleY }] };
  });
  const purseStyle = useAnimatedStyle(() => {
    const vol = volumeScale(purseScale.value, SQUASH_TIER.ui.conserve);
    return { transform: [{ scaleX: vol.scaleX }, { scaleY: vol.scaleY }] };
  });
  const glowStyle = useAnimatedStyle(() => ({
    opacity: purseGlow.value,
    transform: [{ scale: 0.9 + purseGlow.value * 0.26 }],
  }));

  if (safeEarned <= 0) return null;

  const isHero = tone === 'hero';
  const launchLeftPx = Math.max(46, Math.round(containerWidth * 0.24));
  const travelX = Math.max(84, Math.round(containerWidth * 0.52));

  return (
    <View
      testID={testID}
      onLayout={handleLayout}
      style={[st.card, isHero ? st.cardHero : st.cardPaper]}
      accessibilityLabel={`${earnedLabel} plus ${formatCoins(safeEarned)}. ${purseLabel} ${formatCoins(safeAfter)} coins.`}
    >
      <View style={st.row}>
        <Animated.View style={[st.sideCol, st.leftCol, earnedStyle]}>
          <Text
            style={[st.eyebrow, isHero ? st.eyebrowHero : st.eyebrowPaper, { fontSize: scaleText(10, textScale) }]}
            numberOfLines={1}
          >
            {earnedLabel}
          </Text>
          <View testID={`${testID}-earned`} style={[st.earnedPill, isHero && st.earnedPillHero]}>
            <CoinIcon size={17} />
            <Text
              style={[st.earnedVal, isHero && st.earnedValHero, { fontSize: scaleText(14.5, textScale) }]}
              numberOfLines={1}
            >
              {formatCoins(safeEarned, { signed: true })}
            </Text>
          </View>
        </Animated.View>

        <View style={st.lane} pointerEvents="none">
          <View style={[st.laneDash, isHero && st.laneDashHero]} />
          <Text style={[st.laneArrow, isHero && st.laneArrowHero]}>→</Text>
        </View>

        <Animated.View style={[st.sideCol, st.rightCol, purseStyle]}>
          <Text
            style={[st.eyebrow, isHero ? st.eyebrowHero : st.eyebrowPaper, { fontSize: scaleText(10, textScale) }]}
            numberOfLines={1}
          >
            {purseLabel}
          </Text>
          <View testID={`${testID}-purse`} style={[st.pursePill, isHero && st.pursePillHero]}>
            {!skipMotion && <Animated.View pointerEvents="none" style={[st.purseGlow, glowStyle]} />}
            <CoinIcon size={18} />
            <RollingNumber
              testID={`${testID}-purse-value`}
              value={displayedPurse}
              format={n => formatCoins(n)}
              durationMs={120}
              instant={skipMotion || IS_TEST}
              numberOfLines={1}
              style={[st.purseVal, isHero && st.purseValHero, { fontSize: scaleText(15, textScale) }]}
            />
          </View>
        </Animated.View>
      </View>

      {subtitle ? (
        <Text
          style={[st.subtitle, isHero ? st.subtitleHero : st.subtitlePaper, { fontSize: scaleText(11, textScale) }]}
          numberOfLines={2}
        >
          {subtitle}
        </Text>
      ) : null}

      {!skipMotion && (
        <View
          testID={`${testID}-flight-layer`}
          pointerEvents="none"
          style={[st.flightOrigin, { left: launchLeftPx }]}
        >
          {specs.map(spec => (
            <FlyingCoin
              key={spec.id}
              spec={spec}
              travelX={travelX}
              active={!skipMotion}
              testID={`${testID}-coin-${spec.id}`}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    position: 'relative',
    alignSelf: 'stretch',
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 5,
    overflow: 'visible',
    ...PAPER_SHADOW.sm,
  },
  cardPaper: {
    backgroundColor: '#FFFBEB',
    borderColor: '#D97706',
    borderBottomColor: '#B45309',
  },
  cardHero: {
    backgroundColor: 'rgba(242, 199, 68, 0.14)',
    borderColor: 'rgba(242, 199, 68, 0.65)',
    borderBottomColor: 'rgba(196, 134, 14, 0.72)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  sideCol: {
    flexShrink: 1,
    gap: 6,
  },
  leftCol: {
    alignItems: 'flex-start',
  },
  rightCol: {
    alignItems: 'flex-end',
  },
  eyebrow: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 10,
    letterSpacing: 0.8,
    zIndex: 2,
  },
  eyebrowPaper: {
    color: '#92400E',
  },
  eyebrowHero: {
    color: PAPER.goldLight,
  },
  earnedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D97706',
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  earnedPillHero: {
    backgroundColor: 'rgba(255, 240, 178, 0.2)',
    borderColor: PAPER.gold,
  },
  earnedVal: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontWeight: '900',
    fontSize: 14.5,
    color: '#92400E',
    fontVariant: ['tabular-nums'],
  },
  earnedValHero: {
    color: PAPER.goldLight,
  },
  lane: {
    flex: 1,
    minWidth: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 12,
  },
  laneDash: {
    flex: 1,
    height: 2,
    borderStyle: 'dashed',
    borderTopWidth: 2,
    borderColor: '#F59E0B',
    opacity: 0.7,
  },
  laneDashHero: {
    borderColor: PAPER.goldLight,
  },
  laneArrow: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 14,
    color: '#D97706',
    marginLeft: -2,
  },
  laneArrowHero: {
    color: PAPER.goldLight,
  },
  pursePill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.gold,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'visible',
  },
  pursePillHero: {
    backgroundColor: 'rgba(245, 184, 0, 0.28)',
    borderColor: PAPER.goldLight,
  },
  purseGlow: {
    position: 'absolute',
    top: -3,
    right: -5,
    bottom: -3,
    left: -5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 224, 51, 0.5)',
    borderWidth: 1.5,
    borderColor: '#FFF5B8',
  },
  purseVal: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontWeight: '900',
    fontSize: 15,
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  purseValHero: {
    color: '#FFFDF7',
  },
  subtitle: {
    fontFamily: BODY_FONT,
    fontWeight: '700',
    fontSize: 11,
    textAlign: 'center',
  },
  subtitlePaper: {
    color: '#92400E',
  },
  subtitleHero: {
    color: PAPER.creamDeep,
  },
  flightOrigin: {
    position: 'absolute',
    top: 28,
    width: 0,
    height: 0,
    zIndex: 10,
    overflow: 'visible',
  },
  flyingCoin: {
    position: 'absolute',
    top: -9,
    left: -9,
  },
});

export default CoinBankAnimation;
