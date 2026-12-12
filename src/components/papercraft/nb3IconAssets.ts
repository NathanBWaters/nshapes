import React, { memo } from 'react';
import {
  Image,
  PixelRatio,
  Platform,
  StyleSheet,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
} from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { COLORS } from '@/utils/colors';
import { Nb3Image } from './Nb3Image';
import { preloadNb3Source } from './nb3Preload';

export type WeaponArtTier = 'sm' | 'hd';

/**
 * Resolution-tier major-axis pixel budgets for Nano Banana 3 weapon stickers.
 *
 * - `sm` (`assets/papercraft/weapons/*.webp`, `160px` major axis, ~9 KB / ~100 KB RGBA):
 *   Serves every list, belt, chip, shop, bounty, fighter-picker, and `WeaponExplainer`
 *   surface up to `53pt` @3× / `80pt` @2× / `160pt` @1× with zero upscaling.
 * - `hd` (`assets/papercraft/weapons-hd/*.webp`, `411–480px` major axis, ~33 KB):
 *   Automatically selected whenever `effectiveLogicalSize * devicePixelRatio > 160px`
 *   (e.g., `UnlockReveal` hero weapon & evolution showcases) so large displays stay
 *   tack-sharp while list screens never pay HD download or VRAM costs.
 *
 * Enforced statically against every `<WeaponArtIcon>` callsite and on-disk WebP file
 * by `scripts/validate-assets.ts` (`npm run validate:assets`).
 */
export const WEAPON_ART_SM_MAX_PX = 160;
export const WEAPON_ART_HD_MAX_PX = 480;
export const WEAPON_ART_HD_MIN_PX = 400;

/**
 * Nano Banana 3 (`gemini-nano-banana-3`) die-cut papercraft WebP sticker icons
 * for all 60 Armory Weapons and all 66 Passives (45 late-game Scaling Passives +
 * 21 innate Fighter Passives).
 *
 * Every entry uses a static `require(...)` so Metro bundles them cleanly across
 * Web, iOS, Android, and Jest with zero external URLs or runtime network fetches.
 */
