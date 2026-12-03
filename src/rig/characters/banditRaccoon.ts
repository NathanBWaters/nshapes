import { MANNEQUIN, MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import type {
  CharacterAppearanceDef,
  PawGestureId,
  RigCharacterId,
  RigCharacterName,
  RigShapeSpec,
} from '../types';

/**
 * Bandit Raccoon — Fluffy Silver-Gray & Cream Mochi Trash-Panda (Phase 4 Articulated Studio Rig)
 *
 * Pure-code Mashimaro mochi 16-bone 2.5D skeletal rig (`100×100` unified front-facing mannequin):
 * - Soft silver-gray plush coat (`#9AA1AA`), fluffy cream muzzle/cheeks/chest-ruff/belly (`#F5EFE6`),
 *   iconic warm charcoal (`#3A3539`) bandit eye-mask markings cleanly framing both eye sockets
 *   (`darkEyeMask: true` so every eye style & emotion pops with crisp contrast!), and zero default clothes!
 * - Perky cream-rimmed rounded raccoon ears (`EAR_BACK`/`EAR_FRONT`) with `hat.earMode: 'between'`
 *   so all 17 hats sit snugly between them!
 * - Bouncy plump ringed charcoal-and-silver bushy tail (`TAIL`) for an instant unmistakable `#121212` silhouette!
 * - Volumetric silver-gray `HEAD_BACK` with charcoal crown stripe for crisp 360° spins!
 * - Seamless 2-segment silver-to-charcoal feathered sneaky bandit arms + all 6 Klei paw gestures
 *   (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`) + grounded dark-charcoal raccoon feet!
 */

/* ========================================================================== */
/* 1. PALETTE & FEATHERED SILVER-TO-CHARCOAL BANDIT PAW GRADIENTS             */
/* ========================================================================== */

const PALETTE = {
  lit: '#B8BFC8',             // Soft sunlit silver-gray highlight
  base: '#9AA1AA',            // Signature soft silver-gray mochi raccoon coat
  shadow: '#7B828C',          // Soft pewter-slate cel bounce shadow
  secondaryLit: '#FFFDF8',    // Bright warm parchment highlight
  secondary: '#F5EFE6',       // Fluffy cream muzzle, cheeks, chest ruff & belly
  secondaryShadow: '#DCD1C1', // Warm toasted-cream cel shadow
  accent: '#59545B',          // Soft warm slate-charcoal mid-tone
  marking: '#3A3539',         // Iconic warm charcoal bandit mask, paws & tail rings
  cheek: MOCHI_BLUSH,         // Warm dusty-rose plush cheek blush
  iris: '#F5EFE6',
  lidFill: '#3A3539',
  darkEyeMask: true,          // Crisp high-contrast eye inversion inside dark bandit mask!
  stroke: MOCHI_INK,
} as const;

const SILVER_SHADOW = '#7A818B';
const CREAM_SHADOW = '#DAD0BF';
const CHARCOAL_PAW = '#3A3539';
const CHARCOAL_KNUCKLE = '#6E6870';
const BANDIT_PAD_ROSE = '#D88D88';

/** Feathered silver-to-charcoal bandit cuff gradient dipping lower wrist into dark sneaky paws! */
const BANDIT_WRIST_GRADIENT = {
  lit: '#9AA1AA',
  base: '#5D5A60',
  shadow: '#3A3539',
  x1: '0.5',
  y1: '0',
  x2: '0.5',
  y2: '1',
  stops: [
    { offset: 0, color: '#9AA1AA' },
    { offset: 0.42, color: '#878B93' },
    { offset: 0.68, color: '#4B464B' },
    { offset: 1, color: '#3A3539' },
  ],
} as const;

const CHARCOAL_PAW_GRADIENT = {
  lit: '#544E55',
  base: '#3A3539',
  shadow: '#2B262A',
} as const;

/* ========================================================================== */
/* 2. SOCKETS (Unified Plump Front-Facing Mochi Mannequin Alignment)          */
/* ========================================================================== */

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: {
    x: 50,
    y: 41.0,
    eyeSpan: 24,        // Centered cleanly inside both warm-charcoal bandit mask patches (38 & 62)
    templeX: 22,        // Tufted wide plush raccoon cheeks
    rightTempleX: 78,
    angle: 0,
    eyeRadius: 4.2,
  },
  hat: {
    x: 50,
    y: 21.5,
    bandWidth: 36,      // Hats nestle cleanly between perky cream-rimmed raccoon ears!
    angle: 0,
    earMode: 'between',
  },
  neck: {
    x: 50,
    y: 57.5,
    width: 39,
  },
  torso: {
    x: 50,
    y: 73.0,
    width: 58,          // Plump silver-gray pear body with fluffy cream chest bib
    height: 31,
  },
  handR: {
    x: 82.2,
    y: 74.2,
    angle: 16,
  },
  back: {
    x: 50,
    y: 58,
  },
  mouth: {
    x: 50,
    y: 47.8,
    scale: 0.98,
    kind: 'canine',     // Sweet mischievous plush 'w' smile below glossy dark nose
  },
};

