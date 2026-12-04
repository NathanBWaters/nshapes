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
  secondaryLit: '#FFA8AA',    // Fresh sunlit coral gill feather highlight (Omni/Ref #08 luminous warmth!)
  secondary: '#F2868D',       // Lush botanical coral-salmon gill & tail fin
  secondaryShadow: '#DA6D78', // Warm deep rose-coral gill shade
  accent: '#FFF9FA',          // Juicy glossy cream crown highlight pill
  marking: '#FFEBF0',         // Creamy blush-ivory central gill rachis highlight (matches pose0_nb21!)
  cheek: '#ED968C',           // Warm peach-rose oval cheek blush
  iris: MOCHI_INK,
  lidFill: '#FCD4DC',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const ROSE_SHADOW = '#E39EB0';
const GILL_INK = '#371E23'; // Deep plum-espresso gill outline harmonizing crisply with body ink!
const GILL_VEIN_INK = '#9A5462'; // Crisp delicate rose-plum inner gill stalk ink (matches pose0_nb21!)

const GILL_GRADIENT_LEFT = {
  lit: '#FFA8AA',
  base: '#F2868D',
  shadow: '#DA6D78',
  x1: '0.1',
  y1: '0.1',
  x2: '0.92',
  y2: '0.92',
  stops: [
    { offset: 0, color: '#FFA8AA' },
    { offset: 0.52, color: '#F2868D' },
    { offset: 1, color: '#DA6D78' },
  ],
} as const;

const GILL_GRADIENT_RIGHT = {
  lit: '#FFA8AA',
  base: '#F2868D',
  shadow: '#DA6D78',
  x1: '0.9',
  y1: '0.1',
  x2: '0.08',
  y2: '0.92',
  stops: [
    { offset: 0, color: '#FFA8AA' },
    { offset: 0.52, color: '#F2868D' },
    { offset: 1, color: '#DA6D78' },
  ],
} as const;

// Clean storybook shading gradients removed in favor of crisp Ref #08 flat-cel shadows!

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

// Plump, taller, friendlier Ref #08 mochi-squircle head (y=18.6..57.6, +6.5% taller plush dome!)
const HEAD_FILL_PATH =
  'M 38.2 56.8 C 28.0 54.6, 22.8 47.6, 22.8 39.0 C 22.8 27.2, 34.2 18.6, 50 18.6 C 65.8 18.6, 77.2 27.2, 77.2 39.0 C 77.2 47.6, 72.0 54.6, 61.8 56.8 C 57.5 57.8, 42.5 57.8, 38.2 56.8 Z';

const HEAD_CONTOUR_SEGS: readonly CubicSeg[] = [
  [38.4, 56.8, 28.0, 54.6, 22.8, 47.6, 22.8, 39.0],
  [22.8, 39.0, 22.8, 27.2, 34.2, 18.6, 50.0, 18.6],
  [50.0, 18.6, 65.8, 18.6, 77.2, 27.2, 77.2, 39.0],
  [77.2, 39.0, 77.2, 47.6, 72.0, 54.6, 61.6, 56.8],
];

const HEAD_INK_RIBBON = cubicRibbonPath(
  HEAD_CONTOUR_SEGS,
  (u) => {
    if (u < 0.09) return 1.55 + (u / 0.09) * 0.87;
    if (u > 0.91) return 1.55 + ((1 - u) / 0.09) * 0.87;
    const crownDip = Math.exp(-Math.pow((u - 0.5) / 0.22, 2)) * 0.44;
    const rightWeight = u > 0.62 ? 0.14 : 0;
    return 2.42 - crownDip + rightWeight;
  },
  { samplesPerSeg: 18, startCap: 0.45, endCap: 0.45 }
);

// Delicate continuous storybook chin contour separating head from torso even at 82° profile when front shadow fades!
const HEAD_CHIN_RIBBON = cubicRibbonPath(
  [[38.4, 56.8, 43.8, 58.0, 56.2, 58.0, 61.6, 56.8]],
  (u) => 1.55 + Math.sin(u * Math.PI) * 0.28,
  { samplesPerSeg: 16, startCap: 0.5, endCap: 0.5 }
);

