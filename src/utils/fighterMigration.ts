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

/** Legacy playable fighter display names mapped to their canonical names. */
export const LEGACY_FIGHTER_NAME_MAP: Readonly<Record<string, CharacterName>> = {
  Badger: 'Panda',
  Pelican: 'Axolotl',
};

/** Legacy skill-tree node ID prefixes mapped to their canonical slugs. */
export const LEGACY_SKILL_NODE_PREFIX_MAP: Readonly<Record<string, string>> = {
  'badger-': 'panda-',
  'pelican-': 'axolotl-',
};

const CANONICAL_FIGHTER_NAMES: ReadonlySet<string> = new Set<CharacterName>([
  'Orange Tabby',
  'Sly Fox',
  'Corgi',
  'Emperor Penguin',
  'Axolotl',
  'Panda',
  'Cairn Turtle',
  'Cinder Drake',
  'Prism Frog',
  'Bandit Raccoon',
  'Mimic Octopus',
  'Storm Jellyfish',
  'Snap Viper',
  'March Hare',
]);

/**
 * Normalize a fighter name from saved data, deep links, or wire payloads.
 * Maps `'Badger'` -> `'Panda'` and `'Pelican'` -> `'Axolotl'` (case-insensitively);
 * leaves any other string unchanged.
 */
export const normalizeFighterName = (name: string): string => {
  if (name in LEGACY_FIGHTER_NAME_MAP) return LEGACY_FIGHTER_NAME_MAP[name];
  const lower = name.trim().toLowerCase();
  if (lower === 'badger') return 'Panda';
  if (lower === 'pelican') return 'Axolotl';
  return name;
};

/** Normalize an unknown fighter value into a valid canonical `CharacterName` (or `fallback`). */
export const migrateCharacterName = (
  name: unknown,
  fallback: CharacterName = 'Orange Tabby'
): CharacterName => {
  if (typeof name !== 'string') return fallback;
  const trimmed = name.trim();
  if (!trimmed) return fallback;
  const mapped = normalizeFighterName(trimmed);
  if (CANONICAL_FIGHTER_NAMES.has(mapped)) return mapped as CharacterName;
  const lower = mapped.toLowerCase();
  for (const canonical of CANONICAL_FIGHTER_NAMES) {
    if (canonical.toLowerCase() === lower) return canonical as CharacterName;
  }
  return fallback;
};

/** True when a value is one of the retired fighter names (`'Badger'` or `'Pelican'`). */
export const isLegacyFighterName = (name: unknown): boolean => {
  if (typeof name !== 'string') return false;
  if (name in LEGACY_FIGHTER_NAME_MAP) return true;
  const lower = name.trim().toLowerCase();
  return lower === 'badger' || lower === 'pelican';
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
  if (key === 'passives_Badger') return 'passives_Panda';
  if (key === 'passives_Pelican') return 'passives_Axolotl';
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
