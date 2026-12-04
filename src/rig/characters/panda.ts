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
    eyeRadius: 3.65,    // Compact crisp diamond/crescent span -> >= 4u velvety charcoal margin inside patches even at 3/4 yaw!
  },
  hat: {
    x: 50,
    y: 20.1,
    bandWidth: 38,      // Explorer Cap & Propeller Beanie nestle cleanly between big round charcoal ears atop fuller Ref #07 crown!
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
  // Smooth monotonic C1 Ref #07 plump pear-dumpling head (fuller y=19.8 crown sweeping cleanly into wide cheeks x=20.0..80.0 — ZERO concave temple pinch!)
  {
    kind: 'path',
    d: 'M 50 19.8 C 65.2 19.8, 76.2 28.6, 79.4 42.4 C 81.2 49.4, 78.2 55.2, 71.0 57.6 C 65.2 58.8, 57.8 59.0, 50 59.0 C 42.2 59.0, 34.8 58.8, 29.0 57.6 C 21.8 55.2, 18.8 49.4, 20.6 42.4 C 23.8 28.6, 34.8 19.8, 50 19.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft warm paper cel-shadow strictly inset inside lower chin contour
  {
    kind: 'path',
    d: 'M 28.5 54.0 C 37 57.4, 63 57.4, 71.5 54.0 C 63 56.2, 37 56.2, 28.5 54.0 Z',
    fill: PAPER_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
  },
];

// Volumetric luminous ivory-white monotonic pear-dome back-of-head for real 360° Happy Zoomies spins (`|headYaw| > 0.86`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 19.8 C 65.2 19.8, 76.2 28.6, 79.4 42.4 C 81.2 49.4, 78.2 55.2, 71.0 57.6 C 65.2 58.8, 57.8 59.0, 50 59.0 C 42.2 59.0, 34.8 58.8, 29.0 57.6 C 21.8 55.2, 18.8 49.4, 20.6 42.4 C 23.8 28.6, 34.8 19.8, 50 19.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft warm paper cel-shadow crescent strictly inset along lower nape
  {
    kind: 'path',
    d: 'M 26 52.0 C 36 57.4, 64 57.4, 74 52.0 C 64 55.8, 36 55.8, 26 52.0 Z',
    fill: PAPER_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Exact Ref #07 plush borderless tilted pear-teardrop charcoal eye patches (`stroke: 'none'`, `facePlane: true` -> generous charcoal margin framing all inverted white eye expressions!)
  {
    kind: 'ellipse',
    cx: 36.8,
    cy: 41.0,
    rx: 7.9,
    ry: 8.1,
    fill: '#3B383B',
    stroke: 'none',
    transform: 'rotate(23 36.8 41.0)',
    skipInSilhouette: true,
    facePlane: true,
  },
  {
    kind: 'ellipse',
    cx: 63.2,
    cy: 41.0,
    rx: 7.9,
    ry: 8.1,
    fill: '#3B383B',
    stroke: 'none',
    transform: 'rotate(-23 63.2 41.0)',
    skipInSilhouette: true,
    facePlane: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Deeply-Rooted CLOSED Plump Round Charcoal Panda Ears)             */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 28.2,
    cy: 22.0,
    r: 9.0,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.9,
  },
  {
    kind: 'rim',
    d: 'M 23.4 18.8 C 25.0 16.6, 27.6 15.8, 30.0 16.4',
    stroke: '#7A767E',
    strokeWidth: 1.7,
    opacity: 0.28,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 71.8,
    cy: 22.0,
    r: 9.0,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.9,
  },
  {
    kind: 'rim',
    d: 'M 70.0 16.4 C 72.4 15.8, 75.0 16.6, 76.6 18.8',
    stroke: '#7A767E',
    strokeWidth: 1.7,
    opacity: 0.24,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Yaw-Locked Ref #07 Bridge Arc + Rounded Charcoal Nose!)  */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Delicate Ref #07 curved snout-bridge arc yaw-locked directly above Panda's nose!
  {
    kind: 'path',
    d: 'M 48.0 42.6 Q 50 41.6 52.0 42.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 47.4 45.0 C 47.4 43.9, 52.6 43.9, 52.6 45.0 C 52.6 46.2, 50.9 47.1, 50 47.1 C 49.1 47.1, 47.4 46.2, 47.4 45.0 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Cute Stubby White Cotton Pom-Pom + Seamless 360° Back Pom-Pom!)   */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Rooted nicely inside left hip (`cx=22.4`) -> ZERO detached island on 360° spins!
  {
    kind: 'circle',
    cx: 22.4,
    cy: 80.2,
    r: 5.2,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.65,
  },
];

// Single full-volume centered white cotton pom-pom tail for 360° back view (`happy_zoomies_spin f13–f23`)!
const TAIL_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 50,
    cy: 80.6,
    r: 5.8,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.65,
  },
  {
    kind: 'path',
    d: 'M 46.2 83.4 C 48.4 85.4, 51.6 85.4, 53.8 83.4 C 51.6 84.4, 48.4 84.4, 46.2 83.4 Z',
    fill: PAPER_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. HUGE LUMINOUS WHITE BELLY, DOMED CHARCOAL YOKE & SPLAYED PAW PADS       */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Huge plump 62u luminous white panda dumpling belly with fuller domed upper neck arch (`y=48.4` nested snugly behind chin even on peak pain recoil!)
  // Pass-1 unified `renderMode="ink"` draws the exact outer silhouette around TORSO_BASE + charcoal `liveArm` -> ZERO internal shoulder seam wedges!
  {
    kind: 'path',
    d: 'M 29.5 55.2 C 21.4 62.2, 18.6 76, 23.8 84.5 C 28.8 89.4, 38.8 90.4, 50 90.4 C 61.2 90.4, 71.2 89.4, 76.2 84.5 C 81.4 76, 78.6 62.2, 70.5 55.2 C 64.2 48.4, 35.8 48.4, 29.5 55.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Exact De Casteljau outer-contour charcoal shoulder saddle (`x=21.4..78.6, y=55.2..68.8`) pushed 0.4u inside the 2.05u Pass-1 ink border:
  // ZERO white shoulder slivers AND >= 3.0u solid charcoal buffer below `liveArm.shoulderY=61.6` so raised arm roots NEVER poke triangles into the white belly!
  {
    kind: 'path',
    d: 'M 29.1 55.2 C 25.2 58.6, 22.5 63.5, 21.4 68.8 Q 50 64.4 78.6 68.8 C 77.5 63.5, 74.8 58.6, 70.9 55.2 C 64.2 48.4, 35.8 48.4, 29.1 55.2 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Authentic 360° back-view deeper velvety charcoal shoulder saddle extension (`backOnly: true`, flush to `x=21.4..78.6` -> lush panda coat from behind!)
  {
    kind: 'path',
    d: 'M 21.4 67.6 Q 50 63.2 78.6 67.6 C 78.8 69.2, 78.8 70.2, 78.6 71.0 Q 50 74.2 21.4 71.0 C 21.2 70.2, 21.2 69.2, 21.4 67.6 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
    backOnly: true,
  },
  // Soft warm paper cel-shadow along lower white belly/rump curve
  {
    kind: 'path',
    d: 'M 33.5 85.8 C 41 89.2, 59 89.2, 66.5 85.8 C 59 87.8, 41 87.8, 33.5 85.8 Z',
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

// Wide-set splayed sitting panda hind paws (cx=28.8 / 71.2) — front paw pads & toe beans tagged `frontOnly: true` for clean solid heels in 360° back view!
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
    frontOnly: true,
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
    frontOnly: true,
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
    frontOnly: true,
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
    frontOnly: true,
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
    frontOnly: true,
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
    frontOnly: true,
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
    frontOnly: true,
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
    frontOnly: true,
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
    breathCycleMs: 1920,
    breathIntensity: 0.048,
    tailCycleMs: 1700,
    tailWagDeg: 8,
    earSwayDeg: 5,
    idleTiltDeg: 2.6,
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
    earBack: { x: 32, y: 26 },
    earFront: { x: 68, y: 26 },
    armBack: { x: 26.5, y: 63 },
    forearmBack: { x: 23.5, y: 71 },
    armFront: { x: 73.5, y: 63 },
    forearmFront: { x: 76.5, y: 71 },
    legBack: { x: 29, y: 86 },
    legFront: { x: 71, y: 86 },
    tail: { x: 24.5, y: 80 },
  },
  liveArm: {
    shoulderDx: 19.6,
    shoulderY: 61.6,
    upperLen: 8.8,
    foreLen: 8.2,
    shoulderRadius: 3.65,
    elbowRadius: 3.4,
    wristRadius: 3.1,
    fill: 'secondary',
    tipStyle: 'plush_paw',
    strokeWidth: MOCHI_STROKE.limb,
    baseOpenDeg: 112,
    maxLiftDeg: 126,
    restUpperDeg: 18,
    restForeDeg: -10,
    restPawOpen: 0.42,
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
    tailBack: TAIL_BACK,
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
