/**
 * Starfall Summit & Co-Op Playtest Overhaul Regression Suite.
 *
 * Covers every requirement from Jared & Ash's Co-Op Summit playtest:
 *  1. Ash's stuck Ready button after battle (stale phaseReady cleared on FIGHT_ENDED,
 *     queued Ready + auto-reconnect when disconnected, fight->reward lethal flush,
 *     lagging local phase reconciliation).
 *  2. Ash's rejoin wipe to Lv 1 Orange Tabby (mid-climb leaveRoom preserves identity +
 *     Corgi build across tab/storage reload; reconstructCoopRunFromSnapshot hydrates full
 *     build from DO snapshot even with zero local storage).
 *  3. Locked Before Battle exit in Co-Op + server/run-locked non-rerollable challenges.
 *  4. Understudy-only weapon ordering UI (hidden everywhere unless holding `understudy`).
 *  5. Co-Op combat rules: player-specific counters, shared battle timer, non-repeating
 *     back-to-back bonus challenges.
 *  6. Summit progression overhaul: 1 static synergistic damaging starter weapon per fighter,
 *     Evolutions ONLY from Elites, $150 Evolution Reroll, 2x Vault gold, 1-Act 9-row Summit.
 *  7. Selectable teammate Damage Breakdown on post-battle & end screens.
 */
import React, { useRef, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FIGHTERS } from '@/adventure/data/fighters';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';
import { createRun } from '@/adventure/engine/run';
import { createRng } from '@/adventure/engine/rng';
import type {
  CoopCombatCallbacks,
  CoopCombatSession,
  CoopCombatState,
  RunAction,
  RunState,
} from '@/adventure/types';
import {
  useCoopFightSync,
  type CoopCombatTimeSyncCallbacks,
  type CoopCombatTimeSyncState,
} from '@/adventure/hooks/useCoopFightSync';
import {
  createEmptySynergyCounters,
  type CoopPlayerDamageBreakdown,
  type CoopRoomSnapshot,
  type CoopServerMessage,
} from '@/coop/protocol';
import {
  FINAL_SUMMIT_ACT,
  STARTER_KITS,
  generateSpireEncounter,
} from '@/spire/data/encounters';
import { SUMMIT_MAP_ROWS, reachableNodeIds } from '@/spire/engine/mapGen';
import { spireEncounterToLevel } from '@/spire/engine/bridge';
import { generateSpireChallenges } from '@/spire/engine/challenges';
import {
  EVOLUTION_REROLL_COST,
  buildShopState,
  cancelSpirePreview,
  claimTreasure,
  completeSpireBattle,
  createSpireRun,
  enterEndlessSpire,
  finishSpireRewards,
  grantSpireWeapon,
  rerollRewardEvolutions,
  selectSpireNode,
  vaultBaseCoins,
  vaultBonusCoins,
} from '@/spire/engine/runState';
import type { CoopClientLike, CoopClientOptions, CoopConnectionStatus } from '@/spire/hooks/coopContracts';
import {
  reconstructCoopRunFromSnapshot,
  serializeSpireBuildForCoop,
  useCoopSummit,
  type UseCoopSummitResult,
} from '@/spire/hooks/useCoopSummit';
import SpireBeltBar from '@/spire/components/SpireBeltBar';
import SpireBuildModal from '@/spire/components/SpireBuildModal';
import SpireMap from '@/spire/components/SpireMap';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import type { CoopDamageComparison, SpireRun } from '@/spire/types';
import { storage } from '@/utils/storage';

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
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{ui}</SafeAreaProvider>
);

const collectText = (node: unknown, out: string[] = []): string => {
  if (node == null) return out.join(' ');
  if (typeof node === 'string' || typeof node === 'number') {
    const s = String(node).trim();
    if (s) out.push(s);
    return out.join(' ');
  }
  if (Array.isArray(node)) {
    for (const c of node) collectText(c, out);
    return out.join(' ');
  }
  if (typeof node === 'object') {
    const obj = node as { props?: Record<string, unknown>; children?: unknown[] };
    if (typeof obj.props?.accessibilityLabel === 'string') out.push(obj.props.accessibilityLabel);
    if (obj.children) collectText(obj.children, out);
  }
  return out.join(' ');
};

class MockCoopClient implements CoopClientLike {
  playerId: string;
  sessionToken: string | null = 'tok-ash';
  snapshot: CoopRoomSnapshot | null = null;
  status: CoopConnectionStatus = 'connected';
  socketOpen = true;
  private snapCbs = new Set<(s: CoopRoomSnapshot) => void>();
  private msgCbs = new Set<(m: CoopServerMessage) => void>();
  private statusCbs = new Set<(s: CoopConnectionStatus) => void>();
  private errCbs = new Set<(e: { code: string; message: string }) => void>();

  connectCalls: { code: string; opts?: Record<string, unknown> }[] = [];
  phaseReadyCalls: { ready: boolean; opts?: Record<string, unknown> }[] = [];
  dealDamageCalls: { amount: number; combo: number }[] = [];
  cancelPreviewCalls = 0;
  reconnectCalls = 0;
  syncPlayerStateCalls: unknown[] = [];

  constructor(opts: CoopClientOptions) {
    this.playerId = opts.playerId ?? 'p_ash';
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
  getLocalPlayer() {
    return this.snapshot?.players.find(p => p.playerId === this.playerId) ?? null;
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
  onStatusChange(cb: (s: CoopConnectionStatus) => void) {
    this.statusCbs.add(cb);
    return () => {
      this.statusCbs.delete(cb);
    };
  }
  getRoomCode() {
    return this.snapshot?.code ?? 'ASH1';
  }
  getAllyPlayer() {
    return this.snapshot?.players.find(p => p.playerId !== this.playerId) ?? null;
  }
  setPhase = jest.fn(() => true);
  send = jest.fn(() => true);
  requestSnapshot = jest.fn(() => true);
  onError(cb: (e: { code: string; message: string }) => void) {
    this.errCbs.add(cb);
    return () => {
      this.errCbs.delete(cb);
    };
  }
  emitSnapshot(snap: CoopRoomSnapshot) {
    this.snapshot = snap;
    for (const cb of this.snapCbs) cb(snap);
  }
  emitMessage(msg: CoopServerMessage) {
    for (const cb of this.msgCbs) cb(msg);
  }
  emitStatus(st: CoopConnectionStatus) {
    this.status = st;
    for (const cb of this.statusCbs) cb(st);
  }

  createAndJoin = jest.fn(async () => ({
    code: 'ASH1',
    serverUrl: 'http://127.0.0.1:8787',
    wsPath: '/room/ASH1/ws',
  }));
  connect = jest.fn((code: string, opts?: Record<string, unknown>) => {
    this.connectCalls.push({ code, opts });
  });
  disconnect = jest.fn(() => {
    this.socketOpen = false;
  });
  reconnectNow = jest.fn(() => {
    this.reconnectCalls += 1;
    this.socketOpen = true;
  });
  dispose = jest.fn();
  leaveLobby = jest.fn(() => true);
  updateLobby = jest.fn(() => true);
  startClimb = jest.fn(() => true);
  voteNode = jest.fn(() => true);
  cancelPreview = jest.fn(() => {
    this.cancelPreviewCalls += 1;
    return true;
  });
  setPhaseReady = jest.fn((ready: boolean, opts?: Record<string, unknown>) => {
    this.phaseReadyCalls.push({ ready, opts });
    return this.socketOpen;
  });
  startFight = jest.fn(() => true);
  dealDamage = jest.fn((p: { amount: number; combo: number }) => {
    this.dealDamageCalls.push(p);
    return true;
  });
  reportParry = jest.fn(() => true);
  sendSynergyDelta = jest.fn(() => true);
  sendTimeDelta = jest.fn(() => true);
  updateHearts = jest.fn(() => true);
  reportBoardCounterStatus = jest.fn(() => true);
  reportFightTimeout = jest.fn(() => true);
  sendGift = jest.fn(() => true);
  sendEmote = jest.fn(() => true);
  syncPlayerState = jest.fn((build: unknown) => {
    this.syncPlayerStateCalls.push(build);
    return true;
  });
  submitFightBreakdown = jest.fn(() => true);
}

const makeRoomSnapshot = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot => ({
  code: 'ASH1',
  phase: 'reward',
  createdAt: 1000,
  updatedAt: 2000,
  seed: 7777,
  ascension: 0,
  themePacks: [],
  act: 1,
  floor: 5,
  currentNodeId: 'a1-r4-c0',
  players: [
    {
      playerId: 'p_jared',
      role: 'host',
      name: 'Jared',
      fighter: 'Orange Tabby',
      ready: true,
      connected: true,
      lastSeenAt: 2000,
      hearts: 6,
      maxHearts: 6,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      votedNodeId: null,
      phaseReady: false,
    },
    {
      playerId: 'p_ash',
      role: 'guest',
      name: 'Ash',
      fighter: 'Corgi',
      ready: true,
      connected: true,
      lastSeenAt: 2000,
      hearts: 5,
      maxHearts: 6,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      votedNodeId: null,
      phaseReady: false,
    },
  ],
  mapVotes: {},
  phaseReady: {},
  fight: null,
  seq: 10,
  ...overrides,
});

describe('1 & 2. Critical Bugs — Ash Stuck Ready Button & Rejoin Wipe to Lv 1 Orange', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
    storage.remove('spire_coop_resumable_v1_ASH1');
  });

