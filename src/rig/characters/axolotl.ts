import { MANNEQUIN, MOCHI_INK } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Axolotl — Dreamy Pastel Mochi Water Sprite (Replaces Pelican)
 *
 * Front-facing Mashimaro / mochi axolotl matching reference #08: soft sakura-pink
 * pill-round head with glossy angled forehead highlight pill, 3 feathered coral
 * gill fronds radiating symmetrically from each side (leaving the top crown wide
 * open for hats!), hypnotic spiral swirl eyes, wide gentle `:3` salamander smile,
 * plump pastel pear belly, cute 3-fingered salamander hands, stubby standing feet,
 * and a soft translucent-looking feathered aquatic tail fin!
 */

/* ========================================================================== */
/* 1. PALETTE (Dreamy Pastel Sakura-Pink & Dusty Coral Fronds)                */
/* ========================================================================== */

const PALETTE = {
  lit: '#FFE3E8',             // Soft sunlit pastel sakura highlight
  base: '#FAD1D7',            // Dreamy pastel blossom-pink body & head
  shadow: '#E7B0BA',          // Soft warm rose cel shadow
  secondaryLit: '#F6B4B8',    // Sunlit dusty coral frond highlight
  secondary: '#EA9296',       // Signature warm dusty-coral feathered gill fronds
  secondaryShadow: '#CE7379', // Deep muted coral shadow
  accent: '#FFF5F6',          // Glossy pale-pink crown highlight pill
  marking: '#FFE8EC',         // Pale blossom-pink central gill stalks
  cheek: '#EB958E',           // Warm rosy cheek blush ovals
  iris: MOCHI_INK,
  lidFill: '#FAD1D7',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const ROSE_SHADOW = '#E1A4B0';

/* ========================================================================== */
/* 2. SOCKETS (Unified Front-Facing Mochi Mannequin Alignment)                */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.5,
    eyeSpan: 21,        // Wide dreamy spacing for Axolotl's spiral swirl eyes
    templeX: 28,        // Left head oval silhouette at eye level
    rightTempleX: 72,   // Right head oval silhouette at eye level
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.8,
    bandWidth: 32,      // Smooth dome crown wide open while 6 coral gills flare from sides!
    angle: 0,
    earMode: 'behind',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 31,
  },
  torso: {
    x: 50,
    y: 71.5,
    width: 41,          // Plump pastel pear salamander body inside shared envelope
    height: 31,
  },
  handR: {
    x: 75,
    y: 71,
    angle: 12,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.2,
    scale: 1.05,
    kind: 'mammal',     // Gentle wide wavy salamander smile (no nose button, ref #08!)
  },
};