/* ========================================================================== */
/* 3. HEAD & MARKINGS (Tufted Cheek Fluff + Iconic Charcoal Bandit Eye-Mask!) */
/* ========================================================================== */

const HEAD: readonly RigShapeSpec[] = [
  // Plump wide silver-gray mochi raccoon head with cute tufted plush cheek points (x=19.6..80.4, y=21.2..58.2)
  {
    kind: 'path',
    d: 'M 50 21.2 C 63.6 21.2, 72.8 28.4, 75.2 38.6 L 80.2 44.4 C 76.2 52.4, 64.4 58.2, 50 58.2 C 35.6 58.2, 23.8 52.4, 19.8 44.4 L 24.8 38.6 C 27.2 28.4, 36.4 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'none',
  },
  // Open outer hand-inked contour framing crown & tufted cheek points, easing softly at throat
  {
    kind: 'path',
    d: 'M 33.4 55.6 C 26.8 52.8, 22.0 48.6, 19.8 44.4 L 24.8 38.6 C 27.2 28.4, 36.4 21.2, 50 21.2 C 63.6 21.2, 72.8 28.4, 75.2 38.6 L 80.2 44.4 C 78.0 48.6, 73.2 52.8, 66.6 55.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineCap: 'round',
    lineJoin: 'round',
  },
  // Glossy cream highlight pill on upper-left crown (matching concept art!)
  {
    kind: 'ellipse',
    cx: 40.4,
    cy: 25.8,
    rx: 4.2,
    ry: 1.75,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.86,
    transform: 'rotate(-20 40.4 25.8)',
    skipInSilhouette: true,
  },
];

// Volumetric silver-gray tufted back-of-head with subtle charcoal dorsal crown stripe for 360° spins!
const HEAD_BACK: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 50 21.2 C 63.6 21.2, 72.8 28.4, 75.2 38.6 L 80.2 44.4 C 76.2 52.4, 64.4 58.2, 50 58.2 C 35.6 58.2, 23.8 52.4, 19.8 44.4 L 24.8 38.6 C 27.2 28.4, 36.4 21.2, 50 21.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Cozy cream cheek-edge wrap peeking on left & right tufted corners from behind
  {
    kind: 'path',
    d: 'M 21.0 44.8 L 28.4 48.6 C 26.0 52.0, 23.8 49.8, 21.0 44.8 Z M 79.0 44.8 L 71.6 48.6 C 74.0 52.0, 76.2 49.8, 79.0 44.8 Z',
    fill: 'secondary',
    opacity: 0.78,
    skipInSilhouette: true,
  },
  // Subtle tapered charcoal crown stripe running down back of raccoon head
  {
    kind: 'path',
    d: 'M 47.4 21.8 C 46.8 31.0, 47.8 42.0, 50 48.0 C 52.2 42.0, 53.2 31.0, 52.6 21.8 Z',
    fill: 'marking',
    opacity: 0.42,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 30.0 52.2 C 39.2 57.6, 60.8 57.6, 70.0 52.2 C 60.8 55.6, 39.2 55.6, 30.0 52.2 Z',
    fill: SILVER_SHADOW,
    opacity: 0.36,
    skipInSilhouette: true,
  },
  {
    kind: 'rim',
    d: 'M 37.6 25.0 C 42.0 22.8, 47.8 22.2, 53.6 22.8',
    stroke: MOCHI_HIGHLIGHT,
    strokeWidth: 2.0,
    opacity: 0.48,
  },
];

