/**
 * Starfall Summit 2P Co-Op — unit & component tests:
 *  - URL deep-linking & invite URL builder (`?mode=summit&coop=FOX7&coopServer=...`)
 *  - 2× / 3× / 4× Party Boss/Foe HP scaling & 100% 1P solo invariance
 *  - Map vote consensus, Ready barrier, Shop Gifting, and Campfire Duo helpers
 *  - UI rendering & interactions for SpireCoopLobby, SpireCoopBanner, SpireSetup,
 *    SpireMap, SpireShop, SpireCampfire, and SpireRewardScreen
 *  - `useCoopSummit` hook lifecycle: room create/join, map voting -> fight launch,
 *    authoritative boss damage/parry/synergy/cage/gifts sync, shop/campfire gifts,
 *    reward ready barrier, and mid-fight snapshot reconnect hydration.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  buildSummitCoopShareUrl,
  DEFAULT_SHARE_BASE_URL,
  normalizeCoopRoomCode,
  parseShareUrlParams,
} from '@/adventure/dailySeed';
import {
  clampCoopPartySize,
  COOP_DUO_HP_MULTIPLIER,
  COOP_PARTY_HP_MULTIPLIER,
  scaleFoeHpForParty,
  spireEncounterLoadout,
  spireEncounterToLevel,
} from '@/spire/engine/bridge';
import {
  applyCoopCampfireDuoForge,
  applyCoopCampfireHealAlly,
  applyCoopReceivedDuoForgeSpark,
  applyCoopReceivedHeal,
  applyCoopReceivedWeaponGift,
  applyCoopShopGiftHeal,
  applyCoopShopGiftWeapon,
  COOP_DUO_FORGE_FALLBACK_COINS,
  COOP_SHOP_GIFT_HEAL_AMOUNT,
  COOP_WEAPON_GIFT_FALLBACK_COINS,
  evaluateMapVoteConsensus,
  evaluateReadyBarrier,
} from '@/spire/engine/coopHelpers';
import { createSpireRun, MAX_SUMMIT_WEAPONS, selectSpireNode } from '@/spire/engine/runState';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import { createInitialSpireMeta } from '@/spire/save';
import type { SpireRewardBundle, SpireRun } from '@/spire/types';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import SpireCoopBanner from '@/spire/components/SpireCoopBanner';
import SpireSetup from '@/spire/components/SpireSetup';
import SpireMap from '@/spire/components/SpireMap';
import SpireShop from '@/spire/components/SpireShop';
import SpireCampfire from '@/spire/components/SpireCampfire';
import CoopAllyHud from '@/adventure/components/CoopAllyHud';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import {
  disambiguateCoopPlayerNames,
  reconstructCoopRunFromSnapshot,
  useCoopSummit,
  type UseCoopSummitResult,
} from '@/spire/hooks/useCoopSummit';
import { COOP_MAX_PLAYERS, COOP_PLAYER_PALETTE, createEmptySynergyCounters } from '@/coop/protocol';
import type {
  CoopClientLike,
  CoopConnectionStatus,
  CoopPlayerInfo,
  CoopRoomSnapshot,
  CoopServerMessage,
} from '@/spire/hooks/coopContracts';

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

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}` }),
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

const wrap = (ui: React.ReactElement) =>
  el(SafeAreaProvider, { initialMetrics: SAFE_METRICS }, ui);

const findNodeByKind = (run: SpireRun, kind: 'shop' | 'campfire' | 'boss' | 'skirmish') => {
  const found = run.map.nodes.find(n => n.kind === kind);
  if (!found) throw new Error(`Expected node of kind ${kind}`);
  return found;
};

interface MockCoopHarness {
  client: CoopClientLike;
  emitSnapshot: (snap: CoopRoomSnapshot) => void;
  emitMessage: (msg: CoopServerMessage) => void;
  emitStatus: (status: CoopConnectionStatus) => void;
}

const createMockCoopClient = (playerId = 'p1'): MockCoopHarness => {
  let snapshot: CoopRoomSnapshot | null = null;
  let status: CoopConnectionStatus = 'idle';
  let roomCode: string | null = null;
  const snapCbs = new Set<(s: CoopRoomSnapshot) => void>();
  const msgCbs = new Set<(m: CoopServerMessage) => void>();
  const statusCbs = new Set<(s: CoopConnectionStatus) => void>();
  const errCbs = new Set<(e: { code: string; message: string }) => void>();

  const client: CoopClientLike = {
    createAndJoin: jest.fn(async () => {
      roomCode = 'FOX7';
      status = 'connected';
      statusCbs.forEach(cb => cb(status));
      return { code: 'FOX7', wsPath: '/room/FOX7/ws', serverUrl: 'http://127.0.0.1:8787' };
    }),
    connect: jest.fn((code: string) => {
      roomCode = code;
      status = 'connected';
      statusCbs.forEach(cb => cb(status));
    }),
    disconnect: jest.fn(() => {
      status = 'disconnected';
      statusCbs.forEach(cb => cb(status));
    }),
    dispose: jest.fn(),
    getStatus: () => status,
    getSnapshot: () => snapshot,
    getPlayerId: () => playerId,
    getRoomCode: () => roomCode,
    getSessionToken: () => 'tok-1',
    getLocalPlayer: () => snapshot?.players.find(p => p.playerId === playerId) ?? null,
    getAllyPlayer: () => snapshot?.players.find(p => p.playerId !== playerId) ?? null,
    onSnapshot: cb => {
      snapCbs.add(cb);
      return () => snapCbs.delete(cb);
    },
    onMessage: cb => {
      msgCbs.add(cb);
      return () => msgCbs.delete(cb);
    },
    onStatusChange: cb => {
      statusCbs.add(cb);
      return () => statusCbs.delete(cb);
    },
    onError: cb => {
      errCbs.add(cb);
      return () => errCbs.delete(cb);
    },
    updateLobby: jest.fn(() => true),
    startClimb: jest.fn(() => true),
    voteNode: jest.fn(() => true),
    setPhaseReady: jest.fn(() => true),
    cancelPreview: jest.fn(() => true),
    startFight: jest.fn(() => true),
    dealDamage: jest.fn(() => true),
    reportParry: jest.fn(() => true),
    reportBoardCounterStatus: jest.fn(() => true),
    sendSynergyDelta: jest.fn(() => true),
    updateHearts: jest.fn(() => true),
    reportFightTimeout: jest.fn(() => true),
    sendGift: jest.fn(() => true),
    sendEmote: jest.fn(() => true),
    setPhase: jest.fn(() => true),
    requestSnapshot: jest.fn(() => true),
    leaveLobby: jest.fn(() => true),
    send: jest.fn(() => true),
  };

  return {
    client,
    emitSnapshot: s => {
      snapshot = s;
      roomCode = s.code;
      snapCbs.forEach(cb => cb(s));
    },
    emitMessage: m => {
      msgCbs.forEach(cb => cb(m));
    },
    emitStatus: st => {
      status = st;
      statusCbs.forEach(cb => cb(st));
    },
  };
};

const makePlayer = (overrides: Partial<CoopPlayerInfo> & Pick<CoopPlayerInfo, 'playerId' | 'role' | 'fighter'>): CoopPlayerInfo => ({
  name: overrides.fighter,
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
  ...overrides,
});

describe('Starfall Summit 2P Co-Op', () => {
  describe('URL Deep-Linking & Share URL Builder', () => {
    it('parses ?mode=summit&coop=FOX7 and normalizes lowercase codes to uppercase', () => {
      expect(normalizeCoopRoomCode('fox7')).toBe('FOX7');
      expect(normalizeCoopRoomCode('  k9m2  ')).toBe('K9M2');
      expect(normalizeCoopRoomCode('ABC')).toBeUndefined();
      expect(normalizeCoopRoomCode('ABCDE')).toBeUndefined();
      expect(normalizeCoopRoomCode('AB-7')).toBeUndefined();

      const parsed = parseShareUrlParams('?mode=summit&coop=fox7');
      expect(parsed).toEqual({ mode: 'summit', coop: 'FOX7' });
    });

    it('parses optional coopServer override and builds round-trip invite URLs', () => {
      const url = buildSummitCoopShareUrl({
        code: 'fox7',
        baseUrl: 'http://127.0.0.1:8081/',
        coopServer: 'http://127.0.0.1:8787',
      });
      expect(url).toBe(
        'http://127.0.0.1:8081/?mode=summit&coop=FOX7&coopServer=http%3A%2F%2F127.0.0.1%3A8787'
      );

      const roundTripped = parseShareUrlParams(url);
      expect(roundTripped).toEqual({
        mode: 'summit',
        coop: 'FOX7',
        coopServer: 'http://127.0.0.1:8787',
      });

      const defaultUrl = buildSummitCoopShareUrl({ code: 'R4P9' });
      expect(defaultUrl).toBe(`${DEFAULT_SHARE_BASE_URL}/?mode=summit&coop=R4P9`);
    });
  });

  describe('Linear 2×–8× Co-Op Foe HP Scaling & 1P Invariance', () => {
    it('leaves 1P solo encounters 100% identical and scales 2P–8P co-op encounters linearly by 2×–8×', () => {
      const run = createSpireRun('Orange Tabby', 0, 4242);
      const bossNode = findNodeByKind(run, 'boss');
      const encounter = bossNode.encounter!;
      const originalHp = encounter.foes.map(f => f.hp);

      const soloDefault = spireEncounterToLevel(run, encounter);
      const soloExplicit = spireEncounterToLevel(run, encounter, { coopPartySize: 1 });
      expect(soloDefault.foes).toBe(encounter.foes);
      expect(soloExplicit.foes).toBe(encounter.foes);
      expect(soloDefault.foes.map(f => f.hp)).toEqual(originalHp);

      expect(COOP_MAX_PLAYERS).toBe(8);
      expect(COOP_PLAYER_PALETTE).toHaveLength(8);
      expect(COOP_PARTY_HP_MULTIPLIER).toEqual({
        1: 1,
        2: 2,
        3: 3,
        4: 4,
        5: 5,
        6: 6,
        7: 7,
        8: 8,
      });
      expect(COOP_DUO_HP_MULTIPLIER).toBe(2);

      expect(clampCoopPartySize(0)).toBe(1);
      expect(clampCoopPartySize(9)).toBe(8);
      expect(clampCoopPartySize(Number.NaN)).toBe(1);

      for (const size of [2, 3, 4, 5, 6, 7, 8] as const) {
        const scaled = spireEncounterToLevel(run, encounter, { coopPartySize: size });
        expect(scaled.foes).not.toBe(encounter.foes);
        expect(scaled.foes.map(f => f.hp)).toEqual(
          originalHp.map(hp => Math.round(hp * size))
        );
        expect(scaled.rules.timer).toBe(soloDefault.rules.timer);
      }
      expect(encounter.foes.map(f => f.hp)).toEqual(originalHp);

      const raidRun: SpireRun = { ...run, coopPartySize: 8 };
      const raidFromRun = spireEncounterToLevel(raidRun, encounter);
      expect(raidFromRun.foes.map(f => f.hp)).toEqual(originalHp.map(hp => hp * 8));

      const soloLoadout = spireEncounterLoadout(run, encounter);
      const raidLoadout = spireEncounterLoadout(run, encounter, { coopPartySize: 8 });
      expect(soloLoadout.timer).toBe(raidLoadout.timer);
      for (const size of [1, 2, 3, 4, 5, 6, 7, 8] as const) {
        expect(scaleFoeHpForParty(100, size)).toBe(100 * size);
      }
    });
  });

  describe('Map Vote Consensus & Ready Barrier Helpers', () => {
    it('resolves none, waiting, mismatch, and agreed consensus states accurately', () => {
      const players = ['host', 'guest'];
      const reachable = ['n-0-0', 'n-0-1', 'n-0-2'];

      expect(evaluateMapVoteConsensus({}, players, reachable)).toEqual({
        status: 'none',
        agreedNodeId: null,
        votedCount: 0,
        totalPlayers: 2,
      });

      expect(evaluateMapVoteConsensus({ host: 'n-6-0' }, players, reachable).status).toBe('none');

      expect(evaluateMapVoteConsensus({ host: 'n-0-1' }, players, reachable)).toEqual({
        status: 'waiting',
        agreedNodeId: null,
        votedCount: 1,
        totalPlayers: 2,
      });

      expect(
        evaluateMapVoteConsensus({ host: 'n-0-0', guest: 'n-0-2' }, players, reachable)
      ).toEqual({
        status: 'mismatch',
        agreedNodeId: null,
        votedCount: 2,
        totalPlayers: 2,
      });

      expect(
        evaluateMapVoteConsensus({ host: 'n-0-2', guest: 'n-0-2' }, players, reachable)
      ).toEqual({
        status: 'agreed',
        agreedNodeId: 'n-0-2',
        votedCount: 2,
        totalPlayers: 2,
      });
    });

    it('tracks per-player ready barriers cleanly', () => {
      const players = ['host', 'guest'];
      expect(evaluateReadyBarrier({}, players)).toEqual({
        allReady: false,
        readyCount: 0,
        totalCount: 2,
      });
      expect(evaluateReadyBarrier({ host: true, guest: false }, players)).toEqual({
        allReady: false,
        readyCount: 1,
        totalCount: 2,
      });
      expect(evaluateReadyBarrier({ host: true, guest: true }, players)).toEqual({
        allReady: true,
        readyCount: 2,
        totalCount: 2,
      });
    });
  });

  describe('Shop Gifting & Campfire Duo Helpers', () => {
    it('gifts heal and offered weapons from SpireShop and applies received gifts safely', () => {
      const base = createSpireRun('Orange Tabby', 0, 7777);
      const shopNode = findNodeByKind(base, 'shop');
      const shopRun: SpireRun = selectSpireNode(
        {
          ...base,
          coins: 300,
          currentNodeId: null,
          map: { ...base.map, nodes: base.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)) },
        },
        shopNode.id
      );
      expect(shopRun.phase).toBe('shop');
      expect(shopRun.shop).toBeTruthy();

      const healRes = applyCoopShopGiftHeal(shopRun);
      expect(healRes).not.toBeNull();
      expect(healRes!.healAmount).toBe(COOP_SHOP_GIFT_HEAL_AMOUNT);
      expect(healRes!.run.coins).toBe(shopRun.coins - shopRun.shop!.healCost);

      const weaponRes = applyCoopShopGiftWeapon(healRes!.run, 0);
      expect(weaponRes).not.toBeNull();
      expect(weaponRes!.run.shop!.weapons[0].sold).toBe(true);
      expect(weaponRes!.weaponId).toBe(shopRun.shop!.weapons[0].weaponId);

      const hurtAlly: SpireRun = { ...base, hearts: 2, maxHearts: 5 };
      const healed = applyCoopReceivedHeal(hurtAlly, 2);
      expect(healed.gained).toBe(2);
      expect(healed.run.hearts).toBe(4);

      const added = applyCoopReceivedWeaponGift(base, 'spark-arc', 2);
      expect(added.applied).toBe('added');
      expect(added.run.weapons).toContain('spark-arc');

      const upgraded = applyCoopReceivedWeaponGift(added.run, 'spark-arc', 2);
      expect(upgraded.applied).toBe('upgraded');
      expect(upgraded.run.weaponLevels['spark-arc']).toBe(3);

      const fullBeltRun: SpireRun = {
        ...base,
        weapons: ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, MAX_SUMMIT_WEAPONS),
        weaponLevels: { a: 2, b: 2, c: 2, d: 2, e: 2, f: 2 },
      };
      const fallback = applyCoopReceivedWeaponGift(fullBeltRun, 'spark-arc', 2);
      expect(fallback.applied).toBe('coins');
      expect(fallback.bonusCoins).toBe(COOP_WEAPON_GIFT_FALLBACK_COINS);
      expect(fallback.run.coins).toBe(fullBeltRun.coins + COOP_WEAPON_GIFT_FALLBACK_COINS);
    });

    it('resolves Campfire Heal Ally, Duo Forge, and incoming Duo Forge Sparks', () => {
      const base = createSpireRun('Sly Fox', 0, 8888);
      const campNode = findNodeByKind(base, 'campfire');
      const campRun = selectSpireNode(
        {
          ...base,
          hearts: 3,
          maxHearts: 5,
          currentNodeId: null,
          map: { ...base.map, nodes: base.map.nodes.map(n => (n.id === campNode.id ? { ...n, row: 0 } : n)) },
        },
        campNode.id
      );
      expect(campRun.phase).toBe('campfire');

      const healedAlly = applyCoopCampfireHealAlly(campRun, 'Penguin');
      expect(healedAlly).not.toBeNull();
      expect(healedAlly!.run.campfire!.resolved).toBe(true);
      expect(healedAlly!.run.hearts).toBe(4);
      expect(healedAlly!.allyHealAmount).toBeGreaterThanOrEqual(2);

      const firstWep = campRun.weapons[0];
      const duoForged = applyCoopCampfireDuoForge(campRun, firstWep, 'Penguin');
      expect(duoForged).not.toBeNull();
      expect(duoForged!.run.weaponLevels[firstWep]).toBe((campRun.weaponLevels[firstWep] ?? 1) + 1);
      expect(duoForged!.run.campfire!.resolved).toBe(true);

      const sparked = applyCoopReceivedDuoForgeSpark(base);
      expect(sparked.upgradedWeaponId).toBe(base.weapons[0]);
      expect(sparked.run.weaponLevels[base.weapons[0]]).toBe((base.weaponLevels[base.weapons[0]] ?? 1) + 1);

      const maxedRun: SpireRun = {
        ...base,
        weaponLevels: Object.fromEntries(base.weapons.map(id => [id, 5])),
      };
      const maxedSpark = applyCoopReceivedDuoForgeSpark(maxedRun);
      expect(maxedSpark.upgradedWeaponId).toBeUndefined();
      expect(maxedSpark.bonusCoins).toBe(COOP_DUO_FORGE_FALLBACK_COINS);
      expect(maxedSpark.run.coins).toBe(maxedRun.coins + COOP_DUO_FORGE_FALLBACK_COINS);
    });
  });

  describe('useCoopSummit Session Controller & Snapshot Hydration', () => {
    it('drives lobby -> map vote -> live combat sync -> incoming shop gift -> reconnect hydration', async () => {
      const harness = createMockCoopClient('p1');
      let latestHook: UseCoopSummitResult | null = null;
      let currentRun: SpireRun | null = null;
      let inSetup = true;

      const Probe: React.FC<{ run: SpireRun | null; setup: boolean }> = ({ run, setup }) => {
        latestHook = useCoopSummit({
          selectedFighter: 'Orange Tabby',
          ascension: 0,
          seed: 5555,
          run,
          inSetup: setup,
          onSetCoopRun: (next, opts) => {
            currentRun = next;
            if (opts?.enterRun) inSetup = false;
            if (opts?.exitToSetup) inSetup = true;
          },
          clientFactory: () => harness.client,
        });
        return null;
      };

      const screen = render(el(Probe, { run: currentRun, setup: inSetup }));

      await act(async () => {
        await latestHook!.createRoom();
      });
      expect(latestHook!.roomCode).toBe('FOX7');

      const host = makePlayer({ playerId: 'p1', role: 'host', fighter: 'Orange Tabby', ready: true });
      const guest = makePlayer({ playerId: 'p2', role: 'guest', fighter: 'Sly Fox', ready: true });
      const lobbySnap: CoopRoomSnapshot = {
        code: 'FOX7',
        phase: 'lobby',
        createdAt: 1000,
        updatedAt: 1000,
        seed: 5555,
        ascension: 0,
        themePacks: [],
        act: 1,
        floor: 0,
        currentNodeId: null,
        players: [host, guest],
        mapVotes: {},
        phaseReady: {},
        fight: null,
        seq: 1,
      };
      act(() => {
        harness.emitSnapshot(lobbySnap);
      });
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      expect(latestHook!.canStartClimb).toBe(true);

      // Start climb -> server emits map snapshot -> local SpireRun created with coopPartySize=2
      act(() => {
        latestHook!.startDuoClimb();
        harness.emitSnapshot({ ...lobbySnap, phase: 'map', seq: 2 });
      });
      expect(harness.client.startClimb).toHaveBeenCalled();
      expect(currentRun).not.toBeNull();
      expect(currentRun!.coopPartySize).toBe(2);
      expect(currentRun!.phase).toBe('map');
      expect(inSetup).toBe(false);
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));

      // Map vote on Floor 1 skirmish node -> NODE_SELECTED enters Before-Fight preview, then PHASE_READY launches fight (2x HP!)
      const entryNodeId = reachableNodeIds(currentRun!.map, null)[0];
      act(() => {
        latestHook!.voteMapNode(entryNodeId);
      });
      expect(harness.client.voteNode).toHaveBeenCalledWith(
        entryNodeId,
        expect.objectContaining({ nodeKind: 'skirmish' })
      );
      act(() => {
        harness.emitMessage({ type: 'NODE_SELECTED', nodeId: entryNodeId, nextPhase: 'preview', seq: 3 });
      });
      expect(currentRun!.phase).toBe('preview');
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      act(() => {
        latestHook!.markPhaseReady('fight');
        harness.emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'preview', toPhase: 'fight', act: 1, floor: 1, seq: 4 });
      });
      expect(currentRun!.phase).toBe('fight');
      expect(harness.client.startFight).toHaveBeenCalledWith(
        expect.objectContaining({
          nodeId: entryNodeId,
          bossMaxHp: scaleFoeHpForParty(currentRun!.activeEncounter!.foes[0].hp, 2),
        })
      );
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));

      // Live combat callbacks & inbound ally hit/parry/gift events
      expect(latestHook!.combatSession).toBeTruthy();
      act(() => {
        latestHook!.combatSession!.callbacks.onDealDamage({ amount: 45, combo: 2, isRainbow: true });
        latestHook!.combatSession!.callbacks.onParryLanded({ perfect: true, staggerMs: 4000 });
        latestHook!.combatSession!.callbacks.onSynergyDelta({ burn: 2 });
        latestHook!.combatSession!.callbacks.onBoardCounterStatus(true);
      });
      expect(harness.client.dealDamage).toHaveBeenCalledWith({ amount: 45, combo: 2, isRainbow: true });
      expect(harness.client.reportParry).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'perfect', staggerMs: 4000 })
      );
      expect(harness.client.sendSynergyDelta).toHaveBeenCalledWith({ burn: 2 });
      expect(harness.client.reportBoardCounterStatus).toHaveBeenCalledWith(true);

      act(() => {
        harness.emitMessage({
          type: 'BOSS_DAMAGED',
          fromPlayerId: 'p2',
          amount: 60,
          bossHp: 115,
          bossMaxHp: 175,
          lethal: false,
          seq: 4,
        });
        harness.emitMessage({
          type: 'PARRY_SYNC',
          fromPlayerId: 'p2',
          kind: 'perfect',
          parryPhase: 'staggered',
          parryMsLeft: 4000,
          parryDurationMs: 4000,
          fairnessStalled: false,
          parryStallsUsed: 0,
          boardHasCounter: { p1: true, p2: true },
          totalParries: 1,
          seq: 5,
        });
      });
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      expect(latestHook!.combatSession!.state.inboundEvents.map(e => e.kind)).toEqual([
        'ally_hit',
        'cross_parry',
      ]);

      // Mid-fight snapshot reconstruction hydrates exact node, fight phase, and 2P scaling
      const midFightSnap: CoopRoomSnapshot = {
        ...lobbySnap,
        phase: 'fight',
        floor: 1,
        currentNodeId: entryNodeId,
        fight: {
          fightId: 'f1',
          nodeId: entryNodeId,
          foeName: currentRun!.activeEncounter!.name,
          bossHp: 90,
          bossMaxHp: 175,
          waveIndex: 0,
          totalWaves: 1,
          startedAt: Date.now(),
          timerSec: 60,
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
        },
        seq: 6,
      };
      const rebuilt = reconstructCoopRunFromSnapshot(midFightSnap, guest);
      expect(rebuilt.fighter).toBe('Sly Fox');
      expect(rebuilt.phase).toBe('fight');
      expect(rebuilt.currentNodeId).toBe(entryNodeId);
      expect(rebuilt.coopPartySize).toBe(2);
    });
  });

  describe('Co-Op UI Components', () => {
    it('renders SpireCoopLobby entry/auto-join and ready/start host controls with E2E testIDs', () => {
      const onJoinRoom = jest.fn();
      const onCreateRoom = jest.fn();
      const screen = render(
        wrap(
          el(SpireCoopLobby, {
            roomCode: null,
            connectionState: 'idle',
            isHost: false,
            localPlayer: null,
            allyPlayer: null,
            selectedFighter: 'Orange Tabby',
            ascension: 0,
            maxSelectableAsc: 1,
            initialCoopCode: 'fox7',
            canStartClimb: false,
            onSelectFighter: () => {},
            onCreateRoom,
            onJoinRoom,
            onLeaveRoom: () => {},
            onToggleReady: () => {},
            onStartClimb: () => {},
          })
        )
      );
      expect(onJoinRoom).toHaveBeenCalledWith('FOX7');
      expect(screen.getByTestId('coop-create-btn')).toBeTruthy();
      expect(screen.getByTestId('coop-join-input')).toBeTruthy();
      expect(screen.getByTestId('coop-join-btn')).toBeTruthy();

      fireEvent.press(screen.getByTestId('coop-create-btn'));
      expect(onCreateRoom).toHaveBeenCalledTimes(1);
    });

    it('renders SpireCoopLobby connected room with code, invite URL, Ready and Start Duo Climb', () => {
      const onStart = jest.fn();
      const onReady = jest.fn();
      const roomScreen = render(
        wrap(
          el(SpireCoopLobby, {
            roomCode: 'FOX7',
            connectionState: 'connected',
            isHost: true,
            localPlayer: {
              playerId: 'p1',
              role: 'host',
              name: 'Orange Tabby',
              fighter: 'Orange Tabby',
              ready: true,
              connected: true,
              hearts: 5,
              maxHearts: 5,
            },
            allyPlayer: {
              playerId: 'p2',
              role: 'guest',
              name: 'Sly Fox',
              fighter: 'Sly Fox',
              ready: true,
              connected: true,
              hearts: 5,
              maxHearts: 5,
            },
            selectedFighter: 'Orange Tabby',
            ascension: 0,
            maxSelectableAsc: 1,
            canStartClimb: true,
            coopServer: 'http://127.0.0.1:8787',
            onSelectFighter: () => {},
            onCreateRoom: () => {},
            onJoinRoom: () => {},
            onLeaveRoom: () => {},
            onToggleReady: onReady,
            onStartClimb: onStart,
          })
        )
      );
      expect(roomScreen.getByTestId('coop-room-code').props.children).toBe('FOX7');
      expect(roomScreen.getByTestId('coop-ally-status')).toBeTruthy();
      expect(roomScreen.getByTestId('coop-invite-url').props.children).toContain('coop=FOX7');
      fireEvent.press(roomScreen.getByTestId('coop-ready-btn'));
      expect(onReady).toHaveBeenCalledTimes(1);
      fireEvent.press(roomScreen.getByTestId('coop-start-btn'));
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('renders SpireCoopBanner with room code, ally status, and reconnecting banner', () => {
      const screen = render(
        wrap(
          el(SpireCoopBanner, {
            roomCode: 'FOX7',
            connectionState: 'connected',
            ally: {
              playerId: 'p2',
              role: 'guest',
              name: 'Sly Fox',
              fighter: 'Sly Fox',
              ready: true,
              connected: false,
              hearts: 4,
              maxHearts: 5,
            },
            notice: 'Fox gifted you +2 ♥!',
          })
        )
      );
      expect(screen.getByTestId('coop-banner-room-code')).toBeTruthy();
      expect(screen.getByTestId('coop-reconnecting-banner')).toBeTruthy();
      expect(screen.getByTestId('coop-banner-notice')).toBeTruthy();
    });

    it('auto-selects 2P Co-Op Duo in SpireSetup when initialCoopCode is passed', () => {
      const screen = render(
        wrap(
          el(SpireSetup, {
            activeRun: null,
            meta: createInitialSpireMeta(),
            initialCoopCode: 'FOX7',
            onStartNew: () => {},
            onResume: () => {},
            onAbandonActive: () => {},
            onExit: () => {},
          })
        )
      );
      expect(screen.getByTestId('spire-mode-solo')).toBeTruthy();
      expect(screen.getByTestId('spire-mode-coop')).toBeTruthy();
      expect(screen.getByTestId('coop-lobby')).toBeTruthy();
    });

    it('renders dual-critter vote badges and mismatch prompt on SpireMap', () => {
      const run = createSpireRun('Orange Tabby', 0, 1234);
      const reachable = reachableNodeIds(run.map, run.currentNodeId);
      expect(reachable.length).toBeGreaterThanOrEqual(2);
      const screen = render(
        wrap(
          el(SpireMap, {
            run,
            onSelectNode: () => {},
            coopVotes: {
              localPlayerId: 'p1',
              localFighter: 'Orange Tabby',
              localVoteNodeId: reachable[0],
              allyFighter: 'Emperor Penguin',
              allyName: 'Emperor Penguin',
              allyVoteNodeId: reachable[1],
              allyConnected: true,
              votesDiffer: true,
            },
          })
        )
      );
      expect(screen.getByTestId(`spire-node-${reachable[0]}`)).toBeTruthy();
      expect(screen.getByTestId(`spire-node-vote-local-${reachable[0]}`)).toBeTruthy();
      expect(screen.getByTestId(`spire-node-vote-ally-${reachable[1]}`)).toBeTruthy();
      expect(screen.getByText('Waiting for ally to agree…')).toBeTruthy();
    });

    it('supports Gift to Ally mode & Gift Heal in SpireShop', () => {
      const base = createSpireRun('Orange Tabby', 0, 2222);
      const shopNode = findNodeByKind(base, 'shop');
      const run = selectSpireNode(
        {
          ...base,
          coins: 400,
          currentNodeId: null,
          map: { ...base.map, nodes: base.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)) },
        },
        shopNode.id
      );
      const onGiftHeal = jest.fn();
      const onGiftWeapon = jest.fn();
      const screen = render(
        wrap(
          el(SpireShop, {
            run,
            shop: run.shop!,
            onBuyWeapon: () => {},
            onBuyUpgrade: () => {},
            onBuyHeal: () => {},
            onForgeWeapon: () => {},
            onReroll: () => {},
            onLeave: () => {},
            coopShop: {
              allyName: 'Sly Fox',
              allyFighter: 'Sly Fox',
              allyHearts: 3,
              allyMaxHearts: 5,
              allyConnected: true,
              giftHealCost: 45,
              giftHealAmount: 2,
              giftedHeal: false,
              localReady: false,
              allyReady: false,
              onGiftHealToAlly: onGiftHeal,
              onGiftWeaponToAlly: onGiftWeapon,
            },
          })
        )
      );
      fireEvent.press(screen.getByTestId('spire-shop-gift-heal'));
      expect(onGiftHeal).toHaveBeenCalledTimes(1);

      fireEvent.press(screen.getByTestId('spire-shop-gift-toggle'));
      fireEvent.press(screen.getByTestId('spire-shop-gift-weapon-0'));
      expect(onGiftWeapon).toHaveBeenCalledWith(0);
    });

    it('renders both critters and Heal Ally / Duo Forge actions in SpireCampfire', () => {
      const base = createSpireRun('Orange Tabby', 0, 3333);
      const campNode = findNodeByKind(base, 'campfire');
      const run = selectSpireNode(
        {
          ...base,
          currentNodeId: null,
          map: { ...base.map, nodes: base.map.nodes.map(n => (n.id === campNode.id ? { ...n, row: 0 } : n)) },
        },
        campNode.id
      );
      const onHealAlly = jest.fn();
      const onDuoForge = jest.fn();
      const screen = render(
        wrap(
          el(SpireCampfire, {
            run,
            campfire: run.campfire!,
            onRest: () => {},
            onForge: () => {},
            onMeditate: () => {},
            onLeave: () => {},
            coopCampfire: {
              allyName: 'Sly Fox',
              allyFighter: 'Sly Fox',
              allyHearts: 2,
              allyMaxHearts: 5,
              allyConnected: true,
              allyHealAmount: 2,
              localReady: false,
              allyReady: false,
              onHealAlly,
              onDuoForge,
            },
          })
        )
      );
      expect(screen.getByTestId('spire-campfire-ally-avatar')).toBeTruthy();
      fireEvent.press(screen.getByTestId('spire-campfire-heal-ally'));
      expect(onHealAlly).toHaveBeenCalledTimes(1);

      fireEvent.press(screen.getByTestId('spire-campfire-duo-forge-open'));
      fireEvent.press(screen.getByTestId(`spire-campfire-duo-forge-${run.weapons[0]}`));
      expect(onDuoForge).toHaveBeenCalledWith(run.weapons[0]);
    });

    it('turns SpireRewardScreen Continue into a Ready barrier in Co-Op', () => {
      const run = createSpireRun('Orange Tabby', 0, 4444);
      const reward: SpireRewardBundle = {
        nodeKind: 'skirmish',
        foeName: 'Meadow Slime',
        coinsEarned: 40,
        parryBonusCoins: 0,
        dpm: 120,
        biggestHit: 42,
        parries: 1,
        perfectParries: 0,
        weaponOptions: [],
        weaponClaimed: true,
        weaponRerolled: false,
        skillOptions: [],
        skillClaimed: true,
        isActBoss: false,
      };
      const onContinue = jest.fn();
      const screen = render(
        wrap(
          el(SpireRewardScreen, {
            run,
            reward,
            lastFight: null,
            onClaimWeapon: () => {},
            onRerollWeapons: () => {},
            onSkipWeapon: () => {},
            onClaimSkill: () => {},
            onSkipSkill: () => {},
            onContinue,
            coopReady: {
              allyName: 'Fox',
              localReady: false,
              allyReady: false,
              allyConnected: true,
            },
          })
        )
      );
      expect(screen.getByText('Ready')).toBeTruthy();
      fireEvent.press(screen.getByTestId('spire-reward-continue'));
      expect(onContinue).toHaveBeenCalledTimes(1);
    });

    it('shows Waiting state on SpireRewardScreen Ready barrier until ally is ready', () => {
      const run = createSpireRun('Orange Tabby', 0, 4444);
      const reward: SpireRewardBundle = {
        nodeKind: 'skirmish',
        foeName: 'Meadow Slime',
        coinsEarned: 40,
        parryBonusCoins: 0,
        dpm: 120,
        biggestHit: 42,
        parries: 1,
        perfectParries: 0,
        weaponOptions: [],
        weaponClaimed: true,
        weaponRerolled: false,
        skillOptions: [],
        skillClaimed: true,
        isActBoss: false,
      };
      const waitingScreen = render(
        wrap(
          el(SpireRewardScreen, {
            run,
            reward,
            lastFight: null,
            onClaimWeapon: () => {},
            onRerollWeapons: () => {},
            onSkipWeapon: () => {},
            onClaimSkill: () => {},
            onSkipSkill: () => {},
            onContinue: () => {},
            coopReady: {
              allyName: 'Fox',
              localReady: true,
              allyReady: false,
              allyConnected: true,
            },
          })
        )
      );
      expect(waitingScreen.getByTestId('spire-reward-coop-status')).toBeTruthy();
      expect(waitingScreen.getAllByText('Waiting for Fox…').length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('3P & 4P Party Support (Lobby, Banner, HUD, Damage Comparison, Targeted Gifts & Hook)', () => {
    it('renders 4-slot SpireCoopLobby with scaling pill and Start 4P Climb', () => {
      const p1 = makePlayer({ playerId: 'p1', role: 'host', name: 'Tabby', fighter: 'Orange Tabby', ready: true });
      const p2 = makePlayer({ playerId: 'p2', role: 'guest', name: 'Fox', fighter: 'Sly Fox', ready: true });
      const p3 = makePlayer({ playerId: 'p3', role: 'guest', name: 'Penguin', fighter: 'Emperor Penguin', ready: true });
      const p4 = makePlayer({ playerId: 'p4', role: 'guest', name: 'Panda', fighter: 'Panda', ready: true });

      const screen = render(
        wrap(
          el(SpireCoopLobby, {
            roomCode: 'QUAD',
            connectionState: 'connected',
            isHost: true,
            localPlayer: p1,
            allyPlayer: p2,
            allyPlayers: [p2, p3, p4],
            selectedFighter: 'Orange Tabby',
            ascension: 0,
            maxSelectableAsc: 1,
            canStartClimb: true,
            onSelectFighter: () => {},
            onCreateRoom: () => {},
            onJoinRoom: () => {},
            onLeaveRoom: () => {},
            onToggleReady: () => {},
            onStartClimb: () => {},
          })
        )
      );

      expect(screen.getByTestId('coop-party-slot-2')).toBeTruthy();
      expect(screen.getByTestId('coop-party-slot-3')).toBeTruthy();
      expect(screen.getByTestId('coop-party-slot-4')).toBeTruthy();
      expect(screen.getByTestId('coop-scaling-pill')).toBeTruthy();
      expect(screen.getByText('4P Party · 4× Foe HP')).toBeTruthy();
      expect(screen.getByText('Start 4P Climb')).toBeTruthy();
    });

    it('renders 3-ally SpireCoopBanner, multi-ally CoopAllyHud with targeted gift, and 4-player CoopDamageComparisonCard', () => {
      const p2 = makePlayer({ playerId: 'p2', role: 'guest', name: 'Fox', fighter: 'Sly Fox', hearts: 4, maxHearts: 5 });
      const p3 = makePlayer({ playerId: 'p3', role: 'guest', name: 'Penguin', fighter: 'Emperor Penguin', hearts: 2, maxHearts: 5 });
      const p4 = makePlayer({ playerId: 'p4', role: 'guest', name: 'Panda', fighter: 'Panda', hearts: 5, maxHearts: 6, caged: true });

      const banner = render(
        wrap(
          el(SpireCoopBanner, {
            roomCode: 'QUAD',
            connectionState: 'connected',
            ally: p2,
            allies: [p2, p3, p4],
            phaseReadyByPlayer: { p2: true, p3: false, p4: false },
          })
        )
      );
      expect(banner.getByText('QUAD · 4P')).toBeTruthy();
      expect(banner.getByTestId('coop-banner-ally-status')).toBeTruthy();
      expect(banner.getByTestId('coop-banner-ally-status-1')).toBeTruthy();
      expect(banner.getByTestId('coop-banner-ally-status-2')).toBeTruthy();

      const onSendGift = jest.fn();
      const hud = render(
        wrap(
          el(CoopAllyHud, {
            allyFighter: 'Sly Fox',
            allyName: 'Fox',
            allyHearts: 4,
            allyMaxHearts: 5,
            allyCaged: false,
            allyConnected: true,
            allyCombo: 1,
            heroSize: 56,
            giftCharge: 3,
            giftChargeMax: 3,
            onSendGift,
            allies: [
              { playerId: 'p2', fighter: 'Sly Fox', name: 'Fox', hearts: 4, maxHearts: 5, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 2 },
              { playerId: 'p3', fighter: 'Emperor Penguin', name: 'Penguin', hearts: 2, maxHearts: 5, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 0 },
              { playerId: 'p4', fighter: 'Panda', name: 'Panda', hearts: 0, maxHearts: 6, caged: true, rescueProgress: 1, rescueNeeded: 3, connected: true, combo: 0 },
            ],
          })
        )
      );
      expect(hud.getByTestId('coop-ally-card-p2')).toBeTruthy();
      expect(hud.getByTestId('coop-ally-card-p3')).toBeTruthy();
      expect(hud.getByTestId('coop-ally-card-p4')).toBeTruthy();
      fireEvent.press(hud.getByTestId('coop-ally-card-p3'));
      fireEvent.press(hud.getByTestId('coop-send-gift-btn'));
      expect(onSendGift).toHaveBeenCalledWith('wild_card', 'p3');

      const cmp = render(
        wrap(
          el(CoopDamageComparisonCard, {
            comparison: {
              mode: 'fight',
              durationMs: 20_000,
              players: [
                { playerId: 'p1', name: 'Tabby', fighter: 'Orange Tabby', isLocal: true, totalDamage: 320, sets: 6, color: '#F5B800' },
                { playerId: 'p2', name: 'Fox', fighter: 'Sly Fox', isLocal: false, totalDamage: 410, sets: 7, color: '#16AA98' },
                { playerId: 'p3', name: 'Penguin', fighter: 'Emperor Penguin', isLocal: false, totalDamage: 290, sets: 5, color: '#EC4899' },
                { playerId: 'p4', name: 'Panda', fighter: 'Panda', isLocal: false, totalDamage: 260, sets: 4, color: '#8B5CF6' },
              ],
              points: [
                { tMs: 0, label: '0:00', byPlayer: { p1: 0, p2: 0, p3: 0, p4: 0 } },
                { tMs: 20_000, label: '0:20', byPlayer: { p1: 320, p2: 410, p3: 290, p4: 260 } },
              ],
            },
          })
        )
      );
      expect(cmp.getByText('PARTY DAMAGE OUTPUT OVER TIME')).toBeTruthy();
      expect(cmp.getByText('Fox Leads')).toBeTruthy();
      expect(cmp.getByTestId('coop-damage-player-local')).toBeTruthy();
      expect(cmp.getByTestId('coop-damage-player-ally')).toBeTruthy();
      expect(cmp.getByTestId('coop-damage-player-ally-1')).toBeTruthy();
      expect(cmp.getByTestId('coop-damage-player-ally-2')).toBeTruthy();
    });

    it('lets players choose which ally receives Shop and Campfire gifts in 3P/4P and runs 3P useCoopSummit lifecycle', async () => {
      const base = createSpireRun('Orange Tabby', 0, 9191);
      const shopNode = findNodeByKind(base, 'shop');
      const shopRun = selectSpireNode(
        {
          ...base,
          coins: 500,
          currentNodeId: null,
          map: { ...base.map, nodes: base.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)) },
        },
        shopNode.id
      );
      const allies = [
        { playerId: 'p2', role: 'guest' as const, name: 'Fox', fighter: 'Sly Fox' as const, ready: true, connected: true, hearts: 4, maxHearts: 5 },
        { playerId: 'p3', role: 'guest' as const, name: 'Penguin', fighter: 'Emperor Penguin' as const, ready: true, connected: true, hearts: 2, maxHearts: 5 },
      ];
      const onGiftHeal = jest.fn();
      const onGiftWeapon = jest.fn();
      const shopView = render(
        wrap(
          el(SpireShop, {
            run: shopRun,
            shop: shopRun.shop!,
            onBuyWeapon: () => {},
            onBuyUpgrade: () => {},
            onBuyHeal: () => {},
            onForgeWeapon: () => {},
            onReroll: () => {},
            onLeave: () => {},
            coopShop: {
              allyName: 'Fox',
              allyFighter: 'Sly Fox',
              allyHearts: 4,
              allyMaxHearts: 5,
              allyConnected: true,
              allies,
              readyCount: 1,
              totalPlayers: 3,
              allAlliesReady: false,
              giftHealCost: 30,
              giftHealAmount: 2,
              giftedHeal: false,
              localReady: false,
              allyReady: false,
              onGiftHealToAlly: onGiftHeal,
              onGiftWeaponToAlly: onGiftWeapon,
            },
          })
        )
      );
      expect(shopView.getByTestId('spire-shop-gift-targets')).toBeTruthy();
      fireEvent.press(shopView.getByTestId('spire-shop-gift-target-p3'));
      fireEvent.press(shopView.getByTestId('spire-shop-gift-heal'));
      expect(onGiftHeal).toHaveBeenCalledWith('p3');

      const campNode = findNodeByKind(base, 'campfire');
      const campRun = selectSpireNode(
        {
          ...base,
          currentNodeId: null,
          map: { ...base.map, nodes: base.map.nodes.map(n => (n.id === campNode.id ? { ...n, row: 0 } : n)) },
        },
        campNode.id
      );
      const onCampHeal = jest.fn();
      const onDuoForge = jest.fn();
      const campView = render(
        wrap(
          el(SpireCampfire, {
            run: campRun,
            campfire: campRun.campfire!,
            onRest: () => {},
            onForge: () => {},
            onMeditate: () => {},
            onLeave: () => {},
            coopCampfire: {
              allyName: 'Fox',
              allyFighter: 'Sly Fox',
              allyHearts: 4,
              allyMaxHearts: 5,
              allyConnected: true,
              allies,
              readyCount: 1,
              totalPlayers: 3,
              allAlliesReady: false,
              allyHealAmount: 2,
              localReady: false,
              allyReady: false,
              onHealAlly: onCampHeal,
              onDuoForge,
            },
          })
        )
      );
      fireEvent.press(campView.getByTestId('spire-campfire-target-p3'));
      fireEvent.press(campView.getByTestId('spire-campfire-heal-ally'));
      expect(onCampHeal).toHaveBeenCalledWith('p3');

      // Hook check: 3P room sets coopPartySize = 3 and launches 3× HP encounters
      const harness = createMockCoopClient('p1');
      let latestHook: UseCoopSummitResult | null = null;
      let currentRun: SpireRun | null = null;
      let inSetup = true;
      const Probe = ({ run, setup }: { run: SpireRun | null; setup: boolean }) => {
        latestHook = useCoopSummit({
          selectedFighter: 'Orange Tabby',
          ascension: 0,
          seed: 5150,
          run,
          inSetup: setup,
          onSetCoopRun: (next, opts) => {
            currentRun = next;
            if (opts?.enterRun) inSetup = false;
            if (opts?.exitToSetup) inSetup = true;
          },
          clientFactory: () => harness.client,
        });
        return null;
      };
      const hookScreen = render(el(Probe, { run: currentRun, setup: inSetup }));
      await act(async () => {
        await latestHook!.createRoom();
      });
      const snap3p: CoopRoomSnapshot = {
        code: 'TRIO',
        phase: 'lobby',
        seed: 5150,
        ascension: 0,
        themePacks: [],
        act: 1,
        floor: 0,
        currentNodeId: null,
        players: [
          makePlayer({ playerId: 'p1', role: 'host', name: 'Tabby', fighter: 'Orange Tabby', ready: true }),
          makePlayer({ playerId: 'p2', role: 'guest', name: 'Fox', fighter: 'Sly Fox', ready: true }),
          makePlayer({ playerId: 'p3', role: 'guest', name: 'Penguin', fighter: 'Emperor Penguin', ready: true }),
        ],
        mapVotes: {},
        phaseReady: {},
        fight: null,
        createdAt: 1,
        updatedAt: 1,
        seq: 1,
      };
      act(() => harness.emitSnapshot(snap3p));
      hookScreen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      expect(latestHook!.allyPlayers).toHaveLength(2);
      expect(latestHook!.partySize).toBe(3);
      expect(latestHook!.canStartClimb).toBe(true);

      act(() => {
        latestHook!.startDuoClimb();
        harness.emitSnapshot({ ...snap3p, phase: 'map', floor: 1, seq: 2 });
      });
      hookScreen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      expect(currentRun!.coopPartySize).toBe(3);
      const entryId = reachableNodeIds(currentRun!.map, null)[0];
      act(() => {
        harness.emitMessage({ type: 'NODE_SELECTED', nodeId: entryId, nextPhase: 'preview', seq: 3 });
      });
      hookScreen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      act(() => {
        harness.emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'preview', toPhase: 'fight', act: 1, floor: 1, seq: 4 });
      });
      hookScreen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      const expected3xHp = spireEncounterToLevel(currentRun!, currentRun!.activeEncounter!, { coopPartySize: 3 }).foes[0].hp;
      expect(harness.client.startFight).toHaveBeenCalledWith(
        expect.objectContaining({ bossMaxHp: expected3xHp })
      );
      expect(latestHook!.combatSession?.state.allies).toHaveLength(2);
    });

    it('attributes 4P cage rescues to the rescuer, emits allyPlayerId, calls leaveLobby(), and routes per-ally reactions in CoopAllyHud', async () => {
      const harness = createMockCoopClient('p1');
      let currentRun: SpireRun | null = null;
      let inSetup = true;
      let latestHook: UseCoopSummitResult | null = null;

      const Probe: React.FC<{ run: SpireRun | null; setup: boolean }> = ({ run, setup }) => {
        latestHook = useCoopSummit({
          selectedFighter: 'Orange Tabby',
          ascension: 0,
          seed: 7777,
          run,
          inSetup: setup,
          onSetCoopRun: (next, opts) => {
            currentRun = next;
            if (opts?.enterRun) inSetup = false;
            if (opts?.exitToSetup) inSetup = true;
          },
          clientFactory: () => harness.client,
        });
        return null;
      };
      const screen = render(el(Probe, { run: currentRun, setup: inSetup }));
      await act(async () => {
        await latestHook!.createRoom();
      });
      const snap4p: CoopRoomSnapshot = {
        code: 'QUAD',
        phase: 'fight',
        seed: 7777,
        ascension: 0,
        themePacks: [],
        act: 1,
        floor: 1,
        currentNodeId: 'a1-r0-c0',
        players: [
          makePlayer({ playerId: 'p1', role: 'host', name: 'Tabby', fighter: 'Orange Tabby', ready: true, caged: true, hearts: 0 }),
          makePlayer({ playerId: 'p2', role: 'guest', name: 'Fox', fighter: 'Sly Fox', ready: true }),
          makePlayer({ playerId: 'p3', role: 'guest', name: 'Penguin', fighter: 'Emperor Penguin', ready: true }),
          makePlayer({ playerId: 'p4', role: 'guest', name: 'Panda', fighter: 'Panda', ready: true }),
        ],
        mapVotes: {},
        phaseReady: {},
        fight: {
          fightId: 'f4',
          nodeId: 'a1-r0-c0',
          foeName: 'Meadow Slime',
          bossHp: 300,
          bossMaxHp: 376,
          waveIndex: 0,
          totalWaves: 1,
          startedAt: Date.now(),
          timerSec: 120,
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
          outcome: 'active',
        },
        createdAt: 1,
        updatedAt: 1,
        seq: 1,
      };
      act(() => harness.emitSnapshot(snap4p));
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));

      act(() => {
        harness.emitMessage({
          type: 'PLAYER_REVIVED',
          playerId: 'p1',
          rescuerPlayerId: 'p4',
          hearts: 1,
          reason: 'fight_won',
          seq: 2,
        });
      });
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      const rescueEv = latestHook!.combatSession?.state.inboundEvents.find(e => e.kind === 'ally_rescued');
      expect(rescueEv).toMatchObject({
        kind: 'ally_rescued',
        isLocal: true,
        rescuerName: 'Panda',
        allyPlayerId: 'p4',
        hearts: 1,
        reason: 'fight_won',
      });

      const hud4p = render(
        el(CoopAllyHud, {
          allyFighter: 'Sly Fox',
          allyName: 'your allies',
          allyHearts: 5,
          allyMaxHearts: 5,
          allyCaged: false,
          allyConnected: true,
          allyCombo: 0,
          allies: latestHook!.combatSession!.state.allies,
          allyReaction: { type: 'ecstatic', id: 1 },
          allyReactionPlayerId: 'p4',
          heroSize: 56,
          compact: true,
          giftCharge: 3,
          giftChargeMax: 3,
          onSendGift: jest.fn(),
        })
      );
      expect(hud4p.getByTestId('coop-ally-avatar')).toBeTruthy();
      expect(hud4p.getByTestId('coop-ally-avatar-1')).toBeTruthy();
      expect(hud4p.getByTestId('coop-ally-avatar-2')).toBeTruthy();
      expect(hud4p.getByTestId('coop-ally-card-p4')).toBeTruthy();

      act(() => {
        latestHook!.leaveRoom();
      });
      expect(harness.client.leaveLobby).toHaveBeenCalled();
      expect(harness.client.disconnect).toHaveBeenCalled();
    });

    it('disambiguates duplicate fighter names, accumulates concurrent BOSS_DAMAGED hits, and surfaces Continue-offline CTA on SpireCoopBanner', async () => {
      const names = disambiguateCoopPlayerNames([
        makePlayer({ playerId: 'p1', role: 'host', fighter: 'Axolotl', name: 'Axolotl' }),
        makePlayer({ playerId: 'p2', role: 'guest', fighter: 'Sly Fox', name: 'Sly Fox' }),
        makePlayer({ playerId: 'p3', role: 'guest', fighter: 'Axolotl', name: 'Axolotl' }),
      ]);
      expect(names.get('p1')).toBe('Axolotl (P1)');
      expect(names.get('p2')).toBe('Sly Fox');
      expect(names.get('p3')).toBe('Axolotl (P3)');

      const harness = createMockCoopClient('p1');
      let currentRun: SpireRun | null = null;
      let inSetup = true;
      let latestHook: UseCoopSummitResult | null = null;
      const Probe: React.FC<{ run: SpireRun | null; setup: boolean }> = ({ run, setup }) => {
        latestHook = useCoopSummit({
          selectedFighter: 'Axolotl',
          ascension: 0,
          seed: 8888,
          run,
          inSetup: setup,
          onSetCoopRun: (next, opts) => {
            currentRun = next;
            if (opts?.enterRun) inSetup = false;
            if (opts?.exitToSetup) inSetup = true;
          },
          clientFactory: () => harness.client,
        });
        return null;
      };
      const screen = render(el(Probe, { run: currentRun, setup: inSetup }));
      await act(async () => {
        await latestHook!.createRoom();
      });
      const snap4p: CoopRoomSnapshot = {
        code: 'CONC',
        phase: 'fight',
        seed: 8888,
        ascension: 0,
        themePacks: [],
        act: 1,
        floor: 1,
        currentNodeId: 'a1-r0-c0',
        players: [
          makePlayer({ playerId: 'p1', role: 'host', fighter: 'Axolotl', name: 'Axolotl', ready: true }),
          makePlayer({ playerId: 'p2', role: 'guest', fighter: 'Sly Fox', name: 'Sly Fox', ready: true }),
          makePlayer({ playerId: 'p3', role: 'guest', fighter: 'Axolotl', name: 'Axolotl', ready: true }),
          makePlayer({ playerId: 'p4', role: 'guest', fighter: 'Panda', name: 'Panda', ready: true }),
        ],
        mapVotes: {},
        phaseReady: {},
        fight: {
          fightId: 'f-conc',
          nodeId: 'a1-r0-c0',
          foeName: 'Meadow Slime',
          bossHp: 376,
          bossMaxHp: 376,
          waveIndex: 0,
          totalWaves: 1,
          startedAt: Date.now(),
          timerSec: 120,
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
          outcome: 'active',
        },
        createdAt: 1,
        updatedAt: 1,
        seq: 1,
      };
      act(() => harness.emitSnapshot(snap4p));
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));

      // Emit two hits from different allies in a single synchronous batch -> both must accumulate!
      act(() => {
        harness.emitMessage({
          type: 'BOSS_DAMAGED',
          fromPlayerId: 'p2',
          amount: 40,
          bossHp: 336,
          bossMaxHp: 376,
          combo: 1,
          lethal: false,
          seq: 2,
        });
        harness.emitMessage({
          type: 'BOSS_DAMAGED',
          fromPlayerId: 'p3',
          amount: 55,
          bossHp: 281,
          bossMaxHp: 376,
          combo: 2,
          lethal: false,
          seq: 3,
        });
      });
      screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      expect(latestHook!.snapshot?.fight?.damageByPlayer).toEqual({ p2: 40, p3: 55 });
      expect(latestHook!.snapshot?.fight?.setsByPlayer).toEqual({ p2: 1, p3: 1 });
      expect(latestHook!.snapshot?.fight?.bossHp).toBe(281);

      const onContinueOffline = jest.fn();
      const banner = render(
        el(SpireCoopBanner, {
          roomCode: 'CONC',
          connectionState: 'connected',
          ally: latestHook!.allyPlayer,
          allies: [
            { ...latestHook!.allyPlayers[0], connected: true },
            { ...latestHook!.allyPlayers[1], connected: false },
            { ...latestHook!.allyPlayers[2], connected: false },
          ],
          canContinueWithoutOffline: true,
          onContinueWithoutOffline: onContinueOffline,
        })
      );
      expect(banner.getByText('2 allies disconnected — waiting…')).toBeTruthy();
      fireEvent.press(banner.getByTestId('coop-continue-offline-btn'));
      expect(onContinueOffline).toHaveBeenCalledTimes(1);
    });

    it('renders full 8P Lobby, 7-ally Banner, 7-ally HUD with targeted gift, +4 Map vote overflow, 8P Damage Comparison & 8P useCoopSummit lifecycle', async () => {
      const fighters = [
        'Orange Tabby',
        'Sly Fox',
        'Emperor Penguin',
        'Panda',
        'Corgi',
        'Axolotl',
        'Cairn Turtle',
        'Ember Tiger',
      ] as const;
      const party = fighters.map((fighter, i) =>
        makePlayer({
          playerId: `p${i + 1}`,
          role: i === 0 ? 'host' : 'guest',
          name: `Hero${i + 1}`,
          fighter,
          ready: true,
          hearts: 5 - (i % 3),
          maxHearts: 6,
        })
      );
      const allies = party.slice(1);

      const lobby = render(
        wrap(
          el(SpireCoopLobby, {
            roomCode: 'RAID',
            connectionState: 'connected',
            isHost: true,
            localPlayer: party[0],
            allyPlayer: party[1],
            allyPlayers: allies,
            selectedFighter: 'Orange Tabby',
            ascension: 0,
            maxSelectableAsc: 1,
            canStartClimb: true,
            onSelectFighter: () => {},
            onCreateRoom: () => {},
            onJoinRoom: () => {},
            onLeaveRoom: () => {},
            onToggleReady: () => {},
            onStartClimb: () => {},
          })
        )
      );
      for (let slot = 2; slot <= 8; slot++) {
        expect(lobby.getByTestId(`coop-party-slot-${slot}`)).toBeTruthy();
      }
      expect(lobby.getByText('8P Party · 8× Foe HP')).toBeTruthy();
      expect(lobby.getByText('Start 8P Climb')).toBeTruthy();

      const banner = render(
        wrap(
          el(SpireCoopBanner, {
            roomCode: 'RAID',
            connectionState: 'connected',
            ally: allies[0],
            allies,
            phaseReadyByPlayer: { p2: true, p8: true },
          })
        )
      );
      expect(banner.getByText('RAID · 8P')).toBeTruthy();
      expect(banner.getByTestId('coop-banner-ally-status')).toBeTruthy();
      for (let i = 1; i < allies.length; i++) {
        expect(banner.getByTestId(`coop-banner-ally-status-${i}`)).toBeTruthy();
      }

      const onSendGift = jest.fn();
      const hud = render(
        wrap(
          el(CoopAllyHud, {
            allyFighter: allies[0].fighter,
            allyName: 'your allies',
            allyHearts: 4,
            allyMaxHearts: 6,
            allyCaged: false,
            allyConnected: true,
            allyCombo: 0,
            heroSize: 56,
            compact: true,
            giftCharge: 3,
            giftChargeMax: 3,
            onSendGift,
            allies: allies.map(a => ({
              playerId: a.playerId,
              fighter: a.fighter,
              name: a.name,
              hearts: a.hearts,
              maxHearts: a.maxHearts,
              caged: false,
              rescueProgress: 0,
              rescueNeeded: 3,
              connected: true,
              combo: 1,
            })),
          })
        )
      );
      for (const a of allies) {
        expect(hud.getByTestId(`coop-ally-card-${a.playerId}`)).toBeTruthy();
      }
      expect(hud.getByTestId('coop-ally-avatar')).toBeTruthy();
      expect(hud.getByTestId('coop-ally-avatar-6')).toBeTruthy();
      fireEvent.press(hud.getByTestId('coop-ally-card-p8'));
      fireEvent.press(hud.getByTestId('coop-send-gift-btn'));
      expect(onSendGift).toHaveBeenCalledWith('wild_card', 'p8');

      // Map vote pin shows 3 avatars + "+4" overflow chip when 7 allies vote on the same node
      const mapRun = createSpireRun('Orange Tabby', 0, 8181);
      const reachable = reachableNodeIds(mapRun.map, null);
      const targetNode = reachable[0];
      const mapView = render(
        wrap(
          el(SpireMap, {
            run: mapRun,
            onSelectNode: () => {},
            coopVotes: {
              localPlayerId: 'p1',
              localFighter: 'Orange Tabby',
              localVoteNodeId: targetNode,
              allyFighter: allies[0].fighter,
              allyName: allies[0].name,
              allyVoteNodeId: targetNode,
              allyVotes: allies.map(a => ({
                playerId: a.playerId,
                fighter: a.fighter,
                name: a.name,
                voteNodeId: targetNode,
                connected: true,
              })),
              allyConnected: true,
              votesDiffer: false,
            },
          })
        )
      );
      expect(mapView.getByTestId(`spire-node-vote-ally-${targetNode}`)).toBeTruthy();
      expect(mapView.getByTestId(`spire-node-vote-ally-more-${targetNode}`)).toBeTruthy();
      expect(mapView.getByText('+4')).toBeTruthy();

      // 8-Player Damage Comparison renders all 8 players without clipping at 4
      const cmp = render(
        wrap(
          el(CoopDamageComparisonCard, {
            comparison: {
              mode: 'fight',
              durationMs: 25_000,
              players: party.map((p, idx) => ({
                playerId: p.playerId,
                name: p.name,
                fighter: p.fighter,
                isLocal: idx === 0,
                totalDamage: 200 + idx * 45,
                sets: 4 + idx,
                color: COOP_PLAYER_PALETTE[idx],
              })),
              points: [
                { tMs: 0, label: '0:00', byPlayer: Object.fromEntries(party.map(p => [p.playerId, 0])) },
                { tMs: 25_000, label: '0:25', byPlayer: Object.fromEntries(party.map((p, idx) => [p.playerId, 200 + idx * 45])) },
              ],
            },
          })
        )
      );
      expect(cmp.getByText('Hero8 Leads')).toBeTruthy();
      expect(cmp.getByTestId('coop-damage-player-local')).toBeTruthy();
      expect(cmp.getByTestId('coop-damage-player-ally')).toBeTruthy();
      for (let i = 1; i <= 6; i++) {
        expect(cmp.getByTestId(`coop-damage-player-ally-${i}`)).toBeTruthy();
      }

      // Hook check: 8P room sets coopPartySize = 8 and launches 8× HP encounters with 7 allies
      const harness = createMockCoopClient('p1');
      let latestHook: UseCoopSummitResult | null = null;
      let currentRun: SpireRun | null = null;
      let inSetup = true;
      const Probe = ({ run, setup }: { run: SpireRun | null; setup: boolean }) => {
        latestHook = useCoopSummit({
          selectedFighter: 'Orange Tabby',
          ascension: 0,
          seed: 8181,
          run,
          inSetup: setup,
          onSetCoopRun: (next, opts) => {
            currentRun = next;
            if (opts?.enterRun) inSetup = false;
            if (opts?.exitToSetup) inSetup = true;
          },
          clientFactory: () => harness.client,
        });
        return null;
      };
      const hookScreen = render(el(Probe, { run: currentRun, setup: inSetup }));
      await act(async () => {
        await latestHook!.createRoom();
      });
      const snap8p: CoopRoomSnapshot = {
        code: 'RAID',
        phase: 'lobby',
        seed: 8181,
        ascension: 0,
        themePacks: [],
        act: 1,
        floor: 0,
        currentNodeId: null,
        players: party,
        mapVotes: {},
        phaseReady: {},
        fight: null,
        createdAt: 1,
        updatedAt: 1,
        seq: 1,
      };
      act(() => harness.emitSnapshot(snap8p));
      hookScreen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      expect(latestHook!.allyPlayers).toHaveLength(7);
      expect(latestHook!.partySize).toBe(8);
      expect(latestHook!.canStartClimb).toBe(true);

      act(() => {
        latestHook!.startDuoClimb();
        harness.emitSnapshot({ ...snap8p, phase: 'map', floor: 1, seq: 2 });
      });
      hookScreen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      expect(currentRun!.coopPartySize).toBe(8);
      const entryId = reachableNodeIds(currentRun!.map, null)[0];
      act(() => {
        harness.emitMessage({ type: 'NODE_SELECTED', nodeId: entryId, nextPhase: 'preview', seq: 3 });
      });
      hookScreen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      act(() => {
        harness.emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'preview', toPhase: 'fight', act: 1, floor: 1, seq: 4 });
      });
      hookScreen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
      const expected8xHp = spireEncounterToLevel(currentRun!, currentRun!.activeEncounter!, { coopPartySize: 8 }).foes[0].hp;
      expect(harness.client.startFight).toHaveBeenCalledWith(
        expect.objectContaining({ bossMaxHp: expected8xHp })
      );
      expect(latestHook!.combatSession?.state.allies).toHaveLength(7);
    });
  });
});
