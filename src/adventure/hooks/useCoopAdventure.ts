/**
 * Adventure Mode — 2–8P Co-Op Session Controller Hook (`useCoopAdventure`).
 *
 * Connects the cross-platform `CoopClient` (`src/coop/client.ts`) to Adventure Mode:
 *  - Persistent drop-in / drop-out 2–8P party rooms (`mode: 'adventure'`)
 *  - Strict linear `N×` per-wave Boss HP scaling (`2P = 2×`, …, `8P = 8×`)
 *  - Host level selection (`SELECT_ADVENTURE_LEVEL` → `ADVENTURE_LEVEL_SELECTED`)
 *  - Authoritative shared-boss combat sync (`CoopCombatSession` for `AdventureRun`)
 *  - Multi-wave synchronization (`WAVE_ADVANCED`, e.g., 3-Head Hydra)
 *  - Per-player move exhaustion on untimed World 1 levels (`PLAYER_MOVES_EXHAUSTED`)
 *  - Mid-fight drop-in spectating until the active battle ends
 *  - Post-fight party damage comparison & per-player Damage Breakdown sync
 *  - Resumable session persistence (`nshapes_adv_coop_v1_` in `sessionStorage` + MMKV fallback)
 *
 * Strictly obeys NShapes performance & battery guardrails: zero raw `AppState`,
 * `visibilitychange`, `setInterval`, or `useFrameCallback`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterName } from '@/types';
import type {
  CoopAllyStatus,
  CoopCombatGiftKind,
  CoopCombatSession,
  CoopInboundEvent,
  LevelDef,
  RunState,
} from '@/adventure/types';
import { foeDisplay } from '@/adventure/data/foes';
import { resolveParrySpec } from '@/adventure/data/parry';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { computeStars } from '@/adventure/engine/run';
import { levelChallengesOf } from '@/adventure/data/levelChallenges';
import { decodeCoopVfxLabel, encodeCoopVfxLabel } from '@/adventure/fx/coopAllyVolley';
import { normalizeCoopRoomCode } from '@/adventure/dailySeed';
import type {
  CoopCombatTimeSyncCallbacks,
  CoopCombatTimeSyncState,
} from '@/adventure/hooks/useCoopFightSync';
import {
  CoopClient,
  type CoopClientOptions,
  type CoopConnectionStatus,
} from '@/coop/client';
import {
  COOP_MAX_PLAYERS,
  COOP_PLAYER_PALETTE,
  type CoopClientMessage,
  type CoopEmoteKind,
  type CoopFightSnapshot,
  type CoopPlayerDamageBreakdown,
  type CoopPlayerInfo,
  type CoopRoomSnapshot,
  type CoopServerMessage,
  type CoopWardrobeLoadout,
} from '@/coop/protocol';
import { clampCoopPartySize, scaleFoeHpForParty } from '@/spire/engine/bridge';
import type { CoopClientLike } from '@/spire/hooks/coopContracts';
import type {
  CoopDamageComparison,
  CoopPlayerDamageSeries,
  SpireCoopConnectionState,
  SpireCoopPartySize,
} from '@/spire/types';
import type { WardrobeLoadout } from '@/rig/types';
import {
  hasCustomWardrobeStyle,
  serializeLoadoutForCoop,
  WardrobeStorage,
} from '@/rig/wardrobeStore';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { storage } from '@/utils/storage';

const MAX_INBOUND_EVENTS = 60;
const GIFT_CHARGE_MAX = 3;
const NOTICE_DURATION_MS = 4000;
export const ADVENTURE_COOP_SESSION_KEY_PREFIX = 'nshapes_adv_coop_v1_';
const PERSISTENT_SESSION_PREFIX = 'nshapes_adv_coop_v1_persist_';
const RESUMABLE_SESSION_TTL_MS = 6 * 60 * 60 * 1000;

export type AdventureCoopConnectionState = SpireCoopConnectionState;

export interface AdventureCoopPlayerView {
  playerId: string;
  role: 'host' | 'guest';
  name: string;
  fighter: CharacterName;
  ready: boolean;
  phaseReady: boolean;
  connected: boolean;
  hearts: number;
  maxHearts: number;
  caged: boolean;
  spectatingFight: boolean;
  movesExhausted: boolean;
  wardrobe?: CoopWardrobeLoadout;
}

interface StoredAdventureCoopSession {
  roomCode: string;
  playerId: string;
  sessionToken?: string | null;
  fighter: CharacterName;
  savedAt?: number;
}

const getSessionStorage = (): Storage | null => {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // sessionStorage unavailable (e.g., private mode or React Native)
  }
  return null;
};

const parseStoredSession = (
  code: string,
  raw: string | null | undefined,
): StoredAdventureCoopSession | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAdventureCoopSession>;
    if (!parsed || typeof parsed.playerId !== 'string' || typeof parsed.fighter !== 'string') {
      return null;
    }
    return {
      roomCode: code,
      playerId: parsed.playerId,
      sessionToken: parsed.sessionToken ?? null,
      fighter: migrateCharacterName(parsed.fighter),
      ...(typeof parsed.savedAt === 'number' ? { savedAt: parsed.savedAt } : {}),
    };
  } catch {
    return null;
  }
};

const loadStoredSession = (code: string): StoredAdventureCoopSession | null => {
  const ss = getSessionStorage();
  if (ss) {
    try {
      const tabSession = parseStoredSession(
        code,
        ss.getItem(`${ADVENTURE_COOP_SESSION_KEY_PREFIX}${code}`),
      );
      if (tabSession) return tabSession;
    } catch {
      // ignore
    }
  }
  try {
    const persistent = parseStoredSession(
      code,
      storage.getString(`${PERSISTENT_SESSION_PREFIX}${code}`),
    );
    if (!persistent) return null;
    if (
      typeof persistent.savedAt === 'number' &&
      Date.now() - persistent.savedAt > RESUMABLE_SESSION_TTL_MS
    ) {
      storage.remove(`${PERSISTENT_SESSION_PREFIX}${code}`);
      return null;
    }
    return persistent;
  } catch {
    return null;
  }
};

const saveStoredSession = (session: StoredAdventureCoopSession): void => {
  const payload = JSON.stringify({ ...session, savedAt: Date.now() });
  const ss = getSessionStorage();
  if (ss) {
    try {
      ss.setItem(`${ADVENTURE_COOP_SESSION_KEY_PREFIX}${session.roomCode}`, payload);
    } catch {
      // ignore quota
    }
  }
  try {
    storage.set(`${PERSISTENT_SESSION_PREFIX}${session.roomCode}`, payload);
  } catch {
    // ignore quota
  }
};

const clearStoredSession = (code?: string | null): void => {
  if (!code) return;
  const ss = getSessionStorage();
  if (ss) {
    try {
      ss.removeItem(`${ADVENTURE_COOP_SESSION_KEY_PREFIX}${code}`);
    } catch {
      // ignore
    }
  }
  try {
    storage.remove(`${PERSISTENT_SESSION_PREFIX}${code}`);
  } catch {
    // ignore
  }
};

const getLocalWardrobeSafe = (fighter: CharacterName): WardrobeLoadout | undefined => {
  try {
    const loadout = WardrobeStorage.get(fighter);
    return hasCustomWardrobeStyle(loadout) ? loadout : undefined;
  } catch {
    return undefined;
  }
};

const loadDefaultCoopClient = (opts: CoopClientOptions): CoopClientLike => new CoopClient(opts);

const mapConnectionStatus = (
  status: CoopConnectionStatus,
  creating: boolean,
): AdventureCoopConnectionState => {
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

const toEmoteKind = (raw: string): CoopEmoteKind => {
  const lower = raw.toLowerCase();
  if (lower.includes('parry')) return 'parry';
  if (lower.includes('help') || lower.includes('cage') || lower.includes('rescue')) return 'help';
  if (lower.includes('gift')) return 'gift';
  if (lower.includes('ready')) return 'ready';
  if (lower.includes('nice')) return 'nice';
  return 'cheer';
};

export const disambiguateAdventureCoopNames = (
  players: readonly CoopPlayerInfo[],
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

/**
 * Strictly scale every wave's foe HP linearly for Adventure Mode 2–8P Co-Op
 * (`1P = 1×`, `2P = 2×`, …, `8P = 8×`). Never mutates the source `LevelDef`.
 */
