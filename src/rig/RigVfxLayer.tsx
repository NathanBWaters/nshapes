import React, { memo } from 'react';
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { Circle, Ellipse, G, Path, Svg } from 'react-native-svg';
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
  /** Render `'ground'` dust puffs BEHIND feet/tail, `'air'` effects IN FRONT, or `'both'` (default) */
  layer?: 'ground' | 'air' | 'both';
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
  layer = 'both',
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

  // 2. Curved Throw Motion Arc (crisp dynamic whoosh trailing strictly BEHIND/OUTSIDE the extended right paw -> ZERO hip/tail/gill slicing!)
  const smearSlashStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 2 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    // Crisp 2-frame upward-throw smear glued strictly BEHIND/BENEATH the rising paw (`f06..f07` — ZERO premature floating streaks on `f05`!)
    const rawU = (v[7] - 0.39) / 0.17;
    if (rawU <= 0 || rawU >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = rawU;
    const side = v[8] === 0 ? 1 : v[8];
    const op = u < 0.25 ? (u / 0.25) * 0.92 : Math.max(0, (1 - (u - 0.25) / 0.75) * 0.92);
    return {
      opacity: op,
      transform: [
        { translateX: side * (1.5 + u * 4.5) * unit },
        { translateY: (5.5 - u * 4.0) * unit },
        { scaleX: side },
        { scale: 0.86 + u * 0.08 },
      ],
    };
  });

  // 3. Cheerful Overhead Wave Smear Echo Lines (far outside head/gill halo!)
  const smearWaveStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 3 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8);
    return {
      opacity: op * 0.58,
      transform: [
        { translateY: -u * 2.8 * unit },
        { scale: 1.02 + u * 0.1 },
      ],
    };
  });

  // 4. Floating Music Notes (Asymmetric phase/height/scale — well above upper gill tips, ZERO mirror twinning!)
  const musicNote1Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 4 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.16 ? u / 0.16 : u > 0.68 ? Math.max(0, (1 - u) / 0.32) : 0.94;
    return {
      opacity: op,
      transform: [
        { translateX: (-48 + Math.sin(u * Math.PI * 2) * 1.4) * unit },
        { translateY: (-26 - u * 2.2) * unit },
        { rotate: `${-6 + Math.sin(u * Math.PI * 2) * 8}deg` },
        { scale: 0.54 + u * 0.08 },
      ],
    };
  });

  const musicNote2Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 4 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const rawU = (v[7] - 0.16) / 0.84;
    if (rawU <= 0 || rawU >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = rawU;
    const op = u < 0.2 ? u / 0.2 : u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 0.9;
    return {
      opacity: op,
      transform: [
        { translateX: (44 - Math.sin(u * Math.PI * 2 + 0.9) * 1.3) * unit },
        { translateY: (-32 - u * 2.6) * unit },
        { rotate: `${8 - Math.sin(u * Math.PI * 2) * 7}deg` },
        { scale: 0.44 + u * 0.07 },
      ],
    };
  });

  // 5. Radial Sparkle Burst (Strictly outside head+gill radius — NO scale<1 inward pull onto top-right gill on f020!)
  const sparkleBurstStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 5 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const ease = 1 - (1 - u) * (1 - u);
    const op = u < 0.14 ? u / 0.14 : u > 0.68 ? Math.max(0, (1 - u) / 0.32) : 1;
    return {
      opacity: op,
      transform: [
        { translateY: -ease * 0.15 * unit },
        { scale: 0.96 + ease * 0.06 },
      ],
    };
  });

  // 6. Panic Sweat Launch (strictly in outer upper-corner sky — ZERO forehead or gill collision!)
  const sweatLaunchStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 6 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.16 ? u / 0.16 : Math.max(0, 1 - (u - 0.16) / 0.84);
    const arcY = -u * 3.0 + u * u * 4.2;
    return {
      opacity: op,
      transform: [
        { translateY: arcY * unit },
        { scale: 0.8 + u * 0.16 },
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

  // 8. Floating Pet / Heal Hearts (Strictly centered crown-flank sky — ZERO gill/beanie overlap!)
  const heartPopStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 8 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const op = u < 0.16 ? u / 0.16 : u > 0.66 ? Math.max(0, (1 - u) / 0.34) : 1;
    return {
      opacity: op,
      transform: [
        { translateX: Math.sin(u * Math.PI * 2) * 1.4 * unit },
        { translateY: (-0.5 - u * 2.6) * unit },
        { scale: 0.74 + u * 0.14 },
      ],
    };
  });

  // 9. Dreamy Aquatic Sprite Floating Bubbles (Far outside right/left gill tips in clean background!)
  const bubble1Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 9 || v[7] >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = v[7];
    const side = v[8] === 0 ? 1 : v[8];
    const op = u < 0.16 ? u / 0.16 : u > 0.74 ? Math.max(0, (1 - u) / 0.26) : 0.9;
    const wobbleX = Math.sin(u * Math.PI * 2.8) * 1.2;
    const driftOut = 46 + u * 2.8;
    const popScale = u > 0.82 ? 1 + (u - 0.82) * 1.5 : 0.42 + Math.min(1, u * 2.4) * 0.54;
    return {
      opacity: op,
      transform: [
        { translateX: (side * driftOut + wobbleX) * unit },
        { translateY: (-20 - u * 8) * unit },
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
    const rawU = (v[7] - 0.2) / 0.8;
    if (rawU <= 0 || rawU >= 1) {
      return { opacity: 0, transform: [{ scale: 0.01 }] };
    }
    const u = rawU;
    const side = v[8] === 0 ? 1 : v[8];
    const op = u < 0.18 ? u / 0.18 : u > 0.74 ? Math.max(0, (1 - u) / 0.26) : 0.84;
    const wobbleX = -Math.sin(u * Math.PI * 2.4) * 1.2;
    const driftOut = 44 + u * 2.8;
    return {
      opacity: op,
      transform: [
        { translateX: (side * driftOut + wobbleX) * unit },
        { translateY: (-16 - u * 8) * unit },
        { scale: 0.34 + Math.min(1, u * 2.2) * 0.46 },
      ],
    };
  });

  if (silhouette || lightweight) return null;

  const showGround = layer === 'ground' || layer === 'both';
  const showAir = layer === 'air' || layer === 'both';

  return (
    <>
      {/* 1. Foot Dust Puffs (Warm taupe puffs rendered BEHIND feet & tail — crisp on cream canvas, ZERO ink bleaching!) */}
      {showGround && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, dustLeftStyle]} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <G opacity={0.86}>
                <Ellipse cx={35.2} cy={90.8} rx={4.6} ry={3.2} fill="#DFD0B5" stroke="#BFA986" strokeWidth={0.9} />
                <Circle cx={30.4} cy={91.5} r={2.8} fill="#D5C4A5" stroke="#BFA986" strokeWidth={0.8} />
                <Circle cx={38.8} cy={91.8} r={2.2} fill="#E6D9C2" />
              </G>
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, dustRightStyle]} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <G opacity={0.86}>
                <Ellipse cx={64.8} cy={90.8} rx={4.6} ry={3.2} fill="#DFD0B5" stroke="#BFA986" strokeWidth={0.9} />
                <Circle cx={69.6} cy={91.5} r={2.8} fill="#D5C4A5" stroke="#BFA986" strokeWidth={0.8} />
                <Circle cx={61.2} cy={91.8} r={2.2} fill="#E6D9C2" />
              </G>
            </Svg>
          </Animated.View>
        </>
      )}

      {showAir && (
        <>
          {/* 2. Throw Motion Speed-Arc (crisp high-contrast amber-gold whoosh anchored directly around extended overhead-right throwing paw!) */}
          <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, smearSlashStyle]} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Path
                d="M 81 74 C 89 70, 94 63, 96 54 C 92 62, 87 67, 80 71 Z"
                fill="#E8921C"
                stroke="#5A3A1E"
                strokeWidth={0.9}
                strokeLinejoin="round"
                opacity={0.96}
              />
              <Path
                d="M 85 76 C 91 72, 95 66, 97 59"
                fill="none"
                stroke="#FFB82E"
                strokeWidth={2.2}
                strokeLinecap="round"
                opacity={0.98}
              />
              <Path
                d="M 81 66 C 87 63, 91 58, 93 52"
                fill="none"
                stroke="#FFFDF5"
                strokeWidth={1.7}
                strokeLinecap="round"
                opacity={0.95}
              />
            </Svg>
          </Animated.View>

          {/* 3. Cheerful Wave Smear Arcs (Crisp solid tapered warm-cream motion whooshes — ZERO hollow grey brackets!) */}
          <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, smearWaveStyle]} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <G fill="#F3E5C8">
                <Path d="M 8.5 64 Q 3.5 52 9.5 42 Q 6.4 52 10.2 63.5 Z" />
                <Path d="M 91.5 61 Q 96.5 49 90.5 39 Q 93.6 49 89.8 60.5 Z" />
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

          {/* 5. Radial Sparkle Burst (Plump luminous golden 4-point stars inset cleanly -> ZERO clip_edges, ZERO bbox scalePops & ZERO black crosses!) */}
          <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, sparkleBurstStyle]} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <G fill="#FFD23F" stroke="#5A3A1E" strokeWidth={0.85} strokeLinejoin="round">
                <Path d="M 6.6 2.2 Q 7.4 4.5 9.7 5.3 Q 7.4 6.1 6.6 8.4 Q 5.8 6.1 3.5 5.3 Q 5.8 4.5 6.6 2.2 Z" />
                <Path d="M 90.4 2.4 Q 91.2 4.7 93.5 5.5 Q 91.2 6.3 90.4 8.6 Q 89.6 6.3 87.3 5.5 Q 89.6 4.7 90.4 2.4 Z" />
                <Path d="M 93.4 12.2 Q 94.0 13.9 95.7 14.5 Q 94.0 15.1 93.4 16.8 Q 92.8 15.1 91.1 14.5 Q 92.8 13.9 93.4 12.2 Z" />
              </G>
              <G fill="#FFFDF2" opacity={0.92}>
                <Circle cx={6.6} cy={5.3} r={0.9} />
                <Circle cx={90.4} cy={5.5} r={0.85} />
                <Circle cx={93.4} cy={14.5} r={0.65} />
              </G>
            </Svg>
          </Animated.View>

          {/* 6. Panic Sweat Launch (High outer upper-sky corners — 100% clear of tilted top-right gill tip!) */}
          <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, sweatLaunchStyle]} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <G fill="#58B1D6" stroke={MOCHI_INK} strokeWidth={1.55}>
                <Path d="M 7.5 -9.5 C 6.2 -6.7, 5.5 -4.7, 7.3 -3.3 A 1.85 1.85 0 0 0 10.0 -5.2 Z" />
                <Path d="M 92.5 -9.5 C 93.8 -6.7, 94.5 -4.7, 92.7 -3.3 A 1.85 1.85 0 0 1 90.0 -5.2 Z" />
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

          {/* 8. Floating Hearts (Wide clear outer-sky corners — 100% clear of tall ears, horns & gills AND inside viewport margin!) */}
          <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, heartPopStyle]} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <G fill={MOCHI_BLUSH} stroke={MOCHI_INK} strokeWidth={1.5} strokeLinejoin="round">
                <Path d="M 16.5 -3.5 C 16.5 -5.6, 13.3 -5.6, 13.3 -3.5 C 13.3 -1.4, 16.5 0.9, 16.5 2.0 C 16.5 0.9, 19.7 -1.4, 19.7 -3.5 C 19.7 -5.6, 16.5 -5.6, 16.5 -3.5 Z" transform="rotate(-12 16.5 -2)" />
                <Path d="M 76.5 -5.2 C 76.5 -6.6, 74.4 -6.6, 74.4 -5.2 C 74.4 -3.8, 76.5 -2.2, 76.5 -1.4 C 76.5 -2.2, 78.6 -3.8, 78.6 -5.2 C 78.6 -6.6, 76.5 -6.6, 76.5 -5.2 Z" transform="rotate(14 76.5 -3.5)" />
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
      )}
    </>
  );
});

const styles = StyleSheet.create({
  svgOverflow: {
    overflow: 'visible',
  },
});
