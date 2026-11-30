import { COLORS } from '@/utils/colors';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Emperor Penguin — Regal Deep-Freeze Sniper
 *
 * Tall, smooth tuxedo silhouette with crisp white facial masks, warm Emperor
 * golden-amber cheek crescents & neck glow, sleek swept golden feather crest,
 * mystic Logic Teal chest gem, sharp forward penguin beak, navy flippers,
 * and webbed orange feet.
 *
 * Socket highlight: Smooth earless dome (`earMode: 'behind'`) lets every hat
 * perch cleanly on top while the sleek golden crest feathers peek out behind,
 * and eyewear rests neatly right above the forward beak bridge!
 */

/* ========================================================================== */
/* 1. PALETTE (2-Tone Overhead Storybook Lighting)                            */
/* ========================================================================== */

const PALETTE = {
  lit: '#334155',             // Sunlit slate-navy tuxedo highlight
  base: '#1E293B',            // Deep regal tuxedo navy
  shadow: '#0F172A',          // Midnight antarctic shadow
  secondaryLit: '#FFFFFF',    // Crisp snow-white face mask & belly highlight
  secondary: '#F8FAFC',       // Clean ivory-white belly
  secondaryShadow: '#CBD5E1', // Cool glacier-gray bounce shadow
  accent: '#FBBF24',          // Emperor warm golden-amber glow & crest
  marking: COLORS.logicTeal,  // Mystic oracle chest gem
  cheek: '#FF7169',           // Warm blush & cheerful open-beak interior
  iris: '#1E293B',
  lidFill: '#FFFFFF',
  darkEyeMask: false,         // Eyes sit on bright white penguin face masks
  stroke: COLORS.slateCharcoal,
} as const;

const CREST_GOLD = {
  lit: '#FEF08A',
  base: '#FBBF24',
  shadow: '#D97706',
} as const;

const BEAK_ORANGE = {
  lit: '#FDBA74',
  base: '#FF9538',
  shadow: '#C2410C',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Smooth Regal Dome & Forward Beak Clearance Calibration)        */
