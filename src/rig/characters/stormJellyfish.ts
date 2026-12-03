import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type {
  CharacterAppearanceDef,
  PawGestureId,
  RigCharacterId,
  RigCharacterName,
  RigShapeSpec,
} from '../types';

/**
 * Storm Jellyfish — Glowing Sky-Cyan & Periwinkle Mochi Stormcaller (Phase 4 Articulated Studio Rig)
 *
 * Sculpted to match NShapes' Mashimaro / mochi plush aesthetic (`v0.1.216+`):
 * - Translucent-feeling sky-cyan bell dome (`#6CC8F5`) with luminous ice-cyan inner glow
 *   (`#DDF7FF`), scalloped pastel periwinkle (`#7D8DF2`) bell-skirt rim framing the head/torso border,
 *   and subtle electric-gold (`#FFE066`) spark-freckles near cheeks!
 * - Floating scalloped periwinkle bell-frill side flares (`earBack`/`earFront`, `hat.earMode: 'behind'`)
 *   and a trailing glowing spark-ribbon (`tail`) giving an unmistakable floating jellyfish silhouette.
 * - Volumetric glowing bell `HEAD_BACK` with scalloped periwinkle rim for crisp 360° spins!
 * - Seamless 2-segment bouncy pastel ribbon-arms + all 6 Klei paw gestures (`wave`, `fist`, `clap`,
 *   `cheek`, `point`, `guard`) with `sockets.handR` glued directly to the right ribbon-mitten!
 * - Soft scalloped periwinkle frill legs standing neatly at `y = 90.5` (zero default clothes!).
 */

/* ========================================================================== */
/* 1. PALETTE & BIOLUMINESCENT JELLYFISH BELL GRADIENTS                       */
/* ========================================================================== */

const PALETTE = {
  lit: '#B3EAFF',             // Bright sunlit sky-ice bell highlight
  base: '#6CC8F5',            // Luminous sky-cyan translucent-feeling bell dome
  shadow: '#4BA2D6',          // Cool azure-cerulean cel bounce shadow
  secondaryLit: '#F3FDFF',    // Pure glowing pearl-cyan highlight
  secondary: '#DDF7FF',       // Luminous highlight & inner belly glow
  secondaryShadow: '#B5E3F8', // Soft pastel sky-ice shadow
  accent: '#FFE066',          // Electric-gold spark-freckles & glowing tips
  marking: '#7D8DF2',         // Scalloped pastel periwinkle bell-skirt rim & ribbons
  cheek: '#F09AA8',           // Warm soft rose-pink blush
  iris: MOCHI_INK,
  lidFill: '#6CC8F5',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CYAN_SHADOW = '#479BCE';
const GOLD_STROKE = '#9E7822';

const BELL_CORE_GLOW = {
  cx: '46%',
  cy: '36%',
  r: '56%',
  stops: [
    { offset: 0, color: '#F5FDFF', opacity: 0.72 },
    { offset: 0.54, color: '#DDF7FF', opacity: 0.34 },
    { offset: 1, color: '#6CC8F5', opacity: 0 },
  ],
} as const;

const BELLY_LUMINOUS_GLOW = {
  cx: '50%',
  cy: '45%',
  r: '58%',
  stops: [
    { offset: 0, color: '#F6FEFF', opacity: 0.92 },
    { offset: 0.58, color: '#DDF7FF', opacity: 0.55 },
    { offset: 1, color: '#8AD4F8', opacity: 0 },
  ],
} as const;

const PERI_RIM_GRADIENT = {
  lit: '#9DA9FA',
  base: '#7D8DF2',
  shadow: '#6271D8',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
} as const;

const RIBBON_GRADIENT = {
  lit: '#93D9FA',
  base: '#7D8DF2',
  shadow: '#6575DB',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#6CC8F5' },
    { offset: 0.48, color: '#82B0F6' },
    { offset: 1, color: '#7D8DF2' },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.0,
    eyeSpan: 22,        // Wide dreamy glowing gaze (left 39, right 61)
    templeX: 22.0,
    rightTempleX: 78.0,
    angle: 0,
    eyeRadius: 4.7,
  },
  hat: {
    x: 50,
    y: 21.2,
    bandWidth: 37,      // Hugs smooth sky-cyan bell dome cleanly
    angle: 0,
    earMode: 'behind',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 37,
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 48,          // Cozy luminous jelly-plush torso beneath scalloped bell skirt
    height: 31,
  },
  handR: {
    x: 76.6,
    y: 77.8,
    angle: 15,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.2,
    scale: 1.0,
    kind: 'axolotl_wave', // Serene glowing `~` jelly smile (zero nose!)
  },
};

