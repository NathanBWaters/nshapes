import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Sly Fox — Plump Woodland Mochi Rogue (Phase 3 R2 Critique Polish)
 *
 * Ref #01 dead-ringer polish:
 * - Cocoa ear-tip gradient restricted crisply to the top ~26% of each broad
 *   leaf ear (rich fox apricot across the lower 74%!).
 * - Lifted `^ ^` eyes (`y=40.2`) & cream brow pips (`y=33.4`) for sweeter,
 *   fuller white lower-cheek breathing room around the cozy `w` smile.
 * - Wider seated haunches (`x=22..78`) and lighter `1.6u` inner front-leg
 *   creases pushed slightly wider so the big fluffy 5-tuft cream chest ruff
 *   dominates the bare torso just like Ref #01!
 */

/* ========================================================================== */
/* 1. PALETTE & REFINED FEATHERED FUR GRADIENTS                               */
/* ========================================================================== */

const PALETTE = {
  lit: '#F0AE73',             // Warm sunlit apricot highlight
  base: '#E49352',            // Cozy muted storybook fox coat
  shadow: '#C67538',          // Soft warm russet bounce shadow
  secondaryLit: '#FFFDF7',    // Soft parchment cream highlight
  secondary: '#FAF1E2',       // Warm cream cheeks, lush chest ruff & tail tip
  secondaryShadow: '#E6D4BC', // Gentle parchment cel shadow
  accent: '#634737',          // Warm cocoa accent
  marking: '#493226',         // Rich warm espresso-cocoa ear tips & socks
  cheek: '#E4938A',           // Soft dusty rose blush
  iris: MOCHI_INK,
  lidFill: '#E49352',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CEL_SHADOW = '#C17034';
const CREAM_SHADOW = '#DECBB0';

/** Cocoa ear-tip frost fading cleanly across ONLY the top ~28% of each ear (ref #01!) */
const EAR_FUR_GRADIENT = {
  lit: '#3F2B21',
  base: '#E49352',
  shadow: '#EEAA6D',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#3F2B21' },
    { offset: 0.16, color: '#51372A' },
    { offset: 0.29, color: '#D48448' },
    { offset: 0.44, color: '#E49352' },
    { offset: 1, color: '#EEAA6D' },
  ],
} as const;

/** Feathered cocoa paw fade dipping ONLY the lower third of each slender sitting leg */
const PAW_FUR_GRADIENT = {
  lit: '#E49352',
  base: '#7D543B',
  shadow: '#493226',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#E49352' },
    { offset: 0.56, color: '#DF8E4E' },
    { offset: 0.72, color: '#7D543B' },
    { offset: 0.86, color: '#513729' },
    { offset: 1, color: '#432C21' },
  ],
} as const;

