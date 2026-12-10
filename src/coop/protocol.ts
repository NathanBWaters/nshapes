/**
 * Starfall Summit 2–8P Co-Op — Shared Wire Protocol & Runtime Validators.
 *
 * Single source of truth imported by BOTH:
 *   - Expo / React Native / Web client (`src/coop/client.ts`, `src/spire/**`)
 *   - Cloudflare Workers + SQLite Durable Object (`workers/coop-room/src/**`)
 *
 * Keep this file 100% pure TypeScript with ZERO React Native, Expo, Node, or
 * Cloudflare runtime imports so both targets share identical types & validation.
 */

import {
  SYNERGY_ATTR_IDS,
  createEmptySynergyCounters,
  isSynergyAttrId,
  type SynergyAttrId,
  type SynergyCounters,
} from '../adventure/data/synergyIds';
import {
  CANONICAL_FIGHTER_LIST,
  CANONICAL_FIGHTER_SET,
  normalizeCanonicalFighterName,
  type CanonicalFighterName,
} from '../utils/fighterRoster';

// Constants & Room Codes

/** Unambiguous 32-character uppercase alphabet (excludes I, O, 0, 1). */
export const COOP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const COOP_CODE_LENGTH = 4;

/** Maximum players in a Starfall Summit Co-Op room (2–8P party). */
export const COOP_MAX_PLAYERS = 8;

/** Canonical 8-color high-contrast party palette shared across charts, recaps, and studios. */
export const COOP_PLAYER_PALETTE = [
  '#F5B800',
  '#16AA98',
  '#EC4899',
  '#8B5CF6',
  '#F97316',
  '#38BDF8',
  '#84CC16',
  '#EF4444',
] as const;

/** Number of ally Sets required to break a caged partner out of the Golden Cage. */
export const COOP_CAGE_RESCUE_SETS = 3;

/** Hearts restored when a KO'd climber survives via teammate victory (Brotato survive-to-revive). */
export const COOP_REVIVE_HEARTS = 1;

/** Sanity clamp for any single reported Set damage hit (supports 4D/5D ×1,000–×10,000 & Act 3/Endless scaling). */
export const COOP_MAX_SINGLE_HIT_DAMAGE = 1_000_000_000_000;

/** Sanity clamp for authoritative shared Co-Op Boss Max HP (supports 2P–8P Act 3 & deep Endless scaling up to Act 20 × Asc 20 × 8P). */
export const COOP_MAX_BOSS_HP = 1_000_000_000_000_000;

/** Shared upper bound for fight clock seconds/ms across protocol validation and DO timer updates. */
export const COOP_MAX_FIGHT_TIMER_SEC = 900;
export const COOP_MAX_FIGHT_TIMER_MS = COOP_MAX_FIGHT_TIMER_SEC * 1000;

/** Reconnect grace period (ms) before a disconnected slot can be reclaimed. */
export const COOP_RECONNECT_GRACE_MS = 60_000;

/** Inactivity timeout (ms) before the Durable Object alarm cleans up room state. */
export const COOP_ROOM_IDLE_TTL_MS = 30 * 60 * 1000;

/** Default heart/parry timing constants used when not specified by the caller. */
export const COOP_DEFAULT_MAX_HEARTS = 5;
export const COOP_DEFAULT_PARRY_STAGGER_MS = 4500;
export const COOP_PERFECT_PARRY_STAGGER_MS = 6500;

// Domain Unions (single source of truth shared with NShapes core types)

export const COOP_ROOM_MODES = ['summit', 'adventure'] as const;

export type CoopRoomMode = (typeof COOP_ROOM_MODES)[number];

export const COOP_FIGHTER_NAMES = CANONICAL_FIGHTER_LIST;

export type CoopFighterName = CanonicalFighterName;

export const COOP_THEME_PACK_IDS = [
  'pyro_blasts',
  'webs_echoes',
  'board_gambles',
  'tempo_clarity',
  'tricks_bounty',
  'grace_bastion',
] as const;

export type CoopThemePackId = (typeof COOP_THEME_PACK_IDS)[number];

/** Shared 30-node Synergy Graph registry (single source of truth with Solo combat). */
export const COOP_SYNERGY_ATTR_IDS = SYNERGY_ATTR_IDS;

export type CoopSynergyAttrId = SynergyAttrId;

export type CoopSynergyCounters = SynergyCounters;

export const COOP_PHASES = [
  'lobby',
  'map',
  'preview',
  'fight',
  'reward',
  'shop',
  'campfire',
  'event',
  'treasure',
  'act_clear',
  'victory',
  'defeat',
] as const;

export type CoopPhase = (typeof COOP_PHASES)[number];

export const COOP_NODE_KINDS = [
  'skirmish',
  'elite',
  'shop',
  'campfire',
  'event',
  'treasure',
  'boss',
] as const;

export type CoopNodeKind = (typeof COOP_NODE_KINDS)[number];

export type CoopRole = 'host' | 'guest';

export const COOP_PARRY_PHASES = ['calm', 'windup', 'staggered'] as const;
export type CoopParryPhase = (typeof COOP_PARRY_PHASES)[number];

export const COOP_GIFT_KINDS = ['wild_card', 'heal', 'cleanse', 'shop_gift'] as const;
export type CoopGiftKind = (typeof COOP_GIFT_KINDS)[number];

export const COOP_EMOTE_KINDS = ['cheer', 'nice', 'parry', 'help', 'gift', 'ready'] as const;
export type CoopEmoteKind = (typeof COOP_EMOTE_KINDS)[number];

export type CoopErrorCode =
  | 'INVALID_MESSAGE'
  | 'ROOM_FULL'
  | 'NOT_HOST'
  | 'NOT_READY'
  | 'INVALID_PHASE'
  | 'ROOM_NOT_FOUND'
  | 'GRACE_EXPIRED'
  | 'INTERNAL_ERROR';

// Authoritative Room & Fight Snapshots

export interface CoopShopGiftPayload {
  giftType: 'heal' | 'weapon' | 'forge';
  weaponId?: string;
  weaponLevel?: number;
  healAmount?: number;
  label?: string;
}

export const COOP_COSMETIC_SLOTS = ['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop'] as const;
export type CoopCosmeticSlot = (typeof COOP_COSMETIC_SLOTS)[number];

export const COOP_EYE_STYLE_IDS = [
  'happy_arcs',
  'chill_lines',
  'diamond_gleam',
  'googly_wide',
  'star_eyes',
  'spiral_swirl',
  'plus_cross',
  'sleepy_lids',
  'target_rings',
  'cozy_dots',
] as const;

export type CoopWardrobeEyeStyle = 'default' | (typeof COOP_EYE_STYLE_IDS)[number];

/** Wire-safe cosmetic loadout structurally identical to `WardrobeLoadout` in `src/rig/types.ts`. */
export interface CoopWardrobeLoadout {
  hat?: string | null;
  eyewear?: string | null;
  neck?: string | null;
  outfit?: string | null;
  cape?: string | null;
  prop?: string | null;
  eyeStyle?: CoopWardrobeEyeStyle | null;
  swatches?: Partial<Record<CoopCosmeticSlot, string>>;
  favoriteEmoteId?: string | null;
}

/** Compact cumulative/per-fight combat highlights synced across Co-Op teammates for Recap & MVP awards. */
export interface CoopPlayerHighlightStats {
  biggestHit: number;
  biggestHitSource?: string;
  fastestSetMs?: number;
  maxCombo: number;
  maxCleanStreak: number;
  parries: number;
  perfectParries: number;
  heals: number;
  shields: number;
  rainbows: number;
  overkillDamage: number;
  mistakes: number;
  clutchWins: number;
  evolutionsForged: number;
  topWeaponName?: string;
  elapsedMs?: number;
}

export interface CoopPlayerBuildState {
  fighter: CoopFighterName;
  act?: number;
  floor?: number;
  hearts: number;
  maxHearts: number;
  coins: number;
  startingHints?: number;
  startingGraces?: number;
  weapons: string[];
  weaponLevels: Record<string, number>;
  weaponStarforge?: Record<string, number>;
  equippedEvolutions?: Record<string, string>;
  unlockedEvolutions?: string[];
  skillNodes?: string[];
  upgrades?: Record<string, number>;
  scalingPassive?: string;
  extraEvolutionDurationMs?: number;
  extraEvolutionChargeBonus?: number;
  summitScalingRateMult?: number;
  summitResonanceMult?: number;
  summitSlotPower?: number;
  awakenedEvoIds?: string[];
  seenEvents?: string[];
  seenEnemies?: string[];
  lastChallengeKinds?: string[];
  lockedNodeChallenges?: Record<string, unknown>;
  stats?: Record<string, unknown>;
  phaseState?: Record<string, unknown> | null;
  /** Optional equipped cosmetic wardrobe synced so teammates render real outfits. */
  wardrobe?: CoopWardrobeLoadout;
  /** Optional cumulative highlight stats synced for Co-Op Summit Recap & MVP titles. */
  highlights?: CoopPlayerHighlightStats;
}

export interface CoopDamageSourceSummary {
  id: string;
  name: string;
  kind: 'weapon' | 'passive' | 'skill' | 'evolution' | 'set' | 'bonus';
  weaponId?: string;
  icon: string;
  color: string;
  totalDamage: number;
  share: number;
  hits: number;
  biggestHit: number;
  cumulative: number[];
}