export const NB3_WEAPON_ICONS: Readonly<Record<string, ImageSourcePropType>> = {
  'amplifier-coil': require('../../../assets/papercraft/weapons/amplifier-coil.webp') as ImageSourcePropType,
  'blast-powder': require('../../../assets/papercraft/weapons/blast-powder.webp') as ImageSourcePropType,
  'bounty-poster': require('../../../assets/papercraft/weapons/bounty-poster.webp') as ImageSourcePropType,
  'cascade-core': require('../../../assets/papercraft/weapons/cascade-core.webp') as ImageSourcePropType,
  'catalyst-prism': require('../../../assets/papercraft/weapons/catalyst-prism.webp') as ImageSourcePropType,
  'chain-gang': require('../../../assets/papercraft/weapons/chain-gang.webp') as ImageSourcePropType,
  'chain-reaction': require('../../../assets/papercraft/weapons/chain-reaction.webp') as ImageSourcePropType,
  'chaos-conduit': require('../../../assets/papercraft/weapons/chaos-conduit.webp') as ImageSourcePropType,
  'chaos-shard': require('../../../assets/papercraft/weapons/chaos-shard.webp') as ImageSourcePropType,
  'chrono-shard': require('../../../assets/papercraft/weapons/chrono-shard.webp') as ImageSourcePropType,
  'clarity-lens': require('../../../assets/papercraft/weapons/clarity-lens.webp') as ImageSourcePropType,
  'collectors-album': require('../../../assets/papercraft/weapons/collectors-album.webp') as ImageSourcePropType,
  connector: require('../../../assets/papercraft/weapons/connector.webp') as ImageSourcePropType,
  'crystal-orb': require('../../../assets/papercraft/weapons/crystal-orb.webp') as ImageSourcePropType,
  'cursed-idol': require('../../../assets/papercraft/weapons/cursed-idol.webp') as ImageSourcePropType,
  decoy: require('../../../assets/papercraft/weapons/decoy.webp') as ImageSourcePropType,
  'devils-bargain': require('../../../assets/papercraft/weapons/devils-bargain.webp') as ImageSourcePropType,
  'echo-chamber': require('../../../assets/papercraft/weapons/echo-chamber.webp') as ImageSourcePropType,
  'echo-stone': require('../../../assets/papercraft/weapons/echo-stone.webp') as ImageSourcePropType,
  'encore-mask': require('../../../assets/papercraft/weapons/encore-mask.webp') as ImageSourcePropType,
  'field-stone': require('../../../assets/papercraft/weapons/field-stone.webp') as ImageSourcePropType,
  'flint-spark': require('../../../assets/papercraft/weapons/flint-spark.webp') as ImageSourcePropType,
  'fog-lantern': require('../../../assets/papercraft/weapons/fog-lantern.webp') as ImageSourcePropType,
  'fortune-token': require('../../../assets/papercraft/weapons/fortune-token.webp') as ImageSourcePropType,
  'fortunes-blessing': require('../../../assets/papercraft/weapons/fortunes-blessing.webp') as ImageSourcePropType,
  'fortunes-favor': require('../../../assets/papercraft/weapons/fortunes-favor.webp') as ImageSourcePropType,
  'glass-sword': require('../../../assets/papercraft/weapons/glass-sword.webp') as ImageSourcePropType,
  'grace-conduit': require('../../../assets/papercraft/weapons/grace-conduit.webp') as ImageSourcePropType,
  'greedy-chest': require('../../../assets/papercraft/weapons/greedy-chest.webp') as ImageSourcePropType,
  'growth-seed': require('../../../assets/papercraft/weapons/growth-seed.webp') as ImageSourcePropType,
  'hot-potato': require('../../../assets/papercraft/weapons/hot-potato.webp') as ImageSourcePropType,
  'ice-block': require('../../../assets/papercraft/weapons/ice-block.webp') as ImageSourcePropType,
  'life-link': require('../../../assets/papercraft/weapons/life-link.webp') as ImageSourcePropType,
  'life-vessel': require('../../../assets/papercraft/weapons/life-vessel.webp') as ImageSourcePropType,
  'long-fuse': require('../../../assets/papercraft/weapons/long-fuse.webp') as ImageSourcePropType,
  magnet: require('../../../assets/papercraft/weapons/magnet.webp') as ImageSourcePropType,
  'mending-charm': require('../../../assets/papercraft/weapons/mending-charm.webp') as ImageSourcePropType,
  'mirror-shard': require('../../../assets/papercraft/weapons/mirror-shard.webp') as ImageSourcePropType,
  'neural-network': require('../../../assets/papercraft/weapons/neural-network.webp') as ImageSourcePropType,
  'odd-one-out': require('../../../assets/papercraft/weapons/odd-one-out.webp') as ImageSourcePropType,
  pinata: require('../../../assets/papercraft/weapons/pinata.webp') as ImageSourcePropType,
  'prismatic-ray': require('../../../assets/papercraft/weapons/prismatic-ray.webp') as ImageSourcePropType,
  'rainbow-charm': require('../../../assets/papercraft/weapons/rainbow-charm.webp') as ImageSourcePropType,
  'rally-horn': require('../../../assets/papercraft/weapons/rally-horn.webp') as ImageSourcePropType,
  'revenge-linker': require('../../../assets/papercraft/weapons/revenge-linker.webp') as ImageSourcePropType,
  rust: require('../../../assets/papercraft/weapons/rust.webp') as ImageSourcePropType,
  'second-chance': require('../../../assets/papercraft/weapons/second-chance.webp') as ImageSourcePropType,
  'seeker-lens': require('../../../assets/papercraft/weapons/seeker-lens.webp') as ImageSourcePropType,
  snowball: require('../../../assets/papercraft/weapons/snowball.webp') as ImageSourcePropType,
  'soul-harvest': require('../../../assets/papercraft/weapons/soul-harvest.webp') as ImageSourcePropType,
  'tar-pit': require('../../../assets/papercraft/weapons/tar-pit.webp') as ImageSourcePropType,
  'temporal-rift': require('../../../assets/papercraft/weapons/temporal-rift.webp') as ImageSourcePropType,
  'thorn-bush': require('../../../assets/papercraft/weapons/thorn-bush.webp') as ImageSourcePropType,
  tightrope: require('../../../assets/papercraft/weapons/tightrope.webp') as ImageSourcePropType,
  'time-drop': require('../../../assets/papercraft/weapons/time-drop.webp') as ImageSourcePropType,
  'twin-seed': require('../../../assets/papercraft/weapons/twin-seed.webp') as ImageSourcePropType,
  understudy: require('../../../assets/papercraft/weapons/understudy.webp') as ImageSourcePropType,
  'war-drum': require('../../../assets/papercraft/weapons/war-drum.webp') as ImageSourcePropType,
  'web-weaver': require('../../../assets/papercraft/weapons/web-weaver.webp') as ImageSourcePropType,
  'wild-card': require('../../../assets/papercraft/weapons/wild-card.webp') as ImageSourcePropType,
};

