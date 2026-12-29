/** Shared query clauses, so every PostHog tile counts the same fights. */
import { getMinValidVersion, semverToNumeric, type FightModeFilter } from './balanceEras';

export const buildHogqlVersionClause = (minVersion: string, fieldExpr = 'properties.app_version'): string => {
  const numeric = semverToNumeric(minVersion);
  if (numeric === null) throw new Error(`Invalid minVersion "${minVersion}" for HogQL version clause`);
  const clean = `replaceRegexpOne(coalesce(toString(${fieldExpr}), '0.0.0'), '^v', '')`;
  return `(toInt64OrZero(arrayElement(splitByChar('.', ${clean}), 1)) * 1000000 + toInt64OrZero(arrayElement(splitByChar('.', ${clean}), 2)) * 1000 + toInt64OrZero(arrayElement(splitByChar('.', ${clean}), 3))) >= ${numeric}`;
};

export interface HogqlBalanceHygieneOptions {
  minVersion?: string;
  mode?: FightModeFilter;
  includeDev?: boolean;
  minSets?: number;
  minDurationMs?: number;
  decidedOnly?: boolean;
  /** Optional Co-Op cohort stratification (defaults to `'all'` for backwards compatibility). */
  coopMode?: 'solo' | 'coop' | 'all';
}

/** Real fights only: one mode, the current balance era, no dev builds, no demo, no bug reports, no floor left in the first seconds. */
export const buildHogqlBalanceHygieneWhere = (opts: HogqlBalanceHygieneOptions = {}): string => {
  const mode = opts.mode ?? 'lab', minSets = opts.minSets ?? 3, minDurationMs = opts.minDurationMs ?? 10_000;
  const clauses = [
    `event = 'fight_ended'`,
    buildHogqlVersionClause(opts.minVersion ?? getMinValidVersion('all', undefined, mode)),
    ...(opts.includeDev ? [] : [`coalesce(toString(properties.env), '') = 'prod'`]),
    `coalesce(toString(properties.mode), '') = '${mode}'`,
    `lower(coalesce(toString(properties.practice), 'false')) NOT IN ('true', '1')`,
    `NOT has(JSONExtractArrayRaw(coalesce(toString(properties.fun_tags), '[]')), '"bug_in_game"')`,
  ];
  if (opts.coopMode === 'solo') {
    clauses.push(`lower(coalesce(toString(properties.lab_is_coop), 'false')) NOT IN ('true', '1')`);
  } else if (opts.coopMode === 'coop') {
    clauses.push(`lower(coalesce(toString(properties.lab_is_coop), 'false')) IN ('true', '1')`);
  }
  const long = [
    ...(minSets > 0 ? [`toIntOrZero(toString(properties.sets)) >= ${Math.floor(minSets)}`] : []),
    ...(minDurationMs > 0 ? [`toFloat64OrZero(toString(properties.duration_ms)) >= ${Math.floor(minDurationMs)}`] : []),
  ];
  if (long.length > 0) clauses.push(`(coalesce(toString(properties.outcome), '') = 'won' OR (${long.join(' AND ')}))`);
  if (opts.decidedOnly) clauses.push(`properties.outcome IN ('won', 'lost')`);
  return clauses.join('\n  AND ');
};
