/** The little statistics the balance lab needs. */
export const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export const quantile = (xs: readonly number[], q: number): number => {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const at = q * (sorted.length - 1);
  const lo = Math.floor(at);
  return sorted[lo] + (sorted[Math.min(sorted.length - 1, lo + 1)] - sorted[lo]) * (at - lo);
};

export const median = (xs: readonly number[]): number => quantile(xs, 0.5);

export const stdDev = (xs: readonly number[]): number => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
};

/** A measured number and the range the true one is in, 19 times out of 20. */
export interface Estimate {
  value: number;
  low: number;
  high: number;
  n: number;
}

/** A share of n tries (Wilson), which stays honest near 0 and 1. */
export const share = (hits: number, n: number): Estimate => {
  if (n === 0) return { value: 0, low: 0, high: 1, n: 0 };
  const z = 1.96;
  const p = hits / n;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return { value: p, low: Math.max(0, mid - half), high: Math.min(1, mid + half), n };
};

/** The average of positive numbers that multiply (power): twice and half cancel out. */
export const geoMean = (xs: readonly number[]): Estimate => {
  if (xs.length === 0) return { value: 0, low: 0, high: 0, n: 0 };
  const logs = xs.map(x => Math.log(Math.max(1e-9, x)));
  const m = mean(logs);
  const half = (1.96 * stdDev(logs)) / Math.sqrt(xs.length);
  return { value: Math.exp(m), low: Math.exp(m - half), high: Math.exp(m + half), n: xs.length };
};

/**
 * What is left of the differences between groups once the luck in each number is taken out: every number moves towards
 * the middle by the part of the spread that its own error explains (empirical Bayes). Without it the best and the
 * worst of 15 heroes look far apart in every small run, whatever the rules are.
 */
export const withoutLuck = (values: readonly number[], errors: readonly number[]): number[] => {
  const middle = mean(values);
  const luck = mean(errors.map(e => e * e));
  const real = Math.max(0, stdDev(values) ** 2 - luck);
  return values.map((v, i) => middle + (v - middle) * (real / Math.max(1e-12, real + errors[i] ** 2)));
};

/** `1 - a/b`: how much of b is lost by doing a, with the range that both are measured in. */
export const dropOff = (a: Estimate, b: Estimate): Estimate => {
  if (b.value <= 0) return { value: 0, low: 0, high: 1, n: Math.min(a.n, b.n) };
  const se = (e: Estimate) => (e.high - e.low) / 3.92;
  const value = 1 - a.value / b.value;
  const half = 1.96 * Math.hypot(se(a) / b.value, (a.value * se(b)) / (b.value * b.value));
  return { value, low: value - half, high: value + half, n: Math.min(a.n, b.n) };
};

/** Solves `(A) x = b` for many b at once by Cholesky; A must be symmetric and positive definite (the ridge makes it so). */
export const choleskySolver = (a: readonly Float64Array[]): ((b: Float64Array) => Float64Array) => {
  const n = a.length;
  const l = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = a[i][j];
      const li = l[i];
      const lj = l[j];
      for (let k = 0; k < j; k++) sum -= li[k] * lj[k];
      li[j] = i === j ? Math.sqrt(Math.max(1e-12, sum)) : sum / lj[j];
    }
  }
  return b => {
    const y = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = b[i];
      for (let k = 0; k < i; k++) sum -= l[i][k] * y[k];
      y[i] = sum / l[i][i];
    }
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let sum = y[i];
      for (let k = i + 1; k < n; k++) sum -= l[k][i] * x[k];
      x[i] = sum / l[i][i];
    }
    return x;
  };
};
