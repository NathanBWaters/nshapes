import { resolveWeaponArtSource } from '@/components/papercraft/nb3IconAssets';
import type { Weapon } from '@/types';
import type { WeaponTapStyle } from './types';

/**
 * Canonical Armory weapon metadata tying each NB3 sticker ID to its display name
 * and bespoke Disney-12 flourish archetype. Visual art itself lives solely in
 * `assets/papercraft/weapons/` + `weapons-hd/` via `<WeaponArtIcon>`.
 */
const ARMORY_WEAPON_META: Readonly<Record<string, readonly [name: string, tapStyle: WeaponTapStyle]>> = {
  'blast-powder': ['Blast Powder', 'explosive'],
  'field-stone': ['Field Stone', 'vitality'],
  'growth-seed': ['Growth Seed', 'vitality'],
  'flint-spark': ['Flint Spark', 'explosive'],
  'life-vessel': ['Life Vessel', 'vitality'],
  'mending-charm': ['Mending Charm', 'vitality'],
  'crystal-orb': ['Crystal Orb', 'arcane'],
  'seeker-lens': ['Seeker Lens', 'arcane'],
  'fortunes-favor': ["Fortune's Favor", 'coin'],
  'chrono-shard': ['Chrono Shard', 'chrono'],
  'time-drop': ['Time Drop', 'chrono'],
  'prismatic-ray': ['Prismatic Ray', 'laser'],
  'chaos-shard': ['Chaos Shard', 'explosive'],
  'echo-stone': ['Echo Stone', 'arcane'],
  'chain-reaction': ['Chain Reaction', 'explosive'],
  'temporal-rift': ['Temporal Rift', 'chrono'],
  'soul-harvest': ['Soul Harvest', 'laser'],
  'cascade-core': ['Cascade Core', 'explosive'],
  'fortunes-blessing': ["Fortune's Blessing", 'coin'],
  'life-link': ['Life Link', 'vitality'],
  connector: ['Link Stone', 'connector'],
  'web-weaver': ['Web Spinner', 'connector'],
  'echo-chamber': ['Chrono Tether', 'connector'],
  'neural-network': ['Neural Network', 'connector'],
  'rainbow-charm': ['Rainbow Charm', 'arcane'],
  'clarity-lens': ['Clarity Lens', 'arcane'],
  'war-drum': ['War Drum', 'vitality'],
  'amplifier-coil': ['Amplifier Coil', 'laser'],
  pinata: ['Piñata', 'explosive'],
  'catalyst-prism': ['Catalyst Prism', 'laser'],
  'rally-horn': ['Rally Horn', 'explosive'],
  'revenge-linker': ['Revenge Linker', 'connector'],
  magnet: ['Marker', 'connector'],
  'bounty-poster': ['Bounty Poster', 'coin'],
  'mirror-shard': ['Mirror Shard', 'arcane'],
  'odd-one-out': ['Odd One Out', 'tome'],
  'devils-bargain': ["Devil's Bargain", 'vitality'],
  snowball: ['Snowball', 'vitality'],
  'collectors-album': ["Collector's Album", 'tome'],
  'wild-card': ['Wild Card', 'coin'],
  'twin-seed': ['Twin Seed', 'connector'],
  'glass-sword': ['Glass Sword', 'laser'],
  'fog-lantern': ['Fog Lantern', 'arcane'],
  understudy: ['Understudy', 'arcane'],
  'encore-mask': ['Encore Mask', 'chrono'],
  'cursed-idol': ['Cursed Idol', 'arcane'],
  'chain-gang': ['Chain Gang', 'connector'],
  'thorn-bush': ['Thorn Bush', 'vitality'],
  rust: ['Rust', 'chrono'],
  'tar-pit': ['Tar Pit', 'connector'],
  decoy: ['Decoy', 'arcane'],
  'long-fuse': ['Long Fuse', 'explosive'],
  'ice-block': ['Ice Block', 'chrono'],
  'greedy-chest': ['Greedy Chest', 'coin'],
  tightrope: ['Tightrope', 'connector'],
  'hot-potato': ['Hot Potato', 'explosive'],
  'card-lasso': ['Card Lasso', 'explosive'],
  'bowling-ball': ['Bowling Ball', 'explosive'],
  'board-pendulum': ['Board Pendulum', 'chrono'],
  'long-shot': ['Long Shot', 'laser'],
  'bingo-card': ['Bingo Card', 'tome'],
  'falling-tiles': ['Falling Tiles', 'explosive'],
  'trash-compactor': ['Trash Compactor', 'explosive'],
  'giant-card': ['Giant Card', 'arcane'],
  'paint-roller': ['Paint Roller', 'vitality'],
  'neat-freak': ['Neat Freak', 'tome'],
  'polar-opposites': ['Polar Opposites', 'arcane'],
  'keystone-crown': ['Keystone Crown', 'coin'],
  'golden-goose': ['Golden Goose', 'coin'],
};

