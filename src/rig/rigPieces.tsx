import React, { memo, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { Ellipse, Svg } from 'react-native-svg';

import { BLINK, EASE, IDLE_LOOP, seedFromKey } from '@/utils/motion';
import { ALL_RIG_BONES, evaluateEmoteEasing } from './mannequin';
import { VFX_CODE } from './RigVfxLayer';
import type { EmoteDef, EmoteEasingName, RigBoneName } from './types';

/* -------------------------------------------------------------------------- */
/* Flat Compiled Emote Track & Zero-Allocation Worklet Physics Helpers        */
/* -------------------------------------------------------------------------- */

const BONE_INDEX: Readonly<Record<RigBoneName, number>> = {
  hips: 0, torso: 1, head: 2, armBack: 3, forearmBack: 4, armFront: 5, forearmFront: 6,
  legBack: 7, legFront: 8, tail: 9, earBack: 10, earFront: 11, hatBounce: 12, capeSway: 13, neckSway: 14, prop: 15,
};
const BONE_COUNT = 16;

interface CompiledBoneTrack {
  times: number[]; easings: EmoteEasingName[];
  tx: number[]; ty: number[]; rot: number[]; scaleX: number[]; scaleY: number[];
}
interface CompiledScalarTrack { times: number[]; easings: EmoteEasingName[]; values: number[]; }
export interface CompiledEmote {
  durationMs: number; loop: boolean; tracks: CompiledBoneTrack[];
  drivesHat: boolean; drivesCape: boolean; drivesNeck: boolean;
  headYaw: CompiledScalarTrack; headPitch: CompiledScalarTrack; bodyYaw: CompiledScalarTrack;
  blink: CompiledScalarTrack; gazeX: CompiledScalarTrack; gazeY: CompiledScalarTrack; pupilScale: CompiledScalarTrack;
  browLTy: CompiledScalarTrack; browLRot: CompiledScalarTrack; browRTy: CompiledScalarTrack; browRRot: CompiledScalarTrack;
  mouthOpen: CompiledScalarTrack; mouthWidth: CompiledScalarTrack; cheekLift: CompiledScalarTrack; eyewearPeek: CompiledScalarTrack;
  pinTimes: number[]; pinL: number[]; pinR: number[];
  vfxTimes: number[]; vfxKinds: number[]; vfxSides: number[];
}

function compileScalar(
  kfs: EmoteDef['keyframes'],
  getter: (kf: EmoteDef['keyframes'][number]) => number | undefined
): CompiledScalarTrack {
  const times: number[] = [];
  const easings: EmoteEasingName[] = [];
  const values: number[] = [];
  for (let i = 0; i < kfs.length; i++) {
    const v = getter(kfs[i]);
    if (v === undefined) continue;
    times.push(kfs[i].t);
    easings.push(kfs[i].easing ?? 'easeInOut');
    values.push(v);
  }
  return { times, easings, values };
}

export function compileEmoteForWorklet(emote: EmoteDef | null | undefined): CompiledEmote | null {
  if (!emote || emote.keyframes.length === 0) return null;
  const kfs = emote.keyframes;
  const tracks: CompiledBoneTrack[] = [];
  for (let b = 0; b < BONE_COUNT; b++) {
    const boneName = ALL_RIG_BONES[b];
    const times: number[] = [], easings: EmoteEasingName[] = [], tx: number[] = [], ty: number[] = [], rot: number[] = [], scaleX: number[] = [], scaleY: number[] = [];
    for (let i = 0; i < kfs.length; i++) {
      const kf = kfs[i];
      const pose = kf.bones?.[boneName];
      if (!pose) continue;
      times.push(kf.t); easings.push(kf.easing ?? 'easeInOut');
      tx.push(pose.tx ?? 0); ty.push(pose.ty ?? 0); rot.push(pose.rot ?? 0);
      scaleX.push(pose.scaleX ?? 1); scaleY.push(pose.scaleY ?? 1);
    }
    tracks.push({ times, easings, tx, ty, rot, scaleX, scaleY });
  }
  const pinTimes: number[] = [], pinL: number[] = [], pinR: number[] = [];
  const vfxTimes: number[] = [], vfxKinds: number[] = [], vfxSides: number[] = [];
  let curPinL = 1, curPinR = 1;
  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    if (kf.pinFootL !== undefined || kf.pinFootR !== undefined) {
      if (kf.pinFootL !== undefined) curPinL = kf.pinFootL ? 1 : 0;
      if (kf.pinFootR !== undefined) curPinR = kf.pinFootR ? 1 : 0;
      pinTimes.push(kf.t); pinL.push(curPinL); pinR.push(curPinR);
    }
    if (kf.vfx) {
      vfxTimes.push(kf.t); vfxKinds.push(VFX_CODE[kf.vfx.kind] ?? 0); vfxSides.push(kf.vfx.side ?? 0);
    }
  }
  return {
    durationMs: Math.max(120, emote.durationMs),
    loop: emote.loop,
    tracks,
    drivesHat: tracks[BONE_INDEX.hatBounce].times.length > 0,
    drivesCape: tracks[BONE_INDEX.capeSway].times.length > 0,
    drivesNeck: tracks[BONE_INDEX.neckSway].times.length > 0,
    headYaw: compileScalar(kfs, (k) => k.volumetric?.headYaw),
    headPitch: compileScalar(kfs, (k) => k.volumetric?.headPitch),
    bodyYaw: compileScalar(kfs, (k) => k.volumetric?.bodyYaw),
    blink: compileScalar(kfs, (k) => k.face?.blink),
    gazeX: compileScalar(kfs, (k) => k.face?.gazeX),
    gazeY: compileScalar(kfs, (k) => k.face?.gazeY),
    pupilScale: compileScalar(kfs, (k) => k.face?.pupilScale),
    browLTy: compileScalar(kfs, (k) => k.face?.browLTy),
    browLRot: compileScalar(kfs, (k) => k.face?.browLRot),
    browRTy: compileScalar(kfs, (k) => k.face?.browRTy),
    browRRot: compileScalar(kfs, (k) => k.face?.browRRot),
    mouthOpen: compileScalar(kfs, (k) => k.face?.mouthOpen),
    mouthWidth: compileScalar(kfs, (k) => k.face?.mouthWidth),
    cheekLift: compileScalar(kfs, (k) => k.face?.cheekLift),
    eyewearPeek: compileScalar(kfs, (k) => k.face?.eyewearPeek),
    pinTimes, pinL, pinR, vfxTimes, vfxKinds, vfxSides,
  };
}

