import { MANNEQUIN, MOCHI_INK } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Panda — Bold Plush Gambler (Replaces Badger)
 *
 * Front-facing Mashimaro / mochi giant panda matching reference #07: warm
 * paper-white round face & belly, plump round charcoal ears, signature tilted
 * charcoal eye patches (`darkEyeMask: true`) framing gleaming white diamond eyes,
 * 3 dusty-rose blush hash marks per cheek, charcoal shoulder saddle & arms, and
 * sitting hind paws showing adorable white paw pads & 3 toe-beans each!
 * (Zero default explorer cap, vest, or neckerchief — all free in Style Store!)
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Paper-White & Muted Charcoal-Slate — Zero Harsh Black)    */
/* ========================================================================== */

const PALETTE = {
  lit: '#FFFFFF',             // Soft warm paper-white highlight
  base: '#FCFBF7',            // Warm storybook ivory-white fur
  shadow: '#EAE4DA',          // Gentle warm cream-gray shadow
  secondaryLit: '#585A64',    // Soft slate-charcoal highlight
  secondary: '#42434A',       // Warm muted panda charcoal ears, patches & limbs
  secondaryShadow: '#2F3036', // Deep cozy charcoal shadow
  accent: '#8D8966',          // Vintage muted explorer olive accent
  marking: '#42434A',         // Tilted oval charcoal eye patches
  cheek: '#B86E6A',           // Warm dusty rose for Panda's 3 blush hash marks
  iris: '#FCFBF7',
  lidFill: '#42434A',
  darkEyeMask: true,          // High-contrast crisp white eyes on dark panda patches!
  stroke: MOCHI_INK,
} as const;

const PAPER_SHADOW = '#E6DFD4';

/* ========================================================================== */
/* 2. SOCKETS (Unified Front-Facing Mochi Mannequin Alignment)                */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.5,
    eyeSpan: 22,        // Wide spacing centered inside Panda's tilted eye patches (39 & 61)
    templeX: 28,        // Left cheek silhouette at eye level
    rightTempleX: 72,   // Right cheek silhouette at eye level
    angle: 0,
    eyeRadius: 4.4,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 32,      // Explorer Cap & hats nestle cleanly right between Panda's round ears!
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 32,
  },
  torso: {
    x: 50,
    y: 71.5,
    width: 44,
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
    y: 48.2,
    scale: 0.98,
    kind: 'mammal',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Chubby White Bear Head + Tilted Charcoal Eye Patches)  */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump wide chubby-cheeked white mochi bear head (crown y=21.2, chin y=58)
  {
    kind: 'path',
    d: 'M 50 21.2 C 62 21.2, 70 28.5, 71.8 39.5 C 73.2 44.5, 73 50.5, 69.2 54.5 C 65 57.5, 58 58.2, 50 58.2 C 42 58.2, 35 57.5, 30.8 54.5 C 27 50.5, 26.8 44.5, 28.2 39.5 C 30 28.5, 38 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Gentle cel-shadow crescent along lower-right jowl
  {
    kind: 'path',
    d: 'M 33.5 54.5 C 40.5 57.6, 59.5 57.6, 66.5 54.5 C 61.5 56.2, 38.5 56.2, 33.5 54.5 Z',
    fill: PAPER_SHADOW,
    opacity: 0.78,
    skipInSilhouette: true,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Left signature tilted oval charcoal eye patch (angles inward at top & flares outward at cheek,
  // leaving a clean white bridge strip above the tiny nose and clearing the 3 blush hashes below!)
  {
    kind: 'ellipse',
    cx: 38.4,
    cy: 40.8,
    rx: 6.3,
    ry: 7.6,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.0,
    transform: 'rotate(22 38.4 40.8)',
    skipInSilhouette: true,
  },
  // Right signature tilted oval charcoal eye patch (mirrored cleanly on right cheek)
  {
    kind: 'ellipse',
    cx: 61.6,
    cy: 40.8,
    rx: 6.3,
    ry: 7.6,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.0,
    transform: 'rotate(-22 61.6 40.8)',
    skipInSilhouette: true,
  },
  // Charming delicate curved snout-bridge line right above Panda's nose (signature #07 detail!)
  {
    kind: 'path',
    d: 'M 48.2 43.2 Q 50 42.3 51.8 43.2',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Classic Plump Round Charcoal Panda Ears)                          */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 31.5,
    cy: 22.2,
    r: 7.6,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.8,
  },
  {
    kind: 'rim',
    d: 'M 26.8 18.8 C 28 16.6, 30.8 15.8, 33.2 16.5',
    stroke: '#7A7D8A',
    strokeWidth: 1.8,
    opacity: 0.45,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 68.5,
    cy: 22.2,
    r: 7.6,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.8,
  },
  {
    kind: 'rim',
    d: 'M 64.8 16.5 C 67.2 15.8, 70 16.6, 71.2 18.8',
    stroke: '#7A7D8A',
    strokeWidth: 1.8,
    opacity: 0.35,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Cute Small Rounded Charcoal Panda Nose)                  */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 47.7 45.2 C 47.7 44.3, 52.3 44.3, 52.3 45.2 C 52.3 46.3, 50.8 47.2, 50 47.2 C 49.2 47.2, 47.7 46.3, 47.7 45.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Cute Stubby White Panda Pom-Pom Tail)                             */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 27.5,
    cy: 79.5,
    r: 4.8,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
];

