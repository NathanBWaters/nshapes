/**
 * Starfall Summit — core data types.
 *
 * Designed as a clean, self-contained roguelike climb module (`src/spire/`) that
 * reuses Adventure Mode's combat engine (`runReducer`, `AdventureRun`), weapons
 * (`getArmoryWeapon`, `WeaponExplainer`), 192 Per-Weapon Timed Evolutions, Fighter
 * Skill Trees, Set-Parrying, Live Multiplier Ignition, Kill-Cam, and adaptive audio.
 */
import type { CharacterName, Weapon } from '@/types';
import type { IconName } from '@/components/Icon';
import type {
  AdventureSave,
  BiomeId,
  ChallengeDef,
  DimensionProfile,
  FinaleBossSlug,
  FoeDef,
  LevelDef,
  LevelHazards,
  ParrySpec,
  RunState,
} from '@/adventure/types';
import type { FightRecording } from '@/adventure/engine/replay';
import type { WeaponBuilds } from '@/adventure/data/weaponStats';
import type { SpireFloorDamageSnapshot, SpireSourceDamageEntry } from '@/adventure/engine/damageStory';
import type { SummitDailyMutatorId } from '@/adventure/dailySeed';
import type { CoopPlayerHighlightStats } from '@/coop/protocol';
import type { WardrobeLoadout } from '@/rig/types';

export interface SpireFloorHighlightRecord {
  floor: number;
  act: number;
  enemyName: string;
  isBoss: boolean;
  isElite: boolean;
  won: boolean;
  damage: number;
  biggestHit: number;
  biggestHitSource: string;
  fastestSetMs?: number;
  maxCombo: number;
  maxCleanStreak: number;
  parries: number;
  perfectParries: number;
  heals: number;
  shields: number;
  rainbows: number;
  evolutionsForged: number;
  overkillDamage: number;
  sets: number;
  mistakes: number;
  elapsedMs: number;
  lowHpClutch: boolean;
}

export interface SpireClimbHighlights {
  floors: SpireFloorHighlightRecord[];
  biggestHit: number;
  biggestHitFloor: number;
  biggestHitEnemy: string;
  biggestHitSource: string;
  fastestSetMs?: number;
  fastestSetFloor?: number;
  maxCombo: number;
  maxCleanStreak: number;
  totalParries: number;
  totalPerfectParries: number;
  totalHeals: number;
  totalShields: number;
  totalRainbows: number;
  totalOverkill: number;
  totalMistakes: number;
  clutchWins: number;
  totalEvolutionsForged: number;
}

export type SpireNodeKind = 'skirmish' | 'elite' | 'shop' | 'campfire' | 'event' | 'treasure' | 'boss';

export type SpireChallengeRewardKind =
  | 'upgrade_weapon'
  | 'heal_heart'
  | 'free_reroll'
  | 'bonus_coins';

export interface SpireBattleChallenge {
  id: string;
  challenge: ChallengeDef;
  text: string;
  inspiredBy?: string;
  rewardKind: SpireChallengeRewardKind;
  rewardLabel: string;
  rewardAmount?: number;
}

export interface SpireChallengeResult extends SpireBattleChallenge {
  completed: boolean;
  detail: string;
}

export interface CoopPlayerDamageSeries {
  playerId: string;
  name: string;
  fighter: CharacterName;
  isLocal: boolean;
  totalDamage: number;
  sets: number;
  color: string;
}

export interface CoopDamageComparison {
  mode: 'fight' | 'climb';
  durationMs: number;
  players: CoopPlayerDamageSeries[];
  points: { tMs: number; label: string; byPlayer: Record<string, number> }[];
}

