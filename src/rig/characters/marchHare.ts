import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type {
  CharacterAppearanceDef,
  PawGestureId,
  RigCharacterId,
  RigCharacterName,
  RigShapeSpec,
} from '../types';

/**
 * March Hare — Warm Toasted-Caramel & Cream Meadow Hare (Phase 4 Articulated Studio Rig)
 *
 * Sculpted to match NShapes' Mashimaro / mochi plush aesthetic (`v0.1.216+`):
 * - Warm toasted-caramel fur (`#D9A066`), fluffy cream chest puff & muzzle (`#FFF5E4`),
 *   tall iconic upright velvety hare ears (`earBack`/`earFront`) feathered with rich cocoa
 *   (`#5E3A24`) tips and angled gently outward with `hat.earMode: 'between'` so all hats sit
 *   cleanly right between them!
 * - Fluffy scalloped cotton pom-pom tail (`tail`), rosy cheeks, and sturdy rounded caramel
 *   hopper feet grounded neatly at `y = 90.5`.
 * - Volumetric toasted-caramel `HEAD_BACK` with cream nape puff for crisp 360° spins!
 * - Seamless rounded-shoulder 2-segment bunny arms with cream-dipped paws + all 6 Klei paw
 *   gestures (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`) with `sockets.handR` glued
 *   directly to the right paw tip! Zero default clothes!
 */

/* ========================================================================== */
/* 1. PALETTE & FEATHERED COCOA-TIPPED HARE EAR GRADIENTS                     */
/* ========================================================================== */

const PALETTE = {
  lit: '#ECC08E',             // Sunlit warm toasted-biscuit highlight
  base: '#D9A066',            // Warm toasted-caramel meadow hare fur
  shadow: '#B97E44',          // Cozy chestnut-caramel cel shadow
  secondaryLit: '#FFFDF8',    // Bright cotton-cream highlight
  secondary: '#FFF5E4',       // Fluffy cream chest puff, belly & inner ears
  secondaryShadow: '#E7D5BA', // Soft toasted-parchment shadow
  accent: '#8E6242',          // Warm meadow hazelnut accent
  marking: '#5E3A24',         // Rich cocoa ear tips & meadow fur flecks
  cheek: '#EA9189',           // Cute rosy bunny cheeks
  iris: MOCHI_INK,
  lidFill: '#D9A066',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CARAMEL_SHADOW = '#B3783F';
const CREAM_SHADOW = '#DEC9AA';
const INNER_EAR_ROSE = '#F0B6AC';
const BUNNY_PAD_PINK = '#F1A6A0';

/** Signature rich cocoa ear-tip frost fading smoothly down into warm toasted caramel */
const HARE_EAR_GRADIENT = {
  lit: '#5E3A24',
  base: '#D9A066',
  shadow: '#E6B27B',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#52321E' },
    { offset: 0.19, color: '#5E3A24' },
    { offset: 0.34, color: '#B47944' },
    { offset: 0.48, color: '#D9A066' },
    { offset: 1, color: '#E6B27B' },
  ],
} as const;

