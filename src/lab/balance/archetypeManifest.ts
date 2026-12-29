/**
 * Canonical 14-Archetype Manifest (`src/lab/balance/archetypeManifest.ts`).
 *
 * Pure TypeScript (zero RN / fs dependencies) single source of truth shared across:
 *  - Gate A (`scripts/validate-summit-peak.ts` static scaling-ladder invariants)
 *  - Gate B (`src/lab/balance/shopReachability.ts` Monte-Carlo shop reachability)
 *  - Gate C (`src/lab/balance/analyzer.ts` + `simBot.ts` paired Ceiling vs Natural-Shop matrix)
 *  - Gate D (`src/lab/analytics.ts` live PostHog `lab_archetype_shares` & `lab_primary_archetype`)
 */
import type { CharacterName } from '@/types';
import { getLabFighterPassive, LAB_RELIC_MAP, LAB_WEAPON_MAP } from '../catalog';
import type { LabAttrId } from '../types';

export type LabArchetypeId =
  | 'lasers'
  | 'explosions'
  | 'fire'
  | 'bolts'
  | 'marks'
  | 'pinata_sticky'
  | 'deck_craft'
  | 'orchard'
  | 'echo'
  | 'crit'
  | 'slot_power'
  | 'links_bounce'
  | 'economy_coins'
  | 'compact_shields';

export interface LabArchetypeLadder {
  readonly weapons: readonly string[];
  /** Non-signature T1/T2 enablers (relics or crafts). */
  readonly enablersT1T2: readonly string[];
  /** Non-signature T2/T3 core scalers (relics or crafts). */
  readonly scalersT2T3: readonly string[];
  /** Non-signature T3/T4 multiplicative keystones (relics). */
  readonly keystonesT3T4: readonly string[];
  /** Cross-archetype converter relics or handcrafted cross-unions. */
  readonly crossConverters: readonly string[];
  /** Economy, tempo, draw, roll, or deck-velocity hooks (relics or crafts). */
  readonly econOrTempo: readonly string[];
}

export interface LabArchetypeSpec {
  readonly id: LabArchetypeId;
  readonly name: string;
  readonly primaryAttrs: readonly LabAttrId[];
  readonly supportAttrs: readonly LabAttrId[];
  readonly nativeHeroes: readonly CharacterName[];
  readonly requiredTrait?: 'color' | 'shape';
  /** Exact 2-weapon core used in Ceiling & Neutral-Pivot runs. */
  readonly coreWeapons: readonly [string, string];
  /** Exact 3-relic core package injected in Ceiling Mode (non-signature). */
  readonly ceilingRelics: readonly [string, string, string];
  /** Optional Floor-1 deck crafts injected in Ceiling Mode (for Deck-Craft / Sticky / Bolts). */
  readonly ceilingCrafts?: readonly string[];
  readonly ladder: LabArchetypeLadder;
  readonly shopTargets: {
    /** Non-signature relics/crafts that make this archetype come online in the shop. */
    readonly coreScalers: readonly string[];
    readonly preferWeapons: readonly string[];
    readonly preferCrafts: readonly string[];
    readonly preferEvoBranch: Readonly<Record<string, 'A' | 'B'>>;
    readonly preferEvoOrder: readonly string[];
  };
}

