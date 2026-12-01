import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Panda — Chubby Dumpling Plush Gambler (Phase 3 R2 Critique Polish)
 *
 * Ref #07 dead-ringer polish:
 * - SOLID tilted charcoal `#3B383B` pear-oval eye patches (`stroke: 'none'` —
 *   ZERO goggle/donut double-ring!) spaced wider (`cx=36/64`, `eyeSpan=25`) to
 *   leave a crisp ~10.8u snow-white nose bridge strip cleanly above the tiny nose!
 * - Ultra-chubby 64u dumpling jowls (`x=18..82`) with generous snow-white cheeks
 *   framing Panda's 3 crisp rosy blush hashes (`///`) cleanly below the eye patches.
 * - Sleek narrow upper charcoal shoulder yoke (`y=56..66`) revealing a HUGE
 *   luminous round white panda belly (`y=65..90`, `x=20..80`), with plump
 *   open-rooted charcoal arms curving cleanly IN FRONT of Explorer Vest edges
 *   and wide-set sitting hind paws showing bold white paw pads + 3 toe-beans!
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Paper-White & Solid Velvety Storybook Charcoal)           */
/* ========================================================================== */

const PALETTE = {
  lit: '#FFFFFF',             // Soft warm paper-white highlight
  base: '#FCFBF7',            // Cozy luminous ivory-white panda fur
  shadow: '#EAE4DA',          // Gentle warm paper bounce shadow
  secondaryLit: '#545158',    // Soft velvety charcoal highlight
  secondary: '#3B383B',       // Exact Ref #07 rich muted panda charcoal
  secondaryShadow: '#2A272B', // Cozy deep charcoal shadow
  accent: '#8D8966',          // Vintage muted olive explorer accent
  marking: '#3B383B',         // Solid tilted charcoal pear-oval eye patches
  cheek: '#BE6E6A',           // Warm dusty rose for Panda's 3 bold blush hashes
  iris: '#FCFBF7',
  lidFill: '#3B383B',
  darkEyeMask: true,          // Crisp contrast white diamond eyes on solid dark patches!
  stroke: MOCHI_INK,
} as const;

