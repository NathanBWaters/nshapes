/**
 * Full-width bottom Counter Bar tray (60fps GPU scaleX fill + fixed-height reserved tray + shatter explosion).
 *
 * - Reserves a fixed height on Parry fights so cards NEVER shift vertically mid-combat when windups start or end.
 * - During `phase === 'calm'`, stays visually hidden (`opacity: 0`, `pointerEvents: 'none'`) inside its reserved slot.
 * - Slides in via GPU-only `opacity`/`translateY` on `phase === 'windup'`.
 * - On Counter / Perfect Counter (`parries` increments), holds a 340ms explosive shatter
 *   beat (crack fissures + shockwave ring + 8 cut-paper shards) before fading back out.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CraftIcon, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { ACCESSIBLE, BTN_PRESS, EASE, MS, SPRING, exitMs, stayTiming } from '@/utils/motion';
import { fxMs } from '../fx/clock';
import type { ParryRequirement, ParryState } from '../types';
import { isInPerfectWindow, perfectWindowBounds } from '../engine/parry';
import { CENTER, FILL_LEFT, ROW, TABULAR } from './armoryHudShared';
import { INK, TactilePressable } from './ui';

export const COUNTER_BAR_TRAY_H = 50;
export const COUNTER_BAR_TRAY_COMPACT_H = 44;
export const COUNTER_EXPLODE_HOLD_MS = 340;

type VisualPhase = 'calm' | 'windup' | 'perfect' | 'exploding';
type ExplodeState = { kind: 'parry' | 'perfect'; nonce: number } | null;

/** Static cut-paper shatter shard trajectories: [leftPct, dx, dy, rotDeg, width, height]. */
const SHATTER_SHARDS: readonly (readonly [number, number, number, number, number, number])[] = [
  [10, -48, -56, -42, 13, 8],
  [22, -26, -72, 28, 10, 10],
  [35, -14, -84, -34, 14, 7],
  [48, 4, -90, 22, 12, 11],
  [58, 16, -82, -26, 14, 8],
  [70, 30, -70, 38, 11, 9],
  [82, 46, -54, -32, 13, 7],
  [92, 58, -40, 44, 9, 9],
] as const;

const CRACK_LINES: readonly (readonly [number, number, number])[] = [
  [18, -28, 22],
  [42, 24, 26],
  [64, -22, 24],
  [84, 30, 20],
] as const;

const PARRY_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

/** Isolated GPU-only opacity pulse for the golden Perfect Counter rim (battery-safe, fades out cleanly). */
const PerfectRimPulse: React.FC<{ visible: boolean; active: boolean; effects: boolean; reducedMotion: boolean; compact: boolean }> = ({
  visible, active, effects, reducedMotion, compact,
}) => {
  const appActive = useAppActive();
  const [rendered, setRendered] = useState(visible);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rimPulse = useSharedValue(0);
  const shouldPulse = visible && active && appActive && effects && !reducedMotion;

  useEffect(() => () => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    cancelAnimation(rimPulse);
  }, [rimPulse]);

  useEffect(() => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    cancelAnimation(rimPulse);
    if (!visible) {
      if (!rendered) return;
      if (PARRY_INSTANT || !appActive) {
        rimPulse.value = 0;
        setRendered(false);
        return;
      }
      const outDur = fxMs(exitMs(MS.feedback));
      rimPulse.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
      exitTimerRef.current = setTimeout(() => {
        exitTimerRef.current = null;
        setRendered(false);
      }, outDur + 20);
      return;
    }
    setRendered(true);
    if (!shouldPulse) {
      rimPulse.value = appActive ? stayTiming(0.55, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.ui }) : 0.55;
      return;
    }
    rimPulse.value = 0.22;
    rimPulse.value = withSequence(
      withRepeat(withTiming(1, { duration: fxMs(MS.move), easing: EASE.drift }), 5, true),
      withTiming(0.78, { duration: fxMs(MS.quick), easing: EASE.drift }),
    );
    return () => cancelAnimation(rimPulse);
  }, [visible, rendered, shouldPulse, appActive, rimPulse]);

  const rimStyle = useAnimatedStyle(() => ({ opacity: rimPulse.value }));
  if (!rendered) return null;
  return (
    <Animated.View
      pointerEvents="none"
      testID="parry-bar-pulse-ring"
      style={[st.pulseRing, compact && st.radiusCompact, rimStyle]}
    />
  );
};

