import React, { memo } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { Circle, Ellipse, G, Path, Svg } from 'react-native-svg';
import { MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK } from './mannequin';
import type { RigVfxKind } from './types';

export const VFX_CODE: Readonly<Record<RigVfxKind, number>> = {
  dust_puff: 1, smear_slash: 2, smear_wave: 3, music_notes: 4, sparkle_burst: 5,
  sweat_launch: 6, parry_flash: 7, heart_pop: 8, bubble_float: 9,
};

export function makeEmptyVfxBuffer(): number[] {
  return [0, 1, 0, 0.48, 1, 1, 0, 1, 0, 0.68, 1, 1];
}

export interface RigVfxLayerProps {
  vfxBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  unit: number;
  silhouette?: boolean;
  lightweight?: boolean;
  /** Skip mounting hidden VFX SVGs & worklets whenever the rig's live loop is inactive */
  active?: boolean;
  layer?: 'ground' | 'air' | 'both';
}

function useDustStyle(side: -1 | 1, vfxBuf: SharedValue<number[]>, frameTick: SharedValue<number>, unit: number) {
  const anchorX = ((side < 0 ? 35.5 : 64.5) - 50) * unit;
  const anchorY = (91.0 - 50) * unit;
  const lag = side > 0 ? 0.08 : 0;
  const spread = side < 0 ? 13.6 : 11.4;
  const lift = side < 0 ? 5.6 : 4.4;
  const grow = side < 0 ? 0.88 : 0.74;
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[0] !== 1 || v[1] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = lag > 0 ? (v[1] - lag) / (1 - lag) : v[1];
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const ease = 1 - (1 - u) * (1 - u);
    const op = u < 0.16 ? (u / 0.16) * 0.96 : (1 - (u - 0.16) / 0.84) * 0.96;
    return {
      opacity: op,
      transform: [
        { translateX: side * ease * spread * unit + anchorX },
        { translateY: -ease * lift * unit + anchorY },
        { rotate: `${side * ease * 9}deg` },
        { scale: 0.52 + ease * grow },
        { translateX: -anchorX },
        { translateY: -anchorY },
      ],
    };
  });
}

function useBubbleStyle(
  vfxBuf: SharedValue<number[]>, frameTick: SharedValue<number>, unit: number,
  delay: number, peakOp: number, fadeIn: number, wobbleFreq: number, wobbleAmp: number,
  driftBase: number, driftGain: number, baseY: number, popTail: boolean
) {
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 9 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = delay > 0 ? (v[7] - delay) / (1 - delay) : v[7];
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const side = v[8] === 0 ? 1 : v[8];
    const e = 1 - (1 - u) * (1 - u);
    const op = u < fadeIn ? (u / fadeIn) * peakOp : u > 0.74 ? Math.max(0, (1 - u) / 0.26) * peakOp : peakOp;
    const grow = Math.min(1, u * 2.2);
    const growE = 1 - (1 - grow) * (1 - grow);
    const popU = popTail && u > 0.78 ? (u - 0.78) / 0.22 : 0;
    const scale = (popTail ? 0.42 + growE * 0.56 : 0.34 + growE * 0.46) + popU * popU * 0.22;
    return {
      opacity: op,
      transform: [
        { translateX: (side * (driftBase + e * driftGain) + Math.sin(u * Math.PI * wobbleFreq) * wobbleAmp) * unit },
        { translateY: (baseY - e * 8) * unit },
        { scale },
      ],
    };
  });
}

const VfxSvg: React.FC<{ animStyle: ViewStyle; children: React.ReactNode }> = ({ animStyle, children }) => (
  <Animated.View style={[StyleSheet.absoluteFill, animStyle]} pointerEvents="none">
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>{children}</Svg>
  </Animated.View>
);

interface SubVfxProps {
  vfxBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  unit: number;
}

