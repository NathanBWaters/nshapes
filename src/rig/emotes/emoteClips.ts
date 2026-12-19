import { indexById } from '../shapeDsl';
import type { BonePose, EmoteDef, EmoteKeyframe, FacePoseSpec, RigBoneName, VolumetricPose } from '../types';

/** Compact typed keyframe & bone-pose builders for the 8 free cross-character emotes. */
const rot = (deg: number): BonePose => ({ rot: deg });
const pose = (tx: number, ty: number, r: number, scaleX?: number, scaleY?: number): BonePose =>
  scaleX !== undefined && scaleY !== undefined ? { tx, ty, rot: r, scaleX, scaleY } : { tx, ty, rot: r };
const ZERO_LEG: BonePose = { tx: 0, ty: 0, rot: 0 };
const vol = (bodyYaw: number, headYaw: number, headPitch: number): VolumetricPose => ({ bodyYaw, headYaw, headPitch });

type KfMeta = Omit<EmoteKeyframe, 't' | 'bones' | 'volumetric' | 'face'>;
const kf = (
  t: number,
  meta: KfMeta,
  bones?: Partial<Record<RigBoneName, BonePose>>,
  extra?: { volumetric?: VolumetricPose; face?: FacePoseSpec }
): EmoteKeyframe => ({
  t,
  ...meta,
  ...(bones && Object.keys(bones).length > 0 ? { bones } : {}),
  ...(extra?.volumetric ? { volumetric: extra.volumetric } : {}),
  ...(extra?.face ? { face: extra.face } : {}),
});

