/**
 * 2–8P Co-Op — Shared Wire Protocol & Runtime Validators.
 * Pure TypeScript shared by Expo/RN/Web client (`src/coop/**`) and Cloudflare DO (`workers/coop-room/**`).
 */
import {
  SYNERGY_ATTR_IDS, createEmptySynergyCounters, isSynergyAttrId, normalizeSynergyId, type SynergyAttrId, type SynergyCounters,
} from './synergyIds';
import {
  CANONICAL_FIGHTER_LIST, CANONICAL_FIGHTER_SET, normalizeCanonicalFighterName,
  type CanonicalFighterName,
} from '../utils/fighterRoster';

export const COOP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const COOP_CODE_LENGTH = 4;
export const COOP_MAX_PLAYERS = 8;
export const COOP_PLAYER_PALETTE = [
  '#F5B800', '#16AA98', '#EC4899', '#8B5CF6', '#F97316', '#38BDF8', '#84CC16', '#EF4444',
] as const;

export const COOP_CAGE_RESCUE_SETS = 3;
export const COOP_REVIVE_HEARTS = 1;
export const COOP_MIN_BOSS_HP = 50;
export const COOP_MAX_SINGLE_HIT_DAMAGE = 1_000_000_000_000;
export const COOP_MAX_BOSS_HP = 1_000_000_000_000_000;
export const COOP_MAX_FIGHT_TIMER_SEC = 900;
export const COOP_MAX_FIGHT_TIMER_MS = COOP_MAX_FIGHT_TIMER_SEC * 1000;
export const COOP_MAX_CUMULATIVE_TIME_BONUS_MS = 120_000;
export const COOP_MAX_GIFT_WEAPON_LEVEL = 5;
export const COOP_MAX_GIFT_HEAL_AMOUNT = 4;
export const COOP_RECONNECT_GRACE_MS = 60_000;
export const COOP_ROOM_IDLE_TTL_MS = 30 * 60 * 1000;
export const COOP_DEFAULT_MAX_HEARTS = 5;
export const COOP_LAB_MAX_HINTS = 5;
export const COOP_CHRONO_CYCLE_MS = 22_000;
export const COOP_CHRONO_FAST_MS = 14_000;
export const COOP_CHRONO_FREEZE_MS = 8_000;
export const COOP_VICEROY_QUILL_BURST_PCT = 0.10;

export const COOP_REQUIRED_TRAIT_IDS = ['color', 'shape', 'number', 'shading'] as const;
export type CoopRequiredTrait = (typeof COOP_REQUIRED_TRAIT_IDS)[number];
export const COOP_FIGHTER_REQUIRED_TRAIT: Readonly<Partial<Record<CoopFighterName, CoopRequiredTrait>>> = {
  'Emperor Penguin': 'color',
  'Ember Tiger': 'color',
  'Chill Capybara': 'shape',
};
export const COOP_CAGE_REASONS = ['hearts', 'lethal_trap'] as const;
export type CoopCageReason = (typeof COOP_CAGE_REASONS)[number];
export type CoopChronoPhase = 'fast' | 'freeze';

export interface CoopChronoState {
  cycleMs: number;
  phase: CoopChronoPhase;
  epochMs: number;
  phaseRemainingMs: number;
}

export interface CoopWeaponSlotState {
  uid: string;
  id: string;
  level?: number;
  evolvedBranch?: 'A' | 'B';
  unionPartnerId?: string;
  unionId?: string;
  unionName?: string;
}

export const COOP_ROOM_MODES = ['summit', 'adventure', 'lab'] as const;
export type CoopRoomMode = (typeof COOP_ROOM_MODES)[number];
export const COOP_FIGHTER_NAMES = CANONICAL_FIGHTER_LIST;
export type CoopFighterName = CanonicalFighterName;
export const COOP_THEME_PACK_IDS = ['pyro_blasts', 'webs_echoes', 'board_gambles', 'tempo_clarity', 'tricks_bounty', 'shield_bastion'] as const;
export type CoopThemePackId = (typeof COOP_THEME_PACK_IDS)[number];
export const COOP_SYNERGY_ATTR_IDS = SYNERGY_ATTR_IDS;
export type CoopSynergyAttrId = SynergyAttrId;
export type CoopSynergyCounters = SynergyCounters;
export const COOP_PHASES = ['lobby', 'map', 'preview', 'fight', 'reward', 'shop', 'campfire', 'event', 'treasure', 'act_clear', 'victory', 'defeat'] as const;
export type CoopPhase = (typeof COOP_PHASES)[number];
export const COOP_NODE_KINDS = ['skirmish', 'elite', 'shop', 'campfire', 'event', 'treasure', 'boss'] as const;
export type CoopNodeKind = (typeof COOP_NODE_KINDS)[number];
export type CoopRole = 'host' | 'guest';
export const COOP_PARRY_PHASES = ['calm', 'windup'] as const;
export type CoopParryPhase = (typeof COOP_PARRY_PHASES)[number];
export const COOP_GIFT_KINDS = ['wild_card', 'heal', 'cleanse', 'shop_gift'] as const;
export type CoopGiftKind = (typeof COOP_GIFT_KINDS)[number];
export const COOP_EMOTE_KINDS = ['cheer', 'nice', 'parry', 'help', 'gift', 'ready'] as const;
export type CoopEmoteKind = (typeof COOP_EMOTE_KINDS)[number];
export type CoopErrorCode = 'INVALID_MESSAGE' | 'ROOM_FULL' | 'NOT_HOST' | 'NOT_READY' | 'INVALID_PHASE' | 'ROOM_NOT_FOUND' | 'GRACE_EXPIRED' | 'KICKED_BY_HOST' | 'INTERNAL_ERROR';
export const COOP_COSMETIC_SLOTS = ['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop'] as const;
export type CoopCosmeticSlot = (typeof COOP_COSMETIC_SLOTS)[number];
export const COOP_EYE_STYLE_IDS = ['happy_arcs', 'chill_lines', 'diamond_gleam', 'googly_wide', 'star_eyes', 'spiral_swirl', 'plus_cross', 'sleepy_lids', 'target_rings', 'cozy_dots'] as const;
export type CoopWardrobeEyeStyle = 'default' | (typeof COOP_EYE_STYLE_IDS)[number];

export interface CoopShopGiftPayload {
  giftType: 'heal' | 'weapon' | 'forge';
  weaponId?: string; weaponLevel?: number; healAmount?: number; label?: string;
}

export interface CoopWardrobeLoadout {
  hat?: string | null; eyewear?: string | null; neck?: string | null;
  outfit?: string | null; cape?: string | null; prop?: string | null;
  eyeStyle?: CoopWardrobeEyeStyle | null;
  swatches?: Partial<Record<CoopCosmeticSlot, string>>;
  favoriteEmoteId?: string | null;
}

export interface CoopPlayerHighlightStats {
  biggestHit: number; biggestHitSource?: string; fastestSetMs?: number;
  maxCombo: number; maxCleanStreak: number; parries: number; perfectParries: number;
  heals: number; shields: number; rainbows: number; overkillDamage: number;
  mistakes: number; clutchWins: number; evolutionsForged: number;
  topWeaponName?: string; elapsedMs?: number;
}

export interface CoopPlayerBuildState {
  fighter: CoopFighterName; act?: number; floor?: number;
  hearts: number; maxHearts: number; coins: number; startingHints?: number;
  weapons: string[]; weaponLevels: Record<string, number>;
  weaponSlots?: CoopWeaponSlotState[]; evolvedBranches?: Record<string, 'A' | 'B'>;
  weaponStarforge?: Record<string, number>; equippedEvolutions?: Record<string, string>;
  unlockedEvolutions?: string[]; upgrades?: Record<string, number>;
  scalingPassive?: string; extraEvolutionDurationMs?: number; extraEvolutionChargeBonus?: number;
  summitScalingRateMult?: number; summitResonanceMult?: number; summitSlotPower?: number;
  awakenedEvoIds?: string[]; seenEvents?: string[]; seenEnemies?: string[];
  lastChallengeKinds?: string[]; lockedNodeChallenges?: Record<string, unknown>;
  stats?: Record<string, unknown>; phaseState?: Record<string, unknown> | null;
  wardrobe?: CoopWardrobeLoadout; highlights?: CoopPlayerHighlightStats;
}

