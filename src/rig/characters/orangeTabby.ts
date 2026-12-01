import { MANNEQUIN, MOCHI_INK } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Orange Tabby — Cozy Mochi Alley Cat
 *
 * Front-facing Mashimaro / mochi plush cat modeled after the reference tabby
 * silhouette in warm muted cinnamon-orange with toasted chestnut tabby stripes,
 * delicate whiskers, dusty-rose inner ears, cream muzzle & belly patch,
 * white-dipped paws, and a plump curled striped tail (zero default collar).
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Muted Storybook Cel-Shading — Zero Neon)                  */
/* ========================================================================== */

const PALETTE = {
  lit: '#F0B67D',             // Soft warm apricot top highlight
  base: '#E39D5D',            // Cozy muted cinnamon-orange tabby coat
  shadow: '#C98042',          // Gentle warm caramel shadow
  secondaryLit: '#FFFDF7',    // Soft parchment cream highlight
  secondary: '#FAF2E4',       // Warm cream muzzle, belly & paw tips
  secondaryShadow: '#E6D6BE', // Soft warm tan-cream shadow
  accent: '#C4634D',          // Muted storybook terracotta accent
  marking: '#9B5D30',         // Toasted chestnut tabby stripes
  cheek: '#E8968D',           // Dusty rose blush & inner ear pink
  iris: MOCHI_INK,
  lidFill: '#E39D5D',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CEL_SHADOW = '#C47B3D';
const CREAM_SHADOW = '#DFCCB1';

/* ========================================================================== */
/* 2. SOCKETS (Unified Front-Facing Mochi Mannequin Alignment)                */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.5,
    eyeSpan: 20,        // Left eye = 40, right eye = 60
    templeX: 28,        // Left cheek silhouette for eyewear temple arm
    rightTempleX: 72,   // Right cheek silhouette for symmetric eyewear arm
    angle: 0,
    eyeRadius: 4.3,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 32,      // Canonical crown width — nestles cleanly between cat ears
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 32,          // Matches MANNEQUIN.neckReference for collars, scarves & bandanas
  },
  torso: {
    x: 50,
    y: 71.5,
    width: 44,          // Matches MANNEQUIN.torsoReference (x=28..72, y=56..87)
    height: 31,
  },
  handR: {
    x: 75,
    y: 71,
    angle: 12,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.8,
    scale: 0.96,
    kind: 'cat',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Plump Mochi Cat Head + Forehead Stripes + Whiskers)    */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump wide mochi cat head centered at (50, 41), crown y=21.2, chin y=58
  {
    kind: 'path',
    d: 'M 50 21.2 C 63.5 21.2, 72.5 29.2, 72.5 41.5 C 72.5 52, 63 58, 50 58 C 37 58, 27.5 52, 27.5 41.5 C 27.5 29.2, 36.5 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Soft warm highlight arc on upper-left crown
  {
    kind: 'rim',
    d: 'M 36 27.2 C 40 24, 45.5 23, 51 23.4',
    strokeWidth: 2.1,
    opacity: 0.45,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Broad warm cream lower-face muzzle dome peaking gently up at the nose
  {
    kind: 'path',
    d: 'M 29.2 47.2 Q 38 46.2 45.2 44.2 Q 50 41.8 54.8 44.2 Q 62 46.2 70.8 47.2 C 69.2 53.8, 60.8 57, 50 57 C 39.2 57, 30.8 53.8, 29.2 47.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Soft cel-shadow crescent along lower chin curve
  {
    kind: 'path',
    d: 'M 33 53.6 C 39 56.8, 61 56.8, 67 53.6 C 62 55.6, 38 55.6, 33 53.6 Z',
    fill: CREAM_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
  },
  // 3 classic tapered tabby forehead stripes (center longest, flanking gently curved)
  {
    kind: 'path',
    d: 'M 47.8 22.3 C 48.2 26.8, 49 31.8, 50 32.5 C 51 31.8, 51.8 26.8, 52.2 22.3 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 41.2 23.4 C 42.2 27.2, 43.8 30.4, 45 30.8 C 45.8 29.6, 45.4 26.2, 44.6 22.7 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 58.8 23.4 C 57.8 27.2, 56.2 30.4, 55 30.8 C 54.2 29.6, 54.6 26.2, 55.4 22.7 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Tiny cute tabby eyebrow specks right below forehead stripes
  {
    kind: 'ellipse',
    cx: 41.6,
    cy: 35.4,
    rx: 1.6,
    ry: 0.85,
    fill: 'marking',
    transform: 'rotate(-16 41.6 35.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 58.4,
    cy: 35.4,
    rx: 1.6,
    ry: 0.85,
    fill: 'marking',
    transform: 'rotate(16 58.4 35.4)',
    skipInSilhouette: true,
  },
  // Symmetrical outer cheek tabby stripes
  {
    kind: 'path',
    d: 'M 28.4 40.6 C 31.4 40.2, 34.4 40.8, 35.2 41.8 C 33.8 42.8, 30.6 42.8, 28.2 42.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 71.6 40.6 C 68.6 40.2, 65.6 40.8, 64.8 41.8 C 66.2 42.8, 69.4 42.8, 71.8 42.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Delicate hand-inked cat whiskers fanning gently from both cheeks
  {
    kind: 'group',
    skipInSilhouette: true,
    children: [
      { kind: 'line', x1: 21.2, y1: 44.2, x2: 30.5, y2: 45, stroke: 'stroke', strokeWidth: 1.7, lineCap: 'round' },
      { kind: 'line', x1: 21.8, y1: 48.2, x2: 30.8, y2: 47.4, stroke: 'stroke', strokeWidth: 1.7, lineCap: 'round' },
      { kind: 'line', x1: 78.8, y1: 44.2, x2: 69.5, y2: 45, stroke: 'stroke', strokeWidth: 1.7, lineCap: 'round' },
      { kind: 'line', x1: 78.2, y1: 48.2, x2: 69.2, y2: 47.4, stroke: 'stroke', strokeWidth: 1.7, lineCap: 'round' },
    ],
  },
];

/* ========================================================================== */
/* 4. EARS (Cozy Rounded-Triangle Cat Ears With Inner Fur Notch)              */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 30 31.5 C 29 22, 30.5 13, 33 12.2 C 35.5 11.4, 41.5 17.5, 44.5 23.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Dusty-pink inner ear
  {
    kind: 'path',
    d: 'M 32.5 28 C 32 21.8, 32.8 16.5, 34.4 16 C 36.2 15.6, 39.6 19.6, 41.4 23.2 Z',
    fill: 'cheek',
    opacity: 0.78,
    skipInSilhouette: true,
  },
  // Organic hand-inked inner ear fur tuft notch
  {
    kind: 'path',
    d: 'M 34.8 25.5 L 37.2 23.8 L 36.2 22.8 L 39.2 22',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 70 31.5 C 71 22, 69.5 13, 67 12.2 C 64.5 11.4, 58.5 17.5, 55.5 23.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Dusty-pink inner ear
  {
    kind: 'path',
    d: 'M 67.5 28 C 68 21.8, 67.2 16.5, 65.6 16 C 63.8 15.6, 60.4 19.6, 58.6 23.2 Z',
    fill: 'cheek',
    opacity: 0.78,
    skipInSilhouette: true,
  },
  // Organic hand-inked inner ear fur tuft notch
  {
    kind: 'path',
    d: 'M 65.2 25.5 L 62.8 23.8 L 63.8 22.8 L 60.8 22',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Tiny Cute Espresso Cat Nose)                             */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'polygon',
    points: '48.1,44.4 51.9,44.4 50,46.6',
    fill: 'stroke',
    stroke: 'stroke',
    strokeWidth: 1.1,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Plump Rounded Upward-Curled Striped Cat Tail on Viewer's Left)    */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 31 82.2 C 19.5 81.5, 11.5 73.5, 11.2 63.2 C 11 57.5, 16.8 56.2, 18.4 61.2 C 19.6 66, 20.5 72.5, 31.8 75.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Rounded toasted-chestnut tail tip + cozy tabby rings
  {
    kind: 'path',
    d: 'M 11.4 62.8 C 11.5 57.6, 16.8 56.4, 18.2 61.2 L 18.6 63.6 C 16 64.2, 13.5 64, 11.4 62.8 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 12.6 69.2 Q 16.2 68 19.8 68.5 M 16.8 75.2 Q 20.4 72.8 23.4 73',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.7,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. BODY, TUCKED PAWS & SITTING FEET (Unified Plump Mochi Pear Torso)       */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump continuous mochi pear body (x=28..72, y=56..87.5)
  {
    kind: 'path',
    d: 'M 35 56 C 28.5 62.5, 27.2 74.5, 31.5 82.5 C 35 87.2, 42.5 88.2, 50 88.2 C 57.5 88.2, 65 87.2, 68.5 82.5 C 72.8 74.5, 71.5 62.5, 65 56 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Soft cel-shadow crescent along lower-right flank
  {
    kind: 'path',
    d: 'M 63.8 61 C 69.5 68, 69 78.5, 63.5 84 C 58 87.2, 46 87.5, 39 86.2 C 52 86.2, 61.5 82, 64.2 73 C 65.5 68.5, 65 64, 63.8 61 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Big fluffy cream oval belly patch with subtle fur scallops
  {
    kind: 'path',
    d: 'M 50 60.5 C 58.2 60.5, 63.8 66, 63.2 74.2 C 62.5 81.8, 56.8 85.2, 50 85.2 C 43.2 85.2, 37.5 81.8, 36.8 74.2 C 36.2 66, 41.8 60.5, 50 60.5 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Cozy chestnut flank tabby stripes wrapping inward on both sides
  {
    kind: 'path',
    d: 'M 30.8 64.5 Q 34.5 66.2 37.5 68.2 M 29 70.5 Q 33 72 36.5 74.2 M 29.6 76.2 Q 33.2 77.5 36.2 78.8',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.6,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 69.2 64.5 Q 65.5 66.2 62.5 68.2 M 71 70.5 Q 67 72 63.5 74.2 M 70.4 76.2 Q 66.8 77.5 63.8 78.8',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.6,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT tucked plush tabby paw pivoting at shoulder (33, 61)
  {
    kind: 'path',
    d: 'M 34.8 60.8 C 30.5 64, 30.5 72.8, 34.8 77.5 C 37.2 79.8, 41.5 79.2, 42.4 75.8 C 43 72.2, 40.5 66.5, 38.2 61.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Tabby wrist stripes
  {
    kind: 'path',
    d: 'M 32.2 68.8 Q 35.5 69.4 38.5 69 M 33 72.5 Q 36.2 73 39.2 72.6',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.0,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Cute cream dipped paw tip + tiny toe dividers
  {
    kind: 'path',
    d: 'M 34.2 75.2 C 35.8 78.8, 40.8 79, 41.8 75.6 C 39.8 74.4, 36.4 74.2, 34.2 75.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 36.8 78.2 L 37.2 76.4 M 39.2 78.2 L 39.1 76.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT tucked plush tabby paw pivoting at shoulder (67, 61)
  {
    kind: 'path',
    d: 'M 65.2 60.8 C 69.5 64, 69.5 72.8, 65.2 77.5 C 62.8 79.8, 58.5 79.2, 57.6 75.8 C 57 72.2, 59.5 66.5, 61.8 61.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Tabby wrist stripes
  {
    kind: 'path',
    d: 'M 67.8 68.8 Q 64.5 69.4 61.5 69 M 67 72.5 Q 63.8 73 60.8 72.6',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.0,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Cute cream dipped paw tip + tiny toe dividers
  {
    kind: 'path',
    d: 'M 65.8 75.2 C 64.2 78.8, 59.2 79, 58.2 75.6 C 60.2 74.4, 63.6 74.2, 65.8 75.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 63.2 78.2 L 62.8 76.4 M 60.8 78.2 L 60.9 76.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT sitting bottom paw resting on groundY=91.5
  {
    kind: 'ellipse',
    cx: 40,
    cy: 87.8,
    rx: 6.2,
    ry: 3.6,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
  {
    kind: 'path',
    d: 'M 38 90.8 L 38.4 88.6 M 41.2 91 L 41.2 88.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT sitting bottom paw resting on groundY=91.5
  {
    kind: 'ellipse',
    cx: 60,
    cy: 87.8,
    rx: 6.2,
    ry: 3.6,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
  {
    kind: 'path',
    d: 'M 58.8 91 L 58.8 88.6 M 62 90.8 L 61.6 88.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const ORANGE_TABBY: CharacterAppearanceDef = {
  id: 'orange_tabby',
  name: 'Orange Tabby',
  tagline: 'Cozy mochi tabby with chill eyes, warm cinnamon stripes, and nine lives',
  icon: 'lorc/cat',
  massClass: 'standard',
  defaultEyeStyle: 'chill_lines',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2600,
    breathIntensity: 0.032,
    tailCycleMs: 1800,
    tailWagDeg: 14,
    earSwayDeg: 7,
    idleTiltDeg: 1.5,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 35, y: 26 },
    earFront: { x: 65, y: 26 },
    tail: { x: 30, y: 78 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.42 },
  parts: {
    head: HEAD,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    snoutOverlay: SNOUT_OVERLAY,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    armFront: ARM_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