export const LAB_ARCHETYPE_MANIFEST: readonly LabArchetypeSpec[] = [
  {
    id: 'lasers',
    name: 'Lasers & Rainbows',
    primaryAttrs: ['laser', 'rainbow'],
    supportAttrs: ['prism', 'coins'],
    nativeHeroes: ['Emperor Penguin'],
    requiredTrait: 'color',
    coreWeapons: ['prismatic-ray', 'mirror-splitter'],
    ceilingRelics: ['prism-shard', 'optic-focus', 'pure-optics-rig'],
    ladder: {
      weapons: ['prismatic-ray', 'mirror-splitter', 'prism-compass'],
      enablersT1T2: ['prism-shard', 'laser-mint', 'rainbow-focus'],
      scalersT2T3: ['optic-focus', 'coin-beam', 'laser-mint', 'glass-lance'],
      keystonesT3T4: ['pure-optics-rig', 'chroma-supernova', 'ricochet-prism'],
      crossConverters: ['union-nova-cannon', 'glass-lance', 'ricochet-prism', 'storm-capacitor'],
      econOrTempo: ['laser-mint', 'rainbow-mint', 'coin-beam'],
    },
    shopTargets: {
      coreScalers: ['prism-shard', 'optic-focus', 'pure-optics-rig', 'laser-mint', 'coin-beam', 'rainbow-focus', 'chroma-supernova', 'rainbow-mint', 'glass-lance'],
      preferWeapons: ['prismatic-ray', 'mirror-splitter', 'prism-compass'],
      preferCrafts: ['craft-prism-3', 'craft-glass-6', 'craft-retrigger', 'craft-echo-well'],
      preferEvoBranch: { 'prismatic-ray': 'B', 'mirror-splitter': 'B', 'prism-compass': 'B' },
      preferEvoOrder: ['prismatic-ray', 'mirror-splitter', 'prism-compass'],
    },
  },
  {
    id: 'explosions',
    name: 'Explosions & Blast',
    primaryAttrs: ['blast'],
    supportAttrs: ['fire', 'marks', 'links'],
    nativeHeroes: ['Panda'],
    coreWeapons: ['blast-powder', 'proximity-mine'],
    ceilingRelics: ['copper-coil', 'powder-purse', 'glass-furnace'],
    ladder: {
      weapons: ['blast-powder', 'proximity-mine', 'trash-compactor', 'snowball'],
      enablersT1T2: ['copper-coil', 'cramped-dynamite', 'sticky-shrapnel'],
      scalersT2T3: ['powder-purse', 'inferno-core', 'shrapnel-loom', 'pinball-bombs', 'crit-shrapnel'],
      keystonesT3T4: ['glass-furnace', 'unique-snowball', 'bolt-surge'],
      crossConverters: ['shrapnel-loom', 'inferno-core', 'union-nova-cannon', 'union-confetti-keg'],
      econOrTempo: ['powder-purse', 'smelt-hammer'],
    },
    shopTargets: {
      coreScalers: ['copper-coil', 'cramped-dynamite', 'powder-purse', 'inferno-core', 'shrapnel-loom', 'crit-shrapnel', 'pinball-bombs', 'glass-furnace', 'tar-detonator', 'marked-column'],
      preferWeapons: ['blast-powder', 'proximity-mine', 'trash-compactor', 'card-lasso', 'snowball'],
      preferCrafts: ['craft-powder-3', 'craft-glass-6', 'craft-retrigger', 'craft-echo-well'],
      preferEvoBranch: { 'blast-powder': 'B', 'proximity-mine': 'B', 'trash-compactor': 'B' },
      preferEvoOrder: ['blast-powder', 'proximity-mine', 'trash-compactor'],
    },
  },
  {
    id: 'fire',
    name: 'Fire & Oil Wildfire',
    primaryAttrs: ['fire'],
    supportAttrs: ['blast', 'echo', 'coins'],
    nativeHeroes: ['Ember Tiger'],
    requiredTrait: 'color',
    coreWeapons: ['flint-spark', 'oil-canister'],
    ceilingRelics: ['pyro-mint', 'inferno-core', 'smelters-echo'],
    ladder: {
      weapons: ['flint-spark', 'oil-canister', 'paint-roller'],
      enablersT1T2: ['pyro-mint', 'speed-sparks', 'cramped-dynamite'],
      scalersT2T3: ['gilded-ember', 'inferno-core', 'smelters-echo', 'cramped-dynamite'],
      keystonesT3T4: ['glass-furnace', 'inferno-core', 'smelters-echo'],
      crossConverters: ['inferno-core', 'smelters-echo', 'union-solar-refinery'],
      econOrTempo: ['pyro-mint', 'gilded-ember', 'speed-sparks'],
    },
    shopTargets: {
      coreScalers: ['pyro-mint', 'speed-sparks', 'gilded-ember', 'inferno-core', 'smelters-echo', 'cramped-dynamite', 'glass-furnace'],
      preferWeapons: ['flint-spark', 'oil-canister', 'paint-roller', 'blast-powder'],
      preferCrafts: ['craft-oil-3', 'craft-repaint-8', 'craft-glass-6', 'craft-retrigger'],
      preferEvoBranch: { 'flint-spark': 'B', 'oil-canister': 'B', 'paint-roller': 'B' },
      preferEvoOrder: ['flint-spark', 'oil-canister', 'paint-roller'],
    },
  },
  {
    id: 'bolts',
    name: 'Lightning Bolts',
    primaryAttrs: ['bolts'],
    supportAttrs: ['ricochet', 'marks', 'laser'],
    nativeHeroes: ['Chill Capybara'],
    requiredTrait: 'shape',
    coreWeapons: ['rally-horn', 'overvolt-coil'],
    ceilingRelics: ['static-mint', 'arc-conductor', 'storm-capacitor'],
    ceilingCrafts: ['craft-bolt-8'],
    ladder: {
      weapons: ['rally-horn', 'overvolt-coil'],
      enablersT1T2: ['static-mint', 'arc-conductor', 'volt-purist'],
      scalersT2T3: ['volt-purist', 'arc-conductor', 'lightning-rod', 'storm-capacitor'],
      keystonesT3T4: ['bolt-surge', 'storm-capacitor'],
      crossConverters: ['arc-conductor', 'lightning-rod', 'storm-capacitor', 'bolt-surge', 'union-storm-magnet', 'union-voltaic-tether'],
      econOrTempo: ['static-mint', 'craft-bolt-8'],
    },
    shopTargets: {
      coreScalers: ['static-mint', 'arc-conductor', 'volt-purist', 'lightning-rod', 'storm-capacitor', 'bolt-surge', 'craft-bolt-8', 'bouncer-pin', 'kinetic-coil'],
      preferWeapons: ['rally-horn', 'overvolt-coil', 'chaos-shard', 'magnet'],
      preferCrafts: ['craft-bolt-8', 'craft-retrigger', 'craft-glass-6', 'craft-echo-well'],
      preferEvoBranch: { 'overvolt-coil': 'A', 'rally-horn': 'B', 'chaos-shard': 'B' },
      preferEvoOrder: ['overvolt-coil', 'rally-horn', 'chaos-shard'],
    },
  },
  {
    id: 'marks',
    name: 'Board Marks',
    primaryAttrs: ['marks'],
    supportAttrs: ['crit', 'bolts', 'blast', 'echo'],
    nativeHeroes: ['Monkey', 'March Hare'],
    coreWeapons: ['magnet', 'crossbow-sight'],
    ceilingRelics: ['mark-spread', 'mark-dominion', 'chain-bounty'],
    ceilingCrafts: ['craft-mark-6'],
    ladder: {
      weapons: ['magnet', 'crossbow-sight', 'proximity-mine', 'pinata'],
      enablersT1T2: ['mark-spread', 'bounty-mint', 'marked-column', 'target-surge'],
      scalersT2T3: ['marked-column', 'target-surge', 'mark-dominion', 'lightning-rod'],
      keystonesT3T4: ['chain-bounty', 'mark-dominion'],
      crossConverters: ['marked-column', 'lightning-rod', 'chain-bounty', 'union-storm-magnet', 'union-deadeye-scope', 'union-bounty-corral'],
      econOrTempo: ['bounty-mint', 'craft-mark-6'],
    },
    shopTargets: {
      coreScalers: ['mark-spread', 'bounty-mint', 'marked-column', 'target-surge', 'mark-dominion', 'chain-bounty', 'lightning-rod', 'craft-mark-6'],
      preferWeapons: ['magnet', 'crossbow-sight', 'proximity-mine', 'card-lasso', 'sniper-lens', 'pinata'],
      preferCrafts: ['craft-mark-6', 'craft-powder-3', 'craft-glass-6', 'craft-retrigger'],
      preferEvoBranch: { magnet: 'A', 'crossbow-sight': 'A', 'proximity-mine': 'A', pinata: 'B' },
      preferEvoOrder: ['crossbow-sight', 'magnet', 'proximity-mine', 'pinata'],
    },
  },
  {
    id: 'pinata_sticky',
    name: 'Piñata & Sticky',
    primaryAttrs: ['board', 'marks', 'coins'],
    supportAttrs: ['holo', 'blast', 'echo'],
    nativeHeroes: ['Corgi'],
    coreWeapons: ['pinata', 'field-stone'],
    ceilingRelics: ['double-dip-sap', 'candy-cannon', 'confetti-nova'],
    ceilingCrafts: ['craft-sticky-7'],
    ladder: {
      weapons: ['pinata', 'field-stone', 'greedy-chest'],
      enablersT1T2: ['sticky-shrapnel', 'amber-hammer', 'double-dip-sap', 'candy-cannon'],
      scalersT2T3: ['amber-hammer', 'candy-cannon', 'tar-detonator', 'double-dip-sap'],
      keystonesT3T4: ['confetti-nova', 'tar-detonator'],
      crossConverters: ['sticky-shrapnel', 'tar-detonator', 'confetti-nova', 'union-confetti-keg', 'union-painted-pinata'],
      econOrTempo: ['double-dip-sap', 'holo-mint', 'craft-sticky-7'],
    },
    shopTargets: {
      coreScalers: ['sticky-shrapnel', 'amber-hammer', 'double-dip-sap', 'candy-cannon', 'tar-detonator', 'confetti-nova', 'craft-sticky-7', 'holo-fuse', 'gilded-deck'],
      preferWeapons: ['pinata', 'field-stone', 'blast-powder', 'world-brush', 'clone-mirror'],
      preferCrafts: ['craft-sticky-7', 'craft-glass-6', 'craft-retrigger', 'craft-gold-4'],
      preferEvoBranch: { pinata: 'B', 'field-stone': 'B', 'world-brush': 'A', 'blast-powder': 'B' },
      preferEvoOrder: ['pinata', 'field-stone', 'world-brush'],
    },
  },
  {
    id: 'deck_craft',
    name: 'Deck-Craft & Foils',
    primaryAttrs: ['board', 'holo'],
    supportAttrs: ['echo', 'coins', 'clones'],
    nativeHeroes: ['Corgi', 'Bandit Raccoon'],
    coreWeapons: ['trash-compactor', 'golden-goose'],
    ceilingRelics: ['kintsugi-gold', 'slim-deck-blade', 'gilded-deck'],
    ceilingCrafts: ['craft-glass-6', 'craft-remove-5'],
    ladder: {
      weapons: ['trash-compactor', 'golden-goose', 'clone-mirror', 'world-brush'],
      enablersT1T2: ['holo-mint', 'holo-fuse', 'smelt-hammer'],
      scalersT2T3: ['kintsugi-gold', 'slim-deck-blade', 'gilded-deck', 'smelt-hammer', 'trait-sculptor'],
      keystonesT3T4: ['gilded-deck', 'kintsugi-gold', 'glass-furnace'],
      crossConverters: ['holo-fuse', 'smelt-hammer', 'confetti-nova', 'union-gilded-canvas'],
      econOrTempo: ['holo-mint', 'craft-glass-6', 'craft-remove-5', 'craft-retrigger'],
    },
    shopTargets: {
      coreScalers: ['kintsugi-gold', 'slim-deck-blade', 'gilded-deck', 'smelt-hammer', 'holo-fuse', 'holo-mint', 'trait-sculptor', 'craft-glass-6', 'craft-remove-5', 'craft-retrigger', 'craft-gold-4'],
      preferWeapons: ['trash-compactor', 'golden-goose', 'clone-mirror', 'world-brush', 'mirror-shard'],
      preferCrafts: ['craft-glass-6', 'craft-remove-5', 'craft-retrigger', 'craft-echo-well', 'craft-gold-4', 'craft-steel-2', 'craft-wild-2'],
      preferEvoBranch: { 'trash-compactor': 'B', 'golden-goose': 'A', 'clone-mirror': 'B', 'world-brush': 'B' },
      preferEvoOrder: ['trash-compactor', 'golden-goose', 'clone-mirror'],
    },
  },
  {
    id: 'orchard',
    name: 'Orchard Harvest',
    primaryAttrs: ['board', 'slot_power', 'coins'],
    supportAttrs: ['holo', 'prism'],
    nativeHeroes: ['Plump Pig'],
    coreWeapons: ['bonsai-sapling', 'greedy-chest'],
    ceilingRelics: ['miracle-fertilizer', 'harvest-scythe', 'prism-chrysalis'],
    ladder: {
      weapons: ['bonsai-sapling', 'greedy-chest', 'golden-goose'],
      enablersT1T2: ['piggy-nest', 'prism-chrysalis', 'holo-mint'],
      scalersT2T3: ['miracle-fertilizer', 'harvest-scythe', 'piggy-nest', 'prism-chrysalis'],
      keystonesT3T4: ['harvest-scythe', 'miracle-fertilizer', 'gilded-deck'],
      crossConverters: ['holo-fuse', 'union-gilded-dragon', 'union-ironwood-grove', 'union-dragon-forge'],
      econOrTempo: ['piggy-nest', 'miracle-fertilizer', 'holo-mint'],
    },
    shopTargets: {
      coreScalers: ['miracle-fertilizer', 'harvest-scythe', 'piggy-nest', 'prism-chrysalis', 'holo-fuse', 'holo-mint', 'gilded-deck', 'powder-purse'],
      preferWeapons: ['bonsai-sapling', 'greedy-chest', 'golden-goose', 'mirror-shard'],
      preferCrafts: ['craft-gold-4', 'craft-glass-6', 'craft-tile-power', 'craft-echo-well'],
      preferEvoBranch: { 'bonsai-sapling': 'A', 'greedy-chest': 'B', 'golden-goose': 'A' },
      preferEvoOrder: ['bonsai-sapling', 'greedy-chest', 'golden-goose'],
    },
  },
  {
    id: 'echo',
    name: 'Echo & Replays',
    primaryAttrs: ['echo'],
    supportAttrs: ['vitality', 'clones', 'crit', 'coins'],
    nativeHeroes: ['Axolotl'],
    coreWeapons: ['echo-stone', 'twin-seed'],
    ceilingRelics: ['golden-catalyst', 'crit-echo', 'chain-reaction'],
    ladder: {
      weapons: ['echo-stone', 'twin-seed', 'understudy'],
      enablersT1T2: ['mirror-echo', 'overheal-cannon'],
      scalersT2T3: ['golden-catalyst', 'volatile-tethers', 'smelters-echo', 'crit-echo', 'echo-mint', 'count-cadence'],
      keystonesT3T4: ['chain-reaction', 'immortal-bloom', 'confetti-nova'],
      crossConverters: ['echo-mint', 'crit-echo', 'volatile-tethers', 'smelters-echo', 'union-sonic-boom'],
      econOrTempo: ['echo-mint', 'craft-retrigger', 'craft-echo-well'],
    },
    shopTargets: {
      coreScalers: ['golden-catalyst', 'echo-mint', 'chain-reaction', 'crit-echo', 'volatile-tethers', 'mirror-echo', 'overheal-cannon', 'immortal-bloom', 'craft-retrigger', 'craft-echo-well'],
      preferWeapons: ['echo-stone', 'twin-seed', 'understudy', 'clone-mirror', 'war-drum'],
      preferCrafts: ['craft-retrigger', 'craft-echo-well', 'craft-glass-6'],
      preferEvoBranch: { 'echo-stone': 'B', 'twin-seed': 'A', understudy: 'B' },
      preferEvoOrder: ['echo-stone', 'understudy', 'twin-seed'],
    },
  },
  {
    id: 'crit',
    name: 'Precision Crit',
    primaryAttrs: ['crit'],
    supportAttrs: ['marks', 'slot_power', 'echo', 'vitality'],
    nativeHeroes: ['March Hare', 'Sleepy Sloth'],
    coreWeapons: ['keen-dagger', 'sniper-lens'],
    ceilingRelics: ['sharp-whetstone', 'crit-shrapnel', 'executioners-crown'],
    ladder: {
      weapons: ['keen-dagger', 'sniper-lens', 'crossbow-sight'],
      enablersT1T2: ['sharp-whetstone', 'crit-shrapnel', 'glass-lance'],
      scalersT2T3: ['crit-shrapnel', 'glass-lance', 'crit-echo', 'razor-links', 'silver-bullet', 'blood-pact'],
      keystonesT3T4: ['executioners-crown', 'immortal-bloom', 'silver-bullet'],
      crossConverters: ['crit-shrapnel', 'glass-lance', 'crit-echo', 'heart-siphon', 'union-deadeye-scope'],
      econOrTempo: ['heart-siphon', 'craft-glass-6'],
    },
    shopTargets: {
      coreScalers: ['sharp-whetstone', 'crit-shrapnel', 'glass-lance', 'crit-echo', 'silver-bullet', 'executioners-crown', 'heart-siphon', 'blood-pact', 'immortal-bloom'],
      preferWeapons: ['keen-dagger', 'sniper-lens', 'crossbow-sight', 'magnet'],
      preferCrafts: ['craft-glass-6', 'craft-retrigger', 'craft-tile-power'],
      preferEvoBranch: { 'keen-dagger': 'B', 'sniper-lens': 'B', 'crossbow-sight': 'B' },
      preferEvoOrder: ['sniper-lens', 'keen-dagger', 'crossbow-sight'],
    },
  },
  {
    id: 'slot_power',
    name: 'Spot Power & Anvil',
    primaryAttrs: ['slot_power'],
    supportAttrs: ['board', 'crit', 'coins'],
    nativeHeroes: ['Cairn Turtle'],
    coreWeapons: ['mirror-shard', 'falling-tiles'],
    ceilingRelics: ['hot-spot', 'bingo-card', 'omega-anvil'],
    ceilingCrafts: ['craft-tile-power'],
    ladder: {
      weapons: ['mirror-shard', 'falling-tiles', 'field-stone', 'sniper-lens'],
      enablersT1T2: ['hot-spot', 'heavy-purse', 'bingo-card'],
      scalersT2T3: ['bingo-card', 'heavy-purse', 'titans-heart', 'slim-deck-blade'],
      keystonesT3T4: ['omega-anvil', 'master-anvil', 'five-star-genius'],
      crossConverters: ['heavy-purse', 'titans-heart', 'union-ironwood-grove', 'union-bulwark-anvil', 'union-deadeye-scope'],
      econOrTempo: ['craft-tile-power', 'master-anvil'],
    },
    shopTargets: {
      coreScalers: ['hot-spot', 'omega-anvil', 'bingo-card', 'heavy-purse', 'master-anvil', 'titans-heart', 'craft-tile-power', 'craft-echo-well'],
      preferWeapons: ['mirror-shard', 'falling-tiles', 'field-stone', 'sniper-lens', 'bonsai-sapling'],
      preferCrafts: ['craft-tile-power', 'craft-echo-well', 'craft-glass-6', 'craft-retrigger'],
      preferEvoBranch: { 'mirror-shard': 'B', 'falling-tiles': 'B', 'field-stone': 'A', 'sniper-lens': 'A' },
      preferEvoOrder: ['mirror-shard', 'falling-tiles', 'field-stone'],
    },
  },
  {
    id: 'links_bounce',
    name: 'Links & Pinball Bounce',
    primaryAttrs: ['links', 'ricochet'],
    supportAttrs: ['blast', 'crit', 'echo', 'coins'],
    nativeHeroes: ['Orange Tabby', 'Crafty Platypus'],
    coreWeapons: ['link-stone', 'chaos-shard'],
    ceilingRelics: ['bouncer-pin', 'kinetic-coil', 'web-conductor'],
    ceilingCrafts: ['craft-links-2'],
    ladder: {
      weapons: ['link-stone', 'chaos-shard', 'neat-freak', 'card-lasso'],
      enablersT1T2: ['bouncer-pin', 'gilded-tethers', 'link-mender'],
      scalersT2T3: ['kinetic-coil', 'pinball-bombs', 'shrapnel-loom', 'volatile-tethers', 'razor-links'],
      keystonesT3T4: ['web-conductor', 'ricochet-prism', 'kinetic-coil'],
      crossConverters: ['gilded-tethers', 'pinball-bombs', 'shrapnel-loom', 'web-conductor', 'ricochet-prism', 'union-pinball-tether'],
      econOrTempo: ['gilded-tethers', 'kinetic-coil', 'craft-links-2'],
    },
    shopTargets: {
      coreScalers: ['bouncer-pin', 'gilded-tethers', 'kinetic-coil', 'pinball-bombs', 'shrapnel-loom', 'volatile-tethers', 'razor-links', 'web-conductor', 'ricochet-prism', 'craft-links-2'],
      preferWeapons: ['link-stone', 'chaos-shard', 'neat-freak', 'card-lasso', 'bowling-ball'],
      preferCrafts: ['craft-links-2', 'craft-retrigger', 'craft-glass-6', 'craft-echo-well'],
      preferEvoBranch: { 'link-stone': 'A', 'chaos-shard': 'B', 'neat-freak': 'B' },
      preferEvoOrder: ['chaos-shard', 'link-stone', 'neat-freak'],
    },
  },
  {
    id: 'economy_coins',
    name: 'Economy & Coin Converters',
    primaryAttrs: ['coins', 'luck'],
    supportAttrs: ['holo', 'blast', 'laser', 'echo'],
    nativeHeroes: ['Plump Pig', 'Bandit Raccoon'],
    coreWeapons: ['golden-goose', 'greedy-chest'],
    ceilingRelics: ['midas-debt', 'powder-purse', 'heavy-purse'],
    ladder: {
      weapons: ['golden-goose', 'greedy-chest', 'pinata', 'falling-tiles'],
      enablersT1T2: ['coupon-clip', 'lucky-clover', 'piggy-bank', 'heavy-purse', 'treasure-map', 'piggy-nest'],
      scalersT2T3: ['powder-purse', 'coin-beam', 'gilded-ember', 'golden-catalyst', 'midas-debt', 'dread-banner', 'duplicator-mirror'],
      keystonesT3T4: ['jackpot-crown', 'midas-debt', 'duplicator-mirror'],
      crossConverters: ['powder-purse', 'coin-beam', 'gilded-ember', 'golden-catalyst', 'heavy-purse'],
      econOrTempo: ['coupon-clip', 'piggy-bank', 'lucky-bunny', 'craft-gold-4'],
    },
    shopTargets: {
      coreScalers: ['heavy-purse', 'piggy-bank', 'coupon-clip', 'midas-debt', 'powder-purse', 'coin-beam', 'gilded-ember', 'golden-catalyst', 'dread-banner', 'jackpot-crown', 'treasure-map', 'piggy-nest'],
      preferWeapons: ['golden-goose', 'greedy-chest', 'pinata', 'falling-tiles'],
      preferCrafts: ['craft-gold-4', 'craft-gold-card', 'craft-glass-6', 'craft-retrigger'],
      preferEvoBranch: { 'golden-goose': 'A', 'greedy-chest': 'B', pinata: 'A', 'falling-tiles': 'A' },
      preferEvoOrder: ['greedy-chest', 'golden-goose', 'pinata'],
    },
  },
  {
    id: 'compact_shields',
    name: 'Compact Board & Shield Fortress',
    primaryAttrs: ['shields', 'board'],
    supportAttrs: ['blast', 'echo', 'slot_power'],
    nativeHeroes: ['Corgi', 'Panda'],
    coreWeapons: ['aegis-ward', 'trash-compactor'],
    ceilingRelics: ['pressure-cooker', 'bulwark-bash', 'aegis-nova'],
    ladder: {
      weapons: ['aegis-ward', 'trash-compactor', 'field-stone'],
      enablersT1T2: ['shield-mint', 'tardigrade-shell', 'pressure-cooker', 'cramped-dynamite'],
      scalersT2T3: ['pressure-cooker', 'bulwark-bash', 'cramped-dynamite', 'flawless-crystal'],
      keystonesT3T4: ['aegis-nova', 'bulwark-bash', 'glass-furnace'],
      crossConverters: ['tardigrade-shell', 'bulwark-bash', 'aegis-nova', 'union-crushed-bulwark', 'union-bulwark-anvil'],
      econOrTempo: ['shield-mint', 'clean-floor'],
    },
    shopTargets: {
      coreScalers: ['shield-mint', 'tardigrade-shell', 'pressure-cooker', 'bulwark-bash', 'aegis-nova', 'cramped-dynamite', 'flawless-crystal', 'glass-furnace'],
      preferWeapons: ['aegis-ward', 'trash-compactor', 'blast-powder', 'mirror-shard'],
      preferCrafts: ['craft-remove-5', 'craft-glass-6', 'craft-retrigger', 'craft-tile-power'],
      preferEvoBranch: { 'aegis-ward': 'B', 'trash-compactor': 'B' },
      preferEvoOrder: ['trash-compactor', 'aegis-ward'],
    },
  },
] as const;

