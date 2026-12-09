// NShapes Style Guide Colors — "TrioEvo Papercraft × Cel-Shaded Anime"
// Warm kraft-cream cardstock, warm sepia ink (#362920), corrugated cardboard depth,
// stitched seams, pastel washi accents, and WCAG-AA interactive surfaces.

import type { WeaponRarity } from '../types';

/**
 * Papercraft × Cel-Shaded Anime palette tokens.
 * Mirrors the TrioEvo Style Guide & Asset Kit (`PAPER` surfaces, kraft cardboard,
 * stitched seams, construction-paper banners, and navy theater backdrops).
 */
export const PAPER = {
  // Aged Warm Cream Cardstock (stepped hierarchy, never stark #FFFFFF)
  cream: '#F6EDDC',
  creamDeep: '#EFE4CE',
  creamMuted: '#E6D8BE',
  kraftTray: '#EADAC0',

  // Kraft & Corrugated Cardboard
  kraft: '#D7BE96',
  kraftLight: '#E5D2B2',
  kraftDark: '#B59466',
  kraftRim: '#8C6C44',
  corrugated: '#7A5A36',
  corrugatedDark: '#543C22',

  // Warm Sepia Ink
  ink: '#362920',
  inkMuted: '#665648',
  inkSoft: '#8C7A68',

  // Matte Honey-Gold Paper CTAs
  gold: '#E8B84A',
  goldLight: '#F4CE6A',
  goldDark: '#CE9524',
  goldEdge: '#9E6C16',

  // Forest Teal Construction Paper
  teal: '#246960',
  tealLight: '#2F7F74',
  tealDark: '#194D46',

  // Evening Walnut Craft Table
  walnut: '#46382C',
  walnutSurface: '#564537',
  walnutBorder: '#7A6653',

  // Deep Navy Theater Construction Paper
  navy: '#1E2C3A',
  navySurface: '#26384A',
  navyBorder: '#485E74',

  // Warm Paper Accents
  crimson: '#C93B36',
  crimsonDark: '#992925',
  terracotta: '#D96B2B',

  // Torn-Edge & Folder Header Construction Paper Tones
  skyBanner: '#CFE6F7',
  goldBanner: '#F7C96B',
  lavenderBanner: '#E6DCF5',
  sageHeader: '#D7E8CF',
  roseBanner: '#F6D2D0',

  // Die-Cut Sticker & Stitched Thread Tokens
  stickerWhite: '#FBF8F1',
  stitchLight: 'rgba(255, 250, 238, 0.55)',
  stitchDark: 'rgba(92, 68, 44, 0.38)',
} as const;

/** Warm tabletop shadow primitives for cross-platform papercraft elevation. */
export const PAPER_SHADOW = {
  color: '#362920',
  sm: {
    shadowColor: '#362920',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 3,
    elevation: 2,
  },
  md: {
    shadowColor: '#362920',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 4,
  },
  lg: {
    shadowColor: '#362920',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 12,
    elevation: 8,
  },
} as const;

export const COLORS = {
  // Primary Papercraft & Ink Tokens
  actionYellow: '#F2C744',    // Primary CTA, notifications, sunny gold cardstock
  slateCharcoal: '#362920',   // Primary warm sepia ink, text, headers, borders, strokes
  deepOnyx: '#121212',        // High-contrast plates, cut-ins, silhouette audit fills
  canvasWhite: '#FFFFFF',     // Active puzzle card backgrounds (CVD contrast anchor), crisp light text
  ivoryCard: '#FBF6EA',       // Warm cream cardstock panels & modals

  // Tabletop Surfaces & Secondary Accents
  paperBeige: '#F3EAD8',      // Warm cream-kraft tabletop canvas, inset panels, tracks
  walnutFrame: '#46382C',     // Warm lantern-lit walnut craft hub backdrop (Camp, Bounties)
  walnutSurface: '#564537',   // Recessed tray inside walnut tabletop hubs
  walnutBorder: '#7A6653',    // Subtle kraft-walnut border inside dark hubs
  logicTeal: '#16AA98',       // Positive fills, progress indicators
  impactOrange: '#FF9538',    // Campfire glow, secondary highlights
  impactRed: '#FF7169',       // Hearts, damage indicators

  // Tutorial & UI Colors
  tutorialBlue: '#3B82F6',    // Tutorial highlight, new/unviewed state

  // Semantic Colors (derived from palette)
  success: '#16AA98',         // Logic Teal
  error: '#FF7169',           // Impact Red variant
  warning: '#FF9538',         // Impact Orange
  info: '#362920',            // Warm Sepia Ink

  // WCAG-AA Accent Surface Tokens (>=4.5:1 contrast with #FFFFFF text)
  tealSurface: '#246960',     // 6.43:1 with #FFFFFF
  redSurface: '#C93B36',      // 5.05:1 with #FFFFFF
  orangeSurface: '#C24E1A',   // 4.77:1 with #FFFFFF

  // Weapon Rarity Colors
  rarityCommon: '#362920',    // Warm Sepia Ink - common items
  rarityRare: '#3B82F6',      // Blue - rare items
  rarityEpic: '#9333EA',      // Purple - epic items
  rarityLegendary: '#FFD700', // Gold - legendary items
};

// Helper function to get color for weapon rarity
export const getRarityColor = (rarity: WeaponRarity): string => {
  switch (rarity) {
    case 'legendary':
      return COLORS.rarityLegendary;
    case 'epic':
      return COLORS.rarityEpic;
    case 'rare':
      return COLORS.rarityRare;
    case 'common':
    default:
      return COLORS.rarityCommon;
  }
};

// Border radius standards (Papercraft × Cel-Shaded Anime)
export const RADIUS = {
  button: 8,      // Tactile stitched CTA buttons
  module: 12,     // Cards, modules
  sheet: 18,      // Bottom sheets & modals
  container: 24,  // Top-level screen containers
};

/**
 * Computes a nested border radius that stays visually concentric inside its parent.
 */
export const concentricRadius = (outerRadius: number, padding: number, minRadius = 4): number =>
  Math.max(minRadius, Math.round(outerRadius - padding));

/** Subtle 1px warm papercraft top-edge catchlight tokens for light & dark surfaces. */
export const PAPER_RIM = {
  light: 'rgba(255, 253, 245, 0.78)',
  dark: 'rgba(255, 253, 245, 0.16)',
} as const;

export {
  CARD_PALETTES,
  COLORBLIND_COLOR_CODES,
  COLORBLIND_COLOR_LABELS,
  cardBgPatternMeta,
  cardColorCode,
  cardColorHex,
  cardColorLabel,
  formatCardTraitValue,
  formatChallengeText,
  getColorblindMode,
  subscribeColorblindMode,
  useColorblind,
} from './cardColors';
export type { CardBgPatternMeta, CardColorTriplet } from './cardColors';
