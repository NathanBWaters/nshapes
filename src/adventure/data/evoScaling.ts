/**
 * Shared Evolution Counter (`EVO`) 4-Tier Scaling Engine & Formatting Primitives.
 *
 * Pure zero-RN module shared across:
 *  - Solo & Co-Op combat engine (`engine/run.ts`, `engine/evolutions.ts`, `rules/engine.ts`)
 *  - Primed damage equation preview (`fx/MultiplierIgnition.tsx`)
 *  - Inline `{evo}` rich text & Fighter Buddy explainer (`EvoRichText.tsx`, `EvoCounterExplainer.tsx`)
 *  - Synergy Graph validator & unit tests
 *
 * Every evolution trigger (first ignition, Ascension, or 1-shot re-trigger) increments
 * `RunState.evoCounter` by +1 for the current fight (resets to 0 every battle, per-player, uncapped).
 * Four clean escalation tiers (zero `^` notation in player copy):
 *  - Tier 1 Additive:     `base + step × EVO`      ("5 plus {evo}")
 *  - Tier 2 Linear Mult:  `coeff × EVO`            ("4 × {evo}")
 *  - Tier 3 Polynomial:   `EVO × EVO` / `EVO × EVO × EVO`
 *  - Tier 4 Nuclear Exp:  `2^EVO` / `3^EVO`        ("doubles for every {evo}" / "triples for every {evo}")
 */
import { formatBigNumber, formatMultiplier } from '@/utils/bigNumber';

/** Canonical inline icon placeholder parsed by `EvoRichText` anywhere in copy. */
export const EVO_TOKEN = '{evo}' as const;

export type EvoScaleFormula =
  | { kind: 'add'; base: number; step?: number }
  | { kind: 'mul'; coeff: number }
  | { kind: 'pow2'; coeff?: number }
  | { kind: 'pow3'; coeff?: number }
  | { kind: 'exp'; base: number; coeff?: number };

export type EvoScalingTarget = 'damage' | 'mult' | 'slotPower' | 'cardPower' | 'coins';

export interface EvoScalingSpec {
  formula: EvoScaleFormula;
  target: EvoScalingTarget;
  cap?: number;
  note?: string;
}

/** Safety ceiling for a single `evoMultiplier` source (keeps Balatro K/M/B hits alive without NaN/Infinity). */
export const MAX_EVO_SINGLE_MULT = 1_000_000_000;
/** Safety ceiling for a single `evoDamage` / `damageEvo` source. */
export const MAX_EVO_SINGLE_VALUE = 1_000_000_000_000;

export const normalizeEvoCount = (evoCounter: number): number =>
  Math.max(0, Math.floor(Number.isFinite(evoCounter) ? evoCounter : 0));

/**
 * Evaluate a 4-tier Evolution Counter formula safely.
 * - For `target === 'mult'`, returns `1` (neutral) whenever `evoCounter <= 0` so nothing ever zeroes Set damage.
 * - For `target !== 'mult'`, returns `0` for `mul`/`pow2`/`pow3`/`exp` at `evoCounter === 0`, and `base` for `add`.
 */
export const evalEvoFormula = (
  formula: EvoScaleFormula,
  evoCounter: number,
  target: EvoScalingTarget,
  cap?: number
): number => {
  const e = normalizeEvoCount(evoCounter);

  if (target === 'mult') {
    if (e <= 0) return 1;
    let raw: number;
    switch (formula.kind) {
      case 'add':
        raw = formula.base + (formula.step ?? 1) * e;
        break;
      case 'mul':
        raw = formula.coeff * e;
        break;
      case 'pow2':
        raw = (formula.coeff ?? 1) * e * e;
        break;
      case 'pow3':
        raw = (formula.coeff ?? 1) * e * e * e;
        break;
      case 'exp': {
        const b = Math.max(1, formula.base);
        // Cap exponent safely so Math.pow never produces Infinity
        const safeExp = Math.min(e, 45);
        raw = (formula.coeff ?? 1) * Math.pow(b, safeExp);
        break;
      }
    }
    if (!Number.isFinite(raw)) raw = MAX_EVO_SINGLE_MULT;
    const upper = cap !== undefined ? Math.min(cap, MAX_EVO_SINGLE_MULT) : MAX_EVO_SINGLE_MULT;
    const clamped = Math.max(1, Math.min(upper, raw));
    return clamped >= 100 ? Math.round(clamped) : Math.round(clamped * 1000) / 1000;
  }

  let raw: number;
  switch (formula.kind) {
    case 'add':
      raw = formula.base + (formula.step ?? 1) * e;
      break;
    case 'mul':
      raw = formula.coeff * e;
      break;
    case 'pow2':
      raw = (formula.coeff ?? 1) * e * e;
      break;
    case 'pow3':
      raw = (formula.coeff ?? 1) * e * e * e;
      break;
    case 'exp': {
      if (e <= 0) {
        raw = 0;
      } else {
        const b = Math.max(1, formula.base);
        const safeExp = Math.min(e, 45);
        raw = (formula.coeff ?? 1) * Math.pow(b, safeExp);
      }
      break;
    }
  }
  if (!Number.isFinite(raw)) raw = MAX_EVO_SINGLE_VALUE;
  const upper = cap !== undefined ? Math.min(cap, MAX_EVO_SINGLE_VALUE) : MAX_EVO_SINGLE_VALUE;
  const clamped = Math.max(0, Math.min(upper, raw));
  return clamped >= 100 ? Math.round(clamped) : Math.round(clamped * 10) / 10;
};