export interface SpireEncounter {
  id: string;
  name: string;
  kind: 'skirmish' | 'elite' | 'boss';
  biome: BiomeId;
  foes: FoeDef[];
  timer: number;
  boardSize: number;
  shadingSurge: boolean;
  /** Dynamic Enemy Dimensions ladder, locked visual signature, conditional gate & Trait Surge spec */
  dimensions?: DimensionProfile;
  hazards?: LevelHazards;
  coinReward: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  /** Primary parry spec shown up front on the encounter briefing */
  parry: ParrySpec;
  /** When `kind === 'boss'`, canonical Finale Overlord slug (`all-the-brains` | `nebula-tri-hydra` | `chrono-architect-zero`) */
  finaleBossSlug?: FinaleBossSlug;
  /** Concise Overlord archetype label shown on Summit map/briefing telegraphs */
  bossArchetype?: string;
  /** Build-prep strategy hint telegraphed from Floor 1 so players draft specifically for this Summit Boss */
  prepHint?: string;
  /** Dynamic weapon/build-inspired optional challenges presented on Before Fight screen */
  challenges?: SpireBattleChallenge[];
}

export interface SpireNode {
  id: string;
  /** 0-based row within the Act (0 = entrance, 6 = Act Boss) */
  row: number;
  /** 0..3 lane across the map */
  col: number;
  kind: SpireNodeKind;
  /** Node ids reachable on the next row */
  next: string[];
  visited: boolean;
  /** Pre-generated encounter (for skirmish / elite / boss nodes) */
  encounter?: SpireEncounter;
  /** Pre-assigned event id (for event nodes) */
  eventId?: string;
}

export interface SpireActMap {
  act: number;
  title: string;
  subtitle: string;
  biome: BiomeId;
  rows: number;
  cols: number;
  nodes: SpireNode[];
  bossName: string;
  bossIcon: IconName;
  /** Canonical alien slug of this Act's Peak Boss (used for Floor-1 closeup portrait telegraphing) */
  bossSlug?: string;
  /** Overlord title/archetype telegraphed on Floor 1 map & header crests */
  bossTitle?: string;
  bossArchetype?: string;
  /** Floor-1 build-prep strategy hint for the selected Finale Overlord */
  bossPrepHint?: string;
}

export type SpireShopUpgradeKind =
  | 'heavy_hitter'
  | 'tough_hide'
  | 'lucky_purse'
  | 'hourglass'
  | 'sharp_eyes'
  | 'second_wind'
  | 'evolution_lab';

export interface SpireShopWeaponOffer {
  weaponId: string;
  level: number;
  price: number;
  onSale?: boolean;
  sold?: boolean;
  locked?: boolean;
  /** True when rolled at discounted upgrade pricing for a currently held weapon. */
  isUpgradeOffer?: boolean;
}

/** References a canonical Adventure `UPGRADES` entry by id (zero duplicate name/icon/copy). */
export interface SpireShopUpgradeOffer {
  upgradeId: SpireShopUpgradeKind;
  price: number;
  sold?: boolean;
  locked?: boolean;
}

/** Up to 2 shop wares locked by the player to carry into the next Merchant visit. */
export interface SpireLockedShopItems {
  weapons: SpireShopWeaponOffer[];
  upgrades: SpireShopUpgradeOffer[];
}

export interface SpireShopEvoTomeOffer {
  evoId: string;
  weaponId: string;
  price: number;
  sold?: boolean;
}

export interface SpireShopState {
  weapons: SpireShopWeaponOffer[];
  upgrades: SpireShopUpgradeOffer[];
  /** Optional Evolution Tome offered in Shops so climbs reliably bring 2–4 Evolutions online */
  evoTome?: SpireShopEvoTomeOffer | null;
  healCost: number;
  healAmount: number;
  healed: boolean;
  forgeCost: number;
  forged: boolean;
  rerollCost: number;
  rerolls: number;
}

