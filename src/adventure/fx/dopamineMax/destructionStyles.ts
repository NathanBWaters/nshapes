/**
 * Physical Card-Destruction Choreography Specs for NShapes "Dopamine Max" mode.
 *
 * Defines all 16 `CardDestructionStyle`s with deterministic, worklet-safe scalar
 * choreography parameters so every single weapon destruction looks unmistakably
 * different while adding 0 ms to `FX_BUDGET.ghostBreakMs`.
 *
 * Pure data + pure math helpers — zero React/Reanimated side effects.
 */
import { FX_BUDGET } from '../script';

/** Exact 16-member union shared across Dopamine Max weapon profiles & card choreography. */
export type CardDestructionStyle =
  | 'slice-diagonal'
  | 'shatter-blast'
  | 'prism-vaporise'
  | 'inferno-char'
  | 'pinball-ricochet'
  | 'frost-shatter'
  | 'pinata-confetti'
  | 'chain-yank'
  | 'magnet-collapse'
  | 'mirror-fracture'
  | 'vortex-abyss'
  | 'coin-mint'
  | 'chrono-rewind'
  | 'echo-ripple'
  | 'sonic-bass'
  | 'botanical-bloom';

export type DestructionMode =
  | 'split-halves'
  | 'quad-shatter'
  | 'scanline-bands'
  | 'single-body';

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

/** Normalized `[0..1]` phase milestones — pure scalars so UI-thread worklets allocate nothing. */
export interface DestructionTimings {
  /** End of initial anticipation / impact-freeze window `[0..1]`. */
  readonly impactEndT: number;
  /** Moment physical separation or peak recoil launches `[0..1]`. */
  readonly splitStartT: number;
  /** Peak exaggeration / silhouette climax `[0..1]`. */
  readonly peakT: number;
  /** Start of final crisp alpha fade-out `[0..1]`. */
  readonly fadeStartT: number;
  /** Moment the bespoke vector impact overlay starts dissolving `[0..1]`. */
  readonly overlayFadeT: number;
}

/** Deterministic worklet-safe scalar kinematics for GPU `transform` + `opacity` choreography. */
export interface DestructionMotionSpec {
  /** Primary X displacement for split halves (px; applied ±). */
  readonly pieceSpreadX: number;
  /** Primary Y displacement for split halves (px; applied ±). */
  readonly pieceSpreadY: number;
  /** Opposite piece rotation for split halves (deg; applied ±). */
  readonly pieceRotateDeg: number;
  /** Initial anticipation / squash X scale. */
  readonly anticipationScaleX: number;
  /** Initial anticipation / squash Y scale. */
  readonly anticipationScaleY: number;
  /** Climax X scale before vanish. */
  readonly peakScaleX: number;
  /** Climax Y scale before vanish. */
  readonly peakScaleY: number;
  /** Terminal X scale at `t = 1`. */
  readonly endScaleX: number;
  /** Terminal Y scale at `t = 1`. */
  readonly endScaleY: number;
  /** Terminal X translation for single-body moves (px). */
  readonly endTranslateX: number;
  /** Terminal Y translation for single-body moves (px). */
  readonly endTranslateY: number;
  /** Terminal rotation for single-body moves (deg). */
  readonly endRotateDeg: number;
  /** Horizontal chromatic RGB offset / shear (px) for scanline & shimmer effects. */
  readonly chromaShiftPx: number;
  /** Starting scale of the vector overlay layer. */
  readonly overlayStartScale: number;
  /** Ending scale of the vector overlay layer. */
  readonly overlayEndScale: number;
  /** Rotation sweep of the vector overlay layer (deg). */
  readonly overlayRotateDeg: number;
  /** Deterministic `[TL, TR, BL, BR]` quadrant X impulses (px) for `quad-shatter`. */
  readonly quadDx: readonly [number, number, number, number];
  /** Deterministic `[TL, TR, BL, BR]` quadrant Y impulses (px) for `quad-shatter`. */
  readonly quadDy: readonly [number, number, number, number];
  /** Deterministic `[TL, TR, BL, BR]` quadrant rotations (deg) for `quad-shatter`. */
  readonly quadRot: readonly [number, number, number, number];
  /** Deterministic `[top, mid, bot]` horizontal band shears (px) for `scanline-bands`. */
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
  /** Native duration budget (ms) — strictly `<= FX_BUDGET.ghostBreakMs.shatter` (160 ms). */
  readonly budgetMs: number;
  /** Fraction of duration frozen on impact frame (`0.15` = 24 ms on a 160 ms break). */
  readonly hitFreezeShare: number;
  readonly timings: DestructionTimings;
  readonly motion: DestructionMotionSpec;
}

