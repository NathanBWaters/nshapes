import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { cancelAnimation, SharedValue, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Circle, Ellipse, G, Line, Path, Polygon, Rect, Svg } from 'react-native-svg';
import { STORYBOOK_BATTLE_WEAR } from '@/theme/storybookArtTokens';
import { CreatureHealthState } from '@/utils/creatureAnimations';
import { ACCESSIBLE, EASE, HIT, MS, SPRING, exitMs, reducedFadeMs, stayTiming } from '@/utils/motion';
import { FACE_BUF } from './faceBuffer';
import type { CharacterSockets } from './types';

const TWO_PI = Math.PI * 2;
const SVG_OVERFLOW = { overflow: 'visible' } as const;
const HEALTH_SEVERITY: Record<CreatureHealthState, number> = { pristine: 0, scuffed: 1, battered: 2, critical: 3, knocked_out: 4 };

export interface RigBattleWearLayout {
  cheekCx: number; cheekCy: number;
  browCx: number; browCy: number;
  gauzeCx: number; gauzeTopY: number; gauzeBotY: number; gauzeHalfTop: number; gauzeHalfBot: number;
  gauzeArchLift: number; gauzeCrossX: number; gauzeCrossY: number;
  sweatX: number; sweatY: number;
  torsoLeftX: number; torsoLeftY: number; torsoRightX: number; torsoRightY: number; torsoBellyX: number; torsoBellyY: number;
  koHaloCx: number; koHaloCy: number;
}

export function computeRigBattleWearLayout(sockets: CharacterSockets): RigBattleWearLayout {
  const { eyes, hat, torso } = sockets;
  const rightEdge = eyes.rightTempleX ?? eyes.x + (eyes.x - eyes.templeX);
  const leftEyeX = eyes.x - eyes.eyeSpan / 2;
  const eyeR = eyes.eyeRadius ?? 4.5;
  const foreheadSpan = Math.max(12, eyes.y - hat.y);
  const gauzeTopY = hat.y + foreheadSpan * 0.3;
  const gauzeBotY = gauzeTopY + 5.6;
  const gauzeHalfTop = hat.bandWidth * 0.49;
  const torsoHalfW = torso.width * 0.24;

  return {
    cheekCx: Math.max(eyes.templeX + 9.4, leftEyeX - 4.4),
    cheekCy: eyes.y + Math.min(8.4, eyeR * 1.78),
    browCx: eyes.x + eyes.eyeSpan * 0.43,
    browCy: hat.y + foreheadSpan * 0.48,
    gauzeCx: hat.x,
    gauzeTopY,
    gauzeBotY,
    gauzeHalfTop,
    gauzeHalfBot: hat.bandWidth * 0.56,
    gauzeArchLift: 3.0,
    gauzeCrossX: hat.x + gauzeHalfTop * 0.54,
    gauzeCrossY: (gauzeTopY + gauzeBotY) / 2 - 0.8,
    sweatX: rightEdge - 1.2,
    sweatY: eyes.y - 5.4,
    torsoLeftX: torso.x - torsoHalfW,
    torsoLeftY: torso.y + 1.2,
    torsoRightX: torso.x + torsoHalfW * 0.92,
    torsoRightY: torso.y + 2.6,
    torsoBellyX: torso.x,
    torsoBellyY: torso.y + torso.height * 0.26,
    koHaloCx: hat.x,
    koHaloCy: hat.y - 7.5,
  };
}

export function gauzePathOf(layout: RigBattleWearLayout): string {
  const { gauzeCx: cx, gauzeTopY: yt, gauzeBotY: yb, gauzeHalfTop: ht, gauzeHalfBot: hb, gauzeArchLift: lift } = layout;
  return (
    `M ${(cx - ht).toFixed(2)} ${yt.toFixed(2)} ` +
    `Q ${cx.toFixed(2)} ${(yt - lift).toFixed(2)} ${(cx + ht).toFixed(2)} ${yt.toFixed(2)} ` +
    `L ${(cx + hb).toFixed(2)} ${yb.toFixed(2)} ` +
    `Q ${cx.toFixed(2)} ${(yb - lift).toFixed(2)} ${(cx - hb).toFixed(2)} ${yb.toFixed(2)} Z`
  );
}

