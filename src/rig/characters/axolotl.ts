import { cubicRibbonPath, taperedWidth, type CubicSeg } from '../ink';
import { MANNEQUIN, MOCHI_INK } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigFrondSpec, RigShapeSpec } from '../types';

/**
 * Axolotl — Studio-Crafted Ref #08 Pastel Chibi Water Sprite (Round 2 Polish)
 *
 * Sculpted directly against Ref #08 with variable-width calligraphic ink (`src/rig/ink.ts`),
 * unified `userSpaceOnUse` storybook lighting (zero joint banding!), 6 individually-articulated
 * feathered botanical coral gill fronds (`earFrondsBack` / `earFrondsFront`), adorable
 * tucked-belly salamander arms with 3 distinct Ref #08 finger scallops + unbroken continuous
 * gesture silhouettes (zero dashed elbow seams!), and crisp flared salamander feet.
 */

/* ========================================================================== */
/* 1. PALETTE & BOTANICAL STORYBOOK SHADING TOKENS                            */
/* ========================================================================== */

const PALETTE = {
  lit: '#FFECEF',             // Warm sunlit creamy sakura top-left glow
  base: '#FCD4DC',            // Exact Ref #08 creamy pastel blossom pink
  shadow: '#E9B1BF',          // Soft warm dusty-rose bounce shadow
  secondaryLit: '#F7C2C5',    // Sunlit coral gill feather highlight
  secondary: '#E88E95',       // Lush botanical coral gill frond
  secondaryShadow: '#CE6F7A', // Warm deep rose-coral gill shade
  accent: '#FFF9FA',          // Juicy glossy cream crown highlight pill
  marking: '#FDE8EC',         // Delicate pale-blush central gill stalks
  cheek: '#ED968C',           // Warm peach-rose oval cheek blush
  iris: MOCHI_INK,
  lidFill: '#FCD4DC',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const ROSE_SHADOW = '#E39EB0';
const GILL_INK = '#4E2F32'; // Ref #08 warm dusty plum-espresso botanical gill ink

const GILL_GRADIENT_LEFT = {
  lit: '#F9C4C7',
  base: '#E99197',
  shadow: '#CE707A',
  x1: '0.1',
  y1: '0.1',
  x2: '0.92',
  y2: '0.92',
  stops: [
    { offset: 0, color: '#F9C4C7' },
    { offset: 0.52, color: '#E99197' },
    { offset: 1, color: '#CE707A' },
  ],
} as const;

const GILL_GRADIENT_RIGHT = {
  lit: '#F9C4C7',
  base: '#E99197',
  shadow: '#CE707A',
  x1: '0.9',
  y1: '0.1',
  x2: '0.08',
  y2: '0.92',
  stops: [
    { offset: 0, color: '#F9C4C7' },
    { offset: 0.52, color: '#E99197' },
    { offset: 1, color: '#CE707A' },
  ],
} as const;

const BELLY_SOFT_GLOW = {
  cx: '46%',
  cy: '44%',
  r: '56%',
  stops: [
    { offset: 0, color: '#FFF0F3', opacity: 0.72 },
    { offset: 0.65, color: '#FCD4DC', opacity: 0.14 },
    { offset: 1, color: '#E5A6B5', opacity: 0 },
  ],
} as const;

const CHIN_CAST_GRAD = {
  cx: '50%',
  cy: '16%',
  r: '76%',
  stops: [
    { offset: 0, color: '#DF99AA', opacity: 0.52 },
    { offset: 0.58, color: '#E6A6B6', opacity: 0.22 },
    { offset: 1, color: '#FCD4DC', opacity: 0 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 40.3,            // Plump friendly Ref #08 eye line
    eyeSpan: 24.4,      // Generous wide-set hypnotic spiral eyes (37.8 & 62.2)
    templeX: 22.8,
    rightTempleX: 77.2,
    angle: 0,
    eyeRadius: 5.15,    // Lush plump Ref #08 calligraphic spiral size!
  },
  hat: {
    x: 50,
    y: 20.6,
    bandWidth: 36,
    angle: 0,
    earMode: 'behind',
  },
  neck: {
    x: 50,
    y: 57.2,
    width: 36,          // Tight unified mochi neck spread (<= 4u across all 14 fighters!)
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 41,
    height: 31,
  },
  handR: {
    x: 64.2,
    y: 72.6,
    angle: 14,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 46.8,
    scale: 1.02,
    kind: 'axolotl_wave',
  },
};

/* ========================================================================== */
/* 3. CALLIGRAPHIC HAND-INKED HEAD, GLOSSY CROWN PILL & 360° HEAD_BACK        */
/* ========================================================================== */

// Plump, taller, friendlier Ref #08 mochi-squircle head (y=20.0..57.4, fuller soft cheeks!)
const HEAD_FILL_PATH =
  'M 38.2 56.6 C 28.0 54.4, 22.6 47.6, 22.6 39.5 C 22.6 28.4, 34.2 20.0, 50 20.0 C 65.8 20.0, 77.4 28.4, 77.4 39.5 C 77.4 47.6, 72.0 54.4, 61.8 56.6 C 57.5 57.6, 42.5 57.6, 38.2 56.6 Z';

const HEAD_CONTOUR_SEGS: readonly CubicSeg[] = [
  [38.4, 56.6, 28.0, 54.4, 22.6, 47.6, 22.6, 39.5],
  [22.6, 39.5, 22.6, 28.4, 34.2, 20.0, 50.0, 20.0],
  [50.0, 20.0, 65.8, 20.0, 77.4, 28.4, 77.4, 39.5],
  [77.4, 39.5, 77.4, 47.6, 72.0, 54.4, 61.6, 56.6],
];

const HEAD_INK_RIBBON = cubicRibbonPath(
  HEAD_CONTOUR_SEGS,
  (u) => {
    if (u < 0.09) return 0.3 + (u / 0.09) * 2.12;
    if (u > 0.91) return 0.3 + ((1 - u) / 0.09) * 2.12;
    const crownDip = Math.exp(-Math.pow((u - 0.5) / 0.22, 2)) * 0.44;
    const rightWeight = u > 0.62 ? 0.14 : 0;
    return 2.42 - crownDip + rightWeight;
  },
  { samplesPerSeg: 18, startCap: 0.28, endCap: 0.28 }
);

const HEAD_BACK_CONTOUR_SEGS: readonly CubicSeg[] = [
  ...HEAD_CONTOUR_SEGS,
  [61.6, 56.6, 56.5, 57.6, 43.5, 57.6, 38.4, 56.6],
];

const HEAD_BACK_INK_RIBBON = cubicRibbonPath(
  HEAD_BACK_CONTOUR_SEGS,
  (u) => 2.2 + Math.sin(u * Math.PI * 2) * 0.16,
  { samplesPerSeg: 16, closed: true }
);

const HEAD: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: HEAD_FILL_PATH,
    fill: 'primary',
    stroke: 'none',
  },
  // Soft warm rose underside cheek shadow
  {
    kind: 'path',
    d: 'M 32.6 53.8 C 41.6 58.0, 62.6 57.8, 71.8 50.4 C 75.4 47.2, 76.6 43.0, 76.4 39.4 C 74.8 47.4, 64.6 54.8, 50.2 55.6 C 42.4 56.0, 36.8 55.2, 32.6 53.8 Z',
    fill: ROSE_SHADOW,
    opacity: 0.32,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: HEAD_INK_RIBBON,
    fill: 'stroke',
    stroke: 'none',
  },
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: HEAD_FILL_PATH,
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 30.6 52.8 C 41.0 58.2, 59.0 58.2, 69.4 52.8 C 59.0 56.0, 41.0 56.0, 30.6 52.8 Z',
    fill: ROSE_SHADOW,
    opacity: 0.38,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 41.0,
    cy: 25.0,
    rx: 4.5,
    ry: 1.85,
    fill: 'accent',
    opacity: 0.88,
    transform: 'rotate(-22 41.0 25.0)',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: HEAD_BACK_INK_RIBBON,
    fill: 'stroke',
    stroke: 'none',
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 40.8,
    cy: 24.9,
    rx: 4.8,
    ry: 1.95,
    fill: 'accent',
    opacity: 0.92,
    transform: 'rotate(-23 40.8 24.9)',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. CROWN JEWEL: 6 INDIVIDUALLY-ARTICULATED BOTANICAL FEATHERED GILL FRONDS */
/* ========================================================================== */

function mirrorPathX(d: string): string {
  return d
    .replace(/([MLCQZ])\s*([^MLCQZ]*)/g, (_, cmd: string, args: string) => {
      if (cmd === 'Z') return 'Z';
      const nums = args
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number);
      const out: number[] = [];
      for (let i = 0; i < nums.length; i += 2) {
        out.push(+(100 - nums[i]).toFixed(2));
        if (i + 1 < nums.length) out.push(nums[i + 1]);
      }
      return `${cmd} ${out.join(' ')} `;
    })
    .trim();
}

