/**
 * Regression test suite for confirmed Starfall Summit & Prism Deck bug fixes (BUG-SP-01..BUG-SP-23).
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
import {
  CHARM_BY_ID,
  PRISM_TUTORIAL_KEY,
  castSpell,
  createInitialPrismMeta,
  createRun as createPrismRun,
  createStandardDeck,
  discardSelected,
  encodeSaveBackup,
  parsePrismUrlParams,
  playSelectedSet,
  recordPrismRunEnd,
  resetPrismStorage,
  resetPrismTutorialCompleted,
  scoreSet,
  selectBlind,
  type CardEdition,
  type PrismCard,
  type PrismColor,
  type PrismNumber,
  type PrismRun,
  type PrismShape,
} from '@/prism';
import PrismBlindSelect from '@/prism/components/PrismBlindSelect';
import PrismJokerBelt from '@/prism/components/PrismJokerBelt';
import PrismMode from '@/prism/components/PrismMode';
import PrismPlayScreen from '@/prism/components/PrismPlayScreen';
import PrismSetup from '@/prism/components/PrismSetup';
import PrismTutorial from '@/prism/components/PrismTutorial';
import Notification from '@/components/Notification';
import { SettingsSheet } from '@/components/SettingsSheet';
import { createNewSave } from '@/adventure/progress';
import { resetAdventureSave, writeAdventureSave } from '@/adventure/save';
import { SpotlightProvider, SpotlightStorage } from '@/spotlight';
import { storage } from '@/utils/storage';
import * as clipboardUtil from '@/utils/clipboard';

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

const makeCard = (
  id: string,
  color: PrismColor,
  shape: PrismShape,
  number: PrismNumber,
  edition: CardEdition = 'none',
  tempWild?: boolean
): PrismCard => ({ id, color, shape, number, edition, ...(tempWild ? { tempWild: true } : {}) });

const makePlayingPrismRun = (overrides: Partial<PrismRun> = {}): PrismRun => {
  const base = selectBlind(createPrismRun({ seed: 'BUGFIX1', startedAt: 1700000000000 }));
  return {
    ...base,
    blindTarget: 99999999,
    handsLeft: 4,
    discardsLeft: 3,
    handsPlayedThisBlind: 0,
    discardsUsedThisBlind: 0,
    lastSetIndices: [],
    lastPlayedHandThisBlind: null,
    activeBossId: null,
    ...overrides,
  };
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
          onPickSkill={() => {}}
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
        skillOptions: [],
        skillClaimed: true,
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
      campfire: { healAmount: 2, skillOptions: [], resolved: false },
    };
    const onCampForge = jest.fn();
    const campView = render(
      wrap(
        <SpireCampfire
          run={maxedCampRun}
          campfire={maxedCampRun.campfire}
          onRest={() => {}}
          onForge={onCampForge}
          onMeditate={() => {}}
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
          onMeditate={() => {}}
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
      skillOptions: [],
      skillClaimed: true,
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
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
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
          onPickSkill={() => {}}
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
});

describe('Prism Deck Bug Fixes (BUG-SP-15..BUG-SP-23)', () => {
  beforeEach(() => {
    resetPrismStorage();
  });

  it('[BUG-SP-15] rejects duplicate selectedIndices in scoreSet/playSelectedSet/discardSelected & guards handsLeft <= 0', () => {
    const board = [
      makeCard('c0', 'red', 'oval', 1),
      makeCard('c1', 'green', 'squiggle', 2),
      makeCard('c2', 'purple', 'diamond', 3),
      makeCard('c3', 'red', 'oval', 2),
    ];
    const run = makePlayingPrismRun({ board, deck: board, drawPile: [], discardPile: [] });

    // scoreSet rejects duplicate indices [0, 0, 0] (formerly scored as Clone Triple Prismatic Crown!)
    expect(scoreSet(run, [0, 0, 0], { preview: true })).toBeNull();
    expect(scoreSet(run, [0, 1, 1], { preview: true })).toBeNull();

    // playSelectedSet rejects duplicate indices and handsLeft <= 0
    const dupPlay = playSelectedSet({ ...run, selectedIndices: [0, 0, 0] });
    expect(dupPlay.blindScore).toBe(0);
    expect(dupPlay.stats.setsPlayed).toBe(0);

    const zeroHands = playSelectedSet({ ...run, handsLeft: 0, selectedIndices: [0, 1, 2] });
    expect(zeroHands.blindScore).toBe(0);
    expect(zeroHands.stats.setsPlayed).toBe(0);

    // discardSelected deduplicates duplicate indices so card isn't duplicated into discardPile
    const deck = createStandardDeck();
    const discRun = makePlayingPrismRun({
      board: deck.slice(0, 9),
      drawPile: deck.slice(9),
      deck,
      discardPile: [],
      selectedIndices: [0, 0],
    });
    const afterDisc = discardSelected(discRun);
    expect(afterDisc.discardPile).toHaveLength(1);
    expect(afterDisc.discardPile[0].id).toBe(deck[0].id);
  });

  it('[BUG-SP-16] only counts Daily clear/streak on non-abandoned victories & preserves streak on past Daily replays', () => {
    const day1 = createPrismRun({ isDaily: true, dailyDate: '2026-11-22' });
    // Abandoning or losing a Daily does NOT mark it cleared or advance streak
    const lostDaily: PrismRun = {
      ...day1,
      phase: 'defeat',
      abandoned: true,
      stats: { ...day1.stats, totalScore: 500 },
    };
    const metaAfterLoss = recordPrismRunEnd(lostDaily, false);
    expect(metaAfterLoss.completedDailyDates).toEqual([]);
    expect(metaAfterLoss.dailyStreak).toBe(0);
    expect(metaAfterLoss.dailyBestScores['2026-11-22']).toBe(500);

    // Win Nov 22 -> streak 1
    const winNov22: PrismRun = { ...day1, runId: 'd-22', ante: 8, phase: 'victory' };
    const m1 = recordPrismRunEnd(winNov22, true);
    expect(m1.dailyStreak).toBe(1);
    expect(m1.lastDailyCompletedDate).toBe('2026-11-22');

    // Play & win an OLDER past Daily (Nov 20) -> MUST NOT overwrite lastDailyCompletedDate backwards!
    const winNov20: PrismRun = {
      ...createPrismRun({ isDaily: true, dailyDate: '2026-11-20' }),
      runId: 'd-20',
      ante: 8,
      phase: 'victory',
    };
    const m2 = recordPrismRunEnd(winNov20, true);
    expect(m2.lastDailyCompletedDate).toBe('2026-11-22');
    expect(m2.dailyStreak).toBe(1);

    // Win Nov 23 -> consecutive from Nov 22 -> streak advances to 2!
    const winNov23: PrismRun = {
      ...createPrismRun({ isDaily: true, dailyDate: '2026-11-23' }),
      runId: 'd-23',
      ante: 8,
      phase: 'victory',
    };
    const m3 = recordPrismRunEnd(winNov23, true);
    expect(m3.dailyStreak).toBe(2);
    expect(m3.lastDailyCompletedDate).toBe('2026-11-23');
  });

  it('[BUG-SP-17] handles malformed percent-encoding in parsePrismUrlParams without throwing URIError', () => {
    expect(() => parsePrismUrlParams('https://nshapes.app/?mode=prism&seed=100%')).not.toThrow();
    const parsed = parsePrismUrlParams('https://nshapes.app/?mode=prism&seed=100%');
    expect(parsed?.isPrism).toBe(true);
    expect(parsed?.seed).toBe('100');
  });

  it('[BUG-SP-18 & BUG-SP-19] uses player-facing Color/Shape labels in spell toasts & rejects no-op edition stamps', () => {
    const board = [
      makeCard('c0', 'red', 'oval', 1, 'wild'),
      makeCard('c1', 'green', 'squiggle', 2, 'glass'),
      makeCard('c2', 'purple', 'diamond', 3, 'gold'),
      makeCard('c3', 'red', 'oval', 2, 'none', true), // tempWild only -> wild-stamp IS allowed!
    ];
    const run = makePlayingPrismRun({
      board,
      deck: board,
      drawPile: [],
      discardPile: [],
      spells: [
        { instanceId: 'sp1', spellId: 'repaint' },
        { instanceId: 'sp2', spellId: 'reshape' },
        { instanceId: 'sp3', spellId: 'wild-stamp' },
        { instanceId: 'sp4', spellId: 'glass-stamp' },
        { instanceId: 'sp5', spellId: 'gild' },
      ],
    });

    // BUG-SP-18: Canonical player-facing names (Pink / Triangle, NOT PURPLE / DIAMOND)
    const repainted = castSpell(run, 0, 'c3', 'purple');
    expect(repainted.lastToast).toContain('Pink');
    expect(repainted.lastToast).not.toContain('PURPLE');

    const reshaped = castSpell(run, 1, 'c3', 'diamond');
    expect(reshaped.lastToast).toContain('Triangle');
    expect(reshaped.lastToast).not.toContain('DIAMOND');

    // BUG-SP-19: No-op edition stamps rejected cleanly without consuming spell
    const noopWild = castSpell(run, 2, 'c0');
    expect(noopWild.spells).toHaveLength(5);
    expect(noopWild.stats.spellsUsed).toBe(0);

    const noopGlass = castSpell(run, 3, 'c1');
    expect(noopGlass.spells).toHaveLength(5);
    expect(noopGlass.stats.spellsUsed).toBe(0);

    const noopGold = castSpell(run, 4, 'c2');
    expect(noopGold.spells).toHaveLength(5);
    expect(noopGold.stats.spellsUsed).toBe(0);

    // Upgrading a tempWild-only card to permanent wild DOES succeed
    const permWild = castSpell(run, 2, 'c3');
    expect(permWild.board[3].edition).toBe('wild');
    expect(permWild.stats.spellsUsed).toBe(1);
  });

  it('[BUG-SP-20] remaps lastSetIndices cleanly when prune compacts board slots', () => {
    const tinyBoard = [
      makeCard('p0', 'red', 'oval', 1),
      makeCard('p1', 'red', 'oval', 2),
      makeCard('p2', 'red', 'oval', 3),
      makeCard('p3', 'green', 'squiggle', 1),
    ];
    const run = makePlayingPrismRun({
      board: tinyBoard,
      deck: tinyBoard,
      drawPile: [],
      discardPile: [],
      lastSetIndices: [0, 2, 3],
      spells: [{ instanceId: 'sp-prune', spellId: 'prune' }],
    });

    // Pruning slot 3 compacts board from 4 -> 3 cards; index 3 must be removed so no OOB index stays in lastSetIndices
    const afterPruneEnd = castSpell(run, 0, 'p3');
    expect(afterPruneEnd.board).toHaveLength(3);
    expect(afterPruneEnd.lastSetIndices).toEqual([0, 2]);
    expect(afterPruneEnd.lastSetIndices.every(i => i >= 0 && i < afterPruneEnd.board.length)).toBe(true);

    // Pruning slot 0 shifts surviving indices down by 1 ([2, 3] -> [1, 2])
    const afterPruneStart = castSpell(run, 0, 'p0');
    expect(afterPruneStart.board).toHaveLength(3);
    expect(afterPruneStart.lastSetIndices).toEqual([1, 2]);
  });

  it('[BUG-SP-21] re-displays identical subsequent toasts after dismissal & keeps spell targeting open on rejected casts', () => {
    const tinyBoard = [
      makeCard('t0', 'red', 'oval', 1, 'wild'),
      makeCard('t1', 'green', 'squiggle', 2),
      makeCard('t2', 'purple', 'diamond', 3),
    ];
    const runA = makePlayingPrismRun({
      board: tinyBoard,
      deck: tinyBoard,
      drawPile: [],
      discardPile: [],
      spells: [{ instanceId: 'sp-w', spellId: 'wild-stamp' }],
      lastToast: 'Card is already permanently WILD — pick a different card.',
    });
    const onDispatch = jest.fn();

    const view = render(
      wrap(
        <PrismPlayScreen
          run={runA}
          blueprintAssist={false}
          colorblind={false}
          audioState="all"
          onToggleBlueprint={() => {}}
          onToggleColorblind={() => {}}
          onCycleAudio={() => {}}
          onDispatch={onDispatch}
          onOpenPauseMenu={() => {}}
        />
      )
    );

    // Dismiss toast on runA
    fireEvent.press(view.getByTestId('prism-toast'));
    expect(view.queryByTestId('prism-toast')).toBeNull();

    // New dispatched runB with the EXACT SAME toast string MUST show the toast again!
    const runB = { ...runA };
    view.rerender(
      wrap(
        <PrismPlayScreen
          run={runB}
          blueprintAssist={false}
          colorblind={false}
          audioState="all"
          onToggleBlueprint={() => {}}
          onToggleColorblind={() => {}}
          onCycleAudio={() => {}}
          onDispatch={onDispatch}
          onOpenPauseMenu={() => {}}
        />
      )
    );
    expect(view.getByTestId('prism-toast')).toBeTruthy();

    // Activate wild-stamp and tap already-wild card t0 -> rejected cast keeps spell targeting active!
    fireEvent.press(view.getByTestId('prism-spell-0'));
    fireEvent.press(view.getByTestId('prism-card-0'));
    expect(onDispatch).toHaveBeenCalledTimes(1);
    expect(onDispatch.mock.calls[0][0].stats.spellsUsed).toBe(0);
    // Spell targeting cancel banner remains visible because cast failed
    expect(view.getByTestId('prism-spell-cancel')).toBeTruthy();
  });

  it('[BUG-SP-22] Wild Weaver skips already-Wild board[0] & Eclipsed Snowball in slot 0 does not lose Mult on Discard', () => {
    // Wild Weaver picks first non-Wild card when board[0] is already permanent Wild
    // 9-card deck with 8 permanent Wild cards + 1 non-Wild card guarantees all 9 cards land on the 9-slot board.
    const smallDeck = createStandardDeck()
      .slice(0, 9)
      .map((c, idx) => (idx === 8 ? { ...c, edition: 'none' as const } : { ...c, edition: 'wild' as const }));

    let testedRun: PrismRun | null = null;
    for (let i = 1; i <= 50; i++) {
      const candidate = selectBlind({
        ...createPrismRun({ seed: `WW-SKIP-${i}` }),
        deck: smallDeck,
        charms: [{ instanceId: 'ww', charmId: 'wild-card', state: { counter: 0 } }],
      });
      const nonWildIdx = candidate.board.findIndex(c => c.edition !== 'wild');
      if (candidate.board[0].edition === 'wild' && nonWildIdx > 0) {
        testedRun = candidate;
        break;
      }
    }
    expect(testedRun).not.toBeNull();
    const nonWildIdx = testedRun!.board.findIndex(c => c.edition !== 'wild');
    expect(testedRun!.board[0].edition).toBe('wild');
    expect(testedRun!.board[0].tempWild).toBeFalsy();
    expect(nonWildIdx).toBeGreaterThan(0);
    expect(testedRun!.board[nonWildIdx].tempWild).toBe(true);

    // Eclipsed Snowball in slot 0 retains its counter on Discard
    const deck = createStandardDeck();
    const eclipseSnowball = makePlayingPrismRun({
      board: deck.slice(0, 9),
      drawPile: deck.slice(9),
      deck,
      activeBossId: 'the_eclipse',
      charms: [{ instanceId: 'sb0', charmId: 'snowball', state: { counter: 12 } }],
      selectedIndices: [0],
    });
    const afterDiscard = discardSelected(eclipseSnowball);
    expect(afterDiscard.charms[0].state.counter).toBe(12);

    // Non-eclipsed Snowball in slot 1 still loses -4 Mult on Discard
    const slot1Snowball = makePlayingPrismRun({
      board: deck.slice(0, 9),
      drawPile: deck.slice(9),
      deck,
      activeBossId: 'the_eclipse',
      charms: [
        { instanceId: 'other0', charmId: 'ruby-prism', state: { counter: 0 } },
        { instanceId: 'sb1', charmId: 'snowball', state: { counter: 12 } },
      ],
      selectedIndices: [0],
    });
    const afterSlot1Discard = discardSelected(slot1Snowball);
    expect(afterSlot1Discard.charms[1].state.counter).toBe(8);
  });

  it('[BUG-SP-23] PrismSetup validates selectedDeck & clipboard failure on backup restore/copy, and PrismTutorial uses readable button contrast', async () => {
    const copySpy = jest.spyOn(clipboardUtil, 'copyToClipboard').mockResolvedValueOnce(false);
    const unlockedMeta = {
      ...createInitialPrismMeta(),
      victories: 2,
      bestAnte: 8,
      unlockedDecks: ['classic_prism', 'gilded_ledger', 'vast_table'] as const,
    };
    const onStartStandard = jest.fn();
    const onBackupRestored = jest.fn();

    const setupView = render(
      wrap(
        <PrismSetup
          meta={{ ...unlockedMeta, unlockedDecks: [...unlockedMeta.unlockedDecks] }}
          activeRun={null}
          initialDeckId="vast_table"
          onStartStandard={onStartStandard}
          onStartDaily={() => {}}
          onResumeRun={() => {}}
          onAbandonRun={() => {}}
          onOpenTutorial={() => {}}
          onBackupRestored={onBackupRestored}
          onExit={() => {}}
        />
      )
    );

    // Open Backup modal & test failed clipboard copy does NOT show "Copied Backup Code ✓"
    fireEvent.press(setupView.getByTestId('prism-backup-open'));
    await act(async () => {
      fireEvent.press(setupView.getByTestId('prism-backup-copy'));
    });
    expect(collectText(setupView.getByTestId('prism-backup-copy'))).not.toContain('Copied Backup Code');
    copySpy.mockRestore();

    // Restore a fresh backup where vast_table is locked -> selectedDeck resets to classic_prism!
    const freshBackup = encodeSaveBackup(createInitialPrismMeta(), null);
    fireEvent.changeText(setupView.getByTestId('prism-backup-input'), freshBackup);
    fireEvent.press(setupView.getByTestId('prism-backup-restore'));
    expect(onBackupRestored).toHaveBeenCalledTimes(1);
    fireEvent.press(setupView.getByTestId('prism-backup-close'));
    fireEvent.press(setupView.getByTestId('prism-start-run'));
    expect(onStartStandard).toHaveBeenCalledWith(expect.objectContaining({ deckId: 'classic_prism' }));

    // PrismTutorial play button text uses readable light color before 3-card valid set
    const tutView = render(wrap(<PrismTutorial onComplete={() => {}} />));
    const playBtn = tutView.getByTestId('prism-tutorial-play');
    const playTextNode = playBtn.findByType(Text);
    const flatStyle = Array.isArray(playTextNode.props.style)
      ? Object.assign({}, ...playTextNode.props.style.filter(Boolean))
      : playTextNode.props.style;
    expect(flatStyle.color).not.toBe('#071916');
  });

  it('[ONBOARDING-PRISM] respects SpotlightStorage.isDisabled & veteran status, adapts Step 2 hint dynamically, fixes Step 3 direction, and shows L->R & Skip tradeoff', () => {
    try {
      // 1. Canonical Rainbow Charm specifies True Rainbow
      expect(CHARM_BY_ID['rainbow-charm'].description).toContain('True Rainbow');

      // 2. resetPrismTutorialCompleted clears PRISM_TUTORIAL_KEY
      storage.set(PRISM_TUTORIAL_KEY, true);
      expect(storage.getBoolean(PRISM_TUTORIAL_KEY)).toBe(true);
      resetPrismTutorialCompleted();
      expect(storage.getBoolean(PRISM_TUTORIAL_KEY)).toBeUndefined();

      // 3. PrismMode skips auto-opening tutorial when Guided Spotlights are disabled
      resetAdventureSave();
      resetSpireStorage();
      SpotlightStorage.setDisabled(true);
      const disabledView = render(wrap(<PrismMode onExit={() => {}} />));
      expect(disabledView.queryByTestId('prism-tutorial-skip')).toBeNull();
      expect(disabledView.getByTestId('prism-start-run')).toBeTruthy();
      disabledView.unmount();
      SpotlightStorage.setDisabled(false);

      // 4. PrismMode skips auto-opening tutorial for veteran Adventure players (stars > 0)
      const vetSave = { ...createNewSave(), stars: { '1-1': 3 } };
      writeAdventureSave(vetSave);
      const vetView = render(wrap(<PrismMode onExit={() => {}} />));
      expect(vetView.queryByTestId('prism-tutorial-skip')).toBeNull();
      expect(vetView.getByTestId('prism-start-run')).toBeTruthy();
      vetView.unmount();

      // 5. PrismTutorial: Step 1 clarifies no timer/no hearts & PLAY MATCH!, Step 2 adapts hint dynamically, Step 3 says "above"
      const tut = render(wrap(<PrismTutorial onComplete={() => {}} />));
      expect(collectText(tut.toJSON())).toContain('No timer, no hearts');
      fireEvent.press(tut.getByTestId('prism-tutorial-card-0'));
      fireEvent.press(tut.getByTestId('prism-tutorial-card-1'));
      fireEvent.press(tut.getByTestId('prism-tutorial-card-2'));
      expect(collectText(tut.getByTestId('prism-tutorial-play'))).toContain('PLAY MATCH!');
      fireEvent.press(tut.getByTestId('prism-tutorial-play'));
      fireEvent.press(tut.getByTestId('prism-tutorial-next'));

      // Step 2: pick [0, 2, 3] (already includes 3 Pink Triangles!) -> hint must ask for 2 Blue Bolts, NOT 3 Pink Triangles!
      fireEvent.press(tut.getByTestId('prism-tutorial-card-0'));
      fireEvent.press(tut.getByTestId('prism-tutorial-card-2'));
      fireEvent.press(tut.getByTestId('prism-tutorial-card-3'));
      fireEvent.press(tut.getByTestId('prism-tutorial-play'));
      expect(collectText(tut.toJSON())).toContain('2 Blue Bolts');
      expect(collectText(tut.toJSON())).not.toContain('out for the 3 Pink Triangles');

      // Swap card 2 for card 1 to finish Step 2 -> advance to Step 3
      fireEvent.press(tut.getByTestId('prism-tutorial-card-2'));
      fireEvent.press(tut.getByTestId('prism-tutorial-card-1'));
      fireEvent.press(tut.getByTestId('prism-tutorial-play'));
      fireEvent.press(tut.getByTestId('prism-tutorial-next'));

      // Step 3: activate Repaint and pick a card -> hint directs player "above" (where color picker renders)
      fireEvent.press(tut.getByTestId('prism-tutorial-spell-repaint'));
      fireEvent.press(tut.getByTestId('prism-tutorial-card-2'));
      const step3Text = collectText(tut.toJSON());
      expect(step3Text).toContain('Pick a new Color above');
      expect(step3Text).not.toContain('Pick a new Color below');
      tut.unmount();

      // 6. Compact PrismJokerBelt keeps "Scores L → R" visible with 2+ Charms
      const twoCharmRun = makePlayingPrismRun({
        charms: [
          { instanceId: 'c1', charmId: 'rainbow-charm', state: { counter: 0 } },
          { instanceId: 'c2', charmId: 'magnet', state: { counter: 0 } },
        ],
      });
      const beltView = render(wrap(<PrismJokerBelt run={twoCharmRun} compact />));
      expect(collectText(beltView.toJSON())).toContain('Scores L → R');
      beltView.unmount();

      // 7. PrismBlindSelect states that skipping skips Gold & Shop
      const blindRun = createPrismRun({ seed: 'SKIPNOTE1' });
      const blindView = render(
        wrap(
          <PrismBlindSelect
            run={blindRun}
            onPlayBlind={() => {}}
            onSkipBlind={() => {}}
            onReorderCharm={() => {}}
            onSellCharm={() => {}}
            onOpenPause={() => {}}
          />
        )
      );
      expect(collectText(blindView.getByTestId('prism-skip-blind'))).toContain('Skips Gold & Shop');
      blindView.unmount();

      // 8. SettingsSheet routes Guided Spotlights toggle through SpotlightProvider and resets PRISM_TUTORIAL_KEY
      storage.set(PRISM_TUTORIAL_KEY, true);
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
      fireEvent.press(settingsView.getByTestId('options-spotlight-guides-reset'));
      expect(storage.getBoolean(PRISM_TUTORIAL_KEY)).toBeUndefined();
      settingsView.unmount();

      // 9. Notification uses 2600ms default readable duration without forced uppercase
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
      resetAdventureSave();
      resetSpireStorage();
      resetPrismStorage();
    }
  });
});