const MARKINGS: readonly RigShapeSpec[] = [
  // 1. Fluffy cream lower cheeks, muzzle & delicate bright eyebrow-bridge framing the bandit mask!
  {
    kind: 'path',
    d: 'M 21.4 44.2 C 25.0 34.4, 34.4 30.8, 44.2 34.0 C 47.2 35.0, 48.4 39.0, 50 39.0 C 51.6 39.0, 52.8 35.0, 55.8 34.0 C 65.6 30.8, 75.0 34.4, 78.6 44.2 C 74.6 52.4, 63.8 57.6, 50 57.6 C 36.2 57.6, 25.4 52.4, 21.4 44.2 Z',
    fill: 'secondary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Soft warm cream cel-shadow along lower chin + whisper-soft chin crease
  {
    kind: 'path',
    d: 'M 31.0 54.0 C 38.6 57.6, 61.4 57.6, 69.0 54.0 C 61.4 56.4, 38.6 56.4, 31.0 54.0 Z',
    fill: CREAM_SHADOW,
    opacity: 0.66,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 34.4 55.8 C 41.0 58.4, 59.0 58.4, 65.6 55.8',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 1.55,
    opacity: 0.66,
    lineCap: 'round',
    skipInSilhouette: true,
  },
  // 2. ICONIC WARM CHARCOAL `#3A3539` BANDIT EYE-MASK PATCHES cleanly framing left (38, 41) & right (62, 41) eyes!
  //    Tucked neatly above rosy cheek blush ovals so cheeks shine warmly on the fluffy cream fur below!
  {
    kind: 'path',
    d: 'M 25.4 43.2 C 24.8 38.0, 31.6 33.8, 39.2 34.8 C 44.6 35.6, 46.6 39.0, 46.0 42.8 C 45.2 46.2, 40.4 47.0, 34.0 46.6 C 28.6 46.2, 25.8 45.2, 25.4 43.2 Z',
    fill: 'marking',
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 74.6 43.2 C 75.2 38.0, 68.4 33.8, 60.8 34.8 C 55.4 35.6, 53.4 39.0, 54.0 42.8 C 54.8 46.2, 59.6 47.0, 66.0 46.6 C 71.4 46.2, 74.2 45.2, 74.6 43.2 Z',
    fill: 'marking',
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Seamless silver-gray forehead bridge V descending smoothly from crown fur between the cream brow rims
  {
    kind: 'path',
    d: 'M 45.2 29.4 C 46.8 33.4, 48.6 37.8, 50 40.4 C 51.4 37.8, 53.2 33.4, 54.8 29.4 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 4. EARS (Perky Cream-Rimmed Rounded Triangular Raccoon Ears!)              */
/* ========================================================================== */

const EAR_BACK: readonly RigShapeSpec[] = [
  // Outer perky rounded raccoon ear (`x=22.4..41.8, y=10.6..32.6` — clean central crown for hats!)
  {
    kind: 'path',
    d: 'M 24.4 32.4 C 21.8 23.0, 22.8 13.0, 26.8 11.2 C 31.2 9.4, 38.4 16.0, 41.8 23.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  // Silver-gray ear backing rim inside cream edge
  {
    kind: 'path',
    d: 'M 25.8 30.8 C 23.8 23.4, 24.6 15.6, 27.6 14.0 C 31.2 12.6, 36.8 17.8, 39.6 23.6 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  // Warm charcoal inner raccoon ear hollow
  {
    kind: 'path',
    d: 'M 27.8 29.0 C 26.2 23.4, 26.6 17.6, 28.6 16.4 C 31.2 15.6, 35.4 19.6, 37.4 23.8 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Soft cream inner-ear fluff notch
  {
    kind: 'path',
    d: 'M 30.6 27.2 L 33.4 25.6 L 32.4 24.2 L 35.6 23.4',
    fill: 'none',
    stroke: 'secondary',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 75.6 32.4 C 78.2 23.0, 77.2 13.0, 73.2 11.2 C 68.8 9.4, 61.6 16.0, 58.2 23.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: 2.8,
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 74.2 30.8 C 76.2 23.4, 75.4 15.6, 72.4 14.0 C 68.8 12.6, 63.2 17.8, 60.4 23.6 Z',
    fill: 'primary',
    stroke: 'none',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 72.2 29.0 C 73.8 23.4, 73.4 17.6, 71.4 16.4 C 68.8 15.6, 64.6 19.6, 62.6 23.8 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 69.4 27.2 L 66.6 25.6 L 67.6 24.2 L 64.4 23.4',
    fill: 'none',
    stroke: 'secondary',
    strokeWidth: MOCHI_STROKE.inner,
    lineCap: 'round',
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 5. SNOUT OVERLAY (Cute Glossy Dark Raccoon Button Nose!)                   */
/* ========================================================================== */

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  {
    kind: 'path',
    d: 'M 47.0 44.6 C 47.0 43.3, 53.0 43.3, 53.0 44.6 C 53.0 46.2, 51.0 47.2, 50 47.2 C 49.0 47.2, 47.0 46.2, 47.0 44.6 Z',
    fill: 'stroke',
    skipInSilhouette: true,
  },
  {
    kind: 'ellipse',
    cx: 48.9,
    cy: 44.3,
    rx: 1.0,
    ry: 0.55,
    fill: MOCHI_HIGHLIGHT,
    opacity: 0.72,
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 6. TAIL (Bouncy Plump Ringed Charcoal-and-Silver Bushy Raccoon Tail!)      */
/* ========================================================================== */

const TAIL: readonly RigShapeSpec[] = [
  // Lush bushy rounded raccoon tail sweeping playfully out right (`x=69..96, y=61..87`)
  {
    kind: 'path',
    d: 'M 69.8 85.4 C 81.2 87.8, 93.4 81.8, 95.4 71.2 C 96.4 64.6, 92.2 59.8, 86.2 61.2 C 81.0 62.6, 75.8 68.4, 70.6 74.6 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: 2.75,
    lineJoin: 'round',
  },
  // Ring 1 (charcoal base band near hip)
  {
    kind: 'path',
    d: 'M 73.2 72.2 C 75.8 75.6, 76.8 80.6, 75.2 85.2 L 79.4 85.6 C 81.4 80.4, 80.2 74.2, 77.2 68.6 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Ring 2 (mid-tail bold charcoal stripe)
  {
    kind: 'path',
    d: 'M 81.2 64.6 C 84.8 69.2, 86.4 75.8, 84.4 83.2 L 88.8 80.8 C 91.2 74.2, 89.8 67.2, 85.6 62.0 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Ring 3 (rounded dark charcoal raccoon tail tip!)
  {
    kind: 'path',
    d: 'M 89.6 61.2 C 93.8 62.2, 96.2 66.4, 95.2 71.6 C 94.6 74.6, 93.2 77.0, 91.2 79.0 C 92.6 72.6, 91.8 66.2, 89.6 61.2 Z',
    fill: 'marking',
    skipInSilhouette: true,
  },
  // Re-stroke crisp outer tail contour over charcoal rings so edges stay 100% razor-clean!
  {
    kind: 'path',
    d: 'M 69.8 85.4 C 81.2 87.8, 93.4 81.8, 95.4 71.2 C 96.4 64.6, 92.2 59.8, 86.2 61.2 C 81.0 62.6, 75.8 68.4, 70.6 74.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: 2.75,
    lineCap: 'round',
    lineJoin: 'round',
  },
];

/* ========================================================================== */
/* 7. PLUMP SILVER-GRAY TORSO, FLUFFY CREAM CHEST RUFF & SOFT CREAM BELLY     */
/* ========================================================================== */

const TORSO_BASE: readonly RigShapeSpec[] = [
  // Plump silver-gray pear body (`x=21..79, y=55.2..89.6`)
  {
    kind: 'path',
    d: 'M 30.8 55.2 C 22.8 61.8, 20.4 75.2, 25.0 84.0 C 29.4 88.8, 38.8 89.8, 50 89.8 C 61.2 89.8, 70.6 88.8, 75.0 84.0 C 79.6 75.2, 77.2 61.8, 69.2 55.2 Z',
    fill: 'primary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.outer,
    lineJoin: 'round',
  },
  // Soft pewter cel-shadow along lower-right flank
  {
    kind: 'path',
    d: 'M 70.8 60.2 C 77.0 68.0, 76.6 80.2, 70.6 85.6 C 64.4 89.0, 48.0 89.2, 38.8 88.0 C 53.8 88.0, 66.4 83.8, 70.4 74.6 C 72.0 70.0, 72.0 64.4, 70.8 60.2 Z',
    fill: SILVER_SHADOW,
    opacity: 0.34,
    skipInSilhouette: true,
  },
  // Soft cream rounded lower belly oval (`#F5EFE6`)
  {
    kind: 'path',
    d: 'M 50 61.2 C 60.6 61.2, 68.4 67.4, 67.8 76.6 C 67.2 84.2, 59.8 88.0, 50 88.0 C 40.2 88.0, 32.8 84.2, 32.2 76.6 C 31.6 67.4, 39.4 61.2, 50 61.2 Z',
    fill: 'secondary',
    opacity: 0.94,
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 36.2 84.4 C 42.4 88.0, 57.6 88.0, 63.8 84.4 C 57.4 86.6, 42.6 86.6, 36.2 84.4 Z',
    fill: CREAM_SHADOW,
    opacity: 0.62,
    skipInSilhouette: true,
  },
  // Adorable fluffy multi-tuft cream chest ruff right under chin (concept art exact!)
  {
    kind: 'path',
    d: 'M 34.4 56.2 C 33.4 61.8, 35.6 66.2, 39.2 67.4 L 40.8 65.8 C 42.4 69.8, 45.4 71.8, 48.0 71.6 L 50.0 73.6 L 52.0 71.6 C 54.6 71.8, 57.6 69.8, 59.2 65.8 L 60.8 67.4 C 64.4 66.2, 66.6 61.8, 65.6 56.2 Z',
    fill: 'secondary',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.inner,
    lineJoin: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 8. SEAMLESS 2-SEGMENT ARMS + SNEAKY DARK-CHARCOAL BANDIT PAW GESTURES      */
/* ========================================================================== */

function buildRaccoonUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  // Shoulder S = (28.2, 63.8) left / (71.8, 63.8) right -> Elbow E = (22.0, 68.8) / (78.0, 68.8)
  const sx = 50 + side * 21.8;
  const ex = 50 + side * 28.0;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);

  return [
    { kind: 'circle', cx: sx, cy: 63.8, r: 4.5, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(-2.4)} 60.4 L ${xe(1.8)} 65.0 A 4.0 4.0 0 0 ${side > 0 ? 1 : 0} ${xe(-2.0)} 72.6 L ${x(-3.0)} 67.6 Z`,
      fill: 'primary',
      stroke: 'none',
    },
    { kind: 'circle', cx: ex, cy: 68.8, r: 4.0, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(1.6)} 60.0 C ${x(5.0)} 61.6, ${xe(-0.4)} 63.6, ${xe(2.0)} 65.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 68.4 C ${x(1.2)} 70.2, ${xe(-3.4)} 71.6, ${xe(-1.8)} 72.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.1,
      lineCap: 'round',
    },
  ];
}

function buildRaccoonForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  // Elbow E = (22.0, 68.8) / (78.0, 68.8) -> Dark charcoal bandit paw P = (17.8, 74.2) / (82.2, 74.2)
  const ex = 50 + side * 28.0;
  const px = 50 + side * 32.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const xp = (dx: number) => +(px + side * dx).toFixed(2);

  const elbowBridge: RigShapeSpec[] = [
    { kind: 'circle', cx: ex, cy: 68.8, r: 3.95, fill: 'primary', stroke: 'none' },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.4 C ${xp(1.8)} 67.8, ${xp(3.4)} 70.6, ${xp(2.4)} 73.6 L ${xp(-2.4)} 75.6 C ${xp(-4.0)} 74.0, ${x(-2.8)} 73.2, ${x(-1.8)} 72.6 Z`,
      gradient: BANDIT_WRIST_GRADIENT,
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${x(2.0)} 65.6 C ${xp(1.2)} 67.4, ${xp(2.8)} 69.6, ${xp(3.0)} 71.6`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
    },
    {
      kind: 'path',
      d: `M ${x(-1.8)} 72.6 C ${xp(-3.0)} 73.6, ${xp(-3.2)} 74.4, ${xp(-2.6)} 75.0`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: 2.15,
      lineCap: 'round',
    },
  ];

  if (gesture === 'wave') {
    const d = `M ${xp(3.0)} 71.6 C ${xp(6.0)} 73.8, ${xp(5.6)} 77.4, ${xp(3.4)} 77.2 C ${xp(3.0)} 79.6, ${xp(0.4)} 80.0, ${xp(-0.8)} 78.0 C ${xp(-3.2)} 78.6, ${xp(-4.4)} 76.0, ${xp(-2.6)} 75.0`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: CHARCOAL_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: xp(0.6), cy: 75.2, rx: 2.0, ry: 1.4, fill: BANDIT_PAD_ROSE, skipInSilhouette: true },
    ];
  }

  if (gesture === 'fist') {
    const d = `M ${xp(3.0)} 71.6 C ${xp(5.4)} 73.4, ${xp(5.4)} 77.2, ${xp(3.2)} 78.0 L ${xp(0.2)} 78.6 C ${xp(-3.0)} 78.6, ${xp(-4.2)} 76.2, ${xp(-2.6)} 75.0`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: CHARCOAL_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.4, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-2.2)} 74.2 C ${xp(-0.2)} 74.8, ${xp(1.2)} 74.6, ${xp(2.0)} 73.6 M ${xp(1.0)} 77.4 L ${xp(1.2)} 75.6`,
        fill: 'none',
        stroke: CHARCOAL_KNUCKLE,
        strokeWidth: 1.3,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'clap') {
    const d = `M ${xp(3.0)} 71.6 C ${xp(5.4)} 73.6, ${xp(5.0)} 77.6, ${xp(1.0)} 78.0 C ${xp(-2.2)} 78.2, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.0`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: CHARCOAL_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
      { kind: 'ellipse', cx: xp(0.6), cy: 75.0, rx: 2.0, ry: 1.35, fill: BANDIT_PAD_ROSE, skipInSilhouette: true },
    ];
  }

  if (gesture === 'cheek') {
    const d = `M ${xp(3.0)} 71.6 C ${xp(5.2)} 74.6, ${xp(4.2)} 77.8, ${xp(1.0)} 78.2 C ${xp(-2.2)} 78.4, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.0`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: CHARCOAL_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-0.4)} 77.4 L ${xp(-0.2)} 75.4 M ${xp(1.8)} 77.2 L ${xp(1.8)} 75.4`,
        fill: 'none',
        stroke: CHARCOAL_KNUCKLE,
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'point') {
    const d = `M ${xp(3.0)} 71.6 C ${xp(5.0)} 73.2, ${xp(5.0)} 75.8, ${xp(2.8)} 76.4 L ${xp(3.8)} 80.0 C ${xp(4.0)} 81.8, ${xp(2.0)} 82.4, ${xp(1.2)} 81.0 L ${xp(-0.2)} 77.0 C ${xp(-2.2)} 77.2, ${xp(-3.8)} 76.0, ${xp(-2.6)} 75.0`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: CHARCOAL_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.3, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-1.6)} 74.2 Q ${xp(0.2)} 75.0 ${xp(1.6)} 74.4`,
        fill: 'none',
        stroke: CHARCOAL_KNUCKLE,
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  if (gesture === 'guard') {
    const d = `M ${xp(3.0)} 71.6 L ${xp(4.4)} 76.2 C ${xp(3.8)} 78.6, ${xp(-2.8)} 78.8, ${xp(-3.4)} 76.8 L ${xp(-2.6)} 75.0`;
    return [
      ...elbowBridge,
      { kind: 'path', d: `${d} Z`, gradient: CHARCOAL_PAW_GRADIENT, stroke: 'none' },
      { kind: 'path', d, fill: 'none', stroke: 'stroke', strokeWidth: 2.4, lineCap: 'round', lineJoin: 'round' },
      {
        kind: 'path',
        d: `M ${xp(-0.8)} 77.6 L ${xp(-0.6)} 75.4 M ${xp(1.6)} 77.4 L ${xp(1.6)} 75.4`,
        fill: 'none',
        stroke: CHARCOAL_KNUCKLE,
        strokeWidth: 1.25,
        lineCap: 'round',
        skipInSilhouette: true,
      },
    ];
  }

  // Default 'rest': dark charcoal sneaky bandit paw resting cutely outward!
  return [
    ...elbowBridge,
    {
      kind: 'path',
      d: `M ${xp(2.8)} 71.2 C ${xp(4.8)} 73.6, ${xp(4.0)} 77.0, ${xp(1.0)} 77.4 C ${xp(-1.4)} 77.8, ${xp(-3.4)} 76.4, ${xp(-2.6)} 74.4 Z`,
      gradient: CHARCOAL_PAW_GRADIENT,
      stroke: 'none',
    },
    {
      kind: 'path',
      d: `M ${xp(2.9)} 71.4 C ${xp(4.8)} 73.6, ${xp(4.0)} 77.0, ${xp(1.0)} 77.4 C ${xp(-1.0)} 77.8, ${xp(-2.6)} 76.8, ${xp(-2.8)} 75.0`,
      fill: 'none',
      stroke: 'stroke',
      strokeWidth: MOCHI_STROKE.limb,
      lineCap: 'round',
      lineJoin: 'round',
    },
    {
      kind: 'path',
      d: `M ${xp(-0.4)} 76.8 L ${xp(0.0)} 75.0 M ${xp(1.8)} 76.6 L ${xp(1.8)} 74.8`,
      fill: 'none',
      stroke: CHARCOAL_KNUCKLE,
      strokeWidth: 1.2,
      lineCap: 'round',
      skipInSilhouette: true,
    },
  ];
}

const ARM_BACK = buildRaccoonUpperArm(-1);
const ARM_FRONT = buildRaccoonUpperArm(1);
const FOREARM_BACK = buildRaccoonForearm(-1, 'rest');
const FOREARM_FRONT = buildRaccoonForearm(1, 'rest');

const PAW_GESTURES_BACK: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildRaccoonForearm(-1, 'wave'),
  fist: buildRaccoonForearm(-1, 'fist'),
  clap: buildRaccoonForearm(-1, 'clap'),
  cheek: buildRaccoonForearm(-1, 'cheek'),
  point: buildRaccoonForearm(-1, 'point'),
  guard: buildRaccoonForearm(-1, 'guard'),
};

const PAW_GESTURES_FRONT: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {
  wave: buildRaccoonForearm(1, 'wave'),
  fist: buildRaccoonForearm(1, 'fist'),
  clap: buildRaccoonForearm(1, 'clap'),
  cheek: buildRaccoonForearm(1, 'cheek'),
  point: buildRaccoonForearm(1, 'point'),
  guard: buildRaccoonForearm(1, 'guard'),
};

/* ========================================================================== */
/* 9. GROUNDED DARK-CHARCOAL RACCOON FEET (Rounded Ankle Caps, Flat y=91.5)   */
/* ========================================================================== */

const LEG_BACK: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 36.8, cy: 85.4, r: 4.9, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 31.4 84.4 C 30.6 89.2, 32.8 91.6, 37.2 91.6 C 41.4 91.6, 43.0 89.4, 42.6 84.8 Z',
    fill: CHARCOAL_PAW,
    stroke: 'none',
  },
  // Soft silver upper-ankle blend cuff
  {
    kind: 'path',
    d: 'M 31.4 84.4 L 42.6 84.8 C 42.4 86.6, 39.8 87.2, 37.0 87.2 C 34.0 87.2, 31.6 86.4, 31.4 84.4 Z',
    fill: 'primary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 31.4 84.8 C 30.6 89.2, 32.8 91.6, 37.2 91.6 C 41.4 91.6, 43.0 89.4, 42.6 85.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 35.0 91.0 L 35.4 89.0 M 38.4 91.2 L 38.4 89.2',
    fill: 'none',
    stroke: CHARCOAL_KNUCKLE,
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  { kind: 'circle', cx: 63.2, cy: 85.4, r: 4.9, fill: 'primary', stroke: 'none' },
  {
    kind: 'path',
    d: 'M 68.6 84.4 C 69.4 89.2, 67.2 91.6, 62.8 91.6 C 58.6 91.6, 57.0 89.4, 57.4 84.8 Z',
    fill: CHARCOAL_PAW,
    stroke: 'none',
  },
  {
    kind: 'path',
    d: 'M 68.6 84.4 L 57.4 84.8 C 57.6 86.6, 60.2 87.2, 63.0 87.2 C 66.0 87.2, 68.4 86.4, 68.6 84.4 Z',
    fill: 'primary',
    skipInSilhouette: true,
  },
  {
    kind: 'path',
    d: 'M 68.6 84.8 C 69.4 89.2, 67.2 91.6, 62.8 91.6 C 58.6 91.6, 57.0 89.4, 57.4 85.6',
    fill: 'none',
    stroke: 'stroke',
    strokeWidth: MOCHI_STROKE.limb,
    lineCap: 'round',
    lineJoin: 'round',
  },
  {
    kind: 'path',
    d: 'M 65.0 91.0 L 64.6 89.0 M 61.6 91.2 L 61.6 89.2',
    fill: 'none',
    stroke: CHARCOAL_KNUCKLE,
    strokeWidth: 1.25,
    lineCap: 'round',
    skipInSilhouette: true,
  },
];

/* ========================================================================== */
/* 10. EXPORT CHARACTER DEFINITION                                            */
/* ========================================================================== */

export const BANDIT_RACCOON_RIG: CharacterAppearanceDef = {
  id: 'bandit_raccoon' as RigCharacterId,
  name: 'Bandit Raccoon' as RigCharacterName,
  tagline: 'Fluffy silver-gray mochi trash-panda with a charcoal bandit mask and bouncy ringed tail',
  icon: 'delapouite/raccoon-head',
  massClass: 'nimble',
  defaultEyeStyle: 'cozy_dots',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2100,
    breathIntensity: 0.034,
    tailCycleMs: 1350,
    tailWagDeg: 18,
    earSwayDeg: 8,
    idleTiltDeg: 2.3,
  },
  personality: {
    tempoScale: 1.12,
    squashElasticity: 1.08,
    secondaryStiffness: 1.14,
    secondaryDamping: 0.88,
    idleQuirk: 'tabby_purr_twitch',
    defaultAdditiveTilt: 1.4,
  },
  palette: PALETTE,
  bodyScale: { x: 1, y: 1 },
  sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones,
    earBack: { x: 32, y: 26 },
    earFront: { x: 68, y: 26 },
    armBack: { x: 28.2, y: 63.8 },
    forearmBack: { x: 22.0, y: 68.8 },
    armFront: { x: 71.8, y: 63.8 },
    forearmFront: { x: 78.0, y: 68.8 },
    legBack: { x: 36.8, y: 86.5 },
    legFront: { x: 63.2, y: 86.5 },
    tail: { x: 72, y: 80 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  parts: {
    head: HEAD,
    headBack: HEAD_BACK,
    markings: MARKINGS,
    earBack: EAR_BACK,
    earFront: EAR_FRONT,
    snoutOverlay: SNOUT_OVERLAY,
    tail: TAIL,
    torsoBase: TORSO_BASE,
    armBack: ARM_BACK,
    forearmBack: FOREARM_BACK,
    armFront: ARM_FRONT,
    forearmFront: FOREARM_FRONT,
    pawGesturesBack: PAW_GESTURES_BACK,
    pawGesturesFront: PAW_GESTURES_FRONT,
    legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
