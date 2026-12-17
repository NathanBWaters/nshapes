/**
 * Starfall Summit — 2–8P Co-Op Session Controller Hook (`useCoopSummit`).
 * Built on shared `useCoopRoomSessionCore` + `buildCoopCombatSession`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterName } from '@/types';
import type { RunState } from '@/adventure/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { toFriendlyError } from '@/utils/friendlyError';
import { formatCoins } from '@/utils/currency';
import { normalizeCoopRoomCode } from '@/adventure/dailySeed';
import { COOP_DEFAULT_MAX_HEARTS, COOP_PLAYER_PALETTE } from '@/coop/protocol';
import {
  buildCoopCombatSession, buildCoopFightComparison, createCoopSessionStorage,
  disambiguateCoopPlayerNames, getLocalWardrobeSafe, loadDefaultCoopClient,
  mapCoopConnectionStatus, serializeFightDamageBreakdown, useCoopRoomSessionCore,
  type StoredCoopSessionBase,
} from '@/coop/useCoopRoomSession';
import { createRng, randomSeed } from '@/adventure/engine/rng';
import type { WardrobeLoadout } from '@/rig/types';
import { useSocialProfile } from '@/social/profile';
import { FINAL_SUMMIT_ACT } from '../data/encounters';
import { extractFloorHighlight, mergeClimbHighlights, toCoopHighlightStats } from '../engine/summitRecap';
import { clampCoopPartySize, isCoopPartySize, spireEncounterLoadout, spireEncounterToLevel } from '../engine/bridge';
import {
  applyCoopCampfireDuoForge, applyCoopCampfireHealAlly, applyCoopReceivedDuoForgeSpark,
  applyCoopReceivedHeal, applyCoopReceivedWeaponGift, applyCoopShopGiftHeal,
  applyCoopShopGiftWeapon, COOP_SHOP_GIFT_HEAL_AMOUNT, evaluateMapVoteConsensus,
} from '../engine/coopHelpers';
import { generateActMap, reachableNodeIds } from '../engine/mapGen';
import {
  cancelSpirePreview, computeSummitInterest, createSpireRun, enterEndlessSpire, finishSpireRewards,
  leaveCampfire, leaveEvent, leaveShop, leaveTreasure, rollEvolutionOptions,
  rollSynergyWeapons, selectSpireNode, startSpireEncounter,
} from '../engine/runState';
import type {
  CoopDamageComparison, CoopPlayerDamageSeries, SpireBattleChallenge, SpireCampfireState,
  SpireClimbHighlights, SpireCoopCampfireConfig, SpireCoopConnectionState, SpireCoopMapVotes,
  SpireCoopPlayerView, SpireCoopReadyBarrier, SpireCoopShopConfig, SpireEventState,
  SpireRewardBundle, SpireRun, SpireRunStats, SpireShopState, SpireTreasureState,
} from '../types';
import type {
  CoopClientLike, CoopClientOptions, CoopCombatSession, CoopFightSnapshot, CoopPhase,
  CoopPlayerBuildState, CoopPlayerDamageBreakdown, CoopPlayerInfo, CoopRoomSnapshot, CoopServerMessage,
} from './coopContracts';

export { disambiguateCoopPlayerNames };

interface StoredSummitSession extends StoredCoopSessionBase { run?: SpireRun | null }

const sessionStore = createCoopSessionStorage<StoredSummitSession>({
  sessionKeyPrefix: 'trioevo_spire_coop_v1_',
  persistentKeyPrefix: 'spire_coop_resumable_v1_',
  parseExtra: parsed => ({ run: parsed.run ?? null }),
  requirePersistentTimestampOnWeb: true,
});

const hashRewardKey = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const isStoredRunStale = (storedRun: SpireRun, snap: CoopRoomSnapshot, local: CoopPlayerInfo): boolean =>
  Boolean(
    (local.build &&
      ((typeof local.build.act === 'number' && storedRun.act < local.build.act) ||
        (typeof local.build.floor === 'number' && storedRun.floor < local.build.floor))) ||
      storedRun.act < snap.act ||
      (snap.currentNodeId !== null && storedRun.currentNodeId !== snap.currentNodeId && storedRun.floor < snap.floor),
  );

/** Serialize a local Summit run's character, build, economy & sub-screen state for DO persistence. */
export const serializeSpireBuildForCoop = (
  run: SpireRun,
  opts?: { wardrobe?: WardrobeLoadout; climbHighlights?: SpireClimbHighlights },
): CoopPlayerBuildState => {
  const tag = { nodeId: run.currentNodeId, act: run.act, floor: run.floor };
  const phaseState: Record<string, unknown> | null =
    run.phase === 'reward' && run.reward ? { ...tag, reward: run.reward } :
    run.phase === 'shop' && run.shop ? { ...tag, shop: run.shop } :
    run.phase === 'campfire' && run.campfire ? { ...tag, campfire: run.campfire } :
    run.phase === 'event' && run.event ? { ...tag, event: run.event } :
    run.phase === 'treasure' && run.treasure ? { ...tag, treasure: run.treasure } : null;

  const wardrobe = opts?.wardrobe ?? getLocalWardrobeSafe(run.fighter);
  const hl = opts?.climbHighlights ?? run.climbHighlights;
  const highlights = hl || run.stats.floorsCleared > 0 || run.stats.totalSets > 0 || run.stats.totalDamage > 0
    ? toCoopHighlightStats(hl, run)
    : undefined;
  const s = run.stats;

  return {
    fighter: run.fighter, act: run.act, floor: run.floor,
    hearts: run.hearts, maxHearts: run.maxHearts, coins: run.coins, startingHints: run.startingHints,
    weapons: [...run.weapons], weaponLevels: { ...run.weaponLevels },
    ...(run.weaponStarforge ? { weaponStarforge: { ...run.weaponStarforge } } : {}),
    ...(run.equippedEvolutions ? { equippedEvolutions: { ...run.equippedEvolutions } } : {}),
    ...(run.unlockedEvolutions ? { unlockedEvolutions: [...run.unlockedEvolutions] } : {}),
    upgrades: { ...run.upgrades },
    extraEvolutionDurationMs: run.extraEvolutionDurationMs,
    extraEvolutionChargeBonus: run.extraEvolutionChargeBonus,
    ...(run.summitScalingRateMult !== undefined ? { summitScalingRateMult: run.summitScalingRateMult } : {}),
    ...(run.summitResonanceMult !== undefined ? { summitResonanceMult: run.summitResonanceMult } : {}),
    ...(run.summitSlotPower !== undefined ? { summitSlotPower: run.summitSlotPower } : {}),
    ...(run.awakenedEvoIds ? { awakenedEvoIds: [...run.awakenedEvoIds] } : {}),
    seenEvents: [...run.seenEvents], seenEnemies: [...run.seenEnemies],
    ...(run.lastChallengeKinds ? { lastChallengeKinds: [...run.lastChallengeKinds] } : {}),
    ...(run.lockedNodeChallenges ? { lockedNodeChallenges: { ...run.lockedNodeChallenges } } : {}),
    stats: {
      floorsCleared: s.floorsCleared, skirmishesWon: s.skirmishesWon, elitesWon: s.elitesWon,
      bossesWon: s.bossesWon, totalDamage: s.totalDamage, biggestHit: s.biggestHit,
      peakDpm: s.peakDpm, totalSets: s.totalSets, parries: s.parries, perfectParries: s.perfectParries,
      evolutionsForged: s.evolutionsForged, forgedRecipeIds: s.forgedRecipeIds,
      coinsSpent: s.coinsSpent, eventsResolved: s.eventsResolved,
      ...(s.lastFightTimeLeftSec !== undefined ? { lastFightTimeLeftSec: s.lastFightTimeLeftSec } : {}),
      ...(s.lastFightTimerTotalSec !== undefined ? { lastFightTimerTotalSec: s.lastFightTimerTotalSec } : {}),
    },
    ...(phaseState ? { phaseState } : {}),
    ...(wardrobe ? { wardrobe } : {}),
    ...(highlights ? { highlights } : {}),
  };
};

const extractPlayerLockedChallenges = (
  snapshot: CoopRoomSnapshot, playerId: string, buildLocked?: Record<string, unknown>,
): Record<string, SpireBattleChallenge[]> => {
  const out: Record<string, SpireBattleChallenge[]> = {};
  if (buildLocked) {
    for (const [nodeId, list] of Object.entries(buildLocked)) {
      if (Array.isArray(list)) out[nodeId] = list as SpireBattleChallenge[];
    }
  }
  if (snapshot.lockedNodeChallenges) {
    const prefix = `${playerId}:`;
    for (const [key, list] of Object.entries(snapshot.lockedNodeChallenges)) {
      if (key.startsWith(prefix) && Array.isArray(list)) out[key.slice(prefix.length)] = list as SpireBattleChallenge[];
    }
  }
  return out;
};

const toPlayerView = (p: CoopPlayerInfo | null | undefined, displayNames?: ReadonlyMap<string, string>): SpireCoopPlayerView | null => {
  if (!p) return null;
  const wardrobe = p.wardrobe ?? p.build?.wardrobe;
  const highlights = p.highlights ?? p.build?.highlights;
  return {
    playerId: p.playerId, role: p.role, name: displayNames?.get(p.playerId) ?? p.name,
    fighter: migrateCharacterName(p.fighter), ready: p.ready, connected: p.connected,
    hearts: p.hearts, maxHearts: p.maxHearts, caged: p.caged,
    ...(wardrobe ? { wardrobe } : {}), ...(highlights ? { highlights } : {}),
  };
};

