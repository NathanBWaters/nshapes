/**
 * Canonical 1-to-1 art resolver for every Summit Peak item (`weapon`, `relic`, `craft`, `dare`, `union`).
 *
 * Pure TypeScript (zero React Native imports) so UI components, Node validators (`scripts/validate-summit-peak.ts`),
 * and Jest tests all share the exact same mapping and enforce zero art reuse across all 215 items.
 */
import type { IconName } from '@/components/Icon';

export type LabArtKind = 'weapon' | 'relic' | 'craft' | 'dare' | 'union';

export type LabArtRef =
  | { kind: 'weapon'; id: string }
  | { kind: 'item'; id: string }
  | { kind: 'passive'; id: string }
  | { kind: 'icon'; name: IconName };

/** Active weapons whose dedicated HD sticker lives under a legacy slug in the dual-tier weapon registry. */
export const LAB_WEAPON_ART_MAP: Readonly<Record<string, string>> = {
  'link-stone': 'connector',
  'sniper-lens': 'long-shot',
  'overvolt-coil': 'amplifier-coil',
};

/** Relics, crafts, dares, and iconic unions with bespoke stickers in `assets/papercraft/items/`. */
export const LAB_ITEM_ART_IDS: ReadonlySet<string> = new Set([
  'aegis-nova',
  'amber-hammer',
  'ascending-ladder',
  'blood-pact',
  'bolt-surge',
  'bombed_chest',
  'bouncer-pin',
  'candy-cannon',
  'chameleon-crown',
  'clean-floor',
  'copper-coil',
  'craft-bolt-8',
  'craft-glass-6',
  'craft-gold-card',
  'craft-powder-3',
  'craft-remove-5',
  'craft-repaint-8',
  'craft-steel-2',
  'crit-echo',
  'crit-shrapnel',
  'cursed-hook',
  'double-dip-sap',
  'dread-banner',
  'duplicator-mirror',
  'echo-mint',
  'executioners-crown',
  'five-star-genius',
  'gilded-ember',
  'glass_vow',
  'guillotine_crown',
  'hot-spot',
  'kinetic-coil',
  'kintsugi-gold',
  'laser-mint',
  'lightning-rod',
  'lucky-bunny',
  'mark-dominion',
  'mark-spread',
  'marked-column',
  'midas-debt',
  'mirror-echo',
  'omega-anvil',
  'overheal-cannon',
  'piggy-bank',
  'piggy-nest',
  'pinball-bombs',
  'powder-purse',
  'pressure-cooker',
  'prism-shard',
  'prism-veil',
  'pure-optics-rig',
  'pyro-mint',
  'rainbow-mint',
  'ricochet-prism',
  'shape-carousel',
  'shield-mint',
  'shrapnel-loom',
  'silver-bullet',
  'smelt-hammer',
  'smelters-echo',
  'static-mint',
  'sticky-shrapnel',
  'tar-detonator',
  'tardigrade-shell',
  'tight_box_vow',
  'twin-mint',
  'union-accordion-grid',
  'union-arc-pinball',
  'union-avalanche-peak',
  'union-bounty-corral',
  'union-bulwark-anvil',
  'union-chain-crater',
  'union-confetti-keg',
  'union-crushed-bulwark',
  'union-deadeye-scope',
  'union-dragon-forge',
  'union-frostbite-shiv',
  'union-gilded-canvas',
  'union-gilded-dragon',
  'union-ironwood-grove',
  'union-mirage-chorus',
  'union-mural-master',
  'union-nova-cannon',
  'union-painted-pinata',
  'union-pinball-tether',
  'union-scorched-alley',
  'union-solar-refinery',
  'union-sonic-boom',
  'union-storm-beam',
  'union-storm-magnet',
  'union-streamer-pinata',
  'union-twin-joker',
  'union-twin-kaleidoscope',
  'union-voltaic-tether',
  'union-woven-grid',
  'union-zenith-prism',
  'unique-purist',
  'volatile-tethers',
]);

