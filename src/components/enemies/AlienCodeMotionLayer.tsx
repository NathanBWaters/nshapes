import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Circle, Ellipse, G, Line, Path, Polygon, Rect, Svg } from 'react-native-svg';
import { ClockDriver } from '@/components/creatures/motionHelpers';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { IDLE_LOOP, seedFromKey } from '@/utils/motion';
import type { AlienCodeMotionEffect } from './alienEnemyTypes';

const TWO_PI = Math.PI * 2;
const TRIAD = IDLE_LOOP.triadPhaseRad;
const INK = '#2C1E12';
const IDX2 = [0, 1] as const;
const IDX3 = [0, 1, 2] as const;
const IDX4 = [0, 1, 2, 3] as const;

const BACK_SET: ReadonlySet<AlienCodeMotionEffect> = new Set([
  'ufo_hover_beam', 'brain_pulse', 'lightning_halo', 'orbiting_cards', 'orbiting_shapes', 'standee_pedestal',
]);
const FRONT_SET: ReadonlySet<AlienCodeMotionEffect> = new Set([
  'orbiting_cards', 'orbiting_shapes', 'rotating_eye', 'lightning_halo', 'musical_notes', 'spark_burst', 'dizzy_stars',
]);

export interface AlienCodeMotionLayerProps {
  layer: 'back' | 'front';
  effects: readonly AlienCodeMotionEffect[];
  size: number;
  seedKey?: string;
  accentColor?: string;
  secondaryColor?: string;
  defeated?: boolean;
  closeup?: boolean;
  animate?: boolean;
  silhouette?: boolean;
  clockSec?: SharedValue<number>;
  testID?: string;
}

export function resolvePlaneEffects(
  effects: readonly AlienCodeMotionEffect[], layer: 'back' | 'front', defeated: boolean, closeup: boolean
): AlienCodeMotionEffect[] {
  const allowed = layer === 'back' ? BACK_SET : FRONT_SET;
  const out: AlienCodeMotionEffect[] = [];
  if (!closeup) {
    for (const fx of effects) {
      if (fx === 'dizzy_stars' && !defeated) continue;
      if (allowed.has(fx) && !out.includes(fx)) out.push(fx);
    }
  } else if (layer === 'front' && defeated) {
    return ['dizzy_stars'];
  }
  if (defeated && layer === 'front' && !out.includes('dizzy_stars')) out.push('dizzy_stars');
  return out;
}

interface NodeCtx {
  size: number; phaseOffset: number; accent: string; secondary: string; clockSec: SharedValue<number>;
}

const MiniCardSvg = ({ index, w, h }: { index: 0 | 1 | 2; w: number; h: number }) => {
  const color = index === 0 ? '#EF4444' : index === 1 ? '#10B981' : '#8B5CF6';
  return (
    <Svg width={w} height={h} viewBox="0 0 24 32">
      <Rect x={1.5} y={1.5} width={21} height={29} rx={4} fill="#FFFDF6" stroke={INK} strokeWidth={2} />
      {index === 0 ? <Rect x={7.5} y={8} width={9} height={16} rx={4.5} fill={color} stroke={INK} strokeWidth={1.2} />
        : index === 1 ? <Path d="M 8 22 C 6 17 15 15 13 10 C 12 8 15 7 16 10 C 18 15 9 17 11 22 C 12 24 9 25 8 22 Z" fill={color} stroke={INK} strokeWidth={1.2} />
        : <Polygon points="12,7 18,16 12,25 6,16" fill={color} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />}
    </Svg>
  );
};

const RuneSvg = ({ index, s, accent, secondary }: { index: 0 | 1 | 2; s: number; accent: string; secondary: string }) => {
  const fill = index === 0 ? '#FB7185' : index === 1 ? accent : secondary;
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24">
      {index === 0 ? <Polygon points="12,3 21,12 12,21 3,12" fill={fill} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        : index === 1 ? <Circle cx={12} cy={12} r={8} fill={fill} stroke={INK} strokeWidth={2} />
        : <Path d="M 14 2 L 6 13 L 12 13 L 10 22 L 18 11 L 12 11 Z" fill={fill} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />}
    </Svg>
  );
};

