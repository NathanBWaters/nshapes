import { CosmeticItemDef } from '../types';
import {
  darken,
  HIGHLIGHT,
  INK,
  lighten,
  makePlushOrb,
  makeTone,
  NSHAPES_BLUE,
  NSHAPES_ORANGE,
  NSHAPES_PINK,
  propGroup,
  triShapeBolt,
  triShapeTriangle,
} from './shading';

const SWP = 2.2;

/* -------------------------------------------------------------------------- */
/* 15 New Alien Invasion Handheld Props (Local (0,0) = sockets.handR grip)    */
/* Bounds kept cleanly inside lx in [-14, 16], ly in [-26, 7] for thumbs/rig  */
/* -------------------------------------------------------------------------- */

export const ALIEN_PROPS: readonly CosmeticItemDef[] = [
  /* 1. WOODEN SPOON SCEPTER (1-1 Scout Bloop) ------------------------------ */
  {
    id: 'wooden_spoon_scepter',
    name: 'Wooden Spoon Scepter',
    slot: 'prop',
    tagline: 'Class-A Earth kitchen relic wielded like an ancient cosmic staff.',
    category: 'Earth Salvage',
    icon: 'lorc/crystal-wand',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#C48B54', // Hand-carved warm beechwood
      secondary: '#E2B482', // Sunlit spoon bowl scoop
      accent: '#8A5628', // Wood-grain lines
      stroke: INK,
    },
    swatches: [
      {
        id: 'beechwood_spoon',
        name: 'Warm Beechwood',
        colors: { primary: '#C48B54', secondary: '#E2B482', accent: '#8A5628', stroke: INK },
      },
      {
        id: 'cherry_ladle',
        name: 'Cherry Wood',
        colors: { primary: '#9E543B', secondary: '#C97B60', accent: '#6B3322', stroke: INK },
      },
      {
        id: 'bamboo_scepter',
        name: 'Bamboo Scepter',
        colors: { primary: '#D8BA74', secondary: '#EFE0AE', accent: '#9B7D3E', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -2.4, y2: 5.8, stroke: ink, strokeWidth: 5.2, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: -2.4, y2: 5.8, stroke: colors.primary, strokeWidth: 2.8, lineCap: 'round' },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Tapered wooden spoon handle rising cleanly from grip
        {
          kind: 'path',
          d: 'M -1.4 0.4 L 3.8 -13.0 L 6.6 -11.8 L 1.6 1.4 Z',
          gradient: makeTone(colors.primary, 0.2, 0.2),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Plump oval wooden kitchen spoon bowl!
        {
          kind: 'ellipse',
          cx: 7.4,
          cy: -17.6,
          rx: 5.6,
          ry: 7.4,
          transform: 'rotate(22 7.4 -17.6)',
          gradient: makeTone(colors.primary, 0.22, 0.22),
          stroke: ink,
          strokeWidth: SWP,
        },
        // Carved inner concave spoon hollow + wood-grain curve
        {
          kind: 'ellipse',
          cx: 7.4,
          cy: -17.6,
          rx: 3.4,
          ry: 4.9,
          transform: 'rotate(22 7.4 -17.6)',
          fill: colors.secondary,
          stroke: colors.accent,
          strokeWidth: 1.15,
          skipInSilhouette: true,
        },
        { kind: 'rim', d: 'M 4.4 -19.8 C 5.2 -22.0, 7.2 -23.0, 9.0 -22.6', strokeWidth: 1.4, opacity: 0.72 },
        // Little royal relic gleam star!
        { kind: 'sparkle', cx: 13.8, cy: -22.4, r: 2.0, fill: '#F5DA68', stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
      ]);
    },
  },

  /* 2. CHROME KARAOKE MIC (1-7 Toot-Quill) --------------------------------- */
  {
    id: 'karaoke_mic_prop',
    name: 'Chrome Karaoke Mic',
    slot: 'prop',
    tagline: 'Stolen Earth bowling-alley microphone for cosmic Rally boasts.',
    category: 'Earth Salvage',
    icon: 'lorc/shouting',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: '#9AA6B4', // Chrome mesh microphone globe
      secondary: '#E2E8EE', // Brushed silver equatorial collar
      accent: '#3E4652', // Matte charcoal mic body & cord
      stroke: INK,
    },
    swatches: [
      {
        id: 'bowling_chrome',
        name: 'Bowling Chrome',
        colors: { primary: '#9AA6B4', secondary: '#E2E8EE', accent: '#3E4652', stroke: INK },
      },
      {
        id: 'popstar_gold',
        name: 'Popstar Gold',
        colors: { primary: '#E2B448', secondary: '#FAF0C4', accent: '#5A3F5C', stroke: INK },
      },
      {
        id: 'rose_karaoke',
        name: 'Rose Encore',
        colors: { primary: '#D88AA2', secondary: '#FBE6EE', accent: '#493D4C', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Dangling coiled mic cord curling beneath hand
        {
          kind: 'path',
          d: 'M -0.6 1.8 C -3.6 5.0, 0.8 7.0, -3.2 8.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.6,
          lineCap: 'round',
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Tapered charcoal mic handle
        {
          kind: 'path',
          d: 'M -2.2 1.6 L 2.4 -12.6 L 7.6 -10.8 L 1.8 2.4 Z',
          gradient: makeTone(colors.accent, 0.22, 0.24),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Tiny red power toggle switch on handle
        { kind: 'rect', x: 1.6, y: -6.4, width: 2.4, height: 3.4, rx: 0.8, transform: 'rotate(18 2.8 -4.7)', fill: '#D45448', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        // Round retro chrome mesh microphone ball!
        {
          kind: 'circle',
          cx: 7.0,
          cy: -16.4,
          r: 6.4,
          radialGradient: makePlushOrb(colors.primary, 0.36, 0.24),
          stroke: ink,
          strokeWidth: SWP,
        },
        // Diagonal silver grille mesh crosshatch
        {
          kind: 'path',
          d: 'M 2.6 -18.8 L 10.6 -12.4 M 4.8 -21.4 L 12.2 -15.4 M 2.4 -14.8 L 10.2 -20.8',
          fill: 'none',
          stroke: darken(colors.primary, 0.36),
          strokeWidth: 1.0,
          opacity: 0.72,
          skipInSilhouette: true,
        },
        // Gleaming equatorial silver chrome ring around mesh globe
        {
          kind: 'path',
          d: 'M 1.0 -18.2 Q 7.0 -14.6 13.0 -14.8',
          fill: 'none',
          stroke: ink,
          strokeWidth: 3.2,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M 1.0 -18.2 Q 7.0 -14.6 13.0 -14.8',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.6,
          lineCap: 'round',
          skipInSilhouette: true,
        },
        // Little musical sound-wave ticks!
        { kind: 'path', d: 'M 14.4 -19.8 Q 16.0 -18.0 14.4 -16.2', fill: 'none', stroke: '#EBC654', strokeWidth: 1.4, lineCap: 'round', skipInSilhouette: true },
      ]);
    },
  },

  /* 3. RETRO ZAP-BUBBLE RAYGUN (1-10 Commander Clank-Dome) ----------------- */
  {
    id: 'plasma_ray_wand',
    name: 'Retro Zap-Bubble Raygun',
    slot: 'prop',
    tagline: '1950s sci-fi teal-and-coral blaster firing pastel star-bubbles.',
    category: 'Alien Tech',
    icon: 'lorc/laser-blast',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'attack_fierce',
    defaultColors: {
      primary: '#45A89E', // 1950s atomic teal raygun body
      secondary: '#DF7282', // Retro coral fins & grip
      accent: '#F5DA68', // Glowing emitter rings & star-bubble
      stroke: INK,
    },
    swatches: [
      {
        id: 'atomic_teal',
        name: 'Atomic Teal',
        colors: { primary: '#45A89E', secondary: '#DF7282', accent: '#F5DA68', stroke: INK },
      },
      {
        id: 'raygun_crimson',
        name: 'Mars Crimson',
        colors: { primary: '#C44D46', secondary: '#CFD6DE', accent: '#78D4DF', stroke: INK },
      },
      {
        id: 'cosmic_gold',
        name: 'Galactic Brass',
        colors: { primary: '#DCA442', secondary: '#635A9E', accent: '#8BD8DC', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(2 -6) rotate(-24)',
          children: [
            // Curved retro coral raygun grip
            {
              kind: 'path',
              d: 'M -3.4 0.6 L -5.6 8.2 C -6.0 9.6, -2.0 10.4, -1.2 8.4 L 1.2 1.2 Z',
              gradient: makeTone(colors.secondary, 0.2, 0.22),
              stroke: ink,
              strokeWidth: 2.0,
            },
            // Plump tapered 1950s atomic teal raygun hull!
            {
              kind: 'path',
              d: 'M -7.6 -4.0 C -7.6 -8.4, 2.0 -9.6, 12.6 -5.2 L 12.6 -2.4 C 2.0 1.4, -7.6 0.6, -7.6 -4.0 Z',
              gradient: makeTone(colors.primary, 0.24, 0.2),
              stroke: ink,
              strokeWidth: SWP,
            },
            // Cute atomic coral dorsal fin
            {
              kind: 'polygon',
              points: '-5.2,-7.6 -7.8,-11.4 -0.4,-8.4',
              gradient: makeTone(colors.secondary, 0.22, 0.2),
              stroke: ink,
              strokeWidth: 1.6,
            },
            // Concentric glowing golden barrel cooling rings
            { kind: 'line', x1: 5.2, y1: -7.2, x2: 5.2, y2: -0.8, stroke: colors.accent, strokeWidth: 2.0 },
            { kind: 'line', x1: 8.8, y1: -6.2, x2: 8.8, y2: -1.6, stroke: colors.accent, strokeWidth: 1.9 },
            // Glowing bulbous muzzle emitter + floating pastel star-bubble!
            { kind: 'circle', cx: 13.4, cy: -3.8, r: 2.3, radialGradient: makePlushOrb(colors.accent, 0.42, 0.16), stroke: ink, strokeWidth: 1.4 },
            { kind: 'circle', cx: 18.4, cy: -6.2, r: 2.2, fill: '#D0F5F2', opacity: 0.78, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true },
            { kind: 'sparkle', cx: 18.4, cy: -6.2, r: 1.3, fill: colors.accent, skipInSilhouette: true },
            { kind: 'rim', d: 'M -4.6 -5.8 Q 0 -7.0 4.0 -6.2', strokeWidth: 1.4, opacity: 0.68 },
          ],
        },
      ]);
    },
  },

  /* 4. QUILTED OVEN-MITT SHIELD (2-2 Ember-Gloop) -------------------------- */
  {
    id: 'oven_mitt_gauntlets',
    name: 'Quilted Oven-Mitt Shield',
    slot: 'prop',
    tagline: 'Puffy checkered kitchen mitt treasured as an anti-plasma shield.',
    category: 'Earth Salvage',
    icon: 'lorc/fire-shield',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'shield_block',
    defaultColors: {
      primary: '#CF4E44', // Cozy checkered kitchen red
      secondary: '#FAF0E2', // Warm cream quilted gingham squares
      accent: '#E8B242', // Stitched trim & hanging fabric loop
      stroke: INK,
    },
    swatches: [
      {
        id: 'gingham_red',
        name: 'Kitchen Gingham',
        colors: { primary: '#CF4E44', secondary: '#FAF0E2', accent: '#E8B242', stroke: INK },
      },
      {
        id: 'country_blue',
        name: 'Country Blue',
        colors: { primary: '#5680AD', secondary: '#FAF3E6', accent: '#DF9B48', stroke: INK },
      },
      {
        id: 'herb_check',
        name: 'Sage Baker',
        colors: { primary: '#63946E', secondary: '#FAF3E6', accent: '#D46652', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0 1.2)',
          children: [
            // Little fabric hanging loop peeking off bottom-right cuff
            { kind: 'ellipse', cx: 7.6, cy: 1.2, rx: 2.2, ry: 1.6, fill: 'none', stroke: ink, strokeWidth: 2.6 },
            { kind: 'ellipse', cx: 7.6, cy: 1.2, rx: 2.2, ry: 1.6, fill: 'none', stroke: colors.accent, strokeWidth: 1.3 },
            // Oversized puffy quilted oven mitt silhouette covering right paw!
            {
              kind: 'path',
              d: 'M -6.8 2.2 L -7.4 -5.4 C -11.4 -6.0, -11.6 -11.2, -7.2 -11.4 L -6.6 -17.0 C -6.0 -22.6, 5.6 -22.8, 6.8 -16.8 L 7.6 2.2 Z',
              gradient: makeTone(colors.primary, 0.2, 0.2),
              stroke: ink,
              strokeWidth: SWP,
            },
            // Quilted cream gingham diagonal crosshatch stitching
            {
              kind: 'path',
              d: 'M -4.4 -18.2 L 5.2 -8.6 M -5.6 -12.6 L 5.8 -1.2 M 4.4 -18.2 L -5.2 -8.6 M 5.8 -12.6 L -5.6 -1.2',
              fill: 'none',
              stroke: colors.secondary,
              strokeWidth: 1.4,
              opacity: 0.85,
              skipInSilhouette: true,
            },
            // Cozy thick cream quilted cuff band wrapping the wrist
            {
              kind: 'rect',
              x: -7.4,
              y: -0.6,
              width: 15.2,
              height: 4.0,
              rx: 1.8,
              gradient: makeTone(colors.secondary, 0.08, 0.16),
              stroke: ink,
              strokeWidth: 1.9,
            },
            { kind: 'line', x1: -5.4, y1: 1.4, x2: 5.8, y2: 1.4, stroke: colors.accent, strokeWidth: 1.3, dashArray: '1.6 1.6', skipInSilhouette: true },
            { kind: 'rim', d: 'M -4.2 -17.6 C -3.0 -19.8, 0.4 -20.4, 2.8 -19.6', strokeWidth: 1.6, opacity: 0.65 },
          ],
        },
      ]);
    },
  },

  /* 5. STAR-POD ABDUCTION LANTERN (2-7 Hoot-Beam) -------------------------- */
  {
    id: 'void_lantern_prop',
    name: 'Star-Pod Abduction Lantern',
    slot: 'prop',
    tagline: 'Miniature glowing tractor-jar lantern carrying a twinkling star.',
    category: 'Alien Tech',
    icon: 'lorc/lantern-flame',
    free: true,
    physics: 'floating',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#E6AE3C', // Warm antique brass pod caps & bail
      secondary: '#8CE2EC', // Translucent cyan tractor-pod glass jar
      accent: '#7D4E28', // Brass carry crook handle
      stroke: INK,
    },
    swatches: [
      {
        id: 'tractor_lantern',
        name: 'Tractor Star',
        colors: { primary: '#E6AE3C', secondary: '#8CE2EC', accent: '#7D4E28', stroke: INK },
      },
      {
        id: 'nebula_lantern',
        name: 'Nebula Pod',
        colors: { primary: '#CFA052', secondary: '#D4B0F2', accent: '#5A446E', stroke: INK },
      },
      {
        id: 'firefly_jar',
        name: 'Meadow Firefly',
        colors: { primary: '#DF9B42', secondary: '#C6F2B8', accent: '#6B4E34', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Curved brass shepherd handle rising from paw & holding hanging pod!
        {
          kind: 'path',
          d: 'M 0 1.4 L 2.2 -19.4 C 2.6 -24.4, 9.6 -24.4, 9.6 -19.4',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.0,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M 0 1.4 L 2.2 -19.4 C 2.6 -24.4, 9.6 -24.4, 9.6 -19.4',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.9,
          lineCap: 'round',
        },
        // Soft warm radial lantern halo
        {
          kind: 'circle',
          cx: 9.6,
          cy: -11.4,
          r: 9.6,
          radialGradient: {
            cx: 0.5,
            cy: 0.5,
            r: 0.5,
            stops: [
              { offset: 0, color: colors.primary, opacity: 0.44 },
              { offset: 0.6, color: colors.secondary, opacity: 0.18 },
              { offset: 1, color: colors.secondary, opacity: 0 },
            ],
          },
          skipInSilhouette: true,
        },
        // Glass saucer-jar abduction pod housing!
        {
          kind: 'rect',
          x: 4.4,
          y: -16.8,
          width: 10.4,
          height: 11.2,
          rx: 4.6,
          gradient: makeTone(colors.secondary, 0.34, 0.14),
          opacity: 0.88,
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Brass dome lid & bottom saucer plate
        { kind: 'ellipse', cx: 9.6, cy: -16.8, rx: 5.8, ry: 2.2, gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: 1.7 },
        { kind: 'ellipse', cx: 9.6, cy: -5.6, rx: 5.4, ry: 2.0, gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: 1.7 },
        // Twinkling little abducted golden star floating safely inside the jar!
        { kind: 'star', cx: 9.6, cy: -11.4, outer: 3.4, inner: 1.5, tips: 5, fill: '#F8DF68', stroke: ink, strokeWidth: 1.0 },
        { kind: 'rim', d: 'M 6.2 -14.2 L 6.2 -8.6', strokeWidth: 1.4, opacity: 0.78 },
      ]);
    },
  },

  /* 6. TOILET-PLUNGER WAND (2-10 Dr. Web-Plunger) -------------------------- */
  {
    id: 'plunger_magic_wand',
    name: 'Toilet-Plunger Wand',
    slot: 'prop',
    tagline: 'Red rubber plunger waved enthusiastically as an arcane scepter.',
    category: 'Earth Salvage',
    icon: 'lorc/crystal-wand',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#CF4254', // Glossy vintage coral-red rubber suction cup
      secondary: '#C48B54', // Turned wooden broomstick plunger handle
      accent: '#F5DA68', // Hilarious tiny cartoon magic sparkles
      stroke: INK,
    },
    swatches: [
      {
        id: 'classic_plunger',
        name: 'Classic Rubber',
        colors: { primary: '#CF4254', secondary: '#C48B54', accent: '#F5DA68', stroke: INK },
      },
      {
        id: 'royal_plunger',
        name: 'Royal Plum',
        colors: { primary: '#8F4C8E', secondary: '#D9AE5A', accent: '#8BE2E6', stroke: INK },
      },
      {
        id: 'mint_plunger',
        name: 'Mint Suction',
        colors: { primary: '#4FA69A', secondary: '#C48B54', accent: '#F5DA68', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -2.6, y2: 5.8, stroke: ink, strokeWidth: 5.0, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: -2.6, y2: 5.8, stroke: colors.secondary, strokeWidth: 2.6, lineCap: 'round' },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Wooden plunger handle rising at a heroic wand angle
        { kind: 'line', x1: 0, y1: 0, x2: 6.4, y2: -14.2, stroke: ink, strokeWidth: 5.0, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: 6.4, y2: -14.2, stroke: colors.secondary, strokeWidth: 2.6, lineCap: 'round' },
        // Iconic rubber toilet-plunger suction cup bell mounted atop the staff!
        {
          kind: 'group',
          transform: 'translate(7.6 -16.8) rotate(24)',
          children: [
            {
              kind: 'path',
              d: 'M -2.6 2.0 L 2.6 2.0 C 5.8 0.4, 8.2 -2.8, 8.8 -6.4 Q 0 -4.8 -8.8 -6.4 C -8.2 -2.8, -5.8 0.4, -2.6 2.0 Z',
              gradient: makeTone(colors.primary, 0.24, 0.22),
              stroke: ink,
              strokeWidth: SWP,
            },
            // Suction-cup hollow rim opening
            { kind: 'ellipse', cx: 0, cy: -6.4, rx: 8.6, ry: 2.4, fill: darken(colors.primary, 0.26), stroke: ink, strokeWidth: 1.7 },
            { kind: 'rim', d: 'M -4.8 -1.2 C -3.6 -3.0, -1.6 -3.8, 0.4 -3.8', strokeWidth: 1.5, opacity: 0.72 },
          ],
        },
        // Hilarious earnest arcane sparkles bursting around the toilet plunger!
        { kind: 'sparkle', cx: 14.8, cy: -22.2, r: 2.4, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
        { kind: 'sparkle', cx: 1.4, cy: -22.6, r: 2.0, fill: colors.accent, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
      ]);
    },
  },

  /* 7. SCAVENGED RETRO BOOMBOX (3-2 Jammer-Zix) ---------------------------- */
  {
    id: 'retro_boombox_prop',
    name: 'Scavenged Retro Boombox',
    slot: 'prop',
    tagline: 'Chunky 1980s teal-and-orange cassette boombox blasting zaps.',
    category: 'Earth Salvage',
    icon: 'delapouite/sound-on',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#3B968A', // Chunky 1980s vintage teal boombox
      secondary: '#DF7432', // Tangerine speaker rings & cassette accents
      accent: '#3B4452', // Dark speaker cones & tape deck
      stroke: INK,
    },
    swatches: [
      {
        id: 'boombox_1984',
        name: '1984 Teal & Orange',
        colors: { primary: '#3B968A', secondary: '#DF7432', accent: '#3B4452', stroke: INK },
      },
      {
        id: 'silver_blaster',
        name: 'Chrome Blaster',
        colors: { primary: '#BCC5CF', secondary: '#C94D46', accent: '#3B4048', stroke: INK },
      },
      {
        id: 'synth_violet',
        name: 'Synthwave Plum',
        colors: { primary: '#785A9E', secondary: '#EBC254', accent: '#342E42', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(3 -10) rotate(8)',
          children: [
            // Chrome top carry handle
            {
              kind: 'path',
              d: 'M -7.6 -6.2 L -7.6 -10.4 L 7.6 -10.4 L 7.6 -6.2',
              fill: 'none',
              stroke: ink,
              strokeWidth: 3.6,
              lineJoin: 'round',
            },
            {
              kind: 'path',
              d: 'M -7.6 -6.2 L -7.6 -10.4 L 7.6 -10.4 L 7.6 -6.2',
              fill: 'none',
              stroke: '#D4DCE4',
              strokeWidth: 1.7,
              lineJoin: 'round',
            },
            // Diagonal telescopic radio antenna
            { kind: 'line', x1: 8.2, y1: -6.2, x2: 12.6, y2: -14.2, stroke: ink, strokeWidth: 1.6 },
            { kind: 'circle', cx: 12.6, cy: -14.4, r: 1.1, fill: colors.secondary, stroke: ink, strokeWidth: 0.9 },
            // Chunky boxy 1980s boombox body!
            {
              kind: 'rect',
              x: -11.4,
              y: -6.4,
              width: 22.8,
              height: 13.6,
              rx: 2.4,
              gradient: makeTone(colors.primary, 0.2, 0.22),
              stroke: ink,
              strokeWidth: SWP,
            },
            // Twin big bass speaker grilles on left & right!
            { kind: 'circle', cx: -6.6, cy: 1.0, r: 4.1, fill: colors.accent, stroke: colors.secondary, strokeWidth: 1.45 },
            { kind: 'circle', cx: -6.6, cy: 1.0, r: 1.6, fill: lighten(colors.accent, 0.26), skipInSilhouette: true },
            { kind: 'circle', cx: 6.6, cy: 1.0, r: 4.1, fill: colors.accent, stroke: colors.secondary, strokeWidth: 1.45 },
            { kind: 'circle', cx: 6.6, cy: 1.0, r: 1.6, fill: lighten(colors.accent, 0.26), skipInSilhouette: true },
            // Center radio tuner strip & cassette deck window
            { kind: 'rect', x: -3.2, y: -4.8, width: 6.4, height: 2.2, rx: 0.5, fill: '#FAF2DA', stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
            { kind: 'rect', x: -2.8, y: -0.8, width: 5.6, height: 4.8, rx: 0.8, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
            { kind: 'rect', x: -1.8, y: 0.6, width: 3.6, height: 1.8, rx: 0.4, fill: colors.secondary, skipInSilhouette: true },
          ],
        },
      ]);
    },
  },

  /* 8. CRYSTAL GLASS-SWORD PROP (3-9 Chrono-Crow) -------------------------- */
  {
    id: 'glass_blade_scepter',
    name: 'Crystal Glass-Sword Prop',
    slot: 'prop',
    tagline: 'Faceted sky-blue cartoon crystal blade sparkling with clean polish.',
    category: 'NShapes Game',
    icon: 'lorc/shard-sword',
    free: true,
    physics: 'rigid',
    previewEmotion: 'attack_fierce',
    defaultColors: {
      primary: '#86D0F0', // Translucent faceted Glass Sword crystal
      secondary: '#E6F7FD', // Razor-bright crystal facet edge
      accent: '#3B7EB5', // Deep sapphire crossguard & pommel
      stroke: INK,
    },
    swatches: [
      {
        id: 'glass_ice',
        name: 'Glass Ice',
        colors: { primary: '#86D0F0', secondary: '#E6F7FD', accent: '#3B7EB5', stroke: INK },
      },
      {
        id: 'rose_quartz_blade',
        name: 'Rose Quartz',
        colors: { primary: '#E8A4BE', secondary: '#FDF0F5', accent: '#964C6C', stroke: INK },
      },
      {
        id: 'emerald_shard',
        name: 'Emerald Shard',
        colors: { primary: '#78C8A4', secondary: '#E8FAF2', accent: '#387A5E', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -1.8, y2: 5.2, stroke: ink, strokeWidth: 4.4, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: -1.8, y2: 5.2, stroke: colors.accent, strokeWidth: 2.2, lineCap: 'round' },
        { kind: 'circle', cx: -2.2, cy: 5.8, r: 2.0, fill: colors.primary, stroke: ink, strokeWidth: 1.4 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'rotate(20)',
          children: [
            // Faceted crystal sword blade tapering to a crisp diamond tip!
            {
              kind: 'polygon',
              points: '-3.6,-5.6 3.6,-5.6 4.4,-17.8 0,-25.6 -4.4,-17.8',
              gradient: makeTone(colors.primary, 0.34, 0.16),
              opacity: 0.9,
              stroke: ink,
              strokeWidth: SWP,
            },
            // Bright sunlit left crystal bevel facet
            {
              kind: 'polygon',
              points: '0,-24.4 -3.6,-17.6 -2.8,-6.0 0,-6.0',
              fill: colors.secondary,
              opacity: 0.62,
              skipInSilhouette: true,
            },
            // Center ridge line
            { kind: 'line', x1: 0, y1: -24.4, x2: 0, y2: -6.0, stroke: HIGHLIGHT, strokeWidth: 1.35, skipInSilhouette: true },
            // Faceted sapphire crystal crossguard
            {
              kind: 'polygon',
              points: '-7.2,-4.6 -5.0,-7.0 5.0,-7.0 7.2,-4.6 5.0,-2.6 -5.0,-2.6',
              gradient: makeTone(colors.accent, 0.24, 0.2),
              stroke: ink,
              strokeWidth: 1.85,
            },
            { kind: 'circle', cx: 0, cy: -4.8, r: 1.6, fill: colors.secondary, stroke: ink, strokeWidth: 0.95 },
            { kind: 'sparkle', cx: 6.4, cy: -21.8, r: 2.3, fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
          ],
        },
      ]);
    },
  },

  /* 9. SIZZLING HOT-POTATO SPATULA (3-10 DJ Ram-Toaster) ------------------- */
  {
    id: 'hot_potato_wand',
    name: 'Sizzling Hot-Potato Spatula',
    slot: 'prop',
    tagline: 'Flaming cartoon Hot Potato balanced perilously on a spatula.',
    category: 'NShapes Game',
    icon: 'delapouite/potato',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Sizzling fiery orange flame glow
      secondary: '#CFD6DE', // Slotted steel kitchen spatula
      accent: '#F5DA68', // Bright sizzling flame tips
      stroke: INK,
    },
    swatches: [
      {
        id: 'sizzling_spud',
        name: 'Sizzling Spud',
        colors: { primary: NSHAPES_ORANGE, secondary: '#CFD6DE', accent: '#F5DA68', stroke: INK },
      },
      {
        id: 'blue_flame_spud',
        name: 'Blue-Flame Fry',
        colors: { primary: '#3B96D4', secondary: '#CFD6DE', accent: '#B8EEFA', stroke: INK },
      },
      {
        id: 'gold_grill',
        name: 'Golden Grill',
        colors: { primary: '#DF6E38', secondary: '#E2B652', accent: '#FAF0B8', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -2.0, y2: 5.4, stroke: ink, strokeWidth: 4.8, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: -2.0, y2: 5.4, stroke: '#5C4334', strokeWidth: 2.5, lineCap: 'round' },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Metal spatula neck & broad slotted turner blade!
        { kind: 'line', x1: 0, y1: 0, x2: 3.4, y2: -10.8, stroke: ink, strokeWidth: 4.0, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: 3.4, y2: -10.8, stroke: colors.secondary, strokeWidth: 2.0, lineCap: 'round' },
        {
          kind: 'polygon',
          points: '-3.0,-11.4 10.6,-9.6 13.4,-14.4 -1.6,-15.8',
          gradient: makeTone(colors.secondary, 0.26, 0.22),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Flaming orange aura enveloping the cartoon Hot Potato!
        {
          kind: 'path',
          d: 'M -1.2 -15.6 C -4.0 -20.2, 0.6 -24.0, 2.8 -21.8 C 4.2 -26.8, 9.6 -26.2, 10.0 -21.4 C 13.4 -23.0, 15.2 -18.2, 11.4 -14.2 Z',
          gradient: makeTone(colors.primary, 0.24, 0.14),
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Plump adorable toasted potato perched right on the spatula!
        {
          kind: 'ellipse',
          cx: 5.6,
          cy: -16.8,
          rx: 5.2,
          ry: 3.8,
          transform: 'rotate(-8 5.6 -16.8)',
          gradient: makeTone('#C88D52', 0.22, 0.24),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Potato dimple freckles & tiny panicked cute dots
        { kind: 'circle', cx: 3.8, cy: -17.0, r: 0.75, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 6.8, cy: -16.6, r: 0.75, fill: ink, skipInSilhouette: true },
        { kind: 'sparkle', cx: 6.4, cy: -24.4, r: 1.8, fill: colors.accent, skipInSilhouette: true },
      ]);
    },
  },

  /* 10. RETRO FOAM BARBELL (4-2E Slam-Cortex) ------------------------------ */
  {
    id: 'gravity_dumbbell_prop',
    name: 'Retro Foam Barbell',
    slot: 'prop',
    tagline: 'Absurdly colorful 1980s gym barbell hoisted by a brain-dome jock.',
    category: 'Earth Salvage',
    icon: 'lorc/fist',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#E67A34', // Chunky 1980s foam tangerine plates
      secondary: '#52A8DF', // Retro sky-blue inner weight plates
      accent: '#4E5866', // Matte steel dumbbell bar
      stroke: INK,
    },
    swatches: [
      {
        id: 'gym_1985',
        name: '1985 Aerobics',
        colors: { primary: '#E67A34', secondary: '#52A8DF', accent: '#4E5866', stroke: INK },
      },
      {
        id: 'berry_pump',
        name: 'Berry Pump',
        colors: { primary: '#CF628C', secondary: '#EBC654', accent: '#464C58', stroke: INK },
      },
      {
        id: 'iron_classic',
        name: 'Iron Strongman',
        colors: { primary: '#49505C', secondary: '#8E99A6', accent: '#C8A048', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(2 -6) rotate(-32)',
          children: [
            // Steel handle bar gripped across the palm
            { kind: 'rect', x: -11.0, y: -2.0, width: 22.0, height: 4.0, rx: 1.5, gradient: makeTone(colors.accent, 0.24, 0.22), stroke: ink, strokeWidth: 1.9 },
            // Left chunky outer orange + inner sky weight plates!
            { kind: 'rect', x: -12.6, y: -7.4, width: 4.6, height: 14.8, rx: 2.0, gradient: makeTone(colors.primary, 0.22, 0.2), stroke: ink, strokeWidth: SWP },
            { kind: 'rect', x: -8.6, y: -5.8, width: 3.4, height: 11.6, rx: 1.5, gradient: makeTone(colors.secondary, 0.22, 0.2), stroke: ink, strokeWidth: 1.8 },
            // Right chunky outer orange + inner sky weight plates!
            { kind: 'rect', x: 8.0, y: -7.4, width: 4.6, height: 14.8, rx: 2.0, gradient: makeTone(colors.primary, 0.22, 0.2), stroke: ink, strokeWidth: SWP },
            { kind: 'rect', x: 5.2, y: -5.8, width: 3.4, height: 11.6, rx: 1.5, gradient: makeTone(colors.secondary, 0.22, 0.2), stroke: ink, strokeWidth: 1.8 },
            { kind: 'rim', d: 'M -10.8 -5.2 L -10.8 4.4 M 9.8 -5.2 L 9.8 4.4', strokeWidth: 1.4, opacity: 0.65 },
          ],
        },
      ]);
    },
  },

  /* 11. COSMIC JUDGE GAVEL (4-5 Magistrate Frost-Mind) --------------------- */
  {
    id: 'gavel_laser_prop',
    name: 'Cosmic Judge Gavel',
    slot: 'prop',
    tagline: 'Wooden Earth courtroom gavel enforcing strict mistake penalties.',
    category: 'Earth Salvage',
    icon: 'lorc/gear-hammer',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#A8642C', // Polished walnut courtroom mallet
      secondary: '#86CCF0', // Frosty cryo-blue judge bands
      accent: '#FAF0D6', // Cream ice sparkle
      stroke: INK,
    },
    swatches: [
      {
        id: 'frost_magistrate',
        name: 'Cryo Walnut',
        colors: { primary: '#A8642C', secondary: '#86CCF0', accent: '#FAF0D6', stroke: INK },
      },
      {
        id: 'brass_court',
        name: 'Brass Courtroom',
        colors: { primary: '#8F4D2A', secondary: '#E6B84C', accent: '#FAF2DA', stroke: INK },
      },
      {
        id: 'ebony_verdict',
        name: 'Ebony Verdict',
        colors: { primary: '#494246', secondary: '#C96356', accent: '#FAF0D6', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -2.2, y2: 5.2, stroke: ink, strokeWidth: 4.8, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: -2.2, y2: 5.2, stroke: colors.primary, strokeWidth: 2.5, lineCap: 'round' },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Polished wooden gavel handle
        { kind: 'line', x1: 0, y1: 0, x2: 5.6, y2: -14.8, stroke: ink, strokeWidth: 5.0, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: 5.6, y2: -14.8, stroke: colors.primary, strokeWidth: 2.6, lineCap: 'round' },
        // Oversized courtroom gavel head rimmed with frosty cryo-bands!
        {
          kind: 'group',
          transform: 'translate(6.6 -17.2) rotate(22)',
          children: [
            { kind: 'rect', x: -8.6, y: -4.6, width: 17.2, height: 9.2, rx: 3.2, gradient: makeTone(colors.primary, 0.22, 0.24), stroke: ink, strokeWidth: SWP },
            // Twin frosty blue cryo-metal end-rings
            { kind: 'rect', x: -6.4, y: -4.8, width: 2.6, height: 9.6, rx: 0.6, gradient: makeTone(colors.secondary, 0.28, 0.16), stroke: ink, strokeWidth: 1.3 },
            { kind: 'rect', x: 3.8, y: -4.8, width: 2.6, height: 9.6, rx: 0.6, gradient: makeTone(colors.secondary, 0.28, 0.16), stroke: ink, strokeWidth: 1.3 },
            { kind: 'rim', d: 'M -3.0 -2.6 L 3.0 -2.6', strokeWidth: 1.5, opacity: 0.65 },
          ],
        },
        { kind: 'sparkle', cx: 14.6, cy: -18.2, r: 2.0, fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
      ]);
    },
  },

  /* 12. ARCADE CONTROL STICK (4-5E Monolith-Brain) ------------------------- */
  {
    id: 'arcade_joystick_prop',
    name: 'Arcade Control Stick',
    slot: 'prop',
    tagline: 'Classic red ball-top arcade stick piloting a floating monolith.',
    category: 'Earth Salvage',
    icon: 'delapouite/puzzle',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#CF453E', // Glossy cherry-red arcade ball-top stick
      secondary: '#424B58', // Retro charcoal arcade deck box
      accent: '#EBC654', // Bright yellow & cyan arcade action buttons
      stroke: INK,
    },
    swatches: [
      {
        id: 'cherry_arcade',
        name: 'Arcade Classic',
        colors: { primary: '#CF453E', secondary: '#424B58', accent: '#EBC654', stroke: INK },
      },
      {
        id: 'retro_cream',
        name: 'Famicom Cream',
        colors: { primary: '#C44542', secondary: '#EFE6D2', accent: '#428DC4', stroke: INK },
      },
      {
        id: 'cabinet_blue',
        name: 'Cabinet Blue',
        colors: { primary: '#498DC4', secondary: '#3B4252', accent: '#DF7432', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(2 -6) rotate(8)',
          children: [
            // Retro square arcade stick deck box
            { kind: 'rect', x: -9.8, y: -4.2, width: 19.6, height: 10.0, rx: 2.4, gradient: makeTone(colors.secondary, 0.2, 0.24), stroke: ink, strokeWidth: SWP },
            // Cream top faceplate panel
            { kind: 'polygon', points: '-8.2,-3.0 8.2,-3.0 9.0,1.2 -9.0,1.2', fill: '#EFE7D8', stroke: ink, strokeWidth: 1.2, skipInSilhouette: true },
            // Joystick dust washer & chrome shaft
            { kind: 'ellipse', cx: -3.2, cy: -1.0, rx: 3.0, ry: 1.4, fill: '#2B2F36', stroke: ink, strokeWidth: 1.0 },
            { kind: 'line', x1: -3.2, y1: -1.4, x2: -4.6, y2: -10.8, stroke: ink, strokeWidth: 4.0, lineCap: 'round' },
            { kind: 'line', x1: -3.2, y1: -1.4, x2: -4.6, y2: -10.8, stroke: '#D4DCE4', strokeWidth: 2.0, lineCap: 'round' },
            // Glossy cherry-red arcade ball-top!
            { kind: 'circle', cx: -4.8, cy: -12.6, r: 4.2, radialGradient: makePlushOrb(colors.primary, 0.36, 0.22), stroke: ink, strokeWidth: 2.0 },
            // Two bright arcade smash buttons on the right of the deck
            { kind: 'ellipse', cx: 3.2, cy: -1.2, rx: 2.2, ry: 1.3, fill: colors.accent, stroke: ink, strokeWidth: 1.15 },
            { kind: 'ellipse', cx: 6.4, cy: 0.4, rx: 2.2, ry: 1.3, fill: '#55A6D4', stroke: ink, strokeWidth: 1.15 },
          ],
        },
      ]);
    },
  },

  /* 13. BRASS BICYCLE HONK-HORN (4-7 Honk-Vortex) -------------------------- */
  {
    id: 'vortex_honk_horn',
    name: 'Brass Bicycle Honk-Horn',
    slot: 'prop',
    tagline: 'Squeaky antique bulb-horn blamed for chaotic board shuffles.',
    category: 'Earth Salvage',
    icon: 'lorc/hunting-horn',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#E6B23C', // Gleaming antique brass bugle bell
      secondary: '#D44B46', // Puffy red rubber squeeze-bulb
      accent: '#FAF0B8', // Honk sound-line shine
      stroke: INK,
    },
    swatches: [
      {
        id: 'antique_honk',
        name: 'Brass & Red Bulb',
        colors: { primary: '#E6B23C', secondary: '#D44B46', accent: '#FAF0B8', stroke: INK },
      },
      {
        id: 'chrome_clown',
        name: 'Chrome & Berry',
        colors: { primary: '#CFD6DE', secondary: '#B8548A', accent: '#FFFFFF', stroke: INK },
      },
      {
        id: 'copper_toot',
        name: 'Copper & Teal',
        colors: { primary: '#C97A4B', secondary: '#4FA29A', accent: '#FAF0D2', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(2 -6) rotate(-26)',
          children: [
            // Puffy red rubber squeeze-bulb gripped in paw!
            {
              kind: 'ellipse',
              cx: -5.4,
              cy: 0.4,
              rx: 5.2,
              ry: 4.4,
              radialGradient: makePlushOrb(colors.secondary, 0.34, 0.22),
              stroke: ink,
              strokeWidth: SWP,
            },
            // Curved flaring antique brass horn bell!
            {
              kind: 'path',
              d: 'M -0.8 -1.8 C 4.2 -2.2, 8.6 -5.0, 12.2 -9.4 L 15.2 2.4 C 10.6 0.4, 5.2 1.0, -0.4 2.4 Z',
              gradient: makeTone(colors.primary, 0.28, 0.22),
              stroke: ink,
              strokeWidth: SWP,
            },
            // Dark brass horn interior mouth oval
            { kind: 'ellipse', cx: 13.7, cy: -3.5, rx: 2.2, ry: 6.2, transform: 'rotate(-14 13.7 -3.5)', fill: darken(colors.primary, 0.36), stroke: ink, strokeWidth: 1.8 },
            // Little HONK sound-burst ticks!
            { kind: 'line', x1: 17.6, y1: -6.8, x2: 20.6, y2: -8.6, stroke: colors.accent, strokeWidth: 1.8, lineCap: 'round', skipInSilhouette: true },
            { kind: 'line', x1: 18.2, y1: -3.4, x2: 21.4, y2: -3.4, stroke: colors.accent, strokeWidth: 1.8, lineCap: 'round', skipInSilhouette: true },
            { kind: 'line', x1: 17.6, y1: 0.0, x2: 20.4, y2: 1.6, stroke: colors.accent, strokeWidth: 1.8, lineCap: 'round', skipInSilhouette: true },
            { kind: 'rim', d: 'M 2.0 -1.2 Q 6.4 -2.8 10.0 -5.6', strokeWidth: 1.4, opacity: 0.72 },
          ],
        },
      ]);
    },
  },

  /* 14. SUPREME PRISM BATON (5-5 All the Brains) --------------------------- */
  {
    id: 'scepter_of_nshapes',
    name: 'Supreme Prism Baton',
    slot: 'prop',
    tagline: 'Mothership royal baton topped with spinning Circle, Triangle & Bolt.',
    category: 'NShapes Game',
    icon: 'delapouite/prism',
    free: true,
    physics: 'floating',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#EBC24C', // Ornate gilded Mothership baton shaft
      secondary: NSHAPES_BLUE, // Floating Blue Triangle gem
      accent: NSHAPES_PINK, // Floating Pink Bolt gem
      stroke: INK,
    },
    swatches: [
      {
        id: 'supreme_tri_prism',
        name: 'Tri-Pattern Royal',
        colors: { primary: '#EBC24C', secondary: NSHAPES_BLUE, accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'astral_platinum',
        name: 'Astral Platinum',
        colors: { primary: '#CFD6DE', secondary: '#45A2DB', accent: '#C6528C', stroke: INK },
      },
      {
        id: 'cosmic_rose',
        name: 'Nebula Rose',
        colors: { primary: '#DF9B68', secondary: '#67C4B8', accent: '#9B6EC4', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -2.4, y2: 5.8, stroke: ink, strokeWidth: 4.8, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: -2.4, y2: 5.8, stroke: colors.primary, strokeWidth: 2.5, lineCap: 'round' },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Glowing celestial radial halo at the baton crown
        {
          kind: 'circle',
          cx: 7.4,
          cy: -18.2,
          r: 10.4,
          radialGradient: {
            cx: 0.5,
            cy: 0.5,
            r: 0.5,
            stops: [
              { offset: 0, color: colors.primary, opacity: 0.44 },
              { offset: 0.58, color: colors.secondary, opacity: 0.18 },
              { offset: 1, color: colors.secondary, opacity: 0 },
            ],
          },
          skipInSilhouette: true,
        },
        // Gilded royal baton shaft + winged cradle finial
        { kind: 'line', x1: 0, y1: 0, x2: 5.6, y2: -13.6, stroke: ink, strokeWidth: 5.0, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: 5.6, y2: -13.6, stroke: colors.primary, strokeWidth: 2.6, lineCap: 'round' },
        {
          kind: 'path',
          d: 'M 0.6 -14.8 Q 6.4 -10.8 12.0 -13.6',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.2,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M 0.6 -14.8 Q 6.4 -10.8 12.0 -13.6',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.2,
          lineCap: 'round',
        },
        // Three floating glowing NShapes gems orbiting the royal finial!
        // Top-left: Orange Circle
        { kind: 'circle', cx: 2.2, cy: -18.8, r: 3.1, radialGradient: makePlushOrb(NSHAPES_ORANGE, 0.36, 0.18), stroke: ink, strokeWidth: 1.5 },
        // Top-center: Blue Triangle
        triShapeTriangle(8.2, -23.4, 3.4, colors.secondary, ink, 1.45),
        // Right: Pink Bolt
        triShapeBolt(12.2, -17.0, 3.4, colors.accent, ink, 1.3),
        { kind: 'sparkle', cx: 7.4, cy: -17.4, r: 2.0, fill: HIGHLIGHT, skipInSilhouette: true },
      ]);
    },
  },

  /* 15. TWIN-BELL ALARM SCEPTER (5-5 Chrono-Architect Zero) ---------------- */
  {
    id: 'retro_alarm_staff',
    name: 'Twin-Bell Alarm Scepter',
    slot: 'prop',
    tagline: 'Giant ringing retro red twin-bell alarm clock mounted on a brass staff.',
    category: 'Earth Salvage',
    icon: 'delapouite/alarm-clock',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'urgent_sweat',
    defaultColors: {
      primary: '#C9443C', // Giant cherry-red vintage twin-bell alarm clock
      secondary: '#E6B84C', // Golden brass clock-hand staff & bells
      accent: '#FAF4E2', // Classic ivory clock face
      stroke: INK,
    },
    swatches: [
      {
        id: 'cherry_alarm',
        name: 'Cherry Alarm',
        colors: { primary: '#C9443C', secondary: '#E6B84C', accent: '#FAF4E2', stroke: INK },
      },
      {
        id: 'mint_retro_clock',
        name: '1950s Mint Clock',
        colors: { primary: '#63A89E', secondary: '#E2B448', accent: '#FAF4E2', stroke: INK },
      },
      {
        id: 'cobalt_chrono',
        name: 'Cobalt Bell',
        colors: { primary: '#4978A8', secondary: '#CFD6DE', accent: '#FAF4E2', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -2.2, y2: 5.6, stroke: ink, strokeWidth: 4.8, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: -2.2, y2: 5.6, stroke: colors.secondary, strokeWidth: 2.5, lineCap: 'round' },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Golden brass clock-hand staff
        { kind: 'line', x1: 0, y1: 0, x2: 5.2, y2: -12.4, stroke: ink, strokeWidth: 4.8, lineCap: 'round' },
        { kind: 'line', x1: 0, y1: 0, x2: 5.2, y2: -12.4, stroke: colors.secondary, strokeWidth: 2.5, lineCap: 'round' },
        {
          kind: 'group',
          transform: 'translate(7.4 -17.4) rotate(12)',
          children: [
            // Twin brass ringing bells perched on top of the alarm clock!
            { kind: 'circle', cx: -5.4, cy: -6.2, r: 3.1, radialGradient: makePlushOrb(colors.secondary, 0.34, 0.2), stroke: ink, strokeWidth: 1.7 },
            { kind: 'circle', cx: 5.4, cy: -6.2, r: 3.1, radialGradient: makePlushOrb(colors.secondary, 0.34, 0.2), stroke: ink, strokeWidth: 1.7 },
            // Little hammer clapper between bells
            { kind: 'line', x1: 0, y1: -5.8, x2: 0, y2: -9.0, stroke: ink, strokeWidth: 2.0 },
            { kind: 'circle', cx: 0, cy: -9.2, r: 1.4, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
            // Big cherry-red clock housing
            { kind: 'circle', cx: 0, cy: 0, r: 7.4, gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: SWP },
            // Crisp ivory clock face + bold hands at 10:10!
            { kind: 'circle', cx: 0, cy: 0, r: 5.3, fill: colors.accent, stroke: ink, strokeWidth: 1.3, skipInSilhouette: true },
            { kind: 'path', d: 'M -2.8 -2.0 L 0 0 L 3.0 -2.6', fill: 'none', stroke: ink, strokeWidth: 1.65, lineCap: 'round', lineJoin: 'round', skipInSilhouette: true },
            { kind: 'circle', cx: 0, cy: 0, r: 1.0, fill: colors.primary, skipInSilhouette: true },
            // Cartoon vibration ringing arcs around both bells!
            { kind: 'path', d: 'M -9.8 -8.2 Q -10.4 -6.0 -9.0 -4.2 M 9.8 -8.2 Q 10.4 -6.0 9.0 -4.2', fill: 'none', stroke: colors.secondary, strokeWidth: 1.4, lineCap: 'round', skipInSilhouette: true },
          ],
        },
      ]);
    },
  },
];
