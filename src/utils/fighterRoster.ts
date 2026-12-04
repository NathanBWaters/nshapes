/**
 * Single canonical source of truth for NShapes' playable fighter roster.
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
  'Cinder Drake',
  'Prism Frog',
  'Bandit Raccoon',
  'Mimic Octopus',
  'Storm Jellyfish',
  'Snap Viper',
  'March Hare',
] as const;

export type CanonicalFighterName = (typeof CANONICAL_FIGHTER_LIST)[number];

/** Legacy playable fighter display names mapped to their canonical names. */
export const LEGACY_FIGHTER_NAME_MAP: Readonly<Record<string, CanonicalFighterName>> = {
  Badger: 'Panda',
  Pelican: 'Axolotl',
};

export const CANONICAL_FIGHTER_SET: ReadonlySet<string> = new Set(CANONICAL_FIGHTER_LIST);

/** Type guard for exact canonical fighter names. */
export function isCanonicalFighterName(v: unknown): v is CanonicalFighterName {
  return typeof v === 'string' && CANONICAL_FIGHTER_SET.has(v);
}

/**
 * Normalize a fighter name into a canonical `CanonicalFighterName`, handling
 * legacy aliases (`'Badger'` -> `'Panda'`, `'Pelican'` -> `'Axolotl'`) and
 * case-insensitive matches. Returns `undefined` if unrecognized.
 */
export function normalizeCanonicalFighterName(v: unknown): CanonicalFighterName | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  if (!trimmed) return undefined;
  if (CANONICAL_FIGHTER_SET.has(trimmed)) return trimmed as CanonicalFighterName;
  if (trimmed in LEGACY_FIGHTER_NAME_MAP) return LEGACY_FIGHTER_NAME_MAP[trimmed];
  const lower = trimmed.toLowerCase();
  if (lower === 'badger') return 'Panda';
  if (lower === 'pelican') return 'Axolotl';
  for (const canonical of CANONICAL_FIGHTER_LIST) {
    if (canonical.toLowerCase() === lower) return canonical;
  }
  return undefined;
}
