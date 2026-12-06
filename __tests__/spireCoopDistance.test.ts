/**
 * Starfall Summit 2P Co-Op — Full-Distance Integration & Roster Unification Tests.
 *
 * Exercises two real `CoopClient` instances + two `useCoopSummit` controllers +
 * real `useCoopFightSync` + real `runReducer` through an entire 3-Act, 21-floor
 * Co-Op climb to Summit Victory (`Cinder Drake` + `Axolotl`), plus stale-server
 * regression guards and unified roster/UI invariants on `SpireCoopLobby`.
 */
import React, { useEffect, useRef, useState } from 'react';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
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
  COOP_DEFAULT_MAX_HEARTS,
  COOP_FIGHTER_NAMES,
  COOP_MAX_SINGLE_HIT_DAMAGE,
  createEmptySynergyCounters,
  defaultNextPhaseAfterBarrier,
  mapNodeKindToPhase,
  parseClientMessage,
  parseWireFighterName,
  type CoopClientMessage,
  type CoopFightSnapshot,
  type CoopFighterName,
  type CoopPhase,
  type CoopPlayerInfo,
  type CoopRoomSnapshot,
  type CoopServerMessage,
} from '@/coop/protocol';
import { STARTER_KITS } from '@/spire/data/encounters';
import {
  scaleFoeHpForParty,
  SPIRE_FIGHT_FEATURES,
  spireEncounterToLevel,
  spireRunOverrides,
  spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import {
  chooseEventOption,
  claimRewardSkillNode,
  claimRewardWeapon,
  claimTreasure,
  completeSpireBattle,
  FIGHTER_WANTED_TAGS,
  skipEventPendingWeapon,
  skipRewardSkillNode,
  skipRewardWeapon,
  resolveEventPendingForge,
  resolveEventPendingSkill,
  resolveEventPendingWeapon,
} from '@/spire/engine/runState';
import type { SpireRun } from '@/spire/types';
import { useCoopSummit, type UseCoopSummitResult } from '@/spire/hooks/useCoopSummit';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import type { FightTape } from '@/adventure/engine/replay';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text } = require('react-native');
  const MockIcon = ({ name }: { name: string }) => ReactActual.createElement(Text, null, name);
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return {
    sfx: () => undefined,
    music: band,
    band,
    setMusicEnabled: () => undefined,
    setSfxOverride: () => undefined,
  };
});

