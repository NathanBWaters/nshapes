import { COLORS } from '@/utils/colors';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Orange Tabby — Scrappy Alley Pouncer
 *
 * Editable 2D vector rig on the shared 100x100 3/4-right chibi mannequin.
 * Tweak any section below (PALETTE, SOCKETS, HEAD, EARS, SNOUT, TAIL, BODY)
 * to customize Orange Tabby's appearance without touching animation or cosmetics.
 */

/* ========================================================================== */
/* 1. PALETTE (2-Tone Overhead Storybook Lighting)                            */
/* ========================================================================== */

const PALETTE = {
  lit: '#FFB866',             // Warm sunlit orange top-left highlight
  base: '#FF9538',            // Classic tangerine tabby mid-tone
  shadow: '#C95814',          // Deep warm russet bottom-right shadow
  secondaryLit: '#FFFDF7',    // Warm ivory cream belly/muzzle highlight
  secondary: '#FFF5E6',       // Cream fur base
  secondaryShadow: '#E6CFAF', // Cream fur cool shadow
  accent: COLORS.logicTeal,   // Signature teal collar
  marking: '#B43E09',         // Tabby 'M' forehead & tail stripes
  cheek: '#FF7169',           // Coral pink nose, inner ears & toe-beans
  iris: COLORS.slateCharcoal,
  lidFill: '#FF9538',
  darkEyeMask: false,
  stroke: COLORS.slateCharcoal,
} as const;

const BELL_GOLD = {
  lit: '#FEF08A',
  base: COLORS.actionYellow,
  shadow: '#CA8A04',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Parametric Anchor Calibration for Hats, Shades & Outfits)      */