const TOP_FROND_LEFT_FILL =
  'M 29.6 30.6 C 29.2 26.4, 27.4 22.4, 24.6 19.2 C 24.2 17.2, 22.2 16.0, 20.8 16.8 C 19.8 13.6, 16.8 10.2, 14.2 11.0 C 12.0 11.8, 12.6 16.0, 15.0 19.4 C 13.2 19.6, 12.6 21.8, 14.6 24.2 C 13.8 26.0, 15.4 28.4, 18.6 29.0 C 18.4 31.0, 21.4 33.0, 25.0 32.8 C 26.6 33.4, 28.6 33.2, 29.6 32.4 Z';

const TOP_FROND_LEFT_STALK =
  'M 29.2 31.6 C 24.8 26.8, 20.4 21.4, 15.2 14.8 C 19.6 22.4, 24.0 28.0, 28.0 32.6 Z';

const TOP_FROND_LEFT_SHADE =
  'M 15.0 24.6 C 17.6 28.4, 22.2 31.4, 28.6 32.2 C 24.6 33.2, 19.8 32.0, 17.6 29.0 C 15.0 28.2, 14.2 26.4, 15.0 24.6 Z';

const MID_FROND_LEFT_FILL =
  'M 25.4 36.4 C 22.0 33.2, 17.8 31.2, 14.0 31.2 C 13.2 29.4, 10.6 28.8, 9.2 30.0 C 7.0 28.8, 4.4 29.6, 4.6 32.0 C 4.8 34.6, 7.4 37.0, 10.2 38.2 C 8.2 39.0, 8.0 41.6, 11.0 43.0 C 11.2 45.0, 14.2 46.0, 17.2 44.6 C 18.4 46.2, 22.2 45.6, 25.0 43.0 Z';