const PAPER_SHADOW = '#E4DDD1';

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.2,
    eyeSpan: 25,        // Wide spacing centered inside solid pear-oval patches (37.5 & 62.5)
    templeX: 21,        // Wide 64u dumpling jowl contour
    rightTempleX: 79,
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 38,      // Explorer Cap nestles cleanly between big round charcoal ears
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
    y: 72.5,
    width: 60,          // Huge round 62u luminous white panda belly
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
    y: 48.0,
    scale: 1.04,
    kind: 'panda_smile', // Ref #07 joyful open rose-pink smile tongue!
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (64u Dumpling Cheeks + Solid Wide Pear-Oval Patches!)   */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Seamless filled 64u mochi dumpling bear head (narrower 46u temples -> huge soft 64u jowls x=18..82!)
  {
    kind: 'path',
    d: 'M 50 21.2 C 63 21.2, 72.2 27.6, 75.2 38 C 79.8 42.4, 82 48.8, 78 54 C 73 58, 62.2 58.8, 50 58.8 C 37.8 58.8, 27 58, 22 54 C 18 48.8, 20.2 42.4, 24.8 38 C 27.8 27.6, 37 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked dumpling contour (bold 3.0u around crown & wide jowls, softening at throat!)
  {
    kind: 'path',
    d: 'M 32.5 56.6 C 27 55.8, 23.6 55, 22 54 C 18 48.8, 20.2 42.4, 24.8 38 C 27.8 27.6, 37 21.2, 50 21.2 C 63 21.2, 72.2 27.6, 75.2 38 C 79.8 42.4, 82 48.8, 78 54 C 76.4 55, 73 55.8, 67.5 56.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft warm paper cel-shadow along lower chin + gentle chin crease
  {
    kind: 'path',
    d: 'M 28.5 54.6 C 37 58.4, 63 58.4, 71.5 54.6 C 63 57, 37 57, 28.5 54.6 Z',
    fill: PAPER_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 33.2 56.6 C 40.5 58.8, 59.5 58.8, 66.8 56.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.6,
    opacity: 0.68,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // SOLID tilted charcoal pear-oval eye patches (ZERO thick stroke ring! Clean ~10.8u snow-white nose bridge!)
  {
    kind: 'ellipse',
    cx: 36.2,
    cy: 40.4,
    rx: 8.4,
    ry: 9.4,
    fill: '#3B383B',
    stroke: 'none',
    transform: 'rotate(24 36.2 40.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 63.8,
    cy: 40.4,
    rx: 8.4,
    ry: 9.4,
    fill: '#3B383B',
    stroke: 'none',
    transform: 'rotate(-24 63.8 40.4)',
    skipInSilhouette: true,
  },
  // Delicate curved snout-bridge arc directly above Panda's tiny nose (signature Ref #07 detail!)
  {
    kind: 'path',
    d: 'M 48 43.2 Q 50 42.2 52 43.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Big Plump Round Charcoal Panda Ears)                              */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 27.6,
    cy: 21.5,
    r: 8.8,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.9,
  },
  {
    kind: 'rim',
    d: 'M 22.4 17.8 C 24 15.2, 27.2 14.4, 29.8 15.2',
    stroke: '#7A767E',
    strokeWidth: 1.9,
    opacity: 0.42,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 72.4,
    cy: 21.5,
    r: 8.8,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.9,
  },
  {
    kind: 'rim',
    d: 'M 68.2 15.2 C 70.8 14.4, 74 15.2, 75.6 17.8',
    stroke: '#7A767E',
    strokeWidth: 1.9,
    opacity: 0.34,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Cute Small Rounded Charcoal Panda Nose)                  */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 47.6 45.2 C 47.6 44.2, 52.4 44.2, 52.4 45.2 C 52.4 46.4, 50.8 47.2, 50 47.2 C 49.2 47.2, 47.6 46.4, 47.6 45.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Cute Stubby White Panda Pom-Pom Tail)                             */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 20.5,
    cy: 80.5,
    r: 5.0,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
];

/* ========================================================================== */
/* 7. HUGE LUMINOUS WHITE BELLY, SLEEK SHOULDER YOKE & SPLAYED PAW PADS       */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Huge plump 62u luminous white panda dumpling belly (x=19..81, y=55.5..90)
  {
    kind: 'path',
    d: 'M 31 55.5 C 21.8 62.5, 18.6 76, 23.8 84.5 C 28.8 89.4, 38.8 90.4, 50 90.4 C 61.2 90.4, 71.2 89.4, 76.2 84.5 C 81.4 76, 78.2 62.5, 69 55.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Sleek upper charcoal shoulder yoke ONLY (y=56..66 — reveals HUGE adorable round white belly y=65..90!)
  {
    kind: 'path',
    d: 'M 31 56 L 69 56 C 72.8 59.5, 75 63.4, 75.6 67 Q 50 62.6 24.4 67 C 25 63.4, 27.2 59.5, 31 56 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Soft warm paper cel-shadow along lower white belly curve
  {
    kind: 'path',
    d: 'M 33.5 86 C 41 89.6, 59 89.6, 66.5 86 C 59 88, 41 88, 33.5 86 Z',
    fill: PAPER_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
  },
];

// Plump dark charcoal panda arms curving cleanly IN FRONT of Explorer Vest edges while exposing huge white belly!
const ARM_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 28.8 59.2 C 20.8 61.6, 18.5 69.4, 22.8 74.6 C 26.8 78.4, 35.4 77.6, 37.2 73 C 38.2 69.8, 34.4 65.8, 32 60.8 Z',
    fill: 'secondary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 23.8 62.2 C 20 66.2, 20 71.6, 22.8 74.6 C 26.8 78.4, 35.4 77.6, 37.2 73 C 37.8 70.6, 36.2 68.2, 34 66.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 35.6 71.4 L 33.2 71.9 M 35 74 L 32.8 73.9',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 71.2 59.2 C 79.2 61.6, 81.5 69.4, 77.2 74.6 C 73.2 78.4, 64.6 77.6, 62.8 73 C 61.8 69.8, 65.6 65.8, 68 60.8 Z',
    fill: 'secondary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 76.2 62.2 C 80 66.2, 80 71.6, 77.2 74.6 C 73.2 78.4, 64.6 77.6, 62.8 73 C 62.2 70.6, 63.8 68.2, 66 66.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 64.4 71.4 L 66.8 71.9 M 65 74 L 67.2 73.9',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

// Wide-set splayed sitting panda hind paws (cx=28.5 / 71.5) leaving HUGE luminous white belly across x=36..64!
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 28.8,
    cy: 85.4,
    rx: 8.8,
    ry: 7.4,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    transform: 'rotate(-16 28.8 85.4)',
  },
  {
    kind: 'ellipse',
    cx: 29.5,
    cy: 87.2,
    rx: 3.7,
    ry: 2.9,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.4,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 25.2,
    cy: 82.8,
    r: 1.35,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 28.8,
    cy: 81.4,
    r: 1.35,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 32.4,
    cy: 82.8,
    r: 1.35,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 71.2,
    cy: 85.4,
    rx: 8.8,
    ry: 7.4,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    transform: 'rotate(16 71.2 85.4)',
  },
  {
    kind: 'ellipse',
    cx: 70.5,
    cy: 87.2,
    rx: 3.7,
    ry: 2.9,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.4,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 67.6,
    cy: 82.8,
    r: 1.35,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 71.2,
    cy: 81.4,
    r: 1.35,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 74.8,
    cy: 82.8,
    r: 1.35,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const PANDA: CharacterAppearanceDef = {
  id: 'panda',
  name: 'Panda',
  tagline: 'Chubby mochi dumpling gambler with diamond gleam eyes and lucky paw pads',
  icon: 'delapouite/panda',
  massClass: 'heavy',
  defaultEyeStyle: 'diamond_gleam',
  cheekStyle: 'hashes',
  motion: {
    breathCycleMs: 2150,
    breathIntensity: 0.044,
    tailCycleMs: 1700,
    tailWagDeg: 8,
    earSwayDeg: 5,
    idleTiltDeg: 2.0,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 29, y: 24 },
    earFront: { x: 71, y: 24 },
    armBack: { x: 26, y: 63 },
    armFront: { x: 74, y: 63 },
    legBack: { x: 29, y: 85 },
    legFront: { x: 71, y: 85 },
    tail: { x: 23, y: 80 },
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
