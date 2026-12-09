// NShapes Style Guide Colors — "TrioEvo Papercraft × Cel-Shaded Anime"
// Warm kraft-cream cardstock, warm sepia ink (#362920), corrugated cardboard depth,
// stitched seams, pastel washi accents, and WCAG-AA interactive surfaces.

import type { ViewStyle } from 'react-native';
import type { WeaponRarity } from '../types';

/**
 * Papercraft × Cel-Shaded Anime palette tokens.
 * Mirrors the TrioEvo Style Guide & Asset Kit (`PAPER` surfaces, sunlit ivory cream,
 * warm kraft cardboard, Sunny Yellow CTAs, spruce teal, espresso walnut, matte
 * slate-navy theater, stitched seams, and construction-paper banners).
 */
export const PAPER = {
  // Sunlit Warm Ivory Cream Cardstock (stepped hierarchy, crisp contrast against kraft)
  cream: '#FAF5E8',
  creamDeep: '#EFE4CE',
  creamMuted: '#E2D3B8',
  kraftTray: '#E8D6B9',

  // Warm Kraft & Fluted Corrugated Cardboard
  kraft: '#D4B88C',
  kraftLight: '#E5D1B0',
  kraftDark: '#B69362',
  kraftRim: '#8C7254',
  corrugated: '#805E3A',
  corrugatedDark: '#5C4024',

  // Warm Sepia & Soft Ink Borders (never harsh pure black boxes)
  ink: '#362920',
  inkMuted: '#665648',
  inkSoft: '#8C7A68',
  borderWarm: '#B89C7A',
  borderInk: '#4A3B2C',

  // Sunlit Sunny Yellow Paper CTAs (luminous #F6CA32, never muddy ochre)
  gold: '#F6CA32',
  goldLight: '#FFE46B',
  goldDark: '#D49C1C',
  goldEdge: '#9C6B10',

  // Rich Spruce / Forest Teal Construction Paper
  teal: '#29696A',
  tealLight: '#358081',
  tealDark: '#1A4E50',

  // Rich Espresso Walnut Craft Journal
  walnut: '#44362B',
  walnutSurface: '#544335',
  walnutBorder: '#7A6653',

  // Deep Matte Slate-Navy Theater Construction Paper (never bright royal blue)
  navy: '#23303E',
  navySurface: '#2E3E50',
  navyBorder: '#4A5E73',

  // Warm Coral-Red HP & Paper Accents (WCAG-AA >= 4.5:1 with #FFFFFF)
  crimson: '#CA443E',
  crimsonDark: '#9A2E29',
  terracotta: '#D96B2B',

  // Torn-Edge & Folder Header Construction Paper Tones
  skyBanner: '#CFE6F7',
  goldBanner: '#F8D46B',
  lavenderBanner: '#E6DCF5',
  sageHeader: '#D6E7CE',
  roseBanner: '#F6D2D0',

  // Die-Cut Sticker & Stitched Thread Tokens
  stickerWhite: '#FFFDF8',
  stitchLight: 'rgba(255, 250, 238, 0.58)',
  stitchDark: 'rgba(92, 68, 44, 0.40)',
} as const;

// Keep colors.ts free of runtime `react-native` imports so Node-side CLI scripts
// (`validate:balance-eras`, `validate:synergies`, balance bots) can import it safely.
const IS_WEB_RUNTIME =
  typeof document !== 'undefined' ||
  (typeof window !== 'undefined' &&
    (window as { navigator?: { product?: string } }).navigator?.product !== 'ReactNative');

/** Cross-platform papercraft shadow token compatible with ViewStyle, TextStyle, and Web CSS boxShadow. */
export type PaperShadowStyle = Pick<
  ViewStyle,
  'shadowColor' | 'shadowOffset' | 'shadowOpacity' | 'shadowRadius' | 'elevation'
> & {
  boxShadow?: string;
};

const webShadow = (boxShadow: string): Pick<PaperShadowStyle, 'boxShadow'> =>
  IS_WEB_RUNTIME ? { boxShadow } : {};

/** Warm dual-layer tabletop shadow primitives for cross-platform papercraft elevation. */
export const PAPER_SHADOW = {
  color: '#362920',
  sm: {
    shadowColor: '#362920',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 3.5,
    elevation: 2,
    ...webShadow('0 1px 2px rgba(54, 36, 18, 0.22), 0 3px 7px rgba(54, 36, 18, 0.12)'),
  } as PaperShadowStyle,
  md: {
    shadowColor: '#362920',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 7,
    elevation: 4,
    ...webShadow('0 1px 2px rgba(54, 36, 18, 0.22), 0 6px 14px rgba(54, 36, 18, 0.14)'),
  } as PaperShadowStyle,
  lg: {
    shadowColor: '#362920',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 8,
    ...webShadow('0 2px 4px rgba(54, 36, 18, 0.26), 0 10px 24px rgba(54, 36, 18, 0.20)'),
  } as PaperShadowStyle,
  pressed: {
    shadowColor: '#362920',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.18,
    shadowRadius: 2,
    elevation: 1,
    ...webShadow('0 1px 1px rgba(54, 36, 18, 0.22), 0 2px 3px rgba(54, 36, 18, 0.12)'),
  } as PaperShadowStyle,
  inset: {
    ...webShadow('inset 0 1px 3px rgba(54, 36, 18, 0.18)'),
  } as PaperShadowStyle,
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
