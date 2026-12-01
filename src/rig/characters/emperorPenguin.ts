import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Emperor Penguin — Friendly Blue-Slate Pear-Snowman (Phase 4 Articulated Studio Rig)
 *
 * Preserves 100% of our 9.0/10 Ref #14 portrait likeness while upgrading full-body acting:
 * - Soft vintage blue-slate plumage (`#6B7385`), airy widened vanilla-cream twin-arch
 *   heart face (`x=25.4..74.6`), sleek pear-snowman torso, and cheerful 3-lobed webbed feet!
 * - REAL 2-PART OPENING BEAK (`BEAK_UPPER` + `BEAK_LOWER`) that nests seamlessly into our
 *   exact Ref #14 almond beak at rest and parts wide to laugh, gasp, or cheer!
 * - Volumetric solid blue-slate `HEAD_BACK` for crisp 360° spins!
 * - Seamless rounded-shoulder 2-segment articulated flippers (`armBack/forearmBack`,
 *   `armFront/forearmFront`) + 6 Klei flipper gestures with `sockets.handR` glued to the tip!
 */

/* ========================================================================== */
/* 1. PALETTE (Friendly Vintage Soft Blue-Slate, Vanilla Cream & Apricot)     */
/* ========================================================================== */

const PALETTE = {
  lit: '#868FA1',             // Bright friendly soft blue-slate sunlit highlight
  base: '#6B7385',            // Ref #14 friendly soft blue-slate plumage
  shadow: '#545C6E',          // Soft cool-slate cel shadow (never harsh charcoal!)
  secondaryLit: '#FFFDF7',    // Warm vanilla-cream highlight
  secondary: '#FCF6EA',       // Cozy continuous vanilla-cream heart face & pear belly
  secondaryShadow: '#EAE0CD', // Gentle toasted-cream cel shadow
  accent: '#F4A64E',          // Warm friendly apricot beak & webbed feet
  marking: '#A6B0C2',         // Soft blue-slate dome rim highlight
  cheek: '#EB9A8F',           // Soft warm coral-peach blush
  iris: MOCHI_INK,
  lidFill: '#FCF6EA',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const BEAK_GRADIENT = {
  lit: '#FCC982',
  base: '#F4A64E',
  shadow: '#DD8630',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#FCC982' },
    { offset: 0.58, color: '#F4A64E' },
    { offset: 1, color: '#DD8630' },
  ],
} as const;

const BEAK_LOWER_GRADIENT = {
  lit: '#F9BD70',
  base: '#F4A64E',
  shadow: '#DE8931',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#F9BD70' },
    { offset: 0.58, color: '#F4A64E' },
    { offset: 1, color: '#DE8931' },
  ],
} as const;

const FOOT_GRADIENT = {
  lit: '#FBC278',
  base: '#F4A64E',
  shadow: '#D9822D',
} as const;

const BELLY_GLOW = {
  cx: '50%',
  cy: '42%',
  r: '56%',
  stops: [
    { offset: 0, color: '#FFFDF9', opacity: 0.74 },
    { offset: 0.65, color: '#FCF6EA', opacity: 0.18 },
    { offset: 1, color: '#E5D8C0', opacity: 0 },
  ],
} as const;

const SLATE_SHADOW = '#525A6C';
const CREAM_SHADOW = '#E3D5BC';

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 40.4,            // Generous warm cream breathing room above lowered beak & well below high arches!
    eyeSpan: 22,        // Keeps tight cross-species eyeSpan spread (<=3) while giving wide airy eye margin
    templeX: 24,        // Matches slightly fuller Ref #14 pear-dome cheeks (x=22.8..77.2)
    rightTempleX: 76,
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 35,
    angle: 0,
    earMode: 'behind',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 38,
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 56,          // Graceful taller pear-snowman proportion (x=22..78 — never squat!)
    height: 33,
  },
  handR: {
    x: 83.6,
    y: 76.8,
    angle: 16,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.6,            // Centered cleanly along lowered rounded apricot beak!
    scale: 0.96,
    kind: 'beak_short',
  },
};

