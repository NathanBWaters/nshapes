import { computePropFit, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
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

function makeTone(base: string, lift = 0.16, shade = 0.22): RigToneGradient {
  return {
    lit: mixHex(base, [255, 251, 242], lift),
    base,
    shadow: mixHex(base, [35, 26, 22], shade),
  };
}

function makePlushOrb(base: string, lift = 0.34, shade = 0.22): RigRadialGradient {
  return {
    cx: 0.36,
    cy: 0.32,
    r: 0.68,
    fx: 0.28,
    fy: 0.24,
    stops: [
      { offset: 0, color: mixHex(base, [255, 251, 242], lift) },
      { offset: 0.56, color: base },
      { offset: 1, color: mixHex(base, [35, 26, 22], shade) },
    ],
  };
}

function lighten(hex: string, ratio = 0.2): string {
  return mixHex(hex, [255, 251, 242], ratio);
}

const INK = MOCHI_INK;
const SW = 2.3;
const SW_INNER = MOCHI_STROKE.inner;
const SW_FINE = MOCHI_STROKE.delicate;

function propGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computePropFit(sockets.handR);
  return [{ kind: 'group', transform: fit.transform, children }];
}

/* -------------------------------------------------------------------------- */
/* 5 Free Handheld Storybook Props (Local (0,0) = sockets.handR right grip)   */
/* -------------------------------------------------------------------------- */

