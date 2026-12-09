/**
 * Starfall Summit — 2P Co-Op Session Controller Hook (`useCoopSummit`).
 *
 * Connects the cross-platform `CoopClient` (`src/coop/client.ts`) to every
 * Summit screen:
 *  - Lobby (create/join, auto-join from `?mode=summit&coop=CODE`, fighter/ready/start)
 *  - Map voting (`VOTE_NODE` → `NODE_SELECTED`)
 *  - Authoritative combat sync (`CoopCombatSession` for `AdventureRun`)
 *  - Phase Ready barriers (`PHASE_READY` → `PHASE_ADVANCED`) across Reward, Shop,
 *    Campfire, Event, Treasure, and Preview
 *  - Cross-player Shop & Campfire gifts (`shop_gift`: heal, weapon, forge spark)
 *  - Mid-climb reload & reconnect recovery (persists room session per tab via
 *    `sessionStorage` and immediately hydrates from DO `SNAPSHOT`).
 *
 * Strictly obeys NShapes performance/battery guardrails: zero raw `AppState`,
 * `visibilitychange`, `setInterval`, or `useFrameCallback`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterName } from '@/types';
import type { RunState, ScalingPassiveId } from '@/adventure/types';
import { decodeCoopVfxLabel, encodeCoopVfxLabel } from '@/adventure/fx/coopAllyVolley';
import { scalingPassivesForFighter } from '@/adventure/data/passives';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { getArmoryWeapon } from '@/adventure/data/armory';
import type {
  CoopCombatTimeSyncCallbacks,
  CoopCombatTimeSyncState,
} from '@/adventure/hooks/useCoopFightSync';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { normalizeCoopRoomCode } from '@/adventure/dailySeed';
import { storage } from '@/utils/storage';
import { CoopClient } from '@/coop/client';
import { COOP_DEFAULT_MAX_HEARTS, COOP_PLAYER_PALETTE } from '@/coop/protocol';
import { createRng, randomSeed } from '@/adventure/engine/rng';
import type { WardrobeLoadout } from '@/rig/types';
import {
  hasCustomWardrobeStyle,
  serializeLoadoutForCoop,
  WardrobeStorage,
} from '@/rig/wardrobeStore';
import { FINAL_SUMMIT_ACT } from '../data/encounters';
import {
  extractFloorHighlight,
  mergeClimbHighlights,
  toCoopHighlightStats,
} from '../engine/summitRecap';
import {
  clampCoopPartySize,
  isCoopPartySize,
  spireEncounterLoadout,
  spireEncounterToLevel,
} from '../engine/bridge';
import {
  applyCoopCampfireDuoForge,
  applyCoopCampfireHealAlly,
  applyCoopReceivedDuoForgeSpark,
  applyCoopReceivedHeal,
  applyCoopReceivedWeaponGift,
  applyCoopShopGiftHeal,
  applyCoopShopGiftWeapon,
  COOP_SHOP_GIFT_HEAL_AMOUNT,
  evaluateMapVoteConsensus,
} from '../engine/coopHelpers';
import { generateActMap, reachableNodeIds } from '../engine/mapGen';
import {
  cancelSpirePreview,
  clampSpireRunHearts,
  computeSummitInterest,
  createSpireRun,
  finishSpireRewards,
  hasSpireOneHpLock,
  leaveCampfire,
  leaveEvent,
  leaveShop,
  leaveTreasure,
  rollEvolutionOptions,
  rollSkillNodeOptions,
  rollSynergyWeapons,
  selectSpireNode,
  shouldOfferScalingPassiveDraft,
  startSpireEncounter,
} from '../engine/runState';
import type {
  CoopDamageComparison,
  CoopPlayerDamageSeries,
  SpireBattleChallenge,
  SpireCampfireState,
  SpireClimbHighlights,
  SpireCoopCampfireConfig,
  SpireCoopConnectionState,
  SpireCoopMapVotes,
  SpireCoopPlayerView,
  SpireCoopReadyBarrier,
  SpireCoopShopConfig,
  SpireEventState,
  SpireRewardBundle,
  SpireRun,
  SpireRunStats,
  SpireShopState,
  SpireTreasureState,
} from '../types';
import type {
  CoopAllyStatus,
  CoopFightSnapshot,
  CoopClientLike,
  CoopClientOptions,
  CoopCombatGiftKind,
  CoopCombatSession,
  CoopConnectionStatus,
  CoopEmoteKind,
  CoopInboundEvent,
  CoopPhase,
  CoopPlayerBuildState,
  CoopPlayerDamageBreakdown,
  CoopPlayerInfo,
  CoopRoomSnapshot,
  CoopServerMessage,
} from './coopContracts';

const MAX_INBOUND_EVENTS = 60;
const GIFT_CHARGE_MAX = 3;
const NOTICE_DURATION_MS = 4000;
const SESSION_KEY_PREFIX = 'nshapes_spire_coop_v1_';
const PERSISTENT_SESSION_PREFIX = 'spire_coop_resumable_v1_';
const RESUMABLE_SESSION_TTL_MS = 6 * 60 * 60 * 1000;

interface StoredCoopSession {
  roomCode: string;
  playerId: string;
  sessionToken?: string | null;
  fighter: CharacterName;
  run?: SpireRun | null;
  /** Timestamp set when player exits mid-climb (enables cross-tab / mobile safari resume without colliding with live 2-tab tests) */
  exitedAt?: number;
  /** Timestamp updated while actively climbing so tab crash / fresh-tab rejoin restores exact identity & latest build */
  savedAt?: number;
}

const getSessionStorage = (): Storage | null => {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // sessionStorage unavailable (e.g. private mode or React Native)
  }
  return null;
};

const parseStoredSession = (code: string, raw: string | null | undefined): StoredCoopSession | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredCoopSession>;
    if (!parsed || typeof parsed.playerId !== 'string' || typeof parsed.fighter !== 'string') {
      return null;
    }
    return {
      roomCode: code,
      playerId: parsed.playerId,
      sessionToken: parsed.sessionToken ?? null,
      fighter: migrateCharacterName(parsed.fighter),
      run: parsed.run ?? null,
      ...(typeof parsed.exitedAt === 'number' ? { exitedAt: parsed.exitedAt } : {}),
      ...(typeof parsed.savedAt === 'number' ? { savedAt: parsed.savedAt } : {}),
    };
  } catch {
    return null;
  }
};

const loadStoredSession = (code: string): StoredCoopSession | null => {
  const ss = getSessionStorage();
  if (ss) {
    try {
      const tabSession = parseStoredSession(code, ss.getItem(`${SESSION_KEY_PREFIX}${code}`));
      if (tabSession) return tabSession;
    } catch {
      // ignore
    }
  }
  // Fallback to persistent storage (React Native always, or web when a climber is
  // rejoining an active climb / exited climb from a fresh tab or mobile browser session).
  try {
    const persistent = parseStoredSession(
      code,
      storage.getString(`${PERSISTENT_SESSION_PREFIX}${code}`),
    );
    if (!persistent) return null;
    const ts = persistent.exitedAt ?? persistent.savedAt;
    if (typeof ts === 'number' && Date.now() - ts > RESUMABLE_SESSION_TTL_MS) {
      storage.remove(`${PERSISTENT_SESSION_PREFIX}${code}`);
      return null;
    }
    if (!ss || typeof persistent.exitedAt === 'number' || typeof persistent.savedAt === 'number') {
      return persistent;
    }
  } catch {
    // storage unavailable
  }
  return null;
};

const saveStoredSession = (session: StoredCoopSession, opts?: { persistent?: boolean }): void => {
  const ss = getSessionStorage();
  if (ss) {
    try {
      ss.setItem(`${SESSION_KEY_PREFIX}${session.roomCode}`, JSON.stringify(session));
    } catch {
      // quota / unavailable
    }
  }
  if ((opts?.persistent === true) || (opts?.persistent !== false && !ss)) {
    try {
      storage.set(`${PERSISTENT_SESSION_PREFIX}${session.roomCode}`, JSON.stringify(session));
    } catch {
      // quota / unavailable
    }
  }
};

const clearPersistentStoredSession = (code?: string | null): void => {
  if (!code) return;
  try {
    storage.remove(`${PERSISTENT_SESSION_PREFIX}${code}`);
  } catch {
    // ignore
  }
};

const clearStoredSession = (code?: string | null): void => {
  if (!code) return;
  const ss = getSessionStorage();
  if (ss) {
    try {
      ss.removeItem(`${SESSION_KEY_PREFIX}${code}`);
    } catch {
      // ignore
    }
  }
  clearPersistentStoredSession(code);
};

const hashRewardKey = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const isStoredRunStale = (
  storedRun: SpireRun,
  snap: CoopRoomSnapshot,
  local: CoopPlayerInfo,
): boolean => {
  if (local.build) {
    if (typeof local.build.act === 'number' && storedRun.act < local.build.act) return true;
    if (typeof local.build.floor === 'number' && storedRun.floor < local.build.floor) return true;
  }
  if (storedRun.act < snap.act) return true;
  if (
    snap.currentNodeId !== null &&
    storedRun.currentNodeId !== snap.currentNodeId &&
    storedRun.floor < snap.floor
  ) {
    return true;
  }
  return false;
};

const getLocalWardrobeSafe = (fighter: CharacterName): WardrobeLoadout | undefined => {
  try {
    const loadout = WardrobeStorage.get(fighter);
    return hasCustomWardrobeStyle(loadout) ? loadout : undefined;
  } catch {
    return undefined;
  }
};

/** Serialize a local Summit run's character, build, economy & sub-screen state for DO persistence. */
export const serializeSpireBuildForCoop = (
  run: SpireRun,
  opts?: { wardrobe?: WardrobeLoadout; climbHighlights?: SpireClimbHighlights },
): CoopPlayerBuildState => {
  const phaseTag = { nodeId: run.currentNodeId, act: run.act, floor: run.floor };
  let phaseState: Record<string, unknown> | null = null;
  if (run.phase === 'reward' && run.reward) {
    phaseState = { ...phaseTag, reward: run.reward };
  } else if (run.phase === 'shop' && run.shop) {
    phaseState = { ...phaseTag, shop: run.shop };
  } else if (run.phase === 'campfire' && run.campfire) {
    phaseState = { ...phaseTag, campfire: run.campfire };
  } else if (run.phase === 'event' && run.event) {
    phaseState = { ...phaseTag, event: run.event };
  } else if (run.phase === 'treasure' && run.treasure) {
    phaseState = { ...phaseTag, treasure: run.treasure };
  }

  const resolvedWardrobe = opts?.wardrobe ?? getLocalWardrobeSafe(run.fighter);
  const activeHighlights = opts?.climbHighlights ?? run.climbHighlights;
  const shouldIncludeHighlights = Boolean(
    activeHighlights ||
      run.stats.floorsCleared > 0 ||
      run.stats.totalSets > 0 ||
      run.stats.totalDamage > 0,
  );
  const highlights = shouldIncludeHighlights
    ? toCoopHighlightStats(activeHighlights, run)
    : undefined;

  return {
    fighter: run.fighter,
    act: run.act,
    floor: run.floor,
    hearts: run.hearts,
    maxHearts: run.maxHearts,
    coins: run.coins,
    startingHints: run.startingHints,
    startingGraces: run.startingGraces,
    weapons: [...run.weapons],
    weaponLevels: { ...run.weaponLevels },
    ...(run.weaponStarforge ? { weaponStarforge: { ...run.weaponStarforge } } : {}),
    ...(run.equippedEvolutions ? { equippedEvolutions: { ...run.equippedEvolutions } } : {}),
    ...(run.unlockedEvolutions ? { unlockedEvolutions: [...run.unlockedEvolutions] } : {}),
    skillNodes: [...run.skillNodes],
    upgrades: { ...run.upgrades },
    ...(run.scalingPassive ? { scalingPassive: run.scalingPassive } : {}),
    extraEvolutionDurationMs: run.extraEvolutionDurationMs,
    extraEvolutionChargeBonus: run.extraEvolutionChargeBonus,
    ...(run.summitScalingRateMult !== undefined ? { summitScalingRateMult: run.summitScalingRateMult } : {}),
    ...(run.summitResonanceMult !== undefined ? { summitResonanceMult: run.summitResonanceMult } : {}),
    ...(run.summitSlotPower !== undefined ? { summitSlotPower: run.summitSlotPower } : {}),
    ...(run.awakenedEvoIds ? { awakenedEvoIds: [...run.awakenedEvoIds] } : {}),
    seenEvents: [...run.seenEvents],
    seenEnemies: [...run.seenEnemies],
    ...(run.lastChallengeKinds ? { lastChallengeKinds: [...run.lastChallengeKinds] } : {}),
    ...(run.lockedNodeChallenges ? { lockedNodeChallenges: { ...run.lockedNodeChallenges } } : {}),
    stats: {
      floorsCleared: run.stats.floorsCleared,
      skirmishesWon: run.stats.skirmishesWon,
      elitesWon: run.stats.elitesWon,
      bossesWon: run.stats.bossesWon,
      totalDamage: run.stats.totalDamage,
      biggestHit: run.stats.biggestHit,
      peakDpm: run.stats.peakDpm,
      totalSets: run.stats.totalSets,
      parries: run.stats.parries,
      perfectParries: run.stats.perfectParries,
      evolutionsForged: run.stats.evolutionsForged,
      forgedRecipeIds: run.stats.forgedRecipeIds,
      coinsSpent: run.stats.coinsSpent,
      eventsResolved: run.stats.eventsResolved,
      ...(run.stats.lastFightTimeLeftSec !== undefined ? { lastFightTimeLeftSec: run.stats.lastFightTimeLeftSec } : {}),
      ...(run.stats.lastFightTimerTotalSec !== undefined ? { lastFightTimerTotalSec: run.stats.lastFightTimerTotalSec } : {}),
    },
    ...(phaseState ? { phaseState } : {}),
    ...(resolvedWardrobe ? { wardrobe: resolvedWardrobe } : {}),
    ...(highlights ? { highlights } : {}),
  };
};

