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
      fadeStartT: 0.72,
      overlayFadeT: 0.44,
    },
    motion: {
      pieceSpreadX: 88,
      pieceSpreadY: 56,
      pieceRotateDeg: 28,
      anticipationScaleX: 1.04,
      anticipationScaleY: 0.96,
      peakScaleX: 1.02,
      peakScaleY: 1.02,
      endScaleX: 0.84,
      endScaleY: 0.84,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.88,
      overlayEndScale: 1.32,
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
      peakT: 0.54,
      fadeStartT: 0.7,
      overlayFadeT: 0.46,
    },
    motion: {
      pieceSpreadX: 94,
      pieceSpreadY: 78,
      pieceRotateDeg: 48,
      anticipationScaleX: 1.1,
      anticipationScaleY: 1.1,
      peakScaleX: 1.02,
      peakScaleY: 1.02,
      endScaleX: 0.68,
      endScaleY: 0.68,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.78,
      overlayEndScale: 1.38,
      overlayRotateDeg: 18,
      quadDx: [-92, 98, -84, 94],
      quadDy: [-78, -68, 82, 74],
      quadRot: [-48, 44, 38, -52],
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
      peakT: 0.52,
      fadeStartT: 0.7,
      overlayFadeT: 0.56,
    },
    motion: {
      pieceSpreadX: 110,
      pieceSpreadY: 22,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.08,
      anticipationScaleY: 0.88,
      peakScaleX: 1.28,
      peakScaleY: 0.44,
      endScaleX: 1.38,
      endScaleY: 0.12,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 28,
      overlayStartScale: 0.85,
      overlayEndScale: 1.48,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: [-110, 82, 118],
    },
  },

  'inferno-char': {
    id: 'inferno-char',
    label: 'Bottom-Up Center-Out Inferno Burn',
    mode: 'single-body',
    cutAngleDeg: -14,
    flashColor: '#F97316',
    rimColor: '#FACC15',
    crackPattern: 'radial',
    overlay: 'flame-char',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.06,
    timings: {
      impactEndT: 0.14,
      splitStartT: 0.14,
      peakT: 0.56,
      fadeStartT: 0.7,
      overlayFadeT: 0.78,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.06,
      anticipationScaleY: 0.94,
      peakScaleX: 0.92,
      peakScaleY: 1.08,
      endScaleX: 0.58,
      endScaleY: 0.68,
      endTranslateX: -28,
      endTranslateY: -84,
      endRotateDeg: -16,
      chromaShiftPx: 0,
      overlayStartScale: 0.72,
      overlayEndScale: 1.34,
      overlayRotateDeg: -8,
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
    hitFreezeShare: 0.1,
    timings: {
      impactEndT: 0.22,
      splitStartT: 0.22,
      peakT: 0.6,
      fadeStartT: 0.74,
      overlayFadeT: 0.6,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 0.78,
      anticipationScaleY: 1.22,
      peakScaleX: 1.12,
      peakScaleY: 0.9,
      endScaleX: 0.68,
      endScaleY: 0.68,
      endTranslateX: 185,
      endTranslateY: -115,
      endRotateDeg: 285,
      chromaShiftPx: 0,
      overlayStartScale: 0.58,
      overlayEndScale: 1.5,
      overlayRotateDeg: 28,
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
      peakT: 0.62,
      fadeStartT: 0.72,
      overlayFadeT: 0.54,
    },
    motion: {
      pieceSpreadX: 80,
      pieceSpreadY: 82,
      pieceRotateDeg: 36,
      anticipationScaleX: 1.04,
      anticipationScaleY: 1.04,
      peakScaleX: 1.0,
      peakScaleY: 1.0,
      endScaleX: 0.74,
      endScaleY: 0.74,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.94,
      overlayEndScale: 1.28,
      overlayRotateDeg: 14,
      quadDx: [-76, 82, -74, 80],
      quadDy: [-84, -76, 76, 84],
      quadRot: [-34, 38, 30, -36],
      bandDx: ZERO_BANDS,
    },
  },

  'pinata-confetti': {
    id: 'pinata-confetti',
    label: 'Disney Balloon-Swell Piñata Quad Pop',
    mode: 'quad-shatter',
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
      peakT: 0.64,
      fadeStartT: 0.74,
      overlayFadeT: 0.8,
    },
    motion: {
      pieceSpreadX: 86,
      pieceSpreadY: 92,
      pieceRotateDeg: 60,
      anticipationScaleX: 1.24,
      anticipationScaleY: 1.22,
      peakScaleX: 1.08,
      peakScaleY: 1.08,
      endScaleX: 0.72,
      endScaleY: 0.72,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 0,
      overlayStartScale: 0.56,
      overlayEndScale: 1.54,
      overlayRotateDeg: 26,
      quadDx: [-86, 90, -70, 76],
      quadDy: [-96, -90, 66, 72],
      quadRot: [-64, 60, 48, -56],
      bandDx: ZERO_BANDS,
    },
  },

  'chain-yank': {
    id: 'chain-yank',
    label: 'X-Chain Clamp & Rip Shoot-Off',
    mode: 'single-body',
    cutAngleDeg: 45,
    flashColor: '#2DD4BF',
    rimColor: '#94A3B8',
    crackPattern: 'diagonal',
    overlay: 'x-chains',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.08,
    timings: {
      impactEndT: 0.22, // Clamp & crush X inward before sudden violent yank-launch
      splitStartT: 0.22,
      peakT: 0.62,
      fadeStartT: 0.74,
      overlayFadeT: 0.72,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 0.45,
      anticipationScaleY: 1.18,
      peakScaleX: 0.56,
      peakScaleY: 1.08,
      endScaleX: 0.48,
      endScaleY: 0.78,
      endTranslateX: -165,
      endTranslateY: 120,
      endRotateDeg: -225,
      chromaShiftPx: 0,
      overlayStartScale: 1.16,
      overlayEndScale: 0.92,
      overlayRotateDeg: -12,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'magnet-collapse': {
    id: 'magnet-collapse',
    label: 'Dipole Torque-Snap Catapult',
    mode: 'split-halves',
    cutAngleDeg: 90,
    flashColor: '#FFFFFF',
    rimColor: '#EF4444',
    crackPattern: 'none',
    overlay: 'dipole-brackets',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.06,
    timings: {
      impactEndT: 0.36, // Spiraling magnetic pinch before polarity-flip catapult!
      splitStartT: 0.36,
      peakT: 0.7,
      fadeStartT: 0.76,
      overlayFadeT: 0.74,
    },
    motion: {
      pieceSpreadX: 122,
      pieceSpreadY: 34,
      pieceRotateDeg: 110,
      anticipationScaleX: 0.78,
      anticipationScaleY: 0.84,
      peakScaleX: 0.94,
      peakScaleY: 0.94,
      endScaleX: 0.62,
      endScaleY: 0.62,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 180,
      chromaShiftPx: 0,
      overlayStartScale: 1.24,
      overlayEndScale: 1.38,
      overlayRotateDeg: 54,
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
      fadeStartT: 0.72,
      overlayFadeT: 0.56,
    },
    motion: {
      pieceSpreadX: 98,
      pieceSpreadY: 18,
      pieceRotateDeg: 16,
      anticipationScaleX: 1.03,
      anticipationScaleY: 1.03,
      peakScaleX: 0.86,
      peakScaleY: 1.04,
      endScaleX: 0.68,
      endScaleY: 0.94,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 0,
      chromaShiftPx: 10,
      overlayStartScale: 0.92,
      overlayEndScale: 1.24,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'vortex-abyss': {
    id: 'vortex-abyss',
    label: 'Occult Abyss Spiral Tear & Catapult',
    mode: 'split-halves',
    cutAngleDeg: -28,
    flashColor: '#DC2626',
    rimColor: '#7C3AED',
    crackPattern: 'radial',
    overlay: 'occult-seal',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.06,
    timings: {
      impactEndT: 0.36, // Twisted inward spiral torque before violent outward vortex catapult!
      splitStartT: 0.36,
      peakT: 0.68,
      fadeStartT: 0.74,
      overlayFadeT: 0.78,
    },
    motion: {
      pieceSpreadX: 116,
      pieceSpreadY: 54,
      pieceRotateDeg: 110,
      anticipationScaleX: 0.76,
      anticipationScaleY: 0.76,
      peakScaleX: 0.92,
      peakScaleY: 0.92,
      endScaleX: 0.58,
      endScaleY: 0.58,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 210,
      chromaShiftPx: 0,
      overlayStartScale: 0.68,
      overlayEndScale: 1.44,
      overlayRotateDeg: -165,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'coin-mint': {
    id: 'coin-mint',
    label: '3D Golden Coin-Flip Launch',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#FFE033',
    rimColor: '#D97706',
    crackPattern: 'none',
    overlay: 'gold-coin',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.0,
    timings: {
      impactEndT: 0.26, // Edge-on flip crosspoint where card becomes coin medallion!
      splitStartT: 0.26,
      peakT: 0.62,
      fadeStartT: 0.78,
      overlayFadeT: 0.82,
    },
    motion: {
      pieceSpreadX: 0,
      pieceSpreadY: 0,
      pieceRotateDeg: 0,
      anticipationScaleX: 0.08,
      anticipationScaleY: 1.08,
      peakScaleX: -1.0,
      peakScaleY: 1.16,
      endScaleX: 0.16,
      endScaleY: 1.04,
      endTranslateX: 68,
      endTranslateY: -116,
      endRotateDeg: 24,
      chromaShiftPx: 0,
      overlayStartScale: 0.92,
      overlayEndScale: 1.2,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'chrono-rewind': {
    id: 'chrono-rewind',
    label: 'Counter-Clockwise Chrono Band Rewind',
    mode: 'scanline-bands',
    cutAngleDeg: 0,
    flashColor: '#38BDF8',
    rimColor: '#FACC15',
    crackPattern: 'radial',
    overlay: 'clock-dial',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.08,
    timings: {
      impactEndT: 0.16,
      splitStartT: 0.16,
      peakT: 0.58,
      fadeStartT: 0.72,
      overlayFadeT: 0.76,
    },
    motion: {
      pieceSpreadX: 102,
      pieceSpreadY: 18,
      pieceRotateDeg: 0,
      anticipationScaleX: 1.06,
      anticipationScaleY: 1.06,
      peakScaleX: 0.84,
      peakScaleY: 0.84,
      endScaleX: 0.58,
      endScaleY: 0.58,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: -135,
      chromaShiftPx: 18,
      overlayStartScale: 0.82,
      overlayEndScale: 1.32,
      overlayRotateDeg: -180,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: [-98, 76, -112],
    },
  },

  'echo-ripple': {
    id: 'echo-ripple',
    label: 'Tri-Ghost Neon Echo Fan',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#A78BFA',
    rimColor: '#38BDF8',
    crackPattern: 'none',
    overlay: 'echo-rings',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.0,
    timings: {
      impactEndT: 0.18,
      splitStartT: 0.1,
      peakT: 0.54,
      fadeStartT: 0.64,
      overlayFadeT: 0.76,
    },
    motion: {
      pieceSpreadX: 88,
      pieceSpreadY: 66,
      pieceRotateDeg: 18,
      anticipationScaleX: 1.12,
      anticipationScaleY: 1.12,
      peakScaleX: 1.24, // Staggered ghost 1 peak scale
      peakScaleY: 1.38, // Staggered ghost 2/3 peak scale
      endScaleX: 0.7,
      endScaleY: 0.7,
      endTranslateX: -48,
      endTranslateY: -62,
      endRotateDeg: -14,
      chromaShiftPx: 0,
      overlayStartScale: 0.76,
      overlayEndScale: 1.62,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'sonic-bass': {
    id: 'sonic-bass',
    label: 'Heavy Bass-Drop Squash & Blast Launch',
    mode: 'single-body',
    cutAngleDeg: 0,
    flashColor: '#FFE033',
    rimColor: '#F59E0B',
    crackPattern: 'none',
    overlay: 'bass-ring',
    budgetMs: FX_BUDGET.ghostBreakMs.shatter,
    hitFreezeShare: 0.0,
    timings: {
      impactEndT: 0.22, // Heavy bass-drop pancake squash (`1.38 × 0.32`) before violent blast-off!
      splitStartT: 0.22,
      peakT: 0.62, // Explosive rebound stretch (`0.72 × 1.28`)
      fadeStartT: 0.74,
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
      endScaleX: 0.62,
      endScaleY: 1.12,
      endTranslateX: 125,
      endTranslateY: -155,
      endRotateDeg: 210,
      chromaShiftPx: 0,
      overlayStartScale: 0.48,
      overlayEndScale: 1.68,
      overlayRotateDeg: 0,
      quadDx: ZERO_QUAD,
      quadDy: ZERO_QUAD,
      quadRot: ZERO_QUAD,
      bandDx: ZERO_BANDS,
    },
  },

  'botanical-bloom': {
    id: 'botanical-bloom',
    label: 'Radiant 4-Petal Botanical Quad Bloom',
    mode: 'quad-shatter',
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
      peakT: 0.6,
      fadeStartT: 0.72,
      overlayFadeT: 0.8,
    },
    motion: {
      pieceSpreadX: 78,
      pieceSpreadY: 84,
      pieceRotateDeg: 48,
      anticipationScaleX: 1.12,
      anticipationScaleY: 1.12,
      peakScaleX: 1.06,
      peakScaleY: 1.06,
      endScaleX: 0.76,
      endScaleY: 0.76,
      endTranslateX: 0,
      endTranslateY: 0,
      endRotateDeg: 10,
      chromaShiftPx: 0,
      overlayStartScale: 0.38,
      overlayEndScale: 1.44,
      overlayRotateDeg: 48,
      quadDx: [-74, 80, -78, 72],
      quadDy: [-88, -74, 74, 86],
      quadRot: [-46, 50, -52, 44],
      bandDx: ZERO_BANDS,
    },
  },
};

/** Runtime type guard for `CardDestructionStyle`. */
export const isCardDestructionStyle = (value: string): value is CardDestructionStyle =>
  Object.prototype.hasOwnProperty.call(DESTRUCTION_STYLE_SPECS, value);

/** Finishing-blow simulated damage multiplier for physical card destruction launch scale (5×). */
export const FINISHING_BLOW_CARD_DAMAGE_MULT = 5;

/**
 * Logarithmic damage-to-launch multiplier for physical card destruction.
 *
 * Keeps `<= 30` damage at `1.00×` baseline while violently scaling card-piece
 * separation and screen-shooting trajectories across `100` (`1.41×`),
 * `1,000` (`2.19×`), `10,000` (`2.97×`), and `20,000+` (`3.10×` cap) damage.
 * When `isFinishingBlow` is true, simulates `5×` damage by default for extra final-blow weight.
 *
 * Pure scalar worklet-safe math — adds 0 ms to `FX_BUDGET.ghostBreakMs`.
 */
export const cardLaunchScaleForDamage = (
  damage?: number,
  isFinishingBlow = false,
  finisherMult = FINISHING_BLOW_CARD_DAMAGE_MULT,
): number => {
  'worklet';
  if (damage === undefined || !Number.isFinite(damage) || damage <= 0) {
    return 1.0;
  }
  const safeMult = Number.isFinite(finisherMult) && finisherMult > 0 ? finisherMult : FINISHING_BLOW_CARD_DAMAGE_MULT;
  const effective = isFinishingBlow ? damage * safeMult : damage;
  if (effective <= 30) {
    return 1.0;
  }
  return Math.min(3.1, 1.0 + 0.78 * Math.log10(effective / 30));
};

/**
 * Pure O(1) worklet screen-edge bounce reflection along one axis (`< 6` float ops,
 * zero allocations, 60/120fps on mobile UI thread). Reflects a flying card piece's
 * displacement cleanly off `[halfSpan, bound - halfSpan]` with elastic restitution.
 *
 * Uses a single function-scoped mutable `pos` (zero inner-block `const` declarations)
 * so Metro's minifier + `react-native-worklets/plugin` never introduces a block-scoped
 * variable-shadowing TDZ ReferenceError in production bundles.
 */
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
export const bounceSpinSign = (
  origin: number,
  delta: number,
  halfSpan: number,
  bound: number,
): number => {
  'worklet';
  if (bound <= halfSpan * 2 + 4 || delta === 0) return 1;
  const raw = origin + delta;
  return raw < halfSpan || raw > bound - halfSpan ? -1 : 1;
};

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
