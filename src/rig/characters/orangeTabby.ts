import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Orange Tabby — Plump Rice-Ball Mochi Cat (Phase 4 Articulated Studio Rig)
 *
 * Preserves 100% of our 8.6/10 Ref #05 portrait likeness while upgrading full-body acting:
 * - Round domed crown (`y=20.4..58.4`) + volumetric `HEAD_BACK` for real 360° spins!
 * - Stubby rounded cat ears, teardrop forehead stripes, raised cream muzzle peak,
 *   airy curved whiskers, and giant uninterrupted cream rice-ball belly oval!
 * - Seamless rounded shoulder-capped 2-segment gesturing arms (`armBack/forearmBack`,
 *   `armFront/forearmFront`) + 6 Klei discrete paw gestures (`wave`, `fist`, `clap`,
 *   `cheek`, `point`, `guard`) with `sockets.handR` glued directly to the right paw tip!
 * - Real visible grounded cream-dipped sitting/stepping kitty paws (`LEG_BACK`/`LEG_FRONT`)!
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Golden-Ginger-Biscuit Storybook Palette — Zero Neon)      */
/* ========================================================================== */

const PALETTE = {
  lit: '#EFC693',             // Warm soft biscuit sunlit highlight
  base: '#DFA96E',            // Cozy muted golden-ginger-biscuit coat
  shadow: '#C2864B',          // Gentle warm caramel bounce shadow
  secondaryLit: '#FFFDF7',    // Warm parchment cream highlight
  secondary: '#FAF2E4',       // Plush cream muzzle, giant belly cloud & paw tips
  secondaryShadow: '#E5D5BC', // Gentle warm tan-cream shadow
  accent: '#B95A45',          // Muted storybook terracotta accent
  marking: '#966540',         // Soft velvety toasted-chestnut tabby stripes
  cheek: '#E8978F',           // Warm dusty rose blush & inner ear pink
  iris: MOCHI_INK,
  lidFill: '#DFA96E',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CEL_SHADOW = '#B97C42';
const CREAM_SHADOW = '#DCC9AE';

const BELLY_GLOW = {
  cx: '50%',
  cy: '42%',
  r: '58%',
  stops: [
    { offset: 0, color: '#FFFDF9', opacity: 0.76 },
    { offset: 0.65, color: '#FAF2E4', opacity: 0.22 },
    { offset: 1, color: '#E2CEB3', opacity: 0 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41,
    eyeSpan: 22,        // Serene wide `- -` eyes (left 39, right 61)
    templeX: 23,        // Round plush cheek contour
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21,
    bandWidth: 37,      // Hugs rounder domed crown cleanly between stubby ears
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 39,
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 56,          // Plush rice-ball pear tummy aligned cleanly with slim tailored waistcoat & arms
    height: 32,
  },
  handR: {
    x: 65.4,
    y: 82.2,
    angle: 12,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.4,
    scale: 1.0,
    kind: 'cat',        // Ref #05 iconic cozy inverted-Y kitty mouth under tiny nose
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Round Domed Crown + Raised Cream Peak + Airy Whiskers) */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Rounder, softer domed 56u cat head (y=20.4..58.2, zero flat boxy top or cheek pinch!)
  {
    kind: 'path',
    d: 'M 50 20.4 C 65.2 20.4, 77.6 29.8, 77.8 42.4 C 78 52.8, 67.2 58.4, 50 58.4 C 32.8 58.4, 22 52.8, 22.2 42.4 C 22.4 29.8, 34.8 20.4, 50 20.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Organic Ref #05 skull-into-ear open contour: 3 unbroken cheek/crown arcs stopping cleanly at ear bases (ZERO sealed "sticker ears"!)
  {
    kind: 'path',
    d: 'M 25.8 29.6 C 23.6 33.2, 22.3 37.6, 22.2 42.4 C 22.0 52.6, 32.8 58.2, 50 58.2 C 67.2 58.2, 78.0 52.6, 77.8 42.4 C 77.7 37.6, 76.4 33.2, 74.2 29.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 42.2 21.6 C 44.6 20.7, 47.3 20.4, 50.0 20.4 C 52.7 20.4, 55.4 20.7, 57.8 21.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft warm sunlit dome rim
  {
    kind: 'rim',
    d: 'M 38 25.4 C 42 22.8, 46.5 22.0, 52.0 22.2',
    strokeWidth: 2.0,
    opacity: 0.38,
  },
];

// Volumetric back-of-head silhouette for real 360° Happy Zoomies spins (`|headYaw| > 0.86`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 20.4 C 65.2 20.4, 77.6 29.8, 77.8 42.4 C 78 52.8, 67.2 58.4, 50 58.4 C 32.8 58.4, 22 52.8, 22.2 42.4 C 22.4 29.8, 34.8 20.4, 50 20.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Lower nape warm bounce shadow
  {
    kind: 'path',
    d: 'M 30 51.8 C 39 57.6, 61 57.6, 70 51.8 C 61 55.6, 39 55.6, 30 51.8 Z',
    fill: CEL_SHADOW,
    opacity: 0.32,
    skipInSilhouette: true,
  },
  // Bold sweeping chestnut back-of-head tabby stripes (center spine + flanking crown stripes)
  {
    kind: 'path',
    d: 'M 47.4 21.4 C 47.2 29, 48.2 38, 50 43.2 C 51.8 38, 52.8 29, 52.6 21.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 38.6 23.2 C 39.2 30.2, 41.2 37.4, 43.4 40.4 C 44.6 38.2, 44 30, 42.6 22 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 61.4 23.2 C 60.8 30.2, 58.8 37.4, 56.6 40.4 C 55.4 38.2, 56 30, 57.4 22 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 24.4 41.2 Q 30.8 42.4 35.8 44.6 M 75.6 41.2 Q 69.2 42.4 64.2 44.6',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.8,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Seamless open skull-into-ear contour on rear view too!
  {
    kind: 'path',
    d: 'M 25.8 29.6 C 23.6 33.2, 22.3 37.6, 22.2 42.4 C 22.0 52.6, 32.8 58.2, 50 58.2 C 67.2 58.2, 78.0 52.6, 77.8 42.4 C 77.7 37.6, 76.4 33.2, 74.2 29.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 42.2 21.6 C 44.6 20.7, 47.3 20.4, 50.0 20.4 C 52.7 20.4, 55.4 20.7, 57.8 21.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'rim',
    d: 'M 38 25.4 C 42 22.8, 46.5 22.0, 52.0 22.2',
    strokeWidth: 2.0,
    opacity: 0.38,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Raised cream lower-cheek dome peaking in a soft inverted-V right under the `- -` eyes (ref #05!)
  {
    kind: 'path',
    d: 'M 23.4 47.4 Q 34.2 45.2 44.5 42.2 Q 50 39.8 55.5 42.2 Q 65.8 45.2 76.6 47.4 C 75.2 54.4, 64.5 58, 50 58 C 35.5 58, 24.8 54.4, 23.4 47.4 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Soft warm cream chin cel-shadow crescent (solid uniform dark jawline is supplied cleanly by HEAD!)
  {
    kind: 'path',
    d: 'M 30.8 54.4 C 38.2 58.0, 61.8 58.0, 69.2 54.4 C 61.8 56.6, 38.2 56.6, 30.8 54.4 Z',
    fill: CREAM_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
  },
  // 3 soft tapered teardrop tabby forehead stripes (ref #05 cozy organic shape!)
  {
    kind: 'path',
    d: 'M 47.6 21.4 C 47.6 26.2, 48.6 31.8, 50 32.4 C 51.4 31.8, 52.4 26.2, 52.4 21.4 C 51 21.2, 49 21.2, 47.6 21.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 40.4 22.8 C 41.2 26.8, 42.8 30.2, 44.2 30.5 C 45.2 29.4, 44.8 25.8, 43.8 22 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 59.6 22.8 C 58.8 26.8, 57.2 30.2, 55.8 30.5 C 54.8 29.4, 55.2 25.8, 56.2 22 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // 2 tiny cute tilted tabby eyebrow flecks
  {
    kind: 'ellipse',
    cx: 40.6,
    cy: 34.8,
    rx: 1.75,
    ry: 0.85,
    fill: 'marking',
    transform: 'rotate(-16 40.6 34.8)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 59.4,
    cy: 34.8,
    rx: 1.75,
    ry: 0.85,
    fill: 'marking',
    transform: 'rotate(16 59.4 34.8)',
    skipInSilhouette: true,
  },
  // Twin soft outer cheek tabby stripes
  {
    kind: 'path',
    d: 'M 23.4 39.4 C 27 39, 30.6 39.6, 31.6 40.8 C 30.2 42, 26.2 42, 23.2 41.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 23 43.8 C 25.8 43.4, 28.6 44, 29.6 44.8 C 28.2 45.6, 25.4 45.6, 23.2 45.2 Z',
    fill: 'marking',
    opacity: 0.82,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 76.6 39.4 C 73 39, 69.4 39.6, 68.4 40.8 C 69.8 42, 73.8 42, 76.8 41.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 77 43.8 C 74.2 43.4, 71.4 44, 70.4 44.8 C 71.8 45.6, 74.6 45.6, 76.8 45.2 Z',
    fill: 'marking',
    opacity: 0.82,
    skipInSilhouette: true,
  },
  // Airy lengthened curved whiskers (~11u, delicate 1.35u stroke) rooted cleanly inside cheeks + yaw-culled on far profile & visible in #121212 silhouette!
  {
    kind: 'group',
    hideOnYawSide: 'right',
    children: [
      { kind: 'path', d: 'M 26.8 44.2 Q 20.6 43.8 14.8 45.2', fill: 'none', stroke: 'stroke', strokeWidth: 1.35, lineCap: 'round' },
      { kind: 'path', d: 'M 27.2 47.0 Q 21.2 47.8 15.6 50.2', fill: 'none', stroke: 'stroke', strokeWidth: 1.35, lineCap: 'round' },
    ],
  },
  {
    kind: 'group',
    hideOnYawSide: 'left',
    children: [
      { kind: 'path', d: 'M 73.2 44.2 Q 79.4 43.8 85.2 45.2', fill: 'none', stroke: 'stroke', strokeWidth: 1.35, lineCap: 'round' },
      { kind: 'path', d: 'M 72.8 47.0 Q 78.8 47.8 84.4 50.2', fill: 'none', stroke: 'stroke', strokeWidth: 1.35, lineCap: 'round' },
    ],
  },
];

/* ========================================================================== */
/* 4. EARS (Seamless Skull-Flowing Cat Ears + Back-View Pink Culling!)        */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Deeply rooted ear fill seamlessly merging into skull (ZERO gap on ear perks!)
  {
    kind: 'path',
    d: 'M 24.8 33.0 C 24.6 24.0, 26.8 15.4, 30.2 14.8 C 33.8 14.2, 40.6 18.8, 44.0 24.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open ear rim stroke flowing seamlessly into HEAD cheek/crown arcs (ZERO closed base sticker line!)
  {
    kind: 'path',
    d: 'M 25.6 30.2 C 24.8 22.6, 26.8 15.4, 30.2 14.8 C 33.8 14.2, 39.8 18.4, 42.4 21.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.85,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Warm dusty-pink inner ear hollow (frontOnly -> hides cleanly on 360° back view!)
  {
    kind: 'path',
    d: 'M 28.4 27.8 C 28 22.4, 29.4 18.2, 31.4 17.8 C 33.6 17.4, 37.8 20.4, 39.6 23.6 Z',
    fill: '#EC9FA0',
    opacity: 0.85,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Delicate inner ear fur notch (frontOnly!)
  {
    kind: 'path',
    d: 'M 31.4 25.6 L 34.2 24.2 L 33.2 23.2 L 36.4 22.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 75.2 33.0 C 75.4 24.0, 73.2 15.4, 69.8 14.8 C 66.2 14.2, 59.4 18.8, 56.0 24.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 74.4 30.2 C 75.2 22.6, 73.2 15.4, 69.8 14.8 C 66.2 14.2, 60.2 18.4, 57.6 21.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.85,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Warm dusty-pink inner ear hollow (frontOnly -> hides cleanly on 360° back view!)
  {
    kind: 'path',
    d: 'M 71.6 27.8 C 72 22.4, 70.6 18.2, 68.6 17.8 C 66.4 17.4, 62.2 20.4, 60.4 23.6 Z',
    fill: '#EC9FA0',
    opacity: 0.85,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Delicate inner ear fur notch (frontOnly!)
  {
    kind: 'path',
    d: 'M 68.6 25.6 L 65.8 24.2 L 66.8 23.2 L 63.6 22.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Tiny Cute Espresso Cat Nose — Visible Above Open Mouths) */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'polygon',
    points: '48.1,42.8 51.9,42.8 50,44.9',
    fill: 'stroke',
    stroke: 'stroke',
    strokeWidth: 1.05,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Plump Striped Curled Cat Tail — Clean Negative Space From Flank)  */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 23.6 84.4 C 11.4 84.2, 4.4 77.8, 4.6 69.2 C 4.8 63.8, 10.6 62.8, 12.4 67.4 C 13.6 71.6, 15.2 76.6, 24.6 78.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 4.8 69.0 C 5.0 64.0, 10.6 63.2, 12.2 67.4 L 12.6 69.8 C 9.8 70.4, 7.0 70.2, 4.8 69.0 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 6.2 74.6 Q 9.8 73.0 13.8 73.6 M 11.2 80.2 Q 14.8 77.6 18.4 77.8',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. SCULPTED REF #05 TEARDROP CREAM BELLY & 360° WRAP-AROUND TABBY STRIPES  */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Extra-plump rice-ball pear cat body (`x=20..80, y=54.5..88.8`) seamlessly uniting into extended-root stepping kitty feet!
  {
    kind: 'path',
    d: 'M 29.5 54.5 C 21.2 61.5, 19.0 75.0, 23.6 83.6 C 27.8 88.2, 37.5 89.0, 50 89.0 C 62.5 89.0, 72.2 88.2, 76.4 83.6 C 81.0 75.0, 78.8 61.5, 70.5 54.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft warm cel-shadow crescent along lower-right flank
  {
    kind: 'path',
    d: 'M 72.2 59.5 C 78.6 67.2, 78.4 79.2, 71.8 85.0 C 64.8 88.2, 46 88.6, 36.8 87.2 C 53 87.2, 67.2 83.4, 71.4 73.8 C 73.2 69.2, 73.2 63.8, 72.2 59.5 Z',
    fill: CEL_SHADOW,
    opacity: 0.28,
    skipInSilhouette: true,
  },
  // Continuous 360° wrap-around chestnut flank tabby stripes (in `bodyFill` so side profiles f12 & f25 NEVER lose stripes!)
  {
    kind: 'path',
    d: 'M 23.4 63.0 Q 27.4 65.0 30.2 67.2 M 21.0 70.0 Q 25.4 71.8 29.0 74.0 M 22.0 77.2 Q 25.8 78.6 29.0 80.0',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.7,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 76.6 63.0 Q 72.6 65.0 69.8 67.2 M 79.0 70.0 Q 74.6 71.8 71.0 74.0 M 78.0 77.2 Q 74.2 78.6 71.0 80.0',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.7,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Soft cast shadow under chin (strictly frontOnly!)
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 20,
    ry: 4.0,
    fill: CEL_SHADOW,
    opacity: 0.24,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Sculpted Ref #05 teardrop cream belly (narrower at shoulders `35.4..64.6` & between hips `40.4..59.6` so orange arm & leg roots NEVER paste unstroked orange onto white fur!)
  {
    kind: 'path',
    d: 'M 50 58.2 C 59.2 58.2, 65.2 61.8, 66.8 68.8 C 68.0 74.4, 65.8 79.8, 60.4 83.2 C 57.2 85.2, 53.8 86.2, 50 86.2 C 46.2 86.2, 42.8 85.2, 39.6 83.2 C 34.2 79.8, 32.0 74.4, 33.2 68.8 C 34.8 61.8, 40.8 58.2, 50 58.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 71.5,
    rx: 15.2,
    ry: 12.2,
    radialGradient: BELLY_GLOW,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Authentic 360° back-view chestnut tabby dorsal stripes + warm nape cast shadow (`backOnly: true`!)
  {
    kind: 'path',
    d: 'M 33.5 55.6 C 42.0 60.2, 58.0 60.2, 66.5 55.6 C 61.5 62.6, 38.5 62.6, 33.5 55.6 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
    backOnly: true,
  },
  {
    kind: 'path',
    d: 'M 47.2 58.0 C 46.8 67.0, 47.8 76.0, 50.0 82.0 C 52.2 76.0, 53.2 67.0, 52.8 58.0 Z',
    fill: 'marking',
    opacity: 0.88,
    skipInSilhouette: true,
    backOnly: true,
  },
  {
    kind: 'path',
    d: 'M 28.0 66.2 Q 36.0 68.4 42.4 70.0 M 26.2 73.2 Q 35.0 75.4 41.8 76.8 M 72.0 66.2 Q 64.0 68.4 57.6 70.0 M 73.8 73.2 Q 65.0 75.4 58.2 76.8',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.8,
    lineCap: 'round',
    opacity: 0.88,
    skipInSilhouette: true,
    backOnly: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 7B. SEAMLESS ROUNDED-SHOULDER 2-SEGMENT ARMS + KLEI PAW GESTURE VARIANTS   */
/* -------------------------------------------------------------------------- */

const PAW_PAD_PINK = '#F1A6A1';

function buildTabbyUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Tucked FLUSH inside Ref #05's plush pear flank (zero side teapot bulge!):
  // Shoulder S = (30, 64.5) left / (70, 64.5) right -> Elbow E = (31.5, 74) / (68.5, 74)
  const sx = 50 + side * 20;
  const ex = 50 + side * 18.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    // Seamless coat-colored rounded shoulder & elbow caps (`stroke: 'none'`) — invisible at rest, zero tear at -145°!
    { kind: 'circle', cx: sx, cy: 64.5, r: 4.5, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.8)} 65.4 L ${xe(-3.7)} 74.0 A 3.85 3.85 0 0 ${side > 0 ? 0 : 1} ${xe(3.85)} 74.0 L ${x(4.2)} 64.0 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 74, r: 3.85, fill: 'primary', stroke: 'none' },
    // Clean outer arm contour tucked gently inside Tabby's orange flank (outlined cleanly when raised overhead!)
    {
      kind: 'path',
      d: `M ${x(3.4)} 66.2 C ${x(4.0)} 69.0, ${xe(4.1)} 71.6, ${xe(3.85)} 74.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.2,
      lineCap: 'round',
    },
    // Whisper-soft inner arm crease easing down along Tabby's plush cream tummy border
    {
      kind: 'path',
      d: `M ${x(-3.5)} 68.4 C ${xe(-3.6)} 70.6, ${xe(-3.8)} 72.4, ${xe(-3.7)} 74.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.5,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

function buildTabbyForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (31.5, 74) / (68.5, 74) -> Paw P = (34.8, 82.6) / (65.2, 82.6)
  // Rests naturally along the lower cream tummy rim just like Ref #05!
  const ex = 50 + side * 18.5;
  const px = 50 + side * 15.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  // Seamless rounded elbow cap + golden-ginger wrist segment shared across every gesture
  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 74, r: 3.8, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.75)} 73.8 C ${x(3.7)} 77.2, ${xp(4.0)} 80.2, ${xp(3.3)} 82.4 L ${xp(-3.3)} 82.4 C ${xp(-4.0)} 80.0, ${x(-3.8)} 77.0, ${x(-3.7)} 73.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    // Signature chestnut tabby wrist stripe
    {
      kind: 'path',
      d: `M ${x(2.8)} 77.6 Q ${xp(0.4)} 78.2 ${xp(-2.4)} 77.5`,
      fill: 'none',
      stroke: 'marking',
      strokeWidth: 2.0,
      lineCap: 'round',
      skipInSilhouette: true,
    },
    // Bold outer leg curve (2.35u) + light delicate inner tummy crease (1.55u) matching R3 Ref #05!
    {
      kind: 'path',
      d: `M ${x(3.75)} 74.0 C ${x(3.8)} 77.0, ${xp(4.0)} 79.8, ${xp(3.6)} 81.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.65)} 74.6 C ${x(-3.8)} 77.2, ${xp(-3.9)} 79.8, ${xp(-3.5)} 81.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.55,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];

  if (gesture === 'wave') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.8)} 80.4 C ${xp(-5.6)} 82.0, ${xp(-4.6)} 85.2, ${xp(-2.4)} 84.6 C ${xp(-1.6)} 86.4, ${xp(1.4)} 86.4, ${xp(2.2)} 84.6 C ${xp(4.4)} 85.4, ${xp(5.6)} 82.6, ${xp(3.8)} 80.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 82.6, rx: 2.1, ry: 1.45, fill: PAW_PAD_PINK, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.2)} 80.4 C ${xp(-5.4)} 82.0, ${xp(-4.6)} 85.6, ${xp(-1.6)} 85.8 L ${xp(2.2)} 85.8 C ${xp(4.8)} 85.6, ${xp(5.4)} 82.4, ${xp(3.8)} 80.2 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.4,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 82.0 C ${xp(-1.4)} 82.8, ${xp(0.4)} 82.4, ${xp(1.2)} 81.4 M ${xp(0.2)} 85.0 L ${xp(0.4)} 83.0 M ${xp(2.4)} 84.8 L ${xp(2.4)} 83.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.3,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'clap') {
    return [
      ...wristBase,
      {
        kind: 'ellipse',
        cx: xp(-0.5),
        cy: 82.8,
        rx: 4.5,
        ry: 3.1,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
      },
      { kind: 'ellipse', cx: xp(-0.5), cy: 83.0, rx: 2.2, ry: 1.4, fill: PAW_PAD_PINK, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 80.4 C ${xp(-5.4)} 82.8, ${xp(-3.2)} 86.0, ${xp(0.4)} 85.8 C ${xp(3.8)} 85.6, ${xp(5.2)} 82.8, ${xp(3.6)} 80.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.6)} 85.0 L ${xp(-1.4)} 83.0 M ${xp(1.2)} 85.0 L ${xp(1.2)} 83.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'point') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.8)} 80.4 C ${xp(-4.8)} 82.6, ${xp(-3.6)} 85.0, ${xp(-1.4)} 84.8 L ${xp(-1.0)} 88.6 C ${xp(-0.8)} 90.0, ${xp(1.4)} 90.0, ${xp(1.6)} 88.4 L ${xp(1.8)} 84.6 C ${xp(4.2)} 84.4, ${xp(4.8)} 82.2, ${xp(3.6)} 80.2 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.6)} 82.6 Q ${xp(-0.8)} 83.4 ${xp(0.8)} 82.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'guard') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.2)} 80.4 L ${xp(-4.6)} 84.8 C ${xp(-4.4)} 86.6, ${xp(3.2)} 86.6, ${xp(3.8)} 84.6 L ${xp(4.2)} 80.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.8)} 85.6 L ${xp(-1.8)} 83.0 M ${xp(0.8)} 85.6 L ${xp(0.8)} 83.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': cozy cream-dipped sitting kitty paw resting seamlessly along lower tummy (Ref #05!)
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.8)} 80.4 C ${xp(-4.4)} 83.8, ${xp(-2.4)} 85.8, ${xp(0.2)} 85.8 C ${xp(2.8)} 85.8, ${xp(4.4)} 83.8, ${xp(3.6)} 80.4 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 80.8 C ${xp(-4.2)} 83.8, ${xp(-2.2)} 85.8, ${xp(0.2)} 85.8 C ${xp(2.8)} 85.8, ${xp(4.4)} 83.8, ${xp(3.6)} 80.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.4)} 85.2 L ${xp(-1.2)} 83.2 M ${xp(1.2)} 85.2 L ${xp(1.2)} 83.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.25,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildTabbyUpperArm(-1);
const ARM_FRONT = buildTabbyUpperArm(1);
const FOREARM_BACK = buildTabbyForearm(-1, 'rest');
const FOREARM_FRONT = buildTabbyForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildTabbyForearm(-1, 'wave'),
  fist: buildTabbyForearm(-1, 'fist'),
  clap: buildTabbyForearm(-1, 'clap'),
  cheek: buildTabbyForearm(-1, 'cheek'),
  point: buildTabbyForearm(-1, 'point'),
  guard: buildTabbyForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildTabbyForearm(1, 'wave'),
  fist: buildTabbyForearm(1, 'fist'),
  clap: buildTabbyForearm(1, 'clap'),
  cheek: buildTabbyForearm(1, 'cheek'),
  point: buildTabbyForearm(1, 'point'),
  guard: buildTabbyForearm(1, 'guard'),
};

// Extended-root seamless Pass-1/Pass-2 stepping kitty feet (rooted cleanly inside orange hips outside teardrop cream belly -> ZERO unstroked orange-on-white bar!)
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 31.8 81.2 C 33.2 79.4, 39.0 79.8, 41.4 82.6 C 42.4 85.4, 42.8 89.0, 41.8 91.6 C 40.6 93.4, 33.2 93.4, 31.2 91.4 C 29.8 89.6, 30.2 85.4, 31.8 81.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 31.0 88.2 C 33.6 86.6, 39.6 86.6, 42.2 88.2 C 42.4 90.2, 41.6 91.8, 40.0 92.6 C 37.8 93.2, 34.4 93.2, 32.2 92.4 C 31.0 91.4, 30.6 89.8, 31.0 88.2 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 41.8 87.6 C 42.0 85.6, 41.4 84.0, 40.2 82.8 M 34.8 92.4 L 35.1 89.8 M 38.2 92.5 L 38.2 89.9',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.45,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 68.2 81.2 C 66.8 79.4, 61.0 79.8, 58.6 82.6 C 57.6 85.4, 57.2 89.0, 58.2 91.6 C 59.4 93.4, 66.8 93.4, 68.8 91.4 C 70.2 89.6, 69.8 85.4, 68.2 81.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 69.0 88.2 C 66.4 86.6, 60.4 86.6, 57.8 88.2 C 57.6 90.2, 58.4 91.8, 60.0 92.6 C 62.2 93.2, 65.6 93.2, 67.8 92.4 C 69.0 91.4, 69.4 89.8, 69.0 88.2 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 58.2 87.6 C 58.0 85.6, 58.6 84.0, 59.8 82.8 M 65.2 92.4 L 64.9 89.8 M 61.8 92.5 L 61.8 89.9',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.45,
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
  tagline: 'Squishy rice-ball tabby with chill eyes, warm biscuit stripes, and nine lives',
  icon: 'lorc/cat',
  massClass: 'standard',
  defaultEyeStyle: 'chill_lines',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2800,
    breathIntensity: 0.034,
    tailCycleMs: 1850,
    tailWagDeg: 11,
    earSwayDeg: 7,
    idleTiltDeg: 1.5,
  },
  personality: {
    tempoScale: 1.02,
    squashElasticity: 1.06,
    secondaryStiffness: 1.02,
    secondaryDamping: 0.95,
    idleQuirk: 'tabby_purr_twitch',
    defaultAdditiveTilt: 0.6,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 33, y: 26 },
    earFront: { x: 67, y: 26 },
    armBack: { x: 30, y: 64.5 },
    forearmBack: { x: 31.5, y: 74 },
    armFront: { x: 70, y: 64.5 },
    forearmFront: { x: 68.5, y: 74 },
    legBack: { x: 36.4, y: 83.0 },
    legFront: { x: 63.6, y: 83.0 },
    tail: { x: 23.5, y: 79.5 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  liveArm: {
    // Plush Ref #05 open-shoulder kitty arms rooted cleanly on ORANGE flanks (outside vest pockets & teardrop cream belly!) + high upward cheer arc clearing tail!
    shoulderDx: 18.6,
    shoulderY: 62.2,
    upperLen: 8.6,
    foreLen: 8.6,
    restUpperDeg: 10,
    restForeDeg: -72,
    shoulderRadius: 3.1,
    elbowRadius: 2.8,
    wristRadius: 2.5,
    tipStyle: 'plush_paw',
    fill: 'primary',
    tipAccentFill: 'secondary',
    tipAccentFrac: 0.38,
    strokeWidth: 2.05,
    restPawOpen: 0.36,
    baseOpenDeg: 104,
    maxLiftDeg: 132,
  },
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