export interface CoopDamageSourceSummary {
  id: string; name: string; kind: 'weapon' | 'passive' | 'skill' | 'evolution' | 'set' | 'bonus';
  weaponId?: string; icon: string; color: string;
  totalDamage: number; share: number; hits: number; biggestHit: number; cumulative: number[];
}

export interface CoopDamageStoryPoint {
  tMs: number; label: string; totalCumulative: number; stepDamage: number;
  peakSourceId: string | null; callout?: string;
}

export interface CoopCrescendoBeat {
  progress: number; pointIndex: number; sourceId: string; weaponId?: string;
  color: string; damage: number; label: string;
}

export interface CoopPlayerDamageBreakdown {
  totalDamage: number; durationMs: number; xAxisMode: 'time' | 'floors'; headline: string;
  sources: CoopDamageSourceSummary[]; points: CoopDamageStoryPoint[]; crescendoBeats: CoopCrescendoBeat[];
  weaponLevels?: Record<string, number>; equippedEvolutions?: Record<string, string>;
  unlockedEvolutions?: string[]; highlights?: CoopPlayerHighlightStats; wardrobe?: CoopWardrobeLoadout;
}

export interface CoopPlayerInfo {
  playerId: string; role: CoopRole; name: string; fighter: CoopFighterName;
  ready: boolean; connected: boolean; lastSeenAt: number;
  hearts: number; maxHearts: number; combo: number;
  caged: boolean; rescueProgress: number; rescueNeeded: number;
  votedNodeId: string | null; phaseReady: boolean; spectatingFight?: boolean;
  build?: CoopPlayerBuildState | null; wardrobe?: CoopWardrobeLoadout; highlights?: CoopPlayerHighlightStats;
}

export interface CoopDamageTimelinePoint { tMs: number; byPlayer: Record<string, number> }

export interface CoopFightSnapshot {
  fightId: string; nodeId: string; foeName: string; bossHp: number; bossMaxHp: number;
  waveIndex: number; totalWaves: number; waveMaxHps?: number[]; waveFoeNames?: string[];
  moveLimit?: number; movesExhaustedByPlayer?: Record<string, boolean>; levelId?: string; activeFighterIds?: string[];
  startedAt: number; endedAt?: number; timerSec: number; initialTimerSec?: number; timerRemainingMs?: number; timerUpdatedAt?: number; serverNow?: number; chronoEpochMs?: number;
  parryPhase: CoopParryPhase; parryMsLeft: number; parryDurationMs: number; parryStallsUsed: number;
  parryByPlayer?: Record<string, CoopParryPhase>; boardHasCounter: Record<string, boolean>; fairnessStalled: boolean;
  synergy: CoopSynergyCounters; damageByPlayer: Record<string, number>; damageTimeline?: CoopDamageTimelinePoint[];
  setsByPlayer: Record<string, number>; totalParries: number;
  breakdownByPlayer?: Record<string, CoopPlayerDamageBreakdown>;
  outcome: 'active' | 'victory' | 'defeat'; defeatReason?: 'both_caged' | 'timeout' | 'retreat' | 'out_of_moves';
}

export interface CoopRoomSnapshot {
  code: string; mode?: CoopRoomMode; adventureLevelId?: string | null; phase: CoopPhase;
  createdAt: number; updatedAt: number; seed: number; ascension: number;
  themePacks: CoopThemePackId[]; act: number; floor: number; currentNodeId: string | null;
  players: CoopPlayerInfo[]; mapVotes: Record<string, string | null>; phaseReady: Record<string, boolean>;
  requiredTraits?: CoopRequiredTrait[];
  lockedNodeChallenges?: Record<string, unknown>; fight: CoopFightSnapshot | null; seq: number;
}

export interface CoopCreateRoomResponse { code: string; wsPath: string; mode?: CoopRoomMode }

export type CoopClientMessage =
  | { type: 'JOIN'; playerId: string; name: string; fighter?: CoopFighterName; sessionToken?: string; wardrobe?: CoopWardrobeLoadout; mode?: CoopRoomMode }
  | { type: 'UPDATE_LOBBY'; fighter?: CoopFighterName; name?: string; ascension?: number; seed?: number; themePacks?: CoopThemePackId[]; ready?: boolean; wardrobe?: CoopWardrobeLoadout }
  | { type: 'START_CLIMB'; seed?: number; ascension?: number; themePacks?: CoopThemePackId[] }
  | { type: 'VOTE_NODE'; nodeId: string | null; nodeKind?: CoopNodeKind; nextPhase?: Exclude<CoopPhase, 'lobby' | 'map'>; confirm?: boolean }
  | { type: 'PHASE_READY'; ready: boolean; nextPhase?: CoopPhase; act?: number; floor?: number; force?: boolean }
  | { type: 'CANCEL_PREVIEW' }
  | { type: 'START_FIGHT'; fightId?: string; nodeId: string; foeName: string; bossMaxHp: number; totalWaves?: number; waveMaxHps?: number[]; waveFoeNames?: string[]; moveLimit?: number; levelId?: string; timerSec?: number; parryCooldownMs?: number; parryWindupMs?: number }
  | { type: 'DEAL_DAMAGE'; amount: number; setIndex?: number; combo?: number; isRainbow?: boolean; isPerfect?: boolean; label?: string; waveIndex?: number }
  | { type: 'PARRY_REPORT'; kind: 'parry' | 'perfect' | 'windup_start' | 'windup_expired'; parryPhase?: CoopParryPhase; msLeft?: number; durationMs?: number }
  | { type: 'BOARD_COUNTER_STATUS'; hasCounter: boolean }
  | { type: 'SYNERGY_DELTA'; deltas: Partial<CoopSynergyCounters> }
  | { type: 'PLAYER_HEART_UPDATE'; hearts: number; maxHearts?: number; combo?: number; caged?: boolean; cageReason?: CoopCageReason }
  | { type: 'FIGHT_TIMEOUT' }
  | { type: 'TIME_DELTA'; deltaSec: number }
  | { type: 'SYNC_PLAYER_STATE'; build: CoopPlayerBuildState; lockedNodeId?: string; lockedChallenges?: unknown }
  | { type: 'SUBMIT_FIGHT_BREAKDOWN'; fightId: string; breakdown: CoopPlayerDamageBreakdown }
  | { type: 'SEND_GIFT'; kind: CoopGiftKind; targetPlayerId?: string; shopGift?: CoopShopGiftPayload; label?: string }
  | { type: 'EMOTE'; emote: CoopEmoteKind; text?: string }
  | { type: 'SET_PHASE'; phase: CoopPhase; act?: number; floor?: number; currentNodeId?: string | null }
  | { type: 'REQUEST_SNAPSHOT' }
  | { type: 'SELECT_ADVENTURE_LEVEL'; levelId: string; openPreview?: boolean }
  | { type: 'PLAYER_MOVES_EXHAUSTED'; movesUsed?: number }
  | { type: 'RETURN_TO_ADVENTURE_MAP' }
  | { type: 'LEAVE_FIGHT' }
  | { type: 'KICK_PLAYER'; targetPlayerId: string }
  | { type: 'LEAVE_LOBBY' };

