import { MANNEQUIN, MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Plump Pig — Rosy-Pink Mochi Piglet with Folded Floppy Ears, Oval Snout & Curly Tail (Phase 4 Rig)
 *
 * Pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Ultra-plump soft rosy-pink coat (`#F4C5C6`) with glossy crown highlight pill, warm blush-pink
 *   shading (`#DEA2A6`), and zero default clothes!
 * - Folded-forward floppy triangle pig ears (`EAR_BACK`/`EAR_FRONT`) with `hat.earMode: 'between'`
 *   so every Style Store hat sits snugly on the crown!
 * - Iconic oval rosy-coral pig snout (`SNOUT_OVERLAY`) with twin crisp nostrils, big goofy-cute
 *   `googly_wide` eyes, cute cleft brown-taupe hooves (`#926E68`) on all arms/gestures & feet, and
 *   an unmistakable springy spiral curly pink pig tail!
 */

/* ========================================================================== */
/* 1. PALETTE & PIGGY HOOF GRADIENTS                                          */
/* ========================================================================== */

const PALETTE = {
  lit: '#FCE1E2',             // Sunlit baby-pink crown highlight
  base: '#F4C5C6',            // Iconic rosy mochi piglet pink (matching doc ref!)
  shadow: '#DEA2A6',          // Soft rose-mauve cel bounce shadow
  secondaryLit: '#FFF5F5',    // Bright cream-pink belly highlight
  secondary: '#FADADB',       // Soft pale-blush belly & snout highlight
  secondaryShadow: '#E3B0B2', // Warm blush cel shadow
  accent: '#E99F9A',          // Plump rosy-coral oval pig snout
  marking: '#926E68',         // Warm cocoa-taupe cleft pig hooves / trotters
  cheek: MOCHI_BLUSH,         // Rosy plush cheek blush
  iris: MOCHI_INK,
  lidFill: '#EAB3B5',
  stroke: MOCHI_INK,
} as const;

const PIG_SHADOW = '#DCA0A4';
const HOOF_GRADIENT = {
  lit: '#A9847D',
  base: '#926E68',
  shadow: '#74544F',
} as const;

const PIG_WRIST_GRADIENT = {
  lit: '#F4C5C6',
  base: '#F4C5C6',
  shadow: '#E5B2B5',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 39.8,
    eyeSpan: 24,        // Wide goofy adorable eyes framing the iconic pink oval pig snout!
    templeX: 22,
    rightTempleX: 78,
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 36,
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 40,
  },
  torso: {
    x: 50,
    y: 73.2,
    width: 60,          // Extra-plump round mochi piggy body!
    height: 31,
  },
  handR: {
    x: 82.0,
    y: 74.0,
    angle: 16,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 50.8,            // Tucked adorably right under the rosy oval pig snout!
    scale: 0.84,
    kind: 'mammal',
  },
};