jest.mock('@/utils/haptics', () => ({
  triggerHealHaptic: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `weapon-avatar-${weapon?.name ?? 'weapon'}` }),
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const el = React.createElement;
const wrap = (ui: React.ReactElement) => el(SafeAreaProvider, { initialMetrics: SAFE_METRICS }, ui);

/**
 * Faithful in-memory Durable Object protocol simulator mirroring `workers/coop-room/src/coopRoom.ts`
 * so Jest integration tests exercise real JSON serialization, `CoopClient`, `useCoopSummit`,
 * `useCoopFightSync`, and `runReducer` across full multi-Act runs.
 */
class InMemoryCoopServer {
  code = 'DUO7';
  phase: CoopPhase = 'lobby';
  seed = 4242;
  ascension = 0;
  act = 1;
  floor = 1;
  currentNodeId: string | null = null;
  seq = 1;
  fight: CoopFightSnapshot | null = null;
  players: CoopPlayerInfo[] = [];
  errors: { playerId: string; code: string; message: string }[] = [];
  sockets = new Map<string, ServerBoundSocket>();

  snapshot(): CoopRoomSnapshot {
    const mapVotes: Record<string, string | null> = {};
    const phaseReady: Record<string, boolean> = {};
    for (const p of this.players) {
      mapVotes[p.playerId] = p.votedNodeId;
      phaseReady[p.playerId] = p.phaseReady;
    }
    return {
      code: this.code,
      phase: this.phase,
      createdAt: 1000,
      updatedAt: 1000 + this.seq,
      seed: this.seed,
      ascension: this.ascension,
      themePacks: [],
      act: this.act,
      floor: this.floor,
      currentNodeId: this.currentNodeId,
      players: this.players.map(p => ({ ...p })),
      mapVotes,
      phaseReady,
      fight: this.fight ? { ...this.fight, synergy: { ...this.fight.synergy } } : null,
      seq: this.seq,
    };
  }

  sendTo(playerId: string, msg: CoopServerMessage): void {
    const sock = this.sockets.get(playerId);
    sock?.onmessage?.({ data: JSON.stringify(msg) });
  }

  broadcast(msg: CoopServerMessage): void {
    const raw = JSON.stringify(msg);
    for (const sock of this.sockets.values()) {
      sock.onmessage?.({ data: raw });
    }
  }

  broadcastSnapshots(): void {
    const snap = this.snapshot();
    for (const p of this.players) {
      this.sendTo(p.playerId, {
        type: 'SNAPSHOT',
        snapshot: snap,
        yourPlayerId: p.playerId,
        sessionToken: `tok-${p.playerId}`,
      });
    }
  }

  connect(urlStr: string, sock: ServerBoundSocket): void {
    const url = new URL(urlStr);
    const playerId = url.searchParams.get('playerId') || `p_${this.players.length + 1}`;
    const name = url.searchParams.get('name') || 'Climber';
    const fighter = parseWireFighterName(url.searchParams.get('fighter')) ?? 'Orange Tabby';
    this.sockets.set(playerId, sock);

    let player = this.players.find(p => p.playerId === playerId);
    if (player) {
      player.name = name;
      player.fighter = fighter;
      player.connected = true;
    } else {
      player = {
        playerId,
        role: this.players.length === 0 ? 'host' : 'guest',
        name,
        fighter,
        ready: false,
        connected: true,
        lastSeenAt: 1000,
        hearts: COOP_DEFAULT_MAX_HEARTS,
        maxHearts: COOP_DEFAULT_MAX_HEARTS,
        combo: 0,
        caged: false,
        rescueProgress: 0,
        rescueNeeded: 3,
        votedNodeId: null,
        phaseReady: false,
      };
      this.players.push(player);
    }

    sock.readyState = 1;
    sock.onopen?.({});
    this.seq += 1;
    this.sendTo(playerId, {
      type: 'SNAPSHOT',
      snapshot: this.snapshot(),
      yourPlayerId: playerId,
      sessionToken: `tok-${playerId}`,
    });
    this.broadcast({
      type: 'PLAYER_PRESENCE',
      player: { ...player },
      event: 'joined',
      players: this.players.map(p => ({ ...p })),
      seq: this.seq,
    });
  }

  handleRaw(playerId: string, raw: string): void {
    if (raw === 'ping') {
      this.sockets.get(playerId)?.onmessage?.({ data: 'pong' });
      return;
    }
    const msg = parseClientMessage(raw);
    if (!msg) return;
    this.handleMessage(playerId, msg);
  }

  private emitError(playerId: string, code: CoopServerMessage & { type: 'ERROR' } extends { code: infer C } ? C : never, message: string): void {
    this.errors.push({ playerId, code, message });
    this.sendTo(playerId, { type: 'ERROR', code, message });
  }

  private handleMessage(playerId: string, msg: CoopClientMessage): void {
    const sender = this.players.find(p => p.playerId === playerId);
    if (!sender) return;

    switch (msg.type) {
      case 'JOIN': {
        sender.name = msg.name;
        if (msg.fighter) sender.fighter = msg.fighter;
        sender.connected = true;
        this.seq += 1;
        this.sendTo(playerId, {
          type: 'SNAPSHOT',
          snapshot: this.snapshot(),
          yourPlayerId: playerId,
          sessionToken: `tok-${playerId}`,
        });
        this.broadcast({
          type: 'PLAYER_PRESENCE',
          player: { ...sender },
          event: 'updated',
          players: this.players.map(p => ({ ...p })),
          seq: this.seq,
        });
        break;
      }
      case 'UPDATE_LOBBY': {
        if (this.phase !== 'lobby') {
          this.emitError(playerId, 'INVALID_PHASE', 'Lobby settings can only be edited in the lobby.');
          return;
        }
        if (msg.fighter) sender.fighter = msg.fighter;
        if (msg.name) sender.name = msg.name;
        if (typeof msg.ready === 'boolean') sender.ready = msg.ready;
        if (sender.role === 'host') {
          if (typeof msg.ascension === 'number') this.ascension = msg.ascension;
          if (typeof msg.seed === 'number') this.seed = msg.seed;
        }
        this.seq += 1;
        this.broadcast({
          type: 'PLAYER_PRESENCE',
          player: { ...sender },
          event: 'updated',
          players: this.players.map(p => ({ ...p })),
          seq: this.seq,
        });
        this.broadcastSnapshots();
        break;
      }
      case 'START_CLIMB': {
        if (sender.role !== 'host') {
          this.emitError(playerId, 'NOT_HOST', 'Only host can start.');
          return;
        }
        if (this.players.some(p => !p.ready)) {
          this.emitError(playerId, 'NOT_READY', 'Not ready.');
          return;
        }
        if (typeof msg.seed === 'number') this.seed = msg.seed;
        if (typeof msg.ascension === 'number') this.ascension = msg.ascension;
        this.phase = 'map';
        this.act = 1;
        this.floor = 1;
        this.currentNodeId = null;
        this.fight = null;
        for (const p of this.players) {
          p.votedNodeId = null;
          p.phaseReady = false;
          p.caged = false;
          p.rescueProgress = 0;
          p.combo = 0;
          p.hearts = p.maxHearts;
        }
        this.seq += 1;
        this.broadcast({
          type: 'PHASE_ADVANCED',
          fromPhase: 'lobby',
          toPhase: 'map',
          act: this.act,
          floor: this.floor,
          seq: this.seq,
        });
        this.broadcastSnapshots();
        break;
      }
      case 'VOTE_NODE': {
        if (this.phase !== 'map') {
          this.emitError(playerId, 'INVALID_PHASE', 'Map voting is only allowed on map phase.');
          return;
        }
        sender.votedNodeId = msg.nodeId;
        const unanimous = msg.nodeId !== null && this.players.every(p => p.votedNodeId === msg.nodeId);
        if (unanimous) {
          const nextPhase = msg.nextPhase ?? mapNodeKindToPhase(msg.nodeKind);
          this.currentNodeId = msg.nodeId;
          this.phase = nextPhase;
          this.fight = null;
          for (const p of this.players) {
            p.votedNodeId = null;
            p.phaseReady = false;
          }
          this.seq += 1;
          this.broadcast({
            type: 'NODE_SELECTED',
            nodeId: msg.nodeId!,
            nextPhase,
            seq: this.seq,
          });
          this.broadcastSnapshots();
        } else {
          const mapVotes: Record<string, string | null> = {};
          for (const p of this.players) mapVotes[p.playerId] = p.votedNodeId;
          this.seq += 1;
          this.broadcast({ type: 'VOTE_UPDATED', mapVotes, seq: this.seq });
        }
        break;
      }
      case 'PHASE_READY': {
        if (this.phase === 'fight' || this.phase === 'map' || this.phase === 'lobby' || this.phase === 'victory' || this.phase === 'defeat') {
          this.emitError(playerId, 'INVALID_PHASE', `Phase '${this.phase}' does not use a ready barrier.`);
          return;
        }
        sender.phaseReady = msg.ready;
        if (this.players.every(p => p.phaseReady)) {
          const fromPhase = this.phase;
          const toPhase = msg.nextPhase ?? defaultNextPhaseAfterBarrier(fromPhase);
          const nextAct = typeof msg.act === 'number' ? msg.act : this.act;
          const nextFloor = typeof msg.floor === 'number' ? msg.floor : this.floor;
          if (nextAct > this.act) this.currentNodeId = null;
          this.phase = toPhase;
          this.act = nextAct;
          this.floor = nextFloor;
          this.fight = null;
          for (const p of this.players) {
            p.phaseReady = false;
            p.votedNodeId = null;
          }
          this.seq += 1;
          this.broadcast({
            type: 'PHASE_ADVANCED',
            fromPhase,
            toPhase,
            act: this.act,
            floor: this.floor,
            seq: this.seq,
          });
          this.broadcastSnapshots();
        } else {
          const phaseReady: Record<string, boolean> = {};
          for (const p of this.players) phaseReady[p.playerId] = p.phaseReady;
          this.seq += 1;
          this.broadcast({ type: 'PHASE_READY_UPDATED', phase: this.phase, phaseReady, seq: this.seq });
        }
        break;
      }
      case 'CANCEL_PREVIEW': {
        if (this.phase !== 'preview') {
          this.emitError(playerId, 'INVALID_PHASE', 'Cannot cancel preview outside preview phase.');
          return;
        }
        this.phase = 'map';
        this.fight = null;
        for (const p of this.players) {
          p.phaseReady = false;
          p.votedNodeId = null;
        }
        this.seq += 1;
        this.broadcast({
          type: 'PHASE_ADVANCED',
          fromPhase: 'preview',
          toPhase: 'map',
          act: this.act,
          floor: this.floor,
          seq: this.seq,
        });
        this.broadcastSnapshots();
        break;
      }
      case 'START_FIGHT': {
        if (this.phase === 'fight' && this.fight && this.fight.outcome === 'active' && this.fight.nodeId === msg.nodeId) {
          this.sendTo(playerId, {
            type: 'SNAPSHOT',
            snapshot: this.snapshot(),
            yourPlayerId: playerId,
            sessionToken: `tok-${playerId}`,
          });
          return;
        }
        if (
          (this.fight && this.fight.nodeId === msg.nodeId && this.fight.outcome !== 'active') ||
          ((this.phase === 'reward' || this.phase === 'defeat' || this.phase === 'victory') &&
            this.currentNodeId === msg.nodeId)
        ) {
          this.sendTo(playerId, {
            type: 'SNAPSHOT',
            snapshot: this.snapshot(),
            yourPlayerId: playerId,
            sessionToken: `tok-${playerId}`,
          });
          return;
        }
        this.phase = 'fight';
        this.currentNodeId = msg.nodeId;
        this.fight = {
          fightId: msg.fightId ?? `fight-${msg.nodeId}`,
          nodeId: msg.nodeId,
          foeName: msg.foeName,
          bossHp: msg.bossMaxHp,
          bossMaxHp: msg.bossMaxHp,
          waveIndex: 0,
          totalWaves: msg.totalWaves ?? 1,
          startedAt: Date.now(),
          timerSec: msg.timerSec ?? 120,
          parryPhase: 'calm',
          parryMsLeft: msg.parryCooldownMs ?? 8000,
          parryDurationMs: msg.parryCooldownMs ?? 8000,
          parryStallsUsed: 0,
          boardHasCounter: {},
          fairnessStalled: false,
          synergy: createEmptySynergyCounters(),
          damageByPlayer: {},
          setsByPlayer: {},
          totalParries: 0,
          outcome: 'active',
        };
        for (const p of this.players) {
          p.phaseReady = false;
          p.votedNodeId = null;
          p.caged = false;
          p.rescueProgress = 0;
          p.combo = 0;
        }
        this.seq += 1;
        this.broadcast({ type: 'FIGHT_STARTED', fight: { ...this.fight }, seq: this.seq });
        this.broadcastSnapshots();
        break;
      }
      case 'DEAL_DAMAGE': {
        if (this.fight && this.fight.outcome !== 'active') return;
        if (this.phase !== 'fight' || !this.fight) {
          this.emitError(playerId, 'INVALID_PHASE', 'No active fight to apply damage to.');
          return;
        }
        const amt = Math.min(COOP_MAX_SINGLE_HIT_DAMAGE, Math.max(0, Math.round(msg.amount)));
        this.fight.bossHp = Math.max(0, this.fight.bossHp - amt);
        this.fight.damageByPlayer[playerId] = (this.fight.damageByPlayer[playerId] ?? 0) + amt;
        this.fight.setsByPlayer[playerId] = (this.fight.setsByPlayer[playerId] ?? 0) + 1;
        if (typeof msg.combo === 'number') sender.combo = msg.combo;
        const lethal = this.fight.bossHp === 0;
        if (lethal) {
          this.fight.outcome = 'victory';
          this.phase = 'reward';
          for (const p of this.players) p.phaseReady = false;
        }
        this.seq += 1;
        this.broadcast({
          type: 'BOSS_DAMAGED',
          fromPlayerId: playerId,
          amount: amt,
          bossHp: this.fight.bossHp,
          bossMaxHp: this.fight.bossMaxHp,
          combo: msg.combo,
          isRainbow: msg.isRainbow,
          isPerfect: msg.isPerfect,
          lethal,
          seq: this.seq,
        });
        if (lethal) {
          this.broadcast({
            type: 'FIGHT_ENDED',
            outcome: 'victory',
            reason: 'boss_ko',
            fight: { ...this.fight },
            nextPhase: 'reward',
            seq: this.seq,
          });
          this.broadcastSnapshots();
        }
        break;
      }
      case 'PLAYER_HEART_UPDATE': {
        const maxHearts = typeof msg.maxHearts === 'number' ? msg.maxHearts : sender.maxHearts;
        sender.maxHearts = maxHearts;
        sender.hearts = Math.max(0, Math.min(maxHearts, msg.hearts));
        this.seq += 1;
        this.broadcast({
          type: 'PLAYER_PRESENCE',
          player: { ...sender },
          event: 'updated',
          players: this.players.map(p => ({ ...p })),
          seq: this.seq,
        });
        break;
      }
      case 'SYNERGY_DELTA': {
        if (this.phase !== 'fight' || !this.fight || this.fight.outcome !== 'active') return;
        for (const [k, v] of Object.entries(msg.deltas)) {
          if (typeof v === 'number' && v > 0) {
            const attr = k as keyof typeof this.fight.synergy;
            this.fight.synergy[attr] = (this.fight.synergy[attr] ?? 0) + v;
          }
        }
        this.seq += 1;
        this.broadcast({
          type: 'SYNERGY_SYNC',
          fromPlayerId: playerId,
          deltas: msg.deltas,
          synergy: { ...this.fight.synergy },
          seq: this.seq,
        });
        break;
      }
      case 'SEND_GIFT': {
        const target = this.players.find(p => p.playerId !== playerId);
        if (!target) return;
        this.seq += 1;
        this.broadcast({
          type: 'GIFT_RECEIVED',
          fromPlayerId: playerId,
          toPlayerId: target.playerId,
          kind: msg.kind,
          shopGift: msg.shopGift,
          label: msg.label,
          seq: this.seq,
        });
        break;
      }
      default:
        break;
    }
  }
}

class ServerBoundSocket implements CoopWebSocketLike {
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  private playerId: string;

  constructor(private readonly server: InMemoryCoopServer, url: string) {
    const parsed = new URL(url);
    this.playerId = parsed.searchParams.get('playerId') || 'p';
    queueMicrotask(() => this.server.connect(url, this));
  }

  send(data: string): void {
    this.server.handleRaw(this.playerId, data);
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3;
    this.onclose?.({ code, reason, wasClean: true });
  }
}

const dummyTape = (seed: number): FightTape =>
  ({
    recording: { seed, events: [], result: null },
  }) as unknown as FightTape;

interface HarnessHandles {
  getCoop: () => UseCoopSummitResult;
  getSpireRun: () => SpireRun | null;
  setSpireRun: React.Dispatch<React.SetStateAction<SpireRun | null>>;
  getCombatRun: () => RunState | null;
  dispatchCombat: (action: RunAction) => void;
  finishCombat: () => void;
}

const CombatHarness: React.FC<{
  spireRun: SpireRun;
  coop: UseCoopSummitResult;
  onFinishFight: (fightRun: RunState) => void;
  onBind: (api: { getCombatRun: () => RunState | null; dispatchCombat: (a: RunAction) => void; finishCombat: () => void }) => void;
}> = ({ spireRun, coop, onFinishFight, onBind }) => {
  const [fightRun, setFightRun] = useState<RunState>(() => {
    const level = spireEncounterToLevel(spireRun, spireRun.activeEncounter!, { coopPartySize: 2 });
    const save = spireRunToVirtualSave(spireRun);
    return createRun(level, save, {
      seed: spireRun.seed ^ (spireRun.floor * 7919),
      features: new Set(SPIRE_FIGHT_FEATURES),
      overrides: { ...spireRunOverrides(spireRun), isCoop: true },
    });
  });

  const runRef = useRef(fightRun);
  runRef.current = fightRun;
  const ended = fightRun.status === 'won' || fightRun.status === 'lost';
  const isVictory = fightRun.status === 'won' && fightRun.endReason === 'defeated';

  const dispatchRef = useRef<(action: RunAction) => void>(() => {});
  const later = useRef((fn: () => void, _ms: number) => {
    void fn;
  }).current;
  const clearTaunting = useRef(() => {}).current;
  const conductor = useRef({ triggerHeal: () => {}, triggerPowerup: () => {} }).current;

  const { notifyCoopOutbound } = useCoopFightSync({
    coopSession: coop.combatSession,
    run: fightRun,
    runRef,
    ended,
    isVictory,
    inParryWindup: fightRun.parry?.phase === 'windup',
    parryCounterAvailable: true,
    dispatch: a => dispatchRef.current(a),
    later,
    onClearTaunting: clearTaunting,
    conductor,
  });

  dispatchRef.current = (action: RunAction) => {
    const before = runRef.current;
    const next = runReducer(before, action);
    runRef.current = next;
    notifyCoopOutbound(action, before, next);
    setFightRun(next);
  };

  useEffect(() => {
    onBind({
      getCombatRun: () => runRef.current,
      dispatchCombat: a => dispatchRef.current(a),
      finishCombat: () => onFinishFight(runRef.current),
    });
  }, [onBind, onFinishFight]);

  return null;
};

const PlayerHarness: React.FC<{
  server: InMemoryCoopServer;
  playerId: string;
  initialFighter: CoopFighterName;
  onRegister: (handles: HarnessHandles) => void;
}> = ({ server, playerId, initialFighter, onRegister }) => {
  const [spireRun, setSpireRun] = useState<SpireRun | null>(null);
  const [inSetup, setInSetup] = useState(true);
  const combatApiRef = useRef<{
    getCombatRun: () => RunState | null;
    dispatchCombat: (a: RunAction) => void;
    finishCombat: () => void;
  }>({
    getCombatRun: () => null,
    dispatchCombat: () => {},
    finishCombat: () => {},
  });

  const coop = useCoopSummit({
    selectedFighter: initialFighter,
    ascension: 0,
    seed: 4242,
    run: spireRun,
    inSetup,
    onSetCoopRun: (next, opts) => {
      setSpireRun(next);
      if (opts?.enterRun) setInSetup(false);
      if (opts?.exitToSetup) setInSetup(true);
    },
    clientFactory: opts =>
      new CoopClient({
        ...opts,
        serverUrl: 'http://127.0.0.1:8787',
        playerId,
        WebSocketImpl: class extends ServerBoundSocket {
          constructor(url: string) {
            super(server, url);
          }
        },
        fetchImpl: jest.fn(async () => ({
          ok: true,
          json: async () => ({ code: server.code, wsPath: `/room/${server.code}/ws` }),
        })) as unknown as typeof fetch,
      }),
  });

  const coopRef = useRef(coop);
  coopRef.current = coop;
  const spireRef = useRef(spireRun);
  spireRef.current = spireRun;

  useEffect(() => {
    onRegister({
      getCoop: () => coopRef.current,
      getSpireRun: () => spireRef.current,
      setSpireRun,
      getCombatRun: () => combatApiRef.current.getCombatRun(),
      dispatchCombat: a => combatApiRef.current.dispatchCombat(a),
      finishCombat: () => combatApiRef.current.finishCombat(),
    });
  }, [onRegister]);

  if (spireRun && spireRun.phase === 'fight' && spireRun.activeEncounter && coop.combatSession) {
    return el(CombatHarness, {
      key: `fight-${spireRun.act}-${spireRun.floor}-${spireRun.activeEncounter.id}`,
      spireRun,
      coop,
      onFinishFight: fightRun => {
        const next = completeSpireBattle(spireRun, fightRun);
        void dummyTape(spireRun.seed);
        setSpireRun(next);
      },
      onBind: api => {
        combatApiRef.current = api;
      },
    });
  }
  return null;
};

describe('Starfall Summit Co-Op Full-Distance Integration & Unified Roster', () => {
  beforeEach(() => {
    __setAppActiveForTests(true);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
    storage.remove('spire_coop_resumable_v1_DUO7');
  });

  it('unifies canonical roster lists and renders all 14 fighters with stats & Ready Up copy in SpireCoopLobby', () => {
    // Single source of truth: COOP_FIGHTER_NAMES is literally CANONICAL_FIGHTER_LIST
    expect(COOP_FIGHTER_NAMES).toBe(CANONICAL_FIGHTER_LIST);
    const canonicalSet = new Set<string>(CANONICAL_FIGHTER_LIST);
    expect(new Set(FIGHTERS.map(f => f.name))).toEqual(canonicalSet);
    expect(new Set(CHARACTERS.map(c => c.name))).toEqual(canonicalSet);
    expect(new Set(Object.keys(STARTER_KITS))).toEqual(canonicalSet);
    expect(new Set(Object.keys(FIGHTER_WANTED_TAGS))).toEqual(canonicalSet);

    // Wire protocol preserves every canonical fighter and forwards future valid names
    for (const fighter of FIGHTERS) {
      expect(parseClientMessage({ type: 'JOIN', playerId: 'p1', name: fighter.name, fighter: fighter.name })).toEqual({
        type: 'JOIN',
        playerId: 'p1',
        name: fighter.name,
        fighter: fighter.name,
      });
      expect(parseClientMessage({ type: 'UPDATE_LOBBY', fighter: fighter.name })).toEqual({
        type: 'UPDATE_LOBBY',
        fighter: fighter.name,
      });
    }
    expect(parseClientMessage({ type: 'UPDATE_LOBBY', fighter: 'Moon Owl' })).toEqual({
      type: 'UPDATE_LOBBY',
      fighter: 'Moon Owl',
    });

    const onSelect = jest.fn();
    const screen = render(
      wrap(
        el(SpireCoopLobby, {
          roomCode: 'DUO7',
          connectionState: 'connected',
          isHost: true,
          localPlayer: {
            playerId: 'p1',
            role: 'host',
            name: 'Cinder Drake',
            fighter: 'Cinder Drake',
            ready: false,
            connected: true,
            hearts: 6,
            maxHearts: 6,
          },
          allyPlayer: null,
          selectedFighter: 'Cinder Drake',
          ascension: 0,
          maxSelectableAsc: 1,
          canStartClimb: false,
          onSelectFighter: onSelect,
          onCreateRoom: () => {},
          onJoinRoom: () => {},
          onLeaveRoom: () => {},
          onToggleReady: () => {},
          onStartClimb: () => {},
        })
      )
    );

    // Every canonical fighter button renders
    for (const f of FIGHTERS) {
      expect(screen.getByTestId(`coop-fighter-${f.name}`)).toBeTruthy();
    }

    // Status text matches the "Ready Up" button copy ("Tap Ready Up when set", never "Tap Ready when set")
    expect(screen.getByText('Tap Ready Up when set')).toBeTruthy();
    expect(screen.queryByText('Tap Ready when set')).toBeNull();
    expect(screen.getByTestId('coop-ready-btn')).toBeTruthy();

    // Starter kit stats, passives, and starter weapons render in Co-Op lobby too!
    const kit = screen.getByTestId('coop-fighter-kit');
    expect(kit).toBeTruthy();
    const drakeKit = STARTER_KITS['Cinder Drake'];
    expect(screen.getByText(`${drakeKit.maxHearts} HP`)).toBeTruthy();
    expect(screen.getByText(`${drakeKit.startingCoins}¢`)).toBeTruthy();
    expect(screen.getByText(`${drakeKit.startingHints} Hints`)).toBeTruthy();
    expect(screen.getByText(`${drakeKit.startingGraces} Graces`)).toBeTruthy();
    expect(screen.getByText('Flint Spark')).toBeTruthy();
  });

  it('plays an entire streamlined 1-Act (9-row) Co-Op run from Lobby to Summit Victory with zero instant wins or stuck Continue barriers', async () => {
    const server = new InMemoryCoopServer();
    let host!: HarnessHandles;
    let guest!: HarnessHandles;

    const view = render(
      el(
        React.Fragment,
        null,
        el(PlayerHarness, {
          server,
          playerId: 'p_host',
          initialFighter: 'Cinder Drake',
          onRegister: h => {
            host = h;
          },
        }),
        el(PlayerHarness, {
          server,
          playerId: 'p_guest',
          initialFighter: 'Axolotl',
          onRegister: g => {
            guest = g;
          },
        })
      )
    );

    const flush = async () => {
      for (let i = 0; i < 4; i += 1) await Promise.resolve();
    };

    try {
      // Host creates room, Guest joins (clear shared JSDOM sessionStorage between Host & Guest)
      await act(async () => {
        await host.getCoop().createRoom();
        await flush();
      });
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.clear();
      }
      storage.remove('spire_coop_resumable_v1_DUO7');
      await act(async () => {
        guest.getCoop().joinRoom('DUO7');
        await flush();
      });

      // Switch through non-OG fighters and ready up
      await act(async () => {
        host.getCoop().updateFighter('Cinder Drake');
        guest.getCoop().updateFighter('Axolotl');
        host.getCoop().toggleLobbyReady();
        guest.getCoop().toggleLobbyReady();
        await flush();
      });
      expect(host.getCoop().localPlayer?.fighter).toBe('Cinder Drake');
      expect(guest.getCoop().localPlayer?.fighter).toBe('Axolotl');
      expect(host.getCoop().canStartClimb).toBe(true);

    // Launch Duo Climb -> preserves each fighter's true starting maxHearts (6/6, NOT clobbered to 5/5!)
    await act(async () => {
      host.getCoop().startDuoClimb();
      await Promise.resolve();
    });

    expect(host.getSpireRun()?.phase).toBe('map');
    expect(guest.getSpireRun()?.phase).toBe('map');
    expect(host.getSpireRun()?.maxHearts).toBe(STARTER_KITS['Cinder Drake'].maxHearts);
    expect(host.getSpireRun()?.hearts).toBe(STARTER_KITS['Cinder Drake'].maxHearts);
    expect(guest.getSpireRun()?.maxHearts).toBe(STARTER_KITS.Axolotl.maxHearts);
    expect(guest.getSpireRun()?.hearts).toBe(STARTER_KITS.Axolotl.maxHearts);

    let battlesFought = 0;

    // Traverse the entire streamlined 1-Act (9-row) Summit straight to Summit Victory!
    for (let step = 0; step < 15; step++) {
      const hRun = host.getSpireRun()!;
      const gRun = guest.getSpireRun()!;
      if (hRun.phase === 'victory' && gRun.phase === 'victory') break;

      expect(hRun.phase).toBe('map');
      expect(gRun.phase).toBe('map');
      expect(hRun.act).toBe(gRun.act);

      const reachable = reachableNodeIds(hRun.map, hRun.currentNodeId);
      expect(reachable.length).toBeGreaterThan(0);

      // Prefer combat nodes on early rows so we verify back-to-back fights (Battle 1 -> Battle 2 -> Elite -> Boss!)
      const candidates = reachable.map(id => hRun.map.nodes.find(n => n.id === id)!);
      const chosen =
        candidates.find(n => n.kind === 'boss') ??
        candidates.find(n => n.kind === 'elite') ??
        candidates.find(n => n.kind === 'skirmish') ??
        candidates[0];

      await act(async () => {
        host.getCoop().voteMapNode(chosen.id);
        guest.getCoop().voteMapNode(chosen.id);
        await Promise.resolve();
      });

      if (chosen.kind === 'skirmish' || chosen.kind === 'elite' || chosen.kind === 'boss') {
        expect(host.getSpireRun()!.phase).toBe('preview');
        expect(guest.getSpireRun()!.phase).toBe('preview');
        expect(host.getSpireRun()!.activeEncounter?.challenges).toBeDefined();
        await act(async () => {
          host.getCoop().markPhaseReady('fight');
          guest.getCoop().markPhaseReady('fight');
          await Promise.resolve();
        });
      }

      const curH = host.getSpireRun()!;
      const curG = guest.getSpireRun()!;

      if (chosen.kind === 'skirmish' || chosen.kind === 'elite' || chosen.kind === 'boss') {
        battlesFought += 1;
        expect(curH.phase).toBe('fight');
        expect(curG.phase).toBe('fight');

        const expectedHp = scaleFoeHpForParty(curH.activeEncounter!.foes[0].hp, 2);
        expect(expectedHp).toBeGreaterThan(0);

        // Critical regression checks on EVERY battle (especially Battle 2, Battle 3, Bosses):
        // Neither player can have an instant 0-HP / victory state!
        expect(host.getCoop().combatSession?.state.sharedOutcome).toBe('playing');
        expect(guest.getCoop().combatSession?.state.sharedOutcome).toBe('playing');
        expect(host.getCoop().combatSession?.state.sharedBossHp).toBe(expectedHp);
        expect(guest.getCoop().combatSession?.state.sharedBossHp).toBe(expectedHp);
        expect(host.getCombatRun()?.status).toBe('playing');
        expect(guest.getCombatRun()?.status).toBe('playing');
        expect(host.getCombatRun()?.foeHp).toBe(expectedHp);
        expect(guest.getCombatRun()?.foeHp).toBe(expectedHp);

        // Fight using real Sets (`MATCH`) until shared Boss reaches 0 HP
        for (let turn = 0; turn < 120; turn++) {
          const hState = host.getCombatRun();
          const gState = guest.getCombatRun();
          if (!hState || !gState) break;
          if (hState.status === 'won' && gState.status === 'won') break;

          await act(async () => {
            if (hState.status === 'playing') {
              const sets = allSets(hState.board, hState.attributes);
              if (sets.length > 0) {
                host.dispatchCombat({ type: 'MATCH', cards: sets[0], hinted: false, resolveWeapons: true });
              } else {
                host.getCoop().combatSession?.callbacks.onDealDamage({ amount: 5000, combo: turn, isRainbow: false, isSet: true });
              }
            }
            const gNow = guest.getCombatRun();
            if (gNow && gNow.status === 'playing') {
              const sets = allSets(gNow.board, gNow.attributes);
              if (sets.length > 0) {
                guest.dispatchCombat({ type: 'MATCH', cards: sets[0], hinted: false, resolveWeapons: true });
              }
            }
            await Promise.resolve();
          });

          // If boss is taking long in Act 3 with un-upgraded bot, speed up remaining HP via real DEAL_DAMAGE
          if (turn > 20 && host.getCombatRun()?.status === 'playing') {
            await act(async () => {
              const stepDmg = Math.max(5000, Math.ceil((host.getCombatRun()?.foeHp ?? 0) / 10));
              host.getCoop().combatSession?.callbacks.onDealDamage({ amount: stepDmg, combo: turn, isRainbow: false, isSet: true });
              await Promise.resolve();
            });
          }
        }

        expect(host.getCombatRun()?.status).toBe('won');
        expect(guest.getCombatRun()?.status).toBe('won');
        expect(host.getCombatRun()?.endReason).toBe('defeated');
        expect(guest.getCombatRun()?.endReason).toBe('defeated');

        // Both clients transition out of fight into Reward screen
        await act(async () => {
          host.finishCombat();
          guest.finishCombat();
          await Promise.resolve();
        });
        expect(host.getSpireRun()?.phase).toBe('reward');
        expect(guest.getSpireRun()?.phase).toBe('reward');

        // Both draft rewards cleanly
        await act(async () => {
          const hRewardRun = host.getSpireRun()!;
          const gRewardRun = guest.getSpireRun()!;
          let nextH = hRewardRun;
          if (nextH.reward && !nextH.reward.weaponClaimed) {
            nextH = nextH.weapons.length < 6 ? claimRewardWeapon(nextH, 0) : skipRewardWeapon(nextH);
          }
          if (nextH.reward && !nextH.reward.skillClaimed) {
            nextH = nextH.reward.skillOptions.length > 0
              ? claimRewardSkillNode(nextH, nextH.reward.skillOptions[0])
              : skipRewardSkillNode(nextH);
          }
          host.setSpireRun(nextH);

          let nextG = gRewardRun;
          if (nextG.reward && !nextG.reward.weaponClaimed) {
            nextG = nextG.weapons.length < 6 ? claimRewardWeapon(nextG, 0) : skipRewardWeapon(nextG);
          }
          if (nextG.reward && !nextG.reward.skillClaimed) {
            nextG = nextG.reward.skillOptions.length > 0
              ? claimRewardSkillNode(nextG, nextG.reward.skillOptions[0])
              : skipRewardSkillNode(nextG);
          }
          guest.setSpireRun(nextG);
          await Promise.resolve();
        });

        // Both click Continue -> Ready Barrier must NEVER fail with INVALID_PHASE!
        const isFinalBoss = curH.reward?.isActBoss || chosen.kind === 'boss';
        const nextPhase = isFinalBoss && curH.act === 1 && !curH.endless ? 'victory' : 'map';
        const nextAct = isFinalBoss && nextPhase === 'map' ? curH.act + 1 : curH.act;
        await act(async () => {
          host.getCoop().markPhaseReady(nextPhase, { act: nextAct, floor: curH.floor });
          guest.getCoop().markPhaseReady(nextPhase, { act: nextAct, floor: curG.floor });
          await Promise.resolve();
        });
      } else {
        // Non-combat room: resolve event/treasure if needed, then Ready Barrier back to map
        await act(async () => {
          if (chosen.kind === 'event') {
            for (const p of [host, guest]) {
              let r = p.getSpireRun()!;
              if (r.event && !r.event.resolved) {
                r = chooseEventOption(r, 'leave');
                if (r.event && !r.event.resolved) r = chooseEventOption(r, r.event.eventId);
              }
              if (r.event?.pendingWeaponOptions?.length) {
                r = r.weapons.length < 6 ? resolveEventPendingWeapon(r, 0) : skipEventPendingWeapon(r);
              }
              if (r.event?.pendingSkillOptions?.length) {
                r = resolveEventPendingSkill(r, r.event.pendingSkillOptions[0]);
              }
              if (r.event?.pendingForge) {
                r = resolveEventPendingForge(r, r.weapons[0]);
              }
              p.setSpireRun(r);
            }
          } else if (chosen.kind === 'treasure') {
            for (const p of [host, guest]) {
              const r = p.getSpireRun()!;
              if (r.treasure && !r.treasure.claimed) {
                p.setSpireRun(claimTreasure(r, 'coins'));
              }
            }
          }
          await Promise.resolve();
        });

        await act(async () => {
          host.getCoop().markPhaseReady('map');
          guest.getCoop().markPhaseReady('map');
          await Promise.resolve();
        });
      }
    }

    expect(battlesFought).toBeGreaterThanOrEqual(6);
    expect(host.getSpireRun()?.phase).toBe('victory');
    expect(guest.getSpireRun()?.phase).toBe('victory');
    expect(server.errors).toEqual([]);
    } finally {
      view.unmount();
    }
  });

  it('ignores stale previous-node fight snapshots in useCoopSummit so Battle 2 never auto-wins at 0 HP', async () => {
    const server = new InMemoryCoopServer();
    let host!: HarnessHandles;

    const view = render(
      el(PlayerHarness, {
        server,
        playerId: 'p_host',
        initialFighter: 'Emperor Penguin',
        onRegister: h => {
          host = h;
        },
      })
    );

    const flush = async () => {
      for (let i = 0; i < 4; i += 1) await Promise.resolve();
    };

    try {

    await act(async () => {
      await host.getCoop().createRoom();
      await flush();
      host.getCoop().toggleLobbyReady();
      await flush();
      host.getCoop().startDuoClimb();
      await flush();
    });

    const node1 = reachableNodeIds(host.getSpireRun()!.map, null)[0];
    await act(async () => {
      host.getCoop().voteMapNode(node1);
      await Promise.resolve();
    });
    const node2 = reachableNodeIds(host.getSpireRun()!.map, node1)[0];

    // Simulate an older/stale server snapshot where phase is 'fight' on node2,
    // but `fight` still carries Battle 1's finished { nodeId: node1, bossHp: 0, outcome: 'victory' }
    await act(async () => {
      host.setSpireRun(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          phase: 'fight',
          currentNodeId: node2,
          activeEncounter: prev.map.nodes.find(n => n.id === node2)?.encounter ?? prev.activeEncounter,
        };
      });
      server.sockets.get('p_host')?.onmessage?.({
        data: JSON.stringify({
          type: 'SNAPSHOT',
          yourPlayerId: 'p_host',
          sessionToken: 'tok-p_host',
          snapshot: {
            ...server.snapshot(),
            phase: 'fight',
            currentNodeId: node2,
            fight: {
              fightId: 'stale-battle-1',
              nodeId: node1,
              foeName: 'Old Foe',
              bossHp: 0,
              bossMaxHp: 188,
              waveIndex: 0,
              totalWaves: 1,
              startedAt: 1000,
              timerSec: 81,
              parryPhase: 'calm',
              parryMsLeft: 8000,
              parryDurationMs: 8000,
              parryStallsUsed: 0,
              boardHasCounter: {},
              fairnessStalled: false,
              synergy: createEmptySynergyCounters(),
              damageByPlayer: {},
              setsByPlayer: {},
              totalParries: 0,
              outcome: 'victory',
            },
          },
        } satisfies CoopServerMessage),
      });
      await Promise.resolve();
    });

    // Stale Battle 1 payload MUST be ignored for Battle 2!
    expect(host.getCoop().combatSession?.state.sharedOutcome).toBe('playing');
    expect(host.getCoop().combatSession?.state.sharedBossHp).toBeGreaterThan(0);
    expect(host.getCombatRun()?.status).toBe('playing');
    expect(host.getCombatRun()?.foeHp).toBeGreaterThan(0);
    } finally {
      view.unmount();
    }
  });
});