const WearSvg: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Svg width="100%" height="100%" viewBox="0 0 100 100" style={SVG_OVERFLOW}>{children}</Svg>
);

export const RigTorsoScuffsSvg: React.FC<{
  layout: RigBattleWearLayout; showScuffed: boolean; showBattered: boolean;
}> = memo(function RigTorsoScuffsSvg({ layout, showScuffed, showBattered }) {
  if (!showScuffed && !showBattered) return null;
  const { torsoLeftX: lx, torsoLeftY: ly, torsoRightX: rx, torsoRightY: ry, torsoBellyX: bx, torsoBellyY: by } = layout;
  return (
    <WearSvg>
      {showScuffed && (
        <G stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={1.9} strokeLinecap="round" opacity={0.72}>
          <Line x1={lx - 2.4} y1={ly} x2={lx + 2.4} y2={ly - 1.8} />
          <Line x1={lx - 1.6} y1={ly + 3.2} x2={lx + 3.2} y2={ly + 1.4} />
        </G>
      )}
      {showBattered && (
        <G stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={2.0} strokeLinecap="round" opacity={0.8}>
          <Line x1={rx - 2.2} y1={ry - 0.8} x2={rx + 2.4} y2={ry + 1.0} />
          <Line x1={rx - 3.0} y1={ry + 2.4} x2={rx + 1.6} y2={ry + 4.2} />
          <Path d={`M ${(bx - 2.8).toFixed(1)} ${by.toFixed(1)} L ${bx.toFixed(1)} ${(by - 2.0).toFixed(1)} L ${(bx + 2.8).toFixed(1)} ${(by + 0.4).toFixed(1)}`} fill="none" />
        </G>
      )}
    </WearSvg>
  );
});

export const RigHeadForeheadGauzeSvg: React.FC<{
  layout: RigBattleWearLayout; backView?: boolean;
}> = memo(function RigHeadForeheadGauzeSvg({ layout, backView = false }) {
  const { gauzeCx: cx, gauzeTopY: yt, gauzeBotY: yb, gauzeCrossX: mx, gauzeCrossY: my } = layout;
  return (
    <WearSvg>
      <G>
        <Path d={gauzePathOf(layout)} fill={STORYBOOK_BATTLE_WEAR.gauzeFill} stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={2.2} strokeLinejoin="round" />
        <Line x1={cx - 10.5} y1={yt - 0.5} x2={cx - 6.8} y2={yb - 1.2} stroke={STORYBOOK_BATTLE_WEAR.gauzeFold} strokeWidth={1.6} strokeLinecap="round" />
        <Line x1={cx + 5.8} y1={yt - 0.6} x2={cx + 2.2} y2={yb - 1.2} stroke={STORYBOOK_BATTLE_WEAR.gauzeFold} strokeWidth={1.6} strokeLinecap="round" />
        {!backView && (
          <>
            <Line x1={mx} y1={my - 2.2} x2={mx} y2={my + 2.2} stroke={STORYBOOK_BATTLE_WEAR.gauzeCross} strokeWidth={2.0} strokeLinecap="round" />
            <Line x1={mx - 2.2} y1={my} x2={mx + 2.2} y2={my} stroke={STORYBOOK_BATTLE_WEAR.gauzeCross} strokeWidth={2.0} strokeLinecap="round" />
          </>
        )}
      </G>
    </WearSvg>
  );
});

