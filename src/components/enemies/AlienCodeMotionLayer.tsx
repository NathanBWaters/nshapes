import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { Circle, Ellipse, G, Line, Path, Polygon, Rect, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { IDLE_LOOP, seedFromKey } from '@/utils/motion';
import type { AlienCodeMotionEffect } from './alienEnemyTypes';

const TWO_PI = Math.PI * 2;
const TRIAD = IDLE_LOOP.triadPhaseRad;
const INK = '#2C1E12';

const BACK_EFFECT_SET: ReadonlySet<AlienCodeMotionEffect> = new Set([
  'ufo_hover_beam',
  'brain_pulse',
  'lightning_halo',
  'orbiting_cards',
  'orbiting_shapes',
  'standee_pedestal',
]);

const FRONT_EFFECT_SET: ReadonlySet<AlienCodeMotionEffect> = new Set([
  'orbiting_cards',
  'orbiting_shapes',
  'rotating_eye',
  'lightning_halo',
  'musical_notes',
  'spark_burst',
  'dizzy_stars',
]);

export interface AlienCodeMotionLayerProps {
  /** Which depth plane relative to the die-cut alien standee image to render. */
  layer: 'back' | 'front';
  /** Requested lightweight code-animated overlay effects. */
  effects: readonly AlienCodeMotionEffect[];
  /** Avatar box size in px. */
  size: number;
  /** Deterministic seed key (e.g. alien slug) so side-by-side aliens never move in lockstep. */
  seedKey?: string;
  /** Primary overlay accent color. */
  accentColor?: string;
  /** Secondary overlay accent color. */
  secondaryColor?: string;
  /** Automatically injects orbiting cartoon `dizzy_stars` on the front plane when defeated. */
  defeated?: boolean;
  /** Suppresses full-body arena overlays when rendering tight close-up portraits. */
  closeup?: boolean;
  /** Master animation toggle (false = static non-looping fallback with 0 Reanimated hooks). */
  animate?: boolean;
  /** Solid-black silhouette audit mode hides decorative overlays completely. */
  silhouette?: boolean;
  /**
   * Optional shared UI-thread clock (seconds) owned by `AlienStandeeRig` so back + front
   * layers + standee physics share ONE single `useGuardedFrameCallback` loop (0 extra loops).
   */
  clockSec?: SharedValue<number>;
  testID?: string;
}

/** Resolves the exact effects active for a given plane (`back` / `front`), respecting `defeated` & `closeup`. */
export function resolvePlaneEffects(
  effects: readonly AlienCodeMotionEffect[],
  layer: 'back' | 'front',
  defeated: boolean,
  closeup: boolean
): AlienCodeMotionEffect[] {
  const allowed = layer === 'back' ? BACK_EFFECT_SET : FRONT_EFFECT_SET;
  const out: AlienCodeMotionEffect[] = [];

  if (!closeup) {
    for (let i = 0; i < effects.length; i++) {
      const fx = effects[i];
      // `dizzy_stars` is declared in manifest `codeMotionLayers` for every alien's KO state:
      // only render orbiting cartoon stars when the alien is actually defeated!
      if (fx === 'dizzy_stars' && !defeated) continue;
      if (allowed.has(fx) && !out.includes(fx)) {
        out.push(fx);
      }
    }
  } else if (layer === 'front' && defeated) {
    out.push('dizzy_stars');
    return out;
  }

  if (defeated && layer === 'front' && !out.includes('dizzy_stars')) {
    out.push('dizzy_stars');
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Individual Lightweight SVG Primitives (shared between Live & Static modes) */
/* -------------------------------------------------------------------------- */

const MiniNShapesCardSvg: React.FC<{ index: 0 | 1 | 2; cardW: number; cardH: number }> = memo(
  function MiniNShapesCardSvg({ index, cardW, cardH }) {
    const color = index === 0 ? '#EF4444' : index === 1 ? '#10B981' : '#8B5CF6';
    return (
      <Svg width={cardW} height={cardH} viewBox="0 0 24 32">
        <Rect
          x={1.5}
          y={1.5}
          width={21}
          height={29}
          rx={4}
          fill="#FFFDF6"
          stroke={INK}
          strokeWidth={2}
        />
        {index === 0 ? (
          <Rect x={7.5} y={8} width={9} height={16} rx={4.5} fill={color} stroke={INK} strokeWidth={1.2} />
        ) : index === 1 ? (
          <Path
            d="M 8 22 C 6 17 15 15 13 10 C 12 8 15 7 16 10 C 18 15 9 17 11 22 C 12 24 9 25 8 22 Z"
            fill={color}
            stroke={INK}
            strokeWidth={1.2}
          />
        ) : (
          <Polygon
            points="12,7 18,16 12,25 6,16"
            fill={color}
            stroke={INK}
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
        )}
      </Svg>
    );
  }
);

const OrbitingRuneSvg: React.FC<{ index: 0 | 1 | 2; runeSize: number; accent: string; secondary: string }> =
  memo(function OrbitingRuneSvg({ index, runeSize, accent, secondary }) {
    const fill = index === 0 ? '#FB7185' : index === 1 ? accent : secondary;
    return (
      <Svg width={runeSize} height={runeSize} viewBox="0 0 24 24">
        {index === 0 ? (
          <Polygon
            points="12,3 21,12 12,21 3,12"
            fill={fill}
            stroke={INK}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ) : index === 1 ? (
          <Circle cx={12} cy={12} r={8} fill={fill} stroke={INK} strokeWidth={2} />
        ) : (
          <Path
            d="M 14 2 L 6 13 L 12 13 L 10 22 L 18 11 L 12 11 Z"
            fill={fill}
            stroke={INK}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
        )}
      </Svg>
    );
  });

const DizzyStarSvg: React.FC<{ starSize: number }> = memo(function DizzyStarSvg({ starSize }) {
  return (
    <Svg width={starSize} height={starSize} viewBox="0 0 24 24">
      <Polygon
        points="12,2 14.9,8.4 22,9.2 16.6,13.9 18.2,21 12,17.3 5.8,21 7.4,13.9 2,9.2 9.1,8.4"
        fill="#FACC15"
        stroke={INK}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Circle cx={10.5} cy={9.5} r={1.8} fill="#FFFBEB" />
    </Svg>
  );
});

const MusicalNoteSvg: React.FC<{ index: 0 | 1 | 2; noteSize: number }> = memo(
  function MusicalNoteSvg({ index, noteSize }) {
    const fill = index === 0 ? '#FACC15' : index === 1 ? '#FB7185' : '#38BDF8';
    return (
      <Svg width={noteSize} height={noteSize} viewBox="0 0 24 24">
        {index === 1 ? (
          <G>
            <Path
              d="M 8 17 V 6 L 19 4 V 15"
              fill="none"
              stroke={INK}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Ellipse cx={6.2} cy={17.5} rx={3.3} ry={2.4} fill={fill} stroke={INK} strokeWidth={1.6} />
            <Ellipse cx={17.2} cy={15.5} rx={3.3} ry={2.4} fill={fill} stroke={INK} strokeWidth={1.6} />
          </G>
        ) : (
          <G>
            <Path
              d="M 11 17 V 5 C 15 5 18 7 18 10"
              fill="none"
              stroke={INK}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Ellipse cx={8.8} cy={17.5} rx={3.6} ry={2.6} fill={fill} stroke={INK} strokeWidth={1.7} />
          </G>
        )}
      </Svg>
    );
  }
);

const SparkStarSvg: React.FC<{ sparkSize: number; color: string }> = memo(function SparkStarSvg({
  sparkSize,
  color,
}) {
  return (
    <Svg width={sparkSize} height={sparkSize} viewBox="0 0 20 20">
      <Path
        d="M 10 1 L 12.2 7.8 L 19 10 L 12.2 12.2 L 10 19 L 7.8 12.2 L 1 10 L 7.8 7.8 Z"
        fill={color}
        stroke={INK}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </Svg>
  );
});

const LightningBoltSvg: React.FC<{ boltSize: number; color: string }> = memo(
  function LightningBoltSvg({ boltSize, color }) {
    return (
      <Svg width={boltSize} height={boltSize} viewBox="0 0 28 28">
        <Path
          d="M 16 2 L 6 14 L 13 14 L 10 26 L 22 12 L 15 12 Z"
          fill={color}
          stroke={INK}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
);

/* -------------------------------------------------------------------------- */
/* Animated UI-Thread Overlay Units (strictly transform + opacity worklets!)  */
/* -------------------------------------------------------------------------- */

const OrbitingCardNode: React.FC<{
  index: 0 | 1 | 2;
  plane: 'back' | 'front';
  size: number;
  phaseOffset: number;
  clockSec: SharedValue<number>;
}> = memo(function OrbitingCardNode({ index, plane, size, phaseOffset, clockSec }) {
  const cardW = Math.max(11, Math.round(size * 0.2));
  const cardH = Math.max(15, Math.round(cardW * 1.33));
  const rx = size * 0.54;
  const ry = size * 0.17;
  const tiltY = -size * 0.08;
  const baseOffset = phaseOffset + index * TRIAD;
  const isFront = plane === 'front';

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const angle = clockSec.value * 1.45 + baseOffset;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const tx = cosA * rx;
    const ty = sinA * ry + cosA * tiltY;
    let opacity = 0;
    let scale = 0.85;
    if (isFront) {
      if (sinA >= -0.08) {
        opacity = sinA >= 0.08 ? 1 : (sinA + 0.08) / 0.16;
      }
      scale = 0.94 + Math.max(0, sinA) * 0.14;
    } else {
      if (sinA <= 0.08) {
        opacity = sinA <= -0.08 ? 0.76 : ((0.08 - sinA) / 0.16) * 0.76;
      }
      scale = 0.74 + (sinA + 1) * 0.08;
    }
    const rotDeg = cosA * 14;
    return {
      opacity,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rotDeg}deg` },
        { scale },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, animStyle]}>
      <MiniNShapesCardSvg index={index} cardW={cardW} cardH={cardH} />
    </Animated.View>
  );
});

const OrbitingShapeNode: React.FC<{
  index: 0 | 1 | 2;
  plane: 'back' | 'front';
  size: number;
  phaseOffset: number;
  accent: string;
  secondary: string;
  clockSec: SharedValue<number>;
}> = memo(function OrbitingShapeNode({
  index,
  plane,
  size,
  phaseOffset,
  accent,
  secondary,
  clockSec,
}) {
  const runeSize = Math.max(10, Math.round(size * 0.19));
  const rx = size * 0.5;
  const ry = size * 0.19;
  const tiltY = size * 0.09;
  const baseOffset = phaseOffset * 0.7 + index * TRIAD + 0.4;
  const isFront = plane === 'front';

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const angle = clockSec.value * 1.18 + baseOffset;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const tx = cosA * rx;
    const ty = sinA * ry + cosA * tiltY + Math.sin(angle * 2) * size * 0.035;
    let opacity = 0;
    let scale = 0.85;
    if (isFront) {
      if (sinA >= -0.08) {
        opacity = sinA >= 0.08 ? 0.96 : ((sinA + 0.08) / 0.16) * 0.96;
      }
      scale = 0.92 + Math.max(0, sinA) * 0.16;
    } else {
      if (sinA <= 0.08) {
        opacity = sinA <= -0.08 ? 0.7 : ((0.08 - sinA) / 0.16) * 0.7;
      }
      scale = 0.72 + (sinA + 1) * 0.08;
    }
    const rotDeg = ((clockSec.value * 36 + index * 120) % 360) - 180;
    return {
      opacity,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rotDeg}deg` },
        { scale },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, animStyle]}>
      <OrbitingRuneSvg index={index} runeSize={runeSize} accent={accent} secondary={secondary} />
    </Animated.View>
  );
});

const BrainPulseRingNode: React.FC<{
  index: 0 | 1;
  size: number;
  phaseOffset: number;
  accent: string;
  clockSec: SharedValue<number>;
}> = memo(function BrainPulseRingNode({ index, size, phaseOffset, accent, clockSec }) {
  const ringW = Math.max(24, Math.round(size * 0.66));
  const ringH = Math.max(14, Math.round(size * 0.34));
  const baseShift = index * 0.5 + (phaseOffset / TWO_PI) * 0.25;

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.44 + baseShift;
    const u = raw - Math.floor(raw);
    const scale = 0.72 + u * 0.56;
    const ty = -size * 0.24 - u * size * 0.12;
    const opacity = Math.sin(u * Math.PI) * 0.62;
    return {
      opacity,
      transform: [{ translateY: ty }, { scale }],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, animStyle]}>
      <Svg width={ringW} height={ringH} viewBox="0 0 80 42">
        <Ellipse
          cx={40}
          cy={21}
          rx={35}
          ry={15}
          fill="none"
          stroke={accent}
          strokeWidth={3}
          strokeDasharray="8 5"
        />
        <Ellipse
          cx={40}
          cy={21}
          rx={27}
          ry={10.5}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={1.4}
          strokeOpacity={0.75}
        />
      </Svg>
    </Animated.View>
  );
});