const extractPlayerLockedChallenges = (
  snapshot: CoopRoomSnapshot,
  playerId: string,
  buildLocked?: Record<string, unknown>,
): Record<string, SpireBattleChallenge[]> => {
  const out: Record<string, SpireBattleChallenge[]> = {};
  if (buildLocked) {
    for (const [nodeId, list] of Object.entries(buildLocked)) {
      if (Array.isArray(list)) {
        out[nodeId] = list as SpireBattleChallenge[];
      }
    }
  }
  if (snapshot.lockedNodeChallenges) {
    const prefix = `${playerId}:`;
    for (const [key, list] of Object.entries(snapshot.lockedNodeChallenges)) {
      if (key.startsWith(prefix) && Array.isArray(list)) {
        out[key.slice(prefix.length)] = list as SpireBattleChallenge[];
      }
    }
  }
  return out;
};

const loadDefaultCoopClient = (opts: CoopClientOptions): CoopClientLike => new CoopClient(opts);

const mapConnectionStatus = (
  status: CoopConnectionStatus,
  creating: boolean
): SpireCoopConnectionState => {
  if (creating) return 'creating';
  switch (status) {
    case 'connecting':
      return 'connecting';
    case 'connected':
      return 'connected';
    case 'reconnecting':
      return 'reconnecting';
    case 'error':
      return 'error';
    default:
      return 'idle';
  }
};

export const disambiguateCoopPlayerNames = (
  players: readonly CoopPlayerInfo[]
): Map<string, string> => {
  const counts = new Map<string, number>();
  for (const p of players) {
    const base = p.name.trim() || 'Player';
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  const out = new Map<string, string>();
  players.forEach((p, idx) => {
    const base = p.name.trim() || 'Player';
    out.set(p.playerId, (counts.get(base) ?? 0) > 1 ? `${base} (P${idx + 1})` : p.name);
  });
  return out;
};

const toPlayerView = (
  p: CoopPlayerInfo | null | undefined,
  displayNames?: ReadonlyMap<string, string>
): SpireCoopPlayerView | null => {
  if (!p) return null;
  const wardrobe = p.wardrobe ?? p.build?.wardrobe;
  const highlights = p.highlights ?? p.build?.highlights;
  return {
    playerId: p.playerId,
    role: p.role,
    name: displayNames?.get(p.playerId) ?? p.name,
    fighter: migrateCharacterName(p.fighter),
    ready: p.ready,
    connected: p.connected,
    hearts: p.hearts,
    maxHearts: p.maxHearts,
    caged: p.caged,
    ...(wardrobe ? { wardrobe } : {}),
    ...(highlights ? { highlights } : {}),
  };
};

const toEmoteKind = (raw: string): CoopEmoteKind => {
  const lower = raw.toLowerCase();
  if (lower.includes('parry')) return 'parry';
  if (lower.includes('help') || lower.includes('cage') || lower.includes('rescue')) return 'help';
  if (lower.includes('gift')) return 'gift';
  if (lower.includes('ready')) return 'ready';
  if (lower.includes('nice')) return 'nice';
  return 'cheer';
};

/**
 * Deterministically reconstruct a co-op SpireRun from an authoritative DO room
 * `SNAPSHOT` (used both when launching a new climb and when reconnecting after
 * a mid-climb page reload!).
 */
export const reconstructCoopRunFromSnapshot = (
  snapshot: CoopRoomSnapshot,
  localPlayer: CoopPlayerInfo
): SpireRun => {
  const build = localPlayer.build ?? null;
  const safeFighter = migrateCharacterName(build?.fighter ?? localPlayer.fighter);
  const partySize = clampCoopPartySize(Math.max(2, snapshot.players.length));
  const lockedChallenges = extractPlayerLockedChallenges(
    snapshot,
    localPlayer.playerId,
    build?.lockedNodeChallenges,
  );
  let next: SpireRun = {
    ...createSpireRun(safeFighter, snapshot.ascension, snapshot.seed),
    coopPartySize: partySize,
    coopRoomCode: snapshot.code,
    ...(Object.keys(lockedChallenges).length > 0 ? { lockedNodeChallenges: lockedChallenges } : {}),
  };

  // Hydrate persisted player build (weapons, levels, evolutions, gold, skills, upgrades, HP, stats)
  if (build) {
    const mergedStats: SpireRunStats = {
      ...next.stats,
      ...(build.stats ? (build.stats as Partial<SpireRunStats>) : {}),
    };
    next = {
      ...next,
      floor: Math.max(next.floor, build.floor ?? 0),
      hearts: Math.max(0, Math.min(build.maxHearts, build.hearts)),
      maxHearts: Math.max(1, build.maxHearts),
      coins: Math.max(0, build.coins),
      startingHints: build.startingHints ?? next.startingHints,
      startingGraces: build.startingGraces ?? next.startingGraces,
      weapons: build.weapons.length > 0 ? [...build.weapons] : next.weapons,
      weaponLevels:
        Object.keys(build.weaponLevels).length > 0 ? { ...build.weaponLevels } : next.weaponLevels,
      ...(build.weaponStarforge ? { weaponStarforge: { ...build.weaponStarforge } } : {}),
      ...(build.equippedEvolutions ? { equippedEvolutions: { ...build.equippedEvolutions } } : {}),
      ...(build.unlockedEvolutions ? { unlockedEvolutions: [...build.unlockedEvolutions] } : {}),
      skillNodes: [...build.skillNodes],
      upgrades: build.upgrades ? { ...build.upgrades } : next.upgrades,
      ...(build.scalingPassive ? { scalingPassive: build.scalingPassive as ScalingPassiveId } : {}),
      extraEvolutionDurationMs: build.extraEvolutionDurationMs ?? next.extraEvolutionDurationMs,
      extraEvolutionChargeBonus: build.extraEvolutionChargeBonus ?? next.extraEvolutionChargeBonus,
      ...(build.summitScalingRateMult !== undefined ? { summitScalingRateMult: build.summitScalingRateMult } : {}),
      ...(build.summitResonanceMult !== undefined ? { summitResonanceMult: build.summitResonanceMult } : {}),
      ...(build.summitSlotPower !== undefined ? { summitSlotPower: build.summitSlotPower } : {}),
      ...(build.awakenedEvoIds ? { awakenedEvoIds: [...build.awakenedEvoIds] } : {}),
      seenEvents: build.seenEvents ? [...build.seenEvents] : next.seenEvents,
      seenEnemies: build.seenEnemies ? [...build.seenEnemies] : next.seenEnemies,
      ...(build.lastChallengeKinds ? { lastChallengeKinds: [...build.lastChallengeKinds] } : {}),
      stats: mergedStats,
    };
  }

  if (snapshot.act > 1) {
    const actBonusHearts = snapshot.act - 1;
    const maxHearts = build ? next.maxHearts : next.maxHearts + actBonusHearts;
    next = {
      ...next,
      act: snapshot.act,
      endless: true,
      maxHearts,
      hearts: build ? Math.min(maxHearts, next.hearts) : maxHearts,
      map: generateActMap(
        snapshot.act,
        snapshot.seed,
        snapshot.ascension,
        next.seenEvents,
        next.seenEnemies
      ),
    };
  }

  if (snapshot.currentNodeId) {
    // Advance deterministically into the active node if it exists on the current Act map
    const targetNode = next.map.nodes.find(n => n.id === snapshot.currentNodeId);
    if (targetNode) {
      // Allow direct jump on mid-climb reconnect even if previous rows weren't replayed locally
      const reachable = reachableNodeIds(next.map, next.currentNodeId);
      if (reachable.includes(targetNode.id)) {
        next = selectSpireNode(next, targetNode.id);
      } else {
        const directBase: SpireRun = {
          ...next,
          currentNodeId: null,
          map: {
            ...next.map,
            nodes: next.map.nodes.map(n =>
              n.id === targetNode.id ? { ...n, row: 0 } : n
            ),
          },
        };
        next = {
          ...selectSpireNode(directBase, targetNode.id),
          map: {
            ...next.map,
            nodes: next.map.nodes.map(n =>
              n.id === targetNode.id ? { ...n, visited: true } : n
            ),
          },
          floor: Math.max(1, snapshot.floor),
        };
      }
      // Enforce server-locked bonus challenges on the active encounter so reconnect cannot reroll them
      const serverLockedForNode = lockedChallenges[targetNode.id];
      if (serverLockedForNode && next.activeEncounter) {
        next = {
          ...next,
          activeEncounter: {
            ...next.activeEncounter,
            challenges: serverLockedForNode,
          },
        };
      }
      if (snapshot.phase === 'fight' && next.phase === 'preview') {
        next = startSpireEncounter(next);
      }
    }
  }

  // Restore exact sub-screen phase state ONLY when its recorded (nodeId, act) matches
  // the authoritative snapshot so stale phaseState from an earlier node can never hijack
  // a newer room (e.g. an Act 1 skirmish reward overriding the Final Boss victory screen!).
  const rawPs = build?.phaseState ?? null;
  const phaseStateMatchesNode = Boolean(
    rawPs &&
      typeof rawPs.nodeId === 'string' &&
      snapshot.currentNodeId !== null &&
      rawPs.nodeId === snapshot.currentNodeId &&
      typeof rawPs.act === 'number' &&
      rawPs.act === snapshot.act,
  );
  const ps = phaseStateMatchesNode ? rawPs : null;
  if (snapshot.phase === 'map') {
    next = {
      ...next,
      phase: 'map',
      activeEncounter: null,
      prevNodeId: null,
      reward: null,
      shop: null,
      campfire: null,
      event: null,
      treasure: null,
    };
  } else if (snapshot.phase === 'reward') {
    const savedReward = ps?.reward as SpireRewardBundle | undefined;
    if (savedReward) {
      next = { ...next, phase: 'reward', reward: savedReward };
    } else if (next.activeEncounter) {
      // Deterministically regenerate reward options from roomSeed + nodeId + playerId
      // and credit coinsEarned so a player who disconnected before completeSpireBattle
      // never rejoins to an empty loot screen!
      const enc = next.activeEncounter;
      const isFinalCampaignWin =
        enc.kind === 'boss' && next.act === FINAL_SUMMIT_ACT && !next.endless;
      const interestCoins = computeSummitInterest(next.coins, next.act);
      const coinsEarned = enc.coinReward + interestCoins;
      const fightInfo = snapshot.fight;
      const foeName = fightInfo?.foeName ?? enc.name;

      if (isFinalCampaignWin) {
        next = {
          ...next,
          coins: next.coins + coinsEarned,
          phase: 'reward',
          reward: {
            nodeKind: enc.kind,
            foeName,
            coinsEarned,
            ...(interestCoins > 0 ? { interestCoins } : {}),
            parryBonusCoins: 0,
            dpm: 0,
            biggestHit: 0,
            parries: fightInfo?.totalParries ?? 0,
            perfectParries: 0,
            weaponOptions: [],
            weaponClaimed: true,
            weaponRerolled: false,
            weaponRerolls: 0,
            skillOptions: [],
            skillClaimed: true,
            evolutionOptions: [],
            evolutionClaimed: true,
            challengeResults: [],
            isActBoss: true,
          },
        };
      } else {
        const rewardSeed = (
          snapshot.seed ^
          (next.act * 0x9e3779b1) ^
          hashRewardKey(`${snapshot.currentNodeId ?? enc.id}:${localPlayer.playerId}`)
        ) >>> 0;
        const rewardRng = createRng(rewardSeed);
        const minWeaponLv =
          enc.kind === 'boss'
            ? Math.min(4, next.act + 1)
            : enc.kind === 'elite'
              ? Math.min(3, next.act + 1)
              : 1;
        const weaponOptions = rollSynergyWeapons(next, rewardRng, 3, minWeaponLv);
        const earlySkill =
          enc.kind === 'skirmish' && ((next.stats.skirmishesWon + 1) % 2 === 1);
        const skillOptions =
          enc.kind === 'elite' || enc.kind === 'boss' || earlySkill
            ? rollSkillNodeOptions(next, rewardRng, 3)
            : [];
        const evolutionOptions =
          enc.kind === 'elite' ? rollEvolutionOptions(next, rewardRng, 3) : [];
        const passiveOptions = shouldOfferScalingPassiveDraft(next, enc)
          ? scalingPassivesForFighter(next.fighter).map(p => p.id)
          : [];
        next = {
          ...next,
          coins: next.coins + coinsEarned,
          phase: 'reward',
          reward: {
            nodeKind: enc.kind,
            foeName,
            coinsEarned,
            ...(interestCoins > 0 ? { interestCoins } : {}),
            parryBonusCoins: 0,
            dpm: 0,
            biggestHit: 0,
            parries: fightInfo?.totalParries ?? 0,
            perfectParries: 0,
            weaponOptions,
            weaponClaimed: weaponOptions.length === 0,
            weaponRerolled: false,
            weaponRerolls: 0,
            weaponMinLevel: minWeaponLv,
            skillOptions,
            skillClaimed: skillOptions.length === 0,
            evolutionOptions,
            evolutionClaimed: evolutionOptions.length === 0,
            ...(passiveOptions.length > 0 ? { passiveOptions, passiveClaimed: false } : {}),
            isActBoss: enc.kind === 'boss',
          },
        };
      }
    }
  } else if (snapshot.phase === 'shop' && ps?.shop) {
    next = { ...next, phase: 'shop', shop: ps.shop as SpireShopState };
  } else if (snapshot.phase === 'campfire' && ps?.campfire) {
    next = { ...next, phase: 'campfire', campfire: ps.campfire as SpireCampfireState };
  } else if (snapshot.phase === 'event' && ps?.event) {
    next = { ...next, phase: 'event', event: ps.event as SpireEventState };
  } else if (snapshot.phase === 'treasure' && ps?.treasure) {
    next = { ...next, phase: 'treasure', treasure: ps.treasure as SpireTreasureState };
  } else if (snapshot.phase === 'victory') {
    next = { ...next, phase: 'victory' };
  } else if (snapshot.phase === 'defeat') {
    next = { ...next, phase: 'defeat' };
  }

  const isMidClimb =
    snapshot.currentNodeId !== null ||
    snapshot.act > 1 ||
    snapshot.floor > 1 ||
    snapshot.phase !== 'map';
  const inLiveOrDefeat = snapshot.phase === 'fight' || snapshot.phase === 'defeat';
  const hasDefaultPlaceholderHp =
    localPlayer.hearts === COOP_DEFAULT_MAX_HEARTS &&
    localPlayer.maxHearts === COOP_DEFAULT_MAX_HEARTS;

  const oneHpLocked = hasSpireOneHpLock(next);
  const resolvedMaxHearts = oneHpLocked
    ? 1
    : build
      ? Math.max(1, build.maxHearts)
      : next.maxHearts;

  let resolvedHearts: number;
  if (oneHpLocked) {
    const rawH = inLiveOrDefeat
      ? localPlayer.caged
        ? 0
        : localPlayer.hearts
      : build
        ? build.hearts === 0 && localPlayer.hearts > 0
          ? localPlayer.hearts
          : build.hearts
        : localPlayer.hearts === 0
          ? 0
          : 1;
    resolvedHearts = Math.max(0, Math.min(1, rawH));
  } else if (build) {
    if (inLiveOrDefeat) {
      const liveH = localPlayer.caged
        ? 0
        : hasDefaultPlaceholderHp && build.maxHearts !== COOP_DEFAULT_MAX_HEARTS
          ? build.hearts
          : localPlayer.hearts;
      resolvedHearts = Math.max(0, Math.min(resolvedMaxHearts, liveH));
    } else {
      const nonFightH =
        build.hearts === 0 && localPlayer.hearts > 0
          ? localPlayer.hearts
          : build.hearts;
      resolvedHearts = Math.max(0, Math.min(resolvedMaxHearts, nonFightH));
    }
  } else {
    // Early reconnect before SYNC_PLAYER_STATE: keep real STARTER_KITS hearts instead of
    // clobbering with DO's COOP_DEFAULT_MAX_HEARTS (5/5), unless the climber already took damage or hit 0 HP.
    const rawH =
      localPlayer.hearts === 0
        ? 0
        : isMidClimb && !hasDefaultPlaceholderHp && localPlayer.hearts < localPlayer.maxHearts
          ? localPlayer.hearts
          : next.hearts;
    resolvedHearts = Math.max(0, Math.min(resolvedMaxHearts, rawH));
  }

  return clampSpireRunHearts({
    ...next,
    hearts: resolvedHearts,
    maxHearts: resolvedMaxHearts,
    floor: Math.max(next.floor, snapshot.floor ?? 0, build?.floor ?? 0),
    coopPartySize: partySize,
    coopRoomCode: snapshot.code,
  });
};

const COOP_PLAYER_COLORS = COOP_PLAYER_PALETTE;

const formatCoopTimeLabel = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const buildFightComparison = (
  fight: CoopFightSnapshot,
  players: readonly CoopPlayerInfo[],
  localPid: string
): CoopDamageComparison => {
  const displayNames = disambiguateCoopPlayerNames(players);
  const sorted = [...players].sort((a, b) =>
    a.playerId === localPid ? -1 : b.playerId === localPid ? 1 : 0
  );
  const series: CoopPlayerDamageSeries[] = sorted.map((p, idx) => ({
    playerId: p.playerId,
    name: displayNames.get(p.playerId) ?? p.name,
    fighter: migrateCharacterName(p.fighter),
    isLocal: p.playerId === localPid,
    totalDamage: fight.damageByPlayer[p.playerId] ?? 0,
    sets: fight.setsByPlayer[p.playerId] ?? 0,
    color: COOP_PLAYER_COLORS[idx % COOP_PLAYER_COLORS.length],
  }));

  const rawPts = fight.damageTimeline?.length
    ? fight.damageTimeline.map(pt => ({ ...pt, byPlayer: { ...pt.byPlayer } }))
    : [{ tMs: 0, byPlayer: {} as Record<string, number> }];
  const endMs = Math.max(
    1000,
    (fight.endedAt ?? Date.now()) - fight.startedAt,
    rawPts[rawPts.length - 1]?.tMs ?? 0
  );
  const lastPt = rawPts[rawPts.length - 1];
  const hasFinalTotals =
    lastPt &&
    series.every(p => (lastPt.byPlayer[p.playerId] ?? 0) === p.totalDamage);
  if (!hasFinalTotals || rawPts.length < 2) {
    rawPts.push({ tMs: endMs, byPlayer: { ...fight.damageByPlayer } });
  }

  return {
    mode: 'fight',
    durationMs: endMs,
    players: series,
    points: rawPts.map(pt => ({
      tMs: pt.tMs,
      label: formatCoopTimeLabel(pt.tMs),
      byPlayer: pt.byPlayer,
    })),
  };
};

interface ClimbFightEntry {
  fightId: string;
  floorLabel: string;
  byPlayer: Record<string, number>;
  setsByPlayer: Record<string, number>;
}

const buildClimbComparison = (
  entries: readonly ClimbFightEntry[],
  players: readonly CoopPlayerInfo[],
  localPid: string
): CoopDamageComparison | null => {
  if (entries.length === 0) return null;
  const displayNames = disambiguateCoopPlayerNames(players);
  const sorted = [...players].sort((a, b) =>
    a.playerId === localPid ? -1 : b.playerId === localPid ? 1 : 0
  );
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
    points.push({
      tMs: idx + 1,
      label: entry.floorLabel,
      byPlayer: { ...runningDmg },
    });
  });

  const series: CoopPlayerDamageSeries[] = sorted.map((p, idx) => ({
    playerId: p.playerId,
    name: displayNames.get(p.playerId) ?? p.name,
    fighter: migrateCharacterName(p.fighter),
    isLocal: p.playerId === localPid,
    totalDamage: runningDmg[p.playerId] ?? 0,
    sets: runningSets[p.playerId] ?? 0,
    color: COOP_PLAYER_COLORS[idx % COOP_PLAYER_COLORS.length],
  }));

  return {
    mode: 'climb',
    durationMs: entries.length,
    players: series,
    points,
  };
};

