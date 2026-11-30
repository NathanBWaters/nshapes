import { COLORS } from '@/utils/colors';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Badger — Bold Brawler & Heavyweight Gambler
 *
 * Broad, sturdy wedge-round white head with bold vertical dark war-stripes
 * across both eyes, low white-rimmed round ears, chunky dark charcoal torso
 * with champion gold belt buckle, raised boxing fists, and stubby tail.
 *
 * Socket benchmark: WIDE HEAD — widest eyeSpan (21), widest hatband (34.5),
 * and far-left templeX (28) so eyewear bridges stretch cleanly across his
 * broad snout and temple arms reach cleanly to the side of his wide skull!
 */

/* ========================================================================== */
/* 1. PALETTE (2-Tone Overhead Storybook Lighting)                            */
/* ========================================================================== */

const PALETTE = {
  lit: '#475569',             // Cool slate brawler highlight
  base: '#334155',            // Deep charcoal-slate fur
  shadow: '#1E293B',          // Heavy shadow slate
  secondaryLit: '#FFFFFF',    // Crisp snow-white head & ear rims
  secondary: '#F8FAFC',       // Clean white mask fur
  secondaryShadow: '#CBD5E1', // Cool pale gray bounce shadow
  accent: COLORS.actionYellow,// Champion gold belt buckle
  marking: '#273142',         // Bold charcoal facial war-stripes
  cheek: '#FF7169',           // Warm blush
  iris: '#1E293B',
  lidFill: '#334155',
  darkEyeMask: true,          // Eyes sit inside dark war-stripes -> crisp white sclera contrast!
  stroke: COLORS.slateCharcoal,
} as const;

const ASH_CHEST = {
  lit: '#94A3B8',
  base: '#64748B',
  shadow: '#475569',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Broad Heavyweight Head & Torso Calibration)                    */
