import { COLORS } from '@/utils/colors';
import { computePropFit } from '../mannequin';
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
const SW = 2.2;

function propGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computePropFit(sockets.handR);
  return [{ kind: 'group', transform: fit.transform, children }];
}

/* -------------------------------------------------------------------------- */
/* 5 Free Handheld Props (Local (0,0) = sockets.handR right-hand grip)        */
/* -------------------------------------------------------------------------- */

export const PROPS: readonly CosmeticItemDef[] = [
  /* 1. FOAM FINGER --------------------------------------------------------- */
  {
    id: 'foam_finger',
    name: 'Foam Finger',
    slot: 'prop',
    tagline: 'Certified #1 Set-finding champion!',
    category: 'Fan Gear',
    icon: 'delapouite/hand-ok',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#EF4444', // Stadium foam red
      secondary: '#FFFFFF', // Crisp #1 print
      accent: COLORS.actionYellow, // Wrist cuff trim
      stroke: INK,
    },
    swatches: [
      {
        id: 'stadium_red',
        name: 'Stadium Red',
        colors: { primary: '#EF4444', secondary: '#FFFFFF', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'team_blue',
        name: 'Home Team Blue',
        colors: { primary: '#2563EB', secondary: '#FFFFFF', accent: '#FFDE00', stroke: INK },
      },
      {
        id: 'tabletop_teal',
        name: 'NShapes Teal',
        colors: { primary: '#16AA98', secondary: '#FFFDF7', accent: '#FF9538', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'rotate(12)',
          children: [
            // Oversized chunky stadium foam hand pointing proudly skyward!
            {
              kind: 'path',
              d: 'M -6.2 3.2 L -6.8 -8.2 C -6.8 -11.5, -4.0 -12.5, -3.5 -10.5 L -3.4 -24.5 C -3.4 -27.2, 1.4 -27.2, 1.4 -24.5 L 1.4 -11.8 C 3.5 -12.4, 5.2 -11.4, 5.2 -9.4 C 7.2 -9.6, 8.6 -8.4, 8.2 -6.2 C 9.8 -5.8, 10.2 -3.4, 8.8 -1.8 L 7.4 3.2 Z',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: SW,
            },
            // Curled thumb & knuckle creases
            {
              kind: 'path',
              d: 'M -6.4 -5.8 C -9.6 -5.2, -10.2 -1.2, -6.4 -0.4',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: 2.0,
            },
            {
              kind: 'path',
              d: 'M 1.4 -10.2 L 1.4 -6.6 M 4.8 -9.0 L 4.6 -5.8',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.5,
              skipInSilhouette: true,
            },
            // Bold vector "#1" emblem on the foam palm!
            {
              kind: 'path',
              d: 'M -4.2 -5.8 L -2.2 -5.8 M -4.4 -3.6 L -2.4 -3.6 M -3.6 -7.0 L -4.0 -2.4 M -2.4 -7.0 L -2.8 -2.4',
              fill: 'none',
              stroke: colors.secondary,
              strokeWidth: 1.1,
              skipInSilhouette: true,
            },
            {
              kind: 'path',
              d: 'M 0.5 -6.2 L 2.2 -7.4 L 2.2 -1.6 M 0.6 -1.6 L 3.8 -1.6',
              fill: 'none',
              stroke: colors.secondary,
              strokeWidth: 1.8,
              skipInSilhouette: true,
            },
            // Cuff rim at grip wrist
            {
              kind: 'rect',
              x: -6.8,
              y: 1.8,
              width: 14.6,
              height: 3.2,
              rx: 1.4,
              fill: colors.accent,
              stroke: ink,
              strokeWidth: 1.8,
            },
            { kind: 'rim', d: 'M -1.8 -23.5 L -1.8 -13.5', strokeWidth: 1.8, opacity: 0.6 },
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
    tagline: 'Waves away bad draws with a shower of sparks.',
    category: 'Fantasy',
    icon: 'lorc/crystal-wand',
    free: true,
    physics: 'floating',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: COLORS.actionYellow, // Radiant star tip
      secondary: '#7C3AED', // Mystic violet handle
      accent: '#67E8F9', // Sparkling magic trail
      stroke: INK,
    },
    swatches: [
      {
        id: 'starlight_gold',
        name: 'Starlight Gold',
        colors: { primary: COLORS.actionYellow, secondary: '#7C3AED', accent: '#67E8F9', stroke: INK },
      },
      {
        id: 'bubblegum_fairy',
        name: 'Fairy Blossom',
        colors: { primary: '#F472B6', secondary: '#FFFDF7', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'emerald_sage',
        name: 'Emerald Staff',
        colors: { primary: '#34D399', secondary: '#92400E', accent: '#FEF08A', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Lower wand pommel extending neatly below paw grip
        {
          kind: 'line',
          x1: 0,
          y1: 0,
          x2: -3.2,
          y2: 6.4,
          stroke: ink,
          strokeWidth: 5.0,
        },
        {
          kind: 'line',
          x1: 0,
          y1: 0,
          x2: -3.2,
          y2: 6.4,
          stroke: colors.secondary,
          strokeWidth: 2.5,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Glowing spiral magic ribbon trail weaving up the wand!
        {
          kind: 'path',
          d: 'M 2.5 -4 C -3 -8, 12 -11, 6 -16',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 2.0,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        // Tapered royal wand shaft rising diagonally up-right
        {
          kind: 'line',
          x1: 0,
          y1: 0,
          x2: 9.2,
          y2: -18.2,
          stroke: ink,
          strokeWidth: 5.2,
        },
        {
          kind: 'line',
          x1: 0,
          y1: 0,
          x2: 9.2,
          y2: -18.2,
          stroke: colors.secondary,
          strokeWidth: 2.7,
        },
        // Gleaming 5-point magic star finial at wand apex!
        {
          kind: 'star',
          cx: 9.8,
          cy: -19.5,
          outer: 7.8,
          inner: 3.6,
          tips: 5,
          gradient: makeTone(colors.primary, 0.34, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Center crystal jewel inside star
        { kind: 'circle', cx: 9.8, cy: -19.5, r: 2.1, fill: colors.accent, stroke: ink, strokeWidth: 1.2 },
        // Twinkling magic sparkles orbiting the star tip
        { kind: 'sparkle', cx: 17.5, cy: -24.5, r: 2.8, fill: '#FFFDF5', stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        { kind: 'sparkle', cx: 1.8, cy: -23.2, r: 2.2, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
      ]);
    },
  },

  /* 3. RUBBER CHICKEN ------------------------------------------------------ */
  {
    id: 'rubber_chicken',
    name: 'Rubber Chicken',
    slot: 'prop',
    tagline: 'BWAAAK! Maximum comedic intimidation.',
    category: 'Silly Classics',
    icon: 'delapouite/pinata',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#FFDE00', // Squeaky comedy yellow
      secondary: '#EF4444', // Screaming red beak & comb
      accent: '#FFFDF7', // Wide googly eyeball
      stroke: INK,
    },
    swatches: [
      {
        id: 'classic_squawk',
        name: 'Classic Squawk',
        colors: { primary: '#FFDE00', secondary: '#EF4444', accent: '#FFFDF7', stroke: INK },
      },
      {
        id: 'disco_chicken',
        name: 'Neon Cluck',
        colors: { primary: '#F472B6', secondary: '#FFDE00', accent: '#FFFDF7', stroke: INK },
      },
      {
        id: 'golden_goose',
        name: 'Golden Rooster',
        colors: { primary: '#F59E0B', secondary: '#0F766E', accent: '#FFFDF7', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Comical floppy chicken feet dangling below the grip!
        {
          kind: 'path',
          d: 'M -1 2 L -3.5 7.5 M -1 2 L 0.2 7.8 M 1.5 2 L 3.8 7.0',
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.6,
        },
        {
          kind: 'path',
          d: 'M -1 2 L -3.5 7.5 M -1 2 L 0.2 7.8 M 1.5 2 L 3.8 7.0',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.3,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Plump rubber chicken body + curved floppy neck rising upward!
        {
          kind: 'path',
          d: 'M -2.2 1.2 C -6.5 -3.5, -5.8 -10.5, 0.2 -12.5 C 3.2 -13.6, 5.2 -17.5, 4.6 -22.0 C 4.2 -25.8, 9.6 -26.5, 11.2 -22.5 C 12.2 -19.8, 9.5 -14.2, 8.2 -10.5 C 10.5 -6.5, 8.2 -0.5, 2.4 1.5 Z',
          gradient: makeTone(colors.primary, 0.28, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Floppy red rooster comb on top of head
        {
          kind: 'path',
          d: 'M 4.4 -24.5 C 3.0 -28.0, 6.2 -29.0, 7.2 -26.2 C 8.4 -29.0, 11.4 -27.8, 10.4 -24.2 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.7,
        },
        // Wide-open screaming rubber chicken beak!
        {
          kind: 'path',
          d: 'M 10.5 -22.8 L 17.5 -25.0 L 12.8 -20.4 L 17.2 -17.6 L 10.0 -19.0 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Dark gaping squawk mouth interior
        {
          kind: 'polygon',
          points: '11.4,-21.4 15.8,-21.8 11.4,-19.6',
          fill: '#7F1D1D',
          skipInSilhouette: true,
        },
        // Tiny dangling red wattle under chin
        { kind: 'ellipse', cx: 10.2, cy: -17.4, rx: 1.4, ry: 2.0, fill: colors.secondary, stroke: ink, strokeWidth: 1.3 },
        // Googly wide-eyed comic stare
        { kind: 'circle', cx: 8.2, cy: -22.4, r: 2.3, fill: colors.accent, stroke: ink, strokeWidth: 1.5, skipInSilhouette: true },
        { kind: 'circle', cx: 8.8, cy: -22.4, r: 1.0, fill: ink, skipInSilhouette: true },
        // Stubby sculpted rubber wing on side
        {
          kind: 'path',
          d: 'M -1.5 -7.5 C 2.0 -9.2, 5.2 -6.5, 3.8 -3.5 C 2.5 -1.4, -1.5 -2.8, -1.5 -7.5 Z',
          fill: mixHex(colors.primary, [255, 253, 245], 0.22),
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
    tagline: 'Solid gold proof of unbeaten tabletop mastery.',
    category: 'Royalty',
    icon: 'lorc/trophy',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#FBBF24', // Gleaming championship gold
      secondary: '#78350F', // Polished walnut pedestal base
      accent: '#FFFDF5', // Victory star & specular shine
      stroke: INK,
    },
    swatches: [
      {
        id: 'grand_gold',
        name: 'Grand Gold',
        colors: { primary: '#FBBF24', secondary: '#78350F', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'platinum_cup',
        name: 'Platinum Cup',
        colors: { primary: '#E2E8F0', secondary: '#1E293B', accent: '#38BDF8', stroke: INK },
      },
      {
        id: 'ruby_chalice',
        name: 'Ruby Grandmaster',
        colors: { primary: '#F59E0B', secondary: '#991B1B', accent: '#FFDE00', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(2 -2) rotate(8)',
          children: [
            // Twin curved trophy ear handles
            {
              kind: 'path',
              d: 'M -6.8 -19.5 C -12.8 -19.2, -12.6 -11.5, -5.2 -11.2',
              fill: 'none',
              stroke: ink,
              strokeWidth: 4.2,
            },
            {
              kind: 'path',
              d: 'M -6.8 -19.5 C -12.8 -19.2, -12.6 -11.5, -5.2 -11.2',
              fill: 'none',
              stroke: colors.primary,
              strokeWidth: 2.0,
            },
            {
              kind: 'path',
              d: 'M 6.8 -19.5 C 12.8 -19.2, 12.6 -11.5, 5.2 -11.2',
              fill: 'none',
              stroke: ink,
              strokeWidth: 4.2,
            },
            {
              kind: 'path',
              d: 'M 6.8 -19.5 C 12.8 -19.2, 12.6 -11.5, 5.2 -11.2',
              fill: 'none',
              stroke: colors.primary,
              strokeWidth: 2.0,
            },
            // Trophy stem & walnut pedestal held at (0, 0)
            {
              kind: 'rect',
              x: -2.0,
              y: -8.5,
              width: 4.0,
              height: 6.5,
              fill: colors.primary,
              stroke: ink,
              strokeWidth: 1.8,
            },
            {
              kind: 'path',
              d: 'M -5.8 -2.2 L 5.8 -2.2 L 7.0 2.8 L -7.0 2.8 Z',
              gradient: makeTone(colors.secondary),
              stroke: ink,
              strokeWidth: 2.0,
            },
            // Golden chalice cup bowl!
            {
              kind: 'path',
              d: 'M -8.4 -22.2 L 8.4 -22.2 C 8.4 -12.5, 5.2 -8.2, 0 -8.2 C -5.2 -8.2, -8.4 -12.5, -8.4 -22.2 Z',
              gradient: makeTone(colors.primary, 0.36, 0.25),
              stroke: ink,
              strokeWidth: SW,
            },
            // Embossed top rim lip
            {
              kind: 'rect',
              x: -9.2,
              y: -24.0,
              width: 18.4,
              height: 2.6,
              rx: 1.2,
              fill: mixHex(colors.primary, [255, 253, 245], 0.3),
              stroke: ink,
              strokeWidth: 1.8,
            },
            // Center embossed victory star
            {
              kind: 'star',
              cx: 0,
              cy: -15.5,
              outer: 3.8,
              inner: 1.7,
              tips: 5,
              fill: colors.accent,
              stroke: ink,
              strokeWidth: 1.2,
            },
            // Gleaming top sparkle
            { kind: 'sparkle', cx: 9.2, cy: -25.8, r: 2.6, fill: '#FFFDF5', stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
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
    tagline: 'Sweet victory on a giant carnival swirl.',
    category: 'Sweet & Cute',
    icon: 'lorc/flowers',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'pet_blush',
    defaultColors: {
      primary: '#EF4444', // Cherry candy swirl
      secondary: '#FFFDF7', // Vanilla cream swirl & stick
      accent: '#16AA98', // Cheerful teal bow ribbon
      stroke: INK,
    },
    swatches: [
      {
        id: 'cherry_swirl',
        name: 'Cherry Swirl',
        colors: { primary: '#EF4444', secondary: '#FFFDF7', accent: '#16AA98', stroke: INK },
      },
      {
        id: 'cotton_candy',
        name: 'Cotton Candy',
        colors: { primary: '#EC4899', secondary: '#BAE6FD', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'citrus_pop',
        name: 'Tangerine Twist',
        colors: { primary: '#FF9538', secondary: '#FEF08A', accent: '#EC4899', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Lower candy stick peeking neatly below hand grip
        { kind: 'line', x1: 0, y1: 0, x2: -2.0, y2: 5.5, stroke: ink, strokeWidth: 4.4 },
        { kind: 'line', x1: 0, y1: 0, x2: -2.0, y2: 5.5, stroke: colors.secondary, strokeWidth: 2.2 },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return propGroup(sockets, [
        // Crisp white candy stick rising diagonally up-right
        { kind: 'line', x1: 0, y1: 0, x2: 6.8, y2: -14.8, stroke: ink, strokeWidth: 4.4 },
        { kind: 'line', x1: 0, y1: 0, x2: 6.8, y2: -14.8, stroke: colors.secondary, strokeWidth: 2.2 },
        // Cute bow ribbon tied right beneath the candy disc
        {
          kind: 'polygon',
          points: '4.0,-8.8 -0.6,-11.2 0.8,-6.2',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.5,
        },
        {
          kind: 'polygon',
          points: '4.0,-8.8 9.2,-9.2 7.2,-4.8',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.5,
        },
        { kind: 'circle', cx: 4.2, cy: -8.6, r: 1.7, fill: colors.accent, stroke: ink, strokeWidth: 1.3 },
        // Giant round carnival candy disc!
        {
          kind: 'circle',
          cx: 8.6,
          cy: -18.8,
          r: 8.6,
          gradient: makeTone(colors.secondary, 0.1, 0.14),
          stroke: ink,
          strokeWidth: SW,
        },
        // Playful spiral candy swirl inside disc
        {
          kind: 'path',
          d: 'M 8.6 -18.8 C 10.6 -18.8, 11.4 -16.8, 10.2 -15.4 C 8.4 -13.6, 5.2 -14.6, 4.4 -17.2 C 3.4 -20.8, 6.2 -24.4, 10.2 -24.6 C 14.2 -24.8, 16.4 -21.0, 15.2 -16.8 C 14.0 -12.8, 9.8 -11.0, 5.6 -12.4',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 2.8,
          skipInSilhouette: true,
        },
        // Glossy sugar-coat crescent highlight
        {
          kind: 'path',
          d: 'M 3.2 -21.2 C 4.2 -24.2, 7.2 -25.4, 10.2 -25.0',
          fill: 'none',
          stroke: '#FFFFFF',
          strokeWidth: 2.0,
          opacity: 0.85,
          skipInSilhouette: true,
        },
      ]);
    },
  },
];

export const PROPS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  PROPS.map((item) => [item.id, item])
);
