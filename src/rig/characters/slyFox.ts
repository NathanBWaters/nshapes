import { COLORS } from '@/utils/colors';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Sly Fox — Speed-Combo Woodland Rogue
 *
 * Sleek, narrower vulpine cranium with sharp triangular cheek ruffs, tall
 * charcoal-tipped ears, tapered cream cheek masks, dark-socked stealth paws,
 * and an unmistakable sweeping flame-tipped tail.
 *
 * Socket benchmark: SKINNY HEAD — narrower hatband (24.5) and tight templeX (36)
 * so sunglasses temple arms hug the sleek skull without floating!
 */

/* ========================================================================== */
/* 1. PALETTE (2-Tone Overhead Storybook Lighting)                            */
/* ========================================================================== */

const PALETTE = {
  lit: '#FFA552',             // Sunlit bright fox amber
  base: '#FF7A1A',            // Vibrant vulpine orange-russet
  shadow: '#C2410C',          // Deep russet shadow
  secondaryLit: '#FFFFFF',    // Crisp sunlit white-cream cheeks & tail tip
  secondary: '#FFFBF5',       // Warm cream fur
  secondaryShadow: '#E2CFC0', // Soft shadow cream
  accent: '#FF6B00',          // Blazing combo ember accent
  marking: '#2B2B2B',         // Charcoal rogue ear tips & stealth socks
  cheek: '#FF7169',           // Warm blush
  iris: COLORS.slateCharcoal,
  lidFill: '#FF7A1A',
  darkEyeMask: false,
  stroke: COLORS.slateCharcoal,
} as const;

const TAIL_GRADIENT = {
  lit: '#FFA552',
  base: '#EA580C',
  shadow: '#9A3412',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Sleek Narrow Skull Calibration)                                */