  it('clears stale phaseReady on FIGHT_ENDED, queues & auto-retries Ready across disconnects, and flushes lethal fight->reward races', () => {
    let latestClient!: MockCoopClient;
    let latestCoop!: UseCoopSummitResult;
    let setRunExternal!: React.Dispatch<React.SetStateAction<SpireRun | null>>;

    const Harness: React.FC = () => {
      const [run, setRun] = useState<SpireRun | null>(null);
      const [inSetup, setInSetup] = useState(true);
      setRunExternal = setRun;
      const coop = useCoopSummit({
        selectedFighter: 'Corgi',
        ascension: 0,
        seed: 7777,
        run,
        inSetup,
        onSetCoopRun: (next, opts) => {
          setRun(next);
          if (opts?.enterRun) setInSetup(false);
          if (opts?.exitToSetup) setInSetup(true);
        },
        clientFactory: opts => {
          latestClient = new MockCoopClient(opts);
          return latestClient;
        },
      });
      latestCoop = coop;
      return null;
    };

    const view = render(<Harness />);
    try {
      act(() => {
        latestCoop.joinRoom('ASH1');
      });

      // Stale phaseReady from preview is present right before FIGHT_ENDED
      const staleSnap = makeRoomSnapshot({
        phase: 'fight',
        phaseReady: { p_ash: true, p_jared: true },
        fight: {
          fightId: 'f-1',
          nodeId: 'a1-r4-c0',
          foeName: 'Direwolf',
          bossHp: 0,
          bossMaxHp: 1200,
          waveIndex: 0,
          totalWaves: 1,
          startedAt: 1000,
          timerSec: 165,
          parryPhase: 'calm',
          parryMsLeft: 8000,
          parryDurationMs: 8000,
          parryStallsUsed: 0,
          boardHasCounter: {},
          fairnessStalled: false,
          synergy: createEmptySynergyCounters(),
          damageByPlayer: { p_ash: 700, p_jared: 500 },
          setsByPlayer: { p_ash: 9, p_jared: 8 },
          totalParries: 2,
          outcome: 'victory',
        },
      });

      act(() => {
        latestClient.emitSnapshot(staleSnap);
      });
      expect(latestCoop.phaseReadyByPlayer.p_ash).toBe(true);

      // FIGHT_ENDED MUST clear phaseReady so Ash's Ready button is NEVER pre-locked!
      act(() => {
        latestClient.emitMessage({
          type: 'FIGHT_ENDED',
          outcome: 'victory',
          reason: 'boss_ko',
          fight: staleSnap.fight!,
          nextPhase: 'reward',
          seq: 11,
        });
      });
      expect(latestCoop.phaseReadyByPlayer.p_ash).toBeFalsy();

      // Put Ash locally on reward while simulating a dropped WebSocket
      const ashRun: SpireRun = {
        ...createSpireRun('Corgi', 0, 7777),
        phase: 'reward',
        coopRoomCode: 'ASH1',
        coopPartySize: 2,
        reward: {
          nodeKind: 'skirmish',
          foeName: 'Direwolf',
          coinsEarned: 55,
          parryBonusCoins: 0,
          dpm: 500,
          biggestHit: 90,
          parries: 1,
          perfectParries: 0,
          weaponOptions: [],
          weaponClaimed: true,
          weaponRerolled: false,
          skillOptions: [],
          skillClaimed: true,
          isActBoss: false,
        },
      };
      act(() => {
        setRunExternal(ashRun);
      });

      // Socket drops right before Ash taps Ready: markPhaseReady queues it & triggers reconnectNow()
      latestClient.socketOpen = false;
      latestClient.phaseReadyCalls = [];
      act(() => {
        latestCoop.markPhaseReady('map');
      });
      expect(latestClient.reconnectCalls).toBe(1);

      // Socket reconnects & server sends reward SNAPSHOT -> queued Ready flushes automatically!
      latestClient.socketOpen = true;
      act(() => {
        latestClient.emitSnapshot(makeRoomSnapshot({ phase: 'reward', phaseReady: {} }));
      });
      expect(latestClient.phaseReadyCalls.length).toBeGreaterThanOrEqual(2);
      expect(latestClient.phaseReadyCalls[latestClient.phaseReadyCalls.length - 1]).toEqual({
        ready: true,
        opts: { nextPhase: 'map' },
      });

      // Race check: local finished fight ('reward'), server still thinks boss has 25 HP in 'fight'
      latestClient.dealDamageCalls = [];
      act(() => {
        latestClient.emitSnapshot(
          makeRoomSnapshot({
            phase: 'fight',
            fight: { ...staleSnap.fight!, bossHp: 25, outcome: 'active' },
          })
        );
      });
      act(() => {
        latestCoop.markPhaseReady('map');
      });
      expect(latestClient.dealDamageCalls).toEqual([{ amount: 25, combo: 0 }]);
    } finally {
      view.unmount();
    }
  });