const UfoHoverBeamNode: React.FC<{
  size: number;
  phaseOffset: number;
  accent: string;
  clockSec: SharedValue<number>;
}> = memo(function UfoHoverBeamNode({ size, phaseOffset, accent, clockSec }) {
  const beamW = Math.max(28, Math.round(size * 0.76));
  const beamH = Math.max(22, Math.round(size * 0.52));

  const coneStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value + phaseOffset;
    const sx = 0.95 + Math.sin(t * 2.2) * 0.055;
    const op = 0.64 + Math.sin(t * 2.8) * 0.14;
    return {
      opacity: op,
      transform: [{ scaleX: sx }],
    };
  });

  const ring0Style = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.72 + phaseOffset * 0.1;
    const u = raw - Math.floor(raw);
    const ty = (0.42 - u * 0.74) * beamH;
    const sx = 1.06 - u * 0.44;
    const op = Math.sin(u * Math.PI) * 0.82;
    return {
      opacity: op,
      transform: [{ translateY: ty }, { scaleX: sx }],
    };
  });

  const ring1Style = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.72 + phaseOffset * 0.1 + 0.5;
    const u = raw - Math.floor(raw);
    const ty = (0.42 - u * 0.74) * beamH;
    const sx = 1.06 - u * 0.44;
    const op = Math.sin(u * Math.PI) * 0.82;
    return {
      opacity: op,
      transform: [{ translateY: ty }, { scaleX: sx }],
    };
  });

  return (
    <View
      pointerEvents="none"
      testID="alien-motion-ufo-beam"
      style={[
        styles.bottomBeamAnchor,
        {
          width: beamW,
          height: beamH,
          bottom: -Math.round(size * 0.1),
        },
      ]}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, coneStyle]}>
        <Svg width={beamW} height={beamH} viewBox="0 0 100 68">
          <Polygon
            points="30,4 70,4 94,64 6,64"
            fill={accent}
            fillOpacity={0.28}
            stroke={accent}
            strokeWidth={1.6}
            strokeOpacity={0.55}
          />
          <Polygon points="38,4 62,4 78,64 22,64" fill="#FFFFFF" fillOpacity={0.2} />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.centerSlot, ring0Style]}>
        <Svg width={Math.round(beamW * 0.78)} height={12} viewBox="0 0 78 14">
          <Ellipse cx={39} cy={7} rx={34} ry={4.5} fill="none" stroke="#FFFFFF" strokeWidth={2} />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.centerSlot, ring1Style]}>
        <Svg width={Math.round(beamW * 0.78)} height={12} viewBox="0 0 78 14">
          <Ellipse cx={39} cy={7} rx={34} ry={4.5} fill="none" stroke={accent} strokeWidth={2} />
        </Svg>
      </Animated.View>
    </View>
  );
});

