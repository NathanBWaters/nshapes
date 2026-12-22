/**
 * Starfall Summit — unit, map integrity, uniqueness invariants, event coverage, UI reuse, and persistence tests.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { FIGHTERS } from '@/adventure/data/fighters';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getUpgrade } from '@/adventure/data/upgrades';
import { loadAdventureSave, writeAdventureSave } from '@/adventure/save';
import { createNewSave } from '@/adventure/progress';
import { SUMMIT_MAP_ROWS, generateActMap, reachableNodeIds } from '@/spire/engine/mapGen';
import { SPIRE_EVENTS } from '@/spire/data/events';
import {
  ACT_LEVEL_POOLS, SPIRE_WEAPON_POOL, STARTER_KITS, SUMMIT_ALPINE_REGION_NAMES,
  actThemeFor, canonicalLevelEnemyName, generateSpireEncounter,
} from '@/spire/data/encounters';
import { ASCENSION_DESCRIPTIONS } from '@/spire/data/ascensions';
import { buildSummitRecap } from '@/spire/engine/summitRecap';
import { formatSpireShareCard } from '@/spire/engine/share';
import { beltSynergyOverlap } from '@/adventure/data/synergy';
import { weaponRole } from '@/adventure/data/weaponRoles';
import {
  SYNERGY_FIGHTER_TAG_CHANCE, SYNERGY_RELATED_BASE_CHANCE, EVOLUTION_REROLL_COST, FIGHTER_WANTED_TAGS, MAX_SHOP_LOCKS,
  MAX_SUMMIT_WEAPONS, SPIRE_SHOP_UPGRADE_IDS, advanceToNextAct, synergyRelatedPoolChance,
  campfireForge, campfireRest, cancelSpirePreview, chooseEventOption, claimRewardEvolution,
  claimRewardWeapon, claimTreasure, completeSpireBattle, createDailySpireRun, createSpireRun,
  enterEndlessSpire, equipSpireWeaponEvolution, grantSpireWeapon, isSpireUpgradeMaxed, leaveShop,
  maxSpireUpgradeTier, reorderSpireWeapon, replaceSpireWeapon, resolveEventPendingForge,
  resolveEventPendingWeapon, retreatSpireBattle, rollSynergyWeapons, selectSpireNode,
  shopBuyUpgrade, shopBuyWeapon, shopReroll, shopSellWeapon, shopToggleLock,
  skipEventPendingWeapon, spireWeaponSellValue, startSpireEncounter,
} from '@/spire/engine/runState';
import { SpotlightProvider, useSpotlight } from '@/spotlight/SpotlightContext';
import { SpotlightStorage } from '@/spotlight/storage';
import { simulateSpireClimb } from '@/spire/engine/bot';
import {
  ALL_EVOLUTION_IDS, SPIRE_FIGHT_FEATURES, clashesWithBelt, spireEncounterLoadout,
  spireEncounterToLevel, spireEquippedEvolutions, spireHeldWeapons, spireRunOverrides,
  spireRunToVirtualSave, spireWeaponSynergyOverlap,
} from '@/spire/engine/bridge';
import {
  createInitialSpireMeta, loadSpireRun, resetSpireStorage,
  syncSpireDiscoveriesToAdventure, writeSpireMeta, writeSpireRun,
} from '@/spire/save';
import { createRng } from '@/adventure/engine/rng';
import { createRun } from '@/adventure/engine/run';
import { simulateRun, BOTS } from '@/adventure/engine/bot';
import MainMenu from '@/components/MainMenu';
import SpireSetup from '@/spire/components/SpireSetup';
import SpireHeader from '@/spire/components/SpireHeader';
import SpireBeltBar from '@/spire/components/SpireBeltBar';
import SpireMap from '@/spire/components/SpireMap';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireShop from '@/spire/components/SpireShop';
import SpireCampfire from '@/spire/components/SpireCampfire';
import SpireEvent from '@/spire/components/SpireEvent';
import SpireTreasure from '@/spire/components/SpireTreasure';
import SpireBuildModal from '@/spire/components/SpireBuildModal';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import SpireSwapPicker from '@/spire/components/SpireSwapPicker';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import SpireMode from '@/spire/components/SpireMode';
import { formatAscensionDescription, formatSpireEventDisplay, formatSpireEventOutcomeText } from '@/spire/data/displayCopy';
import * as socialClient from '@/social/client';
import type { SpireRewardBundle, SpireRun, SpireShopState } from '@/spire/types';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import {
  assertNoSpireText, collectText, coopLobbyProps, enterSpireNode, expectIds, makeFullBeltRun,
  makeSpireReward, makeSpireShop, noop, spireCampfireProps, spireEndProps, spireEventProps,
  spireRewardProps, spireShopProps,
} from './testUtils/coopSpireTestHarness';

let lastMockAdventureRunProps: { save: { seenCoachMarks: string[] }; onCoachMarkSeen: (key: string) => void } | null = null;
jest.mock('@/adventure/components/AdventureRun', () => {
  const { View: RNView } = require('react-native');
  return function MockAdventureRun(props: { save: { seenCoachMarks: string[] }; onCoachMarkSeen: (key: string) => void }) {
    lastMockAdventureRunProps = props;
    return <RNView testID="mock-adventure-run" />;
  };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterText());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('text'));

const renderShop = (run: SpireRun, shop: SpireShopState = run.shop!, over: Record<string, unknown> = {}) =>
  render(<SpireShop {...spireShopProps(run, { shop, ...over })} />);
const renderReward = (run: SpireRun, reward: SpireRewardBundle, over: Record<string, unknown> = {}, withSafe = false) => {
  const el = <SpireRewardScreen {...spireRewardProps(run, reward, over)} />;
  return render(withSafe ? wrap(el) : el);
};
const renderEnd = (run: SpireRun, victory: boolean, over: Record<string, unknown> = {}) =>
  render(wrap(<SpireEndScreen {...spireEndProps(run, victory, over)} />));
const renderSetup = (over: Partial<React.ComponentProps<typeof SpireSetup>> = {}) =>
  render(wrap(<SpireSetup activeRun={null} meta={createInitialSpireMeta()} onStartNew={noop} onResume={noop} onAbandonActive={noop} onExit={noop} {...over} />));
const renderCampfire = (run: SpireRun, over: Record<string, unknown> = {}) =>
  render(<SpireCampfire {...spireCampfireProps(run, over)} />);

describe('Starfall Summit — Map DAG, Events & Shared Engine Bridge', () => {
  it('generates clean, deterministic, fully connected 9-row Act maps for Acts 1..4', () => {
    for (const act of [1, 2, 3, 4]) {
      const m1 = generateActMap(act, 12345, 0);
      expect(m1).toEqual(generateActMap(act, 12345, 0));
      expect(m1.rows).toBe(9);
      const boss = m1.nodes.find(n => n.kind === 'boss');
      expect(boss?.row).toBe(8);
      expect(boss?.encounter?.parry).toBeDefined();

      const ids = new Set(m1.nodes.map(n => n.id));
      for (const n of m1.nodes) {
        if (n.row < 8) {
          expect(n.next.length).toBeGreaterThanOrEqual(1);
          for (const target of n.next) expect(ids.has(target)).toBe(true);
        }
        if (n.row === 7) expect(n.next).toEqual([boss!.id]);
      }
      expect(reachableNodeIds(m1, null)).toHaveLength(3);
    }
  });

  it('every fighter has a valid single Level 2 damaging starter kit starting with 0 evolutions until Elite drafts unlock them across the 180-evolution pool', () => {
    expect(ALL_EVOLUTION_IDS).toHaveLength(207);
    expect(WEAPON_EVOLUTIONS).toHaveLength(207);
    for (const f of FIGHTERS) {
      const kit = STARTER_KITS[f.name];
      expect(SPIRE_WEAPON_POOL).toContain(kit.starterWeapon);
      const run = createSpireRun(f.name, 0, 1001);
      expect(run).toMatchObject({ weapons: [kit.starterWeapon], unlockedEvolutions: [] });
      expect(run.weaponLevels[kit.starterWeapon]).toBe(2);
      expect(spireEquippedEvolutions(run)).toEqual({});
      const legacyEvos = spireEquippedEvolutions({ ...run, unlockedEvolutions: undefined });
      expect(Object.keys(legacyEvos)).toHaveLength(1);
      expect(legacyEvos[kit.starterWeapon]).toBeTruthy();
    }
  });

  it('runs item-driven Spire fights with Elite-unlocked per-weapon Evolutions, Synergy Graph hooks, and anti-bloat drafts', () => {
    const run = selectSpireNode(createSpireRun('Corgi', 0, 4242), reachableNodeIds(createSpireRun('Corgi', 0, 4242).map, null)[0]);
    const enc = run.activeEncounter!;
    const overrides = spireRunOverrides(run);
    expect(overrides.uncappedCharms).toBe(true);
    const simOpts = { skipPicks: true, features: new Set(SPIRE_FIGHT_FEATURES), overrides };
    expect(simulateRun(spireEncounterToLevel(run, enc), spireRunToVirtualSave(run), BOTS.expert, 777, undefined, simOpts).state.weaponEvolutions).toHaveLength(0);

    const openRun = { ...run, unlockedEvolutions: undefined };
    const sim = simulateRun(spireEncounterToLevel(openRun, enc), spireRunToVirtualSave(openRun), BOTS.expert, 777, undefined, simOpts);
    expect(sim.state.weaponEvolutions.length).toBeGreaterThanOrEqual(1);
    expect(sim.state.totalDamage).toBeGreaterThan(0);

    const sampleEvoId = sim.state.weaponEvolutions[0].evoId;
    const afterWin = completeSpireBattle(run, {
      ...sim.state, status: 'won', endReason: 'defeated', foeHp: 0, evolutionsTriggered: 1, forgedEvolutions: [sampleEvoId],
    });
    expect(afterWin.phase).toBe('reward');
    expect(afterWin.reward?.weaponOptions.length).toBeGreaterThan(0);
    expect(afterWin.stats.evolutionsForged).toBeGreaterThanOrEqual(1);
    expect(afterWin.stats.forgedRecipeIds).toContain(sampleEvoId);

    const rng = createRng(12345);
    let sawUpgrade = false;
    for (let i = 0; i < 40; i++) {
      const offers = rollSynergyWeapons(run, rng, 3);
      expect(offers.some(o => o.weaponId === 'scholars-tome' || o.weaponId === 'wisdom-chain')).toBe(false);
      if (offers.some(o => run.weaponLevels[o.weaponId] !== undefined)) sawUpgrade = true;
    }
    expect(sawUpgrade).toBe(true);
  });

  it('fixes cancelSpirePreview (returns to map cleanly) and retreatSpireBattle (costs 1 ♥ or forfeits on 1 ♥)', () => {
    const start = createSpireRun('Orange Tabby', 0, 1234);
    const firstId = reachableNodeIds(start.map, null)[0];
    const inPreview = selectSpireNode(start, firstId);
    expect(inPreview).toMatchObject({ phase: 'preview', floor: 1 });

    const backedOut = cancelSpirePreview(inPreview);
    expect(backedOut).toMatchObject({ phase: 'map', activeEncounter: null, currentNodeId: null, floor: 0 });
    expect(backedOut.map.nodes.find(n => n.id === firstId)?.visited).toBe(false);

    const inFight = startSpireEncounter(inPreview);
    expect(inFight.phase).toBe('fight');
    const retreated = retreatSpireBattle(inFight, 'Lazy Sloth');
    expect(retreated).toMatchObject({ phase: 'preview', hearts: inFight.hearts - 1, retreats: 1 });
    expect(cancelSpirePreview(retreated)).toBe(retreated);

    const ambushPreview = { ...inPreview, prevNodeId: undefined, activeEncounter: { ...inPreview.activeEncounter!, id: 'ambush-1' } };
    expect(cancelSpirePreview(ambushPreview)).toBe(ambushPreview);
    expect(retreatSpireBattle({ ...inFight, hearts: 1 }, 'Lazy Sloth')).toMatchObject({ phase: 'defeat', hearts: 0, defeatedBy: 'Lazy Sloth' });
  });

  it('prevents shopSellWeapon + upgrade offer free-upgrade / free-gold exploit in-shop and across locked next-shop', () => {
    const base = createSpireRun('Orange Tabby', 0, 7771);
    const shopNodes = base.map.nodes.filter(n => n.kind === 'shop');
    const run = enterSpireNode(base, shopNodes[0]!, { coins: 100, weapons: ['blast-powder', 'flint-spark'], weaponLevels: { 'blast-powder': 4, 'flint-spark': 2 } });
    expect(run.phase).toBe('shop');

    const withUpgradeShelf: SpireRun = {
      ...run,
      shop: { ...run.shop!, weapons: [{ weaponId: 'blast-powder', level: 5, price: 29, onSale: true, sold: false, locked: true }, ...run.shop!.weapons.slice(1)] },
    };
    const afterSell = shopSellWeapon(withUpgradeShelf, 'blast-powder');
    const resetOffer = afterSell.shop!.weapons[0];
    expect(resetOffer).toMatchObject({ level: 1, locked: false });
    expect(resetOffer.price).toBeGreaterThanOrEqual(25);
    expect(shopBuyWeapon(afterSell, 0).weaponLevels['blast-powder']).toBe(1);
    const lv1Refund = spireWeaponSellValue('blast-powder', 1);
    expect(resetOffer.price).toBeGreaterThan(lv1Refund);

    const nextShop = enterSpireNode(leaveShop(withUpgradeShelf), shopNodes[1] ?? shopNodes[0]!, { weapons: ['flint-spark'], weaponLevels: { 'flint-spark': 2 } });
    const carried = nextShop.shop!.weapons.find(w => w.weaponId === 'blast-powder')!;
    expect(carried.level).toBe(1);
    expect(carried.price).toBeGreaterThan(lv1Refund);
  });

  it('Wandering Alchemist Volatile Elixir trades 1 ♥ for +1 Heavy Hitter tier and a Level 2 weapon draft', () => {
    const run = enterSpireNode(createSpireRun('Axolotl', 0, 8080), 'event', { hearts: 4 }, { eventId: 'wandering_alchemist' });
    expect(run.phase).toBe('event');
    const drank = chooseEventOption(run, 'elixir');
    expect(drank.hearts).toBe(3);
    expect(drank.upgrades.heavy_hitter).toBe((run.upgrades.heavy_hitter ?? 0) + 1);
    expect(drank.event?.pendingWeaponOptions?.length).toBeGreaterThanOrEqual(2);
    expect(drank.event?.pendingWeaponOptions?.every(o => o.level >= 2)).toBe(true);
  });

  it('supports Shop item locking (cap 2, survives rerolls & next Shop), weapon selling, and belt reordering', () => {
    const base = createSpireRun('Corgi', 0, 9001);
    const shop1 = base.map.nodes.find(n => n.kind === 'shop')!;
    let run = enterSpireNode(base, shop1, { coins: 300 });
    expect(run.phase).toBe('shop');

    const [lockedW0, lockedU0] = [run.shop!.weapons[0].weaponId, run.shop!.upgrades[0].upgradeId];
    run = shopToggleLock(shopToggleLock(run, 'weapon', 0), 'upgrade', 0);
    expect(shopToggleLock(run, 'weapon', 1)).toBe(run);
    expect(MAX_SHOP_LOCKS).toBe(2);

    run = shopReroll(run);
    expect(run.shop!.weapons.some(w => w.weaponId === lockedW0 && w.locked)).toBe(true);
    expect(run.shop!.upgrades.some(u => u.upgradeId === lockedU0 && u.locked)).toBe(true);

    run = grantSpireWeapon(run, 'war-drum', 2);
    const sellTarget = run.weapons[1];
    const coinsBeforeSell = run.coins;
    const expectedRefund = spireWeaponSellValue(sellTarget, run.weaponLevels[sellTarget] ?? 1);
    run = shopSellWeapon(run, sellTarget);
    expect(run.weapons).not.toContain(sellTarget);
    expect(run.coins).toBe(coinsBeforeSell + expectedRefund);
    expect(run.weapons).toHaveLength(1);
    expect(shopSellWeapon(run, run.weapons[0])).toBe(run);

    run = leaveShop(run);
    expect(run.lockedShop?.weapons.some(w => w.weaponId === lockedW0)).toBe(true);
    expect(run.lockedShop?.upgrades.some(u => u.upgradeId === lockedU0)).toBe(true);

    const shop2 = run.map.nodes.find(n => n.kind === 'shop' && n.id !== shop1.id) ?? { ...shop1, id: 'shop-next', visited: false };
    run = selectSpireNode({ ...run, currentNodeId: null, map: { ...run.map, nodes: [...run.map.nodes.filter(n => n.id !== shop2.id), { ...shop2, row: 0, visited: false }] } }, shop2.id);
    expect(run.phase).toBe('shop');
    expect(run.shop!.weapons.some(w => w.weaponId === lockedW0 && w.locked)).toBe(true);
    expect(run.shop!.upgrades.some(u => u.upgradeId === lockedU0 && u.locked)).toBe(true);

    const beltRun = reorderSpireWeapon({ ...createSpireRun('Panda', 0, 777), weapons: ['prismatic-ray', 'life-vessel', 'understudy'], weaponLevels: { 'prismatic-ray': 2, 'life-vessel': 2, understudy: 2 } }, 2, 1);
    expect(beltRun.weapons).toEqual(['prismatic-ray', 'understudy', 'life-vessel']);
    expect(spireHeldWeapons(beltRun).map(w => w.id)).toEqual(['prismatic-ray', 'understudy', 'life-vessel']);

    for (const [belt, cand, exp] of [[['chain-gang'], 'long-fuse', 1], [['greedy-chest'], 'cursed-idol', 1], [['ice-block'], 'neural-network', 1], [['twin-seed'], 'chain-reaction', 1], [['blast-powder'], 'mending-charm', 0]] as const) {
      expect(clashesWithBelt([...belt], cand)).toHaveLength(exp);
    }
  });

  it('bridges Spire encounters seamlessly into Adventure createRun with persistent HP and all 6 Summit weapons', () => {
    const six = SPIRE_WEAPON_POOL.slice(0, MAX_SUMMIT_WEAPONS);
    const run = selectSpireNode({ ...createSpireRun('Orange Tabby', 0, 777), hearts: 3, weapons: six, weaponLevels: Object.fromEntries(six.map(id => [id, 2])) }, reachableNodeIds(createSpireRun('Orange Tabby', 0, 777).map, null)[0]);
    expect(run.phase).toBe('preview');
    const enc = run.activeEncounter!;
    const fight = createRun(spireEncounterToLevel(run, enc), spireRunToVirtualSave(run), { seed: 101, features: new Set(SPIRE_FIGHT_FEATURES), overrides: spireRunOverrides(run) });
    expect(fight.hearts).toBe(3);
    expect(fight.weapons).toHaveLength(MAX_SUMMIT_WEAPONS);
    expect(fight.parry?.spec.attackName).toBe(enc.parry.attackName);
  });

  it('all 12 Mystery Events resolve every option deterministically without errors', () => {
    expect(SPIRE_EVENTS).toHaveLength(12);
    expect(new Set(SPIRE_EVENTS.map(e => e.id)).size).toBe(12);
    for (const ev of SPIRE_EVENTS) {
      for (const opt of ev.options) {
        const after = chooseEventOption({ ...createSpireRun('Sly Fox', 0, 999), coins: 200, hearts: 5, maxHearts: 6, phase: 'event', event: { eventId: ev.id, resolved: false } }, opt.id);
        expect(after.event?.resolved).toBe(true);
        expect(after.event?.outcomeText).toBeTruthy();
        expect(after.event?.outcomeText).not.toMatch(/spire/i);
        if (after.event?.pendingForge) {
          const wId = after.weapons[0];
          const expectedDelta = ev.id === 'cursed_anvil' ? 2 : 1;
          expect(after.event.pendingForgeDelta ?? 2).toBe(expectedDelta);
          expect(resolveEventPendingForge(after, wId).weaponLevels[wId]).toBe(Math.min(5, after.weaponLevels[wId] + expectedDelta));
        }
      }
    }
  });

  it('supports shop buying, rerolling, campfire rest/forge, treasure, and Endless transition', () => {
    let run = enterSpireNode(createSpireRun('Panda', 0, 555), 'shop', { coins: 300, hearts: 3 });
    expect(run.phase).toBe('shop');
    const beforeWeapons = run.weapons.length;
    run = shopBuyWeapon(run, 0);
    expect(run.weapons.length).toBe(beforeWeapons + 1);
    run = shopReroll(run);
    expect(run.shop?.rerolls).toBe(1);
    run = leaveShop(run);
    expect(run.phase).toBe('map');

    const campBase: SpireRun = { ...run, phase: 'campfire', campfire: { healAmount: 3, resolved: false } };
    expect(campfireRest(campBase).hearts).toBe(6);
    expect(campfireForge(campBase, run.weapons[0]).weaponLevels[run.weapons[0]]).toBe((campBase.weaponLevels[run.weapons[0]] ?? 1) + 1);

    const afterTreas = claimTreasure({ ...run, phase: 'treasure', treasure: { coins: 160, weaponOffer: { weaponId: 'blast-powder', level: 2 }, claimed: false } }, 'coins');
    expect(afterTreas.coins).toBe(run.coins + 320);
    expect(afterTreas.treasure?.claimed).toBe(true);
    expect(enterEndlessSpire({ ...run, act: 1, phase: 'victory' })).toMatchObject({ endless: true, act: 2, phase: 'map' });
  });

  it('persists Spire runs cleanly and syncs discovered Evolutions back to Adventure save', () => {
    resetSpireStorage();
    const run = createSpireRun('Corgi', 0, 2026);
    writeSpireRun(run);
    expect(loadSpireRun()?.id).toBe(run.id);
    writeAdventureSave(createNewSave());
    syncSpireDiscoveriesToAdventure([WEAPON_EVOLUTIONS[0].id]);
    expect(loadAdventureSave().discoveredEvolutions).toContain(WEAPON_EVOLUTIONS[0].id);
    resetSpireStorage();
    expect(loadSpireRun()).toBeNull();
  });

  it('supports equipSpireWeaponEvolution for all 3 unlocked evolutions per weapon and guards locked/mismatched ones cleanly', () => {
    const baseRun = createSpireRun('Orange Tabby', 0, 2027);
    const wId = baseRun.weapons[0];
    const [evoA, evoB, evoC] = evolutionsForWeapon(wId);
    expect(equipSpireWeaponEvolution(baseRun, wId, evoA.id)).toBe(baseRun);

    const unlockedRun: SpireRun = { ...baseRun, unlockedEvolutions: [evoA.id, evoB.id, evoC.id], equippedEvolutions: { [wId]: evoA.id } };
    expect(spireEquippedEvolutions(unlockedRun)[wId]).toBe(evoA.id);
    const withB = equipSpireWeaponEvolution(unlockedRun, wId, evoB.id);
    expect(spireEquippedEvolutions(withB)[wId]).toBe(evoB.id);
    expect(spireRunToVirtualSave(withB).equippedEvolutions?.[wId]).toBe(evoB.id);
    const withC = equipSpireWeaponEvolution(withB, wId, evoC.id);
    expect(spireEquippedEvolutions(withC)[wId]).toBe(evoC.id);

    const otherEvo = WEAPON_EVOLUTIONS.find(e => e.weaponId !== wId)!;
    const withOther = { ...withC, unlockedEvolutions: [...withC.unlockedEvolutions!, otherEvo.id] };
    expect(equipSpireWeaponEvolution(withOther, wId, otherEvo.id)).toBe(withOther);
    expect(equipSpireWeaponEvolution(withC, wId, otherEvo.id)).toBe(withC);
    expect(typeof claimRewardEvolution).toBe('function');
  });

  it('reuses Adventure ALL_ARMORY_WEAPON_IDS, canonical UPGRADES, and startingLoadout without duplicate specs', () => {
    expect(SPIRE_WEAPON_POOL).toBe(ALL_ARMORY_WEAPON_IDS);
    let run = enterSpireNode(createSpireRun('Orange Tabby', 0, 31337), 'shop', { coins: 400 });
    expect(run.shop?.upgrades.length).toBeGreaterThan(0);
    for (const offer of run.shop!.upgrades) expect(getUpgrade(offer.upgradeId).name).toBeTruthy();

    const boughtId = run.shop!.upgrades[0].upgradeId;
    const beforeTier = run.upgrades[boughtId] ?? 0;
    run = shopBuyUpgrade(run, 0);
    expect(run.upgrades[boughtId]).toBe(beforeTier + 1);

    const withUpgrades = { ...run, upgrades: { ...run.upgrades, heavy_hitter: 2, hourglass: 1 } };
    const firstFight = withUpgrades.map.nodes.find(n => n.encounter)!.encounter!;
    const loadout = spireEncounterLoadout(withUpgrades, firstFight);
    expect(loadout.bonusDamagePerMatch).toBe(getUpgrade('heavy_hitter').bonusDamage!(2));
    expect(loadout.timer).toBe(firstFight.timer + 8);
  });

  it('migrates legacy saved Spire runs with flat upgrade counters, legacy shop offer kind, and removed Arcana fields safely', () => {
    resetSpireStorage();
    const fresh = createSpireRun('Axolotl', 0, 8888);
    writeSpireRun({
      ...fresh, arcana: ['tempo_surge'], upgrades: undefined, seenEnemies: undefined,
      bonusDamagePerMatch: 2, bonusClockSeconds: 16, evolutionLabTier: 2,
      shop: { ...makeSpireShop({ forgeCost: 65 }), arcana: [{ arcanaId: 'glass_prism', price: 75, sold: false }], upgrades: [{ kind: 'heavy_hitter', price: 70, sold: false }] },
      reward: { ...makeSpireReward({ biggestHit: 30, weaponClaimed: true }), arcanaOptions: ['glass_prism'], arcanaClaimed: false, skillOptions: [], skillClaimed: true },
      treasure: { coins: 80, weaponOffer: { weaponId: 'war-drum', level: 2 }, arcanaOffer: 'tempo_surge', claimed: false },
      event: { eventId: 'wandering_alchemist', resolved: false, offeredArcana: 'glass_prism', pendingArcanaOffer: 'glass_prism' },
    } as unknown as SpireRun);
    const loaded = loadSpireRun() as (SpireRun & Record<string, unknown>) | null;
    expect(loaded?.upgrades).toMatchObject({ heavy_hitter: 2, hourglass: 2, evolution_lab: 2 });
    expect(loaded?.shop?.upgrades[0].upgradeId).toBe('heavy_hitter');
    expect(loaded?.seenEnemies).toEqual([]);
    expect(loaded?.arcana).toBeUndefined();
    expect((loaded?.shop as Record<string, unknown> | null)?.arcana).toBeUndefined();
    expect((loaded?.reward as Record<string, unknown> | null)?.arcanaOptions).toBeUndefined();
    expect((loaded?.treasure as Record<string, unknown> | null)?.arcanaOffer).toBeUndefined();
    expect((loaded?.event as Record<string, unknown> | null)?.pendingArcanaOffer).toBeUndefined();
    resetSpireStorage();
  });
});

describe('Starfall Summit — Programmatic Uniqueness & No-Duplicate Invariants', () => {
  it('ACT_LEVEL_POOLS has 59 strictly non-overlapping levels & canonical enemies across tiers and Acts 1–3', () => {
    const allLevelIds = new Set<string>();
    const allEnemyNames = new Set<string>();
    let totalEntries = 0;
    for (const act of [1, 2, 3] as const) {
      for (const tier of ['skirmish', 'elite', 'boss'] as const) {
        const pool = ACT_LEVEL_POOLS[act][tier];
        expect(pool.length).toBeGreaterThan(0);
        for (const lvlId of pool) {
          totalEntries += 1;
          expect(allLevelIds.has(lvlId)).toBe(false);
          allLevelIds.add(lvlId);
          const enemyName = canonicalLevelEnemyName(lvlId);
          expect(allEnemyNames.has(enemyName)).toBe(false);
          allEnemyNames.add(enemyName);
        }
      }
    }
    expect([totalEntries, allLevelIds.size, allEnemyNames.size]).toEqual([61, 61, 61]);
  });

  it('enforces ZERO duplicate enemies & ZERO duplicate events on any Act map and across Acts 1–3 (60 seeds + ambushes + Endless)', () => {
    for (let i = 0; i < 60; i++) {
      let run = createSpireRun('Orange Tabby', i % 2 === 0 ? 0 : 5, 1000 + i * 7919);
      const climbEnemiesSeen = new Set<string>();
      const climbEventsVisited = new Set<string>();
      const allMapEnemiesAcross3Acts = new Set<string>();

      for (const act of [1, 2, 3]) {
        expect(run.act).toBe(act);
        const mapEnemyNames = run.map.nodes.filter(n => n.encounter).map(n => n.encounter!.name);
        expect(new Set(mapEnemyNames).size).toBe(mapEnemyNames.length);
        for (const name of mapEnemyNames) {
          expect(climbEnemiesSeen.has(name)).toBe(false);
          expect(allMapEnemiesAcross3Acts.has(name)).toBe(false);
          allMapEnemiesAcross3Acts.add(name);
        }

        const eventNodes = run.map.nodes.filter(n => n.kind === 'event');
        const mapEventIds = eventNodes.map(n => n.eventId!);
        expect(new Set(mapEventIds).size).toBe(mapEventIds.length);
        for (const evId of mapEventIds) expect(climbEventsVisited.has(evId)).toBe(false);

        for (const kind of ['skirmish', 'elite', 'boss'] as const) {
          const enc = run.map.nodes.find(n => n.kind === kind)!.encounter!;
          expect(climbEnemiesSeen.has(enc.name)).toBe(false);
          climbEnemiesSeen.add(enc.name);
          run = startSpireEncounter({ ...run, phase: 'preview', activeEncounter: enc });
          expect(run.seenEnemies).toContain(enc.name);
        }

        const ambushRun = chooseEventOption({ ...run, phase: 'event', event: { eventId: 'sleeping_hoard', resolved: false } }, 'wake');
        const ambushName = ambushRun.event?.ambushEncounter?.name;
        expect(ambushName).toBeTruthy();
        expect(climbEnemiesSeen.has(ambushName!)).toBe(false);
        expect(mapEnemyNames).not.toContain(ambushName);
        expect(ambushRun.seenEnemies).toContain(ambushName);
        climbEnemiesSeen.add(ambushName!);
        run = { ...ambushRun, phase: 'map', event: null };

        for (const evNode of eventNodes) {
          const entered = enterSpireNode(run, evNode, { phase: 'map' });
          expect(climbEventsVisited.has(entered.event!.eventId)).toBe(false);
          climbEventsVisited.add(entered.event!.eventId);
          run = { ...entered, phase: 'map', event: null };
        }
        if (act < 3) run = advanceToNextAct(run);
      }
      expect(climbEventsVisited.size).toBe(9);
    }

    const guardRun = createSpireRun('Axolotl', 0, 5150);
    const evNode = guardRun.map.nodes.find(n => n.kind === 'event')!;
    const swapped = enterSpireNode(guardRun, evNode, { seenEvents: [evNode.eventId!] });
    expect(swapped.event?.eventId).toBeDefined();
    expect(swapped.event?.eventId).not.toBe(evNode.eventId);

    const allEnemies = ([1, 2, 3] as const).flatMap(a => (['skirmish', 'elite', 'boss'] as const).flatMap(k => ACT_LEVEL_POOLS[a][k].map(canonicalLevelEnemyName)));
    const endlessMap = generateActMap(6, 9999, 5, SPIRE_EVENTS.map(e => e.id), allEnemies);
    const endlessEventIds = endlessMap.nodes.filter(n => n.kind === 'event').map(n => n.eventId!);
    const endlessEnemies = endlessMap.nodes.filter(n => n.encounter).map(n => n.encounter!.name);
    expect(new Set(endlessEventIds).size).toBe(endlessEventIds.length);
    expect(new Set(endlessEnemies).size).toBe(endlessEnemies.length);
  });

  it('simulated full 3-Act climbs across all 6 fighters have zero duplicate fought enemies and zero duplicate visited events', () => {
    for (let i = 0; i < 12; i++) {
      const res = simulateSpireClimb({ fighter: FIGHTERS[i % FIGHTERS.length].name, ascension: 0, seed: 3000 + i * 1009, bot: BOTS.expert });
      expect(new Set(res.run.seenEnemies).size).toBe(res.run.seenEnemies.length);
      expect(new Set(res.run.seenEvents).size).toBe(res.run.seenEvents.length);
    }
  }, 60_000);

  it('never re-offers maxed Shop Upgrades (fresh, rerolled, or locked carry-over) and blocks buying past max tier', () => {
    const run: SpireRun = { ...createSpireRun('Corgi', 0, 9292), coins: 5000 };
    const shopNode = run.map.nodes.find(n => n.kind === 'shop')!;
    const heavyMax = maxSpireUpgradeTier('heavy_hitter');
    expect(heavyMax).toBe(3);

    const s1 = enterSpireNode(run, shopNode, { upgrades: { ...run.upgrades, heavy_hitter: heavyMax - 1 } });
    const left = leaveShop({ ...s1, shop: { ...s1.shop!, upgrades: [{ upgradeId: 'heavy_hitter', price: 65, sold: false, locked: true }] } });
    expect(left.lockedShop?.upgrades[0].upgradeId).toBe('heavy_hitter');

    const afterEvent = chooseEventOption({ ...left, phase: 'event', event: { eventId: 'cursed_anvil', resolved: false } }, 'salvage');
    expect(isSpireUpgradeMaxed(afterEvent, 'heavy_hitter')).toBe(true);

    const s2 = enterSpireNode(afterEvent, shopNode, { phase: 'map', event: null });
    expect(s2.shop!.upgrades.some(u => u.upgradeId === 'heavy_hitter')).toBe(false);
    const blockedBuy = shopBuyUpgrade({ ...s2, shop: { ...s2.shop!, upgrades: [{ upgradeId: 'heavy_hitter', price: 65, sold: false }] } }, 0);
    expect(blockedBuy.upgrades.heavy_hitter).toBe(heavyMax);
    expect(blockedBuy.coins).toBe(s2.coins);

    const maxedIds = ['heavy_hitter', 'evolution_lab', 'tough_hide'] as const;
    let rolledShop = enterSpireNode(run, shopNode, { upgrades: Object.fromEntries(maxedIds.map(id => [id, maxSpireUpgradeTier(id)])) });
    for (let r = 0; r < 30; r++) {
      for (const u of rolledShop.shop!.upgrades) {
        expect(isSpireUpgradeMaxed(rolledShop, u.upgradeId)).toBe(false);
        expect(maxedIds).not.toContain(u.upgradeId);
      }
      rolledShop = shopReroll(rolledShop);
    }

    const fullMaxShop = enterSpireNode(run, shopNode, { upgrades: Object.fromEntries(SPIRE_SHOP_UPGRADE_IDS.map(id => [id, maxSpireUpgradeTier(id)])) });
    expect(fullMaxShop.shop!.upgrades).toEqual([]);
    expect(shopReroll(fullMaxShop).shop!.upgrades).toEqual([]);
  });
});

describe('Starfall Summit — Shared UI Components Render Cleanly & Zero-"Spire" Guardrail', () => {
  it('renders SpireSetup, SpireMap, SpireEncounterPreview (with ParryPreviewCard), SpireShop (with WeaponExplainer), SpireCampfire & SpireBuildModal', () => {
    const run = createSpireRun('Orange Tabby', 0, 4242);
    expectIds(renderSetup(), ['spire-setup', 'spire-start-climb']);

    const map = render(<SpireMap run={run} onSelectNode={noop} onReorderWeapon={noop} />);
    expect(map.getByTestId('spire-map')).toBeTruthy();
    fireEvent.press(map.getByTestId('spire-map-boss-preview'));
    expectIds(map, ['spire-map-boss-modal', 'spire-map-boss-parry']);
    fireEvent.press(map.getByTestId('spire-map-boss-close'));
    expect(map.queryByTestId('spire-map-boss-modal')).toBeNull();

    const inPreview = selectSpireNode(run, reachableNodeIds(run.map, null)[0]);
    expect(render(<SpireEncounterPreview run={inPreview} encounter={inPreview.activeEncounter!} onFight={noop} onInspectBuild={noop} />).getByTestId('spire-preview-parry')).toBeTruthy();
    expect(renderShop(enterSpireNode(run, 'shop')).getByTestId('spire-shop')).toBeTruthy();
    expect(renderCampfire(run).getByTestId('spire-campfire')).toBeTruthy();

    const onSelectEvolution = jest.fn();
    const [blastEvoA, blastEvoB] = evolutionsForWeapon('blast-powder');
    const buildView = render(<SpireBuildModal visible run={{ ...run, unlockedEvolutions: [blastEvoA.id, blastEvoB.id], equippedEvolutions: { 'blast-powder': blastEvoA.id } }} onSelectEvolution={onSelectEvolution} onClose={noop} />);
    expectIds(buildView, ['spire-build-weapon-blast-powder', 'spire-build-synergy', 'spire-build-evo-blast-powder']);
    fireEvent.press(buildView.getByTestId(`evo-option-${blastEvoB.id}`));
    expect(onSelectEvolution).toHaveBeenCalledWith('blast-powder', blastEvoB.id);

    expect(claimRewardWeapon({ ...run, phase: 'reward', reward: makeSpireReward({ parryBonusCoins: 4, dpm: 500, parries: 1, weaponOptions: [{ weaponId: 'war-drum', level: 1 }] }) }, 0).weapons).toContain('war-drum');

    const onRateReward = jest.fn();
    const rewardPromptView = renderReward(run, makeSpireReward({ biggestHit: 35, weaponOptions: [{ weaponId: 'war-drum', level: 1 }] }), { funRating: null, funTags: [], onRateFun: onRateReward }, true);
    expect(rewardPromptView.getByTestId('spire-reward-fun-prompt')).toBeTruthy();
    fireEvent.press(rewardPromptView.getByTestId('spire-reward-fun-up'));
    expect(onRateReward).toHaveBeenCalledWith('up', []);

    const onRateEnd = jest.fn();
    const endPromptView = renderEnd({ ...run, phase: 'defeat', defeatedBy: 'Lazy Sloth' }, false, { funRating: null, funTags: [], onRateFun: onRateEnd });
    expect(endPromptView.getByTestId('spire-end-fun-prompt')).toBeTruthy();
    fireEvent.press(endPromptView.getByTestId('spire-end-fun-down'));
    expect(onRateEnd).toHaveBeenCalledWith('down', []);
  });

  it('renders Belt Synergy match badges & Clash warnings on SpireShop/SpireRewardScreen cleanly', () => {
    const clashRun: SpireRun = { ...createSpireRun('Orange Tabby', 0, 1111), coins: 200, weapons: ['blast-powder', 'chain-gang'], weaponLevels: { 'blast-powder': 2, 'chain-gang': 2 } };
    const synergyCandidate = SPIRE_WEAPON_POOL.find(id => !clashRun.weapons.includes(id) && spireWeaponSynergyOverlap(clashRun, id).length > 0)!;
    expect(synergyCandidate).toBeTruthy();

    const [onToggleLock, onSell] = [jest.fn(), jest.fn()];
    const shopView = renderShop(clashRun, makeSpireShop({ weapons: [{ weaponId: 'long-fuse', level: 2, price: 65, sold: false }, { weaponId: synergyCandidate, level: 2, price: 65, sold: false }] }), { onToggleLock, onSellWeapon: onSell, onReorderWeapon: noop });
    expectIds(shopView, ['spire-shop-clash-0', 'spire-shop-synergy-1']);
    fireEvent.press(shopView.getByTestId('spire-shop-lock-weapon-0'));
    expect(onToggleLock).toHaveBeenCalledWith('weapon', 0);
    fireEvent.press(shopView.getByTestId('spire-shop-belt-sell-chain-gang'));
    expect(onSell).not.toHaveBeenCalled();
    fireEvent.press(shopView.getByTestId('spire-shop-belt-sell-confirm-chain-gang'));
    expect(onSell).toHaveBeenCalledWith('chain-gang');

    const rewardView = renderReward(clashRun, makeSpireReward({ biggestHit: 35, weaponOptions: [{ weaponId: 'long-fuse', level: 2 }, { weaponId: synergyCandidate, level: 2 }] }));
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    expectIds(rewardView, ['spire-draft-clash-0', 'spire-draft-synergy-1']);
  });

  it('displays clear Tier X/Y badges for Shop Upgrades and renders ZERO user-facing "Spire" copy across every Summit & Menu UI', () => {
    resetSpireStorage();
    const baseRun = createSpireRun('Orange Tabby', 1, 4242);
    const checkMenu = (label: string) => expect(assertNoSpireText(render(<MainMenu onSelectAdventure={noop} onSelectSpire={noop} onSelectOptions={noop} />).toJSON(), label)).toContain('Starfall Summit');
    checkMenu('MainMenu (fresh)');
    writeSpireMeta({ ...createInitialSpireMeta(), totalRuns: 3, victories: 1, bestFloor: 21, highestAscensionUnlocked: 1 });
    checkMenu('MainMenu (meta)');
    writeSpireRun(baseRun);
    checkMenu('MainMenu (live)');
    resetSpireStorage();

    const setupText = assertNoSpireText(renderSetup().toJSON(), 'SpireSetup (fresh)');
    expect(setupText).toContain('STARFALL SUMMIT');
    expect(setupText).toContain('Begin Summit Climb');
    assertNoSpireText(renderSetup({ activeRun: baseRun }).toJSON(), 'SpireSetup (active)');
    expect(assertNoSpireText(render(<SpireHeader run={baseRun} onOpenBuild={noop} onExitToMenu={noop} />).toJSON(), 'SpireHeader')).toContain('Inspect Summit gear');
    expect(assertNoSpireText(render(<SpireBuildModal visible run={baseRun} onClose={noop} />).toJSON(), 'SpireBuildModal')).toContain(`YOUR GEAR · Seed ${baseRun.seed}`);
    assertNoSpireText(render(<SpireMap run={baseRun} onSelectNode={noop} onReorderWeapon={noop} />).toJSON(), 'SpireMap');

    const inPreview = selectSpireNode(baseRun, reachableNodeIds(baseRun.map, null)[0]);
    assertNoSpireText(render(<SpireEncounterPreview run={inPreview} encounter={inPreview.activeEncounter!} onFight={noop} onInspectBuild={noop} onBack={noop} />).toJSON(), 'SpireEncounterPreview');

    const shopText = assertNoSpireText(renderShop(
      { ...baseRun, coins: 300, upgrades: { ...baseRun.upgrades, heavy_hitter: 1 } },
      makeSpireShop({ weapons: [{ weaponId: 'war-drum', level: 2, price: 65, sold: false }], upgrades: [{ upgradeId: 'heavy_hitter', price: 65, sold: false }, { upgradeId: 'evolution_lab', price: 80, sold: false, locked: true }] }),
    ).toJSON(), 'SpireShop');
    expect(shopText).toContain('Heavy Hitter (Tier 2/3)');
    expect(shopText).toContain('Evolution Lab (Tier 2/3 · Held)');

    expect(assertNoSpireText(renderCampfire(baseRun).toJSON(), 'SpireCampfire')).toContain('ascending the Summit');
    const rested = campfireRest({ ...baseRun, hearts: Math.max(1, baseRun.maxHearts - 2), phase: 'campfire', campfire: { healAmount: 3, resolved: false } });
    assertNoSpireText(renderCampfire(rested).toJSON(), 'SpireCampfire (rested)');

    for (const ev of SPIRE_EVENTS) {
      assertNoSpireText(render(<SpireEvent {...spireEventProps({ ...baseRun, coins: 200 }, { eventId: ev.id, resolved: false })} />).toJSON(), `SpireEvent (${ev.id})`);
    }
    assertNoSpireText(render(<SpireTreasure run={baseRun} treasure={{ coins: 80, weaponOffer: { weaponId: 'war-drum', level: 2 }, claimed: false }} onClaim={noop} onLeave={noop} />).toJSON(), 'SpireTreasure');

    expect(assertNoSpireText(renderReward(
      { ...baseRun, act: 1, endless: false },
      makeSpireReward({ nodeKind: 'boss', foeName: 'The Hydra', coinsEarned: 130, parryBonusCoins: 10, dpm: 900, biggestHit: 120, parries: 2, perfectParries: 1, weaponClaimed: true, isActBoss: true }),
      {}, true,
    ).toJSON(), 'SpireRewardScreen (Final Summit Boss)')).toContain('Claim Summit Victory!');
    expect(assertNoSpireText(renderEnd({ ...baseRun, act: 3, phase: 'victory' }, true, { onEnterEndless: noop }).toJSON(), 'SpireEndScreen (victory)')).toContain('SUMMIT CONQUERED!');
    expect(assertNoSpireText(renderEnd({ ...baseRun, phase: 'defeat', defeatedBy: undefined }, false).toJSON(), 'SpireEndScreen (defeat)')).toContain('the Summit');
  });
});

describe('Starfall Summit — Strict 6-Weapon Cap (MAX_SUMMIT_WEAPONS = 6) & Inline Swap Flow', () => {
  it('enforces MAX_SUMMIT_WEAPONS = 6 in grantSpireWeapon and preserves slot order & clean weaponLevels in replaceSpireWeapon', () => {
    expect(MAX_SUMMIT_WEAPONS).toBe(6);
    const full = makeFullBeltRun(2);
    expect(full.weapons).toHaveLength(6);

    const blocked = grantSpireWeapon(full, 'echo-stone', 3);
    expect(blocked).toBe(full);
    expect(blocked.weapons).not.toContain('echo-stone');
    expect(blocked.weaponLevels['echo-stone']).toBeUndefined();

    const upgraded = grantSpireWeapon(full, 'blast-powder', 3);
    expect(upgraded.weapons).toHaveLength(6);
    expect(upgraded.weaponLevels['blast-powder']).toBe(3);

    const swapped = replaceSpireWeapon(full, 'flint-spark', 'echo-stone', 4);
    expect(swapped.weapons).toHaveLength(6);
    expect([swapped.weapons[2], swapped.weapons[3]]).toEqual(['echo-stone', 'understudy']);
    expect(swapped.weaponLevels['flint-spark']).toBeUndefined();
    expect(swapped.weaponLevels['echo-stone']).toBe(4);
    expect(Object.keys(swapped.weaponLevels)).toHaveLength(6);

    expect(replaceSpireWeapon(full, 'snowball', 'echo-stone', 99).weaponLevels['echo-stone']).toBe(5);
    expect(replaceSpireWeapon(full, 'snowball', 'echo-stone', 0).weaponLevels['echo-stone']).toBe(1);
    for (const [drop, add] of [['not-held', 'echo-stone'], ['snowball', 'blast-powder'], ['snowball', 'snowball']] as const) {
      expect(replaceSpireWeapon(full, drop, add, 2)).toBe(full);
    }
  });

  it('enforces <= 6 weapons across Draft, Shop, Treasure Vault, and Mystery Event swaps (and upgrades without swapping)', () => {
    const full = makeFullBeltRun(2);

    const rewardState: SpireRun = { ...full, phase: 'reward', reward: makeSpireReward({ dpm: 500, biggestHit: 50, weaponOptions: [{ weaponId: 'blast-powder', level: 3 }, { weaponId: 'echo-stone', level: 3 }] }) };
    expect(claimRewardWeapon(rewardState, 1)).toBe(rewardState);
    expect(claimRewardWeapon(rewardState, 1, 'not-held')).toBe(rewardState);
    const draftSwapped = claimRewardWeapon(rewardState, 1, 'snowball');
    expect(draftSwapped.weapons).toHaveLength(6);
    expect(draftSwapped.weapons[5]).toBe('echo-stone');
    expect(draftSwapped.weaponLevels.snowball).toBeUndefined();
    expect(draftSwapped.weaponLevels['echo-stone']).toBe(3);
    expect(draftSwapped.reward?.weaponClaimed).toBe(true);
    const draftUp = claimRewardWeapon(rewardState, 0);
    expect(draftUp.weapons).toHaveLength(6);
    expect(draftUp.weaponLevels['blast-powder']).toBe(3);
    expect(draftUp.reward?.weaponClaimed).toBe(true);

    const shopState: SpireRun = {
      ...full, phase: 'shop',
      shop: makeSpireShop({ weapons: [{ weaponId: 'echo-stone', level: 3, price: 70, sold: false, locked: false }, { weaponId: 'snowball', level: 3, price: 52, sold: false, locked: true }] }),
    };
    expect(shopBuyWeapon(shopState, 0)).toBe(shopState);
    const shopSwapped = shopBuyWeapon(shopState, 0, 'snowball');
    expect(shopSwapped).toMatchObject({ coins: full.coins - 70 });
    expect(shopSwapped.weapons).toHaveLength(6);
    expect(shopSwapped.weapons[5]).toBe('echo-stone');
    expect(shopSwapped.shop?.weapons[0].sold).toBe(true);
    expect(shopSwapped.shop?.weapons[1]).toMatchObject({ level: 1, locked: false });
    expect(shopBuyWeapon(shopState, 1).weaponLevels.snowball).toBe(3);

    const treasNew: SpireRun = { ...full, phase: 'treasure', treasure: { coins: 80, weaponOffer: { weaponId: 'echo-stone', level: 3 }, claimed: false } };
    expect(claimTreasure(treasNew, 'weapon')).toBe(treasNew);
    const treasSwapped = claimTreasure(treasNew, 'weapon', 'war-drum');
    expect(treasSwapped.weapons).toHaveLength(6);
    expect(treasSwapped.weapons[4]).toBe('echo-stone');
    expect(treasSwapped.coins).toBe(full.coins + 80);
    expect(treasSwapped.treasure?.claimed).toBe(true);

    const evPending: SpireRun = { ...full, phase: 'event', event: { eventId: 'starfall_shrine', resolved: true, pendingWeaponOptions: [{ weaponId: 'echo-stone', level: 2 }] } };
    expect(resolveEventPendingWeapon(evPending, 0)).toBe(evPending);
    const evSwapped = resolveEventPendingWeapon(evPending, 0, 'war-drum');
    expect(evSwapped.weapons).toHaveLength(6);
    expect(evSwapped.weapons[4]).toBe('echo-stone');
    expect(evSwapped.event?.pendingWeaponOptions).toBeUndefined();
    expect(skipEventPendingWeapon(evPending)).toMatchObject({ weapons: full.weapons, coins: full.coins + 25 });
    expect(skipEventPendingWeapon(evPending).event?.pendingWeaponOptions).toBeUndefined();

    let [sawUpgradedWin, sawMaxedJackpot] = [false, false];
    const maxed = makeFullBeltRun(5);
    for (let s = 1; s <= 30; s++) {
      const rUp = chooseEventOption({ ...full, rngState: s * 1337, phase: 'event', event: { eventId: 'gamblers_dice', resolved: false } }, 'high_stakes');
      expect(rUp.weapons).toHaveLength(6);
      if (rUp.event?.outcomeTitle === 'JACKPOT!') {
        expect(Object.values(rUp.weaponLevels).reduce((a, b) => a + b, 0)).toBe(13);
        expect(rUp.coins).toBe(full.coins - 45 + 135);
        sawUpgradedWin = true;
      }
      const rMax = chooseEventOption({ ...maxed, rngState: s * 1337, phase: 'event', event: { eventId: 'gamblers_dice', resolved: false } }, 'high_stakes');
      expect(rMax.weapons).toHaveLength(6);
      if (rMax.event?.outcomeTitle === 'JACKPOT!') { expect(rMax.coins).toBe(maxed.coins - 45 + 235); sawMaxedJackpot = true; }
    }
    expect([sawUpgradedWin, sawMaxedJackpot]).toEqual([true, true]);

    const crateAtFull = chooseEventOption({ ...full, phase: 'event', event: { eventId: 'shady_peddler', resolved: false } }, 'buy_crate');
    expect(crateAtFull.weapons).toHaveLength(6);
    expect(crateAtFull.event?.pendingWeaponOptions?.length).toBeGreaterThanOrEqual(2);
    expect(crateAtFull.event!.pendingWeaponOptions!.some(o => full.weapons.includes(o.weaponId) && o.level >= 3)).toBe(true);
    expect(crateAtFull.event!.pendingWeaponOptions!.some(o => !full.weapons.includes(o.weaponId) && o.level >= 3)).toBe(true);
  });

  it('rollSynergyWeapons prioritizes upgrades at 6/6 and fills cleanly with swap candidates when all 6 are maxed', () => {
    const full = makeFullBeltRun(2);
    const rng = createRng(4242);
    for (let i = 0; i < 20; i++) {
      const draft3 = rollSynergyWeapons(full, rng, 3, 1);
      expect(draft3).toHaveLength(3);
      expect(draft3.filter(o => full.weaponLevels[o.weaponId] !== undefined)).toHaveLength(2);
      expect(draft3.filter(o => full.weaponLevels[o.weaponId] === undefined)).toHaveLength(1);
      const shop4 = rollSynergyWeapons(full, rng, 4, 1);
      expect(shop4).toHaveLength(4);
      const up = shop4.filter(o => full.weaponLevels[o.weaponId] !== undefined).length;
      expect(up).toBeGreaterThanOrEqual(2);
      expect(up).toBeLessThanOrEqual(3);
      expect(shop4.length - up).toBeGreaterThanOrEqual(1);
    }
    const maxed = makeFullBeltRun(5);
    const maxedOffers = rollSynergyWeapons(maxed, rng, 3, 2);
    expect(maxedOffers).toHaveLength(3);
    expect(maxedOffers.every(o => maxed.weaponLevels[o.weaponId] === undefined)).toBe(true);
  });

  it('renders 6/6 badges and interactive inline Swap pickers on SpireRewardScreen, SpireShop, SpireTreasure & SpireEvent with zero "Spire" text', () => {
    const full = makeFullBeltRun(2);
    expect(assertNoSpireText(render(<SpireHeader run={full} onOpenBuild={noop} />).toJSON())).toContain('6/6');

    const belt = render(<SpireBeltBar run={full} onReorder={noop} />);
    expect(belt.getByTestId('spire-belt-full-badge')).toBeTruthy();
    expect(assertNoSpireText(belt.toJSON())).toContain('6/6');

    const modal = render(<SpireBuildModal visible run={full} onClose={noop} />);
    expect(modal.getByTestId('spire-build-full-badge')).toBeTruthy();
    const modalCopy = assertNoSpireText(modal.toJSON());
    expect(modalCopy).toContain('6/6');
    expect(modalCopy).not.toMatch(/uncapped/i);

    const onClaimReward = jest.fn();
    const rewardView = renderReward(full, makeSpireReward({ dpm: 500, weaponOptions: [{ weaponId: 'blast-powder', level: 3 }, { weaponId: 'echo-stone', level: 3 }] }), { onClaimWeapon: onClaimReward });
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    fireEvent.press(rewardView.getByTestId('spire-draft-pick-0'));
    expect(onClaimReward).toHaveBeenCalledWith(0);
    fireEvent.press(rewardView.getByTestId('spire-draft-pick-1'));
    expect(onClaimReward).toHaveBeenCalledTimes(1);
    expect(rewardView.getByTestId('spire-draft-swap-panel')).toBeTruthy();
    expect(assertNoSpireText(rewardView.toJSON())).toContain('Belt Full (6/6)');
    fireEvent.press(rewardView.getByTestId('spire-draft-swap-drop-snowball'));
    expect(onClaimReward).toHaveBeenCalledWith(1, 'snowball');

    const onBuyShop = jest.fn();
    const shopView = renderShop(full, makeSpireShop({ weapons: [{ weaponId: 'echo-stone', level: 3, price: 65, sold: false }] }), { onBuyWeapon: onBuyShop });
    expect(assertNoSpireText(shopView.toJSON())).toContain('Swap 65');
    fireEvent.press(shopView.getByTestId('spire-shop-weapon-0'));
    expect(onBuyShop).not.toHaveBeenCalled();
    expect(shopView.getByTestId('spire-shop-swap-panel')).toBeTruthy();
    assertNoSpireText(shopView.toJSON());
    fireEvent.press(shopView.getByTestId('spire-shop-swap-drop-war-drum'));
    expect(onBuyShop).toHaveBeenCalledWith(0, 'war-drum');

    const onClaimTreas = jest.fn();
    const treasView = render(<SpireTreasure run={full} treasure={{ coins: 80, weaponOffer: { weaponId: 'echo-stone', level: 3 }, claimed: false }} onClaim={onClaimTreas} onLeave={noop} />);
    fireEvent.press(treasView.getByTestId('spire-treasure-weapon-btn'));
    expect(onClaimTreas).not.toHaveBeenCalled();
    expect(treasView.getByTestId('spire-treasure-swap-panel')).toBeTruthy();
    assertNoSpireText(treasView.toJSON());
    fireEvent.press(treasView.getByTestId('spire-treasure-swap-drop-snowball'));
    expect(onClaimTreas).toHaveBeenCalledWith('weapon', 'snowball');

    const [onPickEvWeapon, onSkipEvWeapon] = [jest.fn(), jest.fn()];
    const evView = render(<SpireEvent {...spireEventProps(full, { eventId: 'shady_peddler', resolved: true, pendingWeaponOptions: [{ weaponId: 'echo-stone', level: 3 }], outcomeTitle: 'Crate', outcomeText: 'Swap or skip!' }, { onPickWeapon: onPickEvWeapon, onSkipWeapon: onSkipEvWeapon })} />);
    fireEvent.press(evView.getByTestId('spire-event-weapon-0'));
    expect(onPickEvWeapon).not.toHaveBeenCalled();
    expect(evView.getByTestId('spire-event-swap-panel')).toBeTruthy();
    assertNoSpireText(evView.toJSON());
    fireEvent.press(evView.getByTestId('spire-event-swap-drop-flint-spark'));
    expect(onPickEvWeapon).toHaveBeenCalledWith(0, 'flint-spark');
    fireEvent.press(evView.getByTestId('spire-event-weapon-skip'));
    expect(onSkipEvWeapon).toHaveBeenCalledTimes(1);
  });
});

describe('[GP-25] & [TP-19] Parry Ramp, Synergy Draft Weighting, Amber Clash Pills, Belt Order & Daily Summit UI', () => {
  it('ramps Act 1 Skirmishes from any (rows 0-2) to simple color/shape counters (rows 3-5) and complex counters later', () => {
    const simpleKinds = new Set(['color', 'shape']);
    const [seenSimple, seenComplex] = [new Set<string>(), new Set<string>()];
    for (let seed = 1; seed <= 40; seed++) {
      const rng = createRng(seed * 997);
      for (const row of [0, 1, 2]) expect(generateSpireEncounter({ act: 1, row, kind: 'skirmish', ascension: 0, rng, id: `r${row}-${seed}` }).parry.counter.kind).toBe('any');
      for (const row of [3, 4, 5]) {
        const k = generateSpireEncounter({ act: 1, row, kind: 'skirmish', ascension: 0, rng, id: `r${row}-${seed}` }).parry.counter.kind;
        expect(simpleKinds.has(k)).toBe(true);
        seenSimple.add(k);
      }
      for (const enc of [generateSpireEncounter({ act: 1, row: 6, kind: 'boss', ascension: 0, rng, id: `b-${seed}` }), generateSpireEncounter({ act: 2, row: 2, kind: 'skirmish', ascension: 0, rng, id: `a2-${seed}` })]) {
        const k = enc.parry.counter.kind;
        if (k !== 'any' && !simpleKinds.has(k)) seenComplex.add(k);
      }
    }
    expect(seenSimple.has('color') && seenSimple.has('shape')).toBe(true);
    expect(seenComplex.size).toBeGreaterThanOrEqual(2);
  });

  it('uses invisible synergy-weighted mostly-even weighting with subtle belt synergy & fighter-tag lift across all 60 Summit weapons', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(69);
    expect(SPIRE_WEAPON_POOL).toHaveLength(69);
    for (const fighter of FIGHTERS) expect(FIGHTER_WANTED_TAGS[fighter.name].length).toBeGreaterThanOrEqual(2);
    expect(SYNERGY_FIGHTER_TAG_CHANCE).toBe(0.05);
    expect(SYNERGY_RELATED_BASE_CHANCE).toBe(0.15);
    for (const [floor, chance] of [[1, 0.3], [2, 0.27], [3, 0.24], [4, 0.21], [5, 0.18], [6, 0.15], [14, 0.15]]) expect(synergyRelatedPoolChance(floor)).toBe(chance);

    const baseRun = grantSpireWeapon(createSpireRun('Emperor Penguin', 0, 2026), 'prismatic-ray', 2);
    const unheld = SPIRE_WEAPON_POOL.filter(id => !baseRun.weapons.includes(id));
    const heldRoles = new Set(baseRun.weapons.map(weaponRole));
    const rng = createRng(88888);
    const counts = new Map<string, number>();
    let totalRolls = 0;
    for (let i = 0; i < 2000; i++) {
      for (const o of rollSynergyWeapons({ ...baseRun, floor: 6 }, rng, 3, 1, { allowUpgrade: false })) {
        counts.set(o.weaponId, (counts.get(o.weaponId) ?? 0) + 1);
        totalRolls += 1;
      }
    }
    expect(counts.size).toBe(unheld.length);
    const uniform = totalRolls / unheld.length;
    const meanMult = (ids: string[]) => ids.reduce((s, id) => s + (counts.get(id) ?? 0) / uniform, 0) / ids.length;
    const meanUnrelated = meanMult(unheld.filter(id => beltSynergyOverlap(id, baseRun.weapons).length === 0 && !heldRoles.has(weaponRole(id))));
    const meanStrong = meanMult(unheld.filter(id => beltSynergyOverlap(id, baseRun.weapons).length + (heldRoles.has(weaponRole(id)) ? 1 : 0) >= 2));
    expect(meanUnrelated).toBeGreaterThanOrEqual(0.7);
    expect(meanUnrelated).toBeLessThanOrEqual(0.92);
    expect(meanStrong).toBeGreaterThan(meanUnrelated * 1.45);
    expect(meanStrong).toBeLessThanOrEqual(2.5);
  });

  it('renders First-Counter callout once, amber CLASHES WITH [Name] pills, Understudy COPIED badge, and Daily Summit / Rating / Share Card UI with zero "Spire" text', () => {
    const runWithUnderstudy: SpireRun = { ...createSpireRun('Orange Tabby', 0, 5555), weapons: ['blast-powder', 'understudy', 'mending-charm'], weaponLevels: { 'blast-powder': 2, understudy: 2, 'mending-charm': 2 } };
    const specEncounter = generateSpireEncounter({ act: 1, row: 4, kind: 'skirmish', ascension: 0, rng: createRng(77), id: 'enc-first-counter' });
    expect(specEncounter.parry.counter.kind).not.toBe('any');

    const previewFirst = render(<SpireEncounterPreview run={{ ...runWithUnderstudy, phase: 'preview', activeEncounter: specEncounter, seenSpecificCounter: false }} encounter={specEncounter} onFight={noop} onInspectBuild={noop} onReorderWeapon={noop} />);
    expect(previewFirst.getByTestId('parry-new-badge')).toBeTruthy();
    expect(previewFirst.queryByTestId('spire-first-counter-callout')).toBeNull();
    fireEvent.press(previewFirst.getByTestId('spire-preview-tab-gear'));
    expectIds(previewFirst, ['spire-preview-belt', 'spire-preview-belt-copied-target']);
    assertNoSpireText(previewFirst.toJSON());

    const afterStart = startSpireEncounter({ ...runWithUnderstudy, phase: 'preview', activeEncounter: specEncounter, seenSpecificCounter: false });
    expect(afterStart.seenSpecificCounter).toBe(true);
    const previewSecond = render(<SpireEncounterPreview run={afterStart} encounter={specEncounter} onFight={noop} onInspectBuild={noop} />);
    expect(previewSecond.queryByTestId('parry-new-badge')).toBeNull();
    expect(previewSecond.queryByTestId('spire-first-counter-callout')).toBeNull();

    const clashRun = { ...runWithUnderstudy, coins: 200, weapons: ['blast-powder', 'chain-gang'], weaponLevels: { 'blast-powder': 2, 'chain-gang': 2 } };
    const rewardView = renderReward(clashRun, makeSpireReward({ weaponOptions: [{ weaponId: 'long-fuse', level: 2 }] }));
    assertNoSpireText(rewardView.toJSON());
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    expect(assertNoSpireText(rewardView.toJSON())).toContain('CLASHES WITH CHAIN GANG');

    const onStartNew = jest.fn();
    const setupView = renderSetup({ initialDailyDate: '2026-11-26', onStartNew });
    expect(setupView.queryByTestId('spire-theme-packs')).toBeNull();
    assertNoSpireText(setupView.toJSON());
    fireEvent.press(setupView.getByTestId('spire-tab-daily'));
    expectIds(setupView, ['spire-daily-panel', 'spire-daily-mutator']);
    assertNoSpireText(setupView.toJSON());
    fireEvent.press(setupView.getByTestId('spire-start-daily'));
    expect(onStartNew).toHaveBeenCalledTimes(1);
    expect(onStartNew.mock.calls[0][3]?.daily?.dateKey).toBe('2026-11-26');

    const baseDaily = createDailySpireRun('2026-11-26');
    const dailyRun: SpireRun = { ...baseDaily, act: 3, floor: 21, phase: 'victory', stats: { ...baseDaily.stats, floorsCleared: 21, peakDpm: 1850, biggestHit: 520, parries: 7, perfectParries: 2, evolutionsForged: 4 } };
    const endView = renderEnd(dailyRun, true, { onEnterEndless: noop });
    expectIds(endView, ['spire-end-rating', 'spire-end-share-card']);
    const endText = assertNoSpireText(endView.toJSON());
    for (const s of ['Summit Rating', '?mode=summit&seed=']) expect(endText).toContain(s);
    expect(endText).not.toContain('Outscored ~');
  });
});

describe('Starfall Summit — Disney-12 Motion Primitives & Tactile Choreography', () => {
  it('renders staged reward claim flourish, campfire acting, shop SOLD stamp, treasure chest reveal, modal mount/unmount & end-screen climax', () => {
    const baseRun = createSpireRun('Orange Tabby', 0, 4242);
    const onClaimWeapon = jest.fn();
    const rewardBundle = makeSpireReward({
      nodeKind: 'elite', foeName: 'Wild Boar', coinsEarned: 85, parryBonusCoins: 20, dpm: 1480, biggestHit: 240,
      parries: 3, perfectParries: 1, weaponOptions: [{ weaponId: 'snowball', level: 2 }, { weaponId: 'war-drum', level: 2 }],
    });
    const rewardView = renderReward(baseRun, rewardBundle, { onClaimWeapon });
    expect(rewardView.getByTestId('spire-reward-coins')).toBeTruthy();
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    fireEvent.press(rewardView.getByTestId('spire-draft-pick-0'));
    expect(onClaimWeapon).toHaveBeenCalledWith(0);
    rewardView.rerender(<SpireRewardScreen {...spireRewardProps(baseRun, { ...rewardBundle, weaponClaimed: true }, { onClaimWeapon })} />);
    expect(rewardView.getByTestId('spire-weapon-claimed-banner')).toBeTruthy();

    const onRest = jest.fn();
    const campView = renderCampfire({ ...baseRun, hearts: 4 }, { campfire: { healAmount: 3, resolved: false }, onRest });
    fireEvent.press(campView.getByTestId('spire-campfire-rest'));
    expect(onRest).toHaveBeenCalledTimes(1);
    campView.rerender(<SpireCampfire {...spireCampfireProps({ ...baseRun, hearts: 6 }, { campfire: { healAmount: 3, resolved: true, outcomeText: 'Rested by the embers and recovered +2 ♥ (6/6).' }, onRest })} />);
    expect(campView.getByTestId('spire-campfire-outcome')).toBeTruthy();

    const shopView = renderShop(shopBuyWeapon(enterSpireNode(baseRun, 'shop', { coins: 400 }), 0));
    expect(shopView.getByTestId('spire-shop-weapon-0')).toBeTruthy();
    expect(shopView.getByText('SOLD')).toBeTruthy();

    const treasRun = enterSpireNode(baseRun, 'treasure');
    const onClaimTreasure = jest.fn();
    const treasView = render(<SpireTreasure run={treasRun} treasure={treasRun.treasure!} onClaim={onClaimTreasure} onLeave={noop} />);
    expect(treasView.getByTestId('spire-treasure-chest-icon')).toBeTruthy();
    fireEvent.press(treasView.getByTestId('spire-treasure-coins'));
    expect(onClaimTreasure).toHaveBeenCalledWith('coins');

    const modalView = render(<SpireBuildModal visible run={baseRun} onClose={noop} />);
    expect(modalView.getByTestId('spire-build-modal')).toBeTruthy();
    modalView.rerender(<SpireBuildModal visible={false} run={baseRun} onClose={noop} />);
    expect(modalView.queryByTestId('spire-build-modal')).toBeNull();

    const swapProps = { run: baseRun, incomingWeaponId: 'snowball', incomingLevel: 2, testIDPrefix: 'test-swap', onConfirmSwap: noop, onCancel: noop };
    const swapView = render(<SpireSwapPicker visible {...swapProps} />);
    expect(swapView.getByTestId('test-swap-panel')).toBeTruthy();
    swapView.rerender(<SpireSwapPicker visible={false} {...swapProps} />);
    expect(swapView.queryByTestId('test-swap-panel')).toBeNull();

    expectIds(renderEnd({ ...baseRun, phase: 'defeat', defeatedBy: 'Wild Boar' }, false), ['spire-defeat', 'spire-end-crest']);
  });

  it('verifies Summit copy accuracy, 2P Co-op HP scaling, Ascension guards, and display copy formatting', () => {
    const rawText = (tree: unknown) => collectText(tree, { a11y: false, sep: '' });
    const baseRun = createSpireRun('Orange Tabby', 0, 5150);
    expect(formatAscensionDescription(13)).toContain('Elites and Bosses');
    expect(formatAscensionDescription(20)).toContain('Elite & Boss');

    const shopView = renderShop(
      { ...baseRun, coins: 300, upgrades: { ...baseRun.upgrades, heavy_hitter: 2 } },
      makeSpireShop({ weapons: [{ weaponId: 'war-drum', level: 2, price: 65, sold: false }], upgrades: [{ upgradeId: 'heavy_hitter', price: 65, sold: false }] }),
    );
    const heavyDef = getUpgrade('heavy_hitter');
    expect(rawText(shopView.toJSON())).toContain(`${heavyDef.description(2)} → ${heavyDef.description(3)}`);

    const inPreview = selectSpireNode(baseRun, reachableNodeIds(baseRun.map, null)[0]);
    const rawHp = inPreview.activeEncounter!.foes[0].hp;
    const coopPreviewRun: SpireRun = {
      ...inPreview, coopPartySize: 2, seenSpecificCounter: false,
      activeEncounter: { ...inPreview.activeEncounter!, parry: { ...inPreview.activeEncounter!.parry, counter: { kind: 'color', color: 'red' } } },
    };
    const previewView = render(<SpireEncounterPreview run={coopPreviewRun} encounter={coopPreviewRun.activeEncounter!} onFight={noop} onInspectBuild={noop} />);
    const previewText = rawText(previewView.toJSON());
    for (const s of [`${Math.round(rawHp * 2).toLocaleString()} HP`, 'COUNTER: ALL ORANGE', 'Make an All Orange Match', 'Brief', 'Enemy', 'Goals', 'Belt']) expect(previewText).toContain(s);
    expect(previewView.getByTestId('spire-preview-tab-gear').props.accessibilityLabel).toBe('Weapon Belt, 1 of 6 slots equipped');
    expect(previewView.getByTestId('parry-new-badge')).toBeTruthy();

    const a20Text = rawText(renderEnd({ ...baseRun, ascension: 20, act: 3, phase: 'victory' }, true).toJSON());
    expect(a20Text).not.toContain('Ascension 21');
    expect(a20Text).toContain('Ascension 20');
    expect(rawText(renderEnd({ ...baseRun, isDaily: true, dailyDate: '2026-11-29', act: 3, phase: 'victory' }, true).toJSON())).not.toContain('is now unlocked');
    expect(rawText(renderEnd({ ...baseRun, ascension: 0, act: 3, phase: 'victory' }, true, { newlyUnlockedAscension: null }).toJSON())).not.toContain('is now unlocked');

    const lobbyText = rawText(render(<SpireCoopLobby {...coopLobbyProps({
      isHost: false, selectedFighter: 'Sly Fox', ascension: 13, maxSelectableAsc: 20,
      localPlayer: { playerId: 'g1', role: 'guest', name: 'Guest', fighter: 'Sly Fox', ready: false, connected: true, hearts: 6, maxHearts: 6, caged: false },
      allyPlayer: { playerId: 'h1', role: 'host', name: 'Host', fighter: 'Orange Tabby', ready: true, connected: true, hearts: 6, maxHearts: 6, caged: false },
    })} />).toJSON());
    for (const s of ['Shared boss HP & battle timer, 2×–8× scaling', '2P Party · 2× Foe HP', 'Every 3 matches charges a partner gift', 'return at 1\u00A0♥', 'Elites and Bosses gain another +15% HP.']) {
      expect(lobbyText).toContain(s);
    }

    const anvil = formatSpireEventDisplay(SPIRE_EVENTS.find(e => e.id === 'cursed_anvil')!);
    expect(anvil.story).toContain('supercharge a weapon');
    expect(anvil.story).not.toContain('charm');
    expect(anvil.options.find(o => o.id === 'salvage')?.detail).toBe('Gain +2 base damage on every match.');
    expect(formatSpireEventDisplay(SPIRE_EVENTS.find(e => e.id === 'prism_obelisk')!).story).toContain('orange, blue, and purple');
    // #69: underlying event outcomes use canonical wording directly without regex monkeypatches
    const sparRes = chooseEventOption(enterSpireNode(createSpireRun('Orange Tabby', 0, 5150), 'event', {}, { eventId: 'bounty_camp' }), 'spar');
    expect(sparRes.event?.outcomeText).toBe('Sharpened form! +4 base damage on every match.');
    const catRes = chooseEventOption(enterSpireNode(createSpireRun('Orange Tabby', 0, 5150), 'event', {}, { eventId: 'wandering_alchemist' }), 'catalyst');
    expect(catRes.event?.outcomeText).toContain('Permanent Evolutions power up faster');

    for (const [eventId, optionId, expectResonance] of [['wandering_alchemist', 'catalyst', false], ['ancient_library', 'fusion', true], ['starlight_forge', 'attune_cairn', false], ['prism_obelisk', 'prism_shard', false]] as const) {
      const evRun = enterSpireNode(createSpireRun('Orange Tabby', 0, 5150), 'event', {}, { eventId });
      const afterEv = chooseEventOption(evRun, optionId);
      expect(afterEv.upgrades.evolution_lab).toBe((evRun.upgrades.evolution_lab ?? 0) + 1);
      expect(afterEv.extraEvolutionDurationMs).toBe(evRun.extraEvolutionDurationMs);
      if (expectResonance) {
        expect(afterEv.summitResonanceMult).toBeGreaterThan(evRun.summitResonanceMult ?? 1);
      } else {
        expect(afterEv.summitSlotPower).toBe((evRun.summitSlotPower ?? 0) + 1);
      }
    }
  });
});

describe('Phase-B Summit Audit Regressions (Bugs #8, #9, #10, #11, #13, #14)', () => {
  it('Bug #8: swapping out a weapon at 6/6 belt recomputes evolutionOptions so zero dead evolutions remain', () => {
    let run = createSpireRun('Orange Tabby', 0, 1234);
    for (const id of ['war-drum', 'snowball', 'twin-seed', 'sniper-lens', 'volt-rod'] as const) run = grantSpireWeapon(run, id, 2);
    expect(run.weapons).toHaveLength(MAX_SUMMIT_WEAPONS);
    const [swappedOutId, replacementWeaponId] = [run.weapons[1], 'prism-mirror'];
    expect(run.weapons).not.toContain(replacementWeaponId);

    const afterSwap = claimRewardWeapon({
      ...run, phase: 'reward',
      reward: makeSpireReward({
        nodeKind: 'elite', foeName: 'Test Elite', coinsEarned: 75, dpm: 500, biggestHit: 100, parries: 1,
        weaponOptions: [{ weaponId: replacementWeaponId, level: 2 }],
        evolutionOptions: [evolutionsForWeapon(swappedOutId)[0].id], evolutionClaimed: false,
      }),
    }, 0, swappedOutId);
    expect(afterSwap.weapons).toContain(replacementWeaponId);
    expect(afterSwap.weapons).not.toContain(swappedOutId);
    const offeredEvos = afterSwap.reward?.evolutionOptions ?? [];
    expect(offeredEvos.length).toBeGreaterThan(0);
    for (const evoId of offeredEvos) expect(afterSwap.weapons).toContain(WEAPON_EVOLUTIONS.find(e => e.id === evoId)!.weaponId);
  });

  it('Bug #9: SpireCampfire and SpireMap pass unlockedEvolutionIds to SpireBeltBar so locked evolutions are never shown unlocked', () => {
    const run = createSpireRun('Orange Tabby', 0, 2222);
    const starterWeapon = run.weapons[0];
    const starterEvo = evolutionsForWeapon(starterWeapon)[0];
    const lockedRun: SpireRun = { ...run, unlockedEvolutions: [], equippedEvolutions: { [starterWeapon]: starterEvo.id } };
    expect(collectText(render(wrap(<SpireMap run={lockedRun} onSelectNode={noop} />)).toJSON())).not.toContain(starterEvo.name);
    const campRun = enterSpireNode(lockedRun, 'campfire');
    expect(collectText(render(wrap(<SpireCampfire {...spireCampfireProps(campRun)} />)).toJSON())).not.toContain(starterEvo.name);
  });

  it('Bug #10: sleeping_hoard wake grants Co-Op Hoard Raid coins + weapon draft without dropping ambushEncounter, and solo row uses SUMMIT_MAP_ROWS', () => {
    const coopBase: SpireRun = { ...createSpireRun('Sly Fox', 0, 3333), coopRoomCode: 'RAID', coopPartySize: 2, phase: 'event', event: { eventId: 'sleeping_hoard', resolved: false } };
    const afterCoopWake = chooseEventOption(coopBase, 'wake');
    expect(afterCoopWake.event?.resolved).toBe(true);
    expect(afterCoopWake.event?.ambushEncounter).toBeUndefined();
    expect(afterCoopWake.coins).toBeGreaterThan(coopBase.coins);
    expect((afterCoopWake.event?.pendingWeaponOptions ?? []).length).toBeGreaterThan(0);

    const wakeAt = (floor: number) => chooseEventOption({ ...createSpireRun('Sly Fox', 0, 3333), floor, phase: 'event', event: { eventId: 'sleeping_hoard', resolved: false } }, 'wake').event?.ambushEncounter;
    expect(wakeAt(7)!.foes[0].hp).toBeGreaterThan(wakeAt(1)!.foes[0].hp);
    expect(SUMMIT_MAP_ROWS).toBe(9);
  });

  it('Bug #11: A1 / double_elites adds exactly +1 Elite (not +2)', () => {
    expect(generateActMap(1, 5150, 0).nodes.filter(n => n.kind === 'elite')).toHaveLength(5);
    expect(generateActMap(1, 5150, 1).nodes.filter(n => n.kind === 'elite')).toHaveLength(6);
    expect(generateActMap(1, 5150, 0, [], [], 'double_elites').nodes.filter(n => n.kind === 'elite')).toHaveLength(6);
  });

  it('Bug #13 (#82 P0 #11): SpireEncounterPreview wraps spire-enter-fight in SpotlightTarget id="spire:preview-fight"', () => {
    const base = createSpireRun('Corgi', 0, 5555);
    const previewRun = selectSpireNode(base, reachableNodeIds(base.map, null)[0]);
    let checkTarget = () => false;
    const Probe: React.FC = () => { const s = useSpotlight(); checkTarget = () => s.hasTarget('spire:preview-fight'); return null; };
    const view = render(wrap(<SpotlightProvider><SpireEncounterPreview run={previewRun} encounter={previewRun.activeEncounter!} onFight={noop} onInspectBuild={noop} onBack={noop} /><Probe /></SpotlightProvider>));
    expect(view.getByTestId('spire-enter-fight')).toBeTruthy();
    expect(checkTarget()).toBe(true);
  });

  describe('Starfall Summit onboarding & spotlight polish regressions', () => {
    let activeTourId: string | null = null;
    const TourProbe: React.FC<{ onCtx?: (ctx: ReturnType<typeof useSpotlight>) => void }> = ({ onCtx }) => {
      const ctx = useSpotlight();
      activeTourId = ctx.tourState.activeTourId;
      onCtx?.(ctx);
      return null;
    };
    const withSpotlight = (ui: React.ReactElement, onCtx?: (ctx: ReturnType<typeof useSpotlight>) => void) =>
      render(wrap(<SpotlightProvider>{ui}<TourProbe onCtx={onCtx} /></SpotlightProvider>));
    const tickSpotlight = () => act(() => { jest.advanceTimersByTime(600); });

    beforeEach(() => { jest.useFakeTimers(); SpotlightStorage.resetAll(); resetSpireStorage(); lastMockAdventureRunProps = null; activeTourId = null; });
    afterEach(() => { jest.useRealTimers(); SpotlightStorage.resetAll(); resetSpireStorage(); });

    it('SpireSetup never pushes spire:setup-start, wraps full fighter picker, exposes ?, and removes Lab Tier 1 jargon', () => {
      let checkTargets = () => ({ fighters: false, start: false });
      const view = withSpotlight(
        <SpireSetup activeRun={null} meta={createInitialSpireMeta()} onStartNew={noop} onResume={noop} onAbandonActive={noop} onExit={noop} />,
        ctx => { checkTargets = () => ({ fighters: ctx.hasTarget('spire:setup-fighters'), start: ctx.hasTarget('spire:setup-start') }); },
      );
      expect(checkTargets()).toEqual({ fighters: true, start: false });
      expectIds(view, ['spire-setup-help-btn', 'spire-setup-evo-bonus']);
      expect(view.getByText('A0 Standard · Win to unlock A1')).toBeTruthy();
      const evoBonusText = view.getByText(/Permanent Evolutions power up faster/);
      expect(evoBonusText).toBeTruthy();
      expect(evoBonusText.props.numberOfLines).toBeUndefined();
      expect(view.queryByText(/Lab Tier 1/)).toBeNull();
    });

    it('SpireRewardScreen only triggers spire_reward_draft on weapon stage and stays silent in Co-Op', () => {
      const base = createSpireRun('Orange Tabby', 0, 7711);
      const reward = makeSpireReward({ foeName: 'Crow', coinsEarned: 40, dpm: 300, parries: 1, weaponOptions: [{ weaponId: 'snowball', level: 1 }, { weaponId: 'magnet', level: 1 }, { weaponId: 'echo-stone', level: 1 }] });

      const soloView = withSpotlight(<SpireRewardScreen {...spireRewardProps({ ...base, phase: 'reward', reward }, reward)} />);
      tickSpotlight();
      expect(activeTourId).toBeNull();
      fireEvent.press(soloView.getByTestId('spire-reward-next-stage'));
      expect(soloView.getByTestId('spire-reward-help-btn')).toBeTruthy();
      tickSpotlight();
      expect(activeTourId).toBe('spire_reward_draft');
      soloView.unmount();

      SpotlightStorage.resetAll();
      activeTourId = null;
      const coopView = withSpotlight(<SpireRewardScreen {...spireRewardProps({ ...base, phase: 'reward', reward, coopPartySize: 2 }, reward, { coopReady: { allyName: 'Ally', localReady: false, allyReady: false, allyConnected: true } })} />);
      fireEvent.press(coopView.getByTestId('spire-reward-next-stage'));
      expect(coopView.queryByTestId('spire-reward-help-btn')).toBeNull();
      tickSpotlight();
      expect(activeTourId).toBeNull();
    });

    it('SpireBuildModal skips auto-trigger on 1-weapon/0-evo start and in Co-Op, triggers with 2+ weapons in solo', () => {
      const base = createSpireRun('Orange Tabby', 0, 7722);
      const earlyView = withSpotlight(<SpireBuildModal visible run={base} onClose={noop} />);
      expect(earlyView.getByTestId('spire-build-help-btn')).toBeTruthy();
      tickSpotlight();
      expect(activeTourId).toBeNull();
      earlyView.unmount();

      const twoWeaponRun = grantSpireWeapon(base, 'snowball', 1);
      const coopView = withSpotlight(<SpireBuildModal visible run={{ ...twoWeaponRun, coopPartySize: 2 }} onClose={noop} />);
      tickSpotlight();
      expect(activeTourId).toBeNull();
      coopView.unmount();

      const soloView = withSpotlight(<SpireBuildModal visible run={twoWeaponRun} onClose={noop} />);
      tickSpotlight();
      expect(activeTourId).toBe('spire_build_evolutions');
      soloView.unmount();
    });

    it('SpireCampfire, SpireEvent, and SpireTreasure do not auto-trigger spotlights and provide ? Help in solo', () => {
      const base = createSpireRun('Orange Tabby', 0, 7733);
      for (const [ui, helpId] of [
        [<SpireCampfire key="c" {...spireCampfireProps(base, { campfire: { healAmount: 2, resolved: false } })} />, 'spire-campfire-help-btn'],
        [<SpireEvent key="e" {...spireEventProps(base, { eventId: SPIRE_EVENTS[0].id, resolved: false })} />, 'spire-event-help-btn'],
        [<SpireTreasure key="t" run={base} treasure={{ coins: 120, weaponOffer: { weaponId: 'snowball', level: 2 }, claimed: false }} onClaim={noop} onLeave={noop} />, 'spire-treasure-help-btn'],
      ] as const) {
        const v = withSpotlight(ui);
        expect(v.getByTestId(helpId)).toBeTruthy();
        tickSpotlight();
        expect(activeTourId).toBeNull();
        v.unmount();
      }
    });

    it('SpireMode persists AdventureRun onCoachMarkSeen (e.g. match:first_mismatch_pause) across floors and save', () => {
      writeAdventureSave(createNewSave());
      const base = createSpireRun('Orange Tabby', 0, 7744);
      const fightRun = startSpireEncounter(selectSpireNode(base, reachableNodeIds(base.map, null)[0]));

      const view = render(wrap(<SpotlightProvider><SpireMode initialRun={fightRun} onExit={noop} /></SpotlightProvider>));
      expect(lastMockAdventureRunProps!.save.seenCoachMarks).not.toContain('match:first_mismatch_pause');
      act(() => { lastMockAdventureRunProps!.onCoachMarkSeen('match:first_mismatch_pause'); });
      expect(lastMockAdventureRunProps!.save.seenCoachMarks).toContain('match:first_mismatch_pause');
      expect(loadAdventureSave().seenCoachMarks).toContain('match:first_mismatch_pause');
      view.unmount();

      lastMockAdventureRunProps = null;
      const secondView = render(wrap(<SpotlightProvider><SpireMode initialRun={fightRun} onExit={noop} /></SpotlightProvider>));
      expect(lastMockAdventureRunProps!.save.seenCoachMarks).toContain('match:first_mismatch_pause');
      secondView.unmount();
    });
  });

  describe('Top 100 Summit Hardening & Polish (#66, #67, #68, #69, #74, #80, #93, #96, #98)', () => {
    it('[#66] counts non-combat stops & Boss Victory toward floorsCleared so Act 1 wins reach 9/9 with Boss Crown', () => {
      let run = createSpireRun('Orange Tabby', 0, 1234);
      const shopRun = enterSpireNode(run, 'shop', { floor: 2 });
      const afterShop = leaveShop(shopRun);
      expect(afterShop.stats.floorsCleared).toBeGreaterThanOrEqual(1);

      const bossNode = run.map.nodes.find(n => n.kind === 'boss')!;
      const winFight = {
        ...createRun(spireEncounterToLevel(run, bossNode.encounter!), spireRunToVirtualSave(run), { seed: 42 }),
        status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, timeLeft: 25,
      };
      const wonBoss = completeSpireBattle({ ...run, phase: 'fight', floor: 9, currentNodeId: bossNode.id, activeEncounter: bossNode.encounter! }, winFight);
      expect(wonBoss.stats.floorsCleared).toBe(SUMMIT_MAP_ROWS);
      expect(formatSpireShareCard({ ...wonBoss, phase: 'victory' }, true)).toContain('👑');
      expect(buildSummitRecap({ run: { ...wonBoss, phase: 'victory' } }).floorsCleared).toBe(SUMMIT_MAP_ROWS);
    });

    it('[#67, #68, #69, #93, #98] compresses STARTER_KITS, guarantees Row 4 Elites, preserves $150 Evo Reroll, eliminates displayCopy regex hacks, blocks 1-heart Co-Op Hoard wake, and uses alpine Summit themes', () => {
      // #67: compressed gold (<= 1.6x) and heart (<= 2) spreads across all 15 fighters
      const kits = Object.values(STARTER_KITS);
      const golds = kits.map(k => k.startingCoins);
      const hearts = kits.map(k => k.maxHearts);
      expect(Math.max(...golds) / Math.min(...golds)).toBeLessThanOrEqual(1.6);
      expect(Math.max(...hearts) - Math.min(...hearts)).toBeLessThanOrEqual(2);

      // #68: Row 4 is guaranteed 100% Elite on Act 1 so Evolutions are never skippable; EVOLUTION_REROLL_COST unchanged at 150
      const act1Map = generateActMap(1, 7777, 0);
      const row4Nodes = act1Map.nodes.filter(n => n.row === 4);
      expect(row4Nodes).toHaveLength(3);
      expect(row4Nodes.every(n => n.kind === 'elite')).toBe(true);
      expect(EVOLUTION_REROLL_COST).toBe(150);

      // #69: zero regex monkeypatches in displayCopy.ts and canonical wording in source data
      expect(formatSpireEventOutcomeText('bounty_camp', 'Raw custom text')).toBe('Raw custom text');
      for (const ev of SPIRE_EVENTS) {
        expect(ev.story).not.toMatch(/fusion schematics|\bcharm\b/i);
        for (const opt of ev.options) {
          expect(opt.detail).not.toMatch(/Heavy Hitter base damage|flat damage|gold coins/i);
        }
      }
      for (const desc of ASCENSION_DESCRIPTIONS) {
        expect(desc).not.toMatch(/Act 2|Act 3|gold\b/i);
      }

      // #93: Co-Op sleeping_hoard:wake requires >= 2 hearts (never a 0-cost free pinata at 1 heart)
      const oneHeartCoop: SpireRun = {
        ...createSpireRun('Sly Fox', 0, 3333),
        hearts: 1, coopPartySize: 2, coopRoomCode: 'K7NP', phase: 'event',
        event: { eventId: 'sleeping_hoard', resolved: false },
      };
      expect(chooseEventOption(oneHeartCoop, 'wake')).toBe(oneHeartCoop);

      // #98: Alpine Summit region names with zero Adventure sci-fi biome strings
      for (const act of [1, 2, 3, 4, 5]) {
        const theme = actThemeFor(act);
        expect(theme.title).not.toMatch(/Crash-Site|Noggin|Alien|Starship/i);
        expect(Object.values(SUMMIT_ALPINE_REGION_NAMES).some(n => theme.title.includes(n))).toBe(true);
      }
      const mapText = collectText(render(wrap(<SpireMap run={createSpireRun('Orange Tabby', 0, 1111)} onSelectNode={noop} />)).toJSON());
      expect(mapText).toContain('Timberline Trail');
      expect(mapText).not.toMatch(/Crash-Site|Noggin/i);
    });

    it('[#74, #96] requires 2-step overwrite confirm in SpireSetup when an active climb exists and disambiguates SpireEndScreen clip vs reel buttons', () => {
      const onStartNew = jest.fn();
      const activeRun = createSpireRun('Orange Tabby', 0, 4242);
      const setupView = renderSetup({ activeRun, onStartNew });

      // First tap arms overwrite confirmation instead of immediately wiping active run
      fireEvent.press(setupView.getByTestId('spire-start-climb'));
      expect(onStartNew).not.toHaveBeenCalled();
      expect(setupView.getByTestId('spire-overwrite-confirm-row')).toBeTruthy();
      fireEvent.press(setupView.getByTestId('spire-overwrite-cancel'));
      expect(onStartNew).not.toHaveBeenCalled();

      fireEvent.press(setupView.getByTestId('spire-start-climb'));
      fireEvent.press(setupView.getByTestId('spire-overwrite-confirm'));
      expect(onStartNew).toHaveBeenCalledTimes(1);

      // Daily tab also requires 2-step confirm before overwriting active run
      fireEvent.press(setupView.getByTestId('spire-tab-daily'));
      fireEvent.press(setupView.getByTestId('spire-start-daily'));
      expect(onStartNew).toHaveBeenCalledTimes(1);
      fireEvent.press(setupView.getByTestId('spire-overwrite-confirm'));
      expect(onStartNew).toHaveBeenCalledTimes(2);

      // #96: SpireEndScreen uses distinct "Fight Clip" / "Summit Reel" labels and zero "Outscored ~"
      const endText = collectText(renderEnd({ ...activeRun, phase: 'victory', floor: 9 }, true, { onOpenReplay: noop, onOpenHighlightReel: noop }).toJSON());
      expect(endText).toContain('Fight Clip');
      expect(endText).toContain('Summit Reel');
      expect(endText).not.toContain('Outscored ~');
    });

    it('[#80] SpireMode never submits Co-Op Summit runs to solo social leaderboards', () => {
      const submitSpy = jest.spyOn(socialClient, 'submitSocialRun').mockResolvedValue({ ok: false, error: 'mock' } as never);
      try {
        const coopVictory: SpireRun = {
          ...createSpireRun('Orange Tabby', 0, 5050),
          phase: 'victory', floor: 9, coopPartySize: 4, coopRoomCode: 'K7NP',
        };
        const coopView = render(wrap(<SpotlightProvider><SpireMode initialRun={coopVictory} onExit={noop} /></SpotlightProvider>));
        expect(submitSpy).not.toHaveBeenCalled();
        coopView.unmount();

        const soloVictory: SpireRun = {
          ...createSpireRun('Orange Tabby', 0, 5051),
          phase: 'victory', floor: 9,
        };
        const soloView = render(wrap(<SpotlightProvider><SpireMode initialRun={soloVictory} onExit={noop} /></SpotlightProvider>));
        expect(submitSpy).toHaveBeenCalledTimes(1);
        soloView.unmount();
      } finally {
        submitSpy.mockRestore();
      }
    });
  });
});