export const EMOTES: readonly EmoteDef[] = [
  /* 1. VICTORY BOOGIE (2200ms, loop) */
  {
    id: 'victory_boogie', name: 'Victory Boogie', icon: 'delapouite/party-popper', free: true,
    tagline: "Joyful airborne celebratory hops, two-arm cheer pumps & golden sparkles!", durationMs: 2200, loop: true, defaultEmotion: 'ecstatic_joy',
    keyframes: [
      kf(0, { emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0.9, 2, 1.06, 0.94), torso: rot(2.4), head: rot(-2.4),
        armBack: pose(-0.2, 0.2, 14, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0.2, 0.2, -10, 1, 1), forearmFront: { rot: 8, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: { ty: 0.4, rot: 14 }, prop: rot(0),
      }, {
        volumetric: vol(0.06, 0.06, 0.05),
        face: { blink: 0, gazeX: 0.12, gazeY: 0, pupilScale: 1.14, browLTy: -1.2, browLRot: -4, browRTy: -1.2, browRRot: 4, mouthOpen: 0.68, mouthWidth: 1.18, cheekLift: 1.25, eyewearPeek: 0 },
      }),
      kf(0.09, { easing: 'gravityUp', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'clap', pinFootL: false, pinFootR: false }, {
        hips: pose(0.5, -1.1, 3.8, 0.99, 1.01), torso: rot(5), head: rot(-4.8),
        armBack: pose(-0.7, -0.6, 74, 1, 1.06), forearmBack: { rot: 92, scaleX: 1, scaleY: 1.05 }, armFront: pose(0.2, 0.2, -12, 1, 1), forearmFront: { rot: 10, scaleX: 1, scaleY: 1 },
        legBack: pose(-0.6, 0.2, 5), legFront: pose(0.8, 0.1, -7), tail: pose(0.1, 0.5, 18), prop: rot(4),
      }, { volumetric: vol(0.14, 0.15, -0.02), face: { mouthOpen: 0.77, mouthWidth: 1.21, cheekLift: 1.35 } }),
      kf(0.19, { easing: 'easeOut', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'clap', pinFootL: false, pinFootR: false, vfx: { kind: 'sparkle_burst', side: -1 } }, {
        hips: pose(1, -2.9, 5.2, 0.95, 1.05), torso: rot(7.2), head: rot(-7),
        armBack: pose(-0.9, -1.1, 96, 1, 1.08), forearmBack: { rot: 116, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.2, 0.2, -12, 1, 1), forearmFront: { rot: 12, scaleX: 1, scaleY: 1 },
        legBack: pose(-1.2, 0.4, 10), legFront: pose(1.6, 0.2, -14), tail: pose(0.2, 0.6, 22), prop: rot(8),
      }, {
        volumetric: vol(0.2, 0.22, -0.09),
        face: { blink: 0, gazeX: 0.22, gazeY: -0.08, pupilScale: 1.18, browLTy: -1.5, browLRot: -5, browRTy: -1.8, browRRot: 6, mouthOpen: 0.86, mouthWidth: 1.24, cheekLift: 1.44 },
      }),
      kf(0.34, { easing: 'gravityDown', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'clap', pinFootL: false, pinFootR: false }, {
        hips: pose(0.4, -1.2, 2, 0.99, 1.01), torso: rot(2.8), head: rot(-3.4),
        armBack: pose(-0.5, -0.3, 56, 1, 1.04), forearmBack: { rot: 46, scaleX: 1, scaleY: 1.03 }, armFront: pose(0.2, 0.2, -12, 1, 1), forearmFront: { rot: 10, scaleX: 1, scaleY: 1 },
        legBack: pose(-0.6, 0.1, 4), legFront: pose(0.6, 0.1, -4), tail: pose(0, 0.3, 6), prop: rot(3),
      }, { volumetric: vol(0.08, 0.1, 0.02), face: { mouthOpen: 0.78, mouthWidth: 1.2, cheekLift: 1.38 } }),
      kf(0.47, { easing: 'gravityDown', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true, vfx: { kind: 'dust_puff', side: 0 } }, {
        hips: pose(0, 0.95, -2.2, 1.06, 0.94), torso: rot(-2.8), head: rot(2.6),
        armBack: pose(-0.2, 0.2, 12, 1, 1), forearmBack: { rot: -10, scaleX: 1, scaleY: 1 }, armFront: pose(0.2, 0.2, -18, 1, 1), forearmFront: { rot: 4, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: pose(0, 0.2, 8), prop: rot(0),
      }, { volumetric: vol(-0.08, -0.08, 0.05), face: { mouthOpen: 0.68, mouthWidth: 1.18, cheekLift: 1.3 } }),
      kf(0.52, { easing: 'gravityUp', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(-0.3, -0.5, -3, 1, 1), torso: rot(-3.8), head: rot(3.6),
        armBack: pose(-0.2, 0.2, 10, 1, 1), forearmBack: { rot: -10, scaleX: 1, scaleY: 1 }, armFront: pose(0.8, -1.1, -96, 1, 1.06), forearmFront: { rot: -112, scaleX: 1, scaleY: 1.04 },
        legBack: pose(-0.4, 0.1, 4), legFront: pose(0.4, 0.1, -3), tail: pose(0, 0.4, 16), prop: rot(-2),
      }, { volumetric: vol(-0.11, -0.12, 0), face: { mouthOpen: 0.74, mouthWidth: 1.2, cheekLift: 1.34 } }),
      kf(0.57, { easing: 'gravityUp', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(-0.5, -1.2, -3.8, 0.99, 1.01), torso: rot(-5), head: rot(4.8),
        armBack: pose(-0.2, 0.2, 10, 1, 1), forearmBack: { rot: -10, scaleX: 1, scaleY: 1 }, armFront: pose(0.85, -1.3, -108, 1, 1.07), forearmFront: { rot: -126, scaleX: 1, scaleY: 1.05 },
        legBack: pose(-0.8, 0.1, 7), legFront: pose(0.6, 0.2, -5), tail: pose(0, 0.3, 12), prop: rot(-3),
      }, { volumetric: vol(-0.14, -0.15, -0.02), face: { mouthOpen: 0.77, mouthWidth: 1.21, cheekLift: 1.37 } }),
      kf(0.68, { easing: 'easeOut', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'wave', pinFootL: false, pinFootR: false, vfx: { kind: 'sparkle_burst', side: 1 } }, {
        hips: pose(-1, -2.9, -5.2, 0.95, 1.05), torso: rot(-7.2), head: rot(7),
        armBack: pose(-0.2, 0.2, 10, 1, 1), forearmBack: { rot: -12, scaleX: 1, scaleY: 1 }, armFront: pose(0.95, -1.6, -116, 1, 1.09), forearmFront: { rot: -136, scaleX: 1, scaleY: 1.07 },
        legBack: pose(-1.6, 0.2, 14), legFront: pose(1.2, 0.4, -10), tail: pose(0, 0.6, 22), prop: rot(-6),
      }, {
        volumetric: vol(-0.2, -0.22, -0.09),
        face: { blink: 0, gazeX: -0.22, gazeY: -0.08, pupilScale: 1.18, browLTy: -1.8, browLRot: -6, browRTy: -1.5, browRRot: 5, mouthOpen: 0.86, mouthWidth: 1.24, cheekLift: 1.44 },
      }),
      kf(0.73, { easing: 'gravityDown', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(-0.8, -2.1, -4, 0.97, 1.03), torso: rot(-5.4), head: rot(5.6),
        armBack: pose(-0.2, 0.2, 10, 1, 1), forearmBack: { rot: -10, scaleX: 1, scaleY: 1 }, armFront: pose(0.85, -1.3, -104, 1, 1.07), forearmFront: { rot: -118, scaleX: 1, scaleY: 1.05 },
        legBack: pose(-1.1, 0.2, 9), legFront: pose(0.9, 0.3, -7), tail: pose(0, 0.5, 20), prop: rot(-4),
      }, { volumetric: vol(-0.15, -0.17, -0.04), face: { mouthOpen: 0.82, mouthWidth: 1.22, cheekLift: 1.4 } }),
      kf(0.79, { easing: 'gravityDown', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: false, pinFootR: false }, {
        hips: pose(-0.4, -1, -2, 0.99, 1.01), torso: rot(-2.6), head: rot(3.4),
        armBack: pose(-0.2, 0.2, 12, 1, 1), forearmBack: { rot: -8, scaleX: 1, scaleY: 1 }, armFront: pose(0.2, 0.1, -18, 1, 1.01), forearmFront: { rot: 4, scaleX: 1, scaleY: 1.01 },
        legBack: pose(-0.6, 0.1, 4), legFront: pose(0.6, 0.1, -4), tail: pose(0, 0.5, 18), prop: rot(-3),
      }, { volumetric: vol(-0.08, -0.1, 0.02), face: { mouthOpen: 0.78, mouthWidth: 1.2, cheekLift: 1.38 } }),
      kf(0.91, { easing: 'easeInOut', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(0.35, -0.35, 1.2, 0.99, 1.01), torso: rot(1.8), head: rot(-2.2),
        armBack: pose(-0.2, 0.15, 20, 1, 1), forearmBack: { rot: -14, scaleX: 1, scaleY: 1 }, armFront: pose(0.2, 0.15, -14, 1, 1), forearmFront: { rot: 12, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: pose(0, 0.3, -10), prop: rot(0),
      }, { volumetric: vol(0.04, 0.05, -0.02), face: { mouthOpen: 0.74, mouthWidth: 1.19, cheekLift: 1.32 } }),
      kf(1, { easing: 'gravityDown', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true, vfx: { kind: 'dust_puff', side: 0 } }, {
        hips: pose(0, 0.9, 2, 1.06, 0.94), torso: rot(2.4), head: rot(-2.4),
        armBack: pose(-0.2, 0.2, 14, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0.2, 0.2, -10, 1, 1), forearmFront: { rot: 8, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: { ty: 0.4, rot: 14 }, prop: rot(0),
      }, {
        volumetric: vol(0.06, 0.06, 0.05),
        face: { blink: 0, gazeX: 0.12, gazeY: 0, pupilScale: 1.14, browLTy: -1.2, browLRot: -4, browRTy: -1.2, browRRot: 4, mouthOpen: 0.68, mouthWidth: 1.18, cheekLift: 1.25, eyewearPeek: 0 },
      }),
    ],
  },
  /* 2. COOL SHADES FLEX (2000ms) */
  {
    id: 'cool_shades_flex', name: 'Cool Shades Flex', icon: 'lorc/spectacles', free: true,
    tagline: "Tip the shades, cock a brow & fire a smooth finger-gun!", durationMs: 2000, loop: false, defaultEmotion: 'cool_shades',
    keyframes: [
      kf(0, { emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, gazeX: 0, gazeY: 0, eyewearPeek: 0 } }),
      kf(0.16, { easing: 'easeOut', emotion: 'cool_shades', pawL: 'fist', pawR: 'point', pinFootL: true, pinFootR: true }, {
        hips: pose(-2.4, 0.4, -5, 1.04, 0.96), torso: rot(-5.5), head: rot(6.5),
        armBack: pose(-0.5, 0.2, 46, 1, 1.02), forearmBack: { rot: -16, scaleX: 1, scaleY: 1 }, armFront: pose(0.6, -1, -76, 1, 1.1), forearmFront: { rot: -138, scaleX: 1, scaleY: 1.08 },
        legBack: pose(-0.4, 0, 0), legFront: pose(0.6, 0, 0),
      }, {
        volumetric: vol(-0.34, -0.38, -0.06),
        face: { blink: 0, gazeX: 0.35, gazeY: -0.08, browLTy: -0.4, browRTy: -2, browRRot: -8, mouthOpen: 0.1, mouthWidth: 1.12, eyewearPeek: 0.9 },
      }),
      kf(0.41, { easing: 'easeInOut', emotion: 'cool_shades', pawL: 'fist', pawR: 'point', pinFootL: true, pinFootR: true, vfx: { kind: 'sparkle_burst', side: 1 } }, {
        hips: pose(-2.6, 0.2, -5.5, 1.03, 0.97), torso: rot(-5.8), head: rot(7),
        armBack: pose(-0.5, 0.2, 48, 1, 1.02), forearmBack: { rot: -18, scaleX: 1, scaleY: 1 }, armFront: pose(0.8, -1.2, -80, 1, 1.12), forearmFront: { rot: -144, scaleX: 1, scaleY: 1.08 },
        legBack: pose(-0.4, 0, 0), legFront: pose(0.6, 0, 0),
      }, {
        volumetric: vol(-0.36, -0.4, -0.08),
        face: { gazeX: 0.4, browRTy: -2.4, browRRot: -10, mouthWidth: 1.16, eyewearPeek: 1 },
      }),
      kf(0.58, { easing: 'easeOut', emotion: 'confident', pawL: 'fist', pawR: 'point', pinFootL: true, pinFootR: true }, {
        hips: pose(2.2, -0.8, 5, 0.98, 1.03), torso: rot(5.5), head: rot(-5.5),
        armBack: pose(-0.5, 0.2, 44, 1, 1.02), forearmBack: { rot: -16, scaleX: 1, scaleY: 1 }, armFront: pose(0.9, -0.8, -68, 1, 1.14), forearmFront: { rot: -116, scaleX: 1, scaleY: 1.1 },
        legBack: ZERO_LEG, legFront: pose(0.4, 0, 0),
      }, {
        volumetric: vol(0.28, 0.24, -0.04),
        face: { gazeX: 0.25, browRTy: -1.8, mouthOpen: 0.25, mouthWidth: 1.18, eyewearPeek: 0.15 },
      }),
      kf(0.81, { easing: 'easeInOut', emotion: 'confident', pawL: 'fist', pawR: 'point', pinFootL: true, pinFootR: true }, {
        hips: pose(1.4, -0.4, 3.2, 0.99, 1.01), torso: rot(3.5), head: rot(-3.5),
        armBack: pose(-0.3, 0.1, 36, 1, 1), forearmBack: { rot: -14, scaleX: 1, scaleY: 1 }, armFront: pose(0.7, -0.6, -62, 1, 1.1), forearmFront: { rot: -112, scaleX: 1, scaleY: 1.08 },
        legBack: ZERO_LEG, legFront: pose(0.3, 0, 0),
      }, { volumetric: vol(0.22, 0.18, 0), face: { gazeX: 0.15, mouthOpen: 0.15, mouthWidth: 1.1, eyewearPeek: 0 } }),
      kf(1, { easing: 'easeInOut', emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, gazeX: 0, gazeY: 0, eyewearPeek: 0 } }),
    ],
  },
  /* 3. HAPPY ZOOMIES SPIN (1800ms) */
  {
    id: 'happy_zoomies_spin', name: 'Happy Zoomies Spin', icon: 'lorc/star-swirl', free: true,
    tagline: "Coil, launch into a joyful 360° airborne spin & mochi landing!", durationMs: 1800, loop: false, defaultEmotion: 'ecstatic_joy',
    keyframes: [
      kf(0, { emotion: 'ecstatic_joy', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(0),
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, mouthOpen: 0.42, mouthWidth: 1.12, cheekLift: 1 } }),
      kf(0.14, { easing: 'easeInOut', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.6, 0.9, -4.5, 1.07, 0.93), torso: rot(-5), head: rot(4.6),
        armBack: pose(-0.4, 0.1, 24, 1, 1.02), forearmBack: { rot: -24, scaleX: 1, scaleY: 1 }, armFront: pose(0.4, 0.1, -20, 1, 1.02), forearmFront: { rot: 22, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(14),
      }, { volumetric: vol(-0.22, -0.26, 0.12), face: { blink: 0, mouthOpen: 0.56, mouthWidth: 1.16, cheekLift: 1.25 } }),
      kf(0.19, { easing: 'gravityUp', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(0.4, -0.9, 2.8, 0.94, 1.07), torso: rot(3.2), head: rot(-2.4),
        armBack: pose(-0.8, -0.5, 80, 1, 1.1), forearmBack: { rot: 102, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.7, -0.2, -64, 1, 1.06), forearmFront: { rot: -92, scaleX: 1, scaleY: 1.04 },
        legBack: pose(-0.6, -0.6, 8), legFront: pose(0.8, -0.8, -10), tail: rot(-6),
      }, { volumetric: vol(0.26, 0.26, -0.04), face: { mouthOpen: 0.72, mouthWidth: 1.2, cheekLift: 1.38 } }),
      kf(0.25, { easing: 'gravityUp', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(1, -5.1, 5, 0.94, 1.06), torso: rot(5), head: rot(-3.6),
        armBack: pose(-0.9, -1, 86, 1, 1.1), forearmBack: { rot: 104, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.85, -0.8, -88, 1, 1.08), forearmFront: { rot: -108, scaleX: 1, scaleY: 1.06 },
        legBack: pose(-2, 0.4, 18), legFront: pose(2.2, 1, -16), tail: rot(-16),
      }, { volumetric: vol(0.78, 0.78, -0.06), face: { mouthOpen: 0.82, mouthWidth: 1.22, cheekLift: 1.45 } }),
      kf(0.32, { easing: 'gravityUp', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(0.5, -9, 4.8, 0.94, 1.06), torso: rot(4.6), head: rot(-3.2),
        armBack: pose(-0.75, -0.7, 82, 1, 1.06), forearmBack: { rot: 98, scaleX: 1, scaleY: 1.05 }, armFront: pose(0.9, -1.3, -104, 1, 1.08), forearmFront: { rot: -124, scaleX: 1, scaleY: 1.06 },
        legBack: pose(-2.6, 0.4, 20), legFront: pose(2.6, 1.2, -16), tail: rot(-18),
      }, { volumetric: vol(1.38, 1.38, -0.05), face: { mouthOpen: 0.85, mouthWidth: 1.22, cheekLift: 1.48 } }),
      kf(0.4, { easing: 'gravityUp', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'wave', pinFootL: false, pinFootR: false, vfx: { kind: 'sparkle_burst', side: 0 } }, {
        hips: pose(0, -10.6, -6.2, 0.94, 1.06), torso: rot(-5.8), head: rot(4.8),
        armBack: pose(-0.75, -0.7, 80, 1, 1.06), forearmBack: { rot: 94, scaleX: 1, scaleY: 1.05 }, armFront: pose(0.95, -1.4, -108, 1, 1.09), forearmFront: { rot: -128, scaleX: 1, scaleY: 1.07 },
        legBack: pose(-2.2, -0.2, 18), legFront: pose(2.4, -0.2, -20), tail: rot(0),
      }, { volumetric: vol(2.04, 2.04, -0.04), face: { mouthOpen: 0.88, mouthWidth: 1.24, cheekLift: 1.5 } }),
      kf(0.48, { easing: 'gravityDown', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(-0.6, -8.6, -4.2, 0.95, 1.05), torso: rot(-4.2), head: rot(3.4),
        armBack: pose(-0.95, -1.3, 102, 1, 1.08), forearmBack: { rot: 122, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.75, -0.7, -82, 1, 1.06), forearmFront: { rot: -98, scaleX: 1, scaleY: 1.05 },
        legBack: pose(-2.4, 0.4, 18), legFront: pose(2.2, 0.6, -16), tail: rot(14),
      }, { volumetric: vol(2.88, 2.88, 0), face: { mouthOpen: 0.84, mouthWidth: 1.22, cheekLift: 1.44 } }),
      kf(0.55, { easing: 'gravityDown', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(-0.8, -4.2, -3.4, 0.96, 1.04), torso: rot(-3.4), head: rot(2.6),
        armBack: pose(-0.8, -0.6, 78, 1, 1.06), forearmBack: { rot: 94, scaleX: 1, scaleY: 1.04 }, armFront: pose(0.7, -0.4, -66, 1, 1.05), forearmFront: { rot: -84, scaleX: 1, scaleY: 1.04 },
        legBack: pose(-1.4, 0.2, 12), legFront: pose(1, 0.2, -10), tail: rot(16),
      }, { volumetric: vol(3.44, 3.44, 0.04), face: { mouthOpen: 0.8, mouthWidth: 1.2, cheekLift: 1.4 } }),
      kf(0.6, { easing: 'gravityDown', emotion: 'ecstatic_joy', pawL: 'wave', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(-0.4, -1.4, -2.4, 0.99, 1.01), torso: rot(-2.6), head: rot(2.4),
        armBack: pose(-0.5, -0.2, 48, 1, 1.03), forearmBack: { rot: 46, scaleX: 1, scaleY: 1.02 }, armFront: pose(0.6, -0.3, -60, 1, 1.04), forearmFront: { rot: -74, scaleX: 1, scaleY: 1.03 },
        legBack: pose(-0.6, 0.1, 5), legFront: pose(0.4, 0.1, -4), tail: rot(18),
      }, { volumetric: vol(3.74, 3.76, 0.05), face: { mouthOpen: 0.76, mouthWidth: 1.19, cheekLift: 1.42 } }),
      kf(0.65, { easing: 'easeOut', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true, vfx: { kind: 'dust_puff', side: 0 } }, {
        hips: pose(0, 0.6, -1.4, 1.05, 0.95), torso: rot(-1.6), head: rot(2.2),
        armBack: pose(-0.2, 0.1, 18, 1, 1), forearmBack: { rot: -8, scaleX: 1, scaleY: 1 }, armFront: pose(0.2, 0.1, -22, 1, 1.01), forearmFront: { rot: 6, scaleX: 1, scaleY: 1.01 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(14),
      }, { volumetric: vol(3.88, 3.9, 0.06), face: { mouthOpen: 0.72, mouthWidth: 1.18, cheekLift: 1.45 } }),
      kf(0.74, { easing: 'easeOut', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(0.6, -1.8, 4.2, 0.97, 1.03), torso: rot(4.4), head: rot(-5),
        armBack: pose(-0.2, 0.1, 12, 1, 1), forearmBack: { rot: -10, scaleX: 1, scaleY: 1 }, armFront: pose(0.95, -1.5, -112, 1, 1.09), forearmFront: { rot: -130, scaleX: 1, scaleY: 1.07 },
        legBack: pose(-0.6, 0.2, 6), legFront: pose(0.8, 0.2, -6), tail: rot(18),
      }, { volumetric: vol(4.1, 4.12, -0.05), face: { mouthOpen: 0.8, mouthWidth: 1.21, cheekLift: 1.45 } }),
      kf(0.83, { easing: 'easeInOut', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.4, 0.75, -2.4, 1.05, 0.95), torso: rot(-2.6), head: rot(3.2),
        armBack: pose(-0.2, 0.15, 16, 1, 1), forearmBack: { rot: -12, scaleX: 1, scaleY: 1 }, armFront: pose(0.2, 0.1, -16, 1, 1), forearmFront: { rot: 12, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-12),
      }, { volumetric: vol(3.94, 3.92, 0.04), face: { mouthOpen: 0.66, mouthWidth: 1.16, cheekLift: 1.32 } }),
      kf(0.92, { easing: 'easeOut', emotion: 'ecstatic_joy', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(0.45, -1.15, 2.8, 0.97, 1.03), torso: rot(3), head: rot(-4.2),
        armBack: pose(-0.2, 0.1, 14, 1, 1), forearmBack: { rot: -10, scaleX: 1, scaleY: 1 }, armFront: pose(0.2, 0.1, -14, 1, 1), forearmFront: { rot: 10, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(16),
      }, { volumetric: vol(4.08, 4.1, -0.04), face: { mouthOpen: 0.62, mouthWidth: 1.16, cheekLift: 1.24 } }),
      kf(1, { easing: 'easeInOut', emotion: 'ecstatic_joy', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(0),
      }, { volumetric: vol(4, 4, 0), face: { blink: 0, mouthOpen: 0.42, mouthWidth: 1.1, cheekLift: 1 } }),
    ],
  },
  /* 4. COUNTER STANCE (1800ms) */
  {
    id: 'counter_stance', name: 'Counter Stance', icon: 'lorc/sword-clash', free: true,
    tagline: "Coiled martial guard, focused glare & sweeping Golden Parry arc!", durationMs: 1800, loop: false, defaultEmotion: 'focused',
    keyframes: [
      kf(0, { emotion: 'focused', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, gazeX: 0, gazeY: 0 } }),
      kf(0.18, { easing: 'easeOut', emotion: 'focused', pawL: 'guard', pawR: 'fist', pinFootL: true, pinFootR: true }, {
        hips: pose(-2.6, 0.5, -5.5, 1.09, 0.91), torso: rot(-6.5), head: rot(5.5),
        armBack: pose(-0.6, -0.6, 58, 1, 1.08), forearmBack: { rot: 118, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.4, 0.2, -38, 1, 1.02), forearmFront: { rot: 14, scaleX: 1, scaleY: 1 },
        legBack: pose(-1, 0, 0), legFront: pose(1, 0, 0),
      }, {
        volumetric: vol(-0.34, -0.22, 0.12),
        face: { gazeX: 0.45, browLTy: 1.2, browLRot: 10, browRTy: 1.2, browRRot: -10 },
      }),
      kf(0.38, { easing: 'easeInOut', emotion: 'focused', pawL: 'guard', pawR: 'fist', pinFootL: true, pinFootR: true }, {
        hips: pose(-3, 0.6, -6.2, 1.1, 0.9), torso: rot(-7), head: rot(6),
        armBack: pose(-0.7, -0.8, 62, 1, 1.08), forearmBack: { rot: 122, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.4, 0.2, -34, 1, 1.02), forearmFront: { rot: 18, scaleX: 1, scaleY: 1 },
        legBack: pose(-1.2, 0, 0), legFront: pose(1.2, 0, 0),
      }, {
        volumetric: vol(-0.38, -0.26, 0.14),
        face: { gazeX: 0.5, browLTy: 1.5, browLRot: 12, browRTy: 1.5, browRRot: -12 },
      }),
      kf(0.54, { easing: 'easeOut', emotion: 'counter_parry', pawL: 'wave', pawR: 'wave', pinFootL: true, pinFootR: false, vfx: { kind: 'parry_flash', side: 1 } }, {
        hips: pose(3.6, -1.6, 7.5, 0.94, 1.07), torso: rot(7.5), head: rot(-6.5),
        armBack: pose(-0.8, -0.6, 64, 1, 1.12), forearmBack: { rot: 120, scaleX: 1, scaleY: 1.08 }, armFront: pose(1.1, -1.2, -78, 1, 1.16), forearmFront: { rot: -134, scaleX: 1, scaleY: 1.12 },
        legBack: pose(-0.4, 0, 0), legFront: pose(1.6, -2.4, -18),
      }, {
        volumetric: vol(0.42, 0.34, -0.08),
        face: { gazeX: 0.4, browLTy: -0.6, browRTy: -1.4, mouthOpen: 0.35, mouthWidth: 1.18 },
      }),
      kf(0.8, { easing: 'easeInOut', emotion: 'counter_parry', pawL: 'wave', pawR: 'wave', pinFootL: true, pinFootR: true }, {
        hips: pose(2.2, -0.4, 4.5, 0.98, 1.02), torso: rot(4.5), head: rot(-4),
        armBack: pose(-0.5, -0.3, 50, 1, 1.06), forearmBack: { rot: 108, scaleX: 1, scaleY: 1.04 }, armFront: pose(0.8, -0.8, -66, 1, 1.1), forearmFront: { rot: -120, scaleX: 1, scaleY: 1.08 },
        legBack: ZERO_LEG, legFront: pose(0.6, 0, 0),
      }, { volumetric: vol(0.28, 0.22, -0.04), face: { gazeX: 0.25, mouthOpen: 0.2, mouthWidth: 1.12 } }),
      kf(1, { easing: 'easeInOut', emotion: 'focused', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, gazeX: 0, gazeY: 0 } }),
    ],
  },
  /* 5. MUSCLE FLEX (1900ms) */
  {
    id: 'muscle_flex', name: 'Muscle Flex', icon: 'lorc/fist', free: true,
    tagline: "Puff up, pop a proud curved-arm flex & admire both mighty paws!", durationMs: 1900, loop: false, defaultEmotion: 'confident',
    keyframes: [
      kf(0, { emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, gazeX: 0, gazeY: 0 } }),
      kf(0.18, { easing: 'easeInOut', emotion: 'confident', pawL: 'fist', pawR: 'fist', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.4, 0.5, -1.8, 1.09, 0.91), torso: rot(-1.8), head: rot(2.2),
        armBack: pose(-0.4, 0.2, 42, 1, 1), forearmBack: { rot: -16, scaleX: 1, scaleY: 1 }, armFront: pose(0.4, 0.2, -30, 1, 1), forearmFront: { rot: 12, scaleX: 1, scaleY: 1 },
        legBack: pose(-0.6, 0, 0), legFront: pose(0.6, 0, 0),
      }, { volumetric: vol(-0.04, -0.05, 0.1), face: { browLTy: -0.6, browRTy: -0.8 } }),
      kf(0.36, { easing: 'easeOut', emotion: 'victory_proud', pawL: 'fist', pawR: 'fist', pinFootL: true, pinFootR: true, vfx: { kind: 'sparkle_burst', side: 0 } }, {
        hips: pose(-1.4, -1.2, -4.5, 0.95, 1.06), torso: rot(-4.5), head: rot(5.5),
        armBack: pose(-0.8, -1, 74, 1, 1.1), forearmBack: { rot: 148, scaleX: 1, scaleY: 1.08 }, armFront: pose(0.8, -1, -68, 1, 1.1), forearmFront: { rot: -144, scaleX: 1, scaleY: 1.08 },
        legBack: pose(-0.4, 0, 0), legFront: pose(0.4, 0, 0),
      }, {
        volumetric: vol(-0.18, -0.28, -0.08),
        face: { gazeX: -0.45, browLTy: -1.4, browRTy: -1.8, mouthOpen: 0.42, mouthWidth: 1.2 },
      }),
      kf(0.64, { easing: 'easeInOut', emotion: 'victory_proud', pawL: 'fist', pawR: 'fist', pinFootL: true, pinFootR: true }, {
        hips: pose(1.6, -1, 4.5, 0.96, 1.05), torso: rot(4.5), head: rot(-5.5),
        armBack: pose(-0.7, -0.8, 68, 1, 1.08), forearmBack: { rot: 142, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.9, -1.2, -76, 1, 1.12), forearmFront: { rot: -150, scaleX: 1, scaleY: 1.08 },
        legBack: pose(-0.4, 0, 0), legFront: pose(0.4, 0, 0),
      }, {
        volumetric: vol(0.2, 0.3, -0.06),
        face: { gazeX: 0.45, browLTy: -1.6, browRTy: -1.2, mouthOpen: 0.48, mouthWidth: 1.22 },
      }),
      kf(0.82, { easing: 'easeInOut', emotion: 'confident', pawL: 'fist', pawR: 'fist', pinFootL: true, pinFootR: true }, {
        hips: pose(0.8, -0.4, 2.2, 0.98, 1.02), torso: rot(2.2), head: rot(-2.8),
        armBack: pose(-0.4, -0.4, 54, 1, 1.04), forearmBack: { rot: 118, scaleX: 1, scaleY: 1.02 }, armFront: pose(0.4, -0.4, -58, 1, 1.04), forearmFront: { rot: -122, scaleX: 1, scaleY: 1.02 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0.1, 0.12, -0.02), face: { gazeX: 0.15, mouthOpen: 0.2, mouthWidth: 1.1 } }),
      kf(1, { easing: 'easeInOut', emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, gazeX: 0, gazeY: 0 } }),
    ],
  },
  /* 6. DRAMATIC OOPS (1900ms) */
  {
    id: 'dramatic_oops', name: 'Dramatic Oops', icon: 'lorc/uncertainty', free: true,
    tagline: "Startled off-balance hop, wavy flailing arms & sheepish blushing giggle!", durationMs: 1900, loop: false, defaultEmotion: 'mistake_oops',
    keyframes: [
      kf(0, { emotion: 'mistake_oops', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(0),
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, gazeX: 0, gazeY: 0 } }),
      kf(0.13, { easing: 'easeOut', emotion: 'mistake_oops', pawL: 'wave', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(-2.4, -2.4, -11.5, 0.95, 1.06), torso: rot(-10), head: rot(13.5),
        armBack: pose(-0.9, -0.9, 88, 1, 1.06), forearmBack: { rot: 106, scaleX: 1, scaleY: 1.05 }, armFront: pose(0.95, -1.4, -100, 1, 1.08), forearmFront: { rot: -122, scaleX: 1, scaleY: 1.06 },
        legBack: pose(-1.1, 0.3, 12), legFront: pose(0.8, -0.5, -14), tail: pose(0.2, 0.6, 14),
      }, {
        volumetric: vol(-0.24, -0.26, -0.1),
        face: { blink: 0, gazeX: -0.32, gazeY: -0.14, pupilScale: 0.72, browLTy: -1.8, browRTy: -1.4, mouthOpen: 0.72 },
      }),
      kf(0.23, { easing: 'gravityDown', emotion: 'mistake_oops', pawL: 'wave', pawR: 'wave', pinFootL: true, pinFootR: true }, {
        hips: pose(1.2, 1.4, 6.4, 1.09, 0.9), torso: rot(6.8), head: rot(-8.2),
        armBack: pose(-0.8, -0.5, 86, 1, 1.06), forearmBack: { rot: 102, scaleX: 1, scaleY: 1.04 }, armFront: pose(0.9, -1.1, -94, 1, 1.06), forearmFront: { rot: -112, scaleX: 1, scaleY: 1.05 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(16),
      }, {
        volumetric: vol(0.1, 0.12, 0.08),
        face: { blink: 0, gazeX: 0.14, gazeY: -0.06, pupilScale: 0.74, mouthOpen: 0.66 },
      }),
      kf(0.31, { easing: 'easeOut', emotion: 'mistake_oops', pawL: 'clap', pawR: 'wave', pinFootL: false, pinFootR: false }, {
        hips: pose(1.6, -3.2, 7.4, 0.95, 1.06), torso: rot(7.8), head: rot(-8.4),
        armBack: pose(-0.3, 0.2, 26, 1, 1.02), forearmBack: { rot: -18, scaleX: 1, scaleY: 1.02 }, armFront: pose(1, -1.4, -112, 1, 1.08), forearmFront: { rot: -132, scaleX: 1, scaleY: 1.06 },
        legBack: pose(-2, 1.6, 16), legFront: pose(1, 1.2, -10), tail: rot(12),
      }, {
        volumetric: vol(0.18, 0.2, -0.06),
        face: { blink: 0, gazeX: 0.28, gazeY: -0.1, pupilScale: 0.75, mouthOpen: 0.64 },
      }),
      kf(0.38, { easing: 'gravityDown', emotion: 'mistake_oops', pawL: 'wave', pawR: 'wave', pinFootL: true, pinFootR: true }, {
        hips: pose(0.4, -0.8, 0.4, 1.01, 0.99), torso: rot(0.4), head: rot(-0.4),
        armBack: pose(-0.6, -0.35, 68, 1, 1.05), forearmBack: { rot: 78, scaleX: 1, scaleY: 1.04 }, armFront: pose(0.75, -0.65, -80, 1, 1.06), forearmFront: { rot: -92, scaleX: 1, scaleY: 1.04 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(8),
      }, {
        volumetric: vol(0.02, 0.02, 0),
        face: { blink: 0, gazeX: 0.02, gazeY: -0.06, pupilScale: 0.78, mouthOpen: 0.58 },
      }),
      kf(0.46, { easing: 'easeInOut', emotion: 'mistake_oops', pawL: 'wave', pawR: 'clap', pinFootL: true, pinFootR: false }, {
        hips: pose(-0.9, -0.45, -5.8, 0.98, 1.02), torso: rot(-6), head: rot(6.4),
        armBack: pose(-0.8, -0.85, 76, 1, 1.08), forearmBack: { rot: 82, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.2, 0.2, -16, 1, 1), forearmFront: { rot: 18, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: pose(2, 0.4, -12), tail: rot(12),
      }, {
        volumetric: vol(-0.16, -0.18, -0.02),
        face: { blink: 0.25, gazeX: -0.22, gazeY: -0.06, pupilScale: 0.82, mouthOpen: 0.36 },
      }),
      kf(0.485, { easing: 'easeInOut', emotion: 'mistake_oops', pawL: 'wave', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.55, 0.15, -3.5, 1.02, 0.98), torso: rot(-3.7), head: rot(4.4),
        armBack: pose(-0.45, -0.2, 42, 1, 1.03), forearmBack: { rot: 28, scaleX: 1, scaleY: 1.02 }, armFront: pose(0.2, 0.2, -20, 1, 1.01), forearmFront: { rot: 18, scaleX: 1, scaleY: 1.01 },
        legBack: ZERO_LEG, legFront: pose(0.6, 0.1, -3), tail: rot(9),
      }, {
        volumetric: vol(-0.09, -0.11, 0.05),
        face: { blink: 0.72, gazeX: -0.08, gazeY: -0.02, pupilScale: 0.92, mouthOpen: 0.08 },
      }),
      kf(0.51, { easing: 'easeOut', emotion: 'phew_relief', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.35, 0.5, -2.2, 1.04, 0.96), torso: rot(-2.4), head: rot(3.5),
        armBack: pose(-0.25, 0.1, 26, 1, 1.01), forearmBack: { rot: 8, scaleX: 1, scaleY: 1.01 }, armFront: pose(0.2, 0.2, -22, 1, 1.01), forearmFront: { rot: 18, scaleX: 1, scaleY: 1.01 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(8),
      }, {
        volumetric: vol(-0.06, -0.08, 0.08),
        face: { blink: 0, gazeX: 0, pupilScale: 1, browLTy: 0, browLRot: 0, browRTy: 0, browRRot: 0, mouthOpen: 0 },
      }),
      kf(0.56, { easing: 'easeInOut', emotion: 'phew_relief', pawL: 'clap', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(0.25, 0.95, 1.4, 1.07, 0.93), torso: rot(1.6), head: rot(4.4),
        armBack: pose(-0.3, 0.2, 30, 1, 1.02), forearmBack: { rot: 14, scaleX: 1, scaleY: 1.02 }, armFront: pose(0.2, 0.3, -16, 1, 1), forearmFront: { rot: 16, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-4),
      }, {
        volumetric: vol(0.04, 0.06, 0.1),
        face: { blink: 0, gazeX: 0.04, pupilScale: 1.02, mouthOpen: 0.04, cheekLift: 1.2 },
      }),
      kf(0.6, { easing: 'easeInOut', emotion: 'pet_blush', pawL: 'wave', pawR: 'clap', pinFootL: true, pinFootR: true }, {
        hips: pose(0.5, 0.3, 2.8, 1.03, 0.97), torso: rot(3), head: rot(5.4),
        armBack: pose(-0.45, -0.1, 46, 1, 1.04), forearmBack: { rot: 44, scaleX: 1, scaleY: 1.03 }, armFront: pose(0.25, 0.15, -20, 1, 1.02), forearmFront: { rot: 22, scaleX: 1, scaleY: 1.02 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-8),
      }, {
        volumetric: vol(0.08, 0.12, 0.06),
        face: { blink: 0, gazeX: 0.06, pupilScale: 1.06, mouthOpen: 0.18, cheekLift: 1.42 },
      }),
      kf(0.65, { easing: 'easeInOut', emotion: 'pet_blush', pawL: 'wave', pawR: 'clap', pinFootL: true, pinFootR: true, vfx: { kind: 'heart_pop', side: 0 } }, {
        hips: pose(1, -0.45, 5.4, 0.98, 1.02), torso: rot(5.6), head: rot(7.4),
        armBack: pose(-0.9, -1.1, 96, 1, 1.08), forearmBack: { rot: 116, scaleX: 1, scaleY: 1.06 }, armFront: pose(0.2, 0.1, -16, 1, 1), forearmFront: { rot: 18, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-14),
      }, {
        volumetric: vol(0.14, 0.18, 0.08),
        face: { blink: 0, gazeX: 0.1, pupilScale: 1.08, mouthOpen: 0.16, cheekLift: 1.6 },
      }),
      kf(0.82, { easing: 'easeInOut', emotion: 'pet_blush', pawL: 'clap', pawR: 'wave', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.8, 0.3, -4.2, 1.04, 0.96), torso: rot(-4.4), head: rot(-6),
        armBack: pose(-0.2, 0.1, 16, 1, 1), forearmBack: { rot: -18, scaleX: 1, scaleY: 1 }, armFront: pose(0.95, -1.3, -100, 1, 1.08), forearmFront: { rot: -120, scaleX: 1, scaleY: 1.06 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(16),
      }, { volumetric: vol(-0.1, -0.14, 0.06), face: { blink: 0, mouthOpen: 0.14, cheekLift: 1.45 } }),
      kf(1, { easing: 'easeInOut', emotion: 'pet_blush', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(0),
      }, { volumetric: vol(0, 0, 0), face: { blink: 0, gazeX: 0, gazeY: 0, cheekLift: 0.6 } }),
    ],
  },
  /* 7. HERO BOW (2000ms) */
  {
    id: 'hero_bow', name: 'Hero Bow', icon: 'lorc/crown', free: true,
    tagline: "Grand sweeping curved-arm flourish, respectful bow & proud wave!", durationMs: 2000, loop: false, defaultEmotion: 'victory_proud',
    keyframes: [
      kf(0, { emotion: 'victory_proud', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0, 0, 0), face: { blink: 0 } }),
      kf(0.22, { easing: 'easeOut', emotion: 'victory_proud', pawL: 'clap', pawR: 'wave', pinFootL: true, pinFootR: true }, {
        hips: pose(-1.6, -0.6, -4, 0.98, 1.03), torso: rot(-4.5), head: rot(4),
        armBack: pose(0, 0, 18, 1, 1), forearmBack: { rot: -20, scaleX: 1, scaleY: 1 }, armFront: pose(0.9, -0.8, -74, 1, 1.14), forearmFront: { rot: -130, scaleX: 1, scaleY: 1.1 },
        legBack: ZERO_LEG, legFront: pose(0.4, 0, 0),
      }, { volumetric: vol(-0.22, -0.18, -0.06), face: { mouthOpen: 0.25, mouthWidth: 1.15, cheekLift: 1.1 } }),
      kf(0.52, { easing: 'easeInOut', emotion: 'victory_proud', pawL: 'clap', pawR: 'wave', pinFootL: true, pinFootR: true, vfx: { kind: 'sparkle_burst', side: 0 } }, {
        hips: pose(0, 0.6, 0, 1.09, 0.91), torso: rot(4.5), head: rot(5.5),
        armBack: pose(0, 0.2, 18, 1, 1), forearmBack: { rot: -24, scaleX: 1, scaleY: 1 }, armFront: pose(0.8, 0.2, -58, 1, 1.08), forearmFront: { rot: -112, scaleX: 1, scaleY: 1.06 },
        legBack: pose(-0.4, 0, 0), legFront: pose(0.4, 0, 0),
      }, { volumetric: vol(0.08, 0.08, 0.38), face: { blink: 0, mouthOpen: 0.18, cheekLift: 1.35 } }),
      kf(0.79, { easing: 'easeOut', emotion: 'victory_proud', pawL: 'fist', pawR: 'wave', pinFootL: true, pinFootR: true }, {
        hips: pose(1.6, -1, 4.5, 0.97, 1.04), torso: rot(4.5), head: rot(-5),
        armBack: pose(-0.4, 0.1, 42, 1, 1), forearmBack: { rot: -14, scaleX: 1, scaleY: 1 }, armFront: pose(0.9, -1, -74, 1, 1.14), forearmFront: { rot: -134, scaleX: 1, scaleY: 1.1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0.16, 0.16, -0.08), face: { mouthOpen: 0.35, mouthWidth: 1.18, cheekLift: 1.2 } }),
      kf(1, { easing: 'easeInOut', emotion: 'victory_proud', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, 0, 0, 1, 1), torso: rot(0), head: rot(0),
        armBack: pose(0, 0, 0, 1, 1), forearmBack: { rot: 0, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, 0, 1, 1), forearmFront: { rot: 0, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG,
      }, { volumetric: vol(0, 0, 0), face: { blink: 0 } }),
    ],
  },
  /* 8. BOUNCY VIBE (2400ms, loop) */
  {
    id: 'bouncy_vibe', name: 'Bouncy Vibe', icon: 'delapouite/drum', free: true,
    tagline: "Chill lo-fi head-bobs, cozy chest-taps & cheeky wink grooves!", durationMs: 2400, loop: true, defaultEmotion: 'confident',
    keyframes: [
      kf(0, { emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.9, 1.25, -4.4, 1.07, 0.93), torso: rot(-4.8), head: rot(7.4),
        armBack: pose(0, 0.1, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0.1, -10, 1, 1), forearmFront: { rot: 6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-16),
      }, {
        volumetric: vol(-0.18, -0.2, 0.08),
        face: { blink: 0, gazeX: -0.2, gazeY: 0, pupilScale: 1.06, browLTy: -0.8, browLRot: -3, browRTy: -1.4, browRRot: -5, mouthOpen: 0.14, mouthWidth: 1.12, cheekLift: 0.9 },
      }),
      kf(0.22, { easing: 'easeInOut', emotion: 'confident', pawL: 'wave', pawR: 'rest', pinFootL: true, pinFootR: true, vfx: { kind: 'music_notes', side: -1 } }, {
        hips: pose(1, -0.7, 4.6, 0.96, 1.04), torso: rot(5.2), head: rot(-8.4),
        armBack: pose(-0.8, -0.8, 86, 1, 1.06), forearmBack: { rot: 104, scaleX: 1, scaleY: 1.04 }, armFront: pose(0, 0, -10, 1, 1), forearmFront: { rot: 6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(14),
      }, {
        volumetric: vol(0.18, 0.2, -0.1),
        face: { blink: 0, gazeX: 0.22, browRTy: -1.6, mouthOpen: 0.2, mouthWidth: 1.15, cheekLift: 1.05 },
      }),
      kf(0.44, { easing: 'easeInOut', emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.8, 1.35, -3.8, 1.08, 0.92), torso: rot(-4.2), head: rot(6.2),
        armBack: pose(0, 0.1, 12, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, -10, 1, 1), forearmFront: { rot: 4, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: { ty: 0.2, rot: 16 },
      }, {
        volumetric: vol(-0.14, -0.16, 0.12),
        face: { blink: 0, gazeX: -0.14, browLTy: -1.2, mouthOpen: 0.16, mouthWidth: 1.13, cheekLift: 1.1 },
      }),
      kf(0.472, { easing: 'easeOut', emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.2, 0.4, -0.4, 1.03, 0.97), torso: rot(-0.4), head: rot(0.6),
        armBack: pose(0, 0, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0.1, 0, -16, 1, 1), forearmFront: { rot: -6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(16),
      }, {
        volumetric: vol(0, 0, 0.03),
        face: { blink: 1, gazeX: 0, browLTy: -0.8, browRTy: -0.8, mouthOpen: 0.04, mouthWidth: 1.12, cheekLift: 1.12 },
      }),
      kf(0.495, { easing: 'easeInOut', emotion: 'confident', pawL: 'rest', pawR: 'wave', pinFootL: true, pinFootR: true }, {
        hips: pose(0.2, 0.1, 1.2, 1.01, 0.99), torso: rot(1.4), head: rot(-2),
        armBack: pose(0, 0, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0.5, -0.4, -56, 1, 1.04), forearmFront: { rot: -58, scaleX: 1, scaleY: 1.02 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(18),
      }, {
        volumetric: vol(0.05, 0.05, 0),
        face: { blink: 1, gazeX: 0.05, browLTy: -0.8, browRTy: -0.8, mouthOpen: 0.04, mouthWidth: 1.14, cheekLift: 1.2 },
      }),
      kf(0.52, { easing: 'easeOut', emotion: 'silly_blep', pawL: 'rest', pawR: 'wave', pinFootL: true, pinFootR: true }, {
        hips: pose(0.5, -0.2, 2.6, 0.99, 1.01), torso: rot(3), head: rot(-4.2),
        armBack: pose(0, 0, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0.7, -0.9, -86, 1, 1.06), forearmFront: { rot: -96, scaleX: 1, scaleY: 1.04 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(20),
      }, {
        volumetric: vol(0.1, 0.1, -0.04),
        face: { blink: 0, gazeX: 0.1, mouthOpen: 0.2, mouthWidth: 1.15, cheekLift: 1.28 },
      }),
      kf(0.65, { easing: 'easeOut', emotion: 'silly_blep', pawL: 'rest', pawR: 'wave', pinFootL: true, pinFootR: true, vfx: { kind: 'music_notes', side: 1 } }, {
        hips: pose(1.2, -0.8, 5.4, 0.96, 1.04), torso: rot(5.8), head: rot(-9.2),
        armBack: pose(0, 0, 12, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0.95, -1.5, -112, 1, 1.08), forearmFront: { rot: -132, scaleX: 1, scaleY: 1.06 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: { ty: 0.5, rot: 22 },
      }, {
        volumetric: vol(0.18, 0.2, -0.1),
        face: { blink: 0, gazeX: 0.2, mouthOpen: 0.24, mouthWidth: 1.16, cheekLift: 1.35 },
      }),
      kf(0.78, { easing: 'easeInOut', emotion: 'silly_blep', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0.4, 1.25, 1.8, 1.07, 0.93), torso: rot(2), head: rot(-3.6),
        armBack: pose(0, 0.1, 12, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0.1, -12, 1, 1), forearmFront: { rot: 6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-12),
      }, {
        volumetric: vol(0.06, 0.08, 0.08),
        face: { blink: 0, gazeX: 0.06, mouthOpen: 0.2, mouthWidth: 1.14, cheekLift: 1.25 },
      }),
      kf(0.815, { easing: 'easeOut', emotion: 'silly_blep', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(0, -0.5, -0.6, 0.98, 1.02), torso: rot(-0.8), head: rot(1.6),
        armBack: pose(0, 0, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, -10, 1, 1), forearmFront: { rot: 6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-14),
      }, {
        volumetric: vol(-0.02, -0.04, 0),
        face: { blink: 0, gazeX: -0.02, mouthOpen: 0.14, mouthWidth: 1.14, cheekLift: 1.15 },
      }),
      kf(0.84, { easing: 'easeInOut', emotion: 'silly_blep', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.2, -0.55, -1.4, 0.98, 1.02), torso: rot(-1.6), head: rot(2.8),
        armBack: pose(0, 0, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, -10, 1, 1), forearmFront: { rot: 6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-15),
      }, {
        volumetric: vol(-0.06, -0.08, 0),
        face: { blink: 1, gazeX: -0.06, browLTy: -0.8, browRTy: -0.8, mouthOpen: 0.04, mouthWidth: 1.12, cheekLift: 1.06 },
      }),
      kf(0.865, { easing: 'easeInOut', emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.35, -0.5, -2, 0.99, 1.01), torso: rot(-2.2), head: rot(3.6),
        armBack: pose(0, 0, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, -10, 1, 1), forearmFront: { rot: 6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-16),
      }, {
        volumetric: vol(-0.09, -0.11, 0.01),
        face: { blink: 1, gazeX: -0.09, browLTy: -0.8, browRTy: -1.1, mouthOpen: 0.04, mouthWidth: 1.12, cheekLift: 1 },
      }),
      kf(0.9, { easing: 'easeInOut', emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.6, 0.2, -3, 1.03, 0.97), torso: rot(-3.4), head: rot(5.2),
        armBack: pose(0, 0, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0, -10, 1, 1), forearmFront: { rot: 6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-16),
      }, {
        volumetric: vol(-0.14, -0.16, 0.05),
        face: { blink: 0, gazeX: -0.14, mouthOpen: 0.14, mouthWidth: 1.12, cheekLift: 0.95 },
      }),
      kf(1, { easing: 'easeInOut', emotion: 'confident', pawL: 'rest', pawR: 'rest', pinFootL: true, pinFootR: true }, {
        hips: pose(-0.9, 1.25, -4.4, 1.07, 0.93), torso: rot(-4.8), head: rot(7.4),
        armBack: pose(0, 0.1, 10, 1, 1), forearmBack: { rot: -6, scaleX: 1, scaleY: 1 }, armFront: pose(0, 0.1, -10, 1, 1), forearmFront: { rot: 6, scaleX: 1, scaleY: 1 },
        legBack: ZERO_LEG, legFront: ZERO_LEG, tail: rot(-16),
      }, {
        volumetric: vol(-0.18, -0.2, 0.08),
        face: { blink: 0, gazeX: -0.2, gazeY: 0, pupilScale: 1.06, browLTy: -0.8, browLRot: -3, browRTy: -1.4, browRRot: -5, mouthOpen: 0.14, mouthWidth: 1.12, cheekLift: 0.9 },
      }),
    ],
  },
];

export const EMOTES_BY_ID: Readonly<Record<string, EmoteDef>> = indexById(EMOTES);
