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
      // Sleeveless tailored open safari vest (matches Panda #07: tapered neatly inward at hem, open round belly!)
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Soft cast shadows tucked beneath lower vest hems & inner lapels onto plush fur belly
          castShadow('M 29.8 77.6 C 33.4 80.2, 37.8 80.4, 41.6 79.4 L 44.2 66.2 L 43.0 66.2 L 40.8 78.2 C 37.2 78.8, 33.2 78.4, 29.8 77.6 Z', 0.2),
          castShadow('M 70.2 77.6 C 66.6 80.2, 62.2 80.4, 58.4 79.4 L 55.8 66.2 L 57.0 66.2 L 59.2 78.2 C 62.8 78.8, 66.8 78.4, 70.2 77.6 Z', 0.2),
          // Left tailored explorer vest panel (hugs mochi flank cleanly & tapers gently inward at hem — no skirt flare!)
          {
            kind: 'path',
            d: 'M 32.6 57.4 L 42.0 58.6 L 44.0 65.8 L 41.0 78.4 C 36.6 79.0, 32.0 78.4, 29.2 76.8 C 27.6 71.2, 28.6 62.6, 32.6 57.4 Z',
            gradient: makeTone(colors.primary, 0.24, 0.16),
            stroke: ink,
            strokeWidth: SW,
          },
          // Right tailored explorer vest panel (mirrors left cleanly, leaving Panda's white belly & dark arms crisp!)
          {
            kind: 'path',
            d: 'M 67.4 57.4 L 58.0 58.6 L 56.0 65.8 L 59.0 78.4 C 63.4 79.0, 68.0 78.4, 70.8 76.8 C 72.4 71.2, 71.4 62.6, 67.4 57.4 Z',
            gradient: makeTone(colors.primary, 0.24, 0.16),
            stroke: ink,
            strokeWidth: SW,
          },
          // Cute stitched lower safari trail pockets with tiny brass snaps
          {
            kind: 'path',
            d: 'M 31.4 70.6 L 38.8 71.4 L 38.0 76.0 L 31.0 75.0 Z',
            fill: darken(colors.primary, 0.14),
            stroke: ink,
            strokeWidth: SW_FINE,
            skipInSilhouette: true,
          },
          {
            kind: 'path',
            d: 'M 68.6 70.6 L 61.2 71.4 L 62.0 76.0 L 69.0 75.0 Z',
            fill: darken(colors.primary, 0.14),
            stroke: ink,
            strokeWidth: SW_FINE,
            skipInSilhouette: true,
          },
          { kind: 'circle', cx: 35.0, cy: 72.3, r: 0.85, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'circle', cx: 65.0, cy: 72.3, r: 0.85, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          // Warm sunlit outer highlight seams + delicate dashed lapel saddle-stitching
          {
            kind: 'path',
            d: 'M 31.0 63.2 C 30.0 67.2, 30.0 71.0, 30.4 74.2 M 69.0 63.2 C 70.0 67.2, 70.0 71.0, 69.6 74.2',
            fill: 'none',
            stroke: colors.accent,
            strokeWidth: SW_INNER,
            opacity: 0.78,
            skipInSilhouette: true,
          },
          {
            kind: 'path',
            d: 'M 42.0 64.5 L 39.8 76.6 M 58.0 64.5 L 60.2 76.6',
            fill: 'none',
            stroke: colors.accent,
            strokeWidth: SW_FINE,
            dashArray: '2.0 2.0',
            opacity: 0.82,
            skipInSilhouette: true,
          },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Small turned collar corners peeking behind dedicated neckwear
          {
            kind: 'path',
            d: 'M -16.2 -1.2 L -11.5 2.6 L -9.2 0.2 L -14.2 -2.6 Z',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: 1.8,
          },
          {
            kind: 'path',
            d: 'M 16.2 -1.2 L 11.5 2.6 L 9.2 0.2 L 14.2 -2.6 Z',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: 1.8,
          },
        ]);
      },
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
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          castShadow('M 33.8 84.8 Q 50 89.6 66.2 84.8 Q 50 87.6 33.8 84.8 Z', 0.2),
          { kind: 'path', d: PEAR_TORSO_PATH, gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW },
          // Ribbed elastic bottom hem hugging mochi belly
          {
            kind: 'path',
            d: 'M 32.8 81.2 Q 50 84.8 67.2 81.2 L 66.2 85.0 Q 50 88.2 33.8 85.0 Z',
            fill: darken(colors.primary, 0.2),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Centered cozy front kangaroo pocket + subtle top pocket lip shadow
          {
            kind: 'path',
            d: 'M 40.5 72.2 L 59.5 72.2 L 62.0 80.5 Q 50 82.8 38.0 80.5 Z',
            fill: lighten(colors.primary, 0.14),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          { kind: 'path', d: 'M 42.2 74.2 L 57.8 74.2', fill: 'none', stroke: colors.secondary, strokeWidth: SW_FINE, dashArray: '2 1.8', opacity: 0.65, skipInSilhouette: true },
          { kind: 'star', cx: 56.5, cy: 66.4, outer: 2.9, inner: 1.3, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: SW_FINE },
          { kind: 'rim', d: 'M 33.8 63.5 C 31.8 68.5, 31.8 74.5, 33.6 79.0', strokeWidth: 2.0, opacity: 0.45 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.5 -1.4 C -10.5 3.6, 10.5 3.6, 15.5 -1.4 C 16.0 2.0, 11.8 5.2, 0 5.2 C -11.8 5.2, -16.0 2.0, -15.5 -1.4 Z',
            gradient: makeTone(colors.primary, 0.18, 0.2),
            stroke: ink,
            strokeWidth: 2.1,
          },
          { kind: 'path', d: 'M -3.2 4.2 C -4.0 7.6, -3.4 9.8, -2.5 11.4', fill: 'none', stroke: ink, strokeWidth: 3.0 },
          { kind: 'path', d: 'M -3.2 4.2 C -4.0 7.6, -3.4 9.8, -2.5 11.4', fill: 'none', stroke: colors.secondary, strokeWidth: 1.5 },
          { kind: 'path', d: 'M 3.2 4.2 C 4.0 7.6, 3.4 9.8, 2.5 11.4', fill: 'none', stroke: ink, strokeWidth: 3.0 },
          { kind: 'path', d: 'M 3.2 4.2 C 4.0 7.6, 3.4 9.8, 2.5 11.4', fill: 'none', stroke: colors.secondary, strokeWidth: 1.5 },
          { kind: 'circle', cx: -2.5, cy: 11.6, r: 1.1, fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
          { kind: 'circle', cx: 2.5, cy: 11.6, r: 1.1, fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: darken(colors.primary, 0.18), stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: darken(colors.primary, 0.18), stroke: colors.stroke ?? INK }),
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
    tagline: 'Soft stealth wrap for silent, lightning-fast Sets.',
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
];

export const OUTFITS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  OUTFITS.map((item) => [item.id, item])
);