  it('preserves Ash Corgi identity & full build across mid-climb leaveRoom + sessionStorage wipe + rejoin, and hydrates from DO build snapshot on cold devices', () => {
    const clients: MockCoopClient[] = [];
    let latestCoop!: UseCoopSummitResult;
    const latestRunRef: { current: SpireRun | null } = { current: null };
    let setRunExternal!: React.Dispatch<React.SetStateAction<SpireRun | null>>;

    // Build a late-Act-1 Corgi run with 4 upgraded weapons, unlocked evolution, gold & skills
    let ashCorgi = createSpireRun('Corgi', 0, 7777);
    ashCorgi = grantSpireWeapon(ashCorgi, 'war-drum', 3);
    ashCorgi = grantSpireWeapon(ashCorgi, 'snowball', 2);
    ashCorgi = grantSpireWeapon(ashCorgi, 'understudy', 2);
    const corgiEvo = evolutionsForWeapon(ashCorgi.weapons[0])[0].id;
    ashCorgi = {
      ...ashCorgi,
      coopRoomCode: 'ASH1',
      coopPartySize: 2,
      floor: 6,
      coins: 285,
      hearts: 5,
      maxHearts: 7,
      unlockedEvolutions: [corgiEvo],
      equippedEvolutions: { [ashCorgi.weapons[0]]: corgiEvo },
      skillNodes: ['corgi-0-1', 'corgi-0-2'],
      upgrades: { ...ashCorgi.upgrades, 'power-core': 2 },
    };

    // 1. Cold device / wiped localStorage hydration directly from DO snapshot `player.build`
    const serialized = serializeSpireBuildForCoop(ashCorgi);
    const snapWithBuild = makeRoomSnapshot({
      phase: 'map',
      floor: 6,
      players: [
        makeRoomSnapshot().players[0],
        {
          ...makeRoomSnapshot().players[1],
          fighter: 'Corgi',
          hearts: 5,
          maxHearts: 7,
          build: serialized,
        },
      ],
    });
    const hydratedCold = reconstructCoopRunFromSnapshot(snapWithBuild, snapWithBuild.players[1]);
    expect(hydratedCold.fighter).toBe('Corgi');
    expect(hydratedCold.weapons).toEqual(ashCorgi.weapons);
    expect(hydratedCold.weaponLevels).toEqual(ashCorgi.weaponLevels);
    expect(hydratedCold.coins).toBe(285);
    expect(hydratedCold.hearts).toBe(5);
    expect(hydratedCold.maxHearts).toBe(7);
    expect(hydratedCold.unlockedEvolutions).toEqual([corgiEvo]);
    expect(hydratedCold.equippedEvolutions).toEqual({ [ashCorgi.weapons[0]]: corgiEvo });
    expect(hydratedCold.skillNodes).toEqual(['corgi-0-1', 'corgi-0-2']);
    expect(hydratedCold.upgrades['power-core']).toBe(2);

    // 2. Client mid-climb exit (`leaveRoom`) + browser tab restart (clear sessionStorage) -> rejoin!
    const Harness: React.FC = () => {
      const [run, setRun] = useState<SpireRun | null>(null);
      const [inSetup, setInSetup] = useState(true);
      latestRunRef.current = run;
      setRunExternal = setRun;
      // Intentionally default selectedFighter to 'Orange Tabby' (the menu default that caused Ash's bug!)
      const coop = useCoopSummit({
        selectedFighter: 'Orange Tabby',
        ascension: 0,
        seed: 7777,
        run,
        inSetup,
        onSetCoopRun: (next, opts) => {
          setRun(next);
          if (opts?.enterRun) setInSetup(false);
          if (opts?.exitToSetup) setInSetup(true);
        },
        clientFactory: opts => {
          const c = new MockCoopClient(opts);
          clients.push(c);
          return c;
        },
      });
      latestCoop = coop;
      return null;
    };

    const view = render(<Harness />);
    try {
      act(() => {
        latestCoop.joinRoom('ASH1');
      });
      act(() => {
        clients[0].emitSnapshot(snapWithBuild);
        setRunExternal(ashCorgi);
      });

      // Ash exits the room mid-climb!
      act(() => {
        latestCoop.leaveRoom();
      });

      // Simulate closing & reopening browser tab (sessionStorage cleared)
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.clear();
      }

      // Ash re-enters room code 'ASH1' while setup picker defaults to 'Orange Tabby'
      act(() => {
        latestCoop.joinRoom('ASH1');
      });
      const rejoinClient = clients[clients.length - 1];
      expect(rejoinClient.connectCalls[0].opts?.playerId).toBe('p_ash');
      expect(rejoinClient.connectCalls[0].opts?.fighter).toBe('Corgi');
      expect(rejoinClient.connectCalls[0].opts?.sessionToken).toBe('tok-ash');

      // Server sends authoritative snapshot -> Ash is back as her exact Corgi build (NOT Lv 1 Orange!)
      act(() => {
        rejoinClient.emitSnapshot(snapWithBuild);
      });
      expect(latestRunRef.current?.fighter).toBe('Corgi');
      expect(latestRunRef.current?.weapons).toEqual(ashCorgi.weapons);
      expect(latestRunRef.current?.coins).toBe(285);
      expect(latestRunRef.current?.unlockedEvolutions).toEqual([corgiEvo]);
    } finally {
      view.unmount();
    }
  });
});

describe('3 & 4. Locked Before Battle & Understudy-Only Weapon Ordering UI', () => {
  it('hides Back to Map in Co-Op SpireEncounterPreview, locks cancelPreview(), and never rerolls node bonus challenges', () => {
    let run = createSpireRun('Sly Fox', 0, 5151);
    const firstNodeId = reachableNodeIds(run.map, null)[0];
    const inPreview = selectSpireNode(run, firstNodeId);
    const firstChallenges = inPreview.activeEncounter!.challenges!;
    expect(firstChallenges.length).toBeGreaterThan(0);

    // Even in solo, exiting and re-entering the same node keeps identical locked bonus challenges
    const backedOut = cancelSpirePreview(inPreview);
    const reEntered = selectSpireNode(backedOut, firstNodeId);
    expect(reEntered.activeEncounter!.challenges).toEqual(firstChallenges);

    // In Co-Op, SpireEncounterPreview NEVER renders Back to Map even if onBack is passed
    const onBack = jest.fn();
    const preview = render(
      wrap(
        <SpireEncounterPreview
          run={{ ...inPreview, coopPartySize: 2, coopRoomCode: 'ASH1' }}
          encounter={inPreview.activeEncounter!}
          coopReady={{
            allyName: 'Jared',
            localReady: false,
            allyReady: false,
            allyConnected: true,
          }}
          onFight={() => {}}
          onBack={onBack}
          onInspectBuild={() => {}}
        />
      )
    );
    expect(preview.queryByTestId('spire-preview-back')).toBeNull();
    expect(collectText(preview.toJSON())).not.toContain('Back to Map');
  });

  it('hides ALL weapon ordering UI when the player does NOT hold Understudy, and shows it when holding Understudy', () => {
    const base = createSpireRun('Orange Tabby', 0, 2026);
    const withoutUnderstudy = grantSpireWeapon(base, 'war-drum', 2);
    const withUnderstudy = grantSpireWeapon(withoutUnderstudy, 'understudy', 2);
    const onReorder = jest.fn();

    // 1. SpireBeltBar
    const beltNo = render(
      wrap(<SpireBeltBar run={withoutUnderstudy} onReorder={onReorder} testIDPrefix="belt-no" />)
    );
    expect(beltNo.queryByTestId('belt-no-right-0')).toBeNull();
    expect(beltNo.queryByTestId('belt-no-left-1')).toBeNull();
    expect(collectText(beltNo.toJSON())).not.toContain('Order matters for Understudy');

    const beltYes = render(
      wrap(<SpireBeltBar run={withUnderstudy} onReorder={onReorder} testIDPrefix="belt-yes" />)
    );
    expect(beltYes.getByTestId('belt-yes-right-0')).toBeTruthy();
    expect(collectText(beltYes.toJSON())).toContain('Order matters for Understudy');
    fireEvent.press(beltYes.getByTestId('belt-yes-right-0'));
    expect(onReorder).toHaveBeenCalledWith(0, 1);

    // 2. SpireBuildModal
    const modalNo = render(
      wrap(<SpireBuildModal visible run={withoutUnderstudy} onReorderWeapon={onReorder} onClose={() => {}} />)
    );
    expect(collectText(modalNo.toJSON())).not.toContain('◀ Left');
    expect(collectText(modalNo.toJSON())).not.toContain('Right ▶');
    expect(collectText(modalNo.toJSON())).not.toContain('Order matters for Understudy');

    const modalYes = render(
      wrap(<SpireBuildModal visible run={withUnderstudy} onReorderWeapon={onReorder} onClose={() => {}} />)
    );
    expect(collectText(modalYes.toJSON())).toContain('◀ Left');
    expect(collectText(modalYes.toJSON())).toContain('Right ▶');

    // 3. SpireMap
    const mapNo = render(
      wrap(
        <SpireMap
          run={withoutUnderstudy}
          onSelectNode={() => {}}
          onReorderWeapon={onReorder}
        />
      )
    );
    expect(collectText(mapNo.toJSON())).not.toContain('BELT ORDER');

    const mapYes = render(
      wrap(
        <SpireMap
          run={withUnderstudy}
          onSelectNode={() => {}}
          onReorderWeapon={onReorder}
        />
      )
    );
    expect(collectText(mapYes.toJSON())).toContain('BELT ORDER');
  });
});