export interface CoopDamageStoryPoint {
  tMs: number;
  label: string;
  totalCumulative: number;
  stepDamage: number;
  peakSourceId: string | null;
  callout?: string;
}

export interface CoopCrescendoBeat {
  progress: number;
  pointIndex: number;
  sourceId: string;
  weaponId?: string;
  color: string;
  damage: number;
  label: string;
}

export interface CoopPlayerDamageBreakdown {
  totalDamage: number;
  durationMs: number;
  xAxisMode: 'time' | 'floors';
  headline: string;
  sources: CoopDamageSourceSummary[];
  points: CoopDamageStoryPoint[];
  crescendoBeats: CoopCrescendoBeat[];
  weaponLevels?: Record<string, number>;
  equippedEvolutions?: Record<string, string>;
  unlockedEvolutions?: string[];
  /** Optional cumulative/fight highlight stats for Summit Highlight Reel & MVP awards. */
  highlights?: CoopPlayerHighlightStats;
  /** Optional equipped wardrobe loadout synced alongside fight breakdown. */
  wardrobe?: CoopWardrobeLoadout;
}

export interface CoopPlayerInfo {
  playerId: string;
  role: CoopRole;
  name: string;
  fighter: CoopFighterName;
  ready: boolean;
  connected: boolean;
  lastSeenAt: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  caged: boolean;
  rescueProgress: number;
  rescueNeeded: number;
  votedNodeId: string | null;
  phaseReady: boolean;
  /** True when a player dropped in mid-fight (Adventure Co-Op) and waits for the next fight. */
  spectatingFight?: boolean;
  /** Authoritative persisted Summit build & character state for seamless rejoin recovery. */
  build?: CoopPlayerBuildState | null;
  /** Optional equipped cosmetic wardrobe synced for live Co-Op avatars & Group Photo Studio. */
  wardrobe?: CoopWardrobeLoadout;
  /** Optional cumulative highlight stats synced for Co-Op Summit Recap & MVP titles. */
  highlights?: CoopPlayerHighlightStats;
}

export interface CoopDamageTimelinePoint {
  /** Elapsed fight milliseconds since `fight.startedAt`. */
  tMs: number;
  /** Cumulative boss damage per playerId at this timestamp. */
  byPlayer: Record<string, number>;
}

export interface CoopFightSnapshot {
  fightId: string;
  nodeId: string;
  foeName: string;
  bossHp: number;
  bossMaxHp: number;
  waveIndex: number;
  totalWaves: number;
  /** Optional per-wave authoritative max HP (linearly scaled by active party size for multi-wave fights). */
  waveMaxHps?: number[];
  /** Optional per-wave foe display names (aligned with `waveIndex`). */
  waveFoeNames?: string[];
  /** Optional move cap for untimed World 1 move-limited Adventure levels. */
  moveLimit?: number;
  /** Tracks which participating players have exhausted all moves in a move-limited fight. */
  movesExhaustedByPlayer?: Record<string, boolean>;
  /** Adventure Mode level ID (e.g. `'1-4'`, `'2-10'`) when fighting in Adventure Co-Op. */
  levelId?: string;
  /** Participating player IDs locked at fight start (excludes mid-fight drop-in spectators). */
  activeFighterIds?: string[];
  startedAt: number;
  endedAt?: number;
  timerSec: number;
  /** Authoritative remaining shared battle time (ms) at `serverNow` / `timerUpdatedAt`. */
  timerRemainingMs?: number;
  /** Server timestamp (ms) when `timerRemainingMs` was last updated. */
  timerUpdatedAt?: number;
  /** Server clock (ms) when this snapshot was serialized (avoids client/server clock skew). */
  serverNow?: number;
  parryPhase: CoopParryPhase;
  parryMsLeft: number;
  parryDurationMs: number;
  parryStallsUsed: number;
  /** Player-specific enemy counter / parry phase (`playerId -> phase`). */
  parryByPlayer?: Record<string, CoopParryPhase>;
  /** Per-player board counter availability during windup (`playerId -> hasCounter`). */
  boardHasCounter: Record<string, boolean>;
  /** True ONLY when in windup and NEITHER connected, uncaged player has a counter. */
  fairnessStalled: boolean;
  /** Shared party-wide Synergy Graph counters. */
  synergy: CoopSynergyCounters;
  /** Cumulative boss damage dealt per playerId during this fight. */
  damageByPlayer: Record<string, number>;
  /** Shared cumulative damage timeline points across both climbers. */
  damageTimeline?: CoopDamageTimelinePoint[];
  /** Total Sets landed per playerId during this fight. */
  setsByPlayer: Record<string, number>;
  /** Combined party parries landed during this fight. */
  totalParries: number;
  /** Per-player detailed Damage Breakdown submitted when a fight finishes. */
  breakdownByPlayer?: Record<string, CoopPlayerDamageBreakdown>;
  outcome: 'active' | 'victory' | 'defeat';
  defeatReason?: 'both_caged' | 'timeout' | 'retreat' | 'out_of_moves';
}

export interface CoopRoomSnapshot {
  code: string;
  /** Room mode (`'summit'` by default when omitted for backwards compatibility). */
  mode?: CoopRoomMode;
  /** Selected Adventure level ID when `mode === 'adventure'`. */
  adventureLevelId?: string | null;
  phase: CoopPhase;
  createdAt: number;
  updatedAt: number;
  seed: number;
  ascension: number;
  themePacks: CoopThemePackId[];
  act: number;
  floor: number;
  currentNodeId: string | null;
  players: CoopPlayerInfo[];
  mapVotes: Record<string, string | null>;
  phaseReady: Record<string, boolean>;
  /** Server-locked bonus challenges keyed by `${playerId}:${nodeId}` so reconnects cannot reroll them. */
  lockedNodeChallenges?: Record<string, unknown>;
  fight: CoopFightSnapshot | null;
  seq: number;
}

// HTTP Room Creation Response

export interface CoopCreateRoomResponse {
  code: string;
  wsPath: string;
  mode?: CoopRoomMode;
}

// Client -> Server Wire Messages

export type CoopClientMessage =
  | {
      type: 'JOIN';
      playerId: string;
      name: string;
      fighter?: CoopFighterName;
      sessionToken?: string;
      wardrobe?: CoopWardrobeLoadout;
      mode?: CoopRoomMode;
    }
  | {
      type: 'UPDATE_LOBBY';
      fighter?: CoopFighterName;
      name?: string;
      ascension?: number;
      seed?: number;
      themePacks?: CoopThemePackId[];
      ready?: boolean;
      wardrobe?: CoopWardrobeLoadout;
    }
  | {
      type: 'START_CLIMB';
      seed?: number;
      ascension?: number;
      themePacks?: CoopThemePackId[];
    }
  | {
      type: 'VOTE_NODE';
      nodeId: string | null;
      nodeKind?: CoopNodeKind;
      nextPhase?: Exclude<CoopPhase, 'lobby' | 'map'>;
      confirm?: boolean;
    }
  | {
      type: 'PHASE_READY';
      ready: boolean;
      nextPhase?: CoopPhase;
      act?: number;
      floor?: number;
      force?: boolean;
    }
  | {
      type: 'CANCEL_PREVIEW';
    }
  | {
      type: 'START_FIGHT';
      fightId?: string;
      nodeId: string;
      foeName: string;
      bossMaxHp: number;
      totalWaves?: number;
      waveMaxHps?: number[];
      waveFoeNames?: string[];
      moveLimit?: number;
      levelId?: string;
      timerSec?: number;
      parryCooldownMs?: number;
      parryWindupMs?: number;
      parryStaggerMs?: number;
    }
  | {
      type: 'DEAL_DAMAGE';
      amount: number;
      setIndex?: number;
      combo?: number;
      isRainbow?: boolean;
      isPerfect?: boolean;
      label?: string;
      waveIndex?: number;
    }
  | {
      type: 'PARRY_REPORT';
      kind: 'parry' | 'perfect' | 'windup_start' | 'windup_expired';
      parryPhase?: CoopParryPhase;
      msLeft?: number;
      durationMs?: number;
      staggerMs?: number;
    }
  | {
      type: 'BOARD_COUNTER_STATUS';
      hasCounter: boolean;
    }
  | {
      type: 'SYNERGY_DELTA';
      deltas: Partial<CoopSynergyCounters>;
    }
  | {
      type: 'PLAYER_HEART_UPDATE';
      hearts: number;
      maxHearts?: number;
      combo?: number;
    }
  | {
      type: 'FIGHT_TIMEOUT';
    }
  | {
      type: 'TIME_DELTA';
      deltaSec: number;
    }
  | {
      type: 'SYNC_PLAYER_STATE';
      build: CoopPlayerBuildState;
      lockedNodeId?: string;
      lockedChallenges?: unknown;
    }
  | {
      type: 'SUBMIT_FIGHT_BREAKDOWN';
      fightId: string;
      breakdown: CoopPlayerDamageBreakdown;
    }
  | {
      type: 'SEND_GIFT';
      kind: CoopGiftKind;
      targetPlayerId?: string;
      shopGift?: CoopShopGiftPayload;
      label?: string;
    }
  | {
      type: 'EMOTE';
      emote: CoopEmoteKind;
      text?: string;
    }
  | {
      type: 'SET_PHASE';
      phase: CoopPhase;
      act?: number;
      floor?: number;
      currentNodeId?: string | null;
    }
  | {
      type: 'REQUEST_SNAPSHOT';
    }
  | {
      type: 'SELECT_ADVENTURE_LEVEL';
      levelId: string;
      openPreview?: boolean;
    }
  | {
      type: 'PLAYER_MOVES_EXHAUSTED';
      movesUsed?: number;
    }
  | {
      type: 'RETURN_TO_ADVENTURE_MAP';
    }
  | {
      type: 'LEAVE_LOBBY';
    };

