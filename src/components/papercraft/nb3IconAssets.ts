import React, { memo } from 'react';
import { Image, PixelRatio, Platform, StyleSheet, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { COLORS } from '@/utils/colors';
import { Nb3Image } from './Nb3Image';

type Img = ImageSourcePropType;
export type WeaponArtTier = 'sm' | 'hd';

export const WEAPON_ART_SM_MAX_PX = 160;
/** Size limits for the large pictures (checked by `scripts/validate-assets.ts`). */
export const WEAPON_ART_HD_MAX_PX = 480;
export const WEAPON_ART_HD_MIN_PX = 400;

export const NB3_WEAPON_ICONS: Readonly<Record<string, ImageSourcePropType>> = {
  'aegis-ward': require('../../../assets/papercraft/weapons/aegis-ward.webp') as Img,
  'amplifier-coil': require('../../../assets/papercraft/weapons/amplifier-coil.webp') as Img,
  'bingo-card': require('../../../assets/papercraft/weapons/bingo-card.webp') as Img,
  'blast-powder': require('../../../assets/papercraft/weapons/blast-powder.webp') as Img,
  'board-pendulum': require('../../../assets/papercraft/weapons/board-pendulum.webp') as Img,
  'bonsai-sapling': require('../../../assets/papercraft/weapons/bonsai-sapling.webp') as Img,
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
  'clone-mirror': require('../../../assets/papercraft/weapons/clone-mirror.webp') as Img,
  'collectors-album': require('../../../assets/papercraft/weapons/collectors-album.webp') as Img,
  connector: require('../../../assets/papercraft/weapons/connector.webp') as Img,
  'crossbow-sight': require('../../../assets/papercraft/weapons/crossbow-sight.webp') as Img,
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
  'keen-dagger': require('../../../assets/papercraft/weapons/keen-dagger.webp') as Img,
  'keystone-crown': require('../../../assets/papercraft/weapons/keystone-crown.webp') as Img,
  'life-link': require('../../../assets/papercraft/weapons/life-link.webp') as Img,
  'life-vessel': require('../../../assets/papercraft/weapons/life-vessel.webp') as Img,
  'long-fuse': require('../../../assets/papercraft/weapons/long-fuse.webp') as Img,
  'long-shot': require('../../../assets/papercraft/weapons/long-shot.webp') as Img,
  magnet: require('../../../assets/papercraft/weapons/magnet.webp') as Img,
  'mending-charm': require('../../../assets/papercraft/weapons/mending-charm.webp') as Img,
  'mirror-shard': require('../../../assets/papercraft/weapons/mirror-shard.webp') as Img,
  'mirror-splitter': require('../../../assets/papercraft/weapons/mirror-splitter.webp') as Img,
  'neat-freak': require('../../../assets/papercraft/weapons/neat-freak.webp') as Img,
  'neural-network': require('../../../assets/papercraft/weapons/neural-network.webp') as Img,
  'odd-one-out': require('../../../assets/papercraft/weapons/odd-one-out.webp') as Img,
  'oil-canister': require('../../../assets/papercraft/weapons/oil-canister.webp') as Img,
  'paint-roller': require('../../../assets/papercraft/weapons/paint-roller.webp') as Img,
  pinata: require('../../../assets/papercraft/weapons/pinata.webp') as Img,
  'polar-opposites': require('../../../assets/papercraft/weapons/polar-opposites.webp') as Img,
  'prism-compass': require('../../../assets/papercraft/weapons/prism-compass.webp') as Img,
  'prismatic-ray': require('../../../assets/papercraft/weapons/prismatic-ray.webp') as Img,
  'proximity-mine': require('../../../assets/papercraft/weapons/proximity-mine.webp') as Img,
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
  'world-brush': require('../../../assets/papercraft/weapons/world-brush.webp') as Img,
};

export const NB3_WEAPON_ICONS_HD: Readonly<Record<string, ImageSourcePropType>> = {
  'aegis-ward': require('../../../assets/papercraft/weapons-hd/aegis-ward.webp') as Img,
  'amplifier-coil': require('../../../assets/papercraft/weapons-hd/amplifier-coil.webp') as Img,
  'bingo-card': require('../../../assets/papercraft/weapons-hd/bingo-card.webp') as Img,
  'blast-powder': require('../../../assets/papercraft/weapons-hd/blast-powder.webp') as Img,
  'board-pendulum': require('../../../assets/papercraft/weapons-hd/board-pendulum.webp') as Img,
  'bonsai-sapling': require('../../../assets/papercraft/weapons-hd/bonsai-sapling.webp') as Img,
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
  'clone-mirror': require('../../../assets/papercraft/weapons-hd/clone-mirror.webp') as Img,
  'collectors-album': require('../../../assets/papercraft/weapons-hd/collectors-album.webp') as Img,
  connector: require('../../../assets/papercraft/weapons-hd/connector.webp') as Img,
  'crossbow-sight': require('../../../assets/papercraft/weapons-hd/crossbow-sight.webp') as Img,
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
  'keen-dagger': require('../../../assets/papercraft/weapons-hd/keen-dagger.webp') as Img,
  'keystone-crown': require('../../../assets/papercraft/weapons-hd/keystone-crown.webp') as Img,
  'life-link': require('../../../assets/papercraft/weapons-hd/life-link.webp') as Img,
  'life-vessel': require('../../../assets/papercraft/weapons-hd/life-vessel.webp') as Img,
  'long-fuse': require('../../../assets/papercraft/weapons-hd/long-fuse.webp') as Img,
  'long-shot': require('../../../assets/papercraft/weapons-hd/long-shot.webp') as Img,
  magnet: require('../../../assets/papercraft/weapons-hd/magnet.webp') as Img,
  'mending-charm': require('../../../assets/papercraft/weapons-hd/mending-charm.webp') as Img,
  'mirror-shard': require('../../../assets/papercraft/weapons-hd/mirror-shard.webp') as Img,
  'mirror-splitter': require('../../../assets/papercraft/weapons-hd/mirror-splitter.webp') as Img,
  'neat-freak': require('../../../assets/papercraft/weapons-hd/neat-freak.webp') as Img,
  'neural-network': require('../../../assets/papercraft/weapons-hd/neural-network.webp') as Img,
  'odd-one-out': require('../../../assets/papercraft/weapons-hd/odd-one-out.webp') as Img,
  'oil-canister': require('../../../assets/papercraft/weapons-hd/oil-canister.webp') as Img,
  'paint-roller': require('../../../assets/papercraft/weapons-hd/paint-roller.webp') as Img,
  pinata: require('../../../assets/papercraft/weapons-hd/pinata.webp') as Img,
  'polar-opposites': require('../../../assets/papercraft/weapons-hd/polar-opposites.webp') as Img,
  'prism-compass': require('../../../assets/papercraft/weapons-hd/prism-compass.webp') as Img,
  'prismatic-ray': require('../../../assets/papercraft/weapons-hd/prismatic-ray.webp') as Img,
  'proximity-mine': require('../../../assets/papercraft/weapons-hd/proximity-mine.webp') as Img,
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
  'world-brush': require('../../../assets/papercraft/weapons-hd/world-brush.webp') as Img,
};

export const NB3_ITEM_ICONS: Readonly<Record<string, ImageSourcePropType>> = {
  'aegis-nova': require('../../../assets/papercraft/items/aegis-nova.webp') as Img,
  'amber-hammer': require('../../../assets/papercraft/items/amber-hammer.webp') as Img,
  'ascending-ladder': require('../../../assets/papercraft/items/ascending-ladder.webp') as Img,
  'blood-pact': require('../../../assets/papercraft/items/blood-pact.webp') as Img,
  'bolt-surge': require('../../../assets/papercraft/items/bolt-surge.webp') as Img,
  bombed_chest: require('../../../assets/papercraft/items/bombed_chest.webp') as Img,
  'bouncer-pin': require('../../../assets/papercraft/items/bouncer-pin.webp') as Img,
  'candy-cannon': require('../../../assets/papercraft/items/candy-cannon.webp') as Img,
  'chameleon-crown': require('../../../assets/papercraft/items/chameleon-crown.webp') as Img,
  'clean-floor': require('../../../assets/papercraft/items/clean-floor.webp') as Img,
  'copper-coil': require('../../../assets/papercraft/items/copper-coil.webp') as Img,
  'craft-bolt-8': require('../../../assets/papercraft/items/craft-bolt-8.webp') as Img,
  'craft-glass-6': require('../../../assets/papercraft/items/craft-glass-6.webp') as Img,
  'craft-gold-card': require('../../../assets/papercraft/items/craft-gold-card.webp') as Img,
  'craft-powder-3': require('../../../assets/papercraft/items/craft-powder-3.webp') as Img,
  'craft-remove-5': require('../../../assets/papercraft/items/craft-remove-5.webp') as Img,
  'craft-repaint-8': require('../../../assets/papercraft/items/craft-repaint-8.webp') as Img,
  'craft-steel-2': require('../../../assets/papercraft/items/craft-steel-2.webp') as Img,
  'crit-echo': require('../../../assets/papercraft/items/crit-echo.webp') as Img,
  'crit-shrapnel': require('../../../assets/papercraft/items/crit-shrapnel.webp') as Img,
  'cursed-hook': require('../../../assets/papercraft/items/cursed-hook.webp') as Img,
  'double-dip-sap': require('../../../assets/papercraft/items/double-dip-sap.webp') as Img,
  'dread-banner': require('../../../assets/papercraft/items/dread-banner.webp') as Img,
  'duplicator-mirror': require('../../../assets/papercraft/items/duplicator-mirror.webp') as Img,
  'echo-mint': require('../../../assets/papercraft/items/echo-mint.webp') as Img,
  'executioners-crown': require('../../../assets/papercraft/items/executioners-crown.webp') as Img,
  'five-star-genius': require('../../../assets/papercraft/items/five-star-genius.webp') as Img,
  'gilded-ember': require('../../../assets/papercraft/items/gilded-ember.webp') as Img,
  glass_vow: require('../../../assets/papercraft/items/glass_vow.webp') as Img,
  guillotine_crown: require('../../../assets/papercraft/items/guillotine_crown.webp') as Img,
  'hot-spot': require('../../../assets/papercraft/items/hot-spot.webp') as Img,
  'kinetic-coil': require('../../../assets/papercraft/items/kinetic-coil.webp') as Img,
  'kintsugi-gold': require('../../../assets/papercraft/items/kintsugi-gold.webp') as Img,
  'laser-mint': require('../../../assets/papercraft/items/laser-mint.webp') as Img,
  'lightning-rod': require('../../../assets/papercraft/items/lightning-rod.webp') as Img,
  'lucky-bunny': require('../../../assets/papercraft/items/lucky-bunny.webp') as Img,
  'mark-dominion': require('../../../assets/papercraft/items/mark-dominion.webp') as Img,
  'mark-spread': require('../../../assets/papercraft/items/mark-spread.webp') as Img,
  'marked-column': require('../../../assets/papercraft/items/marked-column.webp') as Img,
  'midas-debt': require('../../../assets/papercraft/items/midas-debt.webp') as Img,
  'mirror-echo': require('../../../assets/papercraft/items/mirror-echo.webp') as Img,
  'omega-anvil': require('../../../assets/papercraft/items/omega-anvil.webp') as Img,
  'overheal-cannon': require('../../../assets/papercraft/items/overheal-cannon.webp') as Img,
  'piggy-bank': require('../../../assets/papercraft/items/piggy-bank.webp') as Img,
  'piggy-nest': require('../../../assets/papercraft/items/piggy-nest.webp') as Img,
  'pinball-bombs': require('../../../assets/papercraft/items/pinball-bombs.webp') as Img,
  'powder-purse': require('../../../assets/papercraft/items/powder-purse.webp') as Img,
  'pressure-cooker': require('../../../assets/papercraft/items/pressure-cooker.webp') as Img,
  'prism-shard': require('../../../assets/papercraft/items/prism-shard.webp') as Img,
  'prism-veil': require('../../../assets/papercraft/items/prism-veil.webp') as Img,
  'pure-optics-rig': require('../../../assets/papercraft/items/pure-optics-rig.webp') as Img,
  'pyro-mint': require('../../../assets/papercraft/items/pyro-mint.webp') as Img,
  'rainbow-mint': require('../../../assets/papercraft/items/rainbow-mint.webp') as Img,
  'ricochet-prism': require('../../../assets/papercraft/items/ricochet-prism.webp') as Img,
  'shape-carousel': require('../../../assets/papercraft/items/shape-carousel.webp') as Img,
  'shield-mint': require('../../../assets/papercraft/items/shield-mint.webp') as Img,
  'shrapnel-loom': require('../../../assets/papercraft/items/shrapnel-loom.webp') as Img,
  'silver-bullet': require('../../../assets/papercraft/items/silver-bullet.webp') as Img,
  'smelt-hammer': require('../../../assets/papercraft/items/smelt-hammer.webp') as Img,
  'smelters-echo': require('../../../assets/papercraft/items/smelters-echo.webp') as Img,
  'static-mint': require('../../../assets/papercraft/items/static-mint.webp') as Img,
  'sticky-shrapnel': require('../../../assets/papercraft/items/sticky-shrapnel.webp') as Img,
  'tar-detonator': require('../../../assets/papercraft/items/tar-detonator.webp') as Img,
  'tardigrade-shell': require('../../../assets/papercraft/items/tardigrade-shell.webp') as Img,
  tight_box_vow: require('../../../assets/papercraft/items/tight_box_vow.webp') as Img,
  'twin-mint': require('../../../assets/papercraft/items/twin-mint.webp') as Img,
  'union-accordion-grid': require('../../../assets/papercraft/items/union-accordion-grid.webp') as Img,
  'union-arc-pinball': require('../../../assets/papercraft/items/union-arc-pinball.webp') as Img,
  'union-avalanche-peak': require('../../../assets/papercraft/items/union-avalanche-peak.webp') as Img,
  'union-bounty-corral': require('../../../assets/papercraft/items/union-bounty-corral.webp') as Img,
  'union-bulwark-anvil': require('../../../assets/papercraft/items/union-bulwark-anvil.webp') as Img,
  'union-chain-crater': require('../../../assets/papercraft/items/union-chain-crater.webp') as Img,
  'union-confetti-keg': require('../../../assets/papercraft/items/union-confetti-keg.webp') as Img,
  'union-crushed-bulwark': require('../../../assets/papercraft/items/union-crushed-bulwark.webp') as Img,
  'union-deadeye-scope': require('../../../assets/papercraft/items/union-deadeye-scope.webp') as Img,
  'union-dragon-forge': require('../../../assets/papercraft/items/union-dragon-forge.webp') as Img,
  'union-frostbite-shiv': require('../../../assets/papercraft/items/union-frostbite-shiv.webp') as Img,
  'union-gilded-canvas': require('../../../assets/papercraft/items/union-gilded-canvas.webp') as Img,
  'union-gilded-dragon': require('../../../assets/papercraft/items/union-gilded-dragon.webp') as Img,
  'union-ironwood-grove': require('../../../assets/papercraft/items/union-ironwood-grove.webp') as Img,
  'union-mirage-chorus': require('../../../assets/papercraft/items/union-mirage-chorus.webp') as Img,
  'union-mural-master': require('../../../assets/papercraft/items/union-mural-master.webp') as Img,
  'union-nova-cannon': require('../../../assets/papercraft/items/union-nova-cannon.webp') as Img,
  'union-painted-pinata': require('../../../assets/papercraft/items/union-painted-pinata.webp') as Img,
  'union-pinball-tether': require('../../../assets/papercraft/items/union-pinball-tether.webp') as Img,
  'union-scorched-alley': require('../../../assets/papercraft/items/union-scorched-alley.webp') as Img,
  'union-solar-refinery': require('../../../assets/papercraft/items/union-solar-refinery.webp') as Img,
  'union-sonic-boom': require('../../../assets/papercraft/items/union-sonic-boom.webp') as Img,
  'union-storm-beam': require('../../../assets/papercraft/items/union-storm-beam.webp') as Img,
  'union-storm-magnet': require('../../../assets/papercraft/items/union-storm-magnet.webp') as Img,
  'union-streamer-pinata': require('../../../assets/papercraft/items/union-streamer-pinata.webp') as Img,
  'union-twin-joker': require('../../../assets/papercraft/items/union-twin-joker.webp') as Img,
  'union-twin-kaleidoscope': require('../../../assets/papercraft/items/union-twin-kaleidoscope.webp') as Img,
  'union-voltaic-tether': require('../../../assets/papercraft/items/union-voltaic-tether.webp') as Img,
  'union-woven-grid': require('../../../assets/papercraft/items/union-woven-grid.webp') as Img,
  'union-zenith-prism': require('../../../assets/papercraft/items/union-zenith-prism.webp') as Img,
  'unique-purist': require('../../../assets/papercraft/items/unique-purist.webp') as Img,
  'volatile-tethers': require('../../../assets/papercraft/items/volatile-tethers.webp') as Img,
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
  if (weaponId.startsWith('passive:')) {
    return { source: own(NB3_PASSIVE_ICONS, weaponId.slice(8)), tier: 'sm' };
  }
  if (weaponId.startsWith('item:')) {
    return { source: own(NB3_ITEM_ICONS, weaponId.slice(5)), tier: 'sm' };
  }
  const safeScale = opts?.scale && Number.isFinite(opts.scale) && opts.scale > 1 ? opts.scale : 1;
  const tier = selectWeaponArtTier(size * safeScale, opts?.dpr, opts?.tier);
  const hd = own(NB3_WEAPON_ICONS_HD, weaponId);
  return tier === 'hd' && hd ? { source: hd, tier: 'hd' } : { source: own(NB3_WEAPON_ICONS, weaponId), tier: 'sm' };
}

interface BaseArtIconProps {
  fallbackIcon?: IconName; size?: number; color?: string;
  style?: StyleProp<ImageStyle>; testID?: string; accessibilityLabel?: string;
}
export interface WeaponArtIconProps extends BaseArtIconProps { weaponId: string; scale?: number; tier?: 'auto' | WeaponArtTier }
export interface ItemArtIconProps extends BaseArtIconProps { itemId: string }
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

export const ItemArtIcon: React.FC<ItemArtIconProps> = memo(function ItemArtIcon({
  itemId, fallbackIcon = 'lorc/gems', size = 32, color = COLORS.slateCharcoal, style, testID, accessibilityLabel,
}) {
  return renderArtOrIcon(own(NB3_ITEM_ICONS, itemId), fallbackIcon, size, color, style, testID, accessibilityLabel);
});

export const PassiveArtIcon: React.FC<PassiveArtIconProps> = memo(function PassiveArtIcon({
  passiveId, fallbackIcon = 'lorc/flat-star', size = 18, color = COLORS.slateCharcoal, style, testID, accessibilityLabel,
}) {
  return renderArtOrIcon(own(NB3_PASSIVE_ICONS, passiveId), fallbackIcon, size, color, style, testID, accessibilityLabel);
});