export type CoopServerMessage =
  | { type: 'SNAPSHOT'; snapshot: CoopRoomSnapshot; yourPlayerId: string; sessionToken: string }
  | { type: 'PLAYER_PRESENCE'; player: CoopPlayerInfo; event: 'joined' | 'reconnected' | 'disconnected' | 'updated'; players: CoopPlayerInfo[]; seq: number }
  | { type: 'VOTE_UPDATED'; mapVotes: Record<string, string | null>; seq: number }
  | { type: 'NODE_SELECTED'; nodeId: string; nextPhase: CoopPhase; seq: number }
  | { type: 'PHASE_READY_UPDATED'; phase: CoopPhase; phaseReady: Record<string, boolean>; seq: number }
  | { type: 'PHASE_ADVANCED'; fromPhase: CoopPhase; toPhase: CoopPhase; act: number; floor: number; seq: number }
  | { type: 'FIGHT_STARTED'; fight: CoopFightSnapshot; seq: number }
  | { type: 'BOSS_DAMAGED'; fromPlayerId: string; amount: number; bossHp: number; bossMaxHp: number; combo?: number; isRainbow?: boolean; isPerfect?: boolean; label?: string; lethal: boolean; seq: number }
  | { type: 'PARRY_SYNC'; fromPlayerId?: string; kind?: 'parry' | 'perfect' | 'windup_start' | 'windup_expired' | 'counter_status'; parryPhase: CoopParryPhase; parryMsLeft: number; parryDurationMs: number; fairnessStalled: boolean; parryStallsUsed: number; boardHasCounter: Record<string, boolean>; parryByPlayer?: Record<string, CoopParryPhase>; playerSpecific?: boolean; totalParries: number; seq: number }
  | { type: 'TIME_SYNC'; timerRemainingMs: number; timerSec: number; serverNow: number; fightStartedAt?: number; chronoEpochMs?: number; deltaSec?: number; fromPlayerId?: string; seq: number }
  | { type: 'FIGHT_BREAKDOWN_UPDATED'; fightId: string; playerId: string; breakdown: CoopPlayerDamageBreakdown; seq: number }
  | { type: 'SYNERGY_SYNC'; fromPlayerId: string; deltas: Partial<CoopSynergyCounters>; synergy: CoopSynergyCounters; seq: number }
  | { type: 'PLAYER_CAGED'; playerId: string; rescueProgress: number; rescueNeeded: number; reason?: CoopCageReason; seq: number }
  | { type: 'PLAYER_RESCUE_PROGRESS'; playerId: string; rescuerPlayerId: string; rescueProgress: number; rescueNeeded: number; seq: number }
  | { type: 'PLAYER_REVIVED'; playerId: string; rescuerPlayerId?: string; hearts: number; reason: 'ally_sets' | 'ally_parry' | 'fight_won'; seq: number }
  | { type: 'GIFT_RECEIVED'; fromPlayerId: string; toPlayerId: string; kind: CoopGiftKind; shopGift?: CoopShopGiftPayload; label?: string; seq: number }
  | { type: 'EMOTE_RECEIVED'; fromPlayerId: string; emote: CoopEmoteKind; text?: string; sentAt: number; seq: number }
  | { type: 'WAVE_ADVANCED'; waveIndex: number; totalWaves: number; foeName: string; bossHp: number; bossMaxHp: number; seq: number }
  | { type: 'PLAYER_MOVES_EXHAUSTED_SYNC'; playerId: string; movesExhaustedByPlayer: Record<string, boolean>; seq: number }
  | { type: 'ADVENTURE_LEVEL_SELECTED'; levelId: string; phase: CoopPhase; seq: number }
  | { type: 'FIGHT_ENDED'; outcome: 'victory' | 'defeat'; reason?: 'boss_ko' | 'both_caged' | 'timeout' | 'retreat' | 'out_of_moves'; fight: CoopFightSnapshot; nextPhase: CoopPhase; seq: number }
  | { type: 'ERROR'; code: CoopErrorCode; message: string };

// ─── Pure Helpers & Runtime Validators ────────────────────────────────────────

const ROOM_MODE_SET: ReadonlySet<string> = new Set(COOP_ROOM_MODES);
const FIGHTER_SET: ReadonlySet<string> = CANONICAL_FIGHTER_SET;
const THEME_PACK_SET: ReadonlySet<string> = new Set(COOP_THEME_PACK_IDS);
const PHASE_SET: ReadonlySet<string> = new Set(COOP_PHASES);
const NODE_KIND_SET: ReadonlySet<string> = new Set(COOP_NODE_KINDS);
const PARRY_PHASE_SET: ReadonlySet<string> = new Set(COOP_PARRY_PHASES);
const GIFT_KIND_SET: ReadonlySet<string> = new Set(COOP_GIFT_KINDS);
const EMOTE_KIND_SET: ReadonlySet<string> = new Set(COOP_EMOTE_KINDS);
const EYE_STYLE_SET: ReadonlySet<string> = new Set(COOP_EYE_STYLE_IDS);
const REQUIRED_TRAIT_SET: ReadonlySet<string> = new Set(COOP_REQUIRED_TRAIT_IDS);
const CAGE_REASON_SET: ReadonlySet<string> = new Set(COOP_CAGE_REASONS);
const DAMAGE_SOURCE_KINDS: ReadonlySet<string> = new Set(['weapon', 'passive', 'skill', 'evolution', 'set', 'bonus']);
const PRESENCE_EVENTS: ReadonlySet<string> = new Set(['joined', 'reconnected', 'disconnected', 'updated']);
const REVIVE_REASONS: ReadonlySet<string> = new Set(['ally_sets', 'ally_parry', 'fight_won']);
const PARRY_REPORT_KINDS: ReadonlySet<string> = new Set(['parry', 'perfect', 'windup_start', 'windup_expired']);
const BARRIER_MAP_PHASES: ReadonlySet<CoopPhase> = new Set(['reward', 'shop', 'campfire', 'event', 'treasure', 'act_clear']);

export { createEmptySynergyCounters };

export function generateRoomCode(randomBytes?: Uint8Array): string {
  const bytes = randomBytes && randomBytes.length >= COOP_CODE_LENGTH ? randomBytes : (() => {
    const arr = new Uint8Array(COOP_CODE_LENGTH);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(arr);
    else for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    return arr;
  })();
  let out = '';
  for (let i = 0; i < COOP_CODE_LENGTH; i++) out += COOP_CODE_ALPHABET[bytes[i] % COOP_CODE_ALPHABET.length];
  return out;
}

export const isStrictRoomCode = (raw: string): boolean => /^[A-HJ-NP-Z2-9]{4}$/.test(raw);
export function normalizeRoomCode(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return cleaned.length === COOP_CODE_LENGTH && isStrictRoomCode(cleaned) ? cleaned : null;
}

