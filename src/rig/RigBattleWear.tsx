import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Circle, Ellipse, G, Line, Path, Rect, Svg } from 'react-native-svg';
import { COLORS } from '@/utils/colors';
import { STROKE, StarBurst } from '@/components/illustration/primitives';
import { CreatureHealthState } from '@/utils/creatureAnimations';
import { ACCESSIBLE, EASE, MS, SPRING, STAYS, exitMs, reducedMs } from '@/utils/motion';
import { FACE_BUF } from './FaceRig';
import type { CharacterSockets } from './types';

const TWO_PI = Math.PI * 2;
const SVG_OVERFLOW = { overflow: 'visible' } as const;

const HEALTH_SEVERITY: Record<CreatureHealthState, number> = {
  pristine: 0,
  scuffed: 1,
  battered: 2,
  critical: 3,
  knocked_out: 4,
};

export interface RigBattleWearLayout {
  /** Left plush cheek Band-Aid center */
  cheekCx: number;
  cheekCy: number;
  /** Upper-right brow X-Plaster center (battered state) */
  browCx: number;
  browCy: number;
  /** Forehead gauze wrap (critical / KO) hugging skull width between crown and eyes */
  gauzeCx: number;
  gauzeTopY: number;
  gauzeBotY: number;
  gauzeHalfTop: number;
  gauzeHalfBot: number;
  gauzeArchLift: number;
  gauzeCrossX: number;
  gauzeCrossY: number;
  /** Temple sweat drop anchor beside right temple */
  sweatX: number;
  sweatY: number;
  /** Torso scuffs anchored squarely inside `sockets.torso` */
  torsoLeftX: number;
  torsoLeftY: number;
  torsoRightX: number;
  torsoRightY: number;
  torsoBellyX: number;
  torsoBellyY: number;
  /** Knocked-out dizzy halo vertical center above crown */
  koHaloCx: number;
  koHaloCy: number;
}

/**
 * Derive snug, species-adapted battle-wear coordinates from a Mashimaro rig's
 * canonical `CharacterSockets` so bandages, plasters, scuffs, sweat drops, and
 * KO halos sit flush on every playable character's anatomy (zero overhang or drift).
 */