/* ========================================================================== */
// Wide head outline at eye level (y=42): left edge = 26.2, right edge = 74.8.
// Broad crown at hatband (y=27): chord spans x=33.3..67.7 (width ~34.5).

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 54,
    y: 42,
    eyeSpan: 21,        // Widest eye span (left ~43.5, right ~64.5)
    templeX: 28,        // Stretches cleanly to Badger's wide left head edge (26.2)
    rightTempleX: 74,   // Wide visor/goggle right edge
    angle: 0,
    eyeRadius: 4.1,
  },
  hat: {
    x: 50.5,
    y: 27,
    bandWidth: 34.5,    // Widest hatband — fits squarely between his low round ears
    angle: -1,
    earMode: 'between',
  },
  neck: {
    x: 50.5,
    y: 58.5,
    width: 24,
  },
  torso: {
    x: 50,
    y: 69.5,
    width: 31.5,        // Broad brawler shoulders (computeOutfitFit scaleX = 1.13)
    height: 22.5,
  },
  handR: {
    x: 74,
    y: 69,
    angle: -18,
  },
  back: {
    x: 36.5,
    y: 61,
  },
  mouth: {
    x: 55,
    y: 52.8,
    scale: 1.0,
    kind: 'mammal',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Broad White Wedge Head + Bold Vertical War-Stripes)    */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Broad sturdy wedge-round white badger head
  {
    kind: 'path',
    d: 'M 50.5 26 C 63.5 26, 74.5 31.5, 75 44.5 C 75.2 53.5, 65.5 58.5, 50.5 58.5 C 35.5 58.5, 25.8 53.5, 26 44.5 C 26.5 31.5, 37.5 26, 50.5 26 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 3.3,
    lineJoin: 'round',
  },
  // Warm top-left crown sheen
  {
    kind: 'rim',
    d: 'M 36.5 29.8 C 42 27.6, 49.5 27.2, 56 28',
    strokeWidth: 2.2,
    opacity: 0.65,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Left dark war-stripe centered squarely behind left eye (x ~ 43.5)
  {
    kind: 'path',
    d: 'M 39.5 27.4 C 33.8 32, 33 43.5, 36.5 53.5 L 47.6 52 C 47 42, 47.2 32.5, 48.6 27 Z',
    fill: 'stroke',
    skipInSilhouette: true,
  },
  // Right dark war-stripe centered squarely behind right eye (x ~ 64.5)
  {
    kind: 'path',
    d: 'M 61.5 27.4 C 67.2 32, 68.8 43.5, 65.5 53.5 L 57.2 52 C 58 42, 57.5 32.5, 56 27 Z',
    fill: 'stroke',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Low Wide-Set White-Rimmed Round Badger Ears)                      */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 30,
    cy: 30,
    r: 6.8,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 3.1,
  },
  {
    kind: 'circle',
    cx: 30.2,
    cy: 30.4,
    r: 3.5,
    fill: 'primary',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'circle',
    cx: 71,
    cy: 30.5,
    r: 6.6,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 3.1,
  },
  {
    kind: 'circle',
    cx: 70.8,
    cy: 30.9,
    r: 3.4,
    fill: 'primary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT & NOSE                                                            */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Broad tough dark snout pad shifted 3/4 right
  {
    kind: 'ellipse',
    cx: 54.8,
    cy: 48.3,
    rx: 4.5,
    ry: 2.9,
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'circle',
    cx: 53.4,
    cy: 47.4,
    r: 1.0,
    fill: '#FFFFFF',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Stubby White-Tipped Badger Tail)                                  */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 35 76.5 C 25.5 78.5, 19.5 72.5, 21.2 66.5 C 23 62.5, 29.5 64.5, 34.5 71.5 Z',
    gradient: ASH_CHEST,
    stroke: 'stroke',
    strokeWidth: 3.0,
    lineJoin: 'round',
  },
  {
    kind: 'circle',
    cx: 23.2,
    cy: 68,
    r: 3.1,
    fill: 'secondary',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 7. BODY, BOXING FISTS & BOOTS                                              */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Broad chunky brawler torso matching sockets.torso (w=31.5, h=22.5)
  {
    kind: 'path',
    d: 'M 36.5 58.3 C 32.8 64.5, 33.5 76.8, 39.5 80.7 L 60.5 80.7 C 66.5 76.8, 67.2 64.5, 63.5 58.3 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.2,
    lineJoin: 'round',
  },
  // Broad hunched shoulder highlight
  {
    kind: 'rim',
    d: 'M 36 65.5 C 37 61.5, 40.5 59.5, 45 59.2',
    stroke: '#CBD5E1',
    strokeWidth: 2.2,
    opacity: 0.45,
  },
  // Ash-gray muscular chest
  {
    kind: 'ellipse',
    cx: 51.5,
    cy: 70.5,
    rx: 10.2,
    ry: 7.4,
    gradient: ASH_CHEST,
    skipInSilhouette: true,
  },
  // Champion belt & gold buckle (covered cleanly when wearing outfits)
  {
    kind: 'path',
    d: 'M 36.2 75.5 Q 50.5 78.2 64 75',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 3.4,
    skipInSilhouette: true,
  },
  {
    kind: 'polygon',
    points: '48.2,74.2 54.8,74.2 54.2,79.2 48.8,79.2',
    fill: 'accent',
    stroke: 'stroke',
    strokeWidth: 1.6,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Muscular rear brawler forearm anchoring cocked uppercut fist
  {
    kind: 'path',
    d: 'M 38 61.5 C 32.5 62, 27.5 65.5, 28 71 C 29 74.8, 35 74.8, 39.5 70 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.0,
    lineJoin: 'round',
  },
  // Cocked rear boxing fist with white knuckle lines
  {
    kind: 'circle',
    cx: 28.5,
    cy: 71.5,
    r: 6.0,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
  },
  {
    kind: 'group',
    skipInSilhouette: true,
    children: [
      { kind: 'line', x1: 26, y1: 67.5, x2: 26, y2: 70.2, stroke: 'secondary', strokeWidth: 1.7, lineCap: 'round' },
      { kind: 'line', x1: 28.5, y1: 66.8, x2: 28.5, y2: 69.8, stroke: 'secondary', strokeWidth: 1.7, lineCap: 'round' },
      { kind: 'line', x1: 31, y1: 67.5, x2: 31, y2: 70.2, stroke: 'secondary', strokeWidth: 1.7, lineCap: 'round' },
    ],
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Muscular lead boxing forearm raised forward-right
  {
    kind: 'path',
    d: 'M 61 63.5 C 66.5 62, 72 63.5, 74.5 68.2 C 74 72.5, 67.5 73.5, 60.5 71.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.0,
    lineJoin: 'round',
  },
  // Raised guard boxing fist with white knuckle lines
  {
    kind: 'circle',
    cx: 74,
    cy: 69,
    r: 6.4,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
  },
  {
    kind: 'group',
    skipInSilhouette: true,
    children: [
      { kind: 'line', x1: 71.4, y1: 64.5, x2: 71.4, y2: 67.4, stroke: 'secondary', strokeWidth: 1.8, lineCap: 'round' },
      { kind: 'line', x1: 74, y1: 63.8, x2: 74, y2: 67, stroke: 'secondary', strokeWidth: 1.8, lineCap: 'round' },
      { kind: 'line', x1: 76.6, y1: 64.5, x2: 76.6, y2: 67.4, stroke: 'secondary', strokeWidth: 1.8, lineCap: 'round' },
    ],
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 38.5 78.5 L 37.8 87.5 L 45.8 87.5 L 46.2 78.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 41.5,
    cy: 89,
    rx: 7.0,
    ry: 3.6,
    fill: '#1E293B',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 54 78.5 L 54.5 87.5 L 62.5 87.5 L 61.8 78.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  {
    kind: 'ellipse',
    cx: 59,
    cy: 89,
    rx: 7.2,
    ry: 3.6,
    fill: '#1E293B',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const BADGER: CharacterAppearanceDef = {
  id: 'badger',
  name: 'Badger',
  tagline: 'Broad-shouldered brawler with bold war-stripes and iron fists',
  icon: 'caro-asercion/badger',
  massClass: 'heavy',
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
    earBack: { x: 32, y: 31 },
    earFront: { x: 70, y: 31 },
    armBack: { x: 36, y: 63 },
    armFront: { x: 63, y: 64 },
    tail: { x: 34, y: 75 },
  },
  faceCrop: { cx: 51, cy: 36.5, scale: 1.4 },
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