/** Escalation tier 1 (additive) → 2 (linear) → 3 (polynomial) → 4 (nuclear exponential). */
export const evoFormulaTier = (formula: EvoScaleFormula): 1 | 2 | 3 | 4 => {
  switch (formula.kind) {
    case 'add': return 1;
    case 'mul': return 2;
    case 'pow2':
    case 'pow3': return 3;
    case 'exp': return 4;
  }
};

/** Format the live computed value of an `EvoScalingSpec` for compact HUD / card badges. */
export const formatEvoLiveValue = (spec: EvoScalingSpec, evoCounter: number): string => {
  const val = evalEvoFormula(spec.formula, evoCounter, spec.target, spec.cap);
  switch (spec.target) {
    case 'mult':
      return formatMultiplier(val);
    case 'coins':
      return `+${formatBigNumber(val, { compactFrom: 1000, decimals: 0 })} coins`;
    case 'slotPower':
    case 'cardPower':
    case 'damage':
    default:
      return `+${formatBigNumber(val, { compactFrom: 1000, decimals: 1 })}`;
  }
};

/** Strip `{evo}` placeholders into readable plain text for accessibility labels, logs, and tests. */
export const stripEvoTokensForA11y = (text: string): string =>
  text.replace(/\{evo\}/g, 'EVO');

/** True when copy contains one or more `{evo}` inline icon placeholders. */
export const hasEvoToken = (text: string): boolean => text.includes(EVO_TOKEN);

export interface EvoGrowthExampleRow {
  label: string;
  formulaText: string;
  tier: 1 | 2 | 3 | 4;
  at1: string;
  at3: string;
  at5: string;
  atLive?: string;
}

/**
 * Mom-friendly visual growth preview rows displayed inside the Fighter Buddy
 * EVO Counter explainer modal (zero `^` symbols!).
 */
export const buildEvoGrowthPreview = (liveEvoCounter?: number): EvoGrowthExampleRow[] => {
  const rows: {
    label: string;
    formulaText: string;
    spec: EvoScalingSpec;
  }[] = [
    { label: 'Steady', formulaText: `5 + ${EVO_TOKEN}`, spec: { formula: { kind: 'add', base: 5 }, target: 'damage' } },
    { label: 'Multiplied', formulaText: `4 × ${EVO_TOKEN}`, spec: { formula: { kind: 'mul', coeff: 4 }, target: 'damage' } },
    { label: 'Squared', formulaText: `${EVO_TOKEN} × ${EVO_TOKEN}`, spec: { formula: { kind: 'pow2' }, target: 'damage' } },
    { label: 'Cubed', formulaText: `${EVO_TOKEN} × ${EVO_TOKEN} × ${EVO_TOKEN}`, spec: { formula: { kind: 'pow3' }, target: 'damage' } },
    { label: 'Doubles', formulaText: `×2 per ${EVO_TOKEN}`, spec: { formula: { kind: 'exp', base: 2 }, target: 'mult' } },
  ];
  return rows.map(r => ({
    label: r.label,
    formulaText: r.formulaText,
    tier: evoFormulaTier(r.spec.formula),
    at1: formatEvoLiveValue(r.spec, 1),
    at3: formatEvoLiveValue(r.spec, 3),
    at5: formatEvoLiveValue(r.spec, 5),
    ...(liveEvoCounter !== undefined ? { atLive: formatEvoLiveValue(r.spec, liveEvoCounter) } : {}),
  }));
};
