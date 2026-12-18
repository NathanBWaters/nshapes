/** Universal CVD-safe card palettes and Colorblind Mode label/code helpers. */
import { useSyncExternalStore } from 'react';
import type { AttributeName, Background, Color, Shape } from '@/types';

interface ColorblindStoreLike {
  get?: () => boolean;
  subscribe?: (listener: (enabled: boolean) => void) => () => void;
}

let cachedCbStorage: ColorblindStoreLike | null | undefined;
const getCbStorage = (): ColorblindStoreLike | null => {
  if (cachedCbStorage !== undefined) return cachedCbStorage;
  try {
    cachedCbStorage = (require('./storage') as { ColorblindStorage?: ColorblindStoreLike })?.ColorblindStorage ?? null;
  } catch {
    cachedCbStorage = null;
  }
  return cachedCbStorage;
};

export interface CardColorTriplet { readonly red: string; readonly green: string; readonly purple: string; }

const UNIVERSAL_LIGHT: CardColorTriplet = { red: '#DF5A00', green: '#007ED9', purple: '#940E65' };
const UNIVERSAL_DARK: CardColorTriplet = { red: '#FFAC24', green: '#7CE4FF', purple: '#E6459E' };

/** Distinct Okabe-Ito-inspired high-contrast palette for Colorblind Mode (>=4.5:1 on white, Viénot >=105 across P/D/T). */
const COLORBLIND_LIGHT: CardColorTriplet = { red: '#C94B00', green: '#0072B2', purple: '#6E084B' };
const COLORBLIND_DARK: CardColorTriplet = { red: '#FFB51A', green: '#90EEFF', purple: '#EC4AA3' };

export const CARD_PALETTES = {
  standard: { light: UNIVERSAL_LIGHT, dark: UNIVERSAL_DARK },
  colorblind: { light: COLORBLIND_LIGHT, dark: COLORBLIND_DARK },
} as const;

export const COLORBLIND_COLOR_CODES: Readonly<Record<Color, 'O' | 'B' | 'P'>> = { red: 'O', green: 'B', purple: 'P' };
export const COLORBLIND_COLOR_LABELS: Readonly<Record<Color, 'orange' | 'blue' | 'purple'>> = { red: 'orange', green: 'blue', purple: 'purple' };
const SHAPE_SINGULAR_LOWER: Readonly<Record<Shape, string>> = { oval: 'circle', diamond: 'triangle', squiggle: 'bolt' };

const isCardColor = (c: string): c is Color => c === 'red' || c === 'green' || c === 'purple';
const isCardShape = (s: string): s is Shape => s === 'oval' || s === 'diamond' || s === 'squiggle';

export const getColorblindMode = (): boolean => {
  const s = getCbStorage();
  return typeof s?.get === 'function' ? s.get() : false;
};

export const subscribeColorblindMode = (onChange: () => void): (() => void) => {
  const s = getCbStorage();
  return typeof s?.subscribe === 'function' ? s.subscribe(() => onChange()) : () => {};
};

export const useColorblind = (): boolean =>
  useSyncExternalStore(subscribeColorblindMode, getColorblindMode, getColorblindMode);

export const cardColorHex = (color: Color | string, background?: Background, colorblind = false): string => {
  const dark = background === 'charcoal';
  const palette = CARD_PALETTES[colorblind ? 'colorblind' : 'standard'][dark ? 'dark' : 'light'];
  return isCardColor(color) ? palette[color] : dark ? '#FFFFFF' : '#383838';
};

export const cardColorLabel = (color: Color | string, _colorblind = false): string =>
  isCardColor(color) ? COLORBLIND_COLOR_LABELS[color] : String(color);

export const cardColorCode = (color: Color | string, colorblind = true): string =>
  colorblind && isCardColor(color) ? COLORBLIND_COLOR_CODES[color] : '';

export interface CardBgPatternMeta {
  code: 'W' | 'M' | 'D';
  word: string;
  a11yLabel: string;
  pattern: 'none' | 'dots' | 'diagonal-hatch';
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}

export const cardBgPatternMeta = (background?: Background | string, colorblind = false): CardBgPatternMeta => {
  if (background === 'beige') {
    return {
      code: 'M', word: 'mist', a11yLabel: colorblind ? 'mist (M)' : 'mist', pattern: 'dots',
      badgeBg: 'rgba(226, 236, 247, 0.96)', badgeBorder: '#3B669B', badgeText: '#1E3A5F',
    };
  }
  if (background === 'charcoal') {
    const word = colorblind ? 'dark' : 'charcoal';
    return {
      code: 'D', word, a11yLabel: colorblind ? 'dark (D)' : 'charcoal', pattern: 'diagonal-hatch',
      badgeBg: 'rgba(18, 18, 18, 0.92)', badgeBorder: '#E5E7EB', badgeText: '#FFFFFF',
    };
  }
  return {
    code: 'W', word: 'white', a11yLabel: colorblind ? 'white (W)' : 'white', pattern: 'none',
    badgeBg: 'rgba(255, 255, 255, 0.96)', badgeBorder: '#383838', badgeText: '#121212',
  };
};

export const formatCardTraitValue = (attribute: AttributeName, value: string | number, colorblind = false): string => {
  const s = String(value);
  if (attribute === 'color') {
    const label = cardColorLabel(s, colorblind);
    return colorblind ? `${label} (${cardColorCode(s, true)})` : label;
  }
  if (attribute === 'shape') return isCardShape(s) ? SHAPE_SINGULAR_LOWER[s] : s;
  if (attribute === 'background') {
    const meta = cardBgPatternMeta(s, colorblind);
    return colorblind ? `${meta.word} (${meta.code})` : meta.word;
  }
  return s;
};

export const formatChallengeText = (text: string, colorblind: boolean): string =>
  !colorblind
    ? text
    : text
        .replace(/\ball-(?:orange|red)\b/gi, 'all-orange (O)')
        .replace(/\ball-(?:blue|green)\b/gi, 'all-blue (B)')
        .replace(/\ball-(?:pink|purple)\b/gi, 'all-purple (P)');
