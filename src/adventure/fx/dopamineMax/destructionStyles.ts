/**
 * Physical Card-Destruction Choreography Specs for TrioEvo "Dopamine Max" mode.
 *
 * Defines all 16 `CardDestructionStyle`s with deterministic, worklet-safe scalar
 * choreography parameters fitting strictly inside `FX_BUDGET.ghostBreakMs`.
 */
import { FX_BUDGET } from '../script';
import { CARD_DESTRUCTION_STYLES, type CardDestructionStyle } from './types';

export { CARD_DESTRUCTION_STYLES, type CardDestructionStyle };

export type DestructionMode = 'split-halves' | 'quad-shatter' | 'scanline-bands' | 'single-body';
export type CrackPattern = 'diagonal' | 'radial' | 'hex' | 'mirror' | 'none';
export type DestructionOverlayKind =
  | 'slash-line'
  | 'blast-fracture'
  | 'laser-seam'
  | 'flame-char'
  | 'bumper-ring'
  | 'frost-hex'
  | 'confetti-pop'
  | 'x-chains'
  | 'dipole-brackets'
  | 'mirror-seam'
  | 'occult-seal'
  | 'gold-coin'
  | 'clock-dial'
  | 'echo-rings'
  | 'bass-ring'
  | 'petal-halo';

export interface DestructionTimings {
  readonly impactEndT: number;
  readonly splitStartT: number;
  readonly peakT: number;
  readonly fadeStartT: number;
  readonly overlayFadeT: number;
}

export interface DestructionMotionSpec {
  readonly pieceSpreadX: number;
  readonly pieceSpreadY: number;
  readonly pieceRotateDeg: number;
  readonly anticipationScaleX: number;
  readonly anticipationScaleY: number;
  readonly peakScaleX: number;
  readonly peakScaleY: number;
  readonly endScaleX: number;
  readonly endScaleY: number;
  readonly endTranslateX: number;
  readonly endTranslateY: number;
  readonly endRotateDeg: number;
  readonly chromaShiftPx: number;
  readonly overlayStartScale: number;
  readonly overlayEndScale: number;
  readonly overlayRotateDeg: number;
  readonly quadDx: readonly [number, number, number, number];
  readonly quadDy: readonly [number, number, number, number];
  readonly quadRot: readonly [number, number, number, number];
  readonly bandDx: readonly [number, number, number];
}

export interface DestructionStyleSpec {
  readonly id: CardDestructionStyle;
  readonly label: string;
  readonly mode: DestructionMode;
  readonly cutAngleDeg: number;
  readonly flashColor: string;
  readonly rimColor: string;
  readonly crackPattern: CrackPattern;
  readonly overlay: DestructionOverlayKind;
  readonly budgetMs: number;
  readonly hitFreezeShare: number;
  readonly timings: DestructionTimings;
  readonly motion: DestructionMotionSpec;
}

type Quad4 = readonly [number, number, number, number];
type Band3 = readonly [number, number, number];
const ZERO_QUAD: Quad4 = [0, 0, 0, 0];
const ZERO_BANDS: Band3 = [0, 0, 0];

const DEFAULT_MOTION: DestructionMotionSpec = {
  pieceSpreadX: 0,
  pieceSpreadY: 0,
  pieceRotateDeg: 0,
  anticipationScaleX: 1,
  anticipationScaleY: 1,
  peakScaleX: 1,
  peakScaleY: 1,
  endScaleX: 1,
  endScaleY: 1,
  endTranslateX: 0,
  endTranslateY: 0,
  endRotateDeg: 0,
  chromaShiftPx: 0,
  overlayStartScale: 1,
  overlayEndScale: 1,
  overlayRotateDeg: 0,
  quadDx: ZERO_QUAD,
  quadDy: ZERO_QUAD,
  quadRot: ZERO_QUAD,
  bandDx: ZERO_BANDS,
};

type TimingsTuple = readonly [impactEndT: number, splitStartT: number, peakT: number, fadeStartT: number, overlayFadeT: number];
type MotionOverrides = Partial<DestructionMotionSpec>;