export const isCoopRoomMode = (v: unknown): v is CoopRoomMode => typeof v === 'string' && ROOM_MODE_SET.has(v);
export const isCoopFighterName = (v: unknown): v is CoopFighterName => typeof v === 'string' && FIGHTER_SET.has(v);
export const normalizeCoopFighterName = (v: unknown): CoopFighterName | undefined => normalizeCanonicalFighterName(v);
export function parseWireFighterName(v: unknown): CoopFighterName | undefined {
  const norm = normalizeCanonicalFighterName(v);
  if (norm) return norm;
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return /^[A-Za-z][A-Za-z0-9 '.-]{1,31}$/.test(t) ? (t as CoopFighterName) : undefined;
}
export const isCoopThemePackId = (v: unknown): v is CoopThemePackId => typeof v === 'string' && THEME_PACK_SET.has(v);
export const isCoopSynergyAttrId = (v: unknown): v is CoopSynergyAttrId => isSynergyAttrId(v);
export const isCoopPhase = (v: unknown): v is CoopPhase => typeof v === 'string' && PHASE_SET.has(v);
export const isCoopNodeKind = (v: unknown): v is CoopNodeKind => typeof v === 'string' && NODE_KIND_SET.has(v);
export const isCoopParryPhase = (v: unknown): v is CoopParryPhase => typeof v === 'string' && PARRY_PHASE_SET.has(v);
export const isCoopGiftKind = (v: unknown): v is CoopGiftKind => typeof v === 'string' && GIFT_KIND_SET.has(v);
export const isCoopEmoteKind = (v: unknown): v is CoopEmoteKind => typeof v === 'string' && EMOTE_KIND_SET.has(v);
export const isCoopRequiredTrait = (v: unknown): v is CoopRequiredTrait => typeof v === 'string' && REQUIRED_TRAIT_SET.has(v);
export const isCoopCageReason = (v: unknown): v is CoopCageReason => typeof v === 'string' && CAGE_REASON_SET.has(v);

/** Union of party hero trait anchors (max 2, canonical order) so Co-Op randomized floors never brick any ally. */
export function computeCoopPartyRequiredTraits(fighters: readonly string[]): CoopRequiredTrait[] {
  const found = new Set<CoopRequiredTrait>();
  for (const raw of fighters) {
    const norm = normalizeCoopFighterName(raw);
    const trait = norm ? COOP_FIGHTER_REQUIRED_TRAIT[norm] : undefined;
    if (trait) found.add(trait);
  }
  return COOP_REQUIRED_TRAIT_IDS.filter(t => found.has(t)).slice(0, 2);
}

/** Deterministic 22s Chrono-Architect Zero server-epoch cycle (`(serverNow - startedAt) % 22000`). */
export function computeCoopChronoState(startedAt: number, serverNow: number): CoopChronoState {
  const elapsedMs = Number.isFinite(startedAt) && Number.isFinite(serverNow)
    ? Math.max(0, Math.floor(serverNow - startedAt))
    : 0;
  const epochMs = ((elapsedMs % COOP_CHRONO_CYCLE_MS) + COOP_CHRONO_CYCLE_MS) % COOP_CHRONO_CYCLE_MS;
  if (epochMs < COOP_CHRONO_FAST_MS) {
    return { cycleMs: COOP_CHRONO_CYCLE_MS, phase: 'fast', epochMs, phaseRemainingMs: COOP_CHRONO_FAST_MS - epochMs };
  }
  return { cycleMs: COOP_CHRONO_CYCLE_MS, phase: 'freeze', epochMs, phaseRemainingMs: COOP_CHRONO_CYCLE_MS - epochMs };
}

/** Co-Op Viceroy Quill-Star burst scaling (`round(0.10 * maxHealth / partySize)`). */
export function computeCoopViceroyQuillBurst(bossMaxHp: number, partySize: number): number {
  if (!Number.isFinite(bossMaxHp) || bossMaxHp <= 0) return 0;
  const party = Number.isFinite(partySize) ? Math.max(1, Math.round(partySize)) : 1;
  return Math.round((COOP_VICEROY_QUILL_BURST_PCT * bossMaxHp) / party);
}

/** Scales per-player time deltas (`Clock Thief`, `Time Crystal`, `Sleepy Sloth`) by `partySize` to 0.1s precision. */
export function scaleCoopPartyTimeDelta(deltaSec: number, partySize: number): number {
  if (!Number.isFinite(deltaSec) || deltaSec === 0) return 0;
  const party = Number.isFinite(partySize) ? Math.max(1, Math.round(partySize)) : 1;
  return Math.round((deltaSec / party) * 10) / 10;
}

const NODE_KIND_PHASE: Partial<Record<CoopNodeKind, Exclude<CoopPhase, 'lobby' | 'map'>>> = {
  shop: 'shop', campfire: 'campfire', event: 'event', treasure: 'treasure',
};
export const mapNodeKindToPhase = (kind?: CoopNodeKind): Exclude<CoopPhase, 'lobby' | 'map'> => (kind && NODE_KIND_PHASE[kind]) ?? 'preview';
export const defaultNextPhaseAfterBarrier = (phase: CoopPhase): CoopPhase =>
  phase === 'preview' ? 'fight' : BARRIER_MAP_PHASES.has(phase) ? 'map' : phase;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isNonNeg = (v: unknown): v is number => isFiniteNum(v) && v >= 0;
const isPos = (v: unknown): v is number => isFiniteNum(v) && v > 0;
const isNonEmptyStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const clampInt = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, Math.round(v)));
const optInt = (v: unknown, min: number, max: number): number | undefined => (isFiniteNum(v) ? clampInt(v, min, max) : undefined);
const round10 = (v: number): number => Math.max(0, Math.round(v * 10) / 10);
const parseSeed = (v: unknown): number | undefined => (isPos(v) ? (Math.floor(v) & 0x7fffffff || 1) : undefined);
const tryJsonStringify = (v: unknown): string | null => { try { const s = JSON.stringify(v); return typeof s === 'string' ? s : null; } catch { return null; } };
const sanitizeStr = (v: unknown, maxLen: number): string | undefined => { if (typeof v !== 'string') return undefined; const t = v.trim(); return t ? t.slice(0, maxLen) : undefined; };
const parseJsonObject = (raw: unknown): Record<string, unknown> | null => {
  let obj: unknown = raw;
  if (typeof raw === 'string') { try { obj = JSON.parse(raw); } catch { return null; } }
  return isRecord(obj) ? obj : null;
};

function parseSynergyDeltas(raw: unknown): Partial<CoopSynergyCounters> | null {
  if (!isRecord(raw)) return null;
  const out: Partial<CoopSynergyCounters> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    const attr = normalizeSynergyId(k);
    if (!attr || !isFiniteNum(v)) continue;
    const clamped = clampInt(v, 0, 500);
    if (clamped > 0) { out[attr] = Math.min(500, (out[attr] ?? 0) + clamped); count += 1; }
  }
  return count > 0 ? out : null;
}

function parseNumberRecord(raw: unknown, maxKeys: number, min: number, max: number): Record<string, number> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= maxKeys) break;
    const key = sanitizeStr(k, 64);
    if (!key || !isFiniteNum(v)) continue;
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
    const key = sanitizeStr(k, 64);
    const val = sanitizeStr(v, maxValLen);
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
    const s = sanitizeStr(item, maxLen);
    if (s) out.push(s);
  }
  return out;
}

export function parseWardrobeLoadout(raw: unknown): CoopWardrobeLoadout | undefined {
  if (!isRecord(raw)) return undefined;
  const out: CoopWardrobeLoadout = {};
  let hasField = false;
  for (const slot of COOP_COSMETIC_SLOTS) {
    const val = raw[slot];
    if (val === null) { out[slot] = null; hasField = true; }
    else { const c = sanitizeStr(val, 64); if (c) { out[slot] = c; hasField = true; } }
  }
  if (typeof raw.eyeStyle === 'string') {
    const t = raw.eyeStyle.trim();
    if (t === 'default' || EYE_STYLE_SET.has(t)) { out.eyeStyle = t as CoopWardrobeEyeStyle; hasField = true; }
  } else if (raw.eyeStyle === null) { out.eyeStyle = 'default'; hasField = true; }
  if (isRecord(raw.swatches)) {
    const swatches: Partial<Record<CoopCosmeticSlot, string>> = {};
    let n = 0;
    for (const slot of COOP_COSMETIC_SLOTS) {
      const sw = sanitizeStr(raw.swatches[slot], 64);
      if (sw && out[slot]) { swatches[slot] = sw; n += 1; }
    }
    if (n > 0) { out.swatches = swatches; hasField = true; }
  }
  if (raw.favoriteEmoteId === null) { out.favoriteEmoteId = null; hasField = true; }
  else { const e = sanitizeStr(raw.favoriteEmoteId, 64); if (e) { out.favoriteEmoteId = e; hasField = true; } }
  return hasField ? out : undefined;
}

const clampHl = (v: unknown, max: number): number => (isFiniteNum(v) ? clampInt(v, 0, max) : 0);

export function parsePlayerHighlightStats(raw: unknown): CoopPlayerHighlightStats | undefined {
  if (!isRecord(raw)) return undefined;
  const biggestHitSource = sanitizeStr(raw.biggestHitSource, 80);
  const topWeaponName = sanitizeStr(raw.topWeaponName, 80);
  return {
    biggestHit: clampHl(raw.biggestHit, COOP_MAX_BOSS_HP), maxCombo: clampHl(raw.maxCombo, 9999),
    maxCleanStreak: clampHl(raw.maxCleanStreak, 9999), parries: clampHl(raw.parries, 9999),
    perfectParries: clampHl(raw.perfectParries, 9999), heals: clampHl(raw.heals, 9999),
    shields: clampHl(raw.shields, 9999), rainbows: clampHl(raw.rainbows, 9999),
    overkillDamage: clampHl(raw.overkillDamage, COOP_MAX_BOSS_HP), mistakes: clampHl(raw.mistakes, 9999),
    clutchWins: clampHl(raw.clutchWins, 999), evolutionsForged: clampHl(raw.evolutionsForged, 999),
    ...(biggestHitSource ? { biggestHitSource } : {}),
    ...(isPos(raw.fastestSetMs) ? { fastestSetMs: clampInt(raw.fastestSetMs, 50, 600_000) } : {}),
    ...(topWeaponName ? { topWeaponName } : {}),
    ...(isNonNeg(raw.elapsedMs) ? { elapsedMs: clampInt(raw.elapsedMs, 0, 86_400_000) } : {}),
  };
}

function parseBoundedJsonRecord(v: unknown, maxBytes: number): { ok: true; value?: Record<string, unknown> } | { ok: false } {
  if (!isRecord(v)) return { ok: true };
  const s = tryJsonStringify(v);
  return s === null ? { ok: false } : { ok: true, value: s.length <= maxBytes ? v : undefined };
}