const DizzyStarSvg = ({ s }: { s: number }) => (
  <Svg width={s} height={s} viewBox="0 0 24 24">
    <Polygon points="12,2 14.9,8.4 22,9.2 16.6,13.9 18.2,21 12,17.3 5.8,21 7.4,13.9 2,9.2 9.1,8.4" fill="#FACC15" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <Circle cx={10.5} cy={9.5} r={1.8} fill="#FFFBEB" />
  </Svg>
);

const OrbitNode = memo(function OrbitNode(
  { kind, index, plane, size, phaseOffset, accent, secondary, clockSec }: NodeCtx & { kind: 'card' | 'shape'; index: 0 | 1 | 2; plane: 'back' | 'front' }
) {
  const isCard = kind === 'card';
  const rx = size * (isCard ? 0.54 : 0.5);
  const ry = size * (isCard ? 0.17 : 0.19);
  const tiltY = size * (isCard ? -0.08 : 0.09);
  const speed = isCard ? 1.45 : 1.18;
  const baseOffset = isCard ? phaseOffset + index * TRIAD : phaseOffset * 0.7 + index * TRIAD + 0.4;
  const isFront = plane === 'front';
  const maxOp = isFront ? (isCard ? 1 : 0.96) : (isCard ? 0.76 : 0.7);

  const style = useAnimatedStyle(() => {
    'worklet';
    const angle = clockSec.value * speed + baseOffset;
    const cosA = Math.cos(angle), sinA = Math.sin(angle);
    const ty = sinA * ry + cosA * tiltY + (isCard ? 0 : Math.sin(angle * 2) * size * 0.035);
    let opacity = 0;
    let scale = 0.85;
    if (isFront) {
      if (sinA >= -0.08) opacity = sinA >= 0.08 ? maxOp : ((sinA + 0.08) / 0.16) * maxOp;
      scale = (isCard ? 0.94 : 0.92) + Math.max(0, sinA) * (isCard ? 0.14 : 0.16);
    } else {
      if (sinA <= 0.08) opacity = sinA <= -0.08 ? maxOp : ((0.08 - sinA) / 0.16) * maxOp;
      scale = (isCard ? 0.74 : 0.72) + (sinA + 1) * 0.08;
    }
    const rotDeg = isCard ? cosA * 14 : ((clockSec.value * 36 + index * 120) % 360) - 180;
    return { opacity, transform: [{ translateX: cosA * rx }, { translateY: ty }, { rotate: `${rotDeg}deg` }, { scale }] };
  });

  const w = Math.max(isCard ? 11 : 10, Math.round(size * (isCard ? 0.2 : 0.19)));
  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, style]}>
      {isCard ? <MiniCardSvg index={index} w={w} h={Math.max(15, Math.round(w * 1.33))} /> : <RuneSvg index={index} s={w} accent={accent} secondary={secondary} />}
    </Animated.View>
  );
});

const BrainPulseRing = memo(function BrainPulseRing({ index, size, phaseOffset, accent, clockSec }: NodeCtx & { index: 0 | 1 }) {
  const shift = index * 0.5 + (phaseOffset / TWO_PI) * 0.25;
  const style = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.44 + shift;
    const u = raw - Math.floor(raw);
    return { opacity: Math.sin(u * Math.PI) * 0.62, transform: [{ translateY: -size * 0.24 - u * size * 0.12 }, { scale: 0.72 + u * 0.56 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, style]}>
      <Svg width={Math.max(24, Math.round(size * 0.66))} height={Math.max(14, Math.round(size * 0.34))} viewBox="0 0 80 42">
        <Ellipse cx={40} cy={21} rx={35} ry={15} fill="none" stroke={accent} strokeWidth={3} strokeDasharray="8 5" />
        <Ellipse cx={40} cy={21} rx={27} ry={10.5} fill="none" stroke="#FFFFFF" strokeWidth={1.4} strokeOpacity={0.75} />
      </Svg>
    </Animated.View>
  );
});

