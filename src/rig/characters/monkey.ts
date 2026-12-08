import { MANNEQUIN, MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Monkey — Cheeky Canopy Plush Monkey (Phase 4 Articulated Studio + LiveArmLayer Rig)
 *
 * 100% pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Warm Chestnut Cocoa coat (`#8B5A2B` base, `#A8723E` sunlit highlight, `#6E431E` deeper cel shadow),
 *   creamy Vanilla Peach heart-shaped face mask, inner ear bowls, snout & plump round belly patch
 *   (`#F6DEC2`), sunny Jungle Amber/Gold accents (`#F59E0B`), and warm espresso `#231710` hand-inked
 *   `2.5–3px` contours with ZERO default clothes.
 * - Unmistakable Monkey silhouette (passes `#121212` blind silhouette audit immediately):
 *   1. Big round cupped side-mounted monkey ears (`EAR_BACK`/`EAR_FRONT`, `hat.earMode: 'between'`)
 *      with warm vanilla-peach inner bowls (`frontOnly: true` for clean 360° back turns).
 *   2. Classic heart-shaped cream Mashimaro face mask (`facePlane: true`) + lively curly top head-tuft
 *      crown curl + cute button snout & cheeky smile.
 *   3. Long expressive curly prehensile spiral tail (`TAIL` + centered 360° `TAIL_BACK`) sweeping out
 *      into clear negative space with an open spiral eye readable even in solid `#121212` silhouette.
 *   4. Plump pear torso with round cream belly oval and grounded plush cocoa-and-cream feet.
 *   5. Authors BOTH full Phase-4 2-segment arms + all 6 Klei discrete paw gestures (`wave`, `fist`,
 *      `clap`, `cheek`, `point`, `guard`) AND full `liveArm: LiveArmSpec` (`tipStyle: 'plush_paw'`)
 *      for 60fps UI-thread cubic-Bezier 3D shoulder-arc motion!
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Chestnut Cocoa, Creamy Vanilla Peach & Jungle Amber)      */
/* ========================================================================== */

const MONKEY_INK = '#231710';

const PALETTE = {
  lit: '#A8723E',             // Warm sunlit chestnut-cocoa highlight
  base: '#8B5A2B',            // Signature warm chestnut cocoa monkey coat
  shadow: '#6E431E',          // Deeper roasted-cocoa cel bounce shadow
  secondaryLit: '#FFF3E2',    // Bright warm vanilla-cream highlight
  secondary: '#F6DEC2',       // Creamy vanilla peach face mask, inner ears, snout & belly
  secondaryShadow: '#DFBF9B', // Soft toasted-peach cel shadow
  accent: '#F59E0B',          // Sunny jungle amber/gold accent
  marking: '#6E431E',         // Deeper cocoa fur contour & cuff shade
  cheek: MOCHI_BLUSH,         // Warm dusty-rose plush cheek blush
  iris: MONKEY_INK,
  lidFill: '#F6DEC2',         // Matches creamy vanilla-peach face mask for seamless 3-step blinks!
  darkEyeMask: false,
  stroke: MONKEY_INK,
} as const;

const COCOA_SHADOW = '#6E431E';
const PEACH_SHADOW = '#DFBF9B';
const EAR_BOWL_SHADOW = '#E6C49D';
const MONKEY_PAD_ROSE = '#EFA39A';
const AMBER_SHEEN = '#F59E0B';