const GroundRigVfxLayer: React.FC<SubVfxProps> = memo(function GroundRigVfxLayer({ vfxBuf, frameTick, unit }) {
  const dustLeftStyle = useDustStyle(-1, vfxBuf, frameTick, unit);
  const dustRightStyle = useDustStyle(1, vfxBuf, frameTick, unit);

  return (
    <>
      <VfxSvg animStyle={dustLeftStyle}>
        <G opacity={0.86}>
          <Ellipse cx={35.2} cy={90.8} rx={4.6} ry={3.2} fill="#DFD0B5" stroke="#BFA986" strokeWidth={0.9} />
          <Circle cx={30.4} cy={91.5} r={2.8} fill="#D5C4A5" stroke="#BFA986" strokeWidth={0.8} />
          <Circle cx={38.8} cy={91.8} r={2.2} fill="#E6D9C2" />
        </G>
      </VfxSvg>
      <VfxSvg animStyle={dustRightStyle}>
        <G opacity={0.86}>
          <Ellipse cx={64.8} cy={90.8} rx={4.6} ry={3.2} fill="#DFD0B5" stroke="#BFA986" strokeWidth={0.9} />
          <Circle cx={69.6} cy={91.5} r={2.8} fill="#D5C4A5" stroke="#BFA986" strokeWidth={0.8} />
          <Circle cx={61.2} cy={91.8} r={2.2} fill="#E6D9C2" />
        </G>
      </VfxSvg>
    </>
  );
});