function parseWeaponSlots(raw: unknown): CoopWeaponSlotState[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: CoopWeaponSlotState[] = [];
  for (const item of raw) {
    if (out.length >= 16) break;
    if (!isRecord(item)) continue;
    const uid = sanitizeStr(item.uid, 64);
    const id = sanitizeStr(item.id, 64);
    if (!uid || !id) continue;
    const level = typeof item.level === 'number' && Number.isFinite(item.level) ? Math.max(1, Math.min(5, Math.round(item.level))) : undefined;
    const evolvedBranch = item.evolvedBranch === 'A' || item.evolvedBranch === 'B' ? item.evolvedBranch : undefined;
    const unionPartnerId = sanitizeStr(item.unionPartnerId, 64);
    const unionId = sanitizeStr(item.unionId, 80);
    const unionName = sanitizeStr(item.unionName, 80);
    out.push({
      uid, id,
      ...(level ? { level } : {}),
      ...(evolvedBranch ? { evolvedBranch } : {}),
      ...(unionPartnerId ? { unionPartnerId } : {}),
      ...(unionId ? { unionId } : {}),
      ...(unionName ? { unionName } : {}),
    });
  }
  return out;
}

function parseEvolvedBranches(raw: unknown): Record<string, 'A' | 'B'> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, 'A' | 'B'> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 16) break;
    const key = sanitizeStr(k, 64);
    if (!key || (v !== 'A' && v !== 'B')) continue;
    out[key] = v;
    count += 1;
  }
  return count > 0 ? out : undefined;
}

function parsePlayerBuildState(raw: unknown): CoopPlayerBuildState | null {
  if (!isRecord(raw)) return null;
  const fighter = parseWireFighterName(raw.fighter);
  if (!fighter) return null;
  const maxHearts = optInt(raw.maxHearts, 1, 50) ?? COOP_DEFAULT_MAX_HEARTS;
  const hearts = Math.min(maxHearts, optInt(raw.hearts, 0, 50) ?? COOP_DEFAULT_MAX_HEARTS);
  const locked = parseBoundedJsonRecord(raw.lockedNodeChallenges, 16_000);
  const stats = parseBoundedJsonRecord(raw.stats, 16_000);
  const phaseState = raw.phaseState === null ? { ok: true as const, value: null } : parseBoundedJsonRecord(raw.phaseState, 24_000);
  if (!locked.ok || !stats.ok || !phaseState.ok) return null;

  const weaponSlots = parseWeaponSlots(raw.weaponSlots);
  const evolvedBranches = parseEvolvedBranches(raw.evolvedBranches);
  const weaponStarforge = parseNumberRecord(raw.weaponStarforge, 16, 0, 99);
  const equippedEvolutions = parseStringRecord(raw.equippedEvolutions, 16, 80);
  const upgrades = parseNumberRecord(raw.upgrades, 128, 0, 99);
  const scalingPassive = sanitizeStr(raw.scalingPassive, 80);
  const wardrobe = parseWardrobeLoadout(raw.wardrobe);
  const highlights = parsePlayerHighlightStats(raw.highlights);

  return {
    fighter, hearts, maxHearts, coins: optInt(raw.coins, 0, 1_000_000) ?? 0,
    weapons: parseStringArray(raw.weapons, 16, 64),
    weaponLevels: parseNumberRecord(raw.weaponLevels, 16, 1, 20) ?? {},
    ...(weaponSlots ? { weaponSlots } : {}),
    ...(evolvedBranches ? { evolvedBranches } : {}),
    ...(isFiniteNum(raw.act) ? { act: clampInt(raw.act, 1, 99) } : {}),
    ...(isFiniteNum(raw.floor) ? { floor: clampInt(raw.floor, 0, 999) } : {}),
    ...(isFiniteNum(raw.startingHints) ? { startingHints: clampInt(raw.startingHints, 0, 50) } : {}),
    ...(weaponStarforge ? { weaponStarforge } : {}),
    ...(equippedEvolutions ? { equippedEvolutions } : {}),
    ...(Array.isArray(raw.unlockedEvolutions) ? { unlockedEvolutions: parseStringArray(raw.unlockedEvolutions, 240, 80) } : {}),
    ...(upgrades ? { upgrades } : {}),
    ...(scalingPassive ? { scalingPassive } : {}),
    ...(isFiniteNum(raw.extraEvolutionDurationMs) ? { extraEvolutionDurationMs: clampInt(raw.extraEvolutionDurationMs, 0, 120_000) } : {}),
    ...(isFiniteNum(raw.extraEvolutionChargeBonus) ? { extraEvolutionChargeBonus: clampInt(raw.extraEvolutionChargeBonus, 0, 50) } : {}),
    ...(isFiniteNum(raw.summitScalingRateMult) ? { summitScalingRateMult: Math.max(0.5, Math.min(1000, Math.round(raw.summitScalingRateMult * 1000) / 1000)) } : {}),
    ...(isFiniteNum(raw.summitResonanceMult) ? { summitResonanceMult: Math.max(0.5, Math.min(1000, Math.round(raw.summitResonanceMult * 1000) / 1000)) } : {}),
    ...(isFiniteNum(raw.summitSlotPower) ? { summitSlotPower: clampInt(raw.summitSlotPower, 0, 1000) } : {}),
    ...(Array.isArray(raw.awakenedEvoIds) ? { awakenedEvoIds: parseStringArray(raw.awakenedEvoIds, 240, 80) } : {}),
    ...(Array.isArray(raw.seenEvents) ? { seenEvents: parseStringArray(raw.seenEvents, 64, 64) } : {}),
    ...(Array.isArray(raw.seenEnemies) ? { seenEnemies: parseStringArray(raw.seenEnemies, 120, 64) } : {}),
    ...(Array.isArray(raw.lastChallengeKinds) ? { lastChallengeKinds: parseStringArray(raw.lastChallengeKinds, 16, 48) } : {}),
    ...(locked.value ? { lockedNodeChallenges: locked.value } : {}),
    ...(stats.value ? { stats: stats.value } : {}),
    ...(phaseState.value !== undefined ? { phaseState: phaseState.value } : {}),
    ...(wardrobe ? { wardrobe } : {}),
    ...(highlights ? { highlights } : {}),
  };
}

function parseDamageBreakdown(raw: unknown): CoopPlayerDamageBreakdown | null {
  if (!isRecord(raw) || !isNonNeg(raw.totalDamage)) return null;
  const sources: CoopDamageSourceSummary[] = [];
  if (Array.isArray(raw.sources)) {
    for (const s of raw.sources.slice(0, 24)) {
      if (!isRecord(s) || !isFiniteNum(s.totalDamage)) continue;
      const id = sanitizeStr(s.id, 80), name = sanitizeStr(s.name, 80);
      if (!id || !name) continue;
      const weaponId = sanitizeStr(s.weaponId, 64);
      sources.push({
        id, name, kind: typeof s.kind === 'string' && DAMAGE_SOURCE_KINDS.has(s.kind) ? (s.kind as CoopDamageSourceSummary['kind']) : 'bonus',
        ...(weaponId ? { weaponId } : {}),
        icon: sanitizeStr(s.icon, 80) ?? 'lorc/crossed-swords', color: sanitizeStr(s.color, 24) ?? '#F5B800',
        totalDamage: round10(s.totalDamage), share: isFiniteNum(s.share) ? Math.max(0, Math.min(1, s.share)) : 0,
        hits: isFiniteNum(s.hits) ? Math.max(0, Math.round(s.hits)) : 0,
        biggestHit: isFiniteNum(s.biggestHit) ? round10(s.biggestHit) : 0,
        cumulative: Array.isArray(s.cumulative) ? s.cumulative.slice(0, 80).map(v => (isFiniteNum(v) ? round10(v) : 0)) : [],
      });
    }
  }
  const points: CoopDamageStoryPoint[] = [];
  if (Array.isArray(raw.points)) {
    for (const pt of raw.points.slice(0, 80)) {
      if (!isRecord(pt) || !isFiniteNum(pt.tMs)) continue;
      const callout = sanitizeStr(pt.callout, 64);
      points.push({
        tMs: Math.max(0, Math.round(pt.tMs)), label: sanitizeStr(pt.label, 24) ?? '',
        totalCumulative: isFiniteNum(pt.totalCumulative) ? round10(pt.totalCumulative) : 0,
        stepDamage: isFiniteNum(pt.stepDamage) ? round10(pt.stepDamage) : 0,
        peakSourceId: pt.peakSourceId === null ? null : sanitizeStr(pt.peakSourceId, 80) ?? null,
        ...(callout ? { callout } : {}),
      });
    }
  }
  const crescendoBeats: CoopCrescendoBeat[] = [];
  if (Array.isArray(raw.crescendoBeats)) {
    for (const b of raw.crescendoBeats.slice(0, 12)) {
      if (!isRecord(b) || !isFiniteNum(b.progress)) continue;
      const sourceId = sanitizeStr(b.sourceId, 80);
      if (!sourceId) continue;
      const weaponId = sanitizeStr(b.weaponId, 64);
      crescendoBeats.push({
        progress: Math.max(0, Math.min(1, b.progress)),
        pointIndex: isFiniteNum(b.pointIndex) ? Math.max(0, Math.round(b.pointIndex)) : 0,
        sourceId, ...(weaponId ? { weaponId } : {}),
        color: sanitizeStr(b.color, 24) ?? '#F5B800',
        damage: isFiniteNum(b.damage) ? round10(b.damage) : 0,
        label: sanitizeStr(b.label, 80) ?? '',
      });
    }
  }
  const weaponLevels = parseNumberRecord(raw.weaponLevels, 12, 1, 20);
  const equippedEvolutions = parseStringRecord(raw.equippedEvolutions, 12, 80);
  const unlockedEvolutions = Array.isArray(raw.unlockedEvolutions) ? parseStringArray(raw.unlockedEvolutions, 240, 80) : undefined;
  const highlights = parsePlayerHighlightStats(raw.highlights);
  const wardrobe = parseWardrobeLoadout(raw.wardrobe);

  return {
    totalDamage: round10(raw.totalDamage), durationMs: optInt(raw.durationMs, 1000, 3_600_000) ?? 1000,
    xAxisMode: raw.xAxisMode === 'floors' ? 'floors' : 'time',
    headline: sanitizeStr(raw.headline, 180) ?? 'Battle complete.',
    sources, points, crescendoBeats,
    ...(weaponLevels ? { weaponLevels } : {}), ...(equippedEvolutions ? { equippedEvolutions } : {}),
    ...(unlockedEvolutions ? { unlockedEvolutions } : {}), ...(highlights ? { highlights } : {}), ...(wardrobe ? { wardrobe } : {}),
  };
}