const dSpec = (
  id: CardDestructionStyle,
  label: string,
  mode: DestructionMode,
  cutAngleDeg: number,
  [flashColor, rimColor]: readonly [string, string],
  [crackPattern, overlay]: readonly [CrackPattern, DestructionOverlayKind],
  budgetMs: number,
  hitFreezeShare: number,
  [impactEndT, splitStartT, peakT, fadeStartT, overlayFadeT]: TimingsTuple,
  motion: MotionOverrides,
): DestructionStyleSpec => ({
  id,
  label,
  mode,
  cutAngleDeg,
  flashColor,
  rimColor,
  crackPattern,
  overlay,
  budgetMs,
  hitFreezeShare,
  timings: { impactEndT, splitStartT, peakT, fadeStartT, overlayFadeT },
  motion: { ...DEFAULT_MOTION, ...motion },
});

const SHATTER_MS = FX_BUDGET.ghostBreakMs.shatter;
const VAPORISE_MS = FX_BUDGET.ghostBreakMs.vaporise;

/** Handcrafted choreography specs for all 16 Dopamine Max card destruction styles. */
export const DESTRUCTION_STYLE_SPECS: Readonly<Record<CardDestructionStyle, DestructionStyleSpec>> = {
  'slice-diagonal': dSpec('slice-diagonal', 'Diagonal Katana Slice', 'split-halves', -38, ['#FFFDF5', '#38BDF8'], ['diagonal', 'slash-line'], SHATTER_MS, 0.15, [0.15, 0.15, 0.56, 0.72, 0.44], {
    pieceSpreadX: 88, pieceSpreadY: 56, pieceRotateDeg: 28, anticipationScaleX: 1.04, anticipationScaleY: 0.96, peakScaleX: 1.02, peakScaleY: 1.02, endScaleX: 0.84, endScaleY: 0.84, overlayStartScale: 0.88, overlayEndScale: 1.32,
  }),
  'shatter-blast': dSpec('shatter-blast', 'Radial Cardstock Shatter', 'quad-shatter', 0, ['#FFE033', '#EF4444'], ['radial', 'blast-fracture'], SHATTER_MS, 0.14, [0.14, 0.14, 0.54, 0.7, 0.46], {
    pieceSpreadX: 148, pieceSpreadY: 126, pieceRotateDeg: 78, anticipationScaleX: 1.12, anticipationScaleY: 1.12, peakScaleX: 1.04, peakScaleY: 1.04, endScaleX: 0.62, endScaleY: 0.62, overlayStartScale: 0.78, overlayEndScale: 1.46, overlayRotateDeg: 22,
    quadDx: [-148, 156, -138, 150], quadDy: [-128, -112, 134, 122], quadRot: [-78, 72, 64, -84],
  }),
  'prism-vaporise': dSpec('prism-vaporise', 'Chromatic RGB Scanline Vaporise', 'scanline-bands', 0, ['#22D3EE', '#F472B6'], ['none', 'laser-seam'], VAPORISE_MS, 0.1, [0.1, 0.1, 0.52, 0.7, 0.56], {
    pieceSpreadX: 110, pieceSpreadY: 22, anticipationScaleX: 1.08, anticipationScaleY: 0.88, peakScaleX: 1.28, peakScaleY: 0.44, endScaleX: 1.38, endScaleY: 0.12, chromaShiftPx: 28, overlayStartScale: 0.85, overlayEndScale: 1.48, bandDx: [-110, 82, 118],
  }),
  'inferno-char': dSpec('inferno-char', 'Bottom-Up Center-Out Inferno Burn', 'single-body', -8, ['#FF6B1A', '#FFE066'], ['radial', 'flame-char'], SHATTER_MS, 0.05, [0.12, 0.12, 0.56, 0.72, 0.8], {
    anticipationScaleX: 1.07, anticipationScaleY: 0.93, peakScaleX: 0.82, peakScaleY: 1.14, endScaleX: 0.36, endScaleY: 0.56, endTranslateX: 0, endTranslateY: -52, endRotateDeg: -8, overlayStartScale: 0.72, overlayEndScale: 1.44, overlayRotateDeg: 5,
  }),
  'pinball-ricochet': dSpec('pinball-ricochet', 'Neon Pinball Bumper Ricochet', 'single-body', 28, ['#FFE033', '#22D3EE'], ['none', 'bumper-ring'], SHATTER_MS, 0.1, [0.22, 0.22, 0.6, 0.74, 0.6], {
    anticipationScaleX: 0.78, anticipationScaleY: 1.22, peakScaleX: 1.12, peakScaleY: 0.9, endScaleX: 0.68, endScaleY: 0.68, endTranslateX: 185, endTranslateY: -115, endRotateDeg: 285, overlayStartScale: 0.58, overlayEndScale: 1.5, overlayRotateDeg: 28,
  }),
  'frost-shatter': dSpec('frost-shatter', 'Hexagonal Crystal Frost Shatter', 'quad-shatter', 30, ['#E0F2FE', '#38BDF8'], ['hex', 'frost-hex'], SHATTER_MS, 0.22, [0.22, 0.22, 0.62, 0.72, 0.54], {
    pieceSpreadX: 80, pieceSpreadY: 82, pieceRotateDeg: 36, anticipationScaleX: 1.04, anticipationScaleY: 1.04, endScaleX: 0.74, endScaleY: 0.74, overlayStartScale: 0.94, overlayEndScale: 1.28, overlayRotateDeg: 14,
    quadDx: [-76, 82, -74, 80], quadDy: [-84, -76, 76, 84], quadRot: [-34, 38, 30, -36],
  }),
  'pinata-confetti': dSpec('pinata-confetti', 'Disney Balloon-Swell Piñata Quad Pop', 'quad-shatter', 0, ['#F472B6', '#FACC15'], ['radial', 'confetti-pop'], SHATTER_MS, 0.0, [0.3, 0.3, 0.64, 0.74, 0.8], {
    pieceSpreadX: 86, pieceSpreadY: 92, pieceRotateDeg: 60, anticipationScaleX: 1.24, anticipationScaleY: 1.22, peakScaleX: 1.08, peakScaleY: 1.08, endScaleX: 0.72, endScaleY: 0.72, overlayStartScale: 0.56, overlayEndScale: 1.54, overlayRotateDeg: 26,
    quadDx: [-86, 90, -70, 76], quadDy: [-96, -90, 66, 72], quadRot: [-64, 60, 48, -56],
  }),
  'chain-yank': dSpec('chain-yank', 'X-Chain Clamp & Rip Shoot-Off', 'single-body', 45, ['#2DD4BF', '#94A3B8'], ['diagonal', 'x-chains'], SHATTER_MS, 0.08, [0.22, 0.22, 0.62, 0.74, 0.72], {
    anticipationScaleX: 0.68, anticipationScaleY: 1.24, peakScaleX: 0.76, peakScaleY: 1.12, endScaleX: 0.56, endScaleY: 0.84, endTranslateX: -165, endTranslateY: 120, endRotateDeg: -225, overlayStartScale: 1.16, overlayEndScale: 0.92, overlayRotateDeg: -12,
  }),
  'magnet-collapse': dSpec('magnet-collapse', 'Dipole Torque-Snap Catapult', 'split-halves', 90, ['#FFFFFF', '#EF4444'], ['none', 'dipole-brackets'], SHATTER_MS, 0.06, [0.36, 0.36, 0.7, 0.76, 0.74], {
    pieceSpreadX: 122, pieceSpreadY: 34, pieceRotateDeg: 110, anticipationScaleX: 0.78, anticipationScaleY: 0.84, peakScaleX: 0.94, peakScaleY: 0.94, endScaleX: 0.62, endScaleY: 0.62, endRotateDeg: 180, overlayStartScale: 1.24, overlayEndScale: 1.38, overlayRotateDeg: 54,
  }),
  'mirror-fracture': dSpec('mirror-fracture', 'Silvered Stage-Curtain Mirror Split', 'split-halves', 90, ['#F8FAFC', '#94A3B8'], ['mirror', 'mirror-seam'], SHATTER_MS, 0.14, [0.14, 0.14, 0.58, 0.72, 0.56], {
    pieceSpreadX: 98, pieceSpreadY: 18, pieceRotateDeg: 16, anticipationScaleX: 1.03, anticipationScaleY: 1.03, peakScaleX: 0.86, peakScaleY: 1.04, endScaleX: 0.68, endScaleY: 0.94, chromaShiftPx: 10, overlayStartScale: 0.92, overlayEndScale: 1.24,
  }),
  'vortex-abyss': dSpec('vortex-abyss', 'Occult Abyss Spiral Tear & Catapult', 'split-halves', -28, ['#DC2626', '#7C3AED'], ['radial', 'occult-seal'], SHATTER_MS, 0.06, [0.36, 0.36, 0.68, 0.74, 0.78], {
    pieceSpreadX: 116, pieceSpreadY: 54, pieceRotateDeg: 110, anticipationScaleX: 0.76, anticipationScaleY: 0.76, peakScaleX: 0.92, peakScaleY: 0.92, endScaleX: 0.58, endScaleY: 0.58, endRotateDeg: 210, overlayStartScale: 0.68, overlayEndScale: 1.44, overlayRotateDeg: -165,
  }),
  'coin-mint': dSpec('coin-mint', '3D Golden Coin-Flip Launch', 'single-body', 0, ['#FFE033', '#D97706'], ['none', 'gold-coin'], SHATTER_MS, 0.0, [0.26, 0.26, 0.62, 0.78, 0.82], {
    anticipationScaleX: 0.08, anticipationScaleY: 1.08, peakScaleX: -1.0, peakScaleY: 1.16, endScaleX: 0.16, endScaleY: 1.04, endTranslateX: 68, endTranslateY: -116, endRotateDeg: 24, overlayStartScale: 0.92, overlayEndScale: 1.2,
  }),
  'chrono-rewind': dSpec('chrono-rewind', 'Counter-Clockwise Chrono Band Rewind', 'scanline-bands', 0, ['#38BDF8', '#FACC15'], ['radial', 'clock-dial'], SHATTER_MS, 0.08, [0.16, 0.16, 0.58, 0.72, 0.76], {
    pieceSpreadX: 102, pieceSpreadY: 18, anticipationScaleX: 1.06, anticipationScaleY: 1.06, peakScaleX: 0.84, peakScaleY: 0.84, endScaleX: 0.58, endScaleY: 0.58, endRotateDeg: -135, chromaShiftPx: 18, overlayStartScale: 0.82, overlayEndScale: 1.32, overlayRotateDeg: -180, bandDx: [-98, 76, -112],
  }),
  'echo-ripple': dSpec('echo-ripple', 'Tri-Ghost Neon Echo Fan', 'single-body', 0, ['#A78BFA', '#38BDF8'], ['none', 'echo-rings'], SHATTER_MS, 0.0, [0.18, 0.1, 0.54, 0.64, 0.76], {
    pieceSpreadX: 88, pieceSpreadY: 66, pieceRotateDeg: 18, anticipationScaleX: 1.12, anticipationScaleY: 1.12, peakScaleX: 1.24, peakScaleY: 1.38, endScaleX: 0.7, endScaleY: 0.7, endTranslateX: -48, endTranslateY: -62, endRotateDeg: -14, overlayStartScale: 0.76, overlayEndScale: 1.62,
  }),
  'sonic-bass': dSpec('sonic-bass', 'Heavy Bass-Drop Squash & Blast Launch', 'single-body', 0, ['#FFE033', '#F59E0B'], ['none', 'bass-ring'], SHATTER_MS, 0.0, [0.22, 0.22, 0.62, 0.74, 0.74], {
    anticipationScaleX: 1.38, anticipationScaleY: 0.32, peakScaleX: 0.82, peakScaleY: 1.24, endScaleX: 0.72, endScaleY: 1.08, endTranslateX: 125, endTranslateY: -155, endRotateDeg: 210, overlayStartScale: 0.48, overlayEndScale: 1.68,
  }),
  'botanical-bloom': dSpec('botanical-bloom', 'Radiant 4-Petal Botanical Quad Bloom', 'quad-shatter', 0, ['#4ADE80', '#FACC15'], ['none', 'petal-halo'], SHATTER_MS, 0.0, [0.2, 0.2, 0.6, 0.72, 0.8], {
    pieceSpreadX: 78, pieceSpreadY: 84, pieceRotateDeg: 48, anticipationScaleX: 1.12, anticipationScaleY: 1.12, peakScaleX: 1.06, peakScaleY: 1.06, endScaleX: 0.76, endScaleY: 0.76, endRotateDeg: 10, overlayStartScale: 0.38, overlayEndScale: 1.44, overlayRotateDeg: 48,
    quadDx: [-74, 80, -78, 72], quadDy: [-88, -74, 74, 86], quadRot: [-46, 50, -52, 44],
  }),
};

