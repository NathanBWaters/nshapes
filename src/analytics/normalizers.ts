/** Shared payload, numeric, stat, and event-folding normalizers (pure Node-safe). */
import { resolveLegacyWeapon } from '@/adventure/data/armory';
import { normalizeSynergyCounters, normalizeSynergyId } from '@/adventure/data/synergyIds';
import type { BattleOutcome } from '@/adventure/history';
import { semverToNumeric, type FightModeFilter } from './balanceEras';

export const round1 = (n: number): number => Math.round(n * 10) / 10;
export const round3 = (n: number): number => Math.round(n * 1000) / 1000;
export const round4 = (n: number): number => Math.round(n * 10000) / 10000;
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const pct3 = (num: number, den: number): number | null => (den > 0 ? round3((num / den) * 100) : null);

const toFinite = (v: unknown): number =>
  typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
export const asNum = (v: unknown, fallback = 0): number => { const n = toFinite(v); return Number.isFinite(n) ? n : fallback; };
export const asOptNum = (v: unknown): number | null => { const n = toFinite(v); return Number.isFinite(n) ? n : null; };

export const parseOptBool = (v: unknown): boolean | null => {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'true' || s === '1') return true;
    if (s === 'false' || s === '0') return false;
  }
  return null;
};
export const asBool = (v: unknown): boolean => parseOptBool(v) === true;
export const firstStr = (...vals: unknown[]): string | null => (vals.find(v => typeof v === 'string' && v.length > 0) as string | undefined) ?? null;
export const parseFunRating = (v: unknown): 'up' | 'down' | null => (v === 'up' || v === 'down' ? v : null);
export const parseSemverClean = (v: unknown): string | null =>
  typeof v === 'string' && semverToNumeric(v) !== null ? v.trim().replace(/^v/, '') : null;

export const parseJsonObject = (raw: unknown): Record<string, unknown> | null => {
  let obj: unknown = raw;
  if (typeof obj === 'string') {
    const s = obj.trim();
    if (!s.startsWith('{')) return null;
    try { obj = JSON.parse(s); } catch { return null; }
  }
  return obj && typeof obj === 'object' && !Array.isArray(obj) ? (obj as Record<string, unknown>) : null;
};

export const asStringArray = (val: unknown): string[] => {
  if (Array.isArray(val)) return val.filter((x): x is string => typeof x === 'string');
  if (typeof val === 'string' && val.trim().startsWith('[')) {
    try { const p = JSON.parse(val); return Array.isArray(p) ? p.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
  }
  return [];
};

export const asStringRecord = (val: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  let obj: unknown = val;
  if (typeof val === 'string' && (val.trim().startsWith('{') || val.trim().startsWith('['))) {
    try { obj = JSON.parse(val); } catch { return out; }
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (typeof item === 'string' && item.includes(':')) {
        const wId = item.slice(0, item.indexOf(':'));
        if (wId) out[wId] = item;
      }
    }
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (k.length > 0 && typeof v === 'string' && v.length > 0) out[k] = v;
    }
  }
  return out;
};

export const normalizeWeaponBag = (ids: readonly string[]): string[] =>
  ids.map(id => resolveLegacyWeapon(id)?.id).filter((id): id is string => Boolean(id));
export const normalizeWeaponIds = (ids: readonly string[]): string[] => [...new Set(normalizeWeaponBag(ids))];
export { normalizeSynergyCounters, normalizeSynergyId };
export const normalizeSynergyTagIds = (ids: readonly unknown[]): string[] => [
  ...new Set(ids.map(normalizeSynergyId).filter((id): id is NonNullable<ReturnType<typeof normalizeSynergyId>> => id !== null)),
];

export const normalizeMode = (rawMode: unknown, levelId: string): FightModeFilter =>
  rawMode === 'adventure' || rawMode === 'spire' || rawMode === 'free_play' || rawMode === 'classic' || rawMode === 'lab'
    ? rawMode
    : levelId.startsWith('spire-')
      ? 'spire'
      : levelId.startsWith('lab-')
        ? 'lab'
        : levelId.startsWith('freeplay')
          ? 'free_play'
          : levelId.startsWith('classic')
            ? 'classic'
            : 'adventure';