export const PROPS: readonly CosmeticItemDef[] = [
  /* 1. FOAM FINGER --------------------------------------------------------- */
  {
    id: 'foam_finger',
    name: 'Foam Finger',
    slot: 'prop',
    tagline: 'Certified #1 cozy Set-finding champion!',
    category: 'Fan Gear',
    icon: 'delapouite/hand-ok',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#C45345', // Vintage stadium terracotta red
      secondary: '#F8F2E6', // Warm cream #1 print
      accent: '#E9C358', // Mustard cuff trim
      stroke: INK,
    },
    swatches: [
      {
        id: 'stadium_red',
        name: 'Vintage Red',
        colors: { primary: '#C45345', secondary: '#F8F2E6', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'team_denim',
        name: 'Home Team Blue',
        colors: { primary: '#567B9E', secondary: '#F8F2E6', accent: '#E9C358', stroke: INK },
      },
      {
        id: 'tabletop_sage',
        name: 'NShapes Sage',
        colors: { primary: '#5D9186', secondary: '#F8F2E6', accent: '#DF904F', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'rotate(0)',
          children: [
            {
              kind: 'path',
              d: 'M -5.8 3.0 L -6.2 -7.6 C -6.2 -10.6, -3.8 -11.6, -3.5 -9.8 L -3.5 -22.5 C -3.5 -25.4, 1.7 -25.4, 1.7 -22.5 L 1.7 -10.8 C 3.4 -11.4, 4.8 -10.4, 4.8 -8.6 C 6.6 -8.8, 7.8 -7.8, 7.5 -5.8 C 9.0 -5.4, 9.4 -3.2, 8.0 -1.6 L 6.8 3.0 Z',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: SW,
            },
            {
              kind: 'path',
              d: 'M -5.8 -5.2 C -8.8 -4.8, -9.2 -1.2, -5.8 -0.4',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: 2.0,
            },
            { kind: 'path', d: 'M 1.7 -9.4 L 1.7 -6.0 M 4.4 -8.2 L 4.2 -5.4', fill: 'none', stroke: ink, strokeWidth: SW_INNER, skipInSilhouette: true },
            { kind: 'path', d: 'M -3.8 -5.4 L -2.0 -5.4 M -4.0 -3.4 L -2.2 -3.4 M -3.3 -6.5 L -3.6 -2.2 M -2.2 -6.5 L -2.5 -2.2', fill: 'none', stroke: colors.secondary, strokeWidth: SW_FINE, skipInSilhouette: true },
            { kind: 'path', d: 'M 0.5 -5.8 L 2.0 -6.8 L 2.0 -1.5 M 0.6 -1.5 L 3.5 -1.5', fill: 'none', stroke: colors.secondary, strokeWidth: 1.7, skipInSilhouette: true },
            { kind: 'rect', x: -6.2, y: 1.6, width: 13.4, height: 3.0, rx: 1.3, gradient: makeTone(colors.accent, 0.22, 0.18), stroke: ink, strokeWidth: 1.8 },
            { kind: 'path', d: 'M -1.8 -21.2 L -1.8 -13.0', fill: 'none', stroke: lighten(colors.primary, 0.34), strokeWidth: 1.4, lineCap: 'round', opacity: 0.72, skipInSilhouette: true },
          ],
        },
      ]);
    },
  },

  /* 2. MAGIC WAND ---------------------------------------------------------- */
  {
    id: 'magic_wand',
    name: 'Magic Wand',
    slot: 'prop',
    tagline: 'Waves away bad draws with warm golden starlight.',
    category: 'Fantasy',
    icon: 'lorc/crystal-wand',
    free: true,
    physics: 'floating',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: '#EFC959', // Warm honey-gold star finial
      secondary: '#6B527F', // Dusty plum wand shaft
      accent: '#97CBD2', // Pastel aqua magic trail
      stroke: INK,
    },
    swatches: [
      {
        id: 'starlight_gold',
        name: 'Starlight Gold',
        colors: { primary: '#EFC959', secondary: '#6B527F', accent: '#97CBD2', stroke: INK },
      },
      {
        id: 'blossom_fairy',
        name: 'Fairy Blossom',
        colors: { primary: '#E29AA8', secondary: '#F6EEE0', accent: '#F2DE95', stroke: INK },
      },
      {
        id: 'forest_sage',
        name: 'Woodland Staff',
        colors: { primary: '#81B086', secondary: '#8A5C3B', accent: '#F5E4A4', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -2.6, y2: 5.4, stroke: ink, strokeWidth: 4.8 },
        { kind: 'line', x1: 0, y1: 0, x2: -2.6, y2: 5.4, stroke: colors.secondary, strokeWidth: 2.4 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Feathered painterly golden aura halo around the wand star finial!
        {
          kind: 'circle',
          cx: 8.8,
          cy: -18.0,
          r: 10.6,
          radialGradient: {
            cx: 0.5,
            cy: 0.5,
            r: 0.5,
            stops: [
              { offset: 0, color: colors.primary, opacity: 0.45 },
              { offset: 0.55, color: colors.accent, opacity: 0.2 },
              { offset: 1, color: colors.accent, opacity: 0 },
            ],
          },
          skipInSilhouette: true,
        },
        { kind: 'path', d: 'M 2.2 -3.6 C -2.6 -7.2, 10.6 -10.0, 5.4 -14.6', fill: 'none', stroke: colors.accent, strokeWidth: 1.9, opacity: 0.85, skipInSilhouette: true },
        { kind: 'line', x1: 0, y1: 0, x2: 8.2, y2: -16.8, stroke: ink, strokeWidth: 5.0 },
        { kind: 'line', x1: 0, y1: 0, x2: 8.2, y2: -16.8, stroke: colors.secondary, strokeWidth: 2.5 },
        {
          kind: 'star',
          cx: 8.8,
          cy: -18.0,
          outer: 7.2,
          inner: 3.3,
          tips: 5,
          gradient: makeTone(colors.primary, 0.26, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        { kind: 'circle', cx: 8.8, cy: -18.0, r: 2.0, radialGradient: makePlushOrb(colors.accent, 0.36, 0.2), stroke: ink, strokeWidth: SW_FINE },
        { kind: 'sparkle', cx: 15.8, cy: -22.8, r: 2.6, fill: MOCHI_HIGHLIGHT, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        { kind: 'sparkle', cx: 1.4, cy: -21.4, r: 2.1, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
      ]);
    },
  },

  /* 3. RUBBER CHICKEN ------------------------------------------------------ */
  {
    id: 'rubber_chicken',
    name: 'Rubber Chicken',
    slot: 'prop',
    tagline: 'BWAAAK! Peak storybook comedic intimidation.',
    category: 'Silly Classics',
    icon: 'delapouite/pinata',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#EFC959', // Vintage butter-yellow rubber chicken
      secondary: '#C65143', // Screaming terracotta red beak & comb
      accent: MOCHI_HIGHLIGHT,
      stroke: INK,
    },
    swatches: [
      {
        id: 'classic_squawk',
        name: 'Classic Squawk',
        colors: { primary: '#EFC959', secondary: '#C65143', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'blush_chicken',
        name: 'Blush Cluck',
        colors: { primary: '#E29AA8', secondary: '#EFC959', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'golden_rooster',
        name: 'Golden Rooster',
        colors: { primary: '#DF9B48', secondary: '#4F7A6E', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'path', d: 'M -1 2 L -3.2 6.8 M -1 2 L 0.2 7.0 M 1.4 2 L 3.4 6.4', fill: 'none', stroke: ink, strokeWidth: 2.5 },
        { kind: 'path', d: 'M -1 2 L -3.2 6.8 M -1 2 L 0.2 7.0 M 1.4 2 L 3.4 6.4', fill: 'none', stroke: colors.primary, strokeWidth: 1.2 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'path',
          d: 'M -2.0 1.2 C -6.0 -3.2, -5.2 -9.6, 0.2 -11.5 C 3.0 -12.6, 4.8 -16.2, 4.2 -20.2 C 3.8 -23.8, 8.8 -24.4, 10.4 -20.8 C 11.2 -18.2, 8.8 -13.0, 7.6 -9.6 C 9.6 -6.0, 7.6 -0.4, 2.2 1.4 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M 4.0 -22.6 C 2.8 -25.8, 5.8 -26.6, 6.6 -24.2 C 7.8 -26.6, 10.4 -25.6, 9.6 -22.4 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.7,
        },
        {
          kind: 'path',
          d: 'M 9.6 -21.0 L 16.0 -23.0 L 11.8 -18.8 L 15.8 -16.2 L 9.2 -17.5 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.9,
        },
        { kind: 'polygon', points: '10.5,-19.8 14.4,-20.2 10.5,-18.0', fill: '#6D231D', skipInSilhouette: true },
        { kind: 'ellipse', cx: 9.4, cy: -16.0, rx: 1.3, ry: 1.8, fill: colors.secondary, stroke: ink, strokeWidth: 1.3 },
        { kind: 'circle', cx: 7.6, cy: -20.6, r: 2.1, fill: colors.accent, stroke: ink, strokeWidth: 1.5, skipInSilhouette: true },
        { kind: 'circle', cx: 8.2, cy: -20.6, r: 0.9, fill: ink, skipInSilhouette: true },
        {
          kind: 'path',
          d: 'M -1.4 -6.8 C 1.8 -8.4, 4.8 -6.0, 3.5 -3.2 C 2.2 -1.2, -1.4 -2.6, -1.4 -6.8 Z',
          fill: lighten(colors.primary, 0.2),
          stroke: ink,
          strokeWidth: 1.6,
        },
      ]);
    },
  },

  /* 4. CHAMPION TROPHY ----------------------------------------------------- */
  {
    id: 'champion_trophy',
    name: 'Champion Trophy',
    slot: 'prop',
    tagline: 'Antique gold proof of unbeaten tabletop mastery.',
    category: 'Royalty',
    icon: 'lorc/trophy',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#E6BC52', // Warm antique championship gold
      secondary: '#6B462B', // Polished walnut pedestal
      accent: MOCHI_HIGHLIGHT,
      stroke: INK,
    },
    swatches: [
      {
        id: 'grand_gold',
        name: 'Antique Gold',
        colors: { primary: '#E6BC52', secondary: '#6B462B', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'pewter_cup',
        name: 'Pewter Cup',
        colors: { primary: '#CFD5DC', secondary: '#3E393A', accent: '#83B4CE', stroke: INK },
      },
      {
        id: 'ruby_chalice',
        name: 'Crimson Chalice',
        colors: { primary: '#DFAA46', secondary: '#8A3832', accent: '#F5E4A4', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0 -1.5) rotate(6)',
          children: [
            { kind: 'path', d: 'M -6.2 -18.0 C -11.6 -17.8, -11.4 -10.6, -4.8 -10.4', fill: 'none', stroke: ink, strokeWidth: 4.0 },
            { kind: 'path', d: 'M -6.2 -18.0 C -11.6 -17.8, -11.4 -10.6, -4.8 -10.4', fill: 'none', stroke: colors.primary, strokeWidth: 1.9 },
            { kind: 'path', d: 'M 6.2 -18.0 C 11.6 -17.8, 11.4 -10.6, 4.8 -10.4', fill: 'none', stroke: ink, strokeWidth: 4.0 },
            { kind: 'path', d: 'M 6.2 -18.0 C 11.6 -17.8, 11.4 -10.6, 4.8 -10.4', fill: 'none', stroke: colors.primary, strokeWidth: 1.9 },
            { kind: 'rect', x: -1.8, y: -7.8, width: 3.6, height: 6.0, fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
            { kind: 'path', d: 'M -5.4 -2.0 L 5.4 -2.0 L 6.4 2.6 L -6.4 2.6 Z', gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: 2.0 },
            {
              kind: 'path',
              d: 'M -7.8 -20.5 L 7.8 -20.5 C 7.8 -11.5, 4.8 -7.6, 0 -7.6 C -4.8 -7.6, -7.8 -11.5, -7.8 -20.5 Z',
              gradient: makeTone(colors.primary, 0.22, 0.22),
              stroke: ink,
              strokeWidth: SW,
            },
            { kind: 'rect', x: -8.5, y: -22.2, width: 17.0, height: 2.4, rx: 1.1, fill: lighten(colors.primary, 0.22), stroke: ink, strokeWidth: 1.8 },
            { kind: 'rim', d: 'M -4.8 -18.2 C -4.6 -14.0, -3.4 -11.2, -2.0 -9.8', strokeWidth: 1.6, opacity: 0.6 },
            { kind: 'star', cx: 0, cy: -14.2, outer: 3.4, inner: 1.5, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: SW_FINE },
            { kind: 'sparkle', cx: 8.6, cy: -23.8, r: 2.5, fill: MOCHI_HIGHLIGHT, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
          ],
        },
      ]);
    },
  },

  /* 5. LOLLIPOP ------------------------------------------------------------ */
  {
    id: 'lollipop',
    name: 'Lollipop',
    slot: 'prop',
    tagline: 'Sweet storybook victory on a giant carnival swirl.',
    category: 'Sweet & Cute',
    icon: 'lorc/flowers',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'pet_blush',
    defaultColors: {
      primary: '#C95A4E', // Vintage strawberry-cherry swirl
      secondary: '#F8F1E3', // Warm vanilla cream swirl & stick
      accent: '#639B8F', // Muted sage-teal bow ribbon
      stroke: INK,
    },
    swatches: [
      {
        id: 'cherry_swirl',
        name: 'Strawberry Cream',
        colors: { primary: '#C95A4E', secondary: '#F8F1E3', accent: '#639B8F', stroke: INK },
      },
      {
        id: 'cotton_candy',
        name: 'Pastel Candy',
        colors: { primary: '#D88E9B', secondary: '#D4E9F0', accent: '#EFC959', stroke: INK },
      },
      {
        id: 'citrus_twist',
        name: 'Tangerine Twist',
        colors: { primary: '#E28642', secondary: '#F6E8B8', accent: '#C96D7C', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: -1.8, y2: 5.0, stroke: ink, strokeWidth: 4.2 },
        { kind: 'line', x1: 0, y1: 0, x2: -1.8, y2: 5.0, stroke: colors.secondary, strokeWidth: 2.1 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        { kind: 'line', x1: 0, y1: 0, x2: 6.2, y2: -13.6, stroke: ink, strokeWidth: 4.2 },
        { kind: 'line', x1: 0, y1: 0, x2: 6.2, y2: -13.6, stroke: colors.secondary, strokeWidth: 2.1 },
        { kind: 'polygon', points: '3.6,-8.0 -0.6,-10.2 0.7,-5.6', fill: colors.accent, stroke: ink, strokeWidth: 1.5 },
        { kind: 'polygon', points: '3.6,-8.0 8.4,-8.4 6.6,-4.4', fill: colors.accent, stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: 3.8, cy: -7.8, r: 1.6, fill: colors.accent, stroke: ink, strokeWidth: 1.3 },
        {
          kind: 'circle',
          cx: 7.8,
          cy: -17.4,
          r: 8.1,
          radialGradient: makePlushOrb(colors.secondary, 0.14, 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M 7.8 -17.4 C 9.6 -17.4, 10.4 -15.6, 9.2 -14.2 C 7.6 -12.6, 4.6 -13.6, 4.0 -16.0 C 3.0 -19.2, 5.6 -22.5, 9.2 -22.6 C 12.8 -22.8, 14.8 -19.4, 13.8 -15.6 C 12.6 -11.8, 8.8 -10.2, 5.0 -11.4',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.6,
          skipInSilhouette: true,
        },
        { kind: 'path', d: 'M 2.8 -19.6 C 3.8 -22.4, 6.6 -23.4, 9.2 -23.0', fill: 'none', stroke: MOCHI_HIGHLIGHT, strokeWidth: 1.9, opacity: 0.85, skipInSilhouette: true },
      ]);
    },
  },
];

export const PROPS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  PROPS.map((item) => [item.id, item])
);
