import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type {
  CharacterAppearanceDef,
  PawGestureId,
  RigCharacterId,
  RigCharacterName,
  RigShapeSpec,
} from '../types';

/**
 * Snap Viper — Emerald-Sage & Buttercream Mochi Plush Viper (Phase 4 Articulated Studio Rig)
 *
 * Sculpted to match NShapes' Mashimaro / mochi plush aesthetic (`v0.1.216+`):
 * - Plump soft-diamond emerald-sage viper head (`#5FB878`) with warm amber-gold (`#E6B84C`)
 *   diamond cheek & brow scales, tiny espresso nostril pips, and cute subtle rounded
 *   brow-crest ridges (`earBack`/`earFront`, `hat.earMode: 'between'`)!
 * - Chubby mochi torso with a cozy ribbed buttercream (`#FBF0C4`) belly, cozy coiled
 *   lower-body feet grounded neatly at `y = 90.5`, and a lively S-curled amber-rattle tail!
 * - Volumetric emerald-sage `HEAD_BACK` with golden diamond scale stripe for crisp 360° spins!
 * - Seamless rounded-shoulder 2-segment scaly plush arms + all 6 Klei paw gestures (`wave`,
 *   `fist`, `clap`, `cheek`, `point`, `guard`) with `sockets.handR` glued cleanly to the right paw!
 * - Zero default clothes — all 50 Free Style Store cosmetics snap cleanly on top!
 */

/* ========================================================================== */
/* 1. PALETTE & EMERALD-SAGE / AMBER-GOLD GRADIENTS                           */
/* ========================================================================== */

