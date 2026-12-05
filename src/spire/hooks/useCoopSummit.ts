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
import { migrateCharacterName } from '@/utils/fighterMigration';
import { normalizeCoopRoomCode } from '@/adventure/dailySeed';
import { CoopClient } from '@/coop/client';
import { randomSeed } from '@/adventure/engine/rng';
import {
  clampCoopPartySize,
  isCoopPartySize,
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
  createSpireRun,
  finishSpireRewards,
  leaveCampfire,
  leaveEvent,
  leaveShop,
  leaveTreasure,
  selectSpireNode,
  startSpireEncounter,
} from '../engine/runState';
import type {
  CoopDamageComparison,
  CoopPlayerDamageSeries,
  SpireCoopCampfireConfig,
  SpireCoopConnectionState,
  SpireCoopMapVotes,
  SpireCoopPlayerView,
  SpireCoopReadyBarrier,
  SpireCoopShopConfig,
  SpireRun,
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
  CoopPlayerInfo,
  CoopRoomSnapshot,
  CoopServerMessage,
} from './coopContracts';

const MAX_INBOUND_EVENTS = 30;
const GIFT_CHARGE_MAX = 3;
const NOTICE_DURATION_MS = 4000;
const SESSION_KEY_PREFIX = 'nshapes_spire_coop_v1_';

