import { MANNEQUIN, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type {
  CharacterAppearanceDef,
  PawGestureId,
  RigCharacterId,
  RigCharacterName,
  RigShapeSpec,
} from '../types';

/**
 * Mimic Octopus — Berry-Coral & Warm Cream Mochi Shell Trickster (Phase 4 Articulated Studio Rig)
 *
 * Sculpted to match NShapes' Mashimaro / mochi plush aesthetic (`v0.1.216+`):
 * - Plump berry-coral bulbous mochi mantle head (`#E06C88`), glossy cream crown pill,
 *   and organic dark-plum (`#6A3256`) wavy mimic cheek-spots cleanly flanking the eyes.
 * - Playful curled lateral mantle-flaps (`earBack`/`earFront`, `hat.earMode: 'behind'`)
 *   and a lively S-curled rear tentacle (`tail`) lined with pale cream (`#FCEAD9`) sucker dots.
 * - Volumetric berry-coral `HEAD_BACK` with plum mimic ocelli for crisp 360° spins!
 * - Seamless rounded-shoulder 2-segment sucker-dotted tentacle arms + all 6 Klei paw gestures
 *   (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`) with `sockets.handR` glued to the right curl!
 * - Cute twin-curled tentacle feet grounded neatly at `y = 90.5` (zero default clothes!).
 */

/* ========================================================================== */
/* 1. PALETTE & BERRY-CORAL STORYBOOK GRADIENTS                               */
/* ========================================================================== */

const PALETTE = {
  lit: '#F294AC',             // Warm sunlit berry-rose highlight
  base: '#E06C88',            // Plump berry-coral mochi octopus mantle & body
  shadow: '#BC4B69',          // Cozy raspberry-plum bounce shadow
  secondaryLit: '#FFF6ED',    // Warm milk-cream highlight
  secondary: '#FCEAD9',       // Pale cream under-belly & sucker dots
  secondaryShadow: '#E7CCB3', // Soft toasted-cream cel shadow
  accent: MOCHI_HIGHLIGHT,    // Glossy wet-mantle crown pill highlight
  marking: '#6A3256',         // Dark-plum wavy mimic cheek-spots & mantle rings
  cheek: '#F29A94',           // Warm soft peach-rose blush
  iris: MOCHI_INK,
  lidFill: '#E06C88',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const BERRY_SHADOW = '#B64665';
const CREAM_SHADOW = '#DFBF9F';
const SUCKER_STROKE = '#7C3E57';

const BELLY_GLOW = {
  cx: '50%',
  cy: '44%',
  r: '56%',
  stops: [
    { offset: 0, color: '#FFF8F0', opacity: 0.78 },
    { offset: 0.65, color: '#FCEAD9', opacity: 0.24 },
    { offset: 1, color: '#E4C3A6', opacity: 0 },
  ],
} as const;

const FLAP_GRADIENT_LEFT = {
  lit: '#EE8EA6',
  base: '#E06C88',
  shadow: '#C2506E',
  x1: '0.1',
  y1: '0.1',
  x2: '0.95',
  y2: '0.9',
} as const;

const FLAP_GRADIENT_RIGHT = {
  lit: '#EE8EA6',
  base: '#E06C88',
  shadow: '#C2506E',
  x1: '0.9',
  y1: '0.1',
  x2: '0.05',
  y2: '0.9',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.2,
    eyeSpan: 22.4,      // Wide sly card-shark gaze (left 38.8, right 61.2)
    templeX: 22.5,
    rightTempleX: 77.5,
    angle: 0,
    eyeRadius: 4.6,
  },
  hat: {
    x: 50,
    y: 21.0,
    bandWidth: 36,      // Sits flush atop bulbous mochi mantle crown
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
    width: 52,          // Plump berry-coral cephalopod pear torso
    height: 31,
  },
  handR: {
    x: 77.4,
    y: 77.8,
    angle: 14,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.4,
    scale: 1.0,
    kind: 'axolotl_wave', // Playful mischievous aquatic `~` smile (zero nose!)
  },
};

/* ========================================================================== */
/* 3. HEAD & MIMIC MARKINGS (Bulbous Mochi Mantle + Plum Wavy Cheek-Spots)    */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Smooth bulbous 56u berry-coral mochi octopus mantle dome (tall plush crown tapering softly to cheeks, x=22..78, y=20.2..58.2)
  {
    kind: 'path',
    d: 'M 50 20.2 C 66.8 20.2, 77.6 27.6, 78.2 39.2 C 78.6 50.0, 68.4 58.2, 50 58.2 C 31.6 58.2, 21.4 50.0, 21.8 39.2 C 22.4 27.6, 33.2 20.2, 50 20.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked mantle silhouette (bold 3.0u, breaking cleanly across throat x=35..65)
  {
    kind: 'path',
    d: 'M 34.8 56.0 C 26.2 53.0, 21.4 46.8, 21.8 39.2 C 22.4 27.6, 33.2 20.2, 50 20.2 C 66.8 20.2, 77.6 27.6, 78.2 39.2 C 78.6 46.8, 73.8 53.0, 65.2 56.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft raspberry-plum lower-right cheek cel-shadow crescent
  {
    kind: 'path',
    d: 'M 33.0 54.0 C 42.5 58.0, 64.5 57.4, 72.8 50.6 C 76.2 47.4, 77.2 42.6, 76.8 38.6 C 75.2 47.6, 64.6 55.2, 50 55.8 C 41.8 56.2, 36.4 55.4, 33.0 54.0 Z',
    fill: BERRY_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Whisper-soft chin crease bridging seamlessly into torso
  {
    kind: 'path',
    d: 'M 36.4 56.4 C 42.4 58.6, 57.6 58.6, 63.6 56.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.45,
    opacity: 0.54,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

// Volumetric berry-coral bulbous mantle back-of-head for real 360° spins (`|headYaw| > 0.92`)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 20.2 C 66.8 20.2, 77.6 27.6, 78.2 39.2 C 78.6 50.0, 68.4 58.2, 50 58.2 C 31.6 58.2, 21.4 50.0, 21.8 39.2 C 22.4 27.6, 33.2 20.2, 50 20.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Lower nape bounce shadow
  {
    kind: 'path',
    d: 'M 30.2 52.0 C 39.4 57.8, 60.6 57.8, 69.8 52.0 C 60.6 55.6, 39.4 55.6, 30.2 52.0 Z',
    fill: BERRY_SHADOW,
    opacity: 0.38,
    skipInSilhouette: true,
  },
  // Signature dark-plum mimic ocelli & wavy bands across rear mantle
  {
    kind: 'ellipse',
    cx: 50,
    cy: 34.5,
    rx: 6.2,
    ry: 4.1,
    fill: 'marking',
    opacity: 0.72,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 34.5,
    rx: 2.9,
    ry: 1.8,
    fill: 'secondary',
    opacity: 0.55,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 34.4,
    cy: 42.6,
    rx: 4.1,
    ry: 2.6,
    fill: 'marking',
    opacity: 0.68,
    transform: 'rotate(-18 34.4 42.6)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 65.6,
    cy: 42.6,
    rx: 4.1,
    ry: 2.6,
    fill: 'marking',
    opacity: 0.68,
    transform: 'rotate(18 65.6 42.6)',
    skipInSilhouette: true,
  },
  // Glossy crown highlight pill
  {
    kind: 'ellipse',
    cx: 39.8,
    cy: 25.0,
    rx: 5.0,
    ry: 2.0,
    fill: 'accent',
    opacity: 0.88,
    transform: 'rotate(-20 39.8 25.0)',
    skipInSilhouette: true,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Juicy glossy cream crown highlight pill + droplet (signature marine mochi gleam!)
  {
    kind: 'ellipse',
    cx: 39.4,
    cy: 25.0,
    rx: 5.2,
    ry: 2.0,
    fill: 'accent',
    opacity: 0.92,
    transform: 'rotate(-20 39.4 25.0)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 46.6,
    cy: 23.0,
    r: 1.05,
    fill: 'accent',
    opacity: 0.84,
    skipInSilhouette: true,
  },
  // Subtle cream lower-jaw sheen melting into cream belly below
  {
    kind: 'path',
    d: 'M 38.0 54.4 C 43.2 57.6, 56.8 57.6, 62.0 54.4 C 56.6 56.2, 43.4 56.2, 38.0 54.4 Z',
    fill: 'secondary',
    opacity: 0.55,
    skipInSilhouette: true,
  },
  // Dark-plum (#6A3256) wavy mimic cheek-spots & temple markings cleanly framing upper outer temples!
  {
    kind: 'path',
    d: 'M 24.4 31.8 C 27.6 30.2, 31.6 31.2, 32.2 33.2 C 32.6 34.8, 29.4 35.6, 26.8 34.8 C 25.0 34.2, 23.8 33.0, 24.4 31.8 Z',
    fill: 'marking',
    opacity: 0.76,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 29.8,
    cy: 27.4,
    rx: 2.1,
    ry: 1.25,
    fill: 'marking',
    opacity: 0.62,
    transform: 'rotate(-24 29.8 27.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 25.6,
    cy: 38.4,
    r: 1.5,
    fill: 'marking',
    opacity: 0.62,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 75.6 31.8 C 72.4 30.2, 68.4 31.2, 67.8 33.2 C 67.4 34.8, 70.6 35.6, 73.2 34.8 C 75.0 34.2, 76.2 33.0, 75.6 31.8 Z',
    fill: 'marking',
    opacity: 0.76,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 70.2,
    cy: 27.4,
    rx: 2.1,
    ry: 1.25,
    fill: 'marking',
    opacity: 0.62,
    transform: 'rotate(24 70.2 27.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 74.4,
    cy: 38.4,
    r: 1.5,
    fill: 'marking',
    opacity: 0.62,
    skipInSilhouette: true,
  },
  // Subtle plum mimic crown-spot duo on upper-right mantle
  {
    kind: 'ellipse',
    cx: 57.6,
    cy: 26.2,
    rx: 2.6,
    ry: 1.5,
    fill: 'marking',
    opacity: 0.56,
    transform: 'rotate(16 57.6 26.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 63.4,
    cy: 29.0,
    r: 1.35,
    fill: 'marking',
    opacity: 0.5,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. PLAYFUL CURLED SIDE MANTLE-FLAPS (earBack / earFront — Instant Octopus) */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Sleek scalloped dumbo-octopus side mantle-fin sweeping gracefully out & back-down (zero monkey-ear silhouette!)
  {
    kind: 'path',
    d: 'M 24.4 34.4 C 19.6 32.8, 12.6 34.2, 9.8 39.2 C 8.4 41.8, 10.2 44.8, 13.8 44.6 C 11.8 46.8, 13.8 49.6, 17.8 48.2 C 21.4 47.0, 24.0 44.0, 25.0 40.4 Z',
    gradient: FLAP_GRADIENT_LEFT,
    stroke: 'stroke',
    strokeWidth: 2.45,
    lineJoin: 'round',
  },
  // Wavy plum mimic dot + soft sunlit fin highlight (no ear-canal curve!)
  {
    kind: 'ellipse',
    cx: 16.6,
    cy: 39.4,
    rx: 2.2,
    ry: 1.25,
    fill: 'marking',
    opacity: 0.68,
    transform: 'rotate(-20 16.6 39.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 17.4,
    cy: 44.4,
    r: 1.2,
    fill: 'secondary',
    stroke: SUCKER_STROKE,
    strokeWidth: 0.85,
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Mirrored sleek dumbo-octopus side mantle-fin sweeping gracefully out & back-down right!
  {
    kind: 'path',
    d: 'M 75.6 34.4 C 80.4 32.8, 87.4 34.2, 90.2 39.2 C 91.6 41.8, 89.8 44.8, 86.2 44.6 C 88.2 46.8, 86.2 49.6, 82.2 48.2 C 78.6 47.0, 76.0 44.0, 75.0 40.4 Z',
    gradient: FLAP_GRADIENT_RIGHT,
    stroke: 'stroke',
    strokeWidth: 2.45,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 83.4,
    cy: 39.4,
    rx: 2.2,
    ry: 1.25,
    fill: 'marking',
    opacity: 0.68,
    transform: 'rotate(20 83.4 39.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 82.6,
    cy: 44.4,
    r: 1.2,
    fill: 'secondary',
    stroke: SUCKER_STROKE,
    strokeWidth: 0.85,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Playful S-Curling Rear Tentacle With Cream Sucker Dots!)          */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Lively S-curled berry-coral rear octopus tentacle sweeping up-right (x=68..95, y=57..87)
  {
    kind: 'path',
    d: 'M 70.0 83.4 C 81.8 85.8, 93.4 79.8, 94.2 69.8 C 94.8 63.0, 90.0 58.4, 85.0 60.2 C 81.4 61.6, 80.8 66.2, 84.0 68.0 C 86.4 69.2, 88.2 66.8, 86.8 65.2 C 88.6 67.2, 87.8 72.4, 83.2 74.6 C 78.6 76.8, 74.0 76.2, 70.6 74.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.65,
    lineJoin: 'round',
  },
  // Dark-plum mimic spot on outer tentacle arch
  {
    kind: 'ellipse',
    cx: 90.0,
    cy: 73.2,
    rx: 2.2,
    ry: 1.4,
    fill: 'marking',
    opacity: 0.72,
    transform: 'rotate(-42 90.0 73.2)',
    skipInSilhouette: true,
  },
  // Three adorable pale-cream sucker dots hugging the curled inner rim!
  {
    kind: 'circle',
    cx: 79.2,
    cy: 78.4,
    r: 1.65,
    fill: 'secondary',
    stroke: SUCKER_STROKE,
    strokeWidth: 0.95,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 85.0,
    cy: 76.4,
    r: 1.5,
    fill: 'secondary',
    stroke: SUCKER_STROKE,
    strokeWidth: 0.95,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 88.6,
    cy: 70.8,
    r: 1.3,
    fill: 'secondary',
    stroke: SUCKER_STROKE,
    strokeWidth: 0.9,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. PLUMP MOCHI TORSO, SUCKER-DOTTED TENTACLE ARMS & CURLED TENTACLE FEET   */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump 52u berry-coral mochi pear torso (x=24..76, y=54.8..88.8)
  {
    kind: 'path',
    d: 'M 33.4 54.8 C 25.6 61.6, 22.8 74.8, 27.6 83.6 C 31.8 88.6, 40.4 89.4, 50 89.4 C 59.6 89.4, 68.2 88.6, 72.4 83.6 C 77.2 74.8, 74.4 61.6, 66.6 54.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft raspberry-plum cel-shadow crescent along lower-right flank
  {
    kind: 'path',
    d: 'M 68.0 59.8 C 74.2 67.6, 73.8 79.4, 67.6 85.2 C 61.4 88.4, 45.0 88.8, 36.8 87.2 C 51.2 87.2, 63.8 83.2, 67.8 74.0 C 69.2 69.4, 69.0 64.0, 68.0 59.8 Z',
    fill: BERRY_SHADOW,
    opacity: 0.3,
    skipInSilhouette: true,
  },
  // Soft chin cast shadow
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 18.5,
    ry: 3.8,
    fill: BERRY_SHADOW,
    opacity: 0.24,
    skipInSilhouette: true,
  },
  // Warm scalloped pale-cream (#FCEAD9) cephalopod under-belly oval!
  {
    kind: 'path',
    d: 'M 50 58.8 C 60.4 58.8, 66.8 65.2, 66.2 75.0 C 65.6 82.8, 59.2 87.0, 50 87.0 C 40.8 87.0, 34.4 82.8, 33.8 75.0 C 33.2 65.2, 39.6 58.8, 50 58.8 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72.6,
    rx: 14.5,
    ry: 11.8,
    radialGradient: BELLY_GLOW,
    skipInSilhouette: true,
  },
  // Soft scalloped cream lower-belly shadow rim
  {
    kind: 'path',
    d: 'M 38.0 84.2 C 43.2 87.6, 56.8 87.6, 62.0 84.2 C 56.6 86.2, 43.4 86.2, 38.0 84.2 Z',
    fill: CREAM_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
  },
  // Subtle dark-plum mimic spot dots on outer berry flanks
  {
    kind: 'circle',
    cx: 29.2,
    cy: 73.2,
    r: 1.7,
    fill: 'marking',
    opacity: 0.6,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 70.8,
    cy: 73.2,
    r: 1.7,
    fill: 'marking',
    opacity: 0.6,
    skipInSilhouette: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 6B. SEAMLESS 2-SEGMENT SUCKER-DOTTED TENTACLE ARMS + 6 KLEI PAW GESTURES   */
/* -------------------------------------------------------------------------- */

function buildOctopusUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder S = (28.5, 63.5) / (71.5, 63.5) -> Elbow E = (22.5, 71.5) / (77.5, 71.5)
  const sx = 50 + side * 21.5;
  const ex = 50 + side * 27.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 63.5, r: 4.4, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.3)} 65.2 L ${xe(-3.6)} 71.5 A 3.9 3.9 0 0 ${side > 0 ? 0 : 1} ${xe(3.9)} 71.5 L ${x(4.1)} 62.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 71.5, r: 3.9, fill: 'primary', stroke: 'none' },
    // Bold outer tentacle curve + clean inner fold
    {
      kind: 'path',
      d: `M ${x(2.8)} 59.8 C ${x(5.0)} 62.6, ${xe(4.4)} 66.8, ${xe(3.9)} 71.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-2.8)} 66.4 C ${xe(-3.6)} 68.2, ${xe(-3.8)} 69.8, ${xe(-3.6)} 71.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.9,
      lineCap: 'round',
    },
    // Cute pale cream sucker dot peeking near inner elbow bend
    {
      kind: 'circle',
      cx: xe(-1.6),
      cy: 70.4,
      r: 1.25,
      fill: 'secondary',
      stroke: SUCKER_STROKE,
      strokeWidth: 0.85,
      skipInSilhouette: true,
    },
  ];
}

function buildOctopusForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (22.5, 71.5) / (77.5, 71.5) -> Curled tentacle tip P = (22.6, 78.2) / (77.4, 78.2)
  const ex = 50 + side * 27.5;
  const px = 50 + side * 27.4;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 71.5, r: 3.85, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.8)} 71.4 C ${x(4.1)} 74.2, ${xp(3.8)} 76.6, ${xp(3.1)} 78.0 L ${xp(-3.1)} 78.0 C ${xp(-3.8)} 76.4, ${x(-3.7)} 74.0, ${x(-3.6)} 71.4 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(3.8)} 71.6 C ${x(4.1)} 74.2, ${xp(3.8)} 76.2, ${xp(3.3)} 77.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.55)} 71.8 C ${x(-3.7)} 74.2, ${xp(-3.7)} 76.0, ${xp(-3.3)} 77.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.9,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    return [
      ...wristBase,
      // Playful unfurled curling octopus tentacle wave showing 3 pale cream sucker dots!
      {
        kind: 'path',
        d: `M ${xp(-3.4)} 76.2 C ${xp(-5.2)} 78.4, ${xp(-3.6)} 82.8, ${xp(0.4)} 82.6 C ${xp(4.2)} 82.4, ${xp(6.0)} 79.4, ${xp(4.4)} 76.4 C ${xp(3.8)} 75.4, ${xp(3.2)} 75.8, ${xp(3.0)} 76.2 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      { kind: 'circle', cx: xp(-1.6), cy: 78.8, r: 1.35, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
      { kind: 'circle', cx: xp(1.2), cy: 80.0, r: 1.25, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
      { kind: 'circle', cx: xp(3.2), cy: 78.4, r: 1.05, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.8, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      // Tightly coiled chubby tentacle spiral-bun fist!
      {
        kind: 'path',
        d: `M ${xp(-3.9)} 76.2 C ${xp(-5.2)} 78.0, ${xp(-4.2)} 82.0, ${xp(-1.0)} 82.2 L ${xp(2.2)} 82.2 C ${xp(4.8)} 81.8, ${xp(5.2)} 78.2, ${xp(3.4)} 76.0 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.4,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.2)} 78.6 C ${xp(-1.0)} 77.6, ${xp(1.4)} 77.8, ${xp(1.8)} 79.4 C ${xp(2.0)} 80.6, ${xp(0.2)} 81.2, ${xp(-0.8)} 80.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.35,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'clap') {
    return [
      ...wristBase,
      // Broad cupped cream-sucker tentacle palm pad
      {
        kind: 'ellipse',
        cx: xp(-0.4),
        cy: 78.6,
        rx: 4.4,
        ry: 3.1,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.25,
      },
      { kind: 'circle', cx: xp(-2.0), cy: 78.6, r: 1.2, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
      { kind: 'circle', cx: xp(0.4), cy: 79.4, r: 1.25, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
      { kind: 'circle', cx: xp(2.0), cy: 77.8, r: 1.05, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.8, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.8)} 76.2 C ${xp(-5.2)} 78.8, ${xp(-3.0)} 82.2, ${xp(0.4)} 82.0 C ${xp(3.8)} 81.8, ${xp(5.0)} 78.8, ${xp(3.4)} 76.2 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.25,
        lineJoin: 'round',
      },
      { kind: 'circle', cx: xp(-1.0), cy: 79.2, r: 1.2, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
      { kind: 'circle', cx: xp(1.6), cy: 79.0, r: 1.1, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
    ];
  }

  if (gesture === 'point') {
    return [
      ...wristBase,
      // Stretched tapered pointing tentacle tip (+4.2u silhouette clarity!)
      {
        kind: 'path',
        d: `M ${xp(-3.5)} 76.2 C ${xp(-4.2)} 78.6, ${xp(-2.6)} 81.2, ${xp(-1.2)} 82.4 L ${xp(-0.2)} 86.0 C ${xp(0.4)} 87.2, ${xp(2.2)} 86.8, ${xp(2.2)} 85.0 L ${xp(2.6)} 80.8 C ${xp(4.2)} 79.6, ${xp(4.4)} 77.6, ${xp(3.2)} 76.0 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.25,
        lineJoin: 'round',
      },
      { kind: 'circle', cx: xp(-0.2), cy: 80.2, r: 1.15, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.8, skipInSilhouette: true },
      { kind: 'circle', cx: xp(0.6), cy: 83.4, r: 1.0, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.8, skipInSilhouette: true },
    ];
  }

  if (gesture === 'guard') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 76.2 L ${xp(-4.4)} 80.8 C ${xp(-4.0)} 82.8, ${xp(3.2)} 82.8, ${xp(3.8)} 80.6 L ${xp(4.0)} 76.2 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.35,
        lineJoin: 'round',
      },
      { kind: 'circle', cx: xp(-1.6), cy: 79.8, r: 1.15, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
      { kind: 'circle', cx: xp(1.4), cy: 79.8, r: 1.15, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
    ];
  }

  // Default 'rest': cozy curled berry-coral tentacle tip dotted with pale-cream suckers!
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.5)} 76.0 C ${xp(-4.4)} 79.2, ${xp(-2.4)} 81.8, ${xp(0.8)} 81.8 C ${xp(3.8)} 81.6, ${xp(5.2)} 79.0, ${xp(3.4)} 76.2 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.3)} 76.6 C ${xp(-4.2)} 79.2, ${xp(-2.4)} 81.8, ${xp(0.8)} 81.8 C ${xp(3.8)} 81.6, ${xp(5.2)} 79.0, ${xp(3.4)} 76.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
      lineJoin: 'round',
    },
    { kind: 'circle', cx: xp(-1.2), cy: 79.2, r: 1.25, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
    { kind: 'circle', cx: xp(1.6), cy: 79.4, r: 1.15, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
  ];
}

const ARM_BACK = buildOctopusUpperArm(-1);
const ARM_FRONT = buildOctopusUpperArm(1);
const FOREARM_BACK = buildOctopusForearm(-1, 'rest');
const FOREARM_FRONT = buildOctopusForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildOctopusForearm(-1, 'wave'),
  fist: buildOctopusForearm(-1, 'fist'),
  clap: buildOctopusForearm(-1, 'clap'),
  cheek: buildOctopusForearm(-1, 'cheek'),
  point: buildOctopusForearm(-1, 'point'),
  guard: buildOctopusForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildOctopusForearm(1, 'wave'),
  fist: buildOctopusForearm(1, 'fist'),
  clap: buildOctopusForearm(1, 'clap'),
  cheek: buildOctopusForearm(1, 'cheek'),
  point: buildOctopusForearm(1, 'point'),
  guard: buildOctopusForearm(1, 'guard'),
};

// Cute curled twin-lobe octopus tentacle-feet standing neatly grounded at y = 90.5..91.8 (unmistakable cephalopod skirt!)
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 43.8 84.8 C 44.4 88.4, 42.2 91.6, 37.8 91.8 C 34.8 91.8, 32.6 90.4, 31.4 89.2 C 28.8 92.2, 22.8 91.2, 21.8 87.2 C 21.2 84.4, 24.4 82.4, 27.6 84.2 C 26.6 85.6, 27.6 87.0, 29.0 86.2 C 31.2 83.4, 39.8 82.2, 43.8 84.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  // Pale cream under-sucker dots peeking neatly along curled tentacle-foot rim!
  { kind: 'circle', cx: 25.4, cy: 87.8, r: 1.35, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
  { kind: 'circle', cx: 34.4, cy: 89.4, r: 1.45, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
  { kind: 'circle', cx: 39.2, cy: 89.2, r: 1.35, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 56.2 84.8 C 55.6 88.4, 57.8 91.6, 62.2 91.8 C 65.2 91.8, 67.4 90.4, 68.6 89.2 C 71.2 92.2, 77.2 91.2, 78.2 87.2 C 78.8 84.4, 75.6 82.4, 72.4 84.2 C 73.4 85.6, 72.4 87.0, 71.0 86.2 C 68.8 83.4, 60.2 82.2, 56.2 84.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  { kind: 'circle', cx: 74.6, cy: 87.8, r: 1.35, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
  { kind: 'circle', cx: 65.6, cy: 89.4, r: 1.45, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
  { kind: 'circle', cx: 60.8, cy: 89.2, r: 1.35, fill: 'secondary', stroke: SUCKER_STROKE, strokeWidth: 0.85, skipInSilhouette: true },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const MIMIC_OCTOPUS_RIG: CharacterAppearanceDef = {
  id: 'mimic_octopus' as RigCharacterId,
  name: 'Mimic Octopus' as RigCharacterName,
  tagline: 'Berry-coral mochi shell trickster with plum mimic spots and curling sucker tentacles',
  icon: 'lorc/octopus',
  massClass: 'standard',
  defaultEyeStyle: 'cozy_dots',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2600,
    breathIntensity: 0.036,
    tailCycleMs: 1750,
    tailWagDeg: 14,
    earSwayDeg: 9,
    idleTiltDeg: 2.0,
  },
  personality: {
    tempoScale: 1.06,
    squashElasticity: 1.24,
    secondaryStiffness: 0.82,
    secondaryDamping: 0.84,
    idleQuirk: 'axolotl_gill_float',
    defaultAdditiveTilt: 0.8,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 25, y: 36 },
    earFront: { x: 75, y: 36 },
    armBack: { x: 28.5, y: 63.5 },
    forearmBack: { x: 22.5, y: 71.5 },
    armFront: { x: 71.5, y: 63.5 },
    forearmFront: { x: 77.5, y: 71.5 },
    legBack: { x: 35.5, y: 87.5 },
    legFront: { x: 64.5, y: 87.5 },
    tail: { x: 71.5, y: 78.5 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.28 },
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
