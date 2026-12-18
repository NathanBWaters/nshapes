/**
 * Cross-run Bounties — 215-Bounty Weapon-Linked Progression Web
 * (207 weapon-linked bounties across all 69 Armory weapons + 8 General bounties).
 *
 * Once the Bounty Board unlocks on World 1 Boss (1-10):
 *  - Every owned Armory weapon opens its 3 handcrafted bounties (Tier 1 Quick
 *    On-Ramp, Tier 2 Single-Fight Weapon Feat, Tier 3 Synergy Mastery).
 *  - All 207 per-weapon evolutions unlock 1:1 (1 starter on 1-10 ★1 + 206 via
 *    weapon-linked bounties), alongside 18 Bounty-Exclusive weapons (16 Layer-1
 *    + 2 Layer-2) and 14 early-access Campaign weapons in a deadlock-free DAG.
 */
import type { Color } from '@/types';
import type { IconName } from '@/components/Icon';
import type {
  AdventureSave,
  BountyCategory,
  BountyDef,
  BountyMetricKey,
  BountyScope,
  FightMetrics,
  RewardDef,
  SynergyAttrId,
} from '../types';
import type { TrickKind } from '../rules/types';
import { LEVELS } from './levels';
import { levelMaxStars } from './levelChallenges';
import { normalizeSynergyId } from './synergyIds';

/** 16 Layer-1 Bounty-Exclusive Armory weapons unlocked by Layer-0 Campaign weapons. */
export const BOUNTY_EXCLUSIVE_L1: readonly string[] = [
  "soul-harvest",
  "cascade-core",
  "life-link",
  "seeker-lens",
  "thorn-bush",
  "cursed-idol",
  "revenge-linker",
  "chain-gang",
  "temporal-rift",
  "echo-chamber",
  "fortunes-blessing",
  "board-pendulum",
  "polar-opposites",
  "trash-compactor",
  "giant-card",
  "golden-goose"
];

/** 2 Layer-2 Bounty-Exclusive Capstone Armory weapons unlocked by Layer-1 exclusive weapons. */
export const BOUNTY_EXCLUSIVE_L2: readonly string[] = [
  "neural-network",
  "chain-reaction"
];

/** All 18 Bounty-Exclusive Armory weapon IDs (level Lv 1 -> 5 via own 3 bounties + any World 5 Overlord clear). */
export const BOUNTY_EXCLUSIVE_WEAPON_IDS: readonly string[] = [
  ...BOUNTY_EXCLUSIVE_L1,
  ...BOUNTY_EXCLUSIVE_L2,
];

export const BOUNTY_EXCLUSIVE_WEAPON_SET: ReadonlySet<string> = new Set(BOUNTY_EXCLUSIVE_WEAPON_IDS);

export const isBountyExclusiveWeapon = (weaponId: string): boolean =>
  BOUNTY_EXCLUSIVE_WEAPON_SET.has(weaponId);

/** Lossless v1 -> redesign mapping for legacy completed bounty IDs whose successors still exist. */
export const LEGACY_BOUNTY_ID_MAP: Readonly<Record<string, string>> = {
  bounty_evolve_unique_3: 'bounty_gen_evo_alchemist',
  bounty_gen_evo_arcana: 'bounty_gen_evo_alchemist',
  bounty_stars_10: 'bounty_gen_stars_perfect',
  bounty_elites_2: 'bounty_gen_elites',
  bounty_coins_1000: 'bounty_gen_coins',
  bounty_roster_4: 'bounty_gen_roster',
  bounty_purity_10: 'bounty_gen_purity',
};

const eliteClears = (save: AdventureSave): number =>
  LEVELS.filter(l => l.branchOf && (save.clearedLevels?.includes(l.id) || (save.stars[l.id] ?? 0) >= 1)).length;

const uniqueFighterWins = (save: AdventureSave): number =>
  Object.values(save.bountyStats?.fighterWins ?? {}).filter(n => (n ?? 0) >= 1).length;

const perfectCount = (save: AdventureSave): number =>
  LEVELS.filter(l => {
    const max = levelMaxStars(l);
    return max > 0 && (save.stars[l.id] ?? 0) >= max;
  }).length;

/** Deterministic reader for save-wide lifetime / progression bounty metrics. */
export const readSaveMetric = (save: AdventureSave, metric: BountyMetricKey): number => {
  const stats = save.bountyStats;
  switch (metric) {
    case 'evolutionsForged':
      return stats?.evolutionsForged ?? 0;
    case 'parriesLanded':
      return stats?.parriesLanded ?? 0;
    case 'perfectStages':
      return perfectCount(save);
    case 'eliteClears':
      return eliteClears(save);
    case 'lifetimeCoins':
      return save.lifetimeCoins ?? 0;
    case 'uniqueFighterWins':
      return uniqueFighterWins(save);
    case 'purityChains':
      return stats?.purityChains ?? 0;
    case 'threeStepPurities':
      return stats?.threeStepPurities ?? 0;
    case 'rainbows':
      return stats?.rainbowSets ?? 0;
    case 'sets':
      return stats?.totalSets ?? 0;
    case 'trapsDefused':
      return stats?.trapsDefused ?? 0;
    case 'maxSingleHit':
      return stats?.biggestHit ?? 0;
    case 'maxOverkill':
      return stats?.maxOverkill ?? 0;
    default:
      return 0;
  }
};

