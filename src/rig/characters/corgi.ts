import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Corgi — Fluffy Wide Radar-Ear Mochi Pup (Phase 3 R2 Critique Polish)
 *
 * Ref #09 dead-ringer polish:
 * - Broadened crisp white vertical forehead blaze (`~12.8u` wide at crown &
 *   generously wide between Corgi's star eyes!) flowing into full white cheeks.
 * - Plumper, softer rounded radar-ear tips with fuller warm dusty-peach inner
 *   ear ovals (`#E9B5A8`) and iconic 3-step inner ear fluff notch.
 * - Wider golden sitting haunches (`x=18..82`), softer plush double-tuft cheeks,
 *   and lighter `1.6u` inner front-leg creases starting softly at y=75 so the
 *   lush multi-tuft white chest floof feels extra cuddly and open (never boxed-in!).
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Golden-Butterscotch, Plush Cream & Dusty Peach)           */
/* ========================================================================== */

const PALETTE = {
  lit: '#F5C27D',             // Warm sunlit butterscotch highlight
  base: '#E8A85B',            // Cozy muted golden-fawn corgi coat
  shadow: '#CC863B',          // Warm honey-caramel cel shadow
  secondaryLit: '#FFFDF7',    // Soft ivory cream highlight
  secondary: '#FAF3E6',       // Plush cream blaze, chest floof & white socks
  secondaryShadow: '#E7DAC2', // Gentle parchment shadow
  accent: '#8299B8',          // Muted vintage slate-blue accent
  marking: '#E9B5A8',         // Fuller warm dusty-peach inner ears
  cheek: '#E48F88',           // Warm dusty rose blush
  iris: MOCHI_INK,
  lidFill: '#E8A85B',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CEL_SHADOW = '#C67E36';
const CREAM_SHADOW = '#DCC9AA';

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.2,
    eyeSpan: 22,        // Cleanly flanking Corgi's broad white vertical blaze (39 & 61)
    templeX: 23,
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.7,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 35,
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
    y: 72.5,
    width: 62,          // Wide round 64u golden sitting haunches (x=18..82)
    height: 32,
  },
  handR: {
    x: 80,
    y: 72,
    angle: 14,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.6,
    scale: 1.04,
    kind: 'canine',     // Ref #09 big joyful curved 'w' smile!
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Softer Double-Tuft Cheeks + Broad 12.8u White Blaze)   */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump 58u corgi head with softer, rounder double-tuft cheeks (x=21..79)
  {
    kind: 'path',
    d: 'M 50 21.5 C 63.8 21.5, 72.6 29.2, 74.6 39 C 77.6 41.4, 79 42.8, 78.6 43.8 L 76.4 45.4 C 78.4 46.8, 78.8 47.8, 78 48.6 C 72.6 55, 62.8 58.2, 50 58.2 C 37.2 58.2, 27.4 55, 22 48.6 C 21.2 47.8, 21.6 46.8, 23.6 45.4 L 21.4 43.8 C 21 42.8, 22.4 41.4, 25.4 39 C 27.4 29.2, 36.2 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked contour (bold 3.0u around crown & soft cheek tufts, easing softly at throat!)
  {
    kind: 'path',
    d: 'M 33.4 55.6 C 28 53.8, 24.2 51.4, 22 48.6 C 21.2 47.8, 21.6 46.8, 23.6 45.4 L 21.4 43.8 C 21 42.8, 22.4 41.4, 25.4 39 C 27.4 29.2, 36.2 21.5, 50 21.5 C 63.8 21.5, 72.6 29.2, 74.6 39 C 77.6 41.4, 79 42.8, 78.6 43.8 L 76.4 45.4 C 78.4 46.8, 78.8 47.8, 78 48.6 C 75.8 51.4, 72 53.8, 66.6 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'rim',
    d: 'M 37.8 25.4 C 42 23.2, 48 22.6, 54 23.3',
    strokeWidth: 2.0,
    opacity: 0.44,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Broad iconic white vertical forehead blaze (~12.8u wide!) flaring cleanly into full white cheeks (ref #09!)
  {
    kind: 'path',
    d: 'M 43.6 22.2 C 44.8 29.2, 44.4 38.2, 40.4 44.5 C 33.8 47.4, 27 48, 22.8 47.8 C 27.8 54.4, 37.6 57.6, 50 57.6 C 62.4 57.6, 72.2 54.4, 77.2 47.8 C 73 48, 66.2 47.4, 59.6 44.5 C 55.6 38.2, 55.2 29.2, 56.4 22.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Adorable tiny curved chin dimple directly under Corgi's joyful smile (ref #09!)
  {
    kind: 'path',
    d: 'M 47.5 53.2 Q 50 54.6 52.5 53.2',
    fill: 'none',
    stroke: CREAM_SHADOW,
    strokeWidth: 1.65,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 31 54.4 C 38.5 57.8, 61.5 57.8, 69 54.4 C 61.5 56.6, 38.5 56.6, 31 54.4 Z',
    fill: CREAM_SHADOW,
    opacity: 0.66,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 34 55.8 C 40.5 58.2, 59.5 58.2, 66 55.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.55,
    opacity: 0.68,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Plumper Rounded-Tip Giant Radar Ears + Fuller Peach Hollows)      */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 25.2 35 C 17 23.6, 17.6 8.2, 24.4 5.8 C 31.8 4, 39.8 13.6, 43.2 23.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Fuller warm dusty-peach inner ear oval (ref #09!)
  {
    kind: 'path',
    d: 'M 28 30.2 C 21.8 21.4, 22.4 10.6, 26.8 9 C 31.8 8, 37.4 15.8, 39.6 23.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Bold 3-step inner ear fluff notch
  {
    kind: 'path',
    d: 'M 30 28.6 L 33.6 26.4 L 32 24.8 L 36.2 23.6 L 34.6 22 L 39.2 22.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.55,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 74.8 35 C 83 23.6, 82.4 8.2, 75.6 5.8 C 68.2 4, 60.2 13.6, 56.8 23.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Fuller warm dusty-peach inner ear oval (ref #09!)
  {
    kind: 'path',
    d: 'M 72 30.2 C 78.2 21.4, 77.6 10.6, 73.2 9 C 68.2 8, 62.6 15.8, 60.4 23.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Bold 3-step inner ear fluff notch
  {
    kind: 'path',
    d: 'M 70 28.6 L 66.4 26.4 L 68 24.8 L 63.8 23.6 L 65.4 22 L 60.8 22.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.55,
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
    d: 'M 46.8 44.4 C 46.8 43.1, 53.2 43.1, 53.2 44.4 C 53.2 46.1, 51.1 47.4, 50 47.4 C 48.9 47.4, 46.8 46.1, 46.8 44.4 Z',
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
    cx: 81.5,
    cy: 77.5,
    r: 6.4,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
  {
    kind: 'circle',
    cx: 82.8,
    cy: 76.2,
    r: 2.9,
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. WIDE 64U SITTING HAUNCHES, LUSH CHEST FLOOF & LIGHT-CREASED SOCKS       */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Wide round 64u golden sitting Corgi haunches (x=18..82, y=55.5..89.6)
  {
    kind: 'path',
    d: 'M 30.8 55.5 C 21 62.5, 17.6 76, 22.8 84.5 C 27.8 89.4, 38.2 90.4, 50 90.4 C 61.8 90.4, 72.2 89.4, 77.2 84.5 C 82.4 76, 79 62.5, 69.2 55.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 22.4 70.5 C 19.6 78.8, 24 86.2, 32 88.6 C 27 83.8, 25 77.2, 26 70.8 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 77.6 70.5 C 80.4 78.8, 76 86.2, 68 88.6 C 73 83.8, 75 77.2, 74 70.8 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 20,
    ry: 4.2,
    fill: CEL_SHADOW,
    opacity: 0.18,
    skipInSilhouette: true,
  },
  // Lush jagged multi-tuft white chest floof (x=30..70, y=56.5..86 — Ref #09 centerpiece!)
  {
    kind: 'path',
    d: 'M 32.8 56.6 C 29.8 63.5, 31 71.2, 34.4 74.2 L 36.4 72.2 C 37.8 79.4, 42.2 84.8, 46 85.8 L 47.6 84.2 C 49.2 86.6, 50.8 86.6, 52.4 84.2 L 54 85.8 C 57.8 84.8, 62.2 79.4, 63.6 72.2 L 65.6 74.2 C 69 71.2, 70.2 63.5, 67.2 56.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 41 85.2 C 45 87.6, 55 87.6, 59 85.2 C 55 86.4, 45 86.4, 41 85.2 Z',
    fill: CREAM_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
  },
];

// Plush open-rooted white-sock front legs with LIGHT 1.6u inner crease so chest floof feels airy & uncaged!
const ARM_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 29.6 64.5 C 29.4 72.8, 32.4 85, 35.8 89.8 C 38.4 91.8, 43.2 91.2, 44 87.6 C 44.4 82, 42.4 73.5, 39.6 67.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 33.4 83.6 C 34.8 87.2, 35.8 89.8, 37.6 90.8 C 40 91.6, 42.8 90.6, 43.6 87.8 C 43.8 85.8, 43.2 84, 42.6 82.8 C 39.8 83.8, 36.4 84, 33.4 83.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Bold outer leg contour (2.4u) + light delicate inner leg crease (1.6u)
  {
    kind: 'path',
    d: 'M 30.6 72.4 C 31.8 79.4, 33.8 87.2, 35.8 89.8 C 38.4 91.8, 43.2 91.2, 44 87.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 44 87.6 C 44.2 83.8, 43.6 79, 42.6 76',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 38.6 90.6 L 38.9 88.2 M 41.4 90.4 L 41.3 88.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 70.4 64.5 C 70.6 72.8, 67.6 85, 64.2 89.8 C 61.6 91.8, 56.8 91.2, 56 87.6 C 55.6 82, 57.6 73.5, 60.4 67.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 66.6 83.6 C 65.2 87.2, 64.2 89.8, 62.4 90.8 C 60 91.6, 57.2 90.6, 56.4 87.8 C 56.2 85.8, 56.8 84, 57.4 82.8 C 60.2 83.8, 63.6 84, 66.6 83.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Bold outer leg contour (2.4u) + light delicate inner leg crease (1.6u)
  {
    kind: 'path',
    d: 'M 69.4 72.4 C 68.2 79.4, 66.2 87.2, 64.2 89.8 C 61.6 91.8, 56.8 91.2, 56 87.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 56 87.6 C 55.8 83.8, 56.4 79, 57.4 76',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 61.4 90.6 L 61.1 88.2 M 58.6 90.4 L 58.7 88.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 26,
    cy: 88.6,
    rx: 6.4,
    ry: 3.1,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
  {
    kind: 'path',
    d: 'M 23.4 89.8 L 24 87.8 M 26.2 90.2 L 26.4 88',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 74,
    cy: 88.6,
    rx: 6.4,
    ry: 3.1,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
  {
    kind: 'path',
    d: 'M 76.6 89.8 L 76 87.8 M 73.8 90.2 L 73.6 88',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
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
  tagline: 'Fluffy star-eyed pup with giant radar ears, white socks, and zoomie hops',
  icon: 'delapouite/sitting-dog',
  massClass: 'nimble',
  defaultEyeStyle: 'star_eyes',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1650,
    breathIntensity: 0.04,
    tailCycleMs: 520,
    tailWagDeg: 24,
    earSwayDeg: 11,
    idleTiltDeg: 2.5,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 32, y: 26 },
    earFront: { x: 68, y: 26 },
    armBack: { x: 30, y: 65 },
    armFront: { x: 70, y: 65 },
    tail: { x: 77, y: 78 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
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