describe('5. Co-Op Combat Rules — Player-Specific Counters, Shared Timer & Challenge Variety', () => {
  it('never clears/staggers local player enemy counter on ally cross_parry, and syncs shared battle timer bidirectionally', () => {
    const dispatched: Record<string, unknown>[] = [];
    const onTimeDelta = jest.fn();
    const initialRun = createRun(getLevel('1-7'), createNewSave(), { seed: 42 });
    const runWithTimer: RunState = { ...initialRun, timeLeft: 165, timeCap: 165 };

    let notifyOutbound!: (action: RunAction, before: RunState, next: RunState) => void;
    let setSessionExternal!: React.Dispatch<React.SetStateAction<CoopCombatSession>>;

    const makeSession = (
      stateOver: Partial<CoopCombatState & CoopCombatTimeSyncState> = {}
    ): CoopCombatSession => ({
      state: {
        allyFighter: 'Corgi',
        allyName: 'Ash',
        allyHearts: 5,
        allyMaxHearts: 6,
        allyCaged: false,
        allyRescueProgress: 0,
        allyRescueNeeded: 3,
        allyConnected: true,
        allyCombo: 0,
        giftCharge: 0,
        giftChargeMax: 3,
        localCaged: false,
        rescueProgress: 0,
        rescueNeeded: 3,
        sharedBossHp: 900,
        sharedBossMaxHp: 900,
        sharedOutcome: 'playing',
        inboundEvents: [],
        ...stateOver,
      } as CoopCombatState,
      callbacks: {
        onDealDamage: jest.fn(),
        onParryLanded: jest.fn(),
        onSynergyDelta: jest.fn(),
        onHeartStateChange: jest.fn(),
        onBoardCounterStatus: jest.fn(),
        onSendGift: jest.fn(),
        onTimeDelta,
      } as CoopCombatCallbacks & CoopCombatTimeSyncCallbacks,
    });

    const Harness: React.FC = () => {
      const [session, setSession] = useState<CoopCombatSession>(() => makeSession());
      setSessionExternal = setSession;
      const runRef = useRef(runWithTimer);
      const later = useRef((_fn: () => void) => {}).current;
      const clearTaunting = useRef(() => {}).current;
      const conductor = useRef({ triggerHeal: () => {}, triggerPowerup: () => {} }).current;
      const sync = useCoopFightSync({
        coopSession: session,
        run: runWithTimer,
        runRef,
        ended: false,
        isVictory: false,
        inParryWindup: true,
        parryCounterAvailable: true,
        dispatch: a => {
          dispatched.push(a as unknown as Record<string, unknown>);
        },
        later,
        onClearTaunting: clearTaunting,
        conductor,
      });
      notifyOutbound = sync.notifyCoopOutbound;
      return null;
    };

    const view = render(<Harness />);
    try {
      dispatched.length = 0;

      // Ally lands a parry -> MUST NOT dispatch any parry override into COOP_SYNC_BOSS!
      act(() => {
        setSessionExternal(
          makeSession({
            inboundEvents: [
              {
                id: 'parry-1',
                kind: 'cross_parry',
                perfect: true,
                staggerMs: 6000,
                allyPlayerId: 'p_ash',
                allyName: 'Ash',
              },
            ],
          })
        );
      });
      const parryDispatches = dispatched.filter(a => a.type === 'COOP_SYNC_BOSS' && a.parry);
      expect(parryDispatches).toEqual([]);

      // Server pushes a shared timer sync -> MUST dispatch COOP_SYNC_TIME!
      act(() => {
        setSessionExternal(
          makeSession({
            sharedTimeRemainingMs: 142_000,
            sharedTimeReceivedAtMs: Date.now(),
            sharedTimeSyncSeq: 7,
          })
        );
      });
      const timeDispatches = dispatched.filter(a => a.type === 'COOP_SYNC_TIME');
      expect(timeDispatches.length).toBeGreaterThanOrEqual(1);
      expect(Number(timeDispatches[0].timeLeft)).toBeCloseTo(142, 0);

      // Local non-TICK action adds +6s battle time -> MUST propagate onTimeDelta(+6) to room!
      act(() => {
        notifyOutbound(
          { type: 'MATCH', cards: [], hinted: false },
          { ...runWithTimer, timeLeft: 142 },
          { ...runWithTimer, timeLeft: 148 }
        );
      });
      expect(onTimeDelta).toHaveBeenCalledWith(6);
    } finally {
      view.unmount();
    }
  });

  it('never rolls the same bonus challenge kind back-to-back across consecutive battles', () => {
    let run = createSpireRun('Emperor Penguin', 0, 9999);
    let prevKinds: string[] = [];
    for (let i = 0; i < 25; i++) {
      const enc = generateSpireEncounter({
        act: 1,
        row: i % 6,
        kind: i % 3 === 2 ? 'elite' : 'skirmish',
        ascension: 0,
        rng: createRng(1000 + i * 313),
        id: `b-${i}`,
      });
      const rolled = generateSpireChallenges(run, enc, createRng(2000 + i * 997));
      expect(rolled).toHaveLength(2);
      const kinds = rolled.map(c => c.challenge.kind);
      // Zero duplicates within the same battle AND zero overlap with previous battle!
      expect(new Set(kinds).size).toBe(2);
      for (const k of kinds) {
        expect(prevKinds).not.toContain(k);
      }
      prevKinds = kinds;
      run = { ...run, lastChallengeKinds: kinds };
    }
  });
});

