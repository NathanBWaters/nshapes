import React, { memo } from 'react';
import { Image, PixelRatio, Platform, StyleSheet, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { COLORS } from '@/utils/colors';
import { Nb3Image } from './Nb3Image';
import { preloadNb3Source } from './nb3Preload';

type Img = ImageSourcePropType;
export type WeaponArtTier = 'sm' | 'hd';

export const WEAPON_ART_SM_MAX_PX = 160;
export const WEAPON_ART_HD_MAX_PX = 480;
export const WEAPON_ART_HD_MIN_PX = 400;

export const NB3_WEAPON_ICONS: Readonly<Record<string, ImageSourcePropType>> = {
  'amplifier-coil': require('../../../assets/papercraft/weapons/amplifier-coil.webp') as Img,
  'bingo-card': require('../../../assets/papercraft/weapons/bingo-card.webp') as Img,
  'blast-powder': require('../../../assets/papercraft/weapons/blast-powder.webp') as Img,
  'board-pendulum': require('../../../assets/papercraft/weapons/board-pendulum.webp') as Img,
  'bounty-poster': require('../../../assets/papercraft/weapons/bounty-poster.webp') as Img,
  'bowling-ball': require('../../../assets/papercraft/weapons/bowling-ball.webp') as Img,
  'card-lasso': require('../../../assets/papercraft/weapons/card-lasso.webp') as Img,
  'cascade-core': require('../../../assets/papercraft/weapons/cascade-core.webp') as Img,
  'catalyst-prism': require('../../../assets/papercraft/weapons/catalyst-prism.webp') as Img,
  'chain-gang': require('../../../assets/papercraft/weapons/chain-gang.webp') as Img,
  'chain-reaction': require('../../../assets/papercraft/weapons/chain-reaction.webp') as Img,
  'chaos-shard': require('../../../assets/papercraft/weapons/chaos-shard.webp') as Img,
  'chrono-shard': require('../../../assets/papercraft/weapons/chrono-shard.webp') as Img,
  'clarity-lens': require('../../../assets/papercraft/weapons/clarity-lens.webp') as Img,
  'collectors-album': require('../../../assets/papercraft/weapons/collectors-album.webp') as Img,
  connector: require('../../../assets/papercraft/weapons/connector.webp') as Img,
  'crystal-orb': require('../../../assets/papercraft/weapons/crystal-orb.webp') as Img,
  'cursed-idol': require('../../../assets/papercraft/weapons/cursed-idol.webp') as Img,
  decoy: require('../../../assets/papercraft/weapons/decoy.webp') as Img,
  'devils-bargain': require('../../../assets/papercraft/weapons/devils-bargain.webp') as Img,
  'echo-chamber': require('../../../assets/papercraft/weapons/echo-chamber.webp') as Img,
  'echo-stone': require('../../../assets/papercraft/weapons/echo-stone.webp') as Img,
  'encore-mask': require('../../../assets/papercraft/weapons/encore-mask.webp') as Img,
  'falling-tiles': require('../../../assets/papercraft/weapons/falling-tiles.webp') as Img,
  'field-stone': require('../../../assets/papercraft/weapons/field-stone.webp') as Img,
  'flint-spark': require('../../../assets/papercraft/weapons/flint-spark.webp') as Img,
  'fog-lantern': require('../../../assets/papercraft/weapons/fog-lantern.webp') as Img,
  'fortunes-blessing': require('../../../assets/papercraft/weapons/fortunes-blessing.webp') as Img,
  'fortunes-favor': require('../../../assets/papercraft/weapons/fortunes-favor.webp') as Img,
  'giant-card': require('../../../assets/papercraft/weapons/giant-card.webp') as Img,
  'glass-sword': require('../../../assets/papercraft/weapons/glass-sword.webp') as Img,
  'golden-goose': require('../../../assets/papercraft/weapons/golden-goose.webp') as Img,
  'greedy-chest': require('../../../assets/papercraft/weapons/greedy-chest.webp') as Img,
  'growth-seed': require('../../../assets/papercraft/weapons/growth-seed.webp') as Img,
  'hot-potato': require('../../../assets/papercraft/weapons/hot-potato.webp') as Img,
  'ice-block': require('../../../assets/papercraft/weapons/ice-block.webp') as Img,
  'keystone-crown': require('../../../assets/papercraft/weapons/keystone-crown.webp') as Img,
  'life-link': require('../../../assets/papercraft/weapons/life-link.webp') as Img,
  'life-vessel': require('../../../assets/papercraft/weapons/life-vessel.webp') as Img,
  'long-fuse': require('../../../assets/papercraft/weapons/long-fuse.webp') as Img,
  'long-shot': require('../../../assets/papercraft/weapons/long-shot.webp') as Img,
  magnet: require('../../../assets/papercraft/weapons/magnet.webp') as Img,
  'mending-charm': require('../../../assets/papercraft/weapons/mending-charm.webp') as Img,
  'mirror-shard': require('../../../assets/papercraft/weapons/mirror-shard.webp') as Img,
  'neat-freak': require('../../../assets/papercraft/weapons/neat-freak.webp') as Img,
  'neural-network': require('../../../assets/papercraft/weapons/neural-network.webp') as Img,
  'odd-one-out': require('../../../assets/papercraft/weapons/odd-one-out.webp') as Img,
  'paint-roller': require('../../../assets/papercraft/weapons/paint-roller.webp') as Img,
  pinata: require('../../../assets/papercraft/weapons/pinata.webp') as Img,
  'polar-opposites': require('../../../assets/papercraft/weapons/polar-opposites.webp') as Img,
  'prismatic-ray': require('../../../assets/papercraft/weapons/prismatic-ray.webp') as Img,
  'rainbow-charm': require('../../../assets/papercraft/weapons/rainbow-charm.webp') as Img,
  'rally-horn': require('../../../assets/papercraft/weapons/rally-horn.webp') as Img,
  'revenge-linker': require('../../../assets/papercraft/weapons/revenge-linker.webp') as Img,
  rust: require('../../../assets/papercraft/weapons/rust.webp') as Img,
  'seeker-lens': require('../../../assets/papercraft/weapons/seeker-lens.webp') as Img,
  snowball: require('../../../assets/papercraft/weapons/snowball.webp') as Img,
  'soul-harvest': require('../../../assets/papercraft/weapons/soul-harvest.webp') as Img,
  'tar-pit': require('../../../assets/papercraft/weapons/tar-pit.webp') as Img,
  'temporal-rift': require('../../../assets/papercraft/weapons/temporal-rift.webp') as Img,
  'thorn-bush': require('../../../assets/papercraft/weapons/thorn-bush.webp') as Img,
  tightrope: require('../../../assets/papercraft/weapons/tightrope.webp') as Img,
  'time-drop': require('../../../assets/papercraft/weapons/time-drop.webp') as Img,
  'trash-compactor': require('../../../assets/papercraft/weapons/trash-compactor.webp') as Img,
  'twin-seed': require('../../../assets/papercraft/weapons/twin-seed.webp') as Img,
  understudy: require('../../../assets/papercraft/weapons/understudy.webp') as Img,
  'war-drum': require('../../../assets/papercraft/weapons/war-drum.webp') as Img,
  'web-weaver': require('../../../assets/papercraft/weapons/web-weaver.webp') as Img,
  'wild-card': require('../../../assets/papercraft/weapons/wild-card.webp') as Img,
};

export const NB3_WEAPON_ICONS_HD: Readonly<Record<string, ImageSourcePropType>> = {
  'amplifier-coil': require('../../../assets/papercraft/weapons-hd/amplifier-coil.webp') as Img,
  'bingo-card': require('../../../assets/papercraft/weapons-hd/bingo-card.webp') as Img,
  'blast-powder': require('../../../assets/papercraft/weapons-hd/blast-powder.webp') as Img,
  'board-pendulum': require('../../../assets/papercraft/weapons-hd/board-pendulum.webp') as Img,
  'bounty-poster': require('../../../assets/papercraft/weapons-hd/bounty-poster.webp') as Img,
  'bowling-ball': require('../../../assets/papercraft/weapons-hd/bowling-ball.webp') as Img,
  'card-lasso': require('../../../assets/papercraft/weapons-hd/card-lasso.webp') as Img,
  'cascade-core': require('../../../assets/papercraft/weapons-hd/cascade-core.webp') as Img,
  'catalyst-prism': require('../../../assets/papercraft/weapons-hd/catalyst-prism.webp') as Img,
  'chain-gang': require('../../../assets/papercraft/weapons-hd/chain-gang.webp') as Img,
  'chain-reaction': require('../../../assets/papercraft/weapons-hd/chain-reaction.webp') as Img,
  'chaos-shard': require('../../../assets/papercraft/weapons-hd/chaos-shard.webp') as Img,
  'chrono-shard': require('../../../assets/papercraft/weapons-hd/chrono-shard.webp') as Img,
  'clarity-lens': require('../../../assets/papercraft/weapons-hd/clarity-lens.webp') as Img,
  'collectors-album': require('../../../assets/papercraft/weapons-hd/collectors-album.webp') as Img,
  connector: require('../../../assets/papercraft/weapons-hd/connector.webp') as Img,
  'crystal-orb': require('../../../assets/papercraft/weapons-hd/crystal-orb.webp') as Img,
  'cursed-idol': require('../../../assets/papercraft/weapons-hd/cursed-idol.webp') as Img,
  decoy: require('../../../assets/papercraft/weapons-hd/decoy.webp') as Img,
  'devils-bargain': require('../../../assets/papercraft/weapons-hd/devils-bargain.webp') as Img,
  'echo-chamber': require('../../../assets/papercraft/weapons-hd/echo-chamber.webp') as Img,
  'echo-stone': require('../../../assets/papercraft/weapons-hd/echo-stone.webp') as Img,
  'encore-mask': require('../../../assets/papercraft/weapons-hd/encore-mask.webp') as Img,
  'falling-tiles': require('../../../assets/papercraft/weapons-hd/falling-tiles.webp') as Img,
  'field-stone': require('../../../assets/papercraft/weapons-hd/field-stone.webp') as Img,
  'flint-spark': require('../../../assets/papercraft/weapons-hd/flint-spark.webp') as Img,
  'fog-lantern': require('../../../assets/papercraft/weapons-hd/fog-lantern.webp') as Img,
  'fortunes-blessing': require('../../../assets/papercraft/weapons-hd/fortunes-blessing.webp') as Img,
  'fortunes-favor': require('../../../assets/papercraft/weapons-hd/fortunes-favor.webp') as Img,
  'giant-card': require('../../../assets/papercraft/weapons-hd/giant-card.webp') as Img,
  'glass-sword': require('../../../assets/papercraft/weapons-hd/glass-sword.webp') as Img,
  'golden-goose': require('../../../assets/papercraft/weapons-hd/golden-goose.webp') as Img,
  'greedy-chest': require('../../../assets/papercraft/weapons-hd/greedy-chest.webp') as Img,
  'growth-seed': require('../../../assets/papercraft/weapons-hd/growth-seed.webp') as Img,
  'hot-potato': require('../../../assets/papercraft/weapons-hd/hot-potato.webp') as Img,
  'ice-block': require('../../../assets/papercraft/weapons-hd/ice-block.webp') as Img,
  'keystone-crown': require('../../../assets/papercraft/weapons-hd/keystone-crown.webp') as Img,
  'life-link': require('../../../assets/papercraft/weapons-hd/life-link.webp') as Img,
  'life-vessel': require('../../../assets/papercraft/weapons-hd/life-vessel.webp') as Img,
  'long-fuse': require('../../../assets/papercraft/weapons-hd/long-fuse.webp') as Img,
  'long-shot': require('../../../assets/papercraft/weapons-hd/long-shot.webp') as Img,
  magnet: require('../../../assets/papercraft/weapons-hd/magnet.webp') as Img,
  'mending-charm': require('../../../assets/papercraft/weapons-hd/mending-charm.webp') as Img,
  'mirror-shard': require('../../../assets/papercraft/weapons-hd/mirror-shard.webp') as Img,
  'neat-freak': require('../../../assets/papercraft/weapons-hd/neat-freak.webp') as Img,
  'neural-network': require('../../../assets/papercraft/weapons-hd/neural-network.webp') as Img,
  'odd-one-out': require('../../../assets/papercraft/weapons-hd/odd-one-out.webp') as Img,
  'paint-roller': require('../../../assets/papercraft/weapons-hd/paint-roller.webp') as Img,
  pinata: require('../../../assets/papercraft/weapons-hd/pinata.webp') as Img,
  'polar-opposites': require('../../../assets/papercraft/weapons-hd/polar-opposites.webp') as Img,
  'prismatic-ray': require('../../../assets/papercraft/weapons-hd/prismatic-ray.webp') as Img,
  'rainbow-charm': require('../../../assets/papercraft/weapons-hd/rainbow-charm.webp') as Img,
  'rally-horn': require('../../../assets/papercraft/weapons-hd/rally-horn.webp') as Img,
  'revenge-linker': require('../../../assets/papercraft/weapons-hd/revenge-linker.webp') as Img,
  rust: require('../../../assets/papercraft/weapons-hd/rust.webp') as Img,
  'seeker-lens': require('../../../assets/papercraft/weapons-hd/seeker-lens.webp') as Img,
  snowball: require('../../../assets/papercraft/weapons-hd/snowball.webp') as Img,
  'soul-harvest': require('../../../assets/papercraft/weapons-hd/soul-harvest.webp') as Img,
  'tar-pit': require('../../../assets/papercraft/weapons-hd/tar-pit.webp') as Img,
  'temporal-rift': require('../../../assets/papercraft/weapons-hd/temporal-rift.webp') as Img,
  'thorn-bush': require('../../../assets/papercraft/weapons-hd/thorn-bush.webp') as Img,
  tightrope: require('../../../assets/papercraft/weapons-hd/tightrope.webp') as Img,
  'time-drop': require('../../../assets/papercraft/weapons-hd/time-drop.webp') as Img,
  'trash-compactor': require('../../../assets/papercraft/weapons-hd/trash-compactor.webp') as Img,
  'twin-seed': require('../../../assets/papercraft/weapons-hd/twin-seed.webp') as Img,
  understudy: require('../../../assets/papercraft/weapons-hd/understudy.webp') as Img,
  'war-drum': require('../../../assets/papercraft/weapons-hd/war-drum.webp') as Img,
  'web-weaver': require('../../../assets/papercraft/weapons-hd/web-weaver.webp') as Img,
  'wild-card': require('../../../assets/papercraft/weapons-hd/wild-card.webp') as Img,
};

export const NB3_PASSIVE_ICONS: Readonly<Record<string, ImageSourcePropType>> = {
  axolotl_abyssal_undertow: require('../../../assets/papercraft/passives/axolotl_abyssal_undertow.webp') as Img,
  axolotl_coral_network: require('../../../assets/papercraft/passives/axolotl_coral_network.webp') as Img,
  axolotl_prophetic_tide: require('../../../assets/papercraft/passives/axolotl_prophetic_tide.webp') as Img,
  cairn_avalanche_quarry: require('../../../assets/papercraft/passives/cairn_avalanche_quarry.webp') as Img,
  cairn_bedrock_foundation: require('../../../assets/papercraft/passives/cairn_bedrock_foundation.webp') as Img,
  cairn_tectonic_heirloom: require('../../../assets/papercraft/passives/cairn_tectonic_heirloom.webp') as Img,
  corgi_golden_retriever: require('../../../assets/papercraft/passives/corgi_golden_retriever.webp') as Img,
  corgi_royal_kennel: require('../../../assets/papercraft/passives/corgi_royal_kennel.webp') as Img,
  corgi_zoomies_overdrive: require('../../../assets/papercraft/passives/corgi_zoomies_overdrive.webp') as Img,
  drake_ash_phoenix: require('../../../assets/papercraft/passives/drake_ash_phoenix.webp') as Img,
  drake_solar_flare: require('../../../assets/papercraft/passives/drake_solar_flare.webp') as Img,
  drake_white_hot_furnace: require('../../../assets/papercraft/passives/drake_white_hot_furnace.webp') as Img,
  fox_afterburner: require('../../../assets/papercraft/passives/fox_afterburner.webp') as Img,
  fox_phantom_heist: require('../../../assets/papercraft/passives/fox_phantom_heist.webp') as Img,
  fox_wildfire_sly: require('../../../assets/papercraft/passives/fox_wildfire_sly.webp') as Img,
  frog_four_trait_virtuoso: require('../../../assets/papercraft/passives/frog_four_trait_virtuoso.webp') as Img,
  frog_harmonic_crescendo: require('../../../assets/papercraft/passives/frog_harmonic_crescendo.webp') as Img,
  frog_spectrum_cascade: require('../../../assets/papercraft/passives/frog_spectrum_cascade.webp') as Img,
  hare_double_time_echo: require('../../../assets/papercraft/passives/hare_double_time_echo.webp') as Img,
  hare_fermata_overture: require('../../../assets/papercraft/passives/hare_fermata_overture.webp') as Img,
  hare_symphonic_crescendo: require('../../../assets/papercraft/passives/hare_symphonic_crescendo.webp') as Img,
  jellyfish_eye_of_supercell: require('../../../assets/papercraft/passives/jellyfish_eye_of_supercell.webp') as Img,
  jellyfish_tempest_conductor: require('../../../assets/papercraft/passives/jellyfish_tempest_conductor.webp') as Img,
  jellyfish_voltaic_conduit: require('../../../assets/papercraft/passives/jellyfish_voltaic_conduit.webp') as Img,
  monkey_bounty_king: require('../../../assets/papercraft/passives/monkey_bounty_king.webp') as Img,
  monkey_golden_finale: require('../../../assets/papercraft/passives/monkey_golden_finale.webp') as Img,
  monkey_trickster_hoard: require('../../../assets/papercraft/passives/monkey_trickster_hoard.webp') as Img,
  octopus_grand_prestige: require('../../../assets/papercraft/passives/octopus_grand_prestige.webp') as Img,
  octopus_ink_mirror: require('../../../assets/papercraft/passives/octopus_ink_mirror.webp') as Img,
  octopus_kraken_choreography: require('../../../assets/papercraft/passives/octopus_kraken_choreography.webp') as Img,
  panda_iron_karma: require('../../../assets/papercraft/passives/panda_iron_karma.webp') as Img,
  panda_seismic_weight: require('../../../assets/papercraft/passives/panda_seismic_weight.webp') as Img,
  panda_zen_counterweight: require('../../../assets/papercraft/passives/panda_zen_counterweight.webp') as Img,
  penguin_aurora_refraction: require('../../../assets/papercraft/passives/penguin_aurora_refraction.webp') as Img,
  penguin_glacial_epoch: require('../../../assets/papercraft/passives/penguin_glacial_epoch.webp') as Img,
  penguin_permafrost_canvas: require('../../../assets/papercraft/passives/penguin_permafrost_canvas.webp') as Img,
  raccoon_black_market_syndicate: require('../../../assets/papercraft/passives/raccoon_black_market_syndicate.webp') as Img,
  raccoon_compound_interest: require('../../../assets/papercraft/passives/raccoon_compound_interest.webp') as Img,
  raccoon_master_forger: require('../../../assets/papercraft/passives/raccoon_master_forger.webp') as Img,
  tabby_cataclysm_purr: require('../../../assets/papercraft/passives/tabby_cataclysm_purr.webp') as Img,
  tabby_demolition_fervor: require('../../../assets/papercraft/passives/tabby_demolition_fervor.webp') as Img,
  tabby_scar_ledger: require('../../../assets/papercraft/passives/tabby_scar_ledger.webp') as Img,
  viper_hydra_shedding: require('../../../assets/papercraft/passives/viper_hydra_shedding.webp') as Img,
  viper_neurotoxin_fangs: require('../../../assets/papercraft/passives/viper_neurotoxin_fangs.webp') as Img,
  viper_serpent_parry: require('../../../assets/papercraft/passives/viper_serpent_parry.webp') as Img,
  big_scoop: require('../../../assets/papercraft/passives/big_scoop.webp') as Img,
  chromatic_ladder: require('../../../assets/papercraft/passives/chromatic_ladder.webp') as Img,
  coiled_ambush: require('../../../assets/papercraft/passives/coiled_ambush.webp') as Img,
  combo: require('../../../assets/papercraft/passives/combo.webp') as Img,
  counterfeit_stamp: require('../../../assets/papercraft/passives/counterfeit_stamp.webp') as Img,
  crucible_blaze: require('../../../assets/papercraft/passives/crucible_blaze.webp') as Img,
  deep_freeze: require('../../../assets/papercraft/passives/deep_freeze.webp') as Img,
  fetch: require('../../../assets/papercraft/passives/fetch.webp') as Img,
  four_four_pocket: require('../../../assets/papercraft/passives/four_four_pocket.webp') as Img,
  grudge: require('../../../assets/papercraft/passives/grudge.webp') as Img,
  hot_streak: require('../../../assets/papercraft/passives/hot_streak.webp') as Img,
  last_stand: require('../../../assets/papercraft/passives/grudge.webp') as Img,
  living_monument: require('../../../assets/papercraft/passives/living_monument.webp') as Img,
  nine_lives: require('../../../assets/papercraft/passives/nine_lives.webp') as Img,
  patience: require('../../../assets/papercraft/passives/patience.webp') as Img,
  scrappy: require('../../../assets/papercraft/passives/scrappy.webp') as Img,
  thick_hide: require('../../../assets/papercraft/passives/thick_hide.webp') as Img,
  third_card_crown: require('../../../assets/papercraft/passives/third_card_crown.webp') as Img,
  three_shell_finale: require('../../../assets/papercraft/passives/three_shell_finale.webp') as Img,
  tidal_counter: require('../../../assets/papercraft/passives/tidal_counter.webp') as Img,
  voltaic_storm: require('../../../assets/papercraft/passives/voltaic_storm.webp') as Img,
  zoomies: require('../../../assets/papercraft/passives/zoomies.webp') as Img,
};

export const NB3_UNLOCK_ICONS = {
  mystery: require('../../../assets/papercraft/icons/unlock-mystery-parcel.webp') as Img,
  workshop: require('../../../assets/papercraft/icons/unlock-workshop.webp') as Img,
  coins: require('../../../assets/papercraft/map-icon-coins.webp') as Img,
  bounties: require('../../../assets/papercraft/icons/unlock-bounties.webp') as Img,
  weapon_slot: require('../../../assets/papercraft/icons/unlock-weapon-belt.webp') as Img,
  path: require('../../../assets/papercraft/icons/unlock-secret-path.webp') as Img,
} as const satisfies Record<string, Img>;

export type Nb3UnlockIconKey = keyof typeof NB3_UNLOCK_ICONS;

const HAS_RN_IMAGE = typeof Image === 'function' || (typeof Image === 'object' && Image !== null);
const ICON_BOX_CACHE = new Map<number, ImageStyle>();

function getBoxStyle(size: number): ImageStyle {
  let cached = ICON_BOX_CACHE.get(size);
  if (!cached) {
    cached = { width: size, height: size, flexShrink: 0 };
    if (ICON_BOX_CACHE.size < 64) ICON_BOX_CACHE.set(size, cached);
  }
  return cached;
}

export function getDisplayPixelRatio(): number {
  let dpr = 1;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0) {
    dpr = window.devicePixelRatio;
  } else if (typeof PixelRatio?.get === 'function') {
    const n = PixelRatio.get();
    if (Number.isFinite(n) && n > 0) dpr = n;
  }
  return Math.max(1, Math.min(4, dpr));
}