export const LAB_ARCHETYPE_MAP: ReadonlyMap<LabArchetypeId, LabArchetypeSpec> = new Map(
  LAB_ARCHETYPE_MANIFEST.map(a => [a.id, a])
);

export const getLabArchetypeSpec = (id: LabArchetypeId): LabArchetypeSpec =>
  LAB_ARCHETYPE_MAP.get(id) ?? LAB_ARCHETYPE_MANIFEST[0];

const WEAPON_ARCHETYPE_OVERRIDE: Readonly<Record<string, LabArchetypeId>> = {
  'prismatic-ray': 'lasers',
  'mirror-splitter': 'lasers',
  'prism-compass': 'lasers',
  'blast-powder': 'explosions',
  'proximity-mine': 'explosions',
  snowball: 'explosions',
  'flint-spark': 'fire',
  'oil-canister': 'fire',
  'paint-roller': 'fire',
  'rally-horn': 'bolts',
  'overvolt-coil': 'bolts',
  magnet: 'marks',
  'crossbow-sight': 'marks',
  pinata: 'pinata_sticky',
  'field-stone': 'pinata_sticky',
  'trash-compactor': 'compact_shields',
  'aegis-ward': 'compact_shields',
  'bonsai-sapling': 'orchard',
  'greedy-chest': 'orchard',
  'golden-goose': 'economy_coins',
  'echo-stone': 'echo',
  'twin-seed': 'echo',
  understudy: 'echo',
  'keen-dagger': 'crit',
  'sniper-lens': 'crit',
  'mirror-shard': 'slot_power',
  'falling-tiles': 'slot_power',
  'link-stone': 'links_bounce',
  'chaos-shard': 'links_bounce',
  'neat-freak': 'links_bounce',
  'card-lasso': 'links_bounce',
  'clone-mirror': 'deck_craft',
  'world-brush': 'deck_craft',
  'wild-card': 'deck_craft',
  'bowling-ball': 'explosions',
  'war-drum': 'explosions',
};

