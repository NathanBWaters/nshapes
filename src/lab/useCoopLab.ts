/**
 * Summit Peak — 2–8P Co-Op Session Controller Hook (`useCoopLab`).
 *
 * Composes TrioEvo's shared `useCoopRoomSessionCore`, the saved seats (`coop/seats.ts`),
 * `buildCoopFightComparison`, `disambiguateCoopPlayerNames`, and `coopAllyVolley`
 * helpers with zero duplicated socket, storage, or comparison logic.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterName } from '@/types';
import { readRoomCode } from '@/utils/shareLink';
import {
  ALLY_VOLLEY_LIFE_MS, decodeCoopVfxLabel, encodeCoopVfxLabel, MAX_CONCURRENT_ALLY_VOLLEYS, type CoopAllyVolley,
} from '@/fx/coopAllyVolley';
import { hashBeatSeed } from '@/fx/dopamineMax/beats';
import {
  COOP_MAX_FIGHT_TIMER_MS,
  COOP_MAX_PLAYERS,
  COOP_MIN_BOSS_HP,
  COOP_PLAYER_PALETTE,
  isCoopEmoteKind,
  scaleCoopPartyTimeDelta,
  type CoopClientMessage,
  type CoopEmoteKind,
  type CoopFightSnapshot,
  type CoopPhase,
  type CoopPlayerBuildState,
  type CoopPlayerDamageBreakdown,
  type CoopPlayerInfo,
  type CoopRoomSnapshot,
  type CoopServerMessage,
} from '@/coop/protocol';
import {
  buildCoopFightComparison,
  COOP_GIFT_CHARGE_MAX,
  disambiguateCoopPlayerNames,
  getLocalWardrobeSafe,
  loadDefaultCoopClient,
  mapCoopConnectionStatus,
  resolveDefaultCoopDisplayName,
  toCoopEmoteKind,
  useCoopRoomSessionCore,
  type SharedTimerSync,
} from '@/coop/useCoopRoomSession';
import {
  getCrazyGamesUsername,
  isCrazyGamesChatDisabled,
  notifyCrazyGamesLeftRoom,
  updateCrazyGamesRoom,
} from '@/platform/crazygames';
import { serializeLoadoutForCoop } from '@/rig/wardrobeStore';
import { useSocialProfile } from '@/social/profile';
import type { CoopClientOptions } from '@/coop/client';
import {
  clampCoopPartySize,
  type CoopClientLike,
  type CoopCombatGiftKind,
  type CoopConnectionState,
  type CoopDamageComparison,
  type CoopPlayerDamageSeries,
  type CoopPlayerView,
} from '@/coop/types';
import { CoopHitLedger } from '@/coop/hitLedger';
import { saveMyName, useMyName } from '@/coop/myName';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { sayCoopError } from '@/coop/sayError';
import { findCoopComeback, labSeats, type CoopComeback } from '@/coop/seats';
import { storage } from '@/utils/storage';
import {
  COOP_RUN_SNAPSHOT_PREFIX,
  COOP_SNAPSHOT_TTL_MS,
  safeStorageSetWithRescue,
  sweepExpiredCoopStorageKeys,
} from '@/utils/storageQuota';
import { compactSavedLabRun, sanitizeLabRun } from './runSave';
import { getLabFighterPassive } from './catalog';
import { buildLabCoopDamageBreakdown } from './damageStory';
import { LAB_VOICE_MAP } from './engine';
import type { CrewClimber, CrewStats } from './crewStory';
import { labDifficultyToWire } from './difficulty';
import type { LabDifficultyId, LabFightState, LabRequiredTrait, LabRunState } from './types';

export { disambiguateCoopPlayerNames, scaleCoopPartyTimeDelta };

/** Shared party timer bonus granted by a Summit Peak `cleanse` combat gift (`+1 Shield & +6s`). */
export const LAB_CLEANSE_GIFT_TIME_BONUS_MS = 6_000;

/**
 * Host-authoritative Co-Op boss max HP for a floor, including party-wide `dread-banner` scaling.
 * Each Dread Banner stack adds `+20%` of one player's HP share (`enemy.hp * (partySize + totalDreadBanners * 0.2)`),
 * scaling identically from 1P (`1.2×`) to 2P–8P without double-multiplying inside `startLabFloor`.
 */
export const computeCoopFloorBossHp = (
  baseEnemyHp: number,
  partyPlayers: readonly CoopPlayerInfo[],
  localPlayerId?: string,
  localRelics?: readonly string[],
): number => {
  const safeBase = Math.max(1, Number.isFinite(baseEnemyHp) ? baseEnemyHp : COOP_MIN_BOSS_HP);
  const partySize = Math.max(1, partyPlayers.length);
  let totalDreadBanners = 0;
  if (partyPlayers.length === 0) {
    totalDreadBanners = (localRelics ?? []).filter(id => id === 'dread-banner').length;
  } else {
    for (const p of partyPlayers) {
      if (localPlayerId && p.playerId === localPlayerId && localRelics !== undefined) {
        totalDreadBanners += localRelics.filter(id => id === 'dread-banner').length;
      } else {
        const synced = Number(p.build?.upgrades?.['dread-banner'] ?? 0);
        if (Number.isFinite(synced) && synced > 0) {
          totalDreadBanners += Math.round(synced);
        }
      }
    }
  }
  return Math.max(COOP_MIN_BOSS_HP, Math.round(safeBase * (partySize + totalDreadBanners * 0.2)));
};

/** Boss Phase-2 transformation HP floor matching `engine.ts` (`resolveLabMatch`). */
export const computeCoopBossPhaseFloor = (
  fight: Pick<LabFightState, 'enemy' | 'traitShifted' | 'foeHp' | 'foeMaxHp'>,
): number => {
  if (
    fight.enemy.isBoss &&
    !fight.traitShifted &&
    fight.enemy.shiftAtHpPct !== undefined &&
    fight.enemy.shiftTraits &&
    fight.foeHp > Math.floor(fight.foeMaxHp * fight.enemy.shiftAtHpPct)
  ) {
    return Math.max(1, Math.floor(fight.foeMaxHp * fight.enemy.shiftAtHpPct));
  }
  return 0;
};

/** Clamps damage sent to the Co-Op Durable Object so an unshifted Peak Boss never skips Phase 2 and a multi-foe squad drops at most 1 foe per Set. */
export const clampCoopBossPhaseDamage = (
  fightBefore: Pick<LabFightState, 'enemy' | 'traitShifted' | 'foeHp' | 'foeMaxHp' | 'squadHps' | 'squadIndex'>,
  rawDamage: number,
): number => {
  const safeDmg = Math.max(0, Math.round(rawDamage));
  if (safeDmg <= 0) return 0;
  const phaseFloor = computeCoopBossPhaseFloor(fightBefore);
  let squadFloor = 0;
  if (fightBefore.squadHps && fightBefore.squadHps.length > 1) {
    const idx = Math.max(0, Math.min(fightBefore.squadHps.length - 1, fightBefore.squadIndex ?? 0));
    for (let i = idx + 1; i < fightBefore.squadHps.length; i++) {
      squadFloor += Math.max(0, Math.round(fightBefore.squadHps[i]));
    }
  }
  const floor = Math.max(phaseFloor, squadFloor);
  if (floor <= 0) return safeDmg;
  return Math.min(safeDmg, Math.max(0, Math.round(fightBefore.foeHp) - floor));
};

/**
 * Computes this player's `[0, 1]` share of party damage from authoritative server `damageByPlayer`
 * (falling back to clamped `localDamageDealt / foeMaxHp` when server totals are unavailable).
 */
export const computeCoopPersonalDmgShare = (
  damageByPlayer: Readonly<Record<string, number>> | null | undefined,
  localPlayerId: string | null | undefined,
  localDamageDealt: number,
  foeMaxHp: number,
): number | null => {
  if (damageByPlayer && localPlayerId) {
    let partyTotal = 0;
    for (const v of Object.values(damageByPlayer)) {
      if (Number.isFinite(v) && v > 0) partyTotal += v;
    }
    if (partyTotal > 0) {
      const mine = Math.max(0, Number(damageByPlayer[localPlayerId]) || 0);
      return Math.round(Math.min(1, mine / partyTotal) * 1000) / 1000;
    }
  }
  if (!Number.isFinite(foeMaxHp) || foeMaxHp <= 0) return null;
  const safeLocal = Number.isFinite(localDamageDealt) ? Math.max(0, localDamageDealt) : 0;
  return Math.round(Math.min(1, safeLocal / foeMaxHp) * 1000) / 1000;
};

/** Collects every owned weapon ID from `run.weaponSlots` (including fused `unionPartnerId`), falling back to `run.weapons`. */
export const collectOwnedLabWeaponIds = (run: Pick<LabRunState, 'weapons' | 'weaponSlots'>): string[] => {
  if (run.weaponSlots && run.weaponSlots.length > 0) {
    const out: string[] = [];
    for (const slot of run.weaponSlots) {
      if (slot.id) out.push(slot.id);
      if (slot.unionPartnerId) out.push(slot.unionPartnerId);
    }
    if (out.length > 0) return out;
  }
  return [...run.weapons];
};

/** Union of party hero trait anchors (max 2: color/shape) so Co-Op randomized floors never brick any ally! */
export const computeCoopRequiredTraits = (fighters: readonly CharacterName[]): LabRequiredTrait[] => {
  const out: LabRequiredTrait[] = [];
  for (const f of fighters) {
    const req = getLabFighterPassive(f).requiredTrait;
    if (req && !out.includes(req)) {
      out.push(req);
      if (out.length >= 2) break;
    }
  }
  return out;
};

const EMOTE_DISPLAY_TTL_MS = 3500;
/** A phone that changes from Wi-Fi to mobile data is back in a second or two. That is not news. */
const COOP_AWAY_AFTER_MS = 2500;
/** A floor that should have begun by now: whoever leads says it again. */
const FLOOR_STUCK_MS = 1500;
const FLOOR_STUCK_AGAIN_MS = 3000;