/* ========================================================================== */
// Smooth head outline at eye level (y=40.5): left edge = 32.5, right edge = 67.5.
// Crown dome at hatband (y=26.5): chord spans x=37..63 (width ~26).
// Upper beak starts at y=44.5 — safely below eyewear lens bottom (~44.2)!

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 53.5,
    y: 40.5,
    eyeSpan: 15.5,      // Left eye ~45.75, right eye ~61.25
    templeX: 34,        // Lands cleanly inside Penguin's smooth left dome edge (32.5)
    rightTempleX: 67,   // Right dome contour for visors/goggles
    angle: 0,
    eyeRadius: 4.0,
  },
  hat: {
    x: 50,
    y: 26.5,
    bandWidth: 26,      // Smooth earless dome fit — hats sit regally centered
    angle: -1.5,
    earMode: 'behind',  // Swept golden crest feathers flow cleanly behind hats!
  },
  neck: {
    x: 50,
    y: 58,
    width: 20,
  },
  torso: {
    x: 50,
    y: 69.5,
    width: 26.5,        // Tall sleek tuxedo column inside shared clothing envelope
    height: 23,
  },
  handR: {
    x: 72,
    y: 70,
    angle: -10,
  },
  back: {
    x: 38.5,
    y: 60.5,
  },
  mouth: {
    x: 61,
    y: 48.3,
    scale: 0.9,
    kind: 'beak_short',
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Smooth Regal Dome + White Face Masks + Gold Glow)      */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Tall smooth sculpted tuxedo penguin dome
  {
    kind: 'path',
    d: 'M 50 25 C 60.5 25, 67.5 31.5, 67.5 42.5 C 67.5 52, 60.5 58, 50 58 C 39.5 58, 32.5 52, 32.5 42.5 C 32.5 31.5, 39.5 25, 50 25 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.2,
    lineJoin: 'round',
  },
  // Subtle cool glacier highlight on upper-left dome
  {
    kind: 'rim',
    d: 'M 37.5 32 C 41 28, 47 26.8, 53 27.6',
    stroke: '#94A3B8',
    strokeWidth: 2.1,
    opacity: 0.5,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // Crisp twin snow-white penguin face patches framing the eyes
  {
    kind: 'ellipse',
    cx: 45.8,
    cy: 41.4,
    rx: 7.4,
    ry: 7.8,
    fill: '#FFFFFF',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 60.2,
    cy: 41.4,
    rx: 6.7,
    ry: 7.5,
    fill: '#FFFFFF',
    skipInSilhouette: true,
  },
  // Lower white cheek bridge connecting into the golden neck glow
  {
    kind: 'ellipse',
    cx: 53.5,
    cy: 49.5,
    rx: 10.5,
    ry: 6.2,
    fill: '#FFFFFF',
    skipInSilhouette: true,
  },
  // Signature Emperor Penguin warm golden-amber auricular cheek crescent
  {
    kind: 'path',
    d: 'M 35.5 41.5 C 34 45.5, 35.8 51.5, 40.5 53.5 C 39.2 49.5, 38.8 45.2, 39.2 41.5 Z',
    gradient: CREST_GOLD,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. GOLDEN FEATHER CREST (Uses earBack so it sways gently behind hats!)     */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Sleek regal golden Emperor feather crest sweeping gracefully back-left
  {
    kind: 'path',
    d: 'M 43 26.5 C 37 18.5, 29 17.5, 25.5 22.5 C 29.8 23, 33 24.5, 35 27.5 C 29.5 25.5, 25.2 27, 23.5 31 C 28 31, 32.5 31.2, 36.5 32.5 Z',
    gradient: CREST_GOLD,
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
  // Delicate golden crown-tuft accent feather rising slightly above dome
  {
    kind: 'path',
    d: 'M 47 25.5 C 44.5 18.5, 39 14.5, 34 15.8 C 38.5 18.5, 41 21.5, 42 26 Z',
    gradient: CREST_GOLD,
    stroke: 'stroke',
    strokeWidth: 2.4,
    lineJoin: 'round',
  },
];

// Smooth earless front profile so hats & eyewear sit cleanly
const EAR_FRONT: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 5. SCULPTED PENGUIN BEAK (Forward-Right Snout)                             */
/* ========================================================================== */

const SNOUT_BEAK: readonly RigShapeSpec[] = [
  // Sculpted sharp forward-pointing regal penguin beak
  {
    kind: 'path',
    d: 'M 53.5 45.2 L 60.5 44 L 78 48.2 L 57.2 53.4 Z',
    gradient: BEAK_ORANGE,
    stroke: 'stroke',
    strokeWidth: 2.6,
    lineJoin: 'round',
  },
];

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  // Warm golden upper beak ridge highlight layered cleanly above mouth seam
  {
    kind: 'path',
    d: 'M 55.8 45.2 L 60.8 44.7 L 75.5 47.8 L 60.2 47.4 Z',
    fill: '#FFDE00',
    opacity: 0.85,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Neat Tuxedo Tail Feather Wedge)                                   */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 37.5 74.5 L 25 77.2 C 25.8 72.5, 30.2 70.2, 37.2 70.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 7. BODY, TUXEDO FLIPPERS & WEBBED FEET (Shared Chibi Clothing Envelope)    */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Tall sleek tuxedo column fitting cleanly inside x=36.8..63.2, y=57.8..81
  {
    kind: 'path',
    d: 'M 39.2 57.8 C 36 64.8, 36.2 76.8, 41.5 81 L 58.8 81 C 63.8 76.8, 64 64.8, 60.8 57.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Sunlit upper-left tuxedo sheen
  {
    kind: 'rim',
    d: 'M 38.2 64 C 37.8 68.5, 38.2 73.5, 40 77.5',
    stroke: '#94A3B8',
    strokeWidth: 2.0,
    opacity: 0.45,
  },
  // Crisp snow-white tuxedo belly oval
  {
    kind: 'ellipse',
    cx: 52,
    cy: 71.2,
    rx: 8.8,
    ry: 8.6,
    fill: 'secondary',
    skipInSilhouette: true,
  },
  // Warm Emperor golden-amber upper chest glow (covered cleanly by outfits)
  {
    kind: 'path',
    d: 'M 43.2 63.5 C 45.2 58.5, 58.8 58.5, 60.5 63.5 C 57 67, 46.5 67, 43.2 63.5 Z',
    fill: 'accent',
    opacity: 0.9,
    skipInSilhouette: true,
  },
  // Signature Mystic Logic Teal chest gem
  {
    kind: 'polygon',
    points: '52.2,59.5 55.4,63.2 52.2,66.8 49,63.2',
    fill: 'marking',
    stroke: 'stroke',
    strokeWidth: 1.8,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Trailing sleek navy left flipper pivoting at shoulder (37, 63)
  {
    kind: 'path',
    d: 'M 39.2 61.2 C 32.2 63.5, 26.8 71.5, 29.8 75 C 33 77.2, 38.2 71.5, 40.2 65.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Forward-casting regal right flipper reaching grip handR (72, 70)
  {
    kind: 'path',
    d: 'M 60 62.5 C 67.2 62.8, 75.2 65.5, 75.5 70.2 C 75.5 74.2, 67.5 74.5, 60 70.8 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 40.5 79.5 L 40 87.5 L 45.5 87.5 L 46 79.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
  // Webbed bright orange penguin foot grounded at y=92
  {
    kind: 'ellipse',
    cx: 43,
    cy: 89.2,
    rx: 6.8,
    ry: 3.2,
    gradient: BEAK_ORANGE,
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 54 79.5 L 54.5 87.5 L 60 87.5 L 59.5 79.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
  // Webbed bright orange penguin foot grounded at y=92
  {
    kind: 'ellipse',
    cx: 58.2,
    cy: 89.2,
    rx: 7.2,
    ry: 3.2,
    gradient: BEAK_ORANGE,
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

/* ========================================================================== */
/* 8. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const EMPEROR_PENGUIN: CharacterAppearanceDef = {
  id: 'emperor_penguin',
  name: 'Emperor Penguin',
  tagline: 'Regal deep-freeze sniper with golden crest plumes and tuxedo poise',
  icon: 'delapouite/penguin',
  massClass: 'standard',
  motion: {
    breathCycleMs: 3000,
    breathIntensity: 0.026,
    tailCycleMs: 2200,
    tailWagDeg: 8,
    earSwayDeg: 6,
    idleTiltDeg: 3.2,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    earBack: { x: 40, y: 27 },
    earFront: { x: 60, y: 27 },
    tail: { x: 36, y: 75 },
  },
  faceCrop: { cx: 52.5, cy: 36, scale: 1.42 },
  parts: {
    head: HEAD,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    snoutOrBeak: SNOUT_BEAK,
    snoutOverlay: SNOUT_OVERLAY,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    armFront: ARM_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
