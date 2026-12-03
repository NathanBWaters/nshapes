import { MANNEQUIN, MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type {
  CharacterAppearanceDef,
  PawGestureId,
  RigCharacterId,
  RigCharacterName,
  RigShapeSpec,
} from '../types';

/**
 * Cairn Turtle — Plump Sage-Jade Stone-Cairn Mochi Tortoise (Phase 4 Articulated Studio Rig)
 *
 * Pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Stubby rounded sage-jade mochi head (`#7DAE8A`) with tiny mossy-sage brow dots,
 *   warm creamy plastron belly (`#E6F2DF`), and zero default clothes (50 Style Store cosmetics fit flush!).
 * - Iconic warm granite-slate (`#6F7A82`) hexagonal scalloped carapace rim peeking symmetrically
 *   behind both shoulders & hips (`TORSO_BASE`) PLUS layered granite-and-moss stone-cairn shell
 *   on `HEAD_BACK` and stubby armored rear tail so 360° spins look unmistakable!
 * - Seamless rounded-shoulder 2-segment sage-jade arms + all 6 Klei paw gestures
 *   (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`) with `sockets.handR` glued to the right paw tip!
 * - Squat grounded turtle stump feet (`LEG_BACK`/`LEG_FRONT`) planted flat on `y=91.5`.
 */

/* ========================================================================== */
/* 1. PALETTE & LAYERED GRANITE-AND-MOSS CARAPACE GRADIENTS                   */
/* ========================================================================== */

const PALETTE = {
  lit: '#9ECBA9',             // Soft sunlit sage-jade highlight
  base: '#7DAE8A',            // Signature sage-jade mochi turtle plush
  shadow: '#5D8B6B',          // Gentle mossy cel bounce shadow
  secondaryLit: '#F3FAEE',    // Soft luminous plastron cream highlight
  secondary: '#E6F2DF',       // Cozy creamy turtle belly plastron
  secondaryShadow: '#C7DCBE', // Soft sage-cream cel shadow
  accent: '#6F7A82',          // Warm granite-slate stone carapace
  marking: '#578263',         // Tiny mossy-sage brow spots & stone lichen
  cheek: MOCHI_BLUSH,         // Warm dusty-rose plush cheek blush
  iris: MOCHI_INK,
  lidFill: '#7DAE8A',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const JADE_SHADOW = '#5B8869';
const PLASTRON_SHADOW = '#C4D9BA';
const PLASTRON_LINE = '#B4C9AA';
const SHELL_SCUTE_INK = '#495259';
const SHELL_MOSS_SOFT = '#78A377';
const SHELL_MOSS_LIT = '#96BE92';

const GRANITE_SHELL_GRADIENT = {
  lit: '#8D98A0',
  base: '#6F7A82',
  shadow: '#525C64',
  x1: '0.18',
  y1: '0.08',
  x2: '0.84',
  y2: '0.94',
  stops: [
    { offset: 0, color: '#8D98A0' },
    { offset: 0.52, color: '#6F7A82' },
    { offset: 1, color: '#525C64' },
  ],
} as const;

const GRANITE_RIM_GRADIENT = {
  lit: '#A6B0B6',
  base: '#838E96',
  shadow: '#5D6770',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#A6B0B6' },
    { offset: 0.55, color: '#838E96' },
    { offset: 1, color: '#5D6770' },
  ],
} as const;

const PLASTRON_GLOW = {
  cx: '50%',
  cy: '42%',
  r: '56%',
  stops: [
    { offset: 0, color: '#F7FCF4', opacity: 0.8 },
    { offset: 0.68, color: '#E6F2DF', opacity: 0.2 },
    { offset: 1, color: '#C7DCBE', opacity: 0 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.2,
    eyeSpan: 22,        // Friendly wide button eyes (left 39, right 61)
    templeX: 23,        // Round stubby jade head contour
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.3,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 36,      // Smooth dome fits every hat flush (`earMode: 'behind'`)
    angle: 0,
    earMode: 'behind',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 39,
  },
  torso: {
    x: 50,
    y: 73.0,
    width: 58,          // Plump squat armored mochi tortoise body
    height: 31,
  },
  handR: {
    x: 84.4,
    y: 71.6,
    angle: 14,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.0,
    scale: 0.96,
    kind: 'canine',     // Sweet tiny plush 'w' turtle smile
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Stubby Rounded Jade Dome + Tiny Mossy Brow Dots)       */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump rounded sage-jade mochi head (x=22.4..77.6, y=21.2..58.2)
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.6 21.2, 77.2 29.8, 77.4 42.2 C 77.6 52.4, 67.2 58.2, 50 58.2 C 32.8 58.2, 22.4 52.4, 22.6 42.2 C 22.8 29.8, 35.4 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked dome contour melting warmly at throat seam
  {
    kind: 'path',
    d: 'M 33.4 55.6 C 25.6 52.8, 22.4 48.0, 22.6 42.2 C 22.8 29.8, 35.4 21.2, 50 21.2 C 64.6 21.2, 77.2 29.8, 77.4 42.2 C 77.6 48.0, 74.4 52.8, 66.6 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft mossy cel-shadow crescent along lower-right cheek & chin
  {
    kind: 'path',
    d: 'M 30.8 54.0 C 39.2 58.0, 62.8 57.6, 71.2 51.6 C 75.0 48.4, 76.0 44.0, 75.8 40.4 C 74.2 48.4, 64.5 55.4, 50 56.0 C 41.2 56.4, 35.2 55.4, 30.8 54.0 Z',
    fill: JADE_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  // Delicate chin crease grounding head smoothly over plastron chest
  {
    kind: 'path',
    d: 'M 34.4 56.2 C 41.2 58.6, 58.8 58.6, 65.6 56.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.55,
    opacity: 0.64,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

// Volumetric back-of-head + layered granite-and-moss cairn shell collar for real 360° spins!
const HEAD_BACK: readonly RigShapeSpec[] = [
  // Rear sage-jade turtle dome
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.6 21.2, 77.2 29.8, 77.4 42.2 C 77.6 52.4, 67.2 58.2, 50 58.2 C 32.8 58.2, 22.4 52.4, 22.6 42.2 C 22.8 29.8, 35.4 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Subtle mossy cairn freckles across upper back-of-head
  {
    kind: 'ellipse',
    cx: 50.8,
    cy: 29.0,
    rx: 4.8,
    ry: 2.6,
    fill: 'marking',
    opacity: 0.42,
    transform: 'rotate(-8 50.8 29.0)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 59.2,
    cy: 33.4,
    r: 1.9,
    fill: 'marking',
    opacity: 0.38,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 41.4,
    cy: 34.0,
    r: 1.5,
    fill: 'marking',
    opacity: 0.36,
    skipInSilhouette: true,
  },
  // Layered granite-and-moss hexagonal cairn shell rim rising softly along the lower nape during 360° spins!
  {
    kind: 'path',
    d: 'M 25.8 50.6 C 33.2 46.8, 41.4 45.4, 50 45.4 C 58.6 45.4, 66.8 46.8, 74.2 50.6 C 70.6 55.8, 62.2 58.2, 50 58.2 C 37.8 58.2, 29.4 55.8, 25.8 50.6 Z',
    gradient: GRANITE_SHELL_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.2,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  // Central hexagonal granite scute collar seam + flanking radial seams
  {
    kind: 'path',
    d: 'M 43.2 46.2 L 40.4 51.8 L 44.2 57.2 M 56.8 46.2 L 59.6 51.8 L 55.8 57.2 M 40.4 51.8 L 30.2 51.8 M 59.6 51.8 L 69.8 51.8',
    fill: 'none',
    stroke: SHELL_SCUTE_INK,
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  // Cozy mossy tuft cushions clinging to the rear stone cairn collar
  {
    kind: 'ellipse',
    cx: 41.0,
    cy: 48.2,
    rx: 3.4,
    ry: 1.7,
    fill: SHELL_MOSS_SOFT,
    transform: 'rotate(-14 41.0 48.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 58.6,
    cy: 49.0,
    rx: 2.9,
    ry: 1.45,
    fill: SHELL_MOSS_LIT,
    transform: 'rotate(14 58.6 49.0)',
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 36.2 25.2 C 40.4 22.8, 45.6 22.0, 51.0 22.4',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 2.2,
    opacity: 0.56,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Juicy glossy cream crown highlight pill + sparkle dot (matching concept art!)
  {
    kind: 'ellipse',
    cx: 40.2,
    cy: 25.6,
    rx: 4.5,
    ry: 1.9,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.88,
    transform: 'rotate(-20 40.2 25.6)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 46.6,
    cy: 23.8,
    r: 0.95,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.8,
    skipInSilhouette: true,
  },
  // Tiny mossy cairn stone-pebble cluster on upper crown (subtle storybook texture!)
  {
    kind: 'ellipse',
    cx: 55.6,
    cy: 26.8,
    rx: 2.6,
    ry: 1.5,
    fill: 'marking',
    opacity: 0.36,
    transform: 'rotate(14 55.6 26.8)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 59.8,
    cy: 29.2,
    r: 1.1,
    fill: 'marking',
    opacity: 0.32,
    skipInSilhouette: true,
  },
  // Signature tiny tilted mossy-sage oval brow dots framing the wide button eyes!
  {
    kind: 'ellipse',
    cx: 40.6,
    cy: 33.8,
    rx: 2.5,
    ry: 1.45,
    fill: 'marking',
    opacity: 0.72,
    transform: 'rotate(-16 40.6 33.8)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 59.4,
    cy: 33.8,
    rx: 2.5,
    ry: 1.45,
    fill: 'marking',
    opacity: 0.72,
    transform: 'rotate(16 59.4 33.8)',
    skipInSilhouette: true,
  },
];

// Clean sleek round turtle head (no protruding mammal ears — hats perch cleanly flush!)
const EAR_BACK: readonly RigShapeSpec[] = [];
const EAR_FRONT: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 4. TAIL (Stubby Rounded Jade Turtle Tail + Tiny Granite Rear Scute Lip)    */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Layered granite-and-moss rear shell tail-lip backing peeking behind hip
  {
    kind: 'path',
    d: 'M 71.0 79.4 C 77.6 78.2, 82.8 80.2, 83.2 84.4 C 80.2 86.2, 74.8 86.4, 70.6 85.4 Z',
    gradient: GRANITE_SHELL_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.3,
    lineJoin: 'round',
  },
  // Cute stubby wagging sage-jade turtle tail tip poking out past the shell rim
  {
    kind: 'path',
    d: 'M 77.4 81.4 C 82.6 80.8, 88.2 82.4, 88.8 85.6 C 88.6 88.2, 82.6 88.8, 76.6 87.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineJoin: 'round',
  },
  // Tiny moss speckle on rear granite scute lip
  {
    kind: 'ellipse',
    cx: 78.6,
    cy: 81.2,
    rx: 2.1,
    ry: 1.15,
    fill: SHELL_MOSS_SOFT,
    transform: 'rotate(12 78.6 81.2)',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SCALLOPED GRANITE CARAPACE RIM + PLUMP TORSO & CREAMY PLASTRON BELLY    */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // 1. ICONIC WIDE HEXAGONAL SCALLOPED GRANITE-SLATE CARAPACE RIM peeking symmetrically behind shoulders & flanks!
  //    Gives Cairn Turtle an instant unmistakable armored `#121212` silhouette!
  {
    kind: 'path',
    d: 'M 27.6 54.4 C 21.8 56.2, 16.4 60.4, 15.6 64.6 C 14.2 68.4, 13.8 73.6, 15.8 77.6 C 15.4 81.8, 19.6 86.4, 26.8 87.6 L 73.2 87.6 C 80.4 86.4, 84.6 81.8, 84.2 77.6 C 86.2 73.6, 85.8 68.4, 84.4 64.6 C 83.6 60.4, 78.2 56.2, 72.4 54.4 Z',
    gradient: GRANITE_SHELL_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Outer beveled light-granite carapace rim border (left & right scalloped arches)
  {
    kind: 'path',
    d: 'M 26.4 56.8 C 20.6 59.2, 16.8 64.8, 16.6 72.4 C 16.6 79.4, 20.2 84.6, 26.8 86.2 L 29.8 84.4 C 24.4 82.6, 21.4 77.8, 21.6 71.8 C 21.8 65.4, 24.4 60.4, 29.0 57.6 Z',
    gradient: GRANITE_RIM_GRADIENT,
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 73.6 56.8 C 79.4 59.2, 83.2 64.8, 83.4 72.4 C 83.4 79.4, 79.8 84.6, 73.2 86.2 L 70.2 84.4 C 75.6 82.6, 78.6 77.8, 78.4 71.8 C 78.2 65.4, 75.6 60.4, 71.0 57.6 Z',
    gradient: GRANITE_RIM_GRADIENT,
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Crisp hexagonal stone scute notches along both peeking shell rims
  {
    kind: 'path',
    d: 'M 15.8 64.6 L 23.0 66.0 M 14.8 72.4 L 22.2 72.4 M 16.2 79.6 L 23.4 78.4 M 84.2 64.6 L 77.0 66.0 M 85.2 72.4 L 77.8 72.4 M 83.8 79.6 L 76.6 78.4',
    fill: 'none',
    stroke: SHELL_SCUTE_INK,
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Soft cozy moss cushions tucked onto the peeking granite shoulders
  {
    kind: 'ellipse',
    cx: 21.6,
    cy: 60.2,
    rx: 3.1,
    ry: 1.65,
    fill: SHELL_MOSS_SOFT,
    transform: 'rotate(-28 21.6 60.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 78.6,
    cy: 60.4,
    rx: 2.9,
    ry: 1.55,
    fill: SHELL_MOSS_LIT,
    transform: 'rotate(26 78.6 60.4)',
    skipInSilhouette: true,
  },

  // 2. PLUMP SAGE-JADE MOCHI TORSO sitting snugly inside the granite carapace rim
  {
    kind: 'path',
    d: 'M 31.2 55.2 C 23.2 61.6, 20.6 75.0, 25.0 83.8 C 29.4 88.8, 38.8 89.8, 50 89.8 C 61.2 89.8, 70.6 88.8, 75.0 83.8 C 79.4 75.0, 76.8 61.6, 68.8 55.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft mossy cel-shadow along lower-right flank
  {
    kind: 'path',
    d: 'M 70.6 60.2 C 76.8 68.0, 76.4 80.2, 70.4 85.6 C 64.2 89.0, 48.0 89.2, 38.8 88.0 C 53.6 88.0, 66.2 83.8, 70.2 74.6 C 71.8 70.0, 71.8 64.4, 70.6 60.2 Z',
    fill: JADE_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Soft chin cast shadow
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 19.5,
    ry: 3.8,
    fill: JADE_SHADOW,
    opacity: 0.24,
    skipInSilhouette: true,
  },

  // 3. COZY CREAMY PLASTRON BELLY OVAL (`#E6F2DF`)
  {
    kind: 'path',
    d: 'M 50 58.6 C 61.2 58.6, 69.2 65.2, 68.6 75.6 C 68.0 83.8, 60.4 87.8, 50 87.8 C 39.6 87.8, 32.0 83.8, 31.4 75.6 C 30.8 65.2, 38.8 58.6, 50 58.6 Z',
    fill: 'secondary',
    stroke: PLASTRON_LINE,
    strokeWidth: 1.25,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72.2,
    rx: 16.5,
    ry: 12.6,
    radialGradient: PLASTRON_GLOW,
    skipInSilhouette: true,
  },
  // Subtle cozy rounded plastron belly seams (ultra-gentle so belly stays plush and clean!)
  {
    kind: 'path',
    d: 'M 50 61.4 L 50 84.8 M 36.4 69.2 Q 50 71.2 63.6 69.2 M 35.8 77.6 Q 50 79.4 64.2 77.6',
    fill: 'none',
    stroke: PLASTRON_LINE,
    strokeWidth: 1.15,
    opacity: 0.48,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 36.2 84.2 C 42.4 87.8, 57.6 87.8, 63.8 84.2 C 57.4 86.2, 42.6 86.2, 36.2 84.2 Z',
    fill: PLASTRON_SHADOW,
    opacity: 0.56,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. SEAMLESS 2-SEGMENT SAGE-JADE TURTLE ARMS + 6 KLEI PAW GESTURES          */
/* ========================================================================== */

function buildTurtleUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Outward-reaching adorable chubby turtle flipper-arm poking cleanly past the granite carapace rim!
  // Shoulder S = (27.5, 63.0) left / (72.5, 63.0) right -> Elbow E = (20.2, 67.2) / (79.8, 67.2)
  const sx = 50 + side * 22.5;
  const ex = 50 + side * 29.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    // Seamless rounded shoulder & elbow balls (`stroke: 'none'`) — zero tear even at -140° overhead!
    { kind: 'circle', cx: sx, cy: 63.0, r: 4.6, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-2.4)} 59.4 L ${xe(1.8)} 63.4 A 4.1 4.1 0 0 ${side > 0 ? 1 : 0} ${xe(-1.8)} 71.0 L ${x(-3.2)} 66.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 67.2, r: 4.1, fill: 'primary', stroke: 'none' },
    // C1-continuous outer top ridge & lower inner contour meeting forearm seamlessly at elbow!
    {
      kind: 'path',
      d: `M ${x(1.2)} 59.4 C ${x(4.6)} 60.6, ${xe(-1.2)} 62.2, ${xe(1.8)} 63.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 67.6 C ${x(1.6)} 69.2, ${xe(-3.6)} 70.4, ${xe(-1.6)} 71.0`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.2,
      lineCap: 'round',
    },
  ];
}

function buildTurtleForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (20.2, 67.2) / (79.8, 67.2) -> Paw tip P = (15.6, 71.6) / (84.4, 71.6)
  const ex = 50 + side * 29.8;
  const px = 50 + side * 34.4;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  // Seamless wrist fill + open outer/lower edges (zero wrist cross-bar on any gesture!)
  const elbowBridge: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 67.2, r: 4.05, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(1.8)} 63.6 C ${xp(0.4)} 65.2, ${xp(2.4)} 67.6, ${xp(2.2)} 70.8 L ${xp(-2.4)} 73.2 C ${xp(-4.0)} 72.2, ${x(-3.0)} 71.6, ${x(-1.6)} 71.0 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(1.8)} 63.6 C ${xp(0.6)} 65.0, ${xp(2.0)} 66.8, ${xp(2.6)} 68.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.6)} 71.0 C ${xp(-3.0)} 72.0, ${xp(-3.2)} 72.8, ${xp(-2.6)} 73.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.2,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    const d = `M ${xp(2.6)} 68.8 C ${xp(5.8)} 70.4, ${xp(5.8)} 74.6, ${xp(3.2)} 74.8 C ${xp(2.8)} 77.4, ${xp(-0.2)} 77.8, ${xp(-1.2)} 75.8 C ${xp(-3.6)} 76.4, ${xp(-4.8)} 74.0, ${xp(-2.6)} 73.4`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: xp(0.6), cy: 72.8, rx: 2.1, ry: 1.45, fill: 'secondary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    const d = `M ${xp(2.6)} 68.8 C ${xp(5.2)} 70.6, ${xp(5.2)} 74.8, ${xp(2.8)} 75.6 L ${xp(-0.4)} 76.0 C ${xp(-3.2)} 76.0, ${xp(-4.4)} 74.2, ${xp(-2.6)} 73.4`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.45, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-2.0)} 71.8 C ${xp(-0.2)} 72.4, ${xp(1.2)} 72.2, ${xp(2.0)} 71.2 M ${xp(1.0)} 75.0 L ${xp(1.2)} 73.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.3,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'clap') {
    const d = `M ${xp(2.6)} 68.8 C ${xp(5.4)} 70.8, ${xp(5.0)} 75.2, ${xp(1.0)} 75.6 C ${xp(-2.2)} 75.8, ${xp(-4.2)} 74.4, ${xp(-2.6)} 73.4`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: xp(0.6), cy: 72.6, rx: 2.1, ry: 1.4, fill: 'secondary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    const d = `M ${xp(2.6)} 68.8 C ${xp(5.0)} 71.2, ${xp(4.2)} 75.4, ${xp(0.8)} 75.8 C ${xp(-2.2)} 76.0, ${xp(-4.2)} 74.4, ${xp(-2.6)} 73.4`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-0.6)} 75.0 L ${xp(-0.4)} 73.2 M ${xp(1.6)} 74.8 L ${xp(1.6)} 73.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'point') {
    const d = `M ${xp(2.6)} 68.8 C ${xp(5.0)} 70.6, ${xp(5.0)} 73.2, ${xp(2.8)} 74.0 L ${xp(4.2)} 77.6 C ${xp(4.4)} 79.4, ${xp(2.4)} 80.0, ${xp(1.6)} 78.6 L ${xp(0.0)} 75.0 C ${xp(-2.2)} 75.2, ${xp(-3.8)} 74.2, ${xp(-2.6)} 73.4`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
    ];
  }

  if (gesture === 'guard') {
    const d = `M ${xp(2.6)} 68.8 L ${xp(4.6)} 73.8 C ${xp(4.2)} 76.2, ${xp(-2.6)} 76.6, ${xp(-3.4)} 74.6 L ${xp(-2.6)} 73.4`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.45, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-0.8)} 75.4 L ${xp(-0.6)} 73.2 M ${xp(1.6)} 75.2 L ${xp(1.6)} 73.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': adorable chubby rounded sage-jade turtle flipper-arm poking cleanly outward!
  const restD = `M ${xp(2.6)} 68.8 C ${xp(5.0)} 71.0, ${xp(4.6)} 74.6, ${xp(1.6)} 75.2 C ${xp(-0.8)} 75.6, ${xp(-2.6)} 74.8, ${xp(-2.6)} 73.4`;
  return [
    ...elbowBridge,
    { kind: 'path', d: `${restD} Z`, fill: 'primary', stroke: 'none' },
    { kind: 'path', d: restD, fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.limb, lineCap: 'round', lineJoin: 'round' },
    {
      kind: 'path',
      d: `M ${xp(-1.6)} 73.4 C ${xp(0.6)} 74.8, ${xp(2.8)} 74.0, ${xp(3.6)} 72.0 C ${xp(2.4)} 73.4, ${xp(0.4)} 73.6, ${xp(-1.6)} 73.4 Z`,
      fill: JADE_SHADOW,
      opacity: 0.4,
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildTurtleUpperArm(-1);
const ARM_FRONT = buildTurtleUpperArm(1);
const FOREARM_BACK = buildTurtleForearm(-1, 'rest');
const FOREARM_FRONT = buildTurtleForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildTurtleForearm(-1, 'wave'),
  fist: buildTurtleForearm(-1, 'fist'),
  clap: buildTurtleForearm(-1, 'clap'),
  cheek: buildTurtleForearm(-1, 'cheek'),
  point: buildTurtleForearm(-1, 'point'),
  guard: buildTurtleForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildTurtleForearm(1, 'wave'),
  fist: buildTurtleForearm(1, 'fist'),
  clap: buildTurtleForearm(1, 'clap'),
  cheek: buildTurtleForearm(1, 'cheek'),
  point: buildTurtleForearm(1, 'point'),
  guard: buildTurtleForearm(1, 'guard'),
};

/* ========================================================================== */
/* 7. SQUAT GROUNDED TURTLE STUMP FEET (Rounded Ankle Caps, Flat on y=91.5)   */
/* ========================================================================== */

const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 36.2, cy: 85.4, r: 5.2, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 30.6 84.4 C 29.8 89.2, 32.0 91.6, 36.6 91.6 C 41.0 91.6, 42.6 89.4, 42.2 84.8 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 30.6 84.8 C 29.8 89.2, 32.0 91.6, 36.6 91.6 C 41.0 91.6, 42.6 89.4, 42.2 85.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Two cute tiny creamy rounded turtle toenails
  {
    kind: 'ellipse',
    cx: 34.0,
    cy: 90.2,
    rx: 1.4,
    ry: 0.95,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.05,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 37.8,
    cy: 90.4,
    rx: 1.4,
    ry: 0.95,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.05,
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 63.8, cy: 85.4, r: 5.2, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 69.4 84.4 C 70.2 89.2, 68.0 91.6, 63.4 91.6 C 59.0 91.6, 57.4 89.4, 57.8 84.8 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 69.4 84.8 C 70.2 89.2, 68.0 91.6, 63.4 91.6 C 59.0 91.6, 57.4 89.4, 57.8 85.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 66.0,
    cy: 90.2,
    rx: 1.4,
    ry: 0.95,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.05,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 62.2,
    cy: 90.4,
    rx: 1.4,
    ry: 0.95,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.05,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const CAIRN_TURTLE_RIG: CharacterAppearanceDef = {
  id: 'cairn_turtle' as RigCharacterId,
  name: 'Cairn Turtle' as RigCharacterName,
  tagline: 'Sturdy sage-jade mochi tortoise with a mossy granite cairn shell and zen poise',
  icon: 'lorc/turtle',
  massClass: 'heavy',
  defaultEyeStyle: 'cozy_dots',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2550,
    breathIntensity: 0.036,
    tailCycleMs: 2100,
    tailWagDeg: 9,
    earSwayDeg: 4,
    idleTiltDeg: 1.8,
  },
  personality: {
    tempoScale: 0.84,
    squashElasticity: 1.12,
    secondaryStiffness: 0.82,
    secondaryDamping: 0.96,
    idleQuirk: 'panda_belly_rock',
    defaultAdditiveTilt: -0.6,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    armBack: { x: 27.5, y: 63.0 },
    forearmBack: { x: 20.2, y: 67.2 },
    armFront: { x: 72.5, y: 63.0 },
    forearmFront: { x: 79.8, y: 67.2 },
    legBack: { x: 36.2, y: 86.5 },
    legFront: { x: 63.8, y: 86.5 },
    tail: { x: 74, y: 83 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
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
