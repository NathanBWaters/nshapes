/** Shared surface & ink tokens for Adventure UI and FX overlays. */
import { COLORS } from '@/utils/colors';

export const INK = COLORS.slateCharcoal;

/** Adventure tones without dedicated core palette names. */
export const TONE = {
  spent: '#8E877D',
  spentEdge: '#CFC8BD',
  lockedEdge: '#B8B0A4',
  emptyPip: '#D9D2C7',
  coin: '#B07D00',
  coinBright: '#E0A800',
  coinPale: '#FFF6C2',
  selected: '#FFFBE0',
  violet: '#6D28D9',
  violetPale: '#FAF5FF',
  combo: '#7C3AED',
  comboPale: '#F5F3FF',
  upside: '#0F766E',
  tradeoff: '#B45309',
  evoReady: '#D97706',
  /** Shading Surge: the ×5 window */
  surge: '#DB2777',
  surgePale: '#FDF2F8',
  /** Text on the lantern-lit tabletop walnut Camp and Bounty Board backdrops */
  onDusk: '#F3EAE0',
  walnutFrame: COLORS.walnutFrame,
  walnutSurface: COLORS.walnutSurface,
  walnutBorder: COLORS.walnutBorder,
} as const;

/** Dark panels used for lessons, in-fight tips, and unlock reveals. */
export const DARK = {
  panel: '#1C1B19',
  stage: '#2A2826',
  text: '#F1ECE4',
  muted: '#B9B1A5',
  gold: COLORS.actionYellow,
  goldEdge: (alpha: number) => `rgba(255,222,0,${alpha})`,
} as const;