/* ========================================================================== */
// Head outline at eye level (y=42): left edge = 30.5, right edge = 71.5.
// Head crown at hatband (y=27): chord spans x=36.5..65.5 (width ~29).

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 55,
    y: 42,
    eyeSpan: 17.5,      // Left eye ~46.25, right eye ~63.75
    templeX: 32.5,      // Sunglasses arm terminates cleanly inside left head edge (30.5)
    rightTempleX: 71,   // Right head silhouette for visors/goggles
    angle: 0,
    eyeRadius: 4.1,
  },
  hat: {
    x: 51,
    y: 27,
    bandWidth: 29,      // Snug crown fit cleanly between pointed cat ears
    angle: -2,
    earMode: 'between',
  },
  neck: {
    x: 51,
    y: 58.5,
    width: 21,
  },
  torso: {
    x: 50,
    y: 69.5,
    width: 28,          // Exact shared mannequin clothing envelope
    height: 22,
  },
  handR: {
    x: 71.5,
    y: 71,
    angle: -12,
  },
  back: {
    x: 38,
    y: 61,
  },
  mouth: {
    x: 56,
    y: 51.6,
    scale: 0.96,
    kind: 'cat',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS                                                         */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plush rounded 3/4 tabby head
  {
    kind: 'path',
    d: 'M 30.5 43.5 C 30.5 29, 40 25.5, 51 25.5 C 62 25.5, 71.5 29.5, 71.5 43.5 C 71.5 53.5, 63 58.5, 51 58.5 C 39 58.5, 30.5 53.5, 30.5 43.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.2,
    lineJoin: 'round',
  },
  // Warm upper-left sunlit sheen
  {
    kind: 'rim',
    d: 'M 36.5 32 C 41.5 27.8, 49.5 27, 56.5 28',
    strokeWidth: 2.3,
    opacity: 0.55,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Classic Tabby 'M' forehead stripes shifted slightly 3/4 right
  {
    kind: 'path',
    d: 'M 48.5 27.2 L 50 33.4 M 54.5 26.6 L 54.5 34.4 M 60.5 27.2 L 59 33.4',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Subtle tabby cheek stripes on left cheek
  {
    kind: 'path',
    d: 'M 32 45.8 L 36.8 46.6 M 32.5 49.8 L 36.8 50.1',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.2,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Crisp inked whiskers (2 per cheek)
  {
    kind: 'group',
    skipInSilhouette: true,
    children: [
      { kind: 'line', x1: 24.5, y1: 45.5, x2: 33.5, y2: 47.2, stroke: 'stroke', strokeWidth: 1.9, lineCap: 'round' },
      { kind: 'line', x1: 24, y1: 50.4, x2: 33.5, y2: 50.4, stroke: 'stroke', strokeWidth: 1.9, lineCap: 'round' },
      { kind: 'line', x1: 77, y1: 45.2, x2: 69.2, y2: 47.2, stroke: 'stroke', strokeWidth: 1.9, lineCap: 'round' },
      { kind: 'line', x1: 77.5, y1: 49.8, x2: 69.2, y2: 50.2, stroke: 'stroke', strokeWidth: 1.9, lineCap: 'round' },
    ],
  },
];

/* ========================================================================== */
/* 4. EARS (Pointed Triangular Cat Ears)                                      */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 32 36.5 L 29 14.5 L 45 27.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  {
    kind: 'polygon',
    points: '34,32.5 32.5,19.8 41.5,27.8',
    fill: 'cheek',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 70 36.5 L 73 15 L 57 27.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  {
    kind: 'polygon',
    points: '68,32.5 69.5,20.2 60.5,27.8',
    fill: 'cheek',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT & NOSE                                                            */
/* ========================================================================== */

const SNOUT_BASE: readonly RigShapeSpec[] = [
  // Plump cream feline muzzle behind mouth expression
  {
    kind: 'ellipse',
    cx: 56,
    cy: 51,
    rx: 10.2,
    ry: 5.8,
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Cute coral-pink inverted triangle cat nose
  {
    kind: 'polygon',
    points: '53.4,47 58.6,47 56,50',
    fill: 'cheek',
    stroke: 'stroke',
    strokeWidth: 1.5,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 55.1,
    cy: 47.9,
    r: 0.75,
    fill: '#FFFFFF',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (High S-Curve Striped Cat Tail)                                    */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 36.5 76.5 C 21 76, 12 63, 15.5 45 C 17.5 35, 25.5 31, 29.5 36 C 32.5 40, 27.5 45.5, 24.5 50 C 21.5 57, 25 66.5, 37.5 69.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Classic russet tail stripes
  {
    kind: 'path',
    d: 'M 15.2 57.5 L 22.2 55.8 M 16 46.5 L 23.2 46.8 M 20.5 37 L 26.2 39.8',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.5,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. BODY, ARMS & LEGS (Shared Chibi Clothing Envelope)                      */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Chibi torso fitting cleanly inside x=36..64, y=58.5..80.5
  {
    kind: 'path',
    d: 'M 38.5 58.5 C 35 64.5, 35.5 76.5, 41 80.5 L 59.5 80.5 C 64.5 76.5, 65 65, 61.5 58.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Warm cream belly patch
  {
    kind: 'ellipse',
    cx: 52.5,
    cy: 71.5,
    rx: 8.6,
    ry: 7.2,
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Left flank tabby stripes
  {
    kind: 'path',
    d: 'M 36.8 67.5 L 41.5 68.2 M 36.8 72.5 L 41.5 73',
    fill: 'none',
    stroke: 'marking',
    strokeWidth: 2.3,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Upper-left sunlit shoulder rim
  {
    kind: 'rim',
    d: 'M 37.5 66.5 C 38.2 62.5, 40.5 60.2, 43.5 59.8',
    strokeWidth: 2.1,
    opacity: 0.55,
  },
  // Signature Logic Teal collar + golden bell (covered cleanly when wearing outfits)
  {
    kind: 'path',
    d: 'M 40.5 59.8 Q 51.5 64 61 59.8',
    fill: 'none',
    stroke: 'accent',
    strokeWidth: 3.8,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 40.5 59.8 Q 51.5 64 61 59.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.2,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 54.5,
    cy: 64,
    r: 3.1,
    gradient: BELL_GOLD,
    stroke: 'stroke',
    strokeWidth: 1.9,
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 54.9,
    cy: 64.7,
    r: 0.85,
    fill: 'stroke',
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Rear orange arm pivoting at shoulder (37, 63)
  {
    kind: 'path',
    d: 'M 39.5 61.5 C 34 62.5, 30 67.5, 30.5 72.5 C 31.5 75.5, 36.5 75, 40.5 70 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Cream rear paw
  {
    kind: 'ellipse',
    cx: 31.5,
    cy: 73,
    rx: 4.5,
    ry: 3.8,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Lead orange swipe forearm pivoting at shoulder (62, 64)
  {
    kind: 'path',
    d: 'M 60 63 C 65 63.5, 70 66, 72 70 C 71 74, 65.5 74.5, 60 71.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Raised cream swipe paw with pink toe-bean pad
  {
    kind: 'ellipse',
    cx: 71.5,
    cy: 71,
    rx: 5.2,
    ry: 4.3,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.6,
  },
  {
    kind: 'circle',
    cx: 72.7,
    cy: 71.4,
    r: 1.5,
    fill: 'cheek',
    skipInSilhouette: true,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 39.5 78.5 L 39 87.5 L 46 87.5 L 46.5 78.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 42.5,
    cy: 89,
    rx: 6.2,
    ry: 3.4,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 54 78.5 L 54.5 87.5 L 61.5 87.5 L 61 78.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 58.5,
    cy: 89,
    rx: 6.5,
    ry: 3.4,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const ORANGE_TABBY: CharacterAppearanceDef = {
  id: 'orange_tabby',
  name: 'Orange Tabby',
  tagline: 'Scrappy alley pouncer with nine lives and a golden bell',
  icon: 'lorc/cat',
  massClass: 'standard',
  motion: {
    breathCycleMs: 2600,
    breathIntensity: 0.032,
    tailCycleMs: 1800,
    tailWagDeg: 14,
    earSwayDeg: 7,
    idleTiltDeg: 1.5,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    earBack: { x: 38, y: 30 },
    earFront: { x: 63, y: 30 },
    tail: { x: 35, y: 74 },
  },
  faceCrop: { cx: 52, cy: 36, scale: 1.42 },
  parts: {
    head: HEAD,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    snoutOrBeak: SNOUT_BASE,
    snoutOverlay: SNOUT_OVERLAY,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    armFront: ARM_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