/** Single GPU-only cut-paper shatter shard driven by shared `explodeProg` (0 → 1). */
const ShatterShard: React.FC<{
  leftPct: number; dx: number; dy: number; rotDeg: number; w: number; h: number;
  color: string; progress: SharedValue<number>;
}> = ({ leftPct, dx, dy, rotDeg, w, h, color, progress }) => {
  const shardStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const inv = 1 - p;
    const ease = 1 - inv * inv;
    return {
      opacity: p <= 0.01 ? 0 : Math.max(0, 1 - Math.max(0, (p - 0.35) / 0.65)),
      transform: [
        { translateX: dx * ease },
        { translateY: dy * ease + 26 * p * p },
        { rotate: `${rotDeg * ease}deg` },
        { scale: Math.max(0.2, 1.18 - p * 0.72) },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        st.shard,
        { left: `${leftPct}%`, width: w, height: h, backgroundColor: color },
        shardStyle,
      ]}
    />
  );
};

export interface ParryIntentBarProps {
  parry: ParryState;
  active: boolean;
  counterOverride?: ParryRequirement;
  counterAvailable?: boolean;
  compact?: boolean;
  effects?: boolean;
  onPress?: () => void;
  /** Fires after tray expand/collapse settles so parent can re-measure FX anchors. */
  onTraySettled?: () => void;
  /** Render inside the collapsible full-width bottom tray (default true). */
  bottomTray?: boolean;
  /** Guard accidental single taps on mobile portrait (require 250ms long-press to inspect). */
  guardPress?: boolean;
  /** Brief feedback callback when a guarded single tap occurs (avoids silent dead taps). */
  onGuardedTap?: () => void;
}

const NOOP = () => {};

