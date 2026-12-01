import { computeHatFit, MOCHI_HIGHLIGHT, MOCHI_INK } from '../mannequin';
import {
  CharacterSockets,
  CosmeticItemDef,
  RigShapeSpec,
  RigToneGradient,
} from '../types';

/* -------------------------------------------------------------------------- */
/* Warm Muted Storybook Shading Helpers (Vintage Cel Tone + Espresso Ink)     */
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

/** Soft warm-vintage cel gradient: gentle sunlit cream lift -> muted base -> warm espresso shadow. */
function makeTone(base: string, lift = 0.16, shade = 0.22): RigToneGradient {
  return {
    lit: mixHex(base, [255, 251, 242], lift), // Warm cream #FFFBF2
    base,
    shadow: mixHex(base, [35, 26, 22], shade), // Warm espresso #231A16
  };
}

function darken(hex: string, ratio = 0.28): string {
  return mixHex(hex, [35, 26, 22], ratio);
}

function lighten(hex: string, ratio = 0.24): string {
  return mixHex(hex, [255, 251, 242], ratio);
}

/** Wraps hat shapes cleanly in the character's unified front-facing crown socket. */
function hatGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeHatFit(sockets.hat);
  return [{ kind: 'group', transform: fit.transform, children }];
}

const INK = MOCHI_INK;
const SW = 2.4;

/* -------------------------------------------------------------------------- */
/* 17 Free Front-Facing Mochi Hats (Local Band x in [-16, 16], y=0 at crown)  */
/* Includes all 5 iconic reference-doc hats + 12 restyled storybook classics! */
/* -------------------------------------------------------------------------- */

