import { COLORS } from '@/utils/colors';
import type { CharacterAppearanceDef, RigShapeSpec } from '../types';

/**
 * Pelican — Laid-Back Coastal Big-Scoop Oracle
 *
 * Crisp coastal white bird with a compact round cranium shifted subtly left
 * to balance his MASSIVE hooked golden upper bill and deep expandable tangerine
 * throat pouch jutting far right! Swept-back 3-feather coastal crest, Logic Teal
 * wing-tip bands, and webbed orange coastal feet.
 *
 * Socket benchmark: LONG-BEAK + COMPACT SKULL — tighter eyeSpan (14), compact
 * hatband (24.5) centered on his round head (x=46), and eyes positioned cleanly
 * above the bill hinge (y=38.5 vs bill top y=42.2) so shades perch right on his
 * golden beak bridge!
 */

/* ========================================================================== */
/* 1. PALETTE (2-Tone Overhead Storybook Lighting)                            */
/* ========================================================================== */

const PALETTE = {
  lit: '#FFFFFF',             // Bright sunlit coastal white plumage
  base: '#FFFDF7',            // Warm ivory-white feathers
  shadow: '#CBD5E1',          // Soft ocean-mist shadow
  secondaryLit: '#FDBA74',    // Warm sunlit tangerine throat pouch
  secondary: '#FF9538',       // Signature expandable tangerine pouch & feet
  secondaryShadow: '#C2410C', // Deep sunset pouch shadow
  accent: COLORS.actionYellow,// Hooked golden upper bill
  marking: COLORS.logicTeal,  // Coastal teal wing-tip feather stripes
  cheek: '#FF7169',           // Warm coastal blush
  iris: COLORS.slateCharcoal,
  lidFill: '#FFFDF7',
  darkEyeMask: false,
  stroke: COLORS.slateCharcoal,
} as const;

const BILL_GOLD = {
  lit: '#FEF08A',
  base: COLORS.actionYellow,
  shadow: '#CA8A04',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Compact Round Bird Skull + Massive Forward Bill Clearance)     */
/* ========================================================================== */
// Round head circle centered at (46, 40.5), rx=15.8, ry=15.5 (x=30.2..61.8).
// At eye level (y=38.5): left edge = 30.3, right edge = 61.7.
// Upper golden bill starts at y=42.2 — sunglasses bottom (~42.2) perches right on it!

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 49.5,
    y: 38.5,
    eyeSpan: 14,        // Compact bird eye span (left ~42.5, right ~56.5)
    templeX: 32,        // Lands cleanly inside Pelican's round left head edge (30.3)
    rightTempleX: 61.5, // Flush with right brow edge above the golden bill
    angle: 0,
    eyeRadius: 3.9,
  },
  hat: {
    x: 46,
    y: 26.5,
    bandWidth: 24.5,    // Compact round bird skull fit (centered squarely on head cx=46)
    angle: -2.5,
    earMode: 'behind',  // Swept 3-feather coastal crest pokes cleanly out behind hats!
  },
  neck: {
    x: 48.5,
    y: 58,
    width: 19,
  },
  torso: {
    x: 50,
    y: 69.5,
    width: 26,          // Lean coastal body aligned to shared mannequin envelope
    height: 22.5,
  },
  handR: {
    x: 76,
    y: 74.5,
    angle: 18,
  },
  back: {
    x: 38.5,
    y: 61,
  },
  mouth: {
    x: 64,
    y: 48.2,
    scale: 0.95,
    kind: 'beak_long',
  },
};

/* ========================================================================== */
/* 3. HEAD & COASTAL CREST                                                    */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Crisp round white coastal pelican cranium
  {
    kind: 'ellipse',
    cx: 46,
    cy: 40.5,
    rx: 15.8,
    ry: 15.5,
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.2,
  },
  // Graceful coastal neck bridge connecting head smoothly into shared torso
  {
    kind: 'path',
    d: 'M 39.5 53 C 39.5 57.5, 41 59.5, 44.5 60 L 54.5 60 C 56 57.5, 56 54.5, 54 52.5 Z',
    fill: 'primary',
    skipInSilhouette: true,
  },
  // Sunlit crown rim sheen
  {
    kind: 'rim',
    d: 'M 35.2 31.5 C 39 27.5, 44.8 26.5, 50.5 27.5',
    strokeWidth: 2.2,
    opacity: 0.7,
  },
];

// Jaunty swept-back 3-feather coastal crest (uses earBack so it sways gently behind hats!)
const EAR_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 39 27.5 C 31.5 17.5, 22.5 18, 27.5 26.5 C 21.5 22.5, 17 27, 26.5 32.5 C 22 31, 20.5 34.5, 29.5 36.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
];

// Earless front bird profile so hats & eyewear stay completely unobstructed
const EAR_FRONT: readonly RigShapeSpec[] = [];

/* ========================================================================== */
/* 4. SIGNATURE MASSIVE HOOKED GOLDEN BILL & EXPANDABLE TANGERINE POUCH       */
/* ========================================================================== */

