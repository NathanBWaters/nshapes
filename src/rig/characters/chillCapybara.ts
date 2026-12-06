import { MANNEQUIN, MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Chill Capybara — Warm Caramel-Brown Zen Mochi Capybara (Phase 4 Articulated Studio Rig)
 *
 * Pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Warm caramel-cinnamon plush loaf silhouette (`#A97449`), creamy tan oval boxy capybara snout
 *   patch (`#DEC094`) + matching tan belly arch, serene horizontal `chill_lines` zen eyes, tiny
 *   rounded high-set ears (`hat.earMode: 'between'`), and zero default clothes!
 * - Volumetric caramel `HEAD_BACK` for smooth 360° spins + stubby cozy paws with all 6 Klei
 *   gestures + grounded chunky caramel feet at `y=91.5`!
 */

/* ========================================================================== */
/* 1. PALETTE & CARAMEL CAPYBARA GRADIENTS                                    */
/* ========================================================================== */

const PALETTE = {
  lit: '#C48F62',             // Sunlit caramel-honey highlight
  base: '#A97449',            // Signature warm caramel-brown capybara coat (matching doc ref!)
  shadow: '#85552F',          // Deep roasted-chestnut cel bounce shadow
  secondaryLit: '#F0D9B5',    // Warm biscuit highlight
  secondary: '#DEC094',       // Creamy tan boxy muzzle & belly patch
  secondaryShadow: '#BE9D6D', // Toasted sand cel shadow
  accent: '#8D5C37',          // Cozy neck-fold & inner ear depth
  marking: '#4A2F1C',         // Warm dark-espresso snout nostrils & serene philtrum
  cheek: MOCHI_BLUSH,         // Warm rose cheek blush
  iris: MOCHI_INK,
  lidFill: '#9B673E',
  stroke: MOCHI_INK,
} as const;

const CAPY_SHADOW = '#865630';
const TAN_SHADOW = '#C09F70';

const CAPY_PAW_GRADIENT = {
  lit: '#B98458',
  base: '#A97449',
  shadow: '#8B5B34',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 39.8,            // Iconic wide serene zen slit eyes flanking the tall boxy capybara muzzle!
    eyeSpan: 25,
    templeX: 22,
    rightTempleX: 78,
    angle: 0,
    eyeRadius: 4.1,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 34,      // Hats nestle cleanly between Capybara's tiny cute high-set ears!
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
    y: 73.2,
    width: 61,          // Iconic ultra-chonky pear loaf capybara torso!
    height: 31,
  },
  handR: {
    x: 81.8,
    y: 74.2,
    angle: 14,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 50.8,
    scale: 0.92,
    kind: 'mammal',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Boxy-Cute Capybara Loaf + Tall Creamy-Tan Muzzle!)     */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Signature plump pear-loaf capybara head tapering gently toward crown (`x=21.2..78.8, y=21.2..58.2`)
  {
    kind: 'path',
    d: 'M 50 21.2 C 62.6 21.2, 70.6 26.2, 73.2 35.8 C 76.4 40.6, 78.6 45.4, 77.4 49.8 C 75.2 55.2, 64.6 58.2, 50 58.2 C 35.4 58.2, 24.8 55.2, 22.6 49.8 C 21.4 45.4, 23.6 40.6, 26.8 35.8 C 29.4 26.2, 37.4 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open hand-inked outer contour hugging boxy-cute crown & chubby lower cheeks
  {
    kind: 'path',
    d: 'M 32.0 55.6 C 26.4 53.8, 23.6 52.0, 22.6 49.8 C 21.4 45.4, 23.6 40.6, 26.8 35.8 C 29.4 26.2, 37.4 21.2, 50 21.2 C 62.6 21.2, 70.6 26.2, 73.2 35.8 C 76.4 40.6, 78.6 45.4, 77.4 49.8 C 76.4 52.0, 73.6 53.8, 68.0 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft warm highlight pill on upper-left crown
  {
    kind: 'ellipse',
    cx: 41.4,
    cy: 25.4,
    rx: 4.0,
    ry: 1.55,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.36,
    transform: 'rotate(-16 41.4 25.4)',
    skipInSilhouette: true,
  },
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 62.6 21.2, 70.6 26.2, 73.2 35.8 C 76.4 40.6, 78.6 45.4, 77.4 49.8 C 75.2 55.2, 64.6 58.2, 50 58.2 C 35.4 58.2, 24.8 55.2, 22.6 49.8 C 21.4 45.4, 23.6 40.6, 26.8 35.8 C 29.4 26.2, 37.4 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 29.8 52.8 C 39.2 57.6, 60.8 57.6, 70.2 52.8 C 60.8 55.8, 39.2 55.8, 29.8 52.8 Z',
    fill: CAPY_SHADOW,
    opacity: 0.42,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 38.0 24.6 C 42.4 22.8, 48.0 22.2, 53.6 22.8',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 1.9,
    opacity: 0.32,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Iconic tall creamy-tan oval boxy capybara snout patch (`facePlane: true`, matching doc art!)
  {
    kind: 'path',
    d: 'M 50 37.2 C 57.2 37.2, 62.2 42.6, 61.6 49.2 C 61.0 54.0, 56.4 56.2, 50 56.2 C 43.6 56.2, 39.0 54.0, 38.4 49.2 C 37.8 42.6, 42.8 37.2, 50 37.2 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
    facePlane: true,
  },
  // Cozy warm chin crease & double-chin neck fold (classic chill capybara charm!)
  {
    kind: 'path',
    d: 'M 33.4 55.6 C 40.8 58.8, 59.2 58.8, 66.6 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.65,
    opacity: 0.72,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Tiny Adorable Rounded High-Set Capybara Ears!)                    */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 33.0 26.8 C 29.6 25.0, 29.0 19.8, 32.0 18.2 C 34.8 16.8, 38.2 19.6, 38.6 23.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.65,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 33.4 25.2 C 31.8 23.8, 31.6 21.0, 33.2 20.2 C 34.8 19.6, 36.4 21.2, 36.6 23.4 Z',
    fill: CAPY_SHADOW,
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 67.0 26.8 C 70.4 25.0, 71.0 19.8, 68.0 18.2 C 65.2 16.8, 61.8 19.6, 61.4 23.4 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.65,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 66.6 25.2 C 68.2 23.8, 68.4 21.0, 66.8 20.2 C 65.2 19.6, 63.6 21.2, 63.4 23.4 Z',
    fill: CAPY_SHADOW,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Angled Capybara Teardrop Nostrils + Vertical Philtrum!)  */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Two cute angled dark teardrop nostrils high on the creamy-tan muzzle (exact doc look!)
  {
    kind: 'ellipse',
    cx: 45.8,
    cy: 43.2,
    rx: 1.55,
    ry: 0.9,
    fill: 'stroke',
    transform: 'rotate(30 45.8 43.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 54.2,
    cy: 43.2,
    rx: 1.55,
    ry: 0.9,
    fill: 'stroke',
    transform: 'rotate(-30 54.2 43.2)',
    skipInSilhouette: true,
  },
  // Iconic serene vertical capybara philtrum line leading smoothly into mouth
  {
    kind: 'line',
    x1: 50,
    y1: 45.8,
    x2: 50,
    y2: 50.6,
    stroke: 'stroke',
    strokeWidth: 1.65,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Tiny Cozy Tucked Capybara Rump Curve!)                            */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 73.6 80.2 C 78.0 79.4, 80.4 82.6, 78.8 85.4 C 77.2 87.6, 73.6 87.2, 71.8 85.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 7. ULTRA-CHONKY CARAMEL PEAR-LOAF TORSO & TAN BELLY ARCH                   */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Chonky warm-caramel loaf body (`x=19.2..80.8, y=54.8..90.0`)
  {
    kind: 'path',
    d: 'M 29.4 54.8 C 20.6 62.0, 18.6 76.2, 24.4 84.8 C 29.4 89.2, 38.8 90.0, 50 90.0 C 61.2 90.0, 70.6 89.2, 75.6 84.8 C 81.4 76.2, 79.4 62.0, 70.6 54.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Warm chestnut cel shadow along lower-right flank
  {
    kind: 'path',
    d: 'M 72.2 60.2 C 79.0 68.4, 78.4 81.0, 71.4 86.2 C 64.6 89.4, 48.0 89.6, 38.6 88.2 C 54.4 88.2, 67.6 84.0, 71.8 74.8 C 73.6 70.2, 73.4 64.4, 72.2 60.2 Z',
    fill: CAPY_SHADOW,
    opacity: 0.42,
    skipInSilhouette: true,
  },
  // Warm under-chin shadow crescent connecting head smoothly into plump chest
  {
    kind: 'path',
    d: 'M 33.0 56.6 C 41.6 61.8, 58.4 61.8, 67.0 56.6 C 58.8 60.0, 41.2 60.0, 33.0 56.6 Z',
    fill: CAPY_SHADOW,
    opacity: 0.56,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Cozy warm-tan lower belly dome (`#DEC094`, matching doc capybara!)
  {
    kind: 'path',
    d: 'M 50 69.8 C 59.6 69.8, 66.0 75.8, 65.4 83.2 C 64.8 87.2, 58.6 89.0, 50 89.0 C 41.4 89.0, 35.2 87.2, 34.6 83.2 C 34.0 75.8, 40.4 69.8, 50 69.8 Z',
    fill: 'secondary',
    opacity: 0.94,
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 37.8 85.6 C 43.2 88.6, 56.8 88.6, 62.2 85.6 C 56.6 87.4, 43.4 87.4, 37.8 85.6 Z',
    fill: TAN_SHADOW,
    opacity: 0.55,
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 8. SEAMLESS 2-SEGMENT STUBBY CARAMEL CAPYBARA PAWS + 6 KLEI GESTURES       */
/* ========================================================================== */

function buildCapyUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 22.0;
  const ex = 50 + side * 27.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 64.4, r: 4.5, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-2.4)} 61.0 L ${xe(1.8)} 65.6 A 4.0 4.0 0 0 ${side > 0 ? 1 : 0} ${xe(-2.0)} 73.0 L ${x(-3.0)} 68.0 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 69.2, r: 4.0, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(1.6)} 60.6 C ${x(5.0)} 62.2, ${xe(-0.4)} 64.2, ${xe(2.0)} 66.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 68.8 C ${x(1.2)} 70.6, ${xe(-3.4)} 72.0, ${xe(-1.8)} 73.0`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.1,
      lineCap: 'round',
    },
  ];
}

function buildCapyForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 27.8;
  const px = 50 + side * 31.6;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const elbowBridge: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 69.2, r: 3.95, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.8 C ${xp(1.8)} 68.2, ${xp(3.2)} 70.8, ${xp(2.2)} 73.6 L ${xp(-2.4)} 75.6 C ${xp(-3.8)} 74.2, ${x(-2.8)} 73.4, ${x(-1.8)} 73.0 Z`,
      gradient: CAPY_PAW_GRADIENT,
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(2.0)} 66.0 C ${xp(1.2)} 67.8, ${xp(2.8)} 70.0, ${xp(2.8)} 72.0`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 73.0 C ${xp(-2.8)} 73.8, ${xp(-3.2)} 74.6, ${xp(-2.6)} 75.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.15,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave' || gesture === 'clap') {
    const d = `M ${xp(2.8)} 72.0 C ${xp(5.6)} 74.0, ${xp(5.2)} 77.8, ${xp(2.2)} 78.4 C ${xp(-0.8)} 78.8, ${xp(-4.0)} 76.6, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: CAPY_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: xp(0.6), cy: 75.4, rx: 1.8, ry: 1.25, fill: '#D5A784', skipInSilhouette: true },
    ];
  }

  if (gesture === 'point') {
    const d = `M ${xp(2.8)} 72.0 C ${xp(5.0)} 73.6, ${xp(4.8)} 76.2, ${xp(2.8)} 76.8 L ${xp(3.8)} 80.4 C ${xp(3.6)} 81.8, ${xp(1.8)} 82.2, ${xp(1.0)} 80.6 L ${xp(-0.2)} 77.2 C ${xp(-2.2)} 77.4, ${xp(-3.8)} 76.2, ${xp(-2.6)} 75.2`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: CAPY_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
    ];
  }

  // Plump rounded cozy capybara mitt for rest / fist / cheek / guard!
  const d = `M ${xp(2.8)} 71.8 C ${xp(4.8)} 74.0, ${xp(4.0)} 77.4, ${xp(1.0)} 77.8 C ${xp(-1.4)} 78.2, ${xp(-3.4)} 76.6, ${xp(-2.6)} 75.0`;
  return [
    ...elbowBridge,
    { kind: 'path', d: `${d} Z`, gradient: CAPY_PAW_GRADIENT, stroke: 'none' },
    { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: MOCHI_STROKE.limb, lineCap: 'round', lineJoin: 'round' },
    {
      kind: 'path',
      d: `M ${xp(-0.2)} 77.2 L ${xp(0.0)} 75.2 M ${xp(1.8)} 77.0 L ${xp(1.8)} 75.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.25,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildCapyUpperArm(-1);
const ARM_FRONT = buildCapyUpperArm(1);
const FOREARM_BACK = buildCapyForearm(-1, 'rest');
const FOREARM_FRONT = buildCapyForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildCapyForearm(-1, 'wave'),
  fist: buildCapyForearm(-1, 'fist'),
  clap: buildCapyForearm(-1, 'clap'),
  cheek: buildCapyForearm(-1, 'cheek'),
  point: buildCapyForearm(-1, 'point'),
  guard: buildCapyForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildCapyForearm(1, 'wave'),
  fist: buildCapyForearm(1, 'fist'),
  clap: buildCapyForearm(1, 'clap'),
  cheek: buildCapyForearm(1, 'cheek'),
  point: buildCapyForearm(1, 'point'),
  guard: buildCapyForearm(1, 'guard'),
};

/* ========================================================================== */
/* 9. GROUNDED CHUNKY CARAMEL CAPYBARA FEET (Flat y=91.5)                     */
/* ========================================================================== */

const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 36.8, cy: 85.4, r: 4.9, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 31.0 84.8 C 30.2 89.4, 32.6 91.6, 37.2 91.6 C 41.4 91.6, 43.2 89.6, 42.6 85.0 Z',
    gradient: CAPY_PAW_GRADIENT,
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 31.0 84.8 C 30.2 89.4, 32.6 91.6, 37.2 91.6 C 41.4 91.6, 43.2 89.6, 42.6 85.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 35.0 91.0 L 35.4 89.0 M 38.4 91.2 L 38.4 89.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 63.2, cy: 85.4, r: 4.9, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 69.0 84.8 C 69.8 89.4, 67.4 91.6, 62.8 91.6 C 58.6 91.6, 56.8 89.6, 57.4 85.0 Z',
    gradient: CAPY_PAW_GRADIENT,
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 69.0 84.8 C 69.8 89.4, 67.4 91.6, 62.8 91.6 C 58.6 91.6, 56.8 89.6, 57.4 85.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 65.0 91.0 L 64.6 89.0 M 61.6 91.2 L 61.6 89.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 10. EXPORT CHARACTER DEFINITION                                            */
/* ========================================================================== */

export const CHILL_CAPYBARA_RIG: CharacterAppearanceDef = {
  id: 'chill_capybara',
  name: 'Chill Capybara',
  tagline: 'Ultra-serene caramel-brown mochi capybara with tiny corner ears, boxy tan snout, and blissful zen eyes',
  icon: 'caro-asercion/capybara',
  massClass: 'heavy',
  defaultEyeStyle: 'chill_lines',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2950,
    breathIntensity: 0.032,
    tailCycleMs: 2200,
    tailWagDeg: 6,
    earSwayDeg: 4,
    idleTiltDeg: 1.4,
  },
  personality: {
    tempoScale: 0.86,
    squashElasticity: 1.2,
    secondaryStiffness: 0.82,
    secondaryDamping: 0.94,
    idleQuirk: 'capybara_zen_sway',
    defaultAdditiveTilt: -0.4,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 34, y: 24 },
    earFront: { x: 66, y: 24 },
    armBack: { x: 28.0, y: 64.4 },
    forearmBack: { x: 22.2, y: 69.2 },
    armFront: { x: 72.0, y: 64.4 },
    forearmFront: { x: 77.8, y: 69.2 },
    legBack: { x: 36.8, y: 86.5 },
    legFront: { x: 63.2, y: 86.5 },
    tail: { x: 74, y: 82 },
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
