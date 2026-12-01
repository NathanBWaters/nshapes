import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Axolotl — Dreamy Pastel Chibi Water Sprite (Phase 4 Articulated Studio Rig)
 *
 * Preserves 100% of our 8.9/10 Ref #08 portrait likeness while upgrading full-body acting:
 * - Pure symmetrical front-facing chibi silhouette (54u pill head over 40u pear body),
 *   6 delicate dusty-plum-inked feathered coral gill fronds, glossy crown pill, and serene `~` wave smile!
 * - Volumetric pastel-pink `HEAD_BACK` for crisp 360° spins!
 * - Seamless rounded-shoulder 2-segment pastel salamander arms with delicate 3-fingered hands +
 *   6 Klei paw gestures (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`), with `sockets.handR`
 *   glued directly to the right salamander hand!
 * - Rounded-ankle flared standing feet (zero seam when kicking!) + floaty dreamy `PersonalityProfile`!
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
    x: 68.2,
    y: 76.2,
    angle: 12,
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

// Volumetric dreamy pastel-pink pill back-of-head for real 360° Happy Zoomies spins (`|headYaw| > 0.92`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 50,
    cy: 40.1,
    rx: 26.8,
    ry: 18.5,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
  },
  {
    kind: 'path',
    d: 'M 31.5 52.6 C 41 58.4, 59 58.4, 68.5 52.6 C 59 56.2, 41 56.2, 31.5 52.6 Z',
    fill: ROSE_SHADOW,
    opacity: 0.44,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 40.4,
    cy: 26.2,
    rx: 4.9,
    ry: 2.0,
    fill: 'accent',
    opacity: 0.9,
    transform: 'rotate(-22 40.4 26.2)',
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

/* -------------------------------------------------------------------------- */
/* 6B. SEAMLESS ROUNDED-SHOULDER 2-SEGMENT SALAMANDER ARMS + 3-FINGER HANDS   */
/* -------------------------------------------------------------------------- */

const AXO_ARM_INK = 2.0;

function buildAxolotlUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder pivot S = (33.5, 63) left / (66.5, 63) right -> Elbow E = (30.2, 69.8) / (69.8, 69.8)
  const sx = 50 + side * 16.5;
  const ex = 50 + side * 19.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 63, r: 3.9, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-2.8)} 64.2 L ${xe(-3.0)} 69.8 A 3.4 3.4 0 0 ${side > 0 ? 0 : 1} ${xe(3.4)} 69.8 L ${x(3.6)} 62.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 69.8, r: 3.4, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.4)} 59.8 C ${x(4.4)} 62.2, ${xe(3.8)} 66.0, ${xe(3.4)} 70.0`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: AXO_ARM_INK,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-2.4)} 65.8 C ${xe(-3.0)} 67.4, ${xe(-3.2)} 68.8, ${xe(-3.1)} 70.0`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.6,
      lineCap: 'round',
    },
  ];
}

function buildAxolotlForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (30.2, 69.8) / (69.8, 69.8) -> Delicate 3-fingered hand P = (31.8, 76.2) / (68.2, 76.2)
  const ex = 50 + side * 19.8;
  const px = 50 + side * 18.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 69.8, r: 3.35, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.3)} 69.6 C ${x(3.4)} 72.2, ${xp(3.3)} 74.6, ${xp(2.8)} 76.0 L ${xp(-2.8)} 76.0 C ${xp(-3.5)} 74.4, ${x(-3.3)} 72.0, ${x(-3.2)} 69.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(3.3)} 70.0 C ${x(3.4)} 72.2, ${xp(3.3)} 74.0, ${xp(3.0)} 75.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: AXO_ARM_INK,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.1)} 70.2 C ${x(-3.2)} 72.2, ${xp(-3.3)} 74.0, ${xp(-3.0)} 75.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.75,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    return [
      ...wristBase,
      // Happy splayed 3-fingered pastel salamander wave!
      {
        kind: 'path',
        d: `M ${xp(-3.2)} 74.4 C ${xp(-5.2)} 76.0, ${xp(-4.2)} 79.4, ${xp(-2.0)} 78.6 C ${xp(-1.4)} 80.8, ${xp(1.4)} 80.8, ${xp(2.0)} 78.6 C ${xp(4.2)} 79.4, ${xp(5.2)} 76.4, ${xp(3.2)} 74.4 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 1.95,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 76.8, rx: 1.6, ry: 1.15, fill: 'cheek', opacity: 0.72, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 74.4 C ${xp(-4.6)} 76.0, ${xp(-4.0)} 79.4, ${xp(-1.4)} 79.6 L ${xp(1.8)} 79.6 C ${xp(4.2)} 79.4, ${xp(4.6)} 76.4, ${xp(3.2)} 74.2 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.05,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.8)} 76.2 C ${xp(-1.0)} 76.8, ${xp(0.4)} 76.6, ${xp(1.2)} 75.6 M ${xp(0.2)} 78.8 L ${xp(0.4)} 77.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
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
        cx: xp(-0.4),
        cy: 76.6,
        rx: 3.9,
        ry: 2.7,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 1.95,
      },
      { kind: 'ellipse', cx: xp(-0.4), cy: 76.8, rx: 1.7, ry: 1.15, fill: 'cheek', opacity: 0.72, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.4)} 74.4 C ${xp(-4.8)} 76.8, ${xp(-2.8)} 79.8, ${xp(0.4)} 79.6 C ${xp(3.4)} 79.4, ${xp(4.6)} 76.8, ${xp(3.2)} 74.4 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 1.95,
        lineJoin: 'round',
      },
    ];
  }

  if (gesture === 'point') {
    return [
      ...wristBase,
      // Extended cute salamander pointing finger (+3.2u extra silhouette clarity!)
      {
        kind: 'path',
        d: `M ${xp(-3.2)} 74.4 C ${xp(-4.2)} 76.4, ${xp(-3.2)} 78.6, ${xp(-1.2)} 78.4 L ${xp(-0.8)} 82.0 C ${xp(-0.6)} 83.2, ${xp(1.2)} 83.2, ${xp(1.4)} 81.8 L ${xp(1.6)} 78.2 C ${xp(3.6)} 78.0, ${xp(4.2)} 76.0, ${xp(3.0)} 74.2 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 1.95,
        lineJoin: 'round',
      },
    ];
  }

  if (gesture === 'guard') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 74.4 L ${xp(-4.0)} 78.6 C ${xp(-3.8)} 80.2, ${xp(2.8)} 80.2, ${xp(3.4)} 78.4 L ${xp(3.6)} 74.4 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.0,
        lineJoin: 'round',
      },
    ];
  }

  // Default 'rest': Ref #08 signature delicate 3-fingered pastel salamander hand!
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.2)} 74.4 C ${xp(-4.4)} 76.0, ${xp(-3.8)} 78.6, ${xp(-1.8)} 78.0 C ${xp(-1.2)} 79.6, ${xp(1.2)} 79.6, ${xp(1.8)} 78.0 C ${xp(3.6)} 78.6, ${xp(4.2)} 76.2, ${xp(3.0)} 74.4 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.0)} 74.8 C ${xp(-4.2)} 76.2, ${xp(-3.6)} 78.6, ${xp(-1.8)} 78.0 C ${xp(-1.2)} 79.6, ${xp(1.2)} 79.6, ${xp(1.8)} 78.0 C ${xp(3.6)} 78.6, ${xp(4.2)} 76.2, ${xp(3.0)} 74.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.95,
      lineCap: 'round',
      lineJoin: 'round',
    },
  ];
}

const ARM_BACK = buildAxolotlUpperArm(-1);
const ARM_FRONT = buildAxolotlUpperArm(1);
const FOREARM_BACK = buildAxolotlForearm(-1, 'rest');
const FOREARM_FRONT = buildAxolotlForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildAxolotlForearm(-1, 'wave'),
  fist: buildAxolotlForearm(-1, 'fist'),
  clap: buildAxolotlForearm(-1, 'clap'),
  cheek: buildAxolotlForearm(-1, 'cheek'),
  point: buildAxolotlForearm(-1, 'point'),
  guard: buildAxolotlForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildAxolotlForearm(1, 'wave'),
  fist: buildAxolotlForearm(1, 'fist'),
  clap: buildAxolotlForearm(1, 'clap'),
  cheek: buildAxolotlForearm(1, 'cheek'),
  point: buildAxolotlForearm(1, 'point'),
  guard: buildAxolotlForearm(1, 'guard'),
};

// Seamless rounded-ankle stubby flared standing feet (zero flat top edge when kicking/stepping!)
const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 39.8, cy: 84.8, r: 4.5, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 34.4 83.2 L 36.2 89.2 C 35.6 90.8, 37 91.8, 40.2 91.8 C 43 91.8, 44.4 90.8, 44.4 89.4 L 44.6 84.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 34.6 84.4 L 36.2 89.2 C 35.6 90.8, 37 91.8, 40.2 91.8 C 43 91.8, 44.4 90.8, 44.4 89.4 L 44.4 86.2',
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
  { kind: 'circle', cx: 60.2, cy: 84.8, r: 4.5, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 65.6 83.2 L 63.8 89.2 C 64.4 90.8, 63 91.8, 59.8 91.8 C 57 91.8, 55.6 90.8, 55.6 89.4 L 55.4 84.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 65.4 84.4 L 63.8 89.2 C 64.4 90.8, 63 91.8, 59.8 91.8 C 57 91.8, 55.6 90.8, 55.6 89.4 L 55.6 86.2',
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
  personality: {
    tempoScale: 1.05,
    squashElasticity: 1.28,
    secondaryStiffness: 0.76,
    secondaryDamping: 0.82,
    idleQuirk: 'axolotl_gill_float',
    defaultAdditiveTilt: -0.8,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 26, y: 39 },
    earFront: { x: 74, y: 39 },
    armBack: { x: 33.5, y: 63 },
    forearmBack: { x: 30.2, y: 69.8 },
    armFront: { x: 66.5, y: 63 },
    forearmFront: { x: 69.8, y: 69.8 },
    legBack: { x: 39.8, y: 86 },
    legFront: { x: 60.2, y: 86 },
    tail: { x: 67, y: 78 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.24 },
  parts: {
    head: HEAD,
    headBack: HEAD_BACK,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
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
