import { MANNEQUIN, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type {
  CharacterAppearanceDef,
  PawGestureId,
  RigCharacterId,
  RigCharacterName,
  RigShapeSpec,
} from '../types';

/**
 * Cinder Drake — Plump Coral-Crimson Ember Wyrmling (Phase 4 Articulated Studio Rig)
 *
 * Pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Warm coral-crimson mochi plush (`#E25D49`) with toasted striped cream belly (`#FDE7C8`),
 *   stubby cute dragon snout detail (`SNOUT_OVERLAY`), and zero default clothes!
 * - Outward-angled tiny rounded bronze-gold horns (`#D4A055`) in `EAR_BACK`/`EAR_FRONT` with
 *   `hat.earMode: 'between'` so every hat perches cleanly between both horns!
 * - Cute tiny ember-tipped scalloped baby dragon wings peeking cleanly behind both shoulders
 *   (`TORSO_BASE`) + lively wagging flame-tuft tail (`TAIL`) for an unmistakable `#121212` silhouette!
 * - Volumetric coral-crimson `HEAD_BACK` with dorsal ember-ridge pips for crisp 360° spins!
 * - Seamless 2-segment arms + all 6 Klei paw gestures (`wave`, `fist`, `clap`, `cheek`, `point`,
 *   `guard`) with `sockets.handR` glued directly to the right wyrmling paw tip!
 */

/* ========================================================================== */
/* 1. PALETTE & BRONZE HORN / EMBER WING / FLAME-TUFT GRADIENTS               */
/* ========================================================================== */

const PALETTE = {
  lit: '#F3826E',             // Warm sunlit ember-coral highlight
  base: '#E25D49',            // Signature warm coral-crimson mochi wyrmling
  shadow: '#BC4131',          // Rich warm terracotta-crimson cel shadow
  secondaryLit: '#FFF5E5',    // Bright cream belly highlight
  secondary: '#FDE7C8',       // Warm cream striped dragon belly
  secondaryShadow: '#E4BD90', // Toasted honey-cream belly ribs & shadow
  accent: '#D4A055',          // Warm polished bronze-gold horns
  marking: '#AE3828',         // Soft snout & wing ridge shading
  cheek: '#F29A8C',           // Soft rosy-peach blush popping warmly on coral
  iris: MOCHI_INK,
  lidFill: '#E25D49',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CORAL_SHADOW = '#BA4030';
const BELLY_STRIPE = '#DFB68A';
const HORN_RIDGE = '#8A5D24';

const HORN_GRADIENT = {
  lit: '#F0CA84',
  base: '#D4A055',
  shadow: '#9E6B2D',
  x1: '0.25',
  y1: '0.05',
  x2: '0.8',
  y2: '0.95',
  stops: [
    { offset: 0, color: '#F0CA84' },
    { offset: 0.54, color: '#D4A055' },
    { offset: 1, color: '#9E6B2D' },
  ],
} as const;

const WING_GRADIENT_LEFT = {
  lit: '#FFAE54',
  base: '#DE5844',
  shadow: '#B23A2B',
  x1: '0.05',
  y1: '0.18',
  x2: '0.95',
  y2: '0.85',
  stops: [
    { offset: 0, color: '#FFB85C' },
    { offset: 0.34, color: '#E8694F' },
    { offset: 0.72, color: '#D44D3B' },
    { offset: 1, color: '#B23A2B' },
  ],
} as const;

const WING_GRADIENT_RIGHT = {
  lit: '#FFAE54',
  base: '#DE5844',
  shadow: '#B23A2B',
  x1: '0.95',
  y1: '0.18',
  x2: '0.05',
  y2: '0.85',
  stops: [
    { offset: 0, color: '#FFB85C' },
    { offset: 0.34, color: '#E8694F' },
    { offset: 0.72, color: '#D44D3B' },
    { offset: 1, color: '#B23A2B' },
  ],
} as const;

const FLAME_OUTER_GRADIENT = {
  lit: '#FFE478',
  base: '#FF9838',
  shadow: '#E64C2E',
  x1: '0.45',
  y1: '0.05',
  x2: '0.55',
  y2: '0.95',
  stops: [
    { offset: 0, color: '#FFE478' },
    { offset: 0.48, color: '#FF9838' },
    { offset: 1, color: '#E64C2E' },
  ],
} as const;

const FLAME_CORE_GRADIENT = {
  cx: '50%',
  cy: '62%',
  r: '56%',
  stops: [
    { offset: 0, color: '#FFFBE0', opacity: 0.98 },
    { offset: 0.58, color: '#FFE066', opacity: 0.92 },
    { offset: 1, color: '#FFAA3B', opacity: 0 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.2,
    eyeSpan: 22,        // Bright glossy button wyrmling eyes (left 39, right 61)
    templeX: 23,
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.3,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 35,      // Hats nestle cleanly between outward-angled bronze horns!
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 38,
  },
  torso: {
    x: 50,
    y: 73.0,
    width: 54,          // Plump coral wyrmling pear torso
    height: 31,
  },
  handR: {
    x: 82.0,
    y: 74.2,
    angle: 16,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.8,
    scale: 0.96,
    kind: 'canine',     // Adorable plush wyrmling 'w' smile below tiny twin nostrils
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Plump Coral Wyrmling Dome + Snout Detail)              */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump rounded coral-crimson mochi head with soft chubby lower cheeks (x=22.4..77.6, y=21.2..58.2)
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.2 21.2, 74.6 28.6, 76.6 39.2 C 78.6 45.6, 76.8 52.8, 70.6 55.8 C 64.8 58.2, 57.6 58.4, 50 58.4 C 42.4 58.4, 35.2 58.2, 29.4 55.8 C 23.2 52.8, 21.4 45.6, 23.4 39.2 C 25.4 28.6, 35.8 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked contour softening warmly at throat seam
  {
    kind: 'path',
    d: 'M 33.6 56.0 C 26.2 53.8, 21.8 47.4, 23.4 39.2 C 25.4 28.6, 35.8 21.2, 50 21.2 C 64.2 21.2, 74.6 28.6, 76.6 39.2 C 78.2 47.4, 73.8 53.8, 66.4 56.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Warm crimson cel-shadow crescent along lower-right cheek & jaw
  {
    kind: 'path',
    d: 'M 30.8 54.0 C 39.6 58.0, 62.6 57.6, 71.2 51.8 C 75.0 48.6, 76.2 44.0, 75.8 40.0 C 74.2 48.2, 64.4 55.2, 50 56.0 C 41.2 56.4, 35.0 55.4, 30.8 54.0 Z',
    fill: CORAL_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  // Soft chin crease over striped cream chest
  {
    kind: 'path',
    d: 'M 34.8 56.4 C 41.4 58.6, 58.6 58.6, 65.2 56.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.55,
    opacity: 0.64,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

// Volumetric coral-crimson back-of-head with cute golden-ember dorsal spine pips for 360° spins!
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.2 21.2, 74.6 28.6, 76.6 39.2 C 78.6 45.6, 76.8 52.8, 70.6 55.8 C 64.8 58.2, 57.6 58.4, 50 58.4 C 42.4 58.4, 35.2 58.2, 29.4 55.8 C 23.2 52.8, 21.4 45.6, 23.4 39.2 C 25.4 28.6, 35.8 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft crimson nape cel shadow
  {
    kind: 'path',
    d: 'M 29.0 51.8 C 38.6 57.8, 61.4 57.8, 71.0 51.8 C 61.4 55.6, 38.6 55.6, 29.0 51.8 Z',
    fill: CORAL_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  // Cute rounded bronze-gold dorsal spine nubs running down center back-of-head
  {
    kind: 'ellipse',
    cx: 50,
    cy: 30.2,
    rx: 2.3,
    ry: 3.1,
    gradient: HORN_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 1.4,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 40.6,
    rx: 2.6,
    ry: 3.4,
    gradient: HORN_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 1.45,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 51.2,
    rx: 2.2,
    ry: 2.8,
    gradient: HORN_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 1.4,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 36.2 25.2 C 40.4 22.8, 45.6 22.0, 51.0 22.4',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 2.1,
    opacity: 0.54,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Juicy glossy cream crown highlight pill + sparkle dot (matching concept art!)
  {
    kind: 'ellipse',
    cx: 40.4,
    cy: 25.6,
    rx: 4.4,
    ry: 1.85,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.88,
    transform: 'rotate(-20 40.4 25.6)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 46.6,
    cy: 23.8,
    r: 0.9,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.8,
    skipInSilhouette: true,
  },
  // Soft warm sunlit snout puff cushion right around the tiny wyrmling nostrils
  {
    kind: 'ellipse',
    cx: 50,
    cy: 46.2,
    rx: 7.4,
    ry: 3.6,
    fill: '#F38470',
    opacity: 0.42,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. HORNS (`EAR_BACK`/`EAR_FRONT`) — Short Curved Stubby Bronze Wyrm Horns  */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Short, plump outward-curving bronze-gold baby dragon horn (`x=21..37, y=11.8..27` — unmistakable curved horn silhouette!)
  {
    kind: 'path',
    d: 'M 36.2 24.4 C 33.4 18.8, 29.2 14.0, 24.4 11.8 C 21.4 11.4, 21.0 15.2, 23.6 20.4 C 25.0 23.6, 27.4 26.8, 29.6 28.4 Z',
    gradient: HORN_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.65,
    lineJoin: 'round',
  },
  // Warm cream curved horn glint + 2 delicate ridge notches
  {
    kind: 'rim',
    d: 'M 24.2 14.4 C 24.8 16.8, 26.0 19.4, 27.8 21.8',
    stroke: '#FFF4D8',
    strokeWidth: 1.45,
    opacity: 0.68,
  },
  {
    kind: 'path',
    d: 'M 25.0 19.0 Q 28.0 17.6 30.8 18.4 M 27.2 23.0 Q 30.4 21.6 33.4 22.4',
    fill: 'none',
    stroke: HORN_RIDGE,
    strokeWidth: 1.2,
    opacity: 0.56,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Short, plump outward-curving bronze-gold right horn (`x=63..79, y=11.8..27`)
  {
    kind: 'path',
    d: 'M 63.8 24.4 C 66.6 18.8, 70.8 14.0, 75.6 11.8 C 78.6 11.4, 79.0 15.2, 76.4 20.4 C 75.0 23.6, 72.6 26.8, 70.4 28.4 Z',
    gradient: HORN_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.65,
    lineJoin: 'round',
  },
  {
    kind: 'rim',
    d: 'M 75.8 14.4 C 75.2 16.8, 74.0 19.4, 72.2 21.8',
    stroke: '#FFF4D8',
    strokeWidth: 1.45,
    opacity: 0.52,
  },
  {
    kind: 'path',
    d: 'M 75.0 19.0 Q 72.0 17.6 69.2 18.4 M 72.8 23.0 Q 69.6 21.6 66.6 22.4',
    fill: 'none',
    stroke: HORN_RIDGE,
    strokeWidth: 1.2,
    opacity: 0.56,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Adorable Stubby Dragon Snout Twin Nostrils!)             */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Delicate subtle snout bridge arc + cute twin curved baby-dragon nostril pips (concept art!)
  {
    kind: 'path',
    d: 'M 46.8 45.2 Q 50 43.8 53.2 45.2',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 1.15,
    opacity: 0.52,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 47.6,
    cy: 44.6,
    rx: 0.95,
    ry: 0.72,
    fill: 'stroke',
    transform: 'rotate(-18 47.6 44.6)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 52.4,
    cy: 44.6,
    rx: 0.95,
    ry: 0.72,
    fill: 'stroke',
    transform: 'rotate(18 52.4 44.6)',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Wagging Coral Wyrmling Tail With Soft Warm Golden Flame-Tuft!)    */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Plump curving coral-crimson dragon tail sweeping cleanly out right (`x=68..91, y=73..87`)
  {
    kind: 'path',
    d: 'M 70.2 84.8 C 78.8 87.0, 86.2 83.2, 90.4 76.4 C 89.2 74.2, 86.6 74.0, 84.4 75.8 C 81.2 78.6, 76.2 79.4, 70.8 78.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Warm cream under-tail belly stripe
  {
    kind: 'path',
    d: 'M 72.2 84.2 C 78.6 85.4, 84.6 82.4, 88.0 77.6 C 84.4 81.2, 78.8 83.0, 72.4 82.2 Z',
    fill: 'secondary',
    opacity: 0.9,
    skipInSilhouette: true,
  },
  // Iconic soft warm golden-orange scalloped flame-tuft tip!
  {
    kind: 'path',
    d: 'M 86.0 77.2 C 84.4 73.2, 86.2 68.0, 89.6 64.4 C 90.2 67.2, 91.6 68.0, 92.8 65.4 C 95.8 68.8, 96.4 74.0, 93.4 77.6 C 91.2 79.8, 87.6 79.4, 86.0 77.2 Z',
    gradient: FLAME_OUTER_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.35,
    lineJoin: 'round',
  },
  // Luminous warm golden-butter flame core
  {
    kind: 'path',
    d: 'M 88.2 76.6 C 87.4 74.2, 88.8 70.6, 90.8 68.8 C 92.6 70.8, 93.6 74.0, 92.0 76.6 C 91.0 78.0, 89.0 78.0, 88.2 76.6 Z',
    radialGradient: FLAME_CORE_GRADIENT,
    stroke: 'none',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. EMBER-TIPPED SCALLOPED BABY WINGS + PLUMP STRIPED CREAM BELLY TORSO     */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // 1. CUTE TINY EMBER-TIPPED SCALLOPED BABY DRAGON WINGS peeking high & proud behind upper shoulders!
  //    Distinct unmistakable bat-dragon wing silhouette cleanly separated above the arms (`y=49..66`)!
  {
    kind: 'path',
    d: 'M 28.8 58.0 C 23.0 51.6, 15.0 49.0, 10.6 51.6 C 9.8 54.0, 12.6 57.4, 15.2 58.8 C 12.8 60.4, 13.6 63.4, 17.2 63.8 C 17.2 66.2, 20.8 67.2, 25.8 65.4 Z',
    gradient: WING_GRADIENT_LEFT,
    stroke: 'stroke',
    strokeWidth: 2.45,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 26.8 59.0 Q 20.4 56.6 15.2 58.8 M 26.4 61.8 Q 21.2 61.4 17.2 63.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.delicate,
    opacity: 0.72,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 71.2 58.0 C 77.0 51.6, 85.0 49.0, 89.4 51.6 C 90.2 54.0, 87.4 57.4, 84.8 58.8 C 87.2 60.4, 86.4 63.4, 82.8 63.8 C 82.8 66.2, 79.2 67.2, 74.2 65.4 Z',
    gradient: WING_GRADIENT_RIGHT,
    stroke: 'stroke',
    strokeWidth: 2.45,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 73.2 59.0 Q 79.6 56.6 84.8 58.8 M 73.6 61.8 Q 78.8 61.4 82.8 63.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.delicate,
    opacity: 0.72,
    lineCap: 'round',
    skipInSilhouette: true,
  },

  // 2. PLUMP CORAL-CRIMSON PEAR TORSO (`x=23..77, y=55.5..89.6`)
  {
    kind: 'path',
    d: 'M 32.0 55.4 C 24.4 62.0, 22.0 75.2, 26.4 84.0 C 30.6 88.8, 39.4 89.8, 50 89.8 C 60.6 89.8, 69.4 88.8, 73.6 84.0 C 78.0 75.2, 75.6 62.0, 68.0 55.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Warm crimson cel-shadow along lower-right flank
  {
    kind: 'path',
    d: 'M 69.6 60.4 C 75.4 68.0, 75.0 80.0, 69.2 85.6 C 63.4 88.8, 48.0 89.0, 39.6 87.8 C 53.4 87.8, 65.4 83.8, 69.2 74.6 C 70.6 70.0, 70.8 64.4, 69.6 60.4 Z',
    fill: CORAL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Soft under-chin cast shadow
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.4,
    rx: 18.5,
    ry: 3.6,
    fill: CORAL_SHADOW,
    opacity: 0.24,
    skipInSilhouette: true,
  },

  // 3. STRIPED WARM CREAM DRAGON BELLY (`#FDE7C8`) WITH 4 HORIZONTAL BELLY RIBS!
  {
    kind: 'path',
    d: 'M 50 58.2 C 60.2 58.2, 66.8 64.8, 66.2 75.4 C 65.6 83.6, 59.0 87.8, 50 87.8 C 41.0 87.8, 34.4 83.6, 33.8 75.4 C 33.2 64.8, 39.8 58.2, 50 58.2 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 38.0 64.0 Q 50 66.2 62.0 64.0 M 35.2 70.0 Q 50 72.4 64.8 70.0 M 34.8 76.2 Q 50 78.6 65.2 76.2 M 37.6 82.0 Q 50 84.2 62.4 82.0',
    fill: 'none',
    stroke: BELLY_STRIPE,
    strokeWidth: 1.9,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 8. SEAMLESS 2-SEGMENT CORAL WYRMLING ARMS + 6 KLEI PAW GESTURES            */
/* ========================================================================== */

function buildDrakeUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder S = (28.5, 64) left / (71.5, 64) right -> Elbow E = (22.2, 69) / (77.8, 69)
  const sx = 50 + side * 21.5;
  const ex = 50 + side * 27.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 64, r: 4.5, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-2.4)} 60.6 L ${xe(1.8)} 65.2 A 4.0 4.0 0 0 ${side > 0 ? 1 : 0} ${xe(-2.0)} 72.8 L ${x(-3.0)} 67.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 69, r: 4.0, fill: 'primary', stroke: 'none' },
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

function buildDrakeForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (22.2, 69) / (77.8, 69) -> Paw tip P = (18.0, 74.2) / (82.0, 74.2)
  const ex = 50 + side * 27.8;
  const px = 50 + side * 32.0;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const elbowBridge: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 69, r: 3.95, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.6 C ${xp(1.8)} 68.0, ${xp(3.4)} 70.6, ${xp(2.4)} 73.6 L ${xp(-2.4)} 75.6 C ${xp(-4.0)} 74.0, ${x(-2.8)} 73.4, ${x(-1.8)} 72.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.8 C ${xp(1.2)} 67.6, ${xp(2.8)} 69.8, ${xp(3.0)} 71.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 72.8 C ${xp(-3.0)} 73.8, ${xp(-3.2)} 74.6, ${xp(-2.6)} 75.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.15,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    const d = `M ${xp(3.0)} 71.8 C ${xp(6.0)} 73.8, ${xp(5.6)} 77.4, ${xp(3.4)} 77.2 C ${xp(3.0)} 79.6, ${xp(0.4)} 80.0, ${xp(-0.8)} 78.0 C ${xp(-3.2)} 78.6, ${xp(-4.4)} 76.2, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: xp(0.6), cy: 75.2, rx: 2.0, ry: 1.4, fill: 'secondary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    const d = `M ${xp(3.0)} 71.8 C ${xp(5.4)} 73.6, ${xp(5.4)} 77.4, ${xp(3.2)} 78.2 L ${xp(0.2)} 78.8 C ${xp(-3.0)} 78.8, ${xp(-4.2)} 76.4, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.4, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-2.2)} 74.4 C ${xp(-0.2)} 75.0, ${xp(1.2)} 74.8, ${xp(2.0)} 73.8 M ${xp(1.0)} 77.6 L ${xp(1.2)} 75.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.3,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'clap') {
    const d = `M ${xp(3.0)} 71.8 C ${xp(5.4)} 73.8, ${xp(5.0)} 77.8, ${xp(1.0)} 78.2 C ${xp(-2.2)} 78.4, ${xp(-4.0)} 76.6, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: xp(0.6), cy: 75.2, rx: 2.0, ry: 1.35, fill: 'secondary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    const d = `M ${xp(3.0)} 71.8 C ${xp(5.2)} 74.8, ${xp(4.2)} 78.0, ${xp(1.0)} 78.4 C ${xp(-2.2)} 78.6, ${xp(-4.0)} 76.6, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-0.4)} 77.6 L ${xp(-0.2)} 75.6 M ${xp(1.8)} 77.4 L ${xp(1.8)} 75.6`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'point') {
    const d = `M ${xp(3.0)} 71.8 C ${xp(5.0)} 73.4, ${xp(5.0)} 76.0, ${xp(2.8)} 76.6 L ${xp(3.8)} 80.2 C ${xp(4.0)} 82.0, ${xp(2.0)} 82.6, ${xp(1.2)} 81.2 L ${xp(-0.2)} 77.2 C ${xp(-2.2)} 77.4, ${xp(-3.8)} 76.2, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
    ];
  }

  if (gesture === 'guard') {
    const d = `M ${xp(3.0)} 71.8 L ${xp(4.4)} 76.4 C ${xp(3.8)} 78.8, ${xp(-2.8)} 79.0, ${xp(-3.4)} 77.0 L ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.4, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-0.8)} 77.8 L ${xp(-0.6)} 75.6 M ${xp(1.6)} 77.6 L ${xp(1.6)} 75.6`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': adorable chubby coral wyrmling arm curving softly outward!
  return [
    ...elbowBridge,
    {
      kind: 'path',
      d: `M ${xp(2.8)} 71.4 C ${xp(4.8)} 73.8, ${xp(4.0)} 77.2, ${xp(1.0)} 77.6 C ${xp(-1.4)} 78.0, ${xp(-3.4)} 76.6, ${xp(-2.6)} 74.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(2.9)} 71.6 C ${xp(4.8)} 73.8, ${xp(4.0)} 77.2, ${xp(1.0)} 77.6 C ${xp(-1.0)} 78.0, ${xp(-2.6)} 77.0, ${xp(-2.8)} 75.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.6)} 75.8 C ${xp(0.4)} 77.2, ${xp(2.6)} 76.4, ${xp(3.2)} 74.4 C ${xp(2.0)} 75.8, ${xp(0.2)} 76.0, ${xp(-1.6)} 75.8 Z`,
      fill: CORAL_SHADOW,
      opacity: 0.4,
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildDrakeUpperArm(-1);
const ARM_FRONT = buildDrakeUpperArm(1);
const FOREARM_BACK = buildDrakeForearm(-1, 'rest');
const FOREARM_FRONT = buildDrakeForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildDrakeForearm(-1, 'wave'),
  fist: buildDrakeForearm(-1, 'fist'),
  clap: buildDrakeForearm(-1, 'clap'),
  cheek: buildDrakeForearm(-1, 'cheek'),
  point: buildDrakeForearm(-1, 'point'),
  guard: buildDrakeForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildDrakeForearm(1, 'wave'),
  fist: buildDrakeForearm(1, 'fist'),
  clap: buildDrakeForearm(1, 'clap'),
  cheek: buildDrakeForearm(1, 'cheek'),
  point: buildDrakeForearm(1, 'point'),
  guard: buildDrakeForearm(1, 'guard'),
};

/* ========================================================================== */
/* 9. GROUNDED CORAL WYRMLING FEET (Rounded Ankle Caps, Flat on y=91.5)       */
/* ========================================================================== */

const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 37.2, cy: 85.4, r: 5.0, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 31.8 84.4 C 31.0 89.2, 33.2 91.6, 37.6 91.6 C 41.8 91.6, 43.4 89.4, 43.0 84.8 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 31.8 84.8 C 31.0 89.2, 33.2 91.6, 37.6 91.6 C 41.8 91.6, 43.4 89.4, 43.0 85.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Two tiny warm cream dragon claw-nubs
  {
    kind: 'ellipse',
    cx: 35.2,
    cy: 90.4,
    rx: 1.2,
    ry: 0.9,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 38.8,
    cy: 90.5,
    rx: 1.2,
    ry: 0.9,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 62.8, cy: 85.4, r: 5.0, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 68.2 84.4 C 69.0 89.2, 66.8 91.6, 62.4 91.6 C 58.2 91.6, 56.6 89.4, 57.0 84.8 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 68.2 84.8 C 69.0 89.2, 66.8 91.6, 62.4 91.6 C 58.2 91.6, 56.6 89.4, 57.0 85.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 64.8,
    cy: 90.4,
    rx: 1.2,
    ry: 0.9,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 61.2,
    cy: 90.5,
    rx: 1.2,
    ry: 0.9,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 10. EXPORT CHARACTER DEFINITION                                            */
/* ========================================================================== */

export const CINDER_DRAKE_RIG: CharacterAppearanceDef = {
  id: 'cinder_drake' as RigCharacterId,
  name: 'Cinder Drake' as RigCharacterName,
  tagline: 'Warm coral-crimson mochi wyrmling with bronze horns, tiny ember wings, and a flame tail',
  icon: 'lorc/dragon-head',
  massClass: 'standard',
  defaultEyeStyle: 'cozy_dots',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2050,
    breathIntensity: 0.036,
    tailCycleMs: 1250,
    tailWagDeg: 18,
    earSwayDeg: 5,
    idleTiltDeg: 2.2,
  },
  personality: {
    tempoScale: 1.08,
    squashElasticity: 1.12,
    secondaryStiffness: 1.14,
    secondaryDamping: 0.88,
    idleQuirk: 'fox_alert_flick',
    defaultAdditiveTilt: 1.2,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 32, y: 24 },
    earFront: { x: 68, y: 24 },
    armBack: { x: 28.5, y: 64 },
    forearmBack: { x: 22.2, y: 69 },
    armFront: { x: 71.5, y: 64 },
    forearmFront: { x: 77.8, y: 69 },
    legBack: { x: 37.2, y: 86.5 },
    legFront: { x: 62.8, y: 86.5 },
    tail: { x: 72, y: 82 },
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