/**
 * High-resolution hero-tier (`411–480px` major axis) Nano Banana 3 weapon stickers.
 * Never eagerly preloaded at startup; fetched/decoded on demand only when `<WeaponArtIcon>`
 * (or `preloadWeaponArt`) requires `> WEAPON_ART_SM_MAX_PX` physical pixels.
 */
export const NB3_WEAPON_ICONS_HD: Readonly<Record<string, ImageSourcePropType>> = {
  'amplifier-coil': require('../../../assets/papercraft/weapons-hd/amplifier-coil.webp') as ImageSourcePropType,
  'blast-powder': require('../../../assets/papercraft/weapons-hd/blast-powder.webp') as ImageSourcePropType,
  'bounty-poster': require('../../../assets/papercraft/weapons-hd/bounty-poster.webp') as ImageSourcePropType,
  'cascade-core': require('../../../assets/papercraft/weapons-hd/cascade-core.webp') as ImageSourcePropType,
  'catalyst-prism': require('../../../assets/papercraft/weapons-hd/catalyst-prism.webp') as ImageSourcePropType,
  'chain-gang': require('../../../assets/papercraft/weapons-hd/chain-gang.webp') as ImageSourcePropType,
  'chain-reaction': require('../../../assets/papercraft/weapons-hd/chain-reaction.webp') as ImageSourcePropType,
  'chaos-conduit': require('../../../assets/papercraft/weapons-hd/chaos-conduit.webp') as ImageSourcePropType,
  'chaos-shard': require('../../../assets/papercraft/weapons-hd/chaos-shard.webp') as ImageSourcePropType,
  'chrono-shard': require('../../../assets/papercraft/weapons-hd/chrono-shard.webp') as ImageSourcePropType,
  'clarity-lens': require('../../../assets/papercraft/weapons-hd/clarity-lens.webp') as ImageSourcePropType,
  'collectors-album': require('../../../assets/papercraft/weapons-hd/collectors-album.webp') as ImageSourcePropType,
  connector: require('../../../assets/papercraft/weapons-hd/connector.webp') as ImageSourcePropType,
  'crystal-orb': require('../../../assets/papercraft/weapons-hd/crystal-orb.webp') as ImageSourcePropType,
  'cursed-idol': require('../../../assets/papercraft/weapons-hd/cursed-idol.webp') as ImageSourcePropType,
  decoy: require('../../../assets/papercraft/weapons-hd/decoy.webp') as ImageSourcePropType,
  'devils-bargain': require('../../../assets/papercraft/weapons-hd/devils-bargain.webp') as ImageSourcePropType,
  'echo-chamber': require('../../../assets/papercraft/weapons-hd/echo-chamber.webp') as ImageSourcePropType,
  'echo-stone': require('../../../assets/papercraft/weapons-hd/echo-stone.webp') as ImageSourcePropType,
  'encore-mask': require('../../../assets/papercraft/weapons-hd/encore-mask.webp') as ImageSourcePropType,
  'field-stone': require('../../../assets/papercraft/weapons-hd/field-stone.webp') as ImageSourcePropType,
  'flint-spark': require('../../../assets/papercraft/weapons-hd/flint-spark.webp') as ImageSourcePropType,
  'fog-lantern': require('../../../assets/papercraft/weapons-hd/fog-lantern.webp') as ImageSourcePropType,
  'fortune-token': require('../../../assets/papercraft/weapons-hd/fortune-token.webp') as ImageSourcePropType,
  'fortunes-blessing': require('../../../assets/papercraft/weapons-hd/fortunes-blessing.webp') as ImageSourcePropType,
  'fortunes-favor': require('../../../assets/papercraft/weapons-hd/fortunes-favor.webp') as ImageSourcePropType,
  'glass-sword': require('../../../assets/papercraft/weapons-hd/glass-sword.webp') as ImageSourcePropType,
  'grace-conduit': require('../../../assets/papercraft/weapons-hd/grace-conduit.webp') as ImageSourcePropType,
  'greedy-chest': require('../../../assets/papercraft/weapons-hd/greedy-chest.webp') as ImageSourcePropType,
  'growth-seed': require('../../../assets/papercraft/weapons-hd/growth-seed.webp') as ImageSourcePropType,
  'hot-potato': require('../../../assets/papercraft/weapons-hd/hot-potato.webp') as ImageSourcePropType,
  'ice-block': require('../../../assets/papercraft/weapons-hd/ice-block.webp') as ImageSourcePropType,
  'life-link': require('../../../assets/papercraft/weapons-hd/life-link.webp') as ImageSourcePropType,
  'life-vessel': require('../../../assets/papercraft/weapons-hd/life-vessel.webp') as ImageSourcePropType,
  'long-fuse': require('../../../assets/papercraft/weapons-hd/long-fuse.webp') as ImageSourcePropType,
  magnet: require('../../../assets/papercraft/weapons-hd/magnet.webp') as ImageSourcePropType,
  'mending-charm': require('../../../assets/papercraft/weapons-hd/mending-charm.webp') as ImageSourcePropType,
  'mirror-shard': require('../../../assets/papercraft/weapons-hd/mirror-shard.webp') as ImageSourcePropType,
  'neural-network': require('../../../assets/papercraft/weapons-hd/neural-network.webp') as ImageSourcePropType,
  'odd-one-out': require('../../../assets/papercraft/weapons-hd/odd-one-out.webp') as ImageSourcePropType,
  pinata: require('../../../assets/papercraft/weapons-hd/pinata.webp') as ImageSourcePropType,
  'prismatic-ray': require('../../../assets/papercraft/weapons-hd/prismatic-ray.webp') as ImageSourcePropType,
  'rainbow-charm': require('../../../assets/papercraft/weapons-hd/rainbow-charm.webp') as ImageSourcePropType,
  'rally-horn': require('../../../assets/papercraft/weapons-hd/rally-horn.webp') as ImageSourcePropType,
  'revenge-linker': require('../../../assets/papercraft/weapons-hd/revenge-linker.webp') as ImageSourcePropType,
  rust: require('../../../assets/papercraft/weapons-hd/rust.webp') as ImageSourcePropType,
  'second-chance': require('../../../assets/papercraft/weapons-hd/second-chance.webp') as ImageSourcePropType,
  'seeker-lens': require('../../../assets/papercraft/weapons-hd/seeker-lens.webp') as ImageSourcePropType,
  snowball: require('../../../assets/papercraft/weapons-hd/snowball.webp') as ImageSourcePropType,
  'soul-harvest': require('../../../assets/papercraft/weapons-hd/soul-harvest.webp') as ImageSourcePropType,
  'tar-pit': require('../../../assets/papercraft/weapons-hd/tar-pit.webp') as ImageSourcePropType,
  'temporal-rift': require('../../../assets/papercraft/weapons-hd/temporal-rift.webp') as ImageSourcePropType,
  'thorn-bush': require('../../../assets/papercraft/weapons-hd/thorn-bush.webp') as ImageSourcePropType,
  tightrope: require('../../../assets/papercraft/weapons-hd/tightrope.webp') as ImageSourcePropType,
  'time-drop': require('../../../assets/papercraft/weapons-hd/time-drop.webp') as ImageSourcePropType,
  'twin-seed': require('../../../assets/papercraft/weapons-hd/twin-seed.webp') as ImageSourcePropType,
  understudy: require('../../../assets/papercraft/weapons-hd/understudy.webp') as ImageSourcePropType,
  'war-drum': require('../../../assets/papercraft/weapons-hd/war-drum.webp') as ImageSourcePropType,
  'web-weaver': require('../../../assets/papercraft/weapons-hd/web-weaver.webp') as ImageSourcePropType,
  'wild-card': require('../../../assets/papercraft/weapons-hd/wild-card.webp') as ImageSourcePropType,
};