export interface SpireRewardBundle {
  nodeKind: 'skirmish' | 'elite' | 'boss';
  foeName: string;
  coinsEarned: number;
  /** Brotato/Balatro compound coin interest earned on unspent gold (+10%, capped per Act) */
  interestCoins?: number;
  parryBonusCoins: number;
  /** Permanent Board-Slot Power etched across opening board slots from this victory */
  slotPowerGained?: number;
  /** Cross-floor Starfall Resonance scaling rate multiplier gained on Act Boss victory */
  resonanceRateGained?: number;
  dpm: number;
  biggestHit: number;
  parries: number;
  perfectParries: number;
  timeLeftSec?: number;
  timerTotalSec?: number;
  /** 3 weapon choices (pick 1, reroll, or skip for bonus coins) */
  weaponOptions: { weaponId: string; level: number }[];
  weaponClaimed: boolean;
  weaponRerolled: boolean;
  weaponRerolls?: number;
  freeWeaponReroll?: boolean;
  weaponMinLevel?: number;
  /** Elite bonus Weapon Evolution draft (3 evolution IDs, pick 1) */
  evolutionOptions?: string[];
  evolutionClaimed?: boolean;
  /** Number of times the player paid gold to reroll evolution options */
  evolutionRerolls?: number;
  /** Results of dynamic Pre-Fight challenges */
  challengeResults?: SpireChallengeResult[];
  /** Boss victory flag (opens Act transition or Endless choice) */
  isActBoss: boolean;
}

export interface SpireCampfireState {
  healAmount: number;
  resolved: boolean;
  outcomeText?: string;
}

export interface SpireTreasureState {
  coins: number;
  weaponOffer: { weaponId: string; level: number };
  claimed: boolean;
  outcomeText?: string;
}

export interface SpireEventState {
  eventId: string;
  resolved: boolean;
  outcomeTitle?: string;
  outcomeText?: string;
  /** Some bold events trigger a surprise Elite fight! */
  ambushEncounter?: SpireEncounter;
  /** Some events open a mini weapon pick inline */
  pendingWeaponOptions?: { weaponId: string; level: number }[];
  pendingForge?: boolean;
  /** Levels added by `pendingForge` (defaults to 2 for Runic Anvil; 1 for Starlight Cairn) */
  pendingForgeDelta?: number;
}

export type SpirePhase =
  | 'map'
  | 'preview'
  | 'fight'
  | 'reward'
  | 'shop'
  | 'campfire'
  | 'event'
  | 'treasure'
  | 'act_clear'
  | 'victory'
  | 'defeat';

export interface SpireTelemetryChoices {
  offered: string[];
  picked: string[];
  bought: string[];
  rerolls: number;
}

export interface SpireRunStats {
  floorsCleared: number;
  skirmishesWon: number;
  elitesWon: number;
  bossesWon: number;
  totalDamage: number;
  biggestHit: number;
  peakDpm: number;
  totalSets: number;
  parries: number;
  perfectParries: number;
  evolutionsForged: number;
  forgedRecipeIds: string[];
  coinsSpent: number;
  eventsResolved: number;
  /** Cumulative damage dealt by each weapon/passive/skill/Set across the entire climb */
  sourceDamage?: Record<string, SpireSourceDamageEntry>;
  /** Floor-by-floor cumulative damage snapshots for the full-climb over-time graph */
  floorLedger?: SpireFloorDamageSnapshot[];
  /** Remaining timer snapshot from the most recent finished fight */
  lastFightTimeLeftSec?: number;
  lastFightTimerTotalSec?: number;
}

export interface SpireRun {
  version: 1;
  id: string;
  seed: number;
  rngState: number;
  fighter: CharacterName;
  ascension: number;
  act: number;
  endless: boolean;
  /** Global 1-based floor counter across acts */
  floor: number;
  phase: SpirePhase;

  // Persistent survival, economy & shared Adventure UPGRADES tiers
  hearts: number;
  maxHearts: number;
  coins: number;
  startingHints: number;
  startingGraces: number;
  /** Shared Adventure Workshop upgrade tiers (heavy_hitter, hourglass, sharp_eyes, second_wind, lucky_purse, evolution_lab, tough_hide). */
  upgrades: Record<string, number>;
  /** Extra active evolution duration (ms) accumulated from Daily Mutators & Summit events */
  extraEvolutionDurationMs: number;
  /** Bonus evolution condition progress ticks accumulated from Daily Mutators & Summit events */
  extraEvolutionChargeBonus: number;

