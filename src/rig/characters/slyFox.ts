import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigPartRenderContext, RigShapeSpec } from '../types';

/**
 * Sly Fox — Plump Woodland Mochi Rogue (Phase 4 Articulated Studio Rig)
 *
 * Preserves 100% of our 9.0/10 Ref #01 portrait likeness while upgrading full-body acting:
 * - Broad leaf ears with top-28% feathered cocoa frost, wide 58u diamond-oval cheeks,
 *   lifted `^ ^` eyes, oversized 4-tuft flame tail, and big fluffy 5-tuft cream chest ruff!
 * - Volumetric `HEAD_BACK` for crisp 360° spins!
 * - Seamless rounded shoulder-capped 2-segment gesturing arms with feathered apricot-to-cocoa
 *   forearms + 6 Klei paw gestures (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`),
 *   with `sockets.handR` glued directly to the right cocoa paw tip!
 * - Grounded cocoa-dipped hind paws (`LEG_BACK`/`LEG_FRONT`) for crisp stepping & kicks!
 */

/* ========================================================================== */
/* 1. PALETTE & REFINED FEATHERED FUR GRADIENTS                               */
/* ========================================================================== */

const PALETTE = {
  lit: '#F0AE73',             // Warm sunlit apricot highlight
  base: '#E49352',            // Cozy muted storybook fox coat
  shadow: '#C67538',          // Soft warm russet bounce shadow
  secondaryLit: '#FFFDF7',    // Soft parchment cream highlight
  secondary: '#FAF1E2',       // Warm cream cheeks, lush chest ruff & tail tip
  secondaryShadow: '#E6D4BC', // Gentle parchment cel shadow
  accent: '#634737',          // Warm cocoa accent
  marking: '#493226',         // Rich warm espresso-cocoa ear tips & socks
  cheek: '#E4938A',           // Soft dusty rose blush
  iris: MOCHI_INK,
  lidFill: '#E49352',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CEL_SHADOW = '#C17034';
const CREAM_SHADOW = '#DECBB0';

/** Cocoa ear-tip frost fading cleanly across ONLY the top ~28% of each ear (ref #01!) */
const EAR_FUR_GRADIENT = {
  lit: '#3F2B21',
  base: '#E49352',
  shadow: '#EEAA6D',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#3F2B21' },
    { offset: 0.16, color: '#51372A' },
    { offset: 0.29, color: '#D48448' },
    { offset: 0.44, color: '#E49352' },
    { offset: 1, color: '#EEAA6D' },
  ],
} as const;

/** Feathered cocoa paw fade dipping ONLY the lower third of each slender sitting leg */
const PAW_FUR_GRADIENT = {
  lit: '#E49352',
  base: '#7D543B',
  shadow: '#493226',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#E49352' },
    { offset: 0.56, color: '#DF8E4E' },
    { offset: 0.72, color: '#7D543B' },
    { offset: 0.86, color: '#513729' },
    { offset: 1, color: '#432C21' },
  ],
} as const;

const HIND_PAW_GRADIENT = {
  lit: '#634535',
  base: '#4B3327',
  shadow: '#38251C',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 40.2,            // Lifted +1.3u for sweeter plush cream lower-cheek breathing room!
    eyeSpan: 22,        // Wide sweet `^ ^` smiling arcs (left 39, right 61)
    templeX: 23,
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.5,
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
    width: 37,
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 56,          // Wider plush seated fox haunches (x=22..78)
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
    y: 47.4,
    scale: 1.02,
    kind: 'canine',     // Ref #01 iconic sweet plush 'w' smile under dark oval nose
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Continuous Closed Head Silhouette + Conditional Brows) */
/* ========================================================================== */

// Continuous closed outer contour eliminates temple fracture holes on ear twitches, pain squashes, and 360° spins!
const HEAD: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.5 C 63.5 21.5, 72.2 29, 74.5 39.2 L 79.4 45.2 C 74.5 52.8, 63.2 58.2, 50 58.2 C 36.8 58.2, 25.5 52.8, 20.6 45.2 L 25.5 39.2 C 27.8 29, 36.5 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft matte storybook fur sheen strictly inset below dark crown ink (`y>=24.8` vs outline `21.5+1.5=23.0` -> ZERO milky ink bleed!)
  {
    kind: 'rim',
    d: 'M 41.2 26.2 C 44.8 24.8, 49.4 24.6, 53.8 25.2',
    strokeWidth: 1.7,
    opacity: 0.18,
  },
];

