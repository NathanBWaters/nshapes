import { COLORS } from '@/utils/colors';
import { computeCapeFit, computeOutfitFit } from '../mannequin';
import {
  CharacterSockets,
  CosmeticItemDef,
  RigShapeSpec,
  RigToneGradient,
} from '../types';

/* -------------------------------------------------------------------------- */
/* Storybook 2-Tone Color Shading Helpers                                     */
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

function makeTone(base: string, lift = 0.28, shade = 0.28): RigToneGradient {
  return {
    lit: mixHex(base, [255, 253, 245], lift),
    base,
    shadow: mixHex(base, [30, 41, 59], shade),
  };
}

const INK = COLORS.slateCharcoal;
const SW = 2.3;

function capeGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeCapeFit(sockets.back, sockets.torso);
  return [{ kind: 'group', transform: fit.transform, children }];
}

function neckClaspGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  return [{ kind: 'group', transform: fit.neckTransform, children }];
}

/* -------------------------------------------------------------------------- */
/* 6 Free Capes & Back Bling (Local (0,0) = sockets.back, sweeps left x < 0)  */
/* -------------------------------------------------------------------------- */

export const CAPES: readonly CosmeticItemDef[] = [
  /* 1. HERO CAPE ----------------------------------------------------------- */
  {
    id: 'hero_cape',
    name: 'Hero Cape',
    slot: 'cape',
    tagline: 'Billows dramatically even indoors.',
    category: 'Heroic',
    icon: 'lorc/comet-spark',
    free: true,
    physics: 'flowing',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#DC2626', // Heroic storybook crimson
      secondary: '#991B1B', // Deep cape inner lining
      accent: COLORS.actionYellow, // Golden hero clasp & trim
      stroke: INK,
    },
    swatches: [
      {
        id: 'crimson_hero',
        name: 'Crimson Hero',
        colors: { primary: '#DC2626', secondary: '#991B1B', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'royal_violet',
        name: 'Royal Sovereign',
        colors: { primary: '#7C3AED', secondary: '#4C1D95', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'teal_vanguard',
        name: 'Tabletop Vanguard',
        colors: { primary: '#0F766E', secondary: '#134E4A', accent: '#FF9538', stroke: INK },
      },
      {
        id: 'midnight_shadow',
        name: 'Night Stalker',
        colors: { primary: '#1E293B', secondary: '#0F172A', accent: '#38BDF8', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Inner dark lining fold peeking at lower edge
        {
          kind: 'path',
          d: 'M -2 4 C -10 12, -20 18, -28 21 C -22 26, -8 26, 2 22 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: SW,
        },
        // Sweeping wind-swept outer hero cape body
        {
          kind: 'path',
          d: 'M 4 -2 C -6 -1, -18 5, -28 16 C -29.5 18.5, -27 22, -22 22 C -14 22, -5 23, 3 19 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Gold bottom trim ribbon along trailing edge
        {
          kind: 'path',
          d: 'M -26.5 19.5 C -19 20.5, -9 20.8, 2 17.5',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 2.2,
        },
        // Dynamic fold crease line
        {
          kind: 'path',
          d: 'M -4 3 C -11 8, -17 13, -22 17',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.7,
          opacity: 0.7,
          skipInSilhouette: true,
        },
        { kind: 'rim', d: 'M -2 0.5 C -9 2.5, -17 6.5, -23 12', strokeWidth: 2.2, opacity: 0.55 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        // Cape tie ribbon hugging front collar
        {
          kind: 'path',
          d: 'M -9.5 -0.2 Q 0 4.2 9.5 -0.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.0,
        },
        {
          kind: 'path',
          d: 'M -9.5 -0.2 Q 0 4.2 9.5 -0.2',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.2,
        },
        // Gleaming golden hero medallion clasp
        {
          kind: 'circle',
          cx: 1.0,
          cy: 2.4,
          r: 2.8,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.6,
        },
        {
          kind: 'circle',
          cx: 0.5,
          cy: 1.9,
          r: 0.8,
          fill: '#FFFDF5',
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 2. FAIRY WINGS --------------------------------------------------------- */
  {
    id: 'fairy_wings',
    name: 'Fairy Wings',
    slot: 'cape',
    tagline: 'Iridescent flutter powered by pure whimsy.',
    category: 'Fantasy',
    icon: 'delapouite/sparkles',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#67E8F9', // Luminous fairy aqua
      secondary: '#F472B6', // Rosy stained-glass accent
      accent: '#FEF08A', // Pixie dust sparkles
      stroke: INK,
    },
    swatches: [
      {
        id: 'pixie_aqua',
        name: 'Pixie Aqua',
        colors: { primary: '#67E8F9', secondary: '#F472B6', accent: '#FEF08A', stroke: INK },
      },
      {
        id: 'monarch_gold',
        name: 'Monarch Sunbeam',
        colors: { primary: '#FBBF24', secondary: '#FF7169', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'orchid_mist',
        name: 'Orchid Mist',
        colors: { primary: '#C084FC', secondary: '#38BDF8', accent: '#FEF08A', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Far/secondary translucent rear wing peeking slightly higher
        {
          kind: 'path',
          d: 'M 2 -1 C -3 -16, -15 -22, -21 -14 C -24 -9, -15 -2, -2 2 Z',
          fill: colors.secondary,
          opacity: 0.72,
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Primary soaring upper butterfly/fairy wing sweeping up-left!
        {
          kind: 'path',
          d: 'M 2 2 C -4 -10, -20 -18, -27 -8 C -31 -1, -21 6, -2 6 Z',
          gradient: makeTone(colors.primary, 0.35, 0.14),
          opacity: 0.9,
          stroke: ink,
          strokeWidth: SW,
        },
        // Lower teardrop fairy wing sweeping down-left!
        {
          kind: 'path',
          d: 'M 1 6 C -8 6, -21 10, -19 18 C -17 24, -6 21, 1 11 Z',
          gradient: makeTone(colors.secondary, 0.32, 0.16),
          opacity: 0.9,
          stroke: ink,
          strokeWidth: SW,
        },
        // Delicate wing filigree veins & iridescent wing spots
        {
          kind: 'path',
          d: 'M -2 3 Q -13 -6 -22 -6 M -3 4 Q -13 1 -19 3 M -3 8 Q -12 13 -15 16',
          fill: 'none',
          stroke: '#FFFDF5',
          strokeWidth: 1.5,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        { kind: 'circle', cx: -21, cy: -6.5, r: 2.3, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        { kind: 'circle', cx: -14.2, cy: 15.6, r: 1.9, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        // Floating pixie sparkles!
        { kind: 'sparkle', cx: -27, cy: -15, r: 2.8, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        { kind: 'sparkle', cx: -24, cy: 14, r: 2.1, fill: '#FFFDF5', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
      ]);
    },
  },

  /* 3. JET PACK ------------------------------------------------------------ */
  {
    id: 'jet_pack',
    name: 'Jet Pack',
    slot: 'cape',
    tagline: 'Twin turbo thrusters for supersonic streaks.',
    category: 'Sci-Fi',
    icon: 'lorc/fireball',
    free: true,
    physics: 'rigid',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#CBD5E1', // Brushed rocket steel
      secondary: '#DC2626', // Retro crimson nose cone & fins
      accent: COLORS.actionYellow, // Superheated rocket exhaust
      stroke: INK,
    },
    swatches: [
      {
        id: 'retro_rocket',
        name: 'Retro Rocket',
        colors: { primary: '#CBD5E1', secondary: '#DC2626', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'star_ranger',
        name: 'Star Ranger',
        colors: { primary: '#F8FAFC', secondary: '#0F766E', accent: '#38BDF8', stroke: INK },
      },
      {
        id: 'gold_turbo',
        name: 'Golden Turbo',
        colors: { primary: '#FBBF24', secondary: '#4C1D95', accent: '#FF9538', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Far rocket thruster cylinder (slightly offset for 3D depth)
        {
          kind: 'rect',
          x: -18.5,
          y: -4.5,
          width: 8.5,
          height: 17.5,
          rx: 4.0,
          fill: mixHex(colors.primary, [30, 41, 59], 0.25),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Far flame exhaust plume
        {
          kind: 'path',
          d: 'M -17 14 C -18 19, -15 23, -14.5 25 C -12.5 22, -10.5 18, -11.5 14 Z',
          fill: COLORS.impactOrange,
          stroke: ink,
          strokeWidth: 1.6,
        },
        // Swept crimson side stabilizer fin
        {
          kind: 'polygon',
          points: '-14,4 -23,12 -14,13',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Main near rocket booster cylinder
        {
          kind: 'rect',
          x: -13.0,
          y: -5.5,
          width: 10.2,
          height: 19.5,
          rx: 4.8,
          gradient: makeTone(colors.primary, 0.34, 0.26),
          stroke: ink,
          strokeWidth: SW,
        },
        // Retro crimson rocket nose dome
        {
          kind: 'path',
          d: 'M -13.0 -1.2 C -13.0 -7.2, -2.8 -7.2, -2.8 -1.2 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Center metallic band + pressure dial gauge
        { kind: 'rect', x: -13.0, y: 3.6, width: 10.2, height: 3.4, fill: colors.secondary, stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: -7.9, cy: 5.3, r: 2.0, fill: '#FFFDF7', stroke: ink, strokeWidth: 1.3 },
        // Tapered exhaust nozzle cone
        {
          kind: 'polygon',
          points: '-11.5,14.0 -4.3,14.0 -3.2,17.2 -12.6,17.2',
          fill: '#475569',
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Roaring stylized cartoon rocket flame (outer orange + hot yellow core!)
        {
          kind: 'path',
          d: 'M -11.4 17.2 C -13.2 21.5, -10.0 25.5, -7.8 27.6 C -5.6 25.2, -2.6 21.5, -4.4 17.2 Z',
          fill: COLORS.impactOrange,
          stroke: ink,
          strokeWidth: 1.7,
        },
        {
          kind: 'path',
          d: 'M -9.8 17.4 C -10.5 20.4, -8.8 23.0, -7.8 24.4 C -6.8 22.8, -5.2 20.4, -6.0 17.4 Z',
          fill: colors.accent,
          skipInSilhouette: true,
        },
        { kind: 'rim', d: 'M -10.5 -0.2 L -10.5 11.2', strokeWidth: 1.9, opacity: 0.7 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        // Twin grey flight harness straps + chest buckle
        { kind: 'line', x1: -8.2, y1: -0.2, x2: -6.2, y2: 7.5, stroke: ink, strokeWidth: 3.4 },
        { kind: 'line', x1: -8.2, y1: -0.2, x2: -6.2, y2: 7.5, stroke: '#64748B', strokeWidth: 1.7 },
        { kind: 'line', x1: 8.2, y1: -0.2, x2: 6.4, y2: 7.5, stroke: ink, strokeWidth: 3.4 },
        { kind: 'line', x1: 8.2, y1: -0.2, x2: 6.4, y2: 7.5, stroke: '#64748B', strokeWidth: 1.7 },
        { kind: 'line', x1: -6.8, y1: 5.2, x2: 6.8, y2: 5.2, stroke: ink, strokeWidth: 2.6 },
        { kind: 'rect', x: -2.0, y: 3.4, width: 4.0, height: 3.6, rx: 0.8, fill: colors.secondary, stroke: ink, strokeWidth: 1.3 },
      ]);
    },
  },

  /* 4. ANGEL WINGS --------------------------------------------------------- */
  {
    id: 'angel_wings',
    name: 'Angel Wings',
    slot: 'cape',
    tagline: 'Graceful feathered lift for pure-hearted heroes.',
    category: 'Celestial',
    icon: 'lorc/angel-wings',
    free: true,
    physics: 'floating',
    previewEmotion: 'grace_relief',
    defaultColors: {
      primary: '#FFFDF7', // Warm ivory celestial feathers
      secondary: '#E2E8F0', // Cool feather depth shadow
      accent: '#FFDE00', // Sunlit golden wing crest
      stroke: INK,
    },
    swatches: [
      {
        id: 'ivory_seraph',
        name: 'Ivory Seraph',
        colors: { primary: '#FFFDF7', secondary: '#E2E8F0', accent: '#FFDE00', stroke: INK },
      },
      {
        id: 'valkyrie_gold',
        name: 'Sunlit Gold',
        colors: { primary: '#FEF08A', secondary: '#F59E0B', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'raven_midnight',
        name: 'Midnight Raven',
        colors: { primary: '#334155', secondary: '#1E293B', accent: '#38BDF8', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Far/peeking right-background wing arch behind shoulder
        {
          kind: 'path',
          d: 'M 2 -2 C -2 -14, -12 -21, -18 -17 C -21 -14, -15 -7, -2 2 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Sweeping primary scalloped celestial angel wing!
        {
          kind: 'path',
          d: 'M 3 1 C -3 -11, -16 -19, -27 -13 C -28.5 -10, -24 -6.5, -21 -6.2 C -26 -4.5, -27 -0.5, -22 1.2 C -24.5 3.5, -23.5 7.5, -18.5 7.6 C -19.5 11.2, -16 14.5, -11 13.0 C -6 11.5, -1 8.5, 3 7 Z',
          gradient: makeTone(colors.primary, 0.14, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Inner sculpted secondary feather scallops
        {
          kind: 'path',
          d: 'M -4 0 C -10 -7, -18 -10, -22 -7 M -4 3.5 C -10 0.5, -17 -0.5, -20 1.2 M -4 6.8 C -10 6.2, -14 6.8, -16.5 8.0',
          fill: 'none',
          stroke: mixHex(colors.primary, [30, 41, 59], 0.28),
          strokeWidth: 1.6,
          skipInSilhouette: true,
        },
        // Golden celestial crest accent along top wing arch
        {
          kind: 'path',
          d: 'M -1 -1 C -6 -9, -15 -14.5, -23 -12',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 2.2,
          opacity: 0.9,
          skipInSilhouette: true,
        },
        { kind: 'sparkle', cx: -27.5, cy: -16.5, r: 2.5, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
      ]);
    },
  },

  /* 5. STAR BACKPACK ------------------------------------------------------- */
  {
    id: 'star_backpack',
    name: 'Star Backpack',
    slot: 'cape',
    tagline: 'Packed with snacks, spare clovers, and luck.',
    category: 'Adventure',
    icon: 'lorc/swap-bag',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#3B82F6', // Adventurer cobalt canvas
      secondary: '#FF9538', // Campfire orange pocket & flap trim
      accent: COLORS.actionYellow, // Golden star emblem patch
      stroke: INK,
    },
    swatches: [
      {
        id: 'camp_cobalt',
        name: 'Campfire Explorer',
        colors: { primary: '#3B82F6', secondary: '#FF9538', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'berry_scout',
        name: 'Berry Scout',
        colors: { primary: '#EC4899', secondary: '#FFFDF7', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'meadow_pack',
        name: 'Forest Hiker',
        colors: { primary: '#0F766E', secondary: '#B45309', accent: '#FFDE00', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Rolled camping bedroll strapped across top of backpack
        {
          kind: 'rect',
          x: -17.5,
          y: -8.5,
          width: 14.0,
          height: 5.5,
          rx: 2.6,
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Main plump storybook rucksack body
        {
          kind: 'rect',
          x: -18.5,
          y: -3.8,
          width: 16.5,
          height: 20.5,
          rx: 5.5,
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Outer zippered front pouch on backpack
        {
          kind: 'rect',
          x: -17.0,
          y: 6.2,
          width: 12.6,
          height: 8.5,
          rx: 3.0,
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Rounded top cover flap
        {
          kind: 'path',
          d: 'M -18.5 1.8 C -18.5 -4.2, -2.0 -4.2, -2.0 1.8 Q -10.2 6.8 -18.5 1.8 Z',
          gradient: makeTone(colors.primary, 0.34, 0.2),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Bold golden star emblem badge stitched onto the pack!
        {
          kind: 'star',
          cx: -10.7,
          cy: 10.4,
          outer: 4.1,
          inner: 1.9,
          tips: 5,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.4,
        },
        // Flap brass buckle clasp
        { kind: 'rect', x: -12.4, y: 2.4, width: 3.4, height: 3.2, rx: 0.7, fill: colors.accent, stroke: ink, strokeWidth: 1.3 },
        { kind: 'rim', d: 'M -16.2 -0.5 L -16.2 12.5', strokeWidth: 1.8, opacity: 0.55 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        // Cozy curved backpack shoulder strap hugging front-left shoulder
        {
          kind: 'path',
          d: 'M -9.6 -0.2 C -10.2 3.8, -9.2 7.2, -6.5 8.8',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.4,
        },
        {
          kind: 'path',
          d: 'M -9.6 -0.2 C -10.2 3.8, -9.2 7.2, -6.5 8.8',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.3,
        },
      ]);
    },
  },

  /* 6. COZY SCARF TAILS ---------------------------------------------------- */
  {
    id: 'cozy_scarf_tails',
    name: 'Cozy Scarf Tails',
    slot: 'cape',
    tagline: 'Fluttering knit stripes for crisp mountain breezes.',
    category: 'Cozy & Bright',
    icon: 'lorc/feather',
    free: true,
    physics: 'flowing',
    previewEmotion: 'pet_blush',
    defaultColors: {
      primary: '#DC2626', // Storybook cranberry knit
      secondary: COLORS.actionYellow, // Warm honey stripes
      accent: '#FFFDF7', // Cozy cream tassel fringe
      stroke: INK,
    },
    swatches: [
      {
        id: 'cranberry_gold',
        name: 'Cranberry & Gold',
        colors: { primary: '#DC2626', secondary: COLORS.actionYellow, accent: '#FFFDF7', stroke: INK },
      },
      {
        id: 'winter_teal',
        name: 'Winter Pine',
        colors: { primary: '#0F766E', secondary: '#FFFDF7', accent: '#FF9538', stroke: INK },
      },
      {
        id: 'lavender_knit',
        name: 'Lavender Frost',
        colors: { primary: '#7C3AED', secondary: '#FBCFE8', accent: '#FFFDF7', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Lower trailing scarf ribbon
        {
          kind: 'path',
          d: 'M 2 2 C -7 4, -17 11, -24 19 L -18 22 C -11 16, -4 10, 4 8 Z',
          fill: mixHex(colors.primary, [30, 41, 59], 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Upper sweeping wind-blown scarf tail!
        {
          kind: 'path',
          d: 'M 3 -1 C -7 -2, -19 1, -28 8 L -25 14 C -16 8, -6 6, 4 5 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Cheerful knit stripes across the upper tail
        { kind: 'line', x1: -10, y1: -0.2, x2: -8.5, y2: 5.5, stroke: colors.secondary, strokeWidth: 2.8 },
        { kind: 'line', x1: -18, y1: 2.2, x2: -16, y2: 8.2, stroke: colors.secondary, strokeWidth: 2.8 },
        // Playful fringe tassels at the tail ends!
        { kind: 'line', x1: -27.2, y1: 9.2, x2: -30.5, y2: 11.2, stroke: colors.accent, strokeWidth: 2.2 },
        { kind: 'line', x1: -25.8, y1: 12.2, x2: -29.2, y2: 14.6, stroke: colors.accent, strokeWidth: 2.2 },
        { kind: 'line', x1: -22.2, y1: 19.8, x2: -25.2, y2: 22.8, stroke: colors.accent, strokeWidth: 2.2 },
        { kind: 'line', x1: -19.2, y1: 21.4, x2: -21.8, y2: 24.4, stroke: colors.accent, strokeWidth: 2.2 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        // Plush looped knit scarf wrapped snugly around the neck!
        {
          kind: 'path',
          d: 'M -11.5 -1.4 C -12.5 4.2, -6.5 6.8, 0.5 6.8 C 7.5 6.8, 12.5 4.2, 11.5 -1.4 Q 0 2.6 -11.5 -1.4 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Knit accent stripes wrapping around the front scarf loop
        { kind: 'line', x1: -4.8, y1: 0.6, x2: -5.6, y2: 5.8, stroke: colors.secondary, strokeWidth: 2.4 },
        { kind: 'line', x1: 5.2, y1: 0.6, x2: 5.8, y2: 5.8, stroke: colors.secondary, strokeWidth: 2.4 },
        // Cozy tucked front knot
        {
          kind: 'ellipse',
          cx: -2.0,
          cy: 4.2,
          rx: 3.4,
          ry: 2.4,
          gradient: makeTone(colors.primary, 0.3, 0.2),
          stroke: ink,
          strokeWidth: 1.7,
        },
      ]);
    },
  },
];

export const CAPES_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  CAPES.map((item) => [item.id, item])
);