const RotatingEyeNode: React.FC<{
  size: number;
  phaseOffset: number;
  accent: string;
  clockSec: SharedValue<number>;
}> = memo(function RotatingEyeNode({ size, phaseOffset, accent, clockSec }) {
  const reticleSize = Math.max(18, Math.round(size * 0.34));
  const scanRange = reticleSize * 0.16;

  const ringStyle = useAnimatedStyle(() => {
    'worklet';
    const deg = ((clockSec.value * 40 + phaseOffset * 28) % 360);
    return {
      transform: [{ rotate: `${deg}deg` }],
    };
  });

  const pupilStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value * 1.35 + phaseOffset;
    const tx = Math.sin(t) * scanRange;
    const ty = Math.sin(t * 2) * scanRange * 0.45;
    const sc = 0.92 + Math.sin(t * 1.7) * 0.1;
    return {
      transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }],
    };
  });

  return (
    <View
      pointerEvents="none"
      testID="alien-motion-rotating-eye"
      style={[
        styles.centerSlot,
        {
          top: Math.round(size * 0.12),
          width: reticleSize,
          height: reticleSize,
        },
      ]}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringStyle]}>
        <Svg width={reticleSize} height={reticleSize} viewBox="0 0 36 36">
          <Circle
            cx={18}
            cy={18}
            r={14}
            fill="none"
            stroke={accent}
            strokeWidth={2}
            strokeDasharray="6 4"
            strokeOpacity={0.85}
          />
          <Line x1={18} y1={1} x2={18} y2={6} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          <Line x1={18} y1={30} x2={18} y2={35} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          <Line x1={1} y1={18} x2={6} y2={18} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          <Line x1={30} y1={18} x2={35} y2={18} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.centerSlot, pupilStyle]}>
        <Svg width={Math.round(reticleSize * 0.48)} height={Math.round(reticleSize * 0.48)} viewBox="0 0 18 18">
          <Circle cx={9} cy={9} r={6} fill={accent} fillOpacity={0.3} stroke={accent} strokeWidth={1.8} />
          <Circle cx={9} cy={9} r={2.3} fill={INK} />
          <Circle cx={7.8} cy={7.6} r={1} fill="#FFFFFF" />
        </Svg>
      </Animated.View>
    </View>
  );
});

