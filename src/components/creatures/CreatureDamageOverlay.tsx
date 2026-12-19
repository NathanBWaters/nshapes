import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import { STROKE, StarBurst } from '@/components/illustration/primitives';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { CreatureHealthState } from '@/utils/creatureAnimations';
import { ACCESSIBLE, EASE, HIT, MS, SPRING, SQUASH_TIER, exitMs, reducedFadeMs, stayTiming, volumeScale } from '@/utils/motion';
import { advancePhase } from '@/utils/proceduralMotion';
import { SvgOverlayLayer } from './motionHelpers';

const HEALTH_SEVERITY: Record<CreatureHealthState, number> = {
  pristine: 0, scuffed: 1, battered: 2, critical: 3, knocked_out: 4,
};

const clearTimer = (ref: React.MutableRefObject<ReturnType<typeof setTimeout> | null>) => {
  if (ref.current) { clearTimeout(ref.current); ref.current = null; }
};

/** Progressive battle-wear (band-aid, X-plaster, gauze, sweat drop, orbiting KO stars) with fade exits. */
export const CreatureDamageOverlay: React.FC<{
  healthState: CreatureHealthState;
  headStyle?: StyleProp<ViewStyle>;
  animate?: boolean;
  suppressBandages?: boolean;
  testID?: string;
}> = ({ healthState, headStyle, animate = true, suppressBandages = false, testID }) => {
  const reducedMotion = useReducedMotion();
  const motionEnabled = animate && !reducedMotion;
  const shouldFade = animate || reducedMotion;

  const [mountDamage, setMountDamage] = useState(healthState !== 'pristine');
  const [mountKO, setMountKO] = useState(healthState === 'knocked_out');
  const [displayState, setDisplayState] = useState<CreatureHealthState>(healthState);

  const orbitPhase = useSharedValue(0), sweatPhase = useSharedValue(0), badgePop = useSharedValue(1);
  const damagePresence = useSharedValue(healthState === 'pristine' ? 0 : 1);
  const koPresence = useSharedValue(healthState === 'knocked_out' ? 1 : 0);

  const prevSevRef = useRef(HEALTH_SEVERITY[healthState]);
  const dmgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const koTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasSweat = !suppressBandages && (displayState === 'battered' || displayState === 'critical');

  useGuardedFrameCallback((frameInfo) => {
    'worklet';
    const dtMs = frameInfo.timeSincePreviousFrame;
    if (dtMs === null || dtMs <= 0) return;
    const dt = Math.min(dtMs / 1000, 0.11);
    if (mountKO) orbitPhase.value = advancePhase(orbitPhase.value, 0.58, dt);
    if (hasSweat) sweatPhase.value = advancePhase(sweatPhase.value, 0.92, dt);
  }, motionEnabled && (hasSweat || mountKO), 'CreatureDamageOverlay', 12);

  useEffect(() => {
    const nextSev = HEALTH_SEVERITY[healthState], prevSev = prevSevRef.current;
    prevSevRef.current = nextSev;
    clearTimer(dmgTimerRef);
    clearTimer(koTimerRef);

    if (healthState !== 'pristine') {
      setDisplayState(healthState);
      setMountDamage(true);
      damagePresence.value = shouldFade
        ? stayTiming(1, { duration: motionEnabled ? MS.feedback : reducedFadeMs(MS.feedback), easing: EASE.ui })
        : 1;
      if (motionEnabled && nextSev > prevSev) { badgePop.value = 0.88; badgePop.value = withSpring(1, SPRING.playful); }
      else badgePop.value = 1;
    } else {
      badgePop.value = 1;
      if (shouldFade && prevSev > 0) {
        const outDur = motionEnabled ? exitMs(MS.quick) : reducedFadeMs(MS.quick);
        damagePresence.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
        dmgTimerRef.current = setTimeout(() => { dmgTimerRef.current = null; setMountDamage(false); setDisplayState('pristine'); }, outDur + HIT.snapMs);
      } else { damagePresence.value = 0; setMountDamage(false); setDisplayState('pristine'); }
    }

    if (healthState === 'knocked_out') {
      setMountKO(true);
      koPresence.value = shouldFade
        ? stayTiming(1, { duration: motionEnabled ? MS.quick : ACCESSIBLE.fadeMs, easing: EASE.enter })
        : 1;
    } else if (prevSev === 4 || mountKO) {
      if (shouldFade) {
        const koOutDur = motionEnabled ? exitMs(MS.panel) : ACCESSIBLE.fadeMs;
        koPresence.value = stayTiming(0, { duration: koOutDur, easing: EASE.exitSoft });
        koTimerRef.current = setTimeout(() => { koTimerRef.current = null; setMountKO(false); }, koOutDur + HIT.snapMs);
      } else { koPresence.value = 0; setMountKO(false); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [healthState, motionEnabled, shouldFade, badgePop, damagePresence, koPresence]);

  useEffect(() => () => {
    clearTimer(dmgTimerRef);
    clearTimer(koTimerRef);
    cancelAnimation(badgePop);
    cancelAnimation(damagePresence);
    cancelAnimation(koPresence);
  }, [badgePop, damagePresence, koPresence]);

  const damageFadeStyle = useAnimatedStyle(() => ({ opacity: damagePresence.value }));
  const badgePopStyle = useAnimatedStyle(() => {
    const vol = volumeScale(badgePop.value, SQUASH_TIER.ui.conserve);
    return { opacity: damagePresence.value, transform: [{ scaleX: vol.scaleX }, { scaleY: vol.scaleY }] };
  });
  const dizzyStarsStyle = useAnimatedStyle(() => ({
    opacity: koPresence.value,
    transform: [
      { translateX: motionEnabled ? Math.sin(orbitPhase.value) * 4.5 : 0 },
      { translateY: motionEnabled ? Math.cos(orbitPhase.value * 2) * 1.3 : 0 },
      { rotate: `${motionEnabled ? Math.sin(orbitPhase.value) * 7.5 : 0}deg` },
      { scale: motionEnabled ? 0.85 + 0.15 * koPresence.value + Math.cos(orbitPhase.value) * 0.04 : 1 },
    ],
  }));
  const sweatStyle = useAnimatedStyle(() => {
    const norm = sweatPhase.value / (Math.PI * 2);
    const dropOp = norm < 0.15 ? norm / 0.15 : norm > 0.85 ? (1 - norm) / 0.15 : 1;
    return { opacity: (motionEnabled ? dropOp : 1) * damagePresence.value, transform: [{ translateY: motionEnabled ? norm * norm * 3.4 : 0 }] };
  });

  if (!mountDamage && !mountKO) return null;
  const sev = HEALTH_SEVERITY[displayState === 'pristine' ? healthState : displayState];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID={testID ?? `fighter-damage-${healthState}`}>
      {!suppressBandages && mountDamage && (
        <>
          <SvgOverlayLayer style={damageFadeStyle}>
            {sev >= 1 && (
              <G stroke={STROKE} strokeWidth={2} strokeLinecap="round" opacity={0.75}>
                <Line x1={33} y1={72} x2={38} y2={70} /><Line x1={34} y1={75.5} x2={39} y2={73.5} />
              </G>
            )}
            {sev >= 2 && (
              <G stroke={STROKE} strokeWidth={2.1} strokeLinecap="round" opacity={0.82}>
                <Line x1={61} y1={74} x2={66} y2={76} /><Line x1={60} y1={77.5} x2={65} y2={79.5} />
                <Path d="M 46 81 L 49 79 L 52 81.5" fill="none" />
              </G>
            )}
          </SvgOverlayLayer>
          <Animated.View style={[StyleSheet.absoluteFill, headStyle]}>
            <SvgOverlayLayer style={badgePopStyle}>
              {sev >= 1 && (
                <G transform="rotate(-18, 29, 51)">
                  <Rect x={21.5} y={48} width={15} height={6.2} rx={3} fill="#FDE68A" stroke={STROKE} strokeWidth={1.8} />
                  <Rect x={26.5} y={48.5} width={5} height={5.2} rx={1} fill="#F59E0B" opacity={0.55} />
                </G>
              )}
              {sev === 2 && (
                <G transform="translate(64, 30)">
                  <G transform="rotate(42)"><Rect x={-7} y={-2.5} width={14} height={5} rx={2.2} fill="#FEF3C7" stroke={STROKE} strokeWidth={1.7} /></G>
                  <G transform="rotate(-42)"><Rect x={-7} y={-2.5} width={14} height={5} rx={2.2} fill="#FEF3C7" stroke={STROKE} strokeWidth={1.7} /></G>
                </G>
              )}
              {sev >= 3 && (
                <G>
                  <Path d="M 24 31 Q 50 23 76 31 L 75 38 Q 50 31 25 38 Z" fill="#FFFFFF" stroke={STROKE} strokeWidth={2.4} strokeLinejoin="round" />
                  <Line x1={36} y1={28.5} x2={41} y2={35} stroke="#CBD5E1" strokeWidth={1.8} strokeLinecap="round" />
                  <Line x1={58} y1={28.5} x2={53} y2={35} stroke="#CBD5E1" strokeWidth={1.8} strokeLinecap="round" />
                  <Line x1={65} y1={30.5} x2={65} y2={35.5} stroke="#FF7169" strokeWidth={2.2} strokeLinecap="round" />
                  <Line x1={62.5} y1={33} x2={67.5} y2={33} stroke="#FF7169" strokeWidth={2.2} strokeLinecap="round" />
                </G>
              )}
            </SvgOverlayLayer>
          </Animated.View>
          {(sev === 2 || sev === 3) && (
            <Animated.View style={[StyleSheet.absoluteFill, headStyle]}>
              <SvgOverlayLayer style={sweatStyle}>
                <Path d="M 79 35 C 79 35, 83.5 41, 83.5 43.8 A 4.5 4.5 0 1 1 74.5 43.8 C 74.5 41, 79 35, 79 35 Z" fill="#38BDF8" stroke={STROKE} strokeWidth={1.8} />
                <Circle cx={77.8} cy={43.5} r={1.1} fill="#FFFFFF" />
              </SvgOverlayLayer>
            </Animated.View>
          )}
        </>
      )}
      {mountKO && (
        <SvgOverlayLayer style={dizzyStarsStyle} testID="creature-ko-stars">
          <Ellipse cx={50} cy={13} rx={24} ry={6.5} fill="none" stroke={COLORS.actionYellow} strokeWidth={2} strokeDasharray="5 4" />
          <StarBurst cx={26} cy={13} outer={5.5} inner={2.475} fill={COLORS.actionYellow} strokeWidth={1.5} />
          <StarBurst cx={50} cy={7.5} outer={6.5} inner={2.925} fill="#FF9538" strokeWidth={1.5} />
          <StarBurst cx={74} cy={13} outer={5.5} inner={2.475} fill={COLORS.actionYellow} strokeWidth={1.5} />
        </SvgOverlayLayer>
      )}
    </View>
  );
};
