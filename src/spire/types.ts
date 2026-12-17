/** Starfall Summit — core data types. */
import type { CharacterName, Weapon } from '@/types';
import type { IconName } from '@/components/Icon';
import type {
  AdventureSave, AppliedWeaponSwap, BiomeId, ChallengeDef, DimensionProfile, FinaleBossSlug, FoeDef,
  LevelDef, LevelHazards, ParrySpec, RunState, SynergyAttrId,
} from '@/adventure/types';
import type { FightRecording } from '@/adventure/engine/replay';
import type { WeaponBuilds } from '@/adventure/data/weaponStats';
import type { SpireFloorDamageSnapshot, SpireSourceDamageEntry } from '@/adventure/engine/damageStory';
import type { SummitDailyMutatorId } from '@/adventure/dailySeed';
import type { CoopPlayerHighlightStats } from '@/coop/protocol';
import type { WardrobeLoadout } from '@/rig/types';

export interface SpireFloorHighlightRecord {
  floor: number; act: number; enemyName: string; isBoss: boolean; isElite: boolean; won: boolean;
  damage: number; biggestHit: number; biggestHitSource: string; fastestSetMs?: number;
  maxCombo: number; maxCleanStreak: number; parries: number; perfectParries: number;
  heals: number; shields: number; rainbows: number; evolutionsForged: number;
  overkillDamage: number; sets: number; mistakes: number; elapsedMs: number; lowHpClutch: boolean;
}
export interface SpireClimbHighlights {
  floors: SpireFloorHighlightRecord[]; biggestHit: number; biggestHitFloor: number;
  biggestHitEnemy: string; biggestHitSource: string; fastestSetMs?: number; fastestSetFloor?: number;
  maxCombo: number; maxCleanStreak: number; totalParries: number; totalPerfectParries: number;
  totalHeals: number; totalShields: number; totalRainbows: number; totalOverkill: number;
  totalMistakes: number; clutchWins: number; totalEvolutionsForged: number;
}
export type SpireNodeKind = 'skirmish' | 'elite' | 'shop' | 'campfire' | 'event' | 'treasure' | 'boss';
export type SpireChallengeRewardKind =
  | 'upgrade_weapon'
  | 'heal_heart'
  | 'free_reroll'
  | 'bonus_coins'
  | 'swap_forge';

export type SpireSwapOfferBucket =
  | 'synergy_bridge'
  | 'wild_pivot'
  | 'rhythm'
  | 'cross_weapon';

export interface SpireSwapOffer {
  id: string;
  bucket: SpireSwapOfferBucket;
  weaponId: string;
  swap: AppliedWeaponSwap;
  partnerWeaponId?: string;
  partnerSwap?: AppliedWeaponSwap;
  synergyOverlap?: SynergyAttrId[];
}

export interface SpireBattleChallenge {
  id: string; challenge: ChallengeDef; text: string; inspiredBy?: string;
  rewardKind: SpireChallengeRewardKind; rewardLabel: string; rewardAmount?: number;
}
export interface SpireChallengeResult extends SpireBattleChallenge { completed: boolean; detail: string }

export interface CoopPlayerDamageSeries {
  playerId: string; name: string; fighter: CharacterName; isLocal: boolean;
  totalDamage: number; sets: number; color: string;
}
export interface CoopDamageComparison {
  mode: 'fight' | 'climb'; durationMs: number; players: CoopPlayerDamageSeries[];
  points: { tMs: number; label: string; byPlayer: Record<string, number> }[];
}
export interface SpireEncounter {
  id: string; name: string; kind: 'skirmish' | 'elite' | 'boss'; biome: BiomeId; foes: FoeDef[];
  timer: number; boardSize: number; shadingSurge: boolean; dimensions?: DimensionProfile;
  hazards?: LevelHazards; coinReward: number; difficulty: 1 | 2 | 3 | 4 | 5; parry: ParrySpec;
  finaleBossSlug?: FinaleBossSlug; bossArchetype?: string; prepHint?: string;
  challenges?: SpireBattleChallenge[];
}
export interface SpireNode {
  id: string; row: number; col: number; kind: SpireNodeKind; next: string[]; visited: boolean;
  encounter?: SpireEncounter; eventId?: string;
}
export interface SpireActMap {
  act: number; title: string; subtitle: string; biome: BiomeId; rows: number; cols: number;
  nodes: SpireNode[]; bossName: string; bossIcon: IconName; bossSlug?: string;
  bossTitle?: string; bossArchetype?: string; bossPrepHint?: string;
}
export type SpireShopUpgradeKind =
  | 'heavy_hitter' | 'tough_hide' | 'lucky_purse' | 'hourglass' | 'sharp_eyes' | 'evolution_lab';

