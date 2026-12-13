/** Stage-only Co-Op Ally Particle Volley overlay (classic Reanimated GPU arcs & reduced-motion pulse). */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { PAPER } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, STAYS, sampleArcPoint } from '@/utils/motion';
import { fxMs } from './clock';
import { ALLY_VOLLEY_IMPACT_TTL_MS } from './coopAllyVolley';
import { createSeededRng, type StageAllyVolleyPayload } from './dopamineMax';
import { boxAt, clamp, LayeredStarSvg, useProgress } from './fxShared';

const RAINBOW_COLORS = ['#D94826', '#F29D2E', '#FAD54A', '#246960', '#2B79B8', '#8E62B8'] as const;
const SEPIA_INK = PAPER.ink;
const CREAM_CORE = '#FFF8E4';

interface AllyOrbSpec { fromX: number; fromY: number; toX: number; toY: number; bend: number; delayMs: number; flightMs: number; size: number; color: string }

const buildClassicOrbs = (payload: StageAllyVolleyPayload): AllyOrbSpec[] => {
  const rng = createSeededRng((payload.seed ^ 0x517cc1b7) >>> 0);
  const palette = payload.isRainbow ? RAINBOW_COLORS : payload.profile.particles.palette?.length ? payload.profile.particles.palette : [payload.profile.primaryColor, payload.profile.secondaryColor];
  const count = clamp(payload.count, 3, 6);
  const dx = payload.target.x - payload.origin.x;
  const upSign = dx / (Math.hypot(dx, payload.target.y - payload.origin.y) || 1) >= 0 ? -1 : 1;
  const maxUpBend = clamp((payload.origin.y + payload.target.y) * 0.5 - payload.stageTopY - 6, 14, 34);
  return Array.from({ length: count }, (_, i) => {
    const frac = count > 1 ? i / (count - 1) : 0;
    return {
      fromX: payload.origin.x + (rng() - 0.5) * 8,
      fromY: clamp(payload.origin.y + (rng() - 0.5) * 10, payload.stageTopY + 6, payload.stageBottomY - 6),
      toX: payload.target.x + (rng() - 0.5) * 6,
      toY: clamp(payload.target.y + (rng() - 0.5) * 8, payload.stageTopY + 6, payload.stageBottomY - 6),
      bend: upSign * clamp(18 + rng() * 14, 14, maxUpBend),
      delayMs: Math.round(frac * 44),
      flightMs: i === 0 ? payload.leadFlightMs : Math.round(payload.leadFlightMs + frac * 32),
      size: i === 0 ? 10 : Math.round(7 + rng() * 3),
      color: palette[i % palette.length],
    };
  });
};

const ClassicAllyOrb: React.FC<{ orb: AllyOrbSpec }> = React.memo(({ orb }) => {
  const p = useProgress(orb.flightMs, orb.delayMs, EASE.impact);
  const style = useAnimatedStyle(() => {
    const t = p.value, pt = sampleArcPoint(orb.fromX, orb.fromY, orb.toX, orb.toY, t, orb.bend);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : 1,
      transform: [{ translateX: pt.x - orb.size / 2 }, { translateY: pt.y - orb.size / 2 }, { scale: t < 0.2 ? 0.45 + (t / 0.2) * 0.65 : 1.1 - ((t - 0.2) / 0.8) * 0.22 }],
    };
  });
  const coreSz = Math.max(2.5, orb.size * 0.34);
  return (
    <Animated.View pointerEvents="none" testID="coop-ally-particle" style={[st.orb, { width: orb.size, height: orb.size, borderRadius: orb.size / 2, backgroundColor: orb.color }, style]}>
      <View style={[st.orbCore, { width: coreSz, height: coreSz, borderRadius: orb.size * 0.17 }]} />
    </Animated.View>
  );
});
ClassicAllyOrb.displayName = 'ClassicAllyOrb';

