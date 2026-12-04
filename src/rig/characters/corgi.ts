import { MANNEQUIN, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

/**
 * Corgi — Fluffy Wide Radar-Ear Mochi Pup (Phase 4 Articulated Studio Rig)
 *
 * Preserves 100% of our 9.0/10 Ref #09 portrait likeness while upgrading full-body acting:
 * - Broad white vertical forehead blaze (`12.8u`), plump radar ears with warm peach hollows
 *   & 3-step fluff notches, wide golden sitting haunches, and lush multi-tuft white chest floof!
 * - Volumetric golden `HEAD_BACK` with white nape tuft for crisp 360° spins!
 * - Seamless rounded shoulder-capped 2-segment gesturing arms with crisp white-socked
 *   stubby pup paws + 6 Klei paw gestures (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`),
 *   with `sockets.handR` glued directly to the right white-socked paw tip!
 * - Grounded white-socked hind paws (`LEG_BACK`/`LEG_FRONT`) + hyper/bouncy `PersonalityProfile`!
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Golden-Butterscotch, Plush Cream & Dusty Peach)           */
/* ========================================================================== */

const PALETTE = {
  lit: '#F5C27D',             // Warm sunlit butterscotch highlight
  base: '#E8A85B',            // Cozy muted golden-fawn corgi coat
  shadow: '#CC863B',          // Warm honey-caramel cel shadow
  secondaryLit: '#FFFDF7',    // Soft ivory cream highlight
  secondary: '#FAF3E6',       // Plush cream blaze, chest floof & white socks
  secondaryShadow: '#E7DAC2', // Gentle parchment shadow
  accent: '#8299B8',          // Muted vintage slate-blue accent
  marking: '#E9B5A8',         // Fuller warm dusty-peach inner ears
  cheek: '#E48F88',           // Warm dusty rose blush
  iris: MOCHI_INK,
  lidFill: '#E8A85B',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CEL_SHADOW = '#C67E36';
const CREAM_SHADOW = '#DCC9AA';

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.2,
    eyeSpan: 22,        // Cleanly flanking Corgi's broad white vertical blaze (39 & 61)
    templeX: 23,
    rightTempleX: 77,
    angle: 0,
    eyeRadius: 4.7,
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
    width: 38,
  },
  torso: {
    x: 50,
    y: 70.6,
    width: 60,          // Wide round golden sitting haunches — clears seated white hind paws under Explorer Vest!
    height: 28.5,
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
    y: 47.6,
    scale: 1.04,
    kind: 'canine',     // Ref #09 big joyful curved 'w' smile!
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Softer Double-Tuft Cheeks + Broad 12.8u White Blaze)   */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Closed unbroken plump 58u corgi head with soft double-tuft cheeks (x=21..79) -> ZERO unstroked chin leak on peak recoil!
  {
    kind: 'path',
    d: 'M 50 21.5 C 63.8 21.5, 72.6 29.2, 74.6 39 C 77.6 41.4, 79 42.8, 78.6 43.8 L 76.4 45.4 C 78.4 46.8, 78.8 47.8, 78 48.6 C 72.6 55, 62.8 58.2, 50 58.2 C 37.2 58.2, 27.4 55, 22 48.6 C 21.2 47.8, 21.6 46.8, 23.6 45.4 L 21.4 43.8 C 21 42.8, 22.4 41.4, 25.4 39 C 27.4 29.2, 36.2 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft matte inset sunlit forehead rim highlight (`y >= 24.8, opacity: 0.22`)
  {
    kind: 'rim',
    d: 'M 38.4 26.2 C 42.4 24.8, 48.0 24.6, 53.6 25.2',
    strokeWidth: 1.9,
    opacity: 0.22,
  },
];

// Volumetric warm golden-fawn double-tuft back-of-head for real 360° Happy Zoomies spins (`|headYaw| > 0.86`)
// Solid warm golden coat all the way to the neck contour (ZERO pale front-muzzle sliver in back view!)
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.5 C 63.8 21.5, 72.6 29.2, 74.6 39 C 77.6 41.4, 79 42.8, 78.6 43.8 L 76.4 45.4 C 78.4 46.8, 78.8 47.8, 78 48.6 C 72.6 55, 62.8 58.2, 50 58.2 C 37.2 58.2, 27.4 55, 22 48.6 C 21.2 47.8, 21.6 46.8, 23.6 45.4 L 21.4 43.8 C 21 42.8, 22.4 41.4, 25.4 39 C 27.4 29.2, 36.2 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 28 52.4 C 36.5 57.0, 63.5 57.0, 72 52.4 C 63.5 55.2, 36.5 55.2, 28 52.4 Z',
    fill: CEL_SHADOW,
    opacity: 0.28,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 38.4 26.2 C 42.4 24.8, 48.0 24.6, 53.6 25.2',
    strokeWidth: 1.9,
    opacity: 0.22,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Broad iconic white vertical forehead blaze (~12.8u wide!) flaring cleanly into full white cheeks (ref #09!)
  {
    kind: 'path',
    d: 'M 43.6 22.6 C 44.8 29.2, 44.4 38.2, 40.4 44.5 C 33.8 47.4, 27 48, 23.4 47.8 C 28.2 54.0, 37.8 57.0, 50 57.0 C 62.2 57.0, 71.8 54.0, 76.6 47.8 C 73 48, 66.2 47.4, 59.6 44.5 C 55.6 38.2, 55.2 29.2, 56.4 22.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 31 54.2 C 38.5 57.2, 61.5 57.2, 69 54.2 C 61.5 56.0, 38.5 56.0, 31 54.2 Z',
    fill: CREAM_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Smooth Rounded-Base Deep-Rooted Radar Ears -> 0 Pain Shelf!)      */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Smooth rounded inward-curving base tucked deep inside skull (`31.8..43.2`) so even `-28°` pain ear-splay stays 100% tangent with the temple (ZERO 90° box shelf!)
  {
    kind: 'path',
    d: 'M 32.2 40.6 C 27.6 38.0, 24.4 33.8, 22.0 29.2 C 17.0 21.8, 17.4 12.2, 24.4 10.6 C 32.0 9.2, 39.8 17.2, 43.2 26.8 C 44.0 33.8, 39.8 40.8, 32.2 40.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Fuller warm dusty-peach inner ear oval (`frontOnly: true` -> solid golden ears in 360° back view!)
  {
    kind: 'path',
    d: 'M 28.0 31.8 C 22.2 23.6, 22.6 14.4, 27.0 13.4 C 31.8 12.4, 37.4 19.2, 39.6 26.2 Z',
    fill: 'marking',
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Crisp 3-step inner ear fluff notch seated cleanly inside peach hollow (`frontOnly: true`)
  {
    kind: 'path',
    d: 'M 28.2 28.6 L 31.2 26.8 L 29.8 25.6 L 33.4 24.6 L 32.0 23.4 L 35.8 24.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 67.8 40.6 C 72.4 38.0, 75.6 33.8, 78.0 29.2 C 83.0 21.8, 82.6 12.2, 75.6 10.6 C 68.0 9.2, 60.2 17.2, 56.8 26.8 C 56.0 33.8, 60.2 40.8, 67.8 40.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Fuller warm dusty-peach inner ear oval (`frontOnly: true`)
  {
    kind: 'path',
    d: 'M 72.0 31.8 C 77.8 23.6, 77.4 14.4, 73.0 13.4 C 68.2 12.4, 62.6 19.2, 60.4 26.2 Z',
    fill: 'marking',
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Crisp 3-step inner ear fluff notch seated cleanly inside peach hollow (`frontOnly: true`)
  {
    kind: 'path',
    d: 'M 71.8 28.6 L 68.8 26.8 L 70.2 25.6 L 66.6 24.6 L 68.0 23.4 L 64.2 24.0',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Plump Rounded Espresso Puppy Nose + Neutral Chin Dimple) */
/* ========================================================================== */

const SNOUT_OVERLAY: CharacterAppearanceDef['parts']['snoutOverlay'] = (ctx) => [
  {
    kind: 'path',
    d: 'M 46.8 44.4 C 46.8 43.1, 53.2 43.1, 53.2 44.4 C 53.2 46.1, 51.1 47.4, 50 47.4 C 48.9 47.4, 46.8 46.1, 46.8 44.4 Z',
    fill: 'stroke',
    skipInSilhouette: true,
  },
  // Adorable Ref #09 curved chin dimple strictly on closed-smile neutral/confident poses (never collides with open mouths!)
  ...(ctx.emotion === 'neutral' || ctx.emotion === 'confident' || ctx.emotion === 'focused'
    ? [
        {
          kind: 'path' as const,
          d: 'M 47.6 53.2 Q 50 54.5 52.4 53.2',
          fill: 'none' as const,
          stroke: CREAM_SHADOW,
          strokeWidth: 1.65,
          lineCap: 'round' as const,
          skipInSilhouette: true,
        },
      ]
    : []),
];

/* ========================================================================== */
/* 6. TAIL (Deeply-Inset Fluffy Corgi Pom-Pom + Centered 360° Back Pom-Pom!)  */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Plush butterscotch-and-cream pom-pom anchored deeply (`x=73.0`) while showing >= 5.5u of golden-cream puff outside the right hip (ZERO black-nub collapse or wag flicker!)
  {
    kind: 'circle',
    cx: 79.2,
    cy: 78.2,
    r: 6.1,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
  {
    kind: 'circle',
    cx: 80.8,
    cy: 76.9,
    r: 3.1,
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

// Fluffy centered golden-and-cream Corgi butt pom-pom tail for 360° back view (`happy_zoomies_spin f13–f23`)!
const TAIL_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 50,
    cy: 77.6,
    r: 6.2,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
  {
    kind: 'circle',
    cx: 50,
    cy: 76.4,
    r: 3.1,
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 45.8 80.6 C 48.2 82.8, 51.8 82.8, 54.2 80.6 C 51.8 81.6, 48.2 81.6, 45.8 80.6 Z',
    fill: CEL_SHADOW,
    opacity: 0.4,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. WIDE 64U SITTING HAUNCHES, LUSH CHEST FLOOF & LIGHT-CREASED SOCKS       */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Wide round 64u golden sitting Corgi haunches with domed upper neck arch (`y=49.0`) safely tucked behind chin on recoil & spins!
  {
    kind: 'path',
    d: 'M 30.8 55.5 C 21 62.5, 17.6 76, 22.8 84.5 C 27.8 89.4, 38.2 90.4, 50 90.4 C 61.8 90.4, 72.2 89.4, 77.2 84.5 C 82.4 76, 79 62.5, 69.2 55.5 C 63.0 49.0, 37.0 49.0, 30.8 55.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 22.4 70.5 C 19.6 78.8, 24 86.2, 32 88.6 C 27 83.8, 25 77.2, 26 70.8 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 77.6 70.5 C 80.4 78.8, 76 86.2, 68 88.6 C 73 83.8, 75 77.2, 74 70.8 Z',
    fill: CEL_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Authentic 360° back-view soft lower rump contour shade (`backOnly: true` -> lush solid golden Corgi coat from behind!)
  {
    kind: 'path',
    d: 'M 30 85.0 C 40 89.2, 60 89.2, 70 85.0 C 60 87.6, 40 87.6, 30 85.0 Z',
    fill: CEL_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
    backOnly: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 20,
    ry: 4.2,
    fill: CEL_SHADOW,
    opacity: 0.18,
    skipInSilhouette: true,
    frontOnly: true,
  },
  // Lush jagged multi-tuft white chest floof (`frontOnly: true`, sculpted `x=34.2..65.8` at upper shoulders so golden `liveArm` welds cleanly!)
  {
    kind: 'path',
    d: 'M 34.4 56.6 C 32.0 63.5, 32.8 71.2, 35.4 74.2 L 37.2 72.2 C 38.4 79.4, 42.4 84.8, 46 85.8 L 47.6 84.2 C 49.2 86.6, 50.8 86.6, 52.4 84.2 L 54 85.8 C 57.6 84.8, 61.6 79.4, 62.8 72.2 L 64.6 74.2 C 67.2 71.2, 68.0 63.5, 65.6 56.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
    frontOnly: true,
  },
  {
    kind: 'path',
    d: 'M 41 85.2 C 45 87.6, 55 87.6, 59 85.2 C 55 86.4, 45 86.4, 41 85.2 Z',
    fill: CREAM_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* -------------------------------------------------------------------------- */
/* 7B. SEAMLESS ROUNDED-SHOULDER 2-SEGMENT ARMS + WHITE-SOCK PAW GESTURES     */
/* -------------------------------------------------------------------------- */

const PUP_PAD_PINK = '#F0A4A0';

function buildCorgiUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Tucked FLUSH inside Ref #09's wide golden sitting haunches (zero side bulge!):
  // Shoulder S = (30, 64.5) left / (70, 64.5) right -> Elbow E = (31.5, 74) / (68.5, 74)
  const sx = 50 + side * 20;
  const ex = 50 + side * 18.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 64.5, r: 4.5, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-3.7)} 65.4 L ${xe(-3.6)} 74.0 A 3.8 3.8 0 0 ${side > 0 ? 0 : 1} ${xe(3.8)} 74.0 L ${x(4.1)} 64.0 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 74, r: 3.8, fill: 'primary', stroke: 'none' },
    // Clean outer seated-leg line + delicate inner chest-floof crease (restores exact 9.0/10 R3 Ref #09 silhouette!)
    {
      kind: 'path',
      d: `M ${x(3.4)} 66.2 C ${x(3.9)} 69.0, ${xe(4.0)} 71.6, ${xe(3.8)} 74.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.2,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.4)} 68.8 C ${xe(-3.5)} 70.8, ${xe(-3.7)} 72.4, ${xe(-3.6)} 74.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.5,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

function buildCorgiForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (31.5, 74) / (68.5, 74) -> Crisp white-socked paw P = (34.8, 82.8) / (65.2, 82.8)
  const ex = 50 + side * 18.5;
  const px = 50 + side * 15.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const wristBase: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 74, r: 3.75, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(3.7)} 73.8 C ${x(3.7)} 77.2, ${xp(3.9)} 80.2, ${xp(3.3)} 82.6 L ${xp(-3.3)} 82.6 C ${xp(-3.9)} 80.0, ${x(-3.7)} 77.0, ${x(-3.6)} 73.8 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    // Crisp white sock cuff wrapping lower wrist cleanly!
    {
      kind: 'path',
      d: `M ${xp(-3.7)} 79.0 Q ${xp(0)} 79.8 ${xp(3.7)} 78.8 L ${xp(3.5)} 82.6 L ${xp(-3.5)} 82.6 Z`,
      fill: 'secondary',
      skipInSilhouette: true,
    },
    {
      kind: 'path',
      d: `M ${x(3.7)} 74.0 C ${x(3.75)} 77.0, ${xp(3.9)} 79.8, ${xp(3.5)} 81.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-3.55)} 74.6 C ${x(-3.7)} 77.2, ${xp(-3.8)} 79.8, ${xp(-3.5)} 81.6`,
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
        d: `M ${xp(-3.8)} 80.6 C ${xp(-5.6)} 82.2, ${xp(-4.6)} 85.4, ${xp(-2.4)} 84.8 C ${xp(-1.6)} 86.6, ${xp(1.4)} 86.6, ${xp(2.2)} 84.8 C ${xp(4.4)} 85.6, ${xp(5.6)} 82.8, ${xp(3.8)} 80.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      { kind: 'ellipse', cx: px, cy: 82.8, rx: 2.1, ry: 1.45, fill: PUP_PAD_PINK, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.2)} 80.6 C ${xp(-5.4)} 82.2, ${xp(-4.6)} 85.8, ${xp(-1.6)} 86.0 L ${xp(2.2)} 86.0 C ${xp(4.8)} 85.8, ${xp(5.4)} 82.6, ${xp(3.8)} 80.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.4,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-3.6)} 82.2 C ${xp(-1.4)} 83.0, ${xp(0.4)} 82.6, ${xp(1.2)} 81.6 M ${xp(0.2)} 85.2 L ${xp(0.4)} 83.2 M ${xp(2.4)} 85.0 L ${xp(2.4)} 83.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.3,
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
        cy: 83.0,
        rx: 4.5,
        ry: 3.1,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
      },
      { kind: 'ellipse', cx: xp(-0.5), cy: 83.2, rx: 2.2, ry: 1.4, fill: PUP_PAD_PINK, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    return [
      ...wristBase,
      {
        kind: 'path',
        d: `M ${xp(-4.0)} 80.6 C ${xp(-5.4)} 83.0, ${xp(-3.2)} 86.2, ${xp(0.4)} 86.0 C ${xp(3.8)} 85.8, ${xp(5.2)} 83.0, ${xp(3.6)} 80.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.6)} 85.2 L ${xp(-1.4)} 83.2 M ${xp(1.2)} 85.2 L ${xp(1.2)} 83.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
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
        d: `M ${xp(-3.8)} 80.6 C ${xp(-4.8)} 82.8, ${xp(-3.6)} 85.2, ${xp(-1.4)} 85.0 L ${xp(-1.0)} 88.8 C ${xp(-0.8)} 90.2, ${xp(1.4)} 90.2, ${xp(1.6)} 88.6 L ${xp(1.8)} 84.8 C ${xp(4.2)} 84.6, ${xp(4.8)} 82.4, ${xp(3.6)} 80.4 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.2,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-2.6)} 82.8 Q ${xp(-0.8)} 83.6 ${xp(0.8)} 83.0`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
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
        d: `M ${xp(-4.2)} 80.6 L ${xp(-4.6)} 85.0 C ${xp(-4.4)} 86.8, ${xp(3.2)} 86.8, ${xp(3.8)} 84.8 L ${xp(4.2)} 80.6 Z`,
        fill: 'secondary',
        stroke: 'stroke',
        strokeWidth: 2.3,
        lineJoin: 'round',
      },
      {
        kind: 'path',
        d: `M ${xp(-1.8)} 85.8 L ${xp(-1.8)} 83.2 M ${xp(0.8)} 85.8 L ${xp(0.8)} 83.2`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': cozy crisp white-socked seated Corgi front paw framing lush white chest floof (Ref #09!)
  return [
    ...wristBase,
    {
      kind: 'path',
      d: `M ${xp(-3.8)} 80.6 C ${xp(-4.4)} 84.4, ${xp(-2.4)} 87.2, ${xp(0.2)} 87.2 C ${xp(2.8)} 87.2, ${xp(4.4)} 84.4, ${xp(3.6)} 80.6 Z`,
      fill: 'secondary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(-3.6)} 81.2 C ${xp(-4.2)} 84.4, ${xp(-2.2)} 87.2, ${xp(0.2)} 87.2 C ${xp(2.8)} 87.2, ${xp(4.4)} 84.4, ${xp(3.6)} 81.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.35,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-1.4)} 86.6 L ${xp(-1.2)} 84.4 M ${xp(1.2)} 86.6 L ${xp(1.2)} 84.4`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 1.25,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildCorgiUpperArm(-1);
const ARM_FRONT = buildCorgiUpperArm(1);
const FOREARM_BACK = buildCorgiForearm(-1, 'rest');
const FOREARM_FRONT = buildCorgiForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildCorgiForearm(-1, 'wave'),
  fist: buildCorgiForearm(-1, 'fist'),
  clap: buildCorgiForearm(-1, 'clap'),
  cheek: buildCorgiForearm(-1, 'cheek'),
  point: buildCorgiForearm(-1, 'point'),
  guard: buildCorgiForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildCorgiForearm(1, 'wave'),
  fist: buildCorgiForearm(1, 'fist'),
  clap: buildCorgiForearm(1, 'clap'),
  cheek: buildCorgiForearm(1, 'cheek'),
  point: buildCorgiForearm(1, 'point'),
  guard: buildCorgiForearm(1, 'guard'),
};

// Deeply-seated plump white-socked Corgi hind paws (`cx=32.0/68.0, cy=86.8, ry=4.4`) -> 100% firmly anchored to sitting haunches even at peak `-11.5°` stumble leans (`dramatic_oops f003–f006`)!
const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 32.0,
    cy: 86.8,
    rx: 6.6,
    ry: 4.4,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
  {
    kind: 'ellipse',
    cx: 32.0,
    cy: 86.8,
    rx: 6.6,
    ry: 4.4,
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.2,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 29.4 88.6 L 30.0 86.4 M 32.2 89.0 L 32.4 86.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'ellipse',
    cx: 68.0,
    cy: 86.8,
    rx: 6.6,
    ry: 4.4,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
  {
    kind: 'ellipse',
    cx: 68.0,
    cy: 86.8,
    rx: 6.6,
    ry: 4.4,
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.2,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 70.6 88.6 L 70.0 86.4 M 67.8 89.0 L 67.6 86.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
    frontOnly: true,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const CORGI: CharacterAppearanceDef = {
  id: 'corgi',
  name: 'Corgi',
  tagline: 'Fluffy star-eyed pup with giant radar ears, white socks, and zoomie hops',
  icon: 'delapouite/sitting-dog',
  massClass: 'nimble',
  defaultEyeStyle: 'star_eyes',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1720,
    breathIntensity: 0.044,
    tailCycleMs: 560,
    tailWagDeg: 20,
    earSwayDeg: 10,
    idleTiltDeg: 2.6,
  },
  personality: {
    tempoScale: 1.12,
    squashElasticity: 1.14,
    secondaryStiffness: 1.14,
    secondaryDamping: 0.86,
    idleQuirk: 'corgi_double_bounce',
    defaultAdditiveTilt: 1.0,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 36.2, y: 31.2 },
    earFront: { x: 63.8, y: 31.2 },
    armBack: { x: 30, y: 63.5 },
    forearmBack: { x: 31.5, y: 73 },
    armFront: { x: 70, y: 63.5 },
    forearmFront: { x: 68.5, y: 73 },
    legBack: { x: 33.0, y: 85.0 },
    legFront: { x: 67.0, y: 85.0 },
    tail: { x: 74.2, y: 78.5 },
  },
  liveArm: {
    shoulderDx: 19.6,
    shoulderY: 62.8,
    upperLen: 9.8,
    foreLen: 9.4,
    shoulderRadius: 3.35,
    elbowRadius: 3.1,
    wristRadius: 2.85,
    fill: 'primary',
    tipAccentFill: 'secondary',
    tipAccentFrac: 0.4,
    tipStyle: 'plush_paw',
    strokeWidth: MOCHI_STROKE.limb,
    baseOpenDeg: 112,
    maxLiftDeg: 130,
    restUpperDeg: 18,
    restForeDeg: -10,
    restPawOpen: 0.35,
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
