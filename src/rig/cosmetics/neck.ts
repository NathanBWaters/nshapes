import { computeNeckFit, MOCHI_HIGHLIGHT, MOCHI_INK } from '../mannequin';
import {
  CharacterSockets,
  CosmeticItemDef,
  RigShapeSpec,
  RigToneGradient,
} from '../types';

/* -------------------------------------------------------------------------- */
/* Warm Muted Storybook Shading Helpers                                       */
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

function darken(hex: string, ratio = 0.28): string {
  return mixHex(hex, [35, 26, 22], ratio);
}

/** Wraps neckwear cleanly onto the shared front-facing mochi neck seam `(50, 57.5, width 32)`. */
function neckGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeNeckFit(sockets.neck);
  return [{ kind: 'group', transform: fit.transform, children }];
}

const INK = MOCHI_INK;
const SW = 2.4;

/* -------------------------------------------------------------------------- */
/* 6 Free Dedicated Neckwear Cosmetics (`slot: 'neck'`)                       */
/* Layers cleanly OVER outfits (like Panda's Explorer Vest!) & UNDER chin!    */
/* -------------------------------------------------------------------------- */

export const NECKWEAR: readonly CosmeticItemDef[] = [
  /* 1. STAR BANDANA (Matches Ref #01 Fox, #06 Pig, #09 Corgi, #10 Frog!) --- */
  {
    id: 'star_bandana',
    name: 'Star Bandana',
    slot: 'neck',
    tagline: 'Cozy folded triangle bandana tied with fluttering side tails.',
    category: 'Storybook Classics',
    icon: 'lorc/flat-star',
    free: true,
    physics: 'flowing',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#563D30', // Fox #01 warm espresso-cocoa bandana
      secondary: '#3F2B21', // Deep fold shadow
      accent: '#F6EEE0', // Hand-stitched cream star outline
      stroke: INK,
    },
    swatches: [
      {
        id: 'fox_cocoa',
        name: 'Fox Cocoa',
        colors: { primary: '#563D30', secondary: '#3F2B21', accent: '#F6EEE0', stroke: INK },
      },
      {
        id: 'corgi_slate',
        name: 'Corgi Slate Blue',
        colors: { primary: '#839EC0', secondary: '#5E7899', accent: '#FBF5EA', stroke: INK },
      },
      {
        id: 'terracotta_red',
        name: 'Storybook Red',
        colors: { primary: '#B34C3E', secondary: '#873328', accent: '#FBF5EA', stroke: INK },
      },
      {
        id: 'woodland_sage',
        name: 'Woodland Sage',
        colors: { primary: '#6B8B6C', secondary: '#4C664D', accent: '#FBF5EA', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        // Fluttering knotted bandana tails peeking off the RIGHT side (matches #01, #06, #09, #10!)
        {
          kind: 'path',
          d: 'M 15.8 -0.8 C 19.2 -3.2, 22.8 -3.6, 24.4 -2.2 C 23.0 0.2, 19.8 1.6, 16.2 1.4 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: 2.1,
        },
        {
          kind: 'path',
          d: 'M 15.6 1.2 C 19.4 1.6, 22.6 3.2, 23.8 5.4 C 21.0 5.6, 17.8 4.4, 15.2 2.6 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Little round side tie knot
        {
          kind: 'ellipse',
          cx: 15.8,
          cy: 0.6,
          rx: 2.3,
          ry: 2.0,
          fill: colors.primary,
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Triangular folded bandana body hugging the neck seam and dipping to a point on chest!
        {
          kind: 'path',
          d: 'M -16.8 -2.4 C -9.2 1.8, 9.2 1.8, 16.8 -2.4 C 13.8 4.2, 7.2 9.4, 0 13.4 C -7.2 9.4, -13.8 4.2, -16.8 -2.4 Z',
          gradient: makeTone(colors.primary, 0.14, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Subtle organic fabric fold crease lines across top wrap
        {
          kind: 'path',
          d: 'M -12.6 0.4 Q 0 5.4 12.6 0.4',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.5,
          opacity: 0.65,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: 'M -8.2 3.2 Q 0 6.8 8.2 3.2',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.4,
          opacity: 0.8,
          skipInSilhouette: true,
        },
        // Hand-drawn cream hollow star outline centered on bandana (matches Fox #01!)
        {
          kind: 'star',
          cx: 0,
          cy: 6.4,
          outer: 3.1,
          inner: 1.4,
          tips: 5,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.45,
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 2. STRIPED FRINGE SCARF (Matches Ref #02 Tiger's Cozy Knit Scarf!) ----- */
  {
    id: 'striped_fringe_scarf',
    name: 'Striped Fringe Scarf',
    slot: 'neck',
    tagline: 'Cozy stitched wool scarf with tiny dangling fringe.',
    category: 'Storybook Classics',
    icon: 'lorc/feather',
    free: true,
    physics: 'flowing',
    previewEmotion: 'pet_blush',
    defaultColors: {
      primary: '#8E6A52', // Tiger #02 warm cocoa taupe wool
      secondary: '#F3E7D3', // Cream woven dotted stripes
      accent: '#6E4E3B', // Deep knit shadow
      stroke: INK,
    },
    swatches: [
      {
        id: 'tiger_cocoa',
        name: 'Tiger Cocoa',
        colors: { primary: '#8E6A52', secondary: '#F3E7D3', accent: '#6E4E3B', stroke: INK },
      },
      {
        id: 'cranberry_wool',
        name: 'Cranberry Wool',
        colors: { primary: '#A84842', secondary: '#F6ECD8', accent: '#7D302B', stroke: INK },
      },
      {
        id: 'misty_slate',
        name: 'Winter Slate',
        colors: { primary: '#5E7A96', secondary: '#F4ECDE', accent: '#425970', stroke: INK },
      },
      {
        id: 'honey_ochre',
        name: 'Autumn Mustard',
        colors: { primary: '#CE9B48', secondary: '#FBF3E2', accent: '#9B702D', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        // Snug curved knit neck wrap hugging across the collar seam
        {
          kind: 'path',
          d: 'M -18.2 -2.6 C -11.0 2.6, 11.0 2.6, 18.2 -2.6 L 18.8 1.6 C 11.5 6.8, -11.5 6.8, -18.8 1.6 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Dotted cream knit stitch stripes spacing evenly around the neck band (matches Tiger #02!)
        {
          kind: 'path',
          d: 'M -15.0 -0.2 L -15.4 3.4 M -4.2 1.8 L -4.2 5.4 M 1.6 2.0 L 1.6 5.6 M 7.6 1.6 L 7.8 5.2 M 13.6 0.2 L 14.0 3.8',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.5,
          dashArray: '1.2 1.2',
          skipInSilhouette: true,
        },
        // Subtle knit fold creases on sides
        {
          kind: 'path',
          d: 'M -16.8 -0.6 L -14.2 1.6 M 16.8 -0.6 L 14.2 1.6',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.3,
          skipInSilhouette: true,
        },
        // Cute short tucked hanging scarf tab on front-left!
        {
          kind: 'path',
          d: 'M -12.6 0.8 L -5.6 2.2 L -7.0 11.8 L -14.0 10.4 Z',
          gradient: makeTone(colors.primary, 0.16, 0.24),
          stroke: ink,
          strokeWidth: 2.2,
        },
        // Horizontal cream woven accent stripe + stitched ticks on hanging end
        {
          kind: 'line',
          x1: -13.1,
          y1: 8.0,
          x2: -7.1,
          y2: 9.2,
          stroke: colors.secondary,
          strokeWidth: 1.7,
          skipInSilhouette: true,
        },
        {
          kind: 'line',
          x1: -11.4,
          y1: 5.2,
          x2: -8.6,
          y2: 5.8,
          stroke: colors.secondary,
          strokeWidth: 1.3,
          dashArray: '1.1 1.1',
          skipInSilhouette: true,
        },
        // Five charming little espresso fringe tassels along bottom edge (matches Tiger #02!)
        {
          kind: 'path',
          d: 'M -13.4 10.6 L -13.8 13.4 M -11.9 10.9 L -12.2 13.8 M -10.4 11.2 L -10.7 14.1 M -8.9 11.5 L -9.2 14.3 M -7.4 11.8 L -7.7 14.5',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.7,
        },
      ]);
    },
  },

  /* 3. EXPLORER NECKERCHIEF (Matches Ref #07 Panda's Sage Scout Tie!) ------ */
  {
    id: 'explorer_neckerchief',
    name: 'Explorer Neckerchief',
    slot: 'neck',
    tagline: 'Scout-knotted sage kerchief — pairs like magic with Explorer Vest!',
    category: 'Storybook Classics',
    icon: 'lorc/compass',
    free: true,
    physics: 'flowing',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#9D9B73', // Panda #07 muted olive-sage kerchief
      secondary: '#7C7B58', // Soft fold cel-shadow
      accent: '#BDBB94', // Sunlit linen highlight
      stroke: INK,
    },
    swatches: [
      {
        id: 'panda_sage',
        name: 'Panda Scout Sage',
        colors: { primary: '#9D9B73', secondary: '#7C7B58', accent: '#BDBB94', stroke: INK },
      },
      {
        id: 'trail_terracotta',
        name: 'Trail Terracotta',
        colors: { primary: '#C0674C', secondary: '#964B35', accent: '#D88B72', stroke: INK },
      },
      {
        id: 'compass_blue',
        name: 'Sky Compass',
        colors: { primary: '#7A99B8', secondary: '#597694', accent: '#9DB8D2', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        // Collar band wrapping neatly around neck seam (layers cleanly over Explorer Vest!)
        {
          kind: 'path',
          d: 'M -16.8 -2.2 C -9.5 1.8, -3.5 2.8, 0 2.8 C 3.5 2.8, 9.5 1.8, 16.8 -2.2 C 15.8 0.8, 9.5 4.6, 0 4.6 C -9.5 4.6, -15.8 0.8, -16.8 -2.2 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: 2.2,
        },
        // Left pointed leaf-shaped hanging scout tail
        {
          kind: 'path',
          d: 'M -1.0 3.8 C -4.6 5.4, -6.2 9.4, -5.0 13.0 C -1.8 11.8, 0.2 8.2, 0.4 4.4 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: 2.2,
        },
        // Right pointed leaf-shaped hanging scout tail
        {
          kind: 'path',
          d: 'M 1.0 3.8 C 4.6 5.4, 6.2 9.4, 5.0 13.0 C 1.8 11.8, -0.2 8.2, -0.4 4.4 Z',
          gradient: makeTone(colors.primary, 0.1, 0.26),
          stroke: ink,
          strokeWidth: 2.2,
        },
        // Subtle organic fabric crease lines inside each tail (matches Panda #07!)
        {
          kind: 'path',
          d: 'M -1.6 6.2 L -3.5 9.8 M 1.6 6.2 L 3.5 9.8 M -11.5 0.6 L -6.0 2.4 M 11.5 0.6 L 6.0 2.4',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.3,
          opacity: 0.68,
          skipInSilhouette: true,
        },
        // Cozy centered scout knot
        {
          kind: 'ellipse',
          cx: 0,
          cy: 3.4,
          rx: 2.8,
          ry: 2.3,
          gradient: makeTone(colors.primary, 0.18, 0.18),
          stroke: ink,
          strokeWidth: 2.1,
        },
      ]);
    },
  },

  /* 4. RED BELL COLLAR (Matches Ref #05 Tabby Cat's Bell Collar!) ---------- */
  {
    id: 'red_bell_collar',
    name: 'Red Bell Collar',
    slot: 'neck',
    tagline: 'Cozy leather collar with a lucky brass jingle bell.',
    category: 'Storybook Classics',
    icon: 'lorc/crown-coin',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'pet_blush',
    defaultColors: {
      primary: '#AC463A', // Tabby #05 vintage terracotta-red leather
      secondary: '#EFC759', // Warm golden jingle bell
      accent: MOCHI_HIGHLIGHT, // Bell top shine crescent
      stroke: INK,
    },
    swatches: [
      {
        id: 'tabby_crimson',
        name: 'Tabby Crimson',
        colors: { primary: '#AC463A', secondary: '#EFC759', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'meadow_teal',
        name: 'Meadow Teal',
        colors: { primary: '#4F8B82', secondary: '#EFC759', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'espresso_gold',
        name: 'Espresso Leather',
        colors: { primary: '#5A3E30', secondary: '#E8BC52', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        // Sleek curved collar strap hugging cleanly under the mochi cheeks (matches Tabby #05!)
        {
          kind: 'path',
          d: 'M -17.2 -3.0 C -10.5 3.2, 10.5 3.2, 17.2 -3.0 L 17.6 -0.2 C 10.8 6.4, -10.8 6.4, -17.6 -0.2 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Plump golden jingle bell hanging dead-center!
        {
          kind: 'circle',
          cx: 0,
          cy: 6.4,
          r: 4.5,
          gradient: makeTone(colors.secondary, 0.22, 0.22),
          stroke: ink,
          strokeWidth: 2.3,
        },
        // Classic horizontal bell equatorial seam line
        {
          kind: 'path',
          d: 'M -4.2 6.0 Q 0 7.2 4.2 6.0',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.5,
          skipInSilhouette: true,
        },
        // Espresso keyhole jingle slot at bottom of bell (matches Tabby #05!)
        { kind: 'circle', cx: 0, cy: 7.7, r: 1.25, fill: ink, skipInSilhouette: true },
        { kind: 'line', x1: 0, y1: 8.6, x2: 0, y2: 10.4, stroke: ink, strokeWidth: 1.6, skipInSilhouette: true },
        // Soft sunlit cream crescent highlight on top of bell
        {
          kind: 'path',
          d: 'M -2.6 4.0 C -1.4 2.8, 1.4 2.8, 2.6 4.0',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.6,
          opacity: 0.78,
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 5. DAPPER BOWTIE ------------------------------------------------------- */
  {
    id: 'dapper_bowtie',
    name: 'Dapper Bowtie',
    slot: 'neck',
    tagline: 'Crisp vintage silk bowtie for fancy puzzle nights.',
    category: 'Dapper',
    icon: 'lorc/fedora',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#B1473E', // Vintage crimson silk
      secondary: '#40393A', // Espresso satin collar ribbon
      accent: '#E9C358', // Subtle inner stitch accent
      stroke: INK,
    },
    swatches: [
      {
        id: 'crimson_silk',
        name: 'Vintage Crimson',
        colors: { primary: '#B1473E', secondary: '#40393A', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'navy_gala',
        name: 'Midnight Slate',
        colors: { primary: '#495F7D', secondary: '#2E3A4A', accent: '#F4ECDC', stroke: INK },
      },
      {
        id: 'mustard_dandy',
        name: 'Honey Mustard',
        colors: { primary: '#E1B54A', secondary: '#5A4131', accent: '#FBF5EA', stroke: INK },
      },
      {
        id: 'sage_velvet',
        name: 'Sage Velvet',
        colors: { primary: '#63886A', secondary: '#3E5443', accent: '#F4ECDC', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        // Snug satin collar ribbon
        {
          kind: 'path',
          d: 'M -15.5 -2.2 Q 0 3.6 15.5 -2.2 L 15.8 -0.2 Q 0 5.4 -15.8 -0.2 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Left plump pleated silk bowtie wing
        {
          kind: 'path',
          d: 'M -1.5 2.4 C -4.6 -0.8, -8.8 -2.0, -9.4 0.8 C -9.8 3.6, -9.2 6.8, -6.2 7.2 C -3.8 7.4, -2.0 5.4, -1.5 4.2 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: 2.2,
        },
        // Right plump pleated silk bowtie wing
        {
          kind: 'path',
          d: 'M 1.5 2.4 C 4.6 -0.8, 8.8 -2.0, 9.4 0.8 C 9.8 3.6, 9.2 6.8, 6.2 7.2 C 3.8 7.4, 2.0 5.4, 1.5 4.2 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: 2.2,
        },
        // Hand-inked pinch fold creases
        {
          kind: 'path',
          d: 'M -3.2 2.8 L -6.6 1.8 M -3.2 4.2 L -6.4 5.2 M 3.2 2.8 L 6.6 1.8 M 3.2 4.2 L 6.4 5.2',
          fill: 'none',
          stroke: darken(colors.primary, 0.38),
          strokeWidth: 1.3,
          skipInSilhouette: true,
        },
        // Rounded center knot
        {
          kind: 'rect',
          x: -2.4,
          y: 0.8,
          width: 4.8,
          height: 5.2,
          rx: 2.0,
          gradient: makeTone(colors.primary, 0.2, 0.18),
          stroke: ink,
          strokeWidth: 2.1,
        },
      ]);
    },
  },

  /* 6. CHUNKY KNIT MUFFLER ------------------------------------------------- */
  {
    id: 'chunky_knit_muffler',
    name: 'Chunky Knit Muffler',
    slot: 'neck',
    tagline: 'Cloud-soft ribbed infinity warmer for peak mochi coziness.',
    category: 'Cozy & Bright',
    icon: 'lorc/fluffy-cloud',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#EFE5D4', // Warm oatmeal wool
      secondary: '#D4C3A8', // Cozy cel-shadow folds
      accent: '#C25B4E', // Tiny stitched heart tag
      stroke: INK,
    },
    swatches: [
      {
        id: 'oatmeal_cloud',
        name: 'Oatmeal Cloud',
        colors: { primary: '#EFE5D4', secondary: '#D4C3A8', accent: '#C25B4E', stroke: INK },
      },
      {
        id: 'dusty_rose_wool',
        name: 'Dusty Rose',
        colors: { primary: '#DCA2A6', secondary: '#BA7E83', accent: '#F8EFE2', stroke: INK },
      },
      {
        id: 'sage_wool',
        name: 'Warm Sage',
        colors: { primary: '#8AA386', secondary: '#698065', accent: '#F8EFE2', stroke: INK },
      },
      {
        id: 'berry_wine',
        name: 'Berry Wine',
        colors: { primary: '#7E4148', secondary: '#5C2C32', accent: '#EED078', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        // Plush billowy infinity cowl wrapping generously under chin
        {
          kind: 'path',
          d: 'M -18.5 -2.2 C -19.8 2.4, -16.8 6.8, -10.5 7.8 C -3.8 9.2, 3.8 9.2, 10.5 7.8 C 16.8 6.8, 19.8 2.4, 18.5 -2.2 C 11.2 1.8, -11.2 1.8, -18.5 -2.2 Z',
          gradient: makeTone(colors.primary, 0.12, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Overlapping cozy upper fold wrap
        {
          kind: 'path',
          d: 'M -15.5 0.8 C -8.0 4.8, 2.5 5.4, 12.2 2.4',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.7,
          skipInSilhouette: true,
        },
        // Chunky hand-inked knit cable rib lines
        {
          kind: 'path',
          d: 'M -12.8 1.2 C -13.6 3.8, -13.2 5.8, -11.8 7.2 M -6.2 2.8 C -6.8 5.0, -6.2 6.8, -5.2 8.2 M 0.4 3.4 C 0.0 5.6, 0.4 7.4, 1.0 8.5 M 7.0 2.8 C 7.6 5.0, 7.2 6.8, 6.2 8.0 M 13.0 1.0 C 13.8 3.4, 13.4 5.4, 12.2 6.8',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.8,
          skipInSilhouette: true,
        },
        // Cute woven corner button pin
        {
          kind: 'circle',
          cx: 10.2,
          cy: 4.8,
          r: 1.9,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.4,
        },
      ]);
    },
  },
];

export const NECKWEAR_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  NECKWEAR.map((item) => [item.id, item])
);