export function selectWeaponArtTier(logicalSize: number, dpr = getDisplayPixelRatio(), tier: 'auto' | WeaponArtTier = 'auto'): WeaponArtTier {
  if (tier === 'sm' || tier === 'hd') return tier;
  const s = Number.isFinite(logicalSize) && logicalSize > 0 ? logicalSize : 32;
  const d = Number.isFinite(dpr) && dpr > 0 ? Math.max(1, Math.min(4, dpr)) : 1;
  return s * d > WEAPON_ART_SM_MAX_PX ? 'hd' : 'sm';
}

function resolveLogicalSize(size: number, style?: StyleProp<ImageStyle>, scale = 1): number {
  let maxSide = Number.isFinite(size) && size > 0 ? size : 32;
  const flat = style ? (StyleSheet.flatten(style) as Record<string, unknown> | undefined) : undefined;
  if (flat) {
    for (const v of [flat.width, flat.height]) if (typeof v === 'number' && Number.isFinite(v) && v > maxSide) maxSide = v;
  }
  return maxSide * (Number.isFinite(scale) && scale > 1 ? scale : 1);
}

const own = (rec: Readonly<Record<string, Img>>, key: string): Img | undefined =>
  Object.prototype.hasOwnProperty.call(rec, key) ? rec[key] : undefined;

