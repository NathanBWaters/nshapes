/** Pure migration helpers for retired fighter names. */
import type { CharacterName } from '@/types';
import { CANONICAL_FIGHTER_LIST, LEGACY_FIGHTER_NAME_MAP, normalizeCanonicalFighterName } from './fighterRoster';

export { CANONICAL_FIGHTER_LIST, LEGACY_FIGHTER_NAME_MAP };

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