/** Runtime type guard for `CardDestructionStyle`. */
export const isCardDestructionStyle = (value: string): value is CardDestructionStyle =>
  Object.prototype.hasOwnProperty.call(DESTRUCTION_STYLE_SPECS, value);

/** Finishing-blow simulated damage multiplier for physical card destruction launch scale (5×). */
export const FINISHING_BLOW_CARD_DAMAGE_MULT = 5;

/** Logarithmic damage-to-launch multiplier for physical card destruction (worklet-safe). */
export const cardLaunchScaleForDamage = (
  damage?: number,
  isFinishingBlow = false,
  finisherMult = FINISHING_BLOW_CARD_DAMAGE_MULT,
): number => {
  'worklet';
  if (damage === undefined || !Number.isFinite(damage) || damage <= 0) return 1.0;
  const safeMult = Number.isFinite(finisherMult) && finisherMult > 0 ? finisherMult : FINISHING_BLOW_CARD_DAMAGE_MULT;
  const effective = isFinishingBlow ? damage * safeMult : damage;
  return effective <= 30 ? 1.0 : Math.min(3.1, 1.0 + 0.78 * Math.log10(effective / 30));
};

/** Pure O(1) worklet screen-edge bounce reflection along one axis (zero block-scoped consts). */
export const bounceDelta1D = (
  origin: number,
  delta: number,
  halfSpan: number,
  bound: number,
  restitution = 0.78,
): number => {
  'worklet';
  if (bound <= halfSpan * 2 + 4 || delta === 0) return delta;
  const minP = halfSpan;
  const maxP = bound - halfSpan;
  let pos = origin + delta;
  if (pos >= minP && pos <= maxP) return delta;
  if (pos < minP) {
    pos = minP + (minP - pos) * restitution;
    if (pos > maxP) pos = maxP - (pos - maxP) * restitution;
  } else {
    pos = maxP - (pos - maxP) * restitution;
    if (pos < minP) pos = minP + (minP - pos) * restitution;
  }
  if (pos < minP) pos = minP;
  else if (pos > maxP) pos = maxP;
  return pos - origin;
};

/** Returns `-1` when a flying piece's displacement has crossed a viewport wall (flips spin on rebound). */
export const bounceSpinSign = (origin: number, delta: number, halfSpan: number, bound: number): number => {
  'worklet';
  if (bound <= halfSpan * 2 + 4 || delta === 0) return 1;
  const raw = origin + delta;
  return raw < halfSpan || raw > bound - halfSpan ? -1 : 1;
};

/** Clamp requested break duration strictly inside `FX_BUDGET.ghostBreakMs`. */
export const clampDestructionMs = (requestedMs: number, thrown = false): number => {
  const ceiling = thrown ? FX_BUDGET.ghostBreakMs.throw : FX_BUDGET.ghostBreakMs.shatter;
  if (!Number.isFinite(requestedMs) || requestedMs <= 0) return ceiling;
  return Math.max(48, Math.min(ceiling, Math.round(requestedMs)));
};