const LAB_EMOTE_LABELS: Readonly<Record<CoopEmoteKind, string>> = {
  cheer: 'Go, go, go!',
  nice: 'Nice Set!',
  parry: 'Watch this!',
  help: 'Help me!',
  gift: 'A gift for you!',
  ready: 'I am ready!',
};

const RUN_SNAPSHOT_KEY_PREFIX = COOP_RUN_SNAPSHOT_PREFIX;
const RUN_SNAPSHOT_TTL_MS = COOP_SNAPSHOT_TTL_MS;

const getWebSessionStorage = (): Storage | null => {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
};

/** Removes expired or corrupted Co-Op run snapshots so orphaned rooms never bloat storage. */
export const sweepExpiredCoopLabSnapshots = (nowMs = Date.now()): number =>
  sweepExpiredCoopStorageKeys(storage, { nowMs, ttlMs: RUN_SNAPSHOT_TTL_MS });

const saveLabRunSnapshot = (code: string | null | undefined, run: LabRunState): void => {
  if (!code) return;
  const key = `${RUN_SNAPSHOT_KEY_PREFIX}${code}`;
  const compactRun = compactSavedLabRun(run, null, 'soft').run;
  const payload = JSON.stringify({ savedAt: Date.now(), run: compactRun });
  const ss = getWebSessionStorage();
  if (ss) {
    try { ss.setItem(key, payload); } catch { /* ignore */ }
  }
  safeStorageSetWithRescue(storage, key, payload, { aggressive: false });
};

const loadLabRunSnapshot = (code: string | null | undefined): LabRunState | null => {
  if (!code) return null;
  const key = `${RUN_SNAPSHOT_KEY_PREFIX}${code}`;
  const parse = (raw: string | null | undefined): LabRunState | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { savedAt?: number; run?: LabRunState };
      if (!parsed?.run || typeof parsed.run.fighter !== 'string' || !Array.isArray(parsed.run.weapons)) {
        return null;
      }
      if (typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt > RUN_SNAPSHOT_TTL_MS) {
        return null;
      }
      // Sanitize via sanitizeLabRun (using a temporary shop placeholder when a Co-Op run snapshot
      // was captured in fight/transition before a shop was stocked) so corrupt snapshots never crash reconnect.
      const needsPlaceholderShop =
        parsed.run.phase === 'fight' || (parsed.run.phase === 'shop' && !parsed.run.shop && !parsed.run.pendingTreasure);
      const normalizedForCheck = needsPlaceholderShop
        ? {
            ...parsed.run,
            phase: 'shop' as const,
            shop: parsed.run.shop ?? {
              offers: [],
              rarityOdds: [70, 22, 7, 1] as const,
              rerollCost: 5,
              rerolls: 0,
              freeRerollsLeft: 0,
              slotForgeCount: 0,
              linkForgeCount: 0,
            },
          }
        : parsed.run;
      const sanitized = sanitizeLabRun({ v: 1, run: normalizedForCheck, fight: null });
      if (!sanitized) return null;
      return needsPlaceholderShop
        ? { ...sanitized.run, phase: parsed.run.phase, shop: parsed.run.shop ?? null }
        : sanitized.run;
    } catch {
      return null;
    }
  };
  const ss = getWebSessionStorage();
  if (ss) {
    try {
      const hit = parse(ss.getItem(key));
      if (hit) return hit;
    } catch { /* ignore */ }
  }
  try {
    return parse(storage.getString(key));
  } catch {
    return null;
  }
};

const clearLabRunSnapshot = (code: string | null | undefined): void => {
  if (!code) return;
  const key = `${RUN_SNAPSHOT_KEY_PREFIX}${code}`;
  const ss = getWebSessionStorage();
  if (ss) {
    try { ss.removeItem(key); } catch { /* ignore */ }
  }
  try { storage.remove(key); } catch { /* ignore */ }
};

export interface LabCoopPlayerView extends CoopPlayerView {
  phaseReady: boolean;
  combo: number;
  rescueProgress: number;
  rescueNeeded: number;
}

export interface LabCoopEmoteNotice {
  id: string;
  fromPlayerId: string;
  fromName: string;
  emote: CoopEmoteKind;
  text: string;
  sentAt: number;
}

export interface UseCoopLabOptions {
  fighter: CharacterName;
  playerName?: string;
  initialCoopCode?: string;
  coopServer?: string;
  clientFactory?: (opts: CoopClientOptions) => CoopClientLike;
  onServerPhaseChange?: (snap: CoopRoomSnapshot) => void;
  onBossHpSync?: (hp: number, maxHp: number, fromPlayerId: string, amount: number, label?: string) => void;
  onFightStarted?: (fight: CoopFightSnapshot, snap: CoopRoomSnapshot) => void;
  onFightEnded?: (outcome: 'victory' | 'defeat', nextPhase: CoopPhase, snap: CoopRoomSnapshot) => void;
  onGiftReceived?: (gift: CoopCombatGiftKind, fromName: string) => void;
  onTeamLost?: (message: string) => void;
}

export interface StartLabFloorFightPayload {
  floor: number;
  foeName: string;
  foeMaxHp: number;
  timerSec: number;
  fightId?: string;
}

export interface ReportLabMatchDamagePayload {
  amount: number;
  combo: number;
  isRainbow?: boolean;
  dominantSourceRef?: string;
}

export interface UseCoopLabResult {
  roomCode: string | null;
  connectionState: CoopConnectionState;
  errorMessage: string | null;
  snapshot: CoopRoomSnapshot | null;
  isCoop: boolean;
  isHost: boolean;
  localPlayerId: string;
  startingClimb: boolean;
  localPlayer: LabCoopPlayerView | null;
  allyPlayers: readonly LabCoopPlayerView[];
  allyPlayer: LabCoopPlayerView | null;
  /** Everyone on the climb with what they did, you first (`crewStory.ts`). */
  crew: readonly CrewClimber[];
  partySize: number;
  canStartClimb: boolean;
  allReadyInShop: boolean;
  readyCountInShop: number;
  localReadyInShop: boolean;
  canForceAdvanceShop: boolean;
  lastFloorComparison: CoopDamageComparison | null;
  climbComparison: CoopDamageComparison | null;
  lastFightBreakdowns: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  allyVolleys: readonly CoopAllyVolley[];
  sharedTimerSync: SharedTimerSync | null;
  giftCharge: number;
  giftChargeMax: number;
  canSendGift: boolean;
  recentEmote: LabCoopEmoteNotice | null;
  bannerToast: string | null;
  createRoom: () => Promise<void>;
  joinRoom: (code: string) => void;
  leaveRoom: () => void;
  /** Said by the app, never by a button: being here is being ready. */
  setReady: (ready: boolean) => void;
  /** What is wrong with the name, or null. */
  setName: (name: string) => string | null;
  /** The climb you fell out of not long ago. */
  comeback: CoopComeback | null;
  selectFighter: (fighter: CharacterName) => void;
  kickPlayer: (playerId: string) => void;
  /** The host's choice for the whole party: 0, 1 or 2 (`difficulty.ts`). */
  chooseDifficulty: (id: LabDifficultyId) => void;
  startClimb: (seed?: number) => void;
  startFloorFight: (payload: StartLabFloorFightPayload) => void;
  reportMatchDamage: (payload: ReportLabMatchDamagePayload) => void;
  reportTimeDelta: (deltaSec: number) => void;
  reportHearts: (hearts: number, maxHearts: number, combo?: number) => void;
  reportTimeout: () => void;
  submitFloorBreakdown: (
    fightId: string | null | undefined,
    run: LabRunState,
    fight: Pick<LabFightState, 'matchHistory' | 'floor' | 'enemy'>,
  ) => void;
  sendCombatGift: (kind: CoopCombatGiftKind, targetPlayerId?: string) => boolean;
  sendEmote: (emote: CoopEmoteKind | string, text?: string) => boolean;
  setShopReady: (ready: boolean, force?: boolean) => boolean;
  startEndlessShop: (nextFloor: number) => boolean;
  returnToLobby: () => boolean;
  syncBuildState: (run: LabRunState) => void;
  saveLocalRun: (run: LabRunState) => void;
  loadLocalRun: (code?: string | null) => LabRunState | null;
  clearError: () => void;
}

interface CoopWishes {
  /** Hero, name, ready, how hard: the last word on each since the team stands together. */
  lobby: Omit<Extract<CoopClientMessage, { type: 'UPDATE_LOBBY' }>, 'type'>;
  shopReady: boolean | null;
  /** Seconds won or lost that could not be sent. */
  secs: number;
}

/** Hearts belong to a moment: what was true in a fight is not said again in the Shop after it. */
const momentOf = (snap: CoopRoomSnapshot | null): string => (snap ? `${snap.phase}:${snap.floor}:${snap.fight?.fightId ?? ''}` : '');

interface ClimbFloorLedgerEntry {
  fightId: string;
  floorLabel: string;
  byPlayer: Record<string, number>;
  setsByPlayer: Record<string, number>;
}

/** Map a Summit Peak `sourceRef` (e.g. `weapon:link-stone`) into a canonical `coopAllyVolley` VFX token. */
export const resolveLabCoopVfxSource = (
  dominantSourceRef?: string,
  isRainbow?: boolean,
): string | undefined => {
  const raw = dominantSourceRef?.trim();
  if (raw) {
    if (raw.startsWith('weapon:')) {
      const wid = raw.slice(7);
      return `weapon:${LAB_VOICE_MAP[wid] ?? wid}`;
    }
    if (raw.startsWith('relic:') || raw.startsWith('fighter:')) {
      return isRainbow ? 'event:rainbow' : raw;
    }
  }
  return isRainbow ? 'event:rainbow' : undefined;
};

