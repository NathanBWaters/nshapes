/**
 * Summit Peak — Core Simulation & Build Types (Master Plan v3).
 *
 * Pure data contracts for Summit Peak's 20-attribute synergy graph, 4-tier rarity economy,
 * active-trait randomization, 15 rule-breaking arena-roguelike heroes, duplicate/branching
 * 36-weapon slots & unions, persistent 81-card deck mutations/stamps, difficulty-gated enemy
 * abilities & traps, Big-Brain mini-challenges, Crimson Dares, and Co-Op support.
 */
import type { AttributeName, BoardConnection, Card, CharacterName, Color, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import type { AmbienceBiome } from '@/audio';

/** 4-tier item & weapon rarity (Common -> Uncommon -> Rare -> Legendary). */
export type LabRarity = 1 | 2 | 3 | 4;

/**
 * Effortless persistence badge shown on every Weapon, Relic, and Fighter Passive:
 *  - 'run_grow': Permanently grows stronger across every floor (Spot Power, Bolt Charge, permanent % / Luck).
 *  - 'run': Permanent passive stat, Coin engine, or board rule active every single wave.
 *  - 'wave': Weapon/relic stays on your belt all run, but its board buildup or % ramp resets next wave.
 */
export type LabEffectScope = 'run_grow' | 'run' | 'wave';

export interface LabScopeMeta {
  scope: LabEffectScope;
  label: string;
  short: string;
  icon: IconName;
  color: string;
  bg: string;
  border: string;
  explain: string;
}

export interface LabRarityMeta {
  tier: LabRarity;
  label: string;
  short: string;
  color: string;
  bg: string;
  /** Full-card rarity tint surface (replaces rarity label text!). */
  cardBg: string;
  /** Soft tinted icon tray surface inside rarity-colored cards. */
  iconBg: string;
  border: string;
  /** The colored paper behind the picture on a card, a lighter sheet on it, and its cut edge. */
  paper: string;
  paperLight: string;
  paperEdge: string;
}

/** A Set worth looking for, drawn as three small cards. */
export type LabSetPattern =
  | 'orange' | 'blue' | 'purple' | 'circles' | 'triangles' | 'bolts' | 'ones' | 'twos' | 'threes' | 'sameCount' | 'countUp'
  | 'solid' | 'striped' | 'outline' | 'shadings' | 'shapes' | 'rainbow' | 'identical' | 'different'
  | 'orangeCircles' | 'blueBolts' | 'purpleTriangles';

/** The picture in front of a bullet: one of the 20 attributes, or one of a few plain things. */
export type LabBulletIcon =
  | LabAttrId
  | 'hit' | 'roll' | 'shading' | 'paint' | 'eye' | 'mistake' | 'hourglass' | 'copy' | 'wild' | 'circle' | 'chest' | 'foe' | 'lock' | 'evolve' | 'replay';

export interface LabBullet { icon: LabBulletIcon; text: string }

/** Game-specific glossary terms beyond the 20 run attributes, stored on cards in `itemBullets.ts`. */
export type LabGlossaryTermId =
  | 'sticky'
  | 'gold'
  | 'glass'
  | 'steel'
  | 'wild'
  | 'deck'
  | 'trait'
  | 'all_climb'
  | 'this_floor'
  | 'oil'
  | 'mine'
  | 'copy_mark'
  | 'replay'
  | 'pinata'
  | 'growing'
  | 'hidden_chest'
  | 'spike_trap'
  | 'timed_trap'
  | 'roll'
  | 'lock'
  | 'evolve'
  | 'hint'
  | 'elite_boss'
  | 'board_wipe'
  | 'weapon'
  | 'touch'
  | 'line'
  | 'between'
  | 'fast_set'
  | 'upgraded_card'
  | 'full_hearts';

/** Every explainable game word shown in the Shop's "What do these words mean?" glossary. */
export type LabWordId = LabAttrId | LabGlossaryTermId;

/** Display metadata for a non-attribute glossary term in `itemBullets.ts`. */
export interface LabGlossaryTermMeta {
  label: string;
  icon: IconName;
  color: string;
  bg: string;
  meaning: string;
}

/** What a hero, weapon or item does: at most two good bullets and one bad one (`itemBullets.ts`). */
export interface LabBullets {
  /** What sets it off, said once. */
  when?: string;
  /** The Set that sets it off, drawn as cards. */
  set?: LabSetPattern;
  good: readonly LabBullet[];
  bad?: LabBullet;
  /** Game-specific words on this card to explain in the Shop's "What do these words mean?" list. */
  words?: readonly LabWordId[];
}

/** 20 First-Class Live Run Attributes (progressively revealed only when active in your build!). */
export type LabAttrId =
  | 'slot_power'
  | 'links'
  | 'blast'
  | 'coins'
  | 'fire'
  | 'echo'
  | 'holo'
  | 'board'
  | 'laser'
  | 'ricochet'
  | 'marks'
  | 'shields'
  | 'bolts'
  | 'rainbow'
  | 'prism'
  | 'streak'
  | 'luck'
  | 'crit'
  | 'vitality'
  | 'clones';

export interface LabAttrMeta {
  id: LabAttrId;
  label: string;
  short: string;
  icon: IconName;
  color: string;
  bg: string;
  /** Whether this stat carries across floors ('run') or resets each wave ('wave'). */
  persistence: 'run' | 'wave';
}

// ─── Active Trait Randomization & Hero Anchor ────────────────────────────────

/** Canonical active-trait anchor for heroes that require a trait to never brick ('color' | 'shape' | 'count' | 'shading'). */
export type LabRequiredTrait = 'color' | 'shape' | 'count' | 'number' | 'shading';

/** Active trait set on a floor or after a mid-fight shift. */
export type LabTraitConfig = readonly AttributeName[];

/** Seeded per-floor randomized trait schedule stored on `LabRunState.floorTraitPlan`. */
export interface LabFloorTraitPlanEntry {
  start: LabTraitConfig;
  shift?: LabTraitConfig;
  shiftAtPct?: number;
  banner?: string;
}

// ─── Persistent 81-Card Deck, Mutations, Single-Trait Wilds, Stamps & Forge ──

export type CardMaterial = 'paper' | 'glass' | 'gold' | 'steel';

export type CardStamp =
  | 'oil'
  | 'powder'
  | 'prism'
  | 'mirror'
  | 'time_crystal'
  | 'sticky'
  | 'retrigger';

/** At most 1 trait bit set per card: solves all other active traits honestly for FULL damage! */
export type WildTraitMask = Partial<Record<'color' | 'shape' | 'number' | 'shading', true>>;

/** Persistent stamp on a board mat spot (survives dormant shrink/grow). */
export type BoardSlotStamp = 'none' | 'echo_well' | 'cairn';

export type LabOrchardKind =
  | 'golden_egg'
  | 'greedy_chest'
  | 'bonsai'
  | 'piggy_nest'
  | 'chrysalis';

/** Canonical persistent card in the run's 81-card full-DNA deck (`run.deck`). */
export interface LabDeckCard {
  id: string;
  shape: Shape;
  color: Color;
  number: 1 | 2 | 3;
  shading: 'solid' | 'striped' | 'open';
  material?: CardMaterial;
  stamps?: CardStamp[];
  wildMask?: WildTraitMask;
  retriggerCount?: number;
  stickyCharges?: number;
  holo?: boolean;
  /** Permanently Marked via Bounty Ink (`craft-mark-6`), projected onto board `marked: true`. */
  marked?: boolean;
  bonusPoints?: number;
  bonusMoney?: number;
  isCursedChest?: boolean;
  isBombedChest?: boolean;
  /** Permanently Spiked trap card in the deck (e.g. from Tardigrade Ward con). */
  isTrapSpike?: boolean;
  /** Chrysalis card added to the deck by Prism Chrysalis (grows 3 Sets, then triples damage). */
  isChrysalis?: boolean;
  /** Mirror Splitter card copied permanently into the deck (fires Mirror Laser & bends Lasers). */
  isMirrorSplitter?: boolean;
}

/** Live board card enriched with Master Plan v3 deck/mutation/orchard/trap metadata. */
export type LabCard = Card & {
  deckCardId?: string;
  material?: CardMaterial;
  stamps?: CardStamp[];
  wildMask?: WildTraitMask;
  retriggerCount?: number;
  stickyCharges?: number;
  orchardKind?: LabOrchardKind;
  orchardStacks?: number;
  chestCoins?: number;
  isGoldenBall?: boolean;
  isTrapBomb?: boolean;
  isTrapSpike?: boolean;
  isBrainCard?: boolean;
  /** The shiny card of a Gleam foe: a Set with it pays coins. */
  isGleam?: boolean;
  isCrystalLocked?: boolean;
  crystalHitsLeft?: number;
  isCursedChest?: boolean;
  isBombedChest?: boolean;
  isMirrorSplitter?: boolean;
  isGleamCard?: boolean;
};

// ─── 15 Rule-Breaking Hero Contracts ─────────────────────────────────────────

export interface LabFighterPassiveDef {
  fighter: CharacterName;
  id: string;
  title: string;
  badge: string;
  icon: IconName;
  accent: string;
  /** Whether this passive's main scaling carries all run or resets each wave. */
  scope: LabEffectScope;
  /** Attributes naturally amplified or unlocked by this hero's innate Lab passive. */
  synergies: readonly LabAttrId[];
  /** True when the fighter brings a +/- risk/reward dare. */
  isTradeoff?: boolean;
  /** Crisp 1-sentence plain-English Summit Peak passive. */
  summary: string;
  /** 1:1 Character Starter Kit (2 unique starter weapons — 0 duplicates across all 15 heroes!). */
  starterWeapons: readonly string[];
  starterCoins: number;
  /** Strictly 3 starting Hints on all 15 heroes. */
  starterHints?: number;
  starterLinks?: number;
  /** Luck this hero has from the first floor to the last. */
  starterLuck?: number;
  starterSlotPower?: readonly { slot: number; power: number }[];
  /** Trait anchor so randomized floors never turn off a hero's signature trait ('color' | 'shape'). */
  requiredTrait?: LabRequiredTrait;
  /** Starting Max Hearts override (9 for Orange Tabby; 8 default). */
  maxHearts?: number;
  /** Weapon belt capacity override (3 for Panda, 9 for Bandit Raccoon; 6 default). */
  maxWeapons?: number;
  /** Free Shop Rolls every visit (2 for Bandit Raccoon). */
  freeShopRolls?: number;
  /** Floor clock speed multiplier (0.5 for Sleepy Sloth). */
  clockSpeedMult?: number;
  /** Floor clock starting duration multiplier (0.75 for Sly Fox). */
  clockStartMult?: number;
  /** True for Orange Tabby (9-Lives Blood Shop: trade 1 Max Heart for any eligible Shop item). */
  bloodShopHearts?: boolean;
  /** True for Monkey (Left <-> Right wing board mirror). */
  mirrorBoard?: boolean;
  /** True for Crafty Platypus (base Set match deals 0; Weapons & Procs deal 3x). */
  zeroBaseMatchDmg?: boolean;
  /** Shop price multiplier (1.25 for Plump Pig). */
  shopPriceMult?: number;
  /** Shop coin interest % on entry (25 for Plump Pig). */
  /** Fight coin gain multiplier (0.5 for Orange Tabby). */
  coinGainMult?: number;
  /** Pinned Cairn Sanctuary logical slot index (4 for Cairn Turtle). */
  cairnSlot?: number;
}

/** Alias exported for convenience alongside `LabFighterPassiveDef`. */
export type LabFighterPassive = LabFighterPassiveDef;

// ─── 36-Weapon Roster, Lv 1–5 Upgrades & 2-Way Branching Evolutions ──────────

export type LabWeaponLevel = 1 | 2 | 3 | 4 | 5;

export interface LabWeaponEvoBranch {
  name: string;
  /** Its card in one breath (`itemBullets.ts`). */
  desc: string;
  icon?: IconName;
}

export interface LabWeaponUnionFacets {
  delivery: string;
  payload: string;
}

/** Unique weapon instance on a hero's belt (supports Lv 1–5 upgrades & 2-way branching evolutions). */
export interface LabWeaponSlot {
  uid: string;
  id: string;
  /** Weapon upgrade level (`1..5`), preserved when evolving and upgraded further on evolved weapons. */
  level?: LabWeaponLevel;
  evolvedBranch?: 'A' | 'B';
}

export interface LabWeaponDef {
  id: string;
  name: string;
  icon: IconName;
  accent: string;
  rarity: LabRarity;
  price: number;
  /** Persistence scope of this weapon's effect (all weapons stay equipped all run!). */
  scope: LabEffectScope;
  /** True for board-manipulation weapons (Paint Roller, Falling Tiles, Neat Freak, Oil Canister, etc.). */
  isBoardShaper?: boolean;
  /** Optional crisp red trade-off pill shown on the Shop card. */
  tradeoffLabel?: string;
  /** Which core attributes this weapon directly produces or manipulates on the board. */
  produces: readonly LabAttrId[];
  /** Crisp 1-sentence Mom-readable base rule. */
  summary: string;
  /** Legacy Branch A morph name (matches `evolutionA.name`). */
  evoName: string;
  /** Legacy Branch A morph summary (matches `evolutionA.desc`). */
  evoSummary: string;
  /** Branch A — Board / Deck Engine evolution (<= 12 words). */
  evolutionA: LabWeaponEvoBranch;
  /** Branch B — Explosive Payoff / Nuke evolution (<= 12 words). */
  evolutionB: LabWeaponEvoBranch;
  /** Legacy alias pointing to `evolutionA` so existing callers remain green until 2-way modal wires up. */
  evolution: LabWeaponEvoBranch;
  /** Composable fusion grammar facets (`delivery` + `payload`) for Phase 1 & Phase 2 Unions. */
  unionFacets?: LabWeaponUnionFacets;
  /** Species-wide in-fight mastery target (~8 Sets or 12-15 cards). */
  masteryGoal?: number;
}

// ─── Big-Brain Challenges, Crimson Dares & Relics ────────────────────────────

export type BigBrainChallengeId =
  | 'ascending_ladder'
  | 'color_waltz'
  | 'count_cadence'
  | 'shape_carousel'
  | 'five_star_genius'
  | 'clean_floor'
  | 'chameleon_crown';

export interface BigBrainChallengeDef {
  id: BigBrainChallengeId;
  relicId: string;
  name: string;
  targetSteps: number;
  earnsHint: boolean;
  ruleStamp: string;
}

export type CrimsonDareId =
  | 'hourglass_hoard'
  | 'glass_vow'
  | 'tight_box_vow'
  | 'bombed_chest'
  | 'guillotine_crown'
  | 'clockwork_snare';

export interface CrimsonDareDef {
  id: CrimsonDareId;
  name: string;
  icon: IconName;
  accent: string;
  rarity: LabRarity;
  price: number;
  minDifficulty: LabDifficultyId;
  isTrap: boolean;
  excludedFloors?: readonly number[];
  summary: string;
}

export interface LabRelicDef {
  id: string;
  name: string;
  icon: IconName;
  accent: string;
  rarity: LabRarity;
  price: number;
  /** Persistence scope of this relic's effect (all relics stay equipped all run!). */
  scope: LabEffectScope;
  /** Attribute(s) that feed this converter (`from -> to`). */
  from: readonly LabAttrId[];
  /** Attribute(s) / outcomes produced by this converter. */
  to: readonly LabAttrId[];
  /** Optional +/- tradeoff badge. */
  isTradeoff?: boolean;
  /** Explicit crisp crimson downside shown on the Shop card (e.g. "−15% Fire chance"). */
  tradeoffLabel?: string;
  /** Optional cap on copies per run (e.g., 1 for Unique Legendaries, 2 for Rare Engines). */
  maxStacks?: number;
  /** Crisp 1-sentence plain-English rule (<= 135 chars). */
  summary: string;
  /** Short badge printed on the Relic card (e.g. "Links → Coins"). */
  bridgeLabel: string;
  /** The hero this item was made for (`signatures.ts`). Own hero always unlocked Run 1! */
  signatureOf?: CharacterName;
  /** Painted picture (`PassiveArtIcon`) used instead of the plain icon. */
  artId?: string;
  /** Tag for the 8 Big-Brain Mini-Challenge Relics (4 of which earn +1 Hint!). */
  bigBrainId?: BigBrainChallengeId;
  /** True for the 4 Big-Brain Relics that grant +1 Hint on completion. */
  earnsHint?: boolean;
  /** Tag for manual-only Orchard relics protected by Universal Orchard Immunity. */
  orchardKind?: 'piggy_nest' | 'chrysalis';
  /** Original weapon ID if this relic was promoted from the retired live weapon pool. */
  legacyWeaponId?: string;
  /** Primary build path affinity for soft shop weighting (Path A pure / Path B dual / Path C looper). */
  buildPath?: 'pure' | 'dual' | 'looper' | 'general';
}

// ─── Difficulty, Enemy Abilities, 77+ Alien Roster & Peak Bosses ─────────────

/** How hard the climb is (`difficulty.ts`). */
export type LabDifficultyId = 'relaxed' | 'standard' | 'challenging' | 'big_brain';

export type LabEnemyAbilityId =
  | 'gleam_warmup'
  | 'stall_striker'
  | 'clock_thief'
  | 'board_shrinker'
  | 'thick_shell'
  | 'crystal_locks'
  | 'frost_locker'
  | 'coin_pickpocket'
  | 'bomb_trapper'
  | 'spike_trapper'
  | 'boss_tri_hydra'
  | 'boss_all_brains'
  | 'boss_chrono_zero'
  | 'boss_void_maw'
  | 'boss_quill_star'
  | 'boss_draconis';

export interface LabEnemyAbility {
  id: LabEnemyAbilityId;
  name: string;
  icon: IconName;
  accent: string;
  /** Minimum difficulty where this ability can roll ('challenging' for Bomb & Spike traps!). */
  minDifficulty: LabDifficultyId;
  isTrap?: boolean;
}

export interface LabAlienPoolEntry {
  slug: string;
  name: string;
  icon: IconName;
  biome: AmbienceBiome;
  floors: readonly number[];
  abilityId: LabEnemyAbilityId;
  taunt: string;
  /** True when all 6/6 WebP states are bundled in `alienEnemyAssets.ts`. */
  artComplete: boolean;
}

export interface LabPeakBossDef {
  slug: string;
  name: string;
  title: string;
  icon: IconName;
  abilityId: LabEnemyAbilityId;
  /** Share of the floor's health, so that no boss is the lucky or the unlucky draw. */
  hpMult?: number;
  taunt: string;
  artComplete: boolean;
}

export interface LabEnemyMember {
  name: string;
  icon: IconName;
  tier: number;
  alienSlug: string;
  isBoss: boolean;
  abilityId: LabEnemyAbilityId;
  ability: LabEnemyAbility;
  taunt: string;
  artComplete?: boolean;
}

export interface LabEnemyDef {
  floor: number;
  name: string;
  title: string;
  biome: AmbienceBiome;
  isElite: boolean;
  isBoss: boolean;
  hp: number;
  timerSec: number;
  coinReward: number;
  /** Dynamic active traits at floor start (overridden by seeded `floorTraitPlan` when present). */
  startTraits: readonly AttributeName[];
  /** Optional mid-fight health threshold (0..1) where traits shift or escalate! */
  shiftAtHpPct?: number;
  shiftTraits?: readonly AttributeName[];
  shiftBanner?: string;
  enemy: { name: string; icon: IconName; tier: number; alienSlug: string };
  taunt: string;
  /** Active ability ID & metadata (0 trap abilities on Standard!). */
  abilityId?: LabEnemyAbilityId;
  ability?: LabEnemyAbility;
  minDifficulty?: LabDifficultyId;
  isTrapFoe?: boolean;
  artComplete?: boolean;
  /** Full enemy roster on Endless Floor 7+ (2 foes at F7–17, 3 at F18–28, scaling up every 11 floors). */
  squad?: readonly LabEnemyMember[];
}

export type LabPresetId =
  | 'links_coins_bombs'
  | 'storm_prism'
  | 'pinball_lasers'
  | 'wildfire_smelter'
  | 'speed_overdrive'
  | 'fortress_cannon'
  | 'board_sculptor'
  | 'greedy_smuggler'
  | 'shading_dare'
  | 'fresh'
  | (string & {});

export interface LabPresetDef {
  id: LabPresetId;
  name: string;
  badge: string;
  tagline: string;
  fighter: CharacterName;
  weapons: readonly string[];
  relics: readonly string[];
  evolvedWeapons?: readonly string[];
  startingCoins: number;
  startingLinks: number;
  startingLuck?: number;
  startingSlotPower?: readonly { slot: number; power: number }[];
}

/** Persistent Run Attributes that carry over 100% from floor to floor! */
export interface LabRunAttributes {
  bonusBlastPct: number;
  bonusFirePct: number;
  bonusEchoPct: number;
  bonusHoloPct: number;
  bonusLaserPct: number;
  bonusRicochetPct: number;
  /** Permanent bonus Crit % gained from run-long scaling (2× Crits; >100% unlocks 3× Super Crits!). */
  bonusCritPct: number;
  /** Luck stat: lifts Shop Rarity odds, spawns Gold Cards, and fuels Luck converters! */
  luck: number;
  startingLinks: number;
  startingShields: number;
  boardSizeDelta: number;
  /** Permanent run-long trait-hunt & match-pattern snowballs! */
  boltCharge: number;
  rainbowCount: number;
  uniqueCount: number;
  cloneCount: number;
  /** Permanent run-long flat & multiplier growth stats from Match-Pattern / Snowball / Reroll items. */
  bonusBaseDmg: number;
  bonusMatchDmgPct: number;
  bonusChainPct: number;
  bonusCoinPerMatch: number;
  bonusCritMultPct: number;
  /** Permanent Blast damage multiplier % grown by Unique Catalyst (`unique-snowball`). */
  bonusBlastDmgPct?: number;
  /** Permanent Bounce damage multiplier % grown by Pinball Bumper (`kinetic-coil`). */
  bonusRicochetDmgPct?: number;
  snowballDmg: number;
  /** Permanent all-climb flat damage grown by Frostbite Shiv (`union-frostbite-shiv`, never halved on mistakes!). */
  frostbiteShivDmg?: number;
  /** Hearts lost while holding Nine Lives. */
  nineLives?: number;
  /** Completed Bingo Card lines across the whole climb (+15 damage per line, persistent). */
  bingoCount?: number;
  /** Independent Smelter's Echo contribution (fixes Bug B11 global cap lockout). */
  smeltersEchoPct?: number;
  /** Independent Chain Reaction Echo % contribution so story attribution never bleeds from Prism Compass:A. */
  chainReactionEchoPct?: number;
  /** Independent Zenith Prism Laser % share of `bonusLaserPct` so story attribution never bleeds with Prism Compass. */
  zenithPrismLaserPct?: number;
  /** Pending Shop Mirror relic duplications (each duplicates the next Shop Relic bought for free!). */
  nextRelicDuplicate: number;
  /** Cumulative run counters that fuel cross-floor converters. */
  totalCoinsEarned: number;
  totalCardsBurned: number;
  totalBlastsTriggered: number;
}

/** Per-floor cumulative damage ledger powering the full-climb BattleDamageStory chart! */
export interface LabFloorDamageEntry {
  floor: number;
  foeName: string;
  totalDamage: number;
  bySource: Record<string, number>;
}

/** Snapshot captured as a floor begins so `retryLabFloor` cleanly restores pre-floor state! */
export interface LabFloorEntrySnapshot {
  floor: number;
  hearts: number;
  maxHearts: number;
  coins: number;
  hints: number;
  weapons?: string[];
  weaponLevels?: Record<string, LabWeaponLevel>;
  evolvedWeapons?: string[];
  evolvedBranches?: Record<string, 'A' | 'B'>;
  weaponSlots?: LabWeaponSlot[];
  weaponMastery?: Record<string, number>;
  relics?: string[];
  slotPower: number[];
  boardSlotStamps?: BoardSlotStamp[];
  cairnSlot?: number;
  deck?: LabDeckCard[];
  challengeProgress?: Partial<Record<BigBrainChallengeId, number>>;
  lastChameleonPattern?: string | null;
  activeDares?: CrimsonDareId[];
  dareRuntime?: unknown;
  prismVeilNextFloor?: number;
  freeEvoTokens?: number;
  penguinLaserBonus?: number;
  penguinRainbows?: number;
  axolotlEchoBonus?: number;
  attrs: LabRunAttributes;
  burnedCardsCarry?: number;
  horizonStickyCleared?: number;
  horizonStickyDmgPct?: number;
  stats: LabRunState['stats'];
  floorDamageHistoryLen: number;
  rngState: number;
}

/** Gate D Shop Funnel telemetry tracked across a Summit Peak climb (emitted on single `fight_ended` event). */
export interface LabShopFunnelStats {
  visits: number;
  offersSeen: number;
  archOffersSeen: number;
  nonSigRelicsSeen: number;
  craftsSeen: number;
  buys: number;
  archBuys: number;
  rerolls: number;
  freeRerolls: number;
  whiffShops: number;
  chestsOpened: number;
  /** Transient per-visit flag reset on `enterLabShop`; stripped before PostHog emit. */
  _sawArchThisVisit?: boolean;
}

/** Gate D bounded Shop & Treasure Chest offer ledger (deduped IDs, capped `32 / 6 / 48`). */
export interface LabShopOfferLedger {
  lastShop: string[];
  lastChest: string[];
  offeredRunItems: string[];
}

/** Single offer shown on a Shop roll, with exact price & affordability at decision time. */
export interface LabShopRollOfferSnapshot {
  id: string;
  kind: LabShopOfferKind;
  rarity: LabRarity;
  price: number;
  affordable: boolean;
  /** Weapon offer blocked purely by full belt with no Buy & Fuse partner. */
  beltBlocked?: boolean;
  /** Carried lock from a previous Shop or retained locked from an earlier roll. */
  carried?: boolean;
  sig?: boolean;
  gift?: boolean;
  fit?: boolean;
}

/** One three-card roll inside a Shop visit (`roll === 0` is shop entry; `1+` are rerolls). */
export interface LabShopRollSnapshot {
  roll: number;
  coins: number;
  offers: LabShopRollOfferSnapshot[];
}

/** Treasure Chest choices & outcome right before a Shop visit. */
export interface LabShopChestLog {
  choices: { id: string; kind: LabShopOfferKind; rarity: LabRarity }[];
  pickedId: string | null;
  skippedCoins?: number;
}

/** Chronological player decision recorded during a Shop / Chest visit. */
export type LabShopActionRecord =
  | { type: 'chest_claim'; choiceIndex?: number; itemId: string; kind: LabShopOfferKind; choices: string[] }
  | { type: 'chest_skip'; coins: number; choices: string[] }
  | { type: 'buy'; offerIndex?: number; itemId: string; kind: LabShopOfferKind; price: number; pay: 'coin' | 'heart' | 'gift'; roll: number; targetSlot?: number; upgradeToLevel?: number }
  /** Fusing was removed in favor of Lv 1–5 weapon upgrades: only in older recordings. */
  | { type: 'buy_fuse'; offerIndex?: number; partnerSlotIndex?: number; itemId: string; partnerId: string; unionId: string; price: number; fuseFee: number; pay: 'coin' | 'heart' | 'gift'; roll: number }
  /** Fusing was removed in favor of Lv 1–5 weapon upgrades: only in older recordings. */
  | { type: 'fuse'; slotIndexA?: number; slotIndexB?: number; weaponA: string; weaponB: string; unionId: string; fee: number }
  | { type: 'evolve'; weaponId: string; branch: 'A' | 'B' }
  | { type: 'lock'; offerIndex?: number; itemId: string; price: number; roll: number }
  | { type: 'unlock'; offerIndex?: number; itemId: string; price: number; roll: number }
  | { type: 'reroll'; cost: number; free: boolean; roll: number }
  | { type: 'free_reroll_gift' }
  /** Hearts were for sale until v0.1.513: only in older recordings. */
  | { type: 'heal'; cost: number; heartsAfter: number }
  | { type: 'reorder'; from: number; to: number }
  | { type: 'forge_slot'; slot: number; cost: number }
  | { type: 'forge_link'; cost: number };

/** Compact lossless trace of one Shop + Treasure Chest visit (emitted on single `fight_ended` event). */
export interface LabShopVisitLog {
  /** Upcoming floor this Shop prepared for (e.g. `2` = Shop after Floor 1). */
  forFloor: number;
  coinsIn: number;
  coinsOut: number;
  heartsIn: number;
  heartsOut: number;
  maxHeartsIn: number;
  maxHeartsOut: number;
  beltIn: number;
  beltMax: number;
  chest?: LabShopChestLog;
  rolls: LabShopRollSnapshot[];
  truncatedRolls?: number;
  actions: LabShopActionRecord[];
  truncatedActions?: number;
  offeredIds: string[];
  affordableIds: string[];
  boughtIds: string[];
  skippedIds: string[];
  skippedAffordableIds: string[];
  lockedOutIds: string[];
  healed: boolean;
  /** True while player is still in Shop (remains true on staged Floor N event if they abandon in Shop). */
  leftInShop?: boolean;
}

/** Full cross-floor RunCarryoverState (the Summit Peak persistence contract). */
export interface LabRunState {
  runId: string;
  seed: number;
  rngState: number;
  presetId: LabPresetId;
  fighter: CharacterName;
  /** Missing on climbs saved before difficulties existed: Standard. */
  difficulty?: LabDifficultyId;
  /** Signature items this player has won (`progress.ts`), so shops and chests may offer cameos. */
  unlockedItems?: string[];
  /** True when this climb started with `isFirstRun: true` (affects Floor 1-2 trait plan for deterministic replay). */
  isFirstRun?: boolean;
  /** Seeded randomized per-floor active trait plan (anchors `hero.requiredTrait`). */
  floorTraitPlan?: Record<number, LabFloorTraitPlanEntry>;
  floor: number;
  phase: 'setup' | 'fight' | 'shop' | 'victory' | 'defeat';
  hearts: number;
  maxHearts: number;
  coins: number;
  hints: number;
  /** Remaining floor retries for this climb (starts at 2). */
  retriesLeft: number;
  /** Floor-entry snapshot used when retrying a failed floor. */
  floorEntrySnapshot?: LabFloorEntrySnapshot | null;
  weapons: string[];
  /** Weapon upgrade levels (`1..5`) per weapon ID (carried straight onto evolutions!). */
  weaponLevels?: Record<string, LabWeaponLevel>;
  /** Permanently evolved weapon IDs (active from Turn 1 of every remaining floor!). */
  evolvedWeapons: string[];
  /** Species-wide chosen evolution branch ('A' engine or 'B' payoff) per weapon ID. */
  evolvedBranches?: Record<string, 'A' | 'B'>;
  /** Belt weapon instances supporting Lv 1–5 upgrades and branching evolutions (no duplicates). */
  weaponSlots?: LabWeaponSlot[];
  /** Species-wide in-fight mastery progress per weapon ID. */
  weaponMastery?: Record<string, number>;
  /** Equipped Converter Relics (stackable, unlimited!). */
  relics: string[];
  /** Persistent permanent Spot Power sockets indexed by board slot (0..17). */
  slotPower: number[];
  /** Persistent board-slot stamps ('none' | 'echo_well' | 'cairn') indexed by slot (0..17). */
  boardSlotStamps?: BoardSlotStamp[];
  /** Persistent 81-card full-DNA deck with mutations, single-trait wilds & pop-off stamps. */
  deck?: LabDeckCard[];
  /** Persistent cross-floor attributes. */
  attrs: LabRunAttributes;
  /** 15 rule-breaking hero state fields. */
  maxWeapons?: number;
  freeShopRolls?: number;
  clockSpeedMult?: number;
  clockStartMult?: number;
  bloodShopHearts?: boolean;
  mirrorBoard?: boolean;
  zeroBaseMatchDmg?: boolean;
  penguinLaserBonus?: number;
  penguinRainbows?: number;
  axolotlEchoBonus?: number;
  cairnSlot?: number;
  goldenBallSlot?: number | null;
  /** Active Big-Brain Mini-Challenge streak progress (restored on Retry to block farming). */
  challengeProgress?: Partial<Record<BigBrainChallengeId, number>>;
  /** Active Crimson Dares taken in Shops 2–5. */
  activeDares?: CrimsonDareId[];
  /** Floor where Prism Veil's temporary +1 extra trait applies (`-1` once consumed). */
  prismVeilNextFloor?: number;
  /** Seed-picked Peak Boss slug foreshadowed from Floor 1. */
  selectedBossSlug?: string;
  /** Seed-picked Floor 1–5 alien slugs for this climb. */
  floorEnemySlugs?: Record<number, string>;
  /** Pending free Evolution Forge earned from beating an Elite floor. */
  freeEvoTokens: number;
  /** The Treasure Chest found on this floor. It is opened (1 of 3 items) once the floor is won, before the Shop. */
  pendingTreasure?: LabPendingTreasureChest | null;
  /** Active shop offers when `phase === 'shop'`. */
  shop: LabShopState | null;
  /** Locked shop offers carried cleanly into the next floor's Shop at frozen prices! */
  lockedShopOffers: LabShopOffer[];
  /** Last floor victory summary shown at the top of the Shop screen. */
  lastVictory: LabFloorSummary | null;
  /** Preserved match breakdown history & source totals from the most recent floor (for Shop & End Recap!). */
  lastFloorNumber: number | null;
  lastFloorEnemyName: string | null;
  lastFloorHistory: LabMatchRecord[];
  /** Who dealt the damage of the last floor (`dealtBy` in `credit.ts`). */
  lastFloorSourceDamage: Record<string, number>;
  lastFloorSourceCoins: Record<string, number>;
  lastFloorSourceTriggers: Record<string, number>;
  /** Full-climb floor-by-floor damage history for multi-floor Climb Damage Story graph. */
  floorDamageHistory?: LabFloorDamageEntry[];
  /** Cumulative Sticky cards cleared & permanent Match damage % banked by Horizon Monolith (`field-stone:B`). */
  horizonStickyCleared?: number;
  horizonStickyDmgPct?: number;
  /** Run-wide telemetry for the victory/defeat recap & PostHog. */
  stats: {
    floorsCleared: number;
    totalMatches: number;
    totalDamage: number;
    biggestChainDamage: number;
    longestChainSteps: number;
    totalBlasts: number;
    totalLasers: number;
    totalRicochets: number;
    totalEchoes: number;
    totalLinksSnapped: number;
    totalCrits?: number;
    totalHeals?: number;
    chestsOpened?: number;
    shopBuys: number;
    shopRerolls: number;
    /** Number of floor retries actually consumed during this climb (Gate D). */
    retriesUsed?: number;
    /** 1-indexed attempt number on the current floor (`1` = first try, `2+` = retry; prevents double-counting pre-floor Shop stats). */
    floorAttempt?: number;
    /** Shop offer / whiff funnel metrics (Gate D). */
    shopFunnel?: LabShopFunnelStats;
    /** Bounded ledger of shop & chest item IDs offered (Gate D). */
    shopOffers?: LabShopOfferLedger;
    /** In-progress lossless Shop/Chest visit trace while `phase === 'shop'`. */
    activeShopLog?: LabShopVisitLog | null;
    /** Finalized lossless Shop/Chest visit trace for the Shop immediately preceding the current floor. */
    lastShopLog?: LabShopVisitLog | null;
    /** For the story told at the end (`crewStory.ts`), added up as each floor is won. */
    mistakes?: number;
    fastestFindMs?: number;
    bestSet?: { damage: number; floor: number; foe: string };
  };
}

export interface LabTreasureChestChoice {
  id: string;
  kind: LabShopOfferKind;
  itemId: string;
  rarity: LabRarity;
  tradeoffLabel?: string;
  synergyCallout?: string;
}

export interface LabPendingTreasureChest {
  id: string;
  floor: number;
  slotIndex: number;
  /** Highest rarity among the 3 choices (drives chest glow/aura tier!). */
  peakRarity: LabRarity;
  choices: LabTreasureChestChoice[];
  /** Fallback bonus Coins if the player chooses to recycle all 3 offers. */
  skipCoins: number;
  /** Optional Treasure Map bonus coins (+20¢ per copy) granted on open (claim or skip). */
  mapBonusCoins?: number;
}

export type LabShopOfferKind = 'weapon' | 'relic' | 'craft' | 'dare';

/** Unified Shop Deck-Upgrade or Board-Tile item definition (rolled directly inside the three-card Shop!). */
export interface LabShopCraftDef {
  id: string;
  name: string;
  icon: IconName;
  accent: string;
  rarity: LabRarity;
  price: number;
  summary: string;
  /** Optional synergy tags for soft Shop weighting. */
  tags?: readonly LabAttrId[];
  /** Board-tile placement stamp (clicking & buying opens the live board grid to pick a tile!). */
  boardTileStamp?: 'power' | 'echo_well';
  /** Instant 1-tap starting-links gain on purchase (no slot picker; e.g. `craft-links-2`). */
  startingLinksGain?: number;
  /** Deck mutation kind for instant deck upgrade items (omitted for board-tile/run-upgrade items). */
  craftKind?:
    | 'remove_5_trait'
    | 'repaint_8_trait'
    | 'repaint_8_bolts'
    | 'glass_coat'
    | 'gold_dip'
    | 'gold_bonus'
    | 'sticky_coat'
    | 'steel_forge'
    | 'mark_coat'
    | 'wild_stamp'
    | 'retrigger_pack'
    | 'pop_off_stamp';
  craftCount?: number;
  craftAmount?: number;
  craftStamp?: 'oil_slick' | 'powder_seal' | 'prism_splitter' | 'mirror_stamp' | 'time_crystal' | 'echo_well';
}

export interface LabShopOffer {
  id: string;
  kind: LabShopOfferKind;
  itemId: string;
  rarity: LabRarity;
  price: number;
  sold: boolean;
  /** Shop Lock: freezes this offer & price across rerolls and into the next floor's Shop! */
  locked?: boolean;
  /** Pre-lock price cached when Abyssal Hook discounts a carried-over locked offer (cleanly restores if unlocked). */
  preLockPrice?: number;
  /** True only after this locked offer survives a battle into a subsequent Shop (prevents same-shop lock-buy cheat). */
  lockedFromPrevShop?: boolean;
  /** When buying a weapon you already own, shows current level (`1..4`) being upgraded to `upgradeFromLevel + 1`. */
  upgradeFromLevel?: 1 | 2 | 3 | 4;
  /** Explicit trade-off warning pill if this item carries a downside. */
  tradeoffLabel?: string;
  /** Live synergy callout when this item connects directly to the player's current build! */
  synergyCallout?: string;
  /** It feeds what the hero is about. */
  fitsHero?: boolean;
  /** Your own hero's item, always for sale in the second shop. */
  signature?: boolean;
  /** Black Market made this one free. */
  gift?: boolean;
  /** True when Orange Tabby can pay 1 Max Heart for this item (disabled for +Max Heart items!). */
  bloodShopEligible?: boolean;
}

export interface LabShopState {
  offers: LabShopOffer[];
  /** Live shop rarity odds `[T1%, T2%, T3%, T4%]` driven by floor + Luck. */
  rarityOdds: readonly [number, number, number, number];
  rerollCost: number;
  rerolls: number;
  freeRerollsLeft: number;
  /** Base free rerolls granted on entering this Shop (including first-shop spotlight gift), keeping the paid ladder at 5¢! */
  baseFreeRerolls?: number;
  slotForgeCount: number;
  linkForgeCount: number;
  /** Legacy field preserved as null (high-risk Dare items now roll directly inside `offers`). */
  dareOffer?: CrimsonDareId | null;
}

export interface LabFloorSummary {
  floor: number;
  enemyName: string;
  /** What beating the foe paid. */
  coinReward: number;
  /** All the coins of this floor: what the purse holds now, less what it held when the floor began. Missing in older saves. */
  coinsEarned?: number;
  /** Exact purse total right before the floor clear reward was banked (powers CoinBankAnimation!). */
  coinsBeforeReward?: number;
  /** Exact purse total immediately after the floor clear reward was banked. */
  coinsAfterReward?: number;
  hardenedSlotPower: number;
  gainedStartingLinks: number;
  earnedFreeEvo: boolean;
  matches: number;
  biggestChainDamage: number;
  longestChainSteps: number;
  /** What the build gained on this floor, the biggest step first. Missing in climbs saved before it existed. */
  grew?: LabGrowth[];
}

/** The numbers of a climb that stay up once they have gone up (`growth.ts`). */
export type LabGrowthId =
  | 'crit' | 'crit_damage' | 'holo' | 'blast' | 'blast_damage' | 'fire' | 'laser' | 'ricochet' | 'bounce_damage' | 'echo'
  | 'damage' | 'effects' | 'luck' | 'coins_a_set' | 'bolts' | 'hearts'
  | 'spots' | 'rainbows' | 'uniques' | 'clones'
  | 'heal' | 'shield' | 'seconds' | 'hint';
export interface LabGain { id: LabGrowthId; amount: number }
export interface LabGrowth { id: LabGrowthId; from: number; to: number }

export type ChainStepKind =
  | 'match'
  | 'fighter'
  | 'link'
  | 'coin'
  | 'damage'
  | 'blast'
  | 'fire'
  | 'laser'
  | 'ricochet'
  | 'slot_power'
  | 'echo'
  | 'holo'
  | 'clarity'
  | 'pinata'
  | 'mark'
  | 'shield'
  | 'bolt'
  | 'rainbow'
  | 'prism'
  | 'streak'
  | 'luck'
  | 'crit'
  | 'heal'
  | 'boost'
  | 'board';

/** One reason a hit is worth what it is: a spot, a card, an item, the hero or the foe (`story.ts`). */
export interface LabBoost {
  /** `relic:<id>`, `weapon:<id>`, `fighter:<name>`, `card:<what>`, `foe:<habit>`, or `board` for the Set itself. */
  ref: string;
  /** What it did, in a few characters: "+20" or "×1.5". */
  say: string;
  /** The damage of the hit once it has done it. */
  to: number;
  /** It made the hit weaker. */
  bad?: true;
}

/** Visual card effect played directly on affected board cards via TrioEvo's real VFX! */
export type ChainVfxKind =
  | 'explosion'
  | 'flame'
  | 'beam'
  | 'zap'
  | 'sparkle'
  | 'anvil'
  | 'coin'
  | 'shield'
  | 'starburst'
  | 'ring';

/** Options passed when resolving a Set match action. */
export interface LabMatchOptions {
  isEcho?: boolean;
  /** True when the player used a Hint on this Set (steps down 1 full active-trait tier!). */
  hinted?: boolean;
  /** True when a Full Wildcard completed this Set (deals half damage `0.5×`!). */
  usedFullWild?: boolean;
  /** True for Monkey's mirrored opposite-wing volley (prevents mirror-of-mirror loops). */
  isMirrorWave?: boolean;
}

/** Result contract for `resolveLabMatch` with whole-chain `traitMult` and `hinted` tracking. */
export interface LabMatchResult {
  valid: boolean;
  run: LabRunState;
  fight: LabFightState;
  steps: ChainStep[];
  totalDamage: number;
  totalCoins: number;
  foeDefeated: boolean;
  isRainbow: boolean;
  /** Whole-chain active-trait multiplier applied to this match (×1 / ×2 / ×8 manual; stepped down if hinted). */
  traitMult?: number;
  hinted?: boolean;
  /** What the foe did after this Set (a zap, spikes, a thaw), to be said and heard. */
  foeEvents?: { type: string; message: string; heartsDelta?: number; byAbility?: LabEnemyAbilityId }[];
  /** Present when this Set knocked out one member of a multi-foe Endless squad while more foes remain. */
  squadKo?: { index: number; name: string; nextName: string; remaining: number };
}

/** One visual, causal beat played sequentially in the Balatro-style Chain Theater! */
export interface ChainStep {
  id: string;
  kind: ChainStepKind;
  /** ID of the weapon, relic, or fighter that bounces on this beat (`weapon:<id>`, `relic:<id>`, `fighter:<name>`, or `board`). */
  sourceRef: string;
  sourceName: string;
  icon: IconName;
  accent: string;
  /** Short causal arrow caption (e.g. "5 Links → +10 Coins"). */
  causeText: string;
  /** Punchy badge popped above the bouncing source (e.g. "+10¢", "BLAST ×2!", "+32"). */
  badge: string;
  damageDelta: number;
  coinsDelta: number;
  /** What this step raised, for the climb or for this floor. */
  gains?: LabGain[];
  /** Who made this step's damage what it is, in the order it is told (`story.ts`). */
  story?: { from: number; boosts: LabBoost[] };
  /** Said at its seat instead of what it paid or raised, when that is only half the news. */
  say?: string;
  /** Only while a hit is told beat by beat: the damage that reaches the foe on this beat. Without it: all of it. */
  lands?: number;
  /** A beat that made the hit weaker. */
  bad?: true;
  /** True when boosted by a 2× Critical Hit! */
  isCrit?: boolean;
  /** True when boosted by an overflow >100% 3× Super Crit! */
  isSuperCrit?: boolean;
  /** True when this step belonged to a Hinted Set (stepped down 1 active-trait tier). */
  hinted?: boolean;
  /** Sequential fresh-refill wave index (0..9) for animated wave playback. */
  waveIndex?: number;
  /** Board slot indices to play card VFX on this exact beat. */
  affectedSlots: number[];
  /** Real papercraft VFX primitive rendered on `affectedSlots` (Explosion, Beam, Flames, Sparkles...). */
  vfx: ChainVfxKind;
  /** Optional weapon voice ID passed into `band.storyBeat` for harmonic ascending audio! */
  weaponVoiceId?: string;
  /** Attribute pill in the Live Stats Strip that lights up on this beat. */
  highlightAttr?: LabAttrId;
  /** Audio timbre cue played in key with the live battle music! */
  sound:
    | 'match'
    | 'fighter'
    | 'link'
    | 'coin'
    | 'blast'
    | 'fire'
    | 'laser'
    | 'ricochet'
    | 'anvil'
    | 'echo'
    | 'holo'
    | 'clarity'
    | 'shield'
    | 'rainbow'
    | 'luck'
    | 'drum'
    | 'heal'
    | 'time'
    | 'pinata'
    | 'pinataBreak'
    | 'grow'
    | 'stamp'
    | 'free'
    | 'boost'
    | 'price'
    | 'crit';
}

export interface LabMatchRecord {
  matchNum: number;
  /** Fight elapsed ms when this match was made (drives BattleDamageStory timeline X-axis). */
  elapsedMs?: number;
  /** Snapshot of the 3 matched cards as they appeared on the board at match time. */
  cards: Card[];
  /** Board slot indices of those 3 matched cards. */
  matchedSlots: number[];
  /** Permanent Spot Power on each of the 3 matched slots right when matched. */
  slotPowers: number[];
  /** Active traits on the board when this match was made. */
  activeAttributes: AttributeName[];
  /** Whole-chain active-trait multiplier applied on this match. */
  traitMult?: number;
  /** True when this Set used a Hint. */
  hinted?: boolean;
  /** True when this Set used a Full Wildcard. */
  usedFullWild?: boolean;
  /** Full left-to-right causal chain steps triggered by this match (including Echoes). */
  steps: ChainStep[];
  totalDamage: number;
  totalCoins: number;
  isRainbow: boolean;
  isAllUnique: boolean;
  isAllBolts: boolean;
  isAllSameEverything?: boolean;
  isAllDiffShapes?: boolean;
  isAllDiffNumbers?: boolean;
  isAllDiffShading?: boolean;
  foeHpBefore: number;
  foeHpAfter: number;
  foeDefeated: boolean;
}

export interface LabFightState {
  floor: number;
  enemy: LabEnemyDef;
  foeHp: number;
  foeMaxHp: number;
  /** Per-member live HP for multi-foe Endless waves (`sum(squadHps) === foeHp`). */
  squadHps?: number[];
  /** Per-member max HP for multi-foe Endless waves (`sum(squadMaxHps) === foeMaxHp`). */
  squadMaxHps?: number[];
  /** Index of the active front enemy currently taking damage in a multi-foe Endless wave. */
  squadIndex?: number;
  timeLeftMs: number;
  timerTotalMs: number;
  board: LabCard[];
  connections: BoardConnection[];
  /** Live per-slot permanent Spot Power (starts from `run.slotPower`, grows in-fight!). */
  slotPower: number[];
  /** Snapshot of `slotPower` at floor open so we know how much NEW Spot Power was forged this battle. */
  openingSlotPower: number[];
  /** Persistent board-slot stamps active on this fight's board. */
  boardSlotStamps?: BoardSlotStamp[];
  /** Pinned Cairn Sanctuary logical slot (4 for Cairn Turtle). */
  cairnSlot?: number;
  /** Corgi's active Golden Ball board slot & card ID. */
  goldenBallSlot?: number | null;
  goldenBallCardId?: string | null;
  /** Slots currently coated in Oil Slick (Ember Tiger & Oil Canister). */
  oiledSlots?: number[];
  /** Active enemy ability ID for this floor. */
  enemyAbilityId?: LabEnemyAbilityId;
  /** Coins currently held by Coin Pickpocket (doubles back on win!). */
  stolenCoinsPot?: number;
  /** Slots currently holding active enemy/dare traps (Challenging & Big Brain only). */
  activeTrapSlots?: number[];
  /** Clock time gained this floor (capped at +15s per floor). */
  clockGainUsedMs?: number;
  /** Active traits (`shape`, `color`, `number`, `shading` — randomized per floor & mid-fight!). */
  activeAttributes: AttributeName[];
  baseAttributes: AttributeName[];
  /** True once this floor's mid-fight Trait Shift has triggered. */
  traitShifted: boolean;
  /** Transient banner caption when a mid-fight Trait Shift fires. */
  traitShiftBanner: string | null;
  simplifiedTrait: AttributeName | null;
  clarityMatchesLeft: number;
  /** Live Shields in this battle (blocks mistakes + feeds Shield converters!). */
  shields: number;
  /** Live fast-match Speed Streak counter. */
  streak: number;
  /** Board slot indices touched by the previous manual match (feeds Mirror Shard). */
  lastMatchedSlots: number[];
  matches: number;
  mistakes: number;
  hintsUsed: number;
  hintedMatches?: number;
  /** Inter-match find durations (ms) for PostHog pacing metrics. */
  findTimesMs: number[];
  /** Frequency map of firing chain sources (`weapon:*`, `relic:*`, `fighter:*`) for PostHog build telemetry. */
  sourceTriggers: Record<string, number>;
  /** Cumulative floor damage dealt per chain source (`board`, `weapon:*`, `relic:*`, `fighter:*`). */
  sourceDamage: Record<string, number>;
  /** Cumulative floor coins generated per chain source. */
  sourceCoins: Record<string, number>;
  /** Full chronological match breakdown log for this floor. */
  matchHistory: LabMatchRecord[];
  lastMatchAtMs: number;
  elapsedMs: number;
  damageDealt: number;
  biggestChainDamage: number;
  longestChainSteps: number;
  coinsEarnedThisFight: number;
  blastsThisFight: number;
  lasersThisFight: number;
  ricochetsThisFight: number;
  echoesThisFight: number;
  linksSnappedThisFight: number;
  luckyCritsThisFight: number;
  /** Real 2× Critical Hits & 3× Super Crits rolled this floor. */
  critsThisFight: number;
  superCritsThisFight: number;
  /** Heart heals & full-heart bursts triggered this floor. */
  healsThisFight: number;
  overhealsThisFight: number;
  /** Running carry counters for multi-card & multi-crit converters. */
  blastedCardsCarry: number;
  burnedCardsCarry: number;
  ricochetBounceCarry: number;
  critTriggerCarry: number;
  /** Cumulative Sticky cards cleared & permanent Match damage % banked by Horizon Monolith (`field-stone:B`). */
  horizonStickyCleared?: number;
  horizonStickyDmgPct?: number;
  /** Per-wave once-per-battle flags (Phoenix Feather, Link Mender). */
  phoenixUsedThisFight?: boolean;
  nineLivesUsedThisFight?: boolean;
  /** Per-fight state for Bingo Card, Golden Goose, Cryo Capacitor, Polar Opposites, Flawless Crystal & Amplifier Coil. */
  bingoStampedSlots?: number[];
  bingoCount?: number;
  goldenEggSlot?: number | null;
  goldenEggCardId?: string | null;
  cryoSlot?: number | null;
  cryoMatchesLeft?: number;
  wantedTrait?: { attr: 'color' | 'shape'; value: string } | null;
  prevMatchColors?: Color[];
  prevMatchShapes?: Shape[];
  flawlessStacks?: number;
  overchargeNextProc?: number;
  /** Live Big-Brain challenge streak progress on this floor. */
  challengeProgress?: Partial<Record<BigBrainChallengeId, number>>;
  /** Co-Op knocked-out cage state (awaiting floor clear / ally rescue). */
  caged?: boolean;
  /** Live per-fight bonuses ramped by weapons/converters/passives. */
  tempEchoBonusPct: number;
  /** Per-fight Echo % contributed specifically by Crit Echo (isolated from Echo Stone:B). */
  critEchoBonusPct?: number;
  /** Per-fight Echo % contributed specifically by Mirage Chorus (`union-mirage-chorus`). */
  mirageChorusEchoPct?: number;
  tempFireBonusPct: number;
  tempBlastBonusPct: number;
  tempLaserBonusPct: number;
  tempRicochetBonusPct: number;
  tempCritBonusPct: number;
  /** Wave damage % bonus accumulated this floor by Overclock Drum (`tempo-engine`). */
  tempMatchDmgPct?: number;
  /** Stored Piñata bonus damage on this floor from Confetti Keg (`union-confetti-keg`). */
  pinataBonusDmg?: number;
  /** Peak count of simultaneous Marked cards observed on the board this floor (Gate D). */
  peakBoardMarks?: number;
  /** Carryover coin counter for Money Cannon (`4 damage per 5 coins`). */
  moneyCannonCarry?: number;
  /** Unique card sequence counter so replaced cards always get fresh IDs. */
  cardSeq: number;
  /** Damped-entropy proc accumulators keyed by proc channel (`blast`, `fire`, `laser`, `ricochet`, `echo`, `crit`, `link`). */
  procAccum?: Record<string, number>;
  /** Board slot index hiding a secret Treasure Chest glowing behind its card (null if none / claimed). */
  hiddenChestSlot?: number | null;
  /** True once this floor's Hidden Treasure Chest was uncovered and triggered. */
  hiddenChestFound?: boolean;
  /** Last resolved chain steps for the Chain Theater. */
  lastChain: ChainStep[];
  lastChainId: number;
  lastChainTotalDamage: number;
  lastChainTotalCoins: number;
  lastMatchColor?: Color;
  /** Currently highlighted Hint card IDs on this board (preserved across pause/resume so a spent Hint is never lost). */
  activeHintCardIds?: string[];
  status: 'playing' | 'won' | 'lost';
}
