/**
 * Unified 3D Toon Character Profiles for all 14 playable NShapes fighters (Track A · Blender 5.3 + Three.js).
 *
 * Maps every `RigCharacterId` to its exact Mashimaro vintage storybook cel palette,
 * 2D vector FaceDecal styling (`mouthKind`, `cheekStyle`, `darkEyeMask`, whiskers/nose),
 * default eye style, and per-part material cel rules.
 */
import type { EyeStyleId, MouthStyleKind, RigCharacterId } from '@/rig/types';

export interface Character3DFaceStyle {
  mouthKind: MouthStyleKind;
  cheekStyle: 'oval' | 'hashes';
  cheekColor: string;
  darkEyeMask: boolean;
  noseColor: string | null;
  whiskers?: boolean;
  /** True when the species has a sculpted 3D beak mesh (`Char_Beak`) on `Char_Head`. */
  has3DBeak?: boolean;
  /** Optional subtle eye Y offset in 1024px face canvas space. */
  eyeOffsetY?: number;
}

export interface Character3DMaterialTone {
  base: string;
  shadow: string;
  lit: string;
  outline: string;
  shadowThreshold?: number;
  shadowSoftness?: number;
  outlineMult?: number;
  isGillOrTail?: boolean;
  glossStrength?: number;
}

export interface Character3DProfile {
  id: RigCharacterId;
  name: string;
  defaultEyeStyle: EyeStyleId;
  face: Character3DFaceStyle;
  /** Subtle forehead pill gloss intensity (0.95 for glossy aquatic/crystal, 0.42 for soft plush fur). */
  headGloss: number;
  head: Character3DMaterialTone;
  body: Character3DMaterialTone;
  arm: Character3DMaterialTone;
  ear: Character3DMaterialTone;
  tail: Character3DMaterialTone;
  extra: Character3DMaterialTone;
  extra2: Character3DMaterialTone;
  /** Optional camera zoom tweak for tall-eared or wide species. */
  zoomScale?: number;
}

const INK = '#2B1B18';
const AXO_INK = '#361E1D';