export const NB3_PASSIVE_ICONS: Readonly<Record<string, ImageSourcePropType>> = {
  // 45 Late-Game Exclusive Scaling Passives (15 fighters × 3)
  axolotl_abyssal_undertow: require('../../../assets/papercraft/passives/axolotl_abyssal_undertow.webp') as ImageSourcePropType,
  axolotl_coral_network: require('../../../assets/papercraft/passives/axolotl_coral_network.webp') as ImageSourcePropType,
  axolotl_prophetic_tide: require('../../../assets/papercraft/passives/axolotl_prophetic_tide.webp') as ImageSourcePropType,
  cairn_avalanche_quarry: require('../../../assets/papercraft/passives/cairn_avalanche_quarry.webp') as ImageSourcePropType,
  cairn_bedrock_foundation: require('../../../assets/papercraft/passives/cairn_bedrock_foundation.webp') as ImageSourcePropType,
  cairn_tectonic_heirloom: require('../../../assets/papercraft/passives/cairn_tectonic_heirloom.webp') as ImageSourcePropType,
  corgi_golden_retriever: require('../../../assets/papercraft/passives/corgi_golden_retriever.webp') as ImageSourcePropType,
  corgi_royal_kennel: require('../../../assets/papercraft/passives/corgi_royal_kennel.webp') as ImageSourcePropType,
  corgi_zoomies_overdrive: require('../../../assets/papercraft/passives/corgi_zoomies_overdrive.webp') as ImageSourcePropType,
  drake_ash_phoenix: require('../../../assets/papercraft/passives/drake_ash_phoenix.webp') as ImageSourcePropType,
  drake_solar_flare: require('../../../assets/papercraft/passives/drake_solar_flare.webp') as ImageSourcePropType,
  drake_white_hot_furnace: require('../../../assets/papercraft/passives/drake_white_hot_furnace.webp') as ImageSourcePropType,
  fox_afterburner: require('../../../assets/papercraft/passives/fox_afterburner.webp') as ImageSourcePropType,
  fox_phantom_heist: require('../../../assets/papercraft/passives/fox_phantom_heist.webp') as ImageSourcePropType,
  fox_wildfire_sly: require('../../../assets/papercraft/passives/fox_wildfire_sly.webp') as ImageSourcePropType,
  frog_four_trait_virtuoso: require('../../../assets/papercraft/passives/frog_four_trait_virtuoso.webp') as ImageSourcePropType,
  frog_harmonic_crescendo: require('../../../assets/papercraft/passives/frog_harmonic_crescendo.webp') as ImageSourcePropType,
  frog_spectrum_cascade: require('../../../assets/papercraft/passives/frog_spectrum_cascade.webp') as ImageSourcePropType,
  hare_double_time_echo: require('../../../assets/papercraft/passives/hare_double_time_echo.webp') as ImageSourcePropType,
  hare_fermata_overture: require('../../../assets/papercraft/passives/hare_fermata_overture.webp') as ImageSourcePropType,
  hare_symphonic_crescendo: require('../../../assets/papercraft/passives/hare_symphonic_crescendo.webp') as ImageSourcePropType,
  jellyfish_eye_of_supercell: require('../../../assets/papercraft/passives/jellyfish_eye_of_supercell.webp') as ImageSourcePropType,
  jellyfish_tempest_conductor: require('../../../assets/papercraft/passives/jellyfish_tempest_conductor.webp') as ImageSourcePropType,
  jellyfish_voltaic_conduit: require('../../../assets/papercraft/passives/jellyfish_voltaic_conduit.webp') as ImageSourcePropType,
  monkey_bounty_king: require('../../../assets/papercraft/passives/monkey_bounty_king.webp') as ImageSourcePropType,
  monkey_golden_finale: require('../../../assets/papercraft/passives/monkey_golden_finale.webp') as ImageSourcePropType,
  monkey_trickster_hoard: require('../../../assets/papercraft/passives/monkey_trickster_hoard.webp') as ImageSourcePropType,
  octopus_grand_prestige: require('../../../assets/papercraft/passives/octopus_grand_prestige.webp') as ImageSourcePropType,
  octopus_ink_mirror: require('../../../assets/papercraft/passives/octopus_ink_mirror.webp') as ImageSourcePropType,
  octopus_kraken_choreography: require('../../../assets/papercraft/passives/octopus_kraken_choreography.webp') as ImageSourcePropType,
  panda_iron_karma: require('../../../assets/papercraft/passives/panda_iron_karma.webp') as ImageSourcePropType,
  panda_seismic_weight: require('../../../assets/papercraft/passives/panda_seismic_weight.webp') as ImageSourcePropType,
  panda_zen_counterweight: require('../../../assets/papercraft/passives/panda_zen_counterweight.webp') as ImageSourcePropType,
  penguin_aurora_refraction: require('../../../assets/papercraft/passives/penguin_aurora_refraction.webp') as ImageSourcePropType,
  penguin_glacial_epoch: require('../../../assets/papercraft/passives/penguin_glacial_epoch.webp') as ImageSourcePropType,
  penguin_permafrost_canvas: require('../../../assets/papercraft/passives/penguin_permafrost_canvas.webp') as ImageSourcePropType,
  raccoon_black_market_syndicate: require('../../../assets/papercraft/passives/raccoon_black_market_syndicate.webp') as ImageSourcePropType,
  raccoon_compound_interest: require('../../../assets/papercraft/passives/raccoon_compound_interest.webp') as ImageSourcePropType,
  raccoon_master_forger: require('../../../assets/papercraft/passives/raccoon_master_forger.webp') as ImageSourcePropType,
  tabby_cataclysm_purr: require('../../../assets/papercraft/passives/tabby_cataclysm_purr.webp') as ImageSourcePropType,
  tabby_demolition_fervor: require('../../../assets/papercraft/passives/tabby_demolition_fervor.webp') as ImageSourcePropType,
  tabby_scar_ledger: require('../../../assets/papercraft/passives/tabby_scar_ledger.webp') as ImageSourcePropType,
  viper_hydra_shedding: require('../../../assets/papercraft/passives/viper_hydra_shedding.webp') as ImageSourcePropType,
  viper_neurotoxin_fangs: require('../../../assets/papercraft/passives/viper_neurotoxin_fangs.webp') as ImageSourcePropType,
  viper_serpent_parry: require('../../../assets/papercraft/passives/viper_serpent_parry.webp') as ImageSourcePropType,

  // 21 Innate Fighter Passives
  big_scoop: require('../../../assets/papercraft/passives/big_scoop.webp') as ImageSourcePropType,
  chromatic_ladder: require('../../../assets/papercraft/passives/chromatic_ladder.webp') as ImageSourcePropType,
  coiled_ambush: require('../../../assets/papercraft/passives/coiled_ambush.webp') as ImageSourcePropType,
  combo: require('../../../assets/papercraft/passives/combo.webp') as ImageSourcePropType,
  counterfeit_stamp: require('../../../assets/papercraft/passives/counterfeit_stamp.webp') as ImageSourcePropType,
  crucible_blaze: require('../../../assets/papercraft/passives/crucible_blaze.webp') as ImageSourcePropType,
  deep_freeze: require('../../../assets/papercraft/passives/deep_freeze.webp') as ImageSourcePropType,
  fetch: require('../../../assets/papercraft/passives/fetch.webp') as ImageSourcePropType,
  four_four_pocket: require('../../../assets/papercraft/passives/four_four_pocket.webp') as ImageSourcePropType,
  grudge: require('../../../assets/papercraft/passives/grudge.webp') as ImageSourcePropType,
  hot_streak: require('../../../assets/papercraft/passives/hot_streak.webp') as ImageSourcePropType,
  living_monument: require('../../../assets/papercraft/passives/living_monument.webp') as ImageSourcePropType,
  nine_lives: require('../../../assets/papercraft/passives/nine_lives.webp') as ImageSourcePropType,
  patience: require('../../../assets/papercraft/passives/patience.webp') as ImageSourcePropType,
  scrappy: require('../../../assets/papercraft/passives/scrappy.webp') as ImageSourcePropType,
  thick_hide: require('../../../assets/papercraft/passives/thick_hide.webp') as ImageSourcePropType,
  third_card_crown: require('../../../assets/papercraft/passives/third_card_crown.webp') as ImageSourcePropType,
  three_shell_finale: require('../../../assets/papercraft/passives/three_shell_finale.webp') as ImageSourcePropType,
  tidal_counter: require('../../../assets/papercraft/passives/tidal_counter.webp') as ImageSourcePropType,
  voltaic_storm: require('../../../assets/papercraft/passives/voltaic_storm.webp') as ImageSourcePropType,
  zoomies: require('../../../assets/papercraft/passives/zoomies.webp') as ImageSourcePropType,
};

