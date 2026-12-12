import { CosmeticItemDef } from '../types';
import {
  castShadow,
  darken,
  HIGHLIGHT,
  INK,
  lighten,
  makePlushOrb,
  makeTone,
  neckGroup,
  NSHAPES_BLUE,
  NSHAPES_ORANGE,
  NSHAPES_PINK,
  SW,
  SW_FINE,
  SW_INNER,
  triShapeBolt,
  triShapeTriangle,
} from './shading';

/* -------------------------------------------------------------------------- */
/* 12 New Alien Invasion Neckwear Items (Game / Alien Tech / Earth Salvage)   */
/* Local (0,0) = neck seam (50, 57.5), width ref = 32 (x in [-18, 18])        */
/* -------------------------------------------------------------------------- */

export const ALIEN_NECKWEAR: readonly CosmeticItemDef[] = [
  /* 1. ECHO-RIPPLE COLLAR (1-5F Pounce-Bloop) ------------------------------ */
  {
    id: 'echo_ripple_collar',
    name: 'Echo-Ripple Collar',
    slot: 'neck',
    tagline: 'Concentric glowing teal sonic-ring collar pulsing with echoes.',
    category: 'NShapes Game',
    icon: 'lorc/echo-ripples',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#359E94', // Vintage Echo-Stone turquoise
      secondary: '#A5E6DC', // Soft shimmering ripple ring
      accent: '#E2AC44', // Warm brass resonance clasp
      stroke: INK,
    },
    swatches: [
      {
        id: 'echo_teal',
        name: 'Echo Turquoise',
        colors: { primary: '#359E94', secondary: '#A5E6DC', accent: '#E2AC44', stroke: INK },
      },
      {
        id: 'sonic_indigo',
        name: 'Sonic Indigo',
        colors: { primary: '#56649E', secondary: '#C5CFF2', accent: '#EBC254', stroke: INK },
      },
      {
        id: 'pulse_coral',
        name: 'Pulse Coral',
        colors: { primary: '#C96356', secondary: '#F7D2C8', accent: '#EBC254', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -15.8 1.6 C -9.2 8.2, 9.2 8.2, 15.8 1.6 C 9.2 6.6, -9.2 6.6, -15.8 1.6 Z', 0.2),
        // Outer ripple wave collar
        {
          kind: 'path',
          d: 'M -16.8 -2.2 C -10.0 2.6, 10.0 2.6, 16.8 -2.2 L 16.0 1.8 C 9.2 6.8, -9.2 6.8, -16.0 1.8 Z',
          gradient: makeTone(colors.primary, 0.18, 0.2),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Glowing concentric sonic-ring waves radiating below collar
        {
          kind: 'path',
          d: 'M -11.4 3.4 Q 0 9.6 11.4 3.4',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.1,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M -7.6 6.8 Q 0 11.6 7.6 6.8',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.5,
          opacity: 0.85,
          lineCap: 'round',
          skipInSilhouette: true,
        },
        // Center Echo-Stone concentric medallion
        {
          kind: 'circle',
          cx: 0,
          cy: 4.8,
          r: 4.0,
          gradient: makeTone(colors.accent, 0.24, 0.2),
          stroke: ink,
          strokeWidth: 1.8,
        },
        { kind: 'circle', cx: 0, cy: 4.8, r: 2.4, fill: colors.secondary, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        { kind: 'circle', cx: 0, cy: 4.8, r: 1.1, fill: colors.primary, skipInSilhouette: true },
      ]);
    },
  },

  /* 2. MAGNET-MARK COLLAR (2-3 Snare-Spinner) ------------------------------ */
  {
    id: 'magnet_mark_collar',
    name: 'Magnet-Mark Collar',
    slot: 'neck',
    tagline: 'Crimson horseshoe card-magnet pendant pulling metallic shapes.',
    category: 'NShapes Game',
    icon: 'lorc/magnet',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#C4453B', // Vintage horseshoe crimson
      secondary: '#D6DDE4', // Brushed magnetic steel tips
      accent: '#3F4652', // Stitched dark slate collar
      stroke: INK,
    },
    swatches: [
      {
        id: 'crimson_magnet',
        name: 'Crimson Magnet',
        colors: { primary: '#C4453B', secondary: '#D6DDE4', accent: '#3F4652', stroke: INK },
      },
      {
        id: 'cobalt_pole',
        name: 'Cobalt Pole',
        colors: { primary: '#3D7CB8', secondary: '#E2E7EC', accent: '#423934', stroke: INK },
      },
      {
        id: 'honey_lodestone',
        name: 'Gold Lodestone',
        colors: { primary: '#D99B38', secondary: '#EAECEF', accent: '#4F3E34', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -16.0 0.2 C -9.6 6.2, 9.6 6.2, 16.0 0.2 C 9.4 4.8, -9.4 4.8, -16.0 0.2 Z', 0.18),
        // Dark stitched leather collar strap
        {
          kind: 'path',
          d: 'M -16.6 -2.6 C -9.8 2.4, 9.8 2.4, 16.6 -2.6 L 16.8 -0.2 C 9.8 4.8, -9.8 4.8, -16.8 -0.2 Z',
          gradient: makeTone(colors.accent, 0.14, 0.22),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Bold horseshoe Magnet Mark pendant hanging center chest!
        {
          kind: 'path',
          d: 'M -4.2 3.0 L -4.2 7.2 C -4.2 10.6, 4.2 10.6, 4.2 7.2 L 4.2 3.0 L 1.8 3.0 L 1.8 7.0 C 1.8 8.4, -1.8 8.4, -1.8 7.0 L -1.8 3.0 Z',
          gradient: makeTone(colors.primary, 0.22, 0.22),
          stroke: ink,
          strokeWidth: 1.85,
        },
        // Brushed steel magnetic pole caps
        { kind: 'rect', x: -4.4, y: 2.2, width: 2.8, height: 2.2, rx: 0.5, fill: colors.secondary, stroke: ink, strokeWidth: 1.1 },
        { kind: 'rect', x: 1.6, y: 2.2, width: 2.8, height: 2.2, rx: 0.5, fill: colors.secondary, stroke: ink, strokeWidth: 1.1 },
        // Tiny magnetic attraction sparks & pulled mini card shapes!
        { kind: 'path', d: 'M -7.4 5.2 Q -6.2 4.2 -5.4 5.2 M 5.4 5.2 Q 6.2 4.2 7.4 5.2', fill: 'none', stroke: colors.secondary, strokeWidth: 1.2, skipInSilhouette: true },
        { kind: 'circle', cx: -8.8, cy: 6.4, r: 1.25, fill: NSHAPES_ORANGE, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
        triShapeTriangle(8.8, 6.4, 1.4, NSHAPES_BLUE, ink, 0.85),
      ]);
    },
  },

  /* 3. LINKED-RINGS SASH (2-5C Napper-Tug) --------------------------------- */
  {
    id: 'link_ring_sash',
    name: 'Linked-Rings Sash',
    slot: 'neck',
    tagline: 'Interlocking pewter & coral chain-link scarf pulsing with energy.',
    category: 'NShapes Game',
    icon: 'lorc/linked-rings',
    free: true,
    physics: 'flowing',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#7D8B99', // Weathered pewter chain links
      secondary: '#DF7484', // Glowing coral energy rings
      accent: '#E9EEF2', // Specular metal glint
      stroke: INK,
    },
    swatches: [
      {
        id: 'pewter_coral',
        name: 'Pewter & Coral',
        colors: { primary: '#7D8B99', secondary: '#DF7484', accent: '#E9EEF2', stroke: INK },
      },
      {
        id: 'brass_sky',
        name: 'Brass & Sky',
        colors: { primary: '#C99B44', secondary: '#5FA6C8', accent: '#FAF0D2', stroke: INK },
      },
      {
        id: 'slate_mint',
        name: 'Slate & Mint',
        colors: { primary: '#566474', secondary: '#67B8A8', accent: '#E0F5F0', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -15.6 1.8 C -8.6 7.8, 8.6 7.8, 15.6 1.8 C 8.4 6.2, -8.4 6.2, -15.6 1.8 Z', 0.18),
        // Chunky interlocking horizontal chain links curving cleanly around the neck!
        { kind: 'ellipse', cx: -12.6, cy: 0.4, rx: 4.0, ry: 2.3, transform: 'rotate(24 -12.6 0.4)', fill: 'none', stroke: ink, strokeWidth: 4.4 },
        { kind: 'ellipse', cx: -12.6, cy: 0.4, rx: 4.0, ry: 2.3, transform: 'rotate(24 -12.6 0.4)', fill: 'none', stroke: colors.primary, strokeWidth: 2.2 },
        { kind: 'ellipse', cx: 12.6, cy: 0.4, rx: 4.0, ry: 2.3, transform: 'rotate(-24 12.6 0.4)', fill: 'none', stroke: ink, strokeWidth: 4.4 },
        { kind: 'ellipse', cx: 12.6, cy: 0.4, rx: 4.0, ry: 2.3, transform: 'rotate(-24 12.6 0.4)', fill: 'none', stroke: colors.primary, strokeWidth: 2.2 },
        { kind: 'ellipse', cx: -6.4, cy: 3.2, rx: 4.2, ry: 2.4, transform: 'rotate(12 -6.4 3.2)', fill: 'none', stroke: ink, strokeWidth: 4.4 },
        { kind: 'ellipse', cx: -6.4, cy: 3.2, rx: 4.2, ry: 2.4, transform: 'rotate(12 -6.4 3.2)', fill: 'none', stroke: colors.secondary, strokeWidth: 2.3 },
        { kind: 'ellipse', cx: 6.4, cy: 3.2, rx: 4.2, ry: 2.4, transform: 'rotate(-12 6.4 3.2)', fill: 'none', stroke: ink, strokeWidth: 4.4 },
        { kind: 'ellipse', cx: 6.4, cy: 3.2, rx: 4.2, ry: 2.4, transform: 'rotate(-12 6.4 3.2)', fill: 'none', stroke: colors.secondary, strokeWidth: 2.3 },
        // Center hero vertical pendant link
        { kind: 'ellipse', cx: 0, cy: 5.4, rx: 3.2, ry: 4.4, fill: 'none', stroke: ink, strokeWidth: 4.6 },
        { kind: 'ellipse', cx: 0, cy: 5.4, rx: 3.2, ry: 4.4, fill: 'none', stroke: colors.primary, strokeWidth: 2.4 },
        // Sparkling energy bead inside the center link
        { kind: 'circle', cx: 0, cy: 5.4, r: 1.7, radialGradient: makePlushOrb(colors.secondary, 0.36, 0.16), stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        { kind: 'rim', d: 'M -2.2 2.8 Q 0 1.8 2.2 2.8', strokeWidth: 1.15, opacity: 0.72 },
      ]);
    },
  },

  /* 4. SECOND-CHANCE CLOVER TIE (2-8 Feint-Pip) ---------------------------- */
  {
    id: 'grace_feather_badge',
    name: 'Second-Chance Clover Tie',
    slot: 'neck',
    tagline: 'Glowing emerald four-leaf Grace emblem clasped on a cream ribbon.',
    category: 'NShapes Game',
    icon: 'lorc/clover',
    free: true,
    physics: 'flowing',
    previewEmotion: 'grace_relief',
    defaultColors: {
      primary: '#3E9B76', // Radiant Grace emerald crystal
      secondary: '#F8EFE0', // Crisp cream ribbon tie
      accent: '#276B50', // Deep emerald facet shade
      stroke: INK,
    },
    swatches: [
      {
        id: 'grace_emerald',
        name: 'Grace Emerald',
        colors: { primary: '#3E9B76', secondary: '#F8EFE0', accent: '#276B50', stroke: INK },
      },
      {
        id: 'lucky_gold',
        name: 'Lucky Gold',
        colors: { primary: '#E2B246', secondary: '#FBF4E4', accent: '#A87822', stroke: INK },
      },
      {
        id: 'blossom_charm',
        name: 'Blossom Charm',
        colors: { primary: '#D47B8E', secondary: '#FAF2EE', accent: '#9E4C60', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -14.8 1.6 Q 0 7.0 14.8 1.6 Q 0 5.0 -14.8 1.6 Z', 0.17),
        // Crisp cream silk ribbon collar + two neat pointed tie ends
        {
          kind: 'path',
          d: 'M -15.6 -1.8 C -8.4 2.2, 8.4 2.2, 15.6 -1.8 L 14.8 1.4 C 7.8 5.2, -7.8 5.2, -14.8 1.4 Z',
          gradient: makeTone(colors.secondary, 0.1, 0.16),
          stroke: ink,
          strokeWidth: 1.9,
        },
        {
          kind: 'polygon',
          points: '-1.8,4.0 -6.4,11.6 -2.4,12.4 0.0,6.2',
          gradient: makeTone(colors.secondary, 0.08, 0.18),
          stroke: ink,
          strokeWidth: 1.65,
        },
        {
          kind: 'polygon',
          points: '1.8,4.0 6.4,11.6 2.4,12.4 0.0,6.2',
          gradient: makeTone(colors.secondary, 0.08, 0.18),
          stroke: ink,
          strokeWidth: 1.65,
        },
        // Four-leaf crystal Grace brooch dead center!
        { kind: 'ellipse', cx: -2.6, cy: 2.2, rx: 2.8, ry: 2.2, transform: 'rotate(-36 -2.6 2.2)', gradient: makeTone(colors.primary, 0.26, 0.2), stroke: ink, strokeWidth: 1.5 },
        { kind: 'ellipse', cx: 2.6, cy: 2.2, rx: 2.8, ry: 2.2, transform: 'rotate(36 2.6 2.2)', gradient: makeTone(colors.primary, 0.26, 0.2), stroke: ink, strokeWidth: 1.5 },
        { kind: 'ellipse', cx: -2.6, cy: 6.2, rx: 2.8, ry: 2.2, transform: 'rotate(36 -2.6 6.2)', gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: 1.5 },
        { kind: 'ellipse', cx: 2.6, cy: 6.2, rx: 2.8, ry: 2.2, transform: 'rotate(-36 2.6 6.2)', gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: 0, cy: 4.2, r: 1.85, radialGradient: makePlushOrb(colors.primary, 0.44, 0.18), stroke: ink, strokeWidth: 1.1 },
        { kind: 'sparkle', cx: 4.8, cy: 1.0, r: 1.6, fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
      ]);
    },
  },

  /* 5. MIXTAPE MEDALLION CHAIN (3-2 Jammer-Zix) ---------------------------- */
  {
    id: 'cassette_tape_chain',
    name: 'Mixtape Medallion Chain',
    slot: 'neck',
    tagline: 'Chunky gold chain sporting a retro Earth mixtape cassette.',
    category: 'Earth Salvage',
    icon: 'delapouite/sound-on',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#E5B242', // Chunky 1980s gold chain links
      secondary: '#FAF0D6', // Retro cream cassette label
      accent: '#3282BF', // Electric-blue tape label stripe
      stroke: INK,
    },
    swatches: [
      {
        id: 'retro_gold_tape',
        name: 'Gold Mixtape',
        colors: { primary: '#E5B242', secondary: '#FAF0D6', accent: '#3282BF', stroke: INK },
      },
      {
        id: 'coral_boom',
        name: 'Sunset Tape',
        colors: { primary: '#DF9B48', secondary: '#FBF1E4', accent: '#D6634B', stroke: INK },
      },
      {
        id: 'silver_jam',
        name: 'Chrome Chain',
        colors: { primary: '#C5CDD6', secondary: '#FAF2E2', accent: '#9E4B7C', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        // Chunky hip-hop gold bead chain looping down to chest
        {
          kind: 'path',
          d: 'M -14.8 -1.8 C -11.8 4.4, -5.8 6.8, 0 6.8 C 5.8 6.8, 11.8 4.4, 14.8 -1.8',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.4,
          dashArray: '3.2 1.8',
        },
        {
          kind: 'path',
          d: 'M -14.8 -1.8 C -11.8 4.4, -5.8 6.8, 0 6.8 C 5.8 6.8, 11.8 4.4, 14.8 -1.8',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.3,
          dashArray: '3.2 1.8',
        },
        // Retro 1980s Mixtape Cassette pendant!
        castShadow('M -7.6 12.0 L 7.6 12.0 L 7.0 13.4 L -7.0 13.4 Z', 0.2),
        {
          kind: 'rect',
          x: -7.6,
          y: 3.4,
          width: 15.2,
          height: 9.2,
          rx: 1.8,
          gradient: makeTone('#DF7B42', 0.16, 0.2),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Cream mixtape sticker label + colored stripe
        { kind: 'rect', x: -6.1, y: 4.6, width: 12.2, height: 4.6, rx: 0.8, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
        { kind: 'rect', x: -6.1, y: 4.6, width: 12.2, height: 1.5, fill: colors.accent, skipInSilhouette: true },
        // Twin dark cassette tape reels + window
        { kind: 'rect', x: -4.2, y: 6.5, width: 8.4, height: 2.2, rx: 0.7, fill: '#3B3432', skipInSilhouette: true },
        { kind: 'circle', cx: -2.4, cy: 7.6, r: 0.9, fill: HIGHLIGHT, skipInSilhouette: true },
        { kind: 'circle', cx: 2.4, cy: 7.6, r: 0.9, fill: HIGHLIGHT, skipInSilhouette: true },
        // Bottom cassette trapezoid housing
        { kind: 'polygon', points: '-4.2,12.4 -3.2,10.2 3.2,10.2 4.2,12.4', fill: darken('#DF7B42', 0.26), stroke: ink, strokeWidth: 0.95, skipInSilhouette: true },
      ]);
    },
  },

  /* 6. SHADING SURGE SCARF (3-3 Matriarch Vox-Ant) ------------------------- */
  {
    id: 'shading_stripe_scarf',
    name: 'Shading Surge Scarf',
    slot: 'neck',
    tagline: 'Three-panel knit scarf displaying Solid, Striped & Open patterns.',
    category: 'NShapes Game',
    icon: 'delapouite/palette',
    free: true,
    physics: 'flowing',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Solid Orange panel
      secondary: NSHAPES_BLUE, // Striped Blue panel
      accent: NSHAPES_PINK, // Open-outlined Pink panel
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_shading',
        name: 'Tri-Pattern',
        colors: { primary: NSHAPES_ORANGE, secondary: NSHAPES_BLUE, accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'pastel_surge',
        name: 'Pastel Surge',
        colors: { primary: '#E2874C', secondary: '#5FA2CC', accent: '#C66A94', stroke: INK },
      },
      {
        id: 'vintage_knit',
        name: 'Storybook Knit',
        colors: { primary: '#C45946', secondary: '#557A9E', accent: '#7D5486', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -17.6 1.8 C -10.4 7.8, 10.4 7.8, 17.6 1.8 C 10.4 6.2, -10.4 6.2, -17.6 1.8 Z', 0.2),
        // Base cream knit scarf wrap
        {
          kind: 'path',
          d: 'M -18.0 -2.4 C -10.8 2.6, 10.8 2.6, 18.0 -2.4 L 18.4 1.8 C 11.2 6.8, -11.2 6.8, -18.4 1.8 Z',
          fill: '#F8F1E3',
          stroke: ink,
          strokeWidth: SW,
        },
        // Left panel: SOLID Orange fill
        {
          kind: 'path',
          d: 'M -17.4 -1.6 C -13.6 0.6, -9.8 1.6, -6.0 2.0 L -6.0 5.4 C -10.2 5.0, -14.2 3.8, -17.8 1.4 Z',
          gradient: makeTone(colors.primary, 0.14, 0.18),
          stroke: ink,
          strokeWidth: SW_FINE,
        },
        // Center panel: STRIPED Blue knit
        {
          kind: 'path',
          d: 'M -6.0 2.0 Q 0 2.6 6.0 2.0 L 6.0 5.4 Q 0 6.0 -6.0 5.4 Z',
          fill: lighten(colors.secondary, 0.62),
          stroke: ink,
          strokeWidth: SW_FINE,
        },
        {
          kind: 'path',
          d: 'M -3.8 2.2 L -3.8 5.5 M -1.2 2.4 L -1.2 5.7 M 1.4 2.4 L 1.4 5.7 M 3.8 2.2 L 3.8 5.5',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.55,
          skipInSilhouette: true,
        },
        // Right panel: OPEN-OUTLINED Pink diamond motif
        {
          kind: 'path',
          d: 'M 6.0 2.0 C 9.8 1.6, 13.6 0.6, 17.4 -1.6 L 17.8 1.4 C 14.2 3.8, 10.2 5.0, 6.0 5.4 Z',
          fill: '#FFFBF2',
          stroke: ink,
          strokeWidth: SW_FINE,
        },
        {
          kind: 'path',
          d: 'M 8.6 3.6 L 11.4 2.0 L 14.2 3.0 L 11.4 4.6 Z',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.5,
          skipInSilhouette: true,
        },
        // Hanging front-right tricolor scarf tail with 3 fringe tassels
        {
          kind: 'path',
          d: 'M 6.2 2.4 L 12.8 0.8 L 14.2 10.4 L 7.4 11.8 Z',
          gradient: makeTone(colors.accent, 0.18, 0.2),
          stroke: ink,
          strokeWidth: 2.0,
        },
        { kind: 'line', x1: 7.0, y1: 6.4, x2: 13.4, y2: 5.0, stroke: colors.primary, strokeWidth: 1.8, skipInSilhouette: true },
        { kind: 'line', x1: 7.4, y1: 9.0, x2: 13.8, y2: 7.6, stroke: colors.secondary, strokeWidth: 1.8, skipInSilhouette: true },
        { kind: 'path', d: 'M 8.2 11.6 L 8.6 13.8 M 10.8 11.1 L 11.2 13.4 M 13.4 10.5 L 13.8 12.8', fill: 'none', stroke: ink, strokeWidth: 1.5 },
      ]);
    },
  },

  /* 7. TICKING BOMB-BEAD COLLAR (3-3E Detonator Swarm-Pods) ---------------- */
  {
    id: 'plasma_bomb_collar',
    name: 'Ticking Bomb-Bead Collar',
    slot: 'neck',
    tagline: 'Playful necklace of cartoon time-bomb charms sizzling with sparks.',
    category: 'NShapes Game',
    icon: 'lorc/time-bomb',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#3E4754', // Matte iron cartoon bomb beads
      secondary: '#DF6E32', // Warm tangerine fuse spark
      accent: '#F5D658', // Bright sparkler core
      stroke: INK,
    },
    swatches: [
      {
        id: 'iron_fuse',
        name: 'Iron Sparkler',
        colors: { primary: '#3E4754', secondary: '#DF6E32', accent: '#F5D658', stroke: INK },
      },
      {
        id: 'berry_pop',
        name: 'Berry Poppers',
        colors: { primary: '#5A3F5C', secondary: '#DF6C88', accent: '#F8DF8A', stroke: INK },
      },
      {
        id: 'teal_plasma',
        name: 'Plasma Bead',
        colors: { primary: '#36545C', secondary: '#5AC4BA', accent: '#F5E49E', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const makeBombBead = (cx: number, cy: number, r: number) => [
        {
          kind: 'circle' as const,
          cx,
          cy,
          r,
          radialGradient: makePlushOrb(colors.primary, 0.34, 0.26),
          stroke: ink,
          strokeWidth: 1.75,
        },
        {
          kind: 'rect' as const,
          x: cx - 1.1,
          y: cy - r - 1.3,
          width: 2.2,
          height: 1.6,
          rx: 0.4,
          fill: lighten(colors.primary, 0.22),
          stroke: ink,
          strokeWidth: 1.0,
        },
        {
          kind: 'sparkle' as const,
          cx: cx + 1.4,
          cy: cy - r - 2.2,
          r: 1.85,
          fill: colors.accent,
          stroke: colors.secondary,
          strokeWidth: 0.9,
          skipInSilhouette: true,
        },
      ];

      return neckGroup(sockets, [
        // Dark braided collar cord
        {
          kind: 'path',
          d: 'M -16.4 -2.2 C -9.6 3.0, 9.6 3.0, 16.4 -2.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 3.6,
        },
        {
          kind: 'path',
          d: 'M -16.4 -2.2 C -9.6 3.0, 9.6 3.0, 16.4 -2.2',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.7,
        },
        ...makeBombBead(-8.4, 3.6, 3.1),
        ...makeBombBead(8.4, 3.6, 3.1),
        ...makeBombBead(0, 5.6, 3.8),
      ]);
    },
  },

  /* 8. TWIN-SEED BANDANA (3-4 Hustle-Giggle) ------------------------------- */
  {
    id: 'twin_badge_bandana',
    name: 'Twin-Seed Bandana',
    slot: 'neck',
    tagline: 'Split orange-and-blue kerchief celebrating double Twin Seed pops.',
    category: 'NShapes Game',
    icon: 'delapouite/gemini',
    free: true,
    physics: 'flowing',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Left Twin-Seed tangerine half
      secondary: NSHAPES_BLUE, // Right Twin-Seed electric blue half
      accent: '#FFF6E6', // Cream stitched twin emblems
      stroke: INK,
    },
    swatches: [
      {
        id: 'twin_orange_blue',
        name: 'Twin Seed Classic',
        colors: { primary: NSHAPES_ORANGE, secondary: NSHAPES_BLUE, accent: '#FFF6E6', stroke: INK },
      },
      {
        id: 'twin_berry_gold',
        name: 'Berry & Gold',
        colors: { primary: NSHAPES_PINK, secondary: '#DF9B38', accent: '#FFF6E6', stroke: INK },
      },
      {
        id: 'twin_sage_coral',
        name: 'Sage & Coral',
        colors: { primary: '#569478', secondary: '#D46652', accent: '#FFF6E6', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -15.4 -0.4 C -10.8 4.8, -5.2 8.2, 0 10.8 C 5.2 8.2, 10.8 4.8, 15.4 -0.4 C 10.6 3.6, 5.0 6.8, 0 9.4 C -5.0 6.8, -10.6 3.6, -15.4 -0.4 Z', 0.19),
        // Left tangerine half of split bandana
        {
          kind: 'path',
          d: 'M -16.4 -2.2 C -9.8 0.8, -4.4 1.2, 0 1.2 L 0 9.6 C -6.8 6.8, -13.4 3.0, -16.4 -2.2 Z',
          gradient: makeTone(colors.primary, 0.16, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Right electric-blue half of split bandana
        {
          kind: 'path',
          d: 'M 0 1.2 C 4.4 1.2, 9.8 0.8, 16.4 -2.2 C 13.4 3.0, 6.8 6.8, 0 9.6 Z',
          gradient: makeTone(colors.secondary, 0.16, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Center seam stitch
        { kind: 'line', x1: 0, y1: 1.2, x2: 0, y2: 9.4, stroke: ink, strokeWidth: SW_INNER },
        // Twin stitched seed dots on both halves
        { kind: 'circle', cx: -4.6, cy: 4.0, r: 1.7, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: 4.6, cy: 4.0, r: 1.7, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        // Subtle link stitch connecting the twins
        { kind: 'line', x1: -2.4, y1: 4.0, x2: 2.4, y2: 4.0, stroke: colors.accent, strokeWidth: 1.15, dashArray: '1.2 1.2', skipInSilhouette: true },
      ]);
    },
  },

  /* 9. CRYO-COOLER FIN COLLAR (4-8 Cryo-Cortex) ---------------------------- */
  {
    id: 'cryo_dome_collar',
    name: 'Cryo-Cooler Fin Collar',
    slot: 'neck',
    tagline: 'Frosted ice-blue radiator ruff keeping overclocked brains chill.',
    category: 'Alien Tech',
    icon: 'lorc/snowflake-1',
    free: true,
    physics: 'rigid',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#72BFE0', // Frosted ice-blue radiator fins
      secondary: '#E2F5FC', // Frost highlight edges
      accent: '#3978A8', // Deep cryo-core collar ring
      stroke: INK,
    },
    swatches: [
      {
        id: 'cryo_frost',
        name: 'Cryo Frost',
        colors: { primary: '#72BFE0', secondary: '#E2F5FC', accent: '#3978A8', stroke: INK },
      },
      {
        id: 'glacier_mint',
        name: 'Glacier Mint',
        colors: { primary: '#6EC8BA', secondary: '#E0FAF5', accent: '#387D75', stroke: INK },
      },
      {
        id: 'polar_lavender',
        name: 'Polar Mist',
        colors: { primary: '#9C96D8', secondary: '#ECEAF9', accent: '#5D5696', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const finAngles = [-54, -27, 0, 27, 54];
      const fins = finAngles.map((deg) => ({
        kind: 'group' as const,
        transform: `translate(0 1.4) rotate(${deg})`,
        children: [
          {
            kind: 'polygon' as const,
            points: '-3.0,0 3.0,0 2.0,8.2 0,10.2 -2.0,8.2',
            gradient: makeTone(colors.primary, 0.24, 0.18),
            stroke: ink,
            strokeWidth: 1.75,
          },
          {
            kind: 'line' as const,
            x1: 0,
            y1: 2.0,
            x2: 0,
            y2: 7.4,
            stroke: colors.secondary,
            strokeWidth: 1.2,
            skipInSilhouette: true,
          },
        ],
      }));

      return neckGroup(sockets, [
        ...fins,
        // Sculpted deep-blue cryo-coolant neck ring locking the fins cleanly under chin
        {
          kind: 'path',
          d: 'M -15.6 -1.8 C -9.0 2.4, 9.0 2.4, 15.6 -1.8 L 15.0 1.2 C 8.4 5.2, -8.4 5.2, -15.0 1.2 Z',
          gradient: makeTone(colors.accent, 0.18, 0.22),
          stroke: ink,
          strokeWidth: 2.0,
        },
        { kind: 'circle', cx: 0, cy: 2.4, r: 1.8, radialGradient: makePlushOrb(colors.secondary, 0.4, 0.14), stroke: ink, strokeWidth: 1.0 },
      ]);
    },
  },

  /* 10. SPARK-FUSE BANDOLIER SCARF (4-9 Oracle Cyclo-Vox) ------------------ */
  {
    id: 'long_fuse_sash',
    name: 'Spark-Fuse Bandolier Scarf',
    slot: 'neck',
    tagline: 'Striped red-tipped countdown fuse wrap crackling with timing power.',
    category: 'NShapes Game',
    icon: 'delapouite/time-dynamite',
    free: true,
    physics: 'flowing',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#C4473E', // Countdown crimson stripes
      secondary: '#F5E9D0', // Braided hemp fuse rope
      accent: '#F5CE52', // Sizzling fuse tip spark
      stroke: INK,
    },
    swatches: [
      {
        id: 'classic_fuse',
        name: 'Countdown Red',
        colors: { primary: '#C4473E', secondary: '#F5E9D0', accent: '#F5CE52', stroke: INK },
      },
      {
        id: 'tangerine_fuse',
        name: 'Tangerine Fuse',
        colors: { primary: '#DF7432', secondary: '#FBF2E2', accent: '#FFE06B', stroke: INK },
      },
      {
        id: 'midnight_spark',
        name: 'Starlight Fuse',
        colors: { primary: '#566494', secondary: '#EFEAE0', accent: '#EBC654', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -16.6 1.4 C -9.6 7.4, 9.6 7.4, 16.6 1.4 C 9.4 5.8, -9.4 5.8, -16.6 1.4 Z', 0.19),
        // Thick braided countdown fuse rope wrapping collar
        {
          kind: 'path',
          d: 'M -17.2 -2.0 C -10.2 3.2, 10.2 3.2, 17.2 -2.0 L 17.4 1.6 C 10.4 6.8, -10.4 6.8, -17.4 1.6 Z',
          gradient: makeTone(colors.secondary, 0.1, 0.18),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Diagonal red barber-pole countdown stripes along rope wrap
        {
          kind: 'path',
          d: 'M -13.0 -0.2 L -10.2 3.6 M -6.4 1.4 L -3.6 5.2 M 0.4 1.8 L 3.2 5.4 M 7.2 1.2 L 10.0 4.6 M 13.4 -0.4 L 15.6 2.6',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.3,
          skipInSilhouette: true,
        },
        // Curled hanging countdown fuse tail on viewer-left with bright sizzling sparkler!
        {
          kind: 'path',
          d: 'M -9.2 3.6 C -11.4 7.6, -7.8 11.4, -4.4 10.4',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.8,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M -9.2 3.6 C -11.4 7.6, -7.8 11.4, -4.4 10.4',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.5,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M -9.8 5.8 L -8.0 8.2',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.1,
          skipInSilhouette: true,
        },
        // Sizzling spark star at tip of fuse!
        { kind: 'star', cx: -3.2, cy: 10.2, outer: 3.6, inner: 1.5, tips: 6, fill: colors.accent, stroke: ink, strokeWidth: 1.15 },
        { kind: 'circle', cx: -3.2, cy: 10.2, r: 1.35, fill: colors.primary, skipInSilhouette: true },
      ]);
    },
  },

  /* 11. COSMIC TENTACLE SCARF (5-1 Admiral Tentacortex) -------------------- */
  {
    id: 'tentacle_scarf',
    name: 'Cosmic Tentacle Scarf',
    slot: 'neck',
    tagline: 'Playful spotted violet space-cephalopod wrap with curly tips.',
    category: 'Alien Tech',
    icon: 'delapouite/kraken-tentacle',
    free: true,
    physics: 'flowing',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#7D58A8', // Plush cosmic-violet cephalopod wrap
      secondary: '#E698B8', // Cute pastel-pink suction cups
      accent: '#D8C8F2', // Spotted lavender speckles
      stroke: INK,
    },
    swatches: [
      {
        id: 'nebula_octo',
        name: 'Nebula Violet',
        colors: { primary: '#7D58A8', secondary: '#E698B8', accent: '#D8C8F2', stroke: INK },
      },
      {
        id: 'deep_teal_squid',
        name: 'Abyssal Teal',
        colors: { primary: '#49868C', secondary: '#F0B69C', accent: '#BEECE8', stroke: INK },
      },
      {
        id: 'coral_kraken',
        name: 'Coral Kraken',
        colors: { primary: '#C4646A', secondary: '#F6DF9C', accent: '#F6D4D6', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -16.8 1.6 C -9.8 7.8, 9.8 7.8, 16.8 1.6 C 9.4 6.2, -9.4 6.2, -16.8 1.6 Z', 0.2),
        // Plump cuddly coiled tentacle neck wrap
        {
          kind: 'path',
          d: 'M -17.6 -1.8 C -10.8 2.4, 10.8 2.4, 17.6 -1.8 C 19.0 1.4, 15.6 5.4, 9.6 5.8 C 3.4 6.8, -3.4 6.8, -9.6 5.8 C -15.6 5.4, -19.0 1.4, -17.6 -1.8 Z',
          gradient: makeTone(colors.primary, 0.2, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Left & right curly tentacle tails peeking merrily on both sides!
        {
          kind: 'path',
          d: 'M -12.8 4.4 C -15.6 8.2, -14.2 12.2, -10.4 12.4 C -7.4 12.4, -6.2 9.8, -8.2 8.4 C -9.6 7.4, -11.0 9.0, -9.8 10.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.8,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M -12.8 4.4 C -15.6 8.2, -14.2 12.2, -10.4 12.4 C -7.4 12.4, -6.2 9.8, -8.2 8.4 C -9.6 7.4, -11.0 9.0, -9.8 10.2',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.5,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M 12.8 4.4 C 15.6 8.2, 14.2 12.2, 10.4 12.4 C 7.4 12.4, 6.2 9.8, 8.2 8.4 C 9.6 7.4, 11.0 9.0, 9.8 10.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.8,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M 12.8 4.4 C 15.6 8.2, 14.2 12.2, 10.4 12.4 C 7.4 12.4, 6.2 9.8, 8.2 8.4 C 9.6 7.4, 11.0 9.0, 9.8 10.2',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.5,
          lineCap: 'round',
        },
        // Cute pastel-pink suction cups dotting underside of collar
        { kind: 'circle', cx: -8.6, cy: 4.6, r: 1.5, fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: -3.0, cy: 5.4, r: 1.5, fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: 3.0, cy: 5.4, r: 1.5, fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: 8.6, cy: 4.6, r: 1.5, fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        // Soft stardust spots across top ridge
        { kind: 'circle', cx: -5.4, cy: 2.0, r: 1.0, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        { kind: 'circle', cx: 0.4, cy: 2.4, r: 1.15, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        { kind: 'circle', cx: 5.8, cy: 2.0, r: 1.0, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
      ]);
    },
  },

  /* 12. TRI-CORTEX PRISM COLLAR (5-5 Nebula Tri-Hydra) --------------------- */
  {
    id: 'prism_collar_crest',
    name: 'Tri-Cortex Prism Collar',
    slot: 'neck',
    tagline: 'Triple-gem cosmic collar channeling Orange, Blue & Pink prisms.',
    category: 'NShapes Game',
    icon: 'lorc/gem-pendant',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#E6B242', // Royal cosmic gold setting
      secondary: NSHAPES_BLUE, // Center Blue Triangle prism
      accent: NSHAPES_PINK, // Right Pink Bolt prism
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_cortex_gold',
        name: 'Tri-Cortex Gold',
        colors: { primary: '#E6B242', secondary: NSHAPES_BLUE, accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'nebula_silver',
        name: 'Nebula Silver',
        colors: { primary: '#C5CFD8', secondary: '#45A2DB', accent: '#C6528C', stroke: INK },
      },
      {
        id: 'astral_indigo',
        name: 'Astral Indigo',
        colors: { primary: '#635A9E', secondary: '#EBC654', accent: '#DF6E38', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckGroup(sockets, [
        castShadow('M -16.4 1.6 C -9.6 8.6, 9.6 8.6, 16.4 1.6 C 9.4 6.8, -9.4 6.8, -16.4 1.6 Z', 0.2),
        // Sculpted indigo royal gorget backing trimmed in gilded gold!
        {
          kind: 'path',
          d: 'M -17.0 -2.0 C -10.2 2.4, 10.2 2.4, 17.0 -2.0 L 15.6 3.0 C 9.6 8.0, 4.2 10.0, 0 11.2 C -4.2 10.0, -9.6 8.0, -15.6 3.0 Z',
          gradient: makeTone('#433D6E', 0.18, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Gilded golden filigree collar rim
        {
          kind: 'path',
          d: 'M -16.4 -1.4 C -9.8 2.8, 9.8 2.8, 16.4 -1.4',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.2,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M -14.2 2.6 C -8.6 6.8, -3.6 8.8, 0 9.8 C 3.6 8.8, 8.6 6.8, 14.2 2.6',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.55,
          skipInSilhouette: true,
        },
        // Three faceted NShapes gems nestled in gilded bezels!
        // Left: Orange Circle gem
        { kind: 'circle', cx: -8.0, cy: 4.0, r: 2.6, radialGradient: makePlushOrb(NSHAPES_ORANGE, 0.36, 0.18), stroke: colors.primary, strokeWidth: 1.2 },
        // Center: Blue Triangle gem
        triShapeTriangle(0, 5.8, 3.3, colors.secondary, ink, 1.15),
        // Right: Pink Bolt gem
        triShapeBolt(8.0, 4.0, 2.8, colors.accent, ink, 1.05),
        { kind: 'sparkle', cx: 0, cy: 5.4, r: 1.5, fill: HIGHLIGHT, skipInSilhouette: true },
      ]);
    },
  },
];
