import { CosmeticItemDef } from '../types';
import {
  castShadow,
  darken,
  HIGHLIGHT,
  INK,
  lighten,
  makeMochiSleeve,
  makePlushOrb,
  makeTone,
  NSHAPES_BLUE,
  outfitNeckGroup,
  PEAR_TORSO_PATH,
  SW,
  SW_FINE,
  SW_INNER,
  torsoGroup,
} from './shading';

/* -------------------------------------------------------------------------- */
/* 10 New Alien Invasion Outfits (Game / Alien Tech / Earth Salvage)          */
/* Canonical torso space: x in [28..72], y in [56.5..86]                      */
/* -------------------------------------------------------------------------- */

export const ALIEN_OUTFITS: readonly CosmeticItemDef[] = [
  /* 1. BLAST-POWDER BANDOLIER (1-2 Poko-Spike) ----------------------------- */
  {
    id: 'blast_powder_belt',
    name: 'Blast-Powder Bandolier',
    slot: 'outfit',
    tagline: 'Cozy quilted vest strapped with sparkling Blast Powder pouches.',
    category: 'NShapes Game',
    icon: 'lorc/powder',
    free: true,
    physics: 'rigid',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#D96B2B', // Warm quilted Blast-Powder tangerine
      secondary: '#6B4830', // Saddle-leather bandolier strap & pouches
      accent: '#F5CE58', // Sparkling powder stars & brass buckles
      stroke: INK,
    },
    swatches: [
      {
        id: 'blast_tangerine',
        name: 'Blast Tangerine',
        colors: { primary: '#D96B2B', secondary: '#6B4830', accent: '#F5CE58', stroke: INK },
      },
      {
        id: 'cinder_olive',
        name: 'Sapper Olive',
        colors: { primary: '#5F7F5E', secondary: '#5C3F2C', accent: '#F0B648', stroke: INK },
      },
      {
        id: 'berry_boom',
        name: 'Berry Spark',
        colors: { primary: '#A84B66', secondary: '#453844', accent: '#F5CE58', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          castShadow('M 33.4 83.6 Q 50 87.6 66.6 83.6 Q 50 85.8 33.4 83.6 Z', 0.18),
          // Cozy quilted demolition vest with clean carved armholes
          {
            kind: 'path',
            d: 'M 36.8 57.6 Q 50 60.4 63.2 57.6 C 64.6 60.6, 64.2 65.0, 66.0 68.4 C 69.6 73.2, 70.6 78.6, 67.6 83.4 Q 50 86.8 32.4 83.4 C 29.4 78.6, 30.4 73.2, 34.0 68.4 C 35.8 65.0, 35.4 60.6, 36.8 57.6 Z',
            gradient: makeTone(colors.primary, 0.18, 0.2),
            stroke: ink,
            strokeWidth: SW,
          },
          // Quilted horizontal baffle stitching lines
          {
            kind: 'path',
            d: 'M 35.4 66.2 Q 50 68.4 64.6 66.2 M 32.8 73.6 Q 50 76.0 67.2 73.6 M 32.4 80.0 Q 50 82.4 67.6 80.0',
            fill: 'none',
            stroke: darken(colors.primary, 0.3),
            strokeWidth: SW_FINE,
            opacity: 0.72,
            skipInSilhouette: true,
          },
          // Diagonal leather bandolier strap across chest
          {
            kind: 'path',
            d: 'M 37.0 58.6 L 42.4 59.4 L 66.2 80.4 L 61.2 83.2 Z',
            gradient: makeTone(colors.secondary, 0.16, 0.22),
            stroke: ink,
            strokeWidth: 1.9,
          },
          // Three stubby glowing Blast Powder pouches clipped onto bandolier!
          { kind: 'rect', x: 40.4, y: 62.6, width: 5.4, height: 6.4, rx: 1.5, gradient: makeTone(colors.secondary, 0.24, 0.18), stroke: ink, strokeWidth: 1.5 },
          { kind: 'rect', x: 47.4, y: 68.4, width: 5.4, height: 6.4, rx: 1.5, gradient: makeTone(colors.secondary, 0.24, 0.18), stroke: ink, strokeWidth: 1.5 },
          { kind: 'rect', x: 54.4, y: 74.2, width: 5.4, height: 6.4, rx: 1.5, gradient: makeTone(colors.secondary, 0.24, 0.18), stroke: ink, strokeWidth: 1.5 },
          // Tiny golden spark-caps peeking above each Blast Powder pouch
          { kind: 'circle', cx: 43.1, cy: 62.6, r: 1.35, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'circle', cx: 50.1, cy: 68.4, r: 1.35, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'circle', cx: 57.1, cy: 74.2, r: 1.35, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          // Sparkling golden burst patch on upper-right chest
          { kind: 'star', cx: 58.2, cy: 64.0, outer: 2.8, inner: 1.25, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.95, skipInSilhouette: true },
        ]);
      },
      neck: () => [],
    },
  },

  /* 2. RIVETED BRAIN-BOT SHELL (2-5 Hoard-Bot) ----------------------------- */
  {
    id: 'riveted_bot_chassis',
    name: 'Riveted Brain-Bot Shell',
    slot: 'outfit',
    tagline: 'Chunky retro teal tin-robot torso complete with brass dial gauge.',
    category: 'Alien Tech',
    icon: 'lorc/processor',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#86BFC2', // Retro pastel tin-robot teal
      secondary: '#CED6DE', // Brushed tin shoulder & waist plates
      accent: '#DF6E2D', // Vintage brass/orange gauge needle & lamp
      stroke: INK,
    },
    swatches: [
      {
        id: 'retro_tin_teal',
        name: 'Retro Tin Teal',
        colors: { primary: '#86BFC2', secondary: '#CED6DE', accent: '#DF6E2D', stroke: INK },
      },
      {
        id: 'atomic_coral',
        name: 'Atomic Coral',
        colors: { primary: '#D47B6A', secondary: '#E8DEC8', accent: '#4FA2A8', stroke: INK },
      },
      {
        id: 'brass_bot',
        name: 'Clockwork Brass',
        colors: { primary: '#CFA052', secondary: '#8E99A4', accent: '#C84F42', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Rounded vintage riveted tin-robot torso shell
          {
            kind: 'path',
            d: PEAR_TORSO_PATH,
            gradient: makeTone(colors.primary, 0.22, 0.2),
            stroke: ink,
            strokeWidth: SW,
          },
          // Lower brushed tin belly bumper plate
          {
            kind: 'path',
            d: 'M 31.2 76.2 Q 50 79.4 68.8 76.2 L 67.6 83.6 Q 50 87.2 32.4 83.6 Z',
            gradient: makeTone(colors.secondary, 0.2, 0.22),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Cute round brass pressure dial gauge dead-center on chest!
          {
            kind: 'circle',
            cx: 50.0,
            cy: 68.8,
            r: 6.4,
            gradient: makeTone('#DFB04C', 0.26, 0.22),
            stroke: ink,
            strokeWidth: 2.0,
          },
          {
            kind: 'circle',
            cx: 50.0,
            cy: 68.8,
            r: 4.5,
            fill: '#FAF4E4',
            stroke: ink,
            strokeWidth: 1.1,
            skipInSilhouette: true,
          },
          // Gauge tick arc & angled red-orange pressure needle
          {
            kind: 'path',
            d: 'M 46.8 68.4 A 3.2 3.2 0 0 1 53.2 68.4',
            fill: 'none',
            stroke: darken(colors.primary, 0.35),
            strokeWidth: 1.0,
            dashArray: '1.0 1.0',
            skipInSilhouette: true,
          },
          { kind: 'line', x1: 50.0, y1: 69.2, x2: 52.8, y2: 66.2, stroke: colors.accent, strokeWidth: 1.6, skipInSilhouette: true },
          { kind: 'circle', cx: 50.0, cy: 69.2, r: 1.0, fill: ink, skipInSilhouette: true },
          // Rivets studding all four torso corners
          { kind: 'circle', cx: 36.8, cy: 63.2, r: 1.1, fill: colors.secondary, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'circle', cx: 63.2, cy: 63.2, r: 1.1, fill: colors.secondary, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'circle', cx: 35.8, cy: 79.8, r: 1.1, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'circle', cx: 64.2, cy: 79.8, r: 1.1, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'rim', d: 'M 33.4 64.8 C 31.4 68.4, 31.0 72.0, 32.0 75.0', strokeWidth: 1.7, opacity: 0.52 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return outfitNeckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.6 -1.4 Q 0 4.0 15.6 -1.4 L 15.0 2.0 Q 0 6.8 -15.0 2.0 Z',
            gradient: makeTone(colors.secondary, 0.2, 0.22),
            stroke: ink,
            strokeWidth: 1.9,
          },
          { kind: 'circle', cx: -8.8, cy: 1.8, r: 0.95, fill: ink, skipInSilhouette: true },
          { kind: 'circle', cx: 0, cy: 3.0, r: 0.95, fill: ink, skipInSilhouette: true },
          { kind: 'circle', cx: 8.8, cy: 1.8, r: 0.95, fill: ink, skipInSilhouette: true },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, stripe: true, accentColor: colors.accent, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, stripe: true, accentColor: colors.accent, stroke: colors.stroke ?? INK }),
    },
  },

  /* 3. SUPERMARKET BASKET VEST (2-6 Junk-Worm) ----------------------------- */
  {
    id: 'shopping_basket_armor',
    name: 'Supermarket Basket Vest',
    slot: 'outfit',
    tagline: 'Red plastic grocery basket with arm-holes labeled Exo-Chassis.',
    category: 'Earth Salvage',
    icon: 'lorc/layered-armor',
    free: true,
    physics: 'rigid',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#C9473E', // Classic Earth supermarket red plastic
      secondary: '#D6DDE4', // Silver fold-down metal basket handles
      accent: '#8C2A24', // Deep plastic cutout grid holes
      stroke: INK,
    },
    swatches: [
      {
        id: 'aisle_red',
        name: 'Aisle-5 Red',
        colors: { primary: '#C9473E', secondary: '#D6DDE4', accent: '#8C2A24', stroke: INK },
      },
      {
        id: 'mart_cobalt',
        name: 'Super-Mart Blue',
        colors: { primary: '#4979A8', secondary: '#E2E7EC', accent: '#2C4E70', stroke: INK },
      },
      {
        id: 'organic_green',
        name: 'Co-op Green',
        colors: { primary: '#568D64', secondary: '#E2E7EC', accent: '#335B3E', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Chunky trapezoidal plastic grocery basket worn upside-down around the torso!
          {
            kind: 'path',
            d: 'M 33.4 58.6 L 66.6 58.6 L 70.6 82.8 Q 50 85.6 29.4 82.8 Z',
            gradient: makeTone(colors.primary, 0.2, 0.2),
            stroke: ink,
            strokeWidth: SW,
          },
          // Rolled heavy plastic bottom rim (actually the basket's top lip worn upside-down!)
          {
            kind: 'rect',
            x: 27.6,
            y: 80.2,
            width: 44.8,
            height: 4.8,
            rx: 2.0,
            gradient: makeTone(colors.primary, 0.24, 0.16),
            stroke: ink,
            strokeWidth: 2.1,
          },
          // Slotted grid cutouts across basket front!
          { kind: 'rect', x: 36.2, y: 64.0, width: 4.6, height: 5.2, rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'rect', x: 43.2, y: 64.0, width: 4.6, height: 5.2, rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'rect', x: 52.2, y: 64.0, width: 4.6, height: 5.2, rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'rect', x: 59.2, y: 64.0, width: 4.6, height: 5.2, rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'rect', x: 35.0, y: 71.8, width: 5.0, height: 5.2, rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'rect', x: 42.6, y: 71.8, width: 5.0, height: 5.2, rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'rect', x: 52.4, y: 71.8, width: 5.0, height: 5.2, rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'rect', x: 60.0, y: 71.8, width: 5.0, height: 5.2, rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          // Folded silver wire handle dangling across lower front of basket!
          {
            kind: 'path',
            d: 'M 33.4 81.4 C 35.0 74.4, 65.0 74.4, 66.6 81.4',
            fill: 'none',
            stroke: ink,
            strokeWidth: 4.2,
            lineCap: 'round',
          },
          {
            kind: 'path',
            d: 'M 33.4 81.4 C 35.0 74.4, 65.0 74.4, 66.6 81.4',
            fill: 'none',
            stroke: colors.secondary,
            strokeWidth: 2.1,
            lineCap: 'round',
          },
          // Little masking-tape name patch "EXO" on top center
          { kind: 'rect', x: 44.4, y: 59.8, width: 11.2, height: 3.4, rx: 0.7, fill: '#FAF2DC', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        ]);
      },
      neck: () => [],
    },
  },

  /* 4. HOVER-SAUCER BELT RING (2-7 Hoot-Beam) ------------------------------ */
  {
    id: 'hover_saucer_ring',
    name: 'Hover-Saucer Belt Ring',
    slot: 'outfit',
    tagline: 'Riveted baby-blue UFO saucer ring with glowing golden portholes.',
    category: 'Alien Tech',
    icon: 'delapouite/moon-orbit',
    free: true,
    physics: 'floating',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#7BA8C4', // Classic pastel steel-blue flying saucer hull
      secondary: '#F5CD52', // Glowing golden porthole orbs
      accent: '#C9D6E0', // Brushed metallic saucer rim
      stroke: INK,
    },
    swatches: [
      {
        id: 'retro_saucer',
        name: 'Retro Steel UFO',
        colors: { primary: '#7BA8C4', secondary: '#F5CD52', accent: '#C9D6E0', stroke: INK },
      },
      {
        id: 'mint_cruiser',
        name: 'Mint Cruiser',
        colors: { primary: '#76BCA8', secondary: '#F5CE5A', accent: '#D4EAE4', stroke: INK },
      },
      {
        id: 'lilac_mothership',
        name: 'Lilac Saucer',
        colors: { primary: '#9580B8', secondary: '#80D4CC', accent: '#E0D6F0', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Stubby retro saucer landing struts peeking beneath saucer belly
          { kind: 'line', x1: 35.6, y1: 81.6, x2: 33.4, y2: 86.8, stroke: ink, strokeWidth: 3.6, lineCap: 'round' },
          { kind: 'line', x1: 35.6, y1: 81.6, x2: 33.4, y2: 86.8, stroke: colors.accent, strokeWidth: 1.6, lineCap: 'round' },
          { kind: 'line', x1: 64.4, y1: 81.6, x2: 66.6, y2: 86.8, stroke: ink, strokeWidth: 3.6, lineCap: 'round' },
          { kind: 'line', x1: 64.4, y1: 81.6, x2: 66.6, y2: 86.8, stroke: colors.accent, strokeWidth: 1.6, lineCap: 'round' },
          // Suspenders holding up the floating UFO waist-ring!
          { kind: 'line', x1: 40.6, y1: 58.6, x2: 39.2, y2: 71.0, stroke: ink, strokeWidth: 3.4 },
          { kind: 'line', x1: 40.6, y1: 58.6, x2: 39.2, y2: 71.0, stroke: colors.accent, strokeWidth: 1.5 },
          { kind: 'line', x1: 59.4, y1: 58.6, x2: 60.8, y2: 71.0, stroke: ink, strokeWidth: 3.4 },
          { kind: 'line', x1: 59.4, y1: 58.6, x2: 60.8, y2: 71.0, stroke: colors.accent, strokeWidth: 1.5 },
          // Wide iconic flying saucer hull ringing the waist!
          {
            kind: 'ellipse',
            cx: 50.0,
            cy: 75.6,
            rx: 25.4,
            ry: 8.0,
            gradient: makeTone(colors.primary, 0.24, 0.22),
            stroke: ink,
            strokeWidth: SW,
          },
          // Inner cockpit ring lip hugging the character's belly
          {
            kind: 'path',
            d: 'M 32.0 71.4 Q 50 75.6 68.0 71.4 C 65.4 68.2, 34.6 68.2, 32.0 71.4 Z',
            fill: darken(colors.primary, 0.24),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Equatorial brushed metal saucer seam
          {
            kind: 'path',
            d: 'M 25.4 76.2 Q 50 82.8 74.6 76.2',
            fill: 'none',
            stroke: colors.accent,
            strokeWidth: 1.8,
            skipInSilhouette: true,
          },
          // Five glowing golden UFO porthole orbs along the front rim!
          { kind: 'circle', cx: 31.8, cy: 76.4, r: 2.0, radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 },
          { kind: 'circle', cx: 40.4, cy: 78.6, r: 2.2, radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 },
          { kind: 'circle', cx: 50.0, cy: 79.4, r: 2.4, radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 },
          { kind: 'circle', cx: 59.6, cy: 78.6, r: 2.2, radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 },
          { kind: 'circle', cx: 68.2, cy: 76.4, r: 2.0, radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 },
          { kind: 'rim', d: 'M 29.2 72.4 Q 36.0 70.4 42.4 71.6', strokeWidth: 1.5, opacity: 0.65 },
        ]);
      },
      neck: () => [],
    },
  },

  /* 5. WANTED-MARK PONCHO (3-1 Cinder-Dish) -------------------------------- */
  {
    id: 'bounty_wanted_poncho',
    name: 'Wanted-Mark Poncho',
    slot: 'outfit',
    tagline: 'Cosmic canyon poncho stamped with a bold crimson Wanted Target.',
    category: 'NShapes Game',
    icon: 'delapouite/wanted-reward',
    free: true,
    physics: 'flowing',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#D46A34', // Warm burnt-orange canyon weave
      secondary: '#F8EED6', // Cream woven zig-zag hem & tassels
      accent: '#C43B34', // Crimson Wanted Target bullseye
      stroke: INK,
    },
    swatches: [
      {
        id: 'canyon_bounty',
        name: 'Canyon Clay',
        colors: { primary: '#D46A34', secondary: '#F8EED6', accent: '#C43B34', stroke: INK },
      },
      {
        id: 'mesa_teal',
        name: 'Mesa Turquoise',
        colors: { primary: '#498A8C', secondary: '#F8EED6', accent: '#D65B42', stroke: INK },
      },
      {
        id: 'bandit_plum',
        name: 'Outlaw Plum',
        colors: { primary: '#6E4C78', secondary: '#F6E7B8', accent: '#DF7842', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          castShadow('M 30.2 81.2 L 50.0 88.8 L 69.8 81.2 L 50.0 86.6 Z', 0.2),
          // Flowing pointed diamond canyon poncho draped over shoulders & belly!
          {
            kind: 'path',
            d: 'M 33.4 58.0 Q 50 61.0 66.6 58.0 L 73.6 76.2 L 50.0 86.4 L 26.4 76.2 Z',
            gradient: makeTone(colors.primary, 0.18, 0.2),
            stroke: ink,
            strokeWidth: SW,
          },
          // Cream southwestern zigzag woven border along lower poncho chevron
          {
            kind: 'path',
            d: 'M 30.2 75.0 L 34.4 73.6 L 37.8 77.6 L 42.2 76.2 L 45.8 80.2 L 50.0 78.8 L 54.2 80.2 L 57.8 76.2 L 62.2 77.6 L 65.6 73.6 L 69.8 75.0',
            fill: 'none',
            stroke: colors.secondary,
            strokeWidth: 1.9,
            lineJoin: 'round',
            skipInSilhouette: true,
          },
          // Little cream fringe tassels hanging from poncho V-hem
          {
            kind: 'path',
            d: 'M 31.8 78.8 L 30.6 82.0 M 39.2 82.0 L 38.4 85.4 M 50.0 86.4 L 50.0 89.6 M 60.8 82.0 L 61.6 85.4 M 68.2 78.8 L 69.4 82.0',
            fill: 'none',
            stroke: colors.secondary,
            strokeWidth: 1.7,
            lineCap: 'round',
          },
          // Bold crimson NShapes Wanted Target bullseye centered on chest!
          { kind: 'circle', cx: 50.0, cy: 69.2, r: 6.2, fill: colors.secondary, stroke: ink, strokeWidth: 1.5, skipInSilhouette: true },
          { kind: 'circle', cx: 50.0, cy: 69.2, r: 4.5, fill: 'none', stroke: colors.accent, strokeWidth: 1.8, skipInSilhouette: true },
          { kind: 'circle', cx: 50.0, cy: 69.2, r: 2.0, fill: colors.accent, skipInSilhouette: true },
          {
            kind: 'path',
            d: 'M 50.0 62.0 L 50.0 65.2 M 50.0 73.2 L 50.0 76.4 M 42.8 69.2 L 46.0 69.2 M 54.0 69.2 L 57.2 69.2',
            fill: 'none',
            stroke: ink,
            strokeWidth: 1.25,
            skipInSilhouette: true,
          },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return outfitNeckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.6 -1.4 Q 0 3.8 15.6 -1.4 L 14.4 2.4 Q 0 6.8 -14.4 2.4 Z',
            gradient: makeTone(colors.secondary, 0.08, 0.16),
            stroke: ink,
            strokeWidth: 1.8,
          },
        ]);
      },
    },
  },

  /* 6. TRANSLUCENT JELLY-SPACE SUIT (3-3 Trooper-Ant Bop) ------------------ */
  {
    id: 'bio_slime_poncho',
    name: 'Translucent Jelly-Space Suit',
    slot: 'outfit',
    tagline: 'Glossy pastel bubble-space smock speckled with cosmic glitter.',
    category: 'Alien Tech',
    icon: 'delapouite/sparkles',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#72C288', // Harmonized pastel bio-mint jelly vinyl
      secondary: '#8BD9E0', // Soft translucent aqua bubble trim
      accent: HIGHLIGHT, // Floating cosmic star-glitter
      stroke: INK,
    },
    swatches: [
      {
        id: 'jelly_mint',
        name: 'Bio-Mint Jelly',
        colors: { primary: '#72C288', secondary: '#8BD9E0', accent: HIGHLIGHT, stroke: INK },
      },
      {
        id: 'bubblegum_gel',
        name: 'Starlight Berry',
        colors: { primary: '#DF92B2', secondary: '#B6D9F2', accent: HIGHLIGHT, stroke: INK },
      },
      {
        id: 'nectar_gel',
        name: 'Nectar Gel',
        colors: { primary: '#E8B85C', secondary: '#97D4CE', accent: HIGHLIGHT, stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Glossy semi-translucent vinyl bubble-space smock!
          {
            kind: 'path',
            d: PEAR_TORSO_PATH,
            gradient: makeTone(colors.primary, 0.3, 0.14),
            opacity: 0.84,
            stroke: ink,
            strokeWidth: SW,
          },
          // Bubbly scalloped aqua hem bubble-ring
          {
            kind: 'path',
            d: 'M 31.4 79.4 Q 36.2 77.6 40.8 80.2 Q 45.4 78.0 50.0 80.6 Q 54.6 78.0 59.2 80.2 Q 63.8 77.6 68.6 79.4 L 67.8 84.2 Q 50 87.6 32.2 84.2 Z',
            gradient: makeTone(colors.secondary, 0.24, 0.14),
            opacity: 0.88,
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Floating glossy jelly bubbles + cosmic glitter stars suspended inside the suit!
          { kind: 'circle', cx: 38.4, cy: 67.8, r: 2.6, fill: colors.secondary, opacity: 0.65, stroke: colors.accent, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'circle', cx: 59.2, cy: 72.4, r: 3.0, fill: colors.secondary, opacity: 0.65, stroke: colors.accent, strokeWidth: 1.0, skipInSilhouette: true },
          { kind: 'circle', cx: 46.2, cy: 75.4, r: 1.8, fill: colors.accent, opacity: 0.72, skipInSilhouette: true },
          { kind: 'sparkle', cx: 52.8, cy: 64.6, r: 2.5, fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
          { kind: 'sparkle', cx: 40.2, cy: 74.0, r: 1.9, fill: colors.accent, skipInSilhouette: true },
          { kind: 'sparkle', cx: 61.6, cy: 64.4, r: 1.8, fill: colors.accent, skipInSilhouette: true },
          // Glossy wet-vinyl crescent specular highlights
          { kind: 'rim', d: 'M 32.4 64.6 C 29.8 68.8, 29.8 73.6, 31.8 77.4', strokeWidth: 2.2, opacity: 0.78 },
          { kind: 'rim', d: 'M 63.6 62.6 C 66.0 65.4, 67.4 68.8, 67.6 72.0', strokeWidth: 1.5, opacity: 0.56 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return outfitNeckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.8 -1.4 C -10.2 3.4, 10.2 3.4, 15.8 -1.4 C 16.4 1.6, 10.0 5.4, 0 5.4 C -10.0 5.4, -16.4 1.6, -15.8 -1.4 Z',
            gradient: makeTone(colors.secondary, 0.28, 0.14),
            stroke: ink,
            strokeWidth: 1.85,
          },
        ]);
      },
    },
  },

  /* 7. WRISTWATCH HOARDER COAT (3-9 Chrono-Crow) --------------------------- */
  {
    id: 'stolen_watch_bandolier',
    name: 'Wristwatch Hoarder Coat',
    slot: 'outfit',
    tagline: 'Slick coat lined with a dozen ticking scavenged Earth wristwatches.',
    category: 'Earth Salvage',
    icon: 'lorc/stopwatch',
    free: true,
    physics: 'flowing',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#4A5362', // Slick detective charcoal trenchcoat
      secondary: '#E6B84C', // Scavenged shiny brass watch bezels
      accent: '#428DC4', // Colorful scavenged watch straps
      stroke: INK,
    },
    swatches: [
      {
        id: 'trench_charcoal',
        name: 'Trench Charcoal',
        colors: { primary: '#4A5362', secondary: '#E6B84C', accent: '#428DC4', stroke: INK },
      },
      {
        id: 'camel_fence',
        name: 'Camel Trench',
        colors: { primary: '#A8825A', secondary: '#EBC654', accent: '#C45348', stroke: INK },
      },
      {
        id: 'midnight_chrono',
        name: 'Midnight Hoarder',
        colors: { primary: '#3B3F5C', secondary: '#D4DCE4', accent: '#DF8244', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        const makeWatch = (cx: number, cy: number, strapColor: string) => [
          { kind: 'rect' as const, x: cx - 1.1, y: cy - 3.6, width: 2.2, height: 7.2, rx: 0.6, fill: strapColor, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'circle' as const, cx, cy, r: 2.2, fill: '#FAF4E4', stroke: colors.secondary, strokeWidth: 1.25, skipInSilhouette: true },
          { kind: 'circle' as const, cx, cy, r: 2.6, fill: 'none', stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'path' as const, d: `M ${cx} ${cy - 1.3} L ${cx} ${cy} L ${cx + 1.1} ${cy + 0.5}`, fill: 'none', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        ];

        return torsoGroup(sockets, [
          // Open shady trenchcoat showing inner lining full of ticking wristwatches!
          {
            kind: 'path',
            d: PEAR_TORSO_PATH,
            gradient: makeTone(colors.primary, 0.16, 0.24),
            stroke: ink,
            strokeWidth: SW,
          },
          // Turned-back open coat lapel panels revealing inner lining
          {
            kind: 'path',
            d: 'M 41.2 58.6 L 58.8 58.6 L 61.8 84.8 Q 50 86.6 38.2 84.8 Z',
            fill: darken(colors.primary, 0.28),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          // Flared trenchcoat lapels on left & right
          { kind: 'polygon', points: '35.6,58.0 42.6,58.6 39.8,68.6 33.0,64.8', gradient: makeTone(lighten(colors.primary, 0.12)), stroke: ink, strokeWidth: 1.6 },
          { kind: 'polygon', points: '64.4,58.0 57.4,58.6 60.2,68.6 67.0,64.8', gradient: makeTone(lighten(colors.primary, 0.12)), stroke: ink, strokeWidth: 1.6 },
          // Six hilariously pinned scavenged wristwatches lining the inside of the coat!
          ...makeWatch(44.2, 65.0, colors.accent),
          ...makeWatch(55.8, 65.0, '#C85348'),
          ...makeWatch(43.2, 73.2, '#5C9674'),
          ...makeWatch(50.0, 71.2, colors.secondary),
          ...makeWatch(56.8, 73.2, colors.accent),
          ...makeWatch(50.0, 80.2, '#C85348'),
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, stroke: colors.stroke ?? INK }),
    },
  },

  /* 8. CHROME POP-UP TOASTER SUIT (3-10 DJ Ram-Toaster) -------------------- */
  {
    id: 'toaster_chest_plate',
    name: 'Chrome Pop-Up Toaster Suit',
    slot: 'outfit',
    tagline: 'Retro 2-slice chrome toaster worn around the belly with popping toast.',
    category: 'Earth Salvage',
    icon: 'lorc/anvil',
    free: true,
    physics: 'rigid',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#CFD6DE', // Gleaming 1950s rounded chrome toaster body
      secondary: '#D48A3B', // Golden toasted bread slices popping out!
      accent: '#C94B42', // Retro bakelite red lever & racing stripe
      stroke: INK,
    },
    swatches: [
      {
        id: 'diner_chrome',
        name: '1950s Chrome',
        colors: { primary: '#CFD6DE', secondary: '#D48A3B', accent: '#C94B42', stroke: INK },
      },
      {
        id: 'mint_kitchen',
        name: 'Retro Mint',
        colors: { primary: '#95CFC4', secondary: '#D99142', accent: '#C95448', stroke: INK },
      },
      {
        id: 'cherry_appliance',
        name: 'Diner Cherry',
        colors: { primary: '#C9544E', secondary: '#E29E48', accent: '#F4ECDC', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Two hilarious golden toasted bread slices popping right out of the top slots!
          {
            kind: 'path',
            d: 'M 36.2 62.6 L 36.8 57.6 C 35.4 55.8, 37.8 53.6, 41.2 53.8 C 44.6 53.6, 47.0 55.8, 45.6 57.6 L 46.2 62.6 Z',
            gradient: makeTone(colors.secondary, 0.24, 0.2),
            stroke: ink,
            strokeWidth: 1.9,
          },
          {
            kind: 'path',
            d: 'M 53.8 62.6 L 54.4 57.6 C 53.0 55.8, 55.4 53.6, 58.8 53.8 C 62.2 53.6, 64.6 55.8, 63.2 57.6 L 63.8 62.6 Z',
            gradient: makeTone(colors.secondary, 0.24, 0.2),
            stroke: ink,
            strokeWidth: 1.9,
          },
          // Plump rounded 1950s chrome toaster chassis hugging the belly!
          {
            kind: 'rect',
            x: 30.2,
            y: 60.4,
            width: 39.6,
            height: 24.4,
            rx: 8.6,
            gradient: makeTone(colors.primary, 0.34, 0.24),
            stroke: ink,
            strokeWidth: SW,
          },
          // Dark espresso toaster base feet trim
          {
            kind: 'path',
            d: 'M 32.0 82.0 L 68.0 82.0 L 66.8 85.4 L 33.2 85.4 Z',
            fill: '#3B3432',
            stroke: ink,
            strokeWidth: 1.8,
          },
          // Retro embossed chrome horizontal art-deco speed stripes
          { kind: 'line', x1: 34.4, y1: 68.8, x2: 65.6, y2: 68.8, stroke: colors.accent, strokeWidth: 2.1, skipInSilhouette: true },
          { kind: 'line', x1: 36.6, y1: 72.2, x2: 63.4, y2: 72.2, stroke: darken(colors.primary, 0.32), strokeWidth: 1.3, skipInSilhouette: true },
          // Little temperature dial knob on front lower-left
          { kind: 'circle', cx: 40.4, cy: 77.2, r: 2.6, fill: '#3B3432', stroke: ink, strokeWidth: 1.2 },
          { kind: 'line', x1: 40.4, y1: 77.2, x2: 41.8, y2: 75.8, stroke: HIGHLIGHT, strokeWidth: 1.1, skipInSilhouette: true },
          // Iconic red bakelite pop-up toaster lever poking off the right flank!
          { kind: 'rect', x: 69.2, y: 69.8, width: 4.8, height: 3.4, rx: 1.5, gradient: makeTone(colors.accent, 0.2, 0.2), stroke: ink, strokeWidth: 1.6 },
          // Gleaming diagonal chrome reflection highlights
          { kind: 'rim', d: 'M 34.8 63.6 L 34.8 78.0', strokeWidth: 2.4, opacity: 0.78 },
          { kind: 'rim', d: 'M 38.6 63.6 L 38.6 76.0', strokeWidth: 1.2, opacity: 0.52 },
        ]);
      },
      neck: () => [],
    },
  },

  /* 9. TWIN-SHIELD MONOLITH PLATE (4-5E Monolith-Brain) -------------------- */
  {
    id: 'tar_shield_poncho',
    name: 'Twin-Shield Monolith Plate',
    slot: 'outfit',
    tagline: 'Double-layered geometric stone armor celebrating triple-hit walls.',
    category: 'NShapes Game',
    icon: 'lorc/checked-shield',
    free: true,
    physics: 'rigid',
    previewEmotion: 'shield_block',
    defaultColors: {
      primary: '#677485', // Carved slate monolith stone armor
      secondary: NSHAPES_BLUE, // Glowing blue diamond core emblems
      accent: '#E6BC52', // Gilded geometric trim
      stroke: INK,
    },
    swatches: [
      {
        id: 'monolith_slate',
        name: 'Monolith Slate',
        colors: { primary: '#677485', secondary: NSHAPES_BLUE, accent: '#E6BC52', stroke: INK },
      },
      {
        id: 'obsidian_prism',
        name: 'Obsidian Wall',
        colors: { primary: '#454858', secondary: '#55B4C2', accent: '#DF9B48', stroke: INK },
      },
      {
        id: 'sandstone_fort',
        name: 'Canyon Sentinel',
        colors: { primary: '#A88E72', secondary: '#D4633B', accent: '#F2DC8A', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Broad geometric monolith breastplate base
          {
            kind: 'path',
            d: PEAR_TORSO_PATH,
            gradient: makeTone(colors.primary, 0.18, 0.24),
            stroke: ink,
            strokeWidth: SW,
          },
          // Left & right twin overlapping geometric shield plates!
          {
            kind: 'polygon',
            points: '34.6,61.6 49.0,63.2 49.0,81.4 39.0,83.2 31.8,74.8',
            gradient: makeTone(lighten(colors.primary, 0.14), 0.18, 0.22),
            stroke: ink,
            strokeWidth: 1.9,
          },
          {
            kind: 'polygon',
            points: '65.4,61.6 51.0,63.2 51.0,81.4 61.0,83.2 68.2,74.8',
            gradient: makeTone(lighten(colors.primary, 0.14), 0.18, 0.22),
            stroke: ink,
            strokeWidth: 1.9,
          },
          // Glowing blue geometric diamond emblems inlaid in both twin shields!
          {
            kind: 'polygon',
            points: '41.4,66.6 45.4,71.6 41.4,76.6 37.4,71.6',
            gradient: makeTone(colors.secondary, 0.28, 0.18),
            stroke: colors.accent,
            strokeWidth: 1.35,
          },
          {
            kind: 'polygon',
            points: '58.6,66.6 62.6,71.6 58.6,76.6 54.6,71.6',
            gradient: makeTone(colors.secondary, 0.28, 0.18),
            stroke: colors.accent,
            strokeWidth: 1.35,
          },
          // Center golden monolith keystone bar
          { kind: 'rect', x: 48.2, y: 61.6, width: 3.6, height: 22.0, rx: 1.0, gradient: makeTone(colors.accent, 0.24, 0.2), stroke: ink, strokeWidth: 1.3 },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.accent, pauldron: true, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.accent, pauldron: true, stroke: colors.stroke ?? INK }),
    },
  },

  /* 10. MOTHERSHIP ADMIRAL TUNIC (5-4 Viceroy Quill-Star) ------------------ */
  {
    id: 'mothership_admiral_coat',
    name: 'Mothership Admiral Tunic',
    slot: 'outfit',
    tagline: 'Crisp cosmic-indigo captain coat with gold star epaulets.',
    category: 'Alien Tech',
    icon: 'delapouite/galaxy',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#423E7A', // Deep cosmic-indigo Mothership uniform
      secondary: '#EBC254', // Plush golden star epaulets & piping
      accent: '#D87AA0', // Star-nebula satin sash
      stroke: INK,
    },
    swatches: [
      {
        id: 'admiral_indigo',
        name: 'Galaxy Indigo',
        colors: { primary: '#423E7A', secondary: '#EBC254', accent: '#D87AA0', stroke: INK },
      },
      {
        id: 'armada_ivory',
        name: 'Fleet Ivory',
        colors: { primary: '#F3ECE0', secondary: '#E6B84C', accent: '#496E9E', stroke: INK },
      },
      {
        id: 'crimson_captain',
        name: 'Starship Crimson',
        colors: { primary: '#8A3B46', secondary: '#EBC254', accent: '#6CB8C2', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Crisp double-breasted cosmic admiral tunic
          {
            kind: 'path',
            d: PEAR_TORSO_PATH,
            gradient: makeTone(colors.primary, 0.18, 0.24),
            stroke: ink,
            strokeWidth: SW,
          },
          // Diagonal rose-nebula ceremonial admiral sash
          {
            kind: 'path',
            d: 'M 36.2 58.6 L 42.0 59.2 L 66.8 79.4 L 62.6 83.8 Z',
            gradient: makeTone(colors.accent, 0.22, 0.18),
            stroke: ink,
            strokeWidth: 1.5,
          },
          // Double-breasted golden saucer buttons + gold braiding!
          { kind: 'line', x1: 44.2, y1: 65.2, x2: 55.8, y2: 65.2, stroke: colors.secondary, strokeWidth: 1.4, skipInSilhouette: true },
          { kind: 'line', x1: 44.2, y1: 71.2, x2: 55.8, y2: 71.2, stroke: colors.secondary, strokeWidth: 1.4, skipInSilhouette: true },
          { kind: 'ellipse', cx: 44.2, cy: 65.2, rx: 2.2, ry: 1.3, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
          { kind: 'ellipse', cx: 55.8, cy: 65.2, rx: 2.2, ry: 1.3, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
          { kind: 'ellipse', cx: 44.2, cy: 71.2, rx: 2.2, ry: 1.3, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
          { kind: 'ellipse', cx: 55.8, cy: 71.2, rx: 2.2, ry: 1.3, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
          // Gilded admiral waist belt & star buckle
          {
            kind: 'path',
            d: 'M 30.8 76.6 Q 50 80.2 69.2 76.6 L 68.4 81.0 Q 50 84.4 31.6 81.0 Z',
            gradient: makeTone(colors.secondary, 0.24, 0.2),
            stroke: ink,
            strokeWidth: SW_INNER,
          },
          { kind: 'star', cx: 50.0, cy: 79.4, outer: 3.4, inner: 1.5, tips: 5, fill: HIGHLIGHT, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          // Plush golden star epaulets perched on both shoulders!
          { kind: 'rect', x: 30.6, y: 56.6, width: 9.2, height: 4.4, rx: 2.0, gradient: makeTone(colors.secondary, 0.26, 0.18), stroke: ink, strokeWidth: 1.7 },
          { kind: 'rect', x: 60.2, y: 56.6, width: 9.2, height: 4.4, rx: 2.0, gradient: makeTone(colors.secondary, 0.26, 0.18), stroke: ink, strokeWidth: 1.7 },
          { kind: 'star', cx: 35.2, cy: 58.8, outer: 1.7, inner: 0.75, tips: 5, fill: colors.accent, skipInSilhouette: true },
          { kind: 'star', cx: 64.8, cy: 58.8, outer: 1.7, inner: 0.75, tips: 5, fill: colors.accent, skipInSilhouette: true },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return outfitNeckGroup(sockets, [
          {
            kind: 'path',
            d: 'M -15.0 -1.6 Q 0 3.6 15.0 -1.6 L 14.4 2.4 Q 0 7.0 -14.4 2.4 Z',
            gradient: makeTone(colors.primary, 0.16, 0.2),
            stroke: ink,
            strokeWidth: 1.9,
          },
          { kind: 'path', d: 'M -12.6 0.6 Q 0 4.8 12.6 0.6', fill: 'none', stroke: colors.secondary, strokeWidth: 1.6, skipInSilhouette: true },
        ]);
      },
      armBack: (sockets, colors) =>
        makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, stripe: true, accentColor: colors.accent, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) =>
        makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, stripe: true, accentColor: colors.accent, stroke: colors.stroke ?? INK }),
    },
  },
];