const BELLY_GLOW = {
  cx: '50%',
  cy: '42%',
  r: '56%',
  stops: [
    { offset: 0, color: '#FFFDF9', opacity: 0.8 },
    { offset: 0.65, color: '#FFF5E4', opacity: 0.24 },
    { offset: 1, color: '#E3CFAF', opacity: 0 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.2,
    eyeSpan: 22,        // Bright upbeat musical bunny gaze (left 39, right 61)
    templeX: 23,
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.6,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 35,      // Sits cleanly right between tall outward-angled hare ears!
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
    width: 58,          // Plump cozy caramel hare pear body
    height: 32,
  },
  handR: {
    x: 65.8,
    y: 81.4,
    angle: 12,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.6,
    scale: 1.02,
    kind: 'canine',     // Joyful plush bunny `'w'` smile under dainty button nose!
  },
};

/* ========================================================================== */
/* 3. PLUMP CARAMEL BUNNY HEAD, CREAM MUZZLE PUFF & BUTTON NOSE               */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump 56u warm toasted-caramel mochi hare head with chubby rounded bunny cheeks (x=22..78, y=21.2..58.2)
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.2 21.2, 74.8 29.0, 76.6 40.6 C 78.6 46.2, 76.8 52.8, 70.8 55.8 C 65.4 57.8, 58.2 58.4, 50 58.4 C 41.8 58.4, 34.6 57.8, 29.2 55.8 C 23.2 52.8, 21.4 46.2, 23.4 40.6 C 25.2 29.0, 35.8 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked contour (bold 3.0u around plush cheeks & crown, easing smoothly at throat!)
  {
    kind: 'path',
    d: 'M 33.4 56.0 C 29.6 55.0, 26.8 53.8, 25.2 52.2 C 21.8 48.8, 21.8 44.4, 23.4 40.6 C 25.2 29.0, 35.8 21.2, 50 21.2 C 64.2 21.2, 74.8 29.0, 76.6 40.6 C 78.2 44.4, 78.2 48.8, 74.8 52.2 C 73.2 53.8, 70.4 55.0, 66.6 56.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft sunlit crown rim
  {
    kind: 'rim',
    d: 'M 37.4 25.2 C 42.0 22.8, 48.0 22.2, 54.0 22.9',
    strokeWidth: 2.0,
    opacity: 0.44,
  },
];

// Volumetric warm toasted-caramel back-of-head with fluffy cream nape puff for real 360° spins!
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.2 21.2, 74.8 29.0, 76.6 40.6 C 78.6 46.2, 76.8 52.8, 70.8 55.8 C 65.4 57.8, 58.2 58.4, 50 58.4 C 41.8 58.4, 34.6 57.8, 29.2 55.8 C 23.2 52.8, 21.4 46.2, 23.4 40.6 C 25.2 29.0, 35.8 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Fluffy cream nape collar tuft peeking along lower rear hairline
  {
    kind: 'path',
    d: 'M 36.2 55.0 C 42.6 58.0, 57.4 58.0, 63.8 55.0 Q 57.4 52.8 50 53.6 Q 42.6 52.8 36.2 55.0 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 29.4 52.4 C 38.0 57.2, 62.0 57.2, 70.6 52.4 C 62.0 55.4, 38.0 55.4, 29.4 52.4 Z',
    fill: CARAMEL_SHADOW,
    opacity: 0.3,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 37.4 25.2 C 42.0 22.8, 48.0 22.2, 54.0 22.9',
    strokeWidth: 2.0,
    opacity: 0.44,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Sweet soft cream (#FFF5E4) bunny cheek-and-muzzle cloud curving softly under the eyes
  {
    kind: 'path',
    d: 'M 25.0 47.4 Q 36.6 44.4 45.2 42.6 Q 50 40.6 54.8 42.6 Q 63.4 44.4 75.0 47.4 C 73.2 54.2, 63.8 57.8, 50 57.8 C 36.2 57.8, 26.8 54.2, 25.0 47.4 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Tiny playful cream brow-pips & soft cocoa forehead hair-tuft tick
  {
    kind: 'ellipse',
    cx: 41.6,
    cy: 34.4,
    rx: 2.2,
    ry: 1.2,
    fill: 'secondary',
    transform: 'rotate(-18 41.6 34.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 58.4,
    cy: 34.4,
    rx: 2.2,
    ry: 1.2,
    fill: 'secondary',
    transform: 'rotate(18 58.4 34.4)',
    skipInSilhouette: true,
  },
  // Soft cream chin bounce shadow + whisper-soft chin crease
  {
    kind: 'path',
    d: 'M 32.0 54.4 C 39.2 57.8, 60.8 57.8, 68.0 54.4 C 60.8 56.6, 39.2 56.6, 32.0 54.4 Z',
    fill: CREAM_SHADOW,
    opacity: 0.65,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 34.8 56.0 C 41.4 58.4, 58.6 58.4, 65.2 56.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    opacity: 0.64,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Adorable tiny rosy-cocoa rounded triangle bunny button nose!
  {
    kind: 'path',
    d: 'M 47.4 44.4 C 47.4 43.2, 52.6 43.2, 52.6 44.4 C 52.6 45.8, 50.9 47.0, 50 47.0 C 49.1 47.0, 47.4 45.8, 47.4 44.4 Z',
    fill: '#D97B7C',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. TALL ICONIC UPRIGHT VELVETY HARE EARS (COCOA TIPS, 'between' HATS!)     */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Tall iconic upright velvety hare ear tipped in rich cocoa (#5E3A24), angled slightly outward left!
  // Keeps ear apex comfortably inside 0..100 viewBox (y >= 2.6) and leaves x=37..63 clear for ALL hats!
  {
    kind: 'path',
    d: 'M 28.4 30.8 C 21.8 22.4, 17.8 9.8, 22.8 3.6 C 26.8 0.6, 33.4 5.6, 36.8 14.8 C 38.6 19.6, 39.2 23.0, 39.2 25.4 Z',
    gradient: HARE_EAR_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Tall fluffy cream (#FFF5E4) inner ear lining + soft blush hollow
  {
    kind: 'path',
    d: 'M 30.0 27.2 C 25.4 20.4, 22.6 11.8, 25.2 8.4 C 27.4 6.6, 32.0 12.0, 34.6 19.2 C 35.6 22.0, 36.0 24.0, 35.8 25.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 30.6 24.6 C 27.6 19.8, 25.8 14.2, 27.2 12.2 C 28.6 11.0, 31.6 14.8, 33.2 20.0 Z',
    fill: INNER_EAR_ROSE,
    opacity: 0.65,
    skipInSilhouette: true,
  },
  // Delicate inner ear fluff notch
  {
    kind: 'path',
    d: 'M 30.8 26.0 L 33.8 24.2 L 32.6 22.8 L 35.8 22.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.45,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Mirrored tall upright velvety hare ear tipped in rich cocoa (#5E3A24), angled slightly outward right!
  {
    kind: 'path',
    d: 'M 71.6 30.8 C 78.2 22.4, 82.2 9.8, 77.2 3.6 C 73.2 0.6, 66.6 5.6, 63.2 14.8 C 61.4 19.6, 60.8 23.0, 60.8 25.4 Z',
    gradient: HARE_EAR_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 70.0 27.2 C 74.6 20.4, 77.4 11.8, 74.8 8.4 C 72.6 6.6, 68.0 12.0, 65.4 19.2 C 64.4 22.0, 64.0 24.0, 64.2 25.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 69.4 24.6 C 72.4 19.8, 74.2 14.2, 72.8 12.2 C 71.4 11.0, 68.4 14.8, 66.8 20.0 Z',
    fill: INNER_EAR_ROSE,
    opacity: 0.65,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 69.2 26.0 L 66.2 24.2 L 67.4 22.8 L 64.2 22.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.45,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Fluffy Scalloped Cotton Pom-Pom Cottontail!)                      */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Big bouncy scalloped cream (#FFF5E4) cotton-puff cottontail peeking cleanly on right hip!
  {
    kind: 'path',
    d: 'M 74.8 74.0 C 77.6 68.8, 84.4 68.0, 87.2 71.6 C 91.4 71.6, 93.4 76.0, 91.2 79.6 C 92.4 83.4, 88.6 87.0, 84.0 85.6 C 81.0 88.2, 75.6 86.2, 74.4 82.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.65,
    lineJoin: 'round',
  },
  // Soft parchment underside bounce shadow on fluffy cottontail
  {
    kind: 'path',
    d: 'M 76.8 82.8 C 80.8 86.2, 87.6 85.0, 89.6 81.0 C 86.4 83.4, 80.6 83.8, 76.8 82.8 Z',
    fill: CREAM_SHADOW,
    opacity: 0.65,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. FLUFFY CREAM CHEST PUFF TORSO, CARAMEL BUNNY ARMS & HOPPER FEET         */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump 58u warm toasted-caramel hare pear body (x=21..79, y=55.5..89.6)
  {
    kind: 'path',
    d: 'M 31.2 55.5 C 22.6 62.2, 19.8 75.8, 24.8 84.4 C 29.4 89.4, 39.0 90.2, 50 90.2 C 61.0 90.2, 70.6 89.4, 75.2 84.4 C 80.2 75.8, 77.4 62.2, 68.8 55.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft warm chestnut-caramel flank shadows
  {
    kind: 'path',
    d: 'M 24.2 70.4 C 21.8 78.6, 25.8 86.0, 33.4 88.4 C 28.8 83.8, 26.8 77.2, 27.6 70.8 Z',
    fill: CARAMEL_SHADOW,
    opacity: 0.3,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 75.8 70.4 C 78.2 78.6, 74.2 86.0, 66.6 88.4 C 71.2 83.8, 73.2 77.2, 72.4 70.8 Z',
    fill: CARAMEL_SHADOW,
    opacity: 0.3,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 19.5,
    ry: 4.0,
    fill: CARAMEL_SHADOW,
    opacity: 0.18,
    skipInSilhouette: true,
  },
  // Lush fluffy scalloped cream (#FFF5E4) chest puff & cozy oval bunny belly!
  {
    kind: 'path',
    d: 'M 33.4 56.6 C 30.8 63.0, 31.4 70.0, 34.4 73.2 L 36.2 71.8 C 36.2 80.2, 41.8 86.8, 50 86.8 C 58.2 86.8, 63.8 80.2, 63.8 71.8 L 65.6 73.2 C 68.6 70.0, 69.2 63.0, 66.6 56.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72.5,
    rx: 15.5,
    ry: 12.5,
    radialGradient: BELLY_GLOW,
    skipInSilhouette: true,
  },
  // Subtle scalloped fluffy chest-ruff shadow arc separating upper puff from belly
  {
    kind: 'path',
    d: 'M 39.2 68.2 Q 44.6 71.2 50 69.0 Q 55.4 71.2 60.8 68.2',
    fill: 'none',
    stroke: CREAM_SHADOW,
    strokeWidth: 1.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 40.4 84.8 C 44.6 87.4, 55.4 87.4, 59.6 84.8 C 55.2 86.2, 44.8 86.2, 40.4 84.8 Z',
    fill: CREAM_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 6B. SEAMLESS ROUNDED-SHOULDER 2-SEGMENT BUNNY ARMS + 6 KLEI PAW GESTURES   */
/* -------------------------------------------------------------------------- */

function buildHareUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Tucked cleanly inside Hare's cozy caramel flanks (zero teapot bulge!):
  // Shoulder S = (30, 64.0) / (70, 64.0) -> Elbow E = (31.2, 73.5) / (68.8, 73.5)
  const sx = 50 + side * 20;
  const ex = 50 + side * 18.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 64.0, r: 4.35, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.5)} 65.0 L ${xe(-3.5)} 73.5 A 3.7 3.7 0 0 ${side > 0 ? 0 : 1} ${xe(3.7)} 73.5 L ${x(4.0)} 63.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 73.5, r: 3.7, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.3)} 65.8 C ${x(3.8)} 68.6, ${xe(3.9)} 71.2, ${xe(3.7)} 73.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.2,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.3)} 68.4 C ${xe(-3.4)} 70.4, ${xe(-3.6)} 72.0, ${xe(-3.5)} 73.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.5,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

function buildHareForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (31.2, 73.5) / (68.8, 73.5) -> Cream-dipped bunny paw P = (34.2, 81.8) / (65.8, 81.8)
  const ex = 50 + side * 18.8;
  const px = 50 + side * 15.8;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 73.5, r: 3.65, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.6)} 73.4 C ${x(3.6)} 76.6, ${xp(3.8)} 79.4, ${xp(3.2)} 81.6 L ${xp(-3.2)} 81.6 C ${xp(-3.8)} 79.2, ${x(-3.6)} 76.4, ${x(-3.5)} 73.4 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    // Soft cream mitten cuff wrapping lower wrist cleanly!
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 78.2 Q ${xp(0)} 79.0 ${xp(3.6)} 78.0 L ${xp(3.4)} 81.6 L ${xp(-3.4)} 81.6 Z`,
      fill: 'secondary',
      skipInSilhouette: true,
    },
    {
      kind: 'path',
      d: `M ${x(3.6)} 73.6 C ${x(3.65)} 76.6, ${xp(3.8)} 79.2, ${xp(3.4)} 80.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.45)} 74.2 C ${x(-3.6)} 76.8, ${xp(-3.7)} 79.2, ${xp(-3.4)} 80.8`,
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
        d: `M ${xp(-3.6)} 79.8 C ${xp(-5.4)} 81.4, ${xp(-4.4)} 84.6, ${xp(-2.2)} 84.0 C ${xp(-1.4)} 85.8, ${xp(1.4)} 85.8, ${xp(2.2)} 84.0 C ${xp(4.2)} 84.8, ${xp(5.4)} 82.0, ${xp(3.6)} 79.8 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 82.0, rx: 2.0, ry: 1.4, fill: BUNNY_PAD_PINK, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 79.8 C ${xp(-5.2)} 81.4, ${xp(-4.4)} 85.0, ${xp(-1.6)} 85.2 L ${xp(2.2)} 85.2 C ${xp(4.6)} 85.0, ${xp(5.2)} 81.8, ${xp(3.6)} 79.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.35,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-3.4)} 81.4 C ${xp(-1.2)} 82.2, ${xp(0.4)} 81.8, ${xp(1.2)} 80.8 M ${xp(0.2)} 84.4 L ${xp(0.4)} 82.4 M ${xp(2.2)} 84.2 L ${xp(2.2)} 82.4`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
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
        cy: 82.2,
        rx: 4.4,
        ry: 3.0,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
      },
      { kind: 'ellipse', cx: xp(-0.5), cy: 82.4, rx: 2.1, ry: 1.35, fill: BUNNY_PAD_PINK, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.8)} 79.8 C ${xp(-5.2)} 82.2, ${xp(-3.0)} 85.4, ${xp(0.4)} 85.2 C ${xp(3.6)} 85.0, ${xp(5.0)} 82.2, ${xp(3.4)} 79.8 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.4)} 84.4 L ${xp(-1.2)} 82.4 M ${xp(1.2)} 84.4 L ${xp(1.2)} 82.4`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'point') {
    return [
      ...wristBase,
      // Peppy beat-conductor pointing bunny finger!
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 79.8 C ${xp(-4.6)} 82.0, ${xp(-3.4)} 84.4, ${xp(-1.2)} 84.2 L ${xp(-0.9)} 88.2 C ${xp(-0.7)} 89.6, ${xp(1.3)} 89.6, ${xp(1.5)} 88.0 L ${xp(1.7)} 84.0 C ${xp(4.0)} 83.8, ${xp(4.6)} 81.6, ${xp(3.4)} 79.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.4)} 82.0 Q ${xp(-0.6)} 82.8 ${xp(0.8)} 82.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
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
        d: `M ${xp(-4.0)} 79.8 L ${xp(-4.4)} 84.2 C ${xp(-4.2)} 86.0, ${xp(3.0)} 86.0, ${xp(3.6)} 84.0 L ${xp(4.0)} 79.8 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.6)} 84.8 L ${xp(-1.6)} 82.4 M ${xp(0.8)} 84.8 L ${xp(0.8)} 82.4`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': dainty cream-dipped bunny front paw tucked softly beside fluffy chest puff!
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 79.8 C ${xp(-4.2)} 83.4, ${xp(-2.2)} 86.0, ${xp(0.2)} 86.0 C ${xp(2.6)} 86.0, ${xp(4.2)} 83.4, ${xp(3.4)} 79.8 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.5)} 80.4 C ${xp(-4.0)} 83.4, ${xp(-2.2)} 86.0, ${xp(0.2)} 86.0 C ${xp(2.6)} 86.0, ${xp(4.2)} 83.4, ${xp(3.4)} 80.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.3)} 85.4 L ${xp(-1.1)} 83.4 M ${xp(1.1)} 85.4 L ${xp(1.1)} 83.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.2,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildHareUpperArm(-1);
const ARM_FRONT = buildHareUpperArm(1);
const FOREARM_BACK = buildHareForearm(-1, 'rest');
const FOREARM_FRONT = buildHareForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildHareForearm(-1, 'wave'),
  fist: buildHareForearm(-1, 'fist'),
  clap: buildHareForearm(-1, 'clap'),
  cheek: buildHareForearm(-1, 'cheek'),
  point: buildHareForearm(-1, 'point'),
  guard: buildHareForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildHareForearm(1, 'wave'),
  fist: buildHareForearm(1, 'fist'),
  clap: buildHareForearm(1, 'clap'),
  cheek: buildHareForearm(1, 'cheek'),
  point: buildHareForearm(1, 'point'),
  guard: buildHareForearm(1, 'guard'),
};

