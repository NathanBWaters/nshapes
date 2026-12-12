import { CosmeticItemDef, RigShapeSpec } from '../types';
import {
  capeGroup,
  HIGHLIGHT,
  INK,
  lighten,
  makePlushOrb,
  makeTone,
  neckClaspGroup,
  NSHAPES_BLUE,
  NSHAPES_ORANGE,
  NSHAPES_PINK,
  SW,
  triShapeBolt,
  triShapeTriangle,
} from './shading';

/* -------------------------------------------------------------------------- */
/* 14 New Alien Invasion Capes & Back Bling (Game / Alien Tech / Salvage)     */
/* Local (0,0) = center-back (50, 58); spans wide x in [-44, 44] behind body  */
/* -------------------------------------------------------------------------- */

export const ALIEN_CAPES: readonly CosmeticItemDef[] = [
  /* 1. POLKA-DOT BED-SHEET CAPE (1-1 Scout Bloop) -------------------------- */
  {
    id: 'pajama_cape_blanket',
    name: 'Polka-Dot Bed-Sheet Cape',
    slot: 'cape',
    tagline: 'Clothespin-fastened Earth blanket revered as regal sleepwear.',
    category: 'Earth Salvage',
    icon: 'lorc/fluffy-cloud',
    free: true,
    physics: 'flowing',
    previewEmotion: 'sleepy_doze',
    defaultColors: {
      primary: '#FBF0DC', // Cozy cream cotton bed-sheet
      secondary: '#DF6F54', // Cheerful coral polka dots
      accent: '#C49660', // Classic wooden laundry clothespin
      stroke: INK,
    },
    swatches: [
      {
        id: 'coral_dots',
        name: 'Coral Polka-Dot',
        colors: { primary: '#FBF0DC', secondary: '#DF6F54', accent: '#C49660', stroke: INK },
      },
      {
        id: 'sky_stars_sheet',
        name: 'Sky Naptime',
        colors: { primary: '#F3F6FA', secondary: '#6997C4', accent: '#C49660', stroke: INK },
      },
      {
        id: 'mint_quilt',
        name: 'Mint Blanket',
        colors: { primary: '#F4F8EE', secondary: '#6BA684', accent: '#B88454', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Wide billowing cozy blanket sheet framing both flanks
        {
          kind: 'path',
          d: 'M -18.0 -2.0 C -28.0 2.0, -39.5 11.4, -42.5 23.8 C -38.0 28.4, -27.0 29.4, -17.0 27.8 C -6.0 26.2, 6.0 26.2, 17.0 27.8 C 27.0 29.4, 38.0 28.4, 42.5 23.8 C 39.5 11.4, 28.0 2.0, 18.0 -2.0 Q 0 1.4 -18.0 -2.0 Z',
          gradient: makeTone(colors.primary, 0.08, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        // Cheerful coral polka dots across both exposed flanks!
        { kind: 'circle', cx: -32.2, cy: 13.8, r: 3.1, fill: colors.secondary, opacity: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: -25.4, cy: 22.0, r: 2.8, fill: colors.secondary, opacity: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: -37.2, cy: 22.6, r: 2.3, fill: colors.secondary, opacity: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: 32.2, cy: 13.8, r: 3.1, fill: colors.secondary, opacity: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: 25.4, cy: 22.0, r: 2.8, fill: colors.secondary, opacity: 0.9, skipInSilhouette: true },
        { kind: 'circle', cx: 37.2, cy: 22.6, r: 2.3, fill: colors.secondary, opacity: 0.9, skipInSilhouette: true },
        // Cozy stitched blanket hem line
        {
          kind: 'path',
          d: 'M -40.2 21.8 C -34.0 25.8, -25.0 26.0, -16.8 25.0 M 16.8 25.0 C 25.0 26.0, 34.0 25.8, 40.2 21.8',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.5,
          dashArray: '2.4 2.0',
          skipInSilhouette: true,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      // Snug blanket collar fastened with a hilarious wooden clothespin right under the chin!
      return neckClaspGroup(sockets, [
        {
          kind: 'path',
          d: 'M -15.2 -1.4 C -8.2 2.4, 8.2 2.4, 15.2 -1.4 L 14.4 1.4 C 7.6 4.8, -7.6 4.8, -14.4 1.4 Z',
          gradient: makeTone(colors.primary, 0.08, 0.16),
          stroke: ink,
          strokeWidth: 1.7,
        },
        // Wooden laundry clothespin clipped diagonally across center knot!
        {
          kind: 'group',
          transform: 'translate(0 2.4) rotate(-18)',
          children: [
            { kind: 'rect', x: -5.4, y: -1.6, width: 10.8, height: 3.2, rx: 1.1, gradient: makeTone(colors.accent, 0.2, 0.22), stroke: ink, strokeWidth: 1.4 },
            { kind: 'line', x1: -4.4, y1: 0, x2: 4.4, y2: 0, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
            { kind: 'circle', cx: 0, cy: 0, r: 1.1, fill: '#B6C0CA', stroke: ink, strokeWidth: 0.8 },
          ],
        },
      ]);
    },
  },

  /* 2. STICKY PIÑATA PACK (1-2 Poko-Spike) --------------------------------- */
  {
    id: 'pinata_confetti_pack',
    name: 'Sticky Piñata Pack',
    slot: 'cape',
    tagline: 'Striped mini-piñata backpack bursting with colorful paper stars.',
    category: 'NShapes Game',
    icon: 'delapouite/pinata',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Festive orange paper fringe
      secondary: NSHAPES_BLUE, // Festive blue paper fringe
      accent: NSHAPES_PINK, // Festive berry pink fringe & stars
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_pinata',
        name: 'Fiesta Tri-Color',
        colors: { primary: NSHAPES_ORANGE, secondary: NSHAPES_BLUE, accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'pastel_fiesta',
        name: 'Pastel Party',
        colors: { primary: '#E89B4C', secondary: '#67B8C4', accent: '#DF7A9A', stroke: INK },
      },
      {
        id: 'sunny_confetti',
        name: 'Sunny Confetti',
        colors: { primary: '#EBC654', secondary: '#66A678', accent: '#D96452', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Wide festive star-pointed piñata backpack peeking prominently behind BOTH shoulders!
        {
          kind: 'polygon',
          points: '-32,-6 -22,-2 -30,8 -42,10 -34,18 -38,26 -22,22 22,22 38,26 34,18 42,10 30,8 22,-2 32,-6 18,-2 -18,-2',
          gradient: makeTone(colors.primary, 0.16, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Colorful crepe-paper fiesta stripe bands across the exposed flanks
        { kind: 'line', x1: -37.0, y1: 11.2, x2: -22.0, y2: 11.2, stroke: colors.secondary, strokeWidth: 3.4, skipInSilhouette: true },
        { kind: 'line', x1: 22.0, y1: 11.2, x2: 37.0, y2: 11.2, stroke: colors.secondary, strokeWidth: 3.4, skipInSilhouette: true },
        { kind: 'line', x1: -34.0, y1: 17.6, x2: -20.0, y2: 17.6, stroke: colors.accent, strokeWidth: 3.4, skipInSilhouette: true },
        { kind: 'line', x1: 20.0, y1: 17.6, x2: 34.0, y2: 17.6, stroke: colors.accent, strokeWidth: 3.4, skipInSilhouette: true },
        // Spilling paper confetti stars bursting off both top corners!
        { kind: 'star', cx: -39.5, cy: -1.5, outer: 3.5, inner: 1.5, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.0 },
        { kind: 'star', cx: 39.5, cy: -1.5, outer: 3.5, inner: 1.5, tips: 5, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
        { kind: 'star', cx: -43.0, cy: 17.5, outer: 2.8, inner: 1.25, tips: 5, fill: '#F5D658', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        { kind: 'star', cx: 43.0, cy: 17.5, outer: 2.8, inner: 1.25, tips: 5, fill: '#F5D658', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        { kind: 'path', d: 'M -13.2 -0.6 C -14.8 4.2, -13.8 8.0, -10.2 9.8', fill: 'none', stroke: ink, strokeWidth: 4.0 },
        { kind: 'path', d: 'M -13.2 -0.6 C -14.8 4.2, -13.8 8.0, -10.2 9.8', fill: 'none', stroke: colors.secondary, strokeWidth: 2.0 },
        { kind: 'path', d: 'M 13.2 -0.6 C 14.8 4.2, 13.8 8.0, 10.2 9.8', fill: 'none', stroke: ink, strokeWidth: 4.0 },
        { kind: 'path', d: 'M 13.2 -0.6 C 14.8 4.2, 13.8 8.0, 10.2 9.8', fill: 'none', stroke: colors.secondary, strokeWidth: 2.0 },
      ]);
    },
  },

  /* 3. TRACTOR-BEAM SHIMMER CAPE (1-6 Prism-Wing Zyl) ---------------------- */
  {
    id: 'tractor_beam_cape',
    name: 'Tractor-Beam Shimmer Cape',
    slot: 'cape',
    tagline: 'Translucent mint UFO beam mantle speckled with tiny floating stars.',
    category: 'Alien Tech',
    icon: 'lorc/beam-wake',
    free: true,
    physics: 'floating',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: '#6ECFC2', // Glowing pastel UFO tractor-beam mint
      secondary: '#D4FAF2', // Luminous tractor-beam inner shimmer rings
      accent: '#F5D658', // Tiny floating abducted golden stars
      stroke: INK,
    },
    swatches: [
      {
        id: 'ufo_mint_beam',
        name: 'Abduction Mint',
        colors: { primary: '#6ECFC2', secondary: '#D4FAF2', accent: '#F5D658', stroke: INK },
      },
      {
        id: 'nebula_rose_beam',
        name: 'Rose Tractor',
        colors: { primary: '#DF8CB0', secondary: '#FCE2EE', accent: '#F8DF8A', stroke: INK },
      },
      {
        id: 'sky_tractor',
        name: 'Sky Beam',
        colors: { primary: '#6DB8DF', secondary: '#DCF3FC', accent: '#F5D658', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Wide luminous conical UFO tractor-beam mantle flaring out symmetrically!
        {
          kind: 'path',
          d: 'M -17.0 -2.0 L -43.5 25.0 Q 0 32.0 43.5 25.0 L 17.0 -2.0 Q 0 1.4 -17.0 -2.0 Z',
          gradient: makeTone(colors.primary, 0.28, 0.14),
          opacity: 0.82,
          stroke: ink,
          strokeWidth: SW,
        },
        // Glowing horizontal tractor-beam pulse arcs sweeping across both flanks
        { kind: 'path', d: 'M -31.0 11.4 Q 0 17.2 31.0 11.4', fill: 'none', stroke: colors.secondary, strokeWidth: 2.2, opacity: 0.85, skipInSilhouette: true },
        { kind: 'path', d: 'M -37.8 19.2 Q 0 25.4 37.8 19.2', fill: 'none', stroke: colors.secondary, strokeWidth: 2.0, opacity: 0.8, skipInSilhouette: true },
        // Floating abducted mini stars & NShapes triangles hovering inside the beam!
        { kind: 'star', cx: -32.4, cy: 17.0, outer: 3.0, inner: 1.35, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        { kind: 'star', cx: 34.0, cy: 14.2, outer: 2.8, inner: 1.25, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        triShapeTriangle(-27.0, 23.6, 2.3, colors.secondary, ink, 0.85),
        triShapeTriangle(29.0, 22.8, 2.3, colors.secondary, ink, 0.85),
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        {
          kind: 'path',
          d: 'M -15.0 -1.2 Q 0 3.0 15.0 -1.2 L 14.2 1.4 Q 0 5.0 -14.2 1.4 Z',
          gradient: makeTone(colors.primary, 0.24, 0.16),
          stroke: ink,
          strokeWidth: 1.6,
        },
        // Tiny silver UFO emitter clasp under chin
        { kind: 'ellipse', cx: 0, cy: 2.4, rx: 3.4, ry: 1.6, fill: '#CFD6DE', stroke: ink, strokeWidth: 1.2 },
        { kind: 'circle', cx: 0, cy: 2.4, r: 0.9, fill: colors.accent, skipInSilhouette: true },
      ]);
    },
  },

  /* 4. BUZZ-DRONE HOLO WINGS (1-9 Buzz-Fuzz) ------------------------------- */
  {
    id: 'hive_wing_pack',
    name: 'Buzz-Drone Holo Wings',
    slot: 'cape',
    tagline: 'Iridescent geometric honeycomb alien wings vibrating with hum.',
    category: 'Alien Tech',
    icon: 'lorc/bee',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#EBC254', // Warm translucent honey-amber wings
      secondary: '#A5E6CE', // Mint holographic hex inner sheen
      accent: '#C47C2C', // Honeycomb grid ribs
      stroke: INK,
    },
    swatches: [
      {
        id: 'honey_holo',
        name: 'Honey Holo',
        colors: { primary: '#EBC254', secondary: '#A5E6CE', accent: '#C47C2C', stroke: INK },
      },
      {
        id: 'cyber_wasp',
        name: 'Sky Drone',
        colors: { primary: '#78C2DF', secondary: '#F2E2A4', accent: '#3D7A9C', stroke: INK },
      },
      {
        id: 'rose_buzz',
        name: 'Orchid Drone',
        colors: { primary: '#DF8CB0', secondary: '#BCEAE4', accent: '#964B6C', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Upper geometric hexagonal buzz-drone wings fanning wide to ±44!
        {
          kind: 'polygon',
          points: '-16,2 -28,-12 -43,-8 -45,2 -35,10 -18,9',
          gradient: makeTone(colors.primary, 0.28, 0.14),
          opacity: 0.88,
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'polygon',
          points: '16,2 28,-12 43,-8 45,2 35,10 18,9',
          gradient: makeTone(colors.primary, 0.28, 0.14),
          opacity: 0.88,
          stroke: ink,
          strokeWidth: SW,
        },
        // Lower smaller translucent mint stabilizer wings
        {
          kind: 'polygon',
          points: '-18,10 -36,12 -39,20 -29,24 -18,16',
          gradient: makeTone(colors.secondary, 0.24, 0.14),
          opacity: 0.86,
          stroke: ink,
          strokeWidth: 2.1,
        },
        {
          kind: 'polygon',
          points: '18,10 36,12 39,20 29,24 18,16',
          gradient: makeTone(colors.secondary, 0.24, 0.14),
          opacity: 0.86,
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Crisp geometric honeycomb rib lines on both upper wings
        {
          kind: 'path',
          d: 'M -24 -2 L -32 -5 L -37 0 L -32 5 L -24 3 Z M 24 -2 L 32 -5 L 37 0 L 32 5 L 24 3 Z',
          fill: colors.secondary,
          opacity: 0.52,
          stroke: colors.accent,
          strokeWidth: 1.3,
          skipInSilhouette: true,
        },
        { kind: 'rim', d: 'M -28 -9 L -40 -6 M 28 -9 L 40 -6', strokeWidth: 1.5, opacity: 0.72 },
      ]);
    },
  },

  /* 5. CHRONO-SHARD HOURGLASS PACK (2-1 Snooze-Jar) ------------------------ */
  {
    id: 'time_hourglass_pack',
    name: 'Chrono-Shard Hourglass Pack',
    slot: 'cape',
    tagline: 'Twin brass-and-cyan sandglasses brimming with stolen seconds.',
    category: 'NShapes Game',
    icon: 'lorc/hourglass',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#CFA042', // Antique brass twin hourglass frame
      secondary: '#76C8E8', // Sparkling sky-cyan chrono sand
      accent: '#FAF2DA', // Frosted glass cylinder gleam
      stroke: INK,
    },
    swatches: [
      {
        id: 'chrono_brass',
        name: 'Chrono Brass',
        colors: { primary: '#CFA042', secondary: '#76C8E8', accent: '#FAF2DA', stroke: INK },
      },
      {
        id: 'starlight_sand',
        name: 'Starlight Sand',
        colors: { primary: '#9EA8B4', secondary: '#C494E0', accent: '#F4F2FA', stroke: INK },
      },
      {
        id: 'amber_sands',
        name: 'Desert Amber',
        colors: { primary: '#B87642', secondary: '#F2CA66', accent: '#FAF4E4', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const makeGlass = (cx: number): readonly RigShapeSpec[] => [
        // Top & bottom brass endcaps
        { kind: 'rect', x: cx - 7.4, y: -5.2, width: 14.8, height: 3.4, rx: 1.3, gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: 1.9 },
        { kind: 'rect', x: cx - 7.4, y: 18.6, width: 14.8, height: 3.4, rx: 1.3, gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: 1.9 },
        // Pinched glass hourglass bulb
        {
          kind: 'path',
          d: `M ${cx - 5.6} -1.8 L ${cx + 5.6} -1.8 C ${cx + 5.4} 3.6, ${cx + 1.8} 6.6, ${cx + 1.4} 8.4 C ${cx + 1.8} 10.2, ${cx + 5.4} 13.2, ${cx + 5.6} 18.6 L ${cx - 5.6} 18.6 C ${cx - 5.4} 13.2, ${cx - 1.8} 10.2, ${cx - 1.4} 8.4 C ${cx - 1.8} 6.6, ${cx - 5.4} 3.6, ${cx - 5.6} -1.8 Z`,
          fill: colors.accent,
          opacity: 0.72,
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Glowing cyan chrono sand filling top & trickling into lower mound!
        { kind: 'polygon', points: `${cx - 4.0},1.4 ${cx + 4.0},1.4 ${cx},7.4`, fill: colors.secondary, skipInSilhouette: true },
        { kind: 'path', d: `M ${cx - 4.6} 18.2 Q ${cx} 11.4 ${cx + 4.6} 18.2 Z`, fill: colors.secondary, skipInSilhouette: true },
        { kind: 'line', x1: cx, y1: 7.4, x2: cx, y2: 14.2, stroke: colors.secondary, strokeWidth: 1.3, dashArray: '1.2 1.2', skipInSilhouette: true },
      ];

      return capeGroup(sockets, [...makeGlass(-32.0), ...makeGlass(32.0)]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        { kind: 'line', x1: -11.4, y1: -0.6, x2: -9.6, y2: 8.2, stroke: ink, strokeWidth: 3.6 },
        { kind: 'line', x1: -11.4, y1: -0.6, x2: -9.6, y2: 8.2, stroke: colors.primary, strokeWidth: 1.8 },
        { kind: 'line', x1: 11.4, y1: -0.6, x2: 9.6, y2: 8.2, stroke: ink, strokeWidth: 3.6 },
        { kind: 'line', x1: 11.4, y1: -0.6, x2: 9.6, y2: 8.2, stroke: colors.primary, strokeWidth: 1.8 },
      ]);
    },
  },

  /* 6. GROOVY LAVA-LAMP PACK (3-1 Cinder-Dish) ----------------------------- */
  {
    id: 'lava_lamp_pack',
    name: 'Groovy Lava-Lamp Pack',
    slot: 'cape',
    tagline: 'Vintage glass lava lamp bubbling with floating orange & pink blobs.',
    category: 'Earth Salvage',
    icon: 'lorc/fizzing-flask',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Groovy floating tangerine wax blobs
      secondary: '#C95488', // Retro berry-pink lava liquid
      accent: '#C9D2DC', // Brushed silver 1970s cone caps
      stroke: INK,
    },
    swatches: [
      {
        id: 'groovy_sunset',
        name: 'Groovy Sunset',
        colors: { primary: NSHAPES_ORANGE, secondary: '#C95488', accent: '#C9D2DC', stroke: INK },
      },
      {
        id: 'retro_aqua',
        name: 'Aqua Disco',
        colors: { primary: '#EBC654', secondary: '#4EA2B5', accent: '#D4DCE4', stroke: INK },
      },
      {
        id: 'violet_boogie',
        name: 'Violet Haze',
        colors: { primary: '#76C8A6', secondary: '#7B549E', accent: '#D4DCE4', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const makeLamp = (cx: number): readonly RigShapeSpec[] => [
        // Tapered glass groovy lava-lamp vessel
        {
          kind: 'polygon',
          points: `${cx - 3.6},-6.4 ${cx + 3.6},-6.4 ${cx + 7.2},12.2 ${cx - 7.2},12.2`,
          gradient: makeTone(lighten(colors.secondary, 0.25), 0.24, 0.14),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Silver conical cap & base pedestal
        {
          kind: 'polygon',
          points: `${cx - 2.4},-10.8 ${cx + 2.4},-10.8 ${cx + 3.8},-6.0 ${cx - 3.8},-6.0`,
          gradient: makeTone(colors.accent, 0.26, 0.2),
          stroke: ink,
          strokeWidth: 1.8,
        },
        {
          kind: 'polygon',
          points: `${cx - 7.2},12.0 ${cx + 7.2},12.0 ${cx + 4.4},18.0 ${cx + 6.8},22.6 ${cx - 6.8},22.6 ${cx - 4.4},18.0`,
          gradient: makeTone(colors.accent, 0.22, 0.24),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Floating warm orange wax blobs hovering inside glass!
        { kind: 'ellipse', cx: cx - 0.8, cy: 0.4, rx: 2.6, ry: 3.1, radialGradient: makePlushOrb(colors.primary, 0.34, 0.18), skipInSilhouette: true },
        { kind: 'ellipse', cx: cx + 1.8, cy: 7.4, rx: 3.2, ry: 2.6, radialGradient: makePlushOrb(colors.primary, 0.34, 0.18), skipInSilhouette: true },
        { kind: 'circle', cx: cx - 1.6, cy: -3.2, r: 1.4, fill: colors.primary, skipInSilhouette: true },
        { kind: 'rim', d: `M ${cx - 4.6} 8.4 L ${cx - 2.8} -3.2`, strokeWidth: 1.5, opacity: 0.72 },
      ];

      return capeGroup(sockets, [...makeLamp(-32.5), ...makeLamp(32.5)]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        { kind: 'path', d: 'M -13.0 -0.6 C -14.6 4.0, -13.4 8.0, -10.0 9.6', fill: 'none', stroke: ink, strokeWidth: 4.0 },
        { kind: 'path', d: 'M -13.0 -0.6 C -14.6 4.0, -13.4 8.0, -10.0 9.6', fill: 'none', stroke: colors.accent, strokeWidth: 2.0 },
        { kind: 'path', d: 'M 13.0 -0.6 C 14.6 4.0, 13.4 8.0, 10.0 9.6', fill: 'none', stroke: ink, strokeWidth: 4.0 },
        { kind: 'path', d: 'M 13.0 -0.6 C 14.6 4.0, 13.4 8.0, 10.0 9.6', fill: 'none', stroke: colors.accent, strokeWidth: 2.0 },
      ]);
    },
  },

  /* 7. FOG-LANTERN MIST CAPE (3-7 Tunnel-Bore) ----------------------------- */
  {
    id: 'fog_cloak_shawl',
    name: 'Fog-Lantern Mist Cape',
    slot: 'cape',
    tagline: 'Starry twilight cloak hemmed with tiny glowing golden lanterns.',
    category: 'NShapes Game',
    icon: 'lorc/lantern-flame',
    free: true,
    physics: 'flowing',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#4B488A', // Smoky twilight indigo mist cloak
      secondary: '#E8A83C', // Warm amber Fog-Lantern glow
      accent: '#B5BEF0', // Soft mist filigree & card outlines
      stroke: INK,
    },
    swatches: [
      {
        id: 'twilight_lantern',
        name: 'Twilight Lantern',
        colors: { primary: '#4B488A', secondary: '#E8A83C', accent: '#B5BEF0', stroke: INK },
      },
      {
        id: 'pine_mist',
        name: 'Forest Fog',
        colors: { primary: '#3F6466', secondary: '#F0C058', accent: '#BCE0DF', stroke: INK },
      },
      {
        id: 'velvet_dusk',
        name: 'Velvet Dusk',
        colors: { primary: '#63436E', secondary: '#EEB55A', accent: '#E4C8ED', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Swirling twilight mist shawl flaring symmetrically past both shoulders!
        {
          kind: 'path',
          d: 'M -18.0 -2.0 C -30.0 1.6, -42.0 10.8, -43.5 23.2 C -38.0 27.6, -28.0 29.4, -18.0 27.6 C -6.5 25.8, 6.5 25.8, 18.0 27.6 C 28.0 29.4, 38.0 27.6, 43.5 23.2 C 42.0 10.8, 30.0 1.6, 18.0 -2.0 Q 0 1.2 -18.0 -2.0 Z',
          gradient: makeTone(colors.primary, 0.16, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Swirling mist curl lines & tiny face-down card outlines on flanks
        {
          kind: 'path',
          d: 'M -37.2 14.2 Q -31.0 10.6 -26.4 14.4 M 37.2 14.2 Q 31.0 10.6 26.4 14.4',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.5,
          opacity: 0.72,
          skipInSilhouette: true,
        },
        // Miniature glowing amber Fog Lantern charms dangling off BOTH lower hem corners!
        { kind: 'circle', cx: -35.8, cy: 23.0, r: 4.8, fill: colors.secondary, opacity: 0.25, skipInSilhouette: true },
        { kind: 'rect', x: -38.2, y: 19.6, width: 4.8, height: 6.4, rx: 1.6, radialGradient: makePlushOrb(colors.secondary, 0.44, 0.18), stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: 35.8, cy: 23.0, r: 4.8, fill: colors.secondary, opacity: 0.25, skipInSilhouette: true },
        { kind: 'rect', x: 33.4, y: 19.6, width: 4.8, height: 6.4, rx: 1.6, radialGradient: makePlushOrb(colors.secondary, 0.44, 0.18), stroke: ink, strokeWidth: 1.5 },
        // Twinkling mist stars
        { kind: 'sparkle', cx: -29.0, cy: 8.6, r: 2.0, fill: colors.secondary, skipInSilhouette: true },
        { kind: 'sparkle', cx: 29.0, cy: 8.6, r: 2.0, fill: colors.secondary, skipInSilhouette: true },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        {
          kind: 'path',
          d: 'M -15.0 -1.2 Q 0 3.0 15.0 -1.2 L 14.2 1.4 Q 0 5.0 -14.2 1.4 Z',
          gradient: makeTone(colors.primary, 0.18, 0.2),
          stroke: ink,
          strokeWidth: 1.65,
        },
        { kind: 'rect', x: -2.2, y: 0.4, width: 4.4, height: 5.2, rx: 1.4, radialGradient: makePlushOrb(colors.secondary, 0.4, 0.18), stroke: ink, strokeWidth: 1.2 },
      ]);
    },
  },

  /* 8. NEBULA INK-CLOUD MANTLE (3-8E Ink-Nebula) --------------------------- */
  {
    id: 'ink_cloud_cape',
    name: 'Nebula Ink-Cloud Mantle',
    slot: 'cape',
    tagline: 'Sparkly violet space-ink cloak speckled with hidden face-down cards.',
    category: 'Alien Tech',
    icon: 'lorc/star-swirl',
    free: true,
    physics: 'floating',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#59337A', // Deep velvet space-ink violet
      secondary: '#BF92E8', // Luminous nebula lilac wisps
      accent: '#F5DA68', // Stardust specks & card "?" glints
      stroke: INK,
    },
    swatches: [
      {
        id: 'nebula_ink',
        name: 'Nebula Ink',
        colors: { primary: '#59337A', secondary: '#BF92E8', accent: '#F5DA68', stroke: INK },
      },
      {
        id: 'abyssal_teal',
        name: 'Deep Space Teal',
        colors: { primary: '#2F5566', secondary: '#82D4DC', accent: '#F5DA68', stroke: INK },
      },
      {
        id: 'cosmic_berry',
        name: 'Cosmic Berry',
        colors: { primary: '#75345C', secondary: '#EC9EC6', accent: '#FAF0B8', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Scalloped billowing space-ink cloud silhouette!
        {
          kind: 'path',
          d: 'M -18.0 -2.0 C -26.0 -6.0, -37.0 -2.0, -39.0 6.0 C -45.0 10.0, -45.0 21.0, -36.5 25.0 C -31.0 29.5, -22.0 29.0, -16.0 26.0 L 16.0 26.0 C 22.0 29.0, 31.0 29.5, 36.5 25.0 C 45.0 21.0, 45.0 10.0, 39.0 6.0 C 37.0 -2.0, 26.0 -6.0, 18.0 -2.0 Z',
          gradient: makeTone(colors.primary, 0.18, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Tiny floating mystery face-down NShapes cards tucked into the nebula clouds!
        { kind: 'rect', x: -37.2, y: 11.4, width: 6.4, height: 8.6, rx: 1.2, transform: 'rotate(-14 -34.0 15.7)', fill: colors.secondary, stroke: ink, strokeWidth: 1.3 },
        { kind: 'circle', cx: -34.0, cy: 15.7, r: 1.5, fill: colors.accent, skipInSilhouette: true },
        { kind: 'rect', x: 30.8, y: 11.4, width: 6.4, height: 8.6, rx: 1.2, transform: 'rotate(14 34.0 15.7)', fill: colors.secondary, stroke: ink, strokeWidth: 1.3 },
        { kind: 'circle', cx: 34.0, cy: 15.7, r: 1.5, fill: colors.accent, skipInSilhouette: true },
        // Twinkling stardust sparkles
        { kind: 'sparkle', cx: -32.0, cy: 3.6, r: 2.3, fill: colors.accent, skipInSilhouette: true },
        { kind: 'sparkle', cx: 32.0, cy: 3.6, r: 2.3, fill: colors.accent, skipInSilhouette: true },
        { kind: 'circle', cx: -25.4, cy: 23.0, r: 1.2, fill: colors.accent, skipInSilhouette: true },
        { kind: 'circle', cx: 25.4, cy: 23.0, r: 1.2, fill: colors.accent, skipInSilhouette: true },
      ]);
    },
  },

  /* 9. HOLO-FOIL SHIMMER CAPE (4-1 Wave-Surfer Vex) ------------------------ */
  {
    id: 'holo_card_cape',
    name: 'Holo-Foil Shimmer Cape',
    slot: 'cape',
    tagline: 'Iridescent holographic playing-card cloak shimmering on every hop.',
    category: 'NShapes Game',
    icon: 'quoting/card-pickup',
    free: true,
    physics: 'floating',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: '#A8E4EE', // Pearlescent holo-cyan foil card
      secondary: '#EBC2E8', // Iridescent holo-lavender foil card
      accent: '#F5DF9A', // Golden holo-shimmer card border
      stroke: INK,
    },
    swatches: [
      {
        id: 'pearlescent_holo',
        name: 'Holo Pearlescent',
        colors: { primary: '#A8E4EE', secondary: '#EBC2E8', accent: '#F5DF9A', stroke: INK },
      },
      {
        id: 'prism_mint',
        name: 'Mint Foil',
        colors: { primary: '#A8E6CE', secondary: '#B6D4F5', accent: '#F8D49E', stroke: INK },
      },
      {
        id: 'sunset_foil',
        name: 'Sunset Foil',
        colors: { primary: '#F5C49E', secondary: '#E8A8C6', accent: '#F5E69A', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Fanned giant shimmering NShapes Holo-foil playing cards flaring symmetrically behind shoulders!
        // Left giant card
        {
          kind: 'group',
          transform: 'translate(-28 11) rotate(-26)',
          children: [
            { kind: 'rect', x: -11.0, y: -15.0, width: 22.0, height: 30.0, rx: 3.4, gradient: makeTone(colors.primary, 0.24, 0.14), stroke: ink, strokeWidth: SW },
            { kind: 'rect', x: -8.6, y: -12.6, width: 17.2, height: 25.2, rx: 2.0, fill: 'none', stroke: colors.accent, strokeWidth: 1.4, skipInSilhouette: true },
            { kind: 'line', x1: -8.0, y1: 6.0, x2: 7.0, y2: -9.0, stroke: HIGHLIGHT, strokeWidth: 2.4, opacity: 0.72, skipInSilhouette: true },
            { kind: 'circle', cx: -2.0, cy: -1.0, r: 3.4, fill: NSHAPES_ORANGE, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true },
          ],
        },
        // Right giant card
        {
          kind: 'group',
          transform: 'translate(28 11) rotate(26)',
          children: [
            { kind: 'rect', x: -11.0, y: -15.0, width: 22.0, height: 30.0, rx: 3.4, gradient: makeTone(colors.secondary, 0.24, 0.14), stroke: ink, strokeWidth: SW },
            { kind: 'rect', x: -8.6, y: -12.6, width: 17.2, height: 25.2, rx: 2.0, fill: 'none', stroke: colors.accent, strokeWidth: 1.4, skipInSilhouette: true },
            { kind: 'line', x1: -7.0, y1: 6.0, x2: 8.0, y2: -9.0, stroke: HIGHLIGHT, strokeWidth: 2.4, opacity: 0.72, skipInSilhouette: true },
            triShapeBolt(2.0, -1.0, 3.6, NSHAPES_PINK, ink, 1.0),
          ],
        },
        { kind: 'sparkle', cx: -41.0, cy: -3.0, r: 2.5, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
        { kind: 'sparkle', cx: 41.0, cy: -3.0, r: 2.5, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
      ]);
    },
  },

  /* 10. ROCKET-LOTUS THRUSTER POD (4-4 Sting-Lotus) ------------------------ */
  {
    id: 'lotus_thruster_pack',
    name: 'Rocket-Lotus Thruster Pod',
    slot: 'cape',
    tagline: 'Blooming bio-petal rocket pack with cozy amber flame jets.',
    category: 'Alien Tech',
    icon: 'lorc/vine-flower',
    free: true,
    physics: 'floating',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#6BC9BC', // Blooming bio-lotus teal petals
      secondary: '#E28496', // Soft rose-coral inner petals
      accent: '#E8A23C', // Cozy amber rocket thruster flames
      stroke: INK,
    },
    swatches: [
      {
        id: 'lotus_teal_rose',
        name: 'Bio-Lotus',
        colors: { primary: '#6BC9BC', secondary: '#E28496', accent: '#E8A23C', stroke: INK },
      },
      {
        id: 'orchid_thruster',
        name: 'Star Orchid',
        colors: { primary: '#A88AD4', secondary: '#E8A4B6', accent: '#F2C654', stroke: INK },
      },
      {
        id: 'sun_lotus',
        name: 'Solar Bloom',
        colors: { primary: '#E8B654', secondary: '#D97254', accent: '#78C8DF', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Wide blooming left & right lotus petals fanning behind shoulders!
        {
          kind: 'path',
          d: 'M -16 4 C -24 -10, -38 -12, -43 -2 C -45 6, -34 15, -18 13 Z',
          gradient: makeTone(colors.primary, 0.24, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M 16 4 C 24 -10, 38 -12, 43 -2 C 45 6, 34 15, 18 13 Z',
          gradient: makeTone(colors.primary, 0.24, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        // Lower rose-coral secondary lotus petals
        {
          kind: 'path',
          d: 'M -18 11 C -28 11, -39 14, -37 21 C -34 25, -24 22, -17 16 Z',
          gradient: makeTone(colors.secondary, 0.22, 0.16),
          stroke: ink,
          strokeWidth: 2.1,
        },
        {
          kind: 'path',
          d: 'M 18 11 C 28 11, 39 14, 37 21 C 34 25, 24 22, 17 16 Z',
          gradient: makeTone(colors.secondary, 0.22, 0.16),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Warm amber flame plumes puffing from left & right thruster pods!
        {
          kind: 'path',
          d: 'M -34.0 21.8 C -36.0 25.8, -32.4 29.0, -30.5 30.6 C -28.6 29.0, -26.0 25.8, -28.0 21.8 Z',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.5,
        },
        {
          kind: 'path',
          d: 'M 28.0 21.8 C 26.0 25.8, 28.6 29.0, 30.5 30.6 C 32.4 29.0, 36.0 25.8, 34.0 21.8 Z',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.5,
        },
        { kind: 'rim', d: 'M -23 0 C -29 -6, -35 -7, -39 -2 M 23 0 C 29 -6, 35 -7, 39 -2', strokeWidth: 1.5, opacity: 0.65 },
      ]);
    },
  },

  /* 11. ROTARY COMM-LINK PACK (4-7E Vault-Beav) ---------------------------- */
  {
    id: 'rotary_phone_pack',
    name: 'Rotary Comm-Link Pack',
    slot: 'cape',
    tagline: 'Mustard-yellow rotary dial phone treasured as a hyper-comm.',
    category: 'Earth Salvage',
    icon: 'lorc/satellite',
    free: true,
    physics: 'rigid',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#E2B23E', // Vintage 1970s mustard-yellow rotary telephone
      secondary: '#FAF3DC', // Cream number-wheel finger holes
      accent: '#4E5866', // Coiled cord & brass cradle forks
      stroke: INK,
    },
    swatches: [
      {
        id: 'mustard_rotary',
        name: 'Mustard 1974',
        colors: { primary: '#E2B23E', secondary: '#FAF3DC', accent: '#4E5866', stroke: INK },
      },
      {
        id: 'avocado_rotary',
        name: 'Avocado Dial',
        colors: { primary: '#7B9B64', secondary: '#FAF3DC', accent: '#465242', stroke: INK },
      },
      {
        id: 'cherry_hotline',
        name: 'Red Hotline',
        colors: { primary: '#C44A42', secondary: '#FAF3DC', accent: '#3B3432', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Classic curved vintage handset perched horizontally wide across top of shoulders!
        {
          kind: 'path',
          d: 'M -39.0 -4.8 C -39.0 -11.4, -29.0 -12.0, -25.0 -7.2 L 25.0 -7.2 C 29.0 -12.0, 39.0 -11.4, 39.0 -4.8 C 39.0 0.4, 31.0 1.4, 27.6 -2.6 L -27.6 -2.6 C -31.0 1.4, -39.0 0.4, -39.0 -4.8 Z',
          gradient: makeTone(colors.primary, 0.22, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Chunky mustard phone chassis peeking cleanly on both left & right sides
        {
          kind: 'rect',
          x: -35.0,
          y: 0.4,
          width: 70.0,
          height: 22.0,
          rx: 6.4,
          gradient: makeTone(colors.primary, 0.16, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Mini rotary finger-wheel peeking on the right side flank
        { kind: 'circle', cx: 31.8, cy: 12.2, r: 5.4, fill: colors.secondary, stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: 31.8, cy: 12.2, r: 2.0, fill: colors.primary, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        // Curly spring telephone cord spiraling off the left flank!
        {
          kind: 'path',
          d: 'M -35.0 -1.0 C -41.5 1.8, -42.5 5.4, -36.5 7.4 C -42.0 9.6, -42.5 13.8, -36.5 15.8 C -41.5 17.8, -40.5 21.6, -34.0 21.0',
          fill: 'none',
          stroke: ink,
          strokeWidth: 3.4,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M -35.0 -1.0 C -41.5 1.8, -42.5 5.4, -36.5 7.4 C -42.0 9.6, -42.5 13.8, -36.5 15.8 C -41.5 17.8, -40.5 21.6, -34.0 21.0',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.5,
          lineCap: 'round',
          skipInSilhouette: true,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        { kind: 'line', x1: -11.4, y1: -0.6, x2: -9.6, y2: 8.2, stroke: ink, strokeWidth: 3.6 },
        { kind: 'line', x1: -11.4, y1: -0.6, x2: -9.6, y2: 8.2, stroke: colors.accent, strokeWidth: 1.7 },
        { kind: 'line', x1: 11.4, y1: -0.6, x2: 9.6, y2: 8.2, stroke: ink, strokeWidth: 3.6 },
        { kind: 'line', x1: 11.4, y1: -0.6, x2: 9.6, y2: 8.2, stroke: colors.accent, strokeWidth: 1.7 },
      ]);
    },
  },

  /* 12. ORBITING MIND-READER CARDS (5-5 All the Brains) -------------------- */
  {
    id: 'orbiting_mind_cards',
    name: 'Orbiting Mind-Reader Cards',
    slot: 'cape',
    tagline: 'Three glowing NShapes playing cards hovering smoothly behind you.',
    category: 'NShapes Game',
    icon: 'lorc/poker-hand',
    free: true,
    physics: 'floating',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Card 1: Orange Circle
      secondary: NSHAPES_BLUE, // Card 2: Blue Triangle
      accent: NSHAPES_PINK, // Card 3: Pink Bolt
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_mind_cards',
        name: 'Tri-Pattern Deck',
        colors: { primary: NSHAPES_ORANGE, secondary: NSHAPES_BLUE, accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'gold_foil_deck',
        name: 'Golden Master',
        colors: { primary: '#E29A3A', secondary: '#5594CC', accent: '#B8548A', stroke: INK },
      },
      {
        id: 'pastel_psychic',
        name: 'Psychic Pastel',
        colors: { primary: '#E88B54', secondary: '#67AED9', accent: '#CE6F9E', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Luminous starry psychic orbit ring sweeping behind shoulders
        {
          kind: 'ellipse',
          cx: 0,
          cy: 9.0,
          rx: 41.0,
          ry: 15.0,
          fill: 'none',
          stroke: '#EBC654',
          strokeWidth: 1.8,
          dashArray: '3.2 2.4',
          opacity: 0.85,
          skipInSilhouette: true,
        },
        // Left orbiting card: Orange Circle
        {
          kind: 'group',
          transform: 'translate(-34.5 6.0) rotate(-14)',
          children: [
            { kind: 'rect', x: -7.6, y: -10.4, width: 15.2, height: 20.8, rx: 2.6, gradient: makeTone('#FFFBF2', 0.04, 0.12), stroke: ink, strokeWidth: 2.1 },
            { kind: 'circle', cx: 0, cy: 0, r: 4.0, fill: colors.primary, stroke: ink, strokeWidth: 1.2 },
          ],
        },
        // Right orbiting card: Pink Bolt
        {
          kind: 'group',
          transform: 'translate(34.5 6.0) rotate(14)',
          children: [
            { kind: 'rect', x: -7.6, y: -10.4, width: 15.2, height: 20.8, rx: 2.6, gradient: makeTone('#FFFBF2', 0.04, 0.12), stroke: ink, strokeWidth: 2.1 },
            triShapeBolt(0, 0, 4.4, colors.accent, ink, 1.1),
          ],
        },
        // Upper-right peeking card: Blue Triangle (clearly visible even on wide characters!)
        {
          kind: 'group',
          transform: 'translate(-25.0 21.0) rotate(-8)',
          children: [
            { kind: 'rect', x: -6.8, y: -8.8, width: 13.6, height: 17.6, rx: 2.4, gradient: makeTone('#FFFBF2', 0.04, 0.12), stroke: ink, strokeWidth: 2.0 },
            triShapeTriangle(0, 0.4, 3.6, colors.secondary, ink, 1.1),
          ],
        },
        // Psychic orbit sparkles
        { kind: 'sparkle', cx: -41.5, cy: -5.2, r: 2.4, fill: '#F5DA68', stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
        { kind: 'sparkle', cx: 41.5, cy: -5.2, r: 2.4, fill: '#F5DA68', stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
      ]);
    },
  },

  /* 13. NEBULA VORTEX CLOAK (5-5 Nebula Tri-Hydra) ------------------------- */
  {
    id: 'galaxy_portal_cape',
    name: 'Nebula Vortex Cloak',
    slot: 'cape',
    tagline: 'Swirling starry spiral-galaxy mantle shimmering with stardust.',
    category: 'Alien Tech',
    icon: 'lorc/vortex',
    free: true,
    physics: 'floating',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#4B2F7D', // Deep spiral-galaxy cosmic indigo
      secondary: '#9D6CD4', // Luminous nebula violet swirl arms
      accent: '#F5DE78', // Painted paper stars & stardust
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_hydra_vortex',
        name: 'Nebula Vortex',
        colors: { primary: '#4B2F7D', secondary: '#9D6CD4', accent: '#F5DE78', stroke: INK },
      },
      {
        id: 'supernova_rose',
        name: 'Supernova Rose',
        colors: { primary: '#6E2D5A', secondary: '#DF7AA8', accent: '#FAF0B8', stroke: INK },
      },
      {
        id: 'celestial_teal',
        name: 'Andromeda Teal',
        colors: { primary: '#2D4E6E', secondary: '#67C4C8', accent: '#F5DE78', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Dramatic sweeping cosmic spiral-vortex cloak flaring to ±44!
        {
          kind: 'path',
          d: 'M -18.0 -2.4 C -30.0 0.6, -42.5 9.8, -44.0 23.0 C -40.0 29.0, -29.0 30.6, -18.0 28.4 C -6.5 26.4, 6.5 26.4, 18.0 28.4 C 29.0 30.6, 40.0 29.0, 44.0 23.0 C 42.5 9.8, 30.0 0.6, 18.0 -2.4 Q 0 1.4 -18.0 -2.4 Z',
          gradient: makeTone(colors.primary, 0.18, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Glowing violet spiral-galaxy arms swirling visibly along both flanks
        {
          kind: 'path',
          d: 'M -22.0 4.0 C -31.0 6.8, -38.4 13.6, -39.6 22.4 M -26.0 13.6 C -31.4 16.4, -34.2 21.0, -32.2 25.4',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.8,
          lineCap: 'round',
          opacity: 0.88,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: 'M 22.0 4.0 C 31.0 6.8, 38.4 13.6, 39.6 22.4 M 26.0 13.6 C 31.4 16.4, 34.2 21.0, 32.2 25.4',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.8,
          lineCap: 'round',
          opacity: 0.88,
          skipInSilhouette: true,
        },
        // Painted golden paper stars scattered through the vortex
        { kind: 'star', cx: -34.2, cy: 14.8, outer: 3.1, inner: 1.35, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
        { kind: 'star', cx: 34.2, cy: 14.8, outer: 3.1, inner: 1.35, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
        { kind: 'sparkle', cx: -27.2, cy: 23.2, r: 2.1, fill: HIGHLIGHT, skipInSilhouette: true },
        { kind: 'sparkle', cx: 27.2, cy: 23.2, r: 2.1, fill: HIGHLIGHT, skipInSilhouette: true },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return neckClaspGroup(sockets, [
        {
          kind: 'path',
          d: 'M -15.2 -1.4 Q 0 3.0 15.2 -1.4 L 14.4 1.4 Q 0 5.0 -14.4 1.4 Z',
          gradient: makeTone(colors.primary, 0.2, 0.2),
          stroke: ink,
          strokeWidth: 1.7,
        },
        { kind: 'star', cx: 0, cy: 2.4, outer: 3.0, inner: 1.35, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.0 },
      ]);
    },
  },

  /* 14. CHRONO ASTROLABE RINGS (5-5 Chrono-Architect Zero) ----------------- */
  {
    id: 'astrolabe_time_rings',
    name: 'Chrono Astrolabe Rings',
    slot: 'cape',
    tagline: 'Concentric brass celestial clockwork rings orbiting behind you.',
    category: 'Alien Tech',
    icon: 'lorc/clockwork',
    free: true,
    physics: 'floating',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#D49A34', // Antique celestial astrolabe brass
      secondary: '#FAF0B8', // Luminous starlight numeral ticks
      accent: '#63B4DF', // Time-crystal orbital spheres
      stroke: INK,
    },
    swatches: [
      {
        id: 'chrono_gold',
        name: 'Astrolabe Brass',
        colors: { primary: '#D49A34', secondary: '#FAF0B8', accent: '#63B4DF', stroke: INK },
      },
      {
        id: 'silver_orrery',
        name: 'Silver Orrery',
        colors: { primary: '#BEC6D0', secondary: '#FFFFFF', accent: '#C684DE', stroke: INK },
      },
      {
        id: 'copper_epoch',
        name: 'Epoch Copper',
        colors: { primary: '#C46C46', secondary: '#F8DF9C', accent: '#6BC4BA', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return capeGroup(sockets, [
        // Outer diagonal celestial astrolabe brass ring!
        {
          kind: 'group',
          transform: 'translate(0 9) rotate(-18)',
          children: [
            { kind: 'ellipse', cx: 0, cy: 0, rx: 43.0, ry: 17.5, fill: 'none', stroke: ink, strokeWidth: 5.4 },
            { kind: 'ellipse', cx: 0, cy: 0, rx: 43.0, ry: 17.5, fill: 'none', stroke: colors.primary, strokeWidth: 3.0 },
            { kind: 'ellipse', cx: 0, cy: 0, rx: 43.0, ry: 17.5, fill: 'none', stroke: colors.secondary, strokeWidth: 1.0, dashArray: '1.6 4.4', skipInSilhouette: true },
          ],
        },
        // Counter-tilted interlocking second celestial brass ring!
        {
          kind: 'group',
          transform: 'translate(0 9) rotate(18)',
          children: [
            { kind: 'ellipse', cx: 0, cy: 0, rx: 43.0, ry: 17.5, fill: 'none', stroke: ink, strokeWidth: 5.4 },
            { kind: 'ellipse', cx: 0, cy: 0, rx: 43.0, ry: 17.5, fill: 'none', stroke: colors.primary, strokeWidth: 3.0 },
            { kind: 'ellipse', cx: 0, cy: 0, rx: 43.0, ry: 17.5, fill: 'none', stroke: colors.secondary, strokeWidth: 1.0, dashArray: '1.6 4.4', skipInSilhouette: true },
          ],
        },
        // Glowing time-crystal orbital spheres & tiny stars anchored on the outer flanks!
        { kind: 'circle', cx: -41.2, cy: 1.2, r: 3.2, radialGradient: makePlushOrb(colors.accent, 0.4, 0.18), stroke: ink, strokeWidth: 1.4 },
        { kind: 'circle', cx: 41.2, cy: 1.2, r: 3.2, radialGradient: makePlushOrb(colors.accent, 0.4, 0.18), stroke: ink, strokeWidth: 1.4 },
        { kind: 'star', cx: -38.6, cy: 20.4, outer: 3.2, inner: 1.4, tips: 5, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
        { kind: 'star', cx: 38.6, cy: 20.4, outer: 3.2, inner: 1.4, tips: 5, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 },
      ]);
    },
  },
];