export const CHARACTER_3D_PROFILES: Readonly<Record<RigCharacterId, Character3DProfile>> = {
  axolotl: {
    id: 'axolotl',
    name: 'Axolotl',
    defaultEyeStyle: 'spiral_swirl',
    headGloss: 0.97,
    face: {
      mouthKind: 'axolotl_wave',
      cheekStyle: 'oval',
      cheekColor: '#EC888C',
      darkEyeMask: false,
      noseColor: null,
    },
    head: { base: '#FAD2D0', shadow: '#E7A3A8', lit: '#FFEEEA', outline: AXO_INK },
    body: { base: '#FAD2D0', shadow: '#E7A3A8', lit: '#FFEEEA', outline: AXO_INK },
    arm: { base: '#FAD2D0', shadow: '#E7A3A8', lit: '#FFEEEA', outline: AXO_INK },
    ear: { base: '#F08274', shadow: '#D25C54', lit: '#FFA99B', outline: '#3E1F22', isGillOrTail: true },
    tail: { base: '#F08274', shadow: '#D25C54', lit: '#FFA99B', outline: '#3E1F22', isGillOrTail: true },
    extra: { base: '#F08274', shadow: '#D25C54', lit: '#FFA99B', outline: '#3E1F22' },
    extra2: { base: '#FCE5DE', shadow: '#ECC2B8', lit: '#FFF4F0', outline: '#8A4552' },
  },

  orange_tabby: {
    id: 'orange_tabby',
    name: 'Orange Tabby',
    defaultEyeStyle: 'chill_lines',
    headGloss: 0.45,
    face: {
      mouthKind: 'cat',
      cheekStyle: 'oval',
      cheekColor: '#E8978F',
      darkEyeMask: false,
      noseColor: '#B95A45',
      whiskers: false,
    },
    head: { base: '#DFA96E', shadow: '#C2864B', lit: '#EFC693', outline: INK },
    body: { base: '#DFA96E', shadow: '#C2864B', lit: '#EFC693', outline: INK },
    arm: { base: '#DFA96E', shadow: '#C2864B', lit: '#EFC693', outline: INK },
    ear: { base: '#DFA96E', shadow: '#C2864B', lit: '#EFC693', outline: INK },
    tail: { base: '#DFA96E', shadow: '#C2864B', lit: '#EFC693', outline: INK },
    extra: { base: '#E8978F', shadow: '#CC7870', lit: '#F7B7B0', outline: INK },
    extra2: { base: '#2B1B18', shadow: '#1E1210', lit: '#4A3430', outline: INK },
  },

  sly_fox: {
    id: 'sly_fox',
    name: 'Sly Fox',
    defaultEyeStyle: 'happy_arcs',
    headGloss: 0.42,
    zoomScale: 0.96,
    face: {
      mouthKind: 'canine',
      cheekStyle: 'oval',
      cheekColor: '#E4938A',
      darkEyeMask: false,
      noseColor: '#3D271E',
    },
    head: { base: '#E49352', shadow: '#C67538', lit: '#F0AE73', outline: INK },
    body: { base: '#E49352', shadow: '#C67538', lit: '#F0AE73', outline: INK },
    arm: { base: '#E49352', shadow: '#C67538', lit: '#F0AE73', outline: INK },
    ear: { base: '#E49352', shadow: '#C67538', lit: '#F0AE73', outline: INK },
    tail: { base: '#E49352', shadow: '#C67538', lit: '#F0AE73', outline: INK },
    extra: { base: '#FAF1E2', shadow: '#E4D2B8', lit: '#FFFDF7', outline: INK },
    extra2: { base: '#493226', shadow: '#352219', lit: '#634737', outline: INK },
  },

  panda: {
    id: 'panda',
    name: 'Panda',
    defaultEyeStyle: 'diamond_gleam',
    headGloss: 0.50,
    face: {
      mouthKind: 'panda_smile',
      cheekStyle: 'hashes',
      cheekColor: '#D47B78',
      darkEyeMask: true,
      noseColor: '#2B272B',
    },
    head: { base: '#FCFBF7', shadow: '#E6DFD3', lit: '#FFFFFF', outline: INK },
    body: { base: '#FCFBF7', shadow: '#E6DFD3', lit: '#FFFFFF', outline: INK },
    arm: { base: '#3B383B', shadow: '#2A272B', lit: '#545158', outline: INK },
    ear: { base: '#3B383B', shadow: '#2A272B', lit: '#545158', outline: INK },
    tail: { base: '#FCFBF7', shadow: '#E6DFD3', lit: '#FFFFFF', outline: INK },
    extra: { base: '#3B383B', shadow: '#2A272B', lit: '#545158', outline: INK },
    extra2: { base: '#FCFBF7', shadow: '#E6DFD3', lit: '#FFFFFF', outline: INK },
  },

  emperor_penguin: {
    id: 'emperor_penguin',
    name: 'Emperor Penguin',
    defaultEyeStyle: 'googly_wide',
    headGloss: 0.72,
    face: {
      mouthKind: 'beak_short',
      cheekStyle: 'oval',
      cheekColor: '#EB9A8F',
      darkEyeMask: false,
      noseColor: null,
      has3DBeak: true,
    },
    head: { base: '#6B7385', shadow: '#545C6E', lit: '#868FA1', outline: INK },
    body: { base: '#6B7385', shadow: '#545C6E', lit: '#868FA1', outline: INK },
    arm: { base: '#6B7385', shadow: '#545C6E', lit: '#868FA1', outline: INK },
    ear: { base: '#6B7385', shadow: '#545C6E', lit: '#868FA1', outline: INK },
    tail: { base: '#6B7385', shadow: '#545C6E', lit: '#868FA1', outline: INK },
    extra: { base: '#F4A64E', shadow: '#D48230', lit: '#FFC275', outline: INK },
    extra2: { base: '#FCF6EA', shadow: '#E6DBC6', lit: '#FFFDF7', outline: INK },
  },

  corgi: {
    id: 'corgi',
    name: 'Corgi',
    defaultEyeStyle: 'star_eyes',
    headGloss: 0.45,
    zoomScale: 0.94,
    face: {
      mouthKind: 'canine',
      cheekStyle: 'oval',
      cheekColor: '#E48F88',
      darkEyeMask: false,
      noseColor: '#36221C',
    },
    head: { base: '#E8A85B', shadow: '#CC863B', lit: '#F5C27D', outline: INK },
    body: { base: '#E8A85B', shadow: '#CC863B', lit: '#F5C27D', outline: INK },
    arm: { base: '#E8A85B', shadow: '#CC863B', lit: '#F5C27D', outline: INK },
    ear: { base: '#E8A85B', shadow: '#CC863B', lit: '#F5C27D', outline: INK },
    tail: { base: '#FAF3E6', shadow: '#E4D5BC', lit: '#FFFDF7', outline: INK },
    extra: { base: '#E9B5A8', shadow: '#CE9285', lit: '#F7CEC4', outline: INK },
    extra2: { base: '#FAF3E6', shadow: '#E4D5BC', lit: '#FFFDF7', outline: INK },
  },

  cairn_turtle: {
    id: 'cairn_turtle',
    name: 'Cairn Turtle',
    defaultEyeStyle: 'cozy_dots',
    headGloss: 0.65,
    face: {
      mouthKind: 'canine',
      cheekStyle: 'oval',
      cheekColor: '#E68F88',
      darkEyeMask: false,
      noseColor: null,
    },
    head: { base: '#7DAE8A', shadow: '#5D8B6B', lit: '#9ECBA9', outline: INK },
    body: { base: '#7DAE8A', shadow: '#5D8B6B', lit: '#9ECBA9', outline: INK },
    arm: { base: '#7DAE8A', shadow: '#5D8B6B', lit: '#9ECBA9', outline: INK },
    ear: { base: '#7DAE8A', shadow: '#5D8B6B', lit: '#9ECBA9', outline: INK },
    tail: { base: '#7DAE8A', shadow: '#5D8B6B', lit: '#9ECBA9', outline: INK },
    extra: { base: '#6F7A82', shadow: '#525C64', lit: '#8D98A0', outline: INK },
    extra2: { base: '#838E96', shadow: '#5D6770', lit: '#A6B0B6', outline: INK },
  },

  cinder_drake: {
    id: 'cinder_drake',
    name: 'Cinder Drake',
    defaultEyeStyle: 'cozy_dots',
    headGloss: 0.62,
    zoomScale: 0.96,
    face: {
      mouthKind: 'canine',
      cheekStyle: 'oval',
      cheekColor: '#F5A598',
      darkEyeMask: false,
      noseColor: null,
    },
    head: { base: '#E25D49', shadow: '#BC4131', lit: '#F3826E', outline: INK },
    body: { base: '#E25D49', shadow: '#BC4131', lit: '#F3826E', outline: INK },
    arm: { base: '#E25D49', shadow: '#BC4131', lit: '#F3826E', outline: INK },
    ear: { base: '#D4A055', shadow: '#A87936', lit: '#F0C47C', outline: INK },
    tail: { base: '#E25D49', shadow: '#BC4131', lit: '#F3826E', outline: INK },
    extra: { base: '#D95340', shadow: '#AE3828', lit: '#F3826E', outline: INK, isGillOrTail: true },
    extra2: { base: '#FFBF52', shadow: '#E87B32', lit: '#FFF09C', outline: '#5C2418', isGillOrTail: true },
  },

  storm_jellyfish: {
    id: 'storm_jellyfish',
    name: 'Storm Jellyfish',
    defaultEyeStyle: 'cozy_dots',
    headGloss: 0.96,
    face: {
      mouthKind: 'axolotl_wave',
      cheekStyle: 'oval',
      cheekColor: '#F09AA8',
      darkEyeMask: false,
      noseColor: null,
    },
    head: { base: '#6CC8F5', shadow: '#4BA2D6', lit: '#B3EAFF', outline: INK },
    body: { base: '#6CC8F5', shadow: '#4BA2D6', lit: '#B3EAFF', outline: INK },
    arm: { base: '#6CC8F5', shadow: '#4BA2D6', lit: '#B3EAFF', outline: INK },
    ear: { base: '#7D8DF2', shadow: '#6271D8', lit: '#A8B6FF', outline: INK, isGillOrTail: true },
    tail: { base: '#7D8DF2', shadow: '#6271D8', lit: '#A8B6FF', outline: INK, isGillOrTail: true },
    extra: { base: '#7D8DF2', shadow: '#6271D8', lit: '#A8B6FF', outline: INK, isGillOrTail: true },
    extra2: { base: '#FFE066', shadow: '#E0B434', lit: '#FFF5B8', outline: '#5C4212', isGillOrTail: true },
  },

  bandit_raccoon: {
    id: 'bandit_raccoon',
    name: 'Bandit Raccoon',
    defaultEyeStyle: 'cozy_dots',
    headGloss: 0.44,
    face: {
      mouthKind: 'canine',
      cheekStyle: 'oval',
      cheekColor: '#E68F88',
      darkEyeMask: true,
      noseColor: '#2B2528',
    },
    head: { base: '#9AA1AA', shadow: '#7B828C', lit: '#B8BFC8', outline: INK },
    body: { base: '#9AA1AA', shadow: '#7B828C', lit: '#B8BFC8', outline: INK },
    arm: { base: '#9AA1AA', shadow: '#7B828C', lit: '#B8BFC8', outline: INK },
    ear: { base: '#9AA1AA', shadow: '#7B828C', lit: '#B8BFC8', outline: INK },
    tail: { base: '#9AA1AA', shadow: '#7B828C', lit: '#B8BFC8', outline: INK },
    extra: { base: '#3A3539', shadow: '#262226', lit: '#565056', outline: INK },
    extra2: { base: '#F5EFE6', shadow: '#DCD1C1', lit: '#FFFDF8', outline: INK },
  },

  mimic_octopus: {
    id: 'mimic_octopus',
    name: 'Mimic Octopus',
    defaultEyeStyle: 'cozy_dots',
    headGloss: 0.94,
    face: {
      mouthKind: 'axolotl_wave',
      cheekStyle: 'oval',
      cheekColor: '#F5A29E',
      darkEyeMask: false,
      noseColor: null,
    },
    head: { base: '#E06C88', shadow: '#BC4B69', lit: '#F294AC', outline: INK },
    body: { base: '#E06C88', shadow: '#BC4B69', lit: '#F294AC', outline: INK },
    arm: { base: '#E06C88', shadow: '#BC4B69', lit: '#F294AC', outline: INK },
    ear: { base: '#E06C88', shadow: '#BC4B69', lit: '#F294AC', outline: INK },
    tail: { base: '#E06C88', shadow: '#BC4B69', lit: '#F294AC', outline: INK },
    extra: { base: '#FCEAD9', shadow: '#E4C7AD', lit: '#FFF6ED', outline: INK },
    extra2: { base: '#6A3256', shadow: '#4E223F', lit: '#8A4872', outline: INK },
  },

  prism_frog: {
    id: 'prism_frog',
    name: 'Prism Frog',
    defaultEyeStyle: 'cozy_dots',
    headGloss: 0.96,
    face: {
      mouthKind: 'axolotl_wave',
      cheekStyle: 'oval',
      cheekColor: '#E68F88',
      darkEyeMask: false,
      noseColor: null,
    },
    head: { base: '#66C9B8', shadow: '#7D96C9', lit: '#95E6D8', outline: INK },
    body: { base: '#66C9B8', shadow: '#7D96C9', lit: '#95E6D8', outline: INK },
    arm: { base: '#66C9B8', shadow: '#7D96C9', lit: '#95E6D8', outline: INK },
    ear: { base: '#66C9B8', shadow: '#7D96C9', lit: '#95E6D8', outline: INK },
    tail: { base: '#66C9B8', shadow: '#7D96C9', lit: '#95E6D8', outline: INK },
    extra: { base: '#ECFAFF', shadow: '#C4B6F5', lit: '#FFFFFF', outline: INK },
    extra2: { base: '#C4B6F5', shadow: '#9B8CE0', lit: '#E5DEFF', outline: INK },
  },

  march_hare: {
    id: 'march_hare',
    name: 'March Hare',
    defaultEyeStyle: 'happy_arcs',
    headGloss: 0.42,
    zoomScale: 0.86,
    face: {
      mouthKind: 'canine',
      cheekStyle: 'oval',
      cheekColor: '#EA9189',
      darkEyeMask: false,
      noseColor: '#7A4C38',
    },
    head: { base: '#D9A066', shadow: '#B97E44', lit: '#ECC08E', outline: INK },
    body: { base: '#D9A066', shadow: '#B97E44', lit: '#ECC08E', outline: INK },
    arm: { base: '#D9A066', shadow: '#B97E44', lit: '#ECC08E', outline: INK },
    ear: { base: '#D9A066', shadow: '#B97E44', lit: '#ECC08E', outline: INK },
    tail: { base: '#FFF5E4', shadow: '#E4D0B4', lit: '#FFFDF8', outline: INK },
    extra: { base: '#FFF5E4', shadow: '#E4D0B4', lit: '#FFFDF8', outline: INK },
    extra2: { base: '#5E3A24', shadow: '#442818', lit: '#805338', outline: INK },
  },

  snap_viper: {
    id: 'snap_viper',
    name: 'Snap Viper',
    defaultEyeStyle: 'sleepy_lids',
    headGloss: 0.72,
    face: {
      mouthKind: 'canine',
      cheekStyle: 'oval',
      cheekColor: '#EA968C',
      darkEyeMask: false,
      noseColor: null,
    },
    head: { base: '#5FB878', shadow: '#3F9157', lit: '#8BD69E', outline: INK },
    body: { base: '#5FB878', shadow: '#3F9157', lit: '#8BD69E', outline: INK },
    arm: { base: '#5FB878', shadow: '#3F9157', lit: '#8BD69E', outline: INK },
    ear: { base: '#5FB878', shadow: '#3F9157', lit: '#8BD69E', outline: INK },
    tail: { base: '#5FB878', shadow: '#3F9157', lit: '#8BD69E', outline: INK },
    extra: { base: '#E6B84C', shadow: '#C29028', lit: '#F8D97F', outline: INK },
    extra2: { base: '#FBF0C4', shadow: '#DFCA84', lit: '#FFF9DF', outline: INK },
  },
};