export function resolveWeaponArtSource(
  weaponId: string, size = 32, opts?: { dpr?: number; tier?: 'auto' | WeaponArtTier; scale?: number }
): { source: Img | undefined; tier: WeaponArtTier } {
  const safeScale = opts?.scale && Number.isFinite(opts.scale) && opts.scale > 1 ? opts.scale : 1;
  const tier = selectWeaponArtTier(size * safeScale, opts?.dpr, opts?.tier);
  const hd = own(NB3_WEAPON_ICONS_HD, weaponId);
  return tier === 'hd' && hd ? { source: hd, tier: 'hd' } : { source: own(NB3_WEAPON_ICONS, weaponId), tier: 'sm' };
}

export function preloadWeaponArt(
  weaponId: string, size = 32, opts?: { dpr?: number; tier?: 'auto' | WeaponArtTier; scale?: number }
): WeaponArtTier | null {
  const { source, tier } = resolveWeaponArtSource(weaponId, size, opts);
  if (!source) return null;
  preloadNb3Source(source);
  return tier;
}

interface BaseArtIconProps {
  fallbackIcon?: IconName; size?: number; color?: string;
  style?: StyleProp<ImageStyle>; testID?: string; accessibilityLabel?: string;
}
export interface WeaponArtIconProps extends BaseArtIconProps { weaponId: string; scale?: number; tier?: 'auto' | WeaponArtTier }
export interface PassiveArtIconProps extends BaseArtIconProps { passiveId: string }

