import { MANNEQUIN, MOCHI_INK } from '../mannequin';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Emperor Penguin — Cozy Mochi Tuxedo Sniper
 *
 * Front-facing Mashimaro / mochi penguin matching reference #14: cozy vintage
 * muted slate-blue-gray plumage, iconic heart-shaped warm cream face mask,
 * compact rounded apricot beak, plump vanilla-cream belly, gently sweeping
 * rounded flippers, and cute 3-toed webbed apricot feet (zero default beanie —
 * Propeller Beanie is free in the Style Store!).
 */

/* ========================================================================== */
/* 1. PALETTE (Vintage Muted Slate-Blue-Gray, Warm Cream & Apricot)           */
/* ========================================================================== */

const PALETTE = {
  lit: '#7D8596',             // Soft sunlit vintage slate highlight
  base: '#666D7D',            // Cozy muted slate-blue-gray plumage
  shadow: '#4E5462',          // Gentle deep slate shadow
  secondaryLit: '#FFFDF7',    // Warm cream highlight
  secondary: '#FCF6EA',       // Cozy vanilla-cream face mask & belly
  secondaryShadow: '#EADEC9', // Soft toasted-cream cel shadow
  accent: '#F3A249',          // Warm apricot beak & webbed feet
  marking: '#9AA2B2',         // Delicate pale-slate dome highlight
  cheek: '#EB9A8F',           // Soft warm coral-peach blush ovals
  iris: MOCHI_INK,
  lidFill: '#FCF6EA',
  darkEyeMask: false,         // Eyes sit cleanly on warm vanilla-cream heart face
  stroke: MOCHI_INK,
} as const;

const BEAK_GRADIENT = {
  lit: '#F9BE72',
  base: '#F3A249',
  shadow: '#D5802C',
} as const;

const SLATE_SHADOW = '#4B5160';
const CREAM_SHADOW = '#E5D7BF';

/* ========================================================================== */
/* 2. SOCKETS (Unified Front-Facing Mochi Mannequin Alignment)                */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41,
    eyeSpan: 20,        // Centered inside both lobes of Penguin's heart-shaped cream face
    templeX: 28,        // Left head dome silhouette at eye level
    rightTempleX: 72,   // Right head dome silhouette at eye level
    angle: 0,
    eyeRadius: 4.5,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 30,      // Smooth earless dome — Propeller Beanie perches cleanly on top!
    angle: 0,
    earMode: 'behind',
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
    x: 76,
    y: 71,
    angle: 16,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 46.2,
    scale: 0.9,
    kind: 'beak_short',
  },
};

