/** Pure migration helpers for retired fighter names and skill-node prefixes. */
import type { CharacterName } from '@/types';
import { CANONICAL_FIGHTER_LIST, LEGACY_FIGHTER_NAME_MAP, normalizeCanonicalFighterName } from './fighterRoster';

export { CANONICAL_FIGHTER_LIST, LEGACY_FIGHTER_NAME_MAP };

export const LEGACY_SKILL_NODE_PREFIX_MAP: Readonly<Record<string, string>> = {
  'badger-': 'panda-',
  'pelican-': 'axolotl-',
};

const LEGACY_LOWER: Readonly<Record<string, CharacterName>> = Object.fromEntries(
  Object.entries(LEGACY_FIGHTER_NAME_MAP).map(([legacy, canonical]) => [legacy.toLowerCase(), canonical]),
);

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

export const normalizeFighterName = (name: string): string => {
  if (hasOwn(LEGACY_FIGHTER_NAME_MAP, name)) return LEGACY_FIGHTER_NAME_MAP[name];
  const lower = name.trim().toLowerCase();
  return hasOwn(LEGACY_LOWER, lower) ? LEGACY_LOWER[lower] : name;
};

export const migrateCharacterName = (name: unknown, fallback: CharacterName = 'Orange Tabby'): CharacterName =>
  normalizeCanonicalFighterName(name) ?? fallback;

export const isLegacyFighterName = (name: unknown): boolean =>
  typeof name === 'string' &&
  (hasOwn(LEGACY_FIGHTER_NAME_MAP, name) || hasOwn(LEGACY_LOWER, name.trim().toLowerCase()));

export const migrateSkillNodeId = (id: string): string => {
  for (const [oldPrefix, newPrefix] of Object.entries(LEGACY_SKILL_NODE_PREFIX_MAP)) {
    if (id.startsWith(oldPrefix)) return `${newPrefix}${id.slice(oldPrefix.length)}`;
  }
  return id;
};

export const isLegacySkillNodeId = (id: unknown): boolean =>
  typeof id === 'string' && (id.startsWith('badger-') || id.startsWith('pelican-'));

const migrateUniqueStrings = <T extends string>(items: readonly string[] | undefined, mapFn: (s: string) => T): T[] => {
  const out: T[] = [];
  if (!Array.isArray(items)) return out;
  for (const raw of items) {
    if (typeof raw !== 'string' || !raw) continue;
    const mapped = mapFn(raw);
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
};

export const migrateSkillNodeIdList = (ids: readonly string[] | undefined): string[] =>
  migrateUniqueStrings(ids, migrateSkillNodeId);

export const migrateFighterList = (names: readonly string[] | undefined): CharacterName[] =>
  migrateUniqueStrings(names, s => normalizeFighterName(s) as CharacterName);

export const migrateFighterNumberRecord = <T extends Record<string, number>>(
  rec: Readonly<Record<string, number | undefined>> | undefined,
  merge: 'sum' | 'max' = 'sum',
): T => {
  const out: Record<string, number> = {};
  if (!rec || typeof rec !== 'object') return out as T;
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const key = normalizeFighterName(k);
    out[key] = hasOwn(out, key) ? (merge === 'max' ? Math.max(out[key], v) : out[key] + v) : v;
  }
  return out as T;
};

export const migrateSkillNodesRecord = (
  raw: Readonly<Record<string, readonly string[]>> | undefined,
): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [fighter, ids] of Object.entries(raw)) {
    if (!Array.isArray(ids)) continue;
    const key = normalizeFighterName(fighter);
    const list = hasOwn(out, key) ? out[key] : [];
    for (const mapped of migrateSkillNodeIdList(ids)) {
      if (!list.includes(mapped)) list.push(mapped);
    }
    if (list.length > 0) out[key] = list;
  }
  return out;
};

export const migrateClaimedMapKeys = (
  raw: Readonly<Record<string, string>> | undefined,
): Record<string, CharacterName> => {
  const out: Record<string, CharacterName> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [keyId, fighter] of Object.entries(raw)) {
    if (typeof keyId === 'string' && keyId && typeof fighter === 'string' && fighter) {
      out[keyId] = normalizeFighterName(fighter) as CharacterName;
    }
  }
  return out;
};

export const migrateCoachMarkKey = (key: string): string => {
  if (!key.startsWith('passives_')) return key;
  const rawFighter = key.slice('passives_'.length);
  return isLegacyFighterName(rawFighter) ? `passives_${normalizeFighterName(rawFighter)}` : key;
};

export const migrateCoachMarkList = (keys: readonly string[] | undefined): string[] =>
  migrateUniqueStrings(keys, migrateCoachMarkKey);