/** Deterministically reconstruct a co-op SpireRun from an authoritative DO room `SNAPSHOT`. */
export const reconstructCoopRunFromSnapshot = (snapshot: CoopRoomSnapshot, localPlayer: CoopPlayerInfo): SpireRun => {
  const build = localPlayer.build ?? null;
  const safeFighter = migrateCharacterName(build?.fighter ?? localPlayer.fighter);
  const partySize = clampCoopPartySize(Math.max(2, snapshot.players.length));
  const lockedChallenges = extractPlayerLockedChallenges(snapshot, localPlayer.playerId, build?.lockedNodeChallenges);
  let next: SpireRun = {
    ...createSpireRun(safeFighter, snapshot.ascension, snapshot.seed),
    coopPartySize: partySize, coopRoomCode: snapshot.code,
    ...(Object.keys(lockedChallenges).length > 0 ? { lockedNodeChallenges: lockedChallenges } : {}),
  };

  if (build) {
    next = {
      ...next,
      floor: Math.max(next.floor, build.floor ?? 0),
      hearts: Math.max(0, Math.min(build.maxHearts, build.hearts)),
      maxHearts: Math.max(1, build.maxHearts),
      coins: Math.max(0, build.coins),
      startingHints: build.startingHints ?? next.startingHints,
      weapons: build.weapons.length > 0 ? [...build.weapons] : next.weapons,
      weaponLevels: Object.keys(build.weaponLevels).length > 0 ? { ...build.weaponLevels } : next.weaponLevels,
      ...(build.weaponStarforge ? { weaponStarforge: { ...build.weaponStarforge } } : {}),
      ...(build.equippedEvolutions ? { equippedEvolutions: { ...build.equippedEvolutions } } : {}),
      ...(build.unlockedEvolutions ? { unlockedEvolutions: [...build.unlockedEvolutions] } : {}),
      upgrades: build.upgrades ? { ...build.upgrades } : next.upgrades,
      extraEvolutionDurationMs: build.extraEvolutionDurationMs ?? next.extraEvolutionDurationMs,
      extraEvolutionChargeBonus: build.extraEvolutionChargeBonus ?? next.extraEvolutionChargeBonus,
      ...(build.summitScalingRateMult !== undefined ? { summitScalingRateMult: build.summitScalingRateMult } : {}),
      ...(build.summitResonanceMult !== undefined ? { summitResonanceMult: build.summitResonanceMult } : {}),
      ...(build.summitSlotPower !== undefined ? { summitSlotPower: build.summitSlotPower } : {}),
      ...(build.awakenedEvoIds ? { awakenedEvoIds: [...build.awakenedEvoIds] } : {}),
      seenEvents: build.seenEvents ? [...build.seenEvents] : next.seenEvents,
      seenEnemies: build.seenEnemies ? [...build.seenEnemies] : next.seenEnemies,
      ...(build.lastChallengeKinds ? { lastChallengeKinds: [...build.lastChallengeKinds] } : {}),
      stats: { ...next.stats, ...(build.stats as Partial<SpireRunStats> | undefined) },
    };
  }

  if (snapshot.act > 1) {
    const maxHearts = build ? next.maxHearts : next.maxHearts + (snapshot.act - 1);
    next = {
      ...next, act: snapshot.act, endless: true, maxHearts,
      hearts: build ? Math.min(maxHearts, next.hearts) : maxHearts,
      map: generateActMap(snapshot.act, snapshot.seed, snapshot.ascension, next.seenEvents, next.seenEnemies),
    };
  }

  if (snapshot.currentNodeId) {
    const targetNode = next.map.nodes.find(n => n.id === snapshot.currentNodeId);
    if (targetNode) {
      if (reachableNodeIds(next.map, next.currentNodeId).includes(targetNode.id)) {
        next = selectSpireNode(next, targetNode.id);
      } else {
        const directBase: SpireRun = {
          ...next, currentNodeId: null,
          map: { ...next.map, nodes: next.map.nodes.map(n => (n.id === targetNode.id ? { ...n, row: 0 } : n)) },
        };
        next = {
          ...selectSpireNode(directBase, targetNode.id),
          map: { ...next.map, nodes: next.map.nodes.map(n => (n.id === targetNode.id ? { ...n, visited: true } : n)) },
          floor: Math.max(1, snapshot.floor),
        };
      }
      if (lockedChallenges[targetNode.id] && next.activeEncounter) {
        next = { ...next, activeEncounter: { ...next.activeEncounter, challenges: lockedChallenges[targetNode.id] } };
      }
      if (snapshot.phase === 'fight' && next.phase === 'preview') next = startSpireEncounter(next);
    }
  }

  const rawPs = build?.phaseState ?? null;
  const ps = rawPs && typeof rawPs.nodeId === 'string' && snapshot.currentNodeId !== null &&
    rawPs.nodeId === snapshot.currentNodeId && typeof rawPs.act === 'number' && rawPs.act === snapshot.act
    ? rawPs
    : null;

  if (snapshot.phase === 'map') {
    next = { ...next, phase: 'map', activeEncounter: null, prevNodeId: null, reward: null, shop: null, campfire: null, event: null, treasure: null };
  } else if (snapshot.phase === 'reward') {
    const savedReward = ps?.reward as SpireRewardBundle | undefined;
    if (savedReward) {
      const hasValidOffers = Array.isArray(savedReward.swapOffers) && savedReward.swapOffers.length > 0;
      next = {
        ...next,
        phase: 'reward',
        reward: {
          ...savedReward,
          swapOffers: hasValidOffers ? savedReward.swapOffers : [],
          swapClaimed: hasValidOffers ? Boolean(savedReward.swapClaimed) : true,
        },
      };
    } else if (next.activeEncounter) {
      const enc = next.activeEncounter;
      const isFinalCampaignWin = enc.kind === 'boss' && next.act === FINAL_SUMMIT_ACT && !next.endless;
      const interestCoins = computeSummitInterest(next.coins, next.act);
      const coinsEarned = enc.coinReward + interestCoins;
      const fightInfo = snapshot.fight;
      const baseReward = {
        nodeKind: enc.kind, foeName: fightInfo?.foeName ?? enc.name, coinsEarned,
        ...(interestCoins > 0 ? { interestCoins } : {}),
        parryBonusCoins: 0, dpm: 0, biggestHit: 0, parries: fightInfo?.totalParries ?? 0,
        perfectParries: 0, weaponRerolled: false, weaponRerolls: 0, isActBoss: enc.kind === 'boss',
      };
      if (isFinalCampaignWin) {
        next = {
          ...next, coins: next.coins + coinsEarned, phase: 'reward',
          reward: {
            ...baseReward, weaponOptions: [], weaponClaimed: true, evolutionOptions: [], evolutionClaimed: true,
            swapOffers: [], swapClaimed: true, swapRerolls: 0, freeSwapReroll: false, challengeResults: [],
          },
        };
      } else {
        const rewardSeed = (snapshot.seed ^ (next.act * 0x9e3779b1) ^ hashRewardKey(`${snapshot.currentNodeId ?? enc.id}:${localPlayer.playerId}`)) >>> 0;
        const rng = createRng(rewardSeed);
        const minWeaponLv = enc.kind === 'boss' ? Math.min(4, next.act + 1) : enc.kind === 'elite' ? Math.min(3, next.act + 1) : 1;
        const weaponOptions = rollSynergyWeapons(next, rng, 3, minWeaponLv);
        const evolutionOptions = enc.kind === 'elite' ? rollEvolutionOptions(next, rng, 3) : [];
        next = {
          ...next, coins: next.coins + coinsEarned, phase: 'reward',
          reward: {
            ...baseReward, weaponOptions, weaponClaimed: weaponOptions.length === 0,
            weaponMinLevel: minWeaponLv, evolutionOptions, evolutionClaimed: evolutionOptions.length === 0,
            swapOffers: [], swapClaimed: true, swapRerolls: 0, freeSwapReroll: false,
          },
        };
      }
    }
  } else if (snapshot.phase === 'shop' && ps?.shop) next = { ...next, phase: 'shop', shop: ps.shop as SpireShopState };
  else if (snapshot.phase === 'campfire' && ps?.campfire) next = { ...next, phase: 'campfire', campfire: ps.campfire as SpireCampfireState };
  else if (snapshot.phase === 'event' && ps?.event) next = { ...next, phase: 'event', event: ps.event as SpireEventState };
  else if (snapshot.phase === 'treasure' && ps?.treasure) next = { ...next, phase: 'treasure', treasure: ps.treasure as SpireTreasureState };
  else if (snapshot.phase === 'victory' || snapshot.phase === 'defeat') next = { ...next, phase: snapshot.phase };

  const isMidClimb = snapshot.currentNodeId !== null || snapshot.act > 1 || snapshot.floor > 1 || snapshot.phase !== 'map';
  const inLiveOrDefeat = snapshot.phase === 'fight' || snapshot.phase === 'defeat';
  const hasPlaceholderHp = localPlayer.hearts === COOP_DEFAULT_MAX_HEARTS && localPlayer.maxHearts === COOP_DEFAULT_MAX_HEARTS;
  const resolvedMaxHearts = build ? Math.max(1, build.maxHearts) : next.maxHearts;
  const rawHearts = build
    ? inLiveOrDefeat
      ? (localPlayer.caged ? 0 : hasPlaceholderHp && build.maxHearts !== COOP_DEFAULT_MAX_HEARTS ? build.hearts : localPlayer.hearts)
      : (build.hearts === 0 && localPlayer.hearts > 0 ? localPlayer.hearts : build.hearts)
    : localPlayer.hearts === 0
      ? 0
      : (isMidClimb && !hasPlaceholderHp && localPlayer.hearts < localPlayer.maxHearts ? localPlayer.hearts : next.hearts);

  return {
    ...next,
    hearts: Math.max(0, Math.min(resolvedMaxHearts, rawHearts)),
    maxHearts: resolvedMaxHearts,
    floor: Math.max(next.floor, snapshot.floor ?? 0, build?.floor ?? 0),
    coopPartySize: partySize,
    coopRoomCode: snapshot.code,
  };
};