const MID_FROND_LEFT_STALK =
  'M 25.2 39.2 C 19.4 37.8, 13.4 35.8, 7.2 32.6 C 13.2 37.2, 19.0 39.6, 24.8 41.0 Z';

const MID_FROND_LEFT_SHADE =
  'M 9.4 41.4 C 12.6 44.0, 18.2 45.0, 24.4 42.8 C 21.4 45.6, 17.6 45.8, 16.2 44.4 C 13.2 45.6, 10.4 44.2, 9.4 41.4 Z';

const BOT_FROND_LEFT_FILL =
  'M 26.0 44.0 C 22.0 44.2, 17.8 45.4, 14.6 47.2 C 12.4 47.4, 9.8 49.2, 10.0 51.4 C 10.4 53.4, 13.4 54.2, 16.4 53.0 C 16.6 54.8, 19.6 55.2, 22.2 53.2 C 24.2 52.6, 26.2 50.4, 27.4 48.0 Z';

const BOT_FROND_LEFT_STALK =
  'M 26.4 46.0 C 21.6 47.6, 17.0 49.2, 12.4 51.0 C 17.2 50.2, 21.8 49.0, 26.6 47.6 Z';

const BOT_FROND_LEFT_SHADE =
  'M 11.8 52.6 C 15.6 53.8, 20.8 53.0, 26.2 49.0 C 24.4 52.0, 20.4 54.8, 16.6 54.0 C 14.0 54.2, 12.2 53.6, 11.8 52.6 Z';