// Server -> Client Wire Messages

export type CoopServerMessage =
  | {
      type: 'SNAPSHOT';
      snapshot: CoopRoomSnapshot;
      yourPlayerId: string;
      sessionToken: string;
    }
  | {
      type: 'PLAYER_PRESENCE';
      player: CoopPlayerInfo;
      event: 'joined' | 'reconnected' | 'disconnected' | 'updated';
      players: CoopPlayerInfo[];
      seq: number;
    }
  | {
      type: 'VOTE_UPDATED';
      mapVotes: Record<string, string | null>;
      seq: number;
    }
  | {
      type: 'NODE_SELECTED';
      nodeId: string;
      nextPhase: CoopPhase;
      seq: number;
    }
  | {
      type: 'PHASE_READY_UPDATED';
      phase: CoopPhase;
      phaseReady: Record<string, boolean>;
      seq: number;
    }
  | {
      type: 'PHASE_ADVANCED';
      fromPhase: CoopPhase;
      toPhase: CoopPhase;
      act: number;
      floor: number;
      seq: number;
    }
  | {
      type: 'FIGHT_STARTED';
      fight: CoopFightSnapshot;
      seq: number;
    }
  | {
      type: 'BOSS_DAMAGED';
      fromPlayerId: string;
      amount: number;
      bossHp: number;
      bossMaxHp: number;
      combo?: number;
      isRainbow?: boolean;
      isPerfect?: boolean;
      label?: string;
      lethal: boolean;
      seq: number;
    }
  | {
      type: 'PARRY_SYNC';
      fromPlayerId?: string;
      kind?: 'parry' | 'perfect' | 'windup_start' | 'windup_expired' | 'counter_status';
      parryPhase: CoopParryPhase;
      parryMsLeft: number;
      parryDurationMs: number;
      fairnessStalled: boolean;
      parryStallsUsed: number;
      boardHasCounter: Record<string, boolean>;
      parryByPlayer?: Record<string, CoopParryPhase>;
      playerSpecific?: boolean;
      totalParries: number;
      seq: number;
    }
  | {
      type: 'TIME_SYNC';
      timerRemainingMs: number;
      timerSec: number;
      serverNow: number;
      deltaSec?: number;
      fromPlayerId?: string;
      seq: number;
    }
  | {
      type: 'FIGHT_BREAKDOWN_UPDATED';
      fightId: string;
      playerId: string;
      breakdown: CoopPlayerDamageBreakdown;
      seq: number;
    }
  | {
      type: 'SYNERGY_SYNC';
      fromPlayerId: string;
      deltas: Partial<CoopSynergyCounters>;
      synergy: CoopSynergyCounters;
      seq: number;
    }
  | {
      type: 'PLAYER_CAGED';
      playerId: string;
      rescueProgress: number;
      rescueNeeded: number;
      seq: number;
    }
  | {
      type: 'PLAYER_RESCUE_PROGRESS';
      playerId: string;
      rescuerPlayerId: string;
      rescueProgress: number;
      rescueNeeded: number;
      seq: number;
    }
  | {
      type: 'PLAYER_REVIVED';
      playerId: string;
      rescuerPlayerId?: string;
      hearts: number;
      reason: 'ally_sets' | 'ally_parry' | 'fight_won';
      seq: number;
    }
  | {
      type: 'GIFT_RECEIVED';
      fromPlayerId: string;
      toPlayerId: string;
      kind: CoopGiftKind;
      shopGift?: CoopShopGiftPayload;
      label?: string;
      seq: number;
    }
  | {
      type: 'EMOTE_RECEIVED';
      fromPlayerId: string;
      emote: CoopEmoteKind;
      text?: string;
      sentAt: number;
      seq: number;
    }
  | {
      type: 'WAVE_ADVANCED';
      waveIndex: number;
      totalWaves: number;
      foeName: string;
      bossHp: number;
      bossMaxHp: number;
      seq: number;
    }
  | {
      type: 'PLAYER_MOVES_EXHAUSTED_SYNC';
      playerId: string;
      movesExhaustedByPlayer: Record<string, boolean>;
      seq: number;
    }
  | {
      type: 'ADVENTURE_LEVEL_SELECTED';
      levelId: string;
      phase: CoopPhase;
      seq: number;
    }
  | {
      type: 'FIGHT_ENDED';
      outcome: 'victory' | 'defeat';
      reason?: 'boss_ko' | 'both_caged' | 'timeout' | 'retreat' | 'out_of_moves';
      fight: CoopFightSnapshot;
      nextPhase: CoopPhase;
      seq: number;
    }
  | {
      type: 'ERROR';
      code: CoopErrorCode;
      message: string;
    };

// Pure Helpers & Runtime Validators

const ROOM_MODE_SET: ReadonlySet<string> = new Set(COOP_ROOM_MODES);
const FIGHTER_SET: ReadonlySet<string> = CANONICAL_FIGHTER_SET;
const THEME_PACK_SET: ReadonlySet<string> = new Set(COOP_THEME_PACK_IDS);
const PHASE_SET: ReadonlySet<string> = new Set(COOP_PHASES);
const NODE_KIND_SET: ReadonlySet<string> = new Set(COOP_NODE_KINDS);
const PARRY_PHASE_SET: ReadonlySet<string> = new Set(COOP_PARRY_PHASES);
const GIFT_KIND_SET: ReadonlySet<string> = new Set(COOP_GIFT_KINDS);
const EMOTE_KIND_SET: ReadonlySet<string> = new Set(COOP_EMOTE_KINDS);

export { createEmptySynergyCounters };

/** Generate a 4-char unambiguous uppercase room code (never includes I, O, 0, or 1). */
export function generateRoomCode(randomBytes?: Uint8Array): string {
  const bytes = randomBytes && randomBytes.length >= COOP_CODE_LENGTH
    ? randomBytes
    : createRandomBytes(COOP_CODE_LENGTH);
  let out = '';
  for (let i = 0; i < COOP_CODE_LENGTH; i++) {
    out += COOP_CODE_ALPHABET[bytes[i] % COOP_CODE_ALPHABET.length];
  }
  return out;
}

function createRandomBytes(len: number): Uint8Array {
  const arr = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
    return arr;
  }
  for (let i = 0; i < len; i++) {
    arr[i] = Math.floor(Math.random() * 256);
  }
  return arr;
}

/** True when `code` matches the strict generated alphabet (4 chars, no I/O/0/1). */
export function isStrictRoomCode(raw: string): boolean {
  return /^[A-HJ-NP-Z2-9]{4}$/.test(raw);
}

/**
 * Normalize a user-provided or URL room code to 4 uppercase alphanumeric characters.
 * Accepts test/user codes like `FOX7` as well as strict unambiguous codes.
 */
export function normalizeRoomCode(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== COOP_CODE_LENGTH) return null;
  return cleaned;
}

export function isCoopRoomMode(v: unknown): v is CoopRoomMode {
  return typeof v === 'string' && ROOM_MODE_SET.has(v);
}

export function isCoopFighterName(v: unknown): v is CoopFighterName {
  return typeof v === 'string' && FIGHTER_SET.has(v);
}

/** Normalize a fighter name on the wire, migrating legacy `'Badger'` -> `'Panda'` and `'Pelican'` -> `'Axolotl'`. */
export function normalizeCoopFighterName(v: unknown): CoopFighterName | undefined {
  return normalizeCanonicalFighterName(v);
}

/**
 * Forward-compatible wire parser for fighter names:
 *  - Returns the canonical `CoopFighterName` for all known fighters & legacy aliases.
 *  - Also forwards syntactically valid new fighter display names so an already-deployed
 *    Co-Op Worker never silently rejects future characters added on the client.
 */