export interface UseCoopSummitOptions {
  initialCoopCode?: string;
  initialCoopServer?: string;
  selectedFighter: CharacterName;
  ascension: number;
  seed: number;
  /** Current active SpireRun in SpireMode (null when in setup) */
  run: SpireRun | null;
  /** True while SpireMode is on SpireSetup */
  inSetup: boolean;
  /** Apply a new/updated co-op SpireRun into SpireMode state (without overwriting solo save!) */
  onSetCoopRun: (next: SpireRun | null, opts?: { enterRun?: boolean; exitToSetup?: boolean; fromReward?: boolean }) => void;
  /** Optional dependency injection for unit tests */
  clientFactory?: (opts: CoopClientOptions) => CoopClientLike;
}

export interface UseCoopSummitResult {
  /** True once a Duo Climb has left the lobby and is actively running */
  isCoopClimbActive: boolean;
  /** Active 4-char room code (in lobby or active climb) */
  roomCode: string | null;
  connectionState: SpireCoopConnectionState;
  errorMessage: string | null;
  isHost: boolean;
  localPlayer: SpireCoopPlayerView | null;
  allyPlayer: SpireCoopPlayerView | null;
  allyPlayers: readonly SpireCoopPlayerView[];
  partySize: number;
  phaseReadyByPlayer: Readonly<Record<string, boolean>>;
  canStartClimb: boolean;
  canContinueWithoutOffline: boolean;
  snapshot: CoopRoomSnapshot | null;
  /** Transient banner notice (e.g. ally shop/campfire gift received) */
  notice: string | null;
  /** True when ally has clicked Ready for the current non-combat phase barrier */
  allyPhaseReady: boolean;

  // Lobby actions
  createRoom: () => Promise<void>;
  joinRoom: (code: string) => void;
  leaveRoom: () => void;
  updateFighter: (fighter: CharacterName) => void;
  updateAscension: (ascension: number) => void;
  toggleLobbyReady: () => void;
  startDuoClimb: () => void;

  // Climb actions
  voteMapNode: (nodeId: string) => void;
  cancelPreview: () => void;
  markPhaseReady: (nextPhase?: CoopPhase, opts?: { act?: number; floor?: number }) => void;
  continueWithoutOffline: () => void;
  reconnectRoom: () => void;
  syncHearts: (hearts: number, maxHearts: number) => void;
  startActiveEncounterFight: (runForFight: SpireRun) => void;
  submitFightBreakdown: (fightRun: RunState, spireRun: SpireRun) => void;

  // Side-by-side damage telemetry over time & per-teammate breakdowns
  lastFightComparison: CoopDamageComparison | null;
  climbComparison: CoopDamageComparison | null;
  lastFightBreakdowns: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  /** Cumulative local climb highlights tracked across Co-Op floors for Summit Recap. */
  climbHighlights?: SpireClimbHighlights;

  // Ready-to-pass UI props for Summit screens
  mapVotes: SpireCoopMapVotes | undefined;
  shopConfig: SpireCoopShopConfig | undefined;
  campfireConfig: SpireCoopCampfireConfig | undefined;
  rewardReadyBarrier: SpireCoopReadyBarrier | undefined;
  phaseReadyBarrier: SpireCoopReadyBarrier | undefined;
  combatSession: CoopCombatSession | undefined;
}

