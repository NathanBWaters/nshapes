import type { StyleProp, ViewStyle } from 'react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming,
} from 'react-native-reanimated';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { CreatureHealthState, MoodMotionTable, computeMoodLoopRates, computeMoodPoseTargets } from '@/utils/creatureAnimations';
import {
  MoodLoopRates, MoodPoseTargets, SecondOrderState, advancePhase, computeVolumePreservedScale,
  createSecondOrderState, expApproach, sampleOrganicBreath, sampleOverlappingWave, stepSecondOrderInPlace,
} from '@/utils/proceduralMotion';
import {
  BLINK, CREATURE_ACTING, EASE, HIT, HitKind, HitTier, MASS_CLASS, MS, OVERLAP, SPRITE_TX,
  hitstopHoldMs, nextDeterministicUnit, seedFromKey,
} from '@/utils/motion';
import { BlinkStage, CreatureJointPivots, CreatureMassClass, GazeOffset, ReactionChannels } from './types';

export type { BlinkStage, CreatureMassClass, ReactionChannels };
export type PartStyle = StyleProp<ViewStyle>;
const asPart = (style: ReturnType<typeof useAnimatedStyle>): PartStyle => style as PartStyle;

export interface ReactionContext {
  chain: number; intensity: number; hitTier?: HitTier; hitKind?: HitKind; moveKind?: string;
  cheerReleaseMs?: number; compact?: boolean; massClass?: CreatureMassClass; name?: string; atlasBakedIdle?: boolean;
}

type Spring = readonly [f: number, z: number, r: number];
interface MotionBlends { bounce: number; tremor: number }

export interface CreatureMotionConfig<Mood extends string, Reaction extends string> {
  moodMotion: MoodMotionTable<Mood>;
  massClass?: CreatureMassClass;
  reactionHoldMs: Record<Reaction, number>;
  resolveReactionHoldMs?: (type: Reaction, context: ReactionContext) => number;
  playReaction: (type: Reaction, channels: ReactionChannels, size: number, context: ReactionContext) => void;
  tapReaction: Reaction;
  tapStreakReaction: Reaction;
  resolveGaze: (state: { mood: Mood; healthState: CreatureHealthState; activeReaction: Reaction | null; idleGaze: GazeOffset }) => GazeOffset;
  mountPoseFollowsGaze: boolean;
  initialPhases: (name: string) => { breath: number; wag: number; sway: number; drift: number };
  mountBlends: (mood: Mood, healthState: CreatureHealthState) => MotionBlends;
  targetBlends: (mood: Mood, healthState: CreatureHealthState) => MotionBlends;
  blink: { minGapMs: number; gapJitterMs: number; holdMs: number; doubleChance: number; doubleGapMs: number; doubleHoldMs: number };
  idleFidget: (roll: number, channels: ReactionChannels) => void;
  gaze: { minGapMs: number; gapJitterMs: number; candidates: readonly GazeOffset[] };
  easing: { breathHz: number; wagHz: number; swayHz: number; breathAmp: number; wagAmp: number; swayAmp: number; bounce: number; tremor: number };
  drift: { base: number; perBreathHz: number };
  poseSprings: { leanX: Spring; leanY: Spring; bodyTilt: Spring; headTilt: Spring; headY: Spring; leftEar: Spring; rightEar: Spring; postureStretchY: Spring };
  look: {
    hop: number; danceTiltDeg: number; tremorFreq: number; tremorAmpPx: number;
    shadowOpacity: number; shadowLiftShrinkX: number; shadowLiftShrinkY: number;
    pawTap: number; pawTapThreshold: number; pawTapGain: number;
  };
}

interface CreatureReactionSignal<Reaction extends string> {
  type: Reaction; id: number; tier?: HitTier; hitTier?: HitTier; hitKind?: HitKind; hitStyle?: HitKind; moveKind?: string; releaseMs?: number;
}

interface CreatureMotionInput<Mood extends string, Reaction extends string> {
  name: string; size: number; mood: Mood; healthState: CreatureHealthState;
  personality: { breathCycleMs: number; breathIntensity: number; earSwayDeg: number; tailCycleMs: number; tailWagDeg: number; idleTiltDeg: number };
  pivots: CreatureJointPivots;
  reaction: CreatureReactionSignal<Reaction> | null;
  animate: boolean; stillReactions?: boolean; reactionIntensity?: number;
  hitTier?: HitTier; hitKind?: HitKind; cheerReleaseMs?: number;
  lively: boolean; interactive: boolean; onTap?: (reaction: Reaction) => void;
  massClass?: CreatureMassClass;
  speciesChoreography?: (type: Reaction, channels: ReactionChannels, size: number, context: ReactionContext) => boolean | void;
  speciesFidget?: (roll: number, channels: ReactionChannels, size: number) => boolean | void;
  atlasBakedIdle?: boolean; spriteTempo?: number;
}