export interface SpireShopWeaponOffer {
  weaponId: string; level: number; price: number; onSale?: boolean; sold?: boolean;
  locked?: boolean; isUpgradeOffer?: boolean;
}
export interface SpireShopUpgradeOffer {
  upgradeId: SpireShopUpgradeKind; price: number; sold?: boolean; locked?: boolean;
}
export interface SpireLockedShopItems { weapons: SpireShopWeaponOffer[]; upgrades: SpireShopUpgradeOffer[] }

export interface SpireShopState {
  weapons: SpireShopWeaponOffer[]; upgrades: SpireShopUpgradeOffer[];
  healCost: number; healAmount: number; healed: boolean; forgeCost: number; forged: boolean;
  rerollCost: number; rerolls: number;
}
export interface SpireRewardBundle {
  nodeKind: 'skirmish' | 'elite' | 'boss'; foeName: string; coinsEarned: number;
  interestCoins?: number; parryBonusCoins: number; slotPowerGained?: number; resonanceRateGained?: number;
  dpm: number; biggestHit: number; parries: number; perfectParries: number;
  timeLeftSec?: number; timerTotalSec?: number;
  weaponOptions: { weaponId: string; level: number }[]; weaponClaimed: boolean;
  weaponRerolled: boolean; weaponRerolls?: number; freeWeaponReroll?: boolean; weaponMinLevel?: number;
  evolutionOptions?: string[]; evolutionClaimed?: boolean; evolutionRerolls?: number;
  /** Challenge-unlocked Swap Forge Pick-1-of-3 offers */
  swapOffers?: SpireSwapOffer[];
  swapClaimed?: boolean;
  swapRerolls?: number;
  /** Completing 2/2 challenges on an Elite or Endless Boss grants 1 free Swap Forge reroll */
  freeSwapReroll?: boolean;
  /** True while this battle earned a Swap Forge that has not yet been claimed or skipped */
  swapForgeUnlocked?: boolean;
  challengeResults?: SpireChallengeResult[]; isActBoss: boolean;
}
export interface SpireCampfireState { healAmount: number; resolved: boolean; outcomeText?: string }
export interface SpireTreasureState {
  coins: number; weaponOffer: { weaponId: string; level: number }; claimed: boolean; outcomeText?: string;
}
export interface SpireEventState {
  eventId: string; resolved: boolean; outcomeTitle?: string; outcomeText?: string;
  ambushEncounter?: SpireEncounter; pendingWeaponOptions?: { weaponId: string; level: number }[];
  pendingForge?: boolean; pendingForgeDelta?: number;
}
export type SpirePhase =
  | 'map' | 'preview' | 'fight' | 'reward' | 'shop' | 'campfire' | 'event' | 'treasure'
  | 'act_clear' | 'victory' | 'defeat';