const PALETTE = {
  lit: '#8BD69E',             // Sunlit sage-mint highlight
  base: '#5FB878',            // Plump emerald-sage mochi viper scales
  shadow: '#3F9157',          // Cozy deep forest-jade cel shadow
  secondaryLit: '#FFF9DF',    // Soft butter-cream highlight
  secondary: '#FBF0C4',       // Cozy ribbed buttercream belly & under-pads
  secondaryShadow: '#E3D08E', // Warm honey-butter cel shadow
  accent: '#E6B84C',          // Soft diamond amber-gold cheek/brow scales & rattle
  marking: '#347A49',         // Deep emerald dorsal scale accents
  cheek: '#EA968C',           // Warm coral-rose cheek blush
  iris: MOCHI_INK,
  lidFill: '#5FB878',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const JADE_SHADOW = '#3A8751';
const BELLY_RIB = '#D5BC73';
const AMBER_SHADE = '#C9952D';

const RATTLE_GRADIENT = {
  lit: '#F7D77B',
  base: '#E6B84C',
  shadow: '#C6932C',
  x1: '0.2',
  y1: '0.1',
  x2: '0.85',
  y2: '0.9',
} as const;

const CREST_GRADIENT = {
  lit: '#95DC9F',
  base: '#5FB878',
  shadow: '#43975B',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
} as const;

const BELLY_GLOW = {
  cx: '50%',
  cy: '42%',
  r: '58%',
  stops: [
    { offset: 0, color: '#FFFBE8', opacity: 0.78 },
    { offset: 0.65, color: '#FBF0C4', opacity: 0.2 },
    { offset: 1, color: '#DEC982', opacity: 0 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.0,
    eyeSpan: 22.4,      // Sharp ambush viper gaze (left 38.8, right 61.2)
    templeX: 22.5,
    rightTempleX: 77.5,
    angle: 0,
    eyeRadius: 4.6,
  },
  hat: {
    x: 50,
    y: 21.4,
    bandWidth: 34,      // Sits cleanly between Snap Viper's subtle rounded brow crests
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 36,
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 54,          // Chubby emerald-sage plush viper torso
    height: 32,
  },
  handR: {
    x: 72.2,
    y: 79.0,
    angle: 12,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.8,
    scale: 0.98,
    kind: 'canine',     // Cute plush serpent `'w'` grin under tiny nostrils!
  },
};

/* ========================================================================== */
/* 3. SOFT-DIAMOND VIPER HEAD, AMBER-GOLD SCALES & TINY NOSTRIL PIPS          */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump soft-diamond emerald-sage mochi viper head (sleek tapered crown flaring into cozy diamond cheeks x=19.2..80.8!)
  {
    kind: 'path',
    d: 'M 50 21.4 C 61.6 21.4, 70.4 27.6, 75.2 37.6 C 79.8 41.6, 81.2 46.8, 77.4 51.8 C 72.0 56.8, 62.2 58.4, 50 58.4 C 37.8 58.4, 28.0 56.8, 22.6 51.8 C 18.8 46.8, 20.2 41.6, 24.8 37.6 C 29.6 27.6, 38.4 21.4, 50 21.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked diamond-mochi contour (bold 3.0u, breaking smoothly at throat x=34..66!)
  {
    kind: 'path',
    d: 'M 33.8 56.0 C 28.4 54.8, 24.6 53.6, 22.6 51.8 C 18.8 46.8, 20.2 41.6, 24.8 37.6 C 29.6 27.6, 38.4 21.4, 50 21.4 C 61.6 21.4, 70.4 27.6, 75.2 37.6 C 79.8 41.6, 81.2 46.8, 77.4 51.8 C 75.4 53.6, 71.6 54.8, 66.2 56.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft forest-jade lower-right cheek cel-shadow crescent
  {
    kind: 'path',
    d: 'M 32.0 54.4 C 42.0 58.2, 64.5 57.8, 74.2 51.4 C 77.6 48.6, 79.2 44.6, 77.6 40.8 C 75.6 48.6, 65.0 55.4, 50 56.0 C 41.6 56.2, 36.2 55.6, 32.0 54.4 Z',
    fill: JADE_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Warm sunlit crown rim highlight
  {
    kind: 'rim',
    d: 'M 38.2 25.6 C 42.2 23.2, 47.8 22.4, 53.6 23.0',
    strokeWidth: 2.0,
    opacity: 0.48,
  },
];

// Volumetric emerald-sage diamond-plush back-of-head with amber diamond nape scales for real 360° spins!
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.4 C 61.6 21.4, 70.4 27.6, 75.2 37.6 C 79.8 41.6, 81.2 46.8, 77.4 51.8 C 72.0 56.8, 62.2 58.4, 50 58.4 C 37.8 58.4, 28.0 56.8, 22.6 51.8 C 18.8 46.8, 20.2 41.6, 24.8 37.6 C 29.6 27.6, 38.4 21.4, 50 21.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Cozy amber-gold dorsal diamond scale chain down back of head
  {
    kind: 'polygon',
    points: '50,25.2 54.4,30.2 50,35.2 45.6,30.2',
    fill: 'accent',
    stroke: 'marking',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '50,38.4 55.2,43.8 50,49.2 44.8,43.8',
    fill: 'accent',
    stroke: 'marking',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 29.0 52.6 C 38.2 57.6, 61.8 57.6, 71.0 52.6 C 61.8 55.6, 38.2 55.6, 29.0 52.6 Z',
    fill: JADE_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 37.6 25.6 C 41.8 23.2, 47.6 22.4, 53.6 23.0',
    strokeWidth: 2.0,
    opacity: 0.46,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Soft buttercream lower-chin cushion melting cleanly into ribbed belly below
  {
    kind: 'path',
    d: 'M 34.4 54.2 Q 50 51.4 65.6 54.2 C 61.2 57.2, 55.8 58.0, 50 58.0 C 44.2 58.0, 38.8 57.2, 34.4 54.2 Z',
    fill: 'secondary',
    opacity: 0.88,
    skipInSilhouette: true,
  },
  // Whisper-soft chin crease
  {
    kind: 'path',
    d: 'M 35.6 56.2 C 42.0 58.4, 58.0 58.4, 64.4 56.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    opacity: 0.62,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Signature soft diamond amber-gold (#E6B84C) forehead & brow scale gems!
  {
    kind: 'polygon',
    points: '50,24.4 53.6,28.8 50,33.2 46.4,28.8',
    fill: 'accent',
    stroke: AMBER_SHADE,
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '41.4,29.4 43.8,31.6 41.4,33.8 39.0,31.6',
    fill: 'accent',
    opacity: 0.9,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '58.6,29.4 61.0,31.6 58.6,33.8 56.2,31.6',
    fill: 'accent',
    opacity: 0.9,
    skipInSilhouette: true,
  },
  // Cute soft amber-gold diamond cheek-scale flecks framing viper's wide diamond jowls
  {
    kind: 'polygon',
    points: '26.2,40.4 28.4,42.4 26.2,44.4 24.0,42.4',
    fill: 'accent',
    opacity: 0.86,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '73.8,40.4 76.0,42.4 73.8,44.4 71.6,42.4',
    fill: 'accent',
    opacity: 0.86,
    skipInSilhouette: true,
  },
  // Subtle deep-emerald side-temple scale chevrons
  {
    kind: 'path',
    d: 'M 27.6 34.4 Q 30.2 35.6 31.6 34.2 M 72.4 34.4 Q 69.8 35.6 68.4 34.2',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 1.6,
    opacity: 0.72,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Adorable tiny reptile nostril pips right above the cheeky smile!
  {
    kind: 'ellipse',
    cx: 47.6,
    cy: 44.8,
    rx: 1.0,
    ry: 0.65,
    fill: 'stroke',
    transform: 'rotate(-16 47.6 44.8)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 52.4,
    cy: 44.8,
    rx: 1.0,
    ry: 0.65,
    fill: 'stroke',
    transform: 'rotate(16 52.4 44.8)',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. SUBTLE ROUNDED BROW-CREST RIDGES (earBack / earFront, 'between' Hats!)  */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Sleek low swept-back viper supraocular brow-crest ridge (reads 100% serpentine, zero bear-ear look!)
  {
    kind: 'path',
    d: 'M 25.4 34.4 C 21.4 31.6, 19.0 27.2, 20.6 24.4 C 22.2 21.8, 27.8 22.0, 34.4 25.4 C 31.8 28.4, 28.6 31.4, 25.4 34.4 Z',
    gradient: CREST_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
  // Warm amber-gold brow-ridge scale trim
  {
    kind: 'path',
    d: 'M 23.0 26.8 C 24.4 24.8, 28.2 24.6, 31.4 26.4 C 29.0 28.0, 25.8 28.6, 23.0 26.8 Z',
    fill: 'accent',
    opacity: 0.9,
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Mirrored sleek low swept-back viper supraocular brow-crest ridge right!
  {
    kind: 'path',
    d: 'M 74.6 34.4 C 78.6 31.6, 81.0 27.2, 79.4 24.4 C 77.8 21.8, 72.2 22.0, 65.6 25.4 C 68.2 28.4, 71.4 31.4, 74.6 34.4 Z',
    gradient: CREST_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 77.0 26.8 C 75.6 24.8, 71.8 24.6, 68.6 26.4 C 71.0 28.0, 74.2 28.6, 77.0 26.8 Z',
    fill: 'accent',
    opacity: 0.9,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Lively Curled Emerald-Sage Rattle-Tipped Serpent Tail!)           */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Lively S-coiled emerald-sage tail curving boldly up-right (x=68..93, y=56..86)
  {
    kind: 'path',
    d: 'M 69.6 84.4 C 81.2 86.2, 91.6 79.6, 92.2 69.6 C 92.6 64.4, 90.4 59.8, 88.2 57.6 L 83.2 60.4 C 85.4 63.4, 86.0 67.2, 83.8 71.0 C 81.2 75.4, 75.8 77.2, 70.2 76.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.65,
    lineJoin: 'round',
  },
  // Buttercream ventral underside edge along lower tail curl
  {
    kind: 'path',
    d: 'M 72.0 83.2 C 80.6 84.4, 88.8 79.2, 90.6 71.2 C 87.6 77.0, 80.2 81.2, 72.0 81.2 Z',
    fill: 'secondary',
    opacity: 0.85,
    skipInSilhouette: true,
  },
  // Deep-emerald scale chevrons along outer tail curve
  {
    kind: 'path',
    d: 'M 86.8 66.8 L 90.2 65.8 M 85.2 73.2 L 89.0 73.8',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 1.9,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Iconic plump 3-bead amber-gold (#E6B84C) & buttercream baby rattle tip! (Instant `#121212` silhouette!)
  {
    kind: 'ellipse',
    cx: 86.2,
    cy: 57.4,
    rx: 4.3,
    ry: 3.1,
    gradient: RATTLE_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.35,
    transform: 'rotate(-24 86.2 57.4)',
  },
  {
    kind: 'ellipse',
    cx: 88.6,
    cy: 52.4,
    rx: 3.9,
    ry: 2.8,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.25,
    transform: 'rotate(-16 88.6 52.4)',
  },
  {
    kind: 'ellipse',
    cx: 89.8,
    cy: 47.8,
    rx: 3.1,
    ry: 2.5,
    gradient: RATTLE_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.2,
    transform: 'rotate(-8 89.8 47.8)',
  },
];

/* ========================================================================== */
/* 6. CHUBBY RIBBED-BELLY TORSO, SCALY PLUSH ARMS & COILED LOWER-BODY FEET    */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Chubby 54u emerald-sage mochi plush viper torso (x=23..77, y=55..89.5)
  {
    kind: 'path',
    d: 'M 32.4 55.0 C 24.4 61.8, 21.8 75.4, 26.6 84.2 C 30.8 89.0, 39.8 89.8, 50 89.8 C 60.2 89.8, 69.2 89.0, 73.4 84.2 C 78.2 75.4, 75.6 61.8, 67.6 55.0 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft forest-jade cel-shadow crescent along lower-right flank
  {
    kind: 'path',
    d: 'M 68.8 59.8 C 75.2 67.8, 74.8 79.6, 68.4 85.4 C 62.0 88.8, 45.2 89.2, 36.8 87.6 C 51.6 87.6, 64.6 83.4, 68.4 74.2 C 70.0 69.4, 69.8 64.2, 68.8 59.8 Z',
    fill: JADE_SHADOW,
    opacity: 0.3,
    skipInSilhouette: true,
  },
  // Soft chin cast shadow
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 19,
    ry: 3.8,
    fill: JADE_SHADOW,
    opacity: 0.22,
    skipInSilhouette: true,
  },
  // Cozy generous buttercream (#FBF0C4) belly oval
  {
    kind: 'path',
    d: 'M 50 58.0 C 60.8 58.0, 67.6 64.8, 66.8 75.4 C 66.0 83.6, 59.4 87.6, 50 87.6 C 40.6 87.6, 34.0 83.6, 33.2 75.4 C 32.4 64.8, 39.2 58.0, 50 58.0 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72.5,
    rx: 15,
    ry: 12.5,
    radialGradient: BELLY_GLOW,
    skipInSilhouette: true,
  },
  // Signature ribbed buttercream ventral belly-plate stripes (4 warm honey-gold arcs!)
  {
    kind: 'path',
    d: 'M 36.4 64.2 Q 50 66.8 63.6 64.2 M 34.6 70.2 Q 50 73.0 65.4 70.2 M 34.8 76.2 Q 50 79.0 65.2 76.2 M 37.6 82.0 Q 50 84.4 62.4 82.0',
    fill: 'none',
    stroke: BELLY_RIB,
    strokeWidth: 1.75,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Delicate amber-gold diamond flank scale dots
  {
    kind: 'polygon',
    points: '28.2,71.6 30.0,73.4 28.2,75.2 26.4,73.4',
    fill: 'accent',
    opacity: 0.82,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '71.8,71.6 73.6,73.4 71.8,75.2 70.0,73.4',
    fill: 'accent',
    opacity: 0.82,
    skipInSilhouette: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 6B. SEAMLESS 2-SEGMENT SCALY PLUSH ARMS + ALL 6 KLEI PAW GESTURES          */
/* -------------------------------------------------------------------------- */

function buildViperUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder S = (29, 63.5) / (71, 63.5) -> Elbow E = (25.5, 72.0) / (74.5, 72.0)
  const sx = 50 + side * 21;
  const ex = 50 + side * 24.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 63.5, r: 4.35, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.3)} 65.0 L ${xe(-3.5)} 72.0 A 3.8 3.8 0 0 ${side > 0 ? 0 : 1} ${xe(3.8)} 72.0 L ${x(4.1)} 62.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 72.0, r: 3.8, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.9)} 60.0 C ${x(4.8)} 62.8, ${xe(4.2)} 67.2, ${xe(3.8)} 72.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.4,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-2.9)} 66.6 C ${xe(-3.4)} 68.6, ${xe(-3.6)} 70.2, ${xe(-3.5)} 72.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.8,
      lineCap: 'round',
    },
    // Subtle deep-emerald scale notch on outer sleeve
    {
      kind: 'path',
      d: `M ${xe(2.4)} 68.4 L ${xe(0.2)} 69.2`,
      fill: 'none',
      stroke: 'marking',
      strokeWidth: 1.5,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

function buildViperForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (25.5, 72.0) / (74.5, 72.0) -> Scaly plush paw P = (27.8, 79.4) / (72.2, 79.4)
  const ex = 50 + side * 24.5;
  const px = 50 + side * 22.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 72.0, r: 3.75, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.7)} 71.8 C ${x(3.8)} 74.6, ${xp(3.8)} 77.2, ${xp(3.1)} 79.0 L ${xp(-3.1)} 79.0 C ${xp(-3.8)} 77.0, ${x(-3.7)} 74.4, ${x(-3.6)} 71.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    // Subtle amber-gold scale cuff fleck on outer wrist
    {
      kind: 'circle',
      cx: xp(1.6),
      cy: 75.8,
      r: 1.1,
      fill: 'accent',
      skipInSilhouette: true,
    },
    {
      kind: 'path',
      d: `M ${x(3.7)} 72.0 C ${x(3.8)} 74.6, ${xp(3.8)} 77.0, ${xp(3.3)} 78.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.4,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.55)} 72.4 C ${x(-3.7)} 74.8, ${xp(-3.7)} 77.0, ${xp(-3.3)} 78.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.8,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    return [
      ...wristBase,
      // Expressive 3-toe plush scaly reptile wave with buttercream palm pad!
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 77.4 C ${xp(-5.4)} 79.0, ${xp(-4.4)} 82.4, ${xp(-2.2)} 81.8 C ${xp(-1.4)} 83.6, ${xp(1.4)} 83.6, ${xp(2.2)} 81.8 C ${xp(4.2)} 82.4, ${xp(5.4)} 79.4, ${xp(3.6)} 77.4 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 79.8, rx: 1.9, ry: 1.3, fill: 'secondary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 77.4 C ${xp(-5.2)} 79.2, ${xp(-4.4)} 82.8, ${xp(-1.4)} 83.0 L ${xp(2.2)} 83.0 C ${xp(4.6)} 82.8, ${xp(5.2)} 79.6, ${xp(3.6)} 77.2 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.35,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-3.0)} 79.2 C ${xp(-1.0)} 80.0, ${xp(0.4)} 79.6, ${xp(1.2)} 78.8 M ${xp(0.2)} 82.0 L ${xp(0.4)} 80.2 M ${xp(2.2)} 81.8 L ${xp(2.2)} 80.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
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
        cy: 79.8,
        rx: 4.3,
        ry: 2.9,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.2,
      },
      { kind: 'ellipse', cx: xp(-0.4), cy: 80.0, rx: 2.1, ry: 1.35, fill: 'secondary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.8)} 77.4 C ${xp(-5.2)} 79.8, ${xp(-3.0)} 83.0, ${xp(0.4)} 82.8 C ${xp(3.6)} 82.6, ${xp(5.0)} 79.8, ${xp(3.4)} 77.4 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.4)} 82.0 L ${xp(-1.2)} 80.2 M ${xp(1.2)} 82.0 L ${xp(1.2)} 80.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'point') {
    return [
      ...wristBase,
      // Crisp extended ambush-strike pointing finger (+3.8u extra silhouette clarity!)
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 77.4 C ${xp(-4.6)} 79.6, ${xp(-3.4)} 82.0, ${xp(-1.2)} 81.8 L ${xp(-0.8)} 85.8 C ${xp(-0.6)} 87.2, ${xp(1.4)} 87.2, ${xp(1.6)} 85.6 L ${xp(1.8)} 81.6 C ${xp(4.0)} 81.4, ${xp(4.6)} 79.2, ${xp(3.4)} 77.2 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.2)} 79.6 Q ${xp(-0.6)} 80.4 ${xp(0.8)} 79.8`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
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
        d: `M ${xp(-4.0)} 77.4 L ${xp(-4.4)} 81.8 C ${xp(-4.0)} 83.6, ${xp(3.0)} 83.6, ${xp(3.6)} 81.6 L ${xp(4.0)} 77.4 Z`,
        fill: 'primary',
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      {
        kind: 'polygon',
        points: `${xp(-0.2)},78.8 ${xp(1.4)},80.4 ${xp(-0.2)},82.0 ${xp(-1.8)},80.4`,
        fill: 'accent',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': cozy rounded emerald-sage plush reptile paw with buttercream inner tip!
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 77.2 C ${xp(-4.4)} 80.6, ${xp(-2.4)} 83.0, ${xp(0.2)} 83.0 C ${xp(2.8)} 83.0, ${xp(4.4)} 80.6, ${xp(3.5)} 77.2 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.4)} 77.8 C ${xp(-4.2)} 80.6, ${xp(-2.4)} 83.0, ${xp(0.2)} 83.0 C ${xp(2.8)} 83.0, ${xp(4.4)} 80.6, ${xp(3.4)} 77.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.3)} 82.4 L ${xp(-1.1)} 80.4 M ${xp(1.1)} 82.4 L ${xp(1.1)} 80.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.2,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildViperUpperArm(-1);
const ARM_FRONT = buildViperUpperArm(1);
const FOREARM_BACK = buildViperForearm(-1, 'rest');
const FOREARM_FRONT = buildViperForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildViperForearm(-1, 'wave'),
  fist: buildViperForearm(-1, 'fist'),
  clap: buildViperForearm(-1, 'clap'),
  cheek: buildViperForearm(-1, 'cheek'),
  point: buildViperForearm(-1, 'point'),
  guard: buildViperForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildViperForearm(1, 'wave'),
  fist: buildViperForearm(1, 'fist'),
  clap: buildViperForearm(1, 'clap'),
  cheek: buildViperForearm(1, 'cheek'),
  point: buildViperForearm(1, 'point'),
  guard: buildViperForearm(1, 'guard'),
};

// Cozy coiled emerald-and-buttercream lower-body feet grounded cleanly at y = 90.5..91.8!
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 29.2 87.6 C 28.8 84.4, 33.4 83.4, 38.4 84.2 C 42.6 84.8, 44.8 86.8, 44.2 89.6 C 43.6 91.6, 39.2 92.0, 34.4 91.6 C 30.8 91.4, 29.4 89.8, 29.2 87.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  // Ribbed buttercream coil underside peeking neatly on lower edge
  {
    kind: 'path',
    d: 'M 31.6 89.4 Q 36.6 91.2 42.2 89.4 C 41.2 87.8, 33.6 87.6, 31.6 89.4 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 35.0 90.8 L 35.4 88.6 M 38.6 90.8 L 38.6 88.6',
    fill: 'none',
    stroke: BELLY_RIB,
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 70.8 87.6 C 71.2 84.4, 66.6 83.4, 61.6 84.2 C 57.4 84.8, 55.2 86.8, 55.8 89.6 C 56.4 91.6, 60.8 92.0, 65.6 91.6 C 69.2 91.4, 70.6 89.8, 70.8 87.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 68.4 89.4 Q 63.4 91.2 57.8 89.4 C 58.8 87.8, 66.4 87.6, 68.4 89.4 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 65.0 90.8 L 64.6 88.6 M 61.4 90.8 L 61.4 88.6',
    fill: 'none',
    stroke: BELLY_RIB,
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const SNAP_VIPER_RIG: CharacterAppearanceDef = {
  id: 'snap_viper' as RigCharacterId,
  name: 'Snap Viper' as RigCharacterName,
  tagline: 'Plump emerald-sage plush viper with golden scales, ribbed belly, and coiled rattle tail',
  icon: 'lorc/snake',
  massClass: 'nimble',
  defaultEyeStyle: 'sleepy_lids',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2200,
    breathIntensity: 0.032,
    tailCycleMs: 1100,
    tailWagDeg: 18,
    earSwayDeg: 5,
    idleTiltDeg: 2.2,
  },
  personality: {
    tempoScale: 1.14,
    squashElasticity: 1.08,
    secondaryStiffness: 1.16,
    secondaryDamping: 0.9,
    idleQuirk: 'fox_alert_flick',
    defaultAdditiveTilt: 1.8,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 31, y: 25 },
    earFront: { x: 69, y: 25 },
    armBack: { x: 29, y: 63.5 },
    forearmBack: { x: 25.5, y: 72.0 },
    armFront: { x: 71, y: 63.5 },
    forearmFront: { x: 74.5, y: 72.0 },
    legBack: { x: 37.0, y: 87.5 },
    legFront: { x: 63.0, y: 87.5 },
    tail: { x: 71.5, y: 79.0 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.3 },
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