const UfoBeamRing = memo(function UfoBeamRing({
  beamW, beamH, shift, stroke, clockSec,
}: { beamW: number; beamH: number; shift: number; stroke: string; clockSec: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.72 + shift;
    const u = raw - Math.floor(raw);
    return { opacity: Math.sin(u * Math.PI) * 0.82, transform: [{ translateY: (0.42 - u * 0.74) * beamH }, { scaleX: 1.06 - u * 0.44 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, style]}>
      <Svg width={Math.round(beamW * 0.78)} height={12} viewBox="0 0 78 14">
        <Ellipse cx={39} cy={7} rx={34} ry={4.5} fill="none" stroke={stroke} strokeWidth={2} />
      </Svg>
    </Animated.View>
  );
});

const UfoBeamNode = memo(function UfoBeamNode({ size, phaseOffset, accent, clockSec }: NodeCtx) {
  const beamW = Math.max(28, Math.round(size * 0.76)), beamH = Math.max(22, Math.round(size * 0.52));
  const coneStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value + phaseOffset;
    return { opacity: 0.64 + Math.sin(t * 2.8) * 0.14, transform: [{ scaleX: 0.95 + Math.sin(t * 2.2) * 0.055 }] };
  });
  return (
    <View pointerEvents="none" testID="alien-motion-ufo-beam" style={[styles.bottomAnchor, { width: beamW, height: beamH, bottom: -Math.round(size * 0.1) }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, coneStyle]}>
        <Svg width={beamW} height={beamH} viewBox="0 0 100 68">
          <Polygon points="30,4 70,4 94,64 6,64" fill={accent} fillOpacity={0.28} stroke={accent} strokeWidth={1.6} strokeOpacity={0.55} />
          <Polygon points="38,4 62,4 78,64 22,64" fill="#FFFFFF" fillOpacity={0.2} />
        </Svg>
      </Animated.View>
      <UfoBeamRing beamW={beamW} beamH={beamH} shift={phaseOffset * 0.1} stroke="#FFFFFF" clockSec={clockSec} />
      <UfoBeamRing beamW={beamW} beamH={beamH} shift={phaseOffset * 0.1 + 0.5} stroke={accent} clockSec={clockSec} />
    </View>
  );
});

const RotatingEyeNode = memo(function RotatingEyeNode({ size, phaseOffset, accent, clockSec }: NodeCtx) {
  const rSize = Math.max(18, Math.round(size * 0.34)), scan = rSize * 0.16;
  const ringStyle = useAnimatedStyle(() => { 'worklet'; return { transform: [{ rotate: `${(clockSec.value * 40 + phaseOffset * 28) % 360}deg` }] }; });
  const pupilStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value * 1.35 + phaseOffset;
    return { transform: [{ translateX: Math.sin(t) * scan }, { translateY: Math.sin(t * 2) * scan * 0.45 }, { scale: 0.92 + Math.sin(t * 1.7) * 0.1 }] };
  });
  const pSize = Math.round(rSize * 0.48);
  return (
    <View pointerEvents="none" testID="alien-motion-rotating-eye" style={[styles.centerSlot, { top: Math.round(size * 0.12), width: rSize, height: rSize }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringStyle]}>
        <Svg width={rSize} height={rSize} viewBox="0 0 36 36">
          <Circle cx={18} cy={18} r={14} fill="none" stroke={accent} strokeWidth={2} strokeDasharray="6 4" strokeOpacity={0.85} />
          <Line x1={18} y1={1} x2={18} y2={6} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          <Line x1={18} y1={30} x2={18} y2={35} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          <Line x1={1} y1={18} x2={6} y2={18} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          <Line x1={30} y1={18} x2={35} y2={18} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.centerSlot, pupilStyle]}>
        <Svg width={pSize} height={pSize} viewBox="0 0 18 18">
          <Circle cx={9} cy={9} r={6} fill={accent} fillOpacity={0.3} stroke={accent} strokeWidth={1.8} />
          <Circle cx={9} cy={9} r={2.3} fill={INK} /><Circle cx={7.8} cy={7.6} r={1} fill="#FFFFFF" />
        </Svg>
      </Animated.View>
    </View>
  );
});