/* ========================================================================== */
/* 7. BODY, CHARCOAL ARMS & SITTING PAW-PAD FEET                              */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump round white mochi panda torso (x=28..72, y=56..87.5)
  {
    kind: 'path',
    d: 'M 35 56 C 28.5 62.5, 27.2 75, 31.8 83 C 35.8 87.5, 42.8 88.2, 50 88.2 C 57.2 88.2, 64.2 87.5, 68.2 83 C 72.8 75, 71.5 62.5, 65 56 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Iconic charcoal upper-chest / shoulder saddle band wrapping across top torso
  {
    kind: 'path',
    d: 'M 35 56.5 L 65 56.5 C 68.2 60.5, 70 65.5, 69.8 70.5 Q 50 65.5 30.2 70.5 C 30 65.5, 31.8 60.5, 35 56.5 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Soft paper cel-shadow crescent along lower white belly curve
  {
    kind: 'path',
    d: 'M 36.5 84.2 C 42.5 87.4, 57.5 87.4, 63.5 84.2 C 58 86, 42 86, 36.5 84.2 Z',
    fill: PAPER_SHADOW,
    opacity: 0.75,
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT plump charcoal panda arm hugging upper belly (pivots at 33, 61)
  {
    kind: 'path',
    d: 'M 35.5 60.2 C 30 62.2, 28.2 69, 31.5 73.5 C 34.8 77.2, 41.8 76.5, 43.2 72.5 C 44 69.5, 40.5 66, 38.2 61.5 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
    lineJoin: 'round',
  },
  // Subtle rounded paw crease lines (ref #07 detail)
  {
    kind: 'path',
    d: 'M 41.8 71.2 L 39.6 71.6 M 41.2 73.5 L 39.2 73.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT plump charcoal panda arm hugging upper belly (pivots at 67, 61)
  {
    kind: 'path',
    d: 'M 64.5 60.2 C 70 62.2, 71.8 69, 68.5 73.5 C 65.2 77.2, 58.2 76.5, 56.8 72.5 C 56 69.5, 59.5 66, 61.8 61.5 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
    lineJoin: 'round',
  },
  // Subtle rounded paw crease lines (ref #07 detail)
  {
    kind: 'path',
    d: 'M 58.2 71.2 L 60.4 71.6 M 58.8 73.5 L 60.8 73.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT sitting panda hind paw with iconic white paw pad + 3 toe-beans!
  {
    kind: 'ellipse',
    cx: 36.2,
    cy: 85.8,
    rx: 7.4,
    ry: 6.2,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
    transform: 'rotate(-16 36.2 85.8)',
  },
  {
    kind: 'ellipse',
    cx: 36.8,
    cy: 87.2,
    rx: 3.1,
    ry: 2.4,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.3,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 33.4,
    cy: 83.6,
    r: 1.15,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 36.2,
    cy: 82.6,
    r: 1.15,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 39.0,
    cy: 83.6,
    r: 1.15,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT sitting panda hind paw with iconic white paw pad + 3 toe-beans!
  {
    kind: 'ellipse',
    cx: 63.8,
    cy: 85.8,
    rx: 7.4,
    ry: 6.2,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
    transform: 'rotate(16 63.8 85.8)',
  },
  {
    kind: 'ellipse',
    cx: 63.2,
    cy: 87.2,
    rx: 3.1,
    ry: 2.4,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.3,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 61.0,
    cy: 83.6,
    r: 1.15,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 63.8,
    cy: 82.6,
    r: 1.15,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 66.6,
    cy: 83.6,
    r: 1.15,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 1.0,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const PANDA: CharacterAppearanceDef = {
  id: 'panda',
  name: 'Panda',
  tagline: 'Plump chill gambler with diamond gleam eyes and lucky paw pads',
  icon: 'delapouite/panda',
  massClass: 'heavy',
  defaultEyeStyle: 'diamond_gleam',
  cheekStyle: 'hashes',
  motion: {
    breathCycleMs: 2100,
    breathIntensity: 0.036,
    tailCycleMs: 1700,
    tailWagDeg: 8,
    earSwayDeg: 5,
    idleTiltDeg: 2.0,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 33, y: 24 },
    earFront: { x: 67, y: 24 },
    tail: { x: 30, y: 79 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.42 },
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
