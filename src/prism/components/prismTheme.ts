/**
 * Prism Deck shared dark forest-felt construction-paper & gold cardstock tabletop
 * theme, number formatters, Charm/Edition visual metadata, Colorblind shape palette,
 * and SFX gateway. Harmonized with TrioEvo's Papercraft × Cel-Shaded Anime `PAPER`
 * tokens (`PAPER.cream`, `PAPER.kraft`, `PAPER.gold`, `PAPER.ink`, `PAPER.teal`,
 * warm stitched seams, and `PaperTextureLayer tone="felt"`).
 */
import { COLOR_BADGE_LETTER, getCardShapeColor } from '@/utils/cardVisuals';
import { PAPER } from '@/utils/colors';
import { playSound, type SoundCategory } from '@/utils/sounds';
import { selectionHaptic, triggerHaptic, type HapticType } from '@/utils/haptics';
import { SoundStorage } from '@/utils/storage';
import { EDITIONS } from '../data/cards';
import type { CardEdition, CharmRole, PrismColor } from '../types';

export const PRISM_THEME = {
  // Core contract palette — dark forest-felt construction-paper & gold cardstock tabletop
  feltBg: '#102B26',
  feltSurface: '#173934',
  feltElevated: '#1F4B44',
  feltBorder: '#3C695F',
  gold: PAPER.gold,
  goldDark: PAPER.goldDark,
  goldEdge: PAPER.goldEdge,
  chipsBlue: '#4CC3F7',
  multRed: '#F4506B',
  xMultPurple: '#C68EFE',
  econGreen: '#38D99B',
  textPrimary: PAPER.cream,
  textMuted: '#BDD1C8',
  danger: PAPER.crimson,
  dangerDark: PAPER.crimsonDark,
  cardWhite: PAPER.cream,
  cardBorder: PAPER.ink,
  cardLedge: PAPER.kraftDark,

  // Papercraft kraft, cream, sepia ink & saddle-stitched thread tokens
  cream: PAPER.cream,
  creamDeep: PAPER.creamDeep,
  creamMuted: PAPER.creamMuted,
  kraft: PAPER.kraft,
  kraftLight: PAPER.kraftLight,
  kraftDark: PAPER.kraftDark,
  kraftRim: PAPER.kraftRim,
  corrugated: PAPER.corrugated,
  ink: PAPER.ink,
  inkMuted: PAPER.inkMuted,
  teal: PAPER.teal,
  tealDark: PAPER.tealDark,
  stitchLight: PAPER.stitchLight,
  stitchDark: PAPER.stitchDark,
  stitchFelt: 'rgba(215, 190, 150, 0.34)',
  stitchGold: 'rgba(242, 199, 68, 0.52)',

  // Extended forest-felt & cardstock accents
  feltDeep: '#0B201C',
  brassLight: PAPER.goldLight,
  brassBg: 'rgba(242, 199, 68, 0.16)',
  chipsBg: '#0E364D',
  multBg: '#4C1425',
  xMultBg: '#371754',
  econBg: '#0F3C2C',
  bossBg: '#3A111D',
  bossBorder: '#E11D48',
  utilityTeal: '#32D8C4',
} as const;

export const PRISM_COLORBLIND_LETTER: Record<PrismColor, string> = COLOR_BADGE_LETTER;

/** Universal CVD-safe shape colors — matches src/components/Card.tsx (Orange / Sky Blue / Berry Pink). */
export const getPrismShapeColor = (color: PrismColor, _colorblind = false): string =>
  getCardShapeColor(color);

/**
 * Format Balatro-scale numbers cleanly:
 * - < 1,000,000: '1,250'
 * - 1M..999M: '1.25M'
 * - 1B..999B: '1.11B'
 * - >= 1e12: '1.25e12'
 */
export const formatScore = (n: number): string => {
  if (!Number.isFinite(n)) return '0';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);

  if (abs >= 1e12) {
    return `${sign}${abs.toExponential(2).replace('+', '')}`;
  }
  if (abs >= 1e9) {
    const val = (abs / 1e9).toFixed(2).replace(/\.?0+$/, '');
    return `${sign}${val}B`;
  }
  if (abs >= 1e6) {
    const val = (abs / 1e6).toFixed(2).replace(/\.?0+$/, '');
    return `${sign}${val}M`;
  }
  return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
};