/* ========================================================================== */
/* 3. HEAD & TALL AIRY CREAM HEART ARCHES (ZERO NECK GUILLOTINE!)             */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Smooth 54u blue-slate dome with generous cheek width (`x=22.8..77.2`) flowing seamlessly into pear body
  {
    kind: 'path',
    d: 'M 50 21.2 C 65.8 21.2, 76.8 30.8, 77.2 44 C 77.4 51.6, 74 56.6, 69.2 59 L 30.8 59 C 26 56.6, 22.6 51.6, 22.8 44 C 23.2 30.8, 34.2 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked dome silhouette stopping cleanly at gentle pear waist pinch
  {
    kind: 'path',
    d: 'M 28.4 54.6 C 24.6 52, 22.6 48.2, 22.8 44 C 23.2 30.8, 34.2 21.2, 50 21.2 C 65.8 21.2, 76.8 30.8, 77.2 44 C 77.4 48.2, 75.4 52, 71.6 54.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Bright friendly blue-slate sunlit left rim highlight (ref #14!)
  {
    kind: 'rim',
    d: 'M 28.2 34.8 C 32.4 27, 40 23.4, 49.2 23',
    stroke: '#A8B1C4',
    strokeWidth: 2.5,
    opacity: 0.58,
  },
];

// Volumetric smooth solid blue-slate back-of-head for real 360° Happy Zoomies spins (`|headYaw| > 0.92`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 65.8 21.2, 76.8 30.8, 77.2 44 C 77.4 51.6, 74 56.6, 69.2 59 L 30.8 59 C 26 56.6, 22.6 51.6, 22.8 44 C 23.2 30.8, 34.2 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 71 29 C 77.6 37.5, 77.4 50.5, 70.6 56.8 C 73.8 50.2, 73.8 38.2, 71 29 Z',
    fill: SLATE_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 28.2 34.8 C 32.4 27, 40 23.4, 49.2 23',
    stroke: '#A8B1C4',
    strokeWidth: 2.5,
    opacity: 0.58,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Wide tall vanilla-cream twin-arch heart face (`x=25.4..74.6`, arches soaring to `y=25.8`!)
  // Gives generous warm cream breathing room all around both googly eyes & coral blush ovals (Ref #14!)
  {
    kind: 'path',
    d: 'M 50 35.0 C 48.2 23.4, 27.6 23.8, 25.4 42.0 C 24.6 51.2, 29.2 57.6, 33.4 60.5 L 66.6 60.5 C 70.8 57.6, 75.4 51.2, 74.6 42.0 C 72.4 23.8, 51.8 23.4, 50 35.0 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Soft delicate 1.35u open inner twin-arch contour hugging high forehead arches (stops cleanly before belly!)
  {
    kind: 'path',
    d: 'M 28.2 52.4 C 25.8 49.2, 25.2 45.6, 25.4 42.0 C 27.6 23.8, 48.2 23.4, 50 35.0 C 51.8 23.4, 72.4 23.8, 74.6 42.0 C 74.8 45.6, 74.2 49.2, 71.8 52.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.35,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const EAR_BACK: readonly RigShapeSpec[] = [];
const EAR_FRONT: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 4. 2-PART ARTICULATED OPENING APRICOT BEAK (Nests Cleanly into R3 Almond!) */
/* ========================================================================== */

// Upper beak shell lifts cleanly on `mouthOpen > 0` while FaceRig reveals warm berry interior + pink tongue!
const BEAK_UPPER: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 43.8 47.8 C 46.4 44.2, 53.6 44.2, 56.2 47.8 Q 50 49.7 43.8 47.8 Z',
    gradient: BEAK_GRADIENT,
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Bold upper-lip outer contour + delicate warm smiling crease (matches R3 9.0/10 Ref #14 beak!)
  {
    kind: 'path',
    d: 'M 43.8 47.8 C 46.4 44.2, 53.6 44.2, 56.2 47.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.1,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 44.6 47.9 Q 50 49.8 55.4 47.9',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Soft sunlit sheen on upper beak lip
  {
    kind: 'path',
    d: 'M 46.6 46.1 Q 50 45.1 53.4 46.1',
    fill: 'none',
    stroke: '#FFF6E0',
    strokeWidth: 1.2,
    opacity: 0.78,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

// Plump rounded lower apricot jaw matching R3 Ref #14 almond silhouette pixel-for-pixel at rest!
const BEAK_LOWER: readonly RigShapeSpec[] = [
  // Soft warm under-beak cast shadow oval
  {
    kind: 'ellipse',
    cx: 50,
    cy: 51.8,
    rx: 4.8,
    ry: 1.5,
    fill: CREAM_SHADOW,
    opacity: 0.78,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 43.9 47.6 Q 50 49.5 56.1 47.6 C 53.6 51.8, 46.4 51.8, 43.9 47.6 Z',
    gradient: BEAK_LOWER_GRADIENT,
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 44.1 48.0 C 46.5 51.7, 53.5 51.7, 55.9 48.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.1,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Tiny Neat Slate Penguin Tail Nub)                                 */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 73.5 82.4 L 80.5 83.4 C 80 79.6, 77 77.8, 73.8 78.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 6. TALLER PEAR-SNOWMAN BODY, DROOPING FLIPPERS & OUTWARD WEBBED FEET       */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Taller, graceful pear-snowman blue-slate body (x=21..79, y=51.5..90 — Ref #14 proportions!)
  {
    kind: 'path',
    d: 'M 29.8 53 C 23.2 61, 20.8 75.5, 25.5 84.5 C 29.8 89.6, 39.2 90.6, 50 90.6 C 60.8 90.6, 70.2 89.6, 74.5 84.5 C 79.2 75.5, 76.8 61, 70.2 53 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft cool-slate cel-shadow crescent along lower-right flank
  {
    kind: 'path',
    d: 'M 71.5 58.8 C 77.6 67.5, 77 80.5, 71 86.2 C 74.2 79.5, 74.2 68.5, 71.5 58.8 Z',
    fill: SLATE_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  // Tall giant continuous vanilla-cream pear belly merging seamlessly with cream face above!
  {
    kind: 'path',
    d: 'M 33.4 53.5 C 27.6 62, 26.2 75.5, 31.4 83.8 C 35.8 88.2, 42.5 89.2, 50 89.2 C 57.5 89.2, 64.2 88.2, 68.6 83.8 C 73.8 75.5, 72.4 62, 66.6 53.5 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72,
    rx: 19,
    ry: 16,
    radialGradient: BELLY_GLOW,
    skipInSilhouette: true,
  },
  // Delicate 1.45u open side border along belly flanks ONLY (throat 100% open!)
  {
    kind: 'path',
    d: 'M 31.8 56.5 C 27.4 64.2, 26.8 76.5, 31.4 83.8 M 68.2 56.5 C 72.6 64.2, 73.2 76.5, 68.6 83.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 35 84.8 C 41.5 88.8, 58.5 88.8, 65 84.8 C 58.2 87.2, 41.8 87.2, 35 84.8 Z',
    fill: CREAM_SHADOW,
    opacity: 0.68,
    skipInSilhouette: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 6B. SILKY C1-CONTINUOUS 2-SEGMENT ARTICULATED PENGUIN FLIPPERS (REF #14!)  */
/* -------------------------------------------------------------------------- */

function buildPenguinUpperFlipper(side: -1 | 1): readonly RigShapeSpec[] {
  // Exact De Casteljau t=0.5 split of R3's 9.0/10 silky drooping Ref #14 flipper!
  // Shoulder S = (28.5, 60) / (71.5, 60) -> Elbow E = (21.2, 69.5) / (78.8, 69.5)
  const sx = 50 + side * 21.5;
  const ex = 50 + side * 28.8;
  const mx = (rightX: number) => +(50 + side * (rightX - 50)).toFixed(2);

  return [
    // Seamless coat-colored rounded shoulder & elbow overlap caps (`stroke: 'none'`) — zero notch, zero tear!
    { kind: 'circle', cx: sx, cy: 60, r: 4.5, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${mx(70.8)} 56.4 C ${mx(76.2)} 58.6, ${mx(81.0)} 62.8, ${mx(83.65)} 67.15 L ${mx(74.0)} 71.8 C ${mx(72.0)} 68.4, ${mx(70.2)} 62.8, ${mx(69.2)} 57.4 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 69.5, r: 4.55, fill: 'primary', stroke: 'none' },
    // Exact C1 upper outer & inner curves matching lower flipper tangent at (83.65, 67.15) & (74.0, 71.8)!
    {
      kind: 'path',
      d: `M ${mx(72.4)} 57.2 C ${mx(77.0)} 59.5, ${mx(81.0)} 63.25, ${mx(83.65)} 67.15`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.7,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${mx(70.8)} 63.6 C ${mx(71.4)} 66.2, ${mx(72.4)} 69.2, ${mx(74.0)} 71.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.7,
      lineCap: 'round',
    },
    ...(side < 0
      ? [
          {
            kind: 'rim' as const,
            d: 'M 23.8 61.8 C 21.4 64.2, 19.6 66.6, 18.4 69.0',
            stroke: '#A8B1C4',
            strokeWidth: 1.9,
            opacity: 0.55,
          },
        ]
      : []),
  ];
}

function buildPenguinLowerFlipper(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Exact De Casteljau lower half pivoting seamlessly at E = (21.2, 69.5) / (78.8, 69.5)!
  const ex = 50 + side * 28.8;
  const mx = (rightX: number) => +(50 + side * (rightX - 50)).toFixed(2);
  const x = (dx: number) => +(ex + side * dx).toFixed(2);

  // Seamless rounded blue-slate elbow bridge (ZERO notch at rest, ZERO gap at ±110°!)
  const elbowCap: RigShapeSpec = {
    kind: 'circle',
    cx: ex,
    cy: 69.5,
    r: 4.5,
    fill: 'primary',
    stroke: 'none',
  };

  if (gesture === 'wave') {
    return [
      elbowCap,
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.8)} 71.4, ${mx(89.6)} 76.2, ${mx(87.4)} 79.4 C ${mx(84.8)} 82.0, ${mx(78.2)} 79.6, ${mx(74.0)} 71.8 Z`,
        fill: 'primary',
        stroke: 'none',
      },
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.8)} 71.4, ${mx(89.6)} 76.2, ${mx(87.4)} 79.4 C ${mx(84.8)} 82.0, ${mx(78.2)} 79.6, ${mx(74.0)} 71.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 2.65,
        lineCap: 'round',
        lineJoin: 'round',
      },
      {
        kind: 'rim',
        d: `M ${x(3.0)} 71.4 Q ${x(5.6)} 74.8 ${x(5.2)} 77.4`,
        stroke: '#A8B1C4',
        strokeWidth: 1.6,
        opacity: 0.55,
      },
    ];
  }

  if (gesture === 'fist') {
    return [
      elbowCap,
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.2)} 71.4, ${mx(85.8)} 77.8, ${mx(81.6)} 79.4 C ${mx(77.8)} 80.4, ${mx(74.6)} 76.8, ${mx(74.0)} 71.8 Z`,
        fill: 'primary',
        stroke: 'none',
      },
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.2)} 71.4, ${mx(85.8)} 77.8, ${mx(81.6)} 79.4 C ${mx(77.8)} 80.4, ${mx(74.6)} 76.8, ${mx(74.0)} 71.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 2.65,
        lineCap: 'round',
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${x(-1.4)} 75.8 Q ${x(1.2)} 77.0 ${x(3.0)} 75.2`,
        fill: 'none',
        stroke: '#A8B1C4',
        strokeWidth: 1.4,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'clap') {
    return [
      elbowCap,
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.8)} 71.4, ${mx(87.6)} 76.8, ${mx(84.4)} 79.8 C ${mx(81.0)} 81.6, ${mx(76.6)} 78.6, ${mx(74.0)} 71.8 Z`,
        fill: 'primary',
        stroke: 'none',
      },
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.8)} 71.4, ${mx(87.6)} 76.8, ${mx(84.4)} 79.8 C ${mx(81.0)} 81.6, ${mx(76.6)} 78.6, ${mx(74.0)} 71.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 2.65,
        lineCap: 'round',
        lineJoin: 'round',
      },
    ];
  }

  if (gesture === 'cheek') {
    return [
      elbowCap,
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.4)} 71.2, ${mx(86.8)} 76.6, ${mx(83.6)} 79.6 C ${mx(80.6)} 81.2, ${mx(76.4)} 78.4, ${mx(74.0)} 71.8 Z`,
        fill: 'primary',
        stroke: 'none',
      },
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.4)} 71.2, ${mx(86.8)} 76.6, ${mx(83.6)} 79.6 C ${mx(80.6)} 81.2, ${mx(76.4)} 78.4, ${mx(74.0)} 71.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 2.65,
        lineCap: 'round',
        lineJoin: 'round',
      },
    ];
  }

  if (gesture === 'point') {
    return [
      elbowCap,
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.8)} 72.0, ${mx(89.6)} 78.4, ${mx(88.6)} 82.8 C ${mx(87.0)} 84.4, ${mx(82.4)} 81.8, ${mx(78.2)} 77.2 L ${mx(74.0)} 71.8 Z`,
        fill: 'primary',
        stroke: 'none',
      },
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 C ${mx(86.8)} 72.0, ${mx(89.6)} 78.4, ${mx(88.6)} 82.8 C ${mx(87.0)} 84.4, ${mx(82.4)} 81.8, ${mx(78.2)} 77.2 L ${mx(74.0)} 71.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 2.65,
        lineCap: 'round',
        lineJoin: 'round',
      },
    ];
  }

  if (gesture === 'guard') {
    return [
      elbowCap,
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 L ${mx(87.6)} 77.6 C ${mx(87.4)} 80.4, ${mx(83.0)} 81.2, ${mx(79.6)} 78.4 L ${mx(74.0)} 71.8 Z`,
        fill: 'primary',
        stroke: 'none',
      },
      {
        kind: 'path',
        d: `M ${mx(83.65)} 67.15 L ${mx(87.6)} 77.6 C ${mx(87.4)} 80.4, ${mx(83.0)} 81.2, ${mx(79.6)} 78.4 L ${mx(74.0)} 71.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 2.65,
        lineCap: 'round',
        lineJoin: 'round',
      },
    ];
  }

  // Default 'rest': EXACT De Casteljau C1 continuation of R3's 9.0/10 silky Ref #14 teardrop flipper!
  return [
    elbowCap,
    {
      kind: 'path',
      d: `M ${mx(83.65)} 67.15 C ${mx(86.3)} 71.05, ${mx(87.6)} 75.1, ${mx(86.8)} 78.0 C ${mx(85.0)} 81.6, ${mx(78.6)} 78.6, ${mx(74.0)} 71.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${mx(83.65)} 67.15 C ${mx(86.3)} 71.05, ${mx(87.6)} 75.1, ${mx(86.8)} 78.0 C ${mx(85.0)} 81.6, ${mx(78.6)} 78.6, ${mx(74.0)} 71.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.7,
      lineCap: 'round',
      lineJoin: 'round',
    },
    ...(side > 0
      ? [
          {
            kind: 'path' as const,
            d: 'M 84.4 74.0 C 83.8 77.2, 79.6 78.0, 75.2 72.0 C 78.8 75.0, 82.8 75.6, 84.4 74.0 Z',
            fill: SLATE_SHADOW,
            opacity: 0.36,
            skipInSilhouette: true,
          },
        ]
      : [
          {
            kind: 'rim' as const,
            d: 'M 18.0 69.8 C 16.4 72.0, 15.6 73.6, 15.2 74.8',
            stroke: '#A8B1C4',
            strokeWidth: 1.8,
            opacity: 0.55,
          },
        ]),
  ];
}

const ARM_BACK = buildPenguinUpperFlipper(-1);
const ARM_FRONT = buildPenguinUpperFlipper(1);
const FOREARM_BACK = buildPenguinLowerFlipper(-1, 'rest');
const FOREARM_FRONT = buildPenguinLowerFlipper(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildPenguinLowerFlipper(-1, 'wave'),
  fist: buildPenguinLowerFlipper(-1, 'fist'),
  clap: buildPenguinLowerFlipper(-1, 'clap'),
  cheek: buildPenguinLowerFlipper(-1, 'cheek'),
  point: buildPenguinLowerFlipper(-1, 'point'),
  guard: buildPenguinLowerFlipper(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildPenguinLowerFlipper(1, 'wave'),
  fist: buildPenguinLowerFlipper(1, 'fist'),
  clap: buildPenguinLowerFlipper(1, 'clap'),
  cheek: buildPenguinLowerFlipper(1, 'cheek'),
  point: buildPenguinLowerFlipper(1, 'point'),
  guard: buildPenguinLowerFlipper(1, 'guard'),
};

// Taller outward-angled cheerful 3-lobed webbed orange penguin feet (y=82..91.8 — exact Ref #14!)
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 38.6 92 C 33.4 91.8, 30.8 87.2, 32.2 83.2 C 33.6 81.8, 35.8 83.4, 36.6 84.6 C 37.2 82.2, 39.4 81.6, 40.8 83.4 C 42.2 82.4, 44.6 83.8, 44.6 86.8 C 44.4 90.4, 41.8 92.2, 38.6 92 Z',
    gradient: FOOT_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
    transform: 'rotate(-14 38.4 87.5)',
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 61.4 92 C 66.6 91.8, 69.2 87.2, 67.8 83.2 C 66.4 81.8, 64.2 83.4, 63.4 84.6 C 62.8 82.2, 60.6 81.6, 59.2 83.4 C 57.8 82.4, 55.4 83.8, 55.4 86.8 C 55.6 90.4, 58.2 92.2, 61.4 92 Z',
    gradient: FOOT_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
    transform: 'rotate(14 61.6 87.5)',
  },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const EMPEROR_PENGUIN: CharacterAppearanceDef = {
  id: 'emperor_penguin',
  name: 'Emperor Penguin',
  tagline: 'Friendly blue-slate pear-snowman with wide googly peepers and happy webbed waddle',
  icon: 'delapouite/penguin',
  massClass: 'standard',
  defaultEyeStyle: 'googly_wide',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 3000,
    breathIntensity: 0.028,
    tailCycleMs: 2200,
    tailWagDeg: 8,
    earSwayDeg: 5,
    idleTiltDeg: 3.6,
  },
  personality: {
    tempoScale: 0.95,
    squashElasticity: 1.16,
    secondaryStiffness: 0.94,
    secondaryDamping: 0.86,
    idleQuirk: 'penguin_waddle_flap',
    defaultAdditiveTilt: 0,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    armBack: { x: 28.5, y: 60 },
    forearmBack: { x: 21.2, y: 69.5 },
    armFront: { x: 71.5, y: 60 },
    forearmFront: { x: 78.8, y: 69.5 },
    legBack: { x: 38.5, y: 87.5 },
    legFront: { x: 61.5, y: 87.5 },
    tail: { x: 74, y: 80 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.34 },
  parts: {
    head: HEAD,
    headBack: HEAD_BACK,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    beakUpper: BEAK_UPPER,
    beakLower: BEAK_LOWER,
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
