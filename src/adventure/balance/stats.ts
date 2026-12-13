/**
 * Shared numeric, statistical, and linear-algebra helpers for `src/adventure/balance/*`.
 * Pure TypeScript (zero RN/fs deps) preserving exact deterministic numerical behavior.
 */
export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export const roundN = (x: number, digits = 3): number => {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
};

export const mean = (xs: readonly number[]): number =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

export const median = (xs: readonly number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Linearly-interpolated quantile `p ∈ [0, 1]`. */
export const quantile = (xs: readonly number[], p: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = (s.length - 1) * clamp(p, 0, 1);
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
};

/** Nearest-lower-rank percentile `p ∈ [0, 1]` (matches `analytics.ts` rank indexing). */
export const percentile = (xs: readonly number[], p: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[clamp(Math.floor((s.length - 1) * p), 0, s.length - 1)];
};

export const stdDev = (xs: readonly number[]): number => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map(x => (x - m) ** 2)));
};

export const sampleStdDev = (xs: readonly number[]): number => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
};

/** Fisher-Pearson standardized third central moment (γ₁): positive = thrilling pop-off tail. */
export const skewness = (xs: readonly number[]): number => {
  if (xs.length < 3) return 0;
  const m = mean(xs), sd = stdDev(xs);
  return sd < 1e-9 ? 0 : mean(xs.map(x => ((x - m) / sd) ** 3));
};

/** Geometric mean of element-wise ratios `a[i] / b[i]`. */
export const geoRatio = (a: readonly number[], b: readonly number[]): number => {
  const n = Math.min(a.length, b.length);
  if (!n) return 1;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.log(Math.max(1, a[i]) / Math.max(1, b[i]));
  return Math.exp(sum / n);
};

export const normPdf = (z: number): number => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);

/** Acklam's rational approximation for the inverse standard normal CDF `Phi^-1(p)` (`< 1.15e-9` error). */
export const invNormalCdf = (pRaw: number): number => {
  const p = clamp(pRaw, 1e-12, 1 - 1e-12);
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const poly = (cs: readonly number[], x: number) => cs.reduce((acc, k) => acc * x + k, 0);
  const tail = (u: number) => { const q = Math.sqrt(-2 * Math.log(u)); return poly(c, q) / (poly(d, q) * q + 1); };
  if (p < 0.02425) return tail(p);
  if (p > 1 - 0.02425) return -tail(1 - p);
  const q = p - 0.5, r = q * q;
  return (poly(a, r) * q) / (poly(b, r) * r + 1);
};

/** Solve `(XᵀX + λI)β = Xᵀy` via Gaussian elimination with partial pivoting (intercept unpenalized at col 0). */
export const solveRidge = (X: readonly (readonly number[])[], y: readonly number[], lambda: number): number[] => {
  const n = X.length, p = X[0]?.length ?? 0;
  if (!n || !p) return [];
  const A: number[][] = Array.from({ length: p }, () => Array(p + 1).fill(0));
  for (let r = 0; r < n; r++) {
    const row = X[r], yr = y[r];
    for (let i = 0; i < p; i++) {
      const xi = row[i];
      if (xi === 0) continue;
      A[i][p] += xi * yr;
      for (let j = i; j < p; j++) if (row[j] !== 0) A[i][j] += xi * row[j];
    }
  }
  for (let i = 0; i < p; i++) {
    for (let j = 0; j < i; j++) A[i][j] = A[j][i];
    if (i > 0) A[i][i] += lambda;
  }
  for (let col = 0; col < p; col++) {
    let pivot = col;
    for (let r = col + 1; r < p; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    if (pivot !== col) [A[col], A[pivot]] = [A[pivot], A[col]];
    const diag = Math.abs(A[col][col]) < 1e-12 ? 1e-12 : A[col][col];
    for (let j = col; j <= p; j++) A[col][j] /= diag;
    for (let r = 0; r < p; r++) {
      if (r === col || A[r][col] === 0) continue;
      const factor = A[r][col];
      for (let j = col; j <= p; j++) A[r][j] -= factor * A[col][j];
    }
  }
  return A.map(row => row[p]);
};

export const seedOf = (i: number, base = 1000, salt = 0): number => (base + i * 7919 + salt * 104729) >>> 0;
export const sumVals = (obj?: Record<string, number>): number => Object.values(obj ?? {}).reduce((a, b) => a + b, 0);

export const addCounts = (dst: Record<string, number>, src?: Record<string, number>): void => {
  if (!src) return;
  for (const [k, v] of Object.entries(src)) dst[k] = (dst[k] ?? 0) + v;
};

export const pushMap = <K, V>(map: Map<K, V[]>, key: K, val: V): void => {
  const arr = map.get(key);
  if (arr) arr.push(val);
  else map.set(key, [val]);
};
