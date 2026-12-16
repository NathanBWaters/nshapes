/**
 * What each weapon is for, so the Armory can shelve 50+ weapons by job
 * instead of in the order they were found. One role per weapon;
 * __tests__/adventureTrickWeapons.test.ts checks none is missing.
 */
export type WeaponRole = 'damage' | 'gambles' | 'board' | 'survival' | 'insight' | 'tempo' | 'chains' | 'tricks';

export const WEAPON_ROLES: { id: WeaponRole; label: string; blurb: string }[] = [
  { id: 'damage', label: 'Damage', blurb: 'Blasts, fire, lasers and big hits.' },
  { id: 'tricks', label: 'Tricks', blurb: 'Something to hunt for or keep up, every match.' },
  { id: 'gambles', label: 'Board gambles', blurb: 'They make your board harder. Pull it off and they pay the most.' },
  { id: 'board', label: 'Board', blurb: 'Bigger, stranger, stronger boards.' },
  { id: 'survival', label: 'Hearts & shields', blurb: 'Stay alive with shields, hearts, and defensive retaliation.' },
  { id: 'insight', label: 'Hints & coins', blurb: 'See more, earn more.' },
  { id: 'tempo', label: 'Time & evolutions', blurb: 'More clock, faster evolutions, bigger bursts.' },
  { id: 'chains', label: 'Echoes & links', blurb: 'Bonus Echo matches and cards that fall together.' },
];

const BY_ROLE: Record<WeaponRole, string[]> = {
  damage: ['blast-powder', 'rainbow-charm', 'flint-spark', 'prismatic-ray', 'chaos-shard', 'war-drum', 'rally-horn', 'pinata', 'amplifier-coil', 'card-lasso', 'bowling-ball'],
  tricks: ['magnet', 'bounty-poster', 'mirror-shard', 'odd-one-out', 'collectors-album', 'snowball', 'glass-sword', 'devils-bargain', 'tightrope', 'understudy', 'board-pendulum', 'long-shot', 'bingo-card', 'polar-opposites'],
  gambles: ['cursed-idol', 'chain-gang', 'thorn-bush', 'rust', 'tar-pit', 'decoy', 'long-fuse', 'ice-block', 'greedy-chest', 'hot-potato', 'twin-seed', 'fog-lantern', 'trash-compactor', 'giant-card', 'golden-goose'],
  board: ['field-stone', 'growth-seed', 'clarity-lens', 'wild-card', 'falling-tiles', 'paint-roller', 'neat-freak', 'keystone-crown'],
  survival: ['mending-charm', 'life-vessel', 'life-link', 'soul-harvest', 'revenge-linker'],
  insight: ['seeker-lens', 'crystal-orb', 'fortunes-favor', 'fortunes-blessing'],
  tempo: ['chrono-shard', 'time-drop', 'temporal-rift', 'catalyst-prism', 'encore-mask'],
  chains: ['echo-stone', 'chain-reaction', 'cascade-core', 'connector', 'web-weaver', 'neural-network', 'echo-chamber'],
};

const ROLE_OF: Record<string, WeaponRole> = Object.fromEntries(
  (Object.entries(BY_ROLE) as [WeaponRole, string[]][]).flatMap(([role, ids]) => ids.map(id => [id, role]))
);

const ROLE_LABEL: Record<WeaponRole, string> = Object.fromEntries(
  WEAPON_ROLES.map(r => [r.id, r.label])
) as Record<WeaponRole, string>;

/** The role of a weapon (unknown ids shelve under Damage). */
export const weaponRole = (id: string): WeaponRole => ROLE_OF[id] ?? 'damage';
export const hasWeaponRole = (id: string): boolean => id in ROLE_OF;
export const roleLabel = (role: WeaponRole): string => ROLE_LABEL[role];
