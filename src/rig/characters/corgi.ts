import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Corgi — Fluffy Wide Radar-Ear Mochi Pup (Phase 4 Articulated Studio Rig)
 *
 * Preserves 100% of our 9.0/10 Ref #09 portrait likeness while upgrading full-body acting:
 * - Broad white vertical forehead blaze (`12.8u`), plump radar ears with warm peach hollows
 *   & 3-step fluff notches, wide golden sitting haunches, and lush multi-tuft white chest floof!
 * - Volumetric golden `HEAD_BACK` with white nape tuft for crisp 360° spins!
 * - Seamless rounded shoulder-capped 2-segment gesturing arms with crisp white-socked
 *   stubby pup paws + 6 Klei paw gestures (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`),
 *   with `sockets.handR` glued directly to the right white-socked paw tip!
 * - Grounded white-socked hind paws (`LEG_BACK`/`LEG_FRONT`) + hyper/bouncy `PersonalityProfile`!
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
    x: 65.4,
    y: 82.4,
    angle: 12,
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

// Volumetric warm golden-fawn double-tuft back-of-head for real 360° Happy Zoomies spins (`|headYaw| > 0.92`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.5 C 63.8 21.5, 72.6 29.2, 74.6 39 C 77.6 41.4, 79 42.8, 78.6 43.8 L 76.4 45.4 C 78.4 46.8, 78.8 47.8, 78 48.6 C 72.6 55, 62.8 58.2, 50 58.2 C 37.2 58.2, 27.4 55, 22 48.6 C 21.2 47.8, 21.6 46.8, 23.6 45.4 L 21.4 43.8 C 21 42.8, 22.4 41.4, 25.4 39 C 27.4 29.2, 36.2 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Cozy cream nape ruff tuft peeking along lower back-of-neck collar
  {
    kind: 'path',
    d: 'M 35 55.2 C 42 58.2, 58 58.2, 65 55.2 Q 58 52.8 50 53.6 Q 42 52.8 35 55.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 28 52.4 C 36.5 57.2, 63.5 57.2, 72 52.4 C 63.5 55.4, 36.5 55.4, 28 52.4 Z',
    fill: CEL_SHADOW,
    opacity: 0.3,
    skipInSilhouette: true,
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

/* -------------------------------------------------------------------------- */
/* 7B. SEAMLESS ROUNDED-SHOULDER 2-SEGMENT ARMS + WHITE-SOCK PAW GESTURES     */
/* -------------------------------------------------------------------------- */

const PUP_PAD_PINK = '#F0A4A0';

function buildCorgiUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Tucked FLUSH inside Ref #09's wide golden sitting haunches (zero side bulge!):
  // Shoulder S = (30, 64.5) left / (70, 64.5) right -> Elbow E = (31.5, 74) / (68.5, 74)
  const sx = 50 + side * 20;
  const ex = 50 + side * 18.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 64.5, r: 4.5, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.7)} 65.4 L ${xe(-3.6)} 74.0 A 3.8 3.8 0 0 ${side > 0 ? 0 : 1} ${xe(3.8)} 74.0 L ${x(4.1)} 64.0 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 74, r: 3.8, fill: 'primary', stroke: 'none' },
    // Clean outer seated-leg line + delicate inner chest-floof crease (restores exact 9.0/10 R3 Ref #09 silhouette!)
    {
      kind: 'path',
      d: `M ${x(3.4)} 66.2 C ${x(3.9)} 69.0, ${xe(4.0)} 71.6, ${xe(3.8)} 74.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.2,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.4)} 68.8 C ${xe(-3.5)} 70.8, ${xe(-3.7)} 72.4, ${xe(-3.6)} 74.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.5,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

function buildCorgiForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (31.5, 74) / (68.5, 74) -> Crisp white-socked paw P = (34.8, 82.8) / (65.2, 82.8)
  const ex = 50 + side * 18.5;
  const px = 50 + side * 15.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 74, r: 3.75, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.7)} 73.8 C ${x(3.7)} 77.2, ${xp(3.9)} 80.2, ${xp(3.3)} 82.6 L ${xp(-3.3)} 82.6 C ${xp(-3.9)} 80.0, ${x(-3.7)} 77.0, ${x(-3.6)} 73.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    // Crisp white sock cuff wrapping lower wrist cleanly!
    {
      kind: 'path',
      d: `M ${xp(-3.7)} 79.0 Q ${xp(0)} 79.8 ${xp(3.7)} 78.8 L ${xp(3.5)} 82.6 L ${xp(-3.5)} 82.6 Z`,
      fill: 'secondary',
      skipInSilhouette: true,
    },
    {
      kind: 'path',
      d: `M ${x(3.7)} 74.0 C ${x(3.75)} 77.0, ${xp(3.9)} 79.8, ${xp(3.5)} 81.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.55)} 74.6 C ${x(-3.7)} 77.2, ${xp(-3.8)} 79.8, ${xp(-3.5)} 81.6`,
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
        d: `M ${xp(-3.8)} 80.6 C ${xp(-5.6)} 82.2, ${xp(-4.6)} 85.4, ${xp(-2.4)} 84.8 C ${xp(-1.6)} 86.6, ${xp(1.4)} 86.6, ${xp(2.2)} 84.8 C ${xp(4.4)} 85.6, ${xp(5.6)} 82.8, ${xp(3.8)} 80.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 82.8, rx: 2.1, ry: 1.45, fill: PUP_PAD_PINK, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.2)} 80.6 C ${xp(-5.4)} 82.2, ${xp(-4.6)} 85.8, ${xp(-1.6)} 86.0 L ${xp(2.2)} 86.0 C ${xp(4.8)} 85.8, ${xp(5.4)} 82.6, ${xp(3.8)} 80.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.4,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 82.2 C ${xp(-1.4)} 83.0, ${xp(0.4)} 82.6, ${xp(1.2)} 81.6 M ${xp(0.2)} 85.2 L ${xp(0.4)} 83.2 M ${xp(2.4)} 85.0 L ${xp(2.4)} 83.2`,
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
        cy: 83.0,
        rx: 4.5,
        ry: 3.1,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
      },
      { kind: 'ellipse', cx: xp(-0.5), cy: 83.2, rx: 2.2, ry: 1.4, fill: PUP_PAD_PINK, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 80.6 C ${xp(-5.4)} 83.0, ${xp(-3.2)} 86.2, ${xp(0.4)} 86.0 C ${xp(3.8)} 85.8, ${xp(5.2)} 83.0, ${xp(3.6)} 80.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.6)} 85.2 L ${xp(-1.4)} 83.2 M ${xp(1.2)} 85.2 L ${xp(1.2)} 83.2`,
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
        d: `M ${xp(-3.8)} 80.6 C ${xp(-4.8)} 82.8, ${xp(-3.6)} 85.2, ${xp(-1.4)} 85.0 L ${xp(-1.0)} 88.8 C ${xp(-0.8)} 90.2, ${xp(1.4)} 90.2, ${xp(1.6)} 88.6 L ${xp(1.8)} 84.8 C ${xp(4.2)} 84.6, ${xp(4.8)} 82.4, ${xp(3.6)} 80.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.6)} 82.8 Q ${xp(-0.8)} 83.6 ${xp(0.8)} 83.0`,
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
        d: `M ${xp(-4.2)} 80.6 L ${xp(-4.6)} 85.0 C ${xp(-4.4)} 86.8, ${xp(3.2)} 86.8, ${xp(3.8)} 84.8 L ${xp(4.2)} 80.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.8)} 85.8 L ${xp(-1.8)} 83.2 M ${xp(0.8)} 85.8 L ${xp(0.8)} 83.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': cozy crisp white-socked seated Corgi front paw framing lush white chest floof (Ref #09!)
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.8)} 80.6 C ${xp(-4.4)} 84.4, ${xp(-2.4)} 87.2, ${xp(0.2)} 87.2 C ${xp(2.8)} 87.2, ${xp(4.4)} 84.4, ${xp(3.6)} 80.6 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 81.2 C ${xp(-4.2)} 84.4, ${xp(-2.2)} 87.2, ${xp(0.2)} 87.2 C ${xp(2.8)} 87.2, ${xp(4.4)} 84.4, ${xp(3.6)} 81.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.4)} 86.6 L ${xp(-1.2)} 84.4 M ${xp(1.2)} 86.6 L ${xp(1.2)} 84.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.25,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildCorgiUpperArm(-1);
const ARM_FRONT = buildCorgiUpperArm(1);
const FOREARM_BACK = buildCorgiForearm(-1, 'rest');
const FOREARM_FRONT = buildCorgiForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildCorgiForearm(-1, 'wave'),
  fist: buildCorgiForearm(-1, 'fist'),
  clap: buildCorgiForearm(-1, 'clap'),
  cheek: buildCorgiForearm(-1, 'cheek'),
  point: buildCorgiForearm(-1, 'point'),
  guard: buildCorgiForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildCorgiForearm(1, 'wave'),
  fist: buildCorgiForearm(1, 'fist'),
  clap: buildCorgiForearm(1, 'clap'),
  cheek: buildCorgiForearm(1, 'cheek'),
  point: buildCorgiForearm(1, 'point'),
  guard: buildCorgiForearm(1, 'guard'),
};

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 26.8,
    cy: 88.6,
    rx: 6.4,
    ry: 3.2,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
  {
    kind: 'path',
    d: 'M 24.2 90.0 L 24.8 88.0 M 27.0 90.4 L 27.2 88.2',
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
    cx: 73.2,
    cy: 88.6,
    rx: 6.4,
    ry: 3.2,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
  {
    kind: 'path',
    d: 'M 75.8 90.0 L 75.2 88.0 M 73.0 90.4 L 72.8 88.2',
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
  personality: {
    tempoScale: 1.18,
    squashElasticity: 1.14,
    secondaryStiffness: 1.16,
    secondaryDamping: 0.84,
    idleQuirk: 'corgi_double_bounce',
    defaultAdditiveTilt: 1.0,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 32, y: 26 },
    earFront: { x: 68, y: 26 },
    armBack: { x: 30, y: 64.5 },
    forearmBack: { x: 31.5, y: 74 },
    armFront: { x: 70, y: 64.5 },
    forearmFront: { x: 68.5, y: 74 },
    legBack: { x: 26.8, y: 87.5 },
    legFront: { x: 73.2, y: 87.5 },
    tail: { x: 77, y: 78 },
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
