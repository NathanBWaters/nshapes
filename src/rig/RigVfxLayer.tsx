import React, { memo } from 'react';
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { Circle, Ellipse, G, Line, Path, Svg } from 'react-native-svg';
import { MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK } from './mannequin';
import type { RigVfxKind } from './types';

/* -------------------------------------------------------------------------- */
/* Zero-Allocation Rig-Local Cartoon Motion VFX Buffer                        */
/* -------------------------------------------------------------------------- */

export const VFX_CODE: Readonly<Record<RigVfxKind, number>> = {
  dust_puff: 1,
  smear_slash: 2,
  smear_wave: 3,
  music_notes: 4,
  sparkle_burst: 5,
  sweat_launch: 6,
  parry_flash: 7,
  heart_pop: 8,
};

/**
 * 12-float 2-channel SharedValue mutated strictly in-place inside SkeletalRigRenderer's single frame callback:
 * - Slot A (`[0..5]`): Ground `dust_puff` channel (`[kind=1, progress01, side, durSec, elapsedSec, intensity]`)
 * - Slot B (`[6..11]`): Air VFX channel (`[kind=2..8, progress01, side, durSec, elapsedSec, intensity]`)
 * Keeping ground dust and air effects in separate slots guarantees takeoff/landing dust puffs NEVER
 * overwrite floating music notes, sparkles, sweat launches, smears, parry flashes, or hearts!
 */
export function makeEmptyVfxBuffer(): number[] {
  return [0, 1, 0, 0.48, 1, 1, 0, 1, 0, 0.68, 1, 1];
}

export interface RigVfxLayerProps {
  vfxBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  unit: number;
  silhouette?: boolean;
  lightweight?: boolean;
}

const WEB_WILL_CHANGE: ViewStyle | undefined =
  Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : undefined;

/**
 * Lightweight GPU-composited cartoon motion VFX layer (`RigVfxLayer.tsx`):
 * Renders takeoff/landing foot dust puffs, 1–2f strike/wave smear arcs, floating music notes,
 * radial sparkle bursts, panic sweat launches, golden parry flashes, and floating pet hearts
 * — driven strictly from SkeletalRigRenderer's single UI-thread clock (zero extra loops!).
 */
