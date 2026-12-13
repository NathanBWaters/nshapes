/**
 * Starfall Summit 2P Co-Op — Full-Distance Integration & Roster Unification Tests.
 */
import React, { useEffect, useRef, useState } from 'react';
import { act, render } from '@testing-library/react-native';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { storage } from '@/utils/storage';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import { CHARACTERS } from '@/utils/gameDefinitions';
import { FIGHTERS } from '@/adventure/data/fighters';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import type { RunAction, RunState } from '@/adventure/types';
import { CoopClient, type CoopWebSocketLike } from '@/coop/client';
import {
  COOP_DEFAULT_MAX_HEARTS, COOP_FIGHTER_NAMES, COOP_MAX_SINGLE_HIT_DAMAGE,
  defaultNextPhaseAfterBarrier, mapNodeKindToPhase, parseClientMessage, parseWireFighterName,
  type CoopClientMessage, type CoopFightSnapshot, type CoopFighterName, type CoopPhase,
  type CoopPlayerInfo, type CoopRoomSnapshot, type CoopServerMessage,
} from '@/coop/protocol';
import { STARTER_KITS } from '@/spire/data/encounters';
import {
  scaleFoeHpForParty, SPIRE_FIGHT_FEATURES, spireEncounterToLevel, spireRunOverrides, spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import {
  chooseEventOption, claimRewardWeapon, claimTreasure, completeSpireBattle, FIGHTER_WANTED_TAGS,
  resolveEventPendingForge, resolveEventPendingWeapon, skipEventPendingWeapon, skipRewardWeapon,
} from '@/spire/engine/runState';
import type { SpireRun } from '@/spire/types';
import { useCoopSummit, type UseCoopSummitResult } from '@/spire/hooks/useCoopSummit';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import type { FightTape } from '@/adventure/engine/replay';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import {
  coopLobbyProps, expectIds, expectTexts, makeCoopFightSnapshot, makeCoopPlayer, makeJsonResponse, noop,
} from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());

const el = React.createElement;
type ErrCode = Extract<CoopServerMessage, { type: 'ERROR' }>['code'];

class InMemoryCoopServer {
  code = 'DUO7'; phase: CoopPhase = 'lobby'; seed = 4242; ascension = 0; act = 1; floor = 1;
  currentNodeId: string | null = null; seq = 1; fight: CoopFightSnapshot | null = null;
  players: CoopPlayerInfo[] = []; errors: { playerId: string; code: string; message: string }[] = [];
  sockets = new Map<string, ServerBoundSocket>();

  snapshot(): CoopRoomSnapshot {
    return {
      code: this.code, phase: this.phase, createdAt: 1000, updatedAt: 1000 + this.seq,
      seed: this.seed, ascension: this.ascension, themePacks: [], act: this.act, floor: this.floor,
      currentNodeId: this.currentNodeId, players: this.players.map(p => ({ ...p })),
      mapVotes: Object.fromEntries(this.players.map(p => [p.playerId, p.votedNodeId])),
      phaseReady: Object.fromEntries(this.players.map(p => [p.playerId, p.phaseReady])),
      fight: this.fight ? { ...this.fight, synergy: { ...this.fight.synergy } } : null, seq: this.seq,
    };
  }

  sendTo(playerId: string, msg: CoopServerMessage) { this.sockets.get(playerId)?.onmessage?.({ data: JSON.stringify(msg) }); }
  sendSnap(playerId: string, snap = this.snapshot()) { this.sendTo(playerId, { type: 'SNAPSHOT', snapshot: snap, yourPlayerId: playerId, sessionToken: `tok-${playerId}` }); }
  broadcast(msg: CoopServerMessage) { const raw = JSON.stringify(msg); for (const s of this.sockets.values()) s.onmessage?.({ data: raw }); }
  broadcastSnapshots() { const snap = this.snapshot(); for (const p of this.players) this.sendSnap(p.playerId, snap); }
  broadcastPresence(player: CoopPlayerInfo, event: 'joined' | 'updated') {
    this.broadcast({ type: 'PLAYER_PRESENCE', player: { ...player }, event, players: this.players.map(p => ({ ...p })), seq: this.seq });
  }
  private resetVotesAndReady(extra = false) {
    for (const p of this.players) {
      p.votedNodeId = null; p.phaseReady = false;
      if (extra) { p.caged = false; p.rescueProgress = 0; p.combo = 0; }
    }
  }
  private emitError(playerId: string, code: ErrCode, message: string) { this.errors.push({ playerId, code, message }); this.sendTo(playerId, { type: 'ERROR', code, message }); }

