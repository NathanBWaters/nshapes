/**
 * Stage-only Co-Op Ally Particle Volley overlay for:
 * - Reduced Motion / Effects OFF (`mode="reduced"`): stationary color-matched contact
 *   pulse on the enemy's contact edge (`STAYS` / `ReduceMotion.Never`, zero travel).
 * - Classic Mode (Dopamine Max OFF) & Native iOS/Android (`mode="classic"`): crisp
 *   GPU-composited (`transform` + `opacity`) papercraft particles arcing across the
 *   top battle stage from that ally's avatar into the enemy's contact edge, plus a
 *   compact arrival spark burst.
 *
 * Strictly zero infinite loops, zero layout animations, zero board overlap.
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Polygon, Svg } from 'react-native-svg';
import { PAPER } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, STAYS, sampleArcPoint } from '@/utils/motion';
import { fxMs } from './clock';
import { ALLY_VOLLEY_IMPACT_TTL_MS } from './coopAllyVolley';
import { createSeededRng, type StageAllyVolleyPayload } from './dopamineMax';

const RAINBOW_COLORS = ['#D94826', '#F29D2E', '#FAD54A', '#246960', '#2B79B8', '#8E62B8'] as const;
const SEPIA_INK = PAPER.ink;
const CREAM_CORE = '#FFF8E4';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

const starPoints = (cx: number, cy: number, outerR: number, innerR: number, spikes: number): string => {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const ang = (i * Math.PI) / spikes - Math.PI * 0.5;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + Math.cos(ang) * r).toFixed(1)},${(cy + Math.sin(ang) * r).toFixed(1)}`);
  }
  return pts.join(' ');
};

interface AllyOrbSpec {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  bend: number;
  delayMs: number;
  flightMs: number;
  size: number;
  color: string;
}

const buildClassicOrbs = (payload: StageAllyVolleyPayload): AllyOrbSpec[] => {
  const rng = createSeededRng((payload.seed ^ 0x517cc1b7) >>> 0);
  const palette = payload.isRainbow
    ? RAINBOW_COLORS
    : payload.profile.particles.palette && payload.profile.particles.palette.length > 0
      ? payload.profile.particles.palette
      : [payload.profile.primaryColor, payload.profile.secondaryColor];
  const count = Math.max(3, Math.min(6, payload.count));
  const dx = payload.target.x - payload.origin.x;
  const dy = payload.target.y - payload.origin.y;
  const dist = Math.hypot(dx, dy) || 1;
  // Normal direction pointing UPWARD on screen (negative y) so arcs bow cleanly through the open sky
  const perpY = dx / dist;
  const upSign = perpY >= 0 ? -1 : 1;
  const maxUpBend = Math.max(14, Math.min(34, (payload.origin.y + payload.target.y) * 0.5 - payload.stageTopY - 6));

  const out: AllyOrbSpec[] = [];
  for (let i = 0; i < count; i++) {
    const frac = count > 1 ? i / (count - 1) : 0;
    const delayMs = Math.round(frac * 44);
    const flightMs = i === 0 ? payload.leadFlightMs : Math.round(payload.leadFlightMs + frac * 32);
    const bendMag = clamp(18 + rng() * 14, 14, maxUpBend);
    out.push({
      fromX: payload.origin.x + (rng() - 0.5) * 8,
      fromY: clamp(payload.origin.y + (rng() - 0.5) * 10, payload.stageTopY + 6, payload.stageBottomY - 6),
      toX: payload.target.x + (rng() - 0.5) * 6,
      toY: clamp(payload.target.y + (rng() - 0.5) * 8, payload.stageTopY + 6, payload.stageBottomY - 6),
      bend: upSign * bendMag,
      delayMs,
      flightMs,
      size: i === 0 ? 10 : Math.round(7 + rng() * 3),
      color: palette[i % palette.length],
    });
  }
  return out;
};

const ClassicAllyOrb: React.FC<{ orb: AllyOrbSpec }> = React.memo(({ orb }) => {
  const p = useSharedValue(orb.delayMs > 0 ? 0 : 1e-4);

  useEffect(() => {
    const flight = withTiming(1, { duration: fxMs(orb.flightMs), easing: EASE.impact });
    p.value = orb.delayMs > 0 ? withDelay(fxMs(orb.delayMs), flight) : flight;
    return () => cancelAnimation(p);
    // one-shot on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() => {
    const t = p.value;
    const pt = sampleArcPoint(orb.fromX, orb.fromY, orb.toX, orb.toY, t, orb.bend);
    const scale = t < 0.2 ? 0.45 + (t / 0.2) * 0.65 : 1.1 - ((t - 0.2) / 0.8) * 0.22;
    return {
      opacity: t <= 0 || t >= 1 ? 0 : 1,
      transform: [
        { translateX: pt.x - orb.size / 2 },
        { translateY: pt.y - orb.size / 2 },
        { scale },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      testID="coop-ally-particle"
      style={[
        st.orb,
        {
          width: orb.size,
          height: orb.size,
          borderRadius: orb.size / 2,
          backgroundColor: orb.color,
        },
        style,
      ]}
    >
      <View
        style={[
          st.orbCore,
          {
            width: Math.max(2.5, orb.size * 0.34),
            height: Math.max(2.5, orb.size * 0.34),
            borderRadius: orb.size * 0.17,
          },
        ]}
      />
    </Animated.View>
  );
});
ClassicAllyOrb.displayName = 'ClassicAllyOrb';

const ClassicAllyImpact: React.FC<{ payload: StageAllyVolleyPayload }> = React.memo(({ payload }) => {
  const p = useSharedValue(0);
  const size = payload.isBig ? 34 : 28;
  const half = size / 2;
  const cx = payload.target.x;
  const cy = clamp(payload.target.y, payload.stageTopY + half * 0.5, payload.stageBottomY - half * 0.5);

  useEffect(() => {
    p.value = withDelay(
      fxMs(payload.leadFlightMs),
      withTiming(1, { duration: fxMs(ALLY_VOLLEY_IMPACT_TTL_MS), easing: EASE.enter })
    );
    return () => cancelAnimation(p);
    // one-shot on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = t <= 0 || t >= 1 ? 0 : t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55;
    const scale = 0.35 + t * 0.8;
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      testID="coop-ally-impact"
      style={[st.abs, { left: cx - half, top: cy - half, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Polygon points={starPoints(half, half, half * 0.92, half * 0.44, 6)} fill={CREAM_CORE} stroke={SEPIA_INK} strokeWidth={1.3} />
        <Polygon points={starPoints(half, half, half * 0.66, half * 0.3, 6)} fill={payload.profile.primaryColor} />
        <Polygon points={starPoints(half, half, half * 0.32, half * 0.15, 6)} fill={payload.profile.coreColor || CREAM_CORE} />
      </Svg>
    </Animated.View>
  );
});
ClassicAllyImpact.displayName = 'ClassicAllyImpact';

/** Reduced-motion / Effects-OFF stationary color-matched contact pulse (zero travel, meaning kept). */
const ReducedAllyPulse: React.FC<{ payload: StageAllyVolleyPayload }> = React.memo(({ payload }) => {
  const opacity = useSharedValue(0);
  const size = 24;
  const half = size / 2;
  const cx = payload.target.x;
  const cy = clamp(payload.target.y, payload.stageTopY + 8, payload.stageBottomY - 8);

  useEffect(() => {
    const fadeIn = Math.max(48, Math.round(ACCESSIBLE.fadeMs * 0.5));
    const hold = Math.max(64, Math.round(MS.feedback * 0.7));
    const fadeOut = Math.max(64, Math.round(ACCESSIBLE.fadeMs * 0.8));
    opacity.value = withSequence(
      withTiming(0.86, { duration: fxMs(fadeIn), easing: EASE.ui, ...STAYS }),
      withDelay(
        fxMs(hold),
        withTiming(0, { duration: fxMs(fadeOut), easing: EASE.exitSoft, ...STAYS }),
        STAYS.reduceMotion
      )
    );
    return () => cancelAnimation(opacity);
    // one-shot on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      testID="coop-ally-reduced-pulse"
      style={[st.abs, { left: cx - half, top: cy - half, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Polygon points={starPoints(half, half, half * 0.88, half * 0.45, 6)} fill={CREAM_CORE} stroke={SEPIA_INK} strokeWidth={1.2} />
        <Polygon points={starPoints(half, half, half * 0.62, half * 0.32, 6)} fill={payload.profile.primaryColor} />
      </Svg>
    </Animated.View>
  );
});
ReducedAllyPulse.displayName = 'ReducedAllyPulse';

const ClassicAllyVolleyGroup: React.FC<{ payload: StageAllyVolleyPayload }> = React.memo(({ payload }) => {
  const orbs = useMemo(() => buildClassicOrbs(payload), [payload]);
  return (
    <>
      {orbs.map((orb, idx) => (
        <ClassicAllyOrb key={`${payload.id}-o${idx}`} orb={orb} />
      ))}
      <ClassicAllyImpact payload={payload} />
    </>
  );
});
ClassicAllyVolleyGroup.displayName = 'ClassicAllyVolleyGroup';

export interface CoopAllyVolleyOverlayProps {
  volleys: readonly StageAllyVolleyPayload[];
  /** `reduced` = stationary opacity pulse only; `classic` = Reanimated GPU arc particles (Native / Dopamine OFF). */
  mode: 'classic' | 'reduced';
}

export const CoopAllyVolleyOverlay: React.FC<CoopAllyVolleyOverlayProps> = ({ volleys, mode }) => {
  if (volleys.length === 0) return null;
  return (
    <View style={st.layer} pointerEvents="none" testID="coop-ally-volley-overlay">
      {volleys.map(payload =>
        mode === 'reduced' ? (
          <ReducedAllyPulse key={payload.id} payload={payload} />
        ) : (
          <ClassicAllyVolleyGroup key={payload.id} payload={payload} />
        )
      )}
    </View>
  );
};

const st = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 22,
  },
  abs: {
    position: 'absolute',
  },
  orb: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderWidth: 1.5,
    borderColor: SEPIA_INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbCore: {
    backgroundColor: CREAM_CORE,
  },
});

export default CoopAllyVolleyOverlay;
