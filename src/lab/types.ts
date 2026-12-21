/**
 * Contraption Lab (Isolated Brotato × Balatro Prototype v3) — Core Types.
 *
 * Strictly self-contained under `src/lab/` so it never alters Adventure Mode
 * or Starfall Summit combat rules, balance telemetry, or save files.
 */
import type { AttributeName, BoardConnection, Card, CharacterName, Color } from '@/types';
import type { IconName } from '@/components/Icon';
import type { AmbienceBiome } from '@/audio';

/** 16 First-Class Live Run Attributes (progressively revealed only when active in your build!). */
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
  | 'streak';

export interface LabAttrMeta {
  id: LabAttrId;
  label: string;
  short: string;
  icon: IconName;
  color: string;
  bg: string;
}

export interface LabFighterPassiveDef {
  fighter: CharacterName;
  id: string;
  title: string;
  badge: string;
  icon: IconName;
  accent: string;
  /** Attributes naturally amplified or unlocked by this hero's innate Lab passive. */
  synergies: readonly LabAttrId[];
  /** True when the fighter brings a Brotato +/- risk/reward dare. */
  isTradeoff?: boolean;
  /** Crisp 1-sentence Mom-readable Contraption Lab passive. */
  summary: string;
}

export interface LabWeaponDef {
  id: string;
  name: string;
  icon: IconName;
  accent: string;
  price: number;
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
  price: number;
  /** Attribute(s) that feed this converter (`from -> to`). */
  from: readonly LabAttrId[];
  /** Attribute(s) / outcomes produced by this converter. */
  to: readonly LabAttrId[];
  /** Optional Brotato +/- tradeoff badge. */
  isTradeoff?: boolean;
  /** Crisp 1-sentence plain-English rule (<= 115 chars). */
  summary: string;
  /** Short badge printed on the Relic card (e.g. "Links → Coins"). */
  bridgeLabel: string;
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
  | 'fresh';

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
  startingLinks: number;
  startingShields: number;
  boardSizeDelta: number;
  /** Permanent run-long trait-hunt snowballs! */
  boltCharge: number;
  rainbowCount: number;
  uniqueCount: number;
  /** Cumulative run counters that fuel cross-floor converters. */
  totalCoinsEarned: number;
  totalCardsBurned: number;
  totalBlastsTriggered: number;
}

/** Full cross-floor RunCarryoverState (the Brotato / Balatro persistence contract). */
export interface LabRunState {
  runId: string;
  seed: number;
  rngState: number;
  presetId: LabPresetId;
  fighter: CharacterName;
  floor: number;
  phase: 'setup' | 'fight' | 'shop' | 'victory' | 'defeat';
  hearts: number;
  maxHearts: number;
  coins: number;
  hints: number;
  weapons: string[];
  /** Permanently evolved weapon IDs (active from Turn 1 of every remaining floor!). */
  evolvedWeapons: string[];
  /** Equipped Brotato Converter Relics (stackable, unlimited!). */
  relics: string[];
  /** Persistent permanent Board-Slot Power sockets indexed by board slot (0..17). */
  slotPower: number[];
  /** Persistent cross-floor attributes. */
  attrs: LabRunAttributes;
  /** Pending free Evolution Forge earned from beating an Elite floor. */
  freeEvoTokens: number;
  /** Active shop offers when `phase === 'shop'`. */
  shop: LabShopState | null;
  /** Last floor victory summary shown at the top of the Shop screen. */
  lastVictory: LabFloorSummary | null;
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
    shopBuys: number;
    shopRerolls: number;
  };
}

export type LabShopOfferKind = 'weapon' | 'relic';

export interface LabShopOffer {
  id: string;
  kind: LabShopOfferKind;
  itemId: string;
  price: number;
  sold: boolean;
  /** Live synergy callout when this item connects directly to the player's current contraption! */
  synergyCallout?: string;
}

export interface LabShopState {
  offers: LabShopOffer[];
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
  hardenedSlotPower: number;
  gainedStartingLinks: number;
  earnedFreeEvo: boolean;
  matches: number;
  biggestChainDamage: number;
  longestChainSteps: number;
}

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
    | 'drum';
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
  /** Active traits (`shape`, `color`, `number`, plus `shading` when Prism Veil is equipped!). */
  activeAttributes: AttributeName[];
  baseAttributes: AttributeName[];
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
  /** Running carry counters for multi-card converters. */
  blastedCardsCarry: number;
  burnedCardsCarry: number;
  ricochetBounceCarry: number;
  /** Live per-fight bonuses ramped by weapons/converters/passives. */
  tempEchoBonusPct: number;
  tempFireBonusPct: number;
  tempBlastBonusPct: number;
  tempLaserBonusPct: number;
  tempRicochetBonusPct: number;
  /** Unique card sequence counter so replaced cards always get fresh IDs. */
  cardSeq: number;
  /** Last resolved chain steps for the Chain Theater. */
  lastChain: ChainStep[];
  lastChainId: number;
  lastChainTotalDamage: number;
  lastChainTotalCoins: number;
  lastMatchColor?: Color;
  status: 'playing' | 'won' | 'lost';
}