/* ========================================================================== */
/* 3. HEAD & GLOSSY HIGHLIGHT PILL                                            */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump wide pill-oval pastel-pink axolotl head (crown y=21.8, chin y=58.2, x=26.8..73.2)
  {
    kind: 'ellipse',
    cx: 50,
    cy: 40,
    rx: 23.2,
    ry: 18.2,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
  },
  // Soft rose cel-shadow crescent along lower-right cheek curve
  {
    kind: 'path',
    d: 'M 33.5 53.2 C 41 57.6, 61.5 57.5, 68.5 51.2 C 71.5 47.8, 72 42.8, 71.8 39.2 C 70.5 47.2, 62 54.6, 50 55.2 C 42 55.5, 36.8 54.6, 33.5 53.2 Z',
    fill: ROSE_SHADOW,
    opacity: 0.45,
    skipInSilhouette: true,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Signature glossy angled pale-pink oval highlight pill on upper-left crown (ref #08!)
  {
    kind: 'ellipse',
    cx: 41.4,
    cy: 26.8,
    rx: 4.3,
    ry: 1.9,
    fill: 'accent',
    opacity: 0.92,
    transform: 'rotate(-22 41.4 26.8)',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 47.2,
    cy: 24.7,
    r: 0.85,
    fill: 'accent',
    opacity: 0.85,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. SIGNATURE 3 FEATHERED CORAL GILL FRONDS PER SIDE (earBack / earFront)   */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Top-left lush feathered coral gill frond sweeping wide up-left (ref #08!)
  {
    kind: 'path',
    d: 'M 31.8 31.2 C 30.4 25, 25 16.5, 18.8 14 C 15.8 13.6, 15.2 18.2, 17.8 22.2 L 16 23.2 C 17.6 26.8, 21.2 29.6, 23.4 30.6 L 21.8 32.2 C 25 34.4, 28.8 34.6, 31 34 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.3,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 30.8 32.4 Q 24.8 25.2 18.6 17.4 Q 23.8 26.4 29.4 33.4 Z',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 1.2,
    skipInSilhouette: true,
  },
  // Middle-left widest plush feathered coral gill frond fanning boldly horizontally left
  {
    kind: 'path',
    d: 'M 28.4 36.8 C 22.4 32, 13.8 29.2, 8.8 30.8 C 6.8 32.2, 8.6 36.8, 12.2 38.8 L 10.2 40.4 C 13 43.2, 17.8 44, 21 43.4 L 20.2 45 C 23.8 45.6, 27 44.2, 28.4 42.4 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.3,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 28.2 39.6 Q 19.6 37.5 11.2 33.6 Q 19.2 39.2 27.8 41.2 Z',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 1.2,
    skipInSilhouette: true,
  },
  // Lower-left lush feathered coral gill frond fanning outward and slightly down-left
  {
    kind: 'path',
    d: 'M 28.8 44.4 C 23.5 45, 16.5 47.4, 13.5 50.6 C 12.8 53, 16.8 54.4, 20.6 53.2 L 20.4 54.8 C 24 54.4, 27.6 51.8, 30 48.6 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.2,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 29 46.4 Q 22.6 48.6 16.2 50.8 Q 22.8 49.8 29.2 47.8 Z',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Top-right lush feathered coral gill frond sweeping wide up-right (ref #08!)
  {
    kind: 'path',
    d: 'M 68.2 31.2 C 69.6 25, 75 16.5, 81.2 14 C 84.2 13.6, 84.8 18.2, 82.2 22.2 L 84 23.2 C 82.4 26.8, 78.8 29.6, 76.6 30.6 L 78.2 32.2 C 75 34.4, 71.2 34.6, 69 34 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.3,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 69.2 32.4 Q 75.2 25.2 81.4 17.4 Q 76.2 26.4 70.6 33.4 Z',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 1.2,
    skipInSilhouette: true,
  },
  // Middle-right widest plush feathered coral gill frond fanning boldly horizontally right
  {
    kind: 'path',
    d: 'M 71.6 36.8 C 77.6 32, 86.2 29.2, 91.2 30.8 C 93.2 32.2, 91.4 36.8, 87.8 38.8 L 89.8 40.4 C 87 43.2, 82.2 44, 79 43.4 L 79.8 45 C 76.2 45.6, 73 44.2, 71.6 42.4 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.3,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 71.8 39.6 Q 80.4 37.5 88.8 33.6 Q 80.8 39.2 72.2 41.2 Z',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 1.2,
    skipInSilhouette: true,
  },
  // Lower-right lush feathered coral gill frond fanning outward and slightly down-right
  {
    kind: 'path',
    d: 'M 71.2 44.4 C 76.5 45, 83.5 47.4, 86.5 50.6 C 87.2 53, 83.2 54.4, 79.4 53.2 L 79.6 54.8 C 76 54.4, 72.4 51.8, 70 48.6 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.2,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 71 46.4 Q 77.4 48.6 83.8 50.8 Q 77.2 49.8 70.8 47.8 Z',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 1.1,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Soft Aquatic Feathered Salamander Tail Fin)                       */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Translucent-styled soft coral outer aquatic fin ridge
  {
    kind: 'path',
    d: 'M 66.5 81.5 C 75.5 83.5, 86.2 79, 88.8 72.8 C 89.2 70.2, 84.8 68.5, 79 71.2 C 74.5 73.2, 70.2 75.2, 66.8 75.8 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
  // Inner pastel-pink core tail tapering smoothly into the coral fin
  {
    kind: 'path',
    d: 'M 67 80.2 C 74.5 80.8, 82.8 77.2, 85.2 73 C 81.2 74.2, 74.2 76, 67.2 76.8 Z',
    fill: 'primary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. BODY, 3-FINGERED SALAMANDER HANDS & STUBBY FEET                         */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Chubby smooth pastel-pink pear salamander body (x=30..70, y=56..87)
  {
    kind: 'path',
    d: 'M 36.2 56 C 30.2 63.5, 29.2 75.5, 33.8 83.2 C 37.2 87, 43.2 87.8, 50 87.8 C 56.8 87.8, 62.8 87, 66.2 83.2 C 70.8 75.5, 69.8 63.5, 63.8 56 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Soft rose chin-cast shadow band along upper chest (ref #08 exact shading!)
  {
    kind: 'path',
    d: 'M 36.5 57.5 C 42 61.8, 58 61.8, 63.5 57.5 C 61.2 63, 38.8 63, 36.5 57.5 Z',
    fill: ROSE_SHADOW,
    opacity: 0.58,
    skipInSilhouette: true,
  },
  // Soft rose cel-shadow crescent curving along lower belly & right hip
  {
    kind: 'path',
    d: 'M 63.8 61.5 C 68.5 68.5, 68 78.8, 63.2 83.8 C 58.2 86.8, 43.5 87.2, 37.5 84.5 C 48.5 85.8, 60.5 83.2, 64 74.8 C 65.5 70.2, 65 65.2, 63.8 61.5 Z',
    fill: ROSE_SHADOW,
    opacity: 0.42,
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT cute chubby 3-fingered salamander arm curving gently onto tummy (ref #08!)
  {
    kind: 'path',
    d: 'M 35.8 61.5 C 33.2 65.8, 34.5 71.2, 38.8 74.2 C 40.5 75.2, 42.2 74.2, 41.8 72.8 C 43.4 73.4, 44.8 72, 43.8 70.6 C 45.2 70.5, 45.6 68.8, 43.8 67.8 C 41.8 66.8, 40.2 64.5, 39.2 61.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineJoin: 'round',
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT cute chubby 3-fingered salamander arm curving gently onto tummy (ref #08!)
  {
    kind: 'path',
    d: 'M 64.2 61.5 C 66.8 65.8, 65.5 71.2, 61.2 74.2 C 59.5 75.2, 57.8 74.2, 58.2 72.8 C 56.6 73.4, 55.2 72, 56.2 70.6 C 54.8 70.5, 54.4 68.8, 56.2 67.8 C 58.2 66.8, 59.8 64.5, 60.8 61.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineJoin: 'round',
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT cute stubby standing axolotl leg & tiny flat foot (ref #08!)
  {
    kind: 'path',
    d: 'M 35.8 82.8 L 36.8 89.2 C 36.2 90.8, 37.4 91.6, 40.2 91.6 C 42.8 91.6, 44.2 90.8, 44.2 89.4 L 44.6 83.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 38.4 90.8 L 38.8 89.6 M 41.2 91 L 41.2 89.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.3,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT cute stubby standing axolotl leg & tiny flat foot (ref #08!)
  {
    kind: 'path',
    d: 'M 64.2 82.8 L 63.2 89.2 C 63.8 90.8, 62.6 91.6, 59.8 91.6 C 57.2 91.6, 55.8 90.8, 55.8 89.4 L 55.4 83.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 58.8 91 L 58.8 89.6 M 61.6 90.8 L 61.2 89.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.3,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const AXOLOTL: CharacterAppearanceDef = {
  id: 'axolotl',
  name: 'Axolotl',
  tagline: 'Dreamy pastel water sprite with spiral eyes and feathered coral gills',
  icon: 'caro-asercion/axolotl',
  massClass: 'standard',
  defaultEyeStyle: 'spiral_swirl',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2800,
    breathIntensity: 0.03,
    tailCycleMs: 2000,
    tailWagDeg: 10,
    earSwayDeg: 7,
    idleTiltDeg: 1.8,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 29, y: 39 },
    earFront: { x: 71, y: 39 },
    tail: { x: 67, y: 78 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.38 },
  parts: {
    head: HEAD,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    armFront: ARM_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