function parseShopGiftPayload(raw: unknown): CoopShopGiftPayload | undefined {
  if (!isRecord(raw) || (raw.giftType !== 'heal' && raw.giftType !== 'weapon' && raw.giftType !== 'forge')) return undefined;
  const weaponId = sanitizeStr(raw.weaponId, 64), label = sanitizeStr(raw.label, 80);
  return {
    giftType: raw.giftType,
    ...(weaponId ? { weaponId } : {}),
    ...(isFiniteNum(raw.weaponLevel) ? { weaponLevel: clampInt(raw.weaponLevel, 1, COOP_MAX_GIFT_WEAPON_LEVEL) } : {}),
    ...(isFiniteNum(raw.healAmount) ? { healAmount: clampInt(raw.healAmount, 1, COOP_MAX_GIFT_HEAL_AMOUNT) } : {}),
    ...(label ? { label } : {}),
  };
}

/** Validate and normalize an incoming Client -> Server message. */
export function parseClientMessage(raw: unknown): CoopClientMessage | null {
  const obj = parseJsonObject(raw);
  if (!obj || typeof obj.type !== 'string') return null;

  switch (obj.type) {
    case 'JOIN': {
      const playerId = sanitizeStr(obj.playerId, 64), name = sanitizeStr(obj.name, 32);
      if (!playerId || !name) return null;
      const fighter = parseWireFighterName(obj.fighter), sessionToken = sanitizeStr(obj.sessionToken, 128), wardrobe = parseWardrobeLoadout(obj.wardrobe);
      return {
        type: 'JOIN', playerId, name, ...(fighter ? { fighter } : {}), ...(sessionToken ? { sessionToken } : {}),
        ...(wardrobe ? { wardrobe } : {}), ...(isCoopRoomMode(obj.mode) ? { mode: obj.mode } : {}),
      };
    }
    case 'UPDATE_LOBBY': {
      const fighter = parseWireFighterName(obj.fighter), name = sanitizeStr(obj.name, 32);
      const ascension = optInt(obj.ascension, 0, 20), seed = parseSeed(obj.seed), wardrobe = parseWardrobeLoadout(obj.wardrobe);
      return {
        type: 'UPDATE_LOBBY', ...(fighter ? { fighter } : {}), ...(name ? { name } : {}),
        ...(ascension !== undefined ? { ascension } : {}), ...(seed !== undefined ? { seed } : {}),
        ...(Array.isArray(obj.themePacks) ? { themePacks: obj.themePacks.filter(isCoopThemePackId).slice(0, 3) } : {}),
        ...(typeof obj.ready === 'boolean' ? { ready: obj.ready } : {}), ...(wardrobe ? { wardrobe } : {}),
      };
    }
    case 'START_CLIMB': {
      const seed = parseSeed(obj.seed), ascension = optInt(obj.ascension, 0, 20);
      return {
        type: 'START_CLIMB', ...(seed !== undefined ? { seed } : {}), ...(ascension !== undefined ? { ascension } : {}),
        ...(Array.isArray(obj.themePacks) ? { themePacks: obj.themePacks.filter(isCoopThemePackId).slice(0, 3) } : {}),
      };
    }
    case 'VOTE_NODE': {
      let nodeId: string | null = null;
      if (obj.nodeId !== null && obj.nodeId !== undefined) {
        const parsed = sanitizeStr(obj.nodeId, 64);
        if (!parsed) return null;
        nodeId = parsed;
      }
      if (obj.nextPhase !== undefined && (!isCoopPhase(obj.nextPhase) || obj.nextPhase === 'lobby' || obj.nextPhase === 'map')) return null;
      return {
        type: 'VOTE_NODE', nodeId,
        ...(isCoopNodeKind(obj.nodeKind) ? { nodeKind: obj.nodeKind } : {}),
        ...(obj.nextPhase !== undefined ? { nextPhase: obj.nextPhase as Exclude<CoopPhase, 'lobby' | 'map'> } : {}),
        ...(typeof obj.confirm === 'boolean' ? { confirm: obj.confirm } : {}),
      };
    }
    case 'PHASE_READY': {
      if (typeof obj.ready !== 'boolean') return null;
      const act = optInt(obj.act, 1, 99), floor = optInt(obj.floor, 1, 999);
      return {
        type: 'PHASE_READY', ready: obj.ready, ...(isCoopPhase(obj.nextPhase) ? { nextPhase: obj.nextPhase } : {}),
        ...(act !== undefined ? { act } : {}), ...(floor !== undefined ? { floor } : {}),
        ...(typeof obj.force === 'boolean' ? { force: obj.force } : {}),
      };
    }
    case 'CANCEL_PREVIEW': case 'FIGHT_TIMEOUT': case 'REQUEST_SNAPSHOT': case 'RETURN_TO_ADVENTURE_MAP': case 'LEAVE_FIGHT': case 'LEAVE_LOBBY':
      return { type: obj.type };
    case 'START_FIGHT': {
      const nodeId = sanitizeStr(obj.nodeId, 64), foeName = sanitizeStr(obj.foeName, 80);
      if (!nodeId || !foeName || !isPos(obj.bossMaxHp)) return null;
      const fightId = sanitizeStr(obj.fightId, 80), levelId = sanitizeStr(obj.levelId, 64);
      const waveMaxHps = Array.isArray(obj.waveMaxHps) ? obj.waveMaxHps.filter(isPos).slice(0, 20).map(hp => clampInt(hp, 1, COOP_MAX_BOSS_HP)) : [];
      const waveFoeNames = Array.isArray(obj.waveFoeNames) ? parseStringArray(obj.waveFoeNames, 20, 80) : [];
      const timerSec = isFiniteNum(obj.timerSec) ? (Math.round(obj.timerSec) <= 0 ? 0 : clampInt(obj.timerSec, 10, COOP_MAX_FIGHT_TIMER_SEC)) : undefined;
      return {
        type: 'START_FIGHT', nodeId, foeName, bossMaxHp: clampInt(obj.bossMaxHp, 1, COOP_MAX_BOSS_HP),
        ...(fightId ? { fightId } : {}), ...(isFiniteNum(obj.totalWaves) ? { totalWaves: clampInt(obj.totalWaves, 1, 20) } : {}),
        ...(waveMaxHps.length > 0 ? { waveMaxHps } : {}), ...(waveFoeNames.length > 0 ? { waveFoeNames } : {}),
        ...(isPos(obj.moveLimit) ? { moveLimit: clampInt(obj.moveLimit, 1, 999) } : {}),
        ...(levelId ? { levelId } : {}), ...(timerSec !== undefined ? { timerSec } : {}),
        ...(isFiniteNum(obj.parryCooldownMs) ? { parryCooldownMs: clampInt(obj.parryCooldownMs, 500, 60_000) } : {}),
        ...(isFiniteNum(obj.parryWindupMs) ? { parryWindupMs: clampInt(obj.parryWindupMs, 500, 60_000) } : {}),
      };
    }
    case 'DEAL_DAMAGE': {
      if (!isNonNeg(obj.amount)) return null;
      const label = sanitizeStr(obj.label, 80);
      return {
        type: 'DEAL_DAMAGE', amount: clampInt(obj.amount, 0, COOP_MAX_SINGLE_HIT_DAMAGE),
        ...(isFiniteNum(obj.setIndex) ? { setIndex: Math.max(0, Math.round(obj.setIndex)) } : {}),
        ...(isFiniteNum(obj.combo) ? { combo: clampInt(obj.combo, 0, 999) } : {}),
        ...(typeof obj.isRainbow === 'boolean' ? { isRainbow: obj.isRainbow } : {}),
        ...(typeof obj.isPerfect === 'boolean' ? { isPerfect: obj.isPerfect } : {}),
        ...(label ? { label } : {}),
        ...(isFiniteNum(obj.waveIndex) ? { waveIndex: Math.max(0, Math.round(obj.waveIndex)) } : {}),
      };
    }
    case 'PARRY_REPORT': {
      if (typeof obj.kind !== 'string' || !PARRY_REPORT_KINDS.has(obj.kind)) return null;
      return {
        type: 'PARRY_REPORT', kind: obj.kind as Extract<CoopClientMessage, { type: 'PARRY_REPORT' }>['kind'],
        ...(isCoopParryPhase(obj.parryPhase) ? { parryPhase: obj.parryPhase } : {}),
        ...(isFiniteNum(obj.msLeft) ? { msLeft: clampInt(obj.msLeft, 0, 60_000) } : {}),
        ...(isFiniteNum(obj.durationMs) ? { durationMs: clampInt(obj.durationMs, 0, 60_000) } : {}),
      };
    }
    case 'BOARD_COUNTER_STATUS': return typeof obj.hasCounter === 'boolean' ? { type: 'BOARD_COUNTER_STATUS', hasCounter: obj.hasCounter } : null;
    case 'SYNERGY_DELTA': { const deltas = parseSynergyDeltas(obj.deltas); return deltas ? { type: 'SYNERGY_DELTA', deltas } : null; }
    case 'PLAYER_HEART_UPDATE': {
      if (!isFiniteNum(obj.hearts)) return null;
      return {
        type: 'PLAYER_HEART_UPDATE', hearts: clampInt(obj.hearts, 0, 50),
        ...(isFiniteNum(obj.maxHearts) ? { maxHearts: clampInt(obj.maxHearts, 1, 50) } : {}),
        ...(isFiniteNum(obj.combo) ? { combo: clampInt(obj.combo, 0, 999) } : {}),
        ...(typeof obj.caged === 'boolean' ? { caged: obj.caged } : {}),
        ...(isCoopCageReason(obj.cageReason) ? { cageReason: obj.cageReason } : {}),
      };
    }
    case 'TIME_DELTA': {
      if (!isFiniteNum(obj.deltaSec) || obj.deltaSec === 0) return null;
      const clamped = Math.max(-60, Math.min(60, Math.round(obj.deltaSec * 10) / 10));
      return clamped !== 0 ? { type: 'TIME_DELTA', deltaSec: clamped } : null;
    }
    case 'SYNC_PLAYER_STATE': {
      const build = parsePlayerBuildState(obj.build);
      if (!build) return null;
      const lockedNodeId = sanitizeStr(obj.lockedNodeId, 64);
      if (lockedNodeId && obj.lockedChallenges !== undefined) {
        const s = tryJsonStringify(obj.lockedChallenges);
        if (s === null) return null;
        if (s.length <= 8000) return { type: 'SYNC_PLAYER_STATE', build, lockedNodeId, lockedChallenges: obj.lockedChallenges };
      }
      return { type: 'SYNC_PLAYER_STATE', build };
    }
    case 'SUBMIT_FIGHT_BREAKDOWN': {
      const fightId = sanitizeStr(obj.fightId, 80), breakdown = parseDamageBreakdown(obj.breakdown);
      return fightId && breakdown ? { type: 'SUBMIT_FIGHT_BREAKDOWN', fightId, breakdown } : null;
    }
    case 'SEND_GIFT': {
      if (!isCoopGiftKind(obj.kind)) return null;
      const targetPlayerId = sanitizeStr(obj.targetPlayerId, 64), shopGift = parseShopGiftPayload(obj.shopGift), label = sanitizeStr(obj.label, 80);
      return { type: 'SEND_GIFT', kind: obj.kind, ...(targetPlayerId ? { targetPlayerId } : {}), ...(shopGift ? { shopGift } : {}), ...(label ? { label } : {}) };
    }
    case 'EMOTE': {
      if (!isCoopEmoteKind(obj.emote)) return null;
      const text = sanitizeStr(obj.text, 64);
      return { type: 'EMOTE', emote: obj.emote, ...(text ? { text } : {}) };
    }
    case 'SET_PHASE': {
      if (!isCoopPhase(obj.phase)) return null;
      const nodeId = obj.currentNodeId === null ? null : sanitizeStr(obj.currentNodeId, 64);
      return {
        type: 'SET_PHASE', phase: obj.phase,
        ...(isFiniteNum(obj.act) ? { act: clampInt(obj.act, 1, 99) } : {}),
        ...(isFiniteNum(obj.floor) ? { floor: clampInt(obj.floor, 1, 999) } : {}),
        ...(nodeId !== undefined ? { currentNodeId: nodeId } : {}),
      };
    }
    case 'SELECT_ADVENTURE_LEVEL': {
      const levelId = sanitizeStr(obj.levelId, 64);
      return levelId ? { type: 'SELECT_ADVENTURE_LEVEL', levelId, ...(typeof obj.openPreview === 'boolean' ? { openPreview: obj.openPreview } : {}) } : null;
    }
    case 'PLAYER_MOVES_EXHAUSTED':
      return { type: 'PLAYER_MOVES_EXHAUSTED', ...(isNonNeg(obj.movesUsed) ? { movesUsed: clampInt(obj.movesUsed, 0, 9999) } : {}) };
    case 'KICK_PLAYER': {
      const targetPlayerId = sanitizeStr(obj.targetPlayerId, 64);
      return targetPlayerId ? { type: 'KICK_PLAYER', targetPlayerId } : null;
    }
    default: return null;
  }
}

