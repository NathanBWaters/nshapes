import type { ViewStyle } from 'react-native';

/**
 * The puppet's pose is one flat number buffer, so the frame worklet writes it without allocating.
 * Each bone is five slots: tx, ty (rig units), rotation (degrees), scaleX, scaleY.
 */
export const BONE = {
  root: 0, torso: 5, head: 10, armL: 15, armR: 20, footL: 25, footR: 30, tail: 35,
  earL: 40, earR: 45, hat: 50, cape: 55, neck: 60, prop: 65,
} as const;
export type BoneKey = keyof typeof BONE;
export const BONE_LEN = 70;

export const FACE = {
  x: 70, y: 71, sx: 72, blinkL: 73, blinkR: 74, gazeX: 75, gazeY: 76, pupil: 77,
  browL: 78, browLRot: 79, browR: 80, browRRot: 81, open: 82, wide: 83, cheek: 84, peek: 85,
  /** Quarter turns of the whole card: 1 is edge on, 2 shows the back. */
  turn: 86,
} as const;
/** What living items need to know: the time, seconds since the hero last did something, good spirits 0..1. */
export const ITEM = { time: 87, kick: 88, glad: 89 } as const;
export const POSE_LEN = 90;

export function makePose(): number[] {
  const p = new Array<number>(POSE_LEN).fill(0);
  for (let b = 0; b < BONE_LEN; b += 5) { p[b + 3] = 1; p[b + 4] = 1; }
  p[FACE.sx] = 1; p[FACE.pupil] = 1; p[FACE.wide] = 1; p[FACE.cheek] = 1; p[ITEM.kick] = 99;
  return p;
}

/** A bone's transform about its pin. `px`, `py` are the pin's offset from the stage centre, in pixels. */
export function boneTransform(p: readonly number[], b: number, px: number, py: number, unit: number): ViewStyle {
  'worklet';
  return {
    transform: [
      { translateX: p[b] * unit + px }, { translateY: p[b + 1] * unit + py },
      { rotate: `${p[b + 2]}deg` }, { scaleX: p[b + 3] }, { scaleY: p[b + 4] },
      { translateX: -px }, { translateY: -py },
    ],
  };
}

export const clamp = (v: number, lo: number, hi: number): number => {
  'worklet';
  return v < lo ? lo : v > hi ? hi : v;
};
