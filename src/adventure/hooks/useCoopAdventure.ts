/**
 * Adventure Mode — 2–8P Co-Op Session Controller Hook (`useCoopAdventure`).
 * Built on shared `useCoopRoomSessionCore` + `buildCoopCombatSession`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterName } from '@/types';
import type { CoopCombatSession, LevelDef, RunReliefOptions, RunState } from '@/adventure/types';
import { foeDisplay } from '@/adventure/data/foes';
import { resolveParrySpec } from '@/adventure/data/parry';
import { FRIENDLY_TAILWIND } from '@/adventure/data/relief';
import { computeStars } from '@/adventure/engine/run';
import { levelChallengesOf } from '@/adventure/data/levelChallenges';
import { normalizeCoopRoomCode } from '@/adventure/dailySeed';
import type { CoopClientOptions } from '@/coop/client';
import {
  COOP_MAX_PLAYERS, type CoopClientMessage, type CoopFightSnapshot, type CoopPlayerDamageBreakdown,
  type CoopPlayerInfo, type CoopRoomSnapshot, type CoopServerMessage, type CoopWardrobeLoadout,
} from '@/coop/protocol';
import {
  buildCoopCombatSession, buildCoopFightComparison, createCoopSessionStorage, disambiguateCoopPlayerNames,
  getLocalWardrobeSafe, loadDefaultCoopClient, mapCoopConnectionStatus, serializeFightDamageBreakdown,
  useCoopRoomSessionCore, type StoredCoopSessionBase,
} from '@/coop/useCoopRoomSession';
import { clampCoopPartySize, scaleFoeHpForParty } from '@/spire/engine/bridge';
import type { CoopClientLike } from '@/spire/hooks/coopContracts';
import type { CoopDamageComparison, SpireCoopConnectionState, SpireCoopPartySize } from '@/spire/types';
import type { WardrobeLoadout } from '@/rig/types';
import { serializeLoadoutForCoop } from '@/rig/wardrobeStore';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { toFriendlyError } from '@/utils/friendlyError';

export const ADVENTURE_COOP_SESSION_KEY_PREFIX = 'trioevo_adv_coop_v1_';
const sessionStore = createCoopSessionStorage<StoredCoopSessionBase>({
  sessionKeyPrefix: ADVENTURE_COOP_SESSION_KEY_PREFIX,
  persistentKeyPrefix: 'trioevo_adv_coop_v1_persist_',
});

export type AdventureCoopConnectionState = SpireCoopConnectionState;
export interface AdventureCoopPlayerView {
  playerId: string; role: 'host' | 'guest'; name: string; fighter: CharacterName;
  ready: boolean; phaseReady: boolean; connected: boolean; hearts: number; maxHearts: number;
  caged: boolean; spectatingFight: boolean; movesExhausted: boolean; wardrobe?: CoopWardrobeLoadout;
}
export const disambiguateAdventureCoopNames = disambiguateCoopPlayerNames;

export const scaleAdventureLevelForCoop = (level: LevelDef, partySize: number, authWaves?: readonly number[]): LevelDef => {
  const clamped: SpireCoopPartySize = clampCoopPartySize(partySize);
  if (clamped <= 1 && !authWaves?.length) return level;
  return {
    ...level,
    foes: level.foes.map((foe, idx) => {
      const auth = authWaves?.[idx];
      return { ...foe, hp: typeof auth === 'number' && Number.isFinite(auth) && auth > 0 ? Math.round(auth) : scaleFoeHpForParty(foe.hp, clamped) };
    }),
  };
};

export const buildAdventureStartFightPayload = (
  level: LevelDef, roomCode: string, partySize: number, opts?: { fightId?: string; timerSec?: number; relief?: RunReliefOptions },
): Omit<Extract<CoopClientMessage, { type: 'START_FIGHT' }>, 'type'> => {
  const scaled = scaleAdventureLevelForCoop(level, clampCoopPartySize(partySize));
  const relief = opts?.relief;
  const foeHpScale = typeof relief?.foeHpScale === 'number' && Number.isFinite(relief.foeHpScale) && relief.foeHpScale > 0 ? relief.foeHpScale : 1;
  const timerScale = typeof relief?.timerScale === 'number' && Number.isFinite(relief.timerScale) && relief.timerScale > 0 ? relief.timerScale : 1;
  const parryWindupScale = typeof relief?.parryWindupScale === 'number' && Number.isFinite(relief.parryWindupScale) && relief.parryWindupScale > 0 ? relief.parryWindupScale : 1;
  const waveMaxHps = scaled.foes.map(f => Math.max(1, Math.round(f.hp * foeHpScale)));
  const waveFoeNames = scaled.foes.map(f => foeDisplay(f).name);
  const moveOnly = typeof level.rules.moves === 'number' && level.rules.moves > 0 && typeof level.rules.timer !== 'number';
  const parry = resolveParrySpec(level, level.foes[0]);
  const rawTimer = opts?.timerSec ?? (typeof level.rules.timer === 'number' ? level.rules.timer * timerScale : 90 * timerScale);
  const rawMoves = typeof level.rules.moves === 'number' && level.rules.moves > 0
    ? Math.round(level.rules.moves * (relief?.tailwindActive ? FRIENDLY_TAILWIND.moveScale : 1))
    : undefined;
  return {
    fightId: opts?.fightId ?? `adv-${roomCode}-${level.id}-${Date.now()}`,
    nodeId: level.id, levelId: level.id, foeName: waveFoeNames[0] ?? level.name,
    bossMaxHp: waveMaxHps[0] ?? 100, totalWaves: Math.max(1, scaled.foes.length),
    waveMaxHps, waveFoeNames,
    timerSec: moveOnly ? 0 : Math.max(0, Math.round(rawTimer)),
    ...(rawMoves !== undefined ? { moveLimit: rawMoves } : {}),
    ...(parry ? { parryCooldownMs: parry.cooldownMs, parryWindupMs: Math.round(parry.windupMs * parryWindupScale) } : {}),
  };
};

export const computeAdventureCoopStars = (run: RunState, level: LevelDef, isCoop: boolean): number => {
  if (run.status === 'won') return computeStars(run);
  if (levelChallengesOf(level).length > 0 || level.mainObjective?.kind === 'defeat') return 0;
  const survivedMoveLimit = isCoop && run.endReason === 'survived' && !run.caged &&
    (run.hearts === null || run.hearts > 0) && level.starRule?.kind !== 'goals' &&
    typeof level.rules.moves === 'number' && typeof level.rules.timer !== 'number';
  return survivedMoveLimit ? (run.relief?.starCap !== undefined ? Math.min(run.relief.starCap, 1) : 1) : 0;
};

export const buildAdventureFightComparison = (fight: CoopFightSnapshot, players: readonly CoopPlayerInfo[], localPid: string): CoopDamageComparison =>
  buildCoopFightComparison(fight, players, localPid, { filterActiveFighters: true });

export interface UseCoopAdventureOptions {
  initialCoopCode?: string; initialCoopServer?: string; selectedFighter: CharacterName;
  playerName?: string; wardrobe?: WardrobeLoadout; activeLevel?: LevelDef | null;
  onHostSelectedLevel?: (levelId: string, openPreview: boolean) => void;
  onFightStarted?: (fight: CoopFightSnapshot) => void;
  onReturnedToMap?: () => void;
  onKickedByHost?: (message: string) => void;
  clientFactory?: (opts: CoopClientOptions) => CoopClientLike;
}

export interface UseCoopAdventureResult {
  isCoop: boolean; isHost: boolean; roomCode: string | null; connectionState: AdventureCoopConnectionState;
  errorMessage: string | null; notice: string | null; snapshot: CoopRoomSnapshot | null;
  players: readonly AdventureCoopPlayerView[]; localPlayer: AdventureCoopPlayerView | null;
  allies: readonly AdventureCoopPlayerView[]; selectedLevelId: string | null;
  spectatingFight: boolean; localMovesExhausted: boolean; movesExhaustedByPlayer: Readonly<Record<string, boolean>>;
  partySize: number; hpMultiplier: number; canStartFight: boolean; allGuestsReady: boolean;
  readyCount: number; connectedCount: number; activeFight: CoopFightSnapshot | null;
  lastFightComparison: CoopDamageComparison | null; lastFightBreakdowns: Readonly<Record<string, CoopPlayerDamageBreakdown>>;
  combatSession: CoopCombatSession | undefined;
  createRoom: () => Promise<void>; joinRoom: (code: string) => void; leaveRoom: () => void;
  kickPlayer: (playerId: string) => void; clearError: () => void;
  reconnectRoom: () => void; toggleReady: () => void; selectLevel: (levelId: string, openPreview?: boolean) => void;
  startFight: (level: LevelDef, opts?: { timerSec?: number; relief?: RunReliefOptions }) => void; returnToMap: () => void;
  leaveFight: () => void;
  syncFighterAndWardrobe: (fighter: CharacterName, wardrobe?: WardrobeLoadout) => void;
  reportMovesExhausted: (movesUsed?: number) => void;
  submitFightBreakdown: (fightRun: RunState, level: LevelDef) => void;
}

export const useCoopAdventure = ({
  initialCoopCode, initialCoopServer, selectedFighter, playerName, wardrobe, activeLevel = null,
  onHostSelectedLevel, onFightStarted, onReturnedToMap, onKickedByHost, clientFactory = loadDefaultCoopClient,
}: UseCoopAdventureOptions): UseCoopAdventureResult => {
  const core = useCoopRoomSessionCore();
  const {
    clientRef, snapshot, snapshotRef, setSnapshot, clientStatus, setClientStatus,
    creating, setCreating, errorMessage, setErrorMessage, roomCode, setRoomCode,
    notice, setNotice, showNotice, giftCharge, setGiftCharge, inboundEvents, setInboundEvents,
    lastFightComparison, setLastFightComparison, lastFightBreakdowns, setLastFightBreakdowns,
    sharedTimerSync, setSharedTimerSync, bumpTimerSync, disposeClient, resetCoreState,
    resolveActorName, handleSharedServerMessage,
  } = core;

  const fighterRef = useRef<CharacterName>(selectedFighter); fighterRef.current = selectedFighter;
  const playerNameRef = useRef<string>(playerName?.trim() || selectedFighter); playerNameRef.current = playerName?.trim() || selectedFighter;
  const wardrobeRef = useRef<WardrobeLoadout | undefined>(wardrobe); wardrobeRef.current = wardrobe;
  const onHostSelectedLevelRef = useRef(onHostSelectedLevel); onHostSelectedLevelRef.current = onHostSelectedLevel;
  const onFightStartedRef = useRef(onFightStarted); onFightStartedRef.current = onFightStarted;
  const onReturnedToMapRef = useRef(onReturnedToMap); onReturnedToMapRef.current = onReturnedToMap;
  const onKickedByHostRef = useRef(onKickedByHost); onKickedByHostRef.current = onKickedByHost;
  const clientFactoryRef = useRef(clientFactory); clientFactoryRef.current = clientFactory;

  const [optimisticMovesExhausted, setOptimisticMovesExhausted] = useState(false);
  const lastLaunchFightIdRef = useRef<string | null>(null);
  const lastPreviewedSelectionRef = useRef<string | null>(null);
  const lastLobbySyncHashRef = useRef<string | null>(null);
  const autoJoinedCodeRef = useRef<string | null>(null);

  useEffect(() => {
    sessionStore.sweepExpired();
  }, []);

  const recordFinishedFightComparison = useCallback((fight: CoopFightSnapshot, players: readonly CoopPlayerInfo[], localPid: string) => {
    if (players.length) setLastFightComparison(buildAdventureFightComparison(fight, players, localPid));
  }, [setLastFightComparison]);

  const launchFightIfActive = useCallback((fight: CoopFightSnapshot, localPid: string, localInfo?: CoopPlayerInfo) => {
    const isLocalActive = !localInfo?.spectatingFight && (!fight.activeFighterIds?.length || fight.activeFighterIds.includes(localPid));
    if (isLocalActive && lastLaunchFightIdRef.current !== fight.fightId) {
      lastLaunchFightIdRef.current = fight.fightId;
      onFightStartedRef.current?.(fight);
    }
  }, []);

  const handleServerMessage = useCallback((msg: CoopServerMessage) => {
    if (handleSharedServerMessage(msg, { requirePositiveTimerOnSync: true })) return;
    const client = clientRef.current;
    const localPid = client?.getPlayerId() ?? '';
    const snap = snapshotRef.current ?? client?.getSnapshot() ?? null;

    switch (msg.type) {
      case 'PLAYER_PRESENCE':
        setSnapshot(prev => (prev ? { ...prev, players: msg.players } : prev));
        if (msg.player.playerId !== localPid) {
          if (msg.event === 'joined') showNotice(msg.player.spectatingFight ? `${msg.player.name} joined — watching until next fight!` : `${msg.player.name} joined the party!`);
          else if (msg.event === 'disconnected') showNotice(`${msg.player.name} disconnected.`);
        }
        break;
      case 'PHASE_READY_UPDATED':
        setSnapshot(prev => prev ? { ...prev, phaseReady: { ...msg.phaseReady }, players: prev.players.map(p => ({ ...p, phaseReady: Boolean(msg.phaseReady[p.playerId]) })) } : prev);
        break;
      case 'ADVENTURE_LEVEL_SELECTED':
        lastPreviewedSelectionRef.current = `${msg.levelId}:${msg.phase}:${msg.seq}`;
        setOptimisticMovesExhausted(false); setSharedTimerSync(null);
        setSnapshot(prev => prev ? {
          ...prev, adventureLevelId: msg.levelId, currentNodeId: msg.levelId, phase: msg.phase,
          phaseReady: {}, fight: null, players: prev.players.map(p => ({ ...p, phaseReady: false, spectatingFight: false })),
        } : prev);
        onHostSelectedLevelRef.current?.(msg.levelId, msg.phase === 'preview');
        break;
      case 'PHASE_ADVANCED':
        setSnapshot(prev => prev ? {
          ...prev, phase: msg.toPhase, act: msg.act, floor: msg.floor, phaseReady: {},
          fight: msg.toPhase === 'victory' || msg.toPhase === 'defeat' ? prev.fight : null,
          players: prev.players.map(p => ({ ...p, phaseReady: false, ...(msg.toPhase === 'map' || msg.toPhase === 'lobby' ? { spectatingFight: false, caged: false } : {}) })),
        } : prev);
        if (msg.toPhase === 'map') {
          setOptimisticMovesExhausted(false); setInboundEvents([]); setGiftCharge(0);
          onReturnedToMapRef.current?.();
        }
        break;
      case 'FIGHT_STARTED':
        setOptimisticMovesExhausted(false); setGiftCharge(0); setInboundEvents([]);
        setLastFightBreakdowns(msg.fight.breakdownByPlayer ?? {});
        if (msg.fight.timerSec > 0) bumpTimerSync(typeof msg.fight.timerRemainingMs === 'number' ? msg.fight.timerRemainingMs : msg.fight.timerSec * 1000);
        else setSharedTimerSync(null);
        setSnapshot(prev => {
          if (!prev) return prev;
          const activeIds = msg.fight.activeFighterIds?.length ? new Set(msg.fight.activeFighterIds) : null;
          return {
            ...prev, phase: 'fight', ...(msg.fight.levelId ? { adventureLevelId: msg.fight.levelId } : {}), fight: msg.fight,
            players: prev.players.map(p => ({ ...p, phaseReady: false, votedNodeId: null, caged: false, rescueProgress: 0, combo: 0, hearts: p.maxHearts, spectatingFight: activeIds ? !activeIds.has(p.playerId) : false })),
          };
        });
        launchFightIfActive(msg.fight, localPid, snap?.players.find(p => p.playerId === localPid));
        break;
      case 'WAVE_ADVANCED':
        setSnapshot(prev => prev?.fight ? {
          ...prev,
          fight: { ...prev.fight, waveIndex: msg.waveIndex, totalWaves: msg.totalWaves, foeName: msg.foeName, bossHp: msg.bossHp, bossMaxHp: msg.bossMaxHp, parryPhase: 'calm', parryByPlayer: {}, boardHasCounter: {}, fairnessStalled: false },
        } : prev);
        showNotice(`Wave ${msg.waveIndex + 1}/${msg.totalWaves}: ${msg.foeName}!`);
        break;
      case 'PLAYER_MOVES_EXHAUSTED_SYNC':
        if (msg.playerId === localPid) setOptimisticMovesExhausted(true);
        else showNotice(`${resolveActorName(msg.playerId)} used all moves — cheering you on!`);
        setSnapshot(prev => prev?.fight ? { ...prev, fight: { ...prev.fight, movesExhaustedByPlayer: { ...msg.movesExhaustedByPlayer } } } : prev);
        break;
      case 'FIGHT_ENDED': {
        const players = snapshotRef.current?.players ?? client?.getSnapshot()?.players ?? [];
        recordFinishedFightComparison(msg.fight, players, localPid);
        if (msg.fight.breakdownByPlayer) setLastFightBreakdowns(prev => ({ ...prev, ...msg.fight.breakdownByPlayer }));
        setOptimisticMovesExhausted(false);
        setSnapshot(prev => prev ? { ...prev, phase: msg.nextPhase, fight: msg.fight, phaseReady: {}, players: prev.players.map(p => ({ ...p, phaseReady: false, spectatingFight: false })) } : prev);
        break;
      }
    }
  }, [bumpTimerSync, clientRef, handleSharedServerMessage, launchFightIfActive, recordFinishedFightComparison, resolveActorName, setGiftCharge, setInboundEvents, setLastFightBreakdowns, setSharedTimerSync, setSnapshot, showNotice, snapshotRef]);

  const handleSnapshot = useCallback((nextSnap: CoopRoomSnapshot) => {
    setSnapshot(nextSnap); setRoomCode(nextSnap.code); setErrorMessage(null);
    const client = clientRef.current;
    const localPid = client?.getPlayerId() ?? '';
    if (localPid) {
      sessionStore.save({ roomCode: nextSnap.code, playerId: localPid, sessionToken: client?.getSessionToken() ?? null, fighter: fighterRef.current, savedAt: Date.now() }, { persistent: true });
    }
    if (nextSnap.fight && nextSnap.fight.outcome !== 'active' && localPid) recordFinishedFightComparison(nextSnap.fight, nextSnap.players, localPid);
    if (nextSnap.fight?.breakdownByPlayer) setLastFightBreakdowns(prev => ({ ...prev, ...nextSnap.fight!.breakdownByPlayer }));

    const localInfo = nextSnap.players.find(p => p.playerId === localPid);
    if (nextSnap.phase === 'fight' && nextSnap.fight?.outcome === 'active') {
      if (nextSnap.fight.timerSec > 0 && typeof nextSnap.fight.timerRemainingMs === 'number') bumpTimerSync(nextSnap.fight.timerRemainingMs);
      launchFightIfActive(nextSnap.fight, localPid, localInfo);
    } else if (nextSnap.phase === 'preview' && nextSnap.adventureLevelId && !localInfo?.spectatingFight) {
      const previewKey = `${nextSnap.adventureLevelId}:preview:${nextSnap.seq}`;
      if (lastPreviewedSelectionRef.current !== previewKey && (snapshotRef.current?.phase !== 'preview' || snapshotRef.current?.adventureLevelId !== nextSnap.adventureLevelId)) {
        lastPreviewedSelectionRef.current = previewKey;
        onHostSelectedLevelRef.current?.(nextSnap.adventureLevelId, true);
      }
    }
  }, [bumpTimerSync, clientRef, launchFightIfActive, recordFinishedFightComparison, setErrorMessage, setLastFightBreakdowns, setRoomCode, setSnapshot, snapshotRef]);

  const handleKickedByHost = useCallback((rawMessage?: string) => {
    const friendly = toFriendlyError(rawMessage, 'You were removed from the party by the host.');
    const code = snapshotRef.current?.code ?? clientRef.current?.getRoomCode() ?? null;
    sessionStore.clear(code);
    disposeClient();
    resetCoreState();
    setNotice(null);
    setOptimisticMovesExhausted(false);
    lastLaunchFightIdRef.current = null;
    lastPreviewedSelectionRef.current = null;
    lastLobbySyncHashRef.current = null;
    setErrorMessage(friendly);
    onKickedByHostRef.current?.(friendly);
  }, [clientRef, disposeClient, resetCoreState, setErrorMessage, setNotice, snapshotRef]);

  const ensureClient = useCallback((stored?: StoredCoopSessionBase | null): CoopClientLike => {
    if (clientRef.current) return clientRef.current;
    const client = clientFactoryRef.current({ serverUrl: initialCoopServer, playerId: stored?.playerId, name: playerNameRef.current, fighter: stored?.fighter ?? fighterRef.current, mode: 'adventure' });
    client.onSnapshot(handleSnapshot);
    client.onMessage(handleServerMessage);
    client.onStatusChange((status, detail) => {
      setClientStatus(status);
      if (status === 'error' && detail) setErrorMessage(toFriendlyError(detail));
      else if (status === 'connected') setErrorMessage(null);
    });
    client.onError(err => {
      if (err.code === 'KICKED_BY_HOST') {
        handleKickedByHost(err.message);
        return;
      }
      if (err.code === 'ROOM_NOT_FOUND' && !snapshotRef.current) {
        const failedCode = clientRef.current?.getRoomCode() ?? null;
        if (failedCode) sessionStore.clear(failedCode);
        disposeClient();
        setClientStatus('idle');
        setRoomCode(null);
        setErrorMessage(toFriendlyError(err.message, 'That co-op room was not found. Double-check the code or create a new room.'));
        return;
      }
      setErrorMessage(toFriendlyError(err.message));
    });
    clientRef.current = client;
    return client;
  }, [clientRef, disposeClient, handleKickedByHost, handleServerMessage, handleSnapshot, initialCoopServer, setClientStatus, setErrorMessage, setRoomCode, snapshotRef]);

  const createRoom = useCallback(async () => {
    if (creating) return;
    setErrorMessage(null); setCreating(true);
    try {
      disposeClient();
      const client = ensureClient(null);
      const created = await client.createAndJoin({ mode: 'adventure', name: playerNameRef.current, fighter: fighterRef.current });
      setRoomCode(created.code);
      sessionStore.save({ roomCode: created.code, playerId: client.getPlayerId(), sessionToken: client.getSessionToken(), fighter: fighterRef.current, savedAt: Date.now() }, { persistent: true });
    } catch (err) {
      setErrorMessage(toFriendlyError(err, 'Couldn’t create an Adventure Co-Op room. Please try again.'));
      setClientStatus('error');
    } finally { setCreating(false); }
  }, [creating, disposeClient, ensureClient, setClientStatus, setCreating, setErrorMessage, setRoomCode]);

  const joinRoom = useCallback((rawCode: string) => {
    const normalized = normalizeCoopRoomCode(rawCode);
    if (!normalized) { setErrorMessage('Enter a valid 4-character room code (no 0, 1, I, or O).'); return; }
    setErrorMessage(null);
    const stored = sessionStore.load(normalized);
    disposeClient();
    const client = ensureClient(stored);
    client.connect(normalized, { mode: 'adventure', playerId: stored?.playerId, sessionToken: stored?.sessionToken ?? undefined, name: playerNameRef.current, fighter: fighterRef.current, joinOnly: true });
  }, [disposeClient, ensureClient, setErrorMessage]);

  useEffect(() => {
    const normalized = normalizeCoopRoomCode(initialCoopCode);
    if (!normalized || autoJoinedCodeRef.current === normalized) return;
    autoJoinedCodeRef.current = normalized;
    joinRoom(normalized);
  }, [initialCoopCode, joinRoom]);

  const leaveRoom = useCallback(() => {
    const code = roomCode ?? snapshotRef.current?.code ?? null;
    try { clientRef.current?.leaveLobby?.(); } catch { /* ignore */ }
    sessionStore.clear(code); disposeClient(); resetCoreState(); setNotice(null); setOptimisticMovesExhausted(false);
    lastLaunchFightIdRef.current = null; lastPreviewedSelectionRef.current = null; lastLobbySyncHashRef.current = null;
  }, [clientRef, disposeClient, resetCoreState, roomCode, setNotice, snapshotRef]);

  const kickPlayer = useCallback((targetPlayerId: string) => {
    if (!targetPlayerId) return;
    clientRef.current?.kickPlayer?.(targetPlayerId);
  }, [clientRef]);

  const clearError = useCallback(() => { setErrorMessage(null); }, [setErrorMessage]);

  const reconnectRoom = useCallback(() => { clientRef.current?.reconnectNow?.(); }, [clientRef]);

  const syncFighterAndWardrobe = useCallback((fighter: CharacterName, nextWardrobe?: WardrobeLoadout) => {
    const client = clientRef.current;
    const snap = snapshotRef.current;
    if (!client || !snap) return;
    const localInfo = snap.players.find(p => p.playerId === client.getPlayerId());
    if (snap.phase === 'fight' && !localInfo?.spectatingFight) return;
    const resolved = nextWardrobe ?? getLocalWardrobeSafe(fighter);
    const wireWardrobe = resolved ? serializeLoadoutForCoop(resolved) : undefined;
    const hash = JSON.stringify({ fighter, wireWardrobe: wireWardrobe ?? null });
    if (lastLobbySyncHashRef.current === hash) return;
    lastLobbySyncHashRef.current = hash;
    client.updateLobby({ fighter, ...(wireWardrobe && Object.keys(wireWardrobe).length > 0 ? { wardrobe: wireWardrobe } : {}) });
  }, [clientRef, snapshotRef]);

  useEffect(() => {
    if (clientStatus !== 'connected' || !snapshot) return;
    const localInfo = snapshot.players.find(p => p.playerId === (clientRef.current?.getPlayerId() ?? ''));
    if (snapshot.phase === 'fight' && !localInfo?.spectatingFight) return;
    syncFighterAndWardrobe(selectedFighter, wardrobe ?? getLocalWardrobeSafe(selectedFighter));
  }, [clientStatus, selectedFighter, wardrobe, snapshot?.phase, snapshot?.code, syncFighterAndWardrobe]); // eslint-disable-line react-hooks/exhaustive-deps

  const localPid = clientRef.current?.getPlayerId() ?? '';
  const rawPlayers = useMemo(() => snapshot?.players ?? [], [snapshot?.players]);
  const displayNameMap = useMemo(() => disambiguateCoopPlayerNames(rawPlayers), [rawPlayers]);
  const phaseReadyByPlayer = useMemo<Readonly<Record<string, boolean>>>(() => snapshot?.phaseReady ?? {}, [snapshot?.phaseReady]);
  const movesExhaustedByPlayer = useMemo<Readonly<Record<string, boolean>>>(() => snapshot?.fight?.movesExhaustedByPlayer ?? {}, [snapshot?.fight?.movesExhaustedByPlayer]);

  const players = useMemo<AdventureCoopPlayerView[]>(() => rawPlayers.slice(0, COOP_MAX_PLAYERS).map(p => ({
    playerId: p.playerId, role: p.role, name: displayNameMap.get(p.playerId) ?? p.name, fighter: migrateCharacterName(p.fighter),
    ready: Boolean(p.ready), phaseReady: Boolean(phaseReadyByPlayer[p.playerId] ?? p.phaseReady),
    connected: Boolean(p.connected), hearts: p.hearts, maxHearts: p.maxHearts, caged: Boolean(p.caged),
    spectatingFight: Boolean(p.spectatingFight), movesExhausted: Boolean(movesExhaustedByPlayer[p.playerId]),
    ...(p.wardrobe ? { wardrobe: p.wardrobe } : {}),
  })), [rawPlayers, displayNameMap, phaseReadyByPlayer, movesExhaustedByPlayer]);

  const localPlayer = useMemo(() => players.find(p => p.playerId === localPid) ?? null, [players, localPid]);
  const allies = useMemo(() => players.filter(p => p.playerId !== localPid), [players, localPid]);
  const isHost = useMemo(() => {
    if (!localPlayer) return false;
    if (localPlayer.role === 'host') return true;
    return !players.some(p => p.role === 'host' && p.connected) && players.find(p => p.connected)?.playerId === localPlayer.playerId;
  }, [localPlayer, players]);

  const activeFight = snapshot?.fight ?? null;
  const spectatingFight = Boolean(localPlayer?.spectatingFight && snapshot?.phase === 'fight' && activeFight?.outcome === 'active');
  const localMovesExhausted = Boolean(optimisticMovesExhausted || (localPid && movesExhaustedByPlayer[localPid]));
  const connectedPlayers = useMemo(() => players.filter(p => p.connected), [players]);
  const connectedAllies = useMemo(() => allies.filter(p => p.connected), [allies]);
  const connectedCount = connectedPlayers.length;
  const partySize = useMemo(
    () => (snapshot?.phase === 'fight' && activeFight?.outcome === 'active' && activeFight.activeFighterIds?.length ? clampCoopPartySize(activeFight.activeFighterIds.length) : clampCoopPartySize(Math.max(1, connectedCount || players.length || 1))),
    [snapshot?.phase, activeFight, connectedCount, players.length],
  );
  const isPreviewPhase = snapshot?.phase === 'preview';
  const isGuestReady = useCallback((p: AdventureCoopPlayerView) => (isPreviewPhase ? p.phaseReady : p.ready), [isPreviewPhase]);
  const readyCount = useMemo(() => connectedPlayers.filter(p => (p.role === 'host' ? true : isGuestReady(p))).length, [connectedPlayers, isGuestReady]);
  const allGuestsReady = useMemo(() => connectedAllies.every(a => isGuestReady(a)), [connectedAllies, isGuestReady]);
  const connectionState = mapCoopConnectionStatus(clientStatus, creating);
  const isCoop = Boolean(roomCode || snapshot?.code);
  const canStartFight = Boolean(isCoop && isHost && connectionState === 'connected' && !spectatingFight && !(snapshot?.phase === 'fight' && activeFight?.outcome === 'active'));

  const toggleReady = useCallback(() => {
    const client = clientRef.current;
    const snap = snapshotRef.current;
    if (!client || !snap) return;
    const myPid = client.getPlayerId();
    const me = snap.players.find(p => p.playerId === myPid);
    if (!me) return;
    if (snap.phase === 'preview' && me.role !== 'host') { client.setPhaseReady(!Boolean(snap.phaseReady[myPid] ?? me.phaseReady)); return; }
    client.updateLobby({ ready: !me.ready });
  }, [clientRef, snapshotRef]);

  const selectLevel = useCallback((levelId: string, openPreview = true) => { clientRef.current?.selectAdventureLevel?.(levelId, { openPreview }); }, [clientRef]);
  const startFight = useCallback((level: LevelDef, opts?: { timerSec?: number; relief?: RunReliefOptions }) => {
    const client = clientRef.current;
    const snap = snapshotRef.current;
    if (!client || !snap) return;
    const connected = snap.players.filter(p => p.connected);
    const activeCount = clampCoopPartySize(Math.max(1, connected.length || snap.players.length));
    if (snap.phase === 'lobby') client.selectAdventureLevel?.(level.id, { openPreview: true });
    client.startFight(buildAdventureStartFightPayload(level, snap.code, activeCount, opts));
  }, [clientRef, snapshotRef]);
  const returnToMap = useCallback(() => { clientRef.current?.returnToAdventureMap?.(); }, [clientRef]);
  const leaveFight = useCallback(() => {
    setOptimisticMovesExhausted(false);
    setInboundEvents([]);
    setGiftCharge(0);
    clientRef.current?.leaveFight?.();
  }, [clientRef, setGiftCharge, setInboundEvents]);
  const reportMovesExhausted = useCallback((movesUsed?: number) => { setOptimisticMovesExhausted(true); clientRef.current?.reportMovesExhausted?.(movesUsed); }, [clientRef]);

  const submitFightBreakdown = useCallback((fightRun: RunState, level: LevelDef) => {
    const client = clientRef.current;
    const fightId = snapshotRef.current?.fight?.fightId;
    if (!client || !fightId) return;
    const myWardrobe = wardrobeRef.current ?? getLocalWardrobeSafe(fightRun.fighter);
    const breakdown = serializeFightDamageBreakdown(fightRun, {
      roundValues: true, maxSources: 12, maxPoints: 60, maxBeats: 8,
      wardrobe: myWardrobe ? serializeLoadoutForCoop(myWardrobe) : undefined,
    });
    const pid = client.getPlayerId();
    if (pid) setLastFightBreakdowns(prev => ({ ...prev, [pid]: breakdown }));
    client.submitFightBreakdown?.(fightId, breakdown);
    void level;
  }, [clientRef, setLastFightBreakdowns, snapshotRef]);

  const combatSession = useMemo<CoopCombatSession | undefined>(() => {
    if (!isCoop || !snapshot || spectatingFight || !activeLevel) return undefined;
    const rawFight = snapshot.fight;
    const fight = rawFight && (!rawFight.levelId || rawFight.levelId === activeLevel.id) ? rawFight : null;
    const scaled = scaleAdventureLevelForCoop(activeLevel, partySize, fight?.waveMaxHps);
    const waveIdx = fight?.waveIndex ?? 0;
    const totalWaves = Math.max(fight?.totalWaves ?? scaled.foes.length, scaled.foes.length);
    const fallbackMaxHp = fight?.waveMaxHps?.[waveIdx] ?? scaled.foes[waveIdx]?.hp ?? scaled.foes[0]?.hp ?? 100;
    const activeFighterSet = fight?.activeFighterIds?.length ? new Set(fight.activeFighterIds) : null;
    const activeAlliesRaw = rawPlayers.filter(p => p.playerId !== localPid && !p.spectatingFight && (!activeFighterSet || activeFighterSet.has(p.playerId)));

    return buildCoopCombatSession({
      clientRef, snapshotRef, fight, fallbackMaxHp, alliesRaw: activeAlliesRaw,
      localRaw: rawPlayers.find(p => p.playerId === localPid) ?? null, localPid,
      nameOf: p => displayNameMap.get(p.playerId) ?? p.name, multiAllyLabel: 'your party',
      giftCharge, setGiftCharge, connectionState, isHost, sharedTimerSync, inboundEvents,
      isTimedFight: Boolean(fight && fight.timerSec > 0), waveIndex: waveIdx, totalWaves,
      includeMovesExhausted: true, localMovesExhausted, onMovesExhausted: reportMovesExhausted,
      onCoopFightOutcome: (outcome, fightRun) => {
        const liveFight = snapshotRef.current?.fight;
        if (outcome === 'won' && fightRun.endReason === 'defeated') {
          if (liveFight?.outcome === 'active' && liveFight.bossHp > 0 && liveFight.waveIndex + 1 >= liveFight.totalWaves) {
            clientRef.current?.dealDamage({ amount: liveFight.bossHp, combo: fightRun.combo, waveIndex: liveFight.waveIndex });
          }
        } else if (outcome === 'lost' && liveFight?.outcome !== 'victory') {
          if (liveFight && liveFight.timerSec > 0 && fightRun.timeLeft !== null && fightRun.timeLeft <= 0) clientRef.current?.reportFightTimeout();
          else if (fightRun.movesLeft !== null && fightRun.movesLeft <= 0) { setOptimisticMovesExhausted(true); clientRef.current?.reportMovesExhausted?.(fightRun.manualMatches); }
        }
      },
    });
  }, [isCoop, snapshot, spectatingFight, activeLevel, partySize, rawPlayers, localPid, displayNameMap, giftCharge, setGiftCharge, connectionState, isHost, sharedTimerSync, inboundEvents, localMovesExhausted, reportMovesExhausted, clientRef, snapshotRef]);

  return {
    isCoop, isHost, roomCode: roomCode ?? snapshot?.code ?? null, connectionState, errorMessage, notice, snapshot,
    players, localPlayer, allies, selectedLevelId: snapshot?.adventureLevelId ?? snapshot?.fight?.levelId ?? null,
    spectatingFight, localMovesExhausted, movesExhaustedByPlayer, partySize, hpMultiplier: partySize,
    canStartFight, allGuestsReady, readyCount, connectedCount, activeFight, lastFightComparison, lastFightBreakdowns,
    combatSession, createRoom, joinRoom, leaveRoom, kickPlayer, clearError, reconnectRoom, toggleReady, selectLevel, startFight,
    returnToMap, leaveFight, syncFighterAndWardrobe, reportMovesExhausted, submitFightBreakdown,
  };
};