export const RigFacePlastersSvg: React.FC<{
  layout: RigBattleWearLayout; showScuffed: boolean; showBrowPlaster: boolean;
}> = memo(function RigFacePlastersSvg({ layout, showScuffed, showBrowPlaster }) {
  if (!showScuffed && !showBrowPlaster) return null;
  const { cheekCx, cheekCy, browCx, browCy } = layout;
  return (
    <WearSvg>
      {showScuffed && (
        <G transform={`rotate(-16, ${cheekCx.toFixed(2)}, ${cheekCy.toFixed(2)})`}>
          <Rect x={cheekCx - 4.9} y={cheekCy - 2.15} width={9.8} height={4.3} rx={2.1} fill={STORYBOOK_BATTLE_WEAR.plasterFill} stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={1.55} />
          <Rect x={cheekCx - 1.65} y={cheekCy - 1.75} width={3.3} height={3.5} rx={0.85} fill={STORYBOOK_BATTLE_WEAR.plasterPad} opacity={0.55} />
        </G>
      )}
      {showBrowPlaster && (
        <G transform={`translate(${browCx.toFixed(2)}, ${browCy.toFixed(2)})`}>
          <G transform="rotate(42)"><Rect x={-5.8} y={-2.1} width={11.6} height={4.2} rx={1.9} fill={STORYBOOK_BATTLE_WEAR.plasterAlt} stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={1.55} /></G>
          <G transform="rotate(-42)"><Rect x={-5.8} y={-2.1} width={11.6} height={4.2} rx={1.9} fill={STORYBOOK_BATTLE_WEAR.plasterAlt} stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={1.55} /></G>
        </G>
      )}
    </WearSvg>
  );
});

export const RigSweatDropSvg: React.FC<{ layout: RigBattleWearLayout }> = memo(function RigSweatDropSvg({ layout }) {
  const { sweatX: x, sweatY: y } = layout;
  return (
    <WearSvg>
      <Path
        d={`M ${x.toFixed(2)} ${y.toFixed(2)} C ${x.toFixed(2)} ${y.toFixed(2)}, ${(x + 3.8).toFixed(2)} ${(y + 5.2).toFixed(2)}, ${(x + 3.8).toFixed(2)} ${(y + 7.6).toFixed(2)} A 3.8 3.8 0 1 1 ${(x - 3.8).toFixed(2)} ${(y + 7.6).toFixed(2)} C ${(x - 3.8).toFixed(2)} ${(y + 5.2).toFixed(2)}, ${x.toFixed(2)} ${y.toFixed(2)}, ${x.toFixed(2)} ${y.toFixed(2)} Z`}
        fill={STORYBOOK_BATTLE_WEAR.sweatFill} stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={1.65}
      />
      <Circle cx={x - 1.0} cy={y + 7.3} r={0.95} fill={STORYBOOK_BATTLE_WEAR.sweatGlint} />
    </WearSvg>
  );
});

const koStarPoints = (cx: number, cy: number, outer: number, inner: number): string =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? outer : inner;
    return `${(cx + Math.cos(a) * d).toFixed(1)},${(cy + Math.sin(a) * d).toFixed(1)}`;
  }).join(' ');

export const RigKoHaloSvg: React.FC<{ layout: RigBattleWearLayout }> = memo(function RigKoHaloSvg({ layout }) {
  const { koHaloCx: cx, koHaloCy: cy } = layout;
  return (
    <WearSvg>
      <Ellipse cx={cx} cy={cy} rx={23} ry={6.2} fill="none" stroke="#EBC14D" strokeWidth={2} strokeDasharray="5 4" />
      <Polygon points={koStarPoints(cx - 23, cy, 5.2, 5.2 * 0.45)} fill="#EFC856" stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={1.5} strokeLinejoin="round" />
      <Polygon points={koStarPoints(cx, cy - 5.2, 6.2, 6.2 * 0.45)} fill="#E39246" stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={1.5} strokeLinejoin="round" />
      <Polygon points={koStarPoints(cx + 23, cy, 5.2, 5.2 * 0.45)} fill="#EFC856" stroke={STORYBOOK_BATTLE_WEAR.ink} strokeWidth={1.5} strokeLinejoin="round" />
    </WearSvg>
  );
});

export interface RigBattleWearAnimState {
  mountDamage: boolean; mountKO: boolean; effectiveState: CreatureHealthState;
  showScuffed: boolean; showBattered: boolean; showCritical: boolean; showSweat: boolean;
  damagePresence: SharedValue<number>; badgePop: SharedValue<number>; koPresence: SharedValue<number>;
}