// Volumetric 100% pure-orange back-of-head silhouette for crisp 360° Happy Zoomies spins (`|headYaw| > 0.86`) with flared fox cheek tufts & unbroken closed stroke!
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.5 C 63.5 21.5, 72.2 29, 74.8 39.2 L 81.4 45.4 C 75.4 53.0, 63.4 58.2, 50 58.2 C 36.6 58.2, 24.6 53.0, 18.6 45.4 L 25.2 39.2 C 27.8 29, 36.5 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 31 52.6 C 39.5 57.4, 60.5 57.4, 69 52.6 C 60.5 55.6, 39.5 55.6, 31 52.6 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Strictly inset matte fur sheen (`y>=25.0` -> NEVER touches dark crown outline on `happy_zoomies_spin` back frames!)
  {
    kind: 'rim',
    d: 'M 41.2 26.4 C 44.8 25.0, 49.4 24.8, 53.8 25.4',
    strokeWidth: 1.7,
    opacity: 0.18,
  },
];

/** Emotions where FaceRig renders explicit dark expression brows — hide static cream brow pips so ZERO double-brow collision occurs! */
const DARK_BROW_EMOTIONS = new Set<string>([
  'confident',
  'cool_shades',
  'focused',
  'fired_up',
  'attack_fierce',
  'counter_parry',
  'shield_block',
  'mistake_oops',
  'urgent_sweat',
  'defeat_slump',
  'battered_grit',
  'aha_hint',
  'powerup_hype',
  'silly_blep',
  'sleepy_doze',
]);