const LightningHaloBackNode: React.FC<{
  size: number;
  phaseOffset: number;
  accent: string;
  secondary: string;
  clockSec: SharedValue<number>;
}> = memo(function LightningHaloBackNode({ size, phaseOffset, accent, secondary, clockSec }) {
  const haloSize = Math.round(size * 1.18);

  const outerStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value + phaseOffset;
    const deg = (t * 24) % 360;
    const sc = 0.97 + Math.sin(t * 2.1) * 0.04;
    return {
      opacity: 0.72 + Math.sin(t * 1.7) * 0.14,
      transform: [{ rotate: `${deg}deg` }, { scale: sc }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      testID="alien-motion-lightning-halo-back"
      style={[styles.centerSlot, { width: haloSize, height: haloSize }, outerStyle]}
    >
      <Svg width={haloSize} height={haloSize} viewBox="0 0 120 120">
        <Circle
          cx={60}
          cy={60}
          r={52}
          fill="none"
          stroke={accent}
          strokeWidth={3.2}
          strokeDasharray="14 8"
          strokeOpacity={0.75}
        />
        <Circle
          cx={60}
          cy={60}
          r={44}
          fill="none"
          stroke={secondary}
          strokeWidth={2}
          strokeDasharray="6 10"
          strokeOpacity={0.85}
        />
      </Svg>
    </Animated.View>
  );
});

const LightningBoltArcNode: React.FC<{
  index: 0 | 1 | 2;
  size: number;
  phaseOffset: number;
  accent: string;
  secondary: string;
  clockSec: SharedValue<number>;
}> = memo(function LightningBoltArcNode({
  index,
  size,
  phaseOffset,
  accent,
  secondary,
  clockSec,
}) {
  const boltSize = Math.max(12, Math.round(size * 0.24));
  const color = index === 0 ? '#FACC15' : index === 1 ? '#38BDF8' : accent || secondary;
  const radius = size * 0.48;
  const baseAngle = index * TRIAD - Math.PI / 2;

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const angle = baseAngle + clockSec.value * 0.55 + phaseOffset * 0.3;
    // Gentle <= 1.8Hz crackle pulse (strictly below WCAG 2.3.1 3 flashes/sec limit)
    const pulse = 0.5 + 0.5 * Math.sin(clockSec.value * 8.5 + index * 2.1);
    const tx = Math.cos(angle) * radius;
    const ty = Math.sin(angle) * radius * 0.86;
    const rotDeg = (angle * 180) / Math.PI + 90;
    const sc = 0.8 + pulse * 0.34;
    return {
      opacity: 0.32 + pulse * 0.68,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${rotDeg}deg` }, { scale: sc }],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, animStyle]}>
      <LightningBoltSvg boltSize={boltSize} color={color} />
    </Animated.View>
  );
});

const MusicalNoteNode: React.FC<{
  index: 0 | 1 | 2;
  size: number;
  phaseOffset: number;
  clockSec: SharedValue<number>;
}> = memo(function MusicalNoteNode({ index, size, phaseOffset, clockSec }) {
  const noteSize = Math.max(11, Math.round(size * 0.2));
  const baseX = (index - 1) * size * 0.26;
  const shift = index / 3 + (phaseOffset / TWO_PI) * 0.2;

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.52 + shift;
    const u = raw - Math.floor(raw);
    const tx = baseX + Math.sin(u * TWO_PI + index) * size * 0.08;
    const ty = -size * 0.08 - u * size * 0.42;
    const rotDeg = Math.sin(u * TWO_PI) * 14;
    const sc = 0.76 + Math.sin(u * Math.PI) * 0.3;
    const op = Math.sin(u * Math.PI);
    return {
      opacity: op,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${rotDeg}deg` }, { scale: sc }],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, animStyle]}>
      <MusicalNoteSvg index={index} noteSize={noteSize} />
    </Animated.View>
  );
});

