import { MANNEQUIN, MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type {
  CharacterAppearanceDef,
  PawGestureId,
  RigCharacterId,
  RigCharacterName,
  RigShapeSpec,
} from '../types';

/**
 * Prism Frog — Glass-Bellied Opalescent Mint-Teal & Soft-Lavender Mochi Treefrog (Phase 4 Studio Rig)
 *
 * Pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Mint-teal (`#66C9B8`) blending softly into dreamy periwinkle-lavender (`#BEB9EC`) cheeks & flanks,
 *   luminous opalescent pastel glass belly (`#ECFAFF`) with delicate translucent prism-sheen facets,
 *   wide happy wavy frog smile, rosy oval cheeks, and zero default clothes!
 * - Iconic twin rounded frog crown-bumps in `EAR_BACK`/`EAR_FRONT` (`hat.earMode: 'between'`) for an
 *   unmistakable `#121212` treefrog silhouette while keeping eyes strictly on the shared `y=40.2` socket line!
 * - Volumetric opalescent `HEAD_BACK` with crystalline back-of-head prism sheen for crisp 360° spins!
 * - Seamless 2-segment mint-lavender arms ending in cute 3-toed webbed sticky-pad treefrog paws across
 *   all 6 Klei paw gestures (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`) + webbed frog feet!
 */

/* ========================================================================== */
/* 1. PALETTE & OPALESCENT MINT-TO-LAVENDER PRISM GRADIENTS                   */
/* ========================================================================== */

const PALETTE = {
  lit: '#95E6D8',             // Sunlit crystalline mint-aqua highlight
  base: '#66C9B8',            // Signature mint-teal treefrog body
  shadow: '#A7A6E2',          // Soft opalescent lavender-periwinkle cel bounce
  secondaryLit: '#FFFFFF',    // Pure luminous glass highlight
  secondary: '#ECFAFF',       // Opalescent pastel glass belly
  secondaryShadow: '#CFDDF8', // Soft opalescent periwinkle-aqua sheen
  accent: '#C4B6F5',          // Soft pastel prism-lavender accent
  marking: '#B2ECE2',         // Translucent glossy glass rim & sheen
  cheek: MOCHI_BLUSH,         // Warm dusty-rose plush cheek blush
  iris: MOCHI_INK,
  lidFill: '#66C9B8',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const LAVENDER_SHADOW = '#9EA0DC';
const PRISM_AQUA = '#B4F2EA';
const PRISM_LAVENDER = '#D7C7FA';
const PRISM_PINK = '#FCDCEB';
const PRISM_GOLD = '#FFF2C2';
const STICKY_PAD_FILL = '#B9EFE6';

/** Smooth opalescent mint-teal crown fading into soft dreamy lavender cheeks (concept art exact!) */
const FROG_HEAD_OPAL_GRADIENT = {
  lit: '#8EE4D6',
  base: '#66C9B8',
  shadow: '#C2BEF0',
  x1: '0.5',
  y1: '0.06',
  x2: '0.5',
  y2: '0.98',
  stops: [
    { offset: 0, color: '#8AE2D4' },
    { offset: 0.44, color: '#66C9B8' },
    { offset: 0.78, color: '#9BD2D6' },
    { offset: 1, color: '#C3BEF0' },
  ],
} as const;

/** Smooth opalescent mint-to-lavender torso coat */
const FROG_TORSO_OPAL_GRADIENT = {
  lit: '#83DED0',
  base: '#7ECDC4',
  shadow: '#B9B6EC',
  x1: '0.5',
  y1: '0.0',
  x2: '0.5',
  y2: '1.0',
  stops: [
    { offset: 0, color: '#78D3C4' },
    { offset: 0.45, color: '#95C9D8' },
    { offset: 1, color: '#BBB7EC' },
  ],
} as const;

/** Luminous opalescent glass belly glow */
const PRISM_BELLY_RADIAL = {
  cx: '48%',
  cy: '44%',
  r: '56%',
  stops: [
    { offset: 0, color: '#FFFFFF', opacity: 0.94 },
    { offset: 0.46, color: '#ECFAFF', opacity: 0.88 },
    { offset: 0.78, color: '#DDF3FA', opacity: 0.78 },
    { offset: 1, color: '#D3CEF8', opacity: 0.45 },
  ],
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 40.2,            // Strictly locked inside shared y ∈ [39.5, 44.5] eye band!
    eyeSpan: 24,        // Wide expressive froggy spacing (left 38, right 62; within [22..25])
    templeX: 22,        // Wide plump frog cheek contour
    rightTempleX: 78,
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.6,
    bandWidth: 35,      // Hats nestle cleanly between twin rounded frog crown bumps!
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
    y: 73.0,
    width: 56,          // Plump squishy glass-bellied treefrog pear torso
    height: 31,
  },
  handR: {
    x: 82.8,
    y: 74.2,
    angle: 16,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.2,
    scale: 1.16,
    kind: 'axolotl_wave', // Wide silky happy wavy frog smile!
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Wide Squishy Mint-Lavender Cheeks + Glass Sheen)       */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Wide plump mochi treefrog head (x=20.8..79.2, y=21.8..58.2) with opalescent mint->lavender coat!
  {
    kind: 'path',
    d: 'M 50 22.0 C 64.6 22.0, 75.4 28.4, 77.6 38.6 C 80.2 44.8, 78.6 52.6, 71.8 55.8 C 65.4 58.2, 57.8 58.4, 50 58.4 C 42.2 58.4, 34.6 58.2, 28.2 55.8 C 21.4 52.6, 19.8 44.8, 22.4 38.6 C 24.6 28.4, 35.4 22.0, 50 22.0 Z',
    gradient: FROG_HEAD_OPAL_GRADIENT,
    stroke: 'none',
  },
  // Open outer hand-inked contour curving cleanly around wide frog cheeks & melting at throat
  {
    kind: 'path',
    d: 'M 33.2 56.2 C 25.4 54.0, 20.2 47.2, 22.4 38.6 C 24.6 28.4, 35.4 22.0, 50 22.0 C 64.6 22.0, 75.4 28.4, 77.6 38.6 C 79.8 47.2, 74.6 54.0, 66.8 56.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Soft opalescent pale-aqua lower jaw & chin puff highlighting wide frog smile
  {
    kind: 'path',
    d: 'M 25.0 47.4 Q 37.5 44.4 50 45.6 Q 62.5 44.4 75.0 47.4 C 72.2 54.4, 62.4 57.6, 50 57.6 C 37.6 57.6, 27.8 54.4, 25.0 47.4 Z',
    fill: '#ECFAFF',
    opacity: 0.62,
    skipInSilhouette: true,
  },
  // Soft lavender cel-shadow along lower chin rim
  {
    kind: 'path',
    d: 'M 30.8 54.2 C 39.2 58.0, 60.8 58.0, 69.2 54.2 C 60.8 56.6, 39.2 56.6, 30.8 54.2 Z',
    fill: LAVENDER_SHADOW,
    opacity: 0.42,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 34.4 56.4 C 41.2 58.6, 58.8 58.6, 65.6 56.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    opacity: 0.62,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

// Volumetric opalescent mint-lavender back-of-head with subtle prism diamond facets for 360° spins!
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 22.0 C 64.6 22.0, 75.4 28.4, 77.6 38.6 C 80.2 44.8, 78.6 52.6, 71.8 55.8 C 65.4 58.2, 57.8 58.4, 50 58.4 C 42.2 58.4, 34.6 58.2, 28.2 55.8 C 21.4 52.6, 19.8 44.8, 22.4 38.6 C 24.6 28.4, 35.4 22.0, 50 22.0 Z',
    gradient: FROG_HEAD_OPAL_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Translucent prism-sheen facets shimmering gently across rear crown
  {
    kind: 'polygon',
    points: '50,27.5 58.2,37.8 50,48.0 41.8,37.8',
    fill: PRISM_AQUA,
    opacity: 0.44,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '50,27.5 58.2,37.8 50,37.8',
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.46,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '50,37.8 58.2,37.8 50,48.0',
    fill: PRISM_LAVENDER,
    opacity: 0.42,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '41.8,37.8 50,37.8 50,48.0',
    fill: PRISM_PINK,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 28.6 51.8 C 38.4 57.8, 61.6 57.8, 71.4 51.8 C 61.6 55.6, 38.4 55.6, 28.6 51.8 Z',
    fill: LAVENDER_SHADOW,
    opacity: 0.4,
    skipInSilhouette: true,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Juicy glossy crystal-dew crown highlight pills between the twin frog crown bumps
  {
    kind: 'ellipse',
    cx: 45.6,
    cy: 26.2,
    rx: 4.0,
    ry: 1.65,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.88,
    transform: 'rotate(-10 45.6 26.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 52.6,
    cy: 25.8,
    r: 1.05,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.82,
    skipInSilhouette: true,
  },
  // Delicate opalescent forehead prism shimmer diamond above brow bridge
  {
    kind: 'polygon',
    points: '50,29.4 52.8,32.6 50,35.8 47.2,32.6',
    fill: PRISM_PINK,
    opacity: 0.46,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '50,29.4 52.8,32.6 50,32.6',
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.62,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. TWIN ROUNDED FROG CROWN EYE-BUMPS (`EAR_BACK`/`EAR_FRONT`)              */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Cute rounded mint-teal left frog crown dome (`x=22.4..39.4, y=13.2..28.8`)
  // Creates iconic twin-dome frog silhouette while hats fit cleanly between at x=33..67!
  {
    kind: 'ellipse',
    cx: 30.8,
    cy: 21.8,
    rx: 8.6,
    ry: 7.6,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.85,
    transform: 'rotate(-10 30.8 21.8)',
  },
  // Soft inner opalescent dome sheen + glossy aqua glass bubble highlight
  {
    kind: 'ellipse',
    cx: 30.6,
    cy: 21.2,
    rx: 5.4,
    ry: 4.4,
    fill: PRISM_AQUA,
    opacity: 0.54,
    transform: 'rotate(-10 30.6 21.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 28.4,
    cy: 18.2,
    rx: 2.6,
    ry: 1.35,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.88,
    transform: 'rotate(-24 28.4 18.2)',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Cute rounded mint-teal right frog crown dome (`x=60.6..77.6, y=13.2..28.8`)
  {
    kind: 'ellipse',
    cx: 69.2,
    cy: 21.8,
    rx: 8.6,
    ry: 7.6,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.85,
    transform: 'rotate(10 69.2 21.8)',
  },
  {
    kind: 'ellipse',
    cx: 69.4,
    cy: 21.2,
    rx: 5.4,
    ry: 4.4,
    fill: PRISM_AQUA,
    opacity: 0.54,
    transform: 'rotate(10 69.4 21.2)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 67.2,
    cy: 18.2,
    rx: 2.6,
    ry: 1.35,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.82,
    transform: 'rotate(-18 67.2 18.2)',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Tiny Cute Twin Frog Nostril Dots Above Wide Smile!)      */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 48.0,
    cy: 43.2,
    r: 0.82,
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 52.0,
    cy: 43.2,
    r: 0.82,
    fill: 'stroke',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Clean Symmetrical Front-Facing Treefrog Silhouette — Tucked!)     */
/* ========================================================================== */

// Pure symmetrical front-facing treefrog silhouette (matching concept art & Axolotl!)
const TAIL: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 7. PLUMP OPALESCENT TORSO & LUMINOUS GLASS PRISM-SHEEN BELLY (`#ECFAFF`)   */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump squishy mint-to-lavender treefrog pear torso (`x=22..78, y=55.2..89.6`)
  {
    kind: 'path',
    d: 'M 31.4 55.2 C 23.6 61.6, 21.2 75.0, 25.8 83.8 C 30.2 88.8, 39.0 89.8, 50 89.8 C 61.0 89.8, 69.8 88.8, 74.2 83.8 C 78.8 75.0, 76.4 61.6, 68.6 55.2 Z',
    gradient: FROG_TORSO_OPAL_GRADIENT,
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft lavender cel-shadow crescent along lower-right flank
  {
    kind: 'path',
    d: 'M 70.0 60.2 C 76.2 68.0, 75.8 80.0, 70.0 85.6 C 63.8 89.0, 48.0 89.2, 39.2 88.0 C 53.6 88.0, 65.8 83.8, 69.6 74.6 C 71.2 70.0, 71.2 64.4, 70.0 60.2 Z',
    fill: LAVENDER_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  // Soft under-chin cast shadow
  {
    kind: 'ellipse',
    cx: 50,
    cy: 58.6,
    rx: 19.0,
    ry: 3.6,
    fill: LAVENDER_SHADOW,
    opacity: 0.28,
    skipInSilhouette: true,
  },

  // LUMINOUS OPALESCENT GLASS BELLY (`#ECFAFF`) WITH SOFT PRISM-SHEEN FACETS!
  {
    kind: 'path',
    d: 'M 50 58.8 C 61.2 58.8, 68.4 65.4, 67.8 75.6 C 67.2 83.8, 59.8 87.8, 50 87.8 C 40.2 87.8, 32.8 83.8, 32.2 75.6 C 31.6 65.4, 38.8 58.8, 50 58.8 Z',
    fill: 'secondary',
    stroke: '#BBD7F0',
    strokeWidth: 1.15,
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 50,
    cy: 73.0,
    rx: 17.0,
    ry: 13.6,
    radialGradient: PRISM_BELLY_RADIAL,
    skipInSilhouette: true,
  },
  // Subtle translucent glass-prism facets refracting pastel aqua, lavender, pink & gold!
  {
    kind: 'polygon',
    points: '50,62.0 60.8,69.6 50,74.8 39.2,69.6',
    fill: PRISM_AQUA,
    opacity: 0.28,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '50,74.8 62.6,76.6 55.4,84.8 50,85.4',
    fill: PRISM_LAVENDER,
    opacity: 0.28,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '37.4,76.6 50,74.8 50,85.4 44.6,84.8',
    fill: PRISM_PINK,
    opacity: 0.24,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '50,62.0 56.6,65.6 50,69.8 43.4,65.6',
    fill: PRISM_GOLD,
    opacity: 0.22,
    skipInSilhouette: true,
  },
  // Delicate glass-belly curved specular glint pill + tiny crystal twinkle
  {
    kind: 'rim',
    d: 'M 37.8 67.6 C 40.2 63.4, 44.4 61.2, 49.4 60.8',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 2.0,
    opacity: 0.88,
  },
  {
    kind: 'circle',
    cx: 56.8,
    cy: 66.2,
    r: 1.15,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.85,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 8. SEAMLESS 2-SEGMENT ARMS + WEBBED STICKY-PAD TREEFROG PAW GESTURES       */
/* ========================================================================== */

function buildFrogUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder S = (28.5, 63.8) left / (71.5, 63.8) right -> Elbow E = (22.0, 68.8) / (78.0, 68.8)
  const sx = 50 + side * 21.5;
  const ex = 50 + side * 28.0;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 63.8, r: 4.4, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-2.4)} 60.4 L ${xe(1.8)} 65.0 A 3.9 3.9 0 0 ${side > 0 ? 1 : 0} ${xe(-2.0)} 72.6 L ${x(-3.0)} 67.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 68.8, r: 3.9, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(1.6)} 60.0 C ${x(5.0)} 61.6, ${xe(-0.4)} 63.6, ${xe(2.0)} 65.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 68.4 C ${x(1.2)} 70.2, ${xe(-3.4)} 71.6, ${xe(-1.8)} 72.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.05,
      lineCap: 'round',
    },
  ];
}

function buildFrogForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (22.0, 68.8) / (78.0, 68.8) -> Webbed sticky-pad hand P = (17.2, 74.2) / (82.8, 74.2)
  const ex = 50 + side * 28.0;
  const px = 50 + side * 32.8;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const elbowBridge: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 68.8, r: 3.85, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.4 C ${xp(1.6)} 67.8, ${xp(2.8)} 70.4, ${xp(2.0)} 73.2 L ${xp(-2.4)} 75.2 C ${xp(-3.8)} 73.6, ${x(-2.8)} 73.2, ${x(-1.8)} 72.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.6 C ${xp(1.0)} 67.4, ${xp(2.2)} 69.4, ${xp(2.4)} 71.2`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 72.6 C ${xp(-3.0)} 73.6, ${xp(-3.2)} 74.2, ${xp(-2.6)} 74.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.05,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    const d = `M ${xp(2.4)} 71.2 C ${xp(4.4)} 69.8, ${xp(6.0)} 71.8, ${xp(4.4)} 73.6 C ${xp(7.2)} 75.2, ${xp(5.8)} 78.8, ${xp(2.8)} 78.0 C ${xp(2.4)} 81.0, ${xp(-0.8)} 80.8, ${xp(-1.2)} 78.0 C ${xp(-3.2)} 78.6, ${xp(-4.2)} 76.2, ${xp(-2.6)} 74.8`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.25, lineCap: 'round', lineJoin: 'round' },
      { kind: 'circle', cx: xp(-2.4), cy: 76.6, r: 1.25, fill: STICKY_PAD_FILL, stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true },
      { kind: 'circle', cx: xp(0.8), cy: 79.0, r: 1.3, fill: STICKY_PAD_FILL, stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true },
      { kind: 'circle', cx: xp(4.8), cy: 75.4, r: 1.25, fill: STICKY_PAD_FILL, stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true },
      { kind: 'ellipse', cx: xp(0.6), cy: 75.0, rx: 1.85, ry: 1.3, fill: 'secondary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    const d = `M ${xp(2.4)} 71.2 C ${xp(5.4)} 73.4, ${xp(5.4)} 77.2, ${xp(3.2)} 78.0 L ${xp(0.2)} 78.6 C ${xp(-2.8)} 78.4, ${xp(-4.0)} 76.0, ${xp(-2.6)} 74.8`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
      { kind: 'circle', cx: xp(2.2), cy: 76.2, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      { kind: 'circle', cx: xp(0.0), cy: 76.6, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      {
        kind: 'path',
        d: `M ${xp(-2.0)} 74.2 C ${xp(-0.2)} 74.8, ${xp(1.2)} 74.6, ${xp(2.0)} 73.6`,
        fill: 'none',
        stroke: 'stroke',
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'clap') {
    const d = `M ${xp(2.4)} 71.2 C ${xp(5.4)} 73.4, ${xp(5.0)} 77.6, ${xp(1.0)} 78.0 C ${xp(-2.2)} 78.2, ${xp(-4.0)} 76.2, ${xp(-2.6)} 74.8`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.25, lineCap: 'round', lineJoin: 'round' },
      { kind: 'circle', cx: xp(-2.2), cy: 76.0, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      { kind: 'circle', cx: xp(0.6), cy: 77.0, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      { kind: 'circle', cx: xp(3.4), cy: 75.4, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      { kind: 'ellipse', cx: xp(0.4), cy: 74.6, rx: 1.9, ry: 1.3, fill: 'secondary', skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    const d = `M ${xp(2.4)} 71.2 C ${xp(5.2)} 74.6, ${xp(4.2)} 77.8, ${xp(1.0)} 78.2 C ${xp(-2.2)} 78.4, ${xp(-4.0)} 76.2, ${xp(-2.6)} 74.8`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.25, lineCap: 'round', lineJoin: 'round' },
      { kind: 'circle', cx: xp(-1.0), cy: 76.8, r: 1.0, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      { kind: 'circle', cx: xp(1.4), cy: 77.0, r: 1.0, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      { kind: 'circle', cx: xp(3.2), cy: 75.4, r: 1.0, fill: STICKY_PAD_FILL, skipInSilhouette: true },
    ];
  }

  if (gesture === 'point') {
    const d = `M ${xp(2.4)} 71.2 C ${xp(5.0)} 73.0, ${xp(5.0)} 75.6, ${xp(2.8)} 76.2 L ${xp(4.0)} 80.2 C ${xp(4.4)} 82.0, ${xp(2.2)} 82.8, ${xp(1.6)} 81.2 L ${xp(-0.2)} 76.8 C ${xp(-2.2)} 77.0, ${xp(-3.8)} 75.8, ${xp(-2.6)} 74.8`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.25, lineCap: 'round', lineJoin: 'round' },
      { kind: 'circle', cx: xp(2.8), cy: 80.8, r: 1.35, fill: STICKY_PAD_FILL, stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true },
    ];
  }

  if (gesture === 'guard') {
    const d = `M ${xp(2.4)} 71.2 L ${xp(4.4)} 76.2 C ${xp(3.8)} 78.6, ${xp(-2.8)} 78.8, ${xp(-3.4)} 76.8 L ${xp(-2.6)} 74.8`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, fill: 'primary', stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.35, lineCap: 'round', lineJoin: 'round' },
      { kind: 'circle', cx: xp(-1.6), cy: 77.2, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      { kind: 'circle', cx: xp(0.8), cy: 77.4, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
      { kind: 'circle', cx: xp(3.0), cy: 76.6, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
    ];
  }

  // Default 'rest': iconic 3-toed webbed sticky-pad treefrog hand resting cutely outward (concept art!)
  return [
    ...elbowBridge,
    {
      kind: 'path',
      d: `M ${xp(2.4)} 71.0 C ${xp(4.2)} 70.6, ${xp(5.8)} 72.2, ${xp(4.6)} 74.0 C ${xp(6.2)} 75.4, ${xp(5.2)} 78.2, ${xp(2.8)} 77.2 C ${xp(2.0)} 79.4, ${xp(-0.8)} 79.2, ${xp(-1.2)} 76.8 C ${xp(-2.6)} 76.8, ${xp(-3.4)} 75.6, ${xp(-2.6)} 74.4 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(2.4)} 71.2 C ${xp(4.2)} 70.6, ${xp(5.8)} 72.2, ${xp(4.6)} 74.0 C ${xp(6.2)} 75.4, ${xp(5.2)} 78.2, ${xp(2.8)} 77.2 C ${xp(2.0)} 79.4, ${xp(-0.8)} 79.2, ${xp(-1.2)} 76.8 C ${xp(-2.2)} 76.8, ${xp(-3.0)} 76.0, ${xp(-2.6)} 74.8`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.3,
      lineCap: 'round',
      lineJoin: 'round',
    },
    // Subtle translucent opalescent sticky-pad toe tips
    { kind: 'circle', cx: xp(3.8), cy: 72.4, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
    { kind: 'circle', cx: xp(4.0), cy: 76.0, r: 1.1, fill: STICKY_PAD_FILL, skipInSilhouette: true },
    { kind: 'circle', cx: xp(0.6), cy: 77.6, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
  ];
}

const ARM_BACK = buildFrogUpperArm(-1);
const ARM_FRONT = buildFrogUpperArm(1);
const FOREARM_BACK = buildFrogForearm(-1, 'rest');
const FOREARM_FRONT = buildFrogForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildFrogForearm(-1, 'wave'),
  fist: buildFrogForearm(-1, 'fist'),
  clap: buildFrogForearm(-1, 'clap'),
  cheek: buildFrogForearm(-1, 'cheek'),
  point: buildFrogForearm(-1, 'point'),
  guard: buildFrogForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildFrogForearm(1, 'wave'),
  fist: buildFrogForearm(1, 'fist'),
  clap: buildFrogForearm(1, 'clap'),
  cheek: buildFrogForearm(1, 'cheek'),
  point: buildFrogForearm(1, 'point'),
  guard: buildFrogForearm(1, 'guard'),
};

/* ========================================================================== */
/* 9. GROUNDED 3-TOED WEBBED STICKY-PAD TREEFROG FEET (Flat on y=91.5)        */
/* ========================================================================== */

const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 36.8, cy: 85.4, r: 4.8, fill: '#B6B6EB', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 31.8 84.4 C 30.8 87.2, 29.8 89.2, 31.2 90.8 C 32.4 91.8, 34.4 91.2, 35.0 90.2 C 35.6 92.0, 38.6 92.0, 39.2 90.2 C 40.2 91.6, 42.4 91.2, 42.6 89.4 C 42.8 87.6, 42.2 85.8, 41.8 84.6 Z',
    fill: '#B6B6EB',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 31.8 84.8 C 30.8 87.2, 29.8 89.2, 31.2 90.8 C 32.4 91.8, 34.4 91.2, 35.0 90.2 C 35.6 92.0, 38.6 92.0, 39.2 90.2 C 40.2 91.6, 42.4 91.2, 42.6 89.4 C 42.8 87.8, 42.4 86.4, 42.0 85.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineCap: 'round',
    lineJoin: 'round',
  },
  { kind: 'circle', cx: 32.6, cy: 89.8, r: 1.0, fill: STICKY_PAD_FILL, skipInSilhouette: true },
  { kind: 'circle', cx: 37.1, cy: 90.4, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
  { kind: 'circle', cx: 40.8, cy: 89.8, r: 1.0, fill: STICKY_PAD_FILL, skipInSilhouette: true },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 63.2, cy: 85.4, r: 4.8, fill: '#B6B6EB', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 68.2 84.4 C 69.2 87.2, 70.2 89.2, 68.8 90.8 C 67.6 91.8, 65.6 91.2, 65.0 90.2 C 64.4 92.0, 61.4 92.0, 60.8 90.2 C 59.8 91.6, 57.6 91.2, 57.4 89.4 C 57.2 87.6, 57.8 85.8, 58.2 84.6 Z',
    fill: '#B6B6EB',
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 68.2 84.8 C 69.2 87.2, 70.2 89.2, 68.8 90.8 C 67.6 91.8, 65.6 91.2, 65.0 90.2 C 64.4 92.0, 61.4 92.0, 60.8 90.2 C 59.8 91.6, 57.6 91.2, 57.4 89.4 C 57.2 87.8, 57.6 86.4, 58.0 85.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineCap: 'round',
    lineJoin: 'round',
  },
  { kind: 'circle', cx: 67.4, cy: 89.8, r: 1.0, fill: STICKY_PAD_FILL, skipInSilhouette: true },
  { kind: 'circle', cx: 62.9, cy: 90.4, r: 1.05, fill: STICKY_PAD_FILL, skipInSilhouette: true },
  { kind: 'circle', cx: 59.2, cy: 89.8, r: 1.0, fill: STICKY_PAD_FILL, skipInSilhouette: true },
];

/* ========================================================================== */
/* 10. EXPORT CHARACTER DEFINITION                                            */
/* ========================================================================== */

export const PRISM_FROG_RIG: CharacterAppearanceDef = {
  id: 'prism_frog' as RigCharacterId,
  name: 'Prism Frog' as RigCharacterName,
  tagline: 'Glass-bellied mint-teal and lavender mochi treefrog with prism facets and sticky-pad paws',
  icon: 'lorc/frog',
  massClass: 'nimble',
  defaultEyeStyle: 'cozy_dots',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1850,
    breathIntensity: 0.044,
    tailCycleMs: 1600,
    tailWagDeg: 8,
    earSwayDeg: 5,
    idleTiltDeg: 2.2,
  },
  personality: {
    tempoScale: 1.12,
    squashElasticity: 1.28,
    secondaryStiffness: 0.96,
    secondaryDamping: 0.84,
    idleQuirk: 'corgi_double_bounce',
    defaultAdditiveTilt: 0.6,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 31, y: 24 },
    earFront: { x: 69, y: 24 },
    armBack: { x: 28.5, y: 63.8 },
    forearmBack: { x: 22.0, y: 68.8 },
    armFront: { x: 71.5, y: 63.8 },
    forearmFront: { x: 78.0, y: 68.8 },
    legBack: { x: 36.8, y: 86.5 },
    legFront: { x: 63.2, y: 86.5 },
    tail: { x: 68, y: 80 },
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
