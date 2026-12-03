/**
 * Shared payload & numeric normalizers for PostHog telemetry and analytics engines.
 */
import { resolveLegacyWeapon } from '@/adventure/data/armory';
import type { BattleOutcome } from '@/adventure/history';
import type { FightModeFilter } from './balanceEras';

export const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export const asNum = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

export const asOptNum = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

export const asBool = (v: unknown): boolean => {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.toLowerCase() === 'true' || v === '1';
  return false;
};

export const asStringArray = (val: unknown): string[] => {
  if (Array.isArray(val)) return val.filter((x): x is string => typeof x === 'string');
  if (typeof val === 'string' && val.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
  return [];
};

export const asStringRecord = (val: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  let obj: unknown = val;
  if (typeof val === 'string' && (val.trim().startsWith('{') || val.trim().startsWith('['))) {
    try {
      obj = JSON.parse(val);
    } catch {
      return out;
    }
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (typeof item === 'string' && item.includes(':')) {
        const wId = item.slice(0, item.indexOf(':'));
        if (wId) out[wId] = item;
      }
    }
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (typeof k === 'string' && k.length > 0 && typeof v === 'string' && v.length > 0) {
        out[k] = v;
      }
    }
  }
  return out;
};

export const normalizeWeaponIds = (ids: readonly string[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const rawId of ids) {
    const resolved = resolveLegacyWeapon(rawId);
    if (!resolved) continue;
    if (!seen.has(resolved.id)) {
      seen.add(resolved.id);
      out.push(resolved.id);
    }
  }
  return out;
};

export const normalizeWeaponBag = (ids: readonly string[]): string[] => {
  const out: string[] = [];
  for (const rawId of ids) {
    const resolved = resolveLegacyWeapon(rawId);
    if (resolved) out.push(resolved.id);
  }
  return out;
};

export const normalizeMode = (rawMode: unknown, levelId: string): FightModeFilter => {
  if (rawMode === 'adventure' || rawMode === 'spire' || rawMode === 'free_play' || rawMode === 'classic') {
    return rawMode;
  }
  if (levelId.startsWith('spire-')) return 'spire';
  if (levelId.startsWith('freeplay')) return 'free_play';
  if (levelId.startsWith('classic')) return 'classic';
  return 'adventure';
};

export const normalizeOutcome = (raw: unknown): BattleOutcome => {
  if (raw === 'won' || raw === 'survived' || raw === 'lost' || raw === 'practice' || raw === 'left') {
    return raw;
  }
  return 'left';
};

export const flattenEventProps = (raw: Record<string, unknown>): Record<string, unknown> => {
  const props =
    raw.properties && typeof raw.properties === 'object' && !Array.isArray(raw.properties)
      ? (raw.properties as Record<string, unknown>)
      : null;
  return props ? { ...raw, ...props } : raw;
};