export function parseWireFighterName(v: unknown): CoopFighterName | undefined {
  const normalized = normalizeCanonicalFighterName(v);
  if (normalized) return normalized;
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  if (!/^[A-Za-z][A-Za-z0-9 '.-]{1,31}$/.test(trimmed)) return undefined;
  return trimmed as CoopFighterName;
}

export function isCoopThemePackId(v: unknown): v is CoopThemePackId {
  return typeof v === 'string' && THEME_PACK_SET.has(v);
}

export function isCoopSynergyAttrId(v: unknown): v is CoopSynergyAttrId {
  return isSynergyAttrId(v);
}

export function isCoopPhase(v: unknown): v is CoopPhase {
  return typeof v === 'string' && PHASE_SET.has(v);
}

export function isCoopNodeKind(v: unknown): v is CoopNodeKind {
  return typeof v === 'string' && NODE_KIND_SET.has(v);
}

export function isCoopParryPhase(v: unknown): v is CoopParryPhase {
  return typeof v === 'string' && PARRY_PHASE_SET.has(v);
}

export function isCoopGiftKind(v: unknown): v is CoopGiftKind {
  return typeof v === 'string' && GIFT_KIND_SET.has(v);
}

export function isCoopEmoteKind(v: unknown): v is CoopEmoteKind {
  return typeof v === 'string' && EMOTE_KIND_SET.has(v);
}

export function mapNodeKindToPhase(kind?: CoopNodeKind): Exclude<CoopPhase, 'lobby' | 'map'> {
  switch (kind) {
    case 'shop':
      return 'shop';
    case 'campfire':
      return 'campfire';
    case 'event':
      return 'event';
    case 'treasure':
      return 'treasure';
    case 'skirmish':
    case 'elite':
    case 'boss':
    default:
      return 'preview';
  }
}

export function defaultNextPhaseAfterBarrier(phase: CoopPhase): CoopPhase {
  switch (phase) {
    case 'preview':
      return 'fight';
    case 'reward':
    case 'shop':
    case 'campfire':
    case 'event':
    case 'treasure':
    case 'act_clear':
      return 'map';
    default:
      return phase;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonNegFinite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

function tryJsonStringify(v: unknown): string | null {
  try {
    const serialized = JSON.stringify(v);
    return typeof serialized === 'string' ? serialized : null;
  } catch {
    return null;
  }
}

function sanitizeString(v: unknown, maxLen: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function parseSynergyDeltas(raw: unknown): Partial<CoopSynergyCounters> | null {
  if (!isRecord(raw)) return null;
  const out: Partial<CoopSynergyCounters> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (!isCoopSynergyAttrId(k) || !isFiniteNumber(v)) continue;
    const clamped = Math.max(0, Math.min(500, Math.round(v)));
    if (clamped > 0) {
      out[k] = clamped;
      count += 1;
    }
  }
  return count > 0 ? out : null;
}

function parseNumberRecord(raw: unknown, maxKeys: number, min: number, max: number): Record<string, number> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= maxKeys) break;
    const key = sanitizeString(k, 64);
    if (!key || !isFiniteNumber(v)) continue;
    out[key] = Math.max(min, Math.min(max, Math.round(v * 100) / 100));
    count += 1;
  }
  return out;
}

function parseStringRecord(raw: unknown, maxKeys: number, maxValLen = 80): Record<string, string> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= maxKeys) break;
    const key = sanitizeString(k, 64);
    const val = sanitizeString(v, maxValLen);
    if (!key || !val) continue;
    out[key] = val;
    count += 1;
  }
  return out;
}

function parseStringArray(raw: unknown, maxItems: number, maxLen = 64): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (out.length >= maxItems) break;
    const s = sanitizeString(item, maxLen);
    if (s) out.push(s);
  }
  return out;
}

const EYE_STYLE_SET: ReadonlySet<string> = new Set(COOP_EYE_STYLE_IDS);

export function parseWardrobeLoadout(raw: unknown): CoopWardrobeLoadout | undefined {
  if (!isRecord(raw)) return undefined;
  const out: CoopWardrobeLoadout = {};
  let hasField = false;

  for (const slot of COOP_COSMETIC_SLOTS) {
    const val = raw[slot];
    if (val === null) {
      out[slot] = null;
      hasField = true;
    } else {
      const cleaned = sanitizeString(val, 64);
      if (cleaned) {
        out[slot] = cleaned;
        hasField = true;
      }
    }
  }

  if (typeof raw.eyeStyle === 'string') {
    const trimmed = raw.eyeStyle.trim();
    if (trimmed === 'default' || EYE_STYLE_SET.has(trimmed)) {
      out.eyeStyle = trimmed as CoopWardrobeEyeStyle;
      hasField = true;
    }
  } else if (raw.eyeStyle === null) {
    out.eyeStyle = 'default';
    hasField = true;
  }

  if (isRecord(raw.swatches)) {
    const swatches: Partial<Record<CoopCosmeticSlot, string>> = {};
    let swatchCount = 0;
    for (const slot of COOP_COSMETIC_SLOTS) {
      const sw = sanitizeString(raw.swatches[slot], 64);
      if (sw && out[slot]) {
        swatches[slot] = sw;
        swatchCount += 1;
      }
    }
    if (swatchCount > 0) {
      out.swatches = swatches;
      hasField = true;
    }
  }

  if (raw.favoriteEmoteId === null) {
    out.favoriteEmoteId = null;
    hasField = true;
  } else {
    const emote = sanitizeString(raw.favoriteEmoteId, 64);
    if (emote) {
      out.favoriteEmoteId = emote;
      hasField = true;
    }
  }

  return hasField ? out : undefined;
}

function clampHighlightInt(v: unknown, max: number): number {
  if (!isFiniteNumber(v)) return 0;
  return Math.max(0, Math.min(max, Math.round(v)));
}

export function parsePlayerHighlightStats(raw: unknown): CoopPlayerHighlightStats | undefined {
  if (!isRecord(raw)) return undefined;
  const out: CoopPlayerHighlightStats = {
    biggestHit: clampHighlightInt(raw.biggestHit, COOP_MAX_BOSS_HP),
    maxCombo: clampHighlightInt(raw.maxCombo, 9999),
    maxCleanStreak: clampHighlightInt(raw.maxCleanStreak, 9999),
    parries: clampHighlightInt(raw.parries, 9999),
    perfectParries: clampHighlightInt(raw.perfectParries, 9999),
    heals: clampHighlightInt(raw.heals, 9999),
    shields: clampHighlightInt(raw.shields, 9999),
    rainbows: clampHighlightInt(raw.rainbows, 9999),
    overkillDamage: clampHighlightInt(raw.overkillDamage, COOP_MAX_BOSS_HP),
    mistakes: clampHighlightInt(raw.mistakes, 9999),
    clutchWins: clampHighlightInt(raw.clutchWins, 999),
    evolutionsForged: clampHighlightInt(raw.evolutionsForged, 999),
  };
  const biggestHitSource = sanitizeString(raw.biggestHitSource, 80);
  if (biggestHitSource) out.biggestHitSource = biggestHitSource;
  if (isFiniteNumber(raw.fastestSetMs) && raw.fastestSetMs > 0) {
    out.fastestSetMs = Math.max(50, Math.min(600_000, Math.round(raw.fastestSetMs)));
  }
  const topWeaponName = sanitizeString(raw.topWeaponName, 80);
  if (topWeaponName) out.topWeaponName = topWeaponName;
  if (isFiniteNumber(raw.elapsedMs) && raw.elapsedMs >= 0) {
    out.elapsedMs = Math.max(0, Math.min(86_400_000, Math.round(raw.elapsedMs)));
  }
  return out;
}

