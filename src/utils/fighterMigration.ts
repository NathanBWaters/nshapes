/**
 * Backward-compatible migration helpers for the playable fighter roster rename:
 *   - `'Badger'` -> `'Panda'` (`'badger-*'` skill nodes -> `'panda-*'`)
 *   - `'Pelican'` -> `'Axolotl'` (`'pelican-*'` skill nodes -> `'axolotl-*'`)
 *
 * Pure TypeScript with zero runtime dependencies so saves, battle history,
 * loadout presets, Starfall Summit runs, social profiles, deep links, audio
 * configs, fighter registries, and PostHog analytics can all share one
 * deterministic source of truth.
 */
import type { CharacterName } from '@/types';
import {
  CANONICAL_FIGHTER_LIST,
  LEGACY_FIGHTER_NAME_MAP,
  normalizeCanonicalFighterName,
} from './fighterRoster';

export { CANONICAL_FIGHTER_LIST, LEGACY_FIGHTER_NAME_MAP };

/** Legacy skill-tree node ID prefixes mapped to their canonical slugs. */
export const LEGACY_SKILL_NODE_PREFIX_MAP: Readonly<Record<string, string>> = {
  'badger-': 'panda-',
  'pelican-': 'axolotl-',
};

const LEGACY_FIGHTER_NAME_LOWER: Readonly<Record<string, CharacterName>> = Object.fromEntries(
  Object.entries(LEGACY_FIGHTER_NAME_MAP).map(([legacy, canonical]) => [
    legacy.toLowerCase(),
    canonical,
  ])
);

/**
 * Normalize a fighter name from saved data, deep links, or wire payloads.
 * Maps retired fighter names (Badger, Pelican, Cinder Drake, Prism Frog,
 * Mimic Octopus, Storm Jellyfish, Snap Viper) case-insensitively to their
 * canonical replacements; leaves any other string unchanged.
 */
const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

export const normalizeFighterName = (name: string): string => {
  if (hasOwn(LEGACY_FIGHTER_NAME_MAP, name)) return LEGACY_FIGHTER_NAME_MAP[name];
  const lower = name.trim().toLowerCase();
  if (hasOwn(LEGACY_FIGHTER_NAME_LOWER, lower)) return LEGACY_FIGHTER_NAME_LOWER[lower];
  return name;
};

/** Normalize an unknown fighter value into a valid canonical `CharacterName` (or `fallback`). */
export const migrateCharacterName = (
  name: unknown,
  fallback: CharacterName = 'Orange Tabby'
): CharacterName => normalizeCanonicalFighterName(name) ?? fallback;

/** True when a value is one of the retired legacy fighter names. */
export const isLegacyFighterName = (name: unknown): boolean => {
  if (typeof name !== 'string') return false;
  if (hasOwn(LEGACY_FIGHTER_NAME_MAP, name)) return true;
  const lower = name.trim().toLowerCase();
  return hasOwn(LEGACY_FIGHTER_NAME_LOWER, lower);
};

/** Migrate a legacy skill-tree node ID (`'badger-0-1'` -> `'panda-0-1'`, `'pelican-1-2'` -> `'axolotl-1-2'`). */
export const migrateSkillNodeId = (id: string): string => {
  for (const [oldPrefix, newPrefix] of Object.entries(LEGACY_SKILL_NODE_PREFIX_MAP)) {
    if (id.startsWith(oldPrefix)) return `${newPrefix}${id.slice(oldPrefix.length)}`;
  }
  return id;
};

/** True when a skill-tree node ID uses a retired prefix (`'badger-'` or `'pelican-'`). */
export const isLegacySkillNodeId = (id: unknown): boolean =>
  typeof id === 'string' && (id.startsWith('badger-') || id.startsWith('pelican-'));

/** Migrate an array of skill node IDs, deduplicating while preserving order. */
export const migrateSkillNodeIdList = (ids: readonly string[] | undefined): string[] => {
  const out: string[] = [];
  if (!Array.isArray(ids)) return out;
  for (const raw of ids) {
    if (typeof raw !== 'string' || !raw) continue;
    const mapped = migrateSkillNodeId(raw);
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
};

/** Migrate a list of fighter names, deduplicating while preserving order. */
export const migrateFighterList = (names: readonly string[] | undefined): CharacterName[] => {
  const out: CharacterName[] = [];
  if (!Array.isArray(names)) return out;
  for (const raw of names) {
    if (typeof raw !== 'string' || !raw) continue;
    const mapped = normalizeFighterName(raw) as CharacterName;
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
};

/**
 * Migrate a numeric record keyed by fighter name (wins, high scores, etc.),
 * combining entries on collision via `'sum'` (default) or `'max'`.
 */
export const migrateFighterNumberRecord = <T extends Record<string, number>>(
  rec: Readonly<Record<string, number | undefined>> | undefined,
  merge: 'sum' | 'max' = 'sum'
): T => {
  const out: Record<string, number> = {};
  if (!rec || typeof rec !== 'object') return out as T;
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const key = normalizeFighterName(k);
    if (key in out) {
      out[key] = merge === 'max' ? Math.max(out[key], v) : out[key] + v;
    } else {
      out[key] = v;
    }
  }
  return out as T;
};

/** Migrate `skillNodes: Record<fighter, nodeId[]>` keys AND node IDs cleanly (deduped). */
export const migrateSkillNodesRecord = (
  raw: Readonly<Record<string, readonly string[]>> | undefined
): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [fighter, ids] of Object.entries(raw)) {
    if (!Array.isArray(ids)) continue;
    const mappedFighter = normalizeFighterName(fighter);
    const list = out[mappedFighter] ?? [];
    for (const id of ids) {
      if (typeof id !== 'string' || !id) continue;
      const mappedId = migrateSkillNodeId(id);
      if (!list.includes(mappedId)) list.push(mappedId);
    }
    if (list.length > 0) out[mappedFighter] = list;
  }
  return out;
};

/** Migrate `claimedMapKeys: Record<keyId, CharacterName>` values cleanly. */
export const migrateClaimedMapKeys = (
  raw: Readonly<Record<string, string>> | undefined
): Record<string, CharacterName> => {
  const out: Record<string, CharacterName> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [keyId, fighter] of Object.entries(raw)) {
    if (typeof keyId !== 'string' || !keyId || typeof fighter !== 'string' || !fighter) continue;
    out[keyId] = normalizeFighterName(fighter) as CharacterName;
  }
  return out;
};

/** Migrate `seenCoachMarks` keys such as `'passives_Badger'` -> `'passives_Panda'`. */
export const migrateCoachMarkKey = (key: string): string => {
  if (key.startsWith('passives_')) {
    const rawFighter = key.slice('passives_'.length);
    if (hasOwn(LEGACY_FIGHTER_NAME_MAP, rawFighter)) {
      return `passives_${LEGACY_FIGHTER_NAME_MAP[rawFighter]}`;
    }
    const lower = rawFighter.trim().toLowerCase();
    if (hasOwn(LEGACY_FIGHTER_NAME_LOWER, lower)) {
      return `passives_${LEGACY_FIGHTER_NAME_LOWER[lower]}`;
    }
  }
  return key;
};

/** Migrate a `seenCoachMarks` list (deduped). */
export const migrateCoachMarkList = (keys: readonly string[] | undefined): string[] => {
  const out: string[] = [];
  if (!Array.isArray(keys)) return out;
  for (const key of keys) {
    if (typeof key !== 'string' || !key) continue;
    const mapped = migrateCoachMarkKey(key);
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
};