const RELIC_ARCHETYPE_OVERRIDE: Readonly<Record<string, LabArchetypeId>> = {
  'mark-spread': 'marks',
  'bounty-mint': 'marks',
  'marked-column': 'marks',
  'target-surge': 'marks',
  'mark-dominion': 'marks',
  'chain-bounty': 'marks',
  'sticky-shrapnel': 'pinata_sticky',
  'amber-hammer': 'pinata_sticky',
  'double-dip-sap': 'pinata_sticky',
  'candy-cannon': 'pinata_sticky',
  'tar-detonator': 'pinata_sticky',
  'confetti-nova': 'pinata_sticky',
  'static-mint': 'bolts',
  'arc-conductor': 'bolts',
  'lightning-rod': 'bolts',
  'storm-capacitor': 'bolts',
  'volt-purist': 'bolts',
  'bolt-surge': 'bolts',
  thunderhead: 'bolts',
  'kintsugi-gold': 'deck_craft',
  'slim-deck-blade': 'deck_craft',
  'smelt-hammer': 'deck_craft',
  'gilded-deck': 'deck_craft',
  'twin-mint': 'deck_craft',
  'mirror-echo': 'echo',
  'miracle-fertilizer': 'orchard',
  'harvest-scythe': 'orchard',
  'piggy-nest': 'orchard',
  'prism-chrysalis': 'orchard',
  'pressure-cooker': 'compact_shields',
  'bulwark-bash': 'compact_shields',
  'aegis-nova': 'compact_shields',
  'shield-mint': 'compact_shields',
  'tardigrade-shell': 'compact_shields',
  'hot-spot': 'slot_power',
  'omega-anvil': 'slot_power',
  'living-mountain': 'slot_power',
  'kinetic-coil': 'links_bounce',
  'web-conductor': 'links_bounce',
  'ricochet-prism': 'links_bounce',
  'bouncer-pin': 'links_bounce',
  'super-ball': 'links_bounce',
  'blood-pact': 'crit',
  'tempo-engine': 'explosions',
};

