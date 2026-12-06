/**
 * React Native (iOS & Android) lightweight SVG fallback for `DopamineCanvas`.
 *
 * Uses strictly GPU-composited `transform` + `opacity` one-shot Reanimated
 * timings with `cancelAnimation` cleanup, zero web DOM references, and zero
 * infinite loops so mobile battery stays locked at 0% idle overhead.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Circle, Line, Polygon, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { EASE } from '@/utils/motion';
import { fxMs } from '../clock';
import type { DopamineBurstPayload, DopamineCanvasProps, Point, Rect } from './types';

export type { DopamineCanvasProps };

const DEFAULT_INK = '#161412';
const MAX_NATIVE_SLOTS_PER_BURST = 6;
const MAX_NATIVE_BURSTS = 8;

const centerOf = (r: Rect): Point => ({ x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 });

const starPoints = (cx: number, cy: number, outerR: number, innerR: number, spikes: number): string => {
  const parts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const ang = (i * Math.PI) / spikes - Math.PI * 0.5;
    const rad = i % 2 === 0 ? outerR : innerR;
    parts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
  }
  return parts.join(' ');
};

const NativeBurstLayer: React.FC<{
  burst: DopamineBurstPayload;
  width: number;
  height: number;
}> = React.memo(({ burst, width, height }) => {
  const progress = useSharedValue(0);

  useEffect(() => {
    const ttl = Math.min(520, Math.max(240, burst.profile.particles.ttlMs));
    const timing = withTiming(1, { duration: fxMs(ttl), easing: EASE.enter });
    progress.value = burst.delayMs > 0 ? withDelay(fxMs(burst.delayMs), timing) : timing;
    return () => {
      cancelAnimation(progress);
    };
  }, [burst.delayMs, burst.profile.particles.ttlMs, progress]);

  const animStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const opacity = t <= 0 || t >= 1 ? 0 : t < 0.65 ? 1 : (1 - t) / 0.35;
    const scale = 0.84 + t * 0.28;
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const { profile, sourcePoint, slotRects, isLeadSet } = burst;
  const ink = profile.inkColor || DEFAULT_INK;
  const slots = slotRects.slice(0, MAX_NATIVE_SLOTS_PER_BURST);
  if (slots.length === 0) return null;

  const centers = slots.map(centerOf);
  const triadPoints = isLeadSet && centers.length >= 2
    ? centers.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    : null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFillObject, animStyle]}
    >
      <Svg width={width} height={height} pointerEvents="none">
        {triadPoints && (
          <>
            <Polygon
              points={triadPoints}
              fill="none"
              stroke={ink}
              strokeWidth={6}
              strokeLinejoin="round"
            />
            <Polygon
              points={triadPoints}
              fill="none"
              stroke={profile.primaryColor}
              strokeWidth={3.2}
              strokeLinejoin="round"
            />
          </>
        )}

        {sourcePoint &&
          centers.slice(0, 3).map((pt, idx) => (
            <React.Fragment key={`tether-${idx}`}>
              <Line
                x1={sourcePoint.x}
                y1={sourcePoint.y}
                x2={pt.x}
                y2={pt.y}
                stroke={ink}
                strokeWidth={5.5}
                strokeLinecap="round"
              />
              <Line
                x1={sourcePoint.x}
                y1={sourcePoint.y}
                x2={pt.x}
                y2={pt.y}
                stroke={profile.primaryColor}
                strokeWidth={2.8}
                strokeLinecap="round"
              />
            </React.Fragment>
          ))}

        {slots.map((rect, idx) => {
          const c = centers[idx];
          const unit = Math.max(24, Math.min(rect.w, rect.h));
          const ringR = unit * 0.48;
          return (
            <React.Fragment key={`slot-${idx}`}>
              <Circle
                cx={c.x}
                cy={c.y}
                r={ringR}
                fill="none"
                stroke={ink}
                strokeWidth={5}
              />
              <Circle
                cx={c.x}
                cy={c.y}
                r={ringR}
                fill="none"
                stroke={profile.primaryColor}
                strokeWidth={2.4}
              />
              <Polygon
                points={starPoints(c.x, c.y, unit * 0.34, unit * 0.14, 8)}
                fill={profile.coreColor}
                stroke={ink}
                strokeWidth={2}
                strokeLinejoin="round"
              />
            </React.Fragment>
          );
        })}
      </Svg>
    </Animated.View>
  );
});

NativeBurstLayer.displayName = 'NativeBurstLayer';

export const DopamineCanvas: React.FC<DopamineCanvasProps> = ({
  bursts,
  width,
  height,
  active,
  reduced,
}) => {
  const appActive = useAppActive();

  if (!active || !appActive || reduced || width <= 0 || height <= 0) {
    return null;
  }

  const recentBursts = bursts.slice(-MAX_NATIVE_BURSTS);

  return (
    <View
      testID="dopamine-max-canvas"
      pointerEvents="none"
      style={[styles.overlay, { width, height }]}
    >
      {recentBursts.map(burst => (
        <NativeBurstLayer
          key={burst.id}
          burst={burst}
          width={width}
          height={height}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});

export default DopamineCanvas;