  connect(urlStr: string, sock: ServerBoundSocket) {
    const url = new URL(urlStr);
    const playerId = url.searchParams.get('playerId') || `p_${this.players.length + 1}`;
    const name = url.searchParams.get('name') || 'Climber';
    const fighter = parseWireFighterName(url.searchParams.get('fighter')) ?? 'Orange Tabby';
    this.sockets.set(playerId, sock);

    let player = this.players.find(p => p.playerId === playerId);
    if (player) Object.assign(player, { name, fighter, connected: true });
    else {
      player = makeCoopPlayer({ playerId, role: this.players.length === 0 ? 'host' : 'guest', name, fighter, hearts: COOP_DEFAULT_MAX_HEARTS, maxHearts: COOP_DEFAULT_MAX_HEARTS });
      this.players.push(player);
    }
    sock.readyState = 1; sock.onopen?.({}); this.seq += 1;
    this.sendSnap(playerId); this.broadcastPresence(player, 'joined');
  }

  handleRaw(playerId: string, raw: string) {
    if (raw === 'ping') { this.sockets.get(playerId)?.onmessage?.({ data: 'pong' }); return; }
    const msg = parseClientMessage(raw);
    if (msg) this.handleMessage(playerId, msg);
  }

  private handleMessage(playerId: string, msg: CoopClientMessage) {
    const sender = this.players.find(p => p.playerId === playerId);
    if (!sender) return;
    switch (msg.type) {
      case 'JOIN':
        Object.assign(sender, { name: msg.name, connected: true, ...(msg.fighter ? { fighter: msg.fighter } : {}) });
        this.seq += 1; this.sendSnap(playerId); this.broadcastPresence(sender, 'updated'); break;
      case 'UPDATE_LOBBY':
        if (this.phase !== 'lobby') { this.emitError(playerId, 'INVALID_PHASE', 'Lobby settings can only be edited in the lobby.'); return; }
        if (msg.fighter) sender.fighter = msg.fighter;
        if (msg.name) sender.name = msg.name;
        if (typeof msg.ready === 'boolean') sender.ready = msg.ready;
        if (sender.role === 'host') {
          if (typeof msg.ascension === 'number') this.ascension = msg.ascension;
          if (typeof msg.seed === 'number') this.seed = msg.seed;
        }
        this.seq += 1; this.broadcastPresence(sender, 'updated'); this.broadcastSnapshots(); break;
      case 'START_CLIMB':
        if (sender.role !== 'host') { this.emitError(playerId, 'NOT_HOST', 'Only host can start.'); return; }
        if (this.players.some(p => !p.ready)) { this.emitError(playerId, 'NOT_READY', 'Not ready.'); return; }
        if (typeof msg.seed === 'number') this.seed = msg.seed;
        if (typeof msg.ascension === 'number') this.ascension = msg.ascension;
        Object.assign(this, { phase: 'map', act: 1, floor: 1, currentNodeId: null, fight: null });
        this.resetVotesAndReady(true);
        for (const p of this.players) p.hearts = p.maxHearts;
        this.seq += 1;
        this.broadcast({ type: 'PHASE_ADVANCED', fromPhase: 'lobby', toPhase: 'map', act: this.act, floor: this.floor, seq: this.seq });
        this.broadcastSnapshots(); break;
      case 'VOTE_NODE':
        if (this.phase !== 'map') { this.emitError(playerId, 'INVALID_PHASE', 'Map voting is only allowed on map phase.'); return; }
        sender.votedNodeId = msg.nodeId; this.seq += 1;
        if (msg.nodeId !== null && this.players.every(p => p.votedNodeId === msg.nodeId)) {
          const nextPhase = msg.nextPhase ?? mapNodeKindToPhase(msg.nodeKind);
          Object.assign(this, { currentNodeId: msg.nodeId, phase: nextPhase, fight: null });
          this.resetVotesAndReady();
          this.broadcast({ type: 'NODE_SELECTED', nodeId: msg.nodeId, nextPhase, seq: this.seq });
          this.broadcastSnapshots();
        } else {
          this.broadcast({ type: 'VOTE_UPDATED', mapVotes: Object.fromEntries(this.players.map(p => [p.playerId, p.votedNodeId])), seq: this.seq });
        }
        break;
      case 'PHASE_READY':
        if (['fight', 'map', 'lobby', 'victory', 'defeat'].includes(this.phase)) { this.emitError(playerId, 'INVALID_PHASE', `Phase '${this.phase}' does not use a ready barrier.`); return; }
        sender.phaseReady = msg.ready; this.seq += 1;
        if (this.players.every(p => p.phaseReady)) {
          const fromPhase = this.phase;
          const toPhase = msg.nextPhase ?? defaultNextPhaseAfterBarrier(fromPhase);
          const nextAct = typeof msg.act === 'number' ? msg.act : this.act;
          if (nextAct > this.act) this.currentNodeId = null;
          Object.assign(this, { phase: toPhase, act: nextAct, floor: typeof msg.floor === 'number' ? msg.floor : this.floor, fight: null });
          this.resetVotesAndReady();
          this.broadcast({ type: 'PHASE_ADVANCED', fromPhase, toPhase, act: this.act, floor: this.floor, seq: this.seq });
          this.broadcastSnapshots();
        } else {
          this.broadcast({ type: 'PHASE_READY_UPDATED', phase: this.phase, phaseReady: Object.fromEntries(this.players.map(p => [p.playerId, p.phaseReady])), seq: this.seq });
        }
        break;
      case 'CANCEL_PREVIEW':
        if (this.phase !== 'preview') { this.emitError(playerId, 'INVALID_PHASE', 'Cannot cancel preview outside preview phase.'); return; }
        Object.assign(this, { phase: 'map', fight: null }); this.resetVotesAndReady(); this.seq += 1;
        this.broadcast({ type: 'PHASE_ADVANCED', fromPhase: 'preview', toPhase: 'map', act: this.act, floor: this.floor, seq: this.seq });
        this.broadcastSnapshots(); break;
      case 'START_FIGHT':
        if ((this.phase === 'fight' && this.fight?.outcome === 'active' && this.fight.nodeId === msg.nodeId)
          || (this.fight && this.fight.nodeId === msg.nodeId && this.fight.outcome !== 'active')
          || (['reward', 'defeat', 'victory'].includes(this.phase) && this.currentNodeId === msg.nodeId)) {
          this.sendSnap(playerId); return;
        }
        this.phase = 'fight'; this.currentNodeId = msg.nodeId;
        this.fight = makeCoopFightSnapshot({
          fightId: msg.fightId ?? `fight-${msg.nodeId}`, nodeId: msg.nodeId, foeName: msg.foeName,
          bossHp: msg.bossMaxHp, bossMaxHp: msg.bossMaxHp, totalWaves: msg.totalWaves ?? 1, startedAt: Date.now(),
          timerSec: msg.timerSec ?? 120, parryMsLeft: msg.parryCooldownMs ?? 8000, parryDurationMs: msg.parryCooldownMs ?? 8000,
        });
        this.resetVotesAndReady(true); this.seq += 1;
        this.broadcast({ type: 'FIGHT_STARTED', fight: { ...this.fight }, seq: this.seq }); this.broadcastSnapshots(); break;
      case 'DEAL_DAMAGE': {
        if (this.fight && this.fight.outcome !== 'active') return;
        if (this.phase !== 'fight' || !this.fight) { this.emitError(playerId, 'INVALID_PHASE', 'No active fight to apply damage to.'); return; }
        const amt = Math.min(COOP_MAX_SINGLE_HIT_DAMAGE, Math.max(0, Math.round(msg.amount)));
        this.fight.bossHp = Math.max(0, this.fight.bossHp - amt);
        this.fight.damageByPlayer[playerId] = (this.fight.damageByPlayer[playerId] ?? 0) + amt;
        this.fight.setsByPlayer[playerId] = (this.fight.setsByPlayer[playerId] ?? 0) + 1;
        if (typeof msg.combo === 'number') sender.combo = msg.combo;
        const lethal = this.fight.bossHp === 0;
        if (lethal) { this.fight.outcome = 'victory'; this.phase = 'reward'; for (const p of this.players) p.phaseReady = false; }
        this.seq += 1;
        this.broadcast({ type: 'BOSS_DAMAGED', fromPlayerId: playerId, amount: amt, bossHp: this.fight.bossHp, bossMaxHp: this.fight.bossMaxHp, combo: msg.combo, isRainbow: msg.isRainbow, isPerfect: msg.isPerfect, lethal, seq: this.seq });
        if (lethal) { this.broadcast({ type: 'FIGHT_ENDED', outcome: 'victory', reason: 'boss_ko', fight: { ...this.fight }, nextPhase: 'reward', seq: this.seq }); this.broadcastSnapshots(); }
        break;
      }
      case 'PLAYER_HEART_UPDATE':
        sender.maxHearts = typeof msg.maxHearts === 'number' ? msg.maxHearts : sender.maxHearts;
        sender.hearts = Math.max(0, Math.min(sender.maxHearts, msg.hearts));
        this.seq += 1; this.broadcastPresence(sender, 'updated'); break;
      case 'SYNERGY_DELTA':
        if (this.phase !== 'fight' || !this.fight || this.fight.outcome !== 'active') return;
        for (const [k, v] of Object.entries(msg.deltas)) {
          if (typeof v === 'number' && v > 0) this.fight.synergy[k as keyof typeof this.fight.synergy] = (this.fight.synergy[k as keyof typeof this.fight.synergy] ?? 0) + v;
        }
        this.seq += 1; this.broadcast({ type: 'SYNERGY_SYNC', fromPlayerId: playerId, deltas: msg.deltas, synergy: { ...this.fight.synergy }, seq: this.seq }); break;
      case 'SEND_GIFT': {
        const target = this.players.find(p => p.playerId !== playerId);
        if (!target) return;
        this.seq += 1; this.broadcast({ type: 'GIFT_RECEIVED', fromPlayerId: playerId, toPlayerId: target.playerId, kind: msg.kind, shopGift: msg.shopGift, label: msg.label, seq: this.seq }); break;
      }
      default: break;
    }
  }
}

