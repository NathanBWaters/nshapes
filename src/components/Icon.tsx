import React, { memo } from 'react';
import {
  Image,
  Platform,
  View,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { type SvgProps } from 'react-native-svg';
import { Nb3Image, type Nb3ImageProps } from './papercraft/Nb3Image';

// Brand mark (only non-papercraft SVG left in ICON_REGISTRY — rendered as 11px white Discord glyph)
import DiscordSymbol from '../../assets/icons/discord-symbol.svg';

// Forward-compatible Nb3Image type supporting `tintColor` coordinated with Nb3Image.tsx
type Nb3ImageWithTintProps = Nb3ImageProps & { tintColor?: string };
const Nb3ImageWithTint = Nb3Image as React.ComponentType<Nb3ImageWithTintProps>;

// Nano Banana 3 die-cut papercraft WebP sticker assets (zero legacy monochrome game-icons SVGs)
const ART_HOME_ICON_SUMMIT = require('../../assets/papercraft/home-icon-summit.webp') as ImageSourcePropType;
const ART_HOME_ICON_SWORDS = require('../../assets/papercraft/home-icon-swords.webp') as ImageSourcePropType;
const ART_HUB_LB_TROPHY = require('../../assets/papercraft/hub-lb-trophy.webp') as ImageSourcePropType;
const ART_ICONS_CRITTER_AQUATIC = require('../../assets/papercraft/icons/critter-aquatic.webp') as ImageSourcePropType;
const ART_ICONS_CRITTER_BEAST = require('../../assets/papercraft/icons/critter-beast.webp') as ImageSourcePropType;
const ART_ICONS_CRITTER_BIRD = require('../../assets/papercraft/icons/critter-bird.webp') as ImageSourcePropType;
const ART_ICONS_CRITTER_CAT = require('../../assets/papercraft/icons/critter-cat.webp') as ImageSourcePropType;
const ART_ICONS_CRITTER_DRAGON = require('../../assets/papercraft/icons/critter-dragon.webp') as ImageSourcePropType;
const ART_ICONS_CRITTER_PAW = require('../../assets/papercraft/icons/critter-paw.webp') as ImageSourcePropType;
const ART_ICONS_CRITTER_SKULL_BOSS = require('../../assets/papercraft/icons/critter-skull-boss.webp') as ImageSourcePropType;
const ART_ICONS_SYN_BOLT = require('../../assets/papercraft/icons/syn-bolt.webp') as ImageSourcePropType;
const ART_ICONS_SYN_BULLSEYE = require('../../assets/papercraft/icons/syn-bullseye.webp') as ImageSourcePropType;
const ART_ICONS_SYN_CIRCLE = require('../../assets/papercraft/icons/syn-circle.webp') as ImageSourcePropType;
const ART_ICONS_SYN_CUBES = require('../../assets/papercraft/icons/syn-cubes.webp') as ImageSourcePropType;
const ART_ICONS_SYN_DICE = require('../../assets/papercraft/icons/syn-dice.webp') as ImageSourcePropType;
const ART_ICONS_SYN_GEMS = require('../../assets/papercraft/icons/syn-gems.webp') as ImageSourcePropType;
const ART_ICONS_SYN_INFINITY = require('../../assets/papercraft/icons/syn-infinity.webp') as ImageSourcePropType;
const ART_ICONS_SYN_PALETTE = require('../../assets/papercraft/icons/syn-palette.webp') as ImageSourcePropType;
const ART_ICONS_SYN_RECYCLE = require('../../assets/papercraft/icons/syn-recycle.webp') as ImageSourcePropType;
const ART_ICONS_SYN_SPARKLES = require('../../assets/papercraft/icons/syn-sparkles.webp') as ImageSourcePropType;
const ART_ICONS_SYN_TREE_BRANCH = require('../../assets/papercraft/icons/syn-tree-branch.webp') as ImageSourcePropType;
const ART_ICONS_SYN_TRIANGLE = require('../../assets/papercraft/icons/syn-triangle.webp') as ImageSourcePropType;
const ART_ICONS_UI_ANVIL = require('../../assets/papercraft/icons/ui-anvil.webp') as ImageSourcePropType;
const ART_ICONS_UI_BACK_ARROW = require('../../assets/papercraft/icons/ui-back-arrow.webp') as ImageSourcePropType;
const ART_ICONS_UI_BAMBOO = require('../../assets/papercraft/icons/ui-bamboo.webp') as ImageSourcePropType;
const ART_ICONS_UI_BIRD_CAGE = require('../../assets/papercraft/icons/ui-bird-cage.webp') as ImageSourcePropType;
const ART_ICONS_UI_BOOMERANG = require('../../assets/papercraft/icons/ui-boomerang.webp') as ImageSourcePropType;
const ART_ICONS_UI_BROKEN_HEART = require('../../assets/papercraft/icons/ui-broken-heart.webp') as ImageSourcePropType;
const ART_ICONS_UI_BROKEN_SHIELD = require('../../assets/papercraft/icons/ui-broken-shield.webp') as ImageSourcePropType;
const ART_ICONS_UI_CANDLE = require('../../assets/papercraft/icons/ui-candle.webp') as ImageSourcePropType;
const ART_ICONS_UI_CARD_EXCHANGE = require('../../assets/papercraft/icons/ui-card-exchange.webp') as ImageSourcePropType;
const ART_ICONS_UI_CHAINED_HEART = require('../../assets/papercraft/icons/ui-chained-heart.webp') as ImageSourcePropType;
const ART_ICONS_UI_CHART = require('../../assets/papercraft/icons/ui-chart.webp') as ImageSourcePropType;
const ART_ICONS_UI_CLAW_SLASHES = require('../../assets/papercraft/icons/ui-claw-slashes.webp') as ImageSourcePropType;
const ART_ICONS_UI_CLOCKWORK = require('../../assets/papercraft/icons/ui-clockwork.webp') as ImageSourcePropType;
const ART_ICONS_UI_COMPASS = require('../../assets/papercraft/icons/ui-compass.webp') as ImageSourcePropType;
const ART_ICONS_UI_CROSS_MARK = require('../../assets/papercraft/icons/ui-cross-mark.webp') as ImageSourcePropType;
const ART_ICONS_UI_CROWN = require('../../assets/papercraft/icons/ui-crown.webp') as ImageSourcePropType;
const ART_ICONS_UI_CRYSTAL_SHINE = require('../../assets/papercraft/icons/ui-crystal-shine.webp') as ImageSourcePropType;
const ART_ICONS_UI_CRYSTAL_WAND = require('../../assets/papercraft/icons/ui-crystal-wand.webp') as ImageSourcePropType;
const ART_ICONS_UI_EXPLOSION = require('../../assets/papercraft/icons/ui-explosion.webp') as ImageSourcePropType;
const ART_ICONS_UI_HONEY_DROP = require('../../assets/papercraft/icons/ui-honey-drop.webp') as ImageSourcePropType;
const ART_ICONS_UI_OIL_SPILL = require('../../assets/papercraft/icons/ui-oil-spill.webp') as ImageSourcePropType;
const ART_ICONS_UI_FEATHER = require('../../assets/papercraft/icons/ui-feather.webp') as ImageSourcePropType;
const ART_ICONS_UI_FEDORA_MASK = require('../../assets/papercraft/icons/ui-fedora-mask.webp') as ImageSourcePropType;
const ART_ICONS_UI_FIREBALL = require('../../assets/papercraft/icons/ui-fireball.webp') as ImageSourcePropType;
const ART_ICONS_UI_FLUFFY_CLOUD = require('../../assets/papercraft/icons/ui-fluffy-cloud.webp') as ImageSourcePropType;
const ART_ICONS_UI_GHOST = require('../../assets/papercraft/icons/ui-ghost.webp') as ImageSourcePropType;
const ART_ICONS_UI_GOLD_BAR = require('../../assets/papercraft/icons/ui-gold-bar.webp') as ImageSourcePropType;
const ART_ICONS_UI_HARP = require('../../assets/papercraft/icons/ui-harp.webp') as ImageSourcePropType;
const ART_ICONS_UI_HEART = require('../../assets/papercraft/icons/ui-heart.webp') as ImageSourcePropType;
const ART_ICONS_UI_LIGHTHOUSE = require('../../assets/papercraft/icons/ui-lighthouse.webp') as ImageSourcePropType;
const ART_ICONS_UI_LIGHTNING = require('../../assets/papercraft/icons/ui-lightning.webp') as ImageSourcePropType;
const ART_ICONS_UI_MOON = require('../../assets/papercraft/icons/ui-moon.webp') as ImageSourcePropType;
const ART_ICONS_UI_PARTY_POPPER = require('../../assets/papercraft/icons/ui-party-popper.webp') as ImageSourcePropType;
const ART_ICONS_UI_PIE_CHART = require('../../assets/papercraft/icons/ui-pie-chart.webp') as ImageSourcePropType;
const ART_ICONS_UI_PRESENT = require('../../assets/papercraft/icons/ui-present.webp') as ImageSourcePropType;
const ART_ICONS_UI_ROSE = require('../../assets/papercraft/icons/ui-rose.webp') as ImageSourcePropType;
const ART_ICONS_UI_SCROLL = require('../../assets/papercraft/icons/ui-scroll.webp') as ImageSourcePropType;
const ART_ICONS_UI_SHIELD_CHECK = require('../../assets/papercraft/icons/ui-shield-check.webp') as ImageSourcePropType;
const ART_ICONS_UI_SHIELD_REFLECT = require('../../assets/papercraft/icons/ui-shield-reflect.webp') as ImageSourcePropType;
const ART_ICONS_UI_SNOWFLAKE = require('../../assets/papercraft/icons/ui-snowflake.webp') as ImageSourcePropType;
const ART_ICONS_UI_SOUND_ON = require('../../assets/papercraft/icons/ui-sound-on.webp') as ImageSourcePropType;
const ART_ICONS_UI_STONE_PILE = require('../../assets/papercraft/icons/ui-stone-pile.webp') as ImageSourcePropType;
const ART_ICONS_UI_STOPWATCH = require('../../assets/papercraft/icons/ui-stopwatch.webp') as ImageSourcePropType;
const ART_ICONS_UI_SUN = require('../../assets/papercraft/icons/ui-sun.webp') as ImageSourcePropType;
const ART_ICONS_UI_SWORD_CLASH = require('../../assets/papercraft/icons/ui-sword-clash.webp') as ImageSourcePropType;
const ART_ICONS_UI_TARGET_DUMMY = require('../../assets/papercraft/icons/ui-target-dummy.webp') as ImageSourcePropType;
const ART_ICONS_UI_THIRD_EYE = require('../../assets/papercraft/icons/ui-third-eye.webp') as ImageSourcePropType;
const ART_ICONS_UI_THUMB_DOWN = require('../../assets/papercraft/icons/ui-thumb-down.webp') as ImageSourcePropType;
const ART_ICONS_UI_THUMB_UP = require('../../assets/papercraft/icons/ui-thumb-up.webp') as ImageSourcePropType;
const ART_ICONS_UI_TICKET = require('../../assets/papercraft/icons/ui-ticket.webp') as ImageSourcePropType;
const ART_ICONS_UI_UPGRADE_ARROW = require('../../assets/papercraft/icons/ui-upgrade-arrow.webp') as ImageSourcePropType;
const ART_ICONS_UI_WARNING = require('../../assets/papercraft/icons/ui-warning.webp') as ImageSourcePropType;
const ART_ICONS_UI_WAVE = require('../../assets/papercraft/icons/ui-wave.webp') as ImageSourcePropType;
const ART_ICONS_UI_WOLF_TRAP = require('../../assets/papercraft/icons/ui-wolf-trap.webp') as ImageSourcePropType;
const ART_ICONS_UI_YIN_YANG = require('../../assets/papercraft/icons/ui-yin-yang.webp') as ImageSourcePropType;
const ART_ICONS_UNLOCK_COIN_PURSE = require('../../assets/papercraft/icons/unlock-coin-purse.webp') as ImageSourcePropType;
const ART_ICONS_UNLOCK_EVOLUTION_LAB = require('../../assets/papercraft/icons/unlock-evolution-lab.webp') as ImageSourcePropType;
const ART_ICONS_UNLOCK_SECRET_PATH = require('../../assets/papercraft/icons/unlock-secret-path.webp') as ImageSourcePropType;
const ART_ICONS_UNLOCK_WEAPON_BELT = require('../../assets/papercraft/icons/unlock-weapon-belt.webp') as ImageSourcePropType;
const ART_ICONS_UNLOCK_WORKSHOP = require('../../assets/papercraft/icons/unlock-workshop.webp') as ImageSourcePropType;
const ART_ICONS_UPGRADE_HEAVY_HITTER = require('../../assets/papercraft/icons/upgrade-heavy-hitter.webp') as ImageSourcePropType;
const ART_ICONS_UPGRADE_HOURGLASS = require('../../assets/papercraft/icons/upgrade-hourglass.webp') as ImageSourcePropType;
const ART_ICONS_UPGRADE_SECOND_WIND = require('../../assets/papercraft/icons/upgrade-second-wind.webp') as ImageSourcePropType;
const ART_ICONS_UPGRADE_SHARP_EYES = require('../../assets/papercraft/icons/upgrade-sharp-eyes.webp') as ImageSourcePropType;
const ART_ICONS_UPGRADE_TOUGH_HIDE = require('../../assets/papercraft/icons/upgrade-tough-hide.webp') as ImageSourcePropType;
const ART_MAP_ICON_CAMPFIRE = require('../../assets/papercraft/map-icon-campfire.webp') as ImageSourcePropType;
const ART_MAP_ICON_CHEST = require('../../assets/papercraft/map-icon-chest.webp') as ImageSourcePropType;
const ART_MAP_ICON_COINS = require('../../assets/papercraft/map-icon-coins.webp') as ImageSourcePropType;
const ART_MAP_ICON_GUIDE = require('../../assets/papercraft/map-icon-guide.webp') as ImageSourcePropType;
const ART_MAP_ICON_LOCK = require('../../assets/papercraft/map-icon-lock.webp') as ImageSourcePropType;
const ART_MAP_ICON_QUESTION = require('../../assets/papercraft/map-icon-question.webp') as ImageSourcePropType;
const ART_MAP_ICON_STAR = require('../../assets/papercraft/map-icon-star.webp') as ImageSourcePropType;
const ART_PASSIVES_BIG_SCOOP = require('../../assets/papercraft/passives/big_scoop.webp') as ImageSourcePropType;
const ART_PASSIVES_COILED_AMBUSH = require('../../assets/papercraft/passives/coiled_ambush.webp') as ImageSourcePropType;
const ART_PASSIVES_COUNTERFEIT_STAMP = require('../../assets/papercraft/passives/counterfeit_stamp.webp') as ImageSourcePropType;
const ART_PASSIVES_CRUCIBLE_BLAZE = require('../../assets/papercraft/passives/crucible_blaze.webp') as ImageSourcePropType;
const ART_PASSIVES_DEEP_FREEZE = require('../../assets/papercraft/passives/deep_freeze.webp') as ImageSourcePropType;
const ART_PASSIVES_FETCH = require('../../assets/papercraft/passives/fetch.webp') as ImageSourcePropType;
const ART_PASSIVES_FOUR_FOUR_POCKET = require('../../assets/papercraft/passives/four_four_pocket.webp') as ImageSourcePropType;
const ART_PASSIVES_FROG_SPECTRUM_CASCADE = require('../../assets/papercraft/passives/frog_spectrum_cascade.webp') as ImageSourcePropType;
const ART_PASSIVES_LIVING_MONUMENT = require('../../assets/papercraft/passives/living_monument.webp') as ImageSourcePropType;
const ART_PASSIVES_THICK_HIDE = require('../../assets/papercraft/passives/thick_hide.webp') as ImageSourcePropType;
const ART_PASSIVES_THIRD_CARD_CROWN = require('../../assets/papercraft/passives/third_card_crown.webp') as ImageSourcePropType;
const ART_PASSIVES_THREE_SHELL_FINALE = require('../../assets/papercraft/passives/three_shell_finale.webp') as ImageSourcePropType;
const ART_PASSIVES_VOLTAIC_STORM = require('../../assets/papercraft/passives/voltaic_storm.webp') as ImageSourcePropType;
const ART_PASSIVES_ZOOMIES = require('../../assets/papercraft/passives/zoomies.webp') as ImageSourcePropType;
const ART_SUMMIT_ICON_SKULL = require('../../assets/papercraft/summit-icon-skull.webp') as ImageSourcePropType;
const ART_WEAPONS_AMPLIFIER_COIL = require('../../assets/papercraft/weapons/amplifier-coil.webp') as ImageSourcePropType;
const ART_WEAPONS_BLAST_POWDER = require('../../assets/papercraft/weapons/blast-powder.webp') as ImageSourcePropType;
const ART_WEAPONS_BOUNTY_POSTER = require('../../assets/papercraft/weapons/bounty-poster.webp') as ImageSourcePropType;
const ART_WEAPONS_CASCADE_CORE = require('../../assets/papercraft/weapons/cascade-core.webp') as ImageSourcePropType;
const ART_WEAPONS_CATALYST_PRISM = require('../../assets/papercraft/weapons/catalyst-prism.webp') as ImageSourcePropType;
const ART_WEAPONS_CHAIN_GANG = require('../../assets/papercraft/weapons/chain-gang.webp') as ImageSourcePropType;
const ART_WEAPONS_CHAOS_SHARD = require('../../assets/papercraft/weapons/chaos-shard.webp') as ImageSourcePropType;
const ART_WEAPONS_CLARITY_LENS = require('../../assets/papercraft/weapons/clarity-lens.webp') as ImageSourcePropType;
const ART_WEAPONS_CLONE_MIRROR = require('../../assets/papercraft/weapons/clone-mirror.webp') as ImageSourcePropType;
const ART_WEAPONS_COLLECTORS_ALBUM = require('../../assets/papercraft/weapons/collectors-album.webp') as ImageSourcePropType;
const ART_WEAPONS_CONNECTOR = require('../../assets/papercraft/weapons/connector.webp') as ImageSourcePropType;
const ART_WEAPONS_CRYSTAL_ORB = require('../../assets/papercraft/weapons/crystal-orb.webp') as ImageSourcePropType;
const ART_WEAPONS_CURSED_IDOL = require('../../assets/papercraft/weapons/cursed-idol.webp') as ImageSourcePropType;
const ART_WEAPONS_DECOY = require('../../assets/papercraft/weapons/decoy.webp') as ImageSourcePropType;
const ART_WEAPONS_DEVILS_BARGAIN = require('../../assets/papercraft/weapons/devils-bargain.webp') as ImageSourcePropType;
const ART_WEAPONS_ECHO_CHAMBER = require('../../assets/papercraft/weapons/echo-chamber.webp') as ImageSourcePropType;
const ART_WEAPONS_ENCORE_MASK = require('../../assets/papercraft/weapons/encore-mask.webp') as ImageSourcePropType;
const ART_WEAPONS_FIELD_STONE = require('../../assets/papercraft/weapons/field-stone.webp') as ImageSourcePropType;
const ART_WEAPONS_FLINT_SPARK = require('../../assets/papercraft/weapons/flint-spark.webp') as ImageSourcePropType;
const ART_WEAPONS_FOG_LANTERN = require('../../assets/papercraft/weapons/fog-lantern.webp') as ImageSourcePropType;
const ART_WEAPONS_FORTUNES_BLESSING = require('../../assets/papercraft/weapons/fortunes-blessing.webp') as ImageSourcePropType;
const ART_WEAPONS_GLASS_SWORD = require('../../assets/papercraft/weapons/glass-sword.webp') as ImageSourcePropType;
const ART_WEAPONS_GREEDY_CHEST = require('../../assets/papercraft/weapons/greedy-chest.webp') as ImageSourcePropType;
const ART_WEAPONS_GROWTH_SEED = require('../../assets/papercraft/weapons/growth-seed.webp') as ImageSourcePropType;
const ART_WEAPONS_HOT_POTATO = require('../../assets/papercraft/weapons/hot-potato.webp') as ImageSourcePropType;
const ART_WEAPONS_ICE_BLOCK = require('../../assets/papercraft/weapons/ice-block.webp') as ImageSourcePropType;
const ART_WEAPONS_LIFE_VESSEL = require('../../assets/papercraft/weapons/life-vessel.webp') as ImageSourcePropType;
const ART_WEAPONS_LONG_FUSE = require('../../assets/papercraft/weapons/long-fuse.webp') as ImageSourcePropType;
const ART_WEAPONS_MAGNET = require('../../assets/papercraft/weapons/magnet.webp') as ImageSourcePropType;
const ART_WEAPONS_MIRROR_SHARD = require('../../assets/papercraft/weapons/mirror-shard.webp') as ImageSourcePropType;
const ART_WEAPONS_MIRROR_SPLITTER = require('../../assets/papercraft/weapons/mirror-splitter.webp') as ImageSourcePropType;
const ART_WEAPONS_NEURAL_NETWORK = require('../../assets/papercraft/weapons/neural-network.webp') as ImageSourcePropType;
const ART_WEAPONS_ODD_ONE_OUT = require('../../assets/papercraft/weapons/odd-one-out.webp') as ImageSourcePropType;
const ART_WEAPONS_PINATA = require('../../assets/papercraft/weapons/pinata.webp') as ImageSourcePropType;
const ART_WEAPONS_PRISMATIC_RAY = require('../../assets/papercraft/weapons/prismatic-ray.webp') as ImageSourcePropType;
const ART_WEAPONS_PROXIMITY_MINE = require('../../assets/papercraft/weapons/proximity-mine.webp') as ImageSourcePropType;
const ART_WEAPONS_RAINBOW_CHARM = require('../../assets/papercraft/weapons/rainbow-charm.webp') as ImageSourcePropType;
const ART_WEAPONS_RALLY_HORN = require('../../assets/papercraft/weapons/rally-horn.webp') as ImageSourcePropType;
const ART_WEAPONS_REVENGE_LINKER = require('../../assets/papercraft/weapons/revenge-linker.webp') as ImageSourcePropType;
const ART_WEAPONS_RUST = require('../../assets/papercraft/weapons/rust.webp') as ImageSourcePropType;
const ART_WEAPONS_SNOWBALL = require('../../assets/papercraft/weapons/snowball.webp') as ImageSourcePropType;
const ART_WEAPONS_SOUL_HARVEST = require('../../assets/papercraft/weapons/soul-harvest.webp') as ImageSourcePropType;
const ART_WEAPONS_TAR_PIT = require('../../assets/papercraft/weapons/tar-pit.webp') as ImageSourcePropType;
const ART_WEAPONS_TEMPORAL_RIFT = require('../../assets/papercraft/weapons/temporal-rift.webp') as ImageSourcePropType;
const ART_WEAPONS_THORN_BUSH = require('../../assets/papercraft/weapons/thorn-bush.webp') as ImageSourcePropType;
const ART_WEAPONS_TIGHTROPE = require('../../assets/papercraft/weapons/tightrope.webp') as ImageSourcePropType;
const ART_WEAPONS_TWIN_SEED = require('../../assets/papercraft/weapons/twin-seed.webp') as ImageSourcePropType;
const ART_WEAPONS_UNDERSTUDY = require('../../assets/papercraft/weapons/understudy.webp') as ImageSourcePropType;
const ART_WEAPONS_WAR_DRUM = require('../../assets/papercraft/weapons/war-drum.webp') as ImageSourcePropType;
const ART_WEAPONS_WEB_WEAVER = require('../../assets/papercraft/weapons/web-weaver.webp') as ImageSourcePropType;
const ART_WEAPONS_WILD_CARD = require('../../assets/papercraft/weapons/wild-card.webp') as ImageSourcePropType;
const ART_WEAPONS_CARD_LASSO = require('../../assets/papercraft/weapons/card-lasso.webp') as ImageSourcePropType;
const ART_WEAPONS_BOWLING_BALL = require('../../assets/papercraft/weapons/bowling-ball.webp') as ImageSourcePropType;
const ART_WEAPONS_BOARD_PENDULUM = require('../../assets/papercraft/weapons/board-pendulum.webp') as ImageSourcePropType;
const ART_WEAPONS_LONG_SHOT = require('../../assets/papercraft/weapons/long-shot.webp') as ImageSourcePropType;
const ART_WEAPONS_BINGO_CARD = require('../../assets/papercraft/weapons/bingo-card.webp') as ImageSourcePropType;
const ART_WEAPONS_FALLING_TILES = require('../../assets/papercraft/weapons/falling-tiles.webp') as ImageSourcePropType;
const ART_WEAPONS_TRASH_COMPACTOR = require('../../assets/papercraft/weapons/trash-compactor.webp') as ImageSourcePropType;
const ART_WEAPONS_GIANT_CARD = require('../../assets/papercraft/weapons/giant-card.webp') as ImageSourcePropType;
const ART_WEAPONS_PAINT_ROLLER = require('../../assets/papercraft/weapons/paint-roller.webp') as ImageSourcePropType;
const ART_WEAPONS_NEAT_FREAK = require('../../assets/papercraft/weapons/neat-freak.webp') as ImageSourcePropType;
const ART_WEAPONS_KEYSTONE_CROWN = require('../../assets/papercraft/weapons/keystone-crown.webp') as ImageSourcePropType;
const ART_WEAPONS_GOLDEN_GOOSE = require('../../assets/papercraft/weapons/golden-goose.webp') as ImageSourcePropType;
const ART_ITEMS_PIGGY_NEST = require('../../assets/papercraft/items/piggy-nest.webp') as ImageSourcePropType;

// Icon registry: maps canonical IconName keys to Nano Banana 3 papercraft WebP stickers
// (or the Discord brand SVG for `discord-symbol`).
// TypeScript and `npm run validate:icons` enforce every key resolves to a real asset on disk.
const ICON_REGISTRY = {
  'lorc/cat': ART_ICONS_CRITTER_CAT,
  'caro-asercion/fox': ART_ICONS_CRITTER_BEAST,
  'delapouite/sitting-dog': ART_PASSIVES_FETCH,
  'delapouite/penguin': ART_PASSIVES_DEEP_FREEZE,
  'delapouite/panda': ART_PASSIVES_THICK_HIDE,
  'caro-asercion/axolotl': ART_PASSIVES_BIG_SCOOP,
  'delapouite/eating-pelican': ART_ICONS_CRITTER_BIRD,
  'caro-asercion/badger': ART_ICONS_CRITTER_PAW,
  'caro-asercion/barn-owl': ART_ICONS_CRITTER_BIRD,
  'caro-asercion/hedgehog': ART_ICONS_CRITTER_BEAST,
  'caro-asercion/sloth': ART_PASSIVES_COILED_AMBUSH,
  'delapouite/tiger-head': ART_PASSIVES_CRUCIBLE_BLAZE,
  'lorc/pig-face': ART_WEAPONS_FORTUNES_BLESSING,
  'ui/platypus': ART_PASSIVES_THREE_SHELL_FINALE,
  'caro-asercion/capybara': ART_PASSIVES_VOLTAIC_STORM,
  'delapouite/jumping-dog': ART_PASSIVES_ZOOMIES,
  'lorc/jellyfish': ART_ICONS_CRITTER_AQUATIC,
  'lorc/snake': ART_ICONS_CRITTER_DRAGON,
  'delapouite/mammoth': ART_ICONS_CRITTER_BEAST,
  'delapouite/rabbit': ART_PASSIVES_FOUR_FOUR_POCKET,
  'lorc/vulture': ART_ICONS_CRITTER_BIRD,
  'lorc/crab': ART_ICONS_CRITTER_AQUATIC,
  'lorc/evil-bat': ART_ICONS_CRITTER_BIRD,
  'lorc/bee': ART_ICONS_CRITTER_BIRD,
  'lorc/frog': ART_ICONS_CRITTER_AQUATIC,
  'lorc/mouse': ART_ICONS_CRITTER_BEAST,
  'delapouite/ermine': ART_ICONS_CRITTER_BEAST,
  'delapouite/squirrel': ART_ICONS_CRITTER_BEAST,
  'lorc/wolf-head': ART_ICONS_CRITTER_BEAST,
  'lorc/raven': ART_ICONS_CRITTER_BIRD,
  'lorc/swan': ART_ICONS_CRITTER_BIRD,
  'lorc/scorpion': ART_ICONS_UI_CLAW_SLASHES,
  'caro-asercion/mole': ART_ICONS_CRITTER_BEAST,
  'delapouite/raccoon-head': ART_PASSIVES_COUNTERFEIT_STAMP,
  'lorc/uncertainty': ART_MAP_ICON_QUESTION,
  'carl-olsen/spider-face': ART_WEAPONS_WEB_WEAVER,
  'lorc/turtle': ART_PASSIVES_LIVING_MONUMENT,
  'lorc/turtle-shell': ART_ICONS_UPGRADE_TOUGH_HIDE,
  'darkzaitzev/chameleon-glyph': ART_ICONS_CRITTER_DRAGON,
  'lorc/monkey': ART_PASSIVES_THIRD_CARD_CROWN,
  'caro-asercion/boar': ART_ICONS_CRITTER_BEAST,
  'caro-asercion/hyena-head': ART_ICONS_CRITTER_BEAST,
  'lorc/shark-jaws': ART_ICONS_CRITTER_AQUATIC,
  'lorc/hawk-emblem': ART_ICONS_CRITTER_BIRD,
  'skoll/cobra': ART_ICONS_CRITTER_DRAGON,
  'lorc/direwolf': ART_ICONS_CRITTER_BEAST,
  'delapouite/eagle-head': ART_ICONS_CRITTER_BIRD,
  'lorc/boar-tusks': ART_ICONS_CRITTER_BEAST,
  'lorc/beast-eye': ART_ICONS_UI_THIRD_EYE,
  'sparker/bear-face': ART_ICONS_CRITTER_PAW,
  'delapouite/beaver': ART_ICONS_CRITTER_BEAST,
  'lorc/wolverine-claws': ART_ICONS_UI_CLAW_SLASHES,
  'lorc/octopus': ART_ICONS_CRITTER_AQUATIC,
  'lorc/bestial-fangs': ART_ICONS_UI_CLAW_SLASHES,
  'lorc/cyclops': ART_ICONS_CRITTER_SKULL_BOSS,
  'caro-asercion/goblin': ART_ICONS_CRITTER_SKULL_BOSS,
  'delapouite/golem-head': ART_ICONS_UI_STONE_PILE,
  'lorc/imp': ART_ICONS_CRITTER_SKULL_BOSS,
  'delapouite/ant': ART_ICONS_CRITTER_BEAST,
  'delapouite/giant-squid': ART_ICONS_CRITTER_AQUATIC,
  'caro-asercion/porcupine': ART_ICONS_CRITTER_BEAST,
  'delapouite/tapir': ART_ICONS_CRITTER_BEAST,
  'lorc/dragon-head': ART_ICONS_CRITTER_DRAGON,
  'lorc/hydra': ART_ICONS_CRITTER_DRAGON,
  'delapouite/kraken-tentacle': ART_ICONS_CRITTER_AQUATIC,
  'lorc/grim-reaper': ART_ICONS_CRITTER_SKULL_BOSS,
  'lorc/daemon-skull': ART_ICONS_CRITTER_SKULL_BOSS,
  'delapouite/bamboo': ART_ICONS_UI_BAMBOO,
  'delapouite/stone-pile': ART_ICONS_UI_STONE_PILE,
  'lorc/claw-slashes': ART_ICONS_UI_CLAW_SLASHES,
  'lorc/field': ART_WEAPONS_FIELD_STONE,
  'lorc/mirror-mirror': ART_WEAPONS_MIRROR_SPLITTER,
  'lorc/light-bulb': ART_ICONS_UPGRADE_SHARP_EYES,
  'lorc/clover': ART_ICONS_UPGRADE_SECOND_WIND,
  'lorc/snowflake-1': ART_ICONS_UI_SNOWFLAKE,
  'lorc/archery-target': ART_ICONS_SYN_BULLSEYE,
  'lorc/target-dummy': ART_ICONS_UI_TARGET_DUMMY,
  'delapouite/speedometer': ART_ICONS_UI_STOPWATCH,
  'lorc/open-book': ART_MAP_ICON_GUIDE,
  'lorc/crown-coin': ART_MAP_ICON_COINS,
  'lorc/return-arrow': ART_ICONS_SYN_RECYCLE,
  'lorc/feather': ART_ICONS_UI_FEATHER,
  'lorc/diamond-hard': ART_ICONS_SYN_GEMS,
  'lorc/brain': ART_WEAPONS_NEURAL_NETWORK,
  'lorc/heart-inside': ART_ICONS_UI_HEART,
  'lorc/cash': ART_MAP_ICON_COINS,
  'lorc/flat-star': ART_MAP_ICON_STAR,
  'lorc/crossed-swords': ART_HOME_ICON_SWORDS,
  'lorc/gems': ART_ICONS_SYN_GEMS,
  'lorc/cycle': ART_ICONS_SYN_RECYCLE,
  'delapouite/card-exchange': ART_ICONS_UI_CARD_EXCHANGE,
  'lorc/campfire': ART_MAP_ICON_CAMPFIRE,
  'lorc/bright-explosion': ART_ICONS_UI_EXPLOSION,
  'lorc/fist': ART_ICONS_UPGRADE_HEAVY_HITTER,
  'lorc/hourglass': ART_ICONS_UPGRADE_HOURGLASS,
  'lorc/stopwatch': ART_ICONS_UI_STOPWATCH,
  'lorc/recycle': ART_ICONS_SYN_RECYCLE,
  'lorc/time-bomb': ART_WEAPONS_BLAST_POWDER,
  'skoll/bullseye': ART_ICONS_SYN_BULLSEYE,
  'lorc/sheikah-eye': ART_ICONS_UI_THIRD_EYE,
  'lorc/floating-crystal': ART_ICONS_UI_CRYSTAL_SHINE,
  'lorc/crystal-shine': ART_ICONS_UI_CRYSTAL_SHINE,
  'lorc/laser-warning': ART_ICONS_UI_WARNING,
  'lorc/shining-heart': ART_ICONS_UI_HEART,
  'lorc/chained-arrow-heads': ART_WEAPONS_REVENGE_LINKER,
  'lorc/echo-ripples': ART_WEAPONS_ECHO_CHAMBER,
  'lorc/lightning-branches': ART_ICONS_UI_LIGHTNING,
  'lorc/lightning-helix': ART_ICONS_SYN_BOLT,
  'lorc/time-trap': ART_WEAPONS_TEMPORAL_RIFT,
  'lorc/death-note': ART_ICONS_UI_SCROLL,
  'lorc/fire-ring': ART_ICONS_UI_FIREBALL,
  'lorc/bookmarklet': ART_ICONS_UI_SCROLL,
  'lorc/angel-outfit': ART_ICONS_UI_FEATHER,
  'lorc/crystal-wand': ART_ICONS_UI_CRYSTAL_WAND,
  'lorc/broken-heart': ART_ICONS_UI_BROKEN_HEART,
  'lorc/fireball': ART_ICONS_UI_FIREBALL,
  'lorc/heart-bottle': ART_WEAPONS_LIFE_VESSEL,
  'delapouite/coins-pile': ART_MAP_ICON_COINS,
  'lorc/laser-blast': ART_WEAPONS_PRISMATIC_RAY,
  'lorc/stone-block': ART_WEAPONS_FIELD_STONE,
  'lorc/big-wave': ART_ICONS_UI_WAVE,
  'lorc/crystal-ball': ART_WEAPONS_CRYSTAL_ORB,
  'lorc/flowers': ART_ICONS_UI_ROSE,
  'lorc/cracked-ball-dunk': ART_ICONS_UI_STONE_PILE,
  'lorc/padlock': ART_MAP_ICON_LOCK,
  'lorc/gear-hammer': ART_ICONS_UNLOCK_WORKSHOP,
  'delapouite/sound-on': ART_ICONS_UI_SOUND_ON,
  'lorc/third-eye': ART_ICONS_UI_THIRD_EYE,
  'discord-symbol': DiscordSymbol,
  'trioevo/honey-drop': ART_ICONS_UI_HONEY_DROP,
  'trioevo/oil-spill': ART_ICONS_UI_OIL_SPILL,
  'trioevo/piggy-nest': ART_ITEMS_PIGGY_NEST,
  'trioevo/proximity-mine': ART_WEAPONS_PROXIMITY_MINE,
  'trioevo/twin-seed': ART_WEAPONS_TWIN_SEED,
  'lorc/sword-clash': ART_ICONS_UI_SWORD_CLASH,
  'lorc/checked-shield': ART_ICONS_UI_SHIELD_CHECK,
  'lorc/cross-mark': ART_ICONS_UI_CROSS_MARK,
  'lorc/trophy': ART_HUB_LB_TROPHY,
  'lorc/rainbow-star': ART_WEAPONS_RAINBOW_CHARM,
  'lorc/radar-sweep': ART_ICONS_SYN_BULLSEYE,
  'lorc/skull-crack': ART_SUMMIT_ICON_SKULL,
  'lorc/chained-heart': ART_ICONS_UI_CHAINED_HEART,
  'lorc/broken-heart-zone': ART_ICONS_UI_BROKEN_HEART,
  'lorc/cobweb': ART_WEAPONS_WEB_WEAVER,
  'lorc/linked-rings': ART_WEAPONS_CONNECTOR,
  'lorc/brainstorm': ART_WEAPONS_NEURAL_NETWORK,
  'lorc/tree-branch': ART_ICONS_SYN_TREE_BRANCH,
  'delapouite/plain-arrow': ART_ICONS_UI_UPGRADE_ARROW,
  'delapouite/pinata': ART_WEAPONS_PINATA,
  'lorc/wolf-trap': ART_ICONS_UI_WOLF_TRAP,
  'delapouite/drum': ART_WEAPONS_WAR_DRUM,
  'lorc/hunting-horn': ART_WEAPONS_RALLY_HORN,
  'lorc/tesla-coil': ART_WEAPONS_AMPLIFIER_COIL,
  'delapouite/prism': ART_WEAPONS_CATALYST_PRISM,
  'lorc/magnifying-glass': ART_WEAPONS_CLARITY_LENS,
  'lorc/belt-buckles': ART_ICONS_UNLOCK_WEAPON_BELT,
  'caro-asercion/tarot-10-wheel-of-fortune': ART_WEAPONS_FORTUNES_BLESSING,
  'lorc/fizzing-flask': ART_ICONS_UNLOCK_EVOLUTION_LAB,
  'lorc/mountaintop': ART_HOME_ICON_SUMMIT,
  'delapouite/falling-star': ART_ICONS_SYN_SPARKLES,
  'lorc/comet-spark': ART_ICONS_SYN_SPARKLES,
  'lorc/scythe': ART_WEAPONS_SOUL_HARVEST,
  'delapouite/fire-gem': ART_WEAPONS_CASCADE_CORE,
  'delapouite/angry-eyes': ART_ICONS_UI_THIRD_EYE,
  'delapouite/backward-time': ART_ICONS_SYN_RECYCLE,
  'delapouite/barrel': ART_WEAPONS_BLAST_POWDER,
  'delapouite/beam-satellite': ART_ICONS_UI_CLOCKWORK,
  'delapouite/bird-cage': ART_ICONS_UI_BIRD_CAGE,
  'delapouite/book-pile': ART_MAP_ICON_GUIDE,
  'delapouite/boomerang': ART_ICONS_UI_BOOMERANG,
  'delapouite/broom': ART_WEAPONS_NEAT_FREAK,
  'delapouite/burning-forest': ART_ICONS_UI_FIREBALL,
  'delapouite/church': ART_ICONS_UI_LIGHTHOUSE,
  'delapouite/dynamite': ART_WEAPONS_LONG_FUSE,
  'delapouite/eye-target': ART_ICONS_SYN_BULLSEYE,
  'delapouite/flag-objective': ART_ICONS_UI_TICKET,
  'delapouite/flower-emblem': ART_ICONS_UI_ROSE,
  'delapouite/galaxy': ART_ICONS_UI_MOON,
  'delapouite/graduate-cap': ART_ICONS_UI_FEDORA_MASK,
  'delapouite/harp': ART_ICONS_UI_HARP,
  'delapouite/idea': ART_ICONS_UPGRADE_SHARP_EYES,
  'delapouite/lighthouse': ART_ICONS_UI_LIGHTHOUSE,
  'delapouite/locked-box': ART_MAP_ICON_CHEST,
  'delapouite/metronome': ART_PASSIVES_FOUR_FOUR_POCKET,
  'delapouite/moon-bats': ART_ICONS_UI_MOON,
  'delapouite/moon-orbit': ART_ICONS_UI_MOON,
  'delapouite/mountain-cave': ART_HOME_ICON_SUMMIT,
  'delapouite/rolling-dices': ART_ICONS_SYN_DICE,
  'delapouite/rope-coil': ART_WEAPONS_TIGHTROPE,
  'delapouite/scroll-quill': ART_ICONS_UI_SCROLL,
  'delapouite/sparkles': ART_ICONS_SYN_SPARKLES,
  'delapouite/stack': ART_ICONS_SYN_CUBES,
  'delapouite/star-formation': ART_ICONS_SYN_SPARKLES,
  'delapouite/stone-wall': ART_ICONS_UI_STONE_PILE,
  'delapouite/sunflower': ART_ICONS_UI_SUN,
  'delapouite/temple-gate': ART_ICONS_UNLOCK_SECRET_PATH,
  'delapouite/time-synchronization': ART_ICONS_SYN_RECYCLE,
  'delapouite/torch': ART_ICONS_UI_CANDLE,
  'delapouite/trumpet-flag': ART_ICONS_UI_TICKET,
  'delapouite/two-coins': ART_MAP_ICON_COINS,
  'delapouite/well': ART_WEAPONS_LIFE_VESSEL,
  'delapouite/yin-yang': ART_ICONS_UI_YIN_YANG,
  'lorc/anvil': ART_ICONS_UI_ANVIL,
  'lorc/beam-wake': ART_WEAPONS_PRISMATIC_RAY,
  'lorc/bleeding-heart': ART_ICONS_UI_BROKEN_HEART,
  'lorc/body-swapping': ART_ICONS_UI_CARD_EXCHANGE,
  'lorc/bombing-run': ART_ICONS_UI_EXPLOSION,
  'lorc/book-cover': ART_MAP_ICON_GUIDE,
  'lorc/bouncing-sword': ART_WEAPONS_CHAOS_SHARD,
  'lorc/broken-shield': ART_ICONS_UI_BROKEN_SHIELD,
  'lorc/burning-book': ART_MAP_ICON_GUIDE,
  'lorc/burning-eye': ART_ICONS_UI_THIRD_EYE,
  'lorc/burning-passion': ART_ICONS_UI_FIREBALL,
  'lorc/candle-flame': ART_ICONS_UI_CANDLE,
  'lorc/circuitry': ART_ICONS_UI_CLOCKWORK,
  'lorc/clockwork': ART_ICONS_UI_CLOCKWORK,
  'lorc/compass': ART_ICONS_UI_COMPASS,
  'lorc/crown': ART_ICONS_UI_CROWN,
  'lorc/crystal-bars': ART_ICONS_UI_CRYSTAL_SHINE,
  'lorc/crystal-growth': ART_ICONS_UI_CRYSTAL_SHINE,
  'lorc/domino-mask': ART_ICONS_UI_FEDORA_MASK,
  'lorc/drama-masks': ART_WEAPONS_ENCORE_MASK,
  'lorc/empty-hourglass': ART_ICONS_UPGRADE_HOURGLASS,
  'lorc/evil-book': ART_MAP_ICON_GUIDE,
  'lorc/eye-shield': ART_ICONS_UI_SHIELD_REFLECT,
  'lorc/eyeball': ART_ICONS_UI_THIRD_EYE,
  'lorc/fire-shield': ART_ICONS_UI_SHIELD_CHECK,
  'lorc/flame-spin': ART_ICONS_UI_FIREBALL,
  'lorc/flame-tunnel': ART_ICONS_UI_FIREBALL,
  'lorc/flower-pot': ART_ICONS_UI_ROSE,
  'lorc/flower-twirl': ART_ICONS_UI_ROSE,
  'lorc/frozen-orb': ART_ICONS_UI_SNOWFLAKE,
  'lorc/gem-chain': ART_WEAPONS_CHAIN_GANG,
  'lorc/gem-pendant': ART_ICONS_SYN_GEMS,
  'lorc/ghost': ART_ICONS_UI_GHOST,
  'lorc/glass-heart': ART_ICONS_UI_BROKEN_HEART,
  'lorc/gold-scarab': ART_ICONS_UI_GOLD_BAR,
  'lorc/guillotine': ART_SUMMIT_ICON_SKULL,
  'lorc/heart-organ': ART_ICONS_UI_HEART,
  'lorc/laser-precision': ART_WEAPONS_PRISMATIC_RAY,
  'lorc/lightning-arc': ART_ICONS_UI_LIGHTNING,
  'lorc/locked-chest': ART_MAP_ICON_CHEST,
  'lorc/magic-portal': ART_WEAPONS_TEMPORAL_RIFT,
  'lorc/meditation': ART_ICONS_UI_YIN_YANG,
  'lorc/molecule': ART_ICONS_UI_CLOCKWORK,
  'lorc/moon': ART_ICONS_UI_MOON,
  'lorc/oak': ART_ICONS_SYN_TREE_BRANCH,
  'lorc/poker-hand': ART_ICONS_UI_CARD_EXCHANGE,
  'lorc/power-lightning': ART_ICONS_UI_LIGHTNING,
  'lorc/processor': ART_WEAPONS_NEURAL_NETWORK,
  'lorc/psychic-waves': ART_WEAPONS_NEURAL_NETWORK,
  'lorc/resonance': ART_ICONS_UI_SOUND_ON,
  'lorc/sands-of-time': ART_ICONS_UPGRADE_HOURGLASS,
  'lorc/satellite': ART_ICONS_UI_CLOCKWORK,
  'lorc/scroll-unfurled': ART_ICONS_UI_SCROLL,
  'lorc/sewing-needle': ART_WEAPONS_CARD_LASSO,
  'lorc/shattered-glass': ART_WEAPONS_MIRROR_SHARD,
  'lorc/shield-reflect': ART_ICONS_UI_SHIELD_REFLECT,
  'lorc/shouting': ART_ICONS_UI_SOUND_ON,
  'lorc/smoking-orb': ART_ICONS_UI_FLUFFY_CLOUD,
  'lorc/sonic-boom': ART_ICONS_UI_SOUND_ON,
  'lorc/sonic-shout': ART_ICONS_UI_SOUND_ON,
  'lorc/spark-spirit': ART_ICONS_UI_CRYSTAL_WAND,
  'lorc/sparky-bomb': ART_WEAPONS_BLAST_POWDER,
  'lorc/spectacle-lenses': ART_WEAPONS_CLARITY_LENS,
  'lorc/spider-web': ART_WEAPONS_WEB_WEAVER,
  'lorc/spiked-halo': ART_ICONS_UI_CROWN,
  'lorc/spiral-arrow': ART_WEAPONS_CHAOS_SHARD,
  'lorc/sprout': ART_WEAPONS_GROWTH_SEED,
  'lorc/star-swirl': ART_ICONS_SYN_SPARKLES,
  'lorc/stone-sphere': ART_ICONS_UI_STONE_PILE,
  'lorc/stone-tablet': ART_ICONS_UI_STONE_PILE,
  'lorc/sun': ART_ICONS_UI_SUN,
  'lorc/sunrise': ART_ICONS_UI_SUN,
  'lorc/swap-bag': ART_ICONS_UNLOCK_COIN_PURSE,
  'lorc/thunder-struck': ART_ICONS_UI_LIGHTNING,
  'lorc/treasure-map': ART_ICONS_UNLOCK_SECRET_PATH,
  'lorc/vine-flower': ART_ICONS_UI_ROSE,
  'lorc/vine-leaf': ART_WEAPONS_GROWTH_SEED,
  'lorc/vortex': ART_WEAPONS_TEMPORAL_RIFT,
  'sbed/clover-spiked': ART_ICONS_UPGRADE_SECOND_WIND,
  'sbed/electric': ART_ICONS_UI_LIGHTNING,
  'sbed/water-drop': ART_ICONS_UI_WAVE,
  'skoll/burning-skull': ART_SUMMIT_ICON_SKULL,
  'skoll/hearts': ART_ICONS_UI_HEART,
  'skoll/laser-burst': ART_WEAPONS_PRISMATIC_RAY,
  'skoll/pentacle': ART_ICONS_UI_YIN_YANG,
  'skoll/sound-waves': ART_ICONS_UI_SOUND_ON,
  'various-artists/infinity': ART_ICONS_SYN_INFINITY,
  'willdabeast/gold-bar': ART_ICONS_UI_GOLD_BAR,
  'lorc/magnet': ART_WEAPONS_MAGNET,
  'delapouite/wanted-reward': ART_WEAPONS_BOUNTY_POSTER,
  'delapouite/puzzle': ART_WEAPONS_ODD_ONE_OUT,
  'delapouite/devil-mask': ART_WEAPONS_DEVILS_BARGAIN,
  'lorc/snowman': ART_WEAPONS_SNOWBALL,
  'delapouite/post-stamp': ART_WEAPONS_COLLECTORS_ALBUM,
  'delapouite/card-joker': ART_WEAPONS_WILD_CARD,
  'delapouite/gemini': ART_ICONS_UI_CARD_EXCHANGE,
  'lorc/shard-sword': ART_WEAPONS_GLASS_SWORD,
  'lorc/lantern-flame': ART_WEAPONS_FOG_LANTERN,
  'lorc/two-shadows': ART_WEAPONS_UNDERSTUDY,
  'delapouite/theater-curtains': ART_WEAPONS_ENCORE_MASK,
  'delapouite/fog': ART_ICONS_UI_FLUFFY_CLOUD,
  'lorc/magnet-blast': ART_WEAPONS_MAGNET,
  'delapouite/cowboy-holster': ART_WEAPONS_BOUNTY_POSTER,
  'lorc/portal': ART_WEAPONS_TEMPORAL_RIFT,
  'lorc/spectacles': ART_WEAPONS_CLARITY_LENS,
  'zeromancer/heart-minus': ART_ICONS_UI_BROKEN_HEART,
  'lorc/snowing': ART_ICONS_UI_SNOWFLAKE,
  'delapouite/notebook': ART_WEAPONS_COLLECTORS_ALBUM,
  'delapouite/jester-hat': ART_WEAPONS_WILD_CARD,
  'lorc/twin-shell': ART_WEAPONS_CLONE_MIRROR,
  'lorc/anvil-impact': ART_ICONS_UI_ANVIL,
  'delapouite/fog-light': ART_WEAPONS_FOG_LANTERN,
  'delapouite/theater': ART_WEAPONS_ENCORE_MASK,
  'delapouite/ticket': ART_ICONS_UI_TICKET,
  'skoll/evil-eyes': ART_ICONS_UI_THIRD_EYE,
  'lorc/manacles': ART_ICONS_UI_CHAINED_HEART,
  'lorc/rose': ART_ICONS_UI_ROSE,
  'delapouite/amphora': ART_WEAPONS_LIFE_VESSEL,
  'delapouite/swamp': ART_ICONS_UI_HONEY_DROP,
  'lorc/fedora': ART_ICONS_UI_FEDORA_MASK,
  'delapouite/alarm-clock': ART_ICONS_UI_STOPWATCH,
  'delapouite/iceberg': ART_WEAPONS_ICE_BLOCK,
  'skoll/open-treasure-chest': ART_WEAPONS_GREEDY_CHEST,
  'darkzaitzev/acrobatic': ART_WEAPONS_TIGHTROPE,
  'delapouite/fried-eggs': ART_WEAPONS_GOLDEN_GOOSE,
  'delapouite/direction-signs': ART_ICONS_UI_COMPASS,
  'delapouite/metal-detector': ART_WEAPONS_MAGNET,
  'delapouite/pitchfork': ART_WEAPONS_THORN_BUSH,
  'delapouite/prisoner': ART_ICONS_UI_BIRD_CAGE,
  'lorc/water-splash': ART_ICONS_UI_WAVE,
  'delapouite/door': ART_ICONS_UNLOCK_SECRET_PATH,
  'delapouite/stamper': ART_PASSIVES_COUNTERFEIT_STAMP,
  'lorc/angel-wings': ART_ICONS_UI_FEATHER,
  'lorc/crown-of-thorns': ART_WEAPONS_THORN_BUSH,
  'delapouite/matchbox': ART_WEAPONS_FLINT_SPARK,
  'lorc/pine-tree': ART_ICONS_SYN_TREE_BRANCH,
  'quoting/card-pickup': ART_ICONS_UI_CARD_EXCHANGE,
  'lorc/backup': ART_ICONS_UI_GHOST,
  'lorc/double-face-mask': ART_ICONS_UI_FEDORA_MASK,
  'lorc/bowie-knife': ART_ICONS_UI_SWORD_CLASH,
  'darkzaitzev/smoke-bomb': ART_ICONS_UI_FLUFFY_CLOUD,
  'lorc/fluffy-cloud': ART_ICONS_UI_FLUFFY_CLOUD,
  'delapouite/hand-ok': ART_ICONS_UI_THUMB_UP,
  'delapouite/gold-stack': ART_ICONS_UI_GOLD_BAR,
  'lorc/tribal-mask': ART_WEAPONS_CURSED_IDOL,
  'lorc/quicksand': ART_WEAPONS_TAR_PIT,
  'delapouite/flail': ART_WEAPONS_CHAIN_GANG,
  'lorc/thorny-tentacle': ART_WEAPONS_THORN_BUSH,
  'lorc/powder': ART_WEAPONS_BLAST_POWDER,
  'lorc/cursed-star': ART_ICONS_SYN_SPARKLES,
  'lorc/totem-head': ART_WEAPONS_CURSED_IDOL,
  'lorc/crossed-chains': ART_WEAPONS_CHAIN_GANG,
  'lorc/thorny-vine': ART_WEAPONS_THORN_BUSH,
  'delapouite/rusty-sword': ART_WEAPONS_RUST,
  'delapouite/sticky-boot': ART_WEAPONS_TAR_PIT,
  'delapouite/plastic-duck': ART_WEAPONS_DECOY,
  'delapouite/time-dynamite': ART_WEAPONS_LONG_FUSE,
  'lorc/frozen-block': ART_WEAPONS_ICE_BLOCK,
  'lorc/ice-cube': ART_WEAPONS_ICE_BLOCK,
  'delapouite/mimic-chest': ART_WEAPONS_GREEDY_CHEST,
  'delapouite/tightrope': ART_WEAPONS_TIGHTROPE,
  'delapouite/potato': ART_WEAPONS_HOT_POTATO,
  'delapouite/thumb-up': ART_ICONS_UI_THUMB_UP,
  'delapouite/thumb-down': ART_ICONS_UI_THUMB_DOWN,
  'delapouite/chart': ART_ICONS_UI_CHART,
  'delapouite/pie-chart': ART_ICONS_UI_PIE_CHART,
  'ui/back-arrow': ART_ICONS_UI_BACK_ARROW,
  'delapouite/upgrade': ART_ICONS_UI_UPGRADE_ARROW,
  'delapouite/present': ART_ICONS_UI_PRESENT,
  'delapouite/party-popper': ART_ICONS_UI_PARTY_POPPER,
  'skoll/nuclear-bomb': ART_ICONS_UI_EXPLOSION,
  'zeromancer/heart-plus': ART_ICONS_UI_HEART,
  'delapouite/plain-circle': ART_ICONS_SYN_CIRCLE,
  'delapouite/triangle-target': ART_ICONS_SYN_TRIANGLE,
  'delapouite/dice-six-faces-three': ART_ICONS_SYN_DICE,
  'lorc/cubes': ART_ICONS_SYN_CUBES,
  'lorc/layered-armor': ART_ICONS_UPGRADE_TOUGH_HIDE,
  'delapouite/palette': ART_ICONS_SYN_PALETTE,
  'delapouite/lasso': ART_WEAPONS_CARD_LASSO,
  'delapouite/bowling-strike': ART_WEAPONS_BOWLING_BALL,
  'delapouite/pendulum-swing': ART_WEAPONS_BOARD_PENDULUM,
  'delapouite/spyglass': ART_WEAPONS_LONG_SHOT,
  'delapouite/bingo': ART_WEAPONS_BINGO_CARD,
  'delapouite/falling-blocks': ART_WEAPONS_FALLING_TILES,
  'delapouite/crusher': ART_WEAPONS_TRASH_COMPACTOR,
  'delapouite/giant-card': ART_WEAPONS_GIANT_CARD,
  'delapouite/paint-roller': ART_WEAPONS_PAINT_ROLLER,
  'delapouite/feather-duster': ART_WEAPONS_NEAT_FREAK,
  'delapouite/polar-star': ART_PASSIVES_FROG_SPECTRUM_CASCADE,
  'delapouite/keystone-crown': ART_WEAPONS_KEYSTONE_CROWN,
  'delapouite/golden-egg': ART_WEAPONS_GOLDEN_GOOSE,
} as const satisfies Record<string, ImageSourcePropType | React.FC<SvgProps>>;

// TypeScript union type of all valid icon names - use this for type-safe icon references
export type IconName = keyof typeof ICON_REGISTRY;

const DEFAULT_ICON_COLOR = '#383838';

const HAS_RN_IMAGE =
  typeof Image === 'function' || (typeof Image === 'object' && Image !== null);

const SIZE_STYLE_CACHE = new Map<number, ImageStyle>();
function getCachedBoxStyle(size: number): ImageStyle {
  let cached = SIZE_STYLE_CACHE.get(size);
  if (!cached) {
    cached = { width: size, height: size, flexShrink: 0 };
    if (SIZE_STYLE_CACHE.size < 64) SIZE_STYLE_CACHE.set(size, cached);
  }
  return cached;
}

export type IconColorTreatment =
  | { mode: 'natural' }
  | { mode: 'tint'; color: string }
  | { mode: 'muted'; opacity: number }
  | { mode: 'light-contrast'; color: string }
  | { mode: 'accent'; color: string; haloColor: string; borderColor: string };

interface ParsedRgb {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseCssColor(raw: string): ParsedRgb | null {
  const s = raw.trim().toLowerCase();
  if (!s || s === 'transparent') return null;
  if (s === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  if (s === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return { r, g, b, a };
    }
    return null;
  }
  const rgbaMatch = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (rgbaMatch) {
    return {
      r: Math.min(255, Math.max(0, Number(rgbaMatch[1]))),
      g: Math.min(255, Math.max(0, Number(rgbaMatch[2]))),
      b: Math.min(255, Math.max(0, Number(rgbaMatch[3]))),
      a: rgbaMatch[4] !== undefined ? Math.min(1, Math.max(0, Number(rgbaMatch[4]))) : 1,
    };
  }
  return null;
}

const COLOR_TREATMENT_CACHE = new Map<string, IconColorTreatment>();

/**
 * Resolves how an explicit `color` or `tintColor` should be rendered on a full-color
 * NB3 die-cut papercraft sticker without obliterating its art into a flat blob:
 * - Explicit `tintColor` applies true monochrome silhouette tinting.
 * - Default/neutral dark ink (`#383838`, `PAPER.ink`, black) renders the sticker naturally.
 * - Neutral mid-gray (`#6B7280`, `#94A3B8`) renders a muted cooldown/disabled state.
 * - High-contrast white/cream (`#FFFFFF`, `COLORS.canvasWhite`) adds a crisp light contrast halo.
 * - Vivid semantic accents (`#DC2626`, `#6D28D9`, `#1D4ED8`, `#F59E0B`, etc.) add a contrast-safe
 *   chromatic rim/halo so status cues read unmistakably while preserving the sticker art.
 */
export function resolveIconColorTreatment(
  color?: string,
  tintColor?: string
): IconColorTreatment {
  const trimmedTint = tintColor?.trim();
  if (trimmedTint) {
    return { mode: 'tint', color: trimmedTint };
  }
  const trimmedColor = color?.trim();
  if (!trimmedColor || trimmedColor.toLowerCase() === DEFAULT_ICON_COLOR) {
    return { mode: 'natural' };
  }

  const cached = COLOR_TREATMENT_CACHE.get(trimmedColor);
  if (cached) return cached;

  const rgb = parseCssColor(trimmedColor);
  let treatment: IconColorTreatment = { mode: 'natural' };
  if (rgb && rgb.a > 0.05) {
    const r = rgb.r / 255;
    const g = rgb.g / 255;
    const b = rgb.b / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const sat = max === 0 ? 0 : delta / max;

    if (lum >= 0.85 && sat <= 0.22) {
      treatment = { mode: 'light-contrast', color: trimmedColor };
    } else if ((lum < 0.18 && delta < 0.18) || (sat <= 0.22 && lum < 0.26)) {
      // Neutral/warm dark ink (e.g. PAPER.ink #2B1D14, slate ink #1E293B, black) -> natural sticker
      treatment = { mode: 'natural' };
    } else if (sat <= 0.18 && lum >= 0.26 && lum <= 0.78) {
      // Muted / disabled gray (e.g. #6B7280, #94A3B8)
      treatment = { mode: 'muted', opacity: 0.54 };
    } else {
      treatment = {
        mode: 'accent',
        color: trimmedColor,
        haloColor: `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, 0.22)`,
        borderColor: `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, 0.52)`,
      };
    }
  }

  if (COLOR_TREATMENT_CACHE.size < 128) {
    COLOR_TREATMENT_CACHE.set(trimmedColor, treatment);
  }
  return treatment;
}

interface IconProps {
  /** Icon path like "lorc/crown-coin" or "lorc/cat" */
  name: IconName;
  /** Icon size in pixels (default: 24) */
  size?: number;
  /** Semantic fill/accent color (fill for SVG brand marks; contrast-safe accent/muted cue on NB3 stickers) */
  color?: string;
  /** Optional explicit monochrome silhouette tint applied directly to the icon image */
  tintColor?: string;
  /** Additional styles for the container */
  style?: StyleProp<ViewStyle>;
  /** Optional testID forwarded to the rendered icon root */
  testID?: string;
  /** Retained for API compatibility; NB3 stickers carry their own die-cut paper border */
  noShadow?: boolean;
}

const Icon: React.FC<IconProps> = memo(function Icon({
  name,
  size = 24,
  color = DEFAULT_ICON_COLOR,
  tintColor,
  style,
  testID,
}) {
  const entry = ICON_REGISTRY[name];

  if (!entry) {
    console.warn(`Icon not found in registry: ${name}`);
    return <View testID={testID} style={[{ width: size, height: size }, style]} />;
  }

  if (typeof entry === 'function') {
    const SvgComponent = entry as React.FC<SvgProps>;
    const svgColor = tintColor ?? color;
    return (
      <View testID={testID} style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
        <SvgComponent width={size} height={size} fill={svgColor} color={svgColor} />
      </View>
    );
  }

  if (!HAS_RN_IMAGE) {
    return <View testID={testID} style={[{ width: size, height: size }, style]} />;
  }

  const treatment = resolveIconColorTreatment(color, tintColor);

  // Render die-cut NB3 papercraft WebP sticker directly (12% visual boost at <=18px for die-cut border parity)
  const renderPx = size <= 18 ? Math.round(size * 1.12) : size;
  const baseBox = getCachedBoxStyle(renderPx);
  const isNative = Platform.OS !== 'web';

  let imgStyle: StyleProp<ImageStyle> = baseBox;
  let webFilterStyle: ImageStyle | undefined;
  if (treatment.mode === 'tint') {
    imgStyle = isNative ? [baseBox, { tintColor: treatment.color }] : baseBox;
  } else if (treatment.mode === 'muted') {
    webFilterStyle = isNative
      ? { opacity: treatment.opacity }
      : ({ opacity: treatment.opacity, filter: 'grayscale(0.85)' } as unknown as ImageStyle);
    imgStyle = [baseBox, webFilterStyle];
  } else if (treatment.mode === 'light-contrast' && !isNative) {
    webFilterStyle = { filter: 'drop-shadow(0 0 1.5px rgba(255,255,255,0.88))' } as unknown as ImageStyle;
    imgStyle = [baseBox, webFilterStyle];
  } else if (treatment.mode === 'accent' && !isNative) {
    webFilterStyle = { filter: `drop-shadow(0 0 1.6px ${treatment.color})` } as unknown as ImageStyle;
    imgStyle = [baseBox, webFilterStyle];
  }

  const img = (
    <Nb3ImageWithTint
      testID={!style && renderPx === size && treatment.mode === 'natural' ? testID : undefined}
      source={entry as ImageSourcePropType}
      resizeMode="contain"
      tintColor={treatment.mode === 'tint' ? treatment.color : undefined}
      style={imgStyle}
    />
  );

  if (!style && renderPx === size && treatment.mode === 'natural') {
    return img;
  }

  const accentBadgeStyle: ViewStyle | undefined =
    treatment.mode === 'accent' && isNative
      ? {
          backgroundColor: treatment.haloColor,
          borderColor: treatment.borderColor,
          borderWidth: 1,
          borderRadius: Math.ceil(size / 2),
        }
      : treatment.mode === 'light-contrast' && isNative
        ? {
            backgroundColor: 'rgba(255,255,255,0.22)',
            borderColor: 'rgba(255,255,255,0.55)',
            borderWidth: 1,
            borderRadius: Math.ceil(size / 2),
          }
        : undefined;

  return (
    <View
      testID={testID}
      style={[
        { width: size, height: size, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
        accentBadgeStyle,
        style,
      ]}
    >
      {img}
    </View>
  );
});

export default Icon;
