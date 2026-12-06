import { MANNEQUIN, MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Sleepy Sloth — Cozy Warm-Taupe Mochi Sloth with Heart Face Mask & 3 Curved Cream Claws (Phase 4 Rig)
 *
 * Pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Cozy warm taupe-mocha gumdrop coat (`#BC9E82`), creamy heart-shaped facial disc (`#F5EDE0`),
 *   iconic warm cocoa-brown diagonal sloth eye bands (`#7A6352`), sleepy half-lidded eyes, dark
 *   oval nose on soft taupe muzzle pad, and zero default clothes!
 * - Smooth earless domed sloth crown (`hat.earMode: 'front'`) so all 17 Style Store hats (especially
 *   the Sleepy Nightcap!) nestle seamlessly!
 * - Unmistakable 3 curved ivory-cream sloth claws on every arm gesture & grounded sitting feet at `y=91.5`!
 */

/* ========================================================================== */
/* 1. PALETTE & SLOTH CLAW GRADIENTS                                          */
/* ========================================================================== */

const PALETTE = {
  lit: '#D3B9A0',             // Warm sunlit oat-taupe highlight
  base: '#BC9E82',            // Signature cozy taupe-mocha sloth fur (matching doc ref!)
  shadow: '#997C62',          // Soft toasted-taupe cel shadow
  secondaryLit: '#FFFDF8',    // Bright cream highlight
  secondary: '#F5EDE0',       // Creamy heart facial disc & signature 3 curved sloth claws
  secondaryShadow: '#DCD0BE', // Warm cream cel shadow
  accent: '#C5AF9B',          // Soft warm-beige snout pad under dark button nose
  marking: '#7A6352',         // Iconic warm cocoa-brown diagonal sloth eye bands
  cheek: MOCHI_BLUSH,         // Warm dusty-rose plush cheek blush
  iris: MOCHI_INK,
  lidFill: '#7A6352',
  stroke: MOCHI_INK,
} as const;

const SLOTH_SHADOW = '#967A60';
const SLOTH_PAW_GRADIENT = {
  lit: '#C9AD93',
  base: '#BC9E82',
  shadow: '#9A7D64',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 40.4,
    eyeSpan: 24,        // Centered cleanly inside both warm cocoa diagonal sloth eye bands!
    templeX: 24,
    rightTempleX: 76,
    angle: 0,
    eyeRadius: 4.1,
  },
  hat: {
    x: 50,
    y: 21.2,
    bandWidth: 34,      // Smooth domed sloth crown — nightcap fits like a dream!
    angle: 0,
    earMode: 'front',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 40,
  },
  torso: {
    x: 50,
    y: 73.2,
    width: 60,          // Cozy bell-shaped plump sloth body
    height: 31,
  },
  handR: {
    x: 82.0,
    y: 74.2,
    angle: 14,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 49.0,
    scale: 0.86,
    kind: 'mammal',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Heart Facial Disc + Diagonal Cocoa Sloth Eye Bands!)   */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Smooth cozy warm-taupe gumdrop sloth head (`x=22.0..78.0, y=21.2..58.2`)
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.0 21.2, 74.8 29.0, 76.8 41.2 C 77.8 48.2, 74.8 54.4, 68.4 57.2 C 63.0 58.2, 56.8 58.4, 50 58.4 C 43.2 58.4, 37.0 58.2, 31.6 57.2 C 25.2 54.4, 22.2 48.2, 23.2 41.2 C 25.2 29.0, 36.0 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked contour framing smooth sloth crown & sides
  {
    kind: 'path',
    d: 'M 31.6 57.2 C 25.2 54.4, 22.2 48.2, 23.2 41.2 C 25.2 29.0, 36.0 21.2, 50 21.2 C 64.0 21.2, 74.8 29.0, 76.8 41.2 C 77.8 48.2, 74.8 54.4, 68.4 57.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft sunlit highlight pill on upper-left crown
  {
    kind: 'ellipse',
    cx: 41.4,
    cy: 25.2,
    rx: 4.0,
    ry: 1.5,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.42,
    transform: 'rotate(-18 41.4 25.2)',
    skipInSilhouette: true,
  },
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.0 21.2, 74.8 29.0, 76.8 41.2 C 77.8 48.2, 74.8 54.4, 68.4 57.2 C 63.0 58.2, 56.8 58.4, 50 58.4 C 43.2 58.4, 37.0 58.2, 31.6 57.2 C 25.2 54.4, 22.2 48.2, 23.2 41.2 C 25.2 29.0, 36.0 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 30.8 52.8 C 39.6 57.6, 60.4 57.6, 69.2 52.8 C 60.4 55.8, 39.6 55.8, 30.8 52.8 Z',
    fill: SLOTH_SHADOW,
    opacity: 0.4,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 38.0 24.6 C 42.4 22.8, 48.0 22.2, 53.6 22.8',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 1.9,
    opacity: 0.38,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // 1. Creamy heart/apple-shaped sloth facial disc (`facePlane: true`, exact doc ref!)
  {
    kind: 'path',
    d: 'M 50 31.4 C 46.8 28.0, 32.8 27.6, 27.8 38.0 C 25.2 44.0, 27.6 52.4, 36.4 55.2 C 41.2 56.6, 45.6 56.8, 50 56.8 C 54.4 56.8, 58.8 56.6, 63.6 55.2 C 72.4 52.4, 74.8 44.0, 72.2 38.0 C 67.2 27.6, 53.2 28.0, 50 31.4 Z',
    fill: 'secondary',
    stroke: '#8B7360',
    strokeWidth: 1.35,
    lineJoin: 'round',
    skipInSilhouette: true,
    facePlane: true,
  },
  // 2. Iconic warm cocoa-brown diagonal sloth eye-mask bands framing left (38, 40.4) & right (62, 40.4) eyes!
  {
    kind: 'path',
    d: 'M 27.6 46.8 C 26.8 41.6, 30.4 35.8, 36.8 35.2 C 42.2 34.8, 45.6 38.0, 44.8 41.8 C 44.0 44.8, 39.2 46.4, 34.4 47.4 C 30.8 48.2, 28.0 48.4, 27.6 46.8 Z',
    fill: 'marking',
    stroke: 'none',
    skipInSilhouette: true,
    facePlane: true,
  },
  {
    kind: 'path',
    d: 'M 72.4 46.8 C 73.2 41.6, 69.6 35.8, 63.2 35.2 C 57.8 34.8, 54.4 38.0, 55.2 41.8 C 56.0 44.8, 60.8 46.4, 65.6 47.4 C 69.2 48.2, 72.0 48.4, 72.4 46.8 Z',
    fill: 'marking',
    stroke: 'none',
    skipInSilhouette: true,
    facePlane: true,
  },
  // 3. Soft warm-taupe circular muzzle pad right under the dark button nose
  {
    kind: 'ellipse',
    cx: 50,
    cy: 47.2,
    rx: 5.8,
    ry: 4.5,
    fill: 'accent',
    opacity: 0.78,
    skipInSilhouette: true,
    facePlane: true,
  },
];

const EAR_BACK: readonly RigShapeSpec[] = [];
const EAR_FRONT: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 4. SNOUT OVERLAY (Cute Glossy Dark-Espresso Oval Sloth Button Nose!)       */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 50,
    cy: 45.0,
    rx: 3.3,
    ry: 2.05,
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 48.9,
    cy: 44.3,
    rx: 0.95,
    ry: 0.45,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.6,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Tiny Cozy Tucked Fluffy Sloth Tail Nub!)                          */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 73.2 80.4 C 77.6 79.6, 80.2 82.8, 78.6 85.4 C 77.0 87.6, 73.6 87.2, 71.8 85.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 6. COZY WARM-TAUPE BELL-SHAPED SLOTH TORSO                                 */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Cozy warm-taupe gumdrop sloth body (`x=19.4..80.6, y=54.6..90.0`)
  {
    kind: 'path',
    d: 'M 29.8 54.6 C 21.0 62.0, 18.8 76.2, 24.4 84.8 C 29.4 89.2, 38.8 90.0, 50 90.0 C 61.2 90.0, 70.6 89.2, 75.6 84.8 C 81.2 76.2, 79.0 62.0, 70.2 54.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft warm-taupe cel shadow along lower-right flank
  {
    kind: 'path',
    d: 'M 72.0 60.0 C 78.8 68.4, 78.2 81.0, 71.4 86.2 C 64.6 89.4, 48.0 89.6, 38.6 88.2 C 54.2 88.2, 67.4 84.0, 71.6 74.8 C 73.4 70.2, 73.2 64.4, 72.0 60.0 Z',
    fill: SLOTH_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  // Gentle cream-tinted belly warmth
  {
    kind: 'ellipse',
    cx: 50,
    cy: 74.6,
    rx: 15.2,
    ry: 10.6,
    fill: '#CEB298',
    opacity: 0.52,
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 7. SEAMLESS 2-SEGMENT ARMS + SIGNATURE 3 CURVED CREAM SLOTH CLAWS!         */
/* ========================================================================== */

function buildSlothUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 22.0;
  const ex = 50 + side * 27.8;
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

function buildSlothClaws(xp: (dx: number) => number, baseY: number, spread = 0): readonly RigShapeSpec[] {
  // 3 unmistakable curved ivory-cream sloth claws (exact doc silhouette!)
  return [
    {
      kind: 'path',
      d: `M ${xp(2.2)} ${baseY - 1.2} Q ${xp(5.8 + spread)} ${baseY - 0.8} ${xp(6.8 + spread)} ${baseY + 1.0} Q ${xp(4.6 + spread * 0.5)} ${baseY + 1.4} ${xp(1.8)} ${baseY + 0.4} Z`,
      fill: 'secondary',
      stroke: 'stroke',
      strokeWidth: 1.55,
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(1.4)} ${baseY + 0.4} Q ${xp(5.0 + spread)} ${baseY + 1.4} ${xp(5.8 + spread)} ${baseY + 3.2} Q ${xp(3.6 + spread * 0.5)} ${baseY + 3.2} ${xp(0.6)} ${baseY + 1.6} Z`,
      fill: 'secondary',
      stroke: 'stroke',
      strokeWidth: 1.55,
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(0.2)} ${baseY + 1.6} Q ${xp(3.4 + spread)} ${baseY + 3.0} ${xp(3.8 + spread)} ${baseY + 4.8} Q ${xp(1.8)} ${baseY + 4.4} ${xp(-0.8)} ${baseY + 2.4} Z`,
      fill: 'secondary',
      stroke: 'stroke',
      strokeWidth: 1.55,
      lineJoin: 'round',
    },
  ];
}

function buildSlothForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 27.8;
  const px = 50 + side * 31.8;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const elbowBridge: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 69.0, r: 3.95, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.6 C ${xp(1.8)} 68.0, ${xp(3.2)} 70.6, ${xp(2.2)} 73.4 L ${xp(-2.4)} 75.4 C ${xp(-3.8)} 74.0, ${x(-2.8)} 73.2, ${x(-1.8)} 72.8 Z`,
      gradient: SLOTH_PAW_GRADIENT,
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

  if (gesture === 'fist' || gesture === 'guard') {
    const d = `M ${xp(2.8)} 71.8 C ${xp(5.2)} 73.6, ${xp(5.0)} 77.6, ${xp(2.4)} 78.2 L ${xp(-0.2)} 78.4 C ${xp(-3.0)} 78.4, ${xp(-4.0)} 76.2, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: SLOTH_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
      ...buildSlothClaws(xp, 75.4, -0.8),
    ];
  }

  if (gesture === 'point') {
    const d = `M ${xp(2.8)} 71.8 C ${xp(5.0)} 73.4, ${xp(4.8)} 76.0, ${xp(2.6)} 76.8 C ${xp(0.4)} 77.6, ${xp(-3.4)} 76.6, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: SLOTH_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
      // Extended pointing cream sloth claw!
      {
        kind: 'path',
        d: `M ${xp(1.8)} 74.8 Q ${xp(5.6)} 77.2 ${xp(6.8)} 81.2 Q ${xp(3.8)} 80.6 ${xp(0.8)} 76.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 1.75,
        lineJoin: 'round',
      },
    ];
  }

  const spread = gesture === 'wave' ? 1.1 : 0;
  const d = `M ${xp(2.8)} 71.8 C ${xp(4.8)} 73.8, ${xp(4.0)} 77.0, ${xp(1.0)} 77.4 C ${xp(-1.4)} 77.8, ${xp(-3.4)} 76.4, ${xp(-2.6)} 75.0`;
  return [
    ...elbowBridge,
    ...buildSlothClaws(xp, 75.0, spread),
    { kind: 'path', d: `${d} Z`, gradient: SLOTH_PAW_GRADIENT, stroke: 'none' },
    { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.limb, lineCap: 'round', lineJoin: 'round' },
  ];
}

