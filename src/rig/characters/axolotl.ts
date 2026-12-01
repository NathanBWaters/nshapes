import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Axolotl — Dreamy Pastel Chibi Water Sprite (Phase 3 R2 Critique Polish)
 *
 * Ref #08 dead-ringer polish:
 * - Pure, clean symmetrical front-facing chibi silhouette (removed clunky
 *   protruding side tail stick so silhouette matches Ref #08 seamlessly!).
 * - Softened coral gill frond outlines to Ref #08's delicate warm dusty plum-brown
 *   (`#5C3B3E`, `1.45u` stroke) with more organic feathered petal taper & slender
 *   pale-pink central veins (`0.95u`).
 * - Lightened open-rooted 3-fingered salamander arm contours (`1.95u`) for dreamy
 *   pastel softness, wide smooth pill head (`rx=26.8, ry=18.5`) with open throat +
 *   translucent rose cast chin shadow, and serene wide single-wave `~` smile!
 */

/* ========================================================================== */
/* 1. PALETTE & BOTANICAL CORAL GILL GRADIENTS                                */
/* ========================================================================== */

const PALETTE = {
  lit: '#FFE6EB',             // Soft sunlit pastel sakura highlight
  base: '#FAD1D7',            // Dreamy pastel blossom-pink body & head (ref #08 exact!)
  shadow: '#E6AEBA',          // Soft warm rose bounce shadow
  secondaryLit: '#F6BABD',    // Sunlit dusty coral frond highlight
  secondary: '#E68A8F',       // Botanical coral gill fronds
  secondaryShadow: '#CE6B72', // Deep warm dusty-coral shadow
  accent: '#FFF6F8',          // Juicy glossy pale-pink crown highlight pill
  marking: '#FFEDF1',         // Delicate pale-pink central gill stalks
  cheek: '#EB958E',           // Warm rosy cheek blush
  iris: MOCHI_INK,
  lidFill: '#FAD1D7',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const ROSE_SHADOW = '#E09EAD';
const GILL_STROKE = '#5C3B3E'; // Ref #08 warm dusty plum-brown delicate gill ink!

const GILL_GRADIENT_LEFT = {
  lit: '#F7BCBF',
  base: '#E68A8F',
  shadow: '#D16C73',
  x1: '0',
  y1: '0.2',
  x2: '1',
  y2: '0.85',
  stops: [
    { offset: 0, color: '#F7BCBF' },
    { offset: 0.55, color: '#E68A8F' },
    { offset: 1, color: '#D16C73' },
  ],
} as const;

const GILL_GRADIENT_RIGHT = {
  lit: '#F7BCBF',
  base: '#E68A8F',
  shadow: '#D16C73',
  x1: '1',
  y1: '0.2',
  x2: '0',
  y2: '0.85',
  stops: [
    { offset: 0, color: '#F7BCBF' },
    { offset: 0.55, color: '#E68A8F' },
    { offset: 1, color: '#D16C73' },
  ],
} as const;

const BELLY_SOFT_GLOW = {
  cx: '46%',
  cy: '42%',
  r: '58%',
  stops: [
    { offset: 0, color: '#FFEDF0', opacity: 0.74 },
    { offset: 0.68, color: '#FAD1D7', opacity: 0.16 },
    { offset: 1, color: '#E2A3B0', opacity: 0 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41,              // Gently lifted 0.5u for airy balance above serene `~` smile
    eyeSpan: 23,        // Wide dreamy spiral eyes (left 38.5, right 61.5)
    templeX: 24,
    rightTempleX: 76,
    angle: 0,
    eyeRadius: 4.8,
  },
  hat: {
    x: 50,
    y: 21.6,
    bandWidth: 37,
    angle: 0,
    earMode: 'behind',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 36,
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 42,          // Iconic chibi contrast: cute 40u pear body under wide 54u head!
    height: 31,
  },
  handR: {
    x: 75,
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
    scale: 1.05,
    kind: 'axolotl_wave', // Ref #08 silky single-wave salamander smile (`~`, zero nose!)
  },
};

/* ========================================================================== */
/* 3. HEAD & JUICY GLOSSY CROWN PILL (OPEN SEAMLESS THROAT!)                  */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Seamless filled 54u smooth pill-oval pastel-pink head (x=23.2..76.8, y=21.6..58.6)
  {
    kind: 'ellipse',
    cx: 50,
    cy: 40.1,
    rx: 26.8,
    ry: 18.5,
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked silhouette breaking smoothly across bottom-center throat (x=38.5..61.5)
  {
    kind: 'path',
    d: 'M 38.5 56.8 C 29 54.1, 23.2 47.6, 23.2 40.1 C 23.2 29.8, 35.2 21.6, 50 21.6 C 64.8 21.6, 76.8 29.8, 76.8 40.1 C 76.8 47.6, 71 54.1, 61.5 56.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft rose cel-shadow crescent along lower-right cheek curve
  {
    kind: 'path',
    d: 'M 33.5 53.8 C 42 58.2, 63.8 57.8, 71.8 50.8 C 75.2 47.4, 75.8 42.8, 75.5 39.2 C 74 47.8, 64.2 55.2, 50 55.8 C 42 56.2, 36.8 55.2, 33.5 53.8 Z',
    fill: ROSE_SHADOW,
    opacity: 0.4,
    skipInSilhouette: true,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Juicy angled cream-white crown highlight pill + sparkle dot (ref #08!)
  {
    kind: 'ellipse',
    cx: 40.4,
    cy: 26.2,
    rx: 4.9,
    ry: 2.0,
    fill: 'accent',
    opacity: 0.94,
    transform: 'rotate(-22 40.4 26.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 46.8,
    cy: 24.2,
    r: 0.9,
    fill: 'accent',
    opacity: 0.85,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. CROWN JEWEL: 6 DELICATE FEATHERED CORAL GILL FRONDS (1.45u PLUM INK!)   */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Top-left plush feathered coral gill frond with tapered organic tip (ref #08!)
  {
    kind: 'path',
    d: 'M 29.4 31.2 C 28.6 25.2, 23 15.6, 15.8 12.2 C 12.6 11.4, 11.6 15.8, 14.4 20.2 L 12.2 21.4 C 13.8 25.4, 17.8 28.4, 20.4 29.4 L 18.6 31.2 C 21.8 33.6, 26.2 34.4, 28.8 33.8 Z',
    gradient: GILL_GRADIENT_LEFT,
    stroke: GILL_STROKE,
    strokeWidth: MOCHI_STROKE.inner,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 28.4 32.4 Q 22.2 24.2 15.4 15.6 Q 21.2 25.8 27.2 33.4 Z',
    fill: 'marking',
    stroke: GILL_STROKE,
    strokeWidth: 0.9,
    skipInSilhouette: true,
  },
  // Middle-left widest feathered coral gill frond fanning gracefully horizontally left
  {
    kind: 'path',
    d: 'M 25.6 36.8 C 19.4 31.4, 10.4 28.4, 5.4 30.2 C 3.6 31.8, 5.4 36.6, 9.4 38.8 L 7.2 40.6 C 10.2 43.8, 15.4 44.8, 18.8 44 L 18 45.8 C 21.6 46.4, 24.6 44.8, 25.6 42.8 Z',
    gradient: GILL_GRADIENT_LEFT,
    stroke: GILL_STROKE,
    strokeWidth: MOCHI_STROKE.inner,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 25.2 39.6 Q 16.6 37.4 7.8 33.2 Q 16.2 39.2 24.8 41.2 Z',
    fill: 'marking',
    stroke: GILL_STROKE,
    strokeWidth: 0.9,
    skipInSilhouette: true,
  },
  // Lower-left soft feathery coral gill frond fanning outward-down-left
  {
    kind: 'path',
    d: 'M 26 44.4 C 20.6 45, 13.4 47.6, 10.4 51 C 9.8 53.6, 14 55.2, 18.2 53.8 L 18 55.4 C 21.8 55, 25.2 52.2, 27.4 48.8 Z',
    gradient: GILL_GRADIENT_LEFT,
    stroke: GILL_STROKE,
    strokeWidth: MOCHI_STROKE.inner,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 26.2 46.6 Q 19.6 48.8 13.2 51.2 Q 19.8 50.2 26.4 48 Z',
    fill: 'marking',
    stroke: GILL_STROKE,
    strokeWidth: 0.85,
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Top-right plush feathered coral gill frond with tapered organic tip (ref #08!)
  {
    kind: 'path',
    d: 'M 70.6 31.2 C 71.4 25.2, 77 15.6, 84.2 12.2 C 87.4 11.4, 88.4 15.8, 85.6 20.2 L 87.8 21.4 C 86.2 25.4, 82.2 28.4, 79.6 29.4 L 81.4 31.2 C 78.2 33.6, 73.8 34.4, 71.2 33.8 Z',
    gradient: GILL_GRADIENT_RIGHT,
    stroke: GILL_STROKE,
    strokeWidth: MOCHI_STROKE.inner,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 71.6 32.4 Q 77.8 24.2 84.6 15.6 Q 78.8 25.8 72.8 33.4 Z',
    fill: 'marking',
    stroke: GILL_STROKE,
    strokeWidth: 0.9,
    skipInSilhouette: true,
  },
  // Middle-right widest feathered coral gill frond fanning gracefully horizontally right
  {
    kind: 'path',
    d: 'M 74.4 36.8 C 80.6 31.4, 89.6 28.4, 94.6 30.2 C 96.4 31.8, 94.6 36.6, 90.6 38.8 L 92.8 40.6 C 89.8 43.8, 84.6 44.8, 81.2 44 L 82 45.8 C 78.4 46.4, 75.4 44.8, 74.4 42.8 Z',
    gradient: GILL_GRADIENT_RIGHT,
    stroke: GILL_STROKE,
    strokeWidth: MOCHI_STROKE.inner,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 74.8 39.6 Q 83.4 37.4 92.2 33.2 Q 83.8 39.2 75.2 41.2 Z',
    fill: 'marking',
    stroke: GILL_STROKE,
    strokeWidth: 0.9,
    skipInSilhouette: true,
  },
  // Lower-right soft feathery coral gill frond fanning outward-down-right
  {
    kind: 'path',
    d: 'M 74 44.4 C 79.4 45, 86.6 47.6, 89.6 51 C 90.2 53.6, 86 55.2, 81.8 53.8 L 82 55.4 C 78.2 55, 74.8 52.2, 72.6 48.8 Z',
    gradient: GILL_GRADIENT_RIGHT,
    stroke: GILL_STROKE,
    strokeWidth: MOCHI_STROKE.inner,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 73.8 46.6 Q 80.4 48.8 86.8 51.2 Q 80.2 50.2 73.6 48 Z',
    fill: 'marking',
    stroke: GILL_STROKE,
    strokeWidth: 0.85,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Clean Symmetrical Front-Facing Ref #08 Silhouette — Tucked!)      */
/* ========================================================================== */

// Ref #08 is a pure symmetrical front-facing chibi plush with no protruding side tail stick
const TAIL: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 6. CHIBI PEAR BODY, DELICATE 3-FINGERED HANDS & SEAMLESS FEET              */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Cute 40u pastel-pink pear body (x=30..70, y=54.5..87.2) with open top/bottom seams!
  {
    kind: 'path',
    d: 'M 36.2 54.8 C 30.2 63, 29 75.8, 33.8 83.6 C 37.2 87.2, 43.2 87.8, 50 87.8 C 56.8 87.8, 62.8 87.2, 66.2 83.6 C 71 75.8, 69.8 63, 63.8 54.8 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer pear flank & bottom-center belly contour (stops cleanly at leg roots!)
  {
    kind: 'path',
    d: 'M 36.2 55.6 C 30.2 63.4, 29 75.8, 33.8 83.6 M 44.2 87.2 C 47 87.8, 53 87.8, 55.8 87.2 M 66.2 83.6 C 71 75.8, 69.8 63.4, 63.8 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 49,
    cy: 73,
    rx: 15,
    ry: 12,
    radialGradient: BELLY_SOFT_GLOW,
    skipInSilhouette: true,
  },
  // Soft translucent rose cast chin shadow bridging head smoothly onto chest (ref #08 exact!)
  {
    kind: 'path',
    d: 'M 36.2 56.2 C 42.2 61.5, 57.8 61.5, 63.8 56.2 C 61.4 63.2, 38.6 63.2, 36.2 56.2 Z',
    fill: ROSE_SHADOW,
    opacity: 0.56,
    skipInSilhouette: true,
  },
  // Soft rose cel-shadow crescent along lower-right belly
  {
    kind: 'path',
    d: 'M 63.8 61.5 C 68.5 68.5, 68 79, 63.2 83.8 C 58.2 86.8, 43.5 87.2, 37.5 84.5 C 48.5 85.8, 60.5 83.2, 64 74.8 C 65.5 70.2, 65 65.2, 63.8 61.5 Z',
    fill: ROSE_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
];

// Delicate open-rooted 3-fingered salamander hands (lighter 1.95u contour for dreamy pastel charm!)
const ARM_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 35.6 61.5 C 33 66, 34.4 71.8, 39 74.8 C 40.8 75.8, 42.5 74.8, 42 73.2 C 43.6 73.8, 45.2 72.2, 44.2 70.8 C 45.6 70.6, 46 68.8, 44 67.8 C 41.8 66.8, 40.2 64.5, 39.2 61.5 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 34.8 65.4 C 34.2 69.2, 36.2 73, 39 74.8 C 40.8 75.8, 42.5 74.8, 42 73.2 C 43.6 73.8, 45.2 72.2, 44.2 70.8 C 45.6 70.6, 46 68.8, 44 67.8 C 42.2 66.8, 40.8 65.2, 40 63.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.95,
    lineCap: 'round',
    lineJoin: 'round',
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 64.4 61.5 C 67 66, 65.6 71.8, 61 74.8 C 59.2 75.8, 57.5 74.8, 58 73.2 C 56.4 73.8, 54.8 72.2, 55.8 70.8 C 54.4 70.6, 54 68.8, 56 67.8 C 58.2 66.8, 59.8 64.5, 60.8 61.5 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 65.2 65.4 C 65.8 69.2, 63.8 73, 61 74.8 C 59.2 75.8, 57.5 74.8, 58 73.2 C 56.4 73.8, 54.8 72.2, 55.8 70.8 C 54.4 70.6, 54 68.8, 56 67.8 C 57.8 66.8, 59.2 65.2, 60 63.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.95,
    lineCap: 'round',
    lineJoin: 'round',
  },
];

// Seamless continuous stubby flared standing feet
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 33.8 81.2 L 36.2 89.2 C 35.6 90.8, 37 91.8, 40.2 91.8 C 43 91.8, 44.4 90.8, 44.4 89.4 L 44.8 83.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 33.8 83.4 L 36.2 89.2 C 35.6 90.8, 37 91.8, 40.2 91.8 C 43 91.8, 44.4 90.8, 44.4 89.4 L 44.4 86.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 38.2 91 L 38.6 89.6 M 41.2 91.2 L 41.2 89.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.delicate,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 66.2 81.2 L 63.8 89.2 C 64.4 90.8, 63 91.8, 59.8 91.8 C 57 91.8, 55.6 90.8, 55.6 89.4 L 55.2 83.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 66.2 83.4 L 63.8 89.2 C 64.4 90.8, 63 91.8, 59.8 91.8 C 57 91.8, 55.6 90.8, 55.6 89.4 L 55.6 86.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 58.8 91.2 L 58.8 89.6 M 61.8 91 L 61.4 89.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.delicate,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const AXOLOTL: CharacterAppearanceDef = {
  id: 'axolotl',
  name: 'Axolotl',
  tagline: 'Dreamy pastel chibi water sprite with delicate spirals and 6 feathery coral gills',
  icon: 'caro-asercion/axolotl',
  massClass: 'standard',
  defaultEyeStyle: 'spiral_swirl',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2800,
    breathIntensity: 0.032,
    tailCycleMs: 2000,
    tailWagDeg: 10,
    earSwayDeg: 7.5,
    idleTiltDeg: 1.8,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 26, y: 39 },
    earFront: { x: 74, y: 39 },
    armBack: { x: 35, y: 63 },
    armFront: { x: 65, y: 63 },
    tail: { x: 67, y: 78 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.24 },
  parts: {
    head: HEAD,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    armFront: ARM_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