export interface Slot3DFit {
  /** Local (x, y, z) delta relative to canonical bone mount (Three.js space). */
  offset?: readonly [number, number, number];
  /** Non-uniform (sx, sy, sz) scale adjustment for species head/torso widths. */
  scale?: readonly [number, number, number];
  /** Optional Euler XYZ rotation tweak (radians). */
  rot?: readonly [number, number, number];
  /** True on flipper species (`emperor_penguin`) to omit tubular arm sleeves cleanly. */
  hideSleeves?: boolean;
  /** Optional neutral-pose world-space paw grip coordinate for handheld props. */
  worldGrip?: readonly [number, number, number];
}

export interface Character3DCosmeticFit {
  hat?: Slot3DFit;
  eyewear?: Slot3DFit;
  neck?: Slot3DFit;
  outfit?: Slot3DFit;
  cape?: Slot3DFit;
  prop?: Slot3DFit;
}

/**
 * Per-species 3D cosmetic anti-clipping fits derived from exact GLB mesh/bone bounds:
 * - Ear/horn/eye-bump species nestle hats cleanly forward & snug between ear roots.
 * - Emperor Penguin lifts eyewear above its 3D beak, widens torso/neck 1.045×, hides sleeves
 *   on its sleek flippers, and moves handheld props out to the flipper tip.
 * - Cairn Turtle pushes back items behind its shell (`z = -0.215`) and Cinder Drake clears its wings (`z = -0.095`).
 */