export const normalizeOutcome = (raw: unknown): BattleOutcome =>
  raw === 'won' || raw === 'survived' || raw === 'lost' || raw === 'practice' || raw === 'left' ? raw : 'left';

export const flattenEventProps = (raw: Record<string, unknown>): Record<string, unknown> => {
  const props = raw.properties && typeof raw.properties === 'object' && !Array.isArray(raw.properties)
    ? (raw.properties as Record<string, unknown>) : null;
  return props ? { ...raw, ...props } : raw;
};

export const parseRawTs = (raw: Record<string, unknown>, props: Record<string, unknown> = raw, fallback = 0): number => {
  const v = typeof raw.timestamp === 'string' ? Date.parse(raw.timestamp)
    : typeof props.timestampMs === 'number' ? props.timestampMs
      : typeof raw.timestamp === 'number' ? raw.timestamp : fallback;
  return Number.isFinite(v) ? v : 0;
};

export const median = (vals: readonly number[]): number => {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export const percentile = (vals: readonly number[], p: number): number => {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const idx = clamp(p, 0, 1) * (s.length - 1);
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (idx - lo);
};

export const optMedian = (vals: readonly (number | null | undefined)[]): number | null => {
  const clean = vals.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return clean.length > 0 ? median(clean) : null;
};

export const isKo = (o: BattleOutcome): boolean => o === 'won';
export const isClear = (o: BattleOutcome): boolean => o === 'won' || o === 'survived';
export const isTimeout = (o: BattleOutcome): boolean => o === 'survived';
export const isDecided = (o: BattleOutcome): boolean => o === 'won' || o === 'survived' || o === 'lost';

export const countOutcomes = <T extends { outcome: BattleOutcome }>(rows: readonly T[]) => {
  let wins = 0, survived = 0, losses = 0, abandoned = 0;
  for (const r of rows) {
    if (r.outcome === 'won') wins += 1;
    else if (r.outcome === 'survived') survived += 1;
    else if (r.outcome === 'lost') losses += 1;
    else if (r.outcome === 'left') abandoned += 1;
  }
  return { decided: wins + survived + losses, wins, survived, losses, abandoned };
};

export const groupBy = <T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> => {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = keyOf(item), list = map.get(k);
    if (list) list.push(item); else map.set(k, [item]);
  }
  return map;
};

export const incMap = <K>(map: Map<K, number>, key: K, delta = 1): void => { map.set(key, (map.get(key) ?? 0) + delta); };

export const zeroRecord = <K extends string>(keys: readonly K[]): Record<K, number> => {
  const out = {} as Record<K, number>;
  for (const k of keys) out[k] = 0;
  return out;
};

export interface LateFunRating {
  timestampMs: number;
  funRating: 'up' | 'down' | null;
  funTags: string[];
  hasExplicitTags: boolean;
}

export const recordLateRating = (
  map: Map<string, LateFunRating>, flat: Record<string, unknown>, timestampMs: number, requireRating = false
): void => {
  const fid = firstStr(flat.fight_id, flat.fightId);
  if (!fid) return;
  const funRating = parseFunRating(flat.fun_rating ?? flat.funRating);
  if (requireRating && !funRating) return;
  const prev = map.get(fid);
  if (!prev || timestampMs >= prev.timestampMs) {
    map.set(fid, {
      timestampMs, funRating,
      funTags: asStringArray(flat.fun_tags ?? flat.funTags),
      hasExplicitTags: flat.fun_tags !== undefined || flat.funTags !== undefined,
    });
  }
};

export const mergeTimedFeedback = <T extends { timestampMs: number; funRating: 'up' | 'down' | null; funTags: readonly string[] }>(
  prev: T, next: T
): T => {
  const newer = next.timestampMs >= prev.timestampMs ? next : prev;
  const older = newer === next ? prev : next;
  return { ...newer, funRating: newer.funRating ?? older.funRating, funTags: newer.funTags.length > 0 ? newer.funTags : older.funTags };
};
