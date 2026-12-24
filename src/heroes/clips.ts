import type { BonePose, EmoteDef, EmoteEasingName, EmoteKeyframe, FacePoseSpec, RigBoneName, RigEmotionId, RigReactionType, RigVfxKind } from '@/rig/types';

/** [tx, ty, rotation, scaleX, scaleY]; leave off what does not change. */
type V = readonly [number?, number?, number?, number?, number?];

/**
 * One key pose. Arms: the left arm lifts outwards with a positive angle and folds in over the
 * belly with a negative one; the right arm is the mirror image, so `arms: 150` throws both up.
 */
export interface Key {
  root?: V; torso?: V; head?: V; armL?: number | V; armR?: number | V; arms?: number;
  footL?: V; footR?: V; tail?: number; ears?: number; earL?: number; earR?: number; hat?: V;
  /** Head turn, -1..1. */
  yaw?: number;
  /** Quarter turns of the whole paper card. */
  turn?: number;
  face?: FacePoseSpec;
  emo?: RigEmotionId;
  fx?: RigVfxKind; side?: -1 | 0 | 1;
}
type Row = readonly [ms: number, ease: EmoteEasingName, key: Key];

const bone = (v: V): BonePose => ({ tx: v[0] ?? 0, ty: v[1] ?? 0, rot: v[2] ?? 0, scaleX: v[3] ?? 1, scaleY: v[4] ?? 1 });
const turnOf = (v: number | V): BonePose => bone(typeof v === 'number' ? [0, 0, v] : v);

function toKeyframe(t: number, easing: EmoteEasingName, k: Key): EmoteKeyframe {
  const b: Partial<Record<RigBoneName, BonePose>> = {};
  const set = (name: RigBoneName, v: V | number | undefined) => { if (v !== undefined) b[name] = turnOf(v); };
  set('hips', k.root); set('torso', k.torso); set('head', k.head);
  set('armBack', k.armL ?? k.arms); set('armFront', k.armR ?? (k.arms === undefined ? undefined : -k.arms));
  set('legBack', k.footL); set('legFront', k.footR); set('tail', k.tail); set('hatBounce', k.hat);
  set('earBack', k.earL ?? k.ears); set('earFront', k.earR ?? (k.ears === undefined ? undefined : -k.ears));
  return {
    t, easing, bones: b,
    ...(k.emo ? { emotion: k.emo } : {}),
    ...(k.yaw !== undefined || k.turn !== undefined ? { volumetric: { headYaw: k.yaw, bodyYaw: k.turn } } : {}),
    ...(k.face ? { face: k.face } : {}),
    ...(k.fx ? { vfx: { kind: k.fx, side: k.side ?? 0 } } : {}),
  };
}

/** Write a performance in milliseconds. Everything it moved comes home by the end. */
export function act(id: string, ms: number, emotion: RigEmotionId, rows: readonly Row[], homeMs = 260): EmoteDef {
  const frames = rows.map(([at, ease, k]) => toKeyframe(at / ms, ease, k));
  const last = rows[rows.length - 1];
  if (last && last[0] < ms) {
    const used: Partial<Record<RigBoneName, BonePose>> = {};
    const face: FacePoseSpec = {};
    let yaw = false, spun = 0;
    for (const f of frames) {
      for (const name of Object.keys(f.bones ?? {}) as RigBoneName[]) used[name] = bone([]);
      for (const k of Object.keys(f.face ?? {}) as (keyof FacePoseSpec)[]) face[k] = k === 'pupilScale' || k === 'mouthWidth' ? 1 : 0;
      if (f.volumetric?.headYaw !== undefined) yaw = true;
      if (f.volumetric?.bodyYaw !== undefined) spun = f.volumetric.bodyYaw;
    }
    const from = Math.max(last[0], ms - homeMs);
    if (from > last[0]) frames.push({ t: from / ms, easing: 'linear', bones: frames[frames.length - 1].bones });
    frames.push({ t: 1, easing: 'easeInOut', bones: used, face, ...(yaw || spun ? { volumetric: { ...(yaw ? { headYaw: 0 } : {}), ...(spun ? { bodyYaw: Math.round(spun / 4) * 4 } : {}) } } : {}) });
  }
  return { id, name: id, tagline: '', icon: 'delapouite/sparkles', durationMs: ms, loop: false, defaultEmotion: emotion, free: true, keyframes: frames };
}

