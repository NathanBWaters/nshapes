/**
 * Pure compact big-number & multiplier formatters and escalating BigHitTier
 * classification for NShapes' exponential scaling UI & FX.
 *
 * Designed to stay <= 6 characters when `compactFrom <= 1000` (e.g. `999`,
 * `1.2K`, `48.5K`, `1.4M`, `2.8B`, `3.4T`, `1.2e15`) so mobile 375px HUD
 * layouts never overflow or wrap.
 */

export interface FormatBigNumberOptions {
  /** Threshold at or above which numbers switch to compact K/M/B/T notation (default 1000). */
  compactFrom?: number;
  /** Maximum fractional digits for small numbers below `compactFrom` (default 1). */
  decimals?: number;
}

const SUFFIXES = [
  { threshold: 1e12, suffix: 'T' },
  { threshold: 1e9, suffix: 'B' },
  { threshold: 1e6, suffix: 'M' },
  { threshold: 1e3, suffix: 'K' },
] as const;

const stripTrailingZero = (s: string): string => (s.endsWith('.0') ? s.slice(0, -2) : s);

/**
 * Format any damage/score/base figure compactly while staying crisp and readable.
 *  - `compactFrom: 1000` (default, HUD / popups): `42`, `999`, `1.2K`, `48.5K`, `485K`, `1.4M`
 *  - `compactFrom: 10000` (spacious modals/cards): `4,250`, `12.4K`, `1.4M`
 */
export const formatBigNumber = (value: number, opts?: FormatBigNumberOptions): string => {
  if (!Number.isFinite(value)) return '0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const compactFrom = opts?.compactFrom ?? 1000;
  const decimals = opts?.decimals ?? 1;

  if (abs < compactFrom) {
    const scale = Math.pow(10, decimals);
    const rounded = Math.round(abs * scale) / scale;
    if (rounded === 0) return '0';
    if (rounded >= compactFrom) {
      return formatBigNumber((value < 0 ? -1 : 1) * rounded, opts);
    }
    if (Number.isInteger(rounded)) return `${sign}${rounded.toLocaleString('en-US')}`;
    return `${sign}${rounded.toFixed(decimals)}`;
  }

  if (abs >= 1e15) {
    const exp = abs.toExponential(1).replace('+', '');
    return `${sign}${exp}`;
  }

  for (const { threshold, suffix } of SUFFIXES) {
    if (abs >= threshold) {
      const scaled = abs / threshold;
      // Keep <= 6 chars: 100+ uses whole integer (e.g. "485K"), <100 uses up to 1 decimal (e.g. "48.5K", "1.2K")
      if (scaled >= 99.95) {
        const whole = Math.round(scaled);
        if (whole >= 1000) {
          // Promoted to next suffix (e.g. 999.95K -> 1M)
          const idx = SUFFIXES.findIndex(x => x.suffix === suffix);
          if (idx > 0) return `${sign}1${SUFFIXES[idx - 1].suffix}`;
          return `${sign}1.0e15`;
        }
        return `${sign}${whole}${suffix}`;
      }
      const oneDec = stripTrailingZero(scaled.toFixed(1));
      return `${sign}${oneDec}${suffix}`;
    }
  }

  return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
};

/**
 * Format a Set / compounding multiplier compactly: `×1.25`, `×2.5`, `×14.5`, `×125`, `×1.2K`.
 */
export const formatMultiplier = (mult: number): string => {
  if (!Number.isFinite(mult)) return '×1';
  const abs = Math.abs(mult);
  const sign = mult < 0 ? '-' : '';
  if (abs >= 999.5) {
    return `${sign}×${formatBigNumber(Math.round(abs), { compactFrom: 1000 })}`;
  }
  if (abs >= 100) {
    return `${sign}×${Math.round(abs)}`;
  }
  if (abs >= 10) {
    const rounded = Math.round(abs * 10) / 10;
    return `${sign}×${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}`;
  }
  const rounded = Math.round(abs * 100) / 100;
  if (rounded === 0) return '×0';
  if (Number.isInteger(rounded)) return `${sign}×${rounded}`;
  const oneDec = Math.round(abs * 10) / 10;
  if (Math.abs(rounded - oneDec) < 0.001) return `${sign}×${oneDec.toFixed(1)}`;
  return `${sign}×${rounded.toFixed(2)}`;
};

/** Escalating Sakurai impact tiers for exponential damage numbers (keeping legacy `HitTier = 0..3` untouched). */
export type BigHitTier = 0 | 1 | 2 | 3 | 4 | 5;

export const BIG_HIT_THRESHOLDS = {
  tier1: 10,
  tier2: 25,
  tier3: 50,     // MEGA
  tier4: 500,    // ULTRA
  tier5: 5000,   // STARFALL
  cosmic: 50000, // COSMIC callout inside tier 5
} as const;

export const bigHitTier = (amount: number): BigHitTier => {
  if (amount >= BIG_HIT_THRESHOLDS.tier5) return 5;
  if (amount >= BIG_HIT_THRESHOLDS.tier4) return 4;
  if (amount >= BIG_HIT_THRESHOLDS.tier3) return 3;
  if (amount >= BIG_HIT_THRESHOLDS.tier2) return 2;
  if (amount >= BIG_HIT_THRESHOLDS.tier1) return 1;
  return 0;
};