function buildGillFrond(
  fillD: string,
  stalkD: string,
  shadeD: string,
  side: -1 | 1
): readonly RigShapeSpec[] {
  const f = side === -1 ? fillD : mirrorPathX(fillD);
  const st = side === -1 ? stalkD : mirrorPathX(stalkD);
  const sh = side === -1 ? shadeD : mirrorPathX(shadeD);
  return [
    {
      kind: 'path',
      d: f,
      gradient: side === -1 ? GILL_GRADIENT_LEFT : GILL_GRADIENT_RIGHT,
      stroke: GILL_INK,
      strokeWidth: 1.5,
      lineJoin: 'round',
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: sh,
      fill: '#C76572',
      opacity: 0.32,
      skipInSilhouette: true,
    },
    {
      kind: 'path',
      d: st,
      fill: 'marking',
      stroke: GILL_INK,
      strokeWidth: 0.9,
      lineJoin: 'round',
      skipInSilhouette: true,
    },
  ];
}

const FROND_L_TOP = buildGillFrond(TOP_FROND_LEFT_FILL, TOP_FROND_LEFT_STALK, TOP_FROND_LEFT_SHADE, -1);
const FROND_L_MID = buildGillFrond(MID_FROND_LEFT_FILL, MID_FROND_LEFT_STALK, MID_FROND_LEFT_SHADE, -1);
const FROND_L_BOT = buildGillFrond(BOT_FROND_LEFT_FILL, BOT_FROND_LEFT_STALK, BOT_FROND_LEFT_SHADE, -1);

const FROND_R_TOP = buildGillFrond(TOP_FROND_LEFT_FILL, TOP_FROND_LEFT_STALK, TOP_FROND_LEFT_SHADE, 1);
const FROND_R_MID = buildGillFrond(MID_FROND_LEFT_FILL, MID_FROND_LEFT_STALK, MID_FROND_LEFT_SHADE, 1);
const FROND_R_BOT = buildGillFrond(BOT_FROND_LEFT_FILL, BOT_FROND_LEFT_STALK, BOT_FROND_LEFT_SHADE, 1);

const EAR_FRONDS_BACK: readonly RigFrondSpec[] = [
  { pivot: { x: 28.8, y: 31.4 }, phaseLag: 0.0, amplitude: 0.95, shapes: FROND_L_TOP },
  { pivot: { x: 24.8, y: 39.6 }, phaseLag: 0.72, amplitude: 1.18, shapes: FROND_L_MID },
  { pivot: { x: 26.0, y: 46.6 }, phaseLag: 1.48, amplitude: 1.05, shapes: FROND_L_BOT },
];

const EAR_FRONDS_FRONT: readonly RigFrondSpec[] = [
  { pivot: { x: 71.2, y: 31.4 }, phaseLag: 0.0, amplitude: 0.95, shapes: FROND_R_TOP },
  { pivot: { x: 75.2, y: 39.6 }, phaseLag: 0.72, amplitude: 1.18, shapes: FROND_R_MID },
  { pivot: { x: 74.0, y: 46.6 }, phaseLag: 1.48, amplitude: 1.05, shapes: FROND_R_BOT },
];

const EAR_BACK: readonly RigShapeSpec[] = [...FROND_L_TOP, ...FROND_L_MID, ...FROND_L_BOT];
const EAR_FRONT: readonly RigShapeSpec[] = [...FROND_R_TOP, ...FROND_R_MID, ...FROND_R_BOT];

/* ========================================================================== */
/* 5. TAIL (Clean Symmetrical Front-Facing Ref #08 Silhouette — Tucked!)      */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 6. CHIBI PEAR TORSO, CALLIGRAPHIC CONTOUR & VELVETY SINGLE CHIN SHADOW     */
/* ========================================================================== */

const TORSO_LEFT_RIBBON = cubicRibbonPath(
  [[36.0, 55.4, 30.4, 63.4, 29.4, 75.6, 34.4, 83.8]],
  taperedWidth(1.5, 2.48, 1.98, 0.22),
  { samplesPerSeg: 18, startCap: 0.4, endCap: 0.45 }
);

const TORSO_RIGHT_RIBBON = cubicRibbonPath(
  [[64.0, 55.4, 69.6, 63.4, 70.6, 75.6, 65.6, 83.8]],
  taperedWidth(1.5, 2.58, 1.98, 0.22),
  { samplesPerSeg: 18, startCap: 0.4, endCap: 0.45 }
);

// Clean slender belly-bottom arch tapering smoothly into inner thigh creases (zero dark corner overlap!)
const TORSO_BOTTOM_RIBBON = cubicRibbonPath(
  [[43.3, 86.2, 46.8, 87.1, 53.2, 87.1, 56.7, 86.2]],
  taperedWidth(0.65, 1.85, 0.65, 0.28),
  { samplesPerSeg: 14, startCap: 0.35, endCap: 0.35 }
);