interface StoredCoopSession {
  roomCode: string;
  playerId: string;
  sessionToken?: string | null;
  fighter: CharacterName;
  run?: SpireRun | null;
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

const loadStoredSession = (code: string): StoredCoopSession | null => {
  const ss = getSessionStorage();
  if (!ss) return null;
  try {
    const raw = ss.getItem(`${SESSION_KEY_PREFIX}${code}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCoopSession>;
    if (!parsed || typeof parsed.playerId !== 'string' || typeof parsed.fighter !== 'string') {
      return null;
    }
    return {
      roomCode: code,
      playerId: parsed.playerId,
      sessionToken: parsed.sessionToken ?? null,
      fighter: parsed.fighter as CharacterName,
      run: parsed.run ?? null,
    };
  } catch {
    return null;
  }
};

const saveStoredSession = (session: StoredCoopSession): void => {
  const ss = getSessionStorage();
  if (!ss) return;
  try {
    ss.setItem(`${SESSION_KEY_PREFIX}${session.roomCode}`, JSON.stringify(session));
  } catch {
    // quota / unavailable
  }
};

const clearStoredSession = (code?: string | null): void => {
  const ss = getSessionStorage();
  if (!ss || !code) return;
  try {
    ss.removeItem(`${SESSION_KEY_PREFIX}${code}`);
  } catch {
    // ignore
  }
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
  const safeFighter = migrateCharacterName(localPlayer.fighter);
  const partySize = clampCoopPartySize(Math.max(2, snapshot.players.length));
  let next: SpireRun = {
    ...createSpireRun(safeFighter, snapshot.ascension, snapshot.seed),
    coopPartySize: partySize,
    coopRoomCode: snapshot.code,
  };

  if (snapshot.act > 1) {
    const actBonusHearts = snapshot.act - 1;
    const maxHearts = next.maxHearts + actBonusHearts;
    next = {
      ...next,
      act: snapshot.act,
      maxHearts,
      hearts: maxHearts,
      map: generateActMap(snapshot.act, snapshot.seed, snapshot.ascension),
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
          map: next.map,
          floor: Math.max(1, snapshot.floor),
        };
      }
      if (snapshot.phase === 'fight' && next.phase === 'preview') {
        next = startSpireEncounter(next);
      }
    }
  }

  const isMidClimb =
    snapshot.currentNodeId !== null ||
    snapshot.act > 1 ||
    snapshot.floor > 1 ||
    snapshot.phase !== 'map';

  return {
    ...next,
    hearts: isMidClimb
      ? Math.max(0, Math.min(localPlayer.maxHearts || next.maxHearts, localPlayer.hearts || next.hearts))
      : next.hearts,
    maxHearts: isMidClimb ? Math.max(3, localPlayer.maxHearts || next.maxHearts) : next.maxHearts,
    floor: Math.max(next.floor, snapshot.floor),
    coopPartySize: partySize,
    coopRoomCode: snapshot.code,
  };
};

const COOP_PLAYER_COLORS = ['#F5B800', '#16AA98', '#EC4899', '#8B5CF6'] as const;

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
  syncHearts: (hearts: number, maxHearts: number) => void;
  startActiveEncounterFight: (runForFight: SpireRun) => void;

  // Side-by-side damage telemetry over time
  lastFightComparison: CoopDamageComparison | null;
  climbComparison: CoopDamageComparison | null;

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
  const fighterRef = useRef<CharacterName>(selectedFighter);
  fighterRef.current = selectedFighter;

  const [snapshot, setSnapshot] = useState<CoopRoomSnapshot | null>(null);
  const [clientStatus, setClientStatus] = useState<CoopConnectionStatus>('idle');
  const [creating, setCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [giftedShopHealFloor, setGiftedShopHealFloor] = useState<number | null>(null);
  const [giftCharge, setGiftCharge] = useState<number>(0);
  const [inboundEvents, setInboundEvents] = useState<CoopInboundEvent[]>([]);
  const [lastFightComparison, setLastFightComparison] = useState<CoopDamageComparison | null>(null);
  const [climbComparison, setClimbComparison] = useState<CoopDamageComparison | null>(null);

  const eventSeqRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastStartedFightNodeRef = useRef<string | null>(null);
  const lastSyncedHeartsRef = useRef<{ hearts: number; maxHearts: number } | null>(null);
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
    const firstFoe = scaledLevel.foes[0];
    const bossMaxHp = firstFoe?.hp ?? 100;
    client.startFight({
      fightId: `${targetRun.coopRoomCode ?? 'coop'}-${fightKey}`,
      nodeId,
      foeName: enc.name,
      bossMaxHp,
      totalWaves: scaledLevel.foes.length,
      timerSec: scaledLevel.rules.timer ?? enc.timer,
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
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  phase: msg.nextPhase,
                  currentNodeId: msg.nodeId,
                  mapVotes: {},
                  phaseReady: {},
                  fight: null,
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
          onSetCoopRunRef.current(next);
          if (next.phase === 'fight') {
            sendStartFightForRun(next);
          }
          break;
        }

        case 'PHASE_ADVANCED': {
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
                  fight: null,
                }
              : prev
          );
          if (msg.fromPhase === 'lobby' && msg.toPhase === 'map') {
            lastStartedFightNodeRef.current = null;
            lastSyncedHeartsRef.current = null;
            climbLedgerRef.current = [];
            setLastFightComparison(null);
            setClimbComparison(null);
          }
          const cur = runRef.current;
          if (!cur) return;
          if (msg.fromPhase === 'preview' && msg.toPhase === 'map' && cur.phase === 'preview') {
            onSetCoopRunRef.current(cancelSpirePreview(cur));
            return;
          }
          if (msg.fromPhase === 'preview' && msg.toPhase === 'fight' && cur.phase === 'preview') {
            const next = startSpireEncounter(cur);
            setGiftCharge(0);
            setInboundEvents([]);
            onSetCoopRunRef.current(next);
            sendStartFightForRun(next);
            return;
          }
          if (msg.fromPhase === 'reward' && cur.phase === 'reward') {
            const next = finishSpireRewards(cur);
            onSetCoopRunRef.current(next, { fromReward: true });
            return;
          }
          if (msg.fromPhase === 'shop' && cur.phase === 'shop') {
            onSetCoopRunRef.current(leaveShop(cur));
            return;
          }
          if (msg.fromPhase === 'campfire' && cur.phase === 'campfire') {
            onSetCoopRunRef.current(leaveCampfire(cur));
            return;
          }
          if (msg.fromPhase === 'event' && cur.phase === 'event') {
            const next = leaveEvent(cur);
            onSetCoopRunRef.current(next.phase === 'preview' && msg.toPhase === 'map' ? { ...next, activeEncounter: null, phase: 'map' } : next);
            return;
          }
          if (msg.fromPhase === 'treasure' && cur.phase === 'treasure') {
            onSetCoopRunRef.current(leaveTreasure(cur));
            return;
          }
          break;
        }

        case 'FIGHT_STARTED': {
          setSnapshot(prev => (prev ? { ...prev, phase: 'fight', fight: msg.fight } : prev));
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
            pushInboundEvent({
              id: `hit-${msg.seq}-${++eventSeqRef.current}`,
              kind: 'ally_hit',
              amount: msg.amount,
              allyPlayerId: msg.fromPlayerId,
              allyName: actorName(msg.fromPlayerId),
              isRainbow: msg.isRainbow,
              isBig: msg.amount >= 50 || Boolean(msg.isPerfect),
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
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  phase: msg.nextPhase,
                  fight: msg.fight,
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
              onSetCoopRunRef.current(res.run);
              client?.updateHearts(res.run.hearts, { maxHearts: res.run.maxHearts });
              showNotice(
                res.gained > 0
                  ? `${senderName} gifted you +${res.gained} ♥!`
                  : `${senderName} sent you a healing tonic!`
              );
            } else if (sg.giftType === 'weapon' && sg.weaponId) {
              const res = applyCoopReceivedWeaponGift(cur, sg.weaponId, sg.weaponLevel ?? 1);
              onSetCoopRunRef.current(res.run);
              showNotice(
                res.applied === 'coins'
                  ? `${senderName} gifted ${sg.label ?? sg.weaponId} (+${res.bonusCoins}¢ — belt full)!`
                  : `${senderName} gifted you ${sg.label ?? sg.weaponId}!`
              );
            } else if (sg.giftType === 'forge') {
              const res = applyCoopReceivedDuoForgeSpark(cur);
              onSetCoopRunRef.current(res.run);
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
    [pushInboundEvent, recordFinishedFightComparison, sendStartFightForRun, showNotice]
  );

  const handleSnapshot = useCallback((nextSnap: CoopRoomSnapshot) => {
    setSnapshot(nextSnap);
    setRoomCode(nextSnap.code);
    setErrorMessage(null);

    const client = clientRef.current;
    const localPid = client?.getPlayerId();
    if (nextSnap.fight && nextSnap.fight.outcome !== 'active' && localPid) {
      recordFinishedFightComparison(nextSnap.fight, nextSnap.players, localPid);
    }
    const local = nextSnap.players.find(p => p.playerId === localPid) ?? null;
    const existingStored = loadStoredSession(nextSnap.code);

    if (local) {
      saveStoredSession({
        roomCode: nextSnap.code,
        playerId: local.playerId,
        sessionToken: client?.getSessionToken() ?? null,
        fighter: local.fighter,
        run: runRef.current ?? existingStored?.run ?? null,
      });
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
        let hydrated: SpireRun;
        if (stored?.run && stored.run.coopRoomCode === nextSnap.code && stored.run.seed === nextSnap.seed) {
          hydrated = stored.run;
          // Ensure phase aligns with authoritative room snapshot on reconnect
          if (nextSnap.phase === 'fight' && hydrated.phase === 'preview') {
            hydrated = startSpireEncounter(hydrated);
          } else if (
            nextSnap.currentNodeId &&
            hydrated.currentNodeId !== nextSnap.currentNodeId &&
            hydrated.phase === 'map'
          ) {
            hydrated = selectSpireNode(hydrated, nextSnap.currentNodeId);
            if (nextSnap.phase === 'fight' && hydrated.phase === 'preview') {
              hydrated = startSpireEncounter(hydrated);
            }
          }
          hydrated = {
            ...hydrated,
            hearts: Math.max(0, Math.min(hydrated.maxHearts, local.hearts)),
            coopPartySize: clampCoopPartySize(Math.max(2, nextSnap.players.length)),
          };
        } else {
          hydrated = reconstructCoopRunFromSnapshot(nextSnap, local);
        }
        onSetCoopRunRef.current(hydrated, { enterRun: true });
        if (nextSnap.phase === 'fight' && !nextSnap.fight && hydrated.phase === 'fight') {
          sendStartFightForRun(hydrated);
        }
      } else if (prevPhase === 'lobby' && nextSnap.phase === 'map') {
        lastStartedFightNodeRef.current = null;
        lastSyncedHeartsRef.current = null;
        climbLedgerRef.current = [];
        setLastFightComparison(null);
        setClimbComparison(null);
        const fresh = reconstructCoopRunFromSnapshot(nextSnap, local);
        onSetCoopRunRef.current(fresh, { enterRun: true });
      }
    }
  }, [recordFinishedFightComparison, sendStartFightForRun]);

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

  // Persist local co-op SpireRun updates into sessionStorage for seamless mid-fight reload recovery
  useEffect(() => {
    if (!run || !run.coopRoomCode) return;
    const client = clientRef.current;
    if (!client) return;
    saveStoredSession({
      roomCode: run.coopRoomCode,
      playerId: client.getPlayerId(),
      sessionToken: client.getSessionToken(),
      fighter: run.fighter,
      run,
    });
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
    clearStoredSession(code);
    clientRef.current?.leaveLobby?.();
    clientRef.current?.disconnect();
    clientRef.current?.dispose();
    clientRef.current = null;
    setSnapshot(null);
    setRoomCode(null);
    setClientStatus('idle');
    setCreating(false);
    setErrorMessage(null);
    setInboundEvents([]);
    setGiftCharge(0);
    lastStartedFightNodeRef.current = null;
    lastSyncedHeartsRef.current = null;
    prevPhaseRef.current = null;
    climbLedgerRef.current = [];
    setLastFightComparison(null);
    setClimbComparison(null);
    if (isCoopPartySize(runRef.current?.coopPartySize)) {
      onSetCoopRunRef.current(null, { exitToSetup: true });
    }
  }, [roomCode, snapshot?.code]);

  const updateFighter = useCallback((fighter: CharacterName) => {
    fighterRef.current = fighter;
    clientRef.current?.updateLobby({ fighter, name: fighter });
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
    const client = clientRef.current;
    const cur = runRef.current;
    if (!client || !cur || cur.phase !== 'preview') return;
    client.cancelPreview();
  }, []);

  const markPhaseReady = useCallback(
    (nextPhase?: CoopPhase, opts?: { act?: number; floor?: number }) => {
      clientRef.current?.setPhaseReady(true, {
        ...(nextPhase ? { nextPhase } : {}),
        ...(opts?.act !== undefined ? { act: opts.act } : {}),
        ...(opts?.floor !== undefined ? { floor: opts.floor } : {}),
      });
    },
    []
  );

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
        ? Math.max(2, snapshot.players.length)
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
        cur.reward?.isActBoss && cur.act === 3 && !cur.endless ? 'victory' : 'map';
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
    const shopFloor = run.floor;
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
      giftedHeal: giftedShopHealFloor === shopFloor,
      localReady: localPhaseReady,
      allyReady: allAlliesPhaseReady,
      onGiftHealToAlly: (targetPlayerId?: string) => {
        const cur = runRef.current;
        if (!cur) return;
        const recipient = resolveTarget(targetPlayerId);
        const res = applyCoopShopGiftHeal(cur);
        if (!res) return;
        setGiftedShopHealFloor(cur.floor);
        onSetCoopRunRef.current(res.run);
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
        onSetCoopRunRef.current(res.run);
        clientRef.current?.sendGift('shop_gift', {
          targetPlayerId: recipient.playerId,
          shopGift: {
            giftType: 'weapon',
            weaponId: res.weaponId,
            weaponLevel: res.level,
            label: res.weaponId,
          },
        });
        showNotice(`Gifted a weapon to ${nameOf(recipient)}!`);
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
    giftedShopHealFloor,
    localPhaseReady,
    allAlliesPhaseReady,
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
        onSetCoopRunRef.current(res.run);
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
        onSetCoopRunRef.current(res.run);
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
    const sharedTimeLeft =
      fight && fight.startedAt > 0
        ? Math.max(0, Math.ceil(fight.timerSec - (Date.now() - fight.startedAt) / 1000))
        : undefined;

    const alliesList: CoopAllyStatus[] = alliesRaw.map(a => ({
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
    }));
    const featuredAlly =
      alliesList.find(a => a.caged) ??
      [...alliesList].sort(
        (a, b) => a.hearts / Math.max(1, a.maxHearts) - b.hearts / Math.max(1, b.maxHearts)
      )[0] ??
      alliesList[0] ??
      null;

    return {
      state: {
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
        sharedParryPhase: fight?.parryPhase,
        sharedParryMsLeft: fight?.parryMsLeft,
        sharedParryDurationMs: fight?.parryDurationMs,
        sharedTimeLeft,
        sharedSynergy: fight?.synergy,
        sharedOutcome,
        sharedDefeatReason,
        inboundEvents,
      },
      callbacks: {
        onDealDamage: ({ amount, combo, isRainbow, isSet }) => {
          clientRef.current?.dealDamage({ amount, combo, isRainbow });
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
          if (
            outcome === 'lost' &&
            (fightRun.endReason === 'survived' || (fightRun.timeLeft !== null && fightRun.timeLeft <= 0))
          ) {
            clientRef.current?.reportFightTimeout();
          }
        },
      },
    };
  }, [isCoopClimbActive, run, snapshot, alliesRaw, localRaw, giftCharge, inboundEvents, nameOf]);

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
    syncHearts,
    startActiveEncounterFight: sendStartFightForRun,
    lastFightComparison,
    climbComparison,
    mapVotes,
    shopConfig,
    campfireConfig,
    rewardReadyBarrier,
    phaseReadyBarrier,
    combatSession,
  };
};