const ARM_BACK = buildSlothUpperArm(-1);
const ARM_FRONT = buildSlothUpperArm(1);
const FOREARM_BACK = buildSlothForearm(-1, 'rest');
const FOREARM_FRONT = buildSlothForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildSlothForearm(-1, 'wave'),
  fist: buildSlothForearm(-1, 'fist'),
  clap: buildSlothForearm(-1, 'clap'),
  cheek: buildSlothForearm(-1, 'cheek'),
  point: buildSlothForearm(-1, 'point'),
  guard: buildSlothForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildSlothForearm(1, 'wave'),
  fist: buildSlothForearm(1, 'fist'),
  clap: buildSlothForearm(1, 'clap'),
  cheek: buildSlothForearm(1, 'cheek'),
  point: buildSlothForearm(1, 'point'),
  guard: buildSlothForearm(1, 'guard'),
};

/* ========================================================================== */
/* 8. GROUNDED COZY SLOTH FEET + 3 CURVED CREAM FOOT CLAWS (Flat y=91.5)      */
/* ========================================================================== */

const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 36.4, cy: 85.4, r: 4.8, fill: 'primary', stroke: 'none' },
  // 3 cute inward-pointing ivory cream sloth foot claws (exact doc ref!)
  {
    kind: 'path',
    d: 'M 41.2 86.0 Q 45.2 85.4 46.6 86.6 Q 44.4 87.6 41.2 87.4 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 41.4 87.6 Q 45.6 87.6 46.8 89.0 Q 44.2 89.8 41.0 89.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 40.8 89.4 Q 44.4 89.8 45.4 91.2 Q 42.8 91.6 39.8 90.6 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 30.8 84.8 C 30.0 89.4, 32.4 91.6, 37.0 91.6 C 41.2 91.6, 42.8 89.4, 42.2 85.0 Z',
    gradient: SLOTH_PAW_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 63.6, cy: 85.4, r: 4.8, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 58.8 86.0 Q 54.8 85.4 53.4 86.6 Q 55.6 87.6 58.8 87.4 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 58.6 87.6 Q 54.4 87.6 53.2 89.0 Q 55.8 89.8 59.0 89.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 59.2 89.4 Q 55.6 89.8 54.6 91.2 Q 57.2 91.6 60.2 90.6 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 69.2 84.8 C 70.0 89.4, 67.6 91.6, 63.0 91.6 C 58.8 91.6, 57.2 89.4, 57.8 85.0 Z',
    gradient: SLOTH_PAW_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 9. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const SLEEPY_SLOTH_RIG: CharacterAppearanceDef = {
  id: 'sleepy_sloth',
  name: 'Sleepy Sloth',
  tagline: 'Cozy warm-taupe mochi sloth with a creamy heart face mask, diagonal cocoa eye bands, and three curved claws',
  icon: 'caro-asercion/sloth',
  massClass: 'heavy',
  defaultEyeStyle: 'sleepy_lids',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 3100,
    breathIntensity: 0.034,
    tailCycleMs: 2400,
    tailWagDeg: 6,
    earSwayDeg: 3,
    idleTiltDeg: 1.6,
  },
  personality: {
    tempoScale: 0.84,
    squashElasticity: 1.18,
    secondaryStiffness: 0.8,
    secondaryDamping: 0.94,
    idleQuirk: 'sloth_cozy_doze',
    defaultAdditiveTilt: -0.6,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    armBack: { x: 28.0, y: 64.0 },
    forearmBack: { x: 22.2, y: 69.0 },
    armFront: { x: 72.0, y: 64.0 },
    forearmFront: { x: 77.8, y: 69.0 },
    legBack: { x: 36.4, y: 86.5 },
    legFront: { x: 63.6, y: 86.5 },
    tail: { x: 74, y: 82 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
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