export function computeRigBattleWearLayout(sockets: CharacterSockets): RigBattleWearLayout {
  const { eyes, hat, torso } = sockets;
  const rightEdge = eyes.rightTempleX ?? eyes.x + (eyes.x - eyes.templeX);
  const leftEyeX = eyes.x - eyes.eyeSpan / 2;
  const eyeR = eyes.eyeRadius ?? 4.5;

  const cheekCx = Math.max(eyes.templeX + 9.4, leftEyeX - 4.4);
  const cheekCy = eyes.y + Math.min(8.4, eyeR * 1.78);

  const foreheadSpan = Math.max(12, eyes.y - hat.y);
  const browCx = eyes.x + eyes.eyeSpan * 0.43;
  const browCy = hat.y + foreheadSpan * 0.48;

  const gauzeTopY = hat.y + foreheadSpan * 0.30;
  const gauzeBotY = gauzeTopY + 5.6;
  const gauzeHalfTop = hat.bandWidth * 0.49;
  const gauzeHalfBot = hat.bandWidth * 0.56;
  const gauzeArchLift = 3.0;
  const gauzeCrossX = hat.x + gauzeHalfTop * 0.54;
  const gauzeCrossY = (gauzeTopY + gauzeBotY) / 2 - 0.8;

  const sweatX = rightEdge - 1.2;
  const sweatY = eyes.y - 5.4;

  const torsoHalfW = torso.width * 0.24;
  const torsoLeftX = torso.x - torsoHalfW;
  const torsoLeftY = torso.y + 1.2;
  const torsoRightX = torso.x + torsoHalfW * 0.92;
  const torsoRightY = torso.y + 2.6;
  const torsoBellyX = torso.x;
  const torsoBellyY = torso.y + torso.height * 0.26;

  return {
    cheekCx,
    cheekCy,
    browCx,
    browCy,
    gauzeCx: hat.x,
    gauzeTopY,
    gauzeBotY,
    gauzeHalfTop,
    gauzeHalfBot,
    gauzeArchLift,
    gauzeCrossX,
    gauzeCrossY,
    sweatX,
    sweatY,
    torsoLeftX,
    torsoLeftY,
    torsoRightX,
    torsoRightY,
    torsoBellyX,
    torsoBellyY,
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

/* ========================================================================== */
/* Pure Static SVG Layers (Zero Reanimated Hooks — Safe for Static/Fast Path) */
/* ========================================================================== */

export const RigTorsoScuffsSvg: React.FC<{
  layout: RigBattleWearLayout;
  showScuffed: boolean;
  showBattered: boolean;
}> = memo(function RigTorsoScuffsSvg({ layout, showScuffed, showBattered }) {
  if (!showScuffed && !showBattered) return null;
  const { torsoLeftX: lx, torsoLeftY: ly, torsoRightX: rx, torsoRightY: ry, torsoBellyX: bx, torsoBellyY: by } = layout;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={SVG_OVERFLOW}>
      {showScuffed && (
        <G stroke={STROKE} strokeWidth={1.9} strokeLinecap="round" opacity={0.72}>
          <Line x1={lx - 2.4} y1={ly} x2={lx + 2.4} y2={ly - 1.8} />
          <Line x1={lx - 1.6} y1={ly + 3.2} x2={lx + 3.2} y2={ly + 1.4} />
        </G>
      )}
      {showBattered && (
        <G stroke={STROKE} strokeWidth={2.0} strokeLinecap="round" opacity={0.8}>
          <Line x1={rx - 2.2} y1={ry - 0.8} x2={rx + 2.4} y2={ry + 1.0} />
          <Line x1={rx - 3.0} y1={ry + 2.4} x2={rx + 1.6} y2={ry + 4.2} />
          <Path d={`M ${(bx - 2.8).toFixed(1)} ${by.toFixed(1)} L ${bx.toFixed(1)} ${(by - 2.0).toFixed(1)} L ${(bx + 2.8).toFixed(1)} ${(by + 0.4).toFixed(1)}`} fill="none" />
        </G>
      )}
    </Svg>
  );
});

export const RigHeadForeheadGauzeSvg: React.FC<{
  layout: RigBattleWearLayout;
  backView?: boolean;
}> = memo(function RigHeadForeheadGauzeSvg({ layout, backView = false }) {
  const d = gauzePathOf(layout);
  const { gauzeCx: cx, gauzeTopY: yt, gauzeBotY: yb, gauzeCrossX: mx, gauzeCrossY: my } = layout;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={SVG_OVERFLOW}>
      <G>
        <Path
          d={d}
          fill="#FFFFFF"
          stroke={STROKE}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        <Line x1={cx - 10.5} y1={yt - 0.5} x2={cx - 6.8} y2={yb - 1.2} stroke="#CBD5E1" strokeWidth={1.6} strokeLinecap="round" />
        <Line x1={cx + 5.8} y1={yt - 0.6} x2={cx + 2.2} y2={yb - 1.2} stroke="#CBD5E1" strokeWidth={1.6} strokeLinecap="round" />
        {!backView && (
          <>
            <Line x1={mx} y1={my - 2.2} x2={mx} y2={my + 2.2} stroke="#FF7169" strokeWidth={2.0} strokeLinecap="round" />
            <Line x1={mx - 2.2} y1={my} x2={mx + 2.2} y2={my} stroke="#FF7169" strokeWidth={2.0} strokeLinecap="round" />
          </>
        )}
      </G>
    </Svg>
  );
});

export const RigFacePlastersSvg: React.FC<{
  layout: RigBattleWearLayout;
  showScuffed: boolean;
  showBrowPlaster: boolean;
}> = memo(function RigFacePlastersSvg({ layout, showScuffed, showBrowPlaster }) {
  if (!showScuffed && !showBrowPlaster) return null;
  const { cheekCx, cheekCy, browCx, browCy } = layout;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={SVG_OVERFLOW}>
      {showScuffed && (
        <G transform={`rotate(-16, ${cheekCx.toFixed(2)}, ${cheekCy.toFixed(2)})`}>
          <Rect
            x={cheekCx - 4.9}
            y={cheekCy - 2.15}
            width={9.8}
            height={4.3}
            rx={2.1}
            fill="#FDE68A"
            stroke={STROKE}
            strokeWidth={1.55}
          />
          <Rect
            x={cheekCx - 1.65}
            y={cheekCy - 1.75}
            width={3.3}
            height={3.5}
            rx={0.85}
            fill="#F59E0B"
            opacity={0.55}
          />
        </G>
      )}
      {showBrowPlaster && (
        <G transform={`translate(${browCx.toFixed(2)}, ${browCy.toFixed(2)})`}>
          <G transform="rotate(42)">
            <Rect x={-5.8} y={-2.1} width={11.6} height={4.2} rx={1.9} fill="#FEF3C7" stroke={STROKE} strokeWidth={1.55} />
          </G>
          <G transform="rotate(-42)">
            <Rect x={-5.8} y={-2.1} width={11.6} height={4.2} rx={1.9} fill="#FEF3C7" stroke={STROKE} strokeWidth={1.55} />
          </G>
        </G>
      )}
    </Svg>
  );
});