function renderArtOrIcon(
  source: Img | undefined, fallbackIcon: IconName, size: number, color: string,
  style: StyleProp<ImageStyle> | undefined, testID: string | undefined, accessibilityLabel: string | undefined, tier?: WeaponArtTier
) {
  if (source && HAS_RN_IMAGE) {
    const boxStyle = getBoxStyle(size);
    return React.createElement(Nb3Image, {
      source, resizeMode: 'contain', testID, accessibilityLabel, accessible: Boolean(accessibilityLabel),
      ...(tier ? { dataArtTier: tier, fetchPriority: tier === 'hd' ? 'high' : undefined } : {}),
      style: style ? [boxStyle, style] : boxStyle,
    });
  }
  return React.createElement(Icon, { name: fallbackIcon, size, color, noShadow: true });
}

export const WeaponArtIcon: React.FC<WeaponArtIconProps> = memo(function WeaponArtIcon({
  weaponId, fallbackIcon = 'lorc/crossed-swords', size = 32, scale = 1, tier = 'auto',
  color = COLORS.slateCharcoal, style, testID, accessibilityLabel,
}) {
  const { source, tier: resolvedTier } = resolveWeaponArtSource(weaponId, resolveLogicalSize(size, style, scale), { tier });
  return renderArtOrIcon(source, fallbackIcon, size, color, style, testID, accessibilityLabel, resolvedTier);
});

export const PassiveArtIcon: React.FC<PassiveArtIconProps> = memo(function PassiveArtIcon({
  passiveId, fallbackIcon = 'lorc/flat-star', size = 18, color = COLORS.slateCharcoal, style, testID, accessibilityLabel,
}) {
  return renderArtOrIcon(own(NB3_PASSIVE_ICONS, passiveId), fallbackIcon, size, color, style, testID, accessibilityLabel);
});