export const NB3_UNLOCK_ICONS = {
  mystery: require('../../../assets/papercraft/icons/unlock-mystery-parcel.webp') as ImageSourcePropType,
  workshop: require('../../../assets/papercraft/icons/unlock-workshop.webp') as ImageSourcePropType,
  coins: require('../../../assets/papercraft/icons/unlock-coin-purse.webp') as ImageSourcePropType,
  bounties: require('../../../assets/papercraft/icons/unlock-bounties.webp') as ImageSourcePropType,
  weapon_slot: require('../../../assets/papercraft/icons/unlock-weapon-belt.webp') as ImageSourcePropType,
  path: require('../../../assets/papercraft/icons/unlock-secret-path.webp') as ImageSourcePropType,
} as const satisfies Record<string, ImageSourcePropType>;

export type Nb3UnlockIconKey = keyof typeof NB3_UNLOCK_ICONS;

const HAS_RN_IMAGE =
  typeof Image === 'function' ||
  (typeof Image === 'object' && Image !== null);

/** Reads the live display pixel ratio (Web `window.devicePixelRatio` or RN `PixelRatio.get()`). */
export function getDisplayPixelRatio(): number {
  let dpr = 1;
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof window.devicePixelRatio === 'number' &&
    Number.isFinite(window.devicePixelRatio) &&
    window.devicePixelRatio > 0
  ) {
    dpr = window.devicePixelRatio;
  } else if (typeof PixelRatio?.get === 'function') {
    const nativeDpr = PixelRatio.get();
    if (Number.isFinite(nativeDpr) && nativeDpr > 0) {
      dpr = nativeDpr;
    }
  }
  return Math.max(1, Math.min(4, dpr));
}