const BLINK_CLOSE_S = BLINK.closeMs / 1000;
const BLINK_HOLD_END_S = (BLINK.closeMs + BLINK.holdMs) / 1000;
const BLINK_OPEN_S = BLINK.openMs / 1000;
const BLINK_TOTAL_S = BLINK_HOLD_END_S + BLINK_OPEN_S;

export function evalBlinkCurve(tSec: number): number {
  'worklet';
  if (tSec <= 0) return 0;
  if (tSec < BLINK_CLOSE_S) {
    const u = tSec / BLINK_CLOSE_S;
    return u * u * (3 - 2 * u);
  }
  if (tSec < BLINK_HOLD_END_S) return 1;
  if (tSec < BLINK_TOTAL_S) {
    const u = (tSec - BLINK_HOLD_END_S) / BLINK_OPEN_S;
    return (1 - u) * (1 - u);
  }
  return 0;
}

export function stepVfxChannel(vfx: number[], off: number, dt: number, fallbackDur: number): boolean {
  'worklet';
  if (vfx[off] <= 0 || vfx[off + 1] >= 1) return false;
  const nextE = vfx[off + 4] + dt;
  vfx[off + 4] = nextE;
  const dur = vfx[off + 3] > 0.05 ? vfx[off + 3] : fallbackDur;
  const p = nextE / dur;
  vfx[off + 1] = p >= 1 ? 1 : p;
  if (p >= 1) vfx[off] = 0;
  return true;
}