const ClassicAllyImpact: React.FC<{ payload: StageAllyVolleyPayload }> = React.memo(({ payload }) => {
  const p = useProgress(ALLY_VOLLEY_IMPACT_TTL_MS, payload.leadFlightMs, EASE.enter);
  const size = payload.isBig ? 34 : 28, half = size / 2;
  const cy = clamp(payload.target.y, payload.stageTopY + half * 0.5, payload.stageBottomY - half * 0.5);
  const style = useAnimatedStyle(() => ({
    opacity: p.value <= 0 || p.value >= 1 ? 0 : p.value < 0.45 ? 1 : 1 - (p.value - 0.45) / 0.55,
    transform: [{ scale: 0.35 + p.value * 0.8 }],
  }));
  return (
    <Animated.View pointerEvents="none" testID="coop-ally-impact" style={[st.abs, boxAt({ x: payload.target.x, y: cy }, size), style]}>
      <LayeredStarSvg width={size} tiers={[{ spikes: 6, outer: half * 0.92, inner: half * 0.44, fill: CREAM_CORE, stroke: SEPIA_INK, strokeWidth: 1.3 }, { spikes: 6, outer: half * 0.66, inner: half * 0.3, fill: payload.profile.primaryColor }, { spikes: 6, outer: half * 0.32, inner: half * 0.15, fill: payload.profile.coreColor || CREAM_CORE }]} />
    </Animated.View>
  );
});
ClassicAllyImpact.displayName = 'ClassicAllyImpact';

const ReducedAllyPulse: React.FC<{ payload: StageAllyVolleyPayload }> = React.memo(({ payload }) => {
  const opacity = useSharedValue(0);
  const size = 24, half = size / 2, cy = clamp(payload.target.y, payload.stageTopY + 8, payload.stageBottomY - 8);
  useEffect(() => {
    opacity.value = withSequence(
      withTiming(0.86, { duration: fxMs(Math.max(48, Math.round(ACCESSIBLE.fadeMs * 0.5))), easing: EASE.ui, ...STAYS }),
      withDelay(fxMs(Math.max(64, Math.round(MS.feedback * 0.7))), withTiming(0, { duration: fxMs(Math.max(64, Math.round(ACCESSIBLE.fadeMs * 0.8))), easing: EASE.exitSoft, ...STAYS }), STAYS.reduceMotion)
    );
    return () => cancelAnimation(opacity);
    // one-shot on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View pointerEvents="none" testID="coop-ally-reduced-pulse" style={[st.abs, boxAt({ x: payload.target.x, y: cy }, size), style]}>
      <LayeredStarSvg width={size} tiers={[{ spikes: 6, outer: half * 0.88, inner: half * 0.45, fill: CREAM_CORE, stroke: SEPIA_INK, strokeWidth: 1.2 }, { spikes: 6, outer: half * 0.62, inner: half * 0.32, fill: payload.profile.primaryColor }]} />
    </Animated.View>
  );
});
ReducedAllyPulse.displayName = 'ReducedAllyPulse';

const ClassicAllyVolleyGroup: React.FC<{ payload: StageAllyVolleyPayload }> = React.memo(({ payload }) => {
  const orbs = useMemo(() => buildClassicOrbs(payload), [payload]);
  return (
    <>
      {orbs.map((orb, idx) => <ClassicAllyOrb key={`${payload.id}-o${idx}`} orb={orb} />)}
      <ClassicAllyImpact payload={payload} />
    </>
  );
});
ClassicAllyVolleyGroup.displayName = 'ClassicAllyVolleyGroup';

export interface CoopAllyVolleyOverlayProps { volleys: readonly StageAllyVolleyPayload[]; mode: 'classic' | 'reduced' }

export const CoopAllyVolleyOverlay: React.FC<CoopAllyVolleyOverlayProps> = ({ volleys, mode }) =>
  volleys.length === 0 ? null : (
    <View style={st.layer} pointerEvents="none" testID="coop-ally-volley-overlay">
      {volleys.map(p => (mode === 'reduced' ? <ReducedAllyPulse key={p.id} payload={p} /> : <ClassicAllyVolleyGroup key={p.id} payload={p} />))}
    </View>
  );

const st = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, zIndex: 22 },
  abs: { position: 'absolute' },
  orb: { position: 'absolute', left: 0, top: 0, borderWidth: 1.5, borderColor: SEPIA_INK, alignItems: 'center', justifyContent: 'center' },
  orbCore: { backgroundColor: CREAM_CORE },
});

export default CoopAllyVolleyOverlay;