/**
 * Selects the optimal weapon art resolution tier for a logical render size and DPR.
 * Promotes from `'sm'` (`160px`) to `'hd'` (`480px`) whenever physical pixel demand
 * exceeds `WEAPON_ART_SM_MAX_PX`, preventing both accidental upscaling and wasted VRAM.
 */
export function selectWeaponArtTier(
  logicalSize: number,
  dpr: number = getDisplayPixelRatio(),
  tier: 'auto' | WeaponArtTier = 'auto'
): WeaponArtTier {
  if (tier === 'sm' || tier === 'hd') return tier;
  const safeSize = Number.isFinite(logicalSize) && logicalSize > 0 ? logicalSize : 32;
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? Math.max(1, Math.min(4, dpr)) : 1;
  return safeSize * safeDpr > WEAPON_ART_SM_MAX_PX ? 'hd' : 'sm';
}

function resolveEffectiveLogicalSize(
  size: number,
  style?: StyleProp<ImageStyle>,
  scale = 1
): number {
  let maxSide = Number.isFinite(size) && size > 0 ? size : 32;
  if (style) {
    const flat = StyleSheet.flatten(style) as Record<string, unknown> | undefined;
    if (flat) {
      if (typeof flat.width === 'number' && Number.isFinite(flat.width) && flat.width > maxSide) {
        maxSide = flat.width;
      }
      if (typeof flat.height === 'number' && Number.isFinite(flat.height) && flat.height > maxSide) {
        maxSide = flat.height;
      }
    }
  }
  const safeScale = Number.isFinite(scale) && scale > 1 ? scale : 1;
  return maxSide * safeScale;
}