const SparkBurstNode: React.FC<{
  index: 0 | 1 | 2 | 3;
  size: number;
  phaseOffset: number;
  accent: string;
  secondary: string;
  clockSec: SharedValue<number>;
}> = memo(function SparkBurstNode({ index, size, phaseOffset, accent, secondary, clockSec }) {
  const sparkSize = Math.max(10, Math.round(size * 0.17));
  const color = index % 2 === 0 ? secondary : accent;
  const baseAngle = (index * Math.PI) / 2 + Math.PI / 4;
  const baseR = size * 0.36;

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const raw = clockSec.value * 0.85 + index * 0.25 + phaseOffset * 0.12;
    const u = raw - Math.floor(raw);
    const r = baseR + u * size * 0.16;
    const tx = Math.cos(baseAngle) * r;
    const ty = Math.sin(baseAngle) * r * 0.85;
    const sc = 0.55 + Math.sin(u * Math.PI) * 0.6;
    const rotDeg = u * 90;
    const op = Math.sin(u * Math.PI) * 0.92;
    return {
      opacity: op,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${rotDeg}deg` }, { scale: sc }],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, animStyle]}>
      <SparkStarSvg sparkSize={sparkSize} color={color} />
    </Animated.View>
  );
});

const DizzyStarNode: React.FC<{
  index: 0 | 1 | 2;
  size: number;
  phaseOffset: number;
  clockSec: SharedValue<number>;
}> = memo(function DizzyStarNode({ index, size, phaseOffset, clockSec }) {
  const starSize = Math.max(10, Math.round(size * 0.2));
  const rx = size * 0.33;
  const ry = size * 0.085;
  const crownY = -size * 0.38;
  const baseOffset = phaseOffset + index * TRIAD;

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const angle = clockSec.value * 2.75 + baseOffset;
    const tx = Math.cos(angle) * rx;
    const ty = crownY + Math.sin(angle) * ry;
    const depth = (Math.sin(angle) + 1) * 0.5;
    const sc = 0.72 + depth * 0.36;
    const rotDeg = ((clockSec.value * 110 + index * 90) % 360) - 180;
    return {
      opacity: 0.78 + depth * 0.22,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${rotDeg}deg` }, { scale: sc }],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.centerSlot, animStyle]}>
      <DizzyStarSvg starSize={starSize} />
    </Animated.View>
  );
});

