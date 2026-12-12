/**
 * Adventure Mode 2–8P Co-Op — Progression, HP Scaling, Hook, Fight Sync, UI & URL Routing Suite.
 */
import React, { useRef, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getFinaleBossLevel, getLevel } from '@/adventure/data/levels';
import {
  applyLevelResult,
  createNewSave,
  getFrontierLevel,
  isLevelUnlocked,
  totalStars,
} from '@/adventure/progress';
import { createRun, runReducer } from '@/adventure/engine/run';
import {
  buildAdventureCoopShareUrl,
  parseShareUrlParams,
} from '@/adventure/dailySeed';
import type {
  CoopCombatSession,
  RunAction,
  RunState,
} from '@/adventure/types';
import {
  ADVENTURE_COOP_SESSION_KEY_PREFIX,
  buildAdventureFightComparison,
  buildAdventureStartFightPayload,
  computeAdventureCoopStars,
  scaleAdventureLevelForCoop,
  useCoopAdventure,
  type UseCoopAdventureOptions,
  type UseCoopAdventureResult,
} from '@/adventure/hooks/useCoopAdventure';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import { AdventureCoopModal } from '@/adventure/components/AdventureCoopModal';
import { AdventureCoopBanner } from '@/adventure/components/AdventureCoopBanner';
import { AdventureCoopPreviewBar } from '@/adventure/components/AdventureCoopPreviewBar';
import {
  createEmptySynergyCounters,
  type CoopFightSnapshot,
  type CoopPlayerInfo,
  type CoopRoomSnapshot,
  type CoopServerMessage,
} from '@/coop/protocol';
import type {
  CoopClientLike,
  CoopClientOptions,
  CoopConnectionStatus,
} from '@/spire/hooks/coopContracts';
import { copyToClipboard } from '@/utils/clipboard';

const mockCapturedAdventureProps = jest.fn();
const mockCapturedSpireProps = jest.fn();

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvg = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const Svg = makeSvg('Svg');
  return new Proxy(
    { __esModule: true, default: Svg, Svg } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvg(String(prop));
        return target[prop];
      },
    },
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