/* ========================================================================== */
/* 3. TRANSLUCENT SKY-CYAN BELL DOME, SCALLOPED SKIRT & SPARK-FRECKLES        */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Wide smooth luminous sky-cyan jellyfish bell dome (x=20.2..79.8, y=20.8..57.8)
  {
    kind: 'path',
    d: 'M 50 20.8 C 66.8 20.8, 79.4 30.2, 79.8 43.2 C 80.0 50.8, 72.4 57.6, 50 57.6 C 27.6 57.6, 20.0 50.8, 20.2 43.2 C 20.6 30.2, 33.2 20.8, 50 20.8 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Soft translucent inner luminescence radiating inside the sky-cyan bell!
  {
    kind: 'ellipse',
    cx: 48.5,
    cy: 38.5,
    rx: 25.5,
    ry: 15.5,
    radialGradient: BELL_CORE_GLOW,
    skipInSilhouette: true,
  },
  // Soft azure cel-shadow crescent along lower-right bell curve
  {
    kind: 'path',
    d: 'M 34.0 54.0 C 44.0 57.6, 66.5 56.8, 74.8 50.0 C 78.2 46.8, 78.8 42.6, 78.5 39.0 C 76.6 47.4, 65.4 54.6, 50 55.2 C 42.2 55.4, 37.2 54.8, 34.0 54.0 Z',
    fill: CYAN_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Open outer hand-inked bell dome contour (bold 3.0u, curving gracefully into scalloped rim!)
  {
    kind: 'path',
    d: 'M 27.0 53.8 C 21.8 51.0, 20.0 47.4, 20.2 43.2 C 20.6 30.2, 33.2 20.8, 50 20.8 C 66.8 20.8, 79.4 30.2, 79.8 43.2 C 80.0 47.4, 78.2 51.0, 73.0 53.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Signature scalloped pastel periwinkle (#7D8DF2) bell-skirt rim hugging the head/torso border!
  {
    kind: 'path',
    d: 'M 21.8 50.8 C 21.0 55.4, 24.4 58.6, 28.8 57.4 C 31.8 60.6, 37.6 60.8, 41.2 58.2 C 45.4 61.2, 54.6 61.2, 58.8 58.2 C 62.4 60.8, 68.2 60.6, 71.2 57.4 C 75.6 58.6, 79.0 55.4, 78.2 50.8 C 72.2 54.6, 62.0 56.4, 50 56.4 C 38.0 56.4, 27.8 54.6, 21.8 50.8 Z',
    gradient: PERI_RIM_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.35,
    lineJoin: 'round',
  },
  // Luminous cyan inner glow ribbon threading along top edge of scalloped bell rim
  {
    kind: 'path',
    d: 'M 25.8 53.8 Q 37.8 57.6 50 57.6 Q 62.2 57.6 74.2 53.8',
    fill: 'none',
    stroke: 'secondary',
    strokeWidth: 1.5,
    opacity: 0.72,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

// Volumetric luminous sky-cyan bell dome back-of-head for real 360° spins (`|headYaw| > 0.92`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 20.8 C 66.8 20.8, 79.4 30.2, 79.8 43.2 C 80.0 50.8, 72.4 57.6, 50 57.6 C 27.6 57.6, 20.0 50.8, 20.2 43.2 C 20.6 30.2, 33.2 20.8, 50 20.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 38.0,
    rx: 22.0,
    ry: 13.5,
    radialGradient: BELL_CORE_GLOW,
    skipInSilhouette: true,
  },
  // Scalloped pastel periwinkle rear bell-skirt rim
  {
    kind: 'path',
    d: 'M 21.8 50.8 C 21.0 55.4, 24.4 58.6, 28.8 57.4 C 31.8 60.6, 37.6 60.8, 41.2 58.2 C 45.4 61.2, 54.6 61.2, 58.8 58.2 C 62.4 60.8, 68.2 60.6, 71.2 57.4 C 75.6 58.6, 79.0 55.4, 78.2 50.8 C 72.2 54.6, 62.0 56.4, 50 56.4 C 38.0 56.4, 27.8 54.6, 21.8 50.8 Z',
    gradient: PERI_RIM_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.35,
    lineJoin: 'round',
  },
  // Rear glossy crown pill + glowing spark dot
  {
    kind: 'ellipse',
    cx: 38.8,
    cy: 26.2,
    rx: 5.8,
    ry: 2.2,
    fill: 'secondary',
    opacity: 0.9,
    transform: 'rotate(-22 38.8 26.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'sparkle',
    cx: 50,
    cy: 36.5,
    r: 3.4,
    fill: 'accent',
    stroke: 'none',
    opacity: 0.76,
    skipInSilhouette: true,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Juicy luminous translucent bell-crown highlight pill + bubble dots (#DDF7FF)
  {
    kind: 'ellipse',
    cx: 38.6,
    cy: 26.2,
    rx: 5.8,
    ry: 2.2,
    fill: 'secondary',
    opacity: 0.94,
    transform: 'rotate(-22 38.6 26.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 46.2,
    cy: 23.8,
    r: 1.2,
    fill: 'secondary',
    opacity: 0.88,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 31.6,
    cy: 30.8,
    r: 1.35,
    fill: 'secondary',
    opacity: 0.74,
    skipInSilhouette: true,
  },
  // Subtle translucent periwinkle inner bell-rib arcs curving softly down from crown
  {
    kind: 'path',
    d: 'M 43.2 22.8 C 36.0 25.8, 30.2 33.4, 28.4 43.0 M 56.8 22.8 C 64.0 25.8, 69.8 33.4, 71.6 43.0',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 1.4,
    opacity: 0.34,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Cute subtle electric-gold (#FFE066) spark-freckles near cheeks!
  {
    kind: 'sparkle',
    cx: 26.2,
    cy: 43.8,
    r: 2.2,
    fill: 'accent',
    stroke: GOLD_STROKE,
    strokeWidth: 0.75,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 29.8,
    cy: 46.8,
    r: 1.05,
    fill: 'accent',
    stroke: GOLD_STROKE,
    strokeWidth: 0.65,
    skipInSilhouette: true,
  },
  {
    kind: 'sparkle',
    cx: 73.8,
    cy: 43.8,
    r: 2.2,
    fill: 'accent',
    stroke: GOLD_STROKE,
    strokeWidth: 0.75,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 70.2,
    cy: 46.8,
    r: 1.05,
    fill: 'accent',
    stroke: GOLD_STROKE,
    strokeWidth: 0.65,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. FLOATING SCALLOPED BELL-FLARE FRILLS (earBack / earFront)               */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Flowing scalloped pastel-periwinkle jellyfish umbrella-skirt flare + buoyant curly side ribbon!
  {
    kind: 'path',
    d: 'M 22.8 44.0 C 16.4 44.6, 11.4 48.2, 10.6 52.8 C 10.0 55.8, 12.6 58.2, 15.8 57.2 C 13.8 60.4, 15.6 63.8, 19.2 62.6 C 22.4 61.4, 24.4 57.6, 25.0 52.6 Z',
    gradient: PERI_RIM_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.3,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 19.6 48.8 C 16.2 49.6, 14.4 51.8, 15.0 54.0',
    fill: 'none',
    stroke: 'secondary',
    strokeWidth: 1.35,
    opacity: 0.82,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Mirrored flowing scalloped pastel-periwinkle jellyfish umbrella-skirt flare on right!
  {
    kind: 'path',
    d: 'M 77.2 44.0 C 83.6 44.6, 88.6 48.2, 89.4 52.8 C 90.0 55.8, 87.4 58.2, 84.2 57.2 C 86.2 60.4, 84.4 63.8, 80.8 62.6 C 77.6 61.4, 75.6 57.6, 75.0 52.6 Z',
    gradient: PERI_RIM_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.3,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 80.4 48.8 C 83.8 49.6, 85.6 51.8, 85.0 54.0',
    fill: 'none',
    stroke: 'secondary',
    strokeWidth: 1.35,
    opacity: 0.82,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Trailing Glowing Periwinkle & Gold Spark-Ribbon!)                 */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Silky undulating S-wave glowing pastel-periwinkle & cyan ribbon sweeping gracefully up-right!
  {
    kind: 'path',
    d: 'M 69.0 81.8 C 77.4 84.8, 84.8 81.2, 87.8 75.0 C 90.2 70.0, 88.2 65.4, 91.6 60.4 C 93.4 57.6, 94.6 54.4, 92.2 53.2 C 89.4 52.0, 86.2 56.2, 84.8 61.4 C 83.6 66.2, 81.4 70.6, 77.0 73.6 C 74.2 75.4, 71.2 75.8, 68.6 75.4 Z',
    gradient: RIBBON_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.35,
    lineJoin: 'round',
  },
  // Luminous cyan center-vein shimmer weaving along the S-ribbon
  {
    kind: 'path',
    d: 'M 73.2 78.4 C 79.8 76.6, 84.2 71.6, 86.6 65.0 C 88.0 61.2, 89.6 58.2, 91.2 55.8',
    fill: 'none',
    stroke: 'secondary',
    strokeWidth: 1.6,
    opacity: 0.88,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Electric-gold glowing 4-point spark accenting the floating ribbon wave!
  {
    kind: 'sparkle',
    cx: 91.6,
    cy: 55.6,
    r: 2.7,
    fill: 'accent',
    stroke: GOLD_STROKE,
    strokeWidth: 0.8,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 84.0,
    cy: 74.0,
    r: 1.25,
    fill: 'accent',
    opacity: 0.9,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. LUMINOUS JELLY TORSO, BOUNCY RIBBON-ARMS & SCALLOPED FRILL LEGS         */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Cozy plump 48u sky-cyan translucent mochi torso (x=26..74, y=55.5..87.2)
  {
    kind: 'path',
    d: 'M 34.4 55.5 C 27.6 62.0, 25.6 74.2, 29.8 82.4 C 33.6 86.8, 41.2 87.8, 50 87.8 C 58.8 87.8, 66.4 86.8, 70.2 82.4 C 74.4 74.2, 72.4 62.0, 65.6 55.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft cool-azure cel-shadow crescent along lower-right belly
  {
    kind: 'path',
    d: 'M 66.4 60.2 C 72.0 67.6, 71.6 78.6, 65.8 84.0 C 60.2 87.0, 45.2 87.4, 37.8 85.8 C 51.0 85.8, 62.4 81.8, 66.0 73.2 C 67.4 69.0, 67.2 64.2, 66.4 60.2 Z',
    fill: CYAN_SHADOW,
    opacity: 0.3,
    skipInSilhouette: true,
  },
  // Luminous inner belly glow oval (#DDF7FF — glowing bioluminescent heart!)
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72.8,
    rx: 14.8,
    ry: 12.2,
    fill: 'secondary',
    opacity: 0.88,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72.0,
    rx: 16.0,
    ry: 13.0,
    radialGradient: BELLY_LUMINOUS_GLOW,
    skipInSilhouette: true,
  },
  // Delicate pastel-periwinkle inner bell-drape arc under chin
  {
    kind: 'path',
    d: 'M 36.2 60.8 Q 50 65.4 63.8 60.8',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 1.5,
    opacity: 0.48,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Subtle glowing electric-gold core sparkle pip at center-upper chest
  {
    kind: 'sparkle',
    cx: 50,
    cy: 71.4,
    r: 2.3,
    fill: 'accent',
    opacity: 0.72,
    skipInSilhouette: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 6B. SEAMLESS 2-SEGMENT BOUNCY PASTEL RIBBON-ARMS + 6 KLEI PAW GESTURES     */
/* -------------------------------------------------------------------------- */

function buildJellyUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder S = (30, 63.5) / (70, 63.5) -> Elbow E = (24.2, 71.5) / (75.8, 71.5)
  const sx = 50 + side * 20;
  const ex = 50 + side * 25.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 63.5, r: 4.1, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.0)} 65.0 L ${xe(-3.3)} 71.5 A 3.6 3.6 0 0 ${side > 0 ? 0 : 1} ${xe(3.6)} 71.5 L ${x(3.8)} 62.6 Z`,
      gradient: RIBBON_GRADIENT,
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 71.5, r: 3.6, fill: 'marking', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.6)} 60.2 C ${x(4.6)} 62.8, ${xe(4.0)} 67.0, ${xe(3.6)} 71.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-2.6)} 66.2 C ${xe(-3.2)} 68.0, ${xe(-3.4)} 69.8, ${xe(-3.3)} 71.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.8,
      lineCap: 'round',
    },
    // Soft cyan shimmer along outer ribbon edge
    {
      kind: 'path',
      d: `M ${x(1.6)} 64.4 Q ${xe(1.2)} 67.8 ${xe(1.4)} 70.6`,
      fill: 'none',
      stroke: 'secondary',
      strokeWidth: 1.2,
      opacity: 0.72,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

function buildJellyForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (24.2, 71.5) / (75.8, 71.5) -> Bouncy pastel ribbon-mitten P = (23.4, 78.2) / (76.6, 78.2)
  const ex = 50 + side * 25.8;
  const px = 50 + side * 26.6;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 71.5, r: 3.55, fill: 'marking', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.5)} 71.4 C ${x(3.7)} 74.2, ${xp(3.6)} 76.6, ${xp(2.9)} 78.0 L ${xp(-2.9)} 78.0 C ${xp(-3.6)} 76.4, ${x(-3.5)} 74.0, ${x(-3.4)} 71.4 Z`,
      fill: 'marking',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(3.5)} 71.6 C ${x(3.7)} 74.2, ${xp(3.6)} 76.2, ${xp(3.1)} 77.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.35)} 71.8 C ${x(-3.5)} 74.2, ${xp(-3.5)} 76.0, ${xp(-3.1)} 77.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.8,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    return [
      ...wristBase,
      // Cheerful ruffled scalloped pastel ribbon fan + glowing electric-gold center spark!
      {
        kind: 'path',
        d: `M ${xp(-3.4)} 76.2 C ${xp(-5.4)} 78.0, ${xp(-4.2)} 81.6, ${xp(-1.8)} 80.8 C ${xp(-1.0)} 82.8, ${xp(1.6)} 82.8, ${xp(2.2)} 80.8 C ${xp(4.6)} 81.4, ${xp(5.6)} 78.2, ${xp(3.4)} 76.2 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.15,
        lineJoin: 'round',
      },
      { kind: 'sparkle', cx: px, cy: 78.8, r: 2.0, fill: 'accent', stroke: GOLD_STROKE, strokeWidth: 0.7, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      // Tightly balled periwinkle-and-cyan electric ribbon puff!
      {
        kind: 'path',
        d: `M ${xp(-3.8)} 76.2 C ${xp(-5.0)} 78.0, ${xp(-4.2)} 81.8, ${xp(-1.2)} 82.0 L ${xp(2.0)} 82.0 C ${xp(4.6)} 81.6, ${xp(5.0)} 78.2, ${xp(3.4)} 76.0 Z`,
        fill: 'marking',
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.4)} 78.4 Q ${xp(0.4)} 79.4 ${xp(2.4)} 78.2`,
        fill: 'none',
        stroke: 'secondary',
        strokeWidth: 1.4,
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
        cy: 78.6,
        rx: 4.3,
        ry: 2.9,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.15,
      },
      { kind: 'ellipse', cx: xp(-0.4), cy: 78.8, rx: 1.9, ry: 1.25, fill: 'accent', opacity: 0.85, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 76.2 C ${xp(-5.0)} 78.8, ${xp(-2.8)} 82.0, ${xp(0.4)} 81.8 C ${xp(3.6)} 81.6, ${xp(4.8)} 78.8, ${xp(3.4)} 76.2 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.15,
        lineJoin: 'round',
      },
    ];
  }

  if (gesture === 'point') {
    return [
      ...wristBase,
      // Graceful tapered pointing spark-ribbon tip (+4.2u silhouette clarity!)
      {
        kind: 'path',
        d: `M ${xp(-3.4)} 76.2 C ${xp(-4.2)} 78.4, ${xp(-2.6)} 81.0, ${xp(-1.0)} 81.8 L ${xp(0.0)} 85.8 C ${xp(0.6)} 87.0, ${xp(2.2)} 86.6, ${xp(2.2)} 84.8 L ${xp(2.4)} 80.6 C ${xp(4.2)} 79.4, ${xp(4.4)} 77.6, ${xp(3.2)} 76.0 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.15,
        lineJoin: 'round',
      },
      { kind: 'circle', cx: xp(1.0), cy: 84.2, r: 1.15, fill: 'accent', skipInSilhouette: true },
    ];
  }

  if (gesture === 'guard') {
    return [
      ...wristBase,
      // Curved ruffled ribbon barrier cuff
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 76.2 L ${xp(-4.4)} 80.6 C ${xp(-4.0)} 82.6, ${xp(3.2)} 82.6, ${xp(3.8)} 80.4 L ${xp(4.0)} 76.2 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.25,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.2)} 79.4 Q ${xp(0)} 80.4 ${xp(2.0)} 79.4`,
        fill: 'none',
        stroke: 'marking',
        strokeWidth: 1.4,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': bouncy soft ruffled pastel ribbon-mitten glowing cyan at the tip!
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.4)} 76.0 C ${xp(-4.4)} 79.0, ${xp(-2.4)} 81.6, ${xp(0.4)} 81.6 C ${xp(3.4)} 81.6, ${xp(4.6)} 78.8, ${xp(3.4)} 76.0 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.2)} 76.4 C ${xp(-4.2)} 79.0, ${xp(-2.4)} 81.6, ${xp(0.4)} 81.6 C ${xp(3.4)} 81.6, ${xp(4.6)} 78.8, ${xp(3.2)} 76.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.25,
      lineCap: 'round',
      lineJoin: 'round',
    },
    { kind: 'circle', cx: xp(0.4), cy: 79.0, r: 1.15, fill: 'accent', opacity: 0.9, skipInSilhouette: true },
  ];
}

const ARM_BACK = buildJellyUpperArm(-1);
const ARM_FRONT = buildJellyUpperArm(1);
const FOREARM_BACK = buildJellyForearm(-1, 'rest');
const FOREARM_FRONT = buildJellyForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildJellyForearm(-1, 'wave'),
  fist: buildJellyForearm(-1, 'fist'),
  clap: buildJellyForearm(-1, 'clap'),
  cheek: buildJellyForearm(-1, 'cheek'),
  point: buildJellyForearm(-1, 'point'),
  guard: buildJellyForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildJellyForearm(1, 'wave'),
  fist: buildJellyForearm(1, 'fist'),
  clap: buildJellyForearm(1, 'clap'),
  cheek: buildJellyForearm(1, 'cheek'),
  point: buildJellyForearm(1, 'point'),
  guard: buildJellyForearm(1, 'guard'),
};

// Soft scalloped periwinkle frill legs standing neatly grounded at y = 90.5..91.8!
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 32.6 83.2 C 30.8 86.4, 30.8 90.4, 34.0 91.6 C 35.8 92.2, 37.2 90.8, 38.0 89.8 C 39.0 91.8, 42.0 92.2, 43.8 90.6 C 45.4 89.0, 45.2 85.4, 44.0 83.2 Z',
    gradient: PERI_RIM_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineJoin: 'round',
  },
  // Luminous cyan inner ruffle sheen
  {
    kind: 'path',
    d: 'M 34.4 88.6 Q 37.8 86.8 41.8 88.4',
    fill: 'none',
    stroke: 'secondary',
    strokeWidth: 1.4,
    opacity: 0.85,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 35.0,
    cy: 89.2,
    r: 1.0,
    fill: 'accent',
    opacity: 0.85,
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 67.4 83.2 C 69.2 86.4, 69.2 90.4, 66.0 91.6 C 64.2 92.2, 62.8 90.8, 62.0 89.8 C 61.0 91.8, 58.0 92.2, 56.2 90.6 C 54.6 89.0, 54.8 85.4, 56.0 83.2 Z',
    gradient: PERI_RIM_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 65.6 88.6 Q 62.2 86.8 58.2 88.4',
    fill: 'none',
    stroke: 'secondary',
    strokeWidth: 1.4,
    opacity: 0.85,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 65.0,
    cy: 89.2,
    r: 1.0,
    fill: 'accent',
    opacity: 0.85,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const STORM_JELLYFISH_RIG: CharacterAppearanceDef = {
  id: 'storm_jellyfish' as RigCharacterId,
  name: 'Storm Jellyfish' as RigCharacterName,
  tagline: 'Glowing sky-cyan & periwinkle bell sprite with spark freckles and floating ribbons',
  icon: 'lorc/jellyfish',
  massClass: 'nimble',
  defaultEyeStyle: 'cozy_dots',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2500,
    breathIntensity: 0.04,
    tailCycleMs: 1650,
    tailWagDeg: 16,
    earSwayDeg: 10,
    idleTiltDeg: 2.2,
  },
  personality: {
    tempoScale: 1.08,
    squashElasticity: 1.3,
    secondaryStiffness: 0.74,
    secondaryDamping: 0.8,
    idleQuirk: 'axolotl_gill_float',
    defaultAdditiveTilt: -0.6,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 23, y: 47 },
    earFront: { x: 77, y: 47 },
    armBack: { x: 30, y: 63.5 },
    forearmBack: { x: 24.2, y: 71.5 },
    armFront: { x: 70, y: 63.5 },
    forearmFront: { x: 75.8, y: 71.5 },
    legBack: { x: 38.2, y: 86.5 },
    legFront: { x: 61.8, y: 86.5 },
    tail: { x: 70, y: 77 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.26 },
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