function parsePlayerBuildState(raw: unknown): CoopPlayerBuildState | null {
  if (!isRecord(raw)) return null;
  const fighter = parseWireFighterName(raw.fighter);
  if (!fighter) return null;
  const hearts = isFiniteNumber(raw.hearts) ? Math.max(0, Math.min(50, Math.round(raw.hearts))) : COOP_DEFAULT_MAX_HEARTS;
  const maxHearts = isFiniteNumber(raw.maxHearts) ? Math.max(1, Math.min(50, Math.round(raw.maxHearts))) : COOP_DEFAULT_MAX_HEARTS;
  const coins = isFiniteNumber(raw.coins) ? Math.max(0, Math.min(1_000_000, Math.round(raw.coins))) : 0;
  const weapons = parseStringArray(raw.weapons, 12, 64);
  const weaponLevels = parseNumberRecord(raw.weaponLevels, 12, 1, 20) ?? {};

  const build: CoopPlayerBuildState = {
    fighter,
    hearts: Math.min(maxHearts, hearts),
    maxHearts,
    coins,
    weapons,
    weaponLevels,
  };
  if (Array.isArray(raw.skillNodes)) {
    const skillNodes = parseStringArray(raw.skillNodes, 64, 64);
    if (skillNodes.length > 0) build.skillNodes = skillNodes;
  }
  if (isFiniteNumber(raw.act)) build.act = Math.max(1, Math.min(99, Math.round(raw.act)));
  if (isFiniteNumber(raw.floor)) build.floor = Math.max(0, Math.min(999, Math.round(raw.floor)));
  if (isFiniteNumber(raw.startingHints)) build.startingHints = Math.max(0, Math.min(50, Math.round(raw.startingHints)));
  if (isFiniteNumber(raw.startingGraces)) build.startingGraces = Math.max(0, Math.min(50, Math.round(raw.startingGraces)));
  const weaponStarforge = parseNumberRecord(raw.weaponStarforge, 12, 0, 99);
  if (weaponStarforge) build.weaponStarforge = weaponStarforge;
  const equippedEvolutions = parseStringRecord(raw.equippedEvolutions, 12, 80);
  if (equippedEvolutions) build.equippedEvolutions = equippedEvolutions;
  if (Array.isArray(raw.unlockedEvolutions)) {
    build.unlockedEvolutions = parseStringArray(raw.unlockedEvolutions, 240, 80);
  }
  const upgrades = parseNumberRecord(raw.upgrades, 24, 0, 20);
  if (upgrades) build.upgrades = upgrades;
  const scalingPassive = sanitizeString(raw.scalingPassive, 80);
  if (scalingPassive) build.scalingPassive = scalingPassive;
  if (isFiniteNumber(raw.extraEvolutionDurationMs)) {
    build.extraEvolutionDurationMs = Math.max(0, Math.min(120_000, Math.round(raw.extraEvolutionDurationMs)));
  }
  if (isFiniteNumber(raw.extraEvolutionChargeBonus)) {
    build.extraEvolutionChargeBonus = Math.max(0, Math.min(50, Math.round(raw.extraEvolutionChargeBonus)));
  }
  if (isFiniteNumber(raw.summitScalingRateMult)) {
    build.summitScalingRateMult = Math.max(0.5, Math.min(1000, Math.round(raw.summitScalingRateMult * 1000) / 1000));
  }
  if (isFiniteNumber(raw.summitResonanceMult)) {
    build.summitResonanceMult = Math.max(0.5, Math.min(1000, Math.round(raw.summitResonanceMult * 1000) / 1000));
  }
  if (isFiniteNumber(raw.summitSlotPower)) {
    build.summitSlotPower = Math.max(0, Math.min(1000, Math.round(raw.summitSlotPower)));
  }
  if (Array.isArray(raw.awakenedEvoIds)) {
    build.awakenedEvoIds = parseStringArray(raw.awakenedEvoIds, 240, 80);
  }
  if (Array.isArray(raw.seenEvents)) {
    build.seenEvents = parseStringArray(raw.seenEvents, 64, 64);
  }
  if (Array.isArray(raw.seenEnemies)) {
    build.seenEnemies = parseStringArray(raw.seenEnemies, 120, 64);
  }
  if (Array.isArray(raw.lastChallengeKinds)) {
    build.lastChallengeKinds = parseStringArray(raw.lastChallengeKinds, 16, 48);
  }
  if (isRecord(raw.lockedNodeChallenges)) {
    const serialized = tryJsonStringify(raw.lockedNodeChallenges);
    if (serialized === null) return null;
    if (serialized.length <= 16_000) {
      build.lockedNodeChallenges = raw.lockedNodeChallenges;
    }
  }
  if (isRecord(raw.stats)) {
    const serialized = tryJsonStringify(raw.stats);
    if (serialized === null) return null;
    if (serialized.length <= 16_000) {
      build.stats = raw.stats;
    }
  }
  if (raw.phaseState === null) {
    build.phaseState = null;
  } else if (isRecord(raw.phaseState)) {
    const serialized = tryJsonStringify(raw.phaseState);
    if (serialized === null) return null;
    if (serialized.length <= 24_000) {
      build.phaseState = raw.phaseState;
    }
  }
  const wardrobe = parseWardrobeLoadout(raw.wardrobe);
  if (wardrobe) build.wardrobe = wardrobe;
  const highlights = parsePlayerHighlightStats(raw.highlights);
  if (highlights) build.highlights = highlights;
  return build;
}

const DAMAGE_SOURCE_KINDS: ReadonlySet<string> = new Set([
  'weapon',
  'passive',
  'skill',
  'evolution',
  'set',
  'bonus',
]);

function parseDamageBreakdown(raw: unknown): CoopPlayerDamageBreakdown | null {
  if (!isRecord(raw)) return null;
  if (!isFiniteNumber(raw.totalDamage) || raw.totalDamage < 0) return null;
  const durationMs = isFiniteNumber(raw.durationMs)
    ? Math.max(1000, Math.min(3_600_000, Math.round(raw.durationMs)))
    : 1000;
  const xAxisMode = raw.xAxisMode === 'floors' ? 'floors' : 'time';
  const headline = sanitizeString(raw.headline, 180) ?? 'Battle complete.';

  const sources: CoopDamageSourceSummary[] = [];
  if (Array.isArray(raw.sources)) {
    for (const s of raw.sources.slice(0, 24)) {
      if (!isRecord(s)) continue;
      const id = sanitizeString(s.id, 80);
      const name = sanitizeString(s.name, 80);
      const kind = typeof s.kind === 'string' && DAMAGE_SOURCE_KINDS.has(s.kind)
        ? (s.kind as CoopDamageSourceSummary['kind'])
        : 'bonus';
      const icon = sanitizeString(s.icon, 80) ?? 'lorc/crossed-swords';
      const color = sanitizeString(s.color, 24) ?? '#F5B800';
      if (!id || !name || !isFiniteNumber(s.totalDamage)) continue;
      const weaponId = sanitizeString(s.weaponId, 64);
      const cumulative = Array.isArray(s.cumulative)
        ? s.cumulative
            .slice(0, 80)
            .map(v => (isFiniteNumber(v) ? Math.max(0, Math.round(v * 10) / 10) : 0))
        : [];
      sources.push({
        id,
        name,
        kind,
        ...(weaponId ? { weaponId } : {}),
        icon,
        color,
        totalDamage: Math.max(0, Math.round(s.totalDamage * 10) / 10),
        share: isFiniteNumber(s.share) ? Math.max(0, Math.min(1, s.share)) : 0,
        hits: isFiniteNumber(s.hits) ? Math.max(0, Math.round(s.hits)) : 0,
        biggestHit: isFiniteNumber(s.biggestHit) ? Math.max(0, Math.round(s.biggestHit * 10) / 10) : 0,
        cumulative,
      });
    }
  }

  const points: CoopDamageStoryPoint[] = [];
  if (Array.isArray(raw.points)) {
    for (const pt of raw.points.slice(0, 80)) {
      if (!isRecord(pt) || !isFiniteNumber(pt.tMs)) continue;
      const label = sanitizeString(pt.label, 24) ?? '';
      const peakSourceId = pt.peakSourceId === null ? null : sanitizeString(pt.peakSourceId, 80) ?? null;
      const callout = sanitizeString(pt.callout, 64);
      points.push({
        tMs: Math.max(0, Math.round(pt.tMs)),
        label,
        totalCumulative: isFiniteNumber(pt.totalCumulative) ? Math.max(0, Math.round(pt.totalCumulative * 10) / 10) : 0,
        stepDamage: isFiniteNumber(pt.stepDamage) ? Math.max(0, Math.round(pt.stepDamage * 10) / 10) : 0,
        peakSourceId,
        ...(callout ? { callout } : {}),
      });
    }
  }

  const crescendoBeats: CoopCrescendoBeat[] = [];
  if (Array.isArray(raw.crescendoBeats)) {
    for (const b of raw.crescendoBeats.slice(0, 12)) {
      if (!isRecord(b) || !isFiniteNumber(b.progress)) continue;
      const sourceId = sanitizeString(b.sourceId, 80);
      if (!sourceId) continue;
      const weaponId = sanitizeString(b.weaponId, 64);
      crescendoBeats.push({
        progress: Math.max(0, Math.min(1, b.progress)),
        pointIndex: isFiniteNumber(b.pointIndex) ? Math.max(0, Math.round(b.pointIndex)) : 0,
        sourceId,
        ...(weaponId ? { weaponId } : {}),
        color: sanitizeString(b.color, 24) ?? '#F5B800',
        damage: isFiniteNumber(b.damage) ? Math.max(0, Math.round(b.damage * 10) / 10) : 0,
        label: sanitizeString(b.label, 80) ?? '',
      });
    }
  }

  const weaponLevels = parseNumberRecord(raw.weaponLevels, 12, 1, 20);
  const equippedEvolutions = parseStringRecord(raw.equippedEvolutions, 12, 80);
  const unlockedEvolutions = Array.isArray(raw.unlockedEvolutions)
    ? parseStringArray(raw.unlockedEvolutions, 240, 80)
    : undefined;
  const highlights = parsePlayerHighlightStats(raw.highlights);
  const wardrobe = parseWardrobeLoadout(raw.wardrobe);

  return {
    totalDamage: Math.max(0, Math.round(raw.totalDamage * 10) / 10),
    durationMs,
    xAxisMode,
    headline,
    sources,
    points,
    crescendoBeats,
    ...(weaponLevels ? { weaponLevels } : {}),
    ...(equippedEvolutions ? { equippedEvolutions } : {}),
    ...(unlockedEvolutions ? { unlockedEvolutions } : {}),
    ...(highlights ? { highlights } : {}),
    ...(wardrobe ? { wardrobe } : {}),
  };
}

function parseShopGiftPayload(raw: unknown): CoopShopGiftPayload | undefined {
  if (!isRecord(raw)) return undefined;
  const giftType = raw.giftType;
  if (giftType !== 'heal' && giftType !== 'weapon' && giftType !== 'forge') {
    return undefined;
  }
  const out: CoopShopGiftPayload = { giftType };
  const weaponId = sanitizeString(raw.weaponId, 64);
  if (weaponId) out.weaponId = weaponId;
  if (isFiniteNumber(raw.weaponLevel)) {
    out.weaponLevel = Math.max(1, Math.min(20, Math.round(raw.weaponLevel)));
  }
  if (isFiniteNumber(raw.healAmount)) {
    out.healAmount = Math.max(1, Math.min(10, Math.round(raw.healAmount)));
  }
  const label = sanitizeString(raw.label, 80);
  if (label) out.label = label;
  return out;
}