export function useRigBattleWearState(
  healthState: CreatureHealthState, motionEnabled: boolean, shouldFadeTransition: boolean
): RigBattleWearAnimState {
  const [mountDamage, setMountDamage] = useState(healthState !== 'pristine');
  const [mountKO, setMountKO] = useState(healthState === 'knocked_out');
  const [displayState, setDisplayState] = useState<CreatureHealthState>(healthState);

  const badgePop = useSharedValue(1);
  const damagePresence = useSharedValue(healthState === 'pristine' ? 0 : 1);
  const koPresence = useSharedValue(healthState === 'knocked_out' ? 1 : 0);

  const prevSeverityRef = useRef<number>(HEALTH_SEVERITY[healthState]);
  const damageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const koTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const nextSev = HEALTH_SEVERITY[healthState];
    const prevSev = prevSeverityRef.current;
    prevSeverityRef.current = nextSev;
    if (damageTimerRef.current) { clearTimeout(damageTimerRef.current); damageTimerRef.current = null; }
    if (koTimerRef.current) { clearTimeout(koTimerRef.current); koTimerRef.current = null; }

    if (healthState !== 'pristine') {
      setDisplayState(healthState);
      setMountDamage(true);
      damagePresence.value = shouldFadeTransition
        ? stayTiming(1, { duration: motionEnabled ? MS.feedback : reducedFadeMs(MS.feedback), easing: EASE.ui })
        : 1;
      if (motionEnabled && nextSev > prevSev && nextSev > 0) {
        badgePop.value = 0.88;
        badgePop.value = withSpring(1, SPRING.playful);
      } else {
        badgePop.value = 1;
      }
    } else {
      badgePop.value = 1;
      if (shouldFadeTransition && prevSev > 0) {
        const outDur = motionEnabled ? exitMs(MS.quick) : reducedFadeMs(MS.quick);
        damagePresence.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
        damageTimerRef.current = setTimeout(() => { damageTimerRef.current = null; setMountDamage(false); setDisplayState('pristine'); }, outDur + HIT.snapMs);
      } else {
        damagePresence.value = 0; setMountDamage(false); setDisplayState('pristine');
      }
    }

    if (healthState === 'knocked_out') {
      setMountKO(true);
      koPresence.value = shouldFadeTransition
        ? stayTiming(1, { duration: motionEnabled ? MS.quick : ACCESSIBLE.fadeMs, easing: EASE.enter })
        : 1;
    } else if (prevSev === HEALTH_SEVERITY.knocked_out || mountKO) {
      if (shouldFadeTransition) {
        const koOutDur = motionEnabled ? exitMs(MS.panel) : ACCESSIBLE.fadeMs;
        koPresence.value = stayTiming(0, { duration: koOutDur, easing: EASE.exitSoft });
        koTimerRef.current = setTimeout(() => { koTimerRef.current = null; setMountKO(false); }, koOutDur + HIT.snapMs);
      } else {
        koPresence.value = 0; setMountKO(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [healthState, motionEnabled, shouldFadeTransition, badgePop, damagePresence, koPresence]);

  useEffect(() => () => {
    if (damageTimerRef.current) clearTimeout(damageTimerRef.current);
    if (koTimerRef.current) clearTimeout(koTimerRef.current);
    cancelAnimation(badgePop); cancelAnimation(damagePresence); cancelAnimation(koPresence);
  }, [badgePop, damagePresence, koPresence]);

  const effectiveState = displayState === 'pristine' ? healthState : displayState;
  const showScuffed = mountDamage && effectiveState !== 'pristine';
  const showBattered = mountDamage && (effectiveState === 'battered' || effectiveState === 'critical' || effectiveState === 'knocked_out');
  const showCritical = mountDamage && (effectiveState === 'critical' || effectiveState === 'knocked_out');
  const showSweat = mountDamage && (effectiveState === 'battered' || effectiveState === 'critical');

  return useMemo(
    () => ({ mountDamage, mountKO, effectiveState, showScuffed, showBattered, showCritical, showSweat, damagePresence, badgePop, koPresence }),
    [mountDamage, mountKO, effectiveState, showScuffed, showBattered, showCritical, showSweat, damagePresence, badgePop, koPresence]
  );
}

const PopPresenceView: React.FC<{
  presence: SharedValue<number>; pop?: SharedValue<number>; children: React.ReactNode;
}> = ({ presence, pop, children }) => {
  const animStyle = useAnimatedStyle(() =>
    pop ? { opacity: presence.value, transform: [{ scale: pop.value }] } : { opacity: presence.value }
  );
  return <Animated.View style={[StyleSheet.absoluteFill, animStyle]} pointerEvents="none">{children}</Animated.View>;
};

export const AnimatedRigTorsoScuffs: React.FC<{
  layout: RigBattleWearLayout; showScuffed: boolean; showBattered: boolean; damagePresence: SharedValue<number>;
}> = memo(function AnimatedRigTorsoScuffs({ layout, showScuffed, showBattered, damagePresence }) {
  return <PopPresenceView presence={damagePresence}><RigTorsoScuffsSvg layout={layout} showScuffed={showScuffed} showBattered={showBattered} /></PopPresenceView>;
});

export const AnimatedRigHeadGauze: React.FC<{
  layout: RigBattleWearLayout; damagePresence: SharedValue<number>; badgePop: SharedValue<number>; backView?: boolean;
}> = memo(function AnimatedRigHeadGauze({ layout, damagePresence, badgePop, backView = false }) {
  return <PopPresenceView presence={damagePresence} pop={badgePop}><RigHeadForeheadGauzeSvg layout={layout} backView={backView} /></PopPresenceView>;
});

export const AnimatedRigFacePlasters: React.FC<{
  layout: RigBattleWearLayout; showScuffed: boolean; showBrowPlaster: boolean;
  damagePresence: SharedValue<number>; badgePop: SharedValue<number>;
}> = memo(function AnimatedRigFacePlasters({ layout, showScuffed, showBrowPlaster, damagePresence, badgePop }) {
  return <PopPresenceView presence={damagePresence} pop={badgePop}><RigFacePlastersSvg layout={layout} showScuffed={showScuffed} showBrowPlaster={showBrowPlaster} /></PopPresenceView>;
});

export const AnimatedRigSweatDrop: React.FC<{
  layout: RigBattleWearLayout; faceBuf: SharedValue<number[]>; frameTick: SharedValue<number>;
  unit: number; motionEnabled: boolean; damagePresence: SharedValue<number>;
}> = memo(function AnimatedRigSweatDrop({ layout, faceBuf, frameTick, unit, motionEnabled, damagePresence }) {
  const sweatStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const norm = ((faceBuf.value[FACE_BUF.fxPhase] / TWO_PI) % 1 + 1) % 1;
    const dropOpacity = norm < 0.15 ? norm / 0.15 : norm > 0.85 ? (1 - norm) / 0.15 : 1;
    return {
      opacity: (motionEnabled ? dropOpacity : 1) * damagePresence.value,
      transform: [{ translateY: motionEnabled ? norm * norm * 3.2 * unit : 0 }],
    };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, sweatStyle]} pointerEvents="none"><RigSweatDropSvg layout={layout} /></Animated.View>;
});

export const AnimatedRigKoHalo: React.FC<{
  layout: RigBattleWearLayout; faceBuf: SharedValue<number[]>; frameTick: SharedValue<number>;
  unit: number; motionEnabled: boolean; koPresence: SharedValue<number>;
}> = memo(function AnimatedRigKoHalo({ layout, faceBuf, frameTick, unit, motionEnabled, koPresence }) {
  const orbitStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const phase = faceBuf.value[FACE_BUF.fxPhase];
    return {
      opacity: koPresence.value,
      transform: [
        { translateX: motionEnabled ? Math.sin(phase) * 3.8 * unit : 0 },
        { translateY: motionEnabled ? Math.cos(phase * 2) * 1.1 * unit : 0 },
        { rotate: `${motionEnabled ? Math.sin(phase) * 6.5 : 0}deg` },
        { scale: motionEnabled ? 0.86 + 0.14 * koPresence.value + Math.cos(phase) * 0.04 : 1 },
      ],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, orbitStyle]} pointerEvents="none" testID="creature-ko-stars">
      <RigKoHaloSvg layout={layout} />
    </Animated.View>
  );
});