export const scaleAdventureLevelForCoop = (
  level: LevelDef,
  partySize: number,
  authoritativeWaveMaxHps?: readonly number[],
): LevelDef => {
  const clamped: SpireCoopPartySize = clampCoopPartySize(partySize);
  const hasAuthWaves = Boolean(authoritativeWaveMaxHps && authoritativeWaveMaxHps.length > 0);
  if (clamped <= 1 && !hasAuthWaves) return level;
  return {
    ...level,
    foes: level.foes.map((foe, idx) => {
      const authHp = authoritativeWaveMaxHps?.[idx];
      const scaledHp =
        typeof authHp === 'number' && Number.isFinite(authHp) && authHp > 0
          ? Math.round(authHp)
          : scaleFoeHpForParty(foe.hp, clamped);
      return { ...foe, hp: scaledHp };
    }),
  };
};

/**
 * Build the authoritative `START_FIGHT` payload for an Adventure Mode level
 * with linear `N×` Boss HP scaling across all waves and move-limit / timer rules.
 */
export const buildAdventureStartFightPayload = (
  level: LevelDef,
  roomCode: string,
  partySize: number,
  opts?: { fightId?: string; timerSec?: number },
): Omit<Extract<CoopClientMessage, { type: 'START_FIGHT' }>, 'type'> => {
  const clamped = clampCoopPartySize(partySize);
  const scaled = scaleAdventureLevelForCoop(level, clamped);
  const waveMaxHps = scaled.foes.map(f => Math.max(1, Math.round(f.hp)));
  const waveFoeNames = scaled.foes.map(f => foeDisplay(f).name);
  const bossMaxHp = waveMaxHps[0] ?? 100;
  const totalWaves = Math.max(1, scaled.foes.length);
  const isMoveLimitedUntimed =
    typeof level.rules.moves === 'number' &&
    level.rules.moves > 0 &&
    typeof level.rules.timer !== 'number';
  const timerSec = isMoveLimitedUntimed
    ? 0
    : Math.max(0, Math.round(opts?.timerSec ?? level.rules.timer ?? 90));
  const parry = resolveParrySpec(level, level.foes[0]);

  return {
    fightId: opts?.fightId ?? `adv-${roomCode}-${level.id}-${Date.now()}`,
    nodeId: level.id,
    levelId: level.id,
    foeName: waveFoeNames[0] ?? level.name,
    bossMaxHp,
    totalWaves,
    waveMaxHps,
    waveFoeNames,
    timerSec,
    ...(typeof level.rules.moves === 'number' && level.rules.moves > 0
      ? { moveLimit: Math.round(level.rules.moves) }
      : {}),
    ...(parry
      ? {
          parryCooldownMs: parry.cooldownMs,
          parryWindupMs: parry.windupMs,
          ...(parry.staggerMs ? { parryStaggerMs: parry.staggerMs } : {}),
        }
      : {}),
  };
};

/**
 * Compute earned Optional Challenge stars for an Adventure Mode fight.
 * On legacy synthetic levels without structured `challenges`, untimed Co-Op
 * survival still grants 1★ cleanly when hearts remain.
 */
export const computeAdventureCoopStars = (
  run: RunState,
  level: LevelDef,
  isCoop: boolean,
): number => {
  if (run.status === 'won') {
    return computeStars(run);
  }
  if (levelChallengesOf(level).length > 0 || level.mainObjective?.kind === 'defeat') {
    return 0;
  }
  const survivedMoveLimit =
    isCoop &&
    run.endReason === 'survived' &&
    !run.caged &&
    (run.hearts === null || run.hearts > 0) &&
    level.starRule?.kind !== 'goals' &&
    typeof level.rules.moves === 'number' &&
    typeof level.rules.timer !== 'number';
  if (survivedMoveLimit) {
    return run.relief?.starCap !== undefined ? Math.min(run.relief.starCap, 1) : 1;
  }
  return 0;
};