/** Non-weapon items backed by retired (unused-by-weapons) HD stickers in the dual-tier weapon registry. */
export const LAB_NON_WEAPON_WEAPON_ART: Readonly<Record<string, string>> = {
  'bingo-card': 'bingo-card',
  'bounty-mint': 'bounty-poster',
  'chain-reaction': 'chain-reaction',
  'clarity-lens': 'clarity-lens',
  clockwork_snare: 'time-drop',
  'craft-echo-well': 'echo-chamber',
  'craft-gold-4': 'fortunes-favor',
  'craft-links-2': 'revenge-linker',
  'craft-prism-3': 'catalyst-prism',
  'craft-time-3': 'chrono-shard',
  'craft-wild-2': 'giant-card',
  'cramped-dynamite': 'long-fuse',
  'devils-bargain': 'devils-bargain',
  'gilded-deck': 'collectors-album',
  'gilded-tethers': 'neural-network',
  'glass-lance': 'glass-sword',
  'harvest-scythe': 'soul-harvest',
  'heart-siphon': 'life-link',
  'inferno-core': 'cascade-core',
  'jackpot-crown': 'keystone-crown',
  'link-mender': 'mending-charm',
  'medic-pouch': 'life-vessel',
  'miracle-fertilizer': 'growth-seed',
  'optic-focus': 'seeker-lens',
  'prism-chrysalis': 'crystal-orb',
  'rainbow-focus': 'rainbow-charm',
  'razor-links': 'chain-gang',
  'slim-deck-blade': 'rust',
  'unique-snowball': 'polar-opposites',
  'web-conductor': 'web-weaver',
};

/** Non-signature items backed by dedicated unused stickers in `NB3_PASSIVE_ICONS`. */
export const LAB_NON_WEAPON_PASSIVE_ART: Readonly<Record<string, string>> = {
  'arc-conductor': 'jellyfish_voltaic_conduit',
  'bone-dice': 'monkey_trickster_hoard',
  'chroma-supernova': 'frog_harmonic_crescendo',
  'color-waltz': 'frog_spectrum_cascade',
  'count-cadence': 'hare_symphonic_crescendo',
  'craft-mark-6': 'raccoon_master_forger',
  'glass-furnace': 'drake_white_hot_furnace',
  'phoenix-feather': 'drake_ash_phoenix',
  'storm-capacitor': 'jellyfish_eye_of_supercell',
  'tempo-engine': 'fox_afterburner',
  'trait-sculptor': 'fox_phantom_heist',
};

/** Items whose catalog `icon` collided or mismatched, redirected to a unique `ICON_REGISTRY` sticker. */
export const LAB_ICON_ART_OVERRIDE: Readonly<Record<string, IconName>> = {
  'craft-mirror-3': 'delapouite/card-exchange',
  'heavy-purse': 'lorc/swap-bag',
  'immortal-bloom': 'lorc/rose',
  'master-anvil': 'lorc/gear-hammer',
};

/** Resolves the unique visual sticker for any Summit Peak weapon, relic, craft, dare, or union. */
export const resolveLabItemArt = (
  kind: LabArtKind,
  id: string,
  fallbackIcon: IconName,
  signatureArtId?: string
): LabArtRef => {
  if (kind === 'weapon') {
    return { kind: 'weapon', id: LAB_WEAPON_ART_MAP[id] ?? id };
  }
  if (kind === 'union') {
    if (LAB_ITEM_ART_IDS.has(id)) return { kind: 'item', id };
    if (id.startsWith('union-self-')) {
      const baseWeaponId = id.slice('union-self-'.length);
      return { kind: 'weapon', id: LAB_WEAPON_ART_MAP[baseWeaponId] ?? baseWeaponId };
    }
    return { kind: 'icon', name: fallbackIcon };
  }
  if (LAB_ITEM_ART_IDS.has(id)) return { kind: 'item', id };
  const weaponArt = LAB_NON_WEAPON_WEAPON_ART[id];
  if (weaponArt) return { kind: 'weapon', id: weaponArt };
  const passiveArt = LAB_NON_WEAPON_PASSIVE_ART[id];
  if (passiveArt) return { kind: 'passive', id: passiveArt };
  if (signatureArtId) return { kind: 'passive', id: signatureArtId };
  return { kind: 'icon', name: LAB_ICON_ART_OVERRIDE[id] ?? fallbackIcon };
};
