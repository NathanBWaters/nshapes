import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { Svg, Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import { COLORS } from '@/utils/colors';
import { STROKE, StarBurst } from '@/components/illustration/primitives';
import { CreatureHealthState } from '@/utils/creatureAnimations';
import { ACCESSIBLE, EASE, MS, SPRING, STAYS, exitMs, reducedMs } from '@/utils/motion';
import { advancePhase } from '@/utils/proceduralMotion';

interface CreatureDamageOverlayProps {
  healthState: CreatureHealthState;
  headStyle?: StyleProp<ViewStyle>;
  animate?: boolean;
  /** Suppress bipedal SVG bandages/plasters/gauze (used for enemies & sprite atlases while preserving KO stars). */
  suppressBandages?: boolean;
  testID?: string;
}

const HEALTH_SEVERITY: Record<CreatureHealthState, number> = {
  pristine: 0,
  scuffed: 1,
  battered: 2,
  critical: 3,
  knocked_out: 4,
};

/**
 * Renders progressive cartoon battle-wear over a fighter or enemy rig with continuous
 * phase-integrated KO star orbits, smooth gravity-eased sweat drips, spring pop-in,
 * and graceful mount-until-exited fade-outs (preserving meaning with `STAYS` under reduced motion):
 * - pristine: fades bandages/KO out cleanly before unmounting
 * - scuffed: cheek band-aid + minor fur/feather scuff marks
 * - battered: + brow X-plaster + temple sweat drop + heavier torso scuffs
 * - critical: + wrapped white gauze forehead bandage + dripping sweat
 * - knocked_out: + elliptical 3D-feel orbiting dizzy KO stars above head
 */
export const CreatureDamageOverlay: React.FC<CreatureDamageOverlayProps> = ({
  healthState,
  headStyle,
  animate = true,
  suppressBandages = false,
  testID,
}) => {
  const reducedMotion = useReducedMotion();
  const motionEnabled = animate && !reducedMotion;
  const shouldFadeTransition = animate || reducedMotion;

  const [mountDamage, setMountDamage] = useState(healthState !== 'pristine');
  const [mountKO, setMountKO] = useState(healthState === 'knocked_out');
  const [displayState, setDisplayState] = useState<CreatureHealthState>(healthState);

  const orbitPhase = useSharedValue(0);
  const sweatPhase = useSharedValue(0);
  const badgePop = useSharedValue(1);
  const damagePresence = useSharedValue(healthState === 'pristine' ? 0 : 1);
  const koPresence = useSharedValue(healthState === 'knocked_out' ? 1 : 0);

  const prevSeverityRef = useRef<number>(HEALTH_SEVERITY[healthState]);
  const damageExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const koExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasSweat = !suppressBandages && (displayState === 'battered' || displayState === 'critical');
  const frameActive = motionEnabled && (hasSweat || mountKO);

  useGuardedFrameCallback((frameInfo) => {
    'worklet';
    const dtMs = frameInfo.timeSincePreviousFrame;
    if (dtMs === null || dtMs <= 0) return;
    const dt = Math.min(dtMs / 1000, 0.05);
    if (mountKO) {
      orbitPhase.value = advancePhase(orbitPhase.value, 0.58, dt);
    }
    if (hasSweat) {
      sweatPhase.value = advancePhase(sweatPhase.value, 0.92, dt);
    }
  }, frameActive, 'CreatureDamageOverlay');

  useEffect(() => {
    const nextSev = HEALTH_SEVERITY[healthState];
    const prevSev = prevSeverityRef.current;
    prevSeverityRef.current = nextSev;

    if (damageExitTimerRef.current) {
      clearTimeout(damageExitTimerRef.current);
      damageExitTimerRef.current = null;
    }
    if (koExitTimerRef.current) {
      clearTimeout(koExitTimerRef.current);
      koExitTimerRef.current = null;
    }

    if (healthState !== 'pristine') {
      setDisplayState(healthState);
      setMountDamage(true);
      if (shouldFadeTransition) {
        const enterDur = motionEnabled ? MS.feedback : reducedMs(MS.feedback);
        damagePresence.value = withTiming(1, {
          duration: enterDur,
          easing: EASE.ui,
          ...STAYS,
        });
      } else {
        damagePresence.value = 1;
      }

      if (motionEnabled && nextSev > prevSev && nextSev > 0) {
        // Tactile cartoon pop-in whenever new battle bandages/plasters appear
        badgePop.value = 0.88;
        badgePop.value = withSpring(1, SPRING.playful);
      } else {
        badgePop.value = 1;
      }
    } else {
      // Transitioning to pristine: fade bandages out gracefully before unmounting
      badgePop.value = 1;
      if (shouldFadeTransition && prevSev > 0) {
        const outDur = motionEnabled ? exitMs(MS.quick) : reducedMs(MS.quick);
        damagePresence.value = withTiming(0, {
          duration: outDur,
          easing: EASE.exitSoft,
          ...STAYS,
        });
        damageExitTimerRef.current = setTimeout(() => {
          damageExitTimerRef.current = null;
          setMountDamage(false);
          setDisplayState('pristine');
        }, outDur);
      } else {
        damagePresence.value = 0;
        setMountDamage(false);
        setDisplayState('pristine');
      }
    }

    if (healthState === 'knocked_out') {
      setMountKO(true);
      if (shouldFadeTransition) {
        const koEnterDur = motionEnabled ? MS.quick : ACCESSIBLE.fadeMs;
        koPresence.value = withTiming(1, {
          duration: koEnterDur,
          easing: EASE.enter,
          ...STAYS,
        });
      } else {
        koPresence.value = 1;
      }
    } else if (prevSev === HEALTH_SEVERITY.knocked_out || mountKO) {
      // Fade KO stars out gracefully before hiding (fixes previously dead koPresence fade-out)
      if (shouldFadeTransition) {
        const koOutDur = motionEnabled ? exitMs(MS.panel) : ACCESSIBLE.fadeMs;
        koPresence.value = withTiming(0, {
          duration: koOutDur,
          easing: EASE.exitSoft,
          ...STAYS,
        });
        koExitTimerRef.current = setTimeout(() => {
          koExitTimerRef.current = null;
          setMountKO(false);
        }, koOutDur);
      } else {
        koPresence.value = 0;
        setMountKO(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [healthState, motionEnabled, shouldFadeTransition, badgePop, damagePresence, koPresence]);

  useEffect(() => {
    return () => {
      if (damageExitTimerRef.current) clearTimeout(damageExitTimerRef.current);
      if (koExitTimerRef.current) clearTimeout(koExitTimerRef.current);
      cancelAnimation(badgePop);
      cancelAnimation(damagePresence);
      cancelAnimation(koPresence);
    };
  }, [badgePop, damagePresence, koPresence]);

  const damageFadeStyle = useAnimatedStyle(() => ({
    opacity: damagePresence.value,
  }));

  const badgePopStyle = useAnimatedStyle(() => ({
    opacity: damagePresence.value,
    transform: [{ scale: badgePop.value }],
  }));

  const dizzyStarsStyle = useAnimatedStyle(() => {
    const tx = motionEnabled ? Math.sin(orbitPhase.value) * 4.5 : 0;
    const ty = motionEnabled ? Math.cos(orbitPhase.value * 2) * 1.3 : 0;
    const rot = motionEnabled ? Math.sin(orbitPhase.value) * 7.5 : 0;
    const scale = motionEnabled
      ? 0.85 + 0.15 * koPresence.value + Math.cos(orbitPhase.value) * 0.04
      : 1;
    return {
      opacity: koPresence.value,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${rot}deg` }, { scale }],
    };
  });

  const sweatStyle = useAnimatedStyle(() => {
    // Asymmetric gravity drop: slow bead build-up, quick downward fall, soft fade reset
    const norm = sweatPhase.value / (Math.PI * 2);
    const dropCurve = norm * norm;
    const ty = dropCurve * 3.4;
    const dropOpacity = norm < 0.15 ? norm / 0.15 : norm > 0.85 ? (1 - norm) / 0.15 : 1;
    return {
      opacity: (motionEnabled ? dropOpacity : 1) * damagePresence.value,
      transform: [{ translateY: motionEnabled ? ty : 0 }],
    };
  });

  if (!mountDamage && !mountKO) {
    return null;
  }

  const effectiveState = displayState === 'pristine' ? healthState : displayState;
  const showBandages = !suppressBandages;
  const showScuffed = showBandages && mountDamage && effectiveState !== 'pristine';
  const showBattered =
    showBandages &&
    mountDamage &&
    (effectiveState === 'battered' ||
      effectiveState === 'critical' ||
      effectiveState === 'knocked_out');
  const showCritical =
    showBandages && mountDamage && (effectiveState === 'critical' || effectiveState === 'knocked_out');

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      testID={testID ?? `fighter-damage-${healthState}`}
    >
      {showBandages && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, damageFadeStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100">
              {showScuffed && (
                <G stroke={STROKE} strokeWidth={2} strokeLinecap="round" opacity={0.75}>
                  <Line x1={33} y1={72} x2={38} y2={70} />
                  <Line x1={34} y1={75.5} x2={39} y2={73.5} />
                </G>
              )}
              {showBattered && (
                <G stroke={STROKE} strokeWidth={2.1} strokeLinecap="round" opacity={0.82}>
                  <Line x1={61} y1={74} x2={66} y2={76} />
                  <Line x1={60} y1={77.5} x2={65} y2={79.5} />
                  <Path d="M 46 81 L 49 79 L 52 81.5" fill="none" />
                </G>
              )}
            </Svg>
          </Animated.View>

          {/* Head-mounted Band-Aids, X-Plasters & Critical Gauze Headband (nested so headStyle + badgePopStyle transforms compose!) */}
          <Animated.View style={[StyleSheet.absoluteFill, headStyle]}>
            <Animated.View style={[StyleSheet.absoluteFill, badgePopStyle]}>
              <Svg width="100%" height="100%" viewBox="0 0 100 100">
                {/* 1. Scuffed: Cheek Band-Aid on left cheek */}
                {showScuffed && (
                  <G transform="rotate(-18, 29, 51)">
                    <Rect
                      x={21.5}
                      y={48}
                      width={15}
                      height={6.2}
                      rx={3}
                      fill="#FDE68A"
                      stroke={STROKE}
                      strokeWidth={1.8}
                    />
                    <Rect
                      x={26.5}
                      y={48.5}
                      width={5}
                      height={5.2}
                      rx={1}
                      fill="#F59E0B"
                      opacity={0.55}
                    />
                  </G>
                )}

                {/* 2. Battered: Crossed X-Plaster on upper-right brow */}
                {showBattered && !showCritical && (
                  <G transform="translate(64, 30)">
                    <G transform="rotate(42)">
                      <Rect x={-7} y={-2.5} width={14} height={5} rx={2.2} fill="#FEF3C7" stroke={STROKE} strokeWidth={1.7} />
                    </G>
                    <G transform="rotate(-42)">
                      <Rect x={-7} y={-2.5} width={14} height={5} rx={2.2} fill="#FEF3C7" stroke={STROKE} strokeWidth={1.7} />
                    </G>
                  </G>
                )}

                {/* 3. Critical / KO: Wrapped White Medical Gauze Forehead Bandage! */}
                {showCritical && (
                  <G>
                    <Path
                      d="M 24 31 Q 50 23 76 31 L 75 38 Q 50 31 25 38 Z"
                      fill="#FFFFFF"
                      stroke={STROKE}
                      strokeWidth={2.4}
                      strokeLinejoin="round"
                    />
                    {/* Gauze wrap fold lines */}
                    <Line x1={36} y1={28.5} x2={41} y2={35} stroke="#CBD5E1" strokeWidth={1.8} strokeLinecap="round" />
                    <Line x1={58} y1={28.5} x2={53} y2={35} stroke="#CBD5E1" strokeWidth={1.8} strokeLinecap="round" />
                    {/* Coral med-cross pin on forehead bandage */}
                    <Line x1={65} y1={30.5} x2={65} y2={35.5} stroke="#FF7169" strokeWidth={2.2} strokeLinecap="round" />
                    <Line x1={62.5} y1={33} x2={67.5} y2={33} stroke="#FF7169" strokeWidth={2.2} strokeLinecap="round" />
                  </G>
                )}
              </Svg>
            </Animated.View>
          </Animated.View>

          {/* Dripping Temple Sweat Drop for Battered / Critical (nested so headStyle + sweatStyle transforms compose!) */}
          {mountDamage && (effectiveState === 'battered' || effectiveState === 'critical') && (
            <Animated.View style={[StyleSheet.absoluteFill, headStyle]}>
              <Animated.View style={[StyleSheet.absoluteFill, sweatStyle]}>
                <Svg width="100%" height="100%" viewBox="0 0 100 100">
                  <Path
                    d="M 79 35 C 79 35, 83.5 41, 83.5 43.8 A 4.5 4.5 0 1 1 74.5 43.8 C 74.5 41, 79 35, 79 35 Z"
                    fill="#38BDF8"
                    stroke={STROKE}
                    strokeWidth={1.8}
                  />
                  <Circle cx={77.8} cy={43.5} r={1.1} fill="#FFFFFF" />
                </Svg>
              </Animated.View>
            </Animated.View>
          )}
        </>
      )}

      {/* 4. Knocked Out: Orbiting Cartoon Dizzy Halo & Stars (stays mounted through fade-out!) */}
      {mountKO && (
        <Animated.View
          style={[StyleSheet.absoluteFill, dizzyStarsStyle]}
          testID="creature-ko-stars"
        >
          <Svg width="100%" height="100%" viewBox="0 0 100 100">
            <Ellipse
              cx={50}
              cy={13}
              rx={24}
              ry={6.5}
              fill="none"
              stroke={COLORS.actionYellow}
              strokeWidth={2}
              strokeDasharray="5 4"
            />
            <StarBurst cx={26} cy={13} outer={5.5} inner={5.5 * 0.45} fill={COLORS.actionYellow} strokeWidth={1.5} />
            <StarBurst cx={50} cy={7.5} outer={6.5} inner={6.5 * 0.45} fill="#FF9538" strokeWidth={1.5} />
            <StarBurst cx={74} cy={13} outer={5.5} inner={5.5 * 0.45} fill={COLORS.actionYellow} strokeWidth={1.5} />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
};