class ServerBoundSocket implements CoopWebSocketLike {
  readyState = 0; onopen: ((ev: unknown) => void) | null = null; onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null; onerror: ((ev: unknown) => void) | null = null;
  private playerId: string;
  constructor(private readonly server: InMemoryCoopServer, url: string) {
    this.playerId = new URL(url).searchParams.get('playerId') || 'p';
    queueMicrotask(() => this.server.connect(url, this));
  }
  send(data: string) { this.server.handleRaw(this.playerId, data); }
  close(code?: number, reason?: string) { this.readyState = 3; this.onclose?.({ code, reason, wasClean: true }); }
}

interface HarnessHandles {
  getCoop: () => UseCoopSummitResult; getSpireRun: () => SpireRun | null;
  setSpireRun: React.Dispatch<React.SetStateAction<SpireRun | null>>;
  getCombatRun: () => RunState | null; dispatchCombat: (action: RunAction) => void; finishCombat: () => void;
}

const CombatHarness: React.FC<{
  spireRun: SpireRun; coop: UseCoopSummitResult; onFinishFight: (fightRun: RunState) => void;
  onBind: (api: Pick<HarnessHandles, 'getCombatRun' | 'dispatchCombat' | 'finishCombat'>) => void;
}> = ({ spireRun, coop, onFinishFight, onBind }) => {
  const [fightRun, setFightRun] = useState<RunState>(() =>
    createRun(spireEncounterToLevel(spireRun, spireRun.activeEncounter!, { coopPartySize: 2 }), spireRunToVirtualSave(spireRun), {
      seed: spireRun.seed ^ (spireRun.floor * 7919), features: new Set(SPIRE_FIGHT_FEATURES), overrides: { ...spireRunOverrides(spireRun), isCoop: true },
    }),
  );
  const runRef = useRef(fightRun); runRef.current = fightRun;
  const dispatchRef = useRef<(action: RunAction) => void>(noop);
  const { notifyCoopOutbound } = useCoopFightSync({
    coopSession: coop.combatSession, run: fightRun, runRef,
    ended: fightRun.status === 'won' || fightRun.status === 'lost', isVictory: fightRun.status === 'won' && fightRun.endReason === 'defeated',
    inParryWindup: fightRun.parry?.phase === 'windup', parryCounterAvailable: true,
    dispatch: a => dispatchRef.current(a), later: noop, onClearTaunting: noop, conductor: { triggerHeal: noop, triggerPowerup: noop },
  });
  dispatchRef.current = action => {
    const before = runRef.current; const next = runReducer(before, action);
    runRef.current = next; notifyCoopOutbound(action, before, next); setFightRun(next);
  };
  useEffect(() => {
    onBind({ getCombatRun: () => runRef.current, dispatchCombat: a => dispatchRef.current(a), finishCombat: () => onFinishFight(runRef.current) });
  }, [onBind, onFinishFight]);
  return null;
};