function resolveLocalPhaseExit(cur: SpireRun, targetPhase: CoopPhase): { next: SpireRun; fromReward?: boolean; startedFight?: boolean } | null {
  if (cur.phase === 'reward' && (targetPhase === 'map' || targetPhase === 'victory')) {
    const fin = finishSpireRewards(cur);
    return { next: targetPhase === 'victory' ? { ...fin, phase: 'victory' } : fin, fromReward: true };
  }
  if (cur.phase === 'victory' && targetPhase === 'map') {
    return { next: enterEndlessSpire(cur) };
  }
  if (targetPhase === 'map') {
    if (cur.phase === 'preview') return { next: cancelSpirePreview(cur) };
    if (cur.phase === 'shop') return { next: leaveShop(cur) };
    if (cur.phase === 'campfire') return { next: leaveCampfire(cur) };
    if (cur.phase === 'event') {
      const next = leaveEvent(cur);
      return { next: next.phase === 'preview' ? { ...next, activeEncounter: null, phase: 'map' } : next };
    }
    if (cur.phase === 'treasure') return { next: leaveTreasure(cur) };
  }
  if (targetPhase === 'fight' && cur.phase === 'preview') return { next: startSpireEncounter(cur), startedFight: true };
  return null;
}

interface ClimbFightEntry { fightId: string; floorLabel: string; byPlayer: Record<string, number>; setsByPlayer: Record<string, number> }

const buildClimbComparison = (entries: readonly ClimbFightEntry[], players: readonly CoopPlayerInfo[], localPid: string): CoopDamageComparison | null => {
  if (entries.length === 0) return null;
  const displayNames = disambiguateCoopPlayerNames(players);
  const sorted = [...players].sort((a, b) => (a.playerId === localPid ? -1 : b.playerId === localPid ? 1 : 0));
  const runningDmg: Record<string, number> = {};
  const runningSets: Record<string, number> = {};
  const points: { tMs: number; label: string; byPlayer: Record<string, number> }[] = [{ tMs: 0, label: 'Start', byPlayer: {} }];
  entries.forEach((entry, idx) => {
    for (const [pid, dmg] of Object.entries(entry.byPlayer)) runningDmg[pid] = (runningDmg[pid] ?? 0) + dmg;
    for (const [pid, sets] of Object.entries(entry.setsByPlayer)) runningSets[pid] = (runningSets[pid] ?? 0) + sets;
    points.push({ tMs: idx + 1, label: entry.floorLabel, byPlayer: { ...runningDmg } });
  });
  const series: CoopPlayerDamageSeries[] = sorted.map((p, idx) => ({
    playerId: p.playerId, name: displayNames.get(p.playerId) ?? p.name, fighter: migrateCharacterName(p.fighter),
    isLocal: p.playerId === localPid, totalDamage: runningDmg[p.playerId] ?? 0, sets: runningSets[p.playerId] ?? 0,
    color: COOP_PLAYER_PALETTE[idx % COOP_PLAYER_PALETTE.length],
  }));
  return { mode: 'climb', durationMs: entries.length, players: series, points };
};

export interface UseCoopSummitOptions {
  initialCoopCode?: string;
  initialCoopServer?: string;
  selectedFighter: CharacterName;
  playerName?: string;
  ascension: number;
  seed: number;
  run: SpireRun | null;
  inSetup: boolean;
  onSetCoopRun: (next: SpireRun | null, opts?: { enterRun?: boolean; exitToSetup?: boolean; fromReward?: boolean }) => void;
  clientFactory?: (opts: CoopClientOptions) => CoopClientLike;
}

export interface UseCoopSummitResult {
  isCoopClimbActive: boolean;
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
  notice: string | null;
  allyPhaseReady: boolean;
  createRoom: () => Promise<void>;
  joinRoom: (code: string) => void;
  leaveRoom: () => void;
  kickPlayer: (playerId: string) => void;
  clearError: () => void;
  updateFighter: (fighter: CharacterName) => void;
  updateAscension: (ascension: number) => void;
  toggleLobbyReady: () => void;
  startDuoClimb: () => void;
  enterEndless: () => void;
  voteMapNode: (nodeId: string) => void;
  cancelPreview: () => void;
  markPhaseReady: (nextPhase?: CoopPhase, opts?: { act?: number; floor?: number }) => void;
  continueWithoutOffline: () => void;
  reconnectRoom: () => void;
  syncHearts: (hearts: number, maxHearts: number) => void;
  startActiveEncounterFight: (runForFight: SpireRun) => void;
  submitFightBreakdown: (fightRun: RunState, spireRun: SpireRun) => void;
  lastFightComparison: CoopDamageComparison | null;
  climbComparison: CoopDamageComparison | null;
  lastFightBreakdowns: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  climbHighlights?: SpireClimbHighlights;
  mapVotes: SpireCoopMapVotes | undefined;
  shopConfig: SpireCoopShopConfig | undefined;
  campfireConfig: SpireCoopCampfireConfig | undefined;
  rewardReadyBarrier: SpireCoopReadyBarrier | undefined;
  phaseReadyBarrier: SpireCoopReadyBarrier | undefined;
  combatSession: CoopCombatSession | undefined;
}

