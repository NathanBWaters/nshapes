import { MANNEQUIN, MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Crafty Platypus — Slate Blue-Grey Mochi Platypus with Duckbill & Cross-Hatched Beaver Tail (Phase 4 Rig)
 *
 * Pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Cozy slate blue-grey teardrop mochi coat (`#8796A0`), pale silver-frost belly oval (`#D7DFE4`),
 *   deeper slate-charcoal flattened duckbill (`#5D6972`) with cute twin nostrils, goofy-wide alert
 *   eyes, webbed slate flippers & feet, and an iconic broad cross-hatched flat beaver-platypus tail!
 * - Smooth bare earless crown (`hat.earMode: 'front'`) so all 17 Style Store hats (especially the
 *   Tiny Green Fedora!) sit cleanly on top with zero default clothes!
 * - Volumetric slate `HEAD_BACK` for crisp 360° spins + all 6 Klei webbed-flipper gestures!
 */

/* ========================================================================== */
/* 1. PALETTE & SLATE FLIPPER GRADIENTS                                       */
/* ========================================================================== */

const PALETTE = {
  lit: '#A3B2BC',             // Soft sunlit blue-slate highlight
  base: '#8796A0',            // Signature slate blue-grey platypus coat (matching doc ref!)
  shadow: '#697882',          // Deep stormy-slate cel shadow
  secondaryLit: '#EFF4F7',    // Pale silver-white belly highlight
  secondary: '#D7DFE4',       // Soft icy-silver belly oval
  secondaryShadow: '#B4C0C8', // Cool silver-slate belly shadow
  accent: '#5D6972',          // Iconic dark slate-charcoal duckbill, webbed feet & beaver tail
  marking: '#424C54',         // Crisp cross-hatch tail & bill rim detail
  cheek: MOCHI_BLUSH,         // Warm coral-rose plush cheek blush
  iris: MOCHI_INK,
  lidFill: '#788791',
  stroke: MOCHI_INK,
} as const;

const SLATE_SHADOW = '#66757F';
const BILL_GRADIENT = {
  lit: '#74828C',
  base: '#5D6972',
  shadow: '#4A555E',
} as const;

const FLIPPER_GRADIENT = {
  lit: '#6E7C86',
  base: '#5D6972',
  shadow: '#475159',
} as const;

const PLATY_WRIST_GRADIENT = {
  lit: '#8796A0',
  base: '#75848E',
  shadow: '#5D6972',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#8796A0' },
    { offset: 0.45, color: '#8796A0' },
    { offset: 0.78, color: '#65727B' },
    { offset: 1, color: '#5D6972' },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 39.6,            // Perched cleanly above the broad duckbill (inside MANNEQUIN tolerance band!)
    eyeSpan: 24,
    templeX: 25,
    rightTempleX: 75,
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.2,
    bandWidth: 34,      // Smooth domed platypus crown — fedora sits like a dream!
    angle: 0,
    earMode: 'front',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 39,
  },
  torso: {
    x: 50,
    y: 73.2,
    width: 58,          // Plump slate-grey pear body with wide silver belly oval
    height: 31,
  },
  handR: {
    x: 81.8,
    y: 74.0,
    angle: 14,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 51.0,
    scale: 0.78,
    kind: 'beak_short', // Suppresses mammal whiskers so the broad sculpted duckbill shines!
  },
};