export const RigSweatDropSvg: React.FC<{ layout: RigBattleWearLayout }> = memo(
  function RigSweatDropSvg({ layout }) {
    const { sweatX: x, sweatY: y } = layout;
    return (
      <Svg width="100%" height="100%" viewBox="0 0 100 100" style={SVG_OVERFLOW}>
        <Path
          d={`M ${x.toFixed(2)} ${y.toFixed(2)} C ${x.toFixed(2)} ${y.toFixed(2)}, ${(x + 3.8).toFixed(2)} ${(y + 5.2).toFixed(2)}, ${(x + 3.8).toFixed(2)} ${(y + 7.6).toFixed(2)} A 3.8 3.8 0 1 1 ${(x - 3.8).toFixed(2)} ${(y + 7.6).toFixed(2)} C ${(x - 3.8).toFixed(2)} ${(y + 5.2).toFixed(2)}, ${x.toFixed(2)} ${y.toFixed(2)}, ${x.toFixed(2)} ${y.toFixed(2)} Z`}
          fill="#38BDF8"
          stroke={STROKE}
          strokeWidth={1.65}
        />
        <Circle cx={x - 1.0} cy={y + 7.3} r={0.95} fill="#FFFFFF" />
      </Svg>
    );
  }
);

export const RigKoHaloSvg: React.FC<{ layout: RigBattleWearLayout }> = memo(
  function RigKoHaloSvg({ layout }) {
    const { koHaloCx: cx, koHaloCy: cy } = layout;
    return (
      <Svg width="100%" height="100%" viewBox="0 0 100 100" style={SVG_OVERFLOW}>
        <Ellipse
          cx={cx}
          cy={cy}
          rx={23}
          ry={6.2}
          fill="none"
          stroke={COLORS.actionYellow}
          strokeWidth={2}
          strokeDasharray="5 4"
        />
        <StarBurst cx={cx - 23} cy={cy} outer={5.2} inner={5.2 * 0.45} fill={COLORS.actionYellow} strokeWidth={1.5} />
        <StarBurst cx={cx} cy={cy - 5.2} outer={6.2} inner={6.2 * 0.45} fill="#FF9538" strokeWidth={1.5} />
        <StarBurst cx={cx + 23} cy={cy} outer={5.2} inner={5.2 * 0.45} fill={COLORS.actionYellow} strokeWidth={1.5} />
      </Svg>
    );
  }
);

/* ========================================================================== */
/* Animated Bone-Attached State Hook + Layers (Zero Extra Frame Callbacks!)   */
/* ========================================================================== */

export interface RigBattleWearAnimState {
  mountDamage: boolean;
  mountKO: boolean;
  effectiveState: CreatureHealthState;
  showScuffed: boolean;
  showBattered: boolean;
  showCritical: boolean;
  showSweat: boolean;
  damagePresence: SharedValue<number>;
  badgePop: SharedValue<number>;
  koPresence: SharedValue<number>;
}

/**
 * Manages graceful fade-in/out & spring pop-in for bone-attached battle-wear inside
 * `AnimatedSkeletalRigRenderer`, reusing `faceBuf[FACE_BUF.fxPhase]` for continuous
 * sweat drips and KO orbits (0 extra `useGuardedFrameCallback` loops).
 */
export function useRigBattleWearState(
  healthState: CreatureHealthState,
  motionEnabled: boolean,
  shouldFadeTransition: boolean
): RigBattleWearAnimState {
  const [mountDamage, setMountDamage] = useState(healthState !== 'pristine');
  const [mountKO, setMountKO] = useState(healthState === 'knocked_out');
  const [displayState, setDisplayState] = useState<CreatureHealthState>(healthState);

  const badgePop = useSharedValue(1);
  const damagePresence = useSharedValue(healthState === 'pristine' ? 0 : 1);
  const koPresence = useSharedValue(healthState === 'knocked_out' ? 1 : 0);

  const prevSeverityRef = useRef<number>(HEALTH_SEVERITY[healthState]);
  const damageExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const koExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
        badgePop.value = 0.88;
        badgePop.value = withSpring(1, SPRING.playful);
      } else {
        badgePop.value = 1;
      }
    } else {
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

  const effectiveState = displayState === 'pristine' ? healthState : displayState;
  const showScuffed = mountDamage && effectiveState !== 'pristine';
  const showBattered =
    mountDamage &&
    (effectiveState === 'battered' ||
      effectiveState === 'critical' ||
      effectiveState === 'knocked_out');
  const showCritical =
    mountDamage && (effectiveState === 'critical' || effectiveState === 'knocked_out');
  const showSweat =
    mountDamage && (effectiveState === 'battered' || effectiveState === 'critical');

  return useMemo(
    () => ({
      mountDamage,
      mountKO,
      effectiveState,
      showScuffed,
      showBattered,
      showCritical,
      showSweat,
      damagePresence,
      badgePop,
      koPresence,
    }),
    [
      mountDamage,
      mountKO,
      effectiveState,
      showScuffed,
      showBattered,
      showCritical,
      showSweat,
      damagePresence,
      badgePop,
      koPresence,
    ]
  );
}