export function sampleCompiledBoneInto(track: CompiledBoneTrack, t: number, out: number[], offset: number): void {
  'worklet';
  const len = track.times.length;
  if (len === 0) {
    out[offset] = 0; out[offset + 1] = 0; out[offset + 2] = 0; out[offset + 3] = 1; out[offset + 4] = 1;
    return;
  }
  let prevIdx = -1, nextIdx = -1;
  for (let i = 0; i < len; i++) {
    const kt = track.times[i];
    if (kt <= t + 0.0001) prevIdx = i;
    if (nextIdx === -1 && kt >= t - 0.0001) nextIdx = i;
  }
  if (prevIdx === -1) {
    const n = nextIdx === -1 ? 0 : nextIdx;
    const span = track.times[n] > 0.0001 ? track.times[n] : 1;
    const u = evaluateEmoteEasing(t / span, track.easings[n]);
    out[offset] = track.tx[n] * u;
    out[offset + 1] = track.ty[n] * u;
    out[offset + 2] = track.rot[n] * u;
    out[offset + 3] = 1 + (track.scaleX[n] - 1) * u;
    out[offset + 4] = 1 + (track.scaleY[n] - 1) * u;
    return;
  }
  if (nextIdx === -1 || nextIdx === prevIdx || Math.abs(track.times[nextIdx] - track.times[prevIdx]) < 0.0001) {
    out[offset] = track.tx[prevIdx]; out[offset + 1] = track.ty[prevIdx]; out[offset + 2] = track.rot[prevIdx];
    out[offset + 3] = track.scaleX[prevIdx]; out[offset + 4] = track.scaleY[prevIdx];
    return;
  }
  const span = track.times[nextIdx] - track.times[prevIdx];
  const u = evaluateEmoteEasing((t - track.times[prevIdx]) / span, track.easings[nextIdx]);
  out[offset] = track.tx[prevIdx] + (track.tx[nextIdx] - track.tx[prevIdx]) * u;
  out[offset + 1] = track.ty[prevIdx] + (track.ty[nextIdx] - track.ty[prevIdx]) * u;
  out[offset + 2] = track.rot[prevIdx] + (track.rot[nextIdx] - track.rot[prevIdx]) * u;
  out[offset + 3] = track.scaleX[prevIdx] + (track.scaleX[nextIdx] - track.scaleX[prevIdx]) * u;
  out[offset + 4] = track.scaleY[prevIdx] + (track.scaleY[nextIdx] - track.scaleY[prevIdx]) * u;
}

export function sampleCompiledScalar(track: CompiledScalarTrack, t: number, defaultVal: number): number {
  'worklet';
  const len = track.times.length;
  if (len === 0) return defaultVal;
  let prevIdx = -1, nextIdx = -1;
  for (let i = 0; i < len; i++) {
    const kt = track.times[i];
    if (kt <= t + 0.0001) prevIdx = i;
    if (nextIdx === -1 && kt >= t - 0.0001) nextIdx = i;
  }
  if (prevIdx === -1) {
    const n = nextIdx === -1 ? 0 : nextIdx;
    const span = track.times[n] > 0.0001 ? track.times[n] : 1;
    const u = evaluateEmoteEasing(t / span, track.easings[n]);
    return defaultVal + (track.values[n] - defaultVal) * u;
  }
  if (nextIdx === -1 || nextIdx === prevIdx || Math.abs(track.times[nextIdx] - track.times[prevIdx]) < 0.0001) {
    return track.values[prevIdx];
  }
  const span = track.times[nextIdx] - track.times[prevIdx];
  const u = evaluateEmoteEasing((t - track.times[prevIdx]) / span, track.easings[nextIdx]);
  return track.values[prevIdx] + (track.values[nextIdx] - track.values[prevIdx]) * u;
}