jest.mock('@/utils/clipboard', () => ({
  copyToClipboard: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/utils/lazyRegistry', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockAdv = (props: any) => {
    mockCapturedAdventureProps(props);
    return ReactActual.createElement(View, { testID: 'mock-adventure-mode' });
  };
  const MockSpire = (props: any) => {
    mockCapturedSpireProps(props);
    return ReactActual.createElement(View, { testID: 'mock-spire-mode' });
  };
  const Stub = () => ReactActual.createElement(View, null);
  return {
    LazyAdventureMode: Object.assign(MockAdv, { preload: jest.fn() }),
    LazySpireMode: Object.assign(MockSpire, { preload: jest.fn() }),
    LazySettingsSheet: Object.assign(Stub, { preload: jest.fn() }),
    LazyStyleStoreModal: Object.assign(Stub, { preload: jest.fn() }),
    LazyLeaderboardModal: Object.assign(Stub, { preload: jest.fn() }),
    LazySharedReplayLandingModal: Object.assign(Stub, { preload: jest.fn() }),
    deferredBundleLoader: () => Promise.resolve({}),
    preloadDeferredBundle: jest.fn(),
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{ui}</SafeAreaProvider>
);

const makePlayer = (overrides: Partial<CoopPlayerInfo> & { playerId: string }): CoopPlayerInfo => ({
  role: 'guest',
  name: 'Ally',
  fighter: 'Sly Fox',
  ready: false,
  connected: true,
  lastSeenAt: 1000,
  hearts: 5,
  maxHearts: 5,
  combo: 0,
  caged: false,
  rescueProgress: 0,
  rescueNeeded: 3,
  votedNodeId: null,
  phaseReady: false,
  spectatingFight: false,
  ...overrides,
});

const makeAdventureSnapshot = (
  overrides: Partial<CoopRoomSnapshot> = {},
): CoopRoomSnapshot => ({
  code: 'ADV8',
  mode: 'adventure',
  adventureLevelId: null,
  phase: 'lobby',
  createdAt: 1000,
  updatedAt: 1000,
  seed: 4242,
  ascension: 0,
  themePacks: [],
  act: 1,
  floor: 1,
  currentNodeId: null,
  players: [
    makePlayer({ playerId: 'p_host', role: 'host', name: 'Host', fighter: 'Orange Tabby' }),
    makePlayer({ playerId: 'p_guest', role: 'guest', name: 'Guest', fighter: 'Sly Fox' }),
  ],
  mapVotes: {},
  phaseReady: {},
  fight: null,
  seq: 1,
  ...overrides,
});

class MockAdventureCoopClient implements CoopClientLike {
  playerId: string;
  sessionToken: string | null = 'tok-adv-1';
  snapshot: CoopRoomSnapshot | null = null;
  status: CoopConnectionStatus = 'connected';
  roomCode: string | null = null;
  private snapCbs = new Set<(s: CoopRoomSnapshot) => void>();
  private msgCbs = new Set<(m: CoopServerMessage) => void>();
  private statusCbs = new Set<(s: CoopConnectionStatus, detail?: string) => void>();
  private errCbs = new Set<(e: { code: string; message: string }) => void>();

  constructor(opts: CoopClientOptions) {
    this.playerId = opts.playerId ?? 'p_host';
  }

  getPlayerId() {
    return this.playerId;
  }
  getSessionToken() {
    return this.sessionToken;
  }
  getSnapshot() {
    return this.snapshot;
  }
  getStatus() {
    return this.status;
  }
  getRoomCode() {
    return this.roomCode ?? this.snapshot?.code ?? null;
  }
  getLocalPlayer() {
    return this.snapshot?.players.find(p => p.playerId === this.playerId) ?? null;
  }
  getAllyPlayer() {
    return this.snapshot?.players.find(p => p.playerId !== this.playerId) ?? null;
  }
  onSnapshot(cb: (s: CoopRoomSnapshot) => void) {
    this.snapCbs.add(cb);
    return () => {
      this.snapCbs.delete(cb);
    };
  }
  onMessage(cb: (m: CoopServerMessage) => void) {
    this.msgCbs.add(cb);
    return () => {
      this.msgCbs.delete(cb);
    };
  }
  onStatusChange(cb: (s: CoopConnectionStatus, detail?: string) => void) {
    this.statusCbs.add(cb);
    return () => {
      this.statusCbs.delete(cb);
    };
  }
  onError(cb: (e: { code: string; message: string }) => void) {
    this.errCbs.add(cb);
    return () => {
      this.errCbs.delete(cb);
    };
  }

  emitSnapshot(snap: CoopRoomSnapshot) {
    this.snapshot = snap;
    this.roomCode = snap.code;
    for (const cb of this.snapCbs) cb(snap);
  }
  emitMessage(msg: CoopServerMessage) {
    for (const cb of this.msgCbs) cb(msg);
  }
  emitStatus(st: CoopConnectionStatus, detail?: string) {
    this.status = st;
    for (const cb of this.statusCbs) cb(st, detail);
  }

  createAndJoin = jest.fn(async () => {
    this.roomCode = 'ADV8';
    return {
      code: 'ADV8',
      mode: 'adventure' as const,
      serverUrl: 'http://127.0.0.1:8787',
      wsPath: '/room/ADV8/ws',
    };
  });
  connect = jest.fn((code: string) => {
    this.roomCode = code;
  });
  disconnect = jest.fn();
  dispose = jest.fn();
  send = jest.fn(() => true);
  updateLobby = jest.fn(() => true);
  startClimb = jest.fn(() => true);
  voteNode = jest.fn(() => true);
  setPhaseReady = jest.fn(() => true);
  cancelPreview = jest.fn(() => true);
  startFight = jest.fn(() => true);
  dealDamage = jest.fn(() => true);
  reportParry = jest.fn(() => true);
  reportBoardCounterStatus = jest.fn(() => true);
  sendSynergyDelta = jest.fn(() => true);
  updateHearts = jest.fn(() => true);
  reportFightTimeout = jest.fn(() => true);
  sendTimeDelta = jest.fn(() => true);
  sendGift = jest.fn(() => true);
  sendEmote = jest.fn(() => true);
  setPhase = jest.fn(() => true);
  requestSnapshot = jest.fn(() => true);
  selectAdventureLevel = jest.fn(() => true);
  reportMovesExhausted = jest.fn(() => true);
  returnToAdventureMap = jest.fn(() => true);
  submitFightBreakdown = jest.fn(() => true);
  leaveLobby = jest.fn(() => true);
  reconnectNow = jest.fn();
}

// ─── 1. Progression Guardrails ───────────────────────────────────────────────

describe('Adventure Co-Op Shared Progression Guardrails', () => {
  it('Guest beating future-world 3-5 while at 1-3 banks stars, coins & unlocks immediately with zero sequence-breaking', () => {
    let guestSave = createNewSave();
    // Guest has cleared 1-1 and 1-2 (solo frontier = 1-3)
    guestSave = applyLevelResult(guestSave, getLevel('1-1'), 3, 20).save;
    guestSave = applyLevelResult(guestSave, getLevel('1-2'), 3, 25).save;
    expect(getFrontierLevel(guestSave).id).toBe('1-3');
    const starsBefore = totalStars(guestSave);
    const coinsBefore = guestSave.coins;

    // Guest helps Host beat future-world level 3-5 earning its first challenge (2★)
    const level35 = getLevel('3-5');
    const res = applyLevelResult(guestSave, level35, 2, 120);
    const after = res.save;

    expect(after.stars['3-5']).toBe(2);
    expect(totalStars(after)).toBe(starsBefore + 2);
    expect(after.coins).toBeGreaterThan(coinsBefore + 120);
    expect(res.granted.length).toBeGreaterThanOrEqual(1);

    // Zero sequence-breaking on Guest's solo map:
    expect(isLevelUnlocked(after, level35)).toBe(false);
    expect(isLevelUnlocked(after, getLevel('3-6'))).toBe(false);
    expect(getFrontierLevel(after).id).toBe('1-3');
  });

  it('Even when Guest has enough stars to clear World 3 star gate, beating 3-5 ahead of frontier NEVER unlocks 3-6 solo', () => {
    let guestSave = createNewSave();
    // Clear all of World 1 + 2-1..2-3 with full stars (>= Canyon starGate 25), stop at 2-4
    for (const id of ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10', '2-1', '2-2', '2-3']) {
      guestSave = applyLevelResult(guestSave, getLevel(id), 10, 0).save;
    }
    expect(totalStars(guestSave)).toBeGreaterThanOrEqual(25);
    expect(getFrontierLevel(guestSave).id).toBe('2-4');

    // Help Host clear 3-5 in Co-Op
    const after = applyLevelResult(guestSave, getLevel('3-5'), 2, 50).save;
    expect(after.stars['3-5']).toBe(2);
    expect(isLevelUnlocked(after, getLevel('3-5'))).toBe(false);
    expect(isLevelUnlocked(after, getLevel('3-6'))).toBe(false);
    expect(getFrontierLevel(after).id).toBe('2-4');
  });

  it('Guest clearing their frontier level naturally expands their solo map forward', () => {
    let guestSave = createNewSave();
    guestSave = applyLevelResult(guestSave, getLevel('1-1'), 2, 10).save;
    guestSave = applyLevelResult(guestSave, getLevel('1-2'), 2, 10).save;
    expect(getFrontierLevel(guestSave).id).toBe('1-3');
    expect(isLevelUnlocked(guestSave, getLevel('1-4'))).toBe(false);

    const after = applyLevelResult(guestSave, getLevel('1-3'), 2, 30).save;
    expect(after.stars['1-3']).toBe(2);
    expect(isLevelUnlocked(after, getLevel('1-4'))).toBe(true);
    expect(getFrontierLevel(after).id).toBe('1-4');
  });

  it('Replaying an already-beaten level is strictly idempotent (zero duplicate stars or unlocks)', () => {
    const lvl = getLevel('1-4');
    let save = createNewSave();
    for (const id of ['1-1', '1-2', '1-3']) {
      save = applyLevelResult(save, getLevel(id), 3, 0).save;
    }

    const first = applyLevelResult(save, lvl, 1, 40);
    expect(first.save.stars['1-4']).toBe(1);
    expect(first.granted.length).toBeGreaterThanOrEqual(1);
    const starsAfterFirst = totalStars(first.save);
    const starCoinsFirst = first.starCoins;
    expect(starCoinsFirst).toBeGreaterThan(0);

    // Replay at equal stars (1★) -> 0 new star rewards, 0 duplicate unlocks
    const replaySame = applyLevelResult(first.save, lvl, 1, 35);
    expect(replaySame.save.stars['1-4']).toBe(1);
    expect(totalStars(replaySame.save)).toBe(starsAfterFirst);
    expect(replaySame.granted).toHaveLength(0);
    expect(replaySame.starCoins).toBe(0);
    expect(replaySame.unlocks).toHaveLength(0);
    expect(replaySame.coinsBanked).toBe(35);

    // Replay at 0 challenge stars -> keeps 1★ best
    const replayLower = applyLevelResult(replaySame.save, lvl, 0, 10, undefined, { cleared: true });
    expect(replayLower.save.stars['1-4']).toBe(1);
    expect(replayLower.granted).toHaveLength(0);

    // Replay earning 1-4's second Optional Challenge (2★ total) -> banks +1★ and challenge bonus coins!
    const improved = applyLevelResult(replayLower.save, lvl, 2, 50);
    expect(improved.save.stars['1-4']).toBe(2);
    expect(totalStars(improved.save)).toBe(starsAfterFirst + 1);
    expect(improved.starCoins).toBeGreaterThan(0);
  });

  it('Untimed move-limited World 1 Co-Op levels ending on out_of_moves award 1★ cleanly when surviving with hearts > 0', () => {
    const level13 = getLevel('1-3');
    const save = createNewSave();
    const run = createRun(level13, save, { seed: 101, overrides: { isCoop: true } });
    const afterExhaust = runReducer(run, { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    expect(afterExhaust.status).toBe('won');
    expect(afterExhaust.endReason).toBe('survived');
    expect(computeAdventureCoopStars(afterExhaust, level13, true)).toBe(1);

    // Caged player with 0 hearts earns 0★
    const cagedRun: RunState = { ...afterExhaust, status: 'lost', caged: true, hearts: 0 };
    expect(computeAdventureCoopStars(cagedRun, level13, true)).toBe(0);

    // Explicit `goals` starRule level (1-2) still requires KO for 1★
    const level12 = getLevel('1-2');
    const run12 = createRun(level12, save, { seed: 102, overrides: { isCoop: true } });
    const exhaust12 = runReducer(run12, { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    expect(computeAdventureCoopStars(exhaust12, level12, true)).toBe(0);
  });
});

// ─── 2. Strict Linear N× Boss HP Scaling & Multi-Wave Payloads ──────────────

describe('Adventure Co-Op Strict Linear N× HP Scaling (2P..8P)', () => {
  it('scales single-wave and multi-wave (5-5 Hydra) foe HP strictly linearly from 2P to 8P without mutating LevelDef', () => {
    const hydra = getFinaleBossLevel('nebula-tri-hydra');
    const origHps = hydra.foes.map(f => f.hp);
    expect(origHps.length).toBe(3);

    for (let partySize = 1; partySize <= 8; partySize++) {
      const scaled = scaleAdventureLevelForCoop(hydra, partySize);
      expect(scaled.foes.map(f => f.hp)).toEqual(origHps.map(hp => hp * partySize));
    }
    // Original LevelDef remains unmutated
    expect(hydra.foes.map(f => f.hp)).toEqual(origHps);
  });

  it('builds authoritative START_FIGHT payloads for both untimed move-limited World 1 and multi-wave Hydra levels', () => {
    const level12 = getLevel('1-2');
    const w1Payload = buildAdventureStartFightPayload(level12, 'ADV8', 4);
    expect(w1Payload.levelId).toBe('1-2');
    expect(w1Payload.timerSec).toBe(0);
    expect(w1Payload.moveLimit).toBe(level12.rules.moves);
    expect(w1Payload.bossMaxHp).toBe(level12.foes[0].hp * 4);
    expect(w1Payload.waveMaxHps).toEqual(level12.foes.map(f => f.hp * 4));

    const hydra = getFinaleBossLevel('nebula-tri-hydra');
    const hydraPayload = buildAdventureStartFightPayload(hydra, 'ADV8', 6);
    expect(hydraPayload.totalWaves).toBe(3);
    expect(hydraPayload.timerSec).toBeGreaterThan(0);
    expect(hydraPayload.waveMaxHps).toEqual(hydra.foes.map(f => f.hp * 6));
    expect(hydraPayload.waveFoeNames).toHaveLength(3);
  });
});

// ─── 3. useCoopAdventure Hook Lifecycle ──────────────────────────────────────

describe('useCoopAdventure Hook Lifecycle (Create/Join/Preview/Fight/Spectate/Waves/Moves)', () => {
  let latest: UseCoopAdventureResult;
  let mockClient: MockAdventureCoopClient;

  const Harness: React.FC<
    Omit<UseCoopAdventureOptions, 'clientFactory'> & {
      clientRefOut?: React.MutableRefObject<MockAdventureCoopClient | null>;
    }
  > = ({ clientRefOut, ...opts }) => {
    latest = useCoopAdventure({
      ...opts,
      clientFactory: clientOpts => {
        mockClient = new MockAdventureCoopClient(clientOpts);
        if (clientRefOut) clientRefOut.current = mockClient;
        return mockClient;
      },
    });
    return null;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
  });

  it('runs Host createRoom -> selectLevel -> Preview -> Fight -> WAVE_ADVANCED -> FIGHT_ENDED -> returnToMap -> leaveRoom', async () => {
    const onHostSelectedLevel = jest.fn();
    const onFightStarted = jest.fn();
    const onReturnedToMap = jest.fn();
    const hydra = getFinaleBossLevel('nebula-tri-hydra');

    const { rerender } = render(
      <Harness
        selectedFighter="Orange Tabby"
        playerName="Host"
        activeLevel={null}
        onHostSelectedLevel={onHostSelectedLevel}
        onFightStarted={onFightStarted}
        onReturnedToMap={onReturnedToMap}
      />,
    );

    await act(async () => {
      await latest.createRoom();
    });
    expect(latest.roomCode).toBe('ADV8');
    expect(latest.isCoop).toBe(true);

    // Server sends initial 3P snapshot
    const snap3P = makeAdventureSnapshot({
      players: [
        makePlayer({ playerId: mockClient.playerId, role: 'host', name: 'Host', fighter: 'Orange Tabby' }),
        makePlayer({ playerId: 'p_2', role: 'guest', name: 'Fox', fighter: 'Sly Fox', ready: true }),
        makePlayer({ playerId: 'p_3', role: 'guest', name: 'Corgi', fighter: 'Corgi', ready: true }),
      ],
    });
    act(() => {
      mockClient.emitStatus('connected');
      mockClient.emitSnapshot(snap3P);
    });

    expect(latest.isHost).toBe(true);
    expect(latest.partySize).toBe(3);
    expect(latest.hpMultiplier).toBe(3);
    expect(latest.canStartFight).toBe(true);

    // Host selects 5-5B Hydra
    act(() => {
      latest.selectLevel('5-5B', true);
    });
    expect(mockClient.selectAdventureLevel).toHaveBeenCalledWith('5-5B', { openPreview: true });

    act(() => {
      mockClient.emitMessage({
        type: 'ADVENTURE_LEVEL_SELECTED',
        levelId: '5-5B',
        phase: 'preview',
        seq: 2,
      });
    });
    expect(onHostSelectedLevel).toHaveBeenCalledWith('5-5B', true);
    expect(latest.selectedLevelId).toBe('5-5B');

    // Host launches party fight -> strictly 3× HP across all 3 waves
    act(() => {
      latest.startFight(hydra);
    });
    expect(mockClient.startFight).toHaveBeenCalledWith(
      expect.objectContaining({
        levelId: '5-5B',
        totalWaves: 3,
        waveMaxHps: hydra.foes.map(f => f.hp * 3),
      }),
    );

    const fightSnap: CoopFightSnapshot = {
      fightId: 'fight-hydra-3p',
      nodeId: '5-5B',
      levelId: '5-5B',
      foeName: 'Hydra Head I',
      bossHp: hydra.foes[0].hp * 3,
      bossMaxHp: hydra.foes[0].hp * 3,
      waveIndex: 0,
      totalWaves: 3,
      waveMaxHps: hydra.foes.map(f => f.hp * 3),
      activeFighterIds: [mockClient.playerId, 'p_2', 'p_3'],
      startedAt: Date.now(),
      timerSec: 120,
      timerRemainingMs: 120_000,
      parryPhase: 'calm',
      parryMsLeft: 0,
      parryDurationMs: 0,
      parryStallsUsed: 0,
      boardHasCounter: {},
      fairnessStalled: false,
      synergy: createEmptySynergyCounters(),
      damageByPlayer: {},
      setsByPlayer: {},
      totalParries: 0,
      outcome: 'active',
    };

    rerender(
      <Harness
        selectedFighter="Orange Tabby"
        playerName="Host"
        activeLevel={hydra}
        onHostSelectedLevel={onHostSelectedLevel}
        onFightStarted={onFightStarted}
        onReturnedToMap={onReturnedToMap}
      />,
    );

    act(() => {
      mockClient.emitMessage({ type: 'FIGHT_STARTED', fight: fightSnap, seq: 3 });
    });
    expect(onFightStarted).toHaveBeenCalledWith(fightSnap);
    expect(latest.combatSession?.state.waveIndex).toBe(0);
    expect(latest.combatSession?.state.totalWaves).toBe(3);
    expect(latest.combatSession?.state.sharedBossMaxHp).toBe(hydra.foes[0].hp * 3);

    // Server advances to Wave 2 (Hydra Head II)
    act(() => {
      mockClient.emitMessage({
        type: 'WAVE_ADVANCED',
        waveIndex: 1,
        totalWaves: 3,
        foeName: 'Hydra Head II',
        bossHp: hydra.foes[1].hp * 3,
        bossMaxHp: hydra.foes[1].hp * 3,
        seq: 4,
      });
    });
    expect(latest.combatSession?.state.waveIndex).toBe(1);
    expect(latest.combatSession?.state.sharedBossHp).toBe(hydra.foes[1].hp * 3);
    expect(latest.combatSession?.state.sharedBossMaxHp).toBe(hydra.foes[1].hp * 3);

    // Fight ends -> party damage comparison populated
    act(() => {
      mockClient.emitMessage({
        type: 'FIGHT_ENDED',
        outcome: 'victory',
        reason: 'boss_ko',
        nextPhase: 'reward',
        fight: {
          ...fightSnap,
          waveIndex: 2,
          bossHp: 0,
          outcome: 'victory',
          endedAt: Date.now() + 20_000,
          damageByPlayer: { [mockClient.playerId]: 5000, p_2: 3200, p_3: 2800 },
          setsByPlayer: { [mockClient.playerId]: 12, p_2: 9, p_3: 8 },
        },
        seq: 5,
      });
    });
    expect(latest.lastFightComparison?.players).toHaveLength(3);

    // Return to Map
    act(() => {
      latest.returnToMap();
    });
    expect(mockClient.returnToAdventureMap).toHaveBeenCalled();
    act(() => {
      mockClient.emitMessage({
        type: 'PHASE_ADVANCED',
        fromPhase: 'reward',
        toPhase: 'map',
        act: 1,
        floor: 1,
        seq: 6,
      });
    });
    expect(onReturnedToMap).toHaveBeenCalled();

    // Leave room clears session cleanly
    act(() => {
      latest.leaveRoom();
    });
    expect(latest.isCoop).toBe(false);
    expect(latest.roomCode).toBeNull();
    if (typeof window !== 'undefined' && window.sessionStorage) {
      expect(window.sessionStorage.getItem(`${ADVENTURE_COOP_SESSION_KEY_PREFIX}ADV8`)).toBeNull();
    }
  });

  it('handles mid-fight drop-in spectating joiner without launching active fight until fight finishes', () => {
    const onFightStarted = jest.fn();
    const level21 = getLevel('2-1');

    render(
      <Harness
        initialCoopCode="JOIN"
        selectedFighter="Corgi"
        playerName="LateJoiner"
        activeLevel={level21}
        onFightStarted={onFightStarted}
      />,
    );

    expect(mockClient.connect).toHaveBeenCalledWith(
      'JOIN',
      expect.objectContaining({ mode: 'adventure' }),
    );

    const activeFight: CoopFightSnapshot = {
      fightId: 'mid-fight-1',
      nodeId: '2-1',
      levelId: '2-1',
      foeName: 'Foe',
      bossHp: 400,
      bossMaxHp: 800,
      waveIndex: 0,
      totalWaves: 1,
      activeFighterIds: ['p_host', 'p_guest'],
      startedAt: Date.now(),
      timerSec: 90,
      parryPhase: 'calm',
      parryMsLeft: 0,
      parryDurationMs: 0,
      parryStallsUsed: 0,
      boardHasCounter: {},
      fairnessStalled: false,
      synergy: createEmptySynergyCounters(),
      damageByPlayer: {},
      setsByPlayer: {},
      totalParries: 0,
      outcome: 'active',
    };

    act(() => {
      mockClient.emitStatus('connected');
      mockClient.emitSnapshot(
        makeAdventureSnapshot({
          code: 'JOIN',
          phase: 'fight',
          adventureLevelId: '2-1',
          fight: activeFight,
          players: [
            makePlayer({ playerId: 'p_leader', role: 'host', name: 'Host' }),
            makePlayer({ playerId: 'p_guest', role: 'guest', name: 'Guest' }),
            makePlayer({
              playerId: mockClient.playerId,
              role: 'guest',
              name: 'LateJoiner',
              fighter: 'Corgi',
              spectatingFight: true,
            }),
          ],
        }),
      );
    });

    expect(latest.spectatingFight).toBe(true);
    expect(latest.combatSession).toBeUndefined();
    expect(onFightStarted).not.toHaveBeenCalled();

    // Once fight ends, spectator is automatically cleared for the next fight!
    act(() => {
      mockClient.emitMessage({
        type: 'FIGHT_ENDED',
        outcome: 'victory',
        reason: 'boss_ko',
        nextPhase: 'reward',
        fight: { ...activeFight, bossHp: 0, outcome: 'victory' },
        seq: 9,
      });
    });
    expect(latest.spectatingFight).toBe(false);
  });

  it('tracks per-player move exhaustion on untimed World 1 levels', () => {
    const level12 = getLevel('1-2');
    render(
      <Harness
        initialCoopCode="MOVE"
        selectedFighter="Orange Tabby"
        playerName="Host"
        activeLevel={level12}
      />,
    );

    const fightSnap: CoopFightSnapshot = {
      fightId: 'w1-move-1',
      nodeId: '1-2',
      levelId: '1-2',
      foeName: 'Meadow Foe',
      bossHp: 120,
      bossMaxHp: 240,
      waveIndex: 0,
      totalWaves: 1,
      moveLimit: 8,
      movesExhaustedByPlayer: {},
      activeFighterIds: [mockClient.playerId, 'p_2'],
      startedAt: Date.now(),
      timerSec: 0,
      parryPhase: 'calm',
      parryMsLeft: 0,
      parryDurationMs: 0,
      parryStallsUsed: 0,
      boardHasCounter: {},
      fairnessStalled: false,
      synergy: createEmptySynergyCounters(),
      damageByPlayer: {},
      setsByPlayer: {},
      totalParries: 0,
      outcome: 'active',
    };

    act(() => {
      mockClient.emitStatus('connected');
      mockClient.emitSnapshot(
        makeAdventureSnapshot({
          code: 'MOVE',
          phase: 'fight',
          adventureLevelId: '1-2',
          fight: fightSnap,
          players: [
            makePlayer({ playerId: mockClient.playerId, role: 'host', name: 'Host' }),
            makePlayer({ playerId: 'p_2', role: 'guest', name: 'Ally' }),
          ],
        }),
      );
    });

    expect(latest.localMovesExhausted).toBe(false);
    act(() => {
      latest.combatSession?.callbacks.onMovesExhausted?.(8);
    });
    expect(mockClient.reportMovesExhausted).toHaveBeenCalledWith(8);
    expect(latest.localMovesExhausted).toBe(true);
    expect(latest.combatSession?.state.localMovesExhausted).toBe(true);

    act(() => {
      mockClient.emitMessage({
        type: 'PLAYER_MOVES_EXHAUSTED_SYNC',
        playerId: 'p_2',
        movesExhaustedByPlayer: { [mockClient.playerId]: true, p_2: true },
        seq: 4,
      });
    });
    expect(latest.movesExhaustedByPlayer).toEqual({ [mockClient.playerId]: true, p_2: true });
  });
});

// ─── 4. useCoopFightSync Wave & Move-Exhaustion Reconciliation ───────────────

describe('useCoopFightSync Multi-Wave & Move-Limit Extensions', () => {
  it('emits onMovesExhausted once when movesLeft reaches 0 and advances multi-wave Hydra atomically', () => {
    const hydra = scaleAdventureLevelForCoop(getFinaleBossLevel('nebula-tri-hydra'), 2);
    const save = createNewSave();
    const initialRun = createRun(hydra, save, { seed: 777, overrides: { isCoop: true } });
    const dispatched: RunAction[] = [];
    const onMovesExhausted = jest.fn();

    let setSessionExternal!: React.Dispatch<React.SetStateAction<CoopCombatSession>>;
    let setRunExternal!: React.Dispatch<React.SetStateAction<RunState>>;
    let latestRun!: RunState;

    const SyncHarness: React.FC = () => {
      const [run, setRun] = useState<RunState>(initialRun);
      const runRef = useRef(run);
      runRef.current = run;
      latestRun = run;
      setRunExternal = setRun;

      const [session, setSession] = useState<CoopCombatSession>({
        state: {
          allyFighter: 'Sly Fox',
          allyName: 'Fox',
          allyHearts: 5,
          allyMaxHearts: 5,
          allyCaged: false,
          allyConnected: true,
          allyCombo: 0,
          localCaged: false,
          rescueProgress: 0,
          rescueNeeded: 3,
          sharedBossHp: hydra.foes[0].hp,
          sharedBossMaxHp: hydra.foes[0].hp,
          waveIndex: 0,
          totalWaves: 3,
          sharedOutcome: 'playing',
          inboundEvents: [],
        },
        callbacks: {
          onDealDamage: jest.fn(),
          onParryLanded: jest.fn(),
          onSynergyDelta: jest.fn(),
          onHeartStateChange: jest.fn(),
          onBoardCounterStatus: jest.fn(),
          onSendGift: jest.fn(),
          onMovesExhausted,
        },
      });
      setSessionExternal = setSession;

      useCoopFightSync({
        coopSession: session,
        run,
        runRef,
        ended: run.status === 'won' || run.status === 'lost',
        isVictory: run.status === 'won',
        inParryWindup: false,
        parryCounterAvailable: false,
        dispatch: action => {
          dispatched.push(action);
          setRun(prev => {
            const next = runReducer(prev, action);
            runRef.current = next;
            return next;
          });
        },
        later: () => undefined,
        onClearTaunting: () => undefined,
        effects: false,
        reducedMotion: true,
        conductor: { triggerHeal: () => undefined, triggerPowerup: () => undefined },
      });

      return null;
    };

    render(<SyncHarness />);

    // Server advances wave 0 -> 1 with Wave 2 HP
    act(() => {
      setSessionExternal(prev => ({
        ...prev,
        state: {
          ...prev.state,
          waveIndex: 1,
          sharedBossHp: hydra.foes[1].hp,
          sharedBossMaxHp: hydra.foes[1].hp,
        },
      }));
    });

    expect(latestRun.wave).toBe(1);
    expect(latestRun.foeMaxHp).toBe(hydra.foes[1].hp);
    expect(latestRun.foeHp).toBe(hydra.foes[1].hp);

    // Stale waveIndex (0 < local wave 1) must NEVER overwrite Wave 2 HP!
    act(() => {
      setSessionExternal(prev => ({
        ...prev,
        state: {
          ...prev.state,
          waveIndex: 0,
          sharedBossHp: 5,
          sharedBossMaxHp: hydra.foes[0].hp,
        },
      }));
    });
    expect(latestRun.wave).toBe(1);
    expect(latestRun.foeHp).toBe(hydra.foes[1].hp);

    // Move exhaustion fires onMovesExhausted exactly once
    act(() => {
      setRunExternal(prev => ({ ...prev, movesLeft: 0, manualMatches: 9 }));
    });
    expect(onMovesExhausted).toHaveBeenCalledTimes(1);
    expect(onMovesExhausted).toHaveBeenCalledWith(9);
  });
});

// ─── 5. UI Components & URL Routing ──────────────────────────────────────────

describe('Adventure Co-Op UI Components & URL Routing', () => {
  it('renders AdventureCoopModal (Create, Join, Invite URL copy, 8P roster, Leave)', async () => {
    const onCreateRoom = jest.fn();
    const onJoinRoom = jest.fn();
    const onLeaveRoom = jest.fn();

    const { getByTestId, rerender } = render(
      wrap(
        <AdventureCoopModal
          visible
          roomCode={null}
          connectionState="idle"
          isHost={false}
          players={[]}
          localPlayer={null}
          onCreateRoom={onCreateRoom}
          onJoinRoom={onJoinRoom}
          onLeaveRoom={onLeaveRoom}
          onToggleReady={jest.fn()}
          onClose={jest.fn()}
        />,
      ),
    );

    fireEvent.press(getByTestId('adv-coop-create-btn'));
    expect(onCreateRoom).toHaveBeenCalledTimes(1);

    fireEvent.changeText(getByTestId('adv-coop-join-input'), 'fox7');
    fireEvent.press(getByTestId('adv-coop-join-btn'));
    expect(onJoinRoom).toHaveBeenCalledWith('FOX7');

    // Active room state with 8 players
    const players8 = Array.from({ length: 8 }, (_, idx) => ({
      playerId: `p_${idx + 1}`,
      role: (idx === 0 ? 'host' : 'guest') as 'host' | 'guest',
      name: `Hero ${idx + 1}`,
      fighter: 'Orange Tabby' as const,
      ready: true,
      phaseReady: true,
      connected: true,
      hearts: 5,
      maxHearts: 5,
      caged: false,
      spectatingFight: false,
      movesExhausted: false,
    }));

    rerender(
      wrap(
        <AdventureCoopModal
          visible
          roomCode="FOX7"
          connectionState="connected"
          isHost
          players={players8}
          localPlayer={players8[0]}
          selectedLevelId="3-5"
          onCreateRoom={onCreateRoom}
          onJoinRoom={onJoinRoom}
          onLeaveRoom={onLeaveRoom}
          onToggleReady={jest.fn()}
          onClose={jest.fn()}
        />,
      ),
    );

    expect(getByTestId('adv-coop-room-code')).toBeTruthy();
    expect(getByTestId('adv-coop-slot-p_8')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId('adv-coop-copy-link-btn'));
    });
    expect(copyToClipboard).toHaveBeenCalledWith(
      expect.stringContaining('mode=adventure&coop=FOX7&level=3-5'),
    );

    fireEvent.press(getByTestId('adv-coop-leave-btn'));
    expect(onLeaveRoom).toHaveBeenCalledTimes(1);
  });

  it('renders AdventureCoopBanner & AdventureCoopPreviewBar for Host, Guest Ready, and Spectating states', () => {
    const onOpenModal = jest.fn();
    const { getByTestId } = render(
      wrap(
        <AdventureCoopBanner
          roomCode="ADV8"
          isHost
          connectedCount={3}
          connectionState="connected"
          onOpenModal={onOpenModal}
        />,
      ),
    );
    fireEvent.press(getByTestId('adv-coop-banner-open'));
    expect(onOpenModal).toHaveBeenCalledTimes(1);

    const onStart = jest.fn();
    const onReady = jest.fn();
    const players = [
      {
        playerId: 'p_host',
        role: 'host' as const,
        name: 'Host',
        fighter: 'Orange Tabby' as const,
        ready: true,
        phaseReady: true,
        connected: true,
        hearts: 5,
        maxHearts: 5,
        caged: false,
        spectatingFight: false,
        movesExhausted: false,
      },
      {
        playerId: 'p_guest',
        role: 'guest' as const,
        name: 'Guest',
        fighter: 'Sly Fox' as const,
        ready: false,
        phaseReady: false,
        connected: true,
        hearts: 5,
        maxHearts: 5,
        caged: false,
        spectatingFight: false,
        movesExhausted: false,
      },
    ];

    const hostBar = render(
      wrap(
        <AdventureCoopPreviewBar
          roomCode="ADV8"
          isHost
          players={players}
          localPlayer={players[0]}
          partySize={2}
          hpMultiplier={2}
          spectatingFight={false}
          canStartFight
          allGuestsReady={false}
          readyCount={1}
          connectedCount={2}
          isPreviewPhase
          onToggleReady={onReady}
          onStartPartyFight={onStart}
          onOpenPartyModal={onOpenModal}
        />,
      ),
    );
    expect(hostBar.getByTestId('adv-coop-hp-badge')).toBeTruthy();
    fireEvent.press(hostBar.getByTestId('adv-coop-preview-start'));
    expect(onStart).toHaveBeenCalledTimes(1);

    const guestBar = render(
      wrap(
        <AdventureCoopPreviewBar
          roomCode="ADV8"
          isHost={false}
          players={players}
          localPlayer={players[1]}
          partySize={2}
          hpMultiplier={2}
          spectatingFight={false}
          canStartFight={false}
          allGuestsReady={false}
          readyCount={1}
          connectedCount={2}
          isPreviewPhase
          onToggleReady={onReady}
          onStartPartyFight={onStart}
          onOpenPartyModal={onOpenModal}
        />,
      ),
    );
    fireEvent.press(guestBar.getByTestId('adv-coop-preview-ready-btn'));
    expect(onReady).toHaveBeenCalledTimes(1);

    const spectateBar = render(
      wrap(
        <AdventureCoopPreviewBar
          roomCode="ADV8"
          isHost={false}
          players={players}
          localPlayer={{ ...players[1], spectatingFight: true }}
          partySize={2}
          hpMultiplier={2}
          spectatingFight
          canStartFight={false}
          allGuestsReady={false}
          readyCount={1}
          connectedCount={2}
          isPreviewPhase={false}
          onToggleReady={onReady}
          onStartPartyFight={onStart}
          onOpenPartyModal={onOpenModal}
        />,
      ),
    );
    expect(spectateBar.getByTestId('adv-coop-preview-spectating')).toBeTruthy();
  });

  it('routes ?mode=adventure&coop=CODE straight into AdventureMode while keeping bare ?coop=CODE on Starfall Summit', () => {
    const url = buildAdventureCoopShareUrl({
      code: 'FOX7',
      levelId: '2-4',
      coopServer: 'https://coop.example.test',
    });
    const parsed = parseShareUrlParams(url);
    expect(parsed.mode).toBe('adventure');
    expect(parsed.coop).toBe('FOX7');
    expect(parsed.levelId).toBe('2-4');
    expect(parsed.coopServer).toBe('https://coop.example.test');

    const Game = require('@/components/Game').default;
    mockCapturedAdventureProps.mockClear();
    mockCapturedSpireProps.mockClear();

    const advView = render(
      wrap(
        <Game
          initialMode="adventure"
          initialCoopCode="FOX7"
          initialLevelId="2-4"
          initialCoopServer="https://coop.example.test"
        />,
      ),
    );
    expect(advView.getByTestId('mock-adventure-mode')).toBeTruthy();
    expect(mockCapturedAdventureProps).toHaveBeenCalledWith(
      expect.objectContaining({
        initialCoopCode: 'FOX7',
        initialCoopServer: 'https://coop.example.test',
        devLevelId: '2-4',
      }),
    );
    expect(mockCapturedSpireProps).not.toHaveBeenCalled();

    // Bare ?coop=CODE without mode=adventure stays on Starfall Summit
    mockCapturedAdventureProps.mockClear();
    mockCapturedSpireProps.mockClear();
    const summitView = render(wrap(<Game initialCoopCode="SUM8" />));
    expect(summitView.getByTestId('mock-spire-mode')).toBeTruthy();
    expect(mockCapturedSpireProps).toHaveBeenCalledWith(
      expect.objectContaining({ initialCoopCode: 'SUM8' }),
    );
  });

  it('builds Adventure fight damage comparison excluding mid-fight spectators and renders CoopDamageComparisonCard', () => {
    const players = [
      makePlayer({ playerId: 'p_1', role: 'host', name: 'Host', fighter: 'Orange Tabby' }),
      makePlayer({ playerId: 'p_2', role: 'guest', name: 'Fox', fighter: 'Sly Fox' }),
      makePlayer({ playerId: 'p_3', role: 'guest', name: 'Corgi', fighter: 'Corgi' }),
      makePlayer({
        playerId: 'p_4',
        role: 'guest',
        name: 'Spectator',
        fighter: 'Panda',
        spectatingFight: true,
      }),
    ];
    const fight: CoopFightSnapshot = {
      fightId: 'cmp-1',
      nodeId: '3-5',
      levelId: '3-5',
      foeName: 'Busy Beaver',
      bossHp: 0,
      bossMaxHp: 3000,
      waveIndex: 0,
      totalWaves: 1,
      activeFighterIds: ['p_1', 'p_2', 'p_3'],
      startedAt: 1000,
      endedAt: 31000,
      timerSec: 76,
      parryPhase: 'calm',
      parryMsLeft: 0,
      parryDurationMs: 0,
      parryStallsUsed: 0,
      boardHasCounter: {},
      fairnessStalled: false,
      synergy: createEmptySynergyCounters(),
      damageByPlayer: { p_1: 1400, p_2: 900, p_3: 700 },
      setsByPlayer: { p_1: 8, p_2: 6, p_3: 5 },
      totalParries: 2,
      outcome: 'victory',
    };

    const cmp = buildAdventureFightComparison(fight, players, 'p_1');
    expect(cmp.players.map(p => p.playerId)).toEqual(['p_1', 'p_2', 'p_3']);
    const view = render(
      wrap(<CoopDamageComparisonCard comparison={cmp} testID="adv-coop-results-damage-card" />),
    );
    expect(view.getByTestId('adv-coop-results-damage-card')).toBeTruthy();
    expect(view.getByTestId('coop-damage-player-local')).toBeTruthy();
  });

  it('reconciles dropped PLAYER_MOVES_EXHAUSTED & PLAYER_HEART_UPDATE(0) on reconnect and 2s watchdog, and requests snapshot when all fighters appear done', () => {
    jest.useFakeTimers();
    try {
      const level = getLevel('1-4');
      const save = createNewSave();
      const baseRun = createRun(level, save, { seed: 91, overrides: { isCoop: true } });
      const onMovesExhausted = jest.fn();
      const onHeartStateChange = jest.fn();
      const onRequestSnapshot = jest.fn();
      const onReportTimeout = jest.fn();

      const makeSession = (overrides: Partial<CoopCombatSession['state']> = {}): CoopCombatSession => ({
        state: {
          allyFighter: 'Orange Tabby',
          allyName: 'Mom',
          allyHearts: 0,
          allyMaxHearts: 3,
          allyCaged: true,
          allyConnected: true,
          allyCombo: 0,
          allies: [
            {
              playerId: 'p_mom',
              fighter: 'Orange Tabby',
              name: 'Mom',
              hearts: 0,
              maxHearts: 3,
              caged: true,
              rescueProgress: 0,
              rescueNeeded: 3,
              connected: true,
              combo: 0,
            },
          ],
          localCaged: false,
          localMovesExhausted: true,
          serverLocalMovesExhausted: false,
          serverLocalHearts: 3,
          serverLocalMaxHearts: 3,
          connected: false,
          rescueProgress: 0,
          rescueNeeded: 3,
          sharedBossHp: 1200,
          sharedBossMaxHp: 3300,
          sharedOutcome: 'playing',
          inboundEvents: [],
          ...overrides,
        },
        callbacks: {
          onDealDamage: jest.fn(),
          onParryLanded: jest.fn(),
          onSynergyDelta: jest.fn(),
          onHeartStateChange,
          onBoardCounterStatus: jest.fn(),
          onSendGift: jest.fn(),
          onMovesExhausted,
          onReportTimeout,
          onRequestSnapshot,
        },
      });

      const Harness: React.FC<{ run: RunState; session: CoopCombatSession }> = ({ run, session }) => {
        const runRef = useRef(run);
        runRef.current = run;
        useCoopFightSync({
          coopSession: session,
          run,
          runRef,
          ended: false,
          isVictory: false,
          inParryWindup: false,
          parryCounterAvailable: false,
          dispatch: jest.fn(),
          later: jest.fn(),
          onClearTaunting: jest.fn(),
          conductor: { triggerHeal: jest.fn(), triggerPowerup: jest.fn() },
        });
        return null;
      };

      // Player 1 runs out of moves while disconnected (dropped packet): serverLocalMovesExhausted stays false
      const exhaustedRun: RunState = { ...baseRun, movesLeft: 0, manualMatches: 11 };
      const view = render(<Harness run={exhaustedRun} session={makeSession({ connected: false })} />);
      expect(onMovesExhausted).toHaveBeenCalledTimes(1);

      // Reconnecting automatically retries PLAYER_MOVES_EXHAUSTED because server has not ACKed!
      onMovesExhausted.mockClear();
      view.rerender(<Harness run={exhaustedRun} session={makeSession({ connected: true })} />);
      expect(onMovesExhausted).toHaveBeenCalledTimes(1);

      // Watchdog retries every 2s while still unacked
      act(() => {
        jest.advanceTimersByTime(2100);
      });
      expect(onMovesExhausted).toHaveBeenCalledTimes(2);

      // Once server ACKs movesExhausted, watchdog sees local done + ally caged while still playing -> calls onRequestSnapshot!
      view.rerender(
        <Harness
          run={exhaustedRun}
          session={makeSession({ connected: true, serverLocalMovesExhausted: true })}
        />,
      );
      act(() => {
        jest.advanceTimersByTime(2100);
      });
      expect(onRequestSnapshot).toHaveBeenCalledTimes(1);

      // Same resilience for dropped PLAYER_HEART_UPDATE(0) on a caged player!
      onHeartStateChange.mockClear();
      const cagedRun: RunState = { ...baseRun, hearts: 0, caged: true };
      view.rerender(
        <Harness
          run={cagedRun}
          session={makeSession({ connected: true, localCaged: false, serverLocalHearts: 1, serverLocalMovesExhausted: true })}
        />,
      );
      expect(onHeartStateChange).toHaveBeenCalledWith({ hearts: 0, maxHearts: cagedRun.maxHearts, caged: true });
      act(() => {
        jest.advanceTimersByTime(2100);
      });
      expect(onHeartStateChange.mock.calls.length).toBeGreaterThanOrEqual(2);

      view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shields out-of-moves Co-Op players from tickClock/INVALID/USE_HINT and prevents timed Adventure Co-Op timeout from killing the boss', () => {
    // 1. Out-of-moves Co-Op player is shielded from tickClock bombs/enemy attacks and INVALID/USE_HINT
    const w1Level = getLevel('1-9'); // has timeBombs hazard + moves limit
    const save = createNewSave();
    const baseW1 = createRun(w1Level, save, { seed: 404, overrides: { isCoop: true } });
    const exhaustedW1: RunState = {
      ...baseW1,
      movesLeft: 0,
      hearts: 2,
      board: baseW1.board.map((c, idx) =>
        idx === 0 ? { ...c, hasCountdown: true, countdownTimer: 0.2 } : c,
      ),
      timeBombIds: [baseW1.board[0].id],
    };
    const afterTick = runReducer(exhaustedW1, { type: 'TICK', ms: 1000 });
    expect(afterTick.hearts).toBe(2);
    expect(afterTick.caged).toBeFalsy();
    expect(runReducer(exhaustedW1, { type: 'INVALID', cards: exhaustedW1.board.slice(0, 3) })).toBe(exhaustedW1);
    expect(runReducer(exhaustedW1, { type: 'USE_HINT' })).toBe(exhaustedW1);

    // 2. Timed Adventure Co-Op fight hitting timeLeft <= 0 waits for server instead of ending locally as 'won'/'survived'
    const timedLevel = getLevel('2-1');
    const baseW2 = createRun(timedLevel, save, { seed: 505, overrides: { isCoop: true } });
    const nearTimeout: RunState = { ...baseW2, timeLeft: 0.2 };
    const atTimeout = runReducer(nearTimeout, { type: 'TICK', ms: 500 });
    expect(atTimeout.timeLeft).toBe(0);
    expect(atTimeout.status).toBe('playing');
    expect(atTimeout.endReason).toBeNull();
  });
});