  // Persistent build (strictly capped at MAX_SUMMIT_WEAPONS = 6!)
  weapons: string[];
  weaponLevels: Record<string, number>;
  /** Uncapped Starforge Mastery stacks forged past Lv 5 (`weaponId -> stacks`; each amplifies that weapon's in-battle scaling rate ×1.25) */
  weaponStarforge?: Record<string, number>;
  /** Equipped per-weapon timed evolution ID (`weaponId -> evoId`) */
  equippedEvolutions?: Record<string, string>;
  /** Unlocked evolution IDs for this climb (`undefined` on legacy saves preserves open access) */
  unlockedEvolutions?: string[];
  /** Cross-floor Starfall Resonance in-battle scaling rate multiplier (compounds ×1.35 per Act Boss, keeping Set 1 crisp & skyrocketing Q4/Q1) */
  summitScalingRateMult?: number;
  /** Cross-floor Boss Resonance multiplier ramped smoothly across Sets 1→6 (compounds ×1.40 per Act Boss) */
  summitResonanceMult?: number;
  /** Permanent Board-Slot Power etched onto opening board slots across the climb (from Elites, Bosses & Events) */
  summitSlotPower?: number;
  /** Unique evolution IDs awakened in combat during this climb (drives compounding Evolution Mastery scaling rate ×1.12^N) */
  awakenedEvoIds?: string[];

  // Map & current node
  map: SpireActMap;
  currentNodeId: string | null;
  /** Node id before stepping into a pre-fight preview (allows backing out to map before combat begins) */
  prevNodeId?: string | null;
  activeEncounter: SpireEncounter | null;
  seenEvents: string[];
  /** Canonical enemy names already encountered in this climb (prevents repeat foes across Acts) */
  seenEnemies: string[];
  /** Challenge kinds rolled in the immediately preceding battle (never rolled back-to-back) */
  lastChallengeKinds?: string[];
  /** Node-locked bonus challenges keyed by nodeId so re-entering / reconnecting cannot reroll them */
  lockedNodeChallenges?: Record<string, SpireBattleChallenge[]>;
  /** Number of paid mid-fight retreats (mixed into fight seed so retreating never replays the same board) */
  retreats?: number;
  /** Up to 2 locked shop items carried forward into the next Merchant visit */
  lockedShop?: SpireLockedShopItems;
  /** Weapon offers, picks, buys, and rerolls accumulated since the previous fight for `fight_ended` telemetry */
  pendingChoices?: SpireTelemetryChoices;

  // Active sub-screen states
  reward: SpireRewardBundle | null;
  shop: SpireShopState | null;
  campfire: SpireCampfireState | null;
  event: SpireEventState | null;
  treasure: SpireTreasureState | null;

  // Summary / replay context
  stats: SpireRunStats;
  /** Optional cross-floor highlight metrics accumulated for the Summit Highlight Reel & MVP Recap */
  climbHighlights?: SpireClimbHighlights;
  /** Name of the foe that ended the run (on defeat) */
  defeatedBy?: string;
  /** True once the player has entered at least one fight with a specific Counter-Parry */
  seenSpecificCounter?: boolean;
  /** True for Daily Starfall Summit Climbs seeded deterministically from UTC date */
  isDaily?: boolean;
  /** UTC `YYYY-MM-DD` date key when `isDaily` is true */
  dailyDate?: string;
  /** Rotating daily mutator active for a Daily Summit Climb */
  dailyMutatorId?: SummitDailyMutatorId;
  /** Party size for this climb (undefined or 1 = solo, 2–8 = 2–8P Co-Op with linear 2×–8× foe HP) */
  coopPartySize?: SpireCoopPartySize;
  /** 4-character co-op room code when climbing in 2–8P Co-Op Party mode */
  coopRoomCode?: string;
}