/** Resolves the exact tier and static Metro `ImageSourcePropType` for a weapon at `size`. */
export function resolveWeaponArtSource(
  weaponId: string,
  size = 32,
  opts?: { dpr?: number; tier?: 'auto' | WeaponArtTier; scale?: number }
): { source: ImageSourcePropType | undefined; tier: WeaponArtTier } {
  const safeScale = opts?.scale && Number.isFinite(opts.scale) && opts.scale > 1 ? opts.scale : 1;
  const tier = selectWeaponArtTier(size * safeScale, opts?.dpr, opts?.tier);
  const hdSource = Object.prototype.hasOwnProperty.call(NB3_WEAPON_ICONS_HD, weaponId)
    ? NB3_WEAPON_ICONS_HD[weaponId]
    : undefined;
  const smSource = Object.prototype.hasOwnProperty.call(NB3_WEAPON_ICONS, weaponId)
    ? NB3_WEAPON_ICONS[weaponId]
    : undefined;
  if (tier === 'hd' && hdSource) {
    return { source: hdSource, tier: 'hd' };
  }
  return { source: smSource, tier: 'sm' };
}

/**
 * Preloads the exact resolution-tier WebP that `<WeaponArtIcon>` will mount for a given
 * weapon and logical size (e.g., warming a single hero weapon's HD WebP behind a closed
 * unlock mystery box so reveal paints with zero pop-in).
 */
export function preloadWeaponArt(
  weaponId: string,
  size = 32,
  opts?: { dpr?: number; tier?: 'auto' | WeaponArtTier; scale?: number }
): WeaponArtTier | null {
  const { source, tier } = resolveWeaponArtSource(weaponId, size, opts);
  if (!source) return null;
  preloadNb3Source(source);
  return tier;
}

