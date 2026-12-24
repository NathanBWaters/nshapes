/* -------------------------------------------------------------------------- */
/* Zero-Allocation 20-Float UI-Thread Face Animation Buffer                   */
/* -------------------------------------------------------------------------- */

export const FACE_BUF = {
  faceTx: 0, faceTy: 1, faceScaleX: 2, faceScaleY: 3,
  blinkL: 4, blinkR: 5,
  gazeX: 6, gazeY: 7, pupilScale: 8,
  catchTx: 9, catchTy: 10,
  browLTy: 11, browLRot: 12, browRTy: 13, browRRot: 14,
  mouthOpen: 15, mouthWidth: 16, mouthJitter: 17,
  cheekLift: 18, fxPhase: 19,
} as const;

export const FACE_BUF_LEN = 20;

export function makeNeutralFaceBuffer(): number[] {
  return [0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
}