const isValidPlayerInfo = (v: unknown): v is CoopPlayerInfo =>
  isRecord(v) && isNonEmptyStr(v.playerId) && typeof v.name === 'string' && (v.role === 'host' || v.role === 'guest') &&
  typeof v.fighter === 'string' && typeof v.ready === 'boolean' && typeof v.connected === 'boolean' &&
  isNonNeg(v.hearts) && isFiniteNum(v.maxHearts) && v.maxHearts >= 1 && isNonNeg(v.combo) &&
  typeof v.caged === 'boolean' && isNonNeg(v.rescueProgress) && isNonNeg(v.rescueNeeded) &&
  (v.spectatingFight === undefined || typeof v.spectatingFight === 'boolean');

const isValidFightSnapshot = (v: unknown): v is CoopFightSnapshot =>
  isRecord(v) && typeof v.fightId === 'string' && typeof v.nodeId === 'string' && typeof v.foeName === 'string' &&
  isNonNeg(v.bossHp) && isPos(v.bossMaxHp) && isNonNeg(v.waveIndex) && isNonNeg(v.totalWaves) &&
  (v.waveMaxHps === undefined || (Array.isArray(v.waveMaxHps) && v.waveMaxHps.every(isPos))) &&
  (v.waveFoeNames === undefined || (Array.isArray(v.waveFoeNames) && v.waveFoeNames.every(s => typeof s === 'string'))) &&
  (v.moveLimit === undefined || (isFiniteNum(v.moveLimit) && v.moveLimit >= 1)) &&
  (v.movesExhaustedByPlayer === undefined || isRecord(v.movesExhaustedByPlayer)) &&
  (v.levelId === undefined || typeof v.levelId === 'string') &&
  (v.activeFighterIds === undefined || (Array.isArray(v.activeFighterIds) && v.activeFighterIds.every(s => typeof s === 'string'))) &&
  isFiniteNum(v.startedAt) && isNonNeg(v.timerSec) && isCoopParryPhase(v.parryPhase) &&
  isNonNeg(v.parryMsLeft) && isNonNeg(v.parryDurationMs) && isNonNeg(v.parryStallsUsed) &&
  isRecord(v.boardHasCounter) && typeof v.fairnessStalled === 'boolean' &&
  isRecord(v.synergy) && isRecord(v.damageByPlayer) && isRecord(v.setsByPlayer) && isNonNeg(v.totalParries) &&
  (v.outcome === 'active' || v.outcome === 'victory' || v.outcome === 'defeat') &&
  (v.timerRemainingMs === undefined || isNonNeg(v.timerRemainingMs)) &&
  (v.timerUpdatedAt === undefined || isFiniteNum(v.timerUpdatedAt)) &&
  (v.serverNow === undefined || isFiniteNum(v.serverNow)) &&
  (v.chronoEpochMs === undefined || isNonNeg(v.chronoEpochMs));

