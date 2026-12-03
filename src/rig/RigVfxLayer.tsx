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
  bubble_float: 9,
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

  // 4. Floating Music Notes (Slot B [6..11]: two vivid staggered notes clearing crown cleanly — NEVER over eyes!)
  const musicNote1Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 4 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.16 ? u / 0.16 : u > 0.72 ? (1 - u) / 0.28 : 0.94;
    return {
      opacity: op,
      transform: [
        { translateX: (-29 + Math.sin(u * Math.PI * 2) * 3.6) * unit },
        { translateY: (-21 - u * 16) * unit },
        { rotate: `${Math.sin(u * Math.PI * 2) * 12}deg` },
        { scale: 0.78 + u * 0.32 },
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
    const op = u < 0.22 ? u / 0.22 : u > 0.76 ? (1 - u) / 0.24 : 0.94;
    return {
      opacity: op,
      transform: [
        { translateX: (30 - Math.sin(u * Math.PI * 2) * 3.6) * unit },
        { translateY: (-19 - u * 17) * unit },
        { rotate: `${-Math.sin(u * Math.PI * 2) * 12}deg` },
        { scale: 0.74 + u * 0.34 },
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

  // 9. Dreamy Aquatic Sprite Floating Bubbles (Slot B [6..11]: translucent pearlescent bubbles drifting on gentle S-arcs!)
  const bubble1Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 9 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const side = v[8] === 0 ? 1 : v[8];
    const op = u < 0.14 ? u / 0.14 : u > 0.78 ? Math.max(0, (1 - u) / 0.22) : 0.92;
    const wobbleX = Math.sin(u * Math.PI * 3.0) * 2.8;
    const popScale = u > 0.84 ? 1 + (u - 0.84) * 2.1 : 0.45 + Math.min(1, u * 2.4) * 0.65;
    return {
      opacity: op,
      transform: [
        { translateX: (side * 33 + wobbleX) * unit },
        { translateY: (-15 - u * 20) * unit },
        { scale: popScale },
      ],
    };
  });

  const bubble2Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 9 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const rawU = (v[7] - 0.18) / 0.82;
    if (rawU <= 0 || rawU >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = rawU;
    const side = v[8] === 0 ? 1 : v[8];
    const op = u < 0.18 ? u / 0.18 : u > 0.76 ? Math.max(0, (1 - u) / 0.24) : 0.86;
    const wobbleX = -Math.sin(u * Math.PI * 2.6) * 2.4;
    return {
      opacity: op,
      transform: [
        { translateX: (side * 28 + wobbleX) * unit },
        { translateY: (-11 - u * 18) * unit },
        { scale: 0.38 + Math.min(1, u * 2.2) * 0.56 },
      ],
    };
  });

  if (silhouette || lightweight) return null;

  return (
    <>
      {/* 1. Foot Dust Puffs (Soft borderless storybook cream-sand cloud wisps — zero harsh billiard-ball outlines!) */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, dustLeftStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G opacity={0.76}>
            <Ellipse cx={35.2} cy={90.8} rx={4.6} ry={3.2} fill="#FBF5E8" />
            <Circle cx={30.4} cy={91.5} r={2.8} fill="#F5EBD6" />
            <Circle cx={38.8} cy={91.8} r={2.2} fill="#EFE2C7" />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, dustRightStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G opacity={0.76}>
            <Ellipse cx={64.8} cy={90.8} rx={4.6} ry={3.2} fill="#FBF5E8" />
            <Circle cx={69.6} cy={91.5} r={2.8} fill="#F5EBD6" />
            <Circle cx={61.2} cy={91.8} r={2.2} fill="#EFE2C7" />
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
            strokeWidth={1.5}
            strokeLinejoin="round"
            opacity={0.92}
          />
          <Path
            d="M 60 30 Q 84 44 73 74"
            fill="none"
            stroke={MOCHI_HIGHLIGHT}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>

      {/* 3. Cheerful Wave Smear Arcs (Delicate tapered calligraphic motion whisks clear of gills/ears!) */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, smearWaveStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G fill={MOCHI_INK} opacity={0.48}>
            <Path d="M 6.5 34 Q 3.2 23 11.2 14 Q 6.4 23 8.2 33.4 Z" />
            <Path d="M 93.5 34 Q 96.8 23 88.8 14 Q 93.6 23 91.8 33.4 Z" />
          </G>
        </Svg>
      </Animated.View>

      {/* 4. Floating Music Notes (Crown-cleared warm storybook notes — NEVER overlapping eyes or gills!) */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, musicNote1Style]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G>
            <Ellipse cx={48} cy={27} rx={2.7} ry={2.05} fill="#E66E38" stroke={MOCHI_INK} strokeWidth={1.55} transform="rotate(-18 48 27)" />
            <Path d="M 50.3 26.2 L 50.3 15.8 L 56.0 17.8 L 56.0 20.6 L 50.3 19.0" fill="#E66E38" stroke={MOCHI_INK} strokeWidth={1.55} strokeLinejoin="round" />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, musicNote2Style]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G>
            <Ellipse cx={45.8} cy={28} rx={2.35} ry={1.8} fill="#2E86AB" stroke={MOCHI_INK} strokeWidth={1.55} transform="rotate(-18 45.8 28)" />
            <Ellipse cx={53.2} cy={26.0} rx={2.35} ry={1.8} fill="#2E86AB" stroke={MOCHI_INK} strokeWidth={1.55} transform="rotate(-18 53.2 26.0)" />
            <Path d="M 47.9 27.2 L 47.9 17.2 L 55.2 15.4 L 55.2 25.0" fill="none" stroke={MOCHI_INK} strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round" />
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

      {/* 9. Dreamy Aquatic Sprite Floating Pearlescent Bubbles */}
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, bubble1Style]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G>
            <Circle cx={50} cy={38} r={4.2} fill="#FFF8FB" fillOpacity={0.44} stroke="#8BC4D8" strokeWidth={1.25} />
            <Path d="M 47.6 36.2 A 2.6 2.6 0 0 1 50.4 35.1" fill="none" stroke={MOCHI_HIGHLIGHT} strokeWidth={1.35} strokeLinecap="round" />
            <Circle cx={52.1} cy={39.9} r={0.65} fill="#F9B8C4" opacity={0.75} />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, bubble2Style]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          <G>
            <Circle cx={50} cy={41} r={2.8} fill="#FFF8FB" fillOpacity={0.46} stroke="#8BC4D8" strokeWidth={1.05} />
            <Circle cx={48.9} cy={39.9} r={0.75} fill={MOCHI_HIGHLIGHT} />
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
