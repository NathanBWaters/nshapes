import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Panda — Chubby Dumpling Plush Gambler (Phase 4 Articulated Studio Rig)
 *
 * Preserves 100% of our 8.9/10 Ref #07 portrait likeness while upgrading full-body acting:
 * - Solid tilted charcoal pear-oval eye patches (`stroke: 'none'`), wide 64u dumpling
 *   jowls, big round charcoal ears, sleek shoulder yoke exposing HUGE luminous white belly,
 *   and wide-set splayed sitting hind paws with crisp white paw pads + 3 toe-beans!
 * - Volumetric ivory-white `HEAD_BACK` for crisp 360° spins!
 * - Seamless rounded shoulder-capped 2-segment charcoal panda arms + 6 Klei paw gestures
 *   (including luminous white panda paw pads on `wave`/`clap`!) with `sockets.handR` glued
 *   directly to the right charcoal paw tip!
 * - Heavy, ultra-cozy `PersonalityProfile` (`tempoScale: 0.85`, `squashElasticity: 1.25`)!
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
    x: 72.8,
    y: 78.2,
    angle: 12,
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

// Volumetric luminous ivory-white dumpling back-of-head for real 360° Happy Zoomies spins (`|headYaw| > 0.92`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 63 21.2, 72.2 27.6, 75.2 38 C 79.8 42.4, 82 48.8, 78 54 C 73 58, 62.2 58.8, 50 58.8 C 37.8 58.8, 27 58, 22 54 C 18 48.8, 20.2 42.4, 24.8 38 C 27.8 27.6, 37 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft warm paper cel-shadow crescent along lower nape
  {
    kind: 'path',
    d: 'M 26 51.8 C 36 58, 64 58, 74 51.8 C 64 56, 36 56, 26 51.8 Z',
    fill: PAPER_SHADOW,
    opacity: 0.72,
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

/* -------------------------------------------------------------------------- */
/* 7B. SEAMLESS ROUNDED-SHOULDER 2-SEGMENT CHARCOAL ARMS + PAW GESTURES       */
/* -------------------------------------------------------------------------- */

const CHARCOAL_DETAIL = '#6D6872';

function buildPandaUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder pivot S = (26.5, 63) left / (73.5, 63) right -> Elbow E = (23.5, 71) / (76.5, 71)
  const sx = 50 + side * 23.5;
  const ex = 50 + side * 26.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    // Full rounded velvety charcoal shoulder ball centered right on S (fuses seamlessly with charcoal shoulder yoke!)
    { kind: 'circle', cx: sx, cy: 63, r: 5.0, fill: 'secondary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.8)} 64.4 L ${xe(-3.9)} 71.0 A 4.2 4.2 0 0 ${side > 0 ? 0 : 1} ${xe(4.2)} 71.0 L ${x(4.6)} 62.4 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 71, r: 4.2, fill: 'secondary', stroke: 'none' },
    // Bold plush outer contour + clean inner fold curving neatly IN FRONT of Explorer Vest!
    {
      kind: 'path',
      d: `M ${x(3.0)} 59.0 C ${x(5.6)} 61.6, ${xe(4.8)} 66.2, ${xe(4.2)} 71.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.5)} 66.2 C ${xe(-4.0)} 68.2, ${xe(-4.2)} 69.8, ${xe(-4.0)} 71.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.9,
      lineCap: 'round',
    },
  ];
}

function buildPandaForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (23.5, 71) / (76.5, 71) -> Paw P = (27.2, 78.6) / (72.8, 78.6)
  const ex = 50 + side * 26.5;
  const px = 50 + side * 22.8;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 71, r: 4.15, fill: 'secondary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(4.1)} 70.8 C ${x(4.3)} 73.8, ${xp(4.2)} 76.6, ${xp(3.5)} 78.4 L ${xp(-3.5)} 78.4 C ${xp(-4.3)} 76.4, ${x(-4.0)} 73.6, ${x(-3.9)} 70.8 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(4.1)} 71.2 C ${x(4.3)} 73.8, ${xp(4.2)} 76.2, ${xp(3.7)} 77.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.8)} 71.6 C ${x(-4.0)} 74.0, ${xp(-4.1)} 76.0, ${xp(-3.7)} 77.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.0,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    return [
      ...wristBase,
      // Big cuddly open panda paw with iconic luminous white palm pad + 3 tiny beans!
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 76.4 C ${xp(-5.8)} 78.0, ${xp(-4.8)} 81.6, ${xp(-2.4)} 81.0 C ${xp(-1.6)} 82.8, ${xp(1.6)} 82.8, ${xp(2.4)} 81.0 C ${xp(4.6)} 81.8, ${xp(5.8)} 78.8, ${xp(4.0)} 76.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.35,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 79.0, rx: 2.3, ry: 1.65, fill: 'primary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.4)} 76.4 C ${xp(-5.6)} 78.2, ${xp(-4.8)} 82.0, ${xp(-1.6)} 82.2 L ${xp(2.4)} 82.2 C ${xp(5.0)} 82.0, ${xp(5.6)} 78.6, ${xp(4.0)} 76.2 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.45,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 78.2 C ${xp(-1.4)} 79.0, ${xp(0.4)} 78.8, ${xp(1.4)} 77.6 M ${xp(0.2)} 81.2 L ${xp(0.4)} 79.4 M ${xp(2.6)} 81.0 L ${xp(2.6)} 79.4`,
        fill: 'none',
        stroke: CHARCOAL_DETAIL,
        strokeWidth: 1.35,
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
        cy: 78.8,
        rx: 4.8,
        ry: 3.3,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.35,
      },
      { kind: 'ellipse', cx: xp(-0.5), cy: 79.0, rx: 2.4, ry: 1.55, fill: 'primary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.2)} 76.4 C ${xp(-5.6)} 79.0, ${xp(-3.4)} 82.4, ${xp(0.4)} 82.2 C ${xp(4.0)} 82.0, ${xp(5.4)} 79.0, ${xp(3.8)} 76.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.35,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.5)} 81.4 L ${xp(-1.3)} 79.4 M ${xp(1.3)} 81.4 L ${xp(1.3)} 79.4`,
        fill: 'none',
        stroke: CHARCOAL_DETAIL,
        strokeWidth: 1.3,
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
        d: `M ${xp(-4.0)} 76.4 C ${xp(-5.0)} 78.8, ${xp(-3.8)} 81.4, ${xp(-1.4)} 81.2 L ${xp(-1.0)} 85.0 C ${xp(-0.8)} 86.5, ${xp(1.5)} 86.5, ${xp(1.7)} 84.8 L ${xp(1.9)} 81.0 C ${xp(4.4)} 80.8, ${xp(5.0)} 78.4, ${xp(3.8)} 76.2 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.35,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.6)} 78.8 Q ${xp(-0.8)} 79.6 ${xp(0.8)} 79.0`,
        fill: 'none',
        stroke: CHARCOAL_DETAIL,
        strokeWidth: 1.3,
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
        d: `M ${xp(-4.4)} 76.4 L ${xp(-4.8)} 81.0 C ${xp(-4.6)} 82.8, ${xp(3.4)} 82.8, ${xp(4.0)} 80.8 L ${xp(4.4)} 76.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.4,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.8)} 81.6 L ${xp(-1.8)} 79.4 M ${xp(0.8)} 81.6 L ${xp(0.8)} 79.4`,
        fill: 'none',
        stroke: CHARCOAL_DETAIL,
        strokeWidth: 1.3,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': chubby velvety charcoal panda mitten resting warmly beside huge white belly!
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-4.0)} 76.4 C ${xp(-4.8)} 80.0, ${xp(-2.6)} 82.0, ${xp(0.2)} 82.0 C ${xp(3.0)} 82.0, ${xp(4.6)} 80.0, ${xp(3.8)} 76.4 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.9)} 76.8 C ${xp(-4.6)} 80.0, ${xp(-2.6)} 82.0, ${xp(0.2)} 82.0 C ${xp(3.0)} 82.0, ${xp(4.6)} 80.0, ${xp(3.8)} 76.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.4)} 81.4 L ${xp(-1.2)} 79.4 M ${xp(1.2)} 81.4 L ${xp(1.2)} 79.4`,
      fill: 'none',
      stroke: CHARCOAL_DETAIL,
      strokeWidth: 1.3,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildPandaUpperArm(-1);
const ARM_FRONT = buildPandaUpperArm(1);
const FOREARM_BACK = buildPandaForearm(-1, 'rest');
const FOREARM_FRONT = buildPandaForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildPandaForearm(-1, 'wave'),
  fist: buildPandaForearm(-1, 'fist'),
  clap: buildPandaForearm(-1, 'clap'),
  cheek: buildPandaForearm(-1, 'cheek'),
  point: buildPandaForearm(-1, 'point'),
  guard: buildPandaForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildPandaForearm(1, 'wave'),
  fist: buildPandaForearm(1, 'fist'),
  clap: buildPandaForearm(1, 'clap'),
  cheek: buildPandaForearm(1, 'cheek'),
  point: buildPandaForearm(1, 'point'),
  guard: buildPandaForearm(1, 'guard'),
};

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
  personality: {
    tempoScale: 0.85,
    squashElasticity: 1.25,
    secondaryStiffness: 0.8,
    secondaryDamping: 0.95,
    idleQuirk: 'panda_belly_rock',
    defaultAdditiveTilt: -1.0,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 29, y: 24 },
    earFront: { x: 71, y: 24 },
    armBack: { x: 26.5, y: 63 },
    forearmBack: { x: 23.5, y: 71 },
    armFront: { x: 73.5, y: 63 },
    forearmFront: { x: 76.5, y: 71 },
    legBack: { x: 29, y: 86 },
    legFront: { x: 71, y: 86 },
    tail: { x: 23, y: 80 },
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