const AirRigVfxLayer: React.FC<SubVfxProps> = memo(function AirRigVfxLayer({ vfxBuf, frameTick, unit }) {

  const smearSlashStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 2 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = (v[7] - 0.39) / 0.17;
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const side = v[8] === 0 ? 1 : v[8];
    const e = 1 - (1 - u) * (1 - u);
    const op = u < 0.25 ? (u / 0.25) * 0.92 : Math.max(0, (1 - (u - 0.25) / 0.75) * 0.92);
    return {
      opacity: op,
      transform: [{ translateX: side * (1.5 + e * 4.5) * unit }, { translateY: (5.5 - e * 4.0) * unit }, { scaleX: side }, { scale: 0.86 + e * 0.08 }],
    };
  });

  const smearWaveStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 3 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = v[7], e = 1 - (1 - u) * (1 - u);
    return {
      opacity: (u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8)) * 0.58,
      transform: [{ translateY: -e * 2.8 * unit }, { scale: 1.02 + e * 0.1 }],
    };
  });

  const musicNote1Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 4 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = v[7], e = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.16 ? u / 0.16 : u > 0.68 ? Math.max(0, (1 - u) / 0.32) : 0.94,
      transform: [
        { translateX: (-48 + Math.sin(u * Math.PI * 2) * 1.4) * unit },
        { translateY: (-26 - e * 2.4) * unit },
        { rotate: `${-6 + Math.sin(u * Math.PI * 2) * 8}deg` },
        { scale: 0.54 + e * 0.08 },
      ],
    };
  });

  const musicNote2Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 4 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = (v[7] - 0.16) / 0.84;
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const e = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.2 ? u / 0.2 : u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 0.9,
      transform: [
        { translateX: (44 - Math.sin(u * Math.PI * 2 + 0.9) * 1.3) * unit },
        { translateY: (-32 - e * 2.8) * unit },
        { rotate: `${8 - Math.sin(u * Math.PI * 2) * 7}deg` },
        { scale: 0.44 + e * 0.07 },
      ],
    };
  });

  const sparkleBurstStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 5 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = v[7], ease = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.14 ? u / 0.14 : u > 0.68 ? Math.max(0, (1 - u) / 0.32) : 1,
      transform: [{ translateY: -ease * 0.15 * unit }, { scale: 0.96 + ease * 0.06 }],
    };
  });

  const sweatLaunchLStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 6 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = v[7], e = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.16 ? u / 0.16 : Math.max(0, 1 - (u - 0.16) / 0.84),
      transform: [
        { translateX: -e * 3.8 * unit },
        { translateY: (-u * 3.4 + u * u * 4.8) * unit },
        { rotate: `${-e * 12}deg` },
        { scale: 0.8 + e * 0.18 },
      ],
    };
  });

  const sweatLaunchRStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 6 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = (v[7] - 0.09) / 0.91;
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const e = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.16 ? u / 0.16 : Math.max(0, 1 - (u - 0.16) / 0.84),
      transform: [
        { translateX: e * 3.1 * unit },
        { translateY: (-u * 2.8 + u * u * 4.3) * unit },
        { rotate: `${e * 10}deg` },
        { scale: 0.72 + e * 0.14 },
      ],
    };
  });

  const parryFlashStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 7 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = v[7], e = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.2 ? 1 : Math.max(0, 1 - (u - 0.2) / 0.8),
      transform: [{ translateX: 24 * unit }, { translateY: -6 * unit }, { rotate: `${e * 40}deg` }, { scale: 0.5 + e * 0.95 }],
    };
  });

  const heartPopStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = vfxBuf.value;
    if (v[6] !== 8 || v[7] >= 1) return { opacity: 0, transform: [{ scale: 0.01 }] };
    const u = v[7], e = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.16 ? u / 0.16 : u > 0.66 ? Math.max(0, (1 - u) / 0.34) : 1,
      transform: [{ translateX: Math.sin(u * Math.PI * 2) * 1.4 * unit }, { translateY: (-0.5 - e * 2.8) * unit }, { scale: 0.74 + e * 0.16 }],
    };
  });

  const bubble1Style = useBubbleStyle(vfxBuf, frameTick, unit, 0, 0.9, 0.16, 2.8, 1.1, 50, 3.0, -24, true);
  const bubble2Style = useBubbleStyle(vfxBuf, frameTick, unit, 0.2, 0.84, 0.18, 2.4, -1.0, 52, 3.2, -25, false);

  return (
    <>
      <VfxSvg animStyle={smearSlashStyle}>
        <Path d="M 80 73 C 88 68, 94 61, 97 52 C 93 62, 87 69, 80 73 Z" fill="#F4AD3A" opacity={0.88} />
        <Path d="M 84 75 C 91 71, 95 65, 97.5 58 C 94.5 65.5, 90.5 71.5, 84 75 Z" fill="#FFE082" opacity={0.85} />
        <Path d="M 81 67 C 87 63, 91.5 58, 94 51 C 91 58.5, 86.5 63.5, 81 67 Z" fill="#FFFDF5" opacity={0.92} />
      </VfxSvg>
      <VfxSvg animStyle={smearWaveStyle}>
        <G fill="#F3E5C8">
          <Path d="M 8.5 64 Q 3.5 52 9.5 42 Q 6.4 52 10.2 63.5 Z" />
          <Path d="M 91.5 61 Q 96.5 49 90.5 39 Q 93.6 49 89.8 60.5 Z" />
        </G>
      </VfxSvg>
      <VfxSvg animStyle={musicNote1Style}>
        <G>
          <Ellipse cx={48} cy={27} rx={2.7} ry={2.05} fill="#E66E38" stroke={MOCHI_INK} strokeWidth={1.55} transform="rotate(-18 48 27)" />
          <Path d="M 50.3 26.2 L 50.3 15.8 L 56.0 17.8 L 56.0 20.6 L 50.3 19.0" fill="#E66E38" stroke={MOCHI_INK} strokeWidth={1.55} strokeLinejoin="round" />
        </G>
      </VfxSvg>
      <VfxSvg animStyle={musicNote2Style}>
        <G>
          <Ellipse cx={45.8} cy={28} rx={2.35} ry={1.8} fill="#2E86AB" stroke={MOCHI_INK} strokeWidth={1.55} transform="rotate(-18 45.8 28)" />
          <Ellipse cx={53.2} cy={26.0} rx={2.35} ry={1.8} fill="#2E86AB" stroke={MOCHI_INK} strokeWidth={1.55} transform="rotate(-18 53.2 26.0)" />
          <Path d="M 47.9 27.2 L 47.9 17.2 L 55.2 15.4 L 55.2 25.0" fill="none" stroke={MOCHI_INK} strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round" />
        </G>
      </VfxSvg>
      <VfxSvg animStyle={sparkleBurstStyle}>
        <G fill="#FFD23F" stroke="#5A3A1E" strokeWidth={0.85} strokeLinejoin="round">
          <Path d="M 22.0 -5.3 Q 22.8 -3.0 25.1 -2.2 Q 22.8 -1.4 22.0 0.9 Q 21.2 -1.4 18.9 -2.2 Q 21.2 -3.0 22.0 -5.3 Z" />
          <Path d="M 76.5 -5.3 Q 77.3 -3.0 79.6 -2.2 Q 77.3 -1.4 76.5 0.9 Q 75.7 -1.4 73.4 -2.2 Q 75.7 -3.0 76.5 -5.3 Z" />
          <Path d="M 96.2 -2.8 Q 96.8 -1.1 98.5 -0.5 Q 96.8 0.1 96.2 1.8 Q 95.6 0.1 93.9 -0.5 Q 95.6 -1.1 96.2 -2.8 Z" />
        </G>
        <G fill="#FFFDF2" opacity={0.92}>
          <Circle cx={22.0} cy={-2.2} r={0.9} /><Circle cx={76.5} cy={-2.2} r={0.85} /><Circle cx={96.2} cy={-0.5} r={0.65} />
        </G>
      </VfxSvg>
      <VfxSvg animStyle={sweatLaunchLStyle}>
        <Path d="M 7.5 -9.5 C 6.2 -6.7, 5.5 -4.7, 7.3 -3.3 A 1.85 1.85 0 0 0 10.0 -5.2 Z" fill="#58B1D6" stroke={MOCHI_INK} strokeWidth={1.55} />
      </VfxSvg>
      <VfxSvg animStyle={sweatLaunchRStyle}>
        <Path d="M 92.5 -9.5 C 93.8 -6.7, 94.5 -4.7, 92.7 -3.3 A 1.85 1.85 0 0 1 90.0 -5.2 Z" fill="#58B1D6" stroke={MOCHI_INK} strokeWidth={1.55} />
      </VfxSvg>
      <VfxSvg animStyle={parryFlashStyle}>
        <Path d="M 50 30 L 54 45 L 69 49 L 54 53 L 50 68 L 46 53 L 31 49 L 46 45 Z" fill="#F5B700" stroke={MOCHI_INK} strokeWidth={1.75} strokeLinejoin="round" />
        <Circle cx={50} cy={49} r={4.5} fill={MOCHI_HIGHLIGHT} />
      </VfxSvg>
      <VfxSvg animStyle={heartPopStyle}>
        <G fill={MOCHI_BLUSH} stroke={MOCHI_INK} strokeWidth={1.5} strokeLinejoin="round">
          <Path d="M 35.5 -4.2 C 35.5 -6.3, 32.3 -6.3, 32.3 -4.2 C 32.3 -2.1, 35.5 0.2, 35.5 1.3 C 35.5 0.2, 38.7 -2.1, 38.7 -4.2 C 38.7 -6.3, 35.5 -6.3, 35.5 -4.2 Z" transform="rotate(-12 35.5 -2.7)" />
          <Path d="M 67.5 -4.8 C 67.5 -6.2, 65.4 -6.2, 65.4 -4.8 C 65.4 -3.4, 67.5 -1.8, 67.5 -1.0 C 67.5 -1.8, 69.6 -3.4, 69.6 -4.8 C 69.6 -6.2, 67.5 -6.2, 67.5 -4.8 Z" transform="rotate(14 67.5 -3.1)" />
        </G>
      </VfxSvg>
      <VfxSvg animStyle={bubble1Style}>
        <G>
          <Circle cx={50} cy={38} r={4.2} fill="#FFF8FB" fillOpacity={0.44} stroke="#8BC4D8" strokeWidth={1.25} />
          <Path d="M 47.6 36.2 A 2.6 2.6 0 0 1 50.4 35.1" fill="none" stroke={MOCHI_HIGHLIGHT} strokeWidth={1.35} strokeLinecap="round" />
          <Circle cx={52.1} cy={39.9} r={0.65} fill="#F9B8C4" opacity={0.75} />
        </G>
      </VfxSvg>
      <VfxSvg animStyle={bubble2Style}>
        <G>
          <Circle cx={50} cy={41} r={2.8} fill="#FFF8FB" fillOpacity={0.46} stroke="#8BC4D8" strokeWidth={1.05} />
          <Circle cx={48.9} cy={39.9} r={0.75} fill={MOCHI_HIGHLIGHT} />
        </G>
      </VfxSvg>
    </>
  );
});

export const RigVfxLayer: React.FC<RigVfxLayerProps> = memo(function RigVfxLayer({
  vfxBuf, frameTick, unit, silhouette = false, lightweight = false, active = true, layer = 'both',
}) {
  if (silhouette || lightweight || !active) return null;
  const showGround = layer === 'ground' || layer === 'both';
  const showAir = layer === 'air' || layer === 'both';

  return (
    <>
      {showGround && <GroundRigVfxLayer vfxBuf={vfxBuf} frameTick={frameTick} unit={unit} />}
      {showAir && <AirRigVfxLayer vfxBuf={vfxBuf} frameTick={frameTick} unit={unit} />}
    </>
  );
});

const styles = StyleSheet.create({
  svgOverflow: { overflow: 'visible' },
});
