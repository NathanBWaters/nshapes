/**
 * Starfall Summit Co-Op (2P–8P) — URL deep-linking, HP scaling, vote/ready/gift helpers,
 * `useCoopSummit` controller lifecycle, and UI components.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { buildSummitCoopShareUrl, DEFAULT_SHARE_BASE_URL, normalizeCoopRoomCode, parseShareUrlParams } from '@/adventure/dailySeed';
import { clampCoopPartySize, COOP_DUO_HP_MULTIPLIER, COOP_PARTY_HP_MULTIPLIER, scaleFoeHpForParty, spireEncounterLoadout, spireEncounterToLevel } from '@/spire/engine/bridge';
import {
  applyCoopCampfireDuoForge, applyCoopCampfireHealAlly, applyCoopReceivedDuoForgeSpark,
  applyCoopReceivedHeal, applyCoopReceivedWeaponGift, applyCoopShopGiftHeal, applyCoopShopGiftWeapon,
  COOP_DUO_FORGE_FALLBACK_COINS, COOP_SHOP_GIFT_HEAL_AMOUNT, COOP_WEAPON_GIFT_FALLBACK_COINS,
  evaluateMapVoteConsensus, evaluateReadyBarrier,
} from '@/spire/engine/coopHelpers';
import { createSpireRun, MAX_SUMMIT_WEAPONS } from '@/spire/engine/runState';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import { createInitialSpireMeta } from '@/spire/save';
import type { SpireRun } from '@/spire/types';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import SpireCoopBanner from '@/spire/components/SpireCoopBanner';
import SpireSetup from '@/spire/components/SpireSetup';
import SpireMap from '@/spire/components/SpireMap';
import SpireShop from '@/spire/components/SpireShop';
import SpireCampfire from '@/spire/components/SpireCampfire';
import CoopAllyHud from '@/adventure/components/CoopAllyHud';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import { disambiguateCoopPlayerNames, reconstructCoopRunFromSnapshot, useCoopSummit, type UseCoopSummitResult } from '@/spire/hooks/useCoopSummit';
import { COOP_MAX_PLAYERS, COOP_PLAYER_PALETTE, type CoopRoomSnapshot } from '@/coop/protocol';
import { SocialProfileStorage } from '@/social/profile';
import type { CoopFighterName } from '@/spire/hooks/coopContracts';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import {
  coopLobbyProps, enterSpireNode, expectIds, findSpireNode, makeCoopFightSnapshot, makeCoopPlayer,
  makeCoopRoomSnapshot, makeParty, makeSpireReward, MockCoopClient, noop, spireCampfireProps,
  spireRewardProps, spireShopProps,
} from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());

const el = React.createElement;

const mountSummitHook = (opts: { fighter?: CoopFighterName; seed?: number; playerId?: string } = {}) => {
  const client = new MockCoopClient({ playerId: opts.playerId ?? 'p1', defaultCode: 'K7NP' });
  let latestHook: UseCoopSummitResult | null = null;
  let currentRun: SpireRun | null = null;
  let inSetup = true;
  const Probe: React.FC<{ run: SpireRun | null; setup: boolean }> = ({ run, setup }) => {
    latestHook = useCoopSummit({
      selectedFighter: opts.fighter ?? 'Orange Tabby', ascension: 0, seed: opts.seed ?? 5555, run, inSetup: setup,
      onSetCoopRun: (next, o) => { currentRun = next; if (o?.enterRun) inSetup = false; if (o?.exitToSetup) inSetup = true; },
      clientFactory: () => client,
    });
    return null;
  };
  const screen = render(el(Probe, { run: currentRun, setup: inSetup }));
  const sync = () => screen.rerender(el(Probe, { run: currentRun, setup: inSetup }));
  return { client, screen, sync, hook: () => latestHook!, run: () => currentRun, inSetup: () => inSetup };
};

async function launchPartyToFight(m: ReturnType<typeof mountSummitHook>, snap: CoopRoomSnapshot, partySize: 2 | 3 | 4 | 5 | 6 | 7 | 8) {
  await act(async () => { await m.hook().createRoom(); });
  act(() => m.client.emitSnapshot(snap));
  m.sync();
  expect(m.hook().allyPlayers).toHaveLength(partySize - 1);
  expect(m.hook().partySize).toBe(partySize);
  expect(m.hook().canStartClimb).toBe(true);

  act(() => { m.hook().startDuoClimb(); m.client.emitSnapshot({ ...snap, phase: 'map', floor: 1, seq: 2 }); });
  m.sync();
  expect(m.run()!.coopPartySize).toBe(partySize);

  const entryId = reachableNodeIds(m.run()!.map, null)[0];
  act(() => m.client.emitMessage({ type: 'NODE_SELECTED', nodeId: entryId, nextPhase: 'preview', seq: 3 }));
  m.sync();
  act(() => m.client.emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'preview', toPhase: 'fight', act: 1, floor: 1, seq: 4 }));
  m.sync();
  expect(m.client.startFight).toHaveBeenCalledWith(expect.objectContaining({
    bossMaxHp: spireEncounterToLevel(m.run()!, m.run()!.activeEncounter!, { coopPartySize: partySize }).foes[0].hp,
  }));
  expect(m.hook().combatSession?.state.allies).toHaveLength(partySize - 1);
}

describe('Starfall Summit 2P Co-Op', () => {
  describe('URL Deep-Linking & Share URL Builder', () => {
    it('parses ?mode=summit&coop=K7NP and normalizes lowercase codes to uppercase', () => {
      expect(normalizeCoopRoomCode('k7np')).toBe('K7NP');
      expect(normalizeCoopRoomCode('  k9m2  ')).toBe('K9M2');
      for (const bad of ['ABC', 'ABCDE', 'AB-7']) expect(normalizeCoopRoomCode(bad)).toBeUndefined();
      expect(parseShareUrlParams('?mode=summit&coop=k7np')).toEqual({ mode: 'summit', coop: 'K7NP' });
    });

    it('parses optional coopServer override and builds round-trip invite URLs', () => {
      const url = buildSummitCoopShareUrl({ code: 'k7np', baseUrl: 'http://127.0.0.1:8081/', coopServer: 'http://127.0.0.1:8787' });
      expect(url).toBe('http://127.0.0.1:8081/?mode=summit&coop=K7NP&coopServer=http%3A%2F%2F127.0.0.1%3A8787');
      expect(parseShareUrlParams(url)).toEqual({ mode: 'summit', coop: 'K7NP', coopServer: 'http://127.0.0.1:8787' });
      expect(buildSummitCoopShareUrl({ code: 'R4P9' })).toBe(`${DEFAULT_SHARE_BASE_URL}/?mode=summit&coop=R4P9`);
    });
  });

  describe('Linear 2×–8× Co-Op Foe HP Scaling & 1P Invariance', () => {
    it('leaves 1P solo encounters 100% identical and scales 2P–8P co-op encounters linearly by 2×–8×', () => {
      const run = createSpireRun('Orange Tabby', 0, 4242);
      const encounter = findSpireNode(run, 'boss').encounter!;
      const originalHp = encounter.foes.map(f => f.hp);
      const soloDefault = spireEncounterToLevel(run, encounter);
      const soloExplicit = spireEncounterToLevel(run, encounter, { coopPartySize: 1 });
      expect(soloDefault.foes).toBe(encounter.foes);
      expect(soloExplicit.foes).toBe(encounter.foes);
      expect(soloDefault.foes.map(f => f.hp)).toEqual(originalHp);

      expect(COOP_MAX_PLAYERS).toBe(8);
      expect(COOP_PLAYER_PALETTE).toHaveLength(8);
      expect(COOP_PARTY_HP_MULTIPLIER).toEqual({ 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8 });
      expect(COOP_DUO_HP_MULTIPLIER).toBe(2);
      expect([clampCoopPartySize(0), clampCoopPartySize(9), clampCoopPartySize(Number.NaN)]).toEqual([1, 8, 1]);

      for (const size of [2, 3, 4, 5, 6, 7, 8] as const) {
        const scaled = spireEncounterToLevel(run, encounter, { coopPartySize: size });
        expect(scaled.foes).not.toBe(encounter.foes);
        expect(scaled.foes.map(f => f.hp)).toEqual(originalHp.map(hp => Math.round(hp * size)));
        expect(scaled.rules.timer).toBe(soloDefault.rules.timer);
      }
      expect(encounter.foes.map(f => f.hp)).toEqual(originalHp);
      expect(spireEncounterToLevel({ ...run, coopPartySize: 8 }, encounter).foes.map(f => f.hp)).toEqual(originalHp.map(hp => hp * 8));
      expect(spireEncounterLoadout(run, encounter).timer).toBe(spireEncounterLoadout(run, encounter, { coopPartySize: 8 }).timer);
      for (const size of [1, 2, 3, 4, 5, 6, 7, 8] as const) expect(scaleFoeHpForParty(100, size)).toBe(100 * size);
    });
  });

  describe('Map Vote Consensus & Ready Barrier Helpers', () => {
    it('resolves none, waiting, mismatch, and agreed consensus states accurately', () => {
      const [players, reachable] = [['host', 'guest'], ['n-0-0', 'n-0-1', 'n-0-2']];
      expect(evaluateMapVoteConsensus({}, players, reachable)).toEqual({ status: 'none', agreedNodeId: null, votedCount: 0, totalPlayers: 2 });
      expect(evaluateMapVoteConsensus({ host: 'n-6-0' }, players, reachable).status).toBe('none');
      expect(evaluateMapVoteConsensus({ host: 'n-0-1' }, players, reachable)).toEqual({ status: 'waiting', agreedNodeId: null, votedCount: 1, totalPlayers: 2 });
      expect(evaluateMapVoteConsensus({ host: 'n-0-0', guest: 'n-0-2' }, players, reachable)).toEqual({ status: 'mismatch', agreedNodeId: null, votedCount: 2, totalPlayers: 2 });
      expect(evaluateMapVoteConsensus({ host: 'n-0-2', guest: 'n-0-2' }, players, reachable)).toEqual({ status: 'agreed', agreedNodeId: 'n-0-2', votedCount: 2, totalPlayers: 2 });
    });

    it('tracks per-player ready barriers cleanly', () => {
      const players = ['host', 'guest'];
      expect(evaluateReadyBarrier({}, players)).toEqual({ allReady: false, readyCount: 0, totalCount: 2 });
      expect(evaluateReadyBarrier({ host: true, guest: false }, players)).toEqual({ allReady: false, readyCount: 1, totalCount: 2 });
      expect(evaluateReadyBarrier({ host: true, guest: true }, players)).toEqual({ allReady: true, readyCount: 2, totalCount: 2 });
    });
  });

  describe('Shop Gifting & Campfire Duo Helpers', () => {
    it('gifts heal and offered weapons from SpireShop and applies received gifts safely', () => {
      const base = createSpireRun('Orange Tabby', 0, 7777);
      const shopRun = enterSpireNode(base, 'shop', { coins: 300 });
      expect(shopRun.phase).toBe('shop');

      const healRes = applyCoopShopGiftHeal(shopRun)!;
      expect(healRes.healAmount).toBe(COOP_SHOP_GIFT_HEAL_AMOUNT);
      expect(healRes.run.coins).toBe(shopRun.coins - shopRun.shop!.healCost);

      const weaponRes = applyCoopShopGiftWeapon(healRes.run, 0)!;
      expect(weaponRes.run.shop!.weapons[0].sold).toBe(true);
      expect(weaponRes.weaponId).toBe(shopRun.shop!.weapons[0].weaponId);

      const healed = applyCoopReceivedHeal({ ...base, hearts: 2, maxHearts: 5 }, 2);
      expect([healed.gained, healed.run.hearts]).toEqual([2, 4]);

      const added = applyCoopReceivedWeaponGift(base, 'spark-arc', 2);
      expect(added.applied).toBe('added');
      expect(added.run.weapons).toContain('spark-arc');
      const upgraded = applyCoopReceivedWeaponGift(added.run, 'spark-arc', 2);
      expect(upgraded.applied).toBe('upgraded');
      expect(upgraded.run.weaponLevels['spark-arc']).toBe(3);

      const fullBeltRun: SpireRun = { ...base, weapons: ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, MAX_SUMMIT_WEAPONS), weaponLevels: { a: 2, b: 2, c: 2, d: 2, e: 2, f: 2 } };
      const fallback = applyCoopReceivedWeaponGift(fullBeltRun, 'spark-arc', 2);
      expect(fallback).toMatchObject({ applied: 'coins', bonusCoins: COOP_WEAPON_GIFT_FALLBACK_COINS });
      expect(fallback.run.coins).toBe(fullBeltRun.coins + COOP_WEAPON_GIFT_FALLBACK_COINS);
    });

    it('resolves Campfire Heal Ally, Duo Forge, and incoming Duo Forge Sparks', () => {
      const base = createSpireRun('Sly Fox', 0, 8888);
      const campRun = enterSpireNode(base, 'campfire', { hearts: 3, maxHearts: 5 });
      expect(campRun.phase).toBe('campfire');

      const healedAlly = applyCoopCampfireHealAlly(campRun, 'Penguin')!;
      expect(healedAlly.run.campfire!.resolved).toBe(true);
      expect(healedAlly.run.hearts).toBe(4);
      expect(healedAlly.allyHealAmount).toBeGreaterThanOrEqual(2);

      const firstWep = campRun.weapons[0];
      const duoForged = applyCoopCampfireDuoForge(campRun, firstWep, 'Penguin')!;
      expect(duoForged.run.weaponLevels[firstWep]).toBe((campRun.weaponLevels[firstWep] ?? 1) + 1);
      expect(duoForged.run.campfire!.resolved).toBe(true);

      const sparked = applyCoopReceivedDuoForgeSpark(base);
      expect(sparked.upgradedWeaponId).toBe(base.weapons[0]);
      expect(sparked.run.weaponLevels[base.weapons[0]]).toBe((base.weaponLevels[base.weapons[0]] ?? 1) + 1);

      const maxedRun: SpireRun = { ...base, weaponLevels: Object.fromEntries(base.weapons.map(id => [id, 5])) };
      const maxedSpark = applyCoopReceivedDuoForgeSpark(maxedRun);
      expect(maxedSpark.upgradedWeaponId).toBeUndefined();
      expect(maxedSpark.bonusCoins).toBe(COOP_DUO_FORGE_FALLBACK_COINS);
      expect(maxedSpark.run.coins).toBe(maxedRun.coins + COOP_DUO_FORGE_FALLBACK_COINS);
    });
  });

  describe('useCoopSummit Session Controller & Snapshot Hydration', () => {
    it('drives lobby -> map vote -> live combat sync -> incoming shop gift -> reconnect hydration', async () => {
      const m = mountSummitHook({ seed: 5555 });
      await act(async () => { await m.hook().createRoom(); });
      expect(m.hook().roomCode).toBe('K7NP');

      const [host, guest] = makeParty(['Orange Tabby', 'Sly Fox']);
      const lobbySnap = makeCoopRoomSnapshot({ seed: 5555, players: [host, guest] });
      act(() => m.client.emitSnapshot(lobbySnap));
      m.sync();
      expect(m.hook().canStartClimb).toBe(true);

      act(() => { m.hook().startDuoClimb(); m.client.emitSnapshot({ ...lobbySnap, phase: 'map', seq: 2 }); });
      expect(m.client.startClimb).toHaveBeenCalled();
      expect(m.run()).toMatchObject({ coopPartySize: 2, phase: 'map' });
      expect(m.inSetup()).toBe(false);
      m.sync();

      const entryNodeId = reachableNodeIds(m.run()!.map, null)[0];
      act(() => m.hook().voteMapNode(entryNodeId));
      expect(m.client.voteNode).toHaveBeenCalledWith(entryNodeId, expect.objectContaining({ nodeKind: 'skirmish' }));
      act(() => m.client.emitMessage({ type: 'NODE_SELECTED', nodeId: entryNodeId, nextPhase: 'preview', seq: 3 }));
      expect(m.run()!.phase).toBe('preview');
      m.sync();

      act(() => { m.hook().markPhaseReady('fight'); m.client.emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'preview', toPhase: 'fight', act: 1, floor: 1, seq: 4 }); });
      expect(m.run()!.phase).toBe('fight');
      expect(m.client.startFight).toHaveBeenCalledWith(expect.objectContaining({
        nodeId: entryNodeId, bossMaxHp: scaleFoeHpForParty(m.run()!.activeEncounter!.foes[0].hp, 2),
      }));
      m.sync();

      act(() => {
        m.hook().combatSession!.callbacks.onDealDamage({ amount: 45, combo: 2, isRainbow: true });
        m.hook().combatSession!.callbacks.onParryLanded({ perfect: true });
        m.hook().combatSession!.callbacks.onSynergyDelta({ burn: 2 });
        m.hook().combatSession!.callbacks.onBoardCounterStatus(true);
      });
      expect(m.client.dealDamage).toHaveBeenCalledWith({ amount: 45, combo: 2, isRainbow: true });
      expect(m.client.reportParry).toHaveBeenCalledWith(expect.objectContaining({ kind: 'perfect' }));
      expect(m.client.sendSynergyDelta).toHaveBeenCalledWith({ burn: 2 });
      // #95: zombie BOARD_COUNTER_STATUS outbound churn is retired
      expect(m.client.reportBoardCounterStatus).not.toHaveBeenCalled();

      act(() => {
        m.client.emitMessage({ type: 'BOSS_DAMAGED', fromPlayerId: 'p2', amount: 60, bossHp: 115, bossMaxHp: 175, lethal: false, seq: 4 });
        m.client.emitMessage({ type: 'PARRY_SYNC', fromPlayerId: 'p2', kind: 'perfect', parryPhase: 'calm', parryMsLeft: 8000, parryDurationMs: 8000, fairnessStalled: false, parryStallsUsed: 0, boardHasCounter: { p1: true, p2: true }, totalParries: 1, seq: 5 });
      });
      m.sync();
      expect(m.hook().combatSession!.state.inboundEvents.map(e => e.kind)).toEqual(['ally_hit', 'cross_parry']);

      const rebuilt = reconstructCoopRunFromSnapshot({
        ...lobbySnap, phase: 'fight', floor: 1, currentNodeId: entryNodeId, seq: 6,
        fight: makeCoopFightSnapshot({ fightId: 'f1', nodeId: entryNodeId, foeName: m.run()!.activeEncounter!.name, bossHp: 90, bossMaxHp: 175, timerSec: 60 }),
      }, guest);
      expect(rebuilt).toMatchObject({ fighter: 'Sly Fox', phase: 'fight', currentNodeId: entryNodeId, coopPartySize: 2 });
    });
  });

  describe('Co-Op UI Components', () => {
    it('renders SpireCoopLobby entry/auto-join and ready/start host controls with E2E testIDs', () => {
      const [onJoinRoom, onCreateRoom] = [jest.fn(), jest.fn()];
      const screen = render(wrap(el(SpireCoopLobby, coopLobbyProps({ roomCode: null, connectionState: 'idle', isHost: false, initialCoopCode: 'k7np', onCreateRoom, onJoinRoom }))));
      expect(onJoinRoom).toHaveBeenCalledWith('K7NP');
      expectIds(screen, ['coop-create-btn', 'coop-join-input', 'coop-join-btn']);
      fireEvent.press(screen.getByTestId('coop-create-btn'));
      expect(onCreateRoom).toHaveBeenCalledTimes(1);
    });

    it('renders SpireCoopLobby connected room with code, invite URL, Ready and Start Duo Climb', () => {
      const [onStart, onReady] = [jest.fn(), jest.fn()];
      const [p1, p2] = makeParty(['Orange Tabby', 'Sly Fox']);
      const roomScreen = render(wrap(el(SpireCoopLobby, coopLobbyProps({
        localPlayer: p1, allyPlayer: p2, canStartClimb: true, coopServer: 'http://127.0.0.1:8787', onToggleReady: onReady, onStartClimb: onStart,
      }))));
      expect(roomScreen.getByTestId('coop-room-code').props.children).toBe('K7NP');
      expect(roomScreen.getByTestId('coop-ally-status')).toBeTruthy();
      expect(roomScreen.getByTestId('coop-invite-url').props.children).toContain('coop=K7NP');
      fireEvent.press(roomScreen.getByTestId('coop-ready-btn'));
      expect(onReady).toHaveBeenCalledTimes(1);
      fireEvent.press(roomScreen.getByTestId('coop-start-btn'));
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('renders SpireCoopBanner with room code, ally status, and reconnecting banner', () => {
      const screen = render(wrap(el(SpireCoopBanner, {
        roomCode: 'K7NP', connectionState: 'connected',
        ally: makeCoopPlayer({ playerId: 'p2', fighter: 'Sly Fox', ready: true, connected: false, hearts: 4 }),
        notice: 'Fox gifted you +2 ♥!',
      })));
      expectIds(screen, ['coop-banner-room-code', 'coop-reconnecting-banner', 'coop-banner-notice']);
    });

    it('auto-selects 2P Co-Op Duo in SpireSetup when initialCoopCode is passed', () => {
      const screen = render(wrap(el(SpireSetup, {
        activeRun: null, meta: createInitialSpireMeta(), initialCoopCode: 'K7NP',
        onStartNew: noop, onResume: noop, onAbandonActive: noop, onExit: noop,
      })));
      expectIds(screen, ['spire-mode-solo', 'spire-mode-coop', 'coop-lobby']);
    });

    it('renders dual-critter vote badges and mismatch prompt on SpireMap', () => {
      const run = createSpireRun('Orange Tabby', 0, 1234);
      const reachable = reachableNodeIds(run.map, run.currentNodeId);
      expect(reachable.length).toBeGreaterThanOrEqual(2);
      const screen = render(wrap(el(SpireMap, {
        run, onSelectNode: noop,
        coopVotes: { localPlayerId: 'p1', localFighter: 'Orange Tabby', localVoteNodeId: reachable[0], allyFighter: 'Emperor Penguin', allyName: 'Emperor Penguin', allyVoteNodeId: reachable[1], allyConnected: true, votesDiffer: true },
      })));
      expectIds(screen, [`spire-node-${reachable[0]}`, `spire-node-vote-local-${reachable[0]}`, `spire-node-vote-ally-${reachable[1]}`]);
      expect(screen.getByText('Waiting for ally to agree…')).toBeTruthy();
    });

    it('supports Gift to Ally mode & Gift Heal in SpireShop', () => {
      const run = enterSpireNode(createSpireRun('Orange Tabby', 0, 2222), 'shop', { coins: 400 });
      const [onGiftHeal, onGiftWeapon] = [jest.fn(), jest.fn()];
      const screen = render(wrap(el(SpireShop, spireShopProps(run, {
        coopShop: { allyName: 'Sly Fox', allyFighter: 'Sly Fox', allyHearts: 3, allyMaxHearts: 5, allyConnected: true, giftHealCost: 45, giftHealAmount: 2, giftedHeal: false, localReady: false, allyReady: false, onGiftHealToAlly: onGiftHeal, onGiftWeaponToAlly: onGiftWeapon },
      }))));
      fireEvent.press(screen.getByTestId('spire-shop-gift-heal'));
      expect(onGiftHeal).toHaveBeenCalledTimes(1);
      fireEvent.press(screen.getByTestId('spire-shop-gift-toggle'));
      fireEvent.press(screen.getByTestId('spire-shop-gift-weapon-0'));
      expect(onGiftWeapon).toHaveBeenCalledWith(0);
    });

    it('renders both critters and Heal Ally / Duo Forge actions in SpireCampfire', () => {
      const run = enterSpireNode(createSpireRun('Orange Tabby', 0, 3333), 'campfire');
      const [onHealAlly, onDuoForge] = [jest.fn(), jest.fn()];
      const screen = render(wrap(el(SpireCampfire, spireCampfireProps(run, {
        coopCampfire: { allyName: 'Sly Fox', allyFighter: 'Sly Fox', allyHearts: 2, allyMaxHearts: 5, allyConnected: true, allyHealAmount: 2, localReady: false, allyReady: false, onHealAlly, onDuoForge },
      }))));
      expect(screen.getByTestId('spire-campfire-ally-avatar')).toBeTruthy();
      fireEvent.press(screen.getByTestId('spire-campfire-heal-ally'));
      expect(onHealAlly).toHaveBeenCalledTimes(1);
      fireEvent.press(screen.getByTestId('spire-campfire-duo-forge-open'));
      fireEvent.press(screen.getByTestId(`spire-campfire-duo-forge-${run.weapons[0]}`));
      expect(onDuoForge).toHaveBeenCalledWith(run.weapons[0]);
    });

    const coopRewardRun = () => createSpireRun('Orange Tabby', 0, 4444);
    const coopRewardBundle = () => makeSpireReward({ foeName: 'Meadow Slime', coinsEarned: 40, dpm: 120, biggestHit: 42, parries: 1, weaponClaimed: true });

    it('turns SpireRewardScreen Continue into a Ready barrier in Co-Op', () => {
      const onContinue = jest.fn();
      const screen = render(wrap(el(SpireRewardScreen, spireRewardProps(coopRewardRun(), coopRewardBundle(), {
        onContinue, coopReady: { allyName: 'Fox', localReady: false, allyReady: false, allyConnected: true },
      }))));
      expect(screen.getByText('Ready')).toBeTruthy();
      fireEvent.press(screen.getByTestId('spire-reward-continue'));
      expect(onContinue).toHaveBeenCalledTimes(1);
    });

    it('shows Waiting state on SpireRewardScreen Ready barrier until ally is ready', () => {
      const screen = render(wrap(el(SpireRewardScreen, spireRewardProps(coopRewardRun(), coopRewardBundle(), {
        coopReady: { allyName: 'Fox', localReady: true, allyReady: false, allyConnected: true },
      }))));
      expect(screen.getByTestId('spire-reward-coop-status')).toBeTruthy();
      expect(screen.getAllByText('Waiting for Fox…').length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('3P & 4P Party Support (Lobby, Banner, HUD, Damage Comparison, Targeted Gifts & Hook)', () => {
    it('renders 4-slot SpireCoopLobby with scaling pill and Start 4P Climb', () => {
      const [p1, p2, p3, p4] = makeParty(['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda'], (_, i) => ({ name: ['Tabby', 'Fox', 'Penguin', 'Panda'][i] }));
      const screen = render(wrap(el(SpireCoopLobby, coopLobbyProps({ roomCode: 'QUAD', localPlayer: p1, allyPlayer: p2, allyPlayers: [p2, p3, p4], canStartClimb: true }))));
      expectIds(screen, ['coop-party-slot-2', 'coop-party-slot-3', 'coop-party-slot-4', 'coop-scaling-pill']);
      expect(screen.getByText('4P Party · 4× Foe HP')).toBeTruthy();
      expect(screen.getByText('Start 4P Climb')).toBeTruthy();
    });

    it('renders 3-ally SpireCoopBanner, multi-ally CoopAllyHud with targeted gift, and 4-player CoopDamageComparisonCard', () => {
      const [, p2, p3, p4] = makeParty(['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda'], (_, i) => ({
        name: ['Tabby', 'Fox', 'Penguin', 'Panda'][i], hearts: [5, 4, 2, 5][i], maxHearts: i === 3 ? 6 : 5, caged: i === 3,
      }));
      const banner = render(wrap(el(SpireCoopBanner, { roomCode: 'QUAD', connectionState: 'connected', ally: p2, allies: [p2, p3, p4], phaseReadyByPlayer: { p2: true, p3: false, p4: false } })));
      expect(banner.getByText('QUAD · 4P')).toBeTruthy();
      expectIds(banner, ['coop-banner-ally-status', 'coop-banner-ally-status-1', 'coop-banner-ally-status-2']);

      const onSendGift = jest.fn();
      const hud = render(wrap(el(CoopAllyHud, {
        allyFighter: 'Sly Fox', allyName: 'Fox', allyHearts: 4, allyMaxHearts: 5, allyCaged: false, allyConnected: true, allyCombo: 1,
        heroSize: 56, giftCharge: 3, giftChargeMax: 3, onSendGift,
        allies: [
          { playerId: 'p2', fighter: 'Sly Fox', name: 'Fox', hearts: 4, maxHearts: 5, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 2 },
          { playerId: 'p3', fighter: 'Emperor Penguin', name: 'Penguin', hearts: 2, maxHearts: 5, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 0 },
          { playerId: 'p4', fighter: 'Panda', name: 'Panda', hearts: 0, maxHearts: 6, caged: true, rescueProgress: 1, rescueNeeded: 3, connected: true, combo: 0 },
        ],
      })));
      expectIds(hud, ['coop-ally-card-p2', 'coop-ally-card-p3', 'coop-ally-card-p4']);
      fireEvent.press(hud.getByTestId('coop-ally-card-p3'));
      fireEvent.press(hud.getByTestId('coop-send-gift-btn'));
      expect(onSendGift).toHaveBeenCalledWith('wild_card', 'p3');

      const cmp = render(wrap(el(CoopDamageComparisonCard, {
        comparison: {
          mode: 'fight', durationMs: 20_000,
          players: [
            { playerId: 'p1', name: 'Tabby', fighter: 'Orange Tabby', isLocal: true, totalDamage: 320, sets: 6, color: '#F5B800' },
            { playerId: 'p2', name: 'Fox', fighter: 'Sly Fox', isLocal: false, totalDamage: 410, sets: 7, color: '#16AA98' },
            { playerId: 'p3', name: 'Penguin', fighter: 'Emperor Penguin', isLocal: false, totalDamage: 290, sets: 5, color: '#EC4899' },
            { playerId: 'p4', name: 'Panda', fighter: 'Panda', isLocal: false, totalDamage: 260, sets: 4, color: '#8B5CF6' },
          ],
          points: [{ tMs: 0, label: '0:00', byPlayer: { p1: 0, p2: 0, p3: 0, p4: 0 } }, { tMs: 20_000, label: '0:20', byPlayer: { p1: 320, p2: 410, p3: 290, p4: 260 } }],
        },
      })));
      expect(cmp.getByText('PARTY DAMAGE OUTPUT OVER TIME')).toBeTruthy();
      expect(cmp.getByText('Fox Leads')).toBeTruthy();
      expectIds(cmp, ['coop-damage-player-local', 'coop-damage-player-ally', 'coop-damage-player-ally-1', 'coop-damage-player-ally-2']);
    });

    it('lets players choose which ally receives Shop and Campfire gifts in 3P/4P and runs 3P useCoopSummit lifecycle', async () => {
      const base = createSpireRun('Orange Tabby', 0, 9191);
      const party3 = makeParty(['Orange Tabby', 'Sly Fox', 'Emperor Penguin'], (_, i) => ({ name: ['Tabby', 'Fox', 'Penguin'][i], hearts: [5, 4, 2][i] }));
      const allies = party3.slice(1);
      const sharedCoop = { allyName: 'Fox', allyFighter: 'Sly Fox' as const, allyHearts: 4, allyMaxHearts: 5, allyConnected: true, allies, readyCount: 1, totalPlayers: 3, allAlliesReady: false, localReady: false, allyReady: false };

      const [onGiftHeal, onCampHeal] = [jest.fn(), jest.fn()];
      const shopView = render(wrap(el(SpireShop, spireShopProps(enterSpireNode(base, 'shop', { coins: 500 }), {
        coopShop: { ...sharedCoop, giftHealCost: 30, giftHealAmount: 2, giftedHeal: false, onGiftHealToAlly: onGiftHeal, onGiftWeaponToAlly: jest.fn() },
      }))));
      expect(shopView.getByTestId('spire-shop-gift-targets')).toBeTruthy();
      fireEvent.press(shopView.getByTestId('spire-shop-gift-target-p3'));
      fireEvent.press(shopView.getByTestId('spire-shop-gift-heal'));
      expect(onGiftHeal).toHaveBeenCalledWith('p3');

      const campView = render(wrap(el(SpireCampfire, spireCampfireProps(enterSpireNode(base, 'campfire'), {
        coopCampfire: { ...sharedCoop, allyHealAmount: 2, onHealAlly: onCampHeal, onDuoForge: jest.fn() },
      }))));
      fireEvent.press(campView.getByTestId('spire-campfire-target-p3'));
      fireEvent.press(campView.getByTestId('spire-campfire-heal-ally'));
      expect(onCampHeal).toHaveBeenCalledWith('p3');

      await launchPartyToFight(mountSummitHook({ seed: 5150 }), makeCoopRoomSnapshot({ code: 'TR7P', seed: 5150, players: party3 }), 3);
    });

    it('attributes 4P cage rescues to the rescuer, emits allyPlayerId, calls leaveLobby(), and routes per-ally reactions in CoopAllyHud', async () => {
      const m = mountSummitHook({ seed: 7777 });
      await act(async () => { await m.hook().createRoom(); });
      act(() => m.client.emitSnapshot(makeCoopRoomSnapshot({
        code: 'QUAD', phase: 'fight', seed: 7777, floor: 1, currentNodeId: 'a1-r0-c0',
        players: makeParty(['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda'], (_, i) => ({
          name: ['Tabby', 'Fox', 'Penguin', 'Panda'][i], caged: i === 0, hearts: i === 0 ? 0 : 5,
        })),
        fight: makeCoopFightSnapshot({ fightId: 'f4', parryMsLeft: 8000, parryDurationMs: 8000 }),
      })));
      m.sync();

      act(() => m.client.emitMessage({ type: 'PLAYER_REVIVED', playerId: 'p1', rescuerPlayerId: 'p4', hearts: 1, reason: 'fight_won', seq: 2 }));
      m.sync();
      expect(m.hook().combatSession?.state.inboundEvents.find(e => e.kind === 'ally_rescued')).toMatchObject({
        kind: 'ally_rescued', isLocal: true, rescuerName: 'Panda', allyPlayerId: 'p4', hearts: 1, reason: 'fight_won',
      });

      const hud4p = render(el(CoopAllyHud, {
        allyFighter: 'Sly Fox', allyName: 'your allies', allyHearts: 5, allyMaxHearts: 5, allyCaged: false, allyConnected: true, allyCombo: 0,
        allies: m.hook().combatSession!.state.allies, allyReaction: { type: 'ecstatic', id: 1 }, allyReactionPlayerId: 'p4',
        heroSize: 56, compact: true, giftCharge: 3, giftChargeMax: 3, onSendGift: jest.fn(),
      }));
      expectIds(hud4p, ['coop-ally-avatar', 'coop-ally-avatar-1', 'coop-ally-avatar-2', 'coop-ally-card-p4']);

      act(() => m.hook().leaveRoom());
      // #64: mid-climb leaveRoom disconnects WITHOUT calling leaveLobby() so rejoin works
      expect(m.client.leaveLobby).not.toHaveBeenCalled();
      expect(m.client.disconnect).toHaveBeenCalled();
    });

    it('disambiguates duplicate fighter names, accumulates concurrent BOSS_DAMAGED hits, and surfaces Continue-offline CTA on SpireCoopBanner', async () => {
      const names = disambiguateCoopPlayerNames(makeParty(['Axolotl', 'Sly Fox', 'Axolotl']));
      expect([names.get('p1'), names.get('p2'), names.get('p3')]).toEqual(['Axolotl (P1)', 'Sly Fox', 'Axolotl (P3)']);

      const m = mountSummitHook({ fighter: 'Axolotl', seed: 8888 });
      await act(async () => { await m.hook().createRoom(); });
      act(() => m.client.emitSnapshot(makeCoopRoomSnapshot({
        code: 'CNCT', phase: 'fight', seed: 8888, floor: 1, currentNodeId: 'a1-r0-c0',
        players: makeParty(['Axolotl', 'Sly Fox', 'Axolotl', 'Panda']),
        fight: makeCoopFightSnapshot({ fightId: 'f-conc', bossHp: 376, bossMaxHp: 376, parryMsLeft: 8000, parryDurationMs: 8000 }),
      })));
      m.sync();

      act(() => {
        m.client.emitMessage({ type: 'BOSS_DAMAGED', fromPlayerId: 'p2', amount: 40, bossHp: 336, bossMaxHp: 376, combo: 1, lethal: false, seq: 2 });
        m.client.emitMessage({ type: 'BOSS_DAMAGED', fromPlayerId: 'p3', amount: 55, bossHp: 281, bossMaxHp: 376, combo: 2, lethal: false, seq: 3 });
      });
      m.sync();
      expect(m.hook().snapshot?.fight).toMatchObject({ damageByPlayer: { p2: 40, p3: 55 }, setsByPlayer: { p2: 1, p3: 1 }, bossHp: 281 });

      const onContinueOffline = jest.fn();
      const banner = render(el(SpireCoopBanner, {
        roomCode: 'CNCT', connectionState: 'connected', ally: m.hook().allyPlayer,
        allies: m.hook().allyPlayers.map((a, i) => ({ ...a, connected: i === 0 })),
        canContinueWithoutOffline: true, onContinueWithoutOffline: onContinueOffline,
      }));
      expect(banner.getByText('2 allies disconnected — waiting…')).toBeTruthy();
      fireEvent.press(banner.getByTestId('coop-continue-offline-btn'));
      expect(onContinueOffline).toHaveBeenCalledTimes(1);
    });

    it('renders full 8P Lobby, 7-ally Banner, 7-ally HUD with targeted gift, +4 Map vote overflow, 8P Damage Comparison & 8P useCoopSummit lifecycle', async () => {
      const party = makeParty(
        ['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda', 'Corgi', 'Axolotl', 'Cairn Turtle', 'Ember Tiger'],
        (_, i) => ({ name: `Hero${i + 1}`, hearts: 5 - (i % 3), maxHearts: 6 }),
      );
      const allies = party.slice(1);

      const lobby = render(wrap(el(SpireCoopLobby, coopLobbyProps({ roomCode: 'RADE', localPlayer: party[0], allyPlayer: party[1], allyPlayers: allies, canStartClimb: true }))));
      expectIds(lobby, [2, 3, 4, 5, 6, 7, 8].map(s => `coop-party-slot-${s}`));
      expect(lobby.getByText('8P Party · 8× Foe HP')).toBeTruthy();
      expect(lobby.getByText('Start 8P Climb')).toBeTruthy();

      const banner = render(wrap(el(SpireCoopBanner, { roomCode: 'RADE', connectionState: 'connected', ally: allies[0], allies, phaseReadyByPlayer: { p2: true, p8: true } })));
      expect(banner.getByText('RADE · 8P')).toBeTruthy();
      expectIds(banner, ['coop-banner-ally-status', ...[1, 2, 3, 4, 5, 6].map(i => `coop-banner-ally-status-${i}`)]);

      const onSendGift = jest.fn();
      const hud = render(wrap(el(CoopAllyHud, {
        allyFighter: allies[0].fighter, allyName: 'your allies', allyHearts: 4, allyMaxHearts: 6, allyCaged: false, allyConnected: true, allyCombo: 0,
        heroSize: 56, compact: true, giftCharge: 3, giftChargeMax: 3, onSendGift,
        allies: allies.map(a => ({ playerId: a.playerId, fighter: a.fighter, name: a.name, hearts: a.hearts, maxHearts: a.maxHearts, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 1 })),
      })));
      expectIds(hud, [...allies.map(a => `coop-ally-card-${a.playerId}`), 'coop-ally-avatar', 'coop-ally-avatar-6']);
      fireEvent.press(hud.getByTestId('coop-ally-card-p8'));
      fireEvent.press(hud.getByTestId('coop-send-gift-btn'));
      expect(onSendGift).toHaveBeenCalledWith('wild_card', 'p8');

      const mapRun = createSpireRun('Orange Tabby', 0, 8181);
      const targetNode = reachableNodeIds(mapRun.map, null)[0];
      const mapView = render(wrap(el(SpireMap, {
        run: mapRun, onSelectNode: noop,
        coopVotes: {
          localPlayerId: 'p1', localFighter: 'Orange Tabby', localVoteNodeId: targetNode, allyFighter: allies[0].fighter, allyName: allies[0].name,
          allyVoteNodeId: targetNode, allyVotes: allies.map(a => ({ playerId: a.playerId, fighter: a.fighter, name: a.name, voteNodeId: targetNode, connected: true })),
          allyConnected: true, votesDiffer: false,
        },
      })));
      expectIds(mapView, [`spire-node-vote-ally-${targetNode}`, `spire-node-vote-ally-more-${targetNode}`]);
      expect(mapView.getByText('+4')).toBeTruthy();

      const cmp = render(wrap(el(CoopDamageComparisonCard, {
        comparison: {
          mode: 'fight', durationMs: 25_000,
          players: party.map((p, idx) => ({ playerId: p.playerId, name: p.name, fighter: p.fighter, isLocal: idx === 0, totalDamage: 200 + idx * 45, sets: 4 + idx, color: COOP_PLAYER_PALETTE[idx] })),
          points: [
            { tMs: 0, label: '0:00', byPlayer: Object.fromEntries(party.map(p => [p.playerId, 0])) },
            { tMs: 25_000, label: '0:25', byPlayer: Object.fromEntries(party.map((p, idx) => [p.playerId, 200 + idx * 45])) },
          ],
        },
      })));
      expect(cmp.getByText('Hero8 Leads')).toBeTruthy();
      expectIds(cmp, ['coop-damage-player-local', 'coop-damage-player-ally', ...[1, 2, 3, 4, 5, 6].map(i => `coop-damage-player-ally-${i}`)]);

      await launchPartyToFight(mountSummitHook({ seed: 8181 }), makeCoopRoomSnapshot({ code: 'RADE', seed: 8181, players: party }), 8);
    });

    it('[#64, #65, #68, #95] supports lobby vs mid-climb leaveRoom, mid-climb Host kick in SpireCoopBanner, Co-Op Final Boss ready CTA, Endless Co-Op, and custom social profile usernames', async () => {
      // #95: useCoopSummit adopts custom SocialProfileStorage displayName on room create
      SocialProfileStorage.save({
        playerId: 'sp_1', token: 'tok_1', friendCode: 'K7NP-22', displayName: 'CaptainNathan',
        hasCustomName: true, fighter: 'Orange Tabby', createdAt: 1000, updatedAt: 1000,
      });
      try {
        const lobbyM = mountSummitHook({ fighter: 'Orange Tabby', seed: 1010 });
        await act(async () => { await lobbyM.hook().createRoom(); });
        expect(lobbyM.client.createAndJoin).toHaveBeenCalledWith(expect.objectContaining({ name: 'CaptainNathan' }));

        // #64: leaving while still in lobby DOES call leaveLobby() + disconnect()
        act(() => lobbyM.client.emitSnapshot(makeCoopRoomSnapshot({ code: 'K7NP', phase: 'lobby' })));
        lobbyM.sync();
        act(() => lobbyM.hook().leaveRoom());
        expect(lobbyM.client.leaveLobby).toHaveBeenCalledTimes(1);
        expect(lobbyM.client.disconnect).toHaveBeenCalled();

        // #68: enterEndless() advances Co-Op victory -> map (Act 2 Endless)
        const endlessM = mountSummitHook({ fighter: 'Orange Tabby', seed: 2020 });
        await act(async () => { await endlessM.hook().createRoom(); });
        const party2 = makeParty(['Orange Tabby', 'Sly Fox']);
        const winSnap = makeCoopRoomSnapshot({ code: 'K7NP', phase: 'victory', act: 1, floor: 9, players: party2 });
        act(() => endlessM.client.emitSnapshot(winSnap));
        endlessM.sync();
        act(() => endlessM.hook().enterEndless());
        expect(endlessM.client.setPhase).toHaveBeenCalledWith('map', expect.objectContaining({ act: 2, currentNodeId: null }));
        act(() => endlessM.client.emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'victory', toPhase: 'map', act: 2, floor: 1, seq: 10 }));
        endlessM.sync();
        expect(endlessM.run()?.endless).toBe(true);
        expect(endlessM.run()?.act).toBe(2);
      } finally {
        SocialProfileStorage.clear();
      }

      // #65: mid-climb Host kick in SpireCoopBanner with 2-step confirmation
      const onKick = jest.fn();
      const allyP2 = makeCoopPlayer({ playerId: 'p2', name: 'TrollFox', fighter: 'Sly Fox', ready: true, connected: true });
      const banner = render(wrap(el(SpireCoopBanner, {
        roomCode: 'K7NP', connectionState: 'connected', isHost: true, ally: allyP2, allies: [allyP2], onKickPlayer: onKick,
      })));
      fireEvent.press(banner.getByTestId('coop-banner-kick-p2'));
      expect(onKick).not.toHaveBeenCalled();
      expect(banner.getByTestId('coop-banner-kick-confirm-bar')).toBeTruthy();
      fireEvent.press(banner.getByTestId('coop-banner-kick-confirm'));
      expect(onKick).toHaveBeenCalledWith('p2');

      // #68: Co-Op Final Boss Victory RewardScreen preserves Ready barrier instead of stranding players
      const bossReward = makeSpireReward({
        nodeKind: 'boss', foeName: 'Starfall Sovereign', coinsEarned: 150, dpm: 900, biggestHit: 180,
        parries: 3, perfectParries: 1, weaponClaimed: true, isActBoss: true,
      });
      const bossRun = { ...createSpireRun('Orange Tabby', 0, 4444), coopPartySize: 2 as const, coopRoomCode: 'K7NP' };
      const bossRewardView = render(wrap(el(SpireRewardScreen, spireRewardProps(bossRun, bossReward, {
        coopReady: { allyName: 'Fox', localReady: true, allyReady: false, allyConnected: true },
      }))));
      expect(bossRewardView.getByTestId('spire-reward-coop-status')).toBeTruthy();
      expect(bossRewardView.getAllByText('Waiting for Fox…').length).toBeGreaterThanOrEqual(1);
    });
  });
});