const MARKINGS: readonly RigShapeSpec[] = [
  // Sweeping plush cream cheek & jaw mask rising gently under lifted `^ ^` eyes
  {
    kind: 'path',
    d: 'M 21.8 45.8 Q 35 40.6 50 45 Q 65 40.6 78.2 45.8 C 72.8 53.2, 62.5 57.6, 50 57.6 C 37.5 57.6, 27.2 53.2, 21.8 45.8 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 31.5 54 C 38.5 57.6, 61.5 57.6, 68.5 54 C 61.5 56.4, 38.5 56.4, 31.5 54 Z',
    fill: CREAM_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Deeply-Rooted CLOSED Leaf Ears Behind Head -> ZERO Pain Detach!)  */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Deeply rooted CLOSED tall Ref #01 leaf ears (`y=9.8` tip, `y=42.6` base hidden completely behind HEAD fill -> ZERO pain detach & crisp tall fox ears!)
  {
    kind: 'path',
    d: 'M 33.8 42.6 C 24.2 35.8, 21.4 18.0, 26.0 9.8 C 33.4 12.0, 41.2 19.0, 45.2 31.2 Z',
    gradient: EAR_FUR_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.85,
    lineJoin: 'round',
  },
  // Soft organic curved cream inner-ear hollow with rounded Ref #01 fur tufts
  {
    kind: 'path',
    d: 'M 30.2 30.8 C 27.0 25.2, 26.2 18.0, 28.0 13.6 C 32.0 15.4, 36.8 20.4, 39.2 25.0 C 37.2 25.2, 35.8 26.0, 34.8 27.0 C 33.4 27.2, 31.8 28.6, 30.2 30.8 Z',
    fill: 'secondary',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 26.8 25.4 C 28.4 24.8, 29.8 24.6, 30.8 24.8 C 29.6 23.8, 29.2 22.8, 30.6 22.2 C 29.0 21.6, 27.8 21.0, 26.8 20.4 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 66.2 42.6 C 75.8 35.8, 78.6 18.0, 74.0 9.8 C 66.6 12.0, 58.8 19.0, 54.8 31.2 Z',
    gradient: EAR_FUR_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.85,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 69.8 30.8 C 73.0 25.2, 73.8 18.0, 72.0 13.6 C 68.0 15.4, 63.2 20.4, 60.8 25.0 C 62.8 25.2, 64.2 26.0, 65.2 27.0 C 66.6 27.2, 68.2 28.6, 69.8 30.8 Z',
    fill: 'secondary',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 73.2 25.4 C 71.6 24.8, 70.2 24.6, 69.2 24.8 C 70.4 23.8, 70.8 22.8, 69.4 22.2 C 71.0 21.6, 72.2 21.0, 73.2 20.4 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT & YAW-LOCKED FOREHEAD BROW PIPS (100% Locked to 3D Face Plane!)   */
/* ========================================================================== */

const NOSE_ONLY: readonly RigShapeSpec[] = [
  // Bold unmistakable Ref #01 espresso oval button nose visible at every scale across all 8 expressions!
  {
    kind: 'path',
    d: 'M 46.4 42.6 C 46.4 41.2, 53.6 41.2, 53.6 42.6 C 53.6 44.3, 51.4 45.4, 50 45.4 C 48.6 45.4, 46.4 44.3, 46.4 42.6 Z',
    fill: 'stroke',
    skipInSilhouette: true,
  },
];

const NOSE_AND_BROW_PIPS: readonly RigShapeSpec[] = [
  ...NOSE_ONLY,
  // Yaw-projected cream eyebrow pips inside `snoutParallaxStyle` -> stays 100% locked above eyes across 360° spins (`f011/f012/f024/f025`)!
  {
    kind: 'ellipse',
    cx: 41.8,
    cy: 33.4,
    rx: 2.6,
    ry: 1.55,
    fill: 'secondary',
    transform: 'rotate(-22 41.8 33.4)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 58.2,
    cy: 33.4,
    rx: 2.6,
    ry: 1.55,
    fill: 'secondary',
    transform: 'rotate(22 58.2 33.4)',
    skipInSilhouette: true,
  },
];

const NOSE_AND_PAIN_PIPS: readonly RigShapeSpec[] = [
  ...NOSE_ONLY,
  // Lifted slightly higher on `pain_wince` (`cy=31.0`) so `> <` eyes never graze the cream brow pips!
  {
    kind: 'ellipse',
    cx: 41.8,
    cy: 31.0,
    rx: 2.5,
    ry: 1.45,
    fill: 'secondary',
    transform: 'rotate(-22 41.8 31.0)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 58.2,
    cy: 31.0,
    rx: 2.5,
    ry: 1.45,
    fill: 'secondary',
    transform: 'rotate(22 58.2 31.0)',
    skipInSilhouette: true,
  },
];

const SNOUT_OVERLAY = (ctx: RigPartRenderContext): readonly RigShapeSpec[] =>
  DARK_BROW_EMOTIONS.has(ctx.emotion)
    ? NOSE_ONLY
    : ctx.emotion === 'pain_wince'
      ? NOSE_AND_PAIN_PIPS
      : NOSE_AND_BROW_PIPS;

/* ========================================================================== */
/* 6. TAIL (Lush Ref #01 S-Flame + Seamless Open-Stalk 360° Back Sweep!)     */
/* ========================================================================== */

// Full Ref #01 plush upward-sweeping S-curved woodland flame brush deeply inset into torso (`x=64.2` root -> ZERO detached tail island on `f025`/`f026`!)
const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 64.2 81.2 C 72.6 88.2, 91.6 87.2, 99.0 75.4 C 102.2 68.2, 101.4 58.8, 96.4 51.6 C 90.6 55.4, 86.4 61.0, 80.2 66.8 C 73.2 72.0, 64.8 75.4, 64.2 81.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 68.0 83.6 C 85.8 86.2, 97.4 76.6, 98.8 65.8 C 93.4 74.2, 82.4 80.4, 69.0 80.0 Z',
    fill: CEL_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 96.4 51.6 C 99.8 56.8, 101.2 63.4, 99.2 69.0 L 95.4 69.6 L 94.0 64.8 L 89.8 68.6 L 88.4 63.6 L 84.4 66.4 L 83.4 62.6 C 87.8 58.6, 92.2 54.6, 96.4 51.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

// Single full-volume (`23u` wide, `31u` plush) continuous 3D-pivoting back-view fox plume rooted at center rump `(50, 82)`:
// Sweeps continuously `-76°` (LEFT) -> `0°` (foreshortened center) -> `+76°` (RIGHT) with ZERO 1-frame flip & ZERO volume collapse!
const TAIL_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 44.6 83.4 C 37.8 78.6, 37.4 66.2, 43.8 57.6 C 46.4 54.4, 48.4 53.0, 50.0 52.2 C 51.6 53.0, 53.6 54.4, 56.2 57.6 C 62.6 66.2, 62.2 78.6, 55.4 83.4 C 52.8 85.2, 47.2 85.2, 44.6 83.4 Z',
    fill: 'primary',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 41.6 78.6 C 45.2 84.8, 54.8 84.8, 58.4 78.6 C 55.0 82.0, 45.0 82.0, 41.6 78.6 Z',
    fill: CEL_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 50.0 52.2 C 52.8 53.6, 56.0 56.8, 58.8 62.4 L 55.4 65.2 L 53.6 61.2 L 50.0 65.8 L 46.4 61.2 L 44.6 65.2 L 41.2 62.4 C 44.0 56.8, 47.2 53.6, 50.0 52.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Open narrow rump stalk `(45.4, 83.8)..(54.6, 83.8)` blends seamlessly into the orange back!
  {
    kind: 'path',
    d: 'M 45.4 83.8 C 38.2 79.4, 37.4 66.6, 43.8 57.6 C 46.4 54.4, 48.4 53.0, 50.0 52.2 C 51.6 53.0, 53.6 54.4, 56.2 57.6 C 62.6 66.6, 61.8 79.4, 54.6 83.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.75,
    lineCap: 'round',
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 7. WIDE SEATED HAUNCHES, LUSH 5-TUFT CHEST RUFF & 360° BACK SHADING        */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Wider plump seated fox haunches with smoothly domed upper neck arch (`y=50.2`) tucked behind chin (ZERO flat 90° shoulder shelf on leans!)
  {
    kind: 'path',
    d: 'M 31.5 56.5 C 24.5 63.0, 21.2 76.5, 26 84.5 C 30.5 89.2, 40 90, 50 90 C 60 90, 69.5 89.2, 74 84.5 C 78.8 76.5, 75.5 63.0, 68.5 56.5 C 62.8 50.2, 37.2 50.2, 31.5 56.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 25.5 71 C 23 78.8, 26.8 86, 33.8 88.4 C 29.4 83.8, 27.6 77.5, 28.4 71.2 Z',
    fill: CEL_SHADOW,
    opacity: 0.32,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 74.5 71 C 77 78.8, 73.2 86, 66.2 88.4 C 70.6 83.8, 72.4 77.5, 71.6 71.2 Z',
    fill: CEL_SHADOW,
    opacity: 0.32,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 19,
    ry: 4,
    fill: CEL_SHADOW,
    opacity: 0.18,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Graceful tapered Ref #01 V-bib 5-tuft cream chest ruff (`x=38.8..61.2` at shoulders -> ZERO 90° rectangular orange arm-cap notches!)
  {
    kind: 'path',
    d: 'M 38.8 57.4 C 37.6 63.4, 37.2 70.4, 38.6 75.2 L 40.6 71.8 C 41.6 77.4, 43.2 81.6, 45.2 83.4 L 47.0 79.4 C 48.2 84.2, 51.8 84.2, 53.0 79.4 L 54.8 83.4 C 56.8 81.6, 58.4 77.4, 59.4 71.8 L 61.4 75.2 C 62.8 70.4, 62.4 63.4, 61.2 57.4 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 38.6 75.2 L 40.6 71.8 C 41.6 77.4, 43.2 81.6, 45.2 83.4 L 47.0 79.4 C 48.2 84.2, 51.8 84.2, 53.0 79.4 L 54.8 83.4 C 56.8 81.6, 58.4 77.4, 59.4 71.8 L 61.4 75.2',
    fill: 'none',
    stroke: CREAM_SHADOW,
    strokeWidth: 1.55,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Authentic 360° back-view nape shadow & warm woodland dorsal highlight (`backOnly: true`)
  {
    kind: 'path',
    d: 'M 34.5 56.2 C 42.5 60.6, 57.5 60.6, 65.5 56.2 C 60.5 62.6, 39.5 62.6, 34.5 56.2 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
    backOnly: true,
  },
  {
    kind: 'path',
    d: 'M 38.0 64.5 C 43.0 62.4, 51.0 62.2, 57.5 64.2',
    fill: 'none',
    stroke: '#F4BA84',
    strokeWidth: 2.2,
    lineCap: 'round',
    opacity: 0.45,
    skipInSilhouette: true,
    backOnly: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 7B. SEAMLESS ROUNDED-SHOULDER 2-SEGMENT ARMS + FEATHERED COCOA PAW GESTURES */
/* -------------------------------------------------------------------------- */

const FOX_PAD_ROSE = '#D68D83';
const COCOA_KNUCKLE = '#8A6754';

function buildFoxUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Tucked FLUSH inside Ref #01's seated woodland fox flanks (zero side bulge!):
  // Shoulder S = (30, 64.5) left / (70, 64.5) right -> Elbow E = (31.5, 74) / (68.5, 74)
  const sx = 50 + side * 20;
  const ex = 50 + side * 18.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    // Seamless coat-colored rounded shoulder & elbow caps (`stroke: 'none'`) — invisible at rest, zero tear in motion!
    { kind: 'circle', cx: sx, cy: 64.5, r: 4.3, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.5)} 65.4 L ${xe(-3.5)} 74.0 A 3.7 3.7 0 0 ${side > 0 ? 0 : 1} ${xe(3.7)} 74.0 L ${x(4.0)} 64.0 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 74, r: 3.7, fill: 'primary', stroke: 'none' },
    // Clean outer seated-leg flank line + delicate inner ruff crease (restores exact 9.0/10 R3 Ref #01 silhouette!)
    {
      kind: 'path',
      d: `M ${x(3.3)} 66.4 C ${x(3.8)} 69.2, ${xe(3.9)} 71.8, ${xe(3.7)} 74.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.2,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.3)} 68.8 C ${xe(-3.4)} 70.8, ${xe(-3.6)} 72.4, ${xe(-3.5)} 74.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.5,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

function buildFoxForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (31.5, 74) / (68.5, 74) -> Feathered cocoa paw P = (34.8, 82.8) / (65.2, 82.8)
  const ex = 50 + side * 18.5;
  const px = 50 + side * 15.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  // Seamless rounded apricot elbow cap transitioning smoothly via PAW_FUR_GRADIENT into cocoa wrist!
  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 74, r: 3.65, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.6)} 73.8 C ${x(3.6)} 77.2, ${xp(3.8)} 80.2, ${xp(3.2)} 82.6 L ${xp(-3.2)} 82.6 C ${xp(-3.8)} 80.0, ${x(-3.6)} 77.0, ${x(-3.5)} 73.8 Z`,
      gradient: PAW_FUR_GRADIENT,
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(3.6)} 74.0 C ${x(3.65)} 77.0, ${xp(3.8)} 79.8, ${xp(3.4)} 81.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.45)} 74.6 C ${x(-3.6)} 77.2, ${xp(-3.7)} 79.8, ${xp(-3.4)} 81.6`,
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
        d: `M ${xp(-3.6)} 80.6 C ${xp(-5.4)} 82.2, ${xp(-4.4)} 85.4, ${xp(-2.2)} 84.8 C ${xp(-1.4)} 86.6, ${xp(1.4)} 86.6, ${xp(2.2)} 84.8 C ${xp(4.2)} 85.6, ${xp(5.4)} 82.8, ${xp(3.6)} 80.6 Z`,
        gradient: HIND_PAW_GRADIENT,
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 82.8, rx: 1.9, ry: 1.35, fill: FOX_PAD_ROSE, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 80.6 C ${xp(-5.2)} 82.2, ${xp(-4.4)} 85.8, ${xp(-1.6)} 86.0 L ${xp(2.2)} 86.0 C ${xp(4.6)} 85.8, ${xp(5.2)} 82.6, ${xp(3.6)} 80.4 Z`,
        gradient: HIND_PAW_GRADIENT,
        stroke: 'stroke',
        strokeWidth: 2.35,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-3.2)} 82.4 C ${xp(-1.2)} 83.1, ${xp(0.4)} 82.8, ${xp(1.2)} 81.8 M ${xp(0.2)} 85.2 L ${xp(0.4)} 83.4 M ${xp(2.2)} 85.0 L ${xp(2.2)} 83.4`,
        fill: 'none',
        stroke: COCOA_KNUCKLE,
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
        cy: 83.0,
        rx: 4.3,
        ry: 3.0,
        gradient: HIND_PAW_GRADIENT,
        stroke: 'stroke',
        strokeWidth: 2.2,
      },
      { kind: 'ellipse', cx: xp(-0.4), cy: 83.2, rx: 2.0, ry: 1.35, fill: FOX_PAD_ROSE, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.8)} 80.6 C ${xp(-5.2)} 83.0, ${xp(-3.0)} 86.2, ${xp(0.4)} 86.0 C ${xp(3.6)} 85.8, ${xp(5.0)} 83.0, ${xp(3.4)} 80.6 Z`,
        gradient: HIND_PAW_GRADIENT,
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.4)} 85.2 L ${xp(-1.2)} 83.4 M ${xp(1.2)} 85.2 L ${xp(1.2)} 83.4`,
        fill: 'none',
        stroke: COCOA_KNUCKLE,
        strokeWidth: 1.2,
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
        d: `M ${xp(-3.6)} 80.6 C ${xp(-4.6)} 82.8, ${xp(-3.4)} 85.2, ${xp(-1.2)} 85.0 L ${xp(-0.9)} 89.0 C ${xp(-0.7)} 90.4, ${xp(1.3)} 90.4, ${xp(1.5)} 88.8 L ${xp(1.7)} 84.8 C ${xp(4.0)} 84.6, ${xp(4.6)} 82.4, ${xp(3.4)} 80.4 Z`,
        gradient: HIND_PAW_GRADIENT,
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.4)} 82.8 Q ${xp(-0.6)} 83.6 ${xp(0.8)} 83.0`,
        fill: 'none',
        stroke: COCOA_KNUCKLE,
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
        d: `M ${xp(-4.0)} 80.6 L ${xp(-4.4)} 85.0 C ${xp(-4.2)} 86.8, ${xp(3.0)} 86.8, ${xp(3.6)} 84.8 L ${xp(4.0)} 80.6 Z`,
        gradient: HIND_PAW_GRADIENT,
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.6)} 85.6 L ${xp(-1.6)} 83.4 M ${xp(0.8)} 85.6 L ${xp(0.8)} 83.4`,
        fill: 'none',
        stroke: COCOA_KNUCKLE,
        strokeWidth: 1.2,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': graceful seated feathered cocoa-dipped fox paw resting neatly beside big chest ruff (Ref #01!)
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 80.6 C ${xp(-4.2)} 84.4, ${xp(-2.2)} 87.2, ${xp(0.2)} 87.2 C ${xp(2.6)} 87.2, ${xp(4.2)} 84.4, ${xp(3.4)} 80.6 Z`,
      gradient: HIND_PAW_GRADIENT,
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.5)} 81.2 C ${xp(-4.0)} 84.4, ${xp(-2.2)} 87.2, ${xp(0.2)} 87.2 C ${xp(2.6)} 87.2, ${xp(4.2)} 84.4, ${xp(3.4)} 81.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.3)} 86.6 L ${xp(-1.1)} 84.4 M ${xp(1.1)} 86.6 L ${xp(1.1)} 84.4`,
      fill: 'none',
      stroke: COCOA_KNUCKLE,
      strokeWidth: 1.2,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildFoxUpperArm(-1);
const ARM_FRONT = buildFoxUpperArm(1);
const FOREARM_BACK = buildFoxForearm(-1, 'rest');
const FOREARM_FRONT = buildFoxForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildFoxForearm(-1, 'wave'),
  fist: buildFoxForearm(-1, 'fist'),
  clap: buildFoxForearm(-1, 'clap'),
  cheek: buildFoxForearm(-1, 'cheek'),
  point: buildFoxForearm(-1, 'point'),
  guard: buildFoxForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildFoxForearm(1, 'wave'),
  fist: buildFoxForearm(1, 'fist'),
  clap: buildFoxForearm(1, 'clap'),
  cheek: buildFoxForearm(1, 'cheek'),
  point: buildFoxForearm(1, 'point'),
  guard: buildFoxForearm(1, 'guard'),
};

// Extended-root seamless Pass-1/Pass-2 stepping cocoa-dipped fox feet (rooted cleanly inside apricot haunches -> ZERO hip detachment on jumps/kicks!)
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 32.4 81.6 C 33.8 79.8, 39.8 80.2, 42.0 83.0 C 43.0 85.8, 43.2 89.2, 42.2 91.6 C 41.0 93.4, 33.4 93.4, 31.4 91.4 C 30.0 89.6, 30.6 85.6, 32.4 81.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 31.2 87.8 C 33.8 86.0, 39.8 86.0, 42.6 87.8 C 42.8 90.0, 42.0 91.8, 40.4 92.6 C 38.0 93.2, 34.6 93.2, 32.4 92.4 C 31.2 91.4, 30.8 89.6, 31.2 87.8 Z',
    gradient: HIND_PAW_GRADIENT,
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Warm dark-amber fur crease curving cleanly into paw contour (ZERO cool grey floating thigh lines!)
  {
    kind: 'path',
    d: 'M 42.2 87.8 C 42.3 86.2, 41.8 84.8, 40.9 83.8',
    fill: 'none',
    stroke: '#A85826',
    strokeWidth: 1.25,
    opacity: 0.72,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 35.0 92.2 L 35.4 89.6 M 38.4 92.4 L 38.4 89.8',
    fill: 'none',
    stroke: COCOA_KNUCKLE,
    strokeWidth: 1.35,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 67.6 81.6 C 66.2 79.8, 60.2 80.2, 58.0 83.0 C 57.0 85.8, 56.8 89.2, 57.8 91.6 C 59.0 93.4, 66.6 93.4, 68.6 91.4 C 70.0 89.6, 69.4 85.6, 67.6 81.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 68.8 87.8 C 66.2 86.0, 60.2 86.0, 57.4 87.8 C 57.2 90.0, 58.0 91.8, 59.6 92.6 C 62.0 93.2, 65.4 93.2, 67.6 92.4 C 68.8 91.4, 69.2 89.6, 68.8 87.8 Z',
    gradient: HIND_PAW_GRADIENT,
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 57.8 87.8 C 57.7 86.2, 58.2 84.8, 59.1 83.8',
    fill: 'none',
    stroke: '#A85826',
    strokeWidth: 1.25,
    opacity: 0.72,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 65.0 92.2 L 64.6 89.6 M 61.6 92.4 L 61.6 89.8',
    fill: 'none',
    stroke: COCOA_KNUCKLE,
    strokeWidth: 1.35,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const SLY_FOX: CharacterAppearanceDef = {
  id: 'sly_fox',
  name: 'Sly Fox',
  tagline: 'Fluffy mochi woodland rogue with feathered cocoa paws and a sweeping flame tail',
  icon: 'caro-asercion/fox',
  massClass: 'nimble',
  defaultEyeStyle: 'happy_arcs',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2300,
    breathIntensity: 0.03,
    tailCycleMs: 1500,
    tailWagDeg: 12,
    earSwayDeg: 9,
    idleTiltDeg: 2.2,
  },
  personality: {
    tempoScale: 1.15,
    squashElasticity: 1.02,
    secondaryStiffness: 1.2,
    secondaryDamping: 0.9,
    idleQuirk: 'fox_alert_flick',
    defaultAdditiveTilt: 2.2,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 35.5, y: 29.5 },
    earFront: { x: 64.5, y: 29.5 },
    armBack: { x: 30, y: 64.5 },
    forearmBack: { x: 31.5, y: 74 },
    armFront: { x: 70, y: 64.5 },
    forearmFront: { x: 68.5, y: 74 },
    legBack: { x: 37.0, y: 83.2 },
    legFront: { x: 63.0, y: 83.2 },
    tail: { x: 73.5, y: 78.0 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  liveArm: {
    // Tapered plush apricot-to-espresso fox paws rooted cleanly outside V-chest ruff (`shoulderDx: 18.6`) + wide outward-sky cheer arc (`114..128°`) clearing BOTH cheek spike & flame tail!
    shoulderDx: 18.6,
    shoulderY: 62.2,
    upperLen: 10.2,
    foreLen: 10.0,
    restUpperDeg: 10,
    restForeDeg: -72,
    shoulderRadius: 3.1,
    elbowRadius: 2.65,
    wristRadius: 2.25,
    tipStyle: 'plush_paw',
    fill: 'primary',
    tipAccentFill: 'marking',
    tipAccentFrac: 0.42,
    strokeWidth: 2.0,
    restPawOpen: 0.36,
    baseOpenDeg: 114,
    maxLiftDeg: 128,
  },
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