/* ========================================================================== */
/* 3. HEAD & BACK HEAD (Smooth Rounded Slate Teardrop Gumdrop!)               */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Smooth rounded slate teardrop head with cute gentle cheek fullness (`x=22.4..77.6, y=21.2..58.2`)
  {
    kind: 'path',
    d: 'M 50 21.2 C 63.0 21.2, 72.2 28.4, 74.2 38.6 C 76.2 41.4, 77.4 44.6, 76.4 48.2 C 74.4 54.4, 64.4 58.2, 50 58.2 C 35.6 58.2, 25.6 54.4, 23.6 48.2 C 22.6 44.6, 23.8 41.4, 25.8 38.6 C 27.8 28.4, 37.0 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked contour framing smooth crown & cheeks
  {
    kind: 'path',
    d: 'M 33.4 55.6 C 27.6 53.6, 24.4 50.8, 23.6 48.2 C 22.6 44.6, 23.8 41.4, 25.8 38.6 C 27.8 28.4, 37.0 21.2, 50 21.2 C 63.0 21.2, 72.2 28.4, 74.2 38.6 C 76.2 41.4, 77.4 44.6, 76.4 48.2 C 75.6 50.8, 72.4 53.6, 66.6 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft sunlit highlight pill on upper-left crown
  {
    kind: 'ellipse',
    cx: 41.6,
    cy: 25.6,
    rx: 4.2,
    ry: 1.65,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.44,
    transform: 'rotate(-18 41.6 25.6)',
    skipInSilhouette: true,
  },
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 63.0 21.2, 72.2 28.4, 74.2 38.6 C 76.2 41.4, 77.4 44.6, 76.4 48.2 C 74.4 54.4, 64.4 58.2, 50 58.2 C 35.6 58.2, 25.6 54.4, 23.6 48.2 C 22.6 44.6, 23.8 41.4, 25.8 38.6 C 27.8 28.4, 37.0 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 30.8 52.6 C 39.6 57.6, 60.4 57.6, 69.2 52.6 C 60.4 55.8, 39.6 55.8, 30.8 52.6 Z',
    fill: SLATE_SHADOW,
    opacity: 0.4,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 38.2 24.8 C 42.6 22.8, 48.0 22.2, 53.6 22.8',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 1.9,
    opacity: 0.36,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Gentle right-side slate contour shading
  {
    kind: 'path',
    d: 'M 71.2 34.4 C 75.8 41.0, 75.2 50.6, 68.0 54.8 C 72.2 49.8, 72.8 41.2, 71.2 34.4 Z',
    fill: SLATE_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
];

const EAR_BACK: readonly RigShapeSpec[] = [];
const EAR_FRONT: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 4. SNOUT OVERLAY (Iconic Broad Flattened Slate-Charcoal Duckbill!)         */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Soft under-bill cast shadow so the duckbill projects cleanly in 2.5D
  {
    kind: 'ellipse',
    cx: 50,
    cy: 52.8,
    rx: 8.6,
    ry: 1.8,
    fill: SLATE_SHADOW,
    opacity: 0.48,
    skipInSilhouette: true,
  },
  // Broad rounded-trapezoid platypus duckbill flaring smoothly at the lower rim (matching doc ref!)
  {
    kind: 'path',
    d: 'M 43.2 43.4 C 45.2 39.8, 54.8 39.8, 56.8 43.4 C 58.6 46.8, 60.8 48.8, 59.8 51.0 C 58.4 53.2, 54.6 53.4, 50 53.4 C 45.4 53.4, 41.6 53.2, 40.2 51.0 C 39.2 48.8, 41.4 46.8, 43.2 43.4 Z',
    gradient: BILL_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.35,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  // Crisp curved upper bill ridge line (signature doc detail!)
  {
    kind: 'path',
    d: 'M 44.4 43.0 C 47.4 41.6, 52.6 41.6, 55.6 43.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.45,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Subtle slate sheen on bill bridge
  {
    kind: 'ellipse',
    cx: 48.4,
    cy: 45.4,
    rx: 3.0,
    ry: 1.0,
    fill: '#97A6B0',
    opacity: 0.42,
    skipInSilhouette: true,
  },
  // Cute twin nostrils near the lower-center paddle of the duckbill
  {
    kind: 'ellipse',
    cx: 47.2,
    cy: 49.4,
    rx: 1.15,
    ry: 0.72,
    fill: 'stroke',
    transform: 'rotate(14 47.2 49.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 52.8,
    cy: 49.4,
    rx: 1.15,
    ry: 0.72,
    fill: 'stroke',
    transform: 'rotate(-14 52.8 49.4)',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Iconic Broad Cross-Hatched Flat Beaver-Platypus Paddle Tail!)     */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Broad flat rounded beaver-platypus paddle tail sweeping out right (`x=71..96, y=63..88`)
  {
    kind: 'path',
    d: 'M 71.2 86.2 C 81.8 87.2, 92.6 80.6, 95.6 71.4 C 97.4 65.4, 93.4 61.2, 87.0 62.6 C 80.6 64.0, 74.8 70.6, 71.2 78.6 Z',
    gradient: FLIPPER_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.75,
    lineJoin: 'round',
  },
  // Signature crisp diagonal cross-hatch grid lines across the paddle tail (exact doc art!)
  {
    kind: 'path',
    d: 'M 79.4 69.2 L 91.6 65.8 M 76.2 74.8 L 93.2 70.2 M 74.2 80.4 L 91.4 75.8 M 77.6 84.6 L 87.4 81.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.35,
    opacity: 0.78,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 81.4 65.8 L 85.4 81.8 M 86.4 63.8 L 90.0 77.6 M 76.8 72.4 L 80.2 84.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.35,
    opacity: 0.78,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Re-stroke crisp outer paddle contour cleanly above cross-hatch
  {
    kind: 'path',
    d: 'M 71.2 86.2 C 81.8 87.2, 92.6 80.6, 95.6 71.4 C 97.4 65.4, 93.4 61.2, 87.0 62.6 C 80.6 64.0, 74.8 70.6, 71.2 78.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.75,
    lineCap: 'round',
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 6. PLUMP SLATE PEAR TORSO & PALE SILVER BELLY OVAL                         */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump slate-grey pear body (`x=21..79, y=55.0..90.0`)
  {
    kind: 'path',
    d: 'M 30.8 55.0 C 22.6 61.8, 20.0 75.4, 24.8 84.2 C 29.4 89.0, 38.8 90.0, 50 90.0 C 61.2 90.0, 70.6 89.0, 75.2 84.2 C 80.0 75.4, 77.4 61.8, 69.2 55.0 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft stormy-slate cel shadow along lower-right flank
  {
    kind: 'path',
    d: 'M 70.8 60.0 C 77.2 68.0, 76.8 80.4, 70.6 85.8 C 64.4 89.2, 48.0 89.4, 38.6 88.2 C 53.8 88.2, 66.6 84.0, 70.6 74.6 C 72.2 70.0, 72.0 64.2, 70.8 60.0 Z',
    fill: SLATE_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  // Wide pale icy-silver belly oval (`#D7DFE4`)
  {
    kind: 'path',
    d: 'M 50 60.4 C 61.4 60.4, 68.8 67.2, 68.2 76.8 C 67.6 84.8, 60.0 88.6, 50 88.6 C 40.0 88.6, 32.4 84.8, 31.8 76.8 C 31.2 67.2, 38.6 60.4, 50 60.4 Z',
    fill: 'secondary',
    opacity: 0.96,
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 36.2 84.8 C 42.4 88.4, 57.6 88.4, 63.8 84.8 C 57.4 87.0, 42.6 87.0, 36.2 84.8 Z',
    fill: '#B6C2CA',
    opacity: 0.56,
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 7. SEAMLESS 2-SEGMENT ARMS + WEBBED SLATE PLATYPUS FLIPPERS                */
/* ========================================================================== */

function buildPlatypusUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 21.8;
  const ex = 50 + side * 27.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 64.0, r: 4.4, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-2.4)} 60.6 L ${xe(1.8)} 65.2 A 4.0 4.0 0 0 ${side > 0 ? 1 : 0} ${xe(-2.0)} 72.6 L ${x(-3.0)} 67.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 68.8, r: 3.9, fill: 'primary', stroke: 'none' },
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
      d: `M ${x(-1.8)} 68.4 C ${x(1.2)} 70.2, ${xe(-3.4)} 71.6, ${xe(-1.8)} 72.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.1,
      lineCap: 'round',
    },
  ];
}

function buildPlatypusForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 27.8;
  const px = 50 + side * 31.8;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const elbowBridge: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 68.8, r: 3.9, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.6 C ${xp(1.8)} 67.8, ${xp(3.2)} 70.4, ${xp(2.2)} 73.2 L ${xp(-2.4)} 75.2 C ${xp(-3.8)} 73.8, ${x(-2.8)} 73.2, ${x(-1.8)} 72.6 Z`,
      gradient: PLATY_WRIST_GRADIENT,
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
      d: `M ${x(-1.8)} 72.6 C ${xp(-2.8)} 73.6, ${xp(-3.2)} 74.4, ${xp(-2.6)} 75.0`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.15,
      lineCap: 'round',
    },
  ];

  // Signature 3-toed dark slate webbed flipper hand!
  if (gesture === 'fist' || gesture === 'guard') {
    const d = `M ${xp(2.8)} 71.8 C ${xp(5.2)} 73.6, ${xp(5.0)} 77.6, ${xp(2.4)} 78.2 L ${xp(-0.2)} 78.4 C ${xp(-3.0)} 78.4, ${xp(-4.0)} 76.2, ${xp(-2.6)} 75.0`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: FLIPPER_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-0.2)} 77.6 L ${xp(0.0)} 75.2 M ${xp(1.8)} 77.4 L ${xp(1.6)} 75.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'point') {
    const d = `M ${xp(2.8)} 71.8 C ${xp(5.0)} 73.4, ${xp(4.8)} 76.0, ${xp(3.0)} 76.8 L ${xp(4.0)} 80.6 C ${xp(3.6)} 82.0, ${xp(1.6)} 82.2, ${xp(1.0)} 80.4 L ${xp(0.0)} 77.2 C ${xp(-2.2)} 77.4, ${xp(-3.8)} 76.0, ${xp(-2.6)} 75.0`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: FLIPPER_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
    ];
  }

  // Scalloped 3-lobed dark slate webbed platypus flipper for rest / wave / clap / cheek!
  const spread = gesture === 'wave' ? 1.2 : 0;
  const d = `M ${xp(2.8)} 71.8 C ${xp(5.4 + spread)} 73.6, ${xp(5.4 + spread)} 76.6, ${xp(3.4 + spread * 0.5)} 77.4 C ${xp(2.6)} 79.2, ${xp(0.4)} 79.4, ${xp(-0.6)} 77.6 C ${xp(-2.6 - spread * 0.4)} 78.2, ${xp(-4.2)} 76.4, ${xp(-2.6)} 75.0`;
  return [
    ...elbowBridge,
    { kind: 'path', d: `${d} Z`, gradient: FLIPPER_GRADIENT, stroke: 'none' },
    { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.limb, lineCap: 'round', lineJoin: 'round' },
    {
      kind: 'path',
      d: `M ${xp(0.0)} 77.2 L ${xp(0.2)} 74.6 M ${xp(2.2)} 76.8 L ${xp(1.8)} 74.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.2,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildPlatypusUpperArm(-1);
const ARM_FRONT = buildPlatypusUpperArm(1);
const FOREARM_BACK = buildPlatypusForearm(-1, 'rest');
const FOREARM_FRONT = buildPlatypusForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildPlatypusForearm(-1, 'wave'),
  fist: buildPlatypusForearm(-1, 'fist'),
  clap: buildPlatypusForearm(-1, 'clap'),
  cheek: buildPlatypusForearm(-1, 'cheek'),
  point: buildPlatypusForearm(-1, 'point'),
  guard: buildPlatypusForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildPlatypusForearm(1, 'wave'),
  fist: buildPlatypusForearm(1, 'fist'),
  clap: buildPlatypusForearm(1, 'clap'),
  cheek: buildPlatypusForearm(1, 'cheek'),
  point: buildPlatypusForearm(1, 'point'),
  guard: buildPlatypusForearm(1, 'guard'),
};

/* ========================================================================== */
/* 8. GROUNDED 3-TOED WEBBED SLATE PLATYPUS FEET (Flat y=91.5)                */
/* ========================================================================== */

const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 36.8, cy: 85.4, r: 4.6, fill: 'primary', stroke: 'none' },
  // Broad flat 3-lobed dark slate webbed duck-foot (matching doc platypus!)
  {
    kind: 'path',
    d: 'M 32.8 85.6 L 28.4 89.2 C 27.6 90.8, 29.4 91.6, 31.8 91.0 C 33.4 92.2, 36.4 92.2, 38.0 91.0 C 40.4 91.8, 42.8 90.8, 42.4 88.8 L 41.2 85.4 Z',
    gradient: FLIPPER_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 34.4 90.4 L 35.4 87.4 M 37.8 90.4 L 38.0 87.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 63.2, cy: 85.4, r: 4.6, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 67.2 85.6 L 71.6 89.2 C 72.4 90.8, 70.6 91.6, 68.2 91.0 C 66.6 92.2, 63.6 92.2, 62.0 91.0 C 59.6 91.8, 57.2 90.8, 57.6 88.8 L 58.8 85.4 Z',
    gradient: FLIPPER_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 65.6 90.4 L 64.6 87.4 M 62.2 90.4 L 62.0 87.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 9. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const CRAFTY_PLATYPUS_RIG: CharacterAppearanceDef = {
  id: 'crafty_platypus',
  name: 'Crafty Platypus',
  tagline: 'Quirky slate-grey mochi platypus with a broad duckbill, webbed flippers, and a cross-hatched beaver tail',
  icon: 'ui/platypus',
  massClass: 'standard',
  defaultEyeStyle: 'googly_wide',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2450,
    breathIntensity: 0.036,
    tailCycleMs: 1650,
    tailWagDeg: 14,
    earSwayDeg: 5,
    idleTiltDeg: 2.0,
  },
  personality: {
    tempoScale: 1.06,
    squashElasticity: 1.2,
    secondaryStiffness: 0.9,
    secondaryDamping: 0.86,
    idleQuirk: 'platypus_tail_paddle',
    defaultAdditiveTilt: 0.8,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    armBack: { x: 28.2, y: 64.0 },
    forearmBack: { x: 22.2, y: 68.8 },
    armFront: { x: 71.8, y: 64.0 },
    forearmFront: { x: 77.8, y: 68.8 },
    legBack: { x: 36.8, y: 86.5 },
    legFront: { x: 63.2, y: 86.5 },
    tail: { x: 73, y: 80 },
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