/* ========================================================================== */
/* 3. HEAD & HEART-SHAPED CREAM FACE MASK                                     */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Smooth rounded mochi penguin dome (crown y=21.2, chin y=58, width 45)
  {
    kind: 'path',
    d: 'M 50 21.2 C 62.5 21.2, 72.2 30.2, 72.5 43.2 C 72.6 52.2, 63.5 58, 50 58 C 36.5 58, 27.4 52.2, 27.5 43.2 C 27.8 30.2, 37.5 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Delicate muted pale-slate sunlit highlight arc along upper-left dome (ref #14 detail)
  {
    kind: 'rim',
    d: 'M 33.5 31.8 C 36.8 26.2, 42.5 23.4, 49 23.2',
    stroke: '#A0A8B8',
    strokeWidth: 2.2,
    opacity: 0.52,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Iconic heart-shaped warm cream penguin face mask with generous breathing room above/around googly eyes (ref #14!)
  {
    kind: 'path',
    d: 'M 50 35.2 C 47.4 25.2, 31.4 25.8, 29.6 41.5 C 28.8 50.8, 37.5 57.2, 50 57.2 C 62.5 57.2, 71.2 50.8, 70.4 41.5 C 68.6 25.8, 52.6 25.2, 50 35.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  // Soft warm cel-shadow along lower chin curve
  {
    kind: 'path',
    d: 'M 35 53.8 C 41 57, 59 57, 65 53.8 C 59.5 55.6, 40.5 55.6, 35 53.8 Z',
    fill: CREAM_SHADOW,
    opacity: 0.7,
    skipInSilhouette: true,
  },
];

// Earless smooth penguin silhouette so hats perch cleanly on top
const EAR_BACK: readonly RigShapeSpec[] = [];
const EAR_FRONT: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 4. COMPACT ROUNDED APRICOT PENGUIN BEAK                                    */
/* ========================================================================== */

const SNOUT_BEAK: readonly RigShapeSpec[] = [
  // Soft subtle beak-shadow halo directly below beak
  {
    kind: 'ellipse',
    cx: 50,
    cy: 49.4,
    rx: 4.2,
    ry: 1.3,
    fill: CREAM_SHADOW,
    opacity: 0.75,
    skipInSilhouette: true,
  },
  // Compact rounded almond apricot-orange penguin beak (ref #14 exact shape!)
  {
    kind: 'path',
    d: 'M 44 46.2 C 46.2 42.6, 53.8 42.6, 56 46.2 C 53.8 49.8, 46.2 49.8, 44 46.2 Z',
    gradient: BEAK_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.2,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  // Gentle curved horizontal beak smile crease
  {
    kind: 'path',
    d: 'M 44.8 46.3 Q 50 48.2 55.2 46.3',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Tiny Neat Slate Penguin Tail Nub)                                 */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 67.5 81.5 L 74.8 82.8 C 74.2 79, 71.2 77.2, 67.8 77.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 6. BODY, ROUNDED FLIPPERS & 3-TOED WEBBED FEET                             */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump continuous mochi pear penguin body (x=28..72, y=56..87.5)
  {
    kind: 'path',
    d: 'M 34.5 56 C 28.2 63, 27 75.5, 31.5 83.2 C 35.5 87.6, 42.5 88.4, 50 88.4 C 57.5 88.4, 64.5 87.6, 68.5 83.2 C 73 75.5, 71.8 63, 65.5 56 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Soft deep-slate cel-shadow crescent along lower-right flank
  {
    kind: 'path',
    d: 'M 64.5 60 C 70.5 67.5, 70 79, 64.2 84.5 C 67 78, 67 68, 64.5 60 Z',
    fill: SLATE_SHADOW,
    opacity: 0.45,
    skipInSilhouette: true,
  },
  // Huge cozy smooth oval vanilla-cream belly (ref #14 signature silhouette!)
  {
    kind: 'ellipse',
    cx: 50,
    cy: 72.5,
    rx: 16.8,
    ry: 14.2,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 1.5,
    skipInSilhouette: true,
  },
  // Warm cel-shadow crescent along bottom curve of cream belly
  {
    kind: 'path',
    d: 'M 36.8 82.2 C 42.2 86.2, 57.8 86.2, 63.2 82.2 C 57.5 84.6, 42.5 84.6, 36.8 82.2 Z',
    fill: CREAM_SHADOW,
    opacity: 0.72,
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT sweeping rounded slate penguin flipper (pivots at shoulder 33, 61)
  {
    kind: 'path',
    d: 'M 34.5 59.8 C 25.5 62.8, 19.2 71.2, 20.5 76.2 C 21.8 79.4, 27.2 77.2, 31.8 71.5 C 33.8 68.5, 35.5 64.2, 36 60.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.7,
    lineJoin: 'round',
  },
  // Soft highlight sheen along outer flipper edge
  {
    kind: 'rim',
    d: 'M 29.8 63.5 C 25.5 66.8, 22.8 70.5, 22.2 73.8',
    stroke: '#A0A8B8',
    strokeWidth: 1.8,
    opacity: 0.48,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT sweeping rounded slate penguin flipper (pivots at shoulder 67, 61)
  {
    kind: 'path',
    d: 'M 65.5 59.8 C 74.5 62.8, 80.8 71.2, 79.5 76.2 C 78.2 79.4, 72.8 77.2, 68.2 71.5 C 66.2 68.5, 64.5 64.2, 64 60.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.7,
    lineJoin: 'round',
  },
  // Soft shadow contour along lower inner flipper
  {
    kind: 'path',
    d: 'M 77.5 72.8 C 76.8 75.8, 73.2 76.5, 69.2 71.5 C 72.5 74, 75.8 74.5, 77.5 72.8 Z',
    fill: SLATE_SHADOW,
    opacity: 0.42,
    skipInSilhouette: true,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  // Viewer's LEFT cute 3-toed webbed apricot penguin foot (ref #14 exact shape!)
  {
    kind: 'path',
    d: 'M 39.2 91.2 C 34.8 90.8, 32.8 87.2, 33.8 84.2 C 35 83.2, 36.8 84.4, 37.5 85.4 C 38 83.4, 39.8 82.8, 41 84.2 C 42.2 83.4, 44.2 84.4, 44.2 86.8 C 44.2 89.8, 42 91.4, 39.2 91.2 Z',
    gradient: BEAK_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  // Viewer's RIGHT cute 3-toed webbed apricot penguin foot (ref #14 exact shape!)
  {
    kind: 'path',
    d: 'M 60.8 91.2 C 65.2 90.8, 67.2 87.2, 66.2 84.2 C 65 83.2, 63.2 84.4, 62.5 85.4 C 62 83.4, 60.2 82.8, 59 84.2 C 57.8 83.4, 55.8 84.4, 55.8 86.8 C 55.8 89.8, 58 91.4, 60.8 91.2 Z',
    gradient: BEAK_GRADIENT,
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const EMPEROR_PENGUIN: CharacterAppearanceDef = {
  id: 'emperor_penguin',
  name: 'Emperor Penguin',
  tagline: 'Cozy mochi sniper with googly peepers, heart face mask, and webbed waddle',
  icon: 'delapouite/penguin',
  massClass: 'standard',
  defaultEyeStyle: 'googly_wide',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 3000,
    breathIntensity: 0.026,
    tailCycleMs: 2200,
    tailWagDeg: 8,
    earSwayDeg: 5,
    idleTiltDeg: 3.2,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    tail: { x: 68, y: 80 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.42 },
  parts: {
    head: HEAD,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    snoutOrBeak: SNOUT_BEAK,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    armFront: ARM_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