/** Canonical ordered list of all 16 `CardDestructionStyle`s. */
export const CARD_DESTRUCTION_STYLES: readonly CardDestructionStyle[] = [
  'slice-diagonal',
  'shatter-blast',
  'prism-vaporise',
  'inferno-char',
  'pinball-ricochet',
  'frost-shatter',
  'pinata-confetti',
  'chain-yank',
  'magnet-collapse',
  'mirror-fracture',
  'vortex-abyss',
  'coin-mint',
  'chrono-rewind',
  'echo-ripple',
  'sonic-bass',
  'botanical-bloom',
] as const;

const ZERO_QUAD: readonly [number, number, number, number] = [0, 0, 0, 0];
const ZERO_BANDS: readonly [number, number, number] = [0, 0, 0];

/**
 * Handcrafted choreography specs for all 16 Dopamine Max card destruction styles.
 * Every timing strictly fits inside `FX_BUDGET.ghostBreakMs` (adding 0 ms to `FX_BUDGET`).
 */
export const DESTRUCTION_STYLE_SPECS: Readonly<Record<CardDestructionStyle, DestructionStyleSpec>> = {
  'slice-diagonal': {
    id: 'slice-diagonal',
    label: 'Diagonal Katana Slice',
    mode: 'split-halves',
    cutAngleDeg: -38,
    flashColor: '#FFFDF5',
    rimColor: '#38BDF8',
    crackPattern: 'diagonal',
    overlay: 'slash-line',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter, // 160 ms (24 ms impact freeze + 136 ms clean shear)
    hitFreezeShare: 0.15,
    timings: {
      impactEndT: 0.15,
      splitStartT: 0.15,
      peakT: 0.56,
      fadeStartT: 0.68,
      overlayFadeT: 0.42,
    },
    motion: {
      pieceSpreadX: 24,
      pieceSpreadY: 14,
      pieceRotateDeg: 9,
      anticipationScaleX: 1.03,
      anticipationScaleY: 0.97,
      peakScaleX: 1.02,
      peakScaleY: 1.02,
      endScaleX: 0.9,
      endScaleY: 0.9,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.88,
      overlayEndScale: 1.24,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'shatter-blast': {
    id: 'shatter-blast',
    label: 'Radial Cardstock Shatter',
    mode: 'quad-shatter',
    cutAngleDeg: 0,
    flashColor: '#FFE033',
    rimColor: '#EF4444',
    crackPattern: 'radial',
    overlay: 'blast-fracture',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.14,
    timings: {
      impactEndT: 0.14,
      splitStartT: 0.14,
      peakT: 0.52,
      fadeStartT: 0.64,
      overlayFadeT: 0.44,
    },
    motion: {
      pieceSpreadX: 24,
      pieceSpreadY: 20,
      pieceRotateDeg: 26,
      anticipationScaleX: 1.08,
      anticipationScaleY: 1.08,
      peakScaleX: 1.02,
      peakScaleY: 1.02,
      endScaleX: 0.74,
      endScaleY: 0.74,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.78,
      overlayEndScale: 1.32,
      overlayRotateDeg: 14,
      quadDx: [-24, 26, -21, 24],
      quadDy: [-20, -17, 21, 19],
      quadRot: [-28, 25, 22, -30],
      bandDx: ZERO_BANDS,
    },
  },

  'prism-vaporise': {
    id: 'prism-vaporise',
    label: 'Chromatic RGB Scanline Vaporise',
    mode: 'scanline-bands',
    cutAngleDeg: 0,
    flashColor: '#22D3EE',
    rimColor: '#F472B6',
    crackPattern: 'none',
    overlay: 'laser-seam',
    budgetMs: FX_BUDGET.ghostBreakMs.vaporise,
    hitFreezeShare: 0.1,
    timings: {
      impactEndT: 0.1,
      splitStartT: 0.1,
      peakT: 0.5,
      fadeStartT: 0.66,
      overlayFadeT: 0.54,
    },
    motion: {
      pieceSpreadX: 20,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.06,
      anticipationScaleY: 0.9,
      peakScaleX: 1.24,
      peakScaleY: 0.42,
      endScaleX: 1.35,
      endScaleY: 0.08,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 20,
      overlayStartScale: 0.85,
      overlayEndScale: 1.4,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: [-20, 7, 22],
    },
  },

  'inferno-char': {
    id: 'inferno-char',
    label: 'Scorching Inferno Char Lift',
    mode: 'single-body',
    cutAngleDeg: -12,
    flashColor: '#F97316',
    rimColor: '#FACC15',
    crackPattern: 'radial',
    overlay: 'flame-char',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.08,
    timings: {
      impactEndT: 0.18,
      splitStartT: 0.18,
      peakT: 0.54,
      fadeStartT: 0.62,
      overlayFadeT: 0.74,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.07,
      anticipationScaleY: 0.92,
      peakScaleX: 0.9,
      peakScaleY: 1.12,
      endScaleX: 0.62,
      endScaleY: 0.72,
      endTranslateX: -5,
      endTranslateY: -22,
      endRotateDeg: -12,
      chromaShiftPx: 0,
      overlayStartScale: 0.72,
      overlayEndScale: 1.26,
      overlayRotateDeg: -6,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'pinball-ricochet': {
    id: 'pinball-ricochet',
    label: 'Neon Pinball Bumper Ricochet',
    mode: 'single-body',
    cutAngleDeg: 28,
    flashColor: '#FFE033',
    rimColor: '#22D3EE',
    crackPattern: 'none',
    overlay: 'bumper-ring',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.12,
    timings: {
      impactEndT: 0.16,
      splitStartT: 0.16,
      peakT: 0.56,
      fadeStartT: 0.66,
      overlayFadeT: 0.58,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 0.82,
      anticipationScaleY: 1.18,
      peakScaleX: 1.1,
      peakScaleY: 0.92,
      endScaleX: 0.76,
      endScaleY: 0.76,
      endTranslateX: 26,
      endTranslateY: -18,
      endRotateDeg: 34,
      chromaShiftPx: 0,
      overlayStartScale: 0.58,
      overlayEndScale: 1.44,
      overlayRotateDeg: 24,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'frost-shatter': {
    id: 'frost-shatter',
    label: 'Hexagonal Crystal Frost Shatter',
    mode: 'quad-shatter',
    cutAngleDeg: 30,
    flashColor: '#E0F2FE',
    rimColor: '#38BDF8',
    crackPattern: 'hex',
    overlay: 'frost-hex',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.22, // Extra crisp icy freeze-frame so the hex web reads cleanly before pop!
    timings: {
      impactEndT: 0.22,
      splitStartT: 0.22,
      peakT: 0.6,
      fadeStartT: 0.7,
      overlayFadeT: 0.52,
    },
    motion: {
      pieceSpreadX: 20,
      pieceSpreadY: 20,
      pieceRotateDeg: 17,
      anticipationScaleX: 1.03,
      anticipationScaleY: 1.03,
      peakScaleX: 1.0,
      peakScaleY: 1.0,
      endScaleX: 0.8,
      endScaleY: 0.8,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.94,
      overlayEndScale: 1.22,
      overlayRotateDeg: 10,
      quadDx: [-18, 20, -18, 20],
      quadDy: [-20, -18, 18, 20],
      quadRot: [-16, 18, 15, -17],
      bandDx: ZERO_BANDS,
    },
  },

  'pinata-confetti': {
    id: 'pinata-confetti',
    label: 'Disney Balloon-Swell Piñata Pop',
    mode: 'split-halves',
    cutAngleDeg: 0,
    flashColor: '#F472B6',
    rimColor: '#FACC15',
    crackPattern: 'radial',
    overlay: 'confetti-pop',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.0,
    timings: {
      impactEndT: 0.3, // Distinct Disney squash-inflate anticipation balloon swell!
      splitStartT: 0.3,
      peakT: 0.62,
      fadeStartT: 0.72,
      overlayFadeT: 0.78,
    },
    motion: {
      pieceSpreadX: 8,
      pieceSpreadY: 24,
      pieceRotateDeg: 15,
      anticipationScaleX: 1.24,
      anticipationScaleY: 1.22,
      peakScaleX: 1.12,
      peakScaleY: 1.12,
      endScaleX: 0.82,
      endScaleY: 0.82,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.56,
      overlayEndScale: 1.48,
      overlayRotateDeg: 22,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'chain-yank': {
    id: 'chain-yank',
    label: 'X-Chain Clamp & Rip Yank',
    mode: 'single-body',
    cutAngleDeg: 45,
    flashColor: '#2DD4BF',
    rimColor: '#94A3B8',
    crackPattern: 'diagonal',
    overlay: 'x-chains',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.1,
    timings: {
      impactEndT: 0.34, // Clamp & crush X inward before sudden downward/sideways yank
      splitStartT: 0.34,
      peakT: 0.64,
      fadeStartT: 0.72,
      overlayFadeT: 0.76,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 0.45,
      anticipationScaleY: 1.16,
      peakScaleX: 0.42,
      peakScaleY: 1.12,
      endScaleX: 0.36,
      endScaleY: 0.86,
      endTranslateX: -20,
      endTranslateY: 28,
      endRotateDeg: -15,
      chromaShiftPx: 0,
      overlayStartScale: 1.16,
      overlayEndScale: 0.94,
      overlayRotateDeg: -8,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'magnet-collapse': {
    id: 'magnet-collapse',
    label: 'Dipole Singularity Collapse',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#FFFFFF',
    rimColor: '#EF4444',
    crackPattern: 'none',
    overlay: 'dipole-brackets',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.08,
    timings: {
      impactEndT: 0.22,
      splitStartT: 0.22,
      peakT: 0.72,
      fadeStartT: 0.76,
      overlayFadeT: 0.72,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.09,
      anticipationScaleY: 0.92,
      peakScaleX: 0.46,
      peakScaleY: 0.46,
      endScaleX: 0.15,
      endScaleY: 0.15,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 180,
      chromaShiftPx: 0,
      overlayStartScale: 1.24,
      overlayEndScale: 0.48,
      overlayRotateDeg: 45,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'mirror-fracture': {
    id: 'mirror-fracture',
    label: 'Silvered Stage-Curtain Mirror Split',
    mode: 'split-halves',
    cutAngleDeg: 90,
    flashColor: '#F8FAFC',
    rimColor: '#94A3B8',
    crackPattern: 'mirror',
    overlay: 'mirror-seam',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.14,
    timings: {
      impactEndT: 0.14,
      splitStartT: 0.14,
      peakT: 0.58,
      fadeStartT: 0.68,
      overlayFadeT: 0.54,
    },
    motion: {
      pieceSpreadX: 24,
      pieceSpreadY: 0,
      pieceRotateDeg: 4,
      anticipationScaleX: 1.02,
      anticipationScaleY: 1.02,
      peakScaleX: 0.88,
      peakScaleY: 1.04,
      endScaleX: 0.72,
      endScaleY: 0.98,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 8,
      overlayStartScale: 0.92,
      overlayEndScale: 1.18,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'vortex-abyss': {
    id: 'vortex-abyss',
    label: 'Occult Abyss Spiral Implosion',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#DC2626',
    rimColor: '#7C3AED',
    crackPattern: 'radial',
    overlay: 'occult-seal',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.06,
    timings: {
      impactEndT: 0.2,
      splitStartT: 0.2,
      peakT: 0.64,
      fadeStartT: 0.72,
      overlayFadeT: 0.76,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.1,
      anticipationScaleY: 1.1,
      peakScaleX: 0.52,
      peakScaleY: 0.52,
      endScaleX: 0.08,
      endScaleY: 0.08,
      endTranslateX: 0,
      endTranslateY: 2,
      endRotateDeg: 210,
      chromaShiftPx: 0,
      overlayStartScale: 0.68,
      overlayEndScale: 1.34,
      overlayRotateDeg: -140,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'coin-mint': {
    id: 'coin-mint',
    label: '3D Golden Coin-Flip Mint',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#FFE033',
    rimColor: '#D97706',
    crackPattern: 'none',
    overlay: 'gold-coin',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.0,
    timings: {
      impactEndT: 0.28, // Edge-on flip crosspoint where card becomes coin medallion!
      splitStartT: 0.28,
      peakT: 0.62,
      fadeStartT: 0.76,
      overlayFadeT: 0.8,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 0.08,
      anticipationScaleY: 1.08,
      peakScaleX: -1.0,
      peakScaleY: 1.14,
      endScaleX: 0.15,
      endScaleY: 1.06,
      endTranslateX: 0,
      endTranslateY: -20,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.92,
      overlayEndScale: 1.16,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'chrono-rewind': {
    id: 'chrono-rewind',
    label: 'Counter-Clockwise Chrono Gear Snap',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#38BDF8',
    rimColor: '#FACC15',
    crackPattern: 'radial',
    overlay: 'clock-dial',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.1,
    timings: {
      impactEndT: 0.16,
      splitStartT: 0.16,
      peakT: 0.58,
      fadeStartT: 0.68,
      overlayFadeT: 0.74,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.06,
      anticipationScaleY: 1.06,
      peakScaleX: 0.82,
      peakScaleY: 0.82,
      endScaleX: 0.56,
      endScaleY: 0.56,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: -135,
      chromaShiftPx: 0,
      overlayStartScale: 0.82,
      overlayEndScale: 1.24,
      overlayRotateDeg: -180,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'echo-ripple': {
    id: 'echo-ripple',
    label: 'Dual Neon Echo Ghost Ripple',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#A78BFA',
    rimColor: '#38BDF8',
    crackPattern: 'none',
    overlay: 'echo-rings',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.0,
    timings: {
      impactEndT: 0.2,
      splitStartT: 0.12,
      peakT: 0.54,
      fadeStartT: 0.6,
      overlayFadeT: 0.72,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.12,
      anticipationScaleY: 1.12,
      peakScaleX: 1.42, // Staggered ghost 1 peak scale
      peakScaleY: 1.65, // Staggered ghost 2 peak scale
      endScaleX: 0.72,
      endScaleY: 0.72,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.76,
      overlayEndScale: 1.56,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'sonic-bass': {
    id: 'sonic-bass',
    label: 'Heavy Bass-Drop Squash & Rebound',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#FFE033',
    rimColor: '#F59E0B',
    crackPattern: 'none',
    overlay: 'bass-ring',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.0,
    timings: {
      impactEndT: 0.28, // Heavy bass-drop pancake squash (`1.38 × 0.32`)
      splitStartT: 0.28,
      peakT: 0.66, // Explosive rebound stretch (`0.72 × 1.28`)
      fadeStartT: 0.72,
      overlayFadeT: 0.74,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.38,
      anticipationScaleY: 0.32,
      peakScaleX: 0.72,
      peakScaleY: 1.28,
      endScaleX: 0.58,
      endScaleY: 1.36,
      endTranslateX: 0,
      endTranslateY: -12,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.48,
      overlayEndScale: 1.6,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'botanical-bloom': {
    id: 'botanical-bloom',
    label: 'Radiant 4-Petal Botanical Bloom',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#4ADE80',
    rimColor: '#FACC15',
    crackPattern: 'none',
    overlay: 'petal-halo',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.0,
    timings: {
      impactEndT: 0.2,
      splitStartT: 0.2,
      peakT: 0.58,
      fadeStartT: 0.68,
      overlayFadeT: 0.78,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.04,
      anticipationScaleY: 0.96,
      peakScaleX: 1.18,
      peakScaleY: 1.18,
      endScaleX: 1.06,
      endScaleY: 1.06,
      endTranslateX: 0,
      endTranslateY: -14,
      endRotateDeg: 5,
      chromaShiftPx: 0,
      overlayStartScale: 0.38,
      overlayEndScale: 1.32,
      overlayRotateDeg: 38,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },
};

/** Runtime type guard for `CardDestructionStyle`. */
export const isCardDestructionStyle = (value: string): value is CardDestructionStyle =>
  Object.prototype.hasOwnProperty.call(DESTRUCTION_STYLE_SPECS, value);

/**
 * Clamp requested break duration strictly inside `FX_BUDGET.ghostBreakMs`
 * (`<= 160 ms` for collateral breaks, `<= 240 ms` for thrown cards).
 */
export const clampDestructionMs = (
  requestedMs: number,
  thrown = false,
): number => {
  const ceiling = thrown ? FX_BUDGET.ghostBreakMs.throw : FX_BUDGET.ghostBreakMs.shatter;
  if (!Number.isFinite(requestedMs) || requestedMs <= 0) return ceiling;
  return Math.max(48, Math.min(ceiling, Math.round(requestedMs)));
};
