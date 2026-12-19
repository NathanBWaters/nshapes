import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type EasingFunction, type SharedValue, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import { SvgOverlayLayer } from '@/components/creatures/motionHelpers';
import { BURST_ARC_PRESETS, BurstArcSpec, sampleBurstParticle, useEffectsDriver, useReducedBurstLatch } from '@/components/creatures/useEffectsDriver';
import { STROKE, StarBurst } from '@/components/illustration/primitives';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { CREATURE_FX, EASE, ENEMY_ATTACK, HIT, HitKind, MS, OVERLAP } from '@/utils/motion';
import { EnemyAmbientMood, EnemyPersonalityProfile, EnemyReactionType } from '@/utils/enemyAnimations';

interface EnemyEffectsOverlayProps {
  activeReaction: EnemyReactionType | null; reactionId?: number; mood: EnemyAmbientMood;
  personality: EnemyPersonalityProfile; animate?: boolean; stillBurst?: boolean;
  hideImpactStars?: boolean; hitKind?: HitKind; attackStrikeDelayMs?: number; entranceLandingDelayMs?: number;
}

const STAR_FRAME = HIT.snapMs / HIT.starsMs;

const SPECS: Record<'pain' | 'slash' | 'regen' | 'entrance', readonly [BurstArcSpec, BurstArcSpec, BurstArcSpec]> = {
  pain: [
    { spreadX: 12, bowX: 3, liftY: 14, gravityY: 4, spinDeg: 26 },
    { spreadX: -14, bowX: -3, liftY: 12, gravityY: 5, spinDeg: -28 },
    { spreadX: 7, bowX: 2, liftY: 17, gravityY: 6, spinDeg: 16 },
  ],
  slash: [
    { spreadX: -8, bowX: -3, liftY: 5, gravityY: 3, spinDeg: -10 },
    { spreadX: -10, bowX: -2, liftY: 8, gravityY: 5, spinDeg: -14 },
    { spreadX: -7, bowX: -2, liftY: 4, gravityY: 6, spinDeg: -8 },
  ],
  regen: [
    { spreadX: -8, bowX: -4, liftY: 20, gravityY: -8, spinDeg: -10 },
    { spreadX: 9, bowX: 4, liftY: 24, gravityY: -10, spinDeg: 12 },
    { spreadX: 2, bowX: -3, liftY: 16, gravityY: -6, spinDeg: 6 },
  ],
  entrance: [
    { spreadX: -15, bowX: -3, liftY: 12, gravityY: 7, spinDeg: -20 },
    { spreadX: 15, bowX: 3, liftY: 12, gravityY: 7, spinDeg: 20 },
    { spreadX: -5, bowX: 2, liftY: 15, gravityY: 8, spinDeg: -12 },
  ],
};

const specFor = (rx: EnemyReactionType | null, slot: 0 | 1 | 2) =>
  rx === 'attack' || rx === 'rage_spin' ? SPECS.slash[slot]
    : rx === 'regen' ? SPECS.regen[slot]
    : rx === 'entrance' ? SPECS.entrance[slot]
    : rx === 'pain' ? SPECS.pain[slot]
    : BURST_ARC_PRESETS[slot === 0 ? 0 : slot === 1 ? 2 : 4];

function useParticleStyle(progress: SharedValue<number>, spec: BurstArcSpec, still: boolean) {
  return useAnimatedStyle(() => {
    if (still) return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 1 }] };
    const s = sampleBurstParticle(progress.value, spec);
    return { opacity: s.opacity, transform: [{ translateX: s.tx }, { translateY: s.ty }, { rotate: `${s.rotDeg}deg` }, { scale: s.scale }] };
  });
}

const AngerVein = ({ cx, cy, scale = 1 }: { cx: number; cy: number; scale?: number }) => (
  <G transform={`translate(${cx}, ${cy}) scale(${scale})`}>
    <Path d="M -6 -2 Q -2 -2 -2 -6 M 2 -6 Q 2 -2 6 -2 M 6 2 Q 2 2 2 6 M -2 6 Q -2 2 -6 2" stroke={COLORS.impactRed} strokeWidth={2.6} strokeLinecap="round" fill="none" />
  </G>
);

const RegenCross = ({ x, y, scale = 1, fill = COLORS.logicTeal }: { x: number; y: number; scale?: number; fill?: string }) => (
  <G transform={`translate(${x}, ${y}) scale(${scale})`}>
    <Path d="M -2 -6 H 2 V -2 H 6 V 2 H 2 V 6 H -2 V 2 H -6 V -2 H -2 Z" fill={fill} stroke={STROKE} strokeWidth={1.5} />
  </G>
);

