import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { Circle, G, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { SvgOverlayLayer } from '@/components/creatures/motionHelpers';
import { BurstArcSpec, sampleBurstParticle, useEffectsDriver, useReducedBurstLatch } from '@/components/creatures/useEffectsDriver';
import { STROKE, Sparkle4 } from '@/components/illustration/primitives';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { CHEER, CREATURE_FX, EASE, HIT, OVERLAP, THROW } from '@/utils/motion';
import { TAU } from '@/utils/proceduralMotion';
import { FIGHTER_REACTION_HOLD_MS, FighterAmbientMood, FighterPersonalityProfile, FighterReactionType } from '@/utils/fighterAnimations';

export type FighterOverlayReactionType = FighterReactionType | 'throw';

interface FighterEffectsOverlayProps {
  activeReaction: FighterOverlayReactionType | null; reactionId?: number; mood: FighterAmbientMood;
  personality: FighterPersonalityProfile; size?: number; animate?: boolean;
  stillBurst?: boolean; intensity?: number; cheerReleaseMs?: number;
}

const BURST_ARCS: readonly [BurstArcSpec, BurstArcSpec, BurstArcSpec, BurstArcSpec, BurstArcSpec] = [
  { spreadX: -6, bowX: -1.0, liftY: 4.6, gravityY: -7.6, spinDeg: -16 },
  { spreadX: 6, bowX: 1.0, liftY: 4.8, gravityY: -8.0, spinDeg: 15 },
  { spreadX: 1.2, bowX: 0.2, liftY: 3.8, gravityY: -6.4, spinDeg: 8 },
  { spreadX: -7, bowX: -1.1, liftY: 4.0, gravityY: -6.6, spinDeg: -18 },
  { spreadX: 7, bowX: 1.1, liftY: 4.0, gravityY: -6.6, spinDeg: 18 },
];
const THROW_ARCS: readonly [BurstArcSpec, BurstArcSpec, BurstArcSpec] = [
  { spreadX: 8, bowX: 1.4, liftY: 3.6, gravityY: -5.2, spinDeg: 12 },
  { spreadX: 11, bowX: 1.8, liftY: 5.0, gravityY: -7.5, spinDeg: 18 },
  { spreadX: 7, bowX: 1.2, liftY: 2.8, gravityY: -3.8, spinDeg: -10 },
];
const AMBIENT_HZ = { idle: 0.6, active: 0.78, urgent: 1.55, sleepy: 1 / 1.92 } as const;
const SLEEPY_LETTERS = [
  { x: 77, y: 28, size: 12, fill: STROKE, text: 'z' },
  { x: 81, y: 24, size: 15, fill: COLORS.logicTeal, text: 'Z' },
  { x: 79, y: 26, size: 11, fill: STROKE, text: 'z' },
] as const;

const Heart = ({ cx, cy, scale = 1, fill = '#FF7169' }: { cx: number; cy: number; scale?: number; fill?: string }) => (
  <G transform={`translate(${cx}, ${cy}) scale(${scale})`}>
    <Path d="M 0 4.5 C -6 -0.5, -9 -5.5, -4.8 -8 C -2.2 -9.5, 0 -7, 0 -5 C 0 -7, 2.2 -9.5, 4.8 -8 C 9 -5.5, 6 -0.5, 0 4.5 Z" fill={fill} stroke={STROKE} strokeWidth={1.8} strokeLinejoin="round" />
  </G>
);
const Diamond = ({ cx, cy, rx, ry, fill, sw = 1.7 }: { cx: number; cy: number; rx: number; ry: number; fill: string; sw?: number }) => (
  <Polygon points={`${cx},${cy - ry} ${cx + rx},${cy} ${cx},${cy + ry} ${cx - rx},${cy}`} fill={fill} stroke={STROKE} strokeWidth={sw} />
);
const Drop = ({ d, fill, sw = 1.7 }: { d: string; fill: string; sw?: number }) => (
  <Path d={d} fill={fill} stroke={STROKE} strokeWidth={sw} />
);

function useSleepyStyle(ambientPhase: SharedValue<number>, presence: SharedValue<number>, phaseOffset: number, animate: boolean) {
  return useAnimatedStyle(() => {
    const p = presence.value;
    if (!animate) {
      return { opacity: p * 0.9, transform: [{ translateX: phaseOffset * 6 }, { translateY: -phaseOffset * 12 }, { scale: 0.85 + phaseOffset * 0.2 }] };
    }
    const raw = ambientPhase.value / TAU + phaseOffset, t = raw - Math.floor(raw);
    const e = 1 - (1 - t) * (1 - t);
    const env = t < 0.18 ? t / 0.18 : t > 0.68 ? (1 - t) / 0.32 : 1;
    return { opacity: p * env, transform: [{ translateX: Math.sin(t * TAU) * 3.8 + e * 4.8 }, { translateY: 3 - e * 18 }, { scale: 0.72 + e * 0.4 }] };
  });
}

function useSlotStyle(
  progress: SharedValue<number>, spec: BurstArcSpec, baseTx: number, baseTy: number,
  staticStill: boolean, staticTx: number, reducedOpacity: SharedValue<number>
) {
  return useAnimatedStyle(() => {
    if (staticStill) return { opacity: reducedOpacity.value, transform: [{ translateX: staticTx }, { translateY: 0 }, { rotate: '0deg' }, { scale: 1 }] };
    const s = Math.max(0, Math.min(1, progress.value));
    if (s <= 0.001 || s >= 0.999) return { opacity: 0, transform: [{ translateX: baseTx }, { translateY: baseTy }, { rotate: '0deg' }, { scale: 0.78 }] };
    const inv = 1 - s;
    const sample = sampleBurstParticle(1 - inv * inv * inv, spec);
    const scale = s < 0.24 ? 0.78 + (1 - (1 - s / 0.24) ** 3) * 0.3 : 1.08 - (1 - (1 - (s - 0.24) / 0.76) ** 3) * 0.16;
    const opacity = s < 0.14 ? 1 - (1 - s / 0.14) ** 2 : s > 0.62 ? (1 - (s - 0.62) / 0.38) ** 2 : 1;
    return { opacity, transform: [{ translateX: baseTx + sample.tx }, { translateY: baseTy + sample.ty }, { rotate: `${sample.rotDeg}deg` }, { scale }] };
  });
}

function renderJoySlots(motif: FighterPersonalityProfile['signatureMotif'], isMega: boolean): readonly React.ReactNode[] {
  const all =
    motif === 'hearts' ? [
      <Heart key={0} cx={20} cy={24} scale={0.9} fill="#FF7169" />, <Heart key={1} cx={80} cy={22} scale={0.84} fill="#FF9538" />,
      <Sparkle4 key={2} cx={50} cy={14} r={6.4} fill={COLORS.actionYellow} />, <Sparkle4 key={3} cx={18} cy={40} r={5.0} fill={COLORS.actionYellow} />,
      <Heart key={4} cx={82} cy={38} scale={0.68} fill="#FF7169" />,
    ] : motif === 'embers' ? [
      <Drop key={0} d="M 19 28 C 15 22, 19 15, 22 12 C 24 17, 27 22, 23 28 Z" fill="#FF6B00" />,
      <Drop key={1} d="M 80 26 C 77 20, 80 14, 83 11 C 85 16, 87 20, 84 26 Z" fill={COLORS.actionYellow} />,
      <Sparkle4 key={2} cx={50} cy={14} r={6.5} fill="#FF6B00" />, <Sparkle4 key={3} cx={18} cy={40} r={5.0} fill={COLORS.actionYellow} />,
      <Sparkle4 key={4} cx={82} cy={38} r={5.0} fill="#FF6B00" />,
    ] : motif === 'frost' ? [
      <Diamond key={0} cx={20} cy={21} rx={5} ry={6} fill={COLORS.logicTeal} />, <Diamond key={1} cx={80} cy={21} rx={5} ry={6} fill={COLORS.actionYellow} />,
      <Sparkle4 key={2} cx={50} cy={14} r={6.4} fill={COLORS.logicTeal} />, <Sparkle4 key={3} cx={18} cy={40} r={4.8} fill={COLORS.actionYellow} />,
      <Diamond key={4} cx={82} cy={39} rx={4} ry={5} fill={COLORS.logicTeal} sw={1.5} />,
    ] : motif === 'splash' ? [
      <Drop key={0} d="M 20 17 C 20 17, 24.5 23.5, 24.5 26 A 4.5 4.5 0 1 1 15.5 26 C 15.5 23.5, 20 17, 20 17 Z" fill={COLORS.logicTeal} />,
      <Sparkle4 key={1} cx={80} cy={20} r={6.4} fill={COLORS.actionYellow} />, <Sparkle4 key={2} cx={50} cy={14} r={6.2} fill="#FF9538" />,
      <Drop key={3} d="M 81 33 C 81 33, 84.5 37.5, 84.5 39.8 A 3.5 3.5 0 1 1 77.5 39.8 C 77.5 37.5, 81 33, 81 33 Z" fill="#38BDF8" sw={1.5} />,
      <Sparkle4 key={4} cx={19} cy={41} r={4.8} fill={COLORS.actionYellow} />,
    ] : motif === 'shockwave' ? [
      <Sparkle4 key={0} cx={20} cy={22} r={6.8} fill={COLORS.actionYellow} />, <Sparkle4 key={1} cx={80} cy={22} r={6.8} fill={COLORS.logicTeal} />,
      <Circle key={2} cx={50} cy={50} r={43} fill="none" stroke={COLORS.actionYellow} strokeWidth={2.5} strokeDasharray="8 6" />,
      <Sparkle4 key={3} cx={18} cy={40} r={5.2} fill={COLORS.logicTeal} />, <Sparkle4 key={4} cx={82} cy={38} r={5.2} fill={COLORS.actionYellow} />,
    ] : [
      <Sparkle4 key={0} cx={20} cy={22} r={6.8} fill={COLORS.actionYellow} />, <Sparkle4 key={1} cx={80} cy={20} r={6.2} fill="#FF9538" />,
      <Heart key={2} cx={50} cy={15} scale={0.76} fill="#FF7169" />, <Sparkle4 key={3} cx={18} cy={40} r={5.0} fill="#FF9538" />,
      <Sparkle4 key={4} cx={82} cy={38} r={5.2} fill={COLORS.actionYellow} />,
    ];
  return isMega ? all : all.slice(0, 2);
}

export const FighterEffectsOverlay: React.FC<FighterEffectsOverlayProps> = ({
  activeReaction, reactionId = 0, mood, personality, size = 72,
  animate = true, stillBurst = false, intensity = 0, cheerReleaseMs,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const effectiveAnimate = animate && !reducedMotion;
  const isStatic = !effectiveAnimate || stillBurst;
  const [displayedIntensity, setDisplayedIntensity] = useState(intensity);
  if (appActive && activeReaction && displayedIntensity !== intensity) setDisplayedIntensity(intensity);

  const { renderedReaction, reducedOpacity } = useReducedBurstLatch(activeReaction, reactionId, isStatic, appActive, HIT.snapMs);
  const effRx = activeReaction ?? renderedReaction;
  const effInt = activeReaction ? intensity : displayedIntensity;
  const showAmbient = !activeReaction;
  const isThrow = effRx === 'throw';
  const defaultHoldMs = FIGHTER_REACTION_HOLD_MS.joy;
  const holdMs = activeReaction === 'throw' ? Math.round(THROW.expressionHoldMs * 0.72) : activeReaction ? (FIGHTER_REACTION_HOLD_MS[activeReaction] ?? defaultHoldMs) : defaultHoldMs;
  const releaseMs = Math.max(0, Math.min(holdMs - HIT.snapMs * 4, cheerReleaseMs ?? CHEER.releaseMs));

  const { particleProgresses, ambientPhase, presences: [sleepyP, urgentP, streakP] } = useEffectsDriver({
    animate: effectiveAnimate, initialAmbientHz: mood === 'sleepy' ? AMBIENT_HZ.sleepy : AMBIENT_HZ.idle,
    ambientHz: mood === 'urgent' ? AMBIENT_HZ.urgent : mood === 'sleepy' ? AMBIENT_HZ.sleepy : AMBIENT_HZ.active,
    presenceTargets: [showAmbient && mood === 'sleepy' ? 1 : 0, showAmbient && mood === 'urgent' ? 1 : 0, showAmbient && (mood === 'streak' || mood === 'victory') ? 1 : 0],
    fadeMs: CREATURE_FX.fighterAmbientFadeMs, activeReaction, reactionId, burstMs: holdMs,
    burstEasing: EASE.linear, staticBurstProgress: 0.42, stillBurst: isStatic, restartKey: personality,
    particleStaggerMs: isThrow ? HIT.snapMs * 2 : OVERLAP.primaryMs,
    particleStartOffsetMs: activeReaction === 'throw' ? THROW.windMs : activeReaction === 'joy' ? releaseMs : 0,
  });

  const sleepyStyles = [
    useSleepyStyle(ambientPhase, sleepyP, 0, effectiveAnimate),
    useSleepyStyle(ambientPhase, sleepyP, 1 / 3, effectiveAnimate),
    useSleepyStyle(ambientPhase, sleepyP, 2 / 3, effectiveAnimate),
  ] as const;

  const tStatic = isThrow ? Math.round(size * 0.15) : 0;
  const slotStyles = [
    useSlotStyle(particleProgresses[0], isThrow ? THROW_ARCS[0] : BURST_ARCS[0], isThrow ? Math.round(size * 0.3) : 0, 0, isStatic, tStatic, reducedOpacity),
    useSlotStyle(particleProgresses[1], isThrow ? THROW_ARCS[1] : BURST_ARCS[1], isThrow ? Math.round(size * 0.34) : 0, isThrow ? -2 : 0, isStatic, tStatic, reducedOpacity),
    useSlotStyle(particleProgresses[2], isThrow ? THROW_ARCS[2] : BURST_ARCS[2], isThrow ? Math.round(size * 0.27) : 0, 0, isStatic, tStatic, reducedOpacity),
    useSlotStyle(particleProgresses[3], BURST_ARCS[3], 0, 0, isStatic, 0, reducedOpacity),
    useSlotStyle(particleProgresses[4], BURST_ARCS[4], 0, 0, isStatic, 0, reducedOpacity),
  ] as const;

  const urgentStyle = useAnimatedStyle(() => {
    const p = (Math.sin(ambientPhase.value * 2) + 1) / 2;
    return { opacity: urgentP.value * (0.75 + 0.25 * p), transform: [{ translateY: -p * 2.4 }, { scale: 0.94 + p * 0.1 }] };
  });
  const streakStyle = useAnimatedStyle(() => {
    const s = Math.sin(ambientPhase.value);
    return { opacity: streakP.value * (0.76 + 0.24 * Math.abs(s)), transform: [{ translateY: s * -2.5 }, { scale: 0.95 + Math.abs(s) * 0.09 }] };
  });

  const reactionSlots: readonly React.ReactNode[] = !effRx ? []
    : effRx === 'joy' || effRx === 'ecstatic' ? renderJoySlots(personality.signatureMotif, effRx === 'ecstatic' || effInt >= 0.5)
    : effRx === 'throw' ? [
        <G key={0}><Path d="M 78 20 Q 90 32 95 48" stroke={STROKE} strokeWidth={5.0} strokeLinecap="round" fill="none" /><Path d="M 78 20 Q 90 32 95 48" stroke={COLORS.actionYellow} strokeWidth={3.0} strokeLinecap="round" fill="none" /></G>,
        <Sparkle4 key={1} cx={89} cy={24} r={5.8} fill={COLORS.actionYellow} />,
        <G key={2}><Path d="M 82 38 Q 92 48 96 60" stroke={personality.auraColor} strokeWidth={2.8} strokeLinecap="round" fill="none" /><Sparkle4 cx={92} cy={54} r={4.4} fill={personality.auraColor} /></G>,
      ]
    : effRx === 'pain' ? [
        <Path key={0} d="M 76 14 Q 80 19 76 24 M 86 14 Q 82 19 86 24 M 76 14 Q 81 18 86 14 M 76 24 Q 81 20 86 24" stroke={COLORS.impactRed} strokeWidth={2.8} strokeLinecap="round" fill="none" />,
        <Line key={1} x1={16} y1={22} x2={25} y2={28} stroke={COLORS.impactRed} strokeWidth={3} strokeLinecap="round" />,
        <Line key={2} x1={14} y1={33} x2={23} y2={34} stroke={COLORS.impactOrange} strokeWidth={2.8} strokeLinecap="round" />,
      ]
    : effRx === 'relief' ? [
        <G key={0}><Drop d="M 82 16 C 82 16, 88 24, 88 28 A 6 6 0 1 1 76 28 C 76 24, 82 16, 82 16 Z" fill="#38BDF8" sw={2} /><Circle cx={80.2} cy={27.5} r={1.5} fill="#FFFFFF" /></G>,
        <Sparkle4 key={1} cx={18} cy={20} r={7.0} fill={COLORS.logicTeal} />,
      ]
    : effRx === 'heal' ? [
        <G key={0} stroke={COLORS.logicTeal} strokeWidth={3.4} strokeLinecap="round"><Line x1={18} y1={16} x2={18} y2={26} /><Line x1={13} y1={21} x2={23} y2={21} /></G>,
        <Heart key={1} cx={82} cy={21} scale={0.88} fill="#FF7169" />,
        <G key={2} stroke={COLORS.logicTeal} strokeWidth={2.8} strokeLinecap="round"><Line x1={74} y1={12} x2={74} y2={18} /><Line x1={71} y1={15} x2={77} y2={15} /></G>,
      ]
    : effRx === 'powerup' ? [
        <Circle key={0} cx={50} cy={50} r={43} fill="none" stroke={COLORS.actionYellow} strokeWidth={3} strokeDasharray="10 5" />,
        <Sparkle4 key={1} cx={18} cy={18} r={7.0} fill={COLORS.actionYellow} />,
        <Sparkle4 key={2} cx={82} cy={18} r={7.0} fill={COLORS.logicTeal} />,
      ]
    : effRx === 'hint' ? [
        <Sparkle4 key={0} cx={50} cy={14} r={7.2} fill={COLORS.actionYellow} />,
        <Line key={1} x1={35} y1={14} x2={39} y2={16} stroke={COLORS.actionYellow} strokeWidth={2.4} strokeLinecap="round" />,
        <Line key={2} x1={65} y1={14} x2={61} y2={16} stroke={COLORS.actionYellow} strokeWidth={2.4} strokeLinecap="round" />,
      ]
    : effRx === 'pet' ? [
        <Heart key={0} cx={50} cy={15} scale={0.94} fill="#FF7169" />,
        <Sparkle4 key={1} cx={20} cy={24} r={5.2} fill={COLORS.actionYellow} />,
        <Heart key={2} cx={80} cy={22} scale={0.7} fill="#FF9538" />,
      ]
    : effRx === 'dizzy_joy' ? [
        <Heart key={0} cx={20} cy={22} scale={0.88} fill="#FF7169" />, <Heart key={1} cx={80} cy={22} scale={0.88} fill={COLORS.logicTeal} />,
        <Sparkle4 key={2} cx={50} cy={14} r={7.2} fill={COLORS.actionYellow} />, <Sparkle4 key={3} cx={18} cy={38} r={5.2} fill={COLORS.actionYellow} />,
        <Sparkle4 key={4} cx={82} cy={38} r={5.2} fill="#FF9538" />,
      ]
    : effRx === 'entrance' ? [
        <Sparkle4 key={0} cx={80} cy={20} r={6.6} fill={COLORS.actionYellow} />,
        <Sparkle4 key={1} cx={20} cy={22} r={5.2} fill={personality.auraColor} />,
      ]
    : [];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {SLEEPY_LETTERS.map((l, i) => (
        <SvgOverlayLayer key={i} style={sleepyStyles[i]}>
          <SvgText x={l.x} y={l.y} fontSize={l.size} fontWeight="900" fill={l.fill}>{l.text}</SvgText>
        </SvgOverlayLayer>
      ))}
      <SvgOverlayLayer style={urgentStyle}>
        <G>
          <Drop d="M 15 17 C 15 17, 19.5 23, 19.5 25.5 A 4.5 4.5 0 1 1 10.5 25.5 C 10.5 23, 15 17, 15 17 Z" fill="#38BDF8" sw={1.8} />
          <Line x1={84} y1={11} x2={84} y2={22} stroke={COLORS.impactRed} strokeWidth={4} strokeLinecap="round" />
          <Circle cx={84} cy={27.5} r={2.3} fill={COLORS.impactRed} />
        </G>
      </SvgOverlayLayer>
      <SvgOverlayLayer style={streakStyle}>
        <G><Sparkle4 cx={18} cy={22} r={6.0} fill={COLORS.actionYellow} /><Sparkle4 cx={82} cy={20} r={5.6} fill={personality.auraColor} /></G>
      </SvgOverlayLayer>
      {effRx && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" testID={`fighter-fx-${effRx}`}>
          {reactionSlots.map((emblem, idx) => emblem && <SvgOverlayLayer key={idx} style={slotStyles[idx]}>{emblem}</SvgOverlayLayer>)}
        </View>
      )}
    </View>
  );
};