describe('6. Summit Progression, Economy & 1-Act Pacing Overhaul', () => {
  it('starts every fighter with 1 unique damaging static starter weapon at Lv 2', () => {
    const starterSet = new Set<string>();
    for (const f of FIGHTERS) {
      const kit = STARTER_KITS[f.name];
      expect(kit).toBeDefined();
      const run = createSpireRun(f.name, 0, 4242);
      expect(run.weapons).toEqual([kit.starterWeapon]);
      expect(run.weaponLevels[kit.starterWeapon]).toBe(2);
      starterSet.add(kit.starterWeapon);
    }
    // Every one of the 15 fighters has its own distinct thematic starter weapon!
    expect(starterSet.size).toBe(FIGHTERS.length);
    expect(FIGHTERS).toHaveLength(15);
  });

  it('grants Evolutions ONLY from Elites (never Skirmishes, Bosses, or Shops) and supports $150 Evolution Reroll', () => {
    const base = grantSpireWeapon(grantSpireWeapon(createSpireRun('Ember Tiger', 0, 1111), 'war-drum', 2), 'snowball', 2);
    const dummyWin = {
      ...createRun(getLevel('1-7'), createNewSave(), { seed: 5 }),
      status: 'won' as const,
      endReason: 'defeated' as const,
      foeHp: 0,
      timeLeft: 40,
    };

    // Regular Skirmish -> ZERO evolution options
    const skirmishEnc = generateSpireEncounter({ act: 1, row: 0, kind: 'skirmish', ascension: 0, rng: createRng(1), id: 'sk-1' });
    const afterSkirmish = completeSpireBattle(
      { ...base, phase: 'fight', activeEncounter: skirmishEnc },
      dummyWin
    );
    expect(afterSkirmish.reward?.evolutionOptions ?? []).toEqual([]);

    // Shop -> ZERO evoTome
    const shopState = buildShopState({ ...base, act: 2, coins: 500 }, createRng(2));
    expect(shopState.evoTome).toBeUndefined();

    // Elite -> offers Evolutions + $150 Evolution Reroll replaces offers!
    const eliteEnc = generateSpireEncounter({ act: 1, row: 2, kind: 'elite', ascension: 0, rng: createRng(3), id: 'el-1' });
    const afterElite = completeSpireBattle(
      { ...base, coins: 300, phase: 'fight', activeEncounter: eliteEnc },
      dummyWin
    );
    const initialEvos = afterElite.reward?.evolutionOptions ?? [];
    expect(initialEvos.length).toBeGreaterThanOrEqual(2);
    expect(EVOLUTION_REROLL_COST).toBe(150);

    // Reroll with < 150¢ is blocked
    const poor = { ...afterElite, coins: 149 };
    expect(rerollRewardEvolutions(poor)).toBe(poor);

    // Reroll with >= 150¢ charges 150¢ and swaps evolution options
    const rerolled = rerollRewardEvolutions(afterElite);
    expect(rerolled.coins).toBe(afterElite.coins - 150);
    expect(rerolled.reward?.evolutionRerolls).toBe(1);
    expect(rerolled.reward?.evolutionOptions).not.toEqual(initialEvos);

    // UI button on SpireRewardScreen invokes onRerollEvolutions
    const onRerollEvos = jest.fn();
    const rewardView = render(
      wrap(
        <SpireRewardScreen
          run={afterElite}
          reward={{
            ...afterElite.reward!,
            weaponClaimed: true,
            skillClaimed: true,
          }}
          lastFight={null}
          onClaimWeapon={() => {}}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onClaimEvolution={() => {}}
          onRerollEvolutions={onRerollEvos}
          onSkipEvolution={() => {}}
          onContinue={() => {}}
        />
      )
    );
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    const evoRerollBtn = rewardView.getByTestId('spire-evo-reroll');
    expect(collectText(evoRerollBtn)).toContain('150¢');
    fireEvent.press(evoRerollBtn);
    expect(onRerollEvos).toHaveBeenCalledTimes(1);
  });

  it('doubles Vault gold rewards and streamlines standard Summit runs to 1 Act (9 rows -> Final Boss -> Victory)', () => {
    expect(vaultBaseCoins(1)).toBe(160);
    expect(vaultBonusCoins(1)).toBe(160);
    expect(FINAL_SUMMIT_ACT).toBe(1);
    expect(SUMMIT_MAP_ROWS).toBe(9);

    const run = createSpireRun('Panda', 0, 3030);
    expect(run.map.rows).toBe(9);

    const vaultRun: SpireRun = {
      ...run,
      coins: 50,
      phase: 'treasure',
      treasure: {
        coins: vaultBaseCoins(1),
        weaponOffer: { weaponId: 'war-drum', level: 2 },
        claimed: false,
      },
    };
    const afterVault = claimTreasure(vaultRun, 'coins');
    expect(afterVault.coins).toBe(50 + 320);

    // Beating Act 1 Row 8 Boss enters Summit Victory, and Endless enters Act 2
    const bossNode = run.map.nodes.find(n => n.kind === 'boss')!;
    expect(bossNode.row).toBe(8);
    const fightWin = {
      ...createRun(getLevel('1-10'), createNewSave(), { seed: 7 }),
      status: 'won' as const,
      endReason: 'defeated' as const,
      foeHp: 0,
      timeLeft: 25,
    };
    const afterBoss = completeSpireBattle(
      { ...run, phase: 'fight', currentNodeId: bossNode.id, activeEncounter: bossNode.encounter! },
      fightWin
    );
    const victorious = finishSpireRewards(afterBoss);
    expect(victorious.phase).toBe('victory');
    const endless = enterEndlessSpire(victorious);
    expect(endless.endless).toBe(true);
    expect(endless.act).toBe(2);
  });
});

