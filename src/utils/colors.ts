/** Papercraft × Cel-Shaded Anime palette, elevation shadows, and radius tokens. */
import type { ViewStyle } from 'react-native';
import type { WeaponRarity } from '../types';

export const PAPER = {
  cream: '#FAF5E8', creamDeep: '#EFE4CE', creamMuted: '#E2D3B8', kraftTray: '#E8D6B9',
  kraft: '#D4B88C', kraftLight: '#E5D1B0', kraftDark: '#B69362', kraftRim: '#8C7254',
  corrugated: '#805E3A', corrugatedDark: '#5C4024',
  ink: '#362920', inkMuted: '#5C4C3E', inkSoft: '#5C4C3E', borderWarm: '#B89C7A', borderInk: '#4A3B2C',
  gold: '#F6CA32', goldLight: '#FFE46B', goldDark: '#D49C1C', goldEdge: '#9C6B10',
  teal: '#29696A', tealLight: '#358081', tealDark: '#1A4E50',
  walnut: '#44362B', walnutSurface: '#544335', walnutBorder: '#7A6653',
  navy: '#23303E', navySurface: '#2E3E50', navyBorder: '#4A5E73',
  crimson: '#CA443E', crimsonDark: '#9A2E29', terracotta: '#D96B2B',
  skyBanner: '#CFE6F7', goldBanner: '#F8D46B', lavenderBanner: '#E6DCF5',
  sageHeader: '#D6E7CE', roseBanner: '#F6D2D0',
  stickerWhite: '#FFFDF8',
  stitchLight: 'rgba(255, 250, 238, 0.58)',
  stitchDark: 'rgba(92, 68, 44, 0.40)',
} as const;

const IS_WEB_RUNTIME =
  typeof document !== 'undefined' ||
  (typeof window !== 'undefined' &&
    (window as { navigator?: { product?: string } }).navigator?.product !== 'ReactNative');

export type PaperShadowStyle = Pick<
  ViewStyle,
  'shadowColor' | 'shadowOffset' | 'shadowOpacity' | 'shadowRadius' | 'elevation'
> & { boxShadow?: string };

const webShadow = (boxShadow: string): Pick<PaperShadowStyle, 'boxShadow'> =>
  IS_WEB_RUNTIME ? { boxShadow } : {};

const mkShadow = (height: number, shadowOpacity: number, shadowRadius: number, elevation: number, css: string): PaperShadowStyle => ({
  shadowColor: '#362920',
  shadowOffset: { width: 0, height },
  shadowOpacity,
  shadowRadius,
  elevation,
  ...webShadow(css),
});

export const PAPER_SHADOW = {
  color: '#362920',
  sm: mkShadow(2, 0.16, 3.5, 2, '0 1px 2px rgba(54, 36, 18, 0.22), 0 3px 7px rgba(54, 36, 18, 0.12)'),
  md: mkShadow(4, 0.2, 7, 4, '0 1px 2px rgba(54, 36, 18, 0.22), 0 6px 14px rgba(54, 36, 18, 0.14)'),
  lg: mkShadow(8, 0.25, 14, 8, '0 2px 4px rgba(54, 36, 18, 0.26), 0 10px 24px rgba(54, 36, 18, 0.20)'),
  pressed: mkShadow(1, 0.18, 2, 1, '0 1px 1px rgba(54, 36, 18, 0.22), 0 2px 3px rgba(54, 36, 18, 0.12)'),
  inset: { ...webShadow('inset 0 1px 3px rgba(54, 36, 18, 0.18)') } as PaperShadowStyle,
} as const;

export const COLORS = {
  actionYellow: '#F2C744', slateCharcoal: '#362920', deepOnyx: '#121212',
  canvasWhite: '#FFFFFF', ivoryCard: '#FBF6EA',
  paperBeige: '#F3EAD8', walnutFrame: '#46382C', walnutSurface: '#564537', walnutBorder: '#7A6653',
  logicTeal: '#16AA98', impactOrange: '#FF9538', impactRed: '#FF7169', tutorialBlue: '#3B82F6',
  success: '#16AA98', error: '#FF7169', warning: '#FF9538', info: '#362920',
  tealSurface: '#246960', redSurface: '#C93B36', orangeSurface: '#C24E1A',
  rarityCommon: '#362920', rarityRare: '#3B82F6', rarityEpic: '#9333EA', rarityLegendary: '#FFD700',
};

const RARITY_COLOR: Record<WeaponRarity, string> = {
  common: COLORS.rarityCommon, rare: COLORS.rarityRare, epic: COLORS.rarityEpic, legendary: COLORS.rarityLegendary,
};

export const getRarityColor = (rarity: WeaponRarity): string => RARITY_COLOR[rarity] ?? COLORS.rarityCommon;

export const RADIUS = { button: 8, module: 12, sheet: 18, container: 24 };

export const concentricRadius = (outerRadius: number, padding: number, minRadius = 4): number =>
  Math.max(minRadius, Math.round(outerRadius - padding));

export const PAPER_RIM = { light: 'rgba(255, 253, 245, 0.78)', dark: 'rgba(255, 253, 245, 0.16)' } as const;

export {
  CARD_PALETTES, COLORBLIND_COLOR_CODES, COLORBLIND_COLOR_LABELS,
  cardBgPatternMeta, cardColorCode, cardColorHex, cardColorLabel,
  formatCardTraitValue, formatChallengeText, getColorblindMode, subscribeColorblindMode, useColorblind,
} from './cardColors';
export type { CardBgPatternMeta, CardColorTriplet } from './cardColors';