export const formatMult = (m: number): string => {
  if (!Number.isFinite(m)) return '0';
  if (Math.abs(m) >= 1e6) return formatScore(m);
  const rounded = Math.round(m * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toLocaleString('en-US') : String(rounded);
};

export const roleColor = (role: CharmRole): string => {
  switch (role) {
    case 'chips':
      return PRISM_THEME.chipsBlue;
    case 'mult':
      return PRISM_THEME.multRed;
    case 'xmult':
      return PRISM_THEME.xMultPurple;
    case 'econ':
      return PRISM_THEME.econGreen;
    case 'utility':
    default:
      return PRISM_THEME.gold;
  }
};

export const roleBadgeLabel = (role: CharmRole): string => {
  switch (role) {
    case 'chips':
      return '+Chips';
    case 'mult':
      return '+Mult';
    case 'xmult':
      return '×Mult';
    case 'econ':
      return '$';
    case 'utility':
    default:
      return 'Utility';
  }
};

export interface EditionVisualMeta {
  label: string;
  short: string;
  color: string;
  bg: string;
  desc: string;
}

const EDITION_DARK_SURFACE: Record<CardEdition, { color: string; bg: string }> = {
  foil: { color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.2)' },
  holo: { color: '#F472B6', bg: 'rgba(244, 114, 182, 0.2)' },
  poly: { color: '#C084FC', bg: 'rgba(192, 132, 252, 0.22)' },
  glass: { color: '#22D3EE', bg: 'rgba(34, 211, 238, 0.2)' },
  gold: { color: '#F2C94C', bg: 'rgba(242, 201, 76, 0.22)' },
  wild: { color: '#2DD4BF', bg: 'rgba(45, 212, 191, 0.22)' },
  none: { color: PRISM_THEME.textMuted, bg: 'rgba(159, 184, 174, 0.14)' },
};

export const editionMeta = (ed: CardEdition): EditionVisualMeta => {
  const def = EDITIONS[ed] ?? EDITIONS.none;
  const surface = EDITION_DARK_SURFACE[ed] ?? EDITION_DARK_SURFACE.none;
  return {
    label: def.name,
    short: def.shortLabel,
    color: surface.color,
    bg: surface.bg,
    desc: def.description,
  };
};

export type PrismSfxKind =
  | 'select'
  | 'deselect'
  | 'play'
  | 'score_step'
  | 'big_hit'
  | 'discard'
  | 'spell'
  | 'buy'
  | 'sell'
  | 'reroll'
  | 'win'
  | 'lose'
  | 'invalid'
  | 'click';

const SFX_MAP: Record<PrismSfxKind, { sound: SoundCategory; haptic: HapticType | 'selection' }> = {
  select: { sound: 'click', haptic: 'selection' },
  deselect: { sound: 'click', haptic: 'selection' },
  play: { sound: 'matchValid', haptic: 'medium' },
  score_step: { sound: 'gainHint', haptic: 'light' },
  big_hit: { sound: 'explosion', haptic: 'heavy' },
  discard: { sound: 'cardSlide', haptic: 'light' },
  spell: { sound: 'laser', haptic: 'medium' },
  buy: { sound: 'confirm', haptic: 'success' },
  sell: { sound: 'gainMoney', haptic: 'light' },
  reroll: { sound: 'cardSlide', haptic: 'light' },
  win: { sound: 'gainHeart', haptic: 'success' },
  lose: { sound: 'gameOver', haptic: 'error' },
  invalid: { sound: 'matchInvalid', haptic: 'warning' },
  click: { sound: 'click', haptic: 'selection' },
};

const isSfxAllowed = (): boolean => {
  try {
    return typeof SoundStorage?.get === 'function' ? SoundStorage.get() : true;
  } catch {
    return false;
  }
};

/**
 * Play Prism Deck SFX & tactile haptics strictly through NShapes' existing
 * `@/utils/sounds` and `@/utils/haptics` gateways (never creates AudioContext).
 */
export const playPrismSfx = (kind: PrismSfxKind): void => {
  const entry = SFX_MAP[kind];
  if (!entry) return;

  if (isSfxAllowed()) {
    void playSound(entry.sound);
  }

  if (entry.haptic === 'selection') {
    void selectionHaptic();
  } else {
    void triggerHaptic(entry.haptic);
  }
};