const HEAD: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: HEAD_FILL_PATH,
    fill: 'primary',
    stroke: 'none',
  },
  // Subtle soft pastel forehead highlight sheen + tiny storybook companion dot (matches Nano Banana / Omni Pose0!)
  {
    kind: 'ellipse',
    cx: 38.5,
    cy: 25.4,
    rx: 4.8,
    ry: 2.1,
    fill: '#FFF8FA',
    opacity: 0.62,
    transform: 'rotate(-16 38.5 25.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 45.2,
    cy: 23.5,
    rx: 1.5,
    ry: 0.95,
    fill: '#FFF8FA',
    opacity: 0.54,
    transform: 'rotate(-8 45.2 23.5)',
    skipInSilhouette: true,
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
  {
    kind: 'path',
    d: HEAD_CHIN_RIBBON,
    fill: 'stroke',
    stroke: 'none',
  },
];

const HEAD_BACK_INK_RIBBON = cubicRibbonPath(
  [
    [38.4, 56.8, 28.0, 54.6, 22.8, 47.6, 22.8, 39.0],
    [22.8, 39.0, 22.8, 27.2, 34.2, 18.6, 50.0, 18.6],
    [50.0, 18.6, 65.8, 18.6, 77.2, 27.2, 77.2, 39.0],
    [77.2, 39.0, 77.2, 47.6, 72.0, 54.6, 61.6, 56.8],
  ],
  (u) => {
    if (u < 0.09) return 1.55 + (u / 0.09) * 0.87;
    if (u > 0.91) return 1.55 + ((1 - u) / 0.09) * 0.87;
    const crownDip = Math.exp(-Math.pow((u - 0.5) / 0.22, 2)) * 0.44;
    return 2.4 - crownDip;
  },
  { samplesPerSeg: 18, startCap: 0.45, endCap: 0.45 }
);

const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: HEAD_FILL_PATH,
    fill: 'primary',
    stroke: 'none',
  },
  // Matching top-left studio light highlight sheen across rear dome -> 100% continuous lighting across 360° spin (ZERO highlight pop!)
  {
    kind: 'ellipse',
    cx: 38.5,
    cy: 25.4,
    rx: 4.8,
    ry: 2.1,
    fill: '#FFF6F8',
    opacity: 0.52,
    transform: 'rotate(-16 38.5 25.4)',
    skipInSilhouette: true,
  },
  // Soft warm lower rear-head contour bounce shadow hugging bottom nape
  {
    kind: 'path',
    d: 'M 32.6 53.8 C 41.6 58.0, 62.6 57.8, 71.8 50.4 C 75.4 47.2, 76.6 43.0, 76.4 39.4 C 74.8 47.4, 64.6 54.8, 50.2 55.6 C 42.4 56.0, 36.8 55.2, 32.6 53.8 Z',
    fill: ROSE_SHADOW,
    opacity: 0.28,
    skipInSilhouette: true,
  },
  // Clean closed back-of-head silhouette + delicate nape contour matching front jawline (ZERO open neck notches!)
  {
    kind: 'path',
    d: HEAD_BACK_INK_RIBBON,
    fill: 'stroke',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: HEAD_CHIN_RIBBON,
    fill: 'stroke',
    stroke: 'none',
  },
];

// Faithful matte-plush Ref #08 crown (no glossy vinyl oval — pure soft pastel storybook finish!)
const MARKINGS: readonly RigShapeSpec[] = [];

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

// Relaxed ~36° Ref #08 botanical fan angle on top gill frond (soft wide fan, zero rabbit-ear steepness!)
const TOP_FROND_LEFT_FILL =
  'M 29.0 32.0 C 26.8 27.6, 23.0 23.4, 18.8 20.2 C 17.8 18.2, 15.2 17.4, 14.0 18.6 C 12.0 15.8, 8.2 14.2, 6.8 16.0 C 5.4 17.8, 7.6 21.6, 11.0 24.0 C 9.4 25.0, 9.6 27.4, 12.4 28.8 C 12.6 30.8, 15.2 32.4, 18.4 31.8 C 19.0 33.8, 22.4 34.6, 25.6 33.8 C 27.2 34.0, 28.8 33.6, 29.0 32.6 Z';