interface SimState {
  breathPhase: number; wagPhase: number; swayPhase: number; driftPhase: number;
  breathHz: number; wagHz: number; swayHz: number;
  breathAmpScale: number; wagAmpScale: number; swayAmpScale: number;
  bounceBlend: number; tremorBlend: number;
  leanX: SecondOrderState; leanY: SecondOrderState; bodyTilt: SecondOrderState; headTilt: SecondOrderState;
  headY: SecondOrderState; leftEar: SecondOrderState; rightEar: SecondOrderState; postureStretchY: SecondOrderState;
}

interface SimTargets { rates: MoodLoopRates; pose: MoodPoseTargets; bounce: number; tremor: number }

const TAP_STREAK_WINDOW_MS = 2400;
const TAP_STREAK_THRESHOLD = 5;
const CENTRE_GAZE: GazeOffset = { x: 0, y: 0 };
const CREATURE_STEP_FPS = 12;
const CREATURE_STEP_SEC = 1 / CREATURE_STEP_FPS;

const clearRef = (ref: React.MutableRefObject<ReturnType<typeof setTimeout> | null>) => {
  if (ref.current) { clearTimeout(ref.current); ref.current = null; }
};

const makePoseStates = (p: MoodPoseTargets) => ({
  leanX: createSecondOrderState(p.leanX), leanY: createSecondOrderState(p.leanY),
  bodyTilt: createSecondOrderState(p.bodyTiltDeg), headTilt: createSecondOrderState(p.headTiltDeg),
  headY: createSecondOrderState(p.headY), leftEar: createSecondOrderState(p.leftEarDeg),
  rightEar: createSecondOrderState(p.rightEarDeg), postureStretchY: createSecondOrderState(p.postureStretchY),
});

function stepSpring(st: SecondOrderState, target: number, dt: number, sp: Spring, freqScale: number) {
  'worklet';
  stepSecondOrderInPlace(st, target, dt, sp[0] * freqScale, sp[1], sp[2]);
}

function computeGroundShadowStyle(
  s: SimState, bodyTxVal: number, bodyTyVal: number, reactionScaleYVal: number, scaleXVal: number,
  size: number, hop: number, baseBreathAmp: number, atlasBakedIdle: boolean,
  shadowOpacity: number, shrinkX: number, shrinkY: number, isPenumbra: boolean
) {
  'worklet';
  const breathWave = atlasBakedIdle ? 0 : sampleOrganicBreath(s.breathPhase, s.driftPhase) * s.breathAmpScale;
  const celebrationHop = atlasBakedIdle ? 0 : -Math.abs(Math.sin(s.breathPhase)) * size * hop * s.bounceBlend;
  const totalTy = bodyTyVal + (atlasBakedIdle ? 0 : s.leanY.y) + celebrationHop;
  const lift = Math.min(1, Math.max(0, -totalTy) / Math.max(8, size * 0.28));
  const stomp = Math.min(1, Math.max(0, totalTy) / Math.max(6, size * 0.14));
  const combinedScaleY = reactionScaleYVal * (atlasBakedIdle ? 1 : s.postureStretchY.y) * (1 + breathWave * baseBreathAmp);
  const finalScaleX = Math.max(0.68, Math.min(1.45, computeVolumePreservedScale(combinedScaleY).scaleX * scaleXVal));
  const tx = (bodyTxVal + (atlasBakedIdle ? 0 : s.leanX.y)) * 0.55;
  const sq = Math.max(0, 1 - combinedScaleY);
  if (isPenumbra) {
    return {
      opacity: Math.min(1, Math.max(0.04, shadowOpacity * (1 + sq * 0.2 + stomp * 0.14) * (1 - lift * 0.45))),
      transform: [
        { translateX: tx + lift * size * 0.045 },
        { scaleX: finalScaleX * (1 + sq * 0.28 + stomp * 0.16 + lift * 0.06) },
        { scaleY: Math.max(0.65, (1 + sq * 0.12 + stomp * 0.08) * (1 - lift * shrinkY * 0.55)) },
      ],
    };
  }
  return {
    opacity: Math.min(1, Math.max(0.06, shadowOpacity * (1 + sq * 0.25 + stomp * 0.18) * (1 - lift * 0.65))),
    transform: [
      { translateX: tx },
      { scaleX: finalScaleX * (1 + sq * 0.22 + stomp * 0.12) * (1 - lift * shrinkX) },
      { scaleY: Math.max(0.55, (1 + sq * 0.1 + stomp * 0.08) * (1 - lift * shrinkY)) },
    ],
  };
}