export interface SpireTelemetryChoices { offered: string[]; picked: string[]; bought: string[]; rerolls: number }
export interface SpireRunStats {
  floorsCleared: number; skirmishesWon: number; elitesWon: number; bossesWon: number;
  totalDamage: number; biggestHit: number; peakDpm: number; totalSets: number;
  parries: number; perfectParries: number; evolutionsForged: number; forgedRecipeIds: string[];
  coinsSpent: number; eventsResolved: number;
  sourceDamage?: Record<string, SpireSourceDamageEntry>; floorLedger?: SpireFloorDamageSnapshot[];
  lastFightTimeLeftSec?: number; lastFightTimerTotalSec?: number;
}
export interface SpireRun {
  version: 1; id: string; seed: number; rngState: number; fighter: CharacterName; ascension: number;
  act: number; endless: boolean; floor: number; phase: SpirePhase;
  hearts: number; maxHearts: number; coins: number; startingHints: number;
  upgrades: Record<string, number>; extraEvolutionDurationMs: number; extraEvolutionChargeBonus: number;
  weapons: string[]; weaponLevels: Record<string, number>; weaponStarforge?: Record<string, number>;
  equippedEvolutions?: Record<string, string>; unlockedEvolutions?: string[];
  /** Active Weapon Swaps forged during this climb (`weaponId -> AppliedWeaponSwap`) */
  weaponSwaps?: Record<string, AppliedWeaponSwap>;
  /** Saved Adventure Trophy Blueprint ID once claimed on Summit Victory (persisted across reload) */
  savedBlueprintId?: string | null;
  summitScalingRateMult?: number; summitResonanceMult?: number; summitSlotPower?: number;
  awakenedEvoIds?: string[]; map: SpireActMap; currentNodeId: string | null; prevNodeId?: string | null;
  activeEncounter: SpireEncounter | null; seenEvents: string[]; seenEnemies: string[];
  lastChallengeKinds?: string[]; lockedNodeChallenges?: Record<string, SpireBattleChallenge[]>;
  retreats?: number; lockedShop?: SpireLockedShopItems; pendingChoices?: SpireTelemetryChoices;
  reward: SpireRewardBundle | null; shop: SpireShopState | null; campfire: SpireCampfireState | null;
  event: SpireEventState | null; treasure: SpireTreasureState | null; stats: SpireRunStats;
  climbHighlights?: SpireClimbHighlights; defeatedBy?: string; seenSpecificCounter?: boolean;
  isDaily?: boolean; dailyDate?: string; dailyMutatorId?: SummitDailyMutatorId;
  coopPartySize?: SpireCoopPartySize; coopRoomCode?: string;
}
export type SpireCoopPartySize = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type SpireCoopConnectionState = 'idle' | 'creating' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface SpireCoopPlayerView {
  playerId: string; role: 'host' | 'guest'; name: string; fighter: CharacterName;
  ready: boolean; connected: boolean; hearts: number; maxHearts: number; caged?: boolean;
  wardrobe?: WardrobeLoadout; highlights?: CoopPlayerHighlightStats;
}
export interface SpireCoopAllyVoteView {
  playerId: string; name: string; fighter: CharacterName; voteNodeId: string | null; connected: boolean;
}
export interface SpireCoopMapVotes {
  localPlayerId: string; localFighter: CharacterName; localVoteNodeId: string | null;
  allyFighter: CharacterName | null; allyName: string; allyVoteNodeId: string | null;
  allyConnected: boolean; votesDiffer: boolean; allyVotes?: readonly SpireCoopAllyVoteView[];
  votedCount?: number; totalPlayers?: number;
}
interface SpireCoopAllyActionBase {
  allyName: string; allyFighter: CharacterName; allyHearts: number; allyMaxHearts: number;
  allyConnected: boolean; allies?: readonly SpireCoopPlayerView[]; readyCount?: number;
  totalPlayers?: number; allAlliesReady?: boolean; localReady: boolean; allyReady: boolean;
}
export interface SpireCoopShopConfig extends SpireCoopAllyActionBase {
  giftHealCost: number; giftHealAmount: number; giftedHeal: boolean;
  onGiftHealToAlly: (targetPlayerId?: string) => boolean | void;
  onGiftWeaponToAlly: (offerIndex: number, targetPlayerId?: string) => boolean | void;
}
export interface SpireCoopCampfireConfig extends SpireCoopAllyActionBase {
  allyHealAmount: number;
  onHealAlly: (targetPlayerId?: string) => boolean | void;
  onDuoForge: (weaponId: string, targetPlayerId?: string) => boolean | void;
}
export interface SpireCoopBarrierAllyView {
  playerId: string; name: string; fighter: CharacterName; ready: boolean; connected: boolean;
}
export interface SpireCoopReadyBarrier {
  allyName: string; allyFighter?: CharacterName; localReady: boolean; allyReady: boolean;
  allyConnected: boolean; readyLabel?: string; allies?: readonly SpireCoopBarrierAllyView[];
  readyCount?: number; totalPlayers?: number; allAlliesReady?: boolean;
}
export interface SpireMeta {
  version: 1; totalRuns: number; victories: number; highestAscensionUnlocked: number;
  highestAscensionCleared: number; bestFloor: number; bestEndlessFloor: number;
  bestBiggestHit: number; bestDpm: number; fighterWins: Partial<Record<CharacterName, number>>;
  bestSummitRating?: number; dailyStreak?: number; bestDailyStreak?: number;
  lastDailyDate?: string | null; completedDailyDates?: string[]; dailyBestRatings?: Record<string, number>;
}
export interface SpireLastFightSnapshot {
  run: RunState; weapons: Weapon[]; builds: WeaponBuilds; fightId?: string;
  recording?: FightRecording | null; level?: LevelDef; saveSnapshot?: AdventureSave;
}