/**
 * Validate and normalize an incoming Client -> Server message.
 * Returns a strongly-typed `CoopClientMessage` or `null` if invalid.
 */
export function parseClientMessage(raw: unknown): CoopClientMessage | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isRecord(obj) || typeof obj.type !== 'string') return null;

  switch (obj.type) {
    case 'JOIN': {
      const playerId = sanitizeString(obj.playerId, 64);
      const name = sanitizeString(obj.name, 32);
      if (!playerId || !name) return null;
      const msg: Extract<CoopClientMessage, { type: 'JOIN' }> = {
        type: 'JOIN',
        playerId,
        name,
      };
      const joinFighter = parseWireFighterName(obj.fighter);
      if (joinFighter) msg.fighter = joinFighter;
      const sessionToken = sanitizeString(obj.sessionToken, 128);
      if (sessionToken) msg.sessionToken = sessionToken;
      const joinWardrobe = parseWardrobeLoadout(obj.wardrobe);
      if (joinWardrobe) msg.wardrobe = joinWardrobe;
      if (isCoopRoomMode(obj.mode)) msg.mode = obj.mode;
      return msg;
    }

    case 'UPDATE_LOBBY': {
      const msg: Extract<CoopClientMessage, { type: 'UPDATE_LOBBY' }> = { type: 'UPDATE_LOBBY' };
      const lobbyFighter = parseWireFighterName(obj.fighter);
      if (lobbyFighter) msg.fighter = lobbyFighter;
      const name = sanitizeString(obj.name, 32);
      if (name) msg.name = name;
      if (isFiniteNumber(obj.ascension)) {
        msg.ascension = Math.max(0, Math.min(20, Math.round(obj.ascension)));
      }
      if (isFiniteNumber(obj.seed) && obj.seed > 0) {
        msg.seed = Math.floor(obj.seed) & 0x7fffffff || 1;
      }
      if (Array.isArray(obj.themePacks)) {
        const validPacks = obj.themePacks.filter(isCoopThemePackId).slice(0, 3);
        msg.themePacks = validPacks;
      }
      if (typeof obj.ready === 'boolean') msg.ready = obj.ready;
      const lobbyWardrobe = parseWardrobeLoadout(obj.wardrobe);
      if (lobbyWardrobe) msg.wardrobe = lobbyWardrobe;
      return msg;
    }

    case 'START_CLIMB': {
      const msg: Extract<CoopClientMessage, { type: 'START_CLIMB' }> = { type: 'START_CLIMB' };
      if (isFiniteNumber(obj.seed) && obj.seed > 0) {
        msg.seed = Math.floor(obj.seed) & 0x7fffffff || 1;
      }
      if (isFiniteNumber(obj.ascension)) {
        msg.ascension = Math.max(0, Math.min(20, Math.round(obj.ascension)));
      }
      if (Array.isArray(obj.themePacks)) {
        msg.themePacks = obj.themePacks.filter(isCoopThemePackId).slice(0, 3);
      }
      return msg;
    }

    case 'VOTE_NODE': {
      let nodeId: string | null = null;
      if (obj.nodeId !== null && obj.nodeId !== undefined) {
        const parsed = sanitizeString(obj.nodeId, 64);
        if (!parsed) return null;
        nodeId = parsed;
      }
      const msg: Extract<CoopClientMessage, { type: 'VOTE_NODE' }> = {
        type: 'VOTE_NODE',
        nodeId,
      };
      if (isCoopNodeKind(obj.nodeKind)) msg.nodeKind = obj.nodeKind;
      if (obj.nextPhase !== undefined) {
        if (!isCoopPhase(obj.nextPhase) || obj.nextPhase === 'lobby' || obj.nextPhase === 'map') {
          return null;
        }
        msg.nextPhase = obj.nextPhase;
      }
      if (typeof obj.confirm === 'boolean') msg.confirm = obj.confirm;
      return msg;
    }

    case 'PHASE_READY': {
      if (typeof obj.ready !== 'boolean') return null;
      const msg: Extract<CoopClientMessage, { type: 'PHASE_READY' }> = {
        type: 'PHASE_READY',
        ready: obj.ready,
      };
      if (isCoopPhase(obj.nextPhase)) msg.nextPhase = obj.nextPhase;
      if (isFiniteNumber(obj.act)) msg.act = Math.max(1, Math.min(99, Math.round(obj.act)));
      if (isFiniteNumber(obj.floor)) msg.floor = Math.max(1, Math.min(999, Math.round(obj.floor)));
      if (typeof obj.force === 'boolean') msg.force = obj.force;
      return msg;
    }

    case 'CANCEL_PREVIEW':
      return { type: 'CANCEL_PREVIEW' };

    case 'START_FIGHT': {
      const nodeId = sanitizeString(obj.nodeId, 64);
      const foeName = sanitizeString(obj.foeName, 80);
      if (!nodeId || !foeName || !isFiniteNumber(obj.bossMaxHp) || obj.bossMaxHp <= 0) {
        return null;
      }
      const msg: Extract<CoopClientMessage, { type: 'START_FIGHT' }> = {
        type: 'START_FIGHT',
        nodeId,
        foeName,
        bossMaxHp: Math.max(1, Math.min(COOP_MAX_BOSS_HP, Math.round(obj.bossMaxHp))),
      };
      const fightId = sanitizeString(obj.fightId, 80);
      if (fightId) msg.fightId = fightId;
      if (isFiniteNumber(obj.totalWaves)) {
        msg.totalWaves = Math.max(1, Math.min(20, Math.round(obj.totalWaves)));
      }
      if (Array.isArray(obj.waveMaxHps)) {
        const parsedWaves: number[] = [];
        for (const hp of obj.waveMaxHps) {
          if (parsedWaves.length >= 20) break;
          if (isFiniteNumber(hp) && hp > 0) {
            parsedWaves.push(Math.max(1, Math.min(COOP_MAX_BOSS_HP, Math.round(hp))));
          }
        }
        if (parsedWaves.length > 0) msg.waveMaxHps = parsedWaves;
      }
      if (Array.isArray(obj.waveFoeNames)) {
        const parsedNames = parseStringArray(obj.waveFoeNames, 20, 80);
        if (parsedNames.length > 0) msg.waveFoeNames = parsedNames;
      }
      if (isFiniteNumber(obj.moveLimit) && obj.moveLimit > 0) {
        msg.moveLimit = Math.max(1, Math.min(999, Math.round(obj.moveLimit)));
      }
      const levelId = sanitizeString(obj.levelId, 64);
      if (levelId) msg.levelId = levelId;
      if (isFiniteNumber(obj.timerSec)) {
        const rounded = Math.round(obj.timerSec);
        msg.timerSec =
          rounded <= 0 ? 0 : Math.max(10, Math.min(COOP_MAX_FIGHT_TIMER_SEC, rounded));
      }
      if (isFiniteNumber(obj.parryCooldownMs)) {
        msg.parryCooldownMs = Math.max(500, Math.min(60_000, Math.round(obj.parryCooldownMs)));
      }
      if (isFiniteNumber(obj.parryWindupMs)) {
        msg.parryWindupMs = Math.max(500, Math.min(60_000, Math.round(obj.parryWindupMs)));
      }
      if (isFiniteNumber(obj.parryStaggerMs)) {
        msg.parryStaggerMs = Math.max(500, Math.min(30_000, Math.round(obj.parryStaggerMs)));
      }
      return msg;
    }

    case 'DEAL_DAMAGE': {
      if (!isFiniteNumber(obj.amount) || obj.amount < 0) return null;
      const msg: Extract<CoopClientMessage, { type: 'DEAL_DAMAGE' }> = {
        type: 'DEAL_DAMAGE',
        amount: Math.min(COOP_MAX_SINGLE_HIT_DAMAGE, Math.max(0, Math.round(obj.amount))),
      };
      if (isFiniteNumber(obj.setIndex)) msg.setIndex = Math.max(0, Math.round(obj.setIndex));
      if (isFiniteNumber(obj.combo)) msg.combo = Math.max(0, Math.min(999, Math.round(obj.combo)));
      if (typeof obj.isRainbow === 'boolean') msg.isRainbow = obj.isRainbow;
      if (typeof obj.isPerfect === 'boolean') msg.isPerfect = obj.isPerfect;
      const label = sanitizeString(obj.label, 80);
      if (label) msg.label = label;
      if (isFiniteNumber(obj.waveIndex)) msg.waveIndex = Math.max(0, Math.round(obj.waveIndex));
      return msg;
    }

    case 'PARRY_REPORT': {
      const kind = obj.kind;
      if (
        kind !== 'parry' &&
        kind !== 'perfect' &&
        kind !== 'windup_start' &&
        kind !== 'windup_expired'
      ) {
        return null;
      }
      const msg: Extract<CoopClientMessage, { type: 'PARRY_REPORT' }> = {
        type: 'PARRY_REPORT',
        kind,
      };
      if (isCoopParryPhase(obj.parryPhase)) msg.parryPhase = obj.parryPhase;
      if (isFiniteNumber(obj.msLeft)) msg.msLeft = Math.max(0, Math.min(60_000, Math.round(obj.msLeft)));
      if (isFiniteNumber(obj.durationMs)) {
        msg.durationMs = Math.max(0, Math.min(60_000, Math.round(obj.durationMs)));
      }
      if (isFiniteNumber(obj.staggerMs)) {
        msg.staggerMs = Math.max(500, Math.min(30_000, Math.round(obj.staggerMs)));
      }
      return msg;
    }

    case 'BOARD_COUNTER_STATUS': {
      if (typeof obj.hasCounter !== 'boolean') return null;
      return { type: 'BOARD_COUNTER_STATUS', hasCounter: obj.hasCounter };
    }

    case 'SYNERGY_DELTA': {
      const deltas = parseSynergyDeltas(obj.deltas);
      if (!deltas) return null;
      return { type: 'SYNERGY_DELTA', deltas };
    }

    case 'PLAYER_HEART_UPDATE': {
      if (!isFiniteNumber(obj.hearts)) return null;
      const msg: Extract<CoopClientMessage, { type: 'PLAYER_HEART_UPDATE' }> = {
        type: 'PLAYER_HEART_UPDATE',
        hearts: Math.max(0, Math.min(50, Math.round(obj.hearts))),
      };
      if (isFiniteNumber(obj.maxHearts)) {
        msg.maxHearts = Math.max(1, Math.min(50, Math.round(obj.maxHearts)));
      }
      if (isFiniteNumber(obj.combo)) {
        msg.combo = Math.max(0, Math.min(999, Math.round(obj.combo)));
      }
      return msg;
    }

    case 'FIGHT_TIMEOUT':
      return { type: 'FIGHT_TIMEOUT' };

    case 'TIME_DELTA': {
      if (!isFiniteNumber(obj.deltaSec) || obj.deltaSec === 0) return null;
      const clamped = Math.max(-60, Math.min(60, Math.round(obj.deltaSec * 10) / 10));
      if (clamped === 0) return null;
      return { type: 'TIME_DELTA', deltaSec: clamped };
    }

    case 'SYNC_PLAYER_STATE': {
      const build = parsePlayerBuildState(obj.build);
      if (!build) return null;
      const msg: Extract<CoopClientMessage, { type: 'SYNC_PLAYER_STATE' }> = {
        type: 'SYNC_PLAYER_STATE',
        build,
      };
      const lockedNodeId = sanitizeString(obj.lockedNodeId, 64);
      if (lockedNodeId && obj.lockedChallenges !== undefined) {
        const serialized = tryJsonStringify(obj.lockedChallenges);
        if (serialized === null) return null;
        if (serialized.length <= 8000) {
          msg.lockedNodeId = lockedNodeId;
          msg.lockedChallenges = obj.lockedChallenges;
        }
      }
      return msg;
    }

    case 'SUBMIT_FIGHT_BREAKDOWN': {
      const fightId = sanitizeString(obj.fightId, 80);
      const breakdown = parseDamageBreakdown(obj.breakdown);
      if (!fightId || !breakdown) return null;
      return { type: 'SUBMIT_FIGHT_BREAKDOWN', fightId, breakdown };
    }

    case 'SEND_GIFT': {
      if (!isCoopGiftKind(obj.kind)) return null;
      const msg: Extract<CoopClientMessage, { type: 'SEND_GIFT' }> = {
        type: 'SEND_GIFT',
        kind: obj.kind,
      };
      const targetPlayerId = sanitizeString(obj.targetPlayerId, 64);
      if (targetPlayerId) msg.targetPlayerId = targetPlayerId;
      const shopGift = parseShopGiftPayload(obj.shopGift);
      if (shopGift) msg.shopGift = shopGift;
      const label = sanitizeString(obj.label, 80);
      if (label) msg.label = label;
      return msg;
    }

    case 'EMOTE': {
      if (!isCoopEmoteKind(obj.emote)) return null;
      const msg: Extract<CoopClientMessage, { type: 'EMOTE' }> = {
        type: 'EMOTE',
        emote: obj.emote,
      };
      const text = sanitizeString(obj.text, 64);
      if (text) msg.text = text;
      return msg;
    }

    case 'SET_PHASE': {
      if (!isCoopPhase(obj.phase)) return null;
      const msg: Extract<CoopClientMessage, { type: 'SET_PHASE' }> = {
        type: 'SET_PHASE',
        phase: obj.phase,
      };
      if (isFiniteNumber(obj.act)) msg.act = Math.max(1, Math.min(99, Math.round(obj.act)));
      if (isFiniteNumber(obj.floor)) msg.floor = Math.max(1, Math.min(999, Math.round(obj.floor)));
      if (obj.currentNodeId === null) {
        msg.currentNodeId = null;
      } else {
        const nodeId = sanitizeString(obj.currentNodeId, 64);
        if (nodeId) msg.currentNodeId = nodeId;
      }
      return msg;
    }

    case 'REQUEST_SNAPSHOT':
      return { type: 'REQUEST_SNAPSHOT' };

    case 'SELECT_ADVENTURE_LEVEL': {
      const levelId = sanitizeString(obj.levelId, 64);
      if (!levelId) return null;
      const msg: Extract<CoopClientMessage, { type: 'SELECT_ADVENTURE_LEVEL' }> = {
        type: 'SELECT_ADVENTURE_LEVEL',
        levelId,
      };
      if (typeof obj.openPreview === 'boolean') msg.openPreview = obj.openPreview;
      return msg;
    }

    case 'PLAYER_MOVES_EXHAUSTED': {
      const msg: Extract<CoopClientMessage, { type: 'PLAYER_MOVES_EXHAUSTED' }> = {
        type: 'PLAYER_MOVES_EXHAUSTED',
      };
      if (isFiniteNumber(obj.movesUsed) && obj.movesUsed >= 0) {
        msg.movesUsed = Math.max(0, Math.min(9999, Math.round(obj.movesUsed)));
      }
      return msg;
    }

    case 'RETURN_TO_ADVENTURE_MAP':
      return { type: 'RETURN_TO_ADVENTURE_MAP' };

    case 'LEAVE_LOBBY':
      return { type: 'LEAVE_LOBBY' };

    default:
      return null;
  }
}

