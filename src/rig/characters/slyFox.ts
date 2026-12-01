import { MANNEQUIN, MOCHI_INK } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Sly Fox — Warm Mochi Woodland Rogue
 *
 * Front-facing Mashimaro / mochi fox matching reference #01: warm muted apricot
 * coat, tall cocoa-tipped pointed ears with inner fur notches, fluffy cheek tufts,
 * tilted cream eyebrow pips, cream scalloped chest ruff, cocoa-dipped paws, and a
 * lush cream-tipped bushy tail sweeping up on the right (zero default bandana).
 */

/* ========================================================================== */
/* 1. PALETTE (Warm Muted Fox Apricot, Cream & Cocoa-Brown)                   */
/* ========================================================================== */

const PALETTE = {
  lit: '#EEA76B',             // Warm sunlit apricot highlight
  base: '#E29150',            // Cozy muted storybook fox coat
  shadow: '#C67437',          // Soft warm russet cel shadow
  secondaryLit: '#FFFDF7',    // Crisp parchment cream highlight
  secondary: '#FAF1E2',       // Warm cream cheeks, chest ruff & tail tip
  secondaryShadow: '#E6D4BC', // Soft parchment cel shadow
  accent: '#634737',          // Muted cocoa accent
  marking: '#4A3429',         // Rich warm cocoa-brown ear tips & dipped paws
  cheek: '#E4938A',           // Dusty rose blush ovals
  iris: MOCHI_INK,
  lidFill: '#E29150',
  darkEyeMask: false,
  stroke: MOCHI_INK,
} as const;