/* ========================================================================== */
// Narrow skull outline at eye level (y=42): left edge = 35.2, right edge = 69.2.
// Sharp cheek ruffs flare below eyes at y=46 (x=28.5 left, x=77 right).
// Head crown at hatband (y=27.5): chord spans x=39.2..63.8 (width ~24.5).

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 54.5,
    y: 42,
    eyeSpan: 15.5,      // Sleeker eye spacing (left ~46.75, right ~62.25)
    templeX: 36,        // Lands cleanly on Fox's sleek left skull edge (35.2)
    rightTempleX: 69.2, // Clean fit for visors/goggles
    angle: 0,
    eyeRadius: 4.0,
  },
  hat: {
    x: 51.5,
    y: 27.5,
    bandWidth: 24.5,    // Narrowest mammal hatband — nestles between tall vulpine ears
    angle: -3,
    earMode: 'between',
  },
  neck: {
    x: 51,
    y: 59,
    width: 19,
  },
  torso: {
    x: 50,
    y: 69.5,
    width: 26,          // Lean agile rogue torso inside shared clothing envelope
    height: 22,
  },
  handR: {
    x: 71,
    y: 71,
    angle: -10,
  },
  back: {
    x: 38.5,
    y: 61,
  },
  mouth: {
    x: 57,
    y: 52.6,
    scale: 0.92,
    kind: 'mammal',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Angular Diamond Skull + Sharp Cheek Ruffs)             */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Sleek tapered diamond vulpine head with iconic lateral cheek ruffs
  {
    kind: 'path',
    d: 'M 51.5 26.5 C 61.5 26.5, 68 32, 69.2 40.8 L 77 46 L 69 51.8 L 56.5 58.5 L 38 52 L 28.5 46 L 35.2 40.8 C 36.4 32, 42.5 26.5, 51.5 26.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.2,
    lineJoin: 'round',
  },
  // Sunlit upper-left forehead rim
  {
    kind: 'rim',
    d: 'M 40.5 31.5 C 44.5 28.2, 50.5 27.6, 56.5 28.8',
    strokeWidth: 2.2,
    opacity: 0.55,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Swept cream cheek masks framing the sleek russet snout bridge
  {
    kind: 'path',
    d: 'M 30.8 46.2 Q 43 44.8 51.8 51.6 L 55.2 57.2 L 38.5 51.3 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 74.8 46.2 Q 66.5 44.8 61.2 51.6 L 57.6 57.2 L 68.2 51.2 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Tall Pointed Charcoal-Tipped Vulpine Ears)                        */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 35 37.2 L 26.5 11.5 L 47 28 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Charcoal ear tip
  {
    kind: 'polygon',
    points: '26.5,11.5 31,21.8 35.6,18.4',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Soft cream inner ear fur
  {
    kind: 'polygon',
    points: '36.2,33 33.8,21.8 43.2,29',
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 68 37.2 L 75.5 12 L 56.5 28 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Charcoal ear tip
  {
    kind: 'polygon',
    points: '75.5,12 71,22.2 66.5,18.8',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Soft cream inner ear fur
  {
    kind: 'polygon',
    points: '66.5,33 68.8,22 59.5,29',
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT & NOSE                                                            */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Sleek dark oval vulpine nose tip
  {
    kind: 'ellipse',
    cx: 57.5,
    cy: 49.0,
    rx: 3.3,
    ry: 2.2,
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 56.4,
    cy: 48.3,
    r: 0.85,
    fill: '#FFFFFF',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Giant Sweeping Flame-Tipped Fox Tail Far Left)                    */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 37.5 77.5 C 21 83.5, 4.5 76.5, 5.5 60.5 C 6.5 49.5, 18 45, 27 52.5 C 32.5 57.5, 34 65, 40 70.5 Z',
    gradient: TAIL_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Iconic jagged white flame tail tip
  {
    kind: 'path',
    d: 'M 5.6 61.2 C 6.6 50.2, 17.5 45.6, 24.2 51.8 L 19.8 56.5 L 23.2 61 L 15.8 63.2 L 17.6 69.8 C 10.2 71.5, 5.6 66.8, 5.6 61.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.2,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. BODY, ARMS & LEGS (Lean Chibi Clothing Envelope + Dark Stealth Socks)   */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Agile tapered torso fitting cleanly inside x=37..63, y=58.5..80.5
  {
    kind: 'path',
    d: 'M 39.5 58.5 C 36.2 64.5, 36.8 76.5, 42 80.5 L 58.5 80.5 C 63.2 76.5, 63.8 65, 60.5 58.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Sunlit upper-left rogue shoulder rim
  {
    kind: 'rim',
    d: 'M 38.5 66 C 39.2 62.2, 41.2 60, 44 59.8',
    strokeWidth: 2.0,
    opacity: 0.5,
  },
  // Jagged fluffy cream chest bib shifted 3/4 right
  {
    kind: 'path',
    d: 'M 45.5 59.5 L 53.5 60.5 L 61.2 59.5 L 59.8 71.5 L 56 68.5 L 53.2 75.5 L 49.5 69.2 L 46.8 71.8 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.0,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 39.5 61.5 C 34.5 62.5, 30.8 67.2, 31 72.2 C 32 75, 36.8 74.5, 40.5 69.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Dark charcoal stealth sock paw
  {
    kind: 'ellipse',
    cx: 31.8,
    cy: 72.8,
    rx: 4.3,
    ry: 3.5,
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 2.4,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 59.8 63 C 64.8 63.5, 69.5 66, 71.5 70 C 70.5 73.8, 65 74.2, 59.8 71.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Dark charcoal stealth sock paw
  {
    kind: 'ellipse',
    cx: 71,
    cy: 71,
    rx: 4.8,
    ry: 3.9,
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 2.4,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 40 78.5 L 39.5 87.5 L 45.8 87.5 L 46.2 78.5 Z',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 2.7,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 42.8,
    cy: 89.2,
    rx: 5.8,
    ry: 3.2,
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 54 78.5 L 54.5 87.5 L 60.8 87.5 L 60.2 78.5 Z',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 2.7,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 58.2,
    cy: 89.2,
    rx: 6.2,
    ry: 3.2,
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 2.5,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const SLY_FOX: CharacterAppearanceDef = {
  id: 'sly_fox',
  name: 'Sly Fox',
  tagline: 'Sleek speed-combo rogue with a blazing flame tail',
  icon: 'caro-asercion/fox',
  massClass: 'nimble',
  motion: {
    breathCycleMs: 2300,
    breathIntensity: 0.028,
    tailCycleMs: 1500,
    tailWagDeg: 16,
    earSwayDeg: 9,
    idleTiltDeg: 2.2,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    earBack: { x: 40, y: 31 },
    earFront: { x: 62, y: 31 },
    tail: { x: 35, y: 74 },
  },
  faceCrop: { cx: 52.5, cy: 36, scale: 1.42 },
  parts: {
    head: HEAD,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    snoutOverlay: SNOUT_OVERLAY,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    armFront: ARM_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