export function stepSpring(
  state: number[], posIdx: number, velIdx: number, target: number,
  k: number, c: number, dt: number, minVal: number, maxVal: number
): number {
  'worklet';
  let pos = state[posIdx];
  let vel = state[velIdx];
  // Always integrate springs at <= 16.6ms fixed substeps even when pose commit runs at 16fps/8fps
  const substeps = dt > 0.0166 ? Math.ceil(dt / 0.0166) : 1;
  const h = dt / substeps;
  for (let i = 0; i < substeps; i++) {
    vel += (k * (target - pos) - c * vel) * h;
    pos += vel * h;
  }
  if (pos < minVal) { pos = minVal; if (vel < 0) vel = 0; }
  else if (pos > maxVal) { pos = maxVal; if (vel > 0) vel = 0; }
  state[posIdx] = pos;
  state[velIdx] = vel;
  return pos;
}

export function triggerWorkletVfx(vfx: number[], kindCode: number, side: number, durSec: number): void {
  'worklet';
  if (kindCode <= 0) return;
  const off = kindCode === 1 ? 0 : 6;
  vfx[off] = kindCode; vfx[off + 1] = 0; vfx[off + 2] = side;
  vfx[off + 3] = durSec; vfx[off + 4] = 0; vfx[off + 5] = 1;
}

export function useLightweightBreathing(
  isActive: boolean,
  characterId: string,
  breathCycleMs: number,
  breathIntensity: number,
  safeTimeScale: number,
  unit: number,
  hipsY: number
) {
  const breath = useSharedValue(0);
  useEffect(() => {
    if (!isActive) {
      cancelAnimation(breath);
      breath.value = 0;
      return;
    }
    const halfMs = Math.max(360, Math.round(breathCycleMs / (2 * safeTimeScale)));
    const phaseOffset = (seedFromKey(characterId) % 100) * 14;
    breath.value = 0;
    breath.value = withDelay(
      phaseOffset,
      withRepeat(withTiming(1, { duration: halfMs, easing: EASE.drift }), -1, true)
    );
    return () => { cancelAnimation(breath); };
  }, [isActive, characterId, breathCycleMs, safeTimeScale, breath]);

  const amp = Math.min(IDLE_LOOP.creatureBreathMax, breathIntensity);
  const footAnchorY = (hipsY - 50) * unit;
  const hipsStyle = useAnimatedStyle(() => {
    if (!isActive) return { transform: [{ scaleX: 1 }, { scaleY: 1 }] };
    const sy = 1 + breath.value * amp;
    return {
      transform: [
        { translateY: footAnchorY }, { scaleX: 1 / sy }, { scaleY: sy }, { translateY: -footAnchorY },
      ],
    };
  });
  return { breath, amp, hipsStyle };
}

export const GroundShadowSvg: React.FC<{
  shadowCore: string;
  shadowHalo: string;
  widthScale: number;
}> = memo(function GroundShadowSvg({ shadowCore, shadowHalo, widthScale }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
      {/* Soft directional cast penumbra (lower-right opposite upper-left sun) */}
      <Ellipse cx={53.4} cy={93.4} rx={40.0 * widthScale} ry={6.4} fill={shadowHalo} opacity={1} />
      {/* Warm biome-tinted contact shadow under die-cut feet */}
      <Ellipse cx={50.6} cy={92.6} rx={32.0 * widthScale} ry={5.0} fill={shadowCore} opacity={1} />
    </Svg>
  );
});

const styles = StyleSheet.create({
  root: { position: 'relative', overflow: 'visible' },
  clipFace: { overflow: 'hidden' },
  svgOverflow: { ...StyleSheet.absoluteFillObject, overflow: 'visible' },
});