const CEL_SHADOW = '#C47134';
const CREAM_SHADOW = '#DFCCB1';
const COCOA_GRADIENT = {
  lit: '#6C4E3E',
  base: '#4E372B',
  shadow: '#3A271E',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Front-Facing Mochi Mannequin Alignment)                */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.5,
    eyeSpan: 20,        // Left eye = 40, right eye = 60
    templeX: 28,        // Left cheek silhouette at eye level
    rightTempleX: 72,   // Right cheek silhouette at eye level
    angle: 0,
    eyeRadius: 4.3,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 31,      // Fits snugly between tall cocoa-tipped vulpine ears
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
    width: 43,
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
    y: 47.8,
    scale: 0.98,
    kind: 'canine',     // Classic cozy curved fox 'w' smile under dark nose (ref #01!)
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Tapered Cheek Tufts + Cream Mask + Eyebrow Pips)       */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump front-facing fox head with soft pointed lateral cheek tufts (crown y=21.5, chin y=57.8)
  {
    kind: 'path',
    d: 'M 50 21.5 C 61.5 21.5, 69.5 28.5, 71.5 38.5 L 76.2 44.2 L 73 46.2 L 74.8 48.2 C 69.5 54.5, 60.8 57.8, 50 57.8 C 39.2 57.8, 30.5 54.5, 25.2 48.2 L 27 46.2 L 23.8 44.2 L 28.5 38.5 C 30.5 28.5, 38.5 21.5, 50 21.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Warm cream sunlit crown rim
  {
    kind: 'rim',
    d: 'M 39 25.8 C 43 23.5, 48.5 22.8, 54 23.5',
    strokeWidth: 2.0,
    opacity: 0.45,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Sweeping cream cheek & jaw mask rising smoothly under both happy eyes
  {
    kind: 'path',
    d: 'M 25.4 47.6 Q 36.5 41.5 50 45.6 Q 63.5 41.5 74.6 47.6 C 69.5 53.8, 60.8 57, 50 57 C 39.2 57, 30.5 53.8, 25.4 47.6 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Subtle warm cel-shadow along lower chin contour
  {
    kind: 'path',
    d: 'M 33.5 53.6 C 39.5 56.8, 60.5 56.8, 66.5 53.6 C 61 55.6, 39 55.6, 33.5 53.6 Z',
    fill: CREAM_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
  },
  // Signature tilted cream oval eyebrow pips above both eyes
  {
    kind: 'ellipse',
    cx: 42.5,
    cy: 35.6,
    rx: 2.3,
    ry: 1.45,
    fill: 'secondary',
    transform: 'rotate(-24 42.5 35.6)',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 57.5,
    cy: 35.6,
    rx: 2.3,
    ry: 1.45,
    fill: 'secondary',
    transform: 'rotate(24 57.5 35.6)',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Tall Pointed Cocoa-Tipped Fox Ears + Inner Fluff Tuft)            */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 29.8 34 C 25.2 24.5, 25.2 12.2, 28.5 8.5 C 33.2 10.5, 39.8 17.5, 43.2 23.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Deep warm cocoa ear tip
  {
    kind: 'path',
    d: 'M 28.5 8.5 C 31.8 10.2, 35.5 13.8, 38.2 17.2 C 33.8 16.5, 29.5 17.4, 26.8 19.8 C 26.2 15, 26.8 10.8, 28.5 8.5 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Warm cream inner ear hollow
  {
    kind: 'path',
    d: 'M 31.8 29.5 C 29 23.5, 28.8 16.2, 30.2 13.5 C 33 15.2, 37.2 20, 39.2 24 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Delicate hand-inked inner ear fur tuft
  {
    kind: 'path',
    d: 'M 33.4 27 L 35.6 25.5 L 34.8 24.2 L 37.8 23.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 70.2 34 C 74.8 24.5, 74.8 12.2, 71.5 8.5 C 66.8 10.5, 60.2 17.5, 56.8 23.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Deep warm cocoa ear tip
  {
    kind: 'path',
    d: 'M 71.5 8.5 C 68.2 10.2, 64.5 13.8, 61.8 17.2 C 66.2 16.5, 70.5 17.4, 73.2 19.8 C 73.8 15, 73.2 10.8, 71.5 8.5 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Warm cream inner ear hollow
  {
    kind: 'path',
    d: 'M 68.2 29.5 C 71 23.5, 71.2 16.2, 69.8 13.5 C 67 15.2, 62.8 20, 60.8 24 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Delicate hand-inked inner ear fur tuft
  {
    kind: 'path',
    d: 'M 66.6 27 L 64.4 25.5 L 65.2 24.2 L 62.2 23.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Cozy Rounded Dark Fox Nose)                              */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 47.4 44.8 C 47.4 43.8, 52.6 43.8, 52.6 44.8 C 52.6 46.2, 50.8 47.2, 50 47.2 C 49.2 47.2, 47.4 46.2, 47.4 44.8 Z',
    fill: 'stroke',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Lush Bushy Cream-Tipped Fox Tail Sweeping Up on Viewer's Right)   */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 67.5 83.2 C 80 85.8, 92.8 76.2, 92.5 62.2 C 92.2 54.5, 87.2 48.8, 84.5 47.5 C 84.2 52.5, 79 56.5, 74 60.8 C 68.5 65.5, 67 74.5, 67.5 83.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Warm cel-shadow crescent along lower underside of bushy tail
  {
    kind: 'path',
    d: 'M 68.5 82.2 C 79.5 84.4, 90.5 75.8, 91.2 64.5 C 88 73, 79 78.8, 69 78.2 Z',
    fill: CEL_SHADOW,
    opacity: 0.4,
    skipInSilhouette: true,
  },
  // Iconic jagged scalloped cream flame tip
  {
    kind: 'path',
    d: 'M 84.5 47.5 C 87.2 48.8, 92.2 54.5, 92.5 62.2 L 90.2 65.8 L 87.5 61.5 L 84.8 66.2 L 82.5 60.8 L 78.8 63.8 L 77.5 58.6 C 81.2 55.2, 84.2 51.8, 84.5 47.5 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. BODY, COCOA-DIPPED PAWS & TUCKED FEET (Plump Mochi Pear Torso)          */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump sitting pear body (x=28.5..71.5, y=56..87.5)
  {
    kind: 'path',
    d: 'M 35.5 56 C 29.5 62.5, 27.5 75.5, 31.8 83 C 35.5 87.4, 42.8 88.2, 50 88.2 C 57.2 88.2, 64.5 87.4, 68.2 83 C 72.5 75.5, 70.5 62.5, 64.5 56 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Soft warm cel-shadow along outer lower haunches
  {
    kind: 'path',
    d: 'M 31.5 70 C 29.5 77.5, 32.5 84.5, 38.5 86.8 C 34.5 82.5, 33.2 76.5, 33.8 70.5 Z',
    fill: CEL_SHADOW,
    opacity: 0.35,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 68.5 70 C 70.5 77.5, 67.5 84.5, 61.5 86.8 C 65.5 82.5, 66.8 76.5, 66.2 70.5 Z',
    fill: CEL_SHADOW,
    opacity: 0.35,
    skipInSilhouette: true,
  },
  // Iconic fluffy scalloped cream fox chest ruff (zero bandana — clean bare fur!)
  {
    kind: 'path',
    d: 'M 37.5 57.2 C 35.8 62.8, 36.8 68.5, 39.2 70.5 L 40.5 69 C 42 74.5, 46 78.2, 50 80.5 C 54 78.2, 58 74.5, 59.5 69 L 60.8 70.5 C 63.2 68.5, 64.2 62.8, 62.5 57.2 Z',
    fill: 'secondary',
    stroke: CREAM_SHADOW,
    strokeWidth: 1.2,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  // Soft cream inner tummy between front paws
  {
    kind: 'ellipse',
    cx: 50,
    cy: 81.5,
    rx: 6.5,
    ry: 5.5,
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT sitting front leg curving from shoulder (33, 61)
  {
    kind: 'path',
    d: 'M 34.8 60.8 C 31.2 65.5, 32.5 75, 36.2 80.8 C 38.2 83.2, 42.5 82.6, 43.2 79.2 C 43.6 74.5, 41 67, 38.2 61.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Iconic warm cocoa-brown dipped fox sock paw
  {
    kind: 'path',
    d: 'M 33.8 73.5 C 35.2 77.5, 36.2 80.8, 37.8 81.8 C 40.2 82.8, 42.4 81.8, 43 79.2 C 43.2 77.2, 42.6 75, 42 73.2 C 39.5 74.2, 36.5 74.2, 33.8 73.5 Z',
    gradient: COCOA_GRADIENT,
    skipInSilhouette: true,
  },
  // Tiny inked toe dividers
  {
    kind: 'path',
    d: 'M 38.2 82 L 38.4 79.8 M 40.6 81.8 L 40.5 79.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT sitting front leg curving from shoulder (67, 61)
  {
    kind: 'path',
    d: 'M 65.2 60.8 C 68.8 65.5, 67.5 75, 63.8 80.8 C 61.8 83.2, 57.5 82.6, 56.8 79.2 C 56.4 74.5, 59 67, 61.8 61.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Iconic warm cocoa-brown dipped fox sock paw
  {
    kind: 'path',
    d: 'M 66.2 73.5 C 64.8 77.5, 63.8 80.8, 62.2 81.8 C 59.8 82.8, 57.6 81.8, 57 79.2 C 56.8 77.2, 57.4 75, 58 73.2 C 60.5 74.2, 63.5 74.2, 66.2 73.5 Z',
    gradient: COCOA_GRADIENT,
    skipInSilhouette: true,
  },
  // Tiny inked toe dividers
  {
    kind: 'path',
    d: 'M 61.8 82 L 61.6 79.8 M 59.4 81.8 L 59.5 79.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  // Tucked dark-cocoa hind paw peeking cleanly at bottom-left
  {
    kind: 'ellipse',
    cx: 36.5,
    cy: 88,
    rx: 6.2,
    ry: 3.4,
    gradient: COCOA_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
  {
    kind: 'path',
    d: 'M 33.8 89.2 L 34.4 87.2 M 36.6 89.6 L 36.8 87.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  // Tucked dark-cocoa hind paw peeking cleanly at bottom-right
  {
    kind: 'ellipse',
    cx: 63.5,
    cy: 88,
    rx: 6.2,
    ry: 3.4,
    gradient: COCOA_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
  {
    kind: 'path',
    d: 'M 66.2 89.2 L 65.6 87.2 M 63.4 89.6 L 63.2 87.4',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.4,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const SLY_FOX: CharacterAppearanceDef = {
  id: 'sly_fox',
  name: 'Sly Fox',
  tagline: 'Warm mochi rogue with happy crescent eyes and a bushy flame tail',
  icon: 'caro-asercion/fox',
  massClass: 'nimble',
  defaultEyeStyle: 'happy_arcs',
  cheekStyle: 'oval',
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
    ...MANNEQUIN.bones,
    earBack: { x: 35, y: 26 },
    earFront: { x: 65, y: 26 },
    tail: { x: 68, y: 78 },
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