export const useCoopSummit = ({
  initialCoopCode,
  initialCoopServer,
  selectedFighter,
  ascension,
  seed,
  run,
  inSetup,
  onSetCoopRun,
  clientFactory = loadDefaultCoopClient,
}: UseCoopSummitOptions): UseCoopSummitResult => {
  const clientRef = useRef<CoopClientLike | null>(null);
  const runRef = useRef<SpireRun | null>(run);
  runRef.current = run;
  const inSetupRef = useRef<boolean>(inSetup);
  inSetupRef.current = inSetup;
  const onSetCoopRunRef = useRef(onSetCoopRun);
  onSetCoopRunRef.current = onSetCoopRun;
  // Sync runRef/inSetupRef immediately before forwarding so back-to-back PHASE_ADVANCED + SNAPSHOT
  // messages in the same tick never run duplicate transitions or double-record Victory stats!
  const applyCoopRun = useCallback(
    (
      next: SpireRun | null,
      opts?: { enterRun?: boolean; exitToSetup?: boolean; fromReward?: boolean },
    ) => {
      runRef.current = next;
      if (opts?.enterRun) inSetupRef.current = false;
      if (opts?.exitToSetup) inSetupRef.current = true;
      onSetCoopRunRef.current(next, opts);
    },
    [],
  );
  const fighterRef = useRef<CharacterName>(selectedFighter);
  fighterRef.current = selectedFighter;

  const [snapshot, setSnapshot] = useState<CoopRoomSnapshot | null>(null);
  const [clientStatus, setClientStatus] = useState<CoopConnectionStatus>('idle');
  const [creating, setCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [giftedShopHealKey, setGiftedShopHealKey] = useState<string | null>(null);
  const giftedShopHealKeyRef = useRef<string | null>(null);
  const [giftCharge, setGiftCharge] = useState<number>(0);
  const [inboundEvents, setInboundEvents] = useState<CoopInboundEvent[]>([]);
  const [lastFightComparison, setLastFightComparison] = useState<CoopDamageComparison | null>(null);
  const [climbComparison, setClimbComparison] = useState<CoopDamageComparison | null>(null);
  const [lastFightBreakdowns, setLastFightBreakdowns] = useState<
    Record<string, CoopPlayerDamageBreakdown>
  >({});
  const [climbHighlights, setClimbHighlights] = useState<SpireClimbHighlights | undefined>(undefined);
  const climbHighlightsRef = useRef<SpireClimbHighlights | undefined>(undefined);
  const [sharedTimerSync, setSharedTimerSync] = useState<{
    remainingMs: number;
    receivedAtMs: number;
    seq: number;
  } | null>(null);

  const eventSeqRef = useRef(0);
  const timerSyncSeqRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastStartedFightNodeRef = useRef<string | null>(null);
  const lastSyncedHeartsRef = useRef<{ hearts: number; maxHearts: number } | null>(null);
  const lastSyncedBuildHashRef = useRef<string | null>(null);
  const pendingPhaseReadyRef = useRef<{
    barrierPhase: CoopPhase;
    nextPhase?: CoopPhase;
    act?: number;
    floor?: number;
  } | null>(null);
  const prevPhaseRef = useRef<CoopPhase | null>(null);
  const snapshotRef = useRef<CoopRoomSnapshot | null>(null);
  snapshotRef.current = snapshot;
  const climbLedgerRef = useRef<ClimbFightEntry[]>([]);

  const recordFinishedFightComparison = useCallback(
    (fight: CoopFightSnapshot, players: readonly CoopPlayerInfo[], localPid: string) => {
      if (!players.length) return;
      const cmp = buildFightComparison(fight, players, localPid);
      setLastFightComparison(cmp);
      const floorNum = runRef.current?.floor ?? climbLedgerRef.current.length + 1;
      const entry: ClimbFightEntry = {
        fightId: fight.fightId,
        floorLabel: `Fl ${floorNum}`,
        byPlayer: { ...fight.damageByPlayer },
        setsByPlayer: { ...fight.setsByPlayer },
      };
      const existingIdx = climbLedgerRef.current.findIndex(e => e.fightId === fight.fightId);
      if (existingIdx >= 0) {
        climbLedgerRef.current[existingIdx] = entry;
      } else {
        climbLedgerRef.current.push(entry);
      }
      setClimbComparison(buildClimbComparison(climbLedgerRef.current, players, localPid));
    },
    []
  );

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
  }, []);

  const pushInboundEvent = useCallback((ev: CoopInboundEvent) => {
    setInboundEvents(prev => {
      const next = [...prev, ev];
      return next.length > MAX_INBOUND_EVENTS ? next.slice(next.length - MAX_INBOUND_EVENTS) : next;
    });
  }, []);

  const sendStartFightForRun = useCallback((targetRun: SpireRun) => {
    const client = clientRef.current;
    const enc = targetRun.activeEncounter;
    const nodeId = targetRun.currentNodeId;
    if (!client || !enc || !nodeId) return;
    const fightKey = `${targetRun.act}-${targetRun.floor}-${nodeId}`;
    if (lastStartedFightNodeRef.current === fightKey) return;
    lastStartedFightNodeRef.current = fightKey;
    const partySize = clampCoopPartySize(
      Math.max(2, snapshotRef.current?.players.length ?? targetRun.coopPartySize ?? 2)
    );
    const scaledLevel = spireEncounterToLevel(targetRun, enc, { coopPartySize: partySize });
    const loadout = spireEncounterLoadout(targetRun, enc, { coopPartySize: partySize });
    const baseTimerSec = scaledLevel.rules.timer ?? enc.timer;
    const localHourglass = Math.max(0, targetRun.upgrades?.hourglass ?? 0);
    const maxPartyHourglass = Math.max(
      localHourglass,
      ...(snapshotRef.current?.players ?? []).map(p => Math.max(0, p.build?.upgrades?.hourglass ?? 0)),
    );
    const timerSec = Math.max(
      loadout.timer ?? baseTimerSec + localHourglass * 8,
      baseTimerSec + maxPartyHourglass * 8,
    );
    const firstFoe = scaledLevel.foes[0];
    const bossMaxHp = firstFoe?.hp ?? 100;
    client.startFight({
      fightId: `${targetRun.coopRoomCode ?? 'coop'}-${fightKey}`,
      nodeId,
      foeName: enc.name,
      bossMaxHp,
      totalWaves: scaledLevel.foes.length,
      timerSec,
      parryCooldownMs: enc.parry.cooldownMs,
      parryWindupMs: enc.parry.windupMs,
      parryStaggerMs: enc.parry.staggerMs,
    });
  }, []);

  const handleServerMessage = useCallback(
    (msg: CoopServerMessage) => {
      const client = clientRef.current;
      const localPid = client?.getPlayerId() ?? '';
      const snap = snapshotRef.current ?? client?.getSnapshot() ?? null;
      const actorName = (playerId?: string | null): string => {
        const names = snap?.players ? disambiguateCoopPlayerNames(snap.players) : null;
        if (playerId) {
          const found = snap?.players.find(p => p.playerId === playerId);
          if (found) return names?.get(found.playerId) ?? found.name;
        }
        const firstAlly = snap?.players.find(p => p.playerId !== localPid);
        return firstAlly ? (names?.get(firstAlly.playerId) ?? firstAlly.name) : 'Ally';
      };

      switch (msg.type) {
        case 'PLAYER_PRESENCE': {
          setSnapshot(prev => (prev ? { ...prev, players: msg.players } : prev));
          break;
        }

        case 'VOTE_UPDATED': {
          setSnapshot(prev => (prev ? { ...prev, mapVotes: { ...msg.mapVotes } } : prev));
          break;
        }

        case 'PHASE_READY_UPDATED': {
          setSnapshot(prev => (prev ? { ...prev, phaseReady: { ...msg.phaseReady } } : prev));
          break;
        }

        case 'NODE_SELECTED': {
          pendingPhaseReadyRef.current = null;
          setSharedTimerSync(null);
          setLastFightBreakdowns({});
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  phase: msg.nextPhase,
                  currentNodeId: msg.nodeId,
                  mapVotes: {},
                  phaseReady: {},
                  fight: null,
                  players: prev.players.map(p => ({ ...p, votedNodeId: null, phaseReady: false })),
                }
              : prev
          );
          const cur = runRef.current;
          if (!cur || cur.phase !== 'map') return;
          let next = selectSpireNode(cur, msg.nodeId);
          if (msg.nextPhase === 'fight' && next.phase === 'preview') {
            next = startSpireEncounter(next);
          }
          setGiftCharge(0);
          setInboundEvents([]);
          applyCoopRun(next);
          if (next.phase === 'fight') {
            sendStartFightForRun(next);
          }
          break;
        }

        case 'PHASE_ADVANCED': {
          pendingPhaseReadyRef.current = null;
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  phase: msg.toPhase,
                  act: msg.act,
                  floor: msg.floor,
                  currentNodeId: msg.act > prev.act ? null : prev.currentNodeId,
                  phaseReady: {},
                  mapVotes: {},
                  fight:
                    msg.toPhase === 'victory' || msg.toPhase === 'defeat' ? prev.fight : null,
                  players: prev.players.map(p => ({ ...p, phaseReady: false })),
                }
              : prev
          );
          if (msg.fromPhase === 'lobby' && msg.toPhase === 'map') {
            lastStartedFightNodeRef.current = null;
            lastSyncedHeartsRef.current = null;
            lastSyncedBuildHashRef.current = null;
            climbLedgerRef.current = [];
            climbHighlightsRef.current = undefined;
            setClimbHighlights(undefined);
            setLastFightComparison(null);
            setClimbComparison(null);
            setLastFightBreakdowns({});
          }
          const cur = runRef.current;
          if (!cur) return;
          if (msg.fromPhase === 'preview' && msg.toPhase === 'map' && cur.phase === 'preview') {
            applyCoopRun(cancelSpirePreview(cur));
            return;
          }
          if (msg.fromPhase === 'preview' && msg.toPhase === 'fight' && cur.phase === 'preview') {
            const next = startSpireEncounter(cur);
            setGiftCharge(0);
            setInboundEvents([]);
            applyCoopRun(next);
            sendStartFightForRun(next);
            return;
          }
          if (msg.fromPhase === 'reward' && cur.phase === 'reward') {
            const next = finishSpireRewards(cur);
            applyCoopRun(
              msg.toPhase === 'victory' ? { ...next, phase: 'victory' } : next,
              { fromReward: true },
            );
            return;
          }
          if (msg.fromPhase === 'shop' && cur.phase === 'shop') {
            applyCoopRun(leaveShop(cur));
            return;
          }
          if (msg.fromPhase === 'campfire' && cur.phase === 'campfire') {
            applyCoopRun(leaveCampfire(cur));
            return;
          }
          if (msg.fromPhase === 'event' && cur.phase === 'event') {
            const next = leaveEvent(cur);
            applyCoopRun(next.phase === 'preview' && msg.toPhase === 'map' ? { ...next, activeEncounter: null, phase: 'map' } : next);
            return;
          }
          if (msg.fromPhase === 'treasure' && cur.phase === 'treasure') {
            applyCoopRun(leaveTreasure(cur));
            return;
          }
          break;
        }

        case 'FIGHT_STARTED': {
          const initialMs =
            typeof msg.fight.timerRemainingMs === 'number'
              ? msg.fight.timerRemainingMs
              : msg.fight.timerSec * 1000;
          setSharedTimerSync({
            remainingMs: initialMs,
            receivedAtMs: Date.now(),
            seq: ++timerSyncSeqRef.current,
          });
          setLastFightBreakdowns(msg.fight.breakdownByPlayer ?? {});
          setSnapshot(prev => (prev ? { ...prev, phase: 'fight', fight: msg.fight } : prev));
          break;
        }

        case 'TIME_SYNC': {
          setSharedTimerSync({
            remainingMs: msg.timerRemainingMs,
            receivedAtMs: Date.now(),
            seq: ++timerSyncSeqRef.current,
          });
          setSnapshot(prev =>
            prev?.fight
              ? {
                  ...prev,
                  fight: {
                    ...prev.fight,
                    timerRemainingMs: msg.timerRemainingMs,
                    timerSec: msg.timerSec,
                    timerUpdatedAt: msg.serverNow,
                    serverNow: msg.serverNow,
                  },
                }
              : prev
          );
          break;
        }

        case 'FIGHT_BREAKDOWN_UPDATED': {
          setLastFightBreakdowns(prev => ({
            ...prev,
            [msg.playerId]: msg.breakdown,
          }));
          setSnapshot(prev =>
            prev?.fight && prev.fight.fightId === msg.fightId
              ? {
                  ...prev,
                  fight: {
                    ...prev.fight,
                    breakdownByPlayer: {
                      ...(prev.fight.breakdownByPlayer ?? {}),
                      [msg.playerId]: msg.breakdown,
                    },
                  },
                }
              : prev
          );
          break;
        }

        case 'BOSS_DAMAGED': {
          setSnapshot(prev => {
            if (!prev?.fight) return prev;
            const fight = prev.fight;
            const nextDamageByPlayer = {
              ...fight.damageByPlayer,
              [msg.fromPlayerId]: (fight.damageByPlayer[msg.fromPlayerId] ?? 0) + msg.amount,
            };
            const nextSetsByPlayer = {
              ...fight.setsByPlayer,
              [msg.fromPlayerId]: (fight.setsByPlayer[msg.fromPlayerId] ?? 0) + 1,
            };
            const nextTimeline =
              msg.amount > 0
                ? [
                    ...(fight.damageTimeline ?? [
                      { tMs: 0, byPlayer: {} as Record<string, number> },
                    ]),
                    {
                      tMs: Math.max(0, Date.now() - fight.startedAt),
                      byPlayer: nextDamageByPlayer,
                    },
                  ]
                : fight.damageTimeline;
            return {
              ...prev,
              fight: {
                ...fight,
                bossHp: Math.min(fight.bossHp, msg.bossHp),
                bossMaxHp: msg.bossMaxHp,
                damageByPlayer: nextDamageByPlayer,
                setsByPlayer: nextSetsByPlayer,
                ...(nextTimeline ? { damageTimeline: nextTimeline } : {}),
              },
            };
          });
          if (msg.fromPlayerId && msg.fromPlayerId !== localPid && msg.amount > 0) {
            const vfxSource = decodeCoopVfxLabel(msg.label);
            pushInboundEvent({
              id: `hit-${msg.seq}-${++eventSeqRef.current}`,
              kind: 'ally_hit',
              amount: msg.amount,
              allyPlayerId: msg.fromPlayerId,
              allyName: actorName(msg.fromPlayerId),
              isRainbow: msg.isRainbow,
              isBig: msg.amount >= 50 || Boolean(msg.isPerfect),
              ...(vfxSource ? { vfxSource } : {}),
            });
          }
          break;
        }

        case 'PARRY_SYNC': {
          setSnapshot(prev =>
            prev?.fight
              ? {
                  ...prev,
                  fight: {
                    ...prev.fight,
                    parryPhase: msg.parryPhase,
                    parryMsLeft: msg.parryMsLeft,
                    parryDurationMs: msg.parryDurationMs,
                    fairnessStalled: msg.fairnessStalled,
                    parryStallsUsed: msg.parryStallsUsed,
                    boardHasCounter: msg.boardHasCounter,
                    totalParries: msg.totalParries,
                  },
                }
              : prev
          );
          if (
            msg.fromPlayerId &&
            msg.fromPlayerId !== localPid &&
            (msg.kind === 'parry' || msg.kind === 'perfect')
          ) {
            pushInboundEvent({
              id: `parry-${msg.seq}-${++eventSeqRef.current}`,
              kind: 'cross_parry',
              perfect: msg.kind === 'perfect',
              staggerMs: msg.parryMsLeft,
              allyPlayerId: msg.fromPlayerId,
              allyName: actorName(msg.fromPlayerId),
            });
          }
          break;
        }

        case 'SYNERGY_SYNC': {
          setSnapshot(prev =>
            prev?.fight
              ? {
                  ...prev,
                  fight: {
                    ...prev.fight,
                    synergy: msg.synergy,
                  },
                }
              : prev
          );
          break;
        }

        case 'PLAYER_CAGED': {
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  players: prev.players.map(p =>
                    p.playerId === msg.playerId
                      ? {
                          ...p,
                          hearts: 0,
                          caged: true,
                          rescueProgress: msg.rescueProgress,
                          rescueNeeded: msg.rescueNeeded,
                        }
                      : p
                  ),
                }
              : prev
          );
          break;
        }

        case 'PLAYER_RESCUE_PROGRESS': {
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  players: prev.players.map(p =>
                    p.playerId === msg.playerId
                      ? {
                          ...p,
                          rescueProgress: msg.rescueProgress,
                          rescueNeeded: msg.rescueNeeded,
                        }
                      : p
                  ),
                }
              : prev
          );
          break;
        }

        case 'PLAYER_REVIVED': {
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  players: prev.players.map(p =>
                    p.playerId === msg.playerId
                      ? {
                          ...p,
                          caged: false,
                          hearts: msg.hearts,
                          rescueProgress: 0,
                        }
                      : p
                  ),
                }
              : prev
          );
          const isLocal = msg.playerId === localPid;
          const rescuedName = isLocal
            ? (client?.getLocalPlayer()?.name ?? 'You')
            : actorName(msg.playerId);
          const rescuerName = msg.rescuerPlayerId ? actorName(msg.rescuerPlayerId) : undefined;
          pushInboundEvent({
            id: `revive-${msg.seq}-${++eventSeqRef.current}`,
            kind: 'ally_rescued',
            allyPlayerId: msg.rescuerPlayerId ?? msg.playerId,
            rescuedName,
            rescuerName,
            hearts: msg.hearts,
            reason: msg.reason,
            isLocal,
          });
          break;
        }

        case 'FIGHT_ENDED': {
          const players = snapshotRef.current?.players ?? client?.getSnapshot()?.players ?? [];
          recordFinishedFightComparison(msg.fight, players, localPid);
          if (msg.fight.breakdownByPlayer) {
            setLastFightBreakdowns(prev => ({
              ...prev,
              ...msg.fight.breakdownByPlayer,
            }));
          }
          // CRITICAL FIX (Ash's stuck Ready button): always clear phaseReady when entering
          // reward/victory/defeat so stale ready state from preview never locks the button!
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  phase: msg.nextPhase,
                  fight: msg.fight,
                  phaseReady: {},
                  players: prev.players.map(p => ({ ...p, phaseReady: false })),
                }
              : prev
          );
          break;
        }

        case 'EMOTE_RECEIVED': {
          if (msg.fromPlayerId !== localPid) {
            pushInboundEvent({
              id: `emote-${msg.seq}-${++eventSeqRef.current}`,
              kind: 'ally_emote',
              emote: msg.text || msg.emote,
              allyPlayerId: msg.fromPlayerId,
              fromName: actorName(msg.fromPlayerId),
            });
          }
          break;
        }

        case 'GIFT_RECEIVED': {
          if (msg.toPlayerId !== localPid) return;
          const senderName = actorName(msg.fromPlayerId);
          if (msg.kind === 'shop_gift' && msg.shopGift) {
            const cur = runRef.current;
            if (!cur) return;
            const sg = msg.shopGift;
            if (sg.giftType === 'heal') {
              const res = applyCoopReceivedHeal(cur, sg.healAmount ?? COOP_SHOP_GIFT_HEAL_AMOUNT);
              applyCoopRun(res.run);
              client?.updateHearts(res.run.hearts, { maxHearts: res.run.maxHearts });
              showNotice(
                res.gained > 0
                  ? `${senderName} gifted you +${res.gained} ♥!`
                  : `${senderName} sent you a healing tonic!`
              );
            } else if (sg.giftType === 'weapon' && sg.weaponId) {
              const res = applyCoopReceivedWeaponGift(cur, sg.weaponId, sg.weaponLevel ?? 1);
              applyCoopRun(res.run);
              showNotice(
                res.applied === 'coins'
                  ? `${senderName} gifted ${sg.label ?? sg.weaponId} (+${res.bonusCoins}¢ — belt full)!`
                  : `${senderName} gifted you ${sg.label ?? sg.weaponId}!`
              );
            } else if (sg.giftType === 'forge') {
              const res = applyCoopReceivedDuoForgeSpark(cur);
              applyCoopRun(res.run);
              showNotice(
                res.upgradedWeaponId
                  ? `${senderName}'s Duo Forge upgraded your belt (+1 Lv)!`
                  : `${senderName}'s Duo Forge granted +${res.bonusCoins}¢!`
              );
            }
          } else if (msg.kind === 'wild_card' || msg.kind === 'heal' || msg.kind === 'cleanse') {
            pushInboundEvent({
              id: `gift-${msg.seq}-${++eventSeqRef.current}`,
              kind: 'gift_received',
              gift: msg.kind,
              allyPlayerId: msg.fromPlayerId,
              fromName: senderName,
            });
          }
          break;
        }

        case 'ERROR': {
          setErrorMessage(msg.message);
          break;
        }
      }
    },
    [applyCoopRun, pushInboundEvent, recordFinishedFightComparison, sendStartFightForRun, showNotice]
  );

  const handleSnapshot = useCallback((nextSnap: CoopRoomSnapshot) => {
    setSnapshot(nextSnap);
    setRoomCode(nextSnap.code);
    setErrorMessage(null);

    const client = clientRef.current;
    const localPid = client?.getPlayerId();
    if (
      nextSnap.fight &&
      nextSnap.fight.outcome !== 'active' &&
      localPid &&
      (nextSnap.phase !== 'fight' || !nextSnap.currentNodeId || nextSnap.fight.nodeId === nextSnap.currentNodeId)
    ) {
      recordFinishedFightComparison(nextSnap.fight, nextSnap.players, localPid);
    }
    if (nextSnap.fight?.breakdownByPlayer) {
      setLastFightBreakdowns(prev => ({
        ...prev,
        ...nextSnap.fight!.breakdownByPlayer,
      }));
    }
    if (nextSnap.fight && nextSnap.fight.outcome === 'active') {
      const remMs =
        typeof nextSnap.fight.timerRemainingMs === 'number'
          ? nextSnap.fight.timerRemainingMs
          : Math.max(0, nextSnap.fight.timerSec * 1000 - Math.max(0, Date.now() - nextSnap.fight.startedAt));
      setSharedTimerSync({
        remainingMs: remMs,
        receivedAtMs: Date.now(),
        seq: ++timerSyncSeqRef.current,
      });
    }
    const local = nextSnap.players.find(p => p.playerId === localPid) ?? null;
    const rawStored = loadStoredSession(nextSnap.code);
    const existingStored = rawStored && (!localPid || rawStored.playerId === localPid) ? rawStored : null;
    const isActiveClimbPhase =
      nextSnap.phase !== 'lobby' && nextSnap.phase !== 'victory' && nextSnap.phase !== 'defeat';

    if (nextSnap.phase === 'victory' || nextSnap.phase === 'defeat') {
      clearPersistentStoredSession(nextSnap.code);
    }

    const prevPhase = prevPhaseRef.current;
    prevPhaseRef.current = nextSnap.phase;

    // Launch or hydrate active climb when room moves out of lobby (or reconnects mid-climb!)
    if (nextSnap.phase !== 'lobby' && local) {
      const cur = runRef.current;
      const needsLaunch = !cur || cur.coopRoomCode !== nextSnap.code || inSetupRef.current;
      if (needsLaunch) {
        lastStartedFightNodeRef.current = null;
        lastSyncedHeartsRef.current = null;
        const stored = existingStored;
        const storedRun = stored?.run ?? null;
        const storedMatchesIdentity = Boolean(
          storedRun &&
            storedRun.coopRoomCode === nextSnap.code &&
            storedRun.seed === nextSnap.seed &&
            migrateCharacterName(storedRun.fighter) === migrateCharacterName(local.fighter),
        );
        const storedStale = storedRun ? isStoredRunStale(storedRun, nextSnap, local) : true;
        const exactMatchWithServer = Boolean(
          storedRun &&
            storedMatchesIdentity &&
            !storedStale &&
            storedRun.phase === nextSnap.phase &&
            storedRun.currentNodeId === nextSnap.currentNodeId &&
            storedRun.act === nextSnap.act,
        );

        let hydrated: SpireRun;
        if (exactMatchWithServer && storedRun) {
          hydrated = storedRun;
          const lockedMap = extractPlayerLockedChallenges(
            nextSnap,
            local.playerId,
            local.build?.lockedNodeChallenges,
          );
          if (Object.keys(lockedMap).length > 0) {
            hydrated = {
              ...hydrated,
              lockedNodeChallenges: {
                ...(hydrated.lockedNodeChallenges ?? {}),
                ...lockedMap,
              },
            };
          }
          if (hydrated.currentNodeId && lockedMap[hydrated.currentNodeId] && hydrated.activeEncounter) {
            hydrated = {
              ...hydrated,
              activeEncounter: {
                ...hydrated.activeEncounter,
                challenges: lockedMap[hydrated.currentNodeId],
              },
            };
          }
          const lockedOneHp = hasSpireOneHpLock(hydrated);
          const nextMaxHearts = lockedOneHp ? 1 : hydrated.maxHearts;
          hydrated = clampSpireRunHearts({
            ...hydrated,
            maxHearts: nextMaxHearts,
            hearts: Math.max(0, Math.min(nextMaxHearts, local.hearts)),
            coopPartySize: clampCoopPartySize(Math.max(2, nextSnap.players.length)),
          });
        } else {
          // Reconstruct authoritatively from SNAPSHOT whenever phase/node/act diverged
          // or stored run is behind server build! Preserve non-stale local build only if DO has no build yet.
          const effectiveLocal: CoopPlayerInfo =
            !local.build && storedRun && storedMatchesIdentity && !storedStale
              ? {
                  ...local,
                  build: {
                    ...serializeSpireBuildForCoop(storedRun),
                    phaseState: null,
                  },
                }
              : local;
          hydrated = reconstructCoopRunFromSnapshot(nextSnap, effectiveLocal);
        }
        applyCoopRun(hydrated, { enterRun: true });
        if (nextSnap.phase === 'fight' && !nextSnap.fight && hydrated.phase === 'fight') {
          sendStartFightForRun(hydrated);
        }
      } else if (prevPhase === 'lobby' && nextSnap.phase === 'map') {
        lastStartedFightNodeRef.current = null;
        lastSyncedHeartsRef.current = null;
        lastSyncedBuildHashRef.current = null;
        climbLedgerRef.current = [];
        climbHighlightsRef.current = undefined;
        setClimbHighlights(undefined);
        setLastFightComparison(null);
        setClimbComparison(null);
        setLastFightBreakdowns({});
        const fresh = reconstructCoopRunFromSnapshot(nextSnap, local);
        applyCoopRun(fresh, { enterRun: true });
      } else if (cur) {
        // Reconcile lagging local phase against authoritative room snapshot (e.g. missed PHASE_ADVANCED)
        if (nextSnap.phase === 'map' && cur.phase === 'reward') {
          pendingPhaseReadyRef.current = null;
          applyCoopRun(finishSpireRewards(cur), { fromReward: true });
        } else if (nextSnap.phase === 'victory' && cur.phase === 'reward') {
          pendingPhaseReadyRef.current = null;
          applyCoopRun({ ...finishSpireRewards(cur), phase: 'victory' }, { fromReward: true });
        } else if (nextSnap.phase === 'map' && cur.phase === 'shop') {
          pendingPhaseReadyRef.current = null;
          applyCoopRun(leaveShop(cur));
        } else if (nextSnap.phase === 'map' && cur.phase === 'campfire') {
          pendingPhaseReadyRef.current = null;
          applyCoopRun(leaveCampfire(cur));
        } else if (nextSnap.phase === 'map' && cur.phase === 'event') {
          pendingPhaseReadyRef.current = null;
          const next = leaveEvent(cur);
          applyCoopRun(
            next.phase === 'preview' ? { ...next, activeEncounter: null, phase: 'map' } : next,
          );
        } else if (nextSnap.phase === 'map' && cur.phase === 'treasure') {
          pendingPhaseReadyRef.current = null;
          applyCoopRun(leaveTreasure(cur));
        } else if (
          nextSnap.phase === 'fight' &&
          cur.phase === 'preview' &&
          (!nextSnap.currentNodeId || cur.currentNodeId === nextSnap.currentNodeId) &&
          (!nextSnap.fight || nextSnap.fight.nodeId === cur.currentNodeId)
        ) {
          pendingPhaseReadyRef.current = null;
          const next = startSpireEncounter(cur);
          setGiftCharge(0);
          setInboundEvents([]);
          applyCoopRun(next);
          if (!nextSnap.fight) sendStartFightForRun(next);
        } else {
          const staleFightPayload = Boolean(
            nextSnap.phase === 'fight' &&
              nextSnap.fight &&
              nextSnap.currentNodeId &&
              nextSnap.fight.nodeId !== nextSnap.currentNodeId,
          );
          const phaseMismatch = cur.phase !== nextSnap.phase;
          const nodeMismatch = Boolean(
            cur.currentNodeId &&
              nextSnap.currentNodeId &&
              cur.currentNodeId !== nextSnap.currentNodeId,
          );
          const actMismatch = cur.act !== nextSnap.act;
          if (!staleFightPayload && (phaseMismatch || nodeMismatch || actMismatch)) {
            const sameNode =
              !nextSnap.currentNodeId ||
              !cur.currentNodeId ||
              cur.currentNodeId === nextSnap.currentNodeId;
            const hasMatchingFinishedFight = Boolean(
              nextSnap.fight &&
                (!nextSnap.currentNodeId || nextSnap.fight.nodeId === nextSnap.currentNodeId) &&
                nextSnap.fight.outcome !== 'active',
            );
            const waitingForLocalFightFinish =
              cur.phase === 'fight' &&
              (nextSnap.phase === 'reward' || nextSnap.phase === 'defeat') &&
              sameNode &&
              hasMatchingFinishedFight;
            const waitingForServerBossKo =
              cur.phase === 'reward' &&
              nextSnap.phase === 'fight' &&
              nextSnap.fight?.outcome === 'active' &&
              sameNode;
            if (!waitingForLocalFightFinish && !waitingForServerBossKo) {
              if (
                pendingPhaseReadyRef.current &&
                pendingPhaseReadyRef.current.barrierPhase !== nextSnap.phase
              ) {
                pendingPhaseReadyRef.current = null;
              }
              const effectiveLocal: CoopPlayerInfo = local.build
                ? local
                : {
                    ...local,
                    build: {
                      ...serializeSpireBuildForCoop(cur),
                      phaseState: null,
                    },
                  };
              const reconciled = reconstructCoopRunFromSnapshot(nextSnap, effectiveLocal);
              applyCoopRun(reconciled);
              if (nextSnap.phase === 'fight' && !nextSnap.fight && reconciled.phase === 'fight') {
                sendStartFightForRun(reconciled);
              }
            }
          }
        }
      }

      // Flush any queued PHASE_READY that was clicked while disconnected / mid-rejoin!
      const queuedReady = pendingPhaseReadyRef.current;
      if (queuedReady && client) {
        if (nextSnap.phase === queuedReady.barrierPhase) {
          if (!nextSnap.phaseReady[local.playerId]) {
            const sent = client.setPhaseReady(true, {
              ...(queuedReady.nextPhase ? { nextPhase: queuedReady.nextPhase } : {}),
              ...(queuedReady.act !== undefined ? { act: queuedReady.act } : {}),
              ...(queuedReady.floor !== undefined ? { floor: queuedReady.floor } : {}),
            });
            if (sent) pendingPhaseReadyRef.current = null;
          } else {
            pendingPhaseReadyRef.current = null;
          }
        } else if (nextSnap.phase !== 'fight') {
          pendingPhaseReadyRef.current = null;
        }
      }
    }

    // Persist session AFTER hydration/reconciliation:
    //  - Active climbs write to BOTH sessionStorage & persistent storage (with fresh `savedAt`,
    //    overwriting any stale `exitedAt` Floor-1 entry and surviving tab crashes/closes!).
    //  - Lobby stays tab-scoped (`persistent: false`) to preserve Node 20 / 2-tab test isolation.
    if (local) {
      if (isActiveClimbPhase) {
        saveStoredSession(
          {
            roomCode: nextSnap.code,
            playerId: local.playerId,
            sessionToken: client?.getSessionToken() ?? null,
            fighter: local.fighter,
            run: runRef.current,
            savedAt: Date.now(),
          },
          { persistent: true },
        );
      } else {
        saveStoredSession(
          {
            roomCode: nextSnap.code,
            playerId: local.playerId,
            sessionToken: client?.getSessionToken() ?? null,
            fighter: local.fighter,
            run: nextSnap.phase === 'lobby' ? null : runRef.current,
          },
          { persistent: false },
        );
      }
    }
  }, [applyCoopRun, recordFinishedFightComparison, sendStartFightForRun]);

  const ensureClient = useCallback(
    (savedPlayerId?: string): CoopClientLike => {
      if (clientRef.current) {
        if (!savedPlayerId || clientRef.current.getPlayerId() === savedPlayerId) {
          return clientRef.current;
        }
        clientRef.current.dispose();
        clientRef.current = null;
      }
      const client = clientFactory({
        serverUrl: initialCoopServer,
        playerId: savedPlayerId,
        name: fighterRef.current,
        fighter: fighterRef.current,
      });
      client.onSnapshot(handleSnapshot);
      client.onMessage(handleServerMessage);
      client.onStatusChange(status => {
        setClientStatus(status);
        if (status === 'connected') setCreating(false);
      });
      client.onError(err => {
        setCreating(false);
        setErrorMessage(err?.message || 'Connection error');
      });
      clientRef.current = client;
      return client;
    },
    [clientFactory, handleServerMessage, handleSnapshot, initialCoopServer]
  );

  // Persist local co-op SpireRun updates into sessionStorage + persistent storage (active climb)
  // AND sync authoritative build to DO
  useEffect(() => {
    if (!run || !run.coopRoomCode) return;
    const client = clientRef.current;
    if (!client) return;
    const isActiveClimb = run.phase !== 'victory' && run.phase !== 'defeat';
    saveStoredSession(
      {
        roomCode: run.coopRoomCode,
        playerId: client.getPlayerId(),
        sessionToken: client.getSessionToken(),
        fighter: run.fighter,
        run,
        ...(isActiveClimb ? { savedAt: Date.now() } : {}),
      },
      { persistent: isActiveClimb },
    );
    if (!isActiveClimb) {
      clearPersistentStoredSession(run.coopRoomCode);
    }
    const build = serializeSpireBuildForCoop(run, {
      climbHighlights: run.climbHighlights ?? climbHighlightsRef.current,
    });
    const lockedNodeId =
      run.currentNodeId && run.activeEncounter?.challenges?.length
        ? run.currentNodeId
        : undefined;
    const lockedChallenges = lockedNodeId ? run.activeEncounter?.challenges : undefined;
    const hash = JSON.stringify({ build, lockedNodeId });
    if (hash !== lastSyncedBuildHashRef.current) {
      lastSyncedBuildHashRef.current = hash;
      client.syncPlayerState?.(
        build,
        lockedNodeId ? { lockedNodeId, lockedChallenges } : undefined,
      );
    }
  }, [run]);

  // Clean up socket & timers on unmount
  useEffect(
    () => () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      clientRef.current?.dispose();
      clientRef.current = null;
    },
    []
  );

  // ─── Lobby Actions ────────────────────────────────────────────────────────

  const createRoom = useCallback(async () => {
    setErrorMessage(null);
    setCreating(true);
    try {
      const client = ensureClient();
      const res = await client.createAndJoin({
        name: fighterRef.current,
        fighter: fighterRef.current,
      });
      setRoomCode(res.code);
      setCreating(false);
    } catch (err) {
      setCreating(false);
      setErrorMessage(err instanceof Error ? err.message : 'Could not create Duo Room.');
    }
  }, [ensureClient]);

  const joinRoom = useCallback(
    (rawCode: string) => {
      const normalized = normalizeCoopRoomCode(rawCode);
      if (!normalized) {
        setErrorMessage('Enter a valid 4-character room code.');
        return;
      }
      setErrorMessage(null);
      const saved = loadStoredSession(normalized);
      const client = ensureClient(saved?.playerId);
      setRoomCode(normalized);
      const useFighter = saved?.fighter ?? fighterRef.current;
      client.connect(normalized, {
        playerId: saved?.playerId,
        sessionToken: saved?.sessionToken ?? undefined,
        fighter: useFighter,
        name: useFighter,
      });
    },
    [ensureClient]
  );

  const leaveRoom = useCallback(() => {
    const code = roomCode ?? snapshot?.code;
    const curRun = runRef.current;
    const activePhase = snapshot?.phase ?? curRun?.phase ?? 'lobby';
    const isMidClimbExit =
      Boolean(code) &&
      activePhase !== 'lobby' &&
      activePhase !== 'victory' &&
      activePhase !== 'defeat';

    if (isMidClimbExit && code) {
      // CRITICAL FIX (Ash's rejoin wipe): NEVER wipe identity/session/build when exiting
      // mid-climb! Mark resumable in persistent storage so re-entering the room code
      // restores the exact playerId, sessionToken, fighter, and build!
      const client = clientRef.current;
      const localSnap = snapshot?.players.find(p => p.playerId === client?.getPlayerId());
      const stored = loadStoredSession(code);
      const pid = client?.getPlayerId() ?? stored?.playerId;
      if (pid) {
        saveStoredSession(
          {
            roomCode: code,
            playerId: pid,
            sessionToken: client?.getSessionToken() ?? stored?.sessionToken ?? null,
            fighter: curRun?.fighter ?? localSnap?.fighter ?? stored?.fighter ?? fighterRef.current,
            run: curRun ?? stored?.run ?? null,
            exitedAt: Date.now(),
          },
          { persistent: true },
        );
      }
    } else {
      clearStoredSession(code);
    }

    clientRef.current?.leaveLobby?.();
    clientRef.current?.disconnect();
    clientRef.current?.dispose();
    clientRef.current = null;
    pendingPhaseReadyRef.current = null;
    setSnapshot(null);
    setRoomCode(null);
    setClientStatus('idle');
    setCreating(false);
    setErrorMessage(null);
    setInboundEvents([]);
    setGiftCharge(0);
    setSharedTimerSync(null);
    setLastFightBreakdowns({});
    giftedShopHealKeyRef.current = null;
    setGiftedShopHealKey(null);
    lastStartedFightNodeRef.current = null;
    lastSyncedHeartsRef.current = null;
    lastSyncedBuildHashRef.current = null;
    prevPhaseRef.current = null;
    climbLedgerRef.current = [];
    climbHighlightsRef.current = undefined;
    setClimbHighlights(undefined);
    setLastFightComparison(null);
    setClimbComparison(null);
    if (isCoopPartySize(runRef.current?.coopPartySize)) {
      applyCoopRun(null, { exitToSetup: true });
    }
  }, [applyCoopRun, roomCode, snapshot]);

  const updateFighter = useCallback((fighter: CharacterName) => {
    fighterRef.current = fighter;
    const wardrobe = getLocalWardrobeSafe(fighter);
    clientRef.current?.updateLobby({
      fighter,
      name: fighter,
      ...(wardrobe ? { wardrobe } : {}),
    });
  }, []);

  const updateAscension = useCallback((nextAsc: number) => {
    clientRef.current?.updateLobby({ ascension: nextAsc });
  }, []);

  const toggleLobbyReady = useCallback(() => {
    const client = clientRef.current;
    if (!client) return;
    const local = client.getLocalPlayer();
    client.updateLobby({ ready: !(local?.ready ?? false) });
  }, []);

  const startDuoClimb = useCallback(() => {
    const client = clientRef.current;
    if (!client) return;
    const launchSeed = seed > 0 ? seed : randomSeed();
    client.startClimb({
      seed: launchSeed,
      ascension,
    });
  }, [ascension, seed]);

  // ─── Climb Actions ────────────────────────────────────────────────────────

  const voteMapNode = useCallback((nodeId: string) => {
    const client = clientRef.current;
    const cur = runRef.current;
    if (!client || !cur || cur.phase !== 'map') return;
    const node = cur.map.nodes.find(n => n.id === nodeId);
    if (!node) return;
    client.voteNode(nodeId, { nodeKind: node.kind });
  }, []);

  const cancelPreview = useCallback(() => {
    // Before Battle is strictly locked once the party enters so bonus challenges cannot be rerolled.
  }, []);

  const reconnectRoom = useCallback(() => {
    const client = clientRef.current;
    if (client) {
      setErrorMessage(null);
      client.reconnectNow?.();
      return;
    }
    const code = roomCode ?? snapshotRef.current?.code;
    if (code) joinRoom(code);
  }, [joinRoom, roomCode]);

  const markPhaseReady = useCallback(
    (nextPhase?: CoopPhase, opts?: { act?: number; floor?: number }) => {
      const client = clientRef.current;
      const cur = runRef.current;
      const snap = snapshotRef.current;
      if (!client) return;

      // If the authoritative room already moved past the barrier, reconcile local screen immediately
      if (cur && snap) {
        if (snap.phase === 'map' && cur.phase === 'reward') {
          applyCoopRun(finishSpireRewards(cur), { fromReward: true });
          return;
        }
        if (snap.phase === 'victory' && cur.phase === 'reward') {
          applyCoopRun({ ...finishSpireRewards(cur), phase: 'victory' }, { fromReward: true });
          return;
        }
        if (snap.phase === 'map' && cur.phase === 'shop') {
          applyCoopRun(leaveShop(cur));
          return;
        }
        if (snap.phase === 'map' && cur.phase === 'campfire') {
          applyCoopRun(leaveCampfire(cur));
          return;
        }
        if (snap.phase === 'map' && cur.phase === 'event') {
          const next = leaveEvent(cur);
          applyCoopRun(
            next.phase === 'preview' ? { ...next, activeEncounter: null, phase: 'map' } : next,
          );
          return;
        }
        if (snap.phase === 'map' && cur.phase === 'treasure') {
          applyCoopRun(leaveTreasure(cur));
          return;
        }
        if (snap.phase === 'fight' && cur.phase === 'preview') {
          const next = startSpireEncounter(cur);
          applyCoopRun(next);
          if (!snap.fight) sendStartFightForRun(next);
          return;
        }

        // Self-heal fight->reward race: if local finished the fight but server still shows remaining boss HP,
        // flush the lethal delta right before PHASE_READY so DO accepts the Ready immediately!
        if (
          cur.phase === 'reward' &&
          snap.phase === 'fight' &&
          snap.fight &&
          snap.fight.outcome === 'active' &&
          snap.fight.bossHp > 0
        ) {
          client.dealDamage({ amount: snap.fight.bossHp, combo: 0 });
        }
      }

      const barrierPhase = (cur?.phase ?? snap?.phase ?? 'reward') as CoopPhase;
      const sent = client.setPhaseReady(true, {
        ...(nextPhase ? { nextPhase } : {}),
        ...(opts?.act !== undefined ? { act: opts.act } : {}),
        ...(opts?.floor !== undefined ? { floor: opts.floor } : {}),
      });
      if (!sent) {
        // Socket dropped/reconnecting: queue Ready and reconnect automatically instead of silently dropping!
        pendingPhaseReadyRef.current = {
          barrierPhase,
          nextPhase,
          act: opts?.act,
          floor: opts?.floor,
        };
        client.reconnectNow?.();
      } else {
        pendingPhaseReadyRef.current = null;
      }
    },
    [applyCoopRun, sendStartFightForRun]
  );

  const submitFightBreakdown = useCallback((fightRun: RunState, spireRun: SpireRun) => {
    const client = clientRef.current;
    const localId = client?.getPlayerId();
    const story = buildDamageStory(fightRun);
    const enc = spireRun.activeEncounter;
    const floorRec = extractFloorHighlight(fightRun, {
      floor: spireRun.floor,
      act: spireRun.act,
      enemyName: enc?.name ?? fightRun.foeName ?? 'Foe',
      isBoss: enc?.kind === 'boss',
      isElite: enc?.kind === 'elite',
      won: fightRun.status === 'won',
    });
    const mergedHighlights = mergeClimbHighlights(
      spireRun.climbHighlights ?? climbHighlightsRef.current,
      floorRec,
    );
    climbHighlightsRef.current = mergedHighlights;
    setClimbHighlights(mergedHighlights);
    const highlightStats = toCoopHighlightStats(mergedHighlights, spireRun);
    const localWardrobe = getLocalWardrobeSafe(spireRun.fighter);

    const breakdown: CoopPlayerDamageBreakdown = {
      totalDamage: story.totalDamage,
      durationMs: story.durationMs,
      xAxisMode: story.xAxisMode,
      headline: story.headline,
      sources: story.sources.map(s => ({
        id: s.id,
        name: s.name,
        kind: s.kind,
        ...(s.weaponId ? { weaponId: s.weaponId } : {}),
        icon: s.icon,
        color: s.color,
        totalDamage: s.totalDamage,
        share: s.share,
        hits: s.hits,
        biggestHit: s.biggestHit,
        cumulative: s.cumulative,
      })),
      points: story.points.map(pt => ({
        tMs: pt.tMs,
        label: pt.label,
        totalCumulative: pt.totalCumulative,
        stepDamage: pt.stepDamage,
        peakSourceId: pt.peakSourceId,
        ...(pt.callout ? { callout: pt.callout } : {}),
      })),
      crescendoBeats: story.crescendoBeats.map(b => ({
        progress: b.progress,
        pointIndex: b.pointIndex,
        sourceId: b.sourceId,
        ...(b.weaponId ? { weaponId: b.weaponId } : {}),
        color: b.color,
        damage: b.damage,
        label: b.label,
      })),
      weaponLevels: { ...spireRun.weaponLevels },
      ...(spireRun.equippedEvolutions ? { equippedEvolutions: { ...spireRun.equippedEvolutions } } : {}),
      ...(spireRun.unlockedEvolutions ? { unlockedEvolutions: [...spireRun.unlockedEvolutions] } : {}),
      highlights: highlightStats,
      ...(localWardrobe ? { wardrobe: localWardrobe } : {}),
    };

    if (localId) {
      setLastFightBreakdowns(prev => ({ ...prev, [localId]: breakdown }));
    }
    const fightId =
      snapshotRef.current?.fight?.fightId ??
      (spireRun.currentNodeId
        ? `${spireRun.coopRoomCode ?? 'coop'}-${spireRun.act}-${spireRun.floor}-${spireRun.currentNodeId}`
        : null);
    if (client && fightId) {
      client.submitFightBreakdown?.(fightId, breakdown);
    }
  }, []);

  const syncHearts = useCallback((hearts: number, maxHearts: number) => {
    const client = clientRef.current;
    if (!client || !runRef.current?.coopRoomCode) return;
    const last = lastSyncedHeartsRef.current;
    if (last && last.hearts === hearts && last.maxHearts === maxHearts) return;
    lastSyncedHeartsRef.current = { hearts, maxHearts };
    client.updateHearts(hearts, { maxHearts });
  }, []);

  // ─── Derived Player Views & Active Flag ───────────────────────────────────

  const localPid = clientRef.current?.getPlayerId() ?? '';
  const displayNameMap = useMemo(
    () => disambiguateCoopPlayerNames(snapshot?.players ?? []),
    [snapshot?.players]
  );
  const localRaw = useMemo(
    () => snapshot?.players.find(p => p.playerId === localPid) ?? null,
    [snapshot, localPid]
  );
  const alliesRaw = useMemo(
    () => snapshot?.players.filter(p => p.playerId !== localPid) ?? [],
    [snapshot, localPid]
  );
  const allyRaw = alliesRaw[0] ?? null;

  const localPlayer = useMemo(() => toPlayerView(localRaw, displayNameMap), [localRaw, displayNameMap]);
  const allyPlayers = useMemo(
    () => alliesRaw.map(p => toPlayerView(p, displayNameMap)!).filter(Boolean),
    [alliesRaw, displayNameMap]
  );
  const allyPlayer = allyPlayers[0] ?? null;
  const isHost = localRaw?.role === 'host';
  const partySize = useMemo(
    () =>
      snapshot
        ? clampCoopPartySize(Math.max(2, snapshot.players.length))
        : (run?.coopPartySize && run.coopPartySize >= 2 ? run.coopPartySize : 1),
    [snapshot, run?.coopPartySize]
  );
  const isCoopClimbActive = Boolean(isCoopPartySize(run?.coopPartySize) && (roomCode || snapshot?.code));
  const connectionState = mapConnectionStatus(clientStatus, creating);

  const canStartClimb = Boolean(
    isHost &&
      connectionState === 'connected' &&
      localRaw?.ready &&
      alliesRaw.length >= 1 &&
      alliesRaw.every(a => a.ready && a.connected)
  );

  const phaseReadyByPlayer = useMemo<Readonly<Record<string, boolean>>>(
    () => snapshot?.phaseReady ?? {},
    [snapshot?.phaseReady]
  );
  const localPhaseReady = Boolean(localPid && phaseReadyByPlayer[localPid]);
  const allAlliesPhaseReady =
    alliesRaw.length > 0 && alliesRaw.every(a => Boolean(phaseReadyByPlayer[a.playerId]));
  const allyPhaseReady = allAlliesPhaseReady;
  const totalPlayersCount = Math.max(1, snapshot?.players.length ?? partySize);
  const readyPlayersCount = snapshot
    ? snapshot.players.filter(p => Boolean(phaseReadyByPlayer[p.playerId])).length
    : (localPhaseReady ? 1 : 0) + (allAlliesPhaseReady ? 1 : 0);
  const waitingAllies = alliesRaw.filter(a => !phaseReadyByPlayer[a.playerId]);
  const nameOf = useCallback(
    (p: CoopPlayerInfo) => displayNameMap.get(p.playerId) ?? p.name,
    [displayNameMap]
  );
  const waitingNameLabel =
    waitingAllies.length === 1
      ? nameOf(waitingAllies[0])
      : waitingAllies.length > 1
        ? `${waitingAllies.length} allies`
        : alliesRaw.length > 1
          ? 'all allies'
          : allyRaw
            ? nameOf(allyRaw)
            : 'Partner';

  const isEffectiveLeader = Boolean(
    localPid &&
      snapshot &&
      (isHost ||
        (!snapshot.players.some(p => p.role === 'host' && p.connected) &&
          snapshot.players.find(p => p.connected)?.playerId === localPid))
  );
  const connectedPlayers = useMemo(
    () => snapshot?.players.filter(p => p.connected) ?? [],
    [snapshot?.players]
  );
  const canContinueWithoutOffline = useMemo(() => {
    if (!isCoopClimbActive || !run || !snapshot || !isEffectiveLeader) return false;
    if (!alliesRaw.some(a => !a.connected) || connectedPlayers.length === 0) return false;
    if (run.phase === 'map') {
      const reachable = reachableNodeIds(run.map, run.currentNodeId);
      const myVote = snapshot.mapVotes[localPid] ?? null;
      return Boolean(
        myVote &&
          reachable.includes(myVote) &&
          connectedPlayers.every(p => snapshot.mapVotes[p.playerId] === myVote)
      );
    }
    if (
      run.phase === 'preview' ||
      run.phase === 'reward' ||
      run.phase === 'shop' ||
      run.phase === 'campfire' ||
      run.phase === 'event' ||
      run.phase === 'treasure'
    ) {
      return connectedPlayers.every(p => Boolean(phaseReadyByPlayer[p.playerId]));
    }
    return false;
  }, [
    isCoopClimbActive,
    run,
    snapshot,
    isEffectiveLeader,
    alliesRaw,
    connectedPlayers,
    localPid,
    phaseReadyByPlayer,
  ]);

  const continueWithoutOffline = useCallback(() => {
    const client = clientRef.current;
    const cur = runRef.current;
    const snap = snapshotRef.current;
    if (!client || !cur || !snap) return;
    const myPid = client.getPlayerId();
    if (cur.phase === 'map') {
      const myVote = myPid ? snap.mapVotes[myPid] ?? null : null;
      if (!myVote) return;
      const node = cur.map.nodes.find(n => n.id === myVote);
      if (!node) return;
      client.voteNode(myVote, { nodeKind: node.kind, confirm: true });
      return;
    }
    if (cur.phase === 'preview') {
      client.setPhaseReady(true, { nextPhase: 'fight', force: true });
      return;
    }
    if (cur.phase === 'reward') {
      const nextPhase: CoopPhase =
        cur.reward?.isActBoss && cur.act === 1 && !cur.endless ? 'victory' : 'map';
      const nextAct = cur.reward?.isActBoss && nextPhase === 'map' ? cur.act + 1 : cur.act;
      client.setPhaseReady(true, { nextPhase, act: nextAct, floor: cur.floor, force: true });
      return;
    }
    if (
      cur.phase === 'shop' ||
      cur.phase === 'campfire' ||
      cur.phase === 'event' ||
      cur.phase === 'treasure'
    ) {
      client.setPhaseReady(true, { nextPhase: 'map', force: true });
    }
  }, []);

  // ─── Screen-Specific Co-Op Configs ────────────────────────────────────────

  const mapVotes = useMemo<SpireCoopMapVotes | undefined>(() => {
    if (!isCoopClimbActive || !run || !snapshot) return undefined;
    const reachable = reachableNodeIds(run.map, run.currentNodeId);
    const playerIds = snapshot.players.map(p => p.playerId);
    const consensus = evaluateMapVoteConsensus(snapshot.mapVotes, playerIds, reachable);
    const allyVotes = alliesRaw.map(a => ({
      playerId: a.playerId,
      name: nameOf(a),
      fighter: migrateCharacterName(a.fighter),
      voteNodeId: snapshot.mapVotes[a.playerId] ?? null,
      connected: a.connected,
    }));
    const firstWaitingVoteAlly = allyVotes.find(a => !a.voteNodeId);
    return {
      localPlayerId: localPid,
      localFighter: run.fighter,
      localVoteNodeId: snapshot.mapVotes[localPid] ?? null,
      allyFighter: allyRaw ? migrateCharacterName(allyRaw.fighter) : null,
      allyName:
        firstWaitingVoteAlly?.name ??
        (alliesRaw.length > 1 ? `${alliesRaw.length} allies` : allyRaw ? nameOf(allyRaw) : 'Partner'),
      allyVoteNodeId: allyRaw ? (snapshot.mapVotes[allyRaw.playerId] ?? null) : null,
      allyConnected: alliesRaw.some(a => a.connected),
      votesDiffer: consensus.status === 'mismatch',
      allyVotes,
      votedCount: consensus.votedCount,
      totalPlayers: consensus.totalPlayers,
    };
  }, [isCoopClimbActive, run, snapshot, localPid, allyRaw, alliesRaw, nameOf]);

  const shopConfig = useMemo<SpireCoopShopConfig | undefined>(() => {
    if (!isCoopClimbActive || !run || run.phase !== 'shop' || !run.shop || !allyRaw) return undefined;
    const shopFloorKey = `${run.id}:${run.floor}`;
    const resolveTarget = (targetPlayerId?: string) =>
      (targetPlayerId ? alliesRaw.find(a => a.playerId === targetPlayerId) : undefined) ?? allyRaw;
    return {
      allyName: waitingNameLabel,
      allyFighter: migrateCharacterName(allyRaw.fighter),
      allyHearts: allyRaw.hearts,
      allyMaxHearts: allyRaw.maxHearts,
      allyConnected: alliesRaw.some(a => a.connected),
      allies: allyPlayers,
      readyCount: readyPlayersCount,
      totalPlayers: totalPlayersCount,
      allAlliesReady: allAlliesPhaseReady,
      giftHealCost: run.shop.healCost,
      giftHealAmount: COOP_SHOP_GIFT_HEAL_AMOUNT,
      giftedHeal: giftedShopHealKey === shopFloorKey,
      localReady: localPhaseReady,
      allyReady: allAlliesPhaseReady,
      onGiftHealToAlly: (targetPlayerId?: string) => {
        const cur = runRef.current;
        if (!cur) return;
        const curKey = `${cur.id}:${cur.floor}`;
        if (giftedShopHealKeyRef.current === curKey) return;
        const recipient = resolveTarget(targetPlayerId);
        const res = applyCoopShopGiftHeal(cur);
        if (!res) return;
        giftedShopHealKeyRef.current = curKey;
        setGiftedShopHealKey(curKey);
        applyCoopRun(res.run);
        clientRef.current?.sendGift('shop_gift', {
          targetPlayerId: recipient.playerId,
          shopGift: {
            giftType: 'heal',
            healAmount: res.healAmount,
            label: `Trail Tonic (+${res.healAmount} ♥)`,
          },
        });
        showNotice(`Gifted +${res.healAmount} ♥ to ${nameOf(recipient)}!`);
      },
      onGiftWeaponToAlly: (offerIndex: number, targetPlayerId?: string) => {
        const cur = runRef.current;
        if (!cur) return;
        const recipient = resolveTarget(targetPlayerId);
        const res = applyCoopShopGiftWeapon(cur, offerIndex);
        if (!res) return;
        const weaponName = getArmoryWeapon(res.weaponId)?.name ?? res.weaponId;
        applyCoopRun(res.run);
        clientRef.current?.sendGift('shop_gift', {
          targetPlayerId: recipient.playerId,
          shopGift: {
            giftType: 'weapon',
            weaponId: res.weaponId,
            weaponLevel: res.level,
            label: weaponName,
          },
        });
        showNotice(`Gifted ${weaponName} to ${nameOf(recipient)}!`);
      },
    };
  }, [
    isCoopClimbActive,
    run,
    allyRaw,
    alliesRaw,
    allyPlayers,
    waitingNameLabel,
    readyPlayersCount,
    totalPlayersCount,
    giftedShopHealKey,
    localPhaseReady,
    allAlliesPhaseReady,
    applyCoopRun,
    nameOf,
    showNotice,
  ]);

  const campfireConfig = useMemo<SpireCoopCampfireConfig | undefined>(() => {
    if (!isCoopClimbActive || !run || run.phase !== 'campfire' || !run.campfire || !allyRaw) {
      return undefined;
    }
    const allyHealAmount = Math.max(2, run.campfire.healAmount);
    const resolveTarget = (targetPlayerId?: string) =>
      (targetPlayerId ? alliesRaw.find(a => a.playerId === targetPlayerId) : undefined) ?? allyRaw;
    return {
      allyName: waitingNameLabel,
      allyFighter: migrateCharacterName(allyRaw.fighter),
      allyHearts: allyRaw.hearts,
      allyMaxHearts: allyRaw.maxHearts,
      allyConnected: alliesRaw.some(a => a.connected),
      allies: allyPlayers,
      readyCount: readyPlayersCount,
      totalPlayers: totalPlayersCount,
      allAlliesReady: allAlliesPhaseReady,
      allyHealAmount,
      localReady: localPhaseReady,
      allyReady: allAlliesPhaseReady,
      onHealAlly: (targetPlayerId?: string) => {
        const cur = runRef.current;
        if (!cur) return;
        const recipient = resolveTarget(targetPlayerId);
        const recName = nameOf(recipient);
        const res = applyCoopCampfireHealAlly(cur, recName, allyHealAmount);
        if (!res) return;
        applyCoopRun(res.run);
        clientRef.current?.sendGift('shop_gift', {
          targetPlayerId: recipient.playerId,
          shopGift: {
            giftType: 'heal',
            healAmount: res.allyHealAmount,
            label: `Campfire Warmth (+${res.allyHealAmount} ♥)`,
          },
        });
        showNotice(`Sent +${res.allyHealAmount} ♥ warmth to ${recName}!`);
      },
      onDuoForge: (weaponId: string, targetPlayerId?: string) => {
        const cur = runRef.current;
        if (!cur) return;
        const recipient = resolveTarget(targetPlayerId);
        const recName = nameOf(recipient);
        const res = applyCoopCampfireDuoForge(cur, weaponId, recName);
        if (!res) return;
        applyCoopRun(res.run);
        clientRef.current?.sendGift('shop_gift', {
          targetPlayerId: recipient.playerId,
          shopGift: {
            giftType: 'forge',
            label: 'Duo Forge Spark',
          },
        });
        showNotice(`Sent a Duo Forge spark to ${recName}!`);
      },
    };
  }, [
    isCoopClimbActive,
    run,
    allyRaw,
    alliesRaw,
    allyPlayers,
    waitingNameLabel,
    readyPlayersCount,
    totalPlayersCount,
    localPhaseReady,
    allAlliesPhaseReady,
    applyCoopRun,
    nameOf,
    showNotice,
  ]);

  const phaseReadyBarrier = useMemo<SpireCoopReadyBarrier | undefined>(() => {
    if (
      !isCoopClimbActive ||
      !run ||
      (run.phase !== 'reward' &&
        run.phase !== 'event' &&
        run.phase !== 'treasure' &&
        run.phase !== 'preview')
    ) {
      return undefined;
    }
    return {
      allyName: waitingNameLabel,
      allyFighter: allyRaw ? migrateCharacterName(allyRaw.fighter) : undefined,
      localReady: localPhaseReady,
      allyReady: allAlliesPhaseReady,
      allyConnected: alliesRaw.some(a => a.connected),
      allies: alliesRaw.map(a => ({
        playerId: a.playerId,
        name: nameOf(a),
        fighter: migrateCharacterName(a.fighter),
        ready: Boolean(phaseReadyByPlayer[a.playerId]),
        connected: a.connected,
      })),
      readyCount: readyPlayersCount,
      totalPlayers: totalPlayersCount,
      allAlliesReady: allAlliesPhaseReady,
    };
  }, [
    isCoopClimbActive,
    run,
    allyRaw,
    alliesRaw,
    waitingNameLabel,
    localPhaseReady,
    allAlliesPhaseReady,
    phaseReadyByPlayer,
    readyPlayersCount,
    totalPlayersCount,
    nameOf,
  ]);

  const rewardReadyBarrier = run?.phase === 'reward' ? phaseReadyBarrier : undefined;

  // ─── Live Combat Session (`CoopCombatSession` for AdventureRun) ───────────

  const combatSession = useMemo<CoopCombatSession | undefined>(() => {
    if (!isCoopClimbActive || !run || run.phase !== 'fight' || !run.activeEncounter) {
      return undefined;
    }
    const rawFight = snapshot?.fight ?? null;
    const fight =
      rawFight && run.currentNodeId && rawFight.nodeId === run.currentNodeId ? rawFight : null;
    const activePartySize = clampCoopPartySize(
      Math.max(2, snapshot?.players.length ?? run.coopPartySize ?? 2)
    );
    const scaledLevel = spireEncounterToLevel(run, run.activeEncounter, {
      coopPartySize: activePartySize,
    });
    const fallbackMaxHp = scaledLevel.foes[0]?.hp ?? 100;
    const sharedBossMaxHp = fight?.bossMaxHp ?? fallbackMaxHp;
    const sharedBossHp = fight ? fight.bossHp : sharedBossMaxHp;
    const sharedOutcome: 'playing' | 'won' | 'lost' =
      fight?.outcome === 'victory'
        ? 'won'
        : fight?.outcome === 'defeat'
          ? 'lost'
          : 'playing';
    const sharedDefeatReason =
      fight?.defeatReason === 'both_caged'
        ? 'both_caged'
        : fight?.defeatReason === 'timeout'
          ? 'time_up'
          : fight?.defeatReason === 'retreat'
            ? 'retreat'
            : undefined;
    const sharedTimeRemainingMs = sharedTimerSync
      ? sharedTimerSync.remainingMs
      : fight && typeof fight.timerRemainingMs === 'number'
        ? fight.timerRemainingMs
        : fight && fight.startedAt > 0
          ? Math.max(0, fight.timerSec * 1000 - Math.max(0, Date.now() - fight.startedAt))
          : undefined;
    const sharedTimeReceivedAtMs = sharedTimerSync ? sharedTimerSync.receivedAtMs : Date.now();
    const sharedTimeLeft =
      sharedTimeRemainingMs !== undefined
        ? Math.max(
            0,
            Math.ceil(
              (sharedTimeRemainingMs - Math.max(0, Date.now() - sharedTimeReceivedAtMs)) / 1000,
            ),
          )
        : undefined;

    const alliesList: CoopAllyStatus[] = alliesRaw.map(a => {
      const allyWardrobe = a.wardrobe ?? a.build?.wardrobe;
      const wireWardrobe = allyWardrobe ? serializeLoadoutForCoop(allyWardrobe) : undefined;
      return {
        playerId: a.playerId,
        fighter: migrateCharacterName(a.fighter, 'Sly Fox'),
        name: nameOf(a),
        hearts: a.hearts,
        maxHearts: a.maxHearts,
        caged: Boolean(a.caged),
        rescueProgress: a.rescueProgress,
        rescueNeeded: a.rescueNeeded,
        connected: Boolean(a.connected),
        combo: a.combo,
        ...(wireWardrobe && Object.keys(wireWardrobe).length > 0 ? { wardrobe: wireWardrobe } : {}),
      };
    });
    const featuredAlly =
      alliesList.find(a => a.caged) ??
      [...alliesList].sort(
        (a, b) => a.hearts / Math.max(1, a.maxHearts) - b.hearts / Math.max(1, b.maxHearts)
      )[0] ??
      alliesList[0] ??
      null;

    const combatState: CoopCombatSession['state'] & CoopCombatTimeSyncState = {
      allyFighter: featuredAlly?.fighter ?? 'Sly Fox',
      allyName:
        alliesList.length > 1
          ? 'your allies'
          : (featuredAlly?.name ?? 'Partner'),
      allyHearts: featuredAlly?.hearts ?? 5,
      allyMaxHearts: featuredAlly?.maxHearts ?? 5,
      allyCaged: Boolean(featuredAlly?.caged),
      allyRescueProgress: featuredAlly?.rescueProgress ?? 0,
      allyRescueNeeded: featuredAlly?.rescueNeeded ?? 3,
      allyConnected: alliesList.some(a => a.connected),
      allyCombo: featuredAlly?.combo ?? 0,
      allies: alliesList,
      giftCharge,
      giftChargeMax: GIFT_CHARGE_MAX,
      localCaged: Boolean(localRaw?.caged),
      rescueProgress: localRaw?.rescueProgress ?? 0,
      rescueNeeded: localRaw?.rescueNeeded ?? 3,
      sharedBossHp,
      sharedBossMaxHp,
      // Counters are player-specific: do NOT push sharedParryPhase to override local enemy counters!
      sharedTimeLeft,
      ...(sharedTimeRemainingMs !== undefined
        ? {
            sharedTimeRemainingMs,
            sharedTimeReceivedAtMs,
            sharedTimeSyncSeq: sharedTimerSync?.seq,
          }
        : {}),
      sharedSynergy: fight?.synergy,
      sharedOutcome,
      sharedDefeatReason,
      inboundEvents,
    };

    const combatCallbacks: CoopCombatSession['callbacks'] & CoopCombatTimeSyncCallbacks = {
      onDealDamage: ({ amount, combo, isRainbow, isSet, vfxSource }) => {
        const label = encodeCoopVfxLabel(vfxSource);
        clientRef.current?.dealDamage({ amount, combo, isRainbow, ...(label ? { label } : {}) });
        if (isSet !== false && amount > 0) {
          setGiftCharge(prev => Math.min(GIFT_CHARGE_MAX, prev + 1));
        }
      },
      onParryLanded: ({ perfect, staggerMs }) => {
        clientRef.current?.reportParry({
          kind: perfect ? 'perfect' : 'parry',
          parryPhase: 'staggered',
          staggerMs,
        });
      },
      onSynergyDelta: deltas => {
        clientRef.current?.sendSynergyDelta(deltas);
      },
      onTimeDelta: deltaSec => {
        clientRef.current?.sendTimeDelta?.(deltaSec);
      },
      onHeartStateChange: ({ hearts, maxHearts }) => {
        clientRef.current?.updateHearts(hearts, { maxHearts });
      },
      onBoardCounterStatus: hasCounter => {
        clientRef.current?.reportBoardCounterStatus(hasCounter);
      },
      onSendGift: (gift: CoopCombatGiftKind, targetPlayerId?: string) => {
        setGiftCharge(0);
        clientRef.current?.sendGift(
          gift,
          targetPlayerId ? { targetPlayerId } : undefined
        );
      },
      onSendEmote: emote => {
        clientRef.current?.sendEmote(toEmoteKind(emote), emote);
      },
      onCoopFightOutcome: (outcome, fightRun) => {
        const liveSnap = snapshotRef.current;
        const liveFight = liveSnap?.fight;
        if (outcome === 'won') {
          if (liveFight && liveFight.outcome === 'active' && liveFight.bossHp > 0) {
            clientRef.current?.dealDamage({
              amount: liveFight.bossHp,
              combo: fightRun.combo,
            });
          }
        } else if (
          outcome === 'lost' &&
          liveFight?.outcome !== 'victory' &&
          liveSnap?.phase !== 'reward' &&
          (fightRun.endReason === 'survived' || (fightRun.timeLeft !== null && fightRun.timeLeft <= 0))
        ) {
          clientRef.current?.reportFightTimeout();
        }
      },
    };

    return {
      state: combatState,
      callbacks: combatCallbacks,
    };
  }, [
    isCoopClimbActive,
    run,
    snapshot,
    alliesRaw,
    localRaw,
    giftCharge,
    inboundEvents,
    nameOf,
    sharedTimerSync,
  ]);

  return {
    isCoopClimbActive,
    roomCode: roomCode ?? snapshot?.code ?? null,
    connectionState,
    errorMessage,
    isHost,
    localPlayer,
    allyPlayer,
    allyPlayers,
    partySize,
    phaseReadyByPlayer,
    canStartClimb,
    canContinueWithoutOffline,
    snapshot,
    notice,
    allyPhaseReady,
    createRoom,
    joinRoom,
    leaveRoom,
    updateFighter,
    updateAscension,
    toggleLobbyReady,
    startDuoClimb,
    voteMapNode,
    cancelPreview,
    markPhaseReady,
    continueWithoutOffline,
    reconnectRoom,
    syncHearts,
    startActiveEncounterFight: sendStartFightForRun,
    submitFightBreakdown,
    lastFightComparison,
    climbComparison,
    lastFightBreakdowns,
    climbHighlights,
    mapVotes,
    shopConfig,
    campfireConfig,
    rewardReadyBarrier,
    phaseReadyBarrier,
    combatSession,
  };
};