const TOP_FROND_LEFT_STALK =
  'M 28.6 32.4 C 22.8 28.6, 17.0 24.2, 9.6 18.6 C 16.4 25.2, 22.2 29.8, 27.6 33.2 Z';

const TOP_FROND_LEFT_SHADE =
  'M 12.6 29.2 C 16.4 31.8, 21.6 33.4, 28.0 32.8 C 24.4 34.4, 19.6 34.0, 17.4 31.8 C 14.6 31.8, 12.8 30.8, 12.6 29.2 Z';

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
      strokeWidth: 1.48,
      lineJoin: 'round',
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: sh,
      fill: '#C76572',
      opacity: 0.28,
      skipInSilhouette: true,
    },
    {
      kind: 'path',
      d: st,
      fill: 'marking',
      stroke: GILL_VEIN_INK,
      strokeWidth: 0.68,
      opacity: 0.88,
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
/* 5. TAIL (Lush Upward-Curving Scalloped Coral-Finned Axolotl Tail!)         */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Lush sweeping scalloped coral outer tail fin (rooted into right hip x=61..88.8, y=68.0..89.4 -> matches Pose0/Omni with wide air under right waves & organic 360° rump orbit!)
  // Fill is closed; ink outline is OPEN at the hip root so zero dark vertical chop line ever shows from front OR back!
  {
    kind: 'path',
    d: 'M 61.8 79.0 C 66.8 77.8, 70.8 75.4, 73.6 73.2 C 75.4 70.6, 79.0 69.8, 81.2 71.0 C 83.2 68.4, 87.6 68.0, 88.8 70.4 C 89.6 72.6, 87.8 75.4, 86.0 76.8 C 87.8 79.0, 87.0 82.4, 83.8 83.8 C 84.2 86.2, 81.4 88.6, 77.6 88.8 C 75.6 90.2, 71.4 90.4, 67.8 89.0 C 65.4 89.4, 62.6 88.4, 61.2 86.2 C 59.8 83.6, 60.0 80.4, 61.8 79.0 Z',
    gradient: GILL_GRADIENT_RIGHT,
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 62.4 78.8 C 67.0 77.6, 70.8 75.4, 73.6 73.2 C 75.4 70.6, 79.0 69.8, 81.2 71.0 C 83.2 68.4, 87.6 68.0, 88.8 70.4 C 89.6 72.6, 87.8 75.4, 86.0 76.8 C 87.8 79.0, 87.0 82.4, 83.8 83.8 C 84.2 86.2, 81.4 88.6, 77.6 88.8 C 75.6 90.2, 71.4 90.4, 67.8 89.0 C 65.4 89.4, 62.6 88.4, 61.8 86.4',
    fill: 'none',
    stroke: GILL_INK,
    strokeWidth: 1.92,
    lineJoin: 'round',
    lineCap: 'round',
  },
  // Plump sakura-pink inner tapered tail body blending 100% seamlessly into rump skin at x=60 (ZERO pink/coral root seam on back view!)
  {
    kind: 'path',
    d: 'M 60.2 79.6 C 68.4 79.2, 76.8 76.2, 83.8 72.4 C 83.2 77.8, 78.0 84.2, 69.6 86.6 C 65.4 87.6, 61.2 87.2, 60.0 85.4 C 59.2 83.4, 59.4 81.0, 60.2 79.6 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 63.4 80.0 C 69.8 79.2, 77.0 76.2, 83.8 72.4 C 83.2 77.8, 78.0 84.2, 69.6 86.6 C 66.8 87.2, 64.0 87.0, 62.6 86.0',
    fill: 'none',
    stroke: GILL_VEIN_INK,
    strokeWidth: 1.05,
    opacity: 0.82,
    lineJoin: 'round',
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Creamy pale-blush inner tail sheen echoing the soft feathered gill stalks
  {
    kind: 'path',
    d: 'M 66.0 82.2 C 71.8 81.0, 77.4 78.0, 81.6 74.2 C 79.8 78.8, 74.4 83.2, 67.8 84.6 Z',
    fill: '#FFF0F3',
    opacity: 0.72,
    skipInSilhouette: true,
  },
  // Soft warm rose underside tuck shadow grounding tail smoothly behind right hip
  {
    kind: 'path',
    d: 'M 62.0 85.2 C 67.4 87.0, 74.2 86.0, 79.8 81.6 C 75.2 86.4, 68.2 88.2, 61.8 86.4 Z',
    fill: '#DC92A6',
    opacity: 0.34,
    skipInSilhouette: true,
  },
];

// Single full-volume gently curved scalloped coral-finned rear salamander tail (`y=66..85`, rooted seamlessly inside sacrum `(50, 82)`):
// Sweeps continuously `-58°` (LEFT) -> soft trailing S-curve at `0°` -> `+58°` (RIGHT) via SkeletalRigRenderer
// with delicate rose inner blending (ZERO harsh dark inner slit, ZERO flip, ZERO overhang!).
const TAIL_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 45.4 83.4 C 42.6 81.8, 42.4 78.4, 44.6 76.2 C 43.8 73.6, 45.8 70.2, 49.0 69.0 C 49.8 66.4, 53.6 64.4, 56.4 65.2 C 58.6 66.6, 59.6 69.8, 57.8 72.4 C 60.0 74.4, 59.4 78.0, 56.8 79.8 C 57.6 82.0, 56.4 84.2, 53.8 85.0 C 51.4 86.0, 47.2 85.4, 45.4 83.4 Z',
    gradient: GILL_GRADIENT_RIGHT,
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 45.4 83.4 C 42.6 81.8, 42.4 78.4, 44.6 76.2 C 43.8 73.6, 45.8 70.2, 49.0 69.0 C 49.8 66.4, 53.6 64.4, 56.4 65.2 C 58.6 66.6, 59.6 69.8, 57.8 72.4 C 60.0 74.4, 59.4 78.0, 56.8 79.8 C 57.6 82.0, 56.4 84.2, 53.8 85.0',
    fill: 'none',
    stroke: GILL_INK,
    strokeWidth: 1.9,
    lineJoin: 'round',
    lineCap: 'round',
  },
  // Plump sakura-pink inner tail core melting invisibly into pink rump with delicate rose seam (ZERO dark double-lip!)
  {
    kind: 'path',
    d: 'M 45.8 84.2 C 46.2 79.4, 49.8 72.4, 55.2 67.6 C 56.6 73.2, 56.0 80.0, 53.8 84.6 C 51.6 85.8, 47.6 85.6, 45.8 84.2 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 47.2 81.8 C 47.8 77.6, 50.8 72.0, 55.2 67.6 C 56.0 72.8, 55.4 78.6, 53.4 82.4',
    fill: 'none',
    stroke: GILL_VEIN_INK,
    strokeWidth: 1.0,
    opacity: 0.78,
    lineJoin: 'round',
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 49.0 80.2 C 49.8 76.4, 52.0 72.2, 54.4 69.6 C 54.4 72.8, 53.8 77.0, 52.2 80.6 C 51.2 81.6, 49.6 81.4, 49.0 80.2 Z',
    fill: '#FFF0F3',
    opacity: 0.7,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. PLUSH REF #08 PEAR TORSO, SOFT CONVEX CROTCH & RICH ROSE CHIN CRESCENT  */
/* ========================================================================== */

// Tangent-matched Ref #08 slender pear S-curve flowing unbroken all the way into the outer ankle contour!
const TORSO_LEFT_RIBBON = cubicRibbonPath(
  [[38.4, 56.2, 28.4, 64.6, 27.2, 78.0, 35.6, 86.4]],
  taperedWidth(1.35, 2.45, 2.0, 0.22),
  { samplesPerSeg: 18, startCap: 0.38, endCap: 0.55 }
);

const TORSO_RIGHT_RIBBON = cubicRibbonPath(
  [[61.6, 56.2, 71.6, 64.6, 72.8, 78.0, 64.4, 86.4]],
  taperedWidth(1.35, 2.52, 2.0, 0.22),
  { samplesPerSeg: 18, startCap: 0.38, endCap: 0.55 }
);

// Soft Ref #08 convex belly-bottom curve filleting seamlessly into both inner thighs (ZERO crotch break!)
const TORSO_BOTTOM_RIBBON = cubicRibbonPath(
  [[40.6, 85.8, 45.4, 87.5, 54.6, 87.5, 59.4, 85.8]],
  taperedWidth(1.15, 1.92, 1.15, 0.22),
  { samplesPerSeg: 16, startCap: 0.5, endCap: 0.5 }
);

const TORSO_BASE: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    // Faithful Ref #08 fuller plush pear torso (`x=26.6..73.4, y=54.6..90.2`, generous Ref #08 pear proportions!)
    d: 'M 38.4 54.6 C 27.8 63.2, 26.4 78.0, 33.0 87.0 C 37.6 89.8, 43.8 90.2, 50 90.2 C 56.2 90.2, 62.4 89.8, 67.0 87.0 C 73.6 78.0, 72.2 63.2, 61.6 54.6 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Clean Ref #08 soft storybook belly highlight strictly ABOVE hip roots (`bottom = 78.4` -> ZERO rectangular hip seam!)
  {
    kind: 'ellipse',
    cx: 48.2,
    cy: 70.6,
    rx: 11.8,
    ry: 7.8,
    fill: '#FFE8ED',
    opacity: 0.36,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Rich Ref #08 rose-mauve crescent chin/neck cast shadow locked inside bodyFill (NEVER translates outside torso border on yaw turns!)
  {
    kind: 'path',
    d: 'M 38.6 56.4 C 43.6 58.4, 56.4 58.4, 61.4 56.4 C 60.0 60.8, 55.6 62.6, 50.0 62.6 C 44.4 62.6, 40.0 60.8, 38.6 56.4 Z',
    fill: '#D88B9E',
    opacity: 0.46,
    skipInSilhouette: true,
  },
  // Soft warm sakura-rose perimeter rim-shading strictly INSIDE bodyFill (never shifts with yaw over flank outline ink!)
  {
    kind: 'path',
    d: 'M 35.0 61.6 C 30.8 67.2, 30.2 73.6, 32.2 78.0 C 33.2 73.4, 33.2 67.6, 35.0 61.6 Z',
    fill: '#DC92A6',
    opacity: 0.28,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 64.8 61.4 C 69.2 66.8, 69.8 73.4, 67.8 77.6 C 66.8 73.2, 66.8 67.6, 64.8 61.4 Z',
    fill: '#DC92A6',
    opacity: 0.32,
    skipInSilhouette: true,
  },
  // Soft inner-crotch lower belly crescent strictly frontOnly (ZERO front belly pouch line on 180° back view!)
  {
    kind: 'path',
    d: 'M 43.6 84.8 C 46.8 86.2, 53.2 86.2, 56.4 84.8 C 53.6 87.0, 46.4 87.0, 43.6 84.8 Z',
    fill: '#DC92A6',
    opacity: 0.28,
    skipInSilhouette: true,
    frontOnly: true,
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
/* 6C. CRISP PASTEL FLARED SALAMANDER FEET (REF #08 OUTWARD TOE FLARE!)       */
/* -------------------------------------------------------------------------- */

const LEG_BACK_INK = cubicRibbonPath(
  [
    [33.8, 79.4, 34.4, 84.0, 34.8, 88.2, 34.0, 90.0],
    [34.0, 90.0, 33.0, 91.2, 35.0, 91.7, 38.6, 91.7],
    [38.6, 91.7, 41.6, 91.7, 42.6, 90.4, 42.8, 88.4],
    [42.8, 88.4, 42.9, 86.2, 42.6, 84.4, 42.2, 82.8],
  ],
  (u) => {
    if (u < 0.12) return 1.82;
    if (u > 0.86) return 1.72 - ((u - 0.86) / 0.14) * 0.45;
    return 1.86;
  },
  { samplesPerSeg: 10, startCap: 0.5, endCap: 0.45 }
);

const LEG_FRONT_INK = cubicRibbonPath(
  [
    [66.2, 79.4, 65.6, 84.0, 65.2, 88.2, 66.0, 90.0],
    [66.0, 90.0, 67.0, 91.2, 65.0, 91.7, 61.4, 91.7],
    [61.4, 91.7, 58.4, 91.7, 57.4, 90.4, 57.2, 88.4],
    [57.2, 88.4, 57.1, 86.2, 57.4, 84.4, 57.8, 82.8],
  ],
  (u) => {
    if (u < 0.12) return 1.82;
    if (u > 0.86) return 1.72 - ((u - 0.86) / 0.14) * 0.45;
    return 1.86;
  },
  { samplesPerSeg: 10, startCap: 0.5, endCap: 0.45 }
);

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    // Extended pelvis root (`y=77.0`, nested >=5u inside torso!) so Pass-1/Pass-2 hip seam NEVER severs on high kicks!
    d: 'M 35.8 78.0 C 37.2 76.2, 41.8 76.4, 43.2 78.8 C 43.0 83.2, 41.4 89.6, 39.2 93.4 C 38.2 94.2, 34.8 94.2, 33.2 93.2 C 32.2 92.4, 32.6 90.6, 33.6 88.2 C 34.6 84.8, 35.2 80.8, 35.8 78.0 Z',
    fill: 'primary',
    stroke: 'none',
  },
  { kind: 'path', d: LEG_BACK_INK, fill: 'stroke', stroke: 'none' },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    // Extended pelvis root (`y=77.0`, nested >=5u inside torso!) so Pass-1/Pass-2 hip seam NEVER severs on high kicks!
    d: 'M 64.2 78.0 C 62.8 76.2, 58.2 76.4, 56.8 78.8 C 57.0 83.2, 58.6 89.6, 60.8 93.4 C 61.8 94.2, 65.2 94.2, 66.8 93.2 C 67.8 92.4, 67.4 90.6, 66.4 88.2 C 65.4 84.8, 64.8 80.8, 64.2 78.0 Z',
    fill: 'primary',
    stroke: 'none',
  },
  { kind: 'path', d: LEG_FRONT_INK, fill: 'stroke', stroke: 'none' },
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
    breathIntensity: 0.03,
    tailCycleMs: 2100,
    tailWagDeg: 11,
    earSwayDeg: 6.5,
    idleTiltDeg: 2.2,
  },
  personality: {
    tempoScale: 1.02,
    squashElasticity: 1.22,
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
    legBack: { x: 38.8, y: 82.0 },
    legFront: { x: 61.2, y: 82.0 },
    tail: { x: 64.0, y: 80.5 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.24 },
  liveArm: {
    // Authentic Ref #08 outer-shoulder placement (`12.2`, comfortably inside `15.5` flank -> ZERO wrist/torso-border slice!)
    shoulderDx: 12.2,
    shoulderY: 63.2,
    upperLen: 8.2,
    foreLen: 8.2,
    restUpperDeg: 10,
    restForeDeg: -72,
    shoulderRadius: 2.85,
    elbowRadius: 2.55,
    wristRadius: 2.15,
    tipStyle: 'salamander_3toe',
    fill: 'primary',
    strokeWidth: 1.85,
    restPawOpen: 0.44,
    baseOpenDeg: 90,
    maxLiftDeg: 100,
  },
  parts: {
    head: HEAD,
    headBack: HEAD_BACK,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    earFrondsBack: EAR_FRONDS_BACK,
    earFrondsFront: EAR_FRONDS_FRONT,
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
