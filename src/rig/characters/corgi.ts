import { MANNEQUIN, MOCHI_INK } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Corgi — Sunny Mochi Star-Eyed Zoomies Pup
 *
 * Front-facing Mashimaro / mochi corgi matching reference #09: warm muted
 * golden-butterscotch coat, giant tall rounded radar ears with dusty-peach
 * inner ears & inner fluff notches, crisp white vertical forehead blaze, fluffy
 * cheek tufts, scalloped white chest floof, crisp white corgi socks, and a
 * bouncy pom-pom nub-tail (zero default bandana — Star Bandana is free in Style Store!).
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Butterscotch Fawn, Soft Cream & Dusty Peach)              */
/* ========================================================================== */

const PALETTE = {
  lit: '#F3BC74',             // Soft warm butterscotch highlight
  base: '#E8A85B',            // Cozy muted golden-fawn corgi coat
  shadow: '#CE893F',          // Warm honey-caramel shadow
  secondaryLit: '#FFFDF7',    // Soft ivory cream highlight
  secondary: '#FAF3E6',       // Warm cream forehead blaze, chest & white socks
  secondaryShadow: '#E7DAC2', // Gentle parchment shadow
  accent: '#8299B8',          // Muted vintage slate-blue accent
  marking: '#E6B3A8',         // Soft muted dusty-peach inner ears
  cheek: '#E48F88',           // Warm dusty rose blush ovals
  iris: MOCHI_INK,
  lidFill: '#E8A85B',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CEL_SHADOW = '#C9833A';
const CREAM_SHADOW = '#DFCDAE';

/* ========================================================================== */
/* 2. SOCKETS (Unified Front-Facing Mochi Mannequin Alignment)                */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.5,
    eyeSpan: 20,        // Centered cleanly flanking Corgi's white vertical blaze
    templeX: 28,        // Left cheek silhouette at eye level
    rightTempleX: 72,   // Right cheek silhouette at eye level
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 30,      // Perches snugly between Corgi's giant tall radar ears!
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 32,
  },
  torso: {
    x: 50,
    y: 71.5,
    width: 44,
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
    scale: 0.98,
    kind: 'canine',     // Joyful curved puppy 'w' smile (ref #09 exact grin!)
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Fluffy Double-Tuft Cheeks + Iconic White Blaze)        */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump front-facing corgi head with soft double fluffy cheek tufts (crown y=21.5, chin y=58)
  {
    kind: 'path',
    d: 'M 50 21.5 C 61.8 21.5, 69.8 28.8, 71.5 38.8 L 75.8 43.2 L 73 45.2 L 75.2 47.5 C 70.2 54.5, 61.2 58, 50 58 C 38.8 58, 29.8 54.5, 24.8 47.5 L 27 45.2 L 24.2 43.2 L 28.5 38.8 C 30.2 28.8, 38.2 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Warm cream crown highlight rim
  {
    kind: 'rim',
    d: 'M 38.5 25.5 C 42.2 23.4, 47.8 22.8, 53.2 23.4',
    strokeWidth: 2.0,
    opacity: 0.45,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Iconic white vertical Corgi forehead blaze flaring cleanly into plump cream cheeks!
  {
    kind: 'path',
    d: 'M 46 22.2 C 47.4 29.2, 47.2 38.2, 43.2 44.5 C 36.8 47.4, 30.2 48, 26 47.5 C 30.5 54, 39.2 57.2, 50 57.2 C 60.8 57.2, 69.5 54, 74 47.5 C 69.8 48, 63.2 47.4, 56.8 44.5 C 52.8 38.2, 52.6 29.2, 54 22.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Cute tiny chin dimple curve right under Corgi's smile (ref #09 signature detail!)
  {
    kind: 'path',
    d: 'M 47.8 52.8 Q 50 54 52.2 52.8',
    fill: 'none',
    stroke: CREAM_SHADOW,
    strokeWidth: 1.6,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Subtle cel-shadow crescent along lower chin curve
  {
    kind: 'path',
    d: 'M 33.5 54 C 39.5 57, 60.5 57, 66.5 54 C 61 55.8, 39 55.8, 33.5 54 Z',
    fill: CREAM_SHADOW,
    opacity: 0.65,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Giant Tall Rounded Radar Ears With Dusty-Peach Inner Hollows)     */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 29.5 34.5 C 24 23.5, 24.5 9.2, 29.5 6.8 C 35 5.2, 41.5 14.5, 44.2 23.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Soft muted dusty-peach inner ear hollow
  {
    kind: 'path',
    d: 'M 31.8 29.8 C 28 21.8, 28.4 12.2, 31 10.6 C 34.2 9.8, 38.8 16.5, 40.5 23.5 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Signature double jagged inner ear fluff notch (ref #09 detail!)
  {
    kind: 'path',
    d: 'M 33.2 28.2 L 36.2 26.2 L 34.8 24.8 L 38.2 23.8 L 36.8 22.4 L 40.5 22.8',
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
    d: 'M 70.5 34.5 C 76 23.5, 75.5 9.2, 70.5 6.8 C 65 5.2, 58.5 14.5, 55.8 23.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Soft muted dusty-peach inner ear hollow
  {
    kind: 'path',
    d: 'M 68.2 29.8 C 72 21.8, 71.6 12.2, 69 10.6 C 65.8 9.8, 61.2 16.5, 59.5 23.5 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Signature double jagged inner ear fluff notch (ref #09 detail!)
  {
    kind: 'path',
    d: 'M 66.8 28.2 L 63.8 26.2 L 65.2 24.8 L 61.8 23.8 L 63.2 22.4 L 59.5 22.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Plump Rounded Espresso Puppy Nose)                       */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 47.1 44.5 C 47.1 43.3, 52.9 43.3, 52.9 44.5 C 52.9 46.1, 51 47.3, 50 47.3 C 49 47.3, 47.1 46.1, 47.1 44.5 Z',
    fill: 'stroke',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Hyper-Wagging Fluffy Corgi Pom-Pom Nub-Tail!)                     */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 72.8,
    cy: 77.5,
    r: 6.2,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
  {
    kind: 'circle',
    cx: 74,
    cy: 76.2,
    r: 2.8,
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. BODY, WHITE CORGI SOCKS & TUCKED HIND PAWS                              */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump sitting Corgi pear body (x=28..72, y=56..87.5)
  {
    kind: 'path',
    d: 'M 35 56 C 28.8 62.8, 27.2 75.5, 31.8 83 C 35.8 87.5, 42.8 88.2, 50 88.2 C 57.2 88.2, 64.2 87.5, 68.2 83 C 72.8 75.5, 71.2 62.8, 65 56 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Warm cel-shadow along sitting outer haunches
  {
    kind: 'path',
    d: 'M 31.2 70 C 29.2 77.5, 32.5 84.5, 38.5 86.8 C 34.5 82.5, 33 76.5, 33.8 70.5 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 68.8 70 C 70.8 77.5, 67.5 84.5, 61.5 86.8 C 65.5 82.5, 67 76.5, 66.2 70.5 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Wide fluffy scalloped cream royal chest floof (zero bandana — clean plush fur!)
  {
    kind: 'path',
    d: 'M 36.8 57.2 C 34.5 63.5, 35.8 70, 38.5 72.5 L 39.8 71 C 41.2 78.2, 45.5 83.2, 50 84.8 C 54.5 83.2, 58.8 78.2, 60.2 71 L 61.5 72.5 C 64.2 70, 65.5 63.5, 63.2 57.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Soft cream cel-shadow along lower tummy
  {
    kind: 'path',
    d: 'M 42 82.8 C 45.5 85.2, 54.5 85.2, 58 82.8 C 54.5 84, 45.5 84, 42 82.8 Z',
    fill: CREAM_SHADOW,
    opacity: 0.65,
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT sitting golden corgi front leg curving from shoulder (33, 61)
  {
    kind: 'path',
    d: 'M 34.8 60.8 C 31.2 65.5, 32.5 75, 36.2 80.8 C 38.2 83.2, 42.5 82.6, 43.2 79.2 C 43.6 74.5, 41 67, 38.2 61.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Iconic crisp white Corgi sock paw
  {
    kind: 'path',
    d: 'M 34.2 75.2 C 35.5 78.6, 36.5 81, 38 81.8 C 40.2 82.6, 42.4 81.6, 43 79.2 C 43.2 77.6, 42.8 76, 42.2 74.8 C 39.8 75.6, 36.8 75.6, 34.2 75.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 38.2 82 L 38.4 79.8 M 40.6 81.8 L 40.5 79.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT sitting golden corgi front leg curving from shoulder (67, 61)
  {
    kind: 'path',
    d: 'M 65.2 60.8 C 68.8 65.5, 67.5 75, 63.8 80.8 C 61.8 83.2, 57.5 82.6, 56.8 79.2 C 56.4 74.5, 59 67, 61.8 61.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Iconic crisp white Corgi sock paw
  {
    kind: 'path',
    d: 'M 65.8 75.2 C 64.5 78.6, 63.5 81, 62 81.8 C 59.8 82.6, 57.6 81.6, 57 79.2 C 56.8 77.6, 57.2 76, 57.8 74.8 C 60.2 75.6, 63.2 75.6, 65.8 75.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 61.8 82 L 61.6 79.8 M 59.4 81.8 L 59.5 79.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  // Cute tucked cream corgi hind paw at bottom-left
  {
    kind: 'ellipse',
    cx: 36.2,
    cy: 88,
    rx: 6.2,
    ry: 3.4,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
  {
    kind: 'path',
    d: 'M 33.8 89.2 L 34.4 87.2 M 36.6 89.6 L 36.8 87.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  // Cute tucked cream corgi hind paw at bottom-right
  {
    kind: 'ellipse',
    cx: 63.8,
    cy: 88,
    rx: 6.2,
    ry: 3.4,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
  {
    kind: 'path',
    d: 'M 66.2 89.2 L 65.6 87.2 M 63.4 89.6 L 63.2 87.4',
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

export const CORGI: CharacterAppearanceDef = {
  id: 'corgi',
  name: 'Corgi',
  tagline: 'Star-eyed mochi fluffball with giant radar ears and crisp white socks',
  icon: 'delapouite/sitting-dog',
  massClass: 'nimble',
  defaultEyeStyle: 'star_eyes',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1650,
    breathIntensity: 0.04,
    tailCycleMs: 520,
    tailWagDeg: 22,
    earSwayDeg: 11,
    idleTiltDeg: 2.5,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 35, y: 26 },
    earFront: { x: 65, y: 26 },
    tail: { x: 70, y: 78 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.4 },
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