const SERVER_MSG_TYPES: ReadonlySet<string> = new Set([
  'SNAPSHOT',
  'PLAYER_PRESENCE',
  'VOTE_UPDATED',
  'NODE_SELECTED',
  'PHASE_READY_UPDATED',
  'PHASE_ADVANCED',
  'FIGHT_STARTED',
  'BOSS_DAMAGED',
  'PARRY_SYNC',
  'TIME_SYNC',
  'FIGHT_BREAKDOWN_UPDATED',
  'SYNERGY_SYNC',
  'PLAYER_CAGED',
  'PLAYER_RESCUE_PROGRESS',
  'PLAYER_REVIVED',
  'GIFT_RECEIVED',
  'EMOTE_RECEIVED',
  'WAVE_ADVANCED',
  'PLAYER_MOVES_EXHAUSTED_SYNC',
  'ADVENTURE_LEVEL_SELECTED',
  'FIGHT_ENDED',
  'ERROR',
]);

function isValidPlayerInfo(v: unknown): v is CoopPlayerInfo {
  if (!isRecord(v)) return false;
  if (!isNonEmptyString(v.playerId) || typeof v.name !== 'string') return false;
  if (v.role !== 'host' && v.role !== 'guest') return false;
  if (typeof v.fighter !== 'string') return false;
  if (typeof v.ready !== 'boolean' || typeof v.connected !== 'boolean') return false;
  if (!isNonNegFinite(v.hearts) || !isFiniteNumber(v.maxHearts) || v.maxHearts < 1) return false;
  if (!isNonNegFinite(v.combo) || typeof v.caged !== 'boolean') return false;
  if (!isNonNegFinite(v.rescueProgress) || !isNonNegFinite(v.rescueNeeded)) return false;
  if (v.spectatingFight !== undefined && typeof v.spectatingFight !== 'boolean') return false;
  return true;
}

function isValidFightSnapshot(v: unknown): v is CoopFightSnapshot {
  if (!isRecord(v)) return false;
  if (typeof v.fightId !== 'string' || typeof v.nodeId !== 'string' || typeof v.foeName !== 'string') {
    return false;
  }
  if (!isNonNegFinite(v.bossHp) || !isFiniteNumber(v.bossMaxHp) || v.bossMaxHp <= 0) return false;
  if (!isNonNegFinite(v.waveIndex) || !isNonNegFinite(v.totalWaves)) return false;
  if (
    v.waveMaxHps !== undefined &&
    (!Array.isArray(v.waveMaxHps) || !v.waveMaxHps.every(n => isFiniteNumber(n) && n > 0))
  ) {
    return false;
  }
  if (
    v.waveFoeNames !== undefined &&
    (!Array.isArray(v.waveFoeNames) || !v.waveFoeNames.every(s => typeof s === 'string'))
  ) {
    return false;
  }
  if (v.moveLimit !== undefined && (!isFiniteNumber(v.moveLimit) || v.moveLimit < 1)) return false;
  if (v.movesExhaustedByPlayer !== undefined && !isRecord(v.movesExhaustedByPlayer)) return false;
  if (v.levelId !== undefined && typeof v.levelId !== 'string') return false;
  if (
    v.activeFighterIds !== undefined &&
    (!Array.isArray(v.activeFighterIds) || !v.activeFighterIds.every(s => typeof s === 'string'))
  ) {
    return false;
  }
  if (!isFiniteNumber(v.startedAt) || !isNonNegFinite(v.timerSec)) return false;
  if (!isCoopParryPhase(v.parryPhase)) return false;
  if (!isNonNegFinite(v.parryMsLeft) || !isNonNegFinite(v.parryDurationMs) || !isNonNegFinite(v.parryStallsUsed)) {
    return false;
  }
  if (!isRecord(v.boardHasCounter) || typeof v.fairnessStalled !== 'boolean') return false;
  if (!isRecord(v.synergy) || !isRecord(v.damageByPlayer) || !isRecord(v.setsByPlayer)) return false;
  if (!isNonNegFinite(v.totalParries)) return false;
  if (v.outcome !== 'active' && v.outcome !== 'victory' && v.outcome !== 'defeat') return false;
  if (v.timerRemainingMs !== undefined && !isNonNegFinite(v.timerRemainingMs)) return false;
  if (v.timerUpdatedAt !== undefined && !isFiniteNumber(v.timerUpdatedAt)) return false;
  if (v.serverNow !== undefined && !isFiniteNumber(v.serverNow)) return false;
  return true;
}