const NAME_TO_ID: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [id, [name]] of Object.entries(ARMORY_WEAPON_META)) {
    map.set(name, id);
  }
  map.set('Magnet', 'magnet');
  map.set('Echo Chamber', 'echo-chamber');
  return map;
})();

const TAP_STYLE_BY_KEY: ReadonlyMap<string, WeaponTapStyle> = (() => {
  const map = new Map<string, WeaponTapStyle>();
  for (const [id, [name, tapStyle]] of Object.entries(ARMORY_WEAPON_META)) {
    map.set(id, tapStyle);
    map.set(name, tapStyle);
  }
  map.set('Magnet', 'connector');
  map.set('Echo Chamber', 'connector');
  map.set('sympathetic-flames', 'explosive');
  map.set('Sympathetic Flames', 'explosive');
  return map;
})();

/** Canonical display names for all Armory weapons with NB3 sticker artwork. */
export const ALL_CUSTOM_WEAPON_NAMES: readonly string[] = Object.values(ARMORY_WEAPON_META).map(([name]) => name);

function lookupCandidateId(weaponOrKey: Weapon | string | null | undefined): string | null {
  if (!weaponOrKey) return null;
  if (typeof weaponOrKey === 'string') {
    if (Object.prototype.hasOwnProperty.call(ARMORY_WEAPON_META, weaponOrKey)) return weaponOrKey;
    return NAME_TO_ID.get(weaponOrKey) ?? null;
  }
  if (weaponOrKey.id && Object.prototype.hasOwnProperty.call(ARMORY_WEAPON_META, weaponOrKey.id)) {
    return weaponOrKey.id;
  }
  return NAME_TO_ID.get(weaponOrKey.name) ?? null;
}

/**
 * Resolves a weapon object, weapon ID slug, or display name to its canonical NB3
 * weapon art ID (returns `null` when no NB3 sticker exists for the input).
 */
export function resolveWeaponArtId(weaponOrKey: Weapon | string | null | undefined): string | null {
  const candidate = lookupCandidateId(weaponOrKey) ?? (typeof weaponOrKey === 'string' ? weaponOrKey : weaponOrKey?.id ?? null);
  if (!candidate) return null;
  return resolveWeaponArtSource(candidate, 32).source ? candidate : null;
}

/** True when `weaponIdOrName` resolves to a shipped NB3 weapon sticker. */
export function hasWeaponArtwork(weaponIdOrName: string | null | undefined): weaponIdOrName is string {
  return Boolean(weaponIdOrName && resolveWeaponArtId(weaponIdOrName) !== null);
}

/** Resolves the single-tap Disney-12 flourish archetype for a weapon ID, name, or object. */
export function getWeaponTapStyle(weaponOrKey: Weapon | string | null | undefined): WeaponTapStyle {
  if (!weaponOrKey) return 'arcane';
  if (typeof weaponOrKey === 'string') return TAP_STYLE_BY_KEY.get(weaponOrKey) ?? 'arcane';
  return TAP_STYLE_BY_KEY.get(weaponOrKey.id) ?? TAP_STYLE_BY_KEY.get(weaponOrKey.name) ?? 'arcane';
}