export type SpireCoopPartySize = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type SpireCoopConnectionState =
  | 'idle'
  | 'creating'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface SpireCoopPlayerView {
  playerId: string;
  role: 'host' | 'guest';
  name: string;
  fighter: CharacterName;
  ready: boolean;
  connected: boolean;
  hearts: number;
  maxHearts: number;
  caged?: boolean;
  /** Equipped cosmetic wardrobe synced from this teammate */
  wardrobe?: WardrobeLoadout;
  /** Cumulative climb/fight highlight stats synced from this teammate */
  highlights?: CoopPlayerHighlightStats;
}

export interface SpireCoopAllyVoteView {
  playerId: string;
  name: string;
  fighter: CharacterName;
  voteNodeId: string | null;
  connected: boolean;
}

export interface SpireCoopMapVotes {
  localPlayerId: string;
  localFighter: CharacterName;
  localVoteNodeId: string | null;
  allyFighter: CharacterName | null;
  allyName: string;
  allyVoteNodeId: string | null;
  allyConnected: boolean;
  votesDiffer: boolean;
  allyVotes?: readonly SpireCoopAllyVoteView[];
  votedCount?: number;
  totalPlayers?: number;
}

export interface SpireCoopShopConfig {
  allyName: string;
  allyFighter: CharacterName;
  allyHearts: number;
  allyMaxHearts: number;
  allyConnected: boolean;
  allies?: readonly SpireCoopPlayerView[];
  readyCount?: number;
  totalPlayers?: number;
  allAlliesReady?: boolean;
  giftHealCost: number;
  giftHealAmount: number;
  giftedHeal: boolean;
  localReady: boolean;
  allyReady: boolean;
  onGiftHealToAlly: (targetPlayerId?: string) => void;
  onGiftWeaponToAlly: (offerIndex: number, targetPlayerId?: string) => void;
}

export interface SpireCoopCampfireConfig {
  allyName: string;
  allyFighter: CharacterName;
  allyHearts: number;
  allyMaxHearts: number;
  allyConnected: boolean;
  allies?: readonly SpireCoopPlayerView[];
  readyCount?: number;
  totalPlayers?: number;
  allAlliesReady?: boolean;
  allyHealAmount: number;
  localReady: boolean;
  allyReady: boolean;
  onHealAlly: (targetPlayerId?: string) => void;
  onDuoForge: (weaponId: string, targetPlayerId?: string) => void;
}

export interface SpireCoopBarrierAllyView {
  playerId: string;
  name: string;
  fighter: CharacterName;
  ready: boolean;
  connected: boolean;
}

export interface SpireCoopReadyBarrier {
  allyName: string;
  allyFighter?: CharacterName;
  localReady: boolean;
  allyReady: boolean;
  allyConnected: boolean;
  readyLabel?: string;
  allies?: readonly SpireCoopBarrierAllyView[];
  readyCount?: number;
  totalPlayers?: number;
  allAlliesReady?: boolean;
}

export interface SpireMeta {
  version: 1;
  totalRuns: number;
  victories: number;
  highestAscensionUnlocked: number;
  highestAscensionCleared: number;
  bestFloor: number;
  bestEndlessFloor: number;
  bestBiggestHit: number;
  bestDpm: number;
  fighterWins: Partial<Record<CharacterName, number>>;
  /** Highest Summit Rating achieved across all climbs */
  bestSummitRating?: number;
  /** Consecutive UTC days with a Daily Summit Victory */
  dailyStreak?: number;
  bestDailyStreak?: number;
  lastDailyDate?: string | null;
  completedDailyDates?: string[];
  dailyBestRatings?: Record<string, number>;
}

export interface SpireLastFightSnapshot {
  run: RunState;
  weapons: Weapon[];
  builds: WeaponBuilds;
  /** Stable fight ID matching PostHog `fight_ended.fight_id` for 1-tap Copy Game ID. */
  fightId?: string;
  recording?: FightRecording | null;
  level?: LevelDef;
  saveSnapshot?: AdventureSave;
}