// Sturdy rounded caramel meadow-hare hopper feet grounded cleanly at y = 90.5..91.8!
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 33.4,
    cy: 88.4,
    rx: 8.2,
    ry: 3.7,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
  },
  // Soft cream toe-tip highlight cap on hopper foot
  {
    kind: 'path',
    d: 'M 26.2 89.2 C 26.8 86.4, 30.8 85.6, 33.8 86.2 C 33.2 88.2, 33.0 90.2, 33.8 91.2 C 29.8 91.6, 26.8 90.8, 26.2 89.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 29.0 91.0 L 29.6 88.4 M 32.4 91.4 L 32.6 88.6',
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
    cx: 66.6,
    cy: 88.4,
    rx: 8.2,
    ry: 3.7,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
  },
  {
    kind: 'path',
    d: 'M 73.8 89.2 C 73.2 86.4, 69.2 85.6, 66.2 86.2 C 66.8 88.2, 67.0 90.2, 66.2 91.2 C 70.2 91.6, 73.2 90.8, 73.8 89.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 71.0 91.0 L 70.4 88.4 M 67.6 91.4 L 67.4 88.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const MARCH_HARE_RIG: CharacterAppearanceDef = {
  id: 'march_hare' as RigCharacterId,
  name: 'March Hare' as RigCharacterName,
  tagline: 'Warm toasted-caramel meadow hare with cocoa-tipped upright ears and cotton pom-pom tail',
  icon: 'delapouite/rabbit',
  massClass: 'nimble',
  defaultEyeStyle: 'happy_arcs',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1750,
    breathIntensity: 0.038,
    tailCycleMs: 680,
    tailWagDeg: 20,
    earSwayDeg: 11,
    idleTiltDeg: 2.4,
  },
  personality: {
    tempoScale: 1.16,
    squashElasticity: 1.15,
    secondaryStiffness: 1.14,
    secondaryDamping: 0.85,
    idleQuirk: 'corgi_double_bounce',
    defaultAdditiveTilt: 1.2,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 34, y: 25 },
    earFront: { x: 66, y: 25 },
    armBack: { x: 30, y: 64.0 },
    forearmBack: { x: 31.2, y: 73.5 },
    armFront: { x: 70, y: 64.0 },
    forearmFront: { x: 68.8, y: 73.5 },
    legBack: { x: 33.4, y: 87.5 },
    legFront: { x: 66.6, y: 87.5 },
    tail: { x: 76.5, y: 78.5 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.28 },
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