export const CHARACTER_3D_COSMETIC_FITS: Readonly<Record<RigCharacterId, Character3DCosmeticFit>> = {
  axolotl: {
    hat: { offset: [0, -0.004, 0.012] },
    eyewear: { scale: [0.99, 1.0, 1.0] },
  },
  orange_tabby: {
    hat: { offset: [0, -0.016, 0.036], scale: [0.90, 0.92, 0.92] },
    eyewear: { offset: [0, -0.016, 0.008], scale: [1.04, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.010], scale: [1.06, 1.0, 1.05] },
    outfit: { scale: [1.10, 1.02, 1.09] },
    cape: { offset: [0, 0.0, -0.035] },
  },
  sly_fox: {
    hat: { offset: [0, -0.016, 0.044], scale: [0.87, 0.91, 0.90] },
    eyewear: { offset: [0, -0.016, 0.012], scale: [1.05, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.010], scale: [1.06, 1.0, 1.05] },
    outfit: { scale: [1.09, 1.02, 1.08] },
    cape: { offset: [0, 0.0, -0.035] },
  },
  panda: {
    hat: { offset: [0, -0.014, 0.032], scale: [0.90, 0.92, 0.92] },
    eyewear: { offset: [0, -0.016, 0.010], scale: [1.08, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.012], scale: [1.08, 1.0, 1.06] },
    outfit: { scale: [1.13, 1.02, 1.11] },
    cape: { offset: [0, 0.0, -0.048] },
  },
  emperor_penguin: {
    hat: { offset: [0, 0.004, 0.012], scale: [0.96, 0.96, 0.96] },
    eyewear: { offset: [0, 0.010, 0.028], scale: [1.00, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.014], scale: [1.10, 1.0, 1.08] },
    outfit: { scale: [1.13, 1.02, 1.11], hideSleeves: true },
    cape: { offset: [0, 0.0, -0.052] },
    prop: { worldGrip: [0.555, 0.340, 0.165] },
  },
  corgi: {
    hat: { offset: [0, -0.016, 0.046], scale: [0.87, 0.91, 0.90] },
    eyewear: { offset: [0, -0.016, 0.012], scale: [1.05, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.010], scale: [1.06, 1.0, 1.05] },
    outfit: { scale: [1.10, 1.02, 1.09] },
    cape: { offset: [0, 0.0, -0.035] },
  },
  cairn_turtle: {
    hat: { offset: [0, -0.036, 0.010], scale: [1.02, 0.98, 1.00] },
    eyewear: { offset: [0, -0.018, 0.006], scale: [1.04, 1.0, 1.0] },
    neck: { offset: [0, -0.014, 0.014], scale: [1.08, 1.0, 1.06] },
    outfit: { scale: [1.11, 1.02, 1.10] },
    cape: { offset: [0, 0.0, -0.268] },
  },
  cinder_drake: {
    hat: { offset: [0, -0.016, 0.044], scale: [0.87, 0.91, 0.90] },
    eyewear: { offset: [0, -0.016, 0.014], scale: [1.05, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.012], scale: [1.07, 1.0, 1.06] },
    outfit: { scale: [1.10, 1.02, 1.09] },
    cape: { offset: [0, 0.0, -0.155] },
  },
  storm_jellyfish: {
    hat: { offset: [0, -0.048, 0.010], scale: [1.08, 0.98, 1.04] },
    eyewear: { offset: [0, -0.016, 0.012], scale: [1.12, 1.0, 1.0] },
    neck: { offset: [0, -0.050, 0.052], scale: [1.07, 1.0, 1.05] },
    outfit: { scale: [1.10, 1.02, 1.09] },
    cape: { offset: [0, 0.0, -0.055] },
  },
  bandit_raccoon: {
    hat: { offset: [0, -0.016, 0.038], scale: [0.89, 0.92, 0.90] },
    eyewear: { offset: [0, -0.016, 0.008], scale: [1.08, 1.0, 1.0] },
    neck: { offset: [0, -0.014, 0.022], scale: [1.08, 1.0, 1.07] },
    outfit: { scale: [1.11, 1.02, 1.10] },
    cape: { offset: [0, 0.0, -0.042] },
  },
  mimic_octopus: {
    hat: { offset: [0, -0.006, 0.010], scale: [1.04, 1.0, 1.02] },
    eyewear: { offset: [0, -0.016, 0.010], scale: [1.07, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.010], scale: [1.06, 1.0, 1.05] },
    outfit: { scale: [1.10, 1.02, 1.09] },
    cape: { offset: [0, 0.0, -0.040] },
  },
  prism_frog: {
    hat: { offset: [0, -0.020, 0.056], scale: [0.86, 0.90, 0.88] },
    eyewear: { offset: [0, -0.014, 0.010], scale: [1.08, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.012], scale: [1.08, 1.0, 1.06] },
    outfit: { scale: [1.12, 1.02, 1.10] },
    cape: { offset: [0, 0.0, -0.058] },
  },
  march_hare: {
    hat: { offset: [0, -0.004, 0.072], scale: [0.84, 0.90, 0.86] },
    eyewear: { offset: [0, -0.016, 0.010], scale: [1.05, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.012], scale: [1.08, 1.0, 1.06] },
    outfit: { scale: [1.12, 1.02, 1.10] },
    cape: { offset: [0, 0.0, -0.045] },
  },
  snap_viper: {
    hat: { offset: [0, -0.042, 0.014], scale: [1.04, 0.98, 1.02] },
    eyewear: { offset: [0, -0.016, 0.010], scale: [1.09, 1.0, 1.0] },
    neck: { offset: [0, -0.012, 0.012], scale: [1.07, 1.0, 1.06] },
    outfit: { scale: [1.10, 1.02, 1.09] },
    cape: { offset: [0, 0.0, -0.040] },
  },
};

export function getCharacter3DProfile(id: RigCharacterId): Character3DProfile {
  return CHARACTER_3D_PROFILES[id] ?? CHARACTER_3D_PROFILES.axolotl;
}

export function getCharacter3DCosmeticFit(id: RigCharacterId): Character3DCosmeticFit {
  return CHARACTER_3D_COSMETIC_FITS[id] ?? {};
}
