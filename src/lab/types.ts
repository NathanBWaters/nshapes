/**
 * Summit Peak — Core Simulation & Build Types.
 *
 * Pure data contracts for Summit Peak's 19-attribute synergy graph, 4-tier rarity economy,
 * 2×/3× Critical Hit system, Vitality/Overheal sustain, cross-floor carryover, and Co-Op support.
 */
import type { AttributeName, BoardConnection, Card, CharacterName, Color, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import type { AmbienceBiome } from '@/audio';

/** 4-tier item & weapon rarity (Common -> Uncommon -> Rare -> Legendary). */
export type LabRarity = 1 | 2 | 3 | 4;

/**
 * Effortless persistence badge shown on every Weapon, Relic, and Fighter Passive:
 *  - 'run_grow': Permanently grows stronger across every floor (Slot Power, Bolt Charge, permanent % / Luck).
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
}

/** A Set worth looking for, drawn as three small cards. */
export type LabSetPattern =
  | 'orange' | 'blue' | 'purple' | 'circles' | 'triangles' | 'bolts' | 'ones' | 'twos' | 'threes' | 'sameCount' | 'countUp'
  | 'solid' | 'striped' | 'outline' | 'shadings' | 'shapes' | 'rainbow' | 'identical' | 'different'
  | 'orangeCircles' | 'blueBolts' | 'purpleTriangles';

/** The picture in front of a bullet: one of the 20 attributes, or one of a few plain things. */
export type LabBulletIcon =
  | LabAttrId
  | 'hit' | 'roll' | 'shading' | 'paint' | 'eye' | 'mistake' | 'hourglass' | 'copy' | 'wild' | 'circle' | 'chest' | 'foe' | 'lock' | 'evolve';

export interface LabBullet { icon: LabBulletIcon; text: string }

/** What a hero, weapon or item does: at most two good bullets and one bad one (`itemBullets.ts`). */
export interface LabBullets {
  /** What sets it off, said once. */
  when?: string;
  /** The Set that sets it off, drawn as cards. */
  set?: LabSetPattern;
  good: readonly LabBullet[];
  bad?: LabBullet;
  /** A small extra was left off the card; My Build offers the full rule. */
  trimmed?: true;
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
  /** 1:1 Character Starter Kit (1–2 signature weapons + starting coins/board setup). */
  starterWeapons: readonly string[];
  starterCoins: number;
  starterLinks?: number;
  /** Luck this hero has from the first floor to the last. */
  starterLuck?: number;
  starterSlotPower?: readonly { slot: number; power: number }[];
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
  /** True for board-manipulation weapons (Paint Roller, Falling Tiles, Neat Freak, Clarity Lens, etc.). */
  isBoardShaper?: boolean;
  /** Optional crisp red trade-off pill shown on the Shop card. */
  tradeoffLabel?: string;
  /** Which core attributes this weapon directly produces or manipulates on the board. */
  produces: readonly LabAttrId[];
  /** Crisp 1-sentence Mom-readable base rule. */
  summary: string;
  /** Permanent evolution morph name (zero {evo} counter soup, stays active all run!). */
  evoName: string;
  /** Crisp 1-sentence Mom-readable permanent morph rule. */
  evoSummary: string;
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
  /** Explicit crisp crimson downside shown on the Shop card (e.g. "−20% Fire %"). */
  tradeoffLabel?: string;
  /** Optional cap on copies per run (e.g., 1 for Unique Legendaries, 2 for Rare Engines). */
  maxStacks?: number;
  /** Crisp 1-sentence plain-English rule (<= 125 chars). */
  summary: string;
  /** Short badge printed on the Relic card (e.g. "Links → Coins"). */
  bridgeLabel: string;
  /** The hero this item was made for: hidden until a climb is won as them (`signatures.ts`). */
  signatureOf?: CharacterName;
  /** Painted picture (`PassiveArtIcon`) used instead of the plain icon. */
  artId?: string;
}

/** How hard the climb is (`difficulty.ts`). */
export type LabDifficultyId = 'standard' | 'challenging' | 'big_brain';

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
  /** Dynamic active traits at floor start (e.g. 2D Shape+Color -> shifting 2D -> 3D -> 4D Shading!). */
  startTraits: readonly AttributeName[];
  /** Optional mid-fight HP threshold (0..1) where traits shift or escalate! */
  shiftAtHpPct?: number;
  shiftTraits?: readonly AttributeName[];
  shiftBanner?: string;
  enemy: { name: string; icon: IconName; tier: number; alienSlug: string };
  taunt: string;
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
  /** Luck stat: lifts Shop Rarity odds (T2/T3/T4), spawns Gold Cards, and fuels Luck converters! */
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
  snowballDmg: number;
  /** Hearts lost while holding Nine Lives, and max hearts grown by High Tide (both capped). */
  nineLives?: number;
  highTide?: number;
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
  evolvedWeapons?: string[];
  relics?: string[];
  slotPower: number[];
  attrs: LabRunAttributes;
  stats: LabRunState['stats'];
  floorDamageHistoryLen: number;
  rngState: number;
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
  /** Signature items this player has won (`progress.ts`), so shops and chests may offer them. */
  unlockedItems?: string[];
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
  /** Permanently evolved weapon IDs (active from Turn 1 of every remaining floor!). */
  evolvedWeapons: string[];
  /** Equipped Converter Relics (stackable, unlimited!). */
  relics: string[];
  /** Persistent permanent Board-Slot Power sockets indexed by board slot (0..17). */
  slotPower: number[];
  /** Persistent cross-floor attributes. */
  attrs: LabRunAttributes;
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
  lastFloorSourceDamage: Record<string, number>;
  lastFloorSourceCoins: Record<string, number>;
  lastFloorSourceTriggers: Record<string, number>;
  /** Full-climb floor-by-floor damage history for multi-floor Climb Damage Story graph. */
  floorDamageHistory?: LabFloorDamageEntry[];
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
}

