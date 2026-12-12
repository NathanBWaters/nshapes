import { ALIEN_CAPES } from './alienCapes';
import { computeCapeFit, computeNeckFit, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import {
  CharacterSockets,
  CosmeticItemDef,
  RigRadialGradient,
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

function makePlushOrb(base: string, lift = 0.34, shade = 0.22): RigRadialGradient {
  return {
    cx: 0.38,
    cy: 0.34,
    r: 0.68,
    fx: 0.3,
    fy: 0.26,
    stops: [
      { offset: 0, color: mixHex(base, [255, 251, 242], lift) },
      { offset: 0.56, color: base },
      { offset: 1, color: mixHex(base, [35, 26, 22], shade) },
    ],
  };
}

function darken(hex: string, ratio = 0.28): string {
  return mixHex(hex, [35, 26, 22], ratio);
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

const INK = MOCHI_INK;
const SW = MOCHI_STROKE.limb;
const SW_INNER = MOCHI_STROKE.inner;

/** Anchors symmetric front-facing capes/wings behind center-back `(50, 58)`. */
function capeGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeCapeFit(sockets.back, sockets.torso);
  return [{ kind: 'group', transform: fit.transform, children }];
}

/** Anchors cape clasps / harness straps cleanly onto front neck seam `(50, 57.5)`. */
function neckClaspGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeNeckFit(sockets.neck);
  return [{ kind: 'group', transform: fit.transform, children }];
}

/* -------------------------------------------------------------------------- */
/* 6 Free Symmetric Front-Facing Capes & Back Bling                           */
/* Local (0,0) = center-back (50, 58); frames BOTH left & right of mochi body */
/* -------------------------------------------------------------------------- */

export const CAPES: readonly CosmeticItemDef[] = [
  /* 1. HERO CAPE ----------------------------------------------------------- */
  {
    id: 'hero_cape',
    name: 'Hero Cape',
    slot: 'cape',
    tagline: 'Billows dramatically on both flanks even indoors.',
    category: 'Heroic',
    icon: 'lorc/comet-spark',
    free: true,
    physics: 'flowing',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#B3493D', // Vintage storybook crimson cape
      secondary: '#853027', // Deep cape inner shadow lining
      accent: '#E9C358', // Antique gold trim & clasp
      stroke: INK,
    },
    swatches: [
      {
        id: 'crimson_hero',
        name: 'Storybook Crimson',
        colors: { primary: '#B3493D', secondary: '#853027', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'royal_plum',
        name: 'Royal Plum',
        colors: { primary: '#6E5184', secondary: '#4C365E', accent: '#EED078', stroke: INK },
      },
      {
        id: 'sage_vanguard',
        name: 'Forest Vanguard',
        colors: { primary: '#4D786B', secondary: '#34544A', accent: '#DF9550', stroke: INK },
      },
      {
        id: 'charcoal_knight',
        name: 'Charcoal Cloak',
        colors: { primary: '#3C3F4A', secondary: '#262830', accent: '#83B4CE', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Wide billowing storybook hero mantle (`x=-43.5..+43.5, y=-2.0..29.6`):
        // frames BOTH flanks dramatically past plump 58-62u bodies so it reads unmistakably behind every fighter!
        {
          kind: 'path',
          d: 'M -18.0 -1.8 C -27.5 2.4, -39.5 11.8, -43.5 24.4 C -40.2 28.6, -30.5 30.2, -18.5 28.4 C -7.0 26.8, 7.0 26.8, 18.5 28.4 C 30.5 30.2, 40.2 28.6, 43.5 24.4 C 39.5 11.8, 27.5 2.4, 18.0 -1.8 Q 0 1.2 -18.0 -1.8 Z',
          gradient: makeTone(colors.primary, 0.24, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Deep inner shadow lining curling visibly beneath the scalloped billowing bottom hem
        {
          kind: 'path',
          d: 'M -42.4 23.2 C -37.2 26.8, -28.0 26.8, -17.6 25.8 C -6.5 24.8, 6.5 24.8, 17.6 25.8 C 28.0 26.8, 37.2 26.8, 42.4 23.2 L 43.2 25.2 C 38.4 29.0, 29.2 30.2, 18.2 28.6 C 6.8 27.0, -6.8 27.0, -18.2 28.6 C -29.2 30.2, -38.4 29.0, -43.2 25.2 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: SW_INNER,
        },
        // Bold gleaming antique-gold cloak trim sweeping visibly along BOTH billowing flanks!
        {
          kind: 'path',
          d: 'M -40.6 21.4 C -35.4 24.2, -27.6 24.4, -18.4 23.6 M 18.4 23.6 C 27.6 24.4, 35.4 24.2, 40.6 21.4',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 2.3,
          lineCap: 'round',
        },
        // Soft hero-cloak sunlit highlight rim along upper-left billowing shoulder fold
        {
          kind: 'rim',
          d: 'M -22.5 2.0 C -30.5 6.8, -36.5 13.4, -39.6 19.6',
          strokeWidth: 1.9,
          opacity: 0.45,
        },
        // Sweeping cloth drape pleats down BOTH exposed flanks
        {
          kind: 'path',
          d: 'M -25.8 6.0 C -31.2 12.0, -35.8 18.0, -38.8 23.2 M -20.5 9.8 C -24.6 15.2, -28.0 20.0, -29.8 24.2 M 25.8 6.0 C 31.2 12.0, 35.8 18.0, 38.8 23.2 M 20.5 9.8 C 24.6 15.2, 28.0 20.0, 29.8 24.2',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: SW_INNER,
          opacity: 0.72,
          skipInSilhouette: true,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      // Sleek curved crimson collar ribbon & gleaming antique-gold hero medallion clasp tucked cleanly under chin
      return neckClaspGroup(sockets, [
        {
          kind: 'path',
          d: 'M -15.4 -1.4 C -8.6 2.6, 8.6 2.6, 15.4 -1.4 L 14.6 1.2 C 8.0 4.6, -8.0 4.6, -14.6 1.2 Z',
          gradient: makeTone(colors.primary, 0.16, 0.2),
          stroke: ink,
          strokeWidth: 1.7,
        },
        { kind: 'circle', cx: -8.6, cy: 1.4, r: 1.35, radialGradient: makePlushOrb(colors.accent, 0.36, 0.22), stroke: ink, strokeWidth: 1.0 },
        { kind: 'circle', cx: 8.6, cy: 1.4, r: 1.35, radialGradient: makePlushOrb(colors.accent, 0.36, 0.22), stroke: ink, strokeWidth: 1.0 },
        { kind: 'circle', cx: 0, cy: 2.3, r: 2.3, radialGradient: makePlushOrb(colors.accent, 0.38, 0.22), stroke: ink, strokeWidth: 1.25 },
      ]);
    },
  },

  /* 2. FAIRY WINGS --------------------------------------------------------- */
  {
    id: 'fairy_wings',
    name: 'Fairy Wings',
    slot: 'cape',
    tagline: 'Pastel storybook butterfly wings dusted with shimmer.',
    category: 'Fantasy',
    icon: 'delapouite/sparkles',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#97CBD2', // Soft pastel aqua wing
      secondary: '#E2A0AA', // Dusty rose lower wing
      accent: '#F5E4A4', // Warm pixie dust speckles
      stroke: INK,
    },
    swatches: [
      {
        id: 'pixie_aqua',
        name: 'Pastel Aqua',
        colors: { primary: '#97CBD2', secondary: '#E2A0AA', accent: '#F5E4A4', stroke: INK },
      },
      {
        id: 'monarch_honey',
        name: 'Monarch Honey',
        colors: { primary: '#EBC263', secondary: '#DC8668', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'lavender_mist',
        name: 'Lavender Fairy',
        colors: { primary: '#C5B0D8', secondary: '#9AC0D8', accent: '#F5E4A4', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Symmetric LEFT & RIGHT upper butterfly wings fanning out cleanly past wide mochi shoulders!
        {
          kind: 'path',
          d: 'M -16 2 C -24 -12, -39 -16, -45 -6 C -47 1, -39 10, -18 9 Z',
          gradient: makeTone(colors.primary, 0.24, 0.14),
          opacity: 0.92,
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M 16 2 C 24 -12, 39 -16, 45 -6 C 47 1, 39 10, 18 9 Z',
          gradient: makeTone(colors.primary, 0.24, 0.14),
          opacity: 0.92,
          stroke: ink,
          strokeWidth: SW,
        },
        // Symmetric LEFT & RIGHT lower teardrop wings (flared to peek past 58–62u hips!)
        {
          kind: 'path',
          d: 'M -18 9 C -29 9, -41 14, -39 22 C -37 27, -26 24, -18 15 Z',
          gradient: makeTone(colors.secondary, 0.2, 0.16),
          opacity: 0.92,
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M 18 9 C 29 9, 41 14, 39 22 C 37 27, 26 24, 18 15 Z',
          gradient: makeTone(colors.secondary, 0.2, 0.16),
          opacity: 0.92,
          stroke: ink,
          strokeWidth: SW,
        },
        // Delicate cream filigree veins & spots
        {
          kind: 'path',
          d: 'M -22 4 Q -32 -5 -40 -5 M 22 4 Q 32 -5 40 -5 M -22 12 Q -30 16 -35 19 M 22 12 Q 30 16 35 19',
          fill: 'none',
          stroke: MOCHI_HIGHLIGHT,
          strokeWidth: SW_INNER,
          opacity: 0.8,
          skipInSilhouette: true,
        },
        { kind: 'circle', cx: -38, cy: -5, r: 2.3, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        { kind: 'circle', cx: 38, cy: -5, r: 2.3, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        { kind: 'sparkle', cx: -43, cy: -13, r: 2.6, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        { kind: 'sparkle', cx: 43, cy: -13, r: 2.6, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
      ]);
    },
  },

  /* 3. JET PACK ------------------------------------------------------------ */
  {
    id: 'jet_pack',
    name: 'Jet Pack',
    slot: 'cape',
    tagline: 'Twin retro tin thrusters for supersonic match streaks.',
    category: 'Sci-Fi',
    icon: 'lorc/fireball',
    free: true,
    physics: 'rigid',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#BEC6CE', // Brushed retro tin steel
      secondary: '#B84D40', // Vintage terracotta rocket cones
      accent: '#EFC959', // Warm honey flame core
      stroke: INK,
    },
    swatches: [
      {
        id: 'retro_rocket',
        name: 'Retro Tin',
        colors: { primary: '#BEC6CE', secondary: '#B84D40', accent: '#EFC959', stroke: INK },
      },
      {
        id: 'star_ranger',
        name: 'Star Ranger',
        colors: { primary: '#F3EFE6', secondary: '#4F7A6E', accent: '#83B4CE', stroke: INK },
      },
      {
        id: 'gold_turbo',
        name: 'Brass Turbo',
        colors: { primary: '#E2B652', secondary: '#5E436B', accent: '#E38A4B', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const makeBooster = (side: -1 | 1): readonly RigShapeSpec[] => {
        // Positioned wide enough (±31.5) to peek boldly past 54–62u Phase 3 plump torsos!
        const bx = side < 0 ? -36.5 : 26.5;
        const cx = side < 0 ? -31.5 : 31.5;
        return [
          // Side stabilizer fin
          {
            kind: 'polygon',
            points: side < 0 ? '-35,9 -43,16 -35,17' : '35,9 43,16 35,17',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 2.0,
          },
          // Booster cylinder
          {
            kind: 'rect',
            x: bx,
            y: -1.5,
            width: 10.0,
            height: 19.0,
            rx: 4.5,
            gradient: makeTone(colors.primary, 0.22, 0.22),
            stroke: ink,
            strokeWidth: SW,
          },
          // Retro dome nose cone
          {
            kind: 'path',
            d: `M ${bx} 2.6 C ${bx} -3.4, ${bx + 10} -3.4, ${bx + 10} 2.6 Z`,
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 2.0,
          },
          { kind: 'rect', x: bx, y: 7.4, width: 10.0, height: 3.2, fill: colors.secondary, stroke: ink, strokeWidth: SW_INNER },
          // Exhaust nozzle
          {
            kind: 'polygon',
            points: `${bx + 1.5},17.5 ${bx + 8.5},17.5 ${bx + 9.4},20.6 ${bx + 0.6},20.6`,
            fill: '#565D66',
            stroke: ink,
            strokeWidth: 1.8,
          },
          // Stylized storybook rocket exhaust plume + inner radial honey core
          {
            kind: 'path',
            d: `M ${cx - 3.4} 20.6 C ${cx - 4.6} 24.4, ${cx - 1.8} 28.0, ${cx} 30.0 C ${cx + 1.8} 28.0, ${cx + 4.6} 24.4, ${cx + 3.4} 20.6 Z`,
            fill: '#E28644',
            stroke: ink,
            strokeWidth: 1.7,
          },
          {
            kind: 'path',
            d: `M ${cx - 1.9} 20.8 C ${cx - 2.4} 23.6, ${cx - 0.9} 26.2, ${cx} 27.6 C ${cx + 0.9} 26.2, ${cx + 2.4} 23.6, ${cx + 1.9} 20.8 Z`,
            radialGradient: makePlushOrb(colors.accent, 0.4, 0.12),
            skipInSilhouette: true,
          },
        ];
      };
      return capeGroup(sockets, [...makeBooster(-1), ...makeBooster(1)]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        { kind: 'line', x1: -11.5, y1: -0.6, x2: -9.5, y2: 8.4, stroke: ink, strokeWidth: 3.6 },
        { kind: 'line', x1: -11.5, y1: -0.6, x2: -9.5, y2: 8.4, stroke: '#7B838C', strokeWidth: 1.8 },
        { kind: 'line', x1: 11.5, y1: -0.6, x2: 9.5, y2: 8.4, stroke: ink, strokeWidth: 3.6 },
        { kind: 'line', x1: 11.5, y1: -0.6, x2: 9.5, y2: 8.4, stroke: '#7B838C', strokeWidth: 1.8 },
        { kind: 'line', x1: -10.2, y1: 5.8, x2: 10.2, y2: 5.8, stroke: ink, strokeWidth: 2.6 },
        { kind: 'rect', x: -2.2, y: 4.0, width: 4.4, height: 3.6, rx: 0.9, fill: colors.secondary, stroke: ink, strokeWidth: 1.4 },
      ]);
    },
  },

  /* 4. ANGEL WINGS --------------------------------------------------------- */
  {
    id: 'angel_wings',
    name: 'Angel Wings',
    slot: 'cape',
    tagline: 'Plush ivory feathers lifting pure-hearted mochis.',
    category: 'Celestial',
    icon: 'lorc/angel-wings',
    free: true,
    physics: 'floating',
    previewEmotion: 'grace_relief',
    defaultColors: {
      primary: '#FBF5E8', // Warm ivory celestial feathers
      secondary: '#DFD4C2', // Soft cel-shadow feathers
      accent: '#E9C358', // Vintage gold upper wing rim
      stroke: INK,
    },
    swatches: [
      {
        id: 'ivory_seraph',
        name: 'Ivory Seraph',
        colors: { primary: '#FBF5E8', secondary: '#DFD4C2', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'honey_seraph',
        name: 'Honey Gold',
        colors: { primary: '#F6E4A8', secondary: '#DFB654', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'raven_midnight',
        name: 'Charcoal Raven',
        colors: { primary: '#494E5A', secondary: '#2E323B', accent: '#8BBCD2', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Symmetric LEFT scalloped angel wing (flared wide to ±45 for plump Phase 3 mochis!)
        {
          kind: 'path',
          d: 'M -16 2 C -23 -9, -35 -16, -45 -10 C -46.5 -7, -42 -4, -39 -3.6 C -44 -2, -44.5 2, -40 3.6 C -42.5 6, -41.5 9.8, -36.5 10.0 C -37.5 13.5, -34 16.5, -28.5 15.0 C -23 13.5, -19 10.5, -16 9 Z',
          gradient: makeTone(colors.primary, 0.1, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        // Symmetric RIGHT scalloped angel wing
        {
          kind: 'path',
          d: 'M 16 2 C 23 -9, 35 -16, 45 -10 C 46.5 -7, 42 -4, 39 -3.6 C 44 -2, 44.5 2, 40 3.6 C 42.5 6, 41.5 9.8, 36.5 10.0 C 37.5 13.5, 34 16.5, 28.5 15.0 C 23 13.5, 19 10.5, 16 9 Z',
          gradient: makeTone(colors.primary, 0.1, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        // Delicate feather rib creases on both wings
        {
          kind: 'path',
          d: 'M -23 1 C -29 -5, -36 -8, -40 -5 M -23 5 C -29 2, -35 1, -38 3 M 23 1 C 29 -5, 36 -8, 40 -5 M 23 5 C 29 2, 35 1, 38 3',
          fill: 'none',
          stroke: darken(colors.primary, 0.24),
          strokeWidth: SW_INNER,
          skipInSilhouette: true,
        },
        { kind: 'path', d: 'M -21 -0.5 C -26 -7.5, -34 -12, -41 -9.5', fill: 'none', stroke: colors.accent, strokeWidth: 2.0, opacity: 0.85, skipInSilhouette: true },
        { kind: 'path', d: 'M 21 -0.5 C 26 -7.5, 34 -12, 41 -9.5', fill: 'none', stroke: colors.accent, strokeWidth: 2.0, opacity: 0.85, skipInSilhouette: true },
        { kind: 'sparkle', cx: -44, cy: -14, r: 2.5, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        { kind: 'sparkle', cx: 44, cy: -14, r: 2.5, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
      ]);
    },
  },

  /* 5. STAR BACKPACK ------------------------------------------------------- */
  {
    id: 'star_backpack',
    name: 'Star Backpack',
    slot: 'cape',
    tagline: 'Cozy hiker rucksack packed with snacks & lucky clovers.',
    category: 'Adventure',
    icon: 'lorc/swap-bag',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#5D80A6', // Vintage denim-blue canvas rucksack
      secondary: '#D98648', // Warm rust-ochre rolled bedroll & pockets
      accent: '#EFC959', // Stitched gold star charm
      stroke: INK,
    },
    swatches: [
      {
        id: 'camp_denim',
        name: 'Campfire Denim',
        colors: { primary: '#5D80A6', secondary: '#D98648', accent: '#EFC959', stroke: INK },
      },
      {
        id: 'berry_scout',
        name: 'Berry Scout',
        colors: { primary: '#C46C7B', secondary: '#F4ECDE', accent: '#EED078', stroke: INK },
      },
      {
        id: 'meadow_pack',
        name: 'Forest Hiker',
        colors: { primary: '#56785E', secondary: '#A87343', accent: '#EFC959', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Wide canvas rolled sleeping bag peeking cleanly behind wide Phase 3 shoulders!
        {
          kind: 'rect',
          x: -35.5,
          y: -4.5,
          width: 71.0,
          height: 8.2,
          rx: 4.0,
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 2.2,
        },
        // Plump adventurer rucksack peeking past wide 54–62u waist edges + side pouches!
        {
          kind: 'rect',
          x: -33.5,
          y: 1.5,
          width: 67.0,
          height: 22.5,
          rx: 7.5,
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Cute left & right side pocket pouches
        { kind: 'rect', x: -37.5, y: 11.5, width: 7.0, height: 10.2, rx: 2.8, gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: 2.0 },
        { kind: 'rect', x: 30.5, y: 11.5, width: 7.0, height: 10.2, rx: 2.8, gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: 2.0 },
        // Dangling star charm tag peeking on left pocket!
        { kind: 'star', cx: -35.8, cy: 16.5, outer: 3.5, inner: 1.55, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.3 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        // Cozy symmetric backpack shoulder straps hugging front-left & front-right shoulders
        { kind: 'path', d: 'M -13.5 -0.8 C -15.2 4.2, -14.2 8.2, -10.5 10.2', fill: 'none', stroke: ink, strokeWidth: 4.4 },
        { kind: 'path', d: 'M -13.5 -0.8 C -15.2 4.2, -14.2 8.2, -10.5 10.2', fill: 'none', stroke: colors.secondary, strokeWidth: 2.3 },
        { kind: 'path', d: 'M 13.5 -0.8 C 15.2 4.2, 14.2 8.2, 10.5 10.2', fill: 'none', stroke: ink, strokeWidth: 4.4 },
        { kind: 'path', d: 'M 13.5 -0.8 C 15.2 4.2, 14.2 8.2, 10.5 10.2', fill: 'none', stroke: colors.secondary, strokeWidth: 2.3 },
      ]);
    },
  },

  /* 6. COZY SCARF TAILS ---------------------------------------------------- */
  {
    id: 'cozy_scarf_tails',
    name: 'Cozy Scarf Tails',
    slot: 'cape',
    tagline: 'Fluttering striped wool tails catching autumn breezes.',
    category: 'Cozy & Bright',
    icon: 'lorc/feather',
    free: true,
    physics: 'flowing',
    previewEmotion: 'pet_blush',
    defaultColors: {
      primary: '#B34C3E', // Cranberry autumn wool
      secondary: '#E9C358', // Honey knit stripes
      accent: '#F6EEE0', // Cream fringe tassels
      stroke: INK,
    },
    swatches: [
      {
        id: 'cranberry_gold',
        name: 'Cranberry & Gold',
        colors: { primary: '#B34C3E', secondary: '#E9C358', accent: '#F6EEE0', stroke: INK },
      },
      {
        id: 'winter_pine',
        name: 'Winter Pine',
        colors: { primary: '#4D786B', secondary: '#F6EEE0', accent: '#DF904F', stroke: INK },
      },
      {
        id: 'lavender_knit',
        name: 'Lavender Wool',
        colors: { primary: '#7B6494', secondary: '#F2DCE4', accent: '#F8F2E6', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Fluttering knit tail sweeping playfully off the LEFT shoulder (clears wide 54–62u bodies!)
        {
          kind: 'path',
          d: 'M -16 0 C -27 -1, -37 2, -43 9 L -39 15 C -32 10, -24 8, -15 6 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        { kind: 'line', x1: -27, y1: 1.0, x2: -25, y2: 7.4, stroke: colors.secondary, strokeWidth: 2.6 },
        { kind: 'line', x1: -35, y1: 3.4, x2: -33, y2: 10.2, stroke: colors.secondary, strokeWidth: 2.6 },
        { kind: 'line', x1: -42.2, y1: 10.2, x2: -45.2, y2: 12.2, stroke: colors.accent, strokeWidth: 2.1 },
        { kind: 'line', x1: -40.6, y1: 13.4, x2: -43.8, y2: 15.8, stroke: colors.accent, strokeWidth: 2.1 },
        // Secondary shorter fluttering tail peeking off the RIGHT shoulder!
        {
          kind: 'path',
          d: 'M 16 2 C 26 2, 34 6, 40 13 L 35 18 C 28 13, 21 10, 15 8 Z',
          fill: darken(colors.primary, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        { kind: 'line', x1: 27, y1: 4.4, x2: 25, y2: 10.4, stroke: colors.secondary, strokeWidth: 2.4 },
        { kind: 'line', x1: 39.0, y1: 14.2, x2: 42.2, y2: 16.5, stroke: colors.accent, strokeWidth: 2.1 },
        { kind: 'line', x1: 36.6, y1: 16.8, x2: 39.4, y2: 19.4, stroke: colors.accent, strokeWidth: 2.1 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        castShadow('M -15.4 2.4 C -9.2 8.2, 9.2 8.2, 15.4 2.4 C 9.0 6.4, -9.0 6.4, -15.4 2.4 Z', 0.2),
        {
          kind: 'path',
          d: 'M -16.5 -1.8 C -17.5 3.6, -9.5 6.4, 0 6.4 C 9.5 6.4, 17.5 3.6, 16.5 -1.8 Q 0 2.4 -16.5 -1.8 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: 2.2,
        },
        { kind: 'line', x1: -7.5, y1: 0.4, x2: -8.2, y2: 5.4, stroke: colors.secondary, strokeWidth: 2.3 },
        { kind: 'line', x1: 7.5, y1: 0.4, x2: 8.2, y2: 5.4, stroke: colors.secondary, strokeWidth: 2.3 },
      ]);
    },
  },

  /* 7. LILY PAD CLOAK (1-3 Clover Frog Inspired Cape) ---------------------- */
  {
    id: 'lily_pad_cloak',
    name: 'Lily Pad Cloak',
    slot: 'cape',
    tagline: 'Broad pond-leaf mantle clasped with a blooming pink water lily.',
    category: 'Critter Inspired',
    icon: 'lorc/vine-leaf',
    free: true,
    physics: 'flowing',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#5E9462', // Lush pond lily-pad green
      secondary: '#3E6B45', // Deep leaf vein & under-shade
      accent: '#E397A8', // Soft pink water-lily blossom clasp
      stroke: INK,
    },
    swatches: [
      {
        id: 'pond_lily',
        name: 'Pond Lily',
        colors: { primary: '#5E9462', secondary: '#3E6B45', accent: '#E397A8', stroke: INK },
      },
      {
        id: 'autumn_lotus',
        name: 'Autumn Lotus',
        colors: { primary: '#C47C46', secondary: '#8A5026', accent: '#F5E4A4', stroke: INK },
      },
      {
        id: 'twilight_reed',
        name: 'Twilight Reed',
        colors: { primary: '#4D7E87', secondary: '#31575F', accent: '#EBB6B8', stroke: INK },
      },
      {
        id: 'blossom_pad',
        name: 'Lotus Mist',
        colors: { primary: '#8F708E', secondary: '#614761', accent: '#F4DF95', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Broad rounded storybook water-lily leaf cloak (`x=-42..+42, y=-3..27.5`) with signature V-notch on lower-right rim!
        {
          kind: 'path',
          d: 'M -18.0 -2.4 C -32.0 0.4, -42.5 9.6, -42.0 19.6 C -41.4 26.8, -31.2 29.2, -17.5 27.6 C -6.4 26.4, 6.4 26.4, 17.5 27.6 C 24.4 28.4, 30.8 27.6, 34.4 25.0 L 29.0 17.6 L 39.2 19.8 C 43.2 12.2, 34.2 1.0, 18.0 -2.4 Q 0 1.0 -18.0 -2.4 Z',
          gradient: makeTone(colors.primary, 0.22, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Radiating botanical leaf ribs fanning outward into both exposed flanks
        {
          kind: 'path',
          d: 'M -20.0 7.6 Q -30.0 10.6 -38.8 16.4 M -18.4 14.0 Q -26.4 18.8 -32.2 24.4 M 20.0 7.6 Q 29.5 10.4 37.6 15.2 M 18.4 14.2 Q 24.2 18.6 28.6 24.0',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: SW_INNER,
          lineCap: 'round',
          opacity: 0.78,
          skipInSilhouette: true,
        },
        // Glistening morning water dewdrop perched visibly on the left leaf wing
        {
          kind: 'circle',
          cx: -33.2,
          cy: 17.6,
          r: 2.3,
          radialGradient: makePlushOrb('#C8EDF2', 0.48, 0.14),
          stroke: ink,
          strokeWidth: 1.1,
          skipInSilhouette: true,
        },
        { kind: 'rim', d: 'M -24.5 1.8 C -33.2 5.4, -38.6 11.2, -39.4 17.4', strokeWidth: 1.8, opacity: 0.48 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        {
          kind: 'path',
          d: 'M -14.8 -1.2 C -8.0 2.4, 8.0 2.4, 14.8 -1.2 L 14.0 1.2 C 7.6 4.4, -7.6 4.4, -14.0 1.2 Z',
          gradient: makeTone(colors.primary, 0.16, 0.2),
          stroke: ink,
          strokeWidth: 1.6,
        },
        // Blooming 3-petal pink water-lily bud clasp centered under chin!
        { kind: 'ellipse', cx: -2.4, cy: 2.2, rx: 2.4, ry: 1.6, transform: 'rotate(-26 -2.4 2.2)', fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
        { kind: 'ellipse', cx: 2.4, cy: 2.2, rx: 2.4, ry: 1.6, transform: 'rotate(26 2.4 2.2)', fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
        { kind: 'ellipse', cx: 0, cy: 1.8, rx: 1.8, ry: 2.4, gradient: makeTone(colors.accent, 0.24, 0.14), stroke: ink, strokeWidth: 1.2 },
      ]);
    },
  },

  /* 8. CLOVER FROG PACK (1-3 Clover Frog Inspired Backpack) ---------------- */
  {
    id: 'pond_frog_pack',
    name: 'Clover Frog Pack',
    slot: 'cape',
    tagline: 'Chubby plush frog satchel whose big eyes peek over your shoulders.',
    category: 'Critter Inspired',
    icon: 'lorc/frog',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#6D9E60', // Cheerful Clover Frog moss green
      secondary: '#F5EBD6', // Warm cream frog belly pocket & eyes
      accent: '#E5949A', // Rosy frog cheek dots
      stroke: INK,
    },
    swatches: [
      {
        id: 'clover_frog',
        name: 'Clover Frog',
        colors: { primary: '#6D9E60', secondary: '#F5EBD6', accent: '#E5949A', stroke: INK },
      },
      {
        id: 'sunny_dart',
        name: 'Sunny Dart',
        colors: { primary: '#E5B24C', secondary: '#FFF6E4', accent: '#C96352', stroke: INK },
      },
      {
        id: 'berry_tadpole',
        name: 'Berry Frog',
        colors: { primary: '#C67482', secondary: '#FDF3EC', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'pond_denim',
        name: 'Pond Slate',
        colors: { primary: '#5A82A0', secondary: '#F4EFE4', accent: '#8CC4A8', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Wide chubby frog-backpack silhouette framing BOTH sides (`x=-38..+38`) with adorable bulging froggy eyes peeking over the shoulders!
        {
          kind: 'circle',
          cx: -25.0,
          cy: -5.8,
          r: 7.4,
          gradient: makeTone(colors.primary, 0.24, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'circle',
          cx: 25.0,
          cy: -5.8,
          r: 7.4,
          gradient: makeTone(colors.primary, 0.24, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        // Plump froggy backpack body peeking cleanly on both left & right sides
        {
          kind: 'path',
          d: 'M -34.0 0.6 C -39.5 6.8, -39.2 18.8, -32.2 23.8 C -23.0 27.6, 23.0 27.6, 32.2 23.8 C 39.2 18.8, 39.5 6.8, 34.0 0.6 C 24.0 -3.2, -24.0 -3.2, -34.0 0.6 Z',
          gradient: makeTone(colors.primary, 0.2, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Expressive glossy frog eyes peeking above both shoulders!
        { kind: 'circle', cx: -25.4, cy: -6.2, r: 4.3, fill: colors.secondary, stroke: ink, strokeWidth: 1.6 },
        { kind: 'circle', cx: 25.4, cy: -6.2, r: 4.3, fill: colors.secondary, stroke: ink, strokeWidth: 1.6 },
        { kind: 'circle', cx: -25.0, cy: -6.0, r: 2.0, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 25.0, cy: -6.0, r: 2.0, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: -25.8, cy: -6.9, r: 0.85, fill: MOCHI_HIGHLIGHT, skipInSilhouette: true },
        { kind: 'circle', cx: 24.2, cy: -6.9, r: 0.85, fill: MOCHI_HIGHLIGHT, skipInSilhouette: true },
        // Rosy blush cheek pockets peeking out on each side flank
        { kind: 'ellipse', cx: -32.6, cy: 13.8, rx: 3.4, ry: 2.4, fill: colors.accent, stroke: ink, strokeWidth: 1.3, skipInSilhouette: true },
        { kind: 'ellipse', cx: 32.6, cy: 13.8, rx: 3.4, ry: 2.4, fill: colors.accent, stroke: ink, strokeWidth: 1.3, skipInSilhouette: true },
        // Cream stitch seam across lower satchel curve
        { kind: 'path', d: 'M -34.0 18.6 C -26.0 22.8, 26.0 22.8, 34.0 18.6', fill: 'none', stroke: colors.secondary, strokeWidth: 1.6, dashArray: '2.2 2.0', opacity: 0.82, skipInSilhouette: true },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        // Crisp green canvas backpack shoulder straps with warm cream buckle clips
        { kind: 'path', d: 'M -13.6 -1.6 C -11.4 2.4, -10.4 6.2, -10.0 9.6', fill: 'none', stroke: ink, strokeWidth: 4.4, lineCap: 'round' },
        { kind: 'path', d: 'M -13.6 -1.6 C -11.4 2.4, -10.4 6.2, -10.0 9.6', fill: 'none', stroke: colors.primary, strokeWidth: 2.2, lineCap: 'round' },
        { kind: 'path', d: 'M 13.6 -1.6 C 11.4 2.4, 10.4 6.2, 10.0 9.6', fill: 'none', stroke: ink, strokeWidth: 4.4, lineCap: 'round' },
        { kind: 'path', d: 'M 13.6 -1.6 C 11.4 2.4, 10.4 6.2, 10.0 9.6', fill: 'none', stroke: colors.primary, strokeWidth: 2.2, lineCap: 'round' },
        { kind: 'rect', x: -11.6, y: 3.2, width: 3.0, height: 2.4, rx: 0.7, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
        { kind: 'rect', x: 8.6, y: 3.2, width: 3.0, height: 2.4, rx: 0.7, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
      ]);
    },
  },
  ...ALIEN_CAPES,
];

export const CAPES_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  CAPES.map((item) => [item.id, item])
);
