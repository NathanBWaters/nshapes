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
    width: 60,          // Plush 62u rice-ball pear tummy (x=19..81)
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
  // Open outer hand-inked contour (bold 3.0u around cheeks & round crown, melting smoothly into throat!)
  {
    kind: 'path',
    d: 'M 32.8 55.6 C 25.2 52.8, 22 48, 22.2 42.4 C 22.4 29.8, 34.8 20.4, 50 20.4 C 65.2 20.4, 77.6 29.8, 77.8 42.4 C 78 48, 74.8 52.8, 67.2 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft warm sunlit dome rim
  {
    kind: 'rim',
    d: 'M 35 26.2 C 39.5 23, 45.2 21.8, 51.2 22.2',
    strokeWidth: 2.2,
    opacity: 0.42,
  },
];

// Volumetric back-of-head silhouette for real 360° Happy Zoomies spins (`|headYaw| > 0.92`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 20.4 C 65.2 20.4, 77.6 29.8, 77.8 42.4 C 78 52.8, 67.2 58.4, 50 58.4 C 32.8 58.4, 22 52.8, 22.2 42.4 C 22.4 29.8, 34.8 20.4, 50 20.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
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
  {
    kind: 'rim',
    d: 'M 35 26.2 C 39.5 23, 45.2 21.8, 51.2 22.2',
    strokeWidth: 2.2,
    opacity: 0.42,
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
  // Soft warm chin cel-shadow crescent + whisper-soft chin crease (zero bobblehead cut!)
  {
    kind: 'path',
    d: 'M 30.8 54.6 C 38.2 58.2, 61.8 58.2, 69.2 54.6 C 61.8 56.8, 38.2 56.8, 30.8 54.6 Z',
    fill: CREAM_SHADOW,
    opacity: 0.68,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 34 55.8 C 41 58.4, 59 58.4, 66 55.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.55,
    opacity: 0.62,
    lineCap: 'round',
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
  // Airy lengthened curved whiskers (~11u, delicate 1.2u stroke) rooted cleanly inside cheeks (ref #05!)
  {
    kind: 'group',
    skipInSilhouette: true,
    children: [
      { kind: 'path', d: 'M 26.8 44.2 Q 20.6 43.8 14.8 45.2', fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.delicate, lineCap: 'round' },
      { kind: 'path', d: 'M 27.2 47.0 Q 21.2 47.8 15.6 50.2', fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.delicate, lineCap: 'round' },
      { kind: 'path', d: 'M 73.2 44.2 Q 79.4 43.8 85.2 45.2', fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.delicate, lineCap: 'round' },
      { kind: 'path', d: 'M 72.8 47.0 Q 78.8 47.8 84.4 50.2', fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.delicate, lineCap: 'round' },
    ],
  },
];

/* ========================================================================== */
/* 4. EARS (Shorter, Wider Stubby Rounded Cat Ears — Exact Ref #05!)          */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 25.4 30.8 C 24.8 22.8, 26.8 15.4, 30.2 14.8 C 33.8 14.2, 40.4 18.8, 43.2 23.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Warm dusty-pink inner ear hollow
  {
    kind: 'path',
    d: 'M 28.4 27.8 C 28 22.4, 29.4 18.2, 31.4 17.8 C 33.6 17.4, 37.8 20.4, 39.6 23.6 Z',
    fill: '#EC9FA0',
    opacity: 0.85,
    skipInSilhouette: true,
  },
  // Delicate inner ear fur notch
  {
    kind: 'path',
    d: 'M 31.4 25.6 L 34.2 24.2 L 33.2 23.2 L 36.4 22.4',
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
    d: 'M 74.6 30.8 C 75.2 22.8, 73.2 15.4, 69.8 14.8 C 66.2 14.2, 59.6 18.8, 56.8 23.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Warm dusty-pink inner ear hollow
  {
    kind: 'path',
    d: 'M 71.6 27.8 C 72 22.4, 70.6 18.2, 68.6 17.8 C 66.4 17.4, 62.2 20.4, 60.4 23.6 Z',
    fill: '#EC9FA0',
    opacity: 0.85,
    skipInSilhouette: true,
  },
  // Delicate inner ear fur notch
  {
    kind: 'path',
    d: 'M 68.6 25.6 L 65.8 24.2 L 66.8 23.2 L 63.6 22.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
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
    points: '48,44.2 52,44.2 50,46.4',
    fill: 'stroke',
    stroke: 'stroke',
    strokeWidth: 1.1,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Plump Striped Curled Cat Tail on Viewer's Left)                   */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 24.5 83.4 C 13.5 82.6, 6.2 74.8, 6.2 64.4 C 6.2 58.4, 12.2 57, 14 62.2 C 15.2 67, 16.5 73.6, 25.8 76.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 6.4 64 C 6.5 58.6, 12.2 57.4, 13.8 62.2 L 14.2 64.8 C 11.4 65.4, 8.6 65.2, 6.4 64 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 7.8 70.4 Q 11.4 69 15.2 69.4 M 12.2 76.6 Q 15.6 74.2 19 74.4',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.6,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. GIANT UNINTERRUPTED RICE-BALL BELLY & LOW-STARTED OPEN-ROOTED PAWS      */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Extra-plump 62u rice-ball pear cat body (x=19..81, y=54.5..89.5)
  {
    kind: 'path',
    d: 'M 29.5 54.5 C 21 61.5, 18.2 75.5, 23 84.4 C 27.4 89.4, 37.5 90.4, 50 90.4 C 62.5 90.4, 72.6 89.4, 77 84.4 C 81.8 75.5, 79 61.5, 70.5 54.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft warm cel-shadow crescent along lower-right flank
  {
    kind: 'path',
    d: 'M 72.5 59.5 C 79.2 67.5, 79 80, 72.2 86 C 65 89.6, 46 89.8, 36.5 88.4 C 53 88.4, 67.5 84.2, 71.8 74.2 C 73.5 69.5, 73.5 63.8, 72.5 59.5 Z',
    fill: CEL_SHADOW,
    opacity: 0.28,
    skipInSilhouette: true,
  },
  // Soft cast shadow under chin
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 21,
    ry: 4.2,
    fill: CEL_SHADOW,
    opacity: 0.2,
    skipInSilhouette: true,
  },
  // Uninterrupted giant plush cream belly oval (x=28.5..71.5, y=57.5..87.5 — Ref #05 centerpiece!)
  {
    kind: 'path',
    d: 'M 50 57.6 C 62.4 57.6, 71.5 64.5, 70.8 75.5 C 70 84, 61.2 87.8, 50 87.8 C 38.8 87.8, 30 84, 29.2 75.5 C 28.5 64.5, 37.6 57.6, 50 57.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72,
    rx: 18,
    ry: 13.5,
    radialGradient: BELLY_GLOW,
    skipInSilhouette: true,
  },
  // Soft chestnut flank tabby stripes curving inward from both outer flanks
  {
    kind: 'path',
    d: 'M 23.2 63 Q 27.6 65.2 31.2 67.6 M 20.6 70 Q 25.4 72 29.4 74.4 M 21.4 77 Q 25.6 78.6 29.2 80.2',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.7,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 76.8 63 Q 72.4 65.2 68.8 67.6 M 79.4 70 Q 74.6 72 70.6 74.4 M 78.6 77 Q 74.4 78.6 70.8 80.2',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.7,
    lineCap: 'round',
    skipInSilhouette: true,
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

// Real visible fuller grounded cream-dipped sitting/stepping kitty paws (echoes Ref #05 base + steps cleanly!)
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 38.2,
    cy: 88.8,
    rx: 7.4,
    ry: 3.7,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
  },
  {
    kind: 'path',
    d: 'M 32.0 87.3 C 34.8 85.4, 41.6 85.4, 44.4 87.3 C 41.4 86.9, 35.0 86.9, 32.0 87.3 Z',
    fill: 'primary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 35.8 91.5 L 36.2 89.0 M 39.2 91.6 L 39.2 89.2',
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
    cx: 61.8,
    cy: 88.8,
    rx: 7.4,
    ry: 3.7,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
  },
  {
    kind: 'path',
    d: 'M 68.0 87.3 C 65.2 85.4, 58.4 85.4, 55.6 87.3 C 58.6 86.9, 65.0 86.9, 68.0 87.3 Z',
    fill: 'primary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 64.2 91.5 L 63.8 89.0 M 60.8 91.6 L 60.8 89.2',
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
    tailWagDeg: 14,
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
    legBack: { x: 38.2, y: 87.5 },
    legFront: { x: 61.8, y: 87.5 },
    tail: { x: 24, y: 78 },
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