export type LabShopOfferKind = 'weapon' | 'relic';

export interface LabShopOffer {
  id: string;
  kind: LabShopOfferKind;
  itemId: string;
  rarity: LabRarity;
  price: number;
  sold: boolean;
  /** Shop Lock: freezes this offer & price across rerolls and into the next floor's Shop! */
  locked?: boolean;
  /** Pre-lock price cached when Abyssal Hook discounts a locked offer (cleanly restores if unlocked). */
  preLockPrice?: number;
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
}

export interface LabShopState {
  offers: LabShopOffer[];
  /** Live shop rarity odds `[T1%, T2%, T3%, T4%]` driven by floor + Luck. */
  rarityOdds: readonly [number, number, number, number];
  rerollCost: number;
  rerolls: number;
  freeRerollsLeft: number;
  slotForgeCount: number;
  linkForgeCount: number;
  healed: boolean;
}

export interface LabFloorSummary {
  floor: number;
  enemyName: string;
  coinReward: number;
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
  | 'crit' | 'crit_damage' | 'holo' | 'blast' | 'fire' | 'laser' | 'ricochet' | 'echo'
  | 'damage' | 'effects' | 'luck' | 'coins_a_set' | 'bolts' | 'hearts'
  | 'spots' | 'rainbows' | 'uniques' | 'clones';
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
  | 'board';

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
  /** Punchy badge popped above the bouncing source (e.g. "+10¢", "BLAST ×2!", "+32 DMG"). */
  badge: string;
  damageDelta: number;
  coinsDelta: number;
  /** What this step raised, for the climb or for this floor. */
  gains?: LabGain[];
  /** True when boosted by a 2× Critical Hit! */
  isCrit?: boolean;
  /** True when boosted by an overflow >100% 3× Super Crit! */
  isSuperCrit?: boolean;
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
    | 'drum';
}

export interface LabMatchRecord {
  matchNum: number;
  /** Fight elapsed ms when this match was made (drives BattleDamageStory timeline X-axis). */
  elapsedMs?: number;
  /** Snapshot of the 3 matched cards as they appeared on the board at match time. */
  cards: Card[];
  /** Board slot indices of those 3 matched cards. */
  matchedSlots: number[];
  /** Permanent Board-Slot Power on each of the 3 matched slots right when matched. */
  slotPowers: number[];
  /** Active traits on the board when this match was made. */
  activeAttributes: AttributeName[];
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
  timeLeftMs: number;
  timerTotalMs: number;
  board: Card[];
  connections: BoardConnection[];
  /** Live per-slot permanent Board-Slot Power (starts from `run.slotPower`, grows in-fight!). */
  slotPower: number[];
  /** Snapshot of `slotPower` at floor open so we know how much NEW Slot Power was forged this battle. */
  openingSlotPower: number[];
  /** Active traits (`shape`, `color`, `number`, `shading` — shifts dynamically across floors & mid-fight!). */
  activeAttributes: AttributeName[];
  baseAttributes: AttributeName[];
  /** True once this floor's mid-fight Trait Shift has triggered. */
  traitShifted: boolean;
  /** Transient banner caption when a mid-fight Trait Shift fires. */
  traitShiftBanner: string | null;
  simplifiedTrait: AttributeName | null;
  clarityMatchesLeft: number;
  /** Live Overshields in this battle (blocks mistakes + feeds Shield converters!). */
  shields: number;
  /** Live fast-match Speed Streak counter. */
  streak: number;
  /** Board slot indices touched by the previous manual match (feeds Mirror Shard). */
  lastMatchedSlots: number[];
  matches: number;
  mistakes: number;
  hintsUsed: number;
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
  /** Heart heals & full-HP Overheal procs triggered this floor. */
  healsThisFight: number;
  overhealsThisFight: number;
  /** Running carry counters for multi-card & multi-crit converters. */
  blastedCardsCarry: number;
  burnedCardsCarry: number;
  ricochetBounceCarry: number;
  critTriggerCarry: number;
  /** Per-wave once-per-battle flags (Phoenix Feather, Link Mender). */
  phoenixUsedThisFight?: boolean;
  nineLivesUsedThisFight?: boolean;
  linkMenderUsedThisFight?: boolean;
  /** Per-fight state for Bingo Card, Golden Goose, Cryo Capacitor, Bounty Warrant, Polar Opposites, Flawless Crystal & Amplifier Coil. */
  bingoStampedSlots?: number[];
  bingoCount?: number;
  goldenEggSlot?: number | null;
  cryoSlot?: number | null;
  cryoMatchesLeft?: number;
  wantedTrait?: { attr: 'color' | 'shape'; value: string } | null;
  prevMatchColors?: Color[];
  prevMatchShapes?: Shape[];
  flawlessStacks?: number;
  overchargeNextProc?: number;
  /** Co-Op knocked-out cage state (awaiting floor clear / ally rescue). */
  caged?: boolean;
  /** Live per-fight bonuses ramped by weapons/converters/passives. */
  tempEchoBonusPct: number;
  tempFireBonusPct: number;
  tempBlastBonusPct: number;
  tempLaserBonusPct: number;
  tempRicochetBonusPct: number;
  tempCritBonusPct: number;
  /** Unique card sequence counter so replaced cards always get fresh IDs. */
  cardSeq: number;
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
  status: 'playing' | 'won' | 'lost';
}
