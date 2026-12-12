import { CosmeticItemDef } from '../types';
import {
  castShadow,
  darken,
  hatGroup,
  hatLocalToWorld,
  HIGHLIGHT,
  INK,
  lighten,
  makePlushOrb,
  makeTone,
  NSHAPES_BLUE,
  NSHAPES_ORANGE,
  NSHAPES_PINK,
  SW,
  SW_FINE,
  SW_INNER,
  triShapeTriangle,
} from './shading';

/* -------------------------------------------------------------------------- */
/* First 15 New Alien Invasion Hats (Worlds 1–3 Early: 1-1 through 3-5)       */
/* Local crown space: x in [-20, 20], y=0 at crown (stay within y in [-20, 8])*/
/* -------------------------------------------------------------------------- */

export const ALIEN_HATS_A: readonly CosmeticItemDef[] = [
  /* 1. MINT BLOOP-ANTENNAE (1-1 Scout Bloop) ------------------------------- */
  {
    id: 'antennae_bobble_band',
    name: 'Mint Bloop-Antennae',
    slot: 'hat',
    tagline: 'Bouncy mint feeler-stalks that wiggle on every clean match.',
    category: 'Alien Tech',
    icon: 'lorc/sprout',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#8CD4B8', // Glossy mint-green alien feeler stalks
      secondary: '#DFF8EE', // Soft mint headband & specular shine
      accent: '#4C362C', // Warm espresso headband base
      stroke: INK,
    },
    swatches: [
      {
        id: 'bloop_mint',
        name: 'Scout Mint',
        colors: { primary: '#8CD4B8', secondary: '#DFF8EE', accent: '#4C362C', stroke: INK },
      },
      {
        id: 'bubble_lilac',
        name: 'Bloop Lilac',
        colors: { primary: '#BDA0DF', secondary: '#F2E8FC', accent: '#4A3A54', stroke: INK },
      },
      {
        id: 'butter_sprout',
        name: 'Butter Bloop',
        colors: { primary: '#EBC65C', secondary: '#FCF4D6', accent: '#5A4434', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -12.6 2.6 Q 0 5.0 12.6 2.6 Q 0 3.8 -12.6 2.6 Z', 0.2),
        // Soft curved alien headband hugging the crown cleanly
        {
          kind: 'path',
          d: 'M -13.6 2.2 C -9.6 -1.6, 9.6 -1.6, 13.6 2.2 C 12.8 4.0, 9.0 2.0, 0 2.0 C -9.0 2.0, -12.8 4.0, -13.6 2.2 Z',
          gradient: makeTone(colors.accent, 0.16, 0.2),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Twin springy curved alien antennae stalks!
        { kind: 'path', d: 'M -5.8 -0.6 C -8.0 -6.4, -12.2 -10.8, -11.6 -14.8', fill: 'none', stroke: ink, strokeWidth: 4.8, lineCap: 'round' },
        { kind: 'path', d: 'M -5.8 -0.6 C -8.0 -6.4, -12.2 -10.8, -11.6 -14.8', fill: 'none', stroke: colors.primary, strokeWidth: 2.5, lineCap: 'round' },
        { kind: 'path', d: 'M 5.8 -0.6 C 8.0 -6.4, 12.2 -10.8, 11.6 -14.8', fill: 'none', stroke: ink, strokeWidth: 4.8, lineCap: 'round' },
        { kind: 'path', d: 'M 5.8 -0.6 C 8.0 -6.4, 12.2 -10.8, 11.6 -14.8', fill: 'none', stroke: colors.primary, strokeWidth: 2.5, lineCap: 'round' },
        // Plump glossy mint bobble tips with radial specular shine!
        { kind: 'circle', cx: -11.6, cy: -15.6, r: 4.0, radialGradient: makePlushOrb(colors.primary, 0.36, 0.2), stroke: ink, strokeWidth: 2.1 },
        { kind: 'circle', cx: 11.6, cy: -15.6, r: 4.0, radialGradient: makePlushOrb(colors.primary, 0.36, 0.2), stroke: ink, strokeWidth: 2.1 },
        { kind: 'circle', cx: -12.9, cy: -16.9, r: 1.15, fill: colors.secondary, skipInSilhouette: true },
        { kind: 'circle', cx: 10.3, cy: -16.9, r: 1.15, fill: colors.secondary, skipInSilhouette: true },
      ]);
    },
  },

  /* 2. SNOWBALL STREAK HOOD (1-3 Gloop-Hop) -------------------------------- */
  {
    id: 'snowball_fluff_hood',
    name: 'Snowball Streak Hood',
    slot: 'hat',
    tagline: 'Frost-tufted snow-orb hood topped with a glowing streak crystal.',
    category: 'NShapes Game',
    icon: 'lorc/snowman',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#CFEAF8', // Puffy pastel ice-blue snowball fleece
      secondary: '#76BAE6', // Cool glacier shadow & snowflake crystal
      accent: HIGHLIGHT, // Fluffy snow puffs
      stroke: INK,
    },
    swatches: [
      {
        id: 'frost_snowball',
        name: 'Glacier Fluff',
        colors: { primary: '#CFEAF8', secondary: '#76BAE6', accent: HIGHLIGHT, stroke: INK },
      },
      {
        id: 'mint_flurry',
        name: 'Mint Flurry',
        colors: { primary: '#D4F2EB', secondary: '#67B8A8', accent: HIGHLIGHT, stroke: INK },
      },
      {
        id: 'berry_frost',
        name: 'Berry Slush',
        colors: { primary: '#F2DCE8', secondary: '#C4749E', accent: HIGHLIGHT, stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        { kind: 'path', d: 'M -16.0 4.0 C -16.2 -4.0, 16.2 -4.0, 16.0 4.0 Z', fill: darken(colors.secondary, 0.2), stroke: ink, strokeWidth: SW },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -15.4 3.4 Q 0 6.4 15.4 3.4 Q 0 4.6 -15.4 3.4 Z', 0.2),
        // Plump puffy snowball cloud dome
        {
          kind: 'path',
          d: 'M -15.2 2.4 C -16.4 -5.2, -9.8 -12.6, 0 -12.6 C 9.8 -12.6, 16.4 -5.2, 15.2 2.4 Q 0 0.2 -15.2 2.4 Z',
          gradient: makeTone(colors.primary, 0.16, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Scalloped fluffy snow-puff cuff along the brow!
        {
          kind: 'path',
          d: 'M -16.4 2.2 C -17.0 -0.4, -12.6 -1.6, -10.4 0.4 C -8.6 -1.6, -4.4 -1.6, -2.6 0.4 C -1.0 -1.4, 1.0 -1.4, 2.6 0.4 C 4.4 -1.6, 8.6 -1.6, 10.4 0.4 C 12.6 -1.6, 17.0 -0.4, 16.4 2.2 C 14.8 4.8, -14.8 4.8, -16.4 2.2 Z',
          gradient: makeTone(colors.accent, 0.04, 0.14),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Gleaming faceted diamond streak crystal perched at the peak!
        {
          kind: 'polygon',
          points: '0,-19.8 4.4,-14.4 0,-9.6 -4.4,-14.4',
          gradient: makeTone(colors.secondary, 0.34, 0.18),
          stroke: ink,
          strokeWidth: 1.9,
        },
        { kind: 'sparkle', cx: 6.0, cy: -17.6, r: 2.0, fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
        { kind: 'rim', d: 'M -9.8 -6.6 C -7.0 -9.4, -3.2 -10.6, -0.8 -10.6', strokeWidth: 1.6, opacity: 0.65 },
      ]);
    },
  },

  /* 3. TRAFFIC-CONE COMMAND HAT (1-4 Flip-Blink) --------------------------- */
  {
    id: 'traffic_cone_spire',
    name: 'Traffic-Cone Command Hat',
    slot: 'hat',
    tagline: 'Bright striped Earth street cone revered as a sacred obelisk.',
    category: 'Earth Salvage',
    icon: 'lorc/mountaintop',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#E66E24', // Classic warm road-cone safety tangerine
      secondary: '#FAF6EE', // Crisp white reflective bands
      accent: '#B54816', // Deep cone cel-shadow
      stroke: INK,
    },
    swatches: [
      {
        id: 'highway_orange',
        name: 'Highway Cone',
        colors: { primary: '#E66E24', secondary: '#FAF6EE', accent: '#B54816', stroke: INK },
      },
      {
        id: 'caution_yellow',
        name: 'Caution Cone',
        colors: { primary: '#E6B83E', secondary: '#FAF6EE', accent: '#A87C1E', stroke: INK },
      },
      {
        id: 'detour_teal',
        name: 'Cosmic Detour',
        colors: { primary: '#4BA2A8', secondary: '#FAF6EE', accent: '#2D6C70', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0 0.8) rotate(-5)',
          children: [
            castShadow('M -14.8 2.8 Q 0 5.6 14.8 2.8 Q 0 4.0 -14.8 2.8 Z', 0.24),
            // Square rubber traffic-cone base flange perched jauntily on crown!
            {
              kind: 'path',
              d: 'M -15.4 1.6 L -12.8 -1.4 L 12.8 -1.4 L 15.4 1.6 C 15.4 3.4, -15.4 3.4, -15.4 1.6 Z',
              gradient: makeTone(colors.primary, 0.14, 0.24),
              stroke: ink,
              strokeWidth: SW,
            },
            // Tall tapered street-cone obelisk spire
            {
              kind: 'path',
              d: 'M -9.8 0.4 L -2.6 -19.2 Q 0 -20.2 2.6 -19.2 L 9.8 0.4 Q 0 1.8 -9.8 0.4 Z',
              gradient: makeTone(colors.primary, 0.2, 0.22),
              stroke: ink,
              strokeWidth: SW,
            },
            // Two crisp white reflective street-cone stripes!
            {
              kind: 'path',
              d: 'M -7.6 -5.2 Q 0 -4.2 7.6 -5.2 L 6.4 -8.8 Q 0 -7.8 -6.4 -8.8 Z',
              fill: colors.secondary,
              stroke: ink,
              strokeWidth: SW_FINE,
            },
            {
              kind: 'path',
              d: 'M -5.1 -12.2 Q 0 -11.4 5.1 -12.2 L 4.0 -15.2 Q 0 -14.6 -4.0 -15.2 Z',
              fill: colors.secondary,
              stroke: ink,
              strokeWidth: SW_FINE,
            },
            { kind: 'rim', d: 'M -6.2 -2.6 L -1.8 -16.8', strokeWidth: 1.5, opacity: 0.56 },
          ],
        },
      ]);
    },
  },

  /* 4. 1-2-3 COUNTER CROWN (1-5 Tally-Pip) --------------------------------- */
  {
    id: 'dice_123_antenna',
    name: '1-2-3 Counter Crown',
    slot: 'hat',
    tagline: 'Three bouncy spring-antennae holding glowing 1, 2, and 3 badges.',
    category: 'NShapes Game',
    icon: 'delapouite/dice-six-faces-three',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Badge 1 (1 pip)
      secondary: NSHAPES_BLUE, // Badge 2 (2 pips)
      accent: NSHAPES_PINK, // Badge 3 (3 pips)
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_counter',
        name: '1-2-3 Tri-Color',
        colors: { primary: NSHAPES_ORANGE, secondary: NSHAPES_BLUE, accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'gold_counter',
        name: 'Gold Tally',
        colors: { primary: '#E2A83A', secondary: '#5296C8', accent: '#C65682', stroke: INK },
      },
      {
        id: 'mint_counter',
        name: 'Mint Pips',
        colors: { primary: '#56A68C', secondary: '#DF7842', accent: '#8363A8', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -13.0 2.4 Q 0 4.8 13.0 2.4 Q 0 3.6 -13.0 2.4 Z', 0.18),
        // Stitched headband base
        {
          kind: 'path',
          d: 'M -13.8 2.0 C -9.6 -1.6, 9.6 -1.6, 13.8 2.0 C 12.8 3.8, 8.8 1.8, 0 1.8 C -8.8 1.8, -12.8 3.8, -13.8 2.0 Z',
          fill: '#463A34',
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Three bouncy springy wire antennae!
        { kind: 'path', d: 'M -8.0 -0.4 C -10.8 -4.8, -12.4 -7.8, -12.6 -11.4', fill: 'none', stroke: ink, strokeWidth: 2.2 },
        { kind: 'path', d: 'M 0 -0.8 C -1.2 -5.4, 1.2 -9.4, 0 -14.2', fill: 'none', stroke: ink, strokeWidth: 2.2 },
        { kind: 'path', d: 'M 8.0 -0.4 C 10.8 -4.8, 12.4 -7.8, 12.6 -11.4', fill: 'none', stroke: ink, strokeWidth: 2.2 },
        // Badge 1 (Left, Orange, 1 cream pip!)
        { kind: 'circle', cx: -12.6, cy: -13.2, r: 4.3, radialGradient: makePlushOrb(colors.primary, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 },
        { kind: 'circle', cx: -12.6, cy: -13.2, r: 1.25, fill: HIGHLIGHT, skipInSilhouette: true },
        // Badge 2 (Center, Blue, 2 cream pips!)
        { kind: 'circle', cx: 0, cy: -16.4, r: 4.6, radialGradient: makePlushOrb(colors.secondary, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 },
        { kind: 'circle', cx: -1.5, cy: -16.4, r: 1.05, fill: HIGHLIGHT, skipInSilhouette: true },
        { kind: 'circle', cx: 1.5, cy: -16.4, r: 1.05, fill: HIGHLIGHT, skipInSilhouette: true },
        // Badge 3 (Right, Pink, 3 cream pips!)
        { kind: 'circle', cx: 12.6, cy: -13.2, r: 4.3, radialGradient: makePlushOrb(colors.accent, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 },
        { kind: 'circle', cx: 12.6, cy: -14.7, r: 0.95, fill: HIGHLIGHT, skipInSilhouette: true },
        { kind: 'circle', cx: 11.2, cy: -12.1, r: 0.95, fill: HIGHLIGHT, skipInSilhouette: true },
        { kind: 'circle', cx: 14.0, cy: -12.1, r: 0.95, fill: HIGHLIGHT, skipInSilhouette: true },
      ]);
    },
  },

  /* 5. POINTY LAWN-GNOME CAP (1-5F Pounce-Bloop) --------------------------- */
  {
    id: 'garden_gnome_hat',
    name: 'Pointy Lawn-Gnome Cap',
    slot: 'hat',
    tagline: 'Stolen red felt gnome cap believed to crown Earth forest kings.',
    category: 'Earth Salvage',
    icon: 'lorc/pine-tree',
    free: true,
    physics: 'flowing',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#C2423C', // Classic storybook red felt garden gnome cap
      secondary: '#DF7468', // Warm sunlit felt fold
      accent: '#F6EBD4', // Cozy blanket-stitch cream yarn border
      stroke: INK,
    },
    swatches: [
      {
        id: 'meadow_gnome',
        name: 'Garden Crimson',
        colors: { primary: '#C2423C', secondary: '#DF7468', accent: '#F6EBD4', stroke: INK },
      },
      {
        id: 'moss_gnome',
        name: 'Moss Felt',
        colors: { primary: '#567F58', secondary: '#7EA880', accent: '#F6EBD4', stroke: INK },
      },
      {
        id: 'cobalt_gnome',
        name: 'Slate Gnome',
        colors: { primary: '#4D6D94', secondary: '#7698BF', accent: '#F6EBD4', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -14.8 3.2 Q 0 6.2 14.8 3.2 Q 0 4.6 -14.8 3.2 Z', 0.22),
        // Tall slightly-flopped crimson felt garden gnome spire!
        {
          kind: 'path',
          d: 'M -14.6 2.2 C -13.6 -5.4, -7.0 -14.8, 1.4 -19.8 C 5.8 -21.2, 10.6 -16.2, 8.0 -12.4 C 11.4 -7.8, 14.2 -2.6, 14.6 2.2 Q 0 4.6 -14.6 2.2 Z',
          gradient: makeTone(colors.primary, 0.18, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Charming floppy felt crease fold near the tip
        { kind: 'path', d: 'M 2.0 -13.0 Q 5.6 -11.4 8.0 -12.4', fill: 'none', stroke: ink, strokeWidth: SW_INNER, skipInSilhouette: true },
        // Cozy rolled cream-stitched felt cuff
        {
          kind: 'path',
          d: 'M -15.6 1.2 Q 0 4.2 15.6 1.2 L 15.0 4.0 Q 0 6.6 -15.0 4.0 Z',
          gradient: makeTone(colors.primary, 0.1, 0.26),
          stroke: ink,
          strokeWidth: 2.1,
        },
        {
          kind: 'path',
          d: 'M -12.4 2.8 Q 0 5.0 12.4 2.8',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.5,
          dashArray: '2.0 2.0',
          skipInSilhouette: true,
        },
        { kind: 'rim', d: 'M -9.2 -3.4 C -6.4 -9.4, -2.6 -14.0, 0.4 -16.8', strokeWidth: 1.7, opacity: 0.55 },
      ]);
    },
  },

  /* 6. PRISM CRYSTAL HEADBAND (1-6 Prism-Wing Zyl) ------------------------- */
  {
    id: 'prism_headband',
    name: 'Prism Crystal Headband',
    slot: 'hat',
    tagline: 'Faceted Rainbow Prism crystal refracting Orange, Blue & Pink light.',
    category: 'NShapes Game',
    icon: 'delapouite/prism',
    free: true,
    physics: 'floating',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: '#62BBE6', // Faceted crystal cyan facet
      secondary: '#E284B4', // Refracted berry pink facet
      accent: '#EBA43B', // Refracted tangerine amber facet
      stroke: INK,
    },
    swatches: [
      {
        id: 'rainbow_prism',
        name: 'Tri-Rainbow Prism',
        colors: { primary: '#62BBE6', secondary: '#E284B4', accent: '#EBA43B', stroke: INK },
      },
      {
        id: 'aurora_prism',
        name: 'Aurora Shard',
        colors: { primary: '#6EC8B4', secondary: '#9E82D4', accent: '#F2CA58', stroke: INK },
      },
      {
        id: 'sunset_prism',
        name: 'Sunset Crystal',
        colors: { primary: '#DF7C4C', secondary: '#D46484', accent: '#F5DA68', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -13.2 2.4 Q 0 4.8 13.2 2.4 Q 0 3.6 -13.2 2.4 Z', 0.18),
        // Refracted Orange, Blue & Pink light beams fanning out from the prism crystal!
        { kind: 'line', x1: -5.2, y1: -11.4, x2: -15.6, y2: -15.4, stroke: colors.accent, strokeWidth: 2.3, lineCap: 'round', opacity: 0.85, skipInSilhouette: true },
        { kind: 'line', x1: 0, y1: -16.8, x2: 0, y2: -21.0, stroke: colors.primary, strokeWidth: 2.3, lineCap: 'round', opacity: 0.85, skipInSilhouette: true },
        { kind: 'line', x1: 5.2, y1: -11.4, x2: 15.6, y2: -15.4, stroke: colors.secondary, strokeWidth: 2.3, lineCap: 'round', opacity: 0.85, skipInSilhouette: true },
        // Stitched warm cream cloth headband
        {
          kind: 'path',
          d: 'M -14.2 1.8 C -9.6 -1.8, 9.6 -1.8, 14.2 1.8 C 13.2 3.8, 9.2 1.8, 0 1.8 C -9.2 1.8, -13.2 3.8, -14.2 1.8 Z',
          gradient: makeTone('#F6EEE0', 0.08, 0.16),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Gleaming multi-faceted Prism Crystal mounted dead-center!
        {
          kind: 'polygon',
          points: '0,-18.6 7.8,-8.8 0,-0.6 -7.8,-8.8',
          gradient: makeTone(colors.primary, 0.3, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        // Colored prismatic refraction sub-facets!
        { kind: 'polygon', points: '0,-17.4 -6.6,-8.8 0,-6.6', fill: colors.accent, opacity: 0.78, skipInSilhouette: true },
        { kind: 'polygon', points: '0,-17.4 6.6,-8.8 0,-6.6', fill: colors.secondary, opacity: 0.78, skipInSilhouette: true },
        { kind: 'polygon', points: '-6.6,-8.8 0,-6.6 0,-1.8', fill: colors.primary, opacity: 0.84, skipInSilhouette: true },
        { kind: 'sparkle', cx: -2.4, cy: -12.0, r: 2.0, fill: HIGHLIGHT, skipInSilhouette: true },
      ]);
    },
  },

  /* 7. TIN-FOIL TELEPATHY CROWN (1-7 Toot-Quill) --------------------------- */
  {
    id: 'tinfoil_emperor_crown',
    name: 'Tin-Foil Telepathy Crown',
    slot: 'hat',
    tagline: 'Hand-folded aluminum-foil spire hat with a bent paperclip dish.',
    category: 'Earth Salvage',
    icon: 'lorc/radar-sweep',
    free: true,
    physics: 'rigid',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#CBD3DC', // Crinkly kitchen aluminum foil
      secondary: '#F2F5F8', // Bright metallic foil crease highlights
      accent: '#8D98A6', // Deep crumpled foil shadows
      stroke: INK,
    },
    swatches: [
      {
        id: 'kitchen_foil',
        name: 'Aluminum Foil',
        colors: { primary: '#CBD3DC', secondary: '#F2F5F8', accent: '#8D98A6', stroke: INK },
      },
      {
        id: 'gold_foil_wrap',
        name: 'Candy-Wrapper Gold',
        colors: { primary: '#E5C05C', secondary: '#FAF0C8', accent: '#B58932', stroke: INK },
      },
      {
        id: 'rose_foil',
        name: 'Copper Foil',
        colors: { primary: '#D89B84', secondary: '#FBE6DC', accent: '#A66852', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -15.0 2.8 Q 0 5.4 15.0 2.8 Q 0 4.0 -15.0 2.8 Z', 0.22),
        // Bent metallic paperclip telepathy antenna spiraling from the peak!
        {
          kind: 'path',
          d: 'M 0 -13.2 C -3.8 -15.0, 3.8 -16.8, -1.6 -18.8 C -4.6 -19.8, 3.6 -21.2, 2.0 -18.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.8,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M 0 -13.2 C -3.8 -15.0, 3.8 -16.8, -1.6 -18.8 C -4.6 -19.8, 3.6 -21.2, 2.0 -18.2',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.3,
          lineCap: 'round',
          skipInSilhouette: true,
        },
        // Hand-folded crinkly jagged tin-foil pyramid dome!
        {
          kind: 'polygon',
          points: '-15.4,1.8 -12.0,-4.6 -7.4,-8.2 0,-14.4 7.8,-8.0 12.2,-4.4 15.4,1.8 9.2,3.2 0,2.2 -9.2,3.2',
          gradient: makeTone(colors.primary, 0.3, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Crinkly foil facet fold triangles!
        { kind: 'polygon', points: '0,-13.4 -6.6,-7.6 -2.4,1.8', fill: colors.secondary, opacity: 0.72, skipInSilhouette: true },
        { kind: 'polygon', points: '0,-13.4 7.0,-7.4 3.4,1.8', fill: colors.accent, opacity: 0.45, skipInSilhouette: true },
        {
          kind: 'path',
          d: 'M -10.8 -3.0 L -5.6 1.6 M -2.4 -6.6 L 2.2 -1.2 M 6.6 -5.8 L 11.2 1.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: SW_FINE,
          opacity: 0.75,
          skipInSilhouette: true,
        },
        // Crumpled rolled tin-foil brim
        {
          kind: 'path',
          d: 'M -16.2 1.8 L -9.6 3.6 L 0 2.6 L 9.6 3.6 L 16.2 1.8 L 14.8 -0.4 L 7.4 1.0 L 0 0.2 L -7.4 1.0 L -14.8 -0.4 Z',
          gradient: makeTone(colors.primary, 0.22, 0.24),
          stroke: ink,
          strokeWidth: 2.0,
        },
      ]);
    },
  },

  /* 8. TICKING FUSE HEADBAND (1-9 Buzz-Fuzz) ------------------------------- */
  {
    id: 'fuse_spark_headband',
    name: 'Ticking Fuse Headband',
    slot: 'hat',
    tagline: 'Goofy coiled cartoon fuse headband tipped with a paper sparkler.',
    category: 'NShapes Game',
    icon: 'lorc/sparky-bomb',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#424C5C', // Matte iron cartoon bomb-cap base
      secondary: '#E67432', // Sizzling orange sparkler glow
      accent: '#F5DA58', // Bright yellow paper sparkler star
      stroke: INK,
    },
    swatches: [
      {
        id: 'bomb_fuse',
        name: 'Iron Sparkler',
        colors: { primary: '#424C5C', secondary: '#E67432', accent: '#F5DA58', stroke: INK },
      },
      {
        id: 'berry_fuse',
        name: 'Berry Cracker',
        colors: { primary: '#63466E', secondary: '#DF6488', accent: '#F8DF7A', stroke: INK },
      },
      {
        id: 'teal_fuse',
        name: 'Plasma Fuse',
        colors: { primary: '#3A5862', secondary: '#55C4BA', accent: '#F5E48A', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -12.6 2.6 Q 0 5.0 12.6 2.6 Q 0 3.8 -12.6 2.6 Z', 0.2),
        // Round metal bomb-cap dome sitting snugly on crown!
        {
          kind: 'path',
          d: 'M -12.2 2.0 C -11.6 -4.6, -6.2 -7.4, 0 -7.4 C 6.2 -7.4, 11.6 -4.6, 12.2 2.0 Q 0 4.0 -12.2 2.0 Z',
          gradient: makeTone(colors.primary, 0.22, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Riveted metal fuse collar nipple at apex
        { kind: 'rect', x: -3.6, y: -10.2, width: 7.2, height: 3.4, rx: 1.0, gradient: makeTone(lighten(colors.primary, 0.16)), stroke: ink, strokeWidth: 1.8 },
        // Curled striped cartoon rope fuse looping out to the right!
        {
          kind: 'path',
          d: 'M 0 -10.2 C 0 -15.6, 6.2 -17.8, 10.6 -14.8 C 13.4 -12.8, 11.2 -9.4, 8.6 -11.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.8,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: 'M 0 -10.2 C 0 -15.6, 6.2 -17.8, 10.6 -14.8 C 13.4 -12.8, 11.2 -9.4, 8.6 -11.2',
          fill: 'none',
          stroke: '#EFE5CE',
          strokeWidth: 2.4,
          lineCap: 'round',
        },
        // Bright sizzling harmless paper sparkler star bursting at fuse tip!
        { kind: 'star', cx: 8.6, cy: -11.6, outer: 5.4, inner: 2.3, tips: 6, fill: colors.secondary, stroke: ink, strokeWidth: 1.4 },
        { kind: 'star', cx: 8.6, cy: -11.6, outer: 3.0, inner: 1.3, tips: 6, fill: colors.accent, skipInSilhouette: true },
        { kind: 'rim', d: 'M -7.6 -3.2 C -5.8 -5.2, -3.2 -5.8, -1.2 -5.8', strokeWidth: 1.6, opacity: 0.6 },
      ]);
    },
  },

  /* 9. KITCHEN COLANDER HELMET (1-10 Commander Clank-Dome) ----------------- */
  {
    id: 'colander_space_helm',
    name: 'Kitchen Colander Helmet',
    slot: 'hat',
    tagline: 'Upside-down metal pasta strainer revered as invincible armor.',
    category: 'Earth Salvage',
    icon: 'lorc/checked-shield',
    free: true,
    physics: 'rigid',
    previewEmotion: 'shield_block',
    defaultColors: {
      primary: '#C5CFD8', // Riveted stainless-steel pasta colander
      secondary: '#EFF4F8', // Gleaming chrome rim highlight
      accent: '#637080', // Strainer holes & steel shadow
      stroke: INK,
    },
    swatches: [
      {
        id: 'stainless_pasta',
        name: 'Stainless Steel',
        colors: { primary: '#C5CFD8', secondary: '#EFF4F8', accent: '#637080', stroke: INK },
      },
      {
        id: 'enamel_red',
        name: 'Vintage Enamel Red',
        colors: { primary: '#C44D44', secondary: '#F8EFE2', accent: '#7D2922', stroke: INK },
      },
      {
        id: 'retro_mint_strainer',
        name: 'Kitchen Mint',
        colors: { primary: '#7EC4B6', secondary: '#F4FAF8', accent: '#45786E', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -15.8 3.6 Q 0 6.8 15.8 3.6 Q 0 5.0 -15.8 3.6 Z', 0.24),
        // Twin looped metal colander side handles sticking out like heroic ear-handles!
        { kind: 'path', d: 'M -15.0 -2.0 C -20.6 -2.6, -21.0 3.0, -14.8 2.6', fill: 'none', stroke: ink, strokeWidth: 4.4, lineCap: 'round' },
        { kind: 'path', d: 'M -15.0 -2.0 C -20.6 -2.6, -21.0 3.0, -14.8 2.6', fill: 'none', stroke: colors.secondary, strokeWidth: 2.1, lineCap: 'round' },
        { kind: 'path', d: 'M 15.0 -2.0 C 20.6 -2.6, 21.0 3.0, 14.8 2.6', fill: 'none', stroke: ink, strokeWidth: 4.4, lineCap: 'round' },
        { kind: 'path', d: 'M 15.0 -2.0 C 20.6 -2.6, 21.0 3.0, 14.8 2.6', fill: 'none', stroke: colors.secondary, strokeWidth: 2.1, lineCap: 'round' },
        // Small circular base foot ring perched at top of upside-down colander!
        { kind: 'rect', x: -6.4, y: -15.4, width: 12.8, height: 3.4, rx: 1.4, gradient: makeTone(colors.primary, 0.24, 0.22), stroke: ink, strokeWidth: 1.9 },
        // Broad inverted stainless-steel pasta strainer bowl!
        {
          kind: 'path',
          d: 'M -15.6 2.2 C -15.6 -8.0, -9.8 -13.4, 0 -13.4 C 9.8 -13.4, 15.6 -8.0, 15.6 2.2 Q 0 4.4 -15.6 2.2 Z',
          gradient: makeTone(colors.primary, 0.3, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Rolled steel lip along the brow
        { kind: 'path', d: 'M -16.8 1.4 Q 0 4.4 16.8 1.4 L 16.2 3.8 Q 0 6.6 -16.2 3.8 Z', gradient: makeTone(colors.secondary, 0.14, 0.2), stroke: ink, strokeWidth: 2.0 },
        // Neat rows of punched pasta-strainer ventilation holes!
        { kind: 'circle', cx: -8.2, cy: -3.2, r: 1.25, fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
        { kind: 'circle', cx: -2.8, cy: -2.4, r: 1.25, fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
        { kind: 'circle', cx: 2.8, cy: -2.4, r: 1.25, fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
        { kind: 'circle', cx: 8.2, cy: -3.2, r: 1.25, fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
        { kind: 'circle', cx: -5.4, cy: -7.8, r: 1.2, fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
        { kind: 'circle', cx: 0, cy: -7.2, r: 1.2, fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
        { kind: 'circle', cx: 5.4, cy: -7.8, r: 1.2, fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
        { kind: 'rim', d: 'M -10.8 -6.6 C -8.6 -10.0, -5.2 -11.4, -2.6 -11.6', strokeWidth: 1.8, opacity: 0.78 },
      ]);
    },
  },

  /* 10. GLASS BRAIN-JAR HELMET (2-4 Inspector Shush-Lens) ------------------ */
  {
    id: 'glass_brain_jar',
    name: 'Glass Brain-Jar Helmet',
    slot: 'hat',
    tagline: 'Bubbly clear bell-jar dome showcasing a cozy blushing pink brain.',
    category: 'Alien Tech',
    icon: 'lorc/brain',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#B6E2F5', // Glossy clear glass bell-jar dome
      secondary: '#F0A4C4', // Cute blushing pastel-pink cartoon brain!
      accent: '#7A8896', // Riveted tin collar base rim
      stroke: INK,
    },
    swatches: [
      {
        id: 'classic_brain_jar',
        name: 'Blushing Brain',
        colors: { primary: '#B6E2F5', secondary: '#F0A4C4', accent: '#7A8896', stroke: INK },
      },
      {
        id: 'mint_cortex',
        name: 'Mint Cortex',
        colors: { primary: '#D0F5EE', secondary: '#8AD6B4', accent: '#B88946', stroke: INK },
      },
      {
        id: 'lavender_noggin',
        name: 'Psychic Lavender',
        colors: { primary: '#E0D6F5', secondary: '#C494E0', accent: '#6C7484', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -14.8 3.2 Q 0 5.8 14.8 3.2 Q 0 4.4 -14.8 3.2 Z', 0.22),
        // Clear glossy domed glass bell-jar cylinder!
        {
          kind: 'path',
          d: 'M -13.6 1.4 L -13.6 -8.8 C -13.6 -16.8, -7.6 -19.8, 0 -19.8 C 7.6 -19.8, 13.6 -16.8, 13.6 -8.8 L 13.6 1.4 Z',
          gradient: makeTone(colors.primary, 0.42, 0.12),
          opacity: 0.62,
          stroke: ink,
          strokeWidth: SW,
        },
        // Cute plump blushing pastel-pink cartoon brain floating happily inside the jar!
        {
          kind: 'path',
          d: 'M -8.4 -4.6 C -10.0 -7.6, -8.0 -11.4, -4.6 -11.6 C -3.0 -14.2, 3.0 -14.2, 4.6 -11.6 C 8.0 -11.4, 10.0 -7.6, 8.4 -4.6 C 8.8 -2.2, 5.2 -1.0, 2.0 -1.8 L -2.0 -1.8 C -5.2 -1.0, -8.8 -2.2, -8.4 -4.6 Z',
          gradient: makeTone(colors.secondary, 0.24, 0.16),
          stroke: ink,
          strokeWidth: 1.85,
        },
        // Cute squiggly brain-lobe folds!
        {
          kind: 'path',
          d: 'M 0 -12.6 L 0 -3.2 M -5.6 -8.4 C -3.6 -9.4, -2.4 -7.0, -4.4 -6.0 M 5.6 -8.4 C 3.6 -9.4, 2.4 -7.0, 4.4 -6.0',
          fill: 'none',
          stroke: darken(colors.secondary, 0.34),
          strokeWidth: 1.25,
          lineCap: 'round',
          skipInSilhouette: true,
        },
        // Tiny rising liquid-jar bubbles
        { kind: 'circle', cx: -9.4, cy: -13.6, r: 1.4, fill: HIGHLIGHT, opacity: 0.85, skipInSilhouette: true },
        { kind: 'circle', cx: 9.2, cy: -11.8, r: 1.1, fill: HIGHLIGHT, opacity: 0.8, skipInSilhouette: true },
        { kind: 'circle', cx: 7.4, cy: -15.6, r: 0.9, fill: HIGHLIGHT, opacity: 0.8, skipInSilhouette: true },
        // Riveted metallic collar base ring seating the jar on the crown!
        {
          kind: 'path',
          d: 'M -15.0 0.2 Q 0 2.6 15.0 0.2 L 14.6 3.6 Q 0 6.0 -14.6 3.6 Z',
          gradient: makeTone(colors.accent, 0.24, 0.22),
          stroke: ink,
          strokeWidth: 2.0,
        },
        { kind: 'circle', cx: -9.6, cy: 2.2, r: 0.9, fill: HIGHLIGHT, skipInSilhouette: true },
        { kind: 'circle', cx: 0, cy: 3.0, r: 0.9, fill: HIGHLIGHT, skipInSilhouette: true },
        { kind: 'circle', cx: 9.6, cy: 2.2, r: 0.9, fill: HIGHLIGHT, skipInSilhouette: true },
        // Crisp curved glass highlight sheen
        { kind: 'rim', d: 'M -10.8 -11.2 C -10.4 -15.2, -7.0 -17.4, -3.4 -17.8', strokeWidth: 2.1, opacity: 0.88 },
      ]);
    },
  },

  /* 11. YELLOW RAIN-BOOT HAT (2-8B Ram-Grudge) ----------------------------- */
  {
    id: 'rubber_boot_hat',
    name: 'Yellow Rain-Boot Hat',
    slot: 'hat',
    tagline: 'Bright yellow puddle-boot worn upside-down like royal couture.',
    category: 'Earth Salvage',
    icon: 'delapouite/sticky-boot',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#EBC23C', // Glossy sunshine-yellow rubber galosh
      secondary: '#FAF0B8', // Sunlit rubber sheen
      accent: '#A85C24', // Grippy treaded rubber boot sole
      stroke: INK,
    },
    swatches: [
      {
        id: 'puddle_yellow',
        name: 'Puddle Yellow',
        colors: { primary: '#EBC23C', secondary: '#FAF0B8', accent: '#A85C24', stroke: INK },
      },
      {
        id: 'galosh_red',
        name: 'Rainy Red',
        colors: { primary: '#C94A42', secondary: '#F8D4D0', accent: '#423934', stroke: INK },
      },
      {
        id: 'pond_teal_boot',
        name: 'Pond Teal',
        colors: { primary: '#56A29E', secondary: '#D4F2EE', accent: '#3B4248', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(1 0.8) rotate(12)',
          children: [
            castShadow('M -11.4 2.6 Q 0 5.0 11.4 2.6 Q 0 3.8 -11.4 2.6 Z', 0.2),
            // Upside-down yellow rubber rain boot with toe jutting hilariously to the right!
            {
              kind: 'path',
              d: 'M -9.2 1.8 L -8.6 -14.8 C -8.6 -17.8, -2.0 -18.2, 2.2 -17.6 L 9.8 -17.0 C 14.4 -16.6, 15.6 -10.8, 10.6 -10.2 L 4.4 -9.8 L 4.8 1.8 Q -2.2 3.6 -9.2 1.8 Z',
              gradient: makeTone(colors.primary, 0.24, 0.2),
              stroke: ink,
              strokeWidth: SW,
            },
            // Grippy treaded boot sole lining the top of the upside-down boot!
            {
              kind: 'path',
              d: 'M -9.0 -16.2 L 12.2 -17.8 L 12.6 -15.4 L -9.0 -13.8 Z',
              fill: colors.accent,
              stroke: ink,
              strokeWidth: 1.7,
            },
            // Rolled rubber boot cuff sitting snugly around the crown
            {
              kind: 'rect',
              x: -10.2,
              y: -0.2,
              width: 15.8,
              height: 3.4,
              rx: 1.4,
              gradient: makeTone(colors.accent, 0.16, 0.22),
              stroke: ink,
              strokeWidth: 1.8,
            },
            { kind: 'rim', d: 'M -5.8 -11.6 L -5.8 -2.8 M 6.4 -13.8 L 11.4 -13.2', strokeWidth: 1.7, opacity: 0.78 },
          ],
        },
      ]);
    },
  },

  /* 12. IMPERIAL PLUNGER HAT (2-9P Chrono-Swoop) --------------------------- */
  {
    id: 'plunger_crown_hat',
    name: 'Imperial Plunger Hat',
    slot: 'hat',
    tagline: 'Shiny red rubber toilet plunger suction-cupped proudly on the dome.',
    category: 'Earth Salvage',
    icon: 'lorc/crown',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#CF4254', // Shiny coral-red rubber suction dome
      secondary: '#C48B54', // Straight wooden plunger spire handle
      accent: '#F6B8C2', // Glossy rubber dome sheen
      stroke: INK,
    },
    swatches: [
      {
        id: 'imperial_rubber',
        name: 'Imperial Red',
        colors: { primary: '#CF4254', secondary: '#C48B54', accent: '#F6B8C2', stroke: INK },
      },
      {
        id: 'golden_suction',
        name: 'Golden Spire',
        colors: { primary: '#E2AC3E', secondary: '#8A5628', accent: '#FAF0B8', stroke: INK },
      },
      {
        id: 'aqua_plunger',
        name: 'Aqua Suction',
        colors: { primary: '#4FA2A8', secondary: '#C48B54', accent: '#D0F4F6', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0 0.8) rotate(5)',
          children: [
            castShadow('M -12.6 2.8 Q 0 5.4 12.6 2.8 Q 0 4.0 -12.6 2.8 Z', 0.24),
            // Straight wooden plunger handle shooting proudly skyward like a royal spire!
            {
              kind: 'rect',
              x: -2.0,
              y: -20.6,
              width: 4.0,
              height: 14.0,
              rx: 1.8,
              gradient: makeTone(colors.secondary, 0.22, 0.2),
              stroke: ink,
              strokeWidth: 2.0,
            },
            // Glossy red rubber toilet plunger bell suction-cupped right onto the character's head!
            {
              kind: 'path',
              d: 'M -12.4 2.2 C -11.4 -4.6, -6.4 -8.2, 0 -8.2 C 6.4 -8.2, 11.4 -4.6, 12.4 2.2 Q 0 4.4 -12.4 2.2 Z',
              gradient: makeTone(colors.primary, 0.24, 0.22),
              stroke: ink,
              strokeWidth: SW,
            },
            // Plunger suction rim flange hugging fur tightly
            {
              kind: 'path',
              d: 'M -13.8 1.6 Q 0 4.2 13.8 1.6 L 13.0 3.8 Q 0 6.2 -13.0 3.8 Z',
              gradient: makeTone(colors.primary, 0.14, 0.24),
              stroke: ink,
              strokeWidth: 1.9,
            },
            { kind: 'rim', d: 'M -7.6 -3.2 C -5.6 -5.8, -2.6 -6.6, -0.4 -6.6', strokeWidth: 1.7, opacity: 0.78 },
          ],
        },
      ]);
    },
  },

  /* 13. TWIN SATELLITE-DISH ANTENNAE (3-1 Cinder-Dish) --------------------- */
  {
    id: 'dish_antennae_band',
    name: 'Twin Satellite-Dish Antennae',
    slot: 'hat',
    tagline: 'Springy retro silver radar dishes wobbling atop your noggin.',
    category: 'Alien Tech',
    icon: 'delapouite/beam-satellite',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#9AA8B6', // Concave retro silver satellite dishes
      secondary: '#E6EEF4', // Bright parabolic dish interior
      accent: '#52B2DF', // Glowing blue telemetry signal beads
      stroke: INK,
    },
    swatches: [
      {
        id: 'radar_silver',
        name: 'Retro Radar',
        colors: { primary: '#9AA8B6', secondary: '#E6EEF4', accent: '#52B2DF', stroke: INK },
      },
      {
        id: 'canyon_brass_dish',
        name: 'Canyon Brass',
        colors: { primary: '#C99B48', secondary: '#FAF0D2', accent: '#DF6E38', stroke: INK },
      },
      {
        id: 'mint_signal',
        name: 'Mint Telemetry',
        colors: { primary: '#70B8AC', secondary: '#E2F8F4', accent: '#F2C654', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -12.6 2.4 Q 0 4.6 12.6 2.4 Q 0 3.6 -12.6 2.4 Z', 0.18),
        // Metallic headband mount
        {
          kind: 'path',
          d: 'M -13.4 1.8 C -9.2 -1.6, 9.2 -1.6, 13.4 1.8 C 12.6 3.6, 8.8 1.6, 0 1.6 C -8.8 1.6, -12.6 3.6, -13.4 1.8 Z',
          gradient: makeTone(colors.primary, 0.16, 0.24),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Springy zig-zag stalks supporting left & right parabolic radar dishes!
        { kind: 'path', d: 'M -6.2 -0.6 L -8.6 -4.0 L -6.8 -6.6 L -10.2 -10.2', fill: 'none', stroke: ink, strokeWidth: 2.2, lineJoin: 'round' },
        { kind: 'path', d: 'M 6.2 -0.6 L 8.6 -4.0 L 6.8 -6.6 L 10.2 -10.2', fill: 'none', stroke: ink, strokeWidth: 2.2, lineJoin: 'round' },
        // Left miniature concave satellite dish
        {
          kind: 'group',
          transform: 'translate(-11.4 -12.8) rotate(-32)',
          children: [
            { kind: 'ellipse', cx: 0, cy: 0, rx: 6.4, ry: 3.4, gradient: makeTone(colors.secondary, 0.16, 0.24), stroke: ink, strokeWidth: 1.9 },
            { kind: 'line', x1: 0, y1: 0, x2: 0, y2: -4.8, stroke: ink, strokeWidth: 1.6 },
            { kind: 'circle', cx: 0, cy: -5.4, r: 1.7, radialGradient: makePlushOrb(colors.accent, 0.4, 0.18), stroke: ink, strokeWidth: 1.1 },
          ],
        },
        // Right miniature concave satellite dish
        {
          kind: 'group',
          transform: 'translate(11.4 -12.8) rotate(32)',
          children: [
            { kind: 'ellipse', cx: 0, cy: 0, rx: 6.4, ry: 3.4, gradient: makeTone(colors.secondary, 0.16, 0.24), stroke: ink, strokeWidth: 1.9 },
            { kind: 'line', x1: 0, y1: 0, x2: 0, y2: -4.8, stroke: ink, strokeWidth: 1.6 },
            { kind: 'circle', cx: 0, cy: -5.4, r: 1.7, radialGradient: makePlushOrb(colors.accent, 0.4, 0.18), stroke: ink, strokeWidth: 1.1 },
          ],
        },
      ]);
    },
  },

  /* 14. COBRA-COIL ANTENNA HOOD (3-3E2 Fang-Circuit) ----------------------- */
  {
    id: 'cyber_coil_hood',
    name: 'Cobra-Coil Antenna Hood',
    slot: 'hat',
    tagline: 'Flared pastel-violet circuit-hood crackling with bolt antennae.',
    category: 'Alien Tech',
    icon: 'skoll/cobra',
    free: true,
    physics: 'rigid',
    previewEmotion: 'attack_fierce',
    defaultColors: {
      primary: '#9362BF', // Flared pastel-violet cobra circuit hood
      secondary: '#EBC24C', // Golden circuit traces & zigzag bolt antennae
      accent: '#4C2E6B', // Deep plum inner hood lining
      stroke: INK,
    },
    swatches: [
      {
        id: 'violet_cobra',
        name: 'Circuit Violet',
        colors: { primary: '#9362BF', secondary: '#EBC24C', accent: '#4C2E6B', stroke: INK },
      },
      {
        id: 'emerald_viper',
        name: 'Emerald Coil',
        colors: { primary: '#4C8E78', secondary: '#F2CA58', accent: '#2A5448', stroke: INK },
      },
      {
        id: 'crimson_fang',
        name: 'Crimson Circuit',
        colors: { primary: '#B34852', secondary: '#76CBE0', accent: '#5E242C', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Wide flared cobra hood wings framing behind the ears!
        {
          kind: 'path',
          d: 'M -19.6 6.4 C -21.2 -4.0, -14.2 -13.6, 0 -14.4 C 14.2 -13.6, 21.2 -4.0, 19.6 6.4 L 14.2 5.4 L -14.2 5.4 Z',
          gradient: makeTone(colors.primary, 0.16, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -15.4 3.2 Q 0 5.8 15.4 3.2 Q 0 4.4 -15.4 3.2 Z', 0.2),
        // Twin glowing golden zigzag bolt antennae rising from cobra crest!
        { kind: 'path', d: 'M -6.4 -11.4 L -10.4 -15.4 L -7.4 -16.8 L -11.2 -20.6', fill: 'none', stroke: ink, strokeWidth: 3.6, lineCap: 'round', lineJoin: 'round' },
        { kind: 'path', d: 'M -6.4 -11.4 L -10.4 -15.4 L -7.4 -16.8 L -11.2 -20.6', fill: 'none', stroke: colors.secondary, strokeWidth: 1.8, lineCap: 'round', lineJoin: 'round' },
        { kind: 'path', d: 'M 6.4 -11.4 L 10.4 -15.4 L 7.4 -16.8 L 11.2 -20.6', fill: 'none', stroke: ink, strokeWidth: 3.6, lineCap: 'round', lineJoin: 'round' },
        { kind: 'path', d: 'M 6.4 -11.4 L 10.4 -15.4 L 7.4 -16.8 L 11.2 -20.6', fill: 'none', stroke: colors.secondary, strokeWidth: 1.8, lineCap: 'round', lineJoin: 'round' },
        // Sleek sculpted cobra cowl brow hood
        {
          kind: 'path',
          d: 'M -15.6 2.0 C -14.6 -7.0, -8.2 -13.6, 0 -13.6 C 8.2 -13.6, 14.6 -7.0, 15.6 2.0 L 0 4.6 Z',
          gradient: makeTone(colors.primary, 0.22, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Glowing gold circuit chevron + diamond core on forehead brow
        { kind: 'path', d: 'M -10.8 -1.8 L -5.6 -5.2 L 0 -2.6 L 5.6 -5.2 L 10.8 -1.8', fill: 'none', stroke: colors.secondary, strokeWidth: 1.65, lineJoin: 'round', skipInSilhouette: true },
        { kind: 'polygon', points: '0,-10.2 3.2,-6.6 0,-3.2 -3.2,-6.6', fill: colors.secondary, stroke: ink, strokeWidth: 1.2 },
      ]);
    },
  },

  /* 15. YELLOW CONSTRUCTION HARD-HAT (3-5 Dam-Bot Chomp) ------------------- */
  {
    id: 'hard_hat_dome',
    name: 'Yellow Construction Hard-Hat',
    slot: 'hat',
    tagline: 'Dented Earth safety helmet strapped proudly over a buzzing brain.',
    category: 'Earth Salvage',
    icon: 'lorc/gear-hammer',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#EBC23C', // Shiny canary-yellow plastic safety helmet
      secondary: NSHAPES_BLUE, // Glowing blue NShapes triangle decal!
      accent: '#8A5220', // Subtle scuff & ridge shadow
      stroke: INK,
    },
    swatches: [
      {
        id: 'safety_canary',
        name: 'Safety Canary',
        colors: { primary: '#EBC23C', secondary: NSHAPES_BLUE, accent: '#8A5220', stroke: INK },
      },
      {
        id: 'foreman_white',
        name: 'Foreman White',
        colors: { primary: '#F5EFE2', secondary: NSHAPES_ORANGE, accent: '#8E8476', stroke: INK },
      },
      {
        id: 'crew_orange',
        name: 'Crew Orange',
        colors: { primary: '#DF7432', secondary: '#FAF2DA', accent: '#8C3F18', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -16.0 3.6 Q 0 6.8 16.0 3.6 Q 0 5.0 -16.0 3.6 Z', 0.24),
        // Sturdy molded hard-hat dome
        {
          kind: 'path',
          d: 'M -14.8 1.8 C -14.8 -8.2, -8.4 -13.6, 0 -13.6 C 8.4 -13.6, 14.8 -8.2, 14.8 1.8 Z',
          gradient: makeTone(colors.primary, 0.24, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Iconic raised center safety ridge fin down the crown!
        {
          kind: 'path',
          d: 'M -3.4 -13.4 C -2.8 -15.4, 2.8 -15.4, 3.4 -13.4 L 4.0 -2.0 L -4.0 -2.0 Z',
          gradient: makeTone(lighten(colors.primary, 0.16), 0.22, 0.18),
          stroke: ink,
          strokeWidth: 1.7,
        },
        // Protective forward hard-hat brim bill
        {
          kind: 'path',
          d: 'M -16.6 1.2 Q 0 -1.2 16.6 1.2 C 17.0 3.6, 14.6 4.8, 12.0 4.2 Q 0 2.6 -12.0 4.2 C -14.6 4.8, -17.0 3.6, -16.6 1.2 Z',
          gradient: makeTone(colors.primary, 0.2, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Slapped-on glowing blue NShapes triangle safety sticker!
        triShapeTriangle(0, -6.2, 3.4, colors.secondary, ink, 1.25),
        { kind: 'rim', d: 'M -10.8 -5.4 C -9.2 -9.0, -6.6 -10.8, -4.6 -11.4', strokeWidth: 1.7, opacity: 0.72 },
      ]);
    },
  },
];

// Keep helper reference exported if future animated hats need it
export { hatLocalToWorld };