const TORSO_BASE: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 36.0 54.4 C 30.4 62.8, 29.4 75.4, 34.4 83.8 C 37.6 87.2, 43.2 87.4, 50 87.4 C 56.8 87.4, 62.4 87.2, 65.6 83.8 C 70.6 75.4, 69.6 62.8, 64.0 54.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'ellipse',
    cx: 48.5,
    cy: 72.5,
    rx: 14.5,
    ry: 11.8,
    radialGradient: BELLY_SOFT_GLOW,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.0,
    rx: 13.8,
    ry: 4.8,
    radialGradient: CHIN_CAST_GRAD,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 64.8 61.8 C 69.0 68.8, 68.4 79.0, 63.6 83.8 C 58.6 86.4, 44.2 86.6, 38.4 84.4 C 49.0 85.2, 60.8 82.8, 64.2 74.8 C 65.6 70.4, 65.6 65.6, 64.8 61.8 Z',
    fill: ROSE_SHADOW,
    opacity: 0.32,
    skipInSilhouette: true,
  },
  { kind: 'path', d: TORSO_LEFT_RIBBON, fill: 'stroke', stroke: 'none' },
  { kind: 'path', d: TORSO_RIGHT_RIBBON, fill: 'stroke', stroke: 'none' },
  { kind: 'path', d: TORSO_BOTTOM_RIBBON, fill: 'stroke', stroke: 'none' },
];

/* -------------------------------------------------------------------------- */
/* 6B. REF #08 TUCKED-BELLY SALAMANDER ARMS + ZERO-SEAM CONTINUOUS GESTURES   */
/* -------------------------------------------------------------------------- */

/**
 * Seamless upper arm anchored cleanly inside the chest (`35.4 / 64.6, 62.6`) -> elbow (`36.8 / 63.2, 67.8`).
 * CRITICAL: Strokes taper delicately ONLY at the shoulder root (melting into pink chest skin!),
 * while staying solid full weight (`1.9u`) all the way through the elbow overlap (`y=69.0`)
 * so articulated emotes NEVER show a dashed-line gap (`- - -`) at the elbow!
 */
function buildAxolotlUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 14.6; // 35.4 (L) / 64.6 (R)
  const ex = 50 + side * 13.2; // 36.8 (L) / 63.2 (R)
  const ax = (dx: number) => +(sx + side * dx).toFixed(2);
  const bx = (dx: number) => +(ex + side * dx).toFixed(2);

  // Outer & inner strokes sit cleanly INSIDE the pear torso contour (zero shoulder nick!) and hold
  // full weight through the elbow overlap (`y=69.0`) so emotes never show a dashed-line gap.
  const outerStroke = cubicRibbonPath(
    [[ax(0.9), 63.2, ax(1.4), 65.4, bx(2.2), 67.0, bx(2.4), 69.0]],
    (u) => (u < 0.28 ? 0.22 + (u / 0.28) * 1.68 : 1.9),
    { samplesPerSeg: 12, startCap: 0.2, endCap: 0.65 }
  );
  const innerStroke = cubicRibbonPath(
    [[ax(-3.2), 61.0, ax(-2.6), 63.8, bx(-2.4), 66.2, bx(-2.4), 69.0]],
    (u) => (u < 0.28 ? 0.2 + (u / 0.28) * 1.6 : 1.8),
    { samplesPerSeg: 12, startCap: 0.2, endCap: 0.65 }
  );

  return [
    {
      kind: 'path',
      d: `M ${ax(-3.2)} 61.2 C ${ax(-1.0)} 60.2, ${ax(1.0)} 61.2, ${ax(1.2)} 63.4 L ${bx(2.4)} 68.6 A 2.55 2.55 0 0 ${side > 0 ? 1 : 0} ${bx(-2.4)} 68.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 67.8, r: 2.55, fill: 'primary', stroke: 'none' },
    { kind: 'path', d: outerStroke, fill: 'stroke', stroke: 'none' },
    { kind: 'path', d: innerStroke, fill: 'stroke', stroke: 'none' },
  ];
}

function buildAxolotlForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (36.8, 67.8) / (63.2, 67.8) -> Ref #08 tucked belly hand!
  const ex = 50 + side * 13.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);

  if (gesture === 'rest') {
    // Ref #08 EXACT iconic sleek curved arm + 3 CRISP, DISTINCT rounded salamander finger scallops!
    // Coordinates mirrored cleanly across x=50 via side (-1 left, +1 right)
    const pt = (lx: number, y: number): [number, number] => [+(side === -1 ? lx : 100 - lx).toFixed(2), y];
    const pStr = (lx: number, y: number) => {
      const [rx, ry] = pt(lx, y);
      return `${rx} ${ry}`;
    };

    const restFill = [
      `M ${pStr(34.3, 66.8)}`,
      `C ${pStr(34.8, 70.6)}, ${pStr(37.0, 74.2)}, ${pStr(40.2, 75.4)}`,
      // Finger 1 (lower-inner plump rounded little finger)
      `C ${pStr(41.4, 75.8)}, ${pStr(42.3, 74.8)}, ${pStr(41.6, 73.4)}`,
      // Finger 2 (middle distinct rounded finger jutting gently outward!)
      `C ${pStr(43.2, 74.2)}, ${pStr(44.2, 72.8)}, ${pStr(43.0, 71.4)}`,
      // Finger 3 (upper rounded thumb/finger!)
      `C ${pStr(44.4, 71.3)}, ${pStr(44.6, 69.7)}, ${pStr(42.8, 69.3)}`,
      // Inner wrist curving smoothly up into elbow
      `C ${pStr(41.1, 69.0)}, ${pStr(39.7, 68.4)}, ${pStr(39.2, 66.8)} Z`,
    ].join(' ');

    const seg = (
      x0: number, y0: number, cx1: number, cy1: number, cx2: number, cy2: number, x1: number, y1: number
    ): CubicSeg => {
      const [a0, b0] = pt(x0, y0);
      const [a1, b1] = pt(cx1, cy1);
      const [a2, b2] = pt(cx2, cy2);
      const [a3, b3] = pt(x1, y1);
      return [a0, b0, a1, b1, a2, b2, a3, b3];
    };

    const restOutline = cubicRibbonPath(
      [
        // Outer arm sweep smoothly overlapping elbow at y=67.0 -> lower palm curve
        seg(34.4, 67.0, 34.8, 70.6, 37.0, 74.2, 40.2, 75.3),
        // Finger 1 (crisp distinct rounded scallop!)
        seg(40.2, 75.3, 41.4, 75.7, 42.2, 74.7, 41.5, 73.3),
        // Finger 2 (crisp middle rounded scallop!)
        seg(41.5, 73.3, 43.2, 74.1, 44.1, 72.7, 42.9, 71.3),
        // Finger 3 (crisp upper rounded scallop!)
        seg(42.9, 71.3, 44.3, 71.2, 44.5, 69.7, 42.7, 69.3),
        // Inner wrist seamlessly bridging back into elbow at y=67.0!
        seg(42.7, 69.3, 41.0, 69.0, 39.7, 68.4, 39.2, 67.0),
      ],
      (u) => (u > 0.34 && u < 0.84 ? 1.65 : 1.85),
      { samplesPerSeg: 10, startCap: 0.55, endCap: 0.55 }
    );

    return [
      { kind: 'circle', cx: ex, cy: 67.8, r: 2.55, fill: 'primary', stroke: 'none' },
      { kind: 'path', d: restFill, fill: 'primary', stroke: 'none' },
      { kind: 'path', d: restOutline, fill: 'stroke', stroke: 'none' },
    ];
  }

  // Unified ONE-PIECE continuous silhouette for all 6 articulated gesture paws!
  // Starts smoothly at elbow (y=67.0) and sweeps unbroken around fingers & back to elbow -> ZERO dashed seams!
  const gx = 50 + side * 14.4;
  const xg = (dx: number) => +(gx + side * dx).toFixed(2);

  if (gesture === 'wave') {
    const d = `M ${x(2.55)} 67.0 C ${x(2.8)} 70.2, ${xg(2.7)} 72.2, ${xg(3.1)} 73.6 C ${xg(4.7)} 75.2, ${xg(3.8)} 78.4, ${xg(1.8)} 77.6 C ${xg(1.2)} 79.8, ${xg(-1.2)} 79.8, ${xg(-1.8)} 77.6 C ${xg(-3.8)} 78.4, ${xg(-4.7)} 75.0, ${xg(-3.0)} 73.5 C ${xg(-2.7)} 72.0, ${x(-2.7)} 70.0, ${x(-2.45)} 67.0`;
    return [
      { kind: 'circle', cx: ex, cy: 67.8, r: 2.65, fill: 'primary', stroke: 'none' },
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 1.9, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: gx, cy: 75.6, rx: 1.45, ry: 1.0, fill: 'cheek', opacity: 0.68, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    const d = `M ${x(2.55)} 67.0 C ${x(2.8)} 70.2, ${xg(2.7)} 72.2, ${xg(3.1)} 73.6 C ${xg(4.2)} 75.2, ${xg(3.7)} 78.2, ${xg(1.4)} 78.4 L ${xg(-1.4)} 78.4 C ${xg(-3.7)} 78.2, ${xg(-4.2)} 75.2, ${xg(-3.0)} 73.6 C ${xg(-2.7)} 72.2, ${x(-2.7)} 70.0, ${x(-2.45)} 67.0`;
    return [
      { kind: 'circle', cx: ex, cy: 67.8, r: 2.65, fill: 'primary', stroke: 'none' },
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 1.92, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xg(-2.2)} 75.2 C ${xg(-0.7)} 75.8, ${xg(0.5)} 75.6, ${xg(1.1)} 74.7 M ${xg(0.2)} 77.6 L ${xg(0.3)} 76.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.15,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'clap') {
    const d = `M ${x(2.55)} 67.0 C ${x(2.8)} 70.2, ${xg(2.8)} 72.4, ${xg(3.1)} 74.2 C ${xg(3.6)} 76.8, ${xg(1.6)} 78.2, ${xg(-0.4)} 78.2 C ${xg(-2.6)} 78.2, ${xg(-3.8)} 76.6, ${xg(-3.2)} 74.0 C ${xg(-2.8)} 72.2, ${x(-2.7)} 70.0, ${x(-2.45)} 67.0`;
    return [
      { kind: 'circle', cx: ex, cy: 67.8, r: 2.65, fill: 'primary', stroke: 'none' },
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 1.9, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: xg(-0.2), cy: 75.6, rx: 1.45, ry: 0.95, fill: 'cheek', opacity: 0.68, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    const d = `M ${x(2.55)} 67.0 C ${x(2.8)} 70.2, ${xg(2.7)} 72.2, ${xg(3.0)} 73.6 C ${xg(4.3)} 75.8, ${xg(2.8)} 78.4, ${xg(0.2)} 78.4 C ${xg(-2.6)} 78.4, ${xg(-4.2)} 75.8, ${xg(-3.0)} 73.6 C ${xg(-2.7)} 72.0, ${x(-2.7)} 70.0, ${x(-2.45)} 67.0`;
    return [
      { kind: 'circle', cx: ex, cy: 67.8, r: 2.65, fill: 'primary', stroke: 'none' },
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 1.9, lineCap: 'round', lineJoin: 'round' },
    ];
  }

  if (gesture === 'point') {
    const d = `M ${x(2.55)} 67.0 C ${x(2.8)} 70.2, ${xg(2.7)} 72.0, ${xg(2.8)} 73.4 C ${xg(3.8)} 75.0, ${xg(3.2)} 76.8, ${xg(1.4)} 77.0 L ${xg(1.3)} 80.4 C ${xg(1.1)} 81.8, ${xg(-0.5)} 81.8, ${xg(-0.7)} 80.4 L ${xg(-1.0)} 77.2 C ${xg(-2.8)} 77.2, ${xg(-3.8)} 75.2, ${xg(-2.8)} 73.4 C ${xg(-2.6)} 71.8, ${x(-2.7)} 70.0, ${x(-2.45)} 67.0`;
    return [
      { kind: 'circle', cx: ex, cy: 67.8, r: 2.65, fill: 'primary', stroke: 'none' },
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 1.9, lineCap: 'round', lineJoin: 'round' },
    ];
  }

  // 'guard'
  const d = `M ${x(2.55)} 67.0 C ${x(2.8)} 70.2, ${xg(2.9)} 72.2, ${xg(3.3)} 73.6 L ${xg(3.2)} 77.2 C ${xg(2.6)} 79.0, ${xg(-3.2)} 79.0, ${xg(-3.5)} 77.2 L ${xg(-3.1)} 73.6 C ${xg(-2.8)} 72.0, ${x(-2.7)} 70.0, ${x(-2.45)} 67.0`;
  return [
    { kind: 'circle', cx: ex, cy: 67.8, r: 2.65, fill: 'primary', stroke: 'none' },
    { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
    { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 1.92, lineCap: 'round', lineJoin: 'round' },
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

/* -------------------------------------------------------------------------- */
/* 6C. CRISP PASTEL FLARED SALAMANDER FEET (ZERO DARK SLIPPER SMUDGE!)        */
/* -------------------------------------------------------------------------- */

const LEG_BACK_INK = cubicRibbonPath(
  [
    [34.6, 83.6, 35.6, 86.2, 36.4, 88.8, 36.2, 90.0],
    [36.2, 90.0, 35.4, 91.2, 36.8, 91.7, 39.8, 91.7],
    [39.8, 91.7, 42.4, 91.7, 43.3, 90.8, 43.3, 89.2],
    [43.3, 89.2, 43.3, 87.8, 43.2, 86.8, 43.0, 86.2],
  ],
  (u) => {
    if (u < 0.14) return 1.35 + (u / 0.14) * 0.5;
    if (u > 0.84) return 1.65 - ((u - 0.84) / 0.16) * 0.85;
    return 1.85;
  },
  { samplesPerSeg: 10, startCap: 0.4, endCap: 0.3 }
);

const LEG_FRONT_INK = cubicRibbonPath(
  [
    [65.4, 83.6, 64.4, 86.2, 63.6, 88.8, 63.8, 90.0],
    [63.8, 90.0, 64.6, 91.2, 63.2, 91.7, 60.2, 91.7],
    [60.2, 91.7, 57.6, 91.7, 56.7, 90.8, 56.7, 89.2],
    [56.7, 89.2, 56.7, 87.8, 56.8, 86.8, 57.0, 86.2],
  ],
  (u) => {
    if (u < 0.14) return 1.35 + (u / 0.14) * 0.5;
    if (u > 0.84) return 1.65 - ((u - 0.84) / 0.16) * 0.85;
    return 1.85;
  },
  { samplesPerSeg: 10, startCap: 0.4, endCap: 0.3 }
);

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 34.4 81.8 C 37.2 80.2, 41.6 81.0, 43.2 84.4 L 43.3 89.4 C 43.3 90.9, 42.2 91.7, 39.8 91.7 C 36.8 91.7, 35.4 91.1, 36.2 89.8 L 34.6 83.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  { kind: 'path', d: LEG_BACK_INK, fill: 'stroke', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 37.5 91.1 L 37.9 90.1',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.05,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 65.6 81.8 C 62.8 80.2, 58.4 81.0, 56.8 84.4 L 56.7 89.4 C 56.7 90.9, 57.8 91.7, 60.2 91.7 C 63.2 91.7, 64.6 91.1, 63.8 89.8 L 65.4 83.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  { kind: 'path', d: LEG_FRONT_INK, fill: 'stroke', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 62.5 91.1 L 62.1 90.1',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.05,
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
    earSwayDeg: 6.5,
    idleTiltDeg: 1.5,
  },
  personality: {
    tempoScale: 1.02,
    squashElasticity: 1.24,
    secondaryStiffness: 0.72,
    secondaryDamping: 0.8,
    idleQuirk: 'axolotl_gill_float',
    defaultAdditiveTilt: -0.5,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 26, y: 39 },
    earFront: { x: 74, y: 39 },
    armBack: { x: 35.4, y: 62.6 },
    forearmBack: { x: 36.8, y: 67.8 },
    armFront: { x: 64.6, y: 62.6 },
    forearmFront: { x: 63.2, y: 67.8 },
    legBack: { x: 39.8, y: 85.8 },
    legFront: { x: 60.2, y: 85.8 },
    tail: { x: 67, y: 78 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.24 },
  parts: {
    head: HEAD,
    headBack: HEAD_BACK,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    earFrondsBack: EAR_FRONDS_BACK,
    earFrondsFront: EAR_FRONDS_FRONT,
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
