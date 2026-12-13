/** Shared Markdown table & number-formatting utilities for `src/adventure/balance/*`. */
export const fmtX = (x: number | null | undefined, digits = 2): string =>
  x == null || !Number.isFinite(x) ? '—' : `${x.toFixed(digits)}×`;

export const preX = (n: number, digits = 2): string => `×${n.toFixed(digits)}`;

export const pct = (x: number | null | undefined, digits = 0, fallback = 'n/a'): string =>
  x == null || !Number.isFinite(x) ? fallback : digits === 0 ? `${Math.round(x * 100)}%` : `${(x * 100).toFixed(digits)}%`;

export const signed = (x: number, digits = 0, suffix = ''): string =>
  `${x >= 0 ? '+' : ''}${digits === 0 ? Math.round(x) : x.toFixed(digits)}${suffix}`;

export const mdTable = (
  headers: readonly string[],
  rows: readonly (readonly (string | number)[])[],
  align?: readonly ('l' | 'r')[]
): string[] => [
  `| ${headers.join(' | ')} |`,
  `| ${headers.map((_, i) => (align?.[i] === 'r' ? '---:' : '---')).join(' | ')} |`,
  ...rows.map(r => `| ${r.join(' | ')} |`),
];
