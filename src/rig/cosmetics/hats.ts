import { COLORS } from '@/utils/colors';
import { computeHatFit } from '../mannequin';
import {
  CharacterSockets,
  CosmeticItemDef,
  RigShapeSpec,
  RigToneGradient,
} from '../types';

/* -------------------------------------------------------------------------- */
/* Storybook 2-Tone Color Shading Helpers (Warm Top-Left -> Cool Bottom-Right) */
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

/** Builds a 3-stop Tactile Tabletop Storybook gradient from any swatch hex. */
function makeTone(base: string, lift = 0.28, shade = 0.28): RigToneGradient {
  return {
    lit: mixHex(base, [255, 253, 245], lift), // Warm sunlit #FFFDF5
    base,
    shadow: mixHex(base, [30, 41, 59], shade), // Cool slate bounce #1E293B
  };
}

/** Wraps hat shapes cleanly in the character's parametric hat-socket transform. */
function hatGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeHatFit(sockets.hat);
  return [{ kind: 'group', transform: fit.transform, children }];
}

const INK = COLORS.slateCharcoal;
const SW = 2.3;

/* -------------------------------------------------------------------------- */
/* 12 Free Parametric Hats (Canonical Local Space: Band x in [-15, 15], y=0)  */
/* -------------------------------------------------------------------------- */