export const AnimatedRigTorsoScuffs: React.FC<{
  layout: RigBattleWearLayout;
  showScuffed: boolean;
  showBattered: boolean;
  damagePresence: SharedValue<number>;
}> = memo(function AnimatedRigTorsoScuffs({ layout, showScuffed, showBattered, damagePresence }) {
  const fadeStyle = useAnimatedStyle(() => ({
    opacity: damagePresence.value,
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, fadeStyle]} pointerEvents="none">
      <RigTorsoScuffsSvg layout={layout} showScuffed={showScuffed} showBattered={showBattered} />
    </Animated.View>
  );
});

export const AnimatedRigHeadGauze: React.FC<{
  layout: RigBattleWearLayout;
  damagePresence: SharedValue<number>;
  badgePop: SharedValue<number>;
  backView?: boolean;
}> = memo(function AnimatedRigHeadGauze({ layout, damagePresence, badgePop, backView = false }) {
  const popStyle = useAnimatedStyle(() => ({
    opacity: damagePresence.value,
    transform: [{ scale: badgePop.value }],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, popStyle]} pointerEvents="none">
      <RigHeadForeheadGauzeSvg layout={layout} backView={backView} />
    </Animated.View>
  );
});

export const AnimatedRigFacePlasters: React.FC<{
  layout: RigBattleWearLayout;
  showScuffed: boolean;
  showBrowPlaster: boolean;
  damagePresence: SharedValue<number>;
  badgePop: SharedValue<number>;
}> = memo(function AnimatedRigFacePlasters({
  layout,
  showScuffed,
  showBrowPlaster,
  damagePresence,
  badgePop,
}) {
  const popStyle = useAnimatedStyle(() => ({
    opacity: damagePresence.value,
    transform: [{ scale: badgePop.value }],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, popStyle]} pointerEvents="none">
      <RigFacePlastersSvg
        layout={layout}
        showScuffed={showScuffed}
        showBrowPlaster={showBrowPlaster}
      />
    </Animated.View>
  );
});

export const AnimatedRigSweatDrop: React.FC<{
  layout: RigBattleWearLayout;
  faceBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  unit: number;
  motionEnabled: boolean;
  damagePresence: SharedValue<number>;
}> = memo(function AnimatedRigSweatDrop({
  layout,
  faceBuf,
  frameTick,
  unit,
  motionEnabled,
  damagePresence,
}) {
  const sweatStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const phase = faceBuf.value[FACE_BUF.fxPhase];
    const norm = ((phase / TWO_PI) % 1 + 1) % 1;
    const dropCurve = norm * norm;
    const ty = dropCurve * 3.2 * unit;
    const dropOpacity = norm < 0.15 ? norm / 0.15 : norm > 0.85 ? (1 - norm) / 0.15 : 1;
    return {
      opacity: (motionEnabled ? dropOpacity : 1) * damagePresence.value,
      transform: [{ translateY: motionEnabled ? ty : 0 }],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, sweatStyle]} pointerEvents="none">
      <RigSweatDropSvg layout={layout} />
    </Animated.View>
  );
});

export const AnimatedRigKoHalo: React.FC<{
  layout: RigBattleWearLayout;
  faceBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  unit: number;
  motionEnabled: boolean;
  koPresence: SharedValue<number>;
}> = memo(function AnimatedRigKoHalo({
  layout,
  faceBuf,
  frameTick,
  unit,
  motionEnabled,
  koPresence,
}) {
  const orbitStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const phase = faceBuf.value[FACE_BUF.fxPhase];
    const tx = motionEnabled ? Math.sin(phase) * 3.8 * unit : 0;
    const ty = motionEnabled ? Math.cos(phase * 2) * 1.1 * unit : 0;
    const rot = motionEnabled ? Math.sin(phase) * 6.5 : 0;
    const scale = motionEnabled
      ? 0.86 + 0.14 * koPresence.value + Math.cos(phase) * 0.04
      : 1;
    return {
      opacity: koPresence.value,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rot}deg` },
        { scale },
      ],
    };
  });
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, orbitStyle]}
      pointerEvents="none"
      testID="creature-ko-stars"
    >
      <RigKoHaloSvg layout={layout} />
    </Animated.View>
  );
});