/* ========================================================================== */
/* 3. HEAD & BACK HEAD (Ultra-Round Plush Rosy Piggy Dumpling!)               */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump rounded chubby-cheeked piglet head (`x=20.2..79.8, y=21.2..58.2`)
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.2 21.2, 74.4 28.4, 76.0 37.8 C 78.6 41.0, 79.8 44.6, 78.8 48.2 C 76.2 54.4, 65.0 58.2, 50 58.2 C 35.0 58.2, 23.8 54.4, 21.2 48.2 C 20.2 44.6, 21.4 41.0, 24.0 37.8 C 25.6 28.4, 35.8 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked contour framing crown & chubby rosy cheeks
  {
    kind: 'path',
    d: 'M 32.8 55.6 C 26.2 53.4, 22.4 50.8, 21.2 48.2 C 20.2 44.6, 21.4 41.0, 24.0 37.8 C 25.6 28.4, 35.8 21.2, 50 21.2 C 64.2 21.2, 74.4 28.4, 76.0 37.8 C 78.6 41.0, 79.8 44.6, 78.8 48.2 C 77.6 50.8, 73.8 53.4, 67.2 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Glossy soft cream crown highlight pill (matching doc pig!)
  {
    kind: 'ellipse',
    cx: 41.2,
    cy: 25.6,
    rx: 4.8,
    ry: 1.75,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.78,
    transform: 'rotate(-18 41.2 25.6)',
    skipInSilhouette: true,
  },
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.2 21.2, 74.4 28.4, 76.0 37.8 C 78.6 41.0, 79.8 44.6, 78.8 48.2 C 76.2 54.4, 65.0 58.2, 50 58.2 C 35.0 58.2, 23.8 54.4, 21.2 48.2 C 20.2 44.6, 21.4 41.0, 24.0 37.8 C 25.6 28.4, 35.8 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 29.8 52.6 C 39.2 57.6, 60.8 57.6, 70.2 52.6 C 60.8 55.8, 39.2 55.8, 29.8 52.6 Z',
    fill: PIG_SHADOW,
    opacity: 0.42,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 37.2 24.8 C 42.0 22.8, 48.0 22.2, 54.0 22.8',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 2.0,
    opacity: 0.54,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Subtle right-side rose shading crescent & warm chin crease
  {
    kind: 'path',
    d: 'M 73.2 34.4 C 78.4 41.0, 77.6 50.8, 69.2 55.0 C 73.8 50.0, 74.8 41.2, 73.2 34.4 Z',
    fill: PIG_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 35.2 55.8 C 41.6 58.2, 58.4 58.2, 64.8 55.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.45,
    opacity: 0.56,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Adorable Folded-Forward Floppy Triangle Piggy Ears!)              */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Folded floppy left pig ear perched at crown corner (`x=21..39, y=17..32`)
  {
    kind: 'path',
    d: 'M 38.4 23.4 C 35.6 17.6, 30.8 17.2, 27.0 20.6 C 24.6 22.8, 21.8 23.6, 22.0 27.6 C 22.2 31.2, 24.8 32.8, 28.4 31.6 C 31.8 30.4, 34.0 26.8, 35.2 24.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.75,
    lineJoin: 'round',
  },
  // Soft folded inner ear shadow & crease tick (matching doc pig!)
  {
    kind: 'path',
    d: 'M 34.2 24.2 C 31.4 26.8, 28.4 29.8, 25.0 30.2 C 26.2 27.6, 29.0 25.0, 32.2 23.4 Z',
    fill: PIG_SHADOW,
    opacity: 0.65,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 34.4 24.0 C 31.8 26.2, 30.0 28.8, 28.6 31.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.85,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 61.6 23.4 C 64.4 17.6, 69.2 17.2, 73.0 20.6 C 75.4 22.8, 78.2 23.6, 78.0 27.6 C 77.8 31.2, 75.2 32.8, 71.6 31.6 C 68.2 30.4, 66.0 26.8, 64.8 24.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.75,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 65.8 24.2 C 68.6 26.8, 71.6 29.8, 75.0 30.2 C 73.8 27.6, 71.0 25.0, 67.8 23.4 Z',
    fill: PIG_SHADOW,
    opacity: 0.65,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 65.6 24.0 C 68.2 26.2, 70.0 28.8, 71.4 31.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.85,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Iconic Rosy-Coral Oval Pig Snout + Vertical Nostrils!)   */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 50,
    cy: 45.6,
    rx: 7.4,
    ry: 4.5,
    fill: 'accent',
    stroke: 'stroke',
    strokeWidth: 2.15,
    skipInSilhouette: true,
  },
  // Soft pale-pink top sheen across snout bridge
  {
    kind: 'ellipse',
    cx: 48.2,
    cy: 43.3,
    rx: 3.1,
    ry: 0.9,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.55,
    skipInSilhouette: true,
  },
  // Twin vertical pill nostrils (signature doc pig look!)
  {
    kind: 'ellipse',
    cx: 47.4,
    cy: 45.8,
    rx: 1.15,
    ry: 2.0,
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 52.6,
    cy: 45.8,
    rx: 1.15,
    ry: 2.0,
    fill: 'stroke',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Springy Spiral Curly Pink Piggy Tail!)                            */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Thick inked outline base loop -> soft pink fill -> crisp re-inked curl (`x=74..94, y=71..84`)
  {
    kind: 'path',
    d: 'M 74.6 80.2 C 80.2 82.8, 86.2 80.4, 86.4 76.2 C 86.6 73.2, 83.2 72.4, 82.2 75.0 C 81.4 77.4, 84.4 81.0, 89.2 80.6 C 91.6 80.4, 93.4 78.8, 94.2 77.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 5.4,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 74.6 80.2 C 80.2 82.8, 86.2 80.4, 86.4 76.2 C 86.6 73.2, 83.2 72.4, 82.2 75.0 C 81.4 77.4, 84.4 81.0, 89.2 80.6 C 91.6 80.4, 93.4 78.8, 94.2 77.0',
    fill: 'none',
    stroke: 'primary',
    strokeWidth: 2.2,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. EXTRA-ROUND ROSY MOCHI PIGGY TORSO                                      */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Ultra-round plush pink piggy body (`x=20..80, y=55.0..90.0`)
  {
    kind: 'path',
    d: 'M 30.2 55.0 C 21.4 61.6, 19.2 75.2, 24.4 84.2 C 29.2 89.0, 38.8 90.0, 50 90.0 C 61.2 90.0, 70.8 89.0, 75.6 84.2 C 80.8 75.2, 78.6 61.6, 69.8 55.0 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft rose cel-shadow along lower-right curve
  {
    kind: 'path',
    d: 'M 71.4 60.0 C 78.0 68.0, 77.6 80.6, 71.0 86.0 C 64.4 89.4, 48.0 89.6, 38.4 88.2 C 54.0 88.2, 67.2 84.0, 71.2 74.6 C 72.8 70.0, 72.6 64.2, 71.4 60.0 Z',
    fill: PIG_SHADOW,
    opacity: 0.42,
    skipInSilhouette: true,
  },
  // Soft lighter blush-pink tummy glow
  {
    kind: 'ellipse',
    cx: 50,
    cy: 75.2,
    rx: 16.5,
    ry: 11.4,
    fill: 'secondary',
    opacity: 0.62,
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 8. SEAMLESS 2-SEGMENT ARMS + CUTE CLEFT BROWN-TAUPE PIGGY TROTTERS         */
/* ========================================================================== */

function buildPigUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 22.0;
  const ex = 50 + side * 28.0;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 64.0, r: 4.5, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-2.4)} 60.6 L ${xe(1.8)} 65.2 A 4.0 4.0 0 0 ${side > 0 ? 1 : 0} ${xe(-2.0)} 72.8 L ${x(-3.0)} 67.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 69.0, r: 4.0, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(1.6)} 60.2 C ${x(5.0)} 61.8, ${xe(-0.4)} 63.8, ${xe(2.0)} 65.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 68.6 C ${x(1.2)} 70.4, ${xe(-3.4)} 71.8, ${xe(-1.8)} 72.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.1,
      lineCap: 'round',
    },
  ];
}

function buildPigForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 28.0;
  const px = 50 + side * 32.0;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const elbowBridge: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 69.0, r: 3.95, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.6 C ${xp(1.8)} 68.0, ${xp(3.2)} 70.6, ${xp(2.2)} 73.4 L ${xp(-2.4)} 75.4 C ${xp(-3.8)} 74.0, ${x(-2.8)} 73.4, ${x(-1.8)} 72.8 Z`,
      gradient: PIG_WRIST_GRADIENT,
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.8 C ${xp(1.2)} 67.6, ${xp(2.8)} 69.8, ${xp(2.8)} 71.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 72.8 C ${xp(-2.8)} 73.6, ${xp(-3.2)} 74.4, ${xp(-2.6)} 75.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.15,
      lineCap: 'round',
    },
  ];

  // Cute cleft trotter hoof shape customized cleanly per Klei gesture!
  if (gesture === 'wave' || gesture === 'clap') {
    const d = `M ${xp(2.8)} 71.8 C ${xp(5.6)} 73.8, ${xp(5.0)} 77.6, ${xp(2.4)} 78.2 L ${xp(1.2)} 76.2 L ${xp(0.0)} 78.4 C ${xp(-2.6)} 78.2, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: HOOF_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
    ];
  }

  if (gesture === 'fist' || gesture === 'guard') {
    const d = `M ${xp(2.8)} 71.8 C ${xp(5.2)} 73.6, ${xp(5.0)} 77.6, ${xp(2.6)} 78.4 L ${xp(-0.2)} 78.6 C ${xp(-3.0)} 78.6, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: HOOF_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.4, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(1.2)} 78.2 L ${xp(1.0)} 75.6`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.5,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'point') {
    const d = `M ${xp(2.8)} 71.8 C ${xp(5.0)} 73.4, ${xp(4.8)} 76.2, ${xp(3.0)} 77.0 L ${xp(3.6)} 80.4 C ${xp(3.4)} 81.8, ${xp(1.6)} 82.0, ${xp(1.0)} 80.4 L ${xp(0.0)} 77.2 C ${xp(-2.2)} 77.4, ${xp(-3.8)} 76.2, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: HOOF_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
    ];
  }

  // Default 'rest' & 'cheek': signature V-cleft cocoa-taupe piggy hoof!
  const d = `M ${xp(2.8)} 71.6 C ${xp(4.8)} 73.8, ${xp(4.2)} 76.8, ${xp(2.0)} 77.6 L ${xp(0.8)} 75.6 L ${xp(-0.4)} 77.8 C ${xp(-2.2)} 77.8, ${xp(-3.4)} 76.4, ${xp(-2.6)} 74.8`;
  return [
    ...elbowBridge,
    { kind: 'path', d: `${d} Z`, gradient: HOOF_GRADIENT, stroke: 'none' },
    { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.limb, lineCap: 'round', lineJoin: 'round' },
  ];
}

const ARM_BACK = buildPigUpperArm(-1);
const ARM_FRONT = buildPigUpperArm(1);
const FOREARM_BACK = buildPigForearm(-1, 'rest');
const FOREARM_FRONT = buildPigForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildPigForearm(-1, 'wave'),
  fist: buildPigForearm(-1, 'fist'),
  clap: buildPigForearm(-1, 'clap'),
  cheek: buildPigForearm(-1, 'cheek'),
  point: buildPigForearm(-1, 'point'),
  guard: buildPigForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildPigForearm(1, 'wave'),
  fist: buildPigForearm(1, 'fist'),
  clap: buildPigForearm(1, 'clap'),
  cheek: buildPigForearm(1, 'cheek'),
  point: buildPigForearm(1, 'point'),
  guard: buildPigForearm(1, 'guard'),
};

/* ========================================================================== */
/* 9. GROUNDED CLEFT COCOA-TAUPE PIGGY HOOVES (Flat y=91.5)                   */
/* ========================================================================== */

const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 36.8, cy: 85.4, r: 4.8, fill: 'primary', stroke: 'none' },
  // Iconic V-cleft brown-taupe sitting pig trotter (matching doc pig!)
  {
    kind: 'path',
    d: 'M 32.0 84.4 C 31.0 89.2, 33.2 91.6, 37.0 91.6 C 40.8 91.6, 42.8 89.4, 42.2 84.4 L 39.2 83.2 L 37.2 85.4 L 35.0 83.2 Z',
    gradient: HOOF_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 63.2, cy: 85.4, r: 4.8, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 68.0 84.4 C 69.0 89.2, 66.8 91.6, 63.0 91.6 C 59.2 91.6, 57.2 89.4, 57.8 84.4 L 60.8 83.2 L 62.8 85.4 L 65.0 83.2 Z',
    gradient: HOOF_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 10. EXPORT CHARACTER DEFINITION                                            */
/* ========================================================================== */

export const PLUMP_PIG_RIG: CharacterAppearanceDef = {
  id: 'plump_pig',
  name: 'Plump Pig',
  tagline: 'Ultra-plump rosy mochi piglet with folded floppy ears, oval snout, cleft trotters, and a springy curly tail',
  icon: 'lorc/pig-face',
  massClass: 'heavy',
  defaultEyeStyle: 'googly_wide',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1950,
    breathIntensity: 0.042,
    tailCycleMs: 1100,
    tailWagDeg: 14,
    earSwayDeg: 7,
    idleTiltDeg: 2.0,
  },
  personality: {
    tempoScale: 1.06,
    squashElasticity: 1.24,
    secondaryStiffness: 0.96,
    secondaryDamping: 0.85,
    idleQuirk: 'pig_snout_wiggle',
    defaultAdditiveTilt: 0.6,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 32, y: 24 },
    earFront: { x: 68, y: 24 },
    armBack: { x: 28.0, y: 64.0 },
    forearmBack: { x: 22.0, y: 69.0 },
    armFront: { x: 72.0, y: 64.0 },
    forearmFront: { x: 78.0, y: 69.0 },
    legBack: { x: 36.8, y: 86.5 },
    legFront: { x: 63.2, y: 86.5 },
    tail: { x: 75, y: 79 },
  },
  faceCrop: { cx: 50, cy: 37, scale: 1.32 },
  parts: {
    head: HEAD,
    headBack: HEAD_BACK,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    snoutOverlay: SNOUT_OVERLAY,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    forearmBack: FOREARM_BACK,
    armFront: ARM_FRONT,
    forearmFront: FOREARM_FRONT,
    pawGesturesBack: PAW_GESTURES_BACK,
    pawGesturesFront: PAW_GESTURES_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