export const HATS: readonly CosmeticItemDef[] = [
  /* 1. PROPELLER BEANIE ---------------------------------------------------- */
  {
    id: 'propeller_beanie',
    name: 'Propeller Beanie',
    slot: 'hat',
    tagline: 'Ready for liftoff on every brainwave.',
    category: 'Silly Classics',
    icon: 'delapouite/jester-hat',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#EF4444', // Storybook red panel
      secondary: '#3B82F6', // Sky blue panel
      accent: COLORS.actionYellow, // Golden yellow panel & propeller
      stroke: INK,
    },
    swatches: [
      {
        id: 'classic',
        name: 'Carnival Classic',
        colors: { primary: '#EF4444', secondary: '#3B82F6', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'mint_berry',
        name: 'Mint & Berry',
        colors: { primary: '#16AA98', secondary: '#EC4899', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'sunset_pop',
        name: 'Sunset Pop',
        colors: { primary: '#FF9538', secondary: '#7C3AED', accent: '#FFFDF7', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Subtle rear beanie edge wrapping behind ears
        {
          kind: 'path',
          d: 'M -15.5 2 C -15.5 -6, 15.5 -6, 15.5 2 Z',
          fill: mixHex(colors.secondary, [30, 41, 59], 0.35),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Main beanie dome (left red, center yellow, right blue wedge panels)
        {
          kind: 'path',
          d: 'M -14.5 1.5 C -14.5 -10.5, -7 -14.5, 0 -14.5 C 7 -14.5, 14.5 -10.5, 14.5 1.5 Q 0 4.5 -14.5 1.5 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Right color panel
        {
          kind: 'path',
          d: 'M 0 -14.5 C 7 -14.5, 14.5 -10.5, 14.5 1.5 Q 8 3.6 3.5 3.2 C 4.2 -5.5, 2.5 -11.5, 0 -14.5 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Center cheerful wedge panel
        {
          kind: 'path',
          d: 'M 0 -14.5 C -3.8 -11, -5 -4.5, -4.5 3.1 Q 0 3.9 4.5 3.1 C 5 -4.5, 3.8 -11, 0 -14.5 Z',
          gradient: makeTone(colors.accent),
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Snug ribbed beanie cuff rim
        {
          kind: 'path',
          d: 'M -15.4 0.5 Q 0 4.8 15.4 0.5 L 15.2 3.6 Q 0 7.6 -15.2 3.6 Z',
          gradient: makeTone(colors.secondary, 0.2, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Propeller mast stem
        {
          kind: 'line',
          x1: 0,
          y1: -14.5,
          x2: 0,
          y2: -19.5,
          stroke: ink,
          strokeWidth: 2.6,
        },
        // Sweeping twin propeller blades (slight 3/4 tilt for dynamic spin read)
        {
          kind: 'group',
          transform: 'translate(0 -19.5) rotate(-7)',
          children: [
            {
              kind: 'ellipse',
              cx: -8.2,
              cy: 0,
              rx: 7.4,
              ry: 2.3,
              gradient: makeTone(colors.accent),
              stroke: ink,
              strokeWidth: 2.0,
            },
            {
              kind: 'ellipse',
              cx: 8.2,
              cy: 0,
              rx: 7.4,
              ry: 2.3,
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: 2.0,
            },
            {
              kind: 'circle',
              cx: 0,
              cy: 0,
              r: 2.6,
              fill: COLORS.ivoryCard,
              stroke: ink,
              strokeWidth: 2.0,
            },
          ],
        },
        // Sunlit crown sheen
        {
          kind: 'rim',
          d: 'M -10 -7.5 C -7.5 -11.5, -3.5 -12.5, -1 -12.5',
          strokeWidth: 2.0,
          opacity: 0.6,
        },
      ]);
    },
  },

  /* 2. TINY TOP HAT -------------------------------------------------------- */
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
      primary: '#2B2D38', // Charcoal silk
      secondary: '#DC2626', // Crimson hatband
      accent: COLORS.actionYellow, // Brass buckle
      stroke: INK,
    },
    swatches: [
      {
        id: 'velvet_crimson',
        name: 'Gala Crimson',
        colors: { primary: '#2B2D38', secondary: '#DC2626', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'plum_magician',
        name: 'Stage Magician',
        colors: { primary: '#4C1D95', secondary: '#16AA98', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'ivory_dandy',
        name: 'Ivory Dandy',
        colors: { primary: '#FFFDF7', secondary: '#0F766E', accent: '#FF9538', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Jaunty canted rear half of curled brim
        {
          kind: 'group',
          transform: 'translate(2 -1) rotate(9)',
          children: [
            {
              kind: 'ellipse',
              cx: 0,
              cy: 0.8,
              rx: 13.5,
              ry: 3.6,
              fill: mixHex(colors.primary, [30, 41, 59], 0.4),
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
          transform: 'translate(2 -1) rotate(9)',
          children: [
            // Front upturned curled brim lip
            {
              kind: 'path',
              d: 'M -13.5 0.5 Q 0 5.4 13.5 0.5 Q 14.2 -1.2 11 -1.2 L -11 -1.2 Q -14.2 -1.2 -13.5 0.5 Z',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: SW,
            },
            // Flared mini stovepipe cylinder
            {
              kind: 'path',
              d: 'M -8.6 0.6 L -10.4 -16.8 Q 0 -19.2 10.4 -16.8 L 8.6 0.6 Q 0 3.2 -8.6 0.6 Z',
              gradient: makeTone(colors.primary, 0.22, 0.34),
              stroke: ink,
              strokeWidth: SW,
            },
            // Top elliptical silk crown rim
            {
              kind: 'ellipse',
              cx: 0,
              cy: -16.8,
              rx: 10.3,
              ry: 2.6,
              fill: mixHex(colors.primary, [255, 253, 245], 0.22),
              stroke: ink,
              strokeWidth: 2.0,
            },
            // Bold ribbon sash
            {
              kind: 'path',
              d: 'M -8.8 -3.4 Q 0 -0.8 8.8 -3.4 L 8.6 0.6 Q 0 3.1 -8.6 0.6 Z',
              gradient: makeTone(colors.secondary),
              stroke: ink,
              strokeWidth: 1.9,
            },
            // Gleaming gold buckle slightly right of center (3/4 view)
            {
              kind: 'rect',
              x: 0.8,
              y: -3.2,
              width: 4.2,
              height: 4.1,
              rx: 0.9,
              fill: colors.accent,
              stroke: ink,
              strokeWidth: 1.6,
            },
            {
              kind: 'rect',
              x: 2.1,
              y: -2.0,
              width: 1.6,
              height: 1.7,
              rx: 0.3,
              fill: colors.secondary,
            },
            // Vertical silk sheen highlight
            {
              kind: 'rim',
              d: 'M -6.2 -14 L -5.4 -4.8',
              strokeWidth: 2.2,
              opacity: 0.5,
            },
          ],
        },
      ]);
    },
  },

  /* 3. ROYAL CROWN --------------------------------------------------------- */
  {
    id: 'royal_crown',
    name: 'Royal Crown',
    slot: 'hat',
    tagline: 'Heavy is the head that chains 10 Sets.',
    category: 'Royalty',
    icon: 'lorc/crown',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#FBBF24', // Royal gold
      secondary: '#DC2626', // Plush crimson velvet
      accent: '#16AA98', // Emerald-teal center jewel
      stroke: INK,
    },
    swatches: [
      {
        id: 'sovereign_gold',
        name: 'Sovereign Gold',
        colors: { primary: '#FBBF24', secondary: '#DC2626', accent: '#16AA98', stroke: INK },
      },
      {
        id: 'frost_silver',
        name: 'Frost Monarch',
        colors: { primary: '#E2E8F0', secondary: '#2563EB', accent: '#38BDF8', stroke: INK },
      },
      {
        id: 'rose_empress',
        name: 'Rose Sovereign',
        colors: { primary: '#FDA4AF', secondary: '#7E22CE', accent: COLORS.actionYellow, stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Rear crown tips & plush velvet pillow peeking behind the front points
        {
          kind: 'path',
          d: 'M -12.5 0 L -9 -14 L -2 -9 L 4 -15 L 12 0 Z',
          fill: mixHex(colors.primary, [30, 41, 59], 0.32),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'ellipse',
          cx: 0,
          cy: -5.5,
          rx: 10.5,
          ry: 6.5,
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 2.0,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Iconic 5-point scalloped golden crown silhouette
        {
          kind: 'path',
          d: 'M -14 1.5 L -15.5 -12.5 L -7.2 -6.5 L 0 -17.2 L 7.2 -6.5 L 15.5 -12.5 L 14 1.5 Q 0 5.2 -14 1.5 Z',
          gradient: makeTone(colors.primary, 0.34, 0.25),
          stroke: ink,
          strokeWidth: SW,
        },
        // Lower embossed rim band
        {
          kind: 'path',
          d: 'M -13.8 -1.2 Q 0 2.5 13.8 -1.2 L 14 1.8 Q 0 5.4 -14 1.8 Z',
          fill: mixHex(colors.primary, [30, 41, 59], 0.16),
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Orb finials on the 3 tall tips
        { kind: 'circle', cx: -15.5, cy: -13.4, r: 2.2, fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
        { kind: 'circle', cx: 0, cy: -18.2, r: 2.6, fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
        { kind: 'circle', cx: 15.5, cy: -13.4, r: 2.2, fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
        // Center diamond jewel & flanking gems
        {
          kind: 'polygon',
          points: '0,-8.5 3.1,-4.2 0,-0.4 -3.1,-4.2',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.6,
        },
        { kind: 'circle', cx: -8.2, cy: -2.2, r: 2.0, fill: colors.secondary, stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: 8.2, cy: -2.2, r: 2.0, fill: colors.secondary, stroke: ink, strokeWidth: 1.5 },
        // Metallic glint sparkle
        {
          kind: 'sparkle',
          cx: -5.5,
          cy: -11.5,
          r: 2.4,
          fill: '#FFFDF5',
          stroke: ink,
          strokeWidth: 1.1,
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 4. PARTY CONE ---------------------------------------------------------- */
  {
    id: 'party_cone',
    name: 'Party Cone',
    slot: 'hat',
    tagline: 'Every match is your birthday.',
    category: 'Festive',
    icon: 'delapouite/party-popper',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#EC4899', // Confetti magenta
      secondary: COLORS.actionYellow, // Sunny gold dots/pom
      accent: '#16AA98', // Teal stripes/ruff
      stroke: INK,
    },
    swatches: [
      {
        id: 'confetti_pink',
        name: 'Confetti Pop',
        colors: { primary: '#EC4899', secondary: COLORS.actionYellow, accent: '#16AA98', stroke: INK },
      },
      {
        id: 'sky_fiesta',
        name: 'Sky Fiesta',
        colors: { primary: '#3B82F6', secondary: '#FF9538', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'berry_mint',
        name: 'Mint Sorbet',
        colors: { primary: '#16AA98', secondary: '#FFFDF7', accent: '#FF7169', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Fluttering rear ribbon streamers
        {
          kind: 'path',
          d: 'M -8 -2 C -15 0, -19 4, -21 9 C -17 8, -14 5, -10 2 Z',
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
          transform: 'translate(1 0) rotate(6)',
          children: [
            // Crisp party cone silhouette
            {
              kind: 'path',
              d: 'M -12 1.2 L 0 -20.5 L 12 1.2 Q 0 4.8 -12 1.2 Z',
              gradient: makeTone(colors.primary),
              stroke: ink,
              strokeWidth: SW,
            },
            // Diagonal festive stripe ribbon
            {
              kind: 'path',
              d: 'M -8.4 -5.3 Q 0 -2.6 8.4 -5.3 L 6.3 -9.1 Q 0 -6.8 -6.3 -9.1 Z',
              fill: colors.accent,
              stroke: ink,
              strokeWidth: 1.4,
            },
            // Playful polka dots
            { kind: 'circle', cx: -4.2, cy: -1.4, r: 1.9, fill: colors.secondary, skipInSilhouette: true },
            { kind: 'circle', cx: 4.4, cy: -1.6, r: 1.9, fill: colors.secondary, skipInSilhouette: true },
            { kind: 'circle', cx: 0.4, cy: -12.6, r: 1.7, fill: colors.secondary, skipInSilhouette: true },
            // Scalloped tissue-paper base ruff
            {
              kind: 'path',
              d: 'M -13.2 1.4 Q -9.5 5.4 -6 2.6 Q -3 6.0 0 3.2 Q 3 6.0 6 2.6 Q 9.5 5.4 13.2 1.4 Q 11.5 -0.6 9.5 0.6 Q 0 3.2 -9.5 0.6 Q -11.5 -0.6 -13.2 1.4 Z',
              gradient: makeTone(colors.secondary),
              stroke: ink,
              strokeWidth: 2.0,
            },
            // Fluffy starburst pom-pom at the peak!
            {
              kind: 'star',
              cx: 0,
              cy: -21.2,
              outer: 4.8,
              inner: 2.8,
              tips: 7,
              fill: colors.secondary,
              stroke: ink,
              strokeWidth: 1.9,
            },
            {
              kind: 'rim',
              d: 'M -7 -7 L -2.2 -16',
              strokeWidth: 2.0,
              opacity: 0.55,
            },
          ],
        },
      ]);
    },
  },

  /* 5. RUBBER DUCK PERCH --------------------------------------------------- */
  {
    id: 'rubber_duck_perch',
    name: 'Rubber Duck Perch',
    slot: 'hat',
    tagline: 'Squeaks loudly whenever you spot a Set.',
    category: 'Silly Classics',
    icon: 'delapouite/plastic-duck',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#FFDE00', // Iconic squeaky yellow
      secondary: '#FF7A1A', // Tangerine duck bill
      accent: '#38BDF8', // Splash bubble cushion
      stroke: INK,
    },
    swatches: [
      {
        id: 'bath_classic',
        name: 'Bath Classic',
        colors: { primary: '#FFDE00', secondary: '#FF7A1A', accent: '#38BDF8', stroke: INK },
      },
      {
        id: 'mallard_mint',
        name: 'Pond Mallard',
        colors: { primary: '#16AA98', secondary: '#FBBF24', accent: '#E0F2FE', stroke: INK },
      },
      {
        id: 'pink_flamingo_duck',
        name: 'Bubblegum Duck',
        colors: { primary: '#F472B6', secondary: '#FB923C', accent: '#FDE047', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Cute little bath-bubble cushion ring under the duck
        {
          kind: 'ellipse',
          cx: -1,
          cy: 0.5,
          rx: 12,
          ry: 3.6,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 2.0,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Plump rubber duck body with upturned cute tail left
        {
          kind: 'path',
          d: 'M -13.5 -7.5 C -11 -4.5, -11.5 1.5, -2 2.2 C 7.5 2.8, 12.5 -1, 11.5 -7 C 10.5 -11.5, 4 -10.5, -2.5 -9.5 C -8 -8.8, -11.5 -11.5, -13.5 -7.5 Z',
          gradient: makeTone(colors.primary, 0.3, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Round duck head sitting forward-right
        {
          kind: 'circle',
          cx: 4.8,
          cy: -13.4,
          r: 6.4,
          gradient: makeTone(colors.primary, 0.32, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Cheeky little head tuft feather
        {
          kind: 'path',
          d: 'M 2.5 -19.2 Q 4 -22.8 6.5 -20.2 Q 7.8 -22 8.2 -19',
          fill: colors.primary,
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Orange duck bill pointing 3/4 right!
        {
          kind: 'path',
          d: 'M 9.8 -14.8 C 14.5 -15.2, 16.4 -13.2, 15.8 -11.2 C 15.2 -9.4, 11.2 -9.6, 9.2 -11.2 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Glossy duck wing sculpted onto side
        {
          kind: 'path',
          d: 'M -7 -5.5 C -3 -8, 3.5 -7.2, 4.5 -3.6 C 5.2 -0.5, -2 1, -7.2 -1.8 Z',
          fill: mixHex(colors.primary, [255, 253, 245], 0.2),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Shiny black button eye + white catchlight
        { kind: 'circle', cx: 7.4, cy: -14.4, r: 1.7, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 7.9, cy: -15.0, r: 0.65, fill: '#FFFFFF', skipInSilhouette: true },
        // Little rosy duck cheek
        { kind: 'ellipse', cx: 5.0, cy: -11.5, rx: 1.6, ry: 1.0, fill: '#FF7169', opacity: 0.6, skipInSilhouette: true },
        // Foam soap bubbles around the perch base
        { kind: 'circle', cx: -10.5, cy: 1.2, r: 2.4, fill: '#FFFDF7', stroke: ink, strokeWidth: 1.5 },
        { kind: 'circle', cx: 9.8, cy: 1.0, r: 2.1, fill: '#FFFDF7', stroke: ink, strokeWidth: 1.5 },
        // Glossy rubber highlight
        { kind: 'rim', d: 'M 1.2 -16.8 C 2.6 -18.2, 5.2 -18.4, 6.8 -17.4', strokeWidth: 1.9, opacity: 0.7 },
      ]);
    },
  },

  /* 6. WIZARD HAT ---------------------------------------------------------- */
  {
    id: 'wizard_hat',
    name: 'Wizard Hat',
    slot: 'hat',
    tagline: 'Instant +100% arcane pattern vision.',
    category: 'Fantasy',
    icon: 'lorc/crystal-shine',
    free: true,
    physics: 'flowing',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#4338CA', // Starlight indigo
      secondary: '#FBBF24', // Golden astral sash & stars
      accent: '#16AA98', // Mystic teal gem
      stroke: INK,
    },
    swatches: [
      {
        id: 'astral_indigo',
        name: 'Astral Indigo',
        colors: { primary: '#4338CA', secondary: '#FBBF24', accent: '#16AA98', stroke: INK },
      },
      {
        id: 'forest_sage',
        name: 'Forest Sage',
        colors: { primary: '#0F766E', secondary: '#FFDE00', accent: '#FF9538', stroke: INK },
      },
      {
        id: 'crimson_archmage',
        name: 'Archmage Red',
        colors: { primary: '#991B1B', secondary: '#FDE047', accent: '#38BDF8', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Wide curling rear wizard brim framing behind the ears & head!
        {
          kind: 'ellipse',
          cx: 0,
          cy: 1.5,
          rx: 23.5,
          ry: 6.2,
          fill: mixHex(colors.primary, [30, 41, 59], 0.36),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Swooping front brim wave
        {
          kind: 'path',
          d: 'M -23.5 1.2 C -16 6.8, 16 7.0, 23.5 1.2 C 21 -2.2, 14 -2.2, 12.5 -1.4 L -12.5 -1.4 C -14 -2.2, -21 -2.2, -23.5 1.2 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Bent crooked arcane spire curving dramatically up-left then tipping right!
        {
          kind: 'path',
          d: 'M -13.2 -0.5 C -12 -10, -7 -19.5, -11.5 -23.5 C -5 -22.5, 4 -17.5, 13.2 -0.5 Q 0 3.4 -13.2 -0.5 Z',
          gradient: makeTone(colors.primary, 0.28, 0.3),
          stroke: ink,
          strokeWidth: SW,
        },
        // Golden astral sash band
        {
          kind: 'path',
          d: 'M -12.8 -4.2 Q 0 -0.5 12.8 -4.2 L 13.2 -0.5 Q 0 3.2 -13.2 -0.5 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Glowing mystic clasp gem at front center
        {
          kind: 'polygon',
          points: '1,-4.8 4.2,-1.6 1,1.6 -2.2,-1.6',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.6,
        },
        // Embroidered stars & crescent moon on cone
        {
          kind: 'star',
          cx: -4.2,
          cy: -11.2,
          outer: 3.1,
          inner: 1.4,
          tips: 5,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.1,
          skipInSilhouette: true,
        },
        {
          kind: 'sparkle',
          cx: 4.5,
          cy: -8.6,
          r: 2.3,
          fill: '#FFFDF5',
          stroke: ink,
          strokeWidth: 1.0,
          skipInSilhouette: true,
        },
        // Dangling charm star hanging off the bent wizard tip!
        {
          kind: 'line',
          x1: -11.2,
          y1: -23.0,
          x2: -13.2,
          y2: -17.5,
          stroke: colors.secondary,
          strokeWidth: 1.5,
        },
        {
          kind: 'star',
          cx: -13.4,
          cy: -16.4,
          outer: 2.8,
          inner: 1.3,
          tips: 5,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.3,
        },
        { kind: 'rim', d: 'M -10 -7 C -9.2 -13, -8.8 -17.5, -9.8 -20.5', strokeWidth: 2.0, opacity: 0.55 },
      ]);
    },
  },

  /* 7. CHEF TOQUE ---------------------------------------------------------- */
  {
    id: 'chef_toque',
    name: 'Chef Toque',
    slot: 'hat',
    tagline: 'Cooking up 5-star Set combos.',
    category: 'Craft & Career',
    icon: 'lorc/fluffy-cloud',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#FFFDF7', // Crisp starched ivory
      secondary: '#DC2626', // Bistro red stripe
      accent: COLORS.actionYellow, // Golden star button
      stroke: INK,
    },
    swatches: [
      {
        id: 'bistro_white',
        name: 'Paris Bistro',
        colors: { primary: '#FFFDF7', secondary: '#DC2626', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'pastry_pink',
        name: 'Pastry Chef',
        colors: { primary: '#FFF1F2', secondary: '#EC4899', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'midnight_sushi',
        name: 'Iron Chef',
        colors: { primary: '#334155', secondary: '#FF9538', accent: '#FFFDF7', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Subtle rear puff adding fullness behind the head
        {
          kind: 'circle',
          cx: -8,
          cy: -11,
          r: 7.2,
          fill: mixHex(colors.primary, [30, 41, 59], 0.16),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Billowy triple-puff chef toque cloud silhouette
        {
          kind: 'path',
          d: 'M -12.5 -4.5 C -18.5 -7.5, -18 -17, -9.5 -17.8 C -6.5 -23.5, 6.5 -23.5, 9.5 -17.8 C 18 -17, 18.5 -7.5, 12.5 -4.5 Z',
          gradient: makeTone(colors.primary, 0.15, 0.14),
          stroke: ink,
          strokeWidth: SW,
        },
        // Pleat crease lines inside puff
        {
          kind: 'path',
          d: 'M -5.8 -6.2 C -6.5 -10.5, -6.2 -14, -4.5 -16.5 M 5.8 -6.2 C 6.5 -10.5, 6.2 -14, 4.5 -16.5 M 0 -6.4 L 0 -17.2',
          fill: 'none',
          stroke: mixHex(colors.primary, [30, 41, 59], 0.26),
          strokeWidth: 1.7,
          skipInSilhouette: true,
        },
        // Tall starched headband collar
        {
          kind: 'path',
          d: 'M -12.8 -6.2 Q 0 -3.2 12.8 -6.2 L 13.4 2.0 Q 0 5.4 -13.4 2.0 Z',
          gradient: makeTone(colors.primary, 0.1, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Bistro stripe band along bottom rim
        {
          kind: 'path',
          d: 'M -13.2 -1.0 Q 0 2.2 13.2 -1.0 L 13.4 2.0 Q 0 5.4 -13.4 2.0 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Michelin star pin
        {
          kind: 'star',
          cx: 4.5,
          cy: -2.2,
          outer: 2.8,
          inner: 1.3,
          tips: 5,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.2,
        },
        { kind: 'rim', d: 'M -11.5 -14.2 C -9 -18.8, -4.5 -20.8, 0.5 -20.8', strokeWidth: 2.2, opacity: 0.7 },
      ]);
    },
  },

  /* 8. FROG BUCKET HAT ----------------------------------------------------- */
  {
    id: 'frog_bucket_hat',
    name: 'Frog Bucket Hat',
    slot: 'hat',
    tagline: 'Cozy street style with two extra eyeballs.',
    category: 'Critter Cute',
    icon: 'lorc/frog',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#4ADE80', // Cheerful pond green
      secondary: '#FFFDF7', // Eye sclera whites
      accent: '#FF7169', // Rosy frog cheeks
      stroke: INK,
    },
    swatches: [
      {
        id: 'pond_frog',
        name: 'Pond Green',
        colors: { primary: '#4ADE80', secondary: '#FFFDF7', accent: '#FF7169', stroke: INK },
      },
      {
        id: 'strawberry_frog',
        name: 'Strawberry Frog',
        colors: { primary: '#FB7185', secondary: '#FFFDF7', accent: '#FFDE00', stroke: INK },
      },
      {
        id: 'rainy_teal',
        name: 'Raindrop Teal',
        colors: { primary: '#2DD4BF', secondary: '#FFFDF7', accent: '#FB923C', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Rear floppy bucket brim wrapping cleanly behind ears/head
        {
          kind: 'path',
          d: 'M -20.5 3.8 C -18 -4.5, 18 -4.5, 20.5 3.8 Q 0 7.5 -20.5 3.8 Z',
          fill: mixHex(colors.primary, [30, 41, 59], 0.34),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Goofy twin bulging frog eye bumps on top of the bucket crown!
        {
          kind: 'circle',
          cx: -7.5,
          cy: -13.6,
          r: 5.1,
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'circle',
          cx: 7.5,
          cy: -13.6,
          r: 5.1,
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Bucket hat flat-top dome
        {
          kind: 'path',
          d: 'M -14.2 -1.2 L -12.6 -11.5 C -12 -14.5, 12 -14.5, 12.6 -11.5 L 14.2 -1.2 Q 0 2.5 -14.2 -1.2 Z',
          gradient: makeTone(colors.primary),
          stroke: ink,
          strokeWidth: SW,
        },
        // Front floppy stitched bucket brim dipping gently above brow
        {
          kind: 'path',
          d: 'M -20.5 3.4 C -17.5 -1.6, -15 -2.2, -14.2 -1.2 Q 0 2.4 14.2 -1.2 C 15 -2.2, 17.5 -1.6, 20.5 3.4 Q 0 7.8 -20.5 3.4 Z',
          gradient: makeTone(colors.primary, 0.16, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Stitched brim accent line
        {
          kind: 'path',
          d: 'M -16.8 2.4 Q 0 5.6 16.8 2.4',
          fill: 'none',
          stroke: mixHex(colors.primary, [30, 41, 59], 0.35),
          strokeWidth: 1.3,
          dashArray: '3 2.5',
          skipInSilhouette: true,
        },
        // Goofy frog eyeballs & pupils
        { kind: 'circle', cx: -7.2, cy: -13.8, r: 3.1, fill: colors.secondary, stroke: ink, strokeWidth: 1.6, skipInSilhouette: true },
        { kind: 'circle', cx: 7.6, cy: -13.8, r: 3.1, fill: colors.secondary, stroke: ink, strokeWidth: 1.6, skipInSilhouette: true },
        { kind: 'circle', cx: -6.4, cy: -14.0, r: 1.6, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 8.4, cy: -14.0, r: 1.6, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: -5.9, cy: -14.6, r: 0.6, fill: '#FFFFFF', skipInSilhouette: true },
        { kind: 'circle', cx: 8.9, cy: -14.6, r: 0.6, fill: '#FFFFFF', skipInSilhouette: true },
        // Cute stitched frog smile & rosy cheeks on the hat front
        {
          kind: 'path',
          d: 'M -4.2 -6.5 Q 0.4 -3.2 5.0 -6.5',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.8,
          skipInSilhouette: true,
        },
        { kind: 'ellipse', cx: -7.5, cy: -6.2, rx: 2.2, ry: 1.2, fill: colors.accent, opacity: 0.72, skipInSilhouette: true },
        { kind: 'ellipse', cx: 8.0, cy: -6.2, rx: 2.2, ry: 1.2, fill: colors.accent, opacity: 0.72, skipInSilhouette: true },
      ]);
    },
  },

  /* 9. COWBOY HAT ---------------------------------------------------------- */
  {
    id: 'cowboy_hat',
    name: 'Cowboy Hat',
    slot: 'hat',
    tagline: 'Fastest Set-slinger in the tabletop west.',
    category: 'Adventure',
    icon: 'delapouite/cowboy-holster',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#B45309', // Saddle leather tan
      secondary: '#78350F', // Espresso band
      accent: COLORS.actionYellow, // Sheriff star badge
      stroke: INK,
    },
    swatches: [
      {
        id: 'saddle_tan',
        name: 'Saddle Leather',
        colors: { primary: '#B45309', secondary: '#78350F', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'rodeo_pink',
        name: 'Rhinestone Rodeo',
        colors: { primary: '#EC4899', secondary: '#FFFDF7', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'midnight_ranger',
        name: 'Midnight Ranger',
        colors: { primary: '#334155', secondary: '#DC2626', accent: '#FBBF24', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Wide upturned western brim behind head/ears
        {
          kind: 'path',
          d: 'M -23.5 -3.8 C -20 4.8, 20 4.8, 23.5 -3.8 C 18 -1.8, -18 -1.8, -23.5 -3.8 Z',
          fill: mixHex(colors.primary, [30, 41, 59], 0.38),
          stroke: ink,
          strokeWidth: SW,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Cattleman creased dome crown
        {
          kind: 'path',
          d: 'M -13.2 -1.2 C -12.8 -12.5, -8.5 -17.5, -4.5 -16.8 C -1.5 -16.2, -1 -14.2, 0 -14.2 C 1 -14.2, 1.5 -16.2, 4.5 -16.8 C 8.5 -17.5, 12.8 -12.5, 13.2 -1.2 Z',
          gradient: makeTone(colors.primary, 0.28, 0.28),
          stroke: ink,
          strokeWidth: SW,
        },
        // Leather hatband
        {
          kind: 'path',
          d: 'M -13.2 -4.8 Q 0 -1.8 13.2 -4.8 L 13.4 -0.8 Q 0 2.4 -13.4 -0.8 Z',
          gradient: makeTone(colors.secondary),
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Dramatic upturned swooping front western brim!
        {
          kind: 'path',
          d: 'M -23.8 -3.8 C -19 4.2, -8 5.8, 0 5.4 C 8 5.8, 19 4.2, 23.8 -3.8 C 20.5 0.5, 13.5 0.8, 13.2 -0.8 Q 0 2.4 -13.2 -0.8 C -13.5 0.8, -20.5 0.5, -23.8 -3.8 Z',
          gradient: makeTone(colors.primary, 0.24, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Gleaming sheriff star emblem right on the front band!
        {
          kind: 'star',
          cx: 1.2,
          cy: -2.4,
          outer: 4.0,
          inner: 1.8,
          tips: 5,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.5,
        },
        { kind: 'rim', d: 'M -9.2 -11.5 C -7.5 -14.8, -5.2 -15.2, -3.5 -14.8', strokeWidth: 2.0, opacity: 0.55 },
      ]);
    },
  },

  /* 10. GOLDEN HALO -------------------------------------------------------- */
  {
    id: 'golden_halo',
    name: 'Golden Halo',
    slot: 'hat',
    tagline: '100% innocent. Probably.',
    category: 'Celestial',
    icon: 'lorc/spiked-halo',
    free: true,
    physics: 'floating',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#FFDE00', // Radiant sunlit gold
      secondary: '#FEF08A', // Soft halo aura glow
      accent: '#FFFDF5', // Starlight sparkles
      stroke: INK,
    },
    swatches: [
      {
        id: 'sunlit_gold',
        name: 'Celestial Gold',
        colors: { primary: '#FFDE00', secondary: '#FEF08A', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'neon_cyber',
        name: 'Cyber Halo',
        colors: { primary: '#22D3EE', secondary: '#A5F3FC', accent: '#FFFFFF', stroke: INK },
      },
      {
        id: 'sakura_pink',
        name: 'Rose Aura',
        colors: { primary: '#F472B6', secondary: '#FBCFE8', accent: '#FFFDF5', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Warm outer aura glow behind halo
        {
          kind: 'ellipse',
          cx: 0,
          cy: -11.5,
          rx: 17.5,
          ry: 5.8,
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 6.5,
          opacity: 0.42,
          skipInSilhouette: true,
        },
        // Far/rear half of hovering golden torus ring
        {
          kind: 'path',
          d: 'M -15.5 -11.5 A 15.5 4.6 0 0 1 15.5 -11.5',
          fill: 'none',
          stroke: ink,
          strokeWidth: 6.2,
        },
        {
          kind: 'path',
          d: 'M -15.5 -11.5 A 15.5 4.6 0 0 1 15.5 -11.5',
          fill: 'none',
          stroke: mixHex(colors.primary, [30, 41, 59], 0.12),
          strokeWidth: 3.2,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Front near-arc of hovering golden torus ring (crisp inked tube!)
        {
          kind: 'path',
          d: 'M -15.5 -11.5 A 15.5 4.6 0 0 0 15.5 -11.5',
          fill: 'none',
          stroke: ink,
          strokeWidth: 6.4,
        },
        {
          kind: 'path',
          d: 'M -15.5 -11.5 A 15.5 4.6 0 0 0 15.5 -11.5',
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 3.4,
        },
        // Sunlit top sheen across ring
        {
          kind: 'path',
          d: 'M -11 -9.2 Q -3 -7.8 5 -8.5',
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.4,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        // Floating celestial sparkles
        {
          kind: 'sparkle',
          cx: -17.5,
          cy: -15.5,
          r: 2.9,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.1,
          skipInSilhouette: true,
        },
        {
          kind: 'sparkle',
          cx: 17.0,
          cy: -8.2,
          r: 2.3,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.0,
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 11. VIKING HELM -------------------------------------------------------- */
  {
    id: 'viking_helm',
    name: 'Viking Helm',
    slot: 'hat',
    tagline: 'Forged for fearless tabletop raids.',
    category: 'Fantasy',
    icon: 'lorc/checked-shield',
    free: true,
    physics: 'rigid',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#94A3B8', // Riveted iron steel
      secondary: '#FFFDF7', // Curved ivory horns
      accent: '#FBBF24', // Forged brass trim
      stroke: INK,
    },
    swatches: [
      {
        id: 'iron_raider',
        name: 'Iron Raider',
        colors: { primary: '#94A3B8', secondary: '#FFFDF7', accent: '#FBBF24', stroke: INK },
      },
      {
        id: 'valkyrie_gold',
        name: 'Valkyrie Gold',
        colors: { primary: '#F59E0B', secondary: '#FFFDF7', accent: '#DC2626', stroke: INK },
      },
      {
        id: 'obsidian_nord',
        name: 'Obsidian Nord',
        colors: { primary: '#334155', secondary: '#E2E8F0', accent: '#16AA98', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Dramatic rear swept horn curving up-left behind the ear!
        {
          kind: 'path',
          d: 'M -12 -3.5 C -20 -4.5, -24.5 -12.5, -21 -21.5 C -19.5 -16, -16 -12.5, -10.5 -10.5 Z',
          gradient: makeTone(colors.secondary, 0.12, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Rear horn gold cuff collar
        {
          kind: 'ellipse',
          cx: -12.4,
          cy: -7.2,
          rx: 2.8,
          ry: 4.2,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.8,
          transform: 'rotate(18 -12.4 -7.2)',
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Front swept horn curving boldly up-right!
        {
          kind: 'path',
          d: 'M 12 -3.5 C 20 -4.5, 24.5 -12.5, 21 -21.5 C 19.5 -16, 16 -12.5, 10.5 -10.5 Z',
          gradient: makeTone(colors.secondary, 0.14, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Front horn gold cuff collar
        {
          kind: 'ellipse',
          cx: 12.4,
          cy: -7.2,
          rx: 2.8,
          ry: 4.2,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.8,
          transform: 'rotate(-18 12.4 -7.2)',
        },
        // Riveted iron helm dome
        {
          kind: 'path',
          d: 'M -15 2.2 C -15.5 -10.5, -8.5 -15.5, 0 -15.5 C 8.5 -15.5, 15.5 -10.5, 15 2.2 Q 0 5.4 -15 2.2 Z',
          gradient: makeTone(colors.primary, 0.34, 0.32),
          stroke: ink,
          strokeWidth: SW,
        },
        // Forged brass center ridge strip
        {
          kind: 'path',
          d: 'M -2.5 -15.4 L 2.5 -15.4 L 3.0 3.2 L -3.0 3.2 Z',
          gradient: makeTone(colors.accent),
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Brass brow band with tiny iron rivets
        {
          kind: 'path',
          d: 'M -15.2 -0.6 Q 0 2.8 15.2 -0.6 L 15.0 2.6 Q 0 5.8 -15.0 2.6 Z',
          gradient: makeTone(colors.accent),
          stroke: ink,
          strokeWidth: 1.9,
        },
        { kind: 'circle', cx: -9.5, cy: 1.6, r: 1.1, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 0, cy: 2.6, r: 1.2, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: 9.5, cy: 1.6, r: 1.1, fill: ink, skipInSilhouette: true },
        { kind: 'rim', d: 'M -10.5 -8.5 C -8.5 -12, -5.5 -13.2, -3.5 -13.5', strokeWidth: 2.0, opacity: 0.65 },
      ]);
    },
  },

  /* 12. SPROUT LEAF -------------------------------------------------------- */
  {
    id: 'sprout_leaf',
    name: 'Sprout Leaf',
    slot: 'hat',
    tagline: 'Freshly watered and ready to grow.',
    category: 'Nature',
    icon: 'lorc/sprout',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#22C55E', // Lush spring leaf green
      secondary: '#15803D', // Deeper stem green
      accent: '#FEF08A', // Morning dewdrop glint
      stroke: INK,
    },
    swatches: [
      {
        id: 'spring_sprout',
        name: 'Spring Sprout',
        colors: { primary: '#22C55E', secondary: '#15803D', accent: '#FEF08A', stroke: INK },
      },
      {
        id: 'autumn_maple',
        name: 'Autumn Gold',
        colors: { primary: '#FF9538', secondary: '#B45309', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'sakura_bud',
        name: 'Blossom Sprout',
        colors: { primary: '#F472B6', secondary: '#16AA98', accent: '#FFFDF5', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Tiny soil/stem base tuck
        {
          kind: 'ellipse',
          cx: 0,
          cy: 0.5,
          rx: 4.2,
          ry: 1.8,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.8,
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Graceful S-curved stem rising from crown
        {
          kind: 'path',
          d: 'M 0 0.8 C -1 -5.5, 0.5 -11, 1.5 -14.5',
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.8,
        },
        {
          kind: 'path',
          d: 'M 0 0.8 C -1 -5.5, 0.5 -11, 1.5 -14.5',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.4,
        },
        // Larger upper-right leaf sweeping jauntily outward
        {
          kind: 'path',
          d: 'M 1.2 -13.5 C 5.5 -21.5, 16 -22.5, 18 -14.5 C 14 -9.5, 6 -9.8, 1.2 -13.5 Z',
          gradient: makeTone(colors.primary, 0.3, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M 2.5 -13.8 Q 9.5 -16.8 15.2 -14.8',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.5,
          skipInSilhouette: true,
        },
        // Smaller left leaf counterbalancing the silhouette!
        {
          kind: 'path',
          d: 'M 0.8 -12.8 C -2.8 -19.5, -12.5 -20.2, -14.2 -13.0 C -10.8 -8.8, -3.5 -9.2, 0.8 -12.8 Z',
          gradient: makeTone(colors.primary, 0.24, 0.28),
          stroke: ink,
          strokeWidth: SW,
        },
        {
          kind: 'path',
          d: 'M -0.4 -13.0 Q -6.8 -15.5 -11.5 -13.5',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.5,
          skipInSilhouette: true,
        },
        // Sparkling morning dewdrop
        {
          kind: 'circle',
          cx: 11.2,
          cy: -17.4,
          r: 1.6,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.0,
          skipInSilhouette: true,
        },
      ]);
    },
  },
];

export const HATS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  HATS.map((item) => [item.id, item])
);