/** Serialize a Summit Peak `LabRunState` into the wire `CoopPlayerBuildState` contract (supporting duplicate weaponSlots & fused unionPartnerId!). */
export const serializeLabBuildForCoop = (run: LabRunState): CoopPlayerBuildState => {
  const ownedWeapons = collectOwnedLabWeaponIds(run);
  const weaponCounts: Record<string, number> = {};
  const weaponLevels: Record<string, number> = {};
  const evolvedSet = new Set(run.evolvedWeapons);
  const mergedBranches: Record<string, 'A' | 'B'> = { ...(run.evolvedBranches ?? {}) };
  for (const slot of run.weaponSlots ?? []) {
    if (slot.evolvedBranch) {
      evolvedSet.add(slot.id);
      if (!mergedBranches[slot.id]) mergedBranches[slot.id] = slot.evolvedBranch;
    }
    if (slot.unionPartnerId && slot.partnerEvolvedBranch) {
      evolvedSet.add(slot.unionPartnerId);
      if (!mergedBranches[slot.unionPartnerId]) mergedBranches[slot.unionPartnerId] = slot.partnerEvolvedBranch;
    }
  }
  for (const wid of ownedWeapons) {
    weaponCounts[wid] = (weaponCounts[wid] ?? 0) + 1;
    const baseLevel = evolvedSet.has(wid) ? 2 : 1;
    weaponLevels[wid] = Math.max(weaponLevels[wid] ?? 0, baseLevel);
  }
  const equippedEvolutions: Record<string, string> = {};
  for (const wid of evolvedSet) {
    const branch = mergedBranches[wid];
    equippedEvolutions[wid] = branch ? `${wid}:${branch}` : wid;
  }
  const upgrades: Record<string, number> = {};
  for (const rid of run.relics) {
    upgrades[rid] = (upgrades[rid] ?? 0) + 1;
  }
  const localWardrobe = getLocalWardrobeSafe(run.fighter);
  const wireWardrobe = localWardrobe ? serializeLoadoutForCoop(localWardrobe) : undefined;
  const phaseState: Record<string, unknown> = {
    weaponCounts,
    ...(run.weaponSlots && run.weaponSlots.length > 0 ? { weaponSlots: run.weaponSlots } : {}),
    ...(Object.keys(mergedBranches).length > 0 ? { evolvedBranches: mergedBranches } : {}),
  };
  return {
    fighter: run.fighter,
    act: 1,
    floor: run.floor,
    hearts: Math.max(0, Math.round(run.hearts)),
    maxHearts: Math.max(1, Math.round(run.maxHearts)),
    coins: Math.max(0, Math.round(run.coins)),
    startingHints: Math.max(0, Math.round(run.hints)),
    weapons: ownedWeapons,
    weaponLevels,
    ...(run.weaponSlots && run.weaponSlots.length > 0 ? { weaponSlots: run.weaponSlots } : {}),
    ...(Object.keys(mergedBranches).length > 0 ? { evolvedBranches: mergedBranches } : {}),
    ...(Object.keys(equippedEvolutions).length > 0 ? { equippedEvolutions } : {}),
    ...(evolvedSet.size > 0 ? { unlockedEvolutions: [...evolvedSet] } : {}),
    ...(Object.keys(upgrades).length > 0 ? { upgrades } : {}),
    stats: { ...run.stats, coinsEarned: run.attrs.totalCoinsEarned },
    phaseState,
    ...(wireWardrobe && Object.keys(wireWardrobe).length > 0 ? { wardrobe: wireWardrobe } : {}),
  };
};

const toLabPlayerView = (
  p: CoopPlayerInfo,
  displayNames: ReadonlyMap<string, string>,
  phaseReadyMap: Readonly<Record<string, boolean>>,
): LabCoopPlayerView => {
  const wardrobe = p.wardrobe ?? p.build?.wardrobe;
  const highlights = p.highlights ?? p.build?.highlights;
  return {
    playerId: p.playerId,
    role: p.role,
    name: displayNames.get(p.playerId) ?? p.name,
    fighter: migrateCharacterName(p.fighter),
    ready: Boolean(p.ready),
    phaseReady: Boolean(phaseReadyMap[p.playerId] ?? p.phaseReady),
    connected: Boolean(p.connected),
    hearts: p.hearts,
    maxHearts: p.maxHearts,
    caged: Boolean(p.caged),
    combo: p.combo,
    rescueProgress: p.rescueProgress ?? 0,
    rescueNeeded: p.rescueNeeded ?? 3,
    ...(wardrobe ? { wardrobe } : {}),
    ...(highlights ? { highlights } : {}),
  };
};

const buildLabClimbComparison = (
  entries: readonly ClimbFloorLedgerEntry[],
  players: readonly CoopPlayerInfo[],
  localPid: string,
): CoopDamageComparison | null => {
  if (entries.length === 0 || players.length === 0) return null;
  const displayNames = disambiguateCoopPlayerNames(players);
  const sorted = [...players].sort((a, b) => (a.playerId === localPid ? -1 : b.playerId === localPid ? 1 : 0));
  const runningDmg: Record<string, number> = {};
  const runningSets: Record<string, number> = {};
  const points: { tMs: number; label: string; byPlayer: Record<string, number> }[] = [
    { tMs: 0, label: 'Start', byPlayer: {} },
  ];
  entries.forEach((entry, idx) => {
    for (const [pid, dmg] of Object.entries(entry.byPlayer)) {
      runningDmg[pid] = (runningDmg[pid] ?? 0) + dmg;
    }
    for (const [pid, sets] of Object.entries(entry.setsByPlayer)) {
      runningSets[pid] = (runningSets[pid] ?? 0) + sets;
    }
    points.push({ tMs: idx + 1, label: entry.floorLabel, byPlayer: { ...runningDmg } });
  });
  const series: CoopPlayerDamageSeries[] = sorted.map((p, idx) => ({
    playerId: p.playerId,
    name: displayNames.get(p.playerId) ?? p.name,
    fighter: migrateCharacterName(p.fighter),
    isLocal: p.playerId === localPid,
    totalDamage: runningDmg[p.playerId] ?? 0,
    sets: runningSets[p.playerId] ?? 0,
    color: COOP_PLAYER_PALETTE[idx % COOP_PLAYER_PALETTE.length],
  }));
  return { mode: 'climb', durationMs: entries.length, players: series, points };
};

const isEffectivePartyLeader = (
  players: readonly CoopPlayerInfo[],
  localPid: string,
): boolean => {
  if (!localPid || players.length === 0) return false;
  const me = players.find(p => p.playerId === localPid);
  if (!me) return false;
  if (me.role === 'host') return true;
  return (
    !players.some(p => p.role === 'host' && p.connected) &&
    players.find(p => p.connected)?.playerId === localPid
  );
};