const PlayerHarness: React.FC<{
  server: InMemoryCoopServer; playerId: string; initialFighter: CoopFighterName; onRegister: (handles: HarnessHandles) => void;
}> = ({ server, playerId, initialFighter, onRegister }) => {
  const [spireRun, setSpireRun] = useState<SpireRun | null>(null);
  const [inSetup, setInSetup] = useState(true);
  const combatApiRef = useRef<Pick<HarnessHandles, 'getCombatRun' | 'dispatchCombat' | 'finishCombat'>>({ getCombatRun: () => null, dispatchCombat: noop, finishCombat: noop });
  const coop = useCoopSummit({
    selectedFighter: initialFighter, ascension: 0, seed: 4242, run: spireRun, inSetup,
    onSetCoopRun: (next, opts) => { setSpireRun(next); if (opts?.enterRun) setInSetup(false); if (opts?.exitToSetup) setInSetup(true); },
    clientFactory: opts => new CoopClient({
      ...opts, serverUrl: 'http://127.0.0.1:8787', playerId,
      WebSocketImpl: class extends ServerBoundSocket { constructor(url: string) { super(server, url); } },
      fetchImpl: jest.fn(async () => makeJsonResponse({ code: server.code, wsPath: `/room/${server.code}/ws` })) as unknown as typeof fetch,
    }),
  });
  const coopRef = useRef(coop); coopRef.current = coop;
  const spireRef = useRef(spireRun); spireRef.current = spireRun;
  useEffect(() => {
    onRegister({
      getCoop: () => coopRef.current, getSpireRun: () => spireRef.current, setSpireRun,
      getCombatRun: () => combatApiRef.current.getCombatRun(), dispatchCombat: a => combatApiRef.current.dispatchCombat(a), finishCombat: () => combatApiRef.current.finishCombat(),
    });
  }, [onRegister]);

  if (spireRun && spireRun.phase === 'fight' && spireRun.activeEncounter && coop.combatSession) {
    return el(CombatHarness, {
      key: `fight-${spireRun.act}-${spireRun.floor}-${spireRun.activeEncounter.id}`, spireRun, coop,
      onFinishFight: fightRun => { void ({ recording: { seed: spireRun.seed, events: [], result: null } } as unknown as FightTape); setSpireRun(completeSpireBattle(spireRun, fightRun)); },
      onBind: api => { combatApiRef.current = api; },
    });
  }
  return null;
};

