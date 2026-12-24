/** Canonical Balance Era manifest & semver validity helpers (pure, RN-safe). */
import manifestJson from './balanceEras.json';

export type BalanceCategory = 'weapons' | 'evolutions' | 'relics' | 'fighters' | 'levels';
export type FightModeFilter = 'adventure' | 'spire' | 'free_play' | 'classic' | 'lab';
export type BalanceEraScope = 'global' | 'mode' | 'category' | 'item';

export interface BalanceEraInvalidation {
  global?: boolean;
  modes?: FightModeFilter[];
  categories?: BalanceCategory[];
  weapons?: string[];
  evolutions?: string[];
  relics?: string[];
  fighters?: string[];
  levels?: string[];
}

export interface BalanceEra {
  id: string;
  minVersion: string;
  date: string;
  commit: string;
  summary: string;
  scope: BalanceEraScope;
  invalidated: BalanceEraInvalidation;
}

export interface BalanceFingerprintsSnapshot {
  engineFiles: Record<string, string>;
  items: Record<BalanceCategory, Record<string, string>>;
}

export interface BalanceEraManifest {
  schemaVersion: number;
  currentEraId: string;
  currentAppVersion: string;
  eras: BalanceEra[];
  fingerprints: BalanceFingerprintsSnapshot;
}

export const BALANCE_ERA_MANIFEST: BalanceEraManifest = manifestJson as BalanceEraManifest;
export const BALANCE_ERAS: readonly BalanceEra[] = BALANCE_ERA_MANIFEST.eras;
export const CURRENT_BALANCE_ERA_ID: string = BALANCE_ERA_MANIFEST.currentEraId;
export const CURRENT_BALANCE_ERA: BalanceEra =
  BALANCE_ERAS.find(e => e.id === CURRENT_BALANCE_ERA_ID) ?? BALANCE_ERAS[BALANCE_ERAS.length - 1];

const SEMVER_RE = /^\s*v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?\s*$/;

export const semverToNumeric = (v: string | null | undefined): number | null => {
  if (typeof v !== 'string') return null;
  const m = SEMVER_RE.exec(v);
  if (!m) return null;
  const major = Number.parseInt(m[1], 10);
  const minor = Number.parseInt(m[2], 10);
  const patch = Number.parseInt(m[3], 10);
  return Number.isFinite(major) && Number.isFinite(minor) && Number.isFinite(patch)
    ? major * 1_000_000 + minor * 1_000 + patch
    : null;
};

export const compareSemver = (a: string, b: string): number => {
  const na = semverToNumeric(a);
  const nb = semverToNumeric(b);
  if (na === nb) return 0;
  if (na === null) return -1;
  if (nb === null) return 1;
  return na < nb ? -1 : 1;
};

export const isVersionAtLeast = (v: string | null | undefined, min: string): boolean => {
  const nv = semverToNumeric(v);
  const nMin = semverToNumeric(min);
  return nv !== null && nMin !== null && nv >= nMin;
};

const eraInvalidatesTarget = (
  era: BalanceEra,
  category: BalanceCategory | 'all',
  itemId?: string,
  mode?: FightModeFilter
): boolean => {
  const inv = era.invalidated;
  if (inv.global) return true;
  if (mode && inv.modes?.includes(mode)) return true;
  if (mode && inv.modes && inv.modes.length > 0 && !inv.modes.includes(mode)) return false;
  if (category === 'all') return false;
  if (inv.categories?.includes(category)) return true;
  if (itemId !== undefined) {
    const list = inv[category];
    if (list && (list.includes('*') || list.includes(itemId))) return true;
  }
  return false;
};

export const getMinValidVersion = (
  category: BalanceCategory | 'all' = 'all',
  itemId?: string,
  mode?: FightModeFilter,
  eras: readonly BalanceEra[] = BALANCE_ERAS
): string => {
  if (eras.length === 0) return '0.0.0';
  let floor = eras[0].minVersion;
  for (const era of eras) {
    if (eraInvalidatesTarget(era, category, itemId, mode) && compareSemver(era.minVersion, floor) > 0) {
      floor = era.minVersion;
    }
  }
  return floor;
};

export const getEraForVersion = (
  v: string | null | undefined,
  eras: readonly BalanceEra[] = BALANCE_ERAS
): BalanceEra | null => {
  const nv = semverToNumeric(v);
  if (nv === null) return null;
  let matched: BalanceEra | null = null;
  for (const era of eras) {
    const nEra = semverToNumeric(era.minVersion);
    if (nEra !== null && nv >= nEra) matched = era;
  }
  return matched;
};

export const getEraById = (id: string, eras: readonly BalanceEra[] = BALANCE_ERAS): BalanceEra | undefined =>
  eras.find(e => e.id === id);

export const nextPatchVersion = (v: string): string => {
  const m = SEMVER_RE.exec(v);
  if (!m) throw new Error(`Invalid semver "${v}"`);
  return `${Number.parseInt(m[1], 10)}.${Number.parseInt(m[2], 10)}.${Number.parseInt(m[3], 10) + 1}`;
};