const LightningHaloBack = memo(function LightningHaloBack({ size, phaseOffset, accent, secondary, clockSec }: NodeCtx) {
  const h = Math.round(size * 1.18);
  const style = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value + phaseOffset;
    return { opacity: 0.72 + Math.sin(t * 1.7) * 0.14, transform: [{ rotate: `${(t * 24) % 360}deg` }, { scale: 0.97 + Math.sin(t * 2.1) * 0.04 }] };
  });
  return (
    <Animated.View pointerEvents="none" testID="alien-motion-lightning-halo-back" style={[styles.centerSlot, { width: h, height: h }, style]}>
      <Svg width={h} height={h} viewBox="0 0 120 120">
        <Circle cx={60} cy={60} r={52} fill="none" stroke={accent} strokeWidth={3.2} strokeDasharray="14 8" strokeOpacity={0.75} />
        <Circle cx={60} cy={60} r={44} fill="none" stroke={secondary} strokeWidth={2} strokeDasharray="6 10" strokeOpacity={0.85} />
      </Svg>
    </Animated.View>
  );
});

const LightningBoltNode = memo(function LightningBoltNode({ index, size, phaseOffset, accent, secondary, clockSec }: NodeCtx & { index: 0 | 1 | 2 }) {
  const s = Math.max(12, Math.round(size * 0.24)), r = size * 0.48, baseAngle = index * TRIAD - Math.PI / 2;
  const style = useAnimatedStyle(() => {
    'worklet';
    const angle = baseAngle + clockSec.value * 0.55 + phaseOffset * 0.3;
    const pulse = 0.5 + 0.5 * Math.sin(clockSec.value * 8.5 + index * 2.1);
    return {
      opacity: 0.32 + pulse * 0.68,
      transform: [{ translateX: Math.cos(angle) * r }, { translateY: Math.sin(angle) * r * 0.86 }, { rotate: `${(angle * 180) / Math.PI + 90}deg` }, { scale: 0.8 + pulse * 0.34 }],
    };
  });
  const color = index === 0 ? '#FACC15' : index === 1 ? '#38BDF8' : accent || secondary;
  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, style]}>
      <Svg width={s} height={s} viewBox="0 0 28 28">
        <Path d="M 16 2 L 6 14 L 13 14 L 10 26 L 22 12 L 15 12 Z" fill={color} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
});

const MusicalNoteNode = memo(function MusicalNoteNode({ index, size, phaseOffset, clockSec }: NodeCtx & { index: 0 | 1 | 2 }) {
  const s = Math.max(11, Math.round(size * 0.2)), baseX = (index - 1) * size * 0.26, shift = index / 3 + (phaseOffset / TWO_PI) * 0.2;
  const fill = index === 0 ? '#FACC15' : index === 1 ? '#FB7185' : '#38BDF8';
  const style = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.52 + shift;
    const u = raw - Math.floor(raw), wave = Math.sin(u * Math.PI);
    return {
      opacity: wave,
      transform: [{ translateX: baseX + Math.sin(u * TWO_PI + index) * size * 0.08 }, { translateY: -size * 0.08 - u * size * 0.42 }, { rotate: `${Math.sin(u * TWO_PI) * 14}deg` }, { scale: 0.76 + wave * 0.3 }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, style]}>
      <Svg width={s} height={s} viewBox="0 0 24 24">
        {index === 1 ? (
          <G>
            <Path d="M 8 17 V 6 L 19 4 V 15" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            <Ellipse cx={6.2} cy={17.5} rx={3.3} ry={2.4} fill={fill} stroke={INK} strokeWidth={1.6} />
            <Ellipse cx={17.2} cy={15.5} rx={3.3} ry={2.4} fill={fill} stroke={INK} strokeWidth={1.6} />
          </G>
        ) : (
          <G>
            <Path d="M 11 17 V 5 C 15 5 18 7 18 10" fill="none" stroke={INK} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            <Ellipse cx={8.8} cy={17.5} rx={3.6} ry={2.6} fill={fill} stroke={INK} strokeWidth={1.7} />
          </G>
        )}
      </Svg>
    </Animated.View>
  );
});