const DualPath = ({ d, color, outerW, innerW }: { d: string; color: string; outerW: number; innerW: number }) => (
  <>
    <Path d={d} stroke={STROKE} strokeWidth={outerW} strokeLinecap="round" fill="none" />
    <Path d={d} stroke={color} strokeWidth={innerW} strokeLinecap="round" fill="none" />
  </>
);

const ZapRim = () => (
  <G testID="enemy-fx-zap-rim">
    <Circle cx={50} cy={50} r={45} fill="none" stroke={STROKE} strokeWidth={4.2} strokeDasharray="8 5" />
    <Circle cx={50} cy={50} r={45} fill="none" stroke={COLORS.logicTeal} strokeWidth={2.2} strokeDasharray="8 5" />
    <Path d="M 16 20 L 24 27 L 19 30 L 27 38" stroke={COLORS.actionYellow} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M 84 22 L 76 29 L 81 32 L 73 40" stroke={COLORS.logicTeal} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </G>
);

export const EnemyEffectsOverlay: React.FC<EnemyEffectsOverlayProps> = ({
  activeReaction, reactionId = 0, mood, personality, animate = true, stillBurst = false,
  hideImpactStars = false, hitKind = 'throw',
  attackStrikeDelayMs = ENEMY_ATTACK.windMs + ENEMY_ATTACK.coilHoldMs,
  entranceLandingDelayMs = CREATURE_FX.entranceDropMs,
}) => {
  const appActive = useAppActive();
  const reducedMotion = Boolean(useReducedMotion());
  const isStillMode = !animate || stillBurst || reducedMotion;
  const showAmbient = !activeReaction;
  const impact = activeReaction === 'pain' || activeReaction === 'crit_pain';
  const effectiveRx = hideImpactStars && impact ? null : activeReaction;

  const { renderedReaction, reducedOpacity } = useReducedBurstLatch(effectiveRx, reactionId, isStillMode, appActive);

  const startOffsetMs = effectiveRx === 'attack' ? attackStrikeDelayMs : effectiveRx === 'entrance' ? entranceLandingDelayMs : 0;
  const burstMs = impact
    ? HIT.starsMs
    : effectiveRx === 'attack' ? Math.max(CREATURE_FX.enemyBurstMs, attackStrikeDelayMs + MS.move + MS.feedback) : CREATURE_FX.enemyBurstMs;

  const ENEMY_AMBIENT_HZ = { initial: 0.7, default: 0.95, enraged: 1.65, sleepy: 0.42 } as const;
  const {
    burstProgress, particleProgresses: [p0, p1, p2, p3], ambientPhase,
    presences: [sleepyPresence, enragedPresence, corneredPresence],
  } = useEffectsDriver({
    animate: !isStillMode, initialAmbientHz: ENEMY_AMBIENT_HZ.initial,
    ambientHz: mood === 'enraged' ? ENEMY_AMBIENT_HZ.enraged : mood === 'sleepy' ? ENEMY_AMBIENT_HZ.sleepy : ENEMY_AMBIENT_HZ.default,
    presenceTargets: [showAmbient && mood === 'sleepy' ? 1 : 0, showAmbient && (mood === 'enraged' || mood === 'victory') ? 1 : 0, showAmbient && mood === 'cornered' ? 1 : 0],
    fadeMs: CREATURE_FX.ambientFadeMs, activeReaction: effectiveRx, reactionId, burstMs,
    burstEasing: EASE.enter as unknown as EasingFunction, staticBurstProgress: impact ? 0.3 : 0.5,
    stillBurst: isStillMode, rehitFrom: impact ? STAR_FRAME : undefined,
    particleStaggerMs: impact ? OVERLAP.primaryMs : Math.round(OVERLAP.secondaryMs * 0.65),
    particleStartOffsetMs: startOffsetMs,
  });

  const displayRx = isStillMode ? renderedReaction : effectiveRx;
  const displayImpact = displayRx === 'pain' || displayRx === 'crit_pain';

  const burstWrapperStyle = useAnimatedStyle(() => ({ opacity: isStillMode ? reducedOpacity.value : 1 }));
  const ringStyle = useAnimatedStyle(() => {
    if (isStillMode) return { opacity: 1, transform: [{ scale: 1 }] };
    const p = p0.value, inv = 1 - p, easeOut = 1 - inv * inv * inv;
    return displayImpact
      ? { opacity: interpolate(p, [0, STAR_FRAME * 0.5, 0.58, 1], [0, 1, 0.92, 0], 'clamp'), transform: [{ scale: 0.84 + easeOut * 0.34 }] }
      : { opacity: interpolate(p, [0, 0.14, 0.68, 1], [0, 0.96, 0.85, 0], 'clamp'), transform: [{ scale: 0.72 + easeOut * 0.44 }] };
  });

  const ps = [
    useParticleStyle(p0, specFor(displayRx, 0), isStillMode),
    useParticleStyle(p1, specFor(displayRx, 1), isStillMode),
    useParticleStyle(p2, specFor(displayRx, 2), isStillMode),
    useParticleStyle(p3, BURST_ARC_PRESETS[3], isStillMode),
  ] as const;

  const pokeStyle = useAnimatedStyle(() => {
    if (isStillMode) return { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] };
    const p = burstProgress.value, inv = 1 - p;
    return {
      opacity: interpolate(p, [0, 0.12, 0.72, 1], [0, 1, 0.92, 0], 'clamp'),
      transform: [{ translateY: 2 - (1 - inv * inv * inv) * 11 }, { scale: 0.65 + Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.65) * 0.48 }],
    };
  });
  const sleepySmallStyle = useAnimatedStyle(() => {
    const raw = ambientPhase.value / (Math.PI * 2);
    const t = raw - Math.floor(raw);
    const e = 1 - (1 - t) * (1 - t);
    const env = t < 0.18 ? t / 0.18 : t > 0.7 ? (1 - t) / 0.3 : 1;
    return {
      opacity: sleepyPresence.value * (isStillMode ? 0.85 : env),
      transform: [
        { translateX: isStillMode ? 0 : Math.sin(t * Math.PI * 2) * 2.2 },
        { translateY: isStillMode ? -2 : 2 - e * 10 },
        { scale: isStillMode ? 0.92 : 0.76 + e * 0.3 },
      ],
    };
  });
  const sleepyBigStyle = useAnimatedStyle(() => {
    const raw = ambientPhase.value / (Math.PI * 2) + 0.46;
    const t = raw - Math.floor(raw);
    const e = 1 - (1 - t) * (1 - t);
    const env = t < 0.18 ? t / 0.18 : t > 0.7 ? (1 - t) / 0.3 : 1;
    return {
      opacity: sleepyPresence.value * (isStillMode ? 0.92 : env),
      transform: [
        { translateX: isStillMode ? 2 : Math.sin(t * Math.PI * 2 + 0.8) * 2.6 + e * 2.2 },
        { translateY: isStillMode ? -5 : 1 - e * 12 },
        { scale: isStillMode ? 1.0 : 0.78 + e * 0.34 },
      ],
    };
  });
  const enragedStyle = useAnimatedStyle(() => {
    const s = (Math.sin(ambientPhase.value * 2) + 1) * 0.5;
    return { opacity: enragedPresence.value * (0.65 + 0.35 * s), transform: [{ scale: 0.95 + 0.12 * s }] };
  });
  const corneredStyle = useAnimatedStyle(() => ({
    opacity: corneredPresence.value * 0.85, transform: [{ translateX: Math.sin(ambientPhase.value * 2) * 1.4 }],
  }));

  const renderBurst = () => {
    if (!displayRx) return null;
    if (displayRx === 'poke') {
      return (
        <Animated.View style={[StyleSheet.absoluteFill, burstWrapperStyle]}>
          <SvgOverlayLayer style={pokeStyle} testID="enemy-fx-poke"><AngerVein cx={78} cy={20} scale={1.15} /></SvgOverlayLayer>
        </Animated.View>
      );
    }

    const overflow = displayRx === 'attack' || displayRx === 'rage_spin';
    const ringEl =
      displayRx === 'pain' && hitKind === 'zap' ? <ZapRim />
        : displayRx === 'crit_pain' ? (
            <>
              {hitKind === 'zap' && <ZapRim />}
              <Circle cx={50} cy={50} r={43} fill="none" stroke={STROKE} strokeWidth={4.4} strokeDasharray="7 5" />
              <Circle cx={50} cy={50} r={43} fill="none" stroke="#9333EA" strokeWidth={2.4} strokeDasharray="7 5" />
            </>
          )
        : displayRx === 'entrance' ? <DualPath d="M 12 84 Q 50 94 88 84" color={personality.auraColor} outerW={4.2} innerW={2.4} />
        : null;

    const slots: readonly (React.ReactNode | null)[] =
      displayRx === 'pain' ? [
        <StarBurst key={0} cx={74} cy={24} outer={10} inner={4.4} tips={8} fill={COLORS.actionYellow} />,
        <StarBurst key={1} cx={24} cy={30} outer={7.2} inner={3.2} tips={8} fill={COLORS.impactOrange} />,
        <G key={2}><Line x1={14} y1={20} x2={24} y2={26} stroke={COLORS.impactRed} strokeWidth={2.8} strokeLinecap="round" /><Line x1={86} y1={16} x2={76} y2={22} stroke={COLORS.impactRed} strokeWidth={2.8} strokeLinecap="round" /></G>,
      ] : displayRx === 'crit_pain' ? [
        <StarBurst key={0} cx={76} cy={22} outer={12} inner={5.2} tips={8} fill={COLORS.actionYellow} />,
        <StarBurst key={1} cx={22} cy={24} outer={9} inner={4.0} tips={8} fill="#EC4899" />,
        <StarBurst key={2} cx={80} cy={68} outer={8} inner={3.5} tips={8} fill={COLORS.logicTeal} />,
        <StarBurst key={3} cx={22} cy={68} outer={6.5} inner={2.9} tips={5} fill={COLORS.impactOrange} />,
      ] : displayRx === 'taunt' ? [
        <Path key={0} d="M 16 18 L 23 25 L 18 27 L 25 34" stroke={personality.auraColor} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
        <SvgText key={1} x={68} y={22} fontSize={12} fontWeight="900" fill={COLORS.impactRed} stroke={STROKE} strokeWidth={0.5}>HA!</SvgText>,
        <Path key={2} d="M 84 18 L 77 25 L 82 27 L 75 34" stroke={COLORS.actionYellow} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
      ] : displayRx === 'attack' || displayRx === 'rage_spin' ? [
        <DualPath key={0} d="M 16 16 C 3 32, 1 54, 13 78" color={COLORS.impactRed} outerW={5.2} innerW={2.8} />,
        <DualPath key={1} d="M 9 22 C -1 38, -2 58, 9 82" color={COLORS.impactOrange} outerW={4.4} innerW={2.3} />,
        <StarBurst key={2} cx={9} cy={22} outer={7.2} inner={3.1} tips={5} fill={COLORS.actionYellow} />,
        <StarBurst key={3} cx={84} cy={74} outer={6.2} inner={2.7} tips={5} fill={personality.auraColor} />,
      ] : displayRx === 'regen' ? [
        <RegenCross key={0} x={22} y={34} />,
        <RegenCross key={1} x={78} y={30} scale={0.92} />,
        <RegenCross key={2} x={72} y={48} scale={0.76} fill="#99F6E4" />,
      ] : [
        <Circle key={0} cx={22} cy={82} r={5} fill="#E7E5E4" stroke={STROKE} strokeWidth={1.8} />,
        <Circle key={1} cx={78} cy={82} r={5} fill="#E7E5E4" stroke={STROKE} strokeWidth={1.8} />,
        <StarBurst key={2} cx={50} cy={86} outer={6.5} inner={2.8} tips={5} fill={COLORS.actionYellow} />,
      ];

    return (
      <Animated.View style={[StyleSheet.absoluteFill, burstWrapperStyle]} testID={`enemy-fx-${displayRx}`}>
        {ringEl && <SvgOverlayLayer style={ringStyle}>{ringEl}</SvgOverlayLayer>}
        {slots.map((el, i) => el && <SvgOverlayLayer key={i} style={ps[i]} overflowVisible={overflow}>{el}</SvgOverlayLayer>)}
      </Animated.View>
    );
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <SvgOverlayLayer style={sleepySmallStyle}>
        <G testID={mood === 'sleepy' ? 'enemy-ambient-sleepy' : undefined}>
          <SvgText x={73} y={28} fontSize={10} fontWeight="900" fill={COLORS.logicTeal} stroke={STROKE} strokeWidth={0.5}>z</SvgText>
        </G>
      </SvgOverlayLayer>
      <SvgOverlayLayer style={sleepyBigStyle}>
        <G>
          <SvgText x={80} y={19} fontSize={13} fontWeight="900" fill={COLORS.logicTeal} stroke={STROKE} strokeWidth={0.6}>Z</SvgText>
        </G>
      </SvgOverlayLayer>
      <SvgOverlayLayer style={enragedStyle}>
        <G testID={mood === 'enraged' ? 'enemy-ambient-enraged' : undefined}>
          <AngerVein cx={80} cy={18} scale={0.95} />
          <Path d="M 14 68 Q 9 56 17 47" stroke={personality.auraColor} strokeWidth={2.4} strokeLinecap="round" fill="none" />
          <Path d="M 86 64 Q 91 52 82 43" stroke={personality.auraColor} strokeWidth={2.4} strokeLinecap="round" fill="none" />
        </G>
      </SvgOverlayLayer>
      <SvgOverlayLayer style={corneredStyle}>
        <G testID={mood === 'cornered' ? 'enemy-ambient-cornered' : undefined}>
          <Path d="M 16 24 C 14 29, 14 33, 16.5 33 C 19 33, 19 29, 16 24 Z" fill="#38BDF8" stroke={STROKE} strokeWidth={1.5} />
        </G>
      </SvgOverlayLayer>
      {renderBurst()}
    </View>
  );
};