const HIND_PAW_GRADIENT = {
  lit: '#634535',
  base: '#4B3327',
  shadow: '#38251C',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 40.2,            // Lifted +1.3u for sweeter plush cream lower-cheek breathing room!
    eyeSpan: 22,        // Wide sweet `^ ^` smiling arcs (left 39, right 61)
    templeX: 23,
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.5,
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
    width: 37,
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 56,          // Wider plush seated fox haunches (x=22..78)
    height: 32,
  },
  handR: {
    x: 79,
    y: 72,
    angle: 14,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.4,
    scale: 1.02,
    kind: 'canine',     // Ref #01 iconic sweet plush 'w' smile under dark oval nose
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Wide 58u Diamond-Oval Cheek Fluff + Lifted Brow Pips)  */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.5 C 63.5 21.5, 72.2 29, 74.5 39.2 L 79.4 45.2 C 74.5 52.8, 63.2 58.2, 50 58.2 C 36.8 58.2, 25.5 52.8, 20.6 45.2 L 25.5 39.2 C 27.8 29, 36.5 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 33.5 55.2 C 27.2 52.4, 22.8 48.8, 20.6 45.2 L 25.5 39.2 C 27.8 29, 36.5 21.5, 50 21.5 C 63.5 21.5, 72.2 29, 74.5 39.2 L 79.4 45.2 C 77.2 48.8, 72.8 52.4, 66.5 55.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'rim',
    d: 'M 38.5 25.5 C 43 23.2, 48.8 22.6, 54.8 23.3',
    strokeWidth: 2.0,
    opacity: 0.42,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Sweeping plush cream cheek & jaw mask rising gently under lifted `^ ^` eyes
  {
    kind: 'path',
    d: 'M 21.8 45.8 Q 35 40.6 50 45 Q 65 40.6 78.2 45.8 C 72.8 53.2, 62.5 57.6, 50 57.6 C 37.5 57.6, 27.2 53.2, 21.8 45.8 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 31.5 54 C 38.5 57.6, 61.5 57.6, 68.5 54 C 61.5 56.4, 38.5 56.4, 31.5 54 Z',
    fill: CREAM_SHADOW,
    opacity: 0.68,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 34 55.4 C 40.5 58.2, 59.5 58.2, 66 55.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.55,
    opacity: 0.68,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Lifted plump tilted cream oval eyebrow pips (ref #01 sweet forehead proportions!)
  {
    kind: 'ellipse',
    cx: 41.8,
    cy: 33.4,
    rx: 2.6,
    ry: 1.55,
    fill: 'secondary',
    transform: 'rotate(-22 41.8 33.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 58.2,
    cy: 33.4,
    rx: 2.6,
    ry: 1.55,
    fill: 'secondary',
    transform: 'rotate(22 58.2 33.4)',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Broad Leaf Ears With Top-26% Feathered Cocoa Frost!)              */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 26.8 34.8 C 21.6 24, 21.8 10.6, 26.2 6.8 C 32.5 9.2, 39.8 16.5, 43.2 23.2 Z',
    gradient: EAR_FUR_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 29.5 29.8 C 26 22.8, 26 14.8, 28 11.8 C 31.8 13.8, 36.8 19.2, 39 24.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 31.8 27.6 L 34.8 25.8 L 33.6 24.4 L 37.2 23.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 73.2 34.8 C 78.4 24, 78.2 10.6, 73.8 6.8 C 67.5 9.2, 60.2 16.5, 56.8 23.2 Z',
    gradient: EAR_FUR_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 70.5 29.8 C 74 22.8, 74 14.8, 72 11.8 C 68.2 13.8, 63.2 19.2, 61 24.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 68.2 27.6 L 65.2 25.8 L 66.4 24.4 L 62.8 23.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Cozy Horizontal-Oval Dark Fox Nose)                      */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 47 44.3 C 47 43.1, 53 43.1, 53 44.3 C 53 45.9, 51 47, 50 47 C 49 47, 47 45.9, 47 44.3 Z',
    fill: 'stroke',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Oversized Sweeping Bushy Tail With 4-Tuft Scalloped Flame Tip)    */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 69.5 85.2 C 83.2 87.6, 95.8 77.2, 95 61.5 C 94.5 53.2, 88.8 46.8, 85.8 45.2 C 85.4 51, 79.8 55.8, 74.2 60.8 C 68.5 66.2, 68 76, 69.5 85.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 70.5 84 C 82.2 86, 93.4 76.5, 93.6 64.2 C 90.2 73.5, 80.8 79.8, 71 79.5 Z',
    fill: CEL_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 85.8 45.2 C 88.8 46.8, 94.5 53.2, 95 61.5 L 92.4 66.2 L 89.4 61.2 L 86.2 66.8 L 83.4 60.8 L 79.6 64.5 L 77.8 58.6 C 82 54.8, 85.4 50.5, 85.8 45.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. WIDE SEATED HAUNCHES, BIG CHEST RUFF & LIGHT-CREASED COCOA PAWS         */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Wider plump seated fox haunches (x=22..78, y=55.5..89.5)
  {
    kind: 'path',
    d: 'M 32 55.5 C 24.5 62.5, 21.2 76.5, 26 84.5 C 30.5 89.2, 40 90, 50 90 C 60 90, 69.5 89.2, 74 84.5 C 78.8 76.5, 75.5 62.5, 68 55.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 25.5 71 C 23 78.8, 26.8 86, 33.8 88.4 C 29.4 83.8, 27.6 77.5, 28.4 71.2 Z',
    fill: CEL_SHADOW,
    opacity: 0.32,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 74.5 71 C 77 78.8, 73.2 86, 66.2 88.4 C 70.6 83.8, 72.4 77.5, 71.6 71.2 Z',
    fill: CEL_SHADOW,
    opacity: 0.32,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 19,
    ry: 4,
    fill: CEL_SHADOW,
    opacity: 0.18,
    skipInSilhouette: true,
  },
  // BIG fluffy dominant 5-tuft scalloped cream chest ruff (x=32..68, y=56.5..82 — Ref #01 centerpiece!)
  {
    kind: 'path',
    d: 'M 33.2 56.6 C 31.2 63.2, 32.5 70.4, 35.8 73.2 L 37.6 71.2 C 39.2 76.8, 43 80.5, 46.2 81.2 L 47.6 79.6 C 48.8 82.2, 51.2 82.2, 52.4 79.6 L 53.8 81.2 C 57 80.5, 60.8 76.8, 62.4 71.2 L 64.2 73.2 C 67.5 70.4, 68.8 63.2, 66.8 56.6 Z',
    fill: 'secondary',
    stroke: CREAM_SHADOW,
    strokeWidth: 1.25,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 84,
    rx: 8,
    ry: 5.5,
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

// Slender open-rooted front legs pushed slightly wider with LIGHT 1.6u inner crease so big chest ruff shines!
const ARM_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 30.2 64.5 C 30.2 72.5, 33 84.8, 36.4 89.8 C 38.6 91.6, 43 91.2, 43.8 87.5 C 44.2 82, 42.2 73.5, 39.5 67.2 Z',
    gradient: PAW_FUR_GRADIENT,
    stroke: 'none',
  },
  // Bold outer leg contour (2.4u) + light delicate inner leg crease (1.6u)
  {
    kind: 'path',
    d: 'M 31.2 71.8 C 32.4 78.8, 34.4 87, 36.4 89.8 C 38.6 91.6, 43 91.2, 43.8 87.5',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 43.8 87.5 C 44 83.6, 43.4 78.8, 42.4 75.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 38.4 90.6 L 38.7 88.2 M 41.2 90.4 L 41.1 88.2',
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
    d: 'M 69.8 64.5 C 69.8 72.5, 67 84.8, 63.6 89.8 C 61.4 91.6, 57 91.2, 56.2 87.5 C 55.8 82, 57.8 73.5, 60.5 67.2 Z',
    gradient: PAW_FUR_GRADIENT,
    stroke: 'none',
  },
  // Bold outer leg contour (2.4u) + light delicate inner leg crease (1.6u)
  {
    kind: 'path',
    d: 'M 68.8 71.8 C 67.6 78.8, 65.6 87, 63.6 89.8 C 61.4 91.6, 57 91.2, 56.2 87.5',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 56.2 87.5 C 56 83.6, 56.6 78.8, 57.6 75.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 61.6 90.6 L 61.3 88.2 M 58.8 90.4 L 58.9 88.2',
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
    cx: 28.8,
    cy: 88.6,
    rx: 6.2,
    ry: 3.1,
    gradient: HIND_PAW_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
  {
    kind: 'path',
    d: 'M 26.2 89.8 L 26.8 87.8 M 29 90.2 L 29.2 88',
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
    cx: 71.2,
    cy: 88.6,
    rx: 6.2,
    ry: 3.1,
    gradient: HIND_PAW_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
  {
    kind: 'path',
    d: 'M 73.8 89.8 L 73.2 87.8 M 71 90.2 L 70.8 88',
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

export const SLY_FOX: CharacterAppearanceDef = {
  id: 'sly_fox',
  name: 'Sly Fox',
  tagline: 'Fluffy mochi woodland rogue with feathered cocoa paws and a sweeping flame tail',
  icon: 'caro-asercion/fox',
  massClass: 'nimble',
  defaultEyeStyle: 'happy_arcs',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2300,
    breathIntensity: 0.03,
    tailCycleMs: 1500,
    tailWagDeg: 16,
    earSwayDeg: 9,
    idleTiltDeg: 2.2,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 33, y: 26 },
    earFront: { x: 67, y: 26 },
    armBack: { x: 31, y: 65 },
    armFront: { x: 69, y: 65 },
    tail: { x: 71, y: 78 },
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