const SparkBurstNode = memo(function SparkBurstNode({ index, size, phaseOffset, accent, secondary, clockSec }: NodeCtx & { index: 0 | 1 | 2 | 3 }) {
  const s = Math.max(10, Math.round(size * 0.17)), angle = (index * Math.PI) / 2 + Math.PI / 4, baseR = size * 0.36;
  const style = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.85 + index * 0.25 + phaseOffset * 0.12;
    const u = raw - Math.floor(raw), r = baseR + u * size * 0.16, wave = Math.sin(u * Math.PI);
    return { opacity: wave * 0.92, transform: [{ translateX: Math.cos(angle) * r }, { translateY: Math.sin(angle) * r * 0.85 }, { rotate: `${u * 90}deg` }, { scale: 0.55 + wave * 0.6 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, style]}>
      <Svg width={s} height={s} viewBox="0 0 20 20">
        <Path d="M 10 1 L 12.2 7.8 L 19 10 L 12.2 12.2 L 10 19 L 7.8 12.2 L 1 10 L 7.8 7.8 Z" fill={index % 2 === 0 ? secondary : accent} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
});

const DizzyStarNode = memo(function DizzyStarNode({ index, size, phaseOffset, clockSec }: NodeCtx & { index: 0 | 1 | 2 }) {
  const s = Math.max(10, Math.round(size * 0.2)), rx = size * 0.33, ry = size * 0.085, crownY = -size * 0.38, baseOffset = phaseOffset + index * TRIAD;
  const style = useAnimatedStyle(() => {
    'worklet';
    const angle = clockSec.value * 2.75 + baseOffset, depth = (Math.sin(angle) + 1) * 0.5;
    return {
      opacity: 0.78 + depth * 0.22,
      transform: [{ translateX: Math.cos(angle) * rx }, { translateY: crownY + Math.sin(angle) * ry }, { rotate: `${((clockSec.value * 110 + index * 90) % 360) - 180}deg` }, { scale: 0.72 + depth * 0.36 }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.centerSlot, style]}><DizzyStarSvg s={s} /></Animated.View>;
});

const StandeePedestalNode = memo(function StandeePedestalNode({ size, phaseOffset, clockSec }: NodeCtx) {
  const w = Math.max(24, Math.round(size * 0.74)), h = Math.max(8, Math.round(size * 0.16));
  const style = useAnimatedStyle(() => {
    'worklet';
    const sway = Math.sin(clockSec.value * 1.9 * IDLE_LOOP.goldenSwayRatio + phaseOffset);
    return { opacity: 0.84 + sway * 0.08, transform: [{ translateX: sway * size * 0.015 }, { scaleX: 1 + sway * 0.03 }] };
  });
  return (
    <Animated.View pointerEvents="none" testID="alien-motion-standee-pedestal" style={[styles.bottomAnchor, { width: w, height: h, bottom: Math.round(size * 0.01) }, style]}>
      <Svg width={w} height={h} viewBox="0 0 84 18">
        <Ellipse cx={42} cy={11} rx={38} ry={5.5} fill="rgba(44, 30, 18, 0.24)" />
        <Line x1={18} y1={8.5} x2={66} y2={8.5} stroke="#D4C2A4" strokeWidth={1.6} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
});

const StaticAlienCodeMotionLayer = memo(function StaticAlienCodeMotionLayer({
  layer, activeEffects, size, accent, secondary, testID,
}: { layer: 'back' | 'front'; activeEffects: readonly AlienCodeMotionEffect[]; size: number; accent: string; secondary: string; testID?: string }) {
  const has = (fx: AlienCodeMotionEffect) => activeEffects.includes(fx);
  const starSize = Math.max(10, Math.round(size * 0.2));
  const cardW = Math.max(11, Math.round(size * 0.2)), cardH = Math.max(15, Math.round(cardW * 1.33));
  const beamW = Math.max(28, Math.round(size * 0.76)), beamH = Math.max(22, Math.round(size * 0.52));
  const pedW = Math.max(24, Math.round(size * 0.74)), pedH = Math.max(8, Math.round(size * 0.16));

  return (
    <View pointerEvents="none" testID={testID ?? `alien-code-motion-${layer}`} style={[StyleSheet.absoluteFill, styles.layerRoot]}>
      {layer === 'back' && has('ufo_hover_beam') && (
        <View testID="alien-motion-ufo-beam" style={[styles.bottomAnchor, { width: beamW, height: beamH, bottom: -Math.round(size * 0.1), opacity: 0.65 }]}>
          <Svg width={beamW} height={beamH} viewBox="0 0 100 68"><Polygon points="30,4 70,4 94,64 6,64" fill={accent} fillOpacity={0.26} /></Svg>
        </View>
      )}
      {layer === 'back' && has('brain_pulse') && (
        <View style={[styles.centerSlot, { transform: [{ translateY: -size * 0.28 }], opacity: 0.45 }]}>
          <Svg width={Math.max(24, Math.round(size * 0.66))} height={Math.max(14, Math.round(size * 0.34))} viewBox="0 0 80 42">
            <Ellipse cx={40} cy={21} rx={34} ry={14} fill="none" stroke={accent} strokeWidth={2.5} strokeDasharray="8 5" />
          </Svg>
        </View>
      )}
      {layer === 'back' && has('lightning_halo') && (
        <View testID="alien-motion-lightning-halo-back" style={[styles.centerSlot, { opacity: 0.65 }]}>
          <Svg width={Math.round(size * 1.15)} height={Math.round(size * 1.15)} viewBox="0 0 120 120">
            <Circle cx={60} cy={60} r={50} fill="none" stroke={accent} strokeWidth={3} strokeDasharray="14 8" />
            <Circle cx={60} cy={60} r={42} fill="none" stroke={secondary} strokeWidth={2} strokeDasharray="6 10" />
          </Svg>
        </View>
      )}
      {layer === 'back' && has('standee_pedestal') && (
        <View testID="alien-motion-standee-pedestal" style={[styles.bottomAnchor, { width: pedW, height: pedH, bottom: 1 }]}>
          <Svg width={pedW} height={pedH} viewBox="0 0 84 18"><Ellipse cx={42} cy={11} rx={38} ry={5.5} fill="rgba(44, 30, 18, 0.22)" /></Svg>
        </View>
      )}
      {layer === 'front' && has('orbiting_cards') && (
        <View testID="alien-motion-orbiting-cards" style={StyleSheet.absoluteFill}>
          <View style={[styles.centerSlot, { transform: [{ translateX: -size * 0.44 }, { translateY: size * 0.08 }, { rotate: '-10deg' }] }]}><MiniCardSvg index={0} w={cardW} h={cardH} /></View>
          <View style={[styles.centerSlot, { transform: [{ translateX: size * 0.44 }, { translateY: -size * 0.06 }, { rotate: '10deg' }] }]}><MiniCardSvg index={2} w={cardW} h={cardH} /></View>
        </View>
      )}
      {layer === 'front' && has('dizzy_stars') && (
        <View testID="alien-motion-dizzy-stars" style={StyleSheet.absoluteFill}>
          <View style={[styles.centerSlot, { transform: [{ translateX: -size * 0.26 }, { translateY: -size * 0.38 }] }]}><DizzyStarSvg s={starSize} /></View>
          <View style={[styles.centerSlot, { transform: [{ translateX: 0 }, { translateY: -size * 0.44 }, { scale: 1.08 }] }]}><DizzyStarSvg s={starSize} /></View>
          <View style={[styles.centerSlot, { transform: [{ translateX: size * 0.26 }, { translateY: -size * 0.38 }] }]}><DizzyStarSvg s={starSize} /></View>
        </View>
      )}
    </View>
  );
});

const LiveAlienCodeMotionLayer = memo(function LiveAlienCodeMotionLayer({
  layer, activeEffects, size, phaseOffset, accent, secondary, externalClockSec, testID,
}: { layer: 'back' | 'front'; activeEffects: readonly AlienCodeMotionEffect[]; size: number; phaseOffset: number; accent: string; secondary: string; externalClockSec?: SharedValue<number>; testID?: string }) {
  const appActive = useAppActive();
  const localClockSec = useSharedValue(phaseOffset);
  const ownsClock = externalClockSec === undefined;
  const ctx: NodeCtx = { size, phaseOffset, accent, secondary, clockSec: externalClockSec ?? localClockSec };
  const has = (fx: AlienCodeMotionEffect) => activeEffects.includes(fx);

  return (
    <View pointerEvents="none" testID={testID ?? `alien-code-motion-${layer}`} style={[StyleSheet.absoluteFill, styles.layerRoot]}>
      {ownsClock ? <ClockDriver clockSec={localClockSec} active={appActive && activeEffects.length > 0} /> : null}
      {layer === 'back' && has('standee_pedestal') && <StandeePedestalNode {...ctx} />}
      {layer === 'back' && has('ufo_hover_beam') && <UfoBeamNode {...ctx} />}
      {layer === 'back' && has('brain_pulse') && (
        <View testID="alien-motion-brain-pulse" style={StyleSheet.absoluteFill}>
          {IDX2.map((i) => <BrainPulseRing key={i} index={i} {...ctx} />)}
        </View>
      )}
      {layer === 'back' && has('lightning_halo') && <LightningHaloBack {...ctx} />}
      {has('orbiting_cards') && (
        <View testID={layer === 'front' ? 'alien-motion-orbiting-cards' : 'alien-motion-orbiting-cards-back'} style={StyleSheet.absoluteFill}>
          {IDX3.map((i) => <OrbitNode key={i} kind="card" index={i} plane={layer} {...ctx} />)}
        </View>
      )}
      {has('orbiting_shapes') && (
        <View testID={layer === 'front' ? 'alien-motion-orbiting-shapes' : 'alien-motion-orbiting-shapes-back'} style={StyleSheet.absoluteFill}>
          {IDX3.map((i) => <OrbitNode key={i} kind="shape" index={i} plane={layer} {...ctx} />)}
        </View>
      )}
      {layer === 'front' && has('rotating_eye') && <RotatingEyeNode {...ctx} />}
      {layer === 'front' && has('lightning_halo') && (
        <View testID="alien-motion-lightning-halo-front" style={StyleSheet.absoluteFill}>
          {IDX3.map((i) => <LightningBoltNode key={i} index={i} {...ctx} />)}
        </View>
      )}
      {layer === 'front' && has('musical_notes') && (
        <View testID="alien-motion-musical-notes" style={StyleSheet.absoluteFill}>
          {IDX3.map((i) => <MusicalNoteNode key={i} index={i} {...ctx} />)}
        </View>
      )}
      {layer === 'front' && has('spark_burst') && (
        <View testID="alien-motion-spark-burst" style={StyleSheet.absoluteFill}>
          {IDX4.map((i) => <SparkBurstNode key={i} index={i} {...ctx} />)}
        </View>
      )}
      {layer === 'front' && has('dizzy_stars') && (
        <View testID="alien-motion-dizzy-stars" style={StyleSheet.absoluteFill}>
          {IDX3.map((i) => <DizzyStarNode key={i} index={i} {...ctx} />)}
        </View>
      )}
    </View>
  );
});

export const AlienCodeMotionLayer: React.FC<AlienCodeMotionLayerProps> = memo(function AlienCodeMotionLayer({
  layer, effects, size, seedKey = 'alien', accentColor = '#38BDF8', secondaryColor = '#FACC15',
  defeated = false, closeup = false, animate = true, silhouette = false, clockSec, testID,
}) {
  const reducedMotion = useReducedMotion();
  const activeEffects = useMemo(() => resolvePlaneEffects(effects, layer, defeated, closeup), [effects, layer, defeated, closeup]);
  if (silhouette || activeEffects.length === 0) return null;
  if (!animate || reducedMotion) {
    return <StaticAlienCodeMotionLayer layer={layer} activeEffects={activeEffects} size={size} accent={accentColor} secondary={secondaryColor} testID={testID} />;
  }
  return (
    <LiveAlienCodeMotionLayer
      layer={layer} activeEffects={activeEffects} size={size} phaseOffset={(seedFromKey(seedKey) % 628) / 100}
      accent={accentColor} secondary={secondaryColor} externalClockSec={clockSec} testID={testID}
    />
  );
});

const styles = StyleSheet.create({
  layerRoot: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  centerSlot: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  bottomAnchor: { position: 'absolute', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
});

export default AlienCodeMotionLayer;
