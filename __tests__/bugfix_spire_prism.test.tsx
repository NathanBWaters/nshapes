/**
 * Regression test suite for confirmed Starfall Summit bug fixes (BUG-SP-01..BUG-SP-14, BUG-SP-24).
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { evolutionsForWeapon, getWeaponEvolution } from '@/adventure/data/evolutions';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { createRng } from '@/adventure/engine/rng';
import {
  buildShopState,
  campfireForge,
  chooseEventOption,
  claimRewardEvolution,
  claimRewardWeapon,
  createSpireRun,
  reconcileShopOffersWithRun,
  resolveEventPendingForge,
  selectSpireNode,
  shopBuyUpgrade,
  shopForgeWeapon,
  shopToggleLock,
  standaloneWeaponShopPrice,
} from '@/spire/engine/runState';
import { spireEncounterLoadout } from '@/spire/engine/bridge';
import { applyCoopCampfireDuoForge } from '@/spire/engine/coopHelpers';
import { generateActMap } from '@/spire/engine/mapGen';
import { loadSpireMeta, recordSpireRunEnd, resetSpireStorage } from '@/spire/save';
import { reconstructCoopRunFromSnapshot, useCoopSummit } from '@/spire/hooks/useCoopSummit';
import type { CoopRoomSnapshot } from '@/coop/protocol';
import SpireShop from '@/spire/components/SpireShop';
import SpireCampfire from '@/spire/components/SpireCampfire';
import SpireEvent from '@/spire/components/SpireEvent';
import SpireTreasure from '@/spire/components/SpireTreasure';
import SpireBeltBar from '@/spire/components/SpireBeltBar';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import { SpireCrossfadeSwap } from '@/spire/components/SpireMotion';
import { Text } from 'react-native';
import Notification from '@/components/Notification';
import { SettingsSheet } from '@/components/SettingsSheet';
import { SpotlightProvider, SpotlightStorage } from '@/spotlight';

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
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

jest.mock('@/components/enemies', () => {
  const { Text: RNText } = require('react-native');
  return { EnemyAvatar: ({ enemy }: { enemy: { name: string } }) => <RNText>{enemy.name}</RNText> };
});

jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string | { name: string } }) => (
      <RNText>{typeof character === 'string' ? character : character.name}</RNText>
    ),
  };
});

jest.mock('@/components/weapons', () => {
  const { Text: RNText } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <RNText>{weapon.name}</RNText> };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);

const collectText = (node: unknown, out: string[] = []): string => {
  if (node == null) return out.join(' ');
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out.join(' ');
  }
  if (Array.isArray(node)) {
    for (const c of node) collectText(c, out);
    return out.join(' ');
  }
  if (typeof node === 'object') {
    const anyNode = node as { children?: unknown; props?: { children?: unknown } };
    if (anyNode.children) collectText(anyNode.children, out);
    else if (anyNode.props?.children) collectText(anyNode.props.children, out);
  }
  return out.join(' ');
};

describe('Starfall Summit Bug Fixes (BUG-SP-01..BUG-SP-14)', () => {
  it('[BUG-SP-01] preserves legitimate standalone Lv 2-4 unheld shop weapons across reconcile & locked carryovers while resetting stale upgrade offers', () => {
    let run = createSpireRun('Orange Tabby', 0, 1122);
    const shopNode = run.map.nodes.find(n => n.kind === 'shop')!;
    run = selectSpireNode(
      {
        ...run,
        act: 2,
        coins: 500,
        weapons: ['flint-spark'],
        weaponLevels: { 'flint-spark': 2 },
        map: {
          ...run.map,
          nodes: run.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)),
        },
      },
      shopNode.id
    );

    const legitLv3Price = standaloneWeaponShopPrice('war-drum', 3, 1.12, false);
    const withBothOffers = {
      ...run,
      shop: {
        ...run.shop!,
        weapons: [
          // Legitimate unheld Act 2 standalone Lv 3 weapon priced at full standalone rate
          {
            weaponId: 'war-drum',
            level: 3,
            price: legitLv3Price,
            onSale: false,
            sold: false,
            locked: true,
            isUpgradeOffer: false,
          },
          // Stale discounted upgrade offer for a weapon no longer held
          {
            weaponId: 'blast-powder',
            level: 4,
            price: 52,
            onSale: false,
            sold: false,
            locked: true,
            isUpgradeOffer: true,
          },
        ],
      },
    };

    const reconciled = reconcileShopOffersWithRun(withBothOffers);
    // Standalone Lv 3 stays Lv 3 + locked!
    expect(reconciled.shop!.weapons[0].level).toBe(3);
    expect(reconciled.shop!.weapons[0].price).toBe(legitLv3Price);
    expect(reconciled.shop!.weapons[0].locked).toBe(true);
    // Stale upgrade offer is reset to Lv 1 + unlocked
    expect(reconciled.shop!.weapons[1].level).toBe(1);
    expect(reconciled.shop!.weapons[1].locked).toBe(false);

    // Buying an upgrade in the same shop also preserves the standalone Lv 3 weapon
    const afterUpg = shopBuyUpgrade(withBothOffers, 0);
    expect(afterUpg.shop!.weapons[0].level).toBe(3);
    expect(afterUpg.shop!.weapons[0].locked).toBe(true);

    // Carrying locked standalone Lv 3 offer into a fresh shop via buildShopState preserves Lv 3
    const nextShop = buildShopState(run, createRng(99), 0, {
      weapons: [withBothOffers.shop!.weapons[0]],
      upgrades: [],
    });
    const carried = nextShop.weapons.find(w => w.weaponId === 'war-drum');
    expect(carried?.level).toBe(3);
    expect(carried?.locked).toBe(true);
  });

  it('[BUG-SP-02] prevents cursed_anvil:superforge soft-lock on maxed Lv 5 belt & rejects invalid/empty weapon forge', () => {
    const base = createSpireRun('Orange Tabby', 0, 2233);
    const evNode = base.map.nodes.find(n => n.kind === 'event')!;
    const heldId = base.weapons[0];

    const maxedEventRun = selectSpireNode(
      {
        ...base,
        hearts: 4,
        weaponLevels: { [heldId]: MAX_WEAPON_LEVEL },
        map: {
          ...base.map,
          nodes: base.map.nodes.map(n =>
            n.id === evNode.id ? { ...n, row: 0, eventId: 'cursed_anvil' } : n
          ),
        },
      },
      evNode.id
    );

    // Empty weapon belt is rejected by needsWeapon guard
    const emptyBeltRun = { ...maxedEventRun, weapons: [], weaponLevels: {} };
    expect(chooseEventOption(emptyBeltRun, 'superforge')).toBe(emptyBeltRun);

    // Choosing superforge on a maxed Lv 5 belt lets the player Starforge cleanly in both engine & UI
    const chosen = chooseEventOption(maxedEventRun, 'superforge');
    expect(chosen.event?.pendingForge).toBe(true);

    // Invalid weaponId does NOT clear pendingForge or print 'Level undefined'
    const invalidRes = resolveEventPendingForge(chosen, 'nonexistent-weapon');
    expect(invalidRes).toBe(chosen);

    // UI renders the Lv 5 weapon forge button instead of soft-locking with 0 buttons
    const onPickForge = jest.fn();
    const view = render(
      wrap(
        <SpireEvent
          run={chosen}
          eventState={chosen.event!}
          onChoose={() => {}}
          onPickWeapon={() => {}}
          onPickForge={onPickForge}
          onLeave={() => {}}
        />
      )
    );
    fireEvent.press(view.getByTestId(`spire-event-forge-${heldId}`));
    expect(onPickForge).toHaveBeenCalledWith(heldId);

    // Resolving pending forge on Lv 5 Starforges +2 Mastery ★ stacks
    const resolved = resolveEventPendingForge(chosen, heldId);
    expect(resolved.event?.pendingForge).toBeUndefined();
    expect(resolved.weaponStarforge?.[heldId]).toBe(2);
    expect(resolved.event?.outcomeText).toContain('Starforged');
  });

  it('[BUG-SP-03] refreshes orphaned Elite evolution options when swapping out a weapon in claimRewardWeapon', () => {
    const base = createSpireRun('Orange Tabby', 0, 3344);
    const sixWeapons = ['blast-powder', 'flint-spark', 'war-drum', 'snowball', 'long-fuse', 'twin-seed'];
    const droppedEvos = evolutionsForWeapon('blast-powder').map(e => e.id);
    const run = {
      ...base,
      phase: 'reward' as const,
      weapons: sixWeapons,
      weaponLevels: Object.fromEntries(sixWeapons.map(id => [id, 2])),
      unlockedEvolutions: [],
      reward: {
        nodeKind: 'elite' as const,
        foeName: 'Bully Boar',
        coinsEarned: 80,
        parryBonusCoins: 0,
        dpm: 500,
        biggestHit: 50,
        parries: 1,
        perfectParries: 0,
        weaponOptions: [{ weaponId: 'prismatic-ray', level: 2 }],
        weaponClaimed: false,
        weaponRerolled: false,
        evolutionOptions: droppedEvos.slice(0, 3),
        evolutionClaimed: false,
        isActBoss: false,
      },
    };

    // Swap out 'blast-powder' for 'prismatic-ray'
    const afterSwap = claimRewardWeapon(run, 0, 'blast-powder');
    expect(afterSwap.weapons).not.toContain('blast-powder');
    expect(afterSwap.weapons).toContain('prismatic-ray');
    const newEvoOptions = afterSwap.reward!.evolutionOptions!;
    expect(newEvoOptions.length).toBe(3);
    for (const evoId of newEvoOptions) {
      const def = getWeaponEvolution(evoId)!;
      expect(afterSwap.weapons).toContain(def.weaponId);
    }

    // Claiming the refreshed evolution succeeds instead of silently no-oping
    const afterEvo = claimRewardEvolution(afterSwap, newEvoOptions[0]);
    expect(afterEvo.reward?.evolutionClaimed).toBe(true);
    expect(afterEvo.unlockedEvolutions).toContain(newEvoOptions[0]);
  });

  it('[BUG-SP-04] makes Starforge past Lv 5 reachable in both SpireShop and SpireCampfire UI', () => {
    const base = createSpireRun('Orange Tabby', 0, 4455);
    const heldId = base.weapons[0];
    const maxedShopRun = {
      ...base,
      coins: 300,
      phase: 'shop' as const,
      weaponLevels: { [heldId]: MAX_WEAPON_LEVEL },
      shop: {
        weapons: [],
        upgrades: [],
        healCost: 45,
        healAmount: 2,
        healed: false,
        forgeCost: 55,
        forged: false,
        rerollCost: 25,
        rerolls: 0,
      },
    };

    const onShopForge = jest.fn();
    const shopView = render(
      wrap(
        <SpireShop
          run={maxedShopRun}
          shop={maxedShopRun.shop!}
          onBuyWeapon={() => {}}
          onBuyUpgrade={() => {}}
          onBuyHeal={() => {}}
          onForgeWeapon={onShopForge}
          onReroll={() => {}}
          onLeave={() => {}}
        />
      )
    );
    const toggleBtn = shopView.getByTestId('spire-shop-forge-toggle');
    expect(toggleBtn.props.accessibilityState?.disabled).not.toBe(true);
    fireEvent.press(toggleBtn);
    fireEvent.press(shopView.getByTestId(`spire-shop-forge-${heldId}`));
    expect(onShopForge).toHaveBeenCalledWith(heldId);
    expect(shopForgeWeapon(maxedShopRun, heldId).weaponStarforge?.[heldId]).toBe(1);

    const maxedCampRun = {
      ...base,
      phase: 'campfire' as const,
      weaponLevels: { [heldId]: MAX_WEAPON_LEVEL },
      campfire: { healAmount: 2, resolved: false },
    };
    const onCampForge = jest.fn();
    const campView = render(
      wrap(
        <SpireCampfire
          run={maxedCampRun}
          campfire={maxedCampRun.campfire}
          onRest={() => {}}
          onForge={onCampForge}
          onLeave={() => {}}
        />
      )
    );
    const campForgeOpen = campView.getByTestId('spire-campfire-forge-open');
    expect(campForgeOpen.props.accessibilityState?.disabled).not.toBe(true);
    fireEvent.press(campForgeOpen);
    fireEvent.press(campView.getByTestId(`spire-campfire-forge-${heldId}`));
    expect(onCampForge).toHaveBeenCalledWith(heldId);
    expect(campfireForge(maxedCampRun, heldId).weaponStarforge?.[heldId]).toBe(1);

    // Co-Op Duo Forge also supports Starforging Lv 5 weapons instead of returning null
    const duoStarforged = applyCoopCampfireDuoForge(maxedCampRun, heldId, 'Partner');
    expect(duoStarforged).not.toBeNull();
    expect(duoStarforged!.run.campfire?.resolved).toBe(true);
    expect(duoStarforged!.run.weaponStarforge?.[heldId]).toBe(1);
    expect(duoStarforged!.starforgeStacks).toBe(1);
    expect(duoStarforged!.run.campfire?.outcomeText).toContain('Duo Starforged');

    const onDuoForge = jest.fn();
    const coopCampView = render(
      wrap(
        <SpireCampfire
          run={maxedCampRun}
          campfire={maxedCampRun.campfire}
          coopCampfire={{
            allyName: 'Partner',
            allyFighter: 'Corgi',
            allyHearts: 4,
            allyMaxHearts: 5,
            allyConnected: true,
            allyHealAmount: 2,
            localReady: false,
            allyReady: false,
            onHealAlly: () => {},
            onDuoForge,
          }}
          onRest={() => {}}
          onForge={() => {}}
          onLeave={() => {}}
        />
      )
    );
    fireEvent.press(coopCampView.getByTestId('spire-campfire-duo-forge-open'));
    fireEvent.press(coopCampView.getByTestId(`spire-campfire-duo-forge-${heldId}`));
    expect(onDuoForge).toHaveBeenCalledWith(heldId);
  });

  it('[BUG-SP-05] enforces run.unlockedEvolutions in SpireBeltBar even when unlockedEvolutionIds prop is omitted', () => {
    const fresh = createSpireRun('Corgi', 0, 5566);
    expect(fresh.unlockedEvolutions).toEqual([]);
    const wId = fresh.weapons[0];

    const beltView = render(wrap(<SpireBeltBar run={fresh} testIDPrefix="belt-lock" />));
    fireEvent.press(beltView.getByTestId(`belt-lock-weapon-${wId}`));
    expect(beltView.getByTestId(`evo-summit-locked-${wId}`)).toBeTruthy();
  });

  it('[BUG-SP-06] fixes reconstructCoopRunFromSnapshot: 0-heart reconnect stays 0, Act 2+ preserves seenEvents/seenEnemies, targetNode stays visited', () => {
    const seenEvents = ['starfall_shrine', 'cursed_anvil'];
    const seenEnemies = ['Lazy Sloth', 'Wild Goose'];
    const expectedAct2Map = generateActMap(2, 7777, 0, seenEvents, seenEnemies);
    const deepNode = expectedAct2Map.nodes.find(n => n.row === 3)!;

    const p1Base = {
      playerId: 'p1',
      name: 'Host',
      role: 'host' as const,
      fighter: 'Orange Tabby' as const,
      ready: true,
      connected: true,
      lastSeenAt: 1700000000000,
      hearts: 0,
      maxHearts: 5,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      votedNodeId: null,
      phaseReady: false,
    };
    const p2Base = {
      playerId: 'p2',
      name: 'Ally',
      role: 'guest' as const,
      fighter: 'Corgi' as const,
      ready: true,
      connected: true,
      lastSeenAt: 1700000000000,
      hearts: 4,
      maxHearts: 5,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      votedNodeId: null,
      phaseReady: false,
    };

    const snap: CoopRoomSnapshot = {
      code: 'AB12',
      seq: 10,
      seed: 7777,
      ascension: 0,
      phase: 'map',
      act: 2,
      floor: 13,
      currentNodeId: deepNode.id,
      mapVotes: {},
      phaseReady: {},
      fight: null,
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      themePacks: [],
      players: [p1Base, p2Base],
    };

    // 0-heart reconnect without build MUST NOT revive to maxHearts
    const reconstructedNoBuild = reconstructCoopRunFromSnapshot(snap, p1Base);
    expect(reconstructedNoBuild.hearts).toBe(0);
    expect(reconstructedNoBuild.map.nodes.find(n => n.id === deepNode.id)?.visited).toBe(true);

    // Act 2+ reconnect WITH build passes seenEvents & seenEnemies so map matches teammates
    const p1WithBuild = {
      ...p1Base,
      build: {
        fighter: 'Orange Tabby' as const,
        weapons: ['blast-powder'],
        weaponLevels: { 'blast-powder': 3 },
        upgrades: {},
        skillNodes: [],
        coins: 120,
        hearts: 0,
        maxHearts: 5,
        extraEvolutionDurationMs: 0,
        seenEvents,
        seenEnemies,
      },
    };
    const snapWithBuild: CoopRoomSnapshot = {
      ...snap,
      players: [p1WithBuild, p2Base],
    };
    const reconstructedAct2 = reconstructCoopRunFromSnapshot(snapWithBuild, p1WithBuild);
    expect(reconstructedAct2.map.nodes.map(n => ({ id: n.id, kind: n.kind, eventId: n.eventId }))).toEqual(
      expectedAct2Map.nodes.map(n => ({ id: n.id, kind: n.kind, eventId: n.eventId }))
    );
    expect(reconstructedAct2.map.nodes.find(n => n.id === deepNode.id)?.visited).toBe(true);
  });

  it('[BUG-SP-07] blocks rapid double-tap Co-Op shop heal gifts & sends human-readable weapon names on weapon gift', async () => {
    const sentGifts: any[] = [];
    const base = createSpireRun('Orange Tabby', 0, 6677);
    const shopNode = base.map.nodes.find(n => n.kind === 'shop')!;
    const shopRun = selectSpireNode(
      {
        ...base,
        coins: 400,
        coopPartySize: 2,
        coopRoomCode: 'CD34',
        map: {
          ...base.map,
          nodes: base.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)),
        },
      },
      shopNode.id
    );
    const firstOfferWeaponId = shopRun.shop!.weapons[0].weaponId;
    const expectedWeaponName = getArmoryWeapon(firstOfferWeaponId)?.name ?? firstOfferWeaponId;

    let snapListener: ((s: CoopRoomSnapshot) => void) | null = null;
    const fakeClient: any = {
      getPlayerId: () => 'p1',
      getRoomCode: () => 'CD34',
      getSessionToken: () => 'tok',
      getStatus: () => 'connected',
      getSnapshot: () => null,
      onSnapshot: (fn: (s: CoopRoomSnapshot) => void) => {
        snapListener = fn;
        return () => {};
      },
      onMessage: () => () => {},
      onStatusChange: () => () => {},
      onError: () => () => {},
      connect: () => {},
      joinRoom: async () => {},
      setReady: () => true,
      setFighter: () => true,
      updateBuild: () => true,
      sendGift: (_kind: string, payload: unknown) => {
        sentGifts.push(payload);
        return true;
      },
      leaveLobby: () => true,
      disconnect: () => {},
      dispose: () => {},
    };

    let latestHook: ReturnType<typeof useCoopSummit> | null = null;
    const Probe: React.FC<{ currentRun: typeof shopRun }> = ({ currentRun }) => {
      latestHook = useCoopSummit({
        selectedFighter: 'Orange Tabby',
        ascension: 0,
        seed: 6677,
        run: currentRun,
        inSetup: false,
        onSetCoopRun: () => {},
        clientFactory: () => fakeClient,
      });
      return null;
    };

    render(<Probe currentRun={shopRun} />);
    await act(async () => {
      await latestHook!.joinRoom('CD34');
      snapListener?.({
        code: 'CD34',
        seq: 5,
        seed: 6677,
        ascension: 0,
        phase: 'shop',
        act: 1,
        floor: shopRun.floor,
        currentNodeId: shopNode.id,
        mapVotes: {},
        phaseReady: {},
        fight: null,
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
        themePacks: [],
        players: [
          {
            playerId: 'p1',
            name: 'Host',
            role: 'host',
            fighter: 'Orange Tabby',
            ready: true,
            connected: true,
            lastSeenAt: 1700000000000,
            hearts: 5,
            maxHearts: 5,
            combo: 0,
            caged: false,
            rescueProgress: 0,
            rescueNeeded: 3,
            votedNodeId: null,
            phaseReady: false,
          },
          {
            playerId: 'p2',
            name: 'Partner',
            role: 'guest',
            fighter: 'Corgi',
            ready: true,
            connected: true,
            lastSeenAt: 1700000000000,
            hearts: 2,
            maxHearts: 5,
            combo: 0,
            caged: false,
            rescueProgress: 0,
            rescueNeeded: 3,
            votedNodeId: null,
            phaseReady: false,
          },
        ],
      });
    });

    await waitFor(() => expect(latestHook?.shopConfig).toBeDefined());

    // Rapid double-tap on onGiftHealToAlly before React re-renders only sends ONE heal gift!
    act(() => {
      latestHook!.shopConfig!.onGiftHealToAlly('p2');
      latestHook!.shopConfig!.onGiftHealToAlly('p2');
    });
    expect(sentGifts.filter(g => g.shopGift?.giftType === 'heal')).toHaveLength(1);

    // Weapon gift sends display name (not raw slug)
    act(() => {
      latestHook!.shopConfig!.onGiftWeaponToAlly(0, 'p2');
    });
    const weaponGift = sentGifts.find(g => g.shopGift?.giftType === 'weapon');
    expect(weaponGift.shopGift.label).toBe(expectedWeaponName);
  });

  it('[BUG-SP-08] shows "All climbers ready! Waiting for Host" to ready Guests in SpireCoopLobby', () => {
    const view = render(
      wrap(
        <SpireCoopLobby
          roomCode="EF56"
          connectionState="connected"
          errorMessage={null}
          isHost={false}
          localPlayer={{
            playerId: 'p2',
            name: 'Guest',
            role: 'guest',
            fighter: 'Corgi',
            ready: true,
            connected: true,
            hearts: 5,
            maxHearts: 5,
          }}
          allyPlayer={{
            playerId: 'p1',
            name: 'Host',
            role: 'host',
            fighter: 'Orange Tabby',
            ready: true,
            connected: true,
            hearts: 5,
            maxHearts: 5,
          }}
          selectedFighter="Corgi"
          ascension={0}
          maxSelectableAsc={3}
          canStartClimb={false}
          onSelectFighter={() => {}}
          onChangeAscension={() => {}}
          onCreateRoom={() => {}}
          onJoinRoom={() => {}}
          onLeaveRoom={() => {}}
          onToggleReady={() => {}}
          onStartClimb={() => {}}
        />
      )
    );
    const text = collectText(view.toJSON());
    expect(text).toContain('All 2 climbers ready! Waiting for Host to launch');
    expect(text).not.toContain('tap Ready Up when set');
  });

  it('[BUG-SP-09] deduplicates repeated victory recording in recordSpireRunEnd so duplicate Co-Op snapshots never double-count wins', () => {
    resetSpireStorage();
    const run = { ...createSpireRun('Orange Tabby', 0, 7070), phase: 'victory' as const, floor: 9 };
    const first = recordSpireRunEnd(run, true);
    expect(first.victories).toBe(1);
    expect(first.totalRuns).toBe(1);
    expect(first.fighterWins['Orange Tabby']).toBe(1);

    // Duplicate SNAPSHOT / PHASE_ADVANCED victory event for the same run.id is a no-op
    const second = recordSpireRunEnd(run, true);
    expect(second.victories).toBe(1);
    expect(second.totalRuns).toBe(1);
    expect(second.fighterWins['Orange Tabby']).toBe(1);
    expect(loadSpireMeta().victories).toBe(1);

    // Continuing the same run into Endless and later losing still updates bestEndlessFloor without double-counting totalRuns
    const endlessLoss = { ...run, endless: true, floor: 15, phase: 'defeat' as const };
    const afterEndless = recordSpireRunEnd(endlessLoss, false);
    expect(afterEndless.totalRuns).toBe(1);
    expect(afterEndless.victories).toBe(1);
    expect(afterEndless.bestEndlessFloor).toBe(15);
    resetSpireStorage();
  });

  it('[BUG-SP-10] displays Permanent (never stale countdown Overdrive) for permanent Elite evolutions in SpireRewardScreen', () => {
    const run = createSpireRun('Orange Tabby', 0, 7788);
    const [evoA] = evolutionsForWeapon(run.weapons[0]);
    const reward = {
      nodeKind: 'elite' as const,
      foeName: 'Bully Boar',
      coinsEarned: 80,
      parryBonusCoins: 0,
      dpm: 500,
      biggestHit: 50,
      parries: 1,
      perfectParries: 0,
      weaponOptions: [],
      weaponClaimed: true,
      weaponRerolled: false,
      evolutionOptions: [evoA.id],
      evolutionClaimed: false,
      isActBoss: false,
    };

    const view = render(
      wrap(
        <SpireRewardScreen
          run={run}
          reward={reward}
          lastFight={null}
          onClaimWeapon={() => {}}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimEvolution={() => {}}
          onSkipEvolution={() => {}}
          onContinue={() => {}}
        />
      )
    );
    // Advance from Results stage to Evolution stage
    fireEvent.press(view.getByTestId('spire-reward-next-stage'));
    const text = collectText(view.getByTestId('spire-evo-pick-0'));
    expect(text).toContain('Permanent');
    expect(text).not.toContain('Overdrive');
  });

  it('[BUG-SP-11] blocks locking already-maxed Lv 5 weapons in shopToggleLock & hides lock button in SpireShop', () => {
    const base = createSpireRun('Orange Tabby', 0, 8899);
    const heldId = base.weapons[0];
    const maxedRun = {
      ...base,
      phase: 'shop' as const,
      weaponLevels: { [heldId]: MAX_WEAPON_LEVEL },
      shop: {
        weapons: [
          { weaponId: heldId, level: MAX_WEAPON_LEVEL, price: 52, sold: false, locked: false },
          { weaponId: 'war-drum', level: 1, price: 70, sold: false, locked: false },
        ],
        upgrades: [],
        healCost: 45,
        healAmount: 2,
        healed: false,
        forgeCost: 55,
        forged: false,
        rerollCost: 25,
        rerolls: 0,
      },
    };

    // Locking maxed Lv 5 weapon offer is a no-op
    expect(shopToggleLock(maxedRun, 'weapon', 0)).toBe(maxedRun);
    // Locking unheld weapon still works
    expect(shopToggleLock(maxedRun, 'weapon', 1).shop!.weapons[1].locked).toBe(true);

    const view = render(
      wrap(
        <SpireShop
          run={maxedRun}
          shop={maxedRun.shop!}
          onBuyWeapon={() => {}}
          onBuyUpgrade={() => {}}
          onBuyHeal={() => {}}
          onForgeWeapon={() => {}}
          onToggleLock={() => {}}
          onReroll={() => {}}
          onLeave={() => {}}
        />
      )
    );
    expect(view.queryByTestId('spire-shop-lock-weapon-0')).toBeNull();
    expect(view.getByTestId('spire-shop-lock-weapon-1')).toBeTruthy();
  });

  it('[BUG-SP-12] shows effective loadout timer (with Hourglass) & accurate Summit Victory spoils in SpireEncounterPreview', () => {
    const base = createSpireRun('Orange Tabby', 0, 9900);
    const bossNode = base.map.nodes.find(n => n.kind === 'boss')!;
    const runWithHourglass = {
      ...base,
      act: 1,
      endless: false,
      upgrades: { ...base.upgrades, hourglass: 3 },
    };
    const enc = bossNode.encounter!;
    const effectiveTimer = spireEncounterLoadout(runWithHourglass, enc).timer!;
    expect(effectiveTimer).toBeGreaterThan(enc.timer);

    const view = render(
      wrap(
        <SpireEncounterPreview
          run={runWithHourglass}
          encounter={enc}
          onFight={() => {}}
          onInspectBuild={() => {}}
        />
      )
    );
    const text = collectText(view.toJSON());
    // Effective timer (e.g. 2:24) is shown instead of raw boss timer (2:00)
    const mins = Math.floor(effectiveTimer / 60);
    const secs = String(effectiveTimer % 60).padStart(2, '0');
    expect(text).toContain(`${mins}:${secs}`);
    // Act 1 Final Campaign Boss shows Summit Victory, NOT fake Weapon/Skill Draft spoils
    expect(text).toContain('Summit Victory');
    expect(text).not.toContain('Weapon Draft');
    expect(text).not.toContain('Skill Draft');
  });

  it('[BUG-SP-13] shows clamped upgrade badges (never downgrade LV 4 -> 2) in SpireEvent and SpireTreasure', () => {
    const base = createSpireRun('Orange Tabby', 0, 1212);
    const heldId = base.weapons[0];
    const highLvRun = { ...base, weaponLevels: { [heldId]: 4 } };

    const evView = render(
      wrap(
        <SpireEvent
          run={highLvRun}
          eventState={{
            eventId: 'starfall_shrine',
            resolved: true,
            outcomeTitle: 'Draft',
            outcomeText: 'Pick a weapon.',
            pendingWeaponOptions: [{ weaponId: heldId, level: 2 }],
          }}
          onChoose={() => {}}
          onPickWeapon={() => {}}
          onPickForge={() => {}}
          onLeave={() => {}}
        />
      )
    );
    const evText = collectText(evView.toJSON());
    expect(evText).toContain('LV 4 → 5');
    expect(evText).not.toContain('LV 4 → 2');

    const trView = render(
      wrap(
        <SpireTreasure
          run={highLvRun}
          treasure={{
            coins: 120,
            weaponOffer: { weaponId: heldId, level: 2 },
            claimed: false,
          }}
          onClaim={() => {}}
          onLeave={() => {}}
        />
      )
    );
    const trText = collectText(trView.toJSON());
    expect(trText).toContain('LV 4 → 5');
    expect(trText).not.toContain('LV 4 → 2');
  });

  it('[BUG-SP-14] SpireCrossfadeSwap cancels pending exit timer on non-instant path when swapKey flips A -> B -> A', () => {
    jest.useFakeTimers();
    try {
      const view = render(
        <SpireCrossfadeSwap swapKey="A" instant={false}>
          <Text testID="swap-content">Content A</Text>
        </SpireCrossfadeSwap>
      );
      expect(view.getByTestId('swap-content').props.children).toBe('Content A');

      // Flip A -> B: non-instant path schedules exit timeout while still displaying A
      view.rerender(
        <SpireCrossfadeSwap swapKey="B" instant={false}>
          <Text testID="swap-content">Content B</Text>
        </SpireCrossfadeSwap>
      );
      expect(view.getByTestId('swap-content').props.children).toBe('Content A');

      // Flip B -> A before timeout fires: pending timer MUST be cancelled!
      view.rerender(
        <SpireCrossfadeSwap swapKey="A" instant={false}>
          <Text testID="swap-content">Content A</Text>
        </SpireCrossfadeSwap>
      );

      // Advance well past outDur + 16ms; stale B must NEVER mount
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(view.getByTestId('swap-content').props.children).toBe('Content A');

      // Control check: non-cancelled flip A -> C genuinely swaps once timer fires
      view.rerender(
        <SpireCrossfadeSwap swapKey="C" instant={false}>
          <Text testID="swap-content">Content C</Text>
        </SpireCrossfadeSwap>
      );
      expect(view.getByTestId('swap-content').props.children).toBe('Content A');
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(view.getByTestId('swap-content').props.children).toBe('Content C');
    } finally {
      jest.useRealTimers();
    }
  });

  it('[BUG-SP-24] catalyst_surge Daily Mutator grants live +1 Evolution Lab tier (evolution_lab: 2) for permanent evolutions', () => {
    const plain = createSpireRun('Orange Tabby', 0, 4242);
    const surge = createSpireRun('Orange Tabby', 0, 4242, {
      daily: { dateKey: '2026-11-26', mutatorId: 'catalyst_surge' },
    });
    expect(plain.upgrades.evolution_lab).toBe(1);
    expect(surge.upgrades.evolution_lab).toBe(2);
    expect(surge.extraEvolutionDurationMs).toBe(6000);
    expect(surge.extraEvolutionChargeBonus).toBe(0);
  });
  it('[ONBOARDING-CHROME] SettingsSheet toggles Guided Spotlights and Notification uses readable 2600ms timing without forced uppercase', () => {
    try {
      // SettingsSheet routes Guided Spotlights toggle through SpotlightProvider
      const settingsView = render(
        wrap(
          <SpotlightProvider>
            <SettingsSheet visible onClose={() => {}} />
          </SpotlightProvider>
        )
      );
      fireEvent.press(settingsView.getByTestId('options-spotlight-guides-toggle'));
      expect(SpotlightStorage.isDisabled()).toBe(true);
      fireEvent.press(settingsView.getByTestId('options-spotlight-guides-toggle'));
      expect(SpotlightStorage.isDisabled()).toBe(false);
      settingsView.unmount();

      // Notification uses 2600ms default readable duration without forced uppercase
      jest.useFakeTimers();
      try {
        const onClose = jest.fn();
        const notifView = render(
          <Notification message="Colors: 2 orange + 1 blue" type="info" onClose={onClose} />
        );
        act(() => {
          jest.advanceTimersByTime(1000);
        });
        expect(onClose).not.toHaveBeenCalled();
        const msgNode = notifView.getByText('Colors: 2 orange + 1 blue');
        const msgStyle = Array.isArray(msgNode.props.style)
          ? Object.assign({}, ...msgNode.props.style.filter(Boolean))
          : msgNode.props.style;
        expect(msgStyle.textTransform).toBeUndefined();
        act(() => {
          jest.advanceTimersByTime(2200);
        });
        expect(onClose).toHaveBeenCalledTimes(1);
        notifView.unmount();
      } finally {
        jest.useRealTimers();
      }
    } finally {
      SpotlightStorage.resetAll();
      resetSpireStorage();
    }
  });
});