const ATTR_TO_ARCHETYPE: Readonly<Record<LabAttrId, LabArchetypeId>> = {
  laser: 'lasers',
  rainbow: 'lasers',
  prism: 'lasers',
  blast: 'explosions',
  streak: 'explosions',
  fire: 'fire',
  bolts: 'bolts',
  marks: 'marks',
  board: 'deck_craft',
  holo: 'deck_craft',
  clones: 'deck_craft',
  echo: 'echo',
  vitality: 'echo',
  crit: 'crit',
  slot_power: 'slot_power',
  links: 'links_bounce',
  ricochet: 'links_bounce',
  coins: 'economy_coins',
  luck: 'economy_coins',
  shields: 'compact_shields',
};

const FIGHTER_ARCHETYPE_OVERRIDE: Readonly<Partial<Record<CharacterName, LabArchetypeId>>> = {
  'Emperor Penguin': 'lasers',
  Panda: 'explosions',
  'Ember Tiger': 'fire',
  'Chill Capybara': 'bolts',
  Monkey: 'marks',
  Corgi: 'pinata_sticky',
  'Bandit Raccoon': 'deck_craft',
  'Plump Pig': 'economy_coins',
  Axolotl: 'echo',
  'March Hare': 'crit',
  'Sleepy Sloth': 'crit',
  'Cairn Turtle': 'slot_power',
  'Orange Tabby': 'links_bounce',
  'Crafty Platypus': 'links_bounce',
  'Sly Fox': 'explosions',
};