const formatCoopTimeLabel = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const buildAdventureFightComparison = (
  fight: CoopFightSnapshot,
  players: readonly CoopPlayerInfo[],
  localPid: string,
): CoopDamageComparison => {
  const activeIdSet =
    fight.activeFighterIds && fight.activeFighterIds.length > 0
      ? new Set(fight.activeFighterIds)
      : null;
  const participating = activeIdSet
    ? players.filter(
        p =>
          activeIdSet.has(p.playerId) ||
          (fight.damageByPlayer[p.playerId] ?? 0) > 0 ||
          (fight.setsByPlayer[p.playerId] ?? 0) > 0,
      )
    : [...players];
  const roster = participating.length > 0 ? participating : [...players];
  const displayNames = disambiguateAdventureCoopNames(roster);
  const sorted = [...roster].sort((a, b) =>
    a.playerId === localPid ? -1 : b.playerId === localPid ? 1 : 0,
  );
  const series: CoopPlayerDamageSeries[] = sorted.map((p, idx) => ({
    playerId: p.playerId,
    name: displayNames.get(p.playerId) ?? p.name,
    fighter: migrateCharacterName(p.fighter),
    isLocal: p.playerId === localPid,
    totalDamage: fight.damageByPlayer[p.playerId] ?? 0,
    sets: fight.setsByPlayer[p.playerId] ?? 0,
    color: COOP_PLAYER_PALETTE[idx % COOP_PLAYER_PALETTE.length],
  }));

  const rawPts = fight.damageTimeline?.length
    ? fight.damageTimeline.map(pt => ({ ...pt, byPlayer: { ...pt.byPlayer } }))
    : [{ tMs: 0, byPlayer: {} as Record<string, number> }];
  const endMs = Math.max(
    1000,
    (fight.endedAt ?? Date.now()) - fight.startedAt,
    rawPts[rawPts.length - 1]?.tMs ?? 0,
  );
  const lastPt = rawPts[rawPts.length - 1];
  const hasFinalTotals =
    lastPt && series.every(p => (lastPt.byPlayer[p.playerId] ?? 0) === p.totalDamage);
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

export interface UseCoopAdventureOptions {
  initialCoopCode?: string;
  initialCoopServer?: string;
  selectedFighter: CharacterName;
  playerName?: string;
  wardrobe?: WardrobeLoadout;
  /** Currently active Adventure fight level (used to match authoritative fight snapshots). */
  activeLevel?: LevelDef | null;
  /** Invoked when Host selects an Adventure level (`ADVENTURE_LEVEL_SELECTED` or preview snapshot). */
  onHostSelectedLevel?: (levelId: string, openPreview: boolean) => void;
  /** Invoked when an Adventure Co-Op fight starts (`FIGHT_STARTED` or reconnect into active fight). */
  onFightStarted?: (fight: CoopFightSnapshot) => void;
  /** Invoked when Host returns the party to the Adventure Map (`RETURN_TO_ADVENTURE_MAP` → `PHASE_ADVANCED`). */
  onReturnedToMap?: () => void;
  /** Optional dependency injection for unit tests. */
  clientFactory?: (opts: CoopClientOptions) => CoopClientLike;
}

export interface UseCoopAdventureResult {
  /** True whenever connected to or joining an Adventure Co-Op party room. */
  isCoop: boolean;
  /** True if the local player is the Host (or effective leader if Host disconnected). */
  isHost: boolean;
  roomCode: string | null;
  connectionState: AdventureCoopConnectionState;
  errorMessage: string | null;
  notice: string | null;
  snapshot: CoopRoomSnapshot | null;
  players: readonly AdventureCoopPlayerView[];
  localPlayer: AdventureCoopPlayerView | null;
  allies: readonly AdventureCoopPlayerView[];
  selectedLevelId: string | null;
  /** True when local player dropped in mid-fight and is waiting for the current battle to end. */
  spectatingFight: boolean;
  /** True when local player exhausted all moves on an untimed World 1 level and waits for allies. */
  localMovesExhausted: boolean;
  movesExhaustedByPlayer: Readonly<Record<string, boolean>>;
  /** Connected players count (1..8) or active fight participants count during a battle. */
  partySize: number;
  /** Linear Boss HP multiplier (`partySize`, 1..8) for the active or upcoming fight. */
  hpMultiplier: number;
  /** True when Host can launch the fight now. */
  canStartFight: boolean;
  /** True when every connected Guest has toggled Ready. */
  allGuestsReady: boolean;
  readyCount: number;
  connectedCount: number;
  activeFight: CoopFightSnapshot | null;
  lastFightComparison: CoopDamageComparison | null;
  lastFightBreakdowns: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  combatSession: CoopCombatSession | undefined;

  // Room & party actions
  createRoom: () => Promise<void>;
  joinRoom: (code: string) => void;
  leaveRoom: () => void;
  reconnectRoom: () => void;
  toggleReady: () => void;
  selectLevel: (levelId: string, openPreview?: boolean) => void;
  startFight: (level: LevelDef, opts?: { timerSec?: number }) => void;
  returnToMap: () => void;
  syncFighterAndWardrobe: (fighter: CharacterName, wardrobe?: WardrobeLoadout) => void;
  reportMovesExhausted: (movesUsed?: number) => void;
  submitFightBreakdown: (fightRun: RunState, level: LevelDef) => void;
}

export const useCoopAdventure = ({
  initialCoopCode,
  initialCoopServer,
  selectedFighter,
  playerName,
  wardrobe,
  activeLevel = null,
  onHostSelectedLevel,
  onFightStarted,
  onReturnedToMap,
  clientFactory = loadDefaultCoopClient,
}: UseCoopAdventureOptions): UseCoopAdventureResult => {
  const clientRef = useRef<CoopClientLike | null>(null);
  const fighterRef = useRef<CharacterName>(selectedFighter);
  fighterRef.current = selectedFighter;
  const playerNameRef = useRef<string>(playerName?.trim() || selectedFighter);
  playerNameRef.current = playerName?.trim() || selectedFighter;
  const wardrobeRef = useRef<WardrobeLoadout | undefined>(wardrobe);
  wardrobeRef.current = wardrobe;
  const activeLevelRef = useRef<LevelDef | null>(activeLevel);
  activeLevelRef.current = activeLevel;

  const onHostSelectedLevelRef = useRef(onHostSelectedLevel);
  onHostSelectedLevelRef.current = onHostSelectedLevel;
  const onFightStartedRef = useRef(onFightStarted);
  onFightStartedRef.current = onFightStarted;
  const onReturnedToMapRef = useRef(onReturnedToMap);
  onReturnedToMapRef.current = onReturnedToMap;
  const clientFactoryRef = useRef(clientFactory);
  clientFactoryRef.current = clientFactory;

  const [snapshot, setSnapshot] = useState<CoopRoomSnapshot | null>(null);
  const snapshotRef = useRef<CoopRoomSnapshot | null>(null);
  snapshotRef.current = snapshot;
  const [clientStatus, setClientStatus] = useState<CoopConnectionStatus>('idle');
  const [creating, setCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [giftCharge, setGiftCharge] = useState(0);
  const [inboundEvents, setInboundEvents] = useState<CoopInboundEvent[]>([]);
  const [optimisticMovesExhausted, setOptimisticMovesExhausted] = useState(false);
  const [lastFightComparison, setLastFightComparison] = useState<CoopDamageComparison | null>(null);
  const [lastFightBreakdowns, setLastFightBreakdowns] = useState<
    Record<string, CoopPlayerDamageBreakdown>
  >({});
  const [sharedTimerSync, setSharedTimerSync] = useState<{
    remainingMs: number;
    receivedAtMs: number;
    seq: number;
  } | null>(null);

  const eventSeqRef = useRef(0);
  const timerSyncSeqRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLaunchFightIdRef = useRef<string | null>(null);
  const lastPreviewedSelectionRef = useRef<string | null>(null);
  const lastLobbySyncHashRef = useRef<string | null>(null);
  const autoJoinedCodeRef = useRef<string | null>(null);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
  }, []);

  const pushInboundEvent = useCallback((ev: CoopInboundEvent) => {
    setInboundEvents(prev => {
      const next = [...prev, ev];
      return next.length > MAX_INBOUND_EVENTS
        ? next.slice(next.length - MAX_INBOUND_EVENTS)
        : next;
    });
  }, []);

  const recordFinishedFightComparison = useCallback(
    (fight: CoopFightSnapshot, players: readonly CoopPlayerInfo[], localPid: string) => {
      if (!players.length) return;
      setLastFightComparison(buildAdventureFightComparison(fight, players, localPid));
    },
    [],
  );

  const handleServerMessage = useCallback(
    (msg: CoopServerMessage) => {
      const client = clientRef.current;
      const localPid = client?.getPlayerId() ?? '';
      const snap = snapshotRef.current ?? client?.getSnapshot() ?? null;
      const actorName = (playerId?: string | null): string => {
        const names = snap?.players ? disambiguateAdventureCoopNames(snap.players) : null;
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
          if (msg.player.playerId !== localPid) {
            if (msg.event === 'joined') {
              showNotice(
                msg.player.spectatingFight
                  ? `${msg.player.name} joined — watching until next fight!`
                  : `${msg.player.name} joined the party!`,
              );
            } else if (msg.event === 'disconnected') {
              showNotice(`${msg.player.name} disconnected.`);
            }
          }
          break;
        }

        case 'PHASE_READY_UPDATED': {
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
        }

        case 'ADVENTURE_LEVEL_SELECTED': {
          lastPreviewedSelectionRef.current = `${msg.levelId}:${msg.phase}:${msg.seq}`;
          setOptimisticMovesExhausted(false);
          setSharedTimerSync(null);
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  adventureLevelId: msg.levelId,
                  currentNodeId: msg.levelId,
                  phase: msg.phase,
                  phaseReady: {},
                  fight: null,
                  players: prev.players.map(p => ({
                    ...p,
                    phaseReady: false,
                    spectatingFight: false,
                  })),
                }
              : prev,
          );
          onHostSelectedLevelRef.current?.(msg.levelId, msg.phase === 'preview');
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
                  phaseReady: {},
                  fight:
                    msg.toPhase === 'victory' || msg.toPhase === 'defeat' ? prev.fight : null,
                  players: prev.players.map(p => ({
                    ...p,
                    phaseReady: false,
                    ...(msg.toPhase === 'map' || msg.toPhase === 'lobby'
                      ? { spectatingFight: false, caged: false }
                      : {}),
                  })),
                }
              : prev,
          );
          if (msg.toPhase === 'map') {
            setOptimisticMovesExhausted(false);
            setInboundEvents([]);
            setGiftCharge(0);
            onReturnedToMapRef.current?.();
          }
          break;
        }

        case 'FIGHT_STARTED': {
          setOptimisticMovesExhausted(false);
          setGiftCharge(0);
          setInboundEvents([]);
          setLastFightBreakdowns(msg.fight.breakdownByPlayer ?? {});
          if (msg.fight.timerSec > 0) {
            const initialMs =
              typeof msg.fight.timerRemainingMs === 'number'
                ? msg.fight.timerRemainingMs
                : msg.fight.timerSec * 1000;
            setSharedTimerSync({
              remainingMs: initialMs,
              receivedAtMs: Date.now(),
              seq: ++timerSyncSeqRef.current,
            });
          } else {
            setSharedTimerSync(null);
          }
          setSnapshot(prev => {
            if (!prev) return prev;
            const activeIds =
              Array.isArray(msg.fight.activeFighterIds) && msg.fight.activeFighterIds.length > 0
                ? new Set(msg.fight.activeFighterIds)
                : null;
            return {
              ...prev,
              phase: 'fight',
              ...(msg.fight.levelId ? { adventureLevelId: msg.fight.levelId } : {}),
              fight: msg.fight,
              players: prev.players.map(p => ({
                ...p,
                phaseReady: false,
                votedNodeId: null,
                caged: false,
                rescueProgress: 0,
                combo: 0,
                hearts: p.maxHearts,
                spectatingFight: activeIds ? !activeIds.has(p.playerId) : false,
              })),
            };
          });
          const localInfo = snap?.players.find(p => p.playerId === localPid);
          const isLocalActive =
            !localInfo?.spectatingFight &&
            (!msg.fight.activeFighterIds ||
              msg.fight.activeFighterIds.length === 0 ||
              msg.fight.activeFighterIds.includes(localPid));
          if (isLocalActive && lastLaunchFightIdRef.current !== msg.fight.fightId) {
            lastLaunchFightIdRef.current = msg.fight.fightId;
            onFightStartedRef.current?.(msg.fight);
          }
          break;
        }

        case 'WAVE_ADVANCED': {
          setSnapshot(prev =>
            prev?.fight
              ? {
                  ...prev,
                  fight: {
                    ...prev.fight,
                    waveIndex: msg.waveIndex,
                    totalWaves: msg.totalWaves,
                    foeName: msg.foeName,
                    bossHp: msg.bossHp,
                    bossMaxHp: msg.bossMaxHp,
                    parryPhase: 'calm',
                    parryByPlayer: {},
                    boardHasCounter: {},
                    fairnessStalled: false,
                  },
                }
              : prev,
          );
          showNotice(`Wave ${msg.waveIndex + 1}/${msg.totalWaves}: ${msg.foeName}!`);
          break;
        }

        case 'PLAYER_MOVES_EXHAUSTED_SYNC': {
          if (msg.playerId === localPid) {
            setOptimisticMovesExhausted(true);
          } else {
            showNotice(`${actorName(msg.playerId)} used all moves — cheering you on!`);
          }
          setSnapshot(prev =>
            prev?.fight
              ? {
                  ...prev,
                  fight: {
                    ...prev.fight,
                    movesExhaustedByPlayer: { ...msg.movesExhaustedByPlayer },
                  },
                }
              : prev,
          );
          break;
        }

        case 'TIME_SYNC': {
          if (msg.timerSec > 0) {
            setSharedTimerSync({
              remainingMs: msg.timerRemainingMs,
              receivedAtMs: Date.now(),
              seq: ++timerSyncSeqRef.current,
            });
          }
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
              : prev,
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
              : prev,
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
              : prev,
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
              : prev,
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
                      : p,
                  ),
                }
              : prev,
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
                      : p,
                  ),
                }
              : prev,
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
                      : p,
                  ),
                }
              : prev,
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
          setOptimisticMovesExhausted(false);
          setSnapshot(prev =>
            prev
              ? {
                  ...prev,
                  phase: msg.nextPhase,
                  fight: msg.fight,
                  phaseReady: {},
                  players: prev.players.map(p => ({
                    ...p,
                    phaseReady: false,
                    spectatingFight: false,
                  })),
                }
              : prev,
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
          if (msg.kind === 'wild_card' || msg.kind === 'heal' || msg.kind === 'cleanse') {
            pushInboundEvent({
              id: `gift-${msg.seq}-${++eventSeqRef.current}`,
              kind: 'gift_received',
              gift: msg.kind,
              allyPlayerId: msg.fromPlayerId,
              fromName: actorName(msg.fromPlayerId),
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
    [pushInboundEvent, recordFinishedFightComparison, showNotice],
  );

  const handleSnapshot = useCallback(
    (nextSnap: CoopRoomSnapshot) => {
      setSnapshot(nextSnap);
      setRoomCode(nextSnap.code);
      setErrorMessage(null);

      const client = clientRef.current;
      const localPid = client?.getPlayerId() ?? '';
      if (localPid) {
        saveStoredSession({
          roomCode: nextSnap.code,
          playerId: localPid,
          sessionToken: client?.getSessionToken() ?? null,
          fighter: fighterRef.current,
        });
      }

      if (nextSnap.fight && nextSnap.fight.outcome !== 'active' && localPid) {
        recordFinishedFightComparison(nextSnap.fight, nextSnap.players, localPid);
      }
      if (nextSnap.fight?.breakdownByPlayer) {
        setLastFightBreakdowns(prev => ({
          ...prev,
          ...nextSnap.fight!.breakdownByPlayer,
        }));
      }

      const localInfo = nextSnap.players.find(p => p.playerId === localPid);
      if (
        nextSnap.phase === 'fight' &&
        nextSnap.fight &&
        nextSnap.fight.outcome === 'active'
      ) {
        if (nextSnap.fight.timerSec > 0 && typeof nextSnap.fight.timerRemainingMs === 'number') {
          setSharedTimerSync({
            remainingMs: nextSnap.fight.timerRemainingMs,
            receivedAtMs: Date.now(),
            seq: ++timerSyncSeqRef.current,
          });
        }
        const isLocalActive =
          !localInfo?.spectatingFight &&
          (!nextSnap.fight.activeFighterIds ||
            nextSnap.fight.activeFighterIds.length === 0 ||
            nextSnap.fight.activeFighterIds.includes(localPid));
        if (isLocalActive && lastLaunchFightIdRef.current !== nextSnap.fight.fightId) {
          lastLaunchFightIdRef.current = nextSnap.fight.fightId;
          onFightStartedRef.current?.(nextSnap.fight);
        }
      } else if (
        nextSnap.phase === 'preview' &&
        nextSnap.adventureLevelId &&
        !localInfo?.spectatingFight
      ) {
        const previewKey = `${nextSnap.adventureLevelId}:preview:${nextSnap.seq}`;
        const prevSelected = snapshotRef.current?.adventureLevelId;
        const prevPhase = snapshotRef.current?.phase;
        if (
          lastPreviewedSelectionRef.current !== previewKey &&
          (prevPhase !== 'preview' || prevSelected !== nextSnap.adventureLevelId)
        ) {
          lastPreviewedSelectionRef.current = previewKey;
          onHostSelectedLevelRef.current?.(nextSnap.adventureLevelId, true);
        }
      }
    },
    [recordFinishedFightComparison],
  );

  const ensureClient = useCallback(
    (stored?: StoredAdventureCoopSession | null): CoopClientLike => {
      if (clientRef.current) return clientRef.current;
      const client = clientFactoryRef.current({
        serverUrl: initialCoopServer,
        playerId: stored?.playerId,
        name: playerNameRef.current,
        fighter: stored?.fighter ?? fighterRef.current,
        mode: 'adventure',
      });
      client.onSnapshot(handleSnapshot);
      client.onMessage(handleServerMessage);
      client.onStatusChange((status, detail) => {
        setClientStatus(status);
        if (status === 'error' && detail) {
          setErrorMessage(detail);
        } else if (status === 'connected') {
          setErrorMessage(null);
        }
      });
      client.onError(err => {
        setErrorMessage(err.message);
      });
      clientRef.current = client;
      return client;
    },
    [handleServerMessage, handleSnapshot, initialCoopServer],
  );

  const disposeClient = useCallback(() => {
    if (clientRef.current) {
      clientRef.current.dispose();
      clientRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      disposeClient();
    },
    [disposeClient],
  );

  const createRoom = useCallback(async () => {
    if (creating) return;
    setErrorMessage(null);
    setCreating(true);
    try {
      disposeClient();
      const client = ensureClient(null);
      const created = await client.createAndJoin({
        mode: 'adventure',
        name: playerNameRef.current,
        fighter: fighterRef.current,
      });
      setRoomCode(created.code);
      saveStoredSession({
        roomCode: created.code,
        playerId: client.getPlayerId(),
        sessionToken: client.getSessionToken(),
        fighter: fighterRef.current,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create Adventure Co-Op room.');
      setClientStatus('error');
    } finally {
      setCreating(false);
    }
  }, [creating, disposeClient, ensureClient]);

  const joinRoom = useCallback(
    (rawCode: string) => {
      const normalized = normalizeCoopRoomCode(rawCode);
      if (!normalized) {
        setErrorMessage('Enter a valid 4-character room code.');
        return;
      }
      setErrorMessage(null);
      const stored = loadStoredSession(normalized);
      disposeClient();
      const client = ensureClient(stored);
      setRoomCode(normalized);
      client.connect(normalized, {
        mode: 'adventure',
        playerId: stored?.playerId,
        sessionToken: stored?.sessionToken ?? undefined,
        name: playerNameRef.current,
        fighter: fighterRef.current,
      });
    },
    [disposeClient, ensureClient],
  );

  // Auto-join when launched from `?mode=adventure&coop=CODE` invite link
  useEffect(() => {
    const normalized = normalizeCoopRoomCode(initialCoopCode);
    if (!normalized || autoJoinedCodeRef.current === normalized) return;
    autoJoinedCodeRef.current = normalized;
    joinRoom(normalized);
  }, [initialCoopCode, joinRoom]);

  const leaveRoom = useCallback(() => {
    const code = roomCode ?? snapshotRef.current?.code ?? null;
    try {
      clientRef.current?.leaveLobby?.();
    } catch {
      // ignore socket send errors on leave
    }
    clearStoredSession(code);
    disposeClient();
    setSnapshot(null);
    setRoomCode(null);
    setClientStatus('idle');
    setCreating(false);
    setErrorMessage(null);
    setNotice(null);
    setGiftCharge(0);
    setInboundEvents([]);
    setOptimisticMovesExhausted(false);
    setLastFightComparison(null);
    setLastFightBreakdowns({});
    setSharedTimerSync(null);
    lastLaunchFightIdRef.current = null;
    lastPreviewedSelectionRef.current = null;
    lastLobbySyncHashRef.current = null;
  }, [disposeClient, roomCode]);

  const reconnectRoom = useCallback(() => {
    clientRef.current?.reconnectNow?.();
  }, []);

  const syncFighterAndWardrobe = useCallback(
    (fighter: CharacterName, nextWardrobe?: WardrobeLoadout) => {
      const client = clientRef.current;
      const snap = snapshotRef.current;
      if (!client || !snap) return;
      const localPid = client.getPlayerId();
      const localInfo = snap.players.find(p => p.playerId === localPid);
      if (snap.phase === 'fight' && !localInfo?.spectatingFight) return;
      const resolved = nextWardrobe ?? getLocalWardrobeSafe(fighter);
      const wireWardrobe = resolved ? serializeLoadoutForCoop(resolved) : undefined;
      const hash = JSON.stringify({ fighter, wireWardrobe: wireWardrobe ?? null });
      if (lastLobbySyncHashRef.current === hash) return;
      lastLobbySyncHashRef.current = hash;
      client.updateLobby({
        fighter,
        ...(wireWardrobe && Object.keys(wireWardrobe).length > 0 ? { wardrobe: wireWardrobe } : {}),
      });
    },
    [],
  );

  // Auto-sync fighter & wardrobe changes when connected and outside active combat
  useEffect(() => {
    if (clientStatus !== 'connected' || !snapshot) return;
    const localPid = clientRef.current?.getPlayerId() ?? '';
    const localInfo = snapshot.players.find(p => p.playerId === localPid);
    if (snapshot.phase === 'fight' && !localInfo?.spectatingFight) return;
    syncFighterAndWardrobe(selectedFighter, wardrobe ?? getLocalWardrobeSafe(selectedFighter));
  }, [clientStatus, selectedFighter, wardrobe, snapshot?.phase, snapshot?.code, syncFighterAndWardrobe]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Derived Party Views ──────────────────────────────────────────────────

  const localPid = clientRef.current?.getPlayerId() ?? '';
  const rawPlayers = useMemo(() => snapshot?.players ?? [], [snapshot?.players]);
  const displayNameMap = useMemo(() => disambiguateAdventureCoopNames(rawPlayers), [rawPlayers]);
  const phaseReadyByPlayer = useMemo<Readonly<Record<string, boolean>>>(
    () => snapshot?.phaseReady ?? {},
    [snapshot?.phaseReady],
  );
  const movesExhaustedByPlayer = useMemo<Readonly<Record<string, boolean>>>(
    () => snapshot?.fight?.movesExhaustedByPlayer ?? {},
    [snapshot?.fight?.movesExhaustedByPlayer],
  );

  const players = useMemo<AdventureCoopPlayerView[]>(
    () =>
      rawPlayers.slice(0, COOP_MAX_PLAYERS).map(p => ({
        playerId: p.playerId,
        role: p.role,
        name: displayNameMap.get(p.playerId) ?? p.name,
        fighter: migrateCharacterName(p.fighter),
        ready: Boolean(p.ready),
        phaseReady: Boolean(phaseReadyByPlayer[p.playerId] ?? p.phaseReady),
        connected: Boolean(p.connected),
        hearts: p.hearts,
        maxHearts: p.maxHearts,
        caged: Boolean(p.caged),
        spectatingFight: Boolean(p.spectatingFight),
        movesExhausted: Boolean(movesExhaustedByPlayer[p.playerId]),
        ...(p.wardrobe ? { wardrobe: p.wardrobe } : {}),
      })),
    [rawPlayers, displayNameMap, phaseReadyByPlayer, movesExhaustedByPlayer],
  );

  const localPlayer = useMemo(
    () => players.find(p => p.playerId === localPid) ?? null,
    [players, localPid],
  );
  const allies = useMemo(
    () => players.filter(p => p.playerId !== localPid),
    [players, localPid],
  );

  const isHost = useMemo(() => {
    if (!localPlayer) return false;
    if (localPlayer.role === 'host') return true;
    const anyConnectedHost = players.some(p => p.role === 'host' && p.connected);
    if (anyConnectedHost) return false;
    return players.find(p => p.connected)?.playerId === localPlayer.playerId;
  }, [localPlayer, players]);

  const activeFight = snapshot?.fight ?? null;
  const spectatingFight = Boolean(
    localPlayer?.spectatingFight &&
      snapshot?.phase === 'fight' &&
      activeFight?.outcome === 'active',
  );
  const localMovesExhausted = Boolean(
    optimisticMovesExhausted || (localPid && movesExhaustedByPlayer[localPid]),
  );

  const connectedPlayers = useMemo(() => players.filter(p => p.connected), [players]);
  const connectedAllies = useMemo(() => allies.filter(p => p.connected), [allies]);
  const connectedCount = connectedPlayers.length;

  const partySize = useMemo(() => {
    if (
      snapshot?.phase === 'fight' &&
      activeFight?.outcome === 'active' &&
      activeFight.activeFighterIds &&
      activeFight.activeFighterIds.length > 0
    ) {
      return clampCoopPartySize(activeFight.activeFighterIds.length);
    }
    return clampCoopPartySize(Math.max(1, connectedCount || players.length || 1));
  }, [snapshot?.phase, activeFight, connectedCount, players.length]);

  const isPreviewPhase = snapshot?.phase === 'preview';
  const isGuestReady = useCallback(
    (p: AdventureCoopPlayerView) => (isPreviewPhase ? p.phaseReady : p.ready),
    [isPreviewPhase],
  );
  const readyCount = useMemo(
    () =>
      connectedPlayers.filter(p => (p.role === 'host' ? true : isGuestReady(p))).length,
    [connectedPlayers, isGuestReady],
  );
  const allGuestsReady = useMemo(
    () => connectedAllies.every(a => isGuestReady(a)),
    [connectedAllies, isGuestReady],
  );

  const connectionState = mapConnectionStatus(clientStatus, creating);
  const isCoop = Boolean(roomCode || snapshot?.code);
  const canStartFight = Boolean(
    isCoop &&
      isHost &&
      connectionState === 'connected' &&
      !spectatingFight &&
      !(snapshot?.phase === 'fight' && activeFight?.outcome === 'active'),
  );

  // ─── Party Actions ────────────────────────────────────────────────────────

  const toggleReady = useCallback(() => {
    const client = clientRef.current;
    const snap = snapshotRef.current;
    if (!client || !snap) return;
    const myPid = client.getPlayerId();
    const me = snap.players.find(p => p.playerId === myPid);
    if (!me) return;
    if (snap.phase === 'preview' && me.role !== 'host') {
      const curReady = Boolean(snap.phaseReady[myPid] ?? me.phaseReady);
      client.setPhaseReady(!curReady);
      return;
    }
    client.updateLobby({ ready: !me.ready });
  }, []);

  const selectLevel = useCallback((levelId: string, openPreview = true) => {
    const client = clientRef.current;
    if (!client) return;
    client.selectAdventureLevel?.(levelId, { openPreview });
  }, []);

  const startFight = useCallback((level: LevelDef, opts?: { timerSec?: number }) => {
    const client = clientRef.current;
    const snap = snapshotRef.current;
    if (!client || !snap) return;
    const connected = snap.players.filter(p => p.connected);
    const activeCount = clampCoopPartySize(
      Math.max(1, connected.length > 0 ? connected.length : snap.players.length),
    );
    // Ensure fresh rooms leave 'lobby' before START_FIGHT (DO rejects START_FIGHT in 'lobby')
    if (snap.phase === 'lobby') {
      client.selectAdventureLevel?.(level.id, { openPreview: true });
    }
    const payload = buildAdventureStartFightPayload(level, snap.code, activeCount, opts);
    client.startFight(payload);
  }, []);

  const returnToMap = useCallback(() => {
    const client = clientRef.current;
    if (!client) return;
    client.returnToAdventureMap?.();
  }, []);

  const reportMovesExhausted = useCallback((movesUsed?: number) => {
    setOptimisticMovesExhausted(true);
    clientRef.current?.reportMovesExhausted?.(movesUsed);
  }, []);

  const submitFightBreakdown = useCallback((fightRun: RunState, level: LevelDef) => {
    const client = clientRef.current;
    const snap = snapshotRef.current;
    const fightId = snap?.fight?.fightId;
    if (!client || !fightId) return;
    const story = buildDamageStory(fightRun);
    const myWardrobe = wardrobeRef.current ?? getLocalWardrobeSafe(fightRun.fighter);
    const wireWardrobe = myWardrobe ? serializeLoadoutForCoop(myWardrobe) : undefined;
    const breakdown: CoopPlayerDamageBreakdown = {
      totalDamage: Math.round(story.totalDamage),
      durationMs: Math.round(story.durationMs),
      xAxisMode: story.xAxisMode,
      headline: story.headline,
      sources: story.sources.slice(0, 12).map(s => ({
        id: s.id,
        name: s.name,
        kind: s.kind,
        ...(s.weaponId ? { weaponId: s.weaponId } : {}),
        icon: s.icon,
        color: s.color,
        totalDamage: Math.round(s.totalDamage),
        share: s.share,
        hits: s.hits,
        biggestHit: Math.round(s.biggestHit),
        cumulative: s.cumulative.map(v => Math.round(v)),
      })),
      points: story.points.slice(0, 60).map(pt => ({
        tMs: Math.round(pt.tMs),
        label: pt.label,
        totalCumulative: Math.round(pt.totalCumulative),
        stepDamage: Math.round(pt.stepDamage),
        peakSourceId: pt.peakSourceId,
        ...(pt.callout ? { callout: pt.callout } : {}),
      })),
      crescendoBeats: story.crescendoBeats.slice(0, 8).map(b => ({
        progress: b.progress,
        pointIndex: b.pointIndex,
        sourceId: b.sourceId,
        ...(b.weaponId ? { weaponId: b.weaponId } : {}),
        color: b.color,
        damage: Math.round(b.damage),
        label: b.label,
      })),
      ...(wireWardrobe && Object.keys(wireWardrobe).length > 0 ? { wardrobe: wireWardrobe } : {}),
    };
    const pid = client.getPlayerId();
    if (pid) {
      setLastFightBreakdowns(prev => ({ ...prev, [pid]: breakdown }));
    }
    client.submitFightBreakdown?.(fightId, breakdown);
    // Keep reference to level to satisfy future per-level telemetry extensions without lint noise
    void level;
  }, []);

  // ─── Live Combat Session (`CoopCombatSession` for AdventureRun) ───────────

  const combatSession = useMemo<CoopCombatSession | undefined>(() => {
    if (!isCoop || !snapshot || spectatingFight || !activeLevel) return undefined;
    const rawFight = snapshot.fight;
    const fight =
      rawFight && (!rawFight.levelId || rawFight.levelId === activeLevel.id)
        ? rawFight
        : null;
    const scaled = scaleAdventureLevelForCoop(
      activeLevel,
      partySize,
      fight?.waveMaxHps,
    );
    const waveIdx = fight?.waveIndex ?? 0;
    const totalWaves = Math.max(fight?.totalWaves ?? scaled.foes.length, scaled.foes.length);
    const fallbackWaveMaxHp =
      fight?.waveMaxHps?.[waveIdx] ?? scaled.foes[waveIdx]?.hp ?? scaled.foes[0]?.hp ?? 100;
    const sharedBossMaxHp = fight?.bossMaxHp ?? fallbackWaveMaxHp;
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
          : fight?.defeatReason === 'out_of_moves'
            ? 'out_of_moves'
            : fight?.defeatReason === 'retreat'
              ? 'retreat'
              : undefined;

    const isTimedFight = Boolean(fight && fight.timerSec > 0);
    const sharedTimeRemainingMs = isTimedFight
      ? sharedTimerSync
        ? sharedTimerSync.remainingMs
        : typeof fight?.timerRemainingMs === 'number'
          ? fight.timerRemainingMs
          : fight && fight.startedAt > 0
            ? Math.max(0, fight.timerSec * 1000 - Math.max(0, Date.now() - fight.startedAt))
            : undefined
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

    const activeFighterSet =
      fight?.activeFighterIds && fight.activeFighterIds.length > 0
        ? new Set(fight.activeFighterIds)
        : null;
    const activeAlliesRaw = rawPlayers.filter(
      p =>
        p.playerId !== localPid &&
        !p.spectatingFight &&
        (!activeFighterSet || activeFighterSet.has(p.playerId)),
    );

    const alliesList: CoopAllyStatus[] = activeAlliesRaw.map(a => {
      const allyWardrobe = a.wardrobe ?? a.build?.wardrobe;
      const wireWardrobe = allyWardrobe ? serializeLoadoutForCoop(allyWardrobe) : undefined;
      return {
        playerId: a.playerId,
        fighter: migrateCharacterName(a.fighter, 'Sly Fox'),
        name: displayNameMap.get(a.playerId) ?? a.name,
        hearts: a.hearts,
        maxHearts: a.maxHearts,
        caged: Boolean(a.caged),
        movesExhausted: Boolean(fight?.movesExhaustedByPlayer?.[a.playerId]),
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
        (a, b) => a.hearts / Math.max(1, a.maxHearts) - b.hearts / Math.max(1, b.maxHearts),
      )[0] ??
      alliesList[0] ??
      null;

    const localRaw = rawPlayers.find(p => p.playerId === localPid) ?? null;

    const combatState: CoopCombatSession['state'] & CoopCombatTimeSyncState = {
      allyFighter: featuredAlly?.fighter ?? 'Sly Fox',
      allyName:
        alliesList.length > 1
          ? 'your party'
          : (featuredAlly?.name ?? 'Partner'),
      allyHearts: featuredAlly?.hearts ?? 5,
      allyMaxHearts: featuredAlly?.maxHearts ?? 5,
      allyCaged: Boolean(featuredAlly?.caged),
      allyMovesExhausted: Boolean(featuredAlly?.movesExhausted),
      allyRescueProgress: featuredAlly?.rescueProgress ?? 0,
      allyRescueNeeded: featuredAlly?.rescueNeeded ?? 3,
      allyConnected: alliesList.some(a => a.connected),
      allyCombo: featuredAlly?.combo ?? 0,
      allies: alliesList,
      giftCharge,
      giftChargeMax: GIFT_CHARGE_MAX,
      localCaged: Boolean(localRaw?.caged),
      localMovesExhausted,
      serverLocalMovesExhausted: Boolean(localPid && fight?.movesExhaustedByPlayer?.[localPid]),
      ...(localRaw ? { serverLocalHearts: localRaw.hearts, serverLocalMaxHearts: localRaw.maxHearts } : {}),
      connected: connectionState === 'connected',
      isHost,
      rescueProgress: localRaw?.rescueProgress ?? 0,
      rescueNeeded: localRaw?.rescueNeeded ?? 3,
      sharedBossHp,
      sharedBossMaxHp,
      waveIndex: waveIdx,
      totalWaves,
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
        const liveWaveIdx = snapshotRef.current?.fight?.waveIndex;
        clientRef.current?.dealDamage({
          amount,
          combo,
          isRainbow,
          ...(typeof liveWaveIdx === 'number' ? { waveIndex: liveWaveIdx } : {}),
          ...(label ? { label } : {}),
        });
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
          targetPlayerId ? { targetPlayerId } : undefined,
        );
      },
      onSendEmote: emote => {
        clientRef.current?.sendEmote(toEmoteKind(emote), emote);
      },
      onMovesExhausted: movesUsed => {
        setOptimisticMovesExhausted(true);
        clientRef.current?.reportMovesExhausted?.(movesUsed);
      },
      onReportTimeout: () => {
        clientRef.current?.reportFightTimeout?.();
      },
      onRequestSnapshot: () => {
        clientRef.current?.requestSnapshot?.();
      },
      onCoopFightOutcome: (outcome, fightRun) => {
        const liveSnap = snapshotRef.current;
        const liveFight = liveSnap?.fight;
        if (outcome === 'won' && fightRun.endReason === 'defeated') {
          if (
            liveFight &&
            liveFight.outcome === 'active' &&
            liveFight.bossHp > 0 &&
            liveFight.waveIndex + 1 >= liveFight.totalWaves
          ) {
            clientRef.current?.dealDamage({
              amount: liveFight.bossHp,
              combo: fightRun.combo,
              waveIndex: liveFight.waveIndex,
            });
          }
        } else if (outcome === 'lost' && liveFight?.outcome !== 'victory') {
          if (
            liveFight &&
            liveFight.timerSec > 0 &&
            fightRun.timeLeft !== null &&
            fightRun.timeLeft <= 0
          ) {
            clientRef.current?.reportFightTimeout();
          } else if (fightRun.movesLeft !== null && fightRun.movesLeft <= 0) {
            setOptimisticMovesExhausted(true);
            clientRef.current?.reportMovesExhausted?.(fightRun.manualMatches);
          }
        }
      },
    };

    return {
      state: combatState,
      callbacks: combatCallbacks,
    };
  }, [
    isCoop,
    snapshot,
    spectatingFight,
    activeLevel,
    partySize,
    rawPlayers,
    localPid,
    displayNameMap,
    giftCharge,
    localMovesExhausted,
    connectionState,
    isHost,
    sharedTimerSync,
    inboundEvents,
  ]);

  return {
    isCoop,
    isHost,
    roomCode: roomCode ?? snapshot?.code ?? null,
    connectionState,
    errorMessage,
    notice,
    snapshot,
    players,
    localPlayer,
    allies,
    selectedLevelId: snapshot?.adventureLevelId ?? snapshot?.fight?.levelId ?? null,
    spectatingFight,
    localMovesExhausted,
    movesExhaustedByPlayer,
    partySize,
    hpMultiplier: partySize,
    canStartFight,
    allGuestsReady,
    readyCount,
    connectedCount,
    activeFight,
    lastFightComparison,
    lastFightBreakdowns,
    combatSession,
    createRoom,
    joinRoom,
    leaveRoom,
    reconnectRoom,
    toggleReady,
    selectLevel,
    startFight,
    returnToMap,
    syncFighterAndWardrobe,
    reportMovesExhausted,
    submitFightBreakdown,
  };
};