const SNOUT_POUCH: readonly RigShapeSpec[] = [
  // Deep expandable tangerine throat pouch hanging boldly far right
  {
    kind: 'path',
    d: 'M 50 45.8 C 51 62.5, 84.5 63.8, 92.5 47.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 3.0,
    lineJoin: 'round',
  },
  // Soft sculptural throat-pouch contour ribs
  {
    kind: 'path',
    d: 'M 60 49.5 Q 64 56.5 70 57.2 M 71 49.2 Q 74.5 55.2 80 55.2',
    fill: 'none',
    stroke: '#C2410C',
    strokeWidth: 1.7,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const SNOUT_UPPER_BILL: readonly RigShapeSpec[] = [
  // Oversized sculpted golden upper bill with pronounced coastal hook tip
  {
    kind: 'path',
    d: 'M 51 42.2 L 90.5 42.2 C 94.8 42.2, 95.8 47.4, 91.2 49.6 L 88.8 46.5 L 51 46.8 Z',
    gradient: BILL_GOLD,
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Crisp sunlit ridge highlight along upper bill
  {
    kind: 'line',
    x1: 54.5,
    y1: 43.5,
    x2: 87.5,
    y2: 43.5,
    stroke: '#FFFDF5',
    strokeWidth: 1.6,
    lineCap: 'round',
    opacity: 0.72,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. TAIL (Crisp Coastal Tail Feather Tuft)                                  */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 37.5 75.5 L 22.5 72.5 C 24 68.5, 29.5 68.5, 37.8 71.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 22.8 72.4 L 28.2 71.5 L 27.4 74.4 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. BODY, COASTAL WINGS & WEBBED FEET (Shared Chibi Clothing Envelope)      */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Lean coastal snow-white body aligned to shared mannequin envelope (x=37..63, y=58.3..80.7)
  {
    kind: 'path',
    d: 'M 39.5 58.3 C 36.2 65, 36.5 76.8, 41.8 80.7 L 58.5 80.7 C 63.2 76.8, 63.8 65, 60.5 58.3 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 3.1,
    lineJoin: 'round',
  },
  // Subtle sculpted coastal breast plumage curve
  {
    kind: 'path',
    d: 'M 43 71.8 Q 50.5 75.8 58 71.8',
    fill: 'none',
    stroke: '#94A3B8',
    strokeWidth: 2.1,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // Sunlit upper-left shoulder rim
  {
    kind: 'rim',
    d: 'M 38.5 65.5 C 39.2 61.8, 41.5 59.8, 44.5 59.5',
    strokeWidth: 2.0,
    opacity: 0.65,
  },
];

const ARM_BACK: readonly RigShapeSpec[] = [
  // Swept-back feathered coastal left wing pivoting at shoulder (37, 63)
  {
    kind: 'path',
    d: 'M 39.5 61.2 C 30 61, 24.5 69.5, 28.5 75.8 C 32.5 79.2, 39.2 73, 40.8 65.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Signature Logic Teal coastal wing-tip feather band
  {
    kind: 'path',
    d: 'M 27.6 70.8 L 34 71.2 L 31.2 76.5 C 28.4 76.2, 27 73.8, 27.6 70.8 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
];

const ARM_FRONT: readonly RigShapeSpec[] = [
  // Feathered coastal right wing reaching outward to grip handR (76, 74.5) clear of throat pouch
  {
    kind: 'path',
    d: 'M 60 63.5 C 67.5 64.5, 77 69, 77.5 74.5 C 76.5 78.2, 68 77.2, 59.8 71.5 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.9,
    lineJoin: 'round',
  },
  // Signature Logic Teal coastal wing-tip feather band
  {
    kind: 'path',
    d: 'M 70.5 69.5 L 77 73 C 76.8 76, 74 77.2, 69.8 75.8 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
];

const LEG_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 40.5 79.5 L 40 87.5 L 45.2 87.5 L 45.8 79.5 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
  // Webbed orange coastal foot grounded at y=92
  {
    kind: 'ellipse',
    cx: 43,
    cy: 89.2,
    rx: 6.8,
    ry: 3.1,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 54 79.5 L 54.5 87.5 L 59.8 87.5 L 59.2 79.5 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.5,
    lineJoin: 'round',
  },
  // Webbed orange coastal foot grounded at y=92
  {
    kind: 'ellipse',
    cx: 58.2,
    cy: 89.2,
    rx: 7.2,
    ry: 3.1,
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.7,
  },
];

/* ========================================================================== */
/* 7. EXPORT CHARACTER DEFINITION                                             */
/* ========================================================================== */

export const PELICAN: CharacterAppearanceDef = {
  id: 'pelican',
  name: 'Pelican',
  tagline: 'Laid-back coastal oracle with a golden hooked bill and giant scoop pouch',
  icon: 'delapouite/eating-pelican',
  massClass: 'standard',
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
    earBack: { x: 35, y: 28 },
    earFront: { x: 56, y: 28 },
    tail: { x: 35, y: 74 },
  },
  faceCrop: { cx: 58, cy: 36.5, scale: 1.35 },
  parts: {
    head: HEAD,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    snoutOrBeak: SNOUT_POUCH,
    snoutOverlay: SNOUT_UPPER_BILL,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    armFront: ARM_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