export const HATS: readonly CosmeticItemDef[] = [
  /* 1. PROPELLER BEANIE (Matches Ref #14 Penguin's Retro 3-Panel Look!) ---- */
  {
    id: 'propeller_beanie',
    name: 'Propeller Beanie',
    slot: 'hat',
    tagline: 'Cozy retro dome ready for liftoff on every brainwave.',
    category: 'Storybook Classics',
    icon: 'delapouite/jester-hat',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#D45749', // Vintage terracotta red left panel (#14)
      secondary: '#5B86B4', // Cozy denim slate-blue right panel (#14)
      accent: '#EFC654', // Warm mustard gold center panel (#14)
      stroke: INK,
    },
    swatches: [
      {
        id: 'penguin_retro',
        name: 'Retro Penguin',
        colors: { primary: '#D45749', secondary: '#5B86B4', accent: '#EFC654', stroke: INK },
      },
      {
        id: 'sage_berry',
        name: 'Sage & Berry',
        colors: { primary: '#6F9373', secondary: '#C66D7C', accent: '#EED178', stroke: INK },
      },
      {
        id: 'autumn_orchard',
        name: 'Orchard Pop',
        colors: { primary: '#D97C42', secondary: '#7D6D99', accent: '#F4EAD6', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'rotate(5)',
          children: [
            {
              kind: 'path',
              d: 'M -13.5 1.8 C -13.2 -4, 13.2 -4, 13.5 1.8 Z',
              fill: darken(colors.secondary, 0.3),
              stroke: ink,
              strokeWidth: SW,
            },
          ],
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const bladeSky = '#93C2DC';
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(1 0.5) rotate(5)',
          children: [
            // Cozy snug rounded retro dome (matches Penguin #14 silhouette!)
            {
              kind: 'path',
              d: 'M -13.2 1.8 C -13.0 -8.2, -6.5 -12.6, 0 -12.6 C 6.5 -12.6, 13.0 -8.2, 13.2 1.8 Q 0 4.2 -13.2 1.8 Z',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: SW,
            },
            // Right slate-blue wedge panel
            {
              kind: 'path',
              d: 'M 0 -12.6 C 6.5 -12.6, 13.0 -8.2, 13.2 1.8 Q 7.5 3.1 4.2 3.1 C 4.8 -4.5, 2.8 -10.0, 0 -12.6 Z',
              gradient: makeTone(colors.secondary),
              stroke: ink,
              strokeWidth: 1.9,
            },
            // Center warm mustard gold wedge panel
            {
              kind: 'path',
              d: 'M 0 -12.6 C -4.2 -9.5, -5.8 -3.6, -5.6 2.8 Q 0 3.7 4.4 3.0 C 4.8 -4.2, 2.8 -9.8, 0 -12.6 Z',
              gradient: makeTone(colors.accent),
              stroke: ink,
              strokeWidth: 1.9,
            },
            // Crisp dark espresso curved bottom dome hem
            {
              kind: 'path',
              d: 'M -13.2 1.8 Q 0 4.2 13.2 1.8',
              fill: 'none',
              stroke: ink,
              strokeWidth: SW,
            },
            // Vintage brass propeller peg stem
            {
              kind: 'rect',
              x: -1.4,
              y: -17.0,
              width: 2.8,
              height: 4.8,
              rx: 1.2,
              fill: colors.accent,
              stroke: ink,
              strokeWidth: 1.8,
            },
            // Soft sky-blue propeller blades tilted playfully!
            {
              kind: 'group',
              transform: 'translate(0 -16.8) rotate(3)',
              children: [
                {
                  kind: 'ellipse',
                  cx: -7.6,
                  cy: 0,
                  rx: 6.8,
                  ry: 2.2,
                  gradient: makeTone(bladeSky, 0.25, 0.16),
                  stroke: ink,
                  strokeWidth: 2.1,
                },
                {
                  kind: 'ellipse',
                  cx: 7.6,
                  cy: 0,
                  rx: 6.8,
                  ry: 2.2,
                  gradient: makeTone(bladeSky, 0.25, 0.16),
                  stroke: ink,
                  strokeWidth: 2.1,
                },
                // Small cream sheen on left blade
                {
                  kind: 'rim',
                  d: 'M -11.2 -0.8 L -5.5 -0.8',
                  strokeWidth: 1.3,
                  opacity: 0.75,
                },
                {
                  kind: 'circle',
                  cx: 0,
                  cy: -0.6,
                  r: 2.1,
                  fill: colors.accent,
                  stroke: ink,
                  strokeWidth: 1.8,
                },
              ],
            },
            // Gentle matte cream sheen on left dome
            { kind: 'rim', d: 'M -9.2 -5.5 C -7.5 -8.5, -5.0 -9.8, -3.5 -10.2', strokeWidth: 1.8, opacity: 0.55 },
          ],
        },
      ]);
    },
  },

  /* 2. RIBBED KNIT BEANIE (NEW — Matches Ref #04 Bunny's Maroon Beanie!) --- */
  {
    id: 'ribbed_knit_beanie',
    name: 'Ribbed Knit Beanie',
    slot: 'hat',
    tagline: 'Cozy folded maroon knit pulled low over the brow.',
    category: 'Storybook Classics',
    icon: 'lorc/fluffy-cloud',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'neutral',
    defaultColors: {
      primary: '#7D3B3B', // Bunny #04 cozy wine-maroon knit
      secondary: '#622C2C', // Deep folded cuff shadow
      accent: '#995353', // Subtle sunlit crown knit
      stroke: INK,
    },
    swatches: [
      {
        id: 'bunny_maroon',
        name: 'Vintage Maroon',
        colors: { primary: '#7D3B3B', secondary: '#622C2C', accent: '#995353', stroke: INK },
      },
      {
        id: 'oatmeal_knit',
        name: 'Oatmeal Cream',
        colors: { primary: '#DFD2BD', secondary: '#BFA98B', accent: '#F2E9DA', stroke: INK },
      },
      {
        id: 'pine_wool',
        name: 'Forest Pine',
        colors: { primary: '#4D6E52', secondary: '#364F3B', accent: '#6B8F70', stroke: INK },
      },
      {
        id: 'slate_indigo',
        name: 'Denim Slate',
        colors: { primary: '#597494', secondary: '#3F5570', accent: '#7B96B8', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Cozy knit cuff rim hugging behind ears
        {
          kind: 'path',
          d: 'M -18.5 8.5 C -18.8 -2, 18.8 -2, 18.5 8.5 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Plump domed knit crown
        {
          kind: 'path',
          d: 'M -16.8 3.2 C -17.0 -9.5, -8.5 -15.2, 0 -15.2 C 8.5 -15.2, 17.0 -9.5, 16.8 3.2 Q 0 0.4 -16.8 3.2 Z',
          gradient: makeTone(colors.primary, 0.14, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Organic crown knit fold crease on right side (matches Bunny #04!)
        {
          kind: 'path',
          d: 'M 9.8 -9.2 C 12.6 -7.2, 14.5 -4.5, 15.6 -1.5',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.5,
          skipInSilhouette: true,
        },
        // Thick chunky folded ribbed brim cuff wrapping gently down onto the forehead
        {
          kind: 'path',
          d: 'M -17.8 2.6 C -19.2 4.8, -19.0 8.8, -17.6 10.6 C -11.5 6.8, -5.5 5.4, 0 5.4 C 5.5 5.4, 11.5 6.8, 17.6 10.6 C 19.0 8.8, 19.2 4.8, 17.8 2.6 C 11.8 -1.4, -11.8 -1.4, -17.8 2.6 Z',
          gradient: makeTone(colors.primary, 0.08, 0.28),
          stroke: ink,
          strokeWidth: SW,
        },
        // Hand-inked wavy vertical rib stitch lines (classic Bunny #04 texture!)
        {
          kind: 'path',
          d: 'M -12.6 1.5 C -13.0 3.8, -13.8 6.4, -13.4 8.4 M -6.4 0.1 C -6.8 2.2, -6.5 4.2, -6.9 5.9 M 0 -0.2 C 0.2 1.8, -0.1 3.6, 0.1 5.2 M 6.4 0.1 C 6.9 2.2, 6.6 4.2, 7.1 5.9 M 12.6 1.5 C 13.1 3.8, 13.8 6.2, 13.4 8.4',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.55,
          skipInSilhouette: true,
        },
        { kind: 'rim', d: 'M -10.5 -9.5 C -6.5 -12.4, -1.5 -13.2, 2.5 -12.8', strokeWidth: 1.8, opacity: 0.4 },
      ]);
    },
  },

  /* 3. EXPLORER CAP (NEW — Matches Ref #07 Panda's Khaki Safari Cap!) ------ */
  {
    id: 'explorer_cap',
    name: 'Explorer Cap',
    slot: 'hat',
    tagline: 'Trail-tested khaki cap for curious critter scouts.',
    category: 'Storybook Classics',
    icon: 'lorc/compass',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#B19B77', // Panda #07 warm safari khaki
      secondary: '#8F7B5B', // Folded visor cel-shadow
      accent: '#CBB998', // Sunlit khaki panel highlight
      stroke: INK,
    },
    swatches: [
      {
        id: 'panda_khaki',
        name: 'Safari Khaki',
        colors: { primary: '#B19B77', secondary: '#8F7B5B', accent: '#CBB998', stroke: INK },
      },
      {
        id: 'ranger_olive',
        name: 'Ranger Olive',
        colors: { primary: '#7E8D68', secondary: '#5E6B4D', accent: '#9CAB86', stroke: INK },
      },
      {
        id: 'canyon_clay',
        name: 'Canyon Clay',
        colors: { primary: '#BC7152', secondary: '#925238', accent: '#D48F72', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -12.2 2.2 C -12.0 -3.5, 12.0 -3.5, 12.2 2.2 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Cute small top button knob (matches Panda #07!)
        {
          kind: 'ellipse',
          cx: 0,
          cy: -13.4,
          rx: 2.0,
          ry: 1.4,
          fill: colors.primary,
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Snug 4-panel safari cap dome perched neatly between the ears!
        {
          kind: 'path',
          d: 'M -12.5 2.4 C -12.5 -7.5, -7.2 -12.8, 0 -12.8 C 7.2 -12.8, 12.5 -7.5, 12.5 2.4 Z',
          gradient: makeTone(colors.primary, 0.16, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Classic cap panel seam lines (center + left/right side gores)
        {
          kind: 'path',
          d: 'M 0 -12.6 L 0 -3.2 M -2.2 -12.4 C -6.2 -9.2, -7.8 -4.5, -8.2 -1.2 M 2.2 -12.4 C 6.2 -9.2, 7.8 -4.5, 8.2 -1.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.35,
          opacity: 0.72,
          skipInSilhouette: true,
        },
        // Short gently-curved front visor peak curving cleanly above brow!
        {
          kind: 'path',
          d: 'M -12.6 1.2 C -7.5 -2.6, 7.5 -2.6, 12.6 1.2 C 13.0 3.6, 11.4 5.2, 9.6 4.8 C 4.2 3.2, -4.2 3.2, -9.6 4.8 C -11.4 5.2, -13.0 3.6, -12.6 1.2 Z',
          gradient: makeTone(colors.primary, 0.18, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Subtle stitched brim crease line
        {
          kind: 'path',
          d: 'M -9.2 2.4 Q 0 0.6 9.2 2.4',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.4,
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 4. SLEEPY NIGHTCAP (NEW — Matches Ref #11 Sloth's Periwinkle Cap!) ----- */
  {
    id: 'sleepy_nightcap',
    name: 'Sleepy Nightcap',
    slot: 'hat',
    tagline: 'Ready for a cozy mid-battle power nap.',
    category: 'Storybook Classics',
    icon: 'lorc/moon',
    free: true,
    physics: 'flowing',
    previewEmotion: 'sleepy_doze',
    defaultColors: {
      primary: '#C4C8DF', // Sloth #11 soft periwinkle lavender
      secondary: '#F5F2EB', // Warm cream cuff & pom-pom
      accent: '#9DA2BF', // Soft cel-shadow fold
      stroke: INK,
    },
    swatches: [
      {
        id: 'sloth_periwinkle',
        name: 'Sloth Periwinkle',
        colors: { primary: '#C4C8DF', secondary: '#F5F2EB', accent: '#9DA2BF', stroke: INK },
      },
      {
        id: 'midnight_lullaby',
        name: 'Starry Navy',
        colors: { primary: '#495D82', secondary: '#F4ECDC', accent: '#EBC863', stroke: INK },
      },
      {
        id: 'rose_slumber',
        name: 'Dusty Rose',
        colors: { primary: '#D8A2A6', secondary: '#FBF5EA', accent: '#B47B80', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(2 0) rotate(9)',
          children: [
            // Subtle back cuff seam hugging cleanly behind ears (single crisp drooping tail & pom live in renderFront!)
            {
              kind: 'path',
              d: 'M -14.2 1.2 C -12.0 -4.0, 10.0 -3.6, 12.2 1.2 Z',
              fill: darken(colors.primary, 0.24),
              stroke: ink,
              strokeWidth: SW,
            },
          ],
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(2 0) rotate(9)',
          children: [
            // Soft drooping pointed nightcap crown sloping to the right (matches Sloth #11!)
            {
              kind: 'path',
              d: 'M -13.5 1.0 C -11.5 -9.5, -1.5 -15.5, 8.2 -13.8 C 14.8 -12.2, 18.8 -3.5, 20.8 4.2 C 16.5 2.0, 13.5 -0.8, 12.2 1.2 Q 0 -1.5 -13.5 1.0 Z',
              gradient: makeTone(colors.primary, 0.18, 0.22),
              stroke: ink,
              strokeWidth: SW,
            },
            // Droop crease line right where the tip folds over!
            {
              kind: 'path',
              d: 'M 10.2 -8.2 C 11.4 -4.5, 11.6 -1.5, 11.8 0.8',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
              skipInSilhouette: true,
            },
            // Plush rolled cream fleece cuff band
            {
              kind: 'path',
              d: 'M -14.8 1.2 C -15.5 -2.0, -13.2 -3.8, -10.5 -3.6 C -3.5 -3.0, 5.5 -1.4, 12.4 0.8 C 14.4 1.6, 14.2 5.0, 11.8 4.8 C 4.5 3.6, -5.5 2.6, -12.6 2.8 C -14.4 2.8, -14.6 2.2, -14.8 1.2 Z',
              gradient: makeTone(colors.secondary, 0.08, 0.16),
              stroke: ink,
              strokeWidth: SW,
            },
            // Fluffy cream pom-pom dangling at tip
            {
              kind: 'circle',
              cx: 21.4,
              cy: 5.8,
              r: 3.4,
              gradient: makeTone(colors.secondary, 0.08, 0.16),
              stroke: ink,
              strokeWidth: 2.2,
            },
            { kind: 'rim', d: 'M -8.2 -6.8 C -4.0 -10.4, 1.5 -11.8, 5.8 -11.4', strokeWidth: 1.8, opacity: 0.6 },
          ],
        },
      ]);
    },
  },

  /* 5. TINY GREEN FEDORA (NEW — Matches Ref #12 Platypus's Mini Fedora!) --- */
  {
    id: 'tiny_green_fedora',
    name: 'Tiny Green Fedora',
    slot: 'hat',
    tagline: 'A regular critter? *Puts on fedora* — GASP!',
    category: 'Storybook Classics',
    icon: 'lorc/fedora',
    free: true,
    physics: 'rigid',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#4E6E46', // Platypus #12 mossy agent green
      secondary: '#32462D', // Deep pine hatband
      accent: '#6E8F64', // Sunlit crown highlight
      stroke: INK,
    },
    swatches: [
      {
        id: 'agent_moss',
        name: 'Secret Moss',
        colors: { primary: '#4E6E46', secondary: '#32462D', accent: '#6E8F64', stroke: INK },
      },
      {
        id: 'detective_umber',
        name: 'Noir Espresso',
        colors: { primary: '#634E42', secondary: '#3E2F26', accent: '#8A7060', stroke: INK },
      },
      {
        id: 'sandstone_sleuth',
        name: 'Sandstone Sleuth',
        colors: { primary: '#B9A17E', secondary: '#7D3B3B', accent: '#D5C3A5', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'ellipse',
          cx: 0,
          cy: 0.8,
          rx: 15.0,
          ry: 3.4,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Pinched miniature fedora crown with classic double-peak dent!
        {
          kind: 'path',
          d: 'M -8.8 0.4 L -6.8 -10.2 C -6.0 -13.6, -2.5 -14.0, 0 -11.8 C 2.5 -14.0, 6.0 -13.6, 6.8 -10.2 L 8.8 0.4 Z',
          gradient: makeTone(colors.primary, 0.16, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Darker pine grosgrain ribbon band
        {
          kind: 'path',
          d: 'M -8.4 -2.6 Q 0 -0.6 8.4 -2.6 L 8.8 0.4 Q 0 2.4 -8.8 0.4 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Subtle ribbon knot stitch on right side
        { kind: 'line', x1: 4.5, y1: -2.0, x2: 4.8, y2: 0.8, stroke: ink, strokeWidth: 1.5, skipInSilhouette: true },
        // Gently curled-up mini fedora brim (matches Platypus #12!)
        {
          kind: 'path',
          d: 'M -15.2 -0.8 C -11.8 4.0, 11.8 4.0, 15.2 -0.8 C 13.8 -2.4, 10.6 -1.0, 8.8 0.4 Q 0 2.4 -8.8 0.4 C -10.6 -1.0, -13.8 -2.4, -15.2 -0.8 Z',
          gradient: makeTone(colors.primary, 0.18, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        { kind: 'rim', d: 'M -5.4 -9.6 L -4.8 -4.0', strokeWidth: 1.6, opacity: 0.5 },
      ]);
    },
  },

  /* 6. PERCHED TANGERINE (NEW — Matches Ref #13 Capybara's Zen Citrus!) ---- */
  {
    id: 'perched_tangerine',
    name: 'Perched Tangerine',
    slot: 'hat',
    tagline: 'Unshakeable hot-spring capybara serenity.',
    category: 'Storybook Classics',
    icon: 'lorc/sprout',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#E88338', // Capybara #13 warm roasted tangerine
      secondary: '#6B8B4B', // Muted sage citrus leaf
      accent: '#C45F1E', // Soft warm citrus cel-shadow & dimples
      stroke: INK,
    },
    swatches: [
      {
        id: 'capy_tangerine',
        name: 'Zen Tangerine',
        colors: { primary: '#E88338', secondary: '#6B8B4B', accent: '#C45F1E', stroke: INK },
      },
      {
        id: 'yuzu_gold',
        name: 'Onsen Yuzu',
        colors: { primary: '#EBC653', secondary: '#6B8B4B', accent: '#C59A29', stroke: INK },
      },
      {
        id: 'soft_peach',
        name: 'Sweet Peach',
        colors: { primary: '#E89B8B', secondary: '#6F9373', accent: '#C77363', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Plump slightly-squashed mandarin orange resting cleanly on top of crown!
        {
          kind: 'ellipse',
          cx: 0,
          cy: -5.8,
          rx: 7.4,
          ry: 6.2,
          gradient: makeTone(colors.primary, 0.18, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Subtle lower-right citrus cel-shadow crescent
        {
          kind: 'path',
          d: 'M -4.2 -0.6 C 1.2 1.2, 6.4 -1.4, 6.8 -6.2 C 5.8 -2.8, 1.5 -0.8, -4.2 -0.6 Z',
          fill: colors.accent,
          opacity: 0.45,
          skipInSilhouette: true,
        },
        // Tiny citrus peel dimple dots on right cheek (matches Capybara #13!)
        { kind: 'circle', cx: 3.8, cy: -5.2, r: 0.55, fill: colors.accent, skipInSilhouette: true },
        { kind: 'circle', cx: 5.0, cy: -3.6, r: 0.5, fill: colors.accent, skipInSilhouette: true },
        { kind: 'circle', cx: 3.0, cy: -3.2, r: 0.45, fill: colors.accent, skipInSilhouette: true },
        // Small cream highlight pill upper-left
        {
          kind: 'ellipse',
          cx: -3.2,
          cy: -8.2,
          rx: 2.0,
          ry: 1.1,
          fill: MOCHI_HIGHLIGHT,
          opacity: 0.72,
          transform: 'rotate(-26 -3.2 -8.2)',
          skipInSilhouette: true,
        },
        // Little woody stem sticking up
        {
          kind: 'path',
          d: 'M 0.2 -11.4 C 0.0 -13.6, -0.8 -14.8, -1.6 -15.4',
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.6,
        },
        {
          kind: 'path',
          d: 'M 0.2 -11.4 C 0.0 -13.6, -0.8 -14.8, -1.6 -15.4',
          fill: 'none',
          stroke: '#7B5439',
          strokeWidth: 1.2,
        },
        // Single crisp sage citrus leaf angled upper-right!
        {
          kind: 'path',
          d: 'M 0.6 -11.8 C 2.2 -15.8, 6.8 -16.8, 8.4 -14.4 C 6.6 -11.2, 3.0 -10.8, 0.6 -11.8 Z',
          gradient: makeTone(colors.secondary, 0.18, 0.2),
          stroke: ink,
          strokeWidth: 2.0,
        },
        {
          kind: 'path',
          d: 'M 1.6 -12.2 Q 4.5 -13.5 6.8 -14.0',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.1,
          opacity: 0.65,
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 7. TINY TOP HAT (Restyled Warm Vintage Mochi) -------------------------- */
  {
    id: 'tiny_top_hat',
    name: 'Tiny Top Hat',
    slot: 'hat',
    tagline: 'Ridiculously small. Impossibly classy.',
    category: 'Dapper',
    icon: 'lorc/fedora',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#3A3434', // Warm charcoal wool
      secondary: '#B2493D', // Vintage terracotta ribbon
      accent: '#E9C358', // Antique brass buckle
      stroke: INK,
    },
    swatches: [
      {
        id: 'velvet_crimson',
        name: 'Gala Terracotta',
        colors: { primary: '#3A3434', secondary: '#B2493D', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'plum_magician',
        name: 'Stage Plum',
        colors: { primary: '#564266', secondary: '#628B82', accent: '#EED078', stroke: INK },
      },
      {
        id: 'ivory_dandy',
        name: 'Ivory Dandy',
        colors: { primary: '#F5EFE2', secondary: '#55786E', accent: '#D98648', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(1.5 -0.5) rotate(8)',
          children: [
            {
              kind: 'ellipse',
              cx: 0,
              cy: 0.6,
              rx: 12.2,
              ry: 3.1,
              fill: darken(colors.primary, 0.32),
              stroke: ink,
              strokeWidth: SW,
            },
          ],
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(1.5 -0.5) rotate(8)',
          children: [
            {
              kind: 'path',
              d: 'M -12.2 0.4 Q 0 4.4 12.2 0.4 Q 12.6 -1.0 9.6 -1.0 L -9.6 -1.0 Q -12.6 -1.0 -12.2 0.4 Z',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: SW,
            },
            {
              kind: 'path',
              d: 'M -7.8 0.5 L -9.4 -14.8 Q 0 -17.0 9.4 -14.8 L 7.8 0.5 Q 0 2.8 -7.8 0.5 Z',
              gradient: makeTone(colors.primary, 0.16, 0.26),
              stroke: ink,
              strokeWidth: SW,
            },
            {
              kind: 'ellipse',
              cx: 0,
              cy: -14.8,
              rx: 9.3,
              ry: 2.3,
              fill: lighten(colors.primary, 0.18),
              stroke: ink,
              strokeWidth: 2.0,
            },
            {
              kind: 'path',
              d: 'M -8.0 -3.2 Q 0 -0.8 8.0 -3.2 L 7.8 0.5 Q 0 2.7 -7.8 0.5 Z',
              gradient: makeTone(colors.secondary),
              stroke: ink,
              strokeWidth: 1.9,
            },
            {
              kind: 'rect',
              x: -1.8,
              y: -3.0,
              width: 3.8,
              height: 3.7,
              rx: 0.9,
              fill: colors.accent,
              stroke: ink,
              strokeWidth: 1.6,
            },
            { kind: 'rect', x: -0.6, y: -1.9, width: 1.4, height: 1.5, rx: 0.3, fill: colors.secondary },
            { kind: 'rim', d: 'M -5.4 -12.4 L -4.8 -4.5', strokeWidth: 1.8, opacity: 0.45 },
          ],
        },
      ]);
    },
  },

  /* 8. ROYAL CROWN (Restyled Antique Storybook Gold) ----------------------- */
  {
    id: 'royal_crown',
    name: 'Royal Crown',
    slot: 'hat',
    tagline: 'Heavy is the plush head that chains 10 Sets.',
    category: 'Royalty',
    icon: 'lorc/crown',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#E6BC52', // Warm antique storybook gold
      secondary: '#AD483D', // Plush vintage crimson velvet
      accent: '#599488', // Muted jade-teal cabochon
      stroke: INK,
    },
    swatches: [
      {
        id: 'sovereign_gold',
        name: 'Antique Gold',
        colors: { primary: '#E6BC52', secondary: '#AD483D', accent: '#599488', stroke: INK },
      },
      {
        id: 'frost_silver',
        name: 'Pewter Monarch',
        colors: { primary: '#CFD5DC', secondary: '#557399', accent: '#90BDCE', stroke: INK },
      },
      {
        id: 'rose_empress',
        name: 'Rose Sovereign',
        colors: { primary: '#DDA09E', secondary: '#744F7A', accent: '#EED078', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -11.5 0.4 L -8.0 -12.2 L -2.0 -7.5 L 3.5 -12.8 L 11.2 0.4 Z',
          fill: darken(colors.primary, 0.28),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'ellipse',
          cx: 0,
          cy: -4.8,
          rx: 9.8,
          ry: 5.8,
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 2.0,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -12.8 1.5 L -14.0 -10.8 L -6.6 -5.4 L 0 -15.0 L 6.6 -5.4 L 14.0 -10.8 L 12.8 1.5 Q 0 4.6 -12.8 1.5 Z',
          gradient: makeTone(colors.primary, 0.2, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -12.6 -1.0 Q 0 2.0 12.6 -1.0 L 12.8 1.6 Q 0 4.8 -12.8 1.6 Z',
          fill: darken(colors.primary, 0.16),
          stroke: ink,
          strokeWidth: 1.8,
        },
        { kind: 'circle', cx: -14.0, cy: -11.6, r: 2.0, fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
        { kind: 'circle', cx: 0, cy: -15.8, r: 2.3, fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
        { kind: 'circle', cx: 14.0, cy: -11.6, r: 2.0, fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
        {
          kind: 'polygon',
          points: '0,-7.4 2.8,-3.6 0,-0.2 -2.8,-3.6',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.6,
        },
        { kind: 'circle', cx: -7.4, cy: -1.8, r: 1.8, fill: colors.secondary, stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: 7.4, cy: -1.8, r: 1.8, fill: colors.secondary, stroke: ink, strokeWidth: 1.5 },
        { kind: 'rim', d: 'M -3.5 -9.0 L -1.2 -12.5', strokeWidth: 1.6, opacity: 0.7 },
      ]);
    },
  },

  /* 9. PARTY CONE (Restyled Cozy Confetti Vintage) ------------------------- */
  {
    id: 'party_cone',
    name: 'Party Cone',
    slot: 'hat',
    tagline: 'Every match is your cozy birthday.',
    category: 'Festive',
    icon: 'delapouite/party-popper',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#C96D7C', // Dusty berry rose cone
      secondary: '#EFC963', // Warm butter-gold pom & dots
      accent: '#6E9B92', // Sage-teal festive stripe
      stroke: INK,
    },
    swatches: [
      {
        id: 'confetti_rose',
        name: 'Dusty Confetti',
        colors: { primary: '#C96D7C', secondary: '#EFC963', accent: '#6E9B92', stroke: INK },
      },
      {
        id: 'sky_fiesta',
        name: 'Sky Fiesta',
        colors: { primary: '#698EB5', secondary: '#E39754', accent: '#F2E5CA', stroke: INK },
      },
      {
        id: 'sage_sorbet',
        name: 'Sage Sorbet',
        colors: { primary: '#6F9888', secondary: '#F7EFE0', accent: '#D46E64', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -8 -1 C -14 1, -17 4, -19 8 C -15 7, -12 4, -9 2 Z',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.8,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0.5 0.5) rotate(5)',
          children: [
            {
              kind: 'path',
              d: 'M -10.8 1.2 L 0 -17.8 L 10.8 1.2 Q 0 4.4 -10.8 1.2 Z',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: SW,
            },
            {
              kind: 'path',
              d: 'M -7.5 -4.6 Q 0 -2.2 7.5 -4.6 L 5.6 -8.0 Q 0 -5.8 -5.6 -8.0 Z',
              fill: colors.accent,
              stroke: ink,
              strokeWidth: 1.4,
            },
            { kind: 'circle', cx: -3.8, cy: -1.2, r: 1.7, fill: colors.secondary, skipInSilhouette: true },
            { kind: 'circle', cx: 3.9, cy: -1.4, r: 1.7, fill: colors.secondary, skipInSilhouette: true },
            { kind: 'circle', cx: 0.2, cy: -11.0, r: 1.5, fill: colors.secondary, skipInSilhouette: true },
            {
              kind: 'path',
              d: 'M -11.8 1.4 Q -8.5 4.8 -5.4 2.4 Q -2.6 5.2 0 2.8 Q 2.6 5.2 5.4 2.4 Q 8.5 4.8 11.8 1.4 Q 10.2 -0.4 8.5 0.6 Q 0 2.8 -8.5 0.6 Q -10.2 -0.4 -11.8 1.4 Z',
              gradient: makeTone(colors.secondary),
              stroke: ink,
              strokeWidth: 2.0,
            },
            {
              kind: 'circle',
              cx: 0,
              cy: -18.2,
              r: 3.4,
              gradient: makeTone(colors.secondary),
              stroke: ink,
              strokeWidth: 2.0,
            },
            { kind: 'rim', d: 'M -6.2 -6.2 L -2.0 -14.2', strokeWidth: 1.8, opacity: 0.5 },
          ],
        },
      ]);
    },
  },

  /* 10. RUBBER DUCK PERCH (Restyled Cozy Bath Toy) ------------------------- */
  {
    id: 'rubber_duck_perch',
    name: 'Rubber Duck Perch',
    slot: 'hat',
    tagline: 'Squeaks warmly whenever you spot a Set.',
    category: 'Silly Classics',
    icon: 'delapouite/plastic-duck',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#EFC959', // Warm vintage duckling yellow
      secondary: '#DF813D', // Roasted tangerine bill
      accent: '#A9CEE0', // Soft bath-water bubble tint
      stroke: INK,
    },
    swatches: [
      {
        id: 'bath_classic',
        name: 'Bath Classic',
        colors: { primary: '#EFC959', secondary: '#DF813D', accent: '#A9CEE0', stroke: INK },
      },
      {
        id: 'mallard_sage',
        name: 'Pond Mallard',
        colors: { primary: '#639482', secondary: '#E5B952', accent: '#E5EFEF', stroke: INK },
      },
      {
        id: 'rose_duckling',
        name: 'Blush Duckling',
        colors: { primary: '#E59AA8', secondary: '#E29252', accent: '#F2DE95', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'ellipse',
          cx: -0.5,
          cy: 0.6,
          rx: 10.8,
          ry: 3.0,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 2.0,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -11.8 -6.4 C -9.6 -3.8, -10.2 1.4, -1.8 2.0 C 6.6 2.5, 11.2 -0.8, 10.2 -6.2 C 9.4 -10.2, 3.6 -9.2, -2.2 -8.4 C -7.0 -7.6, -10.2 -10.0, -11.8 -6.4 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'circle',
          cx: 4.2,
          cy: -11.6,
          r: 5.6,
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M 2.2 -16.8 Q 3.6 -19.8 5.8 -17.6 Q 6.8 -19.2 7.2 -16.6',
          fill: colors.primary,
          stroke: ink,
          strokeWidth: 1.9,
        },
        {
          kind: 'path',
          d: 'M 8.6 -12.8 C 12.8 -13.2, 14.5 -11.4, 14.0 -9.6 C 13.4 -8.0, 9.8 -8.2, 8.0 -9.6 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 2.0,
        },
        {
          kind: 'path',
          d: 'M -6.2 -4.8 C -2.6 -7.0, 3.0 -6.2, 4.0 -3.0 C 4.6 -0.4, -1.8 1.0, -6.2 -1.6 Z',
          fill: lighten(colors.primary, 0.16),
          stroke: ink,
          strokeWidth: 1.9,
        },
        { kind: 'circle', cx: 6.4, cy: -12.4, r: 1.5, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 6.8, cy: -12.9, r: 0.55, fill: MOCHI_HIGHLIGHT, skipInSilhouette: true },
        { kind: 'ellipse', cx: 4.4, cy: -9.8, rx: 1.5, ry: 0.9, fill: '#E68F88', opacity: 0.72, skipInSilhouette: true },
        { kind: 'circle', cx: -9.2, cy: 1.2, r: 2.1, fill: MOCHI_HIGHLIGHT, stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: 8.8, cy: 1.0, r: 1.8, fill: MOCHI_HIGHLIGHT, stroke: ink, strokeWidth: 1.5 },
        { kind: 'rim', d: 'M 1.0 -14.6 C 2.2 -15.8, 4.5 -16.0, 5.8 -15.2', strokeWidth: 1.7, opacity: 0.7 },
      ]);
    },
  },

  /* 11. WIZARD HAT (Restyled Dusty Indigo Arcane Felt) --------------------- */
  {
    id: 'wizard_hat',
    name: 'Wizard Hat',
    slot: 'hat',
    tagline: 'Cozy star-stitched felt for +100% arcane pattern vision.',
    category: 'Fantasy',
    icon: 'lorc/crystal-shine',
    free: true,
    physics: 'flowing',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#4E4B78', // Muted midnight-indigo wool felt
      secondary: '#E6BC52', // Antique gold sash & stars
      accent: '#639B8F', // Dusty jade crystal gem
      stroke: INK,
    },
    swatches: [
      {
        id: 'astral_indigo',
        name: 'Starlight Felt',
        colors: { primary: '#4E4B78', secondary: '#E6BC52', accent: '#639B8F', stroke: INK },
      },
      {
        id: 'forest_sage',
        name: 'Woodland Sage',
        colors: { primary: '#4C6B5B', secondary: '#EBC863', accent: '#D8834E', stroke: INK },
      },
      {
        id: 'crimson_archmage',
        name: 'Bramble Cloak',
        colors: { primary: '#873E3D', secondary: '#EED078', accent: '#80A9BF', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'ellipse',
          cx: 0,
          cy: 1.5,
          rx: 21.5,
          ry: 5.5,
          fill: darken(colors.primary, 0.3),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -21.5 1.2 C -14.5 6.0, 14.5 6.2, 21.5 1.2 C 19 -1.8, 12.8 -1.8, 11.4 -1.2 L -11.4 -1.2 C -12.8 -1.8, -19 -1.8, -21.5 1.2 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -12.0 -0.4 C -11.0 -8.8, -6.5 -16.8, -10.5 -20.2 C -4.5 -19.2, 3.5 -15.0, 12.0 -0.4 Q 0 3.0 -12.0 -0.4 Z',
          gradient: makeTone(colors.primary, 0.16, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -11.6 -3.8 Q 0 -0.6 11.6 -3.8 L 12.0 -0.4 Q 0 2.8 -12.0 -0.4 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 1.9,
        },
        {
          kind: 'polygon',
          points: '0,-4.4 3.0,-1.4 0,1.6 -3.0,-1.4',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.6,
        },
        {
          kind: 'star',
          cx: -3.8,
          cy: -9.8,
          outer: 2.7,
          inner: 1.2,
          tips: 5,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.1,
          skipInSilhouette: true,
        },
        {
          kind: 'sparkle',
          cx: 4.0,
          cy: -7.5,
          r: 2.0,
          fill: MOCHI_HIGHLIGHT,
          stroke: ink,
          strokeWidth: 1.0,
          skipInSilhouette: true,
        },
        { kind: 'line', x1: -10.2, y1: -19.8, x2: -12.0, y2: -15.0, stroke: colors.secondary, strokeWidth: 1.5 },
        {
          kind: 'star',
          cx: -12.2,
          cy: -14.0,
          outer: 2.5,
          inner: 1.1,
          tips: 5,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.3,
        },
        { kind: 'rim', d: 'M -8.8 -6.2 C -8.2 -11.2, -7.8 -15.2, -8.8 -17.6', strokeWidth: 1.8, opacity: 0.48 },
      ]);
    },
  },

  /* 12. CHEF TOQUE (Restyled Warm Linen Bakery Hat) ------------------------ */
  {
    id: 'chef_toque',
    name: 'Chef Toque',
    slot: 'hat',
    tagline: 'Baking warm 5-star Set combos fresh from the oven.',
    category: 'Craft & Career',
    icon: 'lorc/fluffy-cloud',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#F8F2E6', // Warm unbleached bakery linen
      secondary: '#B54B3E', // Vintage bistro terracotta stripe
      accent: '#E9C358', // Antique gold star pin
      stroke: INK,
    },
    swatches: [
      {
        id: 'bistro_linen',
        name: 'Warm Bistro',
        colors: { primary: '#F8F2E6', secondary: '#B54B3E', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'pastry_blush',
        name: 'Pastry Blush',
        colors: { primary: '#F9ECEC', secondary: '#C96D7C', accent: '#EED078', stroke: INK },
      },
      {
        id: 'espresso_chef',
        name: 'Espresso Chef',
        colors: { primary: '#494240', secondary: '#D98146', accent: '#F7EFE0', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'circle',
          cx: -7.5,
          cy: -9.5,
          r: 6.4,
          fill: darken(colors.primary, 0.14),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -11.5 -4.0 C -16.8 -6.6, -16.4 -14.8, -8.8 -15.4 C -6.0 -20.2, 6.0 -20.2, 8.8 -15.4 C 16.4 -14.8, 16.8 -6.6, 11.5 -4.0 Z',
          gradient: makeTone(colors.primary, 0.08, 0.14),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -5.2 -5.5 C -5.8 -9.2, -5.5 -12.2, -4.0 -14.4 M 5.2 -5.5 C 5.8 -9.2, 5.5 -12.2, 4.0 -14.4 M 0 -5.6 L 0 -15.0',
          fill: 'none',
          stroke: darken(colors.primary, 0.24),
          strokeWidth: 1.6,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: 'M -11.8 -5.4 Q 0 -2.8 11.8 -5.4 L 12.2 1.8 Q 0 4.8 -12.2 1.8 Z',
          gradient: makeTone(colors.primary, 0.06, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -12.0 -0.8 Q 0 2.0 12.0 -0.8 L 12.2 1.8 Q 0 4.8 -12.2 1.8 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 1.8,
        },
        {
          kind: 'star',
          cx: 0,
          cy: -1.8,
          outer: 2.6,
          inner: 1.2,
          tips: 5,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.2,
        },
        { kind: 'rim', d: 'M -10.2 -12.5 C -8.0 -16.2, -4.0 -17.8, 0.4 -17.8', strokeWidth: 2.0, opacity: 0.65 },
      ]);
    },
  },

  /* 13. FROG BUCKET HAT (Restyled Muted Matcha Frog #10 Palette!) ---------- */
  {
    id: 'frog_bucket_hat',
    name: 'Frog Bucket Hat',
    slot: 'hat',
    tagline: 'Floppy matcha street hat with two sleepy frog eyes.',
    category: 'Critter Cute',
    icon: 'lorc/frog',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#8AB07D', // Frog #10 warm muted sage-matcha green!
      secondary: '#F9F3E4', // Warm cream sclera
      accent: '#E68F88', // Dusty rose blush cheeks
      stroke: INK,
    },
    swatches: [
      {
        id: 'pond_matcha',
        name: 'Pond Matcha',
        colors: { primary: '#8AB07D', secondary: '#F9F3E4', accent: '#E68F88', stroke: INK },
      },
      {
        id: 'strawberry_milk',
        name: 'Strawberry Frog',
        colors: { primary: '#DF969E', secondary: '#F9F3E4', accent: '#EFC963', stroke: INK },
      },
      {
        id: 'misty_teal',
        name: 'Raindrop Sage',
        colors: { primary: '#72A59E', secondary: '#F9F3E4', accent: '#E09259', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -19.5 3.6 C -17.0 -4.2, 17.0 -4.2, 19.5 3.6 Q 0 7.0 -19.5 3.6 Z',
          fill: darken(colors.primary, 0.28),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'circle',
          cx: -7.2,
          cy: -11.8,
          r: 4.8,
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'circle',
          cx: 7.2,
          cy: -11.8,
          r: 4.8,
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -13.5 -1.0 L -12.0 -10.2 C -11.4 -12.8, 11.4 -12.8, 12.0 -10.2 L 13.5 -1.0 Q 0 2.4 -13.5 -1.0 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -19.5 3.4 C -16.8 -1.4, -14.2 -1.8, -13.5 -1.0 Q 0 2.4 13.5 -1.0 C 14.2 -1.8, 16.8 -1.4, 19.5 3.4 Q 0 7.6 -19.5 3.4 Z',
          gradient: makeTone(colors.primary, 0.12, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -15.8 2.4 Q 0 5.4 15.8 2.4',
          fill: 'none',
          stroke: darken(colors.primary, 0.34),
          strokeWidth: 1.3,
          dashArray: '3 2.5',
          skipInSilhouette: true,
        },
        { kind: 'circle', cx: -7.2, cy: -12.0, r: 2.9, fill: colors.secondary, stroke: ink, strokeWidth: 1.7, skipInSilhouette: true },
        { kind: 'circle', cx: 7.2, cy: -12.0, r: 2.9, fill: colors.secondary, stroke: ink, strokeWidth: 1.7, skipInSilhouette: true },
        { kind: 'circle', cx: -7.2, cy: -12.0, r: 1.4, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 7.2, cy: -12.0, r: 1.4, fill: ink, skipInSilhouette: true },
        { kind: 'path', d: 'M -3.8 -5.4 Q 0 -2.6 3.8 -5.4', fill: 'none', stroke: ink, strokeWidth: 1.8, skipInSilhouette: true },
        { kind: 'ellipse', cx: -7.2, cy: -5.2, rx: 2.1, ry: 1.1, fill: colors.accent, opacity: 0.78, skipInSilhouette: true },
        { kind: 'ellipse', cx: 7.2, cy: -5.2, rx: 2.1, ry: 1.1, fill: colors.accent, opacity: 0.78, skipInSilhouette: true },
      ]);
    },
  },

  /* 14. COWBOY HAT (Restyled Warm Saddle Leather) -------------------------- */
  {
    id: 'cowboy_hat',
    name: 'Cowboy Hat',
    slot: 'hat',
    tagline: 'Coziest Set-slinger in the tabletop west.',
    category: 'Adventure',
    icon: 'delapouite/cowboy-holster',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#A66A3E', // Warm saddle leather tan
      secondary: '#5B3B28', // Espresso band
      accent: '#E9C358', // Antique sheriff star
      stroke: INK,
    },
    swatches: [
      {
        id: 'saddle_tan',
        name: 'Saddle Leather',
        colors: { primary: '#A66A3E', secondary: '#5B3B28', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'dusty_rodeo',
        name: 'Dusty Rodeo',
        colors: { primary: '#CC7482', secondary: '#F6EEE0', accent: '#EED078', stroke: INK },
      },
      {
        id: 'midnight_ranger',
        name: 'Trail Charcoal',
        colors: { primary: '#49474A', secondary: '#B04A3D', accent: '#E9C358', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -22.0 -3.2 C -18.5 4.4, 18.5 4.4, 22.0 -3.2 C 16.8 -1.4, -16.8 -1.4, -22.0 -3.2 Z',
          fill: darken(colors.primary, 0.3),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -12.4 -1.0 C -12.0 -11.0, -7.8 -15.4, -4.2 -14.8 C -1.4 -14.2, -0.8 -12.4, 0 -12.4 C 0.8 -12.4, 1.4 -14.2, 4.2 -14.8 C 7.8 -15.4, 12.0 -11.0, 12.4 -1.0 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -12.4 -4.2 Q 0 -1.6 12.4 -4.2 L 12.6 -0.6 Q 0 2.2 -12.6 -0.6 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 1.8,
        },
        {
          kind: 'path',
          d: 'M -22.2 -3.2 C -17.8 3.8, -7.5 5.2, 0 4.8 C 7.5 5.2, 17.8 3.8, 22.2 -3.2 C 19.2 0.4, 12.8 0.6, 12.4 -0.6 Q 0 2.2 -12.4 -0.6 C -12.8 0.6, -19.2 0.4, -22.2 -3.2 Z',
          gradient: makeTone(colors.primary, 0.16, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'star',
          cx: 0,
          cy: -2.2,
          outer: 3.6,
          inner: 1.6,
          tips: 5,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.5,
        },
        { kind: 'rim', d: 'M -8.6 -10.2 C -7.0 -13.0, -4.8 -13.4, -3.2 -13.0', strokeWidth: 1.8, opacity: 0.48 },
      ]);
    },
  },

  /* 15. GOLDEN HALO (Restyled Warm Sunlit Gold) ---------------------------- */
  {
    id: 'golden_halo',
    name: 'Golden Halo',
    slot: 'hat',
    tagline: '100% innocent plushie. Probably.',
    category: 'Celestial',
    icon: 'lorc/spiked-halo',
    free: true,
    physics: 'floating',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#EFC95A', // Warm honey-gold ring
      secondary: '#F8E7A8', // Soft halo glow
      accent: MOCHI_HIGHLIGHT,
      stroke: INK,
    },
    swatches: [
      {
        id: 'sunlit_gold',
        name: 'Honey Gold',
        colors: { primary: '#EFC95A', secondary: '#F8E7A8', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'misty_sky',
        name: 'Cloud Aura',
        colors: { primary: '#8BC2D4', secondary: '#CEE7EF', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'sakura_blush',
        name: 'Sakura Aura',
        colors: { primary: '#E29AA8', secondary: '#F6D6DC', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'ellipse',
          cx: 0,
          cy: -10.2,
          rx: 16.5,
          ry: 5.2,
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 6.0,
          opacity: 0.45,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: 'M -14.5 -10.2 A 14.5 4.2 0 0 1 14.5 -10.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 6.0,
        },
        {
          kind: 'path',
          d: 'M -14.5 -10.2 A 14.5 4.2 0 0 1 14.5 -10.2',
          fill: 'none',
          stroke: darken(colors.primary, 0.12),
          strokeWidth: 3.1,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'path',
          d: 'M -14.5 -10.2 A 14.5 4.2 0 0 0 14.5 -10.2',
          fill: 'none',
          stroke: ink,
          strokeWidth: 6.2,
        },
        {
          kind: 'path',
          d: 'M -14.5 -10.2 A 14.5 4.2 0 0 0 14.5 -10.2',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 3.2,
        },
        {
          kind: 'path',
          d: 'M -10.0 -8.2 Q -2.5 -7.0 4.5 -7.6',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.4,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        { kind: 'sparkle', cx: -16.5, cy: -13.8, r: 2.5, fill: colors.accent, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true },
        { kind: 'sparkle', cx: 16.2, cy: -7.2, r: 2.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
      ]);
    },
  },

  /* 16. VIKING HELM (Restyled Pewter & Warm Ivory Horns) ------------------- */
  {
    id: 'viking_helm',
    name: 'Viking Helm',
    slot: 'hat',
    tagline: 'Cozy iron dome forged for fearless tabletop raids.',
    category: 'Fantasy',
    icon: 'lorc/checked-shield',
    free: true,
    physics: 'rigid',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#8D99A6', // Soft weathered pewter
      secondary: '#F5EFE2', // Warm ivory horns
      accent: '#DFB654', // Antique forged brass
      stroke: INK,
    },
    swatches: [
      {
        id: 'iron_raider',
        name: 'Weathered Pewter',
        colors: { primary: '#8D99A6', secondary: '#F5EFE2', accent: '#DFB654', stroke: INK },
      },
      {
        id: 'valkyrie_gold',
        name: 'Bronze Valkyrie',
        colors: { primary: '#CE964A', secondary: '#F5EFE2', accent: '#AD483D', stroke: INK },
      },
      {
        id: 'charcoal_nord',
        name: 'Hearthstone Iron',
        colors: { primary: '#4F535C', secondary: '#EAE3D5', accent: '#62988E', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Symmetric curved ivory horns flaring gracefully out behind/beside crown!
        {
          kind: 'path',
          d: 'M -11.5 -3.0 C -19.2 -3.8, -23.0 -11.0, -19.8 -19.2 C -18.2 -14.2, -15.2 -11.2, -10.0 -9.4 Z',
          gradient: makeTone(colors.secondary, 0.08, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M 11.5 -3.0 C 19.2 -3.8, 23.0 -11.0, 19.8 -19.2 C 18.2 -14.2, 15.2 -11.2, 10.0 -9.4 Z',
          gradient: makeTone(colors.secondary, 0.08, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Symmetric horn brass collars
        {
          kind: 'ellipse',
          cx: -11.8,
          cy: -6.4,
          rx: 2.5,
          ry: 3.8,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.8,
          transform: 'rotate(18 -11.8 -6.4)',
        },
        {
          kind: 'ellipse',
          cx: 11.8,
          cy: -6.4,
          rx: 2.5,
          ry: 3.8,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.8,
          transform: 'rotate(-18 11.8 -6.4)',
        },
        // Riveted pewter helm dome
        {
          kind: 'path',
          d: 'M -14.2 2.2 C -14.6 -9.4, -8.0 -14.0, 0 -14.0 C 8.0 -14.0, 14.6 -9.4, 14.2 2.2 Q 0 5.0 -14.2 2.2 Z',
          gradient: makeTone(colors.primary, 0.22, 0.26),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -2.3 -13.9 L 2.3 -13.9 L 2.7 3.0 L -2.7 3.0 Z',
          gradient: makeTone(colors.accent),
          stroke: ink,
          strokeWidth: 1.8,
        },
        {
          kind: 'path',
          d: 'M -14.4 -0.4 Q 0 2.6 14.4 -0.4 L 14.2 2.6 Q 0 5.4 -14.2 2.6 Z',
          gradient: makeTone(colors.accent),
          stroke: ink,
          strokeWidth: 1.9,
        },
        { kind: 'circle', cx: -8.8, cy: 1.6, r: 1.0, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 0, cy: 2.4, r: 1.1, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 8.8, cy: 1.6, r: 1.0, fill: ink, skipInSilhouette: true },
        { kind: 'rim', d: 'M -9.8 -7.8 C -8.0 -10.8, -5.2 -11.8, -3.2 -12.0', strokeWidth: 1.8, opacity: 0.6 },
      ]);
    },
  },

  /* 17. SPROUT LEAF (Restyled Warm Botanical Mochi Sprout) ----------------- */
  {
    id: 'sprout_leaf',
    name: 'Sprout Leaf',
    slot: 'hat',
    tagline: 'Freshly watered and peacefully thriving.',
    category: 'Nature',
    icon: 'lorc/sprout',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#739D5B', // Cozy garden sage-green leaves
      secondary: '#4E703E', // Deep stem green
      accent: '#F6E8A6', // Soft morning dewdrop
      stroke: INK,
    },
    swatches: [
      {
        id: 'spring_sprout',
        name: 'Garden Sage',
        colors: { primary: '#739D5B', secondary: '#4E703E', accent: '#F6E8A6', stroke: INK },
      },
      {
        id: 'autumn_maple',
        name: 'Autumn Spice',
        colors: { primary: '#DF8745', secondary: '#8E4F26', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'sakura_bud',
        name: 'Blossom Petal',
        colors: { primary: '#E097A4', secondary: '#5E8878', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        { kind: 'ellipse', cx: 0, cy: 0.5, rx: 3.8, ry: 1.6, fill: colors.secondary, stroke: ink, strokeWidth: 1.8 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        { kind: 'path', d: 'M 0 0.6 C -0.8 -4.8, 0.4 -9.6, 1.2 -12.6', fill: 'none', stroke: ink, strokeWidth: 4.6 },
        { kind: 'path', d: 'M 0 0.6 C -0.8 -4.8, 0.4 -9.6, 1.2 -12.6', fill: 'none', stroke: colors.secondary, strokeWidth: 2.2 },
        {
          kind: 'path',
          d: 'M 1.0 -11.8 C 4.8 -18.8, 14.0 -19.8, 15.8 -12.6 C 12.4 -8.2, 5.2 -8.6, 1.0 -11.8 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        { kind: 'path', d: 'M 2.2 -12.0 Q 8.4 -14.6 13.4 -12.8', fill: 'none', stroke: colors.secondary, strokeWidth: 1.4, skipInSilhouette: true },
        {
          kind: 'path',
          d: 'M 0.6 -11.2 C -2.6 -17.0, -11.0 -17.6, -12.6 -11.4 C -9.6 -7.6, -3.2 -8.0, 0.6 -11.2 Z',
          gradient: makeTone(colors.primary, 0.14, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        { kind: 'path', d: 'M -0.4 -11.4 Q -6.0 -13.6 -10.2 -11.8', fill: 'none', stroke: colors.secondary, strokeWidth: 1.4, skipInSilhouette: true },
        { kind: 'circle', cx: 9.8, cy: -15.2, r: 1.4, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
      ]);
    },
  },
];

export const HATS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  HATS.map((item) => [item.id, item])
);
