/**
 * Regression test suite for confirmed Starfall Summit bug fixes (BUG-SP-01..BUG-SP-14, BUG-SP-24).
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { evolutionsForWeapon, getWeaponEvolution } from '@/adventure/data/evolutions';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { createRng } from '@/adventure/engine/rng';
import {
  buildShopState, campfireForge, chooseEventOption, claimRewardEvolution, claimRewardWeapon,
  createSpireRun, reconcileShopOffersWithRun, resolveEventPendingForge, shopBuyUpgrade,
  shopForgeWeapon, shopToggleLock, standaloneWeaponShopPrice,
} from '@/spire/engine/runState';
import { spireEncounterLoadout } from '@/spire/engine/bridge';
import { applyCoopCampfireDuoForge, applyCoopReceivedWeaponGift, coopShopGiftWeaponCost } from '@/spire/engine/coopHelpers';
import { getSpireEvent, SPIRE_EVENTS } from '@/spire/data/events';
import { STARTER_KITS } from '@/spire/data/encounters';
import { formatSpireEventDisplay } from '@/spire/data/displayCopy';
import { generateActMap } from '@/spire/engine/mapGen';
import { clearRecordedSpireRunOutcomes, loadSpireMeta, recordSpireRunEnd, resetSpireStorage } from '@/spire/save';
import { reconstructCoopRunFromSnapshot, useCoopSummit } from '@/spire/hooks/useCoopSummit';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import SpireShop from '@/spire/components/SpireShop';
import SpireHeader from '@/spire/components/SpireHeader';
import SpireCampfire from '@/spire/components/SpireCampfire';
import SpireEvent from '@/spire/components/SpireEvent';
import SpireTreasure from '@/spire/components/SpireTreasure';
import SpireBeltBar from '@/spire/components/SpireBeltBar';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import { SpireCrossfadeSwap } from '@/spire/components/SpireMotion';
import Notification from '@/components/Notification';
import { SettingsSheet } from '@/components/SettingsSheet';
import { SpotlightProvider, SpotlightStorage } from '@/spotlight';
import type { SpireRun } from '@/spire/types';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import {
  collectText, coopLobbyProps, enterSpireNode, makeCoopComparison, makeCoopPlayer, makeCoopRoomSnapshot, makeSpireReward,
  makeSpireShop, MockCoopClient, noop, spireCampfireProps, spireEventProps, spireRewardProps, spireShopProps,
} from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterText());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('text'));

const txt = (node: unknown) => collectText(node, { a11y: false });
const mount = (ui: React.ReactElement) => render(wrap(ui));

describe('Starfall Summit Bug Fixes (BUG-SP-01..BUG-SP-14)', () => {
  it('[BUG-SP-01] preserves legitimate standalone Lv 2-4 unheld shop weapons across reconcile & locked carryovers while resetting stale upgrade offers', () => {
    const run = enterSpireNode(createSpireRun('Orange Tabby', 0, 1122), 'shop', {
      act: 2, coins: 500, weapons: ['flint-spark'], weaponLevels: { 'flint-spark': 2 },
    });
    const legitLv3Price = standaloneWeaponShopPrice('war-drum', 3, 1.12, false);
    const withBothOffers: SpireRun = {
      ...run,
      shop: {
        ...run.shop!,
        weapons: [
          { weaponId: 'war-drum', level: 3, price: legitLv3Price, onSale: false, sold: false, locked: true, isUpgradeOffer: false },
          { weaponId: 'blast-powder', level: 4, price: 52, onSale: false, sold: false, locked: true, isUpgradeOffer: true },
        ],
      },
    };

    const reconciled = reconcileShopOffersWithRun(withBothOffers);
    expect(reconciled.shop!.weapons[0]).toMatchObject({ level: 3, price: legitLv3Price, locked: true });
    expect(reconciled.shop!.weapons[1]).toMatchObject({ level: 1, locked: false });
    expect(shopBuyUpgrade(withBothOffers, 0).shop!.weapons[0]).toMatchObject({ level: 3, locked: true });
    expect(buildShopState(run, createRng(99), 0, { weapons: [withBothOffers.shop!.weapons[0]], upgrades: [] }).weapons.find(w => w.weaponId === 'war-drum')).toMatchObject({ level: 3, locked: true });
  });

  it('[BUG-SP-02] prevents cursed_anvil:superforge soft-lock on maxed Lv 5 belt & rejects invalid/empty weapon forge', () => {
    const base = createSpireRun('Orange Tabby', 0, 2233);
    const heldId = base.weapons[0];
    const maxedEventRun = enterSpireNode(base, 'event', { hearts: 4, weaponLevels: { [heldId]: MAX_WEAPON_LEVEL } }, { eventId: 'cursed_anvil' });

    const emptyBeltRun = { ...maxedEventRun, weapons: [], weaponLevels: {} };
    expect(chooseEventOption(emptyBeltRun, 'superforge')).toBe(emptyBeltRun);

    const chosen = chooseEventOption(maxedEventRun, 'superforge');
    expect(chosen.event?.pendingForge).toBe(true);
    expect(resolveEventPendingForge(chosen, 'nonexistent-weapon')).toBe(chosen);

    const onPickForge = jest.fn();
    fireEvent.press(mount(<SpireEvent {...spireEventProps(chosen, chosen.event!, { onPickForge })} />).getByTestId(`spire-event-forge-${heldId}`));
    expect(onPickForge).toHaveBeenCalledWith(heldId);

    const resolved = resolveEventPendingForge(chosen, heldId);
    expect(resolved.event?.pendingForge).toBeUndefined();
    expect(resolved.weaponStarforge?.[heldId]).toBe(2);
    expect(resolved.event?.outcomeText).toContain('Starforged');
  });

  it('[BUG-SP-03] refreshes orphaned Elite evolution options when swapping out a weapon in claimRewardWeapon', () => {
    const sixWeapons = ['blast-powder', 'flint-spark', 'war-drum', 'snowball', 'long-fuse', 'twin-seed'];
    const run: SpireRun = {
      ...createSpireRun('Orange Tabby', 0, 3344), phase: 'reward', weapons: sixWeapons,
      weaponLevels: Object.fromEntries(sixWeapons.map(id => [id, 2])), unlockedEvolutions: [],
      reward: makeSpireReward({
        nodeKind: 'elite', foeName: 'Bully Boar', coinsEarned: 80, dpm: 500, biggestHit: 50, parries: 1,
        weaponOptions: [{ weaponId: 'prismatic-ray', level: 2 }],
        evolutionOptions: evolutionsForWeapon('blast-powder').map(e => e.id).slice(0, 3), evolutionClaimed: false,
      }),
    };
    const afterSwap = claimRewardWeapon(run, 0, 'blast-powder');
    expect(afterSwap.weapons).not.toContain('blast-powder');
    expect(afterSwap.weapons).toContain('prismatic-ray');
    const newEvoOptions = afterSwap.reward!.evolutionOptions!;
    expect(newEvoOptions).toHaveLength(3);
    for (const evoId of newEvoOptions) expect(afterSwap.weapons).toContain(getWeaponEvolution(evoId)!.weaponId);

    const afterEvo = claimRewardEvolution(afterSwap, newEvoOptions[0]);
    expect(afterEvo.reward?.evolutionClaimed).toBe(true);
    expect(afterEvo.unlockedEvolutions).toContain(newEvoOptions[0]);
  });

  it('[BUG-SP-04] makes Starforge past Lv 5 reachable in both SpireShop and SpireCampfire UI', () => {
    const base = createSpireRun('Orange Tabby', 0, 4455);
    const heldId = base.weapons[0];
    const maxedShopRun: SpireRun = { ...base, coins: 300, phase: 'shop', weaponLevels: { [heldId]: MAX_WEAPON_LEVEL }, shop: makeSpireShop() };

    const onShopForge = jest.fn();
    const shopView = mount(<SpireShop {...spireShopProps(maxedShopRun, { onForgeWeapon: onShopForge })} />);
    const toggleBtn = shopView.getByTestId('spire-shop-forge-toggle');
    expect(toggleBtn.props.accessibilityState?.disabled).not.toBe(true);
    fireEvent.press(toggleBtn);
    fireEvent.press(shopView.getByTestId(`spire-shop-forge-${heldId}`));
    expect(onShopForge).toHaveBeenCalledWith(heldId);
    expect(shopForgeWeapon(maxedShopRun, heldId).weaponStarforge?.[heldId]).toBe(1);

    const maxedCampRun: SpireRun = { ...base, phase: 'campfire', weaponLevels: { [heldId]: MAX_WEAPON_LEVEL }, campfire: { healAmount: 2, resolved: false } };
    const onCampForge = jest.fn();
    const campView = mount(<SpireCampfire {...spireCampfireProps(maxedCampRun, { onForge: onCampForge })} />);
    const campForgeOpen = campView.getByTestId('spire-campfire-forge-open');
    expect(campForgeOpen.props.accessibilityState?.disabled).not.toBe(true);
    fireEvent.press(campForgeOpen);
    fireEvent.press(campView.getByTestId(`spire-campfire-forge-${heldId}`));
    expect(onCampForge).toHaveBeenCalledWith(heldId);
    expect(campfireForge(maxedCampRun, heldId).weaponStarforge?.[heldId]).toBe(1);

    const duoStarforged = applyCoopCampfireDuoForge(maxedCampRun, heldId, 'Partner')!;
    expect(duoStarforged).not.toBeNull();
    expect(duoStarforged.run.campfire?.resolved).toBe(true);
    expect(duoStarforged.run.weaponStarforge?.[heldId]).toBe(1);
    expect(duoStarforged.starforgeStacks).toBe(1);
    expect(duoStarforged.run.campfire?.outcomeText).toContain('Duo Starforged');

    const onDuoForge = jest.fn();
    const coopCampView = mount(<SpireCampfire {...spireCampfireProps(maxedCampRun, {
      coopCampfire: { allyName: 'Partner', allyFighter: 'Corgi', allyHearts: 4, allyMaxHearts: 5, allyConnected: true, allyHealAmount: 2, localReady: false, allyReady: false, onHealAlly: noop, onDuoForge },
    })} />);
    fireEvent.press(coopCampView.getByTestId('spire-campfire-duo-forge-open'));
    fireEvent.press(coopCampView.getByTestId(`spire-campfire-duo-forge-${heldId}`));
    expect(onDuoForge).toHaveBeenCalledWith(heldId);
  });

  it('[BUG-SP-05] enforces run.unlockedEvolutions in SpireBeltBar even when unlockedEvolutionIds prop is omitted', () => {
    const fresh = createSpireRun('Corgi', 0, 5566);
    expect(fresh.unlockedEvolutions).toEqual([]);
    const wId = fresh.weapons[0];
    const beltView = mount(<SpireBeltBar run={fresh} testIDPrefix="belt-lock" />);
    fireEvent.press(beltView.getByTestId(`belt-lock-weapon-${wId}`));
    expect(beltView.getByTestId(`evo-summit-locked-${wId}`)).toBeTruthy();
  });

  it('[BUG-SP-06] fixes reconstructCoopRunFromSnapshot: 0-heart reconnect stays 0, Act 2+ preserves seenEvents/seenEnemies, targetNode stays visited', () => {
    const seenEvents = ['starfall_shrine', 'cursed_anvil'];
    const seenEnemies = ['Lazy Sloth', 'Wild Goose'];
    const expectedAct2Map = generateActMap(2, 7777, 0, seenEvents, seenEnemies);
    const deepNode = expectedAct2Map.nodes.find(n => n.row === 3)!;
    const p1Base = makeCoopPlayer({ playerId: 'p1', name: 'Host', role: 'host', fighter: 'Orange Tabby', ready: true, hearts: 0 });
    const p2Base = makeCoopPlayer({ playerId: 'p2', name: 'Ally', fighter: 'Corgi', ready: true, hearts: 4 });
    const snap = makeCoopRoomSnapshot({ code: 'AB12', seq: 10, seed: 7777, phase: 'map', act: 2, floor: 13, currentNodeId: deepNode.id, players: [p1Base, p2Base] });

    const reconstructedNoBuild = reconstructCoopRunFromSnapshot(snap, p1Base);
    expect(reconstructedNoBuild.hearts).toBe(0);
    expect(reconstructedNoBuild.map.nodes.find(n => n.id === deepNode.id)?.visited).toBe(true);

    const p1WithBuild = {
      ...p1Base,
      build: {
        fighter: 'Orange Tabby' as const, weapons: ['blast-powder'], weaponLevels: { 'blast-powder': 3 },
        upgrades: {}, skillNodes: [], coins: 120, hearts: 0, maxHearts: 5, extraEvolutionDurationMs: 0, seenEvents, seenEnemies,
      },
    };
    const reconstructedAct2 = reconstructCoopRunFromSnapshot({ ...snap, players: [p1WithBuild, p2Base] }, p1WithBuild);
    expect(reconstructedAct2.map.nodes.map(n => ({ id: n.id, kind: n.kind, eventId: n.eventId }))).toEqual(
      expectedAct2Map.nodes.map(n => ({ id: n.id, kind: n.kind, eventId: n.eventId })),
    );
    expect(reconstructedAct2.map.nodes.find(n => n.id === deepNode.id)?.visited).toBe(true);
  });

  it('[BUG-SP-07] blocks rapid double-tap Co-Op shop heal gifts & sends human-readable weapon names on weapon gift', async () => {
    const base = createSpireRun('Orange Tabby', 0, 6677);
    const shopNode = base.map.nodes.find(n => n.kind === 'shop')!;
    const shopRun = enterSpireNode(base, shopNode, { coins: 400, coopPartySize: 2, coopRoomCode: 'CD34' });
    const expectedWeaponName = getArmoryWeapon(shopRun.shop!.weapons[0].weaponId)?.name ?? shopRun.shop!.weapons[0].weaponId;

    const client = new MockCoopClient({ playerId: 'p1', defaultCode: 'CD34', initialStatus: 'connected' });
    let latestHook: ReturnType<typeof useCoopSummit> | null = null;
    const Probe: React.FC = () => {
      latestHook = useCoopSummit({ selectedFighter: 'Orange Tabby', ascension: 0, seed: 6677, run: shopRun, inSetup: false, onSetCoopRun: noop, clientFactory: () => client });
      return null;
    };
    render(<Probe />);
    await act(async () => {
      latestHook!.joinRoom('CD34');
      client.emitSnapshot(makeCoopRoomSnapshot({
        code: 'CD34', seq: 5, seed: 6677, phase: 'shop', floor: shopRun.floor, currentNodeId: shopNode.id,
        players: [
          makeCoopPlayer({ playerId: 'p1', name: 'Host', role: 'host', fighter: 'Orange Tabby', ready: true }),
          makeCoopPlayer({ playerId: 'p2', name: 'Partner', fighter: 'Corgi', ready: true, hearts: 2 }),
        ],
      }));
    });
    await waitFor(() => expect(latestHook?.shopConfig).toBeDefined());

    act(() => { latestHook!.shopConfig!.onGiftHealToAlly('p2'); latestHook!.shopConfig!.onGiftHealToAlly('p2'); });
    const getGifts = () => client.sendGift.mock.calls.map(c => (c as unknown[])[1] as { shopGift?: { giftType?: string; label?: string } });
    expect(getGifts().filter(g => g?.shopGift?.giftType === 'heal')).toHaveLength(1);

    act(() => { latestHook!.shopConfig!.onGiftWeaponToAlly(0, 'p2'); });
    expect(getGifts().find(g => g?.shopGift?.giftType === 'weapon')?.shopGift?.label).toBe(expectedWeaponName);
  });

  it('[BUG-SP-08] shows "All climbers ready! Waiting for Host" to ready Guests in SpireCoopLobby', () => {
    const view = mount(<SpireCoopLobby {...coopLobbyProps({
      roomCode: 'EF56', errorMessage: null, isHost: false, selectedFighter: 'Corgi', maxSelectableAsc: 3,
      localPlayer: makeCoopPlayer({ playerId: 'p2', name: 'Guest', role: 'guest', fighter: 'Corgi', ready: true }),
      allyPlayer: makeCoopPlayer({ playerId: 'p1', name: 'Host', role: 'host', fighter: 'Orange Tabby', ready: true }),
    })} />);
    const text = txt(view.toJSON());
    expect(text).toContain('All 2 climbers ready! Waiting for Host to launch');
    expect(text).not.toContain('tap Ready Up when set');
  });

  it('[BUG-SP-09] deduplicates repeated victory recording in recordSpireRunEnd so duplicate Co-Op snapshots never double-count wins', () => {
    resetSpireStorage();
    const run: SpireRun = { ...createSpireRun('Orange Tabby', 0, 7070), phase: 'victory', floor: 9 };
    const first = recordSpireRunEnd(run, true);
    expect(first).toMatchObject({ victories: 1, totalRuns: 1 });
    expect(first.fighterWins['Orange Tabby']).toBe(1);

    const second = recordSpireRunEnd(run, true);
    expect(second).toMatchObject({ victories: 1, totalRuns: 1 });
    expect(second.fighterWins['Orange Tabby']).toBe(1);
    expect(loadSpireMeta().victories).toBe(1);
    expect(recordSpireRunEnd({ ...run, endless: true, floor: 15, phase: 'defeat' }, false)).toMatchObject({ totalRuns: 1, victories: 1, bestEndlessFloor: 15 });
    resetSpireStorage();
  });

  it('[BUG-SP-10] displays Permanent (never stale countdown Overdrive) for permanent Elite evolutions in SpireRewardScreen', () => {
    const run = createSpireRun('Orange Tabby', 0, 7788);
    const [evoA] = evolutionsForWeapon(run.weapons[0]);
    const view = mount(<SpireRewardScreen {...spireRewardProps(run, makeSpireReward({
      nodeKind: 'elite', foeName: 'Bully Boar', coinsEarned: 80, dpm: 500, biggestHit: 50, parries: 1,
      weaponClaimed: true, evolutionOptions: [evoA.id], evolutionClaimed: false,
    }))} />);
    fireEvent.press(view.getByTestId('spire-reward-next-stage'));
    const text = txt(view.getByTestId('spire-evo-pick-0'));
    expect(text).toContain('Permanent');
    expect(text).not.toContain('Overdrive');
  });

  it('[BUG-SP-11] blocks locking already-maxed Lv 5 weapons in shopToggleLock & hides lock button in SpireShop', () => {
    const base = createSpireRun('Orange Tabby', 0, 8899);
    const heldId = base.weapons[0];
    const maxedRun: SpireRun = {
      ...base, phase: 'shop', weaponLevels: { [heldId]: MAX_WEAPON_LEVEL },
      shop: makeSpireShop({
        weapons: [
          { weaponId: heldId, level: MAX_WEAPON_LEVEL, price: 52, sold: false, locked: false },
          { weaponId: 'war-drum', level: 1, price: 70, sold: false, locked: false },
        ],
      }),
    };
    expect(shopToggleLock(maxedRun, 'weapon', 0)).toBe(maxedRun);
    expect(shopToggleLock(maxedRun, 'weapon', 1).shop!.weapons[1].locked).toBe(true);

    const view = mount(<SpireShop {...spireShopProps(maxedRun, { onToggleLock: noop })} />);
    expect(view.queryByTestId('spire-shop-lock-weapon-0')).toBeNull();
    expect(view.getByTestId('spire-shop-lock-weapon-1')).toBeTruthy();
  });

  it('[BUG-SP-12] shows effective loadout timer (with Hourglass) & accurate Summit Victory spoils in SpireEncounterPreview', () => {
    const base = createSpireRun('Orange Tabby', 0, 9900);
    const enc = base.map.nodes.find(n => n.kind === 'boss')!.encounter!;
    const runWithHourglass: SpireRun = { ...base, act: 1, endless: false, upgrades: { ...base.upgrades, hourglass: 3 } };
    const effectiveTimer = spireEncounterLoadout(runWithHourglass, enc).timer!;
    expect(effectiveTimer).toBeGreaterThan(enc.timer);

    const text = txt(mount(<SpireEncounterPreview run={runWithHourglass} encounter={enc} onFight={noop} onInspectBuild={noop} />).toJSON());
    expect(text).toContain(`${Math.floor(effectiveTimer / 60)}:${String(effectiveTimer % 60).padStart(2, '0')}`);
    expect(text).toContain('Summit Victory');
    expect(text).not.toContain('Weapon Draft');
    expect(text).not.toContain('Skill Draft');
  });

  it('[BUG-SP-13] shows clamped upgrade badges (never downgrade LV 4 -> 2) in SpireEvent and SpireTreasure', () => {
    const base = createSpireRun('Orange Tabby', 0, 1212);
    const heldId = base.weapons[0];
    const highLvRun = { ...base, weaponLevels: { [heldId]: 4 } };

    const evText = txt(mount(<SpireEvent {...spireEventProps(highLvRun, {
      eventId: 'starfall_shrine', resolved: true, outcomeTitle: 'Draft', outcomeText: 'Pick a weapon.',
      pendingWeaponOptions: [{ weaponId: heldId, level: 2 }],
    })} />).toJSON());
    expect(evText).toContain('LV 4 → 5');
    expect(evText).not.toContain('LV 4 → 2');

    const trText = txt(mount(<SpireTreasure run={highLvRun} treasure={{ coins: 120, weaponOffer: { weaponId: heldId, level: 2 }, claimed: false }} onClaim={noop} onLeave={noop} />).toJSON());
    expect(trText).toContain('LV 4 → 5');
    expect(trText).not.toContain('LV 4 → 2');
  });

  it('[BUG-SP-14] SpireCrossfadeSwap cancels pending exit timer on non-instant path when swapKey flips A -> B -> A', () => {
    jest.useFakeTimers();
    try {
      const swap = (k: string) => <SpireCrossfadeSwap swapKey={k} instant={false}><Text testID="swap-content">{`Content ${k}`}</Text></SpireCrossfadeSwap>;
      const view = render(swap('A'));
      expect(view.getByTestId('swap-content').props.children).toBe('Content A');
      view.rerender(swap('B'));
      expect(view.getByTestId('swap-content').props.children).toBe('Content A');
      view.rerender(swap('A'));
      act(() => { jest.advanceTimersByTime(1000); });
      expect(view.getByTestId('swap-content').props.children).toBe('Content A');
      view.rerender(swap('C'));
      expect(view.getByTestId('swap-content').props.children).toBe('Content A');
      act(() => { jest.advanceTimersByTime(1000); });
      expect(view.getByTestId('swap-content').props.children).toBe('Content C');
    } finally { jest.useRealTimers(); }
  });

  it('[BUG-SP-24] catalyst_surge Daily Mutator grants live +1 Evolution Lab tier (evolution_lab: 2) for permanent evolutions', () => {
    expect(createSpireRun('Orange Tabby', 0, 4242).upgrades.evolution_lab).toBe(1);
    const surge = createSpireRun('Orange Tabby', 0, 4242, { daily: { dateKey: '2026-11-26', mutatorId: 'catalyst_surge' } });
    expect(surge.upgrades.evolution_lab).toBe(2);
    expect([surge.extraEvolutionDurationMs, surge.extraEvolutionChargeBonus]).toEqual([6000, 0]);
  });

  it('[ONBOARDING-CHROME] SettingsSheet toggles Guided Spotlights and Notification uses readable 2600ms timing without forced uppercase', () => {
    try {
      const settingsView = mount(<SpotlightProvider><SettingsSheet visible onClose={noop} /></SpotlightProvider>);
      fireEvent.press(settingsView.getByTestId('options-spotlight-guides-toggle'));
      expect(SpotlightStorage.isDisabled()).toBe(true);
      fireEvent.press(settingsView.getByTestId('options-spotlight-guides-toggle'));
      expect(SpotlightStorage.isDisabled()).toBe(false);
      settingsView.unmount();

      jest.useFakeTimers();
      try {
        const onClose = jest.fn();
        const notifView = render(<Notification message="Colors: 2 orange + 1 blue" type="info" onClose={onClose} />);
        act(() => { jest.advanceTimersByTime(1000); });
        expect(onClose).not.toHaveBeenCalled();
        const msgNode = notifView.getByText('Colors: 2 orange + 1 blue');
        const msgStyle = Array.isArray(msgNode.props.style) ? Object.assign({}, ...msgNode.props.style.filter(Boolean)) : msgNode.props.style;
        expect(msgStyle.textTransform).toBeUndefined();
        act(() => { jest.advanceTimersByTime(2200); });
        expect(onClose).toHaveBeenCalledTimes(1);
        notifView.unmount();
      } finally { jest.useRealTimers(); }
    } finally {
      SpotlightStorage.resetAll();
      resetSpireStorage();
    }
  });

  it('[BUG-SP-25] clearRecordedSpireRunOutcomes allows Daily Climb / shared-seed replays to record improved outcomes while keeping duplicate saves deduped', () => {
    resetSpireStorage();
    try {
      const dailyOpts = { daily: { dateKey: '2026-12-15', mutatorId: 'catalyst_surge' as const } };
      const attempt1 = createSpireRun('Orange Tabby', 0, 7777, dailyOpts);
      recordSpireRunEnd(attempt1, false);
      const afterLoss = loadSpireMeta();
      expect(afterLoss.totalRuns).toBe(1);
      // Duplicate save of same finished attempt stays deduped
      recordSpireRunEnd(attempt1, false);
      expect(loadSpireMeta().totalRuns).toBe(1);

      // Starting Attempt 2 on the same deterministic Daily ID clears stale dedup keys
      clearRecordedSpireRunOutcomes(attempt1.id);
      const attempt2: SpireRun = {
        ...createSpireRun('Orange Tabby', 0, 7777, dailyOpts),
        stats: { ...attempt1.stats, floorsCleared: 10, totalDamage: 500_000, peakDpm: 120_000 },
      };
      recordSpireRunEnd(attempt2, true);
      const afterWin = loadSpireMeta();
      expect(afterWin.totalRuns).toBe(2);
      expect(afterWin.victories).toBe(1);
      expect(afterWin.completedDailyDates).toContain('2026-12-15');
    } finally {
      resetSpireStorage();
    }
  });

  it('[BUG-SP-26] Co-Op weapon gift Starforges maxed Lv 5 weapons, and SpireShop Gift Mode shows floored safe price & guards maxed upgrade offers', () => {
    const base = createSpireRun('Orange Tabby', 0, 5151);
    const heldId = base.weapons[0];
    const maxedReceiver: SpireRun = {
      ...base,
      weaponLevels: { ...base.weaponLevels, [heldId]: MAX_WEAPON_LEVEL },
    };
    const received = applyCoopReceivedWeaponGift(maxedReceiver, heldId, 1);
    expect(received.applied).toBe('starforged');
    expect(received.run.weaponStarforge?.[heldId]).toBe(1);

    const lowPriceOffer = { weaponId: 'war-drum', level: 1, price: 5, sold: false, locked: false, onSale: true };
    const maxedUpgradeOffer = { weaponId: heldId, level: MAX_WEAPON_LEVEL, price: 52, sold: false, locked: false, isUpgradeOffer: true };
    const quote = coopShopGiftWeaponCost(maxedReceiver, lowPriceOffer);
    expect(quote).not.toBeNull();
    expect(quote!.cost).toBeGreaterThan(lowPriceOffer.price);
    expect(coopShopGiftWeaponCost(maxedReceiver, maxedUpgradeOffer)).toBeNull();

    const shopRun: SpireRun = {
      ...maxedReceiver, phase: 'shop', coins: 300,
      shop: makeSpireShop({ weapons: [lowPriceOffer, maxedUpgradeOffer] }),
    };
    const view = mount(
      <SpireShop
        {...spireShopProps(shopRun, {
          coopShop: {
            allyName: 'Fox', allyFighter: 'Sly Fox', allyHearts: 5, allyMaxHearts: 5, allyConnected: true,
            localReady: false, allyReady: false, giftHealCost: 45, giftHealAmount: 2, giftedHeal: false,
            onGiftHealToAlly: noop, onGiftWeaponToAlly: noop,
          },
        })}
      />,
    );
    fireEvent.press(view.getByTestId('spire-shop-gift-toggle'));
    expect(txt(view.getByTestId('spire-shop-gift-weapon-0'))).toContain(String(quote!.cost));
    expect(txt(view.getByTestId('spire-shop-gift-weapon-1'))).toContain('MAX');
    expect(view.getByTestId('spire-shop-gift-weapon-1').props.accessibilityState?.disabled).toBe(true);
  });

  it('[BUG-SP-27] useCoopSummit preserves coins & campfire state when sendGift fails and re-syncs build upon reconnect', async () => {
    const client = new MockCoopClient({ playerId: 'p1', initialStatus: 'connected' });
    const base = createSpireRun('Orange Tabby', 0, 6262);
    const shopRun: SpireRun = {
      ...enterSpireNode(base, 'shop'),
      coopRoomCode: 'FOX7', coopPartySize: 2, coins: 200,
    };
    let latestRun: SpireRun | null = shopRun;
    let hookRef: ReturnType<typeof useCoopSummit> | null = null;
    const Harness: React.FC<{ run: SpireRun | null }> = ({ run }) => {
      hookRef = useCoopSummit({
        selectedFighter: 'Orange Tabby', ascension: 0, seed: 6262, run, inSetup: false,
        onSetCoopRun: next => { latestRun = next; }, clientFactory: () => client,
      });
      return null;
    };
    const view = render(<Harness run={shopRun} />);
    await act(async () => { await hookRef!.createRoom(); });
    act(() => client.emitSnapshot(makeCoopRoomSnapshot({
      code: 'FOX7', phase: 'shop', seed: 6262,
      players: [
        makeCoopPlayer({ playerId: 'p1', role: 'host', fighter: 'Orange Tabby' }),
        makeCoopPlayer({ playerId: 'p2', role: 'guest', fighter: 'Sly Fox', hearts: 2, maxHearts: 5 }),
      ],
    })));

    // sendGift returns false -> coins must NOT be deducted
    client.sendGift.mockReturnValueOnce(false);
    act(() => hookRef!.shopConfig?.onGiftHealToAlly('p2'));
    expect(latestRun?.coins).toBe(200);
    expect(hookRef!.notice).toMatch(/Reconnect/i);

    // Build sync failed while disconnected -> must retry once status returns to 'connected'
    client.syncPlayerState.mockReturnValueOnce(false);
    const updatedRun: SpireRun = { ...shopRun, coins: 250 };
    view.rerender(<Harness run={updatedRun} />);
    const callsBeforeReconnect = client.syncPlayerState.mock.calls.length;
    client.syncPlayerState.mockReturnValue(true);
    act(() => client.emitStatus('reconnecting'));
    act(() => client.emitStatus('connected'));
    expect(client.syncPlayerState.mock.calls.length).toBeGreaterThan(callsBeforeReconnect);
    view.unmount();
  });

  it('[BUG-SP-28] prism_obelisk display copy notes Board-Slot Power, Endgame numbers format compactly, and Campfire Duo Forge disables when ally is offline', () => {
    const obelisk = formatSpireEventDisplay(getSpireEvent('prism_obelisk')!);
    expect(obelisk.options.find(o => o.id === 'prism_shard')?.detail).toContain('Board-Slot Power');

    const bigComp = makeCoopComparison({
      players: [
        { playerId: 'p1', name: 'Nathan', fighter: 'Corgi', isLocal: true, totalDamage: 27_000_000, sets: 20, color: '#F5B800' },
        { playerId: 'p2', name: 'Partner', fighter: 'Axolotl', isLocal: false, totalDamage: 14_000_000, sets: 15, color: '#16AA98' },
      ],
      points: [
        { tMs: 0, label: '0:00', byPlayer: { p1: 0, p2: 0 } },
        { tMs: 60_000, label: '1:00', byPlayer: { p1: 27_000_000, p2: 14_000_000 } },
      ],
    });
    const compText = txt(mount(<CoopDamageComparisonCard comparison={bigComp} />).toJSON());
    expect(compText).toContain('30.2M');
    expect(compText).not.toContain('30240k');

    const rewardView = mount(<SpireRewardScreen {...spireRewardProps(createSpireRun('Orange Tabby', 0, 7070), makeSpireReward({ dpm: 2_450_000, biggestHit: 540_000 }))} />);
    const rewText = txt(rewardView.toJSON());
    expect(rewText).toContain('2.5M');
    expect(rewText).toContain('540K');

    const campRun = enterSpireNode(createSpireRun('Orange Tabby', 0, 7071), 'campfire');
    const campView = mount(
      <SpireCampfire
        {...spireCampfireProps(campRun, {
          coopCampfire: {
            allyName: 'Fox', allyFighter: 'Sly Fox', allyHearts: 4, allyMaxHearts: 5, allyConnected: true,
            localReady: false, allyReady: false, allyHealAmount: 2, onHealAlly: noop, onDuoForge: noop,
          },
        })}
      />,
    );
    fireEvent.press(campView.getByTestId('spire-campfire-duo-forge-open'));
    // Ally drops offline while picker is open
    campView.rerender(wrap(
      <SpireCampfire
        {...spireCampfireProps(campRun, {
          coopCampfire: {
            allyName: 'Fox', allyFighter: 'Sly Fox', allyHearts: 4, allyMaxHearts: 5, allyConnected: false,
            localReady: false, allyReady: false, allyHealAmount: 2, onHealAlly: noop, onDuoForge: noop,
          },
        })}
      />,
    ));
    expect(campView.getByTestId(`spire-campfire-duo-forge-${campRun.weapons[0]}`).props.accessibilityState?.disabled).toBe(true);
  });

  it('[BUG-SP-29..32] replaces retired Evolution duration in Mystery Events, fixes Magnet Marks copy, labels Shop HOLD buttons, hides idle OFFLINE badge & duck icon, and spells out Floor in SpireHeader', () => {
    // BUG-SP-29: Zero Summit Mystery Events offer retired "+Xs Evolution duration"
    for (const ev of SPIRE_EVENTS) {
      const formatted = formatSpireEventDisplay(ev);
      for (const opt of formatted.options) {
        expect(opt.detail).not.toMatch(/\+\d+s\s+Evolution\s+duration/i);
      }
    }
    const prismRun = enterSpireNode(createSpireRun('Orange Tabby', 0, 24), 'event', {}, { eventId: 'prism_obelisk' });
    const afterPrism = chooseEventOption(prismRun, 'prism_shard');
    expect(afterPrism.upgrades.evolution_lab).toBe((prismRun.upgrades.evolution_lab ?? 0) + 1);
    expect(afterPrism.summitSlotPower).toBe((prismRun.summitSlotPower ?? 0) + 1);
    expect(afterPrism.extraEvolutionDurationMs).toBe(0);
    expect(afterPrism.event?.outcomeText).not.toMatch(/evolution duration|\+\ds/i);

    // BUG-SP-30: Crafty Platypus starter tagline uses canonical "Magnet Marks"
    expect(STARTER_KITS['Crafty Platypus'].tagline).toContain('Magnet Marks');
    expect(STARTER_KITS['Crafty Platypus'].tagline).not.toContain('Marker Marks');

    // BUG-SP-31: Co-Op Lobby hides alarming OFFLINE badge while idle, uses non-duck people craft icon, and keeps non-breaking heart copy
    const idleLobby = mount(<SpireCoopLobby {...coopLobbyProps({ roomCode: null, connectionState: 'idle' })} />);
    expect(idleLobby.queryByTestId('coop-connection-status')).toBeNull();
    expect(txt(idleLobby.toJSON())).not.toContain('OFFLINE');
    expect(txt(idleLobby.toJSON())).not.toContain('lorc/two-shadows');
    expect(txt(idleLobby.toJSON())).toContain('return at 1\u00A0♥!');
    idleLobby.unmount();

    const connectedLobby = mount(<SpireCoopLobby {...coopLobbyProps({ roomCode: 'FOX7', connectionState: 'connected' })} />);
    expect(txt(connectedLobby.getByTestId('coop-connection-status'))).toContain('CONNECTED');
    connectedLobby.unmount();

    // BUG-SP-32: SpireShop labels lock buttons HOLD/HELD, uses HELD badge (never LOCKED), and SpireHeader shows Start on Floor 0
    const shopRun = enterSpireNode(createSpireRun('Orange Tabby', 0, 24), 'shop', { coins: 300 });
    const heldShopRun = shopToggleLock(shopRun, 'weapon', 0);
    const shopView = mount(<SpireShop {...spireShopProps(heldShopRun, { onToggleLock: noop })} />);
    const shopFullText = txt(shopView.toJSON());
    expect(txt(shopView.getByTestId('spire-shop-lock-weapon-0'))).toContain('HELD');
    expect(txt(shopView.getByTestId('spire-shop-lock-count'))).toContain('Held 1/2');
    expect(shopFullText).toContain('HELD');
    expect(shopFullText).not.toContain('LOCKED');
    shopView.unmount();

    const headerStartView = mount(<SpireHeader run={createSpireRun('Orange Tabby', 0, 24)} onOpenBuild={noop} />);
    const headerStartText = txt(headerStartView.toJSON());
    expect(headerStartText).toContain('Act 1 · Start');
    expect(headerStartText).not.toContain('Act 1 · Floor 0');
    expect(headerStartText).not.toContain('Act 1 · F0');
    headerStartView.unmount();

    const headerFloor1View = mount(<SpireHeader run={{ ...createSpireRun('Orange Tabby', 0, 24), floor: 1 }} onOpenBuild={noop} />);
    expect(txt(headerFloor1View.toJSON())).toContain('Act 1 · Floor 1');
    headerFloor1View.unmount();

    // BUG-SP-33: Campfire Forge renders UPGRADE REWARDS once per weapon (no duplicate box inside WeaponExplainer)
    const forgeRun = { ...createSpireRun('Orange Tabby', 0, 24), weapons: ['blast-powder'], weaponLevels: { 'blast-powder': 2 } };
    const forgeView = mount(<SpireCampfire {...spireCampfireProps(forgeRun)} />);
    fireEvent.press(forgeView.getByTestId('spire-campfire-forge-open'));
    const forgeText = txt(forgeView.toJSON());
    expect(forgeText.match(/UPGRADE REWARDS/g)?.length).toBe(1);
    forgeView.unmount();

    // BUG-SP-34: Sleepy Sloth uses canonical Slow Stretch tagline and Summit events spell out Evolutions (never "Evos")
    expect(STARTER_KITS['Sleepy Sloth'].tagline).toContain('Slow Stretch');
    expect(STARTER_KITS['Sleepy Sloth'].tagline).not.toMatch(/Coiled ambush/i);
    for (const ev of SPIRE_EVENTS) {
      const disp = formatSpireEventDisplay(ev);
      for (const opt of disp.options) {
        expect(opt.detail).not.toMatch(/\bEvos\b/);
      }
    }

    // BUG-SP-35: useCoopSummit.joinRoom passes joinOnly=true, keeps roomCode null on ROOM_NOT_FOUND, allows immediate retry on valid room, and SpireCoopLobby accepts pasted whitespace/lowercase codes
    const pasteLobby = mount(<SpireCoopLobby {...coopLobbyProps({ roomCode: null, connectionState: 'idle' })} />);
    const joinInput = pasteLobby.getByTestId('coop-join-input');
    expect(joinInput.props.maxLength).toBeUndefined();
    fireEvent.changeText(joinInput, '  fox-7 ');
    expect(pasteLobby.getByTestId('coop-join-input').props.value).toBe('FOX7');
    pasteLobby.unmount();

    const retryClients: MockCoopClient[] = [];
    let joinHook!: ReturnType<typeof useCoopSummit>;
    const JoinProbe: React.FC = () => {
      joinHook = useCoopSummit({
        selectedFighter: 'Orange Tabby', ascension: 0, seed: 24, run: null, inSetup: true,
        onSetCoopRun: noop,
        clientFactory: opts => {
          const c = new MockCoopClient({ playerId: opts?.playerId ?? 'p_typo', defaultCode: 'ZZZZ' });
          retryClients.push(c);
          return c;
        },
      });
      return null;
    };
    const joinView = render(<JoinProbe />);
    act(() => { joinHook.joinRoom(' zzzz '); });
    expect(retryClients[0].connect).toHaveBeenCalledWith('ZZZZ', expect.objectContaining({ joinOnly: true }));
    expect(joinHook.roomCode).toBeNull();
    act(() => { retryClients[0].emitError({ code: 'ROOM_NOT_FOUND', message: 'Room ZZZZ not found. Double-check the 4-character code or create a new room.' }); });
    expect(joinHook.roomCode).toBeNull();
    expect(joinHook.errorMessage).toContain('Room ZZZZ not found');
    act(() => { joinHook.joinRoom('fox7'); });
    expect(retryClients[1].connect).toHaveBeenCalledWith('FOX7', expect.objectContaining({ joinOnly: true }));
    act(() => { retryClients[1].emitSnapshot(makeCoopRoomSnapshot({ code: 'FOX7' })); });
    expect(joinHook.roomCode).toBe('FOX7');
    expect(joinHook.errorMessage).toBeNull();
    joinView.unmount();
  });
});
