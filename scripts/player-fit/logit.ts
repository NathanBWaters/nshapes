/** Fits "which of these did they choose?" (a softmax over the options), pulled a little towards 0 so few choices cannot run away. */
export interface Choice {
  /** Choices of one climb are left out together when the fit is tested. */
  group: string;
  options: number[][];
  chosen: number;
}

const solve = (a: number[][], b: number[]): number[] => {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[pivot][c])) pivot = r;
    [m[c], m[pivot]] = [m[pivot], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = m[r][c] / m[c][c];
      for (let j = c; j <= n; j++) m[r][j] -= k * m[c][j];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
};

const oddsOf = (options: readonly number[][], w: readonly number[]): number[] => {
  const u = options.map(row => row.reduce((s, x, i) => s + x * w[i], 0));
  const top = Math.max(...u);
  const e = u.map(x => Math.exp(x - top));
  const z = e.reduce((a, b) => a + b, 0);
  return e.map(x => x / z);
};

export const fitChoices = (choices: readonly Choice[], pull = 1): number[] => {
  const n = choices[0].options[0].length;
  const w = new Array<number>(n).fill(0);
  for (let step = 0; step < 40; step++) {
    const grad = w.map(x => -pull * x);
    const hess = w.map((_, i) => w.map((__, j) => (i === j ? pull : 0)));
    for (const { options, chosen } of choices) {
      const p = oddsOf(options, w);
      const mean = w.map((_, i) => options.reduce((s, row, k) => s + p[k] * row[i], 0));
      for (let i = 0; i < n; i++) {
        grad[i] += options[chosen][i] - mean[i];
        for (let j = 0; j < n; j++) hess[i][j] += options.reduce((s, row, k) => s + p[k] * row[i] * row[j], 0) - mean[i] * mean[j];
      }
    }
    const move = solve(hess, grad);
    move.forEach((d, i) => { w[i] += Math.max(-2, Math.min(2, d)); });
    if (Math.max(...move.map(Math.abs)) < 1e-6) break;
  }
  return w;
};

/** Average ln(chance given to what they really chose). Nearer to 0 is better. */
export const scoreChoices = (choices: readonly Choice[], w: readonly number[]): number =>
  choices.reduce((s, c) => s + Math.log(Math.max(1e-9, oddsOf(c.options, w)[c.chosen])), 0) / Math.max(1, choices.length);

/** The same score on climbs the fit has not seen. */
export const scoreUnseen = (choices: readonly Choice[], pull = 1, folds = 8): number => {
  const groups = [...new Set(choices.map(c => c.group))].sort();
  const foldOf = new Map(groups.map((g, i) => [g, i % folds]));
  let sum = 0;
  for (let k = 0; k < folds; k++) {
    const test = choices.filter(c => foldOf.get(c.group) === k);
    const train = choices.filter(c => foldOf.get(c.group) !== k);
    if (test.length > 0 && train.length > 0) sum += scoreChoices(test, fitChoices(train, pull)) * test.length;
  }
  return sum / choices.length;
};