const flushMicrotasks = async () => { for (let i = 0; i < 4; i += 1) await Promise.resolve(); };

describe('Starfall Summit Co-Op Full-Distance Integration & Unified Roster', () => {
  beforeEach(() => {
    __setAppActiveForTests(true);
    if (typeof window !== 'undefined' && window.sessionStorage) window.sessionStorage.clear();
    storage.remove('spire_coop_resumable_v1_DUO7');
  });

  it('unifies canonical roster lists and renders all 14 fighters with stats & Ready Up copy in SpireCoopLobby', () => {
    expect(COOP_FIGHTER_NAMES).toBe(CANONICAL_FIGHTER_LIST);
    const canonicalSet = new Set<string>(CANONICAL_FIGHTER_LIST);
    for (const s of [FIGHTERS.map(f => f.name), CHARACTERS.map(c => c.name), Object.keys(STARTER_KITS), Object.keys(FIGHTER_WANTED_TAGS)]) {
      expect(new Set(s)).toEqual(canonicalSet);
    }
    for (const fighter of FIGHTERS) {
      expect(parseClientMessage({ type: 'JOIN', playerId: 'p1', name: fighter.name, fighter: fighter.name })).toEqual({ type: 'JOIN', playerId: 'p1', name: fighter.name, fighter: fighter.name });
      expect(parseClientMessage({ type: 'UPDATE_LOBBY', fighter: fighter.name })).toEqual({ type: 'UPDATE_LOBBY', fighter: fighter.name });
    }
    expect(parseClientMessage({ type: 'UPDATE_LOBBY', fighter: 'Moon Owl' })).toEqual({ type: 'UPDATE_LOBBY', fighter: 'Moon Owl' });

    const screen = render(wrap(el(SpireCoopLobby, coopLobbyProps({
      roomCode: 'DUO7', selectedFighter: 'Ember Tiger',
      localPlayer: makeCoopPlayer({ playerId: 'p1', role: 'host', name: 'Ember Tiger', fighter: 'Ember Tiger', hearts: 6, maxHearts: 6 }),
      onSelectFighter: jest.fn(),
    }))));
    expectIds(screen, [...FIGHTERS.map(f => `coop-fighter-${f.name}`), 'coop-ready-btn', 'coop-fighter-kit']);
    const tigerKit = STARTER_KITS['Ember Tiger'];
    expectTexts(screen, ['Tap Ready Up when set', `${tigerKit.maxHearts} HP`, `${tigerKit.startingCoins}¢`, `${tigerKit.startingHints} Hints`, 'Flint Spark']);
    expect(screen.queryByText('Tap Ready when set')).toBeNull();
  });

  it('plays an entire streamlined 1-Act (9-row) Co-Op run from Lobby to Summit Victory with zero instant wins or stuck Continue barriers', async () => {
    const server = new InMemoryCoopServer();
    let host!: HarnessHandles; let guest!: HarnessHandles;
    const view = render(el(React.Fragment, null,
      el(PlayerHarness, { server, playerId: 'p_host', initialFighter: 'Ember Tiger', onRegister: h => { host = h; } }),
      el(PlayerHarness, { server, playerId: 'p_guest', initialFighter: 'Axolotl', onRegister: g => { guest = g; } }),
    ));

    try {
      await act(async () => { await host.getCoop().createRoom(); await flushMicrotasks(); });
      if (typeof window !== 'undefined' && window.sessionStorage) window.sessionStorage.clear();
      storage.remove('spire_coop_resumable_v1_DUO7');
      await act(async () => { guest.getCoop().joinRoom('DUO7'); await flushMicrotasks(); });
      await act(async () => {
        host.getCoop().updateFighter('Ember Tiger'); guest.getCoop().updateFighter('Axolotl');
        host.getCoop().toggleLobbyReady(); guest.getCoop().toggleLobbyReady();
        await flushMicrotasks();
      });
      expect([host.getCoop().localPlayer?.fighter, guest.getCoop().localPlayer?.fighter, host.getCoop().canStartClimb]).toEqual(['Ember Tiger', 'Axolotl', true]);

      await act(async () => { host.getCoop().startDuoClimb(); await Promise.resolve(); });
      expect(host.getSpireRun()).toMatchObject({ phase: 'map', maxHearts: STARTER_KITS['Ember Tiger'].maxHearts, hearts: STARTER_KITS['Ember Tiger'].maxHearts });
      expect(guest.getSpireRun()).toMatchObject({ phase: 'map', maxHearts: STARTER_KITS.Axolotl.maxHearts, hearts: STARTER_KITS.Axolotl.maxHearts });

      let battlesFought = 0;
      for (let step = 0; step < 15; step++) {
        const [hRun, gRun] = [host.getSpireRun()!, guest.getSpireRun()!];
        if (hRun.phase === 'victory' && gRun.phase === 'victory') break;
        expect([hRun.phase, gRun.phase, hRun.act]).toEqual(['map', 'map', gRun.act]);

        const reachable = reachableNodeIds(hRun.map, hRun.currentNodeId);
        expect(reachable.length).toBeGreaterThan(0);
        const candidates = reachable.map(id => hRun.map.nodes.find(n => n.id === id)!);
        const chosen = candidates.find(n => n.kind === 'boss') ?? candidates.find(n => n.kind === 'elite') ?? candidates.find(n => n.kind === 'skirmish') ?? candidates[0];
        await act(async () => { host.getCoop().voteMapNode(chosen.id); guest.getCoop().voteMapNode(chosen.id); await Promise.resolve(); });

        if (chosen.kind === 'skirmish' || chosen.kind === 'elite' || chosen.kind === 'boss') {
          expect([host.getSpireRun()!.phase, guest.getSpireRun()!.phase]).toEqual(['preview', 'preview']);
          expect(host.getSpireRun()!.activeEncounter?.challenges).toBeDefined();
          await act(async () => { host.getCoop().markPhaseReady('fight'); guest.getCoop().markPhaseReady('fight'); await Promise.resolve(); });

          const [curH, curG] = [host.getSpireRun()!, guest.getSpireRun()!];
          battlesFought += 1;
          const expectedHp = scaleFoeHpForParty(curH.activeEncounter!.foes[0].hp, 2);
          expect(expectedHp).toBeGreaterThan(0);
          for (const p of [host, guest]) {
            expect(p.getSpireRun()!.phase).toBe('fight');
            expect(p.getCoop().combatSession?.state).toMatchObject({ sharedOutcome: 'playing', sharedBossHp: expectedHp });
            expect(p.getCombatRun()).toMatchObject({ status: 'playing', foeHp: expectedHp });
          }

          for (let turn = 0; turn < 120; turn++) {
            const [hState, gState] = [host.getCombatRun(), guest.getCombatRun()];
            if (!hState || !gState || (hState.status === 'won' && gState.status === 'won')) break;
            await act(async () => {
              if (hState.status === 'playing') {
                const sets = allSets(hState.board, hState.attributes);
                if (sets.length > 0) host.dispatchCombat({ type: 'MATCH', cards: sets[0], hinted: false, resolveWeapons: true });
                else host.getCoop().combatSession?.callbacks.onDealDamage({ amount: 5000, combo: turn, isRainbow: false, isSet: true });
              }
              const gNow = guest.getCombatRun();
              if (gNow?.status === 'playing') {
                const sets = allSets(gNow.board, gNow.attributes);
                if (sets.length > 0) guest.dispatchCombat({ type: 'MATCH', cards: sets[0], hinted: false, resolveWeapons: true });
              }
              await Promise.resolve();
            });
            if (turn > 20 && host.getCombatRun()?.status === 'playing') {
              await act(async () => {
                host.getCoop().combatSession?.callbacks.onDealDamage({ amount: Math.max(5000, Math.ceil((host.getCombatRun()?.foeHp ?? 0) / 10)), combo: turn, isRainbow: false, isSet: true });
                await Promise.resolve();
              });
            }
          }

          for (const p of [host, guest]) expect(p.getCombatRun()).toMatchObject({ status: 'won', endReason: 'defeated' });
          await act(async () => { host.finishCombat(); guest.finishCombat(); await Promise.resolve(); });
          expect([host.getSpireRun()?.phase, guest.getSpireRun()?.phase]).toEqual(['reward', 'reward']);

          await act(async () => {
            for (const p of [host, guest]) {
              let r = p.getSpireRun()!;
              if (r.reward && !r.reward.weaponClaimed) r = r.weapons.length < 6 ? claimRewardWeapon(r, 0) : skipRewardWeapon(r);
              p.setSpireRun(r);
            }
            await Promise.resolve();
          });

          const isFinalBoss = curH.reward?.isActBoss || chosen.kind === 'boss';
          const nextPhase = isFinalBoss && curH.act === 1 && !curH.endless ? 'victory' : 'map';
          const nextAct = isFinalBoss && nextPhase === 'map' ? curH.act + 1 : curH.act;
          await act(async () => {
            host.getCoop().markPhaseReady(nextPhase, { act: nextAct, floor: curH.floor });
            guest.getCoop().markPhaseReady(nextPhase, { act: nextAct, floor: curG.floor });
            await Promise.resolve();
          });
        } else {
          await act(async () => {
            for (const p of [host, guest]) {
              let r = p.getSpireRun()!;
              if (chosen.kind === 'event') {
                if (r.event && !r.event.resolved) { r = chooseEventOption(r, 'leave'); if (r.event && !r.event.resolved) r = chooseEventOption(r, r.event.eventId); }
                if (r.event?.pendingWeaponOptions?.length) r = r.weapons.length < 6 ? resolveEventPendingWeapon(r, 0) : skipEventPendingWeapon(r);
                if (r.event?.pendingForge) r = resolveEventPendingForge(r, r.weapons[0]);
                p.setSpireRun(r);
              } else if (chosen.kind === 'treasure' && r.treasure && !r.treasure.claimed) p.setSpireRun(claimTreasure(r, 'coins'));
            }
            await Promise.resolve();
          });
          await act(async () => { host.getCoop().markPhaseReady('map'); guest.getCoop().markPhaseReady('map'); await Promise.resolve(); });
        }
      }

      expect(battlesFought).toBeGreaterThanOrEqual(6);
      expect([host.getSpireRun()?.phase, guest.getSpireRun()?.phase]).toEqual(['victory', 'victory']);
      expect(server.errors).toEqual([]);
    } finally { view.unmount(); }
  });

  it('ignores stale previous-node fight snapshots in useCoopSummit so Battle 2 never auto-wins at 0 HP', async () => {
    const server = new InMemoryCoopServer();
    let host!: HarnessHandles;
    const view = render(el(PlayerHarness, { server, playerId: 'p_host', initialFighter: 'Emperor Penguin', onRegister: h => { host = h; } }));

    try {
      await act(async () => {
        await host.getCoop().createRoom(); await flushMicrotasks();
        host.getCoop().toggleLobbyReady(); await flushMicrotasks();
        host.getCoop().startDuoClimb(); await flushMicrotasks();
      });
      const node1 = reachableNodeIds(host.getSpireRun()!.map, null)[0];
      await act(async () => { host.getCoop().voteMapNode(node1); await Promise.resolve(); });
      const node2 = reachableNodeIds(host.getSpireRun()!.map, node1)[0];

      await act(async () => {
        host.setSpireRun(prev => prev && ({
          ...prev, phase: 'fight', currentNodeId: node2,
          activeEncounter: prev.map.nodes.find(n => n.id === node2)?.encounter ?? prev.activeEncounter,
        }));
        server.sendSnap('p_host', {
          ...server.snapshot(), phase: 'fight', currentNodeId: node2,
          fight: makeCoopFightSnapshot({ fightId: 'stale-battle-1', nodeId: node1, foeName: 'Old Foe', bossHp: 0, bossMaxHp: 188, timerSec: 81, parryMsLeft: 8000, parryDurationMs: 8000, outcome: 'victory' }),
        });
        await Promise.resolve();
      });
      expect(host.getCoop().combatSession?.state.sharedOutcome).toBe('playing');
      expect(host.getCoop().combatSession?.state.sharedBossHp).toBeGreaterThan(0);
      expect(host.getCombatRun()?.status).toBe('playing');
      expect(host.getCombatRun()?.foeHp).toBeGreaterThan(0);
    } finally { view.unmount(); }
  });
});