/* ------------------------------ shared reactions ----------------------------- */

const hop = (h: number, arms = 150): Row[] => [
  [70, 'easeOut', { root: [0, 1.6, 0, 1.1, 0.86], arms: -14, ears: 14, head: [0, 1.4] }],
  [200, 'gravityUp', { root: [0, -h, 3, 0.91, 1.13], arms, ears: -16, head: [0, -1.4, -5], footL: [-0.6, 1.4, 14], footR: [0.6, 1.4, -14], tail: 16 }],
  [300, 'gravityUp', { root: [0, -h - 1, -2, 1, 1.02], arms: arms - 8, head: [0, -0.6, 4] }],
  [430, 'gravityDown', { root: [0, 0, 0, 0.95, 1.06], arms: arms - 26, footL: [0, 0, 0], footR: [0, 0, 0], fx: 'dust_puff' }],
  [480, 'easeOut', { root: [0, 1.2, 0, 1.16, 0.82], arms: 60, ears: 18, head: [0, 2, 2], tail: -8 }],
];

export const REACTION_CLIPS: Readonly<Record<RigReactionType, EmoteDef>> = {
  joy: act('joy', 940, 'ecstatic_joy', [
    ...hop(12), [600, 'overshootPop', { root: [0, -1.4, 0, 0.97, 1.05], arms: 34, ears: -8, head: [0, -0.8, -2] }], [740, 'easeInOut', { root: [0, 0, 0, 1.02, 0.98], arms: 12, ears: 0, head: [] }],
  ]),
  ecstatic: act('ecstatic', 1200, 'ecstatic_joy', [
    [48, 'easeOut', { root: [0, 2, 0, 1.14, 0.8], arms: -20, ears: 18, turn: 0 }],
    [180, 'gravityUp', { root: [0, -14, 0, 0.9, 1.16], arms: 155, ears: -18, turn: 1.6, footL: [0, 1.6, 16], footR: [0, 1.6, -16], fx: 'sparkle_burst' }],
    [330, 'gravityUp', { root: [0, -16, 0, 1, 1.02], turn: 3.2, tail: 20 }],
    [470, 'gravityDown', { root: [0, 0, 0, 0.94, 1.07], turn: 4, arms: 120, footL: [], footR: [], fx: 'dust_puff' }],
    [520, 'easeOut', { root: [0, 1.4, 0, 1.18, 0.8], arms: 48, ears: 20, head: [0, 2] }],
    [660, 'gravityUp', { root: [0, -7, 5, 0.95, 1.08], arms: 150, ears: -14, head: [0, -1, -6] }],
    [800, 'gravityDown', { root: [0, 0, 0, 1.1, 0.88], arms: 70, ears: 12, head: [0, 1.4] }],
    [920, 'overshootPop', { root: [0, -0.6, 0, 0.98, 1.03], arms: 20, ears: 0, head: [] }],
  ]),
  dizzy_joy: act('dizzy_joy', 1250, 'ecstatic_joy', [
    [80, 'easeOut', { root: [0, 2, -4, 1.12, 0.84], arms: 70, turn: 0 }],
    [560, 'easeInOut', { root: [0, -5, 4, 0.94, 1.08], arms: 96, turn: 8, ears: -16, fx: 'heart_pop' }],
    [640, 'easeOut', { root: [0, 1, -6, 1.1, 0.9], arms: 40, head: [0, 1, 9], emo: 'dizzy_ko', ears: 12 }],
    [780, 'easeInOut', { root: [-2, 0, 7, 1, 1], head: [0, 0, -10], arms: 56 }],
    [920, 'easeInOut', { root: [1.6, 0, -5, 1, 1], head: [0, 0, 8], arms: 30, emo: 'silly_blep' }],
    [1040, 'easeInOut', { root: [0, 0, 1], head: [0, 0, -2], arms: 8, ears: 0 }],
  ]),
  pain: act('pain', 680, 'pain_wince', [
    [16, 'snapOut', { root: [-6.5, 0.6, -13, 1.1, 0.86], head: [-1, 1, -13], arms: 58, ears: 24, yaw: -0.4, footR: [0, -1.6, -18] }],
    [48, 'linear', { root: [-5.4, 0.6, -12, 1.1, 0.86] }], [64, 'linear', { root: [-7, 0.6, -13.5, 1.1, 0.86] }],
    [80, 'linear', { root: [-5.9, 0.6, -12, 1.1, 0.86] }], [112, 'linear', { root: [-6.6, 0.6, -12.6, 1.09, 0.87], arms: 64 }],
    [250, 'easeOut', { root: [-1.4, -1, 4, 0.96, 1.05], head: [0, -0.4, 7], arms: 24, ears: -6, yaw: 0.1, footR: [] }],
    [380, 'easeInOut', { root: [0.8, 0, -2, 1.01, 0.99], head: [0, 0, -4], arms: 6, ears: 5, yaw: -0.12 }],
    [500, 'easeInOut', { root: [0, 0, 0.6], head: [0, 0, 1.6], arms: 0, ears: 0, yaw: 0 }],
  ]),
  relief: act('relief', 950, 'phew_relief', [
    [140, 'easeOut', { root: [0, -0.8, 0, 0.97, 1.05], head: [0, -1, -4], armR: 150, armL: 0, ears: -8 }],
    [280, 'easeInOut', { armR: 168, head: [0, -1, 5] }], [420, 'easeInOut', { armR: 138, head: [0, 0, 9], fx: 'sweat_launch', side: 1 }],
    [620, 'easeOut', { root: [0, 1, 0, 1.07, 0.92], head: [0, 2, 4], armR: 30, ears: 12 }],
    [780, 'easeInOut', { root: [0, 0.4, 0, 1.03, 0.97], armR: 6, ears: 5 }],
  ]),
  heal: act('heal', 950, 'heal_bliss', [
    [120, 'easeOut', { root: [0, 1, 0, 1.05, 0.93], armL: -72, armR: 72, head: [0, 1.4, 0], ears: 8 }],
    [420, 'arcHold', { root: [0, -3.4, 0, 0.95, 1.09], armL: -96, armR: 96, head: [0, -1.6, -6], ears: -12, fx: 'heart_pop' }],
    [640, 'easeInOut', { root: [0, -2.6, 2, 0.97, 1.06], head: [0, -1, 6], ears: -8 }],
    [790, 'gravityDown', { root: [0, 0.4, 0, 1.05, 0.94], armL: -30, armR: 30, head: [], ears: 4 }],
  ]),
  powerup: act('powerup', 1050, 'powerup_hype', [
    [110, 'easeOut', { root: [0, 2.4, 0, 1.13, 0.8], armL: -78, armR: 78, head: [0, 2.6], ears: 18, emo: 'focused' }],
    [150, 'linear', { root: [0.6, 2.4, 0, 1.14, 0.79] }], [180, 'linear', { root: [-0.6, 2.4, 0, 1.14, 0.79] }], [210, 'linear', { root: [0.5, 2.4, 0, 1.15, 0.78] }],
    [300, 'overshootPop', { root: [0, -9, 0, 0.88, 1.2], arms: 118, head: [0, -2.4], ears: -22, emo: 'powerup_hype', footL: [-1.4, 0.8, 18], footR: [1.4, 0.8, -18], fx: 'sparkle_burst' }],
    [560, 'easeInOut', { root: [0, -8, 0, 0.94, 1.1], arms: 128 }],
    [680, 'gravityDown', { root: [0, 1.2, 0, 1.17, 0.81], arms: 84, head: [0, 1.6], ears: 16, footL: [], footR: [], fx: 'dust_puff' }],
    [820, 'overshootPop', { root: [0, -0.4, 0, 0.98, 1.04], arms: 22, head: [], ears: -4 }],
  ]),
  hint: act('hint', 800, 'aha_hint', [
    [64, 'easeOut', { root: [0, 1, 0, 1.05, 0.93], ears: 10 }],
    [170, 'overshootPop', { root: [0, -4.4, 3, 0.94, 1.09], armR: -168, armL: 10, head: [0, -1.4, 9], ears: -20, fx: 'sparkle_burst', side: 1 }],
    [260, 'gravityDown', { root: [0, 0, 2, 1.04, 0.96] }], [480, 'easeInOut', { root: [0, 0, 2], armR: -160, head: [0, -0.6, 11], ears: -14 }],
  ]),
  pet: act('pet', 750, 'pet_blush', [
    [80, 'easeOut', { root: [0, 0.8, 0, 1.09, 0.88], head: [0, 2.6, 5], ears: 20, tail: 10 }],
    [200, 'easeInOut', { root: [0.8, 0.6, 3, 1.07, 0.91], head: [1.4, 2.2, 12], ears: 16, tail: -12, fx: 'heart_pop' }],
    [330, 'easeInOut', { root: [-0.8, 0.6, -3, 1.07, 0.91], head: [-1.4, 2.2, -8], tail: 14 }],
    [450, 'easeInOut', { root: [0.4, 0.2, 2, 1.03, 0.97], head: [0.8, 1, 8], ears: 4, tail: -8 }],
    [570, 'overshootPop', { root: [0, -0.8, 0, 0.98, 1.03], head: [0, -0.4, 2], ears: -6, tail: 4 }],
  ]),
  entrance: act('entrance', 900, 'confident', [
    [0, 'linear', { root: [0, -34, -6, 0.88, 1.18], arms: 150, ears: -20 }],
    [130, 'gravityDown', { root: [0, 0, 0, 0.92, 1.12], arms: 160 }],
    [176, 'easeOut', { root: [0, 1.6, 0, 1.24, 0.72], arms: 72, ears: 26, head: [0, 3.4], fx: 'dust_puff' }],
    [300, 'overshootPop', { root: [0, -2.4, 0, 0.94, 1.09], arms: 20, ears: -10, head: [0, -1] }],
    [430, 'easeInOut', { root: [0, 0, 2, 1.02, 0.98], armL: 0, armR: -140, ears: 0, head: [0, 0, 6] }],
    [530, 'easeInOut', { armR: -166 }], [630, 'easeInOut', { armR: -136 }], [720, 'easeInOut', { armR: -160 }],
  ], 160),
  throw: act('throw', 880, 'attack_fierce', [
    [32, 'easeOut', { root: [-4, 0.8, -12, 1.07, 0.9], armR: -196, armL: 34, head: [0, 0, 6], ears: 14 }],
    [64, 'snapOut', { root: [8.5, -1.6, 15, 0.95, 1.08], armR: -66, armL: 70, head: [1.2, 0, -7], ears: -22, yaw: 0.34, footL: [-2, -1.4, 22], tail: -22, fx: 'smear_slash', side: 1 }],
    [170, 'linear', { root: [8, -1, 14, 0.96, 1.06], armR: -58 }],
    [330, 'easeInOut', { root: [-1.6, 0.4, -4, 1.04, 0.96], armR: -10, armL: 12, head: [0, 0, 3], ears: 8, yaw: 0, footL: [], tail: 10 }],
    [470, 'easeInOut', { root: [0.4, 0, 1], armR: -4, armL: 2, head: [0, 0, -1], ears: 0, tail: 0 }],
  ]),
  mistake: act('mistake', 920, 'mistake_oops', [
    [70, 'snapOut', { root: [-1.6, -2.4, -4, 0.95, 1.07], armL: 60, armR: -60, ears: -16, head: [0, -1, -4] }],
    [200, 'easeOut', { root: [0, 0.8, 0, 1.06, 0.93], armL: -150, armR: 150, ears: 20, head: [0, 1.6, 0], yaw: -0.3, fx: 'sweat_launch', side: 1 }],
    [330, 'easeInOut', { yaw: 0.34, head: [0, 1.6, 5] }], [450, 'easeInOut', { yaw: -0.3, head: [0, 1.6, -4] }], [570, 'easeInOut', { yaw: 0.16, head: [0, 1.2, 3] }],
    [700, 'easeInOut', { yaw: 0, armL: -60, armR: 60, ears: 8, root: [0, 0.3, 0, 1.02, 0.98] }],
  ]),
  parry: act('parry', 950, 'counter_parry', [
    [48, 'snapOut', { root: [4, -1, 10, 0.94, 1.09], armR: -108, armL: -60, head: [0, 0, -6], ears: -18, yaw: 0.3, fx: 'parry_flash', side: 1 }],
    [150, 'linear', { root: [4.4, -1, 11, 0.95, 1.08], armR: -100 }],
    [330, 'easeOut', { root: [-1, 0.4, -4, 1.05, 0.95], armR: -150, armL: 20, head: [0, 0, 5], yaw: 0 }],
    [560, 'easeInOut', { root: [0, 0, 1], armR: -132, head: [0, 0, 8], ears: -6 }],
  ]),
  perfect_parry: act('perfect_parry', 1150, 'counter_parry', [
    [48, 'snapOut', { root: [5, -2, 12, 0.92, 1.12], armR: -112, armL: -70, ears: -22, yaw: 0.35, turn: 0, fx: 'parry_flash', side: 1 }],
    [190, 'linear', { root: [5.4, -2, 13, 0.93, 1.1] }],
    [430, 'easeInOut', { root: [0, -9, 0, 0.94, 1.08], turn: 4, arms: 120, yaw: 0, fx: 'sparkle_burst' }],
    [560, 'gravityDown', { root: [0, 1.4, 0, 1.17, 0.82], arms: 60, ears: 18, head: [0, 2] }],
    [700, 'overshootPop', { root: [0, -0.6, -3, 0.98, 1.04], armR: -146, armL: -34, ears: -8, head: [0, -0.6, 8] }],
    [900, 'easeInOut', { root: [0, 0, -2], armR: -140 }],
  ]),
  block: act('block', 820, 'shield_block', [
    [40, 'snapOut', { root: [-1, 1.6, -3, 1.12, 0.84], armL: -104, armR: 104, head: [0, 3.4, 0], ears: 24 }],
    [110, 'snapOut', { root: [-5, 1.8, -7, 1.13, 0.82], head: [0, 3.8, -3], fx: 'dust_puff', side: 1 }],
    [340, 'easeOut', { root: [-4, 1.4, -5, 1.1, 0.87] }],
    [520, 'easeInOut', { root: [0, -0.4, 1, 0.98, 1.03], armL: -20, armR: 20, head: [0, -0.4], ears: -6 }],
  ]),
  confident: act('confident', 900, 'confident', [
    [150, 'overshootPop', { root: [0, -1.4, -3, 0.98, 1.06], armL: 26, armR: -122, head: [0, -1.2, 8], ears: -10 }],
    [420, 'easeInOut', { armR: -112, head: [0, -0.6, 4] }], [560, 'easeInOut', { armR: -126, head: [0, -1.2, 9] }],
  ]),
  cool: act('cool', 950, 'cool_shades', [
    [180, 'easeOut', { root: [-1.6, 0, -7, 1, 1], armR: -92, armL: 12, head: [0, 0, 10], yaw: 0.2 }],
    [420, 'easeInOut', { root: [-1.6, 0, -8], armR: -98, face: { blink: 0 } }], [560, 'easeInOut', { armR: -86, head: [0, 0.6, 13] }], [680, 'easeInOut', { armR: -94, head: [0, 0, 10] }],
  ]),
  silly: act('silly', 950, 'silly_blep', [
    [130, 'easeOut', { root: [-1, 0, -8], head: [0, 0, -13], arms: 74, ears: 14 }], [270, 'easeInOut', { root: [1, -1.4, 8], head: [0, 0, 14], arms: 96, ears: -14 }],
    [410, 'easeInOut', { root: [-1, 0, -8], head: [0, 0, -13], arms: 74, ears: 14 }], [550, 'easeInOut', { root: [1, -1.4, 7], head: [0, 0, 12], arms: 90, ears: -10 }],
    [690, 'easeInOut', { root: [0, 0, 0], head: [0, 0, 2], arms: 16, ears: 0 }],
  ]),
};
