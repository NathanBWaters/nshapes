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
        // Soft, gravity-draped storybook hero cloak (raised hem `y=22..24.8` clears ground shadow even on deepest landing squashes!):
        // - Lush left drape drops smoothly downward obeying gravity (`x=-13..-29.5, y=5.5..24.8`) with gold trim & lining folds!
        // - Right side tucks cleanly BEHIND the right torso (`x <= +19.5`) -> ZERO cramped waist lobe between tail & `#1` foam finger cuff!
        {
          kind: 'path',
          d: 'M -13.5 5.2 C -19.2 9.4, -26.0 15.2, -29.6 22.4 C -28.4 24.8, -23.2 25.6, -16.2 24.2 C -8.4 22.6, 2.0 23.4, 12.6 21.8 C 17.8 20.8, 19.8 18.0, 19.4 13.6 C 19.0 9.6, 16.6 6.4, 13.5 5.2 Z',
          gradient: makeTone(colors.primary, 0.24, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Deep crimson inner lining curl along the softly scalloped gravity-draped bottom hem
        {
          kind: 'path',
          d: 'M -28.6 21.8 C -25.0 24.0, -19.0 22.8, -12.0 23.2 C -4.0 23.4, 6.0 22.4, 16.8 20.4 L 16.2 21.6 C 6.4 23.8, -4.8 24.8, -13.8 24.6 C -21.8 24.4, -27.4 25.4, -29.2 23.0 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: SW_INNER,
        },
        // Gleaming antique-gold cloak trim sweeping along the lush hanging crimson hem!
        {
          kind: 'path',
          d: 'M -27.4 20.4 C -23.4 22.2, -17.4 21.0, -10.2 21.2',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 2.0,
        },
        // Soft vertical gravity-drape cloth pleats descending down the hanging left cloak
        {
          kind: 'path',
          d: 'M -18.2 10.6 C -21.2 14.2, -23.6 17.2, -25.0 19.8 M -14.2 13.4 C -16.6 16.4, -18.2 18.8, -19.0 20.6',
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
      // Ultra-sleek minimal collar ribbon & tiny gold button tucked cleanly high under chin (ZERO chest clutter with neckerchief/vest!)
      return neckClaspGroup(sockets, [
        { kind: 'path', d: 'M -8.6 -0.2 Q 0 1.6 8.6 -0.2', fill: 'none', stroke: ink, strokeWidth: 1.3 },
        { kind: 'circle', cx: 0, cy: 0.9, r: 1.25, radialGradient: makePlushOrb(colors.accent, 0.36, 0.22), stroke: ink, strokeWidth: 1.0 },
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
    tagline: 'Twin retro tin thrusters for supersonic Set streaks.',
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
];

export const CAPES_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  CAPES.map((item) => [item.id, item])
);