const BELLY_GLOW = {
  cx: '50%',
  cy: '42%',
  r: '58%',
  stops: [
    { offset: 0, color: '#FFF7EC', opacity: 0.78 },
    { offset: 0.65, color: '#F6DEC2', opacity: 0.24 },
    { offset: 1, color: '#DFBF9B', opacity: 0 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 40.8,
    eyeSpan: 22,        // Centered warmly inside the two upper heart-arches of the cream mask (39 & 61)
    templeX: 23,        // Eyewear temples bridge cleanly across cheeks onto Monkey's side ears!
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.2,
    bandWidth: 35,      // Hugs smooth domed monkey crown cleanly between side cupped ears!
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 38,
  },
  torso: {
    x: 50,
    y: 72.5,
    width: 56,          // Plump chestnut-cocoa mochi pear torso with round vanilla-peach belly
    height: 31.5,
  },
  handR: {
    x: 65.6,
    y: 81.8,
    angle: 12,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.6,
    scale: 1.0,
    kind: 'panda_smile', // Cheerful cheeky open grin tucked neatly below button snout!
  },
};

/* ========================================================================== */
/* 3. HEAD, LIVELY CURLY CROWN TUFT & HEART-SHAPED CREAM FACE MASK            */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Lively signature curly canopy head-tuft / cowlick rising playfully above crown (`y = 14.4..22.4`)
  // Compact enough to tuck cleanly beneath all 17 Style Store hats while popping in bare & #121212 silhouette!
  {
    kind: 'path',
    d: 'M 45.4 22.6 C 44.6 17.6, 48.2 14.0, 52.8 14.8 C 55.6 15.4, 56.0 17.8, 53.6 19.0 C 56.2 19.0, 57.0 21.0, 54.6 22.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Plump round 54.4u warm chestnut-cocoa mochi monkey head (`x=22.8..77.2, y=21.2..58.2`)
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.2 21.2, 76.2 29.4, 77.2 41.8 C 77.8 51.8, 66.8 58.2, 50 58.2 C 33.2 58.2, 22.2 51.8, 22.8 41.8 C 23.8 29.4, 35.8 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Seamless fill bridge uniting curly crown tuft into skull so no hard inner line cuts off the cowlick!
  {
    kind: 'path',
    d: 'M 46.8 22.4 C 46.6 19.2, 49.0 16.4, 52.0 16.6 C 53.6 16.8, 54.0 18.4, 52.4 19.6 C 54.0 19.8, 54.8 21.2, 53.4 22.6 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Subtle sunny jungle-amber sunlit rim glow along upper crown & curly tuft
  {
    kind: 'rim',
    d: 'M 36.8 25.6 C 41.2 23.4, 46.8 22.8, 52.6 23.4',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 1.9,
    opacity: 0.34,
  },
  {
    kind: 'rim',
    d: 'M 47.4 18.2 C 48.6 16.2, 50.8 15.6, 52.8 16.0',
    stroke: AMBER_SHEEN,
    strokeWidth: 1.4,
    opacity: 0.42,
  },
];

// Volumetric warm chestnut-cocoa back-of-head with curly crown tuft for crisp 360° spins!
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 45.4 22.6 C 44.6 17.6, 48.2 14.0, 52.8 14.8 C 55.6 15.4, 56.0 17.8, 53.6 19.0 C 56.2 19.0, 57.0 21.0, 54.6 22.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 50 21.2 C 64.2 21.2, 76.2 29.4, 77.2 41.8 C 77.8 51.8, 66.8 58.2, 50 58.2 C 33.2 58.2, 22.2 51.8, 22.8 41.8 C 23.8 29.4, 35.8 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 46.8 22.4 C 46.6 19.2, 49.0 16.4, 52.0 16.6 C 53.6 16.8, 54.0 18.4, 52.4 19.6 C 54.0 19.8, 54.8 21.2, 53.4 22.6 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Lower rear nape bounce shadow
  {
    kind: 'path',
    d: 'M 29.0 52.0 C 38.0 57.2, 62.0 57.2, 71.0 52.0 C 62.0 55.4, 38.0 55.4, 29.0 52.0 Z',
    fill: COCOA_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 36.8 25.6 C 41.2 23.4, 46.8 22.8, 52.6 23.4',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 1.9,
    opacity: 0.32,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Classic heart-shaped creamy Vanilla Peach (`#F6DEC2`) Mashimaro monkey face mask!
  // Locked to `facePlane: true` so it tracks smoothly with eyes/mouth on 3/4 yaw and hides on 360° back view.
  {
    kind: 'path',
    d: 'M 50 32.4 C 46.6 27.6, 36.2 26.8, 30.8 32.2 C 26.0 36.8, 25.0 43.4, 27.4 49.0 C 30.8 55.0, 39.4 57.0, 50 57.0 C 60.6 57.0, 69.2 55.0, 72.6 49.0 C 75.0 43.4, 74.0 36.8, 69.2 32.2 C 63.8 26.8, 53.4 27.6, 50 32.4 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
    facePlane: true,
  },
  // Warm toasted-peach chin bounce shadow nestled cleanly inside lower heart mask
  {
    kind: 'path',
    d: 'M 32.4 53.8 C 39.6 56.8, 60.4 56.8, 67.6 53.8 C 60.4 55.6, 39.6 55.6, 32.4 53.8 Z',
    fill: PEACH_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
    facePlane: true,
  },
  // Delicate warm amber-gold inner forehead highlight dots right above brow arches
  {
    kind: 'ellipse',
    cx: 39.2,
    cy: 31.4,
    rx: 2.2,
    ry: 0.9,
    fill: AMBER_SHEEN,
    opacity: 0.22,
    transform: 'rotate(-14 39.2 31.4)',
    skipInSilhouette: true,
    facePlane: true,
  },
  {
    kind: 'ellipse',
    cx: 60.8,
    cy: 31.4,
    rx: 2.2,
    ry: 0.9,
    fill: AMBER_SHEEN,
    opacity: 0.22,
    transform: 'rotate(14 60.8 31.4)',
    skipInSilhouette: true,
    facePlane: true,
  },
];

/* ========================================================================== */
/* 4. BIG ROUND CUPPED MONKEY EARS (SIDE-MOUNTED, 'between' HATS!)            */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Big round cupped left monkey ear (`cx=20.2, cy=37.8`, outer edge reaches x=12.0!)
  // Deeply rooted into left temple so ear wiggles pivot smoothly with ZERO gap!
  {
    kind: 'ellipse',
    cx: 20.2,
    cy: 37.8,
    rx: 8.2,
    ry: 8.6,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.85,
    transform: 'rotate(-8 20.2 37.8)',
  },
  // Warm creamy Vanilla Peach cupped inner ear bowl (`frontOnly: true` -> solid cocoa rear ears in 360° back view!)
  {
    kind: 'ellipse',
    cx: 19.6,
    cy: 38.2,
    rx: 5.1,
    ry: 5.5,
    fill: 'secondary',
    stroke: 'none',
    transform: 'rotate(-8 19.6 38.2)',
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Soft inner ear cup shadow crescent for 2.5D depth
  {
    kind: 'path',
    d: 'M 16.0 40.6 C 17.6 43.2, 21.2 43.6, 23.2 41.2 C 21.0 42.2, 18.0 41.8, 16.0 40.6 Z',
    fill: EAR_BOWL_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Classic curved monkey inner-ear helix tick
  {
    kind: 'path',
    d: 'M 17.6 35.8 C 20.0 36.2, 21.0 38.4, 19.4 40.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Mirrored big round cupped right monkey ear (`cx=79.8, cy=37.8`, outer edge reaches x=88.0!)
  {
    kind: 'ellipse',
    cx: 79.8,
    cy: 37.8,
    rx: 8.2,
    ry: 8.6,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.85,
    transform: 'rotate(8 79.8 37.8)',
  },
  {
    kind: 'ellipse',
    cx: 80.4,
    cy: 38.2,
    rx: 5.1,
    ry: 5.5,
    fill: 'secondary',
    stroke: 'none',
    transform: 'rotate(8 80.4 38.2)',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 84.0 40.6 C 82.4 43.2, 78.8 43.6, 76.8 41.2 C 79.0 42.2, 82.0 41.8, 84.0 40.6 Z',
    fill: EAR_BOWL_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 82.4 35.8 C 80.0 36.2, 79.0 38.4, 80.6 40.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Cute Monkey Button Nose, Nostrils & Cheeky Snout Puff)   */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Soft ivory-vanilla muzzle puff highlight behind nose & grin
  {
    kind: 'ellipse',
    cx: 50,
    cy: 45.6,
    rx: 6.4,
    ry: 3.1,
    fill: '#FFF3E2',
    opacity: 0.56,
    skipInSilhouette: true,
  },
  // Cute broad button monkey snout bridge with twin dark espresso nostrils
  {
    kind: 'path',
    d: 'M 47.4 44.3 C 47.4 43.2, 52.6 43.2, 52.6 44.3 C 52.6 45.6, 51.0 46.3, 50 46.3 C 49.0 46.3, 47.4 45.6, 47.4 44.3 Z',
    fill: '#4A2E1A',
    stroke: 'stroke',
    strokeWidth: 1.35,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 48.7,
    cy: 44.8,
    r: 0.62,
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 51.3,
    cy: 44.8,
    r: 0.62,
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 49.4,
    cy: 43.8,
    rx: 0.95,
    ry: 0.42,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.55,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. LONG EXPRESSIVE CURLY PREHENSILE SPIRAL TAIL (UNMISTAKABLE SILHOUETTE!) */
/* ========================================================================== */

const TAIL_SPIRAL_D =
  'M 72.2 80.4 C 80.6 83.0, 89.8 79.2, 92.8 70.6 C 95.4 62.8, 93.0 53.0, 86.4 52.2 C 80.6 51.4, 77.2 56.6, 79.2 61.6 C 80.8 65.4, 85.8 65.8, 87.6 62.2 C 88.6 60.2, 87.2 58.2, 85.4 58.6';

const TAIL: readonly RigShapeSpec[] = [
  // Thick espresso outer contour defining the bold prehensile spiral silhouette (stays crisp & open in #121212!)
  {
    kind: 'path',
    d: TAIL_SPIRAL_D,
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 5.8,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Warm Chestnut Cocoa inner tail body
  {
    kind: 'path',
    d: TAIL_SPIRAL_D,
    fill: 'none',
    stroke: 'primary',
    strokeWidth: 2.8,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  // Subtle sunlit warm highlight along the upper curl arc
  {
    kind: 'rim',
    d: 'M 92.2 68.8 C 94.4 62.0, 92.2 54.0, 86.6 52.8',
    stroke: '#C58A52',
    strokeWidth: 1.0,
    opacity: 0.55,
  },
  // Cheeky warm jungle-amber highlight pip on curled prehensile tail tip
  {
    kind: 'circle',
    cx: 85.6,
    cy: 58.6,
    r: 1.25,
    fill: AMBER_SHEEN,
    opacity: 0.34,
    skipInSilhouette: true,
  },
];

const TAIL_BACK_SPIRAL_D =
  'M 50.0 81.4 C 58.2 83.8, 68.4 80.0, 71.8 71.8 C 74.6 64.6, 72.0 55.6, 65.8 55.0 C 60.4 54.4, 57.4 59.4, 59.4 63.8 C 61.0 67.2, 65.4 67.4, 67.0 64.2';

// Centered 360° back-view curly prehensile monkey tail for smooth `happy_zoomies_spin` turnarounds!
const TAIL_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: TAIL_BACK_SPIRAL_D,
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 5.8,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: TAIL_BACK_SPIRAL_D,
    fill: 'none',
    stroke: 'primary',
    strokeWidth: 2.8,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. PLUMP PEAR TORSO WITH ROUND CREAM BELLY OVAL & GROUNDED PLUSH FEET      */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump 56u warm chestnut-cocoa mochi pear body with domed upper neck arch (`y=49.4` tucked behind chin!)
  {
    kind: 'path',
    d: 'M 30.8 55.2 C 22.0 62.0, 19.6 75.2, 24.4 83.8 C 28.8 88.6, 38.4 89.6, 50 89.6 C 61.6 89.6, 71.2 88.6, 75.6 83.8 C 80.4 75.2, 78.0 62.0, 69.2 55.2 C 63.0 49.4, 37.0 49.4, 30.8 55.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft warm deeper-cocoa flank bounce shadows
  {
    kind: 'path',
    d: 'M 23.6 70.0 C 21.2 78.0, 25.0 85.4, 32.6 87.8 C 28.0 83.4, 26.2 76.8, 27.0 70.4 Z',
    fill: COCOA_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 76.4 70.0 C 78.8 78.0, 75.0 85.4, 67.4 87.8 C 72.0 83.4, 73.8 76.8, 73.0 70.4 Z',
    fill: COCOA_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Soft cast shadow beneath chin (`frontOnly: true`)
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 18.8,
    ry: 3.8,
    fill: COCOA_SHADOW,
    opacity: 0.24,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Plump round creamy Vanilla Peach belly patch (`x=35.4..64.6` — leaves generous cocoa flank for seamless LiveArm shoulder welds!)
  {
    kind: 'ellipse',
    cx: 50,
    cy: 73.0,
    rx: 14.6,
    ry: 12.6,
    fill: 'secondary',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 71.8,
    rx: 13.4,
    ry: 11.2,
    radialGradient: BELLY_GLOW,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Soft warm toasted-peach lower belly shadow crescent (`frontOnly: true`)
  {
    kind: 'path',
    d: 'M 39.2 82.8 C 44.2 86.2, 55.8 86.2, 60.8 82.8 C 55.8 84.8, 44.2 84.8, 39.2 82.8 Z',
    fill: PEACH_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // 360° back-view warm nape shadow & lower rump shading (`backOnly: true`)
  {
    kind: 'path',
    d: 'M 33.4 55.8 C 41.8 60.4, 58.2 60.4, 66.6 55.8 C 61.6 62.6, 38.4 62.6, 33.4 55.8 Z',
    fill: COCOA_SHADOW,
    opacity: 0.32,
    skipInSilhouette: true,
    backOnly: true,
  },
  {
    kind: 'path',
    d: 'M 30.8 84.6 C 40.4 88.8, 59.6 88.8, 69.2 84.6 C 59.6 87.2, 40.4 87.2, 30.8 84.6 Z',
    fill: COCOA_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
    backOnly: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 7B. PHASE-4 ROUNDED-SHOULDER 2-SEGMENT ARMS + ALL 6 KLEI PAW GESTURES      */
/* -------------------------------------------------------------------------- */

function buildMonkeyUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder S = (30.4, 63.8) / (69.6, 63.8) -> Elbow E = (31.6, 73.4) / (68.4, 73.4)
  const sx = 50 + side * 19.6;
  const ex = 50 + side * 18.4;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 63.8, r: 4.35, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.5)} 64.8 L ${xe(-3.5)} 73.4 A 3.7 3.7 0 0 ${side > 0 ? 0 : 1} ${xe(3.7)} 73.4 L ${x(4.0)} 63.4 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 73.4, r: 3.7, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.3)} 65.6 C ${x(3.8)} 68.4, ${xe(3.9)} 71.0, ${xe(3.7)} 73.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.2,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.3)} 68.2 C ${xe(-3.4)} 70.2, ${xe(-3.6)} 71.8, ${xe(-3.5)} 73.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.5,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

function buildMonkeyForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (31.6, 73.4) / (68.4, 73.4) -> Creamy vanilla-peach monkey paw P = (34.4, 81.8) / (65.6, 81.8)
  const ex = 50 + side * 18.4;
  const px = 50 + side * 15.6;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 73.4, r: 3.65, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.6)} 73.2 C ${x(3.6)} 76.4, ${xp(3.8)} 79.4, ${xp(3.2)} 81.6 L ${xp(-3.2)} 81.6 C ${xp(-3.8)} 79.2, ${x(-3.6)} 76.2, ${x(-3.5)} 73.2 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    // Creamy vanilla-peach monkey hand cuff wrapping lower wrist smoothly
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 78.2 Q ${xp(0)} 79.0 ${xp(3.6)} 78.0 L ${xp(3.4)} 81.6 L ${xp(-3.4)} 81.6 Z`,
      fill: 'secondary',
      skipInSilhouette: true,
    },
    {
      kind: 'path',
      d: `M ${x(3.6)} 73.4 C ${x(3.65)} 76.4, ${xp(3.8)} 79.2, ${xp(3.4)} 80.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.45)} 74.0 C ${x(-3.6)} 76.6, ${xp(-3.7)} 79.2, ${xp(-3.4)} 80.8`,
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
        d: `M ${xp(-3.7)} 79.8 C ${xp(-5.5)} 81.4, ${xp(-4.5)} 84.8, ${xp(-2.2)} 84.2 C ${xp(-1.4)} 86.0, ${xp(1.4)} 86.0, ${xp(2.2)} 84.2 C ${xp(4.3)} 85.0, ${xp(5.5)} 82.2, ${xp(3.7)} 79.8 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 82.2, rx: 2.1, ry: 1.4, fill: MONKEY_PAD_ROSE, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 79.8 C ${xp(-5.2)} 81.4, ${xp(-4.4)} 85.0, ${xp(-1.6)} 85.2 L ${xp(2.2)} 85.2 C ${xp(4.6)} 85.0, ${xp(5.2)} 81.8, ${xp(3.6)} 79.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.35,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-3.4)} 81.4 C ${xp(-1.2)} 82.2, ${xp(0.4)} 81.8, ${xp(1.2)} 80.8 M ${xp(0.2)} 84.4 L ${xp(0.4)} 82.4 M ${xp(2.2)} 84.2 L ${xp(2.2)} 82.4`,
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
        cx: xp(-0.5),
        cy: 82.2,
        rx: 4.5,
        ry: 3.0,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
      },
      { kind: 'ellipse', cx: xp(-0.5), cy: 82.4, rx: 2.15, ry: 1.35, fill: MONKEY_PAD_ROSE, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-3.8)} 79.8 C ${xp(-5.2)} 82.2, ${xp(-3.0)} 85.4, ${xp(0.4)} 85.2 C ${xp(3.6)} 85.0, ${xp(5.0)} 82.2, ${xp(3.4)} 79.8 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.4)} 84.4 L ${xp(-1.2)} 82.4 M ${xp(1.2)} 84.4 L ${xp(1.2)} 82.4`,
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
      // Cheeky 3rd-card pointing monkey finger!
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 79.8 C ${xp(-4.6)} 82.0, ${xp(-3.4)} 84.4, ${xp(-1.2)} 84.2 L ${xp(-0.9)} 88.2 C ${xp(-0.7)} 89.6, ${xp(1.3)} 89.6, ${xp(1.5)} 88.0 L ${xp(1.7)} 84.0 C ${xp(4.0)} 83.8, ${xp(4.6)} 81.6, ${xp(3.4)} 79.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.4)} 82.0 Q ${xp(-0.6)} 82.8 ${xp(0.8)} 82.2`,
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
        d: `M ${xp(-4.0)} 79.8 L ${xp(-4.4)} 84.2 C ${xp(-4.2)} 86.0, ${xp(3.0)} 86.0, ${xp(3.6)} 84.0 L ${xp(4.0)} 79.8 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.6)} 84.8 L ${xp(-1.6)} 82.4 M ${xp(0.8)} 84.8 L ${xp(0.8)} 82.4`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.2,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': plump creamy vanilla-peach monkey paw tucked softly by belly!
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 79.8 C ${xp(-4.2)} 83.4, ${xp(-2.2)} 86.0, ${xp(0.2)} 86.0 C ${xp(2.6)} 86.0, ${xp(4.2)} 83.4, ${xp(3.4)} 79.8 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.5)} 80.4 C ${xp(-4.0)} 83.4, ${xp(-2.2)} 86.0, ${xp(0.2)} 86.0 C ${xp(2.6)} 86.0, ${xp(4.2)} 83.4, ${xp(3.4)} 80.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.3)} 85.4 L ${xp(-1.1)} 83.4 M ${xp(1.1)} 85.4 L ${xp(1.1)} 83.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.2,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildMonkeyUpperArm(-1);
const ARM_FRONT = buildMonkeyUpperArm(1);
const FOREARM_BACK = buildMonkeyForearm(-1, 'rest');
const FOREARM_FRONT = buildMonkeyForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildMonkeyForearm(-1, 'wave'),
  fist: buildMonkeyForearm(-1, 'fist'),
  clap: buildMonkeyForearm(-1, 'clap'),
  cheek: buildMonkeyForearm(-1, 'cheek'),
  point: buildMonkeyForearm(-1, 'point'),
  guard: buildMonkeyForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildMonkeyForearm(1, 'wave'),
  fist: buildMonkeyForearm(1, 'fist'),
  clap: buildMonkeyForearm(1, 'clap'),
  cheek: buildMonkeyForearm(1, 'cheek'),
  point: buildMonkeyForearm(1, 'point'),
  guard: buildMonkeyForearm(1, 'guard'),
};

/* -------------------------------------------------------------------------- */
/* 7C. GROUNDED PLUSH COCOA & VANILLA-PEACH MONKEY FEET (GROUND Y = 91.5)     */
/* -------------------------------------------------------------------------- */

// Extended-root seamless Pass-1/Pass-2 stepping monkey feet anchored neatly inside cocoa hips!
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 32.0 81.8 C 33.8 80.0, 40.0 80.4, 42.2 83.2 C 43.2 85.8, 43.2 89.2, 42.0 91.4 C 40.6 93.2, 32.6 93.2, 30.6 91.2 C 29.2 89.4, 30.0 85.6, 32.0 81.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  // Creamy vanilla-peach monkey foot-toes cap (`frontOnly: true` -> clean cocoa heels in 360° back view!)
  {
    kind: 'path',
    d: 'M 30.6 87.6 C 33.4 85.8, 39.6 85.8, 42.4 87.6 C 42.6 89.8, 41.8 91.6, 40.2 92.4 C 37.8 93.0, 34.2 93.0, 32.0 92.2 C 30.6 91.2, 30.2 89.4, 30.6 87.6 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 34.4 92.0 L 34.8 89.4 M 37.8 92.2 L 37.8 89.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.3,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 68.0 81.8 C 66.2 80.0, 60.0 80.4, 57.8 83.2 C 56.8 85.8, 56.8 89.2, 58.0 91.4 C 59.4 93.2, 67.4 93.2, 69.4 91.2 C 70.8 89.4, 70.0 85.6, 68.0 81.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 69.4 87.6 C 66.6 85.8, 60.4 85.8, 57.6 87.6 C 57.4 89.8, 58.2 91.6, 59.8 92.4 C 62.2 93.0, 65.8 93.0, 68.0 92.2 C 69.4 91.2, 69.8 89.4, 69.4 87.6 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 65.6 92.0 L 65.2 89.4 M 62.2 92.2 L 62.2 89.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.3,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const MONKEY: CharacterAppearanceDef = {
  id: 'monkey',
  name: 'Monkey',
  tagline: 'Cheeky canopy trickster with big cupped ears, a curly prehensile tail, and a 3rd-card grin',
  icon: 'lorc/monkey',
  massClass: 'nimble',
  defaultEyeStyle: 'cozy_dots',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1780,
    breathIntensity: 0.04,
    tailCycleMs: 920,
    tailWagDeg: 14,
    earSwayDeg: 8,
    idleTiltDeg: 2.5,
  },
  personality: {
    tempoScale: 1.15,
    squashElasticity: 1.16,
    secondaryStiffness: 1.12,
    secondaryDamping: 0.84,
    idleQuirk: 'monkey_tail_swing',
    defaultAdditiveTilt: 1.4,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 25.0, y: 37.8 },
    earFront: { x: 75.0, y: 37.8 },
    armBack: { x: 30.4, y: 63.8 },
    forearmBack: { x: 31.6, y: 73.4 },
    armFront: { x: 69.6, y: 63.8 },
    forearmFront: { x: 68.4, y: 73.4 },
    legBack: { x: 36.2, y: 83.4 },
    legFront: { x: 63.8, y: 83.4 },
    tail: { x: 73.2, y: 79.4 },
  },
  liveArm: {
    // Warm chestnut-cocoa (`primary`) arms with creamy vanilla-peach (`secondary`) plush paw mitts & `#231710` outline!
    // Rooted cleanly inside the cocoa flank (`shoulderDx: 18.8`) outside the round cream belly oval (`rx = 14.6`).
    shoulderDx: 18.8,
    shoulderY: 62.6,
    upperLen: 9.8,
    foreLen: 9.4,
    restUpperDeg: 14,
    restForeDeg: -14,
    shoulderRadius: 3.25,
    elbowRadius: 2.95,
    wristRadius: 2.65,
    tipStyle: 'plush_paw',
    fill: 'primary',
    tipAccentFill: 'secondary',
    tipAccentFrac: 0.38,
    strokeWidth: MOCHI_STROKE.limb,
    showPalmPad: true,
    restPawOpen: 0.38,
    baseOpenDeg: 106,
    maxLiftDeg: 132,
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.28 },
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