describe('7. Teammate Damage Breakdown Selection', () => {
  it('lets players tap a teammate in Co-Op Reward & End screens to inspect their full Damage Breakdown', () => {
    const run = createSpireRun('Orange Tabby', 0, 4444);
    const makeBreakdown = (sourceName: string, dmg: number, headline: string): CoopPlayerDamageBreakdown => ({
      totalDamage: dmg,
      durationMs: 95_000,
      xAxisMode: 'time',
      headline,
      sources: [
        {
          id: `w:${sourceName}`,
          name: sourceName,
          kind: 'weapon',
          weaponId: 'twin-seed',
          icon: 'lorc/crossed-swords',
          color: '#16AA98',
          totalDamage: dmg,
          share: 1,
          hits: 14,
          biggestHit: 180,
          cumulative: [0, Math.round(dmg / 2), dmg],
        },
      ],
      points: [
        { tMs: 0, label: '0:00', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 45_000, label: '0:45', totalCumulative: Math.round(dmg / 2), stepDamage: Math.round(dmg / 2), peakSourceId: `w:${sourceName}` },
        { tMs: 95_000, label: '1:35', totalCumulative: dmg, stepDamage: Math.round(dmg / 2), peakSourceId: `w:${sourceName}` },
      ],
      crescendoBeats: [],
      weaponLevels: { 'twin-seed': 4 },
    });

    const comparison: CoopDamageComparison = {
      mode: 'fight',
      durationMs: 95_000,
      players: [
        {
          playerId: 'p_jared',
          name: 'Jared',
          fighter: 'Orange Tabby',
          isLocal: true,
          totalDamage: 1200,
          sets: 15,
          color: '#F5B800',
        },
        {
          playerId: 'p_ash',
          name: 'Ash',
          fighter: 'Corgi',
          isLocal: false,
          totalDamage: 1850,
          sets: 19,
          color: '#16AA98',
        },
      ],
      points: [
        { tMs: 0, label: '0:00', byPlayer: { p_jared: 0, p_ash: 0 } },
        { tMs: 95_000, label: '1:35', byPlayer: { p_jared: 1200, p_ash: 1850 } },
      ],
    };

    const breakdowns: Record<string, CoopPlayerDamageBreakdown> = {
      p_jared: makeBreakdown('Blast Powder', 1200, 'Blast Powder led Jared'),
      p_ash: makeBreakdown('Twin Seed', 1850, 'Twin Seed carried Ash'),
    };

    // 1. SpireRewardScreen teammate breakdown switching
    const rewardView = render(
      wrap(
        <SpireRewardScreen
          run={{ ...run, coopPartySize: 2, coopRoomCode: 'ASH1' }}
          reward={{
            nodeKind: 'skirmish',
            foeName: 'Direwolf',
            coinsEarned: 60,
            parryBonusCoins: 0,
            dpm: 800,
            biggestHit: 140,
            parries: 2,
            perfectParries: 1,
            weaponOptions: [],
            weaponClaimed: true,
            weaponRerolled: false,
            skillOptions: [],
            skillClaimed: true,
            isActBoss: false,
          }}
          lastFight={null}
          coopComparison={comparison}
          coopBreakdowns={breakdowns}
          coopLocalPlayerId="p_jared"
          onClaimWeapon={() => {}}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onContinue={() => {}}
        />
      )
    );
    expect(collectText(rewardView.toJSON())).toContain('1,200 Damage');
    fireEvent.press(rewardView.getByTestId('coop-damage-player-ally'));
    const ashRewardText = collectText(rewardView.toJSON());
    expect(ashRewardText).toContain("ASH'S DAMAGE BREAKDOWN");
    expect(ashRewardText).toContain('Twin Seed carried Ash');

    // 2. SpireEndScreen teammate breakdown switching
    const endView = render(
      wrap(
        <SpireEndScreen
          run={{ ...run, phase: 'victory', coopPartySize: 2, coopRoomCode: 'ASH1' }}
          victory
          lastFight={null}
          coopClimbComparison={comparison}
          coopBreakdowns={breakdowns}
          coopLocalPlayerId="p_jared"
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      )
    );
    expect(collectText(endView.toJSON())).toContain('1,200 Damage');
    fireEvent.press(endView.getByTestId('coop-damage-player-ally'));
    const ashEndText = collectText(endView.toJSON());
    expect(ashEndText).toContain("ASH'S FINAL FIGHT DAMAGE");
    expect(ashEndText).toContain('Twin Seed carried Ash');
  });
});