export const useCoopLab = ({
  fighter,
  playerName: givenName,
  initialCoopCode,
  coopServer,
  clientFactory = loadDefaultCoopClient,
  onServerPhaseChange,
  onBossHpSync,
  onFightStarted,
  onFightEnded,
  onGiftReceived,
  onTeamLost,
}: UseCoopLabOptions): UseCoopLabResult => {
  const core = useCoopRoomSessionCore();
  const myName = useMyName();
  const playerName = givenName?.trim() || myName;
  const socialProfile = useSocialProfile();
  const {
    clientRef,
    snapshot,
    snapshotRef,
    setSnapshot,
    clientStatus,
    setClientStatus,
    creating,
    setCreating,
    errorMessage,
    setErrorMessage,
    roomCode,
    setRoomCode,
    notice,
    setNotice,
    showNotice,
    giftCharge,
    setGiftCharge,
    setInboundEvents,
    lastFightComparison,
    setLastFightComparison,
    lastFightBreakdowns,
    setLastFightBreakdowns,
    sharedTimerSync,
    setSharedTimerSync,
    bumpTimerSync,
    disposeClient,
    resetCoreState,
    resolveActorName,
    handleSharedServerMessage,
  } = core;

  const fighterRef = useRef<CharacterName>(fighter);
  fighterRef.current = fighter;
  const resolvedPlayerName = resolveDefaultCoopDisplayName(playerName, socialProfile, fighter);
  const playerNameRef = useRef<string>(resolvedPlayerName);
  playerNameRef.current = resolvedPlayerName;

  const clientFactoryRef = useRef(clientFactory);
  clientFactoryRef.current = clientFactory;
  const onServerPhaseChangeRef = useRef(onServerPhaseChange);
  onServerPhaseChangeRef.current = onServerPhaseChange;
  const onBossHpSyncRef = useRef(onBossHpSync);
  onBossHpSyncRef.current = onBossHpSync;
  const onFightStartedRef = useRef(onFightStarted);
  onFightStartedRef.current = onFightStarted;
  const onFightEndedRef = useRef(onFightEnded);
  onFightEndedRef.current = onFightEnded;
  const onGiftReceivedRef = useRef(onGiftReceived);
  onGiftReceivedRef.current = onGiftReceived;
  const onTeamLostRef = useRef(onTeamLost);
  onTeamLostRef.current = onTeamLost;

  const [climbComparison, setClimbComparison] = useState<CoopDamageComparison | null>(null);
  const [allyVolleys, setAllyVolleys] = useState<CoopAllyVolley[]>([]);
  const [recentEmote, setRecentEmote] = useState<LabCoopEmoteNotice | null>(null);
  const [startingClimb, setStartingClimb] = useState(false);
  const [comeback, setComeback] = useState(findCoopComeback);

  // Hits on their way: they come off the foe's bar at once, and are sent again if the line drops (`hitLedger.ts`).
  const hitsRef = useRef(new CoopHitLedger());
  /** What was wished for last, in case the line drops before the server hears it. Said again after a reconnect. */
  const wishRef = useRef<CoopWishes>({ lobby: {}, shopReady: null, secs: 0 });
  /** The line is new: the next word from the server says what it missed. */
  const rejoinedRef = useRef(false);
  const lastBuildRef = useRef<CoopPlayerBuildState | null>(null);
  const awayRef = useRef<Set<string>>(new Set());
  const awayTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastAckedSnapshotSeqRef = useRef(-1);
  const sharedTimerSyncRef = useRef(sharedTimerSync);
  sharedTimerSyncRef.current = sharedTimerSync;
  const lastSyncedTimerStampRef = useRef<string | null>(null);
  const lastReportedHeartsRef = useRef<{ hearts: number; maxHearts: number; combo?: number; at: string } | null>(null);
  const lastSyncedBuildHashRef = useRef<string | null>(null);
  const lastStartedFightKeyRef = useRef<string | null>(null);
  const lastNotifiedPhaseKeyRef = useRef<string | null>(null);
  const lastNotifiedFightStartIdRef = useRef<string | null>(null);
  const lastNotifiedFightEndKeyRef = useRef<string | null>(null);
  const autoJoinedCodeRef = useRef<string | null>(null);
  const startingClimbRef = useRef(false);
  const startClimbRef = useRef<() => void>(() => {});
  const startingClimbTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clientStatusRef = useRef(clientStatus);
  clientStatusRef.current = clientStatus;
  const climbLedgerRef = useRef<ClimbFloorLedgerEntry[]>([]);
  const volleySeqRef = useRef(0);
  const emoteSeqRef = useRef(0);
  const volleyTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const emoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    labSeats.sweepExpired();
    sweepExpiredCoopLabSnapshots();
  }, []);

  const clearTransientTimers = useCallback(() => {
    volleyTimersRef.current.forEach(t => clearTimeout(t));
    volleyTimersRef.current.clear();
    awayTimersRef.current.forEach(t => clearTimeout(t));
    awayTimersRef.current.clear();
    awayRef.current.clear();
    if (emoteTimerRef.current !== null) {
      clearTimeout(emoteTimerRef.current);
      emoteTimerRef.current = null;
    }
    if (startingClimbTimerRef.current !== null) {
      clearTimeout(startingClimbTimerRef.current);
      startingClimbTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => { clearTransientTimers(); }, [clearTransientTimers]);

  const clearStartingClimbLock = useCallback(() => {
    startingClimbRef.current = false;
    setStartingClimb(false);
    if (startingClimbTimerRef.current !== null) {
      clearTimeout(startingClimbTimerRef.current);
      startingClimbTimerRef.current = null;
    }
  }, []);

  const resetLabTelemetry = useCallback(() => {
    clearTransientTimers();
    clientStatusRef.current = 'idle';
    startingClimbRef.current = false;
    setStartingClimb(false);
    hitsRef.current.start();
    wishRef.current = { lobby: {}, shopReady: null, secs: 0 };
    rejoinedRef.current = false;
    lastBuildRef.current = null;
    lastAckedSnapshotSeqRef.current = -1;
    lastSyncedTimerStampRef.current = null;
    lastReportedHeartsRef.current = null;
    lastSyncedBuildHashRef.current = null;
    lastStartedFightKeyRef.current = null;
    lastNotifiedPhaseKeyRef.current = null;
    lastNotifiedFightStartIdRef.current = null;
    lastNotifiedFightEndKeyRef.current = null;
    climbLedgerRef.current = [];
    setAllyVolleys([]);
    setRecentEmote(null);
    setClimbComparison(null);
    setLastFightComparison(null);
    setLastFightBreakdowns({});
  }, [clearTransientTimers, setLastFightBreakdowns, setLastFightComparison]);

  const spawnAllyVolley = useCallback((volley: CoopAllyVolley) => {
    setAllyVolleys(prev => [...prev.slice(-(MAX_CONCURRENT_ALLY_VOLLEYS - 1)), volley]);
    const timer = setTimeout(() => {
      volleyTimersRef.current.delete(timer);
      setAllyVolleys(cur => cur.filter(v => v.id !== volley.id));
    }, ALLY_VOLLEY_LIFE_MS);
    volleyTimersRef.current.add(timer);
  }, []);

  const pushRecentEmote = useCallback((noticeItem: LabCoopEmoteNotice) => {
    setRecentEmote(noticeItem);
    if (emoteTimerRef.current !== null) clearTimeout(emoteTimerRef.current);
    emoteTimerRef.current = setTimeout(() => {
      emoteTimerRef.current = null;
      setRecentEmote(cur => (cur?.id === noticeItem.id ? null : cur));
    }, EMOTE_DISPLAY_TTL_MS);
  }, []);

  const recordFinishedFloorComparison = useCallback(
    (fight: CoopFightSnapshot, players: readonly CoopPlayerInfo[], localPid: string, floorNum?: number) => {
      if (!players.length) return;
      setLastFightComparison(buildCoopFightComparison(fight, players, localPid));
      const floorMatch = /^lab-f(\d+)/i.exec(fight.nodeId);
      const parsedFloor = floorMatch ? Number.parseInt(floorMatch[1], 10) : floorNum;
      const labelNum = parsedFloor && parsedFloor > 0 ? parsedFloor : climbLedgerRef.current.length + 1;
      const entry: ClimbFloorLedgerEntry = {
        fightId: fight.fightId,
        floorLabel: `F${labelNum}`,
        byPlayer: { ...fight.damageByPlayer },
        setsByPlayer: { ...fight.setsByPlayer },
      };
      const existingIdx = climbLedgerRef.current.findIndex(e => e.fightId === fight.fightId);
      if (existingIdx >= 0) climbLedgerRef.current[existingIdx] = entry;
      else climbLedgerRef.current.push(entry);
      setClimbComparison(buildLabClimbComparison(climbLedgerRef.current, players, localPid));
    },
    [setLastFightComparison],
  );

  const notifyPhaseIfChanged = useCallback((nextSnap: CoopRoomSnapshot) => {
    const key = `${nextSnap.phase}:${nextSnap.floor}`;
    if (lastNotifiedPhaseKeyRef.current === key) return;
    lastNotifiedPhaseKeyRef.current = key;
    wishRef.current.shopReady = null;
    if (nextSnap.phase !== 'lobby') wishRef.current.lobby = {};
    onServerPhaseChangeRef.current?.(nextSnap);
  }, []);

  const notifyFightStartedOnce = useCallback(
    (fight: CoopFightSnapshot, snap: CoopRoomSnapshot) => {
      if (lastNotifiedFightStartIdRef.current === fight.fightId) return;
      lastNotifiedFightStartIdRef.current = fight.fightId;
      const localPid = clientRef.current?.getPlayerId() ?? '';
      const baselineAcked = localPid ? (fight.damageByPlayer[localPid] ?? 0) : 0;
      hitsRef.current.start(baselineAcked);
      wishRef.current.secs = 0;
      lastAckedSnapshotSeqRef.current = snap.seq;
      lastReportedHeartsRef.current = null;
      setGiftCharge(0);
      setInboundEvents([]);
      setAllyVolleys([]);
      onFightStartedRef.current?.(fight, snap);
    },
    [clientRef, setGiftCharge, setInboundEvents],
  );

  const notifyFightEndedOnce = useCallback(
    (outcome: 'victory' | 'defeat', nextPhase: CoopPhase, fight: CoopFightSnapshot, snap: CoopRoomSnapshot) => {
      const endKey = `${fight.fightId}:${outcome}`;
      if (lastNotifiedFightEndKeyRef.current === endKey) return;
      lastNotifiedFightEndKeyRef.current = endKey;
      hitsRef.current.start();
      lastAckedSnapshotSeqRef.current = -1;
      lastStartedFightKeyRef.current = null;
      onFightEndedRef.current?.(outcome, nextPhase, snap);
    },
    [],
  );

  /** After a lost connection: whatever the room did not hear is said again, once. */
  const sayAgain = useCallback((snap: CoopRoomSnapshot) => {
    const client = clientRef.current;
    if (!client) return;
    const me = snap.players.find(p => p.playerId === client.getPlayerId());
    const wish = wishRef.current;
    if (snap.phase === 'lobby') {
      const differs = Object.entries(wish.lobby).filter(([key, value]) =>
        key === 'ascension' || key === 'themePacks' || key === 'wardrobe' || (me as Record<string, unknown> | undefined)?.[key] !== value);
      if (differs.length > 0) client.updateLobby(Object.fromEntries(differs));
      if (startingClimbRef.current) { clearStartingClimbLock(); startClimbRef.current(); }
      return;
    }
    if (snap.fight?.outcome === 'active') {
      for (const hit of hitsRef.current.unsent) client.dealDamage(hit);
      if (wish.secs !== 0) { client.sendTimeDelta?.(wish.secs); wish.secs = 0; }
    }
    const hearts = lastReportedHeartsRef.current;
    if (hearts && hearts.at === momentOf(snap) && me && (me.hearts !== hearts.hearts || me.maxHearts !== hearts.maxHearts)) {
      client.updateHearts(hearts.hearts, { maxHearts: hearts.maxHearts, ...(hearts.combo !== undefined ? { combo: hearts.combo } : {}) });
    }
    if (snap.phase === 'shop' && wish.shopReady !== null && Boolean(snap.phaseReady[client.getPlayerId()]) !== wish.shopReady) {
      client.setPhaseReady(wish.shopReady, { nextPhase: 'fight' });
    }
    if (lastBuildRef.current && lastSyncedBuildHashRef.current === null) {
      if (client.syncPlayerState?.(lastBuildRef.current) !== false) lastSyncedBuildHashRef.current = JSON.stringify(lastBuildRef.current);
    }
  }, [clearStartingClimbLock, clientRef]);

  /** Who is gone for longer than a hiccup. Only they get a line, and only they get one when they come back. */
  const tellPresence = useCallback((playerId: string, event: string) => {
    const waiting = awayTimersRef.current.get(playerId);
    if (waiting) { clearTimeout(waiting); awayTimersRef.current.delete(playerId); }
    if (snapshotRef.current?.phase === 'lobby') return;
    if (event === 'disconnected') {
      awayTimersRef.current.set(playerId, setTimeout(() => {
        awayTimersRef.current.delete(playerId);
        if (snapshotRef.current?.players.find(p => p.playerId === playerId)?.connected !== false) return;
        awayRef.current.add(playerId);
        showNotice(`${resolveActorName(playerId)} lost the connection`);
      }, COOP_AWAY_AFTER_MS));
    } else if (awayRef.current.delete(playerId)) {
      showNotice(`${resolveActorName(playerId)} is back!`);
    }
  }, [resolveActorName, showNotice, snapshotRef]);

  const handleServerMessage = useCallback(
    (msg: CoopServerMessage) => {
      const handledByCore = handleSharedServerMessage(msg);
      const client = clientRef.current;
      const localPid = client?.getPlayerId() ?? '';
      const currentSnap = snapshotRef.current ?? client?.getSnapshot() ?? null;

      switch (msg.type) {
        case 'SNAPSHOT': {
          const activeFight = msg.snapshot.fight;
          if (activeFight?.outcome === 'active') {
            const serverAcked = localPid ? (activeFight.damageByPlayer[localPid] ?? 0) : 0;
            hitsRef.current.settle(serverAcked);
            // Somebody who is out cannot hit: whatever was still on its way will never be counted.
            if (msg.snapshot.players.find(p => p.playerId === localPid)?.caged) hitsRef.current.start(serverAcked);
            lastAckedSnapshotSeqRef.current = Math.max(lastAckedSnapshotSeqRef.current, msg.snapshot.seq);
            const reconciledHp =
              activeFight.bossHp === 0
                ? 0
                : Math.max(1, activeFight.bossHp - hitsRef.current.pending);
            onBossHpSyncRef.current?.(reconciledHp, activeFight.bossMaxHp, '', 0);
          }
          if (rejoinedRef.current) {
            rejoinedRef.current = false;
            sayAgain(msg.snapshot);
          }
          return;
        }
        case 'BOSS_DAMAGED': {
          const hitAmt = Math.max(0, Math.round(msg.amount));
          if (msg.bossHp > 0 && msg.fromPlayerId === localPid && lastAckedSnapshotSeqRef.current < msg.seq) {
            hitsRef.current.arrived(hitAmt);
            lastAckedSnapshotSeqRef.current = msg.seq;
          }
          const reconciledHp =
            msg.bossHp === 0 ? 0 : Math.max(1, msg.bossHp - hitsRef.current.pending);
          onBossHpSyncRef.current?.(
            reconciledHp,
            msg.bossMaxHp,
            msg.fromPlayerId,
            hitAmt,
            msg.label,
          );

          if (msg.fromPlayerId && msg.fromPlayerId !== localPid && hitAmt > 0) {
            const allyInfo = currentSnap?.players.find(p => p.playerId === msg.fromPlayerId);
            const vfxSource = decodeCoopVfxLabel(msg.label);
            const volleyId = `peak-volley-${msg.seq}-${++volleySeqRef.current}`;
            spawnAllyVolley({
              id: volleyId,
              allyPlayerId: msg.fromPlayerId,
              allyFighter: allyInfo ? migrateCharacterName(allyInfo.fighter) : undefined,
              allyName: resolveActorName(msg.fromPlayerId),
              amount: Math.max(1, hitAmt),
              isRainbow: Boolean(msg.isRainbow),
              isBig: Boolean(msg.isRainbow || msg.isPerfect || hitAmt >= 50),
              ...(vfxSource ? { vfxSource } : {}),
              seed: hashBeatSeed(volleyId),
            });
          }
          return;
        }
        case 'TIME_SYNC': {
          const fid = currentSnap?.fight?.fightId ?? '';
          lastSyncedTimerStampRef.current = `${fid}:${msg.timerRemainingMs}:${msg.serverNow}`;
          return;
        }
        case 'GIFT_RECEIVED': {
          if (msg.kind === 'cleanse') {
            // Optimistically bump local sharedTimerSync by +6s so 250ms tick never overwrites it;
            // authoritative server TIME_SYNC immediately reconciles the exact remainingMs right behind this frame.
            const curSync = sharedTimerSyncRef.current;
            if (curSync) {
              const liveMs = Math.max(0, curSync.remainingMs - Math.max(0, Date.now() - curSync.receivedAtMs));
              bumpTimerSync(Math.min(COOP_MAX_FIGHT_TIMER_MS, liveMs + LAB_CLEANSE_GIFT_TIME_BONUS_MS));
            }
          }
          if (msg.toPlayerId !== localPid) return;
          const fromName = resolveActorName(msg.fromPlayerId);
          if (msg.kind === 'wild_card' || msg.kind === 'heal' || msg.kind === 'cleanse') {
            onGiftReceivedRef.current?.(msg.kind, fromName);
            showNotice(
              msg.kind === 'heal'
                ? `${fromName} gave you a heart!`
                : msg.kind === 'wild_card'
                  ? `${fromName} gave you a card of every color!`
                  : `${fromName} gave you a shield and 6 seconds!`,
            );
          }
          return;
        }
        case 'EMOTE_RECEIVED': {
          if (msg.fromPlayerId === localPid || isCrazyGamesChatDisabled()) return;
          const fromName = resolveActorName(msg.fromPlayerId);
          const text = msg.text?.trim() || LAB_EMOTE_LABELS[msg.emote] || msg.emote;
          pushRecentEmote({
            id: `peak-emote-${msg.seq}-${++emoteSeqRef.current}`,
            fromPlayerId: msg.fromPlayerId,
            fromName,
            emote: msg.emote,
            text,
            sentAt: msg.sentAt || Date.now(),
          });
          return;
        }
        case 'PLAYER_CAGED': {
          // Your own is said by the page over the board.
          if (msg.playerId !== localPid) showNotice(`${resolveActorName(msg.playerId)} is out of hearts!`);
          return;
        }
        case 'PLAYER_REVIVED': {
          showNotice(msg.playerId === localPid ? 'You are back!' : `${resolveActorName(msg.playerId)} is back!`);
          return;
        }
        default:
          break;
      }

      if (handledByCore) return;

      switch (msg.type) {
        case 'PLAYER_PRESENCE':
          setSnapshot(prev => (prev ? { ...prev, players: msg.players } : prev));
          if (msg.player.playerId !== localPid) tellPresence(msg.player.playerId, msg.event);
          break;
        case 'PHASE_READY_UPDATED':
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  phaseReady: { ...msg.phaseReady },
                  players: prev.players.map(p => ({
                    ...p,
                    phaseReady: Boolean(msg.phaseReady[p.playerId]),
                  })),
                }
              : prev,
          );
          break;
        case 'PHASE_ADVANCED': {
          if (msg.fromPhase === 'lobby' && msg.toPhase === 'fight') {
            climbLedgerRef.current = [];
            setClimbComparison(null);
            setLastFightComparison(null);
            setLastFightBreakdowns({});
          }
          lastStartedFightKeyRef.current = null;
          const nextSnap: CoopRoomSnapshot | null = currentSnap
            ? {
                ...currentSnap,
                phase: msg.toPhase,
                act: msg.act,
                floor: msg.floor,
                phaseReady: {},
                fight: msg.toPhase === 'victory' || msg.toPhase === 'defeat' ? currentSnap.fight : null,
                players: currentSnap.players.map(p => ({ ...p, phaseReady: false })),
              }
            : null;
          if (nextSnap) {
            setSnapshot(nextSnap);
            notifyPhaseIfChanged(nextSnap);
          }
          break;
        }
        case 'FIGHT_STARTED': {
          const startRemMs =
            typeof msg.fight.timerRemainingMs === 'number'
              ? msg.fight.timerRemainingMs
              : msg.fight.timerSec * 1000;
          lastSyncedTimerStampRef.current = `${msg.fight.fightId}:${msg.fight.timerRemainingMs ?? 'none'}:${msg.fight.timerUpdatedAt ?? msg.fight.startedAt}`;
          bumpTimerSync(startRemMs);
          setLastFightBreakdowns(msg.fight.breakdownByPlayer ?? {});
          const nextSnap: CoopRoomSnapshot | null = currentSnap
            ? { ...currentSnap, phase: 'fight', fight: msg.fight }
            : null;
          if (nextSnap) {
            setSnapshot(nextSnap);
            notifyFightStartedOnce(msg.fight, nextSnap);
            notifyPhaseIfChanged(nextSnap);
          }
          break;
        }
        case 'FIGHT_ENDED': {
          const players = currentSnap?.players ?? [];
          recordFinishedFloorComparison(msg.fight, players, localPid, currentSnap?.floor);
          if (msg.fight.breakdownByPlayer) {
            setLastFightBreakdowns(prev => ({ ...prev, ...msg.fight.breakdownByPlayer }));
          }
          const nextSnap: CoopRoomSnapshot | null = currentSnap
            ? {
                ...currentSnap,
                phase: msg.nextPhase,
                fight: msg.fight,
                phaseReady: {},
                players: currentSnap.players.map(p => ({ ...p, phaseReady: false })),
              }
            : null;
          if (nextSnap) {
            setSnapshot(nextSnap);
            notifyFightEndedOnce(msg.outcome, msg.nextPhase, msg.fight, nextSnap);
            notifyPhaseIfChanged(nextSnap);
          }
          break;
        }
      }
    },
    [
      bumpTimerSync,
      clientRef,
      handleSharedServerMessage,
      notifyFightEndedOnce,
      notifyFightStartedOnce,
      notifyPhaseIfChanged,
      pushRecentEmote,
      recordFinishedFloorComparison,
      resolveActorName,
      sayAgain,
      setLastFightBreakdowns,
      setLastFightComparison,
      setSnapshot,
      showNotice,
      snapshotRef,
      spawnAllyVolley,
      tellPresence,
    ],
  );

  const handleSnapshot = useCallback(
    (nextSnap: CoopRoomSnapshot) => {
      // Guard against joining a Starfall Summit / Adventure room or talking to an outdated server without 'lab' mode.
      if (nextSnap.mode && nextSnap.mode !== 'lab') {
        labSeats.clear(nextSnap.code);
        clearLabRunSnapshot(nextSnap.code);
        disposeClient();
        resetCoreState();
        resetLabTelemetry();
        setErrorMessage('That code is from an older game. Ask your friend for a new one.');
        return;
      }

      if (nextSnap.phase !== 'lobby') {
        clearStartingClimbLock();
      } else {
        clearLabRunSnapshot(nextSnap.code);
      }

      setSnapshot(nextSnap);
      setRoomCode(nextSnap.code);
      setErrorMessage(null);

      const client = clientRef.current;
      const localPid = client?.getPlayerId() ?? '';
      const local = nextSnap.players.find(p => p.playerId === localPid) ?? null;

      if (nextSnap.fight?.breakdownByPlayer) {
        setLastFightBreakdowns(prev => ({ ...prev, ...nextSnap.fight!.breakdownByPlayer }));
      }

      if (nextSnap.fight?.outcome === 'active') {
        const timerStamp = `${nextSnap.fight.fightId}:${nextSnap.fight.timerRemainingMs ?? 'none'}:${nextSnap.fight.timerUpdatedAt ?? nextSnap.fight.startedAt}`;
        if (lastSyncedTimerStampRef.current !== timerStamp) {
          lastSyncedTimerStampRef.current = timerStamp;
          const remMs =
            typeof nextSnap.fight.timerRemainingMs === 'number'
              ? nextSnap.fight.timerRemainingMs
              : Math.max(
                  0,
                  nextSnap.fight.timerSec * 1000 - Math.max(0, Date.now() - nextSnap.fight.startedAt),
                );
          bumpTimerSync(remMs);
        }

        notifyFightStartedOnce(nextSnap.fight, nextSnap);
        const serverAcked = localPid ? (nextSnap.fight.damageByPlayer[localPid] ?? 0) : 0;
        hitsRef.current.settle(serverAcked);
        lastAckedSnapshotSeqRef.current = Math.max(lastAckedSnapshotSeqRef.current, nextSnap.seq);
      } else if (nextSnap.fight && localPid) {
        lastSyncedTimerStampRef.current = null;
        recordFinishedFloorComparison(nextSnap.fight, nextSnap.players, localPid, nextSnap.floor);
        notifyFightEndedOnce(nextSnap.fight.outcome, nextSnap.phase, nextSnap.fight, nextSnap);
      } else {
        lastSyncedTimerStampRef.current = null;
        setSharedTimerSync(null);
      }

      notifyPhaseIfChanged(nextSnap);

      const isActiveClimbPhase =
        nextSnap.phase !== 'lobby' && nextSnap.phase !== 'victory' && nextSnap.phase !== 'defeat';
      if (nextSnap.phase === 'victory' || nextSnap.phase === 'defeat') {
        labSeats.clearPersistent(nextSnap.code);
      }
      if (local) {
        labSeats.save(
          {
            roomCode: nextSnap.code,
            playerId: local.playerId,
            sessionToken: client?.getSessionToken() ?? null,
            fighter: migrateCharacterName(local.fighter),
            ...(isActiveClimbPhase ? { savedAt: Date.now() } : {}),
          },
          { persistent: isActiveClimbPhase },
        );
      }
    },
    [
      bumpTimerSync,
      clearStartingClimbLock,
      clientRef,
      disposeClient,
      notifyFightEndedOnce,
      notifyFightStartedOnce,
      notifyPhaseIfChanged,
      recordFinishedFloorComparison,
      resetCoreState,
      resetLabTelemetry,
      setErrorMessage,
      setLastFightBreakdowns,
      setRoomCode,
      setSharedTimerSync,
      setSnapshot,
    ],
  );

  /** There is no way back into this team: what was on screen goes, and the team page says why. */
  const loseTeam = useCallback(
    (rawMessage?: string, keepSeat = false) => {
      const friendly = sayCoopError(rawMessage, 'You were taken off the team.');
      const code = snapshotRef.current?.code ?? clientRef.current?.getRoomCode() ?? null;
      if (!keepSeat) { labSeats.clear(code); clearLabRunSnapshot(code); }
      disposeClient();
      resetCoreState();
      resetLabTelemetry();
      setNotice(null);
      setErrorMessage(friendly);
      setComeback(findCoopComeback());
      onTeamLostRef.current?.(friendly);
    },
    [clientRef, disposeClient, resetCoreState, resetLabTelemetry, setErrorMessage, setNotice, snapshotRef],
  );

  const ensureClient = useCallback(
    (savedPlayerId?: string): CoopClientLike => {
      if (clientRef.current) {
        if (!savedPlayerId || clientRef.current.getPlayerId() === savedPlayerId) {
          return clientRef.current;
        }
        disposeClient();
      }
      const client = clientFactoryRef.current({
        serverUrl: coopServer,
        playerId: savedPlayerId,
        name: playerNameRef.current,
        fighter: fighterRef.current,
        mode: 'lab',
      });
      client.onSnapshot(handleSnapshot);
      client.onMessage(handleServerMessage);
      client.onStatusChange((status, detail) => {
        clientStatusRef.current = status;
        setClientStatus(status);
        if (status === 'connected') {
          setCreating(false);
          setErrorMessage(null);
          lastSyncedBuildHashRef.current = null;
          rejoinedRef.current = snapshotRef.current !== null;
        } else if (status === 'error' && detail) {
          setCreating(false);
          // With a team already on screen the client only gives up when the team itself is gone.
          if (snapshotRef.current) { loseTeam('Your team has stopped climbing.'); return; }
          setErrorMessage(sayCoopError(detail));
        }
      });
      client.onError(err => {
        setCreating(false);
        clearStartingClimbLock();
        if (err?.code === 'KICKED_BY_HOST') {
          loseTeam(err.message);
          return;
        }
        if (err?.code === 'OPEN_ELSEWHERE') { loseTeam(err.message, true); return; }
        if (snapshotRef.current && err?.code === 'ROOM_NOT_FOUND') { loseTeam('Your team has stopped climbing.'); return; }
        if (
          !snapshotRef.current &&
          (err?.code === 'ROOM_NOT_FOUND' || err?.code === 'ROOM_FULL' || err?.code === 'INVALID_PHASE')
        ) {
          const failedCode = clientRef.current?.getRoomCode() ?? null;
          const gone = err.code === 'ROOM_NOT_FOUND' && failedCode !== null && labSeats.load(failedCode) !== null;
          if (failedCode && err.code === 'ROOM_NOT_FOUND') {
            labSeats.clear(failedCode);
            clearLabRunSnapshot(failedCode);
          }
          disposeClient();
          clientStatusRef.current = 'idle';
          setClientStatus('idle');
          setRoomCode(null);
          setComeback(findCoopComeback());
          setErrorMessage(gone ? 'Your team has stopped climbing.' :
            sayCoopError(
              err?.message,
              err.code === 'ROOM_NOT_FOUND'
                ? 'There is no team with this code. Ask your friend for a new one.'
                : 'That did not work. Ask your friend for a new code.',
            ),
          );
          return;
        }
        setErrorMessage(sayCoopError(err?.message, 'No connection. Check your internet and try again.'));
      });
      clientRef.current = client;
      return client;
    },
    [
      clearStartingClimbLock,
      clientRef,
      coopServer,
      disposeClient,
      loseTeam,
      handleServerMessage,
      handleSnapshot,
      setClientStatus,
      setCreating,
      setErrorMessage,
      setRoomCode,
      snapshotRef,
    ],
  );

  const createRoom = useCallback(async () => {
    setErrorMessage(null);
    setCreating(true);
    try {
      disposeClient();
      const client = ensureClient();
      const res = await client.createAndJoin({
        mode: 'lab',
        name: playerNameRef.current,
        fighter: fighterRef.current,
      });
      if (res.mode && res.mode !== 'lab') {
        disposeClient();
        setCreating(false);
        setClientStatus('error');
        setRoomCode(null);
        setErrorMessage('That did not work. Try again in a minute.');
        return;
      }
      setRoomCode(res.code);
      setCreating(false);
    } catch (err) {
      setCreating(false);
      setClientStatus('error');
      setErrorMessage(
        sayCoopError(err, 'That did not work. Check your internet and try again.'),
      );
    }
  }, [disposeClient, ensureClient, setClientStatus, setCreating, setErrorMessage, setRoomCode]);

  const joinRoom = useCallback(
    (rawCode: string) => {
      const normalized = readRoomCode(rawCode);
      if (!normalized) {
        setErrorMessage('A code has 4 letters or numbers.');
        return;
      }
      // Prevent duplicate concurrent WS opens (e.g. LabMode + CoopLobby auto-join effects firing on the same mount).
      const activeCode = clientRef.current?.getRoomCode();
      const activeStatus = clientRef.current?.getStatus?.() ?? clientStatusRef.current;
      if (
        activeCode === normalized &&
        (activeStatus === 'connecting' || activeStatus === 'connected' || activeStatus === 'reconnecting' || clientStatusRef.current === 'connecting')
      ) {
        return;
      }
      setErrorMessage(null);
      const saved = labSeats.load(normalized);
      const client = ensureClient(saved?.playerId);
      clientStatusRef.current = 'connecting';
      const useFighter = saved?.fighter ?? fighterRef.current;
      const joinName = resolveDefaultCoopDisplayName(
        playerName,
        { hasCustomName: socialProfile?.hasCustomName, displayName: socialProfile?.displayName },
        useFighter,
      );
      client.connect(normalized, {
        mode: 'lab',
        playerId: saved?.playerId,
        sessionToken: saved?.sessionToken ?? undefined,
        fighter: useFighter,
        name: joinName,
        joinOnly: true,
      });
    },
    [clientRef, ensureClient, playerName, setErrorMessage, socialProfile?.displayName, socialProfile?.hasCustomName],
  );

  useEffect(() => {
    const normalized = readRoomCode(initialCoopCode);
    if (!normalized || autoJoinedCodeRef.current === normalized) return;
    autoJoinedCodeRef.current = normalized;
    joinRoom(normalized);
  }, [initialCoopCode, joinRoom]);

  const leaveRoom = useCallback(() => {
    const code = roomCode ?? snapshotRef.current?.code ?? null;
    const activePhase = snapshotRef.current?.phase ?? 'lobby';
    const isMidClimbExit =
      Boolean(code) && activePhase !== 'lobby' && activePhase !== 'victory' && activePhase !== 'defeat';

    if (isMidClimbExit && code) {
      const client = clientRef.current;
      const localSnap = snapshotRef.current?.players.find(p => p.playerId === client?.getPlayerId());
      const stored = labSeats.load(code);
      const pid = client?.getPlayerId() ?? stored?.playerId;
      if (pid) {
        labSeats.save(
          {
            roomCode: code,
            playerId: pid,
            sessionToken: client?.getSessionToken() ?? stored?.sessionToken ?? null,
            fighter: localSnap ? migrateCharacterName(localSnap.fighter) : (stored?.fighter ?? fighterRef.current),
            exitedAt: Date.now(),
          },
          { persistent: true },
        );
      }
    } else {
      labSeats.clear(code);
      clearLabRunSnapshot(code);
      try {
        clientRef.current?.leaveLobby?.();
      } catch {
        /* ignore */
      }
    }

    clientRef.current?.disconnect();
    disposeClient();
    resetCoreState();
    resetLabTelemetry();
    setNotice(null);
    setComeback(findCoopComeback());
    notifyCrazyGamesLeftRoom();
  }, [clientRef, disposeClient, resetCoreState, resetLabTelemetry, roomCode, setNotice, snapshotRef]);

  // Sync CrazyGames room joinability whenever roomCode, phase, or party size changes.
  const activeCrazyGamesRoomCode = roomCode ?? snapshot?.code ?? null;
  const activeCrazyGamesPhase = snapshot?.phase ?? 'lobby';
  const activeCrazyGamesPlayerCount = snapshot?.players?.length ?? 1;
  useEffect(() => {
    if (!activeCrazyGamesRoomCode) return;
    const isJoinable = activeCrazyGamesPhase === 'lobby' && activeCrazyGamesPlayerCount < COOP_MAX_PLAYERS;
    updateCrazyGamesRoom({
      roomId: activeCrazyGamesRoomCode,
      isJoinable,
      inviteParams: isJoinable ? { coop: activeCrazyGamesRoomCode } : null,
    });
  }, [activeCrazyGamesRoomCode, activeCrazyGamesPhase, activeCrazyGamesPlayerCount]);

  useEffect(() => () => {
    if (snapshotRef.current?.code) {
      notifyCrazyGamesLeftRoom();
    }
  }, [snapshotRef]);

  const tellLobby = useCallback((patch: CoopWishes['lobby']) => {
    wishRef.current.lobby = { ...wishRef.current.lobby, ...patch };
    clientRef.current?.updateLobby(patch);
  }, [clientRef]);

  const setReady = useCallback((ready: boolean) => {
    if (clientRef.current && Boolean(clientRef.current.getLocalPlayer()?.ready) !== ready) tellLobby({ ready });
  }, [clientRef, tellLobby]);

  const setName = useCallback((name: string): string | null => {
    const wrong = saveMyName(name);
    if (wrong) return wrong;
    playerNameRef.current = resolveDefaultCoopDisplayName(name, socialProfile, fighterRef.current);
    tellLobby({ name: playerNameRef.current });
    return null;
  }, [socialProfile, tellLobby]);

  const selectFighter = useCallback(
    (nextFighter: CharacterName) => {
      fighterRef.current = nextFighter;
      const localWardrobe = getLocalWardrobeSafe(nextFighter);
      const wireWardrobe = localWardrobe ? serializeLoadoutForCoop(localWardrobe) : undefined;
      const hasCustomProfileName = Boolean(
        playerName?.trim() || (socialProfile?.hasCustomName && socialProfile.displayName?.trim()) || getCrazyGamesUsername(),
      );
      const nextName = hasCustomProfileName ? playerNameRef.current : nextFighter;
      playerNameRef.current = nextName;
      tellLobby({
        fighter: nextFighter,
        name: nextName,
        ...(wireWardrobe && Object.keys(wireWardrobe).length > 0 ? { wardrobe: wireWardrobe } : {}),
      });
    },
    [playerName, socialProfile?.displayName, socialProfile?.hasCustomName, tellLobby],
  );

  const kickPlayer = useCallback(
    (targetPlayerId: string) => {
      if (!targetPlayerId) return;
      clientRef.current?.kickPlayer?.(targetPlayerId);
    },
    [clientRef],
  );

  const chooseDifficulty = useCallback((id: LabDifficultyId) => { tellLobby(labDifficultyToWire(id)); }, [tellLobby]);

  const startClimb = useCallback(
    (seed?: number) => {
      const c = clientRef.current;
      if (!c || startingClimbRef.current) return;
      if (snapshotRef.current && snapshotRef.current.phase !== 'lobby') return;
      startingClimbRef.current = true;
      setStartingClimb(true);
      if (startingClimbTimerRef.current !== null) clearTimeout(startingClimbTimerRef.current);
      startingClimbTimerRef.current = setTimeout(() => {
        startingClimbRef.current = false;
        setStartingClimb(false);
        startingClimbTimerRef.current = null;
      }, 4500);
      if (!c.getLocalPlayer()?.ready) {
        c.updateLobby({ ready: true });
      }
      c.startClimb({ seed: typeof seed === 'number' && seed > 0 ? seed : Math.floor(Math.random() * 2 ** 31) });
    },
    [clientRef, snapshotRef],
  );

  startClimbRef.current = startClimb;

  const startFloorFight = useCallback(
    ({ floor, foeName, foeMaxHp, timerSec, fightId }: StartLabFloorFightPayload) => {
      const client = clientRef.current;
      if (!client) return;
      const snap = snapshotRef.current;
      const players = snap?.players ?? [];
      const localPid = client.getPlayerId();
      if (players.length > 0 && !isEffectivePartyLeader(players, localPid)) return;

      const safeFloor = Math.max(1, Math.round(floor));
      const nodeId = `lab-f${safeFloor}`;
      if (snap?.phase === 'fight' && snap.fight?.outcome === 'active' && snap.fight.nodeId === nodeId) {
        return;
      }

      // The fight before it is part of the key: a floor lost twice can be started twice.
      const startKey = `${snap?.code ?? roomCode ?? 'peak'}:${nodeId}:${snap?.phase ?? 'fight'}:${snap?.fight?.fightId ?? ''}`;
      if (lastStartedFightKeyRef.current === startKey) return;
      lastStartedFightKeyRef.current = startKey;

      const bossMaxHp = Math.max(COOP_MIN_BOSS_HP, Math.round(foeMaxHp));
      const safeTimerSec = Math.max(10, Math.round(timerSec));
      const resolvedFightId = fightId ?? `peak-${snap?.code ?? roomCode ?? 'coop'}-f${safeFloor}-${Date.now()}`;

      hitsRef.current.start();
      lastAckedSnapshotSeqRef.current = -1;
      lastReportedHeartsRef.current = null;

      client.startFight({
        fightId: resolvedFightId,
        nodeId,
        foeName,
        bossMaxHp,
        totalWaves: 1,
        timerSec: safeTimerSec,
      });
    },
    [clientRef, roomCode, snapshotRef],
  );

  const reportMatchDamage = useCallback(
    ({ amount, combo, isRainbow, dominantSourceRef }: ReportLabMatchDamagePayload) => {
      const client = clientRef.current;
      const dmg = Math.max(0, Math.round(amount));
      if (!client || dmg <= 0) return;

      const label = encodeCoopVfxLabel(resolveLabCoopVfxSource(dominantSourceRef, isRainbow));
      const hit = {
        amount: dmg,
        combo: Math.max(0, Math.round(combo)),
        ...(isRainbow ? { isRainbow: true } : {}),
        ...(label ? { label } : {}),
      };
      hitsRef.current.land(hit);
      // Back on the line, but the room has not said yet what it knows: `sayAgain` sends this one with the others.
      if (!rejoinedRef.current) client.dealDamage(hit);
      setGiftCharge(prev => Math.min(COOP_GIFT_CHARGE_MAX, prev + 1));
    },
    [clientRef, setGiftCharge],
  );

  const reportTimeDelta = useCallback(
    (deltaSec: number) => {
      if (!Number.isFinite(deltaSec) || deltaSec === 0) return;
      if (rejoinedRef.current || clientRef.current?.sendTimeDelta?.(deltaSec) === false) wishRef.current.secs += deltaSec;
    },
    [clientRef],
  );

  const reportHearts = useCallback(
    (hearts: number, maxHearts: number, combo?: number) => {
      const client = clientRef.current;
      if (!client) return;
      const safeMax = Math.max(1, Math.round(maxHearts));
      const safeHearts = Math.max(0, Math.min(safeMax, Math.round(hearts)));
      const safeCombo = typeof combo === 'number' && Number.isFinite(combo) ? Math.max(0, Math.round(combo)) : undefined;
      const prev = lastReportedHeartsRef.current;
      if (prev && prev.hearts === safeHearts && prev.maxHearts === safeMax && prev.combo === safeCombo) {
        return;
      }
      lastReportedHeartsRef.current = { hearts: safeHearts, maxHearts: safeMax, combo: safeCombo, at: momentOf(snapshotRef.current ?? client.getSnapshot()) };
      client.updateHearts(safeHearts, {
        maxHearts: safeMax,
        ...(safeCombo !== undefined ? { combo: safeCombo } : {}),
      });
    },
    [clientRef, snapshotRef],
  );

  const reportTimeout = useCallback(() => {
    clientRef.current?.reportFightTimeout?.();
  }, [clientRef]);

  const submitFloorBreakdown = useCallback(
    (
      fightId: string | null | undefined,
      run: LabRunState,
      fight: Pick<LabFightState, 'matchHistory' | 'floor' | 'enemy'>,
    ) => {
      const client = clientRef.current;
      const localId = client?.getPlayerId();
      const base = buildLabCoopDamageBreakdown(run, fight);
      const localWardrobe = getLocalWardrobeSafe(run.fighter);
      const wireWardrobe = localWardrobe ? serializeLoadoutForCoop(localWardrobe) : undefined;
      const breakdown: CoopPlayerDamageBreakdown = {
        ...base,
        ...(wireWardrobe && Object.keys(wireWardrobe).length > 0 ? { wardrobe: wireWardrobe } : {}),
      };
      if (localId) {
        setLastFightBreakdowns(prev => ({ ...prev, [localId]: breakdown }));
      }
      const effectiveFightId =
        fightId ||
        snapshotRef.current?.fight?.fightId ||
        `peak-${snapshotRef.current?.code ?? 'coop'}-f${fight.floor}`;
      if (client && effectiveFightId) {
        client.submitFightBreakdown?.(effectiveFightId, breakdown);
      }
    },
    [clientRef, setLastFightBreakdowns, snapshotRef],
  );

  const sendCombatGift = useCallback(
    (kind: CoopCombatGiftKind, targetPlayerId?: string): boolean => {
      const client = clientRef.current;
      const snap = snapshotRef.current;
      if (!client || !snap || snap.phase !== 'fight' || snap.fight?.outcome !== 'active') return false;
      const localPid = client.getPlayerId();
      const me = snap.players.find(p => p.playerId === localPid);
      if (me?.caged) return false;
      const allies = snap.players.filter(p => p.playerId !== localPid && p.connected && !p.caged);
      if (allies.length === 0) return false;
      if (targetPlayerId && !allies.some(a => a.playerId === targetPlayerId)) return false;

      const sent = client.sendGift(kind, targetPlayerId ? { targetPlayerId } : undefined) === true;
      if (!sent) return false;
      setGiftCharge(0);
      const target = targetPlayerId ? allies.find(a => a.playerId === targetPlayerId) : allies[0];
      const targetName = target ? resolveActorName(target.playerId) : 'your friend';
      showNotice(kind === 'heal' ? `You gave ${targetName} a heart!` : kind === 'wild_card' ? `You gave ${targetName} a card of every color!` : `You gave ${targetName} a shield and 6 seconds!`);
      return true;
    },
    [clientRef, resolveActorName, setGiftCharge, showNotice, snapshotRef],
  );

  const sendEmote = useCallback(
    (emote: CoopEmoteKind | string, text?: string): boolean => {
      if (isCrazyGamesChatDisabled()) return false;
      const client = clientRef.current;
      if (!client) return false;
      const kind = isCoopEmoteKind(emote) ? emote : toCoopEmoteKind(emote);
      const wireText = text ?? (isCoopEmoteKind(emote) ? undefined : emote);
      return client.sendEmote(kind, wireText) === true;
    },
    [clientRef],
  );

  const setShopReady = useCallback(
    (ready: boolean, force?: boolean): boolean => {
      const client = clientRef.current;
      if (!client) return false;
      wishRef.current.shopReady = ready;
      return (
        client.setPhaseReady(ready, {
          nextPhase: 'fight',
          ...(force ? { force: true } : {}),
        }) === true
      );
    },
    [clientRef],
  );

  const startEndlessShop = useCallback(
    (nextFloor: number): boolean => {
      const client = clientRef.current;
      if (!client) return false;
      return (
        client.setPhase('shop', {
          floor: Math.max(1, Math.round(nextFloor)),
          currentNodeId: null,
        }) === true
      );
    },
    [clientRef],
  );

  const returnToLobby = useCallback((): boolean => {
    const client = clientRef.current;
    if (!client) return false;
    const code = roomCode ?? snapshotRef.current?.code ?? null;
    clearLabRunSnapshot(code);
    lastStartedFightKeyRef.current = null;
    lastNotifiedFightStartIdRef.current = null;
    lastNotifiedFightEndKeyRef.current = null;
    return client.setPhase('lobby', { act: 1, floor: 1, currentNodeId: null }) === true;
  }, [clientRef, roomCode, snapshotRef]);

  const saveLocalRun = useCallback(
    (run: LabRunState) => {
      const code = roomCode ?? snapshotRef.current?.code ?? null;
      saveLabRunSnapshot(code, run);
    },
    [roomCode, snapshotRef],
  );

  const loadLocalRun = useCallback(
    (codeOverride?: string | null): LabRunState | null => {
      const code = codeOverride ?? roomCode ?? snapshotRef.current?.code ?? null;
      return loadLabRunSnapshot(code);
    },
    [roomCode, snapshotRef],
  );

  const syncBuildState = useCallback(
    (run: LabRunState) => {
      const client = clientRef.current;
      if (!client) return;
      const build = serializeLabBuildForCoop(run);
      lastBuildRef.current = build;
      const hash = JSON.stringify(build);
      if (hash === lastSyncedBuildHashRef.current) return;
      const synced = client.syncPlayerState?.(build);
      if (synced !== false) lastSyncedBuildHashRef.current = hash;
    },
    [clientRef],
  );

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, [setErrorMessage]);

  const localPid = clientRef.current?.getPlayerId() ?? '';
  const rawPlayers = useMemo(() => (snapshot?.players ?? []).slice(0, COOP_MAX_PLAYERS), [snapshot?.players]);
  const displayNameMap = useMemo(() => disambiguateCoopPlayerNames(rawPlayers), [rawPlayers]);
  const phaseReadyByPlayer = useMemo<Readonly<Record<string, boolean>>>(
    () => snapshot?.phaseReady ?? {},
    [snapshot?.phaseReady],
  );

  const crew = useMemo<readonly CrewClimber[]>(() => {
    const climbed = new Map((climbComparison?.players ?? []).map(p => [p.playerId, p]));
    return [...rawPlayers]
      .sort((a, b) => (a.playerId === localPid ? -1 : b.playerId === localPid ? 1 : 0))
      .map((p, i) => {
        const wardrobe = p.wardrobe ?? p.build?.wardrobe, told = climbed.get(p.playerId);
        const stats = (p.build?.stats ?? {}) as CrewStats;
        return {
          id: p.playerId, name: displayNameMap.get(p.playerId) ?? p.name, hero: migrateCharacterName(p.fighter), isLocal: p.playerId === localPid,
          color: COOP_PLAYER_PALETTE[i % COOP_PLAYER_PALETTE.length], ...(wardrobe ? { wardrobe } : {}),
          stats: { ...stats, totalDamage: Math.max(told?.totalDamage ?? 0, Number(stats.totalDamage) || 0), totalMatches: Math.max(told?.sets ?? 0, Number(stats.totalMatches) || 0) },
        };
      });
  }, [rawPlayers, displayNameMap, localPid, climbComparison]);

  const playerViews = useMemo(
    () => rawPlayers.map(p => toLabPlayerView(p, displayNameMap, phaseReadyByPlayer)),
    [rawPlayers, displayNameMap, phaseReadyByPlayer],
  );
  const localRaw = useMemo(
    () => rawPlayers.find(p => p.playerId === localPid) ?? null,
    [rawPlayers, localPid],
  );
  const alliesRaw = useMemo(
    () => rawPlayers.filter(p => p.playerId !== localPid),
    [rawPlayers, localPid],
  );
  const localPlayer = useMemo(
    () => playerViews.find(p => p.playerId === localPid) ?? null,
    [playerViews, localPid],
  );
  const allyPlayers = useMemo(
    () => playerViews.filter(p => p.playerId !== localPid),
    [playerViews, localPid],
  );
  const allyPlayer = allyPlayers[0] ?? null;

  const activeRoomCode = roomCode ?? snapshot?.code ?? null;
  const isCoop = Boolean(activeRoomCode);
  const connectionState = mapCoopConnectionStatus(clientStatus, creating);
  const isHost = useMemo(() => isEffectivePartyLeader(rawPlayers, localPid), [rawPlayers, localPid]);
  const partySize = useMemo(
    () => (isCoop ? clampCoopPartySize(Math.max(1, rawPlayers.length || 1)) : 1),
    [isCoop, rawPlayers.length],
  );

  const canStartClimb = Boolean(
    isHost &&
      connectionState === 'connected' &&
      alliesRaw.length >= 1 &&
      alliesRaw.every(a => a.ready && a.connected),
  );

  // The one who starts a floor can lose the line at that very moment, and somebody else leads now: say it again.
  const stuck = Boolean(isHost && connectionState === 'connected' && snapshot?.phase === 'fight' && !snapshot.fight);
  useEffect(() => {
    if (!stuck) return;
    let timer: ReturnType<typeof setTimeout>;
    const again = () => {
      const snap = snapshotRef.current;
      if (!snap || snap.phase !== 'fight' || snap.fight) return;
      lastStartedFightKeyRef.current = null;
      onServerPhaseChangeRef.current?.(snap);
      timer = setTimeout(again, FLOOR_STUCK_AGAIN_MS);
    };
    timer = setTimeout(again, FLOOR_STUCK_MS);
    return () => clearTimeout(timer);
  }, [stuck, snapshotRef]);

  const readyCountInShop = useMemo(
    () => rawPlayers.filter(p => Boolean(phaseReadyByPlayer[p.playerId])).length,
    [rawPlayers, phaseReadyByPlayer],
  );
  const allReadyInShop = Boolean(rawPlayers.length > 0 && readyCountInShop === rawPlayers.length);
  const localReadyInShop = Boolean(localPid && phaseReadyByPlayer[localPid]);
  const canForceAdvanceShop = useMemo(() => {
    if (!isCoop || !isHost || snapshot?.phase !== 'shop') return false;
    const connected = rawPlayers.filter(p => p.connected);
    return (
      alliesRaw.some(a => !a.connected) &&
      connected.length > 0 &&
      connected.every(p => Boolean(phaseReadyByPlayer[p.playerId]))
    );
  }, [isCoop, isHost, snapshot?.phase, rawPlayers, alliesRaw, phaseReadyByPlayer]);

  const canSendGift = Boolean(
    isCoop &&
      connectionState === 'connected' &&
      snapshot?.phase === 'fight' &&
      snapshot.fight?.outcome === 'active' &&
      !localRaw?.caged &&
      giftCharge >= COOP_GIFT_CHARGE_MAX &&
      alliesRaw.some(a => a.connected && !a.caged),
  );

  return {
    roomCode: activeRoomCode,
    connectionState,
    errorMessage,
    snapshot,
    isCoop,
    isHost,
    localPlayerId: localPid,
    startingClimb,
    localPlayer,
    allyPlayers,
    allyPlayer,
    crew,
    partySize,
    canStartClimb,
    allReadyInShop,
    readyCountInShop,
    localReadyInShop,
    canForceAdvanceShop,
    lastFloorComparison: lastFightComparison,
    climbComparison,
    lastFightBreakdowns,
    allyVolleys,
    sharedTimerSync,
    giftCharge,
    giftChargeMax: COOP_GIFT_CHARGE_MAX,
    canSendGift,
    recentEmote,
    bannerToast: notice,
    createRoom,
    joinRoom,
    leaveRoom,
    setReady,
    setName,
    comeback,
    selectFighter,
    kickPlayer,
    chooseDifficulty,
    startClimb,
    startFloorFight,
    reportMatchDamage,
    reportTimeDelta,
    reportHearts,
    reportTimeout,
    submitFloorBreakdown,
    sendCombatGift,
    sendEmote,
    setShopReady,
    startEndlessShop,
    returnToLobby,
    syncBuildState,
    saveLocalRun,
    loadLocalRun,
    clearError,
  };
};
