/** Shared FX animation & cut-paper SVG primitives for `src/adventure/fx/`. */
import React, { useEffect } from 'react';
import {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type EasingFunction,
  type EasingFunctionFactory,
  type SharedValue,
} from 'react-native-reanimated';
import { Path, Polygon, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, STAYS } from '@/utils/motion';
import { fxMs } from './clock';
import type { Point } from './types';

export const ON_MOUNT = 1e-4;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const boxAt = (at: Point, w: number, h = w) => ({ left: at.x - w / 2, top: at.y - h / 2, width: w, height: h });

export const cancelAll = (...svs: SharedValue<number>[]): void => {
  for (const sv of svs) cancelAnimation(sv);
};

export const useScaleStyle = (sv: SharedValue<number>) =>
  useAnimatedStyle(() => ({ transform: [{ scale: sv.value }] }));

export const useProgress = (
  ms: number,
  delay = 0,
  easing: EasingFunction | EasingFunctionFactory = EASE.linear,
  stays = false
): SharedValue<number> => {
  const p = useSharedValue(delay > 0 ? 0 : ON_MOUNT);
  useEffect(() => {
    const timing = withTiming(1, stays ? { duration: fxMs(ms), easing, ...STAYS } : { duration: fxMs(ms), easing });
    p.value = delay > 0 ? withDelay(fxMs(delay), timing, stays ? STAYS.reduceMotion : undefined) : timing;
    return () => cancelAnimation(p);
    // once, on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return p;
};

export const seg = (t: number, xs: number[], ys: number[]): number => {
  'worklet';
  if (t <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (t <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (t - xs[i - 1])) / (xs[i] - xs[i - 1]);
  }
  return ys[ys.length - 1];
};

/** Battery-safe opacity-only infinite pulse gated on `active && shouldAnimate && useAppActive() && !useReducedMotion()` with `cancelAnimation`. */
export const usePulseOpacity = (
  active: boolean,
  shouldAnimate: boolean,
  idleOpacity: number,
  minOpacity: number,
  maxOpacity: number,
  durationMs: number
) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const op = useSharedValue(0);
  const running = active && shouldAnimate && appActive && !reducedMotion;
  useEffect(() => {
    if (!running) { cancelAnimation(op); op.value = active ? idleOpacity : 0; return; }
    op.value = minOpacity;
    op.value = withRepeat(withTiming(maxOpacity, { duration: durationMs, easing: EASE.drift }), -1, true);
    return () => cancelAnimation(op);
  }, [active, running, idleOpacity, minOpacity, maxOpacity, durationMs, op]);
  return useAnimatedStyle(() => ({ opacity: op.value }));
};

export const starPoints = (spikes: number, outer: number, inner: number, cx: number, cy = cx, phaseRad = 0): string => {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / spikes - Math.PI / 2 + phaseRad;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
};

export interface StarTierSpec {
  spikes: number; outer: number; inner: number; fill: string;
  phase?: number; stroke?: string; strokeWidth?: number; shadow?: [dx: number, dy: number, fill: string];
}

export const LayeredStarSvg: React.FC<{ width: number; height?: number; tiers: readonly StarTierSpec[] }> = ({
  width, height = width, tiers,
}) => {
  const cx = width / 2, cy = height / 2;
  return (
    <Svg width={width} height={height}>
      {tiers.map((t, i) => (
        <React.Fragment key={i}>
          {t.shadow && <Polygon points={starPoints(t.spikes, t.outer, t.inner, cx + t.shadow[0], cy + t.shadow[1], t.phase ?? 0)} fill={t.shadow[2]} />}
          <Polygon points={starPoints(t.spikes, t.outer, t.inner, cx, cy, t.phase ?? 0)} fill={t.fill} stroke={t.stroke} strokeWidth={t.strokeWidth} strokeLinejoin={t.stroke ? 'round' : undefined} />
        </React.Fragment>
      ))}
    </Svg>
  );
};

const CLOUD_OUTER = 'M11 31 C6 31 4 25 8 21 C6 15 12 10 18 12 C22 7 31 9 32 16 C37 18 37 27 31 29 C29 33 17 33 11 31 Z';
const CLOUD_MID = 'M12 29 C8 29 7 24 10 20.5 C9 16 14 12 19 13.5 C22.5 9.5 30 11 30.5 17 C34.5 19 34 26 29.5 27.5 C27.5 30.5 17 30.5 12 29 Z';
const CLOUD_INNER = 'M14 25.5 C11.5 25.5 11 22 13.5 19.5 C13 16.5 16.5 14 20 15 C22.5 12.5 27.5 13.5 28 17.5 C30.5 19 30 23.5 27 24.5 C25.5 26.5 17.5 26.5 14 25.5 Z';
const CLOUD_PUFF_HI = 'M13 28 C9.5 28 9 23.5 11.5 20.5 C11 16.5 15 13 19.5 14.5 C22.5 11 29 12.5 29.5 17.5 C33 19.5 32.5 25.5 28.5 27 C26.5 29.5 17.5 29.5 13 28 Z';

export const CloudSvg: React.FC<{ size: number; outerFill: string; midFill?: string; innerFill?: string }> = ({
  size, outerFill, midFill, innerFill,
}) => (
  <Svg width={size} height={size} viewBox="0 0 40 40">
    <Path d={CLOUD_OUTER} fill="rgba(44, 28, 16, 0.2)" transform={midFill ? 'translate(1.8, 2.5)' : 'translate(1.8, 2.4)'} />
    <Path d={CLOUD_OUTER} fill={outerFill} />
    {midFill ? (
      <>
        <Path d={CLOUD_MID} fill="rgba(44, 28, 16, 0.14)" transform="translate(1.2, 1.6)" />
        <Path d={CLOUD_MID} fill={midFill} />
        <Path d={CLOUD_INNER} fill="rgba(44, 28, 16, 0.1)" transform="translate(0.9, 1.2)" />
        <Path d={CLOUD_INNER} fill={innerFill ?? '#FFFDF7'} />
      </>
    ) : (
      <Path d={CLOUD_PUFF_HI} fill="rgba(255, 253, 247, 0.42)" />
    )}
  </Svg>
);