const StandeePedestalNode: React.FC<{
  size: number;
  phaseOffset: number;
  clockSec: SharedValue<number>;
}> = memo(function StandeePedestalNode({ size, phaseOffset, clockSec }) {
  const shadowW = Math.max(24, Math.round(size * 0.74));
  const shadowH = Math.max(8, Math.round(size * 0.16));

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const sway = Math.sin(clockSec.value * 1.9 * IDLE_LOOP.goldenSwayRatio + phaseOffset);
    return {
      opacity: 0.84 + sway * 0.08,
      transform: [{ translateX: sway * size * 0.015 }, { scaleX: 1 + sway * 0.03 }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      testID="alien-motion-standee-pedestal"
      style={[
        styles.bottomBeamAnchor,
        {
          width: shadowW,
          height: shadowH,
          bottom: Math.round(size * 0.01),
        },
        animStyle,
      ]}
    >
      <Svg width={shadowW} height={shadowH} viewBox="0 0 84 18">
        <Ellipse cx={42} cy={11} rx={38} ry={5.5} fill="rgba(44, 30, 18, 0.24)" />
        <Line
          x1={18}
          y1={8.5}
          x2={66}
          y2={8.5}
          stroke="#D4C2A4"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
});

/* -------------------------------------------------------------------------- */
/* Zero-Hook Static Fallback Layer (reducedMotion / animate=false)            */
/* -------------------------------------------------------------------------- */

const StaticAlienCodeMotionLayer: React.FC<{
  layer: 'back' | 'front';
  activeEffects: readonly AlienCodeMotionEffect[];
  size: number;
  accent: string;
  secondary: string;
  testID?: string;
}> = memo(function StaticAlienCodeMotionLayer({
  layer,
  activeEffects,
  size,
  accent,
  secondary,
  testID,
}) {
  const has = (fx: AlienCodeMotionEffect) => activeEffects.includes(fx);
  const starSize = Math.max(10, Math.round(size * 0.2));
  const cardW = Math.max(11, Math.round(size * 0.2));
  const cardH = Math.max(15, Math.round(cardW * 1.33));
  const beamW = Math.max(28, Math.round(size * 0.76));
  const beamH = Math.max(22, Math.round(size * 0.52));

  return (
    <View
      pointerEvents="none"
      testID={testID ?? `alien-code-motion-${layer}`}
      style={[StyleSheet.absoluteFill, styles.layerRoot]}
    >
      {layer === 'back' && has('ufo_hover_beam') && (
        <View
          testID="alien-motion-ufo-beam"
          style={[
            styles.bottomBeamAnchor,
            { width: beamW, height: beamH, bottom: -Math.round(size * 0.1), opacity: 0.65 },
          ]}
        >
          <Svg width={beamW} height={beamH} viewBox="0 0 100 68">
            <Polygon points="30,4 70,4 94,64 6,64" fill={accent} fillOpacity={0.26} />
          </Svg>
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
        <View
          testID="alien-motion-standee-pedestal"
          style={[
            styles.bottomBeamAnchor,
            { width: Math.max(24, Math.round(size * 0.74)), height: Math.max(8, Math.round(size * 0.16)), bottom: 1 },
          ]}
        >
          <Svg width={Math.max(24, Math.round(size * 0.74))} height={Math.max(8, Math.round(size * 0.16))} viewBox="0 0 84 18">
            <Ellipse cx={42} cy={11} rx={38} ry={5.5} fill="rgba(44, 30, 18, 0.22)" />
          </Svg>
        </View>
      )}

      {layer === 'front' && has('orbiting_cards') && (
        <View testID="alien-motion-orbiting-cards" style={StyleSheet.absoluteFill}>
          <View style={[styles.centerSlot, { transform: [{ translateX: -size * 0.44 }, { translateY: size * 0.08 }, { rotate: '-10deg' }] }]}>
            <MiniNShapesCardSvg index={0} cardW={cardW} cardH={cardH} />
          </View>
          <View style={[styles.centerSlot, { transform: [{ translateX: size * 0.44 }, { translateY: -size * 0.06 }, { rotate: '10deg' }] }]}>
            <MiniNShapesCardSvg index={2} cardW={cardW} cardH={cardH} />
          </View>
        </View>
      )}

      {layer === 'front' && has('dizzy_stars') && (
        <View testID="alien-motion-dizzy-stars" style={StyleSheet.absoluteFill}>
          <View style={[styles.centerSlot, { transform: [{ translateX: -size * 0.26 }, { translateY: -size * 0.38 }] }]}>
            <DizzyStarSvg starSize={starSize} />
          </View>
          <View style={[styles.centerSlot, { transform: [{ translateX: 0 }, { translateY: -size * 0.44 }, { scale: 1.08 }] }]}>
            <DizzyStarSvg starSize={starSize} />
          </View>
          <View style={[styles.centerSlot, { transform: [{ translateX: size * 0.26 }, { translateY: -size * 0.38 }] }]}>
            <DizzyStarSvg starSize={starSize} />
          </View>
        </View>
      )}
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/* Live UI-Thread Animated Layer (single guarded frame loop if standalone)    */
/* -------------------------------------------------------------------------- */

const CodeMotionClockDriver: React.FC<{
  clockSec: SharedValue<number>;
  active: boolean;
}> = memo(function CodeMotionClockDriver({ clockSec, active }) {
  useGuardedFrameCallback(
    (frameInfo) => {
      'worklet';
      const rawDt = frameInfo.timeSincePreviousFrame;
      const dtSec = rawDt && rawDt > 0 ? (rawDt > 50 ? 0.05 : rawDt * 0.001) : 0.016;
      clockSec.value += dtSec;
    },
    active,
    'AlienCodeMotionLayer'
  );
  return null;
});

const LiveAlienCodeMotionLayer: React.FC<{
  layer: 'back' | 'front';
  activeEffects: readonly AlienCodeMotionEffect[];
  size: number;
  phaseOffset: number;
  accent: string;
  secondary: string;
  externalClockSec?: SharedValue<number>;
  testID?: string;
}> = memo(function LiveAlienCodeMotionLayer({
  layer,
  activeEffects,
  size,
  phaseOffset,
  accent,
  secondary,
  externalClockSec,
  testID,
}) {
  const appActive = useAppActive();
  const localClockSec = useSharedValue(phaseOffset);
  const ownsClock = externalClockSec === undefined;
  const shouldRunOwnLoop = ownsClock && appActive && activeEffects.length > 0;

  const clockSec = externalClockSec ?? localClockSec;
  const has = (fx: AlienCodeMotionEffect) => activeEffects.includes(fx);

  return (
    <View
      pointerEvents="none"
      testID={testID ?? `alien-code-motion-${layer}`}
      style={[StyleSheet.absoluteFill, styles.layerRoot]}
    >
      {ownsClock ? <CodeMotionClockDriver clockSec={localClockSec} active={shouldRunOwnLoop} /> : null}
      {layer === 'back' && has('standee_pedestal') && (
        <StandeePedestalNode size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
      )}

      {layer === 'back' && has('ufo_hover_beam') && (
        <UfoHoverBeamNode size={size} phaseOffset={phaseOffset} accent={accent} clockSec={clockSec} />
      )}

      {layer === 'back' && has('brain_pulse') && (
        <View testID="alien-motion-brain-pulse" style={StyleSheet.absoluteFill}>
          <BrainPulseRingNode index={0} size={size} phaseOffset={phaseOffset} accent={accent} clockSec={clockSec} />
          <BrainPulseRingNode index={1} size={size} phaseOffset={phaseOffset} accent={accent} clockSec={clockSec} />
        </View>
      )}

      {layer === 'back' && has('lightning_halo') && (
        <LightningHaloBackNode
          size={size}
          phaseOffset={phaseOffset}
          accent={accent}
          secondary={secondary}
          clockSec={clockSec}
        />
      )}

      {has('orbiting_cards') && (
        <View
          testID={layer === 'front' ? 'alien-motion-orbiting-cards' : 'alien-motion-orbiting-cards-back'}
          style={StyleSheet.absoluteFill}
        >
          <OrbitingCardNode index={0} plane={layer} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
          <OrbitingCardNode index={1} plane={layer} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
          <OrbitingCardNode index={2} plane={layer} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
        </View>
      )}

      {has('orbiting_shapes') && (
        <View
          testID={layer === 'front' ? 'alien-motion-orbiting-shapes' : 'alien-motion-orbiting-shapes-back'}
          style={StyleSheet.absoluteFill}
        >
          <OrbitingShapeNode
            index={0}
            plane={layer}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
          <OrbitingShapeNode
            index={1}
            plane={layer}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
          <OrbitingShapeNode
            index={2}
            plane={layer}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
        </View>
      )}

      {layer === 'front' && has('rotating_eye') && (
        <RotatingEyeNode size={size} phaseOffset={phaseOffset} accent={accent} clockSec={clockSec} />
      )}

      {layer === 'front' && has('lightning_halo') && (
        <View testID="alien-motion-lightning-halo-front" style={StyleSheet.absoluteFill}>
          <LightningBoltArcNode
            index={0}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
          <LightningBoltArcNode
            index={1}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
          <LightningBoltArcNode
            index={2}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
        </View>
      )}

      {layer === 'front' && has('musical_notes') && (
        <View testID="alien-motion-musical-notes" style={StyleSheet.absoluteFill}>
          <MusicalNoteNode index={0} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
          <MusicalNoteNode index={1} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
          <MusicalNoteNode index={2} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
        </View>
      )}

      {layer === 'front' && has('spark_burst') && (
        <View testID="alien-motion-spark-burst" style={StyleSheet.absoluteFill}>
          <SparkBurstNode
            index={0}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
          <SparkBurstNode
            index={1}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
          <SparkBurstNode
            index={2}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
          <SparkBurstNode
            index={3}
            size={size}
            phaseOffset={phaseOffset}
            accent={accent}
            secondary={secondary}
            clockSec={clockSec}
          />
        </View>
      )}

      {layer === 'front' && has('dizzy_stars') && (
        <View testID="alien-motion-dizzy-stars" style={StyleSheet.absoluteFill}>
          <DizzyStarNode index={0} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
          <DizzyStarNode index={1} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
          <DizzyStarNode index={2} size={size} phaseOffset={phaseOffset} clockSec={clockSec} />
        </View>
      )}
    </View>
  );
});

/**
 * Lightweight GPU-composited back/front overlay renderer for papercraft alien standees.
 *
 * - Strictly UI-thread `transform` & `opacity` only (zero layout thrash, zero allocations).
 * - Automatically suspends when backgrounded (`useAppActive()` via `useGuardedFrameCallback`)
 *   and drops to zero Reanimated hooks when `animate={false}` or OS Reduced Motion is enabled.
 */
export const AlienCodeMotionLayer: React.FC<AlienCodeMotionLayerProps> = memo(
  function AlienCodeMotionLayer({
    layer,
    effects,
    size,
    seedKey = 'alien',
    accentColor = '#38BDF8',
    secondaryColor = '#FACC15',
    defeated = false,
    closeup = false,
    animate = true,
    silhouette = false,
    clockSec,
    testID,
  }) {
    const reducedMotion = useReducedMotion();

    const activeEffects = useMemo(
      () => resolvePlaneEffects(effects, layer, defeated, closeup),
      [effects, layer, defeated, closeup]
    );

    if (silhouette || activeEffects.length === 0) {
      return null;
    }

    if (!animate || reducedMotion) {
      return (
        <StaticAlienCodeMotionLayer
          layer={layer}
          activeEffects={activeEffects}
          size={size}
          accent={accentColor}
          secondary={secondaryColor}
          testID={testID}
        />
      );
    }

    const phaseOffset = ((seedFromKey(seedKey) % 628) / 100);

    return (
      <LiveAlienCodeMotionLayer
        layer={layer}
        activeEffects={activeEffects}
        size={size}
        phaseOffset={phaseOffset}
        accent={accentColor}
        secondary={secondaryColor}
        externalClockSec={clockSec}
        testID={testID}
      />
    );
  }
);

const styles = StyleSheet.create({
  layerRoot: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  centerSlot: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  bottomBeamAnchor: {
    position: 'absolute',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
});

export default AlienCodeMotionLayer;