export interface WeaponArtIconProps {
  weaponId: string;
  /** Registered SVG IconName fallback when `weaponId` is absent or Image is mocked out. */
  fallbackIcon?: IconName;
  /** Explicit numeric logical width & height (RN Web safe). Defaults to `32`. */
  size?: number;
  /**
   * Optional peak visual scale factor (e.g. `1.2` if a parent scales the icon up during a
   * reveal pop) included in automatic resolution-tier selection. Defaults to `1`.
   */
  scale?: number;
  /**
   * Resolution tier selection mode. Defaults to `'auto'`, which uses the compact `160px`
   * UI tier for small/medium icons and automatically promotes to `480px` HD whenever
   * `effectiveSize * devicePixelRatio > 160px`.
   */
  tier?: 'auto' | WeaponArtTier;
  /** Fallback SVG icon color. */
  color?: string;
  style?: StyleProp<ImageStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

const ICON_SIZE_STYLE_CACHE = new Map<number, ImageStyle>();

function getCachedIconBoxStyle(size: number): ImageStyle {
  let cached = ICON_SIZE_STYLE_CACHE.get(size);
  if (!cached) {
    cached = { width: size, height: size, flexShrink: 0 };
    if (ICON_SIZE_STYLE_CACHE.size < 64) {
      ICON_SIZE_STYLE_CACHE.set(size, cached);
    }
  }
  return cached;
}

/**
 * Renders the Nano Banana 3 die-cut papercraft sticker for an Armory weapon with
 * automatic DPR-aware resolution tiering (`160px` UI icon vs `480px` HD hero),
 * explicit numeric width/height (RN Web safe, direct `<img>` on Web with zero
 * frame-1 `IDLE` flash), and a crisp SVG `<Icon>` fallback.
 */
export const WeaponArtIcon: React.FC<WeaponArtIconProps> = memo(function WeaponArtIcon({
  weaponId,
  fallbackIcon = 'lorc/crossed-swords',
  size = 32,
  scale = 1,
  tier = 'auto',
  color = COLORS.slateCharcoal,
  style,
  testID,
  accessibilityLabel,
}) {
  const effectiveSize = resolveEffectiveLogicalSize(size, style, scale);
  const { source, tier: resolvedTier } = resolveWeaponArtSource(weaponId, effectiveSize, { tier });

  if (source && HAS_RN_IMAGE) {
    const boxStyle = getCachedIconBoxStyle(size);
    return React.createElement(Nb3Image, {
      source,
      resizeMode: 'contain',
      testID,
      accessibilityLabel,
      accessible: Boolean(accessibilityLabel),
      dataArtTier: resolvedTier,
      fetchPriority: resolvedTier === 'hd' ? 'high' : undefined,
      style: style ? [boxStyle, style] : boxStyle,
    });
  }

  return React.createElement(Icon, {
    name: fallbackIcon,
    size,
    color,
    noShadow: true,
  });
});

export interface PassiveArtIconProps {
  passiveId: string;
  /** Registered SVG IconName fallback when `passiveId` is absent or Image is mocked out. */
  fallbackIcon?: IconName;
  /** Explicit numeric logical width & height (RN Web safe). Defaults to `18`. */
  size?: number;
  /** Fallback SVG icon color. */
  color?: string;
  style?: StyleProp<ImageStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

/**
 * Renders the Nano Banana 3 die-cut papercraft sticker for an innate or scaling
 * Fighter Passive with explicit numeric width/height (direct `<img>` on Web)
 * and crisp SVG `<Icon>` fallback.
 */
export const PassiveArtIcon: React.FC<PassiveArtIconProps> = memo(function PassiveArtIcon({
  passiveId,
  fallbackIcon = 'lorc/flat-star',
  size = 18,
  color = COLORS.slateCharcoal,
  style,
  testID,
  accessibilityLabel,
}) {
  const source = Object.prototype.hasOwnProperty.call(NB3_PASSIVE_ICONS, passiveId)
    ? NB3_PASSIVE_ICONS[passiveId]
    : undefined;

  if (source && HAS_RN_IMAGE) {
    const boxStyle = getCachedIconBoxStyle(size);
    return React.createElement(Nb3Image, {
      source,
      resizeMode: 'contain',
      testID,
      accessibilityLabel,
      accessible: Boolean(accessibilityLabel),
      style: style ? [boxStyle, style] : boxStyle,
    });
  }

  return React.createElement(Icon, {
    name: fallbackIcon,
    size,
    color,
    noShadow: true,
  });
});
