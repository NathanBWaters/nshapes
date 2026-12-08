/**
 * TrioEvo Director's Cut — "Storybook-Meets-Anime Impact" Visual Tokens.
 *
 * Strictly aligned with `style_guide.md`, `src/utils/colors.ts`, and `src/director/protocol.ts`:
 *  - Warm Ivory Cardstock (`#FFFDF7`), Paper Beige (`#F4EFEA`), Tabletop Walnut (`#322E2B`), Deep Onyx (`#121212`)
 *  - Chunky Slate Charcoal ink strokes (`#383838`, 4–6px strokes + tactile bottom depth ledges)
 *  - Action Yellow (`#FFDE00`), Logic Teal (`#16AA98`), Impact Crimson (`#DC2626` / `#F0483E`), Prism Violet (`#C084FC`)
 *  - Zero raw OS emojis — use `<GameIcon name="..." />` backed by `assets/icons/`.
 */
import type React from 'react';
import {
  DIRECTOR_SAFE_ZONE,
  DIRECTOR_VIDEO_HEIGHT,
  DIRECTOR_VIDEO_WIDTH,
} from '@/director/protocol';

export const STAGE_W = DIRECTOR_VIDEO_WIDTH; // 1080
export const STAGE_H = DIRECTOR_VIDEO_HEIGHT; // 1920
export const SAFE = DIRECTOR_SAFE_ZONE; // { top: 144, bottom: 336, left: 44, right: 136 }

/** Usable safe-zone width & height for UI headlines, cards, diagrams & captions. */
export const SAFE_W = STAGE_W - SAFE.left - SAFE.right; // 900px
export const SAFE_H = STAGE_H - SAFE.top - SAFE.bottom; // 1440px

export const PALETTE = {
  // Storybook Surfaces & Ink
  canvasWhite: '#FFFFFF',
  ivoryCard: '#FFFDF7',
  paperBeige: '#F4EFEA',
  walnutFrame: '#322E2B',
  walnutSurface: '#3E3833',
  walnutBorder: '#6E6257',
  slateCharcoal: '#383838',
  espressoInk: '#231A16',
  deepOnyx: '#121212',
  // Accents
  actionYellow: '#FFDE00',
  goldDeep: '#D99B00',
  logicTeal: '#16AA98',
  tealSurface: '#0F766E',
  impactCrimson: '#DC2626',
  animeRed: '#F0483E',
  impactOrange: '#FF9538',
  burntOrange: '#C2410C',
  prismViolet: '#C084FC',
  violetDeep: '#7E22CE',
  blueprintMist: '#E2ECF7',
  blueprintBorder: '#6489B8',
  // Subtle rims & shadows
  paperRimLight: 'rgba(255, 253, 245, 0.85)',
  paperRimDark: 'rgba(255, 253, 245, 0.16)',
  inkShadow: 'rgba(18, 18, 18, 0.34)',
} as const;

export const FONTS = {
  display: "'Plus Jakarta Sans', 'Avenir Next', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
  body: "'Inter', 'Avenir Next', -apple-system, BlinkMacSystemFont, sans-serif",
  mono: "'JetBrains Mono', 'SF Mono', Menlo, Consolas, ui-monospace, monospace",
} as const;

/** Shared tactile storybook cardstock panel style (chunky ink stroke + physical bottom depth ledge). */
export function storybookCardStyle(opts?: {
  bg?: string;
  borderColor?: string;
  borderWidth?: number;
  ledgeHeight?: number;
  radius?: number;
}): React.CSSProperties {
  const bg = opts?.bg ?? PALETTE.ivoryCard;
  const borderColor = opts?.borderColor ?? PALETTE.slateCharcoal;
  const bw = opts?.borderWidth ?? 4;
  const ledge = opts?.ledgeHeight ?? 8;
  const radius = opts?.radius ?? 20;
  return {
    backgroundColor: bg,
    border: `${bw}px solid ${borderColor}`,
    borderBottomWidth: ledge,
    borderRadius: radius,
    boxShadow: `0 10px 24px rgba(18, 18, 18, 0.22), inset 0 2px 0 ${PALETTE.paperRimLight}`,
    boxSizing: 'border-box',
  };
}

/** Shared comic pill badge style (crisp ink outline + subtle ledge). */
export function comicPillStyle(opts?: {
  bg?: string;
  color?: string;
  borderColor?: string;
  ledgeHeight?: number;
}): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 18px',
    backgroundColor: opts?.bg ?? PALETTE.actionYellow,
    color: opts?.color ?? PALETTE.deepOnyx,
    border: `3.5px solid ${opts?.borderColor ?? PALETTE.slateCharcoal}`,
    borderBottomWidth: opts?.ledgeHeight ?? 6,
    borderRadius: 999,
    fontFamily: FONTS.display,
    fontWeight: 900,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    boxSizing: 'border-box',
  };
}

/** Deterministic spring presets tuned for crisp anime-storybook punch (zero mushy slow drifts). */
export const SPRINGS = {
  slam: { damping: 14, stiffness: 280, mass: 0.7 },
  pop: { damping: 12, stiffness: 320, mass: 0.6 },
  cardTap: { damping: 11, stiffness: 380, mass: 0.5 },
  snappy: { damping: 18, stiffness: 240, mass: 0.8 },
  heavy: { damping: 15, stiffness: 180, mass: 1.1 },
  camera: { damping: 20, stiffness: 140, mass: 0.9 },
} as const;

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeOutCubic(t: number): number {
  const u = clamp01(t);
  const inv = 1 - u;
  return 1 - inv * inv * inv;
}

export function easeOutBack(t: number, overshoot = 1.70158): number {
  const u = clamp01(t);
  const c3 = overshoot + 1;
  const d = u - 1;
  return 1 + c3 * d * d * d + overshoot * d * d;
}

export function formatDurationMs(ms: number): string {
  const secs = Math.max(0, ms) / 1000;
  if (secs < 60) {
    return `${secs.toFixed(1)}s`;
  }
  const m = Math.floor(secs / 60);
  const s = secs - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