describe('8. Phase-B Co-Op Audit Regressions (Bugs #1-#6, #12)', () => {
  afterEach(() => {
    storage.remove('spire_coop_resumable_v1_ASH1');
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
  });

  it('Bug #1 & #12: reconstructs from server SNAPSHOT on rejoin phase/node mismatch and deterministically regenerates reward options + coins', () => {
    const clients: MockCoopClient[] = [];
    let latestCoop!: UseCoopSummitResult;
    const latestRunRef: { current: SpireRun | null } = { current: null };

    // Build a Floor 1 run stuck in 'preview' saved in storage before disconnect
    const baseRun = createSpireRun('Corgi', 0, 7777);
    const firstNode = reachableNodeIds(baseRun.map, null)[0];
    const stalePreviewRun: SpireRun = {
      ...selectSpireNode(baseRun, firstNode),
      coopRoomCode: 'ASH1',
      coopPartySize: 2,
    };
    expect(stalePreviewRun.phase).toBe('preview');

    storage.set(
      'spire_coop_resumable_v1_ASH1',
      JSON.stringify({
        roomCode: 'ASH1',
        playerId: 'p_ash',
        sessionToken: 'tok-ash',
        fighter: 'Corgi',
        run: stalePreviewRun,
        savedAt: Date.now(),
      })
    );

    const Harness: React.FC = () => {
      const [run, setRun] = useState<SpireRun | null>(null);
      const [inSetup, setInSetup] = useState(true);
      latestRunRef.current = run;
      latestCoop = useCoopSummit({
        selectedFighter: 'Orange Tabby',
        ascension: 0,
        seed: 7777,
        run,
        inSetup,
        onSetCoopRun: (next, opts) => {
          setRun(next);
          if (opts?.enterRun) setInSetup(false);
          if (opts?.exitToSetup) setInSetup(true);
        },
        clientFactory: opts => {
          const c = new MockCoopClient(opts);
          clients.push(c);
          return c;
        },
      });
      return null;
    };

    const view = render(<Harness />);
    try {
      act(() => {
        latestCoop.joinRoom('ASH1');
      });

      // Server has ALREADY moved to 'reward' on firstNode (without a savedReward in DO build!)
      const serverSnap = makeRoomSnapshot({
        phase: 'reward',
        currentNodeId: firstNode,
        floor: 1,
        players: [
          makeRoomSnapshot().players[0],
          {
            ...makeRoomSnapshot().players[1],
            fighter: 'Corgi',
            build: {
              ...serializeSpireBuildForCoop(stalePreviewRun),
              phaseState: null,
            },
          },
        ],
      });

      act(() => {
        clients[0].emitSnapshot(serverSnap);
      });

      // Client MUST reconcile to 'reward' (never stay stuck on stale 'preview'!)
      expect(latestRunRef.current?.phase).toBe('reward');
      expect(latestRunRef.current?.reward).toBeTruthy();
      expect(latestRunRef.current?.reward?.weaponOptions.length).toBeGreaterThan(0);
      expect(latestRunRef.current?.reward?.weaponClaimed).toBe(false);
      expect(latestRunRef.current?.reward?.coinsEarned).toBeGreaterThan(0);
      expect(latestRunRef.current!.coins).toBeGreaterThan(stalePreviewRun.coins);

      // Reconstructing twice from the same snapshot produces deterministic identical weaponOptions!
      const secondRecon = reconstructCoopRunFromSnapshot(serverSnap, serverSnap.players[1]);
      expect(secondRecon.reward?.weaponOptions).toEqual(latestRunRef.current?.reward?.weaponOptions);
    } finally {
      view.unmount();
    }
  });

  it('Bug #2 & #3: stale localStorage exitedAt Floor-1 run never overwrites fresher Floor-5 server build, and active climb persists identity across sessionStorage wipes', () => {
    const clients: MockCoopClient[] = [];
    let latestCoop!: UseCoopSummitResult;
    const latestRunRef: { current: SpireRun | null } = { current: null };

    // Stale Floor-1 exitedAt entry left in persistent storage
    const staleFloor1 = {
      ...createSpireRun('Corgi', 0, 7777),
      coopRoomCode: 'ASH1',
      coopPartySize: 2,
      floor: 1,
      coins: 50,
    };
    storage.set(
      'spire_coop_resumable_v1_ASH1',
      JSON.stringify({
        roomCode: 'ASH1',
        playerId: 'p_ash',
        sessionToken: 'tok-ash',
        fighter: 'Corgi',
        run: staleFloor1,
        exitedAt: Date.now() - 60_000,
      })
    );

    // Fresher Floor-5 build on server
    let serverFloor5 = grantSpireWeapon(createSpireRun('Corgi', 0, 7777), 'war-drum', 3);
    serverFloor5 = {
      ...serverFloor5,
      coopRoomCode: 'ASH1',
      coopPartySize: 2,
      floor: 5,
      coins: 320,
      stats: { ...serverFloor5.stats, skirmishesWon: 3, elitesWon: 1 },
    };

    const Harness: React.FC = () => {
      const [run, setRun] = useState<SpireRun | null>(null);
      const [inSetup, setInSetup] = useState(true);
      latestRunRef.current = run;
      latestCoop = useCoopSummit({
        selectedFighter: 'Orange Tabby',
        ascension: 0,
        seed: 7777,
        run,
        inSetup,
        onSetCoopRun: (next, opts) => {
          setRun(next);
          if (opts?.enterRun) setInSetup(false);
          if (opts?.exitToSetup) setInSetup(true);
        },
        clientFactory: opts => {
          const c = new MockCoopClient(opts);
          clients.push(c);
          return c;
        },
      });
      return null;
    };

    const view = render(<Harness />);
    try {
      act(() => {
        latestCoop.joinRoom('ASH1');
      });
      const freshSnap = makeRoomSnapshot({
        phase: 'map',
        floor: 5,
        currentNodeId: null,
        players: [
          makeRoomSnapshot().players[0],
          {
            ...makeRoomSnapshot().players[1],
            fighter: 'Corgi',
            build: serializeSpireBuildForCoop(serverFloor5),
          },
        ],
      });
      act(() => {
        clients[0].emitSnapshot(freshSnap);
      });

      // Must hydrate the fresher server Floor-5 build, NOT the stale Floor-1 localStorage run!
      expect(latestRunRef.current?.floor).toBe(5);
      expect(latestRunRef.current?.coins).toBe(320);
      expect(latestRunRef.current?.weapons).toContain('war-drum');

      // Persistent storage MUST now be refreshed with active climb identity & Floor-5 run (no stale exitedAt)
      const persistedRaw = storage.getString('spire_coop_resumable_v1_ASH1');
      expect(persistedRaw).toBeTruthy();
      const persisted = JSON.parse(persistedRaw!);
      expect(persisted.playerId).toBe('p_ash');
      expect(persisted.sessionToken).toBe('tok-ash');
      expect(persisted.exitedAt).toBeUndefined();
      expect(persisted.run.floor).toBe(5);
    } finally {
      view.unmount();
    }
  });

  it('Bug #4: back-to-back PHASE_ADVANCED (reward -> victory) + SNAPSHOT (victory) fires victory transition only ONCE', () => {
    const clients: MockCoopClient[] = [];
    let latestCoop!: UseCoopSummitResult;
    let victoryCalls = 0;

    const rewardRun: SpireRun = {
      ...createSpireRun('Corgi', 0, 7777),
      phase: 'reward',
      coopRoomCode: 'ASH1',
      coopPartySize: 2,
      reward: {
        nodeKind: 'boss',
        foeName: 'Starfall Sovereign',
        coinsEarned: 150,
        parryBonusCoins: 0,
        dpm: 900,
        biggestHit: 180,
        parries: 3,
        perfectParries: 1,
        weaponOptions: [],
        weaponClaimed: true,
        weaponRerolled: false,
        skillOptions: [],
        skillClaimed: true,
        isActBoss: true,
      },
    };

    const Harness: React.FC = () => {
      const [run, setRun] = useState<SpireRun | null>(rewardRun);
      const [inSetup, setInSetup] = useState(false);
      latestCoop = useCoopSummit({
        selectedFighter: 'Corgi',
        ascension: 0,
        seed: 7777,
        run,
        inSetup,
        onSetCoopRun: (next, opts) => {
          if (next?.phase === 'victory') victoryCalls += 1;
          setRun(next);
          if (opts?.enterRun) setInSetup(false);
          if (opts?.exitToSetup) setInSetup(true);
        },
        clientFactory: opts => {
          const c = new MockCoopClient(opts);
          clients.push(c);
          return c;
        },
      });
      return null;
    };

    const view = render(<Harness />);
    try {
      act(() => {
        latestCoop.joinRoom('ASH1');
      });
      // Fire PHASE_ADVANCED and SNAPSHOT synchronously in the same tick before React commits!
      act(() => {
        clients[0].emitMessage({
          type: 'PHASE_ADVANCED',
          fromPhase: 'reward',
          toPhase: 'victory',
          act: 1,
          floor: 9,
          seq: 42,
        });
        clients[0].emitSnapshot(makeRoomSnapshot({ phase: 'victory', floor: 9 }));
      });
      expect(victoryCalls).toBe(1);
    } finally {
      view.unmount();
    }
  });

  it('Bug #5 & #6: START_FIGHT includes Shop Hourglass bonus, TICK propagates time-penalty/Deep Freeze/clockSlowPct deltas, and sharedOutcome won overrides simultaneous local timeout', () => {
    // 1. START_FIGHT timerSec includes Hourglass (+8s per stack)
    const clients: MockCoopClient[] = [];
    let latestCoop!: UseCoopSummitResult;
    const baseRun = createSpireRun('Corgi', 0, 7777);
    const firstNode = reachableNodeIds(baseRun.map, null)[0];
    const previewNoHourglass: SpireRun = {
      ...selectSpireNode(baseRun, firstNode),
      coopRoomCode: 'ASH1',
      coopPartySize: 2,
    };
    const previewWithHourglass: SpireRun = {
      ...previewNoHourglass,
      upgrades: { ...baseRun.upgrades, hourglass: 2 },
    };
    const baseTimerSec =
      spireEncounterToLevel(previewNoHourglass, previewNoHourglass.activeEncounter!, {
        coopPartySize: 2,
      }).rules.timer ?? previewNoHourglass.activeEncounter!.timer;

    const StartFightHarness: React.FC = () => {
      const [run, setRun] = useState<SpireRun | null>(previewWithHourglass);
      latestCoop = useCoopSummit({
        selectedFighter: 'Corgi',
        ascension: 0,
        seed: 7777,
        run,
        inSetup: false,
        onSetCoopRun: next => setRun(next),
        clientFactory: opts => {
          const c = new MockCoopClient(opts);
          clients.push(c);
          return c;
        },
      });
      return null;
    };

    const startView = render(<StartFightHarness />);
    try {
      act(() => {
        latestCoop.joinRoom('ASH1');
      });
      act(() => {
        clients[0].emitMessage({
          type: 'PHASE_ADVANCED',
          fromPhase: 'preview',
          toPhase: 'fight',
          act: 1,
          floor: 1,
          seq: 12,
        });
      });
      expect(clients[0].startFight).toHaveBeenCalled();
      const sentStartPayload = (clients[0].startFight.mock.calls[0] as unknown as [{ timerSec?: number }])[0];
      expect(sentStartPayload.timerSec).toBe(baseTimerSec + 16);
    } finally {
      startView.unmount();
    }

    // 2. useCoopFightSync: TICK deltas (time-penalty parry, Deep Freeze pause, clockSlowPct) + won override!
    const level = getLevel('1-7');
    const baseFightRun = createRun(level, createNewSave(), { seed: 99, overrides: { isCoop: true } });
    const runWithTimer: RunState = { ...baseFightRun, timeLeft: 100 };
    const dispatched: Record<string, unknown>[] = [];
    const onTimeDelta = jest.fn();
    let setStateExternal!: React.Dispatch<
      React.SetStateAction<{ session: CoopCombatSession; ended: boolean; isVictory: boolean; run: RunState }>
    >;
    let notifyOutbound!: (action: RunAction, prev: RunState, next: RunState) => void;

    const makeSession = (
      stateOver: Partial<CoopCombatState & CoopCombatTimeSyncState> = {}
    ): CoopCombatSession => ({
      state: {
        allyFighter: 'Corgi',
        allyName: 'Ash',
        allyHearts: 5,
        allyMaxHearts: 6,
        allyCaged: false,
        allyRescueProgress: 0,
        allyRescueNeeded: 3,
        allyConnected: true,
        allyCombo: 0,
        sharedBossHp: 500,
        sharedBossMaxHp: 500,
        sharedOutcome: 'playing',
        inboundEvents: [],
        ...stateOver,
      } as CoopCombatState,
      callbacks: {
        onDealDamage: jest.fn(),
        onParryLanded: jest.fn(),
        onSynergyDelta: jest.fn(),
        onHeartStateChange: jest.fn(),
        onBoardCounterStatus: jest.fn(),
        onSendGift: jest.fn(),
        onTimeDelta,
      } as CoopCombatCallbacks & CoopCombatTimeSyncCallbacks,
    });

    const SyncHarness: React.FC = () => {
      const [st, setSt] = useState(() => ({
        session: makeSession(),
        ended: false,
        isVictory: false,
        run: runWithTimer,
      }));
      setStateExternal = setSt;
      const runRef = useRef(st.run);
      runRef.current = st.run;
      const later = useRef((_fn: () => void) => {}).current;
      const clearTaunting = useRef(() => {}).current;
      const conductor = useRef({ triggerHeal: () => {}, triggerPowerup: () => {} }).current;
      const sync = useCoopFightSync({
        coopSession: st.session,
        run: st.run,
        runRef,
        ended: st.ended,
        isVictory: st.isVictory,
        inParryWindup: false,
        parryCounterAvailable: false,
        dispatch: a => dispatched.push(a as unknown as Record<string, unknown>),
        later,
        onClearTaunting: clearTaunting,
        conductor,
      });
      notifyOutbound = sync.notifyCoopOutbound;
      return null;
    };

    const syncView = render(<SyncHarness />);
    try {
      // (a) Time-penalty parry during 1000ms TICK drops clock by 5s total (-1s natural, -4s penalty) -> emits -4!
      act(() => {
        notifyOutbound(
          { type: 'TICK', ms: 1000 },
          { ...runWithTimer, timeLeft: 100 },
          { ...runWithTimer, timeLeft: 95 }
        );
      });
      expect(onTimeDelta).toHaveBeenCalledWith(-4);

      // (b) Deep Freeze pauses timer during 1000ms TICK (0s drain instead of -1s) -> emits +1!
      onTimeDelta.mockClear();
      act(() => {
        notifyOutbound(
          { type: 'TICK', ms: 1000 },
          { ...runWithTimer, timeLeft: 95 },
          { ...runWithTimer, timeLeft: 95 }
        );
      });
      expect(onTimeDelta).toHaveBeenCalledWith(1);

      // (c) clockSlowPct (50% slower clock -> drains 0.5s/sec -> +0.5s non-natural delta per 1s tick)
      onTimeDelta.mockClear();
      act(() => {
        notifyOutbound(
          { type: 'TICK', ms: 1000 },
          { ...runWithTimer, timeLeft: 95 },
          { ...runWithTimer, timeLeft: 94.5 }
        );
      });
      expect(onTimeDelta).toHaveBeenCalledWith(0.5);

      // (d) Bug #5: Local clock hits 0 (ended: true, isVictory: false) at the exact moment server pushes sharedOutcome: 'won'!
      dispatched.length = 0;
      act(() => {
        setStateExternal({
          session: makeSession({ sharedBossHp: 0, sharedOutcome: 'won' }),
          ended: true,
          isVictory: false,
          run: { ...runWithTimer, status: 'lost', endReason: null, timeLeft: 0, foeHp: 12 },
        });
      });
      expect(dispatched.some(a => a.type === 'COOP_SYNC_BOSS' && a.foeHp === 0)).toBe(true);
    } finally {
      syncView.unmount();
    }
  });

  it('Bug #12: CoopDamageComparisonCard never gives 0-damage teammate 1% rounding share, and SpireEndScreen shows explicit fallback when ally breakdown is unavailable', () => {
    const fourPlayerCmp: CoopDamageComparison = {
      mode: 'fight',
      durationMs: 10_000,
      players: [
        { playerId: 'p1', name: 'P1', fighter: 'Orange Tabby', isLocal: true, totalDamage: 2, sets: 1, color: '#F5B800' },
        { playerId: 'p2', name: 'P2', fighter: 'Sly Fox', isLocal: false, totalDamage: 2, sets: 1, color: '#16AA98' },
        { playerId: 'p3', name: 'P3', fighter: 'Corgi', isLocal: false, totalDamage: 2, sets: 1, color: '#F472B6' },
        { playerId: 'p4', name: 'P4', fighter: 'Panda', isLocal: false, totalDamage: 0, sets: 0, color: '#A78BFA' },
      ],
      points: [
        { tMs: 0, label: '0s', byPlayer: { p1: 0, p2: 0, p3: 0, p4: 0 } },
        { tMs: 10_000, label: '10s', byPlayer: { p1: 2, p2: 2, p3: 2, p4: 0 } },
      ],
    };

    const cardView = render(wrap(<CoopDamageComparisonCard comparison={fourPlayerCmp} />));
    const cardText = collectText(cardView.toJSON());
    expect(cardText).toContain('34 % share');
    expect(cardText).toContain('33 % share');
    expect(cardText).toContain('0 % share');
    expect(cardText).not.toContain('1 % share');

    // SpireEndScreen with missing ally breakdown shows explicit fallback notice instead of silently showing local player's breakdown
    const run = createSpireRun('Orange Tabby', 0, 7777);
    const localBreakdown: CoopPlayerDamageBreakdown = {
      totalDamage: 900,
      durationMs: 60_000,
      xAxisMode: 'time',
      headline: 'Local Weapon Carried',
      sources: [
        {
          id: 'weapon:blast-powder',
          name: 'Blast Powder',
          kind: 'weapon',
          weaponId: 'blast-powder',
          icon: 'lorc/bomb-explosion',
          color: '#EF4444',
          totalDamage: 900,
          share: 1,
          hits: 10,
          biggestHit: 120,
          cumulative: [0, 900],
        },
      ],
      points: [{ tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null }],
      crescendoBeats: [],
      weaponLevels: run.weaponLevels,
      equippedEvolutions: {},
    };
    const endCmp: CoopDamageComparison = {
      mode: 'climb',
      durationMs: 60_000,
      players: [
        { playerId: 'p_jared', name: 'Jared', fighter: 'Orange Tabby', isLocal: true, totalDamage: 900, sets: 10, color: '#F5B800' },
        { playerId: 'p_ash', name: 'Ash', fighter: 'Corgi', isLocal: false, totalDamage: 1100, sets: 12, color: '#16AA98' },
      ],
      points: [{ tMs: 0, label: 'Fl 1', byPlayer: { p_jared: 900, p_ash: 1100 } }],
    };

    const endView = render(
      wrap(
        <SpireEndScreen
          run={{ ...run, phase: 'victory', coopPartySize: 2, coopRoomCode: 'ASH1' }}
          victory
          lastFight={null}
          coopClimbComparison={endCmp}
          coopBreakdowns={{ p_jared: localBreakdown }}
          coopLocalPlayerId="p_jared"
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      )
    );
    fireEvent.press(endView.getByTestId('coop-damage-player-ally'));
    expect(endView.getByTestId('spire-end-ally-breakdown-unavailable')).toBeTruthy();
    const unavailableText = collectText(endView.toJSON());
    expect(unavailableText).toContain("Ash's Final Fight Breakdown Unavailable");
    expect(unavailableText).not.toContain('Local Weapon Carried');
  });
});
