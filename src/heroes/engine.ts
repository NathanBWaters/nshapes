import { useEffect, useMemo, useRef } from 'react';
import { runOnJS, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { FACE_BUF, makeNeutralFaceBuffer } from '@/rig/faceBuffer';
import { makeEmptyVfxBuffer } from '@/rig/RigVfxLayer';
import {
  compileEmoteForWorklet, evalBlinkCurve, sampleCompiledBoneInto, sampleCompiledScalar, stepSpring, stepVfxChannel, triggerWorkletVfx,
  type CompiledEmote,
} from '@/rig/rigPieces';
import type { EmoteDef, RigEmotionId } from '@/rig/types';
import { BONE, FACE, POSE_LEN, clamp, makePose, ITEM } from './pose';
import { isGlad } from './living';
import type { HeroSoul } from './types';

/* --------------------------------- postures --------------------------------- */

/** How each emotion is carried while nothing in particular is happening. */
const P = {
  lean: 0, dy: 1, sy: 2, headRot: 3, headDy: 4, yaw: 5, armL: 6, armR: 7, ear: 8,
  hop: 9, hopHz: 10, shake: 11, tail: 12, breath: 13, wave: 14, brow: 15, browRot: 16,
} as const;
const P_LEN = 17;
const posture = (o: Partial<Record<keyof typeof P, number>>): number[] => {
  const r = new Array<number>(P_LEN).fill(0);
  r[P.sy] = 1; r[P.tail] = 1; r[P.breath] = 1;
  for (const k of Object.keys(o) as (keyof typeof P)[]) r[P[k]] = o[k] ?? 0;
  return r;
};

export const POSTURES: Readonly<Record<RigEmotionId, readonly number[]>> = {
  neutral: posture({}),
  confident: posture({ lean: -2.5, sy: 1.02, headRot: 5, armL: 14, armR: -20, ear: -4, tail: 1.2 }),
  focused: posture({ lean: 3, sy: 0.98, headDy: 0.8, armL: -46, armR: 46, ear: -9, tail: 0.6, brow: -0.4, browRot: 6 }),
  fired_up: posture({ lean: 2, armL: 74, armR: -74, ear: -10, hop: 3, hopHz: 2.4, tail: 1.8, wave: 9, brow: -0.6, browRot: 10 }),
  urgent_sweat: posture({ sy: 0.96, headDy: 0.8, armL: -142, armR: 142, ear: 14, shake: 0.42, tail: 1.6, breath: 2, brow: 1.2, browRot: -12 }),
  attack_fierce: posture({ lean: 6, armL: 40, armR: -70, ear: -14, brow: -0.8, browRot: 14 }),
  counter_parry: posture({ lean: 4, armL: -40, armR: -110, ear: -12, brow: -0.6, browRot: 10 }),
  shield_block: posture({ lean: -3, sy: 0.93, headDy: 2, armL: -100, armR: 100, ear: 16, brow: -0.6, browRot: 8 }),
  mistake_oops: posture({ sy: 0.96, headRot: -6, armL: -140, armR: 140, ear: 16, brow: 1.4, browRot: -12 }),
  phew_relief: posture({ sy: 0.96, headDy: 1.2, headRot: 5, ear: 8, brow: 0.8, browRot: -6 }),
  pain_wince: posture({ lean: -7, sy: 0.93, headRot: -7, armL: 30, armR: -30, ear: 18, brow: -0.6, browRot: -10 }),
  battered_grit: posture({ lean: -3, sy: 0.965, headDy: 0.8, armL: 10, armR: -10, ear: 8, tail: 0.5, breath: 1.8, brow: -0.6, browRot: 9 }),
  dizzy_ko: posture({ lean: -9, sy: 0.9, headRot: -9, headDy: 2.4, armL: 24, armR: -24, ear: 24, tail: 0, breath: 0.7, brow: 1.2, browRot: -10 }),
  heal_bliss: posture({ sy: 1.03, headRot: 5, armL: -90, armR: 90, ear: -6, brow: 0.8 }),
  powerup_hype: posture({ sy: 1.04, armL: 120, armR: -120, ear: -14, hop: 2, hopHz: 2.6, tail: 1.8, wave: 8, brow: 1.4 }),
  aha_hint: posture({ sy: 1.02, headRot: 9, armR: -150, ear: -12, brow: 1.8 }),
  pet_blush: posture({ sy: 0.96, headRot: 7, headDy: 1.4, ear: 12, tail: 1.5, brow: 0.6 }),
  ecstatic_joy: posture({ armL: 128, armR: -128, ear: -10, hop: 4, hopHz: 2.1, tail: 2, wave: 14, brow: 1 }),
  victory_proud: posture({ armL: 138, armR: -138, ear: -10, hop: 5.5, hopHz: 1.7, tail: 2, wave: 16, brow: 1 }),
  defeat_slump: posture({ lean: -3, sy: 0.92, headRot: -7, headDy: 3, armL: -4, armR: 4, ear: 24, tail: 0.15, breath: 0.7, brow: 1.2, browRot: -14 }),
  sleepy_doze: posture({ lean: 2, sy: 0.955, headRot: 9, headDy: 2.4, ear: 12, tail: 0.25, breath: 0.55, brow: 0.6 }),
  cool_shades: posture({ lean: -5, headRot: 7, armL: 12, armR: -26, ear: -4, brow: 0.5 }),
  silly_blep: posture({ headRot: 10, armL: 50, armR: -50, ear: 10, wave: 10, tail: 1.5, brow: 1 }),
};

/* ------------------------------------ clips ----------------------------------- */

export interface HeroClip { body: CompiledEmote; faceAt: number[]; faces: RigEmotionId[]; first: RigEmotionId; }

const clipCache = new WeakMap<EmoteDef, HeroClip>();
export function compileClip(def: EmoteDef | null | undefined): HeroClip | null {
  if (!def) return null;
  const hit = clipCache.get(def);
  if (hit) return hit;
  const body = compileEmoteForWorklet(def);
  if (!body) return null;
  const faceAt: number[] = [], faces: RigEmotionId[] = [];
  for (const k of def.keyframes) if (k.emotion && k.emotion !== faces[faces.length - 1]) { faceAt.push(k.t); faces.push(k.emotion); }
  if (!faces.length || faceAt[0] > 0.0001) { faceAt.unshift(0); faces.unshift(def.defaultEmotion); }
  const made = { body, faceAt, faces, first: faces[0] };
  clipCache.set(def, made);
  return made;
}

/** Bones a clip drives, in the order the old skeleton numbers them. Forearms fold into the arm. */
const TRACK_TO_BONE = [BONE.root, BONE.torso, BONE.head, BONE.armL, -1, BONE.armR, -1, BONE.footL, BONE.footR, BONE.tail, BONE.earL, BONE.earR, BONE.hat, BONE.cape, BONE.neck, BONE.prop];
const FOREARM = 0.32;

/** Add a clip's pose at `t` (0..1) onto `out`. */
export function addClip(out: number[], body: CompiledEmote, t: number, bounce: number, tmp: number[]): void {
  'worklet';
  for (let i = 0; i < TRACK_TO_BONE.length; i++) {
    const b = TRACK_TO_BONE[i];
    if (b < 0 || body.tracks[i].times.length === 0) continue;
    sampleCompiledBoneInto(body.tracks[i], t, tmp, 0);
    const k = b === BONE.root ? bounce : 1;
    out[b] += tmp[0] * k; out[b + 1] += tmp[1] * k; out[b + 2] += tmp[2];
    out[b + 3] *= 1 + (tmp[3] - 1) * k; out[b + 4] *= 1 + (tmp[4] - 1) * k;
    if (b === BONE.armL || b === BONE.armR) {
      if (body.tracks[i + 1].times.length > 0) {
        sampleCompiledBoneInto(body.tracks[i + 1], t, tmp, 0);
        out[b + 2] += tmp[2] * FOREARM;
      }
      out[b + 3] = 1; out[b + 4] = clamp(out[b + 4], 0.9, 1.18);
    }
  }
  const yaw = sampleCompiledScalar(body.headYaw, t, 0), turn = sampleCompiledScalar(body.bodyYaw, t, 0);
  if (yaw > -1 && yaw < 1) out[FACE.x] += yaw * 7;
  out[FACE.turn] += turn;
  const pitch = sampleCompiledScalar(body.headPitch, t, 0);
  out[FACE.y] += pitch * 4;
  const blink = sampleCompiledScalar(body.blink, t, 0);
  if (blink > out[FACE.blinkL]) { out[FACE.blinkL] = blink; out[FACE.blinkR] = blink; }
  out[FACE.gazeX] += sampleCompiledScalar(body.gazeX, t, 0); out[FACE.gazeY] += sampleCompiledScalar(body.gazeY, t, 0);
  out[FACE.browL] += sampleCompiledScalar(body.browLTy, t, 0) * 0.6; out[FACE.browR] += sampleCompiledScalar(body.browRTy, t, 0) * 0.6;
  out[FACE.peek] = sampleCompiledScalar(body.eyewearPeek, t, 0);
}

/* ------------------------------------ pose ------------------------------------ */

/** `restL`/`restR`: how far out each painted arm hangs at rest, in degrees from straight down. */
export interface StageSet { restL: number; restR: number; facing: number; hasProp: boolean; gazeX: number; gazeY: number; open: number; cheek: number; }

/** Lay a posture down as the starting pose of a frame. */
export function layPosture(out: number[], q: readonly number[], set: StageSet, w: number): void {
  'worklet';
  for (let i = 0; i < POSE_LEN; i++) out[i] = 0;
  for (let b = 0; b < 70; b += 5) { out[b + 3] = 1; out[b + 4] = 1; }
  out[FACE.sx] = 1; out[FACE.pupil] = 1; out[FACE.wide] = 1; out[FACE.cheek] = set.cheek; out[FACE.open] = set.open;
  const sy = 1 + (q[2] - 1) * w;
  out[BONE.root + 1] = q[1] * w; out[BONE.root + 2] = q[0] * w + set.facing * 1.2;
  out[BONE.root + 3] = 1 + (1 - sy) * 0.7; out[BONE.root + 4] = sy;
  out[BONE.head + 1] = q[4] * w; out[BONE.head + 2] = q[3] * w;
  out[BONE.armL + 2] = q[6] * w; out[BONE.armR + 2] = set.hasProp ? q[7] * w * 0.6 - 34 : q[7] * w;
  out[BONE.earL + 2] = q[8] * w; out[BONE.earR + 2] = -q[8] * w;
  out[FACE.x] = (q[5] * w + set.facing * 0.34) * 7;
  out[FACE.gazeX] = set.gazeX + set.facing * 0.3; out[FACE.gazeY] = set.gazeY;
  out[FACE.browL] = -q[15]; out[FACE.browR] = -q[15];
  out[FACE.browLRot] = q[16]; out[FACE.browRRot] = -q[16];
}

/**
 * Arms are written as if every hero's hung straight down. Each painted arm rests at its own angle,
 * so lifting is scaled to end in the same place, and a lifted arm reaches out from under the head.
 */
function reach(out: number[], b: number, side: number, rest: number): void {
  'worklet';
  const lift = out[b + 2] * side;
  if (lift <= 0) { out[b + 2] = clamp(lift, -172, 0) * side; return; }
  const up = clamp(lift, 0, 200), k = clamp(up / 130, 0, 1);
  out[b + 2] = (up * (180 - rest)) / 180 * side;
  out[b] -= k * 1.4 * side; out[b + 1] -= k * 1.8; out[b + 4] *= 1 + k * 0.16;
}

/** What only follows once the pose is known: the head is a card that turns, the prop stays upright. */
export function finishPose(out: number[], set: StageSet): void {
  'worklet';
  const x = clamp(out[FACE.x], -7.5, 7.5);
  out[FACE.x] = x;
  out[FACE.sx] = 1 - (x * x) / 260;
  out[BONE.earL] += x * -0.22; out[BONE.earR] += x * -0.22;
  out[BONE.earL + 3] *= 1 + x * 0.018; out[BONE.earR + 3] *= 1 - x * 0.018;
  reach(out, BONE.armL, 1, set.restL); reach(out, BONE.armR, -1, set.restR);
  out[BONE.prop + 2] += -0.72 * (out[BONE.armR + 2] + 34);
  const c = Math.cos((out[FACE.turn] * Math.PI) / 2);
  out[BONE.root + 3] *= Math.abs(c) < 0.05 ? (c < 0 ? -0.05 : 0.05) : c;
}

export function stillPose(emotion: RigEmotionId, set: StageSet, clip?: HeroClip | null, t = 0): number[] {
  const out = makePose();
  layPosture(out, POSTURES[emotion], set, clip ? 0 : 1);
  if (clip) addClip(out, clip.body, t, 1, [0, 0, 0, 1, 1]);
  finishPose(out, set);
  out[ITEM.glad] = isGlad(emotion) ? 1 : 0;
  return out;
}

/* ------------------------------------ live ------------------------------------ */

/** Slots of the simulation buffer. Springs take two each: position, velocity. */
const S = {
  time: 0, clipTime: 1, clipToken: 2, blend: 3, blinkT: 4, blinkNext: 5, lookNext: 6, lookX: 7, lookY: 8, seed: 9,
  earKick: 10, earNext: 11, prevHead: 12, prevY: 13, prevX: 14, faceIx: 15, hopT: 16, started: 17, prevEmotion: 18, wagBoost: 19,
  earL: 20, earR: 22, tail: 24, armL: 26, armR: 28, hatR: 30, hatY: 32, cape: 34, neck: 36, head: 38, gx: 40, gy: 42, fxX: 44, vfxIx: 46, kick: 47,
} as const;

/** Next number in 0..1 from the seed kept in the simulation buffer. */
function roll(s: number[]): number {
  'worklet';
  s[S.seed] = (s[S.seed] * 16807) % 2147483647;
  return s[S.seed] / 2147483647;
}

export interface PuppetInput {
  soul: HeroSoul;
  emotion: RigEmotionId;
  emotionIx: number;
  clip: HeroClip | null;
  clipToken: number;
  running: boolean;
  compact: boolean;
  set: StageSet;
  pupil: number;
  blinks: boolean;
  timeScale: number;
  onFace: (e: RigEmotionId) => void;
  seed: number;
}

export interface Puppet {
  pose: SharedValue<number[]>; tick: SharedValue<number>;
  vfx: SharedValue<number[]>; vfxTick: SharedValue<number>; faceBuf: SharedValue<number[]>;
}

export function usePuppet(input: PuppetInput): Puppet {
  const { soul, emotion, emotionIx, clip, clipToken, running, compact, set, pupil, blinks, timeScale, onFace, seed } = input;
  const first = useMemo(() => stillPose(emotion, set), []); // eslint-disable-line react-hooks/exhaustive-deps
  const pose = useSharedValue<number[]>(first);
  const tick = useSharedValue(0);
  const vfx = useSharedValue<number[]>(makeEmptyVfxBuffer());
  const vfxTick = useSharedValue(0);
  const faceBuf = useSharedValue<number[]>(makeNeutralFaceBuffer());
  const next = useSharedValue<number[]>(makePose());
  const gap = useSharedValue<number[]>(new Array<number>(POSE_LEN).fill(0));
  const lean = useSharedValue<number[]>(POSTURES[emotion].slice());
  const tmp = useSharedValue<number[]>([0, 0, 0, 1, 1]);
  const resetStarted = useSharedValue(0);
  const sim = useSharedValue<number[]>(useMemo(() => {
    const s = new Array<number>(48).fill(0);
    s[S.time] = (seed % 997) / 40; s[S.seed] = seed; s[S.blinkT] = -1; s[S.blinkNext] = 1 + (seed % 17) / 8; s[S.lookNext] = 0.8 + (seed % 11) / 6; s[S.earNext] = 2 + (seed % 7) / 2;
    s[S.clipToken] = -1; s[S.faceIx] = -1; s[S.vfxIx] = -1; s[S.prevEmotion] = -1; s[S.kick] = 99;
    return s;
  }, [seed]));

  const q = POSTURES[emotion], glad = isGlad(emotion) ? 1 : 0;
  const { tempo, bounce, snap, sway, tailHz, tailDeg, earDeg, breathMs, lookEvery, blinkEvery } = soul;
  const body = clip?.body ?? null, faceAt = clip?.faceAt ?? null, faces = clip?.faces ?? null;

  const busy = clip !== null || q[P.hop] > 0 || q[P.shake] > 0;
  useGuardedFrameCallback((info) => {
    'worklet';
    const s = sim.value, out = next.value, now = pose.value, off = gap.value, l = lean.value;
    if (resetStarted.value) { resetStarted.value = 0; s[S.started] = 0; }
    const dt = Math.min(0.05, Math.max(0.001, (info.timeSincePreviousFrame ?? 16.7) / 1000)) * timeScale;
    s[S.time] += dt * tempo;
    const t = s[S.time];

    /* the clip clock */
    let u = -1, cut = false, kicked = false;
    if (body) {
      if (s[S.clipToken] !== clipToken) { s[S.clipToken] = clipToken; s[S.clipTime] = 0; s[S.faceIx] = 0; s[S.vfxIx] = -1; cut = true; kicked = true; }
      else s[S.clipTime] += dt * 1000;
      const dur = body.durationMs;
      if (body.loop) { u = (s[S.clipTime] % dur) / dur; if (s[S.clipTime] >= dur) { s[S.clipTime] -= dur; s[S.vfxIx] = -1; } }
      else if (s[S.clipTime] < dur) u = s[S.clipTime] / dur;
      else if (s[S.clipTime] < dur + 1e6) { s[S.clipTime] = 2e6 + dur; cut = true; }
    } else if (s[S.clipToken] !== -1) { s[S.clipToken] = -1; if (s[S.clipTime] < 1e6) cut = true; }
    const playing = u >= 0;

    /* lean into the emotion */
    const a = 1 - Math.exp(-dt * 11);
    for (let i = 0; i < q.length; i++) l[i] += (q[i] - l[i]) * a;
    layPosture(out, l, set, playing ? 0 : 1);

    /* alive: breath, sway, a hop to the beat */
    const quiet = playing ? 0.3 : 1;
    const br = Math.sin((t * 6.2832 * 1000 * l[13]) / breathMs), amp = 0.017 * quiet * (0.8 + 0.2 * l[13]);
    out[BONE.torso + 4] *= 1 + br * amp; out[BONE.torso + 3] *= 1 - br * amp * 0.55;
    out[BONE.head + 1] -= br * amp * 24;
    out[BONE.armL + 2] += br * 1.7 * quiet; out[BONE.armR + 2] -= br * 1.7 * quiet;
    const sw = (Math.sin(t * 0.83) + 0.55 * Math.sin(t * 1.37 + 1.3)) * sway * quiet;
    out[BONE.root + 2] += sw; out[BONE.root] += sw * 0.16;
    if (l[9] > 0.05 && !playing) {
      s[S.hopT] += dt * l[10] * tempo;
      const h = Math.abs(Math.sin(s[S.hopT] * 3.1416)), side = Math.sin(s[S.hopT] * 3.1416);
      const land = Math.max(0, 1 - h * 3.2);
      out[BONE.root + 1] -= l[9] * h * bounce; out[BONE.root + 2] += side * l[9] * 0.6;
      out[BONE.root + 4] *= 1 + (h * 0.05 - land * 0.09) * bounce; out[BONE.root + 3] *= 1 - (h * 0.035 - land * 0.075) * bounce;
      out[BONE.armL + 2] += side * l[14]; out[BONE.armR + 2] += side * l[14];
      out[BONE.footL + 2] += h * 7; out[BONE.footR + 2] -= h * 7;
    } else if (l[14] > 0.5 && !playing) { const w = Math.sin(t * 5.2) * l[14]; out[BONE.armL + 2] += w; out[BONE.armR + 2] += w; }
    if (l[11] > 0.02 && !playing) { out[BONE.root] += Math.sin(t * 61) * l[11]; out[BONE.head + 2] += Math.sin(t * 47) * l[11] * 2.2; }

    /* curious: look somewhere, let the head follow the eyes */
    s[S.lookNext] -= dt;
    if (s[S.lookNext] <= 0) {
      const away = roll(s) > 0.42;
      s[S.lookX] = away ? (roll(s) * 2 - 1) * 0.95 : 0; s[S.lookY] = away ? (roll(s) - 0.55) * 0.8 : 0;
      s[S.lookNext] = lookEvery * (0.4 + roll(s) * 1.2);
      if (roll(s) > 0.72 && s[S.blinkT] < 0) s[S.blinkT] = 0;
    }
    const gx = stepSpring(s, S.gx, S.gx + 1, playing ? 0 : s[S.lookX], 900, 54, dt, -1.2, 1.2);
    const gy = stepSpring(s, S.gy, S.gy + 1, playing ? 0 : s[S.lookY], 900, 54, dt, -1.2, 1.2);
    const turnTo = stepSpring(s, S.fxX, S.fxX + 1, playing ? 0 : s[S.lookX], 70 * tempo, 13, dt, -1.4, 1.4);
    out[FACE.gazeX] = clamp(out[FACE.gazeX] + gx, -1.25, 1.25); out[FACE.gazeY] = clamp(out[FACE.gazeY] + gy, -1.1, 1.1);
    out[FACE.x] += turnTo * 2.5; out[FACE.y] += gy * 0.7;
    out[BONE.head + 2] += turnTo * 2.6 - sw * 0.7;
    out[FACE.pupil] = pupil;

    /* the performance on top */
    if (playing && body) {
      addClip(out, body, u, bounce, tmp.value);
      for (let i = body.vfxTimes.length - 1; i > s[S.vfxIx]; i--) {
        if (u >= body.vfxTimes[i]) { triggerWorkletVfx(vfx.value, body.vfxKinds[i], body.vfxSides[i], body.vfxKinds[i] === 1 ? 0.48 : 0.72); s[S.vfxIx] = i; break; }
      }
      if (faceAt && faces) {
        let ix = 0;
        for (let i = 0; i < faceAt.length; i++) if (u >= faceAt[i]) ix = i;
        if (ix !== s[S.faceIx]) { s[S.faceIx] = ix; runOnJS(onFace)(faces[ix]); }
      }
    }

    /* blink; a change of face hides behind one */
    if (s[S.prevEmotion] !== emotionIx) { if (s[S.prevEmotion] >= 0 && blinks) s[S.blinkT] = 0.034; s[S.prevEmotion] = emotionIx; }
    if (blinks) {
      s[S.blinkNext] -= dt;
      if (s[S.blinkNext] <= 0) { s[S.blinkT] = 0; s[S.blinkNext] = roll(s) > 0.8 ? 0.24 : blinkEvery * (0.5 + roll(s)); }
    }
    if (s[S.blinkT] >= 0) {
      const b = evalBlinkCurve(s[S.blinkT]);
      s[S.blinkT] += dt / timeScale;
      if (s[S.blinkT] > 0.2) s[S.blinkT] = -1;
      if (b > out[FACE.blinkL]) { out[FACE.blinkL] = b; out[FACE.blinkR] = b; }
    }
    finishPose(out, set);

    /* carry the old pose into the new one, so nothing ever snaps */
    if (cut) { for (let i = 0; i < POSE_LEN; i++) off[i] = now[i] - out[i]; off[FACE.turn] = 0; if (Math.abs(off[BONE.root + 3]) > 0.4) off[BONE.root + 3] = 0; s[S.blend] = 1; }
    if (s[S.blend] > 0.002) {
      s[S.blend] *= Math.exp(-dt * (playing ? 38 : 13));
      for (let i = 0; i < POSE_LEN; i++) out[i] += off[i] * s[S.blend];
    }

    /* loose parts trail behind what carries them */
    const headA = out[BONE.root + 2] + out[BONE.torso + 2] + out[BONE.head + 2], y = out[BONE.root + 1] + out[BONE.head + 1], x = out[BONE.root];
    const first0 = s[S.started] === 0;
    if (first0) { s[S.started] = 1; s[S.prevHead] = headA; s[S.prevY] = y; s[S.prevX] = x; }
    const vA = clamp((headA - s[S.prevHead]) / dt, -420, 420), vY = clamp((y - s[S.prevY]) / dt, -170, 170), vX = clamp((x - s[S.prevX]) / dt, -260, 260);
    s[S.prevHead] = headA; s[S.prevY] = y; s[S.prevX] = x;
    const k = 210 * snap, c = 11.5 * Math.sqrt(snap);

    s[S.earNext] -= dt;
    if (s[S.earNext] <= 0) { s[S.earNext] = 1.6 + roll(s) * 5; if (roll(s) > 0.5) s[S.earL + 1] += 190 * (roll(s) > 0.5 ? 1 : -1); else s[S.earR + 1] += 190 * (roll(s) > 0.5 ? 1 : -1); }
    const earLag = clamp(-vA * 0.075 - vX * 0.07, -26, 26), earLift = clamp(vY * 0.17, -24, 24);
    out[BONE.earL + 2] += stepSpring(s, S.earL, S.earL + 1, earLag - earLift, k, c, dt, -46, 46) + Math.sin(t * 1.9) * earDeg * 0.3;
    out[BONE.earR + 2] += stepSpring(s, S.earR, S.earR + 1, earLag + earLift, k, c, dt, -46, 46) - Math.sin(t * 1.9 + 0.6) * earDeg * 0.3;

    const wag = Math.sin(t * 6.2832 * tailHz) + 0.3 * Math.sin(t * 6.2832 * tailHz * 0.43 + 1);
    const tailLag = clamp(-vX * 0.12 - vA * 0.05 + vY * 0.12, -34, 34);
    out[BONE.tail + 2] += stepSpring(s, S.tail, S.tail + 1, wag * tailDeg * l[12] + tailLag, k * 0.75, c, dt, -60, 60);

    /* arms overshoot what they are told, a little */
    if (first0) { s[S.armL] = out[BONE.armL + 2]; s[S.armR] = out[BONE.armR + 2]; }
    out[BONE.armL + 2] = stepSpring(s, S.armL, S.armL + 1, out[BONE.armL + 2] + clamp(-vY * 0.1, -14, 14), 1500, 46, dt, -205, 205);
    out[BONE.armR + 2] = stepSpring(s, S.armR, S.armR + 1, out[BONE.armR + 2] + clamp(vY * 0.1, -14, 14), 1500, 46, dt, -225, 205);

    out[BONE.hat + 2] += stepSpring(s, S.hatR, S.hatR + 1, clamp(-vA * 0.05 - vX * 0.05, -16, 16), 190, 11, dt, -24, 24);
    out[BONE.hat + 1] += stepSpring(s, S.hatY, S.hatY + 1, clamp(-vY * 0.045, -7, 0.6), 240, 13, dt, -9, 0.8);
    out[BONE.cape + 2] += stepSpring(s, S.cape, S.cape + 1, clamp(-vX * 0.09 - vA * 0.04, -18, 18), 120, 8, dt, -26, 26) + Math.sin(t * 1.3) * 1.2;
    out[BONE.cape + 4] *= 1 - clamp(vY * 0.0012, -0.12, 0.1);
    out[BONE.neck + 2] += stepSpring(s, S.neck, S.neck + 1, clamp(-vX * 0.05 - vA * 0.03, -9, 9), 160, 10, dt, -12, 12);

    /* living items answer a beat after the hero moves */
    if (kicked) s[S.kick] = -0.1; else s[S.kick] = Math.min(99, s[S.kick] + dt);
    out[ITEM.time] = t; out[ITEM.kick] = s[S.kick];
    out[ITEM.glad] = now[ITEM.glad] + (glad - now[ITEM.glad]) * (1 - Math.exp(-dt * 5));

    for (let i = 0; i < POSE_LEN; i++) now[i] = out[i];
    faceBuf.value[FACE_BUF.fxPhase] = (faceBuf.value[FACE_BUF.fxPhase] + dt * 4.4) % 6.2832;
    tick.value += 1;
    const v = vfx.value;
    if (stepVfxChannel(v, 0, dt, 0.48) || stepVfxChannel(v, 6, dt, 0.68)) vfxTick.value += 1;
  }, running, 'PaperHero', busy ? undefined : compact ? 15 : 20);

  /* A still puppet (reduced motion, paused) takes the pose of its emotion at once. */
  const setKey = `${emotion}|${set.facing}|${set.hasProp}|${set.gazeX}|${set.gazeY}`;
  const wasRunning = useRef(running);
  useEffect(() => {
    if (!running) { pose.value = stillPose(emotion, set); tick.value += 1; }
    else if (!wasRunning.current) resetStarted.value = 1;
    wasRunning.current = running;
  }, [running, setKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return { pose, tick, vfx, vfxTick, faceBuf };
}