export const useCoopSummit = ({
  initialCoopServer, selectedFighter, playerName, ascension, seed, run, inSetup, onSetCoopRun,
  clientFactory = loadDefaultCoopClient,
}: UseCoopSummitOptions): UseCoopSummitResult => {
  const core = useCoopRoomSessionCore();
  const socialProfile = useSocialProfile();
  const {
    clientRef, snapshot, snapshotRef, setSnapshot, clientStatus, setClientStatus,
    creating, setCreating, errorMessage, setErrorMessage, roomCode, setRoomCode,
    notice, showNotice, giftCharge, setGiftCharge, inboundEvents, setInboundEvents,
    lastFightComparison, setLastFightComparison, lastFightBreakdowns, setLastFightBreakdowns,
    sharedTimerSync, setSharedTimerSync, bumpTimerSync, disposeClient, resetCoreState,
    resolveActorName, handleSharedServerMessage,
  } = core;

  const runRef = useRef<SpireRun | null>(run); runRef.current = run;
  const inSetupRef = useRef<boolean>(inSetup); inSetupRef.current = inSetup;
  const onSetCoopRunRef = useRef(onSetCoopRun); onSetCoopRunRef.current = onSetCoopRun;
  const fighterRef = useRef<CharacterName>(selectedFighter); fighterRef.current = selectedFighter;
  const resolvedPlayerName = playerName?.trim() || (socialProfile?.hasCustomName ? socialProfile.displayName?.trim() : '') || selectedFighter;
  const playerNameRef = useRef<string>(resolvedPlayerName); playerNameRef.current = resolvedPlayerName;

  useEffect(() => {
    sessionStore.sweepExpired();
  }, []);

  const applyCoopRun = useCallback((next: SpireRun | null, opts?: { enterRun?: boolean; exitToSetup?: boolean; fromReward?: boolean }) => {
    runRef.current = next;
    if (opts?.enterRun) inSetupRef.current = false;
    if (opts?.exitToSetup) inSetupRef.current = true;
    onSetCoopRunRef.current(next, opts);
  }, []);

  const [giftedShopHealKey, setGiftedShopHealKey] = useState<string | null>(null);
  const giftedShopHealKeyRef = useRef<string | null>(null);
  const [climbComparison, setClimbComparison] = useState<CoopDamageComparison | null>(null);
  const [climbHighlights, setClimbHighlights] = useState<SpireClimbHighlights | undefined>(undefined);
  const climbHighlightsRef = useRef<SpireClimbHighlights | undefined>(undefined);
  const lastStartedFightNodeRef = useRef<string | null>(null);
  const lastSyncedHeartsRef = useRef<{ hearts: number; maxHearts: number } | null>(null);
  const lastSyncedBuildHashRef = useRef<string | null>(null);
  const pendingPhaseReadyRef = useRef<{ barrierPhase: CoopPhase; nextPhase?: CoopPhase; act?: number; floor?: number } | null>(null);
  const prevPhaseRef = useRef<CoopPhase | null>(null);
  const climbLedgerRef = useRef<ClimbFightEntry[]>([]);

  const resetClimbTelemetry = useCallback(() => {
    lastStartedFightNodeRef.current = null;
    lastSyncedHeartsRef.current = null;
    lastSyncedBuildHashRef.current = null;
    climbLedgerRef.current = [];
    climbHighlightsRef.current = undefined;
    setClimbHighlights(undefined);
    setLastFightComparison(null);
    setClimbComparison(null);
    setLastFightBreakdowns({});
  }, [setLastFightBreakdowns, setLastFightComparison]);

  const recordFinishedFightComparison = useCallback((fight: CoopFightSnapshot, players: readonly CoopPlayerInfo[], localPid: string) => {
    if (!players.length) return;
    setLastFightComparison(buildCoopFightComparison(fight, players, localPid));
    const entry: ClimbFightEntry = {
      fightId: fight.fightId,
      floorLabel: `Fl ${runRef.current?.floor ?? climbLedgerRef.current.length + 1}`,
      byPlayer: { ...fight.damageByPlayer },
      setsByPlayer: { ...fight.setsByPlayer },
    };
    const idx = climbLedgerRef.current.findIndex(e => e.fightId === fight.fightId);
    if (idx >= 0) climbLedgerRef.current[idx] = entry;
    else climbLedgerRef.current.push(entry);
    setClimbComparison(buildClimbComparison(climbLedgerRef.current, players, localPid));
  }, [setLastFightComparison]);

  const sendStartFightForRun = useCallback((targetRun: SpireRun) => {
    const client = clientRef.current;
    const enc = targetRun.activeEncounter;
    const nodeId = targetRun.currentNodeId;
    if (!client || !enc || !nodeId) return;
    const snap = snapshotRef.current;
    const players = snap?.players ?? [];
    const localPid = client.getPlayerId();
    const localP = players.find(p => p.playerId === localPid);
    const isEffectiveLeader = !players.length || localP?.role === 'host' ||
      (!players.some(p => p.role === 'host' && p.connected) && players.find(p => p.connected)?.playerId === localPid);
    const liveFight = snap?.fight;
    const fightAlreadyRunning = Boolean(liveFight?.outcome === 'active' && liveFight.nodeId === nodeId);

    const ps = clampCoopPartySize(Math.max(2, players.length || targetRun.coopPartySize || 2));
    const scaledLevel = spireEncounterToLevel(targetRun, enc, { coopPartySize: ps });
    const loadout = spireEncounterLoadout(targetRun, enc, { coopPartySize: ps });
    const baseTimerSec = scaledLevel.rules.timer ?? enc.timer;
    const localHourglass = Math.max(0, targetRun.upgrades?.hourglass ?? 0);
    const maxPartyHourglass = Math.max(localHourglass, ...players.map(p => Math.max(0, p.build?.upgrades?.hourglass ?? 0)));
    const desiredTimerSec = Math.max(loadout.timer ?? baseTimerSec + localHourglass * 8, baseTimerSec + maxPartyHourglass * 8);

    // Only the effective leader initiates a brand-new fight; non-leaders only top up Hourglass on an already-running fight.
    if (!isEffectiveLeader && (!fightAlreadyRunning || desiredTimerSec <= (liveFight?.timerSec ?? 0))) return;

    const fightKey = `${targetRun.act}-${targetRun.floor}-${nodeId}`;
    if (lastStartedFightNodeRef.current === fightKey) return;
    lastStartedFightNodeRef.current = fightKey;
    client.startFight({
      fightId: `${targetRun.coopRoomCode ?? 'coop'}-${fightKey}`, nodeId, foeName: enc.name,
      bossMaxHp: scaledLevel.foes[0]?.hp ?? 100, totalWaves: scaledLevel.foes.length,
      timerSec: desiredTimerSec,
      parryCooldownMs: enc.parry.cooldownMs, parryWindupMs: enc.parry.windupMs,
    });
  }, [clientRef, snapshotRef]);

  const handleServerMessage = useCallback((msg: CoopServerMessage) => {
    if (handleSharedServerMessage(msg)) return;
    const client = clientRef.current;
    const localPid = client?.getPlayerId() ?? '';

    switch (msg.type) {
      case 'PLAYER_PRESENCE': setSnapshot(prev => (prev ? { ...prev, players: msg.players } : prev)); break;
      case 'VOTE_UPDATED': setSnapshot(prev => (prev ? { ...prev, mapVotes: { ...msg.mapVotes } } : prev)); break;
      case 'PHASE_READY_UPDATED': setSnapshot(prev => (prev ? { ...prev, phaseReady: { ...msg.phaseReady } } : prev)); break;
      case 'NODE_SELECTED': {
        pendingPhaseReadyRef.current = null;
        setSharedTimerSync(null);
        setLastFightBreakdowns({});
        setSnapshot(prev => prev ? {
          ...prev, phase: msg.nextPhase, currentNodeId: msg.nodeId, mapVotes: {}, phaseReady: {}, fight: null,
          players: prev.players.map(p => ({ ...p, votedNodeId: null, phaseReady: false })),
        } : prev);
        const cur = runRef.current;
        if (!cur || cur.phase !== 'map') return;
        let next = selectSpireNode(cur, msg.nodeId);
        if (msg.nextPhase === 'fight' && next.phase === 'preview') next = startSpireEncounter(next);
        setGiftCharge(0); setInboundEvents([]);
        applyCoopRun(next);
        if (next.phase === 'fight') sendStartFightForRun(next);
        break;
      }
      case 'PHASE_ADVANCED': {
        pendingPhaseReadyRef.current = null;
        setSnapshot(prev => prev ? {
          ...prev, phase: msg.toPhase, act: msg.act, floor: msg.floor,
          currentNodeId: msg.act > prev.act ? null : prev.currentNodeId,
          phaseReady: {}, mapVotes: {},
          fight: msg.toPhase === 'victory' || msg.toPhase === 'defeat' ? prev.fight : null,
          players: prev.players.map(p => ({ ...p, phaseReady: false })),
        } : prev);
        if (msg.fromPhase === 'lobby' && msg.toPhase === 'map') resetClimbTelemetry();
        const cur = runRef.current;
        if (!cur || cur.phase !== msg.fromPhase) return;
        const transition = resolveLocalPhaseExit(cur, msg.toPhase);
        if (transition) {
          if (transition.startedFight) { setGiftCharge(0); setInboundEvents([]); }
          applyCoopRun(transition.next, transition.fromReward ? { fromReward: true } : undefined);
          if (transition.startedFight) sendStartFightForRun(transition.next);
        }
        break;
      }
      case 'FIGHT_STARTED':
        bumpTimerSync(typeof msg.fight.timerRemainingMs === 'number' ? msg.fight.timerRemainingMs : msg.fight.timerSec * 1000);
        setLastFightBreakdowns(msg.fight.breakdownByPlayer ?? {});
        setSnapshot(prev => (prev ? { ...prev, phase: 'fight', fight: msg.fight } : prev));
        break;
      case 'FIGHT_ENDED': {
        const players = snapshotRef.current?.players ?? client?.getSnapshot()?.players ?? [];
        recordFinishedFightComparison(msg.fight, players, localPid);
        if (msg.fight.breakdownByPlayer) setLastFightBreakdowns(prev => ({ ...prev, ...msg.fight.breakdownByPlayer }));
        setSnapshot(prev => prev ? { ...prev, phase: msg.nextPhase, fight: msg.fight, phaseReady: {}, players: prev.players.map(p => ({ ...p, phaseReady: false })) } : prev);
        break;
      }
      case 'GIFT_RECEIVED': {
        if (msg.toPlayerId !== localPid || msg.kind !== 'shop_gift' || !msg.shopGift) return;
        const cur = runRef.current;
        if (!cur) return;
        const sender = resolveActorName(msg.fromPlayerId);
        const sg = msg.shopGift;
        if (sg.giftType === 'heal') {
          const res = applyCoopReceivedHeal(cur, sg.healAmount ?? COOP_SHOP_GIFT_HEAL_AMOUNT);
          applyCoopRun(res.run);
          client?.updateHearts(res.run.hearts, { maxHearts: res.run.maxHearts });
          showNotice(res.gained > 0 ? `${sender} gifted you +${res.gained} ♥!` : `${sender} sent you a healing tonic!`);
        } else if (sg.giftType === 'weapon' && sg.weaponId) {
          const res = applyCoopReceivedWeaponGift(cur, sg.weaponId, sg.weaponLevel ?? 1);
          applyCoopRun(res.run);
          showNotice(
            res.applied === 'coins'
              ? `${sender} gifted ${sg.label ?? sg.weaponId} (+${formatCoins(res.bonusCoins ?? 0)} coins — belt full)!`
              : res.applied === 'starforged'
                ? `${sender} Starforged your ${sg.label ?? sg.weaponId} (★+1)!`
                : `${sender} gifted you ${sg.label ?? sg.weaponId}!`,
          );
        } else if (sg.giftType === 'forge') {
          const res = applyCoopReceivedDuoForgeSpark(cur);
          applyCoopRun(res.run);
          showNotice(res.upgradedWeaponId ? `${sender}'s Duo Forge upgraded your belt (+1 Lv)!` : `${sender}'s Duo Forge granted +${formatCoins(res.bonusCoins ?? 0)} coins!`);
        }
        break;
      }
    }
  }, [
    applyCoopRun, bumpTimerSync, clientRef, handleSharedServerMessage, recordFinishedFightComparison,
    resetClimbTelemetry, resolveActorName, sendStartFightForRun, setGiftCharge, setInboundEvents,
    setLastFightBreakdowns, setSharedTimerSync, setSnapshot, showNotice, snapshotRef,
  ]);

  const handleSnapshot = useCallback((nextSnap: CoopRoomSnapshot) => {
    setSnapshot(nextSnap); setRoomCode(nextSnap.code); setErrorMessage(null);

    const client = clientRef.current;
    const localPid = client?.getPlayerId();
    if (nextSnap.fight && nextSnap.fight.outcome !== 'active' && localPid &&
      (nextSnap.phase !== 'fight' || !nextSnap.currentNodeId || nextSnap.fight.nodeId === nextSnap.currentNodeId)) {
      recordFinishedFightComparison(nextSnap.fight, nextSnap.players, localPid);
    }
    if (nextSnap.fight?.breakdownByPlayer) setLastFightBreakdowns(prev => ({ ...prev, ...nextSnap.fight!.breakdownByPlayer }));
    if (nextSnap.fight?.outcome === 'active') {
      const remMs = typeof nextSnap.fight.timerRemainingMs === 'number'
        ? nextSnap.fight.timerRemainingMs
        : Math.max(0, nextSnap.fight.timerSec * 1000 - Math.max(0, Date.now() - nextSnap.fight.startedAt));
      bumpTimerSync(remMs);
    }

    const local = nextSnap.players.find(p => p.playerId === localPid) ?? null;
    const rawStored = sessionStore.load(nextSnap.code);
    const existingStored = rawStored && (!localPid || rawStored.playerId === localPid) ? rawStored : null;
    const isActiveClimbPhase = nextSnap.phase !== 'lobby' && nextSnap.phase !== 'victory' && nextSnap.phase !== 'defeat';
    if (nextSnap.phase === 'victory' || nextSnap.phase === 'defeat') sessionStore.clearPersistent(nextSnap.code);

    const prevPhase = prevPhaseRef.current;
    prevPhaseRef.current = nextSnap.phase;

    if (nextSnap.phase !== 'lobby' && local) {
      const cur = runRef.current;
      const needsLaunch = !cur || cur.coopRoomCode !== nextSnap.code || inSetupRef.current;
      if (needsLaunch) {
        lastStartedFightNodeRef.current = null;
        lastSyncedHeartsRef.current = null;
        const storedRun = existingStored?.run ?? null;
        const storedMatches = Boolean(storedRun && storedRun.coopRoomCode === nextSnap.code && storedRun.seed === nextSnap.seed && migrateCharacterName(storedRun.fighter) === migrateCharacterName(local.fighter));
        const storedStale = storedRun ? isStoredRunStale(storedRun, nextSnap, local) : true;
        const exactMatch = Boolean(storedRun && storedMatches && !storedStale && storedRun.phase === nextSnap.phase && storedRun.currentNodeId === nextSnap.currentNodeId && storedRun.act === nextSnap.act);
        let hydrated: SpireRun;
        if (exactMatch && storedRun) {
          hydrated = storedRun;
          const lockedMap = extractPlayerLockedChallenges(nextSnap, local.playerId, local.build?.lockedNodeChallenges);
          if (Object.keys(lockedMap).length > 0) hydrated = { ...hydrated, lockedNodeChallenges: { ...(hydrated.lockedNodeChallenges ?? {}), ...lockedMap } };
          if (hydrated.currentNodeId && lockedMap[hydrated.currentNodeId] && hydrated.activeEncounter) {
            hydrated = { ...hydrated, activeEncounter: { ...hydrated.activeEncounter, challenges: lockedMap[hydrated.currentNodeId] } };
          }
          hydrated = { ...hydrated, hearts: Math.max(0, Math.min(hydrated.maxHearts, local.hearts)), coopPartySize: clampCoopPartySize(Math.max(2, nextSnap.players.length)) };
        } else {
          const effectiveLocal: CoopPlayerInfo = !local.build && storedRun && storedMatches && !storedStale
            ? { ...local, build: { ...serializeSpireBuildForCoop(storedRun), phaseState: null } }
            : local;
          hydrated = reconstructCoopRunFromSnapshot(nextSnap, effectiveLocal);
        }
        applyCoopRun(hydrated, { enterRun: true });
        if (nextSnap.phase === 'fight' && !nextSnap.fight && hydrated.phase === 'fight') sendStartFightForRun(hydrated);
      } else if (prevPhase === 'lobby' && nextSnap.phase === 'map') {
        resetClimbTelemetry();
        applyCoopRun(reconstructCoopRunFromSnapshot(nextSnap, local), { enterRun: true });
      } else if (cur) {
        const canEnterFight = nextSnap.phase === 'fight' && cur.phase === 'preview' &&
          (!nextSnap.currentNodeId || cur.currentNodeId === nextSnap.currentNodeId) &&
          (!nextSnap.fight || nextSnap.fight.nodeId === cur.currentNodeId);
        const transition = (nextSnap.phase !== 'fight' || canEnterFight) && cur.phase !== 'preview'
          ? resolveLocalPhaseExit(cur, nextSnap.phase)
          : canEnterFight ? resolveLocalPhaseExit(cur, 'fight') : null;
        if (transition) {
          pendingPhaseReadyRef.current = null;
          if (transition.startedFight) { setGiftCharge(0); setInboundEvents([]); }
          applyCoopRun(transition.next, transition.fromReward ? { fromReward: true } : undefined);
          if (transition.startedFight && !nextSnap.fight) sendStartFightForRun(transition.next);
        } else {
          const staleFight = Boolean(nextSnap.phase === 'fight' && nextSnap.fight && nextSnap.currentNodeId && nextSnap.fight.nodeId !== nextSnap.currentNodeId);
          const diverged = cur.phase !== nextSnap.phase || cur.act !== nextSnap.act || Boolean(cur.currentNodeId && nextSnap.currentNodeId && cur.currentNodeId !== nextSnap.currentNodeId);
          if (!staleFight && diverged) {
            const sameNode = !nextSnap.currentNodeId || !cur.currentNodeId || cur.currentNodeId === nextSnap.currentNodeId;
            const finishedMatch = Boolean(nextSnap.fight && (!nextSnap.currentNodeId || nextSnap.fight.nodeId === nextSnap.currentNodeId) && nextSnap.fight.outcome !== 'active');
            const waitingEnd = cur.phase === 'fight' && (nextSnap.phase === 'reward' || nextSnap.phase === 'defeat') && sameNode && finishedMatch;
            const waitingKo = cur.phase === 'reward' && nextSnap.phase === 'fight' && nextSnap.fight?.outcome === 'active' && sameNode;
            if (!waitingEnd && !waitingKo) {
              if (pendingPhaseReadyRef.current && pendingPhaseReadyRef.current.barrierPhase !== nextSnap.phase) pendingPhaseReadyRef.current = null;
              const effectiveLocal: CoopPlayerInfo = local.build ? local : { ...local, build: { ...serializeSpireBuildForCoop(cur), phaseState: null } };
              const reconciled = reconstructCoopRunFromSnapshot(nextSnap, effectiveLocal);
              applyCoopRun(reconciled);
              if (nextSnap.phase === 'fight' && !nextSnap.fight && reconciled.phase === 'fight') sendStartFightForRun(reconciled);
            }
          }
        }
      }

      const queued = pendingPhaseReadyRef.current;
      if (queued && client) {
        if (nextSnap.phase === queued.barrierPhase) {
          if (!nextSnap.phaseReady[local.playerId]) {
            const sent = client.setPhaseReady(true, {
              ...(queued.nextPhase ? { nextPhase: queued.nextPhase } : {}),
              ...(queued.act !== undefined ? { act: queued.act } : {}),
              ...(queued.floor !== undefined ? { floor: queued.floor } : {}),
            });
            if (sent) pendingPhaseReadyRef.current = null;
          } else pendingPhaseReadyRef.current = null;
        } else if (nextSnap.phase !== 'fight') pendingPhaseReadyRef.current = null;
      }
    }

    if (local) {
      sessionStore.save({
        roomCode: nextSnap.code, playerId: local.playerId, sessionToken: client?.getSessionToken() ?? null,
        fighter: local.fighter, run: nextSnap.phase === 'lobby' ? null : runRef.current,
        ...(isActiveClimbPhase ? { savedAt: Date.now() } : {}),
      }, { persistent: isActiveClimbPhase });
    }
  }, [
    applyCoopRun, bumpTimerSync, clientRef, recordFinishedFightComparison, resetClimbTelemetry,
    sendStartFightForRun, setErrorMessage, setGiftCharge, setInboundEvents, setLastFightBreakdowns,
    setRoomCode, setSnapshot,
  ]);

  const handleKickedByHost = useCallback((rawMessage?: string) => {
    const friendly = toFriendlyError(rawMessage, 'You were removed from the party by the host.');
    const code = snapshotRef.current?.code ?? clientRef.current?.getRoomCode() ?? null;
    sessionStore.clear(code);
    disposeClient();
    pendingPhaseReadyRef.current = null;
    resetCoreState();
    resetClimbTelemetry();
    giftedShopHealKeyRef.current = null;
    setGiftedShopHealKey(null);
    prevPhaseRef.current = null;
    if (isCoopPartySize(runRef.current?.coopPartySize)) applyCoopRun(null, { exitToSetup: true });
    setErrorMessage(friendly);
  }, [applyCoopRun, clientRef, disposeClient, resetClimbTelemetry, resetCoreState, setErrorMessage, snapshotRef]);

  const ensureClient = useCallback((savedPlayerId?: string): CoopClientLike => {
    if (clientRef.current) {
      if (!savedPlayerId || clientRef.current.getPlayerId() === savedPlayerId) return clientRef.current;
      disposeClient();
    }
    const client = clientFactory({ serverUrl: initialCoopServer, playerId: savedPlayerId, name: playerNameRef.current, fighter: fighterRef.current });
    client.onSnapshot(handleSnapshot);
    client.onMessage(handleServerMessage);
    client.onStatusChange(status => {
      setClientStatus(status);
      if (status === 'connected') {
        setCreating(false);
        lastSyncedBuildHashRef.current = null;
      }
    });
    client.onError(err => {
      setCreating(false);
      if (err?.code === 'KICKED_BY_HOST') {
        handleKickedByHost(err.message);
        return;
      }
      if (err?.code === 'ROOM_NOT_FOUND' && !snapshotRef.current) {
        disposeClient();
        setClientStatus('idle');
        setRoomCode(null);
        setErrorMessage(toFriendlyError(err?.message, 'That co-op room was not found. Double-check the code or create a new room.'));
        return;
      }
      setErrorMessage(toFriendlyError(err?.message, 'Couldn’t reach the co-op room. Please try again.'));
    });
    clientRef.current = client;
    return client;
  }, [clientFactory, clientRef, disposeClient, handleKickedByHost, handleServerMessage, handleSnapshot, initialCoopServer, setClientStatus, setCreating, setErrorMessage, setRoomCode, snapshotRef]);

  useEffect(() => {
    if (!run?.coopRoomCode) return;
    const client = clientRef.current;
    if (!client) return;
    const isActiveClimb = run.phase !== 'victory' && run.phase !== 'defeat';
    sessionStore.save({
      roomCode: run.coopRoomCode, playerId: client.getPlayerId(), sessionToken: client.getSessionToken(),
      fighter: run.fighter, run, ...(isActiveClimb ? { savedAt: Date.now() } : {}),
    }, { persistent: isActiveClimb });
    if (!isActiveClimb) sessionStore.clearPersistent(run.coopRoomCode);
    const build = serializeSpireBuildForCoop(run, { climbHighlights: run.climbHighlights ?? climbHighlightsRef.current });
    const lockedNodeId = run.currentNodeId && run.activeEncounter?.challenges?.length ? run.currentNodeId : undefined;
    const lockedChallenges = lockedNodeId ? run.activeEncounter?.challenges : undefined;
    const hash = JSON.stringify({ build, lockedNodeId });
    if (hash !== lastSyncedBuildHashRef.current) {
      const synced = client.syncPlayerState?.(build, lockedNodeId ? { lockedNodeId, lockedChallenges } : undefined);
      if (synced !== false) lastSyncedBuildHashRef.current = hash;
    }
  }, [clientRef, clientStatus, run]);

  const createRoom = useCallback(async () => {
    setErrorMessage(null); setCreating(true);
    try {
      const res = await ensureClient().createAndJoin({ name: playerNameRef.current, fighter: fighterRef.current });
      setRoomCode(res.code); setCreating(false);
    } catch (err) {
      setCreating(false); setErrorMessage(toFriendlyError(err, 'Couldn’t create a Co-Op room right now. Please try again.'));
    }
  }, [ensureClient, setCreating, setErrorMessage, setRoomCode]);

  const joinRoom = useCallback((rawCode: string) => {
    const normalized = normalizeCoopRoomCode(rawCode);
    if (!normalized) { setErrorMessage('Enter a valid 4-character room code (no 0, 1, I, or O).'); return; }
    setErrorMessage(null);
    const saved = sessionStore.load(normalized);
    const client = ensureClient(saved?.playerId);
    const useFighter = saved?.fighter ?? fighterRef.current;
    const joinName = playerName?.trim() || (socialProfile?.hasCustomName ? socialProfile.displayName?.trim() : '') || useFighter;
    client.connect(normalized, {
      playerId: saved?.playerId,
      sessionToken: saved?.sessionToken ?? undefined,
      fighter: useFighter,
      name: joinName,
      joinOnly: true,
    });
  }, [ensureClient, playerName, setErrorMessage, socialProfile?.displayName, socialProfile?.hasCustomName]);

  const leaveRoom = useCallback(() => {
    const code = roomCode ?? snapshot?.code;
    const curRun = runRef.current;
    const activePhase = snapshot?.phase ?? curRun?.phase ?? 'lobby';
    const isMidClimbExit = Boolean(code) && activePhase !== 'lobby' && activePhase !== 'victory' && activePhase !== 'defeat';
    if (isMidClimbExit && code) {
      const client = clientRef.current;
      const localSnap = snapshot?.players.find(p => p.playerId === client?.getPlayerId());
      const stored = sessionStore.load(code);
      const pid = client?.getPlayerId() ?? stored?.playerId;
      if (pid) {
        sessionStore.save({
          roomCode: code, playerId: pid, sessionToken: client?.getSessionToken() ?? stored?.sessionToken ?? null,
          fighter: curRun?.fighter ?? localSnap?.fighter ?? stored?.fighter ?? fighterRef.current,
          run: curRun ?? stored?.run ?? null, exitedAt: Date.now(),
        }, { persistent: true });
      }
    } else {
      sessionStore.clear(code);
      clientRef.current?.leaveLobby?.();
    }

    clientRef.current?.disconnect();
    disposeClient();
    pendingPhaseReadyRef.current = null;
    resetCoreState(); resetClimbTelemetry();
    giftedShopHealKeyRef.current = null; setGiftedShopHealKey(null);
    prevPhaseRef.current = null;
    if (isCoopPartySize(runRef.current?.coopPartySize)) applyCoopRun(null, { exitToSetup: true });
  }, [applyCoopRun, clientRef, disposeClient, resetClimbTelemetry, resetCoreState, roomCode, snapshot]);

  const kickPlayer = useCallback((targetPlayerId: string) => {
    if (!targetPlayerId) return;
    clientRef.current?.kickPlayer?.(targetPlayerId);
  }, [clientRef]);

  const clearError = useCallback(() => { setErrorMessage(null); }, [setErrorMessage]);

  const updateFighter = useCallback((fighter: CharacterName) => {
    fighterRef.current = fighter;
    const wardrobe = getLocalWardrobeSafe(fighter);
    const hasCustomProfileName = Boolean(playerName?.trim() || (socialProfile?.hasCustomName && socialProfile.displayName?.trim()));
    const nextName = hasCustomProfileName ? playerNameRef.current : fighter;
    playerNameRef.current = nextName;
    clientRef.current?.updateLobby({ fighter, name: nextName, ...(wardrobe ? { wardrobe } : {}) });
  }, [clientRef, playerName, socialProfile?.displayName, socialProfile?.hasCustomName]);

  const updateAscension = useCallback((nextAsc: number) => { clientRef.current?.updateLobby({ ascension: nextAsc }); }, [clientRef]);
  const toggleLobbyReady = useCallback(() => {
    const c = clientRef.current;
    if (c) c.updateLobby({ ready: !(c.getLocalPlayer()?.ready ?? false) });
  }, [clientRef]);
  const startDuoClimb = useCallback(() => {
    const c = clientRef.current;
    if (!c) return;
    // Auto-ready the Host when tapping Start so they never get silently blocked by forgetting to tap Ready.
    if (!c.getLocalPlayer()?.ready) {
      c.updateLobby({ ready: true });
    }
    c.startClimb({ seed: seed > 0 ? seed : randomSeed(), ascension });
  }, [ascension, clientRef, seed]);
  const enterEndless = useCallback(() => {
    const c = clientRef.current;
    const cur = runRef.current;
    if (!c || !cur || cur.phase !== 'victory') return;
    c.setPhase('map', { act: cur.act + 1, floor: cur.floor, currentNodeId: null });
  }, [clientRef]);
  const voteMapNode = useCallback((nodeId: string) => {
    const c = clientRef.current;
    const node = runRef.current?.phase === 'map' ? runRef.current.map.nodes.find(n => n.id === nodeId) : undefined;
    if (c && node) c.voteNode(nodeId, { nodeKind: node.kind });
  }, [clientRef]);
  const cancelPreview = useCallback(() => {}, []);
  const reconnectRoom = useCallback(() => {
    if (clientRef.current) { setErrorMessage(null); clientRef.current.reconnectNow?.(); return; }
    const code = roomCode ?? snapshotRef.current?.code;
    if (code) joinRoom(code);
  }, [clientRef, joinRoom, roomCode, setErrorMessage, snapshotRef]);

  const markPhaseReady = useCallback((nextPhase?: CoopPhase, opts?: { act?: number; floor?: number }) => {
    const client = clientRef.current;
    const cur = runRef.current;
    const snap = snapshotRef.current;
    if (!client) return;
    if (cur && snap) {
      const transition = cur.phase !== 'preview' || snap.phase === 'fight' ? resolveLocalPhaseExit(cur, snap.phase) : null;
      if (transition) {
        applyCoopRun(transition.next, transition.fromReward ? { fromReward: true } : undefined);
        if (transition.startedFight && !snap.fight) sendStartFightForRun(transition.next);
        return;
      }
      if (cur.phase === 'reward' && snap.phase === 'fight' && snap.fight?.outcome === 'active' && snap.fight.bossHp > 0) {
        client.dealDamage({ amount: snap.fight.bossHp, combo: 0, waveIndex: snap.fight.waveIndex });
      }
    }
    const barrierPhase = (cur?.phase ?? snap?.phase ?? 'reward') as CoopPhase;
    const sent = client.setPhaseReady(true, {
      ...(nextPhase ? { nextPhase } : {}),
      ...(opts?.act !== undefined ? { act: opts.act } : {}),
      ...(opts?.floor !== undefined ? { floor: opts.floor } : {}),
    });
    if (!sent) {
      pendingPhaseReadyRef.current = { barrierPhase, nextPhase, act: opts?.act, floor: opts?.floor };
      client.reconnectNow?.();
    } else pendingPhaseReadyRef.current = null;
  }, [applyCoopRun, clientRef, sendStartFightForRun, snapshotRef]);

  const submitFightBreakdown = useCallback((fightRun: RunState, spireRun: SpireRun) => {
    const client = clientRef.current;
    const localId = client?.getPlayerId();
    const enc = spireRun.activeEncounter;
    const floorRec = extractFloorHighlight(fightRun, {
      floor: spireRun.floor, act: spireRun.act, enemyName: enc?.name ?? fightRun.foeName ?? 'Foe',
      isBoss: enc?.kind === 'boss', isElite: enc?.kind === 'elite', won: fightRun.status === 'won',
    });
    const mergedHighlights = mergeClimbHighlights(spireRun.climbHighlights ?? climbHighlightsRef.current, floorRec);
    climbHighlightsRef.current = mergedHighlights;
    setClimbHighlights(mergedHighlights);

    const breakdown = serializeFightDamageBreakdown(fightRun, {
      weaponLevels: { ...spireRun.weaponLevels },
      equippedEvolutions: spireRun.equippedEvolutions ? { ...spireRun.equippedEvolutions } : undefined,
      unlockedEvolutions: spireRun.unlockedEvolutions ? [...spireRun.unlockedEvolutions] : undefined,
      highlights: toCoopHighlightStats(mergedHighlights, spireRun),
      wardrobe: getLocalWardrobeSafe(spireRun.fighter),
    });
    if (localId) setLastFightBreakdowns(prev => ({ ...prev, [localId]: breakdown }));
    const fightId = snapshotRef.current?.fight?.fightId ??
      (spireRun.currentNodeId ? `${spireRun.coopRoomCode ?? 'coop'}-${spireRun.act}-${spireRun.floor}-${spireRun.currentNodeId}` : null);
    if (client && fightId) client.submitFightBreakdown?.(fightId, breakdown);
  }, [clientRef, setLastFightBreakdowns, snapshotRef]);

  const syncHearts = useCallback((hearts: number, maxHearts: number) => {
    const client = clientRef.current;
    if (!client || !runRef.current?.coopRoomCode) return;
    const last = lastSyncedHeartsRef.current;
    if (last && last.hearts === hearts && last.maxHearts === maxHearts) return;
    lastSyncedHeartsRef.current = { hearts, maxHearts };
    client.updateHearts(hearts, { maxHearts });
  }, [clientRef]);

  const localPid = clientRef.current?.getPlayerId() ?? '';
  const displayNameMap = useMemo(() => disambiguateCoopPlayerNames(snapshot?.players ?? []), [snapshot?.players]);
  const localRaw = useMemo(() => snapshot?.players.find(p => p.playerId === localPid) ?? null, [snapshot, localPid]);
  const alliesRaw = useMemo(() => snapshot?.players.filter(p => p.playerId !== localPid) ?? [], [snapshot, localPid]);
  const allyRaw = alliesRaw[0] ?? null;

  const localPlayer = useMemo(() => toPlayerView(localRaw, displayNameMap), [localRaw, displayNameMap]);
  const allyPlayers = useMemo(() => alliesRaw.map(p => toPlayerView(p, displayNameMap)!).filter(Boolean), [alliesRaw, displayNameMap]);
  const allyPlayer = allyPlayers[0] ?? null;
  const isHost = localRaw?.role === 'host';
  const partySize = useMemo(
    () => (snapshot ? clampCoopPartySize(Math.max(2, snapshot.players.length)) : run?.coopPartySize && run.coopPartySize >= 2 ? run.coopPartySize : 1),
    [snapshot, run?.coopPartySize],
  );
  const isCoopClimbActive = Boolean(isCoopPartySize(run?.coopPartySize) && (roomCode || snapshot?.code));
  const connectionState = mapCoopConnectionStatus(clientStatus, creating);
  const canStartClimb = Boolean(isHost && connectionState === 'connected' && alliesRaw.length >= 1 && alliesRaw.every(a => a.ready && a.connected));

  const phaseReadyByPlayer = useMemo<Readonly<Record<string, boolean>>>(() => snapshot?.phaseReady ?? {}, [snapshot?.phaseReady]);
  const localPhaseReady = Boolean(localPid && phaseReadyByPlayer[localPid]);
  const allAlliesPhaseReady = alliesRaw.length > 0
    ? alliesRaw.every(a => Boolean(phaseReadyByPlayer[a.playerId]))
    : Boolean(snapshot && snapshot.players.length <= 1);
  const totalPlayersCount = Math.max(1, snapshot?.players.length ?? partySize);
  const readyPlayersCount = snapshot
    ? snapshot.players.filter(p => Boolean(phaseReadyByPlayer[p.playerId])).length
    : (localPhaseReady ? 1 : 0) + (allAlliesPhaseReady ? 1 : 0);
  const waitingAllies = alliesRaw.filter(a => !phaseReadyByPlayer[a.playerId]);
  const nameOf = useCallback((p: CoopPlayerInfo) => displayNameMap.get(p.playerId) ?? p.name, [displayNameMap]);
  const waitingNameLabel = waitingAllies.length === 1 ? nameOf(waitingAllies[0])
    : waitingAllies.length > 1 ? `${waitingAllies.length} allies`
      : alliesRaw.length > 1 ? 'all allies' : allyRaw ? nameOf(allyRaw) : 'Partner';

  const isEffectiveLeader = Boolean(
    localPid && snapshot &&
      (isHost || (!snapshot.players.some(p => p.role === 'host' && p.connected) && snapshot.players.find(p => p.connected)?.playerId === localPid)),
  );
  const connectedPlayers = useMemo(() => snapshot?.players.filter(p => p.connected) ?? [], [snapshot?.players]);
  const canContinueWithoutOffline = useMemo(() => {
    if (!isCoopClimbActive || !run || !snapshot || !isEffectiveLeader) return false;
    if (!alliesRaw.some(a => !a.connected) || connectedPlayers.length === 0) return false;
    if (run.phase === 'map') {
      const myVote = snapshot.mapVotes[localPid] ?? null;
      return Boolean(myVote && reachableNodeIds(run.map, run.currentNodeId).includes(myVote) && connectedPlayers.every(p => snapshot.mapVotes[p.playerId] === myVote));
    }
    if (run.phase === 'preview' || run.phase === 'reward' || run.phase === 'shop' || run.phase === 'campfire' || run.phase === 'event' || run.phase === 'treasure') {
      return connectedPlayers.every(p => Boolean(phaseReadyByPlayer[p.playerId]));
    }
    return false;
  }, [isCoopClimbActive, run, snapshot, isEffectiveLeader, alliesRaw, connectedPlayers, localPid, phaseReadyByPlayer]);

  const continueWithoutOffline = useCallback(() => {
    const client = clientRef.current;
    const cur = runRef.current;
    const snap = snapshotRef.current;
    if (!client || !cur || !snap) return;
    if (cur.phase === 'map') {
      const myVote = snap.mapVotes[client.getPlayerId()] ?? null;
      const node = myVote ? cur.map.nodes.find(n => n.id === myVote) : undefined;
      if (myVote && node) client.voteNode(myVote, { nodeKind: node.kind, confirm: true });
    } else if (cur.phase === 'preview') {
      client.setPhaseReady(true, { nextPhase: 'fight', force: true });
    } else if (cur.phase === 'reward') {
      const nextPhase: CoopPhase = cur.reward?.isActBoss && cur.act === 1 && !cur.endless ? 'victory' : 'map';
      const nextAct = cur.reward?.isActBoss && nextPhase === 'map' ? cur.act + 1 : cur.act;
      client.setPhaseReady(true, { nextPhase, act: nextAct, floor: cur.floor, force: true });
    } else if (cur.phase === 'shop' || cur.phase === 'campfire' || cur.phase === 'event' || cur.phase === 'treasure') {
      client.setPhaseReady(true, { nextPhase: 'map', force: true });
    }
  }, [clientRef, snapshotRef]);

  const mapVotes = useMemo<SpireCoopMapVotes | undefined>(() => {
    if (!isCoopClimbActive || !run || !snapshot) return undefined;
    const consensus = evaluateMapVoteConsensus(snapshot.mapVotes, snapshot.players.map(p => p.playerId), reachableNodeIds(run.map, run.currentNodeId));
    const allyVotes = alliesRaw.map(a => ({
      playerId: a.playerId, name: nameOf(a), fighter: migrateCharacterName(a.fighter),
      voteNodeId: snapshot.mapVotes[a.playerId] ?? null, connected: a.connected,
    }));
    const firstWaiting = allyVotes.find(a => !a.voteNodeId);
    return {
      localPlayerId: localPid, localFighter: run.fighter, localVoteNodeId: snapshot.mapVotes[localPid] ?? null,
      allyFighter: allyRaw ? migrateCharacterName(allyRaw.fighter) : null,
      allyName: firstWaiting?.name ?? (alliesRaw.length > 1 ? `${alliesRaw.length} allies` : allyRaw ? nameOf(allyRaw) : 'Partner'),
      allyVoteNodeId: allyRaw ? (snapshot.mapVotes[allyRaw.playerId] ?? null) : null,
      allyConnected: alliesRaw.some(a => a.connected), votesDiffer: consensus.status === 'mismatch',
      allyVotes, votedCount: consensus.votedCount, totalPlayers: consensus.totalPlayers,
    };
  }, [isCoopClimbActive, run, snapshot, localPid, allyRaw, alliesRaw, nameOf]);

  const sharedAllyNodeMeta = useMemo(() => allyRaw ? {
    allyName: waitingNameLabel, allyFighter: migrateCharacterName(allyRaw.fighter),
    allyHearts: allyRaw.hearts, allyMaxHearts: allyRaw.maxHearts, allyConnected: alliesRaw.some(a => a.connected),
    allies: allyPlayers, readyCount: readyPlayersCount, totalPlayers: totalPlayersCount,
    allAlliesReady: allAlliesPhaseReady, localReady: localPhaseReady, allyReady: allAlliesPhaseReady,
  } : null, [allyRaw, waitingNameLabel, alliesRaw, allyPlayers, readyPlayersCount, totalPlayersCount, allAlliesPhaseReady, localPhaseReady]);

  const resolveAllyTarget = useCallback((id?: string) => (id ? alliesRaw.find(a => a.playerId === id) : undefined) ?? allyRaw, [alliesRaw, allyRaw]);

  const shopConfig = useMemo<SpireCoopShopConfig | undefined>(() => {
    if (!isCoopClimbActive || !run || run.phase !== 'shop' || !run.shop || !allyRaw || !sharedAllyNodeMeta) return undefined;
    return {
      ...sharedAllyNodeMeta,
      giftHealCost: run.shop.healCost, giftHealAmount: COOP_SHOP_GIFT_HEAL_AMOUNT,
      giftedHeal: giftedShopHealKey === `${run.id}:${run.floor}`,
      onGiftHealToAlly: (targetId?: string): boolean => {
        const cur = runRef.current;
        if (!cur) return false;
        const curKey = `${cur.id}:${cur.floor}`;
        if (giftedShopHealKeyRef.current === curKey) return false;
        const rec = resolveAllyTarget(targetId);
        const res = applyCoopShopGiftHeal(cur);
        if (!res || !rec) return false;
        const sent = clientRef.current?.sendGift('shop_gift', { targetPlayerId: rec.playerId, shopGift: { giftType: 'heal', healAmount: res.healAmount, label: `Trail Tonic (+${res.healAmount} ♥)` } }) === true;
        if (!sent) {
          showNotice('Reconnect to send gifts to your ally.');
          return false;
        }
        giftedShopHealKeyRef.current = curKey; setGiftedShopHealKey(curKey);
        applyCoopRun(res.run);
        showNotice(`Gifted +${res.healAmount} ♥ to ${nameOf(rec)}!`);
        return true;
      },
      onGiftWeaponToAlly: (offerIndex: number, targetId?: string): boolean => {
        const cur = runRef.current;
        const rec = resolveAllyTarget(targetId);
        const res = cur ? applyCoopShopGiftWeapon(cur, offerIndex) : null;
        if (!res || !rec) return false;
        const weaponName = getArmoryWeapon(res.weaponId)?.name ?? res.weaponId;
        const sent = clientRef.current?.sendGift('shop_gift', { targetPlayerId: rec.playerId, shopGift: { giftType: 'weapon', weaponId: res.weaponId, weaponLevel: res.level, label: weaponName } }) === true;
        if (!sent) {
          showNotice('Reconnect to send gifts to your ally.');
          return false;
        }
        applyCoopRun(res.run);
        showNotice(`Gifted ${weaponName} to ${nameOf(rec)}!`);
        return true;
      },
    };
  }, [isCoopClimbActive, run, allyRaw, sharedAllyNodeMeta, resolveAllyTarget, giftedShopHealKey, applyCoopRun, clientRef, nameOf, showNotice]);

  const campfireConfig = useMemo<SpireCoopCampfireConfig | undefined>(() => {
    if (!isCoopClimbActive || !run || run.phase !== 'campfire' || !run.campfire || !allyRaw || !sharedAllyNodeMeta) return undefined;
    const allyHealAmount = Math.max(2, run.campfire.healAmount);
    return {
      ...sharedAllyNodeMeta, allyHealAmount,
      onHealAlly: (targetId?: string): boolean => {
        const cur = runRef.current;
        const rec = resolveAllyTarget(targetId);
        if (!cur || !rec) return false;
        const recName = nameOf(rec);
        const res = applyCoopCampfireHealAlly(cur, recName, allyHealAmount);
        if (!res) return false;
        const sent = clientRef.current?.sendGift('shop_gift', { targetPlayerId: rec.playerId, shopGift: { giftType: 'heal', healAmount: res.allyHealAmount, label: `Campfire Warmth (+${res.allyHealAmount} ♥)` } }) === true;
        if (!sent) {
          showNotice('Reconnect to send gifts to your ally.');
          return false;
        }
        applyCoopRun(res.run);
        showNotice(`Sent +${res.allyHealAmount} ♥ warmth to ${recName}!`);
        return true;
      },
      onDuoForge: (weaponId: string, targetId?: string): boolean => {
        const cur = runRef.current;
        const rec = resolveAllyTarget(targetId);
        if (!cur || !rec) return false;
        const recName = nameOf(rec);
        const res = applyCoopCampfireDuoForge(cur, weaponId, recName);
        if (!res) return false;
        const sent = clientRef.current?.sendGift('shop_gift', { targetPlayerId: rec.playerId, shopGift: { giftType: 'forge', label: 'Duo Forge Spark' } }) === true;
        if (!sent) {
          showNotice('Reconnect to send gifts to your ally.');
          return false;
        }
        applyCoopRun(res.run);
        showNotice(`Sent a Duo Forge spark to ${recName}!`);
        return true;
      },
    };
  }, [isCoopClimbActive, run, allyRaw, sharedAllyNodeMeta, resolveAllyTarget, applyCoopRun, clientRef, nameOf, showNotice]);

  const phaseReadyBarrier = useMemo<SpireCoopReadyBarrier | undefined>(() => {
    if (!isCoopClimbActive || !run || (run.phase !== 'reward' && run.phase !== 'event' && run.phase !== 'treasure' && run.phase !== 'preview')) return undefined;
    if (snapshot && alliesRaw.length === 0) return undefined;
    return {
      allyName: waitingNameLabel, allyFighter: allyRaw ? migrateCharacterName(allyRaw.fighter) : undefined,
      localReady: localPhaseReady, allyReady: allAlliesPhaseReady, allyConnected: alliesRaw.some(a => a.connected),
      allies: alliesRaw.map(a => ({ playerId: a.playerId, name: nameOf(a), fighter: migrateCharacterName(a.fighter), ready: Boolean(phaseReadyByPlayer[a.playerId]), connected: a.connected })),
      readyCount: readyPlayersCount, totalPlayers: totalPlayersCount, allAlliesReady: allAlliesPhaseReady,
    };
  }, [isCoopClimbActive, run, snapshot, allyRaw, alliesRaw, waitingNameLabel, localPhaseReady, allAlliesPhaseReady, phaseReadyByPlayer, readyPlayersCount, totalPlayersCount, nameOf]);

  const combatSession = useMemo<CoopCombatSession | undefined>(() => {
    if (!isCoopClimbActive || !run || run.phase !== 'fight' || !run.activeEncounter) return undefined;
    const rawFight = snapshot?.fight ?? null;
    const fight = rawFight && run.currentNodeId && rawFight.nodeId === run.currentNodeId ? rawFight : null;
    const activePartySize = clampCoopPartySize(Math.max(2, snapshot?.players.length ?? run.coopPartySize ?? 2));
    const scaledLevel = spireEncounterToLevel(run, run.activeEncounter, { coopPartySize: activePartySize });
    return buildCoopCombatSession({
      clientRef, snapshotRef, fight, fallbackMaxHp: scaledLevel.foes[0]?.hp ?? 100,
      alliesRaw, localRaw, localPid, nameOf, multiAllyLabel: 'your allies',
      giftCharge, setGiftCharge, connectionState, isHost, sharedTimerSync, inboundEvents,
      onCoopFightOutcome: (outcome, fightRun) => {
        const liveSnap = snapshotRef.current;
        const liveFight = liveSnap?.fight;
        if (outcome === 'won' && fightRun.endReason === 'defeated') {
          if (liveFight?.outcome === 'active' && liveFight.bossHp > 0) clientRef.current?.dealDamage({ amount: liveFight.bossHp, combo: fightRun.combo, waveIndex: liveFight.waveIndex });
        } else if (outcome === 'lost' && liveFight?.outcome !== 'victory' && liveSnap?.phase !== 'reward' &&
          (fightRun.endReason === 'survived' || (fightRun.timeLeft !== null && fightRun.timeLeft <= 0))) {
          clientRef.current?.reportFightTimeout();
        }
      },
    });
  }, [isCoopClimbActive, run, snapshot, alliesRaw, localRaw, localPid, nameOf, giftCharge, setGiftCharge, connectionState, isHost, sharedTimerSync, inboundEvents, clientRef, snapshotRef]);

  return {
    isCoopClimbActive, roomCode: roomCode ?? snapshot?.code ?? null, connectionState, errorMessage,
    isHost, localPlayer, allyPlayer, allyPlayers, partySize, phaseReadyByPlayer,
    canStartClimb, canContinueWithoutOffline, snapshot, notice, allyPhaseReady: allAlliesPhaseReady,
    createRoom, joinRoom, leaveRoom, kickPlayer, clearError, updateFighter, updateAscension, toggleLobbyReady,
    startDuoClimb, enterEndless, voteMapNode, cancelPreview, markPhaseReady, continueWithoutOffline,
    reconnectRoom, syncHearts, startActiveEncounterFight: sendStartFightForRun, submitFightBreakdown,
    lastFightComparison, climbComparison, lastFightBreakdowns, climbHighlights,
    mapVotes, shopConfig, campfireConfig,
    rewardReadyBarrier: run?.phase === 'reward' ? phaseReadyBarrier : undefined,
    phaseReadyBarrier, combatSession,
  };
};