export const RigVfxLayer: React.FC<RigVfxLayerProps> = memo(function RigVfxLayer({
  vfxBuf,
  frameTick,
  unit,
  silhouette = false,
  lightweight = false,
}) {
  const dustAnchorY = (91.0 - 50) * unit;
  const centerDustLeftX = (36 - 50) * unit;
  const centerDustRightX = (64 - 50) * unit;

  // 1. Foot Dust Puffs (Slot A [0..5]: chalk-white clouds expanding boldly off groundY=91.5)
  const dustLeftStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[0] !== 1 || v[1] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[1];
    const ease = 1 - (1 - u) * (1 - u);
    const op = u < 0.16 ? (u / 0.16) * 0.96 : (1 - (u - 0.16) / 0.84) * 0.96;
    return {
      opacity: op,
      transform: [
        { translateX: -ease * 13 * unit + centerDustLeftX },
        { translateY: -ease * 5.2 * unit + dustAnchorY },
        { scale: 0.52 + ease * 0.85 },
        { translateX: -centerDustLeftX },
        { translateY: -dustAnchorY },
      ],
    };
  });

  const dustRightStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[0] !== 1 || v[1] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[1];
    const ease = 1 - (1 - u) * (1 - u);
    const op = u < 0.16 ? (u / 0.16) * 0.96 : (1 - (u - 0.16) / 0.84) * 0.96;
    return {
      opacity: op,
      transform: [
        { translateX: ease * 13 * unit + centerDustRightX },
        { translateY: -ease * 5.2 * unit + dustAnchorY },
        { scale: 0.52 + ease * 0.85 },
        { translateX: -centerDustRightX },
        { translateY: -dustAnchorY },
      ],
    };
  });

  // 2. Curved Strike Smear Slash (Slot B [6..11]: crisp anime/Disney swoosh!)
  const smearSlashStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 2 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const side = v[8] === 0 ? 1 : v[8];
    const op = u < 0.25 ? 0.96 : Math.max(0, (1 - (u - 0.25) / 0.75) * 0.96);
    const sweep = -26 + u * 48;
    return {
      opacity: op,
      transform: [
        { translateX: side * 8 * unit },
        { scaleX: side },
        { rotate: `${sweep}deg` },
        { scale: 0.88 + u * 0.34 },
      ],
    };
  });

  // 3. Cheerful Overhead Wave Smear Echo Lines (Slot B [6..11])
  const smearWaveStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 3 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8);
    return {
      opacity: op * 0.92,
      transform: [
        { translateY: -u * 5.5 * unit },
        { scale: 0.94 + u * 0.2 },
      ],
    };
  });

  // 4. Floating Music Notes (Slot B [6..11]: two vivid staggered notes riding opposite S-arcs!)
  const musicNote1Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 4 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.14 ? u / 0.14 : u > 0.74 ? (1 - u) / 0.26 : 1;
    return {
      opacity: op,
      transform: [
        { translateX: (-22 + Math.sin(u * Math.PI * 2) * 3.8) * unit },
        { translateY: (-8 - u * 18) * unit },
        { rotate: `${Math.sin(u * Math.PI * 2) * 14}deg` },
        { scale: 0.88 + u * 0.42 },
      ],
    };
  });

  const musicNote2Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 4 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.2 ? u / 0.2 : u > 0.78 ? (1 - u) / 0.22 : 1;
    return {
      opacity: op,
      transform: [
        { translateX: (24 - Math.sin(u * Math.PI * 2) * 3.8) * unit },
        { translateY: (-5 - u * 19) * unit },
        { rotate: `${-Math.sin(u * Math.PI * 2) * 14}deg` },
        { scale: 0.82 + u * 0.44 },
      ],
    };
  });

  // 5. Radial Sparkle Burst (Slot B [6..11]: vivid golden 4-point cartoon stars popping outward)
  const sparkleBurstStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 5 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const ease = 1 - (1 - u) * (1 - u);
    const op = u < 0.14 ? u / 0.14 : u > 0.7 ? (1 - u) / 0.3 : 1;
    return {
      opacity: op,
      transform: [
        { scale: 0.62 + ease * 0.72 },
        { rotate: `${ease * 22}deg` },
      ],
    };
  });

  // 6. Panic Sweat Launch (Slot B [6..11]: droplets flinging out from crown on slip/oops!)
  const sweatLaunchStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 6 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.15 ? 1 : Math.max(0, 1 - (u - 0.15) / 0.85);
    const arcY = -u * 13 + u * u * 15;
    return {
      opacity: op,
      transform: [
        { translateY: arcY * unit },
        { scale: 0.82 + u * 0.48 },
      ],
    };
  });

  // 7. Golden Parry Impact Starburst (Slot B [6..11])
  const parryFlashStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 7 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.2 ? 1 : Math.max(0, 1 - (u - 0.2) / 0.8);
    return {
      opacity: op,
      transform: [
        { translateX: 24 * unit },
        { translateY: -6 * unit },
        { rotate: `${u * 40}deg` },
        { scale: 0.5 + (1 - (1 - u) * (1 - u)) * 0.95 },
      ],
    };
  });

  // 8. Floating Pet / Heal Hearts (Slot B [6..11])
  const heartPopStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 8 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.16 ? u / 0.16 : u > 0.74 ? (1 - u) / 0.26 : 1;
    return {
      opacity: op,
      transform: [
        { translateX: Math.sin(u * Math.PI * 2) * 3.5 * unit },
        { translateY: (-8 - u * 17) * unit },
        { scale: 0.82 + u * 0.42 },
      ],
    };
  });

  if (silhouette || lightweight) return null;

  return (
    <>
      {/* 1. Foot Dust Puffs (Chalk-white clouds w/ crisp 1.8u ink so they POP on warm paper!) */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, dustLeftStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G>
            <Circle cx={35} cy={90.2} r={5.0} fill="#FFFDF8" stroke={MOCHI_INK} strokeWidth={1.8} />
            <Circle cx={29.6} cy={91.4} r={3.4} fill="#FBF5E8" stroke={MOCHI_INK} strokeWidth={1.6} />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, dustRightStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G>
            <Circle cx={65} cy={90.2} r={5.0} fill="#FFFDF8" stroke={MOCHI_INK} strokeWidth={1.8} />
            <Circle cx={70.4} cy={91.4} r={3.4} fill="#FBF5E8" stroke={MOCHI_INK} strokeWidth={1.6} />
          </G>
        </Svg>
      </Animated.View>

      {/* 2. Strike Smear Slash */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, smearSlashStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <Path
            d="M 52 24 Q 90 42 74 82 Q 82 48 56 32 Z"
            fill="#F5B700"
            stroke={MOCHI_INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
            opacity={0.95}
          />
          <Path
            d="M 60 30 Q 84 44 73 74"
            fill="none"
            stroke={MOCHI_HIGHLIGHT}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>

      {/* 3. Cheerful Wave Smear Arcs */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, smearWaveStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G fill="none" stroke={MOCHI_INK} strokeWidth={1.8} strokeLinecap="round" opacity={0.8}>
            <Path d="M 10 38 Q 7 26 16 18" />
            <Path d="M 15 41 Q 13 31 20 25" />
            <Path d="M 90 38 Q 93 26 84 18" />
            <Path d="M 85 41 Q 87 31 80 25" />
          </G>
        </Svg>
      </Animated.View>

      {/* 4. Floating Music Notes (Vivid terracotta + teal w/ 1.7u ink!) */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, musicNote1Style]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G>
            <Ellipse cx={48} cy={38} rx={3.0} ry={2.3} fill="#E66E38" stroke={MOCHI_INK} strokeWidth={1.7} transform="rotate(-18 48 38)" />
            <Path d="M 50.6 37.2 L 50.6 25.4 L 56.8 27.6 L 56.8 30.8 L 50.6 29.0" fill="#E66E38" stroke={MOCHI_INK} strokeWidth={1.7} strokeLinejoin="round" />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, musicNote2Style]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G>
            <Ellipse cx={45.5} cy={39} rx={2.6} ry={2.0} fill="#2E86AB" stroke={MOCHI_INK} strokeWidth={1.7} transform="rotate(-18 45.5 39)" />
            <Ellipse cx={53.5} cy={36.8} rx={2.6} ry={2.0} fill="#2E86AB" stroke={MOCHI_INK} strokeWidth={1.7} transform="rotate(-18 53.5 36.8)" />
            <Path d="M 47.8 38 L 47.8 26.8 L 55.8 24.8 L 55.8 35.8" fill="none" stroke={MOCHI_INK} strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" />
          </G>
        </Svg>
      </Animated.View>

      {/* 5. Radial Sparkle Burst (Vivid gold #F5B700 w/ 1.7u ink!) */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, sparkleBurstStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G fill="#F5B700" stroke={MOCHI_INK} strokeWidth={1.7} strokeLinejoin="round">
            <Path d="M 16 20 Q 16 26 22 26 Q 16 26 16 32 Q 16 26 10 26 Q 16 26 16 20 Z" />
            <Path d="M 84 18 Q 84 24.5 90.5 24.5 Q 84 24.5 84 31 Q 84 24.5 77.5 24.5 Q 84 24.5 84 18 Z" />
            <Path d="M 86 50 Q 86 54.5 90.5 54.5 Q 86 54.5 86 59 Q 86 54.5 81.5 54.5 Q 86 54.5 86 50 Z" />
          </G>
        </Svg>
      </Animated.View>

      {/* 6. Panic Sweat Launch */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, sweatLaunchStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G fill="#58B1D6" stroke={MOCHI_INK} strokeWidth={1.7}>
            <Path d="M 18 17 C 15.5 21.5, 13.5 25, 17 27.5 A 3.0 3.0 0 0 0 21.8 24 Z" />
            <Path d="M 82 17 C 84.5 21.5, 86.5 25, 83 27.5 A 3.0 3.0 0 0 1 78.2 24 Z" />
            <Line x1={25} y1={13} x2={19.5} y2={8} stroke="#2E86AB" strokeWidth={2.2} strokeLinecap="round" />
            <Line x1={75} y1={13} x2={80.5} y2={8} stroke="#2E86AB" strokeWidth={2.2} strokeLinecap="round" />
          </G>
        </Svg>
      </Animated.View>

      {/* 7. Golden Parry Impact Starburst */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, parryFlashStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <Path
            d="M 50 30 L 54 45 L 69 49 L 54 53 L 50 68 L 46 53 L 31 49 L 46 45 Z"
            fill="#F5B700"
            stroke={MOCHI_INK}
            strokeWidth={1.75}
            strokeLinejoin="round"
          />
          <Circle cx={50} cy={49} r={4.5} fill={MOCHI_HIGHLIGHT} />
        </Svg>
      </Animated.View>

      {/* 8. Floating Hearts */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, heartPopStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G fill={MOCHI_BLUSH} stroke={MOCHI_INK} strokeWidth={1.7} strokeLinejoin="round">
            <Path d="M 28 29 C 28 26, 24 26, 24 29 C 24 32, 28 34.8, 28 36.2 C 28 34.8, 32 32, 32 29 C 32 26, 28 26, 28 29 Z" />
            <Path d="M 74 25 C 74 22.4, 70.4 22.4, 70.4 25 C 70.4 27.6, 74 30, 74 31.2 C 74 30, 77.6 27.6, 77.6 25 C 77.6 22.4, 74 22.4, 74 25 Z" />
          </G>
        </Svg>
      </Animated.View>
    </>
  );
});

const styles = StyleSheet.create({
  svgOverflow: {
    overflow: 'visible',
  },
});