function normalizePlayerFighterInPlace(p: unknown): void {
  if (!isRecord(p)) return;
  const mapped = normalizeCoopFighterName(p.fighter);
  if (mapped && p.fighter !== mapped) p.fighter = mapped;
}

const SERVER_VALIDATORS: Record<string, (o: Record<string, unknown>) => boolean> = {
  SNAPSHOT: o => {
    if (!isRecord(o.snapshot) || !isNonEmptyStr(o.yourPlayerId)) return false;
    if (o.sessionToken !== undefined && typeof o.sessionToken !== 'string') return false;
    const s = o.snapshot;
    const ok = typeof s.code === 'string' && (s.mode === undefined || isCoopRoomMode(s.mode)) &&
      (s.adventureLevelId === undefined || s.adventureLevelId === null || typeof s.adventureLevelId === 'string') &&
      (s.requiredTraits === undefined || (Array.isArray(s.requiredTraits) && s.requiredTraits.every(isCoopRequiredTrait))) &&
      isCoopPhase(s.phase) && isNonNeg(s.seq) && Array.isArray(s.players) && s.players.every(isValidPlayerInfo) &&
      (s.fight === null || isValidFightSnapshot(s.fight));
    if (ok) (s.players as unknown[]).forEach(normalizePlayerFighterInPlace);
    return ok;
  },
  PLAYER_PRESENCE: o => {
    const ok = isValidPlayerInfo(o.player) && typeof o.event === 'string' && PRESENCE_EVENTS.has(o.event) &&
      Array.isArray(o.players) && o.players.every(isValidPlayerInfo) && isNonNeg(o.seq);
    if (ok) { normalizePlayerFighterInPlace(o.player); (o.players as unknown[]).forEach(normalizePlayerFighterInPlace); }
    return ok;
  },
  VOTE_UPDATED: o => isRecord(o.mapVotes) && isNonNeg(o.seq),
  NODE_SELECTED: o => isNonEmptyStr(o.nodeId) && isCoopPhase(o.nextPhase) && isNonNeg(o.seq),
  PHASE_READY_UPDATED: o => isCoopPhase(o.phase) && isRecord(o.phaseReady) && isNonNeg(o.seq),
  PHASE_ADVANCED: o => isCoopPhase(o.fromPhase) && isCoopPhase(o.toPhase) && isFiniteNum(o.act) && o.act >= 1 && isNonNeg(o.floor) && isNonNeg(o.seq),
  FIGHT_STARTED: o => isValidFightSnapshot(o.fight) && isNonNeg(o.seq),
  BOSS_DAMAGED: o => isNonEmptyStr(o.fromPlayerId) && isNonNeg(o.amount) && isNonNeg(o.bossHp) && isPos(o.bossMaxHp) && typeof o.lethal === 'boolean' && isNonNeg(o.seq) && (o.combo === undefined || isNonNeg(o.combo)),
  PARRY_SYNC: o => isCoopParryPhase(o.parryPhase) && isNonNeg(o.parryMsLeft) && isNonNeg(o.parryDurationMs) && typeof o.fairnessStalled === 'boolean' && isNonNeg(o.parryStallsUsed) && isRecord(o.boardHasCounter) && isNonNeg(o.totalParries) && isNonNeg(o.seq),
  TIME_SYNC: o => isNonNeg(o.timerRemainingMs) && isNonNeg(o.timerSec) && isFiniteNum(o.serverNow) && isNonNeg(o.seq) && (o.deltaSec === undefined || isFiniteNum(o.deltaSec)) && (o.fightStartedAt === undefined || isFiniteNum(o.fightStartedAt)) && (o.chronoEpochMs === undefined || isNonNeg(o.chronoEpochMs)),
  FIGHT_BREAKDOWN_UPDATED: o => isNonEmptyStr(o.fightId) && isNonEmptyStr(o.playerId) && isRecord(o.breakdown) && isNonNeg(o.seq),
  SYNERGY_SYNC: o => isNonEmptyStr(o.fromPlayerId) && isRecord(o.deltas) && isRecord(o.synergy) && isNonNeg(o.seq),
  PLAYER_CAGED: o => isNonEmptyStr(o.playerId) && isNonNeg(o.rescueProgress) && isFiniteNum(o.rescueNeeded) && o.rescueNeeded >= 1 && isNonNeg(o.seq) && (o.reason === undefined || isCoopCageReason(o.reason)),
  PLAYER_RESCUE_PROGRESS: o => isNonEmptyStr(o.playerId) && isNonEmptyStr(o.rescuerPlayerId) && isNonNeg(o.rescueProgress) && isFiniteNum(o.rescueNeeded) && o.rescueNeeded >= 1 && isNonNeg(o.seq),
  PLAYER_REVIVED: o => isNonEmptyStr(o.playerId) && isNonNeg(o.hearts) && typeof o.reason === 'string' && REVIVE_REASONS.has(o.reason) && isNonNeg(o.seq),
  GIFT_RECEIVED: o => isNonEmptyStr(o.fromPlayerId) && isNonEmptyStr(o.toPlayerId) && isCoopGiftKind(o.kind) && isNonNeg(o.seq),
  EMOTE_RECEIVED: o => isNonEmptyStr(o.fromPlayerId) && isCoopEmoteKind(o.emote) && isFiniteNum(o.sentAt) && isNonNeg(o.seq),
  WAVE_ADVANCED: o => isNonNeg(o.waveIndex) && isFiniteNum(o.totalWaves) && o.totalWaves >= 1 && typeof o.foeName === 'string' && isNonNeg(o.bossHp) && isPos(o.bossMaxHp) && isNonNeg(o.seq),
  PLAYER_MOVES_EXHAUSTED_SYNC: o => isNonEmptyStr(o.playerId) && isRecord(o.movesExhaustedByPlayer) && isNonNeg(o.seq),
  ADVENTURE_LEVEL_SELECTED: o => isNonEmptyStr(o.levelId) && isCoopPhase(o.phase) && isNonNeg(o.seq),
  FIGHT_ENDED: o => (o.outcome === 'victory' || o.outcome === 'defeat') && isValidFightSnapshot(o.fight) && isCoopPhase(o.nextPhase) && isNonNeg(o.seq),
  ERROR: o => typeof o.code === 'string' && typeof o.message === 'string',
};

export function parseServerMessage(raw: unknown): CoopServerMessage | null {
  const obj = parseJsonObject(raw);
  if (!obj || typeof obj.type !== 'string') return null;
  const validator = SERVER_VALIDATORS[obj.type];
  return validator && validator(obj) ? (obj as unknown as CoopServerMessage) : null;
}

export function parseCreateRoomResponse(raw: unknown): CoopCreateRoomResponse | null {
  if (!isRecord(raw) || typeof raw.code !== 'string' || typeof raw.wsPath !== 'string') return null;
  const code = normalizeRoomCode(raw.code);
  if (!code || !raw.wsPath.startsWith('/')) return null;
  const mode = isCoopRoomMode(raw.mode) ? raw.mode : undefined;
  return mode ? { code, wsPath: raw.wsPath, mode } : { code, wsPath: raw.wsPath };
}