function pivotRotate(dx: number, dy: number, deg: number) {
  'worklet';
  return { transform: [{ translateX: dx }, { translateY: dy }, { rotate: `${deg}deg` }, { translateX: -dx }, { translateY: -dy }] };
}

/** Shared living-creature machine: 12 FPS stepped UI-thread integrator, posture springs, reactions, blink/gaze. */
export function useCreatureMotion<Mood extends string, Reaction extends string>(
  config: CreatureMotionConfig<Mood, Reaction>,
  input: CreatureMotionInput<Mood, Reaction>
) {
  const {
    name, size, mood, healthState, personality, pivots, reaction, animate, lively, interactive, onTap,
    hitTier, hitKind, cheerReleaseMs, massClass, speciesChoreography, speciesFidget,
    atlasBakedIdle = false, spriteTempo = 1, stillReactions = false, reactionIntensity = 0,
  } = input;
  const isCompact = size <= CREATURE_ACTING.compactSizePx;
  const resolvedMassClass: CreatureMassClass = massClass ?? config.massClass ?? 'standard';
  const massTimeMult = MASS_CLASS[resolvedMassClass].timeMult;
  const springFreqScale = massTimeMult === 1 ? 1 : 1 / Math.sqrt(massTimeMult);

  const [activeReaction, setActiveReaction] = useState<Reaction | null>(reaction?.type ?? null);
  const [reactionKey, setReactionKey] = useState(reaction ? 1 : 0);
  const [blinkStage, setBlinkStage] = useState<BlinkStage>(0);
  const [idleGaze, setIdleGaze] = useState<GazeOffset>(CENTRE_GAZE);

  const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionLeadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionFinishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);
  const playCountRef = useRef(0);
  const lastPlayRef = useRef<{ type: Reaction | null; at: number; chain: number }>({ type: null, at: 0, chain: 0 });

  const gaze = useMemo<GazeOffset>(
    () => config.resolveGaze({ mood, healthState, activeReaction, idleGaze }),
    [config, mood, healthState, activeReaction, idleGaze]
  );

  const mount = useMemo(() => {
    const g = config.mountPoseFollowsGaze ? gaze : CENTRE_GAZE;
    return {
      rates: computeMoodLoopRates(config.moodMotion, mood, healthState, personality.breathCycleMs, personality.tailCycleMs),
      pose: computeMoodPoseTargets(config.moodMotion, mood, healthState, size, g.x, g.y),
      blends: config.mountBlends(mood, healthState),
      phases: config.initialPhases(name),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const targets = useSharedValue<SimTargets>({ rates: mount.rates, pose: mount.pose, bounce: mount.blends.bounce, tremor: mount.blends.tremor });
  const sim = useSharedValue<SimState>({
    breathPhase: mount.phases.breath, wagPhase: mount.phases.wag, swayPhase: mount.phases.sway, driftPhase: mount.phases.drift,
    breathHz: mount.rates.breathHz, wagHz: mount.rates.wagHz, swayHz: mount.rates.swayHz,
    breathAmpScale: mount.rates.breathAmpScale, wagAmpScale: mount.rates.wagAmpScale, swayAmpScale: mount.rates.swayAmpScale,
    bounceBlend: mount.blends.bounce, tremorBlend: mount.blends.tremor, ...makePoseStates(mount.pose),
  });

  const bodyTx = useSharedValue(0), bodyTy = useSharedValue(0), reactionScaleY = useSharedValue(1);
  const bodyRotate = useSharedValue(0), headRotate = useSharedValue(0), headTy = useSharedValue(0);
  const leftEarExtra = useSharedValue(0), rightEarExtra = useSharedValue(0), tailExtra = useSharedValue(0);
  const pawBounce = useSharedValue(0), pawTx = useSharedValue(0), pawRotate = useSharedValue(0);
  const headTx = useSharedValue(0), scaleX = useSharedValue(1), bodySkewX = useSharedValue(0);
  const lidClose = useSharedValue(0), compactHeadScale = useSharedValue(1);
  const spriteClockMs = useSharedValue(0), spriteIdleSec = useSharedValue(0);
  const spriteTempoSV = useSharedValue(spriteTempo), targetSpriteTempoSV = useSharedValue(spriteTempo);
  const stepAccumSec = useSharedValue(CREATURE_STEP_SEC), stepElapsedSec = useSharedValue(0);
  const reactionHitstopMs = useSharedValue<number>(hitstopHoldMs(reaction?.tier ?? reaction?.hitTier ?? hitTier ?? 0, reaction?.moveKind, 0));

  const channels = useMemo<ReactionChannels>(
    () => ({ bodyTx, bodyTy, reactionScaleY, bodyRotate, headRotate, headTy, leftEarExtra, rightEarExtra, tailExtra, pawBounce, pawTx, pawRotate, headTx, scaleX, bodySkewX }),
    [bodyTx, bodyTy, reactionScaleY, bodyRotate, headRotate, headTy, leftEarExtra, rightEarExtra, tailExtra, pawBounce, pawTx, pawRotate, headTx, scaleX, bodySkewX]
  );

  const resetImpulseChannels = useCallback((zeroOut: boolean) => {
    for (const sv of [bodyTx, bodyTy, bodyRotate, headRotate, headTy, leftEarExtra, rightEarExtra, tailExtra, pawBounce, pawTx, pawRotate, headTx, bodySkewX, lidClose]) {
      cancelAnimation(sv); if (zeroOut) sv.value = 0;
    }
    for (const sv of [reactionScaleY, scaleX, compactHeadScale]) {
      cancelAnimation(sv); if (zeroOut) sv.value = 1;
    }
  }, [bodyTx, bodyTy, reactionScaleY, bodyRotate, headRotate, headTy, leftEarExtra, rightEarExtra, tailExtra, pawBounce, pawTx, pawRotate, headTx, scaleX, bodySkewX, lidClose, compactHeadScale]);

  useEffect(() => {
    const rates = computeMoodLoopRates(config.moodMotion, mood, healthState, personality.breathCycleMs, personality.tailCycleMs);
    const pose = computeMoodPoseTargets(config.moodMotion, mood, healthState, size, gaze.x, gaze.y);
    const blends = config.targetBlends(mood, healthState);
    targets.value = { rates, pose, bounce: blends.bounce, tremor: blends.tremor };
    targetSpriteTempoSV.value = spriteTempo;
    if (!animate) {
      spriteTempoSV.value = spriteTempo;
      stepAccumSec.value = CREATURE_STEP_SEC;
      stepElapsedSec.value = 0;
      clearRef(reactionLeadTimerRef);
      clearRef(reactionFinishTimerRef);
      resetImpulseChannels(true);
      sim.value = {
        ...sim.value, breathHz: rates.breathHz, wagHz: rates.wagHz, swayHz: rates.swayHz,
        breathAmpScale: 0, wagAmpScale: 0, swayAmpScale: 0, bounceBlend: 0, tremorBlend: 0,
        ...makePoseStates(pose),
      };
    }
  }, [config, mood, healthState, size, personality.breathCycleMs, personality.tailCycleMs, gaze.x, gaze.y, animate, targets, sim, resetImpulseChannels, spriteTempo, spriteTempoSV, targetSpriteTempoSV, stepAccumSec, stepElapsedSec]);

  const { easing, drift, poseSprings } = config;

  // Pace calm idle loops at TrioEvo's native 12fps papercraft cadence (`CREATURE_STEP_FPS`) so alien
  // standee clocks and vector idles avoid 60–120Hz worklet/DOM churn; combat reactions boost to 60fps.
  const motionTargetFps = activeReaction !== null ? 60 : CREATURE_STEP_FPS;

  useGuardedFrameCallback((frameInfo) => {
    'worklet';
    const dtMs = frameInfo.timeSincePreviousFrame;
    if (dtMs === null || dtMs <= 0) return;
    const clampedDtMs = Math.min(dtMs, 110);
    const dt = clampedDtMs / 1000;

    spriteClockMs.value += clampedDtMs;
    const nextTempo = expApproach(spriteTempoSV.value, targetSpriteTempoSV.value, SPRITE_TX.tempoApproachRate, dt);
    spriteTempoSV.value = nextTempo;
    spriteIdleSec.value += dt * nextTempo;

    // Baked alien standee rigs skip vector sim updates altogether when no urgency tremor is active,
    // keeping all downstream vector-rig & shadow `useAnimatedStyle` worklets dormant at idle.
    if (atlasBakedIdle && targets.value.tremor === 0 && sim.value.tremorBlend === 0) {
      return;
    }

    const prevStepIdx = Math.floor(stepElapsedSec.value * CREATURE_STEP_FPS);
    const nextElapsed = (stepElapsedSec.value + dt) % 10000;
    stepElapsedSec.value = nextElapsed;
    stepAccumSec.value += dt;
    if (Math.floor(nextElapsed * CREATURE_STEP_FPS) === prevStepIdx && stepAccumSec.value < CREATURE_STEP_SEC - 0.002) return;

    const stepDt = stepAccumSec.value > 0.1 ? 0.1 : stepAccumSec.value;
    stepAccumSec.value = 0;
    const halfDt = stepDt * 0.5;

    const stepSim = <T extends SimState>(cur: T): T => {
      'worklet';
      const tgt = targets.value;
      if (atlasBakedIdle) {
        cur.wagHz = expApproach(cur.wagHz, tgt.rates.wagHz, easing.wagHz, stepDt);
        const nextTremor = expApproach(cur.tremorBlend, tgt.tremor, easing.tremor, stepDt);
        cur.tremorBlend = tgt.tremor === 0 && nextTremor < 0.001 ? 0 : nextTremor;
        cur.wagPhase = advancePhase(cur.wagPhase, cur.wagHz, stepDt);
        return cur;
      }
      cur.breathHz = expApproach(cur.breathHz, tgt.rates.breathHz, easing.breathHz, stepDt);
      cur.wagHz = expApproach(cur.wagHz, tgt.rates.wagHz, easing.wagHz, stepDt);
      cur.swayHz = expApproach(cur.swayHz, tgt.rates.swayHz, easing.swayHz, stepDt);
      cur.breathAmpScale = expApproach(cur.breathAmpScale, tgt.rates.breathAmpScale, easing.breathAmp, stepDt);
      cur.wagAmpScale = expApproach(cur.wagAmpScale, tgt.rates.wagAmpScale, easing.wagAmp, stepDt);
      cur.swayAmpScale = expApproach(cur.swayAmpScale, tgt.rates.swayAmpScale, easing.swayAmp, stepDt);
      cur.bounceBlend = expApproach(cur.bounceBlend, tgt.bounce, easing.bounce, stepDt);
      cur.tremorBlend = expApproach(cur.tremorBlend, tgt.tremor, easing.tremor, stepDt);
      cur.breathPhase = advancePhase(cur.breathPhase, cur.breathHz, stepDt);
      cur.wagPhase = advancePhase(cur.wagPhase, cur.wagHz, stepDt);
      cur.swayPhase = advancePhase(cur.swayPhase, cur.swayHz, stepDt);
      cur.driftPhase = advancePhase(cur.driftPhase, drift.base + drift.perBreathHz * cur.breathHz, stepDt);

      const p = tgt.pose, k = poseSprings;
      for (let sub = 0; sub < 2; sub++) {
        stepSpring(cur.leanX, p.leanX, halfDt, k.leanX, springFreqScale);
        stepSpring(cur.leanY, p.leanY, halfDt, k.leanY, springFreqScale);
        stepSpring(cur.bodyTilt, p.bodyTiltDeg, halfDt, k.bodyTilt, springFreqScale);
        stepSpring(cur.headTilt, p.headTiltDeg, halfDt, k.headTilt, springFreqScale);
        stepSpring(cur.headY, p.headY, halfDt, k.headY, springFreqScale);
        stepSpring(cur.leftEar, p.leftEarDeg, halfDt, k.leftEar, springFreqScale);
        stepSpring(cur.rightEar, p.rightEarDeg, halfDt, k.rightEar, springFreqScale);
        stepSpring(cur.postureStretchY, p.postureStretchY, halfDt, k.postureStretchY, springFreqScale);
      }
      return cur;
    };

    if (typeof sim.modify === 'function') sim.modify(stepSim);
    else if (sim.value) stepSim(sim.value);
  }, animate, 'useCreatureMotion', motionTargetFps);

  const playReaction = useCallback(
    (type: Reaction, meta?: { hitTier?: HitTier; hitKind?: HitKind; moveKind?: string; cheerReleaseMs?: number }) => {
      clearRef(reactionTimerRef);
      clearRef(reactionLeadTimerRef);
      clearRef(reactionFinishTimerRef);
      playCountRef.current += 1;
      setActiveReaction(type);
      setReactionKey(playCountRef.current);

      const now = Date.now(), last = lastPlayRef.current;
      const chain = last.type === type && now - last.at < HIT.chainWindowMs ? Math.min(HIT.chainMax, last.chain + 1) : 0;
      lastPlayRef.current = { type, at: now, chain };

      const context: ReactionContext = {
        chain, intensity: reactionIntensity, hitTier: meta?.hitTier ?? hitTier, hitKind: meta?.hitKind ?? hitKind,
        moveKind: meta?.moveKind, cheerReleaseMs: meta?.cheerReleaseMs ?? cheerReleaseMs,
        compact: isCompact, massClass: resolvedMassClass, name, atlasBakedIdle,
      };
      reactionHitstopMs.value = hitstopHoldMs(context.hitTier ?? 0, context.moveKind, chain);
      const rawHoldMs = config.resolveReactionHoldMs?.(type, context) ?? config.reactionHoldMs[type] ?? 850;
      const holdMs = config.resolveReactionHoldMs || atlasBakedIdle || massTimeMult === 1 ? rawHoldMs : Math.round(rawHoldMs * massTimeMult);
      const softBlink = !atlasBakedIdle && animate && !stillReactions && lively && healthState !== 'knocked_out' && holdMs > BLINK.closeMs * 3;

      if (softBlink) {
        reactionLeadTimerRef.current = setTimeout(() => {
          reactionLeadTimerRef.current = null;
          setBlinkStage(1);
          lidClose.value = withTiming(0.75, { duration: BLINK.closeMs, easing: EASE.enter });
        }, holdMs - BLINK.closeMs);
      }
      reactionTimerRef.current = setTimeout(() => {
        reactionTimerRef.current = null;
        setActiveReaction(null);
        if (animate && !stillReactions) {
          compactHeadScale.value = withTiming(1, { duration: MS.quick, easing: EASE.ui });
          if (softBlink) {
            lidClose.value = withTiming(0, { duration: BLINK.openMs, easing: EASE.ui });
            reactionFinishTimerRef.current = setTimeout(() => { reactionFinishTimerRef.current = null; setBlinkStage(0); }, BLINK.openMs);
          }
        } else {
          compactHeadScale.value = 1;
        }
      }, holdMs);

      if (animate && !stillReactions) {
        if (isCompact) compactHeadScale.value = withTiming(CREATURE_ACTING.compactHeadBoostScale, { duration: HIT.snapMs, easing: EASE.enter });
        if (speciesChoreography?.(type, channels, size, context) !== true) config.playReaction(type, channels, size, context);
      }
    },
    [config, animate, stillReactions, lively, healthState, reactionIntensity, size, channels, hitTier, hitKind, cheerReleaseMs, isCompact, resolvedMassClass, massTimeMult, speciesChoreography, compactHeadScale, lidClose, name, atlasBakedIdle, reactionHitstopMs]
  );

  const lastExternalIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (reaction && reaction.id !== lastExternalIdRef.current) {
      lastExternalIdRef.current = reaction.id;
      playReaction(reaction.type, {
        hitTier: reaction.tier ?? reaction.hitTier, hitKind: reaction.hitKind ?? reaction.hitStyle,
        moveKind: reaction.moveKind, cheerReleaseMs: reaction.releaseMs,
      });
    }
  }, [reaction, playReaction]);

  useEffect(() => () => {
    clearRef(reactionTimerRef);
    clearRef(reactionLeadTimerRef);
    clearRef(reactionFinishTimerRef);
    resetImpulseChannels(false);
  }, [resetImpulseChannels]);

  useEffect(() => {
    if (!animate || !lively || atlasBakedIdle || healthState === 'knocked_out') {
      cancelAnimation(lidClose);
      lidClose.value = 0;
      setBlinkStage(0);
      setIdleGaze(CENTRE_GAZE);
      return;
    }
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let cancelled = false;
    let blinkSeed = seedFromKey(`${name}:blink:${Math.round(size)}:${personality.breathCycleMs}`);
    let gazeSeed = seedFromKey(`${name}:gaze:${Math.round(size)}:${personality.tailCycleMs}`);
    const nextBlink = () => { const s = nextDeterministicUnit(blinkSeed); blinkSeed = s.nextSeed; return s.value; };
    const nextGaze = () => { const s = nextDeterministicUnit(gazeSeed); gazeSeed = s.nextSeed; return s.value; };
    const track = (fn: () => void, ms: number) => {
      const id = setTimeout(() => { timers.delete(id); if (!cancelled) fn(); }, ms);
      timers.add(id);
    };

    const { blink, gaze: gazeCfg } = config;
    const runSingleBlink = (onDone: () => void) => {
      setBlinkStage(1);
      lidClose.value = withSequence(withTiming(1, { duration: BLINK.closeMs, easing: EASE.enter }), withDelay(BLINK.holdMs, withTiming(0, { duration: BLINK.openMs, easing: EASE.ui })));
      track(() => { setBlinkStage(2); track(() => { setBlinkStage(1); track(() => { setBlinkStage(0); onDone(); }, BLINK.openMs); }, BLINK.holdMs); }, BLINK.closeMs);
    };

    let isFirst = true;
    const scheduleBlink = () => {
      const nextMs = isFirst
        ? blink.minGapMs + Math.floor(blink.gapJitterMs * 0.5) - Math.floor(nextBlink() * 24)
        : blink.minGapMs + Math.floor(nextBlink() * blink.gapJitterMs);
      isFirst = false;
      track(() => {
        const roll = nextBlink();
        if (speciesFidget?.(roll, channels, size) !== true) config.idleFidget(roll, channels);
        const isDouble = nextBlink() < blink.doubleChance;
        runSingleBlink(() => (isDouble ? track(() => runSingleBlink(scheduleBlink), BLINK.doubleGapMs) : scheduleBlink()));
      }, nextMs);
    };
    const scheduleGaze = () => {
      track(() => {
        setIdleGaze(gazeCfg.candidates[Math.floor(nextGaze() * gazeCfg.candidates.length)]);
        scheduleGaze();
      }, gazeCfg.minGapMs + Math.floor(nextGaze() * gazeCfg.gapJitterMs));
    };
    scheduleBlink();
    scheduleGaze();
    return () => {
      cancelled = true;
      cancelAnimation(lidClose);
      lidClose.value = 0;
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, [config, name, size, personality.breathCycleMs, personality.tailCycleMs, animate, lively, atlasBakedIdle, healthState, channels, speciesFidget, lidClose]);

  const handlePress = useCallback(() => {
    if (!interactive) return;
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((t) => now - t < TAP_STREAK_WINDOW_MS);
    recent.push(now);
    tapTimestampsRef.current = recent;
    let type = config.tapReaction;
    if (recent.length >= TAP_STREAK_THRESHOLD) { tapTimestampsRef.current = []; type = config.tapStreakReaction; }
    playReaction(type);
    onTap?.(type);
  }, [config, interactive, playReaction, onTap]);

  const toPx = (v: number) => ((v - 50) / 100) * size;
  const headDx = toPx(pivots.head.x), headDy = toPx(pivots.head.y);
  const leftDx = toPx(pivots.leftEar.x), leftDy = toPx(pivots.leftEar.y);
  const rightDx = toPx(pivots.rightEar.x), rightDy = toPx(pivots.rightEar.y);
  const tailDx = toPx(pivots.tail.x), tailDy = toPx(pivots.tail.y);
  const pawDx = toPx(pivots.paws.x), pawDy = toPx(pivots.paws.y);
  const footAnchorY = size * 0.35;
  const { breathIntensity: baseBreathAmp, idleTiltDeg: idleTiltAmp, earSwayDeg: earAmp, tailWagDeg: tailAmp } = personality;
  const { hop, danceTiltDeg, tremorFreq, tremorAmpPx, shadowOpacity, shadowLiftShrinkX, shadowLiftShrinkY, pawTap, pawTapThreshold, pawTapGain } = config.look;

  const groundShadowStyle = useAnimatedStyle(() => computeGroundShadowStyle(sim.value, bodyTx.value, bodyTy.value, reactionScaleY.value, scaleX.value, size, hop, baseBreathAmp, atlasBakedIdle, shadowOpacity, shadowLiftShrinkX, shadowLiftShrinkY, false));
  const groundPenumbraStyle = useAnimatedStyle(() => computeGroundShadowStyle(sim.value, bodyTx.value, bodyTy.value, reactionScaleY.value, scaleX.value, size, hop, baseBreathAmp, atlasBakedIdle, shadowOpacity, shadowLiftShrinkX, shadowLiftShrinkY, true));

  const rigRootStyle = useAnimatedStyle(() => {
    const s = sim.value;
    const tremorX = Math.sin(s.wagPhase * tremorFreq) * tremorAmpPx * s.tremorBlend;
    const breathWave = atlasBakedIdle ? 0 : sampleOrganicBreath(s.breathPhase, s.driftPhase) * s.breathAmpScale;
    const swayWave = atlasBakedIdle ? 0 : Math.sin(s.swayPhase) * s.swayAmpScale;
    const rawTy = bodyTy.value;
    const tx = bodyTx.value + (atlasBakedIdle ? 0 : s.leanX.y) + tremorX;
    const ty = atlasBakedIdle ? (rawTy < 0 ? rawTy * 0.45 : rawTy * 0.5) : rawTy + s.leanY.y - Math.abs(Math.sin(s.breathPhase)) * size * hop * s.bounceBlend;
    const rot = bodyRotate.value + (atlasBakedIdle ? 0 : s.bodyTilt.y + swayWave * (idleTiltAmp + danceTiltDeg * s.bounceBlend));
    const { scaleX: volScaleX, scaleY } = computeVolumePreservedScale(
      atlasBakedIdle ? reactionScaleY.value : reactionScaleY.value * s.postureStretchY.y * (1 + breathWave * baseBreathAmp)
    );
    return {
      transform: [
        { translateX: tx }, { translateY: ty }, { rotate: `${rot}deg` },
        { translateY: footAnchorY }, { skewX: `${bodySkewX.value}deg` },
        { scaleX: Math.max(0.65, Math.min(1.48, volScaleX * scaleX.value)) }, { scaleY }, { translateY: -footAnchorY },
      ],
    };
  });

  const headStyle = useAnimatedStyle(() => {
    if (atlasBakedIdle) return { transform: [] };
    const s = sim.value;
    const laggedBreath = sampleOverlappingWave(s.breathPhase, OVERLAP.headRad, 0.14) * s.breathAmpScale;
    const laggedSway = sampleOverlappingWave(s.swayPhase, OVERLAP.swayRad, 0.1) * s.swayAmpScale;
    const rot = headRotate.value + s.headTilt.y + laggedSway * 1.9;
    const hs = compactHeadScale.value;
    return {
      transform: [
        { translateX: headDx + headTx.value + (rot / 14) * size * 0.018 },
        { translateY: headDy + headTy.value + s.headY.y - laggedBreath * size * 0.014 },
        { rotate: `${rot}deg` }, { scaleX: hs }, { scaleY: hs * (1 - lidClose.value * CREATURE_ACTING.blinkHeadSquash) },
        { translateX: -headDx }, { translateY: -headDy },
      ],
    };
  });

  const leftEarStyle = useAnimatedStyle(() => pivotRotate(leftDx, leftDy, sampleOverlappingWave(sim.value.breathPhase, OVERLAP.leftAppendageRad, 0.22) * sim.value.breathAmpScale * earAmp + sim.value.leftEar.y + leftEarExtra.value));
  const rightEarStyle = useAnimatedStyle(() => pivotRotate(rightDx, rightDy, -sampleOverlappingWave(sim.value.breathPhase, OVERLAP.rightAppendageRad, 0.22) * sim.value.breathAmpScale * earAmp + sim.value.rightEar.y + rightEarExtra.value));
  const tailStyle = useAnimatedStyle(() => pivotRotate(tailDx, tailDy, sampleOverlappingWave(sim.value.wagPhase, OVERLAP.tailWhipRad, 0.26) * sim.value.wagAmpScale * tailAmp + tailExtra.value));
  const pawStyle = useAnimatedStyle(() => {
    const s = sim.value;
    const excitement = Math.max(s.bounceBlend, Math.min(1, Math.max(0, (s.wagAmpScale - pawTapThreshold) * pawTapGain)));
    const tap = -Math.abs(Math.sin(s.wagPhase)) * size * pawTap * excitement;
    return {
      transform: [
        { translateX: pawDx + pawTx.value }, { translateY: pawDy + pawBounce.value + tap },
        { rotate: `${pawRotate.value}deg` }, { translateX: -pawDx }, { translateY: -pawDy },
      ],
    };
  });

  return {
    activeReaction, reactionKey, isBlinking: blinkStage === 2, blinkStage, lidClose, gaze, handlePress,
    rigRootStyle: asPart(rigRootStyle), groundShadowStyle: asPart(groundShadowStyle), groundPenumbraStyle: asPart(groundPenumbraStyle),
    headStyle: asPart(headStyle), leftEarStyle: asPart(leftEarStyle), rightEarStyle: asPart(rightEarStyle),
    tailStyle: asPart(tailStyle), pawStyle: asPart(pawStyle),
    bodyTy, reactionScaleY, spriteClockMs, spriteIdleSec, reactionHitstopMs,
  };
}
