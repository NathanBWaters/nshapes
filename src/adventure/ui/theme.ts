/** Shared surface & ink tokens for Adventure UI and FX overlays (Papercraft palette). */
import { COLORS, PAPER } from '@/utils/colors';

export const INK = PAPER.ink;

/** Adventure tones aligned to warm kraft, sepia ink, and construction-paper accents. */
export const TONE = {
  spent: PAPER.inkSoft,
  spentEdge: '#D7C8B0',
  lockedEdge: '#B8A68E',
  emptyPip: '#DDD0BC',
  coin: PAPER.goldEdge,
  coinBright: PAPER.goldDark,
  coinPale: '#FBF0C9',
  selected: '#FDF6DC',
  violet: '#6D28D9',
  violetPale: PAPER.lavenderBanner,
  combo: '#7C3AED',
  comboPale: '#EFE8FA',
  upside: PAPER.teal,
  tradeoff: '#B45309',
  evoReady: '#D97706',
  /** Shading Surge: the ×5 window */
  surge: '#DB2777',
  surgePale: '#FDF2F8',
  /** Text on the lantern-lit tabletop walnut Camp and Bounty Board backdrops */
  onDusk: PAPER.creamDeep,
  walnutFrame: COLORS.walnutFrame,
  walnutSurface: COLORS.walnutSurface,
  walnutBorder: COLORS.walnutBorder,
  kraft: PAPER.kraft,
  kraftLight: PAPER.kraftLight,
  kraftDark: PAPER.kraftDark,
  kraftRim: PAPER.kraftRim,
  cream: PAPER.cream,
  navy: PAPER.navy,
  navySurface: PAPER.navySurface,
  navyBorder: PAPER.navyBorder,
} as const;

/** Deep navy theater & dark craft panels used for lessons, tips, and unlock reveals. */
export const DARK = {
  panel: PAPER.navy,
  stage: PAPER.navySurface,
  walnutPanel: PAPER.walnut,
  border: PAPER.navyBorder,
  text: PAPER.cream,
  muted: '#C2C9CF',
  gold: PAPER.gold,
  goldEdge: (alpha: number) => `rgba(242,199,68,${alpha})`,
} as const;