function normalizePlayerFighterInPlace(p: Record<string, unknown>): void {
  const mapped = normalizeCoopFighterName(p.fighter);
  if (mapped && p.fighter !== mapped) p.fighter = mapped;
}

/**
 * Validate a Server -> Client JSON payload received over WebSocket.
 */
export function parseServerMessage(raw: unknown): CoopServerMessage | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isRecord(obj) || typeof obj.type !== 'string' || !SERVER_MSG_TYPES.has(obj.type)) {
    return null;
  }

  switch (obj.type) {
    case 'SNAPSHOT': {
      if (!isRecord(obj.snapshot) || !isNonEmptyString(obj.yourPlayerId)) return null;
      if (obj.sessionToken !== undefined && typeof obj.sessionToken !== 'string') return null;
      const snap = obj.snapshot;
      if (
        typeof snap.code !== 'string' ||
        (snap.mode !== undefined && !isCoopRoomMode(snap.mode)) ||
        (snap.adventureLevelId !== undefined &&
          snap.adventureLevelId !== null &&
          typeof snap.adventureLevelId !== 'string') ||
        !isCoopPhase(snap.phase) ||
        !isNonNegFinite(snap.seq) ||
        !Array.isArray(snap.players) ||
        !snap.players.every(isValidPlayerInfo)
      ) {
        return null;
      }
      if (snap.fight !== null && !isValidFightSnapshot(snap.fight)) return null;
      for (const p of snap.players) {
        if (isRecord(p)) normalizePlayerFighterInPlace(p);
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'PLAYER_PRESENCE': {
      if (
        !isValidPlayerInfo(obj.player) ||
        (obj.event !== 'joined' &&
          obj.event !== 'reconnected' &&
          obj.event !== 'disconnected' &&
          obj.event !== 'updated') ||
        !Array.isArray(obj.players) ||
        !obj.players.every(isValidPlayerInfo) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      if (isRecord(obj.player)) normalizePlayerFighterInPlace(obj.player);
      for (const p of obj.players) {
        if (isRecord(p)) normalizePlayerFighterInPlace(p);
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'VOTE_UPDATED': {
      if (!isRecord(obj.mapVotes) || !isNonNegFinite(obj.seq)) return null;
      return obj as unknown as CoopServerMessage;
    }

    case 'NODE_SELECTED': {
      if (!isNonEmptyString(obj.nodeId) || !isCoopPhase(obj.nextPhase) || !isNonNegFinite(obj.seq)) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'PHASE_READY_UPDATED': {
      if (!isCoopPhase(obj.phase) || !isRecord(obj.phaseReady) || !isNonNegFinite(obj.seq)) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'PHASE_ADVANCED': {
      if (
        !isCoopPhase(obj.fromPhase) ||
        !isCoopPhase(obj.toPhase) ||
        !isFiniteNumber(obj.act) ||
        obj.act < 1 ||
        !isNonNegFinite(obj.floor) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'FIGHT_STARTED': {
      if (!isValidFightSnapshot(obj.fight) || !isNonNegFinite(obj.seq)) return null;
      return obj as unknown as CoopServerMessage;
    }

    case 'BOSS_DAMAGED': {
      if (
        !isNonEmptyString(obj.fromPlayerId) ||
        !isNonNegFinite(obj.amount) ||
        !isNonNegFinite(obj.bossHp) ||
        !isFiniteNumber(obj.bossMaxHp) ||
        obj.bossMaxHp <= 0 ||
        typeof obj.lethal !== 'boolean' ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      if (obj.combo !== undefined && !isNonNegFinite(obj.combo)) return null;
      return obj as unknown as CoopServerMessage;
    }

    case 'PARRY_SYNC': {
      if (
        !isCoopParryPhase(obj.parryPhase) ||
        !isNonNegFinite(obj.parryMsLeft) ||
        !isNonNegFinite(obj.parryDurationMs) ||
        typeof obj.fairnessStalled !== 'boolean' ||
        !isNonNegFinite(obj.parryStallsUsed) ||
        !isRecord(obj.boardHasCounter) ||
        !isNonNegFinite(obj.totalParries) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'TIME_SYNC': {
      if (
        !isNonNegFinite(obj.timerRemainingMs) ||
        !isNonNegFinite(obj.timerSec) ||
        !isFiniteNumber(obj.serverNow) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      if (obj.deltaSec !== undefined && !isFiniteNumber(obj.deltaSec)) return null;
      return obj as unknown as CoopServerMessage;
    }

    case 'FIGHT_BREAKDOWN_UPDATED': {
      if (
        !isNonEmptyString(obj.fightId) ||
        !isNonEmptyString(obj.playerId) ||
        !isRecord(obj.breakdown) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'SYNERGY_SYNC': {
      if (
        !isNonEmptyString(obj.fromPlayerId) ||
        !isRecord(obj.deltas) ||
        !isRecord(obj.synergy) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'PLAYER_CAGED': {
      if (
        !isNonEmptyString(obj.playerId) ||
        !isNonNegFinite(obj.rescueProgress) ||
        !isFiniteNumber(obj.rescueNeeded) ||
        obj.rescueNeeded < 1 ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'PLAYER_RESCUE_PROGRESS': {
      if (
        !isNonEmptyString(obj.playerId) ||
        !isNonEmptyString(obj.rescuerPlayerId) ||
        !isNonNegFinite(obj.rescueProgress) ||
        !isFiniteNumber(obj.rescueNeeded) ||
        obj.rescueNeeded < 1 ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'PLAYER_REVIVED': {
      if (
        !isNonEmptyString(obj.playerId) ||
        !isNonNegFinite(obj.hearts) ||
        (obj.reason !== 'ally_sets' && obj.reason !== 'ally_parry' && obj.reason !== 'fight_won') ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'GIFT_RECEIVED': {
      if (
        !isNonEmptyString(obj.fromPlayerId) ||
        !isNonEmptyString(obj.toPlayerId) ||
        !isCoopGiftKind(obj.kind) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'EMOTE_RECEIVED': {
      if (
        !isNonEmptyString(obj.fromPlayerId) ||
        !isCoopEmoteKind(obj.emote) ||
        !isFiniteNumber(obj.sentAt) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'WAVE_ADVANCED': {
      if (
        !isNonNegFinite(obj.waveIndex) ||
        !isFiniteNumber(obj.totalWaves) ||
        obj.totalWaves < 1 ||
        typeof obj.foeName !== 'string' ||
        !isNonNegFinite(obj.bossHp) ||
        !isFiniteNumber(obj.bossMaxHp) ||
        obj.bossMaxHp <= 0 ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'PLAYER_MOVES_EXHAUSTED_SYNC': {
      if (
        !isNonEmptyString(obj.playerId) ||
        !isRecord(obj.movesExhaustedByPlayer) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'ADVENTURE_LEVEL_SELECTED': {
      if (!isNonEmptyString(obj.levelId) || !isCoopPhase(obj.phase) || !isNonNegFinite(obj.seq)) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'FIGHT_ENDED': {
      if (
        (obj.outcome !== 'victory' && obj.outcome !== 'defeat') ||
        !isValidFightSnapshot(obj.fight) ||
        !isCoopPhase(obj.nextPhase) ||
        !isNonNegFinite(obj.seq)
      ) {
        return null;
      }
      return obj as unknown as CoopServerMessage;
    }

    case 'ERROR': {
      if (typeof obj.code !== 'string' || typeof obj.message !== 'string') return null;
      return obj as unknown as CoopServerMessage;
    }

    default:
      return null;
  }
}

/** Validate a `POST /room` JSON response. */
export function parseCreateRoomResponse(raw: unknown): CoopCreateRoomResponse | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.code !== 'string' || typeof raw.wsPath !== 'string') return null;
  const normalized = normalizeRoomCode(raw.code);
  if (!normalized || !raw.wsPath.startsWith('/')) return null;
  const mode = isCoopRoomMode(raw.mode) ? raw.mode : undefined;
  return mode
    ? { code: normalized, wsPath: raw.wsPath, mode }
    : { code: normalized, wsPath: raw.wsPath };
}
