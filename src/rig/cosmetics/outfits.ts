import { ALIEN_OUTFITS } from './alienOutfits';
import { computeOutfitFit, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import {
  CharacterSockets,
  CosmeticItemDef,
  RigRadialGradient,
  RigShapeSpec,
  RigToneGradient,
} from '../types';

/* -------------------------------------------------------------------------- */
/* Warm Muted Storybook Shading & Symmetric Front-Facing Mochi Sleeve Helpers */
/* -------------------------------------------------------------------------- */

function parseHex(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return null;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(hex: string, target: [number, number, number], ratio: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const r = Math.round(rgb[0] + (target[0] - rgb[0]) * ratio);
  const g = Math.round(rgb[1] + (target[1] - rgb[1]) * ratio);
  const b = Math.round(rgb[2] + (target[2] - rgb[2]) * ratio);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function makeTone(base: string, lift = 0.14, shade = 0.22): RigToneGradient {
  return {
    lit: mixHex(base, [255, 251, 242], lift),
    base,
    shadow: mixHex(base, [35, 26, 22], shade),
  };
}

function makePlushOrb(base: string, lift = 0.32, shade = 0.22): RigRadialGradient {
  return {
    cx: 0.36,
    cy: 0.32,
    r: 0.68,
    fx: 0.28,
    fy: 0.24,
    stops: [
      { offset: 0, color: mixHex(base, [255, 251, 242], lift) },
      { offset: 0.55, color: base },
      { offset: 1, color: mixHex(base, [35, 26, 22], shade) },
    ],
  };
}

function darken(hex: string, ratio = 0.24): string {
  return mixHex(hex, [35, 26, 22], ratio);
}

function lighten(hex: string, ratio = 0.18): string {
  return mixHex(hex, [255, 251, 242], ratio);
}

function castShadow(d: string, opacity = 0.2): RigShapeSpec {
  return {
    kind: 'path',
    d,
    fill: MOCHI_INK,
    opacity,
    skipInSilhouette: true,
  };
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

const INK = MOCHI_INK;
const SW = MOCHI_STROKE.limb;
const SW_INNER = MOCHI_STROKE.inner;
const SW_FINE = MOCHI_STROKE.delicate;

/** Maps canonical plump front-facing pear torso (`x=28..72, y=56..87`) onto character's torso. */
function torsoGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  return [{ kind: 'group', transform: fit.torsoTransform, children }];
}

/** Maps canonical neck seam (`x in [-16, 16], y=0`) onto character's neck. */
function neckGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  return [{ kind: 'group', transform: fit.neckTransform, children }];
}

interface MochiSleeveOptions {
  baseColor: string;
  cuffColor: string;
  accentColor?: string;
  stroke?: string;
  pauldron?: boolean;
  stripe?: boolean;
  flared?: boolean;
}

/**
 * Cozy symmetric shoulder-cap / cuffed mochi sleeve hugging viewer's LEFT (`side=-1`)
 * or RIGHT (`side=1`) upper arm cleanly while leaving tucked paws & flippers uncovered!
 */
function makeMochiSleeve(
  sockets: CharacterSockets,
  side: -1 | 1,
  opts: MochiSleeveOptions
): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  const ink = opts.stroke ?? INK;
  const sScale = Math.min(1.22, Math.max(0.92, fit.scaleX));
  const sx = r2(side < 0 ? fit.leftX + 5.4 * sScale : fit.rightX - 5.4 * sScale);
  const sy = r2(fit.topY + 5.8);
  const flare = opts.flared ? 1.4 : 0;

  // Gentle inward-downward plush cap mirroring the front-facing mochi arm angle
  const outX = r2(sx + side * (5.6 + flare) * sScale);
  const inX = r2(sx - side * 3.7 * sScale);
  const botOutX = r2(sx + side * (5.0 + flare) * sScale);
  const botInX = r2(sx - side * (2.6 + flare * 0.4) * sScale);
  const topY = r2(sy - 3.6);
  const botY = r2(sy + 6.4);

  const shapes: RigShapeSpec[] = [
    // Subtle underside cuff cast shadow onto paw
    castShadow(
      `M ${botInX} ${r2(botY + 0.6)} Q ${r2(sx + side * 1.2)} ${r2(botY + 3.4)} ${botOutX} ${r2(botY + 1.2)} Q ${r2(sx + side * 1.2)} ${r2(botY + 2.2)} ${botInX} ${r2(botY + 0.6)} Z`,
      0.18
    ),
    {
      kind: 'path',
      d: `M ${inX} ${r2(topY + 1.0)} Q ${r2(sx + side * 1.4)} ${topY} ${outX} ${r2(sy + 0.4)} Q ${r2(outX + side * 0.6)} ${r2(sy + 3.8)} ${botOutX} ${botY} Q ${r2(sx + side * 1.2)} ${r2(botY + 1.4)} ${botInX} ${r2(botY - 0.6)} Z`,
      gradient: makeTone(opts.baseColor),
      stroke: ink,
      strokeWidth: 2.1,
    },
    // Cozy wrist cuff rim
    {
      kind: 'path',
      d: `M ${botInX} ${r2(botY - 1.6)} Q ${r2(sx + side * 1.2)} ${r2(botY + 0.2)} ${botOutX} ${r2(botY - 1.0)} L ${botOutX} ${r2(botY + 1.2)} Q ${r2(sx + side * 1.2)} ${r2(botY + 2.4)} ${botInX} ${r2(botY + 0.6)} Z`,
      gradient: makeTone(opts.cuffColor),
      stroke: ink,
      strokeWidth: SW_INNER,
    },
  ];

  if (opts.stripe && opts.accentColor) {
    shapes.push({
      kind: 'path',
      d: `M ${r2(inX + side * 0.4)} ${r2(sy + 1.6)} Q ${r2(sx + side * 1.2)} ${r2(sy + 2.8)} ${r2(outX - side * 0.2)} ${r2(sy + 2.0)}`,
      fill: 'none',
      stroke: opts.accentColor,
      strokeWidth: 1.9,
      skipInSilhouette: true,
    });
  }

  if (opts.pauldron) {
    shapes.push({
      kind: 'ellipse',
      cx: r2(sx + side * 1.6),
      cy: r2(sy - 1.4),
      rx: r2(5.0 * sScale),
      ry: 3.6,
      gradient: makeTone(opts.cuffColor, 0.24, 0.24),
      stroke: ink,
      strokeWidth: 2.0,
    });
  }

  return shapes;
}

/* Shared plump front-facing pear torso contour (`x=28..72, y=56.5..86`) */
const PEAR_TORSO_PATH =
  'M 33.5 57.5 Q 50 60.2 66.5 57.5 C 72.5 64.5, 73.6 77.0, 68.5 84.5 Q 50 88.2 31.5 84.5 C 26.4 77.0, 27.5 64.5, 33.5 57.5 Z';

/* -------------------------------------------------------------------------- */
/* 9 Free Front-Facing Mochi Outfits (Includes Panda #07 Explorer Vest!)      */
/* -------------------------------------------------------------------------- */

export const OUTFITS: readonly CosmeticItemDef[] = [
  /* 1. EXPLORER VEST (NEW — Matches Ref #07 Panda's Open Saddle Vest!) ----- */
  {
    id: 'explorer_vest',
    name: 'Explorer Vest',
    slot: 'outfit',
    tagline: 'Open trailblazer vest — layers cleanly beneath neckerchiefs!',
    category: 'Storybook Classics',
    icon: 'lorc/compass',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#C48442', // Panda #07 warm golden-caramel leather (pops crisply beside charcoal arms!)
      secondary: '#965D28', // Warm caramel fold shadow
      accent: '#E6B77E', // Sunlit saddle stitch trim
      stroke: INK,
    },
    swatches: [
      {
        id: 'panda_saddle',
        name: 'Panda Saddle',
        colors: { primary: '#C48442', secondary: '#965D28', accent: '#E6B77E', stroke: INK },
      },
      {
        id: 'forest_scout',
        name: 'Forest Scout',
        colors: { primary: '#63855F', secondary: '#456142', accent: '#C6BF94', stroke: INK },
      },
      {
        id: 'denim_trail',
        name: 'Denim Explorer',
        colors: { primary: '#6987A8', secondary: '#496380', accent: '#E8C87A', stroke: INK },
      },
    ],
    outfitLayers: {
      // Tailored Open Sleeveless Safari Waistcoat (renders UNDER LiveArmLayer with genuine carved open chest armholes `x=40.6/59.4` ->
      // raised arms NEVER slice vest ink borders AND tucked arms sit cleanly beside pockets with ZERO amputation!):
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Fitted back-neck collar yoke connecting BOTH vest shoulders seamlessly beneath the chin!
          {
            kind: 'path',
            d: 'M 39.2 57.6 Q 50 60.2 60.8 57.6 L 60.2 60.2 Q 50 62.4 39.8 60.2 Z',
            fill: darken(colors.primary, 0.24),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Soft bottom-hem cast shadows grounding vest cleanly onto lower pear belly!
          castShadow('M 36.2 81.4 C 39.4 82.8, 43.0 83.0, 46.2 82.0 L 46.2 80.8 C 43.0 81.8, 39.4 81.6, 36.2 80.2 Z', 0.16),
          castShadow('M 63.8 81.4 C 60.6 82.8, 57.0 83.0, 53.8 82.0 L 53.8 80.8 C 57.0 81.8, 60.6 81.6, 63.8 80.2 Z', 0.16),
          // Left slim tailored waistcoat panel: carved open armhole (`x=40.6` across `y=60.5..68.0` strictly inside raised shoulder cap!) flaring neatly to hip hem (`x=36.0`)!
          {
            kind: 'path',
            d: 'M 39.4 58.0 L 45.2 58.8 L 46.4 64.2 C 46.8 70.6, 46.6 76.4, 46.2 81.4 C 43.0 82.2, 39.2 82.2, 36.4 81.2 C 35.6 80.4, 35.6 78.8, 36.2 76.6 C 37.2 73.2, 38.8 70.2, 40.4 67.6 C 41.0 64.8, 40.6 61.2, 39.4 58.0 Z',
            gradient: makeTone(colors.primary, 0.22, 0.18),
            stroke: ink,
            strokeWidth: SW,
          },
          // Right slim tailored waistcoat panel (exact mirror!)
          {
            kind: 'path',
            d: 'M 60.6 58.0 L 54.8 58.8 L 53.6 64.2 C 53.2 70.6, 53.4 76.4, 53.8 81.4 C 57.0 82.2, 60.8 82.2, 63.6 81.2 C 64.4 80.4, 64.4 78.8, 63.8 76.6 C 62.8 73.2, 61.2 70.2, 59.6 67.6 C 59.0 64.8, 59.4 61.2, 60.6 58.0 Z',
            gradient: makeTone(colors.primary, 0.22, 0.18),
            stroke: ink,
            strokeWidth: SW,
          },
          // Lower-hip safari trail pockets nestled neatly inside each tailored vest panel
          {
            kind: 'path',
            d: 'M 38.0 74.6 L 43.4 75.2 L 43.0 79.4 L 37.6 78.6 Z',
            fill: darken(colors.primary, 0.14),
            stroke: darken(colors.primary, 0.44),
            strokeWidth: 1.05,
            skipInSilhouette: true,
          },
          {
            kind: 'path',
            d: 'M 62.0 74.6 L 56.6 75.2 L 57.0 79.4 L 62.4 78.6 Z',
            fill: darken(colors.primary, 0.14),
            stroke: darken(colors.primary, 0.44),
            strokeWidth: 1.05,
            skipInSilhouette: true,
          },
          { kind: 'circle', cx: 40.6, cy: 76.5, r: 0.7, fill: colors.accent, skipInSilhouette: true },
          { kind: 'circle', cx: 59.4, cy: 76.5, r: 0.7, fill: colors.accent, skipInSilhouette: true },
          // Crisp warm saddle-stitch lapel edges
          {
            kind: 'path',
            d: 'M 44.8 62.0 L 45.2 80.0 M 55.2 62.0 L 54.8 80.0',
            fill: 'none',
            stroke: colors.accent,
            strokeWidth: SW_FINE,
            dashArray: '2.0 2.0',
            opacity: 0.86,
            skipInSilhouette: true,
          },
        ]);
      },
      neck: () => [],
    },
  },

  /* 2. COZY HOODIE --------------------------------------------------------- */
  {
    id: 'cozy_hoodie',
    name: 'Cozy Hoodie',
    slot: 'outfit',
    tagline: 'Oversized fleece pullover with kangaroo pocket & drawstrings.',
    category: 'Streetwear',
    icon: 'lorc/angel-outfit',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'neutral',
    defaultColors: {
      primary: '#5E9187', // Warm muted sage-teal fleece
      secondary: '#F5EDE0', // Cream drawstrings & pocket trim
      accent: '#E9C358', // Embroidered golden star patch
      stroke: INK,
    },
    swatches: [
      {
        id: 'sage_fleece',
        name: 'Sage Fleece',
        colors: { primary: '#5E9187', secondary: '#F5EDE0', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'berry_jam',
        name: 'Dusty Berry',
        colors: { primary: '#BA6674', secondary: '#F8EFE2', accent: '#F0D075', stroke: INK },
      },
      {
        id: 'terracotta_cozy',
        name: 'Campfire Clay',
        colors: { primary: '#C96B56', secondary: '#F8EFE2', accent: '#699488', stroke: INK },
      },
      {
        id: 'slate_street',
        name: 'Charcoal Street',
        colors: { primary: '#494F5A', secondary: '#EFE7DA', accent: '#DF8B4E', stroke: INK },
      },
    ],
    outfitLayers: {
      // Tailored Mashimaro fleece pullover hoodie — sculpted with clean carved shoulder armholes so
      // `LiveArmLayer` waving arms NEVER collide with detached static sleeve blobs!
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Soft bottom-hem cast shadow grounding hoodie smoothly onto plump belly
          castShadow('M 33.4 83.2 Q 50 87.2 66.6 83.2 Q 50 85.4 33.4 83.2 Z', 0.18),
          // Fitted cozy fleece pullover contour with softly carved raglan armhole notches (`x=36.6/63.4` at shoulder, flaring to cozy `x=31.0..69.0` hem!)
          {
            kind: 'path',
            d: 'M 37.2 57.6 Q 50 60.4 62.8 57.6 C 64.4 60.2, 63.6 64.6, 65.4 67.6 C 69.2 72.2, 70.4 77.8, 67.4 82.6 Q 50 86.2 32.6 82.6 C 29.6 77.8, 30.8 72.2, 34.6 67.6 C 36.4 64.6, 35.6 60.2, 37.2 57.6 Z',
            gradient: makeTone(colors.primary, 0.18, 0.2),
            stroke: ink,
            strokeWidth: SW,
          },
          // Delicate raglan shoulder seam piping framing each armhole neatly
          {
            kind: 'path',
            d: 'M 38.4 59.6 C 37.4 62.6, 37.0 65.4, 36.2 67.6 M 61.6 59.6 C 62.6 62.6, 63.0 65.4, 63.8 67.6',
            fill: 'none',
            stroke: darken(colors.primary, 0.28),
            strokeWidth: SW_FINE,
            opacity: 0.72,
            skipInSilhouette: true,
          },
          // Cozy ribbed knit elastic bottom waistband hugging belly curve
          {
            kind: 'path',
            d: 'M 32.4 79.4 Q 50 82.6 67.6 79.4 L 66.8 82.8 Q 50 86.0 33.2 82.8 Z',
            fill: darken(colors.primary, 0.2),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Crisp miniature vertical knit rib ticks across waistband
          {
            kind: 'path',
            d: 'M 38.5 81.2 L 38.2 83.6 M 44.2 81.9 L 44.1 84.4 M 50.0 82.1 L 50.0 84.6 M 55.8 81.9 L 55.9 84.4 M 61.5 81.2 L 61.8 83.6',
            fill: 'none',
            stroke: darken(colors.primary, 0.42),
            strokeWidth: 0.9,
            opacity: 0.55,
            skipInSilhouette: true,
          },
          // Soft rounded kangaroo muff pocket with cozy curved side hand-warmer openings
          {
            kind: 'path',
            d: 'M 41.8 71.4 Q 50 72.4 58.2 71.4 C 59.6 74.0, 60.4 76.8, 60.8 79.2 Q 50 81.2 39.2 79.2 C 39.6 76.8, 40.4 74.0, 41.8 71.4 Z',
            gradient: makeTone(lighten(colors.primary, 0.14), 0.14, 0.16),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Soft dark-fleece hand-warmer opening accents on pocket flanks + dashed cream topstitch
          {
            kind: 'path',
            d: 'M 40.6 73.2 C 40.0 75.0, 39.8 76.8, 39.8 78.2 M 59.4 73.2 C 60.0 75.0, 60.2 76.8, 60.2 78.2',
            fill: 'none',
            stroke: darken(colors.primary, 0.36),
            strokeWidth: 1.4,
            lineCap: 'round',
            skipInSilhouette: true,
          },
          {
            kind: 'path',
            d: 'M 43.2 73.2 Q 50 74.0 56.8 73.2',
            fill: 'none',
            stroke: colors.secondary,
            strokeWidth: SW_FINE,
            dashArray: '1.8 1.6',
            opacity: 0.72,
            skipInSilhouette: true,
          },
          // Cute miniature embroidered golden star crest on upper-right chest
          { kind: 'star', cx: 56.2, cy: 65.8, outer: 2.5, inner: 1.15, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          // Sunlit plush fleece rim highlight along left chest curve
          { kind: 'rim', d: 'M 36.2 69.2 C 33.8 72.4, 33.4 76.0, 34.4 78.6', strokeWidth: 1.8, opacity: 0.48 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Soft cast shadow tucked right beneath rolled hood collar
          castShadow('M -13.6 2.8 Q 0 6.6 13.6 2.8 Q 0 5.0 -13.6 2.8 Z', 0.18),
          // Plush folded fleece hood cowl peeking snugly behind & around the collar seam (reads unmistakably as a hoodie!)
          {
            kind: 'path',
            d: 'M -15.4 -2.0 C -11.4 0.8, 11.4 0.8, 15.4 -2.0 C 16.6 1.6, 12.6 4.8, 0 4.8 C -12.6 4.8, -16.6 1.6, -15.4 -2.0 Z',
            fill: darken(colors.primary, 0.22),
            stroke: ink,
            strokeWidth: 1.9,
          },
          // Front plush rolled hoodie cowl lip wrapping cleanly under the chin
          {
            kind: 'path',
            d: 'M -13.2 -0.6 C -8.0 2.6, 8.0 2.6, 13.2 -0.6 C 12.6 2.4, 7.6 4.4, 0 4.4 C -7.6 4.4, -12.6 2.4, -13.2 -0.6 Z',
            gradient: makeTone(colors.primary, 0.22, 0.14),
            stroke: ink,
            strokeWidth: 1.8,
          },
          // Two neat, delicate cream drawstrings with tiny golden aglets (clean & proportionate, zero noodle clutter!)
          { kind: 'path', d: 'M -3.0 3.6 C -3.6 6.0, -3.2 7.8, -2.5 9.2', fill: 'none', stroke: ink, strokeWidth: 2.3, lineCap: 'round' },
          { kind: 'path', d: 'M -3.0 3.6 C -3.6 6.0, -3.2 7.8, -2.5 9.2', fill: 'none', stroke: colors.secondary, strokeWidth: 1.15, lineCap: 'round' },
          { kind: 'path', d: 'M 3.0 3.6 C 3.6 6.0, 3.2 7.8, 2.5 9.2', fill: 'none', stroke: ink, strokeWidth: 2.3, lineCap: 'round' },
          { kind: 'path', d: 'M 3.0 3.6 C 3.6 6.0, 3.2 7.8, 2.5 9.2', fill: 'none', stroke: colors.secondary, strokeWidth: 1.15, lineCap: 'round' },
          { kind: 'circle', cx: -2.5, cy: 9.4, r: 0.95, fill: colors.accent, stroke: ink, strokeWidth: 0.9 },
          { kind: 'circle', cx: 2.5, cy: 9.4, r: 0.95, fill: colors.accent, stroke: ink, strokeWidth: 0.9 },
        ]);
      },
    },
  },

  /* 3. DAPPER TUXEDO ------------------------------------------------------- */
  {
    id: 'dapper_tuxedo',
    name: 'Dapper Tuxedo',
    slot: 'outfit',
    tagline: 'Formal dinner jacket for distinguished mochi pals.',
    category: 'Dapper',
    icon: 'lorc/fedora',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#353236', // Warm charcoal tuxedo wool
      secondary: '#F8F3E8', // Warm ivory dress shirt
      accent: '#B54B3E', // Vintage crimson pocket square & bow tie
      stroke: INK,
    },
    swatches: [
      {
        id: 'midnight_gala',
        name: 'Warm Charcoal',
        colors: { primary: '#353236', secondary: '#F8F3E8', accent: '#B54B3E', stroke: INK },
      },
      {
        id: 'velvet_plum',
        name: 'Velvet Plum',
        colors: { primary: '#564366', secondary: '#F8F3E8', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'ivory_banquet',
        name: 'Ivory Banquet',
        colors: { primary: '#F3EBDC', secondary: '#E0D6C5', accent: '#527B72', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        const lapelTone = lighten(colors.primary, 0.12);
        return torsoGroup(sockets, [
          {
            kind: 'path',
            d: 'M 33.5 57.5 Q 50 60.0 66.5 57.5 C 72.5 64.5, 73.4 76.5, 68.5 84.5 L 53.0 85.8 L 50.0 81.8 L 47.0 85.8 L 31.5 84.5 C 26.6 76.5, 27.5 64.5, 33.5 57.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: SW,
          },
          // Symmetric warm cream V-shirtfront
          { kind: 'polygon', points: '41.5,58.4 58.5,58.4 50.0,75.0', fill: colors.secondary, stroke: ink, strokeWidth: SW_INNER },
          // Symmetric satin lapels
          { kind: 'polygon', points: '41.5,58.4 36.8,65.6 43.8,72.4 50.0,75.0', fill: lapelTone, stroke: ink, strokeWidth: SW_INNER },
          { kind: 'polygon', points: '58.5,58.4 63.2,65.6 56.2,72.4 50.0,75.0', fill: lapelTone, stroke: ink, strokeWidth: SW_INNER },
          // Pocket square peek
          { kind: 'polygon', points: '59.2,69.6 62.6,66.8 63.8,69.8', fill: colors.accent, stroke: ink, strokeWidth: SW_FINE },
          // Antique brass buttons with radial gleam
          { kind: 'circle', cx: 50.0, cy: 77.6, r: 1.4, radialGradient: makePlushOrb('#E9C358', 0.32, 0.2), stroke: ink, strokeWidth: SW_FINE },
          { kind: 'circle', cx: 50.0, cy: 81.0, r: 1.4, radialGradient: makePlushOrb('#E9C358', 0.32, 0.2), stroke: ink, strokeWidth: SW_FINE },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          { kind: 'polygon', points: '-8.2,-0.8 -2.2,3.4 -0.4,1.2 -5.8,-2.0', fill: colors.secondary, stroke: ink, strokeWidth: 1.6 },
          { kind: 'polygon', points: '8.2,-0.8 2.2,3.4 0.4,1.2 5.8,-2.0', fill: colors.secondary, stroke: ink, strokeWidth: 1.6 },
          { kind: 'polygon', points: '0,2.8 -5.8,-0.4 -5.8,6.0', gradient: makeTone(colors.accent), stroke: ink, strokeWidth: 1.8 },
          { kind: 'polygon', points: '0,2.8 5.8,-0.4 5.8,6.0', gradient: makeTone(colors.accent), stroke: ink, strokeWidth: 1.8 },
          { kind: 'circle', cx: 0, cy: 2.8, r: 2.1, fill: colors.accent, stroke: ink, strokeWidth: 1.6 },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, stroke: colors.stroke ?? INK }),
    },
  },

  /* 4. KNIGHT TUNIC -------------------------------------------------------- */
  {
    id: 'knight_tunic',
    name: 'Knight Tunic',
    slot: 'outfit',
    tagline: 'Cozy pewter breastplate with heraldic surcoat.',
    category: 'Fantasy',
    icon: 'lorc/checked-shield',
    free: true,
    physics: 'rigid',
    previewEmotion: 'counter_parry',
    defaultColors: {
      primary: '#97A2AD', // Weathered storybook pewter plate
      secondary: '#4E6B94', // Vintage heraldic cobalt surcoat
      accent: '#E6BC52', // Antique gold crest & buckle
      stroke: INK,
    },
    swatches: [
      {
        id: 'cobalt_paladin',
        name: 'Cobalt Paladin',
        colors: { primary: '#97A2AD', secondary: '#4E6B94', accent: '#E6BC52', stroke: INK },
      },
      {
        id: 'crimson_champion',
        name: 'Crimson Vanguard',
        colors: { primary: '#BCC4CC', secondary: '#AD483D', accent: '#EBC863', stroke: INK },
      },
      {
        id: 'sage_warden',
        name: 'Meadow Warden',
        colors: { primary: '#CFD5DC', secondary: '#4F7A6D', accent: '#DFB04C', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          {
            kind: 'path',
            d: 'M 33.5 57.5 Q 50 60.0 66.5 57.5 C 72.5 64.5, 73.2 76.5, 68.5 84.5 L 50.0 88.0 L 31.5 84.5 C 26.8 76.5, 27.5 64.5, 33.5 57.5 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: SW,
          },
          // Sculpted pewter cuirass across plump chest
          {
            kind: 'path',
            d: 'M 33.2 58.0 Q 50 60.8 66.8 58.0 L 68.8 73.0 Q 50 77.2 31.2 73.0 Z',
            gradient: makeTone(colors.primary, 0.22, 0.24),
            stroke: ink,
            strokeWidth: SW,
          },
          // Centered heraldic gold shield crest
          {
            kind: 'path',
            d: 'M 45.4 63.0 L 54.6 63.0 L 54.0 69.0 L 50.0 72.2 L 46.0 69.0 Z',
            gradient: makeTone(colors.accent, 0.24, 0.2),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Saddle leather waist belt + brass buckle + subtle hem cast shadow
          castShadow('M 31.8 78.6 Q 50 82.8 68.2 78.6 Q 50 81.2 31.8 78.6 Z', 0.2),
          {
            kind: 'path',
            d: 'M 30.8 74.0 Q 50 77.8 69.2 74.0 L 68.6 78.2 Q 50 82.0 31.4 78.2 Z',
            fill: '#6E4629',
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          { kind: 'rect', x: 46.8, y: 74.8, width: 6.4, height: 5.0, rx: 1.0, gradient: makeTone(colors.accent, 0.28, 0.18), stroke: ink, strokeWidth: SW_INNER },
          { kind: 'rim', d: 'M 36.2 61.8 L 43.2 62.6', strokeWidth: 2.0, opacity: 0.65 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.2 -1.2 Q 0 4.6 15.2 -1.2 L 14.4 2.8 Q 0 7.6 -14.4 2.8 Z',
            gradient: makeTone(colors.primary, 0.2, 0.24),
            stroke: ink,
            strokeWidth: 2.0,
          },
          { kind: 'circle', cx: -8.5, cy: 2.0, r: 1.0, fill: colors.accent },
          { kind: 'circle', cx: 0, cy: 3.6, r: 1.2, fill: colors.accent },
          { kind: 'circle', cx: 8.5, cy: 2.0, r: 1.0, fill: colors.accent },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.secondary, cuffColor: colors.primary, pauldron: true, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.secondary, cuffColor: colors.primary, pauldron: true, stroke: colors.stroke ?? INK }),
    },
  },

  /* 5. PIRATE VEST --------------------------------------------------------- */
  {
    id: 'pirate_vest',
    name: 'Pirate Vest',
    slot: 'outfit',
    tagline: 'Swashbuckling waistcoat over a billowy cream shirt.',
    category: 'Adventure',
    icon: 'lorc/treasure-map',
    free: true,
    physics: 'flowing',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#7A3E2A', // Mahogany captain vest
      secondary: '#F8F1E2', // Warm linen pirate shirt
      accent: '#B34C3E', // Vintage terracotta waist sash
      stroke: INK,
    },
    swatches: [
      {
        id: 'captain_mahogany',
        name: 'Captain Mahogany',
        colors: { primary: '#7A3E2A', secondary: '#F8F1E2', accent: '#B34C3E', stroke: INK },
      },
      {
        id: 'sea_corsair',
        name: 'Sea Corsair',
        colors: { primary: '#496E68', secondary: '#F8F1E2', accent: '#E6BC52', stroke: INK },
      },
      {
        id: 'plum_buccaneer',
        name: 'Plum Buccaneer',
        colors: { primary: '#5E4268', secondary: '#F8F1E2', accent: '#DF9D4A', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          { kind: 'path', d: PEAR_TORSO_PATH, gradient: makeTone(colors.secondary, 0.08, 0.16), stroke: ink, strokeWidth: SW },
          // Open left & right brocade waistcoat panels
          {
            kind: 'path',
            d: 'M 33.2 57.5 L 45.2 58.6 L 46.2 78.2 L 30.8 78.5 C 27.5 71.5, 28.5 63.5, 33.2 57.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: 2.1,
          },
          {
            kind: 'path',
            d: 'M 66.8 57.5 L 54.8 58.6 L 53.8 78.2 L 69.2 78.5 C 72.5 71.5, 71.5 63.5, 66.8 57.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: 2.1,
          },
          // Brass waistcoat buttons with radial gleam
          { kind: 'circle', cx: 42.6, cy: 65.4, r: 1.35, radialGradient: makePlushOrb('#E9C358', 0.34, 0.2), stroke: ink, strokeWidth: SW_FINE },
          { kind: 'circle', cx: 43.0, cy: 71.2, r: 1.35, radialGradient: makePlushOrb('#E9C358', 0.34, 0.2), stroke: ink, strokeWidth: SW_FINE },
          { kind: 'circle', cx: 57.4, cy: 65.4, r: 1.35, radialGradient: makePlushOrb('#E9C358', 0.34, 0.2), stroke: ink, strokeWidth: SW_FINE },
          { kind: 'circle', cx: 57.0, cy: 71.2, r: 1.35, radialGradient: makePlushOrb('#E9C358', 0.34, 0.2), stroke: ink, strokeWidth: SW_FINE },
          // Crimson sash + antique gold buckle + sash shadow
          castShadow('M 31.8 82.8 Q 50 87.2 68.2 82.8 Q 50 85.4 31.8 82.8 Z', 0.2),
          {
            kind: 'path',
            d: 'M 30.4 76.6 Q 50 80.6 69.6 76.6 L 68.4 82.6 Q 50 86.2 31.6 82.6 Z',
            gradient: makeTone(colors.accent),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          { kind: 'rect', x: 46.6, y: 77.6, width: 6.8, height: 5.2, rx: 1.1, gradient: makeTone('#E9C358', 0.28, 0.18), stroke: ink, strokeWidth: SW_INNER },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.secondary, cuffColor: colors.primary, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.secondary, cuffColor: colors.primary, stroke: colors.stroke ?? INK }),
    },
  },

  /* 6. ASTRONAUT SUIT ------------------------------------------------------ */
  {
    id: 'astronaut_suit',
    name: 'Astronaut Suit',
    slot: 'outfit',
    tagline: 'Cozy quilted EVA suit cleared for Starfall Summit.',
    category: 'Sci-Fi',
    icon: 'delapouite/galaxy',
    free: true,
    physics: 'rigid',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: '#F3EFE6', // Warm retro-space ivory
      secondary: '#D97B40', // Vintage Apollo flight orange
      accent: '#63A3B0', // Soft telemetry cyan screen
      stroke: INK,
    },
    swatches: [
      {
        id: 'apollo_orange',
        name: 'Apollo Orange',
        colors: { primary: '#F3EFE6', secondary: '#D97B40', accent: '#63A3B0', stroke: INK },
      },
      {
        id: 'lunar_slate',
        name: 'Lunar Slate',
        colors: { primary: '#EFECE6', secondary: '#55789E', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'nebula_charcoal',
        name: 'Deep Space',
        colors: { primary: '#494E5A', secondary: '#C96D7C', accent: '#83BDCA', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          { kind: 'path', d: PEAR_TORSO_PATH, gradient: makeTone(colors.primary, 0.1, 0.18), stroke: ink, strokeWidth: SW },
          { kind: 'line', x1: 38.6, y1: 58.6, x2: 39.8, y2: 83.2, stroke: colors.secondary, strokeWidth: 3.0 },
          { kind: 'line', x1: 61.4, y1: 58.6, x2: 60.2, y2: 83.2, stroke: colors.secondary, strokeWidth: 3.0 },
          // Centered retro chest telemetry box
          { kind: 'rect', x: 41.8, y: 65.0, width: 16.4, height: 10.6, rx: 2.4, fill: '#CFD4DA', stroke: ink, strokeWidth: 2.0 },
          { kind: 'rect', x: 43.8, y: 67.0, width: 7.4, height: 3.4, rx: 0.8, fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
          { kind: 'circle', cx: 54.8, cy: 68.7, r: 1.4, fill: '#C8564B' },
          { kind: 'circle', cx: 45.2, cy: 73.0, r: 1.3, fill: '#E9C358' },
          { kind: 'circle', cx: 49.8, cy: 73.0, r: 1.3, fill: '#6D9B6E' },
          { kind: 'circle', cx: 54.4, cy: 73.0, r: 1.3, fill: colors.secondary },
          // Flight utility belt
          {
            kind: 'path',
            d: 'M 30.8 78.6 Q 50 82.2 69.2 78.6 L 68.2 82.8 Q 50 86.2 31.8 82.8 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 1.9,
          },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.8 -1.4 Q 0 4.2 15.8 -1.4 L 15.2 2.4 Q 0 7.6 -15.2 2.4 Z',
            gradient: makeTone('#9BA4AE', 0.2, 0.24),
            stroke: ink,
            strokeWidth: 2.0,
          },
          { kind: 'circle', cx: -10.2, cy: 1.6, r: 1.1, fill: colors.secondary },
          { kind: 'circle', cx: 10.2, cy: 1.6, r: 1.1, fill: colors.secondary },
          { kind: 'rect', x: -2.4, y: 2.4, width: 4.8, height: 2.6, rx: 0.7, fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: '#76808A', accentColor: colors.secondary, stripe: true, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: '#76808A', accentColor: colors.secondary, stripe: true, stroke: colors.stroke ?? INK }),
    },
  },

  /* 7. WIZARD ROBE --------------------------------------------------------- */
  {
    id: 'wizard_robe',
    name: 'Wizard Robe',
    slot: 'outfit',
    tagline: 'Star-embroidered arcane felt robe with cozy bell sleeves.',
    category: 'Fantasy',
    icon: 'lorc/crystal-ball',
    free: true,
    physics: 'flowing',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#4E4B78', // Dusty starlight indigo felt
      secondary: '#E6BC52', // Antique gold stole & stars
      accent: '#639B8F', // Dusty jade arcane gem
      stroke: INK,
    },
    swatches: [
      {
        id: 'astral_mage',
        name: 'Starlight Felt',
        colors: { primary: '#4E4B78', secondary: '#E6BC52', accent: '#639B8F', stroke: INK },
      },
      {
        id: 'emerald_druid',
        name: 'Woodland Sage',
        colors: { primary: '#4C6B5B', secondary: '#EBC863', accent: '#D8834E', stroke: INK },
      },
      {
        id: 'crimson_sorcerer',
        name: 'Bramble Mage',
        colors: { primary: '#873E3D', secondary: '#EED078', accent: '#80A9BF', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          {
            kind: 'path',
            d: 'M 33.0 57.5 Q 50 60.0 67.0 57.5 C 73.2 65.5, 74.8 77.5, 70.6 85.8 Q 50 89.2 29.4 85.8 C 25.2 77.5, 26.8 65.5, 33.0 57.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: SW,
          },
          // Centered vertical gold arcane stole
          {
            kind: 'path',
            d: 'M 46.2 58.6 L 53.8 58.6 L 55.2 86.8 L 44.8 86.8 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 1.8,
          },
          {
            kind: 'path',
            d: 'M 30.2 82.4 Q 50 85.8 69.8 82.4 L 70.6 85.8 Q 50 89.2 29.4 85.8 Z',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: 1.8,
          },
          { kind: 'path', d: 'M 30.4 73.8 Q 50 77.4 69.6 73.8', fill: 'none', stroke: colors.secondary, strokeWidth: 2.8 },
          { kind: 'star', cx: 38.0, cy: 68.5, outer: 2.5, inner: 1.1, tips: 5, fill: colors.secondary, skipInSilhouette: true },
          { kind: 'sparkle', cx: 62.0, cy: 68.8, r: 2.2, fill: MOCHI_HIGHLIGHT, skipInSilhouette: true },
          { kind: 'star', cx: 50.0, cy: 79.4, outer: 2.6, inner: 1.2, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          castShadow('M -14.2 3.2 Q 0 8.6 14.2 3.2 Q 0 6.8 -14.2 3.2 Z', 0.2),
          {
            kind: 'path',
            d: 'M -15.6 -3.0 L -10.5 4.2 Q 0 6.8 10.5 4.2 L 15.6 -3.0 Q 8.2 1.8 0 2.0 Q -8.2 1.8 -15.6 -3.0 Z',
            gradient: makeTone(colors.primary, 0.16, 0.22),
            stroke: ink,
            strokeWidth: 2.0,
          },
          { kind: 'polygon', points: '0,0.6 3.6,4.2 0,7.8 -3.6,4.2', radialGradient: makePlushOrb(colors.accent, 0.36, 0.22), stroke: ink, strokeWidth: SW_INNER },
          { kind: 'circle', cx: -0.9, cy: 3.1, r: 0.6, fill: MOCHI_HIGHLIGHT, opacity: 0.85, skipInSilhouette: true },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, flared: true, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, flared: true, stroke: colors.stroke ?? INK }),
    },
  },

  /* 8. NINJA GI ------------------------------------------------------------ */
  {
    id: 'ninja_gi',
    name: 'Ninja Gi',
    slot: 'outfit',
    tagline: 'Soft stealth wrap for silent, lightning-fast matches.',
    category: 'Stealth',
    icon: 'darkzaitzev/smoke-bomb',
    free: true,
    physics: 'flowing',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#353944', // Charcoal shinobi slate
      secondary: '#B2493D', // Vintage crimson obi sash
      accent: '#A8B1BC', // Brushed steel shuriken
      stroke: INK,
    },
    swatches: [
      {
        id: 'shadow_crimson',
        name: 'Shadow Crimson',
        colors: { primary: '#353944', secondary: '#B2493D', accent: '#A8B1BC', stroke: INK },
      },
      {
        id: 'jade_shinobi',
        name: 'Pine Shinobi',
        colors: { primary: '#314F4B', secondary: '#E6BC52', accent: '#E5E0D5', stroke: INK },
      },
      {
        id: 'snow_kunoichi',
        name: 'Snow Stealth',
        colors: { primary: '#EFECE6', secondary: '#6F588A', accent: '#7FAFC4', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          { kind: 'path', d: PEAR_TORSO_PATH, gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW },
          // Martial-arts crossover V-lapel trim
          { kind: 'path', d: 'M 40.2 58.2 L 58.6 74.8 M 59.8 58.2 L 47.6 69.8', fill: 'none', stroke: colors.secondary, strokeWidth: 2.5 },
          // Wide crimson obi sash
          {
            kind: 'path',
            d: 'M 30.2 74.8 Q 50 78.6 69.8 74.8 L 68.8 80.0 Q 50 83.6 31.2 80.0 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 2.0,
          },
          // Steel 4-point shuriken tucked at hip
          { kind: 'star', cx: 58.4, cy: 78.0, outer: 3.3, inner: 1.3, tips: 4, fill: colors.accent, stroke: ink, strokeWidth: 1.4 },
          { kind: 'polygon', points: '43.0,58.2 57.0,58.2 50.0,64.8', fill: lighten(colors.primary, 0.14), stroke: ink, strokeWidth: 1.4 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.2 -1.4 Q 0 3.8 15.2 -1.4 L 14.6 3.0 Q 0 7.6 -14.6 3.0 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 2.0,
          },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, accentColor: colors.accent, stripe: true, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, accentColor: colors.accent, stripe: true, stroke: colors.stroke ?? INK }),
    },
  },

  /* 9. RAINBOW SWEATER (Muted Cozy Vintage Knitted Rainbow!) --------------- */
  {
    id: 'rainbow_sweater',
    name: 'Rainbow Sweater',
    slot: 'outfit',
    tagline: 'Cozy hand-knit pastel-vintage stripes full of warmth.',
    category: 'Cozy & Bright',
    icon: 'lorc/rainbow-star',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#CE5D4F', // Vintage coral-red top band
      secondary: '#EBC65A', // Warm butter yellow mid band
      accent: '#699B8C', // Muted sage-teal lower band
      stroke: INK,
    },
    swatches: [
      {
        id: 'storybook_rainbow',
        name: 'Vintage Rainbow',
        colors: { primary: '#CE5D4F', secondary: '#EBC65A', accent: '#699B8C', stroke: INK },
      },
      {
        id: 'pastel_sherbet',
        name: 'Milk Tea Sherbet',
        colors: { primary: '#DC8E98', secondary: '#F0D882', accent: '#83B4CE', stroke: INK },
      },
      {
        id: 'autumn_campfire',
        name: 'Autumn Harvest',
        colors: { primary: '#B35838', secondary: '#E09752', accent: '#5D8066', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          castShadow('M 33.0 84.8 Q 50 89.6 67.0 84.8 Q 50 87.6 33.0 84.8 Z', 0.2),
          { kind: 'path', d: PEAR_TORSO_PATH, gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW },
          {
            kind: 'path',
            d: 'M 31.2 63.0 Q 50 66.2 68.8 63.0 L 70.6 68.6 Q 50 71.8 29.4 68.6 Z',
            fill: '#E29252',
            stroke: ink,
            strokeWidth: SW_FINE,
          },
          {
            kind: 'path',
            d: 'M 29.4 68.6 Q 50 71.8 70.6 68.6 L 71.0 74.4 Q 50 77.6 29.0 74.4 Z',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: SW_FINE,
          },
          {
            kind: 'path',
            d: 'M 29.0 74.4 Q 50 77.6 71.0 74.4 L 69.8 80.2 Q 50 83.4 30.2 80.2 Z',
            fill: colors.accent,
            stroke: ink,
            strokeWidth: SW_FINE,
          },
          {
            kind: 'path',
            d: 'M 30.2 80.2 Q 50 83.4 69.8 80.2 L 68.5 84.5 Q 50 88.2 31.5 84.5 Z',
            fill: '#757FA6',
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Crisp outer ink outline framing all knit stripes cleanly!
          { kind: 'path', d: PEAR_TORSO_PATH, fill: 'none', stroke: ink, strokeWidth: SW },
          { kind: 'rim', d: 'M 33.4 62.5 C 31.4 68.0, 31.4 74.5, 33.2 79.8', strokeWidth: 2.0, opacity: 0.42 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.0 -1.8 Q 0 2.8 15.0 -1.8 L 14.4 3.2 Q 0 7.4 -14.4 3.2 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: 2.1,
          },
          { kind: 'line', x1: -8.0, y1: 0.2, x2: -8.0, y2: 4.0, stroke: ink, strokeWidth: 1.2, opacity: 0.5, skipInSilhouette: true },
          { kind: 'line', x1: 0, y1: 1.2, x2: 0, y2: 5.0, stroke: ink, strokeWidth: 1.2, opacity: 0.5, skipInSilhouette: true },
          { kind: 'line', x1: 8.0, y1: 0.2, x2: 8.0, y2: 4.0, stroke: ink, strokeWidth: 1.2, opacity: 0.5, skipInSilhouette: true },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: '#757FA6', accentColor: colors.secondary, stripe: true, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: '#757FA6', accentColor: colors.accent, stripe: true, stroke: colors.stroke ?? INK }),
    },
  },

  /* 10. ACORN FORAGER TUNIC (1-5 Nutkin Squirrel Inspired Outfit) ---------- */
  {
    id: 'acorn_forager_vest',
    name: 'Acorn Forager Tunic',
    slot: 'outfit',
    tagline: 'Cozy woodland tunic with a stitched acorn pouch inspired by Nutkin.',
    category: 'Critter Inspired',
    icon: 'lorc/oak',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#A86E42', // Warm toasted-acorn woodland wool
      secondary: '#F5EBDC', // Soft cream sherpa collar & hem trim
      accent: '#638C5C', // Woodland oak-leaf clasp & stitch
      stroke: INK,
    },
    swatches: [
      {
        id: 'toasted_acorn',
        name: 'Toasted Acorn',
        colors: { primary: '#A86E42', secondary: '#F5EBDC', accent: '#638C5C', stroke: INK },
      },
      {
        id: 'woodland_moss',
        name: 'Woodland Moss',
        colors: { primary: '#5A825C', secondary: '#F6EEDD', accent: '#D8964A', stroke: INK },
      },
      {
        id: 'cranberry_harvest',
        name: 'Cranberry Harvest',
        colors: { primary: '#A84E4A', secondary: '#F8EFE0', accent: '#E4B852', stroke: INK },
      },
      {
        id: 'misty_pine',
        name: 'Misty Pine',
        colors: { primary: '#55768E', secondary: '#F4EDE0', accent: '#D9944C', stroke: INK },
      },
    ],
    outfitLayers: {
      // Tailored sleeveless woodland tunic (renders cleanly UNDER LiveArmLayer with carved armholes — zero floating sleeve blobs!)
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          castShadow('M 33.6 83.2 Q 50 87.2 66.4 83.2 Q 50 85.4 33.6 83.2 Z', 0.18),
          // Fitted woodland tunic body with sculpted open armholes (`x=37.4/62.6`)
          {
            kind: 'path',
            d: 'M 37.6 57.6 Q 50 60.2 62.4 57.6 C 64.0 60.2, 63.4 64.8, 65.2 67.8 C 68.8 72.4, 70.0 77.8, 67.2 82.6 Q 50 86.2 32.8 82.6 C 30.0 77.8, 31.2 72.4, 34.8 67.8 C 36.6 64.8, 36.0 60.2, 37.6 57.6 Z',
            gradient: makeTone(colors.primary, 0.2, 0.2),
            stroke: ink,
            strokeWidth: SW,
          },
          // Soft cream sherpa trim border along bottom hem
          {
            kind: 'path',
            d: 'M 32.6 79.8 Q 50 83.0 67.4 79.8 L 66.6 83.0 Q 50 86.2 33.4 83.0 Z',
            gradient: makeTone(colors.secondary, 0.1, 0.14),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Diagonal woodland forager sash across chest
          {
            kind: 'path',
            d: 'M 40.4 59.0 L 63.4 77.4 L 61.0 79.8 L 38.4 61.4 Z',
            fill: darken(colors.primary, 0.28),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Adorable center stitched acorn-shaped snack pouch right on belly!
          {
            kind: 'path',
            d: 'M 44.2 72.2 Q 50 71.2 55.8 72.2 C 56.2 76.2, 53.6 79.4, 50.0 80.4 C 46.4 79.4, 43.8 76.2, 44.2 72.2 Z',
            gradient: makeTone(lighten(colors.primary, 0.22), 0.16, 0.18),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Textured cross-hatched acorn cap flap closing the belly pouch
          {
            kind: 'path',
            d: 'M 43.2 71.8 C 44.4 68.4, 55.6 68.4, 56.8 71.8 Q 50 73.4 43.2 71.8 Z',
            fill: darken(colors.primary, 0.34),
            stroke: ink,
            strokeWidth: 1.5,
          },
          // Little green oak-leaf pin on upper-right lapel
          {
            kind: 'path',
            d: 'M 55.4 64.2 C 57.2 61.8, 60.4 62.2, 60.6 64.8 C 58.6 66.2, 56.4 65.8, 55.4 64.2 Z',
            fill: colors.accent,
            stroke: ink,
            strokeWidth: 1.1,
            skipInSilhouette: true,
          },
          { kind: 'circle', cx: 50.0, cy: 68.2, r: 1.0, fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
          { kind: 'rim', d: 'M 36.2 69.0 C 33.8 72.4, 33.4 75.8, 34.4 78.6', strokeWidth: 1.8, opacity: 0.45 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Soft fluffy cream sherpa woodland collar hugging cleanly under chin
          castShadow('M -13.8 2.4 Q 0 6.2 13.8 2.4 Q 0 4.6 -13.8 2.4 Z', 0.16),
          {
            kind: 'path',
            d: 'M -14.6 -1.4 C -9.2 2.4, 9.2 2.4, 14.6 -1.4 C 15.0 1.8, 10.6 4.6, 5.2 3.8 C 2.4 5.2, -2.4 5.2, -5.2 3.8 C -10.6 4.6, -15.0 1.8, -14.6 -1.4 Z',
            gradient: makeTone(colors.secondary, 0.12, 0.14),
            stroke: ink,
            strokeWidth: 1.9,
          },
          // Tiny leaf-green wooden toggle clasp at center collar
          { kind: 'circle', cx: 0, cy: 2.8, r: 1.65, radialGradient: makePlushOrb(colors.accent, 0.3, 0.2), stroke: ink, strokeWidth: 1.1 },
        ]);
      },
    },
  },
  ...ALIEN_OUTFITS,
];

export const OUTFITS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  OUTFITS.map((item) => [item.id, item])
);