/**
 * Classifies any `sourceDamage` key (`weapon:<id>`, `relic:<id>`, `fighter:<name>`, `card:<kind>`, `stamp:<kind>`, `board`)
 * into a canonical `LabArchetypeId` (or `'base'`). Used by Gate C analyzer and Gate D PostHog `lab_archetype_shares`.
 */
export const classifySourceToArchetype = (sourceRef: string): LabArchetypeId | 'base' => {
  if (!sourceRef) return 'base';
  if (sourceRef.startsWith('weapon:')) {
    const wid = sourceRef.slice('weapon:'.length);
    if (WEAPON_ARCHETYPE_OVERRIDE[wid]) return WEAPON_ARCHETYPE_OVERRIDE[wid];
    const w = LAB_WEAPON_MAP.get(wid);
    const first = w?.produces[0];
    return first ? ATTR_TO_ARCHETYPE[first] : 'base';
  }
  if (sourceRef.startsWith('relic:')) {
    const rid = sourceRef.slice('relic:'.length);
    if (RELIC_ARCHETYPE_OVERRIDE[rid]) return RELIC_ARCHETYPE_OVERRIDE[rid];
    const r = LAB_RELIC_MAP.get(rid);
    const attr = r?.from[0] ?? r?.to[0];
    return attr ? ATTR_TO_ARCHETYPE[attr] : 'base';
  }
  if (sourceRef.startsWith('fighter:')) {
    const name = sourceRef.slice('fighter:'.length) as CharacterName;
    if (FIGHTER_ARCHETYPE_OVERRIDE[name]) return FIGHTER_ARCHETYPE_OVERRIDE[name]!;
    const fp = getLabFighterPassive(name);
    const attr = fp?.synergies[0];
    return attr ? ATTR_TO_ARCHETYPE[attr] : 'base';
  }
  if (sourceRef.startsWith('card:') || sourceRef.startsWith('stamp:') || sourceRef.startsWith('deck:')) {
    if (sourceRef.includes('oil')) return 'fire';
    if (sourceRef.includes('mine') || sourceRef.includes('powder')) return 'explosions';
    if (sourceRef.includes('prism')) return 'lasers';
    if (sourceRef.includes('link')) return 'links_bounce';
    if (sourceRef.includes('replay') || sourceRef.includes('echo')) return 'echo';
    return 'deck_craft';
  }
  return 'base';
};