/** Deterministic reader for single-fight FightMetrics keys (including synergy, colorSets, trick, own). */
export const readFightMetric = (metrics: FightMetrics, key: BountyMetricKey): number => {
  if (key === 'synergy_field_size_max') {
    return Math.max(metrics.maxBoardSize ?? 0, metrics.synergyPeak?.field_size ?? 0, metrics.synergy?.field_size ?? 0);
  }
  if (key === 'synergy_streaks_max') {
    return Math.max(metrics.maxCleanStreak ?? 0, metrics.synergyPeak?.streaks ?? 0, metrics.synergy?.streaks ?? 0);
  }
  if (key.startsWith('synergy_')) {
    const attr = normalizeSynergyId(key.slice('synergy_'.length));
    if (!attr) return 0;
    return Math.max(metrics.synergy?.[attr] ?? 0, metrics.synergyPeak?.[attr] ?? 0);
  }
  if (key.startsWith('colorSets:')) {
    const color = key.slice('colorSets:'.length) as Color;
    return metrics.colorSets?.[color] ?? 0;
  }
  if (key.startsWith('trick:')) {
    const trick = key.slice('trick:'.length) as TrickKind;
    return metrics.trickPayouts?.[trick] ?? 0;
  }
  if (key.startsWith('own:')) {
    const weaponId = key.slice('own:'.length);
    return metrics.ownTriggers?.[weaponId] ?? 0;
  }
  const value = (metrics as unknown as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
};

interface RawBounty {
  id: string;
  category: BountyCategory;
  requiresWeapon?: string;
  tier: 0 | 1 | 2 | 3;
  name: string;
  description: string;
  icon: IconName;
  scope: BountyScope;
  metric: BountyMetricKey;
  target: number;
  reward: RewardDef;
}

const buildBounty = (raw: RawBounty): BountyDef => ({
  ...raw,
  ...(raw.reward.evolution ? { rewardEvolutionId: raw.reward.evolution } : {}),
  ...(raw.reward.weapons?.[0] ? { rewardWeaponId: raw.reward.weapons[0] } : {}),
  progress: (save: AdventureSave): number => {
    if (save.completedBounties.includes(raw.id)) return raw.target;
    if (!raw.requiresWeapon && (raw.scope === 'save' || raw.scope === 'cumulative')) {
      return readSaveMetric(save, raw.metric);
    }
    return save.bountyProgress?.[raw.id] ?? 0;
  },
});

const RAW_BOUNTIES: readonly RawBounty[] = [
  { id: "bounty_blast_powder_1", category: "weapon_intro", requiresWeapon: "blast-powder", tier: 1, name: "Powder Trial", description: "Trigger 5 explosions in a single fight with Blast Powder equipped.", icon: "lorc/bright-explosion", scope: "single_fight", metric: "blasts", target: 5, reward: { coins: 450, weapons: ["chaos-shard"] } },
  { id: "bounty_blast_powder_2", category: "weapon_feat", requiresWeapon: "blast-powder", tier: 2, name: "Volatile Cascade", description: "Destroy 6+ cards in a single match turn with Blast Powder equipped.", icon: "lorc/sparky-bomb", scope: "single_fight", metric: "maxCardsDestroyedInSet", target: 6, reward: { coins: 630, evolution: "blast-powder:napalm-payload" } },
  { id: "bounty_blast_powder_3", category: "weapon_mastery", requiresWeapon: "blast-powder", tier: 3, name: "Wildfire Scorch", description: "Destroy 18+ cards in a single fight with Blast Powder equipped.", icon: "lorc/bombing-run", scope: "single_fight", metric: "synergy_destruction", target: 18, reward: { coins: 1100, evolution: "blast-powder:supernova-core" } },
  { id: "bounty_rainbow_charm_1", category: "weapon_intro", requiresWeapon: "rainbow-charm", tier: 1, name: "First Spectrum", description: "Land 5 Rainbow Matches across fights with Rainbow Charm equipped.", icon: "lorc/rainbow-star", scope: "cumulative", metric: "rainbows", target: 5, reward: { coins: 320, evolution: "rainbow-charm:spectrum-flare" } },
  { id: "bounty_rainbow_charm_2", category: "weapon_feat", requiresWeapon: "rainbow-charm", tier: 2, name: "Foil Collector", description: "Land 4 Rainbow Matches in a single fight with Rainbow Charm equipped.", icon: "delapouite/sparkles", scope: "single_fight", metric: "rainbows", target: 4, reward: { coins: 630, evolution: "rainbow-charm:chroma-cascade" } },
  { id: "bounty_rainbow_charm_3", category: "weapon_mastery", requiresWeapon: "rainbow-charm", tier: 3, name: "Spectrum Breaker", description: "Score 10+ Rainbow, Purity, or Wild hits in one fight with Rainbow Charm.", icon: "delapouite/galaxy", scope: "single_fight", metric: "synergy_prism", target: 10, reward: { coins: 1160, weapons: ["rainbow-charm"], evolution: "rainbow-charm:prismatic-apotheosis" } },
  { id: "bounty_flint_spark_1", category: "weapon_intro", requiresWeapon: "flint-spark", tier: 1, name: "Scorched Kindling", description: "Burn 12 cards across fights with Flint Spark equipped.", icon: "lorc/campfire", scope: "cumulative", metric: "cardsBurned", target: 12, reward: { coins: 330, evolution: "flint-spark:cinder-trail" } },
  { id: "bounty_flint_spark_2", category: "weapon_feat", requiresWeapon: "flint-spark", tier: 2, name: "Ember Cascade", description: "Burn 10+ cards in a single fight with Flint Spark equipped.", icon: "lorc/fire-ring", scope: "single_fight", metric: "cardsBurned", target: 10, reward: { coins: 680, weapons: ["cascade-core"], evolution: "flint-spark:smelting-forge" } },
  { id: "bounty_flint_spark_3", category: "weapon_mastery", requiresWeapon: "flint-spark", tier: 3, name: "Supernova Forge", description: "Burn 16+ cards in a single fight with Flint Spark equipped.", icon: "lorc/flame-tunnel", scope: "single_fight", metric: "synergy_burn", target: 16, reward: { coins: 1160, weapons: ["flint-spark"], evolution: "flint-spark:hellfire-corona" } },
  { id: "bounty_prismatic_ray_1", category: "weapon_intro", requiresWeapon: "prismatic-ray", tier: 1, name: "Prism Sightline", description: "Fire 6 lasers across fights with Prismatic Ray equipped.", icon: "lorc/laser-warning", scope: "cumulative", metric: "lasers", target: 6, reward: { coins: 330, evolution: "prismatic-ray:sweep-beam" } },
  { id: "bounty_prismatic_ray_2", category: "weapon_feat", requiresWeapon: "prismatic-ray", tier: 2, name: "Refracted Beam", description: "Fire 5+ lasers in a single fight with Prismatic Ray equipped.", icon: "lorc/laser-blast", scope: "single_fight", metric: "lasers", target: 5, reward: { coins: 680, evolution: "prismatic-ray:prism-refraction" } },
  { id: "bounty_prismatic_ray_3", category: "weapon_mastery", requiresWeapon: "prismatic-ray", tier: 3, name: "Monochrome Strike", description: "Deal 1,500+ damage in one match turn with Prismatic Ray equipped.", icon: "lorc/laser-precision", scope: "single_fight", metric: "maxSingleHit", target: 1500, reward: { coins: 1160, weapons: ["prismatic-ray"], evolution: "prismatic-ray:orbital-lance" } },
  { id: "bounty_chaos_shard_1", category: "weapon_intro", requiresWeapon: "chaos-shard", tier: 1, name: "Pinball Bounce", description: "Land 12 ricochet hits across fights with Chaos Shard equipped.", icon: "lorc/chained-arrow-heads", scope: "cumulative", metric: "ricochets", target: 12, reward: { coins: 330, evolution: "chaos-shard:pinball-frenzy" } },
  { id: "bounty_chaos_shard_2", category: "weapon_feat", requiresWeapon: "chaos-shard", tier: 2, name: "Brimstone Ricochet", description: "Land 12+ ricochet hits in a single fight with Chaos Shard equipped.", icon: "lorc/bouncing-sword", scope: "single_fight", metric: "ricochets", target: 12, reward: { coins: 680, evolution: "chaos-shard:butterfly-effect" } },
  { id: "bounty_chaos_shard_3", category: "weapon_mastery", requiresWeapon: "chaos-shard", tier: 3, name: "Jackpot Carom", description: "Chain 4+ ricochets from a single match with Chaos Shard equipped.", icon: "lorc/vortex", scope: "single_fight", metric: "maxRicochetChain", target: 4, reward: { coins: 1160, evolution: "chaos-shard:shatterstorm" } },
  { id: "bounty_war_drum_1", category: "weapon_intro", requiresWeapon: "war-drum", tier: 1, name: "Keep the Cadence", description: "Sound War Drum 4 times across fights.", icon: "delapouite/drum", scope: "cumulative", metric: "own:war-drum", target: 4, reward: { coins: 330, evolution: "war-drum:battle-cadence" } },
  { id: "bounty_war_drum_2", category: "weapon_feat", requiresWeapon: "war-drum", tier: 2, name: "Grid Drumline", description: "Sound War Drum 4+ times in a single fight.", icon: "skoll/sound-waves", scope: "single_fight", metric: "own:war-drum", target: 4, reward: { coins: 680, weapons: ["amplifier-coil"], evolution: "war-drum:thunder-anthem" } },
  { id: "bounty_war_drum_3", category: "weapon_mastery", requiresWeapon: "war-drum", tier: 3, name: "Warpath Thunder", description: "Reach 90+ base damage on one match with War Drum equipped.", icon: "delapouite/trumpet-flag", scope: "single_fight", metric: "maxBaseDamage", target: 90, reward: { coins: 1160, weapons: ["war-drum"], evolution: "war-drum:warpath-crescendo" } },
  { id: "bounty_rally_horn_1", category: "weapon_intro", requiresWeapon: "rally-horn", tier: 1, name: "Sound the Vanguard", description: "Trigger Rally Horn 6 times across fights.", icon: "lorc/hunting-horn", scope: "cumulative", metric: "own:rally-horn", target: 6, reward: { coins: 320, evolution: "rally-horn:vanguard-blast" } },
  { id: "bounty_rally_horn_2", category: "weapon_feat", requiresWeapon: "rally-horn", tier: 2, name: "Horn of Resonance", description: "Trigger Rally Horn 5+ times in a single fight.", icon: "lorc/sonic-shout", scope: "single_fight", metric: "own:rally-horn", target: 5, reward: { coins: 650, weapons: ["echo-stone"], evolution: "rally-horn:counter-fanfare" } },
  { id: "bounty_rally_horn_3", category: "weapon_mastery", requiresWeapon: "rally-horn", tier: 3, name: "Crescendo Haymaker", description: "Deal 1,500+ overkill damage on a knockout with Rally Horn equipped.", icon: "lorc/sonic-boom", scope: "single_fight", metric: "maxOverkill", target: 1500, reward: { coins: 1130, evolution: "rally-horn:brass-apocalypse" } },
  { id: "bounty_pinata_1", category: "weapon_intro", requiresWeapon: "pinata", tier: 1, name: "Candy Cracker", description: "Break 4 Piñata cards across fights.", icon: "delapouite/pinata", scope: "cumulative", metric: "pinatasBroken", target: 4, reward: { coins: 320, evolution: "pinata:candy-barrage" } },
  { id: "bounty_pinata_2", category: "weapon_feat", requiresWeapon: "pinata", tier: 2, name: "Prismatic Fiesta", description: "Break 4+ Piñata cards in a single fight.", icon: "delapouite/present", scope: "single_fight", metric: "pinatasBroken", target: 4, reward: { coins: 650, evolution: "pinata:powder-keg" } },
  { id: "bounty_pinata_3", category: "weapon_mastery", requiresWeapon: "pinata", tier: 3, name: "Twin Sugar Slam", description: "Reach 90+ base damage on a match with Piñata equipped.", icon: "delapouite/barrel", scope: "single_fight", metric: "maxBaseDamage", target: 90, reward: { coins: 1130, weapons: ["pinata"], evolution: "pinata:gilded-jackpot" } },
  { id: "bounty_amplifier_coil_1", category: "weapon_intro", requiresWeapon: "amplifier-coil", tier: 1, name: "Overvolt Double", description: "Double 6 weapon triggers across fights with Amplifier Coil.", icon: "lorc/tesla-coil", scope: "cumulative", metric: "doubledTriggers", target: 6, reward: { coins: 350, evolution: "amplifier-coil:overvolt-arc" } },
  { id: "bounty_amplifier_coil_2", category: "weapon_feat", requiresWeapon: "amplifier-coil", tier: 2, name: "Thunder Overclock", description: "Double 6+ weapon triggers in a single fight with Amplifier Coil.", icon: "lorc/power-lightning", scope: "single_fight", metric: "doubledTriggers", target: 6, reward: { coins: 700, weapons: ["revenge-linker"], evolution: "amplifier-coil:power-grid" } },
  { id: "bounty_amplifier_coil_3", category: "weapon_mastery", requiresWeapon: "amplifier-coil", tier: 3, name: "Overcharged Beam", description: "Have 2+ weapons evolved at once with Amplifier Coil equipped.", icon: "lorc/lightning-helix", scope: "single_fight", metric: "maxSimultaneousEvos", target: 2, reward: { coins: 1210, weapons: ["amplifier-coil"], evolution: "amplifier-coil:harmonic-overload" } },
  { id: "bounty_magnet_1", category: "weapon_intro", requiresWeapon: "magnet", tier: 1, name: "Polarity Pull", description: "Match 8 Marked cards across fights with Marker.", icon: "lorc/magnet", scope: "cumulative", metric: "trick:magnet", target: 8, reward: { coins: 330, evolution: "magnet:lodestone-pull" } },
  { id: "bounty_magnet_2", category: "weapon_feat", requiresWeapon: "magnet", tier: 2, name: "Compact Pull", description: "Match 7+ Marked cards in a single fight with Marker.", icon: "lorc/magnet-blast", scope: "single_fight", metric: "trick:magnet", target: 7, reward: { coins: 680, evolution: "magnet:shrapnel-magnet" } },
  { id: "bounty_magnet_3", category: "weapon_mastery", requiresWeapon: "magnet", tier: 3, name: "Marked Bounty", description: "Mark or match 14+ target cards in a single fight with Marker.", icon: "delapouite/metal-detector", scope: "single_fight", metric: "synergy_marks", target: 14, reward: { coins: 1160, weapons: ["magnet"], evolution: "magnet:gold-detector" } },
  { id: "bounty_bounty_poster_1", category: "weapon_intro", requiresWeapon: "bounty-poster", tier: 1, name: "Hired Tracker", description: "Match 9 Wanted cards across fights with Bounty Poster.", icon: "delapouite/wanted-reward", scope: "cumulative", metric: "trick:bounty", target: 9, reward: { coins: 350, evolution: "bounty-poster:dead-or-alive" } },
  { id: "bounty_bounty_poster_2", category: "weapon_feat", requiresWeapon: "bounty-poster", tier: 2, name: "Posse Ambush", description: "Match 8+ Wanted cards in a single fight with Bounty Poster.", icon: "delapouite/cowboy-holster", scope: "single_fight", metric: "trick:bounty", target: 8, reward: { coins: 700, evolution: "bounty-poster:most-wanted" } },
  { id: "bounty_bounty_poster_3", category: "weapon_mastery", requiresWeapon: "bounty-poster", tier: 3, name: "Lodestone Sheriff", description: "Collect 28+ coins in a single fight with Bounty Poster equipped.", icon: "delapouite/prisoner", scope: "single_fight", metric: "synergy_coins", target: 28, reward: { coins: 1180, evolution: "bounty-poster:witch-hunt" } },
  { id: "bounty_mirror_shard_1", category: "weapon_intro", requiresWeapon: "mirror-shard", tier: 1, name: "Symmetric Take", description: "Score 8 Mirror Matches (reusing a previous slot) across fights.", icon: "lorc/mirror-mirror", scope: "cumulative", metric: "trick:mirror", target: 8, reward: { coins: 350, evolution: "mirror-shard:hall-of-mirrors" } },
  { id: "bounty_mirror_shard_2", category: "weapon_feat", requiresWeapon: "mirror-shard", tier: 2, name: "Shaded Reflection", description: "Score 7+ Mirror Matches in a single fight.", icon: "lorc/portal", scope: "single_fight", metric: "trick:mirror", target: 7, reward: { coins: 700, weapons: ["understudy"], evolution: "mirror-shard:looking-glass" } },
  { id: "bounty_mirror_shard_3", category: "weapon_mastery", requiresWeapon: "mirror-shard", tier: 3, name: "Mirror Tightrope", description: "Hit an 8-match clean streak in one fight with Mirror Shard equipped.", icon: "delapouite/door", scope: "single_fight", metric: "maxCleanStreak", target: 8, reward: { coins: 1180, weapons: ["mirror-shard"], evolution: "mirror-shard:silver-reflection" } },
  { id: "bounty_odd_one_out_1", category: "weapon_intro", requiresWeapon: "odd-one-out", tier: 1, name: "Flat Outlier", description: "Land 8 single-difference matches across fights with Odd One Out.", icon: "delapouite/puzzle", scope: "cumulative", metric: "trick:odd", target: 8, reward: { coins: 330, evolution: "odd-one-out:spot-the-difference" } },
  { id: "bounty_odd_one_out_2", category: "weapon_feat", requiresWeapon: "odd-one-out", tier: 2, name: "Number Outlier", description: "Land 4+ matches where only the number differs in one fight with Odd One Out.", icon: "lorc/spectacles", scope: "single_fight", metric: "numberOnlyDiffSets", target: 4, reward: { coins: 700, weapons: ["cursed-idol"], evolution: "odd-one-out:outlier-surge" } },
  { id: "bounty_odd_one_out_3", category: "weapon_mastery", requiresWeapon: "odd-one-out", tier: 3, name: "Purge the Commons", description: "Trigger 3+ Escalating Purity chains in one fight with Odd One Out.", icon: "lorc/spectacle-lenses", scope: "single_fight", metric: "purityChains", target: 3, reward: { coins: 1180, weapons: ["odd-one-out"], evolution: "odd-one-out:purity-conductor" } },
  { id: "bounty_collectors_album_1", category: "weapon_intro", requiresWeapon: "collectors-album", tier: 1, name: "Complete Stamp", description: "Stamp 6 Album pages across fights with Collector’s Album.", icon: "delapouite/post-stamp", scope: "cumulative", metric: "trick:album", target: 6, reward: { coins: 350, evolution: "collectors-album:sticker-book" } },
  { id: "bounty_collectors_album_2", category: "weapon_feat", requiresWeapon: "collectors-album", tier: 2, name: "Refracted Binder", description: "Stamp 6+ Album pages in a single fight with Collector’s Album.", icon: "delapouite/notebook", scope: "single_fight", metric: "trick:album", target: 6, reward: { coins: 700, weapons: ["devils-bargain"], evolution: "collectors-album:foil-edition" } },
  { id: "bounty_collectors_album_3", category: "weapon_mastery", requiresWeapon: "collectors-album", tier: 3, name: "Mint Lock", description: "Match 4+ Holo cards in a single fight with Collector’s Album.", icon: "quoting/card-pickup", scope: "single_fight", metric: "holoCards", target: 4, reward: { coins: 1210, weapons: ["collectors-album"], evolution: "collectors-album:mint-completion" } },
  { id: "bounty_snowball_1", category: "weapon_intro", requiresWeapon: "snowball", tier: 1, name: "Rolling Drift", description: "Score 18 matches across fights with Snowball equipped.", icon: "lorc/snowman", scope: "cumulative", metric: "sets", target: 18, reward: { coins: 330, evolution: "snowball:avalanche-roll" } },
  { id: "bounty_snowball_2", category: "weapon_feat", requiresWeapon: "snowball", tier: 2, name: "Razor Drift", description: "Hit a 7-match clean streak in one fight with Snowball equipped.", icon: "lorc/snowing", scope: "single_fight", metric: "maxCleanStreak", target: 7, reward: { coins: 680, evolution: "snowball:frostbite-glide" } },
  { id: "bounty_snowball_3", category: "weapon_mastery", requiresWeapon: "snowball", tier: 3, name: "Glacial Streak", description: "Reach a 10+ streak in a single fight with Snowball equipped.", icon: "lorc/snowflake-1", scope: "single_fight", metric: "synergy_streaks_max", target: 10, reward: { coins: 1180, weapons: ["snowball"], evolution: "snowball:glacier-juggernaut" } },
  { id: "bounty_glass_sword_1", category: "weapon_intro", requiresWeapon: "glass-sword", tier: 1, name: "Kintsugi Tempo", description: "Score 10 quick matches (<4.5s) across fights with Glass Sword.", icon: "lorc/shard-sword", scope: "cumulative", metric: "quickSets", target: 10, reward: { coins: 370, evolution: "glass-sword:tempered-edge" } },
  { id: "bounty_glass_sword_2", category: "weapon_feat", requiresWeapon: "glass-sword", tier: 2, name: "Permafrost Edge", description: "Score 7+ quick matches in a single fight with Glass Sword equipped.", icon: "lorc/anvil-impact", scope: "single_fight", metric: "quickSets", target: 7, reward: { coins: 720, evolution: "glass-sword:knife-edge-parry" } },
  { id: "bounty_glass_sword_3", category: "weapon_mastery", requiresWeapon: "glass-sword", tier: 3, name: "Hollow Duelist", description: "Reach 120+ base damage on one match with Glass Sword equipped.", icon: "lorc/bowie-knife", scope: "single_fight", metric: "maxBaseDamage", target: 120, reward: { coins: 1240, weapons: ["glass-sword"], evolution: "glass-sword:diamond-cleave" } },
  { id: "bounty_devils_bargain_1", category: "weapon_intro", requiresWeapon: "devils-bargain", tier: 1, name: "Grudge Contract", description: "Score 15 matches across fights with Devil’s Bargain equipped.", icon: "delapouite/devil-mask", scope: "cumulative", metric: "sets", target: 15, reward: { coins: 370, evolution: "devils-bargain:blood-tithe" } },
  { id: "bounty_devils_bargain_2", category: "weapon_feat", requiresWeapon: "devils-bargain", tier: 2, name: "Crimson Gamble", description: "Deal 4,000+ damage in one match turn with Devil’s Bargain equipped.", icon: "zeromancer/heart-minus", scope: "single_fight", metric: "maxSingleHit", target: 4000, reward: { coins: 720, evolution: "devils-bargain:brimstone-contract" } },
  { id: "bounty_devils_bargain_3", category: "weapon_mastery", requiresWeapon: "devils-bargain", tier: 3, name: "Infernal Shatter", description: "Burn 12+ cards in a single fight with Devil’s Bargain equipped.", icon: "skoll/pentacle", scope: "single_fight", metric: "synergy_burn", target: 12, reward: { coins: 1210, weapons: ["devils-bargain"], evolution: "devils-bargain:faustian-zenith" } },
  { id: "bounty_tightrope_1", category: "weapon_intro", requiresWeapon: "tightrope", tier: 1, name: "Tighter Step", description: "Land 8 Tightrope matches touching your last match across fights.", icon: "delapouite/tightrope", scope: "cumulative", metric: "trick:tightrope", target: 8, reward: { coins: 350, evolution: "tightrope:high-wire-act" } },
  { id: "bounty_tightrope_2", category: "weapon_feat", requiresWeapon: "tightrope", tier: 2, name: "Anchored Wire", description: "Land 7+ Tightrope matches in a single fight.", icon: "darkzaitzev/acrobatic", scope: "single_fight", metric: "trick:tightrope", target: 7, reward: { coins: 700, weapons: ["glass-sword"], evolution: "tightrope:compass-walk" } },
  { id: "bounty_tightrope_3", category: "weapon_mastery", requiresWeapon: "tightrope", tier: 3, name: "No-Net Counter", description: "Land 3+ Parries in a single fight with Tightrope equipped.", icon: "delapouite/direction-signs", scope: "single_fight", metric: "parries", target: 3, reward: { coins: 1180, weapons: ["tightrope"], evolution: "tightrope:acrobat-encore" } },
  { id: "bounty_understudy_1", category: "weapon_intro", requiresWeapon: "understudy", tier: 1, name: "Stage Rehearsal", description: "Score 15 matches across fights with Understudy copying a weapon.", icon: "lorc/two-shadows", scope: "cumulative", metric: "sets", target: 15, reward: { coins: 390, evolution: "understudy:dress-rehearsal" } },
  { id: "bounty_understudy_2", category: "weapon_feat", requiresWeapon: "understudy", tier: 2, name: "Quick Encore", description: "Trigger 3+ weapon evolutions in a single fight with Understudy.", icon: "delapouite/theater", scope: "single_fight", metric: "evolutionsTriggered", target: 3, reward: { coins: 740, evolution: "understudy:body-double" } },
  { id: "bounty_understudy_3", category: "weapon_mastery", requiresWeapon: "understudy", tier: 3, name: "Full Ensemble", description: "Have 3+ weapons evolved simultaneously with Understudy equipped.", icon: "lorc/double-face-mask", scope: "single_fight", metric: "maxSimultaneousEvos", target: 3, reward: { coins: 1320, evolution: "understudy:doppelganger-cast" } },
  { id: "bounty_cursed_idol_1", category: "weapon_intro", requiresWeapon: "cursed-idol", tier: 1, name: "Vital Hex", description: "Match 3 Cursed Idol reward cards across fights.", icon: "lorc/totem-head", scope: "cumulative", metric: "trick:curse", target: 3, reward: { coins: 370, evolution: "cursed-idol:evil-eye" } },
  { id: "bounty_cursed_idol_2", category: "weapon_feat", requiresWeapon: "cursed-idol", tier: 2, name: "Orange Banisher", description: "Match 3+ Cursed Idol reward cards in a single fight.", icon: "skoll/evil-eyes", scope: "single_fight", metric: "trick:curse", target: 3, reward: { coins: 740, evolution: "cursed-idol:ancient-relic" } },
  { id: "bounty_cursed_idol_3", category: "weapon_mastery", requiresWeapon: "cursed-idol", tier: 3, name: "Mist Exorcist", description: "Clear 8+ hazards or curses in a single fight with Cursed Idol.", icon: "lorc/cursed-star", scope: "single_fight", metric: "synergy_hazards", target: 8, reward: { coins: 1240, evolution: "cursed-idol:hex-monolith" } },
  { id: "bounty_chain_gang_1", category: "weapon_intro", requiresWeapon: "chain-gang", tier: 1, name: "Sticky Shackles", description: "Match 5 Chained pairs together across fights.", icon: "lorc/crossed-chains", scope: "cumulative", metric: "trick:chain", target: 5, reward: { coins: 350, evolution: "chain-gang:shackle-line" } },
  { id: "bounty_chain_gang_2", category: "weapon_feat", requiresWeapon: "chain-gang", tier: 2, name: "Triangle Breakout", description: "Match 2+ Chained pairs together in a single fight.", icon: "lorc/manacles", scope: "single_fight", metric: "trick:chain", target: 2, reward: { coins: 700, weapons: ["neural-network"], evolution: "chain-gang:ball-and-chain" } },
  { id: "bounty_chain_gang_3", category: "weapon_mastery", requiresWeapon: "chain-gang", tier: 3, name: "Shackled Circuit", description: "Create or pop 10+ board links in a single fight with Chain Gang.", icon: "delapouite/flail", scope: "single_fight", metric: "synergy_links", target: 10, reward: { coins: 1210, evolution: "chain-gang:iron-brotherhood" } },
  { id: "bounty_thorn_bush_1", category: "weapon_intro", requiresWeapon: "thorn-bush", tier: 1, name: "Clutch Prune", description: "Clear 5 Thorn cards in time across fights.", icon: "lorc/thorny-vine", scope: "cumulative", metric: "trick:thorn", target: 5, reward: { coins: 370, evolution: "thorn-bush:rose-garden" } },
  { id: "bounty_thorn_bush_2", category: "weapon_feat", requiresWeapon: "thorn-bush", tier: 2, name: "Thorn Harvester", description: "Clear 4+ Thorn cards in a single fight.", icon: "lorc/rose", scope: "single_fight", metric: "trick:thorn", target: 4, reward: { coins: 720, evolution: "thorn-bush:bramble-patch" } },
  { id: "bounty_thorn_bush_3", category: "weapon_mastery", requiresWeapon: "thorn-bush", tier: 3, name: "Amber Briar", description: "Clear 7+ hazards or thorns in a single fight with Thorn Bush.", icon: "lorc/crown-of-thorns", scope: "single_fight", metric: "synergy_hazards", target: 7, reward: { coins: 1210, evolution: "thorn-bush:crown-of-thorns" } },
  { id: "bounty_rust_1", category: "weapon_intro", requiresWeapon: "rust", tier: 1, name: "Blast-Proof Patina", description: "Match 3 Golden Rust cards across fights.", icon: "delapouite/rusty-sword", scope: "cumulative", metric: "trick:rust", target: 3, reward: { coins: 370, evolution: "rust:patina-polish" } },
  { id: "bounty_rust_2", category: "weapon_feat", requiresWeapon: "rust", tier: 2, name: "Gilded Powder", description: "Match 3+ Golden Rust cards in a single fight.", icon: "delapouite/amphora", scope: "single_fight", metric: "trick:rust", target: 3, reward: { coins: 740, weapons: ["decoy"], evolution: "rust:old-powder" } },
  { id: "bounty_rust_3", category: "weapon_mastery", requiresWeapon: "rust", tier: 3, name: "Vault Alchemist", description: "Collect 32+ coins in a single fight with Rust equipped.", icon: "delapouite/gold-stack", scope: "single_fight", metric: "synergy_coins", target: 32, reward: { coins: 1240, weapons: ["rust"], evolution: "rust:alchemical-gold" } },
  { id: "bounty_tar_pit_1", category: "weapon_intro", requiresWeapon: "tar-pit", tier: 1, name: "Mire Wader", description: "Score 8 matches touching the Tar Pit row across fights.", icon: "delapouite/sticky-boot", scope: "cumulative", metric: "trick:tar", target: 8, reward: { coins: 370, evolution: "tar-pit:quicksand-snare" } },
  { id: "bounty_tar_pit_2", category: "weapon_feat", requiresWeapon: "tar-pit", tier: 2, name: "Row Tracker", description: "Score 7+ Tar Pit matches in a single fight.", icon: "delapouite/swamp", scope: "single_fight", metric: "trick:tar", target: 7, reward: { coins: 720, evolution: "tar-pit:mangrove-mire" } },
  { id: "bounty_tar_pit_3", category: "weapon_mastery", requiresWeapon: "tar-pit", tier: 3, name: "Scorched Mire", description: "Burn 8+ cards in a single fight with Tar Pit equipped.", icon: "lorc/quicksand", scope: "single_fight", metric: "cardsBurned", target: 8, reward: { coins: 1210, weapons: ["tar-pit"], evolution: "tar-pit:fossil-amber" } },
  { id: "bounty_decoy_1", category: "weapon_intro", requiresWeapon: "decoy", tier: 1, name: "Marked Sleuth", description: "Catch 3 Decoy pairs across fights.", icon: "delapouite/plastic-duck", scope: "cumulative", metric: "trick:decoy", target: 3, reward: { coins: 370, evolution: "decoy:private-eye" } },
  { id: "bounty_decoy_2", category: "weapon_feat", requiresWeapon: "decoy", tier: 2, name: "Dead-Eye Catch", description: "Catch 3+ Decoy pairs in a single fight.", icon: "lorc/fedora", scope: "single_fight", metric: "trick:decoy", target: 3, reward: { coins: 740, evolution: "decoy:red-herring" } },
  { id: "bounty_decoy_3", category: "weapon_mastery", requiresWeapon: "decoy", tier: 3, name: "Bluff Anchor", description: "Score 6+ single-difference matches in one fight with Decoy equipped.", icon: "lorc/domino-mask", scope: "single_fight", metric: "oneDiffSets", target: 6, reward: { coins: 1240, weapons: ["decoy"], evolution: "decoy:master-counterfeit" } },
  { id: "bounty_long_fuse_1", category: "weapon_intro", requiresWeapon: "long-fuse", tier: 1, name: "Final Countdown", description: "Match 3 Long-Fuse cards in their hot final window across fights.", icon: "delapouite/time-dynamite", scope: "cumulative", metric: "trick:fuse", target: 3, reward: { coins: 370, evolution: "long-fuse:countdown-rush" } },
  { id: "bounty_long_fuse_2", category: "weapon_feat", requiresWeapon: "long-fuse", tier: 2, name: "Napalm Wire", description: "Match 3+ hot Long-Fuse cards in a single fight.", icon: "delapouite/alarm-clock", scope: "single_fight", metric: "trick:fuse", target: 3, reward: { coins: 740, evolution: "long-fuse:playing-with-fire" } },
  { id: "bounty_long_fuse_3", category: "weapon_mastery", requiresWeapon: "long-fuse", tier: 3, name: "Clutch Defusal", description: "Land 2+ Perfect Parries in one fight with Long Fuse equipped.", icon: "delapouite/matchbox", scope: "single_fight", metric: "perfectParries", target: 2, reward: { coins: 1240, weapons: ["long-fuse"], evolution: "long-fuse:demolition-clock" } },
  { id: "bounty_ice_block_1", category: "weapon_intro", requiresWeapon: "ice-block", tier: 1, name: "Glacial Thaw", description: "Thaw and match 2 Ice Block cards across fights.", icon: "lorc/frozen-block", scope: "cumulative", metric: "trick:ice", target: 2, reward: { coins: 370, evolution: "ice-block:glacier-clock" } },
  { id: "bounty_ice_block_2", category: "weapon_feat", requiresWeapon: "ice-block", tier: 2, name: "Frozen Anchor", description: "Thaw and match 2+ Ice Block cards in a single fight.", icon: "delapouite/iceberg", scope: "single_fight", metric: "trick:ice", target: 2, reward: { coins: 740, evolution: "ice-block:cryo-prism" } },
  { id: "bounty_ice_block_3", category: "weapon_mastery", requiresWeapon: "ice-block", tier: 3, name: "Avalanche Impact", description: "Deal 5,000+ damage in one match turn with Ice Block equipped.", icon: "lorc/ice-cube", scope: "single_fight", metric: "maxSingleHit", target: 5000, reward: { coins: 1270, weapons: ["ice-block"], evolution: "ice-block:absolute-zero" } },
  { id: "bounty_greedy_chest_1", category: "weapon_intro", requiresWeapon: "greedy-chest", tier: 1, name: "Gilded Lid", description: "Cash in 4 Greedy Chests across fights.", icon: "delapouite/mimic-chest", scope: "cumulative", metric: "trick:chest", target: 4, reward: { coins: 350, evolution: "greedy-chest:treasure-hunt" } },
  { id: "bounty_greedy_chest_2", category: "weapon_feat", requiresWeapon: "greedy-chest", tier: 2, name: "Vault Marker", description: "Cash in 3+ Greedy Chests in a single fight.", icon: "skoll/open-treasure-chest", scope: "single_fight", metric: "trick:chest", target: 3, reward: { coins: 700, evolution: "greedy-chest:mimic-bite" } },
  { id: "bounty_greedy_chest_3", category: "weapon_mastery", requiresWeapon: "greedy-chest", tier: 3, name: "Liquidated Hoard", description: "Reach 110+ base damage on a single match with Greedy Chest.", icon: "lorc/crown", scope: "single_fight", metric: "maxBaseDamage", target: 110, reward: { coins: 1240, weapons: ["greedy-chest"], evolution: "greedy-chest:kings-vault" } },
  { id: "bounty_hot_potato_1", category: "weapon_intro", requiresWeapon: "hot-potato", tier: 1, name: "Hot Catch", description: "Match 5 Hot Potato cards across fights.", icon: "delapouite/potato", scope: "cumulative", metric: "trick:potato", target: 5, reward: { coins: 370, evolution: "hot-potato:hot-shrapnel" } },
  { id: "bounty_hot_potato_2", category: "weapon_feat", requiresWeapon: "hot-potato", tier: 2, name: "Quench Juggler", description: "Match 4+ Hot Potato cards in a single fight.", icon: "delapouite/fried-eggs", scope: "single_fight", metric: "trick:potato", target: 4, reward: { coins: 720, evolution: "hot-potato:sizzle-sprint" } },
  { id: "bounty_hot_potato_3", category: "weapon_mastery", requiresWeapon: "hot-potato", tier: 3, name: "Orange Finale", description: "Match 5+ all-Orange matches in one fight with Hot Potato equipped.", icon: "delapouite/fire-gem", scope: "single_fight", metric: "colorSets:red", target: 5, reward: { coins: 1210, weapons: ["hot-potato"], evolution: "hot-potato:volcanic-toss" } },
  { id: "bounty_twin_seed_1", category: "weapon_intro", requiresWeapon: "twin-seed", tier: 1, name: "Linked Sprouts", description: "Pop 6 Twin pairs across fights.", icon: "delapouite/gemini", scope: "cumulative", metric: "trick:twin", target: 6, reward: { coins: 350, evolution: "twin-seed:burning-twins" } },
  { id: "bounty_twin_seed_2", category: "weapon_feat", requiresWeapon: "twin-seed", tier: 2, name: "Double Keg", description: "Pop 5+ Twin pairs in a single fight.", icon: "lorc/twin-shell", scope: "single_fight", metric: "trick:twin", target: 5, reward: { coins: 700, weapons: ["greedy-chest"], evolution: "twin-seed:sprouting-doubles" } },
  { id: "bounty_twin_seed_3", category: "weapon_mastery", requiresWeapon: "twin-seed", tier: 3, name: "Horizon Cleaver", description: "Destroy 16+ cards in a single fight with Twin Seed equipped.", icon: "lorc/body-swapping", scope: "single_fight", metric: "synergy_destruction", target: 16, reward: { coins: 1210, weapons: ["twin-seed"], evolution: "twin-seed:mirrored-echo" } },
  { id: "bounty_fog_lantern_1", category: "weapon_intro", requiresWeapon: "fog-lantern", tier: 1, name: "Lighthouse Watch", description: "Match 5 cards lifted from Fog across fights.", icon: "lorc/lantern-flame", scope: "cumulative", metric: "trick:fog", target: 5, reward: { coins: 370, evolution: "fog-lantern:lighthouse-beam" } },
  { id: "bounty_fog_lantern_2", category: "weapon_feat", requiresWeapon: "fog-lantern", tier: 2, name: "Smoke Bomb", description: "Match 4+ Fog-empowered cards in a single fight.", icon: "delapouite/fog-light", scope: "single_fight", metric: "trick:fog", target: 4, reward: { coins: 720, evolution: "fog-lantern:smoke-bomb" } },
  { id: "bounty_fog_lantern_3", category: "weapon_mastery", requiresWeapon: "fog-lantern", tier: 3, name: "Lantern Sight", description: "Score 4+ Hinted Matches in one fight with Fog Lantern equipped.", icon: "lorc/fluffy-cloud", scope: "single_fight", metric: "hintedSets", target: 4, reward: { coins: 1210, weapons: ["fog-lantern"], evolution: "fog-lantern:whiteout-mirage" } },
  { id: "bounty_field_stone_1", category: "weapon_intro", requiresWeapon: "field-stone", tier: 1, name: "Wide Meadow", description: "Score 16 matches across fights with Field Stone equipped.", icon: "lorc/field", scope: "cumulative", metric: "sets", target: 16, reward: { coins: 320, evolution: "field-stone:fertile-expanse" } },
  { id: "bounty_field_stone_2", category: "weapon_feat", requiresWeapon: "field-stone", tier: 2, name: "Sprawling Slick", description: "Expand the board to 18+ cards in a single fight with Field Stone.", icon: "lorc/stone-sphere", scope: "single_fight", metric: "maxBoardSize", target: 18, reward: { coins: 650, evolution: "field-stone:megalith-quiver" } },
  { id: "bounty_field_stone_3", category: "weapon_mastery", requiresWeapon: "field-stone", tier: 3, name: "Meadow Triad", description: "Match 5+ Ascending Matches (1-2-3) in a single fight with Field Stone.", icon: "lorc/stone-tablet", scope: "single_fight", metric: "numberTriadSets", target: 5, reward: { coins: 1160, weapons: ["field-stone"], evolution: "field-stone:horizon-monolith" } },
  { id: "bounty_growth_seed_1", category: "weapon_intro", requiresWeapon: "growth-seed", tier: 1, name: "Overgrowth Sprout", description: "Reach a 16+ card board in a fight with Growth Seed equipped.", icon: "delapouite/card-exchange", scope: "single_fight", metric: "synergy_field_size_max", target: 16, reward: { coins: 330, evolution: "growth-seed:overgrowth-bloom" } },
  { id: "bounty_growth_seed_2", category: "weapon_feat", requiresWeapon: "growth-seed", tier: 2, name: "Briar Garden", description: "Grow the board to 19+ cards in a single fight with Growth Seed.", icon: "lorc/vine-flower", scope: "single_fight", metric: "maxBoardSize", target: 19, reward: { coins: 700, weapons: ["thorn-bush"], evolution: "growth-seed:sunflower-harvest" } },
  { id: "bounty_growth_seed_3", category: "weapon_mastery", requiresWeapon: "growth-seed", tier: 3, name: "Canopy Catcher", description: "Match 4+ Holo cards in a single fight with Growth Seed.", icon: "lorc/oak", scope: "single_fight", metric: "holoCards", target: 4, reward: { coins: 1180, evolution: "growth-seed:world-tree" } },
  { id: "bounty_clarity_lens_1", category: "weapon_intro", requiresWeapon: "clarity-lens", tier: 1, name: "Clear Focus", description: "Trigger Clarity simplification 4 times across fights.", icon: "lorc/magnifying-glass", scope: "cumulative", metric: "simplifies", target: 4, reward: { coins: 320, evolution: "clarity-lens:crystal-focus" } },
  { id: "bounty_clarity_lens_2", category: "weapon_feat", requiresWeapon: "clarity-lens", tier: 2, name: "Wild Vision", description: "Trigger Clarity simplification 3+ times in a single fight.", icon: "lorc/burning-eye", scope: "single_fight", metric: "simplifies", target: 3, reward: { coins: 650, evolution: "clarity-lens:prism-optics" } },
  { id: "bounty_clarity_lens_3", category: "weapon_mastery", requiresWeapon: "clarity-lens", tier: 3, name: "Astral Lens", description: "Score 6+ single-color matches in one fight with Clarity Lens.", icon: "delapouite/broom", scope: "single_fight", metric: "sameColorSets", target: 6, reward: { coins: 1130, weapons: ["clarity-lens"], evolution: "clarity-lens:omniscient-sweep" } },
  { id: "bounty_wild_card_1", category: "weapon_intro", requiresWeapon: "wild-card", tier: 1, name: "Wild Debut", description: "Match 4 Wild Cards across fights.", icon: "delapouite/card-joker", scope: "cumulative", metric: "trick:wild", target: 4, reward: { coins: 370, evolution: "wild-card:jokers-rainbow" } },
  { id: "bounty_wild_card_2", category: "weapon_feat", requiresWeapon: "wild-card", tier: 2, name: "Joker’s Optics", description: "Match 3+ Wild Cards in a single fight.", icon: "delapouite/jester-hat", scope: "single_fight", metric: "trick:wild", target: 3, reward: { coins: 720, weapons: ["fortunes-blessing"], evolution: "wild-card:stacked-deck" } },
  { id: "bounty_wild_card_3", category: "weapon_mastery", requiresWeapon: "wild-card", tier: 3, name: "Mirage Flush", description: "Match 8+ special or bonus cards in one fight with Wild Card.", icon: "lorc/poker-hand", scope: "single_fight", metric: "bonusCardsMatched", target: 8, reward: { coins: 1240, weapons: ["wild-card"], evolution: "wild-card:chaos-royal" } },
  { id: "bounty_mending_charm_1", category: "weapon_intro", requiresWeapon: "mending-charm", tier: 1, name: "Sanctuary Mend", description: "Trigger 5 heals across fights with Mending Charm equipped.", icon: "lorc/shining-heart", scope: "cumulative", metric: "heals", target: 5, reward: { coins: 320, evolution: "mending-charm:sanctuary-pulse" } },
  { id: "bounty_mending_charm_2", category: "weapon_feat", requiresWeapon: "mending-charm", tier: 2, name: "Ashen Ward", description: "Trigger 5+ heals or full-Heart Overshields in one fight with Mending Charm.", icon: "lorc/fireball", scope: "single_fight", metric: "heals", target: 5, reward: { coins: 680, weapons: ["life-link"], evolution: "mending-charm:phoenix-pyre" } },
  { id: "bounty_mending_charm_3", category: "weapon_mastery", requiresWeapon: "mending-charm", tier: 3, name: "Vessel Ward", description: "Trigger 4+ full-Heart Overshields in a single fight with Mending Charm.", icon: "lorc/heart-bottle", scope: "single_fight", metric: "overheals", target: 4, reward: { coins: 1160, evolution: "mending-charm:immortal-bloom" } },
  { id: "bounty_life_vessel_1", category: "weapon_intro", requiresWeapon: "life-vessel", tier: 1, name: "Pristine Vitality", description: "Trigger 6 heals across fights with Life Vessel equipped.", icon: "lorc/heart-inside", scope: "cumulative", metric: "heals", target: 6, reward: { coins: 330, evolution: "life-vessel:vital-bastion" } },
  { id: "bounty_life_vessel_2", category: "weapon_feat", requiresWeapon: "life-vessel", tier: 2, name: "Phoenix Heart", description: "Trigger 6+ Healing or full-heart synergies in one fight with Life Vessel.", icon: "skoll/hearts", scope: "single_fight", metric: "synergy_vitality", target: 6, reward: { coins: 700, weapons: ["soul-harvest"], evolution: "life-vessel:bloodline-beam" } },
  { id: "bounty_life_vessel_3", category: "weapon_mastery", requiresWeapon: "life-vessel", tier: 3, name: "Heartline Vessel", description: "Score 16+ matches in one fight with Life Vessel equipped.", icon: "lorc/heart-organ", scope: "single_fight", metric: "sets", target: 16, reward: { coins: 1180, evolution: "life-vessel:titans-pulse" } },
  { id: "bounty_life_link_1", category: "weapon_intro", requiresWeapon: "life-link", tier: 1, name: "Grudge Pulse", description: "Trigger 8 explosions across fights with Life Link equipped.", icon: "lorc/broken-heart", scope: "cumulative", metric: "blasts", target: 8, reward: { coins: 370, evolution: "life-link:heartblast-ward" } },
  { id: "bounty_life_link_2", category: "weapon_feat", requiresWeapon: "life-link", tier: 2, name: "Heartline Blast", description: "Trigger 6+ explosions in a single fight with Life Link equipped.", icon: "lorc/bleeding-heart", scope: "single_fight", metric: "blasts", target: 6, reward: { coins: 740, evolution: "life-link:martyrs-retort" } },
  { id: "bounty_life_link_3", category: "weapon_mastery", requiresWeapon: "life-link", tier: 3, name: "Resurgent Pulse", description: "Trigger 8+ Healing or full-heart synergies in one fight with Life Link.", icon: "lorc/burning-passion", scope: "single_fight", metric: "synergy_vitality", target: 8, reward: { coins: 1240, evolution: "life-link:crimson-superpulse" } },
  { id: "bounty_soul_harvest_1", category: "weapon_intro", requiresWeapon: "soul-harvest", tier: 1, name: "Reap the Board", description: "Destroy 20 cards across fights with Soul Harvest equipped.", icon: "lorc/death-note", scope: "cumulative", metric: "synergy_destruction", target: 20, reward: { coins: 370, evolution: "soul-harvest:reapers-toll" } },
  { id: "bounty_soul_harvest_2", category: "weapon_feat", requiresWeapon: "soul-harvest", tier: 2, name: "Soul Snare", description: "Heal 5+ times in a single fight with Soul Harvest equipped.", icon: "lorc/scythe", scope: "single_fight", metric: "heals", target: 5, reward: { coins: 740, evolution: "soul-harvest:pyre-of-souls" } },
  { id: "bounty_soul_harvest_3", category: "weapon_mastery", requiresWeapon: "soul-harvest", tier: 3, name: "Immortal Scythe", description: "Destroy 20+ cards in a single fight with Soul Harvest equipped.", icon: "lorc/ghost", scope: "single_fight", metric: "synergy_destruction", target: 20, reward: { coins: 1270, evolution: "soul-harvest:spectral-choir" } },
  { id: "bounty_revenge_linker_1", category: "weapon_intro", requiresWeapon: "revenge-linker", tier: 1, name: "Tripwire Trap", description: "Create 8 board links across fights with Revenge Linker.", icon: "lorc/linked-rings", scope: "cumulative", metric: "linksCreated", target: 8, reward: { coins: 370, evolution: "revenge-linker:tripwire-web" } },
  { id: "bounty_revenge_linker_2", category: "weapon_feat", requiresWeapon: "revenge-linker", tier: 2, name: "Stitch Counter", description: "Destroy 5+ linked cards in a single fight with Revenge Linker.", icon: "lorc/wolf-trap", scope: "single_fight", metric: "linksDestroyed", target: 5, reward: { coins: 740, evolution: "revenge-linker:trap-counter" } },
  { id: "bounty_revenge_linker_3", category: "weapon_mastery", requiresWeapon: "revenge-linker", tier: 3, name: "Payback Specialist", description: "Defuse 4+ traps or hazards in a single fight with Revenge Linker.", icon: "lorc/crossed-swords", scope: "single_fight", metric: "trapsDefused", target: 4, reward: { coins: 1240, evolution: "revenge-linker:vendetta-matrix" } },
  { id: "bounty_seeker_lens_1", category: "weapon_intro", requiresWeapon: "seeker-lens", tier: 1, name: "Bright Glare", description: "Gain or use 6 Hints across fights with Seeker Lens.", icon: "lorc/light-bulb", scope: "cumulative", metric: "synergy_hints", target: 6, reward: { coins: 330, evolution: "seeker-lens:hoarders-glare" } },
  { id: "bounty_seeker_lens_2", category: "weapon_feat", requiresWeapon: "seeker-lens", tier: 2, name: "Compact Sight", description: "Gain or use 6+ Hints in a single fight with Seeker Lens.", icon: "delapouite/idea", scope: "single_fight", metric: "synergy_hints", target: 6, reward: { coins: 700, evolution: "seeker-lens:seeker-swarm" } },
  { id: "bounty_seeker_lens_3", category: "weapon_mastery", requiresWeapon: "seeker-lens", tier: 3, name: "Eureka Shot", description: "Reach 95+ base damage on a match with Seeker Lens equipped.", icon: "lorc/chained-arrow-heads", scope: "single_fight", metric: "maxBaseDamage", target: 95, reward: { coins: 1180, evolution: "seeker-lens:eureka-flash" } },
  { id: "bounty_crystal_orb_1", category: "weapon_intro", requiresWeapon: "crystal-orb", tier: 1, name: "Crystal Glance", description: "Use 5 Hints across fights with Crystal Orb equipped.", icon: "lorc/floating-crystal", scope: "cumulative", metric: "hintsUsed", target: 5, reward: { coins: 370, evolution: "crystal-orb:time-stop-vault" } },
  { id: "bounty_crystal_orb_2", category: "weapon_feat", requiresWeapon: "crystal-orb", tier: 2, name: "Chrono Bounty", description: "Freeze the clock 4+ times in a single fight with Crystal Orb.", icon: "lorc/crystal-ball", scope: "single_fight", metric: "freezes", target: 4, reward: { coins: 740, weapons: ["seeker-lens"], evolution: "crystal-orb:crystal-garden" } },
  { id: "bounty_crystal_orb_3", category: "weapon_mastery", requiresWeapon: "crystal-orb", tier: 3, name: "Omniscient Seer", description: "Score 5+ Hinted Matches in a single fight with Crystal Orb.", icon: "lorc/gem-pendant", scope: "single_fight", metric: "hintedSets", target: 5, reward: { coins: 1240, weapons: ["crystal-orb"], evolution: "crystal-orb:astral-archive" } },
  { id: "bounty_fortunes_favor_1", category: "weapon_intro", requiresWeapon: "fortunes-favor", tier: 1, name: "Pocket Change", description: "Collect 40 fight coins across runs with Fortune’s Favor.", icon: "lorc/crown-coin", scope: "cumulative", metric: "synergy_coins", target: 40, reward: { coins: 350, evolution: "fortunes-favor:golden-touch" } },
  { id: "bounty_fortunes_favor_2", category: "weapon_feat", requiresWeapon: "fortunes-favor", tier: 2, name: "Coin Baron", description: "Collect 26+ coins in a single fight with Fortune’s Favor.", icon: "willdabeast/gold-bar", scope: "single_fight", metric: "synergy_coins", target: 26, reward: { coins: 720, evolution: "fortunes-favor:gold-rush-blast" } },
  { id: "bounty_fortunes_favor_3", category: "weapon_mastery", requiresWeapon: "fortunes-favor", tier: 3, name: "Midas Cascade", description: "Match 6+ Gold cards in a single fight with Fortune’s Favor.", icon: "lorc/gold-scarab", scope: "single_fight", metric: "goldCards", target: 6, reward: { coins: 1240, evolution: "fortunes-favor:midas-cascade" } },
  { id: "bounty_fortunes_blessing_1", category: "weapon_intro", requiresWeapon: "fortunes-blessing", tier: 1, name: "Alchemist’s Purse", description: "Match 6 Gold cards across fights with Fortune’s Blessing.", icon: "delapouite/two-coins", scope: "cumulative", metric: "goldCards", target: 6, reward: { coins: 390, evolution: "fortunes-blessing:gilded-oracle" } },
  { id: "bounty_fortunes_blessing_2", category: "weapon_feat", requiresWeapon: "fortunes-blessing", tier: 2, name: "Detonator’s Mint", description: "Collect 30+ coins in a single fight with Fortune’s Blessing.", icon: "lorc/treasure-map", scope: "single_fight", metric: "synergy_coins", target: 30, reward: { coins: 770, evolution: "fortunes-blessing:treasure-map" } },
  { id: "bounty_fortunes_blessing_3", category: "weapon_mastery", requiresWeapon: "fortunes-blessing", tier: 3, name: "Sovereign Mint", description: "Gain or use 7+ Hints in a single fight with Fortune’s Blessing.", icon: "lorc/gems", scope: "single_fight", metric: "synergy_hints", target: 7, reward: { coins: 1290, evolution: "fortunes-blessing:sovereign-mint" } },
  { id: "bounty_chrono_shard_1", category: "weapon_intro", requiresWeapon: "chrono-shard", tier: 1, name: "Borrowed Time", description: "Land 10 quick matches across fights with Chrono Shard.", icon: "lorc/hourglass", scope: "cumulative", metric: "quickSets", target: 10, reward: { coins: 330, evolution: "chrono-shard:tempo-lock" } },
  { id: "bounty_chrono_shard_2", category: "weapon_feat", requiresWeapon: "chrono-shard", tier: 2, name: "Steam Tempo", description: "Reach a 5× Speed Combo in a single fight with Chrono Shard.", icon: "delapouite/metronome", scope: "single_fight", metric: "maxCombo", target: 5, reward: { coins: 700, evolution: "chrono-shard:time-sight" } },
  { id: "bounty_chrono_shard_3", category: "weapon_mastery", requiresWeapon: "chrono-shard", tier: 3, name: "Timeless Duel", description: "Score 18+ matches in a single fight with Chrono Shard.", icon: "lorc/sands-of-time", scope: "single_fight", metric: "sets", target: 18, reward: { coins: 1180, weapons: ["chrono-shard"], evolution: "chrono-shard:chronosphere" } },
  { id: "bounty_time_drop_1", category: "weapon_intro", requiresWeapon: "time-drop", tier: 1, name: "Drop in the Clock", description: "Gain 20+ seconds on the clock across fights with Time Drop.", icon: "lorc/stopwatch", scope: "cumulative", metric: "timeGainedSec", target: 20, reward: { coins: 350, evolution: "time-drop:golden-hour" } },
  { id: "bounty_time_drop_2", category: "weapon_feat", requiresWeapon: "time-drop", tier: 2, name: "Rewind Hero", description: "Gain 16+ seconds on the clock in a single fight with Time Drop.", icon: "lorc/shattered-glass", scope: "single_fight", metric: "timeGainedSec", target: 16, reward: { coins: 720, evolution: "time-drop:broken-hourglass" } },
  { id: "bounty_time_drop_3", category: "weapon_mastery", requiresWeapon: "time-drop", tier: 3, name: "Overclocked Minute", description: "Land 4+ Rainbow Matches in a single fight with Time Drop equipped.", icon: "lorc/flower-twirl", scope: "single_fight", metric: "rainbows", target: 4, reward: { coins: 1210, weapons: ["time-drop"], evolution: "time-drop:second-spring" } },
  { id: "bounty_temporal_rift_1", category: "weapon_intro", requiresWeapon: "temporal-rift", tier: 1, name: "Time Echo", description: "Trigger 6 Echo Matches across fights with Temporal Rift.", icon: "lorc/time-trap", scope: "cumulative", metric: "echoes", target: 6, reward: { coins: 390, evolution: "temporal-rift:deja-vu" } },
  { id: "bounty_temporal_rift_2", category: "weapon_feat", requiresWeapon: "temporal-rift", tier: 2, name: "Rift Walker", description: "Trigger 5+ Echo Matches in a single fight with Temporal Rift.", icon: "delapouite/backward-time", scope: "single_fight", metric: "echoes", target: 5, reward: { coins: 790, weapons: ["chain-reaction"], evolution: "temporal-rift:rewind-ward" } },
  { id: "bounty_temporal_rift_3", category: "weapon_mastery", requiresWeapon: "temporal-rift", tier: 3, name: "Grounded Timeloop", description: "Gain 20+ seconds in one fight with Temporal Rift equipped.", icon: "lorc/clockwork", scope: "single_fight", metric: "timeGainedSec", target: 20, reward: { coins: 1290, evolution: "temporal-rift:paradox-loop" } },
  { id: "bounty_catalyst_prism_1", category: "weapon_intro", requiresWeapon: "catalyst-prism", tier: 1, name: "Spark of Change", description: "Trigger 4 Weapon Evolutions across fights with Catalyst Prism.", icon: "delapouite/prism", scope: "cumulative", metric: "evolutionsTriggered", target: 4, reward: { coins: 350, evolution: "catalyst-prism:ignition-catalyst" } },
  { id: "bounty_catalyst_prism_2", category: "weapon_feat", requiresWeapon: "catalyst-prism", tier: 2, name: "Fanfare Prism", description: "Trigger 3+ Weapon Evolutions in a single fight with Catalyst Prism.", icon: "skoll/laser-burst", scope: "single_fight", metric: "evolutionsTriggered", target: 3, reward: { coins: 720, weapons: ["encore-mask"], evolution: "catalyst-prism:prism-cannon" } },
  { id: "bounty_catalyst_prism_3", category: "weapon_mastery", requiresWeapon: "catalyst-prism", tier: 3, name: "Full-Belt Ascension", description: "Have 3+ weapons evolved simultaneously with Catalyst Prism.", icon: "delapouite/star-formation", scope: "single_fight", metric: "maxSimultaneousEvos", target: 3, reward: { coins: 1290, evolution: "catalyst-prism:harmonic-convergence" } },
  { id: "bounty_encore_mask_1", category: "weapon_intro", requiresWeapon: "encore-mask", tier: 1, name: "Take a Bow", description: "Trigger 5 Weapon Evolutions across fights with Encore Mask.", icon: "delapouite/theater-curtains", scope: "cumulative", metric: "evolutionsTriggered", target: 5, reward: { coins: 390, evolution: "encore-mask:second-act" } },
  { id: "bounty_encore_mask_2", category: "weapon_feat", requiresWeapon: "encore-mask", tier: 2, name: "Double Feature", description: "Trigger 4+ Weapon Evolutions in a single fight with Encore Mask.", icon: "delapouite/ticket", scope: "single_fight", metric: "evolutionsTriggered", target: 4, reward: { coins: 770, evolution: "encore-mask:curtain-of-gold" } },
  { id: "bounty_encore_mask_3", category: "weapon_mastery", requiresWeapon: "encore-mask", tier: 3, name: "Showstopper", description: "Deal 6,000+ damage in one match turn with Encore Mask equipped.", icon: "delapouite/hand-ok", scope: "single_fight", metric: "maxSingleHit", target: 6000, reward: { coins: 1350, evolution: "encore-mask:standing-ovation" } },
  { id: "bounty_echo_stone_1", category: "weapon_intro", requiresWeapon: "echo-stone", tier: 1, name: "First Echo", description: "Trigger 6 Echo Matches across fights with Echo Stone equipped.", icon: "lorc/echo-ripples", scope: "cumulative", metric: "echoes", target: 6, reward: { coins: 350, evolution: "echo-stone:resonance-wave" } },
  { id: "bounty_echo_stone_2", category: "weapon_feat", requiresWeapon: "echo-stone", tier: 2, name: "Chamber Chorus", description: "Trigger 5+ Echo Matches in a single fight with Echo Stone equipped.", icon: "lorc/resonance", scope: "single_fight", metric: "echoes", target: 5, reward: { coins: 720, weapons: ["temporal-rift"], evolution: "echo-stone:lullaby-chime" } },
  { id: "bounty_echo_stone_3", category: "weapon_mastery", requiresWeapon: "echo-stone", tier: 3, name: "Harmonic Ground", description: "Trigger 10+ Echo Matches in a single fight with Echo Stone.", icon: "delapouite/harp", scope: "single_fight", metric: "synergy_echoes", target: 10, reward: { coins: 1240, evolution: "echo-stone:echo-bomb-chorus" } },
  { id: "bounty_chain_reaction_1", category: "weapon_intro", requiresWeapon: "chain-reaction", tier: 1, name: "Twin Resonance", description: "Trigger 3 Double-Echoes across fights with Chain Reaction.", icon: "lorc/lightning-branches", scope: "cumulative", metric: "doubleEchoes", target: 3, reward: { coins: 400, evolution: "chain-reaction:feedback-loop" } },
  { id: "bounty_chain_reaction_2", category: "weapon_feat", requiresWeapon: "chain-reaction", tier: 2, name: "Runaway Feedback", description: "Trigger 7+ Echo Matches in a single fight with Chain Reaction.", icon: "various-artists/infinity", scope: "single_fight", metric: "echoes", target: 7, reward: { coins: 810, evolution: "chain-reaction:cascade-beam" } },
  { id: "bounty_chain_reaction_3", category: "weapon_mastery", requiresWeapon: "chain-reaction", tier: 3, name: "Core Meltdown", description: "Trigger 14+ Echo Matches in a single fight with Chain Reaction.", icon: "lorc/crystal-wand", scope: "single_fight", metric: "synergy_echoes", target: 14, reward: { coins: 1380, evolution: "chain-reaction:crystal-choir" } },
  { id: "bounty_cascade_core_1", category: "weapon_intro", requiresWeapon: "cascade-core", tier: 1, name: "Echoes in Flame", description: "Burn 12 cards across fights with Cascade Core equipped.", icon: "lorc/fire-ring", scope: "cumulative", metric: "cardsBurned", target: 12, reward: { coins: 390, evolution: "cascade-core:wildfire-echo" } },
  { id: "bounty_cascade_core_2", category: "weapon_feat", requiresWeapon: "cascade-core", tier: 2, name: "Wildfire Chorus", description: "Burn 12+ cards in a single fight with Cascade Core equipped.", icon: "lorc/flame-spin", scope: "single_fight", metric: "cardsBurned", target: 12, reward: { coins: 770, evolution: "cascade-core:ember-swarm" } },
  { id: "bounty_cascade_core_3", category: "weapon_mastery", requiresWeapon: "cascade-core", tier: 3, name: "Ember Feedback", description: "Burn 18+ cards in a single fight with Cascade Core equipped.", icon: "lorc/sun", scope: "single_fight", metric: "synergy_burn", target: 18, reward: { coins: 1290, evolution: "cascade-core:solar-flare-loop" } },
  { id: "bounty_connector_1", category: "weapon_intro", requiresWeapon: "connector", tier: 1, name: "Thread the Loom", description: "Create 10 board links across fights with Link Stone.", icon: "lorc/chained-heart", scope: "cumulative", metric: "linksCreated", target: 10, reward: { coins: 350, evolution: "connector:living-loom" } },
  { id: "bounty_connector_2", category: "weapon_feat", requiresWeapon: "connector", tier: 2, name: "Loom Tightrope", description: "Destroy 5+ linked cards in a single fight with Link Stone.", icon: "lorc/circuitry", scope: "single_fight", metric: "linksDestroyed", target: 5, reward: { coins: 720, weapons: ["echo-chamber"], evolution: "connector:stitch-and-mend" } },
  { id: "bounty_connector_3", category: "weapon_mastery", requiresWeapon: "connector", tier: 3, name: "Gilded Tapestry", description: "Create or pop 10+ board links in a single fight with Link Stone.", icon: "lorc/sewing-needle", scope: "single_fight", metric: "synergy_links", target: 10, reward: { coins: 1210, weapons: ["connector"], evolution: "connector:circuit-breaker" } },
  { id: "bounty_web_weaver_1", category: "weapon_intro", requiresWeapon: "web-weaver", tier: 1, name: "Sticky Silk", description: "Destroy 10 linked cards across fights with Web Spinner.", icon: "lorc/cobweb", scope: "cumulative", metric: "linksDestroyed", target: 10, reward: { coins: 390, evolution: "web-weaver:silk-snare" } },
  { id: "bounty_web_weaver_2", category: "weapon_feat", requiresWeapon: "web-weaver", tier: 2, name: "Spider’s Network", description: "Destroy 6+ linked cards in a single fight with Web Spinner.", icon: "lorc/spider-web", scope: "single_fight", metric: "linksDestroyed", target: 6, reward: { coins: 790, weapons: ["chain-gang"], evolution: "web-weaver:web-of-echoes" } },
  { id: "bounty_web_weaver_3", category: "weapon_mastery", requiresWeapon: "web-weaver", tier: 3, name: "Vendetta Silk", description: "Create or pop 12+ board links in a single fight with Web Spinner.", icon: "lorc/gem-chain", scope: "single_fight", metric: "synergy_links", target: 12, reward: { coins: 1320, weapons: ["web-weaver"], evolution: "web-weaver:gilded-gossamer" } },
  { id: "bounty_neural_network_1", category: "weapon_intro", requiresWeapon: "neural-network", tier: 1, name: "Branching Bolts", description: "Create 14 links across fights with Neural Network equipped.", icon: "lorc/brainstorm", scope: "cumulative", metric: "linksCreated", target: 14, reward: { coins: 400, evolution: "neural-network:synapse-surge" } },
  { id: "bounty_neural_network_2", category: "weapon_feat", requiresWeapon: "neural-network", tier: 2, name: "Synaptic Twins", description: "Create 7+ links in a single fight with Neural Network.", icon: "lorc/brain", scope: "single_fight", metric: "linksCreated", target: 7, reward: { coins: 810, evolution: "neural-network:deep-learning" } },
  { id: "bounty_neural_network_3", category: "weapon_mastery", requiresWeapon: "neural-network", tier: 3, name: "Total Singularity", description: "Create or pop 14+ board links in a single fight with Neural Network.", icon: "lorc/processor", scope: "single_fight", metric: "synergy_links", target: 14, reward: { coins: 1380, evolution: "neural-network:hivemind-singularity" } },
  { id: "bounty_echo_chamber_1", category: "weapon_intro", requiresWeapon: "echo-chamber", tier: 1, name: "Linked Numbers", description: "Destroy 10 linked cards across fights with Chrono Tether.", icon: "lorc/radar-sweep", scope: "cumulative", metric: "linksDestroyed", target: 10, reward: { coins: 390, evolution: "echo-chamber:overclock-web" } },
  { id: "bounty_echo_chamber_2", category: "weapon_feat", requiresWeapon: "echo-chamber", tier: 2, name: "Clockwork Web", description: "Gain 12+ seconds in a single fight with Chrono Tether.", icon: "lorc/satellite", scope: "single_fight", metric: "timeGainedSec", target: 12, reward: { coins: 770, evolution: "echo-chamber:acoustic-vault" } },
  { id: "bounty_echo_chamber_3", category: "weapon_mastery", requiresWeapon: "echo-chamber", tier: 3, name: "Resonant Hivemind", description: "Make 6+ Ascending Matches (1-2-3) in one fight with Chrono Tether.", icon: "lorc/psychic-waves", scope: "single_fight", metric: "numberTriadSets", target: 6, reward: { coins: 1290, evolution: "echo-chamber:chrono-symphony" } },

  // ── 13 New Armory Weapons (39 Weapon-Linked Bounties -> 39 Evolutions + 5 L1 Exclusives) ──
  { id: "bounty_card_lasso_1", category: "weapon_intro", requiresWeapon: "card-lasso", tier: 1, name: "Wide Loop", description: "Land 8 Card Lasso boxes across fights with Card Lasso equipped.", icon: "delapouite/lasso", scope: "cumulative", metric: "trick:lasso", target: 8, reward: { coins: 330, evolution: "card-lasso:blast-corral" } },
  { id: "bounty_card_lasso_2", category: "weapon_feat", requiresWeapon: "card-lasso", tier: 2, name: "Corner Roundup", description: "Land 6+ Card Lasso boxes in a single fight with Card Lasso equipped.", icon: "lorc/flowers", scope: "single_fight", metric: "trick:lasso", target: 6, reward: { coins: 700, weapons: ["giant-card"], evolution: "card-lasso:ranch-expander" } },
  { id: "bounty_card_lasso_3", category: "weapon_mastery", requiresWeapon: "card-lasso", tier: 3, name: "Ranch Hand", description: "Reach 120+ base damage on one match with Card Lasso equipped.", icon: "lorc/linked-rings", scope: "single_fight", metric: "maxBaseDamage", target: 120, reward: { coins: 1210, weapons: ["card-lasso"], evolution: "card-lasso:hogtie-links" } },

  { id: "bounty_bowling_ball_1", category: "weapon_intro", requiresWeapon: "bowling-ball", tier: 1, name: "Down the Lane", description: "Trigger Bowling Ball 8 times across fights with Bowling Ball equipped.", icon: "delapouite/bowling-strike", scope: "cumulative", metric: "trick:bowling", target: 8, reward: { coins: 330, evolution: "bowling-ball:split-pickup" } },
  { id: "bounty_bowling_ball_2", category: "weapon_feat", requiresWeapon: "bowling-ball", tier: 2, name: "Pin Crusher", description: "Destroy 14+ cards in a single fight with Bowling Ball equipped.", icon: "lorc/fireball", scope: "single_fight", metric: "synergy_destruction", target: 14, reward: { coins: 700, weapons: ["trash-compactor"], evolution: "bowling-ball:alley-inferno" } },
  { id: "bounty_bowling_ball_3", category: "weapon_mastery", requiresWeapon: "bowling-ball", tier: 3, name: "Turkey Time", description: "Trigger Bowling Ball 6+ times in a single fight with Bowling Ball equipped.", icon: "lorc/trophy", scope: "single_fight", metric: "trick:bowling", target: 6, reward: { coins: 1210, weapons: ["bowling-ball"], evolution: "bowling-ball:perfect-game" } },

  { id: "bounty_board_pendulum_1", category: "weapon_intro", requiresWeapon: "board-pendulum", tier: 1, name: "Tick and Tock", description: "Land 8 clean Pendulum swings across fights with Board Pendulum.", icon: "delapouite/pendulum-swing", scope: "cumulative", metric: "trick:pendulum", target: 8, reward: { coins: 370, evolution: "board-pendulum:grand-clockwork" } },
  { id: "bounty_board_pendulum_2", category: "weapon_feat", requiresWeapon: "board-pendulum", tier: 2, name: "Grand Arc", description: "Land 6+ Pendulum swings in a single fight with Board Pendulum.", icon: "lorc/big-wave", scope: "single_fight", metric: "trick:pendulum", target: 6, reward: { coins: 740, evolution: "board-pendulum:shockwave-swing" } },
  { id: "bounty_board_pendulum_3", category: "weapon_mastery", requiresWeapon: "board-pendulum", tier: 3, name: "Perpetual Swing", description: "Reach a 10+ clean match streak in a single fight with Board Pendulum.", icon: "lorc/echo-ripples", scope: "single_fight", metric: "maxCleanStreak", target: 10, reward: { coins: 1270, evolution: "board-pendulum:momentum-echo" } },

  { id: "bounty_long_shot_1", category: "weapon_intro", requiresWeapon: "long-shot", tier: 1, name: "Long Range", description: "Land 8 Long Shot matches across fights with Long Shot equipped.", icon: "delapouite/spyglass", scope: "cumulative", metric: "trick:long_shot", target: 8, reward: { coins: 330, evolution: "long-shot:horizon-beam" } },
  { id: "bounty_long_shot_2", category: "weapon_feat", requiresWeapon: "long-shot", tier: 2, name: "Far Horizon", description: "Land 6+ Long Shot matches in a single fight with Long Shot equipped.", icon: "delapouite/eye-target", scope: "single_fight", metric: "trick:long_shot", target: 6, reward: { coins: 700, weapons: ["board-pendulum"], evolution: "long-shot:eagle-eye-scope" } },
  { id: "bounty_long_shot_3", category: "weapon_mastery", requiresWeapon: "long-shot", tier: 3, name: "Sniper Scope", description: "Score 14+ matches in a single fight with Long Shot equipped.", icon: "lorc/radar-sweep", scope: "single_fight", metric: "sets", target: 14, reward: { coins: 1210, weapons: ["long-shot"], evolution: "long-shot:deep-range-echo" } },

  { id: "bounty_bingo_card_1", category: "weapon_intro", requiresWeapon: "bingo-card", tier: 1, name: "First Daub", description: "Complete 4 BINGO lines across fights with Bingo Card equipped.", icon: "delapouite/bingo", scope: "cumulative", metric: "trick:bingo", target: 4, reward: { coins: 330, evolution: "bingo-card:inked-sockets" } },
  { id: "bounty_bingo_card_2", category: "weapon_feat", requiresWeapon: "bingo-card", tier: 2, name: "Full House", description: "Complete 3+ BINGO lines in a single fight with Bingo Card equipped.", icon: "lorc/clover", scope: "single_fight", metric: "trick:bingo", target: 3, reward: { coins: 700, weapons: ["golden-goose"], evolution: "bingo-card:blackout-slam" } },
  { id: "bounty_bingo_card_3", category: "weapon_mastery", requiresWeapon: "bingo-card", tier: 3, name: "Blackout Caller", description: "Destroy 16+ cards in a single fight with Bingo Card equipped.", icon: "skoll/nuclear-bomb", scope: "single_fight", metric: "synergy_destruction", target: 16, reward: { coins: 1240, weapons: ["bingo-card"], evolution: "bingo-card:lucky-dauber" } },

  { id: "bounty_falling_tiles_1", category: "weapon_intro", requiresWeapon: "falling-tiles", tier: 1, name: "Gravity Well", description: "Trigger Falling Tiles drops 10 times across fights with Falling Tiles.", icon: "delapouite/falling-blocks", scope: "cumulative", metric: "trick:gravity", target: 10, reward: { coins: 330, evolution: "falling-tiles:bedrock-drop" } },
  { id: "bounty_falling_tiles_2", category: "weapon_feat", requiresWeapon: "falling-tiles", tier: 2, name: "Rockslide", description: "Match 8+ Power cards in a single fight with Falling Tiles equipped.", icon: "lorc/stone-sphere", scope: "single_fight", metric: "powerCards", target: 8, reward: { coins: 700, evolution: "falling-tiles:cascade-avalanche" } },
  { id: "bounty_falling_tiles_3", category: "weapon_mastery", requiresWeapon: "falling-tiles", tier: 3, name: "High Drop", description: "Trigger Falling Tiles drops 10+ times in a single fight with Falling Tiles.", icon: "delapouite/stack", scope: "single_fight", metric: "trick:gravity", target: 10, reward: { coins: 1180, weapons: ["falling-tiles"], evolution: "falling-tiles:sky-tower" } },

  { id: "bounty_trash_compactor_1", category: "weapon_intro", requiresWeapon: "trash-compactor", tier: 1, name: "Scrap Yard", description: "Crush 10 cards across fights with Trash Compactor equipped.", icon: "delapouite/crusher", scope: "cumulative", metric: "trick:compactor", target: 10, reward: { coins: 370, evolution: "trash-compactor:scrap-foundry" } },
  { id: "bounty_trash_compactor_2", category: "weapon_feat", requiresWeapon: "trash-compactor", tier: 2, name: "Wall Crusher", description: "Trigger 1+ Board Wipe in a single fight with Trash Compactor equipped.", icon: "lorc/anvil-impact", scope: "single_fight", metric: "boardWipes", target: 1, reward: { coins: 770, evolution: "trash-compactor:hydraulic-press" } },
  { id: "bounty_trash_compactor_3", category: "weapon_mastery", requiresWeapon: "trash-compactor", tier: 3, name: "Compactor Overdrive", description: "Trigger 2+ Board Wipes in a single fight with Trash Compactor equipped.", icon: "lorc/fire-ring", scope: "single_fight", metric: "boardWipes", target: 2, reward: { coins: 1290, evolution: "trash-compactor:garbage-fire" } },

  { id: "bounty_giant_card_1", category: "weapon_intro", requiresWeapon: "giant-card", tier: 1, name: "Big Deal", description: "Match 5 Giant Cards across fights with Giant Card equipped.", icon: "delapouite/giant-card", scope: "cumulative", metric: "trick:giant_card", target: 5, reward: { coins: 370, evolution: "giant-card:colossus-shine" } },
  { id: "bounty_giant_card_2", category: "weapon_feat", requiresWeapon: "giant-card", tier: 2, name: "Colossal Hand", description: "Match 4+ Giant Cards in a single fight with Giant Card equipped.", icon: "delapouite/stone-pile", scope: "single_fight", metric: "trick:giant_card", target: 4, reward: { coins: 770, evolution: "giant-card:titan-footprint" } },
  { id: "bounty_giant_card_3", category: "weapon_mastery", requiresWeapon: "giant-card", tier: 3, name: "Titanic Smash", description: "Score 12+ matches in a single fight with Giant Card equipped.", icon: "lorc/bombing-run", scope: "single_fight", metric: "sets", target: 12, reward: { coins: 1290, evolution: "giant-card:giant-shatter" } },

  { id: "bounty_paint_roller_1", category: "weapon_intro", requiresWeapon: "paint-roller", tier: 1, name: "Fresh Coat", description: "Splash touching cards 8 times across fights with Paint Roller.", icon: "delapouite/paint-roller", scope: "cumulative", metric: "trick:paint_roller", target: 8, reward: { coins: 330, evolution: "paint-roller:marked-primer" } },
  { id: "bounty_paint_roller_2", category: "weapon_feat", requiresWeapon: "paint-roller", tier: 2, name: "Color Wash", description: "Make 6+ same-color matches in a single fight with Paint Roller.", icon: "delapouite/palette", scope: "single_fight", metric: "sameColorSets", target: 6, reward: { coins: 700, weapons: ["polar-opposites"], evolution: "paint-roller:monochrome-flood" } },
  { id: "bounty_paint_roller_3", category: "weapon_mastery", requiresWeapon: "paint-roller", tier: 3, name: "Master Painter", description: "Match 8+ Power cards in a single fight with Paint Roller equipped.", icon: "lorc/water-splash", scope: "single_fight", metric: "powerCards", target: 8, reward: { coins: 1210, weapons: ["paint-roller"], evolution: "paint-roller:wet-varnish" } },

  { id: "bounty_neat_freak_1", category: "weapon_intro", requiresWeapon: "neat-freak", tier: 1, name: "Clean Rows", description: "Land 8 Neat Freak touching clusters across fights with Neat Freak.", icon: "delapouite/feather-duster", scope: "cumulative", metric: "trick:neat_freak", target: 8, reward: { coins: 330, evolution: "neat-freak:prismatic-shelf" } },
  { id: "bounty_neat_freak_2", category: "weapon_feat", requiresWeapon: "neat-freak", tier: 2, name: "Orderly Stack", description: "Land 6+ Neat Freak touching clusters in a single fight with Neat Freak.", icon: "lorc/open-book", scope: "single_fight", metric: "trick:neat_freak", target: 6, reward: { coins: 700, evolution: "neat-freak:tidy-ledger" } },
  { id: "bounty_neat_freak_3", category: "weapon_mastery", requiresWeapon: "neat-freak", tier: 3, name: "White Glove", description: "Reach a 10+ clean match streak in a single fight with Neat Freak.", icon: "lorc/checked-shield", scope: "single_fight", metric: "maxCleanStreak", target: 10, reward: { coins: 1180, weapons: ["neat-freak"], evolution: "neat-freak:spotless-ward" } },

  { id: "bounty_polar_opposites_1", category: "weapon_intro", requiresWeapon: "polar-opposites", tier: 1, name: "Opposite Day", description: "Trigger Polar Opposites 6 times across fights with Polar Opposites.", icon: "delapouite/polar-star", scope: "cumulative", metric: "trick:polar_opposites", target: 6, reward: { coins: 370, evolution: "polar-opposites:magnetic-poles" } },
  { id: "bounty_polar_opposites_2", category: "weapon_feat", requiresWeapon: "polar-opposites", tier: 2, name: "Yin and Yang", description: "Trigger Polar Opposites 5+ times in a single fight with Polar Opposites.", icon: "lorc/rainbow-star", scope: "single_fight", metric: "trick:polar_opposites", target: 5, reward: { coins: 740, evolution: "polar-opposites:spectrum-flip" } },
  { id: "bounty_polar_opposites_3", category: "weapon_mastery", requiresWeapon: "polar-opposites", tier: 3, name: "Polar Vortex", description: "Score 14+ matches in a single fight with Polar Opposites equipped.", icon: "lorc/lightning-arc", scope: "single_fight", metric: "sets", target: 14, reward: { coins: 1270, evolution: "polar-opposites:antimatter-burst" } },

  { id: "bounty_keystone_crown_1", category: "weapon_intro", requiresWeapon: "keystone-crown", tier: 1, name: "Follow the Crown", description: "Match 8 Crowned hub cards across fights with Keystone Crown.", icon: "delapouite/keystone-crown", scope: "cumulative", metric: "trick:keystone", target: 8, reward: { coins: 330, evolution: "keystone-crown:royal-insight" } },
  { id: "bounty_keystone_crown_2", category: "weapon_feat", requiresWeapon: "keystone-crown", tier: 2, name: "Crown Seeker", description: "Match 6+ Crowned hub cards in a single fight with Keystone Crown.", icon: "lorc/crown-coin", scope: "single_fight", metric: "trick:keystone", target: 6, reward: { coins: 700, evolution: "keystone-crown:crown-treasury" } },
  { id: "bounty_keystone_crown_3", category: "weapon_mastery", requiresWeapon: "keystone-crown", tier: 3, name: "Royal Tempo", description: "Land 8+ quick matches in a single fight with Keystone Crown equipped.", icon: "lorc/crown", scope: "single_fight", metric: "quickSets", target: 8, reward: { coins: 1180, weapons: ["keystone-crown"], evolution: "keystone-crown:sovereign-clock" } },

  { id: "bounty_golden_goose_1", category: "weapon_intro", requiresWeapon: "golden-goose", tier: 1, name: "Fragile Nest", description: "Hatch 8 Golden Eggs without cracking the Egg across fights.", icon: "delapouite/golden-egg", scope: "cumulative", metric: "trick:golden_goose", target: 8, reward: { coins: 370, evolution: "golden-goose:twin-nest" } },
  { id: "bounty_golden_goose_2", category: "weapon_feat", requiresWeapon: "golden-goose", tier: 2, name: "Golden Clutch", description: "Hatch 6+ Golden Eggs in a single fight with Golden Goose equipped.", icon: "lorc/eye-shield", scope: "single_fight", metric: "trick:golden_goose", target: 6, reward: { coins: 770, evolution: "golden-goose:gilded-shield" } },
  { id: "bounty_golden_goose_3", category: "weapon_mastery", requiresWeapon: "golden-goose", tier: 3, name: "Gilded Harvest", description: "Match 5+ Holo cards in a single fight with Golden Goose equipped.", icon: "delapouite/fried-eggs", scope: "single_fight", metric: "holoCards", target: 5, reward: { coins: 1290, evolution: "golden-goose:golden-omelet" } },
  { id: "bounty_gen_evo_alchemist", category: "chaos", tier: 0, name: "Evolution Alchemist", description: "Trigger 5 Weapon Evolutions across Adventure fights.", icon: "lorc/crystal-wand", scope: "cumulative", metric: "evolutionsForged", target: 5, reward: { coins: 1500 } },
  { id: "bounty_gen_stars_perfect", category: "explorer", tier: 0, name: "Star Collector", description: "Complete all Optional Challenges on 4 different Adventure stages.", icon: "lorc/flat-star", scope: "save", metric: "perfectStages", target: 4, reward: { coins: 1200, weapons: ["rainbow-charm"] } },
  { id: "bounty_gen_elites", category: "explorer", tier: 0, name: "Giant Slayer", description: "Knock out 3 optional side-branch foes.", icon: "lorc/daemon-skull", scope: "save", metric: "eliteClears", target: 3, reward: { coins: 1400, weapons: ["understudy"] } },
  { id: "bounty_gen_coins", category: "explorer", tier: 0, name: "Treasure Hoard", description: "Accumulate 1,500 lifetime coins across Adventure runs.", icon: "lorc/crown-coin", scope: "save", metric: "lifetimeCoins", target: 1500, reward: { coins: 1500, weapons: ["fortunes-favor"] } },
  { id: "bounty_gen_parries", category: "mastery", tier: 0, name: "Counter Virtuoso", description: "Land 15 Parries across Adventure fights.", icon: "lorc/sword-clash", scope: "cumulative", metric: "parriesLanded", target: 15, reward: { coins: 1200, weapons: ["rally-horn"] } },
  { id: "bounty_gen_roster", category: "roster", tier: 0, name: "Pack Leader", description: "Earn a knockout win with 4 different fighters.", icon: "lorc/trophy", scope: "save", metric: "uniqueFighterWins", target: 4, reward: { coins: 1400, weapons: ["encore-mask"] } },
  { id: "bounty_gen_multi_evo", category: "chaos", tier: 0, name: "Full-Belt Overdrive", description: "Trigger 3 different Weapon Evolutions in the same fight.", icon: "lorc/crystal-shine", scope: "single_fight", metric: "distinctWeaponsEvolved", target: 3, reward: { coins: 1600, weapons: ["catalyst-prism"] } },
  { id: "bounty_gen_purity", category: "mastery", tier: 0, name: "Ascending Mind", description: "Trigger 10 Escalating Purity chains across Adventure fights.", icon: "lorc/lightning-branches", scope: "cumulative", metric: "purityChains", target: 10, reward: { coins: 1200, weapons: ["odd-one-out"] } },
];

/** All 215 Adventure Bounties (207 weapon-linked + 8 general). */
export const BOUNTIES: BountyDef[] = RAW_BOUNTIES.map(buildBounty);

/** The 207 weapon-linked bounties (3 per Armory weapon). */
export const WEAPON_BOUNTIES: readonly BountyDef[] = BOUNTIES.filter(b => Boolean(b.requiresWeapon));

/** The 8 general campaign/combat bounties (no weapon prerequisite). */
export const GENERAL_BOUNTIES: readonly BountyDef[] = BOUNTIES.filter(b => !b.requiresWeapon);

export const BOUNTY_BY_ID: ReadonlyMap<string, BountyDef> = new Map(BOUNTIES.map(b => [b.id, b]));

const BOUNTIES_BY_WEAPON = new Map<string, BountyDef[]>();
const BOUNTY_BY_EVO = new Map<string, BountyDef>();
const BOUNTIES_BY_REWARD_WEAPON = new Map<string, BountyDef[]>();

for (const b of BOUNTIES) {
  if (b.requiresWeapon) {
    const list = BOUNTIES_BY_WEAPON.get(b.requiresWeapon);
    if (list) list.push(b);
    else BOUNTIES_BY_WEAPON.set(b.requiresWeapon, [b]);
  }
  if (b.rewardEvolutionId) {
    BOUNTY_BY_EVO.set(b.rewardEvolutionId, b);
  }
  for (const wId of b.reward.weapons ?? []) {
    const list = BOUNTIES_BY_REWARD_WEAPON.get(wId);
    if (list) list.push(b);
    else BOUNTIES_BY_REWARD_WEAPON.set(wId, [b]);
  }
}

const EMPTY_BOUNTIES: readonly BountyDef[] = [];

export const getBounty = (id: string): BountyDef | undefined => BOUNTY_BY_ID.get(id);

/** All 3 weapon-linked bounties gated by owning `weaponId` (empty array for unknown IDs). */
export const getWeaponBounties = (weaponId: string): readonly BountyDef[] =>
  BOUNTIES_BY_WEAPON.get(weaponId) ?? EMPTY_BOUNTIES;

/** True when the player owns `bounty.requiresWeapon` (or the bounty has no weapon prerequisite). */
export const isBountyWeaponOwned = (
  save: Pick<AdventureSave, 'armory'>,
  bounty: Pick<BountyDef, 'requiresWeapon'>
): boolean => !bounty.requiresWeapon || save.armory.includes(bounty.requiresWeapon);

/**
 * True when `bounty` is currently open to progress and surface on the Bounty Board:
 * requires the Bounty Board unlocked (when provided) AND `bounty.requiresWeapon` owned.
 */
export const isBountyUnlocked = (
  save: Pick<AdventureSave, 'armory'> & Partial<Pick<AdventureSave, 'bountiesUnlocked'>>,
  bounty: Pick<BountyDef, 'requiresWeapon'>
): boolean => save.bountiesUnlocked !== false && isBountyWeaponOwned(save, bounty);

/** Look up the bounty that unlocks a given per-weapon evolution ID (undefined for starter 1-10 ★1 evo). */
export const bountyForEvolution = (evoId: string): BountyDef | undefined => BOUNTY_BY_EVO.get(evoId);

/** All bounties whose reward grants `weaponId` (exclusive or early-access). */
export const weaponUnlockBountiesFor = (weaponId: string): readonly BountyDef[] =>
  BOUNTIES_BY_REWARD_WEAPON.get(weaponId) ?? EMPTY_BOUNTIES;
