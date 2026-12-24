/**
 * Single canonical source of truth for TrioEvo' playable fighter roster.
 *
 * Pure TypeScript with ZERO React Native, Expo, Node, or Cloudflare runtime
 * imports so core types (`src/types.ts`), save/analytics migrations
 * (`src/utils/fighterMigration.ts`), and the Cloudflare Workers Co-Op protocol
 * (`src/coop/protocol.ts`) always stay 100% in sync without duplicate lists.
 */

export const CANONICAL_FIGHTER_LIST = [
  'Orange Tabby',
  'Sly Fox',
  'Corgi',
  'Emperor Penguin',
  'Axolotl',
  'Panda',
  'Cairn Turtle',
  'Ember Tiger',
  'Plump Pig',
  'Bandit Raccoon',
  'Crafty Platypus',
  'Chill Capybara',
  'Sleepy Sloth',
  'March Hare',
  'Monkey',
] as const;

export type CanonicalFighterName = (typeof CANONICAL_FIGHTER_LIST)[number];

/** What a hero is called where the full name does not fit. */
export const FIGHTER_SHORT_NAMES: Readonly<Partial<Record<CanonicalFighterName, string>>> = {
  'Orange Tabby': 'Tabby', 'Emperor Penguin': 'Penguin', 'Cairn Turtle': 'Cairn', 'Ember Tiger': 'Tiger', 'Plump Pig': 'Pig',
  'Bandit Raccoon': 'Bandit', 'Crafty Platypus': 'Platypus', 'Chill Capybara': 'Capybara', 'Sleepy Sloth': 'Sloth', 'March Hare': 'Hare',
};

/** Legacy playable fighter display names mapped to their canonical names. */
export const LEGACY_FIGHTER_NAME_MAP: Readonly<Record<string, CanonicalFighterName>> = {
  Badger: 'Panda',
  Pelican: 'Axolotl',
  'Cinder Drake': 'Ember Tiger',
  'Prism Frog': 'Plump Pig',
  'Mimic Octopus': 'Crafty Platypus',
  'Storm Jellyfish': 'Chill Capybara',
  'Snap Viper': 'Sleepy Sloth',
};

const LEGACY_FIGHTER_NAME_LOWER_MAP: Readonly<Record<string, CanonicalFighterName>> =
  Object.fromEntries(
    Object.entries(LEGACY_FIGHTER_NAME_MAP).map(([legacy, canonical]) => [
      legacy.toLowerCase(),
      canonical,
    ])
  );

export const CANONICAL_FIGHTER_SET: ReadonlySet<string> = new Set(CANONICAL_FIGHTER_LIST);

/** Type guard for exact canonical fighter names. */
export function isCanonicalFighterName(v: unknown): v is CanonicalFighterName {
  return typeof v === 'string' && CANONICAL_FIGHTER_SET.has(v);
}

/**
 * Normalize a fighter name into a canonical `CanonicalFighterName`, handling
 * legacy aliases (`'Badger'` -> `'Panda'`, `'Pelican'` -> `'Axolotl'`,
 * `'Cinder Drake'` -> `'Ember Tiger'`, `'Prism Frog'` -> `'Plump Pig'`,
 * `'Mimic Octopus'` -> `'Crafty Platypus'`, `'Storm Jellyfish'` -> `'Chill Capybara'`,
 * `'Snap Viper'` -> `'Sleepy Sloth'`) and case-insensitive matches.
 * Returns `undefined` if unrecognized.
 */
const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

export function normalizeCanonicalFighterName(v: unknown): CanonicalFighterName | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  if (!trimmed) return undefined;
  if (CANONICAL_FIGHTER_SET.has(trimmed)) return trimmed as CanonicalFighterName;
  if (hasOwn(LEGACY_FIGHTER_NAME_MAP, trimmed)) return LEGACY_FIGHTER_NAME_MAP[trimmed];
  const lower = trimmed.toLowerCase();
  if (hasOwn(LEGACY_FIGHTER_NAME_LOWER_MAP, lower)) return LEGACY_FIGHTER_NAME_LOWER_MAP[lower];
  for (const canonical of CANONICAL_FIGHTER_LIST) {
    if (canonical.toLowerCase() === lower) return canonical;
  }
  return undefined;
}
