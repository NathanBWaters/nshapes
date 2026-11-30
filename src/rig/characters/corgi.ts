import { COLORS } from '@/utils/colors';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Corgi — Sunny Zoomies Board Master
 *
 * Fluffy golden-fawn puppy with GIANT splayed radar ears, crisp white vertical
 * forehead blaze, adorable cream eyebrow dots, royal fluffy white chest floof,
 * stubby cream paws, and a hyper-wagging round pom-pom nub-tail!
 *
 * Socket highlight: Hats perch snugly BETWEEN those iconic giant radar ears
 * (`earMode: 'between'`) so Corgi stays unmistakably Corgi in every hat!
 */

/* ========================================================================== */
/* 1. PALETTE (2-Tone Overhead Storybook Lighting)                            */
/* ========================================================================== */

const PALETTE = {
  lit: '#FCD34D',             // Sunlit warm golden fawn
  base: '#F59E0B',            // Classic Corgi amber-fawn
  shadow: '#B45309',          // Warm honey-ochre shadow
  secondaryLit: '#FFFFFF',    // Bright sunlit white blaze & chest floof
  secondary: '#FFFDF7',       // Ivory cream fur
  secondaryShadow: '#E2D9CC', // Soft warm cream shadow
  accent: COLORS.logicTeal,   // Playful Logic Teal collar
  marking: '#FEF3C7',         // Cute cream eyebrow dots
  cheek: '#FF7169',           // Coral pink inner ears & happy tongue
  iris: COLORS.slateCharcoal,
  lidFill: '#F59E0B',
  darkEyeMask: false,
  stroke: COLORS.slateCharcoal,
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Radar-Ear Crown & Fluffy Cheek Calibration)                    */
/* ========================================================================== */
// Head outline at eye level (y=42): left edge = 30.2, right edge = 72.3.
// Crown valley between giant radar ears (y=27.5): spans x=37.5..65.5 (width ~28).

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 55.2,
    y: 42,
    eyeSpan: 18,        // Left eye ~46.2, right eye ~64.2
    templeX: 32.5,      // Lands cleanly on Corgi's left head edge (30.2)
    rightTempleX: 71.5, // Right head edge for visors/goggles
    angle: 0,
    eyeRadius: 4.2,
  },
  hat: {
    x: 51.5,
    y: 27.5,
    bandWidth: 28,      // Sits snugly between the giant splayed radar ears!
    angle: -1.5,
    earMode: 'between',
  },
  neck: {
    x: 51,
    y: 59,
    width: 21.5,
  },
  torso: {
    x: 50,
    y: 69.5,
    width: 29,          // Plump royal corgi loaf inside shared clothing envelope
    height: 21.5,
  },
  handR: {
    x: 71.5,
    y: 71,
    angle: -8,
  },
  back: {
    x: 37.5,
    y: 61,
  },
  mouth: {
    x: 56.5,
    y: 52.0,
    scale: 0.96,
    kind: 'canine',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Iconic White Blaze + Cream Eyebrow Dots)               */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Sunny rounded fluffy Corgi head
  {
    kind: 'path',
    d: 'M 30 44 C 30 29.5, 40 26, 51.5 26 C 63 26, 72.5 30, 72.5 44 C 72.5 54, 63.5 58.5, 51.5 58.5 C 39.5 58.5, 30 54, 30 44 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.2,
    lineJoin: 'round',
  },
  // Sunlit crown highlight
  {
    kind: 'rim',
    d: 'M 36.5 31.8 C 41.5 28, 49 27.4, 55.5 28.4',
    strokeWidth: 2.3,
    opacity: 0.6,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Iconic white vertical Corgi forehead blaze widening into fluffy cream muzzle
  {
    kind: 'path',
    d: 'M 55.5 27.4 C 57.8 32.5, 58.8 38.5, 61.5 44 C 66.5 46, 67.5 56, 55.5 57.5 C 43.5 56, 44.5 46, 49.5 44 C 52.2 38.5, 53.2 32.5, 55.5 27.4 Z',
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Adorable cream oval eyebrow pips above both eyes
  {
    kind: 'ellipse',
    cx: 46.2,
    cy: 35.2,
    rx: 2.9,
    ry: 1.7,
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 64.4,
    cy: 35.2,
    rx: 2.9,
    ry: 1.7,
    fill: 'marking',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Signature Giant Splayed Radar Ears!)                              */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Oversized rounded radar ear flaring boldly up-left
  {
    kind: 'path',
    d: 'M 32 37 C 19 22, 19 7, 30 7.5 C 39 8, 43.5 19, 44.5 28 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.2,
    lineJoin: 'round',
  },
  // Warm coral-pink inner ear hollow
  {
    kind: 'path',
    d: 'M 33.5 33 C 25.5 22.5, 25 13, 31 13 C 36.5 13.5, 40 21, 41 28 Z',
    fill: 'cheek',
    opacity: 0.85,
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  // Oversized rounded radar ear flaring boldly up-right
  {
    kind: 'path',
    d: 'M 70.5 37 C 83 23, 84 8.5, 73 8.5 C 64 8.5, 59 19.5, 58 28 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.2,
    lineJoin: 'round',
  },
  // Warm coral-pink inner ear hollow
  {
    kind: 'path',
    d: 'M 69 33 C 76.5 23, 77.5 14, 71.5 14 C 66 14, 62.5 21.5, 61.5 28 Z',
    fill: 'cheek',
    opacity: 0.85,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT & NOSE                                                            */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Glossy dark puppy button nose
  {
    kind: 'ellipse',
    cx: 56.5,
    cy: 48.2,
    rx: 4.0,
    ry: 2.8,
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 55.3,
    cy: 47.4,
    rx: 1.25,
    ry: 0.75,
    fill: '#FFFFFF',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Hyper-Wagging Fluffy Corgi Pom-Pom Nub-Tail!)                     */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 28,
    cy: 73,
    r: 7.4,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.0,
  },
  {
    kind: 'circle',
    cx: 26.5,
    cy: 71.4,
    r: 3.5,
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. BODY, ARMS & STUBBY CORGI PAWS                                          */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump golden Corgi torso fitting cleanly inside x=35.5..64.5, y=58.8..80.2
  {
    kind: 'path',
    d: 'M 38 58.8 C 34.5 64.5, 35 76.5, 40.5 80.2 L 59.8 80.2 C 65 76.5, 65.5 65, 62 58.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Sunlit upper-left loaf back rim
  {
    kind: 'rim',
    d: 'M 37.2 66 C 38.2 62, 40.5 60, 44 59.8',
    strokeWidth: 2.2,
    opacity: 0.6,
  },
  // Fluffy white royal chest floof on the 3/4-right chest
  {
    kind: 'path',
    d: 'M 44 59.5 C 42.5 66, 45 75.5, 51.5 78 C 56.5 79.5, 62 77, 63.8 72 C 65.2 67, 63.8 61.5, 60.5 59.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.1,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  // Playful Logic Teal collar (covered cleanly when wearing outfits)
  {
    kind: 'path',
    d: 'M 41 59.8 Q 52 63.8 61.5 59.5',
    fill: 'none',
    stroke: 'accent',
    strokeWidth: 3.8,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 39.2 61.8 C 34.2 63, 30.2 67.8, 30.8 72.5 C 31.8 75.5, 36.8 74.8, 40.2 70.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 31.6,
    cy: 73.2,
    rx: 4.5,
    ry: 3.8,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 60 63.2 C 65 63.8, 70 66.2, 71.8 70.2 C 70.8 74, 65.5 74.5, 60 71.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 71.5,
    cy: 71,
    rx: 5.0,
    ry: 4.2,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 39.5 78.8 L 39 87.5 L 45.8 87.5 L 46.2 78.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.7,
    lineJoin: 'round',
  },
  // Stubby cream corgi paw grounded at y=92
  {
    kind: 'ellipse',
    cx: 42.2,
    cy: 89.2,
    rx: 6.4,
    ry: 3.3,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 54.2 78.8 L 54.6 87.5 L 61.5 87.5 L 61 78.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.7,
    lineJoin: 'round',
  },
  // Stubby cream corgi paw grounded at y=92
  {
    kind: 'ellipse',
    cx: 58.5,
    cy: 89.2,
    rx: 6.6,
    ry: 3.3,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const CORGI: CharacterAppearanceDef = {
  id: 'corgi',
  name: 'Corgi',
  tagline: 'Zoomies-powered fluffball with giant radar ears and a wagging nub',
  icon: 'delapouite/sitting-dog',
  massClass: 'nimble',
  motion: {
    breathCycleMs: 1650,
    breathIntensity: 0.04,
    tailCycleMs: 520,
    tailWagDeg: 22,
    earSwayDeg: 11,
    idleTiltDeg: 2.5,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    earBack: { x: 37, y: 31 },
    earFront: { x: 65, y: 31 },
    tail: { x: 34, y: 74 },
  },
  faceCrop: { cx: 52, cy: 36, scale: 1.4 },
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