const ParryIntentBar: React.FC<ParryIntentBarProps> = ({
  parry, active, counterOverride, counterAvailable = true, compact = false,
  effects = true, onPress, onTraySettled, bottomTray = true, guardPress = false, onGuardedTap,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const colorblind = useColorblind();
  const effectiveCounter = counterOverride ?? parry.spec.counter;
  const meta = formatParryCounterMeta(effectiveCounter, colorblind);

  const [prevCounts, setPrevCounts] = useState(() => ({ parries: parry.parries, perfect: parry.perfectParries }));
  const [exploding, setExploding] = useState<ExplodeState>(null);
  const explodeNonceRef = useRef(0);
  const explodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTraySettledRef = useRef(onTraySettled);
  onTraySettledRef.current = onTraySettled;

  // Detect Counter / Perfect Counter success synchronously (zero 1-frame collapse dip before effect runs)
  const justParried = parry.parries > prevCounts.parries;
  const justPerfect = parry.perfectParries > prevCounts.perfect;
  const activeExploding: ExplodeState = exploding ?? (justParried ? { kind: justPerfect ? 'perfect' : 'parry', nonce: -1 } : null);

  useEffect(() => {
    if (parry.parries > prevCounts.parries) {
      const wasPerfect = parry.perfectParries > prevCounts.perfect;
      setPrevCounts({ parries: parry.parries, perfect: parry.perfectParries });
      if (explodeTimerRef.current) clearTimeout(explodeTimerRef.current);
      setExploding({ kind: wasPerfect ? 'perfect' : 'parry', nonce: ++explodeNonceRef.current });
      const holdMs = fxMs(!effects || reducedMotion ? 260 : COUNTER_EXPLODE_HOLD_MS);
      explodeTimerRef.current = setTimeout(() => {
        explodeTimerRef.current = null;
        setExploding(null);
      }, holdMs);
    } else if (parry.parries !== prevCounts.parries || parry.perfectParries !== prevCounts.perfect) {
      setPrevCounts({ parries: parry.parries, perfect: parry.perfectParries });
    } else if (parry.phase === 'windup' && exploding !== null) {
      if (explodeTimerRef.current) { clearTimeout(explodeTimerRef.current); explodeTimerRef.current = null; }
      setExploding(null);
    }
  }, [parry.parries, parry.perfectParries, parry.phase, prevCounts.parries, prevCounts.perfect, effects, reducedMotion, exploding]);

  useEffect(() => () => {
    if (explodeTimerRef.current) clearTimeout(explodeTimerRef.current);
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
  }, []);

  const windup = parry.phase === 'windup';
  const isExploding = activeExploding !== null;
  const isPerfectExplode = activeExploding?.kind === 'perfect';
  const perfect = windup && isInPerfectWindow(parry);
  const isTrayOpen = windup || isExploding;
  const visualPhase: VisualPhase = isExploding ? 'exploding' : perfect ? 'perfect' : windup ? 'windup' : 'calm';

  const secs = Math.max(0.1, parry.msLeft / 1000);
  const secsText = secs < 4 ? `${secs.toFixed(1)}s` : `${Math.ceil(secs)}s`;

  const progress = windup && parry.durationMs > 0
    ? Math.max(0, Math.min(1, 1 - parry.msLeft / parry.durationMs))
    : 0;
  const perfectBounds = windup && parry.durationMs > 0 ? perfectWindowBounds(parry) : null;
  const perfectLeftPct = perfectBounds ? Math.max(0, Math.min(96, perfectBounds.startPct * 100)) : null;
  const perfectWidthPct = perfectBounds
    ? Math.max(8, Math.min(100 - (perfectLeftPct ?? 0), (perfectBounds.endPct - perfectBounds.startPct) * 100))
    : null;

  // Fixed-height tray with GPU-only slide/fade (never animates layout height so cards never jump under fingers)
  const targetTrayH = compact ? COUNTER_BAR_TRAY_COMPACT_H : COUNTER_BAR_TRAY_H;
  const trayOp = useSharedValue(isTrayOpen ? 1 : 0);
  const traySlide = useSharedValue(isTrayOpen ? 1 : 0);
  const prevOpenRef = useRef(isTrayOpen);

  useEffect(() => {
    const openChanged = prevOpenRef.current !== isTrayOpen;
    prevOpenRef.current = isTrayOpen;
    cancelAnimation(trayOp);
    cancelAnimation(traySlide);

    const nextVal = isTrayOpen ? 1 : 0;
    const quiet = !effects || reducedMotion;
    const dur = fxMs(quiet ? (isTrayOpen ? ACCESSIBLE.fadeMs : exitMs(ACCESSIBLE.fadeMs)) : isTrayOpen ? MS.quick : exitMs(MS.quick));

    trayOp.value = stayTiming(nextVal, { duration: dur, easing: isTrayOpen ? EASE.ui : EASE.exitSoft });
    traySlide.value = quiet
      ? nextVal
      : withTiming(nextVal, { duration: dur, easing: isTrayOpen ? EASE.enterSoft : EASE.exitSoft });

    if (openChanged && onTraySettledRef.current) {
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null;
        onTraySettledRef.current?.();
      }, dur + 24);
    }
    return () => { cancelAnimation(trayOp); cancelAnimation(traySlide); };
  }, [isTrayOpen, bottomTray, targetTrayH, effects, reducedMotion, trayOp, traySlide]);

  const slideAnimStyle = useAnimatedStyle(() => ({
    opacity: trayOp.value,
    transform: [{ translateY: reducedMotion ? 0 : (1 - traySlide.value) * 14 }],
  }));

  // Single-flight GPU scaleX fill glide over remaining windup duration (zero 250ms restart churn)
  const fillSv = useSharedValue(progress);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const msLeftRef = useRef(parry.msLeft);
  msLeftRef.current = parry.msLeft;
  const prevPhaseRef = useRef(parry.phase);
  const glideActive = active && appActive && effects && !reducedMotion && windup && parry.durationMs > 0;

  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const phaseChanged = prevPhase !== parry.phase;
    prevPhaseRef.current = parry.phase;
    cancelAnimation(fillSv);
    if (!glideActive || msLeftRef.current <= 0) {
      fillSv.value = progressRef.current;
      return;
    }
    const remMs = msLeftRef.current;
    if (phaseChanged) {
      fillSv.value = withSequence(
        withTiming(progressRef.current, { duration: fxMs(72), easing: EASE.enter }),
        withTiming(1, { duration: fxMs(Math.max(40, remMs - 72)), easing: EASE.linear })
      );
    } else {
      fillSv.value = progressRef.current;
      fillSv.value = withTiming(1, { duration: fxMs(remMs), easing: EASE.linear });
    }
    return () => cancelAnimation(fillSv);
  }, [parry.phase, parry.durationMs, glideActive, fillSv]);

  // Drift-only sync for pause snaps or clock speed multipliers (e.g. Hyper-Era / Stasis)
  useEffect(() => {
    if (!glideActive) {
      fillSv.value = progress;
      return;
    }
    if (Math.abs(fillSv.value - progress) > 0.14) {
      cancelAnimation(fillSv);
      fillSv.value = progress;
      if (parry.msLeft > 0) {
        fillSv.value = withTiming(1, { duration: fxMs(parry.msLeft), easing: EASE.linear });
      }
    }
  }, [progress, parry.msLeft, glideActive, fillSv]);

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fillSv.value <= 0.001 ? 0 : 1,
    transform: [{ scaleX: Math.max(0.0001, fillSv.value) }],
  }));

  // Counter Bar shatter explosion driver (0 → 1 over 340ms; keyed on isExploding + parries so it never restarts)
  const explodeProg = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(explodeProg);
    if (!isExploding) { explodeProg.value = 0; return; }
    if (!effects || reducedMotion) {
      explodeProg.value = 1;
      return () => cancelAnimation(explodeProg);
    }
    explodeProg.value = 0.01;
    explodeProg.value = withTiming(1, { duration: fxMs(COUNTER_EXPLODE_HOLD_MS), easing: EASE.enterSoft });
    return () => cancelAnimation(explodeProg);
  }, [isExploding, parry.parries, effects, reducedMotion, explodeProg]);

  const barShatterStyle = useAnimatedStyle(() => {
    const p = explodeProg.value;
    if (p <= 0.001) return { opacity: 1, transform: [{ scaleX: 1 }, { scaleY: 1 }] };
    if (reducedMotion) return { opacity: 1, transform: [{ scaleX: 1 }, { scaleY: 1 }] };
    const punch = p < 0.22 ? p / 0.22 : Math.max(0, 1 - (p - 0.22) / 0.35);
    const dissolve = Math.max(0, (p - 0.42) / 0.58);
    return {
      opacity: Math.max(0, 1 - dissolve),
      transform: [
        { scaleX: 1 + 0.04 * punch + 0.06 * dissolve },
        { scaleY: Math.max(0.68, 1 + 0.18 * punch - 0.32 * dissolve) },
      ],
    };
  });

  const shockwaveStyle = useAnimatedStyle(() => {
    const p = explodeProg.value;
    if (p <= 0.001 || reducedMotion) return { opacity: 0, transform: [{ scaleX: 0.5 }, { scaleY: 0.7 }] };
    const inv = 1 - p;
    const ease = 1 - inv * inv;
    return {
      opacity: Math.max(0, (1 - p) * 0.92),
      transform: [{ scaleX: 0.65 + 0.72 * ease }, { scaleY: 0.8 + 1.9 * ease }],
    };
  });

  const cracksStyle = useAnimatedStyle(() => {
    const p = explodeProg.value;
    if (p <= 0.001 || reducedMotion) return { opacity: 0 };
    return { opacity: p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.55) };
  });

  // Icon & phase-transition flash
  const prevVisualPhaseRef = useRef<VisualPhase>(visualPhase);
  const iconScale = useSharedValue(1);
  const iconOp = useSharedValue(1);
  const phaseFlash = useSharedValue(0);

  useEffect(() => {
    const changed = prevVisualPhaseRef.current !== visualPhase;
    prevVisualPhaseRef.current = visualPhase;
    if (!changed || visualPhase === 'calm') return;
    cancelAnimation(iconScale); cancelAnimation(iconOp); cancelAnimation(phaseFlash);
    if (!effects || reducedMotion) {
      iconScale.value = 1; iconOp.value = 1; phaseFlash.value = visualPhase === 'exploding' ? 0.5 : 0.24;
      phaseFlash.value = stayTiming(0, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.exitSoft });
      return;
    }
    const big = visualPhase === 'perfect' || visualPhase === 'exploding';
    iconOp.value = 0.4;
    iconOp.value = withTiming(1, { duration: fxMs(64), easing: EASE.ui });
    iconScale.value = 0.84;
    iconScale.value = withSequence(
      withTiming(visualPhase === 'exploding' ? 1.42 : big ? 1.28 : 1.18, { duration: fxMs(68), easing: EASE.enter }),
      withSpring(1, SPRING.snappy)
    );
    phaseFlash.value = visualPhase === 'exploding' ? 0.92 : big ? 0.44 : 0.28;
    phaseFlash.value = withTiming(0, { duration: fxMs(visualPhase === 'exploding' ? MS.screen : MS.quick), easing: EASE.exitSoft });
    return () => { cancelAnimation(iconScale); cancelAnimation(iconOp); cancelAnimation(phaseFlash); };
  }, [visualPhase, effects, reducedMotion, iconScale, iconOp, phaseFlash]);

  const iconAnimStyle = useAnimatedStyle(() => ({ opacity: iconOp.value, transform: [{ scale: iconScale.value }] }));
  const flashAnimStyle = useAnimatedStyle(() => ({ opacity: phaseFlash.value }));

  const showStall = windup && !isExploding && effectiveCounter.kind !== 'any' && !counterAvailable;
  const [stallRendered, setStallRendered] = useState(showStall);
  const stallExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stallOp = useSharedValue(showStall ? 1 : 0);
  const stallPop = useSharedValue(showStall ? 1 : 0);

  useEffect(() => () => {
    if (stallExitTimerRef.current) { clearTimeout(stallExitTimerRef.current); stallExitTimerRef.current = null; }
    cancelAnimation(stallOp);
    cancelAnimation(stallPop);
  }, [stallOp, stallPop]);

  useEffect(() => {
    if (stallExitTimerRef.current) { clearTimeout(stallExitTimerRef.current); stallExitTimerRef.current = null; }
    cancelAnimation(stallOp);
    cancelAnimation(stallPop);
    if (showStall) {
      setStallRendered(true);
      const quiet = !effects || reducedMotion;
      const inDur = fxMs(quiet ? ACCESSIBLE.fadeMs : MS.quick);
      stallOp.value = stayTiming(1, { duration: inDur, easing: EASE.ui });
      stallPop.value = quiet ? 1 : withTiming(1, { duration: inDur, easing: EASE.enterSoft });
      return;
    }
    // Unmount immediately when the bar shatters or collapses to calm; fade smoothly during windup
    if (!stallRendered || !windup || isExploding || PARRY_INSTANT || !appActive) {
      stallOp.value = 0;
      stallPop.value = 0;
      setStallRendered(false);
      return;
    }
    const outDur = fxMs(!effects || reducedMotion ? exitMs(ACCESSIBLE.fadeMs) : exitMs(MS.feedback));
    stallOp.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
    stallPop.value = !effects || reducedMotion ? 0 : withTiming(0, { duration: outDur, easing: EASE.exitSoft });
    stallExitTimerRef.current = setTimeout(() => {
      stallExitTimerRef.current = null;
      setStallRendered(false);
    }, outDur + 20);
  }, [showStall, stallRendered, windup, isExploding, effects, reducedMotion, appActive, stallOp, stallPop]);

  const stallStyle = useAnimatedStyle(() => ({
    opacity: stallOp.value,
    transform: [
      { translateX: reducedMotion ? 0 : (1 - stallPop.value) * 6 },
      { scale: reducedMotion ? 1 : 0.88 + 0.12 * stallPop.value },
    ],
  }));

  const fullLabel = isExploding
    ? isPerfectExplode ? '★ PERFECT COUNTER! SHATTERED!' : 'COUNTER! ATTACK SHATTERED!'
    : perfect ? `★ PERFECT COUNTER! ${meta.shortLabel} · ${secsText}`
    : windup ? `${parry.spec.attackName.toUpperCase()} · ${meta.shortLabel} · ${secsText}`
    : '';
  const label = compact
    ? isExploding
      ? isPerfectExplode ? '★ PERFECT COUNTER!' : 'COUNTER SHATTER!'
      : perfect ? `★ PERFECT · ${secsText}` : `${meta.shortLabel} · ${secsText}`
    : fullLabel;

  const iconName = isExploding ? 'lorc/bright-explosion' : perfect ? 'lorc/sword-clash' : parry.spec.icon;
  const craftIconName: CraftIconName | null = isExploding ? 'swords'
    : perfect ? 'swords'
    : /fire|flame|ember|inferno/i.test(parry.spec.icon) ? 'flame'
    : /sword|blade|claw|slash|swipe/i.test(parry.spec.icon) ? 'swords'
    : /skull/i.test(parry.spec.icon) ? 'skull' : null;
  const iconColor = isExploding ? (isPerfectExplode ? INK : '#0F766E') : perfect ? INK : windup ? '#991B1B' : meta.color;
  const flashColor = isExploding ? (isPerfectExplode ? '#FFFCE0' : '#CCFBF1') : perfect ? '#FFF6C2' : windup ? '#FCA5A5' : '#FFFFFF';
  const shardColors = isPerfectExplode
    ? ['#F5B800', '#FDE047', '#38BDF8', '#FFFFFF']
    : ['#14B8A6', '#5EEAD4', '#F5B800', '#FFFFFF'];

  return (
    <View
      testID="parry-tray"
      pointerEvents={isTrayOpen ? 'box-none' : 'none'}
      style={[st.tray, { height: targetTrayH }, isExploding && st.trayExploding]}
    >
      <Animated.View style={[st.trayInner, compact && st.trayInnerCompact, slideAnimStyle]}>
        {isExploding && effects && !reducedMotion && (
          <>
            <Animated.View
              pointerEvents="none"
              testID="parry-shatter-ring"
              style={[st.shockwaveRing, isPerfectExplode ? st.shockwavePerfect : st.shockwaveCounter, shockwaveStyle]}
            />
            <View pointerEvents="none" testID="parry-shatter-shards" style={st.shardHost}>
              {SHATTER_SHARDS.map(([leftPct, dx, dy, rotDeg, w, h], idx) => (
                <ShatterShard
                  key={idx}
                  leftPct={leftPct}
                  dx={dx}
                  dy={dy}
                  rotDeg={rotDeg}
                  w={w}
                  h={h}
                  color={shardColors[idx % shardColors.length]}
                  progress={explodeProg}
                />
              ))}
            </View>
          </>
        )}
        <TactilePressable
          testID="run-parry-bar"
          onPress={guardPress ? (onGuardedTap ?? NOOP) : onPress}
          onLongPress={guardPress ? onPress : undefined}
          delayLongPress={250}
          disabled={!onPress || !isTrayOpen}
          pressScale={guardPress ? 0.99 : 0.985}
          translateY={guardPress ? 0 : BTN_PRESS.smallTranslateY}
          accessibilityRole={onPress ? 'button' : undefined}
          accessibilityState={{ expanded: isTrayOpen }}
          accessibilityLabel={fullLabel || 'Counter bar hidden'}
          style={st.touchFull}
        >
          <Animated.View
            style={[
              st.bar,
              compact && st.barCompact,
              windup && st.barWindup,
              perfect && st.barPerfect,
              isExploding && (isPerfectExplode ? st.barExplodePerfect : st.barExplodeCounter),
              barShatterStyle,
            ]}
          >
            <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={compact ? 10 : 12} />
            {windup && !isExploding && (
              <Animated.View
                testID="parry-bar-fill"
                pointerEvents="none"
                style={[st.fill, st.fillWindup, perfect && st.fillPerfect, fillStyle]}
              />
            )}
            {perfectLeftPct !== null && perfectWidthPct !== null && !isExploding && (
              <View
                testID="parry-perfect-zone"
                pointerEvents="none"
                style={[st.perfectZone, perfect && st.perfectZoneActive, { left: `${perfectLeftPct}%`, width: `${perfectWidthPct}%` }]}
              >
                <Text style={[st.perfectStar, perfect && st.perfectStarActive]} numberOfLines={1}>★</Text>
              </View>
            )}
            {isExploding && (
              <Animated.View pointerEvents="none" testID="parry-shatter-cracks" style={[st.cracksLayer, cracksStyle]}>
                {CRACK_LINES.map(([leftPct, angle, height], idx) => (
                  <View
                    key={idx}
                    style={[
                      st.crackLine,
                      {
                        left: `${leftPct}%`,
                        height,
                        backgroundColor: isPerfectExplode ? '#FFFFFF' : '#99F6E4',
                        transform: [{ rotate: `${angle}deg` }],
                      },
                    ]}
                  />
                ))}
              </Animated.View>
            )}
            <Animated.View
              pointerEvents="none"
              testID="parry-bar-phase-flash"
              style={[st.phaseFlash, compact && st.radiusCompact, { backgroundColor: flashColor }, flashAnimStyle]}
            />
            <View
              pointerEvents="none"
              style={[
                st.stitchInset,
                compact && st.stitchInsetCompact,
                windup && st.stitchWindup,
                perfect && st.stitchPerfect,
                isExploding && (isPerfectExplode ? st.stitchExplodePerfect : st.stitchExplodeCounter),
              ]}
            />
            <PerfectRimPulse visible={perfect && !isExploding} active={active} effects={effects} reducedMotion={reducedMotion} compact={compact} />
            <Animated.View style={iconAnimStyle}>
              {craftIconName ? (
                <CraftIcon name={craftIconName} size={compact ? 14 : 16} />
              ) : (
                <Icon name={iconName} size={compact ? 13 : 15} color={iconColor} noShadow />
              )}
            </Animated.View>
            <Text
              style={[
                st.text,
                windup && !perfect && st.textWindup,
                perfect && st.textPerfect,
                isExploding && (isPerfectExplode ? st.textPerfect : st.textExplodeCounter),
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
            {stallRendered && windup && !isExploding && (
              <Animated.View pointerEvents="none" testID="parry-stall-badge" style={[st.stallBadge, stallStyle]}>
                <Text style={st.stallText}>{compact ? '+3s' : 'EXTRA TIME +3s'}</Text>
              </Animated.View>
            )}
          </Animated.View>
        </TactilePressable>
      </Animated.View>
    </View>
  );
};

const st = StyleSheet.create({
  tray: { width: '100%', overflow: 'hidden', justifyContent: 'flex-end' },
  trayExploding: { overflow: 'visible', zIndex: 90 },
  trayInner: { width: '100%', paddingTop: 6, paddingBottom: 4, position: 'relative' },
  trayInnerCompact: { paddingTop: 4, paddingBottom: 2 },
  touchFull: { width: '100%' },
  bar: {
    ...ROW,
    justifyContent: 'center',
    width: '100%',
    height: 40,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: PAPER.kraftDark,
    borderBottomColor: PAPER.kraftRim,
    backgroundColor: PAPER.creamDeep,
    overflow: 'hidden',
    paddingHorizontal: 10,
    gap: 6,
    ...PAPER_SHADOW.md,
  },
  barCompact: { height: 36, borderRadius: 10, paddingHorizontal: 8, gap: 5 },
  radiusCompact: { borderRadius: 10 },
  barWindup: { borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark, backgroundColor: '#FAE2DF' },
  barPerfect: { borderColor: PAPER.goldEdge, borderBottomColor: INK, backgroundColor: PAPER.gold },
  barExplodeCounter: { borderColor: '#0F766E', borderBottomColor: INK, backgroundColor: '#5EEAD4' },
  barExplodePerfect: { borderColor: '#FFFBEB', borderBottomColor: PAPER.goldEdge, backgroundColor: '#FDE047' },
  stitchInset: {
    position: 'absolute', top: 2.5, bottom: 2.5, left: 3.5, right: 3.5, borderRadius: 9,
    borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(140, 108, 68, 0.35)',
  },
  stitchInsetCompact: { borderRadius: 7 },
  stitchWindup: { borderColor: 'rgba(153, 41, 37, 0.45)' },
  stitchPerfect: { borderColor: 'rgba(116, 79, 14, 0.55)' },
  stitchExplodeCounter: { borderColor: 'rgba(15, 118, 110, 0.7)' },
  stitchExplodePerfect: { borderColor: 'rgba(180, 83, 9, 0.75)' },
  fill: FILL_LEFT,
  fillWindup: { backgroundColor: '#E89B96' },
  fillPerfect: { backgroundColor: '#E5AA22' },
  phaseFlash: { ...StyleSheet.absoluteFillObject, borderRadius: 12 },
  pulseRing: { ...StyleSheet.absoluteFillObject, borderRadius: 12, borderWidth: 2.5, borderColor: '#FFFDF5' },
  perfectZone: {
    ...CENTER,
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(250, 204, 21, 0.56)',
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: '#B45309',
  },
  perfectZoneActive: { backgroundColor: 'rgba(253, 224, 71, 0.88)', borderColor: INK },
  perfectStar: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#92400E', opacity: 0.72 },
  perfectStarActive: { color: INK, opacity: 0.95 },
  cracksLayer: { ...StyleSheet.absoluteFillObject, justifyContent: 'center' },
  crackLine: { position: 'absolute', width: 2.5, borderRadius: 1.5, borderWidth: 0.5, borderColor: INK },
  shockwaveRing: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 4,
    bottom: 2,
    borderRadius: 14,
    borderWidth: 3,
  },
  shockwaveCounter: { borderColor: '#5EEAD4', backgroundColor: 'rgba(20, 184, 166, 0.22)' },
  shockwavePerfect: { borderColor: '#FDE047', backgroundColor: 'rgba(250, 204, 21, 0.30)' },
  shardHost: { position: 'absolute', left: 0, right: 0, top: 8, height: 24, overflow: 'visible' },
  shard: { position: 'absolute', top: 6, borderRadius: 2.5, borderWidth: 1.25, borderColor: INK },
  text: { ...TABULAR, flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#57534E' },
  textWindup: { fontWeight: '900', color: '#7F1D1D' },
  textPerfect: { fontWeight: '900', color: INK, letterSpacing: 0.3 },
  textExplodeCounter: { fontWeight: '900', color: '#115E59', letterSpacing: 0.3 },
  stallBadge: {
    position: 'absolute', right: 6, backgroundColor: COLORS.canvasWhite, borderRadius: 999,
    borderWidth: 1, borderColor: '#B91C1C', paddingHorizontal: 6, paddingVertical: 1.5,
  },
  stallText: { ...TABULAR, fontSize: 11, fontWeight: '900', color: '#B91C1C' },
});

export default React.memo(ParryIntentBar);
